use std::collections::HashSet;

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::repo::library::{TrackRow, TRACK_SELECT_COLUMNS};
use crate::db::Database;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistSummary {
    pub id: i64,
    pub name: String,
    pub description: Option<String>,
    pub track_count: i64,
    pub total_duration_ms: i64,
    pub cover_paths: Vec<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistTrackItem {
    pub position: i64,
    pub added_at: i64,
    pub track: TrackRow,
}

fn validate_playlist_name(name: &str) -> AppResult<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Playlist name cannot be empty".into(),
        ));
    }
    if trimmed.chars().count() > 200 {
        return Err(AppError::Validation(
            "Playlist name must be 200 characters or fewer".into(),
        ));
    }
    Ok(trimmed.to_string())
}

fn normalize_description(description: Option<String>) -> Option<String> {
    description
        .map(|d| d.trim().to_string())
        .filter(|d| !d.is_empty())
}

pub fn list_playlists(db: &Database) -> AppResult<Vec<PlaylistSummary>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT
                p.id,
                p.name,
                p.description,
                COUNT(pi.id) AS track_count,
                COALESCE(SUM(t.duration_ms), 0) AS total_duration_ms,
                p.created_at,
                p.updated_at
             FROM playlists p
             LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
             LEFT JOIN tracks t ON t.id = pi.track_id
             GROUP BY p.id
             ORDER BY p.updated_at DESC, p.created_at DESC, p.id DESC",
        )?;

        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
                row.get::<_, i64>(5)?,
                row.get::<_, i64>(6)?,
            ))
        })?;

        let mut playlists = Vec::new();
        let mut cover_stmt = conn.prepare(
            "SELECT DISTINCT COALESCE(aw.thumb_path, aw.cache_path) AS thumb
             FROM playlist_items pi
             INNER JOIN tracks t ON t.id = pi.track_id
             LEFT JOIN albums al ON al.id = t.album_id
             INNER JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
             WHERE pi.playlist_id = ?1
             ORDER BY pi.position ASC
             LIMIT 4",
        )?;

        for row in rows {
            let (id, name, description, track_count, total_duration_ms, created_at, updated_at) =
                row?;
            let cover_paths: Vec<String> = cover_stmt
                .query_map([id], |r| r.get::<_, String>(0))?
                .filter_map(Result::ok)
                .collect();

            playlists.push(PlaylistSummary {
                id,
                name,
                description,
                track_count,
                total_duration_ms,
                cover_paths,
                created_at,
                updated_at,
            });
        }
        Ok(playlists)
    })
}

pub fn get_playlist_summary(db: &Database, playlist_id: i64) -> AppResult<PlaylistSummary> {
    list_playlists(db)?
        .into_iter()
        .find(|p| p.id == playlist_id)
        .ok_or_else(|| AppError::NotFound(format!("Playlist {playlist_id} not found")))
}

pub fn get_playlist_tracks(db: &Database, playlist_id: i64) -> AppResult<Vec<PlaylistTrackItem>> {
    let sql = format!(
        "SELECT pi.position, pi.added_at, {TRACK_SELECT_COLUMNS}
         FROM playlist_items pi
         INNER JOIN tracks t ON t.id = pi.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE pi.playlist_id = ?1
         ORDER BY pi.position ASC"
    );

    db.with_conn(|conn| {
        let exists: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM playlists WHERE id = ?1)",
            [playlist_id],
            |r| r.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound(format!(
                "Playlist {playlist_id} not found"
            )));
        }

        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([playlist_id], |row| {
            let position: i64 = row.get(0)?;
            let added_at: i64 = row.get(1)?;
            let track = TrackRow {
                id: row.get(2)?,
                library_root_id: row.get(3)?,
                provider_id: row.get(4)?,
                external_id: row.get(5)?,
                path: row.get(6)?,
                title: row.get(7)?,
                artist_id: row.get(8)?,
                artist_name: row.get(9)?,
                album_id: row.get(10)?,
                album_title: row.get(11)?,
                track_number: row.get(12)?,
                disc_number: row.get(13)?,
                year: row.get(14)?,
                genre: row.get(15)?,
                duration_ms: row.get(16)?,
                sample_rate: row.get(17)?,
                bitrate_kbps: row.get(18)?,
                format: row.get(19)?,
                artwork_thumb_path: row.get(20)?,
                artwork_large_path: row.get(21)?,
                dominant_hex: row.get(22)?,
                accent_hex: row.get(23)?,
                replaygain_track_db: row.get(24)?,
                lyrics_path: row.get(25)?,
                created_at: row.get(26)?,
            };
            Ok(PlaylistTrackItem {
                position,
                added_at,
                track,
            })
        })?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row?);
        }
        Ok(items)
    })
}

pub fn create_playlist(
    db: &Database,
    name: &str,
    description: Option<String>,
) -> AppResult<PlaylistSummary> {
    let valid_name = validate_playlist_name(name)?;
    let desc = normalize_description(description);

    let id = db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO playlists (name, description) VALUES (?1, ?2)",
            params![valid_name, desc],
        )?;
        Ok(conn.last_insert_rowid())
    })?;

    get_playlist_summary(db, id)
}

