// The machines, stores, crates, heaps, belts and the board's post, as shapes (looks-shape.js): plain and solid, each with an outline of its own.
// s: the shape for what stands still. m: the shape for what moves; the shader moves it (M in looks-shape.js) by the machine's row in the table of temperatures.
// v: see looks-parts.js, and roofOver(x, y, z) → the height of the highest roof above a place, or null.
import { S, F, M, frame, shade } from './looks-shape.js';
import { hash } from '../gen/noise.js';
const IRON = '#454b50', DARK = '#2c3033', STEEL = '#9aa4ab', BRICK = '#824c3c', CLAY = '#8f725b', STONE = '#7d786f', WOOD = '#846a49', BEAM = '#594733', LEAD = '#84412f', GREEN = '#4c6357', BLUE = '#4d6478', HOLE = '#141010', FIRE = '#ff7a26';

// goods in the sun: a little greyer than their colour on the screen, or a heap of ore glares
export const earthy = (h, k = 0.28) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), g = 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]; return `#${c.map((v) => Math.round((v + (g - v) * k) * 0.93).toString(16).padStart(2, '0')).join('')}`; };
// how each kind is drawn: G its own frame (a: right, b: to its front, c: up), out: what else comes of it: flues, fires (light)
const KINDS = {
  // a hearth of stone, a tall shaft that narrows, iron hoops, a mouth at its foot where the fire shows
  bloomery(s, m, G, out) {
    s.box(G, -0.98, 0.98, -0.98, 0.98, 0, 0.3, STONE, S.stone, { dark: 0.8, skip: 'd' }); s.turned(G, 0, -0.06, [[0.3, 0.86], [1.3, 0.76], [1.32, 0.73]], BRICK, S.brick, 16, { cap: false, dark: 0.8 }); s.turned(G, 0, -0.06, [[1.3, 0.73], [2.4, 0.6], [3.35, 0.5]], CLAY, S.clay, 16, { cap: false });
    for (const [c, r] of [[0.95, 0.815], [1.9, 0.68], [2.75, 0.582]]) s.turned(G, 0, -0.06, [[c, r], [c + 0.09, r - 0.008]], DARK, S.steel, 16); s.turned(G, 0, -0.06, [[3.28, 0.6], [3.55, 0.62]], BRICK, S.brick, 16, { cap: false }); s.turned(G, 0, -0.06, [[3.55, 0.62], [3.553, 0.4]], shade(BRICK, 0.7), S.plain, 16, { cap: true, lidColour: FIRE, lidGlow: 0.9 });
    s.box(G, -0.46, 0.46, 0.55, 0.93, 0.3, 1.02, BRICK, S.brick, { dark: 0.8, skip: 'd' }); s.box(G, -0.52, 0.52, 0.52, 0.97, 1.02, 1.14, STONE, S.stone); arch(s, G, 0, 0.935, 0.3, 0.3, 0.3); s.box(G, -0.24, 0.24, 0.9, 1.0, 0.24, 0.31, IRON, S.steel); s.face(G, [[-0.12, 0.985, 0.312], [0.12, 0.985, 0.312], [0.12, 0.72, 0.312], [-0.12, 0.72, 0.312]], FIRE, S.fire, 1);
    // the bellows beside it: two boards and leather between
    s.box(G, 0.62, 0.98, -0.95, -0.35, 0.3, 0.42, BEAM); m.move(G, M.nod, [0.8, -0.32, 0.45], [1, 0, 0], 0.16); m.box(G, 0.6, 0.98, -0.96, -0.36, 0.72, 0.78, WOOD); m.box(G, 0.64, 0.95, -0.92, -0.4, 0.45, 0.72, '#4a3226', S.clay); m.bar(G, [0.79, -0.4, 0.55], [0.6, -0.1, 0.5], 0.07, IRON);
    out.flues.push({ a: 0, b: -0.06, c: 3.5, r: 0.2, on: 0.5 }); out.fires.push({ a: 0, b: 1.35, c: 0.75, size: 1.5, reach: 5.5 }, { a: 0, b: -0.06, c: 3.95, size: 0.7, reach: 3.5 });
  },
  // a round brick kiln with a dome and a chimney behind
  kiln(s, m, G, out) {
    s.box(G, -1.46, 1.46, -1.46, 1.46, 0, 0.2, STONE, S.stone, { dark: 0.8, skip: 'd' }); s.turned(G, 0, 0, [[0.2, 1.34], [1.35, 1.3]], BRICK, S.brick, 20, { cap: false, dark: 0.8 }); s.turned(G, 0, 0, [[1.35, 1.3], [1.72, 1.2], [2.05, 0.98], [2.28, 0.68], [2.4, 0.34], [2.43, 0.05]], '#8b6450', S.clay, 20);
    for (const c of [0.62, 1.28]) s.turned(G, 0, 0, [[c, 1.36], [c + 0.1, 1.355]], DARK, S.steel, 20); s.box(G, -0.26, 0.26, -1.42, -0.92, 0.2, 2.75, shade(BRICK, 0.9), S.brick, { skip: 'd' }); s.box(G, -0.33, 0.33, -1.48, -0.86, 2.75, 2.9, STONE, S.stone);
    s.box(G, -0.66, 0.66, 0.95, 1.42, 0.2, 1.3, BRICK, S.brick, { dark: 0.8, skip: 'd' }); s.box(G, -0.74, 0.74, 0.92, 1.47, 1.3, 1.44, STONE, S.stone); arch(s, G, 0, 1.425, 0.2, 0.42, 0.5); const D = [0.44, 1.44, 0.2]; s.box(G, D[0], D[0] + 0.07, D[1], D[1] + 0.05, 0.28, 1.06, IRON, S.steel); s.face(G, [[-0.42, 1.47, 0.24], [0.42, 1.47, 0.24], [0.42, 1.47, 0.36], [-0.42, 1.47, 0.36]], IRON, S.steel);
    for (const [a, c] of [[-0.55, 1.75], [0.55, 1.75], [0, 2.16]]) s.face(G, plate(a, Math.sqrt(Math.max(0, (c < 2 ? 1.21 : 0.9) ** 2 - a * a)) + 0.02, c, 0.09), HOLE, S.fire, 0.7);
    out.flues.push({ a: 0, b: -1.17, c: 2.9, r: 0.17, on: 0.55 }); out.fires.push({ a: 0, b: 1.75, c: 0.7, size: 1.25, reach: 5 });
  },
  // an iron block with a red hopper on top and a big flywheel at its side
  crusher(s, m, G, out) {
    for (const b of [-0.7, 0.7]) s.box(G, -0.95, 0.95, b - 0.14, b + 0.14, 0, 0.2, BEAM, S.plain, { skip: 'd' }); s.box(G, -0.68, 0.42, -0.62, 0.55, 0.2, 1.16, IRON, S.iron, { dark: 0.85 }); for (const b of [-0.5, 0, 0.42]) s.box(G, -0.74, 0.48, b - 0.05, b + 0.05, 0.2, 1.2, DARK, S.steel); s.box(G, -0.8, 0.54, -0.72, 0.64, 1.14, 1.26, DARK, S.steel);
    s.funnel(G, -0.13, -0.04, [0.42, 0.42, 1.26], [0.84, 0.9, 1.94], LEAD, S.steel); s.funnel(G, -0.13, -0.04, [0.38, 0.38, 1.27], [0.8, 0.86, 1.94], shade(LEAD, 0.6), S.steel); for (const [x0, x1, y0, y1] of [[-1, 0.74, -0.98, -0.9], [-1, 0.74, 0.82, 0.9], [-1, -0.92, -0.98, 0.9], [0.66, 0.74, -0.98, 0.9]]) s.box(G, x0, x1, y0, y1, 1.9, 1.98, shade(LEAD, 0.8), S.steel); s.heap(G, -0.13, -0.04, 1.5, 0.66, 0.36, '#855140', S.coal, 4);
    m.move(G, M.nod, [-0.13, 0.62, 1.2], [1, 0, 0], 0.13); m.box(G, -0.55, 0.3, 0.56, 0.68, 0.52, 1.18, STEEL, S.steel); s.face(G, [[-0.5, 0.96, 0.16], [0.24, 0.96, 0.16], [0.24, 0.56, 0.5], [-0.5, 0.56, 0.5]], IRON, S.steel); for (const a of [-0.52, 0.24]) s.box(G, a, a + 0.03, 0.56, 0.97, 0.12, 0.5, IRON, S.steel); s.heap(G, -0.13, 0.8, 0.2, 0.21, 0.17, '#74483a', S.coal, 8);
    s.bar(G, [0.42, -0.08, 0.86], [0.98, -0.08, 0.86], 0.12, STEEL, S.steel); m.move(G, M.wheel, [0.8, -0.08, 0.86], [1, 0, 0], 1); m.wheel(G, 0.68, 0.88, -0.08, 0.86, 0.8, DARK, S.iron, 22, 0.63); for (let q = 0; q < 3; q++) { const t = q * Math.PI / 3, y = Math.cos(t) * 0.66, z = Math.sin(t) * 0.66; m.bar(G, [0.78, -0.08 - y, 0.86 - z], [0.78, -0.08 + y, 0.86 + z], 0.1, IRON, S.steel); } m.wheel(G, 0.64, 0.92, -0.08, 0.86, 0.15, STEEL, S.steel, 10);
  },
  // two pillars and a beam across them, a ram that comes down on an anvil, and on top the arm with two weights that drives it
  press(s, m, G, out) {
    s.box(G, -0.95, 0.95, -0.6, 0.6, 0, 0.32, IRON, S.iron, { dark: 0.8, skip: 'd' }); s.box(G, -0.4, 0.4, -0.38, 0.38, 0.32, 0.72, DARK, S.iron); s.box(G, -0.3, 0.3, -0.3, 0.3, 0.72, 0.8, STEEL, S.steel);
    for (const a of [-0.78, 0.78]) { s.box(G, a - 0.16, a + 0.16, -0.24, 0.24, 0.32, 2.0, GREEN, S.iron, { dark: 0.85 }); s.box(G, a - 0.2, a + 0.2, -0.3, 0.3, 0.32, 0.44, DARK, S.steel); } s.box(G, -0.98, 0.98, -0.34, 0.34, 1.98, 2.42, GREEN, S.iron); s.box(G, -0.28, 0.28, -0.4, 0.4, 1.9, 2.5, shade(GREEN, 0.8), S.iron);
    m.move(G, M.ram, [0, 0, 1.5], [0, 0, 1], 0.55); m.box(G, -0.58, 0.58, -0.2, 0.2, 1.42, 1.62, IRON, S.steel); m.box(G, -0.24, 0.24, -0.24, 0.24, 1.28, 1.42, STEEL, S.steel); m.tube(G, 0, 0, 1.62, 2.86, 0.1, STEEL, S.steel, 10);
    m.move(G, M.swing, [0, 0, 2.8], [0, 0, 1], 1.1); m.bar(G, [-0.86, 0, 2.74], [0.86, 0, 2.74], 0.1, DARK, S.steel); for (const a of [-0.84, 0.84]) m.turned(G, a, 0, [[2.58, 0.05], [2.63, 0.15], [2.74, 0.19], [2.85, 0.15], [2.9, 0.05]], IRON, S.iron, 10);
    s.box(G, -0.5, 0.5, 0.42, 0.98, 0.3, 0.36, WOOD, S.planks); for (const a of [-0.44, 0.38]) s.box(G, a, a + 0.06, 0.88, 0.94, 0, 0.3, BEAM); for (let q = 0; q < 3; q++) s.box(G, -0.36 + q * 0.03, 0.36 + q * 0.03, 0.58, 0.84, 0.36 + q * 0.045, 0.395 + q * 0.045, '#98a2ab', S.steel);
  },
  // a long bench with a rail over it, and an arm that swings to and fro
  assembler(s, m, G, out) {
    s.box(G, -1.44, 1.44, -0.72, 0.78, 0.8, 0.9, WOOD, S.planks); for (const a of [-1.34, 1.24]) for (const b of [-0.66, 0.6]) s.box(G, a, a + 0.11, b, b + 0.11, 0, 0.8, IRON, S.steel, { skip: 'd' }); s.box(G, -1.3, 1.3, -0.62, 0.66, 0.24, 0.29, BEAM, S.planks); s.box(G, -1.1, -0.35, -0.5, 0.45, 0.29, 0.5, '#98a2ab', S.steel); s.box(G, 0.2, 1.1, -0.5, 0.45, 0.29, 0.44, '#7f8790', S.steel);
    for (const a of [-1.38, 1.26]) s.box(G, a, a + 0.12, -0.9, -0.78, 0, 1.92, BLUE, S.iron, { skip: 'd' }); s.box(G, -1.46, 1.46, -0.93, -0.74, 1.74, 1.94, BLUE, S.iron); s.box(G, -1.3, 1.3, -0.82, -0.76, 1.02, 1.6, shade(WOOD, 0.8), S.planks); for (let q = 0; q < 6; q++) s.box(G, -1.1 + q * 0.4, -1.04 + q * 0.4, -0.76, -0.72, 1.12, 1.3 + 0.18 * hash(q, 2, 5), STEEL, S.steel);
    s.turned(G, 0.15, -0.35, [[0.9, 0.24], [0.96, 0.24], [0.98, 0.14], [1.42, 0.12]], BLUE, S.iron, 12); m.move(G, M.swing, [0.15, -0.35, 1.45], [0, 0, 1], 0.95); m.turned(G, 0.15, -0.35, [[1.42, 0.17], [1.56, 0.17]], DARK, S.steel, 12); m.bar(G, [0.15, -0.45, 1.5], [0.15, 0.52, 1.56], 0.15, '#c08a3a', S.steel); m.box(G, 0.06, 0.24, 0.42, 0.6, 1.2, 1.56, IRON, S.steel); for (const a of [0.07, 0.2]) m.box(G, a, a + 0.035, 0.47, 0.55, 1.06, 1.2, STEEL, S.steel); m.box(G, 0.02, 0.28, -0.72, -0.45, 1.42, 1.62, DARK, S.steel);
    const c = '#6f8aa0'; for (const [p, q] of [[[-0.55, 0.12], [0.55, 0.12]], [[-0.55, 0.62], [0.55, 0.62]], [[-0.55, 0.12], [-0.55, 0.62]], [[0.55, 0.12], [0.55, 0.62]]]) s.bar(G, [...p, 0.95], [...q, 0.95], 0.07, c, S.steel); for (const a of [-0.55, 0.55]) for (const b of [0.12, 0.62]) s.bar(G, [a, b, 0.92], [a, b, 1.12], 0.06, c, S.steel);
  },
  // an iron stove on three feet
  stove(s, m, G, out) {
    s.box(G, -0.47, 0.47, -0.47, 0.47, 0, 0.05, STONE, S.stone, { skip: 'd' }); for (let q = 0; q < 3; q++) { const t = q * 2.094 + 0.52; s.bar(G, [Math.cos(t) * 0.32, Math.sin(t) * 0.32, 0.05], [Math.cos(t) * 0.24, Math.sin(t) * 0.24, 0.26], 0.06, DARK, S.steel); }
    s.turned(G, 0, 0, [[0.22, 0.24], [0.3, 0.33], [0.72, 0.36], [0.95, 0.29], [0.98, 0.35], [1.03, 0.35]], IRON, S.iron, 14); s.box(G, -0.17, 0.17, 0.27, 0.375, 0.4, 0.7, DARK, S.steel); for (let q = 0; q < 3; q++) s.face(G, [[-0.12, 0.378, 0.45 + q * 0.08], [0.12, 0.378, 0.45 + q * 0.08], [0.12, 0.378, 0.485 + q * 0.08], [-0.12, 0.378, 0.485 + q * 0.08]], FIRE, S.fire, 1);
    out.flues.push({ a: 0, b: -0.12, c: 1.03, r: 0.085, on: 0.97 }); out.fires.push({ a: 0, b: 0.75, c: 0.6, size: 0.8, reach: 3.6 });
  },
};
const plate = (a, b, c, h) => [[a + h, b, c - h], [a - h, b, c - h], [a - h, b, c + h], [a + h, b, c + h]].reverse();
// an arch with the fire behind it: a dark mouth, and in it a glow that is brightest low down
function arch(s, G, a, b, c, half, tall) {
  const n = 8, on = (k, r) => { const t = Math.PI * k / n; return [a + Math.cos(t) * r, b, c + tall + Math.sin(t) * r]; }; s.face(G, [[a + half, b, c], [a - half, b, c], [a - half, b, c + tall], [a + half, b, c + tall]].reverse(), FIRE, S.fire, 1); for (let k = 0; k < n; k++) s.face(G, [[a, b, c + tall], on(k + 1, half), on(k, half)].reverse(), FIRE, S.fire, 0.7);
  for (let k = 0; k < n; k++) s.face(G, [on(k, half), on(k, half + 0.1), on(k + 1, half + 0.1), on(k + 1, half)].map(([x, y, z]) => [x, y + 0.004, z]).reverse(), STONE, S.stone);
}
// The middle of a machine or a store and its own frame
export const standOf = (q) => frame(q.i + q.w / 2, q.j + q.d / 2, q.z, (q.turn ?? 0) * 90);
// one machine; rows: { air, hot } in the table of temperatures. Gives back where its smoke comes out and where its fire shines
export function machine(s, m, q, v, { air = 0, hot = 0 } = {}, flags = 0) {
  const G = standOf(q), out = { flues: [], fires: [] }; s.heat(air, hot, 0.62, F.machine | F.frost | flags); m.heat(air, hot, 0.5, F.machine | F.frost | flags); (KINDS[q.kind] ?? KINDS.crusher)(s, m, G, out); m.move(G);
  const place = ({ a, b, c, ...o }) => ({ ...o, x: G.x + a * G.c + b * G.s, y: G.y - a * G.s + b * G.c, z: G.z + c });
  out.fires = out.fires.map(place);
  out.flues = out.flues.map((f) => {                                  // the pipe goes on up, through whatever roof is over it
    const p = place(f), roof = v?.roofOver?.(p.x, p.y, p.z) ?? null, top = Math.max(p.z + 0.35, q.z + (q.h ?? 2) + 0.15, roof === null ? 0 : roof + 0.95) - G.z, r = f.r; if (q.kind === 'bloomery') s.turned(G, f.a, f.b, [[f.c + 0.32, 0.5], [f.c + 0.62, r]], IRON, S.iron, 12, { cap: false }); const from = q.kind === 'bloomery' ? f.c + 0.6 : f.c - 0.05, end = Math.max(top, from + 0.25);
    if (q.kind === 'bloomery') for (const [a, b] of [[0.5, -0.06], [-0.5, -0.06], [0, 0.44], [0, -0.56]]) s.bar(G, [a * 0.94, (b + 0.06) * 0.94 - 0.06, f.c - 0.02], [a * 0.94, (b + 0.06) * 0.94 - 0.06, f.c + 0.36], 0.05, DARK, S.steel);
    s.turned(G, f.a, f.b, [[from, r], [end, r]], DARK, S.iron, 10, { cap: false }); s.turned(G, f.a, f.b, [[end - 0.06, r + 0.05], [end, r + 0.05]], IRON, S.steel, 10, { lidColour: '#101112' }); if (roof !== null) s.turned(G, f.a, f.b, [[roof - G.z + 0.16, r + 0.18], [roof - G.z + 0.3, r + 0.02]], IRON, S.steel, 10, { cap: false });
    return { x: p.x, y: p.y, z: G.z + end + 0.05, r };
  });
  s.heat(); m.heat(); return out;
}

