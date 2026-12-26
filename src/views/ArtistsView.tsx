import { useEffect, useState } from 'react';
import { ArtistsIcon, BackIcon } from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import type { ArtistSummary, Track } from '@/types/music';

interface ArtistsViewProps {
  onClose: () => void;
  initialArtistId?: number | null;
  onClearInitialArtist?: () => void;
  onGoToAlbum?: (albumId: number) => void;
}

export function ArtistsView({
  onClose,
  initialArtistId = null,
  onClearInitialArtist,
  onGoToAlbum,
}: ArtistsViewProps) {
  const artists = useLibraryStore((s) => s.artists);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const loadArtists = useLibraryStore((s) => s.loadArtists);
  const fetchArtistTracks = useLibraryStore((s) => s.fetchArtistTracks);

  const [selectedArtist, setSelectedArtist] = useState<ArtistSummary | null>(null);
  const [artistTracks, setArtistTracks] = useState<Track[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  useEffect(() => {
    void loadArtists();
  }, [loadArtists]);

  useEffect(() => {
    if (initialArtistId === null) return;
    const match = artists.find((a) => a.id === initialArtistId);
    if (match) {
      setSelectedArtist(match);
      setLoadingTracks(true);
      void fetchArtistTracks(match.id)
        .then(setArtistTracks)
        .finally(() => setLoadingTracks(false));
      onClearInitialArtist?.();
    }
  }, [initialArtistId, artists, fetchArtistTracks, onClearInitialArtist]);

  async function handleSelectArtist(artist: ArtistSummary) {
    setSelectedArtist(artist);
    setLoadingTracks(true);
    try {
      const tracks = await fetchArtistTracks(artist.id);
      setArtistTracks(tracks);
    } finally {
      setLoadingTracks(false);
    }
  }

  const maxBodyHeight = Math.max(300, window.innerHeight - 280);

  return (
    <CartridgePanel
      title={selectedArtist ? selectedArtist.name : 'ARTISTS'}
      subtitle={
        selectedArtist
          ? `${selectedArtist.albumCount} albums · ${selectedArtist.trackCount} tracks`
          : `${artists.length} artist${artists.length === 1 ? '' : 's'}`
      }
      Icon={ArtistsIcon}
      onClose={onClose}
      headerActions={
        selectedArtist ? (
          <button
            type="button"
            onClick={() => {
              setSelectedArtist(null);
              setArtistTracks([]);
            }}
            className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase"
          >
            <BackIcon size={12} />
            <span>All Artists</span>
          </button>
        ) : undefined
      }
    >
      {selectedArtist ? (
        loadingTracks ? (
          <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
            Loading tracks…
          </p>
        ) : (
          <VirtualizedTrackTable
            tracks={artistTracks}
            sourceContext={`artist:${selectedArtist.id}`}
            onGoToAlbum={onGoToAlbum}
            maxBodyHeight={maxBodyHeight}
          />
        )
      ) : isLoading && artists.length === 0 ? (
        <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
          Loading artists…
        </p>
      ) : artists.length === 0 ? (
        <div className="border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-base)] p-10 text-center font-mono-tech text-xs text-[var(--text-muted)]">
          No artists indexed yet.
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {artists.map((artist) => {
            const thumb = toAssetUrl(artist.artworkThumbPath);
            return (
              <li key={artist.id}>
                <button
                  type="button"
                  onClick={() => void handleSelectArtist(artist)}
                  className="pixel-btn w-full justify-start gap-3 p-3 text-left"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-base)] font-pixel text-xs text-[var(--text-muted)]">
                    {thumb ? (
                      <img src={thumb} alt={artist.name} className="h-full w-full object-cover" />
                    ) : (
                      <span>{artist.name.slice(0, 1).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {artist.name}
                    </div>
                    <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                      {artist.albumCount} alb · {artist.trackCount} trk
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </CartridgePanel>
  );
}
