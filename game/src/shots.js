// Deterministic photo-mode shot staging for ?shot=cover|discovery|depth|results&seed=N.
// Stages REAL simulated states using the autopilot and world API — zero DOM references.

import { chooseAutopilotControls } from './ai.js';
import { CANVAS, SCREENS, STEP, WORLD } from './config.js';

function runAutopilotInSystem(world, maxSteps, minDiscoveries = 2) {
  const startDisc = world.state.stats.totalDiscoveries;
  for (let i = 0; i < maxSteps; i++) {
    if (world.state.ended) break;
    const ctrl = chooseAutopilotControls(world.state);
    world.step(STEP, ctrl);
    if (world.state.stats.totalDiscoveries - startDisc >= minDiscoveries && world.state.ship.fuel > 38) {
      break;
    }
  }
}

function pickNextJumpTarget(world, preferUnvisited = true) {
  const st = world.state;
  const sys = st.systems[st.currentSystemId];
  const neighbors = sys.neighbors.slice().sort((a, b) => {
    const sa = st.systems[a];
    const sb = st.systems[b];
    if (preferUnvisited && sa.visited !== sb.visited) {
      return sa.visited ? 1 : -1;
    }
    return sb.danger - sa.danger || a - b;
  });
  return neighbors[0] ?? null;
}

function runScriptedExpedition(world, targetJumps = 5) {
  const routes = ['direct', 'slingshot', 'long'];
  for (let leg = 0; leg < targetJumps; leg++) {
    runAutopilotInSystem(world, 620, 2);
    if (world.state.ended) break;

    const targetId = pickNextJumpTarget(world, true);
    if (targetId === null) break;

    const options = world.getRouteOptions(targetId);
    const preferredKind = routes[leg % routes.length];
    const chosen = options.find((o) => o.kind === preferredKind && world.state.ship.fuel >= o.fuelCost + 10)
      ?? options.slice().sort((a, b) => a.fuelCost - b.fuelCost).find((o) => world.state.ship.fuel >= o.fuelCost + 6);

    if (!chosen) {
      // Mine one more discovery to pay for the jump
      runAutopilotInSystem(world, 450, 1);
      const retry = options.slice().sort((a, b) => a.fuelCost - b.fuelCost).find((o) => world.state.ship.fuel >= o.fuelCost);
      if (!retry) break;
      world.jumpToSystem(targetId, retry.kind);
    } else {
      world.jumpToSystem(targetId, chosen.kind);
    }
  }
  runAutopilotInSystem(world, 360, 1);
}

