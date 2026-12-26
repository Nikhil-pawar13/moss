import { useState } from 'react';
import {
  BackIcon,
  DiscIcon,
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
  VisualizerIcon,
  VolumeHighIcon,
  VolumeLowIcon,
  VolumeMuteIcon,
} from '@/components/icons/PixelIcons';
import { PixelVisualizer } from '@/components/visualizer/PixelVisualizer';
import { clampSurfaceTint, ensureContrastAccent } from '@/lib/color';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { VisualizerMode } from '@/types/music';

interface NowPlayingViewProps {
  onClose: () => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

const VIZ_MODES: readonly VisualizerMode[] = ['bars', 'wave', 'matrix'];

function formatSourceContext(raw: string | null): string {
  if (!raw) return 'NOW PLAYING';
  if (raw === 'library') return 'LIBRARY';
  if (raw === 'search') return 'SEARCH RESULTS';
  if (raw === 'favourites') return 'FAVOURITES';
  if (raw === 'queue') return 'QUEUE';
  if (raw.startsWith('album:')) return 'ALBUM';
  if (raw.startsWith('artist:')) return 'ARTIST';
  if (raw.startsWith('playlist:')) return 'PLAYLIST';
  if (raw.startsWith('home:')) return 'HOME';
  return raw.toUpperCase();
}

export function NowPlayingView({ onClose, onGoToAlbum, onGoToArtist }: NowPlayingViewProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const sourceContext = usePlayerStore((s) => s.sourceContext);
  const queueDrawerOpen = usePlayerStore((s) => s.queueDrawerOpen);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const next = usePlayerStore((s) => s.next);
  const previous = usePlayerStore((s) => s.previous);
  const seek = usePlayerStore((s) => s.seek);
  const commitVolume = usePlayerStore((s) => s.commitVolume);
  const commitToggleMute = usePlayerStore((s) => s.commitToggleMute);
  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const toggleQueueDrawer = usePlayerStore((s) => s.toggleQueueDrawer);

  const positionMs = usePlaybackClockStore((s) => s.positionMs);
  const durationMs = usePlaybackClockStore((s) => s.durationMs);

  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);

  const visualizerEnabled = useSettingsStore((s) => s.visualizerEnabled);
  const visualizerMode = useSettingsStore((s) => s.visualizerMode);
  const setVisualizerEnabled = useSettingsStore((s) => s.setVisualizerEnabled);
  const setVisualizerMode = useSettingsStore((s) => s.setVisualizerMode);

  const [dragMs, setDragMs] = useState<number | null>(null);

  const artLargeUrl = toAssetUrl(currentTrack?.artworkLargePath ?? currentTrack?.artworkThumbPath);
  const domTint = clampSurfaceTint(currentTrack?.dominantHex);
  const secTint = clampSurfaceTint(currentTrack?.accentHex, '#FA243C');
  const safeAccent = ensureContrastAccent(currentTrack?.dominantHex);
  const isFav = currentTrack ? favouriteIds.has(currentTrack.id) : false;

  const effectivePositionMs = dragMs ?? positionMs;
  const effectiveDurationMs = durationMs > 0 ? durationMs : currentTrack?.durationMs ?? 0;
  const progressPct =
    effectiveDurationMs > 0 ? Math.min(100, (effectivePositionMs / effectiveDurationMs) * 100) : 0;

  const formatBadge = currentTrack
    ? detectFormatBadge(currentTrack.format ?? currentTrack.path)
    : null;

  const techChips: string[] = [];
  if (formatBadge) techChips.push(formatBadge);
  if (currentTrack?.sampleRate) {
    techChips.push(`${(currentTrack.sampleRate / 1000).toFixed(1)} kHz`);
  }
  if (currentTrack?.bitrateKbps) techChips.push(`${currentTrack.bitrateKbps} kbps`);
  if (currentTrack?.year) techChips.push(String(currentTrack.year));
  if (currentTrack?.trackNumber) techChips.push(`TRK ${String(currentTrack.trackNumber).padStart(2, '0')}`);

  function commitSeek() {
    if (dragMs !== null) {
      const target = dragMs;
      setDragMs(null);
      void seek(target);
    }
  }

