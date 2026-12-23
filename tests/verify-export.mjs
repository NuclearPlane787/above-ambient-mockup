// The second pair of eyes: re-does the map's checks from the exported files alone.
//   node tests/verify-export.mjs [folder] [--json] [--allow-missing]
// Default folder world/export/; exit code 1 if anything fails. With --allow-missing a file or field that is not
// exported yet is said to be so and doesn't count; without it, it is a failure.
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
//    itself gets there: within 20 m of its line (or inside its width), 0 to 3 m above its surface;
//  * places: deposits less than 250 m apart are one place, also when a third one between them links them up, and one
//    that nobody can walk to is no place at all;
//  * empty land: dry land is everything that isn't lake, river or sea, so a glacier's ice counts as land;
//  * no hub: the busiest 400 m square may lie anywhere (moved in 50 m steps), not only on a fixed grid;
//  * two sites for an era count only at that era's full size, and every site in the file has to be flat, not just the seven;
//  * a site's cold sink is one water, open, and big enough by our own sum, whatever the file says;
//  * borders: the spread of temperatures inside any 100 m of the line. A cliff excuses the 100 m that touch its face, as
//    far as the ground there is in truth too steep to walk; ice, the 100 m that hold the edge itself. A region without a
//    main site is judged at its first site, or else at its middle.
//  * one of a kind: the regions' landmarks, the formations, and a waymark called "The ..." whose kind no other such one has.
//    In view: from 1.7 m above the middle of a 32 m square, at least 2 degrees of it above its foot stand clear of all land
//    between; the land it is made of itself doesn't count as between. Trees are left out;
//  * a formation's mesh has to be a sound glTF file, to stand where the file says, and to have the size it says.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
// v0.2.0, from briefs/V0-2-0.md, part 1
const PLACES = { 1: 4, 2: 4, 3: 4, 4: 3, 5: 3, 6: 2, 7: 2, 8: 2 }, APART = 250;      // separate places for each resource, by era
const FAR = 1000, MOST_FAR = 0.15, MEDIAN = 500;                                      // empty land
const SQUARE = 400, SPOTS = 150, MOST_THROUGH = 0.3, SEEDS = [31, 4517, 880301];      // no hub. The seeds are this file's own
const CHOICE = { 4: [400, 400], 5: [300, 300], 6: [100, 100] }, ON_FOOT = 8000;       // eras that must have two sites, and their size
const LAKE_W_M2 = 200, RIVER_MW = 21, SINK_NEAR = 1500, LOAD_MW = { 4: 40, 5: 200 };  // the loads are the brief's placeholders
const MOST_C = 5, PER_M = 100;                                                        // no sudden borders
// v0.3.0, from briefs/V0-3-0.md, part 1
const NEAR = 600, CLEAR = 2, EYE = 1.7, STAND = 32, EXACT = 0.8, EXACT_HOME = 0.85;   // knowing exactly where you are
const FILE_KB = 400, FILES_MB = 12;                                                   // the formations' meshes

// ---- reading ----
// A plain grey PNG of 8 or 16 bits a pixel. `values` has one number a pixel, first row first.
export function readGrey(file, bits, name) {
  if (file.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error(`${name} is not a PNG`);
  const w = file.readUInt32BE(16), hgt = file.readUInt32BE(20), depth = file[24], type = file[25], lace = file[28], z = [], n = bits / 8;
  if (depth !== bits || type !== 0 || lace) throw new Error(`${name} is ${depth}-bit, colour type ${type}, interlace ${lace}: not plain ${bits}-bit grey`);
  for (let p = 8; p < file.length;) { const len = file.readUInt32BE(p); if (file.toString('latin1', p + 4, p + 8) === 'IDAT') z.push(file.subarray(p + 8, p + 8 + len)); p += len + 12; }
  const s = inflateSync(Buffer.concat(z)), line = w * n, out = new (n === 2 ? Uint16Array : Uint8Array)(w * hgt);
  if (s.length !== (line + 1) * hgt) throw new Error(`${name} holds the wrong amount of data`);
  let up = new Uint8Array(line), cur = new Uint8Array(line);
  for (let y = 0, p = 0; y < hgt; y++) {
    const f = s[p++];
    for (let i = 0; i < line; i++) {
      const a = i >= n ? cur[i - n] : 0, b = up[i], c = i >= n ? up[i - n] : 0;
      let g = 0;
      if (f === 1) g = a; else if (f === 2) g = b; else if (f === 3) g = (a + b) >> 1;
      else if (f === 4) { const da = Math.abs(b - c), db = Math.abs(a - c), dc = Math.abs(a + b - 2 * c); g = da <= db && da <= dc ? a : db <= dc ? b : c; }
      else if (f) throw new Error(`${name}: filter ${f}`);
      cur[i] = s[p++] + g;
    }
    if (n === 2) for (let x = 0; x < w; x++) out[y * w + x] = cur[2 * x] * 256 + cur[2 * x + 1]; else out.set(cur, y * w);
    [up, cur] = [cur, up];
  }
  return { width: w, height: hgt, values: out };
}
export const readGrey16 = (file, name = 'height.png') => readGrey(file, 16, name);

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

// A river's width at a point of its line: the point's fourth number, or one width for the whole river (its mouth's).
const widthOf = (r, p) => p[3] ?? r.width_m;

// ---- the map as grids ----
function build(json, png) {
  const n = png.width, sp = json.size_m / (n - 1), half = json.size_m / 2, { min_m, max_m } = json.height;
  const h = Float64Array.from(png.values, (v) => min_m + v * (max_m - min_m) / 65535);
  const kind = new Uint8Array(n * n), level = new Float32Array(n * n), frozen = new Uint8Array(n * n);   // kind: 1 lake, 2 river, 3 sea
  const owner = new Uint8Array(n * n), filled = json.water.map(() => ({ all: 0, wet: 0 }));   // owner: 1 + its place in json.water
  const X = (i) => (i % n) * sp - half, Y = (i) => half - Math.floor(i / n) * sp;
  const col = (x) => (x + half) / sp, row = (y) => (half - y) / sp, clamp = (v) => Math.max(0, Math.min(n - 1, v));
  const cell = (x, y) => clamp(Math.round(row(y))) * n + clamp(Math.round(col(x)));
  const put = (i, k, z, ice, w) => { filled[w].all++; if (h[i] < z) { filled[w].wet++; owner[i] = w + 1; kind[i] = k; level[i] = z; frozen[i] = ice ? 1 : 0; } };
  // Rivers first; a lake or the sea then takes over where they overlap.
  for (const r of json.water.filter((w) => w.kind === 'river')) {
    const near = new Map();
    for (let k = 1; k < r.line.length; k++) {
      const a = r.line[k - 1], b = r.line[k], Ra = widthOf(r, a) / 2, Rb = widthOf(r, b) / 2, R = Math.max(Ra, Rb);
      const c0 = clamp(Math.ceil(col(Math.min(a[0], b[0]) - R))), c1 = clamp(Math.floor(col(Math.max(a[0], b[0]) + R)));
      const r0 = clamp(Math.ceil(row(Math.max(a[1], b[1]) + R))), r1 = clamp(Math.floor(row(Math.min(a[1], b[1]) - R)));
      for (let q = r0; q <= r1; q++) for (let c = c0; c <= c1; c++) {
        const i = q * n + c, { d, t } = toSegment(X(i), Y(i), a, b);
        if (d <= Ra + (Rb - Ra) * t && d < (near.get(i)?.d ?? Infinity)) near.set(i, { d, z: a[2] + (b[2] - a[2]) * t });
      }
    }
    for (const [i, { z }] of near) put(i, 2, z, r.frozen, json.water.indexOf(r));
  }
  for (const w of json.water) {
    if (w.kind !== 'lake' && w.kind !== 'sea') continue;
    for (let q = 0; q < n; q++) {                        // scanline fill
      const y = half - q * sp, xs = [];
      w.polygon.forEach(([x1, y1], k) => { const [x2, y2] = w.polygon[(k + 1) % w.polygon.length]; if (y1 > y !== y2 > y) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1)); });
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(col(xs[k]))); c <= Math.min(n - 1, col(xs[k + 1])); c++) put(q * n + c, w.kind === 'sea' ? 3 : 1, w.surface_m, w.frozen, json.water.indexOf(w));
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
  return { n, sp, half, h, kind, level, frozen, owner, filled, barred, X, Y, cell, ground, waterAt, depth, top, walkZ, wz, square, canStep };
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

