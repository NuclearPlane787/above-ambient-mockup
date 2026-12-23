// What the player wants, read once a frame: keys by their place on the keyboard (event.code, so any layout and any
// language works), the look by mouse or trackpad. A click takes the pointer (Pointer Lock); dragging turns the view too,
// for when the browser refuses the lock or nobody wants it. Every other key goes out as ctx.bus 'key'.
const LOOK_DEG = 0.12, DRAG = 1.5;           // degrees a pixel at sensitivity 1; dragging turns further, the screen has an edge
const WILD_PX = 200;                         // some browsers report one huge movement right after a lock
const TAP_MS = 300, CLICK_PX = 5, AGAIN_MS = 450, AGAIN = 5;
const FORWARD = ['KeyW', 'ArrowUp'], BACK = ['KeyS', 'ArrowDown'], LEFT = ['KeyA', 'ArrowLeft'], RIGHT = ['KeyD', 'ArrowRight'], RUN = ['ShiftLeft', 'ShiftRight'];
const MOVES = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...RUN, 'Space']), ALONE = /^(Shift|Control|Alt|Meta|OS|CapsLock|Fn|Lang|Kana|Convert|NonConvert|Unidentified|$)/;

// ctx: { canvas, state, bus }. state.sensitivity (1), state.panel (not null: a map or menu is open), state.noLock (true: never take the pointer)
export function createInput(ctx) {
  const { canvas, state, bus } = ctx, doc = document, win = window, held = new Set(), offs = [], out = { yaw: 0, pitch: 0, fwd: 0, side: 0, sprint: false, jump: false };
  let yaw = 0, pitch = 0, jumped = false, run = false, lastW = -1e9, drag = null, dragged = false, tries = 0, refused = 0, promised = false, timer = 0, back = false, freed = -1e9, was = false, dead = false, live = true;
  const on = (el, names, f, o) => { for (const name of names.split(' ')) { el.addEventListener(name, f, o); offs.push(() => el.removeEventListener(name, f, o)); } };
  const locked = () => doc.pointerLockElement === canvas, open = () => state.panel !== null && state.panel !== undefined, busy = () => open() || !!state.paused;
  const look = (y, p) => { yaw = ((y % 360) + 360) % 360; pitch = Math.max(-89, Math.min(89, p)); };
  const either = (codes) => codes.some((c) => held.has(c)) ? 1 : 0;
  function letGo() { held.clear(); jumped = run = false; drag = null; }

  // Has something that takes keys the focus? 'text' takes all of them, a slider only the arrows and their kind.
  function field() {
    const el = doc.activeElement; if (!el) return ''; const tag = (el.tagName ?? '').toUpperCase(); if (el.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT') return 'text'; if (tag !== 'INPUT') return '';
    return /^(button|checkbox|radio|submit|reset|image|file|color)$/.test(el.type) ? '' : el.type === 'range' ? 'slider' : 'text';
  }

  // ---- the pointer ----
  // Browsers refuse a lock for a second or so after Escape: so ask again, quietly, for two seconds after the click. First for
  // the hand's own movement, without the system's acceleration; where that is refused, the next try is for the plain lock.
  function lock(times = AGAIN) {
    clearTimeout(timer); tries = times; if (dead || locked() || state.noLock || !canvas.requestPointerLock) return; const raw = refused % 2 === 0; promised = false;
    try { const p = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock(); promised = !!p?.catch; p?.catch?.((e) => refuse(raw && e?.name === 'NotSupportedError')); } catch { refuse(raw); }
  }
  function refuse(atOnce) {
    if (dead || locked()) return; refused++; if (atOnce) return lock(tries);                      // it only doesn't know that option
    if (tries > 0) { clearTimeout(timer); timer = setTimeout(() => { if (!busy()) lock(tries - 1); }, AGAIN_MS); }
  }
  on(doc, 'pointerlockerror', () => { if (!promised) refuse(false); });                            // older browsers give no promise, only this event
  const unlock = () => { if (locked()) doc.exitPointerLock?.(); };
  function turn(dx, dy, k) {
    if (busy() || !(Math.abs(dx) <= WILD_PX && Math.abs(dy) <= WILD_PX)) return;
    const s = LOOK_DEG * k * (state.sensitivity > 0 ? state.sensitivity : 1); look(yaw + dx * s, pitch - dy * s);
  }
  on(doc, 'pointerlockchange', () => { const l = locked(); if (l) { clearTimeout(timer); tries = refused = 0; drag = null; } else if (was) freed = performance.now(); if (l !== was) { was = l; bus.emit('lock', l); } });
  on(doc, 'mousemove', (e) => { if (locked()) turn(e.movementX, e.movementY, 1); });
  on(canvas, 'pointerdown', (e) => { dragged = false; if (e.button !== 0 || locked() || busy()) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }; try { canvas.setPointerCapture?.(e.pointerId); } catch { /* the pointer has gone already */ } });
  on(canvas, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || locked()) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
    if (drag.far > CLICK_PX) { dragged = true; turn(dx, dy, DRAG); }
  });
  on(canvas, 'pointerup pointercancel', (e) => { if (e.pointerId === drag?.id) drag = null; });
  on(canvas, 'click', (e) => { if (!e.button && !dragged && !busy()) lock(); dragged = false; });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'wheel gesturestart gesturechange', (e) => e.preventDefault(), { passive: false });   // two fingers move nothing here: no scrolling, no zoom, no going back a page

  // ---- the keys ----
  on(win, 'keydown', (e) => {
    if (!live) return; const c = e.code || ''; if (e.metaKey || /^(Meta|OS)/.test(c)) return letGo();               // while Command is down a Mac doesn't tell which keys are let go
    if (e.ctrlKey || e.altKey) return; const f = field(); if (f === 'text' || (f === 'slider' && /^(Arrow|Page|Home|End)/.test(c))) return;
    if (!MOVES.has(c)) {
      if (e.repeat || ALONE.test(c)) return;
      if (c === 'Escape' && (locked() || performance.now() - freed < 200)) return unlock();       // the first Escape only frees the pointer, as browsers have it
      bus.emit('key', c); return;
    }
    if (!busy()) e.preventDefault();                                                              // no scrolling, and no pressing a button that still has the focus
    if (e.repeat) return; held.add(c);
    if (c === 'Space') jumped = true; else if (FORWARD.includes(c)) { if (e.timeStamp - lastW < TAP_MS) run = true; lastW = e.timeStamp; }
  });
  on(win, 'keyup', (e) => { if (!live) return; const c = e.code || ''; if (/^(Meta|OS)/.test(c)) return letGo(); held.delete(c); if (!either(FORWARD)) run = false; if (c === 'Space' && !busy() && field() !== 'text') e.preventDefault(); });
  on(win, 'blur pagehide', letGo); on(doc, 'visibilitychange', () => { if (doc.hidden) letGo(); });

  // A panel frees the pointer, and gives it back when it closes; so does a pause.
  function hand() { if (busy()) { if (locked()) { back = true; unlock(); } } else if (back) { back = false; lock(2); } }
  const heard = [bus.on?.('pause', (p) => { if (p) letGo(); hand(); }), bus.on?.('panel', hand)];

  const style = canvas.style ?? {}, before = [style.touchAction, style.userSelect, style.outline]; Object.assign(style, { touchAction: 'none', userSelect: 'none', outline: 'none' }); if (canvas.tabIndex < 0) canvas.tabIndex = -1;
  look(state.yaw ?? 0, state.pitch ?? 0);
  return {
    // Once a frame. The same object every time.
    read() {
      hand(); const still = busy() || field() === 'text';
      out.yaw = yaw; out.pitch = pitch; out.fwd = still ? 0 : either(FORWARD) - either(BACK); out.side = still ? 0 : either(RIGHT) - either(LEFT);
      out.sprint = !still && (run || !!either(RUN)); out.jump = !still && (jumped || held.has('Space')); jumped = false; return out;
    },
    look, lock: () => lock(), unlock, get locked() { return locked(); },
    enable(yes) { live = !!yes; if (live) return; clearTimeout(timer); back = false; unlock(); letGo(); },   // off while the planner is on screen: its keys are its own
    dispose() { if (dead) return; dead = true; clearTimeout(timer); unlock(); for (const f of offs) f(); for (const f of heard) f?.(); letGo(); [style.touchAction, style.userSelect, style.outline] = before; },
  };
}
