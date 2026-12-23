// The things that carry you: ropeway cabins, a train at every stop, an aircraft on the runway. They wait at the ends; E
// boards, E again skips to the end. Where they go and when comes from rides.js; this file draws them and moves the player.
import * as THREE from '../../vendor/three.module.js';
import { createRides, linesOf, the, timeText, RAIL, ROPE, AIR } from './rides.js';
import { createBuilder, createShadows, frame, solidMaterial, S } from './blocks.js';

const NEAR_M = 12, CAR_M = 10.2, TRAIN_HALF_M = 15, CABINS_M = 135, FAR_M = { rail: 3200, ropeway: 1800, air: 3200 }, D2R = Math.PI / 180;
// where the rider's eye is in each vehicle: u ahead of its middle, v to the right, up over the floor
const SEAT = { ropeway: { u: 0.55, v: 0, up: 1.6 }, rail: { u: 1.1, v: 0, up: 1.6 }, air: { u: 0.35, v: 0, up: 1.12 } };

// ---- the vehicles. u ahead, v right, w up from the floor (at() gives the floor) ----
const F0 = frame(0, 0, 0, 0);
function wheel(b, u, v, w, r, half = 0.07, colour = '#2b2c2f') {
  const n = 12, p = (i, s) => { const a = i / n * 2 * Math.PI; return [u + Math.cos(a) * r, v + s * half, w + Math.sin(a) * r]; }; for (const s of [-1, 1]) for (let i = 1; i < n - 1; i++) b.face(F0, [p(0, s), p(i, s), p(i + 1, s)], colour); for (let i = 0; i < n; i++) b.face(F0, [p(i, -1), p(i + 1, -1), p(i + 1, 1), p(i, 1)], '#5d5f63', S.steel);
}
const bogie = (b, u) => { const g = RAIL.gauge / 2, r = 0.4, w = -RAIL.floor + r; for (const k of [-0.75, 0.75]) { for (const s of [-1, 1]) wheel(b, u + k, s * g, w, r); b.box(F0, u + k - 0.06, u + k + 0.06, -g, g, w - 0.06, w + 0.06, '#3a3b3e', 0, { skip: '' }); } for (const s of [-1, 1]) b.box(F0, u - 1.15, u + 1.15, s * 0.95 - 0.06, s * 0.95 + 0.06, w - 0.05, w + 0.22, '#34363a', 0, { skip: '' }); };
function engineGeometry() {
  const b = createBuilder(), red = '#7b3a30', dark = '#2f3236', cream = '#ddd3bb'; bogie(b, -2.5); bogie(b, 2.5);
  b.box(F0, -4.3, 4.3, -1.42, 1.42, -0.42, 0.06, dark, 0, { skip: '' }); b.box(F0, 1.0, 4.0, -1.08, 1.08, 0.06, 1.42, red, 0); b.box(F0, -4.0, -1.8, -1.08, 1.08, 0.06, 1.3, red, 0); for (const [a, c] of [[1.0, 4.02], [-4.02, -1.8]]) b.box(F0, a, c, -1.1, 1.1, 0.72, 0.86, cream, 0, { skip: 'bt' });
  b.box(F0, -1.8, 1.0, -1.42, 1.42, 0.06, 1.35, red, 0); b.box(F0, -1.82, 1.02, -1.44, 1.44, 0.72, 0.86, cream, 0, { skip: 'bt' }); b.box(F0, -1.68, 0.88, -1.33, 1.33, 1.35, 2.12, '#2a3a42', S.glass, { glow: 0.12 }); for (const u of [-1.8, -0.45, 0.88]) for (const v of [-1.42, 1.3]) b.box(F0, u, u + 0.12, v, v + 0.12, 1.35, 2.12, red, 0); b.box(F0, -2.0, 1.2, -1.5, 1.5, 2.12, 2.3, dark, 0, { skip: '' });
  for (const s of [-1, 1]) { b.box(F0, s * 4.3 - 0.06, s * 4.3 + 0.06, -1.3, 1.3, -0.45, -0.1, '#c9a23c', 0, { skip: '' }); for (const v of [-0.85, 0.85]) b.box(F0, s * 4.45 - 0.16, s * 4.45 + 0.16, v - 0.16, v + 0.16, -0.36, -0.06, dark, 0, { skip: '' }); b.box(F0, s * 4.02 - 0.05, s * 4.02 + 0.05, -0.17, 0.17, 0.98, 1.26, '#fff0c4', 0, { glow: 1, skip: '' }); }
  b.tube(F0, 2.6, 0, 1.42, 1.95, 0.14, 0.14, dark, 0, 8); b.box(F0, 1.3, 2.0, -0.6, 0.6, 1.42, 1.56, dark, 0); return b.geometry();
}
function carGeometry() {
  const b = createBuilder(), red = '#7b3a30', wood = '#a07a4e', dark = '#2f3236', cream = '#ddd3bb', H = 2.42; bogie(b, -3.2); bogie(b, 3.2);
  b.box(F0, -4.8, 4.8, -1.48, 1.48, -0.3, -0.04, dark, 0, { skip: '' }); b.box(F0, -4.75, 4.75, -1.42, 1.42, -0.04, 0, wood, S.boards, { skip: '' }); for (const s of [-1, 1]) b.box(F0, s * 4.95 - 0.16, s * 4.95 + 0.16, -0.16, 0.16, -0.3, -0.04, dark, 0, { skip: '' });
  for (const s of [-1, 1]) {                                          // low sides, open above; benches along them
    b.box(F0, -4.75, 4.75, s * 1.46 - 0.03, s * 1.46 + 0.03, 0, 0.82, red, S.boards, { skip: '' }); b.box(F0, -4.78, 4.78, s * 1.46 - 0.05, s * 1.46 + 0.05, 0.82, 0.88, cream, 0, { skip: '' }); b.box(F0, -4.5, 4.5, s * 1.2 - 0.22, s * 1.2 + 0.22, 0.4, 0.45, wood, S.boards, { skip: '' }); for (let u = -4.2; u <= 4.21; u += 2.8) b.box(F0, u - 0.03, u + 0.03, s * 1.2 - 0.18, s * 1.2 + 0.18, 0, 0.4, dark, 0);
    for (let i = 0; i <= 4; i++) { const u = -4.7 + i * 2.35; b.box(F0, u - 0.045, u + 0.045, s * 1.46 - 0.045, s * 1.46 + 0.045, 0.82, H, cream, 0, { skip: 'bt' }); }
    b.box(F0, s * 4.75 - 0.03, s * 4.75 + 0.03, -1.46, -0.45, 0, 0.82, red, S.boards, { skip: '' }); b.box(F0, s * 4.75 - 0.03, s * 4.75 + 0.03, 0.45, 1.46, 0, 0.82, red, S.boards, { skip: '' }); b.box(F0, -4.75, 4.75, s * 1.46 - 0.05, s * 1.46 + 0.05, H - 0.12, H, red, 0, { skip: '' });
  }
  for (const [v0, w0, v1, w1] of [[-1.62, H, -0.8, H + 0.17], [-0.8, H + 0.17, 0.8, H + 0.17], [0.8, H + 0.17, 1.62, H]]) { b.face(F0, [[-5, v0, w0 + 0.05], [5, v0, w0 + 0.05], [5, v1, w1 + 0.05], [-5, v1, w1 + 0.05]], '#54585c', 0); b.face(F0, [[-5, v0, w0], [5, v0, w0], [5, v1, w1], [-5, v1, w1]], '#c9b890', S.boards); }
  for (const u of [-2.35, 2.35]) b.box(F0, u - 0.09, u + 0.09, -0.09, 0.09, H + 0.06, H + 0.17, '#ffe9b8', 0, { glow: 0.9, skip: '' }); return b.geometry();
}
function cabinGeometry() {
  const b = createBuilder(), paint = '#c97a22', dark = '#33373b', cream = '#e6dec9', U = 1.35, V = 1.1, H = 2.2; b.box(F0, -U, U, -V, V, -0.1, 0, dark, S.ribs, { skip: '' });
  for (const s of [-1, 1]) { b.box(F0, -U, U, s * V - 0.025, s * V + 0.025, 0, 0.78, paint, 0, { skip: '' }); b.box(F0, s * U - 0.025, s * U + 0.025, -V, V, 0, 0.78, paint, 0, { skip: '' }); b.box(F0, -U, U, s * V - 0.035, s * V + 0.035, 0.78, 0.84, cream, 0, { skip: '' }); b.box(F0, s * U - 0.035, s * U + 0.035, -V, V, 0.78, 0.84, cream, 0, { skip: '' }); b.box(F0, -U, U, s * V - 0.03, s * V + 0.03, H - 0.2, H, paint, 0, { skip: '' }); b.box(F0, s * U - 0.03, s * U + 0.03, -V, V, H - 0.2, H, paint, 0, { skip: '' }); for (const u of [-U, -0.45, 0.45, U]) b.box(F0, u - 0.03, u + 0.03, s * V - 0.03, s * V + 0.03, 0.84, H - 0.2, Math.abs(u) > 1 ? paint : dark, 0, { skip: 'bt' }); }
  b.box(F0, -U - 0.06, U + 0.06, -V - 0.06, V + 0.06, H, H + 0.09, cream, 0, { skip: '' }); b.box(F0, -0.12, 0.12, -0.12, 0.12, H - 0.06, H, '#ffe9b8', 0, { glow: 0.8, skip: '' });
  b.bar(F0, [-0.5, 0, H + 0.05], [0, 0, ROPE.drop - 0.3], 0.1, dark); b.bar(F0, [0.5, 0, H + 0.05], [0, 0, ROPE.drop - 0.3], 0.1, dark); b.box(F0, -0.42, 0.42, -0.08, 0.08, ROPE.drop - 0.32, ROPE.drop - 0.03, dark, 0, { skip: '' }); for (const u of [-0.3, 0.3]) wheel(b, u, 0, ROPE.drop - 0.02, 0.13, 0.05); return b.geometry();
}
function planeGeometry() {
  const b = createBuilder(), white = '#d9d8d2', trim = '#c2591f', dark = '#33373b', V = 0.72;
  b.box(F0, -1.7, 1.55, -V, V, -0.16, 0, white, 0, { skip: '' }); for (const s of [-1, 1]) { b.box(F0, -1.7, 1.55, s * V - 0.025, s * V + 0.025, 0, 0.62, white, 0, { skip: '' }); b.box(F0, -1.7, 1.56, s * V - 0.032, s * V + 0.032, 0.3, 0.42, trim, 0, { skip: '' }); for (const [u, k] of [[-1.7, 0], [-0.62, 0], [0.66, 0.1], [1.5, -0.55]]) b.bar(F0, [u, s * V, 0.6], [u + k, s * V, 1.42], 0.05, white); b.box(F0, -1.7, 1.0, s * V - 0.03, s * V + 0.03, 1.38, 1.48, white, 0, { skip: '' }); }
  b.box(F0, -1.7, 1.0, -V, V, 1.46, 1.5, white, 0, { skip: '' }); b.box(F0, 1.12, 1.3, -V, V, 0.42, 0.68, dark, 0, { skip: '' }); b.bar(F0, [1.5, 0, 0.62], [0.95, 0, 1.44], 0.035, white); for (const v of [-0.36, 0.36]) { b.box(F0, 0.0, 0.42, v - 0.2, v + 0.2, 0.22, 0.32, dark, 0, { skip: '' }); b.box(F0, -0.9, -0.5, v - 0.2, v + 0.2, 0.22, 0.32, dark, 0, { skip: '' }); b.box(F0, -0.98, -0.9, v - 0.2, v + 0.2, 0.3, 0.8, dark, 0, { skip: '' }); }
  const ring = (u, hv, lo, hi) => [[u, -hv, lo], [u, hv, lo], [u, hv, hi], [u, -hv, hi]], skin = (p, q, c) => { for (let i = 0; i < 4; i++) b.face(F0, [p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i]], c, 0); };   // nose and tail: boxes that narrow
  const n0 = ring(1.55, V, -0.16, 0.62), n1 = ring(3.0, 0.42, -0.02, 0.5), t0 = ring(-1.7, V, -0.16, 1.48), t1 = ring(-6.3, 0.12, 0.62, 0.98); skin(n0, n1, trim); b.face(F0, n1, dark); skin(t0, t1, white);
  b.box(F0, -0.75, 1.1, -7.4, 7.4, 1.5, 1.6, white, 0, { skip: '' }); b.box(F0, -0.45, 0.85, -7.35, 7.35, 1.6, 1.68, white, 0); for (const s of [-1, 1]) { b.box(F0, -0.76, 1.11, s * 7.0 - 0.41, s * 7.0 + 0.41, 1.49, 1.61, trim, 0, { skip: '' }); b.bar(F0, [0.55, s * V, -0.05], [0.4, s * 3.7, 1.5], 0.07, white); b.bar(F0, [-0.2, s * V, -0.05], [-0.35, s * 3.7, 1.5], 0.06, white); b.bar(F0, [0.9, s * V, -0.1], [0.95, s * 1.25, -0.8], 0.09, dark); wheel(b, 0.95, s * 1.32, -AIR.floor + 0.33, 0.33, 0.1); }
  b.box(F0, -6.5, -5.4, -2.3, 2.3, 0.86, 0.92, white, 0, { skip: '' }); b.face(F0, [[-6.6, 0, 0.8], [-5.0, 0, 0.9], [-5.9, 0, 2.5], [-6.7, 0, 2.5]], trim); b.bar(F0, [-5.9, 0, 0.7], [-6.1, 0, -0.75], 0.07, dark); wheel(b, -6.1, 0, -AIR.floor + 0.18, 0.18, 0.06); b.tube(F0, 3.0, 0, 0, 0.001, 0.1, 0.1, dark); return b.geometry();
}
function propGeometry() { const b = createBuilder(); b.box(F0, 0, 0.3, -0.11, 0.11, -0.11, 0.11, '#c2591f', 0, { skip: '' }); for (let i = 0; i < 3; i++) { const a = i * 2.094, c = Math.cos(a), s = Math.sin(a), p = (r, t, u) => [u, c * r - s * t, s * r + c * t]; b.face(F0, [p(0.1, -0.09, 0.1), p(1.12, -0.07, 0.13), p(1.12, 0.07, 0.17), p(0.1, 0.09, 0.2)], '#3a3c40'); } return b.geometry(); }

