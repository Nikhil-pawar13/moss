-- Moss Desktop Phase 2 schema migration (v2)
-- Adds artwork thumbnail/large paths and contrast-safe extracted palette columns.

ALTER TABLE artwork_assets ADD COLUMN thumb_path TEXT;
ALTER TABLE artwork_assets ADD COLUMN large_path TEXT;
ALTER TABLE artwork_assets ADD COLUMN dominant_hex TEXT;
ALTER TABLE artwork_assets ADD COLUMN accent_hex TEXT;

UPDATE artwork_assets SET thumb_path = cache_path WHERE thumb_path IS NULL;
UPDATE artwork_assets SET large_path = cache_path WHERE large_path IS NULL;

-- Ensure albums without an album artist are deduplicated cleanly.
CREATE UNIQUE INDEX IF NOT EXISTS idx_albums_title_null_artist
    ON albums (title)
    WHERE album_artist_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_path ON tracks (path);
