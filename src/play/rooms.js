// Rooms: every space that is closed on all sides, and the hole in a box that isn't. Pure: it reads build.faces and the heights
// of the frames, nothing else. Cells and faces are numbered as in CONTRACT.md: face x:i,j,k is the west side of cell i,j,k,
// y:i,j,k its south side and z:i,j,k its floor.
const OPENS = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 }, OUT = 1, FOOT_M = 1e-6;     // OUT: the mark of open air. FOOT_M: what stands on a floor is in the room above it, whatever the last digits say
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---- the faces as grids of numbers ----
const framesOf = (build) => build.frames ?? build.G?.frames ?? [];
let at = 0;                                                            // where int() stopped reading
function int(s) {                                                      // the next whole number of a key, and the comma after it
  let n = 0, c = s.charCodeAt(at), minus = false; if (c === 45) { minus = true; c = s.charCodeAt(++at); }
  while (c >= 48 && c <= 57) { n = n * 10 + c - 48; c = s.charCodeAt(++at); } at++; return minus ? -n : n;
}
// One grid for each frame: all the cells beside its faces, and one more all round, which is open air for sure.
// face[0..2][c] is the face on the west, south or under side of cell c: 0 for none, else its place in ents + 1.
const kept = new WeakMap();                                             // build → its grids, for as long as nothing changes: rooms and holes are asked for several times after each change
function gridsOf(build) {
  const v = build.version, k = kept.get(build); if (k && v !== undefined && k.v === v && k.n === build.faces.size) return k.grids;
  const grids = readGrids(build); kept.set(build, { v, n: build.faces.size, grids }); return grids;
}
// Where foundations lie on several levels, a higher one ends in its skirt: under it there is no air, and the skirt shuts off a
// room on the lower one as the ground does. On one level, which is nearly always, there is nothing to do.
const SKIRT = { id: null, type: 'skirt', mat: null, open: false }, SKIRT_M = 8;
function settle(g) {
  const { size, step: [s0, s1, s2], face: [X, Y, Z], ents } = g, on = (c) => Z[c] > 0 && ents[Z[c] - 1].type === 'foundation'; let low = Infinity, high = -Infinity;
  for (let c = 0; c < size; c++) if (on(c)) { const k = Math.floor(c / s2); if (k < low) low = k; if (k > high) high = k; } if (!(high > low)) return;
  const earth = g.earth = new Uint8Array(size), n = ents.push(SKIRT);
  for (let c = 0; c < size; c++) if (on(c)) for (let q = 1; q <= SKIRT_M && c - q * s2 >= s2; q++) earth[c - q * s2] = 1;                  // not into the rim
  for (let c = 0; c < size; c++) if (earth[c]) { if (!earth[c - s0]) X[c] ||= n; if (!earth[c + s0]) X[c + s0] ||= n; if (!earth[c - s1]) Y[c] ||= n; if (!earth[c + s1]) Y[c + s1] ||= n; }
}
const once = (g, name, make) => g[name] ?? (g[name] = make());
function readGrids(build) {
  const heaps = new Map(), frames = new Map(framesOf(build).map((f) => [String(f.id), f])), out = [];
  for (const [key, e] of build.faces) {
    if (e.type === 'stairs') continue; const colon = key.indexOf(':'), name = key.slice(0, colon); let q = heaps.get(name); if (!q) heaps.set(name, q = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], n: [], ents: [] });
    const dir = key.charCodeAt(colon + 1) - 120; at = colon + 3; const c = [int(key), int(key), int(key)], { lo, hi } = q; q.n.push(dir, c[0], c[1], c[2]); q.ents.push(e);
    for (let a = 0; a < 3; a++) { const low = a === dir ? c[a] - 1 : c[a]; if (low < lo[a]) lo[a] = low; if (c[a] > hi[a]) hi[a] = c[a]; }
  }
  for (const [name, { lo, hi, n, ents }] of heaps) {
    const f = frames.get(name), [i0, j0, k0] = lo.map((v) => v - 1), [w, d, h] = hi.map((v, a) => v - lo[a] + 3), size = w * d * h, face = [new Int32Array(size), new Int32Array(size), new Int32Array(size)];
    for (let p = 0, e = 1; p < n.length; p += 4, e++) face[n[p]][((n[p + 3] - k0) * d + n[p + 2] - j0) * w + n[p + 1] - i0] = e;
    const g = { frame: f ? f.id : Number.isFinite(+name) ? +name : name, z: f?.z ?? 0, i0, j0, k0, w, d, h, size, step: [1, w, w * d], face, ents, earth: null }; settle(g); out.push(g);
  }
  return out.sort((a, b) => (a.frame < b.frame ? -1 : 1));
}
// Everything a cell can reach without going through a face gets the same mark
function pour(g, mark, queue, n, m) {
  const { step, face } = g; let k = 0;
  while (k < n) {
    const c = queue[k++];
    for (let a = 0; a < 3; a++) { const s = step[a], f = face[a]; if (!f[c] && !mark[c - s]) { mark[c - s] = m; queue[n++] = c - s; } if (!f[c + s] && !mark[c + s]) { mark[c + s] = m; queue[n++] = c + s; } }
  }
  return n;
}
function openAir(g) {                                                   // → marks: OUT for all that reaches the rim. The rim itself is only marked, so pour() never leaves the grid
  const { w, d, h, size } = g, mark = new Int32Array(size), queue = new Int32Array(size); let n = 0;
  for (let k = 0, c = 0; k < h; k++) for (let j = 0; j < d; j++) for (let i = 0; i < w; i++, c++) if (!i || !j || !k || i === w - 1 || j === d - 1 || k === h - 1) mark[c] = OUT;
  const { step, face, earth } = g; if (earth) for (let c = 0; c < size; c++) if (earth[c]) mark[c] = OUT;
  for (let k = 1; k < h - 1; k++) for (let j = 1; j < d - 1; j++) for (let i = 1; i < w - 1; i++) {
    if (i > 1 && j > 1 && k > 1 && i < w - 2 && j < d - 2 && k < h - 2) { i = w - 3; continue; }
    const c = (k * d + j) * w + i; if (mark[c]) continue;
    for (let a = 0; a < 3; a++) if ((mark[c - step[a]] === OUT && !face[a][c]) || (mark[c + step[a]] === OUT && !face[a][c + step[a]])) { mark[c] = OUT; queue[n++] = c; break; }
  }
  pour(g, mark, queue, n, OUT); return mark;
}

