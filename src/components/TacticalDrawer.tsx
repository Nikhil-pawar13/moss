'use client';

import type { TacticalModule } from '@/components/TacticalNavRail';
import { PlaylistContent } from '@/components/PlaylistWindow';
import { RadioContent } from '@/components/windows/RadioWindow';
import { SignalsContent } from '@/components/windows/SignalsWindow';
import { LogsContent } from '@/components/windows/LogsPanel';
import { RoomContent } from '@/components/windows/RoomPanel';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import { useRoom } from '@/context/RoomContext';

interface TacticalDrawerProps {
  activeModule: TacticalModule | null;
  onClose: () => void;
  onCorruptDecrypt: () => void;
}

const MODULE_META: Record<TacticalModule, { title: string; subtitle: string }> = {
  tapes: { title: 'TAPES // ARCHIVE', subtitle: 'LOCAL + QZ REELS' },
  dsp: { title: 'DSP // RADIO', subtitle: 'SIGNAL STAGE + EQ' },
  mixer: { title: 'MIXER // AMBIENT', subtitle: '4-CH SOUNDSCAPE' },
  logs: { title: 'LOGS // FIELD', subtitle: 'ARCHIVE + NOTES' },
  squad: { title: 'SQUAD // UPLINK', subtitle: 'SHARED LISTENING' },
};

export default function TacticalDrawer({
  activeModule,
  onClose,
  onCorruptDecrypt,
}: TacticalDrawerProps) {
  const { tracks, activeDspMeta } = usePlayer();
  const { cinemaMode } = useEnvironment();
  const { inRoom, roomCode, peers } = useRoom();
  const isOpen = activeModule !== null && !cinemaMode;
  const meta = activeModule ? MODULE_META[activeModule] : null;

  return (
    <aside
      aria-label="Docked tactical drawer"
      className={`hidden md:flex fixed top-7 bottom-14 left-16 w-[340px] z-25 flex-col bg-qz-surface/78 backdrop-blur-md border-r border-moss-dim/55 shadow-[inset_0_1px_0_rgba(180,212,156,0.08),12px_0_36px_rgba(0,0,0,0.68)] transition-all duration-300 ${
        isOpen
          ? 'translate-x-0 opacity-100 pointer-events-auto'
          : '-translate-x-full opacity-0 pointer-events-none'
      }`}
    >
      {activeModule && meta && (
        <>
          {/* Drawer Header */}
          <div className="px-3 py-2 bg-qz-elevated/95 border-b border-moss-dim/50 flex items-center justify-between gap-2 flex-shrink-0">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold tracking-widest uppercase text-bone truncate">
                {meta.title}
              </p>
              <p className="font-mono text-[9px] text-moss tracking-wider uppercase truncate">
                {activeModule === 'tapes'
                  ? `${tracks.length} REELS MOUNTED`
                  : activeModule === 'dsp'
                  ? `${activeDspMeta.freq} // ${activeDspMeta.shortLabel}`
                  : activeModule === 'squad'
                  ? inRoom
                    ? `ROOM ${roomCode} • ${peers.length} LINKED`
                    : meta.subtitle
                  : meta.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="font-mono text-[11px] leading-none px-1.5 py-1 text-moss-dim hover:text-bone hover:bg-moss-dim/25 rounded-xs transition-colors"
              title="Collapse drawer"
              aria-label="Collapse drawer"
            >
              [«]
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto moss-scrollbar">
            {activeModule === 'tapes' && <PlaylistContent />}
            {activeModule === 'dsp' && <RadioContent />}
            {activeModule === 'mixer' && <SignalsContent />}
            {activeModule === 'logs' && <LogsContent onCorruptDecrypt={onCorruptDecrypt} />}
            {activeModule === 'squad' && (
              <div className="p-3">
                <RoomContent />
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
