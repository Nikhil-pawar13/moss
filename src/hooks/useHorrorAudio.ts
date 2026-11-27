'use client';

import { useCallback, useEffect, useRef } from 'react';
import { usePlayer } from '@/context/PlayerContext';

const MAX_HORROR_GAIN = 0.42;

interface HorrorAudioNodes {
  ctx: AudioContext;
  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
}

let sharedHorrorAudio: HorrorAudioNodes | null = null;

function createDistortionCurve(amount = 40) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function getOrCreateHorrorAudio(): HorrorAudioNodes | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedHorrorAudio) {
    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.2;

    const masterGain = ctx.createGain();
    masterGain.gain.value = MAX_HORROR_GAIN;

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    sharedHorrorAudio = { ctx, compressor, masterGain };
  }

  if (sharedHorrorAudio.ctx.state === 'suspended') {
    sharedHorrorAudio.ctx.resume().catch(() => {});
  }

  return sharedHorrorAudio;
}

export function useHorrorAudio() {
  const { signalShield, isMuted } = usePlayer();
  const silencedRef = useRef(signalShield || isMuted);
  silencedRef.current = signalShield || isMuted;

  const droneStopRef = useRef<(() => void) | null>(null);

  // Lazy-unlock audio context on first user gesture
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      if (!silencedRef.current) {
        getOrCreateHorrorAudio();
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Immediately silence active drone if Signal Shield or master Mute turns on
  useEffect(() => {
    if (signalShield || isMuted) {
      if (droneStopRef.current) {
        droneStopRef.current();
        droneStopRef.current = null;
      }
      if (sharedHorrorAudio) {
        const now = sharedHorrorAudio.ctx.currentTime;
        sharedHorrorAudio.masterGain.gain.setTargetAtTime(0, now, 0.02);
      }
    } else if (sharedHorrorAudio) {
      const now = sharedHorrorAudio.ctx.currentTime;
      sharedHorrorAudio.masterGain.gain.setTargetAtTime(MAX_HORROR_GAIN, now, 0.05);
    }
  }, [signalShield, isMuted]);

  // 1. Dry organic clicker burst (3–6 irregularly spaced 12–25ms impulses through dual bandpass)
  const playClickerBurst = useCallback((pan?: number) => {
    if (silencedRef.current) return;
    const nodes = getOrCreateHorrorAudio();
    if (!nodes) return;

    const { ctx, compressor } = nodes;
    const count = 3 + Math.floor(Math.random() * 4); // 3 to 6 clicks
    const panVal =
      typeof pan === 'number'
        ? Math.max(-0.8, Math.min(0.8, pan))
        : (Math.random() > 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.45);

    const panner = ctx.createStereoPanner();
    panner.pan.value = panVal;
    panner.connect(compressor);

    let offset = 0;
    for (let i = 0; i < count; i++) {
      const clickDur = 0.012 + Math.random() * 0.013; // 12–25ms
      const startTime = ctx.currentTime + offset;
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, clickDur);

      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.value = 1750 + (Math.random() - 0.5) * 180;
      bp1.Q.value = 7.5;

      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 3300 + (Math.random() - 0.5) * 260;
      bp2.Q.value = 8.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, startTime);
      env.gain.exponentialRampToValueAtTime(0.85, startTime + 0.002);
      env.gain.exponentialRampToValueAtTime(0.001, startTime + clickDur);

      src.connect(bp1);
      src.connect(bp2);
      bp1.connect(env);
      bp2.connect(env);
      env.connect(panner);

      src.start(startTime);
      src.stop(startTime + clickDur + 0.005);

      offset += 0.045 + Math.random() * 0.095;
    }
  }, []);

  // 2. Low detuned 41Hz + 43.5Hz sub-bass dread drone
  const playDreadDrone = useCallback((intensity = 0.6) => {
    if (silencedRef.current) return;
    const nodes = getOrCreateHorrorAudio();
    if (!nodes) return;

    if (droneStopRef.current) {
      droneStopRef.current();
      droneStopRef.current = null;
    }

    const { ctx, compressor } = nodes;
    const clampedIntensity = Math.max(0.1, Math.min(1, intensity));
    const now = ctx.currentTime;
    const totalDur = 5.5;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 41;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 43.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(110, now);
    lp.frequency.linearRampToValueAtTime(185, now + 2.2);
    lp.frequency.linearRampToValueAtTime(90, now + totalDur);
    lp.Q.value = 2.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.32 * clampedIntensity, now + 1.4);
    env.gain.setValueAtTime(0.32 * clampedIntensity, now + 3.4);
    env.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(env);
    env.connect(compressor);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + totalDur + 0.05);
    oscB.stop(now + totalDur + 0.05);

    droneStopRef.current = () => {
      try {
        const stopAt = ctx.currentTime;
        env.gain.cancelScheduledValues(stopAt);
        env.gain.setTargetAtTime(0.0001, stopAt, 0.05);
        oscA.stop(stopAt + 0.15);
        oscB.stop(stopAt + 0.15);
      } catch {}
    };
  }, []);

  // 3. Sharp 180ms distorted radio squelch / tear
  const playStaticTear = useCallback(() => {
    if (silencedRef.current) return;
    const nodes = getOrCreateHorrorAudio();
    if (!nodes) return;

    const { ctx, compressor } = nodes;
    const now = ctx.currentTime;
    const dur = 0.18;

    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, dur);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createDistortionCurve(55);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, now);
    bp.frequency.exponentialRampToValueAtTime(750, now + dur);
    bp.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(0.45, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(shaper);
    shaper.connect(bp);
    bp.connect(env);
    env.connect(compressor);

    src.start(now);
    src.stop(now + dur + 0.02);
  }, []);

  // 4. Layered 650ms Level 3 breach shriek
  const playBreachShriek = useCallback(() => {
    if (silencedRef.current) return;
    const nodes = getOrCreateHorrorAudio();
    if (!nodes) return;

    const { ctx, compressor } = nodes;
    const now = ctx.currentTime;
    const dur = 0.65;

    // Layer A: Sub-bass thud (55Hz -> 24Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(55, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + dur);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.85, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    subOsc.connect(subGain);
    subGain.connect(compressor);
    subOsc.start(now);
    subOsc.stop(now + dur + 0.02);

    // Layer B: Ring-modulated distorted static burst
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, dur);

    const ringCarrier = ctx.createOscillator();
    ringCarrier.type = 'sawtooth';
    ringCarrier.frequency.setValueAtTime(420, now);
    ringCarrier.frequency.exponentialRampToValueAtTime(160, now + dur);

    const ringGain = ctx.createGain();
    ringGain.gain.value = 0;
    ringCarrier.connect(ringGain.gain);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createDistortionCurve(70);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, now);
    bp.Q.value = 1.2;

    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(0.001, now);
    noiseEnv.gain.exponentialRampToValueAtTime(0.6, now + 0.025);
    noiseEnv.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(ringGain);
    ringGain.connect(shaper);
    shaper.connect(bp);
    bp.connect(noiseEnv);
    noiseEnv.connect(compressor);

    noise.start(now);
    ringCarrier.start(now);
    noise.stop(now + dur + 0.02);
    ringCarrier.stop(now + dur + 0.02);

    // Layer C: Rapid clicker flutter
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.055;
      const cSrc = ctx.createBufferSource();
      cSrc.buffer = createNoiseBuffer(ctx, 0.018);

      const cFilter = ctx.createBiquadFilter();
      cFilter.type = 'bandpass';
      cFilter.frequency.value = 2400 + (i % 2) * 900;
      cFilter.Q.value = 6.0;

      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.65, t);
      cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);

      cSrc.connect(cFilter);
      cFilter.connect(cGain);
      cGain.connect(compressor);
      cSrc.start(t);
      cSrc.stop(t + 0.022);
    }
  }, []);

  return {
    playClickerBurst,
    playDreadDrone,
    playStaticTear,
    playBreachShriek,
  };
}
