import type { ComponentType, SVGProps } from 'react';
import {
  AlbumsIcon,
  ArtistsIcon,
  DiscIcon,
  ExpandIcon,
  HeartOutlineIcon,
  HomeIcon,
  LibraryIcon,
  PlaylistsIcon,
  SettingsIcon,
} from '@/components/icons/PixelIcons';
import { toAssetUrl } from '@/lib/ipc';
import { usePlayerStore } from '@/stores/playerStore';
import type { NavRoute } from '@/types/music';

interface SidebarProps {
  activeRoute: NavRoute;
  onSelectRoute: (route: NavRoute) => void;
}

type PixelIconComponent = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

const NAV_ITEMS: ReadonlyArray<{ id: NavRoute; label: string; Icon: PixelIconComponent }> = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'library', label: 'Library', Icon: LibraryIcon },
  { id: 'albums', label: 'Albums', Icon: AlbumsIcon },
  { id: 'artists', label: 'Artists', Icon: ArtistsIcon },
  { id: 'playlists', label: 'Playlists', Icon: PlaylistsIcon },
  { id: 'favourites', label: 'Favourites', Icon: HeartOutlineIcon },
];

const RETRO_STRIPES = [
  '#61BB46',
  '#FDB827',
  '#F5821F',
  '#FA243C',
  '#FF4E6B',
  '#009DDC',
] as const;

export function Sidebar({ activeRoute, onSelectRoute }: SidebarProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const setNowPlayingOpen = usePlayerStore((s) => s.setNowPlayingOpen);
  const thumb = toAssetUrl(currentTrack?.artworkThumbPath);

  return (
    <aside
      aria-label="Primary navigation"
      className="flex h-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      style={{ width: 'var(--sidebar-width)' }}
    >
      {/* Brand header with restrained 6px retro-Apple multi-stripe micro-bar */}
      <div className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center justify-between">
          <span className="font-pixel text-sm uppercase text-[var(--text-primary)]">MOSS</span>
          <span className="font-mono-tech border border-[var(--border-subtle)] px-1.5 py-0.5 text-[9px] text-[var(--text-muted)]">
            0.1
          </span>
        </div>
        <div aria-hidden="true" className="flex h-[6px] w-16 overflow-hidden">
          {RETRO_STRIPES.map((color) => (
            <span key={color} className="h-full flex-1" style={{ backgroundColor: color }} />
          ))}
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 p-2.5">
        <div className="mb-1 px-2.5 pt-1 font-pixel text-[9px] uppercase text-[var(--text-muted)]">
          INDEX
        </div>
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeRoute === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectRoute(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors ${
                isActive
                  ? 'bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 left-0 top-1 w-[2px] bg-[var(--accent-primary)]"
                />
              )}
              <Icon
                size={15}
                className={isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}
              />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Compact Now Playing shortcut card when a track is loaded */}
      {currentTrack && (
        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <button
            type="button"
            onClick={() => setNowPlayingOpen(true)}
            className="pixel-reticle group flex w-full items-center gap-2.5 border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
              {thumb ? (
                <img src={thumb} alt="" className="h-full w-full object-cover" />
              ) : (
                <DiscIcon size={16} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-pixel text-[8px] uppercase text-[var(--accent-primary)]">
                {status === 'playing' ? 'PLAYING' : 'PAUSED'}
              </div>
              <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                {currentTrack.title}
              </div>
            </div>
            <ExpandIcon
              size={12}
              className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
            />
          </button>
        </div>
      )}

      <div className="border-t border-[var(--border-subtle)] p-2.5">
        <button
          type="button"
          onClick={() => onSelectRoute('settings')}
          aria-current={activeRoute === 'settings' ? 'page' : undefined}
          className={`relative flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors ${
            activeRoute === 'settings'
              ? 'bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          {activeRoute === 'settings' && (
            <span
              aria-hidden="true"
              className="absolute bottom-1 left-0 top-1 w-[2px] bg-[var(--accent-primary)]"
            />
          )}
          <SettingsIcon
            size={15}
            className={
              activeRoute === 'settings' ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
            }
          />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
}
