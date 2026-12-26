import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, DEFAULT_STARTUP_PANEL } from '@/App';
import { PlayerBar } from '@/components/player/PlayerBar';
import {
  BARS_MAX_TOP,
  INNER_BOTTOM,
  INNER_LEFT,
  INNER_RIGHT,
  INNER_TOP,
  PixelRuinsStage,
  STAGE_H,
  STAGE_W,
  WAVE_AMP,
  WAVE_CENTER_Y,
} from '@/components/stage/PixelRuinsStage';
import { useLibraryStore } from '@/stores/libraryStore';
import { usePlayerStore } from '@/stores/playerStore';
import { usePlaylistStore } from '@/stores/playlistStore';
import { PlaylistsView } from '@/views/PlaylistsView';
import { StageView } from '@/views/StageView';
import type { PlaylistSummary, Track } from '@/types/music';

const SAMPLE_TRACK: Track = {
  id: 42,
  libraryRootId: 1,
  providerId: 'local',
  externalId: null,
  path: '/music/archangel.flac',
  title: 'Archangel',
  artistId: 1,
  artistName: 'Burial',
  albumId: 2,
  albumTitle: 'Untrue',
  trackNumber: 2,
  discNumber: 1,
  year: 2007,
  genre: 'Electronic',
  durationMs: 238000,
  sampleRate: 44100,
  bitrateKbps: 900,
  format: 'flac',
  artworkThumbPath: null,
  artworkLargePath: null,
  dominantHex: '#3A5894',
  accentHex: '#FF4E6B',
  replaygainTrackDb: null,
  lyricsPath: null,
  createdAt: 0,
};

const SAMPLE_PLAYLIST: PlaylistSummary = {
  id: 101,
  name: 'Late Night Dub',
  description: 'Sub-bass essentials',
  trackCount: 3,
  totalDurationMs: 612000,
  coverPaths: [],
  createdAt: 1,
  updatedAt: 1,
};

const SECOND_PLAYLIST: PlaylistSummary = {
  id: 102,
  name: 'Ambient Loops',
  description: null,
  trackCount: 1,
  totalDurationMs: 180000,
  coverPaths: [],
  createdAt: 2,
  updatedAt: 2,
};

interface CanvasFillCall {
  fillStyle: string;
  alpha: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function stubCanvas2D(): { calls: CanvasFillCall[] } {
  const calls: CanvasFillCall[] = [];
  let currentFill = '';
  let currentAlpha = 1;

  const ctx = {
    imageSmoothingEnabled: false,
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(val: string) {
      currentFill = val;
    },
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(val: number) {
      currentAlpha = val;
    },
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      calls.push({ fillStyle: currentFill, alpha: currentAlpha, x, y, w, h });
    }),
  } as unknown as CanvasRenderingContext2D;

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  return { calls };
}

