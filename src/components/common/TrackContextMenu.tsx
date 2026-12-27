import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlaylistStore } from '@/stores/playlistStore';
import { useQueueStore } from '@/stores/queueStore';
import type { Track } from '@/types/music';

export interface TrackContextMenuTarget {
  track: Track;
  x: number;
  y: number;
  /** Prefer opening upward above anchor (e.g., from bottom PlayerBar). */
  openUpward?: boolean;
  playlistContext?: {
    playlistId: number;
    position: number;
  };
}

/**
 * Pure clamping helper keeping menus strictly inside `(8px .. viewport - size - 8px)`.
 * Flips inward to the left when anchored near the right edge, and upward near the bottom.
 */
export function clampContextMenuPosition(
  anchorX: number,
  anchorY: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  openUpward = false,
): { left: number; top: number } {
  const padding = 8;
  const maxLeft = Math.max(padding, viewportWidth - menuWidth - padding);
  const maxTop = Math.max(padding, viewportHeight - menuHeight - padding);

  let left = anchorX;
  if (left + menuWidth + padding > viewportWidth) {
    left = anchorX - menuWidth;
  }
  left = Math.min(Math.max(padding, left), maxLeft);

  let top = openUpward ? anchorY - menuHeight : anchorY;
  if (!openUpward && top + menuHeight + padding > viewportHeight) {
    top = anchorY - menuHeight;
  }
  top = Math.min(Math.max(padding, top), maxTop);

  return { left, top };
}

interface TrackContextMenuProps {
  target: TrackContextMenuTarget | null;
  onClose: () => void;
  onPlayNow: (track: Track) => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

const DEFAULT_MENU_W = 224;
const DEFAULT_MENU_H = 280;

export function TrackContextMenu({
  target,
  onClose,
  onPlayNow,
  onGoToAlbum,
  onGoToArtist,
}: TrackContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>(() => ({
    left: 8,
    top: 8,
  }));
  const [playlistSubmenuOpen, setPlaylistSubmenuOpen] = useState(false);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useFavouritesStore((s) => s.toggleFavourite);
  const enqueueNext = useQueueStore((s) => s.enqueueNext);
  const enqueueEnd = useQueueStore((s) => s.enqueueEnd);
  const playlists = usePlaylistStore((s) => s.playlists);
  const loadPlaylists = usePlaylistStore((s) => s.loadPlaylists);
  const createPlaylist = usePlaylistStore((s) => s.create);
  const addTracks = usePlaylistStore((s) => s.addTracks);
  const removePlaylistItem = usePlaylistStore((s) => s.removeItem);

  useEffect(() => {
    if (target) {
      setPlaylistSubmenuOpen(false);
      setCreatingPlaylist(false);
      setNewPlaylistName('');
      void loadPlaylists();
    }
  }, [target, loadPlaylists]);

  useLayoutEffect(() => {
    if (!target) return;
    const rect = menuRef.current?.getBoundingClientRect();
    const width = rect && rect.width > 0 ? rect.width : DEFAULT_MENU_W;
    const height = rect && rect.height > 0 ? rect.height : DEFAULT_MENU_H;
    setPosition(
      clampContextMenuPosition(
        target.x,
        target.y,
        width,
        height,
        window.innerWidth,
        window.innerHeight,
        target.openUpward ?? false,
      ),
    );
  }, [target, playlistSubmenuOpen, creatingPlaylist, playlists.length]);

  useEffect(() => {
    if (!target) return;

    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }

    function handleScroll() {
      onClose();
    }

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [target, onClose]);

  if (!target) return null;

  const { track, playlistContext } = target;
  const isFav = favouriteIds.has(track.id);

  async function handleCreateAndAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;
    const created = await createPlaylist(name);
    if (created) {
      await addTracks(created.id, [track.id]);
    }
    onClose();
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${track.title}`}
      data-testid="track-context-menu"
      className="pixel-frame-strong fixed w-56 bg-[#14141A] p-1.5"
      style={{
        position: 'fixed',
        left: position.left,
        top: position.top,
        zIndex: 9999,
      }}
    >
      <div className="mb-1 truncate border-b-2 border-[var(--border-subtle)] px-2.5 pb-1.5 pt-1 font-mono-tech text-[10px] uppercase text-[var(--text-muted)]">
        {track.title}
      </div>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onPlayNow(track);
          onClose();
        }}
        className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
      >
        Play Now
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          void enqueueNext(track.id);
          onClose();
        }}
        className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
      >
        Play Next
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          void enqueueEnd(track.id);
          onClose();
        }}
        className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
      >
        Add to Queue
      </button>

      <div className="my-1 border-t border-[var(--border-subtle)]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          void toggleFavourite(track.id);
          onClose();
        }}
        className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
      >
        <span>{isFav ? 'Remove from Favourites' : 'Add to Favourites'}</span>
        <span className={isFav ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}>
          {isFav ? '♥' : '♡'}
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => setPlaylistSubmenuOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
      >
        <span>Add to Playlist</span>
        <span className="text-[var(--text-muted)]">{playlistSubmenuOpen ? '▾' : '▸'}</span>
      </button>

      {playlistSubmenuOpen && (
        <div className="mx-1 my-1 flex flex-col gap-0.5 border border-[var(--border-subtle)] bg-[var(--bg-base)] p-1">
          {playlists.length === 0 && !creatingPlaylist && (
            <div className="px-2 py-1 font-mono-tech text-[10px] text-[var(--text-muted)]">
              No playlists yet
            </div>
          )}
          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => {
                void addTracks(pl.id, [track.id]);
                onClose();
              }}
              className="truncate px-2 py-1 text-left text-[11px] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              {pl.name}
            </button>
          ))}
          {creatingPlaylist ? (
            <form onSubmit={(e) => void handleCreateAndAdd(e)} className="mt-1 flex gap-1 px-1">
              <input
                type="text"
                autoFocus
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Playlist name"
                className="pixel-input min-w-0 flex-1 px-1.5 py-0.5 text-[11px]"
              />
              <button
                type="submit"
                className="pixel-btn pixel-btn-accent px-2 py-0.5 font-mono-tech text-[10px] uppercase"
              >
                Add
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreatingPlaylist(true)}
              className="mt-0.5 border-t border-[var(--border-subtle)] px-2 py-1 text-left font-mono-tech text-[10px] text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
            >
              + New Playlist…
            </button>
          )}
        </div>
      )}

      {playlistContext && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            void removePlaylistItem(playlistContext.playlistId, playlistContext.position);
            onClose();
          }}
          className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
        >
          Remove from Playlist
        </button>
      )}

      {(track.albumId !== null && onGoToAlbum) || (track.artistId !== null && onGoToArtist) ? (
        <div className="my-1 border-t border-[var(--border-subtle)]" />
      ) : null}

      {track.albumId !== null && onGoToAlbum && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            if (track.albumId !== null) onGoToAlbum(track.albumId);
            onClose();
          }}
          className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          Go to Album
        </button>
      )}

      {track.artistId !== null && onGoToArtist && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            if (track.artistId !== null) onGoToArtist(track.artistId);
            onClose();
          }}
          className="flex w-full items-center px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          Go to Artist
        </button>
      )}
    </div>,
    document.body,
  );
}
