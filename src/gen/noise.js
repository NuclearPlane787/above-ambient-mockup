// Seeded value noise from integer hashing. No Math.random, no trig: the same bits in every engine.
export function hash(ix, iy, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// -1..1, smooth, one bump per unit
export function noise2(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x, y, seed, octaves = 3) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise2(x, y, seed + i * 17); t += a; a *= 0.5;
    const nx = x * 1.6 + y * 1.2 + 13.7; y = y * 1.6 - x * 1.2 + 7.3; x = nx;   // turn each octave, so no grid shows
  }
  return s / t;
}
// 0..1, sharp crests
export function ridged(x, y, seed, octaves = 3) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x, y, seed + i * 31)); s += a * n * n; t += a; a *= 0.5;
    const nx = x * 1.6 + y * 1.2 + 3.1; y = y * 1.6 - x * 1.2 + 9.2; x = nx;
  }
  return s / t;
}
export const hashText = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h; };
