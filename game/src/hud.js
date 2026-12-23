// HUD and screens: race instruments (position, lap, timer, item slot,
// speedometer, minimap, drift charge), the title/track-select menu,
// help and pause overlays, countdown lights and the results / cup
// podium. Button layouts live here so main.js hit-tests exactly what
// is drawn.

import {
  STAGE_W, STAGE_H, TOTAL_LAPS, MAX_SPEED, ITEM_DEFS, CUP_POINTS,
  clamp, lerp, formatTime, ordinal, shade,
} from './config.js';
import { TRACKS } from './tracks.js';
import { drawItemIcon, drawKartSprite } from './karts.js';
import { speedToKmh } from './road.js';

const FONT = '"Trebuchet MS", Verdana, sans-serif';

function panel(ctx, x, y, w, h, r = 18, fill = 'rgba(14,10,40,0.78)') {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color = '#ffffff', align = 'center', weight = 900) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(8,4,28,0.75)';
  ctx.shadowBlur = size * 0.14;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function drawButton(ctx, btn, hovered, primary = false) {
  ctx.save();
  const grad = ctx.createLinearGradient(0, btn.y, 0, btn.y + btn.h);
  if (primary) {
    grad.addColorStop(0, hovered ? '#ff8296' : '#ff5d73');
    grad.addColorStop(1, hovered ? '#e63950' : '#c9184a');
  } else {
    grad.addColorStop(0, hovered ? 'rgba(70,58,140,0.95)' : 'rgba(38,30,84,0.92)');
    grad.addColorStop(1, hovered ? 'rgba(48,38,110,0.95)' : 'rgba(24,18,60,0.92)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 14); ctx.fill();
  ctx.strokeStyle = hovered ? '#ffe45e' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = hovered ? 3 : 1.5;
  ctx.stroke();
  text(ctx, btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1, btn.fontSize || 24, '#ffffff');
  ctx.restore();
}

// --- Button layouts (shared by drawing and hit-testing) ---

export function titleButtons(state) {
  const buttons = [];
  TRACKS.forEach((track, i) => {
    buttons.push({
      id: `track${i}`, label: track.name,
      x: 96 + i * 376, y: 318, w: 344, h: 168, trackIndex: i,
    });
  });
  buttons.push({ id: 'mode', label: state.mode === 'cup' ? 'MODE: HARBOR CUP (3 RACES)' : 'MODE: SINGLE RACE', x: 296, y: 512, w: 330, h: 52, fontSize: 19 });
  buttons.push({ id: 'difficulty', label: `RIVALS: ${state.difficulty.name.toUpperCase()}`, x: 654, y: 512, w: 330, h: 52, fontSize: 19 });
  buttons.push({ id: 'start', label: state.mode === 'cup' ? 'START THE CUP ▶' : 'START RACE ▶', x: 470, y: 582, w: 340, h: 64, fontSize: 28, primary: true });
  buttons.push({ id: 'help', label: 'HOW TO PLAY', x: 1064, y: 24, w: 188, h: 46, fontSize: 18 });
  return buttons;
}

export function pauseButtons() {
  return [
    { id: 'resume', label: 'RESUME', x: 490, y: 300, w: 300, h: 58, primary: true },
    { id: 'restart', label: 'RESTART RACE', x: 490, y: 374, w: 300, h: 58 },
    { id: 'menu', label: 'QUIT TO MENU', x: 490, y: 448, w: 300, h: 58 },
  ];
}

export function resultsButtons(state) {
  const buttons = [];
  if (state.mode === 'cup' && state.cupIndex < TRACKS.length - 1) {
    buttons.push({ id: 'next', label: `NEXT: ${TRACKS[state.cupIndex + 1].name.toUpperCase()} ▶`, x: 760, y: 596, w: 400, h: 60, fontSize: 23, primary: true });
  } else if (state.mode === 'cup') {
    buttons.push({ id: 'again', label: 'RACE THE CUP AGAIN ▶', x: 760, y: 596, w: 400, h: 60, fontSize: 23, primary: true });
  } else {
    buttons.push({ id: 'again', label: 'RACE AGAIN ▶', x: 760, y: 596, w: 400, h: 60, fontSize: 23, primary: true });
  }
  buttons.push({ id: 'menu', label: 'MENU', x: 560, y: 596, w: 176, h: 60, fontSize: 22 });
  return buttons;
}

// --- Title / track select ---

export function drawTitle(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
  grad.addColorStop(0, 'rgba(16,8,44,0.42)');
  grad.addColorStop(0.45, 'rgba(16,8,44,0.10)');
  grad.addColorStop(1, 'rgba(10,6,32,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  panel(ctx, 252, 26, 776, 222, 24, 'rgba(14,9,44,0.62)');
  text(ctx, 'NEON HARBOR', STAGE_W / 2, 92, 86, '#ffe45e');
  text(ctx, 'K A R T   G P', STAGE_W / 2, 168, 64, '#ffffff');
  text(ctx, 'Eight karts. Three harbour circuits. One very determined seagull.',
    STAGE_W / 2, 222, 23, '#cfe8ff', 'center', 700);
  text(ctx, 'Pick your circuit', STAGE_W / 2, 282, 25, '#ffffff', 'center', 800);

  for (const btn of titleButtons(state)) {
    if (btn.id.startsWith('track')) {
      const track = TRACKS[btn.trackIndex];
      const selected = state.selectedTrack === btn.trackIndex;
      const hovered = state.hoverId === btn.id;
      panel(ctx, btn.x, btn.y, btn.w, btn.h, 18,
        selected ? 'rgba(46,26,96,0.96)' : 'rgba(14,10,40,0.92)');
      if (selected || hovered) {
        ctx.save();
        ctx.strokeStyle = selected ? '#ffe45e' : 'rgba(255,255,255,0.6)';
        ctx.lineWidth = selected ? 4 : 2;
        ctx.beginPath(); ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 18); ctx.stroke();
        ctx.restore();
      }
      // Palette strip + mini outline.
      const pal = track.palette;
      const strip = ctx.createLinearGradient(btn.x, 0, btn.x + btn.w, 0);
      strip.addColorStop(0, pal.skyTop); strip.addColorStop(0.5, pal.skyMid); strip.addColorStop(1, pal.skyBot);
      ctx.fillStyle = strip;
      ctx.beginPath(); ctx.roundRect(btn.x + 14, btn.y + 14, btn.w - 28, 34, 10); ctx.fill();
      text(ctx, track.name, btn.x + btn.w / 2, btn.y + 72, 29, selected ? '#ffe45e' : '#ffffff');
      text(ctx, track.sub, btn.x + btn.w / 2, btn.y + 102, 16, '#a8dadc', 'center', 700);
      // Wrapped description, two lines max.
      ctx.save();
      ctx.font = `600 15.5px ${FONT}`;
      ctx.fillStyle = '#e6e2ff';
      ctx.textAlign = 'center';
      const words = track.desc.split(' ');
      const lines = [''];
      for (const word of words) {
        const trial = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
        if (ctx.measureText(trial).width > btn.w - 36 && lines.length < 3) lines.push(word);
        else lines[lines.length - 1] = trial;
      }
      lines.slice(0, 2).forEach((line, i) => ctx.fillText(line, btn.x + btn.w / 2, btn.y + 130 + i * 20));
      ctx.restore();
    } else {
      drawButton(ctx, btn, state.hoverId === btn.id, btn.primary);
    }
  }

  text(ctx, '↑/W accelerate · ←→/AD steer · SHIFT drift (release = mini-turbo) · SPACE use item · P pause · M mute',
    STAGE_W / 2, 688, 19, '#ffffff', 'center', 700);
  if (state.muted) text(ctx, 'SOUND OFF (M)', 86, 46, 18, '#ffd166', 'left', 800);
}

// --- Help overlay ---

export function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(8,5,28,0.72)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  panel(ctx, 240, 66, 800, 588, 22, 'rgba(18,12,52,0.96)');
  text(ctx, 'HOW TO PLAY', STAGE_W / 2, 116, 42, '#ffe45e');
  const rows = [
    ['Accelerate / brake', '↑ ↓  or  W S'],
    ['Steer', '← →  or  A D   (or hold mouse left / right)'],
    ['Drift', 'Hold SHIFT while steering — sparks turn blue, orange, violet'],
    ['Mini-turbo', 'Release SHIFT after a charged drift for a boost'],
    ['Use item', 'SPACE or E  (click the item slot works too)'],
    ['Pause / restart / mute', 'P or ESC  ·  R  ·  M'],
    ['Rocket start', 'Floor it just as the lights go green — too early and you stall!'],
  ];
  rows.forEach(([label, value], i) => {
    const y = 168 + i * 40;
    text(ctx, label, 300, y, 21, '#a8dadc', 'left', 800);
    text(ctx, value, 980, y, 19, '#ffffff', 'right', 600);
  });
  text(ctx, 'ITEMS FROM THE FLOATING CRATES', STAGE_W / 2, 466, 22, '#ffe45e', 'center', 800);
  const items = ['pepper', 'oil', 'gull', 'glow'];
  items.forEach((type, i) => {
    const x = 360 + i * 188;
    drawItemIcon(ctx, type, x, 522, 62, state.time);
    text(ctx, ITEM_DEFS[type].name, x, 572, 17, '#ffffff', 'center', 800);
  });
  text(ctx, 'Finish 3 laps. Every circuit hides a shortcut — look for the teal sign. Press H or click to close.',
    STAGE_W / 2, 622, 18, '#cfe8ff', 'center', 600);
}

// --- Race HUD ---

function drawMinimap(ctx, state) {
  const x = 26, y = STAGE_H - 196, w = 196, h = 170;
  panel(ctx, x, y, w, h, 16, 'rgba(12,9,38,0.66)');
  const outline = state.track.outline;
  const px = (p) => x + 16 + p.nx * (w - 32);
  const py = (p) => y + 14 + p.ny * (h - 40);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  outline.forEach((p, i) => { if (i === 0) ctx.moveTo(px(p), py(p)); else ctx.lineTo(px(p), py(p)); });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,245,212,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Start tick.
  const start = outline[0];
  ctx.fillStyle = '#ffe45e';
  ctx.fillRect(px(start) - 5, py(start) - 2, 10, 4);
  const totalSegs = state.track.segments.length;
  for (const kart of state.karts) {
    const segIdx = Math.floor(((kart.dist % state.track.length) + state.track.length) % state.track.length / 200);
    const p = outline[Math.min(outline.length - 1, Math.floor(segIdx / 4))];
    void totalSegs;
    ctx.fillStyle = kart.def.body;
    ctx.beginPath(); ctx.arc(px(p), py(p), kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
    if (kart.isPlayer) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px(p), py(p), 8.5, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
  text(ctx, state.track.def.name.toUpperCase(), x + w / 2, y + h - 13, 14, '#a8dadc', 'center', 800);
}

function drawSpeedometer(ctx, state) {
  const cx = STAGE_W - 118, cy = STAGE_H - 112, r = 82;
  panel(ctx, cx - r - 14, cy - r - 8, (r + 14) * 2, r + 84, 20, 'rgba(12,9,38,0.66)');
  const kmh = speedToKmh(state.player.speed, MAX_SPEED);
  const frac = clamp(kmh / 220, 0, 1);
  const a0 = Math.PI * 0.82, a1 = Math.PI * 2.18;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, a0, a1); ctx.stroke();
  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, '#00c2d1'); grad.addColorStop(0.6, '#ffd60a'); grad.addColorStop(1, '#ff5d73');
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, a0, a0 + (a1 - a0) * frac); ctx.stroke();
  const needle = a0 + (a1 - a0) * frac;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * (r - 26), cy + Math.sin(needle) * (r - 26));
  ctx.stroke();
  ctx.fillStyle = '#ffe45e';
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  text(ctx, String(kmh), cx, cy + 30, 40, '#ffffff');
  text(ctx, 'km/h', cx, cy + 56, 16, '#a8dadc', 'center', 700);
}

