// Rendering: the pseudo-3D harbour scene. A gradient dusk sky with
// parallax skyline, cranes and a lighthouse beam; segment-projected
// road with rumble strips, lane paint, start checker, boost pads, oil
// and shortcut aprons; code-drawn roadside sprites; rival karts sorted
// into the segment stream; the player's kart large in the foreground;
// particles, boost speed-lines and a vignette to finish the frame.

import {
  STAGE_W, STAGE_H, SEG_LEN, ROAD_W, CAM_H, CAM_DEPTH, DRAW_SEGS,
  FOG_DENSITY, clamp, lerp, mixColor, shade, makeRng,
} from './config.js';
import { findSegment, wrapDist, projectPoint, roadHeightAt, exponentialFog } from './road.js';
import { drawKartSprite, drawItemBox } from './karts.js';

const SPRITE_HEIGHTS = {
  lamp: 2500, billboard: 1750, crates: 1250, containers: 2700, ship: 3300,
  buoy: 720, sign: 1150, grandstand: 2750, lighthouse: 9800,
};

function quad(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function drawSky(ctx, state) {
  const pal = state.track.def.palette;
  const horizon = STAGE_H / 2 + 6;
  const grad = ctx.createLinearGradient(0, 0, 0, horizon + 40);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.55, pal.skyMid);
  grad.addColorStop(1, pal.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_W, horizon + 40);

  // Stars fading toward the horizon glow.
  const rng = makeRng(77);
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 90; i++) {
    const sx = rng() * STAGE_W, sy = rng() * horizon * 0.62;
    ctx.globalAlpha = 0.25 + rng() * 0.65;
    const r = rng() < 0.12 ? 2 : 1.1;
    ctx.fillRect(sx, sy, r, r);
  }
  ctx.globalAlpha = 1;

  // Low sun / moon with halo, drifting slowly against the skyline.
  const sunX = STAGE_W * 0.72 - (state.skyOffset * 14) % (STAGE_W * 1.4);
  const sunY = horizon - 128;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  halo.addColorStop(0, pal.sun);
  halo.addColorStop(0.25, 'rgba(255,180,110,0.45)');
  halo.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(sunX, sunY, 190, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.arc(sunX - 12, sunY - 14, 30, 0, Math.PI * 2); ctx.fill();

  // Cloud bands.
  ctx.fillStyle = 'rgba(255,210,200,0.20)';
  const cloudRng = makeRng(31);
  for (let i = 0; i < 7; i++) {
    const cw = 180 + cloudRng() * 320;
    const cx = ((cloudRng() * (STAGE_W + 500) - state.skyOffset * (6 + i * 2)) % (STAGE_W + 500) + STAGE_W + 500) % (STAGE_W + 500) - 250;
    const cy = 46 + cloudRng() * 190;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw / 2, 11 + cloudRng() * 9, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.22, cy - 9, cw / 3.4, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSkylineLayer(ctx, state, horizon, pal.skylineFar, 0.35, 118, 5);
  drawSkylineLayer(ctx, state, horizon, pal.skylineNear, 0.7, 82, 11);

  // Water strip at the horizon with light sparkle.
  ctx.fillStyle = pal.water;
  ctx.fillRect(0, horizon, STAGE_W, 26);
  ctx.fillStyle = 'rgba(255,220,170,0.5)';
  const sparkRng = makeRng(99);
  for (let i = 0; i < 46; i++) {
    const sx = (sparkRng() * STAGE_W + state.time * (6 + sparkRng() * 14)) % STAGE_W;
    ctx.fillRect(sx, horizon + 3 + sparkRng() * 20, 8 + sparkRng() * 26, 1.6);
  }
  // Ground base under everything the road does not cover.
  ctx.fillStyle = pal.groundB;
  ctx.fillRect(0, horizon + 24, STAGE_W, STAGE_H - horizon);
}

// One parallax silhouette layer: warehouses, cranes and masts repeating
// every 720px, scrolled by accumulated curve.
function drawSkylineLayer(ctx, state, horizon, color, parallax, maxH, seed) {
  const rng = makeRng(seed);
  const patternW = 720;
  const offset = -(((state.skyOffset * 90 * parallax) % patternW) + patternW) % patternW;
  ctx.fillStyle = color;
  for (let base = offset - patternW; base < STAGE_W + patternW; base += patternW) {
    const r = makeRng(seed * 1000 + Math.round(base / patternW) * 7 + 3);
    let x = base;
    while (x < base + patternW) {
      const bw = 46 + r() * 96;
      const bh = maxH * (0.35 + r() * 0.65);
      ctx.fillRect(x, horizon - bh, bw, bh);
      if (r() < 0.5) { // pitched warehouse roof
        ctx.beginPath();
        ctx.moveTo(x - 3, horizon - bh);
        ctx.lineTo(x + bw / 2, horizon - bh - 16 - r() * 14);
        ctx.lineTo(x + bw + 3, horizon - bh);
        ctx.closePath(); ctx.fill();
      }
      // Lit windows.
      ctx.fillStyle = 'rgba(255,214,120,0.85)';
      const wins = Math.floor(r() * 7);
      for (let i = 0; i < wins; i++) {
        ctx.fillRect(x + 6 + r() * (bw - 14), horizon - bh + 8 + r() * (bh - 20), 4, 5);
      }
      ctx.fillStyle = color;
      x += bw + 4 + r() * 26;
    }
    // A dock crane silhouette per pattern tile.
    const cx = base + 150 + r() * 380;
    const ch = maxH * 1.25;
    ctx.fillRect(cx, horizon - ch, 7, ch);
    ctx.fillRect(cx - 8, horizon - ch, 128, 7);
    ctx.fillRect(cx + 96, horizon - ch, 3, 44);
    ctx.fillRect(cx + 84, horizon - ch + 44, 27, 15);
    ctx.beginPath();
    ctx.moveTo(cx + 3, horizon - ch);
    ctx.lineTo(cx + 116, horizon - ch + 6);
    ctx.lineTo(cx + 116, horizon - ch + 10);
    ctx.lineTo(cx + 3, horizon - ch + 5);
    ctx.closePath(); ctx.fill();
    void rng;
  }
}

// Project the visible segments and store screen corners on each.
function projectRoad(state) {
  const track = state.track;
  const player = state.player;
  const baseSeg = findSegment(track, player.dist);
  const playerZ = wrapDist(player.dist, track.length);
  const basePct = (playerZ % SEG_LEN) / SEG_LEN;
  const playerY = roadHeightAt(track, player.dist);
  const depth = CAM_DEPTH * (1 + state.fovKick * 0.16);
  const camZ = playerZ - depth * CAM_H;
  const camY = playerY + CAM_H;
  let x = 0;
  let dx = -(baseSeg.curve * basePct);
  let maxY = STAGE_H;
  const visible = [];
  for (let n = 0; n < DRAW_SEGS; n++) {
    const seg = track.segments[(baseSeg.index + n) % track.segments.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = exponentialFog(n / DRAW_SEGS, FOG_DENSITY);
    seg.clip = maxY;
    const zBase = seg.index * SEG_LEN + (seg.looped ? track.length : 0);
    seg.p1 = projectPoint(seg.p1 || {}, -x, seg.y1, zBase, player.offset * ROAD_W, camY, camZ, depth);
    seg.p2 = projectPoint(seg.p2 || {}, -x - dx, seg.y2, zBase + SEG_LEN, player.offset * ROAD_W, camY, camZ, depth);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camZ <= depth * CAM_H * 0.12 || seg.p2.y >= seg.p1.y || seg.p2.y >= maxY) {
      seg.hidden = true;
      continue;
    }
    seg.hidden = false;
    visible.push(seg);
    maxY = seg.p1.y;
  }
  return visible;
}

function drawSegment(ctx, state, seg) {
  const pal = state.track.def.palette;
  const p1 = seg.p1, p2 = seg.p2;
  const fog = seg.fog;
  const ground = mixColor(seg.band ? pal.groundA : pal.groundB, pal.horizon, fog);
  ctx.fillStyle = ground;
  ctx.fillRect(0, p2.y, STAGE_W, p1.y - p2.y);

  // Shortcut apron: plank decking beside the road.
  if (seg.shortcut !== 0) {
    const side = seg.shortcut;
    const ax1 = p1.x + side * p1.w, ax2 = p2.x + side * p2.w;
    const bx1 = p1.x + side * p1.w * 1.92, bx2 = p2.x + side * p2.w * 1.92;
    quad(ctx, ax1, p1.y, ax2, p2.y, bx2, p2.y, bx1, p1.y,
      mixColor(seg.band ? '#8a6a48' : '#7d6040', pal.horizon, fog));
    if (seg.band) {
      quad(ctx, (ax1 + bx1) / 2 - p1.w * 0.02, p1.y, (ax2 + bx2) / 2 - p2.w * 0.02, p2.y,
        (ax2 + bx2) / 2 + p2.w * 0.02, p2.y, (ax1 + bx1) / 2 + p1.w * 0.02, p1.y,
        mixColor('#5e4630', pal.horizon, fog));
    }
  }

  const rumbleW1 = p1.w * 1.14, rumbleW2 = p2.w * 1.14;
  quad(ctx, p1.x - rumbleW1, p1.y, p2.x - rumbleW2, p2.y, p2.x + rumbleW2, p2.y, p1.x + rumbleW1, p1.y,
    mixColor(seg.band ? pal.rumbleA : pal.rumbleB, pal.horizon, fog));
  quad(ctx, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x + p2.w, p2.y, p1.x + p1.w, p1.y,
    mixColor(seg.band ? pal.roadA : pal.roadB, pal.horizon, fog));

  if (seg.startLine) {
    // Chequered start/finish line, two rows of squares.
    const cols = 10;
    for (let row = 0; row < 2; row++) {
      const ya = lerp(p1.y, p2.y, row / 2), yb = lerp(p1.y, p2.y, (row + 1) / 2);
      const xa = lerp(p1.x, p2.x, row / 2), xb = lerp(p1.x, p2.x, (row + 1) / 2);
      const wa = lerp(p1.w, p2.w, row / 2), wb = lerp(p1.w, p2.w, (row + 1) / 2);
      for (let c = 0; c < cols; c++) {
        const t0 = c / cols, t1 = (c + 1) / cols;
        quad(ctx,
          xa - wa + 2 * wa * t0, ya, xb - wb + 2 * wb * t0, yb,
          xb - wb + 2 * wb * t1, yb, xa - wa + 2 * wa * t1, ya,
          (c + row) % 2 ? '#14141f' : '#f8f7ff');
      }
    }
    return;
  }

  // Lane paint: centre dashes plus edge lines.
  if (seg.band) {
    const lw1 = Math.max(1, p1.w * 0.022), lw2 = Math.max(1, p2.w * 0.022);
    quad(ctx, p1.x - lw1, p1.y, p2.x - lw2, p2.y, p2.x + lw2, p2.y, p1.x + lw1, p1.y,
      mixColor(pal.lane, pal.horizon, fog));
    for (const side of [-0.62, 0.62]) {
      quad(ctx,
        p1.x + side * p1.w - lw1 * 0.7, p1.y, p2.x + side * p2.w - lw2 * 0.7, p2.y,
        p2.x + side * p2.w + lw2 * 0.7, p2.y, p1.x + side * p1.w + lw1 * 0.7, p1.y,
        mixColor('#eef2ff', pal.horizon, fog));
    }
  }

  // Boost pad: glowing chevrons in one lane.
  if (seg.pad != null) {
    const cx1 = p1.x + seg.pad * p1.w, cx2 = p2.x + seg.pad * p2.w;
    const hw1 = p1.w * 0.30, hw2 = p2.w * 0.30;
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 7);
    ctx.globalAlpha = pulse;
    quad(ctx, cx1 - hw1, p1.y, cx2 - hw2, p2.y, cx2 + hw2, p2.y, cx1 + hw1, p1.y, '#00c2d1');
    ctx.globalAlpha = 1;
    quad(ctx, cx1 - hw1 * 0.55, p1.y, cx2, p2.y, cx1 + hw1 * 0.55, p1.y,
      cx1, lerp(p1.y, p2.y, 0.45), '#d8fbff');
  }
}

