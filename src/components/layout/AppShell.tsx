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
  onGoToAlbum?: (albumId: number) => void;
  onGoToArtist?: (artistId: number) => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  onSelectRoute,
  onGoToAlbum,
  onGoToArtist,
  children,
}: AppShellProps) {
  const nowPlayingOpen = usePlayerStore((s) => s.nowPlayingOpen);
  const queueDrawerOpen = usePlayerStore((s) => s.queueDrawerOpen);
  const setNowPlayingOpen = usePlayerStore((s) => s.setNowPlayingOpen);
  const setQueueDrawerOpen = usePlayerStore((s) => s.setQueueDrawerOpen);

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-base)] text-[var(--text-primary)]">
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Sidebar activeRoute={activeRoute} onSelectRoute={onSelectRoute} />
        <main className="bg-pixel-grid min-w-0 flex-1 overflow-y-auto bg-[var(--bg-base)] p-8">
          {children}
        </main>
        {queueDrawerOpen && (
          <div className={nowPlayingOpen ? 'fixed bottom-0 right-0 top-[53px] z-40' : 'flex h-full'}>
            <QueueDrawer onClose={() => setQueueDrawerOpen(false)} />
          </div>
        )}
        {nowPlayingOpen && (
          <NowPlayingView
            onClose={() => setNowPlayingOpen(false)}
            onGoToAlbum={onGoToAlbum}
            onGoToArtist={onGoToArtist}
          />
        )}
      </div>
      {!nowPlayingOpen && <PlayerBar />}
    </div>
  );
}
