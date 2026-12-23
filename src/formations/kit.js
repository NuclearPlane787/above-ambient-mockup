// What the formations' shapes are made with. Pure: no DOM, no three.js, the same triangles in Node and in Chrome every time.
// A shape is a solid: a function that says how far a point is from its surface, in metres, negative inside. buildShape() turns it
// into triangles. Axes are three.js's: x to the right, y up, z towards you from behind: its front looks along -z. The foot stands at 0, metres.
import { contour, reduce, finish, blunt, chunk, rough, union, turned, dice, smin, smax, n3, LOOK } from '../walk/marks-rock.js';
import { hashText } from '../gen/noise.js';
export { chunk, rough, union, turned, dice, smin, smax, n3, LOOK };

export const MOST_TRIS = 9000, RAD = Math.PI / 180;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], st = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
// Rock colours, linear
export const ROCK = { granite: [0.27, 0.25, 0.235], fresh: [0.4, 0.355, 0.31], lime: [0.5, 0.47, 0.4], sand: [0.46, 0.235, 0.12], cream: [0.62, 0.5, 0.34], rust: [0.36, 0.13, 0.07], black: [0.05, 0.047, 0.05], slate: [0.085, 0.082, 0.088], quartz: [0.74, 0.7, 0.69], ice: [0.34, 0.46, 0.54], blue_ice: [0.2, 0.42, 0.6], bark: [0.12, 0.085, 0.06], larch: [0.5, 0.3, 0.05], salt: [0.7, 0.68, 0.64], moss: [0.06, 0.09, 0.025] };

