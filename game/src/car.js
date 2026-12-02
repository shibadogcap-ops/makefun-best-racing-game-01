// Car physics for VELVET APEX: a velocity-vector model (not a kinematic
// bicycle) so drifts are natural — the nose can point one way while the
// momentum carries another. stepCar() mutates the car and reports events
// (wall scrape, off-track, drift) for FX and audio.

import { TRACK_HALF } from './config.js';
import { nearest } from './track.js';

export const CAR_HALF_WIDTH = 9; // half the car's width, for wall clearance

// Create a car. def carries the stat block (player or AI). opts may set
// gridS/gridLat for starting pose; otherwise the car sits at s=0 centre.
export function createCar(def, name, opts = {}) {
  return {
    def,
    name: name ?? def.name ?? 'CAR',
    isPlayer: !!opts.isPlayer,
    bot: !!opts.bot,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    steer: 0,          // smoothed steering input, -1..1
    throttleVis: 0,    // for engine audio/fx
    // race bookkeeping (owned by race.js)
    s: 0, lat: 0, idx: 0,
    prog: 0, prevS: 0,
    lap: 0, cpIndex: 0, armed: false,
    raceTime: 0, lapStart: 0, lastLap: 0, bestLap: Infinity,
    finished: false, finishTime: 0,
    wrongWayT: 0, stuckT: 0,
    // per-step events, refreshed each stepCar call
    scraped: 0, offroad: false, drifting: false, speed: 0,
  };
}

// Place a car on the grid: back = world units before the start line,
// lat = lateral offset from the centreline (positive = left of travel).
// s is arc distance; values past the line wrap thanks to pointAt.
export function placeOnGrid(car, track, back, lat) {
  const s = track.length - back;
  const p = pointOnTrack(track, s, lat);
  car.x = p.x; car.y = p.y; car.angle = p.angle;
  car.vx = 0; car.vy = 0;
  car.steer = 0;
  car.s = ((s % track.length) + track.length) % track.length;
  car.prevS = car.s;
  car.prog = s; // may be "negative" — unwrapped progress handles it
  car.lat = lat;
  car.lap = 0; car.cpIndex = 0; car.armed = false;
  car.finished = false;
  return car;
}

