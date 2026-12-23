// The sky and the light of the hour. Every frame it sets all of light.U from sun.js; the dome (one triangle behind everything)
// draws the sky's own colour, the sun, the moon with its phase, thin high clouds, the Milky Way and a faint aurora; the stars are points.
// weather.js bends the light afterwards, and the dome through `air`.
import * as THREE from '../../vendor/three.module.js';
import { hash } from '../gen/noise.js';
import { LIGHT_GLSL } from './light.js';
import { lightAt, newLight, starTurn, moonAt, cloudsAt, newClouds, smooth, LATITUDE, MOON_LIT } from './sun.js';
import { windAt } from '../climate.js';

const RAD = Math.PI / 180, STARS = 2200, FAINT = 1500;               // the faint ones show only on a very cold, still night
const SUN_R = 0.0072, MOON_R = 0.0112;                               // radians: half as wide again as the real sun, two and a half times the moon

// 256 x 256 soft noise that joins up with itself: r broad, g finer. Cheaper in the shader than sums.
export function noiseTexture(seed = 40) {
  const N = 256, px = new Uint8Array(N * N * 4), layer = (k, first, n, fall) => {
    const sum = new Float32Array(N * N); let amp = 1, lo = 1e9, hi = -1e9;
    for (let o = 0, p = first; o < n && p <= N; o++, p *= 2, amp *= fall) {
      const g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = hash(i % p, (i / p) | 0, seed + k * 50 + o);
      for (let y = 0; y < N; y++) { const fy = y / N * p, iy = fy | 0, v = fy - iy, V = v * v * (3 - 2 * v), a = iy * p, b = (iy + 1) % p * p; for (let x = 0; x < N; x++) { const fx = x / N * p, ix = fx | 0, u = fx - ix, U = u * u * (3 - 2 * u), jx = (ix + 1) % p; sum[y * N + x] += amp * ((g[a + ix] * (1 - U) + g[a + jx] * U) * (1 - V) + (g[b + ix] * (1 - U) + g[b + jx] * U) * V); } }
    }
    for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < sum.length; i++) px[i * 4 + k] = 255 * (sum[i] - lo) / (hi - lo);
  };
  layer(0, 4, 6, 0.5); layer(1, 8, 5, 0.6); for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// The clouds' own noise, 512 x 512, joined up with itself: r round puffs of three sizes, g finer ones, b broad and soft, a fine threads
