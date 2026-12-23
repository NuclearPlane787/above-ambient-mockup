// Trees, boulders and the things of the middle distance are in the way: hands the body those around the walker, afresh every few metres. No DOM, so the scripted walker uses it too.
export const AGAIN_M = 4, REACH_M = 12;
// The nearest spot to (x, y), at most `most` metres off, with nothing solid within `room` metres: nobody wants to be set down with their nose
// against a boulder. ok(x, y): may one stand there. Where there is no such spot, the place itself.
export function clearSpot(x, y, room, from, ok = () => true, most = 24) {
  const list = [], own = from.filter((f) => f?.solids), free = (u, v) => ok(u, v) && !own.some((f) => { list.length = 0; f.solids(u, v, room + 4, list); return list.some((b) => { const a = (b.heading ?? 0) * Math.PI / 180, dx = u - b.x, dy = v - b.y, p = Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) - b.hx, q = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) - b.hy; return Math.hypot(Math.max(0, p), Math.max(0, q)) < room; }); });
  if (free(x, y)) return [x, y];
  for (let r = 1; r <= most; r += r < 8 ? 1 : 2) for (let k = 0, m = Math.max(8, Math.round(r * 3)); k < m; k++) { const a = k / m * 2 * Math.PI, u = x + Math.sin(a) * r, v = y + Math.cos(a) * r; if (free(u, v)) return [u, v]; }
  return [x, y];
}
// body: its `solids` list is kept up to date. from: what knows where things stand (src/walk/scatter.js, clutter.js, water.js), each with solids(x, y, reach, list). What is missing is left out.
export function trunksNear(body, ...from) {
  const mine = [], own = from.filter((f) => f?.solids), lists = own.map(() => []); let x0 = NaN, y0 = NaN;
  const drop = () => { for (const b of mine) { const i = body.solids.lastIndexOf(b); if (i >= 0) { body.solids[i] = body.solids[body.solids.length - 1]; body.solids.pop(); } } mine.length = 0; };
  const look = (x, y) => {
    if ((x - x0) ** 2 + (y - y0) ** 2 < AGAIN_M * AGAIN_M) return; x0 = x; y0 = y; drop(); own.forEach((f, i) => { lists[i].length = 0; f.solids(x, y, REACH_M, lists[i]); for (const b of lists[i]) { mine.push(b); body.solids.push(b); } });
  };
  look.again = () => { x0 = NaN; };                                   // something was built or taken away: look afresh at the next step
  return look;
}
