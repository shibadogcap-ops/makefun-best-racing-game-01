// Race state machine for VELVET APEX:
//   title (doubles as car select) -> countdown (3-2-1-GO) -> racing -> finished
//
// Lap counting is strict: a car must pass all 8 checkpoints in order and
// then cross the start/finish line, so corner-cutting earns nothing. Live
// positions come from total race progress; best lap and total time are kept
// per car for the results board.

import { CHECKPOINT_COUNT, LAPS, PLAYER_CARS, SELECT_CARDS } from './config.js';
import { TRACK, nearest, pointAt } from './track.js';
import { createCar, placeOnGrid, stepCar } from './car.js';
import { createField, aiInput } from './opponents.js';
import { clamp, wrapDist } from './util.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_SELECT = 'select';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACING = 'racing';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

// Countdown length: three beeps then GO. Lights map onto hud.js.
export const COUNTDOWN_TIME = 3.6;

let fieldCache = null;
function field() {
  if (!fieldCache) fieldCache = createField(TRACK);
  return fieldCache;
}

export function createRace(seed = 1) {
  return {
    seed,
    screen: SCREEN_TITLE,
    select: seed % PLAYER_CARS.length,
    cars: [],
    player: null,
    ai: [],          // {entry, car} aligned with field().list
    countdown: 0,
    lastCount: -1,
    raceTime: 0,
    positions: [],   // car refs, best first
    playerPos: FIELD_SIZE_SAFE,
    banner: null,    // {text, sub, until}
    finalLapShown: false,
    finishPending: 0,
    results: null,
    pausedFrom: SCREEN_RACING,
    fx: null,        // attached by main.js
  };
}
const FIELD_SIZE_SAFE = 5;

// (Re)build the grid and start the lights. Used for the first start and for
// every restart from pause/results.
export function beginCountdown(state) {
  const f = field();
  state.field = f;
  const def = PLAYER_CARS[state.select];
  const player = createCar(def, def.name, { isPlayer: true });

  // Grid: two staggered columns either side of the centreline, listed in
  // finishing order with the player P3. `back` is units before the start
  // line and `lat` the lateral offset (positive = left of travel). Cars in
  // the same column sit 72 apart and cross-column neighbours are 48 apart
  // sideways, so every car reads individually from the chase camera.
  const slots = [
    { ai: 0, back: 26, lat: -24 },  // VEX takes pole
    { ai: 1, back: 62, lat: 24 },   // ONYX alongside, other column
    { player: true, back: 98, lat: -24 },
    { ai: 2, back: 134, lat: 24 },  // JOLT
    { ai: 3, back: 170, lat: -24 }, // MIRA at the back
  ];
  state.cars = [player];
  state.ai = [];
  for (const s of slots) {
    if (s.player) {
      placeOnGrid(player, TRACK, s.back, s.lat);
      continue;
    }
    const entry = f.list[s.ai];
    placeOnGrid(entry.car, TRACK, s.back, s.lat);
    state.ai.push(entry);
    state.cars.push(entry.car);
  }
  // Keep field order stable: cars[] = [player, ...ais in slot order above].
  state.player = player;
  state.raceTime = 0;
  state.countdown = COUNTDOWN_TIME;
  state.lastCount = -1;
  state.positions = [];
  state.playerPos = state.cars.length;
  state.banner = null;
  state.finalLapShown = false;
  state.finishPending = 0;
  state.results = null;
  state.screen = SCREEN_COUNTDOWN;
  updatePositions(state);
}

// Did the car cross arc position targetS moving forward this step?
function crossed(car, targetS) {
  const d = wrapDist(car.s - car.prevS, TRACK.length);
  if (d <= 0) return false;
  const rel = wrapDist(targetS - car.prevS, TRACK.length);
  return rel > 0 && rel <= d;
}

function rankKey(car) {
  // Unwrapped progress for running order: completed laps * length + s.
  return car.lap * TRACK.length + car.s;
}

function updatePositions(state) {
  const order = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return rankKey(b) - rankKey(a);
  });
  state.positions = order;
  state.playerPos = order.indexOf(state.player) + 1;
}

