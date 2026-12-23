// Neon Harbor Kart GP — game orchestration: state machine (title,
// countdown, race, pause, results, cup), player physics with drifting
// and mini-turbos, kart collisions, lap/position tracking, particles,
// input (keyboard + mouse), event-to-sound wiring, screenshot poses
// (#shot1..#shot4) and the window.__kart probe for automated playtests.

import {
  STAGE_W, STAGE_H, SEG_LEN, MAX_SPEED, BOOST_SPEED, OFFROAD_SPEED,
  ACCEL, BRAKE, DECEL, TOTAL_LAPS, CENTRIFUGAL, STEER_RATE, CUP_POINTS,
  DIFFICULTIES, clamp, lerp, makeRng, ordinal,
} from './config.js';
import { TRACKS, buildTrack, resetItemBoxes } from './tracks.js';
import { findSegment, onRoadSurface, clampOffset } from './road.js';
import { createKart } from './karts.js';
import { checkItemBoxPickup, updateItemBoxes, useItem, giveItem, spinOut, updateHazards } from './items.js';
import { updateRival } from './ai.js';
import { HarborAudio } from './audio.js';
import { renderScene } from './render.js';
import {
  drawTitle, drawHelp, drawHud, drawCountdown, drawGoFlash, drawPause,
  drawResults, titleButtons, pauseButtons, resultsButtons,
} from './hud.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
canvas.width = STAGE_W;
canvas.height = STAGE_H;

const audio = new HarborAudio();
const builtTracks = TRACKS.map((def) => buildTrack(def));

const state = {
  phase: 'title',           // title | countdown | race | pause | results
  time: 0,
  track: builtTracks[0],
  selectedTrack: 0,
  mode: 'single',           // single | cup
  cupIndex: 0,
  cupPoints: new Array(8).fill(0),
  cupStandings: [],
  difficulty: DIFFICULTIES[1],
  karts: [],
  player: null,
  oils: [], gulls: [], particles: [], events: [],
  raceTime: 0, countdownT: 0, goFlashT: 0, hintT: 0,
  skyOffset: 0, fovKick: 0, cameraShake: 0,
  message: null, hoverId: null, helpOpen: false, muted: false,
  results: [], resultsCounted: false, shotMode: false,
  itemSlotRect: null, rng: makeRng(20261223),
  accelHeldSince: null, beepsPlayed: 0, lastPosition: 8,
};

const keys = new Set();
let mouseSteer = 0;
let mouseDown = false;

// --- Race setup ---

function setupGrid(trackIndex) {
  state.track = builtTracks[trackIndex];
  resetItemBoxes(state.track);
  state.oils = [];
  state.gulls = [];
  state.particles = [];
  state.events = [];
  state.raceTime = 0;
  state.goFlashT = 0;
  state.message = null;
  state.results = [];
  state.resultsCounted = false;
  state.lastPosition = 8;

  state.karts = [];
  const player = createKart(0, 0, 0);
  state.karts.push(player);
  state.player = player;
  // Rivals staggered ahead, fastest at the front of the grid.
  const slots = [
    [1350, -0.45], [1350, 0.45], [2450, -0.45], [2450, 0.45],
    [3550, -0.45], [3550, 0.45], [4650, 0],
  ];
  const rivalsBySkill = [7, 5, 4, 3, 6, 2, 1]; // RACERS indices, slowest first
  rivalsBySkill.forEach((racerIndex, i) => {
    const kart = createKart(racerIndex, slots[i][0], slots[i][1]);
    kart.position = 7 - i;
    state.karts.push(kart);
  });
  player.position = 8;
  player.lapStart = 0;
}

function startCountdown() {
  setupGrid(state.selectedTrack);
  state.phase = 'countdown';
  state.countdownT = 3.6;
  state.beepsPlayed = 0;
  state.accelHeldSince = null;
  state.hintT = 7;
  audio.ensure();
  audio.startMusic();
}

function showMessage(text, sub = '', color = '#ffe45e', dur = 2.2) {
  state.message = { text, sub, color, since: state.time, until: state.time + dur };
}

// --- Particles ---

function spawnParticle(p) {
  if (state.particles.length > 420) state.particles.splice(0, 40);
  state.particles.push({ life: p.maxLife, rot: Math.random() * 6.28, grav: 0, ...p });
}

