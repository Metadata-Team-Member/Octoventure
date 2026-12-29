// =====================================================================
//  Sea Crystal Caves — pure coordinates, bent-tunnel & grotto math,
//  collision & floor-height queries (zero Three.js, unit-testable).
//  Mirrors tools/blender/sea_crystal_cave.py exactly.
// =====================================================================

export const STRAIGHT_LEN = 18.0;
export const BEND_RADIUS  = 18.0;
export const BEND_ANGLE   = Math.PI / 3;       // 60 deg bend -> zero sightline from grotto to ocean
export const BEND_LEN     = BEND_RADIUS * BEND_ANGLE;
export const NECK_LEN     = 8.0;
export const TUNNEL_END_S = STRAIGHT_LEN + BEND_LEN + NECK_LEN;
export const GROTTO_RX    = 14.5;
export const GROTTO_RZ    = 12.5;
export const GROTTO_CEIL  = 10.2;
export const FLOOR_Y      = -2.6;
export const LAG_FLOOR_Y  = -2.2;
export const PLINTH_Y     = 0.55;
export const PLINTH_R     = 3.1;
export const TUNNEL_HALF_W = 3.35;             // safe walkable/swimmable half-width inside tunnel walls
export const PAST_BEND_S   = STRAIGHT_LEN + BEND_LEN * 0.72; // past 43 deg: zero sightline to outside

export const SEA_CAVE_SPECS = [
  {
    id: 'sea_west',
    name: 'Western Crystal Grotto',
    side: 'west',
    x: -730,
    z: 560,
    dirX: -1,             // inward into western cliff (-X), ocean is +X
    rot: Math.PI / 2,     // local +Z -> world +X (ocean), local -Z -> world -X (cliff)
    rewardId: 'grotto_crystal',
    rewardKind: 'item',
    rewardName: 'Grotto Crystal',
    rewardDesc: 'A glowing sea-cave crystal from the Western Grotto. Pearls cannot buy one.',
  },
  {
    id: 'sea_east',
    name: 'Eastern Crystal Grotto',
    side: 'east',
    x: 730,
    z: 600,
    dirX: 1,              // inward into eastern cliff (+X), ocean is -X
    rot: -Math.PI / 2,    // local +Z -> world -X (ocean), local -Z -> world +X (cliff)
    rewardId: 'crystal_charm',
    rewardKind: 'charm',
    rewardName: 'Crystal Charm',
    rewardDesc: 'A shimmering sea-crystal charm from the Eastern Grotto. Wear it in your Satchel!',
  },
];

/** Path frame at arc-length s >= 0 in cave local space (same formula as sea_crystal_cave.py). */
export function pathFrame(s) {
  if (s <= STRAIGHT_LEN) {
    return { x: 0, z: -s, tx: 0, tz: -1, nx: 1, nz: 0 };
  }
  if (s <= STRAIGHT_LEN + BEND_LEN) {
    const a = (s - STRAIGHT_LEN) / BEND_RADIUS;
    const ca = Math.cos(a), sa = Math.sin(a);
    return {
      x: BEND_RADIUS * (1 - ca),
      z: -STRAIGHT_LEN - BEND_RADIUS * sa,
      tx: sa, tz: -ca,
      nx: ca, nz: sa,
    };
  }
  const rem = s - STRAIGHT_LEN - BEND_LEN;
  const ca = Math.cos(BEND_ANGLE), sa = Math.sin(BEND_ANGLE);
  const bx = BEND_RADIUS * (1 - ca);
  const bz = -STRAIGHT_LEN - BEND_RADIUS * sa;
  return {
    x: bx + rem * sa,
    z: bz - rem * ca,
    tx: sa, tz: -ca,
    nx: ca, nz: sa,
  };
}

export const GROTTO_CENTER = (() => {
  const f = pathFrame(TUNNEL_END_S + GROTTO_RZ * 0.88);
  return {
    x: f.x, z: f.z, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz,
    plinthX: f.x + f.tx * 1.2,
    plinthZ: f.z + f.tz * 1.2,
  };
})();

/** World (wx, wz) -> cave local (lx, lz). Local +Z is oceanward, -Z is inward into cliff. */
export function seaCaveLocal(cave, wx, wz) {
  const dx = wx - cave.x;
  const dz = wz - cave.z;
  // For rot = +pi/2 (west, dirX=-1): world (+1,0) = local (0,+1); world (0,-1) = local (+1,0)
  // For rot = -pi/2 (east, dirX=+1): world (-1,0) = local (0,+1); world (0,+1) = local (+1,0)
  return {
    lx: dz * cave.dirX,
    lz: -dx * cave.dirX,
  };
}

/** Cave local (lx, lz) -> world (x, z). */
export function seaCaveWorld(cave, lx, lz) {
  return {
    x: cave.x - lz * cave.dirX,
    z: cave.z + lx * cave.dirX,
  };
}

