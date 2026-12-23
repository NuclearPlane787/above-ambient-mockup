// The formations in the walk: 51 natural things, one of a kind each, that tell you exactly where you are. Each is one mesh for every
// distance (nothing can pop), read from world/export/formations/<id>.glb, the file the PC game gets, and drawn with the waymarks' own
// shader: the same light, haze, snow, lichen and grain. Which there are and where they stand: list.js. What stops the walker: solids.js.
import * as THREE from '../../vendor/three.module.js';
import { BIOMES } from '../colour.js';
import { hashText } from '../gen/noise.js';
import { VERTEX, FRAGMENT } from '../walk/marks.js';
import { SHAPES as LIVING } from '../walk/marks-living.js';
import { all, hasMesh, footOf, groundAt, toMap, FOLDER } from './list.js';
import { buildShape, n3, LOOK } from './kit.js';
import { cutting, fieldOf, climbs, SHAPES, HOP_M } from './solids.js';

export const AHEAD_M = 250, HURRY_M = 60, AT_ONCE_M = 700, LOADS = 6, BODY_M = 7, SMOKE_M = 3600;  // boxes are worked out from so far off, faster from so near; meshes this near are there before the walk begins; files asked for at once
const THINGS = 0.5, DIRT_M = 2.4, STUCK_S = 3, STUCK_M = 3, st = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, linear = (v) => Math.pow(v / 255, 2.2), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// What a waymark never needed. No snow where there is a roof over it (roofed() below takes the sky from there). And its near shape is never
// seen from more than a few hundred metres, but this is from five kilometres: what is smaller than a dot there fades to its mean, or it would sparkle as you walk
const MEAN = 'vec4(0.5, vec3(0.0))', SWAPS = [
  ['float s = max(vMine.x, 0.85 * uFresh)', 'float s = max(vMine.x, 0.85 * uFresh) * smoothstep(0.36, 0.6, open)'],
  ['vec4 big = nd(p * 0.4), mid = nd(p * 1.35 + 11.0)', `vec4 big = mix(${MEAN}, nd(p * 0.4), SHOWN(2.5)), mid = mix(${MEAN}, nd(p * 1.35 + 11.0), SHOWN(0.75))`],
  ['vec4 e = nd(vec3(p.x * 0.35, vP.y * 2.1 + mid.x * 0.7, p.z * 0.35))', `vec4 e = mix(${MEAN}, nd(vec3(p.x * 0.35, vP.y * 2.1 + mid.x * 0.7, p.z * 0.35)), SHOWN(0.5))`],
  ['float l = nd(p * 1.9 + 50.0).x * 0.6', 'float l = mix(0.45, nd(p * 1.9 + 50.0).x, SHOWN(0.55)) * 0.6'],
];
export const PAINT = SWAPS.reduce((t, [was, is]) => t.replace(was, () => is), FRAGMENT), PAINTED = SWAPS.every(([was, is]) => FRAGMENT.split(was).length === 2 && PAINT.includes(is));   // PAINTED: marks.js still has the words that are swapped here

// How much of the sky a place loses to rock far over it, 0..1: the bake looks only 3 m round about. From a picture of the highest rock over each square metre
export function roofed({ position: P, index: I }) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < P.length; i += 3) { if (P[i] < x0) x0 = P[i]; if (P[i] > x1) x1 = P[i]; if (P[i + 2] < z0) z0 = P[i + 2]; if (P[i + 2] > z1) z1 = P[i + 2]; } if (!(x1 > x0 && z1 > z0)) return () => 0;
  const w = Math.ceil(x1 - x0) + 1, d = Math.ceil(z1 - z0) + 1, top = new Float32Array(w * d).fill(-1e9);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a] - x0, az = P[a + 2] - z0, bx = P[b] - x0, bz = P[b + 2] - z0, cx = P[c] - x0, cz = P[c + 2] - z0, D = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (!(D < -1e-9 || D > 1e-9)) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= Math.min(d - 1, Math.max(az, bz, cz)); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(w - 1, Math.max(ax, bx, cx)); i++) { const e = ((i - ax) * (cz - az) - (cx - ax) * (j - az)) / D, f = ((bx - ax) * (j - az) - (i - ax) * (bz - az)) / D; if (e < 0 || f < 0 || e + f > 1) continue; const y = P[a + 1] + e * (P[b + 1] - P[a + 1]) + f * (P[c + 1] - P[a + 1]); if (y > top[j * w + i]) top[j * w + i] = y; }
  }
  const at = (x, z) => { const i = Math.round(x - x0), j = Math.round(z - z0); return i < 0 || j < 0 || i >= w || j >= d ? -1e9 : top[j * w + i]; };
  return (x, y, z, nx, nz) => { let n = 0; x += nx * 1.7; z += nz * 1.7; for (const [a, b] of [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) if (at(x + a, z + b) > y + 2.6) n++; return n / 5; };   // asked a step out from a wall, or a wall would lie in its own shade
}

