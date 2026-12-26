use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use lofty::config::ParseOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::PictureType;
use lofty::probe::Probe;
use lofty::tag::{Accessor, ItemKey};
use serde::Serialize;
use walkdir::WalkDir;

use crate::audio::AudioFormat;
use crate::db::repo::library::{
    delete_tracks_by_ids, get_track_stamps_for_root, prune_orphans_in_tx,
    touch_library_root_scanned, upsert_track_in_tx, UpsertTrackInput,
};
use crate::db::{Database, LibraryRoot};
use crate::error::{AppError, AppResult};
use crate::library::artwork::{cache_artwork, resolve_artwork_bytes};

const BATCH_SIZE: usize = 50;
const PROGRESS_EMIT_INTERVAL_MS: u128 = 100;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub scanned: usize,
    pub total: usize,
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
    pub skipped: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub roots_scanned: usize,
    pub scanned: usize,
    pub total: usize,
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
    pub skipped: usize,
    pub duration_ms: u64,
}

#[derive(Debug, Clone)]
pub struct ExtractedMetadata {
    pub title: String,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub track_number: Option<i64>,
    pub disc_number: Option<i64>,
    pub year: Option<i64>,
    pub genre: Option<String>,
    pub duration_ms: i64,
    pub sample_rate: Option<i64>,
    pub bitrate_kbps: Option<i64>,
    pub channels: Option<i64>,
    pub format: String,
    pub embedded_artwork: Option<Vec<u8>>,
}

/// Guards against overlapping concurrent library scans.
#[derive(Debug, Default)]
pub struct ScanCoordinator {
    running: Arc<AtomicBool>,
}

pub struct ScanGuard {
    running: Arc<AtomicBool>,
}

impl Drop for ScanGuard {
    fn drop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
    }
}

impl ScanCoordinator {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn try_acquire(&self) -> AppResult<ScanGuard> {
        if self
            .running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            Ok(ScanGuard {
                running: Arc::clone(&self.running),
            })
        } else {
            Err(AppError::ScanInProgress(
                "A library scan is already running".into(),
            ))
        }
    }
}

pub fn is_supported_audio_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .and_then(AudioFormat::from_extension)
        .is_some()
}

fn strip_leading_track_number(raw: &str) -> &str {
    let trimmed = raw.trim();
    let bytes = trimmed.as_bytes();
    let mut digit_end = 0;
    while digit_end < bytes.len() && bytes[digit_end].is_ascii_digit() {
        digit_end += 1;
    }

    // Only strip if 1..=3 digits followed by a clear separator or whitespace.
    if (1..=3).contains(&digit_end) && digit_end < bytes.len() {
        let rest = &trimmed[digit_end..];
        let trimmed_sep = rest
            .trim_start_matches(' ')
            .strip_prefix('-')
            .or_else(|| rest.strip_prefix('.'))
            .or_else(|| rest.strip_prefix('_'))
            .or_else(|| {
                if rest.starts_with(' ') {
                    Some(rest)
                } else {
                    None
                }
            });
        if let Some(after) = trimmed_sep {
            let candidate = after.trim_start_matches(|c: char| c == ' ' || c == '-' || c == '_');
            if !candidate.is_empty() {
                return candidate;
            }
        }
    }

    trimmed
}

/// Parses `(artist, title)` from a filename stem when tags are missing or malformed.
pub fn parse_filename_fallback(path: &Path) -> (Option<String>, String) {
    let raw_stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown Track")
        .replace('_', " ");

    let cleaned = strip_leading_track_number(&raw_stem).trim();
    for sep in [" - ", " – ", " — "] {
        if let Some((left, right)) = cleaned.split_once(sep) {
            let artist = left.trim();
            let title = right.trim();
            if !artist.is_empty() && !title.is_empty() {
                return (Some(artist.to_string()), title.to_string());
            }
        }
    }

    let title = if cleaned.is_empty() {
        raw_stem.trim().to_string()
    } else {
        cleaned.to_string()
    };
    (None, title)
}

