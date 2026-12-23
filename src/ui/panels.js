// The two side panels. They read the state and call back; nothing here changes the layout except through edit().
import { LIMITS, RESOURCES, ERA_NAMES, SPEEDS_M_S } from '../constants.js';
import { el, fmt, metres, duration, clock } from './dom.js';
import { KINDS, itemOf, itemName } from './editor.js';
import { FEATURES, reshape } from './saves.js';
import { MARKS } from '../marks.js';
import { GEOLOGY, words, eras } from './draw.js';
import { MODES } from '../gen/sculpt.js';
import { PINPOINT } from '../checks-world.js';

export const LAYERS = [['regions', 'Regions'], ['biomes', 'Biomes'], ['geology', 'Geology'], ['deposits', 'Deposits'], ['water', 'Water'], ['sites', 'Sites'], ['routes', 'Routes'], ['landmarks', 'Landmarks'], ['formations', 'Formations'], ['marks', 'Waymarks'], ['trails', 'Trails'], ['labels', 'Labels'],
  ['contours', 'Contours'], ['grid', 'Grid'], ['early', 'Early Access'], ['wind', 'Wind'], ['temperature', 'Temperature'], ['slope', 'Slope'], ['sight', 'Sight from the field station']];
const section = (title, ...kids) => el('section', {}, el('h2', {}, title), kids);
const options = (list, value) => list.map(([id, name]) => el('option', { value: id, selected: id === value }, name));

