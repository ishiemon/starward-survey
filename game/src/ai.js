// Drone AI (including ace pirate JACKDAW), solar storm front sweep, void rift gravity,
// and deterministic autopilot controller. Pure simulation — zero DOM references.

import { HAZARDS, SHIP, WORLD } from './config.js';

export const JACKDAW_TAUNTS = [
  "JACKDAW: That fuel tank's mine, Kestrel!",
  'JACKDAW: Nice ring-sail, Hoshino. Mind if I clip it?',
  'JACKDAW: Outta my sector, survey canary!',
  'JACKDAW: MIRA still counting? Watch this strafe!',
];

export function hasUpgrade(state, id) {
  return state.upgradesOwned.includes(id);
}

export function applyHullDamage(state, rawAmount, causeLabel) {
  if (rawAmount <= 0 || state.ship.hull <= 0) return 0;
  const mult = hasUpgrade(state, 'hull_plating') ? 0.5 : 1;
  const dmg = Math.min(state.ship.hull, rawAmount * mult);
  state.ship.hull = Math.max(0, state.ship.hull - dmg);
  state.stats.hullLost += dmg;
  state.ship.hitFlash = 0.35;
  if (causeLabel) {
    state.lastDamageCause = causeLabel;
  }
  return dmg;
}

export function updateStorm(state, sys, dt) {
  const storm = sys.storm;
  if (!storm) return;
  storm.phase += dt * 1.4;
  storm.x += storm.vx * dt;
  if (storm.x - storm.width * 0.5 > WORLD.width + 260) {
    storm.x = -storm.width * 0.5 - 240;
  }

  const ship = state.ship;
  const inside = Math.abs(ship.x - storm.x) <= storm.width * 0.5;
  if (inside) {
    storm.shipWasInside = true;
    if (!hasUpgrade(state, 'storm_aegis')) {
      const fuelDrain = Math.min(ship.fuel, HAZARDS.stormFuelPerSec * dt);
      ship.fuel = Math.max(0, ship.fuel - fuelDrain);
      state.stats.fuelSpentHazard += fuelDrain;
      applyHullDamage(state, HAZARDS.stormHullPerSec * dt, 'Solar Storm Front');
    }
    if (state.miraBubble.timer <= 0.1) {
      state.miraBubble = {
        text: hasUpgrade(state, 'storm_aegis')
          ? 'MIRA: Storm Aegis holding—coronal plasma deflected!'
          : 'MIRA: Inside solar storm front! Thrust clear!',
        mood: hasUpgrade(state, 'storm_aegis') ? 'calm' : 'warn',
        timer: 2.2,
      };
    }
  } else if (storm.shipWasInside) {
    storm.shipWasInside = false;
    state.stats.stormsSurvived += 1;
  }
}

export function updateRifts(state, sys, dt) {
  const ship = state.ship;
  const stabMult = hasUpgrade(state, 'rift_stabilizer') ? 0.35 : 1.0;

  for (let i = 0; i < sys.rifts.length; i++) {
    const rift = sys.rifts[i];
    rift.phase += dt * 2.1;
    const dx = rift.x - ship.x;
    const dy = rift.y - ship.y;
    const distSq = dx * dx + dy * dy;
    const dist = Math.sqrt(distSq);

    if (dist > 1 && dist < rift.pullRadius) {
      const falloff = 1 - dist / rift.pullRadius;
      const pull = HAZARDS.riftPull * falloff * stabMult;
      ship.vx += (dx / dist) * pull * dt;
      ship.vy += (dy / dist) * pull * dt;
    }

    if (dist < rift.coreRadius) {
      applyHullDamage(state, HAZARDS.riftCoreDamagePerSec * dt, 'Void Rift Core');
      if (state.miraBubble.timer <= 0.1) {
        state.miraBubble = {
          text: 'MIRA: Gravity shear from the Void Rift—pulling away!',
          mood: 'warn',
          timer: 2.0,
        };
      }
    }
  }
}

