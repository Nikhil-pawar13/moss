use std::collections::HashMap;
use std::path::Path;

use rusqlite::{params, OptionalExtension, Row, Transaction};
use serde::{Deserialize, Serialize};

use crate::db::{Database, LibraryRoot};
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackRow {
    pub id: i64,
    pub library_root_id: Option<i64>,
    pub provider_id: String,
    pub external_id: Option<String>,
    pub path: String,
    pub title: String,
    pub artist_id: Option<i64>,
    pub artist_name: Option<String>,
    pub album_id: Option<i64>,
    pub album_title: Option<String>,
    pub track_number: Option<i64>,
    pub disc_number: Option<i64>,
    pub year: Option<i64>,
    pub genre: Option<String>,
    pub duration_ms: i64,
    pub sample_rate: Option<i64>,
    pub bitrate_kbps: Option<i64>,
    pub format: Option<String>,
    pub artwork_thumb_path: Option<String>,
    pub artwork_large_path: Option<String>,
    pub dominant_hex: Option<String>,
    pub accent_hex: Option<String>,
    pub replaygain_track_db: Option<f64>,
    pub lyrics_path: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackQuery {
    pub sort_by: Option<String>,
    pub sort_dir: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumSummary {
    pub id: i64,
    pub title: String,
    pub artist_id: Option<i64>,
    pub artist_name: Option<String>,
    pub year: Option<i64>,
    pub track_count: i64,
    pub total_duration_ms: i64,
    pub artwork_thumb_path: Option<String>,
    pub artwork_large_path: Option<String>,
    pub dominant_hex: Option<String>,
    pub accent_hex: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistSummary {
    pub id: i64,
    pub name: String,
    pub album_count: i64,
    pub track_count: i64,
    pub artwork_thumb_path: Option<String>,
    pub dominant_hex: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryStats {
    pub track_count: i64,
    pub album_count: i64,
    pub artist_count: i64,
    pub root_count: i64,
}

#[derive(Debug, Clone)]
pub struct ArtworkAssetRow {
    pub id: i64,
    pub thumb_path: String,
    pub large_path: String,
}

#[derive(Debug, Clone)]
pub struct ExistingTrackStamp {
    pub id: i64,
    pub file_size_bytes: Option<i64>,
    pub mtime_ms: Option<i64>,
}

#[derive(Debug, Clone)]
pub struct UpsertTrackInput {
    pub library_root_id: i64,
    pub path: String,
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
    pub file_size_bytes: i64,
    pub mtime_ms: i64,
    pub artwork_id: Option<i64>,
}

pub(crate) const TRACK_SELECT_COLUMNS: &str = "
    t.id,
    t.library_root_id,
    t.provider_id,
    t.external_id,
    t.path,
    t.title,
    t.artist_id,
    COALESCE(t.artist_display, ar.name) AS artist_name,
    t.album_id,
    al.title AS album_title,
    t.track_number,
    t.disc_number,
    t.year,
    t.genre,
    t.duration_ms,
    t.sample_rate,
    t.bitrate_kbps,
    t.format,
    COALESCE(aw.thumb_path, aw.cache_path) AS artwork_thumb_path,
    COALESCE(aw.large_path, aw.cache_path) AS artwork_large_path,
    aw.dominant_hex,
    aw.accent_hex,
    t.replaygain_track_db,
    t.lyrics_path,
    t.created_at
";

pub(crate) fn map_track_row(row: &Row<'_>) -> rusqlite::Result<TrackRow> {
    Ok(TrackRow {
        id: row.get(0)?,
        library_root_id: row.get(1)?,
        provider_id: row.get(2)?,
        external_id: row.get(3)?,
        path: row.get(4)?,
        title: row.get(5)?,
        artist_id: row.get(6)?,
        artist_name: row.get(7)?,
        album_id: row.get(8)?,
        album_title: row.get(9)?,
        track_number: row.get(10)?,
        disc_number: row.get(11)?,
        year: row.get(12)?,
        genre: row.get(13)?,
        duration_ms: row.get(14)?,
        sample_rate: row.get(15)?,
        bitrate_kbps: row.get(16)?,
        format: row.get(17)?,
        artwork_thumb_path: row.get(18)?,
        artwork_large_path: row.get(19)?,
        dominant_hex: row.get(20)?,
        accent_hex: row.get(21)?,
        replaygain_track_db: row.get(22)?,
        lyrics_path: row.get(23)?,
        created_at: row.get(24)?,
    })
}

pub fn get_library_roots(db: &Database) -> AppResult<Vec<LibraryRoot>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT
                lr.id,
                lr.path,
                lr.label,
                lr.enabled,
                COUNT(t.id) AS track_count,
                lr.last_scanned_at,
                lr.created_at
             FROM library_roots lr
             LEFT JOIN tracks t ON t.library_root_id = lr.id
             GROUP BY lr.id
             ORDER BY lr.created_at ASC, lr.id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let enabled_int: i64 = row.get(3)?;
            Ok(LibraryRoot {
                id: row.get(0)?,
                path: row.get(1)?,
                label: row.get(2)?,
                enabled: enabled_int == 1,
                track_count: row.get(4)?,
                last_scanned_at: row.get(5)?,
                created_at: row.get(6)?,
            })
        })?;

        let mut roots = Vec::new();
        for row in rows {
            roots.push(row?);
        }
        Ok(roots)
    })
}

