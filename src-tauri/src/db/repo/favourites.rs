use crate::db::repo::library::{map_track_row, TrackRow, TRACK_SELECT_COLUMNS};
use crate::db::Database;
use crate::error::{AppError, AppResult};

/// Toggles a track's favourite status and returns the new state (`true` = favourited).
pub fn toggle_favourite_track(db: &Database, track_id: i64) -> AppResult<bool> {
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;

        let track_exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM tracks WHERE id = ?1)",
            [track_id],
            |r| r.get(0),
        )?;
        if !track_exists {
            return Err(AppError::NotFound(format!("Track {track_id} not found")));
        }

        let deleted = tx.execute("DELETE FROM favourites WHERE track_id = ?1", [track_id])?;
        let is_fav = if deleted > 0 {
            false
        } else {
            tx.execute(
                "INSERT INTO favourites (track_id, created_at) VALUES (?1, unixepoch())",
                [track_id],
            )?;
            true
        };

        tx.commit()?;
        Ok(is_fav)
    })
}

pub fn get_favourite_track_ids(db: &Database) -> AppResult<Vec<i64>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT track_id FROM favourites ORDER BY created_at DESC, track_id DESC",
        )?;
        let rows = stmt.query_map([], |r| r.get::<_, i64>(0))?;
        let mut ids = Vec::new();
        for row in rows {
            ids.push(row?);
        }
        Ok(ids)
    })
}

pub fn get_favourite_tracks(db: &Database) -> AppResult<Vec<TrackRow>> {
    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM favourites f
         INNER JOIN tracks t ON t.id = f.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         ORDER BY f.created_at DESC, f.rowid DESC, t.title COLLATE NOCASE ASC"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], map_track_row)?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row?);
        }
        Ok(tracks)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::repo::library::{add_library_root, upsert_track_in_tx, UpsertTrackInput};
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn favourites_toggle_is_idempotent_and_ordered_most_recent_first() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_fav_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Database::open_in_memory().unwrap();
        let root = add_library_root(&db, dir.to_str().unwrap()).unwrap();
        let mut ids = Vec::new();
        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            for name in ["First", "Second"] {
                upsert_track_in_tx(
                    &tx,
                    &UpsertTrackInput {
                        library_root_id: root.id,
                        path: format!("/music/{name}.flac"),
                        title: name.into(),
                        artist: Some("Artist".into()),
                        album: None,
                        album_artist: None,
                        track_number: None,
                        disc_number: None,
                        year: None,
                        genre: None,
                        duration_ms: 100_000,
                        sample_rate: Some(44_100),
                        bitrate_kbps: Some(900),
                        channels: Some(2),
                        format: "flac".into(),
                        file_size_bytes: 500,
                        mtime_ms: 500,
                        artwork_id: None,
                    },
                )?;
                ids.push(tx.last_insert_rowid());
            }
            tx.commit()?;
            Ok(())
        })
        .unwrap();

        assert_eq!(toggle_favourite_track(&db, ids[0]).unwrap(), true);
        assert_eq!(toggle_favourite_track(&db, ids[1]).unwrap(), true);

        // Give Second a newer created_at timestamp to verify deterministic ordering.
        db.with_conn(|c| {
            c.execute(
                "UPDATE favourites SET created_at = created_at - 10 WHERE track_id = ?1",
                [ids[0]],
            )?;
            Ok(())
        })
        .unwrap();

        let fav_tracks = get_favourite_tracks(&db).unwrap();
        assert_eq!(fav_tracks.iter().map(|t| t.id).collect::<Vec<_>>(), vec![ids[1], ids[0]]);
        assert_eq!(get_favourite_track_ids(&db).unwrap().len(), 2);

        // Toggle off
        assert_eq!(toggle_favourite_track(&db, ids[1]).unwrap(), false);
        assert_eq!(get_favourite_track_ids(&db).unwrap(), vec![ids[0]]);

        // Unknown track errors cleanly
        let err = toggle_favourite_track(&db, 9999).unwrap_err();
        assert_eq!(err.code(), "NOT_FOUND");

        let _ = fs::remove_dir_all(&dir);
    }
}
