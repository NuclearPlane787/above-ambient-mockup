# STATUS: the log, newest first

## v0.3.0: done, waiting for Shane's push (`sh tools/push.sh v0.3.0`)

**51 formations tell you exactly where you are, and the first evening of the game can be played.** Open the planner and press **Play** (or P) for the game, **Walk** (or W) for the world as before. This was the brief's short run: parts 1, 2 and 3. Eras 2 and 3 are the next version.

### Your three questions

**1. Can you tell exactly where you are, without the map? By the numbers yes, from four fifths of the land.** From 81.5 % of everything you can walk to, something one of a kind is in view within 600 m and a second one with it; in Frost Hollow from 91.9 %. In v0.2.0 it was 10.8 and 14.8 % by the same count. The thinnest regions are Cinder Country (66 %) and the Long Strand (69 %). What the numbers can't say is whether you will *remember* them: the test for that (name it from another side, at another hour) wasn't in the short run. **G** in the walk measures it on you, and keeps your results from v0.2.0 apart.

**2. Does the first night teach shelter? It should: it costs something, and the board says when and why.** Machines left outside slow down from 19:00 and stand still at −20 °C before dawn. By 07:30 the scripted player has 1 frame where a sheltered workshop has 4, by the next afternoon 4 instead of 8, and the night isn't passed. Then the survey's sledge has brought timber, a hut of 8 × 8 m stands two minutes after the verdict, and the second night passes, 65 minutes after the arrival. No text in the game tells you to build walls. But a script doesn't misunderstand anything: you are the first real player.

**3. Does the second furnace teach venting? Yes, in the workshop a player can afford.** One bloomery holds a shut hut of 8 × 8 m at 42 to 64 °C, right for every machine. A second one takes it to 76 to 92 °C, where presses slow down until they stop. An open door brings it down to 23 to 39 °C; door and roof vent together to 0 to 16, which the machines still bear. In the save "Second furnace" the air reaches 70 °C after 4 minutes and the presses are down to 40 % after 12, so you see it while it happens. For that the bloomery had to give its room 18 kW, not the brief's 60: with 60, a small hut is past 70 °C before the first night has taught anything (`src/play/NUMBERS.md`).

### Three things most worth your eyes

1. **Play, the first evening, without fast-forward until it gets dark.** Then P, "Second furnace", for the other question.
2. **The Gate from inside with the Latch above it, then round Station Tarn to the Anvil and up to the Tent.** That is what Frost Hollow has now where it had nothing to steer by. All 51 with their names: `v030-formations.jpg` in `Claude outputs/above-ambient/`.
3. **"Where am I?" (G),** ten rounds, against your own score from v0.2.0.

### Evidence, on the final files (02:29 to 03:06 KST, 2026-12-24)

