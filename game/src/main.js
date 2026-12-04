// Bootstraps STARWARD SURVEY: fixed 1/60 s simulation loop, screen state machine,
// audio hooks, accessible status announcements, and deterministic ?shot= staging.

import { createAudio } from './audio.js';
import { SCREENS, STEP } from './config.js';
import { createInput } from './input.js';
import { normalizeSeed } from './random.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { createWorld } from './world.js';

const MAX_FRAME = 0.25;

function hitRect(rect, pt) {
  return Boolean(rect && pt && pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h);
}

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = params.get('seed');
const seed = seedParam !== null ? normalizeSeed(Number.parseInt(seedParam, 10)) : 1;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

if (shot) {
  const staged = stageShot(shot, world);
  let painted = 0;
  function paintShot() {
    renderer.draw(world, staged.screen, {
      selectedTargetId: staged.selectedTargetId,
      muted: false,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paintShot);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paintShot);
} else {
  const input = createInput(canvas);
  const audio = createAudio();
  let screen = SCREENS.TITLE;
  let selectedTargetId = null;
  let accumulator = 0;
  let lastNow = performance.now();

  function defaultTargetForMap() {
    const cur = world.state.systems[world.state.currentSystemId];
    const unvisited = cur.neighbors.find((id) => !world.state.systems[id].visited);
    return unvisited ?? cur.neighbors[0] ?? world.state.currentSystemId;
  }

  function startExpedition() {
    world.reset();
    accumulator = 0;
    screen = SCREENS.PLAY;
    selectedTargetId = null;
    audio.playClick();
    announce(`STARWARD SURVEY launched. ${world.getSubmissionTitle()}`);
  }

  function openMap() {
    screen = SCREENS.MAP;
    selectedTargetId = defaultTargetForMap();
    audio.setThrust(false);
    audio.playClick();
    announce(`Star Map opened. Current system ${world.state.systems[world.state.currentSystemId].name}.`);
  }

  function openRoute(targetId) {
    const cur = world.state.systems[world.state.currentSystemId];
    if (!cur.neighbors.includes(targetId)) return;
    selectedTargetId = targetId;
    screen = SCREENS.ROUTE;
    audio.playClick();
    announce(`Route decision to ${world.state.systems[targetId].name}.`);
  }

  function executeJump(routeKind) {
    if (selectedTargetId === null) return;
    const res = world.jumpToSystem(selectedTargetId, routeKind);
    if (!res.ok) {
      audio.playHit();
      announce(`Jump unavailable: ${res.reason}`);
      return;
    }
    audio.playJump();
    if (world.state.ended) {
      screen = SCREENS.RESULTS;
      announce(`Expedition complete. Grade ${world.state.report?.grade ?? 'C'}.`);
    } else {
      screen = SCREENS.PLAY;
      announce(`Arrived in ${world.state.systems[world.state.currentSystemId].name}, Sol ${world.state.sols}.`);
    }
  }

  function finishExpedition() {
    world.endExpedition('manual_return');
    screen = SCREENS.RESULTS;
    audio.setThrust(false);
    audio.playDiscovery('rare');
    announce(`Expedition report ready. Grade ${world.state.report?.grade ?? 'C'}.`);
  }

  function handleUiInputs() {
    if (input.consumePress('KeyM')) {
      const m = audio.toggleMute();
      announce(m ? 'Audio muted.' : 'Audio unmuted.');
    }

    const click = input.consumeClick();
    const hits = renderer.getHitTargets();

    if (screen === SCREENS.TITLE) {
      if (input.consumePress('Enter') || input.consumePress('Space') || hitRect(hits.titleLaunch, click) || click) {
        startExpedition();
      }
      return;
    }

    if (screen === SCREENS.RESULTS) {
      if (input.consumePress('Enter') || hitRect(hits.resultsRestartBtn, click)) {
        startExpedition();
      }
      return;
    }

    if (screen === SCREENS.PAUSED) {
      if (input.consumePress('KeyP') || input.consumePress('Enter') || input.consumePress('Escape') || click) {
        screen = SCREENS.PLAY;
        announce('Survey resumed.');
      }
      return;
    }

    if (screen === SCREENS.PLAY) {
      if (input.consumePress('KeyP')) {
        screen = SCREENS.PAUSED;
        audio.setThrust(false);
        announce('Paused.');
        return;
      }
      if (hitRect(hits.playMuteBtn, click)) {
        const m = audio.toggleMute();
        announce(m ? 'Audio muted.' : 'Audio unmuted.');
        return;
      }
      if (input.consumePress('Tab') || input.consumePress('KeyJ') || hitRect(hits.playStarMapBtn, click)) {
        openMap();
      }
      return;
    }

    if (screen === SCREENS.MAP) {
      if (input.consumePress('Escape') || input.consumePress('Tab') || input.consumePress('KeyJ') || hitRect(hits.mapEnterSystem, click)) {
        screen = SCREENS.PLAY;
        audio.playClick();
        return;
      }
      if (hitRect(hits.mapEndRun, click)) {
        finishExpedition();
        return;
      }
      const cur = world.state.systems[world.state.currentSystemId];
      if (input.consumePress('ArrowRight') || input.consumePress('ArrowDown')) {
        const idx = cur.neighbors.indexOf(selectedTargetId);
        selectedTargetId = cur.neighbors[(idx + 1) % cur.neighbors.length] ?? selectedTargetId;
      } else if (input.consumePress('ArrowLeft') || input.consumePress('ArrowUp')) {
        const idx = cur.neighbors.indexOf(selectedTargetId);
        selectedTargetId = cur.neighbors[(idx - 1 + cur.neighbors.length) % cur.neighbors.length] ?? selectedTargetId;
      }
      if (click) {
        for (let i = 0; i < hits.mapNodes.length; i++) {
          const n = hits.mapNodes[i];
          if (Math.hypot(click.x - n.x, click.y - n.y) <= n.r) {
            selectedTargetId = n.id;
            audio.playClick();
            break;
          }
        }
      }
      if (input.consumePress('Enter') || hitRect(hits.mapPlanJump, click)) {
        if (selectedTargetId !== null && cur.neighbors.includes(selectedTargetId)) {
          openRoute(selectedTargetId);
        }
      }
      return;
    }

    if (screen === SCREENS.ROUTE) {
      if (input.consumePress('Escape') || hitRect(hits.routeBackBtn, click)) {
        screen = SCREENS.MAP;
        audio.playClick();
        return;
      }
      if (input.consumePress('Digit1')) executeJump('direct');
      else if (input.consumePress('Digit2')) executeJump('slingshot');
      else if (input.consumePress('Digit3')) executeJump('long');
      else if (click) {
        for (let i = 0; i < hits.routeCards.length; i++) {
          if (hitRect(hits.routeCards[i], click) && hits.routeCards[i].enabled) {
            executeJump(hits.routeCards[i].kind);
            break;
          }
        }
      }
    }
  }

  function stepSimulation() {
    if (screen === SCREENS.TITLE) {
      world.state.time += STEP;
      return;
    }
    if (screen !== SCREENS.PLAY) {
      world.state.time += STEP;
      audio.setThrust(false);
      return;
    }

    const st = world.state;
    const shipScreenPos = {
      x: st.ship.x - st.camera.x,
      y: st.ship.y - st.camera.y,
    };
    const controls = input.getFlightControls(shipScreenPos);
    const res = world.step(STEP, controls);

    audio.setThrust(st.ship.thrusting);
    if (st.ship.scanning || st.ship.sampling) {
      audio.playScanTick(st.time);
    }

    for (let i = 0; i < res.events.length; i++) {
      const ev = res.events[i];
      if (ev && typeof ev === 'object' && ev.discoveryName) {
        audio.playDiscovery(ev.rarity);
        announce(`Discovery: ${ev.discoveryName}, plus ${ev.rawFuel} fuel.`);
      } else if (ev === 'hit') {
        audio.playHit();
      } else if (ev === 'ended') {
        audio.setThrust(false);
        screen = SCREENS.RESULTS;
        announce(`Expedition ended. Grade ${st.report?.grade ?? 'C'}.`);
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - lastNow) / 1000, MAX_FRAME);
    lastNow = now;

    handleUiInputs();
    if (screen !== SCREENS.PAUSED) {
      while (accumulator >= STEP) {
        stepSimulation();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }

    renderer.draw(world, screen, {
      selectedTargetId,
      pointer: input.pointer,
      muted: audio.isMuted(),
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREENS.PLAY) {
      screen = SCREENS.PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    }
  });

  announce('STARWARD SURVEY ready. Press Enter or click Launch Survey.');
  requestAnimationFrame(frame);
}
