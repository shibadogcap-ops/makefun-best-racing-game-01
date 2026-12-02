// Canvas renderer for VELVET APEX. One world pass (grass, asphalt ribbon,
// kerbs, start line, tyre stacks, grandstands, skid marks, cars, particles,
// finish flag) under a camera transform, then screen-space speed lines and
// the HUD from hud.js.
//
// The camera follows the player at a fixed zoom; on the title/select screens
// it pulls back to frame the whole circuit as a backdrop.

import { PALETTE, TRACK_HALF, TRACK_WIDTH, VIEW_H, VIEW_W } from './config.js';
import { TRACK, locate, worldBounds } from './track.js';
import { pointOnTrack } from './car.js';
import { drawCarSprite } from './carart.js';
import { drawFxWorld } from './fx.js';
import { drawHud } from './hud.js';
import { hashRand } from './util.js';

// ------------------------------------------------------------------ static
// Everything below is built once: the track is a module singleton.

function buildTrackPaths() {
  const path = new Path2D();
  TRACK.pts.forEach((p, i) => {
    if (i === 0) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
  });
  path.closePath();
  return path;
}

// Edge-offset point: lat > 0 is left of travel.
function edgePoint(i, lat) {
  const p = TRACK.pts[i];
  const nx = -TRACK.ty[i];
  const ny = TRACK.tx[i];
  return { x: p.x + nx * lat, y: p.y + ny * lat };
}

// Kerb paths: on corner-flagged stretches, alternating red/white strips
// just inside each asphalt edge.
function buildKerbs() {
  const red = new Path2D();
  const white = new Path2D();
  const n = TRACK.count;
  const inner = TRACK_HALF - 7;
  for (const side of [1, -1]) {
    const lat = side * inner;
    let run = [];
    let runIdx = 0;
    const flush = () => {
      if (run.length < 3) { run = []; return; }
      const path = runIdx % 2 === 0 ? red : white;
      run.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
      run = [];
      runIdx++;
    };
    for (let i = 0; i <= n; i++) {
      const idx = i % n;
      if (TRACK.cornerFlags[idx]) {
        run.push(edgePoint(idx, lat));
      } else {
        flush();
      }
    }
    flush();
  }
  return { red, white };
}

// Scatter decoration: tyre stacks at corner outsides, grandstands on the
// straights — all verified off the asphalt ribbon.
function buildDecor() {
  const tyres = [];
  const stands = [];
  const n = TRACK.count;
  const step = Math.floor(n / 16);
  let placed = 0;
  for (let i = 0; i < n && placed < 14; i += step) {
    if (!TRACK.cornerFlags[i]) continue;
    // Turn direction from tangents ahead/behind; outside is opposite.
    const a = TRACK.pts[(i - 8 + n) % n];
    const b = TRACK.pts[(i + 8) % n];
    const t1x = TRACK.pts[(i - 7 + n) % n].x - a.x;
    const t1y = TRACK.pts[(i - 7 + n) % n].y - a.y;
    const cross = t1x * (b.y - a.y) - t1y * (b.x - a.x);
    const out = cross > 0 ? -1 : 1; // inside of a left turn is +lat
    const lat = out * (TRACK_HALF + 24 + hashRand(i, 31) * 10);
    const q = TRACK.pts[i];
    const nx = -TRACK.ty[i];
    const ny = TRACK.tx[i];
    const wx = q.x + nx * lat;
    const wy = q.y + ny * lat;
    // Confirm it's clear of the road (nearest-centreline check).
    const near = locate(TRACK, wx, wy).lat;
    if (Math.abs(near) < TRACK_HALF + 16) continue;
    tyres.push({ x: wx, y: wy, a: Math.atan2(ny, nx) });
    placed++;
  }
  // Grandstands: two on the start straight area, two mid-circuit.
  const standSpots = [0.02, 0.3, 0.55, 0.78];
  standSpots.forEach((f, k) => {
    const s = f * TRACK.length;
    const side = k % 2 === 0 ? 1 : -1;
    const lat = side * (TRACK_HALF + 78 + hashRand(k, 77) * 30);
    const p = pointOnTrack(TRACK, s, lat);
    if (Math.abs(nearestLat(p.x, p.y)) < TRACK_HALF + 46) return;
    stands.push({ x: p.x, y: p.y, angle: p.angle, w: 240 + hashRand(k, 78) * 80, h: 44 });
  });
  return { tyres, stands };
}

// Signed lateral distance of a world point to the centreline.
function nearestLat(x, y) {
  return locate(TRACK, x, y).lat;
}