pub fn get_library_root_by_id(db: &Database, id: i64) -> AppResult<LibraryRoot> {
    db.with_conn(|conn| {
        conn.query_row(
            "SELECT
                lr.id,
                lr.path,
                lr.label,
                lr.enabled,
                (SELECT COUNT(*) FROM tracks t WHERE t.library_root_id = lr.id) AS track_count,
                lr.last_scanned_at,
                lr.created_at
             FROM library_roots lr
             WHERE lr.id = ?1",
            [id],
            |row| {
                let enabled_int: i64 = row.get(3)?;
                Ok(LibraryRoot {
                    id: row.get(0)?,
                    path: row.get(1)?,
                    label: row.get(2)?,
                    enabled: enabled_int == 1,
                    track_count: row.get(4)?,
                    last_scanned_at: row.get(5)?,
                    created_at: row.get(6)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Library root {id} not found")))
    })
}

pub fn add_library_root(db: &Database, raw_path: &str) -> AppResult<LibraryRoot> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Library root path cannot be empty".into(),
        ));
    }

    let path_obj = Path::new(trimmed);
    if !path_obj.exists() || !path_obj.is_dir() {
        return Err(AppError::Validation(format!(
            "Directory does not exist: {trimmed}"
        )));
    }

    let canonical = path_obj
        .canonicalize()
        .unwrap_or_else(|_| path_obj.to_path_buf());
    let path_str = canonical.to_string_lossy().into_owned();
    let label = canonical
        .file_name()
        .map(|n| n.to_string_lossy().into_owned());

    let id = db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO library_roots (path, label, enabled)
             VALUES (?1, ?2, 1)
             ON CONFLICT(path) DO UPDATE SET enabled = 1",
            params![path_str, label],
        )?;
        let id: i64 = conn.query_row(
            "SELECT id FROM library_roots WHERE path = ?1",
            [&path_str],
            |row| row.get(0),
        )?;
        Ok(id)
    })?;

    get_library_root_by_id(db, id)
}

pub fn remove_library_root(db: &Database, id: i64) -> AppResult<()> {
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        let affected = tx.execute("DELETE FROM library_roots WHERE id = ?1", [id])?;
        if affected == 0 {
            return Err(AppError::NotFound(format!("Library root {id} not found")));
        }
        prune_orphans_in_tx(&tx)?;
        tx.commit()?;
        Ok(())
    })
}

pub fn touch_library_root_scanned(db: &Database, root_id: i64) -> AppResult<()> {
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE library_roots SET last_scanned_at = unixepoch() WHERE id = ?1",
            [root_id],
        )?;
        Ok(())
    })
}

pub fn get_track_stamps_for_root(
    db: &Database,
    root_id: i64,
) -> AppResult<HashMap<String, ExistingTrackStamp>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, path, file_size_bytes, mtime_ms
             FROM tracks
             WHERE library_root_id = ?1 AND provider_id = 'local'",
        )?;
        let rows = stmt.query_map([root_id], |row| {
            Ok((
                row.get::<_, String>(1)?,
                ExistingTrackStamp {
                    id: row.get(0)?,
                    file_size_bytes: row.get(2)?,
                    mtime_ms: row.get(3)?,
                },
            ))
        })?;

        let mut map = HashMap::new();
        for row in rows {
            let (path, stamp) = row?;
            map.insert(path, stamp);
        }
        Ok(map)
    })
}

