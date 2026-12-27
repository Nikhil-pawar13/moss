import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  TrackContextMenu,
  type TrackContextMenuTarget,
} from '@/components/common/TrackContextMenu';
import {
  DiscIcon,
  FolderIcon,
  HeartFilledIcon,
  HeartOutlineIcon,
  HomeIcon,
  MoreIcon,
  PlayIcon,
  RefreshIcon,
} from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import {
  getHomeRecommendations,
  getMostPlayed,
  getRecentlyPlayed,
  getTracks,
  isTauriRuntime,
  toAssetUrl,
} from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import type { MostPlayedTrack, PanelId, Track } from '@/types/music';

interface HomeViewProps {
  onClose: () => void;
  onOpenPanel: (panel: PanelId) => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

const BOUNDED_LIST_MAX_HEIGHT = '236px'; // Shows ~4 spacious rows cleanly

export function HomeView({
  onClose,
  onOpenPanel,
  onGoToAlbum,
  onGoToArtist,
}: HomeViewProps) {
  const stats = useLibraryStore((s) => s.stats);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const playContextList = usePlayerStore((s) => s.playContextList);
  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);

  const [recentlyAdded, setRecentlyAdded] = useState<Track[]>([]);
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>([]);
  const [mostPlayed, setMostPlayed] = useState<MostPlayedTrack[]>([]);
  const [menuTarget, setMenuTarget] = useState<TrackContextMenuTarget | null>(null);
  const [menuPool, setMenuPool] = useState<{ tracks: Track[]; context: string }>({
    tracks: [],
    context: 'home',
  });

  const stripRef = useRef<HTMLDivElement>(null);
  const [stripNav, setStripNav] = useState<{ canPrev: boolean; canNext: boolean }>({
    canPrev: false,
    canNext: false,
  });

  const syncStripNav = useCallback(() => {
    const el = stripRef.current;
    if (!el) {
      setStripNav({ canPrev: false, canNext: false });
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setStripNav({
      canPrev: el.scrollLeft > 2,
      canNext: maxScroll - el.scrollLeft > 2,
    });
  }, []);

  useEffect(() => {
    syncStripNav();
    const el = stripRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncStripNav);
    ro.observe(el);
    return () => ro.disconnect();
  }, [recentlyAdded.length, syncStripNav]);

