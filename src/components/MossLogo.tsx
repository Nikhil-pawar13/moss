'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import MossMark from '@/components/MossMark';

interface MossLogoProps {
  isSubtitleCorrupt: boolean;
  subtitleGlitchText: string;
}

let logoAudioCtx: AudioContext | null = null;

function getLogoAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!logoAudioCtx) {
    logoAudioCtx = new AudioCtx();
  }
  if (logoAudioCtx.state === 'suspended') {
    logoAudioCtx.resume().catch(() => {});
  }
  return logoAudioCtx;
}

function playRelayClick(stage: number) {
  const ctx = getLogoAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = 0.028;

  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(1100 + stage * 180, now);
  osc.frequency.exponentialRampToValueAtTime(280, now + dur);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.005);
}

function playOvergrowthChime() {
  const ctx = getLogoAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const freqs = [92.5, 138.59, 261.63]; // F#2, C#3, C4 eerie interval

  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx === 0 ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(f, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(idx === 0 ? 0.09 : 0.06, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 2.2);
  });
}

const TENDRILS = [
  'M 4 32 C 18 32, 24 22, 34 10',
  'M 18 32 C 36 33, 46 28, 60 31 C 74 34, 88 26, 102 18',
  'M 136 32 C 118 32, 110 22, 98 8',
  'M 52 32 C 58 20, 66 12, 74 4',
  'M 122 31 C 102 34, 84 35, 68 32 C 48 29, 32 35, 10 27',
];

