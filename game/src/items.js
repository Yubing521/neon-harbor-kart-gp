// Items: position-weighted rolls from item crates, using each item,
// and the live hazards they leave on the track (oil slicks dropped
// behind, seagulls hunting the kart ahead). Events are queued on the
// state for main.js to turn into sound and banners.

import { ITEM_DEFS, MAX_SPEED } from './config.js';
import { findSegment, wrapDist } from './road.js';

export { ITEM_DEFS };

// Comeback weighting: the further back you are, the stronger the roll.
const ROLL_TABLES = [
  // position 1-2: defend with oil, small boosts
  [['pepper', 42], ['oil', 40], ['gull', 10], ['glow', 3], ['triple', 5]],
  // position 3-5: a bit of everything
  [['pepper', 30], ['oil', 18], ['gull', 30], ['glow', 8], ['triple', 14]],
  // position 6-8: comeback kit
  [['pepper', 16], ['oil', 6], ['gull', 30], ['glow', 20], ['triple', 28]],
];

export function rollItem(position, rng = Math.random) {
  const table = ROLL_TABLES[position <= 2 ? 0 : position <= 5 ? 1 : 2];
  let total = 0;
  for (const [, w] of table) total += w;
  let pick = rng() * total;
  for (const [item, w] of table) {
    pick -= w;
    if (pick <= 0) return item;
  }
  return 'pepper';
}

export function giveItem(kart, item) {
  kart.item = item;
  kart.itemCount = item === 'triple' ? 3 : 1;
  kart.roulette = 0;
  kart.rouletteItem = null;
}

// Check the segment under a kart for an untaken item crate it overlaps.
// Starts the roulette spin; main.js settles it into a real item.
export function checkItemBoxPickup(state, kart) {
  if (kart.item || kart.roulette > 0 || kart.spinTimer > 0) return false;
  const seg = findSegment(state.track, kart.dist);
  if (!seg.boxes) return false;
  for (const box of seg.boxes) {
    if (!box.taken && Math.abs(kart.offset - box.offset) < 0.30) {
      box.taken = true;
      box.timer = 7; // respawn seconds
      kart.roulette = 0.85;
      kart.rouletteItem = rollItem(kart.position, state.rng);
      state.events.push({ type: 'pickup', kart });
      return true;
    }
  }
  return false;
}

export function updateItemBoxes(state, dt) {
  for (const seg of state.track.segments) {
    if (!seg.boxes) continue;
    for (const box of seg.boxes) {
      if (box.taken) {
        box.timer -= dt;
        if (box.timer <= 0) box.taken = false;
      }
    }
  }
}

// Fire the held item. Returns true if something was used.
export function useItem(state, kart) {
  if (!kart.item || kart.spinTimer > 0 || kart.roulette > 0) return false;
  const item = kart.item;
  if (item === 'pepper' || item === 'triple') {
    kart.boostTimer = Math.max(kart.boostTimer, 2.1);
    kart.itemCount -= 1;
    if (kart.itemCount <= 0) kart.item = null;
    state.events.push({ type: 'boost', kart, item });
  } else if (item === 'oil') {
    state.oils.push({
      dist: kart.dist - 700, offset: kart.offset, owner: kart, age: 0, life: 26,
    });
    kart.item = null; kart.itemCount = 0;
    state.events.push({ type: 'oilDrop', kart });
  } else if (item === 'gull') {
    const target = kartAheadOf(state, kart);
    state.gulls.push({
      dist: kart.dist + 500, offset: kart.offset, owner: kart,
      target, age: 0, speed: MAX_SPEED * 1.55,
    });
    kart.item = null; kart.itemCount = 0;
    state.events.push({ type: 'gullLaunch', kart, target });
  } else if (item === 'glow') {
    kart.glowTimer = 6.5;
    kart.boostTimer = Math.max(kart.boostTimer, 1.2);
    kart.item = null; kart.itemCount = 0;
    state.events.push({ type: 'glow', kart });
  }
  return true;
}

export function kartAheadOf(state, kart) {
  let best = null, bestGap = Infinity;
  for (const other of state.karts) {
    if (other === kart || other.finished) continue;
    const gap = other.dist - kart.dist;
    if (gap > 0 && gap < bestGap) { bestGap = gap; best = other; }
  }
  return best;
}

// Spin a kart out exactly once: no chain-stuns while already spinning,
// and lighthouse glow shrugs hits off entirely.
export function spinOut(state, kart, cause) {
  if (kart.spinTimer > 0) return false;
  if (kart.glowTimer > 0) {
    state.events.push({ type: 'glowBlock', kart, cause });
    return false;
  }
  kart.spinTimer = 1.35;
  kart.drifting = false;
  kart.driftCharge = 0;
  state.events.push({ type: 'spin', kart, cause });
  return true;
}

// Advance oil slicks and hunting gulls; apply hits.
export function updateHazards(state, dt) {
  const trackLength = state.track.length;
  for (let i = state.oils.length - 1; i >= 0; i--) {
    const oil = state.oils[i];
    oil.age += dt;
    if (oil.age > oil.life) { state.oils.splice(i, 1); continue; }
    if (oil.age < 0.8) continue; // grace for the dropper to clear it
    for (const kart of state.karts) {
      if (kart.finished) continue;
      const gap = Math.abs(wrapDelta(kart.dist - oil.dist, trackLength));
      if (gap < 320 && Math.abs(kart.offset - oil.offset) < 0.30) {
        if (spinOut(state, kart, 'oil')) state.oils.splice(i, 1);
        break;
      }
    }
  }
  for (let i = state.gulls.length - 1; i >= 0; i--) {
    const gull = state.gulls[i];
    gull.age += dt;
    const target = gull.target;
    if (!target || target.finished || gull.age > 9) { state.gulls.splice(i, 1); continue; }
    // Home in: chase the target's distance and lane, capped turn rate.
    const desiredSpeed = Math.max(gull.speed, target.speed + MAX_SPEED * 0.35);
    gull.dist += desiredSpeed * dt;
    const laneDelta = target.offset - gull.offset;
    gull.offset += Math.sign(laneDelta) * Math.min(Math.abs(laneDelta), dt * 1.6);
    if (gull.dist >= target.dist - 200 && Math.abs(gull.offset - target.offset) < 0.45) {
      spinOut(state, target, 'gull');
      state.events.push({ type: 'gullHit', kart: target, owner: gull.owner });
      state.gulls.splice(i, 1);
    } else if (gull.dist > target.dist + 4000) {
      state.gulls.splice(i, 1); // overshot; the gull gives up
    }
  }
}

// Signed shortest delta around the loop, for hazard proximity.
export function wrapDelta(delta, trackLength) {
  let d = wrapDist(delta, trackLength);
  if (d > trackLength / 2) d -= trackLength;
  return d;
}
