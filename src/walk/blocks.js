// Things to judge size by, as plain blocks at true size: the hut, a hall and a chimney on each large site, every site's
// outline and name, the runway, the railways' tracks, the ropeways' towers. Built once into a few merged meshes; far
// away the small parts are left out, and sleepers are only there near you.
import * as THREE from '../../vendor/three.module.js';
import { dist, inPolygon, nearestOnLine, siteCorners, siteDistance, siteFrame } from '../geometry.js';
import { ERA_NAMES } from '../constants.js';
import { BIOMES } from '../colour.js';
import { hash } from '../gen/noise.js';
import { LIGHT_GLSL } from './light.js';
import { linesOf, createRides, leadOf, lineHeading, RAIL, ROPE, timeText, LARGE_M, builtGround, hallPlace, hutPlace, yardThings, lineGap, ownFrame, YARD, GATE, gatePlace, driveOf, entryOf, cabinPlace, culverts, railStops, STOP, STRIP } from './rides.js';

const SNOW = '#d6dee7', D2R = Math.PI / 180, SLEEPER_M = 0.65, SLEEPERS_FAR_M = 250, CHUNK = 160, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// surfaces: what the shader draws on a face, in metres, so it helps the eye with size
export const S = { plain: 0, ribs: 1, boards: 2, concrete: 3, brick: 4, gravel: 5, paved: 6, snow: 7, glass: 8, steel: 9, paint: 10 };

// ---- materials ----
// Lit like everything else. aN: normal and surface; aC: colour (sRGB) and how much it glows at night.
export function solidMaterial(light) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...light.U, uStrip: { value: new THREE.Vector2(0, 1) } },   // uStrip: which way the runway runs
    vertexShader: `attribute vec4 aN, aC; varying vec3 vWp, vN, vP, vL; varying vec4 vC; varying float vK;
void main() { vec4 p = vec4(position, 1.0); vec3 n = aN.xyz; vP = position; vL = n; vK = aN.w * 127.0; vC = vec4(pow(aC.rgb, vec3(2.2)), aC.a);
#ifdef USE_INSTANCING
p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
#endif
vWp = (modelMatrix * p).xyz; vN = mat3(modelMatrix) * n; vec4 v = modelViewMatrix * p; v.xyz *= 1.0 - 0.004 * smoothstep(60.0, 900.0, -v.z); gl_Position = projectionMatrix * v; }   // far away it wins against coarser ground`,
    fragmentShader: `varying vec3 vWp, vN, vP, vL; varying vec4 vC; varying float vK; uniform vec2 uStrip; ${LIGHT_GLSL}
float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float px; float shown(float period) { return 1.0 - smoothstep(0.2, 0.6, px / period); }
float groove(float v, float period, float w) { return (1.0 - smoothstep(w, w + px + 0.002, abs(fract(v / period + 0.5) - 0.5) * period)) * shown(period); }
void main() {
  vec3 n = normalize(vN), l = normalize(vL), eye = normalize(vWp - cameraPosition), a = vC.rgb; if (!gl_FrontFacing) n = -n; int k = int(vK + 0.5);
  vec2 q = abs(l.y) > 0.72 ? vP.xz : vec2(dot(vP.xz, normalize(vec2(-l.z, l.x) + 1e-5)), vP.y); px = max(length(dFdx(q)), length(dFdy(q)));
  float open = n.y < -0.4 ? 0.55 : 1.0; a *= 0.92 + 0.16 * sNoise(q * 0.45);
  if (k == 1) a *= 1.0 + 0.09 * sin(q.x * 20.94) * shown(0.3) - 0.3 * groove(q.y, 3.0, 0.012);
  else if (k == 2) { float b = floor(q.y / 0.19); a *= (0.86 + 0.28 * sHash(vec2(b, 7.0)) * shown(0.19) + 0.14 * (1.0 - shown(0.19))) * (1.0 - 0.45 * groove(q.y, 0.19, 0.006)) * (0.94 + 0.12 * sNoise(vec2(q.x * 0.8, b * 5.0))); }
  else if (k == 3) a *= (0.94 + 0.12 * sNoise(q * 3.0)) * (1.0 - 0.18 * groove(q.y, 1.5, 0.008)) * (1.0 - 0.18 * groove(q.x, 3.0, 0.008));
  else if (k == 4) { float r = floor(q.y / 0.2); a *= (1.0 - 0.3 * groove(q.y, 0.2, 0.007)) * (1.0 - 0.3 * groove(q.x + 0.2 * mod(r, 2.0), 0.4, 0.007)) * (0.92 + 0.16 * sHash(vec2(floor((q.x + 0.2 * mod(r, 2.0)) / 0.4), r)) * shown(0.4)); }
  else if (k == 5) a *= 0.8 + 0.4 * mix(0.5, sNoise(q * 14.0), shown(0.12)) * (0.7 + 0.6 * mix(0.5, sNoise(q * 5.0), shown(0.35)));
  else if (k == 6 || k == 10) {                                       /* the runway, in its own metres: bays with tar in the joints, a mended one here and there, black rubber where wheels touch down, dust along the edges, worn paint */
    vec2 r = vec2(vP.x * uStrip.x - vP.z * uStrip.y, vP.x * uStrip.y + vP.z * uStrip.x), bay = floor(vec2(r.x / 7.5, r.y / 7.5 + 0.5)); float to = 1494.0 - abs(r.x), touch = smoothstep(120.0, 330.0, to) * (1.0 - smoothstep(420.0, 1050.0, to)), side = abs(abs(r.y) - 3.6), fine = mix(0.5, sNoise(r * 9.0), shown(0.2)), old = sHash(bay);
    float streak = smoothstep(0.42, 0.72, 0.6 * sNoise(vec2(r.x * 0.021 + 5.0, r.y * 1.9)) + 0.4 * sNoise(vec2(r.x * 0.05, r.y * 4.3 + 9.0))) * exp(-side * side * 0.16) * touch, tar = max(groove(r.x, 7.5, 0.035), groove(r.y + 3.75, 7.5, 0.03)) * (0.25 + 0.75 * sNoise(r * 0.7));
    vec3 bare = vec3(0.112, 0.110, 0.102) * (0.80 + 0.26 * mix(0.5, old, shown(9.0)) + 0.16 * sNoise(r * vec2(0.035, 0.16)) + 0.18 * (fine - 0.5)); if (old > 0.955) bare *= 0.70; bare = mix(bare, vec3(0.27, 0.235, 0.165), 0.6 * smoothstep(19.4, 22.6, abs(r.y) + 3.4 * (sNoise(r * 0.33) - 0.5)));
    if (k == 6) a = bare; else a = mix(a * (0.74 + 0.16 * sNoise(r * 0.21)), bare, 0.13 + 0.50 * smoothstep(0.58, 0.80, 0.42 * sNoise(r * vec2(0.4, 1.3)) + 0.36 * mix(0.5, sNoise(r * vec2(7.0, 18.0)), shown(0.14)) + 0.22 * mix(0.5, sNoise(r * 29.0), shown(0.05))));
    a *= (1.0 - 0.66 * streak) * (1.0 - 0.38 * tar); }
  if (k == 8) a = vec3(0.022, 0.028, 0.033);
  vec3 c = aaLit(a, n, vWp, open);
  if (k == 8 || k == 9) { vec3 r = reflect(eye, n); r.y = abs(r.y); float f = k == 8 ? 0.12 + 0.88 * pow(1.0 - abs(dot(eye, n)), 5.0) : 0.3; c = mix(c, aaSky(r), f); }
  c += vC.rgb * vC.a * max(uNight, 1.0 - uDay) * 1.1 / uExposure;   // lit from an hour before sunset
  gl_FragColor = aaOut(aaHaze(c, vWp));
}`,
  });
}
// Ropes, wires, strings and the bones of the pylons: never thinner on the screen than a pixel or two, and fainter instead of thinner,
// so they never flicker. aS: side, radius in m, least width in pixels, how far away it is gone.
function wireMaterial(light, view) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...light.U, uTall: view },
    vertexShader: `attribute vec3 aT, aC; attribute vec4 aS; uniform float uTall; varying vec3 vWp, vC; varying float vA;
void main() { vWp = position; vC = pow(aC, vec3(2.2)); vec4 v = viewMatrix * vec4(position, 1.0); vec3 t = mat3(viewMatrix) * aT, s = normalize(cross(t, v.xyz)); float d = max(-v.z, 0.05), m = d * aS.z * max(1.0, uTall / 1200.0) / (projectionMatrix[1][1] * uTall), r = max(aS.y, m); float whole = clamp(aS.y / m, 0.0, 1.0); vA = (aS.y > 0.04 ? mix(0.75, 1.0, whole) : aS.y > 0.015 ? 0.06 + 0.94 * sqrt(whole) : mix(0.3, 1.0, whole)) * (1.0 - smoothstep(0.4 * aS.w, aS.w, d)); v.xyz += s * aS.x * r; v.xyz *= 1.0 - 0.004 * smoothstep(60.0, 900.0, d); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 vWp, vC; varying float vA; ${LIGHT_GLSL} void main() { gl_FragColor = vec4(aaOut(aaHaze(aaLit(vC, vec3(0.0, 1.0, 0.0), vWp, 1.0), vWp)).rgb, vA); }`,
  });
}
const CABLE = { ink: '#3b3f44', least: 1, far: 2600 }, PYLON = { ink: '#454d52', least: 1.5, far: 6000 },   // a cable is a thread next to its pylons, and gone before they are
   STAY = { ink: '#33363a', least: 1.2, far: 260 }, STRING = { ink: '#a99b7c', least: 1.1, far: 130 };
function wireMesh(wires, light, view) {                              // wires: [from, to, radius, one of the above]
  const pos = [], tan = [], ink = [], sd = [], idx = [];
  for (const [a, b, r, how = STAY] of wires) { const o = pos.length / 3, t = [b[0] - a[0], b[2] - a[2], a[1] - b[1]], c = [1, 3, 5].map((i) => parseInt(how.ink.slice(i, i + 2), 16) / 255); for (const p of [a, b]) for (const s of [-1, 1]) { pos.push(p[0], p[2], -p[1]); tan.push(...t); ink.push(...c); sd.push(s, r, how.least, how.far); } idx.push(o, o + 1, o + 3, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); for (const [id, list, n] of [['position', pos, 3], ['aT', tan, 3], ['aC', ink, 3], ['aS', sd, 4]]) g.setAttribute(id, new THREE.Float32BufferAttribute(list, n)); g.setIndex(idx); const m = new THREE.Mesh(g, wireMaterial(light, view)); m.frustumCulled = false; return m;
}
// Lamps, seen from far away at night. aP: size in m, least size in pixels, blink (0 steady).
function lampMaterial(light, view) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...light.U, uTall: view },
    vertexShader: `attribute vec3 aC, aP; uniform float uTall; varying vec3 vC; varying float vCore; ${LIGHT_GLSL}
void main() { vec4 v = viewMatrix * vec4(position, 1.0); float d = max(-v.z, 0.1), px = aP.x * projectionMatrix[1][1] * uTall / (2.0 * d), on = aP.z > 0.0 ? smoothstep(0.55, 0.75, sin((uTime + aP.z * 7.0) * 2.4) * 0.5 + 0.5) : 1.0;
vC = aC * on * uNight * (1.0 - aaHazeAmount(position)) * min(1.6, 0.8 + px / aP.y); v.xyz *= 1.0 - 0.004 * smoothstep(20.0, 300.0, d); gl_Position = projectionMatrix * v; vCore = mix(5.0, 70.0, smoothstep(4.0, 40.0, px)); gl_PointSize = clamp(px, aP.y, 110.0) * (uNight > 0.02 ? 1.0 : 0.0); }`,
    fragmentShader: `varying vec3 vC; varying float vCore; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float g = exp(-r * r * vCore), a = pow(1.0 - r, 3.0) * 0.5 + g; gl_FragColor = vec4(vC * a + 0.35 * g * vC.r, a); }`,   // a small bright core in a soft glow, not a ball
  });
}

// What the lamps and windows throw on the ground and on the wall beside them: soft round patches. Drawn twice: the first brightens
// what is there, so snow, gravel and boards stay what they are; the second warms it. Nothing at all is drawn by day.
function poolMeshes(pools, land, light) {
  const pos = [], at = [], ink = [], idx = [], N = 6;
  for (const { x, y, z, a, b, colour, strength, flat } of pools) {   // a, b: half its length and width as vectors; flat: it lies on a level floor
    const o = pos.length / 3, n = flat ? 1 : N; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const u = i / n * 2 - 1, v = j / n * 2 - 1, px = x + a[0] * u + b[0] * v, py = y + a[1] * u + b[1] * v; pos.push(px, flat ? z + (a[2] ?? 0) * u + (b[2] ?? 0) * v : land.height(px, py) + 0.06, -py); at.push(u, v); ink.push(...colour.map((c) => c * strength)); if (i < n && j < n) { const k = o + i * (n + 1) + j; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); } }
  }
  const g = new THREE.BufferGeometry(); for (const [id, list, n] of [['position', pos, 3], ['aP', at, 2], ['aC', ink, 3]]) g.setAttribute(id, new THREE.Float32BufferAttribute(list, n)); g.setIndex(idx);
  return [0, 1].map((warm) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: warm ? THREE.OneFactor : THREE.DstColorFactor, blendDst: THREE.OneFactor, uniforms: { ...light.U },
    vertexShader: 'attribute vec2 aP; attribute vec3 aC; varying vec2 vP; varying vec3 vC, vWp; void main() { vP = aP; vC = aC; vWp = position; vec4 v = viewMatrix * vec4(position, 1.0); v.xyz *= 1.0 - 0.004 * smoothstep(40.0, 600.0, -v.z); gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 vP; varying vec3 vC, vWp; ${LIGHT_GLSL} void main() { float r = dot(vP, vP); if (r > 1.0) discard; float lit = max(uNight, 1.0 - uDay), f = (1.0 - r) * (1.0 - r) / (1.0 + 4.0 * r) * lit * lit * (1.0 - aaHazeAmount(vWp)); gl_FragColor = vec4(vC * f * ${warm ? 'vec3(0.36, 0.33, 0.24)' : 'vec3(1.0, 0.85, 0.6)'}, 1.0); }`,
  })); m.frustumCulled = false; m.renderOrder = 3; return m; });
}
// Where people have walked in the snow: a trodden strip with their footprints in it. It only takes light away, so it is right at any hour.
function printsMesh(paths, land, light) {
  const pos = [], at = [], idx = [];
  for (const [pts, seed] of paths) {
    const L = []; for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < 8; k++) { const u = k / 8, P = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]], c = (d) => 0.5 * (2 * P[1][d] + (P[2][d] - P[0][d]) * u + (2 * P[0][d] - 5 * P[1][d] + 4 * P[2][d] - P[3][d]) * u * u + (3 * P[1][d] - P[0][d] - 3 * P[2][d] + P[3][d]) * u * u * u); L.push([c(0), c(1)]); } L.push(pts[pts.length - 1]);
    const all = L.reduce((n, p, i) => n + (i ? dist(...p, ...L[i - 1]) : 0), 0); let run = 0; L.forEach((p, i) => { if (i) run += dist(...p, ...L[i - 1]); const q = L[Math.min(i + 1, L.length - 1)], o = L[Math.max(0, i - 1)], l = dist(...q, ...o) || 1, nx = (q[1] - o[1]) / l, ny = -(q[0] - o[0]) / l, snow = clamp((land.kind(p[0], p[1]).snow - 0.3) * 4, 0, 1) * clamp(run / 0.8, 0, 1) * clamp((all - run) / 1.5, 0, 1); for (const s of [-1, 1]) { const x = p[0] + nx * s * 0.7, y = p[1] + ny * s * 0.7; pos.push(x, land.height(x, y) + 0.05, -y); at.push(run + seed * 7.3, s * 0.7, snow); } if (i) { const k = pos.length / 3 - 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, uniforms: { ...light.U },
    vertexShader: 'attribute vec3 aP; varying vec3 vP; varying float vFar; void main() { vP = aP; vec4 v = viewMatrix * vec4(position, 1.0); vFar = -v.z; v.xyz *= 1.0 - 0.003 * smoothstep(20.0, 200.0, -v.z); gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec3 vP; varying float vFar; float h(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = i.x + i.y * 57.0; return mix(mix(h(a), h(a + 1.0), f.x), mix(h(a + 57.0), h(a + 58.0), f.x), f.y); }
float walk(float u, float v, float shift) { float at = (u + shift) / 0.37, i = floor(at), side = mod(i, 2.0) * 2.0 - 1.0; vec2 q = vec2((fract(at) - 0.5) * 0.37 + (h(i + shift) - 0.5) * 0.07, v - side * 0.13 - (h(i * 1.7 + shift) - 0.5) * 0.1); float sole = length(vec2((q.x - 0.035) / 0.1, q.y / 0.055)), heel = length(vec2((q.x + 0.095) / 0.05, q.y / 0.042)); return 1.0 - smoothstep(0.75, 1.15, min(sole, heel)); }
void main() { float edge = abs(vP.y) + 0.22 * (n1(vP.xy * 3.0) - 0.5), worn = 1.0 - smoothstep(0.12, 0.6, edge), k = 0.1 * worn * (0.6 + 0.8 * n1(vP.xy * 7.0)) + max(walk(vP.x, vP.y - 0.06, 0.0), 0.85 * walk(-vP.x, vP.y + 0.1, 3.1)) * 0.42; k *= vP.z * (1.0 - smoothstep(60.0, 130.0, vFar)); gl_FragColor = vec4(mix(vec3(1.0), vec3(0.42, 0.5, 0.64), k), 1.0); }`,
  }));
}

// Shadows of the buildings on their level sites: each is the outline of its corners thrown along the sunlight, cut off at the
// site's edge. It takes the sun's share off whatever lies below, so it is right on any ground, by moonlight too.
function shadowMaterial(light) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthFunc: THREE.LessDepth, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, uniforms: { ...light.U },
    vertexShader: 'varying vec3 vWp; void main() { vWp = position; vec4 v = viewMatrix * vec4(position, 1.0); v.xyz *= 1.0 - 0.004 * smoothstep(60.0, 900.0, -v.z); gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec3 vWp; ${LIGHT_GLSL} void main() { vec3 sun = uSunCol * max(uSunDir.y, 0.0) * aaSun(vWp), r = uSkyCol / (sun + uSkyCol + 1e-5); gl_FragColor = vec4(pow(mix(r, vec3(1.0), max(aaHazeAmount(vWp), aaCastHere(vWp))), vec3(1.0 / 2.6)), 1.0); }`,
  });
}
function outline(P) {                                                 // convex hull, anticlockwise
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = (Q) => { const h = []; for (const p of Q) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) <= (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0])) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(P), ...half(P.slice().reverse())];
}
function cut(P, nx, ny, d) { const out = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], s = a[0] * nx + a[1] * ny - d, t = b[0] * nx + b[1] * ny - d; if (s <= 0) out.push(a); if (s < 0 !== t < 0 && s !== t) out.push([a[0] + (b[0] - a[0]) * s / (s - t), a[1] + (b[1] - a[1]) * s / (s - t)]); }); return out; }
const CORNERS = 24;
export function createShadows(casters, light) {                       // casters: { pts: [[x, y, height], ...], z, site }
  const n = casters.length, pos = new Float32Array(n * CORNERS * 3), idx = [], g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(pos, 3), m = new THREE.Mesh(g, shadowMaterial(light)); m.frustumCulled = false; m.renderOrder = 2; let kx = 1e9, ky = 1e9;
  for (let i = 0; i < n; i++) for (let j = 1; j < CORNERS - 1; j++) idx.push(i * CORNERS, i * CORNERS + j, i * CORNERS + j + 1); g.setAttribute('position', at); g.setIndex(idx);
  const F = casters.map((c) => { const f = siteFrame(c.site), o = c.site.x * f.ux + c.site.y * f.uy, q = c.site.x * f.vx + c.site.y * f.vy; return [[f.ux, f.uy, o + f.hl + 8], [-f.ux, -f.uy, f.hl + 8 - o], [f.vx, f.vy, q + f.hw + 8], [-f.vx, -f.vy, f.hw + 8 - q]]; });
  function throwAll() {
    const D = light.U.uSunDir.value; if (D.y < 0.03) { m.visible = false; kx = 1e9; return; } const x = D.x / D.y, y = D.z / D.y; m.visible = true; if (Math.abs(x - kx) + Math.abs(y - ky) < 0.004) return; kx = x; ky = y;
    casters.forEach((c, i) => { let P = outline(c.pts.map(([a, b, h]) => [a - x * h, b + y * h])); for (const f of F[i]) P = P.length ? cut(P, ...f) : P; const up = c.z + 0.1 + (n - i) * 0.003; for (let j = 0; j < CORNERS; j++) { const p = P[Math.min(j, P.length - 1)] ?? [c.site.x, c.site.y], o = (i * CORNERS + j) * 3; pos[o] = p[0]; pos[o + 1] = up; pos[o + 2] = -p[1]; } }); at.needsUpdate = true;
  }
  return { mesh: m, throwAll, dispose() { g.dispose(); m.material.dispose(); } };
}

