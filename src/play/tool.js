// Build mode: what the crosshair means. It turns where you look into a place on the grid, asks build.plan what would come of it
// and shows that as the ghost; a click begins it, ends it or takes something down. Pure: no DOM, no three.js, no clock.
import { REACH_M, isOpening, vec } from './build.js';

const EYE_M = 1.7, BY_EYE = 1.3 * Math.PI / 180, BY_FOOT = 0.62, LID_EYE = 2.2 * Math.PI / 180, LID_FOOT = 1.05, STOPS = 1e-6;   // a corner takes the aim from this far off: by eye, in radians, or on the ground, in metres
const HOW = { foundation: 'rectangle', wall: 'rectangle', floor: 'rectangle', roof: 'rectangle', belt: 'line' }, TURNS = 4, LEVELS = [-6, 24];
const SKINS = new Set(['wall', 'floor', 'roof']);                     // pieces that come in wall materials

export function createTool({ G, N, build, sim = null, land }) {
  let eye = null, look = null, start = null, sig = '', aimed = null;
  const tool = {
    on: false, id: null, mat: 'timber', height: 4, level: 0, turned: 0, ghost: null, first: null, taking: false,
    list, pick, nextMat, turn, lift, take, cancel, aim, click,
  };

  // ---- the list ----
  const mats = (id) => (SKINS.has(id) ? Object.keys(N.WALLS).filter((m) => N.WALLS[m].era <= G.era) : ['timber']);
  const each = (cost) => Object.keys(cost).map((k) => { const n = cost[k], I = N.ITEMS[k], name = (I?.name ?? k).toLowerCase(); return I?.count ? `${n} ${n === 1 || /(copper|wire)$/.test(name) ? name : `${name}s`}` : `${n} kg ${name}`; }).join(', ');
  function list() {
    const out = [], have = (o) => o.era <= G.era; let n = 0;
    for (const id in N.PIECES) if (have(N.PIECES[id])) out.push({ id, name: N.PIECES[id].name, group: 'piece', key: String(++n), how: HOW[id] ?? 'spot', mats: mats(id), cost: SKINS.has(id) ? `${each(N.WALLS[tool.mat].cost)} a m²` : id === 'stairs' ? `${each(N.PIECES[id].cost)} a metre up` : each(N.PIECES[id].cost), count: 0 });
    n = 0; for (const id in N.MACHINES) if (have(N.MACHINES[id])) out.push({ id, name: N.MACHINES[id].name, group: 'machine', key: String(++n), how: 'spot', mats: [], cost: each(N.MACHINES[id].cost), count: G.crates?.[id] ?? 0 });
    out.push({ id: 'store', name: N.STORE.name, group: 'machine', key: String(++n), how: 'spot', mats: [], cost: each(N.STORE.cost), count: 0 }, { id: 'belt', name: N.BELT.name, group: 'machine', key: String(++n), how: 'line', mats: [], cost: `${each(N.BELT.cost_m)} a metre`, count: 0 });
    return out;
  }

  // ---- choosing ----
  const again = () => { sig = ''; if (eye) aim(eye, look); };
  function pick(id) {                                                  // null: nothing in hand; whether the bar stays open is the screen's
    if (id !== null && !N.PIECES[id] && !N.MACHINES[id] && id !== 'store' && id !== 'belt') return;
    tool.id = id; tool.first = null; tool.taking = false; tool.level = 0; tool.ghost = null; start = null; sig = ''; if (id !== null) { tool.on = true; if (!mats(id).includes(tool.mat) && SKINS.has(id)) tool.mat = 'timber'; }
  }
  function nextMat() { const m = mats('wall'); tool.mat = m[(m.indexOf(tool.mat) + 1) % m.length]; again(); return tool.mat; }
  function turn() { tool.turned = (tool.turned + 1) % TURNS; again(); return tool.turned; }
  function lift(by) {
    const up = by > 0 ? 1 : -1; if (tool.id === 'wall' || tool.id === 'stairs') { const H = N.PIECES.wall.heights, i = H.indexOf(tool.height); tool.height = H[Math.max(0, Math.min(H.length - 1, i + up))]; } else tool.level = Math.max(LEVELS[0], Math.min(LEVELS[1], tool.level + up));
    again(); return tool.id === 'wall' ? tool.height : tool.level;
  }
  function take() { tool.taking = !tool.taking; tool.first = null; tool.ghost = null; sig = ''; aimed = null; if (tool.taking) tool.on = true; }
  function cancel() { if (tool.first) { tool.first = null; tool.ghost = null; again(); } else if (tool.taking) { tool.taking = false; tool.ghost = null; } else { tool.id = null; tool.ghost = null; } sig = ''; }

  // ---- where a look leads ----
  const through = (p) => isOpening(p.type) && p.open;                  // you build through an open door
  const at = (d, t) => ({ x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t });
  // Where it crosses a height, up to 40 m away, or null
  function cross(z) { if (Math.abs(look.z) < STOPS) return null; const t = (z - eye.z) / look.z; return t > 0 && t <= REACH_M ? { ...at(look, t), z, dist: t } : null; }
  // The first of the two: what it meets, or the height being built at
  function reach(z, hit) { const c = cross(z); return c && (!hit || c.dist <= hit.dist + 0.01) ? c : hit ? { x: hit.x, y: hit.y, z: hit.z, dist: hit.dist, on: hit } : c; }
  // The corner that looks nearest to the crosshair, if it is near enough. near: the place aimed at
  function corner(spots, z, near, byEye = BY_EYE, byFoot = BY_FOOT, most = REACH_M) {
    let best = null, least = 1;
    for (const [x, y] of spots) {
      const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, l = Math.hypot(dx, dy, dz); if (l > most + 1 || l < 1e-6) continue; const c = (dx * look.x + dy * look.y + dz * look.z) / l, a = c > 0 ? Math.acos(Math.min(1, c)) / byEye : Infinity, m = near ? Math.hypot(x - near.x, y - near.y) / byFoot : Infinity, s = Math.min(a, m);
      if (s < least) { least = s; best = { x, y, z, score: s }; }
    }
    return best;
  }
  // The foundation or floor the look just misses: over its far edge, short of its near one, or beside it. -> { x, y, z, on, score }
  function ledge(c, l) {
    const flat = Math.hypot(look.x, look.y); let best = null, least = 1; const u = flat > STOPS ? look.x / flat : 0, v = flat > STOPS ? look.y / flat : 0, tc = c ? (c.x - eye.x) * u + (c.y - eye.y) * v : Infinity;
    const offer = (x, y) => { const dx = x - eye.x, dy = y - eye.y, dz = l.z - eye.z, d = Math.hypot(dx, dy, dz), a = d > 1e-6 ? Math.acos(Math.min(1, (dx * look.x + dy * look.y + dz * look.z) / d)) / BY_EYE : 0, s = Math.min(a, c ? Math.hypot(x - c.x, y - c.y) / BY_FOOT : Infinity); if (d <= REACH_M && s < least) { least = s; best = { x, y, z: l.z, on: l, score: s }; } };
    for (const p of build.pieces) {
      if (p.frame !== l.frame || p.k !== l.k || p.dir !== 'z' || isOpening(p.type)) continue; if (c) offer(Math.max(p.i, Math.min(p.i + p.w, c.x)), Math.max(p.j, Math.min(p.j + p.h, c.y)));
      let t0 = 0, t1 = Infinity; for (const [o, d, lo, hi] of [[eye.x, u, p.i, p.i + p.w], [eye.y, v, p.j, p.j + p.h]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) t1 = -1; continue; } const a = (lo - o) / d, b = (hi - o) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
      if (t1 > t0) for (const t of [t0, t1]) if (t > 0 && Math.abs(t - tc) > 1e-9) offer(eye.x + u * t, eye.y + v * t);
    }
    return best;
  }
  const side = () => [look.x < 0 ? -1 : 1, look.y < 0 ? -1 : 1], along = () => (Math.abs(look.x) > Math.abs(look.y) ? 'x' : 'y'), feet = () => ({ x: eye.x, y: eye.y, z: eye.z - EYE_M });
  const vertex = (p) => ({ x: Math.round(p.x), y: Math.round(p.y), z: p.z });
  const near = (f, x, y) => { for (const p of build.pieces) if (p.frame === f && Math.abs(p.i - x) < REACH_M + 8 && Math.abs(p.j - y) < REACH_M + 8) return true; return false; };
  const levels = (all) => all.filter((l) => near(l.frame, eye.x, eye.y));

  // Each gives { a, b, opts } for build.plan, and start, where a first click would begin
  function aimFoundation() {
    const hit = build.ray(eye, look, REACH_M, through), z = tool.first?.z ?? null, p = z === null ? hit ?? cross(eye.z - EYE_M) : reach(z, hit); if (!p) return null;
    let best = null; for (const l of levels(build.levels())) { const c = corner(build.corners(l.frame, l.k), l.z, p); if (c && (!best || c.score < best.score)) best = c; } const v = best ?? vertex(p), opts = { lift: tool.level, side: side(), me: feet() };
    if (tool.first) return { a: tool.first, b: v, opts }; return { a: v, b: v, opts, start: { x: v.x, y: v.y, z: p.z } };
  }
  function aimWall() {
    const hit = build.ray(eye, look, REACH_M, through), opts = { mat: tool.mat, height: tool.height, side: side(), along: along() };
    if (tool.first) {
      const f = tool.first, p = reach(f.z, hit); if (!p) return null; let v = f.on ? corner(build.corners(f.on.frame, f.on.k), f.z, p) : null; if (v && v.x === f.x && v.y === f.y && Math.hypot(p.x - f.x, p.y - f.y) > BY_FOOT) v = null; v ??= vertex(p);
      return { a: f, b: v, opts: { ...opts, on: f.on ?? undefined } };
    }
    let on = null, p = hit; const q = hit?.kind === 'piece' ? build.piece(hit.id) : null;
    if (q && q.dir === 'z') on = { frame: q.frame, k: q.k, z: build.frame(q.frame).z + q.k };
    else if (q && q.dir !== 'z' && q.type !== 'stairs') { const w = build.wallNear(hit), k = w ? build.footLevel(w.frame, w.dir, w.i, w.j, w.k, hit.n) : q.k; on = { frame: q.frame, k, z: build.frame(q.frame).z + k }; }
    else { let best = null; for (const l of levels(build.levels())) { const c = cross(l.z), e = corner(build.corners(l.frame, l.k), l.z, c) ?? ledge(c, l); if (e && (!best || e.score < best.score)) { best = e; on = l; } } if (best) p = best; }
    p ??= cross(eye.z - EYE_M); if (!p) return null; const v = on ? corner(build.corners(on.frame, on.k), on.z, p) ?? vertex({ ...p, z: on.z }) : vertex(p);
    return { a: v, b: v, opts: { ...opts, on: on ?? undefined }, start: { x: v.x, y: v.y, z: v.z, on } };
  }
  // A roof or a floor. The first corner says how high: the top of the wall it is on, or the height of a roof you go on with
  function aimLid() {
    const hit = build.ray(eye, look, REACH_M, through), opts = { mat: tool.mat, side: side(), me: feet() }, lid = (on) => (c) => corner(build.topCorners(on.frame, on.k), on.z, c, LID_EYE, LID_FOOT);
    if (tool.first) { const f = tool.first, p = reach(f.z, hit); if (!p) return null; const v = lid(f.on)(p) ?? vertex(p); return { a: f, b: v, opts: { ...opts, on: f.on } }; }
    const q = hit?.kind === 'piece' ? build.piece(hit.id) : null; let on = null, v = null; const raise = (o) => ({ frame: o.frame, k: o.k + tool.level, z: build.frame(o.frame).z + o.k + tool.level });
    if (q && q.dir !== 'z' && q.type !== 'stairs') { const w = build.wallNear(hit), k = w ? build.topLevel(w.frame, w.dir, w.i, w.j, w.k) : q.k + q.h; on = { frame: q.frame, k, z: build.frame(q.frame).z + k }; v = lid(on)(hit) ?? vertex(hit); }
    if (!v) { let best = null; for (const l of levels(build.tops())) { const c = lid(l)(cross(l.z)); if (c && !(hit && hit.kind === 'piece' && c.score > 0.5 && Math.hypot(c.x - eye.x, c.y - eye.y, l.z - eye.z) > hit.dist + 1.5) && (!best || c.score < best.score)) { best = c; on = l; } } if (best) v = best; }
    if (!v) for (const l of levels(build.tops())) { const c = cross(l.z); if (c && (!hit || c.dist < hit.dist) && build.shutIn(l.frame, l.k - 1, Math.floor(c.x), Math.floor(c.y))) { on = l; v = vertex(c); break; } }
    if (!v && q && (q.type === 'roof' || q.type === 'floor' || q.type === 'roof_vent')) { on = { frame: q.frame, k: q.k, z: 0 }; v = vertex(hit); }
    if (!v && q?.type === 'foundation') { on = { frame: q.frame, k: q.k + tool.height, z: 0 }; v = vertex(hit); }
    if (!v) return null; on = raise(on); const a = { x: v.x, y: v.y, z: on.z }; return { a, b: a, opts: { ...opts, on }, start: { ...a, on } };
  }
  function aimOpening() { const hit = build.ray(eye, look, REACH_M, null); return hit?.kind === 'piece' ? { a: hit, b: null, opts: { turn: tool.turned } } : null; }
  function aimStairs() { const hit = build.ray(eye, look, REACH_M, through); const p = hit ?? cross(eye.z - EYE_M); return p ? { a: p, b: null, opts: { turn: (tool.turned + (along() === 'y' ? (look.y > 0 ? 0 : 2) : look.x > 0 ? 1 : 3)) % TURNS, me: feet() } } : null; }
  function aimThing() {                                                // a machine or a store. Against a wall it stands beside it
    const hit = build.ray(eye, look, REACH_M, through) ?? cross(eye.z - EYE_M); if (!hit) return null; const M = tool.id === 'store' ? N.STORE : N.MACHINES[tool.id], odd = tool.turned % 2, w = M.size[odd ? 1 : 0], d = M.size[odd ? 0 : 1], n = hit.n; let { x, y, z } = hit;
    if (n && Math.abs(n[2]) < 0.3 && hit.kind === 'piece') { x += n[0] * (w / 2 + 0.02); y += n[1] * (d / 2 + 0.02); if (hit.type !== 'foundation') z = build.under(x, y, z - 0.9).z; }
    return { a: { x, y, z: z + 0.02 }, b: null, opts: { turn: tool.turned, me: feet() } };
  }
  // A belt's end: a store, or a heap or deposit and what is in it
  function endAt() {
    const s = sim?.ray?.(eye, look, REACH_M), p = build.ray(eye, look, REACH_M, through); if (s && (!p || p.kind === 'land' || s.dist <= p.dist + 0.3)) { if (s.kind === 'store') return { x: s.x, y: s.y, z: s.z, store: s.id }; if (s.kind === 'heap') { const h = G.heaps.find((q) => q.id === s.id); return h ? { x: h.x, y: h.y, z: s.z, item: h.item } : null; } if (s.kind === 'deposit') return { x: s.x, y: s.y, z: s.z, item: s.item }; }
    const q = p ?? cross(eye.z - EYE_M); return q ? { x: q.x, y: q.y, z: q.z } : null;
  }
  function aimBelt() {
    const e = endAt(); if (!e) return null; const f = tool.first, ends = f ? [f, e] : [e], s = ends.find((q) => q.store), d = ends.find((q) => q.item && !q.store), opts = { to: s?.store, from: d && f ? { x: d.x, y: d.y, item: d.item } : undefined };
    return { a: f ?? e, b: e, opts, start: e, good: !f && (e.store || e.item) };
  }
  const AIM = { foundation: aimFoundation, wall: aimWall, roof: aimLid, floor: aimLid, door: aimOpening, big_door: aimOpening, wall_vent: aimOpening, roof_vent: aimOpening, stairs: aimStairs, belt: aimBelt };

  // Every frame while the tool is on
  function aim(from, dir) {
    const d = vec(dir), l = Math.hypot(d.x, d.y, d.z) || 1; eye = { ...vec(from) }; look = { x: d.x / l, y: d.y / l, z: d.z / l };
    if (tool.first && ((tool.first.on && !build.frame(tool.first.on.frame)) || (tool.first.store && !G.stores.some((s) => s.id === tool.first.store)))) tool.first = null;     // undone since
    if (tool.taking) return takeAim(); if (!tool.id) { tool.ghost = null; start = null; return null; }
    const to = (AIM[tool.id] ?? aimThing)(); if (!to) { if (!tool.first) { tool.ghost = null; start = null; sig = ''; } return tool.ghost; }        // while something is being drawn, its last good place stays
    start = to.start ?? null; const place = (p) => (p ? `${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z?.toFixed(2)}` : ''), o = to.opts, big = HOW[tool.id] && tool.id !== 'belt';
    const now = [tool.id, build.version, sim?.version ?? 0, G.machines.length, G.stores.length, G.belts.length, big ? place(to.a) : roughly(to.a), big ? place(to.b) : roughly(to.b), tool.mat, tool.height, tool.level, o.turn ?? tool.turned, o.on ? `${o.on.frame} ${o.on.k}` : '', to.a === to.b ? `${o.side} ${o.along}` : '', o.to, o.from?.item, o.me ? `${Math.round(o.me.x * 2)} ${Math.round(o.me.y * 2)} ${Math.round(o.me.z * 4)}` : ''].join('|');
    if (now === sig && tool.ghost) { build.afford(tool.ghost); if (to.good) soften(tool.ghost); return tool.ghost; } sig = now;
    tool.ghost = build.plan(tool.id, to.a, to.b, o); tool.ghost.hover = !!HOW[tool.id] && !tool.first; tool.ghost.point = tool.id === 'wall' && !!tool.first && to.a.x === to.b.x && to.a.y === to.b.y; if (start && tool.id === 'foundation' && tool.ghost.pieces[0]) start.z = tool.ghost.frame.z + tool.ghost.pieces[0].k;     // the far corner is looked for at the height of its top
    if (to.good) soften(tool.ghost); return tool.ghost;
  }
  const roughly = (p) => (p ? `${(p.x * 4).toFixed(0)} ${(p.y * 4).toFixed(0)} ${((p.z ?? 0) * 4).toFixed(0)}` : '');
  function soften(P) { P.why = null; P.ok = true; P.text = `${N.BELT.name}: ${P.belt?.to ? 'from this store' : 'from here'}`; }    // a belt's first end, before there is a second

  function takeAim() {
    const p = build.ray(eye, look, REACH_M, null), s = sim?.ray?.(eye, look, REACH_M), got = s && ['machine', 'store', 'belt'].includes(s.kind) && (!p || s.dist <= p.dist + 0.05) ? s : p?.kind === 'piece' ? p : null; aimed = got; if (!got) { tool.ghost = null; sig = ''; return null; }
    const now = `take ${got.kind} ${got.id} ${build.version} ${sim?.version ?? 0}`; if (now === sig && tool.ghost) return tool.ghost; sig = now; const ghost = { tool: 'take', pieces: [], machine: null, store: null, belt: null, frame: null, cost: {}, ok: false, why: null, text: '', taking: true, id: got.id };
    if (got.kind === 'piece') { const q = build.piece(got.id), z = build.frame(q.frame); ghost.pieces = [{ ...q }]; ghost.frame = { id: z.id, z: z.z }; ghost.why = build.holds(q.id); ghost.text = `Take down: ${N.PIECES[q.type].name.toLowerCase()}`; ghost.back = { ...q.paid }; }
    else { const all = { machine: G.machines, store: G.stores, belt: G.belts }[got.kind], q = all.find((v) => v.id === got.id); if (!q) return (tool.ghost = null); ghost[got.kind] = got.kind === 'belt' ? { item: q.from.item, from: q.from, to: q.to, line: q.line, m: q.m } : { kind: q.kind, i: q.i, j: q.j, z: q.z, turn: q.turn, w: q.w, d: q.d, h: q.h }; ghost.text = `Take down: ${(got.kind === 'machine' ? N.MACHINES[q.kind].name : got.kind === 'store' ? q.name ?? N.STORE.name : N.BELT.name).toLowerCase()}`; }
    return (tool.ghost = ghost);
  }

  // ---- clicks ----
  const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const NOTHING = { door: 'A door goes into a wall', big_door: 'A big door goes into a wall', wall_vent: 'A wall vent goes into a wall', roof_vent: 'A roof vent goes into a roof', roof: 'A roof lies on walls', floor: 'A floor lies on walls', belt: 'A belt runs from a deposit to a store' };
  function click() {
    if (tool.taking) return down(); if (!tool.id) return { said: null }; const P = tool.ghost, two = !!HOW[tool.id]; if (!P) return { said: NOTHING[tool.id] ?? 'Nothing to build on within 40 m' };
    if (two && !tool.first) {
      if (!start) return { said: null }; if (tool.id === 'belt' && !start.store && !start.item) return { said: 'A belt runs from a deposit to a store' }; if (tool.id !== 'belt' && P.hinder && /steep|water|map ends/.test(P.hinder)) return { said: cap(P.hinder) };
      tool.first = start; again(); return { said: null };
    }
    if (P.point) return { said: null };                                 // a double click where a wall begins: it has no length yet
    if (!P.ok) return { said: cap(P.why) }; if (!P.pieces.length) return set(P);
    const ids = build.place(P); if (!ids.length) return { said: cap(P.why) }; tool.first = null; tool.ghost = null; sig = ''; return { said: null, ids };
  }
  const kindOf = (P) => (P.machine ? 'machine' : P.store ? 'store' : 'belt');
  function set(P) {                                                    // machines, stores and belts are the simulation's
    if (!sim?.place) return { said: null }; const all = () => [...G.machines, ...G.stores, ...G.belts].map((q) => q.id), was = new Set(all()), out = sim.place(P), ids = all().filter((id) => !was.has(id)); if (!ids.length) return { said: null, ids: [], why: out?.said ?? null };       // it says itself why not
    build.step({ did: 'set', what: kindOf(P), id: ids[0] }); tool.first = null; tool.ghost = null; sig = ''; return { said: null, ids };
  }
  function down() {
    if (!aimed) return { said: null };
    if (aimed.kind === 'piece') { const why = build.holds(aimed.id), p = build.piece(aimed.id); if (why) return { said: cap(why) }; const back = build.remove(aimed.id); aimed = null; tool.ghost = null; sig = ''; return { said: back && Object.keys(back).length ? `${N.PIECES[p.type].name}: ${build.costText(back)} back` : null, back }; }
    const key = aimed.kind, P = tool.ghost, thing = P?.[key]; if (!thing || !sim?.takeDown) return { said: null }; const n = { machine: G.machines, store: G.stores, belt: G.belts }, had = n[key].length; sim.takeDown(aimed.id); aimed = null; tool.ghost = null; sig = '';
    if ({ machine: G.machines, store: G.stores, belt: G.belts }[key].length < had) build.step({ did: 'lifted', what: key, thing }); return { said: null };
  }
  // Undo for what isn't a piece
  build.link?.({ undo(s) {
    if (s.did === 'set') { const all = { machine: G.machines, store: G.stores, belt: G.belts }[s.what], q = all?.find((v) => v.id === s.id); if (!q) return build.undo(); const name = s.what === 'machine' ? N.MACHINES[q.kind].name : s.what === 'store' ? N.STORE.name : N.BELT.name; sim?.takeDown?.(s.id); return `Undone: ${name.toLowerCase()}`; }
    if (s.did === 'lifted') { const P = { ok: true, pieces: [], machine: null, store: null, belt: null, [s.what]: s.thing }, out = sim?.place?.(P); return out?.length === 0 ? out.said ?? 'Not possible any more' : `Put back: ${(s.what === 'machine' ? N.MACHINES[s.thing.kind].name : s.what === 'store' ? N.STORE.name : N.BELT.name).toLowerCase()}`; }
    return null;
  } });
  return tool;
}