function drawItemSlot(ctx, state) {
  const x = STAGE_W - 150, y = 24, size = 112;
  panel(ctx, x, y, size, size + 34, 18, 'rgba(12,9,38,0.72)');
  const player = state.player;
  if (player.roulette > 0) {
    const cycle = ['pepper', 'oil', 'gull', 'glow', 'triple'];
    const shown = cycle[Math.floor(state.time * 11) % cycle.length];
    drawItemIcon(ctx, shown, x + size / 2, y + size / 2, 76, state.time);
    text(ctx, '···', x + size / 2, y + size + 16, 20, '#a8dadc');
  } else if (player.item) {
    const def = ITEM_DEFS[player.item];
    const pulse = 1 + Math.sin(state.time * 5) * 0.04;
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-(x + size / 2), -(y + size / 2));
    drawItemIcon(ctx, player.item, x + size / 2, y + size / 2, 80, state.time);
    ctx.restore();
    text(ctx, player.item === 'triple' ? `PEPPER ×${player.itemCount}` : def.short,
      x + size / 2, y + size + 16, 19, '#ffe45e', 'center', 900);
    text(ctx, 'SPACE', x + size / 2, y + 15, 14, '#a8dadc', 'center', 800);
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    ctx.beginPath(); ctx.roundRect(x + 18, y + 18, size - 36, size - 36, 14); ctx.stroke();
    ctx.restore();
    text(ctx, '?', x + size / 2, y + size / 2, 44, 'rgba(255,255,255,0.45)');
    text(ctx, 'NO ITEM', x + size / 2, y + size + 16, 16, '#8d99ae', 'center', 800);
  }
  state.itemSlotRect = { x, y, w: size, h: size + 34 };
}

