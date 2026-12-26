import { useEffect } from 'react';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlayerStore } from '@/stores/playerStore';

interface FavouritesViewProps {
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function FavouritesView({ onGoToAlbum, onGoToArtist }: FavouritesViewProps) {
  const favouriteTracks = useFavouritesStore((s) => s.favouriteTracks);
  const isLoading = useFavouritesStore((s) => s.isLoading);
  const error = useFavouritesStore((s) => s.error);
  const loadTracks = useFavouritesStore((s) => s.loadTracks);
  const playContextList = usePlayerStore((s) => s.playContextList);
  const commitSetShuffle = usePlayerStore((s) => s.commitSetShuffle);

  useEffect(() => {
    void loadTracks();
  }, [loadTracks]);

  async function handlePlayAll(shuffle: boolean) {
    if (favouriteTracks.length === 0) return;
    const ids = favouriteTracks.map((t) => t.id);
    await commitSetShuffle(shuffle);
    const start = shuffle ? Math.floor(Math.random() * ids.length) : 0;
    await playContextList(ids, start, 'favourites');
  }

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <div className="mb-1 font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
            COLLECTION // LIKED
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Favourites
          </h1>
          <p className="mt-1 font-mono-tech text-xs text-[var(--text-secondary)]">
            {favouriteTracks.length} liked track{favouriteTracks.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePlayAll(false)}
            disabled={favouriteTracks.length === 0}
            className="bg-[var(--accent-primary)] px-3.5 py-1.5 font-mono-tech text-[11px] font-medium uppercase text-[var(--text-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-40"
          >
            Play All
          </button>
          <button
            type="button"
            onClick={() => void handlePlayAll(true)}
            disabled={favouriteTracks.length === 0}
            className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 font-mono-tech text-[11px] uppercase text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            Shuffle All
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-none border border-[var(--accent-secondary)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-primary)]"
        >
          {error}
        </div>
      )}

      {isLoading && favouriteTracks.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading favourites…</p>
      ) : (
        <VirtualizedTrackTable
          tracks={favouriteTracks}
          sourceContext="favourites"
          emptyMessage="No favourite tracks yet. Click the heart on any track to save it here."
          onGoToAlbum={onGoToAlbum}
          onGoToArtist={onGoToArtist}
        />
      )}
    </section>
  );
}
