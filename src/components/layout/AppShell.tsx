import type { ReactNode } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { PlayerBar } from '@/components/player/PlayerBar';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { usePlayerStore } from '@/stores/playerStore';
import { NowPlayingView } from '@/views/NowPlayingView';
import type { NavRoute } from '@/types/music';

interface AppShellProps {
  activeRoute: NavRoute;
  onSelectRoute: (route: NavRoute) => void;
  children: ReactNode;
}

export function AppShell({ activeRoute, onSelectRoute, children }: AppShellProps) {
  const nowPlayingOpen = usePlayerStore((s) => s.nowPlayingOpen);
  const queueDrawerOpen = usePlayerStore((s) => s.queueDrawerOpen);
  const setNowPlayingOpen = usePlayerStore((s) => s.setNowPlayingOpen);
  const setQueueDrawerOpen = usePlayerStore((s) => s.setQueueDrawerOpen);

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-base)] text-[var(--text-primary)]">
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Sidebar activeRoute={activeRoute} onSelectRoute={onSelectRoute} />
        <main className="min-w-0 flex-1 overflow-y-auto bg-[var(--bg-base)] p-8">
          {children}
        </main>
        {queueDrawerOpen && <QueueDrawer onClose={() => setQueueDrawerOpen(false)} />}
        {nowPlayingOpen && <NowPlayingView onClose={() => setNowPlayingOpen(false)} />}
      </div>
      <PlayerBar />
    </div>
  );
}
