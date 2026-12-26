import { beforeEach, describe, expect, it } from 'vitest';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { usePlayerStore } from '@/stores/playerStore';
import { useQueueStore } from '@/stores/queueStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { Track } from '@/types/music';

const SAMPLE_TRACK: Track = {
  id: 1,
  libraryRootId: 1,
  providerId: 'local',
  externalId: null,
  path: '/music/archangel.flac',
  title: 'Archangel',
  artistId: 1,
  artistName: 'Burial',
  albumId: 1,
  albumTitle: 'Untrue',
  trackNumber: 1,
  discNumber: 1,
  year: 2007,
  genre: 'Electronic',
  durationMs: 238000,
  sampleRate: 44100,
  bitrateKbps: 900,
  format: 'flac',
  artworkThumbPath: null,
  artworkLargePath: null,
  dominantHex: null,
  accentHex: null,
  replaygainTrackDb: -4.2,
  lyricsPath: null,
  createdAt: 0,
};

describe('Zustand stores initialization and transitions', () => {
  beforeEach(() => {
    usePlayerStore.setState({
      currentTrack: null,
      status: 'stopped',
      volume: 1,
      muted: false,
      repeatMode: 'off',
      shuffleEnabled: false,
      nowPlayingOpen: false,
    });
    usePlaybackClockStore.getState().resetClock();
    useQueueStore.getState().clear();
    useLibraryStore.setState({
      roots: [],
      tracks: [],
      searchQuery: '',
      isLoading: false,
      error: null,
    });
    useSettingsStore.setState({
      appInfo: null,
      settings: {},
      ipcAvailable: false,
      isLoading: false,
      isSaving: false,
      error: null,
      lastSavedKey: null,
    });
  });

  it('initializes playerStore cleanly and clamps volume', () => {
    const store = usePlayerStore.getState();
    expect(store.status).toBe('stopped');
    expect(store.volume).toBe(1);
    expect(store.repeatMode).toBe('off');
    expect(store.nowPlayingOpen).toBe(false);

    store.setVolume(1.5);
    expect(usePlayerStore.getState().volume).toBe(1);

    store.setVolume(-0.2);
    expect(usePlayerStore.getState().volume).toBe(0);

    store.cycleRepeatMode();
    expect(usePlayerStore.getState().repeatMode).toBe('all');
    store.cycleRepeatMode();
    expect(usePlayerStore.getState().repeatMode).toBe('one');
    store.cycleRepeatMode();
    expect(usePlayerStore.getState().repeatMode).toBe('off');

    store.toggleNowPlaying();
    expect(usePlayerStore.getState().nowPlayingOpen).toBe(true);
  });

  it('keeps playbackClockStore isolated and normalized', () => {
    const clock = usePlaybackClockStore.getState();
    expect(clock.positionMs).toBe(0);
    expect(clock.durationMs).toBe(0);

    clock.setPositionMs(12345.8);
    clock.setDurationMs(238000);
    expect(usePlaybackClockStore.getState().positionMs).toBe(12345);
    expect(usePlaybackClockStore.getState().durationMs).toBe(238000);

    clock.setPositionMs(-50);
    expect(usePlaybackClockStore.getState().positionMs).toBe(0);

    clock.resetClock();
    expect(usePlaybackClockStore.getState().positionMs).toBe(0);
    expect(usePlaybackClockStore.getState().durationMs).toBe(0);
  });

  it('manages queueStore items and currentIndex safely', () => {
    const queue = useQueueStore.getState();
    expect(queue.items).toEqual([]);
    expect(queue.currentIndex).toBe(-1);

    queue.enqueue(SAMPLE_TRACK);
    expect(useQueueStore.getState().items).toHaveLength(1);
    expect(useQueueStore.getState().currentIndex).toBe(0);

    queue.removeAt(0);
    expect(useQueueStore.getState().items).toHaveLength(0);
    expect(useQueueStore.getState().currentIndex).toBe(-1);
  });

  it('initializes libraryStore and settingsStore cleanly without Tauri runtime', async () => {
    expect(useLibraryStore.getState().roots).toEqual([]);
    expect(useLibraryStore.getState().tracks).toEqual([]);

    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().ipcAvailable).toBe(false);
    expect(useSettingsStore.getState().error).toBeNull();
    expect(useSettingsStore.getState().isLoading).toBe(false);
  });

  it('isolates playbackClockStore updates from playerStore and libraryStore subscribers', () => {
    let playerNotifications = 0;
    let libraryNotifications = 0;
    let clockNotifications = 0;

    const unsubPlayer = usePlayerStore.subscribe(() => {
      playerNotifications += 1;
    });
    const unsubLibrary = useLibraryStore.subscribe(() => {
      libraryNotifications += 1;
    });
    const unsubClock = usePlaybackClockStore.subscribe(() => {
      clockNotifications += 1;
    });

    usePlaybackClockStore.getState().setClock(250, 180000);
    usePlaybackClockStore.getState().setClock(500, 180000);
    usePlaybackClockStore.getState().setPositionMs(750);

    unsubPlayer();
    unsubLibrary();
    unsubClock();

    expect(clockNotifications).toBe(3);
    expect(playerNotifications).toBe(0);
    expect(libraryNotifications).toBe(0);
  });
});
