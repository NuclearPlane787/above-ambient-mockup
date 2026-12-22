// What an eye can see over the real heights. Rays go out to every sample on the map's edge; along each, a sample is
// seen when nothing nearer stands higher in the view. Water counts at its surface.
export function viewshed(world, x, y, eye = 1.7) {
  const { n, step, h, waterKind, waterLevel } = world, half = (n - 1) * step / 2, seen = new Uint8Array(n * n);
  const top = (i) => waterKind[i] && waterLevel[i] > h[i] ? waterLevel[i] : h[i], c0 = Math.min(n - 1, Math.max(0, Math.round((x + half) / step))), r0 = Math.min(n - 1, Math.max(0, Math.round((half - y) / step))), z0 = top(r0 * n + c0) + eye;
  seen[r0 * n + c0] = 1;
  const ray = (r1, c1) => {
    const dc = c1 - c0, dr = r1 - r0, m = Math.max(Math.abs(dc), Math.abs(dr)); if (!m) return;
    const uc = dc / m, ur = dr / m, len = Math.sqrt(uc * uc + ur * ur), across = Math.abs(uc) < Math.abs(ur); let best = -Infinity;
    for (let k = 1; k <= m; k++) {                       // one coordinate is whole; the height between two samples on the other
      const fc = c0 + uc * k, fr = r0 + ur * k, f = across ? fc : fr, lo = Math.min(n - 2, Math.floor(f)), t = f - lo;
      const i = across ? Math.round(fr) * n + lo : lo * n + Math.round(fc), j = across ? i + 1 : i + n, a = (top(i) * (1 - t) + top(j) * t - z0) / (k * len);
      if (a >= best) { best = a; seen[t < 0.5 ? i : j] = 1; }
    }
  };
  for (let q = 0; q < n; q++) { ray(0, q); ray(n - 1, q); ray(q, 0); ray(q, n - 1); }
  return seen;
}
