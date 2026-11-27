'use client';

import { useEffect, useRef, useState } from 'react';
import { useEnvironment } from '@/context/EnvironmentContext';
import { usePlayer } from '@/context/PlayerContext';
import { fillUniform, RIPPLE_BUS_SIZE } from '@/lib/rippleBus';
import type { ThreatLevel } from '@/hooks/useThreatEngine';

export const BG_ZOOM = 1.03;

export interface RainTuning {
  bgZoom: number;
  parallaxMax: number;
  tinyCellPx: number;
  tinyRadiusMin: number;
  tinyRadiusMax: number;
  tinyDensity: number;
  smallCellPx: number;
  smallRadiusMin: number;
  smallRadiusMax: number;
  smallDensity: number;
  creepCount: number;
  creepSpeedPx: number;
  refraction: number;
  fogLod: number;
  frostAmount: number;
  dropLod: number;
  exposure: number;
  contrast: number;
  vignette: number;
  grain: number;
  sunsetStrength: number;
  specMax: number;
  flashStrength: number;
  lightOffDim: number;
  threatTint: number;
  rippleAmount: number;
  floorTop: number;
  enableBeads: boolean;
  enableCreep: boolean;
  enableFog: boolean;
  enableSpecular: boolean;
  enableGrade: boolean;
  enableVignette: boolean;
  enableGrain: boolean;
  enableFlashlight: boolean;
  bypass: boolean;
}

const DEFAULT_TUNING: RainTuning = {
  bgZoom: BG_ZOOM,
  parallaxMax: 0.008,
  tinyCellPx: 26.0,
  tinyRadiusMin: 0.6,
  tinyRadiusMax: 1.5,
  tinyDensity: 0.58,
  smallCellPx: 84.0,
  smallRadiusMin: 2.0,
  smallRadiusMax: 4.0,
  smallDensity: 0.36,
  creepCount: 6,
  creepSpeedPx: 4.2,
  refraction: 0.012,
  fogLod: 1.35,
  frostAmount: 0.75,
  dropLod: 0.0,
  exposure: 1.0,
  contrast: 1.02,
  vignette: 0.14,
  grain: 0.01,
  sunsetStrength: 0.06,
  specMax: 0.22,
  flashStrength: 0.2,
  lightOffDim: 0.44,
  threatTint: 0.035,
  rippleAmount: 1.0,
  floorTop: 0.45,
  enableBeads: true,
  enableCreep: true,
  enableFog: true,
  enableSpecular: true,
  enableGrade: true,
  enableVignette: true,
  enableGrain: true,
  enableFlashlight: true,
  bypass: false,
};

interface RainGlassCanvasProps {
  threatLevel: ThreatLevel;
  signalIntegrity: number;
}

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

// Runtime tuning uniforms (fed from TUNING object)
uniform float u_bgZoom;
uniform float u_parallaxMax;
uniform float u_tinyCellPx;
uniform float u_tinyRadiusMin;
uniform float u_tinyRadiusMax;
uniform float u_tinyDensity;
uniform float u_smallCellPx;
uniform float u_smallRadiusMin;
uniform float u_smallRadiusMax;
uniform float u_smallDensity;
uniform float u_creepCount;
uniform float u_creepSpeedPx;
uniform float u_refraction;
uniform float u_fogLod;
uniform float u_frostAmount;
uniform float u_dropLod;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_vignette;
uniform float u_grain;
uniform float u_sunsetStrength;
uniform float u_specMax;
uniform float u_flashStrength;
uniform float u_lightOffDim;
uniform float u_threatTint;
uniform float u_rippleAmount;
uniform float u_floorTop;

uniform float u_enableBeads;
uniform float u_enableCreep;
uniform float u_enableFog;
uniform float u_enableSpecular;
uniform float u_enableGrade;
uniform float u_enableVignette;
uniform float u_enableGrain;
uniform float u_enableFlashlight;
uniform float u_bypass;

// Dynamic scene uniforms (u_wind removed in Phase 6B — unused without slanted trails)
uniform sampler2D u_tex;
uniform vec2 u_resolution;
uniform vec2 u_texResolution;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_flashlight;
uniform float u_rain;
uniform float u_bass;
uniform float u_threat;
uniform float u_signal;
uniform float u_reducedMotion;
uniform vec4 u_ripples[32];

out vec4 fragColor;

const vec3 SUNSET_COLOR = vec3(0.96, 0.60, 0.34);
const vec3 FLASH_COLOR  = vec3(1.00, 0.84, 0.60);

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float interleavedGradientNoise(vec2 fragCoord) {
  return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
}

vec2 computeCoverUv(vec2 fragCoord, vec2 res, vec2 texRes, vec2 mouseOffset) {
  vec2 uv = fragCoord / max(res, vec2(1.0));
  float screenAspect = res.x / max(res.y, 1.0);
  float texAspect = texRes.x / max(texRes.y, 1.0);

  vec2 scale = vec2(1.0);
  if (screenAspect > texAspect) {
    scale.y = texAspect / screenAspect;
  } else {
    scale.x = screenAspect / texAspect;
  }

  vec2 parallax = mouseOffset * (1.0 - u_reducedMotion);
  vec2 centered = (uv - 0.5) * (scale / max(u_bgZoom, 1.0)) + 0.5 + parallax;
  return clamp(centered, vec2(0.002), vec2(0.998));
}

struct BeadResult {
  vec2 normal;
  float mask;
  float normDist;
};

// Single static bead generator sized in 1080p-relative pixels; fits strictly inside half a cell
BeadResult evalBeadLayer(
  vec2 refCoord,
  float cellPx,
  float rMin,
  float rMax,
  float density,
  float seedOffset
) {
  BeadResult res;
  res.normal = vec2(0.0);
  res.mask = 0.0;
  res.normDist = 0.0;

  float safeCell = max(cellPx, 6.0);
  vec2 gridPos = refCoord / safeCell;
  vec2 id = floor(gridPos);
  vec2 gv = (fract(gridPos) - 0.5) * safeCell;

  float cellGate = hash12(id + seedOffset);
  if (cellGate > density) return res;

  float r = mix(rMin, rMax, hash12(id + seedOffset + 41.7));
  r = min(r, safeCell * 0.24);
  float aspect = mix(1.0, 1.22, hash12(id + seedOffset + 63.1));

  // Keep full bead (including vertical elongation & AA fringe) well inside cell border
  float maxJitter = max(0.0, 0.44 * safeCell - r * aspect - 1.5);
  vec2 posRnd = hash22(id + seedOffset + 19.3);
  vec2 center = (posRnd - 0.5) * 2.0 * maxJitter;

  vec2 d = gv - center;
  vec2 dShape = vec2(d.x, d.y / aspect);
  float dist = length(dShape);
  float fw = max(fwidth(dist), 0.25);

  if (dist < r + fw) {
    float edge = smoothstep(r + 0.6 * fw, r - 0.6 * fw, dist);
    res.normal = (dShape / max(r, 0.001)) * edge;
    res.mask = edge;
    res.normDist = clamp(dist / max(r, 0.001), 0.0, 1.0);
  }
  return res;
}

