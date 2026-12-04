# REVIEW — STARWARD SURVEY

## 1. Runtime Scale & Submission Title (Seed 1)
All signboard counts are computed at runtime from generated and catalogued arrays via `getSignboardCounts(state)` in `game/src/world.js`:
- **Star Systems (`S`)**: `24`
- **Planets (`P`)**: `156` (5–8 per system; target 140–180)
- **Sites (`T`)**: `620` (3–5 per planet; target 550–750)
- **Discoveries (`D`)**: `128` unique entries in `DISCOVERIES` (≥ 120)
- **Medals (`M`)**: `60` definitions in `MEDALS` (== 60)
- **Upgrades**: `12` in `UPGRADES` (≥ 12)
- **Events**: `26` in `EVENTS` (≥ 24)
- **Planet Types**: `14` in `PLANET_TYPES` (≥ 12)
- **Site Kinds**: `18` in `SITE_KINDS` (≥ 16)

Runtime submission title (`getSubmissionTitle()`):
> `STARWARD SURVEY: A discovery pays for the next jump — 24 star systems / 156 planets / 620 sites / 128 discoveries / 60 medals`

---

## 2. Verification & Test Numbers
Smoke test method: **Node test suite (`node tests/run-tests.mjs`) + syntax verification (`node --check` on all 11 `game/src/*.js` modules)**; skipped launching `node serve.ts`.

- **Syntax check (`node --check game/src/*.js`)**: `11 / 11` modules passed (exit code `0`).
- **Node test suite (`node tests/run-tests.mjs`)**: **`121,950` assertions passed, `0` failed**.
  - **Data & Scale Integrity (seeds 1..10)**: verified 24 connected systems, unique system/discovery names, 140–180 planets, 550–750 sites, 60 medals, 12 upgrades, 26 events, and zero `Math.random` / `Date.now` usage across `game/src/*.js`.
  - **Autopilot Expedition & Fuel Audit (seed 1)**: `15` discoveries, `6` jumps, `9` sols, `+256` cumulative discovery fuel awarded; exact fuel accounting equation balance delta = **`1.71e-12`** (`< 1e-4` tolerance).
  - **Hook Audit (seed 1)**: `rawDiscoveryFuel = 256 > 0`, cumulative discovery fuel ≥ minimum jump cost (`14`), and verified jumps were funded after earning discovery fuel.
  - **Determinism Hashes (seed 1 scripted expedition run twice)**:
    - Run 1 (`hash1`): `6c76dd6e`
    - Run 2 (`hash2`): `6c76dd6e`
    - Result: **Exact match (`6c76dd6e === 6c76dd6e`)**.
  - **Shot Staging Verification (`stageShot` for all 4 scenes, seed 1)**:
    - `cover`: `TITLE` screen staged cleanly.
    - `discovery`: `PLAY` screen, active banner for `THE SINGING ARCHIVE` (`+22` fuel), `6` discovery log entries, KESTREL + `JACKDAW` + `2` escort drones + `VOID RIFT` + `SOLAR STORM FRONT` all inside camera bounds.
    - `depth`: `ROUTE` screen, `3` route options (`DIRECT`, `SLINGSHOT`, `LONG WAY`), `13` unique discoveries found, `2+` upgrades installed.
    - `results`: `RESULTS` screen, Grade `S`, visited route path, `fuelHistory` discovery spikes, `3–5` deciding discoveries, and `≥ 4` medals earned.
  - **Chaos / Fuzz Test**: **`20,000` random-input steps across `20` seeds** (`1,000` steps/seed, including periodic random route jumps) — **`0` anomalies** (all positions/velocities/fuel/hull finite, non-negative, and strictly within `WORLD` bounds).

---

## 3. Dossier Build Proof
Command run: `$env:MAKEFUN_OUTPUT_DIR = 'out'; node main.ts` (followed by deleting `out/`):
- **`out/dossier.json` size**: `251,597` bytes (exit code `0`).
- **`game/` total bytes**: `161,077` bytes.
- **Dossier `text` length**: `161,831` bytes (≤ `163,840` `text_max_bytes` cap — **0 files and 0 bytes truncated**).
- **`out/` cleanup**: deleted (`Test-Path out` = `False`).

---

