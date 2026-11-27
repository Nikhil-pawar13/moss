'use client';

import { useEffect, useState } from 'react';
import { useHorrorAudio } from '@/hooks/useHorrorAudio';

interface BloodOverlayProps {
  active: boolean;
  onFinished: () => void;
}

type BreachStage = 'idle' | 'capture' | 'collapse' | 'relock';

const TERMINAL_LINES = [
  'SIGNAL LOST',
  'BIOLOGICAL INTRUSION // QZ-07',
  'PROXIMITY: 0.0m',
  'DO NOT MOVE',
];

export default function BloodOverlay({ active, onFinished }: BloodOverlayProps) {
  const { playBreachShriek, playStaticTear } = useHorrorAudio();
  const [stage, setStage] = useState<BreachStage>('idle');
  const [visibleLines, setVisibleLines] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (!active) {
      setStage('idle');
      setVisibleLines(0);
      return;
    }

    setStage('capture');
    setVisibleLines(0);
    playBreachShriek();

    const t1 = setTimeout(() => {
      setStage('collapse');
    }, 500);

    const lineTimers = TERMINAL_LINES.map((_, idx) =>
      setTimeout(() => {
        setVisibleLines(idx + 1);
      }, 820 + idx * 320)
    );

    const t2 = setTimeout(() => {
      setStage('relock');
      playStaticTear();
    }, 2400);

    const t3 = setTimeout(() => {
      setStage('idle');
      setVisibleLines(0);
      onFinished();
    }, 4200);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      lineTimers.forEach(clearTimeout);
    };
  }, [active, onFinished, playBreachShriek, playStaticTear]);

  if (stage === 'idle') return null;

  // Stage 1 (0–500ms): Violent Visual Capture
  if (stage === 'capture') {
    return (
      <div
        className={`fixed inset-0 z-[9999] overflow-hidden select-none pointer-events-auto flex items-center justify-center ${
          reducedMotion
            ? 'bg-qz-bg/95 transition-opacity duration-300'
            : 'chromatic-strobe screen-shake'
        }`}
      >
        {/* Tearing VHS scanlines */}
        <div className="absolute inset-0 crt-scanlines opacity-85 pointer-events-none" />

        {/* Extreme close-up distorted cordyceps-stalker silhouette with RGB chromatic split */}
        <div className={`relative w-[340px] h-[380px] ${reducedMotion ? '' : 'vhs-tear'}`}>
          {!reducedMotion && (
            <>
              <svg
                viewBox="0 0 120 140"
                className="absolute inset-0 w-full h-full opacity-70"
                style={{ transform: 'translate(-7px, 2px)' }}
              >
                <path
                  d="M 10 140 L 24 88 L 40 72 L 14 14 L 46 36 L 60 6 L 74 36 L 106 14 L 80 72 L 96 88 L 110 140 Z"
                  fill="#8c1d1d"
                />
              </svg>
              <svg
                viewBox="0 0 120 140"
                className="absolute inset-0 w-full h-full opacity-55"
                style={{ transform: 'translate(7px, -2px)' }}
              >
                <path
                  d="M 10 140 L 24 88 L 40 72 L 14 14 L 46 36 L 60 6 L 74 36 L 106 14 L 80 72 L 96 88 L 110 140 Z"
                  fill="#d6d2c4"
                />
              </svg>
            </>
          )}
          <svg viewBox="0 0 120 140" className="relative w-full h-full">
            <path
              d="M 10 140 L 24 88 L 40 72 L 14 14 L 46 36 L 60 6 L 74 36 L 106 14 L 80 72 L 96 88 L 110 140 Z"
              fill="#050605"
            />
            <ellipse cx="47" cy="64" rx="7" ry="8" fill="#d6d2c4" fillOpacity="0.9" />
            <ellipse cx="73" cy="62" rx="6" ry="7" fill="#d6d2c4" fillOpacity="0.85" />
            <ellipse cx="47" cy="64" rx="2.5" ry="3" fill="#050605" />
            <ellipse cx="73" cy="62" rx="2.5" ry="3" fill="#050605" />
            <path d="M 44 84 Q 60 104 76 84 Q 60 94 44 84 Z" fill="#8c1d1d" />
          </svg>
        </div>
      </div>
    );
  }

  // Stage 2 (500ms–2.4s): Hard CRT Collapse + Monospace Intrusion Lines
  if (stage === 'collapse') {
    return (
      <div className="fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center p-6 select-none pointer-events-auto">
        {!reducedMotion && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 bg-bone crt-collapse-line pointer-events-none" />
        )}

        <div className="max-w-md w-full font-mono text-left space-y-2">
          {TERMINAL_LINES.slice(0, visibleLines).map((line, idx) => (
            <p
              key={line}
              className={`text-sm md:text-base tracking-widest uppercase ${
                idx === 1 || idx === 3 ? 'text-blood font-bold' : 'text-bone'
              }`}
            >
              &gt; {line}
            </p>
          ))}
        </div>
      </div>
    );
  }

  // Stage 3 (2.4s–4.2s): Carrier Re-lock
  return (
    <div className="fixed inset-0 z-[9999] bg-qz-bg/95 flex flex-col items-center justify-center p-6 select-none pointer-events-auto">
      <div className="absolute inset-0 film-grain opacity-30 pointer-events-none" />
      <div className="absolute inset-0 crt-scanlines opacity-70 pointer-events-none" />
      <div className="relative text-center font-mono">
        <p className="text-xs md:text-sm text-moss-bright tracking-widest uppercase animate-pulse">
          REACQUIRING CARRIER 98.4 MHz...
        </p>
        <p className="mt-2 text-[10px] text-moss-dim uppercase tracking-wider">
          QUARANTINE RECEIVER STABILIZING
        </p>
      </div>
    </div>
  );
}
