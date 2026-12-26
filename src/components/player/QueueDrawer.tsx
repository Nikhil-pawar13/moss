import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  DiscIcon,
  TrashIcon,
} from '@/components/icons/PixelIcons';
import { formatDuration } from '@/lib/format';
import { toAssetUrl } from '@/lib/ipc';
import { useQueueStore } from '@/stores/queueStore';

interface QueueDrawerProps {
  onClose: () => void;
}

/**
 * Right-docked queue drawer mounted strictly between the 44px TopBar and 80px Transport Deck.
 */
export function QueueDrawer({ onClose }: QueueDrawerProps) {
  const items = useQueueStore((s) => s.items);
  const currentIndex = useQueueStore((s) => s.currentIndex);
  const jumpToIndex = useQueueStore((s) => s.jumpToIndex);
  const removeItem = useQueueStore((s) => s.removeItem);
  const reorder = useQueueStore((s) => s.reorder);
  const clearAll = useQueueStore((s) => s.clearAll);

  const currentTrack = currentIndex >= 0 ? items[currentIndex] : undefined;
  const currentThumb = toAssetUrl(currentTrack?.artworkThumbPath);

  return (
    <aside
      aria-label="Play queue"
      className="z-30 flex h-full w-80 shrink-0 flex-col border-l-2 border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div
        className="flex shrink-0 items-center justify-between border-b-2 border-[var(--border-subtle)] bg-[var(--bg-base)] px-4"
        style={{ height: 'var(--panel-header-height)' }}
      >
        <div className="flex items-center gap-2">
          <h2 className="font-pixel text-[10px] uppercase text-[var(--text-primary)]">QUEUE</h2>
          <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
            [{items.length}]
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void clearAll()}
            disabled={items.length === 0}
            aria-label="Clear queue"
            title="Clear Queue"
            className="pixel-btn h-7 px-2 text-[10px]"
          >
            <TrashIcon size={11} />
            <span className="font-mono-tech uppercase">Clear</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close queue"
            title="Close (Esc)"
            className="pixel-btn h-7 w-7 p-0"
          >
            <CloseIcon size={11} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {currentTrack && (
          <div className="mb-4">
            <div className="mb-1.5 px-1 font-pixel text-[9px] uppercase text-[var(--text-muted)]">
              ACTIVE
            </div>
            <div className="pixel-frame pixel-reticle flex items-center gap-2.5 border-[var(--accent-primary)] bg-[var(--accent-soft)] p-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                {currentThumb ? (
                  <img src={currentThumb} alt="" className="h-full w-full object-cover" />
                ) : (
                  <DiscIcon size={16} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {currentTrack.title}
                </div>
                <div className="truncate text-[11px] text-[var(--text-secondary)]">
                  {currentTrack.artistName ?? 'Unknown Artist'}
                </div>
              </div>
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                {formatDuration(currentTrack.durationMs / 1000)}
              </span>
            </div>
          </div>
        )}

        <div className="mb-1.5 px-1 font-pixel text-[9px] uppercase text-[var(--text-muted)]">
          UP NEXT // {items.length}
        </div>

        {items.length === 0 ? (
          <p className="border-2 border-dashed border-[var(--border-subtle)] px-3 py-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
            Queue empty.
          </p>
        ) : (
          <ul className="pixel-frame divide-y divide-[var(--border-subtle)] bg-[var(--bg-base)]">
            {items.map((track, idx) => {
              const isCurrent = idx === currentIndex;
              return (
                <li
                  key={`${track.id}-${idx}`}
                  className={`flex items-center gap-2 px-2.5 py-2 transition-colors ${
                    isCurrent
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void jumpToIndex(idx)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div
                      className={`truncate text-xs ${
                        isCurrent
                          ? 'font-medium text-[var(--accent-primary)]'
                          : 'text-[var(--text-primary)]'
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
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                    >
                      <ArrowUpIcon size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void reorder(idx, idx + 1)}
                      disabled={idx === items.length - 1}
                      aria-label={`Move ${track.title} down`}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                    >
                      <ArrowDownIcon size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeItem(idx)}
                      aria-label={`Remove ${track.title}`}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                    >
                      <CloseIcon size={11} />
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
