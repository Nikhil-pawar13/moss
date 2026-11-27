'use client';

import { useEffect, useRef } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import { useRoom } from '@/context/RoomContext';
import type { AmbientChannel } from '@/hooks/useAmbientAudio';

const CHANNELS: Array<{ id: AmbientChannel; label: string; desc: string }> = [
  { id: 'rain', label: 'CONCRETE RAIN', desc: 'Bandpass precipitation' },
  { id: 'wind', label: 'HALLWAY WIND', desc: 'Swept lowpass draft' },
  { id: 'hiss', label: 'TAPE HISS', desc: 'Analog oxide + 60Hz hum' },
  { id: 'rumble', label: 'BUNKER RUMBLE', desc: '58Hz sub-structure' },
];

export function SignalsContent() {
  const { isPlaying, speed } = usePlayer();
  const { levels, isMuted, totalEnergy, isAnyActive, setChannelLevel, toggleMute, killAll, isEnvLocked } =
    useEnvironment();
  const { markControlDragging } = useRoom();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(77, 94, 69, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const musicAmp = isPlaying ? 9 : 1.5;
      const ambientAmp = !isMuted ? totalEnergy * 5.5 : 0;
      const amp = Math.min(h * 0.42, musicAmp + ambientAmp);
      const rate = isPlaying ? 0.08 * speed : 0.03;

      ctx.strokeStyle = isPlaying || isAnyActive ? '#b4d49c' : '#4d5e45';
      ctx.lineWidth = 1.6;
      ctx.beginPath();

      for (let x = 0; x < w; x++) {
        const norm = x / w;
        const carrier =
          Math.sin(norm * 14 + phase) * 0.6 +
          Math.sin(norm * 29 - phase * 1.4) * 0.25 +
          (isAnyActive ? (Math.random() - 0.5) * 0.35 : 0);
        const y = h / 2 + carrier * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      phase += rate;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, isMuted, totalEnergy, isAnyActive]);

  return (
    <div className="p-3.5 flex flex-col gap-3 text-xs font-mono">
      <div className="flex items-center justify-between text-[11px] text-bone/80">
        <span>CARRIER: 1420.405 MHz</span>
        <span className="flex items-center gap-1.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isPlaying || isAnyActive ? 'bg-moss-bright animate-ping' : 'bg-moss-dim'
            }`}
          />
          <span className={isPlaying || isAnyActive ? 'text-moss-bright' : 'text-moss-dim'}>
            {isPlaying || isAnyActive ? 'ACTIVE' : 'STANDBY'}
          </span>
        </span>
      </div>

      {/* Live Carrier Oscilloscope */}
      <div className="bg-qz-bg/90 rounded-xs border border-moss-dim/50 p-1.5">
        <canvas ref={canvasRef} width={300} height={54} className="w-full h-13 block" />
      </div>

      {/* 4-Channel Ambient Faders */}
      <div className="flex flex-col gap-2.5 pt-1">
        {CHANNELS.map((ch) => {
          const val = levels[ch.id];
          return (
            <div key={ch.id} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-bone tracking-wider">{ch.label}</span>
                <span className="text-moss-dim tabular-nums">{Math.round(val * 100)}%</span>
              </div>
              <input
                type="range"
                disabled={isEnvLocked}
                title={isEnvLocked ? 'HOST LOCKED' : undefined}
                className="moss-range w-full disabled:opacity-45 disabled:cursor-not-allowed"
                min={0}
                max={1}
                step={0.01}
                value={val}
                onPointerDown={() => markControlDragging(ch.id, true)}
                onPointerUp={() => markControlDragging(ch.id, false)}
                onPointerCancel={() => markControlDragging(ch.id, false)}
                onChange={(e) => setChannelLevel(ch.id, parseFloat(e.target.value))}
                aria-label={ch.label}
              />
            </div>
          );
        })}
      </div>

      {/* Master Controls */}
      <div className="flex items-center gap-2 pt-2 border-t border-moss-dim/40">
        <button
          disabled={isEnvLocked}
          title={isEnvLocked ? 'HOST LOCKED' : undefined}
          onClick={toggleMute}
          className={`flex-1 py-1.5 px-2.5 rounded-xs border text-[11px] uppercase tracking-wider transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
            isMuted
              ? 'bg-rust/20 border-rust text-rust'
              : 'bg-qz-elevated border-moss-dim/60 text-bone hover:border-moss'
          }`}
        >
          {isMuted ? 'AMBIENT MUTED' : 'MUTE AMBIENT'}
        </button>
        <button
          disabled={isEnvLocked}
          title={isEnvLocked ? 'HOST LOCKED' : undefined}
          onClick={killAll}
          className="py-1.5 px-2.5 rounded-xs border border-blood/60 bg-blood/15 hover:bg-blood/30 text-bone text-[11px] uppercase tracking-wider transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          KILL ALL
        </button>
      </div>
    </div>
  );
}

export default SignalsContent;