// ---- v0.2.0: places, crossings, chance ----
// Deposits less than `apart` metres from each other are one place, and so is a chain of them.
function places(list, apart) {
  const left = new Set(list), out = [];
  for (const d of left) {
    const one = [d]; left.delete(d);
    for (const a of one) for (const b of left) if (hyp(a.x - b.x, a.y - b.y) < apart - 0.1) { one.push(b); left.delete(b); }   // 10 cm: the file's rounding
    out.push(one);
  }
  return out;
}
// Where the straight line from a to b crosses the line `pts`. -> metres from a, for each crossing
function crossings([ax, ay], [bx, by], pts) {
  const out = [], dx = bx - ax, dy = by - ay, len = hyp(dx, dy);
  for (let k = 1; k < pts.length; k++) {
    const [px, py] = pts[k - 1], ex = pts[k][0] - px, ey = pts[k][1] - py, cross = dx * ey - dy * ex; if (!cross) continue;
    const t = ((px - ax) * ey - (py - ay) * ex) / cross, u = ((px - ax) * dy - (py - ay) * dx) / cross;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push(t * len);
  }
  return out;
}
// Park and Miller's dice: the same throws for the same seed, on every machine.
const dice = (seed) => { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; };

// ---- the net: many walks at once ----
// 450 searches over four million samples would take a quarter of an hour. So: a knot about every 16 m, on the sample there
// (or a neighbour, where that one is no ground to stand on), and between knots only straight walks that `straight`
// allows on every square they cross. A search over the net takes about 20 ms.
function weave(g, x, y) {
  const { n, sp, barred, square } = g, step = Math.max(1, Math.round(16 / sp)), N = Math.floor((n - 1) / step) + 1, at = new Int32Array(N * N).fill(-1);
  const room = (c, r) => c < 0 || r < 0 || c >= n || r >= n || barred[r * n + c] ? 0 : square(c, r) + square(c - 1, r) + square(c, r - 1) + square(c - 1, r - 1);
  const about = []; for (let a = -(step >> 1); a <= (step - 1) >> 1; a++) for (let b = -(step >> 1); b <= (step - 1) >> 1; b++) about.push([a, b]);
  about.sort((p, q) => hyp(...p) - hyp(...q));
  for (let R = 0; R < N; R++) for (let C = 0; C < N; C++) {
    let most = 0;
    for (const [a, b] of about) { const v = room(C * step + a, R * step + b); if (v > most) { most = v; at[R * N + C] = (R * step + b) * n + C * step + a; } if (v === 4) break; }
  }
  const ways = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]], long = new Float64Array(N * N * 8).fill(Infinity);
  for (let R = 0; R < N; R++) for (let C = 0; C < N; C++) if (at[R * N + C] >= 0) ways.forEach(([a, b], k) => {
    if (C + a >= N || R + b < 0 || R + b >= N) return;
    const j = at[(R + b) * N + C + a]; if (j >= 0) long[(R * N + C) * 8 + k] = straight(g, at[R * N + C], j);
  });
  const each = (q, f) => ways.forEach(([a, b], k) => {     // every strand of knot q, both ways along it
    const C = q % N, R = (q - C) / N;
    if (long[q * 8 + k] < Infinity) f(q + b * N + a, long[q * 8 + k]);
    if (C - a >= 0 && R - b >= 0 && R - b < N && long[(q - b * N - a) * 8 + k] < Infinity) f(q - b * N - a, long[(q - b * N - a) * 8 + k]);
  });
  // Only what hangs together with the start stays, numbered in the order it is found.
  let from = -1, near = Infinity;
  for (let q = 0; q < N * N; q++) if (at[q] >= 0) { const d = hyp(g.X(at[q]) - x, g.Y(at[q]) - y); if (d < near) { near = d; from = q; } }
  const name = new Int32Array(N * N).fill(-1), list = [from]; name[from] = 0;
  for (const q of list) each(q, (o) => { if (name[o] < 0) { name[o] = list.length; list.push(o); } });
  const first = new Int32Array(list.length + 1), to = [], len = []; let least = Infinity, most = 0;
  list.forEach((q, i) => { each(q, (o, w) => { to.push(name[o]); len.push(w); least = Math.min(least, w); most = Math.max(most, w); }); first[i + 1] = to.length; });
  const knotOf = (i) => { const c = i % n, r = (i - c) / n; return name[Math.min(N - 1, Math.round(r / step)) * N + Math.min(N - 1, Math.round(c / step))]; };   // the knot by a sample, or -1
  return { cells: Int32Array.from(list, (q) => at[q]), knotOf, first, to: Int32Array.from(to), len: Float64Array.from(len), least, most };
}
// Shortest walks from one knot to all the others. Buckets as narrow as the shortest strand, used round and round: exact.
function searcher({ cells, first, to, len, least, most }) {
  const count = cells.length, dist = new Float64Array(count), prev = new Int32Array(count), done = new Int32Array(count).fill(-1);
  const rings = Math.ceil(most / least) + 2, head = new Int32Array(rings), who = new Int32Array(to.length + 1), next = new Int32Array(to.length + 1);
  return (from) => {
    dist.fill(Infinity); head.fill(-1); dist[from] = 0; prev[from] = -1; done.fill(-1);
    let used = 1, waiting = 1, k = 0; head[0] = 0; who[0] = from; next[0] = -1;
    while (waiting) {
      while (head[k] < 0) k = (k + 1) % rings;
      const e = head[k], i = who[e]; head[k] = next[e]; waiting--; if (done[i] === 1) continue; done[i] = 1;
      for (let q = first[i]; q < first[i + 1]; q++) {
        const j = to[q], d = dist[i] + len[q]; if (d >= dist[j]) continue;
        dist[j] = d; prev[j] = i; const b = Math.floor(d / least) % rings; who[used] = j; next[used] = head[b]; head[b] = used++; waiting++;
      }
    }
    return { dist, prev };
  };
}