function spawnDriftSparks(kart) {
  const charge = kart.driftCharge;
  const color = charge < 0.72 ? '#54a8ff' : charge < 1.45 ? '#ff9f43' : '#d291ff';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      spawnParticle({
        x: STAGE_W / 2 + side * 148 + (Math.random() - 0.5) * 36,
        y: STAGE_H - 48 + (Math.random() - 0.5) * 14,
        vx: side * (90 + Math.random() * 260) - kart.driftDir * 70,
        vy: -(50 + Math.random() * 180),
        maxLife: 0.36 + Math.random() * 0.34,
        size: 4.2 + Math.random() * 3.2,
        color, shape: 'spark', grav: 520,
      });
    }
  }
}

function spawnBoostFlames() {
  for (const side of [-1, 1]) {
    spawnParticle({
      x: STAGE_W / 2 + side * 71, y: STAGE_H - 58,
      vx: (Math.random() - 0.5) * 60, vy: 190 + Math.random() * 160,
      maxLife: 0.22 + Math.random() * 0.16, size: 9 + Math.random() * 9,
      color: ['#ffd60a', '#ff8c42', '#ff5d73'][Math.floor(Math.random() * 3)],
      shape: 'circle',
    });
  }
}

function spawnDust() {
  for (const side of [-1, 1]) {
    spawnParticle({
      x: STAGE_W / 2 + side * 140, y: STAGE_H - 30,
      vx: side * (40 + Math.random() * 90), vy: -(20 + Math.random() * 70),
      maxLife: 0.5 + Math.random() * 0.4, size: 7 + Math.random() * 9,
      color: 'rgba(214,196,170,0.55)', shape: 'smoke',
    });
  }
}

function spawnConfetti(count = 130) {
  const colors = ['#ff5d73', '#ffe45e', '#00f5d4', '#7b2ff7', '#3a86ff', '#2ee66b'];
  for (let i = 0; i < count; i++) {
    spawnParticle({
      x: Math.random() * STAGE_W, y: -30 - Math.random() * 260,
      vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 150,
      maxLife: 3.2 + Math.random() * 2.2, size: 8 + Math.random() * 8,
      color: colors[i % colors.length], shape: 'confetti', grav: 46,
    });
  }
}

function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) { state.particles.splice(i, 1); continue; }
    p.vy += (p.grav || 0) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.shape === 'confetti') {
      p.rot += dt * 6;
      p.x += Math.sin(state.time * 3 + p.rot) * 36 * dt;
    }
  }
}

// --- Player physics ---

