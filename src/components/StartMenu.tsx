'use client';

import { useState, useEffect } from 'react';
import { usePlayer } from '@/context/PlayerContext';

interface StartMenuProps {
  onProvokeBreach: () => void;
  onShutDown: () => void;
  onClose: () => void;
}

export default function StartMenu({ onProvokeBreach, onShutDown, onClose }: StartMenuProps) {
  const { currentTrack, upcomingTrack, signalShield, toggleSignalShield } = usePlayer();
  const [dateStr, setDateStr] = useState('');
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    const now = new Date();
    const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000 + now.getTimezoneOffset() * 60 * 1000);
    setDateStr(
      ist.toLocaleDateString('en-IN', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    );
  }, []);

  return (
    <div
      className="fixed bottom-14 left-2 z-[60] w-64 md:w-72"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="window-chrome overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-moss-dim/40 bg-qz-elevated flex items-start justify-between">
          <div>
            <p className="text-lg text-bone font-bold tracking-tight font-display uppercase">MOSS // QZ-07</p>
            <p className="text-[10px] text-moss-dim mt-0.5 font-mono">{dateStr}</p>
          </div>
          <button
            onClick={onClose}
            className="text-moss-dim hover:text-bone p-1 rounded-xs transition-colors font-mono text-xs"
            title="Close menu"
            aria-label="Close start menu"
          >
            [×]
          </button>
        </div>

        {/* Now Playing */}
        <div className="px-4 py-2 border-b border-moss-dim/30">
          <p className="text-[10px] text-moss-dim uppercase tracking-wider mb-0.5 font-mono">now playing</p>
          <p className="text-xs text-bone font-mono truncate">{currentTrack?.title || 'NO TAPE LOADED'}</p>
          <p className="text-[10px] text-bone/55 font-mono truncate">{currentTrack?.artist || '--'}</p>
        </div>

        {/* Up Next */}
        <div className="px-4 py-2 border-b border-moss-dim/30">
          <p className="text-[10px] text-moss-dim uppercase tracking-wider mb-0.5 font-mono">up next</p>
          <p className="text-xs text-bone/75 font-mono truncate">{upcomingTrack?.title || '--'}</p>
          <p className="text-[10px] text-bone/45 font-mono truncate">{upcomingTrack?.artist || '--'}</p>
        </div>

        {/* Signal Shield */}
        <div className="px-4 py-2 border-b border-moss-dim/30 flex items-center justify-between">
          <div>
            <p className="text-xs text-bone font-mono">SIGNAL SHIELD</p>
            <p className="text-[10px] text-moss-dim font-mono">suppress jumpscares</p>
          </div>
          <button
            onClick={toggleSignalShield}
            aria-pressed={signalShield}
            className={`px-2 py-0.5 text-[10px] font-mono rounded-xs border transition-colors ${
              signalShield
                ? 'bg-rust/20 border-rust text-rust'
                : 'bg-qz-bg border-moss-dim/50 text-moss-dim hover:text-bone'
            }`}
          >
            {signalShield ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Menu Items */}
        <div className="py-1">
          <button
            disabled={signalShield}
            onClick={() => {
              onProvokeBreach();
              onClose();
            }}
            className={`w-full px-4 py-2 text-left text-xs transition-colors flex items-center gap-2 font-mono ${
              signalShield
                ? 'text-moss-dim/45 cursor-not-allowed'
                : 'text-rust hover:bg-blood/15 hover:text-bone'
            }`}
          >
            <span>[!]</span>
            PROVOKE SIGNAL
          </button>

          <button
            onClick={() => setAboutOpen(!aboutOpen)}
            className="w-full px-4 py-2 text-left text-xs text-bone/80 hover:bg-qz-elevated hover:text-moss-bright transition-colors flex items-center gap-2 font-mono"
          >
            <span className="text-moss-dim">[i]</span>
            about terminal
          </button>

          {aboutOpen && (
            <div className="px-6 py-2 text-[10px] text-bone/60 border-t border-moss-dim/25 font-mono">
              <p className="mb-1">moss v2.0 // qz-07 receiver</p>
              <p className="mb-1">a post-apocalyptic listening room</p>
              <p>made by nikhi</p>
            </div>
          )}

          <div className="h-px bg-moss-dim/30 mx-3" />

          <button
            onClick={() => {
              onShutDown();
              onClose();
            }}
            className="w-full px-4 py-2 text-left text-xs text-rust hover:bg-blood/20 hover:text-bone transition-colors flex items-center gap-2 font-mono"
          >
            <span>[⏻]</span>
            shut down
          </button>
        </div>
      </div>
    </div>
  );
}
