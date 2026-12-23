// Road maths: finding the segment under a kart, projecting world
// points to the screen for the pseudo-3D renderer, and the small
// geometry helpers the physics and AI share.

import { SEG_LEN, ROAD_W, CAM_H, CAM_DEPTH, STAGE_W, STAGE_H, clamp, lerp } from './config.js';

export function wrapDist(dist, trackLength) {
  return ((dist % trackLength) + trackLength) % trackLength;
}

export function findSegment(track, dist) {
  const z = wrapDist(dist, track.length);
  return track.segments[Math.floor(z / SEG_LEN) % track.segments.length];
}

export function segmentPercent(dist) {
  return (wrapDist(dist, SEG_LEN * 100000) % SEG_LEN) / SEG_LEN;
}

// Road height under a kart, interpolated between segment ends so hills
// feel smooth rather than stepped.
export function roadHeightAt(track, dist) {
  const seg = findSegment(track, dist);
  const pct = ((wrapDist(dist, track.length) % SEG_LEN) / SEG_LEN);
  return lerp(seg.y1, seg.y2, pct);
}

export function curveAt(track, dist) {
  return findSegment(track, dist).curve;
}

// Average curve a little ahead — the AI and the drift model both peek
// down the road instead of reacting to the segment under their wheels.
export function curveAhead(track, dist, aheadUnits) {
  const a = curveAt(track, dist + aheadUnits * 0.4);
  const b = curveAt(track, dist + aheadUnits);
  return (a + b) / 2;
}

// Project one world point. camX/camY/camZ are the camera position in
// world units; the result lands on `out` as screen x/y, half road width
// and the perspective scale sprite drawing multiplies by.
export function projectPoint(out, worldX, worldY, worldZ, camX, camY, camZ, depth) {
  const dz = Math.max(1, worldZ - camZ);
  out.scale = depth / dz;
  out.x = Math.round(STAGE_W / 2 + (out.scale * (worldX - camX) * STAGE_W) / 2);
  out.y = Math.round(STAGE_H / 2 - (out.scale * (worldY - camY) * STAGE_H) / 2);
  out.w = Math.round((out.scale * ROAD_W * STAGE_W) / 2);
  out.camZ = dz;
  return out;
}

// Where the camera sits for a given player distance and lateral offset.
// The camera trails CAM_DEPTH*CAM_H behind the kart so the player's own
// kart can be drawn large at the bottom of the frame.
export function cameraFor(playerDist, playerOffset) {
  return {
    x: playerOffset * ROAD_W,
    z: playerDist - CAM_DEPTH * CAM_H,
  };
}

// Screen placement for a kart or hazard standing on the road at `dist`
// with lateral `offset`, using the already-projected segment corners.
// Returns null when the segment was not projected this frame.
export function roadScreenPos(track, dist, offset) {
  const seg = findSegment(track, dist);
  if (!seg.p1 || !seg.p2) return null;
  const pct = ((wrapDist(dist, track.length) % SEG_LEN) / SEG_LEN);
  const scale = lerp(seg.p1.scale, seg.p2.scale, pct);
  const x = lerp(seg.p1.x, seg.p2.x, pct) + (scale * offset * ROAD_W * STAGE_W) / 2;
  const y = lerp(seg.p1.y, seg.p2.y, pct);
  return { x, y, scale, seg };
}

// Is a lateral offset on the tarmac (or on a shortcut apron) here?
export function onRoadSurface(seg, offset) {
  if (Math.abs(offset) <= 1.02) return true;
  if (seg.shortcut !== 0 && Math.sign(offset) === seg.shortcut && Math.abs(offset) <= 1.85) return true;
  return false;
}

export function exponentialFog(distance01, density) {
  return 1 - Math.pow(Math.E, -(distance01 * distance01 * density));
}

export function speedToKmh(speed, maxSpeed) {
  return Math.round((speed / maxSpeed) * 152);
}

export function clampOffset(offset) {
  return clamp(offset, -2.35, 2.35);
}
