import { formatDuration } from '@/lib/format';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';

interface NowPlayingViewProps {
  onClose: () => void;
}

export function NowPlayingView({ onClose }: NowPlayingViewProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const positionMs = usePlaybackClockStore((s) => s.positionMs);
  const durationMs = usePlaybackClockStore((s) => s.durationMs);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Now playing"
      className="absolute inset-0 z-20 flex flex-col bg-[var(--bg-base)] p-8"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
        <span className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Now Playing
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          Close
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <div
          aria-hidden="true"
          className="flex h-64 w-64 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-[var(--font-mono)] text-xs text-[var(--text-muted)]"
        >
          ARTWORK SLOT
        </div>

        <div className="text-center">
          <h2 className="text-2xl font-semibold text-[var(--text-primary)]">
            {currentTrack?.title ?? 'No active track'}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {currentTrack?.artistName ?? 'Playback engine placeholder'}
          </p>
        </div>

        <div className="tabular-nums font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
          {formatDuration(positionMs / 1000)} / {formatDuration(durationMs / 1000)} · {status}
        </div>
      </div>
    </div>
  );
}