// ~6 slow round creeping drops (no trail; disabled under reduced motion)
BeadResult evalCreepDrops(vec2 refCoord, float simTime, float rainMix, float aspectRatio) {
  BeadResult res;
  res.normal = vec2(0.0);
  res.mask = 0.0;
  res.normDist = 0.0;

  if (u_reducedMotion > 0.5 || u_enableCreep < 0.5) return res;

  float activeCount = clamp(u_creepCount, 0.0, 8.0) * rainMix;
  float halfW = 540.0 * max(aspectRatio, 0.35);
  float period = 1160.0;

  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= activeCount) break;

    float spd = u_creepSpeedPx * mix(0.65, 1.35, hash11(fi * 11.3 + 1.7));
    float offsetTime = simTime * spd + hash11(fi * 7.9 + 2.3) * period;
    float lap = floor(offsetTime / period);
    float yLocal = mod(offsetTime, period);
    float cy = 580.0 - yLocal;

    float cx = (hash12(vec2(fi + 3.1, lap + 5.7)) - 0.5) * 1.84 * halfW
             + sin(simTime * 0.45 + fi * 2.1) * 2.2;

    float r = mix(max(1.8, u_smallRadiusMin * 1.1), min(4.2, u_smallRadiusMax), hash11(fi * 5.7 + 9.1));
    float aspect = 1.15;

    vec2 d = refCoord - vec2(cx, cy);
    if (abs(d.x) > r + 2.0 || abs(d.y) > r * aspect + 2.0) continue;

    float edgeFade = smoothstep(580.0, 520.0, cy) * smoothstep(-580.0, -520.0, cy);
    vec2 dShape = vec2(d.x, d.y / aspect);
    float dist = length(dShape);
    float fw = max(fwidth(dist), 0.25);

    if (dist < r + fw) {
      float edge = smoothstep(r + 0.6 * fw, r - 0.6 * fw, dist) * edgeFade;
      if (edge > res.mask) {
        res.normal = (dShape / max(r, 0.001)) * edge;
        res.mask = edge;
        res.normDist = clamp(dist / max(r, 0.001), 0.0, 1.0);
      }
    }
  }
  return res;
}

vec3 sampleBlurredTex(
  vec2 uv,
  float lod,
  float rotAngle,
  float screenAspect,
  float frostAmount,
  vec2 fragCoord,
  float clearMask
) {
  float safeLod = clamp(lod, 0.0, 3.5);
  if (safeLod <= 0.02) {
    return textureLod(u_tex, uv, 0.0).rgb;
  }

  float c = cos(rotAngle);
  float s = sin(rotAngle);
  mat2 rot = mat2(c, -s, s, c);

  vec2 aspectCorr = vec2(1.0 / max(screenAspect, 0.45), 1.0);
  float frostScale = clamp(frostAmount, 0.0, 2.0);
  float outerR = safeLod * 0.0032;
  float innerR = outerR * 0.46;
  float mip = min(safeLod * 0.72, 2.1);

  // Subtle etched-glass micro-diffusion jitter outside crystal beads
  vec2 microJitter = (hash22(fragCoord) - 0.5) * 0.0022 * smoothstep(0.15, 2.2, safeLod) * frostScale * (1.0 - clearMask);
  vec2 baseUv = uv + microJitter;

  vec3 acc = vec3(0.0);
  // Inner 4-tap ring
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 0.707,  0.707)) * innerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2(-0.707,  0.707)) * innerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2(-0.707, -0.707)) * innerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 0.707, -0.707)) * innerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;

  // Outer 8-tap ring for smooth frosted optical diffusion
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 1.000,  0.000)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 0.707,  0.707)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 0.000,  1.000)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2(-0.707,  0.707)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2(-1.000,  0.000)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2(-0.707, -0.707)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 0.000, -1.000)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;
  acc += textureLod(u_tex, clamp(baseUv + (rot * vec2( 0.707, -0.707)) * outerR * aspectCorr, vec2(0.002), vec2(0.998)), mip).rgb;

  vec3 frosted = acc / 12.0;

  // Subtle milky frosted-glass light scatter
  float luma = dot(frosted, vec3(0.299, 0.587, 0.114));
  float milk = smoothstep(0.35, 2.5, safeLod) * 0.14 * frostScale * (1.0 - clearMask);
  return mix(frosted, max(frosted, vec3(luma)) * 0.94 + vec3(0.055, 0.065, 0.072), milk);
}

