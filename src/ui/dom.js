// el('p', { class: 'dim', onclick }, 'text', child…). Text always goes in as a text node, so user text can't be markup.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e[k] = v;
    else if (k === 'value' || k === 'checked' || k === 'open') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return e;
}
export const $ = (id) => document.getElementById(id);
export const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−') : '–';
export const metres = (m) => m >= 1000 ? `${fmt(m / 1000, 2)} km` : `${fmt(m)} m`;
export const clock = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
export function duration(sec) {
  const s = Math.round(sec);
  return s < 90 ? `${s} s` : s < 5400 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${fmt(s / 3600, 1)} h`;
}
export function download(name, data, type) {
  const url = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  el('a', { href: url, download: name }).click();
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 5000);
}