pub fn find_artwork_by_hash(db: &Database, content_hash: &str) -> AppResult<Option<ArtworkAssetRow>> {
    db.with_conn(|conn| {
        let row = conn
            .query_row(
                "SELECT id, COALESCE(thumb_path, cache_path), COALESCE(large_path, cache_path)
                 FROM artwork_assets
                 WHERE content_hash = ?1",
                [content_hash],
                |r| {
                    Ok(ArtworkAssetRow {
                        id: r.get(0)?,
                        thumb_path: r.get(1)?,
                        large_path: r.get(2)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    })
}

pub struct InsertArtworkAsset<'a> {
    pub content_hash: &'a str,
    pub mime_type: &'a str,
    pub width: i64,
    pub height: i64,
    pub thumb_path: &'a str,
    pub large_path: &'a str,
    pub byte_size: i64,
    pub dominant_hex: &'a str,
    pub accent_hex: &'a str,
}

pub fn insert_or_update_artwork_asset(
    db: &Database,
    asset: InsertArtworkAsset<'_>,
) -> AppResult<i64> {
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO artwork_assets (
                content_hash, mime_type, width, height, cache_path,
                thumb_path, large_path, byte_size, dominant_hex, accent_hex
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(content_hash) DO UPDATE SET
                mime_type = excluded.mime_type,
                width = excluded.width,
                height = excluded.height,
                cache_path = excluded.cache_path,
                thumb_path = excluded.thumb_path,
                large_path = excluded.large_path,
                byte_size = excluded.byte_size,
                dominant_hex = excluded.dominant_hex,
                accent_hex = excluded.accent_hex",
            params![
                asset.content_hash,
                asset.mime_type,
                asset.width,
                asset.height,
                asset.thumb_path,
                asset.large_path,
                asset.byte_size,
                asset.dominant_hex,
                asset.accent_hex,
            ],
        )?;
        let id: i64 = conn.query_row(
            "SELECT id FROM artwork_assets WHERE content_hash = ?1",
            [asset.content_hash],
            |r| r.get(0),
        )?;
        Ok(id)
    })
}

/// Returns `true` when an artist string is empty or a placeholder such as `"Unknown Artist"`.
pub fn is_placeholder_artist(name: &str) -> bool {
    let trimmed = name.trim();
    trimmed.is_empty() || trimmed.eq_ignore_ascii_case("unknown artist")
}

/// Replaces case-insensitive occurrences of a needle with a delimiter sentinel.
fn replace_ascii_case_insensitive(input: &str, needle: &str, replacement: &str) -> String {
    let lower = input.to_ascii_lowercase();
    let needle_lower = needle.to_ascii_lowercase();
    let mut out = String::with_capacity(input.len());
    let mut cursor = 0;

    while let Some(rel) = lower[cursor..].find(&needle_lower) {
        let idx = cursor + rel;
        let end = idx + needle_lower.len();
        // Guard against splitting mid-UTF-8 char (all needles are pure ASCII).
        if input.is_char_boundary(idx) && input.is_char_boundary(end) {
            out.push_str(&input[cursor..idx]);
            out.push_str(replacement);
            cursor = end;
        } else {
            out.push_str(&input[cursor..=idx]);
            cursor = idx + 1;
        }
    }
    out.push_str(&input[cursor..]);
    out
}

/// Parses individual artist credits from a raw artist tag by splitting on
/// `;`, `, `, ` feat. `, ` ft. `, and ` featuring ` (case-insensitive for feat/ft/featuring).
/// Drops empty strings and `"Unknown Artist"`, deduplicating case-insensitively.
pub fn split_artist_credits(raw: &str) -> Vec<String> {
    let mut normalized = raw.replace(';', "\x1F").replace(", ", "\x1F");
    for sep in [" feat. ", " ft. ", " featuring "] {
        normalized = replace_ascii_case_insensitive(&normalized, sep, "\x1F");
    }

    let mut credits = Vec::new();
    let mut seen_lower = std::collections::HashSet::new();
    for segment in normalized.split('\x1F') {
        let trimmed = segment.trim();
        if is_placeholder_artist(trimmed) {
            continue;
        }
        let key = trimmed.to_ascii_lowercase();
        if seen_lower.insert(key) {
            credits.push(trimmed.to_string());
        }
    }
    credits
}

/// Preserves the raw/joined artist credit string for display unless missing or placeholder.
pub fn normalize_artist_display(raw: Option<&str>) -> Option<String> {
    let trimmed = raw?.trim();
    if split_artist_credits(trimmed).is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn get_or_create_artist_in_tx(
    tx: &Transaction<'_>,
    name: &str,
    artwork_id: Option<i64>,
) -> AppResult<i64> {
    let trimmed = name.trim();
    if let Some(existing_id) = tx
        .query_row(
            "SELECT id FROM artists WHERE LOWER(name) = LOWER(?1) LIMIT 1",
            [trimmed],
            |r| r.get::<_, i64>(0),
        )
        .optional()?
    {
        if let Some(aw_id) = artwork_id {
            tx.execute(
                "UPDATE artists SET artwork_id = COALESCE(artwork_id, ?1), updated_at = unixepoch()
                 WHERE id = ?2",
                params![aw_id, existing_id],
            )?;
        }
        return Ok(existing_id);
    }

    tx.execute(
        "INSERT OR IGNORE INTO artists (name, artwork_id) VALUES (?1, ?2)",
        params![trimmed, artwork_id],
    )?;
    let id: i64 = tx.query_row(
        "SELECT id FROM artists WHERE LOWER(name) = LOWER(?1) LIMIT 1",
        [trimmed],
        |r| r.get(0),
    )?;
    Ok(id)
}

/// One-time (and idempotent) backfill populating `track_artists` and `tracks.artist_display`
/// from existing artist rows without touching playlists, favourites, or play history.
pub fn backfill_track_artists_in_tx(tx: &Transaction<'_>) -> AppResult<()> {
    let rows: Vec<(i64, Option<String>, Option<i64>)> = {
        let mut stmt = tx.prepare(
            "SELECT t.id, COALESCE(t.artist_display, ar.name), t.artwork_id
             FROM tracks t
             LEFT JOIN artists ar ON ar.id = t.artist_id",
        )?;
        let iter = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        let mut list = Vec::new();
        for item in iter {
            list.push(item?);
        }
        list
    };

    for (track_id, raw_artist, artwork_id) in rows {
        tx.execute("DELETE FROM track_artists WHERE track_id = ?1", [track_id])?;
        let display = normalize_artist_display(raw_artist.as_deref());
        let credits = raw_artist
            .as_deref()
            .map(split_artist_credits)
            .unwrap_or_default();

        let mut primary_id: Option<i64> = None;
        for credit in credits {
            let aid = get_or_create_artist_in_tx(tx, &credit, artwork_id)?;
            if primary_id.is_none() {
                primary_id = Some(aid);
            }
            tx.execute(
                "INSERT OR IGNORE INTO track_artists (track_id, artist_id) VALUES (?1, ?2)",
                params![track_id, aid],
            )?;
        }

        tx.execute(
            "UPDATE tracks SET artist_id = ?1, artist_display = ?2 WHERE id = ?3",
            params![primary_id, display, track_id],
        )?;
    }

    prune_orphans_in_tx(tx)?;
    Ok(())
}

fn get_or_create_album_in_tx(
    tx: &Transaction<'_>,
    title: &str,
    album_artist_id: Option<i64>,
    year: Option<i64>,
    artwork_id: Option<i64>,
) -> AppResult<i64> {
    let trimmed = title.trim();
    let existing: Option<i64> = if let Some(aa_id) = album_artist_id {
        tx.query_row(
            "SELECT id FROM albums WHERE title = ?1 AND album_artist_id = ?2",
            params![trimmed, aa_id],
            |r| r.get(0),
        )
        .optional()?
    } else {
        tx.query_row(
            "SELECT id FROM albums WHERE title = ?1 AND album_artist_id IS NULL",
            [trimmed],
            |r| r.get(0),
        )
        .optional()?
    };

    if let Some(id) = existing {
        if year.is_some() || artwork_id.is_some() {
            tx.execute(
                "UPDATE albums SET
                    year = COALESCE(year, ?1),
                    artwork_id = COALESCE(artwork_id, ?2),
                    updated_at = unixepoch()
                 WHERE id = ?3",
                params![year, artwork_id, id],
            )?;
        }
        return Ok(id);
    }

    tx.execute(
        "INSERT INTO albums (title, album_artist_id, year, artwork_id)
         VALUES (?1, ?2, ?3, ?4)",
        params![trimmed, album_artist_id, year, artwork_id],
    )?;
    Ok(tx.last_insert_rowid())
}

pub fn upsert_track_in_tx(tx: &Transaction<'_>, input: &UpsertTrackInput) -> AppResult<bool> {
    let existed: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM tracks WHERE provider_id = 'local' AND path = ?1)",
        [&input.path],
        |r| r.get(0),
    )?;

    let artist_display = normalize_artist_display(input.artist.as_deref());
    let credits = input
        .artist
        .as_deref()
        .map(split_artist_credits)
        .unwrap_or_default();

    let mut linked_artist_ids: Vec<(String, i64)> = Vec::with_capacity(credits.len());
    for credit in &credits {
        let aid = get_or_create_artist_in_tx(tx, credit, input.artwork_id)?;
        linked_artist_ids.push((credit.to_ascii_lowercase(), aid));
    }

    let artist_id = linked_artist_ids.first().map(|(_, id)| *id);

    // Never create standalone 0-track ghost artist rows from `album_artist` alone:
    // match against this track's own parsed credits or already-linked track artists, else primary artist.
    let album_artist_id = match input
        .album_artist
        .as_deref()
        .map(str::trim)
        .filter(|s| !is_placeholder_artist(s))
    {
        Some(aa_name) => {
            let aa_lower = aa_name.to_ascii_lowercase();
            if let Some((_, aid)) = linked_artist_ids.iter().find(|(n, _)| *n == aa_lower) {
                Some(*aid)
            } else {
                tx.query_row(
                    "SELECT ar.id FROM artists ar
                     INNER JOIN track_artists ta ON ta.artist_id = ar.id
                     WHERE LOWER(ar.name) = LOWER(?1)
                     LIMIT 1",
                    [aa_name],
                    |r| r.get::<_, i64>(0),
                )
                .optional()?
                .or(artist_id)
            }
        }
        None => artist_id,
    };

    let album_id = match input.album.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(title) => Some(get_or_create_album_in_tx(
            tx,
            title,
            album_artist_id,
            input.year,
            input.artwork_id,
        )?),
        None => None,
    };

    tx.execute(
        "INSERT INTO tracks (
            library_root_id, provider_id, path, title, artist_id, artist_display, album_id, artwork_id,
            track_number, disc_number, year, genre, duration_ms, sample_rate,
            bitrate_kbps, channels, format, file_size_bytes, mtime_ms, updated_at
         )
         VALUES (?1, 'local', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, unixepoch())
         ON CONFLICT(provider_id, path) DO UPDATE SET
            library_root_id = excluded.library_root_id,
            title = excluded.title,
            artist_id = excluded.artist_id,
            artist_display = excluded.artist_display,
            album_id = excluded.album_id,
            artwork_id = excluded.artwork_id,
            track_number = excluded.track_number,
            disc_number = excluded.disc_number,
            year = excluded.year,
            genre = excluded.genre,
            duration_ms = excluded.duration_ms,
            sample_rate = excluded.sample_rate,
            bitrate_kbps = excluded.bitrate_kbps,
            channels = excluded.channels,
            format = excluded.format,
            file_size_bytes = excluded.file_size_bytes,
            mtime_ms = excluded.mtime_ms,
            updated_at = unixepoch()",
        params![
            input.library_root_id,
            input.path,
            input.title,
            artist_id,
            artist_display,
            album_id,
            input.artwork_id,
            input.track_number,
            input.disc_number,
            input.year,
            input.genre,
            input.duration_ms,
            input.sample_rate,
            input.bitrate_kbps,
            input.channels,
            input.format,
            input.file_size_bytes,
            input.mtime_ms,
        ],
    )?;

    let track_id: i64 = tx.query_row(
        "SELECT id FROM tracks WHERE provider_id = 'local' AND path = ?1",
        [&input.path],
        |r| r.get(0),
    )?;
    tx.execute("DELETE FROM track_artists WHERE track_id = ?1", [track_id])?;
    for (_, aid) in linked_artist_ids {
        tx.execute(
            "INSERT OR IGNORE INTO track_artists (track_id, artist_id) VALUES (?1, ?2)",
            params![track_id, aid],
        )?;
    }

    Ok(!existed)
}

