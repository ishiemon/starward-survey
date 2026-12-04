// Pure simulation engine for STARWARD SURVEY.
// Galaxy generation, ship physics, fuel/hull accounting, scanning, sampling,
// route jumps, discoveries, medals, expedition log, and deterministic hashing.
// ZERO DOM references — importable directly by Node tests.

import { DISCOVERIES, EVENTS, MEDALS, PLANET_TYPES, SITE_KINDS, STAR_TYPES, UPGRADES } from './catalogue.js';
import { CANVAS, HAZARDS, RARITY_FUEL, ROUTE_TYPES, SHIP, WORLD } from './config.js';
import { generateSiteName, generateSystemNames, planetName } from './names.js';
import { createRandom, fnv1a, normalizeSeed } from './random.js';
import { applyHullDamage, hasUpgrade, updateDrones, updateRifts, updateStorm } from './ai.js';

const SYSTEM_COUNT = 24;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function buildStarMapPositions(rng) {
  const nodes = [];
  const minDist = 112;
  for (let i = 0; i < SYSTEM_COUNT; i++) {
    let bestX = 640, bestY = 360, bestScore = -1;
    const tries = i === 0 ? 1 : 28;
    for (let c = 0; c < tries; c++) {
      const x = i === 0 ? 155 : rng.range(105, 1175);
      const y = i === 0 ? 365 : rng.range(125, 590);
      let nearest = Infinity;
      for (const n of nodes) nearest = Math.min(nearest, Math.hypot(x - n.x, y - n.y));
      if (nearest > bestScore) { bestScore = nearest; bestX = x; bestY = y; }
      if (nearest >= minDist) break;
    }
    nodes.push({ x: Math.round(bestX), y: Math.round(bestY) });
  }
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1; i < nodes.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const dx = nodes[i].x - nodes[j].x, dy = nodes[i].y - nodes[j].y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < minDist) {
          const push = (minDist - d) * 0.35;
          nodes[i].x = clamp(Math.round(nodes[i].x + (dx / d) * push), 95, 1185);
          nodes[i].y = clamp(Math.round(nodes[i].y + (dy / d) * push), 120, 595);
        }
      }
    }
  }
  return nodes;
}

function connectSystems(systems) {
  const inTree = new Set([0]);
  while (inTree.size < systems.length) {
    let bestA = -1, bestB = -1, bestDist = Infinity;
    for (const a of inTree) {
      for (let b = 0; b < systems.length; b++) {
        if (inTree.has(b)) continue;
        const d = Math.hypot(systems[a].mapX - systems[b].mapX, systems[a].mapY - systems[b].mapY);
        if (d < bestDist) { bestDist = d; bestA = a; bestB = b; }
      }
    }
    if (bestA === -1) break;
    systems[bestA].neighbors.push(bestB);
    systems[bestB].neighbors.push(bestA);
    inTree.add(bestB);
  }
  for (let i = 0; i < systems.length; i++) {
    const sorted = [];
    for (let j = 0; j < systems.length; j++) {
      if (i !== j) sorted.push({ id: j, d: Math.hypot(systems[i].mapX - systems[j].mapX, systems[i].mapY - systems[j].mapY) });
    }
    sorted.sort((a, b) => a.d - b.d);
    for (const s of sorted) {
      if (systems[i].neighbors.length >= 3) break;
      if (!systems[i].neighbors.includes(s.id) && systems[s.id].neighbors.length < 4) {
        systems[i].neighbors.push(s.id);
        systems[s.id].neighbors.push(i);
      }
    }
  }
}

