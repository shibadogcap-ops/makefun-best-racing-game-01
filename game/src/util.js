// Small shared helpers: clamping, wrapping, and deterministic randomness.
// The game never touches Math.random() for anything a screenshot depends on —
// decor uses hashRand (stable per index) and shots use mulberry32(seed).

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a, b, t) => a + (b - a) * t;

// Signed shortest distance from a to b on a loop of length len, in (-len/2, len/2].
export function wrapDist(d, len) {
  d %= len;
  if (d > len / 2) d -= len;
  else if (d < -len / 2) d += len;
  return d;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Deterministic PRNG for screenshot staging (seeded via ?seed=N).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable pseudo-random in [0,1) for a given integer index — used for grass
// texture and decoration placement so the world looks identical every load.
export function hashRand(i, salt = 0) {
  let h = (Math.imul(i, 374761393) + Math.imul(salt, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
