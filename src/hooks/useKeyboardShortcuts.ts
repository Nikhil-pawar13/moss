import { useEffect } from 'react';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';
import type { PanelId } from '@/types/music';

const SEEK_STEP_MS = 5000;
const VOLUME_STEP = 0.05;

export const PANEL_KEY_MAP: Readonly<Record<string, PanelId>> = {
  '1': 'home',
  '2': 'library',
  '3': 'albums',
  '4': 'artists',
  '5': 'playlists',
};

export interface ShortcutKeyInput {
  key: string;
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isEditable?: boolean;
}

export type ShortcutAction =
  | { type: 'none' }
  | { type: 'escape' }
  | { type: 'focus-search' }
  | { type: 'toggle-panel'; panel: PanelId }
  | { type: 'return-to-stage' }
  | { type: 'toggle-play' }
  | { type: 'seek-delta'; deltaMs: number }
  | { type: 'volume-delta'; delta: number }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'toggle-mute' }
  | { type: 'toggle-shuffle' }
  | { type: 'cycle-repeat' }
  | { type: 'toggle-favourite' };

/**
 * Pure shortcut resolver used by the global listener and unit tests.
 */
export function resolveShortcutAction(input: ShortcutKeyInput): ShortcutAction {
  const lowerKey = input.key.toLowerCase();
  const ctrl = Boolean(input.ctrlKey);
  const meta = Boolean(input.metaKey);
  const alt = Boolean(input.altKey);
  const shift = Boolean(input.shiftKey);

  if (input.key === 'Escape') {
    return { type: 'escape' };
  }

  // Strictly ignore all other shortcuts inside inputs, textareas, selects, or contentEditable.
  if (input.isEditable) {
    return { type: 'none' };
  }

  if ((ctrl || meta) && lowerKey === 'k') {
    return { type: 'focus-search' };
  }

  if ((ctrl || alt) && input.code === 'ArrowUp') {
    return { type: 'volume-delta', delta: VOLUME_STEP };
  }
  if ((ctrl || alt) && input.code === 'ArrowDown') {
    return { type: 'volume-delta', delta: -VOLUME_STEP };
  }

  if (ctrl || meta || alt) {
    return { type: 'none' };
  }

  const mappedPanel = PANEL_KEY_MAP[input.key];
  if (mappedPanel) {
    return { type: 'toggle-panel', panel: mappedPanel };
  }

  if (input.key === '/') return { type: 'focus-search' };
  if (input.code === 'Space') return { type: 'toggle-play' };
  if (shift && input.code === 'ArrowRight') return { type: 'next' };
  if (shift && input.code === 'ArrowLeft') return { type: 'previous' };
  if (input.code === 'ArrowLeft') return { type: 'seek-delta', deltaMs: -SEEK_STEP_MS };
  if (input.code === 'ArrowRight') return { type: 'seek-delta', deltaMs: SEEK_STEP_MS };
  if (lowerKey === 'n') return { type: 'next' };
  if (lowerKey === 'p') return { type: 'previous' };
  if (lowerKey === 'm') return { type: 'toggle-mute' };
  if (lowerKey === 's') return { type: 'toggle-shuffle' };
  if (lowerKey === 'r') return { type: 'cycle-repeat' };
  if (lowerKey === 'l') return { type: 'toggle-favourite' };
  if (lowerKey === 'f') return { type: 'return-to-stage' };

  return { type: 'none' };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

interface KeyboardShortcutOptions {
  activePanel: PanelId | null;
  soloMonitor?: boolean;
  onTogglePanel: (panel: PanelId) => void;
  onCloseActivePanel: () => void;
  onExitSoloMonitor?: () => void;
  onReturnToStage: () => void;
  onFocusSearch: () => void;
}

export function useKeyboardShortcuts({
  activePanel,
  soloMonitor = false,
  onTogglePanel,
  onCloseActivePanel,
  onExitSoloMonitor,
  onReturnToStage,
  onFocusSearch,
}: KeyboardShortcutOptions) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const action = resolveShortcutAction({
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        isEditable: isEditableTarget(event.target),
      });

      if (action.type === 'none') return;

      const player = usePlayerStore.getState();

      switch (action.type) {
        case 'escape':
          if (player.queueDrawerOpen) {
            event.preventDefault();
            player.setQueueDrawerOpen(false);
          } else if (activePanel !== null) {
            event.preventDefault();
            onCloseActivePanel();
          } else if (soloMonitor && onExitSoloMonitor) {
            event.preventDefault();
            onExitSoloMonitor();
          }
          break;
        case 'focus-search':
          event.preventDefault();
          onFocusSearch();
          break;
        case 'toggle-panel':
          event.preventDefault();
          onTogglePanel(action.panel);
          break;
        case 'return-to-stage':
          event.preventDefault();
          player.setQueueDrawerOpen(false);
          onReturnToStage();
          break;
        case 'toggle-play':
          event.preventDefault();
          void player.togglePlayPause();
          break;
        case 'seek-delta': {
          event.preventDefault();
          const { positionMs, durationMs } = usePlaybackClockStore.getState();
          const nextPos = Math.max(0, positionMs + action.deltaMs);
          void player.seek(durationMs > 0 ? Math.min(durationMs, nextPos) : nextPos);
          break;
        }
        case 'volume-delta':
          event.preventDefault();
          void player.commitVolume(player.volume + action.delta);
          break;
        case 'next':
          event.preventDefault();
          void player.next();
          break;
        case 'previous':
          event.preventDefault();
          void player.previous();
          break;
        case 'toggle-mute':
          event.preventDefault();
          void player.commitToggleMute();
          break;
        case 'toggle-shuffle':
          event.preventDefault();
          player.toggleShuffle();
          break;
        case 'cycle-repeat':
          event.preventDefault();
          player.cycleRepeatMode();
          break;
        case 'toggle-favourite':
          if (player.currentTrack) {
            event.preventDefault();
            void useFavouritesStore.getState().toggleFavourite(player.currentTrack.id);
          }
          break;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activePanel,
    soloMonitor,
    onTogglePanel,
    onCloseActivePanel,
    onExitSoloMonitor,
    onReturnToStage,
    onFocusSearch,
  ]);
}
