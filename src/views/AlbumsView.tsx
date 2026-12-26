import { useEffect, useState } from 'react';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import type { AlbumSummary, Track } from '@/types/music';

interface AlbumsViewProps {
  initialAlbumId?: number | null;
  onClearInitialAlbum?: () => void;
  onGoToArtist?: (artistId: number) => void;
}

export function AlbumsView({
  initialAlbumId = null,
  onClearInitialAlbum,
  onGoToArtist,
}: AlbumsViewProps) {
  const albums = useLibraryStore((s) => s.albums);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const loadAlbums = useLibraryStore((s) => s.loadAlbums);
  const fetchAlbumTracks = useLibraryStore((s) => s.fetchAlbumTracks);

  const [selectedAlbum, setSelectedAlbum] = useState<AlbumSummary | null>(null);
  const [albumTracks, setAlbumTracks] = useState<Track[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  useEffect(() => {
    void loadAlbums();
  }, [loadAlbums]);

  useEffect(() => {
    if (initialAlbumId === null) return;
    const match = albums.find((a) => a.id === initialAlbumId);
    if (match) {
      setSelectedAlbum(match);
      setLoadingTracks(true);
      void fetchAlbumTracks(match.id)
        .then(setAlbumTracks)
        .finally(() => setLoadingTracks(false));
      onClearInitialAlbum?.();
    }
  }, [initialAlbumId, albums, fetchAlbumTracks, onClearInitialAlbum]);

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
            className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-[var(--font-mono)] text-xs text-[var(--text-muted)]"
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

        {loadingTracks ? (
          <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tracks…</p>
        ) : (
          <VirtualizedTrackTable
            tracks={albumTracks}
            sourceContext={`album:${selectedAlbum.id}`}
            showTrackNumbers
            onGoToArtist={onGoToArtist}
            maxHeightClass="h-[calc(100vh-370px)] min-h-[240px]"
          />
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <div className="mb-1 font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
          COLLECTION // DISCS
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Albums</h1>
        <p className="mt-1 font-mono-tech text-xs text-[var(--text-secondary)]">
          {albums.length} album{albums.length === 1 ? '' : 's'} indexed
        </p>
      </header>

      {isLoading && albums.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading albums…</p>
      ) : albums.length === 0 ? (
        <div className="rounded-none border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-muted)]">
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
                className="pixel-reticle flex flex-col gap-2.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
              >
                <div
                  className="flex aspect-square w-full items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-pixel text-[9px] text-[var(--text-muted)]"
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