describe('Phase 5.6–5.7 Layout, Navigation, Playlists & Visualizer', () => {
  let container: HTMLDivElement;
  let root: Root;
  let canvasStub: { calls: CanvasFillCall[] };
  let origResizeObserver: typeof ResizeObserver | undefined;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    origResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    canvasStub = stubCanvas2D();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    usePlayerStore.setState({
      currentTrack: SAMPLE_TRACK,
      status: 'playing',
      volume: 0.8,
      muted: false,
      repeatMode: 'off',
      shuffleEnabled: false,
      sourceContext: 'library',
      nowPlayingOpen: false,
      queueDrawerOpen: false,
      lastError: null,
    });

    useLibraryStore.setState({
      stats: { trackCount: 0, albumCount: 0, artistCount: 0, rootCount: 0 },
      albums: [],
    });

    usePlaylistStore.setState({
      playlists: [],
      activePlaylistId: null,
      activeItems: [],
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    if (origResizeObserver === undefined) {
      delete (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    } else {
      globalThis.ResizeObserver = origResizeObserver;
    }
    vi.restoreAllMocks();
  });

  it('defaults startup directly to full-view Home with no compact dialog mode or stat cards', () => {
    expect(DEFAULT_STARTUP_PANEL).toBe('home');

    act(() => {
      root.render(<App />);
    });

    const panel = container.querySelector('[data-testid="full-view-panel"]');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('aria-label')).toBe('HOME');
    expect(container.querySelector('.pixel-scrim')).toBeNull();
    expect(container.querySelector('[aria-label="Expand panel"]')).toBeNull();
    expect(container.querySelector('[aria-label="Compact panel"]')).toBeNull();
    expect(container.querySelector('[data-testid="track-module-bay"]')).toBeNull();

    // Large stat cards removed from HomeView.
    const statLabels = Array.from(container.querySelectorAll('button')).map((el) =>
      el.textContent?.trim(),
    );
    expect(statLabels).not.toContain('TRACKS');
    expect(statLabels).not.toContain('ALBUMS');
    expect(statLabels).not.toContain('ARTISTS');
  });

  it('hides bottom artwork on the Two-Bay Stage and shows Return to Stage button when a panel is active', () => {
    const onReturn = vi.fn();

    // Stage active (no panel / no solo monitor)
    act(() => {
      root.render(<PlayerBar showReturnToStageArt={false} onReturnToStage={onReturn} />);
    });
    expect(container.querySelector('[aria-label="Return to Stage"]')).toBeNull();
    expect(container.querySelector('[data-testid="playerbar-status-pip"]')).not.toBeNull();

    // Panel open or Solo Monitor active
    act(() => {
      root.render(<PlayerBar showReturnToStageArt={true} onReturnToStage={onReturn} />);
    });
    const returnBtn = container.querySelector(
      '[aria-label="Return to Stage"]',
    ) as HTMLButtonElement | null;
    expect(returnBtn).not.toBeNull();
    expect(container.querySelector('[data-testid="playerbar-status-pip"]')).toBeNull();
    expect(returnBtn?.getAttribute('title')).toBe('Return to Stage (Esc)');

    act(() => {
      returnBtn?.click();
    });
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('renders Track Module and Visual Monitor as separate sibling bays with square artwork frame and Solo toggle', () => {
    const onToggleSolo = vi.fn();

    act(() => {
      root.render(
        <StageView
          soloMonitor={false}
          onToggleSoloMonitor={onToggleSolo}
          occluded={false}
          onOpenPanel={vi.fn()}
          onGoToAlbum={vi.fn()}
          onGoToArtist={vi.fn()}
        />,
      );
    });

    const trackBay = container.querySelector('[data-testid="track-module-bay"]');
    const monitorBay = container.querySelector('[data-testid="visual-monitor-bay"]');
    const artworkFrame = container.querySelector(
      '[data-testid="stage-artwork-frame"]',
    ) as HTMLElement | null;

    expect(trackBay).not.toBeNull();
    expect(monitorBay).not.toBeNull();
    expect(trackBay?.contains(monitorBay)).toBe(false);
    expect(monitorBay?.contains(trackBay)).toBe(false);
    expect(trackBay?.parentElement).toBe(monitorBay?.parentElement);

    expect(artworkFrame?.style.aspectRatio).toBe('1 / 1');
    expect(artworkFrame?.style.maxHeight).toBe('min(360px, 48vh)');

    const soloBtn = monitorBay?.querySelector(
      '[aria-label="Expand solo monitor"]',
    ) as HTMLButtonElement | null;
    expect(soloBtn).not.toBeNull();
    act(() => {
      soloBtn?.click();
    });
    expect(onToggleSolo).toHaveBeenCalledTimes(1);

    // Solo Monitor hides the Left Bay entirely.
    act(() => {
      root.render(
        <StageView
          soloMonitor={true}
          onToggleSoloMonitor={onToggleSolo}
          occluded={false}
          onOpenPanel={vi.fn()}
          onGoToAlbum={vi.fn()}
          onGoToArtist={vi.fn()}
        />,
      );
    });
    expect(container.querySelector('[data-testid="track-module-bay"]')).toBeNull();
    expect(container.querySelector('[data-testid="visual-monitor-bay"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Restore two-bay stage"]')).not.toBeNull();
  });

  it('PlaylistsView defaults to first user playlist when present and falls back to Favourites when empty', () => {
    // Empty custom playlists -> Favourites selected
    act(() => {
      root.render(<PlaylistsView onClose={vi.fn()} />);
    });
    expect(
      container.querySelector('[data-testid="favourites-sidebar-item"]')?.getAttribute('aria-pressed'),
    ).toBe('true');

    // Unmount and remount with custom playlists -> first user playlist selected
    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    usePlaylistStore.setState({
      playlists: [SAMPLE_PLAYLIST, SECOND_PLAYLIST],
      activePlaylistId: null,
      activeItems: [],
      isLoading: false,
      error: null,
    });

    act(() => {
      root.render(<PlaylistsView onClose={vi.fn()} />);
    });
    expect(
      container
        .querySelector(`[data-testid="playlist-item-${SAMPLE_PLAYLIST.id}"]`)
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      container.querySelector('[data-testid="favourites-sidebar-item"]')?.getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('PlaylistsView collapses New Playlist inputs until + CREATE PLAYLIST is clicked and resets on Cancel or Escape', () => {
    act(() => {
      root.render(<PlaylistsView onClose={vi.fn()} />);
    });

    expect(container.querySelector('[data-testid="new-playlist-form"]')).toBeNull();
    const trigger = container.querySelector(
      '[data-testid="create-playlist-trigger"]',
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();

    // Expand form and verify Name input is focused.
    act(() => {
      trigger?.click();
    });
    const form = container.querySelector('[data-testid="new-playlist-form"]');
    const nameInput = container.querySelector(
      'input[aria-label="New playlist name"]',
    ) as HTMLInputElement | null;
    expect(form).not.toBeNull();
    expect(document.activeElement).toBe(nameInput);

    // Cancel collapses back to trigger.
    const cancelBtn = Array.from(form?.querySelectorAll('button') ?? []).find(
      (b) => b.textContent?.trim() === 'Cancel',
    );
    act(() => {
      cancelBtn?.click();
    });
    expect(container.querySelector('[data-testid="new-playlist-form"]')).toBeNull();

    // Re-open and press Escape to collapse.
    act(() => {
      (
        container.querySelector('[data-testid="create-playlist-trigger"]') as HTMLButtonElement | null
      )?.click();
    });
    const reopenedForm = container.querySelector('[data-testid="new-playlist-form"]');
    expect(reopenedForm).not.toBeNull();
    act(() => {
      reopenedForm?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[data-testid="new-playlist-form"]')).toBeNull();
  });

  it('PixelRuinsStage uses full-frame 320x180 geometry with uniform #0A0A0C clear and no horizon strip in bars/matrix/wave', () => {
    expect(STAGE_W).toBe(320);
    expect(STAGE_H).toBe(180);
    expect(INNER_LEFT).toBe(6);
    expect(INNER_RIGHT).toBe(314);
    expect(INNER_TOP).toBe(6);
    expect(INNER_BOTTOM).toBe(174);
    expect(BARS_MAX_TOP).toBe(10);
    expect(WAVE_CENTER_Y).toBe(90);
    expect(WAVE_AMP).toBe(74);

    for (const mode of ['bars', 'matrix', 'wave'] as const) {
      canvasStub.calls.length = 0;
      act(() => {
        root.render(
          <PixelRuinsStage
            mode={mode}
            onChangeMode={vi.fn()}
            isPlaying={false}
            occluded={false}
            soloMonitor={false}
            onToggleSoloMonitor={vi.fn()}
          />,
        );
      });

      expect(canvasStub.calls.length).toBeGreaterThan(0);
      // First draw call clears full 320x180 to flat #0A0A0C.
      expect(canvasStub.calls[0]).toMatchObject({
        fillStyle: '#0A0A0C',
        alpha: 1,
        x: 0,
        y: 0,
        w: 320,
        h: 180,
      });
      // No full-width horizon stripe or bottom anchor strip painted over the background.
      const strayFullWidthBars = canvasStub.calls.slice(1).filter((c) => c.w >= 318);
      expect(strayFullWidthBars).toHaveLength(0);
    }
  });
});
