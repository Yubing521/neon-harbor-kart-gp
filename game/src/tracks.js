// The three harbour circuits and the segment builder that turns a list
// of [enter, hold, leave, curve, hill] sections into a drivable road:
// curves ease in and out, hills rise and fall, and each segment gets
// its trackside dressing, item-box rows, boost pads and shortcut zone.

import { SEG_LEN, RUMBLE_SEGS, easeInOut, makeRng } from './config.js';

export const TRACKS = [
  {
    id: 'harbor-loop',
    name: 'Harbor Loop',
    sub: 'Race 1 · the evening promenade',
    desc: 'Sweeping bends past the fish market. Brave? Take the dock-plank shortcut.',
    seed: 1207,
    palette: {
      skyTop: '#2b1055', skyMid: '#7597de', skyBot: '#ff9a76', sun: '#ffd166',
      horizon: '#e88ca0', water: '#1d3557', skylineFar: '#3d2c5e', skylineNear: '#241640',
      groundA: '#175e63', groundB: '#14555a', roadA: '#3c4457', roadB: '#363e50',
      rumbleA: '#ff5d73', rumbleB: '#f4f1de', lane: '#ffe45e',
    },
    // [enter, hold, leave, curve, hill] — hills must sum back to zero.
    sections: [
      [30, 30, 30, 0, 0], [28, 34, 28, 2.2, 600], [24, 24, 24, 0, -600],
      [26, 40, 26, -3.4, 0], [20, 20, 20, 0, 900], [24, 30, 24, 4.2, -900],
      [30, 30, 30, 1.4, 0], [22, 26, 22, -4.6, 500], [26, 26, 26, 0, -500],
      [28, 36, 28, 3.0, 0], [24, 24, 24, -2.0, 700], [30, 34, 30, 0, -700],
    ],
    shortcut: { from: 0.46, to: 0.545, side: -1, label: 'DOCK SHORTCUT' },
    lighthouseAt: 0.72,
  },
  {
    id: 'lighthouse-climb',
    name: 'Lighthouse Climb',
    sub: 'Race 2 · up the headland, down the switchbacks',
    desc: 'Night hairpins up to the beacon. Cut the shingle spit on the descent.',
    seed: 4471,
    palette: {
      skyTop: '#050816', skyMid: '#1b2a6b', skyBot: '#4a6fa5', sun: '#f4f1de',
      horizon: '#39507e', water: '#0b1d3a', skylineFar: '#141c3f', skylineNear: '#0a0f28',
      groundA: '#14453d', groundB: '#113d36', roadA: '#333a4d', roadB: '#2e3547',
      rumbleA: '#00c2d1', rumbleB: '#f4f1de', lane: '#a8dadc',
    },
    sections: [
      [26, 26, 26, 0, 1200], [24, 30, 24, 3.2, 1400], [20, 20, 20, -2.4, 1200],
      [22, 34, 22, 5.0, 800], [26, 26, 26, 0, 600], [20, 28, 20, -5.4, -1600],
      [22, 22, 22, 4.4, -1400], [26, 30, 26, -3.0, -1200], [24, 24, 24, 0, -1000],
      [28, 36, 28, 2.6, 0], [24, 28, 24, -4.0, 0], [30, 30, 30, 0, 0],
    ],
    shortcut: { from: 0.60, to: 0.685, side: -1, label: 'SHINGLE CUT' },
    lighthouseAt: 0.40,
  },
  {
    id: 'container-yard',
    name: 'Container Yard',
    sub: 'Race 3 · the dockworkers’ midnight circuit',
    desc: 'Chicanes between container stacks. Thread the warehouse lane to skip the S.',
    seed: 9021,
    palette: {
      skyTop: '#3a0ca3', skyMid: '#b5179e', skyBot: '#ff8500', sun: '#ffe45e',
      horizon: '#d96c85', water: '#22223b', skylineFar: '#4a1942', skylineNear: '#2b0f2e',
      groundA: '#5c4a3a', groundB: '#544233', roadA: '#41414f', roadB: '#3a3a48',
      rumbleA: '#ffd60a', rumbleB: '#22223b', lane: '#ffffff',
    },
    sections: [
      [24, 24, 24, 0, 0], [18, 22, 18, -4.8, 0], [18, 22, 18, 4.8, 400],
      [22, 26, 22, 0, -400], [20, 30, 20, -3.6, 0], [16, 20, 16, 5.6, 600],
      [20, 20, 20, 0, -600], [24, 32, 24, 3.4, 0], [18, 24, 18, -5.2, 500],
      [22, 26, 22, 2.2, -500], [26, 30, 26, 0, 0], [24, 28, 24, -2.8, 0],
    ],
    shortcut: { from: 0.30, to: 0.385, side: 1, label: 'WAREHOUSE LANE' },
    lighthouseAt: 0.85,
  },
];

