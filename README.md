<div align="center">
  <img src="assets/moss%20logo.png" alt="Moss logo" width="220" />
  <h1>Moss</h1>
  <p><em>Local-first pixel desktop music player for Linux, built with Tauri 2, Rust, and SQLite.</em></p>
  <p>
    <img src="https://img.shields.io/badge/platform-Linux%20x86__64-111115?style=flat-square" alt="Linux x86_64" />
    <img src="https://img.shields.io/badge/license-GPL--3.0-FF4E6B?style=flat-square" alt="GPL-3.0" />
    <img src="https://img.shields.io/badge/built%20with-Tauri%202%20%2B%20Rust-2A2A33?style=flat-square" alt="Tauri 2 + Rust" />
  </p>
</div>

---

## Highlights

- **Native Local Audio (`MP3`, `WAV`, `FLAC`)** — Gap-minimal real-time decoding and output via `symphonia` + `cpal` (PipeWire/ALSA) with lock-free ring buffering and `rubato` sample-rate conversion.
- **Metadata & Multi-Artist Indexing** — Incremental scanning via `lofty`, normalized many-to-many `track_artists` credits (splitting `;`, `, `, `feat.`, `ft.`, `featuring`), live `notify` folder watching, and BLAKE3-deduplicated cached artwork.
- **Instant SQLite FTS5 Search** — Prefix-matching full-text search across titles, artists, and albums powered by bundled SQLite in WAL mode.
- **Library Essentials & Persistence** — Custom playlists with reordering, favourites, listening history, offline Home recommendations (`RECOMMENDED // REDISCOVER`), and exact queue/timestamp resume across restarts.
- **Deck-First Pixel UI & 3-Color Themes** — Frameless desktop shell with offline-bundled fonts (`Space Grotesk`, `JetBrains Mono`, `Silkscreen`), virtualized track tables, and instant theme presets (`Coral`, `Ash Mono`, `Moss Sage`).
- **Optional Real-Time Visualizers** — Output-synced `rustfft` spectrum/waveform pipeline driving 320×180 pixelated stage modes (`RUINS`, `BARS`, `WAVE`, `MATRIX`, `STILL`) with optional falling pixel particles. Automatically halted when paused, hidden, or viewing panels.
- **Linux Desktop Integration** — MPRIS2 D-Bus server (`org.mpris.MediaPlayer2.moss`), system tray with optional close-to-tray, single-instance lock, and opt-in unfocused track-change notifications.

---

## Installation (Linux `x86_64` — `glibc 2.39+`)

Download the latest package from the [Releases](https://github.com/Nikhil-pawar13/moss/releases) page.

### Debian / Ubuntu 24.04+ / Linux Mint 22+ (`.deb`)

```bash
sudo apt install ./Moss_0.1.0_amd64.deb
```

### Fedora 40+ / openSUSE / RHEL-family (`.rpm`)

```bash
sudo dnf install ./Moss-0.1.0-1.x86_64.rpm
```

### CachyOS / Arch / Universal Linux (`.AppImage`)

```bash
# Required on CachyOS / Arch to run AppImages directly
sudo pacman -S fuse2

# Make executable and launch
chmod +x Moss_0.1.0_amd64.AppImage
./Moss_0.1.0_amd64.AppImage
```

*(Prefer not to install `fuse2`? Run with `./Moss_0.1.0_amd64.AppImage --appimage-extract-and-run`.)*

---

## CachyOS / Arch & Wayland Troubleshooting

- **Wayland / NVIDIA / Mesa blank window or `Error 71`:** On newer CachyOS / Arch drivers (KDE Plasma 6, Hyprland), launch with:
  ```bash
  WEBKIT_DISABLE_DMABUF_RENDERER=1 ./Moss_0.1.0_amd64.AppImage
  ```
- **No audio output:** Moss uses ALSA via `cpal`. PipeWire users on CachyOS / Arch should make sure `pipewire-alsa` is installed (`sudo pacman -S pipewire-alsa`).
- **App menu shortcut:** Optionally integrate the `.AppImage` into your launcher using a tool like Gear Lever, or create a `.desktop` entry pointing to it.

---

## Keyboard Shortcuts

All shortcuts are automatically suppressed while typing inside inputs, textareas, selects, or editable fields (except `Esc`).

| Shortcut | Action |
| --- | --- |
| `1` – `5` | Open or toggle panels: Home (`1`), Library (`2`), Albums (`3`), Artists (`4`), Playlists (`5`) |
| `Ctrl+K` / `/` | Open Library and focus search |
| `F` | Return to the Two-Bay Stage |
| `Esc` | Close queue drawer, active panel, or exit Solo Monitor |
| `Space` | Play / Pause |
| `←` / `→` | Seek −5s / +5s |
| `Shift+←` / `Shift+→` or `P` / `N` | Previous / Next track |
| `Ctrl/Alt+↑` / `Ctrl/Alt+↓` | Volume +5% / −5% |
| `M` | Toggle mute |
| `S` | Toggle shuffle |
| `R` | Cycle repeat (`off` → `all` → `one`) |
| `L` | Toggle favourite on current track |

---

## Building From Source

### Prerequisites

- **Node.js 22+** and `npm`
- **Rust stable** (`rustup` toolchain)
- **Debian / Ubuntu / Linux Mint system libraries:**
  ```bash
  sudo apt install -y \
    libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev \
    librsvg2-dev libasound2-dev libgtk-3-dev patchelf libfuse2
  ```

### Commands

```bash
npm install

# Run in development mode
npm run tauri dev

# Build release bundles (.deb, .rpm, .AppImage)
npm run tauri build
```

Verification suite:

```bash
npm run typecheck
npm run test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## License

Moss is free software licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)**. See [LICENSE](LICENSE) for the full text.