function updateCarProgress(state, car, dt) {
  car.raceTime = state.raceTime;

  // Unwrapped arc progress (used by AI lookahead and rubber-banding) — kept
  // live even after finishing so parked rivals don't steer at a stale point.
  car.prog += wrapDist(car.s - car.prevS, TRACK.length);

  if (car.finished) return;

  // Checkpoints in order.
  while (car.cpIndex < CHECKPOINT_COUNT && crossed(car, TRACK.checkpoints[car.cpIndex].s)) {
    car.cpIndex++;
  }

  // Start/finish only counts after all checkpoints are cleared.
  if (car.cpIndex >= CHECKPOINT_COUNT && crossed(car, 0)) {
    car.cpIndex = 0;
    const lapTime = state.raceTime - car.lapStart;
    car.lastLap = lapTime;
    if (lapTime > 0 && lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap++;
    car.lapStart = state.raceTime;
    if (car === state.player && car.lap === LAPS - 1 && !state.finalLapShown) {
      state.finalLapShown = true;
      state.banner = { text: 'FINAL LAP', sub: '', until: state.raceTime + 2.2 };
    }
    if (car.lap >= LAPS) {
      car.finished = true;
      car.finishTime = state.raceTime;
      if (car === state.player) {
        state.banner = { text: 'FINISH!', sub: 'well driven', until: state.raceTime + 3 };
        state.finishPending = state.raceTime + 4;
      }
    }
  }

  // Wrong-way: sustained motion against the track tangent.
  const t = TRACK;
  const idx = car.idx % t.count;
  const dot = car.vx * t.tx[idx] + car.vy * t.ty[idx];
  if (car.speed > 40 && dot < -20) car.wrongWayT = Math.min(car.wrongWayT + dt, 5);
  else car.wrongWayT = Math.max(0, car.wrongWayT - dt * 2);
}

// Stuck recovery: if the player holds throttle but barely moves for a
// sustained stretch, they are wedged somewhere the walls won't let them
// out. Respawning is a recovery, not a shortcut — lap, checkpoints and
// race progress are all preserved.
const STUCK_THROTTLE = 0.4;
const STUCK_SPEED = 10;
const STUCK_TIME = 2.75;

function respawnPlayer(state, car) {
  const q = nearest(TRACK, car.x, car.y);
  const p = pointAt(TRACK, q.s);
  car.x = p.x;
  car.y = p.y;
  car.angle = p.angle;
  car.vx = 0;
  car.vy = 0;
  car.steer = 0;
  car.s = ((q.s % TRACK.length) + TRACK.length) % TRACK.length;
  car.prevS = car.s;
  car.lat = 0;
  car.idx = q.idx;
  // prog, lap, cpIndex and raceTime deliberately untouched: the reset puts
  // the car back on the racing line where it was, losing only time.
  car.wrongWayT = 0;
  car.stuckT = 0;
  state.banner = { text: 'RESET', sub: 'back on track', until: state.raceTime + 1.8 };
}

// Edge-triggered actions from input.js (bitmask).
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_LEFT = 8;
export const ACTION_RIGHT = 16;

export function handleActions(state, actions) {
  const confirm = actions & ACTION_CONFIRM;
  const pause = actions & ACTION_PAUSE;
  const restart = actions & ACTION_RESTART;

  switch (state.screen) {
    // The title screen is the car select: arrows move the highlight and
    // CONFIRM launches the countdown with the highlighted car in one press.
    case SCREEN_TITLE:
    case SCREEN_SELECT: {
      if (actions & ACTION_LEFT) state.select = (state.select + PLAYER_CARS.length - 1) % PLAYER_CARS.length;
      if (actions & ACTION_RIGHT) state.select = (state.select + 1) % PLAYER_CARS.length;
      if (confirm) beginCountdown(state);
      break;
    }
    case SCREEN_COUNTDOWN:
    case SCREEN_RACING:
      if (pause) {
        state.pausedFrom = state.screen;
        state.screen = SCREEN_PAUSED;
      } else if (restart) {
        beginCountdown(state);
      }
      break;
    case SCREEN_PAUSED:
      if (pause || confirm) state.screen = state.pausedFrom;
      else if (restart) beginCountdown(state);
      break;
    case SCREEN_FINISHED:
      if (restart) beginCountdown(state);
      else if (confirm) state.screen = SCREEN_TITLE;
      break;
  }
}

// Click on a car card picks that car; any click on the title/select screen
// launches the countdown with the chosen car. Returns true when consumed.
export function handleClick(state, x, y) {
  if (state.screen === SCREEN_TITLE || state.screen === SCREEN_SELECT) {
    for (let i = 0; i < SELECT_CARDS.length; i++) {
      const c = SELECT_CARDS[i];
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
        state.select = i;
        beginCountdown(state);
        return true;
      }
    }
    // Click anywhere else on select also starts with the highlighted car.
    beginCountdown(state);
    return true;
  }
  if (state.screen === SCREEN_FINISHED) {
    // Clicking the restart zone is handled by hud hit area; treat any click
    // off-panel as "back to title" only via keyboard — do nothing here.
    return false;
  }
  return false;
}