const BILLBOARDS = [
  ['NEON HARBOR GP', '#ff5d73'], ['TURBO PEPPER!', '#ff3b30'],
  ['FRESH CATCH →', '#00c2d1'], ['MIND THE GULLS', '#ffd60a'],
  ['DRIFT = BOOST', '#7b2ff7'], ['HARBOR FUEL CO.', '#2a9d8f'],
  ['SAIL & SONS', '#3a86ff'], ['PIER 9 DINER', '#ff8c42'],
];
const CONTAINER_COLORS = ['#e63946', '#457b9d', '#2a9d8f', '#e9c46a', '#7b2ff7', '#ff8c42'];

function addSegment(segments, curve, y1, y2) {
  const n = segments.length;
  segments.push({
    index: n, curve, y1, y2,
    band: Math.floor(n / RUMBLE_SEGS) % 2,
    sprites: [], boxes: null, pad: null, shortcut: 0, startLine: false,
  });
}

function addRoad(segments, enter, hold, leave, curve, hill, state) {
  const startY = state.y;
  const endY = startY + hill;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    const y1 = easeInOut(startY, endY, n / total);
    const y2 = easeInOut(startY, endY, (n + 1) / total);
    addSegment(segments, easeInOut(0, curve, n / enter), y1, y2);
  }
  for (let n = 0; n < hold; n++) {
    const y1 = easeInOut(startY, endY, (enter + n) / total);
    const y2 = easeInOut(startY, endY, (enter + n + 1) / total);
    addSegment(segments, curve, y1, y2);
  }
  for (let n = 0; n < leave; n++) {
    const y1 = easeInOut(startY, endY, (enter + hold + n) / total);
    const y2 = easeInOut(startY, endY, (enter + hold + n + 1) / total);
    addSegment(segments, easeInOut(curve, 0, n / leave), y1, y2);
  }
  state.y = endY;
}

