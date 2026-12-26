import { formatDuration } from '@/lib/format';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';

export function PlayerBar() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const nowPlayingOpen = usePlayerStore((s) => s.nowPlayingOpen);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const toggleNowPlaying = usePlayerStore((s) => s.toggleNowPlaying);

  const positionMs = usePlaybackClockStore((s) => s.positionMs);
  const durationMs = usePlaybackClockStore((s) => s.durationMs);

  const progressPct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <footer
      aria-label="Player bar"
      className="flex shrink-0 items-center justify-between gap-6 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5"
      style={{ height: 'var(--player-bar-height)' }}
    >
      {/* Track metadata slot */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]"
        >
          {currentTrack?.format ?? '--'}
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-[var(--text-primary)]">
            {currentTrack?.title ?? 'Nothing playing'}
          </div>
          <div className="truncate text-xs text-[var(--text-muted)]">
            {currentTrack?.artistName ?? 'Audio engine stubbed (Phase 3: Symphonia + cpal)'}
          </div>
        </div>
      </div>

      {/* Transport & isolated clock */}
      <div className="flex flex-[1.4] flex-col items-center gap-1.5">
        <div className="flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={toggleShuffle}
            className={`rounded px-2 py-1 transition-colors ${
              shuffleEnabled
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Shuffle
          </button>
          <button
            type="button"
            disabled
            aria-label="Previous track"
            className="cursor-not-allowed rounded px-2 py-1 text-[var(--text-muted)] opacity-50"
          >
            Prev
          </button>
          <button
            type="button"
            disabled
            aria-label={status === 'playing' ? 'Pause' : 'Play'}
            className="cursor-not-allowed rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-1 text-xs font-medium text-[var(--text-primary)] opacity-60"
          >
            {status === 'playing' ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled
            aria-label="Next track"
            className="cursor-not-allowed rounded px-2 py-1 text-[var(--text-muted)] opacity-50"
          >
            Next
          </button>
          <button
            type="button"
            onClick={cycleRepeatMode}
            className={`rounded px-2 py-1 capitalize transition-colors ${
              repeatMode !== 'off'
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Repeat: {repeatMode}
          </button>
        </div>

        <div className="flex w-full max-w-md items-center gap-2.5">
          <span className="tabular-nums font-[var(--font-mono)] text-[11px] text-[var(--text-muted)]">
            {formatDuration(positionMs / 1000)}
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="tabular-nums font-[var(--font-mono)] text-[11px] text-[var(--text-muted)]">
            {formatDuration(durationMs / 1000)}
          </span>
        </div>
      </div>

      {/* Volume & full-screen toggle */}
      <div className="flex flex-1 items-center justify-end gap-3">
        <button
          type="button"
          onClick={toggleMute}
          className="rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          {muted ? 'Muted' : 'Vol'}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label="Volume"
          className="h-1 w-24 cursor-pointer accent-[var(--accent-primary)]"
        />
        <button
          type="button"
          onClick={toggleNowPlaying}
          aria-pressed={nowPlayingOpen}
          className={`rounded border px-2.5 py-1 text-xs transition-colors ${
            nowPlayingOpen
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {nowPlayingOpen ? 'Close' : 'Now Playing'}
        </button>
      </div>
    </footer>
  );
}