/** World coordinates of the cave's central reward plinth. */
export function seaCavePlinthWorld(cave) {
  return seaCaveWorld(cave, GROTTO_CENTER.plinthX, GROTTO_CENTER.plinthZ);
}

/** Project local (lx, lz) onto the bent tunnel centreline, returning closest { s, lat, frame }. */
export function projectToTunnel(lx, lz) {
  // Region 1: straight throat (lz >= -STRAIGHT_LEN)
  let bestS = Math.max(-4, Math.min(STRAIGHT_LEN, -lz));
  let bestF = pathFrame(Math.max(0, bestS));
  if (bestS < 0) bestF = { x: 0, z: -bestS, tx: 0, tz: -1, nx: 1, nz: 0 };
  let bestD2 = (lx - bestF.x) ** 2 + (lz - bestF.z) ** 2;

  // Region 2: circular bend around (BEND_RADIUS, -STRAIGHT_LEN)
  const ox = BEND_RADIUS - lx;
  const oz = -STRAIGHT_LEN - lz;
  const ang = Math.atan2(oz, ox);
  if (ang >= -0.25 && ang <= BEND_ANGLE + 0.25) {
    const clampedA = Math.max(0, Math.min(BEND_ANGLE, ang));
    const s2 = STRAIGHT_LEN + clampedA * BEND_RADIUS;
    const f2 = pathFrame(s2);
    const d2 = (lx - f2.x) ** 2 + (lz - f2.z) ** 2;
    if (d2 < bestD2) { bestD2 = d2; bestS = s2; bestF = f2; }
  }

  // Region 3: straight neck into grotto
  const ca = Math.cos(BEND_ANGLE), sa = Math.sin(BEND_ANGLE);
  const bx = BEND_RADIUS * (1 - ca), bz = -STRAIGHT_LEN - BEND_RADIUS * sa;
  const rem = (lx - bx) * sa + (lz - bz) * (-ca);
  const clampedR = Math.max(0, Math.min(NECK_LEN + 4, rem));
  const s3 = STRAIGHT_LEN + BEND_LEN + clampedR;
  const f3 = pathFrame(s3);
  const d3 = (lx - f3.x) ** 2 + (lz - f3.z) ** 2;
  if (d3 < bestD2) { bestD2 = d3; bestS = s3; bestF = f3; }

  const lat = (lx - bestF.x) * bestF.nx + (lz - bestF.z) * bestF.nz;
  return { s: bestS, lat, frame: bestF, dist: Math.sqrt(bestD2) };
}

/** Smooth floor height inside grotto/plinth for local (lx, lz). */
export function localFloorY(lx, lz, proj) {
  const pd = Math.hypot(lx - GROTTO_CENTER.plinthX, lz - GROTTO_CENTER.plinthZ);
  if (pd < PLINTH_R + 2.2) {
    const t = Math.max(0, Math.min(1, (PLINTH_R + 2.2 - pd) / 2.2));
    const s = t * t * (3 - 2 * t);
    return LAG_FLOOR_Y + (PLINTH_Y - LAG_FLOOR_Y) * s;
  }
  if (proj) {
    const k = Math.max(0, Math.min(1, proj.s / TUNNEL_END_S));
    return FLOOR_Y + (LAG_FLOOR_Y - FLOOR_Y) * k;
  }
  return LAG_FLOOR_Y;
}

/**
 * Inspect whether world (x, z) is in the approach funnel, tunnel, or grotto of any sea cave.
 * Returns null if outside all sea caves.
 */
export function inspectSeaCave(caves, x, z) {
  if (!caves || !caves.length) return null;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    // Fast bounding reject (~85 m radius covers mouth + bend + grotto)
    if (Math.abs(x - c.x) > 85 || Math.abs(z - c.z) > 85) continue;
    const { lx, lz } = seaCaveLocal(c, x, z);

    // 1) Ocean approach funnel right outside the mouth (allows swimming past EDGE +- WALL)
    if (lz >= 0 && lz <= 22 && Math.abs(lx) <= 10) {
      return {
        cave: c, lx, lz,
        inApproach: true, inTunnel: false, inGrotto: false, pastBend: false,
        s: -lz, lat: lx,
        floorY: FLOOR_Y,
        ceilY: 4.8,
      };
    }

    // 2) Inside oval grotto chamber?
    const gdx = lx - GROTTO_CENTER.x;
    const gdz = lz - GROTTO_CENTER.z;
    const gfwd = gdx * GROTTO_CENTER.tx + gdz * GROTTO_CENTER.tz;
    const gside = gdx * GROTTO_CENTER.nx + gdz * GROTTO_CENTER.nz;
    const gNorm = Math.hypot(gside / (GROTTO_RX + 1.0), gfwd / (GROTTO_RZ + 1.0));
    if (gNorm <= 1.0) {
      const ceilY = Math.pow(Math.max(0.05, 1 - Math.min(0.95, gNorm * gNorm)), 0.43) * GROTTO_CEIL;
      return {
        cave: c, lx, lz,
        inApproach: false, inTunnel: false, inGrotto: true, pastBend: true,
        s: TUNNEL_END_S + 10, lat: gside, gNorm, gfwd, gside,
        floorY: localFloorY(lx, lz, null),
        ceilY,
      };
    }

    // 3) Inside bent tunnel?
    const proj = projectToTunnel(lx, lz);
    const flare = Math.max(0, Math.min(1, (proj.s - (TUNNEL_END_S - 4)) / 6.5));
    const maxLat = TUNNEL_HALF_W + 1.5 + flare * 4.0;
    if (proj.s >= -3.5 && proj.s <= TUNNEL_END_S + 4.5 && Math.abs(proj.lat) <= maxLat) {
      return {
        cave: c, lx, lz,
        inApproach: false, inTunnel: true, inGrotto: false,
        pastBend: proj.s >= PAST_BEND_S,
        s: proj.s, lat: proj.lat, frame: proj.frame,
        floorY: localFloorY(lx, lz, proj),
        ceilY: 4.35 + flare * 3.2,
      };
    }
  }
  return null;
}

