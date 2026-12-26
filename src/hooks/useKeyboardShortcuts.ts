import { useEffect } from 'react';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';

const SEEK_STEP_MS = 5000;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

/**
 * Global playback keyboard shortcuts:
 * - `Space`: play / pause
 * - `ArrowLeft` / `ArrowRight`: seek -5s / +5s
 * - `M`: mute toggle
 *
 * Strictly ignored while typing or interacting with form inputs / contentEditable elements.
 */
export function useKeyboardShortcuts() {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const player = usePlayerStore.getState();

      if (event.code === 'Space') {
        event.preventDefault();
        void player.togglePlayPause();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        const pos = usePlaybackClockStore.getState().positionMs;
        void player.seek(Math.max(0, pos - SEEK_STEP_MS));
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        const { positionMs, durationMs } = usePlaybackClockStore.getState();
        const nextPos = durationMs > 0 ? Math.min(durationMs, positionMs + SEEK_STEP_MS) : positionMs + SEEK_STEP_MS;
        void player.seek(nextPos);
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        void player.commitToggleMute();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