export default function MossLogo({
  isSubtitleCorrupt,
  subtitleGlitchText,
}: MossLogoProps) {
  const {
    isMuted,
    signalShield,
    overgrownUnlocked,
    overgrownToast,
    unlockOvergrownReel,
  } = usePlayer();
  const { cinemaMode } = useEnvironment();

  const [tapStage, setTapStage] = useState(0);
  const [tendrilsVisible, setTendrilsVisible] = useState(false);
  const [mutatedText, setMutatedText] = useState(false);
  const [microTwitch, setMicroTwitch] = useState(false);

  const mutateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const twitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync tendril visibility if already unlocked in localStorage
  useEffect(() => {
    if (!overgrownUnlocked) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setTapStage(5);
      setTendrilsVisible(true);
    });
    return () => {
      cancelled = true;
    };
  }, [overgrownUnlocked]);

  // Rare (~18-26s) 160ms horizontal CRT micro-twitch (respects prefers-reduced-motion)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedQuery.matches) return;

    let loopTimer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const delay = 18000 + Math.random() * 8000;
      loopTimer = setTimeout(() => {
        if (!document.hidden && !reducedQuery.matches) {
          setMicroTwitch(true);
          twitchTimerRef.current = setTimeout(() => setMicroTwitch(false), 160);
        }
        schedule();
      }, delay);
    };

    schedule();
    return () => {
      clearTimeout(loopTimer);
      if (twitchTimerRef.current) clearTimeout(twitchTimerRef.current);
      if (mutateTimerRef.current) clearTimeout(mutateTimerRef.current);
    };
  }, []);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (!isMuted) {
      playRelayClick(tapStage);
    }

    if (overgrownUnlocked) {
      setTendrilsVisible((prev) => !prev);
      return;
    }

    const nextStage = Math.min(5, tapStage + 1);
    setTapStage(nextStage);
    setTendrilsVisible(true);

    if (nextStage === 5) {
      setMutatedText(true);
      if (!isMuted && !signalShield) {
        playOvergrowthChime();
      }
      unlockOvergrownReel();
      if (mutateTimerRef.current) clearTimeout(mutateTimerRef.current);
      mutateTimerRef.current = setTimeout(() => {
        setMutatedText(false);
      }, 1800);
    }
  };

  const activeTendrils = overgrownUnlocked
    ? tendrilsVisible
      ? 5
      : 0
    : tendrilsVisible
    ? tapStage
    : 0;

  return (
    <div
      className={`hidden md:flex fixed top-9 left-1/2 -translate-x-1/2 z-15 flex-col items-center select-none transition-opacity duration-500 ${
        cinemaMode ? 'opacity-40 hover:opacity-75' : 'opacity-100'
      }`}
    >
      <button
        type="button"
        onClick={handleClick}
        title={
          overgrownUnlocked
            ? 'Toggle fungal overgrowth tendrils'
            : `MOSS // Signal Node (${tapStage}/5)`
        }
        className="group relative px-4 py-1 cursor-pointer focus:outline-none"
      >
        {/* Subtle upward drifting spore specks (idle life) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          <span
            className="absolute left-[18%] top-2 w-1 h-1 rounded-full bg-moss-bright/45"
            style={{ animation: 'float-up 6.5s ease-in infinite' }}
          />
          <span
            className="absolute left-[52%] top-1 w-0.5 h-0.5 rounded-full bg-bone/50"
            style={{ animation: 'float-up 8s ease-in infinite', animationDelay: '1.8s' }}
          />
          <span
            className="absolute left-[82%] top-2 w-1 h-1 rounded-full bg-moss/45"
            style={{ animation: 'float-up 7.2s ease-in infinite', animationDelay: '3.4s' }}
          />
        </span>

        {/* Procedural SVG moss/fungal tendrils creeping along letter baseline */}
        <svg
          viewBox="0 0 140 36"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
        >
          {TENDRILS.map((d, idx) => {
            const visible = idx < activeTendrils;
            return (
              <path
                key={idx}
                d={d}
                pathLength={1}
                fill="none"
                stroke={idx === 3 ? '#b4d49c' : '#8fae79'}
                strokeWidth={idx === 1 || idx === 4 ? '1.3' : '1.0'}
                strokeLinecap="round"
                strokeOpacity={visible ? 0.72 : 0}
                style={{
                  strokeDasharray: 1,
                  strokeDashoffset: visible ? 0 : 1,
                  transition: 'stroke-dashoffset 520ms ease-out, stroke-opacity 350ms ease',
                }}
              />
            );
          })}
        </svg>

        {/* Compact Stencil Emblem */}
        <h1
          className={`stencil-title relative flex items-center justify-center gap-2 font-display font-bold uppercase text-[28px] leading-none transition-all duration-300 ${
            mutatedText
              ? 'text-blood tracking-[0.26em] drop-shadow-[-2px_0_0_rgba(180,212,156,0.65)]'
              : 'text-bone/90 tracking-[0.16em] group-hover:tracking-[0.22em] group-hover:text-moss-bright'
          } ${microTwitch ? 'translate-x-[2px] skew-x-3 opacity-85' : ''}`}
          style={{
            animation: mutatedText ? undefined : 'pulse 6s ease-in-out infinite',
          }}
        >
          <MossMark
            size={24}
            className="flex-shrink-0 drop-shadow-[0_0_8px_rgba(200,162,200,0.35)]"
          />
          <span>{mutatedText ? 'IT GROWS' : 'MOSS'}</span>
        </h1>

        {/* Hover signal lock underline */}
        <span
          aria-hidden="true"
          className="block mx-auto mt-1 h-px w-0 group-hover:w-full bg-gradient-to-r from-transparent via-moss-bright/70 to-transparent transition-all duration-300"
        />
      </button>

      {/* Single-line micro-caption */}
      <p
        className={`pointer-events-none -mt-0.5 text-[10px] tracking-[0.22em] font-mono uppercase transition-colors ${
          isSubtitleCorrupt ? 'text-blood font-semibold' : 'text-bone/55'
        }`}
      >
        {isSubtitleCorrupt ? subtitleGlitchText : 'QZ-07 // 2004'}
      </p>

      {/* Secret unlock toast */}
      {overgrownToast && (
        <div className="pointer-events-none mt-2 px-2.5 py-1 bg-qz-surface/90 border border-moss-bright/70 rounded-xs font-mono text-[9px] tracking-widest text-moss-bright uppercase shadow-lg animate-pulse">
          {overgrownToast}
        </div>
      )}
    </div>
  );
}
