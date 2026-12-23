// Everything of the game that is drawn: what is built, the machines and their goods, frost and glow, smoke and steam, the ghost of what is being placed, the visor.
// The shapes are merged into four meshes (what is built · machines and belts · what moves · stores, heaps, crates, the board) and built again only when something
// has changed. What changes all the time, temperatures and speeds, goes to the shaders in one small table: a row for outdoors, one for each room, two for each machine.
import * as THREE from '../../vendor/three.module.js';
import { M, S, createShape, frame } from './looks-shape.js';
import { boxOf, piece, posts } from './looks-parts.js';
import { belt, beltPoints, board, crates, heapOf, machine, standOf, store } from './looks-machines.js';
import { LAMPS, TABLE, ghostPaint, paint, poolPaint } from './looks-paint.js';
import { createAir } from './looks-air.js';
import { createVisor } from './looks-visor.js';
export { VISOR, RAMP, rampAt, rampColour, rampCss } from './looks-ramp.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, WARM = [1, 0.74, 0.42], EMBER = [1, 0.4, 0.11], cellKey = (i, j, k) => ((i + 8192) * 16384 + j + 8192) * 128 + k + 32, OPENS = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 };
const PACE = { press: 0.42, crusher: 0.9, assembler: 0.2, bloomery: 0.45 };                                       // rounds a second at full speed
const SKIN = { bloomery: 230, kiln: 150, stove: 210, press: 26, crusher: 18, assembler: 8 };                      // how much warmer than the air round it a machine gets at work, °C: for the visor
const SMOKE = { bloomery: { rate: 3.6, white: 0.16, thick: 0.62, size: 0.3, hot: 240 }, kiln: { rate: 3, white: 0.42, thick: 0.5, size: 0.26, hot: 160 }, stove: { rate: 1.6, white: 0.55, thick: 0.34, size: 0.14, hot: 120 } };

// What stands, in a form that's quick to ask: faces, the row of the room a cell belongs to, whether there's a roof over it
export function viewOf(G, N, land, rooms = []) {
  const faces = new Map(), cells = new Map(), tops = new Map(), zs = new Map(G.frames.map((f) => [f.id, f.z])), of = (m, key) => { let o = m.get(key); if (!o) m.set(key, o = new Map()); return o; };
  for (const open of [false, true]) for (const p of G.pieces) {
    if (!!OPENS[p.type] !== open || p.type === 'stairs') continue; const m = of(faces, p.frame + p.dir), t = p.dir === 'z' ? of(tops, p.frame) : null;
    for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) { const i = p.dir === 'x' ? p.i : p.i + a, j = p.dir === 'x' ? p.j + a : p.dir === 'y' ? p.j : p.j + b, k = p.dir === 'z' ? p.k : p.k + b; m.set(cellKey(i, j, k), p); if (t) { const c = cellKey(i, j, 0); if (!(t.get(c) >= p.k)) t.set(c, p.k); } }
  }
  rooms.forEach((r, n) => { const m = of(cells, r.frame), C = r.cells; for (let q = 0; q < C.length; q += 3) m.set(cellKey(C[q], C[q + 1], C[q + 2]), n + 1); });
  const height = new Map(), ground = (x, y) => { const key = x * 65536 + y; let h = height.get(key); if (h === undefined) height.set(key, h = land.height(x, y)); return h; };
  return {
    N, rooms, z: (f) => zs.get(f) ?? 0, land: ground, face: (f, dir, i, j, k) => faces.get(f + dir)?.get(cellKey(i, j, k)), room: (f, i, j, k) => cells.get(f)?.get(cellKey(i, j, k)) ?? 0, covered: (f, i, j, k) => (tops.get(f)?.get(cellKey(i, j, 0)) ?? -99) > k,
    roomAt(x, y, z) { for (const [f, m] of cells) { const n = m.get(cellKey(Math.floor(x), Math.floor(y), Math.floor(z - (zs.get(f) ?? 0) + 1e-6))); if (n) return n; } return 0; },
    roofOver(x, y, z) { let best = null; for (const [f, t] of tops) { const k = t.get(cellKey(Math.floor(x), Math.floor(y), 0)), c = k === undefined ? null : (zs.get(f) ?? 0) + k; if (c !== null && c > z - 0.5 && (best === null || c > best)) best = c; } return best; },
  };
}

