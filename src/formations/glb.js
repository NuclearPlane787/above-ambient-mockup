// A formation's mesh as a .glb (glTF 2.0) and back, in Node and in Chrome. Metres, y up, the foot at the origin, not turned.
// What a corner carries, 36 bytes: POSITION and NORMAL as floats (every importer reads those); COLOR_0: r, g, b linear and, in place of
// alpha, how strongly its layers show, as normalised shorts; _MORE: four bytes: look (LOOK in kit.js), how much sky it sees x 255,
// and its height above the foot in decimetres + 1000, high byte and low byte. Alpha means nothing to a viewer: the material is opaque.
const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942, UP = 1000;
const FLOAT = 5126, SHORT = 5123, BYTE = 5121, INT = 5125, KIND = { [FLOAT]: Float32Array, [SHORT]: Uint16Array, [BYTE]: Uint8Array, [INT]: Uint32Array }, WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const four = (n) => (n + 3) & ~3, unit = (v) => Math.min(1, Math.max(0, v));

// mesh: { position, normal, color (r, g, b), more (look, sky, bands, metres above the foot), index }, as buildShape() in kit.js makes it
export function writeGlb({ position, normal, color, more, index }, { name = 'formation', extras } = {}) {
  const n = position.length / 3, tint = new Uint16Array(n * 4), rest = new Uint8Array(n * 4), least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
  if (!n || !index.length || index.length % 3) throw new Error(`${name}: no triangles to write`);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) { const v = position[i * 3 + a]; if (!Number.isFinite(v)) throw new Error(`${name}: corner ${i} is nowhere`); if (v < least[a]) least[a] = v; if (v > most[a]) most[a] = v; tint[i * 4 + a] = Math.round(unit(color[i * 3 + a]) * 65535); }
    const up = Math.min(65535, Math.max(0, Math.round(more[i * 4 + 3] * 10) + UP)); tint[i * 4 + 3] = Math.round(unit(more[i * 4 + 2]) * 65535); rest.set([more[i * 4], Math.round(unit(more[i * 4 + 1]) * 255), up >> 8, up & 255], i * 4);
  }
  const small = n < 65535, order = small ? Uint16Array.from(index) : Uint32Array.from(index);     // 65535 itself means "start again" to some cards
  const parts = [position instanceof Float32Array ? position : Float32Array.from(position), normal instanceof Float32Array ? normal : Float32Array.from(normal), tint, rest, order], views = []; let size = 0;
  for (const [i, p] of parts.entries()) { views.push({ buffer: 0, byteOffset: size, byteLength: p.byteLength, target: i < 4 ? 34962 : 34963 }); size = four(size + p.byteLength); }
  const json = {
    asset: { version: '2.0', generator: 'Above Ambient (mockup), tools/formations.mjs' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name, ...(extras && { extras }) }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2, _MORE: 3 }, indices: 4, material: 0, mode: 4 }] }],
    materials: [{ name: 'rock', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.95 } }],                        // COLOR_0 is multiplied into it by the standard
    accessors: [{ bufferView: 0, componentType: FLOAT, count: n, type: 'VEC3', min: least, max: most }, { bufferView: 1, componentType: FLOAT, count: n, type: 'VEC3' }, { bufferView: 2, componentType: SHORT, normalized: true, count: n, type: 'VEC4' }, { bufferView: 3, componentType: BYTE, count: n, type: 'VEC4' }, { bufferView: 4, componentType: small ? SHORT : INT, count: order.length, type: 'SCALAR' }],
    bufferViews: views, buffers: [{ byteLength: size }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json)), a = four(text.length), out = new Uint8Array(12 + 8 + a + 8 + size), dv = new DataView(out.buffer), words = [MAGIC, 2, out.length, a, JSON_CHUNK];
  words.forEach((v, i) => dv.setUint32(i * 4, v, true)); out.fill(0x20, 20, 20 + a); out.set(text, 20); dv.setUint32(20 + a, size, true); dv.setUint32(24 + a, BIN_CHUNK, true);
  parts.forEach((p, i) => out.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), 28 + a + views[i].byteOffset));
  return out;
}

// → { position, normal, color, more, index, name, extras }: the mesh as buildShape() made it, its colours to 1 in 65535
export function readGlb(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 28 || dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== 2) throw new Error('GLB: not a glTF 2.0 file');
  if (dv.getUint32(8, true) !== u8.length) throw new Error('GLB: cut short');
  const a = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + a))), from = 28 + a, prim = json.meshes[0].primitives[0];
  const get = (k) => { const c = json.accessors[k], v = json.bufferViews[c.bufferView], T = KIND[c.componentType], at = u8.byteOffset + from + (v.byteOffset ?? 0) + (c.byteOffset ?? 0), len = c.count * WIDTH[c.type]; return at % T.BYTES_PER_ELEMENT ? new T(u8.slice(at - u8.byteOffset, at - u8.byteOffset + len * T.BYTES_PER_ELEMENT).buffer) : new T(u8.buffer, at, len); };
  const { POSITION, NORMAL, COLOR_0, _MORE } = prim.attributes, position = get(POSITION), normal = get(NORMAL), tint = get(COLOR_0), rest = get(_MORE), n = position.length / 3, color = new Float32Array(n * 3), more = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) color[i * 3 + k] = tint[i * 4 + k] / 65535; more[i * 4] = rest[i * 4]; more[i * 4 + 1] = rest[i * 4 + 1] / 255; more[i * 4 + 2] = tint[i * 4 + 3] / 65535; more[i * 4 + 3] = (rest[i * 4 + 2] * 256 + rest[i * 4 + 3] - UP) / 10; }
  return { position, normal, color, more, index: get(prim.indices), name: json.nodes[0].name, extras: json.nodes[0].extras ?? {} };
}
