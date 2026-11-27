'use client';

import { useEffect, useRef } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';

export type VisualizerMode = 'wave' | 'spec' | 'sonar';

interface AudioVisualizerProps {
  mode: VisualizerMode;
  className?: string;
}

interface SonarPing {
  radius: number;
  alpha: number;
  strength: number;
}

export default function AudioVisualizer({ mode, className = '' }: AudioVisualizerProps) {
  const { isPlaying, getFrequencyData, getWaveformData, getAudioEnergy } = usePlayer();
  const { isAnyActive, totalEnergy } = useEnvironment();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const telemetryRef = useRef<HTMLSpanElement | null>(null);

  const stateRef = useRef({
    mode,
    isPlaying,
    isAnyActive,
    totalEnergy,
    getFrequencyData,
    getWaveformData,
    getAudioEnergy,
  });

  stateRef.current = {
    mode,
    isPlaying,
    isAnyActive,
    totalEnergy,
    getFrequencyData,
    getWaveformData,
    getAudioEnergy,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 280;
    let height = 160;
    let sweepAngle = 0;
    let lastPingAt = 0;
    let idlePhase = 0;
    const peaks = new Float32Array(28);
    const peakHold = new Float32Array(28);
    const pings: SonarPing[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);

    const drawGrid = (clearAlpha: number) => {
      if (clearAlpha >= 1) {
        ctx.fillStyle = '#0b0d0b';
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.fillStyle = `rgba(11, 13, 11, ${clearAlpha})`;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.strokeStyle = 'rgba(77, 94, 69, 0.18)';
      ctx.lineWidth = 1;
      const stepX = width / 6;
      const stepY = height / 4;
      ctx.beginPath();
      for (let x = stepX; x < width; x += stepX) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = stepY; y < height; y += stepY) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    };

    const render = (now: number) => {
      const {
        mode: activeMode,
        isPlaying: playing,
        isAnyActive: ambientActive,
        totalEnergy: ambientEnergy,
        getFrequencyData: getFreq,
        getWaveformData: getWave,
        getAudioEnergy: getEnergy,
      } = stateRef.current;

      const energy = getEnergy();
      idlePhase += playing ? 0.06 : 0.025;

      if (telemetryRef.current) {
        const db = playing || energy.overall > 0.01
          ? Math.round(-48 + energy.overall * 48)
          : -60;
        telemetryRef.current.textContent = `${db} dB`;
      }

      if (activeMode === 'wave') {
        drawGrid(0.28);

        // Center baseline
        ctx.strokeStyle = 'rgba(77, 94, 69, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();

        const waveData = getWave();
        ctx.save();
        ctx.strokeStyle = playing ? '#b4d49c' : '#8fae79';
        ctx.lineWidth = playing ? 1.9 : 1.3;
        ctx.shadowColor = 'rgba(180, 212, 156, 0.55)';
        ctx.shadowBlur = playing ? 7 : 2;
        ctx.beginPath();

        if (waveData && playing) {
          const len = waveData.length;
          for (let i = 0; i < len; i++) {
            const x = (i / (len - 1)) * width;
            const norm = (waveData[i] - 128) / 128;
            const y = height / 2 + norm * (height * 0.42);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        } else {
          // Subtle standby carrier trace
          const amp = ambientActive ? 2.5 + ambientEnergy * 4 : 1.8;
          const samples = 84;
          for (let i = 0; i <= samples; i++) {
            const t = i / samples;
            const x = t * width;
            const noise = ambientActive ? (Math.random() - 0.5) * 2.2 : 0;
            const y =
              height / 2 +
              Math.sin(t * 14 + idlePhase) * amp * 0.7 +
              Math.sin(t * 29 - idlePhase * 1.3) * amp * 0.3 +
              noise;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      } else if (activeMode === 'spec') {
        drawGrid(1);

        const freqData = getFreq();
        const barCount = 24;
        const gap = 3;
        const barWidth = Math.max(4, (width - gap * (barCount + 1)) / barCount);
        const segHeight = 4;
        const segGap = 2;

        for (let i = 0; i < barCount; i++) {
          let level = 0;
          if (freqData && playing) {
            // Focus on audible bins (first 75% of FFT)
            const binIdx = Math.min(
              freqData.length - 1,
              Math.floor((i / barCount) * freqData.length * 0.78)
            );
            level = freqData[binIdx] / 255;
          } else if (ambientActive) {
            level = Math.max(
              0.03,
              (Math.sin(idlePhase + i * 0.45) * 0.5 + 0.5) * Math.min(0.28, ambientEnergy * 0.14)
            );
          } else {
            level = 0.02 + Math.abs(Math.sin(idlePhase * 0.5 + i * 0.4)) * 0.02;
          }

          if (level >= peaks[i]) {
            peaks[i] = level;
            peakHold[i] = 18;
          } else if (peakHold[i] > 0) {
            peakHold[i] -= 1;
          } else {
            peaks[i] = Math.max(0, peaks[i] - 0.018);
          }

          const x = gap + i * (barWidth + gap);
          const maxBarH = height - 10;
          const activeH = level * maxBarH;
          const numSegs = Math.floor(activeH / (segHeight + segGap));

          for (let s = 0; s < numSegs; s++) {
            const y = height - 5 - (s + 1) * (segHeight + segGap);
            const ratio = (s * (segHeight + segGap)) / maxBarH;
            if (ratio > 0.78) ctx.fillStyle = '#c97b2b';
            else if (ratio > 0.45) ctx.fillStyle = '#b4d49c';
            else ctx.fillStyle = '#8fae79';
            ctx.fillRect(x, y, barWidth, segHeight);
          }

          // Peak-hold rust cap
          const peakY = Math.max(4, height - 5 - peaks[i] * maxBarH - 2);
          ctx.fillStyle = peaks[i] > 0.05 ? '#c97b2b' : 'rgba(77, 94, 69, 0.45)';
          ctx.fillRect(x, peakY, barWidth, 2);
        }
      } else {
        // SONAR: TLOU Listen-Mode / clicker-echo radial rings
        ctx.fillStyle = 'rgba(11, 13, 11, 0.22)';
        ctx.fillRect(0, 0, width, height);

        const cx = width / 2;
        const cy = height / 2;
        const maxR = Math.min(width, height) * 0.45;

        // Concentric radar reticles
        ctx.strokeStyle = 'rgba(77, 94, 69, 0.32)';
        ctx.lineWidth = 1;
        for (let r = 1; r <= 3; r++) {
          ctx.beginPath();
          ctx.arc(cx, cy, (maxR * r) / 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Crosshairs
        ctx.beginPath();
        ctx.moveTo(cx - maxR, cy);
        ctx.lineTo(cx + maxR, cy);
        ctx.moveTo(cx, cy - maxR);
        ctx.lineTo(cx, cy + maxR);
        ctx.stroke();

        // Sweep wedge
        sweepAngle = (sweepAngle + (playing ? 0.032 + energy.overall * 0.04 : 0.015)) % (Math.PI * 2);
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, maxR);
        grad.addColorStop(0, 'rgba(180, 212, 156, 0.22)');
        grad.addColorStop(1, 'rgba(143, 174, 121, 0.02)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, maxR, sweepAngle - 0.55, sweepAngle);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(180, 212, 156, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(sweepAngle) * maxR, cy + Math.sin(sweepAngle) * maxR);
        ctx.stroke();

        // Spawn expanding echo ring on bass transients or periodic carrier pulse
        const bassTrigger = playing && energy.bass > 0.34 && now - lastPingAt > 260;
        const idleTrigger = !playing && ambientActive && now - lastPingAt > 1600;
        if (bassTrigger || idleTrigger) {
          lastPingAt = now;
          pings.push({
            radius: 4,
            alpha: playing ? Math.min(0.95, 0.45 + energy.bass * 0.6) : 0.35,
            strength: playing ? energy.bass : 0.25,
          });
        }

        for (let i = pings.length - 1; i >= 0; i--) {
          const ping = pings[i];
          ping.radius += 1.2 + ping.strength * 1.4;
          ping.alpha *= 0.965;

          ctx.strokeStyle =
            ping.strength > 0.62
              ? `rgba(201, 123, 43, ${ping.alpha})`
              : `rgba(180, 212, 156, ${ping.alpha})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx, cy, ping.radius, 0, Math.PI * 2);
          ctx.stroke();

          if (ping.radius > maxR || ping.alpha < 0.03) {
            pings.splice(i, 1);
          }
        }

        // Core emitter dot
        ctx.fillStyle = playing ? '#b4d49c' : '#8fae79';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5 + energy.bass * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  return (
    <div className={`relative w-full h-full bg-qz-bg overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="w-full h-full block" />
      <span
        ref={telemetryRef}
        className="absolute bottom-1.5 right-2 font-mono text-[9px] tabular-nums text-moss/80 pointer-events-none"
      >
        -60 dB
      </span>
    </div>
  );
}
