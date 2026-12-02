// All screen-space UI: the racing HUD (lap, position, speed, times, minimap,
// position tower, countdown lights, wrong-way warning) plus the title/car-
// select, pause and results screens. Drawn in canvas pixels on top of the
// world — never in world space, so it stays crisp at any camera zoom.

import { LAPS, PLAYER_CARS, SELECT_CARDS, TRACK_HALF, VIEW_H, VIEW_W } from './config.js';
import { TRACK } from './track.js';
import { pointOnTrack, kmh } from './car.js';
import { drawCarSprite } from './carart.js';
import {
  SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACING,
  SCREEN_SELECT, SCREEN_TITLE, formatTime,
} from './race.js';
import { clamp } from './util.js';

const INK = '#f2efe6';
const DIM = 'rgba(242,239,230,0.55)';
const PANEL = 'rgba(14,17,24,0.72)';
const GOLD = '#e8b93c';

function panel(ctx, x, y, w, h, r = 10, fill = PANEL) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// ---------------------------------------------------------------- minimap

let miniBase = null;
function minimapBase() {
  if (miniBase) return miniBase;
  const S = 196;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const pad = 14;
  const w = TRACK.maxX - TRACK.minX;
  const h = TRACK.maxY - TRACK.minY;
  const sc = Math.min((S - pad * 2) / w, (S - pad * 2) / h);
  const ox = (S - w * sc) / 2 - TRACK.minX * sc;
  const oy = (S - h * sc) / 2 - TRACK.minY * sc;
  g.fillStyle = 'rgba(20,26,20,0.85)';
  g.beginPath();
  g.roundRect(0, 0, S, S, 12);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1.5;
  g.stroke();
  // Road ribbon.
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = '#4a4e57';
  g.lineWidth = TRACK_HALF * 2 * sc * 0.96;
  g.beginPath();
  TRACK.pts.forEach((p, i) => {
    const x = p.x * sc + ox;
    const y = p.y * sc + oy;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
  g.stroke();
  // Centre dashes.
  g.strokeStyle = 'rgba(240,235,215,0.5)';
  g.lineWidth = Math.max(1, 2 * sc);
  g.setLineDash([4, 5]);
  g.beginPath();
  TRACK.pts.forEach((p, i) => {
    const x = p.x * sc + ox;
    const y = p.y * sc + oy;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
  g.stroke();
  g.setLineDash([]);
  miniBase = { canvas: c, sc, ox, oy, size: S };
  return miniBase;
}

function drawMinimap(ctx, game) {
  const m = minimapBase();
  const x = 18;
  const y = VIEW_H - m.size - 18;
  ctx.drawImage(m.canvas, x, y);
  // Car dots.
  for (const car of game.cars) {
    const p = pointOnTrack(TRACK, car.prog, car.lat);
    const px = x + p.x * m.sc + m.ox;
    const py = y + p.y * m.sc + m.oy;
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.def.colour;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------- race HUD

function drawRaceHud(ctx, game) {
  const player = game.player;

  // Top bar.
  panel(ctx, 14, 12, 210, 74);
  text(ctx, `LAP ${Math.min(player ? player.lap + 1 : 1, LAPS)}/${LAPS}`, 30, 34, 15, DIM);
  text(ctx, `${formatTime(game.raceTime)}`, 30, 62, 17);

  panel(ctx, VIEW_W / 2 - 90, 12, 180, 74);
  text(ctx, 'POSITION', VIEW_W / 2, 32, 13, DIM, 'center');
  text(ctx, `${game.playerPos}/${game.cars.length || 5}`, VIEW_W / 2, 60, 30, GOLD, 'center');

  panel(ctx, VIEW_W - 224, 12, 210, 74);
  const spd = player ? kmh(player) : 0;
  text(ctx, `${spd}`, VIEW_W - 118, 36, 30, INK, 'center');
  text(ctx, 'km/h', VIEW_W - 52, 44, 13, DIM);
  const best = player && isFinite(player.bestLap) ? formatTime(player.bestLap) : '--:--.-';
  text(ctx, `BEST ${best}`, VIEW_W - 118, 64, 13, DIM, 'center');

  // Position tower on the right.
  const tx = VIEW_W - 168;
  let ty = 110;
  panel(ctx, tx - 14, ty - 8, 154, game.positions.length * 26 + 16, 8);
  game.positions.forEach((car, i) => {
    const y = ty + i * 26;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(232,185,60,0.16)';
      ctx.fillRect(tx - 8, y - 11, 142, 22);
    }
    text(ctx, `${i + 1}`, tx + 8, y, 14, car.isPlayer ? GOLD : DIM);
    ctx.fillStyle = car.def.colour;
    ctx.beginPath();
    ctx.arc(tx + 30, y, 5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, car.name, tx + 42, y, 14, car.isPlayer ? INK : DIM);
    if (car.isPlayer) text(ctx, '◀', tx + 128, y, 12, GOLD);
  });

  drawMinimap(ctx, game);

  // Wrong way warning.
  if (player && player.wrongWayT > 0.7 && (game.screen === SCREEN_RACING || game.screen === SCREEN_COUNTDOWN)) {
    const blink = Math.sin(game.raceTime * 14) > 0;
    if (blink) {
      text(ctx, '⚠ WRONG WAY', VIEW_W / 2, 190, 34, '#ff5040', 'center');
    }
  }

  // Countdown lights: three reds, then green GO.
  if (game.screen === SCREEN_COUNTDOWN) {
    const remaining = game.countdown;
    const lit = remaining > 2.7 ? 1 : remaining > 1.8 ? 2 : remaining > 0.9 ? 3 : 0;
    const go = remaining <= 0.9;
    const labels = ['3', '2', '1'];
    for (let i = 0; i < 3; i++) {
      const cx = VIEW_W / 2 + (i - 1) * 74;
      const cy = 120;
      const on = go ? false : i < lit;
      ctx.fillStyle = on ? '#ff3b30' : 'rgba(60,64,74,0.9)';
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!go) text(ctx, labels[i], cx, cy, 22, on ? '#fff' : 'rgba(255,255,255,0.25)', 'center');
    }
    if (go) {
      ctx.fillStyle = '#2fd35f';
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(VIEW_W / 2, 120, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      text(ctx, 'GO', VIEW_W / 2, 120, 20, '#fff', 'center');
    }
  }

  // Centre banner (GO!, FINAL LAP, FINISH!).
  if (game.banner && game.banner.text) {
    const a = clamp((game.banner.until - game.raceTime) / 0.4, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    const size = game.banner.text.length > 5 ? 54 : 72;
    text(ctx, game.banner.text, VIEW_W / 2, 320, size, GOLD, 'center');
    if (game.banner.sub) text(ctx, game.banner.sub, VIEW_W / 2, 372, 20, DIM, 'center');
    ctx.restore();
  }
}

// ---------------------------------------------------------------- screens

function drawTitleSelect(ctx, game) {
  // Dim the track backdrop.
  ctx.fillStyle = 'rgba(8,11,17,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  text(ctx, 'VELVET', VIEW_W / 2, 120, 84, INK, 'center', 800);
  text(ctx, 'APEX', VIEW_W / 2, 190, 84, GOLD, 'center', 800);
  text(ctx, '3 LAPS · APEX CIRCUIT · 4 RIVALS', VIEW_W / 2, 238, 17, DIM, 'center', 600);

  SELECT_CARDS.forEach((c, i) => {
    const def = PLAYER_CARS[i];
    const active = i === game.select;
    panel(ctx, c.x, c.y, c.w, c.h, 14);
    if (active) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(c.x - 3, c.y - 3, c.w + 6, c.h + 6, 16);
      ctx.stroke();
    }
    // Selected badge at the top of the card, clear of the sprite and bars.
    if (active) {
      text(ctx, '★ SELECTED', c.x + c.w / 2, c.y + 22, 14, GOLD, 'center', 800);
    }
    // Car sprite, slightly angled for style.
    drawCarSprite(ctx, def, {
      x: c.x + c.w / 2, y: c.y + 108, angle: -0.35, scale: 1.7, shadow: true,
    });
    text(ctx, def.name, c.x + c.w / 2, c.y + 196, 24, active ? INK : DIM, 'center');
    text(ctx, def.tag, c.x + c.w / 2, c.y + 222, 13, active ? GOLD : DIM, 'center', 500);
    // Stat bars.
    const stats = [
      ['SPD', def.topSpeed / 385],
      ['ACC', def.accel / 225],
      ['GRP', def.gripLat / 9.5],
    ];
    stats.forEach(([label, v], k) => {
      const by = c.y + 246 + k * 18;
      text(ctx, label, c.x + 26, by, 11, DIM);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(c.x + 66, by - 4, 130, 8);
      ctx.fillStyle = active ? def.colour : 'rgba(255,255,255,0.45)';
      ctx.fillRect(c.x + 66, by - 4, 130 * clamp(v, 0, 1), 8);
    });
  });

  text(ctx, '← → choose car · ENTER / click to start', VIEW_W / 2, 660, 18, INK, 'center', 600);
  text(ctx, 'WASD or arrows drive · SPACE handbrake · ESC pause · R restart', VIEW_W / 2, 692, 15, DIM, 'center', 500);
  text(ctx, 'Corners reward early braking — drift smoke shows the slide', VIEW_W / 2, 724, 14, DIM, 'center', 500);
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(8,11,17,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 220, VIEW_H / 2 - 110, 440, 220, 16);
  text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 50, 44, INK, 'center');
  text(ctx, 'ESC / P resume · R restart race', VIEW_W / 2, VIEW_H / 2 + 6, 17, DIM, 'center', 500);
}

function drawResults(ctx, game) {
  // Heavy dim over the whole scene plus a fully opaque panel, so cars and
  // track detail never bleed through the standings text.
  ctx.fillStyle = 'rgba(8,11,17,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const pw = 560;
  const ph = 460;
  const px = VIEW_W / 2 - pw / 2;
  const py = VIEW_H / 2 - ph / 2;
  panel(ctx, px, py, pw, ph, 16, '#141824');

  text(ctx, 'RACE COMPLETE', VIEW_W / 2, py + 44, 34, INK, 'center');
  const playerRes = game.results?.find((r) => r.isPlayer);
  if (playerRes) {
    const ord = ['1st', '2nd', '3rd', '4th', '5th'][playerRes.pos - 1] || `${playerRes.pos}th`;
    text(ctx, `YOU FINISHED ${ord}`, VIEW_W / 2, py + 78, 17, GOLD, 'center', 600);
  }

  // Standings table.
  const cols = [
    { label: 'POS', x: px + 30, w: 50 },
    { label: '', x: px + 60, w: 20 },
    { label: 'DRIVER', x: px + 92, w: 160 },
    { label: 'BEST LAP', x: px + 300, w: 90 },
    { label: 'TIME', x: px + 430, w: 100 },
  ];
  let y = py + 116;
  cols.forEach((c) => text(ctx, c.label, c.x, y, 12, DIM, 'left', 600));
  y += 26;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(px + 24, y - 8);
  ctx.lineTo(px + pw - 24, y - 8);
  ctx.stroke();

  for (const r of game.results || []) {
    y += 40;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(232,185,60,0.14)';
      ctx.fillRect(px + 14, y - 24, pw - 28, 34);
    }
    text(ctx, `${r.pos}`, px + 34, y, 20, r.isPlayer ? GOLD : INK, 'center');
    drawCarSprite(ctx, { colour: r.colour, accent: r.accent, silhouette: r.silhouette }, {
      x: cols[1].x + 8, y: y - 2, angle: -0.3, scale: 0.5, shadow: false,
    });
    text(ctx, r.name + (r.isPlayer ? ' (YOU)' : ''), px + 100, y, 17, r.isPlayer ? INK : DIM);
    text(ctx, formatTime(r.bestLap), px + 310, y, 15, DIM, 'right');
    text(ctx, r.finished ? formatTime(r.time) : 'DNF', px + pw - 40, y, 16, r.finished ? INK : '#ff8060', 'right');
  }

  text(ctx, 'R restart race · ENTER back to title', VIEW_W / 2, py + ph - 34, 15, DIM, 'center', 500);
}

// ---------------------------------------------------------------- entry

export function drawHud(ctx, game) {
  switch (game.screen) {
    case SCREEN_RACING:
    case SCREEN_COUNTDOWN:
      drawRaceHud(ctx, game);
      break;
    case SCREEN_PAUSED:
      drawRaceHud(ctx, game);
      drawPause(ctx);
      break;
    case SCREEN_FINISHED:
      drawResults(ctx, game);
      break;
    case SCREEN_SELECT:
    case SCREEN_TITLE:
      drawTitleSelect(ctx, game);
      break;
  }
}
