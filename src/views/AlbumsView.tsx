import { useEffect, useState } from 'react';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useQueueStore } from '@/stores/queueStore';
import type { AlbumSummary, Track } from '@/types/music';

export function AlbumsView() {
  const albums = useLibraryStore((s) => s.albums);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const loadAlbums = useLibraryStore((s) => s.loadAlbums);
  const fetchAlbumTracks = useLibraryStore((s) => s.fetchAlbumTracks);
  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const playContextList = usePlayerStore((s) => s.playContextList);
  const enqueueNext = useQueueStore((s) => s.enqueueNext);
  const enqueueEnd = useQueueStore((s) => s.enqueueEnd);

  const [selectedAlbum, setSelectedAlbum] = useState<AlbumSummary | null>(null);
  const [albumTracks, setAlbumTracks] = useState<Track[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  useEffect(() => {
    void loadAlbums();
  }, [loadAlbums]);

  async function handleSelectAlbum(album: AlbumSummary) {
    setSelectedAlbum(album);
    setLoadingTracks(true);
    try {
      const tracks = await fetchAlbumTracks(album.id);
      setAlbumTracks(tracks);
    } finally {
      setLoadingTracks(false);
    }
  }

  if (selectedAlbum) {
    const heroArt = toAssetUrl(selectedAlbum.artworkLargePath ?? selectedAlbum.artworkThumbPath);
    return (
      <section className="mx-auto flex max-w-5xl flex-col gap-6">
        <button
          type="button"
          onClick={() => {
            setSelectedAlbum(null);
            setAlbumTracks([]);
          }}
          className="w-fit rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          ← Back to Albums
        </button>

        <header className="flex items-end gap-5 border-b border-[var(--border-subtle)] pb-6">
          <div
            className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-[var(--font-mono)] text-xs text-[var(--text-muted)]"
            style={
              !heroArt && selectedAlbum.dominantHex
                ? { backgroundColor: `${selectedAlbum.dominantHex}26` }
                : undefined
            }
          >
            {heroArt ? (
              <img
                src={heroArt}
                alt={selectedAlbum.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <span>NO ART</span>
            )}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold text-[var(--text-primary)]">
              {selectedAlbum.title}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {selectedAlbum.artistName ?? 'Unknown Artist'}
              {selectedAlbum.year ? ` · ${selectedAlbum.year}` : ''} · {selectedAlbum.trackCount}{' '}
              track{selectedAlbum.trackCount === 1 ? '' : 's'} ·{' '}
              {formatDuration(selectedAlbum.totalDurationMs / 1000)}
            </p>
          </div>
        </header>

        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {loadingTracks ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tracks…</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {albumTracks.map((track, idx) => {
                const badge = detectFormatBadge(track.format ?? track.path);
                const isCurrent = track.id === currentTrackId;
                const contextIds = albumTracks.map((t) => t.id);
                return (
                  <li
                    key={track.id}
                    className={`group grid grid-cols-[40px_minmax(0,1fr)_64px_92px_56px] items-center gap-3 px-4 py-2.5 hover:bg-[var(--bg-elevated)] ${
                      isCurrent ? 'bg-[var(--accent-soft)]' : ''
                    }`}
                  >
                    <span className="tabular-nums font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                      {track.trackNumber ?? '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void playContextList(contextIds, idx, `album:${selectedAlbum.id}`)}
                      className="min-w-0 text-left"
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
                      </div>
                    </button>
                    <span className="w-fit rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]">
                      {badge ?? '—'}
                    </span>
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
                    <span className="tabular-nums text-right font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                      {formatDuration(track.durationMs / 1000)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Albums</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {albums.length} album{albums.length === 1 ? '' : 's'} indexed.
        </p>
      </header>

      {isLoading && albums.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading albums…</p>
      ) : albums.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-muted)]">
          No albums indexed yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {albums.map((album) => {
            const thumb = toAssetUrl(album.artworkThumbPath);
            return (
              <button
                key={album.id}
                type="button"
                onClick={() => void handleSelectAlbum(album)}
                className="flex flex-col gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:bg-[var(--bg-elevated)]"
              >
                <div
                  className="flex aspect-square w-full items-center justify-center overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]"
                  style={
                    !thumb && album.dominantHex
                      ? { backgroundColor: `${album.dominantHex}26` }
                      : undefined
                  }
                >
                  {thumb ? (
                    <img src={thumb} alt={album.title} className="h-full w-full object-cover" />
                  ) : (
                    <span>NO ART</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {album.title}
                  </div>
                  <div className="truncate text-xs text-[var(--text-muted)]">
                    {album.artistName ?? 'Unknown Artist'}
                    {album.year ? ` · ${album.year}` : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