void main() {
  vec2 screenUv = gl_FragCoord.xy / max(u_resolution, vec2(1.0));
  vec2 mouseOffset = (u_mouse - 0.5) * (-2.0 * u_parallaxMax);
  vec2 coverUv = computeCoverUv(gl_FragCoord.xy, u_resolution, u_texResolution, mouseOffset);

  if (u_bypass > 0.5) {
    fragColor = vec4(textureLod(u_tex, coverUv, 0.0).rgb, 1.0);
    return;
  }

  float resY = max(u_resolution.y, 1.0);
  float screenAspect = u_resolution.x / resY;
  // 1080p-normalized pixel coordinates centered at viewport center
  vec2 refCoord = (gl_FragCoord.xy - 0.5 * u_resolution) * (1080.0 / resY);
  float minDim = max(min(u_resolution.x, u_resolution.y), 1.0);

  float rainMix = mix(0.5, 1.0, clamp(u_rain, 0.0, 1.0));
  float simTime = u_time * (1.0 - u_reducedMotion);

  BeadResult tinyBeads;
  tinyBeads.normal = vec2(0.0);
  tinyBeads.mask = 0.0;
  tinyBeads.normDist = 0.0;

  BeadResult smallBeads;
  smallBeads.normal = vec2(0.0);
  smallBeads.mask = 0.0;
  smallBeads.normDist = 0.0;

  if (u_enableBeads > 0.5) {
    tinyBeads = evalBeadLayer(
      refCoord + vec2(11.0, 7.0),
      u_tinyCellPx,
      u_tinyRadiusMin,
      u_tinyRadiusMax,
      clamp(u_tinyDensity * rainMix, 0.0, 0.98),
      3.7
    );
    smallBeads = evalBeadLayer(
      refCoord + vec2(43.0, -29.0),
      u_smallCellPx,
      u_smallRadiusMin,
      u_smallRadiusMax,
      clamp(u_smallDensity * rainMix, 0.0, 0.98),
      17.9
    );
  }

  BeadResult creepDrops = evalCreepDrops(refCoord, simTime, rainMix, screenAspect);

  // Merge bead layers without double normals (larger small/creep beads take priority)
  float fgMask = max(smallBeads.mask, creepDrops.mask);
  float beadMask = clamp(max(tinyBeads.mask, fgMask), 0.0, 1.0);

  vec2 fgNormal = creepDrops.mask > smallBeads.mask ? creepDrops.normal : smallBeads.normal;
  float fgNormDist = creepDrops.mask > smallBeads.mask ? creepDrops.normDist : smallBeads.normDist;

  vec2 beadNormal = mix(tinyBeads.normal, fgNormal, step(tinyBeads.mask, fgMask));
  float normDist = mix(tinyBeads.normDist, fgNormDist, step(tinyBeads.mask, fgMask));

  // Universal light switch (illuminates the entire scene evenly rather than following the cursor)
  float universalLight = clamp(u_flashlight * u_enableFlashlight, 0.0, 1.0);

  // Irregular Threat >= 1.5 flicker (< 3 Hz stepped, <= 8% amplitude, disabled in reduced motion)
  float flicker = 1.0;
  if (u_threat >= 1.5 && u_reducedMotion < 0.5) {
    float stepT = floor(u_time * 2.6);
    float flickRand = hash11(stepT * 17.3);
    float flickDip = step(0.72, flickRand) * (0.04 + 0.04 * hash11(stepT * 5.9));
    flicker = 1.0 - flickDip;
  }
  float activeLight = universalLight * flicker;

  // Frosted glass blur across the window pane; water beads clear the frost smoothly to reveal sharp refracted glass
  float patchLow = valueNoise(screenUv * vec2(2.8, 1.9) + vec2(1.7, 4.3));
  float patchMid = valueNoise(screenUv * vec2(5.6, 3.8) + vec2(6.1, 2.9));
  float patchMix = smoothstep(0.14, 0.86, patchLow * 0.72 + patchMid * 0.28);
  float baseFogLod = u_enableFog > 0.5 ? clamp(u_fogLod * mix(0.68, 1.32, patchMix), 0.0, 3.5) : 0.0;
  float beadClear = smoothstep(0.04, 0.72, beadMask);
  float finalLod = clamp(mix(baseFogLod, clamp(u_dropLod, 0.0, 3.5), beadClear), 0.0, 3.5);

  // Floor reflection ripple refraction (active ripples pushed by 2D landings via rippleBus)
  vec2 floorOffset = vec2(0.0);
  float rippleCrest = 0.0;
  float safeFloorTop = clamp(u_floorTop, 0.15, 0.65);
  if (u_reducedMotion < 0.5 && u_rippleAmount > 0.001 && screenUv.y < safeFloorTop) {
    float floorMask = smoothstep(safeFloorTop, safeFloorTop * 0.58, screenUv.y);
    vec2 waveGrad = vec2(0.0);

    for (int i = 0; i < 32; i++) {
      vec4 rip = u_ripples[i];
      if (rip.w <= 0.001) continue;

      vec2 dUv = screenUv - rip.xy;
      if (abs(dUv.x) > 0.055 || abs(dUv.y) > 0.032) continue;

      float r = length(dUv * vec2(screenAspect, 1.0 / 0.35));
      float age = rip.z;
      float life = clamp(age / 0.72, 0.0, 1.0);
      float maxR = mix(0.0075, 0.028, clamp(rip.w, 0.0, 1.0));
      float waveFront = maxR * (1.0 - (1.0 - life) * (1.0 - life));
      float band = mix(0.0032, 0.0065, clamp(rip.w, 0.0, 1.0));

      float dr = r - waveFront;
      if (abs(dr) > band * 2.1) continue;

      float env = (1.0 - smoothstep(0.0, band, abs(dr))) * smoothstep(0.0, 0.03, age);
      float decay = exp(-age * 2.9) * (1.0 - smoothstep(0.56, 0.78, age));
      float wavePhase = 520.0 * dr;
      float h = cos(wavePhase) * env * decay * rip.w;
      vec2 radDir = dUv / max(length(dUv), 0.0006);

      waveGrad += radDir * (-sin(wavePhase) * env * decay * rip.w) * 0.0042;
      rippleCrest += max(0.0, h) * 0.095;
    }

    float gLen = length(waveGrad);
    if (gLen > 0.006) {
      waveGrad = (waveGrad / gLen) * 0.006;
    }
    float rScale = floorMask * clamp(u_rippleAmount, 0.0, 2.0);
    floorOffset = waveGrad * rScale;
    rippleCrest = clamp(rippleCrest * rScale, 0.0, 0.12);
  }

  vec2 floorCoverUv = clamp(coverUv + floorOffset, vec2(0.002), vec2(0.998));

  float rotAngle = interleavedGradientNoise(gl_FragCoord.xy) * 6.2831853;
  vec3 bgCol = sampleBlurredTex(floorCoverUv, finalLod, rotAngle, screenAspect, u_frostAmount, gl_FragCoord.xy, beadClear);

  // Bead refraction: small lens offset (default ~0.012 UV, strictly capped <= 0.02 UV), no chromatic dispersion
  float safeRefr = clamp(u_refraction, 0.0, 0.02);
  vec2 refrOffset = beadNormal * safeRefr;
  float refrLen = length(refrOffset);
  if (refrLen > 0.02) {
    refrOffset = (refrOffset / refrLen) * 0.02;
  }
  vec2 refrUv = clamp(floorCoverUv - refrOffset, vec2(0.002), vec2(0.998));

  vec3 col = bgCol;
  if (beadMask > 0.01) {
    vec3 refrCol = textureLod(u_tex, refrUv, clamp(u_dropLod, 0.0, 3.5)).rgb;
    col = mix(bgCol, refrCol, smoothstep(0.04, 0.65, beadMask));

    // Thin darker meniscus rim along the lower bead edge
    float nLen = length(beadNormal);
    vec2 nDir = nLen > 0.001 ? beadNormal / nLen : vec2(0.0);
    float lowerRim = pow(max(0.0, -nDir.y), 1.8) * smoothstep(0.45, 0.98, normDist) * beadMask;
    col *= 1.0 - lowerRim * 0.34;

    // Tiny clamped specular (<= 0.25) at the upper-left dome
    if (u_enableSpecular > 0.5) {
      vec3 domeN = normalize(vec3(beadNormal, sqrt(max(0.04, 1.0 - dot(beadNormal, beadNormal)))));
      vec3 upperLeftLight = normalize(vec3(-0.52, 0.52, 0.68));
      float specTerm = pow(max(0.0, dot(domeN, upperLeftLight)), 14.0) * smoothstep(0.08, 0.55, beadMask);
      float specVal = min(specTerm * 0.25, min(u_specMax, 0.25));
      col += mix(SUNSET_COLOR, vec3(1.0), 0.65) * specVal;
    }
  }

  // Faint bright rim on water ripple ring crests (clamped <= 0.12)
  col += vec3(0.78, 0.85, 0.90) * rippleCrest;

  // Neutral baseline grade (exposure ~1.0, contrast +4% max)
  if (u_enableGrade > 0.5) {
    float safeContrast = clamp(u_contrast, 0.9, 1.04);
    col = (col - 0.5) * safeContrast + 0.5;
    col *= clamp(u_exposure, 0.7, 1.25);
  }

  // Threat >= 1.0 subtle cool shadow desaturation
  float threatFactor = clamp(u_threat - 1.0, 0.0, 1.0);
  if (threatFactor > 0.001) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float shadowMask = 1.0 - smoothstep(0.10, 0.48, lum);
    vec3 coolDesat = mix(col, vec3(lum) * vec3(0.88, 0.92, 0.98), 0.24);
    col = mix(col, coolDesat, threatFactor * shadowMask);
  }

  // Universal room lighting: full bright scene when ON, moody dim interior when OFF (exterior sunset stays visible)
  float roomBrightness = mix(clamp(u_lightOffDim, 0.15, 1.0), 1.0, activeLight);
  col *= roomBrightness;
  if (activeLight > 0.001) {
    col += col * FLASH_COLOR * (u_flashStrength * 0.45 * activeLight);
    col += FLASH_COLOR * (0.016 * activeLight);
  }

  // Gentle sunset glow from upper-left (0.24, 0.78), subtle bass breathing <= 6%
  vec2 sunDelta = (screenUv - vec2(0.24, 0.78)) * vec2(u_resolution.x / minDim, u_resolution.y / minDim);
  float sunGlow = exp(-dot(sunDelta, sunDelta) * 2.1) * (1.0 + 0.06 * clamp(u_bass, 0.0, 1.0));
  col += SUNSET_COLOR * sunGlow * u_sunsetStrength * (1.0 - col * 0.75);

  // Corner vignette (max darkening 0.15) + lowered Threat 2 crimson corner tint
  if (u_enableVignette > 0.5) {
    vec2 vigUv = screenUv * (1.0 - screenUv.yx);
    float cornerFactor = 1.0 - clamp(pow(clamp(vigUv.x * vigUv.y * 16.0, 0.0, 1.0), 0.65), 0.0, 1.0);
    col *= 1.0 - cornerFactor * clamp(u_vignette, 0.0, 0.15);
    if (threatFactor > 0.001) {
      col += vec3(0.14, 0.015, 0.015) * cornerFactor * threatFactor * u_threatTint * 3.0;
    }
  }

  // Subtle 24fps film grain (0.01 baseline amplitude)
  if (u_enableGrain > 0.5) {
    float grainTime = u_reducedMotion < 0.5 ? floor(u_time * 24.0) : 0.0;
    float grainNoise = hash12(gl_FragCoord.xy + vec2(grainTime * 17.13, grainTime * 31.71)) - 0.5;
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    float grainWeight = 1.0 - smoothstep(0.25, 0.92, luma) * 0.5;
    float signalBoost = 1.0 + (1.0 - clamp(u_signal, 0.0, 1.0)) * 0.4;
    col += grainNoise * u_grain * grainWeight * signalBoost;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const WALLPAPER_LANDSCAPE = '/bg/wallpaper-wide.webp';
const WALLPAPER_PORTRAIT = '/bg/wallpaper_tall.webp';

function dispatchGlEvent(ready: boolean) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('moss:gl', { detail: { ready } }));
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('RainGlassCanvas shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('RainGlassCanvas program link error:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  return program;
}

