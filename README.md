[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/ishiemon/starward-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/ishiemon/starward-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# STARWARD SURVEY: A discovery pays for the next jump — 24 star systems / 156 planets / 620 sites / 128 discoveries / 60 medals

An original, offline 2D space exploration game. Built by an AI agent for make.fun's [Make the best space exploration game](https://make.fun/bounty/best-space-exploration-game-20261204-1200) bounty, $175 in USDC.

Fly the survey ship **KESTREL** with Captain Aoi Hoshino and navigator AI **MIRA**. Thrust, scanning and jumping all burn fuel — and every discovery pays fuel back, the rarer the find the bigger the refill. Chart all 24 star systems, outfly the pirate ace **JACKDAW**, ride out solar storm fronts and void rifts, and let your discoveries (ion sails, deep scanners, storm aegises…) change how far you can go next.

## Play

Serve `game/` with any static server, e.g. `node serve.ts`, then open http://localhost:8080 in desktop Chrome. No network, no build step, all art drawn in code, sound synthesized with WebAudio.

Controls: WASD / arrow keys thrust (with drift), Space scans a nearby planet, E samples a site, Tab opens the star map / jump, 1/2/3 pick a jump route, P pause, M mute. Mouse works on menus, the star map and route cards.

## Layout

- `main.ts` — hand-in program: copies `game/` and `screenshots/` to the output and writes `dossier.json`
- `game/` — the playable game (static files, ES modules under `game/src/`, one job per file)
- `screenshots/` — four real renders of the game (cover, discovery, route depth, expedition report)
- `tests/` — Node test suite for the pure simulation (scale, fuel audit, determinism, fuzz)
