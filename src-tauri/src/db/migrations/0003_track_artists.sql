-- Moss Desktop Phase 6.1 schema migration (v3)
-- Normalizes multi-artist credits into many-to-many `track_artists`, preserves
-- the raw/joined credit string on `tracks.artist_display`, and keeps FTS5 synced.

ALTER TABLE tracks ADD COLUMN artist_display TEXT;

CREATE TABLE IF NOT EXISTS track_artists (
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    artist_id INTEGER NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
    PRIMARY KEY (track_id, artist_id)
);

CREATE INDEX IF NOT EXISTS idx_track_artists_artist_id ON track_artists (artist_id);

-- Preserve existing artist names on tracks.artist_display before splitting credits.
UPDATE tracks
SET artist_display = (
    SELECT ar.name
    FROM artists ar
    WHERE ar.id = tracks.artist_id
)
WHERE artist_id IS NOT NULL
  AND artist_display IS NULL
  AND TRIM(COALESCE((SELECT ar.name FROM artists ar WHERE ar.id = tracks.artist_id), '')) <> ''
  AND LOWER(TRIM(COALESCE((SELECT ar.name FROM artists ar WHERE ar.id = tracks.artist_id), ''))) <> 'unknown artist';

-- Rebuild FTS5 triggers to index raw/joined `artist_display` (falling back to artists.name).
DROP TRIGGER IF EXISTS trg_tracks_fts_insert;
DROP TRIGGER IF EXISTS trg_tracks_fts_update;

CREATE TRIGGER trg_tracks_fts_insert
AFTER INSERT ON tracks
BEGIN
    INSERT INTO tracks_fts (track_id, title, artist_name, album_title)
    VALUES (
        NEW.id,
        NEW.title,
        COALESCE(NEW.artist_display, (SELECT name FROM artists WHERE id = NEW.artist_id), ''),
        COALESCE((SELECT title FROM albums WHERE id = NEW.album_id), '')
    );
END;

CREATE TRIGGER trg_tracks_fts_update
AFTER UPDATE OF title, artist_id, artist_display, album_id ON tracks
BEGIN
    DELETE FROM tracks_fts WHERE track_id = OLD.id;
    INSERT INTO tracks_fts (track_id, title, artist_name, album_title)
    VALUES (
        NEW.id,
        NEW.title,
        COALESCE(NEW.artist_display, (SELECT name FROM artists WHERE id = NEW.artist_id), ''),
        COALESCE((SELECT title FROM albums WHERE id = NEW.album_id), '')
    );
END;
