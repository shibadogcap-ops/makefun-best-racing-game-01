// Top-down car sprites shared by the world renderer and the menu cards.
// A car is drawn nose-first along +x in its local frame; callers translate
// and rotate. Three silhouettes (coupe / streamline / buggy) keep the player
// picks and the four rivals visually distinct at a glance.

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

// Draw one car. def: {colour, accent, silhouette}. opts: {x, y, angle,
// scale, shadow (bool), alpha}. All sizes are world units (~46 long).
export function drawCarSprite(ctx, def, opts = {}) {
  const { x = 0, y = 0, angle = 0, scale = 1, shadow = true, alpha = 1 } = opts;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;

  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(2, 5, 25, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const body = def.colour;
  const accent = def.accent;
  const glass = '#1d2531';
  const tyre = '#14151a';

  // Wheels first so the body overlaps their tops.
  ctx.fillStyle = tyre;
  const wheel = (wx, wy) => {
    ctx.fillRect(wx - 6, wy - 3.4, 12, 6.8);
  };
  wheel(15, -14.5);
  wheel(15, 14.5);
  wheel(-15, -14.5);
  wheel(-15, 14.5);

  const sil = def.silhouette || 'coupe';
  ctx.fillStyle = body;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.2;

  if (sil === 'streamline') {
    rr(ctx, -27, -9.5, 54, 19, 9.5);
    ctx.fill();
    ctx.stroke();
    // canopy
    ctx.fillStyle = glass;
    rr(ctx, -7, -6.5, 15, 13, 6);
    ctx.fill();
    // accent spine
    ctx.fillStyle = accent;
    rr(ctx, -20, -2.2, 34, 4.4, 2);
    ctx.fill();
    // headlight bar
    ctx.fillStyle = 'rgba(255,244,190,0.9)';
    ctx.fillRect(24, -5, 3, 10);
  } else if (sil === 'buggy') {
    rr(ctx, -21, -13.5, 42, 27, 5);
    ctx.fill();
    ctx.stroke();
    // roll cage / cockpit
    ctx.fillStyle = glass;
    rr(ctx, -9, -7.5, 15, 15, 4);
    ctx.fill();
    // rear wing
    ctx.fillStyle = accent;
    ctx.fillRect(-27, -16, 4, 32);
    ctx.fillRect(-24, -16, 2, 32);
    // accent side pods
    ctx.fillStyle = accent;
    ctx.fillRect(-14, -13.5, 20, 3);
    ctx.fillRect(-14, 10.5, 20, 3);
    // headlights
    ctx.fillStyle = 'rgba(255,244,190,0.9)';
    ctx.fillRect(19, -11, 3, 5);
    ctx.fillRect(19, 6, 3, 5);
  } else {
    // coupe (default)
    rr(ctx, -24, -11.5, 48, 23, 6);
    ctx.fill();
    ctx.stroke();
    // cabin
    ctx.fillStyle = glass;
    rr(ctx, -7, -8, 16, 16, 4);
    ctx.fill();
    // accent racing stripe
    ctx.fillStyle = accent;
    ctx.fillRect(-20, -2.4, 30, 4.8);
    // rear wing
    ctx.fillStyle = accent;
    ctx.fillRect(-26, -13, 3, 26);
    ctx.fillRect(-26, 10, 3, 26);
    // headlights
    ctx.fillStyle = 'rgba(255,244,190,0.9)';
    ctx.fillRect(21, -9, 3, 5);
    ctx.fillRect(21, 4, 3, 5);
  }

  ctx.restore();
}