fn non_empty(value: Option<std::borrow::Cow<'_, str>>) -> Option<String> {
    value
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Extracts metadata and embedded cover art from an MP3/WAV/FLAC file via `lofty`.
pub fn extract_metadata(path: &Path) -> AppResult<ExtractedMetadata> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default();
    let format = AudioFormat::from_extension(ext)
        .ok_or_else(|| AppError::Validation(format!("Unsupported audio format '.{ext}'")))?;

    let tagged_file = Probe::open(path)
        .map_err(|e| AppError::Metadata(format!("Failed to open '{}': {e}", path.display())))?
        .options(ParseOptions::new())
        .read()
        .map_err(|e| AppError::Metadata(format!("Failed to parse '{}': {e}", path.display())))?;

    let props = tagged_file.properties();
    let duration_ms = props.duration().as_millis() as i64;
    let sample_rate = props.sample_rate().map(|v| v as i64);
    let bitrate_kbps = props.audio_bitrate().map(|v| v as i64);
    let channels = props.channels().map(|v| v as i64);

    let tag = tagged_file
        .primary_tag()
        .or_else(|| tagged_file.first_tag());

    let (fallback_artist, fallback_title) = parse_filename_fallback(path);

    let title = tag
        .and_then(|t| non_empty(t.title()))
        .unwrap_or(fallback_title);
    let artist = tag
        .and_then(|t| non_empty(t.artist()))
        .or(fallback_artist);
    let album = tag.and_then(|t| non_empty(t.album()));
    let album_artist = tag
        .and_then(|t| t.get_string(&ItemKey::AlbumArtist))
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let track_number = tag.and_then(|t| t.track()).map(|v| v as i64);
    let disc_number = tag.and_then(|t| t.disk()).map(|v| v as i64);
    let year = tag.and_then(|t| t.year()).map(|v| v as i64);
    let genre = tag.and_then(|t| non_empty(t.genre()));

    let embedded_artwork = tag.and_then(|t| {
        let pictures = t.pictures();
        pictures
            .iter()
            .find(|p| p.pic_type() == PictureType::CoverFront)
            .or_else(|| pictures.first())
            .map(|p| p.data().to_vec())
    });

    Ok(ExtractedMetadata {
        title,
        artist,
        album,
        album_artist,
        track_number,
        disc_number,
        year,
        genre,
        duration_ms,
        sample_rate,
        bitrate_kbps,
        channels,
        format: format.as_str().to_string(),
        embedded_artwork,
    })
}

fn file_stamp(path: &Path) -> Option<(i64, i64)> {
    let meta = fs::metadata(path).ok()?;
    let size = meta.len() as i64;
    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0)
        });
    Some((size, mtime_ms))
}

fn collect_root_audio_files(root_path: &Path) -> Vec<PathBuf> {
    if !root_path.exists() || !root_path.is_dir() {
        return Vec::new();
    }

    WalkDir::new(root_path)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_file() && is_supported_audio_file(entry.path()))
        .map(|entry| {
            entry
                .path()
                .canonicalize()
                .unwrap_or_else(|_| entry.path().to_path_buf())
        })
        .collect()
}

fn flush_batch(
    db: &Database,
    batch: &mut Vec<UpsertTrackInput>,
    added: &mut usize,
    updated: &mut usize,
) -> AppResult<()> {
    if batch.is_empty() {
        return Ok(());
    }

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        for input in batch.iter() {
            if upsert_track_in_tx(&tx, input)? {
                *added += 1;
            } else {
                *updated += 1;
            }
        }
        tx.commit()?;
        Ok(())
    })?;
    batch.clear();
    Ok(())
}

