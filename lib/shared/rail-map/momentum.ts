// A map's pan momentum (ui-jobs 997, the Liquity V2 one map): a flick's
// release velocity from the last pointer samples, a coast that slows by a
// fixed factor per 16 ms frame whatever the screen's rate, and a rubber band
// at the edges that resists a drag past them and springs back to the edge.
// Units are CSS pixels and milliseconds. Pure, and imports nothing.

/** The constants: the window the release velocity is read over, the decay
 *  per 16 ms frame, the slowest release that coasts and the speed a coast
 *  stops at (px/ms), the rubber band's resistance, and the edge spring's
 *  stiffness (per ms², critically damped). */
export const MOMENTUM = {
  window: 90,
  decay: 0.95,
  frame: 16,
  minSpeed: 0.25,
  stopSpeed: 0.02,
  rubber: 0.55,
  stiffness: 0.00025,
  /** The longest frame a step takes, so a stalled tab does not jump. */
  maxDt: 64,
} as const;

export interface MomentumSample {
  t: number;
  x: number;
  y: number;
}

/** At most this many samples are kept. */
const KEEP = 12;

/** `samples` with one more, the oldest dropped past KEEP. */
export function momentumPush(samples: readonly MomentumSample[], s: MomentumSample): MomentumSample[] {
  const out = [...samples, s];
  return out.length > KEEP ? out.slice(out.length - KEEP) : out;
}

/** The velocity at release (px/ms): the move over the samples within
 *  `window` ms of the last one. Zero where the finger rested longer than the
 *  window before `release`, or with fewer than two samples in it. */
export function momentumVelocity(
  samples: readonly MomentumSample[],
  release: number,
  window: number = MOMENTUM.window,
): { vx: number; vy: number } {
  const last = samples[samples.length - 1];
  if (!last || release - last.t > window) return { vx: 0, vy: 0 };
  const recent = samples.filter((s) => last.t - s.t <= window);
  const first = recent[0];
  const dt = last.t - first.t;
  if (recent.length < 2 || dt <= 0) return { vx: 0, vy: 0 };
  return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
}

/** A velocity after `dt` ms of coasting: `decay` per 16 ms frame. */
export const momentumDecay = (v: number, dt: number): number => v * MOMENTUM.decay ** (dt / MOMENTUM.frame);

/** Whether a release this fast coasts. */
export const momentumCoasts = (vx: number, vy: number): boolean => Math.hypot(vx, vy) >= MOMENTUM.minSpeed;

/** A drag `over` px past an edge, drawn with resistance: it grows more
 *  slowly the further it goes and never reaches `dim` (the surface's size
 *  on that axis). Signed as `over`. */
export function momentumRubber(over: number, dim: number): number {
  if (over === 0 || dim <= 0) return 0;
  const a = Math.abs(over);
  const r = (1 - 1 / ((a * MOMENTUM.rubber) / dim + 1)) * dim;
  return Math.sign(over) * r;
}

/** A position held to [min, max] with the rubber band past each end. */
export function momentumBand(x: number, min: number, max: number, dim: number): number {
  if (x < min) return min + momentumRubber(x - min, dim);
  if (x > max) return max + momentumRubber(x - max, dim);
  return x;
}

export interface MomentumAxis {
  x: number;
  v: number;
}

/** One axis of a coast over `dt` ms, kept to [min, max]: inside, it moves
 *  and decays; past an end, a critically damped spring pulls it back to the
 *  end. `done` once it is inside and slower than the stop speed. */
export function momentumAxisStep(
  a: MomentumAxis,
  dt: number,
  min: number,
  max: number,
): MomentumAxis & { done: boolean } {
  const step = Math.min(dt, MOMENTUM.maxDt);
  const edge = a.x < min ? min : a.x > max ? max : null;
  if (edge == null) {
    const x = a.x + a.v * step;
    const v = momentumDecay(a.v, step);
    const inside = x >= min && x <= max;
    if (inside && Math.abs(v) < MOMENTUM.stopSpeed) return { x, v: 0, done: true };
    return { x, v, done: false };
  }
  const k = MOMENTUM.stiffness;
  const c = 2 * Math.sqrt(k);
  // Small sub-steps keep the spring stable on a long frame.
  let x = a.x;
  let v = a.v;
  for (let left = step; left > 0; left -= 4) {
    const h = Math.min(4, left);
    v += (-k * (x - edge) - c * v) * h;
    x += v * h;
  }
  if (Math.abs(x - edge) < 0.5 && Math.abs(v) < MOMENTUM.stopSpeed) return { x: edge, v: 0, done: true };
  return { x, v, done: false };
}