function inputSteer() {
  let steer = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
  if (mouseDown && mouseSteer !== 0) steer = mouseSteer;
  return steer;
}
function inputAccel() { return keys.has('ArrowUp') || keys.has('KeyW'); }
function inputBrake() { return keys.has('ArrowDown') || keys.has('KeyS'); }
function inputDrift() { return keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyX'); }

function updatePlayer(dt, autopilot = false) {
  const player = state.player;
  const seg = findSegment(state.track, player.dist);
  player.offroad = !onRoadSurface(seg, player.offset);
  const steer = autopilot ? clamp(-player.offset * 1.6, -1, 1) : inputSteer();
  const accel = autopilot ? true : inputAccel();
  const brake = autopilot ? false : inputBrake();
  const driftKey = autopilot ? false : inputDrift();
  const speed01 = clamp(player.speed / MAX_SPEED, 0, 1.45);

  // Drift state machine: hold SHIFT + steer at speed to slide; the
  // charge tiers decide the mini-turbo when you let go.
  const canDrift = driftKey && steer !== 0 && player.speed > MAX_SPEED * 0.52 &&
    !player.offroad && player.spinTimer <= 0;
  if (canDrift && !player.drifting) {
    player.drifting = true;
    player.driftDir = steer;
    player.driftCharge = 0;
  }
  if (player.drifting) {
    if (!driftKey || player.speed < MAX_SPEED * 0.34 || player.spinTimer > 0) {
      const charge = player.driftCharge;
      player.drifting = false;
      player.driftCharge = 0;
      if (charge >= 0.72 && player.spinTimer <= 0) {
        const boost = charge >= 1.8 ? 1.55 : charge >= 1.15 ? 1.05 : 0.65;
        player.boostTimer = Math.max(player.boostTimer, boost);
        showMessage(charge >= 1.8 ? 'VIOLET MINI-TURBO!' : 'MINI-TURBO!', '', '#d291ff', 1.1);
        audio.sfx('driftBoost');
      }
    } else {
      player.driftCharge += dt * (steer === player.driftDir ? 1.18 : 0.72);
      spawnDriftSparks(player);
    }
  }

  // Longitudinal speed.
  let maxNow = MAX_SPEED;
  if (player.boostTimer > 0) maxNow = BOOST_SPEED;
  else if (player.glowTimer > 0) maxNow = MAX_SPEED * 1.1;
  if (player.offroad && player.boostTimer <= 0 && player.glowTimer <= 0) {
    maxNow = Math.min(maxNow, OFFROAD_SPEED);
  }
  if (player.spinTimer > 0) {
    player.speed = Math.max(0, player.speed - BRAKE * 0.85 * dt);
  } else if (player.stallTimer > 0) {
    player.speed = Math.max(0, player.speed - DECEL * 2 * dt);
  } else if (accel) {
    const rate = player.boostTimer > 0 ? ACCEL * 1.9 : ACCEL;
    player.speed += rate * dt * (player.speed < maxNow ? 1 : 0);
    if (player.speed > maxNow) player.speed = Math.max(maxNow, player.speed - DECEL * 1.6 * dt);
  } else if (brake) {
    if (player.speed > 260) player.speed -= BRAKE * dt;
    else player.speed = Math.max(-1900, player.speed - ACCEL * 0.55 * dt); // reverse
  } else {
    player.speed -= DECEL * dt;
    if (player.speed < 0 && player.speed > -DECEL * dt * 2) player.speed = 0;
  }
  if (player.offroad && player.speed > OFFROAD_SPEED && player.boostTimer <= 0) {
    player.speed -= DECEL * 2.6 * dt;
    state.cameraShake = Math.max(state.cameraShake, 0.35);
    if (player.speed > MAX_SPEED * 0.25) spawnDust();
  }
  player.speed = clamp(player.speed, -1900, BOOST_SPEED);
  player.wrongWay = player.speed < -260;

  // Lateral movement: steering, drift slide, centrifugal throw.
  const steerAuthority = clamp(Math.abs(player.speed) / MAX_SPEED, 0, 1);
  let lateral = steer * STEER_RATE * dt * (0.25 + 0.75 * steerAuthority);
  if (player.drifting) lateral = player.driftDir * STEER_RATE * 0.62 * dt * steerAuthority +
    steer * STEER_RATE * 0.55 * dt;
  if (player.speed < 0) lateral = -lateral;
  if (player.spinTimer > 0) lateral *= 0.25;
  player.offset += lateral;
  player.offset -= seg.curve * speed01 * dt * CENTRIFUGAL * (player.drifting ? 0.45 : 1);
  if (Math.abs(player.offset) > 2.35) {
    player.offset = clampOffset(player.offset);
    if (player.speed > MAX_SPEED * 0.3) {
      player.speed *= 0.72;
      state.cameraShake = Math.max(state.cameraShake, 0.8);
      audio.sfx('bump');
      showMessage('BARRIER!', '', '#ffb703', 0.9);
    }
  }
  player.steerVis = lerp(player.steerVis,
    player.drifting ? player.driftDir : steer, dt * 7);

  player.dist = Math.max(0, player.dist + player.speed * dt);
  player.boostTimer = Math.max(0, player.boostTimer - dt);
  player.spinTimer = Math.max(0, player.spinTimer - dt);
  player.glowTimer = Math.max(0, player.glowTimer - dt);
  player.stallTimer = Math.max(0, player.stallTimer - dt);
  player.bumpCooldown = Math.max(0, player.bumpCooldown - dt);
  if (player.boostTimer > 0) spawnBoostFlames();

  // Boost pad + item crate on the segment under the kart.
  const here = findSegment(state.track, player.dist);
  if (here.pad != null && Math.abs(player.offset - here.pad) < 0.34 &&
      player.boostTimer < 0.35 && player.speed > MAX_SPEED * 0.3) {
    player.boostTimer = 0.95;
    audio.sfx('boost');
    showMessage('BOOST PAD!', '', '#00f5d4', 0.9);
  }
  checkItemBoxPickup(state, player);
}

// Kart-vs-kart contact: shove apart, boosted/glowing karts bully,
// everyone else trades paint and a little speed.
function updateCollisions() {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dz = b.dist - a.dist;
      if (Math.abs(dz) > 360) continue;
      const dx = b.offset - a.offset;
      if (Math.abs(dx) > 0.36) continue;
      const push = (0.36 - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
      a.offset = clampOffset(a.offset - push);
      b.offset = clampOffset(b.offset + push);
      if (a.bumpCooldown > 0 || b.bumpCooldown > 0) continue;
      a.bumpCooldown = b.bumpCooldown = 0.55;
      const aStrong = a.boostTimer > 0 || a.glowTimer > 0;
      const bStrong = b.boostTimer > 0 || b.glowTimer > 0;
      if (a.glowTimer > 0 && b.glowTimer <= 0) spinOut(state, b, 'glow');
      else if (b.glowTimer > 0 && a.glowTimer <= 0) spinOut(state, a, 'glow');
      else {
        const slower = a.speed < b.speed ? a : b;
        const faster = slower === a ? b : a;
        if ((faster === a && aStrong) || (faster === b && bStrong)) slower.speed *= 0.62;
        else { a.speed *= 0.9; b.speed *= 0.9; }
      }
      if (a.isPlayer || b.isPlayer) {
        state.cameraShake = Math.max(state.cameraShake, 0.65);
        audio.sfx('bump');
      }
    }
  }
}