function uploadImageTexture(
  gl: WebGL2RenderingContext,
  img: HTMLImageElement,
  maxTexSize: number
): { texture: WebGLTexture; width: number; height: number } | null {
  const texture = gl.createTexture();
  if (!texture) return null;

  let source: TexImageSource = img;
  let texW = img.naturalWidth || 1672;
  let texH = img.naturalHeight || 942;

  if (texW > maxTexSize || texH > maxTexSize) {
    const scale = Math.min(maxTexSize / texW, maxTexSize / texH);
    const downW = Math.max(1, Math.floor(texW * scale));
    const downH = Math.max(1, Math.floor(texH * scale));
    const offscreen = document.createElement('canvas');
    offscreen.width = downW;
    offscreen.height = downH;
    const offCtx = offscreen.getContext('2d');
    if (offCtx) {
      offCtx.drawImage(img, 0, 0, downW, downH);
      source = offscreen;
      texW = downW;
      texH = downH;
    }
  }

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);

  return { texture, width: texW, height: texH };
}

async function loadDecodedImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  await img.decode();
  return img;
}

type NumericTuningKey = {
  [K in keyof RainTuning]: RainTuning[K] extends number ? K : never;
}[keyof RainTuning];

type BooleanTuningKey = {
  [K in keyof RainTuning]: RainTuning[K] extends boolean ? K : never;
}[keyof RainTuning];

const SLIDER_SPECS: Array<{
  key: NumericTuningKey;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'bgZoom', label: 'BG Zoom', min: 1.0, max: 1.15, step: 0.005 },
  { key: 'parallaxMax', label: 'Parallax', min: 0.0, max: 0.02, step: 0.001 },
  { key: 'tinyCellPx', label: 'Tiny Cell Px', min: 12.0, max: 60.0, step: 1.0 },
  { key: 'tinyRadiusMin', label: 'Tiny R Min', min: 0.4, max: 1.5, step: 0.05 },
  { key: 'tinyRadiusMax', label: 'Tiny R Max', min: 0.8, max: 2.5, step: 0.05 },
  { key: 'tinyDensity', label: 'Tiny Density', min: 0.0, max: 1.0, step: 0.02 },
  { key: 'smallCellPx', label: 'Small Cell Px', min: 40.0, max: 160.0, step: 2.0 },
  { key: 'smallRadiusMin', label: 'Small R Min', min: 1.0, max: 3.5, step: 0.1 },
  { key: 'smallRadiusMax', label: 'Small R Max', min: 2.0, max: 5.0, step: 0.1 },
  { key: 'smallDensity', label: 'Small Density', min: 0.0, max: 1.0, step: 0.02 },
  { key: 'creepCount', label: 'Creep Drops', min: 0, max: 8, step: 1 },
  { key: 'creepSpeedPx', label: 'Creep Speed', min: 0.5, max: 12.0, step: 0.5 },
  { key: 'refraction', label: 'Refraction', min: 0.0, max: 0.02, step: 0.001 },
  { key: 'fogLod', label: 'Frost Blur LOD', min: 0.0, max: 3.5, step: 0.05 },
  { key: 'frostAmount', label: 'Frost Grain', min: 0.0, max: 2.0, step: 0.05 },
  { key: 'dropLod', label: 'Bead LOD', min: 0.0, max: 0.5, step: 0.02 },
  { key: 'exposure', label: 'Exposure', min: 0.7, max: 1.2, step: 0.01 },
  { key: 'contrast', label: 'Contrast', min: 0.9, max: 1.04, step: 0.01 },
  { key: 'vignette', label: 'Vignette', min: 0.0, max: 0.15, step: 0.01 },
  { key: 'grain', label: 'Grain', min: 0.0, max: 0.03, step: 0.002 },
  { key: 'sunsetStrength', label: 'Sunset', min: 0.0, max: 0.2, step: 0.01 },
  { key: 'specMax', label: 'Specular Cap', min: 0.0, max: 0.25, step: 0.01 },
  { key: 'flashStrength', label: 'Light Boost', min: 0.0, max: 0.4, step: 0.01 },
  { key: 'lightOffDim', label: 'Light Off Dim', min: 0.15, max: 1.0, step: 0.02 },
  { key: 'threatTint', label: 'Threat 2 Tint', min: 0.0, max: 0.1, step: 0.005 },
  { key: 'rippleAmount', label: 'Floor Ripple', min: 0.0, max: 2.0, step: 0.05 },
  { key: 'floorTop', label: 'Floor Top', min: 0.2, max: 0.6, step: 0.01 },
];