  function stepStrip(direction: -1 | 1) {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * (el.clientWidth + 16),
      behavior: 'smooth',
    });
  }

  const loadRecommendations = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoadingRecs(true);
    try {
      const next = await getHomeRecommendations(10);
      setRecommendations(next);
    } catch {
      setRecommendations([]);
    } finally {
      setLoadingRecs(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    if (!isTauriRuntime()) return;

    void Promise.all([
      getTracks({ sortBy: 'added', sortDir: 'desc', limit: 12 }),
      getRecentlyPlayed(10),
      getMostPlayed(10),
    ])
      .then(([added, recent, most]) => {
        setRecentlyAdded(added);
        setRecentlyPlayed(recent);
        setMostPlayed(most);
      })
      .catch(() => {
        setRecentlyAdded([]);
        setRecentlyPlayed([]);
        setMostPlayed([]);
      });

    void loadRecommendations();
  }, [refreshAll, loadRecommendations]);

  function openMenu(event: MouseEvent, track: Track, pool: Track[], context: string) {
    event.preventDefault();
    event.stopPropagation();
    setMenuPool({ tracks: pool, context });
    setMenuTarget({ track, x: event.clientX, y: event.clientY });
  }

  function renderTrackCard(track: Track, idx: number, pool: Track[], context: string) {
    const isCurrent = track.id === currentTrackId;
    const thumb = toAssetUrl(track.artworkThumbPath);

    return (
      <div
        key={`${context}-${track.id}`}
        data-testid="home-recent-track-card"
        onContextMenu={(e) => openMenu(e, track, pool, context)}
        className={`pixel-frame pixel-reticle recent-strip-card group relative bg-[var(--bg-base)] p-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] ${
          isCurrent ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]' : ''
        }`}
      >
        <button
          type="button"
          onClick={() =>
            void playContextList(
              pool.map((t) => t.id),
              idx,
              context,
            )
          }
          className="flex w-full flex-col items-stretch gap-2.5 text-left"
        >
          <div className="flex aspect-square w-full items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[#111114] text-[var(--text-muted)]">
            {thumb ? (
              <img
                src={thumb}
                alt={track.title}
                className="block h-full w-full object-cover"
                style={{ imageRendering: 'auto' }}
              />
            ) : (
              <DiscIcon size={28} />
            )}
          </div>
          <div className="min-w-0 px-0.5 pb-0.5">
            <div
              title={track.title}
              className={`truncate text-xs font-medium ${
                isCurrent ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {track.title}
            </div>
            <div
              title={track.artistName ?? 'Unknown Artist'}
              className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]"
            >
              {track.artistName ?? 'Unknown Artist'}
            </div>
          </div>
        </button>

        {/* Discreet corner options button */}
        <button
          type="button"
          onClick={(e) => openMenu(e, track, pool, context)}
          aria-label={`More actions for ${track.title}`}
          title="More options"
          className="pixel-btn absolute right-3.5 top-3.5 h-6 w-6 bg-[#0A0A0C]/90 p-0 text-[var(--text-secondary)] opacity-0 transition-opacity hover:text-[var(--text-primary)] focus-visible:opacity-100 group-hover:opacity-100"
        >
          <MoreIcon size={12} />
        </button>
      </div>
    );
  }

  function renderTrackRow(
    track: Track,
    idx: number,
    pool: Track[],
    context: string,
    trailingBadge?: string,
  ) {
    const isCurrent = track.id === currentTrackId;
    const isFav = favouriteIds.has(track.id);
    const thumb = toAssetUrl(track.artworkThumbPath);
    const fmt = detectFormatBadge(track.format ?? track.path);

    return (
      <div
        key={`${context}-${track.id}`}
        onContextMenu={(e) => openMenu(e, track, pool, context)}
        className={`flex items-center gap-3.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--bg-elevated)] ${
          isCurrent ? 'bg-[var(--accent-soft)]' : ''
        }`}
      >
        <button
          type="button"
          onClick={() =>
            void playContextList(
              pool.map((t) => t.id),
              idx,
              context,
            )
          }
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
            {thumb ? (
              <img
                src={thumb}
                alt=""
                className="h-full w-full object-cover"
                style={{ imageRendering: 'auto' }}
              />
            ) : (
              <DiscIcon size={15} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div
              title={track.title}
              className={`truncate text-sm ${
                isCurrent ? 'font-medium text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {track.title}
            </div>
            <div className="truncate text-[11px] text-[var(--text-muted)]">
              {track.artistName ?? 'Unknown Artist'}
            </div>
          </div>
        </button>

        {fmt && (
          <span className="hidden shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-pixel text-[8px] uppercase text-[var(--text-secondary)] sm:inline-block">
            {fmt}
          </span>
        )}

        {trailingBadge && (
          <span className="shrink-0 border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
            {trailingBadge}
          </span>
        )}

        <button
          type="button"
          onClick={() => void toggleFavourite(track.id)}
          aria-label={
            isFav ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`
          }
          aria-pressed={isFav}
          className={`flex h-7 w-7 shrink-0 items-center justify-center hover:bg-[var(--bg-surface)] ${
            isFav
              ? 'text-[var(--accent-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isFav ? <HeartFilledIcon size={13} /> : <HeartOutlineIcon size={13} />}
        </button>

        <span className="w-10 shrink-0 text-right font-mono-tech text-[11px] text-[var(--text-muted)]">
          {formatDuration(track.durationMs / 1000)}
        </span>

        <button
          type="button"
          onClick={(e) => openMenu(e, track, pool, context)}
          aria-label={`More actions for ${track.title}`}
          className="flex h-7 w-7 shrink-0 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          <MoreIcon size={13} />
        </button>
      </div>
    );
  }

  const isEmpty = stats.trackCount === 0;

  return (
    <CartridgePanel
      title="HOME"
      subtitle={`${stats.trackCount} tracks · ${stats.albumCount} albums`}
      Icon={HomeIcon}
      onClose={onClose}
    >
      <div
        className="mx-auto flex max-w-6xl flex-col"
        style={{ gap: '28px', paddingBottom: '28px' }}
      >
        {isEmpty ? (
          <div className="flex flex-col items-center gap-3 border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-base)] p-12 text-center">
            <DiscIcon size={36} className="text-[var(--accent-primary)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Your library is empty
            </h2>
            <p className="max-w-md font-mono-tech text-xs text-[var(--text-secondary)]">
              Add a local music folder (MP3, WAV, FLAC) to index tracks, extract artwork, and enable
              FTS5 search.
            </p>
            <button
              type="button"
              onClick={() => onOpenPanel('settings')}
              className="pixel-btn pixel-btn-accent mt-1 px-4 py-2 font-mono-tech text-xs uppercase"
            >
              <FolderIcon size={13} />
              <span>Add Music Folder</span>
            </button>
          </div>
        ) : (
          <>
            {/* 1. Recently Added Tracks — exact-fit horizontal square cards */}
            <section className="recent-strip-container flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  RECENTLY ADDED // TRACKS
                </div>
                {recentlyAdded.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="recent-strip-prev"
                      aria-label="Scroll recently added left"
                      disabled={!stripNav.canPrev}
                      onClick={() => stepStrip(-1)}
                      className="pixel-btn h-7 w-7 p-0 font-mono-tech text-sm leading-none"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      data-testid="recent-strip-next"
                      aria-label="Scroll recently added right"
                      disabled={!stripNav.canNext}
                      onClick={() => stepStrip(1)}
                      className="pixel-btn h-7 w-7 p-0 font-mono-tech text-sm leading-none"
                    >
                      ›
                    </button>
                  </div>
                )}
              </div>
              {recentlyAdded.length === 0 ? (
                <div className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-6 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                  Newly scanned tracks appear here.
                </div>
              ) : (
                <div
                  ref={stripRef}
                  onScroll={syncStripNav}
                  data-testid="home-recently-added-strip"
                  className="recent-strip-row home-scroll pb-2.5 pt-0.5"
                >
                  {recentlyAdded.map((track, idx) =>
                    renderTrackCard(track, idx, recentlyAdded, 'home:added'),
                  )}
                </div>
              )}
            </section>

            <div className="pixel-rule-h" />

            {/* 2. Local Offline Recommendations — bounded scrollable list */}
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
                  RECOMMENDED // REDISCOVER
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={recommendations.length === 0}
                    onClick={() =>
                      void playContextList(
                        recommendations.map((t) => t.id),
                        0,
                        'home:recommended',
                      )
                    }
                    className="pixel-btn pixel-btn-accent h-7 px-3 font-mono-tech text-[10px] uppercase"
                  >
                    <PlayIcon size={11} />
                    <span>Play Mix</span>
                  </button>
                  <button
                    type="button"
                    disabled={loadingRecs}
                    onClick={() => void loadRecommendations()}
                    className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase"
                  >
                    <RefreshIcon size={11} />
                    <span>{loadingRecs ? 'Rolling…' : 'Refresh'}</span>
                  </button>
                </div>
              </div>
              {recommendations.length === 0 ? (
                <div className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-6 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                  Add tracks or play music to build local rediscovery mixes.
                </div>
              ) : (
                <div
                  data-testid="home-recommended-list"
                  className="pixel-frame home-scroll divide-y divide-[var(--border-subtle)] overflow-y-auto bg-[var(--bg-base)]"
                  style={{ maxHeight: BOUNDED_LIST_MAX_HEIGHT, overscrollBehavior: 'auto' }}
                >
                  {recommendations.map((track, idx) =>
                    renderTrackRow(track, idx, recommendations, 'home:recommended'),
                  )}
                </div>
              )}
            </section>

            <div className="pixel-rule-h" />

            {/* 3. Recently Played & Most Played — side-by-side bounded scrollable lists */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="flex min-w-0 flex-col gap-3">
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  RECENTLY PLAYED
                </div>
                {recentlyPlayed.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-6 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                    Listen for 30s (or half a short track) to populate.
                  </div>
                ) : (
                  <div
                    data-testid="home-recent-played-list"
                    className="pixel-frame home-scroll divide-y divide-[var(--border-subtle)] overflow-y-auto bg-[var(--bg-base)]"
                    style={{ maxHeight: BOUNDED_LIST_MAX_HEIGHT, overscrollBehavior: 'auto' }}
                  >
                    {recentlyPlayed.map((track, idx) =>
                      renderTrackRow(track, idx, recentlyPlayed, 'home:recent'),
                    )}
                  </div>
                )}
              </section>

              <section className="flex min-w-0 flex-col gap-3">
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  MOST PLAYED
                </div>
                {mostPlayed.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-6 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                    Play counts will aggregate here as you listen.
                  </div>
                ) : (
                  <div
                    data-testid="home-most-played-list"
                    className="pixel-frame home-scroll divide-y divide-[var(--border-subtle)] overflow-y-auto bg-[var(--bg-base)]"
                    style={{ maxHeight: BOUNDED_LIST_MAX_HEIGHT, overscrollBehavior: 'auto' }}
                  >
                    {mostPlayed.map((entry, idx) =>
                      renderTrackRow(
                        entry.track,
                        idx,
                        mostPlayed.map((m) => m.track),
                        'home:most',
                        `${entry.playCount}×`,
                      ),
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Ending visual anchor rule */}
            <div data-testid="home-end-rule" className="pixel-rule-h" />
          </>
        )}
      </div>

      <TrackContextMenu
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onPlayNow={(track) => {
          const idx = menuPool.tracks.findIndex((t) => t.id === track.id);
          if (idx >= 0) {
            void playContextList(
              menuPool.tracks.map((t) => t.id),
              idx,
              menuPool.context,
            );
          }
        }}
        onGoToAlbum={onGoToAlbum}
        onGoToArtist={onGoToArtist}
      />
    </CartridgePanel>
  );
}
