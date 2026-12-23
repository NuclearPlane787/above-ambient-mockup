// Running water on the hand-drawn shape: valleys and spurs grow where water gathers. The drawn shape (base) keeps
// pulling the ground back, so ridges and valleys stay where they were put; pinned points never move.

class Heap {
  constructor(cap) { this.k = new Float32Array(cap + 1); this.v = new Int32Array(cap + 1); this.n = 0; }
  push(key, val) {
    const { k, v } = this; let i = ++this.n;
    while (i > 1) { const p = i >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const { k, v } = this, top = v[1], key = k[this.n], val = v[this.n--], n = this.n; let i = 1;
    for (;;) { let c = i << 1; if (c > n) break; if (c < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
    k[i] = key; v[i] = val; return top;
  }
}

// Which way is steepest is shaken a little, differently each round, so streams bend instead of following the grid.
const shake = (i, it) => { let h = Math.imul(i ^ (it * 7919), 0x27d4eb2d); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// spring: how many cells must drain through a point before a stream starts to cut.
// drain: 1 where water leaves the land (sea, lakes, rivers). Map edges drain too.
export function erode(h, base, pin, drain, strength, n, { hard = null, spring = 0, iterations = 30, k = 0.02, pull = 0.1, talus = 0.95, step = 16, creep = 0, spread = false }) {
  const N = n * n, order = new Int32Array(N), recv = new Int32Array(N), done = new Uint8Array(N), area = new Float32Array(N), fill = new Float32Array(N);
  const heap = new Heap(N), dr = [-1, -1, -1, 0, 0, 1, 1, 1], dc = [-1, 0, 1, -1, 1, -1, 0, 1];
  const inv2 = 1 / Math.sqrt(2), part = new Float64Array(8);
  for (let it = 0; it < iterations; it++) {
    done.fill(0); heap.n = 0;
    for (let i = 0; i < N; i++) {
      const r = (i / n) | 0, c = i - r * n;
      if (drain[i] || r === 0 || c === 0 || r === n - 1 || c === n - 1) { heap.push(h[i], i); done[i] = 1; recv[i] = i; fill[i] = h[i]; }
    }
    let m = 0;
    while (heap.n) {
      const i = heap.pop(), r = (i / n) | 0, c = i - r * n; order[m++] = i;
      for (let q = 0; q < 8; q++) {
        const rr = r + dr[q], cc = c + dc[q]; if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const j = rr * n + cc; if (done[j]) continue;
        done[j] = 1; recv[j] = i; fill[j] = h[j] > fill[i] ? h[j] : fill[i] + 0.001; heap.push(fill[j], j);
      }
    }
    // the steepest way down, where there is one; otherwise the way the flood came
    for (let i = 0; i < N; i++) {
      if (recv[i] === i) continue;
      const r = (i / n) | 0, c = i - r * n; let best = 0, to = recv[i];
      for (let q = 0; q < 8; q++) {
        const rr = r + dr[q], cc = c + dc[q]; if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const j = rr * n + cc, s = (fill[i] - fill[j]) * (q === 1 || q === 3 || q === 4 || q === 6 ? 1 : inv2) * (0.45 + shake(i * 8 + q, it));
        if (s > best) { best = s; to = j; }
      }
      recv[i] = to;
    }
    // soil creep: rounds the blades between gullies
    if (creep) for (let r = 1; r < n - 1; r++) for (let c = 1; c < n - 1; c++) {
      const i = r * n + c; if (!pin[i]) h[i] += creep * ((h[i - 1] + h[i + 1] + h[i - n] + h[i + n]) * 0.25 - h[i]);
    }
    area.fill(1);
    // spread: water shares itself among all lower neighbours by steepness, so slopes facing between the eight directions of the
    // grid are not combed along them
    if (spread) for (let q = N - 1; q >= 0; q--) {
      const i = order[q]; if (recv[i] === i) continue; const r = (i / n) | 0, c = i - r * n; let t = 0;
      for (let e = 0; e < 8; e++) { const rr = r + dr[e], cc = c + dc[e], v = rr < 0 || cc < 0 || rr >= n || cc >= n ? 0 : (fill[i] - fill[rr * n + cc]) * (e === 1 || e === 3 || e === 4 || e === 6 ? 1 : inv2); t += part[e] = v > 0 ? v * Math.sqrt(v) : 0; }
      if (t > 0) for (let e = 0; e < 8; e++) { if (part[e]) area[(r + dr[e]) * n + c + dc[e]] += area[i] * part[e] / t; } else area[recv[i]] += area[i];
    } else for (let q = N - 1; q >= 0; q--) { const i = order[q]; if (recv[i] !== i) area[recv[i]] += area[i]; }
    for (let q = 0; q < N; q++) {
      const i = order[q], j = recv[i]; if (pin[i] || j === i) continue;
      const diag = ((i - j) % n + n) % n !== 0 && Math.abs(((i / n) | 0) - ((j / n) | 0)) === 1;
      const gather = area[i] - spring, f = gather <= 0 ? 0 : k * strength[i] * Math.sqrt(gather) * (diag ? inv2 : 1);
      const up = (fill[i] > h[i] ? fill[i] : h[i]), b = up + pull * (base[i] - up);
      let v = (b + f * h[j]) / (1 + f);
      const lim = h[j] + (hard ? hard[i] : talus) * step * (diag ? 1.41421356 : 1);       // loose rock doesn't stand steeper than this
      if (v > lim) v += (lim - v) * 0.7;
      h[i] = v > h[j] || base[i] < h[j] ? v : h[j];
    }
  }
  return area;
}