function drawOilSlick(ctx, state, oil) {
  const seg = findSegment(state.track, oil.dist);
  if (!seg.p1 || seg.hidden) return;
  const pct = (wrapDist(oil.dist, state.track.length) % SEG_LEN) / SEG_LEN;
  const scale = lerp(seg.p1.scale, seg.p2.scale, pct);
  const x = lerp(seg.p1.x, seg.p2.x, pct) + (scale * oil.offset * ROAD_W * STAGE_W) / 2;
  const y = lerp(seg.p1.y, seg.p2.y, pct);
  const w = scale * 620 * (STAGE_W / 2);
  if (w < 4 || y > seg.clip + 8) return;
  ctx.save();
  ctx.fillStyle = 'rgba(18,16,38,0.88)';
  ctx.beginPath(); ctx.ellipse(x, y, w / 2, w * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,194,209,0.7)';
  ctx.lineWidth = Math.max(1, w * 0.03);
  ctx.beginPath(); ctx.ellipse(x, y, w * 0.34, w * 0.085, 0, Math.PI * 1.1, Math.PI * 1.8); ctx.stroke();
  ctx.strokeStyle = 'rgba(241,91,181,0.6)';
  ctx.beginPath(); ctx.ellipse(x, y, w * 0.22, w * 0.055, 0, Math.PI * 1.15, Math.PI * 1.7); ctx.stroke();
  ctx.restore();
}

