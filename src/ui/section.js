// The cross-section drawer: a drawn line's or a route's heights, a railway's track with its cut and fill, and grades.
import { LIMITS } from '../constants.js';
import { nearestOnLine } from '../geometry.js';
import { el, fmt, metres } from './dom.js';
import { trace, X, Y } from './draw.js';
import { sampleLine, stretches } from './profile.js';

const GROUND = '#c9cfca', TRACK = '#e39a52', CUT = '#b5562e', FILL = '#7fa99a', DIM = '#96a3a7';
export function createSection(stage, { D, S, view, redraw }) {
  const st = { pts: [], route: null, done: false, data: null, probe: null };
  const canvas = el('canvas', { id: 'section-canvas', 'aria-label': 'Height profile' }), title = el('b'), facts = el('span', { class: 'dim' }), probe = el('span', { class: 'dim', id: 'section-probe' });
  const pick = el('select', { id: 'section-route', 'aria-label': 'Route', onchange: () => pick.value ? sec.pick(pick.value) : sec.clear() });
  const box = el('div', { id: 'section', hidden: true }, el('div', { class: 'head' }, pick, title, facts, probe), canvas); stage.append(box);
  const steepness = (q, d = Math.abs(q) < 0.1 ? 1 : 0) => Math.abs(q) > 1 ? `${fmt(Math.atan(q) * 57.29578)}°` : `${fmt(q * 100, d)}%`;   // past 100% an angle says more
  const plot = { l: 46, r: 12, t: 24, b: 20 };
  const routes = () => D.world?.geometry?.routes ?? [];
  const sec = {
    st, get height() { return box.hidden ? 0 : box.offsetHeight; },
    open(on) { box.hidden = !on; stage.classList.toggle('drawer', on); if (on) sec.refresh(); st.probe = null; },
    clear() { Object.assign(st, { pts: [], route: null, done: false, data: null, probe: null }); sec.refresh(); redraw(); },
    pick(id) { Object.assign(st, { pts: [], route: id, done: true, probe: null }); sec.refresh(); redraw(); },
    click(sx, sy, x, y) {
      if (Math.abs(x) > 4032 || Math.abs(y) > 4032) return;
      if (st.done || !st.pts.length) {                     // a new line, or a click on a route
        const v = view(), near = routes().map((r) => ({ r, d: nearestOnLine(r.line, x, y).d * v.s })).filter((q) => q.d < 7 * v.k).sort((a, b) => a.d - b.d)[0];
        if (near && S.layers.routes) return sec.pick(near.r.id);
        Object.assign(st, { pts: [], route: null, done: false, data: null });
      }
      st.pts.push([x, y]); sec.refresh(); redraw();
    },
    finish() { const p = st.pts.filter((q, i) => !i || Math.hypot(q[0] - st.pts[i - 1][0], q[1] - st.pts[i - 1][1]) > 3 / view().s * view().k); if (st.route || p.length < 2) return; st.pts = p; st.done = true; sec.refresh(); redraw(); },
    refresh() {                                            // also after every new world and every new set of checks
      if (box.hidden || !D.world) return;
      const list = routes(); if (st.route && !list.some((r) => r.id === st.route)) { st.route = null; st.done = false; }
      pick.replaceChildren(el('option', { value: '' }, 'Drawn line'), ...list.map((r) => el('option', { value: r.id, selected: r.id === st.route }, r.name ?? r.id)));
      const route = list.find((r) => r.id === st.route), line = route?.line ?? st.pts; st.data = null; probe.textContent = '';
      if (line.length > 1) {
        const p = !S.checksStale && S.checks?.profiles?.find((q) => q.id === st.route), d = p?.z?.length ? { ...p, length_m: p.s.at(-1) } : sampleLine(D.world, line);
        st.data = d; d.rail = route?.kind === 'rail'; const z = d.z ?? d.ground.map((g, i) => d.water[i] ?? g), lo = Math.min(...z), hi = Math.max(...z);
        d.parts = stretches(d.s, z, d.z ? 0.6 : Math.max(1, (hi - lo) * 0.035)); d.top = z;
        let cut = 0, fill = 0, bridge = 0; if (d.z) d.s.forEach((s, i) => { if (d.water[i] != null) bridge += i ? s - d.s[i - 1] : 0; else { cut = Math.max(cut, d.ground[i] - d.z[i]); fill = Math.max(fill, d.z[i] - d.ground[i]); } });
        title.textContent = `${metres(d.length_m)}, ${fmt(lo)} to ${fmt(hi)} m`;
        const steep = Math.max(...d.parts.map((q) => Math.abs(q.grade)), 0);
        facts.textContent = d.z ? `Steepest ${fmt(steep * 100, 1)}%. Cut up to ${fmt(cut, 1)} m, fill up to ${fmt(fill, 1)} m${bridge > 1 ? `, ${metres(bridge)} over water` : ''}` : d.rail ? 'The track follows with the checks.' : `Steepest stretch ${steepness(steep)}`;
      } else { title.textContent = ''; facts.textContent = st.pts.length ? 'Click the next point. Double-click or Enter to finish.' : 'Click two or more points, or click a route.'; }
      paint();
    },
    drawOn(g, v) {
      const line = st.route ? routes().find((r) => r.id === st.route)?.line : st.pts; if (!line?.length) return;
      trace(g, v, line); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#14191c'; g.lineWidth = 6 * v.k; g.stroke(); g.strokeStyle = '#ffb066'; g.lineWidth = 2.6 * v.k; g.stroke();
      for (const p of st.route ? [line[0], line.at(-1)] : line) { g.beginPath(); g.arc(X(v, p[0]), Y(v, p[1]), 4 * v.k, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#14191c'; g.lineWidth = 1.5 * v.k; g.stroke(); }
      if (st.probe) { g.beginPath(); g.arc(X(v, st.probe[0]), Y(v, st.probe[1]), 8 * v.k, 0, 7); g.strokeStyle = '#14191c'; g.lineWidth = 5 * v.k; g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2.4 * v.k; g.stroke(); }
    },
  };
  let hoverAt = -1;
  function paint() {
    const k = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight; if (!W) return;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); const g = canvas.getContext('2d'), d = st.data; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); if (!d) return;
    const w = W - plot.l - plot.r, h = H - plot.t - plot.b, L = d.length_m || 1, every = [...d.ground, ...d.top]; let lo = Math.min(...every), hi = Math.max(...every);
    const span = Math.max(hi - lo, 12), step = [2, 5, 10, 20, 50, 100, 200, 500].find((q) => span / q <= 5) ?? 500; lo = Math.floor(lo / step) * step; hi = Math.max(lo + step, Math.ceil(hi / step) * step);
    const px = (s) => plot.l + s / L * w, py = (z) => plot.t + (hi - z) / (hi - lo) * h; g.font = '11px system-ui, sans-serif'; g.textBaseline = 'middle';
    for (let z = lo; z <= hi; z += step) { g.fillStyle = '#2a3338'; g.fillRect(plot.l, Math.round(py(z)), w, 1); g.fillStyle = DIM; g.textAlign = 'right'; g.fillText(`${fmt(z)} m`, plot.l - 6, py(z)); }
    const along = [100, 200, 500, 1000, 2000].find((q) => L / q <= w / 90) ?? 5000; g.textAlign = 'center'; for (let s = 0; s <= L; s += along) { g.fillStyle = DIM; g.fillText(L > 1000 ? `${fmt(s / 1000, along < 1000 ? 1 : 0)} km` : `${s} m`, Math.max(px(s), plot.l + 12), H - 8); g.fillRect(px(s), plot.t + h, 1, 4); }
    const band = (a, b, colour, on) => { g.fillStyle = colour; g.beginPath(); for (let i = 1; i < d.s.length; i++) if (on(i) || on(i - 1)) { g.moveTo(px(d.s[i - 1]), py(a(i - 1))); g.lineTo(px(d.s[i]), py(a(i))); g.lineTo(px(d.s[i]), py(b(i))); g.lineTo(px(d.s[i - 1]), py(b(i - 1))); g.closePath(); } g.fill(); };
    band((i) => d.ground[i], () => lo, '#36423f', () => true);
    band((i) => Math.max(d.water[i] ?? d.ground[i], d.ground[i]), (i) => d.ground[i], '#2f75a3', (i) => d.water[i] != null);
    if (d.z) { band((i) => Math.max(d.ground[i], d.z[i]), (i) => d.z[i], CUT, (i) => d.water[i] == null && d.ground[i] > d.z[i]); band((i) => Math.max(d.ground[i], d.z[i]), (i) => d.ground[i], FILL, (i) => d.water[i] == null && d.z[i] > d.ground[i]); }
    const curve = (z, colour, width) => { g.beginPath(); d.s.forEach((s, i) => g.lineTo(px(s), py(z[i]))); g.strokeStyle = colour; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); };
    curve(d.ground, GROUND, 1.3); if (d.z) curve(d.z, TRACK, 2);
    let used = -99; for (const q of d.parts) {
      const a = px(q.from), b = px(q.to), over = d.rail && Math.abs(q.grade) > LIMITS.rail_max_grade + 5e-4, text = `${over ? 'over ' : ''}${q.grade > 0 ? '+' : ''}${steepness(q.grade)}`, tw = g.measureText(text).width;
      g.fillStyle = '#46535a'; g.fillRect(a, plot.t - 18, 1, h + 18); if ((a + b) / 2 - tw / 2 > used + 6 && b - a > tw * 0.6) { g.fillStyle = over ? '#ff8d6b' : '#dbe1e0'; g.fillText(text, (a + b) / 2, 10); used = (a + b) / 2 + tw / 2; }
    }
    if (hoverAt >= 0 && hoverAt < d.s.length) { const x = px(d.s[hoverAt]); g.fillStyle = '#fff'; g.fillRect(x, plot.t, 1, h); g.beginPath(); g.arc(x, py(d.top[hoverAt]), 3.5, 0, 7); g.fill(); }
    if (d.z) { g.textAlign = 'left'; let x = plot.l + 6; for (const [t, c] of [['Ground', GROUND], ['Track', TRACK], ['Cut', CUT], ['Fill', FILL]]) { g.fillStyle = c; g.fillRect(x, plot.t + h - 11, 9, 6); g.fillStyle = DIM; g.fillText(t, x + 13, plot.t + h - 8); x += g.measureText(t).width + 26; } }
  }
  canvas.onpointermove = (e) => {
    const d = st.data; if (!d) return; const s = (e.offsetX - plot.l) / (canvas.clientWidth - plot.l - plot.r) * d.length_m; let i = 0; while (i < d.s.length - 1 && d.s[i] < s) i++;
    hoverAt = i; st.probe = d.pts[i]; const part = d.parts.find((q) => d.s[i] <= q.to);
    probe.textContent = `At ${metres(d.s[i])}: ground ${fmt(d.ground[i], 1)} m${d.water[i] != null ? `, water ${fmt(d.water[i], 1)} m` : ''}${d.z ? `, track ${fmt(d.z[i], 1)} m` : ''}${part ? `, ${steepness(part.grade, 1)}` : ''}`; paint(); redraw();
  };
  canvas.onpointerleave = () => { hoverAt = -1; st.probe = null; probe.textContent = ''; paint(); redraw(); };
  new ResizeObserver(paint).observe(canvas);
  return sec;
}
