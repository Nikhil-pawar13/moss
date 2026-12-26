import { useState } from 'react';
import {
  CloseIcon,
  DiscIcon,
  ExpandIcon,
  HeartFilledIcon,
  HeartOutlineIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  VolumeHighIcon,
  VolumeLowIcon,
  VolumeMuteIcon,
} from '@/components/icons/PixelIcons';
import { formatDuration } from '@/lib/format';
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

  const [dragMs, setDragMs] = useState<number | null>(null);

  const effectivePositionMs = dragMs ?? positionMs;
  const effectiveDurationMs = durationMs > 0 ? durationMs : currentTrack?.durationMs ?? 0;
  const progressPct =
    effectiveDurationMs > 0 ? Math.min(100, (effectivePositionMs / effectiveDurationMs) * 100) : 0;
  const thumbUrl = toAssetUrl(currentTrack?.artworkThumbPath);

  function commitSeek() {
    if (dragMs !== null) {
      const target = dragMs;
      setDragMs(null);
      void seek(target);
    }
  }

  const VolumeIcon =
    muted || volume <= 0.001 ? VolumeMuteIcon : volume < 0.5 ? VolumeLowIcon : VolumeHighIcon;

  return (
    <footer
      aria-label="Player bar"
      className="relative flex shrink-0 items-center justify-between gap-6 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4"
      style={{ height: 'var(--player-bar-height)' }}
    >
      {lastError && (
        <div
          role="alert"
          className="absolute -top-9 left-4 right-4 z-30 flex items-center justify-between border border-[var(--accent-secondary)] bg-[var(--bg-elevated)] px-3 py-1 font-mono-tech text-[11px] text-[var(--text-primary)]"
        >
          <span className="truncate">
            {lastError.code}: {lastError.message}
          </span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss error"
            className="ml-3 shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon size={12} />
          </button>
        </div>
      )}

      {/* Track metadata slot with hover expand overlay */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={toggleNowPlaying}
          aria-label="Open full-screen Now Playing"
          title="Open Now Playing (F)"
          className="group relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)]"
        >
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <DiscIcon size={20} />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-[#0A0A0C]/70 text-[var(--text-primary)] opacity-0 transition-opacity group-hover:opacity-100">
            <ExpandIcon size={14} />
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[var(--text-primary)]">
            {currentTrack?.title ?? 'Nothing playing'}
          </div>
          <div className="truncate text-xs text-[var(--text-secondary)]">
            {currentTrack?.artistName ?? (currentTrack ? 'Unknown Artist' : 'Select a track')}
          </div>
        </div>

        {currentTrack && (
          <button
            type="button"
            onClick={() => void toggleFavourite(currentTrack.id)}
            aria-label={
              isCurrentFav
                ? 'Remove current track from favourites'
                : 'Add current track to favourites'
            }
            aria-pressed={isCurrentFav}
            title="Favourite (L)"
            className={`shrink-0 p-1.5 transition-colors ${
              isCurrentFav
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isCurrentFav ? <HeartFilledIcon size={15} /> : <HeartOutlineIcon size={15} />}
          </button>
        )}
      </div>

      {/* Transport & hairline scrubber */}
      <div className="flex flex-[1.5] flex-col items-center gap-1.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleShuffle}
            aria-label="Toggle shuffle"
            aria-pressed={shuffleEnabled}
            title="Shuffle (S)"
            className={`border p-1.5 transition-colors ${
              shuffleEnabled
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShuffleIcon size={14} />
          </button>
          <button
            type="button"
            onClick={() => void previous()}
            disabled={!currentTrack}
            aria-label="Previous track"
            title="Previous (P)"
            className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <PrevIcon size={16} />
          </button>
          <button
            type="button"
            onClick={() => void togglePlayPause()}
            disabled={!currentTrack}
            aria-label={status === 'playing' ? 'Pause' : 'Play'}
            title="Play / Pause (Space)"
            className="flex h-8 w-11 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:opacity-35"
          >
            {status === 'playing' ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
          </button>
          <button
            type="button"
            onClick={() => void next()}
            disabled={!currentTrack}
            aria-label="Next track"
            title="Next (N)"
            className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <NextIcon size={16} />
          </button>
          <button
            type="button"
            onClick={cycleRepeatMode}
            aria-label={`Repeat mode: ${repeatMode}`}
            title={`Repeat: ${repeatMode} (R)`}
            className={`border p-1.5 transition-colors ${
              repeatMode !== 'off'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {repeatMode === 'one' ? <RepeatOneIcon size={14} /> : <RepeatIcon size={14} />}
          </button>
        </div>

        <div className="flex w-full max-w-md items-center gap-2.5">
          <span className="font-mono-tech w-10 text-right text-[11px] text-[var(--text-muted)]">
            {formatDuration(effectivePositionMs / 1000)}
          </span>
          <div className="relative flex flex-1 items-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-1/2 h-[3px] -translate-y-1/2 bg-[var(--accent-primary)]"
              style={{ width: `${progressPct}%` }}
            />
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
              className="moss-slider relative z-10 w-full"
            />
          </div>
          <span className="font-mono-tech w-10 text-[11px] text-[var(--text-muted)]">
            {formatDuration(effectiveDurationMs / 1000)}
          </span>
        </div>
      </div>

      {/* Volume, Queue, Fullscreen */}
      <div className="flex flex-1 items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void commitToggleMute()}
          aria-label={muted ? 'Unmute' : 'Mute'}
          aria-pressed={muted}
          title="Mute (M)"
          className={`p-1.5 transition-colors ${
            muted ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <VolumeIcon size={15} />
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => void commitVolume(Number(e.target.value))}
          aria-label="Volume"
          className="moss-slider w-20"
        />
        <button
          type="button"
          onClick={toggleQueueDrawer}
          aria-label="Toggle queue"
          aria-pressed={queueDrawerOpen}
          title="Queue"
          className={`border p-1.5 transition-colors ${
            queueDrawerOpen
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
          }`}
        >
          <QueueIcon size={15} />
        </button>
        <button
          type="button"
          onClick={toggleNowPlaying}
          aria-label="Full-screen Now Playing"
          title="Full-Screen Now Playing (F)"
          className="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          <ExpandIcon size={15} />
        </button>
      </div>
    </footer>
  );
}
