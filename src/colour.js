// What the ground looks like: snow, frost and plants follow temperature and slope; rock and soil follow the geology.
import { HALF_M, LAPSE_C_PER_M } from './constants.js';
import { climateField } from './climate.js';
import { noise2, fbm } from './gen/noise.js';
import { fillPolygon } from './gen/raster.js';

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
// ground, second ground, bare rock, trees (0..1), how much snow the air has to give (0..1)
export const BIOMES = {
  pine_valley:  { name: 'Snowy pine valley', a: hex('#7d7a66'), b: hex('#62684f'), rock: hex('#77757a'), trees: 1, snow: 1 },
  gold_grass:   { name: 'Dry golden grassland', a: hex('#cfa64f'), b: hex('#b8893f'), rock: hex('#a08a6c'), trees: 0.05, snow: 1 },
  green_cliffs: { name: 'Green cliff coast', a: hex('#5f9a45'), b: hex('#47803f'), rock: hex('#b4aca0'), trees: 0.3, snow: 1 },
  black_shore:  { name: 'Coastal plain, black beaches', a: hex('#8a9166'), b: hex('#776f55'), rock: hex('#5b585c'), trees: 0.03, snow: 1 },
  blue_ice:     { name: 'Ice and dark rock', a: hex('#4a4b52'), b: hex('#3a3b44'), rock: hex('#33343c'), trees: 0, snow: 0.75 },
  cold_desert:  { name: 'Cold desert', a: hex('#c9b08c'), b: hex('#b39a7c'), rock: hex('#a8917c'), trees: 0, snow: 0.16 },
};
// ground colour, how strongly it tints soil (s) and bare rock (r), and how far it shows through snow (w)
export const GEOLOGY = {
  forest: { name: 'Timber forest', c: hex('#42563c'), s: 0.3, r: 0, w: 0 },
  alluvium: { name: 'River and lake beds', c: hex('#b39d78'), s: 0.45, r: 0.2, w: 0.1 },
  limestone: { name: 'Limestone', c: hex('#ded7c2'), s: 0.25, r: 0.9, w: 0 },
  volcanic: { name: 'Old lava', c: hex('#3f3835'), s: 0.55, r: 0.9, w: 0.3 },
  iron_hill: { name: 'Iron hill', c: hex('#a8452a'), s: 0.75, r: 0.9, w: 0.55 },
  coal_measures: { name: 'Coal measures', c: hex('#4a4a4c'), s: 0.35, r: 0.8, w: 0.1 },
  old_seabed: { name: 'Old seabed', c: hex('#8d7089'), s: 0.35, r: 0.8, w: 0.1 },
  dark_belt: { name: 'Dark rock belt', c: hex('#2c3029'), s: 0.6, r: 0.95, w: 0.35 },
  basin_beds: { name: 'Basin beds', c: hex('#c8a75f'), s: 0.0, r: 0.3, w: 0 },
  salt_dome: { name: 'Salt', c: hex('#f1ebe6'), s: 0.85, r: 0.9, w: 0 },
  salt_flat: { name: 'Salt flats', c: hex('#efe6da'), s: 0.9, r: 0.6, w: 0 },
  red_soil: { name: 'Red soil', c: hex('#b9512c'), s: 0.8, r: 0.5, w: 0.1 },
  limestone_granite_contact: { name: 'Limestone meets granite', c: hex('#b49aa8'), s: 0.3, r: 0.8, w: 0 },
  granite: { name: 'Granite', c: hex('#a3938f'), s: 0.12, r: 0.85, w: 0 },
  dry_lake: { name: 'Dry lake bed', c: hex('#f3efe2'), s: 0.95, r: 0.9, w: 0 },
  quartz_veins: { name: 'Quartz veins', c: hex('#efeaf0'), s: 0.35, r: 0.75, w: 0 },
  black_sand: { name: 'Black sand', c: hex('#24252a'), s: 0.92, r: 0.8, w: 0.3 },
};
const GK = Object.keys(GEOLOGY);
const st = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };

// The kind of rock at a point and how much of it shows: { kind, w }, with wavering, fading edges
export function geologyField(L) {
  const cell = 16, n = 505, g = new Uint8Array(n * n), cov = new Float32Array(n * n), m = new Float32Array(n * n), t = new Float32Array(n * n), R = 3;
  for (const q of L.geology || []) {
    const k = GK.indexOf(q.kind) + 1; if (!k || !(q.polygon?.length > 2)) continue;
    m.fill(0); fillPolygon(q.polygon, n, cell, (i) => { m[i] = 1; });
    for (let pass = 0; pass < 2; pass++) { const st = pass ? n : 1, ln = pass ? 1 : n; for (let a = 0; a < n; a++) { let s = 0; const at = (b) => m[a * ln + Math.min(n - 1, Math.max(0, b)) * st]; for (let b = -R; b <= R; b++) s += at(b); for (let b = 0; b < n; b++) { t[a * ln + b * st] = s / (2 * R + 1); s += at(b + R + 1) - at(b - R); } } m.set(t); }
    for (let i = 0; i < m.length; i++) if (m[i] > 0.02 && m[i] >= cov[i] - 0.001) { cov[i] = m[i]; g[i] = k; }
  }
  const o = { kind: null, w: 0 };
  return (x, y) => {
    const e = noise2(x / 34, y / 34, 502), a = x + 50 * noise2(x / 120, y / 120, 501) + 14 * e, b = y + 50 * noise2(x / 120, y / 120, 503) + 14 * e;
    const c = Math.round((a + HALF_M) / cell), r = Math.round((HALF_M - b) / cell); o.kind = null; o.w = 0;
    if (c < 0 || r < 0 || c >= n || r >= n) return o; const i = r * n + c; if (g[i]) { o.kind = GK[g[i] - 1]; o.w = st(0.2, 0.75, cov[i] + 0.22 * e); } return o;
  };
}
// Shares and look of the ground at one point. slope is a tangent. Used for the map, and for where 3D trees stand.
export function groundSampler(L) {
  const F = climateField(L), G = geologyField(L), B = F.regions.map((r) => BIOMES[r.biome] || BIOMES.gold_grass), o = { c: [0, 0, 0], snow: 0, trees: 0, mean: 0, rock: 0, geo: null };
  return (x, y, h, slope) => {
    const m = F.sample(x, y), mean = m.mean - LAPSE_C_PER_M * (h - m.ref), fine = 1.5 * fbm((x * 0.8 + y * 0.6) / 40, (y * 0.8 - x * 0.6) / 40, 612, 3), wx = 70 * noise2(x / 90, y / 90, 613) + 18 * fine, wy = 70 * noise2(x / 90, y / 90, 614) - 18 * fine, big = fbm((x + wx) / 300, (y + wy) / 300, 611, 3);
    let r = 0, g = 0, b = 0, rr = 0, rg = 0, rb = 0, trees = 0, wet = 0; const v = Math.min(1, Math.max(0, 0.5 + big * 0.9));
    for (let i = 0; i < B.length; i++) {
      const w = m.w[i]; if (w < 0.002) continue; const q = B[i];
      r += w * (q.a[0] + (q.b[0] - q.a[0]) * v); g += w * (q.a[1] + (q.b[1] - q.a[1]) * v); b += w * (q.a[2] + (q.b[2] - q.a[2]) * v);
      rr += w * q.rock[0]; rg += w * q.rock[1]; rb += w * q.rock[2]; trees += w * q.trees; wet += w * q.snow;
    }
    const gf = G(x, y), gw = gf.w, gk = gw > 0.5 ? gf.kind : null, ge = gf.kind && GEOLOGY[gf.kind], patch = 0.72 + 0.4 * v; let through = 0;
    if (ge) { const s = Math.min(1, ge.s * gw * patch), k = ge.r * gw; r += (ge.c[0] - r) * s; g += (ge.c[1] - g) * s; b += (ge.c[2] - b) * s; rr += (ge.c[0] - rr) * k; rg += (ge.c[1] - rg) * k; rb += (ge.c[2] - rb) * k; through = ge.w * gw * patch; }
    const rock = st(0.55, 0.95, slope + fine * 0.12);
    // trees: not on steep, bare or very cold ground; the forest beds are thick with them
    let T = trees * st(-17.5, -13, mean) * st(0.78, 0.5, slope) * st(-0.25, 0.2, big + (gk === 'forest' ? 0.6 : 0) + 0.05);
    if (gk === 'forest') T = Math.max(T, 0.95 * st(0.85, 0.6, slope)); else if (gk && gk !== 'granite' && gk !== 'limestone' && gk !== 'coal_measures') T *= 0.25;
    r += (rr - r) * rock; g += (rg - g) * rock; b += (rb - b) * rock;
    if (T > 0) { const k = 0.82 * T * (1 - rock) * (0.75 + 0.25 * fine); r += (38 - r) * k; g += (58 - g) * k; b += (46 - b) * k; }
    let snow = wet * st(1.5, -5.5, mean + big * 2.5) * (1 - 0.9 * st(0.7, 1.08, slope + fine * 0.14)) * (1 - through) * (1 - 0.72 * T);
    if (wet < 0.4) snow *= st(-0.1, 0.45, big + fine * 0.2) * 2.4; snow = Math.min(1, snow);
    r += (228 - r) * snow; g += (234 - g) * snow; b += (242 - b) * snow;
    const j = 1 + fine * 0.05; o.c[0] = r * j; o.c[1] = g * j; o.c[2] = b * j; o.snow = snow; o.trees = T; o.mean = mean; o.rock = rock; o.geo = gk;
    return o;
  };
}
export function paint(L, world, { shade = true, water = true } = {}) {
  const { n, step, h, waterKind, waterLevel, frozen, ice } = world, out = new Uint8ClampedArray(n * n * 4), at = groundSampler(L);
  const lx = -0.55, ly = 0.55, lz = 0.63;                              // light from the north-west
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, x = c * step - HALF_M, y = HALF_M - r * step, k = i * 4;
    const w = c ? i - 1 : i, e = c < n - 1 ? i + 1 : i, no = r ? i - n : i, so = r < n - 1 ? i + n : i;
    const H = (j) => water && waterKind[j] ? waterLevel[j] : h[j];
    const gx = (H(e) - H(w)) / ((e - w) * step), gy = (H(no) - H(so)) / ((so - no) / n * step), slope = Math.sqrt(gx * gx + gy * gy);
    let R, G, B;
    if (water && waterKind[i]) {
      const d = waterLevel[i] - h[i];
      if (frozen[i]) { const q = noise2(x / 60, y / 60, 21) * 7 + fbm(x / 240, y / 240, 22, 3) * 16, cr = Math.abs(noise2(x / 130, y / 130, 23)) < 0.025 ? 18 : 0; R = 196 + q - cr; G = 217 + q - cr; B = 229 + q * 0.6 - cr * 0.5; } else { const t = 1 - 1 / (1 + d / 9); R = 92 - 76 * t; G = 150 - 100 * t; B = 158 - 70 * t; }
    } else {
      const o = at(x, y, h[i], slope); R = o.c[0]; G = o.c[1]; B = o.c[2];
      if (ice[i]) { const q = Math.min(1, slope * 1.1) - 0.02 + 0.3 * fbm(x / 130, y / 60, 24, 3); const t = Math.min(1, Math.max(0, q)); R = 232 - 128 * t; G = 240 - 74 * t; B = 244 - 24 * t; }
    }
    if (shade) {
      const z = 1.6, l = Math.sqrt(gx * gx * z * z + gy * gy * z * z + 1), s = (-gx * z * lx - gy * z * ly + lz) / l, q = 0.42 + 0.92 * Math.max(0, s);
      R = R * q * (s < 0.5 ? 0.97 : 1); G *= q; B = B * q + (s < 0.6 ? (0.6 - s) * 14 : 0);
    }
    out[k] = R; out[k + 1] = G; out[k + 2] = B; out[k + 3] = 255;
  }
  return out;
}