  const VolumeIcon = muted || volume <= 0.001 ? VolumeMuteIcon : volume < 0.5 ? VolumeLowIcon : VolumeHighIcon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Now playing"
      className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-[var(--bg-base)] text-[var(--text-primary)]"
    >
      {/* Layered GPU-friendly artwork backdrop (no WebGL shaders) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {artLargeUrl && (
          <img
            key={artLargeUrl}
            src={artLargeUrl}
            alt=""
            className="h-full w-full scale-110 object-cover opacity-25 blur-3xl transition-opacity duration-700"
          />
        )}
        <div
          className="absolute inset-0 transition-colors duration-700"
          style={{
            background: `radial-gradient(circle at 26% 42%, ${domTint}38 0%, transparent 56%), radial-gradient(circle at 78% 68%, ${secTint}26 0%, transparent 54%)`,
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(10,10,12,0.78) 0%, rgba(10,10,12,0.62) 45%, rgba(10,10,12,0.92) 100%)',
          }}
        />
        <div className="bg-pixel-grid now-playing-scanlines absolute inset-0 opacity-80" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[#0A0A0C]/65 px-6 py-3.5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Now Playing"
            className="flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-tech text-[11px] uppercase tracking-wider text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            <BackIcon size={14} />
            <span>ESC</span>
          </button>
          <span className="font-pixel text-[10px] uppercase text-[var(--text-secondary)]">
            {formatSourceContext(sourceContext)} // {status}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {visualizerEnabled && (
            <div
              role="group"
              aria-label="Visualizer mode"
              className="flex items-center border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              {VIZ_MODES.map((m) => {
                const active = visualizerMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void setVisualizerMode(m)}
                    className={`px-2.5 py-1.5 font-pixel text-[9px] uppercase transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                    style={active ? { color: safeAccent } : undefined}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => void setVisualizerEnabled(!visualizerEnabled)}
            aria-pressed={visualizerEnabled}
            title="Toggle Audio Visualizer"
            className={`flex items-center gap-1.5 border px-3 py-1.5 font-pixel text-[10px] uppercase transition-colors ${
              visualizerEnabled
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
            style={visualizerEnabled ? { borderColor: safeAccent } : undefined}
          >
            <VisualizerIcon size={14} />
            <span>VIZ</span>
          </button>

          <button
            type="button"
            onClick={toggleQueueDrawer}
            aria-pressed={queueDrawerOpen}
            title="Toggle Queue Drawer"
            className={`flex items-center gap-1.5 border px-3 py-1.5 font-pixel text-[10px] uppercase transition-colors ${
              queueDrawerOpen
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <QueueIcon size={14} />
            <span>QUEUE</span>
          </button>
        </div>
      </header>

      {/* Center Editorial 2-Column Stage */}
      <div className="relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center px-8 py-6">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(300px,420px)_minmax(0,1fr)] lg:gap-14">
          {/* Left: Square framed artwork with pixel reticles */}
          <div className="mx-auto w-full max-w-[420px]">
            <div
              className="pixel-reticle aspect-square w-full border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2"
              style={{ ['--reticle-color' as string]: safeAccent }}
            >
              {artLargeUrl ? (
                <img
                  src={artLargeUrl}
                  alt={currentTrack?.albumTitle ?? currentTrack?.title ?? 'Album cover'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="bg-pixel-grid flex h-full w-full flex-col items-center justify-center gap-4 border border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-muted)]">
                  <DiscIcon size={72} style={{ color: safeAccent }} />
                  <span className="font-pixel text-[10px] uppercase tracking-widest">
                    NO COVER ART
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Editorial track info + optional visualizer frame */}
          <div className="flex min-w-0 flex-col gap-6">
            <div>
              <div className="mb-3 flex items-center gap-2">
                <span className="font-pixel text-[10px] uppercase text-[var(--text-muted)]">
                  NOW PLAYING
                </span>
                {formatBadge && (
                  <span
                    className="border px-1.5 py-0.5 font-pixel text-[9px] uppercase"
                    style={{ borderColor: safeAccent, color: safeAccent }}
                  >
                    {formatBadge}
                  </span>
                )}
              </div>

              <h1 className="truncate text-4xl font-bold leading-tight tracking-tight text-[var(--text-primary)] lg:text-5xl">
                {currentTrack?.title ?? 'Nothing Loaded'}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-[var(--text-secondary)]">
                {currentTrack?.artistId && onGoToArtist ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (currentTrack.artistId !== null) {
                        onGoToArtist(currentTrack.artistId);
                        onClose();
                      }
                    }}
                    className="hover:text-[var(--text-primary)] hover:underline"
                  >
                    {currentTrack.artistName ?? 'Unknown Artist'}
                  </button>
                ) : (
                  <span>{currentTrack?.artistName ?? 'Select a track from your library'}</span>
                )}

                {currentTrack?.albumTitle && (
                  <>
                    <span className="text-[var(--text-muted)]">/</span>
                    {currentTrack.albumId && onGoToAlbum ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (currentTrack.albumId !== null) {
                            onGoToAlbum(currentTrack.albumId);
                            onClose();
                          }
                        }}
                        className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                      >
                        {currentTrack.albumTitle}
                      </button>
                    ) : (
                      <span className="text-[var(--text-secondary)]">{currentTrack.albumTitle}</span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Technical telemetry + favourite action */}
            <div className="flex flex-wrap items-center gap-3 border-y border-[var(--border-subtle)] py-3">
              {currentTrack && (
                <button
                  type="button"
                  onClick={() => void toggleFavourite(currentTrack.id)}
                  aria-label={isFav ? 'Remove from favourites' : 'Add to favourites'}
                  aria-pressed={isFav}
                  className={`flex items-center gap-2 border px-3 py-1.5 text-xs transition-colors ${
                    isFav
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isFav ? <HeartFilledIcon size={14} /> : <HeartOutlineIcon size={14} />}
                  <span className="font-mono-tech text-[11px] uppercase">
                    {isFav ? 'Liked' : 'Like'}
                  </span>
                </button>
              )}

              <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px] text-[var(--text-muted)]">
                {techChips.length > 0 ? (
                  techChips.map((chip, i) => (
                    <span key={`${chip}-${i}`} className="flex items-center gap-2">
                      {i > 0 && <span className="text-[var(--border-strong)]">·</span>}
                      <span>{chip}</span>
                    </span>
                  ))
                ) : (
                  <span>LOCAL AUDIO // READY</span>
                )}
              </div>
            </div>

            {visualizerEnabled && (
              <PixelVisualizer
                active={visualizerEnabled}
                isPlaying={status === 'playing'}
                mode={visualizerMode}
                accentHex={currentTrack?.dominantHex}
                secondaryHex={currentTrack?.accentHex}
              />
            )}
          </div>
        </div>
      </div>

      {/* Bottom Full-Width Transport Deck */}
      <footer className="relative z-10 shrink-0 border-t border-[var(--border-subtle)] bg-[#0A0A0C]/85 px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-col gap-3">
          {/* Full-width pixel-segmented scrubber */}
          <div className="flex items-center gap-3">
            <span className="font-mono-tech w-12 text-right text-xs text-[var(--text-secondary)]">
              {formatDuration(effectivePositionMs / 1000)}
            </span>
            <div className="relative flex flex-1 items-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-1/2 h-[3px] -translate-y-1/2"
                style={{ width: `${progressPct}%`, backgroundColor: safeAccent }}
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
                style={{ ['--slider-accent' as string]: safeAccent }}
              />
            </div>
            <span className="font-mono-tech w-12 text-xs text-[var(--text-muted)]">
              {formatDuration(effectiveDurationMs / 1000)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-1 items-center gap-2 font-mono-tech text-[10px] text-[var(--text-muted)]">
              <span>SPACE: PLAY</span>
              <span>·</span>
              <span>←/→: SEEK</span>
              <span>·</span>
              <span>L: LIKE</span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label="Toggle shuffle"
                aria-pressed={shuffleEnabled}
                title="Shuffle (S)"
                className={`border p-2 transition-colors ${
                  shuffleEnabled
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ShuffleIcon size={16} />
              </button>
              <button
                type="button"
                onClick={() => void previous()}
                disabled={!currentTrack}
                aria-label="Previous track"
                title="Previous (P)"
                className="p-2 text-[var(--text-primary)] hover:text-[var(--accent-primary)] disabled:opacity-35"
              >
                <PrevIcon size={18} />
              </button>
              <button
                type="button"
                onClick={() => void togglePlayPause()}
                disabled={!currentTrack}
                aria-label={status === 'playing' ? 'Pause' : 'Play'}
                title="Play / Pause (Space)"
                className="flex h-11 w-14 items-center justify-center border bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-35"
                style={{ borderColor: currentTrack ? safeAccent : 'var(--border-strong)' }}
              >
                {status === 'playing' ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
              </button>
              <button
                type="button"
                onClick={() => void next()}
                disabled={!currentTrack}
                aria-label="Next track"
                title="Next (N)"
                className="p-2 text-[var(--text-primary)] hover:text-[var(--accent-primary)] disabled:opacity-35"
              >
                <NextIcon size={18} />
              </button>
              <button
                type="button"
                onClick={cycleRepeatMode}
                aria-label={`Repeat mode: ${repeatMode}`}
                title={`Repeat: ${repeatMode} (R)`}
                className={`border p-2 transition-colors ${
                  repeatMode !== 'off'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {repeatMode === 'one' ? <RepeatOneIcon size={16} /> : <RepeatIcon size={16} />}
              </button>
            </div>

            <div className="flex flex-1 items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void commitToggleMute()}
                aria-label={muted ? 'Unmute' : 'Mute'}
                title="Mute (M)"
                className={`p-1.5 ${
                  muted ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <VolumeIcon size={16} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => void commitVolume(Number(e.target.value))}
                aria-label="Volume"
                className="moss-slider w-24"
                style={{ ['--slider-accent' as string]: safeAccent }}
              />
              <span className="font-mono-tech w-8 text-right text-[10px] text-[var(--text-muted)]">
                {Math.round((muted ? 0 : volume) * 100)}%
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
