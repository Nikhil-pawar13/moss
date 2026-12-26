import { useEffect, useState } from 'react';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import type { ArtistSummary, Track } from '@/types/music';

interface ArtistsViewProps {
  initialArtistId?: number | null;
  onClearInitialArtist?: () => void;
  onGoToAlbum?: (albumId: number) => void;
}

export function ArtistsView({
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

  if (selectedArtist) {
    return (
      <section className="mx-auto flex max-w-5xl flex-col gap-6">
        <button
          type="button"
          onClick={() => {
            setSelectedArtist(null);
            setArtistTracks([]);
          }}
          className="w-fit rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          ← Back to Artists
        </button>

        <header className="border-b border-[var(--border-subtle)] pb-5">
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
            {selectedArtist.name}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {selectedArtist.albumCount} album{selectedArtist.albumCount === 1 ? '' : 's'} ·{' '}
            {selectedArtist.trackCount} track{selectedArtist.trackCount === 1 ? '' : 's'}
          </p>
        </header>

        {loadingTracks ? (
          <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tracks…</p>
        ) : (
          <VirtualizedTrackTable
            tracks={artistTracks}
            sourceContext={`artist:${selectedArtist.id}`}
            onGoToAlbum={onGoToAlbum}
            maxHeightClass="h-[calc(100vh-300px)] min-h-[240px]"
          />
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <div className="mb-1 font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
          COLLECTION // ROSTER
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Artists
        </h1>
        <p className="mt-1 font-mono-tech text-xs text-[var(--text-secondary)]">
          {artists.length} artist{artists.length === 1 ? '' : 's'} indexed
        </p>
      </header>

      {isLoading && artists.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading artists…</p>
      ) : artists.length === 0 ? (
        <div className="rounded-none border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-muted)]">
          No artists indexed yet.
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {artists.map((artist) => {
            const thumb = toAssetUrl(artist.artworkThumbPath);
            return (
              <li key={artist.id}>
                <button
                  type="button"
                  onClick={() => void handleSelectArtist(artist)}
                  className="flex w-full items-center gap-3 rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-none border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-xs text-[var(--text-muted)]"
                    style={
                      !thumb && artist.dominantHex
                        ? { backgroundColor: `${artist.dominantHex}26` }
                        : undefined
                    }
                  >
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
                    <div className="text-xs text-[var(--text-muted)]">
                      {artist.albumCount} album{artist.albumCount === 1 ? '' : 's'} ·{' '}
                      {artist.trackCount} track{artist.trackCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
