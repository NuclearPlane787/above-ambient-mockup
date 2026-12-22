// The exports: height.png (true 16-bit, a canvas can't write one) and world.json. Runs in Node and the browser.
// The PNG functions are async: they use the platform's own deflate. Two engines may pack the same pixels into
// different bytes, so compare pixels between Node and Chrome, not files.
import { SIZE_M, MIN_M, MAX_M, SEA_LEVEL_M, LIMITS, RESOURCES, REGION_MAIN_SITE } from './constants.js';
import { inPolygon, lineLength } from './geometry.js';
import { runChecks } from './checks.js';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };           // colour type -> samples a pixel
const CRC = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1; return i; });
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

function paeth(a, b, c) {
  const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c);
  return x <= y && x <= z ? a : y <= z ? b : c;
}
// What filter `f` predicts for a byte from its left (a), upper (b) and upper-left (c) neighbours.
const predict = (f, a, b, c) => f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);

// data: Uint16Array for bitDepth 16, bytes for 8; row by row, channels interleaved. -> Promise<Uint8Array>
export async function encodePng({ width, height, bitDepth = 8, colorType = 6, data }) {
  const ch = CHANNELS[colorType];
  if (!ch || (bitDepth !== 8 && bitDepth !== 16)) throw new Error(`PNG: no support for colour type ${colorType} at ${bitDepth} bits`);
  if (data.length !== width * height * ch) throw new Error(`PNG: ${data.length} samples for ${width} x ${height} x ${ch}`);
  const bpp = ch * bitDepth / 8, rowLen = width * bpp, raw = new Uint8Array((rowLen + 1) * height);
  let prev = new Uint8Array(rowLen), row = new Uint8Array(rowLen), best = new Uint8Array(rowLen), trial = new Uint8Array(rowLen);
  for (let y = 0; y < height; y++) {
    const from = y * width * ch;
    if (bitDepth === 8) row.set(data.subarray(from, from + rowLen));
    else for (let i = 0; i < width * ch; i++) { const v = data[from + i]; row[2 * i] = v >> 8; row[2 * i + 1] = v & 255; }
    let bestSum = Infinity, bestF = 0;
    for (let f = 0; f < 5; f++) {                       // the row filter with the smallest residue
      let sum = 0;
      for (let i = 0; i < rowLen && sum < bestSum; i++) {
        const v = (row[i] - predict(f, i < bpp ? 0 : row[i - bpp], prev[i], i < bpp ? 0 : prev[i - bpp])) & 255;
        trial[i] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; bestF = f; [best, trial] = [trial, best]; }
    }
    raw[y * (rowLen + 1)] = bestF; raw.set(best, y * (rowLen + 1) + 1);
    [prev, row] = [row, prev];
  }
  const head = new Uint8Array(13), hv = new DataView(head.buffer);
  hv.setUint32(0, width); hv.setUint32(4, height); head[8] = bitDepth; head[9] = colorType;
  const parts = [['IHDR', head], ['IDAT', await pipe(raw, new CompressionStream('deflate'))], ['IEND', new Uint8Array(0)]];
  const out = new Uint8Array(8 + parts.reduce((s, [, d]) => s + 12 + d.length, 0)), view = new DataView(out.buffer);
  out.set(SIGNATURE);
  let at = 8;
  for (const [name, d] of parts) {
    view.setUint32(at, d.length);
    for (let i = 0; i < 4; i++) out[at + 4 + i] = name.charCodeAt(i);
    out.set(d, at + 8);
    view.setUint32(at + 8 + d.length, crc32(out.subarray(at + 4, at + 8 + d.length)));
    at += 12 + d.length;
  }
  return out;
}

