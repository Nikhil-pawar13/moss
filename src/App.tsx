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
import { HomeView } from '@/views/HomeView';
import { LibraryView } from '@/views/LibraryView';
import { PlaylistsView } from '@/views/PlaylistsView';
import { SettingsView } from '@/views/SettingsView';
import { StageView } from '@/views/StageView';
import type { PanelId } from '@/types/music';

export const DEFAULT_STARTUP_PANEL: PanelId = 'home';

export function App() {
  const [activePanel, setActivePanel] = useState<PanelId | null>(DEFAULT_STARTUP_PANEL);
  const [soloMonitor, setSoloMonitor] = useState(false);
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

  const handleTogglePanel = useCallback((panel: PanelId) => {
    setActivePanel((prev) => (prev === panel ? null : panel));
  }, []);

  const handleOpenPanel = useCallback((panel: PanelId) => {
    setActivePanel(panel);
  }, []);

  const handleClosePanel = useCallback(() => {
    setActivePanel(null);
  }, []);

  const handleReturnToStage = useCallback(() => {
    setActivePanel(null);
    setSoloMonitor(false);
  }, []);

  const handleFocusSearch = useCallback(() => {
    setActivePanel('library');
    setSearchFocusTick((t) => t + 1);
  }, []);

  const handleGoToAlbum = useCallback((albumId: number) => {
    setSelectedAlbumId(albumId);
    setActivePanel('albums');
  }, []);

  const handleGoToArtist = useCallback((artistId: number) => {
    setSelectedArtistId(artistId);
    setActivePanel('artists');
  }, []);

  useKeyboardShortcuts({
    activePanel,
    soloMonitor,
    onTogglePanel: handleTogglePanel,
    onCloseActivePanel: handleClosePanel,
    onExitSoloMonitor: () => setSoloMonitor(false),
    onReturnToStage: handleReturnToStage,
    onFocusSearch: handleFocusSearch,
  });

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

  function renderPanel() {
    switch (activePanel) {
      case 'home':
        return (
          <HomeView
            onClose={handleClosePanel}
            onOpenPanel={handleOpenPanel}
            onGoToAlbum={handleGoToAlbum}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'library':
        return (
          <LibraryView
            onClose={handleClosePanel}
            searchFocusTick={searchFocusTick}
            onGoToAlbum={handleGoToAlbum}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'albums':
        return (
          <AlbumsView
            onClose={handleClosePanel}
            initialAlbumId={selectedAlbumId}
            onClearInitialAlbum={() => setSelectedAlbumId(null)}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'artists':
        return (
          <ArtistsView
            onClose={handleClosePanel}
            initialArtistId={selectedArtistId}
            onClearInitialArtist={() => setSelectedArtistId(null)}
            onGoToAlbum={handleGoToAlbum}
          />
        );
      case 'playlists':
        return (
          <PlaylistsView
            onClose={handleClosePanel}
            onGoToAlbum={handleGoToAlbum}
            onGoToArtist={handleGoToArtist}
          />
        );
      case 'settings':
        return <SettingsView onClose={handleClosePanel} />;
      case null:
        return null;
    }
  }

  return (
    <AppShell
      activePanel={activePanel}
      soloMonitor={soloMonitor}
      onTogglePanel={handleTogglePanel}
      onReturnToStage={handleReturnToStage}
      onFocusSearch={handleFocusSearch}
      onGoToAlbum={handleGoToAlbum}
      onGoToArtist={handleGoToArtist}
      stageNode={
        <StageView
          soloMonitor={soloMonitor}
          onToggleSoloMonitor={() => setSoloMonitor((prev) => !prev)}
          occluded={activePanel !== null}
          onOpenPanel={handleOpenPanel}
          onGoToAlbum={handleGoToAlbum}
          onGoToArtist={handleGoToArtist}
        />
      }
      activePanelNode={renderPanel()}
    />
  );
}
