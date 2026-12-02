// Deterministic screenshot staging behind ?shot=title|start|race|results.
// Each scene is produced by running the real race simulation forward — the
// same stepCar/step/lap code the live game uses — with the player car on
// autopilot for the action shots, so a frame is exactly what the game draws.
// ?seed=N picks the player car and jitters nothing else; same seed, same frame.

import { STEP, LAPS, PLAYER_CARS } from './config.js';
import { TRACK } from './track.js';
import {
  beginCountdown, step as raceStep,
  SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE,
} from './race.js';
import { autopilotInput } from './opponents.js';

const ZERO = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function autopilot(game) {
  return autopilotInput(game.player, TRACK, game.field);
}

function burnCountdown(game, hooks) {
  let guard = 0;
  while (game.screen === SCREEN_COUNTDOWN && guard < 10) {
    raceStep(game, ZERO, STEP, hooks);
    guard += STEP;
  }
}

// name: title | start | race | results (anything else -> title)
// fx: the shared fx state so smoke/skids exist in the staged frame.
export function stageShot(name, game, fx, seed = 7) {
  // Reset transient fx so the staged frame is clean and deterministic.
  fx.parts.length = 0;
  fx.skids.length = 0;
  fx.shake = 0;
  fx.wave = 0;
  fx.time = 0;
  fx.confettiT = 0;
  game.fx = fx;

  game.select = Math.abs(seed) % PLAYER_CARS.length;

  if (name === 'title') {
    game.screen = SCREEN_TITLE; // title screen doubles as car select
    return;
  }

  beginCountdown(game);
  const hooks = { fx };

  if (name === 'start') {
    // Freeze the lights with two reds showing over the held grid.
    game.countdown = 2.0;
    game.lastCount = 2;
    return;
  }

  burnCountdown(game, hooks);

  if (name === 'race') {
    // Run the real sim until the player is on the final lap ~220 units
    // before the start/finish line, so the cover frame shows the chequered
    // band clearly ahead of the car with the pack still close and the HUD
    // reading LAP 3/3.
    let guard = 0;
    const p = game.player;
    while (guard < 400) {
      raceStep(game, autopilot(game), STEP, hooks);
      guard += STEP;
      if (p.lap === LAPS - 1 && p.s > TRACK.length - 220) break;
    }
    return;
  }

  if (name === 'results') {
    // Run the whole race on autopilot until the player takes the flag and
    // the results board has settled in.
    let guard = 0;
    while (game.screen !== SCREEN_FINISHED && guard < 400) {
      raceStep(game, autopilot(game), STEP, hooks);
      guard += STEP;
    }
    for (let t = 0; t < 1.2; t += STEP) raceStep(game, ZERO, STEP, hooks);
    return;
  }

  // Unknown shot name: fall back to the title screen.
  game.screen = SCREEN_TITLE;
}