// Grass speckle field covering the world bounds.
function buildGrass() {
  const b = worldBounds(TRACK, 320);
  const specks = [];
  const count = 1400;
  for (let i = 0; i < count; i++) {
    specks.push({
      x: b.minX + hashRand(i, 5) * (b.maxX - b.minX),
      y: b.minY + hashRand(i, 6) * (b.maxY - b.minY),
      r: 1 + hashRand(i, 7) * 2.6,
      a: 0.05 + hashRand(i, 8) * 0.12,
      flower: hashRand(i, 9) < 0.06,
    });
  }
  return specks;
}

const TRACK_PATH = buildTrackPaths();
const KERBS = buildKerbs();
const DECOR = buildDecor();
const GRASS = buildGrass();
const BOUNDS = worldBounds(TRACK, 320);

// ------------------------------------------------------------------ camera

function cameraFor(game) {
  const fit = () => {
    const w = BOUNDS.maxX - BOUNDS.minX;
    const h = BOUNDS.maxY - BOUNDS.minY;
    const sc = Math.min(VIEW_W / (w + 60), VIEW_H / (h + 60));
    return {
      sc,
      cx: (BOUNDS.minX + BOUNDS.maxX) / 2,
      cy: (BOUNDS.minY + BOUNDS.maxY) / 2,
    };
  };
  if (!game.player || game.screen === 'title' || game.screen === 'select') return fit();
  const p = game.player;
  const sc = 0.92;
  // Look a little ahead of the nose.
  let cx = p.x + Math.cos(p.angle) * 70;
  let cy = p.y + Math.sin(p.angle) * 70;
  const hw = VIEW_W / sc / 2;
  const hh = VIEW_H / sc / 2;
  cx = Math.min(BOUNDS.maxX - hw, Math.max(BOUNDS.minX + hw, cx));
  cy = Math.min(BOUNDS.maxY - hh, Math.max(BOUNDS.minY + hh, cy));
  return { sc, cx, cy };
}

// ------------------------------------------------------------------ pieces

function drawStartLine(ctx) {
  // Chequered strip across the road at s=0, two rows deep.
  const s0 = TRACK.start;
  const nx = -Math.sin(s0.angle); // left normal
  const ny = Math.cos(s0.angle);
  const fx = Math.cos(s0.angle);
  const fy = Math.sin(s0.angle);
  const cell = 9;
  const cols = Math.ceil((TRACK_HALF * 2) / cell);
  for (let row = -1; row <= 0; row++) {
    for (let c = 0; c < cols; c++) {
      const lat = -TRACK_HALF + cell / 2 + c * cell;
      const along = row * cell + cell / 2 - cell / 2;
      const x = s0.x + nx * lat + fx * along;
      const y = s0.y + ny * lat + fy * along;
      ctx.fillStyle = (c + row + 1) % 2 === 0 ? '#f2efe6' : '#181a1e';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s0.angle);
      ctx.fillRect(-cell / 2, -cell / 2, cell, cell);
      ctx.restore();
    }
  }
}

