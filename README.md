# Above Ambient (mockup)

The world of Above Ambient, a planned PC factory game about heat, before there's a game: a planner that draws its 8 × 8 km map from a hand-made layout and checks whether it would play, and a walk through it in first person. There are no machines and no goals yet.

## Run it

From the GameDump folder:

```
python3 -m http.server 8001
```

Then open <http://localhost:8001/games/above-ambient/index.html>, or pick it on the Game Dump shelf. There's nothing to build and nothing to install, and it needs no network.

## Walk

**Walk** in the planner sets you down at the field station, or where you were last time. **Walk from here**, in the panel of a clicked place, starts there. `index.html?walk=1` opens it at once; `&x=-2200&y=-500&yaw=100&hour=17` picks the place.

| Key | |
|---|---|
| Click, then move the mouse or a finger | Look around. Dragging works too |
| W A S D or the arrows | Walk, 4.5 m/s |
| Shift, or W twice | Sprint, 8 m/s |
| Space | Jump |
| E, Q | Ride a train, a ropeway or the aircraft; choose where to |
| M | The map: where you are, and a place to walk to |
| T | The hour, how fast the day goes, the weather |
| G | "Where am I?" sets you down somewhere; point at the map |
| L | Your trips, beside what the planner said |
| N | Sound on or off |
| H | These keys |
| Escape | Back to the planner |

The rules are the planner's: ground steeper than 35° can't be climbed, deep open water stops you, a frozen lake carries you. Trees, boulders and other things in the way stop you. In a hollow with walls all round, push at one for three seconds and you are taken up the easiest way out. Trodden trails lead from the station to every site and a few sights. A day takes 40 minutes; the sun rises at 07:30 and sets at 17:30. Your place, the hour, trips and guesses survive a reload.

Buildings are plain blocks at true size: a hut at the field station, a hall and a 40 m chimney at each large site, and a red cabin at each of the two ice stations. Where a trail arrives stands a gate with the site's name, and a gravel drive leads on. The runway has a tower, markers and a wind sock, and a railway ends at a platform with buffers.

## Plan

| Do this | To |
|---|---|
| Drag, or two fingers | Move the map |
| Pinch, wheel, or + and − | Zoom; 0 or Fit shows the whole world |
| Click | Details of whatever is there |
| V, E, B, M, S, 3, W | Look, Edit, Brush, Distance, Section, 3D, Walk |
| Cmd+Z, Shift+Cmd+Z | Undo, redo |
| Delete, Escape, Enter | Remove the selection, cancel, finish a line |
| [ and ] | Smaller or larger brush |

**Layers** on the left turn regions, kinds of country (Biomes), geology, deposits, waymarks, trails, contours, temperature, slope, wind and the rest on and off. **Era** shows only what that era can use. **Hour** moves the temperature through the day.

**Edit** drags sites, deposits, landmarks, waymarks and the points of every line and area. The land is redrawn roughly at once and in full a moment later. **Brush** raises, lowers, smooths or flattens, and is kept as its own layer in the layout. **Section** shows the heights along a line or a route, with a railway's track, cut and fill, and grade.

**3D:** drag to turn, wheel or pinch to zoom, shift-drag to move, WASD or arrows to fly. The buttons go to each region's view.

**Checks** on the right say whether the world would play: fifteen of them. Click a line to see the place on the map. The limits are listed under them.

**Saves:** give a layout a name to keep it. Your unsaved work survives a reload. World files downloads `world.json`, `height.png`, `climate.png`, `biomes.png` and `map.png`.

## The world

`world/WORLD.md` describes the chosen world, Three summits, and how to import it into Unreal. `world/layouts/` also holds two more maps without a centre (D and E) and v0.1.0's great lake (B); the first rough drafts are in `drafts/`. `world/export/` holds the finished files, with one mask for each kind of country in `layers/`.

## Commands

Run these in `games/above-ambient/` with Node 24. The ones that open Chrome need Game Dump's server on port 8016.