// --- Roadside sprite painters. (x, y) = ground base centre, h = height. ---

function spriteLamp(ctx, x, y, h, sprite, time) {
  const dir = sprite.offset < 0 ? 1 : -1;
  ctx.strokeStyle = '#23233a';
  ctx.lineWidth = Math.max(1.5, h * 0.035);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.quadraticCurveTo(x, y - h * 1.04, x + dir * h * 0.30, y - h * 1.02);
  ctx.stroke();
  const lx = x + dir * h * 0.32, ly = y - h * 1.0;
  const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, h * 0.34);
  glow.addColorStop(0, 'rgba(255,230,160,0.85)');
  glow.addColorStop(1, 'rgba(255,210,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(lx, ly, h * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.5, h * 0.045), 0, Math.PI * 2); ctx.fill();
  void time;
}

function spriteBillboard(ctx, x, y, h, sprite) {
  const w = h * 2.05;
  ctx.fillStyle = '#2b2d42';
  ctx.fillRect(x - w * 0.36, y - h * 0.55, h * 0.07, h * 0.55);
  ctx.fillRect(x + w * 0.30, y - h * 0.55, h * 0.07, h * 0.55);
  const grad = ctx.createLinearGradient(0, y - h, 0, y - h * 0.42);
  grad.addColorStop(0, shade(sprite.color, 1.15));
  grad.addColorStop(1, shade(sprite.color, 0.78));
  ctx.fillStyle = grad;
  const bx = x - w / 2, by = y - h, bh = h * 0.58;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, bh, h * 0.05);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1, h * 0.025);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let fontSize = bh * 0.42;
  ctx.font = `900 ${fontSize}px "Trebuchet MS", Verdana, sans-serif`;
  const textW = ctx.measureText(sprite.text).width;
  if (textW > w * 0.92) {
    fontSize *= (w * 0.92) / textW;
    ctx.font = `900 ${fontSize}px "Trebuchet MS", Verdana, sans-serif`;
  }
  ctx.shadowColor = 'rgba(10,8,30,0.55)';
  ctx.shadowBlur = h * 0.03;
  ctx.fillText(sprite.text, x, by + bh / 2 + 1);
  ctx.shadowBlur = 0;
  // String lights along the top.
  for (let i = 0; i <= 8; i++) {
    ctx.fillStyle = ['#ffd60a', '#ff5d73', '#00f5d4'][i % 3];
    ctx.beginPath();
    ctx.arc(bx + (w * i) / 8, by - h * 0.015 + Math.sin(i * 1.4) * h * 0.012, Math.max(1, h * 0.022), 0, Math.PI * 2);
    ctx.fill();
  }
}

