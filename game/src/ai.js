// Rival AI: each harbour racer holds a racing line through the curves,
// brakes for hairpins, avoids karts and oil ahead, drifts the long
// bends for mini-turbos, uses items with individual temperament, and
// rubber-bands gently so the pack stays a race rather than a parade.

import { MAX_SPEED, BOOST_SPEED, OFFROAD_SPEED, ACCEL, clamp, lerp } from './config.js';
import { curveAhead, findSegment, onRoadSurface, clampOffset } from './road.js';
import { useItem, checkItemBoxPickup } from './items.js';

export function updateRival(state, kart, dt) {
  const track = state.track;
  const player = state.player;
  const seg = findSegment(track, kart.dist);
  kart.offroad = !onRoadSurface(seg, kart.offset);

  // --- Target speed: skill, curve braking, rubber-banding. ---
  const curve = curveAhead(track, kart.dist, 2600);
  let target = MAX_SPEED * kart.def.skill * state.difficulty.aiFactor;
  const bend = Math.abs(curve);
  if (bend > 2.2) target *= lerp(1, 0.74, clamp((bend - 2.2) / 3.4, 0, 1));
  const gapToPlayer = kart.dist - player.dist;
  if (!kart.finished && !player.finished) {
    // Mild elastic: leaders ease a touch, trailers find a little extra.
    target *= 1 + clamp(-gapToPlayer / 90000, -0.035, 0.045);
  }
  if (kart.offroad) target = Math.min(target, OFFROAD_SPEED * 1.15);
  if (kart.boostTimer > 0) target = MAX_SPEED * 1.16; // rivals boost gentler than the player
  if (kart.glowTimer > 0) target = Math.max(target, MAX_SPEED * 1.05);
  if (kart.spinTimer > 0) target = MAX_SPEED * 0.12;
  if (kart.stallTimer > 0) target = 0;

  const rate = kart.speed < target ? ACCEL * 0.92 : ACCEL * 2.4;
  kart.speed += clamp(target - kart.speed, -rate * dt, rate * dt);
  kart.speed = clamp(kart.speed, 0, BOOST_SPEED);

  // --- Racing line: apex inside the bend, personal wander, avoidance. ---
  let desired = clamp(-curve * 0.16, -0.72, 0.72);
  desired += Math.sin(state.time * 0.35 + kart.laneSeed * 3.1) * 0.18;
  for (const other of state.karts) {
    if (other === kart) continue;
    const ahead = other.dist - kart.dist;
    if (ahead > 0 && ahead < 1500 && Math.abs(other.offset - kart.offset) < 0.42) {
      desired = clamp(kart.offset + (kart.offset <= other.offset ? -0.55 : 0.55), -0.85, 0.85);
    }
  }
  for (const oil of state.oils) {
    const ahead = oil.dist - kart.dist;
    if (ahead > 0 && ahead < 1800 && Math.abs(oil.offset - kart.offset) < 0.4 && kart.def.skill > 0.935) {
      desired = clamp(oil.offset + (kart.offset <= oil.offset ? -0.6 : 0.6), -0.85, 0.85);
    }
  }
  const steerSpeed = 1.15 + kart.def.skill * 0.5;
  const before = kart.offset;
  kart.offset += clamp(desired - kart.offset, -steerSpeed * dt, steerSpeed * dt);
  kart.offset = clampOffset(kart.offset);
  kart.steerVis = lerp(kart.steerVis, clamp((kart.offset - before) / Math.max(dt, 0.001) * 0.55, -1, 1), dt * 6);

  // Drift the long bends and cash in the mini-turbo on exit.
  const wantDrift = bend > 3.1 && kart.speed > MAX_SPEED * 0.62 && kart.spinTimer <= 0;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = Math.sign(curve) || 1;
    kart.driftCharge = 0;
  } else if (kart.drifting) {
    kart.driftCharge += dt;
    if (bend < 1.6 || kart.speed < MAX_SPEED * 0.5) {
      kart.drifting = false;
      if (kart.driftCharge > 0.8) kart.boostTimer = Math.max(kart.boostTimer, Math.min(1.0, 0.45 + kart.driftCharge * 0.22));
      kart.driftCharge = 0;
    }
  }

  kart.dist += kart.speed * dt;
  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.spinTimer = Math.max(0, kart.spinTimer - dt);
  kart.glowTimer = Math.max(0, kart.glowTimer - dt);
  kart.stallTimer = Math.max(0, kart.stallTimer - dt);
  kart.bumpCooldown = Math.max(0, kart.bumpCooldown - dt);

  // --- Items: pick up, then use with temperament. ---
  checkItemBoxPickup(state, kart);
  kart.itemCooldown -= dt;
  if (kart.item && kart.itemCooldown <= 0 && kart.spinTimer <= 0) {
    const aggression = kart.def.aggression;
    let use = false;
    if (kart.item === 'pepper' || kart.item === 'triple') use = bend < 2.6;
    else if (kart.item === 'oil') use = gapToPlayer < 0 && gapToPlayer > -9000 || state.rng() < 0.3;
    else if (kart.item === 'gull') use = kart.position > 1;
    else if (kart.item === 'glow') use = state.rng() < 0.6;
    if (use && state.rng() < 0.35 + aggression * 0.6) {
      useItem(state, kart);
      kart.itemCooldown = 2.5 + state.rng() * 3;
    } else {
      kart.itemCooldown = 0.7;
    }
  }
}
