# STATUS: the log, newest first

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