export function create(ctx) {
  const { layout, world, land, light, profiles, state, bus } = ctx, list = createRides(layout, world, profiles, land), ropes = linesOf(layout, world, profiles, land).ropes, group = new THREE.Group(), mat = solidMaterial(light);
  const geo = { engine: engineGeometry(), car: carGeometry(), cabin: cabinGeometry(), plane: planeGeometry(), prop: propGeometry() }, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), T = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), p = {}, q = {};
  const matrix = (o, m = M) => m.compose(T.set(o.x, o.z, -o.y), Q.setFromEuler(E.set(o.pitch * D2R, -o.heading * D2R, -o.roll * D2R)), ONE);
  const level = (o) => { o.pitch = 0; o.roll = 0; return o; };       // a cabin hangs straight down

  // the places where something waits: several rides may start from one
  const places = [];
  for (const ride of list) for (const k of [0, 1]) { const e = ride.ends[k]; if (!e.board) continue; let s = places.find((o) => o.kind === ride.kind && Math.hypot(o.x - e.x, o.y - e.y) < 8); if (!s) places.push(s = { kind: ride.kind, x: e.x, y: e.y, ride, k, go: [], hidden: false }); s.go.push({ ride, back: k === 1 }); }
  const dead = (g) => /junction|halt/.test(g.ride.ends[g.back ? 0 : 1].name) ? 1e6 : 0; for (const s of places) { s.go.sort((a, b) => dead(a) + a.ride.time_s - dead(b) - b.ride.time_s); const h = s.ride.at(s.k ? s.ride.length_m : 0, false).heading * D2R; s.fx = Math.sin(h); s.fy = Math.cos(h); }
  const lines = list.filter((r) => r.kind === 'ropeway').map((ride) => { const n = Math.max(1, Math.round(ride.length_m / CABINS_M)); return { ride, n, s: 0 }; });
  const trains = places.filter((s) => s.kind === 'rail'), planes = places.filter((s) => s.kind === 'air');
  const inst = (g, n) => { const m = new THREE.InstancedMesh(g, mat, Math.max(1, n)); m.count = 0; m.frustumCulled = false; group.add(m); return m; }, engines = inst(geo.engine, trains.length), cars = inst(geo.car, trains.length * 2), cabins = inst(geo.cabin, lines.reduce((t, l) => t + 2 * l.n, 0)), craft = inst(geo.plane, planes.length), props = inst(geo.prop, planes.length);
  const own = {}; for (const [k, g] of [['engine', geo.engine], ['car', geo.car], ['car2', geo.car], ['cabin', geo.cabin], ['plane', geo.plane]]) { const m = own[k] = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.visible = false; group.add(m); }   // the one you ride: its own meshes, so nothing trembles up close
  const show = (m, o) => { matrix(o, m.matrix); m.matrixWorldNeedsUpdate = true; m.visible = true; };

  let on = null, near = null, pick = 0, drawnAt = -9, drawnX = 0, drawnY = 0, told = null;
  // an aircraft throws a shadow on the runway: its wing, its body, its tail
  const runway = layout.sites?.find((s) => s.id === 'runway'), shades = planes.map((s) => { const o = s.ride.at(0, false, q), g = o.z - AIR.floor, C = ([u, v, h]) => [o.x + s.fx * u + s.fy * v, o.y + s.fy * u - s.fx * v, h]; return { s, ...createShadows([[[-0.7, 7.4, 2.7], [1.1, 7.4, 2.7], [-0.7, -7.4, 2.7], [1.1, -7.4, 2.7]], [[3, 0.4, 1.2], [3, -0.4, 1.2], [1, 0.7, 2.6], [1, -0.7, 2.6], [1.5, 0.7, 1], [1.5, -0.7, 1], [-1.7, 0.7, 2.6], [-1.7, -0.7, 2.6], [-1.7, 0.7, 1], [-1.7, -0.7, 1], [-6.3, 0.1, 1.8], [-6.3, -0.1, 1.8]], [[-5.4, 2.3, 2], [-6.5, 2.3, 2], [-5.4, -2.3, 2], [-6.5, -2.3, 2]]].map((P) => ({ site: runway, z: g, pts: P.map(C) })), light) }; });
  for (const h of shades) group.add(h.mesh);
  const waits = (s) => !(on && on.gone.has(s));
  function drawWaiting() {                                            // everything that isn't yours
    let e = 0, c = 0, a = 0, w = 0; const seen = (x, y, far) => (x - state.x) ** 2 + (y - state.y) ** 2 < far * far;
    for (const s of trains) if (waits(s) && seen(s.x, s.y, FAR_M.rail)) { const at = s.k ? s.ride.length_m : 0; engines.setMatrixAt(e++, matrix(s.ride.pose(at + CAR_M, false, q))); cars.setMatrixAt(c++, matrix(s.ride.pose(at, false, q))); cars.setMatrixAt(c++, matrix(s.ride.pose(at - CAR_M, false, q))); }
    for (const s of planes) if (waits(s) && seen(s.x, s.y, FAR_M.air)) { matrix(s.ride.at(0, false, q)); craft.setMatrixAt(a, M); T.set(0, 0.24, -3.0).applyMatrix4(M); M.setPosition(T); props.setMatrixAt(a++, M); }
    for (const l of lines) { const L = l.ride.length_m, step = L / l.n; for (let k = 0; k < 2 * l.n; k++) { if (on?.line === l && k === (on.back ? l.n : 0)) continue; let u = (k * step + l.s) % (2 * L); const back = u >= L; if (back) u -= L; const o = level(l.ride.at(u, back, q)); if (seen(o.x, o.y, FAR_M.ropeway)) cabins.setMatrixAt(w++, matrix(o)); } }
    for (const [m, n] of [[engines, e], [cars, c], [cabins, w], [craft, a], [props, a]]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } drawnAt = state.t; drawnX = state.x; drawnY = state.y;
    for (const h of shades) { h.throwAll(); if (!waits(h.s) || !seen(h.s.x, h.s.y, 1500)) h.mesh.visible = false; }
  }
  function drawOwn() {
    const { ride, back, s } = on, f = back ? ride.length_m - s : s;
    if (ride.kind === 'rail') { show(own.engine, ride.pose(f + CAR_M, false, q)); show(own.car2, ride.pose(f - CAR_M, false, q)); show(own.car, ride.pose(f, false, q)); return own.car; }   // it is pushed back the way it came, so the engine keeps its end
    if (ride.kind === 'ropeway') { show(own.cabin, level(ride.at(s, back, q))); return own.cabin; }
    show(own.plane, ride.at(s, back, q)); return own.plane;           // its propeller turns too fast to see
  }
  const stale = () => state.t - drawnAt > 1 || state.t < drawnAt || (state.x - drawnX) ** 2 + (state.y - drawnY) ** 2 > 40000;   // or somebody has been set down elsewhere
  const eye = new THREE.Vector3();
  function sit() {                                                    // the player goes where the seat goes
    const { ride, back, s } = on, m = drawOwn(), a = SEAT[ride.kind], h = ride.at(s, back, p).heading, u = ride.kind === 'rail' && back ? -a.u : a.u; eye.set(a.v, a.up, -u).applyMatrix4(m.matrix); state.x = eye.x; state.y = -eye.z; state.z = eye.y - a.up; state.eye = a.up;
    let d = h - on.heading; d -= 360 * Math.round(d / 360); on.heading = h; if (d) { state.yaw = ((state.yaw + d) % 360 + 360) % 360; ctx.input?.look?.(state.yaw, state.pitch); }
    const r = state.riding; r.s = s; r.left_s = Math.max(0, ride.time_s - on.t);
  }
  function board(id, fromEnd = 0) {
    const ride = list.find((r) => r.id === id), back = !!fromEnd && fromEnd !== 'a'; if (!ride || !ride.ends[back ? 1 : 0].board) return false; if (on) leave(false);
    const gone = new Set(); if (ride.kind !== 'ropeway') for (const s of ride.kind === 'rail' ? trains : planes) for (let u = 0; u <= ride.length_m + 20; u += 20) { const o = ride.at(u, false, q); if ((o.x - s.x) ** 2 + (o.y - s.y) ** 2 < 900) { gone.add(s); break; } }   // no train stands in your way, and none is left where yours was
    on = { ride, back, t: 0, s: 0, gone, eye: state.riding ? 1.7 : state.eye, heading: ride.at(0, back, p).heading, line: lines.find((l) => l.ride === ride) ?? null, base: 0 };
    state.riding = { id: ride.id, name: ride.name, kind: ride.kind, to: ride.ends[back ? 0 : 1].name, s: 0, length_m: ride.length_m, time_s: ride.time_s, left_s: ride.time_s, speed: ride.speed }; state.moving = false; state.speed = 0;
    tell(null); near = null; sit(); drawWaiting(); return true;
  }
  function leave(arrived = true) {                                    // off at the end (arrived), or put somewhere else by somebody
    const { ride, back, line } = on, end = ride.ends[back ? 0 : 1]; for (const m of Object.values(own)) m.visible = false; if (line) line.s = 0; state.eye = on.eye; on = null;
    if (arrived) { const { x, y } = end.stand, yaw = state.yaw, pitch = state.pitch; if (ctx.walk) ctx.walk.teleport(x, y, yaw, pitch, 'ride'); state.riding = null; } drawWaiting(); told = null; near = null;
  }
  function tell(text) { if (text === told) return; told = text; bus.emit('prompt', text ? { text } : null); }
  const words = (g, n, i) => { const to = g.ride.ends[g.back ? 0 : 1].name, t = timeText(g.ride.time_s), more = n > 1 ? `. Q: another way (${i + 1} of ${n})` : ''; return (g.ride.kind === 'air' ? `E: fly ${g.ride.home ? `${the(g.ride.name)}, back to ${the(to)}` : `${the(g.ride.name)} to ${the(to)}`}, ${t}` : `E: ride ${the(g.ride.name)} to ${the(to)}, ${t}`) + more; };
  function look() {                                                   // is something waiting within reach?
    let best = null, bd = NEAR_M; for (const s of places) { const dx = state.x - s.x, dy = state.y - s.y; if (dx * dx + dy * dy > 1600) continue; let u = dx * s.fx + dy * s.fy; const v = dx * s.fy - dy * s.fx, half = s.kind === 'rail' ? TRAIN_HALF_M : s.kind === 'air' ? 3 : 1; u = Math.max(0, Math.abs(u) - half); const d = Math.sqrt(u * u + v * v); if (d < bd) { bd = d; best = s; } }
    if (best !== near) { near = best; pick = 0; } tell(near ? words(near.go[pick], near.go.length, pick) : null);
  }
  const off = bus.on('key', (k) => {
    const code = typeof k === 'string' ? k : k?.code; if (state.panel) return;
    if (code === 'KeyE') { if (on) leave(); else if (near) { const g = near.go[pick]; board(g.ride.id, g.back ? 1 : 0); } } else if (code === 'KeyQ' && !on && near?.go.length > 1) { pick = (pick + 1) % near.go.length; look(); }
  });
  drawWaiting();
  return {
    object: group, list, places, board, leave: () => { if (on) leave(); }, get riding() { return on?.ride ?? null; },
    update() {
      if (on && !state.riding) leave(false);                         // somebody else set the player down
      if (on) { on.t += state.dt; const T1 = on.ride.time_s; on.s = on.ride.travelled(on.t); if (on.line) { on.line.s = on.s; drawWaiting(); } else if (stale()) drawWaiting(); sit(); if (on.t >= T1) leave(); } else { look(); if (stale()) drawWaiting(); }
    },
    settled: () => true,
    dispose() { off(); for (const h of shades) h.dispose(); for (const g of Object.values(geo)) g.dispose(); for (const m of [engines, cars, cabins, craft, props]) m.dispose(); mat.dispose(); },
  };
}
