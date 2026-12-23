// The thermal visor's false colours. One ramp whose steps grow lighter all the way, so it reads without telling red from green
// (and in grey). Pure, no three.js: the screen's scale can take its colours from here, so that scale and picture always agree.
export const VISOR = { from: -40, to: 100 };                          // °C at the two ends; beyond them it stays at the end's colour
export const RAMP = [[0, '#0a1034'], [0.2, '#2f1c70'], [0.4, '#7b2b80'], [0.6, '#cf5342'], [0.8, '#f2a033'], [1, '#fff5c8']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const rampAt = (t) => clamp((t - VISOR.from) / (VISOR.to - VISOR.from), 0, 1);
export function rampColour(t) {                                       // °C → [r, g, b], 0..255
  const q = rampAt(t); let i = 0; while (i < RAMP.length - 2 && q > RAMP[i + 1][0]) i++; const [p, a] = RAMP[i], [e, b] = RAMP[i + 1], k = (q - p) / (e - p), A = rgb(a), B = rgb(b); return A.map((v, j) => Math.round(v + (B[j] - v) * k));
}
export const rampCss = () => `linear-gradient(to right, ${RAMP.map(([q, c]) => `${c} ${q * 100}%`).join(', ')})`;
// how light a colour looks, CIE L*, 0..100
export const lightness = ([r, g, b]) => { const f = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, y = 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
