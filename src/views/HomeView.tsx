import { useEffect, useState } from 'react';
import {
  TrackContextMenu,
  type TrackContextMenuTarget,
} from '@/components/common/TrackContextMenu';
import { DiscIcon, FolderIcon, HomeIcon } from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { formatDuration } from '@/lib/format';
import { getMostPlayed, getRecentlyPlayed, isTauriRuntime, toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import type { MostPlayedTrack, PanelId, Track } from '@/types/music';

interface HomeViewProps {
  onClose: () => void;
  onOpenPanel: (panel: PanelId) => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function HomeView({
  onClose,
  onOpenPanel,
  onGoToAlbum,
  onGoToArtist,
}: HomeViewProps) {
  const stats = useLibraryStore((s) => s.stats);
  const albums = useLibraryStore((s) => s.albums);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const playContextList = usePlayerStore((s) => s.playContextList);

  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>([]);
  const [mostPlayed, setMostPlayed] = useState<MostPlayedTrack[]>([]);
  const [menuTarget, setMenuTarget] = useState<TrackContextMenuTarget | null>(null);

  useEffect(() => {
    void refreshAll();
    if (!isTauriRuntime()) return;
    void Promise.all([getRecentlyPlayed(8), getMostPlayed(8)])
      .then(([recent, most]) => {
        setRecentlyPlayed(recent);
        setMostPlayed(most);
      })
      .catch(() => {
        setRecentlyPlayed([]);
        setMostPlayed([]);
      });
  }, [refreshAll]);

  const recentAlbums = albums.slice(0, 8);
  const isEmpty = stats.trackCount === 0;

  return (
    <CartridgePanel
      title="HOME"
      subtitle={`${stats.trackCount} tracks · ${stats.albumCount} albums`}
      Icon={HomeIcon}
      onClose={onClose}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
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
            {recentAlbums.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  RECENTLY ADDED // ALBUMS
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                  {recentAlbums.map((album) => {
                    const thumb = toAssetUrl(album.artworkThumbPath);
                    return (
                      <button
                        key={album.id}
                        type="button"
                        onClick={() =>
                          onGoToAlbum ? onGoToAlbum(album.id) : onOpenPanel('albums')
                        }
                        className="pixel-btn pixel-reticle flex-col items-stretch gap-2 p-2 text-left"
                      >
                        <div className="flex aspect-square w-full items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-muted)]">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={album.title}
                              className="h-full w-full object-cover"
                              style={{ imageRendering: 'auto' }}
                            />
                          ) : (
                            <DiscIcon size={20} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {album.title}
                          </div>
                          <div className="truncate text-[10px] text-[var(--text-muted)]">
                            {album.artistName ?? 'Unknown Artist'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {recentAlbums.length > 0 && <div className="pixel-rule-h" />}

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  RECENTLY PLAYED
                </div>
                {recentlyPlayed.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-6 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                    Listen for 30s (or half a short track) to populate.
                  </div>
                ) : (
                  <div className="pixel-frame divide-y divide-[var(--border-subtle)] bg-[var(--bg-base)]">
                    {recentlyPlayed.map((track, idx) => {
                      const isCurrent = track.id === currentTrackId;
                      return (
                        <div
                          key={track.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setMenuTarget({ track, x: e.clientX, y: e.clientY });
                          }}
                          className={`flex items-center justify-between gap-3 px-3 py-2 hover:bg-[var(--bg-elevated)] ${
                            isCurrent ? 'bg-[var(--accent-soft)]' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              void playContextList(
                                recentlyPlayed.map((t) => t.id),
                                idx,
                                'home:recent',
                              )
                            }
                            className="min-w-0 flex-1 text-left"
                          >
                            <div
                              className={`truncate text-sm ${
                                isCurrent
                                  ? 'font-medium text-[var(--accent-primary)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {track.artistName ?? 'Unknown Artist'}
                            </div>
                          </button>
                          <span className="font-mono-tech text-xs text-[var(--text-muted)]">
                            {formatDuration(track.durationMs / 1000)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">
                  MOST PLAYED
                </div>
                {mostPlayed.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-6 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                    Play counts will aggregate here as you listen.
                  </div>
                ) : (
                  <div className="pixel-frame divide-y divide-[var(--border-subtle)] bg-[var(--bg-base)]">
                    {mostPlayed.map((entry, idx) => {
                      const track = entry.track;
                      const isCurrent = track.id === currentTrackId;
                      return (
                        <div
                          key={track.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setMenuTarget({ track, x: e.clientX, y: e.clientY });
                          }}
                          className={`flex items-center justify-between gap-3 px-3 py-2 hover:bg-[var(--bg-elevated)] ${
                            isCurrent ? 'bg-[var(--accent-soft)]' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              void playContextList(
                                mostPlayed.map((m) => m.track.id),
                                idx,
                                'home:most',
                              )
                            }
                            className="min-w-0 flex-1 text-left"
                          >
                            <div
                              className={`truncate text-sm ${
                                isCurrent
                                  ? 'font-medium text-[var(--accent-primary)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {track.artistName ?? 'Unknown Artist'}
                            </div>
                          </button>
                          <span className="border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                            {entry.playCount}×
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <TrackContextMenu
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onPlayNow={(track) => {
          const pool = recentlyPlayed.some((t) => t.id === track.id)
            ? recentlyPlayed
            : mostPlayed.map((m) => m.track);
          const idx = pool.findIndex((t) => t.id === track.id);
          if (idx >= 0) {
            void playContextList(
              pool.map((t) => t.id),
              idx,
              'home',
            );
          }
        }}
        onGoToAlbum={onGoToAlbum}
        onGoToArtist={onGoToArtist}
      />
    </CartridgePanel>
  );
}
