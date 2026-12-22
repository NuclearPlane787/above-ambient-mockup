// The second pair of eyes: re-does the map's checks from world.json and height.png alone.
//   node tests/verify-export.mjs [folder] [--json]      default folder world/export/; exit code 1 if anything fails
// It shares no code with the planner on purpose, and its numbers are typed in from the briefs, not read from the file.
//
// Where the rules leave room, the strict reading is used:
//  * walking: a limit's maximum is tested on the length over the ground, its minimum on the length in plan;
//  * walkable means the ground itself is at most 35 degrees, whichever way a walker crosses it. Each square between four
//    samples counts by the steepest of the triangles either diagonal cuts it into; ice counts at its surface;
//  * a site's steepest slope includes diagonal neighbours; "under 3 %" is <, not <=;
//  * every deposit (not one per resource) must be on its geology, near its water and by its named region;
//  * a cold sink is open water: a frozen lake doesn't count;
//  * a site must be dry, frozen water included; a river ends in a lake, the sea, or a river that
//    itself gets there: within 20 m of its line (or inside its width), 0 to 3 m above its surface.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const TAN35 = Math.tan(35 * Math.PI / 180), WADE = 1.2, STEP_M = 1500 / 65535;   // one 16-bit height step, 2.3 cm
const REACH = { 1: [0, 500], 2: [0, 1200], 3: [0, 2500], 4: [3000, 7000], 5: [3000, 7000], 6: [3000, 7000], 7: [3000, 7000], 8: [3000, 7000] };
const NEEDS = {   // resource: [era, ground it belongs to, must be by water]
  timber: [1, 'forest'], clay: [1, 'alluvium', true], limestone: [1, 'limestone'], copper: [1, 'volcanic'], rubiginite: [1, 'iron_hill'],
  coal: [2, 'coal_measures'], sand: [2, 'alluvium', true], helkite: [2, 'iron_hill'],
  mauvelite: [3, 'old_seabed'], dolomite: [3, 'limestone'], xanthelite: [3, 'dark_belt'],
  oil: [4, 'basin_beds'], gas: [4, 'basin_beds'], salt: [4, 'salt_dome'], cyanopyrite: [4, 'volcanic'],
  alumbrite: [5, 'red_soil'], fluorite: [5, 'limestone_granite_contact'], nixite: [6, 'dark_belt'], wichtite: [6, 'dark_belt'],
  borax: [7, 'dry_lake'], pure_quartz: [7, 'quartz_veins'], kelainite: [8, 'black_sand', true],
};
const SITES = {   // site: [era, along, across]
  station: [1, 60, 60], steelworks: [3, 300, 300], refinery: [4, 400, 400], power: [5, 300, 300], icehead: [6, 100, 100], cleanroom: [7, 200, 200], runway: [8, 3000, 300],
};
const LATER = { basin: 'refinery', coast: 'power', glacier: 'icehead', plateau: 'cleanroom', airfield: 'runway' };
const BY_ROPE = ['plateau', 'glacier'];

// ---- reading ----
export function readGrey16(file) {
  if (file.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error('height.png is not a PNG');
  const w = file.readUInt32BE(16), hgt = file.readUInt32BE(20), depth = file[24], type = file[25], lace = file[28], z = [];
  if (depth !== 16 || type !== 0 || lace) throw new Error(`height.png is ${depth}-bit, colour type ${type}, interlace ${lace}: not plain 16-bit grey`);
  for (let p = 8; p < file.length;) { const len = file.readUInt32BE(p); if (file.toString('latin1', p + 4, p + 8) === 'IDAT') z.push(file.subarray(p + 8, p + 8 + len)); p += len + 12; }
  const s = inflateSync(Buffer.concat(z)), line = w * 2, out = new Uint16Array(w * hgt);
  if (s.length !== (line + 1) * hgt) throw new Error('height.png holds the wrong amount of data');
  let up = new Uint8Array(line), cur = new Uint8Array(line);
  for (let y = 0, p = 0; y < hgt; y++) {
    const f = s[p++];
    for (let i = 0; i < line; i++) {
      const a = i > 1 ? cur[i - 2] : 0, b = up[i], c = i > 1 ? up[i - 2] : 0;
      let g = 0;
      if (f === 1) g = a; else if (f === 2) g = b; else if (f === 3) g = (a + b) >> 1;
      else if (f === 4) { const da = Math.abs(b - c), db = Math.abs(a - c), dc = Math.abs(a + b - 2 * c); g = da <= db && da <= dc ? a : db <= dc ? b : c; }
      else if (f) throw new Error(`height.png: filter ${f}`);
      cur[i] = s[p++] + g;
    }
    for (let x = 0; x < w; x++) out[y * w + x] = cur[2 * x] * 256 + cur[2 * x + 1];
    [up, cur] = [cur, up];
  }
  return { width: w, height: hgt, values: out };
}

// ---- plane geometry ----
const hyp = Math.hypot;
const inside = (poly, x, y) => {
  let odd = false;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    if (y1 > y !== y2 > y && x < x1 + (y - y1) * (x2 - x1) / (y2 - y1)) odd = !odd;
  }
  return odd;
};
const toSegment = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return { d: hyp(x - ax - t * dx, y - ay - t * dy), t };
};
const toLine = (x, y, pts) => { let d = Infinity; for (let i = 1; i < pts.length; i++) d = Math.min(d, toSegment(x, y, pts[i - 1], pts[i]).d); return d; };
const toPolygon = (x, y, poly) => inside(poly, x, y) ? 0 : toLine(x, y, [...poly, poly[0]]);
const length = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
const m = (v) => Number.isFinite(v) ? `${Math.round(v)} m` : 'none', pct = (v) => `${(v * 100).toFixed(2)} %`, at = (x, y) => `(${Math.round(x)}, ${Math.round(y)})`;

// The site's own axes: u runs along flat_m[0] on its compass heading, v across.
function frame(s) {
  const a = (s.heading_deg ?? 90) * Math.PI / 180, ux = Math.sin(a), uy = Math.cos(a), L = s.flat_m[0] / 2, W = s.flat_m[1] / 2;
  return {
    L, W, local: (x, y) => [(x - s.x) * ux + (y - s.y) * uy, (x - s.x) * -uy + (y - s.y) * ux], point: (u, v) => [s.x + u * ux - v * uy, s.y + u * uy + v * ux],
    corners() { return [[-L, -W], [L, -W], [L, W], [-L, W]].map(([u, v]) => this.point(u, v)); },
  };
}

