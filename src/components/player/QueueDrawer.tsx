import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useQueueStore } from '@/stores/queueStore';

interface QueueDrawerProps {
  onClose: () => void;
}

export function QueueDrawer({ onClose }: QueueDrawerProps) {
  const items = useQueueStore((s) => s.items);
  const currentIndex = useQueueStore((s) => s.currentIndex);
  const jumpToIndex = useQueueStore((s) => s.jumpToIndex);
  const removeItem = useQueueStore((s) => s.removeItem);
  const reorder = useQueueStore((s) => s.reorder);
  const clearAll = useQueueStore((s) => s.clearAll);

  const currentTrack = currentIndex >= 0 ? items[currentIndex] : undefined;

  return (
    <aside
      aria-label="Play queue"
      className="flex h-full w-80 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-primary)]">
            Queue
          </h2>
          <span className="font-[var(--font-mono)] text-[11px] text-[var(--text-muted)]">
            {items.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void clearAll()}
            disabled={items.length === 0}
            className="rounded px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close queue"
            className="rounded border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Close
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {currentTrack && (
          <div className="mb-4">
            <div className="mb-1.5 px-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Now Playing
            </div>
            <div className="flex items-center gap-2.5 rounded-md border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-[var(--bg-elevated)] font-[var(--font-mono)] text-[9px] text-[var(--text-muted)]">
                {toAssetUrl(currentTrack.artworkThumbPath) ? (
                  <img
                    src={toAssetUrl(currentTrack.artworkThumbPath) ?? undefined}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>--</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {currentTrack.title}
                </div>
                <div className="truncate text-[11px] text-[var(--text-muted)]">
                  {currentTrack.artistName ?? 'Unknown Artist'}
                </div>
              </div>
              <span className="tabular-nums font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]">
                {formatDuration(currentTrack.durationMs / 1000)}
              </span>
            </div>
          </div>
        )}

        <div className="mb-1.5 px-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
          All Tracks ({items.length})
        </div>

        {items.length === 0 ? (
          <p className="px-1 py-6 text-center text-xs text-[var(--text-muted)]">
            Queue is empty. Click a track to start playing.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {items.map((track, idx) => {
              const isCurrent = idx === currentIndex;
              return (
                <li
                  key={`${track.id}-${idx}`}
                  className={`flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors ${
                    isCurrent
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void jumpToIndex(idx)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div
                      className={`truncate text-xs ${
                        isCurrent ? 'font-medium text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {track.title}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">
                      {track.artistName ?? 'Unknown Artist'}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => void reorder(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label={`Move ${track.title} up`}
                      className="rounded px-1 py-0.5 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => void reorder(idx, idx + 1)}
                      disabled={idx === items.length - 1}
                      aria-label={`Move ${track.title} down`}
                      className="rounded px-1 py-0.5 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeItem(idx)}
                      aria-label={`Remove ${track.title}`}
                      className="rounded px-1 py-0.5 text-[10px] text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