export function puffTexture(seed = 60) {
  const N = 512, px = new Uint8Array(N * N * 4), sum = new Float32Array(N * N);
  const done = (k) => { let lo = 1e9, hi = -1e9, m = 0; for (const v of sum) { m += v; } m /= N * N; let q = 0; for (const v of sum) q += (v - m) * (v - m); q = Math.sqrt(q / (N * N)); lo = m - 2.6 * q; hi = m + 2.6 * q; for (let i = 0; i < sum.length; i++) px[i * 4 + k] = 255 * Math.min(1, Math.max(0, (sum[i] - lo) / (hi - lo))); sum.fill(0); };
  const puffs = (p, amp, s) => {                                     // round tops with narrow creases between them
    const X = new Float32Array(p * p), Y = new Float32Array(p * p); for (let i = 0; i < p * p; i++) { X[i] = hash(i % p, (i / p) | 0, s); Y[i] = hash(i % p, (i / p) | 0, s + 1); }
    for (let y = 0, o = 0; y < N; y++) { const v = y / N * p, b = v | 0; for (let x = 0; x < N; x++, o++) { const u = x / N * p, a = u | 0; let d = 9; for (let j = -1; j < 2; j++) { const r = (b + j + p) % p * p; for (let i = -1; i < 2; i++) { const q = r + (a + i + p) % p, dx = a + i + X[q] - u, dy = b + j + Y[q] - v, e = dx * dx + dy * dy; if (e < d) d = e; } } sum[o] += amp * (1 - Math.min(1, d * 1.15)); } }
  };
  const soft = (px_, py_, amp, s, ridge = false) => { const g = new Float32Array(px_ * py_); for (let i = 0; i < g.length; i++) g[i] = hash(i % px_, (i / px_) | 0, s); for (let y = 0, o = 0; y < N; y++) { const v = y / N * py_, b = v | 0, f = v - b, V = f * f * (3 - 2 * f), r0 = b * px_, r1 = (b + 1) % py_ * px_; for (let x = 0; x < N; x++, o++) { const u = x / N * px_, a = u | 0, e = u - a, U = e * e * (3 - 2 * e), a1 = (a + 1) % px_, w = (g[r0 + a] * (1 - U) + g[r0 + a1] * U) * (1 - V) + (g[r1 + a] * (1 - U) + g[r1 + a1] * U) * V; sum[o] += amp * (ridge ? 1 - Math.abs(2 * w - 1) : w); } } };
  puffs(6, 1, seed); puffs(13, 0.5, seed + 2); puffs(29, 0.27, seed + 4); done(0); puffs(23, 1, seed + 6); puffs(51, 0.55, seed + 8); soft(97, 97, 0.5, seed + 10); done(1);
  for (let o = 0, p = 4, a = 1; o < 6; o++, p *= 2, a *= 0.5) soft(p, p, a, seed + 20 + o); done(2); for (let o = 0, p = 3, a = 1; o < 5; o++, p *= 2, a *= 0.62) soft(p, p * 5, a, seed + 30 + o, o < 3); done(3);
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---- clouds, for the dome, the stars behind them and the mirror in the water: their light (rgb) and how much of the sky they hide (a)
export const HEAP_KM = [9, 15, 26], HEAP_BASE_KM = 1.0;               // how far off each ring of heaps stands, how high its flat feet are above you
const TILE_KM = 6, RING = [[9, 5, 2, 3], [16, 8, 3, 5], [27, 13, 6, 10]], f1 = (v) => v.toFixed(4);   // how often each of a ring's four patterns goes round the sky: no common factor, so nothing stands there twice
const ringOf = (i) => `vec4(${RING[i].map((n) => n.toFixed(1)).join(', ')})`;
const COMB_KM = 2520, turned = (t, s) => { const k = Math.floor(t), u = smooth(0, 1, t - k); return hash(k, s, 4200) * (1 - u) + hash(k + 1, s, 4200) * u; };   // after so many km the high threads join up with themselves; a number that wanders between 0 and 1
const CLOUDS_GLSL = `
uniform sampler2D uPuff; uniform vec4 uHigh, uHighMix, uField, uFieldMix, uHeap[${HEAP_KM.length}], uComb; uniform vec2 uBlow, uHere; uniform vec3 uCloudCol, uCloudLow; uniform float uCover, uPixel;
float both(vec2 p, vec4 to, float k) { float a = texture2D(uPuff, p + to.xy).b, b = texture2D(uPuff, p + to.zw).b; return 0.5 + (mix(a, b, k) - 0.5) / sqrt(k * k + (1.0 - k) * (1.0 - k)); }   // one pattern turns into another without going flat on the way
// A ring of heaps: p.x turns round the sky, p.y km above their feet, n how often each pattern goes round. How deep inside a cloud that is, how far up in it (0..1), and what its flat foot takes away
vec3 heap(vec2 p, vec4 H, vec4 n, float lod) {
  float e = 0.62 * textureLod(uPuff, vec2(p.x * n.y, H.z), max(0.0, lod - 1.0)).b + 0.38 * textureLod(uPuff, vec2(p.x * n.z, H.z + 0.41), 0.0).b, g = H.y * uCover, env = smoothstep(0.70 - 0.30 * g, 1.02 - 0.34 * g, e);
  float dome = textureLod(uPuff, vec2(p.x * n.w, H.z * 0.7 + 0.13), 2.0).r, top = env * (0.10 + 1.15 * dome * dome), high = 2.0 * H.w * (0.35 + 0.65 * g);
  vec2 q = vec2(p.x * n.x, p.y / ${TILE_KM.toFixed(1)}); float puff = textureLod(uPuff, q + H.z, lod).r, fine = textureLod(uPuff, q * 2.0 + 0.37, lod + 1.0).g, up = p.y / high;
  float foot = p.y + 0.34 * (e - 0.5) + 0.20 * (dome - 0.5) + 0.26 * (puff - 0.5);   // flat, but no two at one height, and soft: one height for all is a cut along a ruler
  return vec3(1.25 * (top - up) + (0.42 * (puff - 0.58) + 0.13 * (fine - 0.5)) * min(1.0, env * 4.0) - 0.4 * step(env, 0.001), up / max(top, 0.05), 1.6 * smoothstep(0.10, -0.16, foot));
}
void over(inout vec4 sum, vec3 c, float a) { sum += (1.0 - sum.a) * vec4(c * a, a); }
vec4 aaClouds(vec3 d) {                                               // rgb already times a
  vec4 sum = vec4(0.0); if (d.y < 0.004 || uCover < 0.003) return sum;
  vec3 sun = uSunDir, veil = aaSky(vec3(d.x, max(d.y, 0.03), d.z)); float flatly = max(length(d.xz), 0.001), e = d.y / flatly, s = max(dot(d, sun), 0.0), front = 0.5 + 0.5 * dot(d.xz, sun.xz) / flatly;
  vec3 rim = uGlow * (0.45 * pow(s, 8.0) + 0.8 * pow(s, 60.0)) * uClear, bright = uCloudCol * (0.84 + 0.22 * front), dark = uCloudLow; vec2 to = sun.xz / max(length(sun.xz), 0.01);
  if (e < 0.42) {                                                    // low heaps, seen from the side: lit tops, flat dark feet
    float az = atan(d.x, -d.z) / 6.2831853, l0 = log2(512.0 * uPixel); vec2 side = vec2(-d.z, d.x) / flatly, l = normalize(vec2(dot(sun.xz, side) + 1e-4, max(sun.y, 0.05) + 0.12)) * 0.2; float blow = dot(uBlow, side), here = dot(uHere, side);
${HEAP_KM.map((r, i) => `    { float y = e * ${f1(r)} - ${f1(HEAP_BASE_KM)}, x = az - (blow * uHeap[${i}].x - here) / ${f1(2 * Math.PI * r)}; if (y > -0.45 && y < 2.4 && uHeap[${i}].y > 0.01 && sum.a < 0.98) { float lod = max(0.0, l0 + ${f1(Math.log2(RING[i][0] / (2 * Math.PI)))}); vec3 k = heap(vec2(x, y), uHeap[${i}], ${ringOf(i)}, lod);
      if (k.x > k.z) { float k2 = heap(vec2(x + l.x / ${f1(RING[i][0] * TILE_KM)}, y + l.y), uHeap[${i}], ${ringOf(i)}, lod).x, a = smoothstep(0.0, 0.2, k.x - k.z), lit = clamp(0.10 + 0.55 * smoothstep(0.0, 0.8, k.y) + 1.5 * (k.x - k2), 0.0, 1.0); over(sum, mix(mix(dark, bright, lit) + rim * (1.0 - 0.8 * smoothstep(0.0, 0.45, k.x)), veil, ${f1(0.8 * (1 - Math.exp(-r / 30)))}), a * 0.96); } } }`).join('\n')}
  }
  if (uField.z > 0.01 && d.y > 0.02 && sum.a < 0.98) {               // broken fields at 3.6 km, seen from below
    vec2 p = d.xz * 3.6 / (d.y + 0.07) + uHere, at = p - uField.xy; float m = both(p / 24.0, uFieldMix, uField.w), puff = texture2D(uPuff, at / 9.0).r, fine = texture2D(uPuff, at / 4.5 + 0.3).g, th = 0.95 - 1.05 * uField.z * uCover, k = 0.9 * m + 0.42 * (puff - 0.5) + 0.13 * (fine - 0.5) - th;
    if (k > 0.0) { float k2 = 0.9 * m + 0.42 * (texture2D(uPuff, (at + to * 0.3) / 9.0).r - 0.5) + 0.13 * (fine - 0.5) - th, a = smoothstep(0.0, 0.24, k) * smoothstep(0.02, 0.1, d.y), lit = clamp(1.0 - 0.85 * smoothstep(0.05, 0.7, k) + 2.0 * (k - k2) + 0.5 * (puff - 0.55), 0.0, 1.0); over(sum, mix(mix(dark, bright, lit) + rim * (1.0 - 0.7 * smoothstep(0.0, 0.3, k)), veil, 0.55 * exp(-d.y * 9.0)), a * 0.9); }
  }
  if (uHigh.z > 0.01 && d.y > 0.05 && sum.a < 0.98) {                // high veils at 9 km: thin, soft, curled a little, with gaps. They lie on a bowl (+ 0.36), not on a flat sheet: on a sheet all threads run to one place on the horizon and stand round it like a fan of spikes
    vec2 at = d.xz * 9.0 / (d.y + 0.36) + uHere, r = vec2(dot(at, uComb.xy), dot(at, vec2(-uComb.y, uComb.x))) - uComb.zw, g = r / 1.125 + 6.0, f = fract(g), w = textureLod(uPuff, (floor(g) + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0, 4.0).br - 0.5; float m = both(at / 36.0, uHighMix, uHigh.w), thread = texture2D(uPuff, (r + 2.4 * w) / vec2(24.0, 40.0)).a, fine = texture2D(uPuff, (r + 3.0 * w) / vec2(9.0, 14.0) + 0.3).a, soft = texture2D(uPuff, (r + 3.0 * w) / vec2(56.0, 20.0)).b;
    float k = 0.80 * m + 0.34 * (soft - 0.5) + 0.16 * (thread - 0.5) + 0.10 * (fine - 0.5) - (0.78 - 0.9 * uHigh.z * uCover), a = smoothstep(0.0, 0.7, k) * smoothstep(0.05, 0.42, d.y); if (a > 0.0) over(sum, mix(bright * 0.98 + 0.5 * rim, veil, 0.5 * exp(-d.y * 5.0)), a * 0.5);
  }
  return sum;
}
`;

const DOME_V = `varying vec3 vDir;
void main() { vDir = transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0); gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const DOME_F = `varying vec3 vDir; ${LIGHT_GLSL}${CLOUDS_GLSL}
uniform sampler2D uNoise; uniform mat3 uTurn; uniform float uPix, uMoonOn, uMilky; uniform vec3 uAir; // clouds, the sun's disc, aurora
uniform vec3 uDisc, uMoonAt, uMoonU, uMoonV, uMoonSun, uMoonCol;
void main() {
  vec3 d = normalize(vDir), c = aaSky(vec3(d.x, max(d.y, 0.03), d.z));
  if (uMilky > 0.002) {                                              // the Milky Way: a soft band with darker lanes, in the stars' own frame
    vec3 s = transpose(uTurn) * d; float b = s.x * 0.62 + s.y * 0.35 - s.z * 0.70, l = s.y * 0.89 + s.z * 0.45, n = texture2D(uNoise, vec2(l, b) * 0.42 + s.x * 0.21).r, f = texture2D(uNoise, vec2(l * 1.3, b * 2.1) + n * 0.12).g;
    float band = exp(-b * b * (19.0 - 7.0 * l)), lane = smoothstep(0.35, 0.75, f) * exp(-pow(b * 7.0 + (n - 0.5) * 1.6, 2.0));
    c += vec3(0.0135, 0.0150, 0.0205) * uMilky * band * (0.25 + 1.5 * n * n + 0.5 * f) * (1.0 - 0.75 * lane) * smoothstep(0.0, 0.3, d.y);
  }
  if (uAir.z > 0.002 && d.z < 0.35 && d.y > 0.01) {                  // an aurora in the north: curtains hung along a line that winds over the ground 100 km up, so they fold, thin out and overlap
    vec2 q = d.xz / (d.y + 0.16); vec3 g = vec3(0.0); float dim = smoothstep(0.35, -0.35, d.z) * smoothstep(0.02, 0.16, d.y);
    for (int i = 0; i < 9; i++) {                                    // up along the rays: at each height, how near is the curtain's foot line
      float h = float(i) / 8.0, up = 1.0 + 0.85 * h; vec2 p = q * up; float wind = texture2D(uNoise, vec2(p.x * 0.055 + 0.3, uTime * 0.0011)).r - 0.5, wave = texture2D(uNoise, vec2(p.x * 0.19 - uTime * 0.0016, 0.7)).g - 0.5, line = p.y + 2.7 + 3.4 * wind + 0.75 * wave;
      float second = p.y + 4.3 + 2.6 * (texture2D(uNoise, vec2(p.x * 0.047 - uTime * 0.0008, 0.37)).r - 0.5) + 0.6 * wave, wide = 0.10 + 0.34 * h, ray = 0.35 + 1.0 * texture2D(uNoise, vec2(p.x * 0.75 + uTime * 0.004, 0.15 + uTime * 0.0007)).g;
      float on = smoothstep(0.32, 0.72, texture2D(uNoise, vec2(p.x * 0.041 + uTime * 0.0006, 0.83)).r), on2 = smoothstep(0.45, 0.8, texture2D(uNoise, vec2(p.x * 0.052 - uTime * 0.0005, 0.12)).r), l = exp(-line * line / (wide * wide)) * on + 0.6 * exp(-second * second / (1.7 * wide * wide)) * on2;
      g += l * ray * mix(vec3(0.05, 0.62, 0.33), vec3(0.42, 0.14, 0.40), smoothstep(0.3, 0.9, h)) * exp(-2.1 * h) / (0.55 + wide * 2.0);
    }
    c += g * uAir.z * dim * 1.15;
  }
  if (uMoonOn > 0.001) {                                             // the moon: a ball lit from one side, with its dark seas
    vec3 q = d - uMoonAt; float r = length(q) / ${MOON_R.toFixed(5)};
    c += uMoonCol * uMoonOn * uNight * (0.055 * exp(-r * 0.75) + 0.018 * exp(-r * 0.16)); if (r < 1.1) { vec2 p = vec2(dot(q, uMoonU), dot(q, uMoonV)) / ${MOON_R.toFixed(5)}; vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r))); float seas = smoothstep(0.42, 0.66, texture2D(uNoise, p * 0.11 + 0.31).r), lit = smoothstep(-0.03, 0.22, dot(n, uMoonSun));
      c = mix(c, uMoonCol * (lit * (1.0 - 0.45 * seas) + 0.02) + c * (1.0 - uNight), uMoonOn * (1.0 - smoothstep(1.0 - 1.4 * uPix / ${MOON_R.toFixed(5)}, 1.0, r)) * mix(lit, 1.0, uNight)); }
  }
  { float r = length(d - uSunAt), a = uAir.y * (1.0 - smoothstep(${SUN_R.toFixed(5)} - uPix, ${SUN_R.toFixed(5)} + uPix, r)); c += uGlow * uAir.y * (1.0 - uNight) * (2.6 * exp(-r * 46.0) + 0.55 * exp(-r * 11.0)); if (a > 0.0) c = mix(c, uDisc * (1.0 - 0.35 * pow(r / ${SUN_R.toFixed(5)}, 3.0)), a); }
  vec4 cl = aaClouds(d); c = c * (1.0 - cl.a) + cl.rgb;
  gl_FragColor = aaOut(c);
}`;
// the same clouds for the mirror in the water: the whole sky in one small round picture, the horizon along its rim
const MAP_V = `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const MAP_F = `varying vec2 vAt; ${LIGHT_GLSL}${CLOUDS_GLSL} void main() { float q = min(dot(vAt, vAt), 0.985); vec2 p = vAt * sqrt(q / max(dot(vAt, vAt), 1e-6)); gl_FragColor = aaClouds(vec3(2.0 * p.x, 1.0 - q, 2.0 * p.y) / (1.0 + q)); }`;
const STAR_V = `attribute vec4 star; varying vec3 vC; uniform vec3 uSunDir, uGlow; uniform float uClear, uTime;
#define aaSky(d) vec3(0.0)
${CLOUDS_GLSL} uniform mat3 uTurn; uniform float uRatio; uniform vec4 uShow; uniform vec3 uMoonAt; // uShow: how bright, the faint ones, how far down they reach, how sharp
void main() {
  vec3 d = uTurn * position; float b = star.x * uShow.x * (star.w > 0.5 ? uShow.y : 1.0) * smoothstep(-0.01, uShow.z, d.y) * (1.0 + 0.22 * sin(uTime * (2.0 + 5.0 * star.z) + star.z * 60.0));
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0); gl_Position.z = gl_Position.w;
  if (b > 0.02) b *= pow(1.0 - aaClouds(d).a, 2.0);
  if (b < 0.02 || distance(d, uMoonAt) < ${MOON_R.toFixed(5)}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = (2.0 + 1.9 * min(1.0, star.x * star.x)) * uRatio * uShow.w; vC = min(b, 1.25) * mix(vec3(1.0, 0.80, 0.58), vec3(0.70, 0.82, 1.0), star.y);
}`;
const STAR_F = `varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (1.0 - smoothstep(0.25, 1.0, r)), 1.0); }`;

