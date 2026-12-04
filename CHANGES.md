# CHANGES — STARWARD SURVEY

File-by-file summary of all files created, replaced, or updated for the **STARWARD SURVEY** competition entry.

## Root Files
- [main.ts](main.ts): Edited ONLY the top header comment in two steps (first retitled for STARWARD SURVEY, then refined with the runtime-verified submission title and exact controls). All dossier packaging logic, `caps`, and refusal helpers remain unchanged.
- [shots.json](shots.json): Updated to SPEC.md's 4 deterministic screenshot scenes (`1-cover.jpg ?shot=cover&seed=1`, `2-discovery.jpg ?shot=discovery&seed=1`, `3-depth.jpg ?shot=depth&seed=1`, `4-results.jpg ?shot=results&seed=1`).
- [CHANGES.md](CHANGES.md): This file-by-file inventory of what was built.
- [REVIEW.md](REVIEW.md): Self-review with test numbers, determinism hashes, fuzz results, dossier build proof, and SPEC presentation checklist.

## Game (`game/`) — Original Implementation Replacing Starter
- [game/index.html](game/index.html): Offline HTML5 shell with `1280×720` aspect-preserving `<canvas id="game">` (`tabindex="0"`, `:focus-visible` indicator, descriptive `aria-label`) and a `<p id="status" role="status" aria-live="polite">` live region inside a `<main>` landmark.
- [game/src/config.js](game/src/config.js): Logical canvas (`1280×720`), system world (`4200×2800`), `1/60` fixed step, `SCREENS` constants, `SHIP` thrust/drift/scan/sample/fuel/hull tuning, `HAZARDS` tuning, rarity fuel values (`8/14/22/36`), route metadata, and color palette.
- [game/src/random.js](game/src/random.js): Seeded Mulberry32 PRNG (`createRandom`, `normalizeSeed`) and deterministic 32-bit FNV-1a string hash (`fnv1a`).
- [game/src/names.js](game/src/names.js): Procedural star system name generator (`generateSystemNames` guaranteeing 24 unique names), Roman numeral planet naming (`planetName`), and planetary site naming (`generateSiteName`).
- [game/src/catalogue.js](game/src/catalogue.js): Data tables for `HOOK_LINE`, 9 `STAR_TYPES`, 14 `PLANET_TYPES`, 18 `SITE_KINDS`, 12 `UPGRADES`, 128 unique `DISCOVERIES` (including `THE SINGING ARCHIVE`, 12 upgrade discoveries, and 18 hull-repair discoveries), 26 `EVENTS`, and 60 `MEDALS`.
- [game/src/ai.js](game/src/ai.js): Solar storm front sweeping & drain (`updateStorm`), void rift gravity pull & core damage (`updateRifts`), pirate drone pursuit & `JACKDAW` ace taunts/EMP knockback/rivalry tracking (`updateDrones`), and deterministic autopilot (`chooseAutopilotControls`).
- [game/src/world.js](game/src/world.js): Pure, DOM-free simulation engine (`createWorld`, `computeStateHash`, `getSignboardCounts`, `getSubmissionTitle`, `evaluateMedals`) generating 24 connected star systems, 140–180 planets, and 550–750 sites; simulating thrust/drift, fuel/hull accounting, planet scanning, site sampling, 3-lane route jumping, discoveries, upgrades, medals, expedition log, and report grading.
- [game/src/shots.js](game/src/shots.js): Deterministic photo-mode scene staging (`stageShot`) for `cover`, `discovery`, `depth`, and `results` using real autopilot runs and `world` APIs.
- [game/src/input.js](game/src/input.js): Keyboard (`WASD`/Arrows, `Space`, `E`, `Tab`/`J`, `1/2/3`, `P`, `M`, `Enter`, `Escape`) and pointer input mapped to logical `1280×720` coordinates.
- [game/src/audio.js](game/src/audio.js): Procedural WebAudio synthesizer (thrust hum, scan ping, rarity-tiered discovery chimes, jump whoosh, hit thud, UI click, `M` mute toggle) with zero external audio files.
- [game/src/render.js](game/src/render.js): Full `1280×720` Canvas 2D renderer drawing seeded starfields/nebulae, the large dart-with-ring-sail `KESTREL`, 14 planet styles with rings/bands/craters/orbital sites, `JACKDAW` + escort drones, solar storm fronts, void rifts, asteroids, scan cones, MIRA speech bubbles, discovery banners, expedition log panels, route graphs, and fuel-over-sols spike charts across Title, Play, Star Map, Route Decision, Results, and Paused screens.
- [game/src/main.js](game/src/main.js): Fixed-timestep `1/60s` game loop, `?seed=` / `?shot=` query handling (`window.__shotReady` after 2 frames), screen state machine, WebAudio triggers, `visibilitychange` auto-pause, and accessible status announcements.

## Tests (`tests/`)
- [tests/run-tests.mjs](tests/run-tests.mjs): Node test runner verifying static determinism hygiene, data/scale integrity across 10 seeds, autopilot expedition & exact fuel accounting audit, hook audit, seed-1 determinism hashing, all 4 staged `?shot=` scenes, and a 20,000-step multi-seed fuzz test.

## Unchanged Starter Files
- `LICENSE`, `serve.ts`, `vendor/makefun-game.ts`, and `screenshots/` were left untouched as required.

## Fix Round 1 (Visual & Layout Fixes)
- [game/src/render.js](game/src/render.js):
  - Added `fitTxt` (1px-step `fitText` + `fillText` `maxWidth` guard) and applied it to the discovery banner headline/subline, non-banner bar, title hook/scale lines, star map / route decision / results headers, button labels, upgrade pills, and scan/sample prompts so variable-length discovery and system names never overflow the `1280px` frame.
  - Added `wrapText` (word-boundary wrapping; whole words are never split mid-word) and applied it to MIRA speech bubbles (replacing fixed `.slice(0, 58)` splits), JACKDAW/drone taunt bubbles, and the results verdict line.
  - Split `drawDroneTaunt` out of `drawDrone` and drew taunt bubbles after the HUD with automatic HUD/discovery-log collision avoidance.
  - Upgraded `drawStormFront` to a broad diagonal translucent coronal band with leading shock edge and coronal arcs, plus `drawStormTag` positioned cleanly clear of the top-left HUD and discovery log.
  - Upgraded `drawVoidRift` with 4 rotating spiral vortex arms, glowing accretion rings, and luminous singularity rim, plus `drawVoidRiftTag` guarded against HUD/MIRA-bubble/log overlap.
  - Deduplicated shared canvas helpers (`circ`, `poly`, `fu`, `fm`) to keep `game/` comfortably within the `163,840`-byte dossier text cap with zero truncation.
- [game/src/shots.js](game/src/shots.js):
  - Updated `stageShot('discovery')` positions so `JACKDAW` (`(480, 212)`) and its taunt bubble are completely clear of the top-left HUD, `SOLAR STORM FRONT` sweeps visibly along the left edge (`camX + 115`, `width = 230`), `VOID RIFT` (`(848, 582)`) and its tag sit unobstructed in the open lower-right pocket, and `CORSAIR DRONE-1` / `CORSAIR DRONE-2` remain clearly spaced and labelled.
- [REVIEW.md](REVIEW.md): Appended the "Fix round 1" section with updated test, determinism, and dossier build proof numbers.
