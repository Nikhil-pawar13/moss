import { useState, type MouseEvent } from 'react';
import {
  TrackContextMenu,
  type TrackContextMenuTarget,
} from '@/components/common/TrackContextMenu';
import {
  ArrowUpIcon,
  CloseIcon,
  DiscIcon,
  HeartFilledIcon,
  HeartOutlineIcon,
  MoreIcon,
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

interface PlayerBarProps {
  showReturnToStageArt: boolean;
  onReturnToStage: () => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

/**
 * ONE authoritative, permanently uncovered 80px bottom Transport Deck.
 * Context-aware left track block:
 * - On the Two-Bay Stage: omits duplicate artwork and shows crisp playback status pip.
 * - When a Cartridge Panel or Solo Monitor is active: shows 44x44 Return-to-Stage art button.
 */
export function PlayerBar({
  showReturnToStageArt,
  onReturnToStage,
  onGoToAlbum,
  onGoToArtist,
}: PlayerBarProps) {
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
  const playTrackById = usePlayerStore((s) => s.playTrackById);
  const toggleQueueDrawer = usePlayerStore((s) => s.toggleQueueDrawer);
  const clearError = usePlayerStore((s) => s.clearError);

  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);
  const isCurrentFav = currentTrack ? favouriteIds.has(currentTrack.id) : false;

  const positionMs = usePlaybackClockStore((s) => s.positionMs);
  const durationMs = usePlaybackClockStore((s) => s.durationMs);

  const [dragMs, setDragMs] = useState<number | null>(null);
  const [menuTarget, setMenuTarget] = useState<TrackContextMenuTarget | null>(null);

  function openTrackMenu(event: MouseEvent, useButtonRect = false) {
    if (!currentTrack) return;
    event.preventDefault();
    event.stopPropagation();
    if (useButtonRect) {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      setMenuTarget({
        track: currentTrack,
        x: rect.left,
        y: rect.top - 6,
        openUpward: true,
      });
    } else {
      setMenuTarget({
        track: currentTrack,
        x: event.clientX,
        y: event.clientY - 6,
        openUpward: true,
      });
    }
  }

  const effectivePositionMs = dragMs ?? positionMs;
  const effectiveDurationMs = durationMs > 0 ? durationMs : currentTrack?.durationMs ?? 0;
  const seekPct =
    effectiveDurationMs > 0 ? Math.min(100, (effectivePositionMs / effectiveDurationMs) * 100) : 0;
  const volumePct = muted ? 0 : Math.min(100, Math.max(0, volume * 100));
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
      aria-label="Transport deck"
      className="relative z-40 grid shrink-0 items-center gap-6 border-t-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4"
      style={{
        height: 'var(--transport-height)',
        gridTemplateColumns: '1fr minmax(360px, 1.45fr) 1fr',
      }}
    >
      {lastError && (
        <div
          role="alert"
          className="absolute -top-9 left-4 right-4 z-50 flex items-center justify-between border-2 border-[var(--accent-secondary)] bg-[var(--bg-elevated)] px-3 py-1 font-mono-tech text-[11px] text-[var(--text-primary)]"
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

      {/* Left: Context-aware indicator OR Return-to-Stage 44x44 artwork button */}
      <div
        className="flex min-w-0 items-center gap-3"
        onContextMenu={(e) => openTrackMenu(e, false)}
      >
        {showReturnToStageArt ? (
          <button
            type="button"
            onClick={onReturnToStage}
            aria-label="Return to Stage"
            title="Return to Stage (Esc)"
            className="group relative flex h-[44px] w-[44px] shrink-0 items-center justify-center overflow-hidden border-2 border-[var(--border-strong)] bg-[#111114] text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)]"
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt=""
                className="block h-full w-full object-cover"
                style={{ imageRendering: 'auto' }}
              />
            ) : (
              <DiscIcon size={18} />
            )}
            {/* Subtle corner pixel badge signalling Stage return */}
            <span
              aria-hidden="true"
              className="absolute bottom-0 right-0 flex h-3.5 w-3.5 items-center justify-center border-l border-t border-[var(--border-strong)] bg-[#0A0A0C] text-[var(--accent-primary)]"
            >
              <ArrowUpIcon size={9} />
            </span>
            {/* Hover affordance overlay */}
            <span
              aria-hidden="true"
              className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-[#0A0A0C]/80 text-[var(--text-primary)] opacity-0 transition-opacity group-hover:opacity-100"
            >
              <ArrowUpIcon size={11} className="text-[var(--accent-primary)]" />
              <span className="font-pixel text-[6px] uppercase">STAGE</span>
            </span>
          </button>
        ) : (
          <div
            data-testid="playerbar-status-pip"
            aria-label={status === 'playing' ? 'Playing' : 'Paused'}
            className="flex h-6 w-6 shrink-0 items-center justify-center"
          >
            {status === 'playing' ? (
              <span className="moss-eq-pip">
                <span />
                <span />
                <span />
              </span>
            ) : (
              <span className="block h-2.5 w-2.5 bg-[var(--border-bright)]" />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[var(--text-primary)]">
            {currentTrack?.title ?? 'Nothing playing'}
          </div>
          <div className="truncate text-xs text-[var(--text-secondary)]">
            {currentTrack?.artistName ?? (currentTrack ? 'Unknown Artist' : 'Stage ready')}
          </div>
        </div>

        {currentTrack && (
          <div className="flex shrink-0 items-center gap-1.5">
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
              className={`pixel-btn h-8 w-8 shrink-0 p-0 ${
                isCurrentFav
                  ? 'pixel-btn-active text-[var(--accent-primary)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {isCurrentFav ? <HeartFilledIcon size={14} /> : <HeartOutlineIcon size={14} />}
            </button>
            <button
              type="button"
              data-testid="playerbar-options-btn"
              onClick={(e) => openTrackMenu(e, true)}
              aria-label="Track options"
              title="More options"
              className="pixel-btn h-8 w-8 shrink-0 p-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <MoreIcon size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Center: pixel-skeleton transport + segmented pixel-block seek bar */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleShuffle}
            aria-label="Toggle shuffle"
            aria-pressed={shuffleEnabled}
            title="Shuffle (S)"
            className={`pixel-btn h-7 w-7 p-0 ${
              shuffleEnabled
                ? 'pixel-btn-active text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <ShuffleIcon size={13} />
          </button>

          <button
            type="button"
            onClick={() => void previous()}
            disabled={!currentTrack}
            aria-label="Previous track"
            title="Previous (P)"
            className="pixel-btn h-7 w-7 p-0 text-[var(--text-secondary)]"
          >
            <PrevIcon size={14} />
          </button>

          <button
            type="button"
            onClick={() => void togglePlayPause()}
            disabled={!currentTrack}
            aria-label={status === 'playing' ? 'Pause' : 'Play'}
            title="Play / Pause (Space)"
            className={`pixel-btn h-9 w-12 p-0 ${status === 'playing' ? 'pixel-btn-accent' : ''}`}
          >
            {status === 'playing' ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
          </button>

          <button
            type="button"
            onClick={() => void next()}
            disabled={!currentTrack}
            aria-label="Next track"
            title="Next (N)"
            className="pixel-btn h-7 w-7 p-0 text-[var(--text-secondary)]"
          >
            <NextIcon size={14} />
          </button>

          <button
            type="button"
            onClick={cycleRepeatMode}
            aria-label={`Repeat mode: ${repeatMode}`}
            title={`Repeat: ${repeatMode} (R)`}
            className={`pixel-btn h-7 w-7 p-0 ${
              repeatMode !== 'off'
                ? 'pixel-btn-active text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {repeatMode === 'one' ? <RepeatOneIcon size={13} /> : <RepeatIcon size={13} />}
          </button>
        </div>

        <div className="flex w-full max-w-lg items-center gap-2.5">
          <span className="font-mono-tech w-11 text-right text-[11px] text-[var(--text-secondary)]">
            {formatDuration(effectivePositionMs / 1000)}
          </span>

          <div className="pixel-seg-bar flex-1">
            <div className="pixel-seg-track">
              <div className="pixel-seg-fill" style={{ width: `${seekPct}%` }} />
              {currentTrack && (
                <div className="pixel-seg-needle" style={{ left: `${seekPct}%` }} />
              )}
            </div>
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
              className="pixel-seg-input"
            />
          </div>

          <span className="font-mono-tech w-11 text-[11px] text-[var(--text-muted)]">
            {formatDuration(effectiveDurationMs / 1000)}
          </span>
        </div>
      </div>

      {/* Right: Segmented pixel volume bar + Mute + Queue drawer toggle */}
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={() => void commitToggleMute()}
          aria-label={muted ? 'Unmute' : 'Mute'}
          aria-pressed={muted}
          title="Mute (M)"
          className={`pixel-btn h-7 w-7 p-0 ${
            muted ? 'pixel-btn-active text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
          }`}
        >
          <VolumeIcon size={14} />
        </button>

        <div className="pixel-seg-bar w-24">
          <div className="pixel-seg-track">
            <div className="pixel-seg-fill" style={{ width: `${volumePct}%` }} />
            <div className="pixel-seg-needle" style={{ left: `${volumePct}%` }} />
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => void commitVolume(Number(e.target.value))}
            aria-label="Volume"
            className="pixel-seg-input"
          />
        </div>

        <span className="font-mono-tech w-8 text-right text-[10px] text-[var(--text-muted)]">
          {Math.round(volumePct)}%
        </span>

        <div aria-hidden="true" className="pixel-rule-v mx-0.5 h-5" />

        <button
          type="button"
          onClick={toggleQueueDrawer}
          aria-label="Toggle queue"
          aria-pressed={queueDrawerOpen}
          title="Queue"
          className={`pixel-btn h-8 px-2.5 text-[11px] ${
            queueDrawerOpen
              ? 'pixel-btn-active text-[var(--accent-primary)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <QueueIcon size={14} />
          <span className="font-pixel hidden text-[8px] uppercase xl:inline">QUEUE</span>
        </button>
      </div>

      <TrackContextMenu
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onPlayNow={(track) => void playTrackById(track.id)}
        onGoToAlbum={onGoToAlbum}
        onGoToArtist={onGoToArtist}
      />
    </footer>
  );
}
