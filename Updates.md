# Above Ambient (mockup): updates

## v0.3.0 · 2026-12-24 · Formations to steer by, and the first evening of the game

- **51 natural formations, one of a kind each.** An anvil of rock by the tarn, two slabs crossed like the poles of a tent, a boulder wedged between horns above the gate, a wave of black lava, columns that walk out into the sea. From four fifths of the land one is near enough, with a second in view, to say exactly where you are; in v0.2.0 it was a tenth. You can walk under, through and onto them, and each has its own symbol on both maps, drawn from its outline.
- **Play.** The first era of the game on the same map, simplified: arrive at 16:30, make iron, get the workshop through a freezing night. Building on a 1 m grid with two clicks, rooms that are found by themselves, walls that store heat, machines that slow down when they are too cold or too hot, belt lines, orders from the survey, and a board that judges every night.
- **Thermal visor (V)** and fast-forward (F). The game saves itself, keeps three named places, and has two saves to start from: the first evening, and the morning with the second furnace.
- **"Where am I?"** keeps the results of v0.2.0 apart from the new ones.
- **A sixteenth check, Pinpoint:** from how much of the land can you say exactly where you are?
- **For the PC game:** `formations` in `world.json`, a mesh for each in `world/export/formations/`, and `src/play/NUMBERS.md` with what the first numbers of Era 1 should become.
- Eras 2 and 3 are not in yet.

## v0.2.0 · 2026-12-23 · Three summits, and walking in it

- **A new world: Three summits.** An ice mountain, a dead volcano and a tableland split by a gorge, with low country between them and sea on three sides. No place is the middle any more. Ten regions, 91 deposits, two or three good answers for each move from Era 4 on.
- **In-between country.** 21 kinds of country instead of a few sharp ones. Only eight have a full set of art; the others lie between two of those, with a plant of their own. The same kind always means about the same temperature.
- **Walk.** The same map in first person, from the planner's Walk button, with W, or from any clicked place. Ground, trees, grass, stones, water, sky, night and real shadows, all made in code. Trains, ropeways and the aircraft run on the drawn lines at their real speeds. A map on M, trips beside what the planner said, and "Where am I?", which sets you down somewhere and lets you point.
- **Things to steer by.** 201 waymarks of 21 kinds, 17 trodden trails to every site and a few sights, and a landmark for every region.
- **No dead ends.** The gate is the only way out of the start, also for someone who slides or jumps, and wherever you end up a way out opens.
- **Sound,** quiet, all made in code, and three kinds of weather to look at: a blizzard that leaves snow lying, heat haze and a very cold clear night.
- **Six more checks,** fifteen in all: several places for every resource, little empty land, no hub, a choice of sites, a big enough cold sink, no sudden borders.
- **For the PC game:** `biomes.png`, `climate.png`, one mask for each kind of country, waymarks and trails in `world.json`, and the steps for Unreal in `world/WORLD.md`.
- `map.png` went from 12.4 MB to under 3 MB.

## v0.1.0 · 2026-12-22 · The world planner and the first world map

- A browser planner for the game's world: a map with layers for height, slope, geology, regions, temperature by the hour and wind, and a 3D view.
- A generator that builds the 8 × 8 km land from a drawn layout, the same every time.
- Three layouts to compare. The great lake is the chosen one; One river and The divide stay as rough drafts.
- Live checks for walking distance, the order of the eras, flat ground, railway grades and curves, cold water, the runway, the Early Access square, deposits and rivers.
- Editing with undo, named saves, import and export.
- The chosen world finished: six regions with names, landmarks, sites, deposits, railways and ropeways, described in `world/WORLD.md`.
- Exports for the PC game: `world/export/world.json`, a 16-bit `height.png` and a labelled `map.png`.
