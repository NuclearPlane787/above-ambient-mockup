// Things to steer by: arches, towers, lone boulders, great trees ... one every few hundred metres, from the layout's hand-placed list
// (layout.marks: { id, kind, x, y, yaw_deg, size_m }; the kinds are in src/marks.js). marks-rock.js and marks-living.js make the
// shapes, in a worker; this file draws them:
//   far, from 170 m to the edge of the map: up to 500 triangles each, all together in one or two draw calls;
//   near: up to 9,000, one mesh each, asked for while you are still 320 m away. Between the two they change over dot by dot.
// One shader for both. What is too small to see from where you stand (cracks, grain, lichen) fades out by itself.
import * as THREE from '../../vendor/three.module.js';
import { BIOMES } from '../colour.js';
import { LIGHT_GLSL } from './light.js';
import { stonesOf } from './rocks.js';
import { MARKS, seedOf, reachOf } from '../marks.js';
import { SHAPES as ROCK, build } from './marks-rock.js';

export const NEAR_M = [138, 170], ASK_M = 320, DROP_M = 420, EXTRA_M = [3400, 3800], LEAST_PX = 1.5;
const PAGE = 60000, PAGE_I = 180000, SHEET_TEXELS = 128, SHEET_M = 560, SHADE = 0.4, THINGS = 0.5, living = await import('./marks-living.js').then((m) => m.SHAPES, () => null) ?? {};   // the other half of the shapes, if it is there
const st = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, linear = (c) => c.map((v) => Math.pow(v / 255, 2.2)), mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const VERTEX = `attribute vec4 aN, aC; attribute vec2 aU; uniform vec2 uBand; uniform float uTall;
#ifdef NEAR
uniform vec4 uAt, uMine; uniform float uHere;
#else
attribute vec4 aAt, aMine; attribute float aId; uniform sampler2D uReady;
#endif
uniform sampler2D uLie; varying vec3 vWp, vN, vC, vP; varying vec2 vX; varying float vUp; flat varying vec4 vMine; flat varying float vFade, vLook, vSky;   // vLook: one kind of surface to a triangle; vSky: how much sky its place sees, as the ground beside it has it (g of ground.js's map): below a cliff rock must not shine
void main() {
#ifdef NEAR
  vec4 at = uAt; vMine = uMine; float ready = uHere;
#else
  vec4 at = aAt; vMine = aMine; float ready = texelFetch(uReady, ivec2(int(aId + 0.5), 0), 0).r;
#endif
  vSky = max(textureLod(uLie, (at.xz + 4040.0) / 8080.0, 0.0).g, 0.46); vWp = position; vP = position - at.xyz; vN = aN.xyz; vC = aC.rgb * aC.rgb; vX = vec2(aN.w, aC.a); vLook = aU.y; vUp = aU.x;
  float d = distance(at.xyz + vec3(0.0, at.w * 0.5, 0.0), cameraPosition); vFade = mix(1.0, smoothstep(uBand.x, uBand.y, d), ready);        // how much of it is the far shape
#ifdef NEAR
  bool gone = vFade >= 1.0;
#else
  bool gone = vFade <= 0.0 || at.w * projectionMatrix[1][1] * uTall * 0.5 / d < ${LEAST_PX.toFixed(1)};
#endif
  if (gone) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 v = viewMatrix * vec4(position, 1.0); v.xyz *= 1.0 - 0.004 * smoothstep(60.0, 900.0, -v.z); gl_Position = projectionMatrix * v;   // far away it wins against coarser ground
}`;
export const FRAGMENT = `varying vec3 vWp, vN, vC, vP; varying vec2 vX; varying float vUp; flat varying vec4 vMine; flat varying float vFade, vLook, vSky; ${LIGHT_GLSL}
float h1(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// smooth noise 0..1 and which way it rises
vec4 nd(vec3 x) {
  vec3 i = floor(x), w = fract(x), u = w * w * (3.0 - 2.0 * w), du = 6.0 * w * (1.0 - w); vec2 o = vec2(1.0, 0.0);
  float a = h1(i), b = h1(i + o.xyy), c = h1(i + o.yxy), d = h1(i + o.xxy), e = h1(i + o.yyx), f = h1(i + o.xyx), g = h1(i + o.yxx), h = h1(i + o.xxx), k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z, du * (vec3(k1, k2, k3) + u.yzx * vec3(k4, k5, k6) + u.zxy * vec3(k6, k4, k5) + k7 * u.yzx * u.zxy));
}
// the flat chip of rock a point lies on: its own three numbers, and how far off the next chip is
vec4 chip(vec3 p) {
  vec3 b = floor(p - 0.5), id = b; float d1 = 9.0, d2 = 9.0;
  for (int i = 0; i < 8; i++) { vec3 c = b + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2)), r = c + 0.5 + 0.7 * (h3(c) - 0.5) - p; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) d2 = d; }
  return vec4(h3(id + 17.0) - 0.5, sqrt(d2) - sqrt(d1));
}
// round holes of all sizes, 0..1
float pores(vec3 p) {
  vec3 b = floor(p - 0.5); float k = 0.0;
  for (int i = 0; i < 8; i++) { vec3 c = b + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2)), h = h3(c); float r = 0.06 + 0.4 * h.x * h.x; k = max(k, 1.0 - smoothstep(r * 0.55, r, distance(c + 0.5 + 0.55 * (h.yzx - 0.5), p))); }
  return k;
}
const mat3 TWIST = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);   // small specks are laid out askew: square to a wall you see the squares they are made of
void main() {
  float dither = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
#ifdef NEAR
  if (dither < vFade) discard;
#else
  if (dither >= vFade) discard;
#endif
  vec3 g = normalize(vN), eye = normalize(vWp - cameraPosition); if (!gl_FrontFacing) g = -g; vec3 n = g, a = vC, p = vP + vMine.z, bump = vec3(0.0); int look = int(vLook + 0.5); float open = vX.x, band = vX.y, px = max(length(dFdx(vP)), length(dFdy(vP)));
  #define SHOWN(size) (1.0 - smoothstep(0.2, 0.65, px / (size)))
  float s1 = SHOWN(0.75), s2 = SHOWN(0.2), s3 = mix(0.3, 1.0, SHOWN(0.16)) * (1.0 - smoothstep(0.15, 0.3, px)), tone = 1.0, dark = 0.0, gloss = 0.0, thin = 0.0, grow = 1.0;
  vec4 big = nd(p * 0.4), mid = nd(p * 1.35 + 11.0), fine = vec4(0.5, vec3(0.0)), grain = fine; if (s2 > 0.0) fine = nd(p * 4.7 + 5.0);
  if (s3 > 0.0 && look != 5 && look < 7) { float lv = clamp(log2(0.5 / max(px, 1e-5)), -2.0, 8.5), li = floor(lv), k = lv - li; vec3 q = TWIST * p; grain = mix(nd(q * exp2(li) + li * 7.3), nd(q * exp2(li + 1.0) + li * 7.3 + 7.3), k); k = inversesqrt(k * k + (1.0 - k) * (1.0 - k)); grain = vec4(0.5 + (grain.x - 0.5) * k, (grain.yzw * TWIST) * k); }   // the finest grain is two to four pixels wide from any distance: with less, rock looks out of focus beside grass
  tone = 0.8 + 0.4 * big.x + (mid.x - 0.5) * 0.4 * s1; float speck = mix(0.4, 1.0, SHOWN(0.02));
  if (look <= 2) {                                                    // rock: swells, bumps, grain; then what each kind has of its own
    bump = mid.yzw * 0.16 * s1 + fine.yzw * 0.24 * s2 + grain.yzw * 0.26 * s3; tone += (fine.x - 0.5) * 0.5 * s2 + (grain.x - 0.5) * 0.45 * s3;
    float w = SHOWN(0.4); if (w > 0.0) { vec4 c = chip(p * 2.1 + big.x * 0.8); bump += c.xyz * 0.26 * w; tone += c.x * 0.07 * w; dark += (1.0 - smoothstep(0.0, 0.03 + px * 2.0, c.w)) * 0.34 * w * step(0.1, c.y) * smoothstep(0.56, 0.74, mid.x + 0.2 * (fine.x - 0.5)); }   // here and there the edge of a chip has opened: a line round every one would be crazy paving
    if (look != 2) { vec4 q = chip(p * vec3(0.62, 0.5, 0.62) + 0.12 * mid.yzw + 0.03 * fine.yzw); dark += (1.0 - smoothstep(0.004, 0.016 + px, q.w)) * SHOWN(0.06) * step(0.12, q.x) * 0.8; }   // a few long joints
  }
  if (look == 0) tone *= 1.0 + (0.34 * smoothstep(0.56, 0.76, grain.x) - 0.34 * (1.0 - smoothstep(0.24, 0.44, grain.x))) * speck;   // feldspar and mica
  if (look == 1) {                                                    // beds: hard and soft layers, thin sheets inside them
    float y = vP.y + vMine.z * 3.0 + 0.4 * big.x + 0.08 * mid.x, t = y * 1.9, i = floor(t), f = t - i, w = SHOWN(0.5), h = h1(vec3(i, 3.0, 7.0)), u = y * 11.0, w2 = SHOWN(0.09); vec3 red = vec3(1.18, 0.82, 0.62);
    a *= mix(vec3(1.0), mix(vec3(0.8 + 0.4 * h), red * (0.75 + 0.35 * h), step(0.62, h) * band), w * (0.35 + 0.65 * band)); tone *= 1.0 + (h1(vec3(floor(u), 5.0, 1.0)) - 0.5) * 0.3 * w2;
    float e = smoothstep(0.0, 0.07, f) * smoothstep(1.0, 0.86, f), on = smoothstep(0.3, 0.62, nd(vec3(p.x * 0.45, i * 7.3, p.z * 0.45)).x) * (0.3 + 0.7 * h1(vec3(i, 9.0, 2.0))); dark += (1.0 - e) * 0.55 * SHOWN(0.13) * on; bump.y += ((1.0 - smoothstep(0.0, 0.12, f)) - smoothstep(0.84, 1.0, f)) * 0.6 * on * SHOWN(0.16);
  }
  if (look == 2) {                                                    // lava and basalt: pores, a grey bloom where the weather gets at it, joints across the columns
    float w = SHOWN(0.05); if (w > 0.0) dark += pores(TWIST * p * 11.0) * w * (band > 0.02 ? 0.22 : 0.6); a = mix(a, vec3(0.115, 0.108, 0.1), clamp(0.55 * g.y + 0.5 * (mid.x - 0.35), 0.0, 0.55)); grow = 0.45;
    if (band > 0.02) { float side = 1.0 - smoothstep(0.35, 0.7, abs(g.y)), t = vP.y * (0.55 + 0.5 * band) + band * 41.0, e = abs(fract(t) - 0.5); dark += (1.0 - smoothstep(0.012, 0.03 + px, e)) * 0.55 * SHOWN(0.08) * side; bump *= mix(1.0, 0.6, side); tone *= 1.0 + 0.12 * sin(vP.y * 9.0 + band * 60.0 + fine.x * 2.0) * side * SHOWN(0.4); }
  }
  if (look == 3) {                                                    // old ice, as in the glacier's own wall: matt and grainy, in layers, with fine dirt in some of them
    vec4 e = nd(vec3(p.x * 0.35, vP.y * 2.1 + mid.x * 0.7, p.z * 0.35)), t = nd(vec3(p.x * 0.6, vP.y * 7.0 + mid.x * 1.6, p.z * 0.6)); float w = SHOWN(0.4), w2 = SHOWN(0.12); bump = nd(p * vec3(2.3, 1.1, 2.3)).yzw * 0.26 * SHOWN(0.45) + fine.yzw * 0.18 * s2 + grain.yzw * 0.09 * s3; bump.y += (e.z * 0.16 * w + t.z * 0.1 * w2);
    a *= mix(vec3(0.82, 0.93, 1.0), vec3(1.14, 1.1, 1.06), smoothstep(0.25, 0.7, big.x * 0.5 + e.x * 0.5)); tone = 0.84 + 0.12 * mid.x + (fine.x - 0.5) * 0.16 * s2 + (grain.x - 0.5) * 0.16 * s3; dark = 0.4 * smoothstep(0.62, 0.8, e.x) * w + 0.22 * smoothstep(0.62, 0.78, t.x) * w2; gloss = 0.14; thin = 0.16; grow = 0.0;
  }
  if (look == 4) {                                                    // quartz: broken faces, each with its own light, rust in the cracks
    float w = SHOWN(0.7), w2 = SHOWN(0.22); vec3 t = p + 0.25 * vec3(mid.x, big.x, fine.x); vec4 c = chip(t * vec3(1.5, 0.62, 1.5)), e = chip(t * vec3(4.8, 1.5, 4.8)); float some = smoothstep(0.35, 0.62, nd(p * 0.9 + 77.0).x); bump = c.xyz * 0.36 * w + e.xyz * 0.3 * w2 * some + fine.yzw * 0.16 * s2 + grain.yzw * 0.14 * s3; tone = 0.86 + 0.14 * big.x + c.y * 0.08 * w + e.z * 0.06 * w2 * some + (fine.x - 0.5) * 0.14 * s2 + (grain.x - 0.5) * 0.26 * s3;
    float crack = (1.0 - smoothstep(0.0, 0.05 + px, c.w)) * w; a = mix(a, vec3(0.42, 0.24, 0.12), clamp(crack, 0.0, 1.0) * 0.6 * smoothstep(0.5, 0.7, mid.x)); a = mix(a, vec3(0.5, 0.52, 0.56), smoothstep(0.62, 0.8, big.x) * 0.5); gloss = 0.32; thin = 0.2; grow = 0.2;
  }
  if (look == 5) { vec4 w = nd(p * vec3(13.0, 0.9, 13.0)), k = nd(p * vec3(34.0, 2.2, 34.0)); float s = SHOWN(0.07), u = SHOWN(0.03); bump = w.yzw * vec3(1.0, 0.1, 1.0) * 0.3 * s + k.yzw * vec3(1.0, 0.1, 1.0) * 0.22 * u; tone = 0.86 + 0.28 * mid.x + (w.x - 0.5) * 0.6 * s + (k.x - 0.5) * 0.5 * u; dark += smoothstep(0.7, 0.8, w.x) * 0.5 * s; grow = 0.4; }   // wood: fibres and splits
  if (look == 6) { bump = mid.yzw * 0.08 * s1 + fine.yzw * 0.12 * s2 + grain.yzw * 0.14 * s3; tone = 0.9 + 0.2 * mid.x + (grain.x - 0.5) * 0.22 * s3; grow = 0.15; }
  if (look == 7) {                                                    // a mass of leaves, leaf by leaf up close, and lit like the loose ones that hang over it
    float w = SHOWN(0.11); vec4 c = chip(p * 5.0 + mid.yzw * 0.3); bump = mid.yzw * 0.4 * s1 + c.xyz * 1.1 * w; tone = (0.78 + 0.44 * mid.x) * mix(1.0, 1.12 + 0.9 * c.y, w); dark += (1.0 - smoothstep(0.02, 0.16, c.w)) * 0.55 * w; open = 0.35 + 0.65 * open; grow = 0.0;
  }
  bump -= n * dot(bump, n); n = normalize(n - bump);
  // what settles on it: lichen where it's old and damp enough, moss on its foot and shoulders, snow on top
  a *= tone * (1.0 - clamp(dark, 0.0, 0.9));
  if (grow * max(vMine.y, vMine.w) > 0.01) {                          // on ice, leaves and dry or frozen country nothing grows, and nothing is worked out
    float l = nd(p * 1.9 + 50.0).x * 0.6 + mix(0.5, fine.x, s2) * 0.4, rag = (grain.x - 0.5) * 0.34 + (fine.x - 0.5) * 0.2, lichen = vMine.y * grow * smoothstep(0.7, 0.78, l + rag + 0.14 * vMine.y) * 0.5, spots = vMine.y * grow * smoothstep(0.48, 0.32, mid.x) * SHOWN(0.12), moss = vMine.w * grow * smoothstep(0.58, 0.72, 0.55 * g.y + 0.5 * l + 0.4 * (1.0 - smoothstep(0.0, 1.2, vUp)) - 0.1 + rag);
    if (spots > 0.0) spots *= smoothstep(0.72, 0.8, nd(TWIST * p * 9.5 + 70.0).x * 0.7 + 0.3 * grain.x);
    a = mix(a, mix(vec3(0.27, 0.29, 0.19), vec3(0.4, 0.39, 0.33), smoothstep(0.35, 0.65, mid.x)) * (0.75 + 0.5 * fine.x), lichen); a = mix(a, vec3(0.36, 0.17, 0.04), spots * 0.65); a = mix(a, vec3(0.045, 0.075, 0.018) * (0.3 + 0.6 * fine.x + 0.8 * grain.x), moss * 0.85);
  }
  float s = max(vMine.x, 0.85 * uFresh), edge = mix(0.88, 0.56, s), snow = smoothstep(edge, edge + 0.1, g.y + (mid.x - 0.5) * 0.22 * s1 + (fine.x - 0.5) * 0.16 * s2 + (grain.x - 0.5) * 0.12) * smoothstep(look == 3 ? 0.35 : 0.03, look == 3 ? 0.6 : 0.22, s); snow = max(snow, (1.0 - smoothstep(0.0, 0.55 * s + 0.001, vUp + (mid.x - 0.5) * 0.7)) * smoothstep(0.6, 0.8, s) * step(0.0, g.y + 0.6));   /* under 0.6 the ground beside it is as likely bare: a white collar there would be a mistake */
  if (look == 8) { snow = 1.0; if (vUp < 0.1 * (mid.x + fine.x) - 0.04) discard; }   /* a drift against a boulder: its rim is ragged, not the edge of a mesh */
  vec3 white = mix(vec3(0.63, 0.7, 0.79), vec3(0.73, 0.77, 0.82), clamp(0.5 + 1.1 * (mid.x - 0.5) + 0.6 * (big.x - 0.5), 0.0, 1.0)) * (0.95 + 0.1 * fine.x) * (1.0 - 0.2 * smoothstep(0.55, 1.0, dot(g, uSunDir))); float sky = mix(vSky, 0.5 + 0.5 * vSky, snow);   // the snow of ground.js, in the same light
  a = mix(a * mix(0.55, 1.0, open), white, snow); n = normalize(mix(n, g, snow * 0.8)); gloss *= 1.0 - snow; thin *= 1.0 - snow;
  // the shape that throws its shadow is coarser than the one you see up close and stands out over it here and there: the sun is asked for 1.4 m further up the light and half a metre off the surface, or it would shade itself in spots
  float sun = aaSun(vWp + uSunDir * 1.4 + g * 0.5); vec3 c = a * (uSunCol * max(dot(n, uSunDir), 0.0) * sun + aaSoft(n) * sky * (0.18 + 0.82 * open));
  if (look == 7) c += a * uSunCol * sun * (1.0 - snow) * 0.4 * (0.3 + 0.7 * max(dot(-n, uSunDir), 0.0));
  if (thin > 0.0) c += a * uSunCol * sun * thin * (0.45 + 0.55 * max(dot(eye, uSunDir), 0.0)) * open + a * uSkyCol * vSky * thin * 0.6;       // light that comes through it
  if (gloss > 0.0) { vec3 r = reflect(eye, n); r.y = abs(r.y) + 0.02; float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(-eye, n), 0.0, 1.0), 5.0); c = mix(c, aaSky(normalize(r)), f * gloss * (0.3 + 0.7 * open)); c += uSunCol * sun * pow(max(dot(normalize(r), uSunDir), 0.0), 90.0) * gloss * 0.9 * step(0.0, dot(n, uSunDir)); }
  gl_FragColor = aaOut(aaHaze(c, vWp));
}`;

