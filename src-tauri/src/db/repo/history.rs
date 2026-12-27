use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::db::repo::library::{map_track_row, TrackRow, TRACK_SELECT_COLUMNS};
use crate::db::Database;
use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MostPlayedTrack {
    pub track: TrackRow,
    pub play_count: i64,
    pub last_played_at: i64,
}

/// Returns deduplicated most-recently-played tracks ordered newest-first.
pub fn get_recently_played(db: &Database, limit: usize) -> AppResult<Vec<TrackRow>> {
    let clamped = limit.clamp(1, 200) as i64;
    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM (
             SELECT track_id, MAX(played_at) AS last_played_at, MAX(id) AS last_id
             FROM play_history
             GROUP BY track_id
             ORDER BY last_played_at DESC, last_id DESC
             LIMIT ?1
         ) recent
         INNER JOIN tracks t ON t.id = recent.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         ORDER BY recent.last_played_at DESC, recent.last_id DESC"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([clamped], map_track_row)?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row?);
        }
        Ok(tracks)
    })
}

/// Returns most-played tracks aggregated from `play_history`.
pub fn get_most_played(db: &Database, limit: usize) -> AppResult<Vec<MostPlayedTrack>> {
    let clamped = limit.clamp(1, 200) as i64;
    let sql = format!(
        "SELECT agg.play_count, agg.last_played_at, {TRACK_SELECT_COLUMNS}
         FROM (
             SELECT track_id, COUNT(*) AS play_count, MAX(played_at) AS last_played_at
             FROM play_history
             GROUP BY track_id
             ORDER BY play_count DESC, last_played_at DESC
             LIMIT ?1
         ) agg
         INNER JOIN tracks t ON t.id = agg.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         ORDER BY agg.play_count DESC, agg.last_played_at DESC, t.title COLLATE NOCASE ASC"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([clamped], |row| {
            let play_count: i64 = row.get(0)?;
            let last_played_at: i64 = row.get(1)?;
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
            Ok(MostPlayedTrack {
                track,
                play_count,
                last_played_at,
            })
        })?;

        let mut list = Vec::new();
        for row in rows {
            list.push(row?);
        }
        Ok(list)
    })
}

pub fn clear_play_history(db: &Database) -> AppResult<usize> {
    db.with_conn(|conn| {
        let deleted = conn.execute("DELETE FROM play_history", [])?;
        Ok(deleted)
    })
}

