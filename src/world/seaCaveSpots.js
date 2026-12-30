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

const SECTION_N = 32;
const SEC_LAT = new Float64Array(SECTION_N);
const SEC_H = new Float64Array(SECTION_N);
for (let i = 0; i < SECTION_N; i++) {
  const b = (i / (SECTION_N - 1)) * (Math.PI / 2);
  const sa = Math.sin(b), ca = Math.cos(b);
  SEC_LAT[i] = ca * (0.92 + 0.08 * (1 - sa));
  SEC_H[i] = sa;
}

function sectionHeight(ratio) {
  const r = Math.min(1, Math.max(0, ratio));
  if (r >= SEC_LAT[0]) return SEC_H[0];
  for (let i = 0; i < SECTION_N - 1; i++) {
    const a = SEC_LAT[i], b = SEC_LAT[i + 1];
    if (r <= a && r >= b) {
      const t = (a - r) / ((a - b) || 1);
      return SEC_H[i] + (SEC_H[i + 1] - SEC_H[i]) * t;
    }
  }
  return SEC_H[SECTION_N - 1];
}

export function tunnelProfile(s) {
  const mouth = Math.max(0, 1 - (s + 3.5) / 8);
  const flare = Math.max(0, Math.min(1, (s - (TUNNEL_END_S - 4)) / 6.5));
  const g = flare ** 1.5;
  const halfW = 3.7 + 0.9 * mouth + 3.6 * g;
  const roof = 4.35 + 0.55 * mouth + 3.2 * g;
  const k = Math.max(0, Math.min(1, s / TUNNEL_END_S));
  const floorY = FLOOR_Y + (LAG_FLOOR_Y - FLOOR_Y) * k;
  return { halfW, roof, floorY, mouth, flare };
}

export function tunnelFloorY(s, lat) {
  const p = tunnelProfile(s);
  const ratio = Math.abs(lat) / Math.max(0.001, p.halfW);
  return -sectionHeight(ratio) * Math.abs(p.floorY);
}

export function tunnelCeilY(s, lat) {
  const p = tunnelProfile(s);
  const ratio = Math.min(1, Math.abs(lat) / Math.max(0.2, p.halfW));
  return p.roof * Math.cos(ratio * Math.PI * 0.5);
}

export function grottoAxes(lx, lz) {
  const gdx = lx - GROTTO_CENTER.x, gdz = lz - GROTTO_CENTER.z;
  return {
    gfwd: gdx * GROTTO_CENTER.tx + gdz * GROTTO_CENTER.tz,
    gside: gdx * GROTTO_CENTER.nx + gdz * GROTTO_CENTER.nz,
  };
}

export function grottoFloorY(gside, gfwd) {
  const q = Math.hypot(gside / GROTTO_RX, gfwd / GROTTO_RZ);
  return -2.2 * Math.pow(Math.max(0, 1 - q * q), 0.225);
}

export function grottoCeilY(gside, gfwd) {
  const q = Math.hypot(gside / GROTTO_RX, gfwd / GROTTO_RZ);
  return 10.2 * Math.pow(Math.sqrt(Math.max(0, 1 - q * q)), 0.85);
}

/** Visible floor: curved tunnel, grotto bowl, a short blend, then the plinth if it is higher. */
export function visibleFloorAt(lx, lz) {
  const proj = projectToTunnel(lx, lz);
  const prof = tunnelProfile(Math.max(0, proj.s));
  const { gfwd, gside } = grottoAxes(lx, lz);
  const nearTunnel = proj.dist <= prof.halfW + 0.4;
  const end = TUNNEL_END_S + 2.5;
  let y;
  if (nearTunnel && proj.s <= end) y = tunnelFloorY(proj.s, proj.lat);
  else if (nearTunnel && proj.s <= end + 1) {
    const t = proj.s - end;
    const tf = tunnelFloorY(end, proj.lat);
    y = tf + (grottoFloorY(gside, gfwd) - tf) * t;
  } else y = grottoFloorY(gside, gfwd);
  const pd = Math.hypot(lx - GROTTO_CENTER.plinthX, lz - GROTTO_CENTER.plinthZ);
  if (pd < PLINTH_R + 2.2) {
    const t = Math.max(0, Math.min(1, (PLINTH_R + 2.2 - pd) / 2.2));
    const s = t * t * (3 - 2 * t);
    y = Math.max(y, LAG_FLOOR_Y + (PLINTH_Y - LAG_FLOOR_Y) * s);
  }
  return y;
}

