// =====================================================================
//  White Ewok Mountain Caves — pure layout & tunnel math (no three.js).
//  4 caves on the west mountain range (facing east, +x) and 4 on the
//  east mountain range (facing west, -x): 8 caves total.
// =====================================================================

export const TUNNEL_LEN = 15.6;
export const TUNNEL_HALF_W = 1.38;    // walkable lateral half-width inside tunnel walls
export const CHEST_DEPTH = 13.8;      // metres inside entrance along tunnel axis
export const CHEST_PLINTH_R = 0.88;
export const CAVE_REWARD_PEARLS = 20;

/**
 * 8 mountain cave entrances seated at the foot of the west and east ranges.
 * `x, z` is the entrance threshold; `dirX` is the outward facing unit X (+1 east, -1 west);
 * `rot` is the Three.js Y-rotation mapping local +Z (outward) to world (dirX, 0, 0).
 */
export const EWOK_CAVE_SPECS = [
  // West mountain range (4 caves, facing east +x, tunnel goes west into the mountain)
  { id: 'ewok_w0', side: 'west', label: 'West Meadow Cave',    x: -694, z:  220, dirX:  1, rot:  Math.PI / 2 },
  { id: 'ewok_w1', side: 'west', label: 'West Canopy Cave',    x: -694, z: -110, dirX:  1, rot:  Math.PI / 2 },
  { id: 'ewok_w2', side: 'west', label: 'West Mudflat Cave',   x: -694, z: -340, dirX:  1, rot:  Math.PI / 2 },
  { id: 'ewok_w3', side: 'west', label: 'West Wasteland Cave', x: -694, z: -580, dirX:  1, rot:  Math.PI / 2 },

  // East mountain range (4 caves, facing west -x, tunnel goes east into the mountain)
  { id: 'ewok_e0', side: 'east', label: 'East Pasture Cave',   x:  694, z:  200, dirX: -1, rot: -Math.PI / 2 },
  { id: 'ewok_e1', side: 'east', label: 'East Gumwood Cave',   x:  694, z: -140, dirX: -1, rot: -Math.PI / 2 },
  { id: 'ewok_e2', side: 'east', label: 'East Outback Cave',   x:  694, z: -350, dirX: -1, rot: -Math.PI / 2 },
  { id: 'ewok_e3', side: 'east', label: 'East Ashfall Cave',   x:  694, z: -590, dirX: -1, rot: -Math.PI / 2 },
];

/**
 * Convert world (x, z) into cave-local coordinates:
 * - `depth`: 0 at entrance threshold, positive going INTO the tunnel (0 .. TUNNEL_LEN), negative outside
 * - `lat`: lateral offset across tunnel width (0 along centerline)
 */
export function caveLocal(cave, x, z) {
  const depth = (cave.x - x) * cave.dirX;
  const lat = (z - cave.z) * cave.dirX;
  return { depth, lat };
}

/** Convert cave-local (depth, lat) back to world {x, z}. */
export function caveWorld(cave, depth, lat = 0) {
  return {
    x: cave.x - depth * cave.dirX,
    z: cave.z + lat * cave.dirX,
  };
}

/** Find the cave whose tunnel or entrance threshold contains (x, z), or null. */
export function caveContaining(caves, x, z, padDepth = 0.6, padLat = 2.2) {
  if (!caves || !caves.length) return null;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    const depth = (c.x - x) * c.dirX;
    if (depth < -padDepth || depth > TUNNEL_LEN + 0.8) continue;
    const lat = (z - c.z) * c.dirX;
    if (Math.abs(lat) <= padLat) return c;
  }
  return null;
}

const SHELL_LAT = 4.97;
const SHELL_BACK = 16.8;
const SHELL_FRONT = -0.45;
const MOUTH_LAT = 1.52;
const IN_LAT = TUNNEL_HALF_W + 0.35;

function inTunnel(depth, lat) {
  return depth >= -0.15 && depth <= TUNNEL_LEN + 0.15 && Math.abs(lat) <= IN_LAT;
}

function inShell(depth, lat) {
  return depth >= SHELL_FRONT && depth <= SHELL_BACK && Math.abs(lat) <= SHELL_LAT;
}

function mouthCross(prevDepth, prevLat, depth, lat) {
  if (Math.abs(prevLat) > MOUTH_LAT + 0.15 && Math.abs(lat) > MOUTH_LAT) return false;
  if (Math.abs(lat) > MOUTH_LAT + 0.2 || Math.abs(prevLat) > MOUTH_LAT + 0.2) return false;
  const lo = Math.min(prevDepth, depth), hi = Math.max(prevDepth, depth);
  return lo <= 0.2 && hi >= -0.2;
}

