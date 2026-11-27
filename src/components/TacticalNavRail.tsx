'use client';

import { useEnvironment } from '@/context/EnvironmentContext';
import { useRoom } from '@/context/RoomContext';

export type TacticalModule = 'tapes' | 'dsp' | 'mixer' | 'logs' | 'squad';

interface TacticalNavRailProps {
  activeModule: TacticalModule | null;
  onSelectModule: (mod: TacticalModule) => void;
  onToggleCollapse: () => void;
}

const NAV_ITEMS: Array<{
  id: TacticalModule;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'tapes',
    label: 'TAPES',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-5 h-5">
        <rect x="3" y="6" width="18" height="12" rx="1.5" />
        <circle cx="8.5" cy="12" r="2" />
        <circle cx="15.5" cy="12" r="2" />
        <path d="M8.5 14h7" />
      </svg>
    ),
  },
  {
    id: 'dsp',
    label: 'DSP',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-5 h-5">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 7v5l3 2" strokeLinecap="round" />
        <path d="M4 12h2M18 12h2" />
      </svg>
    ),
  },
  {
    id: 'mixer',
    label: 'MIXER',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-5 h-5">
        <path d="M6 4v16M12 4v16M18 4v16" strokeOpacity="0.45" />
        <rect x="4" y="8" width="4" height="3" fill="currentColor" />
        <rect x="10" y="13" width="4" height="3" fill="currentColor" />
        <rect x="16" y="6" width="4" height="3" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'logs',
    label: 'LOGS',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-5 h-5">
        <path d="M6 3h9l4 4v14H6V3z" />
        <path d="M15 3v4h4M9 12h6M9 16h4" />
      </svg>
    ),
  },
  {
    id: 'squad',
    label: 'SQUAD',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-5 h-5">
        <circle cx="9" cy="8.5" r="2.8" />
        <path d="M4.5 18c0-2.5 2-4.2 4.5-4.2s4.5 1.7 4.5 4.2" />
        <circle cx="16.5" cy="9.5" r="2.2" />
        <path d="M14.5 18c.4-1.9 1.7-3.2 3.5-3.2 1.2 0 2.2.5 2.8 1.5" />
      </svg>
    ),
  },
];

export default function TacticalNavRail({
  activeModule,
  onSelectModule,
  onToggleCollapse,
}: TacticalNavRailProps) {
  const { cinemaMode } = useEnvironment();
  const { inRoom } = useRoom();

  return (
    <nav
      aria-label="Tactical HUD Navigation"
      className={`hidden md:flex fixed top-7 bottom-14 left-0 w-16 z-30 flex-col items-center justify-between py-3 bg-qz-surface/78 backdrop-blur-md border-r border-moss-dim/50 shadow-[inset_0_1px_0_rgba(180,212,156,0.08)] select-none transition-all duration-300 ${
        cinemaMode ? '-translate-x-full opacity-0 pointer-events-none' : ''
      }`}
    >
      <div className="flex flex-col items-center gap-2 w-full px-1.5">
        {NAV_ITEMS.map((item) => {
          const isActive = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectModule(item.id)}
              className={`relative w-full py-2.5 flex flex-col items-center justify-center gap-1 rounded-xs border transition-colors ${
                isActive
                  ? 'bg-moss/20 border-moss/75 text-moss-bright'
                  : 'bg-transparent border-transparent text-bone/65 hover:text-bone hover:bg-qz-elevated/70 hover:border-moss-dim/40'
              }`}
              title={isActive ? `Collapse ${item.label}` : `Open ${item.label}`}
            >
              {item.id === 'squad' && inRoom && (
                <span
                  className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-moss-bright animate-pulse"
                  aria-hidden="true"
                />
              )}
              {isActive && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-moss-bright rounded-r" />
              )}
              {item.icon}
              <span className="font-mono text-[9px] tracking-wider uppercase">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Collapse / Expand Drawer Toggle */}
      <div className="w-full px-1.5 pt-2 border-t border-moss-dim/35">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-full py-2 flex flex-col items-center justify-center gap-1 rounded-xs border border-moss-dim/45 bg-qz-bg/60 hover:bg-qz-elevated hover:border-moss text-bone/75 hover:text-moss-bright transition-colors"
          title={activeModule ? 'Collapse Drawer' : 'Expand Drawer'}
          aria-label={activeModule ? 'Collapse Drawer' : 'Expand Drawer'}
        >
          <span className="font-mono text-xs leading-none">
            {activeModule ? '«' : '»'}
          </span>
          <span className="font-mono text-[8px] tracking-widest uppercase">
            {activeModule ? 'HIDE' : 'OPEN'}
          </span>
        </button>
      </div>
    </nav>
  );
}