export function createLooks(ctx, game) {
  const { light, land } = ctx, U = light.U, { N } = game, P = paint(light), rows = P.rows, object = new THREE.Group(), first = game.G.stores?.[0] ?? { i: Math.floor(ctx.state?.x ?? 0), j: Math.floor(ctx.state?.y ?? 0), z: 0 }, ox = first.i, oy = first.j, oz = Math.round(first.z ?? 0); object.name = 'looks';
  const mesh = (material, name) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), material); m.position.set(ox, oz, -oy); m.name = name; m.updateMatrix(); m.matrixAutoUpdate = false; m.userData.parts = [{ far: Infinity, end: Infinity }]; m.visible = false; object.add(m); return m; };
  const built = mesh(P.still, 'built'), works = mesh(P.still, 'works'), stuff = mesh(P.still, 'stuff'), moving = mesh(P.moving, 'moving'), ghostMat = ghostPaint(light), ghost = mesh(ghostMat, 'ghost'), markMat = ghostPaint(light), mark = mesh(markMat, 'mark'); ghost.renderOrder = mark.renderOrder = 1600; markMat.depthTest = false; markMat.uniforms.uTint.value.setRGB(1, 0.72, 0.18);
  const pools = mesh(poolPaint(light, P.table), 'pools'); pools.renderOrder = 1400; const air = createAir(light, P.U.uVisor), visor = createVisor(ctx, P.U); object.add(air.mesh, visor.sky);
  const ITEM = { position: 3, aN: 4, aC: 4, aH: 4, aU: 2, aM: 4, aX: 4 }, NORMAL = { aN: 1, aC: 1 };
  function fill(m, shape) {                                           // the old numbers go first, or the GPU would keep them
    const g = m.geometry, d = shape.done(); g.dispose(); m.visible = shape.triangles > 0; for (const name of Object.keys(ITEM)) if (d[name]) g.setAttribute(name, new THREE.BufferAttribute(m.visible ? d[name] : new d[name].constructor(ITEM[name] * 3), ITEM[name], !!NORMAL[name])); g.setIndex(new THREE.BufferAttribute(m.visible ? d.index : new Uint16Array([0, 1, 2]), 1)); g.computeBoundingSphere();
    m.userData.parts[0].far = m.visible ? Infinity : -1; const s = ctx.parts?.shadow, q = s?.others?.get(m); if (q) { const c = g.boundingSphere; q.x = c.center.x + ox; q.z = c.center.z - oy; q.r = c.radius; q.mesh.visible = m.visible; } if (q) for (const map of s.maps ?? []) map.old = true;
  }
  // what throws a shadow goes on the list of the walk's buildings; the shadow's part takes it from there
  const casts = ctx.parts?.blocks?.meshes ?? null; if (casts) casts.push(built, works, stuff);

  // ---- building the shapes ----
  let view = null, seen = { build: NaN, sim: NaN, rooms: null, G: null, stuff: '' }, plants = [], lights = [], vents = [], rowOf = new Map(), beltRows = [], lookT = 0, lastBuild = 0;
  function rebuild() {
    const t0 = globalThis.performance?.now?.() ?? 0, { G, sim } = game, rooms = sim?.rooms ?? [], s = createShape(ox, oy, oz), w = createShape(ox, oy, oz), m = createShape(ox, oy, oz, true); view = viewOf(G, N, land, rooms); lights = []; vents = []; const old = new Map(plants.map((q) => [q.id, q])); plants = []; beltRows = []; let row = rooms.length + 1;
    for (const p of G.pieces) piece(s, p, view); posts(s, G.pieces, view);
    for (const q of G.machines) {
      if (row + 2 >= TABLE) break; const F = standOf(q), room = view.roomAt(F.x, F.y, q.z + 0.5), flags = room ? 2 : view.roofOver(F.x, F.y, q.z + 0.5) !== null ? 4 : 0, out = machine(w, m, q, view, { air: row, hot: row + 1 }, flags), was = old.get(q.id);
      const o = { id: q.id, q, row, room, x: F.x, y: F.y, flues: out.flues, fire: was?.fire ?? (q.v > 0 ? 1 : 0), skin: was?.skin ?? (q.temp ?? 0), phase: was?.phase ?? 0, src: out.flues.map((f, i) => was?.src?.[i] ? Object.assign(was.src[i], { x: f.x, y: f.y, z: f.z }) : { x: f.x, y: f.y, z: f.z, wide: f.r * 0.7 }) }; plants.push(o); row += 2;
      for (const f of out.fires) lights.push({ ...f, room, plant: o, colour: EMBER });
    }
    for (const b of G.belts ?? []) { if (row >= TABLE) break; belt(w, m, b, N.ITEMS[b.from.item], view, row); beltRows.push({ b, row: row++, phase: 0 }); }
    lanterns(s, rooms);
    for (const p of G.pieces) if (OPENS[p.type] && p.open) { const z = view.z(p.frame) + p.k, a = view.room(p.frame, p.i, p.j, p.k), b = p.dir === 'x' ? view.room(p.frame, p.i - 1, p.j, p.k) : p.dir === 'y' ? view.room(p.frame, p.i, p.j - 1, p.k) : view.room(p.frame, p.i, p.j, p.k - 1); if (!a === !b) continue; const out = a ? -1 : 1, X = p.dir === 'x', Y = p.dir === 'y'; vents.push({ room: a || b, m2: N.PIECES[p.type]?.m2 ?? 1, roof: !X && !Y, x: X ? p.i + out * 0.2 : p.i + p.w / 2, y: Y ? p.j + out * 0.2 : p.j + (X ? p.w : p.h) / 2, z: X || Y ? z + p.h - 0.25 : z + 0.4, wide: Math.min(1.4, p.w * 0.42), vx: X ? out * 0.7 : 0, vy: Y ? out * 0.7 : 0 }); }
    yardLamps(s, G); spill(); fill(built, s); fill(works, w); fill(moving, m); seen.build = game.build?.version; seen.sim = sim?.version; seen.rooms = sim?.rooms ?? null; seen.G = G; lastBuild = (globalThis.performance?.now?.() ?? 0) - t0;
  }
  // A lantern for every eight metres or so of a closed room, under its ceiling: without one a shut hut would be black
  function lanterns(s, rooms) {
    rooms.forEach((r, n) => {
      const C = r.cells; let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9; for (let q = 0; q < C.length; q += 3) { i0 = Math.min(i0, C[q]); i1 = Math.max(i1, C[q] + 1); j0 = Math.min(j0, C[q + 1]); j1 = Math.max(j1, C[q + 1] + 1); }
      const nx = Math.max(1, Math.round((i1 - i0) / 8)), ny = Math.max(1, Math.round((j1 - j0) / 8)), base = view.z(r.frame); if (nx * ny > 24) return;
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
        const x = i0 + (i1 - i0) * (a + 0.5) / nx, y = j0 + (j1 - j0) * (b + 0.5) / ny; let top = -99; for (let q = 0; q < C.length; q += 3) if (C[q] === Math.floor(x) && C[q + 1] === Math.floor(y)) top = Math.max(top, C[q + 2] + 1); if (top < -90) continue;
        const high = top >= 4 ? 0.9 : 0.35, L = frame(x, y, base + top - high), g = [1, 0.8, 0.5]; s.heat(n + 1, n + 1, 0, 2); s.bar(L, [0, 0, 0.14], [0, 0, high - 0.03], 0.02, '#26282a'); s.turned(L, 0, 0, [[-0.13, 0.075], [0.07, 0.075]], '#ffd9a0', S.plain, 8, { glow: 0.95, cap: false }); s.turned(L, 0, 0, [[0.07, 0.12], [0.16, 0.03]], '#2f3234', S.steel, 8); s.turned(L, 0, 0, [[-0.17, 0.09], [-0.13, 0.09]], '#2f3234', S.steel, 8);
        lights.push({ x, y, z: base + top - high - 0.02, room: n + 1, colour: WARM, size: 0.62 + 0.05 * top, reach: 6.5 + 0.6 * top });
      }
    });
    s.heat();
  }
  // Out in the yard a lantern hangs by the board and by each store; they're lit from dusk on
  function yardLamps(s, G) { for (const [q, up] of [[G.board, 2.62], ...G.stores.map((q) => [q, 2.1])]) { if (!q) continue; const a = stand(q), L = frame(a.x, a.y, a.z + up, a.heading), b = q === G.board ? 0.32 : 1.05, x = L.x + b * L.s, y = L.y + b * L.c; s.heat(0); if (q === G.board) s.bar(L, [0, 0, 0.02], [0, b, 0.02], 0.035, '#26282a'); s.turned(L, 0, b, [[-0.27, 0.06], [-0.09, 0.06]], '#ffd9a0', S.plain, 8, { glow: 0.9, cap: false }); s.turned(L, 0, b, [[-0.09, 0.1], [-0.01, 0.02]], '#2f3234', S.steel, 8); lights.push({ x, y, z: a.z + up - 0.2, room: view.roomAt(x, y, a.z + 0.5), colour: WARM, size: 0.8, reach: 5, night: true }); } }
  // What fires, lanterns and open doors throw on the ground outside by night
  function spill() {
    const pos = [], at = [], tint = [], rows_ = [], idx = [], n = 8, patch = (x, y, r, strength, [cr, cg, cb], row, long = 1, dx = 0, dy = 1) => { const o = pos.length / 3; for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) { const u = a / n * 2 - 1, v = b / n * 2 - 1, X = x + (u * dy + v * dx * long) * r, Y = y + (-u * dx + v * dy * long) * r; pos.push(X - ox, land.height(X, Y) + 0.05 - oz, oy - Y); at.push(u, v, strength); tint.push(cr, cg, cb); rows_.push(row); if (a < n && b < n) { const q = o + a * (n + 1) + b; idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); } } };
    for (const l of lights) if (!l.room && l.z - land.height(l.x, l.y) < 3.2) patch(l.x, l.y, l.reach * 0.62, 0.34 * l.size, l.colour, l.plant ? l.plant.row + 1 : 0);
    for (const o of vents) if (!o.roof && o.m2 > 1.5) { const l = Math.hypot(o.vx, o.vy) || 1, dx = o.vx / l, dy = o.vy / l, r = 1 + o.wide; patch(o.x + dx * r * 0.7, o.y + dy * r * 0.7, r * 1.15, 0.36, WARM, 0, 1.6, dx, dy); }
    const g = pools.geometry; g.dispose(); pools.visible = idx.length > 0; if (!pools.visible) return; const put = (name, a, k) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, k)); put('position', pos, 3); put('aP', at, 3); put('aTint', tint, 3); put('aRow', rows_, 1); g.setIndex(idx); g.computeBoundingSphere();
  }
  // Stores, heaps, crates, the board: their own mesh, for they change with every batch. Built again only when the change can be seen
  const stand = (q) => q && { x: q.i + q.w / 2, y: q.j + q.d / 2, z: q.z, heading: (q.turn ?? 0) * 90 }, step = (kg) => Math.round(Math.sqrt(Math.max(0, kg)) / 2);
  const stuffKey = (G) => `${G.stores.map((s) => `${s.id}:${s.i},${s.j},${s.turn}:${Object.entries(s.goods).map(([id, n]) => id + step(n * (N.ITEMS[id]?.kg ?? 1))).join()}`).join(';')}|${G.heaps.map((h) => `${h.id}:${step(h.n)}`).join()}|${Object.entries(G.crates ?? {}).join()}|${seen.sim}|${seen.build}`;
  function restock(key) {
    const { G } = game, s = createShape(ox, oy, oz); seen.stuff = key;
    for (const q of G.stores) { const F = standOf(q), room = view.roomAt(F.x, F.y, q.z + 0.5); store(s, q, view, N.ITEMS, room, room ? 2 : view.roofOver(F.x, F.y, q.z + 1) !== null ? 4 : 0); }
    for (const h of G.heaps) heapOf(s, h, N.ITEMS[h.item], view); const yard = stand(G.yard), sign = stand(G.board); if (yard) crates(s, yard, Object.entries(G.crates ?? {}).flatMap(([kind, n]) => Array(Math.max(0, n | 0)).fill(kind)), view); if (sign) board(s, sign, view); fill(stuff, s);
  }

  // ---- every frame ----
  const put = (row, a, b, c, d) => { const o = row * 4; if (o + 3 < rows.length) { rows[o] = a; rows[o + 1] = b; rows[o + 2] = c; rows[o + 3] = d; } }, sources = [], near = [];
  function table(dt) {
    const { G, sim } = game, To = sim?.outside ?? 0, rooms = view.rooms, rate = Math.min(3, G.rate ?? 1); put(0, To, 0, 0, 0);
    rooms.forEach((r, n) => { let T = To; try { T = sim.heat?.T?.(r.id) ?? sim.tempAt?.(r.cells[0] + 0.5, r.cells[1] + 0.5, view.z(r.frame) + r.cells[2] + 0.5) ?? To; } catch { /* the rooms are being worked out again */ } put(n + 1, Number.isFinite(T) ? T : To, 0, 0, n + 1); });
    for (const o of plants) {
      const q = o.q, v = q.v > 0 ? q.v : 0, T = o.room ? rows[o.room * 4] : To, goal = v > 0.01 ? 1 : 0; o.fire += (goal - o.fire) * Math.min(1, dt / (goal ? 2.5 : 9)); if (o.fire < 0.002) o.fire = 0; o.skin += (T + (SKIN[q.kind] ?? 10) * (0.25 + 0.75 * v) * (v > 0 ? 1 : 0) - o.skin) * Math.min(1, dt / (o.skin > T + 5 ? 14 : 6)); if (!Number.isFinite(o.skin)) o.skin = T; o.phase = (o.phase + dt * v * rate * (PACE[q.kind] ?? 0.3)) % 4096;
      put(o.row, T, v, o.phase, o.room); put(o.row + 1, o.skin, v, o.phase, SMOKE[q.kind] ? o.fire : 0);
    }
    for (const o of beltRows) { const on = o.b.on ?? o.b.m > 0; o.phase = (o.phase + (on ? dt * rate * 1.35 : 0)) % 4096; put(o.row, To, on || o.b.m > 0.5 ? 1 : 0, o.phase, 0); } P.table.needsUpdate = true;
  }
  function shine(state) {                                             // the lamps and fires nearest to the eye
    const X = state.x, Y = state.y; near.length = 0; for (const l of lights) { const k = l.plant ? l.plant.fire : 1; if (k < 0.02) continue; l.power = l.size * k * (l.night ? Math.max(U.uNight.value, 1 - U.uDay.value) : 1); if (l.power < 0.02) continue; l.far = (l.x - X) ** 2 + (l.y - Y) ** 2; if (l.far < 8100) near.push(l); } near.sort((a, b) => a.far - b.far); const n = Math.min(LAMPS, near.length); P.U.uLamps.value = n;
    for (let i = 0; i < n; i++) { const l = near[i], f = l.plant ? 0.9 + 0.1 * Math.sin(state.t * 9 + l.x * 3) * Math.sin(state.t * 5.3 + l.y) : 1, k = l.power * f; P.U.uLampAt.value[i].set(l.x, l.z, -l.y, l.reach); P.U.uLampCol.value[i].set(l.colour[0] * k, l.colour[1] * k, l.colour[2] * k, l.room); }
  }
  function smoke(state, dt) {
    sources.length = 0; const To = rows[0]; let load = 0;
    for (const o of plants) { const K = SMOKE[o.q.kind]; if (!K || o.fire < 0.05 || (o.x - state.x) ** 2 + (o.y - state.y) ** 2 > 250000) continue; for (const p of o.src) { Object.assign(p, { rate: K.rate * o.fire, up: 1.9, size: K.size, white: K.white, thick: K.thick * (0.4 + 0.6 * o.fire), life: 7.5, widen: 0.62, hot: To + (K.hot - To) * o.fire, cool: 1.7 }); sources.push(p); load += p.rate * 7.5; } }
    for (const p of vents) { const T = rows[p.room * 4], d = T - To; if (d < 14 || To > 12 || (p.x - state.x) ** 2 + (p.y - state.y) ** 2 > 40000) continue; const k = clamp((d - 10) / 50, 0.1, 1); p.rate = (1.6 + 3.4 * k) * Math.min(2, Math.sqrt(p.m2)); p.up = p.roof ? 1.2 + 1.2 * k : 0.55 + 0.5 * k; p.size = p.roof ? 0.42 : 0.3; p.white = 1; p.thick = 0.16 + 0.3 * k; p.life = 4.2; p.widen = 0.7; p.hot = T; p.cool = 2.6; sources.push(p); load += p.rate * 4.2; }
    if (load > 380) for (const p of sources) p.rate *= 380 / load; air.update(dt, sources, light.U.uWind.value, To);
  }
  // Boxes as bars along their edges, and what is being placed as a pale solid
  const edges = (s, [x0, y0, z0, x1, y1, z1], t = 0.045) => { const O = frame(0, 0, 0), c = '#ffffff', X = [x0, x1], Y = [y0, y1], Z = [z0, z1]; for (const y of Y) for (const z of Z) s.bar(O, [x0, y, z], [x1, y, z], t, c); for (const x of X) for (const z of Z) s.bar(O, [x, y0, z], [x, y1, z], t, c); for (const x of X) for (const y of Y) s.bar(O, [x, y, z0], [x, y, z1], t, c); };
  const boxes = (q) => [q.i, q.j, q.z, q.i + q.w, q.j + q.d, q.z + q.h], solid = (s, from, a) => { const d = s.done(); for (let i = 0; i < d.aC.length / 4; i++) d.aC[i * 4 + 3] = i < from ? a : 255; return { ...s, done: () => d }; };
  let ghostKey = '', markKey = '';
  function preview() {
    const { tool, G } = game, plan = tool?.on ? tool.ghost : null, take = tool?.taking && game.look && ['piece', 'machine', 'store'].includes(game.look.kind) ? game.look : null; if (!plan && !take) { if (ghostKey) { ghostKey = ''; ghost.visible = false; } return; }
    const off = !!plan?.taking && !plan.why; let key; if (plan) { key = plan.ok ? 'y' : off ? 't' : 'n'; for (const p of plan.pieces ?? []) key += `|${p.type},${p.mat},${p.frame},${p.dir},${p.i},${p.j},${p.k},${p.w},${p.h}`; const q = plan.machine ?? plan.store; if (q) key += `|${q.kind ?? 'store'},${q.i},${q.j},${q.z},${q.turn}`; if (plan.belt) key += `|${plan.belt.line?.map((p) => p.map((v) => v.toFixed(1))).join()}`; key += `|${plan.z ?? plan.frame?.z ?? ''}`; } else key = `x${take.kind}${take.id}|${seen.build}|${seen.sim}`;
    if (key === ghostKey) return; ghostKey = key; const s = createShape(ox, oy, oz), list = plan ? plan.pieces ?? [] : take.kind === 'piece' ? G.pieces.filter((p) => p.id === take.id) : [], zs = new Map(G.frames.map((f) => [f.id, f.z]));
    const zOf = (p) => zs.get(p.frame) ?? p.z ?? plan?.z ?? plan?.frame?.z ?? plan?.frames?.find?.((f) => f.id === p.frame)?.z ?? (land.height(p.i + 0.5, p.j + 0.5) + 0.15), v = { ...viewOf({ frames: [], pieces: list.map((p) => ({ ...p, frame: p.frame ?? 'new' })) }, N, land), z: () => zOf(list[0] ?? {}) };
    if (plan) { for (const p of list) piece(s, { ...p, frame: p.frame ?? 'new' }, v); const q = plan.machine, b = plan.store; if (q) { const m = createShape(ox, oy, oz); machine(s, { ...s, move() {}, heat() {} }, q, { ...v, roofOver: view.roofOver }); void m; } if (b) store(s, { ...b, goods: {} }, v, N.ITEMS); if (long(plan.belt) > 0.5) belt(s, { ...s, move() {}, heat() {} }, plan.belt, N.ITEMS[plan.belt.item], v); }
    const from = s.corners; for (const p of list) edges(s, boxOf(p, zOf(p))); const one = plan ? plan.machine ?? plan.store : take.kind === 'machine' ? G.machines.find((q) => q.id === take.id) : take.kind === 'store' ? G.stores.find((q) => q.id === take.id) : null; if (one) { edges(s, boxes(one)); if (plan?.machine) front(s, one); } if (plan?.belt?.line?.length) way(s, plan.belt);
    ghostMat.uniforms.uTint.value.setRGB(...(plan?.ok ? [0.72, 0.88, 1] : [1, 0.2, 0.14])); ghostMat.uniforms.uBad.value = plan && !plan.ok && !off ? 1 : 0;   // stripes: it can't be. Plain red: it will be taken down
    fill(ghost, solid(s, from, 74));
  }
  // a belt: a line along each edge of it; only one end so far: a square on the ground there
  const long = (b) => (b?.line ?? []).reduce((m, p, i, l) => m + (i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
  function way(s, b) {
    const [x, y] = b.line[0], W = frame(0, 0, 0), at = (px, py) => { const z = land.height(px, py); edges(s, [px - 0.6, py - 0.6, z, px + 0.6, py + 0.6, z + 0.5]); }; at(x, y); if (long(b) <= 0.5) return; const P = beltPoints(b.line, view);
    for (let i = 1; i < P.length; i++) { const [a, c] = [P[i - 1], P[i]], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / l * 0.4, ny = (c[0] - a[0]) / l * 0.4; for (const k of [-1, 1]) s.bar(W, [a[0] + k * nx, a[1] + k * ny, a[2] + 0.12], [c[0] + k * nx, c[1] + k * ny, c[2] + 0.12], 0.07, '#ffffff'); } at(...b.line[b.line.length - 1]);
  }
  // an arrow on the ground before a machine's front
  const front = (s, q) => { const G = standOf(q), d = ((q.turn ?? 0) % 2 ? q.w : q.d) / 2; s.bar(G, [0, d + 0.1, 0.06], [0, d + 0.75, 0.06], 0.05, '#ffffff'); for (const a of [-0.22, 0.22]) s.bar(G, [a, d + 0.5, 0.06], [0, d + 0.78, 0.06], 0.05, '#ffffff'); };
  function hole(state) {                                              // where a box isn't closed: the edge of the gap, seen through walls too
    const h = game.sim?.hole ?? null, key = h ? `${h.x},${h.y},${h.z},${h.w},${h.h}` : ''; if (key !== markKey) { markKey = key; if (!h) mark.visible = false; else { const s = createShape(ox, oy, oz), a = h.w / 2, b = h.h / 2, t = 0.04, dir = h.dir ?? (/roof|ceiling|floor/.test(h.text ?? '') ? 'z' : /east|west/.test(h.text ?? '') ? 'x' : 'y'); edges(s, dir === 'z' ? [h.x - a, h.y - b, h.z - t, h.x + a, h.y + b, h.z + t] : dir === 'x' ? [h.x - t, h.y - a, h.z - b, h.x + t, h.y + a, h.z + b] : [h.x - a, h.y - t, h.z - b, h.x + a, h.y + t, h.z + b], 0.07); fill(mark, solid(s, 0, 0)); } }
    if (mark.visible) markMat.uniforms.uTint.value.setRGB(1, 0.72, 0.18).multiplyScalar(0.75 + 0.25 * Math.sin(state.t * 4));
  }
  rebuild(); restock(stuffKey(game.G));
  return {
    object, visor, air, meshes: { built, works, stuff, moving, ghost, mark, pools }, get view() { return view; }, get lastBuild() { return lastBuild; }, get lights() { return lights; }, get plants() { return plants; }, uniforms: P.U, rows,
    update(state) {
      const { G, sim, build } = game, dt = clamp(state.dt ?? 0, 0, 0.1); if (seen.G !== G || (build && build.version !== seen.build) || (sim && (sim.version !== seen.sim || sim.rooms !== seen.rooms))) rebuild();
      lookT -= dt; if (lookT <= 0 || seen.stuffAt !== seen.sim) { lookT = 0.5; seen.stuffAt = seen.sim; const key = stuffKey(G); if (key !== seen.stuff) restock(key); }
      table(dt); shine(state); visor.set(!!game.visor, rows[0]); smoke(state, dt); preview(); hole(state); if (pools.geometry.index) pools.visible = !game.visor && U.uDay.value < 0.98;
    },
    after() {},                                                       // nothing to do: the visor hangs on the scene's own hooks
    settled: () => true,
    dispose() {
      visor.dispose(); air.dispose(); const s = ctx.parts?.shadow; for (const m of [built, works, stuff]) { const k = casts?.indexOf(m) ?? -1; if (k >= 0) casts.splice(k, 1); const q = s?.others?.get(m); if (q) { q.mesh.removeFromParent(); s.others.delete(m); for (const map of s.maps ?? []) map.old = true; } }
      for (const m of [built, works, stuff, moving, ghost, mark, pools]) m.geometry.dispose(); pools.material.dispose(); P.dispose(); ghostMat.dispose(); markMat.dispose(); object.removeFromParent();
    },
  };
}
