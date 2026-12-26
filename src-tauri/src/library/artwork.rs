use std::collections::HashMap;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};

use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};

use crate::db::repo::library::{
    find_artwork_by_hash, insert_or_update_artwork_asset, InsertArtworkAsset,
};
use crate::db::Database;
use crate::error::{AppError, AppResult};

pub const DEFAULT_DOMINANT_HEX: &str = "#FF4E6B";
pub const DEFAULT_ACCENT_HEX: &str = "#FA243C";
pub const THUMB_MAX_DIM: u32 = 256;
pub const LARGE_MAX_DIM: u32 = 600;
const JPEG_QUALITY: u8 = 85;

const SIDECAR_BASENAMES: &[&str] = &["cover", "folder", "front", "album"];
const SIDECAR_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp"];

/// Finds the highest-priority sidecar cover image in `dir` (case-insensitive).
pub fn find_sidecar_artwork(dir: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    let mut candidates: Vec<(usize, usize, PathBuf)> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());

        if let (Some(stem), Some(ext)) = (stem, ext) {
            if let (Some(name_rank), Some(ext_rank)) = (
                SIDECAR_BASENAMES.iter().position(|n| *n == stem),
                SIDECAR_EXTENSIONS.iter().position(|e| *e == ext),
            ) {
                candidates.push((name_rank, ext_rank, path));
            }
        }
    }

    candidates.sort_by_key(|(name_rank, ext_rank, _)| (*name_rank, *ext_rank));
    candidates.into_iter().next().map(|(_, _, path)| path)
}

/// Resolves raw artwork bytes in priority order: embedded picture first, sidecar file second.
pub fn resolve_artwork_bytes(embedded: Option<&[u8]>, track_dir: &Path) -> Option<Vec<u8>> {
    if let Some(bytes) = embedded {
        if !bytes.is_empty() {
            return Some(bytes.to_vec());
        }
    }
    let sidecar = find_sidecar_artwork(track_dir)?;
    fs::read(sidecar).ok().filter(|bytes| !bytes.is_empty())
}

fn resize_if_larger(img: &DynamicImage, max_dim: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    if w <= max_dim && h <= max_dim {
        img.clone()
    } else {
        img.resize(max_dim, max_dim, FilterType::Lanczos3)
    }
}

fn encode_jpeg(img: &DynamicImage, path: &Path) -> AppResult<u64> {
    let rgb = img.to_rgb8();
    let mut buf = Vec::new();
    let mut encoder = JpegEncoder::new_with_quality(&mut buf, JPEG_QUALITY);
    encoder
        .encode_image(&rgb)
        .map_err(|e| AppError::Artwork(format!("Failed to encode JPEG artwork: {e}")))?;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let size = buf.len() as u64;
    fs::write(path, buf)?;
    Ok(size)
}

fn rgb_to_hex(r: u8, g: u8, b: u8) -> String {
    format!("#{r:02X}{g:02X}{b:02X}")
}

fn lift_for_dark_ui(r: u8, g: u8, b: u8) -> (u8, u8, u8) {
    let luma = 0.2126 * (r as f32 / 255.0)
        + 0.7152 * (g as f32 / 255.0)
        + 0.0722 * (b as f32 / 255.0);
    if luma >= 0.30 {
        return (r, g, b);
    }
    let factor = if luma > 0.01 { 0.34 / luma } else { 1.0 };
    let clamp = |v: f32| v.round().clamp(0.0, 255.0) as u8;
    (
        clamp(r as f32 * factor),
        clamp(g as f32 * factor),
        clamp(b as f32 * factor),
    )
}

fn slightly_shift_accent(r: u8, g: u8, b: u8) -> (u8, u8, u8) {
    let shift = |v: u8, delta: i16| (v as i16 + delta).clamp(0, 255) as u8;
    (shift(r, 20), shift(g, -18), shift(b, 8))
}