pub fn delete_tracks_by_ids(db: &Database, ids: &[i64]) -> AppResult<usize> {
    if ids.is_empty() {
        return Ok(0);
    }

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        let mut deleted = 0usize;
        {
            let mut stmt = tx.prepare("DELETE FROM tracks WHERE id = ?1")?;
            for id in ids {
                deleted += stmt.execute([id])?;
            }
        }
        prune_orphans_in_tx(&tx)?;
        tx.commit()?;
        Ok(deleted)
    })
}

pub fn prune_orphans_in_tx(tx: &Transaction<'_>) -> AppResult<()> {
    tx.execute(
        "DELETE FROM albums
         WHERE id NOT IN (SELECT DISTINCT album_id FROM tracks WHERE album_id IS NOT NULL)",
        [],
    )?;
    tx.execute(
        "DELETE FROM artists
         WHERE id NOT IN (SELECT DISTINCT artist_id FROM track_artists)",
        [],
    )?;
    Ok(())
}

pub fn get_tracks(db: &Database, query: Option<TrackQuery>) -> AppResult<Vec<TrackRow>> {
    let q = query.unwrap_or_default();
    let is_added = q.sort_by.as_deref() == Some("added");
    let sort_col = match q.sort_by.as_deref() {
        Some("artist") => "COALESCE(t.artist_display, ar.name, '') COLLATE NOCASE",
        Some("album") => "COALESCE(al.title, '') COLLATE NOCASE",
        Some("duration") => "t.duration_ms",
        Some("year") => "COALESCE(t.year, 0)",
        Some("added") => "t.created_at",
        _ => "t.title COLLATE NOCASE",
    };
    let sort_dir = match q.sort_dir.as_deref() {
        Some("desc") | Some("DESC") => "DESC",
        _ => "ASC",
    };
    let tie_break = if is_added {
        format!("t.id {sort_dir}")
    } else {
        "t.title COLLATE NOCASE ASC, t.id ASC".to_string()
    };
    let limit = q.limit.unwrap_or(1000).clamp(1, 5000);
    let offset = q.offset.unwrap_or(0).max(0);

    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         ORDER BY {sort_col} {sort_dir}, {tie_break}
         LIMIT ?1 OFFSET ?2"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![limit, offset], map_track_row)?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row?);
        }
        Ok(tracks)
    })
}

