// Canvas 2D renderer for STARWARD SURVEY (1280x720 logical space).
// Draws Title/Cover, System Play, Star Map, Route Depth, Results Report, and Paused overlay.
// Purely deterministic — procedural backdrops derive from world.seed.

import { DISCOVERIES, HOOK_LINE, MEDALS, UPGRADES } from './catalogue.js';
import { CANVAS, PALETTE as P, RARITY_COLORS, RARITY_LABELS, SCREENS, SHIP, WORLD } from './config.js';
import { createRandom } from './random.js';
import { getSignboardCounts } from './world.js';
import { hasUpgrade } from './ai.js';

const FONT_UI = '"Segoe UI", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"Consolas", "Cascadia Mono", ui-monospace, monospace';
const TAU = Math.PI * 2;
const STORM_SKEW = 115;
const fu = (w, s) => `${w} ${s}px ${FONT_UI}`;
const fm = (w, s) => `${w} ${s}px ${FONT_MONO}`;

function txt(ctx, str, x, y, color, font, align = 'left', base = 'top', maxW) {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (maxW) ctx.fillText(str, x, y, maxW);
  else ctx.fillText(str, x, y);
}

function circ(ctx, x, y, r, fill, stroke, lw = 2) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function poly(ctx, pts, fill, stroke, lw = 2) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    if (i === 0) ctx.moveTo(pts[i], pts[i + 1]);
    else ctx.lineTo(pts[i], pts[i + 1]);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPanel(ctx, x, y, w, h, border = P.border, fill = P.bgPanel, radius = 10) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.restore();
}

function fitText(ctx, text, maxWidth, startSize, minSize, weight = '800', family = FONT_UI) {
  for (let size = startSize; size > minSize; size -= 1) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
  }
  return minSize;
}

function fitTxt(ctx, str, x, y, maxW, color, startSz, minSz, weight = '800', family = FONT_UI, align = 'left', base = 'top') {
  const sz = fitText(ctx, str, maxW, startSz, minSz, weight, family);
  txt(ctx, str, x, y, color, `${weight} ${sz}px ${family}`, align, base, maxW);
}

function wrapText(ctx, text, maxWidth, font) {
  ctx.font = font;
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) line = test;
    else { lines.push(line); line = words[i]; }
  }
  lines.push(line);
  return lines;
}

function drawButton(ctx, rect, label, accent = P.cyan, enabled = true, sublabel = null) {
  ctx.save();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 8);
  ctx.fillStyle = enabled ? 'rgba(13,30,56,0.94)' : 'rgba(18,22,34,0.72)';
  ctx.fill();
  ctx.lineWidth = enabled ? 2 : 1;
  ctx.strokeStyle = enabled ? accent : 'rgba(120,140,170,0.35)';
  ctx.stroke();
  const sz = fitText(ctx, label, rect.w - 16, 15, 11, '700', FONT_UI);
  txt(ctx, label, rect.x + rect.w * 0.5, rect.y + (sublabel ? rect.h * 0.38 : rect.h * 0.5), enabled ? P.textBright : P.textDim, fu(700, sz), 'center', 'middle', rect.w - 16);
  if (sublabel) txt(ctx, sublabel, rect.x + rect.w * 0.5, rect.y + rect.h * 0.72, enabled ? accent : P.textDim, fm(600, 11), 'center', 'middle', rect.w - 16);
  ctx.restore();
}

