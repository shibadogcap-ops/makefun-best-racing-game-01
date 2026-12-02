// Particles and race feedback: drift smoke, wall-scrape sparks, skid marks
// on the asphalt, screen shake on hard hits, and the chequered-flag wave at
// the finish. Everything lives in world space except the shake amplitude,
// which render.js turns into a screen offset.

import { TRACK } from './track.js';
import { hashRand } from './util.js';

const MAX_PARTICLES = 420;
const MAX_SKIDS = 5200;
const SKID_LIFE = 34; // seconds before a mark has faded away

export function createFx() {
  return {
    parts: [],   // {type,x,y,vx,vy,life,max,size,rot,vr,color}
    skids: [],   // {x1,y1,x2,y2,w,born}
    shake: 0,
    wave: 0,     // chequered flag wave timer at the line
    time: 0,
    confettiT: 0,
  };
}

function spawn(fx, p) {
  if (fx.parts.length >= MAX_PARTICLES) fx.parts.shift();
  fx.parts.push(p);
}

// Rear-axle world positions for smoke and skid marks.
function rearWheels(car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -Math.sin(car.angle);
  const ry = Math.cos(car.angle);
  const bx = car.x - fx * 19;
  const by = car.y - fy * 19;
  return [
    { x: bx + rx * 8, y: by + ry * 8 },
    { x: bx - rx * 8, y: by - ry * 8 },
  ];
}

function addSkid(fx, x1, y1, x2, y2, w = 4.5) {
  if (fx.skids.length >= MAX_SKIDS) fx.skids.shift();
  fx.skids.push({ x1, y1, x2, y2, w, born: fx.time });
}

// Called by race.js right after each stepCar() with that step's events.
// car._px/_py hold the position before the step (set by race.js).
export function carEvents(fx, car, ev, dt) {
  const wheels = rearWheels(car);

  if (ev.drifting && car.speed > 70) {
    for (const w of wheels) {
      spawn(fx, {
        type: 'smoke',
        x: w.x + (hashRand(fx.parts.length, 1) - 0.5) * 6,
        y: w.y + (hashRand(fx.parts.length, 2) - 0.5) * 6,
        vx: -car.vx * 0.15 + (hashRand(fx.parts.length, 3) - 0.5) * 30,
        vy: -car.vy * 0.15 + (hashRand(fx.parts.length, 4) - 0.5) * 30,
        life: 0, max: 0.7 + hashRand(fx.parts.length, 5) * 0.5,
        size: 5 + car.speed * 0.02,
        rot: 0, vr: 0,
        color: car.offroad ? '150,150,140' : '215,215,215',
      });
    }
    // Skid marks only on asphalt — grass tears itself up anyway.
    if (!car.offroad) {
      for (const w of wheels) {
        const ox = car.x - car._px;
        const oy = car.y - car._py;
        addSkid(fx, w.x - ox * 0.4, w.y - oy * 0.4, w.x, w.y, 4.2);
      }
    }
  }

  if (car.offroad && car.speed > 90 && hashRand(fx.time * 997 | 0, 7) < 0.3) {
    spawn(fx, {
      type: 'dust',
      x: car.x - Math.cos(car.angle) * 18,
      y: car.y - Math.sin(car.angle) * 18,
      vx: (hashRand(fx.parts.length, 8) - 0.5) * 40,
      vy: (hashRand(fx.parts.length, 9) - 0.5) * 40,
      life: 0, max: 0.6, size: 7, rot: 0, vr: 0, color: '140,150,110',
    });
  }

  if (ev.scraped > 0.08) {
    const side = car.lat >= 0 ? 1 : -1;
    const nx = -Math.sin(car.angle) * side;
    const ny = Math.cos(car.angle) * side;
    const n = ev.wallHit ? 14 : 5;
    for (let i = 0; i < n; i++) {
      spawn(fx, {
        type: 'spark',
        x: car.x + nx * 12 + (hashRand(i, fx.parts.length) - 0.5) * 8,
        y: car.y + ny * 12 + (hashRand(i, fx.parts.length + 40) - 0.5) * 8,
        vx: nx * (60 + hashRand(i, 3) * 160) + (hashRand(i, 4) - 0.5) * 80,
        vy: ny * (60 + hashRand(i, 5) * 160) + (hashRand(i, 6) - 0.5) * 80 - 40,
        life: 0, max: 0.25 + hashRand(i, 7) * 0.3,
        size: 1.6 + hashRand(i, 8) * 1.6,
        rot: 0, vr: 0,
        color: hashRand(i, 9) < 0.5 ? '255,190,80' : '255,240,160',
      });
    }
    fx.shake = Math.max(fx.shake, Math.min(16, ev.scraped * 26 + (ev.wallHit ? 5 : 0)));
  }
}