pub fn get_albums(db: &Database) -> AppResult<Vec<AlbumSummary>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT
                al.id,
                al.title,
                al.album_artist_id,
                ar.name AS artist_name,
                al.year,
                COUNT(t.id) AS track_count,
                COALESCE(SUM(t.duration_ms), 0) AS total_duration_ms,
                COALESCE(aw.thumb_path, aw.cache_path) AS artwork_thumb_path,
                COALESCE(aw.large_path, aw.cache_path) AS artwork_large_path,
                aw.dominant_hex,
                aw.accent_hex,
                al.created_at
             FROM albums al
             LEFT JOIN artists ar ON ar.id = al.album_artist_id
             LEFT JOIN tracks t ON t.album_id = al.id
             LEFT JOIN artwork_assets aw ON aw.id = al.artwork_id
             GROUP BY al.id
             ORDER BY al.created_at DESC, al.title COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(AlbumSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                artist_id: row.get(2)?,
                artist_name: row.get(3)?,
                year: row.get(4)?,
                track_count: row.get(5)?,
                total_duration_ms: row.get(6)?,
                artwork_thumb_path: row.get(7)?,
                artwork_large_path: row.get(8)?,
                dominant_hex: row.get(9)?,
                accent_hex: row.get(10)?,
                created_at: row.get(11)?,
            })
        })?;

        let mut albums = Vec::new();
        for row in rows {
            albums.push(row?);
        }
        Ok(albums)
    })
}