// A store: a rack of timber with a lean-to roof; what lies in it shows, by kind and roughly by how much. colourOf(item), kg(item)
export function store(s, q, v, items, slot = 0, flags = 0) {
  const turned = (q.turn ?? 0) % 2, W = (turned ? q.d : q.w) / 2 - 0.05, D = (turned ? q.w : q.d) / 2 - 0.05, H = q.h ?? 2, G = standOf(q), t = 0.06; s.heat(slot, slot, 0, flags);
  s.box(G, -W, W, -D, D, 0, 0.12, BEAM, S.planks, { skip: 'd' }); for (const a of [-W, W - 0.12]) for (const b of [-D, D - 0.12]) s.box(G, a, a + 0.12, b, b + 0.12, 0.1, b < 0 ? H - 0.32 : H - 0.06, BEAM); s.box(G, -W + 0.1, W - 0.1, -D + 0.02, -D + 0.02 + t, 0.12, H * 0.7, WOOD, S.planks); for (const a of [-W + 0.02, W - 0.02 - t]) s.box(G, a, a + t, -D + 0.1, D - 0.1, 0.12, H * 0.52, WOOD, S.planks); s.box(G, -W + 0.1, W - 0.1, D - 0.08, D - 0.02, 0.12, 0.42, WOOD, S.planks);
  const e = 0.16, y0 = -D - e, y1 = D + e, u0 = H - 0.36, u1 = H + 0.0; s.face(G, [[-W - e, y0, u0], [W + e, y0, u0], [W + e, y1, u1], [-W - e, y1, u1]], '#665644', S.felt); s.face(G, [[W + e, y0, u0 - 0.07], [-W - e, y0, u0 - 0.07], [-W - e, y1, u1 - 0.07], [W + e, y1, u1 - 0.07]], WOOD, S.planks); s.face(G, [[W + e, y1, u1 - 0.07], [-W - e, y1, u1 - 0.07], [-W - e, y1, u1], [W + e, y1, u1]], BEAM); s.face(G, [[-W - e, y0, u0 - 0.07], [W + e, y0, u0 - 0.07], [W + e, y0, u0], [-W - e, y0, u0]], BEAM); for (const [a, k] of [[-W - e, 1], [W + e, -1]]) { const p = [[a, y1, u1 - 0.07], [a, y0, u0 - 0.07], [a, y0, u0], [a, y1, u1]]; s.face(G, k > 0 ? p : p.reverse(), BEAM); }
  // four bins: the four things there is most of
  const kinds = Object.entries(q.goods ?? {}).map(([id, n]) => [id, n * (items?.[id]?.kg ?? 1), items?.[id]]).filter((o) => o[1] > 0.5 && o[2]).sort((a, b) => b[1] - a[1]).slice(0, 4), w = W - 0.12, d = D - 0.12;
  kinds.forEach(([id, kg, it], k) => {
    const tint = earthy(it.colour), a = (k % 2 ? 0.5 : -0.5) * w, b = (k < 2 ? 0.5 : -0.5) * d, full = Math.min(1, Math.sqrt(kg / 700)), x = w * 0.46, y = d * 0.44; if (it.count || id === 'timber') { const rows = Math.max(1, Math.round(full * 7)), h = (H * 0.5) / 7; for (let r = 0; r < rows; r++) { const n = 3; for (let c = 0; c < n; c++) { const o = -x + (c + 0.5) * 2 * x / n, l = x / n * 0.9; if (r % 2) s.box(G, a - x, a + x, b + (o * y) / x - (l * y) / x, b + (o * y) / x + (l * y) / x, 0.12 + r * h, 0.12 + (r + 0.92) * h, shade(tint, 0.9 + 0.2 * hash(r, c, k)), id === 'timber' ? S.planks : S.plain, { skip: 'd' }); else s.box(G, a + o - l, a + o + l, b - y, b + y, 0.12 + r * h, 0.12 + (r + 0.92) * h, shade(tint, 0.9 + 0.2 * hash(r, c, k)), id === 'timber' ? S.planks : S.plain, { skip: 'd' }); } } } else s.heap(G, a, b, 0.12, Math.min(x, y) * 1.02, 0.2 + H * 0.36 * full, tint, S.coal, k + 3, 10, 1);
  });
  s.heat();
}
// Crates that wait to be unpacked: one for each machine, stacked two high. kinds: the machines, one after the other
const MARK = { bloomery: '#c9632c', kiln: '#a4553c', crusher: '#93452f', press: '#4c6357', assembler: '#4d6478', stove: '#3a3f44' };
export function crates(s, at, kinds, v) {
  const n = kinds.length; if (!n) return; s.heat(0); const across = Math.min(3, Math.ceil(n / 2)), P = 1.12;
  kinds.slice(0, 18).forEach((kind, k) => {
    const low = Math.ceil(n / 2), up = k >= low, q = up ? k - low : k, a = (q % across - (across - 1) / 2) * P, b = -Math.floor(q / across) * P, turn = (at.heading ?? 0) + (hash(k, 3, 11) - 0.5) * (up ? 16 : 5), H = frame(at.x, at.y, 0, at.heading ?? 0), x = H.x + a * H.c + b * H.s, y = H.y - a * H.s + b * H.c, z = at.z ?? v.land(x, y), h = up ? 0.8 : 0.9, G = frame(x, y, z + (up ? 0.9 : 0), turn), w = h / 2, c = shade('#96805a', 0.92 + 0.16 * hash(k, 5, 12));
    s.box(G, -w, w, -w, w, up ? 0 : -0.25, h, c, S.planks, { dark: up ? 1 : 0.8 }); for (const u of [-w, w - 0.09]) for (const f of [-w - 0.02, w - 0.0]) { s.box(G, u, u + 0.09, f, f + 0.02, 0, h, shade(c, 0.72)); s.box(G, f, f + 0.02, u, u + 0.09, 0, h, shade(c, 0.72)); } for (const u of [0.02, h - 0.11]) for (const f of [-w - 0.02, w]) { s.box(G, -w, w, f, f + 0.02, u, u + 0.09, shade(c, 0.72)); s.box(G, f, f + 0.02, -w, w, u, u + 0.09, shade(c, 0.72)); }
    for (const f of [w + 0.006]) s.face(G, [[w * 0.45, f, h * 0.32], [-w * 0.45, f, h * 0.32], [-w * 0.45, f, h * 0.68], [w * 0.45, f, h * 0.68]], MARK[kind] ?? '#5a5d60');
  });
}
// The board at the station: two posts, a frame, a dark field and a small roof. The screen writes on it, not this
export function board(s, at, v) {
  const G = frame(at.x, at.y, at.z ?? v.land(at.x, at.y), at.heading ?? 0), W = 1.3; s.heat(0); for (const a of [-W, W - 0.12]) s.box(G, a, a + 0.12, -0.06, 0.06, -0.5, 2.5, BEAM); s.box(G, -W + 0.06, W - 0.06, -0.035, 0.035, 0.95, 2.28, '#2f3d38', S.plain); for (const c of [0.9, 2.26]) s.box(G, -W + 0.04, W - 0.04, -0.06, 0.07, c, c + 0.08, WOOD); for (const a of [-W + 0.1, W - 0.16]) s.box(G, a, a + 0.06, -0.055, 0.065, 0.95, 2.28, WOOD);
  for (const k of [-1, 1]) { const p = [[-W - 0.15, 0.4 * k, 2.44], [W + 0.15, 0.4 * k, 2.44], [W + 0.15, 0, 2.66], [-W - 0.15, 0, 2.66]]; s.face(G, k < 0 ? p : p.reverse(), '#665644', S.felt); } for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) if (hash(r, c, 71) > 0.3) s.face(G, [[1.0 - c * 0.22, 0.037, 1.12 + r * 0.22], [0.83 - c * 0.22, 0.037, 1.12 + r * 0.22], [0.83 - c * 0.22, 0.037, 1.2 + r * 0.22], [1.0 - c * 0.22, 0.037, 1.2 + r * 0.22]], hash(r, c, 72) > 0.72 ? '#b9763a' : '#cfc7ae');
}
export function heapOf(s, h, item, v) { if (h.n < 0.5) return; const r = Math.min(2.6, 0.55 + 0.42 * Math.cbrt(h.n / 60)), G = frame(h.x, h.y, v.land(h.x, h.y)); s.heat(0); s.heap(G, 0, 0, -0.12, r, 0.12 + r * 0.62, earthy(item?.colour ?? '#777777'), S.coal, Math.round(h.x + h.y) & 255, 14); }