pub fn rename_playlist(
    db: &Database,
    playlist_id: i64,
    name: &str,
    description: Option<String>,
) -> AppResult<PlaylistSummary> {
    let valid_name = validate_playlist_name(name)?;
    let desc = normalize_description(description);

    db.with_conn(|conn| {
        let affected = conn.execute(
            "UPDATE playlists
             SET name = ?1, description = ?2, updated_at = unixepoch()
             WHERE id = ?3",
            params![valid_name, desc, playlist_id],
        )?;
        if affected == 0 {
            return Err(AppError::NotFound(format!(
                "Playlist {playlist_id} not found"
            )));
        }
        Ok(())
    })?;

    get_playlist_summary(db, playlist_id)
}

pub fn delete_playlist(db: &Database, playlist_id: i64) -> AppResult<()> {
    db.with_conn(|conn| {
        let affected = conn.execute("DELETE FROM playlists WHERE id = ?1", [playlist_id])?;
        if affected == 0 {
            return Err(AppError::NotFound(format!(
                "Playlist {playlist_id} not found"
            )));
        }
        Ok(())
    })
}

/// Appends unique tracks sequentially at `MAX(position) + 1` inside a single transaction.
/// Returns the number of newly added tracks.
pub fn add_tracks_to_playlist(
    db: &Database,
    playlist_id: i64,
    track_ids: &[i64],
) -> AppResult<usize> {
    if track_ids.is_empty() {
        return Ok(0);
    }

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;

        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM playlists WHERE id = ?1)",
            [playlist_id],
            |r| r.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound(format!(
                "Playlist {playlist_id} not found"
            )));
        }

        let mut existing_ids: HashSet<i64> = {
            let mut stmt =
                tx.prepare("SELECT track_id FROM playlist_items WHERE playlist_id = ?1")?;
            let rows = stmt.query_map([playlist_id], |r| r.get::<_, i64>(0))?;
            rows.filter_map(Result::ok).collect()
        };

        let mut next_pos: i64 = tx
            .query_row(
                "SELECT COALESCE(MAX(position) + 1, 0) FROM playlist_items WHERE playlist_id = ?1",
                [playlist_id],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(0);

        let mut added = 0usize;
        {
            let mut insert_stmt = tx.prepare(
                "INSERT INTO playlist_items (playlist_id, track_id, position) VALUES (?1, ?2, ?3)",
            )?;
            let mut track_exists_stmt =
                tx.prepare("SELECT EXISTS(SELECT 1 FROM tracks WHERE id = ?1)")?;

            for &track_id in track_ids {
                if !existing_ids.insert(track_id) {
                    continue;
                }
                let track_exists: bool =
                    track_exists_stmt.query_row([track_id], |r| r.get(0))?;
                if !track_exists {
                    continue;
                }
                insert_stmt.execute(params![playlist_id, track_id, next_pos])?;
                next_pos += 1;
                added += 1;
            }
        }

        if added > 0 {
            tx.execute(
                "UPDATE playlists SET updated_at = unixepoch() WHERE id = ?1",
                [playlist_id],
            )?;
        }

        tx.commit()?;
        Ok(added)
    })
}

fn rewrite_positions_in_tx(
    tx: &rusqlite::Transaction<'_>,
    playlist_id: i64,
    items: &[(i64, i64)],
) -> AppResult<()> {
    tx.execute(
        "DELETE FROM playlist_items WHERE playlist_id = ?1",
        [playlist_id],
    )?;
    let mut stmt = tx.prepare(
        "INSERT INTO playlist_items (playlist_id, track_id, position, added_at)
         VALUES (?1, ?2, ?3, ?4)",
    )?;
    for (idx, &(track_id, added_at)) in items.iter().enumerate() {
        stmt.execute(params![playlist_id, track_id, idx as i64, added_at])?;
    }
    tx.execute(
        "UPDATE playlists SET updated_at = unixepoch() WHERE id = ?1",
        [playlist_id],
    )?;
    Ok(())
}

/// Removes the item at `position` and compacts remaining positions to `0..n-1` atomically.
pub fn remove_playlist_item(db: &Database, playlist_id: i64, position: i64) -> AppResult<()> {
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;

        let mut items: Vec<(i64, i64, i64)> = {
            let mut stmt = tx.prepare(
                "SELECT position, track_id, added_at
                 FROM playlist_items
                 WHERE playlist_id = ?1
                 ORDER BY position ASC",
            )?;
            let rows = stmt.query_map([playlist_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            let mut list = Vec::new();
            for row in rows {
                list.push(row?);
            }
            list
        };

        let before = items.len();
        items.retain(|(pos, _, _)| *pos != position);
        if items.len() == before {
            return Err(AppError::NotFound(format!(
                "Playlist item at position {position} not found in playlist {playlist_id}"
            )));
        }

        let compacted: Vec<(i64, i64)> = items.into_iter().map(|(_, tid, at)| (tid, at)).collect();
        rewrite_positions_in_tx(&tx, playlist_id, &compacted)?;
        tx.commit()?;
        Ok(())
    })
}

