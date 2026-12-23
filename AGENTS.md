# Above Ambient (mockup): read this first

A small browser mockup of Above Ambient, a planned PC factory game about heat. Game Dump's thirteenth entry. GameDump's root `AGENTS.md` (the house rules) applies on top of this file.

Its first job is to **draw the real game's world map and test it**. The real game is built in Unreal elsewhere; this is not a second version of it.

## Files

| File | What |
|---|---|
| `briefs/GAME-BRIEF.md` | The game itself: what is decided, the eras, resources, heat model and export format |
| `briefs/V0-X-Y.md` | One brief per version. **Where a version's brief and `GAME-BRIEF.md` differ, the version's brief wins** |
| `briefs/formations-draft.json` | The first draft of v0.3.0's formations: names, places, sizes |
| `STATUS.md` | The log, newest first: checkpoints, evidence, decisions made in a run. Read it after any compaction |
| `Updates.md` | What each version added, newest first: `## v0.1.0 · 2026-12-22 · What changed` |
| `README.md` | How to run it, the controls, a code map |
| `world/` | The map: the chosen layout, the alternatives, and the exports |
| `tools/push.sh` | Shane's commit-and-push script |

Claude Code can't open the Games project's docs on claude.ai. A Cowork session copies `STATUS.md` and `world/WORLD.md` there.

## Versions

- **v0.1.0:** the planner (the map, its layers, the checks, the exports)
- **v0.2.0:** walk it in first person
- **v0.3.0:** one-of-a-kind formations to steer by, and the first evening of the game on it, simplified (Era 1; Eras 2 and 3 of the brief are still to come)

## Rules

- **Never run git** in GameDump, not even `git status`. The only safe read is `GIT_OPTIONAL_LOCKS=0 git log`. Shane commits, with `sh tools/push.sh vX.Y.Z`.
- **Stay in `games/above-ambient/`.** Exceptions: pictures in `Claude outputs/above-ambient/`, this game's own entry in `data/games.js` (last), and `python3 tools/build-log.py` from the GameDump root after a push.
- **Take nothing from `games/satisfactory/` or `games/ficsit-ledger/`,** and don't open them: no code, data, numbers, names, art or layouts. The wish is for that kind of variety and hand-made landmarks, never that game's map or places.
- **The repository is public.** No home paths (write `~/…`), user names, keys or tokens. Third-party assets or data only under a licence that allows redistribution, with the source noted. Add no licence file: the real game will be sold.
- **No build step, no network at runtime.** Vanilla ES modules; fonts and libraries vendored.
- **Storage keys** start with `gamedump:above-ambient:`. No service workers.
- **CPU (Shane's rule):** anything that can hold a core for more than a minute goes through `python3 games/flight-sim/tools/cpu-guard.py -- <command>` from the GameDump root (2 at once, 20 minutes, 6 GB). Use that one, don't copy it, so the count is shared.
- **Browsers:** headless and muted, never a window on Shane's screen. Stop your own by PID. Never `pkill` or `killall`: a Chrome you didn't start is Shane's.
- **Scratch** goes in `/tmp/above-ambient/`. Playwright is already in `~/Library/Caches/flight-sim/pw/` (see `games/flight-sim/tests/pw.mjs`); use it, change nothing there.
