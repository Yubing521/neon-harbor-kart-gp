// Karts: the racer state factory plus all kart artwork, drawn in code
// on canvas — rear view, big rear tyres, spoiler, driver and helmet —
// and the item icons / floating item crates the HUD and road share.

import { RACERS, clamp, shade } from './config.js';

export function createKart(index, gridDist, gridOffset) {
  const def = RACERS[index];
  return {
    index, def, name: def.name, isPlayer: index === 0,
    dist: gridDist, offset: gridOffset, speed: 0,
    steerVis: 0, driftDir: 0, driftCharge: 0, drifting: false,
    boostTimer: 0, spinTimer: 0, glowTimer: 0, stallTimer: 0,
    item: null, itemCount: 0, roulette: 0, rouletteItem: null,
    lap: 1, lapStart: 0, lastLap: null, bestLap: null,
    finished: false, finishTime: null, position: index + 1,
    laneSeed: index * 1.7 + 0.6, itemCooldown: 3 + index,
    bumpCooldown: 0, offroad: false, wrongWay: false,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draw one kart from behind. (x, y) is the ground contact centre, w the
// kart width in pixels. opts: lean (-1..1), drift (-1/0/1), boosting,
// glowing, spin (radians of spin-out), time, nameTag (bool).
export function drawKartSprite(ctx, x, y, w, kart, opts = {}) {
  const def = kart.def;
  const h = w * 0.60;
  const lean = opts.lean || 0;
  const time = opts.time || 0;

  // Ground shadow.
  ctx.save();
  ctx.fillStyle = 'rgba(8,6,24,0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + w * 0.015, w * 0.52, w * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  if (opts.spin) ctx.scale(Math.max(0.18, Math.abs(Math.cos(opts.spin))), 1);
  ctx.rotate(lean * 0.055 + (opts.drift || 0) * 0.10);
  ctx.translate(lean * w * 0.02, 0);

  if (opts.glowing) {
    const pulse = 0.55 + 0.25 * Math.sin(time * 9);
    const grad = ctx.createRadialGradient(0, -h * 0.45, w * 0.1, 0, -h * 0.45, w * 0.85);
    grad.addColorStop(0, `rgba(255,214,10,${0.5 * pulse})`);
    grad.addColorStop(1, 'rgba(255,214,10,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -h * 0.45, w * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  // Boost flames from the twin exhausts.
  if (opts.boosting) {
    for (const sx of [-0.20, 0.20]) {
      const flick = 0.8 + 0.35 * Math.sin(time * 46 + sx * 20);
      const fl = w * 0.30 * flick;
      const grad = ctx.createLinearGradient(0, -h * 0.16, 0, -h * 0.16 + fl);
      grad.addColorStop(0, 'rgba(255,240,170,0.95)');
      grad.addColorStop(0.35, 'rgba(255,140,40,0.9)');
      grad.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx * w - w * 0.055, -h * 0.16);
      ctx.lineTo(sx * w + w * 0.055, -h * 0.16);
      ctx.lineTo(sx * w, -h * 0.16 + fl);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tyre = '#191922', tyreHi = '#2e2e3d';
  // Rear tyres — the biggest read at a distance.
  for (const sx of [-1, 1]) {
    const tw = w * 0.27, th = h * 0.58;
    const tx = sx * w * 0.40 - tw / 2, ty = -th;
    ctx.fillStyle = tyre;
    roundRect(ctx, tx, ty, tw, th, tw * 0.30); ctx.fill();
    ctx.fillStyle = tyreHi;
    roundRect(ctx, tx + tw * 0.14, ty + th * 0.08, tw * 0.34, th * 0.84, tw * 0.16); ctx.fill();
    // Hub + accent ring.
    ctx.fillStyle = def.accent;
    ctx.beginPath(); ctx.arc(sx * w * 0.40, -th * 0.5, tw * 0.30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22222e';
    ctx.beginPath(); ctx.arc(sx * w * 0.40, -th * 0.5, tw * 0.16, 0, Math.PI * 2); ctx.fill();
  }
  // Front tyres peeking out.
  for (const sx of [-1, 1]) {
    const tw = w * 0.15, th = h * 0.34;
    ctx.fillStyle = tyre;
    roundRect(ctx, sx * w * 0.335 - tw / 2, -th - h * 0.10, tw, th, tw * 0.3); ctx.fill();
  }

  // Chassis / rear bodywork.
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.72, 0, 0);
  bodyGrad.addColorStop(0, shade(def.body, 1.22));
  bodyGrad.addColorStop(0.55, def.body);
  bodyGrad.addColorStop(1, shade(def.body, 0.68));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.40, -h * 0.10);
  ctx.lineTo(-w * 0.36, -h * 0.52);
  ctx.quadraticCurveTo(-w * 0.34, -h * 0.68, -w * 0.18, -h * 0.70);
  ctx.lineTo(w * 0.18, -h * 0.70);
  ctx.quadraticCurveTo(w * 0.34, -h * 0.68, w * 0.36, -h * 0.52);
  ctx.lineTo(w * 0.40, -h * 0.10);
  ctx.quadraticCurveTo(0, h * 0.02, -w * 0.40, -h * 0.10);
  ctx.closePath();
  ctx.fill();
  // Accent stripe + number plate.
  ctx.fillStyle = def.accent;
  ctx.fillRect(-w * 0.36, -h * 0.30, w * 0.72, h * 0.075);
  ctx.fillStyle = '#f8f7ff';
  roundRect(ctx, -w * 0.115, -h * 0.60, w * 0.23, h * 0.24, w * 0.03); ctx.fill();
  ctx.fillStyle = '#1b1b2a';
  ctx.font = `900 ${Math.max(9, w * 0.16)}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.index + 1), 0, -h * 0.475);
  // Exhaust pipes.
  ctx.fillStyle = '#8d99ae';
  for (const sx of [-0.20, 0.20]) {
    ctx.beginPath(); ctx.arc(sx * w, -h * 0.155, w * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath(); ctx.arc(sx * w, -h * 0.155, w * 0.026, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8d99ae';
  }

  // Seat back and driver torso.
  ctx.fillStyle = shade(def.body, 0.55);
  roundRect(ctx, -w * 0.21, -h * 0.94, w * 0.42, h * 0.34, w * 0.07); ctx.fill();
  ctx.fillStyle = shade(def.accent, 0.88);
  roundRect(ctx, -w * 0.145, -h * 0.96, w * 0.29, h * 0.28, w * 0.08); ctx.fill();
  ctx.fillStyle = 'rgba(20,16,40,0.25)';
  roundRect(ctx, -w * 0.165, -h * 0.80, w * 0.33, h * 0.06, w * 0.03); ctx.fill();
  // Arms to the wheel.
  ctx.strokeStyle = shade(def.accent, 0.85);
  ctx.lineWidth = Math.max(2, w * 0.055);
  ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * w * 0.15, -h * 0.90);
    ctx.quadraticCurveTo(sx * w * 0.27, -h * 0.82, sx * w * 0.20, -h * 0.72);
    ctx.stroke();
  }

  // Helmet with visor stripe and shine.
  const hr = w * 0.148, hy = -h * 1.00;
  const helmGrad = ctx.createRadialGradient(-hr * 0.35, hy - hr * 0.4, hr * 0.2, 0, hy, hr * 1.25);
  helmGrad.addColorStop(0, shade(def.helmet, 1.35));
  helmGrad.addColorStop(1, shade(def.helmet, 0.72));
  ctx.fillStyle = helmGrad;
  ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = def.body;
  ctx.beginPath();
  ctx.arc(0, hy, hr, Math.PI * 1.12, Math.PI * 1.88);
  ctx.lineTo(0, hy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-hr * 0.38, hy - hr * 0.42, hr * 0.30, hr * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fill();

  // Rear spoiler on struts, above everything.
  ctx.fillStyle = '#23233a';
  for (const sx of [-0.22, 0.22]) ctx.fillRect(sx * w - w * 0.018, -h * 1.30, w * 0.036, h * 0.34);
  const spGrad = ctx.createLinearGradient(0, -h * 1.42, 0, -h * 1.28);
  spGrad.addColorStop(0, shade(def.body, 1.3));
  spGrad.addColorStop(1, shade(def.body, 0.8));
  ctx.fillStyle = spGrad;
  roundRect(ctx, -w * 0.36, -h * 1.40, w * 0.72, h * 0.125, w * 0.035); ctx.fill();
  ctx.fillStyle = def.accent;
  ctx.fillRect(-w * 0.36, -h * 1.30, w * 0.72, h * 0.030);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = shade(def.body, 0.75);
    roundRect(ctx, sx * w * 0.36 - w * 0.018, -h * 1.45, w * 0.036, h * 0.21, w * 0.015); ctx.fill();
  }

  ctx.restore();

  if (opts.nameTag && w > 46) {
    ctx.save();
    ctx.font = `700 ${clamp(w * 0.13, 10, 17)}px "Trebuchet MS", Verdana, sans-serif`;
    const tw = ctx.measureText(kart.name).width + 14;
    const ty = y - h * 1.62;
    ctx.fillStyle = 'rgba(12,10,34,0.62)';
    roundRect(ctx, x - tw / 2, ty - 11, tw, 21, 10); ctx.fill();
    ctx.fillStyle = def.body;
    ctx.beginPath(); ctx.arc(x - tw / 2 + 10, ty, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(kart.name, x + 5, ty + 0.5);
    ctx.restore();
  }
}

// Item icons, drawn centred at (x, y) inside a `size` box.
export function drawItemIcon(ctx, type, x, y, size, time = 0) {
  ctx.save();
  ctx.translate(x, y);
  const s = size;
  if (type === 'pepper' || type === 'triple') {
    const peppers = type === 'triple' ? [-0.26, 0, 0.26] : [0];
    for (const px of peppers) {
      ctx.save();
      ctx.translate(px * s, (px === 0 ? -0.04 : 0.08) * s);
      ctx.rotate(0.5 + px);
      const grad = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.45);
      grad.addColorStop(0, '#ff6b5e'); grad.addColorStop(1, '#c1121f');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.34);
      ctx.quadraticCurveTo(s * 0.30, -s * 0.10, s * 0.10, s * 0.28);
      ctx.quadraticCurveTo(s * 0.02, s * 0.46, -s * 0.10, s * 0.44);
      ctx.quadraticCurveTo(-s * 0.02, s * 0.10, -s * 0.16, -s * 0.16);
      ctx.quadraticCurveTo(-s * 0.18, -s * 0.32, 0, -s * 0.34);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2a9d4f';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.36, s * 0.15, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e7a3c'; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.40);
      ctx.quadraticCurveTo(s * 0.10, -s * 0.52, s * 0.20, -s * 0.50); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.06, -s * 0.05, s * 0.045, s * 0.16, 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else if (type === 'oil') {
    ctx.fillStyle = '#23233a';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.16, s * 0.42, s * 0.20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d405b';
    ctx.beginPath();
    ctx.ellipse(-s * 0.10, s * 0.10, s * 0.26, s * 0.12, -0.2, 0, Math.PI * 2); ctx.fill();
    const sheen = ['#00c2d1', '#f15bb5', '#ffd60a'];
    sheen.forEach((c, i) => {
      ctx.strokeStyle = c; ctx.lineWidth = s * 0.045; ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.16, s * (0.30 - i * 0.08), s * (0.13 - i * 0.035), 0, Math.PI * 1.05, Math.PI * 1.75);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#23233a';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.44);
    ctx.quadraticCurveTo(s * 0.20, -s * 0.08, s * 0.13, s * 0.02);
    ctx.quadraticCurveTo(0, s * 0.10, -s * 0.13, s * 0.02);
    ctx.quadraticCurveTo(-s * 0.20, -s * 0.08, 0, -s * 0.44);
    ctx.fill();
  } else if (type === 'gull') {
    const flap = Math.sin(time * 10) * 0.25;
    ctx.fillStyle = '#f4f1de';
    for (const sx of [-1, 1]) {
      ctx.save(); ctx.scale(sx, 1); ctx.rotate(-flap);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 0.34, -s * 0.34, s * 0.52, -s * 0.30);
      ctx.quadraticCurveTo(s * 0.34, -s * 0.02, s * 0.10, s * 0.10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9c5b4';
      ctx.beginPath();
      ctx.moveTo(s * 0.36, -s * 0.20);
      ctx.quadraticCurveTo(s * 0.48, -s * 0.30, s * 0.52, -s * 0.30);
      ctx.quadraticCurveTo(s * 0.44, -s * 0.12, s * 0.34, -s * 0.06);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 0.20, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -s * 0.26, s * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8c42';
    ctx.beginPath();
    ctx.moveTo(-s * 0.05, -s * 0.24); ctx.lineTo(s * 0.05, -s * 0.24); ctx.lineTo(0, -s * 0.06);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b1b2a';
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.arc(sx * s * 0.07, -s * 0.30, s * 0.028, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#e07a5f'; ctx.lineWidth = s * 0.04; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.12, -s * 0.42); ctx.lineTo(-s * 0.20, -s * 0.52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 0.12, -s * 0.42); ctx.lineTo(s * 0.20, -s * 0.52); ctx.stroke();
  } else if (type === 'glow') {
    const grad = ctx.createRadialGradient(0, 0, s * 0.05, 0, 0, s * 0.55);
    grad.addColorStop(0, 'rgba(255,240,170,0.95)');
    grad.addColorStop(0.5, 'rgba(255,214,10,0.45)');
    grad.addColorStop(1, 'rgba(255,214,10,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.fill();
    // Mini lighthouse.
    ctx.fillStyle = '#f4f1de';
    ctx.beginPath();
    ctx.moveTo(-s * 0.13, s * 0.42); ctx.lineTo(-s * 0.09, -s * 0.18);
    ctx.lineTo(s * 0.09, -s * 0.18); ctx.lineTo(s * 0.13, s * 0.42);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.fillRect(-s * 0.115, s * 0.08, s * 0.23, s * 0.13);
    ctx.fillRect(-s * 0.10, -s * 0.14, s * 0.20, s * 0.11);
    ctx.fillStyle = '#ffd60a';
    ctx.beginPath(); ctx.arc(0, -s * 0.28, s * 0.10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#23233a';
    ctx.beginPath();
    ctx.moveTo(-s * 0.14, -s * 0.34); ctx.lineTo(0, -s * 0.50); ctx.lineTo(s * 0.14, -s * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,10,0.85)'; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round';
    for (const a of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(Math.sin(a) * s * 0.18, -s * 0.28 - Math.cos(a) * s * 0.02);
      ctx.lineTo(Math.sin(a) * s * 0.42, -s * 0.28 - Math.cos(a) * s * 0.10 + Math.abs(a) * s * 0.12);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// A floating item crate on the road: glowing glass cube, bobbing and
// turning, with a question mark so it reads before you reach it.
export function drawItemBox(ctx, x, y, size, time, seed = 0) {
  const bob = Math.sin(time * 3.2 + seed * 6) * size * 0.10;
  const squash = 0.82 + 0.18 * Math.abs(Math.cos(time * 2.4 + seed * 4));
  ctx.save();
  ctx.translate(x, y + bob);
  const glow = ctx.createRadialGradient(0, 0, size * 0.1, 0, 0, size * 1.15);
  glow.addColorStop(0, 'rgba(0,245,212,0.5)');
  glow.addColorStop(1, 'rgba(0,245,212,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2); ctx.fill();

  ctx.scale(squash, 1);
  const s = size / 2;
  const grad = ctx.createLinearGradient(-s, -s, s, s);
  grad.addColorStop(0, 'rgba(140,255,240,0.92)');
  grad.addColorStop(0.5, 'rgba(0,194,209,0.88)');
  grad.addColorStop(1, 'rgba(58,134,255,0.92)');
  ctx.fillStyle = grad;
  roundRect(ctx, -s, -s, size, size, size * 0.16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  roundRect(ctx, -s, -s, size, size, size * 0.16); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(-s, -s * 0.4); ctx.lineTo(-s * 0.2, -s); ctx.lineTo(s * 0.5, -s); ctx.lineTo(-s * 0.3, -s * 0.4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${size * 0.72}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,60,80,0.6)'; ctx.shadowBlur = size * 0.08;
  ctx.fillText('?', 0, size * 0.04);
  ctx.restore();
}