pub fn get_album_tracks(db: &Database, album_id: i64) -> AppResult<Vec<TrackRow>> {
    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE t.album_id = ?1
         ORDER BY COALESCE(t.disc_number, 1) ASC, COALESCE(t.track_number, 9999) ASC, t.title COLLATE NOCASE ASC"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([album_id], map_track_row)?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row?);
        }
        Ok(tracks)
    })
}

pub fn get_artists(db: &Database) -> AppResult<Vec<ArtistSummary>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT
                ar.id,
                ar.name,
                COUNT(DISTINCT t.album_id) AS album_count,
                COUNT(DISTINCT ta.track_id) AS track_count,
                COALESCE(aw.thumb_path, aw.cache_path) AS artwork_thumb_path,
                aw.dominant_hex
             FROM artists ar
             INNER JOIN track_artists ta ON ta.artist_id = ar.id
             INNER JOIN tracks t ON t.id = ta.track_id
             LEFT JOIN artwork_assets aw ON aw.id = ar.artwork_id
             WHERE TRIM(ar.name) <> ''
               AND LOWER(TRIM(ar.name)) <> 'unknown artist'
             GROUP BY ar.id
             HAVING COUNT(DISTINCT ta.track_id) > 0
             ORDER BY ar.name COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(ArtistSummary {
                id: row.get(0)?,
                name: row.get(1)?,
                album_count: row.get(2)?,
                track_count: row.get(3)?,
                artwork_thumb_path: row.get(4)?,
                dominant_hex: row.get(5)?,
            })
        })?;

        let mut artists = Vec::new();
        for row in rows {
            artists.push(row?);
        }
        Ok(artists)
    })
}

