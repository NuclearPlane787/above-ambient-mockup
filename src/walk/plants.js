// Trees, ground plants and stones around the walker. scatter.js says what stands where, trees.js makes the shapes, this file
// draws them. Every tree of the map is worked out once (about 66,000, 4 MB) and used at every distance:
//   near, to about 64 m: full shapes, picked by the CPU each frame, only those in view;
//   further off, the whole map: pictures of those same shapes, taken at the start, in 672 m chunks; from 1 km on some give way to wider
//   neighbours. So a tree has one look. It changes over clump by clump, each tree at a distance of its own.
// Ground plants thin out from about 14 m on, unevenly; the last are gone at 78 m, by then in the ground's own colour, so there is no ring round you.
import * as THREE from '../../vendor/three.module.js';
import { HALF_M } from '../constants.js';
import { TREES } from '../colour.js';
import { LIGHT_GLSL } from './light.js';
import { createScatter, TREE_CELL_M, TREE_KINDS, VARIANTS, STEM, HEIGHT_M, PLANT_TILE_M, STONE_TILE_M, RANKS } from './scatter.js';
import { treeShapes, plantShapes, stoneShapes, CORNER, PLANT_TRIS, STONE_TRIS, LITE, SPRUCE, LUMP_DIRS } from './trees.js';

export const NEAR_M = [58, 70], THIN_M = [1000, 3600], THIN_LOW_M = [150, 1500], PLANTS_M = [14, 78], STONES_M = [70, 300], SHADE_M = 120;
export const LITE_M = [6, 11], MELT_M = [23, 70];                      // where the finer half of a ground plant goes, and where it takes on the ground's own colour
const SHADE_TILE_M = 96, low = TREE_KINDS.indexOf('juniper'), CHUNK_CELLS = 84, CHUNK_M = CHUNK_CELLS * TREE_CELL_M, CHUNKS = Math.round(2 * HALF_M / CHUNK_M), STRIDE = 16;
const FRAME_MS = 0.9, HURRY_MS = 9;                                   // time for new things each frame: walking, and just after a start or a jump

