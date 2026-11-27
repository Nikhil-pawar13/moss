'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

export type AmbientChannel = 'rain' | 'wind' | 'hiss' | 'rumble';

export type AmbientLevels = Record<AmbientChannel, number>;

const STORAGE_KEY = 'moss_ambient_mix';

const DEFAULT_LEVELS: AmbientLevels = {
  rain: 0,
  wind: 0,
  hiss: 0,
  rumble: 0,
};

interface AudioEngine {
  ctx: AudioContext;
  masterGain: GainNode;
  channelGains: Record<AmbientChannel, GainNode>;
}

let sharedEngine: AudioEngine | null = null;
const listeners = new Set<() => void>();

let sharedState: { levels: AmbientLevels; isMuted: boolean } = {
  levels: { ...DEFAULT_LEVELS },
  isMuted: false,
};

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function createNoiseBuffer(ctx: AudioContext, type: 'white' | 'pink' | 'brown', seconds = 3) {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const output = buffer.getChannelData(0);

  if (type === 'white') {
    for (let i = 0; i < length; i++) {
      output[i] = Math.random() * 2 - 1;
    }
  } else if (type === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  } else {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 3.2;
    }
  }

  return buffer;
}

function ensureEngine(): AudioEngine | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedEngine) {
    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = sharedState.isMuted ? 0 : 1;
    masterGain.connect(ctx.destination);

    // 1. RAIN: bandpass-filtered pink noise + gentle LFO modulation
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = createNoiseBuffer(ctx, 'pink', 4);
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.7;
    const rainGain = ctx.createGain();
    rainGain.gain.value = sharedState.levels.rain * 0.45;
    const rainLfo = ctx.createOscillator();
    rainLfo.frequency.value = 0.18;
    const rainLfoGain = ctx.createGain();
    rainLfoGain.gain.value = 260;
    rainLfo.connect(rainLfoGain);
    rainLfoGain.connect(rainFilter.frequency);
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);
    rainSrc.start();
    rainLfo.start();

    // 2. WIND: lowpass-filtered brown noise with slow LFO sweeping cutoff
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = createNoiseBuffer(ctx, 'brown', 5);
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 2.2;
    const windGain = ctx.createGain();
    windGain.gain.value = sharedState.levels.wind * 0.55;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.08;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 180;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start();
    windLfo.start();

    // 3. TAPE HISS: highpass white noise + subtle 60Hz analog hum
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = createNoiseBuffer(ctx, 'white', 3);
    hissSrc.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.value = 2400;
    const hissGain = ctx.createGain();
    hissGain.gain.value = sharedState.levels.hiss * 0.14;
    const humOsc = ctx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.value = 60;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.08;
    hissSrc.connect(hissFilter);
    hissFilter.connect(hissGain);
    humOsc.connect(humGain);
    humGain.connect(hissGain);
    hissGain.connect(masterGain);
    hissSrc.start();
    humOsc.start();

    // 4. BUNKER RUMBLE: deep 45-65Hz lowpass sub-rumble
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = createNoiseBuffer(ctx, 'brown', 4);
    rumbleSrc.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 58;
    rumbleFilter.Q.value = 3.0;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = sharedState.levels.rumble * 0.75;
    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(masterGain);
    rumbleSrc.start();

    sharedEngine = {
      ctx,
      masterGain,
      channelGains: {
        rain: rainGain,
        wind: windGain,
        hiss: hissGain,
        rumble: rumbleGain,
      },
    };
  }

  if (sharedEngine.ctx.state === 'suspended') {
    sharedEngine.ctx.resume().catch(() => {});
  }

  return sharedEngine;
}

