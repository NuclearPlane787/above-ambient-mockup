// The number of pixels follows what a picture costs: fewer when it takes too long, more when there is room, never back and forth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, STEPS, TOO_LONG_MS, createSharp } from '../src/walk/sharp.js';

test('too slow: the sharpest step that fits. Room to spare: one step up. In between: nothing', () => {
  assert.equal(decide(2, 10), 2); assert.equal(decide(2, 14), 2); assert.ok(decide(2, 20) < 2); assert.equal(decide(2, 200), 1); assert.equal(decide(1, 200), 1); assert.equal(decide(1, 3), 1.25); assert.equal(decide(1, 3, 1), 1); assert.equal(decide(1.5, 13), 1.5); assert.equal(decide(2, 5, 1.5), 1.5);
});
test('it settles: whatever a picture costs, no step leads back to the one before', () => {
  for (let full = 2; full < 60; full += 0.5) for (const share of [0.1, 0.25, 0.5]) {                                    // the real cost at 2 pixels a point, and how much of it doesn't depend on the pixels
    const cost = (r) => full * (share + (1 - share) * r * r / 4); let r = 2; const seen = []; for (let i = 0; i < 12; i++) { const q = decide(r, cost(r)); seen.push(q); r = q; }
    assert.ok(seen.slice(-5).every((q) => q === r), `${full} ms, ${share}: ${seen}`); assert.ok(cost(r) <= TOO_LONG_MS || r === STEPS[0], `${full} ms, ${share}: ${cost(r)} ms at ${r}`);
  }
});
test('without a graphics timer it goes by late frames, and only down', () => {
  const steps = [], s = createSharp({ getContext: () => ({ getExtension: () => null }) }, 2, (r) => steps.push(r)); let t = 0; const run = (gap, n) => { for (let i = 0; i < n; i++) { t += gap; s.before(); s.after(); s.judge(t); } };
  run(1 / 60, 400); assert.deepEqual(steps, []); run(1 / 30, 50); assert.equal(steps.length, 1); assert.ok(steps[0] < 2); run(1 / 60, 2000); assert.equal(steps.length, 1); run(1, 200); assert.equal(steps.length, 1); assert.equal(s.timed, false); s.dispose();
});
