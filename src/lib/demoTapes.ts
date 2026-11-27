import { formatDuration, type Track } from '@/data/tracks';

const SAMPLE_RATE = 22050;

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const length = left.length;
  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const l = Math.max(-0.98, Math.min(0.98, left[i]));
    const r = Math.max(-0.98, Math.min(0.98, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function harmonicFreq(targetHz: number, durationSec: number): number {
  const cycles = Math.max(1, Math.round(targetHz * durationSec));
  return cycles / durationSec;
}

function makeSeamlessLoop(left: Float32Array, right: Float32Array, fadeSamples: number) {
  const len = left.length;
  const fade = Math.min(fadeSamples, Math.floor(len / 8));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const headIdx = i;
    const tailIdx = len - fade + i;
    const avgL = left[headIdx] * t + left[tailIdx] * (1 - t);
    const avgR = right[headIdx] * t + right[tailIdx] * (1 - t);
    left[headIdx] = avgL;
    right[headIdx] = avgR;
    left[tailIdx] = left[tailIdx] * (1 - t) + left[headIdx] * t;
    right[tailIdx] = right[tailIdx] * (1 - t) + right[headIdx] * t;
  }
}

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function buildRainyStaticLoop(): Blob {
  const dur = 12;
  const len = dur * SAMPLE_RATE;
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rng = createRng(200401);

  const freqs = [
    harmonicFreq(73.42, dur),
    harmonicFreq(110.0, dur),
    harmonicFreq(174.61, dur),
    harmonicFreq(220.0, dur),
    harmonicFreq(329.63, dur),
  ];
  const mod1 = harmonicFreq(0.25, dur);
  const mod2 = harmonicFreq(0.5, dur);

  let lpL = 0;
  let lpR = 0;
  let hpL = 0;
  let hpR = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const swell = 0.72 + 0.28 * Math.sin(2 * Math.PI * mod1 * t);
    const shimmer = 0.5 + 0.5 * Math.sin(2 * Math.PI * mod2 * t + 1.1);

    let padL = 0;
    let padR = 0;
    padL += Math.sin(2 * Math.PI * freqs[0] * t) * 0.24;
    padR += Math.sin(2 * Math.PI * freqs[0] * t + 0.15) * 0.24;
    padL += Math.sin(2 * Math.PI * freqs[1] * t + 0.4) * 0.17;
    padR += Math.sin(2 * Math.PI * freqs[1] * t + 0.7) * 0.17;
    padL += Math.sin(2 * Math.PI * freqs[2] * t) * 0.13 * swell;
    padR += Math.sin(2 * Math.PI * freqs[2] * t + 0.9) * 0.13 * swell;
    padL += Math.sin(2 * Math.PI * freqs[3] * t + 0.3) * 0.08 * shimmer;
    padR += Math.sin(2 * Math.PI * freqs[4] * t + 1.4) * 0.07 * shimmer;

    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;
    lpL = lpL * 0.86 + nL * 0.14;
    lpR = lpR * 0.86 + nR * 0.14;
    hpL = hpL * 0.96 + lpL * 0.04;
    hpR = hpR * 0.96 + lpR * 0.04;
    const rainL = (lpL - hpL) * 0.24;
    const rainR = (lpR - hpR) * 0.24;

    left[i] = (padL + rainL) * 0.72;
    right[i] = (padR + rainR) * 0.72;
  }

  makeSeamlessLoop(left, right, Math.floor(SAMPLE_RATE * 0.35));
  return encodeStereoWav(left, right, SAMPLE_RATE);
}

