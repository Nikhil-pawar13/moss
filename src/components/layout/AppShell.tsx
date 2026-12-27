import type { ReactNode } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { TopBar } from '@/components/layout/TopBar';
import { PlayerBar } from '@/components/player/PlayerBar';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { isTauriRuntime } from '@/lib/ipc';
import { usePlayerStore } from '@/stores/playerStore';
import type { PanelId } from '@/types/music';

type ResizeDirection =
  | 'North'
  | 'South'
  | 'East'
  | 'West'
  | 'NorthEast'
  | 'NorthWest'
  | 'SouthEast'
  | 'SouthWest';

interface AppShellProps {
  activePanel: PanelId | null;
  soloMonitor: boolean;
  onTogglePanel: (panel: PanelId) => void;
  onReturnToStage: () => void;
  onFocusSearch: () => void;
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
  stageNode: ReactNode;
  activePanelNode: ReactNode | null;
}

const RESIZE_HANDLES: ReadonlyArray<{ direction: ResizeDirection; className: string }> = [
  { direction: 'North', className: 'top-0 left-2 right-2 h-[4px] cursor-n-resize' },
  { direction: 'South', className: 'bottom-0 left-2 right-2 h-[4px] cursor-s-resize' },
  { direction: 'West', className: 'top-2 bottom-2 left-0 w-[4px] cursor-w-resize' },
  { direction: 'East', className: 'top-2 bottom-2 right-0 w-[4px] cursor-e-resize' },
  { direction: 'NorthWest', className: 'top-0 left-0 h-[8px] w-[8px] cursor-nw-resize' },
  { direction: 'NorthEast', className: 'top-0 right-0 h-[8px] w-[8px] cursor-ne-resize' },
  { direction: 'SouthWest', className: 'bottom-0 left-0 h-[8px] w-[8px] cursor-sw-resize' },
  { direction: 'SouthEast', className: 'bottom-0 right-0 h-[8px] w-[8px] cursor-se-resize' },
];

export function AppShell({
  activePanel,
  soloMonitor,
  onTogglePanel,
  onReturnToStage,
  onFocusSearch,
  onGoToAlbum,
  onGoToArtist,
  stageNode,
  activePanelNode,
}: AppShellProps) {
  const queueDrawerOpen = usePlayerStore((s) => s.queueDrawerOpen);
  const setQueueDrawerOpen = usePlayerStore((s) => s.setQueueDrawerOpen);

  const showReturnToStageArt = activePanel !== null || soloMonitor;

  const startResize = (direction: ResizeDirection) => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow().startResizeDragging(direction);
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-base)] text-[var(--text-primary)]">
      {/* Invisible 4px edge/corner resize strips for frameless Linux X11/Wayland resizing */}
      {RESIZE_HANDLES.map(({ direction, className }) => (
        <div
          key={direction}
          aria-hidden="true"
          onMouseDown={(e) => {
            if (e.button === 0) startResize(direction);
          }}
          className={`fixed z-[60] ${className}`}
        />
      ))}

      {/* Frameless symmetrical 44px TopBar */}
      <TopBar
        activePanel={activePanel}
        onTogglePanel={onTogglePanel}
        onReturnToStage={onReturnToStage}
        onFocusSearch={onFocusSearch}
      />

      {/* Middle Viewport: Exclusive Full-View Section Panel OR Separated Two-Bay Stage + QueueDrawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {activePanel !== null ? activePanelNode : stageNode}
        </main>

        {queueDrawerOpen && <QueueDrawer onClose={() => setQueueDrawerOpen(false)} />}
      </div>

      {/* Permanent uncovered 80px Transport Deck */}
      <PlayerBar
        showReturnToStageArt={showReturnToStageArt}
        onReturnToStage={onReturnToStage}
        onGoToAlbum={onGoToAlbum}
        onGoToArtist={onGoToArtist}
      />
    </div>
  );
}
