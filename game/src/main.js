// Boot and the one loop for VELVET APEX. Fixed-timestep simulation at
// STEP = 1/120 s (several substeps per frame, none on fast frames), one
// render per rAF. ?shot=title|start|race|results&seed=N stages a
// deterministic scene instead of running the game, paints it twice and sets
// window.__shotReady for the screenshot harness.

import { STEP } from './config.js';
import { clamp } from './util.js';
import {
  createRace, handleActions, handleClick, step as raceStep,
  SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_RACING,
} from './race.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createFx, stepFx } from './fx.js';
import {
  createAudio, ensureAudio, engine as audioEngine, click as audioClick,
} from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : 7;

const canvas = document.getElementById('game');
const game = createRace(seed);
const fx = createFx();
game.fx = fx;
const renderer = createRenderer(canvas);
const audio = createAudio();

function runShot(name) {
  stageShot(name, game, fx, seed);
  let painted = 0;
  function paint() {
    renderer.draw(game);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, () => ensureAudio(audio));
  let accumulator = 0;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    // Menus first: clicks and keys can change the screen before we sim.
    const click = input.takeClick();
    if (click && handleClick(game, click.x, click.y)) audioClick(audio);
    handleActions(game, input.takeActions());

    accumulator += dt;
    const drive = input.drive();
    while (accumulator >= STEP) {
      raceStep(game, drive, STEP, { fx, audio });
      accumulator -= STEP;
    }
    stepFx(fx, dt);

    // Engine + skid audio follow the player car.
    const p = game.player;
    const running = game.screen === SCREEN_RACING || game.screen === SCREEN_COUNTDOWN;
    const speed = p ? Math.hypot(p.vx, p.vy) : 0;
    const speed01 = p ? clamp(speed / p.def.topSpeed, 0, 1) : 0;
    const driftAmt = p && p.lastEv && p.lastEv.drifting ? clamp(p.speed / 260, 0, 1) : 0;
    audioEngine(audio, speed01, p ? p.throttleVis : 0, driftAmt, running && !p?.finished);

    renderer.draw(game);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (game.screen === SCREEN_RACING || game.screen === SCREEN_COUNTDOWN)) {
      game.pausedFrom = game.screen;
      game.screen = SCREEN_PAUSED;
    }
  });

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
