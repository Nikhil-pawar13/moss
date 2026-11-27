'use client';

import { PlaylistContent } from '@/components/PlaylistWindow';
import { RadioContent } from '@/components/windows/RadioWindow';
import { SignalsContent } from '@/components/windows/SignalsWindow';
import { LogsContent } from '@/components/windows/LogsPanel';
import { RoomContent } from '@/components/windows/RoomPanel';

export type MobileTab = 'playlist' | 'radio' | 'mixer' | 'feed' | 'logs' | 'squad';

const TABS: Array<{ id: MobileTab; label: string }> = [
  { id: 'playlist', label: 'TAPES' },
  { id: 'radio', label: 'DSP' },
  { id: 'mixer', label: 'MIXER' },
  { id: 'feed', label: 'SCOPE' },
  { id: 'logs', label: 'LOGS' },
  { id: 'squad', label: 'SQUAD' },
];

interface MobileReceiverProps {
  activeTab: MobileTab;
  onTabChange: (tab: MobileTab) => void;
  onCorruptDecrypt: () => void;
}

export default function MobileReceiver({
  activeTab,
  onTabChange,
  onCorruptDecrypt,
}: MobileReceiverProps) {
  return (
    <div className="md:hidden fixed top-7 bottom-14 left-0 right-0 z-30 flex flex-col bg-qz-bg/80 backdrop-blur-sm">
      {/* Compact top tab strip */}
      <nav
        aria-label="Field receiver tabs"
        className="flex items-center border-b border-moss-dim/50 bg-qz-surface/95 px-1.5 py-1 gap-1 flex-shrink-0"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`flex-1 py-1.5 text-[10px] font-mono tracking-wider uppercase rounded-xs border transition-colors ${
                active
                  ? 'bg-moss/20 border-moss text-moss-bright font-semibold'
                  : 'bg-transparent border-transparent text-bone/65 hover:text-bone'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Scrollable panel body */}
      <div className="flex-1 overflow-y-auto moss-scrollbar p-2.5">
        {activeTab === 'playlist' && (
          <div className="bg-qz-surface/95 border border-moss-dim/60 rounded-sm overflow-hidden">
            <PlaylistContent />
          </div>
        )}

        {activeTab === 'radio' && (
          <div className="bg-qz-surface/95 border border-moss-dim/60 rounded-sm overflow-hidden">
            <RadioContent />
          </div>
        )}

        {activeTab === 'mixer' && (
          <div className="bg-qz-surface/95 border border-moss-dim/60 rounded-sm overflow-hidden">
            <SignalsContent />
          </div>
        )}

        {activeTab === 'feed' && (
          <div className="text-[11px] font-mono text-moss-dim text-center py-2">
            {/* NowPlaying scope renders in the mobile viewport slot directly */}
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="bg-qz-surface/95 border border-moss-dim/60 rounded-sm overflow-hidden">
            <LogsContent onCorruptDecrypt={onCorruptDecrypt} />
          </div>
        )}

        {activeTab === 'squad' && (
          <div className="bg-qz-surface/95 border border-moss-dim/60 rounded-sm overflow-hidden p-3">
            <RoomContent />
          </div>
        )}
      </div>
    </div>
  );
}
