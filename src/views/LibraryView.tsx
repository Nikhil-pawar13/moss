import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { detectFormatBadge, formatDuration } from '@/lib/format';
import { isTauriRuntime, toAssetUrl } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useQueueStore } from '@/stores/queueStore';

export function LibraryView() {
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

  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const playContextList = usePlayerStore((s) => s.playContextList);
  const enqueueNext = useQueueStore((s) => s.enqueueNext);
  const enqueueEnd = useQueueStore((s) => s.enqueueEnd);

  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    void loadTracks();
  }, [loadTracks]);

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
        if (active) {
          dispose = unlisten;
        } else {
          unlisten();
        }
      });

    return () => {
      active = false;
      dispose?.();
    };
  }, [addRoot]);

  const displayedTracks = searchQuery.trim() ? searchResults : tracks;

  return (
    <section
      className={`mx-auto flex max-w-5xl flex-col gap-6 rounded-lg transition-colors ${
        isDragOver ? 'ring-2 ring-[var(--accent-primary)] ring-offset-4 ring-offset-[var(--bg-base)]' : ''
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

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search title, artist, album…"
          aria-label="Search library"
          className="w-72 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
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

      <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="grid grid-cols-[44px_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_64px_92px_56px] items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
          <span aria-hidden="true" />
          <span>Title</span>
          <span>Artist</span>
          <span>Album</span>
          <span>Format</span>
          <span>Queue</span>
          <span className="text-right">Time</span>
        </div>

        {isLoading && displayedTracks.length === 0 ? (
          <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tracks…</p>
        ) : displayedTracks.length === 0 ? (
          <p className="p-10 text-center text-sm text-[var(--text-muted)]">
            {searchQuery.trim()
              ? 'No matching tracks found.'
              : 'No tracks indexed yet. Drop a music folder here or add one in Settings.'}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {displayedTracks.map((track, idx) => {
              const thumb = toAssetUrl(track.artworkThumbPath);
              const badge = detectFormatBadge(track.format ?? track.path);
              const isCurrent = track.id === currentTrackId;
              const contextIds = displayedTracks.map((t) => t.id);
              return (
                <li
                  key={track.id}
                  className={`group grid grid-cols-[44px_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_64px_92px_56px] items-center gap-3 px-4 py-2 hover:bg-[var(--bg-elevated)] ${
                    isCurrent ? 'bg-[var(--accent-soft)]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void playContextList(contextIds, idx, searchQuery.trim() ? 'search' : 'library')}
                    aria-label={`Play ${track.title}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[9px] text-[var(--text-muted)]"
                    style={
                      !thumb && track.dominantHex
                        ? { backgroundColor: `${track.dominantHex}22` }
                        : undefined
                    }
                  >
                    {thumb ? (
                      <img src={thumb} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span>{badge ?? '--'}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void playContextList(contextIds, idx, searchQuery.trim() ? 'search' : 'library')}
                    className={`truncate text-left text-sm ${
                      isCurrent ? 'font-medium text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {track.title}
                  </button>
                  <span className="truncate text-xs text-[var(--text-muted)]">
                    {track.artistName ?? 'Unknown Artist'}
                  </span>
                  <span className="truncate text-xs text-[var(--text-muted)]">
                    {track.albumTitle ?? '—'}
                  </span>
                  <span className="w-fit rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]">
                    {badge ?? '—'}
                  </span>
                  <div className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => void enqueueNext(track.id)}
                      title="Play Next"
                      className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                    >
                      Next
                    </button>
                    <button
                      type="button"
                      onClick={() => void enqueueEnd(track.id)}
                      title="Add to Queue"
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
