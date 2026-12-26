import { useEffect, useState } from 'react';
import { AlbumsIcon, BackIcon, DiscIcon } from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import type { AlbumSummary, Track } from '@/types/music';

interface AlbumsViewProps {
  onClose: () => void;
  initialAlbumId?: number | null;
  onClearInitialAlbum?: () => void;
  onGoToArtist?: (artistId: number) => void;
}

export function AlbumsView({
  onClose,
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

  const maxBodyHeight = Math.max(260, window.innerHeight - 360);

  return (
    <CartridgePanel
      title={selectedAlbum ? selectedAlbum.title : 'ALBUMS'}
      subtitle={
        selectedAlbum
          ? `${selectedAlbum.artistName ?? 'Unknown Artist'} · ${selectedAlbum.trackCount} tracks`
          : `${albums.length} album${albums.length === 1 ? '' : 's'}`
      }
      Icon={AlbumsIcon}
      onClose={onClose}
      headerActions={
        selectedAlbum ? (
          <button
            type="button"
            onClick={() => {
              setSelectedAlbum(null);
              setAlbumTracks([]);
            }}
            className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase"
          >
            <BackIcon size={12} />
            <span>All Albums</span>
          </button>
        ) : undefined
      }
    >
      {selectedAlbum ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-end gap-4 border-b-2 border-[var(--border-subtle)] pb-4">
            <div className="pixel-frame pixel-reticle flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden bg-[var(--bg-base)] text-[var(--text-muted)]">
              {toAssetUrl(selectedAlbum.artworkLargePath ?? selectedAlbum.artworkThumbPath) ? (
                <img
                  src={toAssetUrl(selectedAlbum.artworkLargePath ?? selectedAlbum.artworkThumbPath) ?? undefined}
                  alt={selectedAlbum.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <DiscIcon size={36} />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
                ALBUM
              </div>
              <h2 className="mt-1 truncate text-2xl font-bold text-[var(--text-primary)]">
                {selectedAlbum.title}
              </h2>
              <p className="mt-1 font-mono-tech text-xs text-[var(--text-secondary)]">
                {selectedAlbum.artistName ?? 'Unknown Artist'}
                {selectedAlbum.year ? ` · ${selectedAlbum.year}` : ''} · {selectedAlbum.trackCount}{' '}
                track{selectedAlbum.trackCount === 1 ? '' : 's'} ·{' '}
                {formatDuration(selectedAlbum.totalDurationMs / 1000)}
              </p>
            </div>
          </div>

          {loadingTracks ? (
            <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
              Loading tracks…
            </p>
          ) : (
            <VirtualizedTrackTable
              tracks={albumTracks}
              sourceContext={`album:${selectedAlbum.id}`}
              showTrackNumbers
              onGoToArtist={onGoToArtist}
              maxBodyHeight={maxBodyHeight}
            />
          )}
        </div>
      ) : isLoading && albums.length === 0 ? (
        <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
          Loading albums…
        </p>
      ) : albums.length === 0 ? (
        <div className="border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-base)] p-10 text-center font-mono-tech text-xs text-[var(--text-muted)]">
          No albums indexed yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {albums.map((album) => {
            const thumb = toAssetUrl(album.artworkThumbPath);
            return (
              <button
                key={album.id}
                type="button"
                onClick={() => void handleSelectAlbum(album)}
                className="pixel-btn pixel-reticle flex-col items-stretch gap-2 p-2 text-left"
              >
                <div className="flex aspect-square w-full items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-muted)]">
                  {thumb ? (
                    <img src={thumb} alt={album.title} className="h-full w-full object-cover" />
                  ) : (
                    <DiscIcon size={28} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {album.title}
                  </div>
                  <div className="truncate text-[11px] text-[var(--text-muted)]">
                    {album.artistName ?? 'Unknown Artist'}
                    {album.year ? ` · ${album.year}` : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </CartridgePanel>
  );
}
