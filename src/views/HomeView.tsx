import { useEffect, useState } from 'react';
import {
  TrackContextMenu,
  type TrackContextMenuTarget,
} from '@/components/common/TrackContextMenu';
import { formatDuration } from '@/lib/format';
import { getMostPlayed, getRecentlyPlayed, isTauriRuntime, toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import type { MostPlayedTrack, NavRoute, Track } from '@/types/music';

interface HomeViewProps {
  onNavigate: (route: NavRoute) => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function HomeView({ onNavigate, onGoToAlbum, onGoToArtist }: HomeViewProps) {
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

  const recentAlbums = albums.slice(0, 6);
  const isEmpty = stats.trackCount === 0;

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-1.5 border-b border-[var(--border-subtle)] pb-5">
        <div className="font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
          MOSS // OVERVIEW
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Home</h1>
        <p className="font-mono-tech text-xs text-[var(--text-secondary)]">
          Local-first music library · MP3 · WAV · FLAC
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="pixel-reticle border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
        >
          <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">TRACKS</div>
          <div className="font-mono-tech mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {stats.trackCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('albums')}
          className="pixel-reticle border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
        >
          <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">ALBUMS</div>
          <div className="font-mono-tech mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {stats.albumCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('artists')}
          className="pixel-reticle border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
        >
          <div className="font-pixel text-[9px] uppercase text-[var(--text-muted)]">ARTISTS</div>
          <div className="font-mono-tech mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {stats.artistCount}
          </div>
        </button>
      </div>

      {isEmpty ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-none border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-12 text-center">
          <h2 className="text-base font-medium text-[var(--text-primary)]">
            Your library is empty
          </h2>
          <p className="max-w-md text-sm text-[var(--text-muted)]">
            Add a local music folder containing MP3, WAV, or FLAC files to extract metadata, cache
            artwork, and enable FTS5 search.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="mt-2 rounded-none bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-secondary)]"
          >
            Add Music Folder in Settings
          </button>
        </div>
      ) : (
        <>
          {recentAlbums.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Recently Added Albums
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                {recentAlbums.map((album) => {
                  const thumb = toAssetUrl(album.artworkThumbPath);
                  return (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() => (onGoToAlbum ? onGoToAlbum(album.id) : onNavigate('albums'))}
                      className="flex flex-col gap-2 rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      <div
                        className="flex aspect-square w-full items-center justify-center overflow-hidden rounded bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]"
                        style={
                          !thumb && album.dominantHex
                            ? { backgroundColor: `${album.dominantHex}22` }
                            : undefined
                        }
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={album.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>NO ART</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {album.title}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-muted)]">
                          {album.artistName ?? 'Unknown Artist'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-3">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Recently Played
              </h2>
              {recentlyPlayed.length === 0 ? (
                <div className="rounded-none border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
                  Tracks appear here once you listen for 30s (or half a short track).
                </div>
              ) : (
                <div className="overflow-hidden rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {recentlyPlayed.map((track, idx) => {
                    const isCurrent = track.id === currentTrackId;
                    const ids = recentlyPlayed.map((t) => t.id);
                    return (
                      <div
                        key={track.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setMenuTarget({ track, x: e.clientX, y: e.clientY });
                        }}
                        className={`flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-2.5 last:border-b-0 hover:bg-[var(--bg-elevated)] ${
                          isCurrent ? 'bg-[var(--accent-soft)]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void playContextList(ids, idx, 'home:recent-played')}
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
                          <div className="truncate text-xs text-[var(--text-muted)]">
                            {track.artistName ?? 'Unknown Artist'}
                          </div>
                        </button>
                        <span className="tabular-nums font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                          {formatDuration(track.durationMs / 1000)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Most Played
              </h2>
              {mostPlayed.length === 0 ? (
                <div className="rounded-none border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
                  Play counts will aggregate here as you listen.
                </div>
              ) : (
                <div className="overflow-hidden rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {mostPlayed.map((entry, idx) => {
                    const track = entry.track;
                    const isCurrent = track.id === currentTrackId;
                    const ids = mostPlayed.map((m) => m.track.id);
                    return (
                      <div
                        key={track.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setMenuTarget({ track, x: e.clientX, y: e.clientY });
                        }}
                        className={`flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-2.5 last:border-b-0 hover:bg-[var(--bg-elevated)] ${
                          isCurrent ? 'bg-[var(--accent-soft)]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void playContextList(ids, idx, 'home:most-played')}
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
                          <div className="truncate text-xs text-[var(--text-muted)]">
                            {track.artistName ?? 'Unknown Artist'}
                          </div>
                        </button>
                        <span className="tabular-nums rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]">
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

      <TrackContextMenu
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onPlayNow={(track) => {
          const all = recentlyPlayed.some((t) => t.id === track.id)
            ? recentlyPlayed
            : mostPlayed.map((m) => m.track);
          const idx = all.findIndex((t) => t.id === track.id);
          if (idx >= 0) {
            void playContextList(
              all.map((t) => t.id),
              idx,
              'home',
            );
          }
        }}
        onGoToAlbum={onGoToAlbum}
        onGoToArtist={onGoToArtist}
      />
    </section>
  );
}
