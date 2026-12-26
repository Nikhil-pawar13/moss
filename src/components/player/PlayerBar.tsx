import { useState } from 'react';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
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
  const queueDrawerOpen = usePlayerStore((s) => s.queueDrawerOpen);
  const lastError = usePlayerStore((s) => s.lastError);
  const commitVolume = usePlayerStore((s) => s.commitVolume);
  const commitToggleMute = usePlayerStore((s) => s.commitToggleMute);
  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const next = usePlayerStore((s) => s.next);
  const previous = usePlayerStore((s) => s.previous);
  const seek = usePlayerStore((s) => s.seek);
  const toggleNowPlaying = usePlayerStore((s) => s.toggleNowPlaying);
  const toggleQueueDrawer = usePlayerStore((s) => s.toggleQueueDrawer);
  const clearError = usePlayerStore((s) => s.clearError);

  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);
  const isCurrentFav = currentTrack ? favouriteIds.has(currentTrack.id) : false;

  const positionMs = usePlaybackClockStore((s) => s.positionMs);
  const durationMs = usePlaybackClockStore((s) => s.durationMs);

  // Smooth local drag preview without spamming IPC on every pixel move.
  const [dragMs, setDragMs] = useState<number | null>(null);

  const effectivePositionMs = dragMs ?? positionMs;
  const effectiveDurationMs = durationMs > 0 ? durationMs : currentTrack?.durationMs ?? 0;
  const thumbUrl = toAssetUrl(currentTrack?.artworkThumbPath);
  const formatBadge = currentTrack ? detectFormatBadge(currentTrack.format ?? currentTrack.path) : null;

  function commitSeek() {
    if (dragMs !== null) {
      const target = dragMs;
      setDragMs(null);
      void seek(target);
    }
  }

  return (
    <footer
      aria-label="Player bar"
      className="relative flex shrink-0 items-center justify-between gap-6 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5"
      style={{ height: 'var(--player-bar-height)' }}
    >
      {lastError && (
        <div
          role="alert"
          className="absolute -top-9 left-5 right-5 flex items-center justify-between rounded border border-[var(--accent-secondary)] bg-[var(--bg-elevated)] px-3 py-1 text-xs text-[var(--text-primary)]"
        >
          <span className="truncate">
            {lastError.code}: {lastError.message}
          </span>
          <button
            type="button"
            onClick={clearError}
            className="ml-3 shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Track metadata slot */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]"
        >
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span>{formatBadge ?? '--'}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[var(--text-primary)]">
            {currentTrack?.title ?? 'Nothing playing'}
          </div>
          <div className="truncate text-xs text-[var(--text-muted)]">
            {currentTrack?.artistName ?? (currentTrack ? 'Unknown Artist' : 'Select a track to play')}
          </div>
        </div>
        {currentTrack && (
          <button
            type="button"
            onClick={() => void toggleFavourite(currentTrack.id)}
            aria-label={isCurrentFav ? 'Remove current track from favourites' : 'Add current track to favourites'}
            aria-pressed={isCurrentFav}
            className={`shrink-0 rounded p-1.5 text-sm transition-colors hover:bg-[var(--bg-elevated)] ${
              isCurrentFav
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isCurrentFav ? '♥' : '♡'}
          </button>
        )}
      </div>

      {/* Transport & seekable isolated clock */}
      <div className="flex flex-[1.5] flex-col items-center gap-1.5">
        <div className="flex items-center gap-2.5 text-xs">
          <button
            type="button"
            onClick={toggleShuffle}
            aria-pressed={shuffleEnabled}
            className={`rounded px-2 py-1 transition-colors ${
              shuffleEnabled
                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Shuffle
          </button>
          <button
            type="button"
            onClick={() => void previous()}
            disabled={!currentTrack}
            aria-label="Previous track"
            className="rounded px-2 py-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            onClick={() => void togglePlayPause()}
            disabled={!currentTrack}
            aria-label={status === 'playing' ? 'Pause' : 'Play'}
            className="min-w-[68px] rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {status === 'playing' ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => void next()}
            disabled={!currentTrack}
            aria-label="Next track"
            className="rounded px-2 py-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
          <button
            type="button"
            onClick={cycleRepeatMode}
            className={`rounded px-2 py-1 capitalize transition-colors ${
              repeatMode !== 'off'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Repeat: {repeatMode}
          </button>
        </div>

        <div className="flex w-full max-w-md items-center gap-2.5">
          <span className="tabular-nums w-10 text-right font-[var(--font-mono)] text-[11px] text-[var(--text-muted)]">
            {formatDuration(effectivePositionMs / 1000)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, effectiveDurationMs)}
            step={100}
            value={Math.min(effectivePositionMs, Math.max(1, effectiveDurationMs))}
            disabled={!currentTrack || effectiveDurationMs <= 0}
            onChange={(e) => setDragMs(Number(e.target.value))}
            onMouseUp={commitSeek}
            onTouchEnd={commitSeek}
            onKeyUp={commitSeek}
            aria-label="Seek position"
            className="h-1 flex-1 cursor-pointer accent-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          />
          <span className="tabular-nums w-10 font-[var(--font-mono)] text-[11px] text-[var(--text-muted)]">
            {formatDuration(effectiveDurationMs / 1000)}
          </span>
        </div>
      </div>

      {/* Volume, queue drawer, and Now Playing toggle */}
      <div className="flex flex-1 items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={() => void commitToggleMute()}
          aria-pressed={muted}
          className={`rounded px-2 py-1 text-xs transition-colors ${
            muted
              ? 'text-[var(--accent-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {muted ? 'Muted' : 'Vol'}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => void commitVolume(Number(e.target.value))}
          aria-label="Volume"
          className="h-1 w-20 cursor-pointer accent-[var(--accent-primary)]"
        />
        <button
          type="button"
          onClick={toggleQueueDrawer}
          aria-pressed={queueDrawerOpen}
          className={`rounded border px-2.5 py-1 text-xs transition-colors ${
            queueDrawerOpen
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Queue
        </button>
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
