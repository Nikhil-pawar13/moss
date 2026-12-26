import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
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
  const subscribeLibraryEvents = useLibraryStore((s) => s.subscribeToEvents);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const hydratePlayback = usePlayerStore((s) => s.hydrate);
  const subscribePlaybackEvents = usePlayerStore((s) => s.subscribeToEvents);

  useKeyboardShortcuts();

  useEffect(() => {
    let disposeLibrary: (() => void) | undefined;
    let disposePlayback: (() => void) | undefined;
    let active = true;

    void subscribeLibraryEvents().then((unlisten) => {
      if (active) disposeLibrary = unlisten;
      else unlisten();
    });
    void subscribePlaybackEvents().then((unlisten) => {
      if (active) disposePlayback = unlisten;
      else unlisten();
    });

    void refreshAll();
    void hydratePlayback();

    return () => {
      active = false;
      disposeLibrary?.();
      disposePlayback?.();
    };
  }, [subscribeLibraryEvents, subscribePlaybackEvents, refreshAll, hydratePlayback]);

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