// ---- v0.3.0: the formations' meshes, and what is in view ----
// A .glb by the standard's own words: two chunks, both a multiple of 4 bytes long, triangles, the box of the places in its accessor. -> { P, N, I } and what's wrong
function readMesh(b) {
  const wrong = [], u32 = (i) => b.readUInt32LE(i); if (b.length < 28 || b.toString('latin1', 0, 4) !== 'glTF' || u32(4) !== 2) return { wrong: ['not a glTF 2.0 file'] };
  if (u32(8) !== b.length) return { wrong: [`says ${u32(8)} bytes and has ${b.length}`] }; const jl = u32(12); if (jl % 4 || 28 + jl > b.length || b.toString('latin1', 16, 20) !== 'JSON') return { wrong: ['its first chunk is no JSON'] };      // cut short or mixed up: nothing after that can be trusted
  const j = JSON.parse(b.toString('utf8', 20, 20 + jl)), at = 20 + jl, bl = u32(at); if (bl % 4 || b.toString('latin1', at + 4, at + 7) !== 'BIN' || at + 8 + bl !== b.length) return { wrong: ['its second chunk is no data'] };
  if (j.asset?.version !== '2.0') wrong.push('no asset version'); const prim = j.meshes?.[0]?.primitives?.[0]; if (!prim || (prim.mode ?? 4) !== 4) return { wrong: [...wrong, 'no triangles'] };
  const read = (k, what) => {
    const a = j.accessors[k], v = j.bufferViews[a.bufferView], size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType], wide = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), one = { 1: 'readUInt8', 2: 'readUInt16LE', 4: a.componentType === 5126 ? 'readFloatLE' : 'readUInt32LE' }[size];
    if (from % size || from % 4 && what !== 'indices') wrong.push(`${what} is out of line`); if (from + a.count * wide * size > bl || v.byteLength < a.count * wide * size) { wrong.push(`${what} runs past the end`); return []; } const o = new Float64Array(a.count * wide), s = a.normalized ? 2 ** (8 * size) - 1 : 1; for (let i = 0; i < o.length; i++) o[i] = b[one](at + 8 + from + i * size) / s; return Object.assign(o, { a });
  };
  const { POSITION, NORMAL, COLOR_0 } = prim.attributes, P = read(POSITION, 'POSITION'), N = read(NORMAL, 'NORMAL'), I = read(prim.indices, 'indices'), C = COLOR_0 === undefined ? [] : read(COLOR_0, 'COLOR_0'), n = P.length / 3;
  for (let k = 0; k < 3; k++) { let lo = Infinity, hi = -Infinity; for (let i = k; i < P.length; i += 3) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; } if (P.a.min?.[k] !== lo || P.a.max?.[k] !== hi) wrong.push(`POSITION's box is off along ${'xyz'[k]}`); }
  if (N.length !== P.length || C.length !== n * 4) wrong.push('not every corner has a normal and a colour'); if (I.some((i) => i >= n) || I.length % 3) wrong.push('a triangle names a corner that is not there'); let bent = 0; for (let i = 0; i < N.length; i += 3) if (Math.abs(hyp(N[i], N[i + 1], N[i + 2]) - 1) > 0.005) bent++; if (bent) wrong.push(`${bent} normals are not 1 long`);
  return { P, N, I, wrong };
}
// From a mesh's own axes (u to its right, v behind it) to the map: its front looks to yaw_deg
const onMap = (f) => { const a = f.yaw_deg * Math.PI / 180; return (u, v) => [f.x + u * Math.cos(a) - v * Math.sin(a), f.y - u * Math.sin(a) - v * Math.cos(a)]; };
// Everything there is one of, from the file: where, how high its foot and its top are, how far round its middle the land is its own
function oneEach(g, json) {
  const land = (x, y) => Math.max(0, g.ground(x, y)), hem = (x, y, r) => { const z = []; for (let a = 0; a < 360; a += 10) z.push(land(x + r * Math.sin(a * Math.PI / 180), y + r * Math.cos(a * Math.PI / 180))); return z.sort((a, b) => a - b)[18]; };
  const named = (json.waymarks ?? []).filter((w) => /^The /.test(w.name) && json.waymarks.filter((o) => o.name === w.name).length === 1), kinds = (json.waymarks ?? []).map((w) => w.kind);   // every waymark's, not only the named ones': a name doesn't make a larch one of a kind
  const hill = (name, x, y, top, r) => ({ name, x, y, top, r, foot: hem(x, y, r) });
  return [...json.regions.map(({ landmark_at: l }) => { const s = json.features?.find((f) => f.id === l.feature); return hill(l.name, l.x, l.y, l.top_m ?? l.z, !s ? 60 : s.kind === 'cone' ? 0.85 * s.r : s.w ?? Math.min(s.r, 160)); }),
    ...(json.formations ?? []).map((f) => (f.file ? { name: f.name, x: f.x, y: f.y, foot: f.z, top: f.z + f.height_m, r: Math.min(40, f.width_m / 2) } : { ...hill(f.name, f.x, f.y, f.z + f.height_m, f.width_m / 2), r: Math.min(40, f.width_m / 2) })),
    ...named.filter((w) => kinds.filter((k) => k === w.kind).length === 1).map((w) => ({ name: w.name, x: w.x, y: w.y, foot: w.z, top: w.z + w.height_m, r: 3 }))];
}
// How many degrees of a thing an eye at (x, y, e) sees over the land between: from sample to sample along the line, the steepest one hides what is below it
function degreesSeen(g, x, y, e, t) {
  const d = hyp(t.x - x, t.y - y); if (d <= t.r + 4) return 90; const deg = (z, s) => Math.atan2(z - e, s) * 57.29577951, top = deg(t.top, d); let low = deg(t.foot, d); if (top - low < CLEAR) return 0;
  const n = Math.floor((d - t.r) / 5), ux = (t.x - x) / d, uy = (t.y - y) / d; for (let k = 1; k <= n; k++) { const s = k * 5, i = g.cell(x + ux * s, y + uy * s), a = deg(Math.max(0, g.top(i)), s); if (a > low) { low = a; if (top - low < CLEAR) return 0; } } return top - low;
}