// ---- plain solids; at: the middle, half: half its size each way, turns in degrees ----
export const ball = ([a, b, c], r) => (x, y, z) => Math.hypot(x - a, y - b, z - c) - r;
export const egg = ([a, b, c], [rx, ry, rz]) => { const m = Math.min(rx, ry, rz); return (x, y, z) => { const u = (x - a) / rx, v = (y - b) / ry, w = (z - c) / rz, k = Math.sqrt(u * u + v * v + w * w); return k < 1e-6 ? -m : (k - 1) * k / Math.hypot(u / rx, v / ry, w / rz); }; };
export function block(at, half, { yaw = 0, pitch = 0, roll = 0, round = 0 } = {}) {      // a box with rounded edges
  const R = turned(yaw, pitch, roll), X = R([1, 0, 0]), Y = R([0, 1, 0]), Z = R([0, 0, 1]), [a, b, c] = half.map((h) => h - round);
  return (x, y, z) => { const dx = x - at[0], dy = y - at[1], dz = z - at[2], u = Math.abs(dx * X[0] + dy * X[1] + dz * X[2]) - a, v = Math.abs(dx * Y[0] + dy * Y[1] + dz * Y[2]) - b, w = Math.abs(dx * Z[0] + dy * Z[1] + dz * Z[2]) - c; return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(0, Math.max(u, v, w)) - round; };
}
export const limb = (p, q, r0, r1 = r0) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1; return (x, y, z) => { const t = clamp(((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / l2, 0, 1); return Math.hypot(x - p[0] - d[0] * t, y - p[1] - d[1] * t, z - p[2] - d[2] * t) - mix(r0, r1, t); }; };   // a round bar from p to q, thinner towards one end
// A thick line through points [x, y, z, radius]: horns, arms, curls
export const strand = (points) => { const F = points.slice(1).map((q, i) => limb(points[i], q, points[i][3], q[3])); return (x, y, z) => { let d = Infinity; for (const f of F) d = Math.min(d, f(x, y, z)); return d; }; };
// An upright prism with n sides (six for basalt), r to its corners, from y0 to y1
export const prism = ([a, c], r, y0, y1, n = 6, turn = 0) => { const N = Array.from({ length: n }, (_, i) => { const t = (turn + (i + 0.5) * 360 / n) * RAD; return [Math.cos(t), Math.sin(t)]; }), k = r * Math.cos(Math.PI / n); return (x, y, z) => { let d = Math.max(y - y1, y0 - y); for (const [u, v] of N) { const e = (x - a) * u + (z - c) * v - k; if (e > d) d = e; } return d; }; };
// A body of revolution round the upright line through [a, c]: profile: [[y, radius], ...] from the foot up. wave(angle, y) changes the radius
export const turnedOn = ([a, c], profile, wave = null) => (x, y, z) => { const dx = x - a, dz = z - c, r = Math.hypot(dx, dz), p = profile; let R, top = p[p.length - 1][0], low = p[0][0]; if (y <= low) R = p[0][1]; else if (y >= top) R = p[p.length - 1][1]; else { let i = 0; while (p[i + 1][0] < y) i++; R = mix(p[i][1], p[i + 1][1], (y - p[i][0]) / (p[i + 1][0] - p[i][0])); } if (wave) R += wave(Math.atan2(dz, dx), y); return Math.max((r - R) * 0.8, y - top, low - y); };
// ---- put together ----
export const cut = (f, ...G) => (x, y, z) => { let d = f(x, y, z); for (const g of G) d = Math.max(d, -g(x, y, z)); return d; };   // f without the others: holes, slots, caves
export const both = (...F) => (x, y, z) => { let d = -Infinity; for (const f of F) d = Math.max(d, f(x, y, z)); return d; };
export const melt = (k, ...F) => F.reduce((a, b) => (x, y, z) => smin(a(x, y, z), b(x, y, z), k));                                     // joined softly over k metres
export const shift = (f, dx, dy = 0, dz = 0) => (x, y, z) => f(x - dx, y - dy, z - dz);
export const spin = (f, yaw = 0, pitch = 0, roll = 0) => { const R = turned(yaw, pitch, roll), X = R([1, 0, 0]), Y = R([0, 1, 0]), Z = R([0, 0, 1]); return (x, y, z) => f(x * X[0] + y * X[1] + z * X[2], x * Y[0] + y * Y[1] + z * Y[2], x * Z[0] + y * Z[1] + z * Z[2]); };
export const bent = (f, g) => (x, y, z) => { const p = g(x, y, z); return f(p[0], p[1], p[2]); };                                       // g moves the point before f looks at it: bends, twists, leans. Keep it gentle: distances stretch
export const above = (y0) => (x, y) => y0 - y, below = (y1) => (x, y) => y - y1;
// Under `foot` metres the solid goes on straight down as its outline is there, so it's rooted on any slope
export const rooted = (f, foot = 1) => (x, y, z) => f(x, y < foot ? foot : y, z);

// The triangles. def: one entry of a shapes file (CONTRACT.md). ground(x, z): how high the land is there against the foot, in the shape's own axes
export function buildShape(id, def, ground = () => 0) {
  const q = dice(hashText(`formation ${id}`)), s = def.make(q, { ground, H: def.size[1], W: def.size[0], D: def.size[2] }), f = def.free ? s.f : rooted(s.f, def.foot ?? 1), [x0, , z0, x1, y1, z1] = s.box; let low = 0;
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) low = Math.min(low, ground(mix(x0, x1, i / 12), mix(z0, z1, j / 12))); low = Math.max(low, -80) - 5;
  const cell = def.cell ?? 0.8, raw = contour(f, [x0, low, z0, x1, y1, z1], cell), P = raw.pos, T = [], deep = (v) => P[v * 3 + 1] < ground(P[v * 3], P[v * 3 + 2]) - 3.5;
  for (let t = 0; t < raw.tri.length; t += 3) { const [a, b, c] = [raw.tri[t], raw.tri[t + 1], raw.tri[t + 2]]; if (!(deep(a) && deep(b) && deep(c))) T.push(a, b, c); }      // nobody sees what lies in the ground
  const mesh = reduce({ pos: P, tri: T }, Math.min(def.tris ?? 6000, MOST_TRIS)), plain = [...(def.colour ?? ROCK.granite), LOOK[def.look ?? 'granite'], 0];
  // finish() takes the land to be level at 0 and would leave everything below that black: lift it all over 0 and tell it where the land really is
  const up = -low, m = def.blunt === false ? mesh : blunt(mesh), paint = s.paint ?? (() => plain); for (let i = 1; i < m.pos.length; i += 3) m.pos[i] += up;
  const out = finish(m, (x, y, z) => Math.min(f(x, y - up, z), y - up - ground(x, z) + 0.05), (x, y, z, ...n) => paint(x, y - up, z, ...n), { floor: 0.5, crease: def.crease ?? 38, soft: def.soft ?? 0.8 });
  for (let i = 1; i < out.position.length; i += 3) out.position[i] -= up; for (let i = 3; i < out.more.length; i += 4) out.more[i] -= up; return out;       // { position, normal, color, more: look, how much sky it sees, bands, metres above the foot; index }
}