function starField() {                                               // even over the sphere, a third of them gathered along the Milky Way
  const N = STARS + FAINT, pos = new Float32Array(N * 3), star = new Float32Array(N * 4), A = [0.62, 0.35, -0.70], n = Math.hypot(...A);
  for (let i = 0, k = 0; i < N; k++) {
    const z = hash(k, 1, 77) * 2 - 1, a = hash(k, 2, 77) * 2 * Math.PI, r = Math.sqrt(1 - z * z), p = [r * Math.cos(a), r * Math.sin(a), z], b = (p[0] * A[0] + p[1] * A[1] + p[2] * A[2]) / n;
    if (hash(k, 3, 77) > 0.4 + 0.6 * Math.exp(-b * b * 16)) continue;
    // three times as many for each step fainter; the eye squeezes that range, so the faint ones still show
    const faint = i >= STARS, m = faint ? 0 : -Math.log(1 - 0.998 * hash(k, 4, 77)) / 1.1, h = hash(k, 5, 77);
    pos.set(p, i * 3); star.set([faint ? 0.24 + 0.14 * hash(k, 6, 77) : Math.min(1.3, 0.36 + 0.24 * m), h < 0.7 ? 0.45 + 0.5 * h : 0.1 + 0.3 * (h - 0.7) / 0.3, hash(k, 7, 77), faint ? 1 : 0], i * 4); i++;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('star', new THREE.BufferAttribute(star, 4)); return g;
}

// ---- birds ----
// A few small flocks, each going round its own wide ring over its own patch of country, the same ones every day: gulls where there is
// water, a pair or two of ravens on high ground, small parties of darker birds elsewhere. They beat slowly, glide, and sleep at night.
// All the flying is done in the shader; only when you have walked on for a while are the flocks around you looked up again.
export const BIRDS = 56, BIRD_CELL_M = 950, BIRDS_M = 800;
export function flocksNear(land, x, y, start = null, out = []) {     // each: centre x, y, z, half-width of the ring, which way round, kind (0 gull, 1 raven, 2 other), how many
  out.length = 0; const ci = Math.floor(x / BIRD_CELL_M), cj = Math.floor(y / BIRD_CELL_M), home = start && Math.floor(start.x / BIRD_CELL_M) * 1000 + Math.floor(start.y / BIRD_CELL_M);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    if (hash(i, j, 611) > 0.55 && i * 1000 + j !== home) continue; const cx = (i + 0.2 + 0.6 * hash(i, j, 612)) * BIRD_CELL_M, cy = (j + 0.2 + 0.6 * hash(i, j, 613)) * BIRD_CELL_M; if (Math.abs(cx) > 4400 || Math.abs(cy) > 4400) continue;
    const r = 45 + 70 * hash(i, j, 614); let top = -1e9, wet = 0; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, q = k % 2 ? 1 : 0.6, px = cx + Math.cos(a) * r * q, py = cy + Math.sin(a) * r * q, w = land.water?.(px, py); top = Math.max(top, land.base(px, py), w ? w.level : -1e9); if (w) wet++; }
    const kind = wet > 3 ? 0 : top > 320 || hash(i, j, 615) < 0.35 ? 1 : 2; out.push({ x: cx, y: cy, z: top + 16 + 26 * hash(i, j, 616), r, way: hash(i, j, 617) < 0.5 ? -1 : 1, kind, n: kind === 1 ? 2 + Math.floor(2 * hash(i, j, 618)) : 4 + Math.floor(5 * hash(i, j, 618)), seed: hash(i, j, 619) });
  }
  return out;
}
const BIRD_V = `attribute vec4 aRing, aSelf; uniform float uTime; varying vec3 vWp, vN, vC; varying float vA;   // aRing: middle of the ring, its size (negative: the other way round); aSelf: place on it, kind, further out, higher up
void main() {
  float R = abs(aRing.w), way = sign(aRing.w), t = uTime, a = way * t * (aSelf.y < 1.5 ? 9.0 : 11.0) / R + aSelf.x, own = aSelf.x * 31.7 + aSelf.z; vec3 at = aRing.xyz + vec3(cos(a) * (R + aSelf.z), aSelf.w + 2.5 * sin(t * 0.23 + own), sin(a) * (0.72 * R + aSelf.z));
  vec3 f = normalize(vec3(-sin(a) * way, 0.12 * cos(t * 0.23 + own), 0.72 * cos(a) * way)), in_ = normalize(vec3(-cos(a), 0.0, -sin(a))), up = normalize(vec3(0.0, 1.0, 0.0) + in_ * 0.3), r = normalize(cross(f, up)); up = cross(r, f);
  float d = distance(at, cameraPosition), size = max(aSelf.y < 0.5 ? 0.8 : aSelf.y < 1.5 ? 0.75 : 0.5, 0.008 * d * (aSelf.y < 1.5 ? 1.0 : 0.8)), go = (aSelf.y < 1.5 ? 0.12 + 0.88 * smoothstep(-0.1, 0.6, sin(t * 0.37 + own)) : 0.35 + 0.65 * smoothstep(-0.6, 0.2, sin(t * 0.9 + own))) * 0.62, w = t * (aSelf.y < 0.5 ? 12.0 : aSelf.y < 1.5 ? 14.0 : 19.0) + own * 3.0;
  float k = abs(position.x), hand = max(k - 0.45, 0.0), arm = k - hand, a1 = 0.2 + go * sin(w), a2 = -0.12 + 0.35 * a1 + go * 0.9 * sin(w - 0.9); vec3 p = at + size * (r * sign(position.x) * (arm * cos(a1) + hand * cos(a2)) + up * (arm * sin(a1) + hand * sin(a2) + position.y) + f * position.z);
  vWp = p; vN = dot(cameraPosition - at, up) > 0.0 ? up : -up; vC = aSelf.y < 0.5 ? mix(vec3(0.5, 0.52, 0.54), vec3(0.03), smoothstep(0.7, 0.95, k)) : aSelf.y < 1.5 ? vec3(0.013, 0.014, 0.018) : vec3(0.075, 0.062, 0.05); vA = 1.0 - smoothstep(${(BIRDS_M * 0.7).toFixed(1)}, ${BIRDS_M.toFixed(1)}, d); gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const BIRD_F = `varying vec3 vWp, vN, vC; varying float vA; ${LIGHT_GLSL} void main() { gl_FragColor = vec4(aaOut(aaHaze(aaLit(vC, normalize(vN), vWp, 1.0), vWp)).rgb, vA); }`;
function birds(ctx) {                                                // a bird is eight triangles: a body and two wings with a bend in each
  const g = new THREE.InstancedBufferGeometry(), wing = (s) => [s * 0.05, 0, 0.17, s * 0.05, 0, -0.14, s * 0.45, 0, 0.22, s * 0.45, 0, -0.07, s, 0, -0.16]; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.36, 0.07, 0.02, 0, 0, 0, -0.4, -0.07, 0.02, 0, ...wing(1), ...wing(-1)]), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 7, 4, 7, 6, 6, 7, 8, 9, 10, 12, 9, 12, 11, 11, 12, 13]);
  const ring = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4), 4), self = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4), 4); g.setAttribute('aRing', ring); g.setAttribute('aSelf', self); g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'birds', uniforms: { ...ctx.light.U }, vertexShader: BIRD_V, fragmentShader: BIRD_F, side: THREE.DoubleSide, transparent: true, depthWrite: false })), flocks = []; mesh.frustumCulled = false; let ox = 1e9, oy = 1e9;
  return { mesh, flocks, update(state, night) {
    mesh.visible = night < 0.5 && state.weather !== 'blizzard' && g.instanceCount > 0; if (!ctx.land?.base || (state.x - ox) ** 2 + (state.y - oy) ** 2 < 14400) return; ox = state.x; oy = state.y; flocksNear(ctx.land, ox, oy, ctx.layout?.start, flocks); let k = 0;
    for (const q of flocks) for (let i = 0; i < q.n && k < BIRDS; i++, k++) { const h = (c) => hash(i, Math.floor(q.seed * 1e6), c); ring.setXYZW(k, q.x, q.z, -q.y, q.r * q.way); self.setXYZW(k, q.seed * 6.283 + (q.kind === 1 ? i * 2.4 : -q.way * (i * 0.075 + 0.05 * h(1))) , q.kind, 14 * (h(2) - 0.5), 7 * (h(3) - 0.5)); }
    g.instanceCount = k; ring.needsUpdate = self.needsUpdate = true; mesh.visible = k > 0 && night < 0.5 && state.weather !== 'blizzard';
  }, dispose() { g.dispose(); mesh.material.dispose(); } };
}

export function create(ctx) {
  const { light, camera, renderer } = ctx, L = light.U, now = newLight(), noise = noiseTexture(), v3 = () => ({ value: new THREE.Vector3() });
  // What the weather may change, every frame: clouds, the sun's disc, aurora, how bright the stars are, the faint stars, how low they reach
  const air = { clouds: 1, disc: 1, aurora: 0, stars: 1, faint: 0, low: 0.3 };
  let moonOn = 0;
  const U = { ...L, uNoise: { value: noise }, uTurn: { value: new THREE.Matrix3() }, uPix: { value: 0.001 }, uMoonOn: { value: 0 }, uMilky: { value: 0 }, uAir: { value: new THREE.Vector3(1, 1, 0) }, uDisc: v3(), uMoonAt: v3(), uMoonU: v3(), uMoonV: v3(), uMoonSun: v3(), uMoonCol: v3() };
  const v4 = () => ({ value: new THREE.Vector4() }), puff = puffTexture(), cloud = newClouds(), C = { uPuff: { value: puff }, uHigh: v4(), uHighMix: v4(), uField: v4(), uFieldMix: v4(), uHeap: { value: cloud.heaps.map(() => new THREE.Vector4()) }, uComb: v4(), uBlow: { value: new THREE.Vector2() }, uHere: { value: new THREE.Vector2() }, uCloudCol: v3(), uCloudLow: v3(), uCover: { value: 1 }, uPixel: { value: 0.001 } }; Object.assign(U, C);
  const blow = { x: 1, z: 0 }; { let x = 0, z = 0; for (const [a, b] of [[-2000, 2000], [2000, 2000], [-2000, -2000], [2000, -2000], [0, 0]]) { const w = ctx.layout?.regions?.length ? windAt(ctx.layout, a, b) : { from_deg: 270 }, q = (w.from_deg + 180) * RAD; x += Math.sin(q); z -= Math.cos(q); } const l = Math.hypot(x, z) || 1; blow.x = x / l; blow.z = z / l; }   // high up one wind blows over the whole country
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const dome = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'sky', uniforms: U, vertexShader: DOME_V, fragmentShader: DOME_F, depthWrite: false }));
  dome.frustumCulled = false; dome.renderOrder = 1000; dome.layers.set(1);   // after all solid things: hidden sky costs nothing
  const S = { ...C, uSunDir: L.uSunDir, uGlow: L.uGlow, uClear: L.uClear, uTime: L.uTime, uTurn: U.uTurn, uMoonAt: U.uMoonAt, uRatio: { value: 1 }, uShow: { value: new THREE.Vector4(0, 0, 0.3, 1) } };
  const stars = new THREE.Points(starField(), new THREE.ShaderMaterial({ name: 'stars', uniforms: S, vertexShader: STAR_V, fragmentShader: STAR_F, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  stars.frustumCulled = false; stars.renderOrder = -1000; stars.layers.set(1);
  const flying = birds(ctx), object = new THREE.Group(); object.add(dome, stars, flying.mesh);

  const ahead = {}, spin = new THREE.Matrix4(), both = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), pole = new THREE.Matrix4().makeRotationX(-(90 - LATITUDE) * RAD); let snow = -1; const off = ctx.bus?.on('teleport', () => { snow = -1; });
  function moon(hour) {                                              // which way up it is, and which side shines: the one it moves towards
    const m = now.moonAt, a = U.uMoonAt.value.set(m.x, m.y, m.z), u = U.uMoonU.value.crossVectors(a, up).normalize(), v = U.uMoonV.value.crossVectors(u, a); moonAt(hour + 0.05, ahead);
    const x = (ahead.x - m.x) * u.x + (ahead.y - m.y) * u.y + (ahead.z - m.z) * u.z, y = (ahead.x - m.x) * v.x + (ahead.y - m.y) * v.y + (ahead.z - m.z) * v.z, l = Math.hypot(x, y) || 1, c = 2 * MOON_LIT - 1, s = Math.sqrt(1 - c * c);
    U.uMoonSun.value.set(s * x / l, s * y / l, c);
  }
  const pale = new THREE.Vector3();
  function clouds(state, l) {                                        // what hangs in the sky at this hour of this day, and its light: from the sun, or at night from the moon
    const t = (state.days ?? 0) * 24 + state.hour, q = cloudsAt(t, blow, cloud), slot = (t + 5) / 8, k = Math.floor(slot), a = Math.atan2(blow.z, blow.x) + 1.8 * (hash(k, 3, 4200) - 0.5), c = Math.cos(a), s = Math.sin(a), far = t * 1.9;   // the high threads keep one direction for eight hours, melt away and come back with another: turned while they stand there, a pattern that has drifted for days would sweep over the sky
    C.uHere.value.set(state.x / 1000, -state.y / 1000);   // clouds hang over the land: another place has others
    q.high[2] *= (0.35 + 0.75 * turned(t / 3.7, 1)) * smooth(0, 0.07, Math.min(slot - k, k + 1 - slot)); q.field[2] *= 0.30 + 0.75 * turned(t / 4.9, 2); C.uComb.value.set(c, s, (far * (blow.x * c + blow.z * s)) % COMB_KM, (far * (blow.z * c - blow.x * s)) % COMB_KM); C.uHigh.value.fromArray(q.high); C.uHighMix.value.fromArray(q.highMix); C.uField.value.fromArray(q.field); C.uFieldMix.value.fromArray(q.fieldMix); for (let i = 0; i < q.heaps.length; i++) C.uHeap.value[i].fromArray(q.heaps[i]); C.uBlow.value.set(blow.x, blow.z);
    C.uCloudCol.value.fromArray(l.cloud); if (l.night > 0) C.uCloudCol.value.lerp(pale.fromArray(l.col).multiplyScalar(0.36).add(own.fromArray(l.cloud)), l.byMoon ? l.night : 0);
    const g = 0.2126 * l.horizon[0] + 0.7152 * l.horizon[1] + 0.0722 * l.horizon[2]; C.uCloudLow.value.fromArray(l.horizon).multiplyScalar(0.62).add(pale.fromArray(l.zenith).multiplyScalar(0.28)).lerp(pale.set(g, g, g * 1.06).multiplyScalar(0.8), 0.45);
  }
  const own = new THREE.Vector3();
  function update(state) {
    const white = state.kind?.snow ?? 0; snow = snow < 0 ? white : snow + (white - snow) * Math.min(1, state.dt * 0.4);
    const l = lightAt(state.hour, snow, now), s = l.sunAt;
    L.uSunDir.value.fromArray(l.dir); L.uSunAt.value.set(s.x, s.y, s.z); L.uSunCol.value.fromArray(l.col); L.uSkyCol.value.fromArray(l.sky); L.uGndCol.value.fromArray(l.ground);
    L.uZenith.value.fromArray(l.zenith); L.uHorizon.value.fromArray(l.horizon); L.uGlow.value.fromArray(l.glow); L.uDusk.value.fromArray(l.dusk); L.uBelt.value.fromArray(l.belt);
    L.uHazeDen.value = l.haze; L.uHazeTop.value = 900; L.uExposure.value = l.exposure; L.uDay.value = l.day; L.uNight.value = l.night; L.uClear.value = 1;
    clouds(state, l); moon(state.hour);
    const low = Math.min(1, Math.max(0, (s.alt + 1) / 14)), k = 2.2 + 26 * low * low; U.uDisc.value.set(k * 1.25, k * (0.62 + 0.5 * low), k * (0.22 + 0.75 * low));   // red and dull at the horizon, white high up
    moonOn = l.night > 0 ? 0.35 + 0.65 * l.night : 0.35 * Math.min(1, Math.max(0, (14 - s.alt) / 10)); U.uMoonCol.value.set(0.92, 0.93, 0.9).multiplyScalar(0.5 + 0.16 * l.night);
    spin.makeRotationY(-starTurn(state.hour)); both.multiplyMatrices(pole, spin); U.uTurn.value.setFromMatrix4(both);
    air.clouds = 1; air.disc = 1; air.aurora = 0; air.stars = 1; air.faint = 0; air.low = 0.3;
  }
  // After the weather has had its say, just before drawing; no moon through a blizzard
  dome.onBeforeRender = () => {
    U.uMoonOn.value = moonOn * air.disc; U.uAir.value.set(air.clouds, air.disc, air.aurora * now.stars); U.uMilky.value = now.stars * air.stars; U.uPix.value = C.uPixel.value = 2 * Math.tan(camera.fov * RAD / 2) / Math.max(1, renderer.domElement.height); C.uCover.value = air.clouds;
  };
  stars.onBeforeRender = () => { S.uRatio.value = renderer.getPixelRatio(); };
  // the round picture of the clouds for the water's mirror: drawn again every tenth frame, and at once when the hour jumps
  const view = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), flat = new THREE.Camera(), small = new THREE.Scene();
  const map = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'clouds for the water', uniforms: { ...L, ...C }, vertexShader: MAP_V, fragmentShader: MAP_F, blending: THREE.NoBlending, depthTest: false, depthWrite: false })); map.frustumCulled = false; small.add(map); let count = 0, drawn = 1e9;
  function mirrorSky(state, cover) {
    const t = (state.days ?? 0) * 24 + state.hour; if (typeof renderer.setRenderTarget !== 'function' || (count++ % 10 && Math.abs(t - drawn) < 0.01)) return;
    drawn = t; C.uCover.value = cover; C.uPixel.value = 0.012; const was = renderer.getRenderTarget(); renderer.setRenderTarget(view); renderer.render(small, flat); renderer.setRenderTarget(was);
  }
  const late = () => { const k = now.stars * air.stars; stars.visible = k > 0.01; S.uShow.value.set(k, air.faint, air.low, 1 - 0.12 * air.faint); };
  return { object, air, now, noise, birds: flying, mirror: { value: view.texture }, update(state) { const cover = air.clouds; update(state); late(); mirrorSky(state, cover); flying.update(state, now.night); }, late, settled: () => true, dispose() { off?.(); flying.dispose(); tri.dispose(); stars.geometry.dispose(); dome.material.dispose(); stars.material.dispose(); map.material.dispose(); view.dispose(); puff.dispose(); noise.dispose(); } };
}
