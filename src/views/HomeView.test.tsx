import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MostPlayedTrack, Track } from '@/types/music';

const SAMPLE_TRACKS: Track[] = [1, 2, 3, 4, 5].map((n) => ({
  id: n,
  libraryRootId: 1,
  providerId: 'local',
  externalId: null,
  path: `/music/track-${n}.flac`,
  title: `Track ${n}`,
  artistId: n,
  artistName: `Artist ${n}`,
  albumId: n,
  albumTitle: `Album ${n}`,
  trackNumber: n,
  discNumber: 1,
  year: 2024,
  genre: 'Electronic',
  durationMs: 180000 + n * 1000,
  sampleRate: 44100,
  bitrateKbps: 900,
  format: 'flac',
  artworkThumbPath: null,
  artworkLargePath: null,
  dominantHex: null,
  accentHex: null,
  replaygainTrackDb: null,
  lyricsPath: null,
  createdAt: 100 + n,
}));

const MOST_PLAYED: MostPlayedTrack[] = SAMPLE_TRACKS.map((track, idx) => ({
  track,
  playCount: 10 - idx,
  lastPlayedAt: 200 + idx,
}));

vi.mock('@/lib/ipc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ipc')>();
  return {
    ...actual,
    isTauriRuntime: () => true,
    getTracks: vi.fn(async () => SAMPLE_TRACKS),
    getHomeRecommendations: vi.fn(async () => SAMPLE_TRACKS),
    getRecentlyPlayed: vi.fn(async () => SAMPLE_TRACKS),
    getMostPlayed: vi.fn(async () => MOST_PLAYED),
    getLibraryStats: vi.fn(async () => ({
      trackCount: 5,
      albumCount: 5,
      artistCount: 5,
      rootCount: 1,
    })),
    getAlbums: vi.fn(async () => []),
    getArtists: vi.fn(async () => []),
    getLibraryRoots: vi.fn(async () => []),
    listPlaylists: vi.fn(async () => []),
  };
});

import { useLibraryStore } from '@/stores/libraryStore';
import { HomeView } from '@/views/HomeView';

async function flushAsync() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('Phase 6.3 HomeView spacious layout', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    useLibraryStore.setState({
      stats: { trackCount: 5, albumCount: 5, artistCount: 5, rootCount: 1 },
      albums: [],
      tracks: SAMPLE_TRACKS,
      refreshAll: vi.fn(async () => {}),
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.clearAllMocks();
  });

  it('renders horizontal recently-added track cards, bounded scrollable lists, and removes Quick Jump', async () => {
    act(() => {
      root.render(<HomeView onClose={vi.fn()} onOpenPanel={vi.fn()} />);
    });
    await flushAsync();

    // 1. Recently Added exact-fit horizontal cards strip + page steppers
    expect(container.textContent).toContain('RECENTLY ADDED // TRACKS');
    const strip = container.querySelector(
      '[data-testid="home-recently-added-strip"]',
    ) as HTMLDivElement | null;
    expect(strip).not.toBeNull();
    expect(strip?.className).toContain('recent-strip-row');
    expect(strip?.parentElement?.className).toContain('recent-strip-container');
    const cards = strip?.querySelectorAll('[data-testid="home-recent-track-card"]') ?? [];
    expect(cards.length).toBe(5);
    expect(cards[0].className).toContain('recent-strip-card');
    expect(cards[0].textContent).not.toContain('NO COVER ART');

    const prevBtn = container.querySelector(
      '[data-testid="recent-strip-prev"]',
    ) as HTMLButtonElement | null;
    const nextBtn = container.querySelector(
      '[data-testid="recent-strip-next"]',
    ) as HTMLButtonElement | null;
    expect(prevBtn).not.toBeNull();
    expect(nextBtn).not.toBeNull();
    expect(prevBtn?.disabled).toBe(true);
    expect(nextBtn?.disabled).toBe(true);

    // Simulate horizontal overflow and verify stepper enables and scrolls by clientWidth + 16.
    const scrollBySpy = vi.fn();
    Object.defineProperty(strip!, 'scrollWidth', { value: 1600, configurable: true });
    Object.defineProperty(strip!, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(strip!, 'scrollLeft', { value: 0, writable: true, configurable: true });
    strip!.scrollBy = scrollBySpy;
    act(() => {
      strip!.dispatchEvent(new Event('scroll'));
    });
    expect(prevBtn?.disabled).toBe(true);
    expect(nextBtn?.disabled).toBe(false);
    act(() => {
      nextBtn?.click();
    });
    expect(scrollBySpy).toHaveBeenCalledWith({ left: 816, behavior: 'smooth' });

    // 2. Bounded scrollable lists for Recommended, Recently Played, and Most Played
    for (const id of [
      'home-recommended-list',
      'home-recent-played-list',
      'home-most-played-list',
    ]) {
      const list = container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
      expect(list).not.toBeNull();
      expect(list?.className).toContain('overflow-y-auto');
      expect(list?.style.maxHeight).toBe('236px');
      expect(list?.style.overscrollBehavior).toBe('auto');
    }

    // 3. Quick Jump removed & bottom ending dotted rule present
    expect(container.textContent).not.toContain('QUICK JUMP');
    expect(container.querySelector('[data-testid="home-end-rule"]')).not.toBeNull();

    // 4. Clicking card options button opens portaled TrackContextMenu in document.body
    const cardMenuBtn = cards[0].querySelector(
      'button[aria-label="More actions for Track 1"]',
    ) as HTMLButtonElement | null;
    expect(cardMenuBtn).not.toBeNull();
    await act(async () => {
      cardMenuBtn?.click();
      await Promise.resolve();
    });
    const menu = document.body.querySelector('[data-testid="track-context-menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.parentElement).toBe(document.body);
  });

  it('keeps the empty-library CTA when trackCount is zero', async () => {
    useLibraryStore.setState({
      stats: { trackCount: 0, albumCount: 0, artistCount: 0, rootCount: 0 },
    });

    act(() => {
      root.render(<HomeView onClose={vi.fn()} onOpenPanel={vi.fn()} />);
    });
    await flushAsync();

    expect(container.textContent).toContain('Your library is empty');
    expect(container.textContent).toContain('Add Music Folder');
  });
});