// -> Promise<{ width, height, bitDepth, colorType, data }>, data as encodePng takes it.
export async function decodePng(bytes) {
  if (SIGNATURE.some((v, i) => bytes[i] !== v)) throw new Error('PNG: not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), idat = [];
  let width, height, bitDepth, colorType, interlace, ended = false;
  for (let at = 8; at < bytes.length && !ended;) {
    const len = view.getUint32(at), name = String.fromCharCode(...bytes.subarray(at + 4, at + 8)), d = at + 8;
    if (crc32(bytes.subarray(at + 4, d + len)) !== view.getUint32(d + len)) throw new Error(`PNG: bad CRC in ${name}`);
    if (name === 'IHDR') { width = view.getUint32(d); height = view.getUint32(d + 4); bitDepth = bytes[d + 8]; colorType = bytes[d + 9]; interlace = bytes[d + 12]; }
    else if (name === 'IDAT') idat.push(bytes.subarray(d, d + len));
    else if (name === 'IEND') ended = true;
    at = d + len + 4;
  }
  const ch = CHANNELS[colorType];
  if (!ended || !ch || interlace || (bitDepth !== 8 && bitDepth !== 16)) throw new Error('PNG: truncated, or a kind this reader does not know');
  const raw = await pipe(new Blob(idat), new DecompressionStream('deflate'));
  const bpp = ch * bitDepth / 8, rowLen = width * bpp, px = new Uint8Array(rowLen * height);
  if (raw.length !== (rowLen + 1) * height) throw new Error('PNG: wrong amount of pixel data');
  for (let y = 0; y < height; y++) {
    const f = raw[y * (rowLen + 1)], from = y * (rowLen + 1) + 1, to = y * rowLen;
    if (f > 4) throw new Error(`PNG: unknown filter ${f}`);
    for (let i = 0; i < rowLen; i++) {
      const a = i < bpp ? 0 : px[to + i - bpp], b = y ? px[to + i - rowLen] : 0, c = y && i >= bpp ? px[to + i - rowLen - bpp] : 0;
      px[to + i] = raw[from + i] + predict(f, a, b, c);
    }
  }
  if (bitDepth === 8) return { width, height, bitDepth, colorType, data: px };
  const data = new Uint16Array(px.length / 2);
  for (let i = 0; i < data.length; i++) data[i] = px[2 * i] << 8 | px[2 * i + 1];
  return { width, height, bitDepth, colorType, data };
}

// Heights as 16-bit grey, row 0 north, column 0 west. -> Promise<Uint8Array>
export function heightPng(world) {
  const { n, h } = world, data = new Uint16Array(n * n);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(65535, Math.round((h[i] - MIN_M) / (MAX_M - MIN_M) * 65535)));
  return encodePng({ width: n, height: n, bitDepth: 16, colorType: 0, data });
}

const r1 = (v) => Math.round(v * 10) / 10 + 0, r2 = (v) => Math.round(v * 100) / 100 + 0;   // + 0: no "-0"
const poly = (pts) => pts.map((p) => [r1(p[0]), r1(p[1])]);
// The two banks of a line `width` wide, down one side and back up the other.
function ribbon(pts, width) {
  const left = [], right = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], k = width / 2 / (Math.sqrt(dx * dx + dy * dy) || 1);
    left.push([p[0] - dy * k, p[1] + dx * k]); right.push([p[0] + dy * k, p[1] - dx * k]);
  });
  return poly([...left, ...right.reverse()]);
}

// Unreal's landscape: metres = (value - 32768) / 128 * scale / 100, so value 32768 sits at the actor's own Z.
const UNREAL_Z = Math.round(128 * 100 * (MAX_M - MIN_M) / 65535 * 100) / 100;
const UNREAL_LOCATION_Z_CM = Math.round((32768 / 65535 * (MAX_M - MIN_M) + MIN_M) * 1000) / 10;