// ---- a builder of plain solids ----
// A frame is a place and a heading: u metres along it, v to its right, w up. Everything ends up relative to the mesh's origin.
export const frame = (x, y, z, heading = 90) => ({ x, y, z, s: Math.sin(heading * D2R), c: Math.cos(heading * D2R) });
export function createBuilder(ox = 0, oy = 0, oz = 0) {
  const P = [], N = [], C = [], I = [], col = new Map(), parts = [], rgb = (h) => { let c = col.get(h); if (!c) col.set(h, c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))); return c; };
  const put = (F, u, v, w) => { P.push(F.x + u * F.s + v * F.c - ox, F.z + w - oz, -(F.y + u * F.c - v * F.s - oy)); return P.length / 3 - 1; };
  // four (or three) corners [u, v, w] in order; dark: how much darker the first two are (the foot of a wall)
  function face(F, pts, colour, kind = 0, glow = 0, dark = 1, foot = null) {   // foot: another colour for the first two
    const at = pts.map((p) => put(F, ...p)), k = at[0] * 3, e = [0, 1, 2].map((i) => P[k + 3 + i] - P[k + i]), g = [0, 1, 2].map((i) => P[k + 6 + i] - P[k + i]), n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...n) || 1, top = rgb(colour), low = foot ? rgb(foot) : top;
    at.forEach((_, i) => { N.push(n[0] / l * 127, n[1] / l * 127, n[2] / l * 127, kind); const d = i < 2 ? dark : 1, c = i < 2 ? low : top; C.push(c[0] * d, c[1] * d, c[2] * d, glow * 255); }); I.push(at[0], at[1], at[2]); if (at.length > 3) I.push(at[0], at[2], at[3]);
  }
  // a box; skip: letters of faces left out (u, U low and high along, v, V low and high to the right, b bottom, t top)
  function box(F, u0, u1, v0, v1, w0, w1, colour, kind = 0, { glow = 0, skip = 'b', dark = 1, top = colour, topKind = kind } = {}) {
    const f = (id, pts, c = colour, k = kind) => { if (!skip.includes(id)) face(F, pts, c, k, glow, id === 't' || id === 'b' ? 1 : dark); };
    f('u', [[u0, v1, w0], [u0, v0, w0], [u0, v0, w1], [u0, v1, w1]]); f('U', [[u1, v0, w0], [u1, v1, w0], [u1, v1, w1], [u1, v0, w1]]); f('v', [[u0, v0, w0], [u1, v0, w0], [u1, v0, w1], [u0, v0, w1]]); f('V', [[u1, v1, w0], [u0, v1, w0], [u0, v1, w1], [u1, v1, w1]]);
    f('t', [[u0, v0, w1], [u1, v0, w1], [u1, v1, w1], [u0, v1, w1]], top, topKind); f('b', [[u0, v1, w0], [u1, v1, w0], [u1, v0, w0], [u0, v0, w0]]);
  }
  // a round post or chimney, narrowing from r0 to r1; bands: [[w from, w to, colour], ...] painted over it
  function tube(F, u, v, w0, w1, r0, r1, colour, kind = 0, n = 10, cap = true) {
    const p = (i, w, r) => { const a = i / n * 2 * Math.PI; return [u + Math.cos(a) * r, v + Math.sin(a) * r, w]; };
    for (let i = 0; i < n; i++) face(F, [p(i, w0, r0), p(i + 1, w0, r0), p(i + 1, w1, r1), p(i, w1, r1)], colour, kind); if (cap) for (let i = 1; i < n - 1; i++) face(F, [p(0, w1, r1), p(i, w1, r1), p(i + 1, w1, r1)], colour, 0);
  }
  // a square bar between two points
  function bar(F, a, b, t, colour, kind = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, e = d.map((q) => q / l), s = Math.abs(e[2]) > 0.95 ? [1, 0, 0] : (() => { const h = Math.hypot(e[0], e[1]); return [e[1] / h, -e[0] / h, 0]; })(), r = [e[1] * s[2] - e[2] * s[1], e[2] * s[0] - e[0] * s[2], e[0] * s[1] - e[1] * s[0]], h = t / 2;
    const q = (p, i, j) => [0, 1, 2].map((k) => p[k] + (s[k] * i + r[k] * j) * h), R = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const [m, o] = [R[i], R[(i + 1) % 4]]; face(F, [q(a, ...m), q(a, ...o), q(b, ...o), q(b, ...m)], colour, kind); }
  }
  // a rounded sheet, shaded as one soft body: at(i, j) gives its points [u, v, w], i up to nu and j up to nv
  function sheet(F, nu, nv, at, colour, kind = 0) {
    const Q = [], c = rgb(colour), first = P.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { put(F, ...at(i, j)); C.push(...c, 0); }
    const v = (i, j) => { const k = (first + clamp(i, 0, nu) * (nv + 1) + clamp(j, 0, nv)) * 3; return [P[k], P[k + 1], P[k + 2]]; }; let sum = 0;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const a = v(i + 1, j), b = v(i - 1, j), d = v(i, j + 1), e = v(i, j - 1), x = a.map((q, k) => q - b[k]), y = d.map((q, k) => q - e[k]), n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1; Q.push(n.map((q) => q / l)); sum += n[1]; }
    const way = sum < 0 ? -1 : 1; for (const n of Q) N.push(n[0] * way * 127, n[1] * way * 127, n[2] * way * 127, kind);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = first + i * (nv + 1) + j, b = a + nv + 1; if (way > 0) I.push(a, b, a + 1, a + 1, b, b + 1); else I.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  // snow lying on something level: a cushion with a round lip
  const lip = (q) => { const s = q * 2 - 1; return Math.sign(s) * (1 - (1 - Math.abs(s)) ** 2.4); }, round = (s, k) => Math.sqrt(Math.max(0, 1 - Math.abs(s) ** k));
  const cushion = (F, u0, u1, v0, v1, w, t, colour = SNOW) => sheet(F, 8, 6, (i, j) => { const x = lip(i / 8), y = lip(j / 6), h = round(x, 5) * round(y, 4); return [(u0 + u1) / 2 + x * (u1 - u0) / 2, (v0 + v1) / 2 + y * (v1 - v0) / 2, w + t * h * (1 + 0.16 * Math.sin(x * 3 + u0 * 5 + v0))]; }, colour, S.snow);
  // what follows is left out beyond `far` metres; call it in the order of far, farthest first
  const until = (far) => { if (parts.length) parts[parts.length - 1].end = I.length; parts.push({ far, end: 0 }); };
  function geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aN', new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(C.map((v) => clamp(v, 0, 255))), 4, true));
    g.setIndex(P.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(I), 1) : new THREE.BufferAttribute(new Uint16Array(I), 1)); g.computeBoundingSphere(); return g;
  }
  function mesh(material) { if (parts.length) parts[parts.length - 1].end = I.length; const m = new THREE.Mesh(geometry(), material); m.position.set(ox, oz, -oy); m.userData = { parts: parts.length ? parts : [{ far: 6000, end: I.length }] }; m.updateMatrixWorld(); m.matrixAutoUpdate = false; return m; }
  return { face, box, tube, bar, sheet, cushion, lip, round, put, until, geometry, mesh, get triangles() { return I.length / 3; }, get empty() { return !I.length; } };
}

// ---- what stands where ----
const PAINT = {                                                       // by era: walls, trim, doors. Quiet colours, one accent each.
  1: ['#5b4333', '#cdc6b6', '#74352a'], 2: ['#7d6a55', '#4d4238', '#a5642f'], 3: ['#7b5750', '#3e3a3b', '#b98a3a'], 4: ['#8a8a72', '#4a4c42', '#c0702c'], 5: ['#6f8590', '#33424b', '#d7b23c'], 6: ['#8f9aa3', '#3d4650', '#c4522f'], 7: ['#c9ccc9', '#5d6a70', '#3f7f95'], 8: ['#a6a69c', '#4b4e50', '#cf5f2a'],
};
const eraOf = (s) => clamp(Math.round([].concat(s.era ?? 1)[0]) || 1, 1, 8);

