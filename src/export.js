// The exports: height.png and climate.png (true 16-bit, a canvas can't write one), biomes.png, its masks and world.json. Runs in Node and the browser.
// The PNG functions are async: they use the platform's own deflate. Two engines may pack the same pixels into
// different bytes, so compare pixels between Node and Chrome, not files.
import { MARKS } from './marks.js';
import { SIZE_M, MIN_M, MAX_M, SEA_LEVEL_M, LAPSE_C_PER_M, LIMITS, RESOURCES, REGION_MAIN_SITE } from './constants.js';
import { banks, inPolygon, lineLength } from './geometry.js';
import { runChecks } from './checks.js';
import { heatSinks, oneOfAKind } from './checks-world.js';
import { all, hasMesh, footOf, heightOf } from './formations/list.js';
import { climateField } from './climate.js';
import { biomeMap } from './biomes.js';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };     // colour type -> samples a pixel (3: a number in the palette)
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

// data: Uint16Array for bitDepth 16, bytes for 8; row by row, channels interleaved. palette: r, g, b bytes, for colour type 3.
// -> Promise<Uint8Array>
export async function encodePng({ width, height, bitDepth = 8, colorType = 6, data, palette = null }) {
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
    for (let f = 0; f < (colorType === 3 ? 1 : 5); f++) {   // the row filter with the smallest residue; palette numbers pack best as they are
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
  const parts = [['IHDR', head], ...(colorType === 3 ? [['PLTE', palette]] : []), ['IDAT', await pipe(raw, new CompressionStream('deflate'))], ['IEND', new Uint8Array(0)]];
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

// The mean temperature on the ground (on the water, where there is water), 505 x 505, as the regions melt into each other.
export const CLIMATE_N = 505;
export function climatePng(layout, world) {
  const { n, h, waterKind, waterLevel } = world, F = climateField(layout), N = CLIMATE_N, k = (n - 1) / (N - 1), cell = SIZE_M / (N - 1), data = new Uint16Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const i = Math.round(r * k) * n + Math.round(c * k), m = F.sample(c * cell - SIZE_M / 2, SIZE_M / 2 - r * cell), t = m.mean - LAPSE_C_PER_M * ((waterKind[i] ? waterLevel[i] : h[i]) - m.ref);
    data[r * N + c] = Math.max(0, Math.min(65535, Math.round((t + 40) / 80 * 65535)));
  }
  return encodePng({ width: N, height: N, bitDepth: 16, colorType: 0, data });
}
// biomes.png and the masks, from biomeMap(layout, world, { masks: true }). -> Promise<{ 'biomes.png': bytes, 'layers/<kind>.png': bytes, ... }>
export async function biomeFiles(biomes) {
  const grey = (data) => encodePng({ width: biomes.n, height: biomes.n, bitDepth: 8, colorType: 0, data }), out = { 'biomes.png': await grey(biomes.kind) };
  for (const [j, m] of (biomes.masks ?? []).entries()) out[`layers/${biomes.list[j].id}.png`] = await grey(m);
  return out;
}

const r1 = (v) => Math.round(v * 10) / 10 + 0, r2 = (v) => Math.round(v * 100) / 100 + 0;   // + 0: no "-0"
const poly = (pts) => pts.map((p) => [r1(p[0]), r1(p[1])]);
// Unreal's landscape: metres = (value - 32768) / 128 * scale / 100, so value 32768 sits at the actor's own Z.
const UNREAL_Z = Math.round(128 * 100 * (MAX_M - MIN_M) / 65535 * 100) / 100;
const UNREAL_LOCATION_Z_CM = Math.round((32768 / 65535 * (MAX_M - MIN_M) + MIN_M) * 1000) / 10;

// GAME-BRIEF.md's format, plus extra fields. Everything the second checker needs is in here or in height.png.
export function worldJson(layout, world, { biomes = null, layers = true } = {}) {        // layers: false when no masks are written beside it
  const { n, step, h } = world, g = world.geometry, half = SIZE_M / 2;
  const cell = (x, y) => { const f = (v) => Math.max(0, Math.min(n - 1, Math.round(v))); return f((half - y) / step) * n + f((x + half) / step); };
  const ground = (x, y) => r2(h[cell(x, y)]);
  // Highest ground within r of a point: a landmark's top is rarely at its own coordinates (a crater, a cliff's edge).
  const topNear = (x, y, r) => {
    let z = -Infinity;
    for (let b = -r; b <= r; b += step) for (let a = -r; a <= r; a += step) if (a * a + b * b <= r * r && Math.abs(x + a) <= half && Math.abs(y + b) <= half) z = Math.max(z, h[cell(x + a, y + b)]);
    return z > -Infinity ? r2(z) : null;
  };
  const profiles = new Map(runChecks(layout, world, { slow: false }).profiles.map((p) => [p.id, p]));   // the track's heights, junctions agreed
  const shapes = (layout.features ?? []).map((f) => ({ ...f, top_m: topNear(f.x, f.y, f.r) }));   // cone, mesa, spire, dome, pit
  const shapeAt = (m) => shapes.find((f) => f.id === m.feature) ?? shapes.filter((f) => f.kind !== 'pit' && Math.hypot(f.x - m.x, f.y - m.y) <= f.r / 2).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
  const deepC = (id) => (layout.lakes?.find((l) => l.id === id) ?? layout.sea?.find((s) => s.id === id))?.deep_water_c ?? 2;
  const meanHeight = (pg) => {
    let s = 0, k = 0;
    for (let y = half; y >= -half; y -= 32) for (let x = -half; x <= half; x += 32) if (inPolygon(pg, x, y)) { s += h[cell(x, y)]; k++; }
    return k ? r1(s / k) : ground(pg[0][0], pg[0][1]);
  };
  const sinks = new Map(heatSinks(layout, world).map((q) => [q.id, q])), sink = (id) => { const q = sinks.get(id); return !q || (q.mw === null && !q.no_limit) ? {} : { sink_mw: q.no_limit ? null : r1(q.mw) }; };   // null: no limit; left out: not known
  const flow = (id) => layout.rivers?.find((r) => r.id === id)?.flow_m3_s;
  const formations = all(layout), foot = heightOf(world), round = oneOfAKind({ formations }, world);     // a mesh's foot is where it stands; of one that is all land, the ground round it
  const water = [
    ...g.lakes.map((l) => ({ id: l.id, name: l.name, kind: 'lake', surface_m: r2(l.surface), deep_water_c: deepC(l.id), frozen: !!l.frozen, depth_m: l.depth, ...sink(l.id), polygon: poly(l.polygon) })),
    ...g.rivers.map((r) => {
      const wet = r.points.map((p) => cell(p[0], p[1])).filter((i) => world.waterKind[i] === 2);
      return {
        id: r.id, name: r.name, kind: 'river', surface_m: r2(r.points.at(-1)[2]), surface_from_m: r2(r.points[0][2]), deep_water_c: 2,
        frozen: wet.length > 0 && wet.every((i) => world.frozen[i]),   // a river open anywhere counts as open
        width_m: r1(r.points.at(-1)[3] ?? r.width), width_from_m: r1(r.points[0][3] ?? r.width), flow_m3_s: flow(r.id), ...sink(r.id),
        line: r.points.map((p) => [r1(p[0]), r1(p[1]), r2(p[2]), r1(p[3] ?? r.width)]), polygon: poly(banks(r.points, r.width)),
      };
    }),
    ...g.sea.map((s) => ({ id: s.id, name: s.name, kind: 'sea', ...sink(s.id), surface_m: SEA_LEVEL_M, deep_water_c: deepC(s.id), frozen: false, polygon: poly(s.polygon) })),
    ...g.glaciers.map((s) => ({ id: s.id, name: s.name, kind: 'glacier', surface_m: meanHeight(s.polygon), surface_varies: true, deep_water_c: null, frozen: true, ...sink(s.id), polygon: poly(s.polygon) })),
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
    water_depths: 'height.png holds the bed under lakes, rivers and sea: depth = surface - height. A glacier\'s ice is part of the height. A river\'s line is [x, y, surface, width], source first; its surface_m and width_m are the mouth\'s.',
    heat_sinks: 'sink_mw is how much heat a water can take, in megawatts: a lake 200 W per square metre at 5 C warmer, a river 21 MW for each cubic metre a second, a glacier what melts the ice that reaches its front. null means no limit.',
    layout: { id: layout.id, name: layout.name, note: layout.note, seed: layout.seed },
    start: { x: r1(layout.start.x), y: r1(layout.start.y) },
    later_starts: (layout.later_starts ?? []).map((s) => ({ ...s, x: r1(s.x), y: r1(s.y) })),
    early_access: layout.early_access && { x: layout.early_access.x, y: layout.early_access.y, size_m: LIMITS.early_access_m },
    limits: LIMITS,
    climate: {
      file: 'climate.png', samples: CLIMATE_N, spacing_m: SIZE_M / (CLIMATE_N - 1), min_c: -40, max_c: 40,
      encoding: '16-bit grey; mean temperature on the ground in C = value / 65535 * (max_c - min_c) + min_c; first row north edge, first column west edge',
    },
    biome_map: { file: 'biomes.png', samples: n, spacing_m: step, encoding: '8-bit grey; each value is an index into biomes; the same size and orientation as height.png', ...(layers && { layers: 'One 8-bit mask a kind of country, also the same size; at every sample the masks add up to 255' }) },
    biomes: (biomes ?? biomeMap(layout, world)).list.map((b) => ({ ...b, ...(layers && { layer: `layers/${b.id}.png` }) })),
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
    waymarks: (layout.marks ?? []).map((m) => ({ id: m.id, kind: m.kind, name: m.name ?? MARKS[m.kind]?.name, x: r1(m.x), y: r1(m.y), z: ground(m.x, m.y), height_m: m.size_m, yaw_deg: m.yaw_deg ?? 0 })),
    // one of a kind each. file: its mesh, in metres, y up, the foot at the origin, not turned; one without a file is part of height.png
    formations: formations.map((f, i) => ({ id: f.id, name: f.name, region: f.region ?? null, x: r1(f.x), y: r1(f.y), z: r2(hasMesh(f) ? footOf(foot, f) : round[i].foot), yaw_deg: f.yaw_deg, height_m: f.height_m, width_m: f.width_m, made: f.made, what: f.what, ...(layers && hasMesh(f) && { file: `formations/${f.id}.glb` }) })),
    trails: (layout.trails ?? []).map((t) => ({ id: t.id, name: t.name, width_m: t.width_m, line: t.points.map((p) => p.map(r1)) })),   // trodden paths: only looks, nothing depends on them
    places: (layout.places ?? []).map((p) => ({ name: p.name, x: r1(p.x), y: r1(p.y) })),
    features: shapes,
    cliffs: (layout.cliffs ?? []).map((c) => ({ id: c.id, line: c.points.map((p) => p.map(r1)) })),       // [x, y, top, foot]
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