// The bake's numbers as the shader takes them: world axes, colours as square roots, the ground's colour on its foot.
// o: { x, y, z, yaw_deg }; earth(x, y): the ground's linear colour there; up(u, v): how high the ground lies against the foot
export function dressed({ position: P, normal: N, color: C, more: X, index }, o, up, earth) {
  const roof = roofed({ position: P, index }), n = P.length / 3, a = (o.yaw_deg ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), position = new Float32Array(n * 3), aN = new Int8Array(n * 4), aC = new Uint8Array(n * 4), aU = new Float32Array(n * 2), seed = o.shift ?? 0;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], nz = N[i * 3 + 2], look = X[i * 4], over = y - up(x, z), X0 = o.x + x * c - z * s, Z0 = -o.y + x * s + z * c; position[i * 3] = X0; position[i * 3 + 1] = o.z + y; position[i * 3 + 2] = Z0;
    aN[i * 4] = (nx * c - nz * s) * 127; aN[i * 4 + 1] = N[i * 3 + 1] * 127; aN[i * 4 + 2] = (nx * s + nz * c) * 127; aN[i * 4 + 3] = X[i * 4 + 1] * (1 - 0.68 * roof(x, y, z, nx, nz)) * 127;
    const dirt = look === LOOK.ice || look === LOOK.leaf ? 0 : 0.5 * st(DIRT_M, 0, over), swell = look === LOOK.leaf ? 1 : 1 + 0.13 * n3(x / 17 + seed, y / 11, z / 17) + 0.08 * n3(x / 5.5, y / 9 + seed, z / 5.5), e = dirt > 0 ? earth(X0, -Z0) : null;   // swell: slow changes of light and dark, or a wall of 40 m looks like one of four
    for (let k = 0; k < 3; k++) { const v = C[i * 3 + k] * swell; aC[i * 4 + k] = 255 * Math.sqrt(clamp(e ? v + (e[k] * 0.85 - v) * dirt : v, 0, 1)); } aC[i * 4 + 3] = X[i * 4 + 2] * 255; aU[i * 2] = over; aU[i * 2 + 1] = look;
  }
  return { position, aN, aC, aU, index };
}