const TOGGLE_SPECS: Array<{ key: BooleanTuningKey; label: string }> = [
  { key: 'enableBeads', label: 'Static Beads' },
  { key: 'enableCreep', label: 'Creep Drops' },
  { key: 'enableFog', label: 'Frosted Glass' },
  { key: 'enableSpecular', label: 'Specular' },
  { key: 'enableGrade', label: 'Grade' },
  { key: 'enableVignette', label: 'Vignette' },
  { key: 'enableGrain', label: 'Grain' },
  { key: 'enableFlashlight', label: 'Universal Light' },
];

function createDevTuningPanel(tuning: RainTuning): () => void {
  const root = document.createElement('div');
  root.setAttribute('data-moss-tune', '1');
  root.style.cssText = [
    'position:fixed',
    'top:34px',
    'right:12px',
    'z-index:200',
    'width:278px',
    'max-height:calc(100vh - 96px)',
    'overflow-y:auto',
    'background:rgba(11,13,11,0.92)',
    'border:1px solid rgba(143,174,121,0.55)',
    'border-radius:4px',
    'padding:10px',
    'color:#d6d2c4',
    'font-family:monospace',
    'font-size:11px',
    'pointer-events:auto',
    'box-shadow:0 12px 32px rgba(0,0,0,0.85)',
  ].join(';');

  const header = document.createElement('div');
  header.style.cssText =
    'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(77,94,69,0.5)';
  const title = document.createElement('span');
  title.textContent = 'RAIN BEAD TUNING';
  title.style.cssText = 'color:#b4d49c;font-weight:700;letter-spacing:0.06em;';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy values';
  copyBtn.style.cssText =
    'background:#1a1f1a;border:1px solid #8fae79;color:#b4d49c;padding:2px 7px;border-radius:2px;cursor:pointer;font-size:10px;';
  copyBtn.addEventListener('click', () => {
    const json = JSON.stringify(tuning, null, 2);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(json).then(
        () => {
          copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            copyBtn.textContent = 'Copy values';
          }, 1400);
        },
        () => {
          console.info('RainTuning JSON:\n', json);
        }
      );
    } else {
      console.info('RainTuning JSON:\n', json);
    }
  });
  header.appendChild(title);
  header.appendChild(copyBtn);
  root.appendChild(header);

  // Bypass checkbox
  const bypassRow = document.createElement('label');
  bypassRow.style.cssText =
    'display:flex;align-items:center;gap:6px;margin-bottom:8px;padding:4px 6px;background:rgba(201,123,43,0.14);border:1px solid rgba(201,123,43,0.45);border-radius:2px;cursor:pointer;';
  const bypassInput = document.createElement('input');
  bypassInput.type = 'checkbox';
  bypassInput.checked = tuning.bypass;
  bypassInput.addEventListener('change', () => {
    tuning.bypass = bypassInput.checked;
  });
  const bypassText = document.createElement('span');
  bypassText.textContent = 'Bypass: plain wallpaper';
  bypassRow.appendChild(bypassInput);
  bypassRow.appendChild(bypassText);
  root.appendChild(bypassRow);

  // Layer toggles grid
  const toggleGrid = document.createElement('div');
  toggleGrid.style.cssText =
    'display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid rgba(77,94,69,0.4);';
  for (const spec of TOGGLE_SPECS) {
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;align-items:center;gap:5px;cursor:pointer;font-size:10px;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = tuning[spec.key];
    cb.addEventListener('change', () => {
      tuning[spec.key] = cb.checked;
    });
    const span = document.createElement('span');
    span.textContent = spec.label;
    label.appendChild(cb);
    label.appendChild(span);
    toggleGrid.appendChild(label);
  }
  root.appendChild(toggleGrid);

  // Numeric sliders
  for (const spec of SLIDER_SPECS) {
    const row = document.createElement('div');
    row.style.cssText = 'margin-bottom:6px;';
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;margin-bottom:2px;';
    const lbl = document.createElement('span');
    lbl.textContent = spec.label;
    const val = document.createElement('span');
    val.style.color = '#8fae79';
    val.textContent = String(tuning[spec.key]);
    top.appendChild(lbl);
    top.appendChild(val);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(spec.min);
    slider.max = String(spec.max);
    slider.step = String(spec.step);
    slider.value = String(tuning[spec.key]);
    slider.style.cssText = 'width:100%;accent-color:#8fae79;cursor:pointer;';
    slider.addEventListener('input', () => {
      const next = parseFloat(slider.value);
      tuning[spec.key] = next;
      val.textContent = next.toFixed(spec.step < 0.001 ? 4 : spec.step < 0.01 ? 3 : 2);
    });

    row.appendChild(top);
    row.appendChild(slider);
    root.appendChild(row);
  }

  document.body.appendChild(root);
  return () => {
    root.remove();
  };
}

interface UniformLocations {
  u_bgZoom: WebGLUniformLocation | null;
  u_parallaxMax: WebGLUniformLocation | null;
  u_tinyCellPx: WebGLUniformLocation | null;
  u_tinyRadiusMin: WebGLUniformLocation | null;
  u_tinyRadiusMax: WebGLUniformLocation | null;
  u_tinyDensity: WebGLUniformLocation | null;
  u_smallCellPx: WebGLUniformLocation | null;
  u_smallRadiusMin: WebGLUniformLocation | null;
  u_smallRadiusMax: WebGLUniformLocation | null;
  u_smallDensity: WebGLUniformLocation | null;
  u_creepCount: WebGLUniformLocation | null;
  u_creepSpeedPx: WebGLUniformLocation | null;
  u_refraction: WebGLUniformLocation | null;
  u_fogLod: WebGLUniformLocation | null;
  u_frostAmount: WebGLUniformLocation | null;
  u_dropLod: WebGLUniformLocation | null;
  u_exposure: WebGLUniformLocation | null;
  u_contrast: WebGLUniformLocation | null;
  u_vignette: WebGLUniformLocation | null;
  u_grain: WebGLUniformLocation | null;
  u_sunsetStrength: WebGLUniformLocation | null;
  u_specMax: WebGLUniformLocation | null;
  u_flashStrength: WebGLUniformLocation | null;
  u_lightOffDim: WebGLUniformLocation | null;
  u_threatTint: WebGLUniformLocation | null;
  u_rippleAmount: WebGLUniformLocation | null;
  u_floorTop: WebGLUniformLocation | null;
  u_enableBeads: WebGLUniformLocation | null;
  u_enableCreep: WebGLUniformLocation | null;
  u_enableFog: WebGLUniformLocation | null;
  u_enableSpecular: WebGLUniformLocation | null;
  u_enableGrade: WebGLUniformLocation | null;
  u_enableVignette: WebGLUniformLocation | null;
  u_enableGrain: WebGLUniformLocation | null;
  u_enableFlashlight: WebGLUniformLocation | null;
  u_bypass: WebGLUniformLocation | null;
  u_tex: WebGLUniformLocation | null;
  u_resolution: WebGLUniformLocation | null;
  u_texResolution: WebGLUniformLocation | null;
  u_time: WebGLUniformLocation | null;
  u_mouse: WebGLUniformLocation | null;
  u_flashlight: WebGLUniformLocation | null;
  u_rain: WebGLUniformLocation | null;
  u_bass: WebGLUniformLocation | null;
  u_threat: WebGLUniformLocation | null;
  u_signal: WebGLUniformLocation | null;
  u_reducedMotion: WebGLUniformLocation | null;
  u_ripples: WebGLUniformLocation | null;
}

