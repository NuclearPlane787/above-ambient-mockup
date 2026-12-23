// A picture in 256 colours of its own, for a small PNG: the map is 10 million pixels and goes into git.
import { encodePng } from '../export.js';

// rgba: bytes, four a pixel. Median cut over 32 levels a channel: the box with the most spread is split until there are 256.
export function reduce(rgba, most = 256) {
  const N = 32768, count = new Float64Array(N), sum = new Float64Array(N * 3), cell = (i) => (rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | rgba[i + 2] >> 3;
  for (let i = 0; i < rgba.length; i += 4) { const k = cell(i); count[k]++; sum[k * 3] += rgba[i]; sum[k * 3 + 1] += rgba[i + 1]; sum[k * 3 + 2] += rgba[i + 2]; }
  const used = []; for (let k = 0; k < N; k++) if (count[k]) used.push(k);
  const mean = (k, c) => sum[k * 3 + c] / count[k];
  const box = (cells) => {                                            // its size, and along which channel it varies most
    let n = 0; const s = [0, 0, 0], q = [0, 0, 0]; for (const k of cells) { n += count[k]; for (let c = 0; c < 3; c++) { const v = mean(k, c); s[c] += v * count[k]; q[c] += v * v * count[k]; } }
    const spread = s.map((v, c) => q[c] - v * v / n), axis = spread.indexOf(Math.max(...spread)); return { cells, n, axis, worth: cells.length > 1 ? spread[axis] : 0, colour: s.map((v) => Math.round(v / n)) };
  };
  const boxes = [box(used)];
  while (boxes.length < most) {
    let i = 0; for (let j = 1; j < boxes.length; j++) if (boxes[j].worth > boxes[i].worth) i = j; const b = boxes[i]; if (!b.worth) break;
    const cells = b.cells.slice().sort((p, q) => mean(p, b.axis) - mean(q, b.axis)); let n = 0, cut = 0; while (cut < cells.length - 1 && (n += count[cells[cut++]]) < b.n / 2);
    boxes.splice(i, 1, box(cells.slice(0, cut)), box(cells.slice(cut)));
  }
  const to = new Uint8Array(N), palette = new Uint8Array(boxes.length * 3), data = new Uint8Array(rgba.length / 4);
  boxes.forEach((b, i) => { palette.set(b.colour, i * 3); for (const k of b.cells) to[k] = i; });
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) data[p] = to[cell(i)];
  return { palette, data };
}
export async function smallPng(canvas) {                              // -> a data: address
  const { width, height } = canvas, { palette, data } = reduce(canvas.getContext('2d').getImageData(0, 0, width, height).data), bytes = await encodePng({ width, height, bitDepth: 8, colorType: 3, data, palette });
  let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return `data:image/png;base64,${btoa(text)}`;
}