export async function create(ctx) {
  const { land, light, layout, cover, state } = ctx, group = new THREE.Group(), gone = [], list = all(layout).filter((f) => hasMesh(f) && Number.isFinite(f.x) && Number.isFinite(f.y)); group.name = 'formations'; group.matrixAutoUpdate = false;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; gone.push(white);
  const shared = { ...light.U, uLie: ctx.parts?.ground?.material?.uniforms?.uLie ?? { value: white }, uBand: { value: new THREE.Vector2(1e9, 2e9) }, uHere: { value: 1 }, uTall: { value: 900 } };   // uBand: so far off that the near shape is always the one you see
  const soil = (x, y) => {                                            // the ground's colour at a place, snow and all, as marks.js has it for its foot
    const k = land.kind(x, y), i = cover ? (Math.min(cover.n - 1, Math.max(0, Math.round((4032 - y) / 4))) * cover.n + Math.min(cover.n - 1, Math.max(0, Math.round((x + 4032) / 4)))) * 4 : 0, a = cover ? [cover.albedo[i], cover.albedo[i + 1], cover.albedo[i + 2]] : (BIOMES[k.id] ?? BIOMES.tundra).a, w = st(0.6, 0.8, k.snow);
    return k.ice ? [0.7, 0.78, 0.84] : a.map((v, q) => linear(v) + ([0.76, 0.81, 0.88][q] - linear(v)) * w);
  };
  const near = (o) => Math.hypot(o.x - state.x, o.y - state.y) - o.reach, box = [];
  for (const o of list) {
    const k = land.kind(o.x, o.y), wet = clamp(k.wet, 0, 1), rocky = k.geology === 'lava' || k.geology === 'volcanic' ? 0.5 : 1;
    o.z = footOf(land.base, o); o.size = o.height_m || 30; o.reach = Math.max(o.width_m || 0, o.size * 0.5) * 0.75; o.shift = (hashText(o.id) >>> 0) % 97 * 0.61; o.solid = o.mesh = o.raw = o.field = o.work = null; o.got = false; o.push = 0.5;   // push: how far shadow.js moves it away from the sun: it throws its shadow with the very mesh you see, so little will do
    o.mine = [k.ice ? Math.max(0.6, k.snow) : k.snow, 0.9 * st(-19, -4, k.mean) * (0.35 + 0.65 * wet) * rocky, 20 + o.shift, st(0.5, 0.85, wet) * st(-3, 5, k.mean)];
  }

  // ---- getting them: the nearest first, a few at a time. Without its file a shape is built here, which takes up to a second each: only until tools/formations.mjs has run
  const base = new URL(`../../${FOLDER}`, import.meta.url), wait = [...list].sort((a, b) => near(a) - near(b)), arrived = []; let busy = 0, dead = false, unbaked = 0, reader = null;
  async function fetched(o) {
    try { reader ??= import('./glb.js'); const { readGlb } = await reader, r = await fetch(new URL(`${o.id}.glb`, base)); if (!r.ok) throw new Error(`${r.status}`); return readGlb(new Uint8Array(await r.arrayBuffer())); } catch (e) {
      if (dead) return null; const def = SHAPES[o.id]; if (!unbaked++) console.warn(`formations: ${o.id}.glb: ${e.message}; built here instead: node tools/formations.mjs makes the files`); if (!def) return null; await new Promise((f) => setTimeout(f, 30)); return dead ? null : buildShape(o.id, def, groundAt(land.base, o));
    }
  }
  function ask() { while (!dead && busy < LOADS && wait.length) { const o = wait.shift(); busy++; o.coming = fetched(o).then((m) => { if (m) arrived.push([o, m]); else o.got = true; }, (e) => { o.got = true; console.warn(`formations: ${o.id}: ${e.message}`); }).finally(() => { busy--; ask(); }); } }
  function add(o, m) {                                                // into the scene, and into the list shadow.js reads
    const ground = groundAt(land.base, o), R = Math.max(8, m.position.reduce((r, v, i) => i % 3 === 1 ? r : Math.max(r, Math.abs(v)), 0)) + 1, Q = 28, H = new Float32Array((Q + 1) * (Q + 1)); for (let j = 0; j <= Q; j++) for (let i = 0; i <= Q; i++) H[j * (Q + 1) + i] = ground((i / Q * 2 - 1) * R, (j / Q * 2 - 1) * R);
    const up = (u, v) => { const a = clamp((u / R + 1) / 2 * Q, 0, Q - 0.001), b = clamp((v / R + 1) / 2 * Q, 0, Q - 0.001), i = a | 0, j = b | 0, p = a - i, q = b - j, k = j * (Q + 1) + i; return (H[k] * (1 - p) + H[k + 1] * p) * (1 - q) + (H[k + Q + 1] * (1 - p) + H[k + Q + 2] * p) * q; }, earths = new Map(), earth = (x, y) => { const i = Math.round(x / 5), j = Math.round(y / 5), k = i * 4096 + j; if (!earths.has(k)) earths.set(k, soil(i * 5, j * 5)); return earths.get(k); }, d = dressed(m, o, up, earth);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.position, 3)); g.setAttribute('aN', new THREE.BufferAttribute(d.aN, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(d.aC, 4, true)); g.setAttribute('aU', new THREE.BufferAttribute(d.aU, 2)); g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: PAINT, side: THREE.DoubleSide, defines: { NEAR: 1 }, uniforms: { ...shared, uAt: { value: new THREE.Vector4(o.x, o.z, -o.y, o.size) }, uMine: { value: new THREE.Vector4(...o.mine) } } });
    o.mesh = new THREE.Mesh(g, mat); o.mesh.name = o.id; o.mesh.matrixAutoUpdate = false; o.mesh.renderOrder = THINGS; group.add(o.mesh); gone.push(g, mat); o.raw = { position: m.position, index: m.index }; o.solid = { position: d.position, aU: d.aU, index: d.index }; o.reach = R; o.got = true;
  }

  // ---- what stops the walker: worked out as he comes, a millisecond or two a frame
  function cut(o, until) {
    if (!o.raw) return false; o.work ??= cutting(o.raw, { ground: groundAt(land.base, o), climb: climbs(o.id, SHAPES[o.id]) });
    for (;;) { const r = o.work.next(); if (r.done) { o.field = fieldOf(r.value, o, o.z); o.raw = o.work = null; if (o.missed) late(o); return true; } if (performance.now() > until) return false; }
  }
  const stray = []; let sx = 0, sy = 0;                               // boxes that came when he already stood among them: trunks.js asks again only when he has gone a few metres
  function late(o) { o.missed = false; const S = ctx.body?.solids; if (!S) return; sx = state.x; sy = state.y; const mine = o.field.solids(sx, sy, 16); for (const b of mine) { S.push(b); stray.push(b); } if (mine.length && !state.riding) ctx.body.put(sx, sy); }
  function strays() { const S = ctx.body?.solids; if (!stray.length || !S || Math.hypot(state.x - sx, state.y - sy) < 9) return; const own = new Set(stray), rest = []; for (const b of S) if (!own.delete(b)) rest.push(b); S.length = 0; S.push(...rest); stray.length = 0; }
  const within = (x, y, reach, out = []) => { for (const o of list) if (Math.abs(o.x - x) < o.reach + reach && Math.abs(o.y - y) < o.reach + reach) { if (!o.field && o.raw) cut(o, Infinity); if (o.field) o.field.solids(x, y, reach, out); else if (!o.got || o.raw) o.missed = true; } return out; };

  const solids = (x, y, reach, out = []) => within(x, y, Math.min(reach, BODY_M), out);   // for the body: there can be thousands in 12 m, and trunks.js asks again every 4 m

  // ---- nobody stays stuck: a notch between a steep slope and a wall of rock is a trap the body can't know of. Whoever pushes (or swims)
  // there and gets nowhere, though he could neither walk nor jump out, is put on the nearest ground that has a way on
  const RAD = Math.PI / 180, turned = (x, y, reach) => { box.length = 0; within(x, y, reach, box); return box.map((b) => ({ b, sin: Math.sin(b.heading * RAD), cos: Math.cos(b.heading * RAD) })); };
  function floor(S, x, y, z) {                                        // what he'd stand on there, coming from the height z; null: something is in his way
    const over = S.filter(({ b, sin, cos }) => { const dx = x - b.x, dy = y - b.y; return Math.abs(dx * sin + dy * cos) <= b.hx + 0.25 && Math.abs(dx * cos - dy * sin) <= b.hy + 0.25; }), g = land.height(x, y); let f = g; for (const { b } of over) if (b.z1 <= z + HOP_M && b.z1 > f) f = b.z1;
    if (over.some(({ b }) => b.z1 > f + 0.4 && b.z0 < f + 1.8)) return null; const kind = f === g ? land.ground(x, y) : 0; return f === g && (kind === 2 || g > z + (kind === 1 ? 0.02 : 0.42)) ? null : f;     // half a metre further, 40 degrees up at the most
  }
  function escapes(x, y, z, out = 6) {
    const S = turned(x, y, out + 1), seen = new Map([[0, z]]), todo = [[0, 0, z]];
    while (todo.length) { const [i, j, from] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = i + a, q = j + b, key = p * 1000 + q, f = floor(S, x + p / 2, y + q / 2, from); if (f == null || (seen.has(key) && f <= seen.get(key) + 0.3)) continue; if (p * p + q * q >= 4 * out * out) return true; seen.set(key, f); todo.push([p, q, f]); } } return false;
  }
  const inside = (x, y, z) => turned(x, y, 1).some(({ b, sin, cos }) => { const dx = x - b.x, dy = y - b.y; return b.z1 > z + 0.4 && b.z0 < z + 1.8 && Math.abs(dx * sin + dy * cos) < b.hx - 0.15 && Math.abs(dx * cos - dy * sin) < b.hy - 0.15; });
  const behind = (o, x, y) => -(x - o.x) * Math.sin(o.yaw_deg * RAD) - (y - o.y) * Math.cos(o.yaw_deg * RAD);     // metres behind a formation's middle line
  function clearNear(x, y, most = 220) {                              // [x, y] of level dry ground with a way on. By one that nobody may climb on the same side of it: they shut the first valley
    const shut = list.find((o) => !climbs(o.id, SHAPES[o.id]) && Math.hypot(o.x - x, o.y - y) < o.reach * 1.5 + 6), v = shut ? behind(shut, x, y) : 0, side = shut ? Math.sign(Math.abs(v) > 3 ? v : behind(shut, layout.start?.x ?? 0, layout.start?.y ?? 0)) : 0;
    for (let r = 1; r < (shut ? 90 : most); r += r < 12 ? 1 : 3) for (let k = 0, m = Math.max(8, Math.round(r * 2)); k < m; k++) { const a = k / m * 2 * Math.PI, u = x + Math.sin(a) * r, w = y + Math.cos(a) * r; if (!land.inside(u, w, 8) || land.ground(u, w) !== 0 || (side && behind(shut, u, w) * side < 1)) continue; const z = land.height(u, w), S = turned(u, w, 1); if (floor(S, u, w, z) === z && escapes(u, w, z, 10)) return [u, w]; }
    return null;
  }
  let ax = 0, ay = 0, az = 0, still = 0, buried = 0;
  function rescue(s) {
    const b = ctx.body; if (!b || s.riding || !(s.dt > 0) || !list.some((o) => o.field && Math.hypot(o.x - s.x, o.y - s.y) < o.reach * 1.5 + 6)) { still = buried = 0; return; }
    const go = ctx.input?.read?.(), wants = b.mode === 'water' || (go && (go.fwd || go.side)); if ((s.x - ax) ** 2 + (s.y - ay) ** 2 + (s.z - az) ** 2 > STUCK_M * STUCK_M) { still = 0; ax = s.x; ay = s.y; az = s.z; } else if (wants) still += s.dt;
    buried = b.onGround && inside(s.x, s.y, s.z) ? buried + s.dt : 0; if (still < (b.mode === 'water' ? 2 : 1) * STUCK_S && buried < 0.6) return; if (buried < 0.6 && b.mode !== 'water' && escapes(s.x, s.y, s.z)) { still = 0; return; }
    still = buried = 0; const p = clearNear(s.x, s.y); if (p) b.put(p[0], p[1]);
  }

  // The Chimneys smoke: the walk's own steam, from the vents the shape names (metres from its foot, before it is turned)
  const plumes = []; for (const o of list) for (const [u, v, w] of SHAPES[o.id]?.vents ?? []) try { const a = (o.yaw_deg ?? 0) * Math.PI / 180, c = Math.cos(a), q = Math.sin(a), at = { x: o.x + u * c - w * q, y: o.y - u * q - w * c, z: o.z + v - 1.5, yaw_deg: 0 }, p = LIVING.steam(5 + v * 0.35, 7).extra(ctx, at); p.at = at; group.add(p.object); plumes.push(p); } catch (e) { console.warn(`formations: smoke of ${o.id}: ${e.message}`); }

  ask(); await Promise.all(list.filter((o) => o.coming && near(o) < AT_ONCE_M).map((o) => o.coming));
  while (arrived.length) add(...arrived.shift());
  const rock = ctx.parts?.plants?.scatter?.rockOff; if (rock) for (const o of list) rock(o.x, o.y);            // trees ask how far the rock is: the first question to a shape takes up to 14 ms, so it's asked here and not on the way
  return {
    object: group, list, solids, clearNear, get unbaked() { return unbaked; },
    update(s) {
      const hurry = !(s.dt > 0.001), t0 = performance.now(); if (arrived.length) { do add(...arrived.shift()); while (arrived.length && (hurry || performance.now() - t0 < 2)); }
      let next = null, d = AHEAD_M; for (const o of list) if (o.raw && !o.field) { const e = near(o); if (e < d) { d = e; next = o; } } if (next) cut(next, performance.now() + (hurry ? 40 : d < HURRY_M ? 3 : 1.5));
      for (const p of plumes) if (p.object.visible = Math.hypot(p.at.x - state.x, p.at.y - state.y) < SMOKE_M) p.update(s);
      strays(); rescue(s);
    },
    settled: () => !wait.length && !busy && !arrived.length && !list.some((o) => o.raw && !o.field && near(o) < AHEAD_M),
    dispose() { dead = true; wait.length = arrived.length = 0; const S = ctx.body?.solids; if (S && stray.length) { const own = new Set(stray), rest = S.filter((b) => !own.has(b)); S.length = 0; S.push(...rest); } for (const p of plumes) p.dispose(); for (const g of gone) g.dispose(); gone.length = 0; },
  };
}