// Chequered-flag wave + confetti at the start/finish line.
export function finishWave(fx) {
  fx.wave = 3.2;
  fx.confettiT = 0;
  const s = TRACK.start;
  for (let i = 0; i < 160; i++) {
    const lat = (hashRand(i, 11) - 0.5) * TRACK.halfWidth * 2;
    const along = (hashRand(i, 12) - 0.5) * 30;
    spawn(fx, {
      type: 'confetti',
      x: s.x - Math.sin(s.angle) * lat + Math.cos(s.angle) * along,
      y: s.y + Math.cos(s.angle) * lat + Math.sin(s.angle) * along,
      vx: (hashRand(i, 13) - 0.5) * 220,
      vy: -60 - hashRand(i, 14) * 160,
      life: 0, max: 1.6 + hashRand(i, 15) * 1.4,
      size: 3 + hashRand(i, 16) * 3,
      rot: hashRand(i, 17) * Math.PI,
      vr: (hashRand(i, 18) - 0.5) * 12,
      color: ['255,80,80', '255,220,80', '90,200,255', '255,255,255', '120,230,120'][i % 5],
    });
  }
}

export function stepFx(fx, dt) {
  fx.time += dt;
  if (fx.wave > 0) fx.wave -= dt;
  if (fx.shake > 0) fx.shake *= Math.exp(-6 * dt);
  if (fx.shake < 0.05) fx.shake = 0;

  // Confetti keeps raining on the line while the wave plays.
  if (fx.wave > 0) {
    fx.confettiT -= dt;
    if (fx.confettiT <= 0) {
      fx.confettiT = 0.06;
      const s = TRACK.start;
      const i = fx.parts.length;
      const lat = (hashRand(i, 21) - 0.5) * TRACK.halfWidth * 2;
      spawn(fx, {
        type: 'confetti',
        x: s.x - Math.sin(s.angle) * lat,
        y: s.y + Math.cos(s.angle) * lat - 10,
        vx: (hashRand(i, 22) - 0.5) * 120,
        vy: -40 - hashRand(i, 23) * 80,
        life: 0, max: 2.2,
        size: 3 + hashRand(i, 24) * 3,
        rot: hashRand(i, 25) * Math.PI,
        vr: (hashRand(i, 26) - 0.5) * 10,
        color: ['255,80,80', '255,220,80', '90,200,255', '255,255,255'][i % 4],
      });
    }
  }

  for (let i = fx.parts.length - 1; i >= 0; i--) {
    const p = fx.parts[i];
    p.life += dt;
    if (p.life >= p.max) {
      fx.parts.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.type === 'spark' || p.type === 'confetti') p.vy += 320 * dt;
    if (p.type === 'smoke' || p.type === 'dust') {
      p.vx *= Math.exp(-1.6 * dt);
      p.vy *= Math.exp(-1.6 * dt);
      p.size += dt * 14;
    }
    p.rot += p.vr * dt;
  }

  // Cull fully faded skid marks occasionally.
  if (fx.skids.length > 0 && fx.time % 1 < dt) {
    const cutoff = fx.time - SKID_LIFE;
    let w = 0;
    for (let i = 0; i < fx.skids.length; i++) {
      if (fx.skids[i].born > cutoff) fx.skids[w++] = fx.skids[i];
    }
    fx.skids.length = w;
  }
}

// World-space drawing; the caller has already applied the camera transform.
export function drawFxWorld(ctx, fx) {
  // Skid marks: dark rubber streaks.
  ctx.lineCap = 'round';
  for (const s of fx.skids) {
    const age = fx.time - s.born;
    const a = Math.max(0, 0.5 * (1 - age / SKID_LIFE));
    if (a <= 0.01) continue;
    ctx.strokeStyle = `rgba(18,18,22,${a.toFixed(3)})`;
    ctx.lineWidth = s.w;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }

  for (const p of fx.parts) {
    const t = p.life / p.max;
    if (p.type === 'smoke' || p.type === 'dust') {
      const a = (p.type === 'smoke' ? 0.34 : 0.3) * (1 - t);
      ctx.fillStyle = `rgba(${p.color},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'spark') {
      ctx.strokeStyle = `rgba(${p.color},${(1 - t).toFixed(3)})`;
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      ctx.stroke();
    } else if (p.type === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = `rgba(${p.color},${(1 - t * t).toFixed(3)})`;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }
}
