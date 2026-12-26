import { useCallback, useRef, useState, type MouseEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  TrackContextMenu,
  type TrackContextMenuTarget,
} from '@/components/common/TrackContextMenu';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  DiscIcon,
  HeartFilledIcon,
  HeartOutlineIcon,
  MoreIcon,
} from '@/components/icons/PixelIcons';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlayerStore } from '@/stores/playerStore';
import type { SortColumn, SortDirection, Track } from '@/types/music';

export const ROW_HEIGHT = 52;

/**
 * Dynamically hugs row count for small lists (no empty dead void) and caps at
 * `maxAvailableHeight` for huge libraries so virtual scrolling kicks in cleanly.
 */
export function computeTrackTableHeight(rowCount: number, maxAvailableHeight: number): number {
  if (rowCount <= 0) return 0;
  return Math.min(rowCount * ROW_HEIGHT, Math.max(ROW_HEIGHT, Math.floor(maxAvailableHeight)));
}

interface VirtualizedTrackTableProps {
  tracks: Track[];
  sourceContext: string;
  emptyMessage?: string;
  sortBy?: SortColumn;
  sortDir?: SortDirection;
  onSort?: (column: SortColumn) => void;
  showTrackNumbers?: boolean;
  playlistId?: number;
  playlistPositions?: number[];
  onMoveItem?: (fromIndex: number, toIndex: number) => void;
  onRemovePlaylistItem?: (position: number) => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
  /** Maximum body height in pixels before virtual scrolling takes over. */
  maxBodyHeight?: number;
}