export function leftPanel(root, app) {
  const { S, editor } = app, parts = {};
  parts.layout = el('section');
  parts.edit = el('section', { hidden: true }); parts.brush = brushPanel(app);
  const boxes = {};
  parts.layers = section('Layers', el('div', { class: 'layers' }, LAYERS.map(([id, name]) => el('label', { class: name.length > 14 ? 'tick wide' : 'tick' }, boxes[id] = el('input', { type: 'checkbox', id: `layer-${id}`, checked: S.layers[id], onchange: (e) => app.setLayer(id, e.target.checked) }), name)),
    el('label', { class: 'tick' }, boxes.moving = el('input', { type: 'checkbox', id: 'wind-moving', onchange: (e) => app.setMoving(e.target.checked) }), 'Moving wind')), el('div', { id: 'legend', 'aria-label': 'Kinds of country', hidden: true }));
  const eraText = el('p', { class: 'dim' }), eraIn = el('input', { type: 'range', id: 'era', min: 1, max: 8, step: 1, 'aria-label': 'Era', oninput: (e) => app.setEra(+e.target.value) });
  const hourText = el('span', { class: 'dim' }), hourIn = el('input', { type: 'range', id: 'hour', min: 0, max: 23.5, step: 0.5, 'aria-label': 'Hour', oninput: (e) => app.setHour(+e.target.value) });
  parts.era = section('Era', eraIn, eraText);
  parts.hour = el('section', {}, el('div', { class: 'between' }, el('h2', {}, 'Hour'), hourText), hourIn);
  parts.files = el('section');
  root.replaceChildren(parts.layout, parts.brush, parts.edit, parts.layers, parts.era, parts.hour, parts.files);

  const panel = {
    controls() {
      for (const id in boxes) boxes[id].checked = id === 'moving' ? S.moving : S.layers[id];
      eraIn.value = S.era; hourIn.value = S.hour; hourText.textContent = clock(S.hour);
      eraText.textContent = `${S.era} ${ERA_NAMES[S.era]}. ${S.era === 8 ? 'Everything is in use.' : S.reachNote || 'Later places are dimmed.'}`;
    },
    layout() {
      const known = app.index.some((l) => l.id === S.layoutId), pick = el('select', { id: 'layout', 'aria-label': 'Layout', onchange: (e) => app.loadLayout(e.target.value) }, options([...(known ? [] : [[S.layoutId, 'An older draft']]), ...app.index.map((l) => [l.id, `${l.name}${l.chosen ? ' (chosen)' : ''}`])], S.layoutId));
      parts.layout.replaceChildren(el('h2', {}, 'Layout'), pick,
        S.saveName ? el('p', {}, `Save: ${S.saveName}`) : '', S.edited ? el('div', { class: 'row' }, el('span', { class: 'dim', style: 'flex:1' }, 'Changed'), known && el('button', { id: 'shipped', style: 'flex:none;padding:2px 8px', onclick: () => app.loadLayout(S.layoutId) }, 'Back to shipped')) : el('p', { class: 'dim' }, 'As shipped'),
        S.notice ? el('p', { id: 'notice' }, S.notice) : '',
        app.layout?.note ? el('details', {}, el('summary', { class: 'dim' }, 'Note'), el('p', { class: 'dim' }, app.layout.note)) : '');
    },
    files() {
      const name = el('input', { type: 'text', id: 'save-name', maxlength: 60, placeholder: 'Name', 'aria-label': 'Save name', value: S.saveName ?? '', onkeydown: (e) => { if (e.key === 'Enter') app.save(name.value); } });
      const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'import-file', onchange: async () => { const f = file.files[0]; if (f) app.importText(await f.text(), f.name); file.value = ''; } });
      parts.files.replaceChildren(el('h2', {}, 'Saves'), el('div', { class: 'row' }, name, el('button', { id: 'save', style: 'flex:0 0 52px', onclick: () => app.save(name.value) }, 'Save')),
        ...app.saves().map((s) => el('div', { class: 'row save' }, el('button', { class: 'item', title: new Date(s.saved).toLocaleString(), onclick: () => app.loadSave(s) }, s.name), el('button', { class: 'x', 'aria-label': `Delete ${s.name}`, title: 'Delete this save', onclick: () => app.deleteSave(s) }, '×'))),
        S.deleted ? el('div', { class: 'row' }, el('span', { class: 'dim', style: 'flex:1' }, `${S.deleted.replaced ? 'Replaced an older' : 'Deleted'} ${S.deleted.name}`), el('button', { style: 'flex:0 0 60px', onclick: () => app.restoreSave() }, 'Put back')) : '',
        el('div', { class: 'row' }, el('button', { id: 'export-layout', onclick: app.exportLayout }, 'Export layout'), el('button', { id: 'import-layout', onclick: () => file.click() }, 'Import')), file,
        el('h2', { style: 'margin-top:14px' }, 'World files'), el('div', { class: 'row files' }, ['world.json', 'height.png', 'climate.png', 'biomes.png', 'map.png'].map((f) => el('button', { id: `export-${f.split('.')[0]}`, onclick: () => app.exportFile(f) }, f))));
    },
    edit() {
      parts.brush.update();
      const on = S.tool === 'edit', a = editor.adding; parts.edit.hidden = !on; if (!on) return;
      const single = editor.kind === 'all' ? null : editor.kind, list = single ? app.layout[single] ?? [] : [];
      parts.edit.replaceChildren(el('h2', {}, 'Edit'),
        el('select', { id: 'edit-kind', 'aria-label': 'Kind of item', onchange: (e) => { editor.kind = e.target.value; editor.select(null); } }, options([['all', 'Everything but ground'], ...Object.keys(KINDS).map((k) => [k, words(k)])], editor.kind)),
        list.length ? el('select', { id: 'edit-item', 'aria-label': 'Item', style: 'margin-top:5px', onchange: (e) => { if (e.target.value) { editor.select({ kind: single, i: +e.target.value }); app.showItem(); } } }, options([['', `${list.length} to choose from`], ...list.map((o, i) => [String(i), itemName(single, o, i)])], editor.sel?.kind === single ? String(editor.sel.i) : '')) : '',
        el('div', { class: 'row' }, a ? [el('button', { id: 'add-done', onclick: editor.finish }, 'Finish'), el('button', { onclick: editor.cancel }, 'Cancel')] : [el('button', { id: 'add', disabled: !single || KINDS[single].fixed, title: !single ? 'Choose a kind first' : KINDS[single].fixed ? 'Its shape is made in code, so a new one can’t be added here' : '', onclick: () => editor.add(single) }, single ? `Add to ${words(single).toLowerCase()}` : 'Add'), el('button', { id: 'delete', disabled: !editor.sel, onclick: () => editor.remove() }, editor.sel?.v !== undefined ? 'Delete point' : 'Delete')]),
        el('p', { class: 'dim' }, a ? (KINDS[a.kind].shape === 'spot' ? 'Click the map to place it.' : `Click the map for each point (${a.pts.length} so far). Double-click or Enter to finish.`) : 'Click to select, then drag a point or the whole shape. Double-click a line to add a point.'));
    },
  };
  return panel;
}