/// Atomically moves an item from `from_index` to `to_index`, keeping positions contiguous.
pub fn reorder_playlist_item(
    db: &Database,
    playlist_id: i64,
    from_index: usize,
    to_index: usize,
) -> AppResult<()> {
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;

        let mut items: Vec<(i64, i64)> = {
            let mut stmt = tx.prepare(
                "SELECT track_id, added_at
                 FROM playlist_items
                 WHERE playlist_id = ?1
                 ORDER BY position ASC",
            )?;
            let rows = stmt.query_map([playlist_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            let mut list = Vec::new();
            for row in rows {
                list.push(row?);
            }
            list
        };

        if from_index >= items.len() || to_index >= items.len() {
            return Err(AppError::Validation(format!(
                "Invalid reorder indices {from_index} -> {to_index} for playlist length {}",
                items.len()
            )));
        }
        if from_index == to_index {
            return Ok(());
        }

        let moved = items.remove(from_index);
        items.insert(to_index, moved);
        rewrite_positions_in_tx(&tx, playlist_id, &items)?;
        tx.commit()?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::repo::library::{add_library_root, upsert_track_in_tx, UpsertTrackInput};
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn seed_tracks(db: &Database) -> (Vec<i64>, std::path::PathBuf) {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_pl_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();
        let root = add_library_root(db, dir.to_str().unwrap()).unwrap();
        let mut ids = Vec::new();
        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            for (idx, name) in ["Alpha", "Beta", "Gamma", "Delta"].iter().enumerate() {
                upsert_track_in_tx(
                    &tx,
                    &UpsertTrackInput {
                        library_root_id: root.id,
                        path: format!("/music/{name}.flac"),
                        title: (*name).into(),
                        artist: Some("Artist".into()),
                        album: Some("Album".into()),
                        album_artist: None,
                        track_number: Some((idx + 1) as i64),
                        disc_number: Some(1),
                        year: Some(2024),
                        genre: None,
                        duration_ms: 120_000,
                        sample_rate: Some(44_100),
                        bitrate_kbps: Some(900),
                        channels: Some(2),
                        format: "flac".into(),
                        file_size_bytes: 1000,
                        mtime_ms: 1000,
                        artwork_id: None,
                    },
                )?;
                ids.push(tx.last_insert_rowid());
            }
            tx.commit()?;
            Ok(())
        })
        .unwrap();
        (ids, dir)
    }

    #[test]
    fn playlist_crud_append_compact_reorder_and_cascade_delete() {
        let db = Database::open_in_memory().unwrap();
        let (ids, dir) = seed_tracks(&db);

        // Reject empty/whitespace name
        let err = create_playlist(&db, "   ", None).unwrap_err();
        assert_eq!(err.code(), "VALIDATION_ERROR");

        // Create & rename
        let pl = create_playlist(&db, "Late Night", Some("Chill".into())).unwrap();
        assert_eq!(pl.name, "Late Night");
        assert_eq!(pl.track_count, 0);

        let renamed = rename_playlist(&db, pl.id, "After Hours", None).unwrap();
        assert_eq!(renamed.name, "After Hours");
        assert_eq!(renamed.description, None);

        // Append tracks (duplicates ignored)
        let added = add_tracks_to_playlist(&db, pl.id, &[ids[0], ids[1], ids[2], ids[1], ids[3]]).unwrap();
        assert_eq!(added, 4);
        let items = get_playlist_tracks(&db, pl.id).unwrap();
        assert_eq!(items.iter().map(|i| i.track.id).collect::<Vec<_>>(), ids);
        assert_eq!(items.iter().map(|i| i.position).collect::<Vec<_>>(), vec![0, 1, 2, 3]);

        // Remove middle item (pos 1 = Beta) -> positions compact to [0, 1, 2]
        remove_playlist_item(&db, pl.id, 1).unwrap();
        let after_remove = get_playlist_tracks(&db, pl.id).unwrap();
        assert_eq!(
            after_remove.iter().map(|i| i.track.id).collect::<Vec<_>>(),
            vec![ids[0], ids[2], ids[3]]
        );
        assert_eq!(after_remove.iter().map(|i| i.position).collect::<Vec<_>>(), vec![0, 1, 2]);

        // Reorder from_index=2 (Delta) -> to_index=0
        reorder_playlist_item(&db, pl.id, 2, 0).unwrap();
        let after_reorder = get_playlist_tracks(&db, pl.id).unwrap();
        assert_eq!(
            after_reorder.iter().map(|i| i.track.id).collect::<Vec<_>>(),
            vec![ids[3], ids[0], ids[2]]
        );
        assert_eq!(after_reorder.iter().map(|i| i.position).collect::<Vec<_>>(), vec![0, 1, 2]);

        // Delete playlist cascades playlist_items
        delete_playlist(&db, pl.id).unwrap();
        assert!(list_playlists(&db).unwrap().is_empty());
        let remaining_items: i64 = db
            .with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM playlist_items", [], |r| r.get(0))?))
            .unwrap();
        assert_eq!(remaining_items, 0);

        let _ = fs::remove_dir_all(&dir);
    }
}
