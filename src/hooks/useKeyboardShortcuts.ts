import { useEffect } from 'react';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';

const SEEK_STEP_MS = 5000;
const VOLUME_STEP = 0.05;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

interface KeyboardShortcutOptions {
  onFocusSearch: () => void;
}

/**
 * Input-safe global keyboard shortcuts for Moss Desktop.
 * Strictly ignored while focus is inside `<input>`, `<textarea>`, `<select>`, or `contentEditable`.
 */
export function useKeyboardShortcuts({ onFocusSearch }: KeyboardShortcutOptions) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Allow Escape even if triggered in non-input overlays (context menu stops propagation first).
      if (event.key === 'Escape') {
        const player = usePlayerStore.getState();
        if (player.queueDrawerOpen) {
          event.preventDefault();
          player.setQueueDrawerOpen(false);
        } else if (player.nowPlayingOpen) {
          event.preventDefault();
          player.setNowPlayingOpen(false);
        }
        return;
      }

      if (isEditableTarget(event.target)) return;

      const lowerKey = event.key.toLowerCase();
      const player = usePlayerStore.getState();

      // Ctrl+K focuses search in Library.
      if ((event.ctrlKey || event.metaKey) && lowerKey === 'k') {
        event.preventDefault();
        onFocusSearch();
        return;
      }

      // Ctrl/Alt + ArrowUp/Down adjusts volume ±5% without hijacking plain scroll.
      if ((event.ctrlKey || event.altKey) && event.code === 'ArrowUp') {
        event.preventDefault();
        void player.commitVolume(player.volume + VOLUME_STEP);
        return;
      }
      if ((event.ctrlKey || event.altKey) && event.code === 'ArrowDown') {
        event.preventDefault();
        void player.commitVolume(player.volume - VOLUME_STEP);
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === '/') {
        event.preventDefault();
        onFocusSearch();
      } else if (event.code === 'Space') {
        event.preventDefault();
        void player.togglePlayPause();
      } else if (event.shiftKey && event.code === 'ArrowRight') {
        event.preventDefault();
        void player.next();
      } else if (event.shiftKey && event.code === 'ArrowLeft') {
        event.preventDefault();
        void player.previous();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        const pos = usePlaybackClockStore.getState().positionMs;
        void player.seek(Math.max(0, pos - SEEK_STEP_MS));
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        const { positionMs, durationMs } = usePlaybackClockStore.getState();
        const nextPos =
          durationMs > 0 ? Math.min(durationMs, positionMs + SEEK_STEP_MS) : positionMs + SEEK_STEP_MS;
        void player.seek(nextPos);
      } else if (lowerKey === 'n') {
        event.preventDefault();
        void player.next();
      } else if (lowerKey === 'p') {
        event.preventDefault();
        void player.previous();
      } else if (lowerKey === 'm') {
        event.preventDefault();
        void player.commitToggleMute();
      } else if (lowerKey === 's') {
        event.preventDefault();
        player.toggleShuffle();
      } else if (lowerKey === 'r') {
        event.preventDefault();
        player.cycleRepeatMode();
      } else if (lowerKey === 'l') {
        if (player.currentTrack) {
          event.preventDefault();
          void useFavouritesStore.getState().toggleFavourite(player.currentTrack.id);
        }
      } else if (lowerKey === 'f') {
        event.preventDefault();
        player.toggleNowPlaying();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onFocusSearch]);
}
