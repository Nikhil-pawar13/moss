import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  AlbumsIcon,
  ArtistsIcon,
  CloseIcon,
  HomeIcon,
  LibraryIcon,
  MaximizeIcon,
  MinimizeIcon,
  PlaylistsIcon,
  RestoreIcon,
  SearchIcon,
  SettingsIcon,
} from '@/components/icons/PixelIcons';
import { isTauriRuntime } from '@/lib/ipc';
import type { PanelId } from '@/types/music';

interface TopBarProps {
  activePanel: PanelId | null;
  onTogglePanel: (panel: PanelId) => void;
  onReturnToStage: () => void;
  onFocusSearch: () => void;
}

const CENTER_TABS: ReadonlyArray<{
  id: Exclude<PanelId, 'settings'>;
  keyNum: string;
  label: string;
  Icon: typeof HomeIcon;
}> = [
  { id: 'home', keyNum: '1', label: 'Home', Icon: HomeIcon },
  { id: 'library', keyNum: '2', label: 'Library', Icon: LibraryIcon },
  { id: 'albums', keyNum: '3', label: 'Albums', Icon: AlbumsIcon },
  { id: 'artists', keyNum: '4', label: 'Artists', Icon: ArtistsIcon },
  { id: 'playlists', keyNum: '5', label: 'Playlists', Icon: PlaylistsIcon },
];

export function TopBar({
  activePanel,
  onTogglePanel,
  onReturnToStage,
  onFocusSearch,
}: TopBarProps) {
  const navContainerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [needle, setNeedle] = useState<{ x: number; width: number; visible: boolean }>({
    x: 0,
    width: 0,
    visible: false,
  });
  const [isMaximized, setIsMaximized] = useState(false);

  // Reflect live window maximized state when running under Tauri.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let active = true;

    const syncMax = async () => {
      try {
        const maxed = await win.isMaximized();
        if (active) setIsMaximized(maxed);
      } catch {
        // Ignore if window state cannot be queried transiently.
      }
    };

    void syncMax();
    void win
      .onResized(() => {
        void syncMax();
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  // Measure active center nav trigger and slide pixel needle underneath.
  useLayoutEffect(() => {
    const updateNeedle = () => {
      if (!activePanel || activePanel === 'settings') {
        setNeedle((prev) => ({ ...prev, visible: false }));
        return;
      }
      const btn = tabRefs.current[activePanel];
      if (!btn) {
        setNeedle((prev) => ({ ...prev, visible: false }));
        return;
      }
      setNeedle({
        x: btn.offsetLeft,
        width: btn.offsetWidth,
        visible: true,
      });
    };

    updateNeedle();
    const container = navContainerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(updateNeedle);
    ro.observe(container);
    return () => ro.disconnect();
  }, [activePanel]);

  const handleToggleMaximize = () => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow().toggleMaximize();
  };

  const handleMinimize = () => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow().minimize();
  };

  const handleClose = () => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow().close();
  };

  return (
    <header
      aria-label="Top navigation bar"
      className="relative z-40 grid shrink-0 select-none items-stretch border-b-2 border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      style={{
        height: 'var(--topbar-height)',
        gridTemplateColumns: '1fr auto 1fr',
      }}
    >
      {/* Left track: wordmark button + draggable blank space */}
      <div className="flex min-w-0 items-stretch">
        <button
          type="button"
          onClick={onReturnToStage}
          title="Return to live stage (Esc)"
          className="flex shrink-0 items-center px-4 transition-colors hover:bg-[var(--bg-elevated)]"
        >
          <span className="font-pixel text-xs uppercase text-[var(--text-primary)]">MOSS</span>
        </button>

        <div
          data-tauri-drag-region
          onDoubleClick={handleToggleMaximize}
          className="min-w-[16px] flex-1"
          aria-hidden="true"
        />
      </div>

      {/* Center track: 5 dead-center pixel navigation triggers + sliding #FF4E6B needle */}
      <nav
        ref={navContainerRef}
        aria-label="Primary panels"
        className="relative flex items-center gap-1"
      >
        {CENTER_TABS.map(({ id, keyNum, label, Icon }) => {
          const isActive = activePanel === id;
          return (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              type="button"
              onClick={() => onTogglePanel(id)}
              aria-pressed={isActive}
              title={`${label} (${keyNum})`}
              className={`pixel-checker-hover flex h-8 items-center gap-1.5 border-2 px-3 text-xs transition-colors ${
                isActive
                  ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                size={13}
                className={isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}
              />
              <span>{label}</span>
            </button>
          );
        })}

        {/* Sliding #FF4E6B pixel needle */}
        <span
          aria-hidden="true"
          className="topbar-needle"
          style={{
            width: `${needle.width}px`,
            transform: `translateX(${needle.x}px)`,
            opacity: needle.visible ? 1 : 0,
          }}
        />
      </nav>

      {/* Right track: draggable spacer + Search + Settings + divider + Window Controls */}
      <div className="flex min-w-0 items-center justify-end gap-1.5 pr-2">
        <div
          data-tauri-drag-region
          onDoubleClick={handleToggleMaximize}
          className="h-full min-w-[16px] flex-1"
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={onFocusSearch}
          title="Search Library (Ctrl+K)"
          className="pixel-btn h-7 px-2.5 text-[11px]"
        >
          <SearchIcon size={12} className="text-[var(--text-muted)]" />
          <span className="hidden xl:inline text-[var(--text-secondary)]">Search</span>
          <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">^K</span>
        </button>

        <button
          type="button"
          onClick={() => onTogglePanel('settings')}
          aria-label="Settings"
          aria-pressed={activePanel === 'settings'}
          title="Settings"
          className={`pixel-btn h-7 w-7 p-0 ${
            activePanel === 'settings' ? 'pixel-btn-active text-[var(--accent-primary)]' : ''
          }`}
        >
          <SettingsIcon size={13} />
        </button>

        <div aria-hidden="true" className="pixel-rule-v mx-1 h-5" />

        <div className="flex items-center gap-1" aria-label="Window controls">
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Minimize window"
            title="Minimize"
            className="pixel-btn h-7 w-7 p-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <MinimizeIcon size={12} />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            title={isMaximized ? 'Restore' : 'Maximize'}
            className="pixel-btn h-7 w-7 p-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {isMaximized ? <RestoreIcon size={12} /> : <MaximizeIcon size={12} />}
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close window"
            title="Close"
            className="flex h-7 w-7 items-center justify-center border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-secondary)] hover:bg-[var(--accent-secondary)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon size={11} />
          </button>
        </div>
      </div>
    </header>
  );
}
