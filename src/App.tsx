import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useFavouritesStore } from '@/stores/favouritesStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import { usePlaylistStore } from '@/stores/playlistStore';
import { useSettingsStore } from '@/stores/settingsStore';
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
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<number | null>(null);
  const [searchFocusTick, setSearchFocusTick] = useState(0);

  const subscribeLibraryEvents = useLibraryStore((s) => s.subscribeToEvents);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const hydratePlayback = usePlayerStore((s) => s.hydrate);
  const subscribePlaybackEvents = usePlayerStore((s) => s.subscribeToEvents);
  const loadFavouriteIds = useFavouritesStore((s) => s.loadIds);
  const loadPlaylists = usePlaylistStore((s) => s.loadPlaylists);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);

  const handleFocusSearch = useCallback(() => {
    setActiveRoute('library');
    setSearchFocusTick((t) => t + 1);
  }, []);

  const handleGoToAlbum = useCallback((albumId: number) => {
    setSelectedAlbumId(albumId);
    setActiveRoute('albums');
  }, []);

  const handleGoToArtist = useCallback((artistId: number) => {
    setSelectedArtistId(artistId);
    setActiveRoute('artists');
  }, []);

  useKeyboardShortcuts({ onFocusSearch: handleFocusSearch });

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
    void loadFavouriteIds();
    void loadPlaylists();
    void hydrateSettings();

    return () => {
      active = false;
      disposeLibrary?.();
      disposePlayback?.();
    };
  }, [
    subscribeLibraryEvents,
    subscribePlaybackEvents,
    refreshAll,
    hydratePlayback,
    loadFavouriteIds,
    loadPlaylists,
    hydrateSettings,
  ]);

  function renderView() {
    switch (activeRoute) {
      case 'home':
        return (
          <HomeView
            onNavigate={setActiveRoute}
            onGoToAlbum={handleGoToAlbum}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'library':
        return (
          <LibraryView
            searchFocusTick={searchFocusTick}
            onGoToAlbum={handleGoToAlbum}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'albums':
        return (
          <AlbumsView
            initialAlbumId={selectedAlbumId}
            onClearInitialAlbum={() => setSelectedAlbumId(null)}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'artists':
        return (
          <ArtistsView
            initialArtistId={selectedArtistId}
            onClearInitialArtist={() => setSelectedArtistId(null)}
            onGoToAlbum={handleGoToAlbum}
          />
        );
      case 'playlists':
        return (
          <PlaylistsView onGoToAlbum={handleGoToAlbum} onGoToArtist={handleGoToArtist} />
        );
      case 'favourites':
        return (
          <FavouritesView onGoToAlbum={handleGoToAlbum} onGoToArtist={handleGoToArtist} />
        );
      case 'settings':
        return <SettingsView />;
    }
  }

  return (
    <AppShell
      activeRoute={activeRoute}
      onSelectRoute={setActiveRoute}
      onGoToAlbum={handleGoToAlbum}
      onGoToArtist={handleGoToArtist}
    >
      {renderView()}
    </AppShell>
  );
}