export function updateDrones(state, sys, dt, empPulse) {
  const ship = state.ship;
  const slowMult = hasUpgrade(state, 'drone_scrambler') ? 0.65 : 1.0;
  const empRadius = HAZARDS.empRange * (hasUpgrade(state, 'pulse_amp') ? 1.6 : 1.0);

  for (let i = 0; i < sys.drones.length; i++) {
    const drone = sys.drones[i];
    if (drone.stunTimer > 0) drone.stunTimer = Math.max(0, drone.stunTimer - dt);
    if (drone.tauntTimer > 0) drone.tauntTimer = Math.max(0, drone.tauntTimer - dt);

    const dx = ship.x - drone.x;
    const dy = ship.y - drone.y;
    const dist = Math.hypot(dx, dy) || 1;

    if (empPulse && dist < empRadius) {
      drone.stunTimer = drone.isAce ? 2.8 : 2.2;
      const push = drone.isAce ? 320 : 280;
      drone.vx = -(dx / dist) * push;
      drone.vy = -(dy / dist) * push;
      if (drone.isAce) {
        state.stats.jackdawDrivenOff += 1;
        state.rivalry.mira += 1;
        drone.tauntText = 'JACKDAW: Gah! That scan pulse fried my gyros!';
        drone.tauntTimer = 2.6;
        state.miraBubble = {
          text: `MIRA: Drove JACKDAW back! Score MIRA ${state.rivalry.mira} — ${state.rivalry.jackdaw} JACKDAW.`,
          mood: 'happy',
          timer: 3.0,
        };
      }
    }

    if (drone.stunTimer > 0) {
      drone.x += drone.vx * dt;
      drone.y += drone.vy * dt;
      drone.vx *= Math.pow(0.25, dt);
      drone.vy *= Math.pow(0.25, dt);
    } else if (dist < drone.aggroRadius) {
      const targetSpeed = drone.speed * slowMult;
      const desiredVx = (dx / dist) * targetSpeed;
      const desiredVy = (dy / dist) * targetSpeed;
      const blend = Math.min(1, dt * 2.8);
      drone.vx += (desiredVx - drone.vx) * blend;
      drone.vy += (desiredVy - drone.vy) * blend;
      drone.x += drone.vx * dt;
      drone.y += drone.vy * dt;
      drone.angle = Math.atan2(drone.vy, drone.vx);

      if (drone.isAce && dist < 440 && drone.tauntCooldown <= 0) {
        const idx = Math.floor((state.time * 10 + i) % JACKDAW_TAUNTS.length);
        drone.tauntText = JACKDAW_TAUNTS[idx];
        drone.tauntTimer = 2.8;
        drone.tauntCooldown = 7.5;
      }
    } else {
      // Orbit patrol around home anchor
      drone.patrolAngle += dt * 0.7;
      const tx = drone.anchorX + Math.cos(drone.patrolAngle) * 140;
      const ty = drone.anchorY + Math.sin(drone.patrolAngle) * 140;
      const pdx = tx - drone.x;
      const pdy = ty - drone.y;
      const pdist = Math.hypot(pdx, pdy) || 1;
      const spd = drone.speed * 0.45 * slowMult;
      drone.vx = (pdx / pdist) * spd;
      drone.vy = (pdy / pdist) * spd;
      drone.x += drone.vx * dt;
      drone.y += drone.vy * dt;
      drone.angle = Math.atan2(drone.vy, drone.vx);
    }

    if (drone.tauntCooldown > 0) drone.tauntCooldown = Math.max(0, drone.tauntCooldown - dt);

    drone.x = Math.max(WORLD.margin, Math.min(WORLD.width - WORLD.margin, drone.x));
    drone.y = Math.max(WORLD.margin, Math.min(WORLD.height - WORLD.margin, drone.y));

    if (drone.stunTimer <= 0 && ship.invulnTimer <= 0 && dist < SHIP.radius + drone.radius) {
      applyHullDamage(state, HAZARDS.droneDamage, drone.name);
      ship.invulnTimer = SHIP.invulnTime;
      ship.vx += (dx / dist) * 180;
      ship.vy += (dy / dist) * 180;
      drone.vx = -(dx / dist) * 160;
      drone.vy = -(dy / dist) * 160;
      if (drone.isAce) {
        state.rivalry.jackdaw += 1;
        drone.tauntText = 'JACKDAW: Tagged you, Kestrel! Point to me!';
        drone.tauntTimer = 2.4;
        state.miraBubble = {
          text: `MIRA: JACKDAW clipped our shields! (${state.rivalry.mira}-${state.rivalry.jackdaw})`,
          mood: 'warn',
          timer: 2.5,
        };
      }
    }
  }
}