// The ground beside each thing: its own shadow, thrown along the sunlight onto the land as it really lies, and the dark close round its
// foot. A fine sheet over the ground takes the sun's share off whatever is below it, so it's right on any ground and by
// moonlight. It's drawn after the land and before the things (SHADE, THINGS: the order plants.js keeps too), so
// it never darkens their own feet.
const SHEET_V = `attribute vec2 uv2; varying vec3 vWp; varying vec2 vUv; void main() { vWp = position; vUv = uv2; vec3 p = position; float d = distance(p, cameraPosition); p += normalize(cameraPosition - p) * min(0.05 + 0.014 * d, 0.3 * d); vec4 v = viewMatrix * vec4(p, 1.0); v.xyz *= 1.0 - 0.004 * smoothstep(60.0, 900.0, -v.z); gl_Position = projectionMatrix * v; }`;
const SHEET_F = `varying vec3 vWp; varying vec2 vUv; uniform sampler2D uMask; uniform vec2 uSoft; ${LIGHT_GLSL}
void main() {
  vec2 o = vec2(0.7 / ${SHEET_TEXELS}.0, 0.0), m = 0.25 * (texture2D(uMask, vUv + o).rg + texture2D(uMask, vUv - o).rg + texture2D(uMask, vUv + o.yx).rg + texture2D(uMask, vUv - o.yx).rg), e = smoothstep(0.0, 0.12, min(vUv, 1.0 - vUv)); float edge = e.x * e.y * uSoft.x;
  vec3 sun = uSunCol * max(uSunDir.y, 0.0) * aaSun(vWp), r = uSkyCol * 0.92 / (sun + uSkyCol + 1e-5), k = mix(vec3(1.0), r, smoothstep(0.12, 0.7, m.r) * edge * uSoft.y * (1.0 - aaCastHere(vWp))) * (1.0 - 0.6 * m.g * edge); if (min(k.r, min(k.g, k.b)) > 0.985) discard;
  gl_FragColor = vec4(pow(mix(k, vec3(1.0), aaHazeAmount(vWp)), vec3(1.0 / 2.6)), 1.0);
}`;
function createSheet(o, land, light) {
  const M = SHEET_TEXELS, Q = 64, R = Math.min(60, o.reach * 1.25 + Math.min(34, 2.3 * o.size)), H = new Float32Array((Q + 1) * (Q + 1)), P = new Float32Array((Q + 1) * (Q + 1) * 3), T = new Float32Array((Q + 1) * (Q + 1) * 2), I = new Uint16Array(Q * Q * 6), mask = new Uint8Array(M * M * 2), one = new Uint8Array(M * M), two = new Uint8Array(M * M), cell = 2 * R / Q; let row = 0, kx = 9, ky = 9, kz = 9;
  const tex = new THREE.DataTexture(mask, M, M, THREE.RGFormat, THREE.UnsignedByteType); tex.minFilter = tex.magFilter = THREE.LinearFilter; const soft = { value: new THREE.Vector2(0, 1) }, geo = new THREE.BufferGeometry(), mat = new THREE.ShaderMaterial({ vertexShader: SHEET_V, fragmentShader: SHEET_F, side: THREE.DoubleSide, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, uniforms: { ...light.U, uMask: { value: tex }, uSoft: soft } }), mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.renderOrder = SHADE;
  const high = (x, z) => { const a = Math.min(Q - 0.001, Math.max(0, (x - o.x + R) / cell)), b = Math.min(Q - 0.001, Math.max(0, (z + o.y + R) / cell)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * (Q + 1) + i; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + Q + 1] * (1 - u) + H[k + Q + 2] * u) * v; };
  function blur(a, b) { for (let j = 1; j < M - 1; j++) for (let i = 1, k = j * M + 1; i < M - 1; i++, k++) b[k] = (a[k] * 2 + a[k - 1] + a[k + 1] + a[k - M] + a[k + M] + 1) / 6; }
  // paint every triangle's shadow into a square picture of the ground: D: towards the light; low: only what is this close to the ground
  function paint(D, low) {
    one.fill(0); const V = o.solid.position, n = V.length / 3, u = new Float32Array(n), v = new Float32Array(n), k = M / (2 * R), F = o.solid.index, up = o.solid.aU;
    for (let i = 0; i < n; i++) { let x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2]; const X = x, Y = y, Z = z; for (let r = 0; r < 3; r++) { const s = Math.min(6 * o.size, Math.max(0, (Y - high(x, z)) / D.y)); x = X - D.x * s; z = Z - D.z * s; } u[i] = (x - o.x + R) * k; v[i] = (z + o.y + R) * k; }
    for (let t = 0; t < F.length; t += 3) {
      const a = F[t], b = F[t + 1], c = F[t + 2]; if (low && Math.min(up[a * 2], up[b * 2], up[c * 2]) > low) continue; if (Math.max(up[a * 2], up[b * 2], up[c * 2]) < -0.2) continue; const x0 = Math.max(1, Math.floor(Math.min(u[a], u[b], u[c]) - 0.3)), x1 = Math.min(M - 2, Math.ceil(Math.max(u[a], u[b], u[c]) - 0.3)), y0 = Math.max(1, Math.floor(Math.min(v[a], v[b], v[c]) - 0.3)), y1 = Math.min(M - 2, Math.ceil(Math.max(v[a], v[b], v[c]) - 0.3)), d = (u[b] - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (v[b] - v[a]); if (Math.abs(d) < 1e-6) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = x + 0.5, w = y + 0.5, e = ((u[b] - q) * (v[c] - w) - (u[c] - q) * (v[b] - w)) / d, f = ((u[c] - q) * (v[a] - w) - (u[a] - q) * (v[c] - w)) / d; if (e > -0.08 && f > -0.08 && e + f < 1.08) one[y * M + x] = 255; }
    }
  }
  return {
    mesh, R, done: () => row > Q && kx < 9,
    update(D, dist, until) {
      if (row <= Q) {                                                 // the ground under the sheet, a few rows a frame
        while (row <= Q && performance.now() < until) { for (let i = 0; i <= Q; i++) { const x = o.x - R + i * cell, z = -o.y - R + row * cell, k = row * (Q + 1) + i; H[k] = o.floats ? o.z : land.height(x, -z); P[k * 3] = x; P[k * 3 + 1] = H[k]; P[k * 3 + 2] = z; T[k * 2] = i / Q; T[k * 2 + 1] = row / Q; } row++; } if (row <= Q) return;
        for (let j = 0, k = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * (Q + 1) + i; I.set([a, a + Q + 1, a + 1, a + 1, a + Q + 1, a + Q + 2], k); k += 6; } geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('uv2', new THREE.BufferAttribute(T, 2)); geo.setIndex(new THREE.BufferAttribute(I, 1)); geo.computeBoundingSphere();
        paint({ x: 0, y: 1, z: 0 }, 1.6); for (let r = 0; r < 3; r++) { blur(one, two); blur(two, one); } for (let i = 0; i < M * M; i++) mask[i * 2 + 1] = one[i]; mesh.visible = true;
      }
      soft.value.set(1 - st(420, 560, dist), st(0.05, 0.13, D.y)); if (D.y > 0.05 && Math.abs(D.x - kx) + Math.abs(D.y - ky) + Math.abs(D.z - kz) > 0.009 && performance.now() < until) { kx = D.x; ky = D.y; kz = D.z; paint(D, 0); blur(one, two); for (let i = 0; i < M * M; i++) mask[i * 2] = two[i]; tex.needsUpdate = true; return true; } if (D.y <= 0.05) kx = 0; return false;
    },
    dispose() { geo.dispose(); mat.dispose(); tex.dispose(); },
  };
}