pub fn get_artist_tracks(db: &Database, artist_id: i64) -> AppResult<Vec<TrackRow>> {
    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         INNER JOIN track_artists ta ON ta.track_id = t.id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE ta.artist_id = ?1
         ORDER BY COALESCE(al.year, 0) DESC, COALESCE(al.title, '') COLLATE NOCASE ASC,
                  COALESCE(t.disc_number, 1) ASC, COALESCE(t.track_number, 9999) ASC, t.title COLLATE NOCASE ASC"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([artist_id], map_track_row)?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row?);
        }
        Ok(tracks)
    })
}

/// Converts raw user input into a safe SQLite FTS5 prefix-matching expression.
pub fn build_fts_prefix_query(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split(|c: char| !c.is_alphanumeric() && c != '_' && c != '\'')
        .filter(|tok| !tok.is_empty())
        .map(|tok| format!("\"{}\"*", tok.replace('"', "")))
        .collect();

    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" "))
    }
}

pub fn search_library(db: &Database, raw_query: &str) -> AppResult<Vec<TrackRow>> {
    let Some(fts_query) = build_fts_prefix_query(raw_query) else {
        return Ok(Vec::new());
    };

    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks_fts
         INNER JOIN tracks t ON t.id = tracks_fts.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE tracks_fts MATCH ?1
         ORDER BY bm25(tracks_fts), t.title COLLATE NOCASE ASC
         LIMIT 200"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([fts_query], map_track_row)?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row?);
        }
        Ok(tracks)
    })
}