// World position of centreline point at arc distance s plus lateral offset.
export function pointOnTrack(track, s, lat = 0) {
  const wrapped = ((s % track.length) + track.length) % track.length;
  const f = wrapped / 6; // SAMPLE_SPACING in track.js
  const i0 = Math.floor(f) % track.count;
  const i1 = (i0 + 1) % track.count;
  const t = f - Math.floor(f);
  const a = track.pts[i0];
  const b = track.pts[i1];
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  // Left normal of interpolated tangent.
  const ang = Math.atan2(track.ty[i0] * (1 - t) + track.ty[i1] * t, track.tx[i0] * (1 - t) + track.tx[i1] * t);
  return { x: x - Math.sin(ang) * lat, y: y + Math.cos(ang) * lat, angle: ang };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

// Advance one car by dt seconds. input: {throttle 0..1, brake 0..1,
// steer -1..1, handbrake bool}. events object is cleared and repopulated.
export function stepCar(car, input, track, dt) {
  const def = car.def;
  const ev = { scraped: 0, offroad: false, drifting: false, wallHit: false };

  // --- longitudinal -----------------------------------------------------
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -Math.sin(car.angle); // left normal of the car
  const ry = Math.cos(car.angle);
  let vF = car.vx * fx + car.vy * fy;   // forward speed
  let vL = car.vx * rx + car.vy * ry;   // lateral slide speed

  const topSpeed = def.topSpeed;
  const hb = !!input.handbrake;

  if (input.throttle > 0) {
    // Stronger pull when moving forward; weaker when reversing.
    const scale = vF < -10 ? 0.45 : 1;
    vF += def.accel * input.throttle * scale * dt;
  }
  if (input.brake > 0) {
    if (vF > 8) vF -= def.brakeDecel * input.brake * dt;
    else vF = Math.max(vF - def.accel * 0.55 * input.brake * dt, -95); // reverse
  }

  // Drag: quadratic-ish feel via linear term scaled by speed; handbrake
  // keeps speed (spec) so it drags less longitudinally.
  const dragK = hb ? 0.10 : 0.16;
  vF -= vF * dragK * dt * (1 + Math.abs(vF) / topSpeed * 0.6);

  // --- steering ---------------------------------------------------------
  // Steering authority peaks at medium speed and fades at very low/high
  // speed; handbrake sharpens the yaw for rotations.
  const speedAbs = Math.abs(vF);
  const speedFactor = clamp(speedAbs / 70, 0, 1) * (1 - clamp(speedAbs / (topSpeed * 1.25), 0, 0.45));
  const targetSteer = clamp(input.steer, -1, 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);
  const yawRate = car.steer * def.steerMax * speedFactor * (vF >= -5 ? 1 : -1);
  const hbBoost = hb ? def.hbYaw / def.steerMax : 1;
  car.angle += yawRate * hbBoost * dt;

  // --- lateral grip -----------------------------------------------------
  // vL is killed exponentially; handbrake slashes grip so the tail steps
  // out while forward speed is preserved.
  const grip = hb ? def.hbGrip : def.gripLat;
  vL *= Math.exp(-grip * dt);

  // Recompose velocity in the (possibly rotated) heading frame.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -Math.sin(car.angle);
  const nry = Math.cos(car.angle);
  // Rotate the old velocity vector into the new frame: cheap approximation —
  // keep the world velocity and re-extract components.
  const worldVx = fx * vF + rx * vL;
  const worldVy = fy * vF + ry * vL;
  car.vx = nfx * (worldVx * nfx + worldVy * nfy) + nrx * (worldVx * nrx + worldVy * nry);
  car.vy = nfy * (worldVx * nfx + worldVy * nfy) + nry * (worldVx * nrx + worldVy * nry);

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // --- track position, walls, surface ------------------------------------
  const q = nearest(track, car.x, car.y);
  car.s = q.s;
  car.lat = q.lat;
  car.idx = q.idx;

  const onRoad = Math.abs(q.lat) <= track.halfWidth - 4;
  car.offroad = !onRoad;
  if (!onRoad) {
    // Grass: heavy drag and a lower effective top speed.
    const g = Math.exp(-2.6 * dt);
    car.vx *= g;
    car.vy *= g * 0.4 + 0.6 * g; // mostly uniform slowdown
    if (input.throttle > 0) {
      // cap grass speed by scaling forward velocity
      const f2x = Math.cos(car.angle), f2y = Math.sin(car.angle);
      let vF2 = car.vx * f2x + car.vy * f2y;
      const grassCap = topSpeed * 0.52;
      if (vF2 > grassCap) {
        const excess = vF2 - grassCap;
        car.vx -= f2x * excess * Math.min(1, dt * 6);
        car.vy -= f2y * excess * Math.min(1, dt * 6);
      }
    }
  }

  // Wall: outside the asphalt edge plus shoulder is a barrier. The wall
  // slides rather than pins: only the velocity component pointing into the
  // barrier is removed, so tangential speed carries the car along the wall
  // and throttle can still build pace (or the player can steer back on).
  const wallLat = track.halfWidth + 14 - CAR_HALF_WIDTH;
  if (Math.abs(q.lat) > wallLat) {
    const p = track.pts[q.idx];
    const nx = -track.ty[q.idx]; // left normal
    const ny = track.tx[q.idx];
    const sign = q.lat > 0 ? 1 : -1;
    // Clamp position to the wall line, projecting along the normal only so
    // tangential progress along the barrier is preserved.
    const off = (car.x - p.x) * nx + (car.y - p.y) * ny;
    const excess = off - wallLat * sign;
    car.x -= nx * excess;
    car.y -= ny * excess;
    // Outward normal velocity is the part aimed into the wall.
    const vn = car.vx * nx * sign + car.vy * ny * sign;
    if (vn > 0) {
      car.vx -= nx * sign * vn;
      car.vy -= ny * sign * vn;
    }
    ev.scraped = Math.min(1, Math.max(0, vn) / 260);
    ev.wallHit = vn > 40;
    // Scrub is gentle while grazing; a real hit (vn above ~80 u/s) scrubs
    // harder. 0.995/step at 120 Hz is ~55%/s — noticeable but never a pin.
    const scrub = vn > 80 ? 0.9 : 0.995;
    car.vx *= scrub;
    car.vy *= scrub;
  }

  // Drift flag for fx/audio: meaningful lateral slide at speed.
  const latNow = Math.abs(car.vx * rx + car.vy * ry);
  ev.drifting = (hb || latNow > 55) && speedAbs > 60;

  car.speed = Math.hypot(car.vx, car.vy);
  car.throttleVis = input.throttle;
  return ev;
}

export function kmh(car) {
  return Math.round(Math.abs(car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle)) * 0.42);
}