function brushPanel(app) {
  const { S, brush: b } = app, modes = MODES.map((m) => el('button', { id: `brush-${m}`, 'aria-pressed': 'false', onclick: () => { b.mode = m; root.update(); } }, words(m)));
  const slider = (id, name, key, min, max, step, show) => { const text = el('span', { class: 'dim' }), input = el('input', { type: 'range', id, min, max, step, 'aria-label': name, oninput: () => { b[key] = +input.value; root.update(); } }); return { text, input, key, show, node: el('div', {}, el('div', { class: 'between' }, el('span', {}, name), text), input) }; };
  const sliders = [slider('brush-size', 'Size', 'radius', 60, 1000, 10, (v) => `${2 * v} m across`), slider('brush-strength', 'Strength', 'strength', 5, 100, 5, (v) => `${v}%`)];
  const clear = el('button', { id: 'brush-clear', onclick: app.clearSculpt }, 'Remove all brushwork');
  const root = el('section', { hidden: true }, el('h2', {}, 'Brush'), el('div', { class: 'tools modes' }, modes), sliders.map((s) => s.node), el('p', { class: 'dim' }, 'Hold and drag on the map. [ and ] change the size. Rivers, cliffs and sites keep their shape. Ground raised out of a lake becomes an island.'), el('div', { class: 'row' }, clear));
  root.update = () => { root.hidden = S.tool !== 'brush'; modes.forEach((q, i) => q.setAttribute('aria-pressed', String(MODES[i] === b.mode))); for (const s of sliders) { s.input.value = b[s.key]; s.text.textContent = s.show(b[s.key]); } clear.disabled = !app.layout?.sculpt; };
  return root;
}
const FIELD_LISTS = {
  'marks.kind': () => Object.entries(MARKS).map(([id, m]) => [id, m.name]),
  resource: () => Object.entries(RESOURCES).map(([id, r]) => [id, `${r.name} (era ${r.era})`]),
  region: (L) => [['', 'None'], ...(L.regions ?? []).map((r) => [r.id, r.name ?? r.id])], serves: (L) => [['', 'None'], ...(L.regions ?? []).map((r) => [r.id, r.name ?? r.id])],
  'deposits.kind': () => [['rich', 'Rich'], ['deep', 'Deep']], 'routes.kind': () => ['rail', 'ropeway', 'air', 'belt'].map((k) => [k, words(k)]),
  'features.kind': () => FEATURES.map((k) => [k, words(k)]), 'geology.kind': () => Object.keys(GEOLOGY).map((k) => [k, words(k)]),
};
function itemForm(app) {
  const { editor, layout: L } = app, { sel } = editor, o = itemOf(L, sel); if (!o) return null;
  const K = KINDS[sel.kind], grid = el('div', { class: 'form' });
  const put = (obj, key, value, tag) => { editor.keep(tag); obj[key] = value; app.changed(false); };
  const field = (obj, key, sample, path) => {
    const value = obj[key], tag = `${sel.kind}.${sel.i}.${path}`, common = { 'aria-label': words(path), 'data-field': path }, lists = FIELD_LISTS[`${sel.kind}.${path}`] ?? FIELD_LISTS[path];
    let input;
    if (path === 'id' || path === 'made') input = el('span', { style: 'overflow-wrap:anywhere', 'data-field': path }, path === 'made' ? words(value ?? 'mesh') : value);    // how a formation is made is up to its shape
    else if (lists) input = el('select', { ...common, onchange: (e) => { if (sel.kind === 'features' && path === 'kind') { editor.keep(); reshape(o, e.target.value, app.heightAt(o.x ?? o.points[0][0], o.y ?? o.points[0][1])); app.changed(false); editor.select({ kind: sel.kind, i: sel.i }); } else put(obj, key, e.target.value, tag); } }, options(lists(L).some(([id]) => id === value) ? lists(L) : [[value ?? '', value || 'Not set'], ...lists(L)], value));
    else if (typeof sample === 'boolean') input = el('input', { ...common, type: 'checkbox', checked: !!value, onchange: (e) => put(obj, key, e.target.checked, tag) });
    else if (typeof sample === 'number') input = el('input', { ...common, type: 'number', step: 'any', value: value ?? '', onchange: (e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) put(obj, key, n, tag); else e.target.value = obj[key] ?? ''; } });
    else if (Array.isArray(sample)) input = el('input', { ...common, type: 'text', value: (value ?? []).join(', '), onchange: (e) => { const n = e.target.value.split(/[,\s]+/).filter(Boolean).map(Number); if (n.length && n.every(Number.isFinite) && (path === 'eras' || n.length === sample.length)) put(obj, key, n, tag); else e.target.value = (obj[key] ?? []).join(', '); } });
    else input = el('input', { ...common, type: 'text', value: value ?? '', title: value ?? '', onchange: (e) => put(obj, key, e.target.value, tag) });
    grid.append(el('span', { title: path }, words(path.replace('climate.', '').replace('.', ' '))), input);
  };
  const walk = (obj, samples, pre) => {
    for (const key of new Set([...Object.keys(obj), ...Object.keys(samples ?? {})])) {
      const s = obj[key] ?? samples?.[key]; if (['polygon', 'points'].includes(key) || s == null) continue;
      if (typeof s === 'object' && !Array.isArray(s)) walk(obj[key] ??= structuredClone(s), samples?.[key], `${pre}${key}.`);
      else if (!Array.isArray(s) || typeof s[0] === 'number') field(obj, key, s, pre + key);
    }
  };
  walk(o, sel.kind === 'features' ? { kind: '' } : K?.make(0), '');
  const tables = ['points', 'polygon'].filter((k) => o[k]?.length).map((part) => {
    const cols = part === 'polygon' ? ['x', 'y'] : { flow: ['x', 'y', 'half width', 'thick'], fin: ['x', 'y', 'crest'] }[sel.kind === 'features' && o.kind] ?? K?.cols ?? ['x', 'y', 'z'];
    return el('details', { open: part === 'points' }, el('summary', {}, `${part === 'points' ? 'Points' : 'Outline'} (${o[part].length})`), el('table', {}, el('tr', {}, el('th', {}, '#'), cols.map((c) => el('th', {}, c))),
      o[part].map((p, i) => el('tr', { 'aria-current': sel.part === part && sel.v === i ? 'true' : null }, el('td', { class: 'dim' }, i + 1), cols.map((c, j) => el('td', {}, el('input', { type: 'number', step: 'any', 'aria-label': `${part} ${i + 1} ${c}`, value: p[j] ?? '', onchange: (e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) put(p, j, n, `${sel.kind}.${sel.i}.${part}.${i}.${j}`); else e.target.value = p[j] ?? ''; } })))))));
  });
  return el('section', { id: 'item' }, el('h2', {}, itemName(sel.kind, o, sel.i), ' ', el('small', {}, words(sel.kind))), o.landmark && el('p', { id: 'landmark-sight' }, app.sightText(o.id)), grid, tables);
}

