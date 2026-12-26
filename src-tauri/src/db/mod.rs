pub mod migrations;

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingEntry {
    pub key: String,
    pub value: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryRoot {
    pub id: i64,
    pub path: String,
    pub label: Option<String>,
    pub enabled: bool,
    pub last_scanned_at: Option<i64>,
    pub created_at: i64,
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    /// Open (or create) the persistent SQLite database at `path` with WAL mode
    /// and foreign key enforcement enabled, then apply pending migrations.
    pub fn open(path: &Path) -> AppResult<Self> {
        let mut conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             PRAGMA synchronous = NORMAL;",
        )?;
        migrations::run_migrations(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Open an isolated in-memory SQLite database for unit tests.
    pub fn open_in_memory() -> AppResult<Self> {
        let mut conn = Connection::open_in_memory()?;
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;
        migrations::run_migrations(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn lock(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| AppError::State("Database mutex poisoned".into()))
    }

    pub fn schema_version(&self) -> AppResult<i64> {
        let conn = self.lock()?;
        migrations::current_schema_version(&conn)
    }

    pub fn run_migrations(&self) -> AppResult<usize> {
        let mut conn = self.lock()?;
        migrations::run_migrations(&mut conn)
    }

    pub fn journal_mode(&self) -> AppResult<String> {
        let conn = self.lock()?;
        let mode: String = conn.query_row("PRAGMA journal_mode;", [], |row| row.get(0))?;
        Ok(mode)
    }

    pub fn foreign_keys_enabled(&self) -> AppResult<bool> {
        let conn = self.lock()?;
        let enabled: i64 = conn.query_row("PRAGMA foreign_keys;", [], |row| row.get(0))?;
        Ok(enabled == 1)
    }

    pub fn get_settings(&self) -> AppResult<BTreeMap<String, String>> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare("SELECT key, value FROM settings ORDER BY key ASC")?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;

        let mut map = BTreeMap::new();
        for row in rows {
            let (key, value) = row?;
            map.insert(key, value);
        }
        Ok(map)
    }

    pub fn get_setting(&self, key: &str) -> AppResult<Option<String>> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare("SELECT value FROM settings WHERE key = ?1")?;
        let mut rows = stmt.query([key])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    }

    pub fn set_setting(&self, key: &str, value: &str) -> AppResult<SettingEntry> {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            return Err(AppError::Validation("Setting key cannot be empty".into()));
        }

        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO settings (key, value, updated_at)
             VALUES (?1, ?2, unixepoch())
             ON CONFLICT(key) DO UPDATE SET
                 value = excluded.value,
                 updated_at = unixepoch()",
            params![trimmed, value],
        )?;

        let entry = conn.query_row(
            "SELECT key, value, updated_at FROM settings WHERE key = ?1",
            [trimmed],
            |row| {
                Ok(SettingEntry {
                    key: row.get(0)?,
                    value: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            },
        )?;
        Ok(entry)
    }

    pub fn get_library_roots(&self) -> AppResult<Vec<LibraryRoot>> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT id, path, label, enabled, last_scanned_at, created_at
             FROM library_roots
             ORDER BY created_at ASC, id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let enabled_int: i64 = row.get(3)?;
            Ok(LibraryRoot {
                id: row.get(0)?,
                path: row.get(1)?,
                label: row.get(2)?,
                enabled: enabled_int == 1,
                last_scanned_at: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;

        let mut roots = Vec::new();
        for row in rows {
            roots.push(row?);
        }
        Ok(roots)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_db_path() -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock after epoch")
            .as_nanos();
        let pid = std::process::id();
        std::env::temp_dir().join(format!("moss_test_{pid}_{nanos}.db"))
    }

    #[test]
    fn migrations_are_idempotent_and_create_expected_tables() {
        let db = Database::open_in_memory().expect("in-memory db opens");
        assert_eq!(db.schema_version().unwrap(), 1);
        assert!(db.foreign_keys_enabled().unwrap());

        // Re-running migrations should apply 0 new migrations.
        let applied_again = db.run_migrations().expect("re-running migrations succeeds");
        assert_eq!(applied_again, 0);
        assert_eq!(db.schema_version().unwrap(), 1);

        let expected_tables = [
            "library_roots",
            "artists",
            "albums",
            "tracks",
            "tracks_fts",
            "artwork_assets",
            "playlists",
            "playlist_items",
            "favourites",
            "play_history",
            "queue_items",
            "queue_state",
            "settings",
        ];

        let conn = db.lock().unwrap();
        for table in expected_tables {
            let exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
                    [table],
                    |row| row.get(0),
                )
                .unwrap();
            assert!(exists, "expected table '{table}' to exist");
        }
    }

    #[test]
    fn tracks_table_includes_future_proof_columns_and_syncs_fts() {
        let db = Database::open_in_memory().expect("in-memory db opens");
        let conn = db.lock().unwrap();

        conn.execute("INSERT INTO artists (name) VALUES ('Burial')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO albums (title, album_artist_id) VALUES ('Untrue', 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO tracks (path, title, artist_id, album_id, format, replaygain_track_db, lyrics_path)
             VALUES ('/music/archangel.flac', 'Archangel', 1, 1, 'flac', -4.2, NULL)",
            [],
        )
        .unwrap();

        let (provider_id, external_id, replaygain, lyrics): (
            String,
            Option<String>,
            Option<f64>,
            Option<String>,
        ) = conn
            .query_row(
                "SELECT provider_id, external_id, replaygain_track_db, lyrics_path
                 FROM tracks WHERE id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();

        assert_eq!(provider_id, "local");
        assert_eq!(external_id, None);
        assert_eq!(replaygain, Some(-4.2));
        assert_eq!(lyrics, None);

        let fts_hits: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tracks_fts WHERE tracks_fts MATCH 'Archangel'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(fts_hits, 1);
    }

    #[test]
    fn file_database_enables_wal_pragma() {
        let path = unique_temp_db_path();
        let db = Database::open(&path).expect("file db opens");
        let mode = db.journal_mode().expect("query journal_mode");
        assert_eq!(mode.to_ascii_lowercase(), "wal");
        assert!(db.foreign_keys_enabled().unwrap());
        drop(db);

        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(path.with_extension("db-wal"));
        let _ = fs::remove_file(path.with_extension("db-shm"));
    }

    #[test]
    fn settings_round_trip_and_overwrite() {
        let db = Database::open_in_memory().expect("in-memory db opens");
        assert_eq!(db.get_setting("theme").unwrap(), None);

        let created = db.set_setting("theme", "dark").unwrap();
        assert_eq!(created.key, "theme");
        assert_eq!(created.value, "dark");
        assert_eq!(db.get_setting("theme").unwrap().as_deref(), Some("dark"));

        let updated = db.set_setting("theme", "midnight").unwrap();
        assert_eq!(updated.value, "midnight");
        db.set_setting("volume", "0.8").unwrap();

        let all = db.get_settings().unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all.get("theme").map(String::as_str), Some("midnight"));
        assert_eq!(all.get("volume").map(String::as_str), Some("0.8"));
    }

    #[test]
    fn empty_setting_key_is_rejected() {
        let db = Database::open_in_memory().expect("in-memory db opens");
        let err = db.set_setting("   ", "val").unwrap_err();
        assert_eq!(err.code(), "VALIDATION_ERROR");
    }
}
