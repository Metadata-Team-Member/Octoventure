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