const limitRows = () => [
  ['Steepest walk', `${LIMITS.walk_max_slope_deg}°`], ['Deepest wade', `${LIMITS.wade_depth_m} m`],
  ...[1, 2, 3].map((e) => [`Era ${e} reach`, `up to ${metres(LIMITS.reach_m[e][1])}`]), ['Era 4 to 8 reach', `${metres(LIMITS.reach_m[4][0])} to ${metres(LIMITS.reach_m[4][1])}`],
  ['Site slope', `under ${fmt(LIMITS.site_max_slope * 100, 1)}%`], ['Runway slope', `under ${fmt(LIMITS.runway_max_slope * 100, 1)}%`],
  ['Rail grade', `${fmt(LIMITS.rail_max_grade * 100, 1)}%`], ['Rail curve radius', `at least ${LIMITS.rail_min_radius_m} m`], ['Rail cut or fill', `up to ${LIMITS.rail_cut_fill_m} m`],
  ['Ropeway length', `up to ${metres(LIMITS.ropeway_max_m)}`], ['Ropeway regions', LIMITS.ropeway_regions.join(', ')], ['Power site to deep water', `${LIMITS.cold_sink_m} m`], ['Deep water', `at least ${LIMITS.deep_water_m} m`],
  ['Airfield to steelworks', `at least ${metres(LIMITS.airfield_from_steelworks_m)}`], ['Approach slope', `1 in ${Math.round(1 / LIMITS.approach_slope)}`], ['Approach length', metres(LIMITS.approach_length_m)], ['Early Access square', metres(LIMITS.early_access_m)],
  ...[[1, 'Eras 1 to 3'], [4, 'Eras 4 and 5'], [6, 'Eras 6 to 8']].map(([e, t]) => [`Places per resource, ${t}`, `at least ${LIMITS.places.least[e]}, ${LIMITS.places.apart_m} m apart`]),
  ['Land far from any deposit', `up to ${fmt(LIMITS.empty.most_far * 100, 0)}% beyond ${metres(LIMITS.empty.far_m)}`], ['Middle distance to a deposit', `under ${LIMITS.empty.median_m} m`],
  [`Walks through one ${LIMITS.hub.square_m} m square`, `up to ${fmt(LIMITS.hub.most * 100, 0)}%`], ['Sites for each of Eras 4 to 6', `at least ${LIMITS.choice.sites} within ${metres(LIMITS.choice.walk_m)}`],
  ['Heat of an Era 4, an Era 5 site', `${LIMITS.sink.load_mw[4]}, ${LIMITS.sink.load_mw[5]} MW (placeholders)`], ['Sudden borders', `up to ${LIMITS.border.most_c} °C in ${LIMITS.border.per_m} m`],
  [`Land that says exactly where you are`, `at least ${fmt(PINPOINT.least * 100, 0)}%, ${fmt(PINPOINT.least_start * 100, 0)}% round the start`], ['Something one of a kind, clear of the land', `${PINPOINT.clear_deg}° of it within ${PINPOINT.near_m} m, and a second one`],
];
const pair = ([a, b]) => el('div', { class: 'between' }, el('span', { class: 'dim' }, a), el('span', {}, b));