// A belt line on short legs, and the goods on it. line: [[x, y], ...] from the heap to the store. row: [outdoors, how full, how far, 0]
const STEP = 1.5, EVERY = 0.75;
export function beltPoints(line, v, up = 0.72) {                      // every so many metres: x, y, height of the belt, metres run
  const out = []; let run = 0; for (let i = 0; i + 1 < line.length; i++) { const [x0, y0] = line[i], [x1, y1] = line[i + 1], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(l / STEP)); for (let q = i ? 1 : 0; q <= n; q++) { const t = q / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; if (out.length) run += Math.hypot(x - out[out.length - 1][0], y - out[out.length - 1][1]); out.push([x, y, v.land(x, y) + up, run]); } }
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i + 1 < out.length; i++) out[i][2] = Math.max(v.land(out[i][0], out[i][1]) + 0.35, (out[i - 1][2] + 2 * out[i][2] + out[i + 1][2]) / 4); return out;
}
export function belt(s, m, b, item, v, row = 0) {
  const Q = beltPoints(b.line, v); if (Q.length < 2) return; s.heat(0); m.heat(row, row, 0, 0); const O = frame(0, 0, 0), W = 0.26;
  const side = Q.map((p, i) => { const a = Q[Math.max(0, i - 1)], c = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l, (c[0] - a[0]) / l, (c[1] - a[1]) / l]; }), on = (i, k, u) => [Q[i][0] + side[i][0] * k, Q[i][1] + side[i][1] * k, Q[i][2] + u];
  for (let i = 0; i + 1 < Q.length; i++) {
    s.face(O, [on(i, -W, 0), on(i, W, 0), on(i + 1, W, 0), on(i + 1, -W, 0)], '#3b3733', S.plain); s.face(O, [on(i, W, -0.05), on(i, -W, -0.05), on(i + 1, -W, -0.05), on(i + 1, W, -0.05)], '#2f2b28'); for (const k of [-1, 1]) { const a = k * W, c = k * (W + 0.06); for (const [p, q, u, w] of [[a, a, -0.08, 0.1], [c, c, -0.08, 0.1]]) { const f = [on(i, p, u), on(i + 1, q, u), on(i + 1, q, w), on(i, p, w)]; s.face(O, (k > 0) === (p === a) ? f.reverse() : f, WOOD, S.plain); } const f = [on(i, Math.min(a, c), 0.1), on(i, Math.max(a, c), 0.1), on(i + 1, Math.max(a, c), 0.1), on(i + 1, Math.min(a, c), 0.1)]; s.face(O, f, shade(WOOD, 1.1), S.plain); }
    if (i % 2 === 0) for (const k of [-1, 1]) s.bar(O, on(i, k * (W + 0.03), -0.04), [Q[i][0] + side[i][0] * k * (W + 0.16), Q[i][1] + side[i][1] * k * (W + 0.16), v.land(Q[i][0], Q[i][1]) - 0.25], 0.07, BEAM);
  }
  const all = Q[Q.length - 1][3]; let i = 0, n = 0; for (let d = 0.1; d < all - EVERY; d += EVERY, n++) { while (i + 2 < Q.length && Q[i + 1][3] < d) i++; const t = (d - Q[i][3]) / Math.max(0.01, Q[i + 1][3] - Q[i][3]), p = [0, 1, 2].map((k) => Q[i][k] + (Q[i + 1][k] - Q[i][k]) * t), l = Math.max(0.01, Q[i + 1][3] - Q[i][3]), dir = [0, 1, 2].map((k) => (Q[i + 1][k] - Q[i][k]) / l), r = 0.1 + 0.05 * hash(n, 3, 21), G = frame(p[0] + side[i][0] * 0.05 * (hash(n, 5, 22) - 0.5), p[1] + side[i][1] * 0.05 * (hash(n, 5, 22) - 0.5), p[2], hash(n, 1, 23) * 360); m.move(O, M.belt, [p[0], p[1], p[2]], dir, EVERY); m.box(G, -r, r, -r * 1.2, r * 1.2, 0.0, r * 1.25, shade(earthy(item?.colour ?? '#777777'), 0.8 + 0.4 * hash(n, 2, 24)), S.coal, { skip: 'd' }); }
  m.move(O); m.heat(); s.heat();
}
