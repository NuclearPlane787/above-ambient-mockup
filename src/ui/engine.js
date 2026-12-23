// Two workers: one for quick coarse worlds, one for the full world. A newer layout replaces a waiting coarse job and
// stops a running full job, so nothing stale is ever finished or shown.
const LIVE = 32, COARSE = 16, FULL = 4, IDLE_MS = 2500;
export function createEngine(on) {
  let rev = 0, asked = 0, timer = 0, laid = -1, shown = { rev: -1, step: Infinity };
  const waiting = new Map();
  const make = (name) => { const l = { name, busy: false, next: null, w: null, has: null }; return l; };
  const quick = make('quick'), full = make('full');
  function spawn(l) {
    l.w = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
    l.w.onerror = (e) => { e.preventDefault(); l.busy = false; on.error(`The worker failed to load${e.message ? `: ${e.message}` : ''}.`); };
    l.w.onmessage = ({ data: m }) => {
      if (m.id !== undefined) { const p = waiting.get(m.id); waiting.delete(m.id); m.type === 'error' ? p?.no(new Error(m.message)) : p?.yes(m.value); return; }
      if (m.type === 'world') { l.has = { rev: m.rev, step: m.world.step }; }
      if (m.type === 'done' || m.type === 'error') { l.busy = false; if (l.next) { const j = l.next; l.next = null; start(l, j); } }
      if (m.type === 'error') return on.error(m.message);
      if (m.type === 'world') {
        // a coarse world still shows while a newer edit waits, unless a better one of a newer edit is already up
        if (m.rev < shown.rev || (m.rev === shown.rev && m.world.step > shown.step)) return;
        shown = { rev: m.rev, step: m.world.step };
        on.world(m, m.rev === rev);
      } else if (m.rev === shown.rev && (m.type !== 'contours' || (l.has.step === shown.step && !(shown.held && l === quick)))) {
        if (m.type === 'contours') on.contours(m.contours);
        if (m.type === 'checks' && (m.step <= shown.step || shown.held)) on.checks(m, m.rev === rev);
      }
    };
  }
  function start(l, job) {
    if (!l.w) spawn(l);
    if (l.busy) { l.next = job; return; }
    l.busy = true; l.w.postMessage({ type: 'make', ...job });
  }
  function stopFull() {
    clearTimeout(timer);
    if (!full.busy) return;
    full.w.terminate(); full.w = null; full.busy = false; full.next = null; full.has = null;
    for (const [id, p] of waiting) if (p.lane === full) { waiting.delete(id); p.no(new Error('The map changed.')); }
  }
  const runFull = (layout, r) => { clearTimeout(timer); if (r === rev) { on.busy('Drawing the full map'); start(full, { rev: r, layout, step: FULL, checks: true }); } };
  return {
    // live: while dragging (coarsest, no checks); otherwise coarse with checks, then the full map (at once if `now`)
    // held: the map on screen already shows this change (a brush stroke), so only a finer or the full map replaces it
    update(layout, { live = false, now = false, held = false } = {}) {
      const r = ++rev; stopFull();
      if (held) { shown = { rev: r, step: shown.step, held: true }; start(quick, { rev: r, layout, step: COARSE, checks: true }); on.busy('Checking on the coarse map'); timer = setTimeout(() => runFull(layout, r), IDLE_MS); return; }
      start(quick, { rev: r, layout, step: LIVE, checks: false });                      // something to see in 0.3 s
      if (!live) start(quick, { rev: r, layout, step: COARSE, checks: true });
      on.busy(live ? 'Preview' : 'Checking on the coarse map');
      if (!live) { if (now) runFull(layout, r); else timer = setTimeout(() => runFull(layout, r), IDLE_MS); }
    },
    hold() { const r = ++rev; stopFull(); quick.next = null; shown = { rev: r, step: shown.step, held: true }; },   // nothing on its way may replace the map now
    fullNow(layout) { if (!full.busy && full.has?.rev !== rev) runFull(layout, rev); },
    // The walk needs to know what lies on the ground, 3 s of work: the quick worker, idle once the full map is there, does it ahead
    lay(layout, { n, step, h, waterKind, frozen, ice, geometry }) { if (!quick.w || quick.busy || full.has?.rev !== rev) return; laid = rev; quick.w.postMessage({ type: 'lay', layout, world: { n, step, h, waterKind, frozen, ice, geometry } }); },
    ask(fn, ...args) {
      const ahead = fn === 'cover' && laid === rev, lane = ahead || full.has?.rev !== rev ? quick : full; if (ahead) laid = -1;
      if (!lane.w) return Promise.reject(new Error('Nothing drawn yet.'));
      return new Promise((yes, no) => { waiting.set(++asked, { yes, no, lane }); lane.w.postMessage({ type: 'ask', id: asked, fn, args }); });
    },
    get isFull() { return full.has?.rev === rev && !full.busy; },
  };
}
