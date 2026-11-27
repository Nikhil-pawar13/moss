'use client';

import { useEffect, useRef } from 'react';
import { useEnvironment } from '@/context/EnvironmentContext';
import { usePlayer } from '@/context/PlayerContext';
import { useRoom } from '@/context/RoomContext';
import { BG_ZOOM } from '@/components/RainGlassCanvas';
import { pushRipple } from '@/lib/rippleBus';
import type { ThreatLevel } from '@/hooks/useThreatEngine';

interface InteractiveBackdropProps {
  wallpaperRef: React.RefObject<HTMLDivElement | null>;
  threatLevel: ThreatLevel;
  signalIntegrity: number;
  signalShield: boolean;
}

interface HorizonPulse {
  rx: number;
  ry: number;
  alpha: number;
}

interface RainLayerSpec {
  baseAtMidRain: number;
  minLen: number;
  maxLen: number;
  width: number;
  alpha: number;
  speed: number;
  parallax: number;
  maxCount: number;
  landMinY: number;
  landMaxY: number;
  spawnProb: number;
  rippleMaxRx: number;
  rippleStrength: number;
}

const BACKDROP_TUNING = {
  // Landing bands calibrated against public/bg/wallpaper-wide.webp & wallpaper_tall.webp wet floor surfaces
  rainLayers: [
    {
      baseAtMidRain: 90,
      minLen: 10,
      maxLen: 18,
      width: 0.6,
      alpha: 0.12,
      speed: 900,
      parallax: 2,
      maxCount: 280,
      landMinY: 0.64,
      landMaxY: 0.74,
      spawnProb: 0.15,
      rippleMaxRx: 8,
      rippleStrength: 0.35,
    },
    {
      baseAtMidRain: 45,
      minLen: 20,
      maxLen: 34,
      width: 0.9,
      alpha: 0.2,
      speed: 1400,
      parallax: 4,
      maxCount: 140,
      landMinY: 0.71,
      landMaxY: 0.86,
      spawnProb: 0.2,
      rippleMaxRx: 16,
      rippleStrength: 0.65,
    },
    {
      baseAtMidRain: 14,
      minLen: 40,
      maxLen: 70,
      width: 1.4,
      alpha: 0.28,
      speed: 2000,
      parallax: 7,
      maxCount: 50,
      landMinY: 0.83,
      landMaxY: 0.98,
      spawnProb: 0.5,
      rippleMaxRx: 30,
      rippleStrength: 1.0,
    },
  ] as readonly RainLayerSpec[],
  maxRipples: 48,
  rippleLifetimeSec: 0.7,
  rippleSecondDelaySec: 0.08,
  rippleAspectRatio: 0.35,
  ripplePeakAlpha: 0.28,
  enableNearSplash: false,
  nearSplashLifetimeSec: 0.25,
  nearSplashGravityPx: 340,
} as const;

const RIPPLE_ALPHA_BUCKETS = [
  { maxAlpha: 0.095, drawAlpha: 0.065, widthScale: 0.82 },
  { maxAlpha: 0.19, drawAlpha: 0.145, widthScale: 0.98 },
  { maxAlpha: 0.31, drawAlpha: 0.245, widthScale: 1.12 },
] as const;

const MAX_NEAR_SPLASH_PARTICLES = 48;

interface PollenLayerSpec {
  minSize: number;
  maxSize: number;
  alpha: number;
  driftScale: number;
  parallax: number;
}

const POLLEN_LAYER_SPECS: readonly PollenLayerSpec[] = [
  { minSize: 1.0, maxSize: 1.5, alpha: 0.25, driftScale: 0.45, parallax: 3 },
  { minSize: 1.5, maxSize: 2.5, alpha: 0.45, driftScale: 0.75, parallax: 7 },
  { minSize: 2.5, maxSize: 3.5, alpha: 0.8, driftScale: 1.15, parallax: 12 },
];

const MAX_POLLEN_COUNT = 260;
const POLLEN_SPRITE_SIZE = 32;

function createPollenSpriteSheet(): HTMLCanvasElement | null {
  const sheet = document.createElement('canvas');
  sheet.width = POLLEN_SPRITE_SIZE * 2;
  sheet.height = POLLEN_SPRITE_SIZE;
  const sCtx = sheet.getContext('2d');
  if (!sCtx) return null;

  const half = POLLEN_SPRITE_SIZE * 0.5;
  const grad = sCtx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 250, 240, 1)');
  grad.addColorStop(0.28, 'rgba(255, 250, 240, 0.86)');
  grad.addColorStop(0.62, 'rgba(255, 250, 240, 0.26)');
  grad.addColorStop(1, 'rgba(255, 250, 240, 0)');

  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, POLLEN_SPRITE_SIZE, POLLEN_SPRITE_SIZE);

  // Create warm-amber (255, 220, 150) copy in the right half from the single gradient sprite
  sCtx.drawImage(sheet, 0, 0, POLLEN_SPRITE_SIZE, POLLEN_SPRITE_SIZE, POLLEN_SPRITE_SIZE, 0, POLLEN_SPRITE_SIZE, POLLEN_SPRITE_SIZE);
  sCtx.globalCompositeOperation = 'source-in';
  sCtx.fillStyle = 'rgb(255, 220, 150)';
  sCtx.fillRect(POLLEN_SPRITE_SIZE, 0, POLLEN_SPRITE_SIZE, POLLEN_SPRITE_SIZE);
  sCtx.globalCompositeOperation = 'source-over';

  return sheet;
}

