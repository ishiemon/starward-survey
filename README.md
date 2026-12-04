# STARWARD SURVEY: A discovery pays for the next jump — 24 star systems / 156 planets / 620 sites / 128 discoveries / 60 medals

An original, offline 2D space exploration game for make.fun's "Make the best space exploration game" bounty.

Fly the survey ship **KESTREL** with Captain Aoi Hoshino and navigator AI **MIRA**. Thrust, scanning and jumping all burn fuel — and every discovery pays fuel back, the rarer the find the bigger the refill. Chart all 24 star systems, outfly the pirate ace **JACKDAW**, ride out solar storm fronts and void rifts, and let your discoveries (ion sails, deep scanners, storm aegises…) change how far you can go next.

## Play

Serve `game/` with any static server, e.g. `node serve.ts`, then open http://localhost:8080 in desktop Chrome. No network, no build step, all art drawn in code, sound synthesized with WebAudio.

Controls: WASD / arrow keys thrust (with drift), Space scans a nearby planet, E samples a site, Tab opens the star map / jump, 1/2/3 pick a jump route, P pause, M mute. Mouse works on menus, the star map and route cards.

## Layout

- `main.ts` — hand-in program: copies `game/` and `screenshots/` to the output and writes `dossier.json`
- `game/` — the playable game (static files, ES modules under `game/src/`, one job per file)
- `screenshots/` — four real renders of the game (cover, discovery, route depth, expedition report)
- `tests/` — Node test suite for the pure simulation (scale, fuel audit, determinism, fuzz)