// Roulette settle, laps, finishes, live positions.
function updateRaceProgress(dt) {
  const trackLength = state.track.length;
  for (const kart of state.karts) {
    if (kart.roulette > 0) {
      kart.roulette -= dt;
      if (kart.roulette <= 0 && kart.rouletteItem) {
        giveItem(kart, kart.rouletteItem);
        if (kart.isPlayer) {
          audio.sfx('pickup');
          showMessage(kart.item === 'triple' ? 'TRIPLE PEPPER!' :
            kart.item === 'pepper' ? 'TURBO PEPPER!' :
            kart.item === 'oil' ? 'OIL SLICK!' :
            kart.item === 'gull' ? 'SEAGULL SEEKER!' : 'LIGHTHOUSE GLOW!',
            'SPACE to use', '#00f5d4', 1.5);
        }
      }
    }
    const lapNow = Math.floor(kart.dist / trackLength) + 1;
    if (lapNow > kart.lap && !kart.finished) {
      const lapTime = state.raceTime - kart.lapStart;
      kart.lastLap = lapTime;
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
      kart.lapStart = state.raceTime;
      kart.lap = lapNow;
      if (kart.isPlayer && lapNow <= TOTAL_LAPS) {
        if (lapNow === TOTAL_LAPS) {
          showMessage('FINAL LAP!', 'Bring it home!', '#ff5d73', 2.4);
          audio.sfx('finalLap');
        } else {
          showMessage(`LAP ${lapNow}`, `Last lap ${lapTime.toFixed(1)}s`, '#ffffff', 1.8);
          audio.sfx('lap');
        }
      }
    }
    if (!kart.finished && kart.dist >= TOTAL_LAPS * trackLength) {
      kart.finished = true;
      kart.finishTime = state.raceTime;
      kart.lap = TOTAL_LAPS;
      if (kart.isPlayer) finishRace();
    }
  }

  const ranked = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
  ranked.forEach((kart, i) => { kart.position = i + 1; });
  const pos = state.player.position;
  if (pos < state.lastPosition && state.raceTime > 4 && state.phase === 'race') {
    showMessage(`${ordinal(pos)}!`, pos === 1 ? 'You lead the harbour!' : '', '#2ee66b', 1.2);
  }
  state.lastPosition = pos;
}

function finishRace() {
  const trackLength = state.track.length;
  const rows = state.karts.map((kart) => {
    let time = kart.finishTime;
    if (time == null) {
      const remaining = TOTAL_LAPS * trackLength - kart.dist;
      time = state.raceTime + remaining / Math.max(kart.speed, MAX_SPEED * 0.55);
    }
    return { kart, time, finished: kart.finished };
  });
  rows.sort((a, b) => a.time - b.time);
  rows.forEach((row, i) => { row.place = i + 1; row.kart.position = i + 1; });
  state.results = rows;
  if (!state.resultsCounted) {
    state.resultsCounted = true;
    if (state.mode === 'cup') {
      for (const row of rows) state.cupPoints[row.kart.index] += CUP_POINTS[row.place - 1];
      state.cupStandings = state.karts
        .map((kart) => ({ kart, points: state.cupPoints[kart.index] }))
        .sort((a, b) => b.points - a.points);
    }
  }
  state.phase = 'results';
  const playerPlace = rows.find((r) => r.kart.isPlayer).place;
  audio.sfx('finish');
  if (playerPlace <= 3) {
    spawnConfetti(170);
    setTimeout(() => audio.sfx('trophy'), 500);
  }
  showMessage(playerPlace === 1 ? 'FINISH — 1st!' : `FINISH — ${ordinal(playerPlace)}`, '', '#ffe45e', 2.6);
}