function buildStarfield(seed) {
  const rng = createRandom(seed ^ 0x9e3779b9);
  const stars = [], clouds = [];
  const tints = ['#eef6ff', '#bfe7ff', '#ffe2b0', '#c7d2fe'];
  const cPal = ['rgba(45,118,195,0.14)', 'rgba(130,72,195,0.12)', 'rgba(32,158,152,0.11)', 'rgba(218,126,48,0.08)'];
  for (let i = 0; i < 240; i++) {
    stars.push({ x: rng.range(0, CANVAS.width), y: rng.range(0, CANVAS.height), r: rng.range(0.7, 2.2), depth: rng.range(0.12, 0.55), alpha: rng.range(0.35, 0.95), tint: rng.pick(tints) });
  }
  for (let i = 0; i < 8; i++) {
    clouds.push({ x: rng.range(120, CANVAS.width - 120), y: rng.range(80, CANVAS.height - 80), rx: rng.range(210, 420), ry: rng.range(130, 260), color: cPal[i % cPal.length] });
  }
  return { stars, clouds };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = CANVAS.width;
  canvas.height = CANVAS.height;

  let cachedSeed = -1;
  let backdrop = null;
  const hitTargets = {
    titleLaunch: null, mapNodes: [], mapEnterSystem: null, mapPlanJump: null, mapEndRun: null,
    playStarMapBtn: null, playMuteBtn: null, routeCards: [], routeBackBtn: null, resultsRestartBtn: null,
  };

  function ensureBackdrop(seed) {
    if (cachedSeed !== seed || !backdrop) { cachedSeed = seed; backdrop = buildStarfield(seed); }
  }

  function drawBackdrop(camX, camY, time) {
    const grad = ctx.createLinearGradient(0, 0, CANVAS.width, CANVAS.height);
    grad.addColorStop(0, '#040711');
    grad.addColorStop(0.55, '#091124');
    grad.addColorStop(1, '#070b18');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);

    for (const c of backdrop.clouds) {
      const cx = ((c.x - camX * 0.05) % (CANVAS.width + 300) + CANVAS.width + 300) % (CANVAS.width + 300) - 150;
      const cy = ((c.y - camY * 0.05) % (CANVAS.height + 240) + CANVAS.height + 240) % (CANVAS.height + 240) - 120;
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, c.rx);
      g.addColorStop(0, c.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, c.rx, c.ry, 0.25, 0, TAU);
      ctx.fill();
    }

    for (let i = 0; i < backdrop.stars.length; i++) {
      const s = backdrop.stars[i];
      const sx = ((s.x - camX * s.depth) % CANVAS.width + CANVAS.width) % CANVAS.width;
      const sy = ((s.y - camY * s.depth) % CANVAS.height + CANVAS.height) % CANVAS.height;
      ctx.globalAlpha = s.alpha * (0.78 + 0.22 * Math.sin(time * 2.2 + i * 1.7));
      circ(ctx, sx, sy, s.r, s.tint);
    }
    ctx.globalAlpha = 1;
  }

  // KESTREL survey ship: dart fuselage encircled by golden-cyan ring-sail (~204px long at scale=1.0).
  function drawKestrel(x, y, angle, scale, thrusting, time, hitFlash = 0, scanGlow = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    const plumeLen = (thrusting ? 78 : 26) * (0.85 + 0.3 * Math.sin(time * 36));
    for (const py of [-20, 20]) {
      const pg = ctx.createLinearGradient(-46, py, -46 - plumeLen, py);
      pg.addColorStop(0, 'rgba(255,245,200,0.95)');
      pg.addColorStop(0.35, 'rgba(56,232,255,0.88)');
      pg.addColorStop(1, 'rgba(56,232,255,0)');
      poly(ctx, [-46, py - 8, -46 - plumeLen, py, -46, py + 8], pg);
    }

    ctx.strokeStyle = '#94b8d8';
    ctx.lineWidth = 4;
    for (const a of [0.65, -0.65, 2.45, -2.45]) {
      ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * 58); ctx.stroke();
    }

    ctx.beginPath(); ctx.ellipse(-6, 0, 44, 62, 0, 0, TAU);
    ctx.strokeStyle = scanGlow ? '#38e8ff' : '#ffd166'; ctx.lineWidth = 7; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-6, 0, 38, 55, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(56,232,255,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();

    poly(ctx, [46, 0, -34, -42, -56, -28, -38, 0, -56, 28, -34, 42], hitFlash > 0 ? '#ff6b8b' : '#243c5e', '#89c4ff', 2);

    ctx.fillStyle = '#334e73';
    for (const py of [-20, 20]) {
      roundRectPath(ctx, -56, py - 7, 30, 14, 4);
      ctx.fill(); ctx.strokeStyle = '#6fb8ff'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    const hullGrad = ctx.createLinearGradient(-58, -16, 98, 16);
    hullGrad.addColorStop(0, '#a8c7e8');
    hullGrad.addColorStop(0.55, '#eef6ff');
    hullGrad.addColorStop(1, '#79d2ff');
    poly(ctx, [98, 0, 24, -17, -58, -13, -46, 0, -58, 13, 24, 17], hitFlash > 0 ? '#ffb3c1' : hullGrad, '#ffffff', 1.6);
    poly(ctx, [56, 0, 10, -7, -22, -6, -22, 6, 10, 7], '#ffb43b');

    const visorGrad = ctx.createLinearGradient(22, -6, 62, 6);
    visorGrad.addColorStop(0, '#0c2340');
    visorGrad.addColorStop(1, '#38e8ff');
    ctx.beginPath(); ctx.ellipse(40, 0, 19, 6.5, 0, 0, TAU);
    ctx.fillStyle = visorGrad; ctx.fill();
    ctx.strokeStyle = '#bdf4ff'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }

  function drawRingArc(planet, r, startA, endA, alphaOuter, alphaInner) {
    ctx.save();
    ctx.rotate(planet.ringTilt);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.95, r * 0.44, 0, startA, endA);
    ctx.strokeStyle = planet.palette.ring; ctx.globalAlpha = alphaOuter; ctx.lineWidth = Math.max(8, r * 0.14); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.62, r * 0.36, 0, startA, endA);
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = alphaInner; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
  }

  function drawPlanet(planet, sx, sy, time, showLabel = true) {
    const r = planet.radius;
    ctx.save();
    ctx.translate(sx, sy);
    if (planet.hasRing) drawRingArc(planet, r, Math.PI, TAU, 0.72, 0.32);

    const halo = ctx.createRadialGradient(0, 0, r * 0.85, 0, 0, r * 1.32);
    halo.addColorStop(0, planet.palette.atmos);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.34;
    circ(ctx, 0, 0, r * 1.32, halo);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.clip();
    const sg = ctx.createRadialGradient(-r * 0.36, -r * 0.36, r * 0.12, 0, 0, r * 1.15);
    sg.addColorStop(0, planet.palette.accent);
    sg.addColorStop(0.55, planet.palette.base);
    sg.addColorStop(1, '#070b14');
    ctx.fillStyle = sg;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    if (planet.bands) {
      ctx.globalAlpha = 0.28; ctx.fillStyle = planet.palette.accent;
      for (let b = -3; b <= 3; b++) ctx.fillRect(-r, b * r * 0.24, r * 2, r * 0.1);
      ctx.globalAlpha = 1;
    }
    if (planet.craters) {
      const crng = createRandom(planet.craterSeed);
      for (let c = 0; c < 6; c++) {
        circ(ctx, crng.range(-r * 0.55, r * 0.45), crng.range(-r * 0.55, r * 0.55), crng.range(r * 0.08, r * 0.19), 'rgba(5,8,16,0.32)', 'rgba(255,255,255,0.16)', 1.5);
      }
    }
    ctx.strokeStyle = planet.palette.atmos; ctx.globalAlpha = 0.5; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r - 1, -Math.PI * 0.85, Math.PI * 0.15); ctx.stroke();
    ctx.restore();

    if (planet.hasRing) drawRingArc(planet, r, 0, Math.PI, 0.88, 0.42);

    if (planet.scanned && planet.sites) {
      for (let i = 0; i < planet.sites.length; i++) {
        const site = planet.sites[i];
        const ox = Math.cos(site.orbitAngle) * site.orbitDist, oy = Math.sin(site.orbitAngle) * site.orbitDist;
        ctx.save(); ctx.translate(ox, oy);
        circ(ctx, 0, 0, 12, site.sampled ? '#475569' : '#0b1830', site.sampled ? '#64748b' : P.gold, 2);
        txt(ctx, site.icon, 0, 0.5, site.sampled ? '#94a3b8' : P.gold, fm(700, 10), 'center', 'middle');
        if (!site.sampled) circ(ctx, 0, 0, 14 + 3 * Math.sin(time * 4 + i), null, 'rgba(255,209,102,0.45)', 1.2);
        ctx.restore();
      }
    }

    if (showLabel) {
      const labelY = r + (planet.hasRing ? 28 : 22);
      ctx.font = fu(700, 12);
      const pillW = Math.max(138, ctx.measureText(planet.name).width + 36);
      drawPanel(ctx, -pillW * 0.5, labelY, pillW, 32, planet.scanned ? P.emerald : P.cyan, 'rgba(8,14,28,0.85)', 6);
      txt(ctx, planet.name, 0, labelY + 11, P.textBright, fu(700, 12), 'center', 'middle');
      txt(ctx, `${planet.scanned ? 'SCANNED' : 'UNSCANNED'} · ${planet.typeLabel.split(' ')[0].toUpperCase()}`, 0, labelY + 24, planet.scanned ? P.emerald : P.cyan, fm(600, 10), 'center', 'middle');
    }
    ctx.restore();
  }

  function drawDrone(drone, sx, sy) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.save();
    ctx.rotate(drone.angle);
    if (drone.isAce) {
      poly(ctx, [32, 0, -14, -24, -26, -12, -10, 0, -26, 12, -14, 24], drone.stunTimer > 0 ? '#78716c' : '#9f1239', '#ff4d6d', 2.2);
      poly(ctx, [14, 0, -6, -7, -6, 7], '#fbbf24');
    } else {
      poly(ctx, [20, 0, -14, -15, -8, 0, -14, 15], drone.stunTimer > 0 ? '#64748b' : '#7f1d1d', '#fb7185', 1.8);
    }
    ctx.restore();
    const tagW = drone.isAce ? 124 : 132;
    drawPanel(ctx, -tagW * 0.5, drone.radius + 8, tagW, 20, drone.isAce ? P.amber : P.crimson, 'rgba(20,8,16,0.9)', 5);
    txt(ctx, drone.isAce ? 'JACKDAW [ACE]' : drone.name, 0, drone.radius + 18, drone.isAce ? P.gold : '#fecdd3', fm(700, 10), 'center', 'middle');
    ctx.restore();
  }

  function drawDroneTaunt(drone, sx, sy, topY, logX) {
    if (!(drone.tauntTimer > 0 && drone.tauntText)) return;
    const font = fu(700, 11);
    const lines = wrapText(ctx, drone.tauntText, 248, font);
    if (!lines.length) return;
    ctx.font = font;
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bw = Math.max(120, Math.ceil(maxW) + 22);
    const bh = 10 + lines.length * 15;
    let bx = Math.max(18, Math.min(logX - 10 - bw, sx - bw * 0.5));
    let by = Math.max(topY + 4, Math.min(CANVAS.height - 104 - bh, sy - drone.radius - 12 - bh));
    if (bx < 342 && by < topY + 194) {
      if (sy < topY + 194 && 342 + bw <= logX - 10) bx = 342;
      else by = Math.min(CANVAS.height - 104 - bh, topY + 196);
    }
    drawPanel(ctx, bx, by, bw, bh, P.crimson, 'rgba(34,8,18,0.95)', 6);
    lines.forEach((l, i) => txt(ctx, l, bx + bw * 0.5, by + 12 + i * 15, '#ffe4e6', font, 'center', 'middle'));
  }

  function drawVoidRift(rift, sx, sy) {
    ctx.save();
    ctx.translate(sx, sy);
    const outerR = Math.min(rift.pullRadius * 0.34, rift.coreRadius * 1.62);
    const aura = ctx.createRadialGradient(0, 0, rift.coreRadius * 0.4, 0, 0, outerR);
    aura.addColorStop(0, 'rgba(192,132,252,0.36)');
    aura.addColorStop(0.65, 'rgba(147,51,234,0.16)');
    aura.addColorStop(1, 'rgba(147,51,234,0)');
    circ(ctx, 0, 0, outerR, aura);

    ctx.strokeStyle = 'rgba(216,180,254,0.55)'; ctx.setLineDash([7, 7]); ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(0, 0, outerR, rift.phase * 0.4, rift.phase * 0.4 + TAU); ctx.stroke();
    ctx.setLineDash([]);

    for (let arm = 0; arm < 4; arm++) {
      const a0 = rift.phase * 0.9 + arm * Math.PI * 0.5;
      ctx.strokeStyle = arm % 2 === 0 ? '#f0abfc' : '#a855f7';
      ctx.lineWidth = arm % 2 === 0 ? 3 : 2.2;
      ctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const t = s / 12, rad = rift.coreRadius * (1.46 - t * 1.02), ang = a0 + t * 2.25;
        const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    for (let ring = 3; ring >= 1; ring--) {
      const rr = rift.coreRadius * (0.62 + ring * 0.28);
      ctx.save();
      ctx.rotate(rift.phase * (ring % 2 === 0 ? 1.1 : -1.4));
      ctx.strokeStyle = ring === 1 ? '#f5d0fe' : ring === 2 ? '#e879f9' : '#9333ea';
      ctx.lineWidth = 3.6 - ring * 0.5;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 1.35); ctx.stroke();
      ctx.restore();
    }

    const core = ctx.createRadialGradient(0, 0, 4, 0, 0, rift.coreRadius * 0.72);
    core.addColorStop(0, '#020108');
    core.addColorStop(0.72, '#2e0654');
    core.addColorStop(1, 'rgba(147,51,234,0)');
    circ(ctx, 0, 0, rift.coreRadius * 0.72, core);
    circ(ctx, 0, 0, rift.coreRadius * 0.44, null, '#f5d0fe', 2.2);
    ctx.restore();
  }

  function drawVoidRiftTag(rift, sx, sy, topY, logX) {
    if (sx < -40 || sx > logX - 10 || sy < topY - 20 || sy > CANVAS.height + 20) return;
    const label = rift.name || 'VOID RIFT';
    const tw = Math.max(96, label.length * 7 + 24);
    const tx = Math.max(18, Math.min(logX - 10 - tw, sx - tw * 0.5));
    let ty = sy + rift.coreRadius + 14;
    if (ty + 22 > CANVAS.height - 10 || (ty + 20 > CANVAS.height - 96 && tx + tw > 158 && tx < 668)) {
      ty = Math.max(topY + 4, sy - rift.coreRadius - 32);
    }
    if (tx < 342 && ty < topY + 194) return;
    drawPanel(ctx, tx, ty, tw, 20, P.violet, 'rgba(18,8,34,0.94)', 5);
    txt(ctx, label, tx + tw * 0.5, ty + 10, '#f3e8ff', fm(700, 10), 'center', 'middle');
  }

  function drawStormFront(storm, camX, time) {
    const sx = storm.x - camX, hw = storm.width * 0.5;
    if (sx + hw + STORM_SKEW < -40 || sx - hw - STORM_SKEW > CANVAS.width + 40) return;
    const H = CANVAS.height, xTop = sx + STORM_SKEW, xBot = sx - STORM_SKEW;
    const len = Math.hypot(2 * STORM_SKEW, H), nx = H / len, ny = (2 * STORM_SKEW) / len;
    ctx.save();
    const g = ctx.createLinearGradient(sx - nx * hw, H * 0.5 - ny * hw, sx + nx * hw, H * 0.5 + ny * hw);
    g.addColorStop(0, 'rgba(255,110,20,0)');
    g.addColorStop(0.24, 'rgba(255,120,32,0.30)');
    g.addColorStop(0.52, 'rgba(255,204,84,0.50)');
    g.addColorStop(0.8, 'rgba(255,110,36,0.38)');
    g.addColorStop(0.9, 'rgba(255,236,156,0.62)');
    g.addColorStop(1, 'rgba(255,92,48,0)');
    poly(ctx, [xTop - hw, 0, xTop + hw, 0, xBot + hw, H, xBot - hw, H], g);

    ctx.strokeStyle = 'rgba(255,232,148,0.78)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(xTop + hw * 0.78, 0); ctx.lineTo(xBot + hw * 0.78, H); ctx.stroke();

    ctx.strokeStyle = 'rgba(255,224,128,0.74)'; ctx.lineWidth = 2;
    for (let arc = 0; arc < 4; arc++) {
      const off = (arc - 1.5) * (hw * 0.36) + Math.sin(time * 2 + arc * 1.9) * 18;
      ctx.beginPath();
      for (let seg = 0; seg <= 10; seg++) {
        const t = seg / 10;
        const bx = xTop + (xBot - xTop) * t + off + Math.sin(time * 7 + seg * 2.1 + arc) * 16;
        if (seg === 0) ctx.moveTo(bx, t * H); else ctx.lineTo(bx, t * H);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStormTag(storm, camX, topY, logX) {
    const sx = storm.x - camX, hw = storm.width * 0.5;
    if (sx + hw + STORM_SKEW < 0 || sx - hw - STORM_SKEW > logX) return;
    const tagW = 158;
    const cxTop = sx + STORM_SKEW * (1 - (2 * (topY + 14)) / CANVAS.height);
    const tagY = cxTop - tagW * 0.5 < 344 ? topY + 202 : topY + 14;
    const bandX = sx + STORM_SKEW * (1 - (2 * tagY) / CANVAS.height);
    const tagX = Math.max(22, Math.min(logX - 12 - tagW, bandX - tagW * 0.5));
    drawPanel(ctx, tagX, tagY, tagW, 22, P.amber, 'rgba(38,18,6,0.94)', 5);
    txt(ctx, 'SOLAR STORM FRONT', tagX + tagW * 0.5, tagY + 11, '#fde68a', fm(700, 10), 'center', 'middle');
  }

  function drawStarMapGraph(systems, currentId, options = {}) {
    const {
      xOff = 0, yOff = 0, scaleX = 1, scaleY = 1,
      selectedId = null, hoverId = null, showRouteCosts = false,
      visitedPath = null, routeArcs = null, getRouteFn = null,
    } = options;
    const toPt = (s) => ({ x: xOff + s.mapX * scaleX, y: yOff + s.mapY * scaleY });

    ctx.save();
    for (let i = 0; i < systems.length; i++) {
      const a = systems[i], pa = toPt(a);
      for (const j of a.neighbors) {
        if (j < i) continue;
        const pb = toPt(systems[j]), curLane = i === currentId || j === currentId;
        ctx.strokeStyle = curLane ? 'rgba(56,232,255,0.55)' : 'rgba(110,150,210,0.28)';
        ctx.lineWidth = curLane ? 2.4 : 1.4;
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
    }

    if (visitedPath && visitedPath.length > 1) {
      ctx.strokeStyle = P.gold; ctx.lineWidth = 3.2; ctx.beginPath();
      visitedPath.forEach((id, i) => { const p = toPt(systems[id]); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.stroke();
    }

    if (routeArcs && selectedId !== null && systems[currentId] && systems[selectedId]) {
      const p0 = toPt(systems[currentId]), p1 = toPt(systems[selectedId]);
      const mx = (p0.x + p1.x) * 0.5, my = (p0.y + p1.y) * 0.5;
      const dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1;
      for (const curve of [{ kind: 'direct', off: 0, col: P.cyan }, { kind: 'slingshot', off: -54, col: P.amber }, { kind: 'long', off: 58, col: P.emerald }]) {
        const opt = routeArcs.find((o) => o.kind === curve.kind);
        if (!opt) continue;
        const cx = mx + (-dy / len) * curve.off, cy = my + (dx / len) * curve.off;
        ctx.strokeStyle = curve.col; ctx.lineWidth = 3.2;
        if (curve.kind === 'long') ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.quadraticCurveTo(cx, cy, p1.x, p1.y); ctx.stroke();
        ctx.setLineDash([]);
        const lx = 0.25 * p0.x + 0.5 * cx + 0.25 * p1.x, ly = 0.25 * p0.y + 0.5 * cy + 0.25 * p1.y;
        const label = `${opt.label} ${opt.fuelCost}F`;
        ctx.font = fm(700, 11);
        const pw = ctx.measureText(label).width + 16;
        drawPanel(ctx, lx - pw * 0.5, ly - 11, pw, 22, curve.col, 'rgba(6,12,24,0.94)', 5);
        txt(ctx, label, lx, ly, curve.col, fm(700, 11), 'center', 'middle');
      }
    }

    for (let i = 0; i < systems.length; i++) {
      const s = systems[i], p = toPt(s), isCur = i === currentId, isNb = systems[currentId]?.neighbors.includes(i);
      if (isCur || i === selectedId || i === hoverId) circ(ctx, p.x, p.y, isCur ? 16 : 14, null, isCur ? P.cyan : P.gold, 2.2);
      const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 15);
      glow.addColorStop(0, s.starType.color); glow.addColorStop(1, 'rgba(0,0,0,0)');
      circ(ctx, p.x, p.y, 15, glow);
      circ(ctx, p.x, p.y, isCur ? 7 : s.visited ? 6 : 5, s.visited ? s.starType.core : s.starType.color);
      if (scaleX > 0.45) {
        txt(ctx, s.name, p.x, p.y + 18, isCur ? P.cyan : isNb ? P.textBright : P.textMuted, fm(700, 10), 'center', 'top');
        if (showRouteCosts && isNb && getRouteFn) {
          const opts = getRouteFn(s.id);
          const minF = Math.min(...opts.map((o) => o.fuelCost)), maxF = Math.max(...opts.map((o) => o.fuelCost));
          txt(ctx, `${minF}-${maxF}F · T${s.danger}`, p.x, p.y + 30, P.amber, fm(600, 9), 'center', 'top');
        }
      }
    }

    if (visitedPath) {
      visitedPath.forEach((id, i) => {
        const p = toPt(systems[id]);
        circ(ctx, p.x, p.y - 11, 7, '#071122', P.gold, 1.6);
        txt(ctx, String(i + 1), p.x, p.y - 10.5, P.gold, fm(700, 9), 'center', 'middle');
      });
    }
    ctx.restore();
  }

  function drawTitle(world) {
    const st = world.state, counts = getSignboardCounts(st);
    drawBackdrop(st.time * 18, st.time * 6, st.time);
    drawStarMapGraph(st.systems, 0, { xOff: 20, yOff: 40, scaleX: 0.98, scaleY: 0.96 });
    drawPlanet({
      name: 'VELA CROWN', typeLabel: 'Ringed Gas Giant',
      palette: { base: '#d99b52', accent: '#ffe1a8', atmos: '#ffd480', ring: '#f0cc93' },
      hasRing: true, ringTilt: -0.28, bands: true, craters: false, radius: 146, scanned: false, sites: [],
    }, 995, 320, st.time, false);
    drawKestrel(535, 355 + Math.sin(st.time * 1.9) * 8, -0.14, 1.32, true, st.time, 0, true);

    drawPanel(ctx, 28, 22, 620, 138, P.borderBright, 'rgba(6,12,26,0.84)', 12);
    txt(ctx, 'SURVEY VESSEL KESTREL-01  ·  CAPTAIN AOI HOSHINO  ·  NAV AI: MIRA', 48, 36, P.cyan, fm(700, 13));
    txt(ctx, 'STARWARD SURVEY', 48, 56, P.textBright, fu(900, 54));
    txt(ctx, 'Chart 24 star systems, outfly pirate ace JACKDAW, and stay fueled through discoveries.', 48, 122, P.textMuted, fu(600, 15));

    drawPanel(ctx, 28, 502, 920, 74, P.amber, 'rgba(18,12,6,0.9)', 10);
    fitTxt(ctx, HOOK_LINE, 50, 539, 876, P.gold, 44, 24, '900', FONT_UI, 'left', 'middle');

    const scaleLine = `${counts.systems} STAR SYSTEMS  /  ${counts.planets} PLANETS  /  ${counts.sites} SITES  /  ${counts.discoveries} DISCOVERIES  /  ${counts.medals} MEDALS`;
    drawPanel(ctx, 28, 592, 920, 54, P.border, 'rgba(7,13,27,0.92)', 10);
    txt(ctx, 'RUNTIME SURVEY SCALE', 48, 601, P.cyan, fm(700, 11));
    fitTxt(ctx, scaleLine, 48, 618, 876, P.textBright, 17, 11, '700', FONT_MONO);

    hitTargets.titleLaunch = { x: 970, y: 556, w: 282, h: 90 };
    drawButton(ctx, hitTargets.titleLaunch, 'LAUNCH SURVEY', P.cyan, true, 'CLICK OR PRESS ENTER');
  }

  function drawPlay(world, muted) {
    const st = world.state, sys = st.systems[st.currentSystemId], ship = st.ship;
    const camX = st.camera.x, camY = st.camera.y;
    drawBackdrop(camX, camY, st.time);

    ctx.save();
    ctx.strokeStyle = 'rgba(56,130,200,0.08)'; ctx.lineWidth = 1;
    for (let gx = -(camX % 220); gx < CANVAS.width; gx += 220) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, CANVAS.height); ctx.stroke(); }
    for (let gy = -(camY % 220); gy < CANVAS.height; gy += 220) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(CANVAS.width, gy); ctx.stroke(); }
    ctx.restore();

    if (sys.storm) drawStormFront(sys.storm, camX, st.time);
    for (const r of sys.rifts) {
      const rx = r.x - camX, ry = r.y - camY;
      if (rx >= -240 && rx <= CANVAS.width + 240 && ry >= -240 && ry <= CANVAS.height + 240) drawVoidRift(r, rx, ry);
    }
    for (const a of sys.asteroids) {
      const ax = a.x - camX, ay = a.y - camY;
      if (ax < -80 || ax > CANVAS.width + 80 || ay < -80 || ay > CANVAS.height + 80) continue;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(a.rot);
      ctx.fillStyle = '#3c4557'; ctx.strokeStyle = '#73829c'; ctx.lineWidth = 2; ctx.beginPath();
      a.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    for (const p of sys.planets) {
      const px = p.x - camX, py = p.y - camY;
      if (px >= -320 && px <= CANVAS.width + 320 && py >= -320 && py <= CANVAS.height + 320) drawPlanet(p, px, py, st.time, true);
    }

    const sx = ship.x - camX, sy = ship.y - camY;
    if (ship.scanWaveTimer > 0) {
      const prog = 1 - ship.scanWaveTimer / 0.65;
      circ(ctx, ship.scanWaveX - camX, ship.scanWaveY - camY, 50 + prog * 340, null, `rgba(56,232,255,${(1 - prog) * 0.85})`, 4);
    }

    if (ship.scanning || ship.sampling) {
      const coneRange = ship.scanning ? SHIP.scanRadius * (hasUpgrade(st, 'deep_scanner') ? 1.5 : 1.0) : SHIP.sampleRadius + 40;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(ship.angle);
      const coneG = ctx.createRadialGradient(40, 0, 10, 40, 0, coneRange);
      coneG.addColorStop(0, ship.scanning ? 'rgba(56,232,255,0.55)' : 'rgba(255,209,102,0.55)');
      coneG.addColorStop(1, 'rgba(56,232,255,0.04)');
      ctx.fillStyle = coneG; ctx.beginPath(); ctx.moveTo(62, 0); ctx.arc(62, 0, coneRange, -0.38, 0.38); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ship.scanning ? '#7ef4ff' : '#ffe28a'; ctx.lineWidth = 2; ctx.stroke();
      const pct = ship.scanning ? ship.scanProgress : ship.sampleProgress;
      ctx.beginPath(); ctx.arc(62, 0, coneRange * pct, -0.36, 0.36); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    for (const tr of ship.trail) {
      const tx = tr.x - camX, ty = tr.y - camY;
      ctx.strokeStyle = `rgba(56,232,255,${Math.max(0, tr.life * 0.9)})`; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - tr.vx * 0.07, ty - tr.vy * 0.07); ctx.stroke();
    }
    ctx.restore();

    drawKestrel(sx, sy, ship.angle, 1.0, ship.thrusting, st.time, ship.hitFlash, ship.scanning);
    for (const d of sys.drones) {
      const dx = d.x - camX, dy = d.y - camY;
      if (dx >= -160 && dx <= CANVAS.width + 160 && dy >= -160 && dy <= CANVAS.height + 160) drawDrone(d, dx, dy);
    }
    for (const pop of st.popups) txt(ctx, pop.text, pop.x - camX, pop.y - camY, pop.color, fm(900, 22), 'center', 'middle');

    if (st.banner) {
      const rc = RARITY_COLORS[st.banner.rarity] ?? P.gold;
      drawPanel(ctx, 18, 12, 1244, 86, rc, 'rgba(10,16,32,0.95)', 10);
      fitTxt(ctx, st.banner.headline, CANVAS.width * 0.5, 40, 1196, rc, 42, 18, '900', FONT_UI, 'center', 'middle');
      fitTxt(ctx, st.banner.subline, CANVAS.width * 0.5, 76, 1196, P.textBright, 15, 11, '600', FONT_UI, 'center', 'middle');
    } else {
      drawPanel(ctx, 18, 12, 1244, 48, P.border, 'rgba(8,14,28,0.88)', 8);
      fitTxt(ctx, `${HOOK_LINE}  —  FLY NEAR A PLANET & HOLD [SPACE] TO SCAN  ·  [E] SAMPLE SITES`, CANVAS.width * 0.5, 36, 1196, P.gold, 17, 11, '800', FONT_UI, 'center', 'middle');
    }

    const topY = st.banner ? 108 : 70;
    drawPanel(ctx, 18, topY, 316, 186, ship.fuelFlash > 0 ? P.amber : P.borderBright, P.bgPanel, 10);
    txt(ctx, `${sys.name}  [TIER ${sys.danger}]   SOL ${st.sols}`, 32, topY + 12, P.cyan, fm(700, 12));
    txt(ctx, `CAPT. ${st.captainName}  ·  MIRA ${st.rivalry.mira}-${st.rivalry.jackdaw} JACKDAW`, 32, topY + 29, P.textMuted, fm(600, 11));
    txt(ctx, `FUEL ${ship.fuel.toFixed(1)} / ${ship.maxFuel}`, 32, topY + 52, P.amber, fm(800, 16));
    if (ship.fuelFlash > 0) txt(ctx, `+${ship.fuelFlashDelta} REFILL!`, 216, topY + 54, '#fef08a', fm(800, 13));
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(32, topY + 74, 286, 14);
    ctx.fillStyle = ship.fuelFlash > 0 ? '#fde047' : P.amber; ctx.fillRect(32, topY + 74, 286 * Math.max(0, Math.min(1, ship.fuel / ship.maxFuel)), 14);
    txt(ctx, `HULL ${Math.round(ship.hull)} / ${ship.maxHull}`, 32, topY + 98, P.emerald, fm(800, 15));
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(32, topY + 118, 286, 12);
    ctx.fillStyle = ship.hull < 35 ? P.crimson : P.emerald; ctx.fillRect(32, topY + 118, 286 * Math.max(0, Math.min(1, ship.hull / ship.maxHull)), 12);
    txt(ctx, `UPGRADES (${st.upgradesOwned.length}):`, 32, topY + 140, P.textMuted, fm(700, 10));
    if (st.upgradesOwned.length === 0) {
      txt(ctx, 'None yet — scan worlds to refit KESTREL', 32, topY + 156, P.textDim, fm(700, 10));
    } else {
      for (let i = 0; i < Math.min(3, st.upgradesOwned.length); i++) {
        const up = UPGRADES.find((u) => u.id === st.upgradesOwned[i]);
        if (!up) continue;
        const bx = 32 + i * 96;
        drawPanel(ctx, bx, topY + 156, 92, 20, P.cyan, 'rgba(14,34,62,0.9)', 4);
        txt(ctx, up.short, bx + 46, topY + 166, P.cyan, fm(700, 9), 'center', 'middle');
      }
    }

    const logX = 952, logW = 310, logH = CANVAS.height - topY - 68;
    drawPanel(ctx, logX, topY, logW, logH, P.border, P.bgPanel, 10);
    txt(ctx, `DISCOVERY LOG (${st.log.length})`, logX + 14, topY + 12, P.cyan, fm(800, 14));
    txt(ctx, `TOTAL EARNED: +${st.stats.rawDiscoveryFuel} FUEL`, logX + 14, topY + 30, P.gold, fm(700, 10));
    st.log.slice(-7).reverse().forEach((e, i) => {
      const ly = topY + 52 + i * 70;
      if (ly + 60 > topY + logH) return;
      const rc = RARITY_COLORS[e.rarity] ?? P.cyan;
      drawPanel(ctx, logX + 10, ly, logW - 20, 64, i === 0 ? rc : 'rgba(90,130,180,0.28)', 'rgba(8,16,32,0.9)', 6);
      txt(ctx, e.discoveryName.slice(0, 27), logX + 18, ly + 8, rc, fu(700, 12));
      txt(ctx, `+${e.rawFuel}F`, logX + logW - 18, ly + 8, P.amber, fm(800, 12), 'right');
      txt(ctx, `SOL ${e.sol} · ${e.systemName.slice(0, 18)}`, logX + 18, ly + 27, P.textMuted, fm(600, 10));
      txt(ctx, e.targetName.slice(0, 26), logX + 18, ly + 43, P.textDim, fm(600, 10));
    });

    const radarY = CANVAS.height - 102;
    drawPanel(ctx, 18, radarY, 132, 86, P.border, 'rgba(6,12,24,0.92)', 8);
    for (const p of sys.planets) circ(ctx, 18 + (p.x / WORLD.width) * 132, radarY + (p.y / WORLD.height) * 86, 3.2, p.scanned ? P.emerald : P.cyan);
    circ(ctx, 18 + (ship.x / WORLD.width) * 132, radarY + (ship.y / WORLD.height) * 86, 4, P.gold);

    if (st.miraBubble?.text) {
      const mbColor = st.miraBubble.mood === 'warn' ? P.crimson : P.cyan;
      let mbSz = 14, mbLines = wrapText(ctx, st.miraBubble.text, 468, fu(600, mbSz));
      if (mbLines.length > 2) { mbSz = 13; mbLines = wrapText(ctx, st.miraBubble.text, 468, fu(600, mbSz)); }
      const step = mbSz + 5, bh = Math.max(74, 34 + mbLines.length * step), by = CANVAS.height - 16 - bh;
      drawPanel(ctx, 162, by, 500, bh, mbColor, 'rgba(8,18,36,0.94)', 10);
      txt(ctx, 'MIRA · SHIP NAVIGATOR AI', 178, by + 10, mbColor, fm(800, 11));
      mbLines.forEach((ln, i) => txt(ctx, ln, 178, by + 30 + i * step, P.textBright, fu(600, mbSz)));
    }

    if (sys.storm) drawStormTag(sys.storm, camX, topY, logX);
    for (const r of sys.rifts) drawVoidRiftTag(r, r.x - camX, r.y - camY, topY, logX);
    for (const d of sys.drones) {
      const dx = d.x - camX, dy = d.y - camY;
      if (dx >= -160 && dx <= CANVAS.width + 160 && dy >= -160 && dy <= CANVAS.height + 160) drawDroneTaunt(d, dx, dy, topY, logX);
    }

    hitTargets.playStarMapBtn = { x: 952, y: CANVAS.height - 56, w: 204, h: 40 };
    hitTargets.playMuteBtn = { x: 1166, y: CANVAS.height - 56, w: 96, h: 40 };
    drawButton(ctx, hitTargets.playStarMapBtn, '[TAB] STAR MAP / JUMP', P.cyan, true);
    drawButton(ctx, hitTargets.playMuteBtn, muted ? 'MUTED' : '[M] SFX', P.textMuted, true);

    const scanCand = world.findNearestScanTarget(), sampleCand = world.findNearestSampleTarget();
    if (sampleCand && !ship.sampling) {
      drawPanel(ctx, 680, CANVAS.height - 56, 256, 40, P.gold, 'rgba(18,14,6,0.92)', 8);
      fitTxt(ctx, `[E] SAMPLE ${sampleCand.site.kindLabel.toUpperCase()} (−2F)`, 808, CANVAS.height - 36, 240, P.gold, 13, 9, '700', FONT_MONO, 'center', 'middle');
    } else if (scanCand && !ship.scanning) {
      drawPanel(ctx, 680, CANVAS.height - 56, 256, 40, P.cyan, 'rgba(6,18,34,0.92)', 8);
      fitTxt(ctx, `[SPACE] SCAN ${scanCand.name} (−2F)`, 808, CANVAS.height - 36, 240, P.cyan, 13, 9, '700', FONT_MONO, 'center', 'middle');
    }
  }

  function drawMap(world, selectedTargetId, pointer) {
    const st = world.state, curSys = st.systems[st.currentSystemId], counts = getSignboardCounts(st);
    drawBackdrop(40, 20, st.time);
    drawPanel(ctx, 18, 14, 1244, 62, P.borderBright, P.bgPanel, 10);
    fitTxt(ctx, `STAR MAP  ·  CURRENT: ${curSys.name}`, 34, 24, 680, P.textBright, 22, 14, '800', FONT_UI);
    txt(ctx, HOOK_LINE, 34, 51, P.gold, fm(700, 13));
    txt(ctx, `FUEL ${st.ship.fuel.toFixed(1)}/${st.ship.maxFuel}   HULL ${Math.round(st.ship.hull)}%   SOL ${st.sols}`, 1244, 28, P.amber, fm(800, 18), 'right');
    txt(ctx, `${st.visitedSystems.length}/${counts.systems} SYSTEMS  ·  ${st.stats.totalDiscoveries} DISCOVERIES  ·  ${st.medalsEarned.length}/${counts.medals} MEDALS`, 1244, 52, P.textMuted, fm(600, 12), 'right');

    drawPanel(ctx, 18, 88, 890, 552, P.border, 'rgba(6,11,24,0.92)', 10);
    const scaleX = 0.72, scaleY = 0.84, xOff = 24, yOff = 86;
    hitTargets.mapNodes = [];
    let hoverId = null;
    for (const s of st.systems) {
      const nx = xOff + s.mapX * scaleX, ny = yOff + s.mapY * scaleY;
      hitTargets.mapNodes.push({ id: s.id, x: nx, y: ny, r: 24 });
      if (pointer && Math.hypot(pointer.x - nx, pointer.y - ny) < 24) hoverId = s.id;
    }
    drawStarMapGraph(st.systems, st.currentSystemId, { xOff, yOff, scaleX, scaleY, selectedId: selectedTargetId, hoverId, showRouteCosts: true, getRouteFn: (id) => world.getRouteOptions(id) });

    const sideX = 922, sideW = 340;
    drawPanel(ctx, sideX, 88, sideW, 552, P.border, P.bgPanel, 10);
    const targetSys = st.systems[selectedTargetId ?? st.currentSystemId];
    const isReachable = curSys.neighbors.includes(targetSys.id);
    fitTxt(ctx, targetSys.name, sideX + 16, 104, 308, P.cyan, 16, 12, '800', FONT_UI);
    txt(ctx, `${targetSys.starType.label} · TIER ${targetSys.danger}`, sideX + 16, 128, P.textMuted, fm(600, 12));
    txt(ctx, `PLANETS: ${targetSys.planets.filter((p) => p.scanned).length}/${targetSys.planets.length} SCANNED`, sideX + 16, 148, P.textMuted, fm(600, 12));
    if (isReachable) {
      fitTxt(ctx, `JUMP LANES FROM ${curSys.name}:`, sideX + 16, 176, 308, P.gold, 12, 9, '700', FONT_MONO);
      world.getRouteOptions(targetSys.id).forEach((o, i) => txt(ctx, `• ${o.label}: ${o.fuelCost}F (+${o.solCost} SOL)`, sideX + 20, 198 + i * 20, P.textBright, fm(700, 12)));
    }
    txt(ctx, `RECENT EXPEDITION LOG (${st.log.length})`, sideX + 16, 278, P.cyan, fm(700, 12));
    st.log.slice(-6).reverse().forEach((e, i) => {
      const ry = 302 + i * 50;
      drawPanel(ctx, sideX + 14, ry, sideW - 28, 44, 'rgba(88,180,255,0.24)', 'rgba(7,14,28,0.9)', 6);
      txt(ctx, e.discoveryName.slice(0, 27), sideX + 22, ry + 7, RARITY_COLORS[e.rarity] ?? P.cyan, fu(700, 12));
      txt(ctx, `+${e.rawFuel}F`, sideX + sideW - 22, ry + 7, P.amber, fm(700, 11), 'right');
      txt(ctx, `SOL ${e.sol} · ${e.systemName}`, sideX + 22, ry + 25, P.textMuted, fm(600, 10));
    });

    hitTargets.mapEnterSystem = { x: 18, y: 654, w: 280, h: 48 };
    hitTargets.mapPlanJump = { x: 314, y: 654, w: 320, h: 48 };
    hitTargets.mapEndRun = { x: 962, y: 654, w: 300, h: 48 };
    drawButton(ctx, hitTargets.mapEnterSystem, '[ESC] ENTER CURRENT SYSTEM', P.cyan, true);
    drawButton(ctx, hitTargets.mapPlanJump, isReachable ? `CHOOSE JUMP ROUTE → ${targetSys.name}` : 'SELECT A CONNECTED NODE', P.amber, isReachable);
    drawButton(ctx, hitTargets.mapEndRun, 'END EXPEDITION & REPORT', P.emerald, true);
  }

  function drawRoute(world, selectedTargetId) {
    const st = world.state, curSys = st.systems[st.currentSystemId];
    const targetSys = st.systems[selectedTargetId ?? curSys.neighbors[0]] ?? curSys;
    const options = world.getRouteOptions(targetSys.id);
    drawBackdrop(90, 35, st.time);

    drawPanel(ctx, 18, 12, 1244, 64, P.borderBright, P.bgPanel, 10);
    fitTxt(ctx, `ROUTE DECISION: ${curSys.name}  →  ${targetSys.name} (TIER ${targetSys.danger})`, 34, 20, 720, P.textBright, 24, 13, '900', FONT_UI);
    txt(ctx, `${HOOK_LINE}  ·  PICK YOUR JUMP LANE`, 34, 50, P.gold, fm(700, 13));
    txt(ctx, `FUEL ${st.ship.fuel.toFixed(1)}/${st.ship.maxFuel}  ·  HULL ${Math.round(st.ship.hull)}%  ·  SOL ${st.sols}`, 1244, 24, P.amber, fm(800, 18), 'right');
    txt(ctx, `VISITED ${st.visitedSystems.length}/24 SYSTEMS  ·  UPGRADES ${st.upgradesOwned.length}/${UPGRADES.length}`, 1244, 50, P.cyan, fm(700, 12), 'right');

    drawPanel(ctx, 18, 86, 696, 616, P.border, 'rgba(6,12,26,0.94)', 10);
    const zoom = 1.45, xOff = 366 - ((curSys.mapX + targetSys.mapX) * 0.5) * zoom, yOff = 290 - ((curSys.mapY + targetSys.mapY) * 0.5) * zoom;
    ctx.save(); roundRectPath(ctx, 26, 94, 680, 404, 8); ctx.clip();
    drawStarMapGraph(st.systems, st.currentSystemId, { xOff, yOff, scaleX: zoom, scaleY: zoom, selectedId: targetSys.id, routeArcs: options });
    ctx.restore();

    hitTargets.routeCards = [];
    const cardColors = [P.cyan, P.amber, P.emerald];
    options.forEach((opt, i) => {
      const cx = 28 + i * 228, cy = 508, canAfford = st.ship.fuel >= opt.fuelCost, col = cardColors[i];
      hitTargets.routeCards.push({ kind: opt.kind, x: cx, y: cy, w: 216, h: 130, enabled: canAfford });
      drawPanel(ctx, cx, cy, 216, 130, canAfford ? col : '#475569', 'rgba(10,20,40,0.95)', 8);
      txt(ctx, `[${i + 1}] ${opt.label}`, cx + 12, cy + 12, col, fu(800, 15));
      txt(ctx, `${opt.fuelCost} FUEL`, cx + 12, cy + 40, P.amber, fm(900, 22));
      txt(ctx, `+${opt.solCost} SOL  ·  ${opt.riskLabel}`, cx + 12, cy + 72, P.textBright, fm(700, 12));
      txt(ctx, canAfford ? 'CLICK OR PRESS KEY TO JUMP' : 'NEED MORE DISCOVERY FUEL', cx + 12, cy + 104, canAfford ? col : P.crimson, fm(700, 11));
    });
    hitTargets.routeBackBtn = { x: 28, y: 648, w: 672, h: 42 };
    drawButton(ctx, hitTargets.routeBackBtn, '[ESC] RETURN TO STAR MAP / SURVEY MORE PLANETS', P.textMuted, true);

    const rx = 726, rw = 536;
    drawPanel(ctx, rx, 86, rw, 616, P.border, P.bgPanel, 10);
    txt(ctx, `DISCOVERY CATALOGUE  (${st.discoveredIds.length} / ${DISCOVERIES.length} FOUND)`, rx + 16, 100, P.cyan, fm(800, 15));
    ['common', 'rich', 'rare', 'legendary'].forEach((rKey, i) => {
      const px = rx + 16 + i * 126, rc = RARITY_COLORS[rKey];
      drawPanel(ctx, px, 124, 120, 28, rc, 'rgba(8,16,32,0.9)', 6);
      txt(ctx, `${RARITY_LABELS[rKey]}: ${st.stats.rarityCounts[rKey] ?? 0}`, px + 60, 138, rc, fm(700, 11), 'center', 'middle');
    });
    st.discoveredIds.map((id) => DISCOVERIES.find((d) => d.id === id)).filter(Boolean).slice(-10).reverse().forEach((item, i) => {
      const bx = rx + 16 + (i % 2) * 254, by = 160 + Math.floor(i / 2) * 34;
      drawPanel(ctx, bx, by, 248, 28, 'rgba(120,160,210,0.3)', 'rgba(8,15,29,0.9)', 5);
      ctx.fillStyle = RARITY_COLORS[item.rarity]; ctx.fillRect(bx + 6, by + 6, 5, 16);
      txt(ctx, item.name.slice(0, 25), bx + 16, by + 8, P.textBright, fu(700, 11));
      txt(ctx, `+${item.fuel}F`, bx + 240, by + 9, P.amber, fm(700, 10), 'right');
    });

    txt(ctx, `UPGRADES OWNED (${st.upgradesOwned.length} / ${UPGRADES.length})`, rx + 16, 342, P.gold, fm(800, 14));
    for (let i = 0; i < Math.min(4, st.upgradesOwned.length); i++) {
      const up = UPGRADES.find((u) => u.id === st.upgradesOwned[i]);
      if (!up) continue;
      const ux = rx + 16 + (i % 2) * 254, uy = 366 + Math.floor(i / 2) * 34;
      drawPanel(ctx, ux, uy, 248, 28, P.cyan, 'rgba(10,28,52,0.92)', 5);
      fitTxt(ctx, `${up.name} — ${up.desc}`, ux + 10, uy + 8, 228, P.cyan, 11, 9, '700', FONT_MONO);
    }

    txt(ctx, `EXPEDITION LOG (${st.log.length})`, rx + 16, 444, P.cyan, fm(800, 14));
    st.log.slice(-5).reverse().forEach((e, i) => {
      const ly = 468 + i * 44;
      drawPanel(ctx, rx + 16, ly, rw - 32, 38, 'rgba(88,180,255,0.24)', 'rgba(7,13,25,0.92)', 6);
      fitTxt(ctx, e.discoveryName, rx + 26, ly + 6, 390, RARITY_COLORS[e.rarity] ?? P.cyan, 12, 10, '700', FONT_UI);
      txt(ctx, `+${e.rawFuel} FUEL`, rx + rw - 26, ly + 6, P.amber, fm(800, 12), 'right');
      txt(ctx, `SOL ${e.sol} · ${e.systemName} · ${e.targetName}`, rx + 26, ly + 22, P.textMuted, fm(600, 10));
    });
  }

  function drawResults(world) {
    const st = world.state, report = st.report ?? world.endExpedition('survey_complete');
    const counts = report.counts ?? getSignboardCounts(st);
    drawBackdrop(30, 15, st.time);

    drawPanel(ctx, 18, 12, 1244, 96, P.borderBright, P.bgPanel, 10);
    const gradeColor = report.grade === 'S' ? P.gold : report.grade === 'A' ? P.cyan : P.emerald;
    drawPanel(ctx, 30, 22, 82, 76, gradeColor, 'rgba(10,22,46,0.96)', 10);
    txt(ctx, 'GRADE', 71, 27, P.textMuted, fm(700, 10), 'center');
    txt(ctx, report.grade, 71, 39, gradeColor, fu(900, 50), 'center');

    fitTxt(ctx, 'EXPEDITION REPORT — KESTREL SURVEY', 128, 20, 910, P.textBright, 30, 18, '900', FONT_UI);
    fitTxt(ctx, `${HOOK_LINE}  ·  CAPT. ${st.captainName}  ·  SCORE ${report.score}  ·  ${report.discPerSol} DISC/SOL`, 128, 56, 910, P.gold, 13, 10, '700', FONT_MONO);
    const vLines = wrapText(ctx, report.verdict, 910, fu(600, 13));
    const vSz = vLines.length > 1 ? 11 : 13;
    const vWrapped = vLines.length > 1 ? wrapText(ctx, report.verdict, 910, fu(600, vSz)).slice(0, 2) : vLines;
    vWrapped.forEach((vl, i) => txt(ctx, vl, 128, vWrapped.length > 1 ? 73 + i * 15 : 78, P.cyan, fu(600, vSz)));

    hitTargets.resultsRestartBtn = { x: 1054, y: 28, w: 192, h: 64 };
    drawButton(ctx, hitTargets.resultsRestartBtn, 'NEW EXPEDITION', P.cyan, true, 'CLICK OR PRESS ENTER');

    drawPanel(ctx, 18, 118, 404, 280, P.border, P.bgPanel, 10);
    txt(ctx, `ROUTE GRAPH (${st.visitedSystems.length} SYSTEMS VISITED)`, 32, 130, P.cyan, fm(800, 13));
    drawStarMapGraph(st.systems, st.currentSystemId, { xOff: 28, yOff: 142, scaleX: 0.31, scaleY: 0.36, visitedPath: st.visitedSystems });

    drawPanel(ctx, 434, 118, 412, 280, P.border, P.bgPanel, 10);
    txt(ctx, 'FUEL OVER SOLS (DISCOVERY REFUEL SPIKES)', 448, 130, P.amber, fm(800, 13));
    const gx = 466, gy = 160, gw = 362, gh = 204;
    ctx.strokeStyle = 'rgba(148,168,196,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(gx, gy, gw, gh);

    const hist = st.fuelHistory;
    if (hist.length > 1) {
      const minSol = hist[0].sol, maxSol = Math.max(minSol + 1, hist[hist.length - 1].sol), maxF = st.ship.maxFuel;
      ctx.strokeStyle = P.cyan; ctx.lineWidth = 2.6; ctx.beginPath();
      hist.forEach((pt, i) => {
        const px = gx + ((pt.sol - minSol) / (maxSol - minSol)) * gw, py = gy + gh - (pt.fuel / maxF) * gh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
      for (const pt of hist) {
        const px = gx + ((pt.sol - minSol) / (maxSol - minSol)) * gw, py = gy + gh - (pt.fuel / maxF) * gh;
        if (pt.isDiscovery) poly(ctx, [px, py - 6, px + 6, py, px, py + 6, px - 6, py], P.gold);
        else circ(ctx, px, py, 3.5, P.crimson);
      }
      txt(ctx, `SOL ${Math.floor(minSol)}`, gx, gy + gh + 8, P.textMuted, fm(600, 10));
      txt(ctx, `SOL ${Math.ceil(maxSol)}`, gx + gw, gy + gh + 8, P.textMuted, fm(600, 10), 'right');
      txt(ctx, '◆ = +FUEL DISCOVERY', gx + 92, gy + gh + 8, P.gold, fm(600, 10));
    }

    drawPanel(ctx, 858, 118, 404, 280, P.gold, P.bgPanel, 10);
    txt(ctx, 'DECIDING DISCOVERIES', 872, 130, P.gold, fm(800, 13));
    report.deciding.forEach((dec, i) => {
      const dy = 154 + i * 47;
      drawPanel(ctx, 870, dy, 380, 41, RARITY_COLORS[dec.rarity] ?? P.cyan, 'rgba(8,15,29,0.92)', 6);
      txt(ctx, dec.name.slice(0, 30), 880, dy + 6, RARITY_COLORS[dec.rarity] ?? P.textBright, fu(700, 12));
      txt(ctx, dec.fuelText, 1240, dy + 6, P.amber, fm(800, 11), 'right');
      txt(ctx, dec.impact.slice(0, 48), 880, dy + 23, P.textMuted, fm(600, 10));
    });

    drawPanel(ctx, 18, 410, 616, 294, P.border, P.bgPanel, 10);
    txt(ctx, `MEDALS EARNED (${st.medalsEarned.length} / ${counts.medals})`, 34, 424, P.cyan, fm(800, 13));
    const earnedDefs = st.medalsEarned.map((id) => MEDALS.find((m) => m.id === id)).filter(Boolean);
    for (let i = 0; i < Math.min(9, earnedDefs.length); i++) {
      const m = earnedDefs[i], mx = 34 + (i % 3) * 196, my = 448 + Math.floor(i / 3) * 44;
      drawPanel(ctx, mx, my, 188, 36, P.gold, 'rgba(18,22,38,0.92)', 6);
      txt(ctx, `★ ${m.name}`, mx + 8, my + 6, P.gold, fu(700, 11));
      txt(ctx, m.desc.slice(0, 26), mx + 8, my + 21, P.textMuted, fm(600, 9));
    }

    drawPanel(ctx, 34, 594, 584, 94, P.borderBright, 'rgba(6,13,28,0.92)', 8);
    txt(ctx, `DISCOVERIES: ${st.stats.totalDiscoveries}   PLANETS SCANNED: ${st.stats.planetsScanned}   SITES SAMPLED: ${st.stats.sitesSampled}   SOLS: ${st.sols}`, 48, 608, P.textBright, fm(700, 13));
    txt(ctx, `DISCOVERY FUEL AWARDED: +${st.stats.rawDiscoveryFuel}   JUMPS: ${st.stats.jumps}   JACKDAW DRIVEN OFF: ${st.stats.jackdawDrivenOff}`, 48, 633, P.amber, fm(700, 13));
    txt(ctx, `GALAXY SCALE: ${counts.systems} SYSTEMS / ${counts.planets} PLANETS / ${counts.sites} SITES / ${counts.discoveries} CATALOGUE / ${counts.medals} MEDALS`, 48, 660, P.cyan, fm(600, 11));

    drawPanel(ctx, 646, 410, 616, 294, P.border, P.bgPanel, 10);
    txt(ctx, `EXPEDITION LOG (${st.log.length} ENTRIES)`, 662, 424, P.cyan, fm(800, 13));
    st.log.slice(-6).reverse().forEach((e, i) => {
      const ly = 448 + i * 40;
      drawPanel(ctx, 662, ly, 584, 34, 'rgba(88,180,255,0.24)', 'rgba(8,15,29,0.92)', 5);
      txt(ctx, `[SOL ${e.sol}] ${e.discoveryName}`, 674, ly + 10, RARITY_COLORS[e.rarity] ?? P.cyan, fu(700, 12));
      txt(ctx, `${e.systemName} · ${e.targetName.slice(0, 22)}`, 920, ly + 10, P.textMuted, fm(600, 11));
      txt(ctx, `+${e.rawFuel}F`, 1236, ly + 10, P.amber, fm(800, 12), 'right');
    });
  }

  function drawPausedOverlay() {
    ctx.save();
    ctx.fillStyle = 'rgba(4,8,18,0.72)'; ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    drawPanel(ctx, 410, 260, 460, 190, P.cyan, 'rgba(9,18,36,0.96)', 12);
    txt(ctx, 'SURVEY PAUSED', CANVAS.width * 0.5, 292, P.textBright, fu(900, 32), 'center');
    txt(ctx, HOOK_LINE, CANVAS.width * 0.5, 342, P.gold, fm(700, 14), 'center');
    txt(ctx, 'Press P or Enter to resume flight', CANVAS.width * 0.5, 392, P.textMuted, fu(600, 15), 'center');
    ctx.restore();
  }

  function draw(world, screen, opts = {}) {
    ensureBackdrop(world.state.seed);
    ctx.clearRect(0, 0, CANVAS.width, CANVAS.height);
    hitTargets.titleLaunch = hitTargets.mapEnterSystem = hitTargets.mapPlanJump = hitTargets.mapEndRun = null;
    hitTargets.playStarMapBtn = hitTargets.playMuteBtn = hitTargets.routeBackBtn = hitTargets.resultsRestartBtn = null;
    hitTargets.mapNodes = []; hitTargets.routeCards = [];

    if (screen === SCREENS.TITLE) drawTitle(world);
    else if (screen === SCREENS.MAP) drawMap(world, opts.selectedTargetId ?? null, opts.pointer ?? null);
    else if (screen === SCREENS.ROUTE) drawRoute(world, opts.selectedTargetId ?? null);
    else if (screen === SCREENS.RESULTS) drawResults(world);
    else if (screen === SCREENS.PAUSED) { drawPlay(world, opts.muted); drawPausedOverlay(); }
    else drawPlay(world, opts.muted);
  }

  return { draw, getHitTargets: () => hitTargets };
}