// THE PATTERNS. Leaves, needles, blades, bark and grain are drawn once at the start, by the GPU, into the layers of one texture; the shader
// for plants then reads them with a single fetch. Each smaller copy of a layer (mip level) is drawn for the distance it is seen from: single
// leaves close by, soft tufts and lumps further off. A dot holds: square root of a third of the brightness | how well snow lies there |
// a number of its own for each leaf or twig | how much of it is covered. Stone has its slope in the middle two and its height in the last.
const PAT_W = 512, PAT_H = 256, LEVELS = 9, [PINE, LARCH, SKIRT, SPRAY, SKIN, NEEDLY, BLADES, NEEDLES, BARK, BIRCH, STONE, FERN, PETAL, LAYERS] = [0, 2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const PATTERN = `uniform float uLayer, uFar; uniform vec2 uSize;
float ha(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// value noise that repeats after per squares
float pn(vec2 p, vec2 per) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 a = mod(i, per), b = mod(i + 1.0, per); return mix(mix(ha(a), ha(vec2(b.x, a.y)), f.x), mix(ha(vec2(a.x, b.y)), ha(b), f.x), f.y); }
float cut(float d, float w) { return clamp(d / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float clumps(vec2 p, vec2 per) { return smoothstep(0.46, 0.6, 0.86 * pn(p * per, per) + 0.14 * pn(p * per * 5.0, per * 5.0)); }   // snow: a few large loads of it, dark boughs between
// A flat spray of twigs in a triangle that stands on its base, 0.8 m long and 0.44 m wide there: one twig, and on both sides of it more, each shorter the further out it stands.
// A larch's twigs are strung with small soft tufts, 2 to 4 cm wide, much air between; a spruce's are brushes of needles, close together
vec4 twigs(vec2 p, float seed, bool larch, float far) {
  vec4 o = vec4(0.5, 0.0, 0.5, 0.0); float m = larch ? smoothstep(4.0, 14.0, far) : smoothstep(6.0, 20.0, far), n = larch ? 20.0 : 33.0, load = 0.7 * pn(p * vec2(3.0, 4.0) + seed * 2.3, vec2(900.0)) + 0.3 * pn(p * vec2(11.0, 15.0) + seed, vec2(900.0)); vec2 q = vec2((p.x - 0.5) * 0.44, p.y * 0.8);
  for (float k = 0.0; k < n; k++) {
    float h = ha(vec2(k + 0.5, seed)), g = ha(vec2(k + 0.5, seed + 7.0)), y0 = k < 0.5 ? 0.0 : 0.005 + 0.76 * (k - 1.0 + 0.8 * h) / n, len = 0.775; vec2 d = vec2(0.0, 1.0);
    if (k > 0.5) { float f = ha(vec2(k + 0.5, seed + 13.0)); d = normalize(vec2(mod(k, 2.0) < 0.5 ? 1.0 : -1.0, larch ? 0.55 + 0.8 * g : 0.95 + 1.1 * g)); len = 0.22 * (1.0 - y0 / 0.8) / (abs(d.x) + 0.275 * d.y) * (larch ? 0.5 + 0.48 * f : f > 0.58 ? 0.62 + 0.85 * (f - 0.58) : 0.22 + 0.6 * f) - 0.012; if (len < 0.012) continue; }
    vec2 r = q - vec2(0.0, y0); float a = dot(r, d), b = dot(r, vec2(-d.y, d.x)) + (h - 0.5) * (k < 0.5 ? 0.03 * sin(a * 9.0) : 1.6 * a * a), u = a / len, own = clamp(0.08 + 0.75 * p.y + 0.2 * (g - 0.5), 0.05, 0.95); if (a < -0.02 || u > 1.15 || abs(b) > 0.032) continue;   /* own: what comes too near the eyes goes from its tip inwards, so that no scrap is left in the air */
    if (larch) {
      if (m > 0.0 && pn(q * vec2(9.0, 7.0) + seed * 5.1, vec2(900.0)) < 0.38 * m) continue;   /* further off, where the tufts run together, gaps of a hand's breadth: or every spray is one big pointed leaf */
      if (a > 0.0 && u < 1.0 && abs(b) < 0.002 * (1.3 - u) && o.a < 0.5) o = vec4(0.4, 0.2, own, 1.0 - 0.8 * m);   /* the bare twig */
      float c0 = floor(a / 0.025); for (float j = -1.0; j < 2.0; j++) {
        float c = c0 + j; if (c < 0.0 || c * 0.025 > len) continue; vec2 z = vec2(ha(vec2(c + 0.5, k + seed)), ha(vec2(c + 0.5, k + seed + 31.0))), e = vec2(a - (c + 0.25 + 0.5 * z.x) * 0.025, b - 0.011 * (z.y - 0.5)); float l = length(e), R = (0.0074 + 0.0088 * z.x) * mix(1.22, 1.65, m), ray = abs(fract(atan(e.y, e.x) * 1.1141 + 5.0 * z.y) - 0.5) * 2.0;   /* seven bundles of needles: as many as the picture can hold; a round dot is a bead on a string */
        if (l < R * mix(0.3 + 0.7 * ray * (0.7 + 0.3 * sin(9.0 * z.x + 4.0 * atan(e.y, e.x))), 1.0, m)) o = vec4((0.72 + 0.5 * z.y) * (0.76 + 0.34 * l / R) * (0.8 + 0.4 * h), smoothstep(0.42, 0.6, load), own, 1.0);
      }
    } else if (u < 1.05) {
      float w = (0.0125 + 0.0085 * g) * min(1.0, 3.0 * (1.08 - u)) * mix(1.0, 1.2, m), v = abs(b) / w, z = ha(vec2(floor((a - 0.8 * abs(b)) / 0.0062), k + step(0.0, b) * 40.0 + seed));   /* each needle ends where it likes: a soft edge, no teeth */
      if (v < 0.5 + 0.6 * z) o = vec4((0.5 + 0.3 * v + 0.45 * clamp(u, 0.0, 1.0)) * (0.82 + 0.36 * z) * (0.8 + 0.4 * h), smoothstep(0.5, 0.62, load) * (1.1 - 0.4 * v), own, 1.0);
    }
  }
  return o;
}
// Twigs all round a trunk, for trees further off: 16 of 36. Below a pine's; above, upside down, a larch's with gaps
vec4 skirt(vec2 uv, float far) {
  bool loose = uv.y > 0.5; float v = loose ? 2.0 - 2.0 * uv.y : 2.0 * uv.y, u = uv.x * 16.0, w = abs(fract(u) - 0.5) * 2.0, h = 0.6 + 0.4 * ha(vec2(floor(u), loose ? 5.0 : 2.0)), s = 1.0 - smoothstep(120.0, 230.0, far), al = cut((1.0 - v / h) * 2.1 + (1.0 - s) * 1.5 * (1.15 - v) - w, 0.1), shade = mix(1.0, 1.2 - 0.5 * w * w, s);
  if (loose) { float c = pn(vec2(uv.x * 14.0, v * 4.0), vec2(14.0, 900.0)); al *= cut(c - 0.32 - 0.12 * v, 0.13); shade *= 0.8 + 0.4 * c; }
  return vec4(shade, (1.0 - smoothstep(0.45, 1.0, v)) * mix(0.5, clumps(vec2(uv.x, v * 0.5), vec2(8.0, 4.0)), s), 0.5, al);
}
float inside(vec2 p) { return min(p.y, min(p.x - 0.5 * p.y, 1.0 - p.x - 0.5 * p.y)); }
// A spray of small leaves in a triangle that stands on its base: a stem, eight side twigs, leaves on both sides of each
vec4 spray(vec2 p, float seed, float size, float sharp) {
  vec4 o = vec4(0.7, 1.0, 0.5, 0.0);
  if (sharp > 0.0) for (int i = 0; i < 153; i++) {
    float f = float(i), tw = floor(f / 17.0), s = f - 17.0 * tw, y0 = 0.02 + 0.094 * (tw - 1.0) + 0.03 * ha(vec2(tw, seed + 1.0)), lr = mod(tw, 2.0) < 0.5 ? 1.0 : -1.0, r1 = ha(vec2(f + 9.0, seed)), r2 = ha(vec2(f + 9.0, seed + 7.0)), r3 = ha(vec2(f + 9.0, seed + 13.0)); vec2 root = vec2(0.5, 0.0), d = vec2(0.0, 1.0); float len = 0.95; if (tw > 0.5) { root.y = y0; d = normalize(vec2(lr, 0.3 + 0.75 * ha(vec2(tw, seed + 3.0)))); len = (0.4 + 0.12 * ha(vec2(tw, seed + 5.0))) * (1.0 - 0.9 * y0); }
    if (s < 0.5) { vec2 q = p - root; float a = dot(q, d); if (a > 0.0 && a < len && abs(dot(q, vec2(-d.y, d.x))) < max(0.0085 * (1.3 - a / len), 0.42 * uFar / 256.0)) o = vec4(0.45, 0.6, 0.0, 1.0); continue; }
    float a = (mod(s, 2.0) < 0.5 ? 1.0 : -1.0) * (0.35 + 0.95 * r2), l = size * (0.7 + 0.6 * r3), w = 0.3 * l; vec2 at = root + d * len * (s - 0.6 + 0.6 * r1) / 16.0, e = mat2(cos(a), sin(a), -sin(a), cos(a)) * d, q = p - at; float along = dot(q, e) / l, off = abs(dot(q, vec2(-e.y, e.x)));
    if (along <= 0.0 || along >= 1.0 || off > w * sin(3.1416 * pow(along, 0.8)) || inside(at + e * l) < 0.0 || inside(at + e * l * 0.5) < 0.6 * w) continue;
    o = vec4((0.72 + 0.5 * ha(vec2(f, seed + 21.0))) * (0.88 + 0.2 * off / w), 1.0, 0.2 + 0.8 * r1, 1.0);
  }
  vec3 b = vec3(p.y, p.x - 0.5 * p.y, 1.0 - p.x - 0.5 * p.y) - 0.3333; float n = pn(p * 15.0 + seed, vec2(900.0)), tuft = cut(0.16 - 1.5 * dot(b, b) + 3.6 * (0.35 * pn(p * 6.0 + seed * 1.9, vec2(900.0)) + 0.65 * n - 0.5), 0.2);   // from far off a ragged tuft
  o.a = mix(tuft, o.a, sharp); o.r = mix(0.44 + 1.08 * n, o.r, sharp); return o;
}
// Small round flowers all over the triangle
vec4 bloom(vec2 p, float seed, float sharp) {
  vec4 o = vec4(0.9, 1.0, 0.5, 0.0); vec2 g = p * 21.0, c = floor(g); float best = 0.0;
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { vec2 id = c + vec2(i, j), r = vec2(ha(id + seed), ha(id * 1.7 + seed + 5.0)), at = id + 0.2 + 0.6 * r, q = g - at; float h = ha(id * 2.3 + seed + 9.0), l = length(q); if (inside(at / 21.0) < 0.03 || h < 0.22 || h < best) continue; if (l < (0.3 + 0.24 * r.x) * (0.88 + 0.12 * cos(atan(q.y, q.x) * 3.0 + 6.0 * h))) { best = h; o = vec4((0.72 + 0.5 * r.y) * (0.8 + 0.6 * l), 1.0, r.x, 1.0); } }
  vec3 b = vec3(p.y, p.x - 0.5 * p.y, 1.0 - p.x - 0.5 * p.y) - 0.3333; float n = pn(p * 14.0 + seed, vec2(900.0)); o.a = mix(cut(0.02 - 1.5 * dot(b, b) + 2.6 * (0.6 * n + 0.4 * pn(p * 7.0 + seed + 31.0, vec2(900.0)) - 0.5), 0.2), o.a, sharp); o.r = mix(0.5 + n, o.r, sharp); return o;
}
// A closed skin of leaves, or of needles: 16 x 8 squares that repeat. Its last number says which leaves stay longest where the skin is seen from the side
vec4 skin(vec2 uv, bool fine, float far) {
  vec2 N = vec2(16.0, 8.0), g = uv * N, c = floor(g); vec4 o = vec4(0.42, 0.3, 0.5, 0.08); float best = -1.0;
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) for (int k = 0; k < (fine ? 3 : 1); k++) {
    vec2 id = c + vec2(i, j), m = mod(id, N) + float(k) * 31.0; float h = ha(m + 3.0), a = 6.28 * ha(m * 1.3 + 11.0), z = ha(m * 2.1 + 23.0); if (fine) a = 1.2 * ha(m * 1.3 + 11.0) + 0.9; if (z < best) continue; vec2 q = g - id - vec2(ha(m + 41.0), ha(m + 57.0)); q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; float l = length(q / (fine ? vec2(0.75, 0.1) : vec2(0.68, 0.38))); if (l > 1.0) continue;
    best = z; o = vec4((0.7 + 0.6 * h) * (1.08 - 0.3 * l * l), 1.0, z, 0.3 + 0.7 * z);
  }
  o.r *= 0.7 + 0.6 * pn(g * 0.5, N * 0.5); float lump = pn(uv * vec2(3.0, 2.0), vec2(3.0, 2.0)) * 0.5 + pn(uv * vec2(8.0, 4.0), vec2(8.0, 4.0)) * 0.5, m = fine ? smoothstep(5.0, 14.0, far) : smoothstep(26.0, 58.0, far);
  o.r = mix(o.r, 0.22 + 1.56 * lump, m); o.a = mix(o.a, 1.25 - 1.3 * lump, m); o.g = mix(o.g, 0.7, m); return o;
}
// A fan from one root, eight to a layer: x along it, y the same times how far across. Fewer, broader blades further off
vec4 fan(vec2 p, float seed, bool needles, float level) {
  float N = needles ? (level < 2.0 ? 15.0 : level < 3.0 ? 9.0 : level < 4.0 ? 5.0 : 3.0) : (level < 3.0 ? 9.0 : level < 4.0 ? 5.0 : 3.0), along = max(p.x, 1e-3), u = p.y / along * (N + 1.0) - 0.5; vec4 o = vec4(1.0, 1.0, 0.5, 0.0);
  for (int k = -1; k < 2; k++) { float id = floor(u) + float(k); if (id < 0.0 || id > N - 1.0) continue; float h = ha(vec2(id * 1.3 + 0.7, seed + 0.5)), g = ha(vec2(seed + 2.5, id + 0.3)), t = along / ((needles ? 0.66 : 0.6) + (needles ? 0.34 : 0.4) * h), w = abs(u - id - 0.5 - (g - 0.5) * (needles ? 0.9 : 1.6) * along) * 2.0, wide = t < 1.0 ? min((needles ? 0.62 * (1.0 - t * t * t) : 0.5 * (1.0 - t) * (0.45 + t)) / along, 1.3) : 0.0; if (k == 0 || w < wide) o = vec4((0.8 + 0.4 * g) * (1.0 - 0.2 * min(w * w, 1.0)), 1.0, h, max(o.a, step(w, wide))); }
  return o;
}
vec4 bark(vec2 uv) { float n = 0.5 + 0.62 * pn(uv * vec2(20.0, 4.0), vec2(20.0, 4.0)) + 0.5 * pn(uv * vec2(66.0, 15.0), vec2(66.0, 15.0)), crack = abs(pn(uv * vec2(28.0, 5.0) + 7.0, vec2(28.0, 5.0)) - 0.5); return vec4(n * mix(0.62, 1.0, smoothstep(0.0, 0.1, crack)), 0.0, 0.5, 1.0); }
vec4 birch(vec2 uv) { float m = pn(uv * vec2(6.0, 30.0), vec2(6.0, 30.0)), w = pn(uv * vec2(4.0, 5.0) + 3.0, vec2(4.0, 5.0)); return vec4(mix(1.0, 0.09, max(smoothstep(0.69, 0.77, m), smoothstep(0.77, 0.85, w))) * (0.9 + 0.2 * pn(uv * vec2(40.0, 20.0), vec2(40.0, 20.0))), 0.0, 0.5, 1.0); }
// Broken rock, 3.1 by 1.5 m of it: scars that lean each its own way, large ones and small ones in them, a crack along some of their edges, grain and pits
vec4 scars(vec2 p, vec2 per) {                                        // xy: which way this one leans, z: how far to its edge, w: a number of its own
  vec2 b = floor(p), id = b; float d1 = 9.0, d2 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = b + vec2(i, j), q = mod(c, per), r = c + 0.15 + 0.7 * vec2(ha(q + 0.31), ha(q + 57.7)) - p; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = q; } else if (d < d2) d2 = d; }
  return vec4(ha(id + 11.3) - 0.5, ha(id + 23.9) - 0.5, sqrt(d2) - sqrt(d1), ha(id + 41.1));
}
float grit(vec2 g) { return pn(g * 11.0, vec2(88.0, 44.0)) + 0.7 * pn(g * 27.0, vec2(216.0, 108.0)); }
vec4 stone(vec2 uv) {
  vec2 per = vec2(8.0, 4.0), g = uv * per, e = vec2(0.03, 0.0), w = g + 0.5 * (vec2(pn(g * 2.0, per * 2.0), pn(g * 2.0 + 31.0, per * 2.0)) - 0.5) + 0.16 * (vec2(pn(g * 9.0, per * 9.0), pn(g * 9.0 + 17.0, per * 9.0)) - 0.5);
  vec4 big = scars(w, per), small = scars(w * 3.0 + 0.4, per * 3.0); float own = pn(g * 2.0 + 7.0, per * 2.0), q = grit(g), pit = smoothstep(0.72, 0.9, pn(g * 16.0 + 3.0, per * 16.0));
  float m = 0.3 * pn(g, per) + 0.26 * pn(g * 3.0, per * 3.0) + 0.24 * pn(g * 8.0, per * 8.0) + 0.2 * pn(g * 22.0, per * 22.0), crack = (1.0 - smoothstep(0.0, 0.05, big.z)) * smoothstep(0.42, 0.62, own) + 0.5 * (1.0 - smoothstep(0.0, 0.09, small.z)) * smoothstep(0.6, 0.75, own);
  vec2 lean = 0.62 * big.xy + 0.5 * small.xy + 0.028 * vec2(grit(g + e.xy) - q, grit(g + e.yx) - q) / e.x;   // how steep it is, against the face it lies on
  return vec4((1.0 + 0.62 * (m - 0.5) + 0.2 * (big.w - 0.5) + 0.16 * (small.w - 0.5) + 0.12 * (q - 0.85)) * (1.0 - 0.5 * min(crack, 1.0)) * (1.0 - 0.3 * pit), clamp(0.5 + lean / 2.1, 0.0, 1.0), m);
}
// Half a fern's frond, 16 leaflets of it side by side. It fills an eighth of the layer's height (four of them, each and its mirror image), as narrow as it is on the plant, so that the smaller copies keep the leaflets apart
vec4 fern(vec2 uv) { float u = uv.x * 16.0, v = 1.0 - abs(2.0 * fract(uv.y * 4.0) - 1.0), w = abs(fract(u) - 0.5) * 2.0, h = 0.62 + 0.38 * ha(vec2(floor(u), 4.0)), s = min(v / h, 1.0), teeth = 0.12 * abs(fract(v * 9.0 + 0.4 * w) - 0.5); return vec4(1.18 - 0.35 * w * w - 0.25 * step(w, 0.08), 1.0 - 0.5 * v, h, max(step(v, 0.05), step(w, 0.62 * sqrt(1.0 - s * s) - teeth) * step(v, h))); }
// Petals and other small shapes, eight to a layer, in a triangle from one root like the fans: 0 and 1 petals, 7 a fallen leaf. Between them whole stems, a dot wide in
// every smaller copy, so that from further off they are lines and no rows of dots: 2 seven switches of broom, 3 a stem with leaves, 4 with a tuft of cotton, 5 five sprigs of heather, 6 a stem with an ear
vec4 petal(vec2 p, float n, float level) {
  float x = p.x, y = p.y - 0.5 * x, w = abs(y), al = 0.0, green = 1.0, shade = 0.82 + 0.3 * x, side = step(0.0, y), dot1 = exp2(level) / 128.0, stem = step(w, max(0.014 * (1.3 - x), 0.5 * dot1));
  if (n < 1.5) { float c = n < 0.5 ? 0.6 : 0.52, r = n < 0.5 ? 0.3 : 0.17, e = x < c ? (x - c) / c : (x - c) / (0.98 - c), hw = r * sqrt(max(0.0, 1.0 - e * e)); al = step(w, hw); shade *= (0.92 + 0.12 * cos(p.y / max(x, 0.05) * 38.0)) * mix(0.62, 1.0, smoothstep(0.1, 0.4, x)); }
  else if (n < 2.5) {                                                 // a switch of broom: seven thin twigs that part from one foot, small flowers here and there along the upper part of each
    shade = 0.6; green = 0.0; for (int i = 0; i < 7; i++) { float k = float(i), h = ha(vec2(k, 31.0)), at = (k - 3.0) * 0.1 + 0.12 * (h - 0.5), bow = 0.34 * (ha(vec2(k, 43.0)) - 0.5) + 0.05 * (k - 3.0), c = at * x + bow * x * x, l = 0.6 + 0.38 * ha(vec2(k, 37.0)); if (x < l && abs(y - c) < max(0.0045, 0.42 * dot1)) { al = 1.0; shade = 0.6 + 0.4 * h; green = 0.0; }
      for (int j = 0; j < 12; j++) { float r1 = ha(vec2(float(j), k + 50.0)), r2 = ha(vec2(float(j) + 70.0, k)), fx = l - 0.5 * l * r1 * (0.4 + 0.6 * r1); if (r2 < 0.34 + 0.35 * h + 0.06 * level) continue; vec2 q = vec2(x - fx, (y - (at * fx + bow * fx * fx) - (r2 - 0.65) * 0.07) * 0.62); float r = 0.0045 + 0.0045 * r2; if (length(q) < max(r * (0.72 + 0.28 * cos(3.0 * atan(q.y, q.x) + 6.0 * r1)), 0.42 * dot1)) { al = 1.0; green = 1.0; shade = 0.75 + 0.6 * r1 - 0.25 * q.y / r; } } }
  }
  else if (n < 3.5) { float t = (x - 0.9 * w) * 7.0 - 0.5 * side, id = floor(t), f = abs(fract(t) - 0.5) * 2.0, r = (0.07 + 0.1 * ha(vec2(id, side + 2.0))) * step(0.5, id) * step(id, 5.5); al = max(stem, step(f, 0.55 * sin(3.1416 * clamp(w / max(r, 0.001), 0.0, 1.0)))); shade = 0.8 + 0.3 * ha(vec2(id, side + 8.0)); }
  else if (n < 4.5) { vec2 q = vec2((x - 0.9) / 0.055, y / 0.11); float a = atan(q.y, q.x), l = length(q), tuft = step(l, 0.72 + 0.5 * pn(vec2(a * 6.0 + 20.0, l * 2.0), vec2(900.0))); al = max(stem * step(x, 0.88), tuft); shade = tuft > 0.5 ? 0.86 + 0.3 * pn(vec2(a * 9.0 + 30.0, l * 3.0), vec2(900.0)) : 0.6; }
  else if (n < 5.5) {                                                 // heather: five thin sprigs from one foot, small bells on both sides of the upper part of each
    shade = 0.5; for (int i = 0; i < 5; i++) { float k = float(i), h = ha(vec2(k, 61.0)), l = 0.66 + 0.32 * ha(vec2(k, 67.0)), d = y - ((k - 2.0) * 0.19 + 0.12 * (h - 0.5)) * x - 0.1 * (h - 0.5) * x * x, s = step(0.0, d); if (x > l) continue;
      float u = (x - 0.28) / (l - 0.28), t = x * 19.0 - 0.5 * s + 3.0 * h, r1 = ha(vec2(floor(t) + 9.0 * k, s + 5.0)); if (abs(d) < max(0.007, 0.4 * dot1)) al = 1.0;
      if (u > 0.0 && r1 > 0.12 && length(vec2((fract(t) - 0.5) / 19.0, abs(d) - 0.02 * (1.2 - u))) < max(0.031 * (0.6 + 0.6 * r1) * min(1.0, 5.0 * u) * (1.15 - 0.6 * u), 0.4 * dot1)) { al = 1.0; shade = 0.72 + 0.5 * r1; } }
  }
  else if (n < 6.5) { float u = clamp((x - 0.64) / 0.34, 0.0, 1.0), t = x * 24.0 - w * 26.0, f = abs(fract(t) - 0.5) * 2.0; al = max(stem * step(x, 0.94), step(w, 0.036 * pow(max(0.0, sin(3.1416 * pow(u, 0.7))), 0.7) * (0.2 + 0.8 * sqrt(max(0.0, 1.0 - f * f)))) * step(0.001, u)); shade = u > 0.0 ? 0.74 + 0.4 * ha(vec2(floor(t), side)) : 0.78; }
  else { float e = (x - 0.5) / 0.46, hw = 0.24 * max(0.0, 1.0 - e * e); al = step(w, hw); shade = mix(0.8, 1.1, smoothstep(0.0, 0.05, w)) * (0.94 + 0.1 * cos((x * 2.0 - w * 2.0) * 30.0)); }
  return vec4(shade, green, 0.5, al * step(w, 0.5 * x));
}
vec4 pattern(vec2 uv) {
  float n = uLayer, level = log2(uFar); vec2 half1 = vec2(fract(uv.x * 2.0), uv.y), tile = vec2(fract(uv.x * 4.0), fract(uv.y * 2.0)); float eighth = floor(uv.x * 4.0) + 4.0 * floor(uv.y * 2.0), sharp = 1.0 - smoothstep(3.2, 4.2, level);
  if (n < ${SKIRT}.0) return twigs(half1, 3.0 + 11.0 * n + (uv.x < 0.5 ? 0.0 : 5.0), n > ${LARCH}.0 - 0.5, uFar); if (n < ${SPRAY}.0) return skirt(uv, 6.4 * uFar);
  if (n < ${SPRAY}.5) return spray(half1, uv.x < 0.5 ? 3.0 : 17.0, 0.072, sharp); if (n < ${SKIN}.0) return uv.x < 0.5 ? spray(half1, 29.0, 0.064, sharp) : bloom(half1, 5.0, 1.0 - smoothstep(2.2, 3.4, level));
  if (n < ${NEEDLY}.0) return skin(uv, false, 1.1 * uFar); if (n < ${BLADES}.0) return skin(uv, true, uFar); if (n < ${BARK}.0) return fan(tile, eighth * 7.0 + 1.0, n > ${BLADES}.5, level);
  return n < ${BIRCH}.0 ? bark(uv) : n < ${STONE}.0 ? birch(uv) : n < ${FERN}.0 ? stone(uv) : n < ${PETAL}.0 ? fern(uv) : petal(tile, eighth, level);
}
void main() {                                                         // 25 looks into each dot; the covered ones count for its colour
  vec3 c = vec3(0.0); float all = 0.0, al = 0.0; for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) { vec4 q = pattern((gl_FragCoord.xy - 0.5 + (vec2(i, j) + 0.5) / 5.0) / uSize); float w = uLayer == ${STONE}.0 ? 1.0 : q.a + 0.003; c += q.rgb * w; all += w; al += q.a / 25.0; }
  c /= all; gl_FragColor = vec4(sqrt(clamp(c.r / 3.0, 0.0, 1.0)), c.gb, al);
}`;
// One triangle over a whole target, for drawing into textures
function sheet(fragmentShader, uniforms) {
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }', fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending }), geo = new THREE.BufferGeometry(), room = new THREE.Scene(), eye = new THREE.Camera(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; room.add(m); return { draw(renderer, rt, layer, level, w, h) { rt.viewport.set(0, 0, w, h); renderer.setRenderTarget(rt, layer, level); renderer.render(room, eye); }, dispose() { geo.dispose(); mat.dispose(); } };
}
// The texture with all the patterns, 11 MB. Without a renderer (in the tests) nothing is drawn.
function patterns(renderer) {
  const rt = new THREE.WebGLArrayRenderTarget(PAT_W, PAT_H, LAYERS, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false, depthBuffer: false }); if (!renderer) return rt; rt.texture.mipmaps = Array.from({ length: LEVELS + 1 }, () => ({}));
  const U = { uLayer: { value: 0 }, uFar: { value: 1 }, uSize: { value: new THREE.Vector2() } }, all = sheet(PATTERN, U), old = renderer.getRenderTarget();
  for (let k = 0; k <= LEVELS; k++) { const w = Math.max(1, PAT_W >> k), h = Math.max(1, PAT_H >> k); U.uFar.value = 2 ** k; U.uSize.value.set(w, h); for (let i = 0; i < LAYERS; i++) { U.uLayer.value = i; all.draw(renderer, rt, i, k, w, h); } }
  renderer.setRenderTarget(old); all.dispose(); return rt;
}
// Light, shade of the hills and haze are worked out at the corners: a plant is small beside them. So a pixel only has to look up its pattern
const GL = (v) => Number(v).toFixed(4), LUMP = 'const vec3 LUMP[18] = vec3[18](' + LUMP_DIRS.map((d) => `vec3(${d.map(GL).join(', ')})`).join(', ') + ');';   // where the corners of a lump of leaves lie, seen from its middle
const SKY = '(0.46 + 0.37 * max(textureLod(uLie, (iA.xz + 4040.0) / 8080.0, 0.0).g - 0.46, 0.0))';   // how much sky the place itself sees, by the ground's own sum: in a gorge plants must not shine
const OWN = `
#define OWN 8.0 * fract(iA.w * 5.7)   // each tree changes over at a distance of its own, so that few are half way at once`;
const VERTEX = `${LIGHT_GLSL}
#ifdef PULL
uniform highp sampler2D uShape;                                       // three dots a corner, one row a shape
#else
attribute vec4 aN, aC; attribute float aO;
#endif
attribute vec4 iA, iB, iC, iD; uniform vec4 uBand; uniform vec2 uReach, uMean; uniform float uPx; uniform sampler2D uLie;   // uPx: how wide a pixel is, for each metre away
varying vec3 vT, vA, vH, vM; varying vec4 vK, vS; flat varying vec3 vFade;   // pattern | colour in this light | haze | where the blend's clumps are, how strong the pattern | cut-out | snow
#ifdef STONE
varying vec3 vN; flat varying vec3 vE1, vE2; varying vec4 vB;
#endif
const float STEMS[${TREE_KINDS.length}] = float[${TREE_KINDS.length}](${TREE_KINDS.map((id) => GL(STEM[id] ?? 0)).join(', ')}); ${LUMP}
#ifdef TREE
const float LEAFY = 0.12;                                             // how long a spray of leaves is, in heights of the plant
#else
const float LEAFY = 0.6;
#endif
${OWN}
#define GONE { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
void main() {
  vFade = vec3(0.0, 2.0, 1.0); vT = vA = vH = vM = vec3(0.0); vK = vS = vec4(0.0);
#ifdef STONE
  vN = vE1 = vE2 = vec3(0.0); vB = vec4(0.0);
#endif
  if (aaBuilt(iA.xyz)) GONE
#ifdef TREE
  float d = distance(iA.xyz + vec3(0.0, iB.x * 0.4, 0.0), cameraPosition), size = 1.0;
  if (uBand.x > 0.0) { float own = OWN; vFade.y = 1.0 - smoothstep(uBand.x + own, uBand.y + own, d); if (vFade.y <= 0.0) GONE }
#else
  float d = distance(iA.xyz, cameraPosition), shape = mod(iB.z, 64.0), rest = floor(iB.z / 64.0), lite = 1.0; vec2 hill = (vec2(mod(rest, 256.0), floor(rest / 256.0)) - 128.0) / 127.0;
  #ifdef STONE
  float gone = clamp(iB.y * 150.0, uReach.x, uReach.y);
  #else
  if (position.x > ${(LITE * 3 - 0.5).toFixed(1)}) { lite = 1.0 - smoothstep(${LITE_M[0].toFixed(1)}, ${LITE_M[1].toFixed(1)}, d); if (lite <= 0.0) GONE }   // the finer half of a plant shrinks away first
  float far = floor(iB.w / 256.0); vec3 own = vec3(mod(far, 32.0) / 31.0, mod(floor(far / 32.0), 64.0) / 63.0, floor(far / 2048.0) / 31.0); own *= own; far = smoothstep(${MELT_M[0].toFixed(1)}, ${MELT_M[1].toFixed(1)}, d);
  float gone = min(mix(uReach.y, uReach.x, pow(mod(iB.w, 256.0) / 256.0, 0.7)) * (0.8 + 0.2 * sin(iA.x * 0.11 + 2.3 * sin(iA.z * 0.083))), 10.0 + 260.0 * iB.x);
  #endif
  float grow = clamp((gone - d) / (gone * 0.2), 0.0, 1.0); if (grow <= 0.0) GONE grow = grow * grow * (3.0 - 2.0 * grow);
#endif
  int corner = 0;
#ifdef PULL
  corner = int(position.x + 0.5); int i = corner * 3, row = int(shape + 0.5); vec4 p0 = texelFetch(uShape, ivec2(i, row), 0), p1 = texelFetch(uShape, ivec2(i + 1, row), 0), p2 = texelFetch(uShape, ivec2(i + 2, row), 0);
#else
  corner = gl_VertexID; vec4 p0 = vec4(position, aO), p1 = aN, p2 = aC;
#endif
  float mine = floor(p0.w / 32.0 + 0.001); p0.w -= 32.0 * mine; float code = floor(p0.w * 0.5 + 0.0001); p0.w -= 2.0 * code; int tri = corner / 3; corner = corner % 3; float luck = fract((code > 4.5 ? mine : float(tri)) * 0.61803 + iA.w * 3.71);
  float s = sin(iA.w), c = cos(iA.w), tone = 1.0, face = 1.0, open = p0.w, thin = 0.0, dotted = 1.0, layer = 0.0, room = 9.0; mat2 turn = mat2(c, s, -s, c); vec2 uv = vec2(0.0); vec3 at, q, colour, n; vec2 cutting = vec2(0.0, 1.0);   // dotted: how many metres a dot of the pattern is wide
#ifdef TREE
  bool low = STEMS[int(iD.x + 0.5) / ${VARIANTS}] <= 0.0, wood = p2.w > 0.5, fine = p2.w > 0.15 && p2.w < 0.3;   // low: a mound: iB.zw is the slope it lies on; else it is how far the trunk leans
  vec3 k = vec3(iB.y * size, iB.x * min(1.0, size), iB.y * size); q = p0.xyz * k; at = q;
  if (code == 0.0) {                                                  // a trunk right in front of the eyes grows thin and is gone; so does the dark middle of a crown
    vec2 to = cameraPosition.xz - iA.xz - (low ? vec2(0.0) : iB.zw * clamp(cameraPosition.y - iA.y, 0.0, iB.x)); float off = length(vec3(to, max(0.0, cameraPosition.y - iA.y - iB.x)));
    if (wood) { float thick = STEMS[int(iD.x + 0.5) / ${VARIANTS}] * iB.y; q.xz *= smoothstep(thick + 0.2, thick + 0.7, off); } else q *= smoothstep(0.5, 2.2, off - length(q.xz));
  } else if (code < 2.5 && p2.w > 0.3) q.xz *= smoothstep(24.0, 42.0, d);   // the dark core of a conifer is for some way off
  q.xz = turn * q.xz; if (low) { float hill = length(iB.zw); q.y += dot(q.xz, iB.zw) * (1.0 - 0.4 * clamp(p0.y, 0.0, 1.0)) - (0.05 + 0.35 * hill) * iB.y * (1.0 - smoothstep(0.0, 0.3, p0.y)); } else q.xz += iB.zw * q.y;   // a mound sits in its slope: its foot follows it and goes well down into it, its top less so
  #ifndef BAKE
  float gust = 0.6 + 0.4 * sin(uTime * 1.2 + iA.w * 7.0) + 0.2 * sin(uTime * 2.9 + iA.w * 17.0 + p0.y * 3.0); q.xz += uWind.xy * min(uWind.z, 22.0) * 0.0017 * iB.x * p0.y * p0.y * gust;
  #endif
  colour = p2.rgb * (wood ? mix(vec3(1.0), iC.rgb, 0.35) : iC.rgb); open *= mix(1.0, 0.45 + 0.55 * p0.y, (0.75 - 0.5 * uCastOn) * iD.z); if (!wood) thin = 0.38;   // deep in a wood the lower half gets little light
#else
  p0.xyz *= lite; vec3 k = vec3(iB.y, iB.x, iB.y) * vec3(mix(0.55, 1.0, grow), grow, mix(0.55, 1.0, grow)); q = p0.xyz * k; at = q; q.xz = turn * q.xz;
  #ifdef PLANT
  float rooted = floor(p1.w / 16.0); p1.w = (p1.w - 16.0 * rooted) / 15.0; q.y += lite * k.x * dot(turn * (vec2(mod(rooted, 1024.0), floor(rooted / 1024.0)) / 64.0 - 8.0), vec2(hill.x, -hill.y));   // the root follows the slope, the rest grows upwards (packFoot in trees.js)
  #else
  { float t = length(hill), keep = 0.3 / max(t, 0.3); q.y += dot(q.xz, vec2(hill.x, -hill.y)) * keep - 0.62 * t * (1.0 - keep) * iB.y; }   // a stone lies along a gentle slope. On a steep one it stays round and sits deeper, or it would be a black cigar
  #endif
  float along = dot(iA.xz, uWind.xy), gust = 0.5 + 0.3 * sin(uTime * 1.9 - along * 0.33 + iA.w * 0.6) + 0.28 * sin(uTime * 0.7 - along * 0.085), y = max(p0.y, 0.0), push = step(0.9, iD.w) * min(0.7, uWind.z * 0.04 * gust) * y * y * iB.x; q.xz += uWind.xy * push; q.y -= 0.35 * push * y;
  #ifdef STONE
  colour = p2.rgb * iC.rgb * iC.rgb * (0.85 + 0.25 * p2.w);
  #else
  bool still = iD.w < 0.5, stony = still && iD.w > 0.2; colour = mix(p2.rgb * max(mix(iC.rgb * iC.rgb, iD.rgb * iD.rgb, p2.w), 0.4 * iC.rgb * iC.rgb), own, 0.92 * far); open = mix(open, 1.0, far); thin = 0.2 * iD.w;   // further off a plant takes on the colour of its ground, and of the light there
  #endif
#endif
  n = p1.xyz / max(k, vec3(1e-4)); n.xz = turn * n.xz; n = normalize(n);
#ifdef PLANT
  n = normalize(mix(n, normalize(vec3(-hill.x, 1.0, hill.y)), stony ? far : 0.45 + 0.55 * far));   // half the ground's own light from the start, so that pale things don't shine at dusk
#endif
  vec3 wp = iA.xyz + q, to = cameraPosition - wp; float dist = length(to), snow = p1.w * max(iC.w, 0.8 * uFresh); to /= dist; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);

  // which pattern, and where in it
#ifndef STONE
  if (code > 4.5) {                                                   // a fan from one root, or a petal: x how far along it, y the same times how far across
    const float M = 0.55; bool small = code > 9.5; float bend = small ? code - 5.0 : code, which = small ? mod(mine, 8.0) : floor(luck * 8.0); vec2 e = corner == 0 ? (bend == 7.0 ? vec2(M, 0.0) : bend == 8.0 ? vec2(M) : vec2(0.0)) : corner == 1 ? (bend == 6.0 ? vec2(M, 0.0) : bend == 7.0 ? vec2(M) : bend == 8.0 ? vec2(1.0) : vec2(1.0, 0.0)) : bend == 6.0 ? vec2(M) : bend > 6.5 && bend < 8.5 ? vec2(1.0, 0.0) : vec2(1.0);
    if (fract(luck * 5.0) > 0.5) e.y = e.x - e.y; uv = (vec2(mod(which, 4.0), floor(which * 0.25)) + 0.012 + 0.976 * e) * vec2(0.25, 0.5); layer = small ? ${PETAL}.0 : code > 8.5 ? ${NEEDLES}.0 : ${BLADES}.0; dotted = k.y * (small && (which < 1.5 || which > 6.5) ? 0.2 : 1.0) / 128.0;
  } else if (code > 2.5) {
    vec2 e = corner == 0 ? vec2(0.5, 1.0) : corner == 1 ? vec2(1.0, 0.0) : vec2(0.0);
  #ifdef TREE
    if (code > 3.5) {                                                 // a closed skin of leaves; seen from the side it comes apart into single ones, so that no straight edge shows
      vec3 way = mine > 0.5 ? LUMP[int(mine + 0.5) - 1] : p1.xyz; way.xz = turn * way.xz; face = dot(normalize(way), to); float wide = fine ? 0.85 : 0.95, edge = k.x * (fine ? 0.4 : int(iD.x + 0.5) / ${VARIANTS} == ${TREE_KINDS.indexOf('birch')} ? 0.1 : 0.16);
      e.y *= 0.866; if (luck > 0.5) e = e.yx; uv = e * edge / vec2(wide, wide * 0.5) + vec2(luck * 3.0, luck * 7.7); layer = fine ? ${NEEDLY}.0 : ${SKIN}.0; dotted = wide / 512.0; float by = fine ? 1.0 : smoothstep(5.0, 13.0, dist), firm = mix(18.0, 6.15, by); cutting = vec2(firm, 0.5 - firm * mix(0.47, -0.08, by)); face = fine ? 0.26 + 0.44 * abs(face) : 0.7 * face;   /* the heart of a low mound stays whole from close by, or its brushes would hang in the air */
    } else
  #endif
    {
  #ifdef TREE
      bool twiggy = p2.w > 0.04; float which = floor(luck * (twiggy ? 4.0 : 3.0)), h = (mine - 0.5) / 62.0, w = (mine - 1.0) * 2.39996; vec3 way = vec3(vec2(cos(w), sin(w)) * sqrt(1.0 - h * h), h).xzy; way.xz = turn * way.xz; face = mix(-0.1, 0.7, smoothstep(0.06, twiggy ? 0.2 : 0.3, abs(dot(way, to))));   // the same sums as facing() in trees.js; seen from its edge a spray is only a line, so it goes
      layer = floor(which * 0.5) + (twiggy ? p2.w > 0.1 ? ${PINE}.0 : ${LARCH}.0 : ${SPRAY}.0); dotted = k.y * (twiggy ? 0.066 : LEAFY) / 256.0;
  #else
      bool twiggy = mine > ${SPRUCE}.0 - 0.5; float which = twiggy ? floor(luck * 4.0) : mine > 2.5 ? 3.0 : floor(luck * 3.0); layer = floor(which * 0.5) + (twiggy ? ${PINE}.0 : ${SPRAY}.0); dotted = k.y * (twiggy ? 0.3 : which > 2.5 ? 0.4 : LEAFY) / 256.0; int i0 = tri * 9; vec3 o = texelFetch(uShape, ivec2(i0, row), 0).xyz, way = cross((texelFetch(uShape, ivec2(i0 + 3, row), 0).xyz - o) * k, (texelFetch(uShape, ivec2(i0 + 6, row), 0).xyz - o) * k); way.xz = turn * way.xz; face = mix(-0.1, 0.7, smoothstep(twiggy ? 0.03 : 0.15, twiggy ? 0.2 : 0.45, abs(dot(normalize(way), to))));
  #endif
      if (fract(luck * 5.0) > 0.5) e.x = 1.0 - e.x; uv = vec2((mod(which, 2.0) + 0.01 + 0.98 * e.x) * 0.5, 0.01 + 0.98 * e.y); }
  } else if (code > 0.5) {                                            // a fringe of twigs, or the leaves of a fern
    float v = code - 1.0; uv.y = 0.015 + 0.97 * v;
  #ifdef TREE
    uv = vec2(mine / 64.0 + floor(iA.w * 9.0) / 16.0, 0.015 + 0.47 * v); layer = ${SKIRT}.0; dotted = 0.011;
  #else
    uv.x = (length(p0.xz) + 0.8 * p0.y) * 0.5 - 0.03 * v + floor(iA.w * 9.0) * 0.0625; uv.y *= 0.125; layer = ${FERN}.0; dotted = k.y * 1.6 / 512.0;
  #endif
  } else {
    layer = ${STONE}.0; vec3 flat1 = mine > 0.5 ? vec3(equal(vec3(mine), vec3(1.0, 2.0, 3.0))) : abs(p1.xyz); uv = flat1.y > max(flat1.x, flat1.z) ? at.xz : flat1.x > flat1.z ? at.zy : at.xy;
  #ifdef TREE
    tone = wood ? 1.0 : 0.0; if (wood) { uv = vec2(mine / 63.0, at.y / 2.1); layer = p2.w > 1.5 ? ${BIRCH}.0 : ${BARK}.0; dotted = 0.0024; if (p2.w > 1.5) colour *= mix(0.45, 1.0, smoothstep(0.0, 1.1, at.y)); }
  #else
    uv = uv * (stony ? vec2(1.1, 2.2) : vec2(1.6, 3.2)) + luck; tone = stony ? 1.0 : still ? 0.5 : 0.0;
  #endif
  }
  #ifdef TREE
  if (wood && length(p0.xz) > 0.035) room = (dist - 1.2) * 1.8;   // a bough goes with its twigs
  #endif
  if (code > 0.5) { if (code < 3.5 || code > 4.5) { float sharp = clamp(dotted / (dist * uPx), 2.8, 6.0); cutting = vec2(sharp, 0.5 - 0.42 * sharp); }   // crisp: half covered pixels show as a grid of dots
  #ifdef TREE
    room = (dist - 1.2) * 1.8;                                        // whatever comes within 3 m of the eyes goes, twig by twig
  #else
    room = (dist - 0.45) * 3.2;                                       // a blade right before the eyes looks like a sword
  #endif
  }
  #ifdef TREE
  snow *= smoothstep(0.12, 0.5, n.y) * (code > 2.5 && p2.w < 0.04 || code > 3.5 ? 0.6 : smoothstep(0.15, 0.7, open)); if (!fine && code > 0.0 && code < 5.0) vFade.z = mix(0.95, 0.62, smoothstep(4.0, 14.0, dist)); vM.xy = vec2(at.x + 0.6 * at.z, at.y - 0.45 * at.z) * vec2(0.14, 0.28);   // from below or behind, leaves are darker and bare
  #else
  snow *= stony ? 1.25 * smoothstep(0.55, 0.9, n.y) : smoothstep(0.35, 0.95, n.y) * (code == 0.0 ? 1.6 : 1.0);
  #endif
#endif
#ifdef STONE
  vec3 sunny = wp + uSunDir * min(20.0, max(0.0, iA.y + iB.x + 0.1 - wp.y) / max(uSunDir.y, 0.06));   // a stone can't shade itself: it asks for the sun from the height of its own top
#else
  vec3 sunny = wp;
#endif
  float hz = aaHazeAmount(wp), sun = aaSun(sunny), sky = ${SKY} * (0.35 + 0.65 * open); vec3 clear = 1.0 - hz * (1.0 + vec3(-0.18, 0.0, 0.3) * uClear * (1.0 - hz)); vH = aaSky(vec3(-to.x, mix(max(-to.y, 0.03), 0.03, uClear), -to.z)) * (1.0 - clear);   // the same sums as in light.js
#ifdef STONE
  vec3 side = vec3(equal(vec3(mine), vec3(1.0, 2.0, 3.0))); vE1 = side.x > 0.5 ? vec3(-s, 0.0, c) : vec3(c, 0.0, s); vE2 = side.y > 0.5 ? vec3(-s, 0.0, c) : vec3(0.0, 1.0, 0.0); vN = n; vT = vec3(vec2(dot(q, vE1), dot(q, vE2)) * vec2(0.325, 0.65) + iA.w, ${STONE}.0); vB = vec4(sky, sun, iD.x, exp(-dist * 0.05)); vA = colour * mix(0.4, 1.0, open) * clear; vS = vec4(vec3(0.76, 0.81, 0.88) * mix(0.4, 1.0, open) * clear, snow);
#else
  vec3 lit = ((uSunCol * max(dot(n, uSunDir), 0.0) * sun + aaSoft(n) * sky) * mix(0.4, 1.0, open) + uSunCol * sun * thin * open * (0.35 + 0.65 * max(dot(-n, uSunDir), 0.0))) * clear;   // the last part: light through leaves
  vA = colour * lit; vS = vec4(vec3(0.76, 0.81, 0.88) * lit, snow); vT = vec3(uv, layer); vK = vec4(cutting, face, room); vM.z = tone;
#endif
#ifdef BAKE
  vA = vec3(dot(colour, vec3(0.3, 0.55, 0.15)) / (wood ? uMean.y : uMean.x) * mix(0.4, 1.0, open) * (0.7 + 0.3 * open), wood ? 1.0 : 0.0, 0.0); vS.a = snow; vK.w = 9.0;
#endif
}`;
const FRAGMENT = `${LIGHT_GLSL}
varying vec3 vT, vA, vH, vM; varying vec4 vK, vS; flat varying vec3 vFade; uniform sampler2DArray uPat;
#ifdef PICTURE
varying vec3 vW; uniform sampler2DArray uPic;
#endif
#ifdef STONE
varying vec3 vN; flat varying vec3 vE1, vE2; varying vec4 vB;
#endif
void main() {
#ifdef PICTURE
  vec4 t = texture(uPic, vT);
#elif defined(STONE)
  vec2 wide = vec2(${PAT_W}.0, ${PAT_H}.0), dx = dFdx(vT.xy) * wide, dy = dFdy(vT.xy) * wide; float a1 = dot(vec2(dx.x, dy.x), vec2(dx.x, dy.x)), b1 = dx.x * dx.y + dy.x * dy.y, c1 = dot(vec2(dx.y, dy.y), vec2(dx.y, dy.y)), r1 = length(vec2(0.5 * (a1 - c1), b1)), most = sqrt(0.5 * (a1 + c1) + r1), least = max(sqrt(max(0.5 * (a1 + c1) - r1, 0.0)), 0.2 * most), way = 0.5 * atan(b1, 0.5 * (a1 - c1) + 1e-9);
  vec2 far = vec2(cos(way), sin(way)) * (most - least) / wide; vec4 t = vec4(0.0); for (int i = 0; i < 5; i++) t += 0.2 * textureLod(uPat, vec3(vT.xy + far * (float(i) * 0.25 - 0.5), vT.z), log2(max(least, 0.5)));   // along the long side of what the pixel covers, so that a face seen from the side doesn't smear
#else
  vec4 t = texture(uPat, vT); vec2 cutting = vK.xy;
#endif
  float shade = 3.0 * t.r * t.r;
#ifdef STONE                                                         // grain and pits, light that follows them, snow and moss in the hollows
  vec2 g = (t.gb - 0.5) * 2.1 * vB.w; vec3 n = normalize(vN), e = vE1 * g.x + vE2 * g.y; n = normalize(n - e + n * dot(e, n));
  float up = normalize(vN).y, deep = clamp(vS.a, 0.0, 1.0), edge = mix(0.88, 0.34, deep);   // little snow: only on the very top and in the hollows there; much of it: a cap with a ragged edge
  vec3 a = mix(vA * shade, vec3(0.05, 0.07, 0.02) * (0.5 + 1.2 * t.a), vB.z * smoothstep(0.5, 0.6, up * 0.34 + t.a * 0.7)); a = mix(a, vS.rgb, smoothstep(edge, edge + 0.07, up * 0.62 + n.y * 0.18 + (t.a - 0.5) * 0.7) * smoothstep(0.02, 0.15, deep));
  gl_FragColor = aaOut(a * (uSunCol * max(dot(n, uSunDir), 0.0) * vB.y + aaSoft(n) * vB.x) + vH);
#else
  // Soft edges: al is the share of the pixel a leaf covers, and the picture's four samples a pixel take that share (alpha to coverage)
  #ifdef PICTURE
  float al = clamp(t.a * 2.8 - 0.65, 0.0, 1.0);
  #else
  float al = clamp(t.a * cutting.x + cutting.y - 2.2 * cutting.x * max(0.0, 0.7 - abs(vK.z)), 0.0, 1.0) * clamp(20.0 * vK.w - 60.0 * t.b, 0.0, 1.0);
  #endif
  al = floor(al * 4.0 + 0.5) * 0.25; if (al < 0.2) discard;           // whole samples: the card would lay whatever is between them out as a grid of dots
  #ifdef TREE
  if (vFade.x > 0.0 || vFade.y < 1.0) { float r = clamp(textureLod(uPat, vec3(vM.xy, ${STONE}.0), 4.0).a * 3.0 - 1.0, 0.0, 0.999); if (r < vFade.x || r >= vFade.y) discard; }   // half of one shape, half of the next, by clumps that fit each other
  #endif
  #ifdef BAKE
  float snow = clamp(vS.a * t.g, 0.0, 1.0) * (vT.z > ${SKIRT}.5 && abs(vT.z - ${STONE}.0) > 0.5 ? 0.42 : 1.0);   // the same share as from close by, below
  #else
    #ifdef PICTURE
  float snow = clamp(t.g * min(1.0, 2.2 * vS.a), 0.0, 1.0);          // the share of the crown that carries it
    #else
  float snow = smoothstep(-0.14, 0.14, t.g * (0.55 + 0.45 * t.b) - 0.72 + 0.92 * vS.a) * min(1.0, 3.0 * vS.a);   // a twig carries snow or it doesn't: half of it on every twig is mouse grey
  if (vT.z > ${SKIRT}.5 && abs(vT.z - ${STONE}.0) > 0.5) snow = smoothstep(-0.08, 0.08, t.g * t.b - 1.08 + 0.5 * vS.a);   // blades, brushes and leaves: a third of them at most, or a red bush turns into pale coral
    #endif
  #endif
  shade = mix(1.0, shade, vM.z); if (!gl_FrontFacing && vFade.z < 1.0) { shade *= vFade.z; snow = 0.0; }
  #ifdef BAKE
  if (al < 0.5) discard; gl_FragColor = vec4(clamp(shade * vA.x / 3.0, 0.0, 1.0), snow, vA.y, 1.0);
  #else
    #ifdef PICTURE
  vec3 own = mix(vA, vW, t.b);
    #else
  vec3 own = vA;
      #ifdef PLANT
  if (vT.z > ${PETAL}.0 - 0.5) own *= mix(vec3(0.42, 0.7, 0.72), vec3(1.0), t.g);   // the twigs of a broom are green, its flowers the plant's own colour
      #endif
    #endif
  gl_FragColor = aaOut(mix(own * shade, vS.rgb * (0.84 + 0.16 * min(shade, 1.15)), snow) + vH); gl_FragColor.a = al + 0.002;
  #endif
#endif
}`;
// TREES FURTHER OFF are pictures of the near ones: two upright cards for each tree, one with its picture from the east or west, one from the
// south or north (the back is the front in a mirror). Whichever fits better is drawn, and between the two they share the clumps.
const PIC_W = 128, PIC_H = 256, PICTURE_V = `${LIGHT_GLSL}
attribute vec4 iA, iB, iC, iD; uniform vec4 uBand, uBox[ROWS], uTone[ROWS]; uniform vec3 uBark[ROWS]; uniform sampler2D uLie;   // uBox: half the width, lowest and highest point, 0 pointed, 1 round, 2 a low mound
varying vec3 vT, vA, vH, vM, vW; varying vec4 vK, vS; flat varying vec3 vFade; ${OWN}
#define GONE { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
void main() {
  vFade = vec3(0.0, 2.0, 1.0); vT = vA = vH = vM = vW = vec3(0.0); vK = vS = vec4(0.0); if (aaBuilt(iA.xyz)) GONE
  int r = int(iD.x + 0.5); vec4 box = uBox[r]; bool mound = box.w > 1.5; float ball = min(box.w, 1.0);
  float d = distance(iA.xyz + vec3(0.0, iB.x * 0.4, 0.0), cameraPosition), own = OWN, from = 1.0 - smoothstep(uBand.x + own, uBand.y + own, d), keep = mound ? 1.05 - 1.1 * smoothstep(${THIN_LOW_M[0].toFixed(1)}, ${THIN_LOW_M[1].toFixed(1)}, d) : 1.05 - 0.6 * smoothstep(${THIN_M[0].toFixed(1)}, ${THIN_M[1].toFixed(1)}, d), size = clamp((keep - iD.y) / 0.05, 0.0, 1.0) / sqrt(clamp(keep, mound ? 0.6 : 0.1, 1.0)); if (from >= 1.0 || size <= 0.0) GONE
  vec3 off = cameraPosition - iA.xyz; float flat1 = max(length(off.xz), 0.01), s = sin(iA.w), c = cos(iA.w), lift = 0.5 * clamp(off.y / flat1, 0.0, 1.2); vec2 to = off.xz / flat1, local = vec2(dot(vec2(c, s), to), dot(vec2(-s, c), to));
  float t = atan(local.y, local.x) / 1.5707963, even = 1.0 - smoothstep(0.35, 0.65, 2.0 * abs(fract(t * 0.5 + 0.5) - 0.5)), odd = position.z, side = odd > 0.5 ? 2.0 * floor(t * 0.5) + 1.0 : 2.0 * floor(t * 0.5 + 0.5), split = from + (1.0 - from) * even;
  if (odd > 0.5) { if (even >= 1.0) GONE vFade.x = split; } else { if (even <= 0.0) GONE vFade.x = from; if (even < 1.0) vFade.y = split; }
  vec3 right = vec3(to.y, 0.0, -to.x), up = normalize(vec3(-to.x * lift, 1.0, -to.y * lift)); float y = mix(box.y, box.z, position.y) * iB.x * min(1.0, size); vec3 q = right * position.x * box.x * iB.y * size + up * y;
  if (mound) { float above = off.y / flat1 - dot(to, iB.zw); q = right * position.x * box.x * iB.y * size + vec3(0.0, y, 0.0) + vec3(to.x, 0.0, to.y) * (0.5 - position.y) * 1.5 * box.x * iB.y * size * clamp(above / sqrt(1.0 + above * above), 0.0, 1.0); }   // from above a mound is as deep as it is wide: its picture leans back over the slope, from its near edge to its far one
  vM.xy = vec2(dot(vec2(c, s) + 0.6 * vec2(-s, c), q.xz), q.y - 0.45 * dot(vec2(-s, c), q.xz)) * vec2(0.14, 0.28);
  if (mound) q.y += dot(q.xz, iB.zw) * (1.0 - 0.4 * position.y); else q.xz += iB.zw * y;
  vec3 wp = iA.xyz + q, n = normalize(right * position.x * mix(0.45, 0.8, ball) + vec3(to.x, 0.0, to.y) * 0.4 + vec3(0.0, mound ? 0.25 + 0.7 * position.y : mix(0.72, 1.3 * position.y - 0.4, ball), 0.0)), v = normalize(wp - cameraPosition); float open = mix(1.0, 0.45 + 0.55 * position.y, 0.75 * iD.z); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  float hz = aaHazeAmount(wp), sun = aaSun(wp); vec3 clear = 1.0 - hz * (1.0 + vec3(-0.18, 0.0, 0.3) * uClear * (1.0 - hz)), lit = ((uSunCol * max(dot(n, uSunDir), 0.0) * sun + aaSoft(n) * ${SKY} * (0.35 + 0.65 * open)) * mix(0.4, 1.0, open) + uSunCol * sun * 0.38 * open * (0.35 + 0.65 * max(dot(-n, uSunDir), 0.0))) * clear;
  vH = aaSky(vec3(v.x, mix(max(v.y, 0.03), 0.03, uClear), v.z)) * (1.0 - clear); vec3 tone = uTone[r].rgb * iC.rgb; if (mound) { vec3 g = vec3(mod(iD.w, 32.0) / 31.0, mod(floor(iD.w / 32.0), 64.0) / 63.0, floor(iD.w / 2048.0) / 31.0); tone = mix(tone, g * g, 0.6 * smoothstep(${NEAR_M[1].toFixed(1)}, ${THIN_LOW_M[1].toFixed(1)}, d)); } vA = tone * lit; vW = uBark[r] * mix(vec3(1.0), iC.rgb, 0.35) * lit; vS = vec4(vec3(0.76, 0.81, 0.88) * lit, max(iC.w, 0.8 * uFresh)); vec2 pic = vec2(0.5 + (mod(side, 4.0) > 1.5 ? -0.5 : 0.5) * position.x, position.y); vT = vec3(mound ? vec2(pic.y, 1.0 - pic.x) : pic, float(2 * r) + odd); vM.z = 1.0;
}`;
const SHRINK = `uniform sampler2D uFrom; uniform float uBlock; void main() {   // one dot of a picture from a block of dots of the large drawing; a trunk stays to be seen when it is thinner than a dot
  ivec2 at = ivec2(gl_FragCoord.xy) * int(uBlock); int n = int(uBlock), step1 = max(1, n / 8); vec4 c = vec4(0.0), bark = vec4(0.0); float count = 0.0; for (int j = 0; j < n; j += step1) for (int i = 0; i < n; i += step1) { vec4 t = texelFetch(uFrom, at + ivec2(i, j), 0); if (t.b > 0.5) bark += vec4(t.rgb, 1.0) * t.a; else c += vec4(t.rgb, 1.0) * t.a; count += 1.0; }
  float more = 3.0 - 2.7 * smoothstep(0.02, 0.2, c.a / count); c += bark * more; c.rgb /= max(c.a, 1e-4);   // but not among leaves, or it would shine through the crown
  gl_FragColor = vec4(sqrt(c.r), c.gb, min(1.0, c.a / count));
}`;