function buildAuditoriumDrone(): Blob {
  const dur = 14;
  const len = dur * SAMPLE_RATE;
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rng = createRng(200402);

  const f1 = harmonicFreq(69.3, dur);
  const f2 = harmonicFreq(103.83, dur);
  const f3 = harmonicFreq(164.81, dur);
  const f4 = harmonicFreq(246.94, dur);
  const bowMod = harmonicFreq(1 / 7, dur);
  const drift = harmonicFreq(3 / 14, dur);

  let brown = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const bowEnv = 0.55 + 0.45 * Math.sin(2 * Math.PI * bowMod * t - Math.PI / 2);
    const overtoneEnv = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * drift * t), 2);

    const w1L =
      Math.sin(2 * Math.PI * f1 * t) * 0.3 +
      Math.sin(4 * Math.PI * f1 * t + 0.2) * 0.11;
    const w1R =
      Math.sin(2 * Math.PI * f1 * t + 0.3) * 0.3 +
      Math.sin(4 * Math.PI * f1 * t + 0.5) * 0.11;

    const w2L = Math.sin(2 * Math.PI * f2 * t + 0.1 * Math.sin(2 * Math.PI * drift * t)) * 0.18 * bowEnv;
    const w2R = Math.sin(2 * Math.PI * f2 * t + 0.8 + 0.1 * Math.sin(2 * Math.PI * drift * t)) * 0.18 * bowEnv;

    const w3L = Math.sin(2 * Math.PI * f3 * t) * 0.11 * overtoneEnv;
    const w3R = Math.sin(2 * Math.PI * f4 * t + 0.6) * 0.08 * overtoneEnv;

    brown = (brown + 0.025 * (rng() * 2 - 1)) / 1.025;
    const air = brown * 0.22;

    left[i] = (w1L + w2L + w3L + air) * 0.72;
    right[i] = (w1R + w2R + w3R + air) * 0.72;
  }

  makeSeamlessLoop(left, right, Math.floor(SAMPLE_RATE * 0.4));
  return encodeStereoWav(left, right, SAMPLE_RATE);
}

function buildCarrierPulse(): Blob {
  const dur = 12;
  const len = dur * SAMPLE_RATE;
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rng = createRng(200403);

  const subHz = harmonicFreq(55.0, dur);
  const fifthHz = harmonicFreq(164.81, dur);
  const pingHz = harmonicFreq(659.25, dur);

  let hissLP = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const beatPhase = t % 1.0;
    const thumpEnv = Math.exp(-beatPhase * 5.2);
    const subPulse = Math.sin(2 * Math.PI * subHz * t) * (0.14 + 0.28 * thumpEnv);

    const pingPhase = t % 3.0;
    const pingEnv = Math.exp(-pingPhase * 2.6) * 0.11;
    const ping = Math.sin(2 * Math.PI * pingHz * t) * pingEnv;

    const bed = Math.sin(2 * Math.PI * fifthHz * t + 0.25 * Math.sin(2 * Math.PI * 0.5 * t)) * 0.11;

    const noise = rng() * 2 - 1;
    hissLP = hissLP * 0.82 + noise * 0.18;
    const oxide = hissLP * 0.07;

    const pingPan = Math.sin((t / dur) * Math.PI * 2) * 0.35;
    left[i] = (subPulse + bed + oxide + ping * (1 - pingPan)) * 0.78;
    right[i] = (subPulse + bed + oxide + ping * (1 + pingPan)) * 0.78;
  }

  makeSeamlessLoop(left, right, Math.floor(SAMPLE_RATE * 0.25));
  return encodeStereoWav(left, right, SAMPLE_RATE);
}