export function drawHud(ctx, state) {
  const player = state.player;
  // Position + lap, top left.
  panel(ctx, 24, 22, 252, 118, 18, 'rgba(12,9,38,0.70)');
  text(ctx, ordinal(player.position), 92, 66, 62, player.position === 1 ? '#ffe45e' : '#ffffff');
  text(ctx, `/ ${state.karts.length}`, 168, 78, 30, '#a8dadc', 'left', 800);
  text(ctx, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 150, 118, 27, '#ffffff', 'center', 900);
  if (player.lap === TOTAL_LAPS && !player.finished) {
    text(ctx, 'FINAL LAP!', 150, 158, 20, '#ff5d73', 'center', 900);
  }

  // Race clock, top centre.
  panel(ctx, STAGE_W / 2 - 150, 22, 300, 76, 18, 'rgba(12,9,38,0.66)');
  text(ctx, formatTime(state.raceTime), STAGE_W / 2, 50, 38, '#ffffff');
  const best = player.bestLap ? `BEST LAP ${formatTime(player.bestLap)}` : 'BEST LAP --:--.-';
  text(ctx, best, STAGE_W / 2, 82, 17, '#a8dadc', 'center', 700);

  drawItemSlot(ctx, state);
  drawMinimap(ctx, state);
  drawSpeedometer(ctx, state);

  // Drift charge meter along the bottom edge, clear of the kart.
  if (player.drifting || player.driftCharge > 0.05) {
    const charge = clamp(player.driftCharge / 1.9, 0, 1);
    const color = charge < 0.38 ? '#3a86ff' : charge < 0.72 ? '#ff8c42' : '#c77dff';
    panel(ctx, STAGE_W / 2 - 272, STAGE_H - 42, 544, 36, 12, 'rgba(12,9,38,0.72)');
    text(ctx, charge >= 0.38 ? 'RELEASE SHIFT!' : 'DRIFTING…',
      STAGE_W / 2 - 168, STAGE_H - 23, 19, color === '#3a86ff' ? '#a8dadc' : color, 'center', 900);
    const bx = STAGE_W / 2 - 62, bw = 318, by = STAGE_H - 32;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.roundRect(bx, by, bw, 17, 8); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(bx, by, Math.max(14, bw * charge), 17, 8); ctx.fill();
    ctx.restore();
  }

  if (player.boostTimer > 0) {
    text(ctx, 'BOOST!', STAGE_W / 2, 322, 30, '#ffd60a', 'center', 900);
  }
  if (player.glowTimer > 0) {
    text(ctx, `LIGHTHOUSE GLOW ${player.glowTimer.toFixed(0)}s`, STAGE_W / 2, 126, 21, '#ffd60a', 'center', 900);
  }
  if (player.wrongWay) {
    const blink = Math.sin(state.time * 8) > -0.2;
    if (blink) text(ctx, '⚠ WRONG WAY!', STAGE_W / 2, 196, 40, '#ff5d73');
  }
  if (player.offroad && player.speed > MAX_SPEED * 0.2) {
    text(ctx, 'OFF ROAD!', STAGE_W / 2, 292, 22, '#ffb703', 'center', 900);
  }

  // Opening control hints.
  if (state.hintT > 0 && state.phase === 'race') {
    const alpha = clamp(state.hintT / 1.2, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, STAGE_W / 2 - 430, STAGE_H - 96, 860, 44, 14, 'rgba(12,9,38,0.72)');
    text(ctx, '↑ accelerate · ←→ steer · SHIFT drift · SPACE item · grab a glowing crate!',
      STAGE_W / 2, STAGE_H - 73, 21, '#ffffff', 'center', 800);
    ctx.restore();
  }

  // Centre banner messages (lap calls, item hits, position changes).
  if (state.message && state.time < state.message.until) {
    const remain = state.message.until - state.time;
    const alpha = clamp(Math.min(remain / 0.4, (state.message.until - state.message.since) / 0.25), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    text(ctx, state.message.text, STAGE_W / 2, 218, 46, state.message.color || '#ffe45e');
    if (state.message.sub) text(ctx, state.message.sub, STAGE_W / 2, 262, 23, '#ffffff', 'center', 700);
    ctx.restore();
  }
  if (state.muted) text(ctx, 'SOUND OFF (M)', STAGE_W - 86, 178, 16, '#ffd166', 'center', 800);
}

// Countdown: three red lights, then green + GO. Rev hint included.
export function drawCountdown(ctx, state) {
  const t = state.countdownT; // counts down from 3.6
  panel(ctx, STAGE_W / 2 - 190, 120, 380, 128, 22, 'rgba(12,9,38,0.80)');
  const lit = t > 2.6 ? 1 : t > 1.6 ? 2 : 3;
  for (let i = 0; i < 3; i++) {
    const x = STAGE_W / 2 + (i - 1) * 92;
    const on = i < lit;
    ctx.save();
    if (on) {
      const glow = ctx.createRadialGradient(x, 168, 4, x, 168, 52);
      glow.addColorStop(0, 'rgba(255,70,80,0.85)');
      glow.addColorStop(1, 'rgba(255,70,80,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, 168, 52, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = on ? '#ff4650' : '#3a3a52';
    ctx.beginPath(); ctx.arc(x, 168, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(x - 9, 158, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const label = t > 2.6 ? 'READY…' : t > 1.6 ? 'SET…' : 'WAIT FOR GREEN…';
  text(ctx, label, STAGE_W / 2, 222, 26, '#ffffff', 'center', 900);
  text(ctx, 'Floor it on green for a rocket start — too early stalls the engine!',
    STAGE_W / 2, 282, 20, '#ffe45e', 'center', 700);
}

export function drawGoFlash(ctx, state) {
  const t = state.goFlashT;
  if (t <= 0) return;
  const scale = 1 + (1 - clamp(t / 0.9, 0, 1)) * 0.35;
  ctx.save();
  ctx.translate(STAGE_W / 2, 210);
  ctx.scale(scale, scale);
  ctx.globalAlpha = clamp(t / 0.45, 0, 1);
  text(ctx, 'GO!', 0, 0, 120, '#2ee66b');
  ctx.restore();
}

// --- Pause ---

export function drawPause(ctx, state) {
  ctx.fillStyle = 'rgba(8,5,28,0.62)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  panel(ctx, 420, 190, 440, 360, 24, 'rgba(18,12,52,0.96)');
  text(ctx, 'PAUSED', STAGE_W / 2, 252, 52, '#ffe45e');
  for (const btn of pauseButtons()) drawButton(ctx, btn, state.hoverId === btn.id, btn.primary);
  text(ctx, 'P / ESC resume · R restart · M mute', STAGE_W / 2, 524, 18, '#a8dadc', 'center', 700);
}

// --- Results / cup podium ---

function drawTrophy(ctx, x, y, size, time) {
  const bob = Math.sin(time * 2.2) * 5;
  ctx.save();
  ctx.translate(x, y + bob);
  const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, size * 1.25);
  glow.addColorStop(0, 'rgba(255,214,10,0.55)');
  glow.addColorStop(1, 'rgba(255,214,10,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, size * 1.25, 0, Math.PI * 2); ctx.fill();
  const gold = ctx.createLinearGradient(-size * 0.4, -size * 0.6, size * 0.4, size * 0.5);
  gold.addColorStop(0, '#ffe97a'); gold.addColorStop(0.5, '#ffd60a'); gold.addColorStop(1, '#e09f00');
  ctx.fillStyle = gold;
  // Cup bowl.
  ctx.beginPath();
  ctx.moveTo(-size * 0.42, -size * 0.58);
  ctx.lineTo(size * 0.42, -size * 0.58);
  ctx.quadraticCurveTo(size * 0.40, size * 0.08, 0, size * 0.14);
  ctx.quadraticCurveTo(-size * 0.40, size * 0.08, -size * 0.42, -size * 0.58);
  ctx.closePath(); ctx.fill();
  // Handles.
  ctx.strokeStyle = '#e09f00';
  ctx.lineWidth = size * 0.09;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * size * 0.50, -size * 0.34, size * 0.20, side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      side < 0 ? Math.PI * 1.5 : Math.PI * 0.5, side > 0);
    ctx.stroke();
  }
  // Stem + base.
  ctx.fillStyle = gold;
  ctx.fillRect(-size * 0.09, size * 0.14, size * 0.18, size * 0.26);
  ctx.beginPath();
  ctx.roundRect(-size * 0.30, size * 0.40, size * 0.60, size * 0.14, size * 0.04);
  ctx.fill();
  // Star + shine.
  ctx.fillStyle = '#fff3b0';
  ctx.save();
  ctx.translate(0, -size * 0.26);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? size * 0.09 : size * 0.20;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-size * 0.22, -size * 0.34, size * 0.09, size * 0.20, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(8,5,28,0.55)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  const results = state.results;
  const playerRow = results.find((r) => r.kart.isPlayer);
  const cupFinal = state.mode === 'cup' && state.cupIndex === TRACKS.length - 1;
  const champion = cupFinal && state.cupStandings[0].kart.isPlayer;

  // Left: verdict + trophy / kart.
  panel(ctx, 56, 64, 440, 592, 24, 'rgba(18,12,52,0.94)');
  const headline = champion ? 'CUP CHAMPION!' : playerRow.place === 1 ? 'YOU WIN!' :
    playerRow.place <= 3 ? 'PODIUM FINISH!' : `${ordinal(playerRow.place)} PLACE`;
  text(ctx, headline, 276, 122, 46, playerRow.place === 1 || champion ? '#ffe45e' : '#ffffff');
  text(ctx, `${state.track.def.name} · ${state.mode === 'cup' ? `Cup race ${state.cupIndex + 1} of 3` : 'Single race'}`,
    276, 162, 20, '#a8dadc', 'center', 700);
  if (playerRow.place <= 3 || champion) drawTrophy(ctx, 276, 292, 118, state.time);
  else drawKartSprite(ctx, 276, 392, 230, state.player, { time: state.time, lean: 0.3 });
  text(ctx, `Your time  ${formatTime(playerRow.time)}`, 276, 452, 26, '#ffffff', 'center', 800);
  text(ctx, `Best lap  ${formatTime(state.player.bestLap)}`, 276, 490, 22, '#a8dadc', 'center', 700);
  if (state.mode === 'cup') {
    const pts = CUP_POINTS[playerRow.place - 1];
    text(ctx, `+${pts} cup points`, 276, 534, 26, '#2ee66b', 'center', 900);
  }
  const quip = playerRow.place === 1 ? 'The harbour bell rings for you tonight.' :
    playerRow.place <= 3 ? 'So close — the gulls salute you.' :
    'The tide turns. Drift more, brake less.';
  text(ctx, quip, 276, 586, 19, '#e6e2ff', 'center', 600);

  // Right: standings table (race result, plus cup totals in cup mode).
  panel(ctx, 532, 64, 692, 512, 24, 'rgba(14,10,44,0.94)');
  text(ctx, cupFinal ? 'FINAL CUP STANDINGS' : 'RACE RESULT', 878, 108, 32, '#ffe45e');
  const rows = cupFinal
    ? state.cupStandings.map((s, i) => ({ kart: s.kart, place: i + 1, time: null, points: s.points }))
    : results.map((r) => ({ kart: r.kart, place: r.place, time: r.time, points: CUP_POINTS[r.place - 1] }));
  rows.forEach((row, i) => {
    const y = 152 + i * 52;
    const isPlayer = row.kart.isPlayer;
    if (isPlayer) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,228,94,0.16)';
      ctx.beginPath(); ctx.roundRect(556, y - 23, 644, 46, 12); ctx.fill();
      ctx.strokeStyle = '#ffe45e'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
    text(ctx, ordinal(row.place), 604, y, 27, row.place === 1 ? '#ffe45e' : '#ffffff');
    ctx.save();
    ctx.fillStyle = row.kart.def.body;
    ctx.beginPath(); ctx.roundRect(648, y - 13, 34, 26, 7); ctx.fill();
    ctx.fillStyle = row.kart.def.accent;
    ctx.fillRect(648, y - 3, 34, 6);
    ctx.restore();
    text(ctx, row.kart.name, 700, y, 25, isPlayer ? '#ffe45e' : '#ffffff', 'left', 900);
    if (row.time != null) text(ctx, formatTime(row.time), 1020, y, 24, '#cfe8ff', 'right', 700);
    if (state.mode === 'cup') {
      const total = state.cupPoints[row.kart.index];
      text(ctx, cupFinal ? `${row.points} pts` : `+${row.points}  ·  ${total} pts`,
        1180, y, 22, '#2ee66b', 'right', 800);
    }
  });
  if (state.mode === 'cup' && !cupFinal) {
    text(ctx, 'Cup points so far shown on the right — two races still to run.',
      878, 552, 17, '#a8dadc', 'center', 600);
  }

  for (const btn of resultsButtons(state)) drawButton(ctx, btn, state.hoverId === btn.id, btn.primary);
}