function buildHall(b, land, site, spot, solids, lamps, casters) {
  const [wall, trim, door] = PAINT[eraOf(site)], z = land.base(spot.x, spot.y), H = spot.heading;
  const F = frame(spot.x, spot.y, z, H), L = 30, W = 15, EAVES = 11, TOP = 14, bays = 10, snow = land.kind(site.x, site.y).snow > 0.45, roof = snow ? '#dfe5ea' : trim, roofKind = snow ? S.snow : S.ribs;
  b.box(F, -L - 0.2, L + 0.2, -W - 0.2, W + 0.2, -1.5, 0.7, '#8b8781', S.concrete, { dark: 0.75 }); b.box(F, -L, L, -W, W, 0.7, EAVES, wall, S.ribs, { skip: 'bt', dark: 0.86 });
  for (const s of [-1, 1]) {                                          // gables, then the two slopes of the roof, a little over the walls
    b.face(F, s < 0 ? [[-L, W, EAVES], [-L, -W, EAVES], [-L, 0, TOP - 0.25]] : [[L, -W, EAVES], [L, W, EAVES], [L, 0, TOP - 0.25]], wall, S.ribs);
    b.face(F, s > 0 ? [[-L - 0.7, W + 0.7, EAVES - 0.14], [L + 0.7, W + 0.7, EAVES - 0.14], [L + 0.7, 0, TOP], [-L - 0.7, 0, TOP]] : [[L + 0.7, -W - 0.7, EAVES - 0.14], [-L - 0.7, -W - 0.7, EAVES - 0.14], [-L - 0.7, 0, TOP], [L + 0.7, 0, TOP]], roof, roofKind);
    b.box(F, -L - 0.7, L + 0.7, s * (W + 0.7) - 0.09, s * (W + 0.7) + 0.09, EAVES - 0.45, EAVES - 0.1, trim, 0, { skip: '' });
    for (let i = 0; i <= bays; i++) { const u = -L + i * 6; b.box(F, clamp(u - 0.2, -L - 0.12, L), clamp(u + 0.2, -L, L + 0.12), s > 0 ? W : -W - 0.22, s > 0 ? W + 0.22 : -W, 0.7, EAVES, trim, 0, { dark: 0.8 }); }
    for (let i = 0; i < bays; i++) { const u = -L + i * 6 + 3, v = s * (W + 0.05); b.box(F, u - 2.15, u + 2.15, Math.min(v, v - s * 0.1), Math.max(v, v - s * 0.1), 7.9, 10.0, trim, 0); for (const k of [-1, 1]) b.box(F, u + k * 1.03 - 0.95, u + k * 1.03 + 0.95, Math.min(v, v + s * 0.05), Math.max(v, v + s * 0.05), 8.05, 9.85, '#c79a5a', S.glass, { glow: hash(i * 2 + (k + 1) / 2, s + 5, Math.round(spot.x)) < 0.3 ? 0.06 : 0.28 + 0.2 * hash(i, s + 9, Math.round(spot.y)) }); }
  }
  // the end wall: a gate for wagons, and a door for people beside it
  b.box(F, L, L + 0.14, -2.9, 2.9, 0.1, 6.1, trim, 0); b.box(F, L + 0.1, L + 0.22, -2.6, 2.6, 0.1, 5.8, door, S.boards); b.box(F, L, L + 0.12, 5.4, 6.6, 0.0, 2.25, trim, 0); b.box(F, L + 0.08, L + 0.18, 5.5, 6.5, 0.05, 2.1, door, S.plain); b.box(F, L + 0.1, L + 0.24, 5.62, 6.38, 1.25, 1.85, '#c79a5a', S.glass, { glow: 0.5 }); b.box(F, L, L + 0.5, 5.85, 6.15, 2.45, 2.62, '#e8d9b0', 0, { glow: 0.9 });
  lamps.push({ ...lampAt(F, [L + 0.5, 6.0, 2.5], WARM, 1.7), wall: [L + 0.27, 6.0, 2.4, F] });
  // the loading platform, its steps and its roof, on the side that looks at the middle
  b.box(F, -16, 10, W, W + 4.2, -1, 1.1, '#96928a', S.concrete, { dark: 0.8 }); b.box(F, -16, 10, W + 4.2, W + 4.3, 0.85, 1.1, '#cbb24a', 0); for (let i = 0; i < 3; i++) b.box(F, 10 + i * 0.4, 10.4 + i * 0.4, W + 1.2, W + 3, -1, 0.83 - i * 0.28, '#96928a', S.concrete);
  b.face(F, [[-16.6, W, 5.6], [10.6, W, 5.6], [10.6, W + 4.8, 5.0], [-16.6, W + 4.8, 5.0]], roof, roofKind); b.box(F, -16.6, 10.6, W + 4.7, W + 4.85, 4.75, 5.05, trim, 0, { skip: '' }); for (let u = -15.5; u <= 9.6; u += 6.25) b.box(F, u - 0.1, u + 0.1, W + 3.85, W + 4.05, 1.1, 5.0, trim, 0); b.box(F, -8, -4.4, W, W + 0.1, 1.1, 4.3, door, S.boards); b.box(F, 2, 5.6, W, W + 0.1, 1.1, 4.3, door, S.boards);
  for (const u of [-6.2, 3.8]) lamps.push({ ...lampAt(F, [u, W + 0.4, 4.6], WARM, 1.6), floor: z + 1.1, side: [u, W + 0.27, 3.2, F] });
  // a ridge vent, so the roof has a top
  b.box(F, -L + 6, L - 6, -1.1, 1.1, TOP - 0.3, TOP + 0.9, wall, S.ribs, { top: roof, topKind: roofKind });
  solids.push({ x: spot.x, y: spot.y, z0: z - 1, z1: z + TOP, hx: L + 0.2, hy: W + 0.2, heading: H }); const at = (u, v, hx, hy, h) => solids.push({ x: spot.x + F.s * u + F.c * v, y: spot.y + F.c * u - F.s * v, z0: z - 1, z1: z + h, hx, hy, heading: H });
  at(-3, W + 2.1, 13, 2.1, 1.1); for (let i = 0; i < 3; i++) at(10.2 + i * 0.4, W + 2.1, 0.2, 0.9, 0.83 - i * 0.28);
  // the chimney, off the far corner
  const cu = -L - 11, cv = -W + 5, brick = eraOf(site) <= 4, cw = brick ? '#7c4c3e' : '#a9a7a0';
  b.box(F, cu - 2.6, cu + 2.6, cv - 2.6, cv + 2.6, -1.5, 3.2, '#8b8781', S.concrete, { dark: 0.78 }); const r = (w) => 1.95 - (w - 3.2) / 36.8 * 0.75, bands = [[3.2, 30, cw], [30, 33, '#d9d5cb'], [33, 36, brick ? '#8d3b2c' : door], [36, 39, '#d9d5cb'], [39, 40, trim]];
  for (const [w0, w1, c] of bands) b.tube(F, cu, cv, w0, w1, r(w0), r(w1), c, w1 <= 30 ? (brick ? S.brick : S.concrete) : S.plain, 16, w1 === 40); b.box(F, cu + 1.2, cu + 2.05, cv - 0.25, cv + 0.25, 3.2, 38.5, '#4a4c4e', 0); b.box(F, -L - 9, -L, cv - 0.8, cv + 0.8, 3.6, 5.2, trim, S.ribs, { skip: '' });
  { const a = [cu, cv]; solids.push({ x: spot.x + F.s * a[0] + F.c * a[1], y: spot.y + F.c * a[0] - F.s * a[1], z0: z - 1, z1: z + 40, hx: 2.6, hy: 2.6, heading: H }); for (const k of [-1, 1]) lamps.push(lampAt(F, [cu + k * 1.3, cv, 39.2], [1, 0.12, 0.05], 2.4, 3.6, 1)); }
  const C = (u, v, h) => [spot.x + F.s * u + F.c * v, spot.y + F.c * u - F.s * v, h], ring = (r0, h) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => C(cu + Math.cos(i * 0.785) * r0, cv + Math.sin(i * 0.785) * r0, h));
  casters.push({ site, z, pts: [-1, 1].flatMap((i) => [...[-1, 1].flatMap((j) => [C(i * L, j * W, 0), C(i * (L + 0.7), j * (W + 0.7), EAVES - 0.2)]), C(i * (L + 0.7), 0, TOP), C(i * (L - 6), 0, TOP + 0.9)]) }, { site, z, pts: [...ring(1.95, 0), ...ring(1.2, 40)] }, { site, z, pts: [[-16.6, 4.8, 5], [10.6, 4.8, 5], [-16.6, 0, 5.6], [10.6, 0, 5.6], [-16, 4.2, 0], [10, 4.2, 0], [-16, 0, 0], [10, 0, 0]].map(([u, v, h]) => C(u, W + v, h)) });
  return { heading: H, chimney: { x: spot.x + F.s * cu + F.c * cv, y: spot.y + F.c * cu - F.s * cv } };
}
// What lies about a hall: a tank, stacks of planks and pipes, crates, drums, a shed, the rest of a fence. Plain, at true size, each where yardThings() found room
const FENCE = { ink: '#6b675f', least: 1.1, far: 170 };
function buildYard(b, land, site, spot, things, paths, solids, casters, wires) {
  const [wall, trim, door] = PAINT[eraOf(site)], z = land.base(spot.x, spot.y), F = frame(spot.x, spot.y, z, spot.heading), own = ownFrame(spot), snow = land.kind(site.x, site.y).snow > 0.45, rnd = (i, k) => hash(i, k, Math.round(spot.x)), W = ['#a98c60', '#b69a6f', '#9a7f56'];
  for (const { kind, u0, u1, v0, v1, h } of things) {
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2, [x, y] = own.to(u, v); // what stops a walker is what one sees: the tank is round, and the crates stand two high in front and one high behind
    const solid = (a0, a1, b0, b1, top, turn = 0) => { const [px, py] = own.to((a0 + a1) / 2, (b0 + b1) / 2); solids.push({ x: px, y: py, z0: z - 1, z1: z + top, hx: (a1 - a0) / 2, hy: (b1 - b0) / 2, heading: spot.heading + turn }); };
    if (kind === 'tank') for (const turn of [0, 45, 90, 135]) { const r = (u1 - u0) / 2; solid(u - r, u + r, v - r * 0.414, v + r * 0.414, h, turn); } else if (kind === 'crates') { solid(u0, u0 + 2.85, v0, v0 + 1.42, 2.28); solid(u0, u0 + 2.85, v0 + 1.42, v0 + 2.8, 1.14); } else solid(u0, u1, v0, v1, h);
    casters.push({ site, z, pts: [u0, u1].flatMap((p) => [v0, v1].flatMap((q) => [0, h * 0.92].map((w) => [...own.to(p, q), w]))) });
    if (kind === 'tank') {
      const r = (u1 - u0) / 2 - 0.12, ink = eraOf(site) <= 4 ? '#8d8f88' : '#b4b8b4'; b.tube(F, u, v, -0.6, 0.25, r + 0.3, r + 0.3, '#8b8781', S.concrete, 20); b.tube(F, u, v, 0.25, h - 0.8, r, r, ink, S.concrete, 20, false); b.tube(F, u, v, h - 1.02, h - 0.78, r + 0.07, r + 0.07, trim, 0, 20, false); b.tube(F, u, v, h - 0.8, h - 0.1, r + 0.05, 0.4, snow ? '#dfe5ea' : ink, snow ? S.snow : 0, 20); b.tube(F, u, v, h - 0.2, h + 0.25, 0.3, 0.3, trim, 0, 8);
      for (const k of [-0.22, 0.22]) b.box(F, u + k - 0.03, u + k + 0.03, v + r + 0.1, v + r + 0.16, 0.2, h - 0.2, '#3c3e42', 0); for (let w = 0.5; w < h - 0.6; w += 0.35) b.box(F, u - 0.22, u + 0.22, v + r + 0.11, v + r + 0.15, w, w + 0.04, '#3c3e42', 0); b.bar(F, [u + r - 0.05, v, 1.0], [-30, v, 1.0], 0.24, '#6f7a80'); b.box(F, u + r + 0.5, u + r + 0.7, v - 0.1, v + 0.1, -0.2, 0.9, '#6a655e', 0);
    } else if (kind === 'planks') {                                   // three lifts of boards with sticks between them
      const long = u1 - u0 > v1 - v0, n = Math.max(2, Math.round(h / 0.5)); for (let i = 0; i < n; i++) { const w = 0.1 + i * h / n, d = 0.12 * (rnd(i, 3) - 0.5); b.box(F, u0 + (long ? d : 0), u1 + (long ? d : 0), v0 + (long ? 0 : d), v1 + (long ? 0 : d), w, w + h / n - 0.09, W[(i + Math.round(u)) % 3 & 3] ?? W[0], S.boards, { skip: '', top: snow && i === n - 1 ? SNOW : W[(i + 1) % 3], topKind: snow && i === n - 1 ? S.snow : S.boards }); for (const k of [0.15, 0.5, 0.85]) long ? b.box(F, u0 + (u1 - u0) * k - 0.05, u0 + (u1 - u0) * k + 0.05, v0, v1, w - 0.1, w, '#5b4a3a', 0) : b.box(F, u0, u1, v0 + (v1 - v0) * k - 0.05, v0 + (v1 - v0) * k + 0.05, w - 0.1, w, '#5b4a3a', 0); }
    } else if (kind === 'pipes') {                                    // six metres long, lying in a heap between two pegs
      const r = 0.31, ink = eraOf(site) <= 4 ? '#7b5a46' : '#7f8a8d'; for (const [row, n] of [[0, 3], [1, 2], [2, 1]]) for (let i = 0; i < n; i++) { const c = v + (i - (n - 1) / 2) * 2 * r, w = r + row * r * 1.73, d = 0.25 * (rnd(row, i) - 0.5), p = (j, q, k = 1) => [q + d, c + Math.cos(j * 0.7854) * r * k, w + Math.sin(j * 0.7854) * r * k]; for (let j = 0; j < 8; j++) b.face(F, [p(j, u1), p(j + 1, u1), p(j + 1, u0), p(j, u0)], ink, 0); for (const [q, s] of [[u0 - 0.002, 1], [u1 + 0.002, -1]]) for (let j = 1; j < 7; j++) b.face(F, s > 0 ? [p(0, q, 0.86), p(j + 1, q, 0.86), p(j, q, 0.86)] : [p(0, q, 0.86), p(j, q, 0.86), p(j + 1, q, 0.86)], '#1b1c1e', 0); }
      for (const q of [u0 + 1, u1 - 1]) for (const s of [-1, 1]) b.box(F, q - 0.05, q + 0.05, v + s * 1.0 - 0.05, v + s * 1.0 + 0.05, -0.3, 1.0, '#5b4a3a', 0);
    } else if (kind === 'crates') {
      for (let i = 0; i < 6; i++) { const t = i < 4 ? 0 : 1, cu = t ? u0 + 0.75 + (i - 4) * 1.32 : u0 + 0.7 + (i % 2) * 1.36 + (i > 1 ? 0.12 : 0), cv = t ? v0 + 0.78 : v0 + 0.7 + (i >> 1) * 1.45, a = (rnd(i, 7) - 0.5) * 16, G = frame(...own.to(cu, cv), z + t * 1.14, spot.heading + a), c = ['#8f7450', '#7c6546', '#a08560'][i % 3]; b.box(G, -0.55, 0.55, -0.55, 0.55, 0.04, 1.12, c, S.boards, { dark: 0.85, top: snow ? SNOW : c, topKind: snow ? S.snow : S.boards }); for (const k of [-1, 1]) { b.box(G, k * 0.56 - 0.02, k * 0.56 + 0.02, -0.58, 0.58, 0.0, 0.12, '#5b4a3a', 0); b.box(G, k * 0.56 - 0.02, k * 0.56 + 0.02, -0.58, 0.58, 1.02, 1.13, '#5b4a3a', 0); b.box(G, -0.58, 0.58, k * 0.56 - 0.02, k * 0.56 + 0.02, 1.02, 1.13, '#5b4a3a', 0); } }
    } else if (kind === 'drums') { for (let i = 0; i < 6; i++) { const cu = u0 + 0.4 + (i % 2) * 0.72 + 0.1 * rnd(i, 1), cv = v0 + 0.45 + (i >> 1) * 0.95 + 0.2 * rnd(i, 2), c = ['#3f5a66', '#8a4a34', '#55604f'][Math.floor(rnd(i, 4) * 3)]; b.tube(F, cu, cv, -0.1, 0.88, 0.29, 0.29, c, 0, 12); for (const w of [0.3, 0.6]) b.tube(F, cu, cv, w - 0.02, w + 0.02, 0.305, 0.305, c, 0, 12, false); }
    } else {                                                          // a lean-to for tools
      b.face(F, [[u0, v0, -0.3], [u1, v0, -0.3], [u1, v0, h - 0.6], [u0, v0, h - 0.6]], wall, S.boards); b.face(F, [[u1, v1, -0.3], [u0, v1, -0.3], [u0, v1, h - 0.1], [u1, v1, h - 0.1]], wall, S.boards); b.face(F, [[u0, v1, -0.3], [u0, v0, -0.3], [u0, v0, h - 0.6], [u0, v1, h - 0.1]], wall, S.boards); b.face(F, [[u1, v0, -0.3], [u1, v1, -0.3], [u1, v1, h - 0.1], [u1, v0, h - 0.6]], wall, S.boards);
      const o = 0.3, P = (q, s) => [q, s > 0 ? v1 + o : v0 - o, s > 0 ? h - 0.04 : h - 0.66]; b.face(F, [P(u0 - o, -1), P(u1 + o, -1), P(u1 + o, 1), P(u0 - o, 1)], snow ? '#dfe5ea' : trim, snow ? S.snow : S.ribs); b.box(F, u0 - o, u1 + o, v1 + o - 0.05, v1 + o + 0.02, h - 0.2, h - 0.03, trim, 0, { skip: '' }); b.box(F, u - 1.6, u - 0.6, v1, v1 + 0.05, 0.0, 2.05, door, S.boards); b.box(F, u + 0.4, u + 1.4, v1, v1 + 0.05, 1.1, 1.8, '#c79a5a', S.glass, { glow: 0.12 });
    }
  }
  // a fence along the back and round the corner; here and there a post has gone, and the wire with it
  const post = [], run = [...Array.from({ length: 24 }, (_, i) => [22 - i * 3, YARD.v0 - 1]), ...Array.from({ length: 12 }, (_, i) => [YARD.u0 + 2, YARD.v0 + 1.5 + i * 3])]; run.forEach(([u, v], i) => { const [x, y] = own.to(u, v), g = land.height(x, y), k = rnd(i, 21); if (k < 0.2 || Math.abs(g - z) > 1.2 || paths.some((l) => lineGap(l, spot, [[u, u, v, v]], 6) < 3)) return post.push(null); const t = 1.15 + 0.12 * rnd(i, 22), lean = (rnd(i, 23) - 0.5) * 0.16, w = g - z; b.bar(F, [u, v, w - 0.4], [u + lean * 0.6, v + lean, w + t], 0.11, '#6f5f4c', S.boards); post.push([[u, v, w], lean, t]); });
  const abs = (u, v, w) => [...own.to(u, v), z + w]; post.forEach((p, i) => { const q = post[i + 1]; if (!p || !q || dist(...p[0].slice(0, 2), ...q[0].slice(0, 2)) > 4.2) return; for (const k of [0.5, 0.95]) { const a = abs(p[0][0], p[0][1] + p[1] * k, p[0][2] + k * p[2]), c = abs(q[0][0], q[0][1] + q[1] * k, q[0][2] + k * q[2]), m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2 - 0.05]; wires.push([a, m, 0.004, FENCE], [m, c, 0.004, FENCE]); } });
}
// The trampled ground round what people built: gravel and dust with wheel ruts, its edge eaten away by the grass; and the worn track to
// the nearest path. Lit like the ground it lies on. In snow country it's grey slush.
const TRODDEN = { valley: '#8b8378', north: '#857d70', coast: '#8a806c', basin: '#ab8f62', lakeland: '#8f7853', glacier: '#8a8f92', plateau: '#b39c7e', airfield: '#88826f', lava: '#5f5a56', knuckles: '#948a78' };
function yardMesh(patches, land, light) {                             // patches: { at(u, v) -> [x, y], u0, u1, v0, v1, step, kind (0 yard, 1 track, 2 a stop), ink, snow, seed, ends }
  const pos = [], own = [], ink = [], idx = [];
  for (const { at, u0, u1, v0, v1, step, wide = step, kind, colour, snow, seed = 0, ends = 0 } of patches) {
    const n = Math.max(1, Math.ceil((u1 - u0) / step)), m = Math.max(1, Math.ceil((v1 - v0) / wide)), o = pos.length / 3, c = [1, 3, 5].map((i) => (parseInt(colour.slice(i, i + 2), 16) / 255) ** 2.2);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const u = u0 + (u1 - u0) * i / n, v = v0 + (v1 - v0) * j / m, [x, y] = at(u, v); pos.push(x, land.height(x, y) + 0.045, -y); own.push(u, v, kind, kind === 1 ? ends - u : seed); ink.push(...c, snow); if (i < n && j < m) { const k = o + i * (m + 1) + j; idx.push(k, k + m + 1, k + 1, k + 1, k + m + 1, k + m + 2); } }
  }
  const g = new THREE.BufferGeometry(); for (const [id, list, n] of [['position', pos, 3], ['aYard', own, 4], ['aInk', ink, 4]]) g.setAttribute(id, new THREE.Float32BufferAttribute(list, n)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'trodden ground', side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...light.U },
    vertexShader: 'attribute vec4 aYard, aInk; varying vec4 vY, vC; varying vec3 vWp; varying float vFar; void main() { vY = aYard; vC = aInk; vWp = position; vec4 v = viewMatrix * vec4(position, 1.0); vFar = -v.z; v.xyz *= 1.0 - 0.004 * smoothstep(20.0, 600.0, vFar); gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec4 vY, vC; varying vec3 vWp; varying float vFar; ${LIGHT_GLSL}
float yHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float yNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(yHash(i), yHash(i + vec2(1.0, 0.0)), f.x), mix(yHash(i + vec2(0.0, 1.0)), yHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float stones(vec2 p, float cell, float few, float px, out float tone) { vec2 i = floor(p / cell), f = fract(p / cell) - 0.5; float h = yHash(i), t = yHash(i + 2.9) * 3.14; tone = yHash(i + 5.3); f -= (vec2(yHash(i + 3.1), yHash(i + 7.7)) - 0.5) * 0.5; f = vec2(f.x * cos(t) + f.y * sin(t), f.y * cos(t) - f.x * sin(t)); float r = 0.09 + 0.17 * yHash(i + 11.3), soft = 0.04 + 1.3 * px / cell; return h < few ? 1.0 - smoothstep(r, r + soft, max(length(f * vec2(1.0, 1.5)), abs(f.x + 0.6 * f.y) * 1.25)) : 0.0; }
float rut(float v) { return 1.0 - smoothstep(0.10, 0.42, abs(abs(v) - 0.78)); }
void main() {
  vec2 p = vWp.xz, q = vY.xy; float px = max(length(dFdx(p)), length(dFdy(p))), near = 1.0 - smoothstep(0.03, 0.16, px), mid_ = 1.0 - smoothstep(0.12, 0.7, px), broad = yNoise(p * 0.13), mid = yNoise(p * 0.6 + 7.0), fine = mix(0.5, yNoise(p * 2.7), mid_), grit = mix(0.5, yNoise(p * 13.0), near), on, wheels = 0.0;
  if (vY.z < 0.5) {                                                   /* a yard: worn bare in the middle and before the doors, let go towards the edge */
    vec2 a = abs(q - vec2(-2.0, 5.0)) - vec2(40.0, 19.0); float d = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0); on = 1.0 - smoothstep(-3.0, 9.0, d + 9.0 * (broad - 0.5) + 5.0 * (mid - 0.5));
    float bend = 1.2 * (yNoise(q * 0.07 + vY.w) - 0.5); wheels = max(rut(q.y - 0.3 + bend * 3.0) * smoothstep(29.0, 33.0, q.x), rut(q.y - 24.6 + bend * 2.0) * smoothstep(34.0, 24.0, abs(q.x + 4.0)));
  } else if (vY.z < 1.5) { float s = abs(q.y + 0.7 * (broad - 0.5)); wheels = rut(q.y + 0.5 * (yNoise(vec2(q.x * 0.11, 3.0)) - 0.5)); on = max(1.0 - smoothstep(0.9, 2.1, s + 1.1 * (mid - 0.5)), wheels) * (0.72 + 0.28 * smoothstep(0.15, 0.6, s)) * smoothstep(0.0, 5.0, vY.w); }
  else on = 1.0 - smoothstep(0.55, 1.0, length(q) / vY.w + 0.45 * (broad - 0.5) + 0.35 * (mid - 0.5));
  float a = smoothstep(0.30, 0.72, on + 0.42 * (fine - 0.5) + 0.30 * (grit - 0.5)); if (a < 0.01) discard;
  vec3 c = vC.rgb * (0.74 + 0.34 * broad + 0.22 * mid + 0.20 * (fine - 0.5) + 0.46 * (grit - 0.5)); c *= 1.0 - 0.30 * wheels * (0.6 + 0.8 * fine); c *= 1.0 - 0.22 * smoothstep(0.62, 0.8, yNoise(p * 0.31 + 31.0));
  if (px < 0.05) {                                                     /* what lies on it, close by: grains, and small stones with a dark side */
    float close = 1.0 - smoothstep(0.012, 0.05, px), t1, t2, t3, s1 = stones(p, 0.19, 0.34, px, t1), s2 = stones(p * mat2(0.8, 0.6, -0.6, 0.8), 0.083, 0.5, px, t2), under = stones(p + vec2(0.012, 0.016), 0.19, 0.34, px, t3); c *= 1.0 + close * 0.7 * (yNoise(p * 43.0) - 0.5) * (1.0 - smoothstep(0.004, 0.018, px));
    c *= 1.0 - 0.42 * close * under * (1.0 - s1); c = mix(c, vC.rgb * (0.5 + 0.7 * t2), 0.8 * close * s2); c = mix(c, mix(vC.rgb, vec3(0.20, 0.19, 0.18), 0.5) * (0.55 + 0.75 * t1), close * s1); }
  float white = max(vC.a * (0.45 + 0.5 * smoothstep(0.35, 0.75, mid + 0.5 * (fine - 0.5))) * (1.0 - 0.55 * wheels), 0.85 * uFresh); c = mix(c, vec3(0.60, 0.64, 0.70), white);
  gl_FragColor = vec4(aaOut(aaHaze(aaLit(c, vec3(0.0, 1.0, 0.0), vWp, 1.0), vWp)).rgb, a * (0.80 + 0.16 * mid) * (1.0 - smoothstep(1800.0, 3600.0, vFar)));
}`,
  })); mesh.frustumCulled = false; mesh.renderOrder = 1; return mesh;
}
const WARM = [1, 0.72, 0.4], lampAt = (F, [u, v, w], colour, size = 1.2, least = 2.6, blink = 0) => ({ x: F.x + u * F.s + v * F.c, y: F.y + u * F.c - v * F.s, z: F.z + w, colour, size, least, blink });

function buildHut(b, land, site, solids, lamps, wires, casters, pools, start) {
  const p = hutPlace(site, land), z = land.base(p.x, p.y), F = frame(p.x, p.y, z, p.heading), snow = land.kind(p.x, p.y).snow > 0.35, [wall, trim, door] = PAINT[1], E = 2.55, T = 4, H = 3.1, dark = '#3a2e25';
  b.box(F, -H, H, -H, H, -0.8, 0.25, '#7d7a76', S.concrete, { dark: 0.8 }); b.box(F, -3, 3, -3, 3, 0.25, E, wall, S.boards, { skip: 'bt', dark: 0.82 });
  b.face(F, [[3, -3, E], [3, 3, E], [3, 0, T - 0.3]], wall, S.boards); b.face(F, [[-3, 3, E], [-3, -3, E], [-3, 0, T - 0.3]], wall, S.boards);
  // the roof: boards, and the snow that has come to rest on them, thicker towards the eaves, with a round lip
  const t = snow ? 0.24 : 0.02, up = (T - E) / 3, top = T - t; for (const s of [-1, 1]) { const v = s * 3.5, w = top - 3.5 * up; b.face(F, [[-3.5, v, w], [3.5, v, w], [3.5, 0, top], [-3.5, 0, top]], snow ? SNOW : '#4d5358', snow ? S.snow : S.ribs); b.face(F, [[-3.5, v, w - 0.15], [3.5, v, w - 0.15], [3.5, v, w], [-3.5, v, w]], trim, 0); b.face(F, [[-3.5, v, w - 0.15], [3.5, v, w - 0.15], [3.5, 0, top - 0.15], [-3.5, 0, top - 0.15]], dark, S.boards); for (const u of [-3.5, 3.5]) b.face(F, [[u, v, w - 0.17], [u, 0, top - 0.17], [u, 0, top], [u, v, w]], trim, 0); }
  if (snow) b.sheet(F, 26, 26, (i, j) => {
    const x = b.lip(i / 26), y = b.lip(j / 26), u = x * (3.58 + 0.045 * Math.sin(y * 5 + 1) + 0.03 * Math.sin(y * 13)), v = y * (3.6 + 0.06 * Math.sin(x * 4 + 2) + 0.035 * Math.sin(x * 11)), under = top - up * Math.abs(v) - 0.05, over = T - up * (Math.sqrt(v * v + 0.3) - 0.548) + 0.03 * Math.sin(u * 1.3 + v * 0.9) + 0.02 * Math.sin(u * 2.9 - v * 1.7);
    return [u, v, under + (over - under) * b.round(x, 9) * b.round(y, 8)];
  }, SNOW, S.snow);
  for (const u of [-3, 3]) for (const v of [-3, 3]) b.box(F, u - 0.09, u + 0.09, v - 0.09, v + 0.09, 0.25, E, trim, 0);
  b.box(F, 3, 3.06, -0.62, 0.62, 0.25, 2.37, trim, 0); b.box(F, 3.03, 3.1, -0.5, 0.5, 0.27, 2.27, door, S.boards); b.box(F, 3.1, 3.14, 0.32, 0.4, 1.2, 1.32, '#d9c27a', 0); b.box(F, 3.1, 4.0, -0.8, 0.8, -0.6, 0.15, '#75695a', S.boards);
  const pane = (u, v, along) => {                                     // a frame, the glass, two glazing bars, and snow on the sill
    const w = [1.05, 1.95], out = along ? Math.sign(v) : Math.sign(u), at = (l0, l1, d0, d1) => along ? [u + l0, u + l1, Math.min(v + d0 * out, v + d1 * out), Math.max(v + d0 * out, v + d1 * out)] : [Math.min(u + d0 * out, u + d1 * out), Math.max(u + d0 * out, u + d1 * out), v + l0, v + l1];
    b.box(F, ...at(-0.55, 0.55, -0.04, 0.04), w[0] - 0.1, w[1] + 0.1, trim, 0, { skip: '' }); b.box(F, ...at(-0.45, 0.45, -0.04, 0.07), ...w, '#e8a650', S.glass, { glow: 0.7, skip: '' }); b.box(F, ...at(-0.022, 0.022, 0, 0.09), ...w, trim, 0); b.box(F, ...at(-0.45, 0.45, 0, 0.09), 1.52, 1.56, trim, 0, { skip: '' }); b.box(F, ...at(-0.6, 0.6, 0, 0.16), w[0] - 0.15, w[0] - 0.1, trim, 0, { skip: '' }); if (snow) b.cushion(F, ...at(-0.56, 0.56, 0.05, 0.17), w[0] - 0.1, 0.07);
    const reach = [F.x + (along ? u * F.s + (v + 2 * out) * F.c : (u + 2 * out) * F.s + v * F.c), F.y + (along ? u * F.c - (v + 2 * out) * F.s : (u + 2 * out) * F.c - v * F.s)], away = along ? [F.c, -F.s] : [F.s, F.c]; pools.push({ x: reach[0], y: reach[1], z, a: away.map((q) => q * 3.4), b: [away[1] * 2.2, -away[0] * 2.2], colour: WARM, strength: 0.8 });
  };
  pane(3.02, 1.75, false); pane(0, 3.02, true); pane(0, -3.02, true); pane(-3.02, 0, false); b.tube(F, -1.2, -1.3, 2.6, 4.75, 0.13, 0.13, '#3a3c40', 0, 10); b.tube(F, -1.2, -1.3, 4.75, 4.88, 0.21, 0.21, '#3a3c40', 0, 10); if (snow) b.cushion(F, -1.38, -1.02, -1.48, -1.12, 4.87, 0.09);
  lamps.push({ ...lampAt(F, [3.45, 0, 2.5], [1, 0.7, 0.36], 1.5), wall: [3.17, 0, 2.0, F] }); b.box(F, 3, 3.3, -0.08, 0.08, 2.48, 2.6, '#e8d9b0', 0, { glow: 0.9 });
  // firewood under its own snow, and two drums
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9 - r; i++) b.tube(frame(p.x + F.s * (-1.9 + i * 0.27 + r * 0.13) + F.c * -3.75, p.y + F.c * (-1.9 + i * 0.27 + r * 0.13) - F.s * -3.75, z + 0.13 + r * 0.23, p.heading), 0, 0, 0, 0.001, 0.13, 0.13, '#a08258', 0, 6);
  b.box(F, -2.1, 0.5, -4.1, -3.45, -0.3, 1.0, '#5d4734', S.boards); if (snow) b.cushion(F, -2.17, 0.57, -4.17, -3.4, 0.98, 0.2); for (const [u, v, h] of [[-2.2, 3.9, 0.88], [-1.5, 4.0, 0.88]]) { b.tube(F, u, v, -0.2, h, 0.29, 0.29, '#3f5a66', 0, 14); if (snow) b.cushion(F, u - 0.27, u + 0.27, v - 0.27, v + 0.27, h - 0.01, 0.15); }
  if (snow) {                                                         // drifts against the walls, trodden down in front of the door
    const ring = [], N = 8; for (let k = 0; k < 4; k++) { const n = [[1, 0], [0, 1], [-1, 0], [0, -1]][k], a = [-n[1], n[0]]; for (let q = 0; q <= N; q++) ring.push([n[0] * H + a[0] * H * (q / N * 2 - 1), n[1] * H + a[1] * H * (q / N * 2 - 1), ...n]); for (const q of [0.5, 1, 1.5]) { const g = (k + q / 2) * Math.PI / 2; ring.push([n[0] * H + a[0] * H, n[1] * H + a[1] * H, Math.cos(g), Math.sin(g)]); } }
    const turn = [...ring.slice(N / 2), ...ring.slice(0, N / 2 + 1)], M = 6; b.sheet(F, turn.length - 1, M, (i, j) => { const [u, v, nu, nv] = turn[i], q = j / M, by = clamp((Math.abs(v) - 0.75) / 0.9, 0, 1), clear = u > H - 0.01 ? by * by : 1, heap = clear * (0.27 + 0.1 * Math.sin(u * 1.1 + v * 0.7 + 1) + 0.06 * Math.sin(u * 2.3 - v * 1.9)), d = q * (0.55 + heap * 2.1); return [u + nu * d, v + nv * d, heap * (1 - q) ** 1.8 + 0.05 * (1 - q) - 0.035 * q]; }, SNOW, S.snow);
  }
  // the mast: 9 m, with a wind gauge, held by three wires
  const M = [-6.5, 5]; b.tube(F, ...M, -0.5, 9, 0.07, 0.05, '#c9ccc9', 0, 6); b.box(F, M[0] - 0.55, M[0] + 0.55, M[1] - 0.03, M[1] + 0.03, 8.2, 8.27, '#c9ccc9', 0, { skip: '' }); for (const k of [-0.55, 0.55]) b.tube(F, M[0] + k, M[1], 8.25, 8.5, 0.09, 0.02, '#8d3b2c', 0, 6); b.box(F, M[0] - 0.25, M[0] + 0.25, M[1] - 0.17, M[1] + 0.17, 1.1, 1.7, '#d8d2c4', 0, { skip: '' }); if (snow) b.cushion(F, M[0] - 0.26, M[0] + 0.26, M[1] - 0.18, M[1] + 0.18, 1.69, 0.12);
  const abs = ([u, v, w]) => [F.x + u * F.s + v * F.c, F.y + u * F.c - v * F.s, z + w]; for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; wires.push([abs([M[0], M[1], 7]), abs([M[0] + Math.cos(a) * 3.6, M[1] + Math.sin(a) * 3.6, 0]), 0.008, STAY]); } lamps.push(lampAt(F, [...M, 9.05], [1, 0.12, 0.05], 0.7, 2.2, 0.4));
  const C = (u, v, h) => [p.x + F.s * u + F.c * v, p.y + F.c * u - F.s * v, h]; casters.push({ site, z, pts: [-1, 1].flatMap((i) => [C(i * 3.1, -3.1, 0), C(i * 3.1, 3.1, 0), C(i * 3.5, -3.5, 2.2), C(i * 3.5, 3.5, 2.2), C(i * 3.5, 0, T)]) }, { site, z, pts: [[-0.08, 0, 0], [0.08, 0, 0], [-0.06, 0, 9], [0.06, 0, 9], [0, -0.08, 0], [0, 0.08, 0], [0, 0.06, 9]].map(([u, v, h]) => C(M[0] + u, M[1] + v, h)) });
  solids.push({ x: p.x, y: p.y, z0: z - 1, z1: z + T, hx: 3.1, hy: 3.1, heading: p.heading });
  p.paths = snow ? [[C(4.1, 0), C(6.5, 0.6), [start.x, start.y]], [C(4.1, -0.2), C(4.7, -2.6), C(3.4, -4.9), C(0.6, -5.1), C(-1.6, -4.7)], [C(4.1, 0.3), C(5.0, 3.2), C(2.2, 5.6), C(-3.0, 5.9), C(-6.0, 5.4)]].map((q) => q.map(([x, y]) => [x, y])) : []; return p;
}

// The gate where the trail from the station comes in: two posts on stone feet, the site's name across, a lantern on each post for whoever comes and one for whoever leaves
function buildGate(b, land, site, g, solids, lamps, pools, boards) {
  const era = eraOf(site), [, trim, accent] = PAINT[era], old = era <= 4, z = g.z = land.base(g.x, g.y), F = frame(g.x, g.y, z, g.heading), snow = land.kind(g.x, g.y).snow > 0.45, V = GATE.half + GATE.foot, H = GATE.high, wood = old ? '#6d543d' : '#5d6a72', kind = old ? S.boards : S.plain, W = V + 0.75;
  for (const s of [-1, 1]) {
    const v = s * V, x = g.x + F.c * v, y = g.y - F.s * v, w = land.base(x, y) - z, k = GATE.foot; b.box(F, -k, k, v - k, v + k, w - 1.2, w + 0.6, '#8b8781', S.concrete, { dark: 0.78 }); b.box(F, -0.21, 0.21, v - 0.21, v + 0.21, w + 0.6, H, wood, kind, { dark: 0.85 }); b.box(F, -0.23, 0.23, v - 0.23, v + 0.23, w + 1.3, w + 1.72, accent, 0, { skip: '' });
    b.bar(F, [0, v - s * 0.12, 2.6], [0, v - s * 0.95, 3.46], 0.16, wood); solids.push({ x, y, z0: z + w - 1, z1: z + H, hx: k, hy: k, heading: g.heading });
    for (const e of [-1, 1]) { b.box(F, Math.min(e * 0.2, e * 0.62), Math.max(e * 0.2, e * 0.62), v - 0.035, v + 0.035, 3.06, 3.13, '#33373a', 0, { skip: '' }); b.box(F, e * 0.56 - 0.15, e * 0.56 + 0.15, v - 0.15, v + 0.15, 2.62, 3.0, '#f0dba8', 0, { glow: 0.95, skip: '' }); b.box(F, e * 0.56 - 0.2, e * 0.56 + 0.2, v - 0.2, v + 0.2, 3.0, 3.07, '#33373a', 0, { skip: '' }); lamps.push(lampAt(F, [e * 0.58, v, 2.8], WARM, e < 0 ? 2.1 : 1.5)); }
    if (snow) b.cushion(F, -k, k, v - k, v + k, w + 0.58, 0.14);
  }
  b.box(F, -0.17, 0.17, -W, W, 4.74, 5.06, wood, kind, { skip: '' }); b.box(F, -0.1, 0.1, -V, V, 3.4, 3.56, wood, kind, { skip: '' }); b.box(F, -0.06, 0.06, -3.12, 3.12, 3.62, 4.7, '#2b3734', 0, { skip: '' }); if (snow) b.cushion(F, -0.18, 0.18, -W, W, 5.04, 0.16);
  boards.push({ x: g.x, y: g.y, z, up: 3.625, width: 6.2, wide: true, heading: (g.heading + 180) % 360, title: site.name || site.id, text: [`Era ${era}, ${ERA_NAMES[era].toLowerCase()}   ·   ${site.flat_m[0].toLocaleString('en')} × ${site.flat_m[1]} m`], back: '#33423f' });
  for (const e of [-1, 1]) pools.push({ x: g.x + F.s * 0.12 * e, y: g.y + F.c * 0.12 * e, z: z + 4.16, a: [F.c * 3.3, -F.s * 3.3, 0], b: [0, 0, 0.62], colour: WARM, strength: e < 0 ? 1.1 : 0.8, flat: true });   // their light on the name
}
// Low posts in pairs along a drive, white with a coloured head: they show the way from afar. Where snow lies they are taller and dark
function drivePosts(b, land, line, site, snow, paths, built) {
  const [, , accent] = PAINT[eraOf(site)]; let run = 0, next = 9; const all = line.reduce((n, p, i) => n + (i ? dist(...p, ...line[i - 1]) : 0), 0);
  for (let i = line.length - 2; i > 0; i--) {                         // from the gate on
    run += dist(...line[i], ...line[i + 1]); if (run < next || all - run < 7) continue; next += 13; const h = lineHeading(line, i);
    for (const k of [-1, 1]) {
      const x = line[i][0] + Math.cos(h * D2R) * 2.9 * k, y = line[i][1] - Math.sin(h * D2R) * 2.9 * k; if (paths.some((l) => l !== line && nearestOnLine(l, x, y).d < 2.1) || built(x, y) < 0.6 || land.water(x, y)) continue;
      const F = frame(x, y, land.height(x, y), h), t = snow ? 1.9 : 1.15, r = 0.085; b.box(F, -r, r, -r, r, -0.5, t - 0.5, snow ? '#4a3d33' : '#e2ded2', 0, { skip: 'bt', dark: 0.8 }); b.box(F, -r - 0.01, r + 0.01, -r - 0.01, r + 0.01, t - 0.5, t - 0.16, accent, 0, { skip: 'b' }); b.box(F, -r, r, -r, r, t - 0.16, t, snow ? '#e9e4d6' : '#3a3c40', 0, { skip: 'b' });
    }
  }
}
// The small sites: a cabin on legs, as people build them on snow, with steps up to its door, lit windows and a mast
function buildCabin(b, land, site, p, solids, lamps, casters, wires) {
  const z = land.base(p.x, p.y), F = frame(p.x, p.y, z, p.heading), red = '#a8432c', pale = '#d8d4c8', dark = '#3a4045', U = 5.5, V = 2, lo = 1.15, hi = 3.75, snow = land.kind(p.x, p.y).snow > 0.3;
  for (const u of [-4.6, -1.6, 1.6, 4.6]) for (const v of [-1.5, 1.5]) { b.box(F, u - 0.11, u + 0.11, v - 0.11, v + 0.11, -1, lo, dark, 0); b.box(F, u - 0.34, u + 0.34, v - 0.34, v + 0.34, -0.3, 0.12, '#8b8781', S.concrete); } for (const v of [-1.5, 1.5]) b.box(F, -U, U, v - 0.12, v + 0.12, lo - 0.24, lo, dark, 0, { skip: '' });
  b.box(F, -U, U, -V, V, lo, hi, red, S.ribs, { skip: '', dark: 0.9 }); b.box(F, -U - 0.02, U + 0.02, -V - 0.02, V + 0.02, lo + 0.62, lo + 0.86, pale, 0, { skip: 'bt' }); b.box(F, -U - 0.15, U + 0.15, -V - 0.15, V + 0.15, hi, hi + 0.14, dark, 0, { skip: '' }); if (snow) b.cushion(F, -U - 0.1, U + 0.1, -V - 0.1, V + 0.1, hi + 0.12, 0.24);
  b.box(F, -0.55, 0.55, V, V + 0.06, lo + 0.02, lo + 2.12, pale, 0, { skip: '' }); b.box(F, -0.46, 0.46, V + 0.03, V + 0.1, lo + 0.06, lo + 2.04, '#6b2b1f', 0, { skip: '' }); for (const u of [-3.9, -2.2, 2.2, 3.9]) for (const s of [-1, 1]) { const v = s * V; b.box(F, u - 0.52, u + 0.52, Math.min(v, v + s * 0.04), Math.max(v, v + s * 0.04), lo + 1.05, lo + 1.95, pale, 0, { skip: '' }); b.box(F, u - 0.42, u + 0.42, Math.min(v, v + s * 0.07), Math.max(v, v + s * 0.07), lo + 1.14, lo + 1.86, '#e8a650', S.glass, { glow: 0.6, skip: '' }); }
  b.box(F, -1.1, 1.1, V, V + 1.0, lo - 0.1, lo, '#7d8286', 0, { skip: '' }); for (let k = 0; k < 4; k++) b.box(F, -0.8, 0.8, V + 1.0 + k * 0.32, V + 1.36 + k * 0.32, lo - 0.29 - k * 0.24, lo - 0.21 - k * 0.24, '#7d8286', 0, { skip: '' }); for (const u of [-1.05, 1.05]) { b.box(F, u - 0.03, u + 0.03, V + 0.94, V + 1.0, lo, lo + 1.0, dark, 0); b.bar(F, [u, V, lo + 0.98], [u, V + 0.98, lo + 0.98], 0.06, dark); b.bar(F, [u, V + 0.98, lo + 0.98], [u, V + 2.2, 0.95], 0.06, dark); }
  b.box(F, -0.16, 0.16, V, V + 0.22, lo + 2.3, lo + 2.5, '#f0dba8', 0, { glow: 0.95, skip: '' }); lamps.push(lampAt(F, [0, V + 0.3, lo + 2.36], WARM, 1.9), lampAt(F, [U - 0.7, -V + 0.5, 11.1], [1, 0.12, 0.05], 0.9, 2.4, 0.6)); b.tube(F, U - 0.7, -V + 0.5, hi, 11, 0.07, 0.05, '#c9ccc9', 0, 6); b.box(F, U - 1.35, U - 0.05, -V + 0.47, -V + 0.53, 9.6, 9.67, '#c9ccc9', 0, { skip: '' }); b.tube(F, -U + 1.1, 0.7, hi, hi + 1.0, 0.12, 0.12, dark, 0, 8);
  { const abs = ([u, v, w]) => [F.x + u * F.s + v * F.c, F.y + u * F.c - v * F.s, z + w]; for (const q of [[U + 3.2, -V - 0.4], [U - 2.2, -V - 3.4], [-U + 2, V]]) wires.push([abs([U - 0.7, -V + 0.5, 9]), abs([...q, q[1] === V ? hi : 0]), 0.008, STAY]); }
  const at = (u, v, hx, hy, z0, z1) => solids.push({ x: p.x + F.s * u + F.c * v, y: p.y + F.c * u - F.s * v, z0: z + z0, z1: z + z1, hx, hy, heading: p.heading }), C = (u, v, h) => [p.x + F.s * u + F.c * v, p.y + F.c * u - F.s * v, h]; at(0, 0, U, V, -1, hi); at(0, V + 0.5, 1.1, 0.5, -1, lo); for (let k = 0; k < 4; k++) at(0, V + 1.18 + k * 0.32, 0.8, 0.17, -1, lo - 0.21 - k * 0.24);
  casters.push({ site, z, pts: [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [C(i * U, j * V, lo), C(i * U, j * V, hi + 0.2)])) });
}

// The outline of a site, as a surveyor leaves it: weathered stakes with a little paint on the head, taller ones at the corners, and a
// string from each to the next. There is a gate wherever a track or a building stands in the line.
function buildOutline(b, land, site, tracks, built, wires) {
  const near = []; for (const [, t] of tracks) for (const p of t.pts) if (siteDistance(site, p[0], p[1]) < 8) near.push(p);
  const open = (x0, y0, x1, y1, most) => { const dx = x1 - x0, dy = y1 - y0, q = dx * dx + dy * dy; for (const p of near) { const u = q ? clamp(((p[0] - x0) * dx + (p[1] - y0) * dy) / q, 0, 1) : 0, ex = p[0] - x0 - dx * u, ey = p[1] - y0 - dy * u; if (ex * ex + ey * ey < most * most) return true; } for (let u = 0; u <= 1; u += 0.125) if (built(x0 + dx * u, y0 + dy * u) < 0.5) return true; return false; };
  const c = siteCorners(site), [, , paint] = PAINT[eraOf(site)], long = Math.max(...(site.flat_m ?? [100])) > 1000, gap = long ? 20 : Math.max(...(site.flat_m ?? [100])) < 150 ? 10 : 15;
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4], l = dist(...p, ...q), n = Math.max(1, Math.round(l / gap)), h = Math.atan2(q[0] - p[0], q[1] - p[1]) / D2R; let last = null;
    for (let j = 0; j <= n; j++) {
      const x = p[0] + (q[0] - p[0]) * j / n, y = p[1] + (q[1] - p[1]) * j / n, z = land.height(x, y), big = j === 0 || j === n, stands = !open(x, y, x, y, 3.4), k = hash(Math.round(x), Math.round(y), 5), r = big ? 0.05 : 0.028, t = big ? 1.25 : 0.72 + 0.1 * k, F = frame(x, y, z, h + (k - 0.5) * 24);
      if (j < n && stands) { b.box(F, -r, r, -r, r, -0.4, t - 0.13, '#857762', S.boards, { skip: 'bt', dark: 0.75 }); b.box(F, -r - 0.004, r + 0.004, -r - 0.004, r + 0.004, t - 0.13, t, paint, 0); }
      const tie = [x, y, z + 0.55]; if (last && stands && !open(last[0], last[1], x, y, 4)) { const mx = (last[0] + x) / 2, my = (last[1] + y) / 2, floor = land.height(mx, my), mid = [mx, my, Math.max((last[2] + tie[2]) / 2 - 0.05, floor + 0.12)]; if (mid[2] - floor < 1.3) wires.push([last, mid, 0.003, STRING], [mid, tie, 0.003, STRING]); } last = stands ? tie : null;
    }
  }
}

// The runway: 45 m of paving down the middle, a centre line, bars and numbers at both ends, lamps along the edges. Gives back what builds the lamps' stalks, which are only there near you
const DIGIT = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function buildRunway(b, land, site, lamps, solids) {
  const stalks = [];
  const f = siteFrame(site), h = Math.atan2(f.ux, f.uy) / D2R, L = f.hl - 6, HALF = 22.5, z0 = land.base(site.x, site.y), F = frame(site.x, site.y, z0, h), W = (u, v) => land.base(site.x + f.ux * u - f.vx * v, site.y + f.uy * u - f.vy * v) - z0, white = '#dcdad2';
  const sheet = (u0, u1, v0, v1, up, colour, kind, step = 50) => { const n = Math.max(1, Math.ceil((u1 - u0) / step)); for (let i = 0; i < n; i++) { const a = u0 + (u1 - u0) * i / n, c = u0 + (u1 - u0) * (i + 1) / n; b.face(F, [[a, v0, W(a, 0) + up], [c, v0, W(c, 0) + up], [c, v1, W(c, 0) + up], [a, v1, W(a, 0) + up]], colour, kind); } };
  sheet(-L, L, -HALF, HALF, 0.05, '#5e5e5a', S.paved); for (const s of [-1, 1]) sheet(-L, L, s * (HALF - 0.9) - 0.45, s * (HALF - 0.9) + 0.45, 0.065, white, S.paint);
  for (let u = -L + 120; u < L - 130; u += 50) sheet(u, u + 30, -0.45, 0.45, 0.065, white, S.paint);
  for (const s of [-1, 1]) {
    const at = (u) => s * (L - u), bar = (u0, u1, v0, v1) => sheet(Math.min(at(u0), at(u1)), Math.max(at(u0), at(u1)), v0, v1, 0.065, white, S.paint); for (let i = 0; i < 12; i++) { const v = (i - 5.5) * 3.5 + (i < 6 ? -0.6 : 0.6); bar(6, 36, v - 0.9, v + 0.9); } for (const k of [-1, 1]) { bar(300, 345, k * 9 - 3, k * 9 + 3); for (let j = 0; j < 3; j++) bar(150, 172, k * (6 + j * 3) - 0.9, k * (6 + j * 3) + 0.9); }
    const text = String(Math.round((((s < 0 ? h : h + 180) % 360) || 360) / 10) || 36).padStart(2, '0'); [...text].forEach((d, i) => { const m = (i ? 3.4 : -3.4) * -s; for (const g of DIGIT[d]) { const seg = { a: [8.2, 9, -2, 2], d: [0, 0.8, -2, 2], g: [4.1, 4.9, -2, 2], b: [4.5, 9, 1.2, 2], c: [0, 4.5, 1.2, 2], f: [4.5, 9, -2, -1.2], e: [0, 4.5, -2, -1.2] }[g], v = [seg[2], seg[3]].map((q) => m - q * s).sort((p, q) => p - q); bar(44 + seg[0], 44 + seg[1], ...v); } });
    const post = (u, v, w, glass) => stalks.push(() => { b.box(F, u - 0.17, u + 0.17, v - 0.17, v + 0.17, w - 0.2, w + 0.06, '#77766f', S.concrete); b.tube(F, u, v, w + 0.06, w + 0.29, 0.035, 0.035, '#b7a93a', 0, 6, false); b.box(F, u - 0.075, u + 0.075, v - 0.075, v + 0.075, w + 0.28, w + 0.31, '#3c3e42', 0, { skip: '' }); b.box(F, u - 0.055, u + 0.055, v - 0.055, v + 0.055, w + 0.31, w + 0.43, glass, 0, { glow: 0.95 }); });   // a stalk on a slab, with a glass the size of a jar
    for (let v = -21; v <= 21; v += 3) { lamps.push(lampAt(F, [at(1), v, W(at(1), 0) + 0.38], [0.25, 1, 0.5], 1.1, 3)); post(at(1), v, W(at(1), 0), '#9fe0b4'); }
    for (let u = 0; u <= L; u += 60) for (const v of [-24, 24]) { const q = s * u; if (s < 0 && !u) continue; lamps.push(lampAt(F, [q, v, W(q, v) + 0.38], [1, 0.84, 0.56], 1.3, 3)); post(q, v, W(q, v), '#f1e6c6'); }
  }
  b.until(3500);
  // along both edges, in pairs, the markers an airfield has: tents of sheet metal, 3 m long, orange and white, so that its line shows from far off
  for (let u = -L + 30; u < L - 20; u += STRIP.every) for (const s of [-1, 1]) {
    const v = s * STRIP.marks, w = W(u, v) - 0.05, up = 1.0, k = 0.62; [-1.5, -0.5, 0.5].forEach((a, i) => { const c = i === 1 ? '#ece8dc' : '#d8601f'; b.face(F, [[u + a, v - k, w], [u + a + 1, v - k, w], [u + a + 1, v, w + up], [u + a, v, w + up]], c, 0); b.face(F, [[u + a + 1, v + k, w], [u + a, v + k, w], [u + a, v, w + up], [u + a + 1, v, w + up]], c, 0); });
    b.face(F, [[u - 1.5, v + k, w], [u - 1.5, v - k, w], [u - 1.5, v, w + up]], '#d8601f', 0); b.face(F, [[u + 1.5, v - k, w], [u + 1.5, v + k, w], [u + 1.5, v, w + up]], '#d8601f', 0);
  }
  {                                                                   // a small tower to watch it from: a shaft, a room with glass all round, a rail, a red lamp
    const [tu, tv] = STRIP.tower, w = W(tu, tv), T = frame(site.x + f.ux * tu - f.vx * tv, site.y + f.uy * tu - f.vy * tv, z0 + w, h), pale = '#d3d0c6', dark = '#3b4247', orange = '#d8601f'; b.box(T, -2.1, 2.1, -2.1, 2.1, -1, 0.3, '#8b8781', S.concrete, { dark: 0.8 }); b.box(T, -1.7, 1.7, -1.7, 1.7, 0.3, 8.2, pale, S.concrete, { dark: 0.85 }); b.box(T, -1.72, 1.72, -1.72, 1.72, 6.6, 7.5, orange, 0, { skip: 'bt' }); b.box(T, -0.5, 0.5, -1.78, -1.68, 0.3, 2.4, dark, 0); for (const q of [3.4, 5.4]) b.box(T, -0.35, 0.35, 1.68, 1.76, q, q + 0.9, '#c79a5a', S.glass, { glow: 0.35, skip: '' });
    b.box(T, -3.1, 3.1, -3.1, 3.1, 8.2, 8.45, dark, 0, { skip: '' }); b.box(T, -2.3, 2.3, -2.3, 2.3, 8.45, 9.3, pale, 0); b.box(T, -2.25, 2.25, -2.25, 2.25, 9.3, 10.9, '#c79a5a', S.glass, { glow: 0.3 }); for (const i of [-1, 1]) for (const j of [-1, 1]) { b.box(T, i * 2.24 - 0.09, i * 2.24 + 0.09, j * 2.24 - 0.09, j * 2.24 + 0.09, 9.3, 10.9, pale, 0); b.box(T, i * 3.02 - 0.03, i * 3.02 + 0.03, j * 3.02 - 0.03, j * 3.02 + 0.03, 8.45, 9.5, dark, 0); }
    for (const s of [-1, 1]) { b.box(T, -3.05, 3.05, s * 3.02 - 0.03, s * 3.02 + 0.03, 9.44, 9.5, dark, 0, { skip: '' }); b.box(T, s * 3.02 - 0.03, s * 3.02 + 0.03, -3.05, 3.05, 9.44, 9.5, dark, 0, { skip: '' }); b.box(T, -2.26, 2.26, s * 2.26 - 0.03, s * 2.26 + 0.03, 10.05, 10.12, pale, 0, { skip: '' }); } b.box(T, -2.8, 2.8, -2.8, 2.8, 10.9, 11.2, dark, 0, { skip: '' }); b.tube(T, 1.2, 1.2, 11.2, 14.2, 0.06, 0.04, '#c9ccc9', 0, 6); lamps.push(lampAt(T, [1.2, 1.2, 14.3], [1, 0.12, 0.05], 1.1, 2.6, 0.5), lampAt(T, [0, -1.95, 2.8], WARM, 1.6)); b.box(T, -0.15, 0.15, -1.9, -1.7, 2.7, 2.85, '#f0dba8', 0, { glow: 0.95, skip: '' }); solids.push({ x: T.x, y: T.y, z0: z0 + w - 1, z1: z0 + w + 11, hx: 2.1, hy: 2.1, heading: h });
  }
  for (const [u, v, H, R] of [[-(L - 420), 60, 6, 0.45], [L - 420, 60, 6, 0.45], [STRIP.enter + 14, -(HALF + 14), 8.5, 0.62]]) { const w = W(u, v); b.tube(F, u, v, w - 0.5, w + H, R * 0.2, R * 0.13, '#d9d5cb', 0, 6); if (H > 7) { b.box(F, u - 0.6, u + 0.6, v - 0.6, v + 0.6, w - 0.6, w + 0.3, '#8b8781', S.concrete); solids.push({ x: site.x + f.ux * u - f.vx * v, y: site.y + f.uy * u - f.vy * v, z0: z0 + w - 1, z1: z0 + w + 1.4, hx: 0.3, hy: 0.3, heading: h }); } for (let i = 0; i < 5; i++) { const r = (k) => R * (1 - k * 0.13), c = i % 2 ? '#e4e0d6' : '#d8601f', G = frame(site.x + f.ux * u - f.vx * v, site.y + f.uy * u - f.vy * v, z0 + w + H - 0.4, 115); const n = 10, p = (j, k) => { const a = j / n * 2 * Math.PI; return [0.15 + k * R * 1.55, Math.cos(a) * r(k), Math.sin(a) * r(k) - k * k * 0.03 * R]; }; for (let j = 0; j < n; j++) b.face(G, [p(j, i), p(j + 1, i), p(j + 1, i + 1), p(j, i + 1)], c, 0); } }
  return () => stalks.forEach((f) => f());
}

// ---- railways ----
const BED = 1.62, TRESTLE_M = 2.4;                                    // half the ballast's top; from this height (or over water) it stands on legs
function railNodes(lines, r, land) {                                   // every other point of the track, and its lead past a free end
  const t = lines.tracks.get(r.id), join = lines.joins.get(r.id), pts = t.pts, out = [], node = (p, s) => out.push({ x: p[0], y: p[1], z: p[2], s });
  if (!join) for (const p of leadOf(pts, 0)) node(p, -1); const lead = out.length; for (let i = 0; i < pts.length; i += i + 2 < pts.length || i === pts.length - 1 ? 2 : 1) node(join && i * t.gap < 90 ? [pts[i][0], pts[i][1], pts[i][2] - 0.02] : pts[i], i * t.gap); for (const p of leadOf(pts, 1)) node(p, 1e9);
  const arr = out.map((p) => [p.x, p.y]); out.forEach((p, i) => { const h = lineHeading(arr, i) * D2R; p.rx = Math.cos(h); p.ry = -Math.sin(h); p.ground = land.base(p.x, p.y); const w = land.water(p.x, p.y); p.wet = w ? w.level : null; p.legs = p.wet !== null || p.z - p.ground > TRESTLE_M; });
  return { nodes: out, free: !join, lead };
}
function buildRail(add, land, lines, r) {
  const { nodes } = railNodes(lines, r, land), gauge = RAIL.gauge / 2 + 0.035, stone = '#7c776f', stone2 = '#6a655e', wood = '#5b4a3a', soil = soilOf(land);
  for (let from = 0; from < nodes.length - 1; from += CHUNK / 2) {
    const N = nodes.slice(from, from + CHUNK / 2 + 1); if (N.length < 2) break; const m = N[N.length >> 1], b = createBuilder(m.x, m.y, m.z), F = { x: 0, y: 0, z: 0, s: 0, c: 1 };   // u is north, v is east here
    const P = (p, o, w) => [p.y + p.ry * o, p.x + p.rx * o, w];
    b.until(4200);
    for (let i = 0; i + 1 < N.length; i++) {
      const p = N[i], q = N[i + 1], top = (n) => n.z + RAIL.bed;
      if (p.legs || q.legs) {                                         // a deck on trestles
        b.face(F, [P(p, -1.9, top(p)), P(q, -1.9, top(q)), P(q, 1.9, top(q)), P(p, 1.9, top(p))], wood, S.boards); for (const s of [-1, 1]) b.face(F, [P(p, s * 1.9, top(p) - 0.75), P(q, s * 1.9, top(q) - 0.75), P(q, s * 1.9, top(q)), P(p, s * 1.9, top(p))], '#4c4038', S.boards);
        b.face(F, [P(p, -1.9, top(p) - 0.75), P(q, -1.9, top(q) - 0.75), P(q, 1.9, top(q) - 0.75), P(p, 1.9, top(p) - 0.75)], '#4c4038', 0);
        const G = frame(p.x, p.y, p.z, Math.atan2(-p.ry, p.rx) / D2R), foot = Math.min(p.ground, land.base(p.x + p.rx * 1.5, p.y + p.ry * 1.5), land.base(p.x - p.rx * 1.5, p.y - p.ry * 1.5)) - p.z - 0.8; if (foot < -0.9) { for (const s of [-1, 1]) b.bar(G, [0, s * 1.35, -0.5], [0, s * (1.35 - foot * 0.1), foot], 0.32, '#54463a', S.boards); if (foot < -2.2) b.bar(G, [0, -1.4, -1], [0, 1.4 - foot * 0.08, foot * 0.8], 0.18, '#54463a', 0); }
      } else {
        const toe = (n, s) => { let o = BED + 0.5; for (let k = 0; k < 3; k++) { const g = land.base(n.x + n.rx * o * s, n.y + n.ry * o * s); o = BED + clamp((top(n) - g) * 1.5, 0.35, 9); } return P(n, s * o, Math.min(top(n) - 0.05, land.base(n.x + n.rx * o * s, n.y + n.ry * o * s) - 0.12)); };
        b.face(F, [P(p, -BED, top(p)), P(q, -BED, top(q)), P(q, BED, top(q)), P(p, BED, top(p))], stone, S.gravel); const foot = soil(p.x, p.y); for (const s of [-1, 1]) b.face(F, [toe(p, s), toe(q, s), P(q, s * BED, top(q)), P(p, s * BED, top(p))], stone2, S.gravel, 0, 1, foot);
      }
    }
    b.until(300);                                                     // further off a rail is a tenth of a pixel, and a line of them breaks up into splinters
    for (let i = 0; i + 1 < N.length; i++) for (const s of [-1, 1]) { const p = N[i], q = N[i + 1], o = s * gauge, w = 0.036, hi = RAIL.top, lo = RAIL.top - 0.16; b.face(F, [P(p, o - w, p.z + hi), P(q, o - w, q.z + hi), P(q, o + w, q.z + hi), P(p, o + w, p.z + hi)], '#b9bcc0', S.steel); for (const k of [-1, 1]) b.face(F, [P(p, o + k * w, p.z + lo), P(q, o + k * w, q.z + lo), P(q, o + k * w, q.z + hi), P(p, o + k * w, p.z + hi)], '#6a4a38', 0); }
    add(b);
  }
}
// where a gully's head meets the railway's level strip: a wall of stone with an arch in it, for the water
function buildCulverts(b, land, lines, solids) {
  for (const q of culverts(lines.routes, land)) {
    const F = frame(q.x, q.y, q.z - 0.2, q.heading), stone = '#8f877a', pale = '#b5ac9b', dark = '#15171a', W = 4.6, H = 5.6, R = 1.9, foot = 2.2, n = 9, on = (i, r) => { const a = Math.PI * i / n; return [Math.cos(a) * r, foot + Math.sin(a) * r]; };
    b.box(F, -9, 0, -W, W, -2.5, H, stone, S.concrete, { dark: 0.75 }); b.box(F, -9, 0.35, -W - 0.3, W + 0.3, H, H + 0.4, pale, S.concrete, { skip: '' }); b.box(F, -0.2, 4.2, -R - 0.4, R + 0.4, -0.8, 0.14, '#7d776c', S.concrete); b.face(F, [[0.04, -R, 0.14], [0.04, R, 0.14], [0.04, R, foot], [0.04, -R, foot]], dark, 0);
    for (let i = 0; i < n; i++) { const c = i % 2 ? pale : '#a59c8b'; b.face(F, [[0.04, 0, foot], [0.04, ...on(i, R)], [0.04, ...on(i + 1, R)]], dark, 0); b.face(F, [[0.12, ...on(i, R)], [0.12, ...on(i, R + 0.5)], [0.12, ...on(i + 1, R + 0.5)], [0.12, ...on(i + 1, R)]], c, S.concrete); }
    for (const s of [-1, 1]) { b.box(F, 0, 0.12, Math.min(s * R, s * (R + 0.5)), Math.max(s * R, s * (R + 0.5)), 0, foot, pale, S.concrete); for (const [a, c, h] of [[0, 1.8, 3.9], [1.8, 3.6, 2.2]]) b.box(F, a, c, Math.min(s * (W - 0.7), s * W), Math.max(s * (W - 0.7), s * W), -2, h, stone, S.concrete, { dark: 0.75 }); }
    solids.push({ x: q.x - F.s * 4.5, y: q.y - F.c * 4.5, z0: q.z - 3, z1: q.z + H + 0.2, hx: 4.5, hy: W, heading: q.heading });
    const own = ownFrame(q); for (const s of [-1, 1]) for (const [u, h] of [[0.9, 3.7], [2.7, 2]]) { const [x, y] = own.to(u, s * (W - 0.35)); solids.push({ x, y, z0: q.z - 3, z1: q.z + h, hx: 0.9, hy: 0.35, heading: q.heading }); }   // its wings
  }
}
// What stands where a line simply ends: buffers across the track, and beside the last metres a platform with steps, a shelter and a lamp
function buildStops(b, land, lines, solids, lamps) {
  for (const q of railStops(lines.routes, land)) {
    const T = lines.tracks.get(q.id).pts, e = q.k ? T[T.length - 1] : T[0], n = lines.tracks.get(q.id).pts.length, i = q.k ? T[n - 3] : T[2], z = e[2], h = Math.atan2(e[0] - i[0], e[1] - i[1]) / D2R, F = frame(e[0], e[1], z, h), own = ownFrame({ x: e[0], y: e[1], heading: h }), snow = land.kind(e[0], e[1]).snow > 0.45, g = (u, v) => land.base(e[0] + F.s * u + F.c * v, e[1] + F.c * u - F.s * v) - z;
    const E = Math.floor((RAIL.lead + 2) / 4) * 4, bed = RAIL.bed, high = z - land.base(...own.to(E, 0)); if (high <= TRESTLE_M) { const out = (r) => Math.max(0.4, (bed - g(E, r)) * 1.5), a = [E + out(-BED), -BED - 0.6], c = [E + out(BED), BED + 0.6]; b.face(F, [[a[0], a[1], g(...a) - 0.15], [c[0], c[1], g(...c) - 0.15], [E, BED, bed], [E, -BED, bed]], '#6a655e', S.gravel, 0, 1, soilOf(land)(e[0], e[1])); for (const s of [-1, 1]) { const o = s * (BED + clamp((bed - g(E, s * 2.4)) * 1.5, 0.35, 9)), m = s < 0 ? a : c; b.face(F, [[E, o, g(E, o) - 0.12], [m[0], m[1], g(...m) - 0.15], [E, s * BED, bed]], '#6a655e', S.gravel, 0, 1, soilOf(land)(e[0], e[1])); } }   // the end of the bank
    for (let k = 0; k < 6; k++) b.box(F, 17.6, 17.9, -1.5 + k * 0.5, -1.0 + k * 0.5, 1.0, 1.52, k % 2 ? '#e6e0d2' : '#b0392b', 0, { skip: '' }); for (const s of [-1, 1]) { b.box(F, 17.9, 18.24, s * 0.75 - 0.17, s * 0.75 + 0.17, bed - 0.3, 1.72, '#54463a', S.boards); b.bar(F, [18.1, s * 0.75, 1.4], [19.7, s * 0.75, bed + 0.02], 0.26, '#54463a', S.boards); b.box(F, 17.52, 17.6, s * 0.75 - 0.2, s * 0.75 + 0.2, 1.06, 1.46, '#2f3236', 0, { skip: '' }); } b.box(F, 17.98, 18.2, -1.35, 1.35, 0.62, 0.86, '#54463a', S.boards, { skip: '' });
    b.box(F, 17.95, 18.2, -0.13, 0.13, 1.52, 1.82, '#c23322', 0, { glow: 0.9, skip: '' }); lamps.push(lampAt(F, [17.8, 0, 1.68], [1, 0.12, 0.05], 0.9, 2.4)); solids.push({ x: e[0] + F.s * 18.6, y: e[1] + F.c * 18.6, z0: z - Math.max(0, high) - 0.6, z1: z + 1.7, hx: 1.05, hy: 1.5, heading: h });
    if (!q.side) continue; const s = q.side, { u0, u1, high: P } = STOP, a = s * STOP.v0, c = s * STOP.v1, v = (p, r) => s > 0 ? [p, r] : [-r, -p], floor = Math.min(g(u0, a), g(u0, c), g(u1, a), g(u1, c)) - 0.6, put = (p0, p1, r0, r1, w0, w1) => { const [m, o] = v(r0, r1), u = (p0 + p1) / 2, t = (m + o) / 2; solids.push({ x: e[0] + F.s * u + F.c * t, y: e[1] + F.c * u - F.s * t, z0: z + w0, z1: z + w1, hx: (p1 - p0) / 2, hy: (o - m) / 2, heading: h }); };
    b.box(F, u0, u1, ...v(STOP.v0 + 0.1, STOP.v1), floor, P - 0.16, '#6a5442', S.boards, { dark: 0.75 }); b.box(F, u0, u1, ...v(STOP.v0, STOP.v1), P - 0.16, P, '#a08a68', S.boards, { skip: '', top: snow ? SNOW : '#a08a68', topKind: snow ? S.snow : S.boards }); b.box(F, u0, u1, ...v(STOP.v0, STOP.v0 + 0.16), P, P + 0.012, '#e2d8bd', 0); put(u0, u1, STOP.v0, STOP.v1, floor, P);
    const near = g(u0 - 1, (a + c) / 2), steps = Math.min(8, Math.max(1, Math.ceil((P - near) / 0.27) - 1)); for (let k = 1; k <= steps; k++) { const w = P - k * (P - near) / (steps + 1), d = Math.min(0.4, 1.5 / steps); b.box(F, u0 - k * d, u0 - (k - 1) * d, ...v(2.5, 4.4), floor, w, '#8a7455', S.boards); put(u0 - k * d, u0 - (k - 1) * d, 2.5, 4.4, floor, w); }
    // the shelter: three walls and a roof that leans to the back, a bench, a lamp under it
    const A = 11.6, B = 16.0, back = STOP.v1 - 0.1, front = 3.1, wall = '#74463a', roof = snow ? '#dfe5ea' : '#4b5155'; b.box(F, A, B, ...v(back - 0.08, back), P, P + 2.2, wall, S.boards, { skip: '' }); for (const u of [A, B - 0.08]) b.box(F, u, u + 0.08, ...v(front + 0.35, back), P, P + 2.3, wall, S.boards, { skip: '' }); for (const u of [A, B - 0.12]) b.box(F, u, u + 0.12, ...v(front, front + 0.12), P, P + 2.45, '#e2d8bd', 0);
    const o = 0.35, R = [[A - o, s * (front - o), P + 2.52], [B + o, s * (front - o), P + 2.52], [B + o, s * (back + o), P + 2.18], [A - o, s * (back + o), P + 2.18]]; b.face(F, s > 0 ? R : R.slice().reverse(), roof, snow ? S.snow : S.ribs); b.face(F, R.map(([u, r, w]) => [u, r, w - 0.12]), wall, S.boards); for (let k = 0; k < 4; k++) { const m = R[k], n2 = R[(k + 1) % 4]; b.face(F, [[m[0], m[1], m[2] - 0.12], [n2[0], n2[1], n2[2] - 0.12], n2, m], '#e2d8bd', 0); }
    b.box(F, A + 0.4, B - 0.4, ...v(back - 0.55, back - 0.1), P + 0.4, P + 0.47, '#a08a68', S.boards, { skip: '' }); for (const u of [A + 0.6, B - 0.7]) b.box(F, u, u + 0.1, ...v(back - 0.5, back - 0.15), P, P + 0.4, '#5b4a3a', 0); b.box(F, (A + B) / 2 - 0.14, (A + B) / 2 + 0.14, ...v(front + 0.5, front + 0.78), P + 2.14, P + 2.32, '#f0dba8', 0, { glow: 0.95, skip: '' });
    lamps.push({ ...lampAt(F, [(A + B) / 2, s * (front + 0.2), P + 2.1], WARM, 1.8), floor: z + P }); put(A, B, back - 0.08, back, P, P + 2.2); for (const u of [A, B - 0.08]) put(u, u + 0.08, front + 0.35, back, P, P + 2.3);
  }
}
// The colour of the bare ground at a place, for the foot of what is heaped on it
const soils = new WeakMap();
function soilOf(land) {
  let f = soils.get(land); if (!f) { const kept = new Map(), hex = (v) => `#${v.map((q) => Math.round(clamp(q, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`, rgb = (c) => (c[0] > 1 || c[1] > 1 || c[2] > 1 ? c.map((q) => q / 255) : c); soils.set(land, f = (x, y) => { const k = `${Math.round(x / 24)},${Math.round(y / 24)}`; let c = kept.get(k); if (!c) { const o = land.kind(x, y), B = BIOMES[o.id], a = rgb(B.a), z = rgb(B.b), w = o.snow > 0.5 ? 0.72 : 0; kept.set(k, c = hex([0, 1, 2].map((i) => (a[i] + z[i]) / 2 * 0.86 * (1 - w) + 0.8 * w))); } return c; }); } return f;
}
// Every sleeper of every line: x, y, z, sine and cosine of the heading, rise a metre. Drawn only near the player.
function sleepersOf(lines, land) {
  const out = [];
  for (const [id, t] of lines.tracks) {
    const join = lines.joins.get(id), on = join ? lines.tracks.get(join.parent).pts.slice(Math.max(0, Math.floor(join.i) - 4), Math.floor(join.i) + 40) : null, P = join ? t.pts : [...leadOf(t.pts, 0), ...t.pts], all = [...P, ...leadOf(t.pts, 1)]; let left = 0.3, run = 0;
    for (let i = 0; i + 1 < all.length; i++) { const a = all[i], b = all[i + 1], l = dist(a[0], a[1], b[0], b[1]); if (l < 0.01) continue; let d = left; for (; d < l; d += SLEEPER_M) { const u = d / l, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u; if (on && run + d < 130 && nearestOnLine(on, x, y).d < 2.1) continue; out.push(x, y, a[2] + (b[2] - a[2]) * u, (b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l); } left = d - l; run += l; }
  }
  return new Float32Array(out);
}

// ---- ropeways ----
function buildRope(b, land, rope, lamps, wires, solids) {
  const steel = '#6f7a80', dark = '#3b4348', P = rope.pts, n = P.length;
  b.until(6500);
  for (const t of rope.towers) {                                      // a pylon: four legs on their own feet, braced, with an arm across. Its bones are lines too, which never get thinner than a pixel or two
    const F = frame(t.x, t.y, t.ground, t.heading), H = t.z - t.ground, neck = H - 0.95, foot = 1.0 + H * 0.05, at = (i, j, w) => { const k = 0.36 + (foot - 0.36) * (1 - w / neck) ** 1.15; return [i * k, j * k, w]; }, abs = ([u, v, w]) => [F.x + u * F.s + v * F.c, F.y + u * F.c - v * F.s, F.z + w], R = [[1, 1], [1, -1], [-1, -1], [-1, 1]], panels = Math.max(3, Math.round(neck / 4.5)), arm = ROPE.gap + 0.7;
    for (const [i, j] of R) { const f = at(i, j, 0); b.box(F, f[0] - 0.45, f[0] + 0.45, f[1] - 0.45, f[1] + 0.45, -2.5, 0.3, '#8f8c86', S.concrete, { dark: 0.8 }); }
    for (let k = 0; k < panels; k++) { const a = neck * (k / panels) ** 0.9, c = neck * ((k + 1) / panels) ** 0.9; R.forEach(([i, j], n) => { const [i2, j2] = R[(n + 1) % 4]; b.bar(F, at(i, j, a), at(i, j, c), 0.2, steel); b.bar(F, at(i, j, c), at(i2, j2, c), 0.1, steel); b.bar(F, ...(k + n) % 2 ? [at(i, j, a), at(i2, j2, c)] : [at(i2, j2, a), at(i, j, c)], 0.1, steel); for (const s of i > 0 ? [j] : []) wires.push([abs(at(0, s, a)), abs(at(0, s, c)), 0.05, PYLON]); }); }
    b.box(F, -0.28, 0.28, -arm, arm, H - 0.95, H - 0.5, steel, 0, { skip: '' }); wires.push([abs([0, -arm, H - 0.72]), abs([0, arm, H - 0.72]), 0.1, PYLON]);
    for (const s of [-1, 1]) { b.box(F, -1.9, 1.9, s * ROPE.gap - 0.09, s * ROPE.gap + 0.09, H - 0.42, H - 0.24, dark, 0, { skip: '' }); for (let k = -1.6; k <= 1.61; k += 0.8) b.box(F, k - 0.2, k + 0.2, s * ROPE.gap - 0.06, s * ROPE.gap + 0.06, H - 0.36, H - 0.04, '#1f2224', 0, { skip: '' }); b.box(F, -0.1, 0.1, s * (ROPE.gap + 0.55) - 0.05, s * (ROPE.gap + 0.55) + 0.05, H - 0.5, H + 0.75, steel, 0, { skip: '' }); }
    b.box(F, -0.07, 0.07, -arm, arm, H + 0.68, H + 0.8, steel, 0, { skip: '' }); lamps.push(lampAt(F, [0, 0, H + 1], [1, 0.12, 0.05], 1.1, 2.4, 0.7)); solids.push({ x: t.x, y: t.y, z0: t.ground - 1, z1: t.ground + H, hx: 0.8, hy: 0.8, heading: t.heading });
  }
  for (const e of [0, 1]) {                                           // a station: a deck on a machine room, a wheel, a roof on four posts, stairs
    const i = e ? n - 1 : 0, p = P[i], h = (lineHeading(P, i) + (e ? 180 : 0)) % 360, g = p[2] - ROPE.station, F = frame(p[0], p[1], g, h), D = ROPE.station - ROPE.drop - 0.12, snow = land.kind(p[0], p[1]).snow > 0.45, roof = snow ? '#e2e7eb' : dark, wall = '#8a5a3c';
    b.box(F, -6.5, 4, -4.6, 4.6, D - 0.35, D, '#8f8c86', S.concrete, { skip: '' }); b.box(F, -5.5, 0.5, -3, 3, -1.5, D - 0.35, wall, S.boards, { dark: 0.82 }); b.box(F, 0.5, 0.6, -1.2, -0.2, 0.05, 2.1, '#d8d2c4', 0); b.box(F, 0.5, 0.58, 0.9, 2.2, 1.2, 2.2, '#e0a552', S.glass, { glow: 0.5 });
    for (const u of [-6.2, 3.7]) for (const v of [-4.3, 4.3]) b.box(F, u - 0.17, u + 0.17, v - 0.17, v + 0.17, -1.5, 11.2, steel, 0); b.box(F, -7.2, 6, -5.2, 5.2, 11.2, 11.5, steel, 0, { skip: '', top: roof, topKind: snow ? S.snow : S.ribs }); b.box(F, -6.4, -6.2, -4.3, 4.3, D, 11.2, wall, S.boards, { skip: '' });
    b.tube(F, 0.4, 0, ROPE.station - 0.12, ROPE.station + 0.12, ROPE.gap, ROPE.gap, '#b0452e', 0, 20); b.tube(F, 0.4, 0, ROPE.station, 11.2, 0.3, 0.3, dark, 0, 8, false); for (const v of [-4.5, 4.5]) { b.box(F, -6.4, 4, v - 0.04, v + 0.04, D + 1.0, D + 1.08, steel, 0, { skip: '' }); for (let u = -6; u <= 4; u += 2) b.box(F, u - 0.03, u + 0.03, v - 0.03, v + 0.03, D, D + 1.05, steel, 0); }
    const steps = 16; for (let k = 0; k < steps; k++) b.box(F, -6.4 + k * 0.42, -5.9 + k * 0.42, 4.7, 6, D * (1 - (k + 1) / steps) - 0.12, D * (1 - (k + 1) / steps) + 0.02, '#7d8286', 0, { skip: '' }); b.bar(F, [-6.4, 6, D + 0.95], [0.3, 6, 0.95], 0.06, steel);
    lamps.push(lampAt(F, [3.6, -4.2, 7.5], [1, 0.74, 0.42], 1.1), lampAt(F, [3.6, 4.2, 7.5], [1, 0.74, 0.42], 1.1), lampAt(F, [0.9, -0.7, 2.5], [1, 0.74, 0.42], 0.7)); solids.push({ x: p[0] + F.s * -2.5, y: p[1] + F.c * -2.5, z0: g - 1, z1: g + D, hx: 3, hy: 3, heading: h });
  }
  for (const s of [-1, 1]) { let last = null; for (let i = 0; i < n; i++) { const a = lineHeading(P, i) * D2R, q = [P[i][0] + Math.cos(a) * ROPE.gap * s, P[i][1] - Math.sin(a) * ROPE.gap * s, P[i][2]]; if (last) wires.push([last, q, 0.026, CABLE]); last = q; } }
}

// ---- signs ----
// All names on one picture: 3 columns of boards. A wide one (over a gate) takes two of them. The shader goes to the eye's space first: the two matrices multiplied with
// each other round so coarsely 3 km from the middle of the map that the panel, 15 mm behind, came out in front and the board was blank
function buildSigns(boards, light) {
  if (!boards.length) return null; const cw = 512, ch = 176, cols = 3, wides = boards.filter((s) => s.wide), rest = boards.filter((s) => !s.wide), beside = rest.splice(0, wides.length), rows = wides.length + Math.ceil(rest.length / cols), cells = [...wides.map((s, i) => [s, 0, i, 2]), ...beside.map((s, i) => [s, 2, i, 1]), ...rest.map((s, i) => [s, i % cols, wides.length + Math.floor(i / cols), 1])], cv = document.createElement('canvas'); cv.width = cw * cols; cv.height = ch * rows; const g = cv.getContext('2d'), pos = [], uv = [], nor = [], idx = []; g.textBaseline = 'middle'; g.textAlign = 'center';
  cells.forEach(([s, col, row, n]) => {
    const x = col * cw, y = row * ch, w = n * cw, fit = (t, size, weight, most, cy) => { let k = size; do g.font = `${weight} ${k}px system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`; while (g.measureText(t).width > most && --k > 12); g.fillText(t, x + w / 2, cy); };
    g.fillStyle = s.back; g.fillRect(x, y, w, ch); g.strokeStyle = '#f2efe6'; g.lineWidth = 5; g.strokeRect(x + 9, y + 9, w - 18, ch - 18); g.fillStyle = '#f7f4ea'; if (n > 1) { fit(s.title, 104, 700, w - 70, y + 72); fit(s.text[0], 34, 500, w - 70, y + 142); } else fit(s.title, 62, 700, cw - 56, y + (s.text.length ? s.text.length > 1 ? 50 : 68 : ch / 2)); if (n === 1) s.text.slice(0, 2).forEach((t, k) => fit(t, 34, 500, cw - 56, y + (s.text.length > 1 ? 102 + k * 40 : 122)));
    const a = s.heading * D2R, rx = Math.cos(a), ry = -Math.sin(a), fx = Math.sin(a), fy = Math.cos(a), W = s.width / 2, H = s.width * ch / w;
    for (const k of [1, -1]) { const o = pos.length / 3, d = 0.075 * k; for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(s.x + rx * W * u * -k + fx * d, s.z + s.up + v * H, -(s.y + ry * W * u * -k + fy * d)); uv.push((x + (u + 1) / 2 * w) / cv.width, 1 - (y + (1 - v) * ch) / cv.height); nor.push(fx * k, 0, -fy * k); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  });
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 8; tex.colorSpace = THREE.NoColorSpace; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...light.U, uText: { value: tex } }, vertexShader: 'varying vec3 vWp, vN; varying vec2 vUv; void main() { vWp = position; vN = normal; vUv = uv; vec4 v = viewMatrix * vec4(position, 1.0); v.xyz *= 1.0 - 0.003 * smoothstep(30.0, 600.0, -v.z); gl_Position = projectionMatrix * v; }', fragmentShader: `varying vec3 vWp, vN; varying vec2 vUv; uniform sampler2D uText; ${LIGHT_GLSL} void main() { vec3 a = aaLinear(texture2D(uText, vUv).rgb); gl_FragColor = aaOut(aaHaze(aaLit(a, normalize(vN), vWp, 1.0) + a * uNight * 0.16 / uExposure, vWp)); }` });
  const m = new THREE.Mesh(geo, mat); m.userData = { parts: [{ far: 1500, end: idx.length }], texture: tex }; return m;
}