// GAME-BRIEF.md's format, plus extra fields. Everything the second checker needs is in here or in height.png.
export function worldJson(layout, world) {
  const { n, step, h } = world, g = world.geometry, half = SIZE_M / 2;
  const cell = (x, y) => { const f = (v) => Math.max(0, Math.min(n - 1, Math.round(v))); return f((half - y) / step) * n + f((x + half) / step); };
  const ground = (x, y) => r2(h[cell(x, y)]);
  // Highest ground within r of a point: a landmark's top is rarely at its own coordinates (a crater, a cliff's edge).
  const topNear = (x, y, r) => {
    let z = -Infinity;
    for (let b = -r; b <= r; b += step) for (let a = -r; a <= r; a += step) if (a * a + b * b <= r * r && Math.abs(x + a) <= half && Math.abs(y + b) <= half) z = Math.max(z, h[cell(x + a, y + b)]);
    return z > -Infinity ? r2(z) : null;
  };
  const profiles = new Map(runChecks(layout, world).profiles.map((p) => [p.id, p]));   // the track's heights, junctions agreed
  const shapes = (layout.features ?? []).map((f) => ({ ...f, top_m: topNear(f.x, f.y, f.r) }));   // cone, mesa, spire, dome, pit
  const shapeAt = (m) => shapes.find((f) => f.id === m.feature) ?? shapes.filter((f) => f.kind !== 'pit' && Math.hypot(f.x - m.x, f.y - m.y) <= f.r / 2).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
  const deepC = (id) => (layout.lakes?.find((l) => l.id === id) ?? layout.sea?.find((s) => s.id === id))?.deep_water_c ?? 2;
  const meanHeight = (pg) => {
    let s = 0, k = 0;
    for (let y = half; y >= -half; y -= 32) for (let x = -half; x <= half; x += 32) if (inPolygon(pg, x, y)) { s += h[cell(x, y)]; k++; }
    return k ? r1(s / k) : ground(pg[0][0], pg[0][1]);
  };
  const water = [
    ...g.lakes.map((l) => ({ id: l.id, name: l.name, kind: 'lake', surface_m: r2(l.surface), deep_water_c: deepC(l.id), frozen: !!l.frozen, depth_m: l.depth, polygon: poly(l.polygon) })),
    ...g.rivers.map((r) => {
      const wet = r.points.map((p) => cell(p[0], p[1])).filter((i) => world.waterKind[i] === 2);
      return {
        id: r.id, name: r.name, kind: 'river', surface_m: r2(r.points.at(-1)[2]), surface_from_m: r2(r.points[0][2]), deep_water_c: 2,
        frozen: wet.length > 0 && wet.every((i) => world.frozen[i]),   // a river open anywhere counts as open
        width_m: r.width, line: r.points.map((p) => [r1(p[0]), r1(p[1]), r2(p[2])]), polygon: ribbon(r.points, r.width),
      };
    }),
    ...g.sea.map((s) => ({ id: s.id, kind: 'sea', surface_m: SEA_LEVEL_M, deep_water_c: deepC(s.id), frozen: false, polygon: poly(s.polygon) })),
    ...g.glaciers.map((s) => ({ id: s.id, name: s.name, kind: 'glacier', surface_m: meanHeight(s.polygon), surface_varies: true, deep_water_c: null, frozen: true, polygon: poly(s.polygon) })),
  ];
  return {
    version: 1,
    units: 'metres and degrees Celsius; x east, y north, origin at the map centre',
    size_m: SIZE_M,
    height: {
      file: 'height.png', samples: n, spacing_m: step, min_m: MIN_M, max_m: MAX_M,
      encoding: '16-bit grey; metres = value / 65535 * (max_m - min_m) + min_m; first row north edge, first column west edge',
      unreal_scale: { x: 100 * step, y: 100 * step, z: UNREAL_Z },
      unreal_location_z_cm: UNREAL_LOCATION_Z_CM,          // puts sea level at Unreal's Z = 0
      unreal_axes: 'Rows run north to south, so Unreal X = x * 100 and Unreal Y = -y * 100, in centimetres from the map centre',
    },
    sea_level_m: SEA_LEVEL_M,
    water_depths: 'height.png holds the bed under lakes, rivers and sea: depth = surface - height. A glacier\'s ice is part of the height. A river\'s line is [x, y, surface], source first; its surface_m is the mouth\'s.',
    layout: { id: layout.id, name: layout.name, note: layout.note, seed: layout.seed },
    start: { x: r1(layout.start.x), y: r1(layout.start.y) },
    later_starts: (layout.later_starts ?? []).map((s) => ({ ...s, x: r1(s.x), y: r1(s.y) })),
    early_access: layout.early_access && { x: layout.early_access.x, y: layout.early_access.y, size_m: LIMITS.early_access_m },
    limits: LIMITS,
    regions: layout.regions.map((r) => {
      const c = r.climate, m = r.landmark, f = shapeAt(m);
      return {
        id: r.id, name: r.name, eras: r.eras, biome: r.biome, polygon: poly(r.polygon),
        climate: { mean_c: c.mean_c, swing_c: c.swing_c, wind_from_deg: c.wind_from_deg, wind_m_s: c.wind_m_s },
        ref_m: r.ref_m ?? siteHeight(r.id),
        landmark: m.what ? `${m.name}: ${m.what}` : m.name,
        landmark_at: { name: m.name, x: r1(m.x), y: r1(m.y), z: ground(m.x, m.y), top_m: f?.top_m ?? topNear(m.x, m.y, 200), ...(f && { feature: f.id }) },
        why: r.why, main_site: REGION_MAIN_SITE[r.id], ...(r.railhead !== undefined && { railhead: r.railhead }), ...(r.view && { view: r.view }),
      };
    }),
    water,
    features: shapes,
    geology: (layout.geology ?? []).map((q) => ({ id: q.id, kind: q.kind, polygon: poly(q.polygon) })),
    deposits: layout.deposits.map((d) => ({
      id: d.id, resource: d.resource, name: RESOURCES[d.resource]?.name, era: RESOURCES[d.resource]?.era,
      x: r1(d.x), y: r1(d.y), z: ground(d.x, d.y), radius_m: d.radius_m, depth_m: d.depth_m, grade: d.grade, kind: d.kind, region: d.region,
    })),
    sites: layout.sites.map((s) => ({
      id: s.id, name: s.name, era: s.era, x: r1(s.x), y: r1(s.y), z: ground(s.x, s.y), flat_m: s.flat_m, heading_deg: s.heading_deg ?? 90, region: s.region,
    })),
    routes: g.routes.map((r) => ({
      id: r.id, name: r.name, kind: r.kind, era: r.era, serves: r.serves,
      ...(r.kind === 'rail' && { max_grade: LIMITS.rail_max_grade, min_radius_m: r.radius ?? LIMITS.rail_min_radius_m }),
      length_m: r1(lineLength(r.line)),
      points: r.line.map((p) => [r2(p[0]), r2(p[1])]),       // 1 cm: at 10 cm a 150 m curve would measure 2 % off
      ...(r.kind === 'rail' && profiles.get(r.id)?.z?.length && { profile: profileOf(profiles.get(r.id)) }),
    })),
  };
  // [metres along the line, track height]. Fine steps, since 1 cm over a 4 m piece would show as 0.25 % of grade.
  function profileOf(p) { return Array.from(p.s, (s, i) => [Math.round(s * 1e3) / 1e3, Math.round(p.z[i] * 1e4) / 1e4]); }
  function siteHeight(region) {
    const s = layout.sites.find((q) => q.id === REGION_MAIN_SITE[region]);
    return s ? ground(s.x, s.y) : null;
  }
}

// JSON text with one entry a line, so the file is readable and a change shows as one line.
export function worldText(json) {
  const val = (v) => Array.isArray(v) && v.length && typeof v[0] === 'object' && !Array.isArray(v[0])
    ? `[\n${v.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]` : JSON.stringify(v);
  return `{\n${Object.entries(json).filter(([, v]) => v !== undefined).map(([k, v]) => `  ${JSON.stringify(k)}: ${val(v)}`).join(',\n')}\n}\n`;
}