function generateSystemContents(rng, system, planetCount, siteCounts, usedSiteNames) {
  const starX = WORLD.width * 0.5, starY = WORLD.height * 0.5;
  const planets = [];
  const used = [{ x: starX, y: starY, r: 220 }];

  for (let pIdx = 0; pIdx < planetCount; pIdx++) {
    const pType = rng.pick(PLANET_TYPES);
    const radius = Math.round(rng.range(pType.minRadius, pType.maxRadius));
    const hasRing = rng.next() < pType.ringChance;
    let px = starX, py = starY;
    for (let attempt = 0; attempt < 40; attempt++) {
      const dist = rng.range(360, Math.min(WORLD.width, WORLD.height) * 0.45);
      const angle = (pIdx / planetCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const cx = clamp(starX + Math.cos(angle) * dist * 1.38, WORLD.margin + 220, WORLD.width - WORLD.margin - 220);
      const cy = clamp(starY + Math.sin(angle) * dist * 0.92, WORLD.margin + 180, WORLD.height - WORLD.margin - 180);
      if (used.every((u) => Math.hypot(cx - u.x, cy - u.y) >= radius + u.r + 170)) {
        px = cx; py = cy; break;
      }
      px = cx; py = cy;
    }
    used.push({ x: px, y: py, r: radius });

    const sCount = siteCounts[pIdx];
    const sites = [];
    for (let sIdx = 0; sIdx < sCount; sIdx++) {
      const kindDef = rng.pick(SITE_KINDS);
      sites.push({
        id: `s_${system.id}_${pIdx}_${sIdx}`,
        name: generateSiteName(rng, kindDef, usedSiteNames),
        kindId: kindDef.id, kindLabel: kindDef.label, icon: kindDef.icon, rarityBonus: kindDef.rarityBonus,
        orbitAngle: (sIdx / sCount) * Math.PI * 2 + rng.range(-0.22, 0.22),
        orbitDist: radius + 44 + (sIdx % 2) * 16,
        sampled: false,
      });
    }

    planets.push({
      id: `p_${system.id}_${pIdx}`, name: planetName(system.name, pIdx),
      typeId: pType.id, typeLabel: pType.label, palette: pType.palette,
      hasRing, ringTilt: rng.range(-0.42, 0.42), bands: pType.bands, craters: pType.craters,
      craterSeed: rng.int(1, 99999), radius, x: Math.round(px), y: Math.round(py), scanned: false, sites,
    });
  }

  const asteroids = [];
  for (let i = 0; i < 8 + system.danger * 2; i++) {
    const r = Math.round(rng.range(22, 46));
    let ax = rng.range(WORLD.margin + 120, WORLD.width - WORLD.margin - 120);
    const ay = rng.range(WORLD.margin + 120, WORLD.height - WORLD.margin - 120);
    for (const pl of planets) {
      if (Math.hypot(ax - pl.x, ay - pl.y) < pl.radius + r + 80) ax = clamp(ax + 190, WORLD.margin + 80, WORLD.width - WORLD.margin - 80);
    }
    const pts = [];
    for (let v = 0; v < 7; v++) {
      const a = (v / 7) * Math.PI * 2, rad = r * rng.range(0.74, 1.12);
      pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }
    asteroids.push({ id: `ast_${system.id}_${i}`, x: Math.round(ax), y: Math.round(ay), radius: r, pts, rot: rng.range(0, 6.28) });
  }

  const storm = { x: rng.range(450, 1200), width: 240 + system.danger * 24, vx: 36 + system.danger * 7, phase: rng.range(0, 6.28), shipWasInside: false };
  const rifts = [];
  const riftCount = system.danger >= 3 ? 2 : 1;
  for (let i = 0; i < riftCount; i++) {
    rifts.push({
      id: `rift_${system.id}_${i}`, name: riftCount > 1 ? `VOID RIFT-${i + 1}` : 'VOID RIFT',
      x: Math.round(rng.range(720, WORLD.width - 720)), y: Math.round(rng.range(520, WORLD.height - 520)),
      coreRadius: 58, pullRadius: 340 + system.danger * 25, phase: rng.range(0, 6.28),
    });
  }

  const drones = [];
  if (system.danger >= 2 || system.id === 0) {
    const anchor = planets[planets.length - 1] ?? { x: WORLD.width * 0.65, y: WORLD.height * 0.45 };
    drones.push({
      id: `jackdaw_${system.id}`, name: 'JACKDAW', isAce: true,
      x: clamp(anchor.x - 220, WORLD.margin + 80, WORLD.width - WORLD.margin - 80),
      y: clamp(anchor.y - 160, WORLD.margin + 80, WORLD.height - WORLD.margin - 80),
      anchorX: anchor.x, anchorY: anchor.y, vx: 0, vy: 0, angle: 0, radius: 26,
      speed: 205 + system.danger * 10, aggroRadius: 720, patrolAngle: rng.range(0, 6.28),
      stunTimer: 0, tauntTimer: 0, tauntCooldown: 1.5, tauntText: '',
    });
  }
  const escortCount = Math.min(3, Math.max(1, Math.floor(system.danger * 0.7)));
  for (let i = 0; i < escortCount; i++) {
    const anchor = planets[i % planets.length] ?? { x: WORLD.width * 0.5, y: WORLD.height * 0.5 };
    drones.push({
      id: `drone_${system.id}_${i}`, name: `CORSAIR DRONE-${i + 1}`, isAce: false,
      x: clamp(anchor.x + 190, WORLD.margin + 80, WORLD.width - WORLD.margin - 80),
      y: clamp(anchor.y + (i % 2 === 0 ? 150 : -150), WORLD.margin + 80, WORLD.height - WORLD.margin - 80),
      anchorX: anchor.x, anchorY: anchor.y, vx: 0, vy: 0, angle: Math.PI, radius: 19,
      speed: 165 + system.danger * 8, aggroRadius: 560, patrolAngle: rng.range(0, 6.28),
      stunTimer: 0, tauntTimer: 0, tauntCooldown: 99, tauntText: '',
    });
  }

  system.planets = planets; system.asteroids = asteroids; system.storm = storm; system.rifts = rifts; system.drones = drones;
}

function generateGalaxy(rng) {
  const sysNames = generateSystemNames(rng, SYSTEM_COUNT);
  const positions = buildStarMapPositions(rng);
  const maxMapDist = Math.max(1, ...positions.map((p) => Math.hypot(p.x - positions[0].x, p.y - positions[0].y)));

  const planetCounts = [];
  let totalPlanets = 0;
  for (let i = 0; i < SYSTEM_COUNT; i++) { const c = rng.int(5, 8); planetCounts.push(c); totalPlanets += c; }
  while (totalPlanets < 145) { const i = rng.int(0, SYSTEM_COUNT - 1); if (planetCounts[i] < 8) { planetCounts[i] += 1; totalPlanets += 1; } }
  while (totalPlanets > 175) { const i = rng.int(0, SYSTEM_COUNT - 1); if (planetCounts[i] > 5) { planetCounts[i] -= 1; totalPlanets -= 1; } }

  const flatSites = [];
  let totalSites = 0;
  for (let i = 0; i < totalPlanets; i++) { const sc = rng.int(3, 5); flatSites.push(sc); totalSites += sc; }
  while (totalSites < 570) { const i = rng.int(0, totalPlanets - 1); if (flatSites[i] < 5) { flatSites[i] += 1; totalSites += 1; } }
  while (totalSites > 730) { const i = rng.int(0, totalPlanets - 1); if (flatSites[i] > 3) { flatSites[i] -= 1; totalSites -= 1; } }

  const systems = [];
  const usedSiteNames = new Set();
  let cursor = 0;
  for (let i = 0; i < SYSTEM_COUNT; i++) {
    const pos = positions[i];
    const ratio = Math.hypot(pos.x - positions[0].x, pos.y - positions[0].y) / maxMapDist;
    const system = {
      id: i, name: sysNames[i],
      starType: STAR_TYPES[(i + rng.int(0, STAR_TYPES.length - 1)) % STAR_TYPES.length],
      mapX: pos.x, mapY: pos.y, danger: i === 0 ? 1 : clamp(1 + Math.round(ratio * 4), 1, 5),
      neighbors: [], visited: i === 0, planets: [], asteroids: [], storm: null, rifts: [], drones: [],
    };
    const pCount = planetCounts[i];
    generateSystemContents(rng, system, pCount, flatSites.slice(cursor, cursor + pCount), usedSiteNames);
    cursor += pCount;
    systems.push(system);
  }
  connectSystems(systems);
  return systems;
}

export function getSignboardCounts(state) {
  let planets = 0, sites = 0;
  for (const sys of state.systems) {
    planets += sys.planets.length;
    for (const p of sys.planets) sites += p.sites.length;
  }
  return { systems: state.systems.length, planets, sites, discoveries: DISCOVERIES.length, medals: MEDALS.length, upgrades: UPGRADES.length, events: EVENTS.length };
}

export function getSubmissionTitle(state) {
  const c = getSignboardCounts(state);
  return `STARWARD SURVEY: A discovery pays for the next jump — ${c.systems} star systems / ${c.planets} planets / ${c.sites} sites / ${c.discoveries} discoveries / ${c.medals} medals`;
}

function createInitialShip(sys) {
  const fp = sys.planets[0];
  const sx = fp ? clamp(fp.x - 310, WORLD.margin + 80, WORLD.width - WORLD.margin - 80) : WORLD.width * 0.5;
  const sy = fp ? clamp(fp.y + 120, WORLD.margin + 80, WORLD.height - WORLD.margin - 80) : WORLD.height * 0.5;
  return {
    x: sx, y: sy, vx: 0, vy: 0, angle: fp ? Math.atan2(fp.y - sy, fp.x - sx) : 0,
    thrusting: false, scanning: false, scanProgress: 0, scanTargetId: null,
    sampling: false, sampleProgress: 0, sampleTargetId: null,
    scanWaveTimer: 0, scanWaveX: sx, scanWaveY: sy,
    fuel: SHIP.startFuel, maxFuel: SHIP.baseMaxFuel, hull: SHIP.maxHull, maxHull: SHIP.maxHull,
    invulnTimer: 0, hitFlash: 0, fuelFlash: 0, fuelFlashDelta: 0, trail: [],
  };
}

function getMetricValue(state, metric) {
  const s = state.stats;
  switch (metric) {
    case 'totalDiscoveries': return s.totalDiscoveries;
    case 'planetsScanned': return s.planetsScanned;
    case 'sitesSampled': return s.sitesSampled;
    case 'jumps': return s.jumps;
    case 'systemsVisited': return state.visitedSystems.length;
    case 'richFound': return s.rarityCounts.rich;
    case 'rareFound': return s.rarityCounts.rare;
    case 'legendaryFound': return s.rarityCounts.legendary;
    case 'upgradesOwned': return state.upgradesOwned.length;
    case 'rawDiscoveryFuel': return s.rawDiscoveryFuel;
    case 'stormsSurvived': return s.stormsSurvived;
    case 'jackdawDrivenOff': return s.jackdawDrivenOff;
    case 'directJumps': return s.directJumps;
    case 'slingshotJumps': return s.slingshotJumps;
    case 'longJumps': return s.longJumps;
    case 'maxDangerVisited': return Math.max(1, ...state.visitedSystems.map((id) => state.systems[id].danger));
    case 'hullRepaired': return s.hullRepaired;
    case 'sols': return state.sols;
    case 'systemsFullyScanned': return state.systems.filter((sys) => sys.planets.length > 0 && sys.planets.every((p) => p.scanned)).length;
    case 'rivalryLead': return state.rivalry.mira - state.rivalry.jackdaw;
    default: return 0;
  }
}

export function evaluateMedals(state) {
  const newly = [];
  for (const m of MEDALS) {
    if (!state.medalsEarned.includes(m.id) && getMetricValue(state, m.metric) >= m.target) {
      state.medalsEarned.push(m.id);
      newly.push(m);
    }
  }
  return newly;
}

export function createWorld(seed = 1) {
  const rootSeed = normalizeSeed(seed);
  let rng = createRandom(rootSeed);
  let state = null;

  function initState() {
    rng = createRandom(rootSeed);
    const systems = generateGalaxy(rng);
    const startSys = systems[0];
    const ship = createInitialShip(startSys);
    state = {
      seed: rootSeed, time: 0, sols: 1,
      captainName: 'AOI HOSHINO', shipName: 'KESTREL', aiName: 'MIRA',
      systems, currentSystemId: 0, visitedSystems: [0], routeLegs: [], ship,
      camera: { x: clamp(ship.x - CANVAS.width * 0.5, 0, WORLD.width - CANVAS.width), y: clamp(ship.y - CANVAS.height * 0.5, 0, WORLD.height - CANVAS.height) },
      discoveredIds: [], upgradesOwned: [], medalsEarned: [], log: [],
      fuelHistory: [{ sol: 1, fuel: ship.fuel, label: `LAUNCH · ${startSys.name}`, delta: 0, isDiscovery: false }],
      popups: [], rivalry: { mira: 0, jackdaw: 0 },
      miraBubble: { text: `MIRA: KESTREL online, Captain Aoi. Scan ${startSys.planets[0]?.name ?? 'a planet'} to fuel our next jump.`, mood: 'calm', timer: 5.5 },
      banner: null, lastDamageCause: null,
      stats: {
        totalDiscoveries: 0, planetsScanned: 0, sitesSampled: 0, jumps: 0,
        directJumps: 0, slingshotJumps: 0, longJumps: 0, stormsSurvived: 0, jackdawDrivenOff: 0,
        rawDiscoveryFuel: 0, actualDiscoveryFuel: 0, eventFuelGains: 0,
        fuelSpentThrust: 0, fuelSpentScan: 0, fuelSpentJump: 0, fuelSpentHazard: 0,
        hullRepaired: 0, hullLost: 0, eventsTriggered: 0,
        rarityCounts: { common: 0, rich: 0, rare: 0, legendary: 0 },
      },
      ended: false, endReason: null, report: null,
    };
  }

  initState();

  function pickDiscovery(rarityBoost = 0, forcedId = null) {
    if (forcedId) {
      const exact = DISCOVERIES.find((d) => d.id === forcedId);
      if (exact) return exact;
    }
    const sys = state.systems[state.currentSystemId];
    const roll = rng.next() + (sys.danger - 1) * 0.08 + rarityBoost + (hasUpgrade(state, 'nav_computer') ? 0.15 : 0);
    const targetRarity = roll > 1.06 ? 'legendary' : roll > 0.78 ? 'rare' : roll > 0.44 ? 'rich' : 'common';
    const undiscovered = DISCOVERIES.filter((d) => !state.discoveredIds.includes(d.id));
    const pool = undiscovered.length > 0 ? undiscovered : DISCOVERIES;
    const matching = pool.filter((d) => d.rarity === targetRarity);
    return rng.pick(matching.length > 0 ? matching : pool);
  }

  function grantDiscovery(sourceLabel, forcedId = null, rarityBoost = 0) {
    const disc = pickDiscovery(rarityBoost, forcedId);
    const sys = state.systems[state.currentSystemId];
    const ship = state.ship;
    if (!state.discoveredIds.includes(disc.id)) state.discoveredIds.push(disc.id);

    const awardedFuel = Math.round((disc.fuel ?? RARITY_FUEL[disc.rarity] ?? 8) * (hasUpgrade(state, 'fuel_scoop') ? 1.5 : 1.0));
    let upgradeApplied = null;
    if (disc.effectKind === 'upgrade' && disc.upgradeId && !state.upgradesOwned.includes(disc.upgradeId)) {
      state.upgradesOwned.push(disc.upgradeId);
      upgradeApplied = UPGRADES.find((u) => u.id === disc.upgradeId) ?? null;
      if (disc.upgradeId === 'cryo_reserve') ship.maxFuel = SHIP.upgradedMaxFuel;
    }

    const prevFuel = ship.fuel;
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + awardedFuel);
    const actualGain = ship.fuel - prevFuel;

    let actualHullGain = 0;
    if (disc.hullDelta > 0) {
      const prevH = ship.hull;
      ship.hull = Math.min(ship.maxHull, ship.hull + disc.hullDelta);
      actualHullGain = ship.hull - prevH;
      state.stats.hullRepaired += actualHullGain;
    }

    state.stats.totalDiscoveries += 1;
    state.stats.rarityCounts[disc.rarity] = (state.stats.rarityCounts[disc.rarity] ?? 0) + 1;
    state.stats.rawDiscoveryFuel += awardedFuel;
    state.stats.actualDiscoveryFuel += actualGain;
    ship.fuelFlash = 1.6;
    ship.fuelFlashDelta = awardedFuel;

    const upgradeText = upgradeApplied
      ? `UPGRADE: ${upgradeApplied.name} (${upgradeApplied.desc})`
      : actualHullGain > 0 ? `HULL REPAIRED +${Math.round(actualHullGain)}` : disc.flavour;

    const entry = {
      sol: state.sols, systemId: sys.id, systemName: sys.name, targetName: sourceLabel,
      discoveryId: disc.id, discoveryName: disc.name, rarity: disc.rarity,
      rawFuel: awardedFuel, actualFuel: actualGain, hullDelta: Math.round(actualHullGain),
      upgradeId: upgradeApplied?.id ?? null, upgradeName: upgradeApplied?.name ?? null,
      upgradeDesc: upgradeApplied?.desc ?? null, kind: disc.effectKind, flavour: disc.flavour,
    };
    state.log.push(entry);
    state.fuelHistory.push({ sol: state.sols + state.fuelHistory.length * 0.01, fuel: Number(ship.fuel.toFixed(2)), label: disc.name, delta: awardedFuel, isDiscovery: true });
    state.banner = { headline: `DISCOVERY PAYS THE JUMP: +${awardedFuel} FUEL — ${disc.name}`, subline: upgradeText, rarity: disc.rarity, fuelDelta: awardedFuel, timer: 4.5 };

    const newMedals = evaluateMedals(state);
    const medalNote = newMedals.length > 0 ? ` Medal earned: ${newMedals[0].name}!` : '';
    state.miraBubble = {
      text: upgradeApplied
        ? `MIRA: ${disc.name} refit online—${upgradeApplied.desc}! +${awardedFuel} fuel.${medalNote}`
        : `MIRA: ${disc.name} logged! +${awardedFuel} fuel keeps our jump lanes open.${medalNote}`,
      mood: 'happy', timer: 4.2,
    };
    state.popups.push({ x: ship.x, y: ship.y - 68, text: `+${awardedFuel} FUEL`, color: '#ffb43b', timer: 1.8 });
    return entry;
  }

  function getRouteOptions(targetSystemId) {
    const from = state.systems[state.currentSystemId], to = state.systems[targetSystemId];
    if (!from || !to) return [];
    const dist = Math.hypot(to.mapX - from.mapX, to.mapY - from.mapY);
    const rawBase = clamp(Math.round(15 + (dist / 520) * 14 + to.danger * 2.4), 18, 40);
    const sailMult = hasUpgrade(state, 'ion_sail') ? 0.75 : 1.0;
    const directFuel = clamp(Math.round(rawBase * sailMult), 14, 40);
    const slingshotFuel = clamp(Math.round(rawBase * 0.74 * sailMult), 14, 34);
    const longFuel = clamp(Math.round(rawBase * 0.54 * sailMult), 10, 26);
    return [
      { kind: 'direct', label: ROUTE_TYPES.direct.label, fuelCost: directFuel, solCost: 1, riskLabel: ROUTE_TYPES.direct.riskLabel },
      { kind: 'slingshot', label: ROUTE_TYPES.slingshot.label, fuelCost: slingshotFuel, solCost: 1, riskLabel: ROUTE_TYPES.slingshot.riskLabel },
      { kind: 'long', label: ROUTE_TYPES.long.label, fuelCost: longFuel, solCost: 2, riskLabel: ROUTE_TYPES.long.riskLabel },
    ];
  }

  function rollRouteEvent(routeKind) {
    const matching = EVENTS.filter((e) => e.routeBias === routeKind || e.routeBias === 'any');
    const ev = rng.pick(matching.length > 0 ? matching : EVENTS);
    if (!ev) return null;
    const ship = state.ship;
    state.stats.eventsTriggered += 1;
    let actualFuelDelta = 0;
    if (ev.fuelDelta > 0) {
      const prev = ship.fuel;
      ship.fuel = Math.min(ship.maxFuel, ship.fuel + ev.fuelDelta);
      actualFuelDelta = ship.fuel - prev;
      state.stats.eventFuelGains += actualFuelDelta;
    } else if (ev.fuelDelta < 0) {
      const loss = Math.min(ship.fuel, Math.abs(ev.fuelDelta));
      ship.fuel = Math.max(0, ship.fuel - loss);
      actualFuelDelta = -loss;
      state.stats.fuelSpentHazard += loss;
    }
    let actualHullDelta = 0;
    if (ev.hullDelta > 0) {
      const prevH = ship.hull;
      ship.hull = Math.min(ship.maxHull, ship.hull + ev.hullDelta);
      actualHullDelta = ship.hull - prevH;
      state.stats.hullRepaired += actualHullDelta;
    } else if (ev.hullDelta < 0) {
      actualHullDelta = -applyHullDamage(state, Math.abs(ev.hullDelta), ev.name);
    }
    return { ...ev, actualFuelDelta, actualHullDelta };
  }

  function jumpToSystem(targetSystemId, routeKind = 'direct') {
    if (state.ended) return { ok: false, reason: 'expedition_ended' };
    const fromSys = state.systems[state.currentSystemId];
    if (!fromSys.neighbors.includes(targetSystemId)) return { ok: false, reason: 'not_neighbor' };
    const options = getRouteOptions(targetSystemId);
    const chosen = options.find((o) => o.kind === routeKind) ?? options[0];
    if (state.ship.fuel < chosen.fuelCost) return { ok: false, reason: 'insufficient_fuel' };

    state.ship.fuel = Math.max(0, state.ship.fuel - chosen.fuelCost);
    state.stats.fuelSpentJump += chosen.fuelCost;
    state.stats.jumps += 1;
    if (chosen.kind === 'direct') state.stats.directJumps += 1;
    else if (chosen.kind === 'slingshot') state.stats.slingshotJumps += 1;
    else state.stats.longJumps += 1;

    state.sols += chosen.solCost;
    state.currentSystemId = targetSystemId;
    const destSys = state.systems[targetSystemId];
    destSys.visited = true;
    if (!state.visitedSystems.includes(targetSystemId)) state.visitedSystems.push(targetSystemId);
    state.routeLegs.push({ fromId: fromSys.id, toId: destSys.id, routeKind: chosen.kind, fuelCost: chosen.fuelCost, sol: state.sols });

    if (hasUpgrade(state, 'auto_repair')) {
      const prevH = state.ship.hull;
      state.ship.hull = Math.min(state.ship.maxHull, state.ship.hull + 6);
      state.stats.hullRepaired += state.ship.hull - prevH;
    }

    const ep = destSys.planets[0];
    state.ship.x = ep ? clamp(ep.x - 320, WORLD.margin + 80, WORLD.width - WORLD.margin - 80) : WORLD.width * 0.5;
    state.ship.y = ep ? clamp(ep.y + 130, WORLD.margin + 80, WORLD.height - WORLD.margin - 80) : WORLD.height * 0.5;
    state.ship.vx = 0; state.ship.vy = 0; state.ship.trail = [];
    state.ship.scanProgress = 0; state.ship.scanTargetId = null;
    state.ship.sampleProgress = 0; state.ship.sampleTargetId = null;
    state.camera.x = clamp(state.ship.x - CANVAS.width * 0.5, 0, WORLD.width - CANVAS.width);
    state.camera.y = clamp(state.ship.y - CANVAS.height * 0.5, 0, WORLD.height - CANVAS.height);

    const ev = rollRouteEvent(chosen.kind);
    state.fuelHistory.push({ sol: state.sols, fuel: Number(state.ship.fuel.toFixed(2)), label: `JUMP → ${destSys.name}`, delta: -chosen.fuelCost + (ev ? ev.actualFuelDelta : 0), isDiscovery: false });
    if (ev) {
      state.miraBubble = { text: ev.miraLine, mood: ev.kind === 'hazard' ? 'warn' : 'happy', timer: 4.5 };
      state.banner = { headline: `${chosen.label} JUMP TO ${destSys.name} (−${chosen.fuelCost} FUEL)`, subline: `${ev.name}: ${ev.text}`, rarity: ev.kind === 'boon' ? 'rich' : 'common', fuelDelta: ev.actualFuelDelta, timer: 3.6 };
    }
    evaluateMedals(state);
    if (state.ship.hull <= 0) endExpedition('hull_lost');
    else if (state.ship.fuel <= 0) endExpedition('fuel_depleted');
    return { ok: true, chosen, event: ev };
  }

  function endExpedition(reason = 'manual_return') {
    if (state.ended) return state.report;
    state.ended = true;
    state.endReason = reason;
    evaluateMedals(state);

    const discPerSol = state.stats.totalDiscoveries / Math.max(1, state.sols);
    const score =
      state.stats.totalDiscoveries * 120 + state.visitedSystems.length * 140 + state.upgradesOwned.length * 160 +
      state.medalsEarned.length * 45 + state.stats.rarityCounts.rare * 90 + state.stats.rarityCounts.legendary * 220 +
      Math.round(discPerSol * 180) + (reason === 'all_surveyed' ? 900 : 0);

    const grade = (score >= 4200 || (discPerSol >= 2.2 && state.stats.totalDiscoveries >= 14)) ? 'S'
      : (score >= 2400 || state.stats.totalDiscoveries >= 9) ? 'A'
        : (score >= 1200 || state.stats.totalDiscoveries >= 5) ? 'B' : 'C';

    const rankScore = (e) => (e.upgradeName ? 500 : 0) + (e.rarity === 'legendary' ? 400 : e.rarity === 'rare' ? 260 : e.rarity === 'rich' ? 140 : 40) + (e.hullDelta > 0 ? 120 : 0) + e.rawFuel;
    const deciding = state.log.slice().sort((a, b) => rankScore(b) - rankScore(a)).slice(0, 5).map((e) => ({
      name: e.discoveryName, rarity: e.rarity, systemName: e.systemName, sol: e.sol, fuelText: `+${e.rawFuel} FUEL`,
      impact: e.upgradeName ? `gained ${e.upgradeName} (${e.upgradeDesc})` : e.hullDelta > 0 ? `repaired +${e.hullDelta} hull` : `funded +${e.rawFuel} jump fuel`,
    }));

    const verdict = reason === 'hull_lost' ? 'MIRA: Hull failed in deep space, yet KESTREL telemetry beacons beamed our charts home.'
      : reason === 'fuel_depleted' ? 'MIRA: Tanks ran dry—remember, every deep discovery buys our next jump!'
        : grade === 'S' ? `MIRA: Textbook S-grade survey, Captain Aoi! ${state.stats.totalDiscoveries} discoveries kept KESTREL flying self-sufficiently.`
          : grade === 'A' ? `MIRA: Strong A-grade haul across ${state.visitedSystems.length} systems—and we stayed ahead of JACKDAW!`
            : 'MIRA: Solid survey foundation, Captain—every chart pushes the frontier wider.';

    state.report = { reason, grade, score, discPerSol: Number(discPerSol.toFixed(2)), deciding, verdict, counts: getSignboardCounts(state) };
    return state.report;
  }

  function findNearestScanTarget() {
    const sys = state.systems[state.currentSystemId], ship = state.ship;
    const range = SHIP.scanRadius * (hasUpgrade(state, 'deep_scanner') ? 1.5 : 1.0);
    let best = null, bestEdge = Infinity;
    for (const p of sys.planets) {
      if (p.scanned) continue;
      const edge = Math.hypot(p.x - ship.x, p.y - ship.y) - p.radius;
      if (edge <= range && edge < bestEdge) { bestEdge = edge; best = p; }
    }
    return best;
  }

  function findNearestSampleTarget() {
    const sys = state.systems[state.currentSystemId], ship = state.ship;
    let best = null, bestDist = Infinity;
    for (const p of sys.planets) {
      if (!p.scanned) continue;
      for (const s of p.sites) {
        if (s.sampled) continue;
        const sx = p.x + Math.cos(s.orbitAngle) * s.orbitDist, sy = p.y + Math.sin(s.orbitAngle) * s.orbitDist;
        const d = Math.hypot(sx - ship.x, sy - ship.y);
        if (d <= SHIP.sampleRadius && d < bestDist) { bestDist = d; best = { site: s, planet: p, x: sx, y: sy }; }
      }
    }
    return best;
  }

  function step(dtRaw, controls = {}) {
    if (state.ended) return { events: [] };
    const dt = clamp(Number(dtRaw) || 0, 0, 0.1);
    if (dt <= 0) return { events: [] };

    const sys = state.systems[state.currentSystemId], ship = state.ship, emitted = [];
    state.time += dt;
    if (ship.invulnTimer > 0) ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
    if (ship.hitFlash > 0) ship.hitFlash = Math.max(0, ship.hitFlash - dt);
    if (ship.fuelFlash > 0) ship.fuelFlash = Math.max(0, ship.fuelFlash - dt);
    if (ship.scanWaveTimer > 0) ship.scanWaveTimer = Math.max(0, ship.scanWaveTimer - dt);
    if (state.miraBubble.timer > 0) state.miraBubble.timer = Math.max(0, state.miraBubble.timer - dt);
    if (state.banner) { state.banner.timer -= dt; if (state.banner.timer <= 0) state.banner = null; }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      state.popups[i].y -= 28 * dt; state.popups[i].timer -= dt;
      if (state.popups[i].timer <= 0) state.popups.splice(i, 1);
    }

    let dx = Number(controls.dx) || 0, dy = Number(controls.dy) || 0;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) { dx /= mag; dy /= mag; }

    ship.thrusting = mag > 0.08 && ship.fuel > 0;
    if (ship.thrusting) {
      const vec = hasUpgrade(state, 'drift_thrusters');
      const accel = SHIP.thrustAccel * (vec ? 1.3 : 1.0);
      ship.vx += dx * accel * dt; ship.vy += dy * accel * dt;
      ship.angle = Math.atan2(dy, dx);
      const burn = Math.min(ship.fuel, SHIP.thrustFuelPerSec * (vec ? 0.75 : 1.0) * dt);
      ship.fuel = Math.max(0, ship.fuel - burn);
      state.stats.fuelSpentThrust += burn;
    }

    const damping = Math.exp(-SHIP.drag * dt);
    ship.vx *= damping; ship.vy *= damping;
    const speed = Math.hypot(ship.vx, ship.vy);
    const maxSpd = SHIP.maxSpeed * (hasUpgrade(state, 'drift_thrusters') ? 1.15 : 1.0);
    if (speed > maxSpd) { ship.vx = (ship.vx / speed) * maxSpd; ship.vy = (ship.vy / speed) * maxSpd; }

    ship.x += ship.vx * dt; ship.y += ship.vy * dt;
    if (ship.x < WORLD.margin) { ship.x = WORLD.margin; if (ship.vx < 0) ship.vx *= -0.35; }
    else if (ship.x > WORLD.width - WORLD.margin) { ship.x = WORLD.width - WORLD.margin; if (ship.vx > 0) ship.vx *= -0.35; }
    if (ship.y < WORLD.margin) { ship.y = WORLD.margin; if (ship.vy < 0) ship.vy *= -0.35; }
    else if (ship.y > WORLD.height - WORLD.margin) { ship.y = WORLD.height - WORLD.margin; if (ship.vy > 0) ship.vy *= -0.35; }

    if (ship.thrusting || speed > 55) {
      ship.trail.push({ x: ship.x - Math.cos(ship.angle) * 46, y: ship.y - Math.sin(ship.angle) * 46, vx: ship.vx, vy: ship.vy, life: 0.48 });
      if (ship.trail.length > 26) ship.trail.shift();
    }
    for (let i = ship.trail.length - 1; i >= 0; i--) { ship.trail[i].life -= dt; if (ship.trail[i].life <= 0) ship.trail.splice(i, 1); }

    for (const p of sys.planets) {
      const pdx = ship.x - p.x, pdy = ship.y - p.y, pd = Math.hypot(pdx, pdy) || 1;
      const minSep = p.radius + SHIP.radius * 0.7;
      if (pd < minSep) {
        ship.x = p.x + (pdx / pd) * minSep; ship.y = p.y + (pdy / pd) * minSep;
        const dot = ship.vx * (pdx / pd) + ship.vy * (pdy / pd);
        if (dot < 0) { ship.vx -= 1.2 * dot * (pdx / pd); ship.vy -= 1.2 * dot * (pdy / pd); }
      }
    }

    for (const a of sys.asteroids) {
      const adx = ship.x - a.x, ady = ship.y - a.y, ad = Math.hypot(adx, ady) || 1;
      const minSep = a.radius + SHIP.radius * 0.85;
      if (ad < minSep) {
        ship.x = a.x + (adx / ad) * minSep; ship.y = a.y + (ady / ad) * minSep;
        ship.vx = (adx / ad) * 140; ship.vy = (ady / ad) * 140;
        if (ship.invulnTimer <= 0) { applyHullDamage(state, HAZARDS.asteroidDamage, 'Asteroid Impact'); ship.invulnTimer = SHIP.invulnTime; emitted.push('hit'); }
      }
    }

    let empPulse = false;
    const scanTarget = controls.scan && ship.fuel >= SHIP.scanCost ? findNearestScanTarget() : null;
    if (scanTarget) {
      ship.scanning = true; ship.scanTargetId = scanTarget.id;
      ship.angle = Math.atan2(scanTarget.y - ship.y, scanTarget.x - ship.x);
      ship.scanProgress += dt / SHIP.scanDuration;
      if (ship.scanProgress >= 1) {
        ship.scanProgress = 0; ship.scanning = false; ship.scanTargetId = null;
        ship.fuel = Math.max(0, ship.fuel - SHIP.scanCost); state.stats.fuelSpentScan += SHIP.scanCost;
        scanTarget.scanned = true; state.stats.planetsScanned += 1;
        ship.scanWaveTimer = 0.65; ship.scanWaveX = ship.x; ship.scanWaveY = ship.y;
        empPulse = true;
        emitted.push('scan_discovery', grantDiscovery(scanTarget.name, null, 0));
      }
    } else {
      ship.scanning = false; ship.scanTargetId = null; ship.scanProgress = Math.max(0, ship.scanProgress - dt * 1.5);
    }

    const sampleTarget = controls.sample && !ship.scanning && ship.fuel >= SHIP.sampleCost ? findNearestSampleTarget() : null;
    if (sampleTarget) {
      ship.sampling = true; ship.sampleTargetId = sampleTarget.site.id;
      ship.angle = Math.atan2(sampleTarget.y - ship.y, sampleTarget.x - ship.x);
      ship.sampleProgress += dt / 0.28;
      if (ship.sampleProgress >= 1) {
        ship.sampleProgress = 0; ship.sampling = false; ship.sampleTargetId = null;
        ship.fuel = Math.max(0, ship.fuel - SHIP.sampleCost); state.stats.fuelSpentScan += SHIP.sampleCost;
        sampleTarget.site.sampled = true; state.stats.sitesSampled += 1;
        ship.scanWaveTimer = 0.55; ship.scanWaveX = ship.x; ship.scanWaveY = ship.y;
        empPulse = true;
        emitted.push('sample_discovery', grantDiscovery(`${sampleTarget.planet.name} · ${sampleTarget.site.name}`, null, 0.32 + sampleTarget.site.rarityBonus));
      }
    } else {
      ship.sampling = false; ship.sampleTargetId = null; ship.sampleProgress = Math.max(0, ship.sampleProgress - dt * 2.0);
    }

    const prevHull = state.ship.hull;
    updateStorm(state, sys, dt); updateRifts(state, sys, dt); updateDrones(state, sys, dt, empPulse);
    if (state.ship.hull < prevHull) emitted.push('hit');

    const camBlend = Math.min(1, dt * 6.5);
    state.camera.x += (clamp(ship.x - CANVAS.width * 0.5, 0, WORLD.width - CANVAS.width) - state.camera.x) * camBlend;
    state.camera.y += (clamp(ship.y - CANVAS.height * 0.5, 0, WORLD.height - CANVAS.height) - state.camera.y) * camBlend;

    if (state.systems.every((s) => s.planets.every((p) => p.scanned))) { endExpedition('all_surveyed'); emitted.push('ended'); }
    else if (ship.hull <= 0) { endExpedition('hull_lost'); emitted.push('ended'); }
    else if (ship.fuel <= 0 && !ship.scanning && !ship.sampling) { endExpedition('fuel_depleted'); emitted.push('ended'); }

    return { events: emitted };
  }

  return {
    get state() { return state; },
    reset: initState, step, jumpToSystem, getRouteOptions, grantDiscovery, endExpedition,
    getSignboardCounts: () => getSignboardCounts(state),
    getSubmissionTitle: () => getSubmissionTitle(state),
    findNearestScanTarget, findNearestSampleTarget,
  };
}

