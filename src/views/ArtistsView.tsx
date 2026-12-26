import { useEffect, useState } from 'react';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import type { ArtistSummary, Track } from '@/types/music';

export function ArtistsView() {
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

        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {loadingTracks ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tracks…</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {artistTracks.map((track) => {
                const badge = detectFormatBadge(track.format ?? track.path);
                return (
                  <li
                    key={track.id}
                    className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_64px_64px] items-center gap-3 px-4 py-2.5"
                  >
                    <span className="truncate text-sm text-[var(--text-primary)]">
                      {track.title}
                    </span>
                    <span className="truncate text-xs text-[var(--text-muted)]">
                      {track.albumTitle ?? '—'}
                    </span>
                    <span className="w-fit rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]">
                      {badge ?? '—'}
                    </span>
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
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Artists
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {artists.length} artist{artists.length === 1 ? '' : 's'} indexed.
        </p>
      </header>

      {isLoading && artists.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading artists…</p>
      ) : artists.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-muted)]">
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
                  className="flex w-full items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-xs text-[var(--text-muted)]"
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