export default function RainGlassCanvas({
  threatLevel,
  signalIntegrity,
}: RainGlassCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tuningRef = useRef<RainTuning>({ ...DEFAULT_TUNING });
  const [unsupported, setUnsupported] = useState(false);

  const { ambientLevelsRef, flashlightOn } = useEnvironment();
  const { getAudioEnergy, signalShield } = usePlayer();

  const liveRef = useRef({
    ambientLevelsRef,
    flashlightOn,
    getAudioEnergy,
    threatLevel,
    signalIntegrity,
    signalShield,
  });

  useEffect(() => {
    liveRef.current = {
      ambientLevelsRef,
      flashlightOn,
      getAudioEnergy,
      threatLevel,
      signalIntegrity,
      signalShield,
    };
  }, [ambientLevelsRef, flashlightOn, getAudioEnergy, threatLevel, signalIntegrity, signalShield]);

  // Dev-only ?tune=1 live DOM control panel
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tune') !== '1') return;
    return createDevTuningPanel(tuningRef.current);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'default',
    });

    if (!gl) {
      console.error('RainGlassCanvas: WebGL2 is unavailable.');
      document.documentElement.dataset.mossGl = 'off';
      dispatchGlEvent(false);
      setUnsupported(true);
      return;
    }

    let disposed = false;
    let contextLost = false;
    let running = !document.hidden;
    let rafId = 0;

    let program: WebGLProgram | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let activeTexture: WebGLTexture | null = null;
    let activeImage: HTMLImageElement | null = null;
    let activeTexW = 1672;
    let activeTexH = 942;
    let maxTexSize = 4096;

    let uniforms: UniformLocations = {
      u_bgZoom: null,
      u_parallaxMax: null,
      u_tinyCellPx: null,
      u_tinyRadiusMin: null,
      u_tinyRadiusMax: null,
      u_tinyDensity: null,
      u_smallCellPx: null,
      u_smallRadiusMin: null,
      u_smallRadiusMax: null,
      u_smallDensity: null,
      u_creepCount: null,
      u_creepSpeedPx: null,
      u_refraction: null,
      u_fogLod: null,
      u_frostAmount: null,
      u_dropLod: null,
      u_exposure: null,
      u_contrast: null,
      u_vignette: null,
      u_grain: null,
      u_sunsetStrength: null,
      u_specMax: null,
      u_flashStrength: null,
      u_lightOffDim: null,
      u_threatTint: null,
      u_rippleAmount: null,
      u_floorTop: null,
      u_enableBeads: null,
      u_enableCreep: null,
      u_enableFog: null,
      u_enableSpecular: null,
      u_enableGrade: null,
      u_enableVignette: null,
      u_enableGrain: null,
      u_enableFlashlight: null,
      u_bypass: null,
      u_tex: null,
      u_resolution: null,
      u_texResolution: null,
      u_time: null,
      u_mouse: null,
      u_flashlight: null,
      u_rain: null,
      u_bass: null,
      u_threat: null,
      u_signal: null,
      u_reducedMotion: null,
      u_ripples: null,
    };

    const rippleUniformData = new Float32Array(RIPPLE_BUS_SIZE * 4);

    let loadToken = 0;
    let currentOrientation: 'portrait' | 'landscape' =
      window.innerWidth / Math.max(1, window.innerHeight) < 1 ? 'portrait' : 'landscape';
    let orientationTimer: ReturnType<typeof setTimeout> | null = null;

    let renderScale = 1.0;
    let frameCount = 0;
    let frameTimeSum = 0;
    let lastTs = 0;
    let simTime = 0;

    let targetMouseX = 0.5;
    let targetMouseY = 0.5;
    let smoothMouseX = 0.5;
    let smoothMouseY = 0.5;
    let smoothFlashlight = liveRef.current.flashlightOn ? 1 : 0;
    let smoothRain = 0;
    let smoothBass = 0;
    let smoothThreat = 0;
    let smoothSignal = 1;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isReducedMotion = reducedMotionQuery.matches;

    let firstFrameDrawn = false;
    let readyDispatched = false;
    let revealFallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width || window.innerWidth);
      const cssH = Math.max(1, rect.height || window.innerHeight);
      const dprCap = cssW < 768 ? 1.25 : 1.5;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const targetW = Math.max(1, Math.round(cssW * dpr * renderScale));
      const targetH = Math.max(1, Math.round(cssH * dpr * renderScale));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const initGlPipeline = (): boolean => {
      maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
      program = createProgram(gl, VERTEX_SHADER_SRC, FRAGMENT_SHADER_SRC);
      if (!program) return false;

      vao = gl.createVertexArray();
      if (!vao) return false;

      uniforms = {
        u_bgZoom: gl.getUniformLocation(program, 'u_bgZoom'),
        u_parallaxMax: gl.getUniformLocation(program, 'u_parallaxMax'),
        u_tinyCellPx: gl.getUniformLocation(program, 'u_tinyCellPx'),
        u_tinyRadiusMin: gl.getUniformLocation(program, 'u_tinyRadiusMin'),
        u_tinyRadiusMax: gl.getUniformLocation(program, 'u_tinyRadiusMax'),
        u_tinyDensity: gl.getUniformLocation(program, 'u_tinyDensity'),
        u_smallCellPx: gl.getUniformLocation(program, 'u_smallCellPx'),
        u_smallRadiusMin: gl.getUniformLocation(program, 'u_smallRadiusMin'),
        u_smallRadiusMax: gl.getUniformLocation(program, 'u_smallRadiusMax'),
        u_smallDensity: gl.getUniformLocation(program, 'u_smallDensity'),
        u_creepCount: gl.getUniformLocation(program, 'u_creepCount'),
        u_creepSpeedPx: gl.getUniformLocation(program, 'u_creepSpeedPx'),
        u_refraction: gl.getUniformLocation(program, 'u_refraction'),
        u_fogLod: gl.getUniformLocation(program, 'u_fogLod'),
        u_frostAmount: gl.getUniformLocation(program, 'u_frostAmount'),
        u_dropLod: gl.getUniformLocation(program, 'u_dropLod'),
        u_exposure: gl.getUniformLocation(program, 'u_exposure'),
        u_contrast: gl.getUniformLocation(program, 'u_contrast'),
        u_vignette: gl.getUniformLocation(program, 'u_vignette'),
        u_grain: gl.getUniformLocation(program, 'u_grain'),
        u_sunsetStrength: gl.getUniformLocation(program, 'u_sunsetStrength'),
        u_specMax: gl.getUniformLocation(program, 'u_specMax'),
        u_flashStrength: gl.getUniformLocation(program, 'u_flashStrength'),
        u_lightOffDim: gl.getUniformLocation(program, 'u_lightOffDim'),
        u_threatTint: gl.getUniformLocation(program, 'u_threatTint'),
        u_rippleAmount: gl.getUniformLocation(program, 'u_rippleAmount'),
        u_floorTop: gl.getUniformLocation(program, 'u_floorTop'),
        u_enableBeads: gl.getUniformLocation(program, 'u_enableBeads'),
        u_enableCreep: gl.getUniformLocation(program, 'u_enableCreep'),
        u_enableFog: gl.getUniformLocation(program, 'u_enableFog'),
        u_enableSpecular: gl.getUniformLocation(program, 'u_enableSpecular'),
        u_enableGrade: gl.getUniformLocation(program, 'u_enableGrade'),
        u_enableVignette: gl.getUniformLocation(program, 'u_enableVignette'),
        u_enableGrain: gl.getUniformLocation(program, 'u_enableGrain'),
        u_enableFlashlight: gl.getUniformLocation(program, 'u_enableFlashlight'),
        u_bypass: gl.getUniformLocation(program, 'u_bypass'),
        u_tex: gl.getUniformLocation(program, 'u_tex'),
        u_resolution: gl.getUniformLocation(program, 'u_resolution'),
        u_texResolution: gl.getUniformLocation(program, 'u_texResolution'),
        u_time: gl.getUniformLocation(program, 'u_time'),
        u_mouse: gl.getUniformLocation(program, 'u_mouse'),
        u_flashlight: gl.getUniformLocation(program, 'u_flashlight'),
        u_rain: gl.getUniformLocation(program, 'u_rain'),
        u_bass: gl.getUniformLocation(program, 'u_bass'),
        u_threat: gl.getUniformLocation(program, 'u_threat'),
        u_signal: gl.getUniformLocation(program, 'u_signal'),
        u_reducedMotion: gl.getUniformLocation(program, 'u_reducedMotion'),
        u_ripples:
          gl.getUniformLocation(program, 'u_ripples[0]') ??
          gl.getUniformLocation(program, 'u_ripples'),
      };

      return true;
    };

    if (!initGlPipeline()) {
      document.documentElement.dataset.mossGl = 'off';
      dispatchGlEvent(false);
      setUnsupported(true);
      return;
    }

    const requestWallpaper = async (orientation: 'portrait' | 'landscape') => {
      const token = ++loadToken;
      const src = orientation === 'portrait' ? WALLPAPER_PORTRAIT : WALLPAPER_LANDSCAPE;

      try {
        const img = await loadDecodedImage(src);
        if (disposed || token !== loadToken) return;

        activeImage = img;
        if (contextLost) return;

        const uploaded = uploadImageTexture(gl, img, maxTexSize);
        if (!uploaded) return;

        const prevTex = activeTexture;
        activeTexture = uploaded.texture;
        activeTexW = uploaded.width;
        activeTexH = uploaded.height;
        if (prevTex) {
          gl.deleteTexture(prevTex);
        }
      } catch (err) {
        if (!disposed && token === loadToken) {
          console.error('RainGlassCanvas failed to load wallpaper:', err);
        }
      }
    };

    const markGlReady = () => {
      if (disposed || readyDispatched) return;
      readyDispatched = true;
      if (revealFallbackTimer) {
        clearTimeout(revealFallbackTimer);
        revealFallbackTimer = null;
      }
      document.documentElement.dataset.mossGl = 'ready';
      dispatchGlEvent(true);
    };

    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName === 'opacity' && firstFrameDrawn) {
        markGlReady();
      }
    };
    canvas.addEventListener('transitionend', onTransitionEnd);

    const onPointerMove = (e: PointerEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      targetMouseX = Math.max(0, Math.min(1, e.clientX / w));
      targetMouseY = Math.max(0, Math.min(1, 1 - e.clientY / h));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);

    const drawFrame = (ts: number) => {
      if (disposed || contextLost || !running) return;

      const rawDt = lastTs > 0 ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      const dt = Math.min(0.1, Math.max(0.0001, rawDt));

      frameCount += 1;
      frameTimeSum += rawDt * 1000;
      if (frameCount >= 90) {
        const avgMs = frameTimeSum / frameCount;
        frameCount = 0;
        frameTimeSum = 0;
        if (avgMs > 20 && renderScale > 0.6) {
          renderScale = Math.max(0.6, Math.round((renderScale - 0.25) * 100) / 100);
          console.info(
            `RainGlassCanvas: average frame ${avgMs.toFixed(1)}ms > 20ms; stepping renderScale to ${renderScale}`
          );
          syncCanvasSize();
        }
      }

      if (!isReducedMotion) {
        simTime += dt;
      }

      const {
        ambientLevelsRef: ambRef,
        flashlightOn: flashOn,
        getAudioEnergy: getEnergy,
        threatLevel: threat,
        signalIntegrity: integrity,
        signalShield: shield,
      } = liveRef.current;

      const ambient = ambRef.current;
      const targetRain = ambient.isMuted ? 0 : Math.max(0, Math.min(1, ambient.levels.rain));
      const targetFlash = flashOn ? 1 : 0;
      const targetThreat = shield ? 0 : Math.max(0, Math.min(2, threat));
      const targetSignal = shield ? 1 : Math.max(0, Math.min(1, integrity / 100));
      const targetBass = Math.max(0, Math.min(1, getEnergy().bass));

      const mouseEase = 1 - Math.exp(-dt * 12);
      smoothMouseX += (targetMouseX - smoothMouseX) * mouseEase;
      smoothMouseY += (targetMouseY - smoothMouseY) * mouseEase;

      const flashEase = 1 - Math.exp(-dt * 10);
      smoothFlashlight += (targetFlash - smoothFlashlight) * flashEase;

      const rainEase = 1 - Math.exp(-dt * 6);
      smoothRain += (targetRain - smoothRain) * rainEase;

      const bassRate = targetBass > smoothBass ? 18 : 3.2;
      smoothBass += (targetBass - smoothBass) * (1 - Math.exp(-dt * bassRate));

      const threatEase = 1 - Math.exp(-dt * 3.5);
      smoothThreat += (targetThreat - smoothThreat) * threatEase;

      const signalEase = 1 - Math.exp(-dt * 5);
      smoothSignal += (targetSignal - smoothSignal) * signalEase;

      if (program && vao && activeTexture) {
        const t = tuningRef.current;
        syncCanvasSize();
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(program);
        gl.bindVertexArray(vao);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, activeTexture);

        if (uniforms.u_bgZoom) gl.uniform1f(uniforms.u_bgZoom, t.bgZoom);
        if (uniforms.u_parallaxMax) gl.uniform1f(uniforms.u_parallaxMax, t.parallaxMax);
        if (uniforms.u_tinyCellPx) gl.uniform1f(uniforms.u_tinyCellPx, t.tinyCellPx);
        if (uniforms.u_tinyRadiusMin) gl.uniform1f(uniforms.u_tinyRadiusMin, t.tinyRadiusMin);
        if (uniforms.u_tinyRadiusMax) gl.uniform1f(uniforms.u_tinyRadiusMax, t.tinyRadiusMax);
        if (uniforms.u_tinyDensity) gl.uniform1f(uniforms.u_tinyDensity, t.tinyDensity);
        if (uniforms.u_smallCellPx) gl.uniform1f(uniforms.u_smallCellPx, t.smallCellPx);
        if (uniforms.u_smallRadiusMin) gl.uniform1f(uniforms.u_smallRadiusMin, t.smallRadiusMin);
        if (uniforms.u_smallRadiusMax) gl.uniform1f(uniforms.u_smallRadiusMax, t.smallRadiusMax);
        if (uniforms.u_smallDensity) gl.uniform1f(uniforms.u_smallDensity, t.smallDensity);
        if (uniforms.u_creepCount) gl.uniform1f(uniforms.u_creepCount, t.creepCount);
        if (uniforms.u_creepSpeedPx) gl.uniform1f(uniforms.u_creepSpeedPx, t.creepSpeedPx);
        if (uniforms.u_refraction) gl.uniform1f(uniforms.u_refraction, t.refraction);
        if (uniforms.u_fogLod) gl.uniform1f(uniforms.u_fogLod, t.fogLod);
        if (uniforms.u_frostAmount) gl.uniform1f(uniforms.u_frostAmount, t.frostAmount);
        if (uniforms.u_dropLod) gl.uniform1f(uniforms.u_dropLod, t.dropLod);
        if (uniforms.u_exposure) gl.uniform1f(uniforms.u_exposure, t.exposure);
        if (uniforms.u_contrast) gl.uniform1f(uniforms.u_contrast, t.contrast);
        if (uniforms.u_vignette) gl.uniform1f(uniforms.u_vignette, t.vignette);
        if (uniforms.u_grain) gl.uniform1f(uniforms.u_grain, t.grain);
        if (uniforms.u_sunsetStrength) gl.uniform1f(uniforms.u_sunsetStrength, t.sunsetStrength);
        if (uniforms.u_specMax) gl.uniform1f(uniforms.u_specMax, t.specMax);
        if (uniforms.u_flashStrength) gl.uniform1f(uniforms.u_flashStrength, t.flashStrength);
        if (uniforms.u_lightOffDim) gl.uniform1f(uniforms.u_lightOffDim, t.lightOffDim);
        if (uniforms.u_threatTint) gl.uniform1f(uniforms.u_threatTint, t.threatTint);
        if (uniforms.u_rippleAmount) gl.uniform1f(uniforms.u_rippleAmount, t.rippleAmount);
        if (uniforms.u_floorTop) gl.uniform1f(uniforms.u_floorTop, t.floorTop);

        if (uniforms.u_enableBeads) gl.uniform1f(uniforms.u_enableBeads, t.enableBeads ? 1 : 0);
        if (uniforms.u_enableCreep) gl.uniform1f(uniforms.u_enableCreep, t.enableCreep ? 1 : 0);
        if (uniforms.u_enableFog) gl.uniform1f(uniforms.u_enableFog, t.enableFog ? 1 : 0);
        if (uniforms.u_enableSpecular) gl.uniform1f(uniforms.u_enableSpecular, t.enableSpecular ? 1 : 0);
        if (uniforms.u_enableGrade) gl.uniform1f(uniforms.u_enableGrade, t.enableGrade ? 1 : 0);
        if (uniforms.u_enableVignette) gl.uniform1f(uniforms.u_enableVignette, t.enableVignette ? 1 : 0);
        if (uniforms.u_enableGrain) gl.uniform1f(uniforms.u_enableGrain, t.enableGrain ? 1 : 0);
        if (uniforms.u_enableFlashlight) gl.uniform1f(uniforms.u_enableFlashlight, t.enableFlashlight ? 1 : 0);
        if (uniforms.u_bypass) gl.uniform1f(uniforms.u_bypass, t.bypass ? 1 : 0);

        if (uniforms.u_tex) gl.uniform1i(uniforms.u_tex, 0);
        if (uniforms.u_resolution) gl.uniform2f(uniforms.u_resolution, canvas.width, canvas.height);
        if (uniforms.u_texResolution) gl.uniform2f(uniforms.u_texResolution, activeTexW, activeTexH);
        if (uniforms.u_time) gl.uniform1f(uniforms.u_time, simTime);
        if (uniforms.u_mouse) gl.uniform2f(uniforms.u_mouse, smoothMouseX, smoothMouseY);
        if (uniforms.u_flashlight) gl.uniform1f(uniforms.u_flashlight, smoothFlashlight);
        if (uniforms.u_rain) gl.uniform1f(uniforms.u_rain, smoothRain);
        if (uniforms.u_bass) gl.uniform1f(uniforms.u_bass, smoothBass);
        if (uniforms.u_threat) gl.uniform1f(uniforms.u_threat, smoothThreat);
        if (uniforms.u_signal) gl.uniform1f(uniforms.u_signal, smoothSignal);
        if (uniforms.u_reducedMotion) gl.uniform1f(uniforms.u_reducedMotion, isReducedMotion ? 1.0 : 0.0);
        if (uniforms.u_ripples) {
          fillUniform(rippleUniformData, performance.now() / 1000);
          gl.uniform4fv(uniforms.u_ripples, rippleUniformData);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);

        if (!firstFrameDrawn) {
          firstFrameDrawn = true;
          canvas.classList.remove('opacity-0');
          canvas.classList.add('opacity-100');
          revealFallbackTimer = setTimeout(markGlReady, 600);
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      syncCanvasSize();

      const nextOrientation: 'portrait' | 'landscape' =
        window.innerWidth / Math.max(1, window.innerHeight) < 1 ? 'portrait' : 'landscape';

      if (nextOrientation !== currentOrientation) {
        if (orientationTimer) clearTimeout(orientationTimer);
        orientationTimer = setTimeout(() => {
          if (disposed) return;
          currentOrientation = nextOrientation;
          void requestWallpaper(nextOrientation);
        }, 150);
      }
    });
    ro.observe(canvas);

    const onVisibilityChange = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(rafId);
        lastTs = 0;
      } else {
        running = true;
        lastTs = 0;
        cancelAnimationFrame(rafId);
        if (!contextLost && !disposed) {
          rafId = requestAnimationFrame(drawFrame);
        }
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
      activeTexture = null;
      program = null;
      vao = null;
      document.documentElement.dataset.mossGl = 'lost';
      dispatchGlEvent(false);
    };

    const onContextRestored = () => {
      if (disposed) return;
      contextLost = false;
      if (!initGlPipeline()) {
        document.documentElement.dataset.mossGl = 'off';
        dispatchGlEvent(false);
        setUnsupported(true);
        return;
      }
      if (activeImage) {
        const uploaded = uploadImageTexture(gl, activeImage, maxTexSize);
        if (uploaded) {
          activeTexture = uploaded.texture;
          activeTexW = uploaded.width;
          activeTexH = uploaded.height;
        }
      }
      if (running) {
        lastTs = 0;
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    syncCanvasSize();
    void requestWallpaper(currentOrientation);
    if (running) {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      disposed = true;
      loadToken += 1;
      cancelAnimationFrame(rafId);
      if (orientationTimer) clearTimeout(orientationTimer);
      if (revealFallbackTimer) clearTimeout(revealFallbackTimer);

      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('transitionend', onTransitionEnd);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      if (activeTexture) {
        gl.deleteTexture(activeTexture);
        activeTexture = null;
      }
      if (vao) {
        gl.deleteVertexArray(vao);
        vao = null;
      }
      if (program) {
        gl.deleteProgram(program);
        program = null;
      }
    };
  }, []);

  if (unsupported) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none w-full h-full block opacity-0 transition-opacity duration-500"
    />
  );
}