// Turn queued item/collision events into sound and banners.
function drainEvents() {
  for (const ev of state.events) {
    const isPlayer = ev.kart && ev.kart.isPlayer;
    if (ev.type === 'pickup' && isPlayer) audio.sfx('click');
    else if (ev.type === 'boost' && isPlayer) audio.sfx('boost');
    else if (ev.type === 'oilDrop' && isPlayer) audio.sfx('oilDrop');
    else if (ev.type === 'gullLaunch') {
      if (isPlayer) { audio.sfx('gull'); showMessage('GULL AWAY!', `Hunting ${ev.target ? ev.target.name : '…'}`, '#ffffff', 1.4); }
      else if (ev.target && ev.target.isPlayer) { audio.sfx('gull'); showMessage('INCOMING GULL!', '', '#ff5d73', 1.4); }
    } else if (ev.type === 'spin') {
      if (isPlayer) {
        audio.sfx('spin');
        state.cameraShake = Math.max(state.cameraShake, 0.9);
        showMessage(ev.cause === 'gull' ? 'GULL STRIKE!' : ev.cause === 'oil' ? 'OIL SLICK!' : 'SPUN OUT!',
          '', '#ff5d73', 1.6);
      } else if (ev.kart.dist - state.player.dist < 9000 && ev.kart.dist > state.player.dist) {
        showMessage(`${ev.kart.name} SPUN!`, '', '#2ee66b', 1.2);
      }
    } else if (ev.type === 'glow' && isPlayer) audio.sfx('glow');
    else if (ev.type === 'glowBlock' && isPlayer) showMessage('GLOW BLOCKED IT!', '', '#ffd60a', 1.2);
  }
  state.events = [];
}

// --- Per-phase updates ---

function updateCountdown(dt) {
  const before = state.countdownT;
  state.countdownT -= dt;
  const thresholds = [3.6, 2.6, 1.6];
  thresholds.forEach((th, i) => {
    if (before > th && state.countdownT <= th && state.beepsPlayed <= i) {
      state.beepsPlayed = i + 1;
      audio.sfx('countBeep');
    }
  });
  if (inputAccel()) {
    if (state.accelHeldSince == null) state.accelHeldSince = state.countdownT;
  } else {
    state.accelHeldSince = null;
  }
  state.player.steerVis = lerp(state.player.steerVis, inputSteer(), dt * 7);
  if (state.countdownT <= 0) {
    state.phase = 'race';
    state.raceTime = 0;
    state.goFlashT = 0.95;
    audio.sfx('goBeep');
    const heldFor = state.accelHeldSince == null ? null : state.accelHeldSince - 0;
    if (inputAccel() && heldFor != null && heldFor <= 0.5) {
      state.player.boostTimer = 1.7;
      showMessage('ROCKET START!', '', '#2ee66b', 1.6);
      audio.sfx('boost');
    } else if (inputAccel() && heldFor != null && heldFor > 1.15) {
      state.player.stallTimer = 1.15;
      showMessage('ENGINE STALLED!', 'Too eager on the throttle…', '#ff5d73', 1.8);
      audio.sfx('stall');
      spawnDust();
    }
    for (const kart of state.karts) {
      if (kart.isPlayer) continue;
      kart.stallTimer = state.rng() * 0.38;
      if (state.rng() < 0.3) kart.boostTimer = 0.9;
      kart.lapStart = 0;
    }
    state.player.lapStart = 0;
  }
}

function updateRace(dt) {
  state.raceTime += dt;
  state.hintT = Math.max(0, state.hintT - dt);
  updatePlayer(dt);
  for (const kart of state.karts) if (!kart.isPlayer) updateRival(state, kart, dt);
  updateCollisions();
  updateHazards(state, dt);
  updateItemBoxes(state, dt);
  updateRaceProgress(dt);
  drainEvents();
}

function updateResultsCruise(dt) {
  // The field keeps circulating behind the results panel.
  updatePlayer(dt, true);
  for (const kart of state.karts) if (!kart.isPlayer) updateRival(state, kart, dt);
  updateHazards(state, dt);
  drainEvents();
  if (state.results.find((r) => r.kart.isPlayer)?.place <= 3 && Math.random() < dt * 0.7) {
    spawnConfetti(26);
  }
}

