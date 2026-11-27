'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import type { RadioDspMode } from '@/data/tracks';

export interface EqSettings {
  low: number; // -12 to +12 dB (120Hz)
  mid: number; // -12 to +12 dB (1000Hz)
  high: number; // -12 to +12 dB (4500Hz)
}

export interface AudioEnergy {
  bass: number;
  mid: number;
  treble: number;
  overall: number;
}

interface AudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  lowFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  highFilter: BiquadFilterNode;
  directGain: GainNode;
  shortwaveGain: GainNode;
  hallDryGain: GainNode;
  hallWetGain: GainNode;
  cassetteGain: GainNode;
  masterGain: GainNode;
  analyser: AnalyserNode;
  lfoOscs: OscillatorNode[];
}

function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  return curve;
}

function buildHallImpulseResponse(ctx: AudioContext, durationSec = 2.3, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      // Gentle high-frequency air damping
      lp = lp * 0.55 + white * 0.45;
      // Early reflection cluster in first 60ms
      const early = i < rate * 0.06 && i % Math.floor(rate * 0.011) < 8 ? 1.4 : 1.0;
      data[i] = lp * env * early * 0.65;
    }
  }

  return impulse;
}

interface UseAudioEngineOptions {
  dspMode: RadioDspMode;
  eq: EqSettings;
  volume: number; // 0..100
  isMuted: boolean;
  playbackRate: number;
  onEnded: () => void;
  onError: () => void;
}