export function visibleCeilAt(lx, lz) {
  const proj = projectToTunnel(lx, lz);
  const { gfwd, gside } = grottoAxes(lx, lz);
  const q = Math.hypot(gside / GROTTO_RX, gfwd / GROTTO_RZ);
  if (q < 0.98 && proj.s > TUNNEL_END_S) return grottoCeilY(gside, gfwd);
  return tunnelCeilY(proj.s, proj.lat);
}

/** Union of the walkable tunnel and the grotto bowl. rad is the full body radius. */
export function seaCaveSafe(lx, lz, rad) {
  const r = Math.max(0, rad || 0);
  const proj = projectToTunnel(lx, lz);
  const tunnel = proj.s >= 0 && proj.s <= TUNNEL_END_S + 3 && Math.abs(proj.lat) <= 2.85 - r;
  const { gfwd, gside } = grottoAxes(lx, lz);
  const grotto = Math.hypot(gside / (10.2 - r), gfwd / (8.7 - r)) <= 1;
  return tunnel || grotto;
}

/** 2 inside, 1 mouth corridor, 0 open approach, -1 solid outside. */
export function seaCaveZone(lx, lz, rad) {
  if (seaCaveSafe(lx, lz, rad)) return 2;
  const width = 2.85 - Math.max(0, rad || 0);
  if (lz >= -0.15 && lz <= 8 && Math.abs(lx) <= width + 0.15) return 1;
  if (lz > 0 && lz <= 22 && Math.abs(lx) <= 10) return 0;
  return -1;
}

export function cameraInside(lx, ly, lz) {
  const proj = projectToTunnel(lx, lz);
  const { gfwd, gside } = grottoAxes(lx, lz);
  const q = Math.hypot(gside / GROTTO_RX, gfwd / GROTTO_RZ);
  const doorway = gfwd < -4 && Math.abs(gside) < 4.2;
  const inTunnel = proj.s >= -1 && proj.s <= TUNNEL_END_S + 3 && Math.abs(proj.lat) <= 3.0 && proj.dist < 4.2;
  const inGrotto = q <= (doorway ? 0.88 : 0.72);
  if (!inTunnel && !inGrotto) return lz >= -0.2 && lz <= 6 && Math.abs(lx) <= 3.2;
  const floor = visibleFloorAt(lx, lz);
  const ceil = inGrotto ? grottoCeilY(gside, gfwd) : tunnelCeilY(proj.s, proj.lat);
  return ly >= floor + 0.45 && ly <= ceil - 0.45;
}

export function nearestSeaSafe(lx, lz, rad) {
  if (seaCaveSafe(lx, lz, rad)) return { lx, lz };
  let best = null, bd = 1e9;
  const consider = (x, z) => {
    if (!seaCaveSafe(x, z, rad)) return;
    const d = (x - lx) ** 2 + (z - lz) ** 2;
    if (d < bd) { bd = d; best = { lx: x, lz: z }; }
  };
  for (let s = 0; s <= TUNNEL_END_S + 3; s += 0.75) {
    const f = pathFrame(s);
    consider(f.x, f.z);
  }
  for (let a = 0; a < 12; a++) {
    for (let k = 0; k <= 4; k++) {
      const gside = Math.cos(a * Math.PI / 6) * k * 0.22 * (10.2 - rad);
      const gfwd = Math.sin(a * Math.PI / 6) * k * 0.22 * (8.7 - rad);
      consider(
        GROTTO_CENTER.x + GROTTO_CENTER.nx * gside + GROTTO_CENTER.tx * gfwd,
        GROTTO_CENTER.z + GROTTO_CENTER.nz * gside + GROTTO_CENTER.tz * gfwd,
      );
    }
  }
  return best || { lx: GROTTO_CENTER.plinthX, lz: GROTTO_CENTER.plinthZ };
}