/**
 * Floor height override for octopus.js when swimming/walking into or inside a sea crystal cave.
 */
export function seaCaveDeckAt(caves, x, z, terrainHeight) {
  const info = inspectSeaCave(caves, x, z);
  if (!info) return null;
  if (info.inGrotto || (info.inTunnel && info.s >= 0)) return info.floorY;
  // Smoothly blend over 8 m outside the mouth from seabed terrain to cave channel floor
  if (info.inApproach && info.lz <= 8 && Math.abs(info.lx) <= 5.5) {
    const t = Math.max(0, Math.min(1, (8 - info.lz) / 8));
    const s = t * t * (3 - 2 * t);
    const base = typeof terrainHeight === 'function' ? terrainHeight(x, z) : FLOOR_Y;
    return base + (FLOOR_Y - base) * s;
  }
  return null;
}

/**
 * Keep an entity cleanly inside tunnel walls and grotto lagoon perimeter.
 * Returns true if the entity is in the approach funnel, tunnel, or grotto (so world bounds allow it).
 */
export function resolveSeaCaveWalls(caves, x, z, rad, out) {
  const info = inspectSeaCave(caves, x, z);
  if (!info) return false;
  const c = info.cave;

  // Approach funnel: let the octopus swim right past the sea soft wall into the mouth
  if (info.inApproach) {
    if (info.lz < 2.5 && Math.abs(info.lx) > 4.2 - rad * 0.4) {
      const clampedLx = Math.sign(info.lx) * (4.2 - rad * 0.4);
      const w = seaCaveWorld(c, clampedLx, info.lz);
      out.x = w.x; out.z = w.z; out.hit = true;
    }
    return true;
  }

  let lx = info.lx;
  let lz = info.lz;
  let hit = false;

  if (info.inGrotto) {
    // Keep inside perimeter crystal ring (rx=11.6, rz=9.8) except at the tunnel doorway!
    const rx = (GROTTO_RX - 2.6) - Math.min(0.6, rad * 0.5);
    const rz = (GROTTO_RZ - 2.4) - Math.min(0.6, rad * 0.5);
    const gdx = lx - GROTTO_CENTER.x;
    const gdz = lz - GROTTO_CENTER.z;
    const gfwd = gdx * GROTTO_CENTER.tx + gdz * GROTTO_CENTER.tz;
    const gside = gdx * GROTTO_CENTER.nx + gdz * GROTTO_CENTER.nz;
    const ell = Math.hypot(gside / rx, gfwd / rz);
    // Doorway is at gfwd < -rz * 0.72 and |gside| < 4.5
    const inDoor = gfwd < -rz * 0.65 && Math.abs(gside) < 4.4;
    if (ell > 1.0 && !inDoor) {
      const nf = gfwd / ell;
      const ns = gside / ell;
      lx = GROTTO_CENTER.x + GROTTO_CENTER.tx * nf + GROTTO_CENTER.nx * ns;
      lz = GROTTO_CENTER.z + GROTTO_CENTER.tz * nf + GROTTO_CENTER.nz * ns;
      hit = true;
    }
  } else if (info.inTunnel) {
    const flare = Math.max(0, Math.min(1, (info.s - (TUNNEL_END_S - 4)) / 6.5));
    const maxLat = (TUNNEL_HALF_W + flare * 3.2) - Math.min(0.55, rad * 0.5);
    if (Math.abs(info.lat) > maxLat) {
      const cl = Math.sign(info.lat) * maxLat;
      lx = info.frame.x + info.frame.nx * cl;
      lz = info.frame.z + info.frame.nz * cl;
      hit = true;
    }
  }

  if (hit) {
    const w = seaCaveWorld(c, lx, lz);
    out.x = w.x;
    out.z = w.z;
    out.hit = true;
  }
  return true;
}