// ---- rooms ----
const spots = new WeakMap();                                           // a room → its cells as a grid of bits, for roomAt
const codeOf = (i, j, k, dir, side) => (((i + 8192) * 16384 + j + 8192) * 1024 + k + 512) * 8 + dir * 2 + side;   // one number for a face and the side of it a room is on; heat.js knows a wall again by it
function roomsOf(g) {
  const { w, d, i0, j0, k0, size, step, face, ents, frame } = g, mark = once(g, 'open', () => openAir(g)).slice(), queue = new Int32Array(size), found = [];
  for (let c = 0; c < size; c++) if (!mark[c]) { const m = found.length + 2; mark[c] = m; queue[0] = c; found.push(queue.slice(0, pour(g, mark, queue, 1, m)).sort()); }
  const where = (c) => { const k = Math.floor(c / step[2]), r = c - k * step[2], j = Math.floor(r / w); return [r - j * w + i0, j + j0, k + k0]; };
  const ids = found.map((cells) => `${frame}:${where(cells[0]).join()}`), toOf = (m) => (m === OUT ? 'out' : ids[m - 2]);       // named after its lowest cell: what is built elsewhere doesn't change it
  return found.map((list, r) => {
    const cells = new Int32Array(list.length * 3), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], walls = new Map(), openings = new Map(); let ground = 0;
    list.forEach((c, n) => {
      const p = where(c); for (let a = 0; a < 3; a++) { cells[n * 3 + a] = p[a]; if (p[a] < box[a]) box[a] = p[a]; if (p[a] + 1 > box[a + 3]) box[a + 3] = p[a] + 1; }
      for (let a = 0; a < 3; a++) for (let up = 0; up < 2; up++) {
        const e = ents[face[a][up ? c + step[a] : c] - 1], m = mark[up ? c + step[a] : c - step[a]]; if (!e || m === r + 2) continue;      // a wall with the same room on both sides loses nothing
        const mat = e.mat ?? 'timber', q = p.slice(); q[a] += up;
        if (e === SKIRT || (e.type === 'foundation' && a === 2 && !up)) { ground++; continue; }
        if (OPENS[e.type]) {
          const key = `${e.id} ${m}`; let o = openings.get(key); if (!o) openings.set(key, o = { id: e.id, type: e.type, open: !!e.open, m, area: 0, lo: q.slice(), hi: q.slice() });
          o.area++; for (let b = 0; b < 3; b++) { if (q[b] < o.lo[b]) o.lo[b] = q[b]; if (q[b] + (b === a ? 0 : 1) > o.hi[b]) o.hi[b] = q[b] + (b === a ? 0 : 1); }
          if (e.open) continue;                                          // a shut one is a wall of its own stuff
        }
        const key = `${mat} ${m}`; let s = walls.get(key); if (!s) walls.set(key, s = { mat, m, faces: [] }); s.faces.push(codeOf(q[0], q[1], q[2], a, up));
      }
    });
    const [a0, b0, c0, a1, b1, c1] = box, whole = (a1 - a0) * (b1 - b0) * (c1 - c0) === list.length;
    const room = { id: ids[r], frame, z: g.z, cells, volume: list.length, box, size: whole ? [a1 - a0, b1 - b0, c1 - c0] : null, ground,
      walls: [...walls.values()].map((s) => ({ mat: s.mat, area: s.faces.length, to: toOf(s.m), faces: Float64Array.from(s.faces) })).sort((a, b) => byText(a.mat, b.mat) || byText(a.to, b.to)),
      openings: [...openings.values()].map((o) => { const [u, v, t] = o.hi.map((x, a) => x - o.lo[a]); return { id: o.id, type: o.type, area: o.area, height: t || Math.min(u, v), z: (o.lo[2] + o.hi[2]) / 2, open: o.open, to: toOf(o.m) }; }).sort((a, b) => byText(a.id, b.id) || byText(a.to, b.to)) };
    return room;
  });
}
export function findRooms(build) { return gridsOf(build).flatMap(roomsOf); }