function update(dt) {
  state.time += dt;
  if (!state.shotMode) state.goFlashT = Math.max(0, state.goFlashT - dt);
  state.cameraShake = Math.max(0, state.cameraShake - dt * 2.6);
  updateParticles(dt);

  if (state.shotMode) {
    if (state.player.drifting) spawnDriftSparks(state.player);
    if (state.player.boostTimer > 0) spawnBoostFlames();
    if (state.phase === 'results' && Math.random() < dt * 2.2) spawnConfetti(20);
    return;
  }

  const playerSeg = findSegment(state.track, state.player.dist);
  const speed01 = clamp(state.player.speed / MAX_SPEED, 0, 1.45);
  state.skyOffset += playerSeg.curve * speed01 * dt * 0.85;
  const fovTarget = state.player.boostTimer > 0 ? 1 : speed01 > 0.96 ? 0.3 : 0;
  state.fovKick = lerp(state.fovKick, fovTarget, dt * 3.2);

  if (state.phase === 'countdown') updateCountdown(dt);
  else if (state.phase === 'race') updateRace(dt);
  else if (state.phase === 'results') updateResultsCruise(dt);
  else if (state.phase === 'title') state.skyOffset += dt * 0.05;

  // Engine voice.
  const revving = state.phase === 'countdown' && inputAccel();
  audio.setEngine(
    revving ? 0.62 + Math.sin(state.time * 31) * 0.05 : speed01,
    state.phase === 'race' || state.phase === 'countdown' || state.phase === 'results',
    state.player.drifting,
  );
}

function render() {
  renderScene(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state);
  else if (state.phase === 'countdown') { drawHud(ctx, state); drawCountdown(ctx, state); }
  else if (state.phase === 'race') { drawHud(ctx, state); drawGoFlash(ctx, state); }
  else if (state.phase === 'pause') { drawHud(ctx, state); drawPause(ctx, state); }
  else if (state.phase === 'results') drawResults(ctx, state);
  if (state.helpOpen) drawHelp(ctx, state);
}

let lastFrame = performance.now();
function frame(now) {
  const dt = clamp((now - lastFrame) / 1000, 0.001, 1 / 30);
  lastFrame = now;
  if (state.phase !== 'pause' || state.shotMode) update(dt);
  else state.time += dt * 0; // frozen while paused
  render();
  requestAnimationFrame(frame);
}

// --- Actions shared by keyboard and mouse ---

function activateButton(id) {
  audio.ensure();
  audio.sfx('click');
  if (id.startsWith('track')) {
    state.selectedTrack = Number(id.slice(5));
    if (state.mode === 'cup') state.cupIndex = state.selectedTrack;
    setupGrid(state.selectedTrack);
  } else if (id === 'mode') {
    state.mode = state.mode === 'cup' ? 'single' : 'cup';
    if (state.mode === 'cup') {
      state.cupIndex = 0;
      state.selectedTrack = 0;
      state.cupPoints = new Array(8).fill(0);
      setupGrid(0);
    }
  } else if (id === 'difficulty') {
    state.difficulty = state.difficulty === DIFFICULTIES[0] ? DIFFICULTIES[1] : DIFFICULTIES[0];
  } else if (id === 'start') {
    if (state.mode === 'cup') {
      state.cupIndex = 0;
      state.selectedTrack = 0;
      state.cupPoints = new Array(8).fill(0);
    }
    startCountdown();
  } else if (id === 'help') {
    state.helpOpen = !state.helpOpen;
  } else if (id === 'resume') {
    state.phase = 'race';
  } else if (id === 'restart') {
    startCountdown();
  } else if (id === 'menu') {
    state.phase = 'title';
    state.helpOpen = false;
    setupGrid(state.selectedTrack);
  } else if (id === 'next') {
    state.cupIndex += 1;
    state.selectedTrack = state.cupIndex;
    startCountdown();
  } else if (id === 'again') {
    if (state.mode === 'cup') {
      state.cupIndex = 0;
      state.selectedTrack = 0;
      state.cupPoints = new Array(8).fill(0);
    }
    startCountdown();
  }
}

function currentButtons() {
  if (state.phase === 'title') return titleButtons(state);
  if (state.phase === 'pause') return pauseButtons();
  if (state.phase === 'results') return resultsButtons(state);
  return [];
}

function stageCoords(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * STAGE_W,
    y: ((event.clientY - rect.top) / rect.height) * STAGE_H,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const { x, y } = stageCoords(event);
  const hit = currentButtons().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  state.hoverId = hit ? hit.id : null;
  canvas.style.cursor = hit ? 'pointer' : 'default';
  if (mouseDown && state.phase === 'race') mouseSteer = x < STAGE_W / 2 ? -1 : 1;
});

