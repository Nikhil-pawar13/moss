'use client';

import { useState } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import AudioVisualizer, { type VisualizerMode } from '@/components/AudioVisualizer';

interface NowPlayingProps {
  isOpen: boolean;
  isMobile: boolean;
  mobileFeedActive: boolean;
  cctvIntrusion?: boolean;
  onClose: () => void;
}

const MODES: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'wave', label: 'WAVE' },
  { id: 'spec', label: 'SPEC' },
  { id: 'sonar', label: 'SONAR' },
];

export default function NowPlaying({
  isOpen,
  isMobile,
  mobileFeedActive,
  cctvIntrusion = false,
  onClose,
}: NowPlayingProps) {
  const { currentTrack, isPlaying, currentTime, activeDspMeta, togglePlayPause } = usePlayer();
  const { cinemaMode } = useEnvironment();
  const [mode, setMode] = useState<VisualizerMode>('wave');

  const isVisible = isMobile ? mobileFeedActive : isOpen;
  if (isMobile && !isVisible) return null;

  const showIdleStandby = !isPlaying && currentTime === 0;

  const modeTabs = (
    <div className="flex items-center gap-0.5 bg-qz-bg/85 p-0.5 rounded-xs border border-moss-dim/45">
      {MODES.map((m) => (
        <button
          key={m.id}
          onClick={() => setMode(m.id)}
          className={`px-1.5 py-0.5 text-[11px] font-mono uppercase rounded-xs transition-colors ${
            mode === m.id
              ? 'bg-moss/25 text-moss-bright font-semibold border border-moss/60'
              : 'text-bone/65 hover:text-bone border border-transparent'
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  const monitorBody = (
    <div className="flex flex-col bg-qz-bg/95">
      {/* Visualizer Viewport */}
      <div className="relative h-[176px] w-full border-b border-moss-dim/40 overflow-hidden">
        <AudioVisualizer mode={mode} className="h-full w-full" />

        {/* Standby Prompt when paused at start */}
        {showIdleStandby && (
          <div className="absolute inset-x-0 bottom-2 z-10 flex justify-center px-3 pointer-events-auto">
            <button
              onClick={togglePlayPause}
              className="px-2.5 py-1 bg-qz-surface/90 hover:bg-qz-elevated border border-moss/65 text-moss-bright font-mono text-[11px] tracking-wider uppercase rounded-xs transition-colors shadow-md"
            >
              STANDBY // PRESS PLAY TO LOCK
            </button>
          </div>
        )}

        {/* Phase 3 CCTV Stalker Shadow Intrusion */}
        {cctvIntrusion && (
          <div className="absolute inset-0 z-15 pointer-events-none overflow-hidden bg-black/40">
            <svg
              viewBox="0 0 120 140"
              className="absolute bottom-0 right-3 w-28 h-32 opacity-75 stalker-twitch"
            >
              <path
                d="M 22 140 L 34 94 L 46 76 L 26 24 L 50 42 L 62 12 L 74 42 L 96 22 L 78 76 L 90 94 L 102 140 Z"
                fill="#0b0d0b"
              />
              <circle cx="52" cy="64" r="2" fill="#d6d2c4" fillOpacity="0.65" />
              <circle cx="70" cy="63" r="1.8" fill="#d6d2c4" fillOpacity="0.55" />
            </svg>
            <div className="absolute top-2 right-2 px-1.5 py-0.5 bg-blood/90 border border-bone/30 rounded-xs font-mono text-[9px] text-bone tracking-wider uppercase animate-pulse">
              MOTION DETECTED // CH-01
            </div>
          </div>
        )}

        <div className="absolute inset-0 crt-scanlines pointer-events-none opacity-45 z-20" />
        <div className="absolute top-2 left-2 z-20 px-1.5 py-0.5 bg-qz-bg/85 border border-moss-dim/50 rounded-xs flex items-center gap-1.5 pointer-events-none font-mono text-[9px] text-bone">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isPlaying ? 'bg-blood animate-pulse' : 'bg-moss-dim'
            }`}
          />
          {isPlaying ? 'LIVE ● CH-01' : 'IDLE ○ CH-01'}
        </div>
      </div>

      {/* Track & DSP Readout */}
      <div className="p-2.5 flex flex-col gap-1.5 font-mono">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-moss-bright uppercase tracking-wider truncate">
            {activeDspMeta.freq} // {activeDspMeta.label}
          </span>
          {currentTrack && (
            <span className="px-1.5 py-0.5 text-[9px] bg-qz-elevated border border-moss-dim/50 text-bone/80 rounded-xs flex-shrink-0">
              {currentTrack.formatBadge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 min-w-0">
          {currentTrack?.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={currentTrack.coverUrl}
              alt={currentTrack.album || currentTrack.title}
              className="w-8 h-8 rounded-xs object-cover border border-moss-dim/55 flex-shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-bone font-semibold truncate">
              {currentTrack?.title || 'NO TAPE LOADED'}
            </p>
            <p className="text-[10px] text-bone/60 truncate">
              {currentTrack?.artist || 'Drop MP3/WAV or pick a QZ tape'}
              {currentTrack?.album ? ` · ${currentTrack.album}` : ''}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div className="w-full bg-qz-surface/95 border border-moss-dim/60 rounded-sm overflow-hidden flex flex-col">
        <div className="bg-qz-elevated px-3 py-2 border-b border-moss-dim/50 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] uppercase tracking-widest text-bone truncate">
            scope // {currentTrack?.title || 'CH-01'}
          </span>
          {modeTabs}
        </div>
        {monitorBody}
      </div>
    );
  }

  return (
    <aside
      aria-label="Audio scope monitor bay"
      className={`hidden md:flex fixed right-3 bottom-[70px] w-[300px] z-25 flex-col bg-qz-surface/78 backdrop-blur-md border border-moss-dim/65 rounded-sm shadow-[inset_0_1px_0_rgba(180,212,156,0.08),0_16px_40px_rgba(0,0,0,0.82)] transition-all duration-300 ${
        isOpen && !cinemaMode
          ? 'translate-x-0 opacity-100 pointer-events-auto'
          : 'translate-x-[324px] opacity-0 pointer-events-none'
      }`}
    >
      {/* Corner brackets */}
      <span className="pointer-events-none absolute -top-px -left-px w-2 h-2 border-t-2 border-l-2 border-moss-bright/80" />
      <span className="pointer-events-none absolute -top-px -right-px w-2 h-2 border-t-2 border-r-2 border-moss-bright/80" />
      <span className="pointer-events-none absolute -bottom-px -left-px w-2 h-2 border-b-2 border-l-2 border-moss-bright/80" />
      <span className="pointer-events-none absolute -bottom-px -right-px w-2 h-2 border-b-2 border-r-2 border-moss-bright/80" />

      {/* Header */}
      <div className="bg-qz-elevated/95 border-b border-moss-dim/50 px-2.5 py-1.5 flex items-center gap-2 rounded-t-sm">
        <span className="w-2 h-2 rounded-full bg-moss-bright animate-pulse flex-shrink-0" />
        <span className="font-mono uppercase tracking-widest text-[11px] text-bone truncate flex-1">
          scope // monitor
        </span>
        {modeTabs}
        <button
          onClick={onClose}
          className="font-mono text-[11px] leading-none px-1.5 py-0.5 text-moss-dim hover:text-bone hover:bg-moss-dim/25 rounded-xs transition-colors"
          title="Collapse Scope Bay"
          aria-label="Collapse Scope Bay"
        >
          [—]
        </button>
      </div>

      {monitorBody}
    </aside>
  );
}