The last change to the code was at 02:32 (the formations' names on the maps). Whatever depends on it, the exports included, ran again after that.

| What the brief asks | Result |
|---|---|
| Layout F in the planner's checks | **16 of 16**, `node tools/check.mjs f`. Pinpoint: 81.5 % everywhere (80 needed), 91.9 % in Frost Hollow (85 needed) |
| The same in `verify-export.mjs`, its own code, on the exported files | **21 of 21**. Pinpoint there: 81.4 and 91.5 % |
| Exports are F's, with the formations | 51 in `world.json`, 47 meshes of 11.34 MB together (12 allowed; the biggest 337 KB of 400), `map.png` with all 51 names. A second decoder in Python reads the pictures: passes |
| The same bytes twice | a second export: 25 of 25 files; a second bake: 47 of 47 meshes. Node and Chrome make the same land, byte for byte |
| The brief's two heat tables, within 2 °C | in the game's code, and in the verifier's own model, which has no code from the game: at most 0.23 °C between them |
| The game is the same every time, in Node and in Chrome | a first night, the second furnace and an open door, 67 minutes in all: the whole saved state is the same, every digit |
| Building is quick | a closed box of 12 × 12 × 6 m with a door: seven clicks, also with a hand that wavers; at the scripted player's speed under half a minute |
| Mass is never made or lost | 0 kg off in two days of building, digging, carrying and taking down, and over the scripted player's three nights |
| The scripted player finishes Era 1 | first iron after 4.1 minutes. **Who learns from the first night** fails it (1 frame), has a closed hut 2 minutes after the verdict and passes the second, 65 minutes after arriving; ten frames after 58 minutes, twenty after 96. **Who shuts the machines in at once** passes the first night. **Who never does** fails every one |
| A first evening in headless Chrome with real keys | **12 of 12:** every key, every piece and machine placed once, digging, a belt line, iron, a reload. No console errors |
| The walk still works | in Chrome **17 of 17**, map, panels and trips **23 of 23**, the ground drawn is the ground walked on (3,000 places, at most 2.4 cm off); the scripted walker reaches all 11 sites, at most 1.34 % off the planner's time (5 allowed) |
| The planner | in Chrome **22 of 22 steps** |
| Nobody gets out of the start except by the gate | searched by walking, sliding and 18,000 jumps at the walls; and for each formation on them, that there's no way up it |
| Nothing stands in a way | no formation on a site, a railway or in the runway's approaches; none near a ropeway; no rock nearer than 2 m to a trail |
| A save of v0.2.0's walk | made by the real v0.2.0, opens in this one: place, hour and guesses are back |
| Frame times, real graphics chip, 1440 × 900 at full sharpness | **59.9 to 60 a second everywhere measured,** standing, walking, sprinting and on the train. Beside a workshop of 332 pieces and 30 machines: worst frame 28 ms, 2 of 1,917 over 20. The densest view of formations, nine at once: worst 18 ms. Beside The Giant Steps, in their new shape: worst 21 ms. Measured at 02:16 to 02:21, before The Giant Steps' new shape: the pine wood of v0.2.0, worst 19.5; Honeycomb, the Long Strand and the riverside woods, worst 24 to 27, there with 1.25 to 1.75 pixels a point, as in v0.2.0 |
| Unit tests | **865: 864 pass, 0 fail, 1 skipped** |
| Pictures | `Claude outputs/above-ambient/v030-*`: all 51 formations with names, the new map, a first evening as a strip, the visor twice, the board after a night |

### Know exactly where you are, by region

How much of the land you can walk to has something one of a kind in view within 600 m, and a second one anywhere. Both columns with today's stricter count, which leaves the seven named waymarks out; with them the brief had 17.9 and 15 % for v0.2.0.

| | v0.2.0 | v0.3.0 |
|---|---|---|
| Everywhere (33.2 km²) | 10.8 % | **81.5 %** |
| Frost Hollow | 14.8 | **91.9** |
| The Sound | 18.1 | 86.6 |
| Between regions | 10.6 | 86.1 |
| Windpan | 31.1 | 85.9 |
| The Knuckles | 23.9 | 82.5 |
| Saltgrass | 12.3 | 80.1 |
| The White Mountain | 6.2 | 77.9 |
| Bleakmoor | 0 | 76.4 |
| The Larches | 3.6 | 76.4 |
| Long Strand | 4.7 | 69.2 |
| Cinder Country | 0 | 66.1 |

### The look-alike test

Three fresh readers each time, who saw only the outlines of all 61 one-of-a-kind things (the 51 and the ten landmarks), black on white, from three sides, with numbers instead of names. They listed every pair they would mix up from 200 m to 2 km at dusk.

| | First (01:53) | Second, after five builders (02:22) | Third, after The Giant Steps (02:38) |
|---|---|---|---|
| Pairs named by two or more | 10 | 8 | 7 |
| of these, two or more are sure they would mix them up | 3 | 2 | 1 |
| Outlines that say nothing, to two or more | 8 | 7 | 8 |

### Known faults, not fixed

**In the game**

- **There are stretches of 10 to 14 minutes with nothing to decide,** once the orders run and the store is full, and one of 26 on the third day, after the test is passed. The brief wants at most 3. Fast-forward shortens them to 2 and 3. Era 1 needs one more thing to do there, and I'd rather have you choose it.
- **A room that is opened forgets the warmth in its walls** the moment it stops being a room. In a big brick workshop that is half an hour of one bloomery.
- Taking a foundation away leaves the walls on it standing. Undoing the removal of a store brings neither its goods nor its belts back. A batch taken out of a machine halfway gives all its goods back, though its heat is already in the room.
- When a box isn't closed, the screen shows where the hole is. In a wreck with several very large gaps it sometimes names none.
- Placing something costs one long frame (14 ms with 300 pieces). At most 12 lamps and fires light their surroundings. The board keeps the strips of the last three nights, and only the results of older ones.

**The formations**

- **Seven pairs are still named in the look-alike test, one of them for sure: Candle Rock and The Gateposts.** Those two are v0.2.0's, sea stacks 2 km apart. Two more pairs are v0.2.0's as well: The Whale and The Knuckles, The Sail and The White Tooth. I left the landmarks alone, because you said the rest is fine; if you want one changed, a hole or a leaning top for Candle Rock would do most. The other four pairs are formations that "might" be mixed up: The Great Dune and The Sleeper, The Cleft and The Quarters, The Causeway and The White Steps, The Tent and The Whistle. The readers saw outlines only. In the world each of these pairs is 4.6 to 6.2 km apart, in another kind of country.
- **Five outlines say nothing to any of the three readers:** The Whale, The Knuckles and Rust Hill (v0.2.0's), The Sleeper and The Island. The last two you know by where they are: a ridge alone in the grass, a pyramid of rock alone in the ice.
- **The Bolt disappears against its own cliff** when you stand right under it. The check only asks whether land stands *in front* of a formation, not whether it has the colour of the land behind.
- From its two ends Amber Fall is a plain pillar, and the trail to the power site on the east coast comes from one of them.
- The basins of The White Steps are dry, in The Blue Door you wade through the river, and you can't climb out to the west behind Amber Fall. The Tent has no trail near it.
- Beyond about 300 m a formation throws no shadow on the ground.
- In two notches between rock and steep ground (beside The Trunk and in The Island's trench) a walker can get stuck until the walk's own way out opens after three seconds.
- `tests/walker.mjs` follows the trails without knowing the formations. That none stands in a way is measured separately: no railway or ropeway comes near one, and no rock is nearer than 2 m to a trail.
- When the planner shows the whole world, a formation's name is there but some names of deposits and sites are not: zoom in for those.

### Not reached, and not tried

- **Parts 4 and 5 (Eras 2 and 3):** not begun, as the brief says for a short run.
- **The name-it test, the fresh players, the second review, the two small faults** (the White Mountain's fish scales, cheaper ground): not tried, for the same reason. So nobody but a script has played the first evening.
- **"Until no pair is left"** in the look-alike test: not reached. The short-run plan asks for one reading; there were three, and the last one still names seven pairs, one of them for sure (above). The three that are v0.2.0's landmarks wait for your word, the other four for a next version.
- The pointer being taken by the page (headless Chrome refuses it; dragging is tested), a real trackpad, Safari, Firefox, the Game Dump app, another computer, an import into Unreal.

## v0.3.0 run (started 2026-12-24 00:53 KST, stop 03:30 KST)

A **short run** by the brief's table (2 h 37 min): parts 1, 2 and 3; nothing of parts 4 and 5. One lead session, Claude Code on the Mac.

### Checkpoints

- 00:53 started. On battery, 68 %, discharging. Safety copy of the folder without `.git` in `/tmp/above-ambient/start-v030/` (00:53).
- 01:01 contract of the game part (`src/play/CONTRACT.md`, `numbers.js`) written, its workflow started: six builders, then a verifier that plays. Server on port 8016.
- 01:04 the formations' tools (`src/formations/kit.js`, `tools/shape.mjs`: pictures of a shape without a browser), their contract and the list in `world/layouts/f.json`; their workflow starts now: six for the shapes, one for the ones in the land, one for the planner's side, one for the walk's.
- 01:14 Plugged in since about 01:08, 68 %. Play is wired into the planner and the walk (`src/play/play.js`, the Play button, `?play=1`); the walk without it still opens with all its parts. Building, rooms, heat, goods and orders run together in Node: a whole first night takes about 15 ms. The outlines of 28 formations are drawn (`tools/outlines.mjs`).
- 01:29 All six builders of the game part have handed in. **Play opens in Chrome and the first evening can be played:** `tests/browser-play.mjs` 12 of 12 (every key, every piece and machine placed once, a closed box of 8 × 8 × 4 m, digging, a belt line, first iron, reload, no console errors). Plugged in, 85 %. Sweep clean. Working state copied to `/tmp/above-ambient/good/`.
- 01:43 All shapes are in, and the ones made in the land. Their places, sizes and texts adopted into `world/layouts/f.json`, everything baked again on the final land: 46 meshes, 11.03 MB of 12, and 51 symbols. **All sixteen checks pass:** Pinpoint 82.9 % everywhere (80 needed), 91.9 % in Frost Hollow (85 needed); in v0.2.0 it was 17.9 and 15.
- 01:46 The planner's side and the walk's side of the formations are in too (847 unit tests, none failing). The look-alike test is running: three fresh readers, 61 outlines on six sheets. The scripted player is still being written.
- 01:53 The look-alike test is read. Each of the three readers named 9 or 10 pairs; ten pairs were named by two or more. Two of the ten were my own drawing's fault (it showed one of The Gateposts' two stacks, and three of The Knuckles' four humps): the drawing is corrected. For the other eight, and for four outlines called plain, five builders change the shapes.
- 01:59 **The scripted player plays Era 1 to its end, and the numbers are tuned by what it found:** a way to pass the night without a single wall (closed: the night now also wants 3 frames), an order nobody could meet in time, a bloomery a touch too hot for the smallest hut (18 kW instead of 20), a morning spent carrying timber (the survey's sledge now brings 600 kg). First iron after 4.1 minutes; who learns from the first night passes the second one, after 65 minutes. 306 play tests pass.
- 02:03 `tests/browser-play.mjs` with the final numbers: 12 of 12, no console errors.
- 02:06 A save made by the real v0.2.0 (from the safety copy) opens in this one: place, hour and guesses come back, the old results in a column of their own. It found a fault: a *changed* map kept from v0.2.0 would have opened without one formation and without a word. The planner's note about an older map now appears (`MAP_VERSION`).
- 02:10 The five builders have handed in. Changed: The Organ (a fan), The Honeycomb (a hollow crust on legs), The Window, The Blue Door, The Crown, Amber Fall, The Bear, The Sleeper, The Great Dune, and The Giant Steps, now a mesh. Baked again: 47 meshes, 11.34 MB of 12. All sixteen checks pass, Pinpoint 81.5 % and 91.9 %, counted the stricter way. 125 formation tests pass. Three fresh readers have the new outlines.
- 02:22 Second reading of the outlines, three new readers: eight pairs named by two or more (ten before), of which three are two landmarks of v0.2.0. "Would mix them up" to two or more: The Giant Steps and The White Steps (all three), Candle Rock and The Gateposts (both from v0.2.0). Seven of the first ten pairs are gone.
- 02:27 **The Giant Steps have a new shape:** a block of granite split in two, with ledges that climb away from the gap on both sides, and you can walk up through it. Formation tests 129 of 129, all sixteen checks pass, baked again (11.34 MB), all 51 photographed again. Three more readers have the outlines. New check: no railway or ropeway comes near a formation, and no trail runs into one's rock.
- 02:29 **Code frozen.** The last change: beside an open window only the newest message is shown, because the third one slid under the board. The last chain of tests and the exports is running.
- 02:38 Third reading of the outlines, three new readers again: seven pairs named by two or more. **Only one is left that two of them are sure they would mix up: Candle Rock and The Gateposts, both from v0.2.0.** The Giant Steps are out of it. The chain is through, all green but one step: the planner's browser test tried to add a formation, which can't be done there on purpose (its shape is made in code). The test now checks that instead. Two small things changed since the freeze, and what depends on them is tested again: every formation now gets its name on the maps (small waymark signs had pushed out 3 on `map.png` and 20 in the planner's full view), and the walk through the gap in The Giant Steps has a test of its own.
- 02:55 Exported once more with all 51 names on `map.png`: that file is the only one that changed, `verify-export.mjs` 21 of 21, the second reader passes. Unit tests 865: 864 pass, none fail, 1 skipped. The planner's browser test, whole: 22 of 22. Besides the formations it had one more line of v0.2.0's in it (what it expects the note about an older map to say). Two of my own jobs had waited for each other for six minutes, one with the browser, one with the processor slot: since then one queue for both. Plugged in, 100 %.
- 03:04 The last browser tests and measurements, on the files as they are: Play 12 of 12, the walk 17 of 17, no console errors; a save of the real v0.2.0 opens; frame times beside the workshop, at the nine formations and at The Giant Steps; the same land in Node and in Chrome. Nothing had to be changed. The shelf's entry in `data/games.js` no longer says "Not a game yet". Server stopped, nothing of the run's left running, last copy in `/tmp/above-ambient/good/`. One slip against the no-git rule: a stray `git -C /dev/null version` in a shell line of mine at 03:03. It opens no repository; neither `.git` has a lock file or anything newer than the run's start.
- 03:07 Parts 1 to 3, 6 and 7 of the brief gone through once more, point by point, against what is in. Two points had no evidence of their own and have it now: the game comes out the same in Node and in Chrome, and the big box takes seven clicks. Unit tests again, after the last changes to the documents: 864 of 865 pass, 1 skipped. Every file the documents name exists. Not met, and listed above: the look-alike pairs, and something to decide every 3 minutes. No code changed since 02:32, one browser test since 02:43.

### Decisions made in the run (v0.3.0)

- **Short run:** Eras 2 and 3, the name-it test, the fresh players, the second review and the small faults (fish scales, cheaper ground) are not tried.
- **Two agents, not one, build what goes round the shapes:** one for the planner's side (layer, symbols, check, export), one for the walk's (drawing, collisions, shadows, map).
- **A formation has one mesh for every distance,** 6,000 to 9,000 triangles. So the far one can't look different, and nothing can pop.
- **The meshes are baked** by `tools/formations.mjs` into `world/export/formations/*.glb`, and the walk loads those same files: what Shane walks past is what the PC game gets, and no time is lost making them in the browser. They still come from code only.
- **The bloomery gives its room 18 kW, not 60;** the rest goes up its flue. Press and assembler take three times as long as in the brief. Why, and what that means for the PC game: `src/play/NUMBERS.md`.
- **The night's test asks for one thing more than the brief does: 3 frames made.** In the brief's words a workshop with only a bloomery and a crusher passes in the open, and then the first night teaches nothing. Take `least` out of `TEST` in `numbers.js` to have it the brief's way.
- **No named waymark counts as one of a kind any more,** not only the three arches. The Mast is one of 18 great larches, The Shade one of 9 great trees, and so on: a name doesn't make an outline. With this stricter count Pinpoint fell to 79.5 %, so The Egg and The Black Wave moved 220 and 160 m to flatter ground: 80.6 %.
- **Nothing grows where something is built:** plants, trees and stones there are not drawn and don't stop you.
- **A machine speaks up from below 95 % of its speed,** not from 99: at 16:30 it is −5.1 °C out.
- **The Chimneys smoke** with the walk's own steam. The Whistle doesn't blow: its text said so in the draft, and now it doesn't.
- **"Second furnace"** is not a stored file. It's played with the real rules when somebody opens it: the walls go up at 23:00, so the board shows a night that failed and why.
- **Outlines for the readers have a scale bar** (20 m, or 200 m striped). A player sees that a volcano is bigger than a rock.
- **What the survey sends:** 600 kg timber every morning, after a good night or a bad one. The brief doesn't have it. Without it, whoever fired charcoal through the night has no timber left for walls and carries it home for 7 minutes.
- **"Twenty frames" is due at the first 07:30 or 17:30 at least 30 hours away,** not "by tomorrow evening", which was 17 hours for one player and 41 for the next. A press left to itself makes plates before bars.
- **Passing the night doesn't announce Era 2,** because it isn't there yet: "This version ends here; the game goes on as long as you like."
- **Where formations stand.** 22 of 51 are within 25 m of the draft's place, twelve are 80 m or more from it: The Throat 288 (too steep there, or on a deposit), The Black Wave 270 and The Egg 223 (flatter ground, for Pinpoint), The Trunk 205 (the draft's spot is inland, now it's in the surf), The Beak 187 (the rim hid 48 of its 55 m from the station), The Marbles 177, The Great Dune 134, The Causeway 119 (the draft's spot was 130 m from the water), The Fold 116 (the mountain hid it), The Blue Door 107 (where Ice Beck begins), The Frozen Fall 95, The Window 87 (onto the rim). The Throat is outside Cinder Country now.
- **What is made how:** 44 are meshes, four are part of the land (The Sleeper, The Bear, The Great Dune, The White Steps), three are both (The Stopper, The Blade, The Island).
- **Nobody may climb what stands on the start's walls:** those shapes are marked so, and a test looks for a way up each of them.
- **The look-alike round left the ten landmarks alone.** They are v0.2.0's, and you said the rest is fine. Where a landmark and a formation were mixed up, the formation would have changed.
- **Sizes in the shapes' tests may be 15 % off what the list asks,** in all six files. In `formations-west.test.mjs` one line was stricter at first, and its builder loosened it to the same 15 %. The real sizes stand in `f.json`.
- **An ice tower moved** (`serac3`): The Island's trench had taken the ground from under it.
- **The Giant Steps are two flights that face each other across a gap,** not one as in the draft: one flight was The White Steps again to all three readers.
- **On both maps a formation's name comes before the small waymark signs,** and in the planner it may stand at the end of a short line. Some deposits lose their name to it when the whole world is in view.
- **Beside an open window in Play only the newest message shows.** All of them stay under Orders and messages.

## v0.2.0: done, waiting for Shane's push (`sh tools/push.sh v0.2.0`)

**The world is finished and you can walk in it.** Open the planner and press **Walk** (or W). All six parts of the brief are in. The rounds after them went three deep and stopped at the clock, not at two dry ones in a row: what round three found is fixed or listed below.

### Your two questions

**1. Do the distances feel right?** I can measure them, not feel them, so this is my reading of the numbers.

- **Eras 1 to 3: yes.** Everything is within 6 minutes on foot (0.8 and 1.6 km), 3.3 at a sprint.
- **From Era 4 on, a walk is an expedition:** 11.5 minutes to Saltgrass, 17 to The Sound, Bleakmoor and the ice, 25 to Windpan and the runway, 27 to the far coast (6.5 to 15 at a sprint). You would do that once or twice, not daily. By train and ropeway the same places are 1 to 8 minutes from the steelworks. So each era's railway or ropeway has to come early in that era, or the distance turns from an adventure into a chore.
- **The way itself holds up:** something new every 24 seconds on average, never more than 92 without, a landmark in view nearly all the way.
- **What I would watch for when you walk it:** whether 25 minutes to Windpan is too long for a first look (I'd let the ropeway come first), and whether 4.5 m/s feels slow on the open parts.

**2. Can you tell where you are without the map? Yes, with one caution.** Five fresh readers were set down at 30 fixed places, saw four pictures of each, and pointed at the map by eye. **60 of 60 guesses were within 1 km, half within 122 m, the worst 603 m, always in the right region.** The hardest are The Larches (median 287 m), Bleakmoor (263 m) and Saltgrass (243 m). The caution: the readers were AI, not people, and had the map beside them. **G** in the walk plays the same game with you and keeps your score by region.

### Three things most worth your eyes

1. **The walk from the station out through the gate** (about 8 minutes, or 4 at a sprint): snow valley, red heath, golden grass with the volcano behind it. Try the mouse first: headless Chrome can't test the pointer being taken by the page.
2. **The map with Biomes switched on** (in the list of layers): this is the in-between country you asked for. The names, the lakes and the coast were my choice, so change what you don't like.
3. **"Where am I?" (G),** ten rounds. Your score beside the readers' answers question 2 better than anything here.

Before that, if you like: the film `v020-flyover.mp4` in `Claude outputs/above-ambient/`, 84 seconds over the regions in the order of the eras.

### Evidence, on the final files (11:10 to 11:38 KST, 2026-12-23)

One line in each of two shaders changed at 11:19 and 11:20. The rows down to the scripted walker don't depend on them; rides, frame times, browser tests, unit tests and pictures are from after it. "Where am I?" was played at 07:16 and 08:28, before rounds two and three changed the look.

| What the brief asks | Result |
|---|---|
| Layout F in the planner's checks | **15 of 15** (the nine and the six new ones): `node tools/check.mjs f` |
| The same in `verify-export.mjs`, its own code, on the exported files | **19 of 19** (the 15, plus routes, biomes, layers and files) |
| `world/export/` is F's | `height.png` 3.66 MB, `biomes.png`, `climate.png`, 21 masks 1.2 MB, `world.json`, `map.png` 2.83 MB (was 12.4) |
| A second decoder | `tests/readback.py` (Python, zlib only) passes: right way up, worst of 4,033 heights 0.003 cm off, every index of `biomes.png` in the list |
| Masks | at all 4,068,289 points they add up to 255 |
| Same bytes twice | a second export in Node: 25 of 25 files identical; Node and Chrome give the same heights, water and ice for F, D, E and B |
| Scripted walker, only the player's rules, trees and boulders solid | all 11 sites, at most 1.34% off the planner's time (5% allowed): `node tests/walker.mjs --trunks` |
| Rides at their real speed | 13 rides, at most 1.5% off, from starting and stopping (2% allowed) |
| Frame times, real GPU, 1440 x 900, the busiest places | **59.9 a second everywhere measured,** standing, walking, sprinting and on the train. Worst single frame: pine wood 21.6 ms and train 19.3, at full sharpness (2 pixels a point); golden grass 26.9, birch woods 20.0, Long Strand 23.9, riverside woods 26.3, there with 1.25 to 1.75 pixels a point, which the walk chooses by itself: `node tools/frames.mjs --busiest strand` |
| Walk in headless Chrome | **17 of 17** steps: every key, all 13 rides, four kinds of weather, "Where am I?", a reload that keeps place, hour, trips and guesses. HUD, map and trips **23 of 23**. The ground drawn is the ground walked on (3,000 places, at most 2.4 cm off). No console errors |
| Planner in headless Chrome | **22 of 22** steps: every layer and tool, every kind of feature, a named save and the working copy after a reload, exports, 3D. No console errors |
| Unit tests | **434: 433 pass, 0 fail, 1 skipped** (it walks the no-hub check in full and needs `HUB_FULL=1`) |
| "Where am I?", 30 fixed places, twice | readers who measured: 60 of 60 within 1 km, median 6 m; by eye: 60 of 60, median 122 m |
| Pictures | `Claude outputs/above-ambient/v020-*`: map, map by kinds of country, planner with the Biomes layer, overview, all ten regions at eye level, the way out of the gate as a strip, a night, and more |

### The rounds, before and after

The same 351 pictures each time, fresh readers each time, who see only pictures. "Passes" means: this could be a real place, drawn simply.

| | At eye level | Hours and weather | From the air | Along the ways | Old and new side by side, unlabelled |
|---|---|---|---|---|---|
| First look (06:36) | about half | – | – | – | – |
| Round one (08:28) | 36 of 58 | 25 of 45 | 10 of 24 | – | – |
| Round two (09:55) | 50 of 58 | 39 of 45 | 18 of 24 | 165 of 194 | new better 31, old 8, one tie |
| Round three (10:52) | 48 of 58 | 38 of 45 | 16 of 24 | 178 of 194 | new better 19, old 17, 4 ties |

So the look has levelled off: round three's faults are single things, no longer whole causes. Its fixes were looked at by me, not by new readers.

### Known faults, not fixed

- **Stones** are still the weakest thing: the largest boulders have simple, smooth shapes, and a few lean oddly on steep ground.
- **The ground is the heaviest thing to draw.** Looking along it on the Long Strand or in the riverside woods takes the graphics chip 15 to 16.5 ms at full sharpness, 10 to 12 of them for the ground alone, and a frame has 16.7. The walk keeps 60 frames a second there by drawing fewer pixels (1.25 to 1.75 a point instead of 2), so the picture is a little softer. Cheaper ground is the first thing to do for speed. `tools/frames.mjs` walks in the pine wood unless told otherwise (`--busiest strand`).
- **Very steep ground** (45° and more) stretches stone slabs into streaks, and bushes lie flat on it.
- **A blizzard at dusk** shows faint combed stripes in the sky.
- **Cinder Country** is a little lighter in the evening than at noon: its black ground is lightened in shade on purpose.
- **Layouts B, D and E** share the walk but not the care: a drive runs into a platform in each, and E has a ropeway station on a railway.

### Not reached, and not tried

- **Two rounds in a row with nothing worth fixing.** There were three rounds, and the last one still found things. No fresh reader has seen its fixes.
- **The pointer being taken by the page** (mouse look). Headless Chrome refuses it. Dragging is tested.
- **An import into Unreal.** `world/WORLD.md` has the steps, marked as not tried.
- A real trackpad, Safari, Firefox, the Game Dump app, another computer; people as readers.

## v0.2.0 run, checkpoints newest first

- **11:38:** **Wrap-up: the final chain once more, on what ships.** After the freeze I looked over all 194 pictures of the ways once more and changed one line in each of two shaders: near boulders had hard crack lines (now faint), and the black ground of Cinder Country was clearly lighter in the evening than at noon (now only a little). So everything that draws the walk was tested again on that code: unit tests **434: 433 pass, 0 fail, 1 skipped**; walk in Chrome **17 of 17**, HUD, map and trips **23 of 23**, and the ground drawn is the ground walked on (3,000 places, at most 2.4 cm off). The planner's own test, which opens the walk near its end and so had the new code: **22 of 22**. The frame times, all `v020-*` pictures and the film were made after the change. Frame times were taken in the pine wood as before and, new, in the four places that cost the graphics chip most: 59.9 a second everywhere, but with fewer pixels in the open (see the known faults). A second export in Node gives the same bytes as `world/export/`, 25 of 25 files (`map.png` is drawn by Chrome and wasn't compared). **Two slips against the run's rules, both mine:** at 11:19 and 11:20 two headless Chromes ran at once, for 45 and 28 seconds, where only one was allowed from 10:30: `tests/browser-planner.mjs` doesn't take the Chrome lock itself, so hold the lock around it. And a helper at 11:06 had a `pkill -P` line in it; its pattern matched nothing and it stopped nothing, but the rule is never to use it.
- **11:16:** **Round three is closed, the code is frozen, the final chain is running.** Seven fresh readers on the same 351 pictures: **48 of 58 eye-level pictures pass as a real place (50 before), 38 of 45 of hours and weather (39), 16 of 24 from the air (18), 178 of 194 along the ways (165).** Old and new side by side, unlabelled: new better in 19, old in 17, 4 ties. So the look has levelled off; what is left are single faults. Fixed after it, worst first: **a second way out of the start, by sprinting and jumping at the notch** (the rocky edge followed the drawn line, not the real crest; `tests/trails.test.mjs` now also throws a real body at the walls, 18,000 tries, none gets out). **A basin of 0.16 km² east of the ice mountain that you could slide into and never leave,** and a search for a way out that never ended there and would have frozen the page: both gone, with a test. Fallen trunks and the culvert's wings stop you. Loose stones sit a third deep in the ground and stay round on slopes. Snow lies against boulders instead of being cut out. Sand is calm again (the dark worms in it were shadows of ripples). No termite mounds beside snow. Fewer repeating blotches from the air. Things turned away from the sun get the same soft light everywhere. **Unit tests: 434, of which 433 pass, one is skipped, none fails. `verify-export.mjs` on the final export: 19 of 19.** **15 of 15 checks. The scripted walker reaches all 11 sites, at most 1.34% off the planner's time. Node and Chrome make the same bytes.** Something new every 24 s on the ways from the station, never more than 92 s without. The flyover is rendered: 84 s.
- **10:42:** **Round two is closed, round three is running.** All five builders have handed in and their work is joined. What you'd notice first: a gate with the site's name wherever a trail arrives, a gravel drive to the hall, a tower and markers on the runway, platforms with buffers where a railway ends; larches and spruces built from small sprays instead of flat boards; boulders that sit in the ground; softer dunes; shade by day that no longer looks like evening; river mouths that melt into the sea. By me after that: stones and plants take their light from the right part of the sky map (two files read the wrong channel), four more waymarks where the ways had nothing (The Keyhole, an arch you walk through before the sea opens; two tors on Rust Hill; a rib of quartz), five viewpoints moved off slopes where nobody could stand, the lake's mirror drawn after weather and eye have set the light. **Unit tests: 432, of which 431 pass, one is skipped, none fails. Walk in Chrome 17 of 17, no console errors. The scripted walker reaches all 11 sites within 2.8% of the planner's time. 15 of 15 checks pass. On the ways from the station: something new every 23 s, never more than 92 s without** (113 before). The same 351 pictures were taken again (no console error or warning) and seven fresh readers have been on them since 10:39, due 10:51.
- **10:28:** **Round two of the fresh readers, and the map's last known hole closed.** The same pictures again after round one's fixes, new readers: **50 of 58 eye-level pictures pass as a real place (36 before), 39 of 45 of hours and weather (25), 18 of 24 from the air (10), and 165 of 194 along the ways** from the station, looked at for the first time. Old and new laid side by side without labels: **the new one better in 31 of 40, the old one in 8, one tie.** Five builders are on what they found since 09:55, each with its own files, due 10:33. **A reader of the code found a second way out of the start:** nobody can walk over the east wall, but you could climb it from inside at (-1054, 1602) and slide down the far side, which made the power site 11 minutes away instead of 18. A wider search found three more such places. The two walls now carry a narrow rocky edge, and `tests/trails.test.mjs` searches for slides from now on: none is left, and the ice mountain still shows through the notch. Also by me: the main river bends on its last stretch and opens into the bay; rivers leave a lake at the lake's own level (one began 8 m below it); no surf behind the beach; the runway's trail follows the way people really walk, not the shore; black sand no longer lies in the warm south-west corner, so again no two full sets touch (385 km of borders, 0.00). The ground: ripples on dunes, broken stones instead of coins below the glacier, trails you can see under your feet, rust that runs down the volcano's ribs, no more rows of the same dark spot, no stair-steps round the salt. High clouds raced after some days in the walk; they drift now, with a test. Snow in a blizzard blows in wisps, no longer like combed hair. **The ground is drawn in 3.6 to 9 ms less per picture** (pine wood 17.2 to 12.9 ms, tableland 18.0 to 9.1, at 2880 x 1800), and near trees no longer lose half their crown at the picture's edge. 15 of 15 checks pass at 4 m. The full tests come when the builders have handed in.
- **08:55:** **Round one, the map's own faults, fixed by me and in the game since 08:53** (the six builders are still at work, so the tests of the walk come after them). The north-east and east coast is ragged now, with coves, a horn and five sea stacks, where it was one smooth curve; Calving Bay's comb of equal ravines became a few spurs, coves and a hanging valley; the wedge with ruler edges by The Thorn was the foot of the black horn, which now dives into the ground first; rivers reach their lake or the sea at its own level and open out before it; both lakes have new shores; three tongues of old lava run out of Cinder Country; the Long Strand has dunes, black sand on the slopes and pale grass on top. Colours: a quieter heather, russet and iron red, no more blocks and steps in rock and ash, tall spruces only in Frost Hollow. **15 of 15 checks pass at 4 m; of 393 km of borders between kinds of country, none has two full sets touching on open ground (0.16 km before); with the gate walled off still nothing outside the start can be reached.** The 17 trails were searched again: 25.2 km, 32° at the steepest. The two views that stood in a lake now stand on its shore. The ways from the station, with trails counted: something new every 24 s, never more than 113 s without. Browser and walker tests on this map are still to come.
- **08:28:** **Part 4: "Where am I?" by eye alone, and round one of the fresh readers.** Five new readers were told to guess the way a player would, without measuring anything: **60 of 60 guesses for the 30 fixed places within 1 km, median 122 m, the worst 603 m, always the right region.** (First run, by readers who measured: 60 of 60, median 6 m.) So no place needs something of its own for that test. **Round one, pictures only, harder judges than before: 36 of 58 eye-level pictures pass as a real place (about half in the first pass), 25 of 45 of hours and weather, 10 of 24 from the air.** Worst first: dwarf pines that turn into dark planks with distance, ground patterns that lie flat like stickers, rock patches with staircase edges, shade too dark, high clouds like a fan of spikes, rivers like roads from the air; and on the map itself a comb of ribs above Calving Bay, a wedge with ruler edges near The Thorn, a Long Strand without a look of its own. Six builders are on it since 08:28, each with its own files, due 09:35; the map's faults are mine. The code reader (parts new since the last review) had 8 findings; the worst was mine: zoomed in far, the planner's search for a place for region names overflowed and nothing more was drawn. Fixed. Done before that: loose stones look like broken rock and have the colour of the cliff they came from (`src/walk/rocks.js`); the walk opens in 3.0 s instead of 5.7 (what lies on the ground is worked out ahead); the planner no longer says "2 of 15 checks fail" while only its rough first map is there. **Frame times on the real graphics chip, 1440 x 900 at 1.75 pixels a point: 60 a second standing, walking, sprinting and on the train, no frame of 1,900 over 20 ms.**
- **07:47:** **Part 4: all five builders have reported and their work is joined.** Real shadows from trees, stones, waymarks and buildings; crowns that look like trees, at about half the cost (graphics chip, everything on, 2880 x 1800: pine wood 34.0 to 15.3 ms, birches 31.3 to 14.9, golden grass 23.7 to 15.5, coast 27.5 to 13.9); 37 kinds of things in the middle distance (one more, gorse and spatter cones, reworked by me); clouds, birds, wet shores, a lit hut; ragged borders between grounds and a rock of its own for each country. Then, by me: snow that a blizzard lays on the ground, trees and stones and that warmth takes away again; trails that fade in and out and look like trodden snow, not asphalt; a duller iron red; salt cones and ice that no longer look like toys; bushes with a ragged outline; nobody is set down with their nose against a boulder. **Unit tests: 382, of which 381 pass and one is skipped, none fails. Walk in Chrome: 17 of 17, no console errors or warnings** (the "no room for more" is gone: 34 rides at 22 and 70 m/s without one). The scripted walker with everything solid hung for 11 minutes before one larch; it now notices that it isn't getting on, as a player would: **all 11 sites within 1.3% of the planner's time**. Next: the same pictures as in the first pass, for fresh readers, and "Where am I?" by eye.
- **07:16:** **Part 4, second code review closed, both new parts joined.** The reader of the world and the planner had 14 findings; 13 are fixed and proved, the last one (refreshing the numbers in `world/WORLD.md`) waits for the final export. The most telling: the border check excused jumps up to 330 m from any ice. It now excuses only the ice's own edge (8 m), a site must lie in a region that is open by its era, and layout F still passes **15 of 15** (19 of 19 in the verifier on a trial export; `readback.py` passes; 21 masks add up to 255 everywhere, 1.25 MB). `The Larches` therefore counts for Eras 4 and 5, and the two coast lines are Era 5. Planner in Chrome **22 of 22** steps, walk **17 of 17**, no console errors. **"Where am I?", first run, now complete: 60 of 60 guesses for the 30 places within 1 km, median 6 m**, by readers who measured; the second run's must judge by eye. Real tree shadows (`src/walk/shadow.js`) and a filled middle distance (`src/walk/clutter.js`) are joined; their things stop you too. The scripted walker lost 6.6% on the way to the Power site by running into them; it now looks 9 m ahead, as a player does: **all 11 sites within 1.5% of the planner's time**. All ten region names now find room on both maps. New: `tools/pace.mjs` measures the ways from the station. **Something new every 27 s on average, at most 113 s without, a landmark in view on 99 to 100% of every way.** The five builders report by 07:45; then new pictures of everything for fresh readers.
- **06:36:** **Part 4, first pass.** Nine fresh readers looked at 253 pictures and at the code. **"Where am I?", first run: 50 of 50 guesses on the 30 fixed places within 1 km, median 7 m** (one set still out). These readers measured pixels and crossed bearings, which no player does, so the second run's readers must judge by eye. **The pictures-only reader's verdict: "Not there yet": big shapes good, about half the views pass as a real place.** Causes, worst first: tree crowns, no real shadows, stepped edges between grounds, an empty middle distance, one stone everywhere, shade too dark. Five builders are on them (plants, shadows, ground, air and water, middle distance), due 07:45. Done by me meanwhile: a new belt "Bleached grass" at the Gate, wind-scoured tundra on Bleakmoor, a drier Long Strand, ash thinning into the grass round the volcano, softer gold, red and mauve; two lakes with new shores (they looked like cogs from the air), a three-horned White Tooth; the eye opens in dark shade (`src/walk/eye.js`); **17 trodden trails, 25 km**, from the station to all 11 sites and to six sights. **Layout F still passes 15 of 15.** Code review of the walk: **15 findings, all fixed**, each with the reader's own script run again (`Walk from here` on the station, keys leaking into the planner, waymarks that held you, two layouts wiping each other's trips, a round that gave its answer away, and ten smaller). Walk in Chrome 17 of 17 steps with the new ones; body, screen, ride and sound tests pass.
- **05:50:** **Part 3 is whole: you can walk in it.** The second workflow's five builders reported at 05:42; their work is joined: ground beyond the border, volcano, snow, cliffs, water without flecks, new plants, 196 waymarks as real shapes, sound. **Walk in headless Chrome: 13 of 13 steps** (`tests/browser-walk.mjs`: every key, all 13 rides, four kinds of weather, "Where am I?", a reload, no console errors). Its first run found a real fault of mine: the loading note stayed over the picture and took every click and drag. Fixed, with a check that nothing lies over the picture. **Planner: 20 of 20 steps** (`tests/browser-planner.mjs`). Unit tests of the walk 95 of 95, the rest 202 of 203 (one skipped, none failed). Part 4 has begun: pictures of the thirty fixed places and of every region, border and weather.
- **05:35:** **The walk opens from the planner** (Walk button, W, "Walk from here", `?walk=1`) and sleeps between visits. **196 waymarks** are in the layout, on both maps and in `world.json`: on every way from the station, something to steer by at least every 140 m (`tests/marks.test.mjs`). `world/WORLD.md` and `README.md` are rewritten for Three summits. Trees and boulders now stop you; the scripted walker still reaches all 11 sites within 1.2% of the planner's time, with 3 steps aside in 52 km (`tests/walker.mjs --trunks`). The picture drops pixels by itself when a frame takes the graphics chip more than 14.6 ms (`src/walk/sharp.js`). Planner browser test: 17 of 18 steps, the last one's own mistake corrected. Trial export: 19 of 19 in the separate verifier. Ready for part 4: thirty fixed places for "Where am I?", and the same views of every region and border each time (`tools/lookbook.mjs`, `tools/whereami.mjs`). The second workflow's five builders are due at 05:45.
- **05:04:** map F is finished but for its write-up: **15 of 15 checks in the planner's code and 19 of 19 in `tests/verify-export.mjs`** (its own code, on a trial export; `world/export/` is still B's until the end). Every border crosses an in-between kind: of 374 km of borders between kinds, 0.16 km has two full sets touching on open ground. The planner shows the Biomes layer with its legend and the kind's name under the cursor. `map.png` 2.74 MB (was 12.4). Six deposits whose middle nobody could walk to were moved. With the gate walled off, nothing outside the start can be reached (80,246 squares, 0 outside). All nine builders of the first workflow have reported; the scripted walker reaches all 11 sites within 0.12% of the planner's time. A second workflow (ground and water fixes, plant fixes, sound, things to steer by) started at 05:00. Next: joining the walk to the planner.
- **04:30:** first full redraw of layout F is in the game folder. The generator learned walls with ledges and buttresses, rubble fans, a broken crater, lava flows, sea stacks, glacier-worn humps, a black horn through the ice, ground textures, old slides under the two ramps and rivers that widen on their way. F passes the nine old checks and all six new ones at 4 m (new names, sea on three sides, a scarp along the west). F is first and chosen in the list, then D, E and B; A and C moved to `world/layouts/drafts/`. With the start's gate walled off nothing outside can be reached (80,246 squares of 8 m inside, 5.1 km², and none outside), so the new notch in the east wall opens no second way out. Unit tests: 153 of 153 on the copy I draw in, before the list changed. The workflow of nine builders for the walk, the checks and the verifier is still at work. Mac on power since about 04:06, 77%.
- **Start:** 2026-12-23 03:52 KST, by the Claude Code session `above-ambient-v020`. **Stop: 12:00 KST.** Wrap-up from 11:30. Battery 50% **and not plugged in**: at this load it won't last to noon, so every checkpoint leaves a working version in `/tmp/above-ambient/good/`. The untouched folder as it was at the start is in `/tmp/above-ambient/start-v020/` (safety copy made 03:52).

### Decisions made in the run (v0.2.0)

- **How the world ends:** one sea all along the north, east and south; in the west a long scarp with high country on top, about 100 m inside the border. All of it is drawn on the map, nothing is cut off.
- **New names:** Brackwater and Amber Water (the lakes), The Larches (was Lakeland), Bleakmoor and Calving Bay (was North Bay). Landmarks with a silhouette: The Sail, Candle Rock, The Whale, The Blue Stair, The Thorn, beside Cinder Head, The Knuckles and The White Tooth.
- **The surface you walk on** is a smooth curve through the 4 m heights plus small procedural detail of at most 0.3 m. The planner's own numbers still come from the 4 m heights.
- **Trees and boulders stop you** (first decided the other way). The planner knows nothing of them, so the scripted walker was run with them solid: all 11 sites reached, at most 1.2% off the planner's time.
- **Waymarks:** 201 single things to steer by (tors, split rocks, hoodoos, arches, great trees, whale ribs, steam, cairns and poles on the snow), kept in the layout, movable in the planner, on both maps and in `world.json`.
- **Walk opens with W or its button;** W again walks. Escape first closes what is open, then goes back to the planner.
- **At most 60 pictures a second, and fewer pixels when one takes too long:** the walk watches the graphics chip's own time and lowers the sharpness by itself.
- **Steps sound at 2.8 a second** walking and 3.6 sprinting: at 4.5 m/s the body is really jogging.
- **Six deposits moved** because nobody could walk to their middle; heath and sage got narrower rules so that a kind of country always means about the same temperature.
- **Heat sinks:** a lake 200 W per m², a river 21 MW for each m³ per second (each river now has a drawn flow), a glacier only what the ice at its front takes to melt. Loads are placeholders: Era 4 40 MW, Era 5 200 MW.
- **Making the world takes 6 to 8 s now** (was 4 s), for the new shapes.
- **The start has one way out, the gate.** Its walls and the notch carry a narrow rocky edge, so nobody gets over them by climbing, sliding or jumping. The notch is only for looking through.
- **Never stuck:** push at a wall for three seconds in a place from which less than 0.26 km² can be reached, and the walk takes you up the easiest way out.
- **17 trodden trails, 25.7 km,** from the station to all 11 sites and to six sights. They follow the way people really walk and fade where the ground is hard.
- **Each site has a gate with its name, a gravel drive, a hall and a chimney;** a railway ends at a platform with buffers. Plain blocks, at true size.
- **Tall spruces grow only in Frost Hollow,** so the start looks like nowhere else. Each country has a rock of its own, and loose stones take the colour of the cliff they came from.
- **The eye opens in dark shade and at night** (`src/walk/eye.js`): light enough to walk, without making the pictures flat.
- **A blizzard's snow stays** on ground, trees and stones for a while, and warmth takes it away. It changes nothing else.
- **"Where am I?"** never sets you down in front of a boulder, shows no temperature or country while you guess, and a round ends when you leave the walk.
- **Checks made stricter by the reviews:** the border check excuses only the ice's own 8 m edge (it had excused 330 m), and a site counts for an era only in a region that is open by then. None was loosened. One test of mine was: waymarks with a name of their own no longer have to be a kind that only one region has.
- **The scripted walker looks 9 m ahead** and steps aside when it isn't getting on, as a player does. Without that it lost 6.6% of its time running into things.
- **Five viewpoints for the pictures were moved** between rounds two and three, because nobody could stand there. The rest are the same in every round.


## Between v0.1.0 and v0.2.0 (the Cowork session, 2026-12-22 and 23)

- v0.1.0 was pushed as `df5dc87` and reviewed: the numbers held up. Shane turned down the great lake because the whole world revolved around one place.
- Three maps without a hub were drawn: D, E and F. **Shane picked F, "Three summits".**
- He asked for several biomes with many in-between ones. They're in, for every layout.
- None of this is committed yet. `briefs/V0-2-0.md` lists the files that changed and what is still wrong with the map.
- Checked on this Mac: D, E and F pass all nine checks at 4 m; the world tests pass (75 of 75). All 153 unit tests passed in the Cowork session's own workspace.

## v0.1.0: done, waiting for Shane's push (`sh tools/push.sh v0.1.0`)

All seven parts of the brief are finished, plus the three extras on its "if time is left" list (brush, cross-section, moving wind). The chosen layout is **B, The great lake**, my pick at 17:34; no other answer had come.

### Evidence, on the final files (18:02 to 18:05 KST, 2026-12-22)

| What the brief asks | Result |
|---|---|
| Chosen world in the planner | 9 of 9 checks pass (the brief's seven, plus deposits and rivers): `node tools/check.mjs b` |
| Same in `verify-export.mjs`, separate code on the exported files | 11 of 11 pass |
| `height.png` in another decoder | `tests/readback.py` (Python, zlib only): 2,017 x 2,017, 16-bit, right way up; worst of 4,033 heights 0.003 cm off |
| Same bytes twice | Two more exports in Node match `world/export/` (SHA-256). Heights, water and ice match between Node and Chrome for a, b and c |
| Planner in headless Chrome, from Game Dump's folder | `tests/browser-planner.mjs`: 19 of 19 steps, every layer and tool, a save surviving a reload, no console errors |
| Unit tests | 132 of 132 pass |
| Climate | In the unit tests: the station reads -20 C at 05:00 and -4 C at 14:00, each main site its region's mean |
| Pictures | `Claude outputs/above-ambient/v010-*`: map, temperature at 05:00 and 14:00, checks, 3D view of each region and overview, the three layouts as shown at 17:34 |
| Two reviews | Code: 11 findings, all fixed. Pictures only: two rounds with different readers, acted on (below) |

### Not done, or not tried

- An import into Unreal. The height offset and the axis note in `WORLD.md` come from its height formula.
- A real trackpad, Safari, Firefox, the Game Dump app, another computer.
- Layouts A and C fail 6 and 7 of the 9 checks. They're rough drafts to compare with, and `v010-layouts.png` shows all three as they were at 17:34.
- From the picture reviews, left as polish: ribs on Cinder Head and the valley wall are rather even, rivers keep one width, the flat-topped buttes look alike, and the Saltgrass floor is plain at eye level.
- The brush was timed only at its default size, and 3D only at 1x.

## v0.1.0 run, checkpoints newest first

- **18:06:** entry added to `data/games.js`; the Game Dump shelf shows it and its Play page opens the planner with all 9 checks passing. No home paths in the folder. Server on 8016 stopped, no Chrome or script of the run left. After the push: `python3 tools/build-log.py` from the GameDump root.
- **18:05:** final chain on the frozen B: everything passes. Battery 63%.
- **18:02:** third shaping round done: stepped, flat glacier with a tall snout; needle peak gone; lake island with two peaks; second headland, beach ridges, sunken salt flats, lava on Cinder Head to its foot. The runway check caught two of these in the approaches; both lowered.
- **18:00:** a second, fresh picture-only reader on the reshaped world: "the layout is good"; faults are single shapes. Fixing: glacier still domed, a needle peak beside it, the wedge-shaped lake island, flat Long Strand, level sea cliffs, no apron under the White Tooth.
- **17:54:** B passes 9 of 9 planner checks and 11 of 11 in verify-export.mjs (scratch export). 132 of 132 unit tests pass (`node --test tests/*.test.mjs`). A and C still fail several checks each and stay as rough drafts. Python read-back and Node/Chrome determinism passed on an earlier B; both rerun on the final one.
- **17:49:** map fixes from the code review are in b.json and the generator: hole at the west edge closed, dry land kept at least 0.4 m above the sea, branches redrawn to leave their parent line straight on, borax nearer, air route added, landmark points moved to their real tops (from the station: Cinder Head and The Gateposts show). thumb.svg and world/WORLD.md drafted. Waiting on the checks, verifier and planner fixes.
- **17:47:** code review done (review a of the two). Findings accepted: hole of -60 m at the west edge; rail curves not measured through junctions; planner measures walks in plan, verifier over the ground; no Unreal height offset or axis note; route profiles not exported; frozen lake accepted as sink; import accepts layouts that give NaN heights; Slope layer too kind; runway distance from centre and corners only; deposit on a lake bed passes; saving over a name silently. All are being fixed.
- **17:46:** after the picture review: glaciers now thin into rock shoulders with moraines and keep a cliff only at the snout; the Spill cuts through the wall as an icefall; plateau rim has two canyons, a ledge and detached buttes; the lake island tilts (sheer south-east, walkable north-west); south has a bay, a headland, a chalk edge, salt flats, a low step and two downs ridges. All nine planner checks pass again.
- **17:42:** picture-only review done (review b of the two). Its ranked asks: glaciers sit on the land like slabs; plateau rim is a level curtain; the three southern regions share one smooth surface; straight coast; combed gullies, stamped mesas and drum islands. Acting on them in that order; the south's coast, headland, chalk edge and salt flats were already being reshaped.
- **17:41:** layout B passes all nine planner checks (the seven, plus deposits and rivers). Running: picture-only map review, code review, planner extras (cross-section, brush, sight layer), world tests and the verifier comparison. Battery 74%.
- **Start:** 2026-12-22 17:12 KST. Battery 82 %, on battery. **Stop: 20:12 KST.** Wrap-up from 19:52. Layout checkpoint about 18:12; own pick 40 minutes after it.
- Server on port 8016. Scratch in `/tmp/above-ambient/`.
- **Checkpoint 17:34: three layouts shown** in `Claude outputs/above-ambient/v010-layouts.png` (earlier than planned: the generator, planner, checks, exports and independent verifier all worked by 17:33). Pick: **B, the great lake**. With no answer 40 minutes after this, B it is. Battery 76%.
- Shane, 17:30: up to 7 subagents allowed.

### Decisions made in the run (v0.1.0)

- **"Walkable at 35°" is the slope of the ground**, not of the step taken: no zigzagging up a 45° face. The stricter reading, and how Unreal judges a floor. Both check programs use it.
- **A river may end by joining another river** that reaches a lake or the sea (within 20 m, 0 to 3 m above it).
- **Deposits:** the game brief's table has 21 resources, not 20. With the purest quartz the map carries 22.
- **Ice station site** 100 × 100 m: the brief gives the glacier no size.
- **Railway terraces:** the lines run on terraces drawn into the land (`valleys` in the layout file), since open hillside rarely keeps to 2.5 %.