// ---- the checks ----
// anySize: skip the 2,017-sample demand (the tests' small worlds). files: { read(name) -> bytes or null, list(folder) ->
// names }, the other exported files; only with it do v0.2.0's checks run. only: the ids to run, besides 'format'.
export function verify(json, pngBytes, { anySize = false, files = null, allowMissing = false, only = null } = {}) {
  const checks = [];
  const check = (id, title, run) => {
    if (only && id !== 'format' && !only.includes(id)) return;
    const items = [], note = (text) => items.push({ ok: true, note: true, text }); let failed = null, missing = false;
    // Something the export doesn't hold yet: a failure, or with allowMissing a line that says so.
    const absent = (what) => { missing = true; items.push({ ok: allowMissing, note: allowMissing, text: `not exported yet: ${what}` }); };
    try { run((ok, text, extra = {}) => items.push({ ok: !!ok, text, ...extra }), note, absent); } catch (e) { failed = e; }
    if (failed) items.push({ ok: false, text: `could not be checked: ${failed.message}` });
    checks.push({ id, title, ok: items.length > 0 && items.every((i) => i.ok), ...(missing && { missing }), items });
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
    for (const s of json.sites) if (s.region) { const first = Math.min(...region(s.region).eras); if (first > s.era) item(false, `${s.id} is in use from Era ${s.era}, but ${s.region} opens in Era ${first}`); }
  });

  check('flat', 'Flat: every site at its size', (item) => {
    grounded();
    const others = json.sites.filter((s) => !SITES[s.id]).map((s) => [s.id, [s.era, ...(CHOICE[s.era] ?? [0, 0])]]);   // second and third choices
    for (const [id, [, along, across]] of [...Object.entries(SITES), ...others]) {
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
    const onEdge = (i) => json.water.some((w) => w.kind === 'river' ? w.line.some((b, k) => { if (!k) return false; const a = w.line[k - 1], { d, t } = toSegment(g.X(i), g.Y(i), a, b); return d <= (widthOf(w, a) + (widthOf(w, b) - widthOf(w, a)) * t) / 2 + 0.15; }) : w.kind !== 'glacier' && toLine(g.X(i), g.Y(i), [...w.polygon, w.polygon[0]]) <= 0.15);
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
        for (let k = 1; k < o.line.length; k++) { const a = o.line[k - 1], b = o.line[k], q = toSegment(x, y, a, b); if (q.d < near.d) near = { d: q.d, z: a[2] + (b[2] - a[2]) * q.t, wide: widthOf(o, a) + (widthOf(o, b) - widthOf(o, a)) * q.t }; }
        if (near.d > Math.max(20, near.wide / 2)) continue;
        const up = z - near.z, text = `joins ${o.id}, ${near.d.toFixed(1)} m from its line and ${up.toFixed(2)} m above its surface`;
        if (up < -0.01 || up > 3 + 0.01) { bad = `${text} (0 to 3 m wanted)`; continue; }   // 1 cm: the file's rounding
        const on = outlet(o, [...via, o]); if (on.ok) return { ok: true, text: `${text}, which ${on.text}` };
        bad = `${text}, but ${o.id} ${on.text}`;
      }
      return { ok: false, text: bad };
    };
    for (const r of rivers) {
      const p = r.line; let rise = 0, where = 0, dry = 0, dryAt = 0, run = 0;
      for (let k = 1; k < p.length; k++) {
        if (p[k][2] - p[k - 1][2] > rise) { rise = p[k][2] - p[k - 1][2]; where = k; }
        run = g.ground(p[k][0], p[k][1]) >= p[k][2] ? run + hyp(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]) : 0; if (run > dry) { dry = run; dryAt = k; }
      }
      item(rise <= 1e-6, rise > 1e-6 ? `${r.id} rises ${rise.toFixed(2)} m at ${at(...p[where])}` : `${r.id}: falls from ${p[0][2]} to ${p.at(-1)[2]} m over ${m(length(p))}, never rising`);
      const e = outlet(r); item(e.ok, `${r.id} ${e.text}`);
      item(dry <= 2 * g.sp, `${r.id}: longest stretch where the ground stands above the water ${m(dry)}${dry ? ` at ${at(...p[dryAt])}` : ''} (${m(2 * g.sp)} allowed)`);
    }
  });

  if (!files) return { ok: checks.every((c) => c.ok), checks, walk: '16-neighbour Dijkstra on every sample, then pulled straight' };
  // ---- v0.2.0: six more, and the files beside height.png ----
  const main = () => need(json.regions.find((r) => r.eras.includes(1)), 'a region for Era 1');
  const read = (name) => files.read(name);

  // Can one stand anywhere on it? A deposit's own middle may be a steep bit of a hill that can be worked from beside it.
  const standing = (d) => {
    const { n, sp } = g, k = Math.ceil(d.radius_m / sp), i = g.cell(d.x, d.y), c = i % n, r = (i - c) / n;
    for (let b = Math.max(-k, -r); b <= Math.min(k, n - 1 - r); b++) for (let a = Math.max(-k, -c); a <= Math.min(k, n - 1 - c); a++) if ((!a && !b || hyp(a, b) * sp <= d.radius_m) && field.dist[i + b * n + a] < Infinity) return true;
    return false;
  };
  check('places', 'Places: several for every resource', (item, note) => {
    grounded(); const far = [];
    for (const [res, [era]] of Object.entries(NEEDS)) {
      const all = json.deposits.filter((d) => d.resource === res && (standing(d) || !far.push(`${res} at ${at(d.x, d.y)}`))), k = places(all, APART);
      const close = k.filter((p) => p.length > 1).map((p) => `${p.length} within ${APART} m of each other about ${at(p[0].x, p[0].y)}`);
      item(k.length >= PLACES[era], `Era ${era} ${res}: ${k.length} separate place${k.length === 1 ? '' : 's'}${close.length ? ` (${close.join('; ')} count as one)` : ''}, ${PLACES[era]} wanted`, { value: k.length, limit: PLACES[era] });
    }
    if (far.length) note(`not counted, since no spot on it can be walked to: ${far.join(', ')}`);
  });

  check('empty', 'Empty land: something within a kilometre', (item) => {
    grounded(); const { n, sp, half } = g, all = new Float32Array(n * n); let k = 0, beyond = 0, worst = { d: -1 };
    for (let r = 0; r < n; r++) {
      const y = half - r * sp, near = json.deposits.map((d) => [(d.y - y) ** 2, d.x]).sort((a, b) => a[0] - b[0]);
      for (let c = 0; c < n; c++) if (!g.kind[r * n + c]) {
        const x = c * sp - half; let q = Infinity;
        for (const [dy2, dx] of near) { if (dy2 >= q) break; const w = dy2 + (dx - x) ** 2; if (w < q) q = w; }
        const d = Math.sqrt(q); all[k++] = d; if (d > FAR) beyond++; if (d > worst.d) worst = { d, x, y };
      }
    }
    const middle = all.subarray(0, k).sort()[k >> 1], share = beyond / k;
    item(k > 0 && share <= MOST_FAR, `${(share * 100).toFixed(1)} % of the dry land is more than ${FAR} m from any deposit (${MOST_FAR * 100} % allowed); the emptiest spot is ${at(worst.x, worst.y)}, ${m(worst.d)} from one`, { value: share, limit: MOST_FAR });
    item(middle < MEDIAN, `half of the dry land is within ${m(middle)} of a deposit (under ${MEDIAN} m wanted)`, { value: middle, limit: MEDIAN });
  });

  check('hub', 'No hub: no square carries much of the traffic', (item, note) => {
    grounded(); const net = weave(g, json.start.x, json.start.y), search = searcher(net), { cells } = net, home = main(), ice = json.water.filter((w) => w.kind === 'glacier');
    // Is the net a fair picture of the ground? Its walks from the start against the full-size ones.
    const own = search(0).dist, off = []; let reach = 0, caught = 0; field.dist.forEach((d, i) => { if (d < Infinity) { reach++; if (net.knotOf(i) >= 0) caught++; } });
    for (let i = 0; i < cells.length; i++) if (field.dist[cells[i]] > 500 && field.dist[cells[i]] < Infinity) off.push((own[i] + field.dist[cells[0]]) / field.dist[cells[i]] - 1);
    off.sort((a, b) => a - b); const mid = off[off.length >> 1] ?? 0, high = off[Math.floor(off.length * 0.95)] ?? 0, held = caught / reach;
    if (!(held > 0.9 && high < 0.08)) item(false, `the coarser net of ways isn't fair to this ground: it holds ${pct(held)} of it, with walks ${pct(high)} too long`);
    // Quarter-hectare tiles, 8 to the side of a square.
    const tile = SQUARE / 8, T = Math.ceil(json.size_m / tile), W = T - 7, tileOf = Int32Array.from(cells, (i) => Math.min(T - 1, Math.floor((g.half - g.Y(i)) / tile)) * T + Math.min(T - 1, Math.floor((g.X(i) + g.half) / tile)));
    for (const seed of SEEDS) {
      const roll = dice(seed), spots = [], used = new Set();
      for (let tries = 0; spots.length < SPOTS && tries < 200000; tries++) {
        const i = net.knotOf(g.cell((roll() - 0.5) * json.size_m, (roll() - 0.5) * json.size_m)); if (i < 0 || used.has(i)) continue;
        const c = cells[i], x = g.X(c), y = g.Y(c);
        if (g.kind[c] || inside(home.polygon, x, y) || ice.some((w) => inside(w.polygon, x, y))) continue;
        used.add(i); spots.push(i);
      }
      if (spots.length < SPOTS) throw new Error(`only ${spots.length} spots to walk between`);
      const through = new Int32Array(W * W), seen = new Int32Array(W * W).fill(-1); let walks = 0;
      for (let a = 0; a < SPOTS - 1; a++) {
        const { prev } = search(spots[a]);
        for (let b = a + 1; b < SPOTS; b++, walks++) for (let i = spots[b], last = -1; i >= 0; i = prev[i]) {
          const t = tileOf[i]; if (t === last) continue; last = t;
          const c = t % T, r = (t - c) / T;                 // every square this tile lies in, once for each walk
          for (let q = Math.max(0, r - 7); q <= Math.min(W - 1, r); q++) for (let p = Math.max(0, c - 7); p <= Math.min(W - 1, c); p++) { const s = q * W + p; if (seen[s] !== walks) { seen[s] = walks; through[s]++; } }
        }
      }
      let best = 0, grid = 0; for (let s = 0; s < W * W; s++) { if (through[s] > through[best]) best = s; if (s % W % 8 === 0 && Math.floor(s / W) % 8 === 0) grid = Math.max(grid, through[s]); }
      const share = through[best] / walks, x = best % W * tile - g.half + SQUARE / 2, y = g.half - Math.floor(best / W) * tile - SQUARE / 2;
      item(share <= MOST_THROUGH, `draw ${seed}: ${(share * 100).toFixed(1)} % of ${walks.toLocaleString('en')} walks pass the busiest ${SQUARE} m square, about ${at(x, y)} (${MOST_THROUGH * 100} % allowed); on a fixed grid of squares it would be ${(grid / walks * 100).toFixed(1)} %`, { value: share, limit: MOST_THROUGH });
    }
    note(`walked on ${cells.length.toLocaleString('en')} knots, which hold ${pct(held)} of the ground in reach; against full-size walks from the start they're ${pct(mid)} longer in the middle, under ${pct(high)} for 95 %`);
  });

  check('choice', 'Choice: two sites for each move from Era 4 to 6', (item, note) => {
    grounded();
    for (const [era, size] of Object.entries(CHOICE)) {
      const all = json.sites.filter((s) => s.era === +era).map((s) => ({ s, w: walk(s), full: s.flat_m[0] >= size[0] && s.flat_m[1] >= size[1] })), good = all.filter((q) => q.full && q.w.over <= ON_FOOT);
      const say = ({ s, w, full }) => `${s.id} ${w.over === Infinity ? 'with no walkable way' : m(w.over)}${full ? '' : `, only ${s.flat_m.join(' x ')} m`}`;
      item(good.length >= 2, `Era ${era}: ${good.length} site${good.length === 1 ? '' : 's'} of ${size.join(' x ')} m within ${ON_FOOT} m on foot (2 wanted): ${all.map(say).join('; ') || 'none in the file'}`, { value: good.length, limit: 2 });
      for (let a = 0; a < good.length; a++) for (let b = a + 1; b < good.length; b++) {
        const d = hyp(good[a].s.x - good[b].s.x, good[a].s.y - good[b].s.y), least = (hyp(...good[a].s.flat_m) + hyp(...good[b].s.flat_m)) / 2;
        if (d < least) item(false, `Era ${era}: ${good[a].s.id} and ${good[b].s.id} are ${m(d)} apart, so they're one site, not two`);
      }
    }
  });

  check('sinks', 'Sinks: enough cold near every Era 4 and 5 site', (item, note, absent) => {
    grounded(); const { n, sp } = g, gone = new Set(), own = [];
    json.water.forEach((w, k) => {
      const said = w.sink_mw, name = `${w.id} (${w.kind})`; if (said === undefined) gone.add(`sink_mw of ${w.kind === 'sea' ? 'the sea' : `${w.kind}s`}`);
      const near = (mw) => said === undefined || (said !== null && Math.abs(said - mw) <= 0.03 * mw + 0.05);       // 3 %, and the file's own rounding to 0.1 MW
      if (w.kind === 'lake') {
        const { all, wet } = g.filled[k], ring = [...w.polygon, w.polygon[0]]; let twice = 0; for (let i = 1; i < ring.length; i++) twice += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
        const whole = Math.abs(twice) / 2, area = whole * (all ? wet / all : 1), mw = area * LAKE_W_M2 / 1e6; own[k] = mw;   // islands don't cool anything
        const dry = whole - area > 0.005 * whole ? ` (its outline holds ${(whole / 1e4).toFixed(1)} ha, ${((whole - area) / 1e4).toFixed(1)} of them dry)` : '';
        // A lake under ice may say what it holds, or that it takes nothing now.
        item(near(mw) || (w.frozen && said === 0), `${name}: ${(area / 1e4).toFixed(1)} ha of water${dry} take ${mw.toFixed(1)} MW${said === undefined ? '' : `; world.json says ${said}`}${w.frozen ? ' (frozen: no use to a site)' : ''}`, { value: said, limit: mw });
      } else if (w.kind === 'river') {
        if (w.flow_m3_s === undefined) { gone.add('flow_m3_s of rivers'); return; }
        const mw = w.flow_m3_s * RIVER_MW; own[k] = mw; item(w.flow_m3_s > 0 && near(mw), `${name}: ${w.flow_m3_s} m3 a second take ${mw.toFixed(1)} MW${said === undefined ? '' : `; world.json says ${said}`}`, { value: said, limit: mw });
      } else {
        own[k] = said === null || (said === undefined && w.kind === 'sea') ? Infinity : said ?? 0;       // the brief: the sea has no limit
        if (said !== undefined) item(said === null || said >= 0, `${name}: ${said === null ? 'no limit' : `${said} MW`}, as world.json says`);
      }
    });
    for (const s of json.sites) if (LOAD_MW[s.era]) {
      const f = frame(s), d = new Float64Array(json.water.length).fill(Infinity), R = hyp(f.L, f.W) + SINK_NEAR + sp, load = LOAD_MW[s.era];
      const c0 = Math.max(0, Math.floor((s.x - R + g.half) / sp)), c1 = Math.min(n - 1, Math.ceil((s.x + R + g.half) / sp)), r0 = Math.max(0, Math.floor((g.half - s.y - R) / sp)), r1 = Math.min(n - 1, Math.ceil((g.half - s.y + R) / sp));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * n + c, k = g.owner[i] - 1; if (k < 0 || g.frozen[i]) continue;
        const [u, v] = f.local(g.X(i), g.Y(i)), q = hyp(Math.max(0, Math.abs(u) - f.L), Math.max(0, Math.abs(v) - f.W)); if (q < d[k]) d[k] = q;
      }
      const mw = (k) => own[k] === Infinity ? 'no limit' : own[k] === undefined ? 'not known yet' : `${own[k].toFixed(0)} MW`, by = json.water.map((w, k) => k).filter((k) => d[k] <= SINK_NEAR).sort((a, b) => d[a] - d[b]), k = by.find((q) => own[q] >= load);
      const say = by.map((q) => `${json.water[q].id} ${mw(q)} at ${m(d[q])}`).join(', '), text = `Era ${s.era} ${s.id}, ${load} MW (placeholder): `;
      if (k !== undefined) item(true, `${text}${json.water[k].id}, ${mw(k)}, ${m(d[k])} from its edge (${SINK_NEAR} m allowed)`, { value: d[k], limit: SINK_NEAR });
      else if (allowMissing && by.some((q) => own[q] === undefined)) note(`${text}nothing big enough that is known yet: ${say}`);
      else item(false, `${text}no open water within ${SINK_NEAR} m takes that much: ${say || 'none there at all'}`);
    }
    for (const what of gone) absent(what);
  });

  // ---- the temperature, on the exported grid ----
  let heat;                                              // read once: null when it isn't there, an Error when it can't be used
  const climate = () => {
    if (heat === undefined) try {
      const c = json.climate, file = read(c?.file ?? 'climate.png');
      if (!c || !file) heat = null;
      else {
        const p = readGrey(file, 16, c.file), k = c.samples, { half } = g;
        if (p.width !== k || p.height !== k || (k - 1) * c.spacing_m !== json.size_m) throw new Error(`${c.file} is ${p.width} x ${p.height}; world.json says ${k} samples ${c.spacing_m} m apart over ${json.size_m} m`);
        if (!(c.min_c === -40 && c.max_c === 40)) throw new Error(`${c.file} runs from ${c.min_c} to ${c.max_c} C; -40 to 40 was agreed`);
        const v = Float64Array.from(p.values, (q) => c.min_c + q / 65535 * (c.max_c - c.min_c)); let cut = 0; for (const q of p.values) if (q === 0 || q === 65535) cut++;
        const read1 = (x, y) => { const a = Math.max(0, Math.min(k - 1.000001, (x + half) / c.spacing_m)), b = Math.max(0, Math.min(k - 1.000001, (half - y) / c.spacing_m)), i = Math.floor(b) * k + Math.floor(a), f = a % 1, q = b % 1; return (v[i] * (1 - f) + v[i + 1] * f) * (1 - q) + (v[i + k] * (1 - f) + v[i + k + 1] * f) * q; };
        heat = { at: read1, cut, file: c.file, spacing: c.spacing_m };
      }
    } catch (e) { heat = e; }
    if (heat instanceof Error) throw heat;
    return heat;
  };
  // Is a picture the right way up? Its eight turns and mirror images against what world.json says of known places: `error`
  // gives the misfit for a way of looking up (x, y). Only the picture as it lies may fit best.
  const TURNS = [['as it is', (x, y) => [x, y]], ['turned upside down', (x, y) => [-x, -y]], ['north and south swapped', (x, y) => [x, -y]], ['east and west swapped', (x, y) => [-x, y]], ['on its side', (x, y) => [y, x]], ['on its side', (x, y) => [-y, -x]], ['a quarter turn off', (x, y) => [y, -x]], ['a quarter turn off', (x, y) => [-y, x]]];
  const upright = (item, name, error) => {
    const all = TURNS.map(([how, turn]) => ({ how, e: error(turn) })), best = all.reduce((a, b) => b.e < a.e - 1e-9 ? b : a);
    item(best === all[0], best === all[0] ? `${name} lies the right way: ${all[0].e.toFixed(1)} C off on average, and ${Math.min(...all.slice(1).map((q) => q.e)).toFixed(1)} C or more any other way round` : `${name} seems to be ${best.how}: ${best.e.toFixed(1)} C off that way, ${all[0].e.toFixed(1)} C as it lies`);
  };

  check('borders', 'No sudden borders between regions', (item, note, absent) => {
    grounded(); const t = climate(); if (json.cliffs === undefined) absent('"cliffs"'); if (!t) { absent('"climate" and climate.png'); return; }
    if (t.cut) item(false, `${t.cut} samples of ${t.file} sit at the very end of its range`);
    const seat = (r) => {
      const id = r.main_site ?? json.sites.filter((s) => s.region === r.id).sort((a, b) => a.era - b.era)[0]?.id, s = json.sites.find((q) => q.id === id);
      if (s) return { x: s.x, y: s.y, name: s.id };
      let x = 0, y = 0, k = 0; for (let b = -g.half; b <= g.half; b += 32) for (let a = -g.half; a <= g.half; a += 32) if (inside(r.polygon, a, b)) { x += a; y += b; k++; }
      return k ? { x: x / k, y: y / k, name: `the middle of ${r.id}` } : { x: r.polygon[0][0], y: r.polygon[0][1], name: r.id };
    };
    const seats = json.regions.map(seat), told = json.regions.map((r, k) => ({ r, s: seats[k] })).filter(({ r }) => json.sites.some((s) => s.region === r.id));
    if (told.length > 2) upright(item, t.file, (turn) => told.reduce((sum, { r, s }) => sum + Math.abs(t.at(...turn(s.x, s.y)) - r.climate.mean_c), 0) / told.length);
    // Neighbours: every spot belongs to the region it's in or nearest to; two that share 200 m of border or more are neighbours.
    const S = 64, K = Math.floor(json.size_m / S) + 1, whose = new Uint8Array(K * K), shared = new Map();
    for (let q = 0; q < K; q++) for (let c = 0; c < K; c++) { let d = Infinity; json.regions.forEach((r, k) => { const e = toPolygon(c * S - g.half, g.half - q * S, r.polygon); if (e < d) { d = e; whose[q * K + c] = k; } }); }
    for (let i = 0; i < K * K; i++) for (const j of [i % K < K - 1 ? i + 1 : i, i + K < K * K ? i + K : i]) if (whose[i] !== whose[j]) { const key = Math.min(whose[i], whose[j]) * 256 + Math.max(whose[i], whose[j]); shared.set(key, (shared.get(key) ?? 0) + S); }
    // The ground says whether a cliff is one, and how wide: its face is the unbroken stretch of the way, ledges of 16 m let
    // through, that is too steep to walk, and it must come within 60 m of where the way crosses the cliff's line (its brow).
    const DS = 4, steep = ([x, y]) => !g.square(Math.floor((x + g.half) / g.sp), Math.floor((g.half - y) / g.sp));
    const face = (P, s, L) => {
      let q = -1; for (let d = 0; d <= 60 && q < 0; d += DS) q = steep(P(Math.min(L, s + d))) ? Math.min(L, s + d) : steep(P(Math.max(0, s - d))) ? Math.max(0, s - d) : -1;
      if (q < 0) return null;
      const end = (way) => { let last = q; for (let e = q; e >= 0 && e <= L && Math.abs(e - last) <= 16; e += way * DS) if (steep(P(e))) last = e; return last; };
      return { from: end(-1), to: end(1) };
    };
    const walls = [...(json.cliffs ?? []).map((c) => ({ what: `cliff ${c.id}`, line: c.line, cliff: true })), ...json.water.filter((w) => w.kind === 'glacier').map((w) => ({ what: `the edge of ${w.id}`, line: [...w.polygon, w.polygon[0]] }))];
    const slack = t.spacing * Math.SQRT2;                 // a jump can't be sharper than one square of the grid, so it may show that far from its cliff
    for (const [key, along] of shared) if (along >= 200) {
      const A = seats[key >> 8], B = seats[key & 255], L = hyp(B.x - A.x, B.y - A.y), P = (s) => [A.x + (B.x - A.x) * s / (L || 1), A.y + (B.y - A.y) * s / (L || 1)];
      const cuts = [], fake = []; for (const w of walls) for (const s of crossings([A.x, A.y], [B.x, B.y], w.line)) { const f = w.cliff ? face(P, s, L) : { from: s, to: s }; if (f) cuts.push({ ...f, what: w.what }); else fake.push({ s, what: w.what }); }
      const temp = []; for (let s = 0; s <= L; s += DS) temp.push(t.at(...P(s)));
      let worst = { d: 0 }, let_ = { d: 0 };              // the worst that counts, and the worst that a cliff or ice excuses
      for (let a = 0; a < temp.length; a++) {
        let lo = temp[a], hi = temp[a]; for (let b = a + 1; b < temp.length && (b - a) * DS <= PER_M; b++) { lo = Math.min(lo, temp[b]); hi = Math.max(hi, temp[b]); }
        const from = a * DS, d = hi - lo, cut = cuts.find((c) => c.to >= from - slack && c.from <= from + PER_M + slack);
        if (cut ? d > let_.d : d > worst.d) { if (cut) let_ = { d, s: from + PER_M / 2, what: cut.what }; else worst = { d, s: from + PER_M / 2 }; }
      }
      const pair = `${json.regions[key >> 8].id} to ${json.regions[key & 255].id} (${A.name} to ${B.name})`, bad = worst.d > MOST_C, no = bad && fake.find((c) => Math.abs(c.s - worst.s) <= PER_M / 2 + slack);
      item(!bad, `${pair}: at most ${worst.d.toFixed(1)} C in ${PER_M} m${worst.s === undefined ? '' : ` at ${at(...P(worst.s))}`} (${MOST_C} C allowed)${no ? `; ${no.what} is there, but the ground can be walked` : ''}${let_.d > MOST_C ? `; ${let_.d.toFixed(1)} C across ${let_.what} at ${at(...P(let_.s))}` : ''}`, { value: worst.d, limit: MOST_C });
    }
  });

  // ---- the kinds of country ----
  let ground8;                                           // biomes.png, read once
  const picture = () => { if (ground8 === undefined) { const file = read('biomes.png'); ground8 = file ? readGrey(file, 8, 'biomes.png') : null; } return ground8; };
  check('biomes', 'Biomes: the picture and its list agree', (item, note, absent) => {
    grounded(); const list = json.biomes, p = picture(); if (!list) absent('"biomes" in world.json'); if (!p) absent('biomes.png'); if (!list || !p) return;
    item(p.width === g.n && p.height === g.n, `biomes.png is ${p.width} x ${p.height}, 8-bit grey; height.png is ${g.n} x ${g.n}`); if (p.values.length !== g.n * g.n) return;
    const gaps = [], twice = (k) => list.map((b) => b[k]).filter((v, i, a) => a.indexOf(v) !== i); list.forEach((b) => { for (const k of ['index', 'id', 'name', 'mean_c', 'wetness', 'share']) if (b[k] === undefined || b[k] === null) gaps.push(`${b.id ?? b.index}.${k}`); });
    item(!gaps.length && !twice('index').length && !twice('id').length, gaps.length ? `missing: ${gaps.join(', ')}` : twice('index').length || twice('id').length ? `named twice: ${[...twice('index'), ...twice('id')].join(', ')}` : `${list.length} kinds, each with its own index and id`);
    const all = new Float64Array(256), dry = new Float64Array(256), where = new Int32Array(256).fill(-1); let land = 0;
    p.values.forEach((v, i) => { all[v]++; if (where[v] < 0) where[v] = i; if (!g.kind[i]) { dry[v]++; land++; } });
    const strange = [...all.keys()].filter((v) => all[v] && !list.some((b) => b.index === v));
    item(!strange.length, strange.length ? `not in the list: ${strange.map((v) => `index ${v}, ${all[v].toLocaleString('en')} samples, first at ${at(g.X(where[v]), g.Y(where[v]))}`).join('; ')}` : 'every index in the picture is in the list');
    const sum = list.reduce((s, b) => s + b.share, 0); item(Math.abs(sum - 1) <= 0.001, `the shares add up to ${sum.toFixed(4)} (1 wanted)`, { value: sum, limit: 1 });
    // "Share of the land" can leave the water out or not: one of the two has to fit, and the same one for every kind.
    const misfit = (count, of) => list.map((b) => ({ b, is: count[b.index] / of })).sort((x, y) => Math.abs(y.is - y.b.share) - Math.abs(x.is - x.b.share)), a = misfit(dry, land), c = misfit(all, p.values.length), off = (q) => Math.abs(q[0].is - q[0].b.share), [best, what] = off(a) <= off(c) ? [a, 'the dry land'] : [c, 'the whole picture'];
    item(off(best) <= 0.001 + 1e-9, `shares of ${what}: the farthest off is ${best[0].b.id}, ${(best[0].b.share * 100).toFixed(2)} % in the list and ${(best[0].is * 100).toFixed(2)} % in the picture (0.1 points allowed)`, { value: off(best), limit: 0.001 });
    const none = list.filter((b) => !all[b.index]).map((b) => b.id); if (none.length) note(`in the list, but nowhere in the picture: ${none.join(', ')}`);
    let t = null; try { t = climate(); } catch { /* 'borders' says what is wrong with it */ }
    if (!t || strange.length) return;                     // the ground is a thermometer: each kind's mean temperature, looked up where the picture has it
    const kindAt = new Map(list.map((b) => [b.index, b])), S = Math.max(1, Math.round(32 / g.sp));
    upright(item, 'biomes.png', (turn) => { let e = 0, k = 0; for (let r = 0; r < g.n; r += S) for (let q = 0; q < g.n; q += S) { const i = r * g.n + q; if (g.kind[i]) continue; const [x, y] = turn(g.X(i), g.Y(i)); e += Math.abs(kindAt.get(p.values[g.cell(x, y)]).mean_c - t.at(g.X(i), g.Y(i))); k++; } return e / k; });
  });

  check('layers', 'Layers: one mask for each kind, 255 in all at every point', (item, note, absent) => {
    grounded(); const list = json.biomes, there = files.list('layers').filter((f) => /\.png$/i.test(f)); if (!list) absent('"biomes" in world.json'); if (!there.length) absent('layers/'); if (!list || !there.length) return;
    if (list.every((b) => b.layer === undefined)) { absent('biomes[].layer, the names of the layers'); return; }
    const p = picture(), total = new Uint16Array(g.n * g.n), used = new Set(), own = [], mean = [], bad = []; let bytes = 0;
    for (const b of list) {                               // the name with or without its folder and .png
      const name = typeof b.layer === 'string' && [b.layer, `${b.layer}.png`].map((f) => f.replace(/^\.?\/?layers\//, '')).find((f) => there.includes(f)), file = name && read(`layers/${name}`);
      if (!file) { bad.push(`${b.id}: ${b.layer === undefined ? 'no layer named' : `${b.layer} isn't there`}`); continue; }
      if (used.has(name)) { bad.push(`${b.id}: ${name} belongs to another kind too`); continue; } used.add(name); bytes += file.length;
      const q = readGrey(file, 8, `layers/${name}`); if (q.width !== g.n || q.height !== g.n) { bad.push(`${name} is ${q.width} x ${q.height}`); continue; }
      const s = new Float64Array(256), v = q.values; for (let i = 0; i < v.length; i++) { total[i] += v[i]; if (p) s[p.values[i]] += v[i]; } own.push(b); mean.push(s);
    }
    const stray = there.filter((f) => !used.has(f)); if (stray.length) bad.push(`in the folder, but no kind's: ${stray.join(', ')}`);
    item(!bad.length, bad.length ? bad.join('; ') : `${used.size} layers, ${g.n} x ${g.n}, 8-bit grey, one for each kind; ${(bytes / 1e6).toFixed(1)} MB together (the brief: under 5)`);
    let off = 0, first = -1, worst = 255; total.forEach((v, i) => { if (v !== 255) { off++; if (first < 0) first = i; if (Math.abs(v - 255) > Math.abs(worst - 255)) worst = v; } });
    item(!off, off ? `${off.toLocaleString('en')} points don't add up to 255, the first at ${at(g.X(first), g.Y(first))} with ${total[first]}, the worst with ${worst}` : `every one of ${total.length.toLocaleString('en')} points adds up to 255`, { value: off, limit: 0 });
    if (!p) return; const count = new Float64Array(256); for (const v of p.values) count[v]++;   // two layers with their names swapped would still add up
    const wrong = own.filter((b, k) => count[b.index] && mean.some((s, q) => q !== k && s[b.index] > mean[k][b.index])).map((b) => `where biomes.png says ${b.id}, ${own[mean.reduce((x, s, q) => s[b.index] > mean[x][b.index] ? q : x, 0)].id} is the stronger layer`);
    item(!wrong.length, wrong.length ? wrong.join('; ') : 'each layer is the strongest one where biomes.png has its kind');
  });

  check('formations', 'Formations: one of a kind, sound files, nothing in the way', (item, note, absent) => {
    grounded(); const F = json.formations; if (!F) { absent('"formations" in world.json'); return; }
    const gaps = [], names = new Map(); for (const f of F) { for (const k of 'id name region x y z yaw_deg height_m width_m made what'.split(' ')) if (f[k] === undefined || Number.isNaN(f[k])) gaps.push(`${f.id}.${k}`); if (/mesh/.test(f.made) !== !!f.file) gaps.push(`${f.id}: made as ${f.made}, file ${f.file}`); }
    for (const o of [...F, ...json.regions.map((r) => r.landmark_at), ...(json.places ?? [])]) names.set(o.name, (names.get(o.name) ?? 0) + 1); const twice = [...names].filter(([, v]) => v > 1).map(([k]) => k); if (new Set(F.map((f) => f.id)).size !== F.length) gaps.push('two with one id');
    item(!gaps.length, gaps.length ? `missing or wrong: ${gaps.join(', ')}` : `${F.length} formations, every field there; ${F.filter((f) => f.file).length} have a mesh, ${F.filter((f) => !f.file).length} are all land`); item(!twice.length, twice.length ? `two things are called ${twice.join(', ')}` : 'no name stands for two things');
    const bad = [], loose = [], size = []; let bytes = 0, most = 0, there = 0; for (const f of F.filter((q) => q.file)) {
      const b = files.read(f.file); if (!b) { bad.push(`${f.file} isn't there`); continue; } there++; bytes += b.length; most = Math.max(most, b.length); if (b.length > FILE_KB * 1e3) bad.push(`${f.file} has ${Math.round(b.length / 1e3)} KB`);
      const q = readMesh(b); if (q.wrong.length) { bad.push(`${f.file}: ${q.wrong.join(', ')}`); if (!q.P) continue; }
      const to = onMap(f), z0 = Math.max(0, g.ground(f.x, f.y)); if (Math.abs(z0 - f.z) > 0.1) loose.push(`${f.name} says its foot is at ${f.z} m, the land there is at ${z0.toFixed(1)}`);
      let up = 0, left = 0, right = 0, dug = 0; for (let i = 0; i < q.P.length; i += 3) { const over = q.P[i + 1] + z0 - Math.max(0, g.ground(...to(q.P[i], q.P[i + 2]))); if (over < 0) { dug++; continue; } up = Math.max(up, q.P[i + 1]); left = Math.min(left, q.P[i]); right = Math.max(right, q.P[i]); }
      if (!dug) loose.push(`${f.name} doesn't reach into the ground anywhere`); if (Math.abs(up - f.height_m) > Math.max(3, 0.1 * f.height_m) || Math.abs(right - left - f.width_m) > Math.max(4, 0.15 * f.width_m)) size.push(`${f.name} is ${Math.round(right - left)} m wide and ${Math.round(up)} m tall, the file says ${f.width_m} and ${f.height_m}`);
    }
    const strays = files.list('formations').filter((q) => q.endsWith('.glb') && !F.some((f) => f.file === `formations/${q}`)); if (strays.length) bad.push(`in the folder, but no formation's: ${strays.join(', ')}`); if (bytes > FILES_MB * 1e6) bad.push(`together ${(bytes / 1e6).toFixed(1)} MB`);
    item(!bad.length, bad.length ? bad.join('; ') : `${there} sound .glb files, ${(bytes / 1e6).toFixed(1)} MB together (at most ${FILES_MB}), the biggest ${Math.round(most / 1e3)} KB (at most ${FILE_KB})`);
    item(!loose.length, loose.length ? loose.join('; ') : 'every mesh stands where the file says and reaches into the ground'); item(!size.length, size.length ? size.join('; ') : 'every mesh is as wide and as tall as the file says');
    const way = [], S = json.sites.map((s) => [s, frame(s)]), rails = json.routes.filter((r) => r.kind === 'rail'), strip = S.find(([s]) => s.id === 'runway'); for (const f of F) {
      const to = onMap(f), w = f.width_m / 2, thick = Math.min(w, 15), P = Array.from({ length: 17 }, (_, k) => to(w * (k - 8) / 8, 0));
      for (const r of rails) { const d = Math.min(...P.map(([x, y]) => toLine(x, y, r.points))); if (d < thick + 4) way.push(`${f.name} is ${m(d)} from the railway ${r.id}`); }
      for (const [s, q] of S) if (P.some(([x, y]) => { const [u, v] = q.local(x, y); return hyp(Math.max(0, Math.abs(u) - q.L), Math.max(0, Math.abs(v) - q.W)) < thick; })) way.push(`${f.name} stands on the site ${s.id}`);
      if (strip) for (const [x, y] of P) { const [u, v] = strip[1].local(x, y), d = Math.abs(u) - strip[1].L; if (d <= 0 || d > 2500 || Math.abs(v) > 150) continue; const [ex, ey] = strip[1].point(Math.sign(u) * strip[1].L, 0), over = f.z + f.height_m - g.ground(ex, ey) - d / 33; if (over > 0) { way.push(`${f.name} stands ${m(over)} into the runway's approach`); break; } }
    }
    item(!way.length, way.length ? way.join('; ') : "none stands on a railway, on a site or in the runway's approaches");
  });

  check('pinpoint', 'Pinpoint: you can tell exactly where you are', (item, note) => {
    grounded(); const things = oneEach(g, json), home = json.regions.find((r) => inside(r.polygon, json.start.x, json.start.y)), all = [0, 0, 0], own = [0, 0, 0], k = Math.round(STAND / g.sp), blank = new Map();
    for (const t of things) t.far = Math.max(t.r + 4, (t.top - t.foot) / (2 * Math.tan(CLEAR * Math.PI / 360)));      // farther off than this it is less than 2 degrees tall, whatever stands between
    for (let r = k >> 1; r < g.n; r += k) for (let c = k >> 1; c < g.n; c += k) {
      const i = r * g.n + c; if (g.kind[i] || !(field.dist[i] < Infinity)) continue; const x = g.X(i), y = g.Y(i), e = Math.max(0, g.top(i)) + EYE;
      const may = things.map((t) => [t, hyp(t.x - x, t.y - y)]).filter(([t, d]) => d < t.far).sort((a, b) => a[1] - b[1]); let first = null, n = 0;
      for (const [t, d] of may) { if (n && d > NEAR && !first) break; if (degreesSeen(g, x, y, e, t) < CLEAR) continue; n++; if (d < NEAR) first ??= t; else if (!first) break; if (first && n > 1) break; }      // nearest first: once past 600 m with nothing found there, it's settled
      const says = !first ? 0 : n > 1 ? 2 : 1; all[says]++; if (home && inside(home.polygon, x, y)) own[says]++; if (says < 2) { const key = `${Math.round(x / 500) * 500}, ${Math.round(y / 500) * 500}`; blank.set(key, (blank.get(key) ?? 0) + 1); }
    }
    const line = (v, name, least) => { const n = v[0] + v[1] + v[2], s = v[2] / (n || 1); item(n && s >= least, `${name}: ${pct(s)} of ${(n * STAND * STAND / 1e6).toFixed(1)} km² (${least * 100} % at least); nothing one of a kind within ${NEAR} m in view from ${pct(v[0] / (n || 1))}, no second one from ${pct(v[1] / (n || 1))}`, { value: s, limit: least }); };
    line(all, 'everywhere', EXACT); if (home) line(own, home.name ?? home.id, EXACT_HOME); note(`${things.length} one-of-a-kind things. Emptiest, as squares of 500 m: ${[...blank].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([q, v]) => `(${q}) ${(v * STAND * STAND / 1e6).toFixed(2)} km²`).join(', ')}`);
  });
  return { ok: checks.every((c) => c.ok), checks, walk: '16-neighbour Dijkstra on every sample, then pulled straight' };
}

// The other files of an export folder, as verify() wants them.
export const folderFiles = (dir) => ({
  read: (name) => { const f = new URL(name, dir); return existsSync(f) ? readFileSync(f) : null; },
  list: (folder) => { const f = new URL(`${folder}/`, dir); return existsSync(f) ? readdirSync(f) : []; },
});

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {   // real paths: a link on the way must not turn a check into silence
  const args = process.argv.slice(2), folder = args.find((a) => !a.startsWith('--')), odd = args.find((a) => a.startsWith('--') && a !== '--json' && a !== '--allow-missing');
  if (odd) throw new Error(`unknown option ${odd}`);        // a mistyped --allow-missing must not pass for a strict run, or the other way round
  const dir = folder ? pathToFileURL(folder.replace(/\/*$/, '/')) : new URL('../world/export/', import.meta.url);
  const json = JSON.parse(readFileSync(new URL('world.json', dir), 'utf8'));
  const res = verify(json, readFileSync(new URL('height.png', dir)), { files: folderFiles(dir), allowMissing: args.includes('--allow-missing') });
  if (args.includes('--json')) console.log(JSON.stringify(res, (k, v) => v === Infinity ? 'Infinity' : v, 1));
  else {
    for (const c of res.checks) { console.log(`${c.ok ? c.missing ? 'PART' : 'PASS' : 'FAIL'}  ${c.title}`); for (const i of c.items) console.log(`      ${i.note ? 'note' : i.ok ? 'ok  ' : 'FAIL'}  ${i.text}`); }
    const part = res.checks.filter((c) => c.ok && c.missing).length;
    console.log(`\n${res.ok ? 'PASS' : 'FAIL'}: ${res.checks.filter((c) => c.ok && !c.missing).length} of ${res.checks.length} checks${part ? `, and ${part} that could only be done in part: something is not exported yet` : ''}. Walking: ${res.walk}.`);
  }
  process.exitCode = res.ok ? 0 : 1;
}