/// Extracts contrast-safe `(dominant_hex, accent_hex)` from an image.
/// Falls back to `#FF4E6B` / `#FA243C` when the image is monochrome, too dark, or washed out.
pub fn extract_palette_hex(img: &DynamicImage) -> (String, String) {
    let sample = img.resize_exact(64, 64, FilterType::Triangle).to_rgba8();
    let mut opaque_pixels = 0usize;
    let mut chromatic_pixels = 0usize;
    let mut buckets: HashMap<(u8, u8, u8), (usize, u64, u64, u64)> = HashMap::new();

    for pixel in sample.pixels() {
        let [r, g, b, a] = pixel.0;
        if a < 128 {
            continue;
        }
        opaque_pixels += 1;

        let rf = r as f32 / 255.0;
        let gf = g as f32 / 255.0;
        let bf = b as f32 / 255.0;
        let max_c = rf.max(gf).max(bf);
        let min_c = rf.min(gf).min(bf);
        let luma = 0.2126 * rf + 0.7152 * gf + 0.0722 * bf;
        let sat = if max_c > 0.0 {
            (max_c - min_c) / max_c
        } else {
            0.0
        };

        // Ignore near-black, near-white, and near-monochrome pixels.
        if luma < 0.08 || luma > 0.92 || sat < 0.18 {
            continue;
        }
        chromatic_pixels += 1;

        let key = (r >> 4, g >> 4, b >> 4);
        let entry = buckets.entry(key).or_insert((0, 0, 0, 0));
        entry.0 += 1;
        entry.1 += r as u64;
        entry.2 += g as u64;
        entry.3 += b as u64;
    }

    if opaque_pixels == 0 || chromatic_pixels * 20 < opaque_pixels {
        return (
            DEFAULT_DOMINANT_HEX.to_string(),
            DEFAULT_ACCENT_HEX.to_string(),
        );
    }

    let mut ranked: Vec<((u8, u8, u8), (usize, u64, u64, u64))> = buckets.into_iter().collect();
    ranked.sort_by(|a, b| b.1 .0.cmp(&a.1 .0));

    let (dom_key, (dom_count, dom_r, dom_g, dom_b)) = ranked[0];
    let avg_r = (dom_r / dom_count as u64) as u8;
    let avg_g = (dom_g / dom_count as u64) as u8;
    let avg_b = (dom_b / dom_count as u64) as u8;
    let (dr, dg, db) = lift_for_dark_ui(avg_r, avg_g, avg_b);

    let accent_rgb = ranked
        .iter()
        .skip(1)
        .find(|(key, _)| {
            let dist = key.0.abs_diff(dom_key.0)
                + key.1.abs_diff(dom_key.1)
                + key.2.abs_diff(dom_key.2);
            dist >= 3
        })
        .map(|(_, (cnt, sr, sg, sb))| {
            lift_for_dark_ui(
                (*sr / *cnt as u64) as u8,
                (*sg / *cnt as u64) as u8,
                (*sb / *cnt as u64) as u8,
            )
        })
        .unwrap_or_else(|| slightly_shift_accent(dr, dg, db));

    (
        rgb_to_hex(dr, dg, db),
        rgb_to_hex(accent_rgb.0, accent_rgb.1, accent_rgb.2),
    )
}

