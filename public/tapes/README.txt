MOSS ARCHIVE TAPES (public/tapes/)
====================================

Drop full-length audio files (.mp3, .opus, .flac, .wav, .ogg, .m4a) into this
folder and register them in `public/tapes/manifest.json` so MOSS mounts them
automatically as built-in ARCHIVE tapes on startup.

Example `manifest.json`:

[
  {
    "id": "archive-01",
    "title": "All Gone (No Escape)",
    "artist": "Gustavo Santaolalla",
    "album": "The Last of Us",
    "file": "all-gone.mp3",
    "duration": "2:54",
    "cover": "cover-01.jpg"
  }
]

Notes:
- `file` is resolved relative to `/tapes/` (e.g., `/tapes/all-gone.mp3`).
- `cover` and `album` and `duration` are optional.
- When `manifest.json` is `[]`, MOSS falls back to synthesized SYNTH REEL loops.
