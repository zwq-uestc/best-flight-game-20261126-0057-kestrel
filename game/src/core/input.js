// Keyboard, mouse and one-shot actions. The aeroplane is flown with the arrow keys, the
// throttle on W/S, the rudder on A/D and the brakes on B; the mouse can steer and set power.

import { clamp } from './math.js';

const FLIGHT_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD',
  'Space', 'KeyF', 'KeyB', 'KeyC', 'KeyM', 'KeyH', 'KeyP', 'Escape', 'KeyR',
]);

export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  const state = {
    throttle: 0,
    dragging: false,
    pointerX: 0,
    pointerY: 0,
    pointerPitch: 0,
    pointerRoll: 0,
    lastPointerAt: 0,
    invertPitch: false,
    muted: false,
  };

  function queue(action) {
    actions.push(action);
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (FLIGHT_KEYS.has(event.code)) event.preventDefault();
      return;
    }
    const code = event.code;
    keys.add(code);
    if (FLIGHT_KEYS.has(code)) event.preventDefault();
    if (code === 'Escape' || code === 'KeyP') queue('pause');
    else if (code === 'KeyC') queue('camera');
    else if (code === 'KeyF' || code === 'Space') queue('action');
    else if (code === 'KeyM') queue('mute');
    else if (code === 'KeyH') queue('help');
    else if (code === 'KeyR') queue('restart');
    else if (code === 'Enter') queue('confirm');
    else if (code === 'Backspace') queue('back');
    else if (/^Digit[1-5]$/.test(code)) queue(`select-${code.slice(-1)}`);
    else if (code === 'KeyW' && state.throttle <= 0.01) queue('throttle-up');
    else if (code === 'KeyS' && state.throttle <= 0.01) queue('throttle-down');
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    state.dragging = false;
    state.pointerPitch = 0;
    state.pointerRoll = 0;
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    state.dragging = true;
    state.pointerX = event.clientX;
    state.pointerY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    queue('pointer-down');
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!state.dragging) return;
    const dx = event.clientX - state.pointerX;
    const dy = event.clientY - state.pointerY;
    state.pointerX = event.clientX;
    state.pointerY = event.clientY;
    state.pointerRoll = clamp(state.pointerRoll + dx * 0.0042, -1, 1);
    state.pointerPitch = clamp(state.pointerPitch + dy * 0.0042, -1, 1);
    state.lastPointerAt = performance.now();
  });

  function endDrag() {
    state.dragging = false;
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.throttle = clamp(state.throttle - Math.sign(event.deltaY) * 0.08, 0, 1);
  }, { passive: false });

  return {
    state,
    takeActions() {
      const taken = actions.slice();
      actions.length = 0;
      return taken;
    },
    /** The flight controls for this frame. */
    read(dt) {
      if (keys.has('KeyW')) state.throttle = clamp(state.throttle + dt * 0.85, 0, 1);
      if (keys.has('KeyS')) state.throttle = clamp(state.throttle - dt * 0.85, 0, 1);
      const pitchKey = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
      const rollKey = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
      const yawKey = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const pitch = clamp(pitchKey * (state.invertPitch ? -1 : 1) + state.pointerPitch, -1, 1);
      const roll = clamp(rollKey + state.pointerRoll, -1, 1);
      if (!state.dragging) {
        state.pointerPitch *= Math.exp(-6 * dt);
        state.pointerRoll *= Math.exp(-6 * dt);
      }
      return {
        pitch,
        roll,
        yaw: yawKey,
        throttle: state.throttle,
        brake: keys.has('KeyB'),
      };
    },
    setThrottle(value) {
      state.throttle = clamp(value, 0, 1);
    },
    releaseAll() {
      state.pointerPitch = 0;
      state.pointerRoll = 0;
    },
  };
}
