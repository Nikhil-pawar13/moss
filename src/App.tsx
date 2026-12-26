import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useLibraryStore } from '@/stores/libraryStore';
import { AlbumsView } from '@/views/AlbumsView';
import { ArtistsView } from '@/views/ArtistsView';
import { FavouritesView } from '@/views/FavouritesView';
import { HomeView } from '@/views/HomeView';
import { LibraryView } from '@/views/LibraryView';
import { PlaylistsView } from '@/views/PlaylistsView';
import { SettingsView } from '@/views/SettingsView';
import type { NavRoute } from '@/types/music';

export function App() {
  const [activeRoute, setActiveRoute] = useState<NavRoute>('home');
  const subscribeToEvents = useLibraryStore((s) => s.subscribeToEvents);
  const refreshAll = useLibraryStore((s) => s.refreshAll);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let active = true;

    void subscribeToEvents().then((unlisten) => {
      if (active) {
        dispose = unlisten;
      } else {
        unlisten();
      }
    });
    void refreshAll();

    return () => {
      active = false;
      dispose?.();
    };
  }, [subscribeToEvents, refreshAll]);

  function renderView() {
    switch (activeRoute) {
      case 'home':
        return <HomeView onNavigate={setActiveRoute} />;
      case 'library':
        return <LibraryView />;
      case 'albums':
        return <AlbumsView />;
      case 'artists':
        return <ArtistsView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'favourites':
        return <FavouritesView />;
      case 'settings':
        return <SettingsView />;
    }
  }

  return (
    <AppShell activeRoute={activeRoute} onSelectRoute={setActiveRoute}>
      {renderView()}
    </AppShell>
  );
}