canvas.addEventListener('pointerdown', (event) => {
  audio.ensure();
  audio.startMusic();
  const { x, y } = stageCoords(event);
  if (state.helpOpen) { state.helpOpen = false; return; }
  const hit = currentButtons().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (hit) { activateButton(hit.id); return; }
  if (state.phase === 'race') {
    const slot = state.itemSlotRect;
    if (slot && x >= slot.x && x <= slot.x + slot.w && y >= slot.y && y <= slot.y + slot.h) {
      useItem(state, state.player);
      drainEvents();
      return;
    }
    mouseDown = true;
    mouseSteer = x < STAGE_W / 2 ? -1 : 1;
  }
});
window.addEventListener('pointerup', () => { mouseDown = false; mouseSteer = 0; });

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  audio.ensure();
  audio.startMusic();
  if (event.repeat) { keys.add(event.code); return; }
  keys.add(event.code);
  if (event.code === 'KeyM') {
    state.muted = audio.toggleMute();
  } else if (event.code === 'KeyH') {
    state.helpOpen = !state.helpOpen;
  } else if (event.code === 'Escape' && state.helpOpen) {
    state.helpOpen = false;
  } else if ((event.code === 'KeyP' || event.code === 'Escape') &&
             (state.phase === 'race' || state.phase === 'countdown')) {
    state.phase = 'pause';
  } else if ((event.code === 'KeyP' || event.code === 'Escape') && state.phase === 'pause') {
    state.phase = 'race';
  } else if (event.code === 'KeyR' && (state.phase === 'race' || state.phase === 'pause' || state.phase === 'results')) {
    startCountdown();
  } else if ((event.code === 'Space' || event.code === 'KeyE') && state.phase === 'race') {
    useItem(state, state.player);
    drainEvents();
  } else if (state.phase === 'title') {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      state.selectedTrack = (state.selectedTrack + TRACKS.length - 1) % TRACKS.length;
      setupGrid(state.selectedTrack);
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      state.selectedTrack = (state.selectedTrack + 1) % TRACKS.length;
      setupGrid(state.selectedTrack);
    } else if (event.code === 'Enter' || event.code === 'Space') {
      activateButton('start');
    }
  } else if (state.phase === 'results' && event.code === 'Enter') {
    activateButton(state.mode === 'cup' && state.cupIndex < TRACKS.length - 1 ? 'next' : 'again');
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); mouseDown = false; mouseSteer = 0; });

// --- Screenshot poses: deterministic staged scenes, real renders ---

function placeRivals(playerDist, gaps) {
  // gaps: array of [deltaDist, offset] for rivals in karts order.
  let i = 0;
  for (const kart of state.karts) {
    if (kart.isPlayer) continue;
    const [delta, offset] = gaps[i % gaps.length];
    kart.dist = Math.max(0, playerDist + delta);
    kart.offset = offset;
    kart.speed = MAX_SPEED * 0.9;
    i += 1;
  }
}