/// Builds a 100% offline, deduplicated mix of:
/// 1. Unplayed tracks (`play_count = 0`) so newly imported music surfaces,
/// 2. Tracks by artists linked to the user's favourited or most-played tracks,
/// 3. Rediscovered tracks played least recently (plus random backfill up to `limit`).
pub fn get_home_recommendations(db: &Database, limit: usize) -> AppResult<Vec<TrackRow>> {
    let target = limit.clamp(1, 50);
    let unplayed_quota = ((target as f32) * 0.4).ceil() as usize;
    let affinity_quota = ((target as f32) * 0.35).ceil() as usize;

    let mut chosen: Vec<TrackRow> = Vec::with_capacity(target);
    let mut seen: HashSet<i64> = HashSet::with_capacity(target);

    let push_unique = |rows: Vec<TrackRow>,
                       cap: usize,
                       chosen: &mut Vec<TrackRow>,
                       seen: &mut HashSet<i64>| {
        let mut added = 0usize;
        for track in rows {
            if chosen.len() >= target || added >= cap {
                break;
            }
            if seen.insert(track.id) {
                chosen.push(track);
                added += 1;
            }
        }
    };

    // Bucket 1: Unplayed tracks (random sample).
    let unplayed_sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE NOT EXISTS (SELECT 1 FROM play_history ph WHERE ph.track_id = t.id)
         ORDER BY RANDOM()
         LIMIT ?1"
    );
    let unplayed = db.with_conn(|conn| {
        let mut stmt = conn.prepare(&unplayed_sql)?;
        let rows = stmt.query_map([unplayed_quota as i64], map_track_row)?;
        let mut list = Vec::new();
        for row in rows {
            list.push(row?);
        }
        Ok(list)
    })?;
    push_unique(unplayed, unplayed_quota, &mut chosen, &mut seen);

    // Bucket 2: Affinity tracks from favourited or most-played artists.
    let affinity_sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         INNER JOIN track_artists ta ON ta.track_id = t.id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE ta.artist_id IN (
             SELECT DISTINCT ta2.artist_id
             FROM track_artists ta2
             WHERE ta2.track_id IN (
                 SELECT track_id FROM favourites
                 UNION
                 SELECT track_id FROM (
                     SELECT track_id FROM play_history
                     GROUP BY track_id
                     ORDER BY COUNT(*) DESC
                     LIMIT 10
                 )
             )
         )
         ORDER BY RANDOM()
         LIMIT ?1"
    );
    let affinity = db.with_conn(|conn| {
        let mut stmt = conn.prepare(&affinity_sql)?;
        let rows = stmt.query_map([(target * 2) as i64], map_track_row)?;
        let mut list = Vec::new();
        for row in rows {
            list.push(row?);
        }
        Ok(list)
    })?;
    push_unique(affinity, affinity_quota, &mut chosen, &mut seen);

    // Bucket 3: Least-recently-played rediscovered tracks.
    if chosen.len() < target {
        let rediscover_sql = format!(
            "SELECT {TRACK_SELECT_COLUMNS}
             FROM (
                 SELECT track_id, MAX(played_at) AS last_played_at
                 FROM play_history
                 GROUP BY track_id
                 ORDER BY last_played_at ASC
                 LIMIT ?1
             ) old_plays
             INNER JOIN tracks t ON t.id = old_plays.track_id
             LEFT JOIN artists ar ON ar.id = t.artist_id
             LEFT JOIN albums al ON al.id = t.album_id
             LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
             ORDER BY old_plays.last_played_at ASC, RANDOM()"
        );
        let rediscover = db.with_conn(|conn| {
            let mut stmt = conn.prepare(&rediscover_sql)?;
            let rows = stmt.query_map([(target * 2) as i64], map_track_row)?;
            let mut list = Vec::new();
            for row in rows {
                list.push(row?);
            }
            Ok(list)
        })?;
        let remaining = target - chosen.len();
        push_unique(rediscover, remaining, &mut chosen, &mut seen);
    }

    // Fallback: fill remaining slots randomly from the full library if still short.
    if chosen.len() < target {
        let fallback_sql = format!(
            "SELECT {TRACK_SELECT_COLUMNS}
             FROM tracks t
             LEFT JOIN artists ar ON ar.id = t.artist_id
             LEFT JOIN albums al ON al.id = t.album_id
             LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
             ORDER BY RANDOM()
             LIMIT ?1"
        );
        let fallback = db.with_conn(|conn| {
            let mut stmt = conn.prepare(&fallback_sql)?;
            let rows = stmt.query_map([(target * 2) as i64], map_track_row)?;
            let mut list = Vec::new();
            for row in rows {
                list.push(row?);
            }
            Ok(list)
        })?;
        let remaining = target - chosen.len();
        push_unique(fallback, remaining, &mut chosen, &mut seen);
    }

    Ok(chosen)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::repo::library::{add_library_root, upsert_track_in_tx, UpsertTrackInput};
    use crate::db::repo::playback::record_play_history;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn recently_played_deduplicates_and_most_played_aggregates() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_hist_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Database::open_in_memory().unwrap();
        let root = add_library_root(&db, dir.to_str().unwrap()).unwrap();
        let mut ids = Vec::new();
        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            for name in ["TrackA", "TrackB", "TrackC"] {
                upsert_track_in_tx(
                    &tx,
                    &UpsertTrackInput {
                        library_root_id: root.id,
                        path: format!("/music/{name}.mp3"),
                        title: name.into(),
                        artist: Some("Artist".into()),
                        album: None,
                        album_artist: None,
                        track_number: None,
                        disc_number: None,
                        year: None,
                        genre: None,
                        duration_ms: 120_000,
                        sample_rate: Some(44_100),
                        bitrate_kbps: Some(320),
                        channels: Some(2),
                        format: "mp3".into(),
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

        // A played 3x, B played 1x, C played 2x (most recent: A)
        record_play_history(&db, ids[0], 60_000, false).unwrap();
        record_play_history(&db, ids[1], 120_000, true).unwrap();
        record_play_history(&db, ids[2], 60_000, false).unwrap();
        record_play_history(&db, ids[2], 120_000, true).unwrap();
        record_play_history(&db, ids[0], 60_000, false).unwrap();
        record_play_history(&db, ids[0], 120_000, true).unwrap();

        let recent = get_recently_played(&db, 10).unwrap();
        assert_eq!(
            recent.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![ids[0], ids[2], ids[1]]
        );

        let most = get_most_played(&db, 10).unwrap();
        assert_eq!(most.len(), 3);
        assert_eq!(most[0].track.id, ids[0]);
        assert_eq!(most[0].play_count, 3);
        assert_eq!(most[1].track.id, ids[2]);
        assert_eq!(most[1].play_count, 2);
        assert_eq!(most[2].track.id, ids[1]);
        assert_eq!(most[2].play_count, 1);

        let deleted = clear_play_history(&db).unwrap();
        assert_eq!(deleted, 6);
        assert!(get_recently_played(&db, 10).unwrap().is_empty());
        assert!(get_most_played(&db, 10).unwrap().is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn home_recommendations_returns_deduplicated_balanced_mix() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_rec_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Database::open_in_memory().unwrap();
        let root = add_library_root(&db, dir.to_str().unwrap()).unwrap();
        let mut ids = Vec::new();
        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            let specs = [
                ("Played1", "FavArtist"),
                ("UnplayedFavArtist", "FavArtist"),
                ("UnplayedOther1", "OtherA"),
                ("UnplayedOther2", "OtherB"),
                ("OldPlayed", "OtherC"),
            ];
            for (title, artist) in specs {
                upsert_track_in_tx(
                    &tx,
                    &UpsertTrackInput {
                        library_root_id: root.id,
                        path: format!("/music/{title}.mp3"),
                        title: title.into(),
                        artist: Some(artist.into()),
                        album: None,
                        album_artist: None,
                        track_number: None,
                        disc_number: None,
                        year: None,
                        genre: None,
                        duration_ms: 150_000,
                        sample_rate: Some(44_100),
                        bitrate_kbps: Some(320),
                        channels: Some(2),
                        format: "mp3".into(),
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

        // Mark Played1 and OldPlayed in history; favourite Played1 so FavArtist is affinity.
        record_play_history(&db, ids[0], 120_000, true).unwrap();
        record_play_history(&db, ids[4], 120_000, true).unwrap();
        crate::db::repo::favourites::toggle_favourite_track(&db, ids[0]).unwrap();

        let recs = get_home_recommendations(&db, 4).unwrap();
        assert_eq!(recs.len(), 4);
        let unique_ids: HashSet<i64> = recs.iter().map(|t| t.id).collect();
        assert_eq!(unique_ids.len(), 4, "recommendations must be strictly deduplicated");

        // Asking for more than library size returns all unique tracks cleanly without panicking.
        let all = get_home_recommendations(&db, 20).unwrap();
        assert_eq!(all.len(), 5);

        let _ = fs::remove_dir_all(&dir);
    }
}