function spriteCrates(ctx, x, y, h, sprite) {
  const rng = makeRng(Math.floor(sprite.seed * 10000) + 5);
  const boxes = [[-0.42, 0, 0.62], [0.24, 0, 0.55], [-0.08, -0.55, 0.5]];
  for (const [ox, oy, s] of boxes) {
    const bw = h * s, bx = x + ox * h, by = y + oy * h;
    ctx.fillStyle = ['#9a7448', '#8a6540', '#a87f52'][Math.floor(rng() * 3)];
    ctx.fillRect(bx - bw / 2, by - bw, bw, bw);
    ctx.strokeStyle = 'rgba(70,48,26,0.85)';
    ctx.lineWidth = Math.max(1, h * 0.03);
    ctx.strokeRect(bx - bw / 2, by - bw, bw, bw);
    ctx.beginPath();
    ctx.moveTo(bx - bw / 2, by - bw); ctx.lineTo(bx + bw / 2, by);
    ctx.moveTo(bx + bw / 2, by - bw); ctx.lineTo(bx - bw / 2, by);
    ctx.stroke();
  }
  // A barrel beside the stack.
  ctx.fillStyle = '#3a86ff';
  const bw = h * 0.30;
  ctx.beginPath();
  ctx.roundRect(x + h * 0.52, y - h * 0.52, bw, h * 0.52, bw * 0.18);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x + h * 0.52, y - h * 0.38, bw, h * 0.05);
}

function spriteContainers(ctx, x, y, h, sprite) {
  const w = h * 1.9;
  const colors = [sprite.color, sprite.color2, shade(sprite.color, 0.8)];
  for (let i = 0; i < sprite.stack; i++) {
    const bh = h * 0.34;
    const by = y - bh * (i + 1);
    const bx = x - w / 2 + (i % 2) * h * 0.06;
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(bx, by, w, bh);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let r = 1; r < 9; r++) ctx.fillRect(bx + (w * r) / 9, by, Math.max(1, w * 0.012), bh);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(bx, by, w, Math.max(1, bh * 0.10));
    ctx.strokeStyle = 'rgba(10,8,26,0.5)';
    ctx.lineWidth = Math.max(1, h * 0.012);
    ctx.strokeRect(bx, by, w, bh);
  }
}

