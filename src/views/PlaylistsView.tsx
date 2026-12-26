import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  HeartFilledIcon,
  PlaylistsIcon,
  PlusIcon,
  TrashIcon,
} from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlayerStore } from '@/stores/playerStore';
import { usePlaylistStore } from '@/stores/playlistStore';

interface PlaylistsViewProps {
  onClose: () => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function PlaylistsView({ onClose, onGoToAlbum, onGoToArtist }: PlaylistsViewProps) {
  const playlists = usePlaylistStore((s) => s.playlists);
  const activePlaylistId = usePlaylistStore((s) => s.activePlaylistId);
  const activeItems = usePlaylistStore((s) => s.activeItems);
  const isLoading = usePlaylistStore((s) => s.isLoading);
  const error = usePlaylistStore((s) => s.error);
  const loadPlaylists = usePlaylistStore((s) => s.loadPlaylists);
  const selectPlaylist = usePlaylistStore((s) => s.selectPlaylist);
  const createPlaylist = usePlaylistStore((s) => s.create);
  const renamePlaylist = usePlaylistStore((s) => s.rename);
  const deletePlaylist = usePlaylistStore((s) => s.remove);
  const removeItem = usePlaylistStore((s) => s.removeItem);
  const reorderItem = usePlaylistStore((s) => s.reorderItem);

  const favouriteIds = useFavouritesStore((s) => s.favouriteIds);
  const favouriteTracks = useFavouritesStore((s) => s.favouriteTracks);
  const loadFavouriteTracks = useFavouritesStore((s) => s.loadTracks);

  const playContextList = usePlayerStore((s) => s.playContextList);
  const commitSetShuffle = usePlayerStore((s) => s.commitSetShuffle);

  // Default to first user playlist if any exist; fall back to pinned Favourites when none exist.
  const [selectedKind, setSelectedKind] = useState<'favourites' | 'playlist'>(() =>
    playlists.length > 0 ? 'playlist' : 'favourites',
  );
  const [initializedDefault, setInitializedDefault] = useState(false);

  // Collapsible New Playlist form (hidden until user clicks "+ CREATE PLAYLIST").
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    void loadPlaylists();
    void loadFavouriteTracks();
  }, [loadPlaylists, loadFavouriteTracks]);

  // Select top user-created playlist on first load; fall back to Favourites if empty.
  useEffect(() => {
    if (initializedDefault) return;
    if (playlists.length > 0) {
      setInitializedDefault(true);
      setSelectedKind('playlist');
      const targetId =
        activePlaylistId !== null && playlists.some((p) => p.id === activePlaylistId)
          ? activePlaylistId
          : playlists[0].id;
      void selectPlaylist(targetId);
    } else if (!isLoading) {
      setSelectedKind('favourites');
    }
  }, [playlists, isLoading, initializedDefault, activePlaylistId, selectPlaylist]);

  useEffect(() => {
    if (createFormOpen) {
      nameInputRef.current?.focus();
    }
  }, [createFormOpen]);

  const activePlaylist =
    selectedKind === 'playlist' ? playlists.find((p) => p.id === activePlaylistId) ?? null : null;

  function collapseCreateForm() {
    setCreateFormOpen(false);
    setNewName('');
    setNewDesc('');
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const created = await createPlaylist(newName, newDesc || undefined);
    if (created) {
      collapseCreateForm();
      setInitializedDefault(true);
      setSelectedKind('playlist');
      await selectPlaylist(created.id);
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activePlaylist) return;
    const ok = await renamePlaylist(activePlaylist.id, editName, editDesc || undefined);
    if (ok) setEditing(false);
  }

  async function handleConfirmDelete(id: number) {
    const ok = await deletePlaylist(id);
    if (ok) {
      setConfirmDeleteId(null);
      const remaining = playlists.filter((p) => p.id !== id);
      if (remaining.length > 0) {
        setSelectedKind('playlist');
        void selectPlaylist(remaining[0].id);
      } else {
        setSelectedKind('favourites');
      }
    }
  }

  async function handlePlayTracks(trackIds: number[], shuffle: boolean, context: string) {
    if (trackIds.length === 0) return;
    await commitSetShuffle(shuffle);
    const start = shuffle ? Math.floor(Math.random() * trackIds.length) : 0;
    await playContextList(trackIds, start, context);
  }

  function renderMosaic(coverPaths: string[]) {
    if (coverPaths.length === 0) {
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-base)] font-pixel text-[8px] text-[var(--text-muted)]">
          PL
        </div>
      );
    }
    if (coverPaths.length < 4) {
      const url = toAssetUrl(coverPaths[0]);
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-base)]">
          {url ? (
            <img
              src={url}
              alt=""
              className="h-full w-full object-cover"
              style={{ imageRendering: 'auto' }}
            />
          ) : null}
        </div>
      );
    }
    return (
      <div className="grid h-10 w-10 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-base)]">
        {coverPaths.slice(0, 4).map((p, i) => {
          const url = toAssetUrl(p);
          return url ? (
            <img
              key={`${p}-${i}`}
              src={url}
              alt=""
              className="h-full w-full object-cover"
              style={{ imageRendering: 'auto' }}
            />
          ) : (
            <div key={i} className="bg-[var(--bg-elevated)]" />
          );
        })}
      </div>
    );
  }

  const maxBodyHeight = Math.max(280, window.innerHeight - 330);

  return (
    <CartridgePanel
      title="PLAYLISTS"
      subtitle={`${playlists.length} playlist${playlists.length === 1 ? '' : 's'} · ${favouriteIds.size} ♥`}
      Icon={PlaylistsIcon}
      onClose={onClose}
    >
      {error && (
        <div
          role="alert"
          className="mb-3 border-2 border-[var(--accent-secondary)] bg-[var(--accent-soft)] px-3 py-2 font-mono-tech text-xs text-[var(--text-primary)]"
        >
          {error}
        </div>
      )}

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Left sidebar: Collapsible Create Trigger + User Playlists + Pinned Favourites */}
        <div className="flex flex-col gap-3">
          {createFormOpen ? (
            <form
              data-testid="new-playlist-form"
              onSubmit={(e) => void handleCreate(e)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  collapseCreateForm();
                }
              }}
              className="pixel-frame flex flex-col gap-2 bg-[var(--bg-base)] p-3"
            >
              <div className="font-pixel text-[8px] uppercase text-[var(--accent-primary)]">
                NEW PLAYLIST
              </div>
              <input
                ref={nameInputRef}
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name"
                aria-label="New playlist name"
                className="pixel-input h-8 px-2.5 text-xs"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Description (optional)"
                aria-label="New playlist description"
                className="pixel-input h-8 px-2.5 text-xs"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={!newName.trim()}
                  className="pixel-btn pixel-btn-accent h-7 flex-1 font-mono-tech text-[10px] uppercase"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={collapseCreateForm}
                  className="pixel-btn h-7 px-3 font-mono-tech text-[10px] uppercase"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              data-testid="create-playlist-trigger"
              onClick={() => setCreateFormOpen(true)}
              className="pixel-btn h-9 w-full font-pixel text-[9px] uppercase text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
            >
              <PlusIcon size={12} />
              <span>CREATE PLAYLIST</span>
            </button>
          )}

          {/* Permanently pinned Favourites collection */}
          <button
            type="button"
            data-testid="favourites-sidebar-item"
            aria-pressed={selectedKind === 'favourites'}
            onClick={() => {
              setInitializedDefault(true);
              setSelectedKind('favourites');
              setEditing(false);
              setConfirmDeleteId(null);
              void loadFavouriteTracks();
            }}
            className={`pixel-btn pixel-reticle w-full justify-start gap-3 p-2.5 text-left ${
              selectedKind === 'favourites' ? 'pixel-btn-active' : ''
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <HeartFilledIcon size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                Favourites
              </div>
              <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                {favouriteIds.size} starred
              </div>
            </div>
          </button>

          <div className="pixel-rule-h" />

          <div className="flex flex-col gap-1.5">
            {playlists.length === 0 ? (
              <p className="border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)] p-4 text-center font-mono-tech text-[10px] text-[var(--text-muted)]">
                No custom playlists yet.
              </p>
            ) : (
              playlists.map((pl) => {
                const isActive = selectedKind === 'playlist' && pl.id === activePlaylistId;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    data-testid={`playlist-item-${pl.id}`}
                    aria-pressed={isActive}
                    onClick={() => {
                      setInitializedDefault(true);
                      setSelectedKind('playlist');
                      setEditing(false);
                      setConfirmDeleteId(null);
                      void selectPlaylist(pl.id);
                    }}
                    className={`pixel-btn w-full justify-start gap-2.5 p-2 text-left ${
                      isActive ? 'pixel-btn-active' : ''
                    }`}
                  >
                    {renderMosaic(pl.coverPaths)}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {pl.name}
                      </div>
                      <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                        {pl.trackCount} trk · {formatDuration(pl.totalDurationMs / 1000)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Collection Detail */}
        <div className="min-w-0">
          {selectedKind === 'favourites' ? (
            <div className="flex flex-col gap-3">
              <div className="pixel-frame flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-base)] p-4">
                <div>
                  <div className="font-pixel text-[8px] uppercase text-[var(--accent-primary)]">
                    PINNED // STARRED
                  </div>
                  <h2 className="mt-0.5 text-xl font-bold text-[var(--text-primary)]">
                    Favourites
                  </h2>
                  <p className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                    {favouriteTracks.length} track{favouriteTracks.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={favouriteTracks.length === 0}
                    onClick={() =>
                      void handlePlayTracks(
                        favouriteTracks.map((t) => t.id),
                        false,
                        'favourites',
                      )
                    }
                    className="pixel-btn pixel-btn-accent h-8 px-3 font-mono-tech text-[11px] uppercase"
                  >
                    Play All
                  </button>
                  <button
                    type="button"
                    disabled={favouriteTracks.length === 0}
                    onClick={() =>
                      void handlePlayTracks(
                        favouriteTracks.map((t) => t.id),
                        true,
                        'favourites',
                      )
                    }
                    className="pixel-btn h-8 px-3 font-mono-tech text-[11px] uppercase"
                  >
                    Shuffle
                  </button>
                </div>
              </div>

              <VirtualizedTrackTable
                tracks={favouriteTracks}
                sourceContext="favourites"
                emptyMessage="No favourite tracks yet. Click ♥ on any track."
                onGoToAlbum={onGoToAlbum}
                onGoToArtist={onGoToArtist}
                maxBodyHeight={maxBodyHeight}
              />
            </div>
          ) : !activePlaylist ? (
            <div className="border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-base)] p-10 text-center font-mono-tech text-xs text-[var(--text-muted)]">
              Select a playlist to view or reorder tracks.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="pixel-frame flex flex-wrap items-start justify-between gap-3 bg-[var(--bg-base)] p-4">
                <div className="min-w-0 flex-1">
                  {editing ? (
                    <form onSubmit={(e) => void handleRename(e)} className="flex flex-col gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        aria-label="Edit playlist name"
                        className="pixel-input h-8 px-2 text-sm"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Description"
                        aria-label="Edit playlist description"
                        className="pixel-input h-7 px-2 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="pixel-btn pixel-btn-accent h-7 px-3 font-mono-tech text-[10px] uppercase"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(false)}
                          className="pixel-btn h-7 px-3 font-mono-tech text-[10px] uppercase"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <h2 className="truncate text-xl font-bold text-[var(--text-primary)]">
                        {activePlaylist.name}
                      </h2>
                      {activePlaylist.description && (
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {activePlaylist.description}
                        </p>
                      )}
                      <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                        {activePlaylist.trackCount} track{activePlaylist.trackCount === 1 ? '' : 's'}{' '}
                        · {formatDuration(activePlaylist.totalDurationMs / 1000)}
                      </p>
                    </>
                  )}
                </div>

                {!editing && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeItems.length === 0}
                      onClick={() =>
                        void handlePlayTracks(
                          activeItems.map((i) => i.track.id),
                          false,
                          `playlist:${activePlaylist.id}`,
                        )
                      }
                      className="pixel-btn pixel-btn-accent h-7 px-3 font-mono-tech text-[10px] uppercase"
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      disabled={activeItems.length === 0}
                      onClick={() =>
                        void handlePlayTracks(
                          activeItems.map((i) => i.track.id),
                          true,
                          `playlist:${activePlaylist.id}`,
                        )
                      }
                      className="pixel-btn h-7 px-3 font-mono-tech text-[10px] uppercase"
                    >
                      Shuffle
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditName(activePlaylist.name);
                        setEditDesc(activePlaylist.description ?? '');
                        setEditing(true);
                      }}
                      className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase"
                    >
                      Rename
                    </button>
                    {confirmDeleteId === activePlaylist.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(activePlaylist.id)}
                          className="pixel-btn h-7 border-[var(--accent-secondary)] bg-[var(--accent-secondary)] px-2.5 font-mono-tech text-[10px] uppercase text-[var(--text-primary)]"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="pixel-btn h-7 px-2 font-mono-tech text-[10px] uppercase"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activePlaylist.id)}
                        aria-label="Delete playlist"
                        className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase hover:border-[var(--accent-secondary)] hover:text-[var(--accent-primary)]"
                      >
                        <TrashIcon size={11} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isLoading ? (
                <p className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                  Loading playlist tracks…
                </p>
              ) : (
                <VirtualizedTrackTable
                  tracks={activeItems.map((i) => i.track)}
                  sourceContext={`playlist:${activePlaylist.id}`}
                  emptyMessage="This playlist is empty. Right-click any track to add it."
                  playlistId={activePlaylist.id}
                  playlistPositions={activeItems.map((i) => i.position)}
                  onMoveItem={(from, to) => void reorderItem(activePlaylist.id, from, to)}
                  onRemovePlaylistItem={(pos) => void removeItem(activePlaylist.id, pos)}
                  onGoToAlbum={onGoToAlbum}
                  onGoToArtist={onGoToArtist}
                  maxBodyHeight={maxBodyHeight}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </CartridgePanel>
  );
}
