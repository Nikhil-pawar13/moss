import type { NavRoute } from '@/types/music';

interface HomeViewProps {
  onNavigate: (route: NavRoute) => void;
}

export function HomeView({ onNavigate }: HomeViewProps) {
  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1.5 border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Home</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Phase 1 desktop foundation — Tauri 2 shell, XDG storage, SQLite WAL schema, and IPC
          boundaries.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Audio Formats
          </div>
          <div className="mt-2 font-[var(--font-mono)] text-sm text-[var(--text-primary)]">
            MP3 · WAV · FLAC
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Playback engine (Symphonia + cpal) scheduled for Phase 3.
          </p>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Storage
          </div>
          <div className="mt-2 font-[var(--font-mono)] text-sm text-[var(--text-primary)]">
            SQLite (WAL + FTS5)
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Stored under $XDG_DATA_HOME/moss/moss.db.
          </p>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            IPC Check
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Verify live Rust ↔ SQLite ↔ React communication in Settings.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="mt-3 rounded border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-primary)]"
          >
            Open Settings
          </button>
        </div>
      </div>
    </section>
  );
}