function drawTyreStack(ctx, t) {
  // Three dark tyres in a triangle.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(t.x + 3, t.y + 5, 15, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  const offs = [[-8, -6], [8, -6], [0, 8]];
  for (const [dx, dy] of offs) {
    const c = Math.cos(t.a), s = Math.sin(t.a);
    const x = t.x + dx * c - dy * s;
    const y = t.y + dx * s + dy * c;
    ctx.fillStyle = '#1b1d22';
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0c0d10';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#2e323a';
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStand(ctx, st) {
  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.rotate(st.angle);
  // Shadow + body + roof + crowd strip.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-st.w / 2 + 4, -st.h / 2 + 6, st.w, st.h);
  ctx.fillStyle = PALETTE.stand;
  ctx.fillRect(-st.w / 2, -st.h / 2, st.w, st.h);
  ctx.fillStyle = PALETTE.standRoof;
  ctx.fillRect(-st.w / 2, -st.h / 2 - 8, st.w, 10);
  // Crowd dots.
  for (let i = 0; i < st.w / 9; i++) {
    const shade = hashRand(i, Math.round(st.x)) < 0.5 ? '#c8b89a' : '#7a4a3a';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(-st.w / 2 + 8 + i * 9, -st.h / 2 + st.h * 0.55, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFlagWave(ctx, fx) {
  if (fx.wave <= 0) return;
  const s = TRACK.start;
  const t = fx.wave;
  // Pole at the side of the line.
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const px = s.x + nx * (TRACK_HALF + 26);
  const py = s.y + ny * (TRACK_HALF + 26);
  ctx.strokeStyle = '#d8d4c8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py - 90);
  ctx.stroke();
  // Waving chequered flag.
  const fw = 64;
  const fh = 40;
  const topX = px;
  const topY = py - 90;
  const cols = 8;
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wob = Math.sin(t * 9 + c * 0.7 + r * 0.4) * (2 + c * 0.35);
      const x = topX + (c / cols) * fw;
      const y = topY + (r / rows) * fh + wob * 0.4;
      ctx.fillStyle = (c + r) % 2 === 0 ? '#f4f1e8' : '#15161a';
      ctx.fillRect(x, y, fw / cols + 0.6, fh / rows + 0.6);
    }
  }
}

function drawSpeedLines(ctx, game) {
  const p = game.player;
  if (!p || game.screen !== 'racing') return;
  const top = p.def.topSpeed;
  const v = Math.abs(p.vx * Math.cos(p.angle) + p.vy * Math.sin(p.angle));
  const k = Math.max(0, (v / top - 0.72) / 0.28);
  if (k <= 0) return;
  ctx.strokeStyle = `rgba(255,255,255,${(0.10 * k).toFixed(3)})`;
  ctx.lineWidth = 2;
  const frame = Math.floor(game.raceTime * 30);
  for (let i = 0; i < 14; i++) {
    const edge = i % 4;
    const t = hashRand(i, frame);
    let x, y, dx, dy;
    if (edge === 0) { x = -20; y = t * VIEW_H; dx = 60 + t * 80; dy = 0; }
    else if (edge === 1) { x = VIEW_W + 20; y = t * VIEW_H; dx = -(60 + t * 80); dy = 0; }
    else if (edge === 2) { x = t * VIEW_W; y = -20; dx = 0; dy = 60 + t * 80; }
    else { x = t * VIEW_W; y = VIEW_H + 20; dx = 0; dy = -(60 + t * 80); }
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ frame

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;

  function resize() {
    // Internal resolution stays 1280x800; CSS letterboxes to the window.
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sc = Math.min(vw / VIEW_W, vh / VIEW_H);
    canvas.style.width = `${Math.floor(VIEW_W * sc)}px`;
    canvas.style.height = `${Math.floor(VIEW_H * sc)}px`;
  }
  window.addEventListener('resize', resize);
  resize();

  function drawWorld(game, cam) {
    const { sc, cx, cy } = cam;
    const fx = game.fx;
    const shakeX = fx ? (hashRand(Math.floor(fx.time * 60), 3) - 0.5) * fx.shake : 0;
    const shakeY = fx ? (hashRand(Math.floor(fx.time * 60), 4) - 0.5) * fx.shake : 0;
    const ox = VIEW_W / 2 - (cx + shakeX / sc) * sc;
    const oy = VIEW_H / 2 - (cy + shakeY / sc) * sc;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.grassA;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.setTransform(sc, 0, 0, sc, ox, oy);

    // Grass texture.
    for (const s of GRASS) {
      ctx.fillStyle = s.flower
        ? `rgba(240,220,120,${s.a + 0.08})`
        : `rgba(30,70,30,${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Asphalt: dark shoulder, then the ribbon, then centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = TRACK_WIDTH + 14;
    ctx.stroke(TRACK_PATH);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_WIDTH;
    ctx.stroke(TRACK_PATH);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = TRACK_WIDTH - 30;
    ctx.stroke(TRACK_PATH);
    ctx.strokeStyle = PALETTE.line;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 22]);
    ctx.stroke(TRACK_PATH);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Kerbs on the corner stretches.
    ctx.lineWidth = 8;
    ctx.strokeStyle = PALETTE.kerbRed;
    ctx.stroke(KERBS.red);
    ctx.strokeStyle = PALETTE.kerbWhite;
    ctx.stroke(KERBS.white);

    drawStartLine(ctx);

    for (const t of DECOR.tyres) drawTyreStack(ctx, t);
    for (const st of DECOR.stands) drawStand(ctx, st);

    if (fx) drawFxWorld(ctx, fx);

    // Cars, painter-sorted by y for believable overlap.
    const cars = [...game.cars].sort((a, b) => a.y - b.y);
    for (const car of cars) {
      drawCarSprite(ctx, car.def, { x: car.x, y: car.y, angle: car.angle, scale: 1, shadow: true });
    }

    drawFlagWave(ctx, fx || { wave: 0 });
  }

  function draw(game) {
    const cam = cameraFor(game);
    drawWorld(game, cam);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawSpeedLines(ctx, game);
    drawHud(ctx, game);
  }

  return { draw, resize };
}
