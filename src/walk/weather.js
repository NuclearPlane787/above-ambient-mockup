// Weather to look at: 'clear', 'blizzard', 'heat' or 'coldnight', switched by hand (state.weather) and changing over a few seconds.
// It bends what sky.js has set for the hour, blows the wind (uWind), and draws snow near the player and glitter in still, cold air.
import * as THREE from '../../vendor/three.module.js';
import { windAt } from '../climate.js';
import { hash } from '../gen/noise.js';
import { LIGHT_GLSL } from './light.js';
import { smooth, sunAt } from './sun.js';
import { noiseTexture } from './sky.js';

export const WEATHERS = ['clear', 'blizzard', 'heat', 'coldnight'], CHANGE_S = 6, OFFSET_C = { clear: 0, blizzard: -9, heat: 14, coldnight: -14 };
export const SIGHT_M = [60, 150];                                    // how far you see in a blizzard: in a gust, and between gusts
const raw = new WeakMap();                                           // each state's shares of the weathers, moving in straight lines
const shares = (state) => raw.get(state) ?? raw.set(state, Object.fromEntries(WEATHERS.map((k) => [k, k === (state.weather ?? 'clear') ? 1 : 0]))).get(state);
export function change(state, dt) { const r = shares(state); for (const k of WEATHERS) { const to = k === state.weather ? 1 : 0; r[k] = to > r[k] ? Math.min(to, r[k] + dt / CHANGE_S) : Math.max(to, r[k] - dt / CHANGE_S); } return r; }
export const share = (state, k) => smooth(0, 1, shares(state)[k] ?? 0);
// Degrees to add to the temperature shown
export const tempOffset = (state) => WEATHERS.reduce((t, k) => t + OFFSET_C[k] * share(state, k), 0);
// Snow a blizzard has laid on open ground, 0..1 (ground.js paints it): white in about a minute, the more the colder; it goes again in two minutes where it's warm, in half a minute in a heat wave, slowly in the cold
const lies = (t) => 0.3 + 0.7 * smooth(6, -2, t);
export function settle(fresh, state, dt) { const t = (state.temp ?? 0) + tempOffset(state), most = share(state, 'blizzard') * lies(t); return fresh < most ? (state.weather === 'blizzard' ? Math.min(most, fresh + dt / 60) : fresh) : Math.max(most, fresh - dt / (t > 0 ? 120 / (1 + t / 12) : 900)); }
// What lies already when you come to a place from somewhere else: there the weather has been as it is for hours (it doesn't change over either), and the snow of the place you left stays there
export const laid = (state) => state.weather === 'blizzard' ? lies((state.temp ?? 0) + OFFSET_C.blizzard) : 0;
// 0..1, a gust that comes and goes over some seconds, never quite the same
export const gustAt = (t) => { const v = 0.5 + 0.28 * Math.sin(t * 0.61) + 0.2 * Math.sin(t * 1.37 + 1.3) + 0.14 * Math.sin(t * 2.9 + 0.4); return v < 0 ? 0 : v > 1 ? 1 : v; };