// ---- the map as grids ----
function build(json, png) {
  const n = png.width, sp = json.size_m / (n - 1), half = json.size_m / 2, { min_m, max_m } = json.height;
  const h = Float64Array.from(png.values, (v) => min_m + v * (max_m - min_m) / 65535);
  const kind = new Uint8Array(n * n), level = new Float32Array(n * n), frozen = new Uint8Array(n * n);   // kind: 1 lake, 2 river, 3 sea
  const X = (i) => (i % n) * sp - half, Y = (i) => half - Math.floor(i / n) * sp;
  const col = (x) => (x + half) / sp, row = (y) => (half - y) / sp, clamp = (v) => Math.max(0, Math.min(n - 1, v));
  const cell = (x, y) => clamp(Math.round(row(y))) * n + clamp(Math.round(col(x)));
  const put = (i, k, z, ice) => { if (h[i] < z) { kind[i] = k; level[i] = z; frozen[i] = ice ? 1 : 0; } };
  // Rivers first; a lake or the sea then takes over where they overlap.
  for (const r of json.water.filter((w) => w.kind === 'river')) {
    const near = new Map(), R = r.width_m / 2;
    for (let k = 1; k < r.line.length; k++) {
      const a = r.line[k - 1], b = r.line[k];
      const c0 = clamp(Math.ceil(col(Math.min(a[0], b[0]) - R))), c1 = clamp(Math.floor(col(Math.max(a[0], b[0]) + R)));
      const r0 = clamp(Math.ceil(row(Math.max(a[1], b[1]) + R))), r1 = clamp(Math.floor(row(Math.min(a[1], b[1]) - R)));
      for (let q = r0; q <= r1; q++) for (let c = c0; c <= c1; c++) {
        const i = q * n + c, { d, t } = toSegment(X(i), Y(i), a, b);
        if (d <= R && d < (near.get(i)?.d ?? Infinity)) near.set(i, { d, z: a[2] + (b[2] - a[2]) * t });
      }
    }
    for (const [i, { z }] of near) put(i, 2, z, r.frozen);
  }
  for (const w of json.water) {
    if (w.kind !== 'lake' && w.kind !== 'sea') continue;
    for (let q = 0; q < n; q++) {                        // scanline fill
      const y = half - q * sp, xs = [];
      w.polygon.forEach(([x1, y1], k) => { const [x2, y2] = w.polygon[(k + 1) % w.polygon.length]; if (y1 > y !== y2 > y) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1)); });
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(col(xs[k]))); c <= Math.min(n - 1, col(xs[k + 1])); c++) put(q * n + c, w.kind === 'sea' ? 3 : 1, w.surface_m, w.frozen);
    }
  }
  const ground = (x, y) => {                             // bilinear
    const c = Math.max(0, Math.min(n - 1.000001, col(x))), r = Math.max(0, Math.min(n - 1.000001, row(y))), c0 = Math.floor(c), r0 = Math.floor(r), i = r0 * n + c0, f = c - c0, g = r - r0;
    return (h[i] * (1 - f) + h[i + 1] * f) * (1 - g) + (h[i + n] * (1 - f) + h[i + n + 1] * f) * g;
  };
  // Water at a point: a wet sample round it, and the ground there under its surface. -> surface or null
  const waterAt = (x, y) => {
    const c0 = Math.min(n - 2, Math.floor(clamp(col(x)))), i = Math.min(n - 2, Math.floor(clamp(row(y)))) * n + c0;
    let z = -Infinity; for (const j of [i, i + 1, i + n, i + n + 1]) if (kind[j]) z = Math.max(z, level[j]);
    return ground(x, y) < z ? z : null;
  };
  const depth = (i) => kind[i] ? level[i] - h[i] : 0;
  const barred = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) barred[i] = !frozen[i] && depth(i) > WADE ? 1 : 0;
  const top = (i) => kind[i] ? level[i] : h[i];          // what a walker, or an aircraft, meets: ice and water, not the bed
  const walkZ = (i) => frozen[i] ? level[i] : h[i];
  // easy[i]: the square with sample i at its north-west corner is walkable ground.
  const wz = Float64Array.from(h, (_, i) => walkZ(i)), easy = new Uint8Array(n * n);
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const i = r * n + c, ew = Math.max(Math.abs(wz[i + 1] - wz[i]), Math.abs(wz[i + n + 1] - wz[i + n])), ns = Math.max(Math.abs(wz[i + n] - wz[i]), Math.abs(wz[i + n + 1] - wz[i + 1]));
    easy[i] = hyp(ew, ns) <= TAN35 * sp ? 1 : 0;
  }
  const square = (c, r) => c >= 0 && r >= 0 && c < n - 1 && r < n - 1 && easy[r * n + c] === 1;
  // One step to a neighbour (dc, dr each -1..1). A diagonal crosses its square and may not cut the corner of deep water;
  // a straight step runs between two squares, so one of them has to be walkable.
  const canStep = (i, dc, dr) => {
    const c0 = i % n, r0 = (i - c0) / n, c = c0 + dc, r = r0 + dr; if (c < 0 || r < 0 || c >= n || r >= n) return false;
    if (barred[r * n + c] || barred[i]) return false;
    if (dc && dr) return !barred[i + dc] && !barred[i + dr * n] && square(Math.min(c0, c), Math.min(r0, r));
    return dc ? square(Math.min(c0, c), r0) || square(Math.min(c0, c), r0 - 1) : square(c0, Math.min(r0, r)) || square(c0 - 1, Math.min(r0, r));
  };
  return { n, sp, half, h, kind, level, frozen, barred, X, Y, cell, ground, waterAt, depth, top, walkZ, wz, square, canStep };
}

