# The numbers of Era 1, and what to change in the PC game

Every number the mockup plays with is in `numbers.js`. This file says what the brief had, what plays better, and why.

## Change these in the PC game

1. **A press and an assembler must be slow enough to matter.** With the brief's times one bloomery keeps its press busy for less than a third of the time, so machines that freeze all night catch up by the next afternoon and shelter costs nothing. Three times slower (90, 60 and 90 s instead of 30, 20 and 30) a first night in the open leaves 1 frame by 07:30 instead of 4, and 4 instead of 8 by the next afternoon. The crusher can stay as fast as it was: 1,000 kg of ore are crushed in 7 minutes either way.
2. **A bloomery gives its room 18 kW, not 60. The rest of its fire goes up its own flue.** It burns 5 kg of charcoal a minute, about 70 kW on the game's clock. If 60 of that stay in the room, the only workshop a player can afford on the first evening (8 × 8 or 10 × 10 m of timber, 4 m high because the bloomery is) passes 70 °C in the first minutes after the door shuts and settles above 100 °C: it teaches venting before shelter has paid off. With 18 kW one bloomery is right in those huts at every hour and two are too many (table below). At 20 the smallest hut already has to open its door with one; at 15 two only just pass 70 °C in the bigger one. If the PC game keeps 60 kW, it has to give the player the 12 × 12 × 6 m brick workshop first.
3. **The size of the room is the real setting.** Whatever heat a machine gives, "one is right, two are too many" is only true for some sizes of room. So the crate a player starts with (timber for a hut of up to 10 × 10 m) decides the lesson as much as any table. A hall of 12 × 12 m just carries both bloomeries: that is a fair answer too, once there is timber for it.
4. **The test has to ask for goods, not only for iron and speed.** As the brief words it, a workshop with nothing but a bloomery and a crusher passes the first night in the open: the crusher is done before the cold comes, and a machine without work isn't judged. The scripted player found it. The test now also wants 3 frames made in the night, which takes a press and an assembler that work.
5. **A deadline has to be as long for whoever comes late.** "By tomorrow evening" is 17 hours for one player and 41 for the next. Twenty frames take 26 hours with two bloomeries and 48 with one, so it's now the first morning or evening at least 30 hours away.
6. **Give the player the timber for his walls on the morning after.** Whoever fired charcoal through the night has none left when the board says what went wrong, and would carry it home for 7 minutes. The survey's sledge brings 600 kg every morning, after a good night or a bad one. With it the hut stands 2 minutes after the verdict.
7. **There are stretches of 10 to 14 minutes with nothing to decide,** once the orders are running and the store is full, and one of 26 on the third day, after the test is passed. The brief wants at most 3. Fast-forward shortens them to 2 and 3, but in the PC game this is where Era 1 needs one more thing to do.

What the air in a timber hut comes to, 4 m high, with 18 kW (the scripted player's own huts, press, crusher and assembler at work, mean over one bloom, °C):

| Hut | Bloomeries | Openings | 18:00 | 22:00 | 05:00 | 14:00 |
|---|---|---|---|---|---|---|
| 8 × 8 m | one | shut | 42 | 61 | 56 | 64 |
| 8 × 8 m | two | shut | 76 | 89 | 87 | 92 |
| 8 × 8 m | two | door open | 34 | 32 | 23 | 39 |
| 8 × 8 m | two | door and roof vent open | 13 | 8 | 0 | 16 |
| 10 × 10 m | one | shut | 29 | 42 | 36 | 45 |
| 10 × 10 m | two | shut | 61 | 80 | 77 | 82 |
| 10 × 10 m | two | door open | 29 | 29 | 20 | 35 |
| 12 × 12 m | one | shut | 21 | 30 | 24 | 33 |
| 12 × 12 m | two | shut | 45 | 70 | 66 | 72 |
| 8 × 8 m, 60 kW each | one | shut | 102 | 146 | 146 | 156 |

## Every number

Real seconds at normal speed; a day is 40 minutes. "Brief" is `GAME-BRIEF.md` with `V0-3-0.md`.

| Number | Brief | Here | Why |
|---|---|---|---|
| Bloomery, heat into the room | 60 kW | 18 kW | See 2. The heat tables are still tested with 60 and 120 kW |
| Wrought iron (press) | 30 s | 90 s | See 1 |
| Plate and rod (press) | 20 s | 60 s | See 1. Left to itself, a press makes plates before bars: the other way round, the night's blooms hold up every frame |
| Frame (assembler) | 30 s | 90 s | See 1 |
| Crushed ore, bloom, charcoal, bricks, quicklime, soft copper, wire, coil | 20, 240, 120, 300, 180, 90, 20, 30 s | the same | |
| Amounts in every recipe | | the same | What the brief leaves out goes up the flue (27 kg for a bloom, 75 kg for charcoal), so that no kilogram is made or lost |
| Stove, kiln, press, crusher, assembler | 10, 20, 8, 5, 2 kW | the same | |
| Speed against temperature | full from −5 to 70 °C, nothing at −20 and 90, on again at −15 and 50 | the same | Kilns, bloomeries and stoves mind neither. A machine says so, and stops the fast-forward, from below 95%: at 16:30 it is −5.1 °C out, and "99%, too cold" is no news |
| Walls: thickness, conductivity, what they store | table in the brief | the same | Sheet steel is one lump |
| Fuel, for one kg a real minute | charcoal 13.9 kW, timber 6.9 kW, coal 11.6 kW | the same | |
| Pack, heap, belt | 100 kg in 5 s, 500 kg in 15 s, 120 kg a minute up to 20° | the same | |
| Reach of a store | 40 m | the same | |
| What you arrive with | "ore and charcoal for about one night, timber for a small shelter" | 260 kg ore, 80 crushed, 150 kg charcoal, 24 rods, 1,000 kg timber | One bloomery burns 125 kg charcoal and 250 kg ore from arrival to 07:30, if it is lit at once |
| Timber wall, roof, floor | yours to set | 3 kg for a square metre | An 8 x 12 x 4 m hut costs 870 kg, so it can be built on the first evening, once |
| Foundation 4 x 4 m, door, big door | yours to set | 16 kg; 10 kg and 2 rods; 60 kg and 6 rods | |
| Roof vent, wall vent | yours to set | 8 kg and 2 rods; 5 kg and 1 rod | Cheap: a vent should never be a question of money |
| Brick wall | yours to set | 0.25 bricks and 0.4 kg quicklime for a square metre | |
| Belt line | "a price by the metre" | 1 kg timber and 0.1 rod | |
| Orders | ten frames, then more than one bloomery can make in time | ten, then twenty by the first 07:30 or 17:30 at least 30 hours away | See 5. The thanks for the ten is the second bloomery and a second press |
| The morning sledge | – | 600 kg timber every morning | See 6 |
| The test | iron the whole time, no machine in use below 80% | iron for 97% of the night, and 3 frames | See 4. The 3% are the seconds between two batches when a store runs low |
