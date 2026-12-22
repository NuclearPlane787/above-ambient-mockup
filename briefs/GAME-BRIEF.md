# Above Ambient: brief for the Game Dump mockup

Written 22 December 2026 by the lead session, for the session that builds the mockup in Game Dump. It covers everything settled about the game so far and replaces `above-ambient-brief.md`.

## Why a mockup

The real game is being built in Unreal Engine on Shane's PC. The mockup is a small browser version in Game Dump, with two jobs:

1. **Draw the world map and test it.** How the world looks is still undecided. The mockup's map is meant to become the real one.
2. **Try the pacing and the heat numbers cheaply**, before they are built in C++.

It is not a second full version of the game. Leave out the cell-by-cell heat simulation, items moving on belts, pipe networks and freezing: the PC project already has those.

## The game in short

Above Ambient is a first-person, single-player factory game on an Earth-like world. You mine, refine and build, and every machine gives off heat that has to go somewhere. You start in a freezing valley, where heat keeps machines alive. As the factory grows, heat becomes the thing that stops it. Late in the game you use heat on purpose: the difference between hot and cold makes power, so cold places become valuable. The campaign ends when an aircraft built from your own materials opens an air route.

**Status words used below**
- **Decided:** Shane settled it.
- **Proposed:** the lead's plan, or the design review Shane brought in. Use it, and report it if it doesn't work.
- **Open:** nobody has decided yet.

## Decided

- An original game for Steam, on PC, in Unreal Engine 5.9. Single-player, first person. No combat is planned; weather and the environment are the opposition.
- Heat is the core system and is really simulated. Structural load and underground geology may come later as separate systems.
- An Earth-like world, with ores modelled on real minerals.
- The arc runs from cold, to overheating, to using heat on purpose, over eight eras in three acts.
- 34 building families (listed below). Left out of the game: wind turbines, solar panels, thermoelectric generators, nuclear power, high-voltage tiers and trucks.
- Every material is a mixture with a purity. Nothing is ever 100% pure.
- Water freezes and boils, and a frozen pipe blocks.
- Air moves between rooms through openings: doors, vents and chimneys.
- Everything snaps to a 1 m grid. Foundations are 4 × 4 m. Walls stand on the faces between cells.
- The simulation tracks mass. Belts show kg/min, pipes show m³/min, and parts are counted.
- The thermal view is a visor the player switches on and off.
- The first hour, for now: arrive at dusk and get iron going. The night slows every machine, so you wall them in and let the furnace heat the room.

## Proposed

