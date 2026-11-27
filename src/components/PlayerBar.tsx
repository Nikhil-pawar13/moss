'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';

interface PlayerBarProps {
  onStartClick: (e: React.MouseEvent) => void;
  onToggleMixer: () => void;
  onToggleFeed: () => void;
  isFeedOpen: boolean;
  isMixerOpen: boolean;
}

function formatTime(s: number) {
  if (isNaN(s) || s < 0) return '00:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

export default function PlayerBar({
  onStartClick,
  onToggleMixer,
  onToggleFeed,
  isFeedOpen,
  isMixerOpen,
}: PlayerBarProps) {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    speed,
    volume,
    isMuted,
    shuffle,
    repeatMode,
    togglePlayPause,
    nextTrack,
    prevTrack,
    skipBack,
    skipForward,
    cycleSpeed,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeatMode,
    isControlsLocked,
  } = usePlayer();

  const { isAnyActive, cinemaMode, toggleCinemaMode } = useEnvironment();

  const titleContainerRef = useRef<HTMLDivElement | null>(null);
  const titleMeasureRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [nearBottom, setNearBottom] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (!cinemaMode) {
      const resetTimer = setTimeout(() => setNearBottom(false), 0);
      return () => clearTimeout(resetTimer);
    }
    const onMove = (e: PointerEvent) => {
      const nextNear = window.innerHeight - e.clientY <= 120;
      setNearBottom((prev) => (prev === nextNear ? prev : nextNear));
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [cinemaMode]);

  useEffect(() => {
    const checkOverflow = () => {
      const container = titleContainerRef.current;
      const measure = titleMeasureRef.current;
      if (!container || !measure) return;
      setIsOverflowing(measure.scrollWidth > container.clientWidth);
    };

    checkOverflow();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(checkOverflow);
    if (titleContainerRef.current) ro.observe(titleContainerRef.current);
    return () => ro.disconnect();
  }, [currentTrack?.title]);

  const cinemaIdleDim = cinemaMode && !nearBottom && !isHovered;

  return (
    <footer
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`fixed bottom-0 left-0 right-0 z-50 h-14 bg-qz-surface/78 backdrop-blur-md border-t border-moss-dim/50 shadow-[inset_0_1px_0_rgba(180,212,156,0.08),0_-8px_28px_rgba(0,0,0,0.65)] px-2.5 md:px-4 flex items-center gap-2 md:gap-3 select-none transition-opacity duration-300 ${
        cinemaIdleDim ? 'md:opacity-20' : 'opacity-95'
      }`}
    >
      {/* Left: [SYS] + Thumb + Title/Artist (strictly separated containers) */}
      <div className="flex items-center gap-2.5 min-w-0 w-[160px] sm:w-[230px] md:w-[270px] flex-shrink-0">
        <button
          onClick={onStartClick}
          className="px-2 py-1 bg-qz-elevated hover:bg-moss-dim/30 border border-moss-dim/60 hover:border-moss text-moss-bright font-mono text-[11px] tracking-wider rounded-xs transition-colors flex-shrink-0"
          title="System Menu"
        >
          [SYS]
        </button>

        {currentTrack?.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={currentTrack.coverUrl}
            alt={currentTrack.album || currentTrack.title}
            className="w-9 h-7 rounded-xs object-cover border border-moss-dim/55 hidden sm:block flex-shrink-0"
          />
        ) : (
          <div
            className="w-9 h-7 rounded-xs border border-moss-dim/55 bg-qz-bg hidden sm:flex flex-col items-center justify-center flex-shrink-0"
            title={currentTrack ? `${currentTrack.formatBadge} tape` : 'No tape'}
          >
            <span className="font-mono text-[9px] font-bold tracking-wider text-moss-bright leading-none">
              {currentTrack?.formatBadge || 'QZ'}
            </span>
            <span
              className={`mt-1 w-4 h-0.5 rounded-full ${
                isPlaying ? 'bg-moss-bright animate-pulse' : 'bg-moss-dim/60'
              }`}
            />
          </div>
        )}

        <div className="min-w-0 flex-1 flex flex-col justify-center overflow-hidden">
          <div ref={titleContainerRef} className="relative w-full py-0.5 leading-snug overflow-hidden">
            {/* Hidden width probe for exact overflow detection */}
            <span
              ref={titleMeasureRef}
              aria-hidden="true"
              className="invisible absolute whitespace-nowrap text-xs font-mono leading-snug pointer-events-none"
            >
              {currentTrack?.title || 'NO TAPE LOADED'}
            </span>

            {isOverflowing ? (
              <div className="animate-marquee whitespace-nowrap text-xs leading-snug text-bone font-mono">
                {currentTrack?.title} &nbsp;&bull;&nbsp; {currentTrack?.title} &nbsp;&bull;&nbsp;
              </div>
            ) : (
              <span className="block truncate text-xs leading-snug text-bone font-mono">
                {currentTrack?.title || 'NO TAPE LOADED'}
              </span>
            )}
          </div>
          <p className="text-[10px] leading-tight text-bone/65 truncate font-mono">
            {currentTrack?.artist || 'Drop audio file to splice'}
          </p>
        </div>
      </div>

      {/* Center: Transport + Scrubber */}
      <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5">
        <div className="flex items-center gap-1 md:gap-1.5">
          {/* Shuffle */}
          <button
            disabled={isControlsLocked}
            onClick={toggleShuffle}
            className={`p-1 transition-colors hidden sm:block disabled:opacity-40 disabled:cursor-not-allowed ${
              shuffle ? 'text-moss-bright' : 'text-moss-dim hover:text-bone'
            }`}
            title={isControlsLocked ? 'HOST LOCKED' : `Shuffle: ${shuffle ? 'ON' : 'OFF'} (S)`}
            aria-label="Toggle shuffle"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-3.5 h-3.5">
              <path d="M3 6h3.5c1.5 0 2.5 1 3.5 2.5L12 11.5c1 1.5 2 2.5 3.5 2.5H17" strokeLinecap="round" />
              <path d="M15 4l2 2-2 2M15 12l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3 14h3.5c1.5 0 2.5-1 3.5-2.5l.6-.9M12.4 7.9c.8-1.1 1.7-1.9 3.1-1.9H17" strokeLinecap="round" />
            </svg>
          </button>

          {/* Prev */}
          <button
            disabled={isControlsLocked}
            onClick={prevTrack}
            className="p-1 text-bone/80 hover:text-moss-bright transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title={isControlsLocked ? 'HOST LOCKED' : 'Previous (P)'}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M4 4h2v12H4zM7 10l9-6v12z" />
            </svg>
          </button>

          {/* Back 10s */}
          <button
            disabled={isControlsLocked}
            onClick={skipBack}
            className="p-1 text-bone/70 hover:text-moss-bright transition-colors hidden sm:block disabled:opacity-40 disabled:cursor-not-allowed"
            title={isControlsLocked ? 'HOST LOCKED' : 'Back 10s'}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M10 4V1L5 5l5 4V6c3.3 0 6 2.7 6 6s-2.7 6-6 6-6-2.7-6-6H2c0 4.4 3.6 8 8 8s8-3.6 8-8-3.6-8-8-8z" />
              <text x="7" y="14" fontSize="5" fill="currentColor" fontFamily="var(--font-mono)">10</text>
            </svg>
          </button>

          {/* Play / Pause */}
          <button
            disabled={isControlsLocked}
            onClick={togglePlayPause}
            className="px-2.5 py-1 bg-qz-elevated hover:bg-moss-dim/30 border border-moss/60 text-moss-bright rounded-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title={isControlsLocked ? 'HOST LOCKED' : isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isPlaying ? (
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M5 4h3v12H5zM12 4h3v12h-3z" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M5 3l12 7-12 7z" />
              </svg>
            )}
          </button>

          {/* Forward 10s */}
          <button
            disabled={isControlsLocked}
            onClick={skipForward}
            className="p-1 text-bone/70 hover:text-moss-bright transition-colors hidden sm:block disabled:opacity-40 disabled:cursor-not-allowed"
            title={isControlsLocked ? 'HOST LOCKED' : 'Forward 10s'}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M10 4V1l5 4-5 4V6C6.7 6 4 8.7 4 12s2.7 6 6 6 6-2.7 6-6h2c0 4.4-3.6 8-8 8s-8-3.6-8-8 3.6-8 8-8z" />
              <text x="7" y="14" fontSize="5" fill="currentColor" fontFamily="var(--font-mono)">10</text>
            </svg>
          </button>

          {/* Next */}
          <button
            disabled={isControlsLocked}
            onClick={nextTrack}
            className="p-1 text-bone/80 hover:text-moss-bright transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title={isControlsLocked ? 'HOST LOCKED' : 'Next (N)'}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M14 4h2v12h-2zM4 4l9 6-9 6z" />
            </svg>
          </button>

          {/* Repeat */}
          <button
            disabled={isControlsLocked}
            onClick={cycleRepeatMode}
            className={`p-1 text-[10px] font-mono transition-colors hidden sm:flex items-center gap-0.5 disabled:opacity-40 disabled:cursor-not-allowed ${
              repeatMode !== 'off' ? 'text-moss-bright' : 'text-moss-dim hover:text-bone'
            }`}
            title={isControlsLocked ? 'HOST LOCKED' : `Repeat: ${repeatMode.toUpperCase()} (R)`}
            aria-label="Cycle repeat mode"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-3.5 h-3.5">
              <path d="M4 7h11l-2-2M16 13H5l2 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {repeatMode === 'one' && <span className="text-[9px] font-bold">1</span>}
          </button>
        </div>

        {/* Scrubber row */}
        <div className="w-full max-w-md flex items-center gap-2">
          <span className="font-mono tabular-nums text-[10px] text-bone/70 hidden sm:inline w-9 text-right">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            disabled={isControlsLocked}
            className="moss-range flex-1 min-w-[60px] disabled:opacity-45 disabled:cursor-not-allowed"
            min={0}
            max={duration || 1}
            step={0.1}
            value={currentTime || 0}
            onChange={(e) => seekTo(parseFloat(e.target.value))}
            title={isControlsLocked ? 'HOST LOCKED' : 'Seek'}
          />
          <span className="font-mono tabular-nums text-[10px] text-moss-dim hidden sm:inline w-9">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Right: Speed + Mixer + Volume + Scope + Cinema */}
      <div className="hidden md:flex items-center gap-2 flex-shrink-0">
        <button
          disabled={isControlsLocked}
          onClick={cycleSpeed}
          className="px-2 py-0.5 text-[11px] font-mono text-bone/80 border border-moss-dim/55 rounded-xs hover:border-moss hover:text-moss-bright transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          title={isControlsLocked ? 'HOST LOCKED' : 'Playback speed'}
        >
          {speed}x
        </button>

        <button
          onClick={onToggleMixer}
          className={`px-2 py-0.5 text-[11px] font-mono border rounded-xs transition-colors ${
            isMixerOpen || isAnyActive
              ? 'border-moss text-moss-bright bg-moss/20 font-semibold'
              : 'border-moss-dim/55 text-bone/65 hover:text-bone hover:border-moss/70'
          }`}
          title="Toggle Ambient Mixer"
        >
          MIX
        </button>

        <div className="flex items-center gap-1">
          <button
            onClick={toggleMute}
            className="text-bone/80 hover:text-moss-bright transition-colors"
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-rust">
                <path d="M3 8v4h3l4 4V4L6 8H3z" />
                <path d="M14 7l4 6M18 7l-4 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M3 8v4h3l4 4V4L6 8H3z" />
                <path d="M14 4.5c1.5 1.3 2.5 3.3 2.5 5.5s-1 4.2-2.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            )}
          </button>
          <input
            type="range"
            className="moss-range w-16"
            min={0}
            max={100}
            value={isMuted ? 0 : volume}
            onChange={(e) => setVolume(parseInt(e.target.value, 10))}
            title="Volume"
          />
        </div>

        <button
          onClick={onToggleFeed}
          className={`px-2 py-0.5 text-[11px] font-mono border rounded-xs transition-colors ${
            isFeedOpen
              ? 'border-moss text-moss-bright bg-moss/20 font-semibold'
              : 'border-moss-dim/55 text-bone/65 hover:text-bone hover:border-moss/70'
          }`}
          title="Toggle Audio Scope Monitor"
        >
          SCOPE
        </button>

        <button
          onClick={toggleCinemaMode}
          className={`p-1 border rounded-xs transition-colors ${
            cinemaMode
              ? 'border-moss text-moss-bright bg-moss/20'
              : 'border-moss-dim/55 text-bone/65 hover:text-bone hover:border-moss/70'
          }`}
          title="Cinema Mode (C)"
          aria-label="Toggle Cinema Mode"
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-3.5 h-3.5">
            <rect x="2.5" y="4.5" width="15" height="11" rx="1.2" />
            <path d="M2.5 7.5h15M2.5 12.5h15" strokeOpacity="0.45" />
          </svg>
        </button>
      </div>
    </footer>
  );
}