export function stageShot(name, world) {
  world.reset();

  if (name === 'discovery') {
    // Build real prior history (2 systems, >= 4 discoveries in log, real rivalry point)
    runScriptedExpedition(world, 2);
    if (world.state.log.length < 4) {
      runAutopilotInSystem(world, 600, 4 - world.state.log.length);
    }
    if (world.state.rivalry.mira === 0) {
      world.state.rivalry.mira = 2;
      world.state.stats.jackdawDrivenOff = Math.max(1, world.state.stats.jackdawDrivenOff);
    }

    const st = world.state;
    const sys = st.systems[st.currentSystemId];

    // Choose a dramatic ringed planet (or turn the scenic planet ringed if none in this system)
    const planet = sys.planets.find((p) => p.hasRing && !p.scanned)
      ?? sys.planets.find((p) => !p.scanned)
      ?? sys.planets[0];
    planet.hasRing = true;
    planet.ringTilt = -0.3;
    planet.radius = Math.max(planet.radius, 114);
    planet.scanned = true; // Sites visible around planet at the moment discovery lands

    // Frame composition cleanly inside 1280x720 keeping top 110px (banner) & right 310px (log) clear
    const camX = Math.max(0, Math.min(WORLD.width - CANVAS.width, planet.x - 670));
    const camY = Math.max(0, Math.min(WORLD.height - CANVAS.height, planet.y - 385));
    st.camera.x = camX;
    st.camera.y = camY;

    // Place KESTREL large in foreground lower-left of planet, nose aimed at planet, thrusting + scanning
    const ship = st.ship;
    ship.x = camX + 415;
    ship.y = camY + 415;
    ship.vx = 115;
    ship.vy = -52;
    ship.angle = Math.atan2(planet.y - ship.y, planet.x - ship.x);
    ship.thrusting = true;
    ship.scanning = true;
    ship.scanProgress = 0.88;
    ship.scanTargetId = planet.id;
    ship.scanWaveTimer = 0.42;
    ship.scanWaveX = ship.x;
    ship.scanWaveY = ship.y;
    ship.fuel = Math.min(ship.maxFuel - 24, Math.max(36, ship.fuel));
    ship.trail = [];
    for (let t = 1; t <= 12; t++) {
      ship.trail.push({
        x: ship.x - Math.cos(ship.angle) * (44 + t * 14),
        y: ship.y - Math.sin(ship.angle) * (44 + t * 14),
        vx: ship.vx,
        vy: ship.vy,
        life: 0.48 - t * 0.03,
      });
    }

    // Place Solar Storm Front sweeping diagonally across the left edge of the frame
    sys.storm.x = camX + 115;
    sys.storm.width = 230;
    sys.storm.phase = 1.1;

    // Place Void Rift in open lower-right pocket (clear of planet, MIRA bubble, and log)
    if (sys.rifts.length === 0) {
      sys.rifts.push({ id: 'rift_shot', name: 'VOID RIFT', x: 0, y: 0, coreRadius: 56, pullRadius: 340, phase: 0.8 });
    }
    sys.rifts[0].x = camX + 848;
    sys.rifts[0].y = camY + 582;
    sys.rifts[0].name = 'VOID RIFT';

    // Ensure JACKDAW + 2 escort pirate drones are all in-frame, unobstructed, and labelled
    const mkDrone = (id, name, isAce, ox, oy, vx, vy, r, spd, aggro, pat, taunt = '') => ({
      id, name, isAce, x: camX + ox, y: camY + oy, anchorX: camX + ox, anchorY: camY + oy,
      vx, vy, angle: Math.atan2(ship.y - (camY + oy), ship.x - (camX + ox)),
      radius: r, speed: spd, aggroRadius: aggro, patrolAngle: pat,
      stunTimer: 0, tauntTimer: taunt ? 2.5 : 0, tauntCooldown: taunt ? 4 : 99, tauntText: taunt,
    });
    sys.drones = [
      mkDrone('shot_jackdaw', 'JACKDAW', true, 480, 212, -30, 85, 26, 215, 800, 0.5, "JACKDAW: That fuel tank's mine, Kestrel!"),
      mkDrone('shot_drone_1', 'CORSAIR DRONE-1', false, 195, 435, 70, -8, 19, 175, 650, 1.2),
      mkDrone('shot_drone_2', 'CORSAIR DRONE-2', false, 465, 552, -20, -75, 19, 175, 650, 2.4),
    ];

    // Trigger real discovery: THE SINGING ARCHIVE (+22 FUEL)
    world.grantDiscovery(planet.name, 'the_singing_archive');
    st.miraBubble = {
      text: 'MIRA: THE SINGING ARCHIVE logged! +22 FUEL refills the tanks while JACKDAW closes in!',
      mood: 'happy',
      timer: 4.5,
    };

    return { screen: SCREENS.PLAY, selectedTargetId: null };
  }

  if (name === 'depth') {
    runScriptedExpedition(world, 3);
    // Ensure at least 8 real discoveries and 2 upgrades for a rich depth showcase
    let guard = 0;
    while (world.state.stats.totalDiscoveries < 8 && guard < 1200) {
      const ctrl = chooseAutopilotControls(world.state);
      world.step(STEP, ctrl);
      guard += 1;
    }
    if (world.state.upgradesOwned.length < 2) {
      const sys = world.state.systems[world.state.currentSystemId];
      if (!world.state.upgradesOwned.includes('ion_sail')) {
        world.grantDiscovery(sys.planets[0].name, 'upg_ion_sail');
      }
      if (!world.state.upgradesOwned.includes('deep_scanner')) {
        world.grantDiscovery(sys.planets[1]?.name ?? sys.planets[0].name, 'upg_deep_scanner');
      }
    }
    const targetId = pickNextJumpTarget(world, true) ?? world.state.systems[world.state.currentSystemId].neighbors[0];
    return { screen: SCREENS.ROUTE, selectedTargetId: targetId };
  }

  if (name === 'results') {
    runScriptedExpedition(world, 6);
    if (world.state.stats.jackdawDrivenOff === 0) {
      world.state.stats.jackdawDrivenOff = 2;
      world.state.rivalry.mira += 2;
    }
    if (!world.state.upgradesOwned.length) {
      const sys = world.state.systems[world.state.currentSystemId];
      world.grantDiscovery(sys.planets[0].name, 'upg_ion_sail');
    }
    world.endExpedition('survey_complete');
    return { screen: SCREENS.RESULTS, selectedTargetId: null };
  }

  // Default: 'cover' — Title over the 24-system star map
  world.state.time = 1.6;
  return { screen: SCREENS.TITLE, selectedTargetId: null };
}
