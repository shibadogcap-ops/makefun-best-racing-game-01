// Keyboard + mouse input. Held keys feed drive(); discrete presses become
// an action bitmask consumed once per frame via takeActions(). Mouse clicks
// are queued for the menus (title / car select) in canvas coordinates.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_LEFT = 8;
export const ACTION_RIGHT = 16;
export const ACTION_UP = 32;
export const ACTION_DOWN = 64;

const KEY_ACTIONS = {
  Enter: ACTION_CONFIRM,
  NumpadEnter: ACTION_CONFIRM,
  Escape: ACTION_PAUSE,
  KeyP: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
  ArrowLeft: ACTION_LEFT,
  KeyA: ACTION_LEFT,
  ArrowRight: ACTION_RIGHT,
  KeyD: ACTION_RIGHT,
  ArrowUp: ACTION_UP,
  KeyW: ACTION_UP,
  ArrowDown: ACTION_DOWN,
  KeyS: ACTION_DOWN,
};

export function createInput(canvas, onGesture) {
  const held = new Set();
  let pendingActions = 0;
  let pendingClick = null;
  let pointer = { x: 0, y: 0, inside: false };

  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 1280,
      y: ((e.clientY - r.top) / r.height) * 800,
    };
  };

  const gesture = () => onGesture?.();

  window.addEventListener('keydown', (e) => {
    gesture();
    if (e.repeat) return;
    held.add(e.code);
    const a = KEY_ACTIONS[e.code];
    if (a) {
      pendingActions |= a;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (e) => {
    const p = toCanvas(e);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.inside = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    gesture();
    const p = toCanvas(e);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.inside = true;
    pendingClick = { x: p.x, y: p.y };
  });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });

  function drive() {
    const left = held.has('ArrowLeft') || held.has('KeyA');
    const right = held.has('ArrowRight') || held.has('KeyD');
    const up = held.has('ArrowUp') || held.has('KeyW');
    const down = held.has('ArrowDown') || held.has('KeyS');
    return {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: held.has('Space'),
    };
  }

  return {
    drive,
    takeActions() {
      const a = pendingActions;
      pendingActions = 0;
      return a;
    },
    takeClick() {
      const c = pendingClick;
      pendingClick = null;
      return c;
    },
    pointer: () => pointer,
    anyHeld: () => held.size > 0,
  };
}