// 36 layers of 128 x 256 dots and their smaller copies, 6 MB. A dot holds: square root of a third of the brightness | snow | bark or leaf | how much is covered
function treePictures(renderer, shapes, body, mat) {
  const n = shapes.rows, rt = new THREE.WebGLArrayRenderTarget(PIC_W, PIC_H, 2 * n, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false }); if (!renderer) return rt; rt.texture.mipmaps = Array.from({ length: 9 }, () => ({}));
  const B = 4, big = new THREE.WebGLRenderTarget(PIC_W * B, PIC_H * B, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), U = { uFrom: { value: big.texture }, uBlock: { value: B } }, shrink = sheet(SHRINK, U), room = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, 0, 1, 900), old = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  const lum = (c) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2], one = new THREE.InstancedInterleavedBuffer(new Float32Array(STRIDE), STRIDE), FAR = 400; renderer.setClearColor(0, 0); eye.matrixAutoUpdate = true;
  for (let r = 0; r < n; r++) {
    const [w, y0, y1, form] = shapes.box[r], low = form > 1.5, id = TREE_KINDS[r / VARIANTS | 0], h = (HEIGHT_M[id][0] + HEIGHT_M[id][1]) / 2, g = body(r, one), m = new THREE.Mesh(g, mat); m.frustumCulled = false; g.instanceCount = 1; one.array.set([0, 0, 0, 0, h, h, 0, 0, 1, 1, 1, 1, r, 0, 0, 0]); one.needsUpdate = true; room.add(m);
    mat.uniforms.uMean.value.set(lum(shapes.tone[r]), lum(shapes.bark[r])); mat.uniforms.uPx.value = h * (low ? 2 * w : y1 - y0) / (PIC_H * B) / FAR; [eye.left, eye.right, eye.bottom, eye.top] = (low ? [y0, y1, -w, w] : [-w, w, y0, y1]).map((v) => v * h); eye.updateProjectionMatrix();   // a low mound lies on its side: it is wider than high, and so is the picture then. Upright, its smaller copies were two dots wide: a plank
    for (const side of [0, 1]) { eye.position.set(side ? 0 : FAR, 0, side ? FAR : 0); eye.up.set(low ? -side : 0, low ? 0 : 1, low ? 1 - side : 0); eye.lookAt(0, 0, 0); eye.updateMatrixWorld(); renderer.setRenderTarget(big); renderer.clear(); renderer.render(room, eye); for (let k = 0; k < 9; k++) { U.uBlock.value = B << k; shrink.draw(renderer, rt, 2 * r + side, k, Math.max(1, PIC_W >> k), Math.max(1, PIC_H >> k)); } }
    room.remove(m); g.dispose();
  }
  renderer.setClearColor(clear, alpha); renderer.setRenderTarget(old); big.dispose(); shrink.dispose(); return rt;
}
// Where a trunk or a stone meets the ground: a small dark patch that follows the bumps (9 heights each). It fades with the sun, and more
// where real shadows are drawn.
const SHADE_V = `${LIGHT_GLSL} attribute vec4 iA, iB, iC, iD; varying float vR, vK;
void main() {
  int i = int(position.x + 0.5), k = i % 3, e = (i / 3 + (k == 2 ? 1 : 0)) % 8; float h = k == 0 ? 0.0 : e < 4 ? iB[e] : iC[e - 4], g = float(e) * 0.78539816, r = k == 0 ? 0.0 : iA.w; vR = k == 0 ? 0.0 : 1.0;
  vec3 p = iA.xyz + vec3(cos(g) * r, h + 0.04, -sin(g) * r); float d = distance(p, cameraPosition); vK = iD.x * (1.0 - 0.8 * aaCastHere(p)) * (0.3 + 0.7 * aaSun(p) * clamp(dot(uSunCol, vec3(0.3, 0.55, 0.15)), 0.0, 1.0)) * (1.0 - aaHazeAmount(p)) * (1.0 - smoothstep(${(SHADE_M * 0.7).toFixed(1)}, ${SHADE_M.toFixed(1)}, d)); p.y += 0.002 * d; p += normalize(cameraPosition - p) * min(0.02 + 0.015 * d, 0.4 * d);   // a little towards the eye, so the ground never cuts it
  gl_Position = aaBuilt(iA.xyz) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, SHADE_F = `varying float vR, vK; void main() { float k = 1.0 - vR; gl_FragColor = vec4(0.0, 0.004, 0.012, vK * k * k * (3.0 - 2.0 * k)); }`;

export function create(ctx) {
  const { land, light, state, camera, bus } = ctx, group = new THREE.Group(), scatter = createScatter(land), gone = [], split = (ctx.split ?? 26) + 1; group.name = 'plants'; group.matrixAutoUpdate = false; const pat = patterns(ctx.renderer), px = { value: 0.0008 }, all = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), lie = ctx.parts?.ground?.material?.uniforms?.uLie ?? { value: all }; all.needsUpdate = true; gone.push(pat, all);
  // soft edges by alpha to coverage; the blending only keeps the canvas itself from turning see-through where a leaf covers half a pixel
  const soft = { alphaToCoverage: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  const material = (defines, own = {}) => { const m = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, defines, ...(!defines.STONE && soft), uniforms: { ...light.U, uBand: { value: new THREE.Vector4(-1, -1, -1, -1) }, uReach: { value: new THREE.Vector2(1, 1) }, uShape: { value: null }, uPat: { value: pat.texture }, uPx: px, uLie: lie, ...own } }); gone.push(m); return m; };
  const picture = (data, tris, rows) => { const t = new THREE.DataTexture(data, tris * 9, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; gone.push(t); return { value: t }; };   // 3 corners x 3 dots a triangle
  const corners = (tris) => { const p = new Float32Array(tris * 9); for (let i = 0; i < tris * 3; i++) p[i * 3] = i; return new THREE.BufferAttribute(p, 3); };
  const inter = (geo, buf) => { ['iA', 'iB', 'iC', 'iD'].forEach((id, i) => geo.setAttribute(id, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); return geo; };
  const add = (geo, mat, far) => { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; if (far) m.layers.set(1); m.renderOrder = mat.defines?.PLANT ? -0.5 : mat.defines?.TREE ? -0.4 : mat.defines?.STONE ? 0.5 : 0.4; group.add(m); return m; };   // plants and trees before the ground (0), whose shader is dear and is left out where they hide it; then the shade on all that, then stones

  // TREES. One tree is 16 numbers: x, height, -y, turn | height, width, lean x, lean z | tint r g b, snow | shape row, rank, wood, the colour of the ground under a low mound
  const shapes = treeShapes(), chunks = [], scratch = new Float32Array(CHUNK_CELLS * CHUNK_CELLS * STRIDE), ranks = new Uint8Array(CHUNK_CELLS * CHUNK_CELLS), change = { value: new THREE.Vector4(NEAR_M[0], NEAR_M[1] - 8, 0, 0) }, nearMat = material({ TREE: 1 }, { uBand: change });
  const srcs = shapes.near.map((v) => new THREE.InterleavedBuffer(v, CORNER)), body = (r, buf) => { const g = new THREE.InstancedBufferGeometry(), S = srcs[r]; g.setAttribute('position', new THREE.InterleavedBufferAttribute(S, 3, 0)); g.setAttribute('aO', new THREE.InterleavedBufferAttribute(S, 1, 3)); g.setAttribute('aN', new THREE.InterleavedBufferAttribute(S, 4, 4)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(S, 4, 8)); return inter(g, buf); };
  const taking = material({ TREE: 1, BAKE: 1 }, { uMean: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 } }); taking.alphaToCoverage = false; taking.blending = THREE.NoBlending; const pics = treePictures(ctx.renderer, shapes, body, taking); gone.push(pics);
  const cards = new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, -1, 0, 1, 1, 0, 1, 1, 1, 1, -1, 1, 1]), 3), order = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]), 1), flat = (l) => l.flat();   // corner, height, which of the two
  const farMat = new THREE.ShaderMaterial({ vertexShader: PICTURE_V, fragmentShader: FRAGMENT, side: THREE.DoubleSide, defines: { TREE: 1, PICTURE: 1, ROWS: shapes.rows }, ...soft, uniforms: { ...light.U, uBand: change, uPat: { value: pat.texture }, uPic: { value: pics.texture }, uLie: lie, uBox: { value: flat(shapes.box) }, uTone: { value: flat(shapes.tone) }, uBark: { value: flat(shapes.bark) } } }); gone.push(farMat);
  for (let r = 0; r < CHUNKS; r++) for (let c = 0; c < CHUNKS; c++) chunks.push({ ix: (c - CHUNKS / 2) * CHUNK_CELLS, iy: (r - CHUNKS / 2) * CHUNK_CELLS, n: 0, data: null, ends: new Uint16Array(RANKS), mesh: null });
  const gap = (c, x, y) => { const x0 = c.ix * TREE_CELL_M, y0 = c.iy * TREE_CELL_M, dx = Math.max(x0 - x, 0, x - x0 - CHUNK_M), dy = Math.max(y0 - y, 0, y - y0 - CHUNK_M); return Math.sqrt(dx * dx + dy * dy); };
  let queue = chunks.slice().sort((a, b) => gap(b, state.x, state.y) - gap(a, state.x, state.y)), row = 0, made = 0, fresh = true;
  const put = (o) => { const k = made * STRIDE, S = scratch; S[k] = o.x; S[k + 1] = o.z; S[k + 2] = -o.y; S[k + 3] = o.yaw; S[k + 4] = o.h; S[k + 5] = o.h * o.w; S[k + 6] = o.leanX; S[k + 7] = -o.leanY; S[k + 8] = o.r; S[k + 9] = o.g; S[k + 10] = o.b; S[k + 11] = o.snow; S[k + 12] = o.kind * VARIANTS + o.variant; S[k + 13] = o.rank; S[k + 14] = o.wood; S[k + 15] = o.ground; ranks[made++] = Math.min(RANKS - 1, o.rank * RANKS | 0); };
  function growWood(until) {                                          // a few rows of squares at a time; the chunk nearest to the start first
    while (queue.length) {
      const c = queue[queue.length - 1]; if (!row) made = 0; scatter.trees(c.ix, c.iy + row, c.ix + CHUNK_CELLS, c.iy + row + 14, put); row += 14;
      if (row >= CHUNK_CELLS) {
        queue.pop(); row = 0; c.n = made; fresh = true;
        if (made) {                                                   // shuffled groups first, so a far chunk can stop early
          const at = new Uint16Array(RANKS); c.ends.fill(0); for (let i = 0; i < made; i++) c.ends[ranks[i]]++; for (let r = 1; r < RANKS; r++) at[r] = at[r - 1] + c.ends[r - 1]; for (let r = 1; r < RANKS; r++) c.ends[r] += c.ends[r - 1];
          c.data = new Float32Array(made * STRIDE); let lo = 1e9, hi = -1e9; for (let i = 0; i < made; i++) { const t = at[ranks[i]]++ * STRIDE; for (let q = 0; q < STRIDE; q++) c.data[t + q] = scratch[i * STRIDE + q]; const z = scratch[i * STRIDE + 1]; if (z < lo) lo = z; if (z > hi) hi = z; }
          const g = inter(new THREE.InstancedBufferGeometry(), new THREE.InstancedInterleavedBuffer(c.data, STRIDE)); g.setAttribute('position', cards); g.setIndex(order); g.instanceCount = made; g.boundingSphere = new THREE.Sphere(new THREE.Vector3((c.ix + CHUNK_CELLS / 2) * TREE_CELL_M, (lo + hi) / 2 + 9, -(c.iy + CHUNK_CELLS / 2) * TREE_CELL_M), Math.hypot(CHUNK_M * 0.71, (hi - lo) / 2 + 12)); gone.push(g); c.mesh = add(g, farMat, true);
        }
      }
      if (performance.now() > until) return;
    }
  }
  // Near: one instanced mesh for each shape in use, refilled with what is in view
  const pools = [], CAP = 256;
  const pool = (r) => pools[r] ??= (() => {
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(CAP * STRIDE), STRIDE), g = body(r, buf); buf.setUsage(THREE.DynamicDrawUsage); g.instanceCount = 0; gone.push(g);
    const p = { buf, geo: g, n: 0, close: 0, mesh: add(g, nearMat, false) }; p.mesh.frustumCulled = false; p.mesh.onBeforeRender = (_r, _s, cam) => { g.instanceCount = cam.far < 100 ? p.close : p.n; }; return p;   // the pass for things close by needs only the closest
  })();
  let around = new Float32Array(1024 * STRIDE), count = 0, ax = 1e9, ay = 1e9, seen = ''; const nearest = new Int32Array(1024);
  function gather(x, y) {                                             // the trees within reach of the near step, copied together
    ax = x; ay = y; count = 0; fresh = false; const R = NEAR_M[1] + 26, R2 = R * R;
    for (const c of chunks) if (c.data && gap(c, x, y) < R) for (let i = 0, d = c.data; i < d.length; i += STRIDE) { const dx = d[i] - x, dy = -d[i + 2] - y; if (dx * dx + dy * dy > R2) continue; if ((count + 1) * STRIDE > around.length) { const w = new Float32Array(around.length * 2); w.set(around); around = w; } const t = count++ * STRIDE; for (let q = 0; q < STRIDE; q++) around[t + q] = d[i + q]; }
  }
  function send(i) { const p = pool(around[i + 12]); if (p.n >= CAP) return p; const t = p.n++ * STRIDE, A = p.buf.array; for (let q = 0; q < STRIDE; q++) A[t + q] = around[i + q]; return p; }
  function pickTrees(s) {
    if (fresh || (s.x - ax) ** 2 + (s.y - ay) ** 2 > 400) { gather(s.x, s.y); seen = ''; }
    const yaw = s.yaw * Math.PI / 180, pit = s.pitch * Math.PI / 180, ex = s.x, ey = s.z + s.eye, ez = -s.y, cp = Math.cos(pit), sp = Math.sin(pit), sy = Math.sin(yaw), cy = Math.cos(yaw), tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect, kv = Math.sqrt(1 + tv * tv), kh = Math.sqrt(1 + th * th);
    const key = ex * 7 + ey * 13 + ez * 17 + yaw * 1000 + pit * 777 + th * 3; if (key === seen) return; seen = key;   // nothing moved: the lists still hold
    for (const p of pools) if (p) p.n = p.close = 0; let m = 0;
    for (let k = 0; k < count; k++) {
      const i = k * STRIDE, h = around[i + 4], dx = around[i] - ex, dy = around[i + 1] + h * 0.4 - ey, dz = around[i + 2] - ez, d2 = dx * dx + dy * dy + dz * dz; if (d2 > NEAR_M[1] * NEAR_M[1]) continue;
      const r = h * 0.62 + around[i + 5] * 0.3 + 1, f = dx * sy * cp + dy * sp - dz * cy * cp; if (f < -r) continue; const a = dx * cy + dz * sy; if (Math.abs(a) > f * th + r * kh) continue; const b = -dx * sy * sp + dy * cp + dz * cy * sp; if (Math.abs(b) > f * tv + r * kv) continue;
      if (f - r < split) send(i).close++; else if (m < nearest.length) nearest[m++] = i;   // the passes are cut by depth, not by distance: at the picture's edge something 26 m deep is 40 m away
    }
    for (let k = 0; k < m; k++) send(nearest[k]);
    for (const p of pools) if (p) { p.mesh.visible = p.n > 0; p.geo.instanceCount = p.n; if (p.n) { p.buf.clearUpdateRanges(); p.buf.addUpdateRange(0, p.n * STRIDE); p.buf.needsUpdate = true; } }
  }
  function thinFar(x, y) { for (const c of chunks) if (c.mesh) { const near = gap(c, x, y), t = Math.min(1, Math.max(0, (near - THIN_M[0]) / (THIN_M[1] - THIN_M[0]))), keep = 1.05 - 0.6 * t * t * (3 - 2 * t); c.mesh.geometry.instanceCount = c.ends[Math.min(RANKS - 1, Math.ceil(keep * RANKS) - 1)]; } }

  // FIELDS of small things in square tiles round the walker: made when he comes near, dropped behind him, arrays used again
  function field({ size, reach, full, cap, tris, mat, fill, high, whole = true, exact = false, lite = 0 }) {
    const Colour = exact ? Float32Array : Uint8Array, corner = corners(tris), tiles = new Map(), spare = [], K = Math.ceil(reach / size) + 1, ring = []; let lx = 1e9, ly = 1e9, late = true;
    for (let j = -K; j <= K; j++) for (let i = -K; i <= K; i++) ring.push([i, j, i * i + j * j]); ring.sort((a, b) => a[2] - b[2]);
    // how deep in the picture the nearest (side -1) or furthest (1) corner of a tile's box lies: the passes are cut by depth
    const depth = (t, cam, side) => { const e = cam.matrixWorld.elements, c = t.mesh.geometry.boundingSphere.center, h = size / 2 + 1; return (e[12] - c.x) * e[8] + (e[13] - c.y) * e[9] + (e[14] - c.z) * e[10] + side * (h * (Math.abs(e[8]) + Math.abs(e[10])) + t.tall * Math.abs(e[9])); };
    const away = (tx, ty, x, y) => { const dx = Math.max(tx * size - x, 0, x - (tx + 1) * size), dy = Math.max(ty * size - y, 0, y - (ty + 1) * size); return Math.sqrt(dx * dx + dy * dy); };
    const fresh = () => { const t = { a: new Float32Array(cap * 4), b: new Float32Array(cap * 4), c: new Colour(cap * 4), d: new Colour(cap * 4), ends: new Uint16Array(RANKS), n: 0, tx: 0, ty: 0, tall: 0 }, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', corner); t.at = [['iA', t.a], ['iB', t.b], ['iC', t.c], ['iD', t.d]].map(([id, arr], i) => { const q = new THREE.InstancedBufferAttribute(arr, 4, i > 1 && !exact); g.setAttribute(id, q); return q; }); g.boundingSphere = new THREE.Sphere(); gone.push(g); t.mesh = add(g, mat, false); t.mesh.onBeforeRender = (_r, _s, cam) => { g.instanceCount = (cam.far < 100 ? depth(t, cam, -1) < cam.far : depth(t, cam, 1) > cam.near) ? t.show : 0; }; return t; };   // two passes, near and far: only the tiles each can see
    function build(tx, ty, key) {
      const t = spare.pop() ?? fresh(); t.tx = tx; t.ty = ty; t.n = fill(tx, ty, t); let lo = 1e9, hi = -1e9; for (let i = 0; i < t.n; i++) { const z = t.a[i * 4 + 1]; if (z < lo) lo = z; if (z > hi) hi = z; }
      if (t.n) { for (const q of t.at) { q.clearUpdateRanges(); q.addUpdateRange(0, t.n * 4); q.needsUpdate = true; } const b = t.mesh.geometry.boundingSphere; b.center.set((tx + 0.5) * size, (lo + hi) / 2 + high / 2, -(ty + 0.5) * size); t.tall = (hi - lo) / 2 + high; b.radius = Math.hypot(size * 0.71 + 1, t.tall); } t.mesh.visible = t.n > 0; tiles.set(key, t);
    }
    return {
      tiles, done: () => !late,
      update(x, y, until) {
        if (!late && (x - lx) ** 2 + (y - ly) ** 2 < 2.25) return; const cx = Math.floor(x / size), cy = Math.floor(y / size); lx = x; ly = y; late = false;
        for (const [key, t] of tiles) if (away(t.tx, t.ty, x, y) > reach + size) { t.mesh.visible = false; tiles.delete(key); spare.push(t); }
        for (const [i, j] of ring) { const tx = cx + i, ty = cy + j, key = (tx + 4096) * 8192 + ty + 4096; if (tiles.has(key) || away(tx, ty, x, y) > reach + 2) continue; if (performance.now() > until) { late = true; break; } build(tx, ty, key); }
        for (const t of tiles.values()) { const d = away(t.tx, t.ty, x, y) - 2, far = Math.min(1, Math.max(0, (reach - d) / (reach - full))) ** (1 / 0.7); if (lite) t.mesh.geometry.setDrawRange(0, 3 * (d > LITE_M[1] ? lite : tris)); t.show = whole ? t.n : far <= 0 ? 0 : t.ends[Math.min(RANKS - 1, Math.ceil(far * RANKS) - 1)]; t.mesh.visible = t.show > 0; t.mesh.geometry.instanceCount = t.show; }
      },
    };
  }
  const P = plantShapes(), S = stoneShapes(), pulled = (define, shape, reach) => material({ PULL: 1, [define]: 1 }, { uShape: shape, uReach: { value: new THREE.Vector2(...reach) } });
  const small = field({ size: PLANT_TILE_M, reach: PLANTS_M[1], full: PLANTS_M[0], cap: 4 * PLANT_TILE_M * PLANT_TILE_M, tris: PLANT_TRIS, mat: pulled('PLANT', picture(P.data, PLANT_TRIS, P.rows), PLANTS_M), fill: scatter.plants, high: 1.6, whole: false, lite: LITE });
  const big = field({ size: STONE_TILE_M, reach: STONES_M[1], full: STONES_M[0], cap: 144, tris: STONE_TRIS, mat: pulled('STONE', picture(S.data, STONE_TRIS, S.rows), STONES_M), fill: scatter.stones, high: 4, lite: 60 });
  const shadeMat = new THREE.ShaderMaterial({ uniforms: { ...light.U }, vertexShader: SHADE_V, fragmentShader: SHADE_F, depthWrite: false, side: THREE.DoubleSide, ...soft, alphaToCoverage: false, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); gone.push(shadeMat);
  let into = null, discs = 0; const T = {}, N = SHADE_TILE_M / TREE_CELL_M;
  function disc(x, y, r, dark) { const k = discs++ * 4, z = land.height(x, y), t = into; t.a[k] = x; t.a[k + 1] = z; t.a[k + 2] = -y; t.a[k + 3] = r; for (let e = 0; e < 8; e++) { const g = e * Math.PI / 4, v = land.height(x + Math.cos(g) * r, y + Math.sin(g) * r) - z; if (e < 4) t.b[k + e] = v; else t.c[k + e - 4] = v; } t.d[k] = dark; }
  const shade = field({ size: SHADE_TILE_M, reach: SHADE_M, full: SHADE_M, cap: 2 * N * N, tris: 8, mat: shadeMat, high: 2, exact: true, fill(tx, ty, t) {
    into = t; discs = 0; scatter.trees(tx * N, ty * N, tx * N + N, ty * N + N, (o) => { const m = o.h * o.w, r = STEM[TREE_KINDS[o.kind]]; disc(o.x, o.y, r ? 0.5 + 5 * r * m : m * (o.kind === low ? 0.34 : 0.8), 0.5); });
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (scatter.stone(tx * N + i, ty * N + j, T) && T.size > 0.45) disc(T.x, T.y, T.size * T.w * 1.35, 0.5); return discs;
  } });

  let hurry = true, fx = 1e9, fy = 1e9; const off = bus.on('teleport', () => { hurry = true; });
  return {
    object: group, scatter, chunks, small, big, shade, pools,
    update(s) {
      const until = performance.now() + (hurry ? HURRY_MS : FRAME_MS); if (ctx.renderer) px.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, ctx.renderer.domElement.height);
      small.update(s.x, s.y, until); big.update(s.x, s.y, until); shade.update(s.x, s.y, until); if (queue.length) growWood(until);
      if (hurry && small.done() && big.done() && shade.done() && !queue.length) hurry = false;
      if (fresh || (s.x - fx) ** 2 + (s.y - fy) ** 2 > 900) { fx = s.x; fy = s.y; thinFar(s.x, s.y); }
      pickTrees(s);
    },
    settled: () => !queue.length && small.done() && big.done() && shade.done() && !fresh,
    dispose() { off(); for (const g of gone) g.dispose(); gone.length = 0; },
  };
}