/// Content-addressable artwork cache using BLAKE3 deduplication.
/// Reuses existing DB rows and disk thumbnails when the hash already exists.
pub fn cache_artwork(db: &Database, artwork_dir: &Path, raw_bytes: &[u8]) -> AppResult<i64> {
    let hash = blake3::hash(raw_bytes).to_hex().to_string();

    if let Some(existing) = find_artwork_by_hash(db, &hash)? {
        if Path::new(&existing.thumb_path).exists() && Path::new(&existing.large_path).exists() {
            return Ok(existing.id);
        }
    }

    let decoded = image::load_from_memory(raw_bytes)
        .map_err(|e| AppError::Artwork(format!("Failed to decode artwork image: {e}")))?;

    // Validate readable bytes via Cursor fallback if needed (no-op once decoded).
    let _ = Cursor::new(raw_bytes);
    let (width, height) = decoded.dimensions();
    let (dominant_hex, accent_hex) = extract_palette_hex(&decoded);

    fs::create_dir_all(artwork_dir)?;
    let thumb_path = artwork_dir.join(format!("{hash}_256.jpg"));
    let large_path = artwork_dir.join(format!("{hash}_600.jpg"));

    let thumb_img = resize_if_larger(&decoded, THUMB_MAX_DIM);
    let large_img = resize_if_larger(&decoded, LARGE_MAX_DIM);

    let thumb_bytes = encode_jpeg(&thumb_img, &thumb_path)?;
    let large_bytes = encode_jpeg(&large_img, &large_path)?;

    let thumb_str = thumb_path.to_string_lossy().into_owned();
    let large_str = large_path.to_string_lossy().into_owned();

    insert_or_update_artwork_asset(
        db,
        InsertArtworkAsset {
            content_hash: &hash,
            mime_type: "image/jpeg",
            width: width as i64,
            height: height as i64,
            thumb_path: &thumb_str,
            large_path: &large_str,
            byte_size: (thumb_bytes + large_bytes) as i64,
            dominant_hex: &dominant_hex,
            accent_hex: &accent_hex,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, Rgb};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock after epoch")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "moss_art_{label}_{}_{}",
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn make_png_bytes(width: u32, height: u32, color: Rgb<u8>) -> Vec<u8> {
        let img: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::from_pixel(width, height, color);
        let mut bytes = Vec::new();
        DynamicImage::ImageRgb8(img)
            .write_to(&mut Cursor::new(&mut bytes), image::ImageFormat::Png)
            .unwrap();
        bytes
    }

    #[test]
    fn sidecar_discovery_respects_priority_and_case() {
        let dir = unique_temp_dir("sidecar");
        fs::write(dir.join("album.png"), b"album").unwrap();
        fs::write(dir.join("Folder.JPG"), b"folder").unwrap();
        assert_eq!(
            find_sidecar_artwork(&dir).and_then(|p| p.file_name().map(|n| n.to_owned())),
            Some("Folder.JPG".into())
        );

        fs::write(dir.join("COVER.PNG"), b"cover").unwrap();
        assert_eq!(
            find_sidecar_artwork(&dir).and_then(|p| p.file_name().map(|n| n.to_owned())),
            Some("COVER.PNG".into())
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blake3_deduplication_and_palette_extraction() {
        let cache_dir = unique_temp_dir("cache");
        let db = Database::open_in_memory().unwrap();

        let blue_png = make_png_bytes(400, 400, Rgb([40, 110, 220]));
        let id1 = cache_artwork(&db, &cache_dir, &blue_png).unwrap();
        let id2 = cache_artwork(&db, &cache_dir, &blue_png).unwrap();
        assert_eq!(id1, id2, "identical bytes should reuse cached artwork row");

        let count: i64 = db
            .with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM artwork_assets", [], |r| r.get(0))?))
            .unwrap();
        assert_eq!(count, 1);

        let (dom, accent): (String, String) = db
            .with_conn(|c| {
                Ok(c.query_row(
                    "SELECT dominant_hex, accent_hex FROM artwork_assets WHERE id = ?1",
                    [id1],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?)
            })
            .unwrap();
        assert!(dom.starts_with('#') && dom.len() == 7);
        assert!(accent.starts_with('#') && accent.len() == 7);
        assert_ne!(dom, DEFAULT_DOMINANT_HEX, "chromatic blue should not use fallback");

        // Monochrome image should fall back to Moss defaults.
        let gray = DynamicImage::ImageRgb8(ImageBuffer::from_pixel(64, 64, Rgb([40, 40, 40])));
        assert_eq!(
            extract_palette_hex(&gray),
            (
                DEFAULT_DOMINANT_HEX.to_string(),
                DEFAULT_ACCENT_HEX.to_string()
            )
        );

        let _ = fs::remove_dir_all(&cache_dir);
    }
}

