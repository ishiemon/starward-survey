import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chooseAutopilotControls } from '../game/src/ai.js';
import {
  DISCOVERIES,
  EVENTS,
  HOOK_LINE,
  MEDALS,
  PLANET_TYPES,
  SITE_KINDS,
  UPGRADES,
} from '../game/src/catalogue.js';
import { CANVAS, SCREENS, SHIP, STEP, WORLD } from '../game/src/config.js';
import { createRandom } from '../game/src/random.js';
import { stageShot } from '../game/src/shots.js';
import { computeStateHash, createWorld } from '../game/src/world.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
let passedAssertions = 0;
let failedAssertions = 0;

function check(cond, msg) {
  if (cond) {
    passedAssertions += 1;
  } else {
    failedAssertions += 1;
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function isGraphConnected(systems) {
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const nb of systems[cur].neighbors) {
      if (!seen.has(nb)) {
        seen.add(nb);
        queue.push(nb);
      }
    }
  }
  return seen.size === systems.length;
}

function runScriptedAutopilotExpedition(seed) {
  const world = createWorld(seed);
  const routeOrder = ['direct', 'slingshot', 'long'];
  let jumpFuelThresholdMet = false;

  for (let leg = 0; leg < 6; leg++) {
    for (let i = 0; i < 650; i++) {
      if (world.state.ended) break;
      world.step(STEP, chooseAutopilotControls(world.state));
      if (world.state.stats.totalDiscoveries >= (leg + 1) * 2 && world.state.ship.fuel >= 42) {
        break;
      }
    }
    if (world.state.ended) break;

    const cur = world.state.systems[world.state.currentSystemId];
    const targetId = cur.neighbors.find((id) => !world.state.systems[id].visited) ?? cur.neighbors[0];
    if (targetId === undefined) break;

    const opts = world.getRouteOptions(targetId);
    const preferred = routeOrder[leg % routeOrder.length];
    const pick = opts.find((o) => o.kind === preferred && world.state.ship.fuel >= o.fuelCost)
      ?? opts.slice().sort((a, b) => a.fuelCost - b.fuelCost).find((o) => world.state.ship.fuel >= o.fuelCost);

    if (!pick) break;
    if (world.state.stats.actualDiscoveryFuel >= pick.fuelCost) {
      jumpFuelThresholdMet = true;
    }
    world.jumpToSystem(targetId, pick.kind);
  }

  for (let i = 0; i < 300 && !world.state.ended; i++) {
    world.step(STEP, chooseAutopilotControls(world.state));
  }
  return { world, jumpFuelThresholdMet };
}

console.log('=== STARWARD SURVEY TEST SUITE ===');

// 1. Catalogue & Static Hygiene Checks
check(HOOK_LINE === 'A DISCOVERY PAYS FOR THE NEXT JUMP', 'Hook line must match SPEC verbatim');
check(PLANET_TYPES.length >= 12, `PLANET_TYPES >= 12 (got ${PLANET_TYPES.length})`);
check(SITE_KINDS.length >= 16, `SITE_KINDS >= 16 (got ${SITE_KINDS.length})`);
check(UPGRADES.length >= 12, `UPGRADES >= 12 (got ${UPGRADES.length})`);
check(DISCOVERIES.length >= 120, `DISCOVERIES >= 120 (got ${DISCOVERIES.length})`);
check(new Set(DISCOVERIES.map((d) => d.name)).size === DISCOVERIES.length, 'DISCOVERIES names must be unique');
check(new Set(DISCOVERIES.map((d) => d.id)).size === DISCOVERIES.length, 'DISCOVERIES ids must be unique');
check(EVENTS.length >= 24, `EVENTS >= 24 (got ${EVENTS.length})`);
check(MEDALS.length === 60, `MEDALS === 60 (got ${MEDALS.length})`);

const srcDir = join(rootDir, 'game', 'src');
for (const fname of readdirSync(srcDir)) {
  if (!fname.endsWith('.js')) continue;
  const text = readFileSync(join(srcDir, fname), 'utf8');
  check(!text.includes('Math.random'), `${fname} must not contain Math.random`);
  check(!text.includes('Date.now'), `${fname} must not contain Date.now`);
}