// ---- walking ----
// Shortest walks over the full-resolution samples: 16 neighbours (the 8, and the knight's moves when both ways round
// are walkable), then the path is pulled straight, so the grid's directions add well under 1 %.
function walkFrom(g, x, y) {
  const { n, sp, walkZ, canStep } = g, dist = new Float64Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
  const moves = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if ((a || b) && (Math.abs(a) + Math.abs(b) === 3 || Math.max(Math.abs(a), Math.abs(b)) === 1)) moves.push([a, b, sp * hyp(a, b)]);
  const knight = (i, a, b) => {
    const c = i % n + a, r = Math.floor(i / n) + b; if (c < 0 || r < 0 || c >= n || r >= n) return false;
    const [a1, b1] = Math.abs(a) === 2 ? [a / 2, 0] : [0, b / 2], a2 = a - a1, b2 = b - b1;   // straight step, diagonal step
    return canStep(i, a1, b1) && canStep(i + b1 * n + a1, a2, b2) && canStep(i, a2, b2) && canStep(i + b2 * n + a2, a1, b1);
  };
  // Buckets narrower than the shortest move: nothing in a bucket can improve another in it, so this is exact Dijkstra.
  const width = sp * 0.99, buckets = [[g.cell(x, y)]];
  if (!g.barred[buckets[0][0]]) dist[buckets[0][0]] = 0; else buckets[0] = [];
  for (let k = 0; k < buckets.length; k++) {
    for (const i of buckets[k] ?? []) {
      if (done[i]) continue; done[i] = 1;
      for (const [a, b, plan] of moves) {
        if (!(Math.abs(a) + Math.abs(b) === 3 ? knight(i, a, b) : canStep(i, a, b))) continue;
        const j = i + b * n + a, dz = walkZ(j) - walkZ(i), d = dist[i] + Math.sqrt(plan * plan + dz * dz);
        if (d < dist[j]) { dist[j] = d; prev[j] = i; (buckets[Math.floor(d / width)] ??= []).push(j); }
      }
    }
    buckets[k] = null;
  }
  return { dist, prev };
}
// Straight walk between two samples: its length over the ground, or Infinity if it isn't walkable. It goes from one
// grid line to the next, and every square on the way must be walkable, with no deep water at its corners.
function straight(g, i, j) {
  const { n, sp, wz, barred } = g, c0 = i % n, r0 = (i - c0) / n, dc = j % n - c0, dr = (j - j % n) / n - r0, plan = hyp(dc, dr) * sp;
  const ok = (c, r) => { const k = r * n + c; return g.square(c, r) && !barred[k] && !barred[k + 1] && !barred[k + n] && !barred[k + n + 1]; };
  const height = (c, r) => {
    const a = Math.min(n - 2, Math.floor(c + 1e-9)), b = Math.min(n - 2, Math.floor(r + 1e-9)), k = b * n + a, f = c - a, q = r - b;
    return (wz[k] * (1 - f) + wz[k + 1] * f) * (1 - q) + (wz[k + n] * (1 - f) + wz[k + n + 1] * f) * q;
  };
  let t = 0, z = wz[i], sum = 0;
  for (let a = 1, b = 1; t < 1 - 1e-9;) {
    const ta = dc ? a / Math.abs(dc) : Infinity, tb = dr ? b / Math.abs(dr) : Infinity, next = Math.min(ta, tb, 1);
    if (ta <= next + 1e-12) a++; if (tb <= next + 1e-12) b++;
    const mid = (t + next) / 2, c = Math.floor(c0 + dc * mid), r = Math.floor(r0 + dr * mid);
    if (!(ok(c, r) || (!dc && ok(c - 1, r)) || (!dr && ok(c, r - 1)))) return Infinity;
    const w = height(c0 + dc * next, r0 + dr * next); sum += hyp(plan * (next - t), w - z); z = w; t = next;
  }
  return sum;
}
function walkTo(g, field, x, y) {
  const end = g.cell(x, y); if (field.dist[end] === Infinity) return { over: Infinity, plan: Infinity };
  const path = []; for (let i = end; i >= 0; i = field.prev[i]) path.push(i);
  let over = 0, plan = 0;
  for (let a = 0; a < path.length - 1;) {                // from each point, the farthest shortcut that is no longer
    let to = a + 1, len = field.dist[path[a]] - field.dist[path[a + 1]];
    for (let b = a + 2; b < Math.min(path.length, a + 120); b += b < a + 12 ? 1 : 4) {
      const s = straight(g, path[a], path[b]); if (s === Infinity) break;
      if (s <= field.dist[path[a]] - field.dist[path[b]] + 1e-9) { to = b; len = s; }
    }
    over += len; plan += hyp(g.X(path[a]) - g.X(path[to]), g.Y(path[a]) - g.Y(path[to])); a = to;
  }
  return { over, plan };
}

