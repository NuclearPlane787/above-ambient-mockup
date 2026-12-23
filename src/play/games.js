// The panel with the games (P): go on, begin again, three places of your own, and the saves to start from (src/play/starts.js).
import { el } from '../ui/dom.js';

export const SLOTS = ['play/slot-1', 'play/slot-2', 'play/slot-3'];
const clock = (h) => { const m = Math.floor(h * 60 + 1e-6) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }, told = (G) => `Day ${G.day}, ${clock(G.hour)}, Era ${G.era}`;
const button = (text, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, text);

export function createGames(host, game) {
  const { state, bus } = game, holder = el('div', { class: 'aap-holder aap-games' }); host.append(holder); let node = null, starts = null, sure = null;
  const close = () => { if (!node) return; node.remove(); node = null; sure = null; state.panel = null; bus.emit('panel', null); game.ctx.canvas?.focus?.({ preventScroll: true }); };
  const go = (G) => { if (!G) return game.say('This game could not be opened.'); close(); game.begin(G); };
  const ask = (what, text, f) => sure === what ? button(`Really: ${text.toLowerCase()}?`, f, { class: 'aap-main' }) : button(text, () => { sure = what; fill(); });          // the game that is running is lost: asked twice
  function fill() {
    const slots = SLOTS.map((key, i) => { const G = game.read(key); return el('li', {}, el('span', {}, el('b', {}, G?.name || `Place ${i + 1}`), ' ', el('small', {}, G ? told(G) : 'empty')), button('Save here', () => { game.keep(key, `Place ${i + 1}`); fill(); }), G && ask(key, 'Open', () => go(game.read(key)))); });
    const list = (starts ?? []).map((s) => el('li', {}, el('span', {}, el('b', {}, s.name), ' ', el('small', {}, s.what)), ask(s.id, 'Start', async () => go(await s.make(game)))));
    const body = [el('div', { class: 'aap-head' }, el('h2', {}, 'Games'), button('×', close, { class: 'aap-x', 'aria-label': 'Close', title: 'Close (Escape)' })), el('p', {}, `This game: ${told(game.G)}. It saves itself.`), el('div', { class: 'aap-row' }, button('Go on', close, { class: 'aap-main' }), ask('new', 'New game', () => go(game.fresh()))),
      el('h3', {}, 'Your places'), el('ul', { class: 'aap-list' }, ...slots), ...(list.length ? [el('h3', {}, 'Start from'), el('ul', { class: 'aap-list' }, ...list)] : [])];
    if (node) { node.replaceChildren(...body); node.querySelector('.aap-main')?.focus({ preventScroll: true }); } return body;
  }
  function open() {
    if (node) return; if (document.pointerLockElement) document.exitPointerLock?.(); node = el('div', { class: 'aap-card', role: 'dialog', 'aria-label': 'Games', tabindex: '-1' }); fill(); holder.append(node); state.panel = 'games'; bus.emit('panel', 'games');
    if (!starts) import('./starts.js').then((m) => { starts = m.STARTS; if (node) fill(); }, () => { starts = []; });
  }
  holder.addEventListener('keydown', (e) => { if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopPropagation(); close(); } else e.stopPropagation(); });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'click', 'wheel']) holder.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  return { open, close, get panel() { return node ? 'games' : null; }, key(code) { if (!node) return false; if (code === 'Escape' || code === 'KeyP') close(); return true; }, dispose() { close(); holder.remove(); } };
}
