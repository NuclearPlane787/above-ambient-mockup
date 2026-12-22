// The brush: hold and drag to raise, lower, smooth or flatten. The stroke shows at once on the map at hand (heights and
// shading of the touched ground only); the generator then redraws it properly from the layout.
import { HALF_M } from '../constants.js';
import { siteDistance } from '../geometry.js';
import { decodeSculpt, encodeSculpt, sculptAt, dab, NODES } from '../gen/sculpt.js';
import { heightAt, forgetPictures, X, Y } from './draw.js';

export function createBrush({ D, view, begin, commit }) {
  const b = { mode: 'raise', radius: 250, strength: 40, at: null, active: false };
  let g, diff, h0, live, pic, level, last, world;
  const top = (x, y) => { const W = world, i = Math.min(W.n - 1, Math.max(0, Math.round((HALF_M - y) / W.step))) * W.n + Math.min(W.n - 1, Math.max(0, Math.round((x + HALF_M) / W.step))); return W.waterKind[i] ? W.waterLevel[i] : heightAt(W, x, y); };
  const ground = (x, y) => (2 * top(x, y) + top(x - 12, y) + top(x + 12, y) + top(x, y - 12) + top(x, y + 12)) / 6;   // without the smallest bumps
  b.down = (x, y) => {
    if (!D.world || Math.abs(x) > HALF_M || Math.abs(y) > HALF_M) return true;
    begin(); world = D.world; const { n } = world; b.active = true; b.at = [x, y]; last = 0;
    g = decodeSculpt(D.layout.sculpt) ?? new Float32Array(NODES * NODES); diff = new Float32Array(NODES * NODES); h0 = world.h.slice(); level = ground(x, y);
    const copy = (o) => { const c = document.createElement('canvas'); c.width = c.height = n; const q = c.getContext('2d', o); q.drawImage(D.img, 0, 0, n, n); return [c, q]; };
    [, pic] = copy({ willReadFrequently: true }); const [c, q] = copy(); live = q; D.img.close?.(); D.img = c;
    return true;
  };
  b.move = (x, y) => { b.at = [x, y]; };
  b.tick = (now) => {                                      // once a frame while the button is down, so holding still works too
    if (!b.active) return; const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.05; last = now;
    const before = g.slice(), box = dab(g, { mode: b.mode, x: b.at[0], y: b.at[1], radius: b.radius, amount: b.strength / 100 * dt * 2, level, ground });
    for (let i = 0; i < g.length; i++) if (g[i] !== before[i]) diff[i] += g[i] - before[i];
    show(box);
  };
  b.up = () => { if (!b.active) return; b.active = false; const s = encodeSculpt(g); if (s) D.layout.sculpt = s; else delete D.layout.sculpt; forgetPictures(world); commit(); };
  function show({ x0, x1, y0, y1 }) {
    const { n, step, h, waterKind } = world, half = HALF_M, c0 = Math.max(0, Math.floor((x0 + half) / step)), c1 = Math.min(n - 1, Math.ceil((x1 + half) / step)), r0 = Math.max(0, Math.floor((half - y1) / step)), r1 = Math.min(n - 1, Math.ceil((half - y0) / step));
    if (c1 <= c0 || r1 <= r0) return;
    const flats = (D.layout.sites ?? []).filter((s) => s.z != null && siteDistance(s, (x0 + x1) / 2, (y0 + y1) / 2) < (x1 - x0 + y1 - y0) / 2);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * n + c; if (waterKind[i]) continue; const x = c * step - half, y = half - r * step; if (flats.some((s) => siteDistance(s, x, y) < 12)) continue; h[i] = h0[i] + sculptAt(diff, x, y); }
    const w = c1 - c0 + 1, im = pic.getImageData(c0, r0, w, r1 - r0 + 1), p = im.data;
    const light = (H, i, r, c) => { const gx = (H[c < n - 1 ? i + 1 : i] - H[c ? i - 1 : i]) / (2 * step) * 1.6, gy = (H[r ? i - n : i] - H[r < n - 1 ? i + n : i]) / (2 * step) * 1.6; return 0.42 + 0.92 * Math.max(0, (gx * 0.55 - gy * 0.55 + 0.63) / Math.sqrt(gx * gx + gy * gy + 1)); };   // as in colour.js
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * n + c; if (waterKind[i]) continue; const q = light(h, i, r, c) / light(h0, i, r, c), j = ((r - r0) * w + c - c0) * 4; p[j] *= q; p[j + 1] *= q; p[j + 2] *= q; }
    live.putImageData(im, c0, r0); forgetPictures(world);
  }
  b.drawOn = (c) => {
    if (!b.at) return; const v = view(), x = X(v, b.at[0]), y = Y(v, b.at[1]);
    for (const [r, a] of [[1, 1], [0.54, 0.6]]) { c.beginPath(); c.arc(x, y, b.radius * r * v.s, 0, 7); c.globalAlpha = a; c.strokeStyle = '#14191c'; c.lineWidth = 3.4 * v.k; c.stroke(); c.strokeStyle = '#ffb066'; c.lineWidth = 1.6 * v.k; c.stroke(); } c.globalAlpha = 1;   // the inner ring: half strength
  };
  return b;
}