const BOX = [30, 15, 30], FLAKES = 7000, DUST = 1500, GRID = 49, CELL = 2.5;
const FLAKE_V = `attribute vec4 seed; uniform vec3 uMove, uVel; uniform float uAmount, uPix, uTime; varying vec2 vUv; varying float vA;
void main() {
  const vec3 B = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')}); float ph = seed.w * 40.0;
  vec3 r = mod(seed.xyz * B + uMove + vec3(sin(uTime * 1.9 + ph), 1.3 * sin(uTime * 2.3 + ph * 1.7), cos(uTime * 1.6 + ph)) * 0.22 - cameraPosition, B) - 0.5 * B;
  vec3 v = uVel + vec3(sin(ph), cos(ph * 1.3), sin(ph * 2.1)) * 1.6; float speed = length(v), far = length(r); v /= max(speed, 0.01);
  float len = clamp(speed * 0.008, 0.02, 0.26) * (0.4 + 1.2 * seed.w), wide = max(0.009 + 0.024 * seed.w * seed.w, uPix * far * 1.7); vec3 side = normalize(cross(v, r) + 1e-5);
  vec3 p = r + v * (position.x - 0.5) * (len + wide) + side * position.y * wide;
  vA = uAmount * smoothstep(0.7, 2.2, far) * (1.0 - smoothstep(11.0, 14.8, far)) * (0.5 + 0.5 * seed.w); vUv = vec2(position.x, position.y + 0.5);
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(cameraPosition + p, 1.0);
}`;
const FLAKE_F = `varying vec2 vUv; varying float vA; ${LIGHT_GLSL}
void main() { float a = 1.0 - smoothstep(0.25, 1.0, length(vUv * 2.0 - 1.0)); gl_FragColor = vec4(aaOut(uHorizon * 1.9 + 0.008).rgb, a * vA); }`;
// Snow streaming low over the ground: two sheets that follow the land, seen almost edge on, with thin threads running down the wind, in gusts. Far off the threads run into one veil
const DRIFT_V = `attribute float ground; uniform vec2 uCorner; varying vec3 vWp; varying float vLayer;
void main() { vLayer = float(gl_InstanceID); vec3 p = vec3(position.x + uCorner.x, 0.0, position.z + uCorner.y); float far = distance(p.xz, cameraPosition.xz); p.y = ground + 0.07 + vLayer * (0.16 + 0.004 * far) + 0.006 * far; vWp = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
const DRIFT_F = `varying vec3 vWp; varying float vLayer; uniform float uAmount; uniform vec2 uRun, uAt; uniform sampler2D uNoise; ${LIGHT_GLSL} // uAt: how far the player has come along and across the wind
void main() {
  vec2 off = vWp.xz - cameraPosition.xz; float far = distance(vWp, cameraPosition), a = dot(off, uWind.xy) + uAt.x, b = dot(off, vec2(-uWind.y, uWind.x)) + uAt.y, k = vLayer;
  float gust = texture2D(uNoise, vec2(a * 0.0125 - uRun.x * (1.0 + 0.25 * k), b * 0.024 + 0.31 * k)).r, bend = texture2D(uNoise, vec2(a * 0.011 - uRun.x, b * 0.02 + 0.5)).g - 0.5;
  float wave = texture2D(uNoise, vec2(a * 0.06 - uRun.y * 2.0, b * 0.09 + 0.23 + 0.4 * k)).r - 0.5, run = uRun.y * (1.0 + 0.2 * k);   // threads a few metres long that bend, begin and end: long ones run to one point on the horizon like combed hair
  float thread = texture2D(uNoise, vec2(a * 0.12 - run * 4.0, b * 0.62 + bend * 1.6 + wave * 1.1 + k * 0.37)).g, tatter = texture2D(uNoise, vec2(a * 0.09 - run * 3.0, b * 0.21 + wave * 0.7 + 0.61 * k)).r;
  float s = smoothstep(0.42, 0.78, gust + 0.12 * uWind.w) * (0.16 + 0.84 * smoothstep(0.42, 0.86, thread) * smoothstep(0.36, 0.62, tatter)) * uAmount * smoothstep(1.0, 5.0, far) * (1.0 - smoothstep(38.0, 58.0, far)) * (0.46 - 0.14 * k);
  if (s < 0.004) discard; gl_FragColor = vec4(aaOut(aaHaze(uHorizon * vec3(1.16, 1.24, 1.36) + 0.003, vWp)).rgb, s);
}`;
// Veils of snow that blow by, thicker and thinner, drawn out along the wind and a little aslant: one curtain VEIL_M away, over the whole view, so
// what stands behind it goes pale and comes back, and what stands before it stays clear. It ends at the height of the eye, or it would draw a line on the ground
const VEIL_M = 38;
const VEIL_V = `varying vec3 vD; void main() { vD = transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0); gl_Position = vec4(position.xy, (projectionMatrix[3][2] - projectionMatrix[2][2] * ${VEIL_M}.0) / ${VEIL_M}.0, 1.0); }`;
const VEIL_F = `varying vec3 vD; uniform float uAmount; uniform vec2 uBlown; uniform sampler2D uNoise; ${LIGHT_GLSL} // uBlown: how far the wind has carried the near veils and the far ones
void main() {
  float l = max(length(vD.xz), 0.001), h = vD.y / l; if (h < -0.045 || h > 2.4) discard; float a = dot(vD.xz, uWind.xy) / l, b = dot(vD.xz, vec2(-uWind.y, uWind.x)) / l;
  float w = 2.3 * (texture2D(uNoise, vec2(1.15 * a - uBlown.x, 1.7 * h + 0.45 * a + 0.95 * b)).r - 0.5) + 1.2 * (texture2D(uNoise, vec2(1.9 * a - uBlown.y, 3.0 * h + 0.7 * a + 1.3 * b + 0.4)).r - 0.5);
  float s = min(0.55, abs(w) * uAmount * 0.85) * smoothstep(-0.045, 0.09, h) * exp(-1.1 * max(h, 0.0)) * (1.0 - smoothstep(1.6, 2.4, h)); if (s < 0.004) discard;
  gl_FragColor = vec4(aaOut(uHorizon * (w > 0.0 ? 1.5 : 0.62)).rgb, s);
}`;
// Ice crystals that hang in still, cold air and flash when they turn: more of them towards the light
const DUST_V = `attribute vec4 seed; uniform float uAmount, uRatio, uTime; uniform vec3 uSunDir; varying float vA;
void main() {
  const vec3 B = vec3(18.0, 9.0, 18.0); float ph = seed.w * 90.0;
  vec3 r = mod(seed.xyz * B + vec3(sin(uTime * 0.21 + ph), -uTime * 0.09, cos(uTime * 0.17 + ph)) * vec3(0.5, 1.0, 0.5) - cameraPosition, B) - 0.5 * B; float far = length(r), to = max(dot(r / far, uSunDir), 0.0);
  float flash = pow(max(0.0, sin(uTime * (0.7 + 1.9 * seed.w) + ph * 3.0)), 14.0);
  vA = uAmount * flash * (0.35 + 0.65 * to * to) * smoothstep(0.7, 1.8, far) * (1.0 - smoothstep(6.0, 9.0, far));
  gl_Position = vA < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(cameraPosition + r, 1.0); gl_PointSize = (1.8 + 3.4 / (1.0 + far * 0.4)) * uRatio;
}`;
const DUST_F = `varying float vA; uniform vec3 uSunCol; uniform float uNight;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; vec3 c = uSunCol / max(0.001, max(uSunCol.r, max(uSunCol.g, uSunCol.b))); gl_FragColor = vec4(mix(c, vec3(0.85, 0.93, 1.0), 0.5) * vA * (1.0 - 0.7 * uNight) * (1.0 - smoothstep(0.1, 1.0, r)), 1.0); }`;

// Hot air over far, flat ground: a strip of what is already drawn around the horizon is copied and put back wavering, and just
// under the horizon, over open plains only, it mirrors what stands above it. It stands SWIM_M away, behind nearer things, so nothing near ever swims.
const SWIM_M = 320, REACH = 64, REACH_M = 2550;                                    // how far the eye gets, just under the horizon, in 64 directions
const SHIMMER_V = `varying vec3 vDir; varying float vY; uniform vec2 uSpan;
void main() { vY = position.y; vec2 p = vec2(position.x * 2.0 - 1.0, mix(uSpan.x, uSpan.y, position.y)); vDir = transpose(mat3(viewMatrix)) * vec3(p.x / projectionMatrix[0][0], p.y / projectionMatrix[1][1], -1.0); gl_Position = vec4(p, (projectionMatrix[3][2] - projectionMatrix[2][2] * ${SWIM_M.toFixed(1)}) / ${SWIM_M.toFixed(1)}, 1.0); }`;
const SHIMMER_F = `varying vec3 vDir; varying float vY; uniform sampler2D uGrab, uNoise, uReach; uniform vec4 uSize; uniform vec3 uHorizon; uniform float uAmount, uTime, uExposure; // uSize: the strip in pixels, the horizon's row in it, the screen's height
void main() {
  vec3 d = normalize(vDir); float el = d.y, az = atan(d.x, -d.z), reach = texture2D(uReach, vec2(az / 6.2831853, 0.5)).r * ${REACH_M.toFixed(1)}; vec2 at = vec2(gl_FragCoord.x, vY * uSize.y);
  vec2 n = (texture2D(uNoise, vec2(az * 1.6, el * 12.0 - uTime * 0.11), 2.5).rg - 0.5) * 1.5 + (texture2D(uNoise, vec2(az * 4.1 + 0.3, el * 30.0 - uTime * 0.26), 2.5).gr - 0.5) * 0.9;   // blurred: a wobble finer than a crown would cut it into slices
  float w = uAmount * smoothstep(110.0, 650.0, reach) * (el < 0.0 ? smoothstep(-0.0125, -0.0035, el) : exp(-el * el * 700.0));
  vec2 q = at + n * w * uSize.w * vec2(0.0032, 0.0046); vec3 c = texture2D(uGrab, q / uSize.xy).rgb;
  float edge = -0.0155 * (0.7 + 0.9 * (n.x + 0.35)), m = uAmount * smoothstep(650.0, 1100.0, reach) * smoothstep(edge, edge * 0.45, el) * (1.0 - smoothstep(-0.0022, -0.0004, el));
  m *= smoothstep(0.42, 0.72, dot(c, vec3(0.3, 0.6, 0.1)) / max(0.05, dot(pow(uHorizon * uExposure, vec3(0.4545)), vec3(0.3, 0.6, 0.1))));        // dark things stand in front of it
  if (m > 0.0) c = mix(c, texture2D(uGrab, vec2(q.x, 2.0 * uSize.z - q.y + n.y * 0.004 * uSize.w) / uSize.xy).rgb, 0.72 * m);
  gl_FragColor = vec4(c, 1.0);
}`;

export function create(ctx) {
  const { land, layout, light, renderer, camera } = ctx, L = light.U, sky = ctx.parts.sky ?? null, noise = sky?.noise ?? noiseTexture(), object = new THREE.Group();
  const seeds = (n, s) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = hash(i, s, 91); return a; };
  const add = (m, order) => { m.frustumCulled = false; m.visible = false; m.renderOrder = order; object.add(m); return m; };

  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  quad.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds(FLAKES, 1), 4)); quad.instanceCount = FLAKES;
  const F = { ...L, uMove: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uPix: { value: 0.001 } };
  const flakes = add(new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: F, vertexShader: FLAKE_V, fragmentShader: FLAKE_F, transparent: true, depthWrite: false, side: THREE.DoubleSide })), 60);

  const pos = new Float32Array(GRID * GRID * 3), idx = []; for (let j = 0, i = 0; j < GRID; j++) for (let q = 0; q < GRID; q++, i++) { pos[i * 3] = q * CELL; pos[i * 3 + 2] = -j * CELL; if (q < GRID - 1 && j < GRID - 1) idx.push(i, i + 1, i + GRID, i + GRID, i + 1, i + GRID + 1); }
  const sheet = new THREE.InstancedBufferGeometry(), drawn = new THREE.BufferAttribute(new Float32Array(GRID * GRID), 1); drawn.setUsage(THREE.DynamicDrawUsage); sheet.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sheet.setAttribute('ground', drawn); sheet.setIndex(idx); sheet.instanceCount = 2;
  const D = { ...L, uCorner: { value: new THREE.Vector2() }, uRun: { value: new THREE.Vector2() }, uAt: { value: new THREE.Vector2() }, uAmount: F.uAmount, uNoise: { value: noise } };
  const drift = add(new THREE.Mesh(sheet, new THREE.ShaderMaterial({ uniforms: D, vertexShader: DRIFT_V, fragmentShader: DRIFT_F, transparent: true, depthWrite: false, side: THREE.DoubleSide })), 50);

  const wall = new THREE.BufferGeometry(); wall.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const V = { ...L, uAmount: { value: 0 }, uBlown: { value: new THREE.Vector2() }, uNoise: { value: noise } };
  const veil = add(new THREE.Mesh(wall, new THREE.ShaderMaterial({ name: 'veil', uniforms: V, vertexShader: VEIL_V, fragmentShader: VEIL_F, transparent: true, depthWrite: false })), 40);

  const pts = new THREE.BufferGeometry(); pts.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3)); pts.setAttribute('seed', new THREE.BufferAttribute(seeds(DUST, 2), 4));
  const G = { ...L, uAmount: { value: 0 }, uRatio: { value: 1 } };
  const dust = add(new THREE.Points(pts, new THREE.ShaderMaterial({ uniforms: G, vertexShader: DUST_V, fragmentShader: DUST_F, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })), 61);

  const reach = new Uint8Array(REACH), reachTex = new THREE.DataTexture(reach, REACH, 1, THREE.RedFormat); reachTex.wrapS = THREE.RepeatWrapping; reachTex.magFilter = reachTex.minFilter = THREE.LinearFilter; reachTex.unpackAlignment = 1; let grab = null, turn = 0;
  const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); strip.setIndex([0, 1, 2, 0, 2, 3]);
  const Q = { uGrab: { value: null }, uNoise: { value: noise }, uReach: { value: reachTex }, uSize: { value: new THREE.Vector4() }, uSpan: { value: new THREE.Vector2() }, uAmount: { value: 0 }, uTime: L.uTime, uHorizon: L.uHorizon, uExposure: L.uExposure }, corner = new THREE.Vector2();
  const shimmer = add(new THREE.Mesh(strip, new THREE.ShaderMaterial({ uniforms: Q, vertexShader: SHIMMER_V, fragmentShader: SHIMMER_F, transparent: true, blending: THREE.NoBlending, depthFunc: THREE.LessDepth, depthWrite: false })), 9000); shimmer.layers.set(1);
  shimmer.onBeforeRender = () => {                                   // the horizon is a straight line on the screen, so the strip is a rectangle
    const w = renderer.domElement.width, h = renderer.domElement.height, k = Math.tan(camera.fov * Math.PI / 360), mid = -Math.tan(camera.rotation.x) / k, tall = Math.min(h, Math.ceil(h * 0.2)), row = (mid * 0.5 + 0.5) * h, y0 = Math.max(0, Math.min(h - tall, Math.round(row - tall * 0.4)));
    if (!grab || grab.image.width !== w || grab.image.height !== tall) { grab?.dispose(); grab = new THREE.FramebufferTexture(w, tall); grab.magFilter = grab.minFilter = THREE.LinearFilter; Q.uGrab.value = grab; }
    Q.uSize.value.set(w, tall, row - y0, h); Q.uSpan.value.set(y0 / h * 2 - 1, (y0 + tall) / h * 2 - 1); renderer.copyFramebufferToTexture(grab, corner.set(0, y0));
  };
  function look(state, all) {                                        // how far off is the ground just under the horizon? A few directions each frame
    const eye = state.z + state.eye;
    for (let i = 0; i < (all ? REACH : 3); i++) { const j = turn++ % REACH, a = (j + 0.5) / REACH * 2 * Math.PI, sx = Math.sin(a), sy = Math.cos(a); let t = 60; while (t < REACH_M && land.base(state.x + sx * t, state.y + sy * t) < eye - t * 0.0045) t *= 1.28; reach[j] = Math.min(255, t / REACH_M * 255); }
    reachTex.needsUpdate = true;
  }

  // The heights under the drifting snow, kept by map square: only squares that are new to the grid are asked for, some each frame
  const high = new Float32Array(GRID * GRID), tagX = new Int32Array(GRID * GRID).fill(1e9), tagY = new Int32Array(GRID * GRID).fill(1e9); let cx = 1e9, cy = 1e9, todo = 0;
  function ground(state) {
    const x0 = Math.round(state.x / CELL) - (GRID >> 1), y0 = Math.round(state.y / CELL) - (GRID >> 1); if (x0 === cx && y0 === cy && !todo) return;
    cx = x0; cy = y0; todo = 0; let left = 200;
    for (let j = 0, i = 0; j < GRID; j++) for (let q = 0; q < GRID; q++, i++) {
      const x = x0 + q, y = y0 + j, s = ((y % GRID) + GRID) % GRID * GRID + ((x % GRID) + GRID) % GRID;
      if (tagX[s] !== x || tagY[s] !== y) { if (left > 0) { left--; high[s] = land.height(x * CELL, y * CELL); tagX[s] = x; tagY[s] = y; } else { todo++; drawn.array[i] = state.z - 40; continue; } }
      drawn.array[i] = high[s];
    }
    drawn.needsUpdate = true; D.uCorner.value.set(x0 * CELL, -y0 * CELL);
  }

  const wind = { x: 0, z: 1, s: 0, at: -1e9, tx: 0, tz: 1, ts: 0 }, lerp = (a, b, k) => a + (b - a) * k, grey = new THREE.Vector3(), bright = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;
  function blow(state, B, H, C) {
    if (state.t - wind.at > 0.7 || state.t < wind.at) {              // the country's own wind; it turns now and then, not with every pace
      const w = windAt(layout, state.x, state.y), a = (w.from_deg + 180) * Math.PI / 180, x = Math.sin(a), z = -Math.cos(a), first = wind.at < -1e8; wind.at = state.t; wind.ts = w.m_s;
      if (first || x * wind.tx + z * wind.tz < 0.9) { wind.tx = x; wind.tz = z; } if (first) { wind.x = x; wind.z = z; wind.s = wind.ts; }
    }
    const k = Math.min(1, state.dt * 0.35), g = gustAt(state.t), still = 1 - Math.min(1, H + C); wind.x = lerp(wind.x, wind.tx, k); wind.z = lerp(wind.z, wind.tz, k); wind.s = lerp(wind.s, wind.ts, k); const n = Math.hypot(wind.x, wind.z) || 1;
    L.uWind.value.set(wind.x / n, wind.z / n, lerp(wind.s * (0.7 + 0.6 * g) * still, 18 * (0.8 + 0.5 * g), B), lerp(g * still, g, B));
  }
  const rest = sky ? null : Object.entries(L).filter(([k]) => k !== 'uTime' && k !== 'uShade' && k !== 'uShadeOn' && !k.startsWith('uCast')).map(([, u]) => [u, u.value.clone?.() ?? u.value]);   // without a sky part nobody else sets the light afresh each frame
  const own = new THREE.Vector3(), here = new THREE.Vector3(NaN), now = new THREE.Vector3();
  function moving(state) {                                           // the player's own speed, smoothed: on foot, on a train, in the air
    now.set(state.x, state.z, -state.y); here.sub(now).multiplyScalar(-1); if (here.lengthSq() < 400) { const w = L.uWind.value, at = D.uAt.value; at.x += here.x * w.x + here.z * w.y; at.y += here.z * w.x - here.x * w.y; if (state.dt > 0.001) own.lerp(here.multiplyScalar(1 / state.dt), Math.min(1, state.dt * 6)); } here.copy(now);
  }
  let fresh = 0, came = false; const off = ctx.bus?.on('teleport', () => { came = true; });
  function update(state) {
    moving(state); if (rest) for (const [u, v] of rest) if (typeof v === 'number') u.value = v; else u.value.copy(v);
    change(state, state.dt); if (came) { came = false; const r = shares(state); for (const k of WEATHERS) r[k] = k === (state.weather ?? 'clear') ? 1 : 0; fresh = laid(state); } L.uFresh.value = fresh = settle(fresh, state, state.dt); const B = share(state, 'blizzard'), H = share(state, 'heat'), C = share(state, 'coldnight'), day = L.uDay.value; blow(state, B, H, C); const W = L.uWind.value, air = sky?.air;
    if (H > 0) {                                                     // bleached: the blue goes pale, the haze warm and thick, the far ground swims
      L.uZenith.value.lerp(grey.set(0.34, 0.48, 0.63).multiplyScalar(day), 0.75 * H * day); L.uHorizon.value.lerp(grey.set(1.06, 0.99, 0.85), 0.8 * H * day);
      L.uSunCol.value.multiplyScalar(1 + 0.07 * H * day); L.uHazeDen.value *= 1 + 0.9 * H; if (air) air.clouds *= 1 - 0.85 * H;
    }
    if (C > 0) {                                                     // the air is empty: no haze, more stars, further down, and a green shine in the north
      L.uHazeDen.value *= 1 - 0.68 * C; L.uSunCol.value.multiplyScalar(1 + 0.25 * C * L.uNight.value); L.uZenith.value.multiplyScalar(1 - 0.22 * C * L.uNight.value); L.uHorizon.value.multiplyScalar(1 - 0.12 * C * L.uNight.value);
      if (air) { air.clouds *= 1 - C; air.stars *= 1 + 0.35 * C; air.faint = C; air.low = lerp(air.low, 0.09, C); air.aurora = 0.13 * C; }
    }
    if (B > 0) {                                                     // all light comes from everywhere; sky, air and snow are one grey
      const g = W.w, v = lerp(SIGHT_M[1], SIGHT_M[0], g), low = 1 - smooth(0, 20, sunAt(state.hour).alt), level = Math.max(0.03, bright(L.uHorizon.value) * 0.92 * (1 - 0.6 * low)) * (1 - 0.1 * g);   // the lower the sun, the darker and bluer
      L.uHazeDen.value = Math.exp(lerp(Math.log(L.uHazeDen.value), Math.log(3.4 / v), B)); L.uHazeTop.value = lerp(L.uHazeTop.value, 9000, B); L.uSunCol.value.multiplyScalar(1 - 0.985 * B);
      const N = L.uNight.value, r = lerp(0.94 - 0.1 * low, 0.72, N), b = lerp(1.02 + 0.2 * low, 1.42, N);
      L.uZenith.value.lerp(grey.set(r, 0.96, b).multiplyScalar(level * 0.86), B); L.uHorizon.value.lerp(grey.set(r, 0.96, b).multiplyScalar(level), B);
      L.uSkyCol.value.lerp(grey.set(r, 0.98, b).multiplyScalar(level * 1.04), B); L.uGndCol.value.lerp(grey.set(r, 0.97, b).multiplyScalar(level * 0.74), B);
      L.uGlow.value.multiplyScalar(1 - B); L.uDusk.value.w *= 1 - B; L.uBelt.value.w *= 1 - B; L.uClear.value = 1 - B; if (air) { const k = Math.max(0, 1 - 1.6 * B); air.clouds *= k; air.disc *= k; air.stars *= k; air.aurora *= k; }
      F.uAmount.value = 0.9 * B; V.uAmount.value = 0.78 * B; V.uBlown.value.set((V.uBlown.value.x + W.z * state.dt * 0.08) % 1, (V.uBlown.value.y + W.z * state.dt * 0.055) % 1); const m = F.uMove.value, dt = state.dt, vx = W.x * W.z, vy = -1.6 - 1.2 * g, vz = W.y * W.z; m.set((m.x + vx * dt) % BOX[0], (m.y + vy * dt) % BOX[1], (m.z + vz * dt) % BOX[2]); F.uVel.value.set(vx - own.x, vy - own.y, vz - own.z);   // the streaks lie along the wind as you feel it, moving
      F.uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, renderer.domElement.height); D.uRun.value.set((D.uRun.value.x + W.z * 0.8 * dt * 0.0125) % 20, (D.uRun.value.y + W.z * 0.95 * dt * 0.03) % 5); ground(state);
    }
    const swim = H * smooth(0.35, 1, day) * (1 - B); if (swim > 0.01) look(state, !shimmer.visible); shimmer.visible = swim > 0.01; Q.uAmount.value = swim;
    flakes.visible = drift.visible = veil.visible = B > 0.01; dust.visible = C > 0.01; if (C > 0) { G.uAmount.value = C * (0.35 + 0.65 * Math.max(L.uNight.value, day)) * Math.min(1, bright(L.uSunCol.value) * 9); G.uRatio.value = renderer.getPixelRatio(); }
    sky?.late();
  }
  return { object, update, settled: () => !drift.visible || !todo, dispose() { off?.(); for (const m of [flakes, drift, veil, dust]) { m.geometry.dispose(); m.material.dispose(); } shimmer.geometry.dispose(); shimmer.material.dispose(); grab?.dispose(); reachTex.dispose(); if (!sky?.noise) noise.dispose(); } };
}