function applyShotPose(shot) {
  state.shotMode = true;
  state.helpOpen = false;
  if (shot === 1) {
    // Cover: the full grid at GO, harbour dusk, gantry and grandstands.
    state.mode = 'single';
    state.selectedTrack = 0;
    setupGrid(0);
    state.phase = 'race';
    state.raceTime = 0;
    state.goFlashT = 0.88;
    state.hintT = 0;
    state.player.boostTimer = 1.6;
    state.player.speed = MAX_SPEED * 0.32;
    for (const kart of state.karts) if (!kart.isPlayer) kart.boostTimer = 1.2;
  } else if (shot === 2) {
    // Mid-race: lap 2, item crates ahead, gull in the slot, pack around.
    state.mode = 'single';
    state.selectedTrack = 0;
    setupGrid(0);
    state.phase = 'race';
    const track = state.track;
    let boxSeg = null;
    for (let i = Math.floor(track.segments.length * 0.30); i < track.segments.length; i++) {
      if (track.segments[i].boxes) { boxSeg = i; break; }
    }
    const dist = track.length + boxSeg * SEG_LEN - 2750;
    state.player.dist = dist;
    state.player.offset = 0.18;
    state.player.speed = MAX_SPEED * 0.94;
    state.player.lap = 2;
    state.player.bestLap = 19.8;
    giveItem(state.player, 'gull');
    placeRivals(dist, [[2150, -0.58], [1300, 0.60], [-650, -0.62], [-1500, 0.4],
      [-2600, -0.2], [-3900, 0.62], [-5200, 0.05]]);
    state.raceTime = 41.2;
    state.hintT = 0;
    updateRaceProgress(0);
    state.lastPosition = state.player.position;
    showMessage('LAP 2', 'Seagull ready — SPACE to launch', '#ffffff', 99);
  } else if (shot === 3) {
    // Drift: violet sparks on a Lighthouse Climb hairpin, minimap live.
    state.mode = 'single';
    state.selectedTrack = 1;
    setupGrid(1);
    state.phase = 'race';
    const track = state.track;
    let curveSeg = 120;
    for (let i = 60; i < track.segments.length - 60; i++) {
      if (Math.abs(track.segments[i].curve) > 4.4) { curveSeg = i; break; }
    }
    const dist = track.length + curveSeg * SEG_LEN;
    state.player.dist = dist;
    state.player.offset = -0.28;
    state.player.speed = MAX_SPEED * 0.97;
    state.player.lap = 2;
    state.player.bestLap = 21.4;
    state.player.drifting = true;
    state.player.driftDir = Math.sign(track.segments[curveSeg].curve) || 1;
    state.player.driftCharge = 1.62;
    state.player.steerVis = state.player.driftDir;
    giveItem(state.player, 'pepper');
    placeRivals(dist, [[1900, 0.3], [950, -0.55], [-800, 0.6], [-1900, -0.35],
      [-3200, 0.15], [-4700, -0.6], [-6100, -0.1]]);
    state.raceTime = 52.7;
    state.hintT = 0;
    state.fovKick = 0.35;
    for (let i = 0; i < 46; i++) spawnDriftSparks(state.player);
    updateRaceProgress(0);
    state.lastPosition = state.player.position;
  } else if (shot === 4) {
    // Finish: cup race 1 won, standings, trophy, confetti over the grid.
    state.mode = 'cup';
    state.cupIndex = 0;
    state.selectedTrack = 0;
    setupGrid(0);
    state.phase = 'results';
    state.raceTime = 57.6;
    state.player.bestLap = 18.9;
    state.player.finished = true;
    state.player.finishTime = 57.6;
    const order = [state.player, ...state.karts.filter((k) => !k.isPlayer)
      .sort((a, b) => b.def.skill - a.def.skill)];
    state.results = order.map((kart, i) => ({
      kart, place: i + 1, time: 57.6 + i * 1.35 + (i === 0 ? 0 : 0.8), finished: true,
    }));
    state.cupPoints = new Array(8).fill(0);
    for (const row of state.results) state.cupPoints[row.kart.index] += CUP_POINTS[row.place - 1];
    state.cupStandings = state.karts
      .map((kart) => ({ kart, points: state.cupPoints[kart.index] }))
      .sort((a, b) => b.points - a.points);
    state.resultsCounted = true;
    spawnConfetti(190);
  }
}

// --- Probe handle for automated playtests ---

window.__kart = {
  state,
  summary() {
    const p = state.player;
    return {
      phase: state.phase, mode: state.mode, track: state.track.def.id,
      raceTime: state.raceTime, countdownT: state.countdownT,
      player: {
        dist: Math.round(p.dist), offset: +p.offset.toFixed(3),
        speed: Math.round(p.speed), lap: p.lap, position: p.position,
        item: p.item, itemCount: p.itemCount, roulette: +p.roulette.toFixed(2),
        drifting: p.drifting, driftCharge: +p.driftCharge.toFixed(2),
        boostTimer: +p.boostTimer.toFixed(2), spinTimer: +p.spinTimer.toFixed(2),
        offroad: p.offroad, finished: p.finished, bestLap: p.bestLap,
      },
      rivals: state.karts.filter((k) => !k.isPlayer)
        .map((k) => ({ name: k.name, dist: Math.round(k.dist), position: k.position, finished: k.finished })),
      results: state.results.map((r) => ({ name: r.kart.name, place: r.place, time: +r.time.toFixed(1) })),
      trackLength: state.track.length,
    };
  },
  startRace(trackIndex = 0, mode = 'single') {
    state.mode = mode;
    state.selectedTrack = trackIndex;
    if (mode === 'cup') { state.cupIndex = 0; state.selectedTrack = 0; state.cupPoints = new Array(8).fill(0); }
    startCountdown();
  },
  giveItem(item) { giveItem(state.player, item); },
  useItem() { const ok = useItem(state, state.player); drainEvents(); return ok; },
  teleport(dist, offset = 0) {
    state.player.dist = dist;
    state.player.offset = offset;
  },
  setSpeed(speed) { state.player.speed = speed; },
};

// --- Boot ---

setupGrid(0);
const shotMatch = /#shot([1-4])/.exec(window.location.hash);
if (shotMatch) applyShotPose(Number(shotMatch[1]));
requestAnimationFrame(frame);