- **Story:** the player is an industrial engineer on an expedition during global cooling. Other regions are still inhabited, but the transport links have broken down. The goal is a reliable air route. The tone is grounded and optimistic, told through radio messages, a codex and the changing landscape.
- **Scope:** Early Access is Eras 1–3 in one start region, about 25–35 hours. The whole campaign is about 90–135 hours.
- **Progress without money:** research uses samples and demonstrations. Each era ends with a commissioning test that a working facility has to pass.
- **Too hot or too cold:** a machine slows down, then stops, and restarts once it is back in range. No permanent damage, fires or explosions. The player has no body-temperature meter.
- **Time:** a day lasts 40 real minutes and nights are colder. No seasons in Early Access. Later eras add blizzards and heat waves that can be forecast.
- **Waste heat stays local.** A valley full of industry warms up, but the world as a whole does not.
- **Deposits:** rich seams run out. Deep, poorer reserves last for a normal campaign.
- **Throughput limits are physical.** Belts carry volume, so dense ore moves about ten times the mass of charcoal. Pipe flow depends on pumps and friction. Machines are limited by how much heat their room can shed. Overloaded power lines trip.
- **Engines** turn heat into power at k × (1 − T_cold / T_hot), in kelvin. A colder sink means more power from the same fuel.
- **Recipes** are process steps: a building, inputs with tolerances, a temperature range, a time, products and byproducts. Named grades are ranges of composition, so wrought iron, steel and cast iron are the same metal with different amounts of carbon. Byproducts can be stored and reworked in a later era.
- **Liquors, from Era 4** (Shane's idea). Dissolving ore in acid gives a coloured liquor. Mixing two liquors at the right ratio releases a third element that was hidden in them. The table is further down.
- **Also proposed, but not needed in the mockup:** replaying a machine's failure in the thermal view, blueprints, control rooms, difficulty presets, and optional contracts after the ending.

## Open

- **How the world looks.** Answering this is the mockup's main job.
- **Art direction.** The lead leans towards grounded but stylised, with the colours of real materials, and frost, glow and steam as the drama. Plain shapes and flat colours are enough for the mockup.
- **Overheating damage.** The lean is none.
- **Flying the aircraft yourself**, or only sending it on its route.
- **Several starting points**, or just one.

## The eight eras

The structure is decided. The contents are proposed.

| Era | New resources | New tools and transport | Heat lesson | The era ends when | What the player rethinks |
|---|---|---|---|---|---|
| 1 Ignition (3–5 h) | Timber, clay, limestone, native copper, Rubiginite | Kiln, crusher, bloomery, press, assembler, stove, belts | Heat is shelter | The workshop makes iron through a freezing night, no machine below 80% speed | The first night teaches you to enclose machines |
| 2 Mechanisation (8–12 h) | Coal, quartz sand, Helkite | Drills, pumps, boilers, steam engine, pipes, power lines, **ropeways** | Steam and ice | Mine, smelter and power run a full day unattended with no frozen line | The workshop can't hold the boiler house, and its water intake freezes |
| 3 Heavy industry (12–18 h) | Mauvelite, dolomite, Xanthelite | Steel furnace, rolling mill, fans | Heat becomes the threat | Good steel plate for 2 hours without a trip, while the workshop next door stays in range | The steelworks overheats the workshop |
| 4 Chemical engineering (14–20 h) | Crude oil, natural gas, rock salt, Cyanopyrite | Reactors, distillation, heat exchangers, cooling towers, **railway**, liquors | Heat goes where you send it | One coolant loop carries the whole complex's heat away | A central loop replaces the improvised fans, and stored waste is worth reworking |
| 5 Electrification and control (14–20 h) | Alumbrite, fluorite | Electrolysis cells, heat pumps, controllers | Cold on demand | The grid and the aluminium smelter ride out a forecast blizzard or heat wave | Turbines want a cold sink, so power moves to the lake or the coast |
| 6 Turbines and heat recovery (12–18 h) | Nixite, a little Wichtite | Gas turbines, air separation, precision furnace | Heat is a resource | The site meets an efficiency target with the Era 1 furnace switched off | The first furnace goes out for good; waste heat warms the old workshop |
| 7 Precision industry (14–20 h) | Borax, the purest quartz | Cleanroom line, crystal puller | Precise control | Avionics and single-crystal parts, with temperatures held within about 1 °C | Precision work moves away from the steelworks' heat and dust |
| 8 Aerospace (12–20 h) | Kelainite | Engine test stand, aircraft assembly, runway, **aircraft** | Thin air and icing | Engine test, taxi trial, first delivery; then the route keeps running | The airport has to be placed away from everything hot you've built |

## Raw resources, and where they belong

Proposed. Nine of the ore names are invented: Rubiginite, Helkite, Mauvelite, Xanthelite, Cyanopyrite, Alumbrite, Nixite, Wichtite and Kelainite. The elements in them are real. The last column follows real geology, so a player can learn to read the land.

| Era | Resource | Used for | Where it belongs |
|---|---|---|---|
| 1 | Timber | Charcoal, early building | Sheltered valley sides |
| 1 | Clay | Bricks, furnace lining | Lake shore, old river bends |
| 1 | Limestone | Quicklime, later furnace flux | Pale cliffs |
| 1 | Native copper | Sheet and wire | Dark old lava flows, showing as green stains |
| 1 | Rubiginite (iron) | First iron | The rust-red cap of an iron hill |
| 2 | Coal | Boilers, coke | Black seams in layered slopes |
| 2 | Quartz sand | Glass | River terraces, old beaches |
| 2 | Helkite (magnetic iron) | Richer iron | Deeper in the same iron hill, under the Rubiginite |
| 3 | Mauvelite (manganese) | Steel | Old seabed layers near the iron hill |
| 3 | Dolomite | Furnace lining, later magnesium | Farther along the limestone range |
| 3 | Xanthelite (chromium) | Heat-proof bricks, alloy steel | The near end of a belt of dark, heavy rock |
| 4 | Crude oil | Fuels, plastics | A wide basin, beside salt domes |
| 4 | Natural gas | Iron making, gas turbines | The same basin |
| 4 | Rock salt | Chlorine, caustic soda | Salt domes in the basin |
| 4 | Cyanopyrite (copper, iron, sulfur) | Copper at scale, acid | The volcanic hills the native copper came from, farther in |
| 5 | Alumbrite (aluminium) | Aluminium | Red soil pockets on a limestone plateau |
| 5 | Fluorite | The aluminium smelter's molten bath | Veins where limestone meets granite |
| 6 | Nixite (nickel, some cobalt) | Turbine alloys | The far, cold end of the dark rock belt |
| 6–7 | Wichtite (cobalt) | Pink liquor | Small veins near the Nixite, very rare |
| 7 | Borax | Electronics, heat-proof glass | A dry lake bed on the high plateau |
| 8 | Kelainite (titanium, zircon) | Titanium airframe parts | Black sand along the coast |

The purest quartz (Era 7) is a special deposit of an old resource: white veins on the high plateau. Water, ice and air are free and not counted.

## The 34 building families

Decided. The number is the era each one first appears in.

- **Production:** crusher 1, kiln 1, shaft furnace 1, press 1, assembler 1, separator 2, foundry 2, machining center 2, steel furnace 3, rolling mill 3, reactor 4, distillation column 4, electrolysis cell 5, precision furnace 6
- **Extraction:** drill 2, pump and well 2
- **Power:** engine generator 1, boiler 2, power line 2
- **Heat:** heater 1, fan 3, heat exchanger 4, cooling tower 4, heat pump 5
- **Logistics:** belt 1, storage 1, pipe 2, tank 2, ropeway 2, railway 4
- **Control and endgame:** controls 1, field station 1, engine test stand 8, aircraft 8

Foundations, walls, roofs, doors, windows, vents, chimneys, stairs and runway paving are construction pieces, not buildings.

## Era 1 recipes

Placeholder numbers, the same ones the PC project uses (`Data/recipes.json` in github.com/NuclearPlane787/above-ambient, on `main` once spec 003a is merged; that file still says hematite where this brief says Rubiginite). Amounts are per batch, rounded.

| Recipe | Building | In | Out | Seconds |
|---|---|---|---|---|
| Charcoal | Kiln | 100 kg timber | 25 kg charcoal | 120 |
| Bricks | Kiln | 30 kg clay | 9 bricks | 300 |
| Quicklime | Kiln | 50 kg limestone | 30 kg quicklime | 180 |
| Crushed ore | Crusher | 50 kg Rubiginite | 50 kg crushed ore | 20 |
| Iron bloom | Bloomery (shaft furnace) | 40 kg crushed ore, 20 kg charcoal | 1 bloom, 16 kg slag | 240 |
| Wrought iron | Press | 1 bloom | 2 bars, 2 kg slag | 30 |
| Plate and rod | Press | 1 bar | 1 plate, 5 rods | 20 |
| Soft copper | Kiln | 20 kg native copper | 4 pieces | 90 |
| Copper wire | Press | 1 soft copper | 5 wire | 20 |
| Frame | Assembler | 2 plates, 4 rods | 1 frame | 30 |
| Coil | Assembler | 3 wire, 1 plate | 1 coil | 30 |

Later eras have no recipe numbers yet. For the mockup, simple rates are enough.

## Liquor combinations

Proposed, and only relevant from Era 4. The row is the liquor you use most of, the column the one you add a little of. Each cell gives the ratio, what comes out, and the era.

| Mostly | + orange (iron) | + blue (copper) | + green (nickel) | + pink (cobalt) |
|---|---|---|---|---|
| **Orange** | – | 5:1 zinc, 4 | 6:1 tin, 6 | 8:1 germanium, 7, optional |
| **Blue** | 4:1 molybdenum, 4 | – | 3:1 rhenium, 6 | 5:1 gold and silver, 7, optional |
| **Green** | 3:1 battery nickel, 6 | 2:1 platinum metals, 6 | – | 4:1 separates nickel from cobalt, 7 |
| **Pink** | 2:1 lithium, 7, optional | 3:1 niobium, 7, optional | 4:1 tungsten, 7, optional | – |

Yield peaks at the ratio and falls off around it, and temperature shifts the peak. The output never exceeds what the two liquors contained.

## Heat in the mockup

Give each enclosed room **one air temperature** and use real building physics. These rules are the lead's hand model. The next PC spec builds the same idea in Unreal, so what you learn here carries over.

**Rules**
- A room is any space fully closed in by walls, floor and roof. Outside air is always at the outdoor temperature.
- Heat lost through a wall or roof = U × area × (inside − outside), with U = 1 / (0.13 + thickness / conductivity + 0.04). A floor on the ground uses U = 0.3.
- An open door of area A and height H lets 0.2 × A × √(9.81 × H × ΔT / T) m³ of air per second through in each direction.
- A low opening and a high one, h metres apart, make a draught of 0.6 × A₁A₂ / √(A₁² + A₂²) × √(2 × 9.81 × h × ΔT / T) m³ per second.
- Air carries 1,005 J per kg per °C away with it, and weighs 353 / T kg per m³ (T in kelvin).
- **Speed:** heat runs on the game clock. Use real heat capacities divided by 36, because a 24-hour day passes in 40 minutes. This is the one number to tune if rooms react too slowly or too fast.

| Wall | Thickness | Conductivity (W/m·K) | U (W/m²·K) | Heat it stores (kJ/m²·K, before ÷ 36) |
|---|---|---|---|---|
| Brick | 240 mm | 0.70 | 1.95 | 363 |
| Timber plank | 50 mm | 0.13 | 1.80 | 40 |
| Sheet steel | 2 mm | 50 | 5.88 | 7.7 |
| Insulated panel | 100 mm | 0.04 | 0.37 | 8.4 |

**Heat given to the room while running (starting values):** stove 10 kW, kiln 20 kW, bloomery 60 kW, press 8 kW, crusher 5 kW, assembler 2 kW.

**Machines against room temperature:** slower above 70 °C, stopped at 90 °C, back on below 50 °C. Slower below −5 °C, stopped at −20 °C, back on above −15 °C. Kilns and furnaces ignore the cold and stand up to 1,500 °C or more.

**Results to test your code against** (settled temperatures, −20 °C outside)

| Case | Shut | Open |
|---|---|---|
| Hut, 6 × 6 × 4 m inside, one stove, brick | +17 °C | −8 °C with a 1 × 2 m door open |
| The same hut in timber | +20 °C | −7 °C |
| The same hut in sheet steel | −7 °C | −12 °C |
| The same hut in insulated panel | +146 °C, far too hot | −5 °C |
| Brick workshop, 12 × 12 × 6 m inside, one bloomery | +48 °C, safe all night | −4 °C with the door and a 2 m² roof vent (5 m higher) open |
| The same workshop, two bloomeries | +116 °C, so the presses stop | +7 °C with the same door and vent |

The last two rows are the game's arc in one building: one furnace keeps the workshop alive, a second one stops it, and a vent fixes it.

**The first night, over time.** The same hut, with one stove lit at 17:00 and the outdoor curve from "Climate to start from". Each wall is split into about ten layers. Aim to land within 2 °C.

| Hut | 18:00 | 22:00 | 05:00 |
|---|---|---|---|
| Timber | +18 °C | +28 °C | +22 °C |
| Brick | +9 °C | +15 °C | +18 °C |
| Sheet steel | +6 °C | 0 °C | −7 °C |
| Brick, door open | +3 °C | +1 °C | −5 °C |

So timber warms fast and then follows the night down, brick keeps warming until morning, and steel gives almost nothing. In a brick workshop that has settled on one bloomery, lighting a second one passes 90 °C after about 8 real minutes.

## The map

All of this section is proposed, and changing it is what the mockup is for.

**The places the campaign needs.** They can share a region or be split up.

| Place | Eras | What it must offer | Heat character |
|---|---|---|---|
| Start valley | 1–2 | The field station beside a frozen lake, a 60 × 60 m flat pad, and all five Era 1 resources. Coal, quartz sand and Helkite up the slopes | Sheltered. Cold air pools on the floor at night |
| Steelworks flat | 3 | 300 × 300 m of flat ground in the same valley system, near coal, Helkite and water. Mauvelite, dolomite and Xanthelite in the hills around | The valley walls hold waste heat in, which is the lesson |
| Basin | 4 | Oil, gas and salt, with Cyanopyrite in the hills beside it. 400 × 400 m flat, and a rail route from the valley | Open and windy, good for cooling towers |
| Coast or great lake | 5 | 300 × 300 m flat beside deep, cold water. Alumbrite and fluorite within reach | A cold sink all year |
| Glacier edge | 6 | Nixite, a little Wichtite, ice | The coldest place and the best sink, but hard to supply |
| High plateau | 7 | Borax and the purest quartz. 200 × 200 m flat, far from dust and heat | Thin, clean, steady cold air |
| Airfield plain | 8 | A flat strip of 3,000 × 300 m with clear approaches at both ends, at least 3 km from the steelworks. Kelainite nearby | Cold, dense air helps takeoff; icing and crosswinds hurt it |

**Principles**
- Every entry under "What the player rethinks" in the era table needs a place on the map to move to.
- Nothing is fenced off. A player can walk anywhere early; what they lack is a way to haul things from there. Distance, slope and cold do the gating.
- The Early Access part is the first two places. It fits in 3 × 3 km, closed in by ridges with one pass, and works without the rest of the map.
- Every region has a landmark visible from far away, and looks different on the ground and from the air.
- Draw the large shapes by hand and let small detail be procedural (Shane's rule from Flight Sim). Rivers run downhill into a lake or the sea.
- Leave one or two spots that could become other starting points later.
- The air route's far end is off the map.
- Don't base the layout on another game's map.

**Size and distance**
- 8,064 m square: 2,017 × 2,017 height samples, 4 m apart. Unreal imports that size directly. About 1,500 m from lowest to highest.
- The player walks at 4.5 m/s and sprints at 8 m/s, as in the PC build. Speeds to try: belt 1 m/s, ropeway 5 m/s, train 22 m/s, aircraft 70 m/s.
- Along a walkable path from the field station: Era 1 resources within 500 m, Era 2 within 1.2 km, Era 3 within 2.5 km. From Era 4 on, 3–7 km, by rail.
- Rail climbs at most 2.5% and turns no tighter than a 150 m radius.

**Climate to start from**
- The start valley runs from −20 °C at 05:00 to −4 °C at 14:00 and back, along a half cosine each way. Sunrise is at 07:30, sunset at 17:30.
- It gets 6.5 °C colder for every 1,000 m climbed.
- The coast is about 6 °C warmer, with half the day-to-night swing. The glacier edge is about 10 °C colder.
- Deep water stays between −1 and 4 °C.

**Checks the map should pass**
1. Every resource an era needs is in reach with that era's transport, at the distances above.
2. No era needs something found only in a later region.
3. Every site is flat enough at its size: under 3% slope, and under 1% for the runway.
4. A rail route within the grade limit links the valley to every later region.
5. The Era 5 power site is within 500 m of a cold sink.
6. The airfield is at least 3 km from the steelworks, with clear approaches.
7. Eras 1–3 need nothing outside the Early Access part.

## What to build, in this order

1. **The planner.** A top-down map you can edit: terrain with relief and contours; layers for regions, deposits, water, wind and temperature by hour; and routes. An era slider shows what is reachable when. A distance tool gives the travel time by each transport. The checks above run by themselves and point at what fails. It saves, and exports the files listed below.
2. **Walk it.** The same map in first person at real scale, with day and night, and rides along the ropeway, rail and air routes. The questions: do the distances feel right, and can you tell where you are without the map?
3. **Play the early eras on it, simplified.** Foundations, walls, roofs, doors, vents and machines on the 1 m grid. Production as rates, not items. Room temperatures from the model above. The commissioning tests of Eras 1–3. The questions: does the first night teach shelter, and does the second furnace teach venting?

Each step is useful alone. Once the map is good, bring it back; the rest can wait.

## Rules for this mockup

- Read `GameDump/AGENTS.md` first and follow it. Suggested id and folder: `above-ambient` and `games/above-ambient/`. Title: "Above Ambient (mockup)". Storage prefix: `gamedump:above-ambient:`.
- **Start clean. Take nothing from `games/satisfactory/`, the FICSIT Ledger or FicsitCodex:** no code, data, numbers, names, art or screen layouts. Above Ambient will be sold and its repository is public, while those are built around another company's game.
- Flight Sim already includes three.js, plus terrain, sky and water code. That is Shane's own work, so reusing it is fine.
- Use third-party assets or elevation data only if the licence allows public redistribution, and note the source.
- This brief contains the whole campaign, ending included. If the mockup gets its own GitHub repository, keep it private until Shane says otherwise.
- The lead session keeps `claude/above-ambient-baseline.md`. Don't edit it. Keep your own log in `claude/above-ambient-mockup.md`, and put proposed changes there.

## What to bring back

- **`claude/above-ambient-world.md`:** for each region, its name, what is there and why, distances and travel times, climate, landmark, and what you tried and dropped. Then anything you'd change in the eras, distances or heat numbers.
- **`world.json`:** the map as data, in the format below.
- **`height.png`:** 2,017 × 2,017, 16-bit grayscale. The first row is the north edge, the first column the west edge.
- **`map.png`:** a labelled picture of the whole world.

```json
{
  "version": 1,
  "units": "metres and degrees Celsius; x east, y north, origin at the map centre",
  "size_m": 8064,
  "height": { "file": "height.png", "samples": 2017, "spacing_m": 4, "min_m": -60, "max_m": 1440 },
  "sea_level_m": 0,
  "start": { "x": -2600, "y": 1900 },
  "regions": [
    {
      "id": "start_valley", "name": "to be named", "eras": [1, 2],
      "polygon": [[-3400, 1200], [-1900, 1200], [-1900, 2600], [-3400, 2600]],
      "climate": { "mean_c": -12, "swing_c": 8, "wind_from_deg": 270, "wind_m_s": 2 },
      "landmark": "what you see from far away", "why": "one sentence"
    }
  ],
  "water": [
    { "id": "station_lake", "kind": "lake", "surface_m": 310, "deep_water_c": 2, "polygon": [[-2500, 1700], [-2300, 1700], [-2300, 1900], [-2500, 1900]] }
  ],
  "deposits": [
    { "resource": "rubiginite", "x": -2450, "y": 2200, "radius_m": 40, "depth_m": 5, "grade": 0.7, "kind": "rich", "region": "start_valley" }
  ],
  "sites": [
    { "id": "steelworks", "era": 3, "x": -1500, "y": 1500, "flat_m": [300, 300] }
  ],
  "routes": [
    { "id": "valley_to_basin", "kind": "rail", "era": 4, "max_grade": 0.025, "points": [[-1500, 1500], [-400, 900], [600, 200]] }
  ]
}
```

The coordinates are only examples. `kind` is `lake`, `river`, `sea` or `glacier` for water; `rich` or `deep` for deposits; `ropeway`, `rail` or `air` for routes. `swing_c` is how far the temperature goes above and below the mean.
