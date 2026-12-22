# Above Ambient (mockup): updates

## v0.1.0 · 2026-12-22 · The world planner and the first world map

- A browser planner for the game's world: a map with layers for height, slope, geology, regions, temperature by the hour and wind, and a 3D view.
- A generator that builds the 8 × 8 km land from a drawn layout, the same every time.
- Three layouts to compare. The great lake is the chosen one; One river and The divide stay as rough drafts.
- Live checks for walking distance, the order of the eras, flat ground, railway grades and curves, cold water, the runway, the Early Access square, deposits and rivers.
- Editing with undo, named saves, import and export.
- The chosen world finished: six regions with names, landmarks, sites, deposits, railways and ropeways, described in `world/WORLD.md`.
- Exports for the PC game: `world/export/world.json`, a 16-bit `height.png` and a labelled `map.png`.
