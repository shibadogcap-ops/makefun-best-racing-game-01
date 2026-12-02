// The Apex Circuit: a closed-loop centreline built from named control
// corners, smoothed with a closed Catmull-Rom spline and resampled at even
// arc-length spacing so distance queries are cheap and exact.
//
// Conventions: "s" is arc distance along the direction of travel (world
// units, wraps at TRACK.length). Lateral offset is positive to the LEFT of
// travel, measured from the centreline.

import { CHECKPOINT_COUNT, TRACK_HALF } from './config.js';

// Control corners in order of travel. Names ending in corner sets mark
// stretches that get kerbs and count as braking zones for the AI.
const CONTROL = [
  { x: 420, y: 1560, name: 'start' },
  { x: 760, y: 1600, name: 'clover' },
  { x: 1120, y: 1530, name: 'clover' },
  { x: 1420, y: 1400, name: 'bend1' },
  { x: 1680, y: 1180, name: 'back' },
  { x: 1740, y: 900, name: 'esses' },
  { x: 1580, y: 680, name: 'esses' },
  { x: 1330, y: 600, name: 'serpentine' },
  { x: 1080, y: 660, name: 'serpentine' },
  { x: 900, y: 520, name: 'hairpin-entry' },
  { x: 760, y: 330, name: 'hairpin' },
  { x: 540, y: 270, name: 'hairpin-exit' },
  { x: 360, y: 400, name: 'west' },
  { x: 250, y: 640, name: 'west' },
  { x: 290, y: 900, name: 'southwest' },
  { x: 240, y: 1180, name: 'southwest' },
  { x: 320, y: 1390, name: 'start' },
];

const SAMPLE_SPACING = 6; // world units between centreline samples
const SPLINE_PER_SEG = 64; // dense samples per control segment pre-resample

const CORNER_NAMES = new Set([
  'clover', 'bend1', 'esses', 'serpentine',
  'hairpin-entry', 'hairpin', 'hairpin-exit',
]);

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

function build() {
  const n = CONTROL.length;

  // Dense Catmull-Rom samples around the closed loop.
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    const cornerHere = CORNER_NAMES.has(CONTROL[i].name) || CORNER_NAMES.has(CONTROL[(i + 1) % n].name);
    for (let j = 0; j < SPLINE_PER_SEG; j++) {
      const t = j / SPLINE_PER_SEG;
      dense.push({ ...catmullRom(p0, p1, p2, p3, t), corner: cornerHere });
    }
  }

  // Cumulative arc length over the dense closed polyline.
  const m = dense.length;
  const dcum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % m];
    dcum[i + 1] = dcum[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const denseLength = dcum[m];

  // Uniform resample: count samples of SAMPLE_SPACING; index k sits at
  // distance k*SAMPLE_SPACING, so cum is implicit and exact.
  const count = Math.max(8, Math.floor(denseLength / SAMPLE_SPACING));
  const pts = new Array(count);
  const cornerFlags = new Uint8Array(count);
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = k * SAMPLE_SPACING;
    while (seg < m - 1 && dcum[seg + 1] < target) seg++;
    const a = dense[seg];
    const b = dense[(seg + 1) % m];
    const span = dcum[seg + 1] - dcum[seg] || 1;
    const t = Math.min(1, Math.max(0, (target - dcum[seg]) / span));
    pts[k] = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    cornerFlags[k] = a.corner || b.corner ? 1 : 0;
  }
  const length = count * SAMPLE_SPACING;

  // Unit tangents (direction of travel) per sample.
  const tx = new Float32Array(count);
  const ty = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    tx[i] = dx / d;
    ty[i] = dy / d;
  }

  // 8 checkpoints evenly spaced; the first sits at 1/8 of a lap so the
  // standing-start line crossing cannot be mistaken for checkpoint 0.
  const checkpoints = [];
  for (let i = 0; i < CHECKPOINT_COUNT; i++) {
    const s = ((i + 1) / CHECKPOINT_COUNT) * length;
    const p = pointAtRaw(pts, count, length, s, tx, ty);
    checkpoints.push({ s, x: p.x, y: p.y, angle: p.angle });
  }

  const start = { s: 0, x: pts[0].x, y: pts[0].y, angle: Math.atan2(ty[0], tx[0]) };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    pts, tx, ty, length, count, checkpoints, start, cornerFlags,
    minX, minY, maxX, maxY,
    halfWidth: TRACK_HALF,
  };
}

// Interpolated pose at arc distance s (wraps). Used internally at build time.
function pointAtRaw(pts, count, length, s, tx, ty) {
  const wrapped = ((s % length) + length) % length;
  const f = wrapped / SAMPLE_SPACING;
  const i0 = Math.floor(f) % count;
  const i1 = (i0 + 1) % count;
  const t = f - Math.floor(f);
  const a = pts[i0];
  const b = pts[i1];
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(ty[i0] * (1 - t) + ty[i1] * t, tx[i0] * (1 - t) + tx[i1] * t),
  };
}

// Interpolated centreline pose at arc distance s (wraps around).
export function pointAt(track, s) {
  return pointAtRaw(track.pts, track.count, track.length, s, track.tx, track.ty);
}

// Nearest centreline sample to (x, y), refined over its neighbourhood.
// Returns { s, lat, idx }: arc distance, signed lateral offset (positive =
// left of travel), and the winning sample index.
export function nearest(track, x, y) {
  const n = track.count;
  const pts = track.pts;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const dx = x - pts[i].x;
    const dy = y - pts[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  // Sub-sample refine: project onto the two segments touching `best`.
  let bx = pts[best].x;
  let by = pts[best].y;
  for (let k = -2; k <= 2; k++) {
    const i = (best + k + n) % n;
    const dx = x - pts[i].x;
    const dy = y - pts[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; bx = pts[i].x; by = pts[i].y; best = i; }
  }
  void bx; void by;
  const p = pts[best];
  // Left normal of travel direction.
  const nx = -track.ty[best];
  const ny = track.tx[best];
  const lat = (x - p.x) * nx + (y - p.y) * ny;
  return { s: track.cum ? best * SAMPLE_SPACING : best * SAMPLE_SPACING, lat, idx: best };
}

// Signed distance helper: world point -> {s, lat} on the centreline.
export function locate(track, x, y) {
  return nearest(track, x, y);
}

// Off the asphalt when |lat| exceeds half width minus a small margin.
export function offTrack(track, x, y, margin = 6) {
  const q = nearest(track, x, y);
  return Math.abs(q.lat) > track.halfWidth - margin;
}

// World-space bounds of the circuit plus decoration margin.
export function worldBounds(track, margin = 260) {
  return {
    minX: track.minX - margin,
    minY: track.minY - margin,
    maxX: track.maxX + margin,
    maxY: track.maxY + margin,
  };
}

export const TRACK = build();
