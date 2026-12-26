import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlaylistStore } from '@/stores/playlistStore';
import { useQueueStore } from '@/stores/queueStore';
import type { Track } from '@/types/music';

export interface TrackContextMenuTarget {
  track: Track;
  x: number;
  y: number;
  playlistContext?: {
    playlistId: number;
    position: number;
  };
}

interface TrackContextMenuProps {
  target: TrackContextMenuTarget | null;
  onClose: () => void;
  onPlayNow: (track: Track) => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function TrackContextMenu({
  target,
  onClose,
  onPlayNow,
  onGoToAlbum,
  onGoToArtist,
}: TrackContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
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
    if (!target || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const padding = 8;
    const left = Math.min(
      Math.max(padding, target.x),
      Math.max(padding, window.innerWidth - rect.width - padding),
    );
    const top = Math.min(
      Math.max(padding, target.y),
      Math.max(padding, window.innerHeight - rect.height - padding),
    );
    setPosition({ left, top });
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

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${track.title}`}
      className="fixed z-50 w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-2xl"
      style={{ left: position.left, top: position.top }}
    >
      <div className="mb-1 truncate border-b border-[var(--border-subtle)] px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-[var(--text-muted)]">
        {track.title}
      </div>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onPlayNow(track);
          onClose();
        }}
        className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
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
        className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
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
        className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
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
        className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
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
        className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
      >
        <span>Add to Playlist</span>
        <span className="text-[var(--text-muted)]">{playlistSubmenuOpen ? '▾' : '▸'}</span>
      </button>

      {playlistSubmenuOpen && (
        <div className="mx-1 my-1 flex flex-col gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {playlists.length === 0 && !creatingPlaylist && (
            <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">No playlists yet</div>
          )}
          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => {
                void addTracks(pl.id, [track.id]);
                onClose();
              }}
              className="truncate rounded px-2 py-1 text-left text-[11px] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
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
                className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)]"
              >
                Add
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreatingPlaylist(true)}
              className="mt-0.5 rounded border-t border-[var(--border-subtle)] px-2 py-1 text-left text-[11px] text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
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
          className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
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
          className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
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
          className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
        >
          Go to Artist
        </button>
      )}
    </div>
  );
}
