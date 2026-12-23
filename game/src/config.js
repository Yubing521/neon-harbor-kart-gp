// Neon Harbor Kart GP — shared constants, the racer roster, item
// definitions and small math helpers used by every other module.

export const STAGE_W = 1280;
export const STAGE_H = 720;

// Pseudo-3D road geometry. One segment is SEG_LEN world units long;
// the camera sits CAM_H above the road and looks CAM_DEPTH deep, so a
// point z units ahead projects with scale = CAM_DEPTH / z.
export const SEG_LEN = 200;
export const RUMBLE_SEGS = 3;          // segments per colour band
export const ROAD_W = 1900;            // half-width of the road, world units
export const CAM_H = 1180;
export const CAM_DEPTH = 0.86;
export const DRAW_SEGS = 110;          // segments drawn ahead of the player
export const FOG_DENSITY = 4.2;

export const MAX_SPEED = SEG_LEN * 58; // 11600 units/s, shown as ~152 km/h
export const BOOST_SPEED = MAX_SPEED * 1.42;
export const OFFROAD_SPEED = MAX_SPEED * 0.42;
export const ACCEL = MAX_SPEED / 4.2;
export const BRAKE = MAX_SPEED / 1.15;
export const DECEL = MAX_SPEED / 7;
export const TOTAL_LAPS = 3;
export const KART_COUNT = 8;
export const CENTRIFUGAL = 0.30;       // how hard curves throw you outward
export const STEER_RATE = 2.35;        // lateral road-widths per second

export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

// The eight harbour racers. The player is always the teal kart starting
// last on the grid; the seven rivals each have a skill (fraction of top
// speed they can hold) and a temperament for item use.
export const RACERS = [
  { name: 'YOU',    body: '#12c2b8', accent: '#ffe45e', helmet: '#ff5d73', skill: 1.00, aggression: 0.5 },
  { name: 'MARINA', body: '#ff5d73', accent: '#ffffff', helmet: '#ffd166', skill: 0.965, aggression: 0.8 },
  { name: 'CAPT. REYES', body: '#3a86ff', accent: '#ffe45e', helmet: '#ffffff', skill: 0.955, aggression: 0.6 },
  { name: 'PEPPER', body: '#ff8c42', accent: '#5b2a86', helmet: '#12c2b8', skill: 0.945, aggression: 0.9 },
  { name: 'GULLIVER', body: '#f4f1de', accent: '#e07a5f', helmet: '#3d405b', skill: 0.935, aggression: 0.5 },
  { name: 'NOCTURNE', body: '#7b2ff7', accent: '#00f5d4', helmet: '#f15bb5', skill: 0.95, aggression: 0.7 },
  { name: 'BARNACLE', body: '#2a9d8f', accent: '#e9c46a', helmet: '#264653', skill: 0.925, aggression: 0.4 },
  { name: 'SUNSET SAM', body: '#ef476f', accent: '#ffd166', helmet: '#118ab2', skill: 0.94, aggression: 0.65 },
];

// Original harbour items. `weight` rows are picked by race position in
// items.js: leaders mostly get peppers and oil, trailers get the gull
// and the lighthouse glow so comebacks stay possible.
export const ITEM_DEFS = {
  pepper: { name: 'Turbo Pepper', short: 'PEPPER', color: '#ff3b30',
            blurb: 'A dockside chilli with rocket manners. Boost!' },
  triple: { name: 'Triple Pepper', short: 'PEPPER ×3', color: '#ff7b00',
            blurb: 'Three peppers, three boosts. Pace yourself.' },
  oil:    { name: 'Oil Slick', short: 'OIL', color: '#3d405b',
            blurb: 'Drop it behind you. Someone will find it.' },
  gull:   { name: 'Seagull Seeker', short: 'GULL', color: '#f4f1de',
            blurb: 'A very determined gull hunts the kart ahead.' },
  glow:   { name: 'Lighthouse Glow', short: 'GLOW', color: '#ffd60a',
            blurb: 'Wrapped in beacon light: untouchable, and quick.' },
};

export const DIFFICULTIES = [
  { id: 'chill', name: 'Harbour Cruise', aiFactor: 0.965 },
  { id: 'pro',   name: 'Grand Prix',     aiFactor: 1.0 },
];

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }
export function overlap(x1, w1, x2, w2, pct = 1) {
  const half = pct / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
}

// Deterministic RNG so trackside dressing and shot poses are stable.
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function formatTime(seconds) {
  if (!isFinite(seconds) || seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

// Colour helpers for fog blending and shading.
const rgbCache = new Map();
export function hexRgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, c);
  }
  return c;
}
export function mixColor(hexA, hexB, t) {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = hexRgb(hexA), b = hexRgb(hexB);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}
export function shade(hex, f) {
  const c = hexRgb(hex);
  return `rgb(${Math.round(clamp(c[0] * f, 0, 255))},${Math.round(clamp(c[1] * f, 0, 255))},${Math.round(clamp(c[2] * f, 0, 255))})`;
}