function buildOvergrownReel(): Blob {
  const dur = 22;
  const len = dur * SAMPLE_RATE;
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rng = createRng(200400);

  // Deep eerie sub-harmonic + tritone + distant metallic resonance
  const fSub = harmonicFreq(46.25, dur); // F#1
  const fDetune = harmonicFreq(47.1, dur);
  const fTritone = harmonicFreq(130.81, dur); // C3 eerie interval
  const fMetal1 = harmonicFreq(415.3, dur);
  const fMetal2 = harmonicFreq(622.25, dur);
  const slowSwell = harmonicFreq(1 / 11, dur);

  let brown = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const breath = 0.5 + 0.5 * Math.sin(2 * Math.PI * slowSwell * t);

    // Sub-harmonic beating rumble
    const subL = Math.sin(2 * Math.PI * fSub * t) * 0.28 + Math.sin(2 * Math.PI * fDetune * t) * 0.14;
    const subR = Math.sin(2 * Math.PI * fSub * t + 0.35) * 0.28 + Math.sin(2 * Math.PI * fDetune * t + 0.8) * 0.14;

    // Haunting tritone shimmer
    const triL = Math.sin(2 * Math.PI * fTritone * t + 0.18 * Math.sin(t * 0.9)) * 0.11 * breath;
    const triR = Math.sin(2 * Math.PI * fTritone * t + 1.1 + 0.18 * Math.sin(t * 0.9)) * 0.11 * breath;

    // Distant metallic resonance strikes every 5.5s
    const strikePhase = t % 5.5;
    const strikeEnv = Math.exp(-strikePhase * 1.45) * 0.12;
    const metal =
      (Math.sin(2 * Math.PI * fMetal1 * t) * 0.65 +
        Math.sin(2 * Math.PI * fMetal2 * t * 1.003) * 0.35) *
      strikeEnv;

    brown = (brown + 0.02 * (rng() * 2 - 1)) / 1.02;
    const floor = brown * 0.2;

    const pan = Math.sin(2 * Math.PI * (t / dur)) * 0.4;
    left[i] = (subL + triL + floor + metal * (1 - pan)) * 0.74;
    right[i] = (subR + triR + floor + metal * (1 + pan)) * 0.74;
  }

  makeSeamlessLoop(left, right, Math.floor(SAMPLE_RATE * 0.5));
  return encodeStereoWav(left, right, SAMPLE_RATE);
}

let cachedDemoTapes: Track[] | null = null;
let cachedOvergrownTape: Track | null = null;

export function getDemoTapes(): Track[] {
  if (cachedDemoTapes) return cachedDemoTapes;

  const tape1 = buildRainyStaticLoop();
  const tape2 = buildAuditoriumDrone();
  const tape3 = buildCarrierPulse();

  cachedDemoTapes = [
    {
      id: 'qz-demo-01',
      title: 'QZ-07 Rainy Static Loop',
      artist: 'SYNTH REEL // CH-01',
      album: 'MOSS SYNTH REELS',
      durationSec: 12,
      duration: formatDuration(12),
      mimeType: 'audio/wav',
      fileSize: tape1.size,
      addedAt: 1,
      isBuiltIn: true,
      sourceKind: 'synth',
      formatBadge: 'SYNTH',
      blob: tape1,
    },
    {
      id: 'qz-demo-02',
      title: 'Auditorium Drone // 2004',
      artist: 'SYNTH REEL // TAPE 02',
      album: 'MOSS SYNTH REELS',
      durationSec: 14,
      duration: formatDuration(14),
      mimeType: 'audio/wav',
      fileSize: tape2.size,
      addedAt: 2,
      isBuiltIn: true,
      sourceKind: 'synth',
      formatBadge: 'SYNTH',
      blob: tape2,
    },
    {
      id: 'qz-demo-03',
      title: 'Sub-Level Carrier Pulse',
      artist: 'SYNTH REEL // TAPE 03',
      album: 'MOSS SYNTH REELS',
      durationSec: 12,
      duration: formatDuration(12),
      mimeType: 'audio/wav',
      fileSize: tape3.size,
      addedAt: 3,
      isBuiltIn: true,
      sourceKind: 'synth',
      formatBadge: 'SYNTH',
      blob: tape3,
    },
  ];

  return cachedDemoTapes;
}

export function getOvergrownTape(): Track {
  if (cachedOvergrownTape) return cachedOvergrownTape;

  const blob = buildOvergrownReel();
  cachedOvergrownTape = {
    id: 'qz-overgrown-00',
    title: 'SIGNAL 00 // OVERGROWN REEL',
    artist: 'IT GROWS // SUB-LEVEL 00',
    album: 'OVERGROWN ARCHIVE',
    durationSec: 22,
    duration: formatDuration(22),
    mimeType: 'audio/wav',
    fileSize: blob.size,
    addedAt: 4,
    isBuiltIn: true,
    sourceKind: 'synth',
    formatBadge: 'QZ',
    blob,
  };

  return cachedOvergrownTape;
}