// ---- the part ----
export function create(ctx) {
  const { layout, world, land, light, profiles } = ctx, group = new THREE.Group(), solids = [], lamps = [], wires = [], pools = [], boards = [], casters = [], patches = [], meshes = [], view = { value: 900 }, material = solidMaterial(light), lines = linesOf(layout, world, profiles, land), rides = createRides(layout, world, profiles, land), built = builtGround(land); { const s = layout.sites?.find((q) => q.id === 'runway'); if (s) { const f = siteFrame(s); material.uniforms.uStrip.value.set(f.ux, f.uy); } }
  const add = (b) => { if (b.empty) return null; const m = b.mesh(material); meshes.push(m); group.add(m); return m; };
  const strip = (line, colour, snow) => {                             // a worn track along a line of points
    const run = [0]; line.forEach((q, i) => { if (i) run.push(run[i - 1] + dist(...q, ...line[i - 1])); }); const all = run[run.length - 1]; for (let i = 0; i + 1 < line.length; i++) { const side = (k) => { const a = line[Math.max(0, k - 1)], c = line[Math.min(line.length - 1, k + 1)], l = dist(...a, ...c) || 1; return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; }, A = side(i), B = side(i + 1); patches.push({ at: (u, v) => { const k = clamp((u - run[i]) / (run[i + 1] - run[i]), 0, 1); return [0, 1].map((j) => line[i][j] + A[j] * v + (line[i + 1][j] + B[j] * v - line[i][j] - A[j] * v) * k); }, u0: run[i], u1: run[i + 1], v0: -2.6, v1: 2.6, step: 99, wide: 1.3, kind: 1, colour, snow, ends: all }); } return { run, all };
  };
  const spots = {}, sites = (layout.sites ?? []).filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y) && s.flat_m?.length === 2);
  for (const s of sites) {
    const b = createBuilder(s.x, s.y, land.base(s.x, s.y)), large = Math.min(...s.flat_m) >= LARGE_M && s.id !== 'station', gate = gatePlace(s, land, lines.routes), entry = entryOf(s, land, lines.routes, gate); b.until(large ? 9000 : 3500); if (gate && !large) { const p = spots[s.id] = cabinPlace(s, gate); buildCabin(b, land, s, p, solids, lamps, casters, wires); }
    if (s.id === 'station') spots.hut = buildHut(b, land, s, solids, lamps, wires, casters, pools, layout.start ?? s); if (large) spots[s.id] = buildHall(b, land, s, hallPlace(s, lines.routes, land), solids, lamps, casters); const stalks = s.id === 'runway' ? buildRunway(b, land, s, lamps, solids) : null;
    if (large) {
      const p = hallPlace(s, lines.routes, land), own = ownFrame(p), track = driveOf(s, p, lines.routes, land), colour = TRODDEN[s.region] ?? '#8a8172', snow = land.kind(s.x, s.y).snow > 0.45 ? 1 : 0, paths = [...(layout.trails ?? []).map((t) => t.points), ...(track ? [track] : [])].filter((l) => l?.length > 1);
      b.until(1500); buildYard(b, land, s, p, yardThings(p, lines.routes, land), paths, solids, casters, wires); patches.push({ at: own.to, u0: -62, u1: 56, v0: -34, v1: 42, step: 10, kind: 0, colour, snow, seed: p.x * 0.01 });
      if (track && gate && s.id !== 'runway') { strip(track, colour, snow); drivePosts(b, land, track, s, snow, paths, built); }
      else if (track) { const { run, all } = strip(track, colour, snow);
        // posts beside it, so the way shows from afar; taller where snow lies
        let next = 14; for (let i = 1; i < track.length - 1; i++) { if (run[i] < next || all - run[i] < 8) continue; next += 17; const h = lineHeading(track, i), k = Math.round(run[i] / 17) % 2 ? 1 : -1, x = track[i][0] + Math.cos(h * D2R) * 2.5 * k, y = track[i][1] - Math.sin(h * D2R) * 2.5 * k; if (paths.some((l) => l !== track && nearestOnLine(l, x, y).d < 2.2) || built(x, y) < 0.6) continue; const F = frame(x, y, land.height(x, y), h), t = (snow ? 2.1 : 1.15) + 0.12 * hash(i, 3, Math.round(p.x)); b.box(F, -0.05, 0.05, -0.05, 0.05, -0.5, t - 0.28, '#7a6a55', S.boards); b.box(F, -0.055, 0.055, -0.055, 0.055, t - 0.28, t, PAINT[eraOf(s)][2], 0); }
      }
    }
    if (gate) { if (!large) b.until(1500); buildGate(b, land, s, gate, solids, lamps, pools, boards); if (entry) { const snow = land.kind(s.x, s.y).snow > 0.45 ? 1 : 0; strip(entry, TRODDEN[s.region] ?? '#8a8172', snow); drivePosts(b, land, entry, s, snow, (layout.trails ?? []).map((t) => t.points).filter((l) => l?.length > 1), built); } }
    /* boards at the corners, except beside the gate, which has the name already */
    const c = siteCorners(s), tops = [...new Set([[lines.routes.filter((r) => r.kind !== 'air').map((r) => r.line[r.line.length - 1]).sort((p, q) => dist(...p, s.x, s.y) - dist(...q, s.x, s.y))[0]], [[layout.start?.x ?? 0, layout.start?.y ?? 0]]].map(([p]) => p && dist(...p, s.x, s.y) < 2600 ? c.map((q, i) => [dist(...q, ...p), i]).sort((a, z) => a[0] - z[0])[0][1] : null).filter((i) => i !== null))]; if (!tops.length) tops.push(0);
    for (const i of tops) if (!gate || dist(...c[i], gate.x, gate.y) > 60) { const h = Math.atan2(c[i][0] - s.x, c[i][1] - s.y) / D2R, x = c[i][0] + Math.sin(h * D2R) * 1.2, y = c[i][1] + Math.cos(h * D2R) * 1.2, z = land.height(x, y); boards.push({ x, y, z, up: 1.8, width: 3, heading: h, title: s.name || s.id, text: [`Era ${eraOf(s)}, ${ERA_NAMES[eraOf(s)].toLowerCase()}`, `${s.flat_m[0].toLocaleString('en')} × ${s.flat_m[1]} m`], back: '#33423f' }); const F = frame(x, y, z, h); for (const v of [-1.2, 1.2]) b.box(F, -0.05, 0.05, v - 0.05, v + 0.05, -0.5, 2.85, '#5a5d60', 0); }
    if (stalks) { b.until(700); stalks(); } b.until(260); buildOutline(b, land, s, lines.tracks, built, wires); add(b);
  }
  for (const r of lines.routes) if (r.kind === 'rail') buildRail(add, land, lines, r);
  { const b = createBuilder(0, 0, 0); b.until(1800); buildStops(b, land, lines, solids, lamps); buildCulverts(b, land, lines, solids); add(b); }
  for (const [, rope] of lines.ropes) { const p = rope.pts[rope.pts.length >> 1], b = createBuilder(p[0], p[1], p[2]); buildRope(b, land, rope, lamps, wires, solids); add(b); }
  // where a ride starts, feet have worn the ground: round a ropeway's station, and where you wait for a train
  { const spot = (x, y, r) => { const g = (layout.regions ?? []).find((q) => q.polygon && inPolygon(q.polygon, x, y)), k = land.kind(x, y); if (land.water(x, y) || k.ice) return; patches.push({ at: (u, v) => [x + u, y + v], u0: -r * 1.25, u1: r * 1.25, v0: -r * 1.25, v1: r * 1.25, step: 1.5, kind: 2, colour: TRODDEN[g?.id] ?? '#8a8172', snow: k.snow > 0.45 ? 1 : 0, seed: r }); };
    const seen = []; for (const r of rides) for (const e of r.ends) if (e.board && r.kind !== 'air' && !seen.some((q) => dist(q.x, q.y, e.x, e.y) < 30)) { seen.push(e); if (r.kind === 'ropeway') spot(e.x, e.y, 11); else spot(e.stand.x, e.stand.y, 5.5); } }
  // a board and a lamp wherever a ride starts
  { const b = createBuilder(0, 0, 0), stops = []; b.until(1500);
    for (const r of rides) for (const k of [0, 1]) { const e = r.ends[k]; if (!e.board) continue; let s = stops.find((q) => dist(q.e.x, q.e.y, e.x, e.y) < 30); if (!s) stops.push(s = { e, r, k, to: [] }); s.to.push({ name: r.ends[1 - k].name, t: r.time_s, rail: r.kind === 'rail' }); }
    for (const { e, r, k, to } of stops) {
      const p = r.at(k ? r.length_m : 0, false), a = p.heading * D2R, side = (e.stand.x - e.x) * Math.cos(a) - (e.stand.y - e.y) * Math.sin(a) >= 0 ? 1 : -1, o = r.kind === 'rail' ? 5.4 : r.kind === 'air' ? 14 : 8.6, u = r.kind === 'rail' ? 9 : 4, x = e.x + Math.cos(a) * o * side + Math.sin(a) * u, y = e.y - Math.sin(a) * o * side + Math.cos(a) * u, z = land.height(x, y); if (land.ground(x, y) > 1) continue;
      const h = p.heading + 90 * side + 180; to.sort((q, w) => q.t - w.t); boards.push({ x, y, z, up: 1.7, width: 2.4, heading: h, title: e.name, text: to.slice(0, 2).map((q) => `${q.name}, ${timeText(q.t)}`), back: r.kind === 'rail' ? '#6b3328' : r.kind === 'air' ? '#2f4a63' : '#7a5a1e' });
      const F = frame(x, y, z, h); for (const v of [-0.95, 0.95]) b.box(F, -0.05, 0.05, v - 0.05, v + 0.05, -0.5, 2.6, '#4a4d50', 0); b.box(F, -0.05, 0.05, 1.5, 1.6, -0.5, 3.9, '#4a4d50', 0); b.box(F, -0.14, 0.14, 1.35, 1.75, 3.9, 4.15, '#e8d9b0', 0, { glow: 0.95, skip: '' }); lamps.push(lampAt(F, [0, 1.55, 4.0], [1, 0.74, 0.42], 1.9));
    }
    add(b); }
  const signs = buildSigns(boards, light); if (signs) { group.add(signs); meshes.push(signs); }
  if (wires.length) group.add(wireMesh(wires, light, view)); if (patches.length) group.add(yardMesh(patches, land, light));
  // every steady lamp lights the floor under it, and the wall it hangs on
  for (const l of lamps) if (!l.blink) { const floor = l.floor ?? land.height(l.x, l.y), h = clamp(l.z - floor, 0.3, 9), r = h < 1 ? 3.4 : 1.6 + 1.5 * h; pools.push({ x: l.x, y: l.y, z: floor + 0.06, a: [r, 0], b: [0, r], colour: l.colour, strength: h < 1 ? 0.4 : 1, flat: l.floor !== undefined }); for (const [w, across] of [[l.wall, true], [l.side, false]]) if (w) { const [u, v, up, F] = w; pools.push({ x: F.x + u * F.s + v * F.c, y: F.y + u * F.c - v * F.s, z: F.z + up, a: across ? [F.c * 3, -F.s * 3, 0] : [F.s * 3, F.c * 3, 0], b: [0, 0, 2.6], colour: l.colour, strength: 0.9, flat: true }); } }
  const glow = pools.length ? poolMeshes(pools, land, light) : []; for (const m of glow) group.add(m);
  if (spots.hut?.paths.length) { const gate = lines.routes.filter((r) => r.kind !== 'air' && r.kind !== 'rail').flatMap((r) => [r.line[0], r.line[r.line.length - 1]]).map((p) => [dist(...p, spots.hut.x, spots.hut.y), p]).sort((p, q) => p[0] - q[0])[0], [first, ...rest] = spots.hut.paths; if (gate && gate[0] < 60) first.push(gate[1]); group.add(printsMesh([first, ...rest].map((p, i) => [p, i]), land, light)); }
  if (lamps.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.x, l.z, -l.y]), 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(lamps.flatMap((l) => l.colour), 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.size, l.least * Math.min(2, globalThis.devicePixelRatio || 1), l.blink]), 3)); const m = new THREE.Points(g, lampMaterial(light, view)); m.frustumCulled = false; group.add(m);
  }
  const shadows = createShadows(casters, light); group.add(shadows.mesh);
  // sleepers: one box, many places
  const all = sleepersOf(lines, land), MOST = 2400, sb = createBuilder(); sb.box(frame(0, 0, 0, 0), -0.12, 0.12, -1.27, 1.27, -0.16, 0, '#5a4b3f', S.boards); const sleepers = new THREE.InstancedMesh(sb.geometry(), material, MOST); sleepers.frustumCulled = false; sleepers.count = 0; group.add(sleepers); let sx = 1e9, sy = 1e9, lodAt = -1, given = false;
  function lay(x, y) {
    const M = sleepers.instanceMatrix.array, far2 = SLEEPERS_FAR_M * SLEEPERS_FAR_M; let k = 0;
    for (let i = 0; i < all.length && k < MOST; i += 6) { const dx = all[i] - x, dy = all[i + 1] - y; if (dx * dx + dy * dy > far2) continue; const s = all[i + 3], c = all[i + 4], t = all[i + 5], o = k++ * 16; M[o] = c; M[o + 1] = 0; M[o + 2] = s; M[o + 3] = 0; M[o + 4] = -s * t; M[o + 5] = 1; M[o + 6] = c * t; M[o + 7] = 0; M[o + 8] = -s; M[o + 9] = -t; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = all[i]; M[o + 13] = all[i + 2] + RAIL.top - 0.15; M[o + 14] = -all[i + 1]; M[o + 15] = 1; }
    sleepers.count = k; sleepers.instanceMatrix.needsUpdate = true; sleepers.instanceMatrix.clearUpdateRanges?.(); sleepers.instanceMatrix.addUpdateRange?.(0, k * 16); sx = x; sy = y;
  }
  const C = new THREE.Vector3();
  function thin(state) {                                              // leave out what is too small to see from here
    shadows.throwAll(); C.set(state.x, state.z + state.eye, -state.y); for (const m of meshes) { const s = m.geometry.boundingSphere, d = Math.max(0, Math.hypot(s.center.x + m.position.x - C.x, s.center.y + m.position.y - C.y, s.center.z + m.position.z - C.z) - s.radius); let end = 0; for (const p of m.userData.parts) if (d < p.far) end = p.end; m.visible = end > 0; if (end) m.geometry.setDrawRange(0, end); }
  }
  return {
    object: group, solids, spots, boards, lines, sleepers, meshes,
    update(state) {
      if (!given && ctx.body?.solids) { given = true; ctx.body.solids.push(...solids); }
      for (const m of glow) m.visible = light.U.uDay.value < 0.995;   // every frame: the hour can jump while you stand still
      if ((state.x - sx) ** 2 + (state.y - sy) ** 2 > 225) lay(state.x, state.y); view.value = ctx.renderer?.domElement?.height || 900;
      if (state.t - lodAt > 0.3 || state.t < lodAt || (C.x - state.x) ** 2 + (C.z + state.y) ** 2 > 2500) { lodAt = state.t; thin(state); }
    },
    settled: () => true,
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.userData.texture?.dispose(); if (o.material && o.material !== material) o.material.dispose(); }); sleepers.dispose(); material.dispose(); },
  };
}