## 4. Bugs Found & Fixed
1. **Comment strings flagged by static determinism hygiene test**: Initial `random.js` and `render.js` comments mentioned `Math.random` / `Date.now` when stating they were absent, tripping the strict source scan in `tests/run-tests.mjs`. Reworded those comments cleanly.
2. **Dossier `text_max_bytes` truncation (`185,836` bytes initially)**: The first dossier build exceeded the `163,840`-byte source text cap by ~22 KB. Extracted a shared `txt()` helper in `game/src/render.js` and used compact row constructors in `game/src/catalogue.js` and concise formatting in `game/src/world.js`, bringing `game/` down to `161,077` bytes so every source file appears in `dossier.json` untruncated.

---

## 5. SPEC Presentation Checklist

| SPEC Requirement | Where Implemented & Visible |
|---|---|
| Verbatim hook line `"A DISCOVERY PAYS FOR THE NEXT JUMP"` | `catalogue.js` (`HOOK_LINE`); rendered on Title/Cover (`drawTitle`), System Play top bar & active banner (`drawPlay`), Star Map (`drawMap`), Route Decision (`drawRoute`), Results (`drawResults`), and `main.ts` / `game/index.html` title. |
| Hook mechanical truth (discoveries fund jumps) | `world.js` (`step` spends 0.6/s thrust & 2/scan; `grantDiscovery` awards +8/+14/+22/+36 fuel; `jumpToSystem` deducts 14–40 route fuel). Audited in `tests/run-tests.mjs`. |
| KESTREL ship silhouette & size ≥15% height (`110px+`, ~`180–230px` in play) | `render.js` (`drawKestrel`: dart fuselage with encircling golden-cyan ring-sail, twin plumes, drift streaks; ~`204px` long at `scale=1.0` in play, ~`269px` at `scale=1.32` on cover). |
| Captain AOI HOSHINO + MIRA AI + JACKDAW rivalry | `world.js` (`captainName`, `miraBubble`, `rivalry`), `ai.js` (`JACKDAW_TAUNTS`, EMP knockback & rivalry scoring), `render.js` (title crew plaque, play HUD rivalry score, MIRA speech bubble, JACKDAW taunt bubble). |
| **Shot 1 (`1-cover.jpg`, `?shot=cover&seed=1`)** | `shots.js` (`stageShot('cover')`) + `render.js` (`drawTitle`): full 24-system connected star map + nebula backdrop, huge KESTREL flying toward large ringed planet, crew plaque, ≥40px hook headline, and runtime computed scale signboard. |
| **Shot 2 (`2-discovery.jpg`, `?shot=discovery&seed=1`)** | `shots.js` (`stageShot('discovery')`) + `render.js` (`drawPlay`): large KESTREL with active scan cone illuminating ringed planet, huge banner `"DISCOVERY PAYS THE JUMP: +22 FUEL — THE SINGING ARCHIVE"`, glowing fuel refill readout, MIRA speech bubble, right-side Discovery Log (6 entries), AND labelled `SOLAR STORM FRONT`, `JACKDAW [ACE]`, `CORSAIR DRONE-1`, `CORSAIR DRONE-2`, and `VOID RIFT` all in-frame. |
| **Shot 3 (`3-depth.jpg`, `?shot=depth&seed=1`)** | `shots.js` (`stageShot('depth')`) + `render.js` (`drawRoute`): zoomed Star Map with 3 curved priced lanes (`DIRECT`, `SLINGSHOT`, `LONG WAY`), clickable route cards, Discovery Catalogue (rarity counts + found discoveries grid), Upgrades Owned, and Expedition Log. |
| **Shot 4 (`4-results.jpg`, `?shot=results&seed=1`)** | `shots.js` (`stageShot('results')`) + `render.js` (`drawResults`): Route Graph mini-map with numbered visited path, Fuel-over-Sols line graph with amber `◆` discovery refuel spikes, 3–5 Deciding Discoveries with impacts, Medals Earned badges, final counts, big letter `GRADE` (`S`/`A`/`B`/`C`) badge, MIRA verdict, and Expedition Log. |
| Real runtime-computed counts (`S/P/T/D/M`) | `world.js` (`getSignboardCounts`, `getSubmissionTitle`), rendered in `drawTitle`, `drawMap`, `drawResults`, and verified across 10 seeds in `tests/run-tests.mjs`. |

---

## 6. Fix round 1