export function VirtualizedTrackTable({
  tracks,
  sourceContext,
  emptyMessage = 'No tracks found.',
  sortBy,
  sortDir,
  onSort,
  showTrackNumbers = false,
  playlistId,
  playlistPositions,
  onMoveItem,
  onRemovePlaylistItem,
  onGoToAlbum,
  onGoToArtist,
  maxBodyHeight = 460,
}: VirtualizedTrackTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [menuTarget, setMenuTarget] = useState<TrackContextMenuTarget | null>(null);

  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const status = usePlayerStore((s) => s.status);
  const playContextList = usePlayerStore((s) => s.playContextList);
  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  const handlePlayIndex = useCallback(
    (index: number) => {
      const ids = tracks.map((t) => t.id);
      void playContextList(ids, index, sourceContext);
    },
    [tracks, playContextList, sourceContext],
  );

  function openContextMenu(event: MouseEvent, track: Track, idx: number) {
    event.preventDefault();
    event.stopPropagation();
    const position = playlistPositions?.[idx] ?? idx;
    setMenuTarget({
      track,
      x: event.clientX,
      y: event.clientY,
      playlistContext:
        playlistId !== undefined
          ? {
              playlistId,
              position,
            }
          : undefined,
    });
  }

  function renderSortIndicator(col: SortColumn) {
    if (!onSort || sortBy !== col) return null;
    return (
      <span className="ml-1 text-[var(--accent-primary)]">{sortDir === 'desc' ? '▾' : '▴'}</span>
    );
  }

  const headerButtonClass =
    'text-left font-pixel text-[9px] uppercase text-[var(--text-muted)] hover:text-[var(--text-primary)]';

  const hasPlaylistControls = onMoveItem !== undefined || onRemovePlaylistItem !== undefined;
  const bodyHeight = computeTrackTableHeight(tracks.length, maxBodyHeight);

  return (
    <>
      <div className="pixel-frame overflow-hidden bg-[var(--bg-base)]">
        {/* Table header */}
        <div
          className={`grid items-center gap-3 border-b-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 font-pixel text-[9px] uppercase text-[var(--text-muted)] ${
            hasPlaylistControls
              ? 'grid-cols-[36px_minmax(0,2fr)_minmax(0,1.1fr)_56px_36px_54px_86px_32px]'
              : 'grid-cols-[36px_minmax(0,2fr)_minmax(0,1.1fr)_56px_36px_54px_32px]'
          }`}
        >
          <span className="text-center">#</span>
          <div className="flex items-center gap-2">
            {onSort ? (
              <>
                <button type="button" onClick={() => onSort('title')} className={headerButtonClass}>
                  Title{renderSortIndicator('title')}
                </button>
                <span className="text-[var(--border-strong)]">/</span>
                <button type="button" onClick={() => onSort('artist')} className={headerButtonClass}>
                  Artist{renderSortIndicator('artist')}
                </button>
              </>
            ) : (
              <span>Title / Artist</span>
            )}
          </div>
          <div>
            {onSort ? (
              <button type="button" onClick={() => onSort('album')} className={headerButtonClass}>
                Album{renderSortIndicator('album')}
              </button>
            ) : (
              <span>Album</span>
            )}
          </div>
          <span>FMT</span>
          <span className="flex justify-center" aria-label="Favourite">
            <HeartOutlineIcon size={12} />
          </span>
          <div className="text-right">
            {onSort ? (
              <button type="button" onClick={() => onSort('duration')} className={headerButtonClass}>
                Time{renderSortIndicator('duration')}
              </button>
            ) : (
              <span>Time</span>
            )}
          </div>
          {hasPlaylistControls && <span className="text-center">ORD</span>}
          <span aria-hidden="true" />
        </div>

        {tracks.length === 0 ? (
          <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
            {emptyMessage}
          </p>
        ) : (
          <div
            ref={scrollRef}
            className="overflow-y-auto"
            style={{ height: `${bodyHeight}px` }}
          >
            <div
              className="relative w-full"
              style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const idx = virtualRow.index;
                const track = tracks[idx];
                const isCurrent = track.id === currentTrackId;
                const isFav = favouriteIds.has(track.id);
                const thumb = toAssetUrl(track.artworkThumbPath);
                const badge = detectFormatBadge(track.format ?? track.path);
                const playlistPos = playlistPositions?.[idx] ?? idx;

                return (
                  <div
                    key={`${track.id}-${idx}`}
                    onContextMenu={(e) => openContextMenu(e, track, idx)}
                    className={`group absolute left-0 top-0 grid w-full items-center gap-3 border-b border-[var(--border-subtle)] px-4 hover:bg-[var(--bg-elevated)] ${
                      hasPlaylistControls
                        ? 'grid-cols-[36px_minmax(0,2fr)_minmax(0,1.1fr)_56px_36px_54px_86px_32px]'
                        : 'grid-cols-[36px_minmax(0,2fr)_minmax(0,1.1fr)_56px_36px_54px_32px]'
                    } ${isCurrent ? 'bg-[var(--accent-soft)]' : ''}`}
                    style={{
                      height: `${ROW_HEIGHT}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    {isCurrent && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-0 top-0 w-[2px] bg-[var(--accent-primary)]"
                      />
                    )}

                    <div className="flex justify-center">
                      {isCurrent ? (
                        <span
                          aria-label={status === 'playing' ? 'Currently playing' : 'Paused'}
                          className={`moss-eq-pip ${status === 'playing' ? '' : 'paused'}`}
                        >
                          <span />
                          <span />
                          <span />
                        </span>
                      ) : (
                        <span className="font-mono-tech text-xs text-[var(--text-muted)]">
                          {String(showTrackNumbers ? track.trackNumber ?? idx + 1 : idx + 1).padStart(
                            2,
                            '0',
                          )}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePlayIndex(idx)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                        style={
                          !thumb && track.dominantHex
                            ? { backgroundColor: `${track.dominantHex}22` }
                            : undefined
                        }
                      >
                        {thumb ? (
                          <img src={thumb} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <DiscIcon size={15} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div
                          className={`truncate text-sm ${
                            isCurrent
                              ? 'font-medium text-[var(--accent-primary)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="truncate text-xs text-[var(--text-secondary)]">
                          {track.artistName ?? 'Unknown Artist'}
                        </div>
                      </div>
                    </button>

                    <span className="truncate text-xs text-[var(--text-secondary)]">
                      {track.albumTitle ?? '—'}
                    </span>

                    <span className="w-fit border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-pixel text-[8px] uppercase text-[var(--text-secondary)]">
                      {badge ?? '—'}
                    </span>

                    <button
                      type="button"
                      onClick={() => void toggleFavourite(track.id)}
                      aria-label={
                        isFav
                          ? `Remove ${track.title} from favourites`
                          : `Add ${track.title} to favourites`
                      }
                      aria-pressed={isFav}
                      className={`flex h-7 w-7 items-center justify-center transition-colors hover:bg-[var(--bg-surface)] ${
                        isFav
                          ? 'text-[var(--accent-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isFav ? <HeartFilledIcon size={13} /> : <HeartOutlineIcon size={13} />}
                    </button>

                    <span className="font-mono-tech text-right text-xs text-[var(--text-muted)]">
                      {formatDuration(track.durationMs / 1000)}
                    </span>

                    {hasPlaylistControls && (
                      <div className="flex items-center justify-center gap-1">
                        {onMoveItem && (
                          <>
                            <button
                              type="button"
                              onClick={() => onMoveItem(idx, idx - 1)}
                              disabled={idx === 0}
                              aria-label={`Move ${track.title} up`}
                              className="pixel-btn h-6 w-6 p-0 text-[var(--text-muted)]"
                            >
                              <ArrowUpIcon size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveItem(idx, idx + 1)}
                              disabled={idx === tracks.length - 1}
                              aria-label={`Move ${track.title} down`}
                              className="pixel-btn h-6 w-6 p-0 text-[var(--text-muted)]"
                            >
                              <ArrowDownIcon size={11} />
                            </button>
                          </>
                        )}
                        {onRemovePlaylistItem && (
                          <button
                            type="button"
                            onClick={() => onRemovePlaylistItem(playlistPos)}
                            aria-label={`Remove ${track.title} from playlist`}
                            className="pixel-btn h-6 w-6 p-0 text-[var(--text-muted)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-primary)]"
                          >
                            <CloseIcon size={10} />
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => openContextMenu(e, track, idx)}
                      aria-label={`More actions for ${track.title}`}
                      className="flex h-7 w-7 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                    >
                      <MoreIcon size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <TrackContextMenu
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onPlayNow={(track) => {
          const idx = tracks.findIndex((t) => t.id === track.id);
          if (idx >= 0) handlePlayIndex(idx);
        }}
        onGoToAlbum={onGoToAlbum}
        onGoToArtist={onGoToArtist}
      />
    </>
  );
}
