// As sharp as 60 frames a second allow: watches what a picture costs the graphics chip, and draws with fewer or more pixels.
// Where the browser gives no graphics timer (Safari, Firefox) it goes by late frames, and then only ever downwards.
export const STEPS = [1, 1.25, 1.5, 1.75, 2], TOO_LONG_MS = 14.6, AIM_MS = 13;
const EVERY = 7, ENOUGH = 9, REST_S = 6;                              // one picture in seven is timed; nine of them make a judgement; then a rest before going up again

// The next number of pixels for each point of the screen. ms: what a picture takes at `ratio`; most: what the screen has.
export function decide(ratio, ms, most = 2) {
  const steps = [...STEPS.filter((s) => s < most), most], cost = (r) => ms * (0.25 + 0.75 * (r / ratio) ** 2);     // about a quarter doesn't depend on the pixels
  if (ms > TOO_LONG_MS) return steps.filter((s) => s < ratio && cost(s) < AIM_MS).at(-1) ?? steps[0];
  return steps.filter((s) => s > ratio && cost(s) < AIM_MS).at(0) ?? Math.min(ratio, most);
}
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

// change(ratio): called with the new number. now: seconds.
export function createSharp(renderer, most, change) {
  const gl = renderer.getContext(), ext = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') ?? null, waiting = [], free = [], times = [], late = [];
  let ratio = most, frame = 0, open = null, changed = -1e9, last = 0, dead = false;
  const set = (r, now) => { times.length = late.length = 0; if (r === ratio) return; ratio = r; changed = now; change(r); };
  return {
    get ratio() { return ratio; }, get ms() { return times.length ? middle(times) : null; }, get timed() { return !!ext; },
    before() { if (!ext || dead || open || waiting.length > 3 || frame++ % EVERY) return; open = free.pop() ?? gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, open); },
    after() { if (!open) return; gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push(open); open = null; },
    // once a drawn frame
    judge(now) {
      const gap = now - last; last = now;
      if (ext) {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { free.push(...waiting.splice(0)); return; }
        while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) { const q = waiting.shift(); times.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); free.push(q); if (times.length > ENOUGH) times.shift(); }
        if (times.length < ENOUGH || now - changed < 1) return; const r = decide(ratio, middle(times), most); if (r < ratio || now - changed > REST_S) set(r, now); return;
      }
      if (gap > 0.25) return; late.push(gap > 0.0205 ? 1 : 0); if (late.length < 90) return; const share = late.reduce((a, b) => a + b, 0) / late.length; late.length = 0; if (share > 0.35) set(decide(ratio, 18, most), now);
    },
    dispose() { dead = true; for (const q of [...waiting, ...free]) gl.deleteQuery(q); },
  };
}
