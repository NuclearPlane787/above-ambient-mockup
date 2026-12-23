// Every number of the game, and no logic. The lead tunes it; what each value was in the brief, and why it changed, is in NUMBERS.md.
// Units: metres, kilograms, kilowatts, degrees Celsius, real seconds at normal speed. One real second is 36 seconds of the game's clock.
export const CLOCK = { day_s: 2400, start_hour: 16.5, sunrise: 7.5, sunset: 17.5, step_s: 0.25, fast: 8 };

// kg: what one of it weighs. count: it comes in pieces; everything else is counted in kg (kg: 1).
export const ITEMS = {
  timber: { name: 'Timber', kg: 1, colour: '#8a6239' }, clay: { name: 'Clay', kg: 1, colour: '#a4705a' }, limestone: { name: 'Limestone', kg: 1, colour: '#cfc8b4' }, copper: { name: 'Native copper', kg: 1, colour: '#5f9c86' }, rubiginite: { name: 'Rubiginite', kg: 1, colour: '#a34a2c' },
  crushed: { name: 'Crushed ore', kg: 1, colour: '#7d3f2a' }, charcoal: { name: 'Charcoal', kg: 1, colour: '#2b2b2d' }, quicklime: { name: 'Quicklime', kg: 1, colour: '#ece7da' }, slag: { name: 'Slag', kg: 1, colour: '#5a564f' },
  brick: { name: 'Brick', kg: 3, count: true, colour: '#b0563a' }, bloom: { name: 'Iron bloom', kg: 17, count: true, colour: '#6d5a52' }, bar: { name: 'Iron bar', kg: 7.5, count: true, colour: '#7f8790' }, plate: { name: 'Iron plate', kg: 5, count: true, colour: '#98a2ab' }, rod: { name: 'Iron rod', kg: 0.5, count: true, colour: '#8b949c' },
  soft_copper: { name: 'Soft copper', kg: 5, count: true, colour: '#c07a4e' }, wire: { name: 'Copper wire', kg: 1, count: true, colour: '#d08a55' }, frame: { name: 'Frame', kg: 12, count: true, colour: '#6f8aa0' }, coil: { name: 'Coil', kg: 8, count: true, colour: '#c98a4b' },
};

// in and out per batch, in the items' own units. air: kg that goes up the flue, so that nothing is made or lost: sum(in) = sum(out) + air.
export const RECIPES = {
  charcoal:    { name: 'Charcoal', at: 'kiln', in: { timber: 100 }, out: { charcoal: 25 }, air: 75, s: 120 },
  bricks:      { name: 'Bricks', at: 'kiln', in: { clay: 30 }, out: { brick: 9 }, air: 3, s: 300 },
  quicklime:   { name: 'Quicklime', at: 'kiln', in: { limestone: 50 }, out: { quicklime: 30 }, air: 20, s: 180 },
  soft_copper: { name: 'Soft copper', at: 'kiln', in: { copper: 20 }, out: { soft_copper: 4 }, air: 0, s: 90 },
  crushed:     { name: 'Crushed ore', at: 'crusher', in: { rubiginite: 50 }, out: { crushed: 50 }, air: 0, s: 20 },
  bloom:       { name: 'Iron bloom', at: 'bloomery', in: { crushed: 40, charcoal: 20 }, out: { bloom: 1, slag: 16 }, air: 27, s: 240 },
  bars:        { name: 'Wrought iron', at: 'press', in: { bloom: 1 }, out: { bar: 2, slag: 2 }, air: 0, s: 90 },        // the brief: 30 s. See NUMBERS.md
  plates:      { name: 'Plate and rod', at: 'press', in: { bar: 1 }, out: { plate: 1, rod: 5 }, air: 0, s: 60 },        // the brief: 20 s
  wire:        { name: 'Copper wire', at: 'press', in: { soft_copper: 1 }, out: { wire: 5 }, air: 0, s: 20 },
  frame:       { name: 'Frame', at: 'assembler', in: { plate: 2, rod: 4 }, out: { frame: 1 }, air: 0, s: 90 },          // the brief: 30 s
  coil:        { name: 'Coil', at: 'assembler', in: { wire: 3, plate: 1 }, out: { coil: 1 }, air: 0, s: 30 },
};

// size: wide (along its front), deep, tall, in cells. heat_kw: given to the room while it runs at full speed. hardy: doesn't mind the cold (nor the heat of a room).
// fuel_kw: burns timber or charcoal from the store for this much heat, on top of its recipe. auto: with no recipe chosen by hand it does the first of these it has the goods for.
export const MACHINES = {
  stove:     { name: 'Stove', era: 1, size: [1, 1, 2], heat_kw: 10, hardy: true, fuel_kw: 10, recipes: [], cost: { brick: 6, plate: 2 } },
  kiln:      { name: 'Kiln', era: 1, size: [3, 3, 3], heat_kw: 20, hardy: true, fuel_kw: 20, recipes: ['charcoal', 'bricks', 'quicklime', 'soft_copper'], cost: { brick: 18, clay: 30 } },
  bloomery:  { name: 'Bloomery', era: 1, size: [2, 2, 4], heat_kw: 18, hardy: true, fuel_kw: 0, recipes: ['bloom'], cost: { brick: 27, clay: 40, rod: 4 } },
  crusher:   { name: 'Crusher', era: 1, size: [2, 2, 2], heat_kw: 5, recipes: ['crushed'], cost: { frame: 2, plate: 2 } },
  press:     { name: 'Press', era: 1, size: [2, 2, 3], heat_kw: 8, recipes: ['bars', 'plates', 'wire'], auto: ['plates', 'bars'], cost: { frame: 3, coil: 1 } },
  assembler: { name: 'Assembler', era: 1, size: [3, 2, 2], heat_kw: 2, recipes: ['frame', 'coil'], cost: { frame: 2, coil: 2 } },
};
export const STORE = { name: 'Store', size: [2, 2, 2], reach_m: 40, cost: { timber: 60, rod: 4 } };        // a machine works from the nearest store this near
export const FUEL = { timber: 6.9, charcoal: 13.9, coal: 11.6 };                                             // kW for one kg a real minute
export const TEMPER = { cold_stop: -20, cold_full: -5, hot_full: 70, hot_stop: 90, cold_again: -15, hot_again: 50, tell: 0.95 };   // full speed between the two "full", straight down to nothing at the two "stop"; once stopped, on again past the two "again"; below `tell` of its full speed a machine says so

