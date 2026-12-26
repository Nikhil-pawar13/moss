import type { NavRoute } from '@/types/music';

interface SidebarProps {
  activeRoute: NavRoute;
  onSelectRoute: (route: NavRoute) => void;
}

const NAV_ITEMS: ReadonlyArray<{ id: NavRoute; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'library', label: 'Library' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'favourites', label: 'Favourites' },
];

export function Sidebar({ activeRoute, onSelectRoute }: SidebarProps) {
  return (
    <aside
      aria-label="Primary navigation"
      className="flex h-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      style={{ width: 'var(--sidebar-width)' }}
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <span className="text-sm font-semibold tracking-[0.18em] text-[var(--text-primary)] uppercase">
          Moss
        </span>
        <span className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-[var(--font-mono)] text-[10px] text-[var(--text-muted)]">
          P1
        </span>
      </div>

      <nav className="flex flex-1 flex-col gap-1 p-3">
        {NAV_ITEMS.map((item) => {
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectRoute(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                isActive
                  ? 'bg-[var(--accent-soft)] font-medium text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isActive ? 'bg-[var(--accent-primary)]' : 'bg-[var(--border-strong)]'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[var(--border-subtle)] p-3">
        <button
          type="button"
          onClick={() => onSelectRoute('settings')}
          aria-current={activeRoute === 'settings' ? 'page' : undefined}
          className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
            activeRoute === 'settings'
              ? 'bg-[var(--accent-soft)] font-medium text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              activeRoute === 'settings' ? 'bg-[var(--accent-primary)]' : 'bg-[var(--border-strong)]'
            }`}
          />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
}
