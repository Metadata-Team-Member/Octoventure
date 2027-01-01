// Yard colliders for the factory exterior. No random numbers. Safe to call once, late.

const EXTRA = (y) => ({ kind: 'factoryYard', y, climb: false });

function factoryLandmark(world) {
  return (world?.landmarks || []).find((l) => l.kind === 'factory') || null;
}

function hitsYard(c, x, z, rad) {
  if (!c || (c.kind !== 'factoryYard' && c.kind !== 'factory')) return false;
  if (c.r != null) return Math.hypot(x - c.x, z - c.z) < c.r + rad;
  let lx = x - c.x, lz = z - c.z;
  if (c.ca != null) {
    const dx = lx, dz = lz;
    lx = dx * c.ca - dz * c.cb;
    lz = dx * c.cb + dz * c.ca;
  }
  return Math.abs(lx) < (c.hw || 0) + rad && Math.abs(lz) < (c.hd || 0) + rad;
}

function blocked(world, x, z, rad) {
  const list = world.colHash?.at?.(x, z) || [];
  for (let i = 0; i < list.length; i++) if (hitsYard(list[i], x, z, rad)) return true;
  return false;
}

function nudgeOut(world, obj, rad) {
  if (!obj || !Number.isFinite(obj.x) || !Number.isFinite(obj.z)) return false;
  if (!blocked(world, obj.x, obj.z, rad)) return false;
  const ox = obj.x, oz = obj.z;
  for (let ring = 1; ring <= 10; ring++) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = ox + Math.cos(a) * ring * 0.4;
      const z = oz + Math.sin(a) * ring * 0.4;
      if (!blocked(world, x, z, rad)) {
        obj.x = x;
        obj.z = z;
        return true;
      }
    }
  }
  return false;
}

function nudgeList(world, list, rad, note) {
  if (!Array.isArray(list)) return;
  for (const obj of list) {
    const id = obj?.id ?? obj?.kind ?? '';
    if (nudgeOut(world, obj, rad)) {
      (world._factoryNudges ??= []).push(`${note} ${id}`.trim());
    }
  }
}

/** Solid yard props. The building box itself stays where areas.js placed it. */
export function addFactoryYardColliders(world) {
  if (!world || world._factoryYard) return;
  const f = factoryLandmark(world);
  if (!f) return;
  world._factoryYard = true;
  const extra = EXTRA(f.y);
  // The whole exterior is solid: entry into the separate interior happens through Talk.
  // Cover the raised plinth around the building as well as its walls.
  world.factoryBuildingCol = world._addBox(f.x, f.z, 11.5, 7.5, { kind: 'factory', y: f.y, climb: false });
  // Front-left downpipe and its dripping spout, away from the entrance.
  world._addBox(f.x - 10.6, f.z + 7.65, 0.24, 0.5, extra);
  const box = (lx, lz, hw, hd) => world._addBox(f.x + lx, f.z + lz, hw, hd, extra);
  const obox = (lx, lz, hw, hd, rot) => world.addOrientedBox(f.x + lx, f.z + lz, hw, hd, rot, extra);
  const circ = (lx, lz, r) => world._addCircle(f.x + lx, f.z + lz, r, extra);

  circ(-8.6, 9.3, 0.52);
  circ(-7.5, 9.8, 0.52);
  circ(-8.1, 10.6, 0.52);
  obox(9.6, 9.4, 0.62, 0.5, -0.5);
  obox(12.6, -8.6, 0.62, 0.5, -1.2);
  obox(10.2, -8.9, 0.65, 0.65, 0.2);
  obox(8.7, -9.3, 0.55, 0.55, 0.45);
  obox(-11.9, -2.6, 0.6, 0.6, 0.1);
  circ(-2.9, 9.6, 0.2);
  circ(-0.3, 9.6, 0.2);
  box(-9.1, 10.4, 4.55, 0.12);
  box(12.45, 2.6, 1.25, 0.74);
  box(-11.45, 4.8, 0.45, 0.3);
  circ(11.45, -5.6, 0.35);

  nudgeList(world, world.gather, 0.45, 'gather');
  nudgeList(world, world.shells, 0.4, 'shell');
  nudgeList(world, world.hides, 0.45, 'hide');
}

