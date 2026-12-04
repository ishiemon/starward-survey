// Keyboard and pointer input controller mapped into logical 1280x720 canvas space.

import { CANVAS } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const pointer = {
    x: CANVAS.width * 0.5,
    y: CANVAS.height * 0.5,
    down: false,
    clicked: false,
    clickX: 0,
    clickY: 0,
  };

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / CANVAS.width, rect.height / CANVAS.height) || 1;
    const drawW = CANVAS.width * scale;
    const drawH = CANVAS.height * scale;
    const offX = rect.left + (rect.width - drawW) * 0.5;
    const offY = rect.top + (rect.height - drawH) * 0.5;
    return {
      x: Math.max(0, Math.min(CANVAS.width, (clientX - offX) / scale)),
      y: Math.max(0, Math.min(CANVAS.height, (clientY - offY) / scale)),
    };
  }

  function onKeyDown(e) {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    if (!keys.has(code)) {
      pressed.add(code);
    }
    keys.add(code);
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pos = toLogical(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.down = true;
    pointer.clicked = true;
    pointer.clickX = pos.x;
    pointer.clickY = pos.y;
  }

  function onPointerMove(e) {
    const pos = toLogical(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
  }

  function onPointerUp() {
    pointer.down = false;
  }

  function onBlur() {
    keys.clear();
    pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  function consumePress(code) {
    if (pressed.has(code)) {
      pressed.delete(code);
      return true;
    }
    return false;
  }

  function consumeClick() {
    if (!pointer.clicked) return null;
    pointer.clicked = false;
    return { x: pointer.clickX, y: pointer.clickY };
  }

  function clearPressed() {
    pressed.clear();
    pointer.clicked = false;
  }

  function getFlightControls(shipScreenPos) {
    let dx = 0;
    let dy = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;

    if (dx === 0 && dy === 0 && pointer.down && shipScreenPos) {
      const pdx = pointer.x - shipScreenPos.x;
      const pdy = pointer.y - shipScreenPos.y;
      const dist = Math.hypot(pdx, pdy);
      if (dist > 34) {
        dx = pdx / dist;
        dy = pdy / dist;
      }
    }

    return {
      dx,
      dy,
      scan: keys.has('Space'),
      sample: keys.has('KeyE'),
    };
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
  }

  return {
    pointer,
    keys,
    consumePress,
    consumeClick,
    clearPressed,
    getFlightControls,
    destroy,
  };
}