export function rightPanel(root, app) {
  const { S } = app, item = el('div'), here = el('div'), dist = el('div'), checks = el('div'), open = new Set();
  root.replaceChildren(here, item, dist, checks, el('section', {}, el('details', { id: 'limits' }, el('summary', {}, 'Limits'), limitRows().map(pair))));
  return {
    item() { item.replaceChildren(itemForm(app) ?? ''); },
    spot() { here.replaceChildren(S.spot ? el('section', { id: 'here' }, el('h2', {}, 'Here'), el('p', {}, app.spotText()), el('button', { id: 'walk-here', onclick: () => app.walk({ ...S.spot }) }, 'Walk from here')) : ''); },
    sight() { const p = item.querySelector('#landmark-sight'), o = itemOf(app.layout, app.editor.sel); if (p && o) p.textContent = app.sightText(o.id); },
    distance() {
      const m = S.measure; dist.replaceChildren(S.tool !== 'measure' ? '' : section('Distance',
        !m?.a ? el('p', { class: 'dim' }, 'Click a start and an end on the map.') : !m.b ? el('p', { class: 'dim' }, 'Click the end.')
          : [el('p', {}, `${metres(Math.hypot(m.a[0] - m.b[0], m.a[1] - m.b[1]))} in a straight line`),
            m.rows ? el('table', { id: 'distances' }, el('tr', {}, ['By', 'Length', 'Time'].map((t) => el('th', {}, t))), m.rows.map((r) => el('tr', {}, el('td', {}, r.name), el('td', {}, r.length == null ? '–' : metres(r.length)), el('td', {}, r.length == null ? r.note ?? 'no way' : duration(r.time)))))
              : el('p', { class: 'dim' }, m.error ?? 'Finding the path…'),
            m.rows ? el('p', { class: 'dim' }, m.approx ? 'Approximate: the full map is still being drawn.' : m.note ?? '') : '']));
    },
    checks() {
      const c = S.checks;
      if (!c?.checks) { checks.replaceChildren(section('Checks', el('p', { class: 'dim', id: 'checks-note' }, S.checksNote ?? 'Waiting for the map.'))); return; }
      const failed = c.checks.filter((q) => !q.ok).length;
      checks.replaceChildren(el('section', { id: 'checks' }, el('h2', {}, failed ? `${failed} of ${c.checks.length} checks fail ` : `All ${c.checks.length} checks pass `, el('small', {}, S.checksStale ? 'updating' : S.checksStep > 4 ? `approximate, ${S.checksStep} m samples` : 'full map')),
        c.checks.map((q) => el('details', { class: `check${q.ok ? '' : ' bad'}`, 'data-check': q.id, open: open.has(q.id), ontoggle: (e) => { if (e.target.open) open.add(q.id); else open.delete(q.id); } },
          el('summary', {}, el('span', { class: 'mark' }, q.items?.[0]?.skipped ? 'Later' : q.ok ? 'Pass' : 'Fail'), el('span', {}, q.title), el('span', { class: 'dim' }, q.items?.length ?? '')), el('p', {}, q.summary),
          [...(q.items ?? [])].sort((a, b) => a.ok - b.ok).map((i) => el('button', { class: `item${i.ok ? '' : ' bad'}`, 'aria-current': S.mark?.item === i ? 'true' : null, onclick: (e) => { for (const b of checks.querySelectorAll('[aria-current]')) b.removeAttribute('aria-current'); e.currentTarget.setAttribute('aria-current', 'true'); app.showMark(i); } }, i.ok ? '' : 'Fail: ', i.text))))));
    },
  };
}
export const distanceRows = (m) => Object.keys(SPEEDS_M_S).map((k) => { const r = m.transports[k]; return { name: words(k), length: r?.length_m, time: r?.time_s, note: k === 'train' ? 'no railway near' : 'no way' }; });