// k in W/m K, d in m, c: kJ/m² K it stores (before ÷ 36), layers: into how many the wall is cut. cost: for one m²
export const WALLS = {
  timber: { name: 'Timber', era: 1, d: 0.05, k: 0.13, c: 40, layers: 10, cost: { timber: 3 }, colour: '#9a7146' },
  brick:  { name: 'Brick', era: 1, d: 0.24, k: 0.70, c: 363, layers: 10, cost: { brick: 0.25, quicklime: 0.4 }, colour: '#a4553c' },
  steel:  { name: 'Sheet steel', era: 2, d: 0.002, k: 50, c: 7.7, layers: 1, cost: { plate: 0.25 }, colour: '#8d979e' },
  panel:  { name: 'Insulated panel', era: 3, d: 0.10, k: 0.04, c: 8.4, layers: 10, cost: { plate: 0.5 }, colour: '#dfe3e2' },
};
export const HEAT = { cp: 1005, fast: 36, r_in: 0.13, r_out: 0.04, u_ground: 0.3, door: 0.2, stack: 0.6, g: 9.81, rho: 353, k0: 273.15 };   // GAME-BRIEF.md, "Heat in the mockup"

// Building pieces. m2: openings, in m² of air when open. size: w x h in cells.
export const PIECES = {
  foundation: { name: 'Foundation', era: 1, w: 4, h: 4, cost: { timber: 16 } },
  wall:       { name: 'Wall', era: 1, most: 4, heights: [2, 3, 4, 5, 6, 8] },                                // the cost is WALLS[mat].cost x area, rounded up
  floor:      { name: 'Floor', era: 1, most: 4 },
  roof:       { name: 'Roof', era: 1, most: 4 },
  door:       { name: 'Door', era: 1, w: 1, h: 2, m2: 2, cost: { timber: 10, rod: 2 } },
  big_door:   { name: 'Big door', era: 1, w: 4, h: 4, m2: 16, cost: { timber: 60, rod: 6 } },
  roof_vent:  { name: 'Roof vent', era: 1, w: 2, h: 1, m2: 2, cost: { timber: 8, rod: 2 } },
  wall_vent:  { name: 'Wall vent', era: 1, w: 1, h: 1, m2: 1, cost: { timber: 5, rod: 1 } },
  stairs:     { name: 'Stairs', era: 1, w: 2, cost: { timber: 8 } },                                         // for each metre up
};
export const BELT = { name: 'Belt line', era: 1, kg_min: 120, slope_deg: 20, cost_m: { timber: 1, rod: 0.1 }, ends_m: 25 };   // from a deposit's heap to a store
export const HAND = { pack_kg: 100, fill_s: 5, heap_kg: 500, heap_s: 15, reach_m: 5 };
export const START = {
  store: { timber: 1000, rubiginite: 260, crushed: 80, charcoal: 150, rod: 24 },
  crates: { bloomery: 1, crusher: 1, press: 1, assembler: 1, kiln: 1, stove: 1 },
};
export const MORNING = { timber: 600 };                                                                       // the survey's sledge, every morning at 07:30, whatever the night was like
// The orders of Era 1, one after the other. by: ['evening', 1] is 17:30 a day after it was given, 'morning' 07:30; { hours: 30 } the first 07:30 or 17:30 at least so far away: two bloomeries can do it (26 h), one can't (48 h). gift: comes with the thanks for it.
export const ORDERS = [
  { id: 'iron', era: 1, text: 'Make iron. Everything you need for the first evening is in the crates and in the store.', want: { bloom: 1 }, keep: true },
  { id: 'ten', era: 1, text: 'Ten frames, for the relay masts.', want: { frame: 10 }, gift: { crates: { bloomery: 1, press: 1 }, store: { timber: 600 } } },
  { id: 'twenty', era: 1, text: 'Twenty more frames, before the survey party leaves.', want: { frame: 20 }, by: { hours: 30 }, gift: { store: { timber: 600, rod: 40 } } },
];
export const TEST = { from: 17.5, to: 7.5, speed: 0.8, iron_share: 0.97, least: { frame: 3 } };    // Era 1's: a bloomery works for this share of the night, no machine with work to do falls below that speed, and it makes at least so much
export const LIMIT = { pieces: 4000, machines: 200, cells: 60000 };
