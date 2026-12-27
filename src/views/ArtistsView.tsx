import { useEffect, useState } from 'react';
import { ArtistsIcon, BackIcon } from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { useLibraryStore } from '@/stores/libraryStore';
import type { ArtistSummary, Track } from '@/types/music';

interface ArtistsViewProps {
  onClose: () => void;
  initialArtistId?: number | null;
  onClearInitialArtist?: () => void;
  onGoToAlbum?: (albumId: number) => void;
}

/**
 * Extracts 1–2 uppercase alphanumeric initials for uniform stepped-pixel artist monogram tiles.
 */
export function artistMonogram(name: string): string {
  const words = name
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ''))
    .filter((w) => w.length > 0);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return '?';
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
            const initials = artistMonogram(artist.name);
            return (
              <li key={artist.id}>
                <button
                  type="button"
                  data-testid={`artist-card-${artist.id}`}
                  onClick={() => void handleSelectArtist(artist)}
                  className="pixel-btn w-full text-left"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                    padding: '12px 16px',
                    gap: '12px',
                  }}
                >
                  {/* Uniform stepped-pixel monogram tile */}
                  <div
                    aria-hidden="true"
                    className="relative flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#2A2A33] bg-[#14141A] font-pixel text-[11px] uppercase text-[#F2F0EC]"
                  >
                    <span>{initials}</span>
                    <span className="absolute right-0 top-0 h-1.5 w-1.5 bg-[var(--accent-primary)]" />
                  </div>
                  <div className="min-w-0 flex-1 text-left">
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