// 2. Galaxy Generation & Scale Signboard Integrity (seeds 1..10)
let seed1Counts = null;
let seed1Title = '';
for (let s = 1; s <= 10; s++) {
  const w = createWorld(s);
  const st = w.state;
  const counts = w.getSignboardCounts();
  check(st.systems.length === 24, `Seed ${s}: systems == 24`);
  check(isGraphConnected(st.systems), `Seed ${s}: star map must be connected`);
  check(new Set(st.systems.map((sys) => sys.name)).size === 24, `Seed ${s}: system names unique`);
  for (const sys of st.systems) {
    check(sys.planets.length >= 5 && sys.planets.length <= 8, `Seed ${s}: planets per system 5..8`);
    for (const pl of sys.planets) {
      check(pl.sites.length >= 3 && pl.sites.length <= 5, `Seed ${s}: sites per planet 3..5`);
    }
  }
  check(counts.planets >= 140 && counts.planets <= 180, `Seed ${s}: planets total in 140..180 (got ${counts.planets})`);
  check(counts.sites >= 550 && counts.sites <= 750, `Seed ${s}: sites total in 550..750 (got ${counts.sites})`);
  check(counts.discoveries === DISCOVERIES.length, 'Signboard discoveries matches DISCOVERIES.length');
  check(counts.medals === MEDALS.length, 'Signboard medals matches MEDALS.length');

  const title = w.getSubmissionTitle();
  check(title.includes(`${counts.systems} star systems / ${counts.planets} planets / ${counts.sites} sites / ${counts.discoveries} discoveries / ${counts.medals} medals`), 'Submission title matches computed counts');
  if (s === 1) {
    seed1Counts = counts;
    seed1Title = title;
  }
}
console.log(`Scale (seed 1): ${seed1Counts.systems} systems, ${seed1Counts.planets} planets, ${seed1Counts.sites} sites, ${seed1Counts.discoveries} discoveries, ${seed1Counts.medals} medals, ${seed1Counts.upgrades} upgrades, ${seed1Counts.events} events`);
console.log(`Submission title: ${seed1Title}`);

// 3. Autopilot Expedition, Fuel Accounting & Hook Audit
const { world: autoWorld, jumpFuelThresholdMet } = runScriptedAutopilotExpedition(1);
const ast = autoWorld.state;
check(ast.stats.totalDiscoveries >= 5, `Autopilot discoveries >= 5 (got ${ast.stats.totalDiscoveries})`);
check(ast.stats.jumps >= 1, `Autopilot jumps >= 1 (got ${ast.stats.jumps})`);
check(ast.sols > 1, `Autopilot sols > 1 (got ${ast.sols})`);
check(ast.visitedSystems.length >= 2, `Autopilot visited systems >= 2 (got ${ast.visitedSystems.length})`);

const logRawSum = ast.log.reduce((acc, e) => acc + e.rawFuel, 0);
const logActualSum = ast.log.reduce((acc, e) => acc + e.actualFuel, 0);
check(Math.abs(logRawSum - ast.stats.rawDiscoveryFuel) < 1e-6, `Log raw fuel sum matches stats (${logRawSum} vs ${ast.stats.rawDiscoveryFuel})`);
check(Math.abs(logActualSum - ast.stats.actualDiscoveryFuel) < 1e-6, `Log actual fuel sum matches stats`);

const expectedFuel =
  SHIP.startFuel +
  ast.stats.actualDiscoveryFuel +
  ast.stats.eventFuelGains -
  ast.stats.fuelSpentThrust -
  ast.stats.fuelSpentScan -
  ast.stats.fuelSpentJump -
  ast.stats.fuelSpentHazard;
check(Math.abs(expectedFuel - ast.ship.fuel) < 1e-4, `Exact fuel balance audit (${expectedFuel.toFixed(4)} vs ${ast.ship.fuel.toFixed(4)})`);

check(ast.stats.rawDiscoveryFuel > 0, 'Hook audit: rawDiscoveryFuel > 0');
check(ast.stats.actualDiscoveryFuel >= 14, `Hook audit: cumulative discovery fuel >= min jump cost (got ${ast.stats.actualDiscoveryFuel})`);
check(jumpFuelThresholdMet, 'Hook audit: at least one jump occurred after earning >= jump cost from discoveries');
console.log(`Autopilot (seed 1): ${ast.stats.totalDiscoveries} discoveries, ${ast.stats.jumps} jumps, ${ast.sols} sols, +${ast.stats.rawDiscoveryFuel} discovery fuel, fuel balance delta=${Math.abs(expectedFuel - ast.ship.fuel).toExponential(2)}`);

// 4. Determinism Test (run twice from seed 1)
const runA = runScriptedAutopilotExpedition(1).world;
const runB = runScriptedAutopilotExpedition(1).world;
const hash1 = computeStateHash(runA.state);
const hash2 = computeStateHash(runB.state);
check(hash1 === hash2, `Determinism hashes must match (${hash1} vs ${hash2})`);
console.log(`Determinism seed=1 hashes: run1=${hash1}, run2=${hash2}`);

// 5. Shot Staging Checks (cover, discovery, depth, results)
const shotWorld = createWorld(1);
const coverRes = stageShot('cover', shotWorld);
check(coverRes.screen === SCREENS.TITLE, 'Shot cover uses TITLE screen');