function spriteShip(ctx, x, y, h, sprite, time) {
  const w = h * 2.3;
  const bob = Math.sin(time * 0.8 + sprite.seed * 9) * h * 0.012;
  y += bob;
  ctx.fillStyle = '#1d2440';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h * 0.34);
  ctx.lineTo(x + w / 2, y - h * 0.34);
  ctx.lineTo(x + w * 0.38, y);
  ctx.lineTo(x - w * 0.38, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e63946';
  ctx.fillRect(x - w / 2, y - h * 0.40, w, h * 0.07);
  const cols = ['#457b9d', '#e9c46a', '#2a9d8f', '#ff8c42'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = cols[i];
    ctx.fillRect(x - w * 0.42 + i * w * 0.19, y - h * 0.62, w * 0.17, h * 0.22);
  }
  ctx.fillStyle = '#f4f1de';
  ctx.fillRect(x + w * 0.34, y - h * 0.78, w * 0.11, h * 0.38);
  ctx.fillStyle = '#ffd60a';
  for (let i = 0; i < 3; i++) ctx.fillRect(x + w * 0.36, y - h * (0.72 - i * 0.11), w * 0.07, h * 0.05);
  ctx.strokeStyle = '#10142a';
  ctx.lineWidth = Math.max(1, h * 0.02);
  ctx.beginPath(); ctx.moveTo(x - w * 0.46, y - h * 0.40); ctx.lineTo(x - w * 0.46, y - h * 0.95); ctx.stroke();
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.46, y - h * 0.95);
  ctx.lineTo(x - w * 0.46 + h * 0.30, y - h * 0.88);
  ctx.lineTo(x - w * 0.46, y - h * 0.81);
  ctx.closePath(); ctx.fill();
}

