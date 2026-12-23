# The contract for the game part (v0.3.0, Era 1)

Written by the lead before anybody builds. If something here can't work, do the nearest thing that can and say so in your report. Don't change another file's side of it.

## Who owns what

| File in `src/play/` | Owner | DOM? three.js? |
|---|---|---|
| `CONTRACT.md`, `numbers.js`, `play.js`, `NUMBERS.md` | lead | |
| `build.js` (pieces, faces, costs, undo, solids, aiming), `tool.js` (build mode) | A | no, no |
| `rooms.js` (rooms, holes), `heat.js` (the physics) | B | no, no |
| `sim.js` (clock, steps, what E does, events), `goods.js`, `machines.js`, `era1.js` (orders, the night's test), `saves.js` | C | no, no |
| `looks.js`, `looks-*.js` (pieces, machines, goods, frost, glow, smoke, steam, the visor, the ghost) | D | three.js, no DOM |
| `screen.js`, `play.css` | E | DOM, no three.js |
| `tests/play-verify.mjs`, `tests/play-verify*.test.mjs`, `tests/player.mjs` | F, the verifier | no |

Each owner writes its own `tests/play-<name>.test.mjs` (`node --test`). Nobody else's files. `play.js` is the only file that joins them to the walk.
**Pure** files run the same in Node and Chrome: no `Date`, no `Math.random` (use `hash` from `../gen/noise.js` with a counter kept in the state), no `performance`.

## Axes and units

- Metres: `x` east, `y` north, `z` up (height above the sea). three.js: `X = x`, `Y = z`, `Z = -y`. Compass degrees: 0 north, 90 east.
- kg, kW in the tables, **W inside `heat.js`**, °C, m³/s. Seconds are **real seconds at normal speed**: a day is 2,400 s, one real second is 36 on the game's clock. All `s` and kg a minute in `numbers.js` are real ones. Heat capacities are divided by 36 (`HEAT.fast`) and so everything runs in real seconds.
- The grid is the map's own: a cell is 1 x 1 x 1 m with `i = floor(x)`, `j = floor(y)`. Upwards, cells count from the height of the building's **frame**: cell `k` of frame `f` reaches from `f.z + k` to `f.z + k + 1`. Level 0 is the top of the first foundation.

## The state `G`: plain data, a save is `JSON.stringify(G)`

```js
G = {
  v: 1, name: 'My game', map: 'f', seed: 1, next: 1,        // next: the next free id, for everything
  t: 0,                                                      // real seconds played at normal speed, since the arrival
  hour: 16.5, day: 1,                                        // follow from t (sim.js sets them)
  era: 1, rate: 1,                                           // rate: 1 or 8
  me: { x, y, yaw, pitch },                                  // where the player is (play.js)
  frames: [{ id, z }],
  pieces: [Piece], machines: [Machine], stores: [Store], heaps: [Heap], belts: [Belt],
  crates: { bloomery: 1, ... },                              // machines you have but haven't set up
  pack: { item: null, n: 0 },                                // what you carry: one kind of thing, n in the item's units
  orders: { at: 0, made: {}, since: 0, due: null, done: [] },// at: index in ORDERS. made: made since it was given
  said: [{ t, day, hour, text, from: 'survey' | 'log' }],    // messages, oldest first
  nights: [Night],                                           // newest last, the running one included (its `result` is null)
  heat: null,                                                // heat.js's own, for saves
  air_kg: 0, spent_kg: 0,                                    // gone up the flues; gone off with the survey (orders are kept in the store unless they say otherwise)
  undo: [],
}
Piece   = { id, type, mat, frame, dir, i, j, k, w, h, open, paid: { item: n } }
Machine = { id, kind, i, j, z, turn, w, d, h, on: true, recipe: null, doing: null, left: 0, off: false, v: 0, why: null, temp: 0, burnt: 0 }
Store   = { id, i, j, z, turn, w, d, h, home: true|false, name, goods: { item: n } }
Heap    = { id, item, x, y, n }                               // dug, at a deposit
Belt    = { id, from: { x, y, item }, to: storeId, line: [[x, y], ...], m, paid }
Night   = { day, from_t, to_t, iron_s: 0, strips: { machineId: { name, v: [0..1 | null, ...] } }, result: null | { pass, iron: 0..1, slowest: 0..1, why } }
```

**Piece.** `dir` says which way its plane faces. `i, j, k`: its lowest corner in cells. `w x h`: its size.
- `'z'` lies flat in the plane at height `frame.z + k`: foundation, floor, roof, roof_vent. Covers `i..i+w-1` by `j..j+h-1`.
- `'x'` stands in the plane `x = i`: covers `j..j+w-1` along y and `k..k+h-1` up. `'y'` stands in the plane `y = j`: covers `i..i+w-1` along x and `k..k+h-1` up. For wall, door, big_door, wall_vent.
- `stairs`: `dir` is `'n' 'e' 's' 'w'`, the way up; from the edge of cell `i, j` at level `k`, `w` wide, `h` metres up over `h` metres of ground. They close nothing.
- **An opening (door, big_door, roof_vent, wall_vent) lies over the wall or roof it's put in**: the wall piece stays, the opening's faces win. Taken down, the wall is whole again. A foundation's skirt down to the land is drawing and collision, not a face.
- `mat`: `timber | brick | steel | panel`. Foundations and openings are `timber` in Era 1.

**Machine.** Footprint `i..i+w-1` by `j..j+d-1` (already turned), standing at height `z`: on a foundation or a floor, or on level land (at most 0.5 m between the corners). `turn` 0..3: its front faces north, east, south, west. `on`: the player's switch. `doing`: the recipe of the batch in hand, `left`: seconds of it to go at full speed (its goods are already in the machine). `off`: tripped by cold or heat until it's back in range. `v`: its speed now, 0..1. `why`: `null | 'cold' | 'hot' | 'goods' | 'fuel' | 'switched off' | 'no store'`. `temp`: the air round it.

## The object `game` (made by `play.js`, handed to D and E, never saved)

```js
game = { G, N, build, tool, sim, land, state, bus, looks, screen, look, visor: false, days: { ... } }
```
`N` is everything in `numbers.js`. `state`, `land`, `bus` are the walk's (`src/walk/walk.js`). `look`: what the player looks at within 5 m (20 m in build mode and with the visor), made by `play.js` every frame from `build.ray` and `sim.ray`:
`look = null | { kind: 'machine' | 'store' | 'piece' | 'deposit' | 'heap' | 'board' | 'crates' | 'ground', id, x, y, z, dist, item? }`.

## A: `build.js` and `tool.js`

```js
createBuild(G, N, land, { pay, give } = {}) → build         // pay(x, y, cost) → true if the stores near there had it all, and took it. give(x, y, goods): back into the nearest store
build.version                                                // goes up whenever pieces or openings change
build.faces → Map<key, { id, type, mat, open }>              // key = `${frame}:${dir}:${i},${j},${k}`, the topmost piece on each face (openings over walls)
build.face(frame, dir, i, j, k) → that entry or undefined
build.plan(tool, a, b, opts) → Plan                          // a, b: { x, y, z } places aimed at. opts: { mat, height, turn, lift }
Plan = { pieces: [Piece without id], machine: null | { kind, i, j, z, turn, w, d, h }, store: null | {...}, belt: null | { item, from, to, line, m }, cost: { item: n }, ok, why, text }
build.place(plan) → [ids]                                    // pays; keeps one undo step
build.remove(id) → goods given back                          // a piece; machines go through sim.takeDown
build.undo() → text                                          // the last thing placed or taken down
build.setOpen(id, open)
build.ray(from, dir, most) → null | { kind: 'piece' | 'land', id, x, y, z, dist, n: [nx, ny, nz] }     // the first thing a ray meets
build.solids(x, y, reach, list)                              // pushes boxes { x, y, z0, z1, hx, hy, heading } as src/walk/body.js wants them. An open door is a gap; walls are 0.2 m thick, roofs and floors 0.2 m
build.under(x, y, z) → { z, on: 'foundation' | 'floor' | 'land' }      // what a thing at z + 1 would stand on
build.free(i, j, z, w, d, h) → true if no machine, store or wall is in that box
createTool({ G, N, build, sim, land }) → tool
tool.list() → [{ id, name, group: 'piece' | 'machine', key: '1', how: 'line' | 'rectangle' | 'spot', mats: ['timber', 'brick'], cost: 'text', count }]    // what this era can build; machines you have in crates have a count
tool.on, tool.id, tool.mat, tool.height, tool.ghost: null | Plan, tool.first: null | { x, y, z }, tool.taking (take-down mode)
tool.pick(id | null) · tool.nextMat() · tool.turn() · tool.lift(+1 | -1) (wall height for walls, level for the rest) · tool.take() (take-down mode on or off) · tool.cancel()
tool.aim(eye, dir)                                           // every frame while tool.on: sets tool.ghost
tool.click() → { said }                                      // first click begins a line or rectangle, the second ends it; spots need one
```
Foundations snap to whole cells, so rectangles of them join; a rectangle of walls is all four sides at once (tool `wall`: a straight drag is a line, a diagonal one a rectangle); a roof's rectangle lies on the walls it's aimed at. Pieces are at most 4 m a side, longer lines are cut. The first foundation makes a frame at the highest land under it + 0.15 m, rounded up to 0.05; foundations within 24 m of a frame join it at a whole number of metres (`lift`). A foundation can't be cut by the land (say why).

## B: `rooms.js` and `heat.js`

```js
findRooms(build) → Room[]                                    // by flood fill between faces; outside is everything that reaches open air. An open door or vent still closes the room
Room = { id, frame, cells: Int32Array [i, j, k, ...], volume, box: [i0, j0, k0, i1, j1, k1], size: [w, d, h] | null (null: not a plain box),
  ground: m² of foundation under it, walls: [{ mat, area, to: 'out' | roomId }],       // roofs and floors count as walls
  openings: [{ id, type, area, height, z, open, to: 'out' | roomId }] }                 // z: metres of its middle above the frame. area, height of the opening
roomAt(rooms, build, x, y, z) → Room | null
findHole(build, x, y, z) → null | { x, y, z, w, h, text }    // for somebody who stands in a box that isn't closed: its smallest gap: middle, size, 'a gap of 1 × 2 m in the east wall'. null out in the open
createHeat(N, saved = null) → heat
heat.rebuild(rooms, To)                                      // after a change: rooms and walls that stay keep their temperatures, new ones start at To
heat.step(dt, To, watts)                                     // dt real seconds. watts: Map<roomId, W>. Stable at dt = 0.25 for every wall (solve the layers implicitly)
heat.T(roomId) · heat.air(roomId) (m³/s in and out) · heat.info(roomId) → { T, wall, vent, ground, source, air } in W · heat.save() → JSON
```
Rooms next to each other pass heat through the wall they share and through an open door between them. When a room has a low and a high opening open to the outside, use the draught alone, not the door's own exchange as well. Sheet steel is one lump.

## C: `sim.js` and what it's made of

```js
createSim({ G, N, build, rooms, heat, outdoors, land, deposits }) → sim     // rooms, heat: B's modules. outdoors(hour) → °C at the station. deposits: [{ resource, x, y, radius_m, kind }]
newGame(N, { station, seed }) → G                                            // saves.js. station: { x, y, z }. The field station's own store, the board and the crates stand at fixed places round it (G.stores[0].home)
sim.advance(dt) → steps done                                                 // real seconds x G.rate, in fixed steps of CLOCK.step_s. What's left over is kept
sim.rooms, sim.room(x, y, z) → Room | null, sim.tempAt(x, y, z), sim.outside  // °C
sim.ray(from, dir, most) → null | look for machines, stores, deposits, heaps, the board, the crates
sim.solids(x, y, reach, list)                                                // boxes of machines, stores, heaps, the board
sim.place(plan) (machine, store or belt) · sim.takeDown(id) · sim.use(look) → { said } (E) · sim.hold(look, dt) → 0..1 (E held: filling the pack, digging a heap) · sim.setRecipe(id, recipe | null) · sim.switch(id)
sim.describe(look) → { title, lines: ['70% · too cold, −10 °C'], keys: [['E', 'fill your pack']] }
sim.at(id) → machine | store
sim.pay, sim.give                                                            // for build
sim.on(name, f)   // 'say' { text }, 'message' { text }, 'slow' { id }, 'stop' { id }, 'hot' { room }, 'closed' { room, text: 'Closed: 12 × 12 × 6 m' }, 'opened', 'hole' { x, y, z, w, h, text }, 'made' { item }, 'order', 'night' { night }, 'era' { era }
save(G, sim) → JSON text · load(text) → G                                    // saves.js. Bad or old text gives null, never throws
```
**Order of one step:** the clock → outdoors → openings and rooms if `build.version` changed (`findRooms`, `heat.rebuild`) → each machine's air, speed and work → watts per room → `heat.step` → belts → orders and the night.
**Goods:** a machine takes a whole batch from the nearest store within 40 m when it begins and gives the products back when it ends. Fuel is taken by the second. Everything that leaves by the flue is added to `G.air_kg`. `mass(G)`, exported by `goods.js`, adds up every kg there is (stores, pack, heaps, machines' batches and unburnt fuel, pieces' and machines' `paid`, crates' own weight counted as nothing, belts, air, spent) minus what was dug: it never changes.
**Fast-forward** (`G.rate = 8`) falls back to 1 by itself when a machine slows below 100% or stops, a room passes 65 °C, a message comes, or a night ends.
**No tips about cold, heat, walls or vents**, in no text, ever. Say what is (`too hot, 84 °C`), never what to do about it. Help with the controls is fine.

## D: `looks.js`

`createLooks(ctx, game) → { object, update(state), dispose() }`. `ctx` is the walk's (`THREE`, `scene`, `camera`, `renderer`, `land`, `light`). Use `LIGHT_GLSL` and `light.U` of `src/walk/light.js` in every material, so that sun, haze, night and exposure are the walk's; make instanced or merged meshes: 300 pieces and 30 machines in at most 40 draw calls. It draws `G.pieces, G.machines, G.stores, G.heaps, G.belts`, the crates, the board (its strips are E's; D draws the post) and `game.tool.ghost` (fine: pale; not ok: red), and the thermal visor when `game.visor` is on. Rebuild only when `build.version` or `sim.version` changed.

## E: `screen.js`

`createScreen(host, game) → { update(dt), open(name | null), panel, key(code) → true if it used it, dispose() }`. Plain DOM inside `host`, styles in `play.css` (every class starts with `aap-`). It reads `game` and calls `tool` and `sim`; it holds no rules. It shows: day, hour, outdoor temperature; the order and how far it is; the room you are in (`Closed: 12 × 12 × 6 m · +21 °C`) or where the hole is; what you look at (`sim.describe`); what you carry; the build bar; messages; the board; the recipe panel of a machine; the keys (H); the visor's scale; a mark when it's fast-forwarding.

## Keys

The walk's: W A S D, Shift, Space, M (map), N (sound), Escape. In Play, T, G and L do nothing. New: **E** use · **B** build bar on or off, then **1 to 9** a piece · **R** turn · **C** other wall material · **+ −** higher, lower · **X** take down · **Z** undo · **V** visor · **F** fast-forward · **O** orders and the board · **H** keys · **Enter** the same as a click. A click places. Nothing needs a right button or a wheel. The number keys choose while the bar is open; the bar shows its numbers.