const discRes = stageShot('discovery', shotWorld);
const dst = shotWorld.state;
const dsys = dst.systems[dst.currentSystemId];
check(discRes.screen === SCREENS.PLAY, 'Shot discovery uses PLAY screen');
check(dst.banner && dst.banner.headline.includes('DISCOVERY PAYS THE JUMP') && dst.banner.headline.includes('THE SINGING ARCHIVE'), 'Shot discovery banner shows THE SINGING ARCHIVE');
check(dst.log.length >= 5, `Shot discovery has >= 5 log entries (got ${dst.log.length})`);
const inCam = (x, y) => x >= dst.camera.x && x <= dst.camera.x + CANVAS.width && y >= dst.camera.y && y <= dst.camera.y + CANVAS.height;
check(inCam(dst.ship.x, dst.ship.y), 'Shot discovery: KESTREL inside camera');
check(dsys.drones.some((d) => d.isAce && d.name === 'JACKDAW' && inCam(d.x, d.y)), 'Shot discovery: JACKDAW in camera');
check(dsys.drones.filter((d) => !d.isAce && inCam(d.x, d.y)).length >= 2, 'Shot discovery: >= 2 pirate drones in camera');
check(dsys.rifts.some((r) => inCam(r.x, r.y)), 'Shot discovery: Void Rift in camera');
check(dsys.storm.x >= dst.camera.x - 100 && dsys.storm.x <= dst.camera.x + CANVAS.width, 'Shot discovery: Solar storm front edge in camera');

const depthRes = stageShot('depth', shotWorld);
check(depthRes.screen === SCREENS.ROUTE, 'Shot depth uses ROUTE screen');
check(shotWorld.getRouteOptions(depthRes.selectedTargetId).length === 3, 'Shot depth has 3 route options');
check(shotWorld.state.discoveredIds.length >= 8, `Shot depth has >= 8 found discoveries (got ${shotWorld.state.discoveredIds.length})`);
check(shotWorld.state.upgradesOwned.length >= 2, `Shot depth has >= 2 upgrades (got ${shotWorld.state.upgradesOwned.length})`);

const resShot = stageShot('results', shotWorld);
check(resShot.screen === SCREENS.RESULTS, 'Shot results uses RESULTS screen');
check(shotWorld.state.ended && shotWorld.state.report !== null, 'Shot results builds expedition report');
check(['S', 'A', 'B', 'C'].includes(shotWorld.state.report.grade), 'Shot results has valid letter grade');
check(shotWorld.state.visitedSystems.length >= 4, `Shot results visited >= 4 systems (got ${shotWorld.state.visitedSystems.length})`);
check(shotWorld.state.fuelHistory.some((h) => h.isDiscovery), 'Shot results fuelHistory has discovery spikes');
check(shotWorld.state.report.deciding.length >= 3 && shotWorld.state.report.deciding.length <= 5, 'Shot results has 3-5 deciding discoveries');
check(shotWorld.state.medalsEarned.length >= 4, `Shot results earned >= 4 medals (got ${shotWorld.state.medalsEarned.length})`);
console.log(`Shots verified: cover, discovery (log=${dst.log.length}), depth (disc=${shotWorld.state.discoveredIds.length}), results (grade=${shotWorld.state.report.grade})`);

// 6. Chaos / Fuzz Test: 20,000 random-input steps across 20 seeds
const fuzzSeeds = 20;
const stepsPerSeed = 1000;
let totalFuzzSteps = 0;
const fuzzRng = createRandom(20261204);

for (let sIdx = 1; sIdx <= fuzzSeeds; sIdx++) {
  const fw = createWorld(sIdx * 137);
  for (let stepIdx = 0; stepIdx < stepsPerSeed; stepIdx++) {
    totalFuzzSteps += 1;
    if (fw.state.ended) {
      fw.reset();
    }
    const ctrl = {
      dx: fuzzRng.range(-1.4, 1.4),
      dy: fuzzRng.range(-1.4, 1.4),
      scan: fuzzRng.chance(0.25),
      sample: fuzzRng.chance(0.25),
    };
    fw.step(STEP, ctrl);

    if (stepIdx % 180 === 0 && !fw.state.ended) {
      const cur = fw.state.systems[fw.state.currentSystemId];
      const nb = fuzzRng.pick(cur.neighbors);
      const kind = fuzzRng.pick(['direct', 'slingshot', 'long']);
      fw.jumpToSystem(nb, kind);
    }

    const sh = fw.state.ship;
    check(Number.isFinite(sh.x) && Number.isFinite(sh.y), 'Fuzz: ship position finite');
    check(Number.isFinite(sh.vx) && Number.isFinite(sh.vy), 'Fuzz: ship velocity finite');
    check(Number.isFinite(sh.fuel) && sh.fuel >= 0, 'Fuzz: fuel finite & >= 0');
    check(Number.isFinite(sh.hull) && sh.hull >= 0, 'Fuzz: hull finite & >= 0');
    check(sh.x >= WORLD.margin - 1 && sh.x <= WORLD.width - WORLD.margin + 1, 'Fuzz: ship X inside world bounds');
    check(sh.y >= WORLD.margin - 1 && sh.y <= WORLD.height - WORLD.margin + 1, 'Fuzz: ship Y inside world bounds');
  }
}

console.log(`Fuzz test: ${totalFuzzSteps} steps across ${fuzzSeeds} seeds passed with 0 anomalies.`);
console.log(`SUMMARY: ${passedAssertions} assertions passed, ${failedAssertions} failed.`);