function zoneAt(cave, x, z, rad) {
  const l = seaCaveLocal(cave, x, z);
  return seaCaveZone(l.lx, l.lz, rad);
}

function stepOk(prevZ, nextZ) {
  // From the solid rock outside (-1) the only way in is through the mouth, never through a side wall.
  if (nextZ === 2 || nextZ === 1) return prevZ !== -1;
  if (nextZ === 0 && (prevZ === 0 || prevZ === 1)) return true;
  if (nextZ === -1 && (prevZ === -1 || prevZ === 0)) return true;
  return false;
}

/**
 * Floor height override for octopus.js when swimming/walking into or inside a sea crystal cave.
 */
export function seaCaveDeckAt(caves, x, z, terrainHeight) {
  const info = inspectSeaCave(caves, x, z);
  if (!info) return null;
  if (info.inGrotto || (info.inTunnel && info.s >= 0)) return visibleFloorAt(info.lx, info.lz) + 0.03;
  if (info.inApproach && info.lz <= 8 && Math.abs(info.lx) <= 5.5) {
    const t = Math.max(0, Math.min(1, (8 - info.lz) / 8));
    const s = t * t * (3 - 2 * t);
    const base = typeof terrainHeight === 'function' ? terrainHeight(x, z) : FLOOR_Y;
    const mouth = visibleFloorAt(info.lx, 0) + 0.03;
    return base + (mouth - base) * s;
  }
  return null;
}

/**
 * Keep an entity inside the safe tunnel and grotto. Reads out.prevX / out.prevZ.
 * Returns true while the point is in the cave or its approach, so the world wall stays open.
 */
export function resolveSeaCaveWalls(caves, x, z, rad, out) {
  if (!caves || !caves.length || !out) return false;
  let cave = null;
  const px = out.prevX, pz = out.prevZ;
  const hasPrev = Number.isFinite(px) && Number.isFinite(pz);
  const ax = hasPrev ? px : x, az = hasPrev ? pz : z;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    if ((Math.abs(ax - c.x) < 90 && Math.abs(az - c.z) < 90) || (Math.abs(x - c.x) < 90 && Math.abs(z - c.z) < 90)) { cave = c; break; }
  }
  if (!cave) return false;
  const r = rad || 0;
  const prevZone = hasPrev ? zoneAt(cave, ax, az, r) : zoneAt(cave, x, z, r);
  const nextZone = zoneAt(cave, x, z, r);
  if (prevZone <= 0 && nextZone <= 0) return prevZone === 0 || nextZone === 0;
  if (!hasPrev) return nextZone >= 0;
  let cx = ax, cz = az;
  const dx = x - cx, dz = z - cz;
  const dist = Math.hypot(dx, dz);
  const steps = dist <= 0.15 ? 1 : Math.min(200, Math.ceil(dist / 0.15));
  const sx = dx / steps, sz = dz / steps;
  let hit = false;
  let zc = zoneAt(cave, cx, cz, r);
  for (let i = 0; i < steps; i++) {
    const nx = cx + sx, nz = cz + sz;
    const zn = zoneAt(cave, nx, nz, r);
    if (stepOk(zc, zn)) { cx = nx; cz = nz; zc = zn; continue; }
    const zx = zoneAt(cave, nx, cz, r);
    if (stepOk(zc, zx)) { cx = nx; zc = zx; hit = true; continue; }
    const zz = zoneAt(cave, cx, nz, r);
    if (stepOk(zc, zz)) { cz = nz; zc = zz; hit = true; continue; }
    hit = true;
    break;
  }
  if (cx !== x || cz !== z) hit = true;
  out.x = cx;
  out.z = cz;
  if (hit) { out.hit = true; out.col = null; }
  return zc >= 0;
}
