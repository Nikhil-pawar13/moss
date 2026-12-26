# Moss Desktop

Linux-first, local-first native desktop music player built with **Tauri 2 + Vite + React 19 + TypeScript + Tailwind CSS v4 + Rust + SQLite**.

> Legacy web v1 code belongs on `archive/web-v1` (currently `main` holds the last web commit `33654a1` in this checkout).

## Phase 1 Foundation

- Native Linux GTK window chrome (`decorations: true`, minimum `1024x680`)
- XDG Base Directory path resolution (`$XDG_DATA_HOME/moss`, `$XDG_CACHE_HOME/moss`, `$XDG_CONFIG_HOME/moss`)
- Bundled SQLite (`moss.db`) in WAL mode with foreign keys enabled and versioned migrations (`0001_initial.sql`)
- Core Rust traits: `AudioEngine` (stubbed for Phase 3 Symphonia + `cpal`) and `MusicProvider` + `LocalProvider`
- Fine-grained Zustand stores (`playerStore`, `playbackClockStore`, `queueStore`, `libraryStore`, `settingsStore`)
- Typed Tauri IPC client (`src/lib/ipc.ts`) wired end-to-end in `SettingsView`

## Development & Verification

```bash
npm install
npm run typecheck
npm run test
npm run build
cd src-tauri && cargo check && cargo test
```