function interiorClamp(c, depth, lat, rad, out) {
  if (depth < -0.2) return false;
  let d = depth;
  let l = lat;
  let hit = false;
  const maxLat = (d > 11.5 ? TUNNEL_HALF_W + 0.25 : TUNNEL_HALF_W) - Math.min(0.45, rad * 0.5);
  if (l < -maxLat) { l = -maxLat; hit = true; }
  else if (l > maxLat) { l = maxLat; hit = true; }
  const maxDepth = TUNNEL_LEN - 0.85 - Math.min(0.45, rad * 0.5);
  if (d > maxDepth) { d = maxDepth; hit = true; }
  const cd = d - CHEST_DEPTH;
  const cl = l;
  const dist = Math.hypot(cd, cl);
  const minDist = CHEST_PLINTH_R + Math.min(0.55, rad * 0.65);
  if (dist < minDist && d > 8) {
    const nx = dist > 1e-4 ? cd / dist : -1;
    const nz = dist > 1e-4 ? cl / dist : 0;
    d = CHEST_DEPTH + nx * minDist;
    l = nz * minDist;
    hit = true;
  }
  const w = caveWorld(c, d, l);
  out.x = w.x;
  out.z = w.z;
  if (hit) out.hit = true;
  return true;
}

function pushExterior(c, depth, lat, prevDepth, prevLat, out) {
  const sideSign = (prevLat != null && Math.abs(prevLat) > 0.15) ? Math.sign(prevLat) : Math.sign(lat || 1);
  const sideLat = sideSign * (SHELL_LAT + 0.08);
  const opts = [
    { d: depth, l: sideLat },
    { d: SHELL_BACK + 0.08, l: Math.max(-SHELL_LAT, Math.min(SHELL_LAT, lat)) },
  ];
  if (Math.abs(lat) > MOUTH_LAT) opts.push({ d: SHELL_FRONT - 0.12, l: lat });
  const pd = prevDepth == null ? depth : prevDepth;
  const pl = prevLat == null ? (lat || sideSign) : prevLat;
  let best = opts[0], bestS = Infinity;
  for (const o of opts) {
    const s = (o.d - pd) ** 2 + (o.l - pl) ** 2;
    if (s < bestS) { bestS = s; best = o; }
  }
  const w = caveWorld(c, best.d, best.l);
  out.x = w.x;
  out.z = w.z;
  out.hit = true;
}

/**
 * Smooth floor height override inside a cave tunnel and its entrance ramp.
 * Standing beside or behind the shell uses the ordinary ground.
 */
export function caveDeckAt(caves, x, z, terrainHeight) {
  if (!caves || !caves.length) return null;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    const depth = (c.x - x) * c.dirX;
    if (depth < -2.4 || depth > TUNNEL_LEN + 0.15) continue;
    const lat = (z - c.z) * c.dirX;
    if (Math.abs(lat) > TUNNEL_HALF_W + 0.28) continue;
    if (depth >= 0) return c.floorY;
    const t = Math.max(0, Math.min(1, (depth + 2.4) / 2.4));
    const s = t * t * (3 - 2 * t);
    const base = typeof terrainHeight === 'function' ? terrainHeight(x, z) : c.floorY;
    return base + (c.floorY - base) * s;
  }
  return null;
}

/**
 * Keep a walker inside the tunnel when they are already in it or crossing the mouth.
 * A move from outside into the solid shell is pushed back to the nearest side or the back.
 * A front-entrance approach is never pushed away. With no previous position, only the
 * walkable tunnel counts as inside (saved cave positions stay valid).
 */
export function resolveCaveWalls(caves, x, z, rad, out) {
  if (!caves || !caves.length) return false;
  const prevX = out.prevX, prevZ = out.prevZ;
  const hasPrev = Number.isFinite(prevX) && Number.isFinite(prevZ);
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    const depth = (c.x - x) * c.dirX;
    const lat = (z - c.z) * c.dirX;
    let prevDepth = null, prevLat = null;
    if (hasPrev) {
      prevDepth = (c.x - prevX) * c.dirX;
      prevLat = (prevZ - c.z) * c.dirX;
    }
    const nowIn = inTunnel(depth, lat);
    const wasIn = hasPrev && inTunnel(prevDepth, prevLat);
    const cross = hasPrev && mouthCross(prevDepth, prevLat, depth, lat);
    if (wasIn || cross || nowIn) return interiorClamp(c, depth, lat, rad, out);
    if (!inShell(depth, lat)) continue;
    const front = hasPrev && prevDepth < 0.15 && depth < 0.45
      && Math.abs(prevLat) <= MOUTH_LAT + 0.15 && Math.abs(lat) <= MOUTH_LAT
      && depth >= prevDepth - 0.05;
    if (front) return false;
    if (!hasPrev || !inTunnel(prevDepth, prevLat)) {
      pushExterior(c, depth, lat, prevDepth, prevLat, out);
      return false;
    }
  }
  return false;
}