function spotsOf(room) {
  let s = spots.get(room); if (s) return s; const [i0, j0, k0, i1, j1, k1] = room.box, w = i1 - i0, d = j1 - j0, bits = new Uint8Array(w * d * (k1 - k0)), c = room.cells;
  for (let n = 0; n < c.length; n += 3) bits[((c[n + 2] - k0) * d + c[n + 1] - j0) * w + c[n] - i0] = 1; spots.set(room, s = { w, d, bits }); return s;
}
const heightOf = (room, build) => room.z ?? framesOf(build).find((f) => f.id === room.frame)?.z ?? 0;
export function roomAt(rooms, build, x, y, z) {
  const i = Math.floor(x), j = Math.floor(y);
  for (const room of rooms) { const [i0, j0, k0, i1, j1, k1] = room.box; if (i < i0 || i >= i1 || j < j0 || j >= j1) continue; const k = Math.floor(z - heightOf(room, build) + FOOT_M); if (k < k0 || k >= k1) continue; const s = spotsOf(room); if (s.bits[((k - k0) * s.d + j - j0) * s.w + i - i0]) return room; }
  return null;
}

// ---- the hole in a box that isn't closed ----
// How much every cell looks like indoors, by where straight lines from it end. 2: under a roof, with walls on three sides or four.
// 1: a yard with walls on all sides, or on three and a floor, or a place with only a roof and a floor. 0: the open. A gap with
// wall on both sides of it in its own plane counts as wall here, so that one gap doesn't hide the next.
const BRIDGE_M = 8;
function bridged(g, a) {
  const { w, d, h, size, step } = g, f = g.face[a], dims = [w, d, h], out = new Uint8Array(size);
  for (let b = 0; b < 3; b++) if (b !== a) {
    const [p, q] = [0, 1, 2].filter((x) => x !== b), s = step[b];
    for (let u = 0; u < dims[p]; u++) for (let v = 0; v < dims[q]; v++) { const c = u * step[p] + v * step[q]; for (let t = 0, last = -Infinity; t < dims[b]; t++) if (f[c + t * s]) { if (t - last <= BRIDGE_M + 1) for (let r = last + 1; r < t; r++) out[c + r * s] = 1; out[c + t * s] = 1; last = t; } }
  }
  return out;
}
function indoors(g) {
  const { w, d, h, size, step: [, s1, s2] } = g, [X, Y, Z] = [0, 1, 2].map((a) => bridged(g, a)), roofs = g.face[2], met = new Uint8Array(size), ins = new Uint8Array(size);      // bits: 1 west, 2 south, 4 under, 8 east, 16 north, 32 above, 64 above without a gap
  for (let k = 0, c = 0; k < h; k++) for (let j = 0; j < d; j++) for (let i = 0; i < w; i++, c++) met[c] = (i && (X[c] || met[c - 1] & 1) ? 1 : 0) | (j && (Y[c] || met[c - s1] & 2) ? 2 : 0) | (k && (Z[c] || met[c - s2] & 4) ? 4 : 0);
  for (let k = h - 1, c = size - 1; k >= 0; k--) for (let j = d - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, c--) {
    const m = met[c] |= (i < w - 1 && (X[c + 1] || met[c + 1] & 8) ? 8 : 0) | (j < d - 1 && (Y[c + s1] || met[c + s1] & 16) ? 16 : 0) | (k < h - 1 && (Z[c + s2] || met[c + s2] & 32) ? 32 : 0) | (k < h - 1 && (roofs[c + s2] || met[c + s2] & 64) ? 64 : 0);
    const sides = (m & 1) + (m >> 1 & 1) + (m >> 3 & 1) + (m >> 4 & 1); ins[c] = m & 64 && sides > 2 ? 2 : sides + (m & 36 ? 1 : 0) > 3 || (m & 36) === 36 ? 1 : 0;
  }
  return ins;
}
// Every flat patch without a face that touches indoors, as far as it reaches in its plane: up to a face in the same plane, or
// to where a wall, floor or roof crosses or ends. The real gaps are among them, but so are cuts right through a room. What tells
// them apart is what closing one m² costs: least where one side of it is in the open, more between two proper rooms, and most
// where no two opposite sides are framed (the wall goes on there, or something ends there).
function patches(g, ins, shut) {
  const { size, step, face } = g, queue = new Int32Array(size), costs = [0];
  for (let a = 0; a < 3; a++) {
    const f = face[a], sa = step[a], to = shut[a], done = new Uint8Array(size);
    for (let c0 = sa; c0 < size; c0++) {
      if (done[c0] || f[c0] || !(ins[c0] || ins[c0 - sa])) continue; let n = 1, open = false; const framed = [0, 0, 0, 0], total = [0, 0, 0, 0]; queue[0] = c0; done[c0] = 1;
      for (let q = 0; q < n; q++) {
        const c = queue[q]; if (!ins[c] || !ins[c - sa]) open = true;
        for (let b = 0, side = 0; b < 3; b++) if (b !== a) for (let up = 0; up < 2; up++, side++) {
          const s = step[b], e = up ? c + s : c, o = up ? c + s : c - s, across = (face[b][e] ? 1 : 0) + (face[b][e - sa] ? 1 : 0);
          if (across || f[o]) { total[side]++; if (across !== 2) framed[side]++; } else if (!(ins[o] || ins[o - sa])) total[side]++; else if (!done[o]) { done[o] = 1; queue[n++] = o; }
        }
      }
      if (!open && !(framed[0] + framed[1] + framed[2] + framed[3])) continue;                                         // nothing but a cut through a room
      const share = (s) => (total[s] ? framed[s] / total[s] : 0), bare = 1 - Math.max(Math.min(share(0), share(1)), Math.min(share(2), share(3))), at = costs.length; costs.push(1, 1 + 5 * bare, 3 + 3 * bare);
      for (let q = 0; q < n; q++) { const c = queue[q]; to[c] = -(at + Math.min(ins[c], ins[c - sa])); }
    }
  }
  return costs;
}
// The cheapest set of patches that shuts the space round cell p off from the open air: maximum flow, shortest ways first.
// → mine: the marks of the parts of the space that belong to the box; cells: the part with p in it, where the answer is the same everywhere
function boxed(shut, mark, costs, p) {
  const { step, face } = shut, queue = new Int32Array(shut.size), caps = [null, new Map()], parts = [null, null];
  const grow = (c) => { const m = parts.length; mark[c] = m; queue[0] = c; parts.push(queue.slice(0, pour(shut, mark, queue, 1, m))); caps.push(new Map()); return m; }; grow(p);
  for (let m = 2; m < parts.length; m++) for (const c of parts[m]) for (let a = 0; a < 3; a++) for (let up = 0; up < 2; up++) {
    const o = up ? c + step[a] : c - step[a], v = face[a][up ? o : c]; if (v >= 0) continue; const t = mark[o] || grow(o); if (t !== m) caps[m].set(t, (caps[m].get(t) ?? 0) + costs[-v]);
  }
  for (;;) {
    const from = new Int32Array(parts.length), row = [2]; from[2] = 2; for (let q = 0; q < row.length && !from[OUT]; q++) for (const [t, v] of caps[row[q]]) if (v > 1e-9 && !from[t]) { from[t] = row[q]; row.push(t); }
    if (!from[OUT]) return { mine: from, cells: parts[2] }; let most = Infinity; for (let t = OUT; t !== 2; t = from[t]) most = Math.min(most, caps[from[t]].get(t));
    for (let t = OUT; t !== 2; t = from[t]) { const s = from[t]; caps[s].set(t, caps[s].get(t) - most); caps[t].set(s, (caps[t].get(s) ?? 0) + most); }
  }
}
// The largest whole rectangle in a patch of squares [u, v]
function rectangle(squares) {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity; for (const [u, v] of squares) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const w = u1 - u0 + 1, has = new Set(squares.map(([u, v]) => (v - v0) * w + u - u0)), high = new Array(w).fill(0); let best = { n: 0 };
  for (let v = 0; v <= v1 - v0; v++) for (let u = 0; u < w; u++) { high[u] = has.has(v * w + u) ? high[u] + 1 : 0; for (let l = u, h = Infinity; l >= 0 && high[l]; l--) { h = Math.min(h, high[l]); const n = h * (u - l + 1); if (n > best.n) best = { n, u: u0 + l, v: v0 + v - h + 1, w: u - l + 1, h }; } }
  return best;
}
const SIDES = ['west wall', 'east wall', 'south wall', 'north wall', 'floor', 'roof'], WHOLE = 0.5;
// All gaps of the box round cell p, or null if it isn't one
function gapsOf(g, mark, mine) {
  const { w, d, step, face, size } = g, closed = [0, 0, 0, 0, 0, 0], gaps = [[], [], [], [], [], []], found = []; let low = Infinity, high = -Infinity;
  for (let c = 0; c < size; c++) {
    if (mark[c] < 2 || !mine[mark[c]]) continue; const k = Math.floor(c / step[2]); if (k < low) low = k; if (k > high) high = k;
    for (let a = 0; a < 3; a++) for (let up = 0; up < 2; up++) { const o = up ? c + step[a] : c - step[a]; if (mark[o] > 1 && mine[mark[o]]) continue; if (face[a][up ? o : c]) closed[a * 2 + up]++; else gaps[a * 2 + up].push(c); }
  }
  const all = (s) => closed[s] + gaps[s].length, sides = (closed[0] + closed[1] + closed[2] + closed[3]) / ((all(0) + all(1) + all(2) + all(3)) || 1), roof = closed[5] / (all(5) || 1);
  if (roof >= 0.2 ? sides <= 0.55 : sides < 0.85 || high === low) return null;                       // a shelter with half its sides missing, or a yard: not a box yet
  gaps.forEach((list, s) => {
    const left = new Set(list), a = s >> 1, [b1, b2] = [0, 1, 2].filter((b) => b !== a), of = (c) => { const k = Math.floor(c / step[2]), j = Math.floor((c - k * step[2]) / w); return [c - k * step[2] - j * w + g.i0, j + g.j0, k + g.k0]; };
    for (const c0 of list) {
      if (!left.delete(c0)) continue; const part = [c0]; for (const c of part) for (const b of [b1, b2]) { if (!face[b][c] && left.delete(c - step[b])) part.push(c - step[b]); if (!face[b][c + step[b]] && left.delete(c + step[b])) part.push(c + step[b]); }
      const r = rectangle(part.map((c) => { const q = of(c); return [q[b1], q[b2]]; })), mid = [0, 0, 0]; mid[a] = of(c0)[a] + (s & 1); mid[b1] = r.u + r.w / 2; mid[b2] = r.v + r.h / 2;
      found.push({ x: mid[0], y: mid[1], z: mid[2] + g.z, w: r.w, h: r.h, dir: 'xyz'[a], side: SIDES[s], area: part.length, whole: part.length >= WHOLE * all(s) });
    }
  });
  return found;
}
function holeOf(g, p, x, y, z) {
  const ins = once(g, 'ins', () => indoors(g)); if (!ins[p]) return null;
  const hunt = once(g, 'hunt', () => { const shut = { ...g, face: g.face.map((f) => f.slice()) }, costs = patches(g, ins, shut.face); return { shut, costs, open: openAir(shut), told: new Int32Array(g.size), answers: [null] }; }), { told, answers } = hunt; if (hunt.open[p]) return null;
  if (!told[p]) { const mark = hunt.open.slice(), { mine, cells } = boxed(hunt.shut, mark, hunt.costs, p); for (const c of cells) told[c] = answers.length; answers.push(gapsOf(g, mark, mine)); }
  // An open side or a missing roof is the hole, whatever else there is. Otherwise the smallest: the one that's hardest to see. Of two alike the nearer.
  const far = (o) => Math.hypot(o.x - x, o.y - y, o.z - z), o = answers[told[p]]?.slice().sort((a, b) => b.whole - a.whole || (a.whole ? b.area - a.area : a.area - b.area) || far(a) - far(b))[0]; if (!o) return null;
  return { x: o.x, y: o.y, z: o.z, w: o.w, h: o.h, dir: o.dir, text: `a gap of ${o.w} × ${o.h} m in the ${o.side}` };
}
export function findHole(build, x, y, z) {
  for (const g of gridsOf(build)) {
    const i = Math.floor(x) - g.i0, j = Math.floor(y) - g.j0, k = Math.floor(z - g.z + FOOT_M) - g.k0; if (!(i > 0 && j > 0 && k > 0 && i < g.w - 1 && j < g.d - 1 && k < g.h - 1)) continue;
    const c = (k * g.d + j) * g.w + i; if (once(g, 'open', () => openAir(g))[c] !== OUT) return null;                                   // closed all round
    const hole = holeOf(g, c, x, y, z); if (hole) return hole;
  }
  return null;
}