// ---- rail ----
// Every rail line cut into ~2 m pieces, joined where a line starts on another. A profile exists exactly when no
// "must be above" is out of reach of a "must be below" at 2.5 %, measured along the track, junctions included.
function railNetwork(g, json, steel) {
  const lines = json.routes.filter((r) => r.kind === 'rail').map((r) => {
    const x = [], y = [], s = []; let run = 0;
    r.points.forEach((p, k) => {
      const q = r.points[k + 1], len = q ? hyp(q[0] - p[0], q[1] - p[1]) : 0, parts = q ? Math.max(1, Math.ceil(len / 2)) : 1;
      for (let j = 0; j < parts; j++) { x.push(q ? p[0] + (q[0] - p[0]) * j / parts : p[0]); y.push(q ? p[1] + (q[1] - p[1]) * j / parts : p[1]); s.push(run + len * j / parts); }
      run += len;
    });
    const lo = [], hi = [];
    x.forEach((_, k) => { const w = g.waterAt(x[k], y[k]), z = g.ground(x[k], y[k]); lo.push(w === null ? z - 6 : w + 1); hi.push(w === null ? z + 6 : Infinity); });
    return { r, x, y, s, len: run, lo, hi, lo0: lo.slice(), hi0: hi.slice(), ties: [], from: Infinity };
  });
  const ties = [];
  for (const l of lines) {
    l.gap = hyp(l.x[0] - steel.x, l.y[0] - steel.y); if (l.gap <= 260) l.from = 0;
    for (const o of lines) if (o !== l) {
      let k = 0, d = Infinity; o.x.forEach((_, q) => { const e = hyp(o.x[q] - l.x[0], o.y[q] - l.y[0]); if (e < d) { d = e; k = q; } });
      if (d <= 15) { ties.push([l, o, k]); l.ties.push(o.r.id); }
    }
  }
  for (let again = true; again;) {                       // track length from the steelworks to each line's start
    again = false; for (const [l, o, k] of ties) if (o.from + o.s[k] < l.from - 1e-6) { l.from = o.from + o.s[k]; again = true; }
  }
  const spread = (v, s, sign) => {                       // lower bounds fall away at 2.5 %, upper bounds rise
    let moved = false; const pull = (k, j) => { const w = v[j] - sign * 0.025 * Math.abs(s[k] - s[j]); if (sign * (w - v[k]) > 1e-9) { v[k] = w; moved = true; } };
    for (let k = 1; k < v.length; k++) pull(k, k - 1); for (let k = v.length - 2; k >= 0; k--) pull(k, k + 1); return moved;
  };
  for (let again = true; again;) {
    again = false;
    for (const l of lines) { if (spread(l.lo, l.s, 1)) again = true; if (spread(l.hi, l.s, -1)) again = true; }
    for (const [l, o, k] of ties) {
      const a = Math.max(l.lo[0], o.lo[k]), b = Math.min(l.hi[0], o.hi[k]);
      if (a > l.lo[0] + 1e-9 || a > o.lo[k] + 1e-9 || b < l.hi[0] - 1e-9 || b < o.hi[k] - 1e-9) again = true;
      l.lo[0] = o.lo[k] = a; l.hi[0] = o.hi[k] = b;
    }
  }
  return { lines, ties };
}
// Tightest curve, from three points about 30 m apart, 18 m and 10 m, so neither a short arc
// nor a kink can hide. The bend is taken 1 cm less than it measures: that is the file's rounding, and all of 150 m's bend over 10 m is 33 cm. Long pieces are cut up first, or a sharp corner between two of
// them would pass for a wide curve; the drawn points themselves are used, since points on their chords lie off the arc.
function tightest(points) {
  const p = [], s = []; let run = 0;
  points.forEach((a, k) => {
    const b = points[k + 1], len = b ? hyp(b[0] - a[0], b[1] - a[1]) : 0, parts = len > 15 ? Math.ceil(len / 12) : 1;
    for (let j = 0; j < parts; j++) { p.push(b ? [a[0] + (b[0] - a[0]) * j / parts, a[1] + (b[1] - a[1]) * j / parts] : a); s.push(run + len * j / parts); }
    run += len;
  });
  let best = { r: Infinity };
  for (const arm of [10, 18, 28]) for (let k = 1; k < p.length - 1; k++) {
    let a = k, b = k; while (a > 0 && s[k] - s[a] < arm) a--; while (b < p.length - 1 && s[b] - s[k] < arm) b++;
    if (s[k] - s[a] < 10 || s[b] - s[k] < 10) continue;
    const cross = Math.abs((p[k][0] - p[a][0]) * (p[b][1] - p[a][1]) - (p[k][1] - p[a][1]) * (p[b][0] - p[a][0]));
    const wide = hyp(p[b][0] - p[a][0], p[b][1] - p[a][1]), r = hyp(p[k][0] - p[a][0], p[k][1] - p[a][1]) * hyp(p[b][0] - p[k][0], p[b][1] - p[k][1]) * wide / (2 * Math.max(cross - 0.01 * wide, 1e-12));
    if (r < best.r) best = { r, x: p[k][0], y: p[k][1] };
  }
  return best;
}

// The line a train takes past a branch's start: the parent's last 100 m before the join, then the branch's first 100 m.
function throughJoin(l, o, k) {
  const before = [], after = []; let s = 0;
  o.r.points.forEach((p, i, all) => { if (i) s += hyp(p[0] - all[i - 1][0], p[1] - all[i - 1][1]); if (s < o.s[k] - 3 && s > o.s[k] - 100) before.push(p); });
  if (o.s[k] > 100 || !before.length) before.unshift([o.x[Math.max(0, k - 50)], o.y[Math.max(0, k - 50)]]);
  s = 0; l.r.points.forEach((p, i, all) => { if (i) s += hyp(p[0] - all[i - 1][0], p[1] - all[i - 1][1]); if (i <= 1 || s < 100) after.push(p); });
  return [...before.filter((p) => hyp(p[0] - after[0][0], p[1] - after[0][1]) > 3), ...after];
}
// Height of an exported profile [[s, z], ...] at s.
const heightAt = (prof, s) => { let k = 1; while (k < prof.length - 1 && prof[k][0] < s) k++; const [a, za] = prof[k - 1], [b, zb] = prof[k]; return za + (zb - za) * Math.max(0, Math.min(1, (s - a) / (b - a || 1))); };

