import { useMemo } from 'react';
import {
  DiscIcon,
  FolderIcon,
  HeartFilledIcon,
  HeartOutlineIcon,
  LibraryIcon,
} from '@/components/icons/PixelIcons';
import { PixelRuinsStage } from '@/components/stage/PixelRuinsStage';
import { deriveStagePalette } from '@/lib/color';
import { detectFormatBadge } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { PanelId } from '@/types/music';

interface StageViewProps {
  soloMonitor: boolean;
  onToggleSoloMonitor: () => void;
  occluded: boolean;
  onOpenPanel: (panel: PanelId) => void;
  onGoToAlbum: (albumId: number) => void;
  onGoToArtist: (artistId: number) => void;
}

/**
 * Separated Two-Bay Stage inside the middle viewport:
 * - Quiet #0A0A0C architectural pixel-grid backdrop (never behind the Left Bay).
 * - Left Bay: Self-contained Track Module (.pixel-frame) with razor-sharp artwork (image-rendering: auto).
 * - Right Bay: Dedicated Visual Monitor (.pixel-frame) hosting the unobstructed 320x180 canvas.
 */
export function StageView({
  soloMonitor,
  onToggleSoloMonitor,
  occluded,
  onOpenPanel,
  onGoToAlbum,
  onGoToArtist,
}: StageViewProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const trackCount = useLibraryStore((s) => s.stats.trackCount);
  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);
  const stageMode = useSettingsStore((s) => s.stageMode);
  const setStageMode = useSettingsStore((s) => s.setStageMode);

  const palette = useMemo(
    () => deriveStagePalette(currentTrack?.dominantHex, currentTrack?.accentHex),
    [currentTrack?.dominantHex, currentTrack?.accentHex],
  );

  const artLargeUrl = toAssetUrl(currentTrack?.artworkLargePath ?? currentTrack?.artworkThumbPath);
  const formatBadge = currentTrack
    ? detectFormatBadge(currentTrack.format ?? currentTrack.path)
    : null;
  const isFav = currentTrack ? favouriteIds.has(currentTrack.id) : false;

  const techParts: string[] = [];
  if (formatBadge) techParts.push(formatBadge);
  if (currentTrack?.sampleRate) {
    techParts.push(`${(currentTrack.sampleRate / 1000).toFixed(1)} kHz`);
  }
  if (currentTrack?.bitrateKbps) techParts.push(`${currentTrack.bitrateKbps} kbps`);
  if (currentTrack?.year) techParts.push(String(currentTrack.year));

  return (
    <div
      className="bg-pixel-grid grid h-full min-h-0 w-full overflow-hidden bg-[#0A0A0C] p-4"
      style={{
        gap: '16px',
        gridTemplateColumns: soloMonitor ? '1fr' : 'minmax(300px, 360px) 1fr',
      }}
    >
      {/* Left Bay: Self-contained Track Module (hidden when Solo Monitor is active) */}
      {!soloMonitor && (
        <section
          aria-label="Track module"
          data-testid="track-module-bay"
          className="pixel-frame flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--bg-surface)] p-3"
        >
          {!currentTrack ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 border border-[var(--border-subtle)] bg-[#111114] p-6 text-center">
              <DiscIcon size={44} style={{ color: palette.signalAccent }} />
              <div>
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  DECK // IDLE
                </div>
                <h1 className="mt-2 text-xl font-bold tracking-tight text-[var(--text-primary)]">
                  {trackCount === 0 ? 'No Music Indexed' : 'Nothing Playing'}
                </h1>
                <p className="mt-1.5 font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  {trackCount === 0
                    ? 'Add a local folder containing MP3, WAV, or FLAC files.'
                    : 'Open Library [2] or press Ctrl+K to pick a track.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPanel('library')}
                  className="pixel-btn pixel-btn-accent px-3.5 py-2 font-mono-tech text-[11px] uppercase"
                >
                  <LibraryIcon size={12} />
                  <span>Open Library</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPanel('settings')}
                  className="pixel-btn px-3.5 py-2 font-mono-tech text-[11px] uppercase"
                >
                  <FolderIcon size={12} />
                  <span>Add Folder</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {/* Strict square album artwork — never stretches vertically into a tall rectangle */}
              <div className="flex min-h-0 flex-1 items-center justify-center">
                <div
                  data-testid="stage-artwork-frame"
                  className="pixel-reticle aspect-square overflow-hidden border-2 border-[var(--border-strong)] bg-[#111114]"
                  style={{
                    aspectRatio: '1 / 1',
                    maxHeight: 'min(360px, 48vh)',
                    width: 'auto',
                    maxWidth: '100%',
                    height: '100%',
                    ['--reticle-color' as string]: palette.signalAccent,
                  }}
                >
                  {artLargeUrl ? (
                    <img
                      src={artLargeUrl}
                      alt={currentTrack.albumTitle ?? currentTrack.title}
                      className="block h-full w-full object-cover"
                      style={{ imageRendering: 'auto', aspectRatio: '1 / 1' }}
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#111114] text-[var(--text-muted)]">
                      <DiscIcon size={64} style={{ color: palette.signalAccent }} />
                      <span className="font-pixel text-[9px] uppercase">NO COVER ART</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Clean metadata & telemetry block (shrink-0 so it never clips at 680px height) */}
              <div className="flex shrink-0 flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-pixel text-[8px] uppercase"
                      style={{ color: palette.signalAccent }}
                    >
                      {status === 'playing' ? '● LIVE' : '■ PAUSED'}
                    </span>
                    {formatBadge && (
                      <span
                        className="border px-1.5 py-0.5 font-pixel text-[8px] uppercase"
                        style={{ borderColor: palette.signalAccent, color: palette.signalAccent }}
                      >
                        {formatBadge}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleFavourite(currentTrack.id)}
                    aria-label={isFav ? 'Remove from favourites' : 'Add to favourites'}
                    aria-pressed={isFav}
                    title="Favourite (L)"
                    className={`pixel-btn h-7 w-7 p-0 ${
                      isFav ? 'pixel-btn-active text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isFav ? <HeartFilledIcon size={13} /> : <HeartOutlineIcon size={13} />}
                  </button>
                </div>

                <h1
                  title={currentTrack.title}
                  className="truncate text-xl font-bold leading-snug tracking-tight text-[var(--text-primary)]"
                >
                  {currentTrack.title}
                </h1>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[var(--text-secondary)]">
                  {currentTrack.artistId !== null ? (
                    <button
                      type="button"
                      onClick={() => onGoToArtist(currentTrack.artistId!)}
                      className="truncate hover:text-[var(--text-primary)] hover:underline"
                    >
                      {currentTrack.artistName ?? 'Unknown Artist'}
                    </button>
                  ) : (
                    <span className="truncate">{currentTrack.artistName ?? 'Unknown Artist'}</span>
                  )}

                  {currentTrack.albumTitle && (
                    <>
                      <span className="text-[var(--text-muted)]">/</span>
                      {currentTrack.albumId !== null ? (
                        <button
                          type="button"
                          onClick={() => onGoToAlbum(currentTrack.albumId!)}
                          className="truncate hover:text-[var(--text-primary)] hover:underline"
                        >
                          {currentTrack.albumTitle}
                        </button>
                      ) : (
                        <span className="truncate">{currentTrack.albumTitle}</span>
                      )}
                    </>
                  )}
                </div>

                <div className="pixel-rule-h" />

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-tech text-[10px] text-[var(--text-muted)]">
                  {techParts.length > 0 ? (
                    techParts.map((part, idx) => (
                      <span key={`${part}-${idx}`} className="flex items-center gap-2">
                        {idx > 0 && <span className="text-[var(--border-bright)]">·</span>}
                        <span>{part}</span>
                      </span>
                    ))
                  ) : (
                    <span>LOCAL AUDIO</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Right Bay: Dedicated unobstructed Visual Monitor */}
      <PixelRuinsStage
        mode={stageMode}
        onChangeMode={(m) => void setStageMode(m)}
        isPlaying={status === 'playing'}
        occluded={occluded}
        soloMonitor={soloMonitor}
        onToggleSoloMonitor={onToggleSoloMonitor}
        dominantHex={currentTrack?.dominantHex}
        accentHex={currentTrack?.accentHex}
      />
    </div>
  );
}