/// Performs an incremental scan across `roots`, skipping unchanged files,
/// updating modified files, deleting missing files, pruning orphans, and
/// emitting throttled progress updates via `on_progress`.
pub fn scan_roots_sync<F>(
    db: &Database,
    artwork_dir: &Path,
    roots: &[LibraryRoot],
    mut on_progress: F,
) -> AppResult<ScanSummary>
where
    F: FnMut(&ScanProgress),
{
    let started = Instant::now();
    let mut last_emit = Instant::now();

    let enabled_roots: Vec<&LibraryRoot> = roots.iter().filter(|r| r.enabled).collect();
    let mut discovered_by_root: Vec<(&LibraryRoot, Vec<PathBuf>)> = Vec::new();
    let mut total = 0usize;

    for root in &enabled_roots {
        let files = collect_root_audio_files(Path::new(&root.path));
        total += files.len();
        discovered_by_root.push((root, files));
    }

    let mut scanned = 0usize;
    let mut added = 0usize;
    let mut updated = 0usize;
    let mut removed = 0usize;
    let mut skipped = 0usize;

    let mut maybe_emit = |force: bool,
                          scanned: usize,
                          total: usize,
                          added: usize,
                          updated: usize,
                          removed: usize,
                          skipped: usize| {
        if force || last_emit.elapsed().as_millis() >= PROGRESS_EMIT_INTERVAL_MS {
            on_progress(&ScanProgress {
                scanned,
                total,
                added,
                updated,
                removed,
                skipped,
            });
            last_emit = Instant::now();
        }
    };

    maybe_emit(true, scanned, total, added, updated, removed, skipped);

    for (root, files) in discovered_by_root {
        let existing_stamps = get_track_stamps_for_root(db, root.id)?;
        let mut seen_paths = HashSet::with_capacity(files.len());
        let mut batch: Vec<UpsertTrackInput> = Vec::with_capacity(BATCH_SIZE);

        for file_path in files {
            let path_str = file_path.to_string_lossy().into_owned();
            seen_paths.insert(path_str.clone());

            let Some((file_size_bytes, mtime_ms)) = file_stamp(&file_path) else {
                skipped += 1;
                scanned += 1;
                maybe_emit(false, scanned, total, added, updated, removed, skipped);
                continue;
            };

            if let Some(existing) = existing_stamps.get(&path_str) {
                if existing.file_size_bytes == Some(file_size_bytes)
                    && existing.mtime_ms == Some(mtime_ms)
                {
                    scanned += 1;
                    maybe_emit(false, scanned, total, added, updated, removed, skipped);
                    continue;
                }
            }

            let extracted = match extract_metadata(&file_path) {
                Ok(meta) => meta,
                Err(err) => {
                    eprintln!("[moss-scanner] skipping corrupt/unreadable file '{path_str}': {err}");
                    skipped += 1;
                    scanned += 1;
                    maybe_emit(false, scanned, total, added, updated, removed, skipped);
                    continue;
                }
            };

            let track_dir = file_path.parent().unwrap_or_else(|| Path::new(""));
            let artwork_id = resolve_artwork_bytes(extracted.embedded_artwork.as_deref(), track_dir)
                .and_then(|bytes| match cache_artwork(db, artwork_dir, &bytes) {
                    Ok(id) => Some(id),
                    Err(err) => {
                        eprintln!(
                            "[moss-scanner] artwork cache failed for '{path_str}': {err}"
                        );
                        None
                    }
                });

            batch.push(UpsertTrackInput {
                library_root_id: root.id,
                path: path_str,
                title: extracted.title,
                artist: extracted.artist,
                album: extracted.album,
                album_artist: extracted.album_artist,
                track_number: extracted.track_number,
                disc_number: extracted.disc_number,
                year: extracted.year,
                genre: extracted.genre,
                duration_ms: extracted.duration_ms,
                sample_rate: extracted.sample_rate,
                bitrate_kbps: extracted.bitrate_kbps,
                channels: extracted.channels,
                format: extracted.format,
                file_size_bytes,
                mtime_ms,
                artwork_id,
            });

            if batch.len() >= BATCH_SIZE {
                flush_batch(db, &mut batch, &mut added, &mut updated)?;
            }

            scanned += 1;
            maybe_emit(false, scanned, total, added, updated, removed, skipped);
        }

        flush_batch(db, &mut batch, &mut added, &mut updated)?;

        let missing_ids: Vec<i64> = existing_stamps
            .iter()
            .filter(|(path, _)| !seen_paths.contains(*path))
            .map(|(_, stamp)| stamp.id)
            .collect();

        if !missing_ids.is_empty() {
            removed += delete_tracks_by_ids(db, &missing_ids)?;
        }

        touch_library_root_scanned(db, root.id)?;
    }

    // Final safety prune in case any orphan remains.
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        prune_orphans_in_tx(&tx)?;
        tx.commit()?;
        Ok(())
    })?;

    maybe_emit(true, scanned, total, added, updated, removed, skipped);

    Ok(ScanSummary {
        roots_scanned: enabled_roots.len(),
        scanned,
        total,
        added,
        updated,
        removed,
        skipped,
        duration_ms: started.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::repo::library::{add_library_root, get_tracks, search_library};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock after epoch")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "moss_scan_{label}_{}_{}",
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_minimal_wav(path: &Path, sample_rate: u32, duration_samples: u32) {
        let channels: u16 = 1;
        let bits_per_sample: u16 = 16;
        let byte_rate = sample_rate * channels as u32 * (bits_per_sample / 8) as u32;
        let block_align = channels * (bits_per_sample / 8);
        let data_size = duration_samples * block_align as u32;
        let riff_size = 36 + data_size;

        let mut buf = Vec::with_capacity((44 + data_size) as usize);
        buf.extend_from_slice(b"RIFF");
        buf.extend_from_slice(&riff_size.to_le_bytes());
        buf.extend_from_slice(b"WAVE");
        buf.extend_from_slice(b"fmt ");
        buf.extend_from_slice(&16u32.to_le_bytes());
        buf.extend_from_slice(&1u16.to_le_bytes()); // PCM
        buf.extend_from_slice(&channels.to_le_bytes());
        buf.extend_from_slice(&sample_rate.to_le_bytes());
        buf.extend_from_slice(&byte_rate.to_le_bytes());
        buf.extend_from_slice(&block_align.to_le_bytes());
        buf.extend_from_slice(&bits_per_sample.to_le_bytes());
        buf.extend_from_slice(b"data");
        buf.extend_from_slice(&data_size.to_le_bytes());
        buf.resize(44 + data_size as usize, 0u8);

        fs::write(path, buf).unwrap();
    }

    #[test]
    fn filename_fallback_strips_track_numbers_and_splits_artist_title() {
        assert_eq!(
            parse_filename_fallback(Path::new("/music/01 - Burial - Archangel.flac")),
            (Some("Burial".to_string()), "Archangel".to_string())
        );
        assert_eq!(
            parse_filename_fallback(Path::new("/music/02. Boards of Canada - Roygbiv.mp3")),
            (Some("Boards of Canada".to_string()), "Roygbiv".to_string())
        );
        assert_eq!(
            parse_filename_fallback(Path::new("/music/03_Midnight_Tape.wav")),
            (None, "Midnight Tape".to_string())
        );
    }

    #[test]
    fn incremental_scan_inserts_skips_unchanged_prunes_deleted_and_handles_corrupt() {
        let music_dir = unique_temp_dir("music");
        let cache_dir = unique_temp_dir("cache");
        let db = Database::open_in_memory().unwrap();

        let wav_path = music_dir.join("01 - Aphex Twin - Xtal.wav");
        let corrupt_path = music_dir.join("broken.mp3");
        write_minimal_wav(&wav_path, 44100, 4410);
        fs::write(&corrupt_path, b"not a valid mp3 file").unwrap();

        let root = add_library_root(&db, music_dir.to_str().unwrap()).unwrap();

        // First scan: 1 added, 1 corrupt skipped.
        let s1 = scan_roots_sync(&db, &cache_dir, &[root.clone()], |_| {}).unwrap();
        assert_eq!(s1.added, 1);
        assert_eq!(s1.updated, 0);
        assert_eq!(s1.removed, 0);
        assert_eq!(s1.skipped, 1);

        let tracks = get_tracks(&db, None).unwrap();
        assert_eq!(tracks.len(), 1);
        assert_eq!(tracks[0].title, "Xtal");
        assert_eq!(tracks[0].artist_name.as_deref(), Some("Aphex Twin"));
        assert_eq!(tracks[0].format.as_deref(), Some("wav"));

        // Second scan without changes: skips unchanged wav, still skips corrupt.
        let s2 = scan_roots_sync(&db, &cache_dir, &[root.clone()], |_| {}).unwrap();
        assert_eq!(s2.added, 0);
        assert_eq!(s2.updated, 0);
        assert_eq!(s2.removed, 0);
        assert_eq!(s2.skipped, 1);

        // Delete wav -> third scan prunes DB row & orphaned artist.
        fs::remove_file(&wav_path).unwrap();
        let s3 = scan_roots_sync(&db, &cache_dir, &[root], |_| {}).unwrap();
        assert_eq!(s3.removed, 1);
        assert!(get_tracks(&db, None).unwrap().is_empty());

        let artist_count: i64 = db
            .with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM artists", [], |r| r.get(0))?))
            .unwrap();
        assert_eq!(artist_count, 0);

        let _ = fs::remove_dir_all(&music_dir);
        let _ = fs::remove_dir_all(&cache_dir);
    }

    #[test]
    fn fts5_search_supports_prefix_matching_and_sanitizes_operators() {
        let db = Database::open_in_memory().unwrap();
        let music_dir = unique_temp_dir("fts");
        let root = add_library_root(&db, music_dir.to_str().unwrap()).unwrap();

        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            upsert_track_in_tx(
                &tx,
                &UpsertTrackInput {
                    library_root_id: root.id,
                    path: "/music/archangel.flac".into(),
                    title: "Archangel".into(),
                    artist: Some("Burial".into()),
                    album: Some("Untrue".into()),
                    album_artist: Some("Burial".into()),
                    track_number: Some(2),
                    disc_number: Some(1),
                    year: Some(2007),
                    genre: Some("Dubstep".into()),
                    duration_ms: 238000,
                    sample_rate: Some(44100),
                    bitrate_kbps: Some(900),
                    channels: Some(2),
                    format: "flac".into(),
                    file_size_bytes: 1000,
                    mtime_ms: 1000,
                    artwork_id: None,
                },
            )?;
            tx.commit()?;
            Ok(())
        })
        .unwrap();

        assert_eq!(search_library(&db, "arch").unwrap().len(), 1);
        assert_eq!(search_library(&db, "bur").unwrap().len(), 1);
        assert_eq!(search_library(&db, "untr").unwrap().len(), 1);
        assert_eq!(search_library(&db, "bur* \"untr\"").unwrap().len(), 1);
        assert!(search_library(&db, "   ").unwrap().is_empty());
        assert!(search_library(&db, "nonexistent").unwrap().is_empty());

        let _ = fs::remove_dir_all(&music_dir);
    }
}

