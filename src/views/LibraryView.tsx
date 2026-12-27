import { useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { PixelSelect, type PixelSelectOption } from '@/components/common/PixelSelect';
import {
  HeartFilledIcon,
  HeartOutlineIcon,
  LibraryIcon,
  SearchIcon,
} from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { isTauriRuntime } from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { useLibraryStore } from '@/stores/libraryStore';
import type { SortColumn, SortDirection } from '@/types/music';

interface LibraryViewProps {
  onClose: () => void;
  searchFocusTick?: number;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

const SORT_OPTIONS: ReadonlyArray<PixelSelectOption<SortColumn>> = [
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
  { value: 'duration', label: 'Duration' },
  { value: 'added', label: 'Added' },
];

export function LibraryView({
  onClose,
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
  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);

  const [isDragOver, setIsDragOver] = useState(false);
  const [sortBy, setSortBy] = useState<SortColumn>('title');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [favsOnly, setFavsOnly] = useState(false);

  useEffect(() => {
    void loadTracks({ sortBy, sortDir, limit: 5000 });
  }, [loadTracks, sortBy, sortDir]);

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

  const displayedTracks = useMemo(() => {
    const base = searchQuery.trim() ? searchResults : tracks;
    return favsOnly ? base.filter((t) => favouriteIds.has(t.id)) : base;
  }, [searchQuery, searchResults, tracks, favsOnly, favouriteIds]);

  const maxBodyHeight = Math.max(320, window.innerHeight - 280);

  return (
    <CartridgePanel
      title="LIBRARY"
      subtitle={`${displayedTracks.length} track${displayedTracks.length === 1 ? '' : 's'}${favsOnly ? ' · ♥' : ''}`}
      Icon={LibraryIcon}
      onClose={onClose}
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFavsOnly((prev) => !prev)}
            aria-pressed={favsOnly}
            title="Show favourites only"
            className={`pixel-btn h-7 px-2.5 text-[11px] ${
              favsOnly ? 'pixel-btn-active text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {favsOnly ? <HeartFilledIcon size={12} /> : <HeartOutlineIcon size={12} />}
            <span className="font-mono-tech text-[10px] uppercase">Favs</span>
          </button>

          <PixelSelect<SortColumn>
            value={sortBy}
            options={SORT_OPTIONS}
            onChange={(next) => setSortBy(next)}
            ariaLabel="Sort library by"
          />

          <button
            type="button"
            onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            aria-label={`Sort direction ${sortDir}`}
            className="pixel-btn h-7 px-2 font-mono-tech text-[10px]"
          >
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>

          <div className="relative flex items-center">
            <SearchIcon
              size={12}
              className="pointer-events-none absolute left-2 text-[var(--text-muted)]"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ^K"
              aria-label="Search library"
              className="pixel-input h-7 w-48 pl-7 pr-2 font-mono-tech text-xs"
            />
          </div>
        </div>
      }
    >
      <div
        className={`flex flex-col gap-3 ${
          isDragOver ? 'outline-2 outline-dashed outline-[var(--accent-primary)]' : ''
        }`}
      >
        {isScanning && (
          <div className="border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 py-2 font-mono-tech text-[11px] text-[var(--text-primary)]">
            {scanProgress
              ? `SCAN ${scanProgress.scanned}/${scanProgress.total} · +${scanProgress.added} · ~${scanProgress.updated} · -${scanProgress.removed} · !${scanProgress.skipped}`
              : 'SCANNING LIBRARY…'}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="border-2 border-[var(--accent-secondary)] bg-[var(--accent-soft)] px-3 py-2 font-mono-tech text-xs text-[var(--text-primary)]"
          >
            {error}
          </div>
        )}

        {isLoading && displayedTracks.length === 0 ? (
          <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
            Loading tracks…
          </p>
        ) : (
          <VirtualizedTrackTable
            tracks={displayedTracks}
            sourceContext={searchQuery.trim() ? 'search' : favsOnly ? 'favourites' : 'library'}
            emptyMessage={
              favsOnly
                ? 'No favourite tracks match this filter.'
                : searchQuery.trim()
                  ? 'No matching tracks found.'
                  : 'Drop a music folder here or add one in Settings.'
            }
            sortBy={searchQuery.trim() ? undefined : sortBy}
            sortDir={searchQuery.trim() ? undefined : sortDir}
            onSort={searchQuery.trim() ? undefined : handleSort}
            onGoToAlbum={onGoToAlbum}
            onGoToArtist={onGoToArtist}
            maxBodyHeight={maxBodyHeight}
          />
        )}
      </div>
    </CartridgePanel>
  );
}
