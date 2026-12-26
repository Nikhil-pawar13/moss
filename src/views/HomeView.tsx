import { useEffect } from 'react';
import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useQueueStore } from '@/stores/queueStore';
import type { NavRoute } from '@/types/music';

interface HomeViewProps {
  onNavigate: (route: NavRoute) => void;
}

export function HomeView({ onNavigate }: HomeViewProps) {
  const stats = useLibraryStore((s) => s.stats);
  const albums = useLibraryStore((s) => s.albums);
  const tracks = useLibraryStore((s) => s.tracks);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const playContextList = usePlayerStore((s) => s.playContextList);
  const enqueueNext = useQueueStore((s) => s.enqueueNext);
  const enqueueEnd = useQueueStore((s) => s.enqueueEnd);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const recentAlbums = albums.slice(0, 6);
  const recentTracks = [...tracks].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
  const isEmpty = stats.trackCount === 0;

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-1.5 border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Home</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Local-first music library overview — MP3, WAV, and FLAC.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
        >
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Tracks
          </div>
          <div className="tabular-nums mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {stats.trackCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('albums')}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
        >
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Albums
          </div>
          <div className="tabular-nums mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {stats.albumCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('artists')}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
        >
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Artists
          </div>
          <div className="tabular-nums mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {stats.artistCount}
          </div>
        </button>
      </div>

      {isEmpty ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-12 text-center">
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
            className="mt-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-secondary)]"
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
                      onClick={() => onNavigate('albums')}
                      className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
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

          {recentTracks.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Recently Added Tracks
              </h2>
              <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {recentTracks.map((track, idx) => {
                  const isCurrent = track.id === currentTrackId;
                  const contextIds = recentTracks.map((t) => t.id);
                  return (
                    <div
                      key={track.id}
                      className={`group flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] px-4 py-2.5 last:border-b-0 hover:bg-[var(--bg-elevated)] ${
                        isCurrent ? 'bg-[var(--accent-soft)]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void playContextList(contextIds, idx, 'home:recent')}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`truncate text-sm ${
                            isCurrent ? 'font-medium text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="truncate text-xs text-[var(--text-muted)]">
                          {track.artistName ?? 'Unknown Artist'}
                          {track.albumTitle ? ` · ${track.albumTitle}` : ''}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => void enqueueNext(track.id)}
                          className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                        >
                          Next
                        </button>
                        <button
                          type="button"
                          onClick={() => void enqueueEnd(track.id)}
                          className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                        >
                          +Q
                        </button>
                      </div>
                      <span className="tabular-nums font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                        {formatDuration(track.durationMs / 1000)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
