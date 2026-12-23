// Where something is built nothing grows: the map the plants' shaders read, and the same answer for the body.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { createCleared } from '../src/play/cleared.js';
import { createLight, LIGHT_GLSL } from '../src/walk/light.js';

const setup = () => { const light = createLight(), state = { x: 100.4, y: -50.2 }; return { light, state, cleared: createCleared({ THREE, light, state }) }; };
const game = (pieces = [], machines = [], stores = []) => ({ G: { pieces, machines, stores } });
// What aaBuilt() in the shader answers, by the same sums: a place in three.js's axes, the nearest dot
function shader({ uBuilt, uBuiltAt }, x, y) { const a = uBuiltAt.value; if (a.z <= 0) return false; const u = (x - a.x) * a.z, v = (-y - a.y) * a.z, { data, width: n } = uBuilt.value.image; return u > 0 && v > 0 && u < 1 && v < 1 && data[Math.floor(v * n) * n + Math.floor(u * n)] > 127; }

test('squares under foundations, floors, roofs, machines and stores are clear, and no others; the shader sees the same', () => {
  const { light, cleared } = setup(); cleared.update(game([{ type: 'foundation', i: 100, j: -60, w: 4, h: 4 }, { type: 'roof', i: 110, j: -60, w: 2, h: 3 }, { type: 'wall', i: 120, j: -60, w: 4, h: 4 }], [{ i: 90, j: -40, w: 2, d: 3 }], [{ i: 80, j: -40, w: 2, d: 2 }]), true);
  let n = 0; for (let x = 70.5; x < 130; x++) for (let y = -70.5; y < -30; y++) { const b = cleared.built(x, y); assert.equal(b, shader(light.U, x, y), `${x}, ${y}`); n += b; } assert.equal(n, 16 + 6 + 6 + 4);
  assert.ok(cleared.built(100.1, -59.9) && cleared.built(103.9, -56.1)); assert.ok(!cleared.built(99.9, -58) && !cleared.built(104.1, -58) && !cleared.built(102, -60.1) && !cleared.built(102, -55.9));
});
test('nothing built, or taken down again: nothing is cleared, and Walk pays one comparison', () => {
  const { light, cleared } = setup(); assert.equal(light.U.uBuiltAt.value.z, 0); const g = game([{ type: 'floor', i: 100, j: -60, w: 4, h: 4 }]); cleared.update(g, true); assert.ok(cleared.built(101, -59)); g.G.pieces.length = 0; cleared.update(g, true); assert.ok(!cleared.built(101, -59)); assert.equal(light.U.uBuiltAt.value.z, 0);
  assert.match(LIGHT_GLSL, /bool aaBuilt\(vec3 p\) \{ if \(uBuiltAt\.z <= 0\.0\) return false;/);
});
test('the map follows the walker, and leaves nothing behind', () => {
  const { light, state, cleared } = setup(), g = game([{ type: 'foundation', i: 400, j: 0, w: 4, h: 4 }]), empty = light.U.uBuilt.value; cleared.update(g, true); assert.ok(!cleared.built(401, 1), 'too far off to matter'); state.x = 380; cleared.update(g, false); assert.ok(cleared.built(401, 1)); assert.ok(shader(light.U, 401, 1)); cleared.dispose(); assert.equal(light.U.uBuiltAt.value.z, 0); assert.notEqual(light.U.uBuilt.value, undefined); assert.ok(empty);
});
test('the body feels no tree that was built over, and what others put in the list stays', () => {
  const { cleared } = setup(); cleared.update(game([{ type: 'foundation', i: 100, j: -60, w: 4, h: 4 }]), true); const part = cleared.without({ solids(x, y, r, list) { list.push({ x: 101, y: -59 }, { x: 90, y: -59 }); return list; } }), own = { x: 102, y: -58 }, list = [own]; part.solids(100, -58, 12, list); assert.deepEqual(list, [own, { x: 90, y: -59 }]); assert.equal(cleared.without(undefined), undefined);
});