function spriteBuoy(ctx, x, y, h, sprite, time) {
  ctx.fillStyle = '#e63946';
  ctx.beginPath();
  ctx.moveTo(x - h * 0.34, y);
  ctx.lineTo(x, y - h);
  ctx.lineTo(x + h * 0.34, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4f1de';
  ctx.beginPath();
  ctx.moveTo(x - h * 0.20, y - h * 0.42);
  ctx.lineTo(x, y - h * 0.78);
  ctx.lineTo(x + h * 0.20, y - h * 0.42);
  ctx.closePath(); ctx.fill();
  const blink = (Math.sin(time * 3.4 + sprite.seed * 12) > 0.55) ? 1 : 0.15;
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath(); ctx.arc(x, y - h * 1.02, Math.max(1.5, h * 0.09), 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
}

function spriteSign(ctx, x, y, h, sprite) {
  ctx.fillStyle = '#2b2d42';
  ctx.fillRect(x - h * 0.035, y - h * 0.62, h * 0.07, h * 0.62);
  const w = h * 0.95, bh = h * 0.42, by = y - h;
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath(); ctx.roundRect(x - w / 2, by, w, bh, h * 0.05); ctx.fill();
  ctx.strokeStyle = '#1b1b2a';
  ctx.lineWidth = Math.max(1, h * 0.03);
  ctx.stroke();
  ctx.strokeStyle = '#1b1b2a';
  ctx.lineWidth = Math.max(2, h * 0.09);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const cx = x + sprite.dir * (i - 0.5) * w * 0.36;
    ctx.beginPath();
    ctx.moveTo(cx - sprite.dir * w * 0.13, by + bh * 0.22);
    ctx.lineTo(cx + sprite.dir * w * 0.13, by + bh * 0.5);
    ctx.lineTo(cx - sprite.dir * w * 0.13, by + bh * 0.78);
    ctx.stroke();
  }
}

function spriteGrandstand(ctx, x, y, h, sprite) {
  const w = h * 2.4;
  const rng = makeRng(Math.floor(sprite.seed * 9000) + 3);
  // Tiers.
  for (let tier = 0; tier < 4; tier++) {
    const ty = y - h * (0.16 + tier * 0.17);
    ctx.fillStyle = ['#3d405b', '#464a68', '#3d405b', '#464a68'][tier];
    ctx.fillRect(x - w / 2 + tier * w * 0.03, ty - h * 0.17, w - tier * w * 0.06, h * 0.17);
    // Crowd dots.
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = ['#ffd166', '#ff5d73', '#00c2d1', '#f4f1de', '#7b2ff7'][Math.floor(rng() * 5)];
      const dx = x - w / 2 + tier * w * 0.03 + rng() * (w - tier * w * 0.06);
      ctx.beginPath();
      ctx.arc(dx, ty - h * 0.05 - rng() * h * 0.09, Math.max(1, h * 0.016), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Roof on posts + banner.
  ctx.fillStyle = '#23233a';
  ctx.fillRect(x - w * 0.48, y - h * 0.92, h * 0.05, h * 0.2);
  ctx.fillRect(x + w * 0.43, y - h * 0.92, h * 0.05, h * 0.2);
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.56, y - h * 0.88);
  ctx.lineTo(x, y - h * 1.04);
  ctx.lineTo(x + w * 0.56, y - h * 0.88);
  ctx.lineTo(x + w * 0.56, y - h * 0.80);
  ctx.lineTo(x - w * 0.56, y - h * 0.80);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${h * 0.11}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('★ GRAND PRIX ★', x, y - h * 0.845);
}

function spriteLighthouse(ctx, x, y, h, sprite, time) {
  const w = h * 0.20;
  // Rotating beam first, behind the tower.
  const beamAngle = Math.sin(time * 0.45) * 0.85;
  const lampY = y - h * 0.93;
  ctx.save();
  ctx.translate(x, lampY);
  ctx.rotate(beamAngle);
  const beam = ctx.createLinearGradient(0, 0, h * 1.5, 0);
  beam.addColorStop(0, 'rgba(255,240,170,0.5)');
  beam.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(h * 1.5, -h * 0.13);
  ctx.lineTo(h * 1.5, h * 0.13);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Rocks.
  ctx.fillStyle = '#2b2d42';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 1.5, h * 0.045, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Striped tapered tower.
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    const t0 = i / stripes, t1 = (i + 1) / stripes;
    const w0 = lerp(w, w * 0.62, t0), w1 = lerp(w, w * 0.62, t1);
    const y0 = y - h * 0.86 * t0, y1 = y - h * 0.86 * t1;
    ctx.fillStyle = i % 2 ? '#e63946' : '#f4f1de';
    ctx.beginPath();
    ctx.moveTo(x - w0 / 2, y0); ctx.lineTo(x - w1 / 2, y1);
    ctx.lineTo(x + w1 / 2, y1); ctx.lineTo(x + w0 / 2, y0);
    ctx.closePath(); ctx.fill();
  }
  // Gallery + lamp room + cap.
  ctx.fillStyle = '#23233a';
  ctx.fillRect(x - w * 0.46, y - h * 0.90, w * 0.92, h * 0.035);
  ctx.fillStyle = '#ffd60a';
  ctx.fillRect(x - w * 0.28, y - h * 0.985, w * 0.56, h * 0.085);
  const lampGlow = ctx.createRadialGradient(x, lampY, 1, x, lampY, h * 0.16);
  lampGlow.addColorStop(0, 'rgba(255,240,170,0.9)');
  lampGlow.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(x, lampY, h * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#23233a';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.42, y - h * 0.985);
  ctx.lineTo(x, y - h * 1.07);
  ctx.lineTo(x + w * 0.42, y - h * 0.985);
  ctx.closePath(); ctx.fill();
  void sprite;
}

function drawGantry(ctx, state, seg, sprite) {
  const p = seg.p1;
  const postH = p.scale * 3600 * (STAGE_H / 2);
  if (postH < 12) return;
  const leftX = p.x - p.w * 1.28, rightX = p.x + p.w * 1.28;
  const topY = p.y - postH;
  ctx.fillStyle = '#23233a';
  ctx.fillRect(leftX - postH * 0.03, topY, postH * 0.06, postH);
  ctx.fillRect(rightX - postH * 0.03, topY, postH * 0.06, postH);
  // Banner with chequered trim.
  const bh = postH * 0.30;
  const grad = ctx.createLinearGradient(0, topY, 0, topY + bh);
  grad.addColorStop(0, '#2b1055');
  grad.addColorStop(1, '#4a1d7a');
  ctx.fillStyle = grad;
  ctx.fillRect(leftX, topY, rightX - leftX, bh);
  const sq = bh * 0.22;
  for (let x = leftX, i = 0; x < rightX - sq; x += sq, i++) {
    ctx.fillStyle = i % 2 ? '#14141f' : '#f8f7ff';
    ctx.fillRect(x, topY + bh - sq, sq, sq);
  }
  ctx.fillStyle = '#ffe45e';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let fontSize = bh * 0.52;
  ctx.font = `900 ${fontSize}px "Trebuchet MS", Verdana, sans-serif`;
  const tw = ctx.measureText(sprite.text).width;
  const maxW = (rightX - leftX) * 0.92;
  if (tw > maxW) {
    fontSize *= maxW / tw;
    ctx.font = `900 ${fontSize}px "Trebuchet MS", Verdana, sans-serif`;
  }
  ctx.shadowColor = 'rgba(255,93,115,0.8)';
  ctx.shadowBlur = bh * 0.12;
  ctx.fillText(sprite.text, (leftX + rightX) / 2, topY + bh * 0.38);
  ctx.shadowBlur = 0;
  // Festoon lights under the banner.
  for (let i = 0; i <= 14; i++) {
    const fx = lerp(leftX, rightX, i / 14);
    const fy = topY + bh + Math.sin((i / 14) * Math.PI) * bh * 0.16;
    ctx.fillStyle = ['#ffd60a', '#ff5d73', '#00f5d4', '#7b2ff7'][i % 4];
    ctx.beginPath(); ctx.arc(fx, fy, Math.max(1.2, bh * 0.045), 0, Math.PI * 2); ctx.fill();
  }
  void state;
}

const SPRITE_PAINTERS = {
  lamp: spriteLamp, billboard: spriteBillboard, crates: spriteCrates,
  containers: spriteContainers, ship: spriteShip, buoy: spriteBuoy,
  sign: spriteSign, grandstand: spriteGrandstand, lighthouse: spriteLighthouse,
};

function drawRoadsideSprite(ctx, state, seg, sprite) {
  if (sprite.type === 'gantry') { drawGantry(ctx, state, seg, sprite); return; }
  const p = seg.p1;
  const x = p.x + (p.scale * sprite.offset * ROAD_W * STAGE_W) / 2;
  const h = p.scale * SPRITE_HEIGHTS[sprite.type] * (STAGE_H / 2);
  if (h < 5 || x < -h * 2.6 || x > STAGE_W + h * 2.6) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, STAGE_W, seg.clip);
  ctx.clip();
  ctx.globalAlpha = 1 - seg.fog * 0.65;
  SPRITE_PAINTERS[sprite.type](ctx, x, p.y, h, sprite, state.time);
  ctx.restore();
}

function drawKartOnRoad(ctx, state, kart) {
  const track = state.track;
  const seg = findSegment(track, kart.dist);
  if (!seg.p1 || seg.hidden) return;
  const pct = (wrapDist(kart.dist, track.length) % SEG_LEN) / SEG_LEN;
  const scale = lerp(seg.p1.scale, seg.p2.scale, pct);
  const x = lerp(seg.p1.x, seg.p2.x, pct) + (scale * kart.offset * ROAD_W * STAGE_W) / 2;
  const y = lerp(seg.p1.y, seg.p2.y, pct);
  const w = scale * 700 * (STAGE_W / 2);
  if (w < 7 || x < -w || x > STAGE_W + w) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, STAGE_W, Math.max(seg.clip, y + 2));
  ctx.clip();
  ctx.globalAlpha = 1 - seg.fog * 0.55;
  drawKartSprite(ctx, x, y, w, kart, {
    lean: kart.steerVis,
    drift: kart.drifting ? kart.driftDir : 0,
    boosting: kart.boostTimer > 0,
    glowing: kart.glowTimer > 0,
    spin: kart.spinTimer > 0 ? (1.35 - kart.spinTimer) * 9.3 : 0,
    time: state.time,
    nameTag: w > 66,
  });
  ctx.restore();
}

