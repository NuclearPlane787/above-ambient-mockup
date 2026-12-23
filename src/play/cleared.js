// Where something is built nothing grows. One dot a metre for the land round the walker, read by the shaders of plants and stones
// (aaBuilt in src/walk/light.js), and the same answer for the body, so that a tree you built over is neither seen nor felt.
const N = 512, MOVE_M = 96, FLAT = new Set(['foundation', 'floor', 'roof']);

export function createCleared(ctx) {
  const { THREE, light, state } = ctx, { uBuilt, uBuiltAt } = light.U, empty = uBuilt.value, dots = new Uint8Array(N * N), map = new THREE.DataTexture(dots, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  map.minFilter = map.magFilter = THREE.NearestFilter; let x0 = NaN, y0 = NaN, any = false;
  // Every square a thing covers; dot (i, j) is the metre from x0 + i to the east and, as three.js counts z, from the north edge down
  function fill(i, j, w, d) { any = true; for (let v = Math.max(0, Math.floor(j - y0)), b = Math.min(N, Math.ceil(j - y0 + d)); v < b; v++) for (let u = Math.max(0, Math.floor(i - x0)), a = Math.min(N, Math.ceil(i - x0 + w)); u < a; u++) dots[(N - 1 - v) * N + u] = 255; }
  function draw({ G }) {
    x0 = Math.round(state.x) - N / 2; y0 = Math.round(state.y) - N / 2; dots.fill(0); any = false;
    for (const p of G.pieces) if (FLAT.has(p.type)) fill(p.i, p.j, p.w, p.h);
    for (const m of G.machines) fill(m.i, m.j, m.w, m.d); for (const s of G.stores) fill(s.i, s.j, s.w ?? 2, s.d ?? 2);
    map.needsUpdate = true; uBuilt.value = map; uBuiltAt.value.set(x0, -(y0 + N), any ? 1 / N : 0, 0);
  }
  return {
    // changed: something was built or taken away
    update(game, changed) { if (changed || !(Math.abs(state.x - x0 - N / 2) < MOVE_M && Math.abs(state.y - y0 - N / 2) < MOVE_M)) draw(game); },
    built(x, y) { const u = Math.floor(x - x0), v = Math.floor(y - y0); return any && u >= 0 && v >= 0 && u < N && v < N && dots[(N - 1 - v) * N + u] > 0; },
    // The same list without what stands in a built square (`from` is where this one's own entries begin)
    without(part) { return part?.solids ? { solids: (x, y, reach, list = []) => { const from = list.length; part.solids(x, y, reach, list); let k = from; for (let i = from; i < list.length; i++) if (!this.built(list[i].x, list[i].y)) list[k++] = list[i]; list.length = k; return list; } } : part; },
    dispose() { uBuilt.value = empty; uBuiltAt.value.set(0, 0, 0, 0); map.dispose(); },
  };
}
