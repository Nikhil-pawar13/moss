export const RIPPLE_BUS_SIZE = 32;
export const RIPPLE_TTL_SEC = 0.85;

interface RippleEventSlot {
  x: number;
  y: number;
  t0: number;
  strength: number;
}

const ringBuffer: RippleEventSlot[] = Array.from({ length: RIPPLE_BUS_SIZE }, () => ({
  x: 0,
  y: 0,
  t0: -100,
  strength: 0,
}));

let writeHead = 0;

/**
 * Push a hit-linked water ripple event into the 32-slot ring buffer.
 * Coordinates are normalized [0, 1] with y measured from the bottom edge.
 */
export function pushRipple(x: number, yFromBottom: number, t0Sec: number, strength: number): void {
  const slot = ringBuffer[writeHead];
  slot.x = x;
  slot.y = yFromBottom;
  slot.t0 = t0Sec;
  slot.strength = strength;
  writeHead = (writeHead + 1) % RIPPLE_BUS_SIZE;
}

/**
 * Fill a 128-float (vec4[32]) uniform array with [x, y, ageSec, strength] per slot.
 * Zero per-call allocations; expired or unused slots emit strength = 0.
 */
export function fillUniform(out: Float32Array, nowSec: number): void {
  const limit = Math.min(RIPPLE_BUS_SIZE, Math.floor(out.length / 4));
  for (let i = 0; i < limit; i++) {
    const slot = ringBuffer[i];
    const base = i * 4;
    const age = nowSec - slot.t0;
    if (slot.strength <= 0 || age < 0 || age > RIPPLE_TTL_SEC) {
      out[base] = 0;
      out[base + 1] = 0;
      out[base + 2] = 0;
      out[base + 3] = 0;
    } else {
      out[base] = slot.x;
      out[base + 1] = slot.y;
      out[base + 2] = age;
      out[base + 3] = slot.strength;
    }
  }
}