pub fn get_library_stats(db: &Database) -> AppResult<LibraryStats> {
    db.with_conn(|conn| {
        let track_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM tracks", [], |r| r.get(0))?;
        let album_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM albums", [], |r| r.get(0))?;
        let artist_count: i64 =
            conn.query_row("SELECT COUNT(DISTINCT artist_id) FROM track_artists", [], |r| r.get(0))?;
        let root_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM library_roots", [], |r| r.get(0))?;
        Ok(LibraryStats {
            track_count,
            album_count,
            artist_count,
            root_count,
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_input(root_id: i64, path: &str, title: &str, artist: Option<&str>, album: Option<&str>, album_artist: Option<&str>) -> UpsertTrackInput {
        UpsertTrackInput {
            library_root_id: root_id,
            path: path.into(),
            title: title.into(),
            artist: artist.map(str::to_string),
            album: album.map(str::to_string),
            album_artist: album_artist.map(str::to_string),
            track_number: Some(1),
            disc_number: Some(1),
            year: Some(2020),
            genre: None,
            duration_ms: 180_000,
            sample_rate: Some(44_100),
            bitrate_kbps: Some(900),
            channels: Some(2),
            format: "flac".into(),
            file_size_bytes: 1000,
            mtime_ms: 1000,
            artwork_id: None,
        }
    }

    #[test]
    fn split_artist_credits_handles_all_delimiters_and_excludes_placeholders() {
        assert_eq!(
            split_artist_credits("Charlie Puth, Selena Gomez"),
            vec!["Charlie Puth", "Selena Gomez"]
        );
        assert_eq!(
            split_artist_credits("Artist A; Artist B FEAT. Artist C Ft. Artist D featuring artist a"),
            vec!["Artist A", "Artist B", "Artist C", "Artist D"]
        );
        assert!(split_artist_credits("").is_empty());
        assert!(split_artist_credits("   ").is_empty());
        assert!(split_artist_credits("Unknown Artist").is_empty());
        assert_eq!(
            split_artist_credits("Real Name; Unknown Artist"),
            vec!["Real Name"]
        );
    }

    #[test]
    fn multi_artist_normalization_prevents_ghosts_and_queries_via_join_table() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_art_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Database::open_in_memory().unwrap();
        let root = add_library_root(&db, dir.to_str().unwrap()).unwrap();

        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            // Multi-artist track with standalone album_artist that must NOT become a 0-track ghost.
            upsert_track_in_tx(
                &tx,
                &make_input(
                    root.id,
                    "/music/we_dont_talk.flac",
                    "We Don't Talk Anymore",
                    Some("Charlie Puth, Selena Gomez"),
                    Some("Nine Track Mind"),
                    Some("Various Artists"),
                ),
            )?;
            // Solo track for Selena Gomez on a different album.
            upsert_track_in_tx(
                &tx,
                &make_input(
                    root.id,
                    "/music/lose_you.flac",
                    "Lose You To Love Me",
                    Some("Selena Gomez"),
                    Some("Rare"),
                    Some("Selena Gomez"),
                ),
            )?;
            // Missing / placeholder artist track must NOT create an Unknown Artist row.
            upsert_track_in_tx(
                &tx,
                &make_input(
                    root.id,
                    "/music/mystery.wav",
                    "Mystery",
                    Some("Unknown Artist"),
                    None,
                    None,
                ),
            )?;
            upsert_track_in_tx(
                &tx,
                &make_input(root.id, "/music/blank.wav", "Blank", None, None, None),
            )?;
            tx.commit()?;
            Ok(())
        })
        .unwrap();

        // Tracks preserve full raw credit string (or None for missing/placeholder).
        let tracks = get_tracks(&db, None).unwrap();
        let duet = tracks.iter().find(|t| t.title == "We Don't Talk Anymore").unwrap();
        assert_eq!(duet.artist_name.as_deref(), Some("Charlie Puth, Selena Gomez"));
        let mystery = tracks.iter().find(|t| t.title == "Mystery").unwrap();
        assert_eq!(mystery.artist_name, None);

        // Artists view contains ONLY Charlie Puth (1 trk, 1 alb) and Selena Gomez (2 trk, 2 alb).
        let artists = get_artists(&db).unwrap();
        assert_eq!(artists.len(), 2);
        assert_eq!(artists[0].name, "Charlie Puth");
        assert_eq!(artists[0].track_count, 1);
        assert_eq!(artists[0].album_count, 1);
        assert_eq!(artists[1].name, "Selena Gomez");
        assert_eq!(artists[1].track_count, 2);
        assert_eq!(artists[1].album_count, 2);

        // Both artists return the duet through `track_artists`.
        let charlie_tracks = get_artist_tracks(&db, artists[0].id).unwrap();
        assert_eq!(charlie_tracks.len(), 1);
        let selena_tracks = get_artist_tracks(&db, artists[1].id).unwrap();
        assert_eq!(selena_tracks.len(), 2);

        // Stats match `get_artists()` count.
        let stats = get_library_stats(&db).unwrap();
        assert_eq!(stats.artist_count, 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backfill_splits_legacy_artists_without_deleting_user_data() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_bf_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Database::open_in_memory().unwrap();
        let root = add_library_root(&db, dir.to_str().unwrap()).unwrap();

        let track_id: i64 = db
            .with_conn(|conn| {
                conn.execute("INSERT INTO artists (name) VALUES ('Alpha feat. Beta')", [])?;
                let legacy_aid = conn.last_insert_rowid();
                conn.execute(
                    "INSERT INTO tracks (library_root_id, provider_id, path, title, artist_id, format)
                     VALUES (?1, 'local', '/music/legacy.mp3', 'Legacy', ?2, 'mp3')",
                    params![root.id, legacy_aid],
                )?;
                let tid = conn.last_insert_rowid();
                // Insert orphan ghost artist, favourite, playlist item, and history row.
                conn.execute("INSERT INTO artists (name) VALUES ('Ghost Artist')", [])?;
                conn.execute("INSERT INTO favourites (track_id) VALUES (?1)", [tid])?;
                conn.execute("INSERT INTO playlists (name) VALUES ('Saved')", [])?;
                let pid = conn.last_insert_rowid();
                conn.execute(
                    "INSERT INTO playlist_items (playlist_id, track_id, position) VALUES (?1, ?2, 0)",
                    params![pid, tid],
                )?;
                conn.execute(
                    "INSERT INTO play_history (track_id, played_ms, completed) VALUES (?1, 60000, 1)",
                    [tid],
                )?;
                Ok(tid)
            })
            .unwrap();

        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            backfill_track_artists_in_tx(&tx)?;
            tx.commit()?;
            Ok(())
        })
        .unwrap();

        let artists = get_artists(&db).unwrap();
        assert_eq!(
            artists.iter().map(|a| a.name.as_str()).collect::<Vec<_>>(),
            vec!["Alpha", "Beta"]
        );
        // Raw credit preserved on track display, user data completely untouched.
        let tracks = get_tracks(&db, None).unwrap();
        assert_eq!(tracks[0].artist_name.as_deref(), Some("Alpha feat. Beta"));
        assert!(db
            .with_conn(|c| Ok(c.query_row(
                "SELECT EXISTS(SELECT 1 FROM favourites WHERE track_id = ?1)",
                [track_id],
                |r| r.get::<_, bool>(0),
            )?))
            .unwrap());
        assert_eq!(
            db.with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM playlist_items", [], |r| r.get::<_, i64>(0))?))
                .unwrap(),
            1
        );
        assert_eq!(
            db.with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM play_history", [], |r| r.get::<_, i64>(0))?))
                .unwrap(),
            1
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
