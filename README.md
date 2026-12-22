# Above Ambient (mockup)

A world planner for Above Ambient, a planned PC factory game about heat. It draws the game's 8 × 8 km world from a hand-made layout, checks whether the world is playable, and exports it for the PC game. v0.1.0 is the planner only: there's no game to play yet.

## Run it

From the GameDump folder:

```
python3 -m http.server 8001
```

Then open <http://localhost:8001/games/above-ambient/index.html>, or pick it on the Game Dump shelf. There's nothing to build and nothing to install, and it needs no network.

## Controls

| Do this | To |
|---|---|
| Drag, or two fingers | Move the map |
| Pinch, wheel, or + and − | Zoom; 0 or Fit shows the whole world |
| Click | Details of whatever is there |
| V, E, B, M, S, 3 | Look, Edit, Brush, Distance, Section, 3D |
| Cmd+Z, Shift+Cmd+Z | Undo, redo |
| Delete, Escape, Enter | Remove the selection, cancel, finish a line |
| [ and ] | Smaller or larger brush |

**Layers** on the left turn regions, geology, deposits, contours, temperature, slope, wind and the rest on and off. **Era** shows only what that era can use. **Hour** moves the temperature through the day.

**Edit** drags sites, deposits, landmarks and the points of every line and area. The land is redrawn roughly at once and in full a moment later. **Brush** raises, lowers, smooths or flattens, and is kept as its own layer in the layout. **Section** shows the heights along a line or a route, with a railway's track, cut and fill, and grade.

**3D:** drag to turn, wheel or pinch to zoom, shift-drag to move, WASD or arrows to fly. The buttons go to each region's view.

**Checks** on the right say whether the world is playable. Click a line to see the place on the map. The limits are listed under them.

**Saves:** give a layout a name to keep it. Your unsaved work survives a reload. World files downloads `world.json`, `height.png` and `map.png`.

## The world

`world/WORLD.md` describes the chosen world, The great lake, and how to import it into Unreal. `world/layouts/` holds the three layouts; One river and The divide are rough drafts that fail several checks. `world/export/` holds the finished files.

## Commands

Run these in `games/above-ambient/` with Node 24.

| Command | What it does |
|---|---|
| `node tools/check.mjs b --verbose` | The planner's checks on a layout |
| `node tools/export.mjs` | Writes `world/export/`; add `--map` for `map.png` (needs the server on port 8016 and Chrome) |
| `node tests/verify-export.mjs` | Checks the exported files with separate code |
| `node --test tests/*.test.mjs` | Unit tests |
| `node tests/browser-planner.mjs` | Uses every layer and tool in headless Chrome (port 8016) |
| `node tests/browser-determinism.mjs` | The same land in Node and in Chrome |
| `python3 tests/readback.py world/export <samples.json>` | Reads `height.png` with a second decoder; `export.mjs --samples <file>` writes the samples |
| `node tools/findrail.mjs` | Helps find a line for a railway |
| `node tools/shots3d.mjs b <folder> valley,coast` | 3D pictures |
| `node tools/fmt.mjs world/layouts/b.json` | Puts a layout file back in its one-item-a-line shape |

## Code map

| File | What |
|---|---|
| `src/constants.js` | Every fixed number: map size, limits, speeds, resources |
| `src/gen/generate.js` | Layout to land: smooth sheet, erosion, cliffs, ice, water, flat sites |
| `src/gen/erode.js`, `noise.js`, `raster.js`, `sculpt.js` | Running water, seeded noise, drawing into a grid, the brush's layer |
| `src/checks.js` | The checks, walking paths, railway grades, lines of sight |
| `src/climate.js`, `src/colour.js` | Temperature and wind; what the ground looks like |
| `src/export.js` | `world.json` and the 16-bit PNG |
| `src/view3d.js`, `src/build3d.js` | The 3D view, and its heavy work in a worker |
| `src/sight.js` | What can be seen from a point |
| `src/main.js`, `src/worker.js`, `src/ui/` | The planner's page, its worker, map, panels, editor and saves |
| `tests/verify-export.mjs` | The second, separate checker |

`vendor/` has three.js (MIT, licence beside it). Everything else was made for this project.

## Known limits

- The 3D view is for judging shapes. Its trees are cones, and the sea beyond the map is only a backdrop.
- Not tested: a real trackpad, Safari, Firefox, the Game Dump app, or an import into Unreal.
- The generator gives the same bytes in Node 24 and Chrome on this Mac. Other machines weren't tried.