| Command | What it does |
|---|---|
| `node tools/check.mjs f --verbose` | The planner's checks on a layout |
| `node tools/export.mjs` | Writes `world/export/`; add `--map` for `map.png` (Chrome) |
| `node tests/verify-export.mjs` | Checks the exported files with separate code |
| `node --test tests/*.test.mjs` | Unit tests |
| `node tests/walker.mjs --trunks` | A scripted player walks from the station to every site |
| `node tools/pace.mjs` | What each way from the station is like: times, how often something new comes, when you see where you're going |
| `node tests/browser-planner.mjs` | Every layer and tool of the planner (Chrome) |
| `node tests/browser-walk.mjs` | Every key and ride of the walk, and a reload (Chrome) |
| `node tests/browser-walk-ground.mjs`, `browser-walk-hud.mjs` | The ground's own arithmetic on the graphics chip against Node's; the map, the panels and trips (Chrome) |
| `node tests/browser-determinism.mjs` | The same land in Node and in Chrome |
| `python3 tests/readback.py world/export <samples.json>` | Reads the pictures with a second decoder; `export.mjs --samples <file>` writes the samples |
| `node tools/lookbook.mjs regions views.json` | The same views of every region each time, for `walkshots.mjs`. Or `borders`, `air` (both from above) or `ways` (what you see on the way to every site) |
| `node tools/walkshots.mjs views.json <folder>` | Eye-level pictures (Chrome) |
| `node tools/whereami.mjs` | Thirty fixed places for "Where am I?", and the score |
| `node tools/frames.mjs` | Frame times on the real graphics chip (Chrome) |
| `node tools/pops.mjs <folder>` | Sprints through twelve places and finds whatever jumps into the picture or changes at once (Chrome) |
| `node tools/flyover.mjs film.mp4` | A flight over the regions as a film (Chrome, ffmpeg) |
| `node tools/thumb.mjs` | Draws `thumb.svg` from the land |
| `node tools/findrail.mjs`, `tools/fmt.mjs`, `tools/shots3d.mjs` | A line for a railway; a layout file in its usual shape; pictures of the 3D view |

## Code map

| File | What |
|---|---|
| `src/constants.js` | Every fixed number: map size, limits, speeds, resources |
| `src/gen/` | Layout to land: smooth sheet, erosion, cliffs, volcano, ice, water, flat sites, seeded noise, the brush's layer. `edge` on a ridge, or a line in the layout's `edges`, gives it a narrow rocky crest that nobody can climb |
| `src/checks.js`, `src/checks-world.js` | The fifteen checks, walking paths, railway grades, lines of sight |
| `src/climate.js`, `src/colour.js`, `src/biomes.js` | Temperature and wind; the kinds of country and their colours; their map and masks |
| `src/marks.js` | The waymarks: kinds, sizes, map symbols |
| `src/export.js` | `world.json` and the pictures |
| `src/view3d.js`, `src/build3d.js` | The planner's 3D view, and its heavy work in a worker |
| `src/main.js`, `src/worker.js`, `src/ui/` | The planner's page, its worker, map, panels, editor and saves |
| `src/walk/walk.js` | The walk: one scene, one state, one loop. It loads the parts below, only when somebody walks |
| `src/walk/land.js`, `cover.js` | The one source of heights and of what lies on the ground |
| `src/walk/ground.js`, `ground-look.js`, `water.js`, `sky.js`, `sun.js`, `weather.js` | What you see: ground, water, sky, sun and moon, weather |
| `src/walk/light.js`, `shade.js`, `shadow.js`, `eye.js` | The light every shader shares, the hills' shade, the shadows of what stands near you, and the eye that opens in the dark |
| `src/walk/rocks.js` | Which rock lies where, and the colour of loose stone |
| `src/walk/scatter.js`, `trees.js`, `plants.js` | What grows where, the shapes, the drawing |
| `src/walk/clutter.js` | The middle distance: fallen pines, mounds, ice blocks and the like, each region's own |
| `src/walk/marks*.js` | The waymarks' shapes |
| `src/walk/body.js`, `input.js`, `trunks.js` | The player's rules, keys and look |
| `src/walk/rides.js`, `rides-view.js`, `blocks.js` | Trains, ropeways and the aircraft; where halls, gates, drives and platforms stand (`rides.js`), and how they are built (`blocks.js`) |
| `src/walk/hud.js`, `mapview.js`, `trips.js`, `guess.js`, `keep.js` | What is on the screen, the map, trips, "Where am I?", and what is remembered |
| `src/walk/sound.js`, `sound-mix.js` | Every sound, made in code |
| `src/walk/sharp.js` | As many pixels as 60 frames a second allow |
| `tests/verify-export.mjs` | The second, separate checker |

`vendor/` has three.js (MIT, licence beside it). Everything else was made for this project.

## Known limits

- In wide open country (Long Strand, the riverside woods) the walk draws fewer pixels to hold 60 frames a second, so the picture is a little softer there.
- Not tested: a real trackpad or mouse with the pointer taken by the page (headless Chrome refuses that), Safari, Firefox, the Game Dump app, or an import into Unreal.
- The generator gives the same bytes in Node 24 and Chrome on this Mac. Other machines weren't tried.
- The planner's 3D view is for judging shapes: its trees are cones.