// Dress the finished road: lamps, billboards, crates, containers, ships,
// curve warning signs, the start gantry and grandstands, item-box rows,
// boost pads and the shortcut apron.
function dressTrack(segments, def) {
  const rng = makeRng(def.seed);
  const N = segments.length;
  const sc = def.shortcut;
  const scFrom = Math.floor(N * sc.from), scTo = Math.floor(N * sc.to);

  for (let i = 0; i < N; i++) {
    const seg = segments[i];
    if (i >= scFrom && i <= scTo) seg.shortcut = sc.side;

    if (i % 7 === 0 && i > 12 && i < N - 12) seg.sprites.push({ type: 'lamp', offset: (i % 14 === 0 ? -1 : 1) * 1.42 });
    if (i % 31 === 12 && i > 46 && i < N - 46) {
      const b = BILLBOARDS[Math.floor(rng() * BILLBOARDS.length)];
      seg.sprites.push({ type: 'billboard', offset: (rng() < 0.5 ? -1 : 1) * 2.15, text: b[0], color: b[1] });
    }
    if (i % 17 === 5 && i > 30) seg.sprites.push({ type: 'crates', offset: (rng() < 0.5 ? -1 : 1) * (1.75 + rng() * 0.5), seed: rng() });
    if (i % 23 === 9 && i > 30) {
      seg.sprites.push({
        type: 'containers', offset: (rng() < 0.5 ? -1 : 1) * (2.6 + rng() * 0.9),
        color: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)],
        color2: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)],
        stack: 2 + Math.floor(rng() * 2),
      });
    }
    if (i % 47 === 20) seg.sprites.push({ type: 'ship', offset: (rng() < 0.5 ? -1 : 1) * 4.4, seed: rng() });
    if (i % 13 === 6) seg.sprites.push({ type: 'buoy', offset: (i % 26 === 6 ? -1 : 1) * 1.55, seed: rng() });
    if (Math.abs(seg.curve) > 3.6 && i % 9 === 0) {
      seg.sprites.push({ type: 'sign', offset: Math.sign(seg.curve) * 1.5, dir: Math.sign(seg.curve) });
    }
    // Item-box rows: three floating crates across the road.
    if (i > 40 && i % 58 === 30) {
      seg.boxes = [-0.58, 0, 0.58].map((offset) => ({ offset, taken: false, timer: 0 }));
    }
    // Boost pads on straights, alternating lanes — the racing line pays.
    if (i > 40 && Math.abs(seg.curve) < 0.6 && i % 74 === 44) {
      seg.pad = (Math.floor(i / 74) % 2 === 0 ? -0.45 : 0.45);
    }
  }

  // Start/finish furniture.
  segments[0].startLine = true;
  segments[1].startLine = true;
  segments[18].sprites.push({ type: 'gantry', offset: 0, text: 'NEON HARBOR GP' });
  for (const i of [30, 44, N - 44, N - 30]) {
    segments[i].sprites.push({ type: 'grandstand', offset: -3.7, seed: rng() });
    segments[i].sprites.push({ type: 'grandstand', offset: 3.7, seed: rng() });
  }
  const lh = Math.floor(N * def.lighthouseAt);
  segments[lh].sprites.push({ type: 'lighthouse', offset: -3.4 });
  segments[scFrom - 4].sprites.push({
    type: 'billboard', offset: sc.side * 2.0, text: sc.label + (sc.side < 0 ? ' ←' : ' →'), color: '#00f5d4',
  });
  return { scFrom, scTo };
}

// Build a track definition into { def, segments, length, outline }.
// The outline integrates heading from curve so the minimap roughly
// matches the circuit shape.
export function buildTrack(def) {
  const segments = [];
  const state = { y: 0 };
  for (const [enter, hold, leave, curve, hill] of def.sections) {
    addRoad(segments, enter, hold, leave, curve, hill, state);
  }
  // Flatten any residual height so the loop joins seamlessly.
  const drift = state.y;
  if (Math.abs(drift) > 1) {
    segments.forEach((seg, i) => {
      const t = i / segments.length;
      seg.y1 -= drift * t;
      seg.y2 -= drift * (i + 1) / segments.length;
    });
  }
  dressTrack(segments, def);

  // Integrate heading from curve, distributing a correction so the
  // outline closes into a loop the way a real circuit map would.
  const curveScale = 0.0042;
  let rawTotal = 0;
  for (const seg of segments) rawTotal += seg.curve * curveScale;
  const correction = (Math.PI * 2 - rawTotal) / segments.length;
  let heading = -Math.PI / 2, x = 0, y = 0;
  const outline = [];
  for (let i = 0; i < segments.length; i++) {
    heading += segments[i].curve * curveScale + correction;
    x += Math.cos(heading);
    y += Math.sin(heading);
    if (i % 4 === 0) outline.push({ x, y, seg: i });
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of outline) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  for (const p of outline) {
    p.nx = 0.5 + (p.x - cx) / span;
    p.ny = 0.5 + (p.y - cy) / span;
  }

  return { def, segments, length: segments.length * SEG_LEN, outline };
}

export function resetItemBoxes(track) {
  for (const seg of track.segments) {
    if (seg.boxes) for (const box of seg.boxes) { box.taken = false; box.timer = 0; }
  }
}
