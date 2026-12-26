import { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { isTauriRuntime } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import type { SortColumn, SortDirection } from '@/types/music';

interface LibraryViewProps {
  searchFocusTick?: number;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function LibraryView({
  searchFocusTick = 0,
  onGoToAlbum,
  onGoToArtist,
}: LibraryViewProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tracks = useLibraryStore((s) => s.tracks);
  const searchResults = useLibraryStore((s) => s.searchResults);
  const searchQuery = useLibraryStore((s) => s.searchQuery);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const isScanning = useLibraryStore((s) => s.isScanning);
  const scanProgress = useLibraryStore((s) => s.scanProgress);
  const error = useLibraryStore((s) => s.error);
  const setSearchQuery = useLibraryStore((s) => s.setSearchQuery);
  const loadTracks = useLibraryStore((s) => s.loadTracks);
  const runSearch = useLibraryStore((s) => s.runSearch);
  const addRoot = useLibraryStore((s) => s.addRoot);

  const [isDragOver, setIsDragOver] = useState(false);
  const [sortBy, setSortBy] = useState<SortColumn>('title');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  useEffect(() => {
    void loadTracks({ sortBy, sortDir, limit: 5000 });
  }, [loadTracks, sortBy, sortDir]);

  // Focus search input when requested by Ctrl+K / `/`.
  useEffect(() => {
    if (searchFocusTick > 0) {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
  }, [searchFocusTick]);

  // Debounced FTS5 search (~150ms).
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      void runSearch('');
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 150);

    return () => window.clearTimeout(timer);
  }, [searchQuery, runSearch]);

  // Drag-and-drop directory support via Tauri window events.
  useEffect(() => {
    if (!isTauriRuntime()) return;

    let dispose: (() => void) | undefined;
    let active = true;

    void getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'enter' || event.payload.type === 'over') {
          setIsDragOver(true);
        } else if (event.payload.type === 'leave') {
          setIsDragOver(false);
        } else if (event.payload.type === 'drop') {
          setIsDragOver(false);
          for (const droppedPath of event.payload.paths) {
            void addRoot(droppedPath);
          }
        }
      })
      .then((unlisten) => {
        if (active) dispose = unlisten;
        else unlisten();
      });

    return () => {
      active = false;
      dispose?.();
    };
  }, [addRoot]);

  function handleSort(column: SortColumn) {
    if (sortBy === column) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir(column === 'added' ? 'desc' : 'asc');
    }
  }

  const displayedTracks = searchQuery.trim() ? searchResults : tracks;

  return (
    <section
      className={`mx-auto flex max-w-5xl flex-col gap-5 rounded-lg transition-colors ${
        isDragOver
          ? 'ring-2 ring-[var(--accent-primary)] ring-offset-4 ring-offset-[var(--bg-base)]'
          : ''
      }`}
    >
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Library
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {displayedTracks.length} track{displayedTracks.length === 1 ? '' : 's'}
            {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ''} · Drop a folder here to
            add it.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortColumn)}
            aria-label="Sort library by"
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          >
            <option value="title">Sort: Title</option>
            <option value="artist">Sort: Artist</option>
            <option value="album">Sort: Album</option>
            <option value="duration">Sort: Duration</option>
            <option value="added">Sort: Date Added</option>
          </select>

          <button
            type="button"
            onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            aria-label={`Sort direction ${sortDir}`}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-[var(--font-mono)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {sortDir === 'asc' ? 'ASC ↑' : 'DESC ↓'}
          </button>

          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search (Ctrl+K)…"
            aria-label="Search library"
            className="w-60 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </header>

      {isScanning && (
        <div className="rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
          {scanProgress
            ? `Scanning ${scanProgress.scanned} / ${scanProgress.total} · +${scanProgress.added} added · ${scanProgress.updated} updated · ${scanProgress.removed} removed · ${scanProgress.skipped} skipped`
            : 'Scanning library…'}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--accent-secondary)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-primary)]"
        >
          {error}
        </div>
      )}

      {isLoading && displayedTracks.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tracks…</p>
      ) : (
        <VirtualizedTrackTable
          tracks={displayedTracks}
          sourceContext={searchQuery.trim() ? 'search' : 'library'}
          emptyMessage={
            searchQuery.trim()
              ? 'No matching tracks found.'
              : 'No tracks indexed yet. Drop a music folder here or add one in Settings.'
          }
          sortBy={searchQuery.trim() ? undefined : sortBy}
          sortDir={searchQuery.trim() ? undefined : sortDir}
          onSort={searchQuery.trim() ? undefined : handleSort}
          onGoToAlbum={onGoToAlbum}
          onGoToArtist={onGoToArtist}
        />
      )}
    </section>
  );
}
