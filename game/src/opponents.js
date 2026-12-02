// The four AI rivals. Each follows the centreline with its own lane offset
// and pace, slows for the marked corner zones, and rubber-bands toward the
// player so the pack stays within striking distance all race.
//
// They are steered by the exact same stepCar() physics the player uses, so
// they brake early, slide and hit walls like a human would.

import { AI_DRIVERS } from './config.js';
import { TRACK } from './track.js';
import { createCar, pointOnTrack } from './car.js';
import { clamp, wrapAngle, wrapDist } from './util.js';

const SAMPLE = 6; // centreline spacing in track.js, for index lookups

// Speed multiplier per centreline sample: 1 on straights, ~0.6 in the marked
// corner zones, with the zones dilated backwards so cars begin braking before
// the apex and smoothed so the target speed ramps rather than steps.
function buildSpeedLimit(track) {
  const n = track.count;
  const zone = new Float32Array(n).fill(1);
  const flags = track.cornerFlags;
  for (let i = 0; i < n; i++) {
    if (!flags[i]) continue;
    // Braking zone: ~330 units before the corner, short run-out after.
    for (let k = -55; k <= 10; k++) {
      const j = (i + k + n) % n;
      if (zone[j] > 0.62) zone[j] = 0.62;
    }
  }
  // Smooth over ~±18 samples (108 units) so the limit rises/falls gradually.
  const limit = new Float32Array(n);
  const R = 18;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -R; k <= R; k++) sum += zone[(i + k + n) % n];
    limit[i] = sum / (2 * R + 1);
  }
  return limit;
}

// Build the AI field once (the track is a module singleton, so this is cheap
// to cache). Returns { list, limit }: list entries are {car, driver, phase}.
export function createField(track = TRACK) {
  const limit = buildSpeedLimit(track);
  const list = AI_DRIVERS.map((driver, i) => {
    const def = {
      name: driver.name,
      colour: driver.colour,
      accent: driver.accent,
      silhouette: driver.silhouette,
      topSpeed: 300 + 38 * driver.skill,
      accel: 195 + 20 * driver.skill,
      brakeDecel: 380 + 30 * driver.skill,
      gripLat: 7.0 + 0.8 * driver.skill,
      steerMax: 2.45 + 0.2 * driver.skill,
      hbGrip: 2.1 + 0.4 * driver.skill,
      hbYaw: 3.2 + 0.2 * driver.skill,
    };
    const car = createCar(def, driver.name, { bot: true });
    return { car, driver, phase: i * 1.7, limit };
  });
  return { list, limit };
}

// Rubber-band pace for one AI car. diffProg > 0 means the rival is ahead of
// the player and should lift slightly; negative means it should push.
function paceFor(car, playerProg, trackLength, lap) {
  const gap = wrapDist(car.prog - playerProg, trackLength);
  const band = clamp(-gap / trackLength, -0.12, 0.12) * 0.9; // behind -> faster
  const lapBoost = 1 + 0.018 * Math.min(lap, 4); // small per-lap gain
  return clamp(lapBoost + band, 0.88, 1.12);
}

// Pure-pursuit driver: aim at a lookahead point on the centreline offset by
// the driver's lane preference, brake for the corner speed limit, and use the
// handbrake to rotate through the tightest corners. Also used by shots.js to
// autopilot the player car for staged screenshots.
//
// ctx: {playerProg, lap} — lap is the AI car's own completed laps.
// opts: {offset (lane), paceScale}
export function lineInput(car, track, ctx = {}, opts = {}) {
  const offset = opts.offset ?? 0;
  const paceScale = opts.paceScale ?? 1;
  const n = track.count;

  const look = 52 + car.speed * 0.30;
  const targetS = car.prog + look * 1.12;

  // Corner speed limit under the car now and at the aim point ahead.
  const aheadIdx = Math.floor((((car.prog + look * 0.55) % track.length) + track.length) % track.length / SAMPLE) % n;
  const hereIdx = car.idx % n;
  const limit = car.__limit;
  const limHere = limit ? limit[hereIdx] : 1;
  const limAhead = limit ? limit[aheadIdx] : 1;
  const cornerFactor = Math.min(limHere, limAhead);

  // Aim point: centreline plus lane offset, tightened toward the middle in
  // corners so the car actually uses the apex.
  const effOffset = offset * (cornerFactor < 0.9 ? 0.55 : 1) + Math.sin(car.raceTime * 0.7 + (opts.phase || 0)) * 3;
  const aim = pointOnTrack(track, targetS, effOffset);

  const desired = Math.atan2(aim.y - car.y, aim.x - car.x);
  const err = wrapAngle(desired - car.angle);
  const steer = clamp(err * 2.6, -1, 1);

  const targetSpeed = car.def.topSpeed * cornerFactor * paceScale;
  const speed = car.speed;
  let throttle = 0;
  let brake = 0;
  let handbrake = false;
  if (speed < targetSpeed * 0.96) {
    throttle = 1;
  } else if (speed > targetSpeed * 1.05) {
    brake = clamp((speed - targetSpeed) / 110, 0.15, 1);
  } else {
    throttle = 0.45;
  }
  // Rotate hard through slow corners; keep it off on fast ones to stay stable.
  if (Math.abs(err) > 0.8 && speed > 80 && speed < targetSpeed * 1.15 && cornerFactor < 0.95) {
    handbrake = true;
  }
  return { throttle, brake, steer, handbrake };
}

// Control input for one AI car this step.
export function aiInput(entry, track, playerProg) {
  const { car, driver } = entry;
  car.__limit = entry.limit;
  const pace = paceFor(car, playerProg, track.length, car.lap);
  return lineInput(car, track, { playerProg }, {
    offset: driver.offset,
    paceScale: pace,
    phase: entry.phase,
  });
}

// Convenience for shots.js: drive the player car down the middle of the road.
export function autopilotInput(car, track, field) {
  car.__limit = field ? field.limit : null;
  return lineInput(car, track, {}, { offset: -4, paceScale: 1, phase: 0 });
}

// Exposed for tests/debugging: the wrapped arc gap between two cars.
export function gapTo(car, playerProg, trackLength) {
  return wrapDist(car.prog - playerProg, trackLength);
}
