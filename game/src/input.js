// input.js — keyboard + mouse. The mouse is the stick: pointer position
// (or pointer-lock deltas) steers pitch and roll, keys handle throttle,
// brakes, camera, pause, missions and the rest.

export function makeInput(canvas) {
  const keys = new Set();
  const state = {
    keys,
    // stick in [-1, 1]: x = roll, y = pitch (positive = pull up)
    stickX: 0,
    stickY: 0,
    mouseActive: false,
    pointerLocked: false,
    // one-shot actions, consumed by main.js each frame
    pressed: new Set(),
    // callbacks main.js wires up
    onAnyInput: null,
    onFirstGesture: null,
  };

  let gestureFired = false;
  function gesture() {
    state.onAnyInput && state.onAnyInput();
    if (!gestureFired) {
      gestureFired = true;
      state.onFirstGesture && state.onFirstGesture();
    }
  }

  const KEYMAP = {
    KeyW: 'throttleUp', ArrowUp: 'pitchDown',
    KeyS: 'throttleDown', ArrowDown: 'pitchUp',
    KeyA: 'rollLeft', ArrowLeft: 'rollLeft',
    KeyD: 'rollRight', ArrowRight: 'rollRight',
    ShiftLeft: 'throttleUp', ShiftRight: 'throttleUp',
    ControlLeft: 'throttleDown', ControlRight: 'throttleDown',
    Space: 'airbrake',
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    if (KEYMAP[e.code]) state.pressed.add(KEYMAP[e.code]);
    if (['KeyC', 'KeyR', 'KeyP', 'KeyM', 'Digit1', 'Digit2', 'Digit3', 'Enter'].includes(e.code)) {
      state.pressed.add(e.code);
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    gesture();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('click', () => {
    gesture();
    if (!state.pointerLocked && canvas.requestPointerLock) {
      canvas.requestPointerLock();
    }
  });
  document.addEventListener('pointerlockchange', () => {
    state.pointerLocked = document.pointerLockElement === canvas;
  });

  canvas.addEventListener('mousemove', (e) => {
    state.mouseActive = true;
    if (state.pointerLocked) {
      // Deltas nudge the stick; it relaxes back to centre on its own.
      state.stickX = clamp(state.stickX + e.movementX * 0.004, -1, 1);
      state.stickY = clamp(state.stickY - e.movementY * 0.004, -1, 1);
    } else {
      const r = canvas.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
      const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      state.stickX = clamp(nx * 1.4, -1, 1);
      state.stickY = clamp(-ny * 1.4, -1, 1);
    }
    gesture();
  });

  return state;
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Build the per-frame control vector from keys + stick.
// Returns { pitch, roll, throttleDelta, airbrake } for physics.stepPhysics.
export function readControls(input, dt) {
  let pitch = 0, roll = 0;
  if (input.keys.has('ArrowUp')) pitch -= 1;
  if (input.keys.has('ArrowDown')) pitch += 1;
  if (input.keys.has('ArrowLeft')) roll -= 1;
  if (input.keys.has('ArrowRight')) roll += 1;
  if (input.keys.has('KeyA')) roll -= 1;
  if (input.keys.has('KeyD')) roll += 1;
  // Mouse stick blends in gently so keys and mouse never fight.
  if (input.mouseActive) {
    pitch += input.stickY * 0.85;
    roll += input.stickX * 0.85;
  }
  let throttleDelta = 0;
  if (input.keys.has('KeyW') || input.keys.has('ShiftLeft') || input.keys.has('ShiftRight')) throttleDelta += 0.55;
  if (input.keys.has('KeyS') || input.keys.has('ControlLeft') || input.keys.has('ControlRight')) throttleDelta -= 0.55;
  const airbrake = input.keys.has('Space');
  return {
    pitch: clamp(pitch, -1, 1),
    roll: clamp(roll, -1, 1),
    throttleDelta,
    airbrake,
  };
}

// Relax the pointer-lock stick back toward centre when the mouse is idle.
export function decayStick(input, dt) {
  if (input.pointerLocked) {
    const k = Math.exp(-dt * 1.4);
    input.stickX *= k;
    input.stickY *= k;
  }
}