/** Fully open door. Idempotent. θ is the door yaw (negative, outward). */
export function openFactoryDoorCollider(world, theta) {
  if (!world || world.factoryDoorCol) return world?.factoryDoorCol || null;
  const f = factoryLandmark(world);
  if (!f) return null;
  const cx = 0.2 + 2.8 * Math.cos(theta);
  const cz = 7.12 - 2.8 * Math.sin(theta);
  const col = world.addOrientedBox(f.x + cx, f.z + cz, 2.8, 0.15, theta, EXTRA(f.y));
  world.factoryDoorCol = col;
  return col;
}

/** Outdoor safeguard, including displacements that do not come from normal walking. */
export function keepOutsideFactory(world, o) {
  const c = world?.factoryBuildingCol;
  if (!c || !o || o.carried) return false;
  const rad = 0.7 * (o.sz || 0.42);
  let dx = o.x - c.x, dz = o.z - c.z;
  if (Math.abs(dx) >= c.hw + rad || Math.abs(dz) >= c.hd + rad) return false;
  for (let pass = 0; pass < 3; pass++) {
    const r = world.resolve(o.x, o.z, rad, { x: o.x, z: o.z, y: o.y, walkRocks: true, hit: false });
    o.x = r.x; o.z = r.z;
    dx = o.x - c.x; dz = o.z - c.z;
    const px = Math.max(-c.hw, Math.min(c.hw, dx)), pz = Math.max(-c.hd, Math.min(c.hd, dz));
    if (Math.hypot(dx - px, dz - pz) >= rad - 1e-4) break;
  }
  o.y = world.heightAt(o.x, o.z);
  return true;
}

/** Keep the outdoor follow camera on the octopus's side of the factory walls. */
export function clampFactoryExteriorCamera(world, o, cam) {
  const c = world?.factoryBuildingCol;
  if (!c || !o || !cam) return;
  const m = 0.3;
  const f = factoryLandmark(world);
  const base = f ? f.y : (c.y || 0);
  const min = [c.x - c.hw - m, base - 2, c.z - c.hd - m];
  const max = [c.x + c.hw + m, base + 11, c.z + c.hd + m];
  const start = [o.x, (o.y || 0) + 0.9 * (o.sz || 0.42), o.z];
  const end = [cam.x, cam.y, cam.z];
  let enter = 0, leave = 1;
  const inside = start.every((v, i) => v > min[i] && v < max[i]);
  if (inside) {
    // Photo mode or a transition may place the subject close to the wall.
    if (cam.y < max[1] && cam.x > min[0] && cam.x < max[0] && cam.z > min[2] && cam.z < max[2]) {
      const sides = [
        [Math.abs(o.x - min[0]), 'x', min[0]], [Math.abs(o.x - max[0]), 'x', max[0]],
        [Math.abs(o.z - min[2]), 'z', min[2]], [Math.abs(o.z - max[2]), 'z', max[2]],
      ].sort((a, b) => a[0] - b[0]);
      cam[sides[0][1]] = sides[0][2];
    }
    return;
  }
  for (let i = 0; i < 3; i++) {
    const d = end[i] - start[i];
    if (Math.abs(d) < 1e-8) {
      if (start[i] <= min[i] || start[i] >= max[i]) return;
      continue;
    }
    let a = (min[i] - start[i]) / d, b = (max[i] - start[i]) / d;
    if (a > b) [a, b] = [b, a];
    enter = Math.max(enter, a);
    leave = Math.min(leave, b);
    if (enter > leave) return;
  }
  if (leave < 0 || enter > 1) return;
  const len = Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]);
  const t = Math.max(0, enter - 0.02 / Math.max(len, 0.001));
  cam.x = start[0] + (end[0] - start[0]) * t;
  cam.y = start[1] + (end[1] - start[1]) * t;
  cam.z = start[2] + (end[2] - start[2]) * t;
}
