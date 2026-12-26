import { useEffect, useState, type FormEvent } from 'react';
import { VirtualizedTrackTable } from '@/components/library/TrackTable';
import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { usePlayerStore } from '@/stores/playerStore';
import { usePlaylistStore } from '@/stores/playlistStore';

interface PlaylistsViewProps {
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
}

export function PlaylistsView({ onGoToAlbum, onGoToArtist }: PlaylistsViewProps) {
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

  const playContextList = usePlayerStore((s) => s.playContextList);
  const commitSetShuffle = usePlayerStore((s) => s.commitSetShuffle);

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    void loadPlaylists();
  }, [loadPlaylists]);

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? null;

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const created = await createPlaylist(newName, newDesc || undefined);
    if (created) {
      setNewName('');
      setNewDesc('');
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
    if (ok) setConfirmDeleteId(null);
  }

  async function handlePlayAll(shuffle: boolean) {
    if (!activePlaylist || activeItems.length === 0) return;
    const ids = activeItems.map((item) => item.track.id);
    if (shuffle) {
      await commitSetShuffle(true);
      const start = Math.floor(Math.random() * ids.length);
      await playContextList(ids, start, `playlist:${activePlaylist.id}`);
    } else {
      await commitSetShuffle(false);
      await playContextList(ids, 0, `playlist:${activePlaylist.id}`);
    }
  }

  function renderMosaic(coverPaths: string[]) {
    if (coverPaths.length === 0) {
      return (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[9px] text-[var(--text-muted)]">
          PL
        </div>
      );
    }
    if (coverPaths.length < 4) {
      const url = toAssetUrl(coverPaths[0]);
      return (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
          {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
        </div>
      );
    }
    return (
      <div className="grid h-12 w-12 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        {coverPaths.slice(0, 4).map((p, i) => {
          const url = toAssetUrl(p);
          return url ? (
            <img key={`${p}-${i}`} src={url} alt="" className="h-full w-full object-cover" />
          ) : (
            <div key={i} className="bg-[var(--bg-elevated)]" />
          );
        })}
      </div>
    );
  }

  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <div className="mb-1 font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
          COLLECTION // CURATED
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Playlists
        </h1>
        <p className="mt-1 font-mono-tech text-xs text-[var(--text-secondary)]">
          Create, reorder, and organize local playlists
        </p>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-none border border-[var(--accent-secondary)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-primary)]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* Left sidebar: create + list */}
        <div className="flex flex-col gap-4">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="flex flex-col gap-2 rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
          >
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              New Playlist
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Playlist name"
              aria-label="New playlist name"
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Description (optional)"
              aria-label="New playlist description"
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="mt-1 rounded bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Create Playlist
            </button>
          </form>

          <div className="flex flex-col gap-1.5">
            {playlists.length === 0 ? (
              <p className="rounded-none border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-center text-xs text-[var(--text-muted)]">
                No playlists yet.
              </p>
            ) : (
              playlists.map((pl) => {
                const isActive = pl.id === activePlaylistId;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setConfirmDeleteId(null);
                      void selectPlaylist(pl.id);
                    }}
                    className={`flex w-full items-center gap-3 rounded-none border p-2.5 text-left transition-colors ${
                      isActive
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {renderMosaic(pl.coverPaths)}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {pl.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {pl.trackCount} track{pl.trackCount === 1 ? '' : 's'} ·{' '}
                        {formatDuration(pl.totalDurationMs / 1000)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right detail view */}
        <div className="min-w-0">
          {!activePlaylist ? (
            <div className="rounded-none border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-12 text-center text-sm text-[var(--text-muted)]">
              Select a playlist to view or reorder tracks.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4 rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="min-w-0 flex-1">
                  {editing ? (
                    <form onSubmit={(e) => void handleRename(e)} className="flex flex-col gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        aria-label="Edit playlist name"
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Description"
                        aria-label="Edit playlist description"
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="rounded bg-[var(--accent-primary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)]"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(false)}
                          className="rounded border border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-muted)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <h2 className="truncate text-xl font-semibold text-[var(--text-primary)]">
                        {activePlaylist.name}
                      </h2>
                      {activePlaylist.description && (
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {activePlaylist.description}
                        </p>
                      )}
                      <p className="mt-1.5 font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                        {activePlaylist.trackCount} track{activePlaylist.trackCount === 1 ? '' : 's'}{' '}
                        · {formatDuration(activePlaylist.totalDurationMs / 1000)}
                      </p>
                    </>
                  )}
                </div>

                {!editing && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePlayAll(false)}
                      disabled={activeItems.length === 0}
                      className="rounded bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-40"
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePlayAll(true)}
                      disabled={activeItems.length === 0}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40"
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
                      className="rounded border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Rename
                    </button>
                    {confirmDeleteId === activePlaylist.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(activePlaylist.id)}
                          className="rounded bg-[var(--accent-secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-[var(--border-subtle)] px-2 py-1.5 text-xs text-[var(--text-muted)]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activePlaylist.id)}
                        className="rounded border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-primary)]"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isLoading ? (
                <p className="p-8 text-center text-sm text-[var(--text-muted)]">
                  Loading playlist tracks…
                </p>
              ) : (
                <VirtualizedTrackTable
                  tracks={activeItems.map((i) => i.track)}
                  sourceContext={`playlist:${activePlaylist.id}`}
                  emptyMessage="This playlist is empty. Right-click any track to add it here."
                  playlistId={activePlaylist.id}
                  playlistPositions={activeItems.map((i) => i.position)}
                  onMoveItem={(from, to) => void reorderItem(activePlaylist.id, from, to)}
                  onRemovePlaylistItem={(pos) => void removeItem(activePlaylist.id, pos)}
                  onGoToAlbum={onGoToAlbum}
                  onGoToArtist={onGoToArtist}
                  maxHeightClass="h-[calc(100vh-340px)] min-h-[240px]"
                />
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
