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

/**
 * Smooth floor height override inside a cave tunnel and its entrance ramp.
 * Returns null outside the cave's entrance apron so normal terrain applies.
 */
export function caveDeckAt(caves, x, z, terrainHeight) {
  if (!caves || !caves.length) return null;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    const depth = (c.x - x) * c.dirX;
    if (depth < -2.4 || depth > TUNNEL_LEN + 0.6) continue;
    const lat = Math.abs(z - c.z);
    if (lat > 2.15) continue;
    if (depth >= 0) return c.floorY;
    // Smooth ramp over the 2.4 m outside the threshold from terrain to stone floor
    const t = Math.max(0, Math.min(1, (depth + 2.4) / 2.4));
    const s = t * t * (3 - 2 * t);
    const base = typeof terrainHeight === 'function' ? terrainHeight(x, z) : c.floorY;
    return base + (c.floorY - base) * s;
  }
  return null;
}

/**
 * Keep an entity cleanly inside tunnel side walls, back wall, and around the chest plinth
 * when it is inside a cave tunnel. Also returns `inCave: true` so world bounds allow it.
 */
export function resolveCaveWalls(caves, x, z, rad, out) {
  if (!caves || !caves.length) return false;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    const depth = (c.x - x) * c.dirX;
    const lat = (z - c.z) * c.dirX;
    if (depth < -0.35 || depth > TUNNEL_LEN + 2.0) continue;
    if (Math.abs(lat) > 2.8) continue;

    // Inside tunnel corridor: clamp lateral width and back wall
    let d = depth;
    let l = lat;
    let hit = false;
    // Slightly wider chamber around the chest (depth > 11.5)
    const maxLat = (d > 11.5 ? TUNNEL_HALF_W + 0.25 : TUNNEL_HALF_W) - Math.min(0.45, rad * 0.5);
    if (l < -maxLat) { l = -maxLat; hit = true; }
    else if (l > maxLat) { l = maxLat; hit = true; }
    const maxDepth = TUNNEL_LEN - 0.85 - Math.min(0.45, rad * 0.5);
    if (d > maxDepth) { d = maxDepth; hit = true; }

    // Chest plinth circle at (depth = CHEST_DEPTH, lat = 0)
    const cd = d - CHEST_DEPTH;
    const cl = l;
    const dist = Math.hypot(cd, cl);
    const minDist = CHEST_PLINTH_R + Math.min(0.55, rad * 0.65);
    if (dist < minDist) {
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
  return false;
}