// ---- the checks ----
// anySize: skip the 2,017-sample demand (the tests' small worlds).
export function verify(json, pngBytes, { anySize = false } = {}) {
  const checks = [];
  const check = (id, title, run) => {
    const items = []; let failed = null;
    try { run((ok, text, extra = {}) => items.push({ ok: !!ok, text, ...extra }), (text) => items.push({ ok: true, note: true, text })); } catch (e) { failed = e; }
    if (failed) items.push({ ok: false, text: `could not be checked: ${failed.message}` });
    checks.push({ id, title, ok: items.length > 0 && items.every((i) => i.ok), items });
  };
  let g, field, png;
  const need = (v, what) => { if (v === undefined || v === null) throw new Error(`${what} is missing`); return v; };
  const site = (id) => need(json.sites.find((s) => s.id === id), `site ${id}`);
  const region = (id) => need(json.regions.find((r) => r.id === id), `region ${id}`);

  check('format', 'The files follow the brief', (item) => {
    png = readGrey16(pngBytes);
    item(png.width === png.height && png.width === json.height.samples, `height.png is ${png.width} x ${png.height}, 16-bit grey; world.json says ${json.height.samples}`);
    if (!anySize) item(png.width === 2017 && json.height.spacing_m === 4, `2,017 samples, 4 m apart: ${png.width}, ${json.height.spacing_m} m`);
    item(json.size_m === 8064 && json.height.min_m === -60 && json.height.max_m === 1440 && json.sea_level_m === 0 && json.version === 1, `${json.size_m} m square, ${json.height.min_m} to ${json.height.max_m} m, sea at ${json.sea_level_m}, version ${json.version}`);
    const gaps = [], want = (o, where, keys) => keys.split(' ').forEach((k) => { if (o?.[k] === undefined) gaps.push(`${where}.${k}`); });
    want(json, 'world', 'units start regions water deposits sites routes'); want(json.height, 'height', 'file samples spacing_m min_m max_m'); want(json.start, 'start', 'x y');
    json.regions.forEach((r) => { want(r, r.id, 'id name eras polygon climate landmark why'); want(r.climate, `${r.id}.climate`, 'mean_c swing_c wind_from_deg wind_m_s'); if (typeof r.landmark !== 'string') gaps.push(`${r.id}.landmark as text`); });
    json.water.forEach((w) => { want(w, w.id, 'id kind surface_m deep_water_c polygon'); if (!['lake', 'river', 'sea', 'glacier'].includes(w.kind)) gaps.push(`${w.id}: kind ${w.kind}`); if (w.kind === 'river') want(w, w.id, 'line width_m'); if (w.kind === 'lake' && (typeof w.frozen !== 'boolean' || typeof w.surface_m !== 'number')) gaps.push(`${w.id}: frozen (true or false) and surface_m (a number)`); });
    json.deposits.forEach((d, k) => { want(d, `deposit ${d.resource ?? k}`, 'resource x y radius_m depth_m grade kind region'); if (!['rich', 'deep'].includes(d.kind)) gaps.push(`${d.resource}: kind ${d.kind}`); });
    json.sites.forEach((s) => want(s, s.id, 'id era x y flat_m')); json.routes.forEach((r) => { want(r, r.id, 'id kind era points'); if (r.kind === 'rail' && !(r.max_grade <= 0.025)) gaps.push(`${r.id}: max_grade ${r.max_grade}`); });
    item(!gaps.length, gaps.length ? `missing or wrong: ${gaps.join(', ')}` : 'every field of the brief is there');
    g = build(json, png); field = walkFrom(g, json.start.x, json.start.y);
  });

  const grounded = () => need(field, 'a readable map');
  const walks = new Map(), walk = (o) => { if (!walks.has(o)) walks.set(o, walkTo(g, field, o.x, o.y)); return walks.get(o); };
  const inReach = (w, era) => w.over <= REACH[era][1] && w.plan >= REACH[era][0] && w.over < Infinity;
  check('reach', 'Reach: walking distance from the start', (item) => {
    grounded();
    const say = (name, era, w, where) => item(inReach(w, era), `Era ${era} ${name}: ${w.over === Infinity ? 'no walkable way' : `${m(w.over)} on the ground, ${m(w.plan)} in plan`}${where} (${REACH[era][0] ? `${REACH[era][0]} to ` : 'up to '}${REACH[era][1]} m)`, { value: w.over, limit: REACH[era] });
    for (const [res, [era]] of Object.entries(NEEDS)) {
      const all = json.deposits.filter((d) => d.resource === res).map((d) => ({ d, w: walk(d) })).sort((a, b) => a.w.over - b.w.over);
      if (all.length) say(res, era, all[0].w, ` to ${at(all[0].d.x, all[0].d.y)}`); else item(false, `Era ${era} ${res}: no deposit`);
    }
    for (const [id, [era]] of Object.entries(SITES)) say(`site ${id}`, era, walk(site(id)), '');
  });

  check('order', 'Order: no era needs a later region', (item) => {
    for (const [res, [era]] of Object.entries(NEEDS)) {
      const first = json.deposits.filter((d) => d.resource === res).map((d) => Math.min(...region(d.region).eras));
      item(first.some((e) => e <= era), `${res} (Era ${era}): its earliest region opens in Era ${first.length ? Math.min(...first) : 'none'}`);
    }
    for (const d of json.deposits) { const o = toPolygon(d.x, d.y, region(d.region).polygon); if (o > 250) item(false, `${d.resource} at ${at(d.x, d.y)} is ${m(o)} outside ${d.region} (250 m allowed)`); }
  });

  check('flat', 'Flat: every site at its size', (item) => {
    grounded();
    for (const [id, [, along, across]] of Object.entries(SITES)) {
      const s = site(id), f = frame(s), limit = id === 'runway' ? 0.01 : 0.03, R = hyp(f.L, f.W), { n, sp } = g;
      let worst = { v: 0 }, wet = 0, count = 0;
      const isIn = (i) => { const [u, v] = f.local(g.X(i), g.Y(i)); return Math.abs(u) <= f.L + 1e-6 && Math.abs(v) <= f.W + 1e-6; };
      const c0 = Math.max(0, Math.floor((s.x - R + g.half) / sp)), c1 = Math.min(n - 1, Math.ceil((s.x + R + g.half) / sp)), r0 = Math.max(0, Math.floor((g.half - s.y - R) / sp)), r1 = Math.min(n - 1, Math.ceil((g.half - s.y + R) / sp));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * n + c; if (!isIn(i)) continue;
        count++; if (g.kind[i]) wet++;
        for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
          if (c + dc < 0 || c + dc >= n || r + dr >= n || !isIn(i + dr * n + dc)) continue;
          const v = Math.abs(g.h[i + dr * n + dc] - g.h[i]) / (sp * hyp(dc, dr)); if (v > worst.v) worst = { v, x: g.X(i), y: g.Y(i) };
        }
      }
      item(count > 3 && worst.v < limit, `${id}: steepest ${pct(worst.v)}${worst.v ? ` at ${at(worst.x, worst.y)}` : ''}, under ${pct(limit)} wanted; ${count} samples`, { value: worst.v, limit });
      if (wet) item(false, `${id}: ${wet} of its samples are under water`);
      if (s.flat_m[0] < along || s.flat_m[1] < across) item(false, `${id} is ${s.flat_m.join(' x ')} m; the brief asks ${along} x ${across}`);
      if (f.corners().some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > g.half)) item(false, `${id} hangs over the map's edge`);
    }
  });

  check('rail', 'Rail: from the steelworks to every later region', (item, note) => {
    grounded();
    const { lines, ties } = railNetwork(g, json, site('steelworks'));
    for (const l of lines) {
      item(l.from < Infinity, l.from < Infinity ? `${l.r.id}: ${m(l.len)} long, starts ${l.gap <= 260 ? `${m(l.gap)} from the steelworks` : `on ${l.ties.join(', ')}, ${m(l.from)} down the line`}` : `${l.r.id}: starts ${m(l.gap)} from the steelworks (260 m allowed) and on no connected line (15 m allowed)`);
      let over = { v: -Infinity }; l.lo.forEach((v, k) => { if (v - l.hi[k] > over.v) over = { v: v - l.hi[k], k }; });
      item(over.v <= 0.01, over.v <= 0.01 ? `${l.r.id}: a 2.5 % profile within 6 m of the ground exists, ${(-over.v).toFixed(1)} m to spare at its tightest` : `${l.r.id}: no 2.5 % profile within 6 m of the ground: ${over.v.toFixed(1)} m short by ${at(l.x[over.k], l.y[over.k])}`, { value: over.v, limit: 0 });
      const c = tightest(l.r.points);
      item(c.r >= 147, `${l.r.id}: tightest curve ${c.r > 20000 ? 'straight' : `${m(c.r)} at ${at(c.x, c.y)}`} (150 m, 2 % tolerance)`, { value: c.r, limit: 150 });
      if (l.x.some((x, k) => Math.max(Math.abs(x), Math.abs(l.y[k])) > g.half)) item(false, `${l.r.id} leaves the map`);
    }
    // Through each junction, from the steelworks' side. A line that starts at the steelworks itself has no junction to take.
    for (const [l, o, k] of ties) if (l.from > 0 && o.from < Infinity && Math.abs(o.from + o.s[k] - l.from) < 1e-3) {
      const c = tightest(throughJoin(l, o, k));
      item(c.r >= 147, `${l.r.id} off ${o.r.id}: tightest curve through the junction ${c.r > 20000 ? 'straight' : `${m(c.r)} at ${at(c.x, c.y)}`} (150 m, 2 % tolerance)`, { value: c.r, limit: 150 });
    }
    // The track heights in the file: 2.5 % at most, within 6 m of the ground, 1 m clear of water, one height at a junction.
    for (const l of lines) {
      const p = l.r.profile; if (!(p?.length > 1)) { item(false, `${l.r.id}: no profile in world.json`); continue; }
      let steep = 0, gap = 0, worst = { v: 0 }, low = { v: Infinity };
      for (let k = 1; k < p.length; k++) { const d = p[k][0] - p[k - 1][0]; gap = Math.max(gap, d); steep = Math.max(steep, d > 0 ? Math.abs(p[k][1] - p[k - 1][1]) / d : Infinity); }
      item(p[0][0] === 0 && Math.abs(p.at(-1)[0] - l.len) < 0.5 && gap <= 20, `${l.r.id}: its profile covers ${m(p.at(-1)[0])} of ${m(l.len)}, points at most ${gap.toFixed(1)} m apart (20 m allowed)`);
      l.s.forEach((s, k) => { const z = heightAt(p, s), w = g.waterAt(l.x[k], l.y[k]), v = z - g.ground(l.x[k], l.y[k]); if (w === null) { if (Math.abs(v) > Math.abs(worst.v)) worst = { v, k }; } else if (z - w < low.v) low = { v: z - w, k }; });
      item(steep <= 0.0251, `${l.r.id}: its profile climbs at most ${pct(steep)} (2.5 %)`, { value: steep, limit: 0.025 });
      item(Math.abs(worst.v) <= 6.01, `${l.r.id}: its deepest cut or fill is ${Math.abs(worst.v).toFixed(1)} m${worst.k === undefined ? '' : ` ${worst.v > 0 ? 'above' : 'below'} the ground at ${at(l.x[worst.k], l.y[worst.k])}`} (6 m)`, { value: worst.v, limit: 6 });
      if (low.v < Infinity) item(low.v >= 0.99, `${l.r.id}: its lowest crossing is ${low.v.toFixed(2)} m over the water at ${at(l.x[low.k], l.y[low.k])} (1 m at least)`, { value: low.v, limit: 1 });
    }
    for (const [l, o, k] of ties) if (l.r.profile?.length > 1 && o.r.profile?.length > 1) { const d = Math.abs(l.r.profile[0][1] - heightAt(o.r.profile, o.s[k])); item(d <= 0.1, `${l.r.id} meets ${o.r.id} ${d.toFixed(2)} m apart in height (0.1 m allowed)`); }
    for (const [id, main] of Object.entries(LATER)) {
      const s = site(main), limit = Math.max(...s.flat_m) / 2 + 200, tries = []; region(id);
      for (const l of lines) if (l.r.serves === id && l.from < Infinity) { const d = hyp(l.x.at(-1) - s.x, l.y.at(-1) - s.y); tries.push({ ok: d <= limit, total: l.from + l.len, text: `rail ${l.r.id} ends ${m(d)} from ${main} (${m(limit)} allowed)` }); }
      if (BY_ROPE.includes(id)) for (const r of json.routes) if (r.kind === 'ropeway' && r.serves === id) {
        const p = r.points[0], e = r.points.at(-1), d = hyp(e[0] - s.x, e[1] - s.y), len = length(r.points);
        let gap = Infinity, total = Infinity;             // boards at each line's nearest point, if within 120 m
        for (const l of lines) if (l.from < Infinity) {
          let q = Infinity, s = 0; l.x.forEach((x, k) => { const e = hyp(x - p[0], l.y[k] - p[1]); if (e < q) { q = e; s = l.s[k]; } });
          gap = Math.min(gap, q); if (q <= 120) total = Math.min(total, l.from + s + len);
        }
        tries.push({ ok: d <= limit && gap <= 120 && len <= 1500, total, text: `ropeway ${r.id}, ${m(len)} long (1500 m allowed), boards ${m(gap)} from the rail (120 m), ends ${m(d)} from ${main} (${m(limit)})` });
      }
      const best = tries.filter((t) => t.ok).sort((a, b) => a.total - b.total)[0];
      item(best, best ? `${id}: ${best.text}; ${m(best.total)} from the steelworks in all` : `${id}: ${tries.map((t) => t.text).join('; ') || 'no connected route serves it'}`, { value: best?.total });
    }
    for (const r of json.routes) { const e = json.regions.find((q) => q.id === r.serves)?.eras; if (r.kind !== 'air' && e && r.era > Math.min(...e)) note(`${r.id} opens in Era ${r.era}, later than ${r.serves} (Era ${Math.min(...e)})`); }
  });

  // Nearest sample to a site's edge that is `ok`. -> metres and where
  const fromEdge = (s, ok) => {
    const f = frame(s); let best = { d: Infinity };
    for (let i = 0; i < g.n * g.n; i++) if (ok(i)) { const [u, v] = f.local(g.X(i), g.Y(i)), d = hyp(Math.max(0, Math.abs(u) - f.L), Math.max(0, Math.abs(v) - f.W)); if (d < best.d) best = { d, i }; }
    return best;
  };
  check('sink', 'Cold sink: deep water by the power site', (item, note) => {
    grounded();
    const s = site('power'), open = fromEdge(s, (i) => !g.frozen[i] && g.depth(i) >= 8), any = fromEdge(s, (i) => g.depth(i) >= 8);
    item(open.d <= 500, open.i === undefined ? 'no open water 8 m deep anywhere' : `open water 8 m deep is ${m(open.d)} from the site's edge, at ${at(g.X(open.i), g.Y(open.i))} (500 m allowed)`, { value: open.d, limit: 500 });
    if (open.d > 500 && any.d <= 500) note(`frozen water that deep is ${m(any.d)} away, but doesn't count here`);
  });

  check('airfield', 'Airfield: away from the steelworks, clear approaches', (item) => {
    grounded();
    const s = site('runway'), t = site('steelworks'), f = frame(s), [tu, tv] = f.local(t.x, t.y), near = hyp(Math.max(0, Math.abs(tu) - f.L), Math.max(0, Math.abs(tv) - f.W));
    item(near >= 3000, `the runway's nearest point is ${m(near)} from the steelworks (3000 m at least)`, { value: near, limit: 3000 });
    for (const dir of [-1, 1]) {
      const [ex, ey] = f.point(dir * f.L, 0), z = g.ground(ex, ey); let worst = { over: -Infinity }, far = 0;
      for (let i = 0; i < g.n * g.n; i++) {
        const [u, v] = f.local(g.X(i), g.Y(i)), d = u * dir - f.L; if (d <= 0 || d > 2500 || Math.abs(v) > 150) continue;
        const over = g.top(i) - z - d / 33; far = Math.max(far, d); if (over > worst.over) worst = { over, d, i };
      }
      // One 16-bit height step is let through: next to the threshold the slope has risen less than that.
      item(!(worst.over > STEP_M + 1e-6), worst.i === undefined ? `end ${at(ex, ey)}: at the map's edge` : `end ${at(ex, ey)}, clear for ${m(far)}: highest ground is ${Math.abs(worst.over).toFixed(1)} m ${worst.over > 0 ? 'above' : 'below'} the 1-in-33 slope, ${m(worst.d)} out at ${at(g.X(worst.i), g.Y(worst.i))}`, { value: worst.over, limit: 0 });
    }
  });

  check('early', 'Early Access: Eras 1 to 3 in one closed square', (item) => {
    grounded();
    const e = need(json.early_access, 'early_access'), { n, sp } = g, within = (x, y) => Math.abs(x - e.x) <= 1500 && Math.abs(y - e.y) <= 1500;
    item(within(json.start.x, json.start.y) && Math.max(Math.abs(e.x), Math.abs(e.y)) <= g.half - 1500, `3 x 3 km about ${at(e.x, e.y)}, on the map, with the start inside`);
    for (const [res, [era]] of Object.entries(NEEDS)) if (era <= 3) {   // the deposit inside must be one that is in reach
      const ok = json.deposits.some((d) => d.resource === res && within(d.x, d.y) && inReach(walk(d), era)); item(ok, `${res}: ${ok ? 'inside, in reach' : 'no deposit both inside and in reach'}`);
    }
    for (const [id, [era]] of Object.entries(SITES)) if (era <= 3) { const ok = frame(site(id)).corners().every(([x, y]) => within(x, y)); item(ok, `site ${id}: ${ok ? 'wholly inside' : 'not wholly inside'}`); }
    // Flood the square from the start; an exit is an edge sample with a walkable step out of the square.
    const c0 = Math.max(0, Math.ceil((e.x - 1500 + g.half) / sp - 1e-9)), c1 = Math.min(n - 1, Math.floor((e.x + 1500 + g.half) / sp + 1e-9));
    const r0 = Math.max(0, Math.ceil((g.half - e.y - 1500) / sp - 1e-9)), r1 = Math.min(n - 1, Math.floor((g.half - e.y + 1500) / sp + 1e-9));
    const seen = new Uint8Array(n * n), todo = [g.cell(json.start.x, json.start.y)], exit = new Set(); seen[todo[0]] = 1;
    while (todo.length) {
      const i = todo.pop();
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if ((dc || dr) && g.canStep(i, dc, dr)) {
        const c = i % n + dc, r = Math.floor(i / n) + dr, j = r * n + c;
        if (c < c0 || c > c1 || r < r0 || r > r1) exit.add(i); else if (!seen[j]) { seen[j] = 1; todo.push(j); }
      }
    }
    // Round the edge once. Exits with nothing but water between them are one opening: a river may run through the pass.
    const ring = [];
    for (let c = c0; c < c1; c++) ring.push(r0 * n + c); for (let r = r0; r < r1; r++) ring.push(r * n + c1);
    for (let c = c1; c > c0; c--) ring.push(r1 * n + c); for (let r = r1; r > r0; r--) ring.push(r * n + c0);
    const from = ring.findIndex((i) => !exit.has(i) && !g.kind[i]), turned = from < 0 ? ring : [...ring.slice(from), ...ring.slice(0, from)], openings = []; let open = null;
    turned.forEach((i, k) => {
      if (exit.has(i)) { if (!open) openings.push(open = { a: i, first: k }); open.b = i; open.last = k; } else if (!g.kind[i]) open = null;
    });
    const wide = openings.map((o) => (o.last - o.first + 1) * sp), list = openings.map((o, k) => `${m(wide[k])} from ${at(g.X(o.a), g.Y(o.a))} to ${at(g.X(o.b), g.Y(o.b))}`);
    item(openings.length === 1, `${openings.length} way${openings.length === 1 ? '' : 's'} out${list.length ? `: ${list.slice(0, 6).join('; ')}${list.length > 6 ? '; ...' : ''}` : ''} (one wanted)`, { value: openings.length, limit: 1 });
    if (openings.length) item(Math.max(...wide) <= 400, `widest way out: ${m(Math.max(...wide))} (400 m allowed)`, { value: Math.max(...wide), limit: 400 });
  });

  check('deposits', 'Deposits: all 22 resources, on the right ground', (item) => {
    grounded();
    const wet = []; for (let i = 0; i < g.n * g.n; i++) if (g.kind[i]) wet.push(i);
    for (const [res, [, kind, byWater]] of Object.entries(NEEDS)) {
      const all = json.deposits.filter((d) => d.resource === res); if (!all.length) { item(false, `${res}: no deposit`); continue; }
      for (const d of all) {
        const top = g.waterAt(d.x, d.y), under = top === null ? 0 : top - g.ground(d.x, d.y); if (under > WADE) item(false, `${res} at ${at(d.x, d.y)} lies under ${under.toFixed(1)} m of water (${WADE} m allowed)`);
        const on = json.geology.some((q) => q.kind === kind && inside(q.polygon, d.x, d.y));
        let near = Infinity; if (byWater) for (const i of wet) { const q = hyp(g.X(i) - d.x, g.Y(i) - d.y); if (q < near) near = q; }
        item(on && (!byWater || near <= 150), `${res} at ${at(d.x, d.y)}: ${on ? 'on' : 'NOT on'} ${kind}${byWater ? `, water ${m(near)} away (150 m allowed)` : ''}`);
      }
    }
    for (const d of json.deposits) if (!NEEDS[d.resource]) item(false, `unknown resource ${d.resource}`);
    const k = json.later_starts?.length ?? 0; item(k === 1 || k === 2, `${k} later starting points (1 or 2 wanted)`);
  });

  check('heights', 'Heights: no dry ground below the sea, nothing cut off', (item) => {
    grounded();
    let cut = 0, cutAt, low = 0, worst = 0, lowAt;
    // A sample on an outline can fall either side of it once the file has rounded the outline to 10 cm.
    const onEdge = (i) => json.water.some((w) => w.kind === 'river' ? toLine(g.X(i), g.Y(i), w.line) <= w.width_m / 2 + 0.15 : w.kind !== 'glacier' && toLine(g.X(i), g.Y(i), [...w.polygon, w.polygon[0]]) <= 0.15);
    for (let i = 0; i < g.n * g.n; i++) {
      if (png.values[i] === 0 || png.values[i] === 65535) { cut++; cutAt ??= i; }
      if (!g.kind[i] && g.h[i] < -STEP_M && !onEdge(i)) { low++; if (g.h[i] < worst) { worst = g.h[i]; lowAt = i; } }
    }
    item(!cut, cut ? `${cut} samples sit at the very limit (-60 or 1440 m), first at ${at(g.X(cutAt), g.Y(cutAt))}` : 'no sample sits at -60 or 1440 m');
    item(!low, low ? `${low} dry samples lie below sea level, the lowest ${worst.toFixed(2)} m at ${at(g.X(lowAt), g.Y(lowAt))}` : 'no dry ground lies below sea level');
  });

  check('rivers', 'Rivers: downhill to a lake or the sea', (item) => {
    grounded();
    const rivers = json.water.filter((w) => w.kind === 'river'); item(rivers.length, `${rivers.length} rivers`);
    // Where a river ends, following it through the rivers it joins. `via` holds the ones already passed: no circles.
    const outlet = (r, via = [r]) => {
      const [x, y, z] = r.line.at(-1), still = json.water.find((w) => (w.kind === 'lake' || w.kind === 'sea') && toPolygon(x, y, w.polygon) <= 2 * g.sp);
      if (still) return { ok: z >= still.surface_m - 0.05, text: `ends in ${still.id}, ${(z - still.surface_m).toFixed(2)} m above its surface` };
      let bad = `ends at ${at(x, y)}, in no lake, sea or river that reaches one`;
      for (const o of rivers) {
        if (via.includes(o)) continue;
        let near = { d: Infinity };
        for (let k = 1; k < o.line.length; k++) { const a = o.line[k - 1], b = o.line[k], q = toSegment(x, y, a, b); if (q.d < near.d) near = { d: q.d, z: a[2] + (b[2] - a[2]) * q.t }; }
        if (near.d > Math.max(20, o.width_m / 2)) continue;
        const up = z - near.z, text = `joins ${o.id}, ${near.d.toFixed(1)} m from its line and ${up.toFixed(2)} m above its surface`;
        if (up < -0.01 || up > 3 + 0.01) { bad = `${text} (0 to 3 m wanted)`; continue; }   // 1 cm: the file's rounding
        const on = outlet(o, [...via, o]); if (on.ok) return { ok: true, text: `${text}, which ${on.text}` };
        bad = `${text}, but ${o.id} ${on.text}`;
      }
      return { ok: false, text: bad };
    };
    for (const r of rivers) {
      const p = r.line; let rise = 0, where = 0, dry = 0, run = 0;
      for (let k = 1; k < p.length; k++) {
        if (p[k][2] - p[k - 1][2] > rise) { rise = p[k][2] - p[k - 1][2]; where = k; }
        run = g.ground(p[k][0], p[k][1]) >= p[k][2] ? run + hyp(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]) : 0; dry = Math.max(dry, run);
      }
      item(rise <= 1e-6, rise > 1e-6 ? `${r.id} rises ${rise.toFixed(2)} m at ${at(...p[where])}` : `${r.id}: falls from ${p[0][2]} to ${p.at(-1)[2]} m over ${m(length(p))}, never rising`);
      const e = outlet(r); item(e.ok, `${r.id} ${e.text}`);
      item(dry <= 2 * g.sp, `${r.id}: longest stretch where the ground stands above the water ${m(dry)} (${m(2 * g.sp)} allowed)`);
    }
  });
  return { ok: checks.every((c) => c.ok), checks, walk: '16-neighbour Dijkstra on every sample, then pulled straight' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), folder = args.find((a) => !a.startsWith('--'));
  const dir = folder ? pathToFileURL(folder.replace(/\/*$/, '/')) : new URL('../world/export/', import.meta.url);
  const json = JSON.parse(readFileSync(new URL('world.json', dir), 'utf8')), res = verify(json, readFileSync(new URL('height.png', dir)));
  if (args.includes('--json')) console.log(JSON.stringify(res, (k, v) => v === Infinity ? 'Infinity' : v, 1));
  else {
    for (const c of res.checks) { console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.title}`); for (const i of c.items) console.log(`      ${i.note ? 'note' : i.ok ? 'ok  ' : 'FAIL'}  ${i.text}`); }
    console.log(`\n${res.ok ? 'PASS' : 'FAIL'}: ${res.checks.filter((c) => c.ok).length} of ${res.checks.length} checks. Walking: ${res.walk}.`);
  }
  process.exitCode = res.ok ? 0 : 1;
}