export function chooseAutopilotControls(state) {
  const sys = state.systems[state.currentSystemId];
  const ship = state.ship;
  const scanRange = SHIP.scanRadius * (hasUpgrade(state, 'deep_scanner') ? 1.5 : 1.0);

  // Priority 1: nearest unscanned planet
  let target = null;
  let bestDist = Infinity;
  let targetKind = 'none';

  for (let i = 0; i < sys.planets.length; i++) {
    const p = sys.planets[i];
    if (!p.scanned) {
      const d = Math.hypot(p.x - ship.x, p.y - ship.y) - p.radius;
      if (d < bestDist) {
        bestDist = d;
        target = p;
        targetKind = 'planet';
      }
    }
  }

  // Priority 2: nearest unsampled site on a scanned planet
  if (!target) {
    for (let i = 0; i < sys.planets.length; i++) {
      const p = sys.planets[i];
      if (!p.scanned) continue;
      for (let j = 0; j < p.sites.length; j++) {
        const s = p.sites[j];
        if (!s.sampled) {
          const sx = p.x + Math.cos(s.orbitAngle) * s.orbitDist;
          const sy = p.y + Math.sin(s.orbitAngle) * s.orbitDist;
          const d = Math.hypot(sx - ship.x, sy - ship.y);
          if (d < bestDist) {
            bestDist = d;
            target = { x: sx, y: sy };
            targetKind = 'site';
          }
        }
      }
    }
  }

  if (!target) {
    return { dx: 0, dy: 0, scan: false, sample: false };
  }

  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy) || 1;

  // Gently avoid void rift cores and asteroids
  let avoidX = 0;
  let avoidY = 0;
  for (let i = 0; i < sys.rifts.length; i++) {
    const r = sys.rifts[i];
    const rdx = ship.x - r.x;
    const rdy = ship.y - r.y;
    const rdist = Math.hypot(rdx, rdy) || 1;
    if (rdist < r.coreRadius + 130) {
      const w = (r.coreRadius + 130 - rdist) / 130;
      avoidX += (rdx / rdist) * w * 1.6;
      avoidY += (rdy / rdist) * w * 1.6;
    }
  }
  for (let i = 0; i < sys.asteroids.length; i++) {
    const a = sys.asteroids[i];
    const adx = ship.x - a.x;
    const ady = ship.y - a.y;
    const adist = Math.hypot(adx, ady) || 1;
    if (adist < a.radius + 95) {
      const w = (a.radius + 95 - adist) / 95;
      avoidX += (adx / adist) * w * 1.2;
      avoidY += (ady / adist) * w * 1.2;
    }
  }

  const wantScan = targetKind === 'planet' && bestDist <= scanRange * 0.85 && ship.fuel >= SHIP.scanCost;
  const wantSample = targetKind === 'site' && bestDist <= SHIP.sampleRadius * 0.88 && ship.fuel >= SHIP.sampleCost;

  if (wantScan || wantSample) {
    return { dx: 0, dy: 0, scan: wantScan, sample: wantSample };
  }

  const steerX = dx / dist + avoidX;
  const steerY = dy / dist + avoidY;
  const mag = Math.hypot(steerX, steerY) || 1;
  return {
    dx: steerX / mag,
    dy: steerY / mag,
    scan: false,
    sample: false,
  };
}