export function create(ctx) {
  const { land, light, layout, camera, canvas, cover } = ctx, group = new THREE.Group(), gone = [], mine = []; group.name = 'marks'; group.matrixAutoUpdate = false;
  const shapeOf = (kind) => ROCK[kind] ?? living[kind], ask = (m) => Number.isFinite(m?.x) && Number.isFinite(m?.y) && shapeOf(m.kind);
  // Where each stands, and what the country makes of it. All of it from the land, once
  const list = (Array.isArray(layout?.marks) ? layout.marks : []).filter(ask).map((m, id) => {
    const T = MARKS[m.kind] ?? {}, k = land.kind(m.x, m.y), w = land.water(m.x, m.y), size = m.size_m > 0 ? m.size_m : T.size?.[1] ?? 6, yaw = Number(m.yaw_deg) || 0, z = T.floats && w && w.depth > 0.3 ? w.level : land.height(m.x, m.y), wet = Math.min(1, Math.max(0, k.wet));
    const bio = BIOMES[k.id] ?? BIOMES.tundra, at = cover ? (Math.min(cover.n - 1, Math.max(0, Math.round((4032 - m.y) / 4))) * cover.n + Math.min(cover.n - 1, Math.max(0, Math.round((m.x + 4032) / 4)))) * 4 : 0, bare = cover ? [cover.albedo[at], cover.albedo[at + 1], cover.albedo[at + 2]] : bio.a;
    const snow = T.bare ? 0 : k.ice ? Math.max(0.6, k.snow) : k.snow, white = [0.76, 0.81, 0.88], soil = k.ice ? [0.7, 0.78, 0.84] : mix3(linear(bare), white, snow), earth = k.ice ? soil : mix3(linear(bare), white, st(0.6, 0.8, k.snow));   // soil: what the land looks like from afar; earth: what lies right at its foot
    return { id, mark: m, kind: m.kind, x: m.x, y: m.y, z, yaw, size, seed: seedOf(m), look: T.look ?? 'plain', share: T.ground ?? 0, rock: stonesOf(land)(k, m.x, m.y), soil, earth, floats: !!(T.floats && w && w.depth > 0.3), reach: reachOf({ ...m, size_m: size }), mine: [snow, (T.look === 'wood' || T.look === 'leaf' ? 0.3 : 0.9) * st(-19, -4, k.mean) * (0.35 + 0.65 * wet) * (k.geology === 'lava' || k.geology === 'volcanic' ? 0.5 : 1), 0, st(0.5, 0.85, wet) * st(-3, 5, k.mean)], d: 1e9, far: 0, near: 0, here: 0, mesh: null, extra: null, sheet: null, solid: null, wants: false };
  });
  for (const o of list) o.mine[2] = 20 + (Math.abs(o.seed) % 97) * 0.61;
  const patchOf = (o) => {                                            // how the land lies round its foot, in the shape's own axes
    const n = 17, r = o.reach * 1.45 + 2, h = new Float32Array(n * n); if (o.floats) return { r, n, h }; const c = Math.cos(o.yaw * Math.PI / 180), s = Math.sin(o.yaw * Math.PI / 180);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i / (n - 1) * 2 - 1) * r, v = (j / (n - 1) * 2 - 1) * r; h[j * n + i] = land.height(o.x + u * c + v * s, o.y - u * s + v * c) - o.z; } return { r, n, h };
  };
  const job = (o, near) => ({ id: o.id, near, kind: o.kind, size: o.size, seed: o.seed, x: o.x, y: o.y, z: o.z, yaw: o.yaw, look: o.look, share: o.share, rock: o.rock, soil: o.soil, earth: o.earth, bank: o.mine[0], patch: o.patch ??= patchOf(o) });

  // ---- drawing ----
  const N = Math.max(1, list.length), here = new Float32Array(N), ready = new THREE.DataTexture(here, N, 1, THREE.RedFormat, THREE.FloatType); ready.needsUpdate = true; gone.push(ready);
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; gone.push(white);
  const shared = { ...light.U, uLie: ctx.parts?.ground?.material?.uniforms?.uLie ?? { value: white }, uBand: { value: new THREE.Vector2(...NEAR_M) }, uTall: { value: 900 } }, material = (own, defines = {}) => { const m = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, defines, uniforms: { ...shared, ...own } }); gone.push(m); return m; };
  const farMat = material({ uReady: { value: ready } }), pages = [];
  const put = (geo, id, arr, size, norm = false) => { const b = new THREE.BufferAttribute(arr, size, norm); geo.setAttribute(id, b); return b; };
  function page() {                                                   // room for the far shapes of many marks, filled as they arrive
    const g = new THREE.BufferGeometry(), at = [put(g, 'position', new Float32Array(PAGE * 3), 3), put(g, 'aN', new Int8Array(PAGE * 4), 4, true), put(g, 'aC', new Uint8Array(PAGE * 4), 4, true), put(g, 'aU', new Float32Array(PAGE * 2), 2), put(g, 'aAt', new Float32Array(PAGE * 4), 4), put(g, 'aMine', new Float32Array(PAGE * 4), 4), put(g, 'aId', new Float32Array(PAGE), 1)], index = new THREE.BufferAttribute(new Uint16Array(PAGE_I), 1);
    g.setIndex(index); g.setDrawRange(0, 0); const mesh = new THREE.Mesh(g, farMat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.layers.set(1); mesh.renderOrder = THINGS; group.add(mesh); gone.push(g); const p = { g, at, index, v: 0, i: 0 }; pages.push(p); return p;
  }
  function addFar(o, m) {
    const v = m.position.length / 3, n = m.index.length; if (v > PAGE || n > PAGE_I) return console.warn(`marks: ${o.kind} has a far shape of ${n / 3} triangles`); let p = pages[pages.length - 1]; if (!p || p.v + v > PAGE || p.i + n > PAGE_I) p = page();
    const [P, A, C, U, T, M, D] = p.at; P.array.set(m.position, p.v * 3); A.array.set(m.aN, p.v * 4); C.array.set(m.aC, p.v * 4); U.array.set(m.aU, p.v * 2); for (let i = p.v; i < p.v + v; i++) { T.array.set([o.x, o.z, -o.y, o.size], i * 4); M.array.set(o.mine, i * 4); D.array[i] = o.id; } for (let i = 0; i < n; i++) p.index.array[p.i + i] = m.index[i] + p.v;
    for (const a of p.at) { a.addUpdateRange(p.v * a.itemSize, v * a.itemSize); a.needsUpdate = true; } p.index.addUpdateRange(p.i, n); p.index.needsUpdate = true; p.v += v; p.i += n; p.g.setDrawRange(0, p.i);
  }
  function addNear(o, m) {
    const g = new THREE.BufferGeometry(); put(g, 'position', m.position, 3); put(g, 'aN', m.aN, 4, true); put(g, 'aC', m.aC, 4, true); put(g, 'aU', m.aU, 2); g.setIndex(new THREE.BufferAttribute(m.index, 1)); g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, defines: { NEAR: 1 }, uniforms: { ...shared, uAt: { value: new THREE.Vector4(o.x, o.z, -o.y, o.size) }, uMine: { value: new THREE.Vector4(...o.mine) }, uHere: { value: 0 } } }); o.mesh = new THREE.Mesh(g, mat); o.mesh.matrixAutoUpdate = false; o.mesh.visible = false; o.mesh.renderOrder = THINGS; group.add(o.mesh);
  }
  const drop = (o) => { if (o.mesh) { group.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose(); o.mesh = null; } o.near = 0; o.here = 0; if (here[o.id]) { here[o.id] = 0; ready.needsUpdate = true; } };

  // ---- getting the shapes: the nearest first, near ones before far ones, one at a time ----
  let worker = null, busy = 0, given = false; const arrived = [], boxes = [];
  if (list.length && typeof Worker !== 'undefined') try { worker = new Worker(new URL('./marks-rock.js', import.meta.url), { type: 'module', name: 'marks' }); worker.onmessage = (e) => { busy--; arrived.push(e.data); feed(); }; worker.onerror = (e) => { console.warn('marks: no worker, so shapes are made between frames:', e?.message ?? ''); worker.terminate(); worker = null; busy = 0; for (const o of list) { if (o.far === 1) o.far = 0; if (o.near === 1) o.near = 0; } }; } catch { worker = null; }
  function next() { let best = null, c = 1e18, near = false; for (const o of list) { if (o.wants && !o.near && o.d < c) { best = o; c = o.d; near = true; } if (!o.far && o.d + 330 < c) { best = o; c = o.d + 330; near = false; } } if (best) { if (near) best.near = 1; else best.far = 1; } return best && job(best, near); }
  function feed() { while (worker && busy < 2) { const j = next(); if (!j) return; busy++; worker.postMessage(j); } }
  function take(r) {
    const o = list[r.id]; if (r.error) { console.warn(`marks: ${o.kind} ${o.mark.id}: ${r.error}`); if (r.near) o.near = 3; else o.far = 3; return; }
    if (r.near) { if (o.near !== 1) return; o.near = 2; addNear(o, r.mesh); return; } o.far = 2; o.has = r.extra; o.solid = r.mesh; addFar(o, r.mesh); mine.push(...r.boxes); if (given) ctx.body.solids.push(...r.boxes); else boxes.push(...r.boxes);
  }
  function extras(o, s) {                                             // steam, cloth, leaves: whatever a mesh can't do, made by the shape itself
    if (!o.has) return; if (!o.extra && o.d < EXTRA_M[0]) { try { const f = shapeOf(o.kind)(o.size, o.seed, o.floats ? undefined : (x, y) => land.height(...world(o, x, y)) - o.z)?.extra; o.extra = f?.(ctx, { id: o.mark.id, kind: o.kind, x: o.x, y: o.y, z: o.z, yaw_deg: o.yaw, size_m: o.size, seed: o.seed }) ?? {}; if (o.extra.object) group.add(o.extra.object); } catch (e) { console.warn(`marks: ${o.kind} ${o.mark.id}: ${e.message}`); o.extra = {}; } }
    else if (o.extra && o.d > EXTRA_M[1]) { if (o.extra.object) group.remove(o.extra.object); o.extra.dispose?.(); o.extra = null; } o.extra?.update?.(s);
  }
  const world = (o, x, y) => { const c = Math.cos(o.yaw * Math.PI / 180), s = Math.sin(o.yaw * Math.PI / 180); return [o.x + x * c + y * s, o.y - x * s + y * c]; };

  const sheetOff = (o) => { if (o.sheet) { group.remove(o.sheet.mesh); o.sheet.dispose(); o.sheet = null; } };
  let lx = 1e9, ly = 1e9;
  return {
    object: group, list, pages, get worker() { return !!worker; },
    update(s) {
      if (!list.length) return; if (!given && ctx.body?.solids) { given = true; ctx.body.solids.push(...boxes); boxes.length = 0; }
      shared.uTall.value = canvas?.height || 900;
      if ((s.x - lx) ** 2 + (s.y - ly) ** 2 > 16) { lx = s.x; ly = s.y; for (const o of list) { o.d = Math.hypot(o.x - s.x, o.y - s.y); o.wants = o.d < ASK_M; if (o.near === 2 && o.d > DROP_M) drop(o); if (o.near === 1 && o.d > DROP_M) o.near = 0; } feed(); }
      for (let i = 0; i < 6 && arrived.length; i++) take(arrived.shift()); if (!worker) { const j = next(); if (j) { try { take({ id: j.id, near: j.near, ...build(j, living) }); } catch (e) { take({ id: j.id, near: j.near, error: e.message }); } } }
      for (const o of list) { if (o.near === 2) { if (o.here < 1) { o.here = Math.min(1, o.here + (s.dt > 0.001 ? s.dt * 3 : 1)); here[o.id] = o.here; ready.needsUpdate = true; o.mesh.material.uniforms.uHere.value = o.here; } o.mesh.visible = o.d < NEAR_M[1] + 25; } extras(o, s); }
      const until = performance.now() + (s.dt > 0.001 ? 1 : 12), D = light.U.uSunDir.value; for (const o of list) { if (o.far !== 2) continue; if (o.d < SHEET_M) { if (!o.sheet) { o.sheet = createSheet(o, land, light); group.add(o.sheet.mesh); } o.sheet.update(D, o.d, until); } else if (o.sheet && o.d > SHEET_M + 60) sheetOff(o); }
    },
    settled: () => !arrived.length && list.every((o) => o.far > 1 && (!o.wants || o.near > 1 && (o.near === 3 || o.here >= 1)) && (o.far !== 2 || o.d > SHEET_M || o.sheet?.done())),
    dispose() { worker?.terminate(); worker = null; for (const o of list) { drop(o); sheetOff(o); if (o.extra) { o.extra.dispose?.(); o.extra = null; } } for (const g of gone) g.dispose(); gone.length = 0; const S = ctx.body?.solids; if (S) { const set = new Set(mine), rest = S.filter((b) => !set.has(b)); S.length = 0; S.push(...rest); } },
  };
}
