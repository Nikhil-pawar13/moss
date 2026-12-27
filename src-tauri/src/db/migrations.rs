use rusqlite::Connection;

use crate::db::repo::library::backfill_track_artists_in_tx;
use crate::error::AppResult;

pub struct Migration {
    pub version: i64,
    pub name: &'static str,
    pub sql: &'static str,
}

pub const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "0001_initial",
        sql: include_str!("migrations/0001_initial.sql"),
    },
    Migration {
        version: 2,
        name: "0002_phase2_artwork",
        sql: include_str!("migrations/0002_phase2_artwork.sql"),
    },
    Migration {
        version: 3,
        name: "0003_track_artists",
        sql: include_str!("migrations/0003_track_artists.sql"),
    },
];

fn ensure_migrations_table(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at INTEGER NOT NULL DEFAULT (unixepoch())
        );",
    )?;
    Ok(())
}

pub fn current_schema_version(conn: &Connection) -> AppResult<i64> {
    ensure_migrations_table(conn)?;
    let version: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;
    Ok(version)
}

/// Applies all pending migrations transactionally and returns the number applied.
pub fn run_migrations(conn: &mut Connection) -> AppResult<usize> {
    ensure_migrations_table(conn)?;

    let mut applied_count = 0usize;
    for migration in MIGRATIONS {
        let already_applied: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
            [migration.version],
            |row| row.get(0),
        )?;

        if already_applied {
            continue;
        }

        let tx = conn.transaction()?;
        tx.execute_batch(migration.sql)?;
        if migration.version == 3 {
            backfill_track_artists_in_tx(&tx)?;
        }
        tx.execute(
            "INSERT INTO schema_migrations (version, name) VALUES (?1, ?2)",
            rusqlite::params![migration.version, migration.name],
        )?;
        tx.commit()?;
        applied_count += 1;
    }

    Ok(applied_count)
}
