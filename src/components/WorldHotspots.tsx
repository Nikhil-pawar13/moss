'use client';

import { useEffect, useRef, useState } from 'react';
import { useEnvironment } from '@/context/EnvironmentContext';
import { usePlayer } from '@/context/PlayerContext';
import { playTuningStatic } from '@/hooks/useAmbientAudio';

interface WorldHotspotsProps {
  onCctvSweep: () => void;
}

export default function WorldHotspots({ onCctvSweep }: WorldHotspotsProps) {
  const {
    flashlightOn,
    emergencyLampOn,
    secretLogUnlocked,
    cinemaMode,
    toggleEmergencyLamp,
    unlockSecretLog,
  } = useEnvironment();
  const { signalShield } = usePlayer();

  const [lampTip, setLampTip] = useState<string | null>(null);
  const [cctvFlash, setCctvFlash] = useState(false);
  const [graffitiNotice, setGraffitiNotice] = useState(false);

  const cctvAnchorRef = useRef<HTMLButtonElement | null>(null);
  const cctvPupilRef = useRef<SVGGElement | null>(null);
  const graffitiBtnRef = useRef<HTMLButtonElement | null>(null);
  const lampTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cctvTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const graffitiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stateRef = useRef({ flashlightOn, secretLogUnlocked });
  const lastPointerRef = useRef({ x: -9999, y: -9999 });

  // Smoothly update CCTV lens tracking + hidden graffiti beam illumination via refs (zero setState)
  useEffect(() => {
    stateRef.current = { flashlightOn, secretLogUnlocked };
    const updateSpots = (clientX: number, clientY: number) => {
      lastPointerRef.current = { x: clientX, y: clientY };
      if (clientX < 0 || clientY < 0) return;
      // 1. CCTV pupil angle tracking
      if (cctvAnchorRef.current && cctvPupilRef.current) {
        const rect = cctvAnchorRef.current.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const angle = Math.atan2(clientY - cy, clientX - cx);
        const dist = Math.min(1, Math.hypot(clientX - cx, clientY - cy) / 260);
        const offsetX = Math.cos(angle) * 3.2 * dist;
        const offsetY = Math.sin(angle) * 2.6 * dist;
        cctvPupilRef.current.setAttribute(
          'transform',
          `translate(${offsetX.toFixed(2)}, ${offsetY.toFixed(2)})`
        );
      }

      // 2. Flashlight-only hidden wall graffiti opacity
      if (graffitiBtnRef.current) {
        if (!stateRef.current.flashlightOn) {
          graffitiBtnRef.current.style.opacity = '0';
          graffitiBtnRef.current.style.pointerEvents = 'none';
        } else {
          const rect = graffitiBtnRef.current.getBoundingClientRect();
          const gx = rect.left + rect.width * 0.5;
          const gy = rect.top + rect.height * 0.5;
          const dist = Math.hypot(clientX - gx, clientY - gy);
          const threshold = 170;

          if (dist >= threshold) {
            const base = stateRef.current.secretLogUnlocked ? '0.08' : '0';
            graffitiBtnRef.current.style.opacity = base;
            graffitiBtnRef.current.style.pointerEvents = 'none';
          } else {
            const factor = 1 - dist / threshold;
            const maxOpacity = stateRef.current.secretLogUnlocked ? 0.55 : 0.85;
            graffitiBtnRef.current.style.opacity = (factor * maxOpacity).toFixed(3);
            graffitiBtnRef.current.style.pointerEvents = factor > 0.14 ? 'auto' : 'none';
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      updateSpots(e.clientX, e.clientY);
    };

    // Re-evaluate immediately when flashlight toggles
    if (!flashlightOn && graffitiBtnRef.current) {
      graffitiBtnRef.current.style.opacity = '0';
      graffitiBtnRef.current.style.pointerEvents = 'none';
    } else if (flashlightOn) {
      updateSpots(lastPointerRef.current.x, lastPointerRef.current.y);
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [flashlightOn, secretLogUnlocked]);

  useEffect(() => {
    return () => {
      if (lampTimerRef.current) clearTimeout(lampTimerRef.current);
      if (cctvTimerRef.current) clearTimeout(cctvTimerRef.current);
      if (graffitiTimerRef.current) clearTimeout(graffitiTimerRef.current);
    };
  }, []);

  const handleLampClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextState = !emergencyLampOn;
    toggleEmergencyLamp();
    setLampTip(nextState ? 'AUX LAMP // ON' : 'AUX LAMP // OFF');
    if (lampTimerRef.current) clearTimeout(lampTimerRef.current);
    lampTimerRef.current = setTimeout(() => setLampTip(null), 1800);
  };

  const handleCctvClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    playTuningStatic();
    setCctvFlash(true);
    if (!signalShield) {
      onCctvSweep();
    }
    if (cctvTimerRef.current) clearTimeout(cctvTimerRef.current);
    cctvTimerRef.current = setTimeout(() => setCctvFlash(false), 1400);
  };

  const handleGraffitiClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!flashlightOn) return;
    if (!secretLogUnlocked) {
      unlockSecretLog();
      setGraffitiNotice(true);
      if (graffitiTimerRef.current) clearTimeout(graffitiTimerRef.current);
      graffitiTimerRef.current = setTimeout(() => setGraffitiNotice(false), 3200);
    }
  };

  return (
    <div className="hidden md:block fixed inset-0 z-10 pointer-events-none select-none">
      {/* 1. Flickering Overhead Emergency Lamp (hidden in Cinema Mode) */}
      <div
        aria-hidden={cinemaMode}
        className={`absolute top-12 left-[33%] transition-opacity duration-300 ${
          cinemaMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={handleLampClick}
          tabIndex={cinemaMode ? -1 : 0}
          title={emergencyLampOn ? 'Cut overhead emergency lamp' : 'Restore overhead emergency lamp'}
          className={`relative group flex flex-col items-center cursor-pointer focus:outline-none ${
            cinemaMode ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          {/* Soft, edge-free circular radial tungsten bloom centered on bulb */}
          {emergencyLampOn ? (
            <span
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-60 h-60 rounded-full animate-pulse"
              style={{
                background:
                  'radial-gradient(circle, rgba(255,192,112,0.44) 0%, rgba(235,138,56,0.18) 36%, rgba(185,76,28,0.04) 56%, transparent 72%)',
              }}
            />
          ) : (
            <span
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 rounded-full transition-opacity duration-300"
              style={{
                background:
                  'radial-gradient(circle, rgba(6,10,14,0.55) 0%, rgba(8,12,14,0.22) 45%, transparent 70%)',
              }}
            />
          )}
          <svg
            viewBox="0 0 44 58"
            className="relative z-10 w-10 h-13 drop-shadow-[0_6px_12px_rgba(0,0,0,0.9)] transition-transform group-hover:scale-105"
          >
            {/* Suspension cord */}
            <line x1="22" y1="0" x2="22" y2="16" stroke="#4d5e45" strokeWidth="1.5" />
            {/* Metal cap */}
            <path d="M13 16 L31 16 L35 23 L9 23 Z" fill="#1a1f1a" stroke="#4d5e45" strokeWidth="1" />
            {/* Industrial bulb & cage */}
            <ellipse
              cx="22"
              cy="31"
              rx="8"
              ry="10"
              fill={emergencyLampOn ? '#e88b35' : '#121612'}
              fillOpacity={emergencyLampOn ? 0.92 : 0.9}
              stroke="#4d5e45"
              strokeWidth="1.2"
            />
            <path
              d="M15 24 L29 38 M29 24 L15 38 M22 21 L22 41"
              stroke="#0b0d0b"
              strokeWidth="1"
              strokeOpacity="0.65"
            />
            {emergencyLampOn && (
              <circle cx="22" cy="30" r="3.4" fill="#fff0cc" fillOpacity="0.96" />
            )}
          </svg>
          <span className="pointer-events-none mt-0.5 px-1.5 py-0.5 bg-qz-bg/80 border border-moss-dim/60 rounded-xs font-mono text-[10px] tracking-wider text-bone/90 opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap">
            [AUX LAMP]
          </span>
        </button>

        {lampTip && (
          <div className="relative z-10 mt-1 px-2 py-0.5 bg-qz-surface/90 border border-rust/60 rounded-xs font-mono text-[10px] text-rust whitespace-nowrap tracking-wider">
            {lampTip}
          </div>
        )}
      </div>

      {/* 2. Cursor-Tracking Corner CCTV Sensor (upper-right ceiling zone) */}
      <div className="absolute top-12 right-[23%]">
        <button
          ref={cctvAnchorRef}
          type="button"
          onClick={handleCctvClick}
          title="Trigger CCTV optical sweep"
          className="pointer-events-auto relative group flex flex-col items-center cursor-pointer focus:outline-none"
        >
          <svg
            viewBox="0 0 64 46"
            className="w-14 h-10 drop-shadow-[0_6px_14px_rgba(0,0,0,0.92)] transition-transform group-hover:scale-105"
          >
            {/* Ceiling bracket */}
            <path d="M46 4 L56 4 L56 16 L48 16" fill="none" stroke="#4d5e45" strokeWidth="2" />
            {/* Camera housing */}
            <path
              d="M10 14 L46 10 L48 28 L12 30 Z"
              fill="#121612"
              stroke="#4d5e45"
              strokeWidth="1.3"
            />
            <rect x="6" y="15" width="7" height="14" rx="1" fill="#0b0d0b" stroke="#4d5e45" strokeWidth="1" />
            {/* Lens barrel */}
            <circle cx="20" cy="22" r="6.5" fill="#060806" stroke="#8fae79" strokeWidth="1" strokeOpacity="0.55" />
            {/* Cursor-tracking inner pupil + red status LED */}
            <g ref={cctvPupilRef}>
              <circle cx="20" cy="22" r="2.8" fill="#1a1f1a" stroke="#b4d49c" strokeWidth="0.7" strokeOpacity="0.7" />
              <circle
                cx="20"
                cy="22"
                r="1.1"
                fill={cctvFlash ? '#b4d49c' : '#c92a2a'}
              />
            </g>
            {/* Recording indicator */}
            <circle
              cx="41"
              cy="15"
              r="1.6"
              fill={cctvFlash ? '#b4d49c' : '#991b1b'}
              className="animate-pulse"
            />
          </svg>
          <span className="pointer-events-none mt-0.5 px-1.5 py-0.5 bg-qz-bg/80 border border-moss-dim/60 rounded-xs font-mono text-[10px] tracking-wider text-bone/90 opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap">
            [CAM-01]
          </span>
        </button>

        {cctvFlash && (
          <div className="mt-1 px-2 py-0.5 bg-qz-surface/95 border border-moss/70 rounded-xs font-mono text-[10px] text-moss-bright whitespace-nowrap tracking-wider animate-pulse">
            OPTICAL SWEEP // CH-02
          </div>
        )}
      </div>

      {/* 3. Flashlight-Only Hidden Wall Graffiti (center-right ruin wall) */}
      <div className="absolute bottom-[26%] left-[56%] -translate-x-1/2">
        <button
          ref={graffitiBtnRef}
          type="button"
          onClick={handleGraffitiClick}
          style={{ opacity: 0, pointerEvents: 'none' }}
          title={
            secretLogUnlocked
              ? 'Classified graffiti logged in ARCHIVE'
              : 'Inspect illuminated QZ marking'
          }
          className={`relative px-3 py-2 rounded-xs border text-left font-mono transition-colors duration-150 cursor-pointer focus:outline-none ${
            secretLogUnlocked
              ? 'bg-qz-bg/45 border-moss-dim/40 text-moss-dim'
              : 'bg-qz-bg/65 border-rust/45 hover:border-bone/70 text-bone/90'
          }`}
        >
          <div className="flex items-center gap-2">
            {/* Worn cordyceps / biohazard stencil */}
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className={`w-5 h-5 flex-shrink-0 ${
                secretLogUnlocked ? 'text-moss-dim' : 'text-rust'
              }`}
            >
              <circle cx="12" cy="12" r="8" strokeDasharray="3 2" />
              <circle cx="12" cy="12" r="2.2" />
              <path d="M12 4v4M12 16v4M4 12h4M16 12h4" />
            </svg>
            <div>
              <p className="text-[10px] font-bold tracking-widest uppercase">
                DO NOT ANSWER 108.0 // ARCHIVE KEY #04
              </p>
              <p className="text-[9px] tracking-wider uppercase opacity-75">
                {secretLogUnlocked ? '[RECOVERED // LOGGED]' : '[CLICK TO EXTRACT TRANSMISSION]'}
              </p>
            </div>
          </div>
        </button>

        {graffitiNotice && (
          <div className="mt-1.5 px-2.5 py-1 bg-qz-surface/95 border border-moss-bright text-moss-bright font-mono text-[10px] tracking-wider uppercase rounded-xs shadow-lg whitespace-nowrap">
            CLASSIFIED ENTRY RECOVERED -&gt; CHECK LOGS
          </div>
        )}
      </div>
    </div>
  );
}