export function computeStateHash(state) {
  return fnv1a(JSON.stringify({
    seed: state.seed, sols: state.sols, sys: state.currentSystemId, visited: state.visitedSystems,
    ship: { x: +state.ship.x.toFixed(3), y: +state.ship.y.toFixed(3), vx: +state.ship.vx.toFixed(3), vy: +state.ship.vy.toFixed(3), fuel: +state.ship.fuel.toFixed(4), hull: +state.ship.hull.toFixed(4) },
    discoveredIds: state.discoveredIds, upgradesOwned: state.upgradesOwned, medalsEarned: state.medalsEarned, rivalry: state.rivalry,
    stats: {
      totalDiscoveries: state.stats.totalDiscoveries, planetsScanned: state.stats.planetsScanned, sitesSampled: state.stats.sitesSampled,
      jumps: state.stats.jumps, rawDiscoveryFuel: state.stats.rawDiscoveryFuel, actualDiscoveryFuel: state.stats.actualDiscoveryFuel,
      fuelSpentThrust: +state.stats.fuelSpentThrust.toFixed(4), fuelSpentScan: +state.stats.fuelSpentScan.toFixed(4),
      fuelSpentJump: +state.stats.fuelSpentJump.toFixed(4), fuelSpentHazard: +state.stats.fuelSpentHazard.toFixed(4),
    },
    log: state.log.map((l) => `${l.sol}:${l.discoveryId}:${l.rawFuel}`),
    ended: state.ended, grade: state.report ? state.report.grade : null,
  }));
}
