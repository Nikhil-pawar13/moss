use std::collections::HashMap;

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::repo::library::{map_track_row, TrackRow, TRACK_SELECT_COLUMNS};
use crate::db::Database;
use crate::error::AppResult;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RepeatMode {
    Off,
    All,
    One,
}

impl Default for RepeatMode {
    fn default() -> Self {
        RepeatMode::Off
    }
}

impl RepeatMode {
    pub fn as_str(self) -> &'static str {
        match self {
            RepeatMode::Off => "off",
            RepeatMode::All => "all",
            RepeatMode::One => "one",
        }
    }

    pub fn from_db(value: &str) -> Self {
        match value.to_ascii_lowercase().as_str() {
            "all" => RepeatMode::All,
            "one" => RepeatMode::One,
            _ => RepeatMode::Off,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedQueueState {
    pub current_index: Option<usize>,
    pub position_ms: u64,
    pub repeat_mode: RepeatMode,
    pub shuffle_enabled: bool,
    pub volume: f32,
    pub muted: bool,
}

impl Default for PersistedQueueState {
    fn default() -> Self {
        Self {
            current_index: None,
            position_ms: 0,
            repeat_mode: RepeatMode::Off,
            shuffle_enabled: false,
            volume: 1.0,
            muted: false,
        }
    }
}

/// Returns true once a track has played enough to qualify for `play_history`.
pub fn should_record_play_history(played_ms: u64, duration_ms: u64, completed: bool) -> bool {
    if completed {
        return true;
    }
    let threshold = if duration_ms > 0 {
        30_000_u64.min(duration_ms / 2)
    } else {
        30_000_u64
    };
    played_ms >= threshold
}

pub fn get_track_by_id(db: &Database, track_id: i64) -> AppResult<Option<TrackRow>> {
    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE t.id = ?1"
    );

    db.with_conn(|conn| {
        let row = conn.query_row(&sql, [track_id], map_track_row).optional()?;
        Ok(row)
    })
}

/// Fetches tracks preserving the exact order of `track_ids` (including duplicates).
pub fn get_tracks_by_ids(db: &Database, track_ids: &[i64]) -> AppResult<Vec<TrackRow>> {
    if track_ids.is_empty() {
        return Ok(Vec::new());
    }

    let placeholders = std::iter::repeat("?")
        .take(track_ids.len())
        .collect::<Vec<_>>()
        .join(", ");
    let sql = format!(
        "SELECT {TRACK_SELECT_COLUMNS}
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         WHERE t.id IN ({placeholders})"
    );

    let by_id: HashMap<i64, TrackRow> = db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let params_iter = rusqlite::params_from_iter(track_ids.iter());
        let rows = stmt.query_map(params_iter, map_track_row)?;
        let mut map = HashMap::new();
        for row in rows {
            let track = row?;
            map.insert(track.id, track);
        }
        Ok(map)
    })?;

    Ok(track_ids
        .iter()
        .filter_map(|id| by_id.get(id).cloned())
        .collect())
}

/// Atomically persists the full ordered queue and playback state to SQLite.
pub fn save_queue_and_state(
    db: &Database,
    track_ids: &[i64],
    state: &PersistedQueueState,
) -> AppResult<()> {
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;

        // Clear current_queue_item_id first so foreign keys stay clean when wiping queue_items.
        tx.execute(
            "UPDATE queue_state SET current_queue_item_id = NULL WHERE id = 1",
            [],
        )?;
        tx.execute("DELETE FROM queue_items", [])?;

        let mut current_item_id: Option<i64> = None;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO queue_items (track_id, position) VALUES (?1, ?2)",
            )?;
            for (pos, track_id) in track_ids.iter().enumerate() {
                stmt.execute(params![track_id, pos as i64])?;
                if state.current_index == Some(pos) {
                    current_item_id = Some(tx.last_insert_rowid());
                }
            }
        }

        tx.execute(
            "INSERT INTO queue_state (
                id, current_queue_item_id, position_ms, repeat_mode,
                shuffle_enabled, volume, muted, updated_at
             )
             VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, unixepoch())
             ON CONFLICT(id) DO UPDATE SET
                current_queue_item_id = excluded.current_queue_item_id,
                position_ms = excluded.position_ms,
                repeat_mode = excluded.repeat_mode,
                shuffle_enabled = excluded.shuffle_enabled,
                volume = excluded.volume,
                muted = excluded.muted,
                updated_at = unixepoch()",
            params![
                current_item_id,
                state.position_ms as i64,
                state.repeat_mode.as_str(),
                if state.shuffle_enabled { 1_i64 } else { 0_i64 },
                state.volume.clamp(0.0, 1.0) as f64,
                if state.muted { 1_i64 } else { 0_i64 },
            ],
        )?;

        tx.commit()?;
        Ok(())
    })
}