const REMOTE_BEAM_SPRITE_SIZE = 256;

function createRemoteBeamSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const sprite = document.createElement('canvas');
  sprite.width = REMOTE_BEAM_SPRITE_SIZE;
  sprite.height = REMOTE_BEAM_SPRITE_SIZE;
  const bCtx = sprite.getContext('2d');
  if (!bCtx) return null;

  const half = REMOTE_BEAM_SPRITE_SIZE * 0.5;
  const grad = bCtx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(246, 206, 138, 0.92)');
  grad.addColorStop(0.28, 'rgba(222, 184, 118, 0.56)');
  grad.addColorStop(0.62, 'rgba(180, 212, 156, 0.20)');
  grad.addColorStop(1, 'rgba(180, 212, 156, 0)');
  bCtx.fillStyle = grad;
  bCtx.fillRect(0, 0, REMOTE_BEAM_SPRITE_SIZE, REMOTE_BEAM_SPRITE_SIZE);

  return sprite;
}

export default function InteractiveBackdrop({
  wallpaperRef,
  threatLevel,
  signalIntegrity,
  signalShield,
}: InteractiveBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { ambientLevelsRef, flashlightOn, emergencyLampOn, cinemaMode } = useEnvironment();
  const { isPlaying, getAudioEnergy, getWaveformData } = usePlayer();
  const { remotePeersRef } = useRoom();

  const liveRef = useRef({
    flashlightOn,
    emergencyLampOn,
    cinemaMode,
    threatLevel,
    signalIntegrity,
    signalShield,
    isPlaying,
    getAudioEnergy,
    getWaveformData,
    remotePeersRef,
  });

  useEffect(() => {
    liveRef.current = {
      flashlightOn,
      emergencyLampOn,
      cinemaMode,
      threatLevel,
      signalIntegrity,
      signalShield,
      isPlaying,
      getAudioEnergy,
      getWaveformData,
      remotePeersRef,
    };
  }, [
    flashlightOn,
    emergencyLampOn,
    cinemaMode,
    threatLevel,
    signalIntegrity,
    signalShield,
    isPlaying,
    getAudioEnergy,
    getWaveformData,
    remotePeersRef,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Legacy 2D fallback (sunset wash + universal light veil) stays active only until WebGL2 reports ready.
    let legacyFallback = document.documentElement.dataset.mossGl !== 'ready';

    const onMossGl = (e: Event) => {
      const detail = (e as CustomEvent<{ ready?: boolean }>).detail;
      legacyFallback = !Boolean(detail?.ready);
    };
    window.addEventListener('moss:gl', onMossGl);

    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;
    let running = !document.hidden;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const mouse = {
      targetX: width * 0.5,
      targetY: height * 0.45,
      lerpX: width * 0.5,
      lerpY: height * 0.45,
      prevX: width * 0.5,
      prevY: height * 0.45,
      vx: 0,
      vy: 0,
      speed: 0,
    };

    const onPointerMove = (e: PointerEvent) => {
      mouse.targetX = e.clientX;
      mouse.targetY = e.clientY;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', resize);

    // 3-layer outside falling rain (pooled Float32Arrays, zero per-frame allocations)
    const rainLayers = BACKDROP_TUNING.rainLayers.map((spec) => {
      const x = new Float32Array(spec.maxCount);
      const y = new Float32Array(spec.maxCount);
      const len = new Float32Array(spec.maxCount);
      const speed = new Float32Array(spec.maxCount);
      const phase = new Float32Array(spec.maxCount);
      const landFrac = new Float32Array(spec.maxCount);
      const landed = new Uint8Array(spec.maxCount);
      for (let i = 0; i < spec.maxCount; i++) {
        const lf = spec.landMinY + Math.random() * (spec.landMaxY - spec.landMinY);
        landFrac[i] = lf;
        x[i] = Math.random() * (width + 160) - 80;
        y[i] = Math.random() * Math.max(40, lf * height);
        len[i] = spec.minLen + Math.random() * (spec.maxLen - spec.minLen);
        speed[i] = spec.speed * (0.9 + Math.random() * 0.2);
        phase[i] = Math.random() * Math.PI * 2;
        landed[i] = 0;
      }
      return { spec, x, y, len, speed, phase, landFrac, landed };
    });

    // Pooled hit-linked water ripples (max 48, zero per-frame allocations)
    const maxRipples = BACKDROP_TUNING.maxRipples;
    const rippleX = new Float32Array(maxRipples);
    const rippleY = new Float32Array(maxRipples);
    const rippleAge = new Float32Array(maxRipples);
    const rippleDur = new Float32Array(maxRipples);
    const rippleMaxRx = new Float32Array(maxRipples);
    const rippleInitAlpha = new Float32Array(maxRipples);
    const rippleActive = new Uint8Array(maxRipples);

    // Optional near-layer impact splash droplets (disabled by default in BACKDROP_TUNING)
    const splashX = new Float32Array(MAX_NEAR_SPLASH_PARTICLES);
    const splashY = new Float32Array(MAX_NEAR_SPLASH_PARTICLES);
    const splashVx = new Float32Array(MAX_NEAR_SPLASH_PARTICLES);
    const splashVy = new Float32Array(MAX_NEAR_SPLASH_PARTICLES);
    const splashAge = new Float32Array(MAX_NEAR_SPLASH_PARTICLES);
    const splashActive = new Uint8Array(MAX_NEAR_SPLASH_PARTICLES);

    // Pre-rendered single soft radial-gradient sprite sheet for pollen (zero per-particle gradients)
    const pollenSprite = createPollenSpriteSheet();
    // Pre-rendered soft additive radial glow for remote squad flashlight beams
    const remoteBeamSprite = createRemoteBeamSprite();
    const smoothedBeams = new Map<
      string,
      { x: number; y: number; alpha: number; callsign: string }
    >();
    const MAX_REMOTE_BEAMS = 6;
    const beamX = new Float32Array(MAX_REMOTE_BEAMS);
    const beamY = new Float32Array(MAX_REMOTE_BEAMS);
    const beamAlpha = new Float32Array(MAX_REMOTE_BEAMS);

    // 3-layer foreground white pollen pool (typed arrays, zero per-frame allocations)
    const pollenX = new Float32Array(MAX_POLLEN_COUNT);
    const pollenY = new Float32Array(MAX_POLLEN_COUNT);
    const pollenVx = new Float32Array(MAX_POLLEN_COUNT);
    const pollenVy = new Float32Array(MAX_POLLEN_COUNT);
    const pollenSize = new Float32Array(MAX_POLLEN_COUNT);
    const pollenAlpha = new Float32Array(MAX_POLLEN_COUNT);
    const pollenPhase = new Float32Array(MAX_POLLEN_COUNT);
    const pollenWanderFreq = new Float32Array(MAX_POLLEN_COUNT);
    const pollenLayer = new Uint8Array(MAX_POLLEN_COUNT);

    for (let i = 0; i < MAX_POLLEN_COUNT; i++) {
      const bucket = i % 10;
      const layerIdx = bucket < 5 ? 0 : bucket < 8 ? 1 : 2;
      const layerSpec = POLLEN_LAYER_SPECS[layerIdx];
      pollenLayer[i] = layerIdx;
      pollenX[i] = Math.random() * width;
      pollenY[i] = Math.random() * height;
      pollenVx[i] = 0;
      pollenVy[i] = 0;
      pollenSize[i] = layerSpec.minSize + Math.random() * (layerSpec.maxSize - layerSpec.minSize);
      pollenAlpha[i] = layerSpec.alpha;
      pollenPhase[i] = Math.random() * Math.PI * 2;
      pollenWanderFreq[i] = 0.55 + Math.random() * 0.75;
    }

    const pulses: HorizonPulse[] = [];
    let lastBassPulseAt = 0;

    let horizonAlpha = liveRef.current.isPlaying ? 1 : 0;
    let flashFlicker = 1;
    let nextFlickerCheck = 0;
    let flickerEndAt = 0;
    let lastTs = 0;
    let timeAcc = 0;

    const drawFrame = (now: number) => {
      if (!running) return;
      const rawDt = lastTs > 0 ? (now - lastTs) / 1000 : 0.016;
      lastTs = now;
      const dt = Math.min(0.1, Math.max(0.0001, rawDt));
      timeAcc += dt;

      const reducedMotion = reducedMotionQuery.matches;

      const {
        flashlightOn: flashOn,
        emergencyLampOn: lampOn,
        cinemaMode: isCinema,
        threatLevel: threat,
        signalIntegrity: integrity,
        signalShield: shield,
        isPlaying: playing,
        getAudioEnergy: getEnergy,
        getWaveformData: getWave,
      } = liveRef.current;

      const ambient = ambientLevelsRef.current;
      const rainLvl = ambient.isMuted ? 0 : ambient.levels.rain;
      const windLvl = ambient.isMuted ? 0 : ambient.levels.wind;

      // Read audio energy once per frame
      const energy = getEnergy();
      const waveData = getWave();

      const lerpEase = reducedMotion ? 1 : 0.16;
      mouse.prevX = mouse.lerpX;
      mouse.prevY = mouse.lerpY;
      mouse.lerpX += (mouse.targetX - mouse.lerpX) * lerpEase;
      mouse.lerpY += (mouse.targetY - mouse.lerpY) * lerpEase;
      mouse.vx = mouse.lerpX - mouse.prevX;
      mouse.vy = mouse.lerpY - mouse.prevY;
      mouse.speed = Math.hypot(mouse.vx, mouse.vy);

      ctx.clearRect(0, 0, width, height);

      const sunX = width * 0.24;
      const sunY = height * 0.22;
      const sunRadius = Math.max(width, height) * 0.68;

      // ================================================================
      // LEGACY 2D FALLBACK: Wallpaper parallax & sunset wash
      // (Active only when WebGL2 RainGlassCanvas is not ready)
      // ================================================================
      if (legacyFallback) {
        if (wallpaperRef.current) {
          if (reducedMotion) {
            wallpaperRef.current.style.transform = `scale(${BG_ZOOM})`;
          } else {
            const px = Math.max(-10, Math.min(10, ((mouse.lerpX / Math.max(1, width)) - 0.5) * -20));
            const py = Math.max(-10, Math.min(10, ((mouse.lerpY / Math.max(1, height)) - 0.5) * -20));
            wallpaperRef.current.style.transform = `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0) scale(${BG_ZOOM})`;
          }
        }

        const bassBreath = 1 + energy.bass * 0.28 + Math.sin(timeAcc * 0.35) * 0.05;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const sunGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunRadius);
        sunGrad.addColorStop(0, `rgba(245, 158, 82, ${Math.min(0.22, 0.14 * bassBreath).toFixed(4)})`);
        sunGrad.addColorStop(0.42, `rgba(194, 88, 42, ${(0.05 * bassBreath).toFixed(4)})`);
        sunGrad.addColorStop(0.82, 'rgba(194, 88, 42, 0.01)');
        sunGrad.addColorStop(1, 'rgba(194, 88, 42, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // ================================================================
      // FOREGROUND 0: 3-Layer Outside Falling Rain + Hit-Linked Floor Landings
      // ================================================================
      const scaleY = height / 1080;
      const rainScale = 0.3 + 0.7 * rainLvl;
      const screenArea = width * height;
      const areaFactor =
        width < 768
          ? 0.5 * Math.max(0.65, Math.min(1.0, screenArea / (390 * 844)))
          : Math.max(0.5, Math.min(1.8, screenArea / (1920 * 1080)));
      const rainCountMult = reducedMotion ? 0.3 : 1.0;
      const rainSpeedMult = reducedMotion ? 0.5 : 1.0;

      const slantRad = ((4 + windLvl * 12) * Math.PI) / 180;
      const sinA = Math.sin(slantRad);
      const cosA = Math.cos(slantRad);
      const windReach = (height * sinA) / Math.max(0.5, cosA);

      const normMouseX = (mouse.lerpX / Math.max(1, width) - 0.5) * 2;
      const normMouseY = (mouse.lerpY / Math.max(1, height) - 0.5) * 2;

      const spawnImpactRipple = (
        rxPos: number,
        ryPos: number,
        maxRadius1080: number,
        layerAlphaScale: number,
        strength: number
      ) => {
        if (rxPos < -32 || rxPos > width + 32) return;
        for (let slot = 0; slot < maxRipples; slot++) {
          if (rippleActive[slot] === 0) {
            rippleX[slot] = rxPos;
            rippleY[slot] = ryPos;
            rippleAge[slot] = 0;
            rippleDur[slot] = BACKDROP_TUNING.rippleLifetimeSec * (0.9 + Math.random() * 0.2);
            rippleMaxRx[slot] = maxRadius1080 * (0.85 + Math.random() * 0.3) * scaleY;
            rippleInitAlpha[slot] = Math.min(
              0.3,
              BACKDROP_TUNING.ripplePeakAlpha * layerAlphaScale
            );
            rippleActive[slot] = 1;
            pushRipple(
              rxPos / Math.max(1, width),
              1 - ryPos / Math.max(1, height),
              performance.now() / 1000,
              strength
            );
            return;
          }
        }
      };

      const spawnNearSplash = (sxPos: number, syPos: number) => {
        if (!BACKDROP_TUNING.enableNearSplash) return;
        const count = 2 + (Math.random() > 0.5 ? 1 : 0);
        let spawned = 0;
        for (let slot = 0; slot < MAX_NEAR_SPLASH_PARTICLES && spawned < count; slot++) {
          if (splashActive[slot] === 0) {
            splashX[slot] = sxPos + (Math.random() - 0.5) * 4 * scaleY;
            splashY[slot] = syPos;
            splashVx[slot] = (Math.random() - 0.5) * 44 * scaleY;
            splashVy[slot] = -(58 + Math.random() * 32) * scaleY;
            splashAge[slot] = 0;
            splashActive[slot] = 1;
            spawned++;
          }
        }
      };

      ctx.lineCap = 'round';
      for (let l = 0; l < rainLayers.length; l++) {
        const layer = rainLayers[l];
        const { spec, x, y, len, speed, phase, landFrac, landed } = layer;
        const activeCount = Math.min(
          spec.maxCount,
          Math.max(1, Math.round(spec.baseAtMidRain * (rainScale / 0.65) * areaFactor * rainCountMult))
        );

        const parX = reducedMotion ? 0 : -normMouseX * spec.parallax * scaleY;
        const parY = reducedMotion ? 0 : -normMouseY * spec.parallax * scaleY;
        const layerAlphaScale = 0.68 + 0.32 * (l / 2);

        ctx.strokeStyle = `rgba(200, 215, 225, ${spec.alpha})`;
        ctx.lineWidth = Math.max(0.5, spec.width * scaleY);
        ctx.beginPath();

        for (let i = 0; i < activeCount; i++) {
          const streakLen = len[i] * scaleY;
          const dyFull = streakLen * cosA;
          const dxFull = streakLen * sinA;
          const speedPx = speed[i] * scaleY * rainSpeedMult;

          x[i] += speedPx * sinA * dt;
          y[i] += speedPx * cosA * dt;

          const surfaceY = Math.min(height - 2, landFrac[i] * height);
          const headY = y[i] + parY;
          const headX = x[i] + parX;
          const tailY = headY - dyFull;
          const tailX = headX - dxFull;

          // Trigger landing ripple cleanly once when the head hits surfaceY
          if (landed[i] === 0 && headY >= surfaceY) {
            landed[i] = 1;
            if (!reducedMotion && headX >= -20 && headX <= width + 20) {
              if (Math.random() < spec.spawnProb) {
                const tHit = (surfaceY - tailY) / Math.max(0.001, dyFull);
                const hitX = tailX + dxFull * Math.max(0, Math.min(1, tHit));
                spawnImpactRipple(
                  hitX,
                  surfaceY,
                  spec.rippleMaxRx,
                  layerAlphaScale,
                  spec.rippleStrength
                );
                if (l === 2) {
                  spawnNearSplash(hitX, surfaceY);
                }
              }
            }
          }

          // When the tail finishes sinking past surfaceY, respawn above the top edge with a fresh landY
          if (tailY >= surfaceY || tailX > width + 100) {
            landFrac[i] = spec.landMinY + Math.random() * (spec.landMaxY - spec.landMinY);
            x[i] = Math.random() * (width + windReach + 100) - windReach - 40;
            y[i] = -Math.random() * 140;
            phase[i] = Math.random() * Math.PI * 2;
            landed[i] = 0;
            continue;
          }

          // Clip head cleanly to surfaceY along the streak direction so no pixel ever draws below landY
          if (headY > surfaceY) {
            const fracRemaining = Math.max(0, (surfaceY - tailY) / Math.max(0.001, dyFull));
            const endX = tailX + dxFull * fracRemaining;
            ctx.moveTo(tailX, tailY);
            ctx.lineTo(endX, surfaceY);
          } else {
            ctx.moveTo(tailX, tailY);
            ctx.lineTo(headX, headY);
          }
        }
        ctx.stroke();
      }

      // ================================================================
      // FOREGROUND 1: Batched Concentric Water Ripples (<= 3 strokes total)
      // ================================================================
      if (!reducedMotion) {
        for (let i = 0; i < maxRipples; i++) {
          if (rippleActive[i] === 0) continue;
          rippleAge[i] += dt;
          if (rippleAge[i] >= rippleDur[i]) {
            rippleActive[i] = 0;
          }
        }

        const ringDelay = BACKDROP_TUNING.rippleSecondDelaySec;
        const aspectRatio = BACKDROP_TUNING.rippleAspectRatio;

        for (let b = 0; b < RIPPLE_ALPHA_BUCKETS.length; b++) {
          const bucket = RIPPLE_ALPHA_BUCKETS[b];
          const minBucketAlpha = b === 0 ? 0.008 : RIPPLE_ALPHA_BUCKETS[b - 1].maxAlpha;
          let hasSegments = false;

          ctx.beginPath();
          for (let i = 0; i < maxRipples; i++) {
            if (rippleActive[i] === 0) continue;
            const age = rippleAge[i];
            const dur = rippleDur[i];
            const baseAlpha = rippleInitAlpha[i];
            const maxRx = rippleMaxRx[i];
            const cx = rippleX[i];
            const cy = rippleY[i];

            // Ring 1 (primary wave)
            const t1 = age / dur;
            if (t1 > 0 && t1 < 1) {
              const alpha1 = baseAlpha * (1 - t1) * (1 - t1 * 0.35);
              if (alpha1 >= minBucketAlpha && alpha1 <= bucket.maxAlpha) {
                const ease1 = 1 - (1 - t1) * (1 - t1);
                const rx1 = Math.max(1, maxRx * ease1);
                const ry1 = rx1 * aspectRatio;
                ctx.moveTo(cx + rx1, cy);
                ctx.ellipse(cx, cy, rx1, ry1, 0, 0, Math.PI * 2);
                hasSegments = true;
              }
            }

            // Ring 2 (delayed ~0.08s secondary wave)
            if (age > ringDelay) {
              const t2 = (age - ringDelay) / Math.max(0.1, dur - ringDelay);
              if (t2 > 0 && t2 < 1) {
                const alpha2 = baseAlpha * 0.72 * (1 - t2) * (1 - t2 * 0.35);
                if (alpha2 >= minBucketAlpha && alpha2 <= bucket.maxAlpha) {
                  const ease2 = 1 - (1 - t2) * (1 - t2);
                  const rx2 = Math.max(0.8, maxRx * 0.88 * ease2);
                  const ry2 = rx2 * aspectRatio;
                  ctx.moveTo(cx + rx2, cy);
                  ctx.ellipse(cx, cy, rx2, ry2, 0, 0, Math.PI * 2);
                  hasSegments = true;
                }
              }
            }
          }

          if (hasSegments) {
            ctx.strokeStyle = `rgba(200, 215, 225, ${bucket.drawAlpha})`;
            ctx.lineWidth = Math.max(0.8, Math.min(1.2, bucket.widthScale * Math.max(0.85, scaleY)));
            ctx.stroke();
          }
        }

        // Optional near-layer impact splash particles (only when enableNearSplash is ON)
        if (BACKDROP_TUNING.enableNearSplash) {
          const splashDur = BACKDROP_TUNING.nearSplashLifetimeSec;
          const grav = BACKDROP_TUNING.nearSplashGravityPx * scaleY;
          ctx.fillStyle = 'rgba(200, 215, 225, 0.35)';
          ctx.beginPath();
          let anySplash = false;
          for (let i = 0; i < MAX_NEAR_SPLASH_PARTICLES; i++) {
            if (splashActive[i] === 0) continue;
            splashAge[i] += dt;
            if (splashAge[i] >= splashDur) {
              splashActive[i] = 0;
              continue;
            }
            splashVy[i] += grav * dt;
            splashX[i] += splashVx[i] * dt;
            splashY[i] += splashVy[i] * dt;
            const r = Math.max(0.6, 1.0 * scaleY * (1 - splashAge[i] / splashDur));
            ctx.moveTo(splashX[i] + r, splashY[i]);
            ctx.arc(splashX[i], splashY[i], r, 0, Math.PI * 2);
            anySplash = true;
          }
          if (anySplash) ctx.fill();
        }
      }

      // ================================================================
      // FOREGROUND 1.5: Co-op Remote Flashlight Beams (max 6 additive glows)
      // ================================================================
      let activeBeamCount = 0;
      const remoteMap = liveRef.current.remotePeersRef.current;
      const seenBeamPeers = new Set<string>();
      const beamFollow = 1 - Math.exp(-dt * 12);
      const beamAlphaFollow = 1 - Math.exp(-dt * 6);

      remoteMap.forEach((rp, key) => {
        if (seenBeamPeers.size >= MAX_REMOTE_BEAMS) return;
        seenBeamPeers.add(key);
        const ageMs = now - rp.updatedAt;
        const beamVisible = rp.flashlightOn && ageMs < 1500;
        const targetAlpha = beamVisible ? 1 : 0;
        const targetX = rp.x * width;
        const targetY = rp.y * height;

        let entry = smoothedBeams.get(key);
        if (!entry) {
          if (!beamVisible) return;
          entry = { x: targetX, y: targetY, alpha: 0.05, callsign: rp.callsign };
          smoothedBeams.set(key, entry);
        } else {
          entry.x += (targetX - entry.x) * beamFollow;
          entry.y += (targetY - entry.y) * beamFollow;
          entry.callsign = rp.callsign;
        }
        entry.alpha += (targetAlpha - entry.alpha) * beamAlphaFollow;
      });

      smoothedBeams.forEach((entry, key) => {
        if (!seenBeamPeers.has(key)) {
          entry.alpha += (0 - entry.alpha) * beamAlphaFollow;
        }
        if (entry.alpha <= 0.01) {
          smoothedBeams.delete(key);
        }
      });

      if (smoothedBeams.size > 0 && remoteBeamSprite) {
        const beamRadius = Math.max(125, Math.min(235, height * 0.21));
        const beamDiam = beamRadius * 2;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        smoothedBeams.forEach((entry) => {
          if (entry.alpha <= 0.015 || activeBeamCount >= MAX_REMOTE_BEAMS) return;
          ctx.globalAlpha = entry.alpha * (isCinema ? 0.36 : 0.28);
          ctx.drawImage(
            remoteBeamSprite,
            entry.x - beamRadius,
            entry.y - beamRadius,
            beamDiam,
            beamDiam
          );
          beamX[activeBeamCount] = entry.x;
          beamY[activeBeamCount] = entry.y;
          beamAlpha[activeBeamCount] = entry.alpha;
          activeBeamCount += 1;
        });
        ctx.restore();

        // Faint monospace callsign tags near each beam's outer rim
        ctx.save();
        ctx.font = '10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'middle';
        smoothedBeams.forEach((entry) => {
          if (entry.alpha <= 0.05) return;
          const tagX = Math.max(10, Math.min(width - 96, entry.x + beamRadius * 0.62));
          const tagY = Math.max(16, Math.min(height - 16, entry.y + beamRadius * 0.56));
          ctx.fillStyle = `rgba(214, 210, 196, ${(0.38 * entry.alpha).toFixed(3)})`;
          ctx.fillText(entry.callsign, tagX, tagY);
        });
        ctx.restore();
      }

      // ================================================================
      // FOREGROUND 2: 3-Layer Floating White Pollen (warm near flashlight & sunset)
      // ================================================================
      const pollenBaseCount = width < 768 ? 70 : 140;
      const pollenAreaScale =
        width < 768
          ? Math.max(0.7, Math.min(1.3, screenArea / (390 * 844)))
          : Math.max(0.55, Math.min(1.6, screenArea / (1920 * 1080)));
      const activePollen = Math.min(
        MAX_POLLEN_COUNT,
        Math.max(12, Math.round(pollenBaseCount * pollenAreaScale))
      );

      const pollenDriftMult = reducedMotion ? 0.2 : 1.0;
      const pollenSizeScale = Math.max(0.85, Math.min(1.35, scaleY));
      const sunPollenR = Math.max(width, height) * 0.44;
      const horizonY = height * 0.61;
      const horizonHalfW =
        (isCinema ? Math.min(width * 0.64, 780) : Math.min(width * 0.46, 540)) * 0.52;
      const horizonCenterX = width * 0.5;
      const velDamping = Math.exp(-dt * 2.6);

      if (pollenSprite) {
        ctx.save();
        for (let i = 0; i < activePollen; i++) {
          const layerIdx = pollenLayer[i];
          const spec = POLLEN_LAYER_SPECS[layerIdx];
          const drift = spec.driftScale * pollenDriftMult;

          const tWave = timeAcc * pollenWanderFreq[i] + pollenPhase[i];
          const wanderX = Math.cos(tWave * 0.8 + pollenPhase[i]) * 7.5 * drift;
          const wanderY = (Math.sin(tWave) * 9.5 + Math.sin(tWave * 1.65 + 1.1) * 4.0) * drift;
          const windBiasX = (6.0 + windLvl * 26.0) * drift;

          // Soft cursor repel within ~120 px (disabled/gentle when static pointer)
          if (!reducedMotion) {
            const dx = pollenX[i] - mouse.lerpX;
            const dy = pollenY[i] - mouse.lerpY;
            const dist = Math.hypot(dx, dy);
            if (dist < 120 && dist > 1) {
              const force = ((120 - dist) / 120) * (88 + Math.min(160, mouse.speed * 7)) * spec.driftScale * dt;
              pollenVx[i] += (dx / dist) * force;
              pollenVy[i] += (dy / dist) * force;
            }

            // Soft repel & scatter from active remote co-op flashlight beams
            for (let b = 0; b < activeBeamCount; b++) {
              const bdx = pollenX[i] - beamX[b];
              const bdy = pollenY[i] - beamY[b];
              const bdist = Math.hypot(bdx, bdy);
              if (bdist < 130 && bdist > 1) {
                const bforce = ((130 - bdist) / 130) * 76 * beamAlpha[b] * spec.driftScale * dt;
                pollenVx[i] += (bdx / bdist) * bforce;
                pollenVy[i] += (bdy / bdist) * bforce;
              }
            }

            // Soft repel & scatter from active remote co-op flashlight beams
            for (let b = 0; b < activeBeamCount; b++) {
              const bdx = pollenX[i] - beamX[b];
              const bdy = pollenY[i] - beamY[b];
              const bdist = Math.hypot(bdx, bdy);
              if (bdist < 130 && bdist > 1) {
                const bforce = ((130 - bdist) / 130) * 76 * beamAlpha[b] * spec.driftScale * dt;
                pollenVx[i] += (bdx / bdist) * bforce;
                pollenVy[i] += (bdy / bdist) * bforce;
              }
            }

            // Keep clear of the center horizon visualizer bar so pollen never clumps over it
            if (horizonAlpha > 0.05 && width >= 480 && Math.abs(pollenX[i] - horizonCenterX) < horizonHalfW) {
              const dyH = pollenY[i] - horizonY;
              const absDyH = Math.abs(dyH);
              if (absDyH < 34) {
                const pushDir = dyH >= 0 ? 1 : -1;
                pollenVy[i] += pushDir * ((34 - absDyH) / 34) * 32 * dt;
              }
            }
          }

          pollenVx[i] *= velDamping;
          pollenVy[i] *= velDamping;

          pollenX[i] += (windBiasX + wanderX + pollenVx[i]) * dt;
          pollenY[i] += (wanderY + pollenVy[i]) * dt;

          // Edge wrap
          if (pollenX[i] < -12) pollenX[i] = width + 12;
          else if (pollenX[i] > width + 12) pollenX[i] = -12;
          if (pollenY[i] < -12) pollenY[i] = height + 12;
          else if (pollenY[i] > height + 12) pollenY[i] = -12;

          const pParX = reducedMotion ? 0 : -normMouseX * spec.parallax * scaleY;
          const pParY = reducedMotion ? 0 : -normMouseY * spec.parallax * scaleY;
          const drawX = pollenX[i] + pParX;
          const drawY = pollenY[i] + pParY;

          const twinkle = reducedMotion
            ? 1.0
            : 1.0 + 0.2 * Math.sin(timeAcc * (0.85 + (i % 5) * 0.17) + pollenPhase[i]);
          let alpha = pollenAlpha[i] * twinkle;

          let remoteBeamProx = 0;
          for (let b = 0; b < activeBeamCount; b++) {
            const bDist = Math.hypot(drawX - beamX[b], drawY - beamY[b]);
            if (bDist < 155) {
              const p = (1 - bDist / 155) * beamAlpha[b];
              if (p > remoteBeamProx) remoteBeamProx = p;
            }
          }

          if (remoteBeamProx > 0.01) {
            alpha = Math.min(0.92, alpha * (1 + remoteBeamProx * 0.65));
          }

          // Keep alpha strictly under 0.5 within 40 px of the center horizon
          if (Math.abs(drawY - horizonY) < 40) {
            alpha = Math.min(alpha, 0.44);
          }

          const flashProx = flashOn ? 0.28 : 0;
          const sunProx = Math.max(0, 1 - Math.hypot(drawX - sunX, drawY - sunY) / sunPollenR) * 0.85;
          const warm = Math.min(1, Math.max(flashProx, sunProx, remoteBeamProx * 0.92));

          const sz = pollenSize[i] * pollenSizeScale;
          const halfSz = sz * 0.5;

          if (warm <= 0.03) {
            ctx.globalAlpha = alpha;
            ctx.drawImage(
              pollenSprite,
              0,
              0,
              POLLEN_SPRITE_SIZE,
              POLLEN_SPRITE_SIZE,
              drawX - halfSz,
              drawY - halfSz,
              sz,
              sz
            );
          } else if (warm >= 0.97) {
            ctx.globalAlpha = alpha;
            ctx.drawImage(
              pollenSprite,
              POLLEN_SPRITE_SIZE,
              0,
              POLLEN_SPRITE_SIZE,
              POLLEN_SPRITE_SIZE,
              drawX - halfSz,
              drawY - halfSz,
              sz,
              sz
            );
          } else {
            ctx.globalAlpha = alpha * (1 - warm);
            ctx.drawImage(
              pollenSprite,
              0,
              0,
              POLLEN_SPRITE_SIZE,
              POLLEN_SPRITE_SIZE,
              drawX - halfSz,
              drawY - halfSz,
              sz,
              sz
            );
            ctx.globalAlpha = alpha * warm;
            ctx.drawImage(
              pollenSprite,
              POLLEN_SPRITE_SIZE,
              0,
              POLLEN_SPRITE_SIZE,
              POLLEN_SPRITE_SIZE,
              drawX - halfSz,
              drawY - halfSz,
              sz,
              sz
            );
          }
        }
        ctx.restore();
      }

      // ================================================================
      // FOREGROUND 3: Center Acoustic Horizon Visualizer (Always Active)
      // ================================================================
      const targetHorizon = playing ? 1 : 0;
      horizonAlpha += (targetHorizon - horizonAlpha) * 0.06;

      if (horizonAlpha > 0.02 && width >= 480) {
        const hw = isCinema ? Math.min(width * 0.64, 780) : Math.min(width * 0.46, 540);
        const cx = width * 0.5;
        const cy = height * 0.61;
        const startX = cx - hw / 2;
        const endX = cx + hw / 2;

        ctx.save();
        ctx.globalAlpha = horizonAlpha;

        ctx.strokeStyle = isCinema ? 'rgba(143, 174, 121, 0.34)' : 'rgba(143, 174, 121, 0.26)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(startX, cy);
        ctx.lineTo(endX, cy);

        for (let t = 0; t <= 4; t++) {
          const tickH = t === 0 ? 7 : 4;
          const lx = startX - 10 - t * 9;
          const rx = endX + 10 + t * 9;
          ctx.moveTo(lx, cy - tickH);
          ctx.lineTo(lx, cy + tickH);
          ctx.moveTo(rx, cy - tickH);
          ctx.lineTo(rx, cy + tickH);
        }
        ctx.stroke();

        if (playing && energy.bass > 0.36 && now - lastBassPulseAt > 340) {
          lastBassPulseAt = now;
          pulses.push({
            rx: 28,
            ry: 8,
            alpha: Math.min(0.55, (isCinema ? 0.3 : 0.22) + energy.bass * 0.25),
          });
        }

        for (let i = pulses.length - 1; i >= 0; i--) {
          const p = pulses[i];
          p.rx += isCinema ? 2.9 : 2.4;
          p.ry += isCinema ? 0.8 : 0.68;
          p.alpha *= 0.96;

          ctx.strokeStyle = `rgba(180, 212, 156, ${p.alpha.toFixed(3)})`;
          ctx.lineWidth = isCinema ? 1.2 : 1;
          ctx.beginPath();
          ctx.ellipse(cx, cy, p.rx, p.ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (p.rx > hw * 0.56 || p.alpha < 0.02) {
            pulses.splice(i, 1);
          }
        }

        const samples = waveData ? waveData.length : 64;
        const maxAmp = (isCinema ? 38 : 28) + energy.overall * (isCinema ? 24 : 18);

        ctx.strokeStyle = isCinema ? 'rgba(194, 224, 170, 0.86)' : 'rgba(180, 212, 156, 0.72)';
        ctx.lineWidth = isCinema ? 1.85 : 1.5;
        ctx.beginPath();
        for (let i = 0; i < samples; i++) {
          const t = i / (samples - 1);
          const x = startX + t * hw;
          const edgeFade = Math.sin(t * Math.PI);
          const norm = waveData ? (waveData[i] - 128) / 128 : 0;
          const y = cy - Math.abs(norm) * maxAmp * edgeFade - 1.5;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.strokeStyle = isCinema ? 'rgba(143, 174, 121, 0.34)' : 'rgba(143, 174, 121, 0.26)';
        ctx.lineWidth = isCinema ? 1.25 : 1.1;
        ctx.beginPath();
        for (let i = 0; i < samples; i++) {
          const t = i / (samples - 1);
          const x = startX + t * hw;
          const edgeFade = Math.sin(t * Math.PI);
          const norm = waveData ? (waveData[i] - 128) / 128 : 0;
          const y = cy + Math.abs(norm) * (maxAmp * 0.56) * edgeFade + 2.5;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.restore();
      }

      // ================================================================
      // LEGACY 2D FALLBACK: Universal Light Veil (gated by WebGL2 readiness)
      // ================================================================
      if (legacyFallback) {
        if (flashOn) {
          if (!reducedMotion && !shield && (threat >= 2 || integrity < 45)) {
            if (now < flickerEndAt) {
              flashFlicker = 0.28 + Math.random() * 0.24;
            } else {
              flashFlicker = 1;
              if (now > nextFlickerCheck) {
                nextFlickerCheck = now + 900 + Math.random() * 2400;
                if (Math.random() < 0.35) {
                  flickerEndAt = now + 80;
                }
              }
            }
          } else {
            flashFlicker = 1;
          }

          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.fillStyle = `rgba(255, 224, 174, ${(0.075 * flashFlicker).toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        } else {
          ctx.fillStyle = 'rgba(5, 7, 5, 0.5)';
          ctx.fillRect(0, 0, width, height);
        }

        if (!lampOn) {
          ctx.fillStyle = 'rgba(5, 7, 5, 0.16)';
          ctx.fillRect(0, 0, width, height);
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        running = false;
        lastTs = 0;
        cancelAnimationFrame(rafId);
      } else {
        running = true;
        lastTs = 0;
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    if (running) {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('moss:gl', onMossGl);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', resize);
    };
  }, [ambientLevelsRef, wallpaperRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[1] pointer-events-none w-full h-full block"
    />
  );
}
