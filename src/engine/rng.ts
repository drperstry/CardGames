/**
 * Deterministic, seedable PRNG. Engines must never call Math.random directly: the host owns the
 * seed so a round can be replayed and audited.
 *
 * Two kinds of seed:
 * - a 32-bit number (tests, replays): mulberry32, exactly as before;
 * - a secret string (real tables: 128 random bits from the host's CSPRNG, see net/secrets.ts):
 *   hashed into sfc32's 128-bit state. A 32-bit seed can be brute-forced from one's own hand in
 *   minutes (then every hand of the match is known); 2^128 cannot.
 */
export type Rng = () => number;
export type Seed = number | string;

/** Normalize a seed as given to an engine's `init`. */
export const normSeed = (seed: Seed): Seed => (typeof seed === 'number' ? seed >>> 0 : seed);

/**
 * Derive a sub-seed (a round, a redeal…). For numeric seeds this is `(seed ^ t1 ^ t2 …) >>> 0`, the
 * derivation the engines have always used; for string seeds the terms are appended, keeping all 128 bits.
 */
export function mixSeed(seed: Seed, ...terms: number[]): Seed {
  if (typeof seed === 'number') return terms.reduce((a, t) => a ^ t, seed) >>> 0;
  return `${seed}|${terms.map((t) => (t >>> 0).toString(16)).join('.')}`;
}

export function createRng(seed: Seed): Rng {
  return typeof seed === 'number' ? mulberry32(seed) : sfc32(...cyrb128(seed));
}

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 128-bit string hash (four 32-bit words) used to key sfc32. */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32: small fast counting PRNG with a 128-bit state. */
function sfc32(a: number, b: number, c: number, d: number): Rng {
  const rng = () => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 15; i++) rng(); // mix the hashed key
  return rng;
}

/** Fisher–Yates shuffle; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Derive a fresh 32-bit seed from an rng (used to chain round seeds). */
export function nextSeed(rng: Rng): number {
  return Math.floor(rng() * 4294967296) >>> 0;
}