Resolved the 4 visual defects identified in screenshot review of the `discovery` scene and shared canvas drawing helpers (`game/src/render.js`, `game/src/shots.js`), without altering any counts, names, or game balance:

1. **Banner & Variable Headline Fit-Guard (`game/src/render.js`)**: Lowered `fitText` step to `1px` and added `fitTxt` (measuring text, shrinking font size to fit, and passing `maxWidth` to `fillText`). Applied to the discovery banner headline (`maxWidth = 1196`, `42px → 18px` min, vertically centered at `y = 40`) and subline, non-banner play prompt, title hook/scale lines, star map / route decision / results report headlines, button labels, upgrade badges, and scan/sample prompts so no variable-length discovery or system name can clip off the `1280px` frame.
2. **Word-Boundary Text Wrapping (`game/src/render.js`)**: Added `wrapText(ctx, text, maxWidth, font)` that wraps strictly on word boundaries (never splitting a word mid-word; words wider than a line stay whole on their own line). Replaced the fixed-index `.slice(0, 58)` / `.slice(58, 116)` split in MIRA's speech bubble (with auto-sizing bubble height for 3+ line messages), applied `wrapText` to JACKDAW/drone taunt bubbles, and applied `wrapText` to the results screen MIRA verdict line.
3. **Unobstructed JACKDAW Taunt Bubble (`game/src/shots.js`, `game/src/render.js`)**: Moved `JACKDAW` in `stageShot('discovery')` out from behind the top-left HUD (`(245, 255)`) to open upper-mid space `(480, 212)` so JACKDAW, its `JACKDAW [ACE]` tag, and its taunt bubble sit clear of the HUD, banner, planet, and discovery log. Separated `drawDroneTaunt` from `drawDrone` and rendered taunt bubbles after the HUD with automatic HUD/log collision avoidance for live gameplay too.
4. **Unmistakable Solar Storm Front & Void Rift (`game/src/render.js`, `game/src/shots.js`)**:
   - Upgraded `drawStormFront` to a broad diagonal translucent coronal band (`STORM_SKEW = 115`) sweeping the left edge of the frame (`camX + 115`, `width = 230`) with a bright leading plasma front and diagonal coronal arcs, plus a dedicated `drawStormTag` rendered after the HUD at `(52..210, 310..332)` — cleanly below the top-left HUD panel (`y: 108..294`) and above `CORSAIR DRONE-1` (`(195, 435)`).
   - Upgraded `drawVoidRift` with an outer violet aura, dashed gravity ring, 4 rotating logarithmic spiral vortex arms, counter-rotating accretion arcs, and luminous event-horizon rim. Repositioned the staged Void Rift to `(848, 582)` in the clear lower-right pocket (between the planet, MIRA's bubble, and the discovery log) with `drawVoidRiftTag` placing `"VOID RIFT"` at `(800..896, 654..674)` completely inside the frame and unobstructed. Kept `JACKDAW [ACE]`, `CORSAIR DRONE-1`, and `CORSAIR DRONE-2` labelled as before (nudging `CORSAIR DRONE-2` to `(465, 552)` for clean clearance above MIRA's bubble).

### Verification Numbers (Fix round 1)
- **Syntax check (`node --check game/src/*.js`)**: `11 / 11` modules passed (exit code `0`).
- **Node test suite (`node tests/run-tests.mjs`)**: **`121,950` assertions passed, `0` failed**.
- **Runtime Scale (seed 1, unchanged)**: `24` systems / `156` planets / `620` sites / `128` discoveries / `60` medals / `12` upgrades / `26` events.
- **Determinism Hash (seed 1, unchanged)**: `6c76dd6e === 6c76dd6e` (simulation logic untouched).
- **Fuzz Test**: `20,000` steps across `20` seeds, `0` anomalies.
- **Dossier Build Proof (`$env:MAKEFUN_OUTPUT_DIR = 'out'; node main.ts`, then `out/` deleted)**:
  - **`out/dossier.json` size**: `248,842` bytes (exit code `0`).
  - **`game/` total bytes**: `158,627` bytes.
  - **Dossier `text` length**: `159,467` bytes (≤ `163,840` `text_max_bytes` cap — **0 files and 0 bytes truncated**).
  - **`out/` cleanup**: deleted (`Test-Path out` = `False`).