/// Loads persisted ordered queue items and state from SQLite.
pub fn load_queue_and_state(db: &Database) -> AppResult<(Vec<TrackRow>, PersistedQueueState)> {
    let sql = format!(
        "SELECT qi.id AS queue_item_id, {TRACK_SELECT_COLUMNS}
         FROM queue_items qi
         INNER JOIN tracks t ON t.id = qi.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN artwork_assets aw ON aw.id = COALESCE(t.artwork_id, al.artwork_id)
         ORDER BY qi.position ASC"
    );

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], |row| {
            let qi_id: i64 = row.get(0)?;
            let track = TrackRow {
                id: row.get(1)?,
                library_root_id: row.get(2)?,
                provider_id: row.get(3)?,
                external_id: row.get(4)?,
                path: row.get(5)?,
                title: row.get(6)?,
                artist_id: row.get(7)?,
                artist_name: row.get(8)?,
                album_id: row.get(9)?,
                album_title: row.get(10)?,
                track_number: row.get(11)?,
                disc_number: row.get(12)?,
                year: row.get(13)?,
                genre: row.get(14)?,
                duration_ms: row.get(15)?,
                sample_rate: row.get(16)?,
                bitrate_kbps: row.get(17)?,
                format: row.get(18)?,
                artwork_thumb_path: row.get(19)?,
                artwork_large_path: row.get(20)?,
                dominant_hex: row.get(21)?,
                accent_hex: row.get(22)?,
                replaygain_track_db: row.get(23)?,
                lyrics_path: row.get(24)?,
                created_at: row.get(25)?,
            };
            Ok((qi_id, track))
        })?;

        let mut item_ids = Vec::new();
        let mut tracks = Vec::new();
        for row in rows {
            let (qi_id, track) = row?;
            item_ids.push(qi_id);
            tracks.push(track);
        }

        let state_row = conn
            .query_row(
                "SELECT current_queue_item_id, position_ms, repeat_mode,
                        shuffle_enabled, volume, muted
                 FROM queue_state
                 WHERE id = 1",
                [],
                |r| {
                    Ok((
                        r.get::<_, Option<i64>>(0)?,
                        r.get::<_, i64>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, i64>(3)?,
                        r.get::<_, f64>(4)?,
                        r.get::<_, i64>(5)?,
                    ))
                },
            )
            .optional()?;

        let state = match state_row {
            Some((current_qi_id, pos_ms, repeat_str, shuffle_int, volume, muted_int)) => {
                let current_index = current_qi_id
                    .and_then(|target| item_ids.iter().position(|id| *id == target))
                    .or_else(|| if tracks.is_empty() { None } else { Some(0) });
                PersistedQueueState {
                    current_index,
                    position_ms: pos_ms.max(0) as u64,
                    repeat_mode: RepeatMode::from_db(&repeat_str),
                    shuffle_enabled: shuffle_int == 1,
                    volume: (volume as f32).clamp(0.0, 1.0),
                    muted: muted_int == 1,
                }
            }
            None => PersistedQueueState::default(),
        };

        Ok((tracks, state))
    })
}

pub fn record_play_history(
    db: &Database,
    track_id: i64,
    played_ms: u64,
    completed: bool,
) -> AppResult<()> {
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO play_history (track_id, played_ms, completed)
             VALUES (?1, ?2, ?3)",
            params![track_id, played_ms as i64, if completed { 1_i64 } else { 0_i64 }],
        )?;
        Ok(())
    })
}
