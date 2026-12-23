// Every fixed number of the planner. Node and the browser both import this file.
export const SIZE_M = 8064, HALF_M = 4032, SPACING_M = 4, SAMPLES = 2017;
export const MIN_M = -60, MAX_M = 1440, SEA_LEVEL_M = 0;

// The limits the checks use (game brief, v0.1.0 brief). The planner shows them.
export const LIMITS = {
  walk_max_slope_deg: 35,       // steepest ground a player walks
  wade_depth_m: 1.2,            // deeper unfrozen water than this stops a walker
  reach_m: { 1: [0, 500], 2: [0, 1200], 3: [0, 2500], 4: [3000, 7000], 5: [3000, 7000], 6: [3000, 7000], 7: [3000, 7000], 8: [3000, 7000] },
  site_max_slope: 0.03,         // between neighbouring samples inside a site
  runway_max_slope: 0.01,
  rail_max_grade: 0.025,
  rail_min_radius_m: 150,
  rail_cut_fill_m: 6,           // no limit where the track bridges water
  ropeway_max_m: 1500,          // horizontal length
  ropeway_regions: ['plateau', 'glacier'],  // the only regions a ropeway may finish the trip to
  cold_sink_m: 500,             // Era 5 power site to deep water
  deep_water_m: 8,              // water at least this deep is a cold sink
  airfield_from_steelworks_m: 3000,
  approach_slope: 1 / 33, approach_length_m: 2500,
  early_access_m: 3000,         // side of the Early Access square
  // v0.2.0: what makes it a good world, not only a playable one (briefs/V0-2-0.md, part 1)
  places: { apart_m: 250, least: { 1: 4, 2: 4, 3: 4, 4: 3, 5: 3, 6: 2, 7: 2, 8: 2 } },   // separate places for each resource, by its era
  empty: { far_m: 1000, most_far: 0.15, median_m: 500 },                                 // dry land beyond far_m of every deposit; half of it is nearer than median_m
  hub: { square_m: 400, spots: 150, seeds: [2026, 7, 99], most: 0.3 },                   // share of all walks that pass the busiest square outside the start
  choice: { eras: [4, 5, 6], sites: 2, walk_m: 8000 },
  // how much heat water can take: lake when 5 C warmer, river for each cubic metre a second, a glacier the ice it brings down
  sink: { reach_m: 1500, lake_w_m2: 200, river_mw_per_m3s: 21, glacier_m_per_year: 50, load_mw: { 4: 40, 5: 200 } },   // load_mw: PLACEHOLDERS, nobody knows an era's heat yet
  border: { most_c: 5, per_m: 100 },                                                     // no sudden borders, except across a cliff or a glacier's edge
};
export const SPEEDS_M_S = { walk: 4.5, sprint: 8, belt: 1, ropeway: 5, train: 22, aircraft: 70 };
export const LAPSE_C_PER_M = 6.5 / 1000;
export const CLIMATE_BLEND_M = 120;  // how softly region climates blend into each other

// geology: the kinds of ground (layout.geology[].kind) a deposit may sit in. near_water: it must also be within 150 m
// of a lake, river or the sea.
export const RESOURCES = {
  timber:     { era: 1, name: 'Timber', colour: '#3f7d46', geology: ['forest'] },
  clay:       { era: 1, name: 'Clay', colour: '#b98a68', geology: ['alluvium'], near_water: true },
  limestone:  { era: 1, name: 'Limestone', colour: '#e8e2cf', geology: ['limestone'] },
  copper:     { era: 1, name: 'Native copper', colour: '#3fb39a', geology: ['volcanic'] },
  rubiginite: { era: 1, name: 'Rubiginite', colour: '#b5432a', geology: ['iron_hill'] },
  coal:       { era: 2, name: 'Coal', colour: '#23252b', geology: ['coal_measures'] },
  sand:       { era: 2, name: 'Quartz sand', colour: '#efd58a', geology: ['alluvium'], near_water: true },
  helkite:    { era: 2, name: 'Helkite', colour: '#5a6079', geology: ['iron_hill'] },
  mauvelite:  { era: 3, name: 'Mauvelite', colour: '#a878b8', geology: ['old_seabed'] },
  dolomite:   { era: 3, name: 'Dolomite', colour: '#d9bfa8', geology: ['limestone'] },
  xanthelite: { era: 3, name: 'Xanthelite', colour: '#c9b52c', geology: ['dark_belt'] },
  oil:        { era: 4, name: 'Crude oil', colour: '#4a3527', geology: ['basin_beds'] },
  gas:        { era: 4, name: 'Natural gas', colour: '#7fb4d8', geology: ['basin_beds'] },
  salt:       { era: 4, name: 'Rock salt', colour: '#f6eef0', geology: ['salt_dome'] },
  cyanopyrite:{ era: 4, name: 'Cyanopyrite', colour: '#4d6fd0', geology: ['volcanic'] },
  alumbrite:  { era: 5, name: 'Alumbrite', colour: '#d9683c', geology: ['red_soil'] },
  fluorite:   { era: 5, name: 'Fluorite', colour: '#8f6fe0', geology: ['limestone_granite_contact'] },
  nixite:     { era: 6, name: 'Nixite', colour: '#7f9c4f', geology: ['dark_belt'] },
  wichtite:   { era: 6, name: 'Wichtite', colour: '#e07fa8', geology: ['dark_belt'] },
  borax:      { era: 7, name: 'Borax', colour: '#ffffff', geology: ['dry_lake'] },
  pure_quartz:{ era: 7, name: 'Purest quartz', colour: '#d9f1ff', geology: ['quartz_veins'] },
  kelainite:  { era: 8, name: 'Kelainite', colour: '#33343c', geology: ['black_sand'], near_water: true },
};
// The sites every layout must have. flat_m is [along, across].
export const REQUIRED_SITES = {
  station:    { era: 1, flat_m: [60, 60], name: 'Field station' },
  steelworks: { era: 3, flat_m: [300, 300], name: 'Steelworks flat' },
  refinery:   { era: 4, flat_m: [400, 400], name: 'Chemical works' },
  power:      { era: 5, flat_m: [300, 300], name: 'Power site' },
  icehead:    { era: 6, flat_m: [100, 100], name: 'Ice station' },   // no size in the brief; ours
  cleanroom:  { era: 7, flat_m: [200, 200], name: 'Cleanroom' },
  runway:     { era: 8, flat_m: [3000, 300], name: 'Runway' },
};
// Region ids every layout has, with the site each one's climate is quoted at.
export const REGION_MAIN_SITE = { valley: 'station', basin: 'refinery', coast: 'power', glacier: 'icehead', plateau: 'cleanroom', airfield: 'runway' };
export const MAP_VERSION = '0.3.0';                             // goes with a working copy, so that one of an older map can be told apart: raise it whenever a shipped layout changes
export const ERA_NAMES = ['', 'Ignition', 'Mechanisation', 'Heavy industry', 'Chemical engineering', 'Electrification', 'Turbines and heat recovery', 'Precision industry', 'Aerospace'];