// Advance the simulation by dt (fixed STEP). drive is the player's input.
// hooks: {fx, audio} optional — fx.carEvents() and audio beeps/jingle.
export function step(state, drive, dt, hooks = {}) {
  if (state.screen === SCREEN_COUNTDOWN) {
    state.countdown -= dt;
    const n = Math.ceil(state.countdown);
    if (n !== state.lastCount && n >= 1 && n <= 3) {
      state.lastCount = n;
      hooks.audio?.beep?.(false);
    }
    if (state.countdown <= 0) {
      state.screen = SCREEN_RACING;
      state.banner = { text: 'GO!', sub: '', until: state.raceTime + 1.1 };
      hooks.audio?.beep?.(true);
      hooks.audio?.jingle?.();
    }
    return;
  }

  if (state.screen !== SCREEN_RACING && state.screen !== SCREEN_FINISHED) return;

  // On the results screen the world keeps breathing: unfinished rivals keep
  // lapping for a few seconds behind the standings panel.
  const simulating = state.screen === SCREEN_RACING || state.cars.some((c) => !c.finished);
  if (!simulating) return;

  state.raceTime += dt;
  if (state.banner && state.raceTime > state.banner.until) state.banner = null;

  const playerDrive = state.player.finished
    ? { throttle: 0, brake: 0, steer: 0, handbrake: false }
    : drive;

  for (const car of state.cars) {
    let input;
    if (car.isPlayer) {
      input = {
        throttle: clamp(playerDrive.throttle || 0, 0, 1),
        brake: clamp(playerDrive.brake || 0, 0, 1),
        steer: clamp(playerDrive.steer || 0, -1, 1),
        handbrake: !!playerDrive.handbrake,
      };
    } else {
      const entry = state.ai.find((e) => e.car === car);
      input = entry ? aiInput(entry, TRACK, state.player.prog) : { throttle: 0, brake: 1, steer: 0, handbrake: false };
    }

    car.prevS = car.s;
    car._px = car.x;
    car._py = car.y;
    const ev = stepCar(car, input, TRACK, dt);
    car.lastEv = ev;
    hooks.fx?.carEvents?.(car, ev, dt);
    updateCarProgress(state, car, dt);

    // Player-only stuck watchdog. Requires real throttle input AND a
    // sustained crawl, so normal slow cornering never trips it and AI
    // cars (which always steer) are never touched.
    if (car.isPlayer && !car.finished && state.screen === SCREEN_RACING) {
      if (input.throttle > STUCK_THROTTLE && car.speed < STUCK_SPEED) {
        car.stuckT += dt;
        if (car.stuckT >= STUCK_TIME) respawnPlayer(state, car);
      } else {
        car.stuckT = 0;
      }
    }
  }

  updatePositions(state);

  // Transition to results a few seconds after the player takes the flag, or
  // immediately once every car has finished.
  if (state.screen === SCREEN_RACING && state.player.finished) {
    const allDone = state.cars.every((c) => c.finished);
    if (allDone || state.raceTime >= state.finishPending) {
      state.screen = SCREEN_FINISHED;
      state.results = buildResults(state);
      hooks.fx?.finishWave?.();
      hooks.audio?.finish?.();
    }
  }
}

function buildResults(state) {
  const order = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return rankKey(b) - rankKey(a);
  });
  return order.map((car, i) => ({
    pos: i + 1,
    name: car.name,
    isPlayer: !!car.isPlayer,
    colour: car.def.colour,
    silhouette: car.def.silhouette,
    accent: car.def.accent,
    finished: car.finished,
    time: car.finished ? car.finishTime : state.raceTime,
    bestLap: car.bestLap === Infinity ? 0 : car.bestLap,
    lastLap: car.lastLap,
  }));
}

export function formatTime(t) {
  if (!isFinite(t) || t <= 0) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