function drawGull(ctx, state, gull) {
  const track = state.track;
  const seg = findSegment(track, gull.dist);
  if (!seg.p1 || seg.hidden) return;
  const pct = (wrapDist(gull.dist, track.length) % SEG_LEN) / SEG_LEN;
  const scale = lerp(seg.p1.scale, seg.p2.scale, pct);
  const x = lerp(seg.p1.x, seg.p2.x, pct) + (scale * gull.offset * ROAD_W * STAGE_W) / 2;
  const y = lerp(seg.p1.y, seg.p2.y, pct) - scale * 1500 * (STAGE_H / 2);
  const s = clamp(scale * 620 * (STAGE_W / 2), 8, 120);
  const flap = Math.sin(state.time * 16) * 0.55;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#ffffff';
  for (const side of [-1, 1]) {
    ctx.save(); ctx.scale(side, 1); ctx.rotate(-flap * 0.6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 0.4, -s * 0.42, s * 0.72, -s * 0.36);
    ctx.quadraticCurveTo(s * 0.42, -s * 0.02, s * 0.1, s * 0.12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.22, s * 0.17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -s * 0.16, s * 0.14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff8c42';
  ctx.beginPath();
  ctx.moveTo(-s * 0.05, -s * 0.14); ctx.lineTo(s * 0.05, -s * 0.14); ctx.lineTo(0, s * 0.02);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e07a5f';
  ctx.fillRect(-s * 0.16, -s * 0.34, s * 0.07, s * 0.12);
  ctx.fillRect(s * 0.09, -s * 0.34, s * 0.07, s * 0.12);
  ctx.restore();
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.translate(p.x, p.y);
    if (p.shape === 'spark') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1, p.size * 0.35);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-p.vx * 0.035, -p.vy * 0.035);
      ctx.stroke();
    } else if (p.shape === 'confetti') {
      ctx.rotate(p.rot || 0);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    } else if (p.shape === 'smoke') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * t + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawSpeedLines(ctx, state) {
  const intensity = clamp(state.fovKick, 0, 1);
  if (intensity < 0.05) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineCap = 'round';
  const rng = makeRng(Math.floor(state.time * 24) + 7);
  for (let i = 0; i < 26; i++) {
    const angle = rng() * Math.PI * 2;
    const r0 = 330 + rng() * 260;
    const len = (50 + rng() * 130) * intensity;
    const cx = STAGE_W / 2, cy = STAGE_H * 0.52;
    ctx.globalAlpha = intensity * (0.25 + rng() * 0.5);
    ctx.lineWidth = 1.5 + rng() * 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0 * 0.62);
    ctx.lineTo(cx + Math.cos(angle) * (r0 + len), cy + Math.sin(angle) * (r0 + len) * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

// The whole frame: sky, road back-to-front with sprites and karts
// interleaved by segment, hazards, particles, the player's kart.
export function renderScene(ctx, state) {
  ctx.save();
  if (state.cameraShake > 0.01) {
    const s = state.cameraShake;
    ctx.translate((Math.random() - 0.5) * s * 14, (Math.random() - 0.5) * s * 10);
  }
  drawSky(ctx, state);
  const visible = projectRoad(state);

  // Group rival karts by segment so they sort into the road stream.
  const kartsBySegment = new Map();
  for (const kart of state.karts) {
    if (kart.isPlayer) continue;
    const rel = kart.dist - state.player.dist;
    if (rel < -600 || rel > DRAW_SEGS * SEG_LEN) continue;
    const seg = findSegment(state.track, kart.dist);
    if (!kartsBySegment.has(seg.index)) kartsBySegment.set(seg.index, []);
    kartsBySegment.get(seg.index).push(kart);
  }

  for (let i = visible.length - 1; i >= 0; i--) {
    const seg = visible[i];
    drawSegment(ctx, state, seg);
    for (const sprite of seg.sprites) drawRoadsideSprite(ctx, state, seg, sprite);
    if (seg.boxes) {
      for (const box of seg.boxes) {
        if (box.taken) continue;
        const p = seg.p1;
        const bx = p.x + (p.scale * box.offset * ROAD_W * STAGE_W) / 2;
        const size = clamp(p.scale * 540 * (STAGE_W / 2), 0, 112);
        if (size < 6) continue;
        const by = p.y - size * 0.66;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, STAGE_W, seg.clip); ctx.clip();
        ctx.globalAlpha = 1 - seg.fog * 0.5;
        drawItemBox(ctx, bx, by, size, state.time, seg.index * 0.37 + box.offset);
        ctx.restore();
      }
    }
    const here = kartsBySegment.get(seg.index);
    if (here) for (const kart of here) drawKartOnRoad(ctx, state, kart);
  }

  for (const oil of state.oils) {
    const rel = oil.dist - state.player.dist;
    if (rel > -600 && rel < DRAW_SEGS * SEG_LEN) drawOilSlick(ctx, state, oil);
  }
  for (const gull of state.gulls) drawGull(ctx, state, gull);

  // The player's own kart, large in the foreground with bounce and lean.
  const player = state.player;
  const speed01 = clamp(player.speed / (SEG_LEN * 58), 0, 1.45);
  const bounce = Math.sin(state.time * (10 + speed01 * 22)) * (player.offroad ? 4.5 : 1.6) * speed01;
  const kartW = 356;
  const kartX = STAGE_W / 2 + player.steerVis * 26 + (player.drifting ? player.driftDir * 34 : 0);
  const kartY = STAGE_H - 42 + bounce;
  drawKartSprite(ctx, kartX, kartY, kartW, player, {
    lean: player.steerVis,
    drift: player.drifting ? player.driftDir : 0,
    boosting: player.boostTimer > 0,
    glowing: player.glowTimer > 0,
    spin: player.spinTimer > 0 ? (1.35 - player.spinTimer) * 9.3 : 0,
    time: state.time,
    nameTag: false,
  });

  drawParticles(ctx, state.particles);
  drawSpeedLines(ctx, state);

  // Vignette.
  const vig = ctx.createRadialGradient(STAGE_W / 2, STAGE_H / 2, STAGE_H * 0.52, STAGE_W / 2, STAGE_H / 2, STAGE_H * 1.05);
  vig.addColorStop(0, 'rgba(10,6,30,0)');
  vig.addColorStop(1, 'rgba(10,6,30,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.restore();
}
