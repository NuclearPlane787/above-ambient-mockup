// The numbers behind the cross-section: heights along a line, and stretches of steady grade.
import { HALF_M } from '../constants.js';
import { lineLength, dist } from '../geometry.js';
import { heightAt } from './draw.js';

export function sampleLine(world, line) {                  // -> { s, pts, ground, water (null on land), length_m }
  const length = lineLength(line), gap = Math.max(2, length / 1400), s = [], pts = [], ground = [], water = []; let run = 0, next = 0;
  const put = (x, y, at) => {
    const i = Math.min(world.n - 1, Math.max(0, Math.round((HALF_M - y) / world.step))) * world.n + Math.min(world.n - 1, Math.max(0, Math.round((x + HALF_M) / world.step)));
    s.push(at); pts.push([x, y]); ground.push(heightAt(world, x, y)); water.push(world.waterKind[i] ? world.waterLevel[i] : null);
  };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], d = dist(ax, ay, bx, by);
    for (; next < run + d; next += gap) { const t = (next - run) / d; put(ax + (bx - ax) * t, ay + (by - ay) * t, next); }
    run += d;
  }
  const end = line[line.length - 1]; if (length > 0) put(end[0], end[1], length);
  return { s, pts, ground, water, length_m: length };
}
// Cut the profile where its slope changes: as few pieces as keep within `tol` metres, at most `most`.
export function stretches(s, z, tol = 1, most = 14) {
  for (;; tol *= 1.5) {
    const cut = [0], walk = (a, b) => { let w = tol, k = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs(z[a] + (z[b] - z[a]) * (s[i] - s[a]) / (s[b] - s[a]) - z[i]); if (d > w) { w = d; k = i; } } if (k > 0) { walk(a, k); walk(k, b); } else cut.push(b); };
    if (s.length < 2) return [];
    walk(0, s.length - 1);
    if (cut.length - 1 <= most) return cut.slice(1).map((b, i) => ({ from: s[cut[i]], to: s[b], grade: (z[b] - z[cut[i]]) / (s[b] - s[cut[i]]) }));
  }
}