function syncEngineGains() {
  if (!sharedEngine) return;
  const now = sharedEngine.ctx.currentTime;
  sharedEngine.masterGain.gain.setTargetAtTime(sharedState.isMuted ? 0 : 1, now, 0.04);
  sharedEngine.channelGains.rain.gain.setTargetAtTime(sharedState.levels.rain * 0.45, now, 0.05);
  sharedEngine.channelGains.wind.gain.setTargetAtTime(sharedState.levels.wind * 0.55, now, 0.05);
  sharedEngine.channelGains.hiss.gain.setTargetAtTime(sharedState.levels.hiss * 0.14, now, 0.05);
  sharedEngine.channelGains.rumble.gain.setTargetAtTime(sharedState.levels.rumble * 0.75, now, 0.05);
}

export function playTuningStatic() {
  const engine = ensureEngine();
  if (!engine) return;
  const { ctx } = engine;
  const duration = 0.22;
  const buffer = createNoiseBuffer(ctx, 'white', 0.3);
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  filter.Q.value = 1.4;

  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.stop(now + duration);
}

export function useAmbientAudio() {
  const [, setTick] = useState(0);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const onUpdate = () => setTick((t) => t + 1);
    listeners.add(onUpdate);

    if (!hydratedRef.current) {
      hydratedRef.current = true;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            sharedState = {
              levels: {
                rain: Number(parsed.levels?.rain) || 0,
                wind: Number(parsed.levels?.wind) || 0,
                hiss: Number(parsed.levels?.hiss) || 0,
                rumble: Number(parsed.levels?.rumble) || 0,
              },
              isMuted: Boolean(parsed.isMuted),
            };
            notifyListeners();
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  const persist = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sharedState));
    } catch {
      // ignore
    }
  }, []);

  const setChannelLevel = useCallback(
    (channel: AmbientChannel, value: number) => {
      const clamped = Math.max(0, Math.min(1, value));
      sharedState = {
        ...sharedState,
        levels: { ...sharedState.levels, [channel]: clamped },
      };
      if (clamped > 0 || sharedEngine) {
        ensureEngine();
        syncEngineGains();
      }
      persist();
      notifyListeners();
    },
    [persist]
  );

  const toggleMute = useCallback(() => {
    sharedState = { ...sharedState, isMuted: !sharedState.isMuted };
    if (sharedEngine || !sharedState.isMuted) {
      ensureEngine();
      syncEngineGains();
    }
    persist();
    notifyListeners();
  }, [persist]);

  const killAll = useCallback(() => {
    sharedState = { levels: { ...DEFAULT_LEVELS }, isMuted: false };
    if (sharedEngine) {
      syncEngineGains();
    }
    persist();
    notifyListeners();
  }, [persist]);

  const applyRemoteAmbient = useCallback(
    (patch: { levels?: Partial<AmbientLevels>; isMuted?: boolean }) => {
      const nextLevels: AmbientLevels = {
        rain:
          patch.levels?.rain !== undefined
            ? Math.max(0, Math.min(1, patch.levels.rain))
            : sharedState.levels.rain,
        wind:
          patch.levels?.wind !== undefined
            ? Math.max(0, Math.min(1, patch.levels.wind))
            : sharedState.levels.wind,
        hiss:
          patch.levels?.hiss !== undefined
            ? Math.max(0, Math.min(1, patch.levels.hiss))
            : sharedState.levels.hiss,
        rumble:
          patch.levels?.rumble !== undefined
            ? Math.max(0, Math.min(1, patch.levels.rumble))
            : sharedState.levels.rumble,
      };
      const nextMuted =
        patch.isMuted !== undefined ? Boolean(patch.isMuted) : sharedState.isMuted;

      sharedState = { levels: nextLevels, isMuted: nextMuted };
      if (sharedEngine) {
        syncEngineGains();
      }
      persist();
      notifyListeners();
    },
    [persist]
  );

  const totalEnergy =
    sharedState.levels.rain +
    sharedState.levels.wind +
    sharedState.levels.hiss +
    sharedState.levels.rumble;

  const isAnyActive = !sharedState.isMuted && totalEnergy > 0.01;

  return {
    levels: sharedState.levels,
    isMuted: sharedState.isMuted,
    isAnyActive,
    totalEnergy,
    setChannelLevel,
    toggleMute,
    killAll,
    applyRemoteAmbient,
  };
}
