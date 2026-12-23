// A plain ground for looking at the other parts while ground.js is being worked on: 2 m squares near a point, 32 m far away.
import * as THREE from '../vendor/three.module.js';
import { litMaterial } from '../src/walk/light.js';
export function stubGround(ctx) {
  const { land, state, light } = ctx, g = new THREE.Group(), mat = litMaterial(light, { colours: true, side: THREE.DoubleSide });
  const patch = (cx, cy, half, step, sink) => {
    const n = Math.round(2 * half / step) + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = [], c = new THREE.Color();
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) { const x = cx - half + q * step, y = cy + half - r * step, i = (r * n + q) * 3, k = land.kind(x, y); pos[i] = x; pos[i + 1] = land.height(x, y) - sink; pos[i + 2] = -y; c.set(k.snow > 0.5 ? '#dfe5ea' : k.rock > 0.5 ? '#75737a' : '#8a8a5e'); col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; if (r < n - 1 && q < n - 1) { const a = r * n + q; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m);
  };
  patch(0, 0, 4032, 32, 3); patch(state.x, state.y, 200, 2, 0); return g;
}
