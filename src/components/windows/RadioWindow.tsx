'use client';

import { usePlayer } from '@/context/PlayerContext';
import { useRoom } from '@/context/RoomContext';
import { RADIO_DSP_MODES, type RadioDspMode } from '@/data/tracks';
import { playTuningStatic } from '@/hooks/useAmbientAudio';
import type { EqSettings } from '@/hooks/useAudioEngine';

const DSP_PRESETS: Array<{
  id: string;
  label: string;
  mode: RadioDspMode;
  eq: EqSettings;
}> = [
  { id: 'clean', label: 'CLEAN', mode: 'direct', eq: { low: 0, mid: 0, high: 0 } },
  { id: 'walkie', label: 'WALKIE-TALKIE', mode: 'shortwave', eq: { low: -8, mid: 6, high: -4 } },
  { id: 'hall', label: 'FLOODED HALL', mode: 'hall', eq: { low: 4, mid: -2, high: -3 } },
  { id: 'warm', label: 'WARM TAPE', mode: 'cassette', eq: { low: 5, mid: 1, high: -6 } },
];

export function RadioContent() {
  const {
    tracks,
    dspMode,
    activeDspMeta,
    setDspMode,
    hallSlowdown,
    toggleHallSlowdown,
    eq,
    setEqBand,
    resetEq,
    playTrack,
    isControlsLocked,
  } = usePlayer();
  const { markControlDragging } = useRoom();

  const activeIdx = Math.max(
    0,
    RADIO_DSP_MODES.findIndex((m) => m.id === dspMode)
  );
  const dialPercent = (activeIdx / Math.max(1, RADIO_DSP_MODES.length - 1)) * 84 + 8;

  const handleSelectDsp = (mode: RadioDspMode) => {
    if (isControlsLocked) return;
    if (mode !== dspMode) {
      playTuningStatic();
      setDspMode(mode);
    }
  };

  const applyPreset = (preset: (typeof DSP_PRESETS)[number]) => {
    if (isControlsLocked) return;
    if (preset.mode !== dspMode) {
      playTuningStatic();
    }
    setDspMode(preset.mode);
    setEqBand('low', preset.eq.low);
    setEqBand('mid', preset.eq.mid);
    setEqBand('high', preset.eq.high);
  };

  const formatDb = (val: number) => `${val > 0 ? '+' : ''}${val.toFixed(0)} dB`;

  return (
    <div className="p-3.5 flex flex-col gap-3 text-xs font-mono">
      {/* Frequency readout + Analog Dial */}
      <div className="bg-qz-bg/85 p-3 rounded-xs border border-moss-dim/50">
        <div className="flex items-center justify-between mb-2">
          <div>
            <p className="text-[10px] text-moss-dim uppercase">DSP Carrier</p>
            <p className="text-lg text-moss-bright font-bold tabular-nums">{activeDspMeta.freq}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-moss-dim uppercase">Signal Stage</p>
            <p className="text-rust text-xs font-semibold">{activeDspMeta.label}</p>
          </div>
        </div>

        {/* Interactive Analog Frequency Dial */}
        <div className="relative h-7 bg-qz-surface border border-moss-dim/45 rounded-xs px-2 flex items-center justify-between overflow-hidden">
          {Array.from({ length: 19 }).map((_, i) => (
            <span
              key={i}
              className={`w-px ${i % 6 === 0 ? 'h-4 bg-moss/70' : 'h-2 bg-moss-dim/45'}`}
            />
          ))}
          <span
            className="absolute top-0 bottom-0 w-0.5 bg-rust shadow-[0_0_8px_rgba(201,123,43,0.9)] transition-all duration-300"
            style={{ left: `${dialPercent}%` }}
          />
        </div>

        <p className="mt-2 text-[10px] text-bone/65">{activeDspMeta.desc}</p>
      </div>

      {/* 4 Real-Time Web Audio DSP Modes */}
      <div className="grid grid-cols-2 gap-1.5">
        {RADIO_DSP_MODES.map((mode) => {
          const isActive = mode.id === dspMode;
          return (
            <button
              key={mode.id}
              disabled={isControlsLocked}
              title={isControlsLocked ? 'HOST LOCKED' : undefined}
              onClick={() => handleSelectDsp(mode.id)}
              className={`p-2 rounded-xs border text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                isActive
                  ? 'bg-moss/20 border-moss text-moss-bright'
                  : 'bg-qz-bg/50 border-moss-dim/45 text-bone/65 hover:border-moss/70 hover:text-bone'
              }`}
            >
              <div className="text-[11px] font-bold tabular-nums">{mode.freq}</div>
              <div className="text-[11px] opacity-90 truncate">{mode.label}</div>
            </button>
          );
        })}
      </div>

      {/* Haunted Hall 0.94x Drift Option */}
      {dspMode === 'hall' && (
        <div className="px-2.5 py-2 bg-qz-bg/75 border border-moss/40 rounded-xs flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] text-moss-bright uppercase">Auditorium Tape Drift</p>
            <p className="text-[10px] text-bone/60">0.94x pitch/tempo drag in flooded hall</p>
          </div>
          <button
            disabled={isControlsLocked}
            title={isControlsLocked ? 'HOST LOCKED' : undefined}
            onClick={toggleHallSlowdown}
            className={`px-2 py-1 text-[11px] rounded-xs border transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
              hallSlowdown
                ? 'bg-moss/25 border-moss text-moss-bright font-semibold'
                : 'bg-qz-surface border-moss-dim/55 text-bone/65 hover:text-bone'
            }`}
          >
            {hallSlowdown ? '0.94x ON' : '1.00x OFF'}
          </button>
        </div>
      )}

      {/* Scan Random Tape */}
      <button
        disabled={isControlsLocked}
        title={isControlsLocked ? 'HOST LOCKED' : undefined}
        onClick={() => {
          if (isControlsLocked || tracks.length === 0) return;
          playTuningStatic();
          const nextIdx = Math.floor(Math.random() * tracks.length);
          playTrack(nextIdx);
        }}
        className="w-full py-2 px-3 rounded-xs bg-qz-elevated hover:bg-moss-dim/30 border border-moss/55 text-moss-bright text-[11px] font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
      >
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
        </svg>
        SCAN RANDOM TAPE
      </button>

      {/* One-Click DSP Presets */}
      <div className="pt-2.5 border-t border-moss-dim/40 flex flex-col gap-2">
        <span className="text-[10px] text-moss-dim uppercase tracking-wider">
          One-Click DSP Presets
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {DSP_PRESETS.map((preset) => {
            const isPresetActive =
              dspMode === preset.mode &&
              eq.low === preset.eq.low &&
              eq.mid === preset.eq.mid &&
              eq.high === preset.eq.high;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isControlsLocked}
                title={isControlsLocked ? 'HOST LOCKED' : undefined}
                onClick={() => applyPreset(preset)}
                className={`px-2 py-1.5 rounded-xs border text-[11px] uppercase tracking-wider transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  isPresetActive
                    ? 'bg-moss/20 border-moss text-moss-bright font-semibold'
                    : 'bg-qz-bg/55 border-moss-dim/45 text-bone/65 hover:text-bone hover:border-moss/65'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Band Hardware EQ */}
      <div className="pt-2.5 border-t border-moss-dim/40 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-moss-bright uppercase tracking-wider">
            3-Band Hardware EQ
          </span>
          <button
            type="button"
            disabled={isControlsLocked}
            title={isControlsLocked ? 'HOST LOCKED' : undefined}
            onClick={resetEq}
            className="px-2 py-0.5 bg-qz-bg hover:bg-qz-elevated border border-moss-dim/55 hover:border-moss text-[11px] text-bone/75 hover:text-moss-bright uppercase rounded-xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            RESET EQ
          </button>
        </div>

        {(
          [
            { key: 'low', control: 'eqLow', label: 'LOW // 120Hz' },
            { key: 'mid', control: 'eqMid', label: 'MID // 1.0kHz' },
            { key: 'high', control: 'eqHigh', label: 'HIGH // 4.5kHz' },
          ] as const
        ).map((band) => (
          <div key={band.key} className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-bone/85">{band.label}</span>
              <span
                className={`tabular-nums ${
                  eq[band.key] === 0 ? 'text-moss-dim' : 'text-moss-bright font-semibold'
                }`}
              >
                {formatDb(eq[band.key])}
              </span>
            </div>
            <input
              type="range"
              disabled={isControlsLocked}
              title={isControlsLocked ? 'HOST LOCKED' : undefined}
              className="moss-range w-full disabled:opacity-45 disabled:cursor-not-allowed"
              min={-12}
              max={12}
              step={1}
              value={eq[band.key]}
              onPointerDown={() => markControlDragging(band.control, true)}
              onPointerUp={() => markControlDragging(band.control, false)}
              onPointerCancel={() => markControlDragging(band.control, false)}
              onChange={(e) => setEqBand(band.key, parseFloat(e.target.value))}
              aria-label={band.label}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export default RadioContent;
