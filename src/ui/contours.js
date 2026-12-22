// Marching squares every 20 m of height, in 1 km tiles so the map draws only what is in view. Lakes and sea are level.
const TILES = 8, STEP_Z = 20;
export function contours(world) {
  const { n, step, h, waterKind, waterLevel } = world, skip = step < 8 ? 2 : 1, m = (n - 1) / skip, cell = step * skip, half = (n - 1) * step / 2;
  const tiles = Array.from({ length: TILES * TILES }, () => ({ minor: [], major: [], marks: new Map() }));
  const at = (r, c) => { const i = r * skip * n + c * skip; return waterKind[i] && waterKind[i] !== 2 ? waterLevel[i] : h[i]; };
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
    const a = at(r, c), b = at(r, c + 1), d = at(r + 1, c), e = at(r + 1, c + 1);
    const lo = Math.min(a, b, d, e), hi = Math.max(a, b, d, e), first = Math.ceil((lo + 1e-4) / STEP_Z), last = Math.floor(hi / STEP_Z);
    if (last < first) continue;
    const x = c * cell - half, y = half - r * cell, tile = tiles[(r * TILES / m | 0) * TILES + (c * TILES / m | 0)];
    for (let k = first; k <= last; k++) {
      const z = k * STEP_Z + 0.001, p = [];
      if ((a > z) !== (b > z)) p.push(x + cell * (z - a) / (b - a), y);
      if ((b > z) !== (e > z)) p.push(x + cell, y - cell * (z - b) / (e - b));
      if ((d > z) !== (e > z)) p.push(x + cell * (z - d) / (e - d), y - cell);
      if ((a > z) !== (d > z)) p.push(x, y - cell * (z - a) / (d - a));
      const list = k % 5 ? tile.minor : tile.major;
      for (let i = 0; i + 3 < p.length; i += 4) list.push(p[i], p[i + 1], p[i + 2], p[i + 3]);
      if (k % 5 === 0 && p.length === 4) {                    // one place to write the height, near the tile's middle
        const w = Math.abs(r % (m / TILES) - m / TILES / 2) + Math.abs(c % (m / TILES) - m / TILES / 2), old = tile.marks.get(k);
        if (!old || w < old.w) tile.marks.set(k, { w, z: k * STEP_Z, x: p[0], y: p[1], dx: p[2] - p[0], dy: p[3] - p[1] });
      }
    }
  }
  return tiles.map((t) => ({ minor: new Float32Array(t.minor), major: new Float32Array(t.major), marks: [...t.marks.values()] }));
}
