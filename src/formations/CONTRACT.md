# The contract for the formations (v0.3.0)

Fifty-one natural structures, one of a kind each, that pin down exactly where you are. The first draft: `briefs/formations-draft.json` (names, places, sizes, what you see). In the layout (`world/layouts/f.json`) they are the list `formations`: `{ id, name, region, x, y, yaw_deg, height_m, width_m, made: 'mesh' | 'land' | 'land and mesh', what }`. `yaw_deg`: the compass bearing the front looks to.

| File | Owner |
|---|---|
| `src/formations/kit.js`, `tools/shape.mjs`, this file, `src/main.js`, `src/walk/walk.js`, `index.html`, `world/layouts/f.json` | lead |
| `src/formations/shapes-hollow.js`, `-ice.js`, `-east.js`, `-west.js`, `-middle.js`, `-south.js` | S1 to S6, one each |
| `src/formations/land.js`, one call in `src/gen/generate.js` | L |
| `src/formations/list.js`, `glb.js`, `symbols.js` and its data, `tools/formations.mjs` (the bake), the sixteenth check (`src/checks-world.js`, `src/checks.js`), `src/export.js`, `tools/export.mjs`, `tests/verify-export.mjs`, the planner's layer (`src/ui/*`), the chapter in `world/WORLD.md` | P |
| `src/formations/view.js`, `solids.js`, and what the walk needs for them in `src/walk/shadow.js`, `scatter.js`, `clutter.js`, `mapview.js`, `hud.js`, `guess.js`, `keep.js` | V |

## A shape

```js
import { ... } from './kit.js';
export const SHAPES = {
  anvil: {
    look: 'granite',              // what the shader draws on it up close: granite, bedded, dark, ice, quartz, wood, plain, leaf
    colour: ROCK.granite,         // where paint says nothing
    size: [34, 30, 26],           // wide, tall, deep, in m
    cell: 0.6,                    // the mesh's grid in m: about size / 60, never so fine that it takes more than 1.5 s
    tris: 6000,                   // at most 9000
    place: { yaw_deg: 200 },      // what differs from the draft: x, y (a few dozen metres at most), yaw_deg, height_m, width_m, what, name
    climb: false,                 // nobody can stand on it (all that stand on the start's walls). Left out: you can, where it's flat enough
    make(q, { ground, H, W, D }) {  // q: dice (q.span(a, b), q.rnd(), q.side()): the only chance there is. ground(x, z): the land against the foot
      return { f, box: [x0, y0, z0, x1, y1, z1], paint: (x, y, z, nx, ny, nz) => [r, g, b, LOOK.granite, bands] };
    },
  },
};
```
`f(x, y, z)` gives metres to the surface, negative inside; it doesn't have to be exact, only never much too large. `buildShape` (kit.js) carries the outline at 1 m down into the ground, drops what lies deep in it, takes triangles out and works out the light in the corners. Same id, same triangles, always. No other chance than `q`, no dates.

**The far version is the near one:** one mesh for every distance, so nothing can pop.

## The bake

`node tools/formations.mjs` builds every mesh on the real land and writes `world/export/formations/<id>.glb`: metres, y up, the origin at the foot, not turned. The walk loads the same files the PC game gets. Attributes: `POSITION`, `NORMAL`, `COLOR_0` (r, g, b linear; a = bands), `_MORE` (look, how much sky it sees, metres above the foot), indices. `glb.js` writes and reads them, in Node and Chrome.