export function useAudioEngine({
  dspMode,
  eq,
  volume,
  isMuted,
  playbackRate,
  onEnded,
  onError,
}: UseAudioEngineOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const waveBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const loadSeqRef = useRef(0);
  const settleReadyRef = useRef<((err?: Error) => void) | null>(null);
  const stalledRef = useRef(false);

  const onEndedRef = useRef(onEnded);
  const onErrorRef = useRef(onError);
  const latestParamsRef = useRef({ dspMode, eq, volume, isMuted, playbackRate });

  useEffect(() => {
    onEndedRef.current = onEnded;
    onErrorRef.current = onError;
    latestParamsRef.current = { dspMode, eq, volume, isMuted, playbackRate };
  }, [onEnded, onError, dspMode, eq, volume, isMuted, playbackRate]);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const revokeActiveUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const syncGraphParameters = useCallback(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const { ctx, lowFilter, midFilter, highFilter, directGain, shortwaveGain, hallDryGain, hallWetGain, cassetteGain, masterGain } = graph;
    const { dspMode: mode, eq: eqVals, volume: vol, isMuted: muted } = latestParamsRef.current;
    const now = ctx.currentTime;

    lowFilter.gain.setTargetAtTime(eqVals.low, now, 0.02);
    midFilter.gain.setTargetAtTime(eqVals.mid, now, 0.02);
    highFilter.gain.setTargetAtTime(eqVals.high, now, 0.02);

    const targetVol = muted ? 0 : Math.max(0, Math.min(1, vol / 100));
    masterGain.gain.setTargetAtTime(targetVol, now, 0.02);

    directGain.gain.setTargetAtTime(mode === 'direct' ? 1 : 0, now, 0.03);
    shortwaveGain.gain.setTargetAtTime(mode === 'shortwave' ? 1.15 : 0, now, 0.03);
    hallDryGain.gain.setTargetAtTime(mode === 'hall' ? 0.68 : 0, now, 0.03);
    hallWetGain.gain.setTargetAtTime(mode === 'hall' ? 0.62 : 0, now, 0.03);
    cassetteGain.gain.setTargetAtTime(mode === 'cassette' ? 1.05 : 0, now, 0.03);
  }, []);

  const ensureAudioGraph = useCallback((): AudioGraph | null => {
    if (typeof window === 'undefined' || !audioRef.current) return null;

    if (!graphRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioRef.current);

      // 3-Band Hardware EQ
      const lowFilter = ctx.createBiquadFilter();
      lowFilter.type = 'lowshelf';
      lowFilter.frequency.value = 120;

      const midFilter = ctx.createBiquadFilter();
      midFilter.type = 'peaking';
      midFilter.frequency.value = 1000;
      midFilter.Q.value = 1.0;

      const highFilter = ctx.createBiquadFilter();
      highFilter.type = 'highshelf';
      highFilter.frequency.value = 4500;

      source.connect(lowFilter);
      lowFilter.connect(midFilter);
      midFilter.connect(highFilter);

      // Master Gain + Real-Time AnalyserNode
      const masterGain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;

      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      // Branch 1: DIRECT TAPE
      const directGain = ctx.createGain();
      highFilter.connect(directGain);
      directGain.connect(masterGain);

      // Branch 2: SHORTWAVE QZ (320Hz - 3000Hz bandpass + soft clipping)
      const swHighpass = ctx.createBiquadFilter();
      swHighpass.type = 'highpass';
      swHighpass.frequency.value = 320;
      swHighpass.Q.value = 0.75;

      const swLowpass = ctx.createBiquadFilter();
      swLowpass.type = 'lowpass';
      swLowpass.frequency.value = 3000;
      swLowpass.Q.value = 0.9;

      const swShaper = ctx.createWaveShaper();
      swShaper.curve = makeSoftClipCurve(3.6);
      swShaper.oversample = '2x';

      const shortwaveGain = ctx.createGain();
      highFilter.connect(swHighpass);
      swHighpass.connect(swLowpass);
      swLowpass.connect(swShaper);
      swShaper.connect(shortwaveGain);
      shortwaveGain.connect(masterGain);

      // Branch 3: FLOODED HALL (dry + algorithmic stereo ConvolverNode reverb)
      const hallDryGain = ctx.createGain();
      const hallWetGain = ctx.createGain();
      const convolver = ctx.createConvolver();
      convolver.buffer = buildHallImpulseResponse(ctx, 2.3, 2.5);

      const hallDamp = ctx.createBiquadFilter();
      hallDamp.type = 'lowpass';
      hallDamp.frequency.value = 3800;

      highFilter.connect(hallDryGain);
      hallDryGain.connect(masterGain);

      highFilter.connect(convolver);
      convolver.connect(hallDamp);
      hallDamp.connect(hallWetGain);
      hallWetGain.connect(masterGain);

      // Branch 4: DAMAGED CASSETTE (4200Hz rolloff + subtle LFO pitch/filter wobble)
      const casLowpass = ctx.createBiquadFilter();
      casLowpass.type = 'lowpass';
      casLowpass.frequency.value = 4200;
      casLowpass.Q.value = 1.25;

      const casShaper = ctx.createWaveShaper();
      casShaper.curve = makeSoftClipCurve(1.15);
      casShaper.oversample = '2x';

      const casDelay = ctx.createDelay(0.1);
      casDelay.delayTime.value = 0.016;

      const cassetteGain = ctx.createGain();

      // Wow (slow drift) + Flutter (fast warble) + Filter wobble LFOs
      const wowLfo = ctx.createOscillator();
      wowLfo.type = 'sine';
      wowLfo.frequency.value = 0.42;
      const wowGain = ctx.createGain();
      wowGain.gain.value = 0.0022;
      wowLfo.connect(wowGain);
      wowGain.connect(casDelay.delayTime);

      const flutterLfo = ctx.createOscillator();
      flutterLfo.type = 'sine';
      flutterLfo.frequency.value = 1.65;
      const flutterGain = ctx.createGain();
      flutterGain.gain.value = 0.0007;
      flutterLfo.connect(flutterGain);
      flutterGain.connect(casDelay.delayTime);

      const filterLfo = ctx.createOscillator();
      filterLfo.type = 'sine';
      filterLfo.frequency.value = 0.35;
      const filterLfoGain = ctx.createGain();
      filterLfoGain.gain.value = 580;
      filterLfo.connect(filterLfoGain);
      filterLfoGain.connect(casLowpass.frequency);

      wowLfo.start();
      flutterLfo.start();
      filterLfo.start();

      highFilter.connect(casLowpass);
      casLowpass.connect(casShaper);
      casShaper.connect(casDelay);
      casDelay.connect(cassetteGain);
      cassetteGain.connect(masterGain);

      graphRef.current = {
        ctx,
        source,
        lowFilter,
        midFilter,
        highFilter,
        directGain,
        shortwaveGain,
        hallDryGain,
        hallWetGain,
        cassetteGain,
        masterGain,
        analyser,
        lfoOscs: [wowLfo, flutterLfo, filterLfo],
      };

      const bins = analyser.frequencyBinCount;
      freqBufferRef.current = new Uint8Array(new ArrayBuffer(bins));
      waveBufferRef.current = new Uint8Array(new ArrayBuffer(bins));
      setAnalyserNode(analyser);
    }

    if (graphRef.current.ctx.state === 'suspended') {
      graphRef.current.ctx.resume().catch(() => {});
    }

    syncGraphParameters();
    return graphRef.current;
  }, [syncGraphParameters]);

  // Create persistent <audio> element once on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;
    queueMicrotask(() => {
      if (audioRef.current === audio) setIsReady(true);
    });

    const onPlay = () => {
      stalledRef.current = false;
      setIsPlaying(true);
    };
    const onPause = () => {
      stalledRef.current = false;
      setIsPlaying(false);
    };
    const onWaiting = () => {
      stalledRef.current = true;
    };
    const onPlayingOrCanPlay = () => {
      stalledRef.current = false;
    };
    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMeta = () => {
      if (Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const onDurationChange = () => {
      if (Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const handleEnded = () => {
      stalledRef.current = false;
      setIsPlaying(false);
      onEndedRef.current();
    };
    const handleError = () => {
      // Ignore empty-src clears on unmount/unload
      if (!audio.getAttribute('src')) return;
      stalledRef.current = false;
      setIsPlaying(false);
      onErrorRef.current();
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('stalled', onWaiting);
    audio.addEventListener('playing', onPlayingOrCanPlay);
    audio.addEventListener('canplay', onPlayingOrCanPlay);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.pause();
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('stalled', onWaiting);
      audio.removeEventListener('playing', onPlayingOrCanPlay);
      audio.removeEventListener('canplay', onPlayingOrCanPlay);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.removeAttribute('src');
      audio.load();
      revokeActiveUrl();

      if (graphRef.current) {
        graphRef.current.lfoOscs.forEach((osc) => {
          try {
            osc.stop();
          } catch {}
        });
        graphRef.current.ctx.close().catch(() => {});
        graphRef.current = null;
      }
    };
  }, [revokeActiveUrl]);

  // Sync Web Audio DSP + EQ + Master Gain whenever parameters change
  useEffect(() => {
    syncGraphParameters();
  }, [dspMode, eq, volume, isMuted, syncGraphParameters]);

  // Sync HTMLAudioElement playbackRate cleanly
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = Math.max(0.5, Math.min(2.0, playbackRate));
  }, [playbackRate]);

  const loadTrackSource = useCallback(
    (
      source: { blob?: Blob; streamUrl?: string; remoteUrl?: string } | null,
      autoplay = false
    ) => {
      const audio = audioRef.current;
      if (!audio) return;

      loadSeqRef.current += 1;
      if (settleReadyRef.current) {
        settleReadyRef.current(new Error('Audio source superseded'));
        settleReadyRef.current = null;
      }

      revokeActiveUrl();

      if (!source || (!source.remoteUrl && !source.blob && !source.streamUrl)) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        setCurrentTime(0);
        setDuration(0);
        setIsPlaying(false);
        return;
      }

      // Enforce anonymous CORS BEFORE assigning every src (blob:, same-origin, and remote Supabase URLs)
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';

      if (source.remoteUrl) {
        // Remote URL is never stored in objectUrlRef and must never be revoked via revokeObjectURL
        audio.src = source.remoteUrl;
      } else if (source.blob) {
        const url = URL.createObjectURL(source.blob);
        objectUrlRef.current = url;
        audio.src = url;
      } else if (source.streamUrl) {
        audio.src = source.streamUrl;
      }

      audio.playbackRate = Math.max(0.5, Math.min(2.0, latestParamsRef.current.playbackRate));
      setCurrentTime(0);

      if (autoplay) {
        ensureAudioGraph();
        audio.play().catch(() => {
          // Autoplay may be blocked until first user gesture
          setIsPlaying(false);
        });
      }
    },
    [ensureAudioGraph, revokeActiveUrl]
  );

  const whenReady = useCallback((): Promise<void> => {
    const audio = audioRef.current;
    if (!audio || !audio.getAttribute('src')) {
      return Promise.reject(new Error('No active audio source'));
    }

    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      return Promise.resolve();
    }

    if (settleReadyRef.current) {
      settleReadyRef.current(new Error('Superseded by newer readiness wait'));
      settleReadyRef.current = null;
    }

    const seq = loadSeqRef.current;
    return new Promise<void>((resolve, reject) => {
      let finished = false;
      const cleanup = () => {
        audio.removeEventListener('canplay', onCanPlay);
        audio.removeEventListener('error', onErr);
        clearTimeout(timer);
        if (settleReadyRef.current === settle) {
          settleReadyRef.current = null;
        }
      };

      const settle = (err?: Error) => {
        if (finished) return;
        finished = true;
        cleanup();
        if (err) reject(err);
        else resolve();
      };

      const onCanPlay = () => {
        if (seq !== loadSeqRef.current) {
          settle(new Error('Source changed during load'));
          return;
        }
        settle();
      };

      const onErr = () => {
        settle(new Error('Audio element error while buffering'));
      };

      const timer = setTimeout(() => {
        settle(new Error('Audio load timeout (10s)'));
      }, 10_000);

      settleReadyRef.current = settle;
      audio.addEventListener('canplay', onCanPlay);
      audio.addEventListener('error', onErr);
    });
  }, []);

  const playAsync = useCallback(async (): Promise<boolean> => {
    const audio = audioRef.current;
    if (!audio || !audio.src) return false;
    ensureAudioGraph();
    try {
      await audio.play();
      return true;
    } catch {
      setIsPlaying(false);
      return false;
    }
  }, [ensureAudioGraph]);

  const play = useCallback(() => {
    void playAsync();
  }, [playAsync]);

  const unlockAudio = useCallback(() => {
    ensureAudioGraph();
  }, [ensureAudioGraph]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxDur = Number.isFinite(audio.duration) ? audio.duration : seconds;
    const clamped = Math.max(0, Math.min(maxDur, seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const getCurrentTime = useCallback((): number => {
    return audioRef.current?.currentTime || 0;
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = Math.max(0.5, Math.min(2.0, rate));
  }, []);

  const isBuffering = useCallback((): boolean => {
    const audio = audioRef.current;
    if (!audio) return true;
    if (!audio.getAttribute('src')) return false;
    return (
      stalledRef.current ||
      settleReadyRef.current !== null ||
      audio.seeking ||
      audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
    );
  }, []);

  const getFrequencyData = useCallback(
    (target?: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null => {
      const analyser = graphRef.current?.analyser;
      if (!analyser) return null;
      const buf = target || freqBufferRef.current;
      if (!buf) return null;
      analyser.getByteFrequencyData(buf);
      return buf;
    },
    []
  );

  const getWaveformData = useCallback(
    (target?: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null => {
      const analyser = graphRef.current?.analyser;
      if (!analyser) return null;
      const buf = target || waveBufferRef.current;
      if (!buf) return null;
      analyser.getByteTimeDomainData(buf);
      return buf;
    },
    []
  );

  const getAudioEnergy = useCallback((): AudioEnergy => {
    const buf = getFrequencyData();
    if (!buf || buf.length === 0) {
      return { bass: 0, mid: 0, treble: 0, overall: 0 };
    }
    const len = buf.length;
    const bassEnd = Math.max(1, Math.floor(len * 0.14));
    const midEnd = Math.max(bassEnd + 1, Math.floor(len * 0.5));

    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;

    for (let i = 0; i < len; i++) {
      const v = buf[i] / 255;
      if (i < bassEnd) bassSum += v;
      else if (i < midEnd) midSum += v;
      else trebleSum += v;
    }

    const bass = bassSum / bassEnd;
    const mid = midSum / Math.max(1, midEnd - bassEnd);
    const treble = trebleSum / Math.max(1, len - midEnd);
    const overall = (bass * 0.45 + mid * 0.35 + treble * 0.2);

    return { bass, mid, treble, overall };
  }, [getFrequencyData]);

  return {
    isReady,
    isPlaying,
    currentTime,
    duration,
    analyserNode,
    loadTrackSource,
    whenReady,
    play,
    playAsync,
    unlockAudio,
    pause,
    seek: seekTo,
    seekTo,
    getCurrentTime,
    setPlaybackRate,
    isBuffering,
    getFrequencyData,
    getWaveformData,
    getAudioEnergy,
  };
}
