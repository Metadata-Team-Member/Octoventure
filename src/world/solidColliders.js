// Fitted footprints for solid props. Called once after layout so world.rnd is not touched.
// Oriented boxes use the same Three.js yaw as the mesh:
// world = (x + lx*cos + lz*sin, z - lx*sin + lz*cos).

const AXIS = 0.12;

export function orientBox(x, z, hw, hd, rot, extra) {
  const c = { x, z, hw, hd, ...extra };
  const ang = rot || 0;
  const s = Math.sin(ang);
  const co = Math.cos(ang);
  if (Math.min(Math.abs(s), Math.abs(co)) >= AXIS) {
    c.rot = ang;
    c.ca = co;
    c.cb = s;
  } else if (Math.abs(s) > Math.abs(co)) {
    c.hw = hd;
    c.hd = hw;
  }
  return c;
}

function worldPoint(x, z, rot, lx, lz) {
  const co = Math.cos(rot || 0), s = Math.sin(rot || 0);
  return { x: x + lx * co + lz * s, z: z - lx * s + lz * co };
}

function pull(world, col) {
  if (!col) return;
  const i = world.colliders.indexOf(col);
  if (i >= 0) world.colliders.splice(i, 1);
  world.colHash?.drop?.(col);
}

function addBox(world, x, z, hw, hd, rot, extra) {
  const c = orientBox(x, z, hw, hd, rot, extra);
  world.colliders.push(c);
  return c;
}

function addCircle(world, x, z, r, extra) {
  const c = { x, z, r, ...extra };
  world.colliders.push(c);
  return c;
}

function replacePropBox(world, p, hw, hd, extra) {
  pull(world, p.col);
  // Drop any other collider already tagged to this prop (refits).
  for (let i = world.colliders.length - 1; i >= 0; i--) {
    if (world.colliders[i].owner === p) pull(world, world.colliders[i]);
  }
  const c = addBox(world, p.x, p.z, hw * p.s, hd * p.s, p.rot || 0, { kind: p.kind, owner: p, ...extra });
  p.col = c;
  return c;
}

function rebuildHash(world) {
  const Hash = world.colHash.constructor;
  const next = new Hash(world.colHash.cell || 12);
  for (const c of world.colliders) {
    if (c.r !== undefined) next.add(c.x, c.z, c.r + 1, c);
    else next.add(c.x, c.z, Math.hypot(c.hw, c.hd) + 1, c);
  }
  world.colHash = next;
  world._wideCol = true;
}

function pointInCol(c, x, z, pad = 0) {
  if (c.r !== undefined) return Math.hypot(x - c.x, z - c.z) < c.r - 0.02 + pad;
  let lx = x - c.x, lz = z - c.z;
  if (c.ca != null) {
    const dx = lx, dz = lz;
    lx = dx * c.ca - dz * c.cb;
    lz = dx * c.cb + dz * c.ca;
  }
  return Math.abs(lx) < c.hw - 0.02 + pad && Math.abs(lz) < c.hd - 0.02 + pad;
}

/** Local wall boxes for the field ruin (width, depth, local x, local z). Doorway stays open. */
const RUIN_WALLS = [
  [3.5, 0.45, 0, 0],
  [0.45, 2.5, -3.5, -2.4],
  [1.7, 0.45, -1.6, -4.8],
  [0.45, 0.45, 1.6, -4.8],
  [0.45, 0.45, 4.4, -4.8],
];

function fitProp(world, p) {
  const s = p.s || 1;
  const rot = p.rot || 0;
  if (p.kind === 'fence' && p.col?.fence) {
    const fence = p.col.fence;
    const ceiling = p.col.ceiling;
    replacePropBox(world, p, 3.0, 0.18, { climb: false, h: 0, ceiling, fence });
    return;
  }
  if (p.kind === 'parkedcar' && p.col) {
    const h = p.col.h || 1.9;
    replacePropBox(world, p, 1.45, 2.8, { climb: true, h });
    return;
  }
  if (p.kind === 'hull') {
    pull(world, p.col);
    p.col = addBox(world, p.x, p.z, 0.95 * s, 2.75 * s, rot, { kind: 'hull', owner: p, climb: false });
    return;
  }
  if (p.kind === 'trough') {
    // Four thin walls, thickness 0.1, around local x ±1.4 and z ±0.7. Gap of 1.2 m in the middle of +z.
    const walls = [
      [1.4, 0.05, 0, -0.7],
      [0.4, 0.05, -1.0, 0.7],
      [0.4, 0.05, 1.0, 0.7],
      [0.05, 0.7, -1.4, 0],
      [0.05, 0.7, 1.4, 0],
    ];
    let primary = null;
    for (const [hw, hd, lx, lz] of walls) {
      const wpt = worldPoint(p.x, p.z, rot, lx * s, lz * s);
      const c = addBox(world, wpt.x, wpt.z, hw * s, hd * s, rot, { kind: 'trough', owner: p, climb: false });
      if (!primary) primary = c;
    }
    p.col = primary;
    return;
  }
  if (p.kind === 'log') {
    replacePropBox(world, p, 1.4, 0.32, { climb: true, h: 0.64 * s });
    return;
  }
  if (p.kind === 'post') {
    p.col = addCircle(world, p.x, p.z, 0.09 * s, { kind: 'post', owner: p, climb: false });
    return;
  }
  if (p.kind === 'umbrella') {
    p.col = addCircle(world, p.x, p.z, 0.06 * s, { kind: 'umbrella', owner: p, climb: false });
    return;
  }
  if (p.kind === 'arch') {
    for (let i = world.colliders.length - 1; i >= 0; i--) {
      const c = world.colliders[i];
      if (c.kind === 'rock' && c.r === 0.1 && Math.hypot(c.x - p.x, c.z - p.z) < 0.25) pull(world, c);
    }
    const top = (p.y ?? 0) + 3.2 * s;
    let primary = null;
    for (const lx of [-2.7, 2.7]) {
      const wpt = worldPoint(p.x, p.z, rot, lx * s, 0);
      const c = addCircle(world, wpt.x, wpt.z, 0.55 * s, { kind: 'arch', owner: p, climb: false, ceiling: top });
      if (!primary) primary = c;
    }
    p.col = primary;
    return;
  }
  if (p.kind === 'outfall') {
    for (let i = world.colliders.length - 1; i >= 0; i--) {
      const c = world.colliders[i];
      if (c.kind === 'outfall' && Math.hypot(c.x - p.x, c.z - p.z) < 0.5) pull(world, c);
    }
    p.col = addBox(world, p.x, p.z, 4.5 * s, 0.7 * s, rot, { kind: 'outfall', owner: p, climb: false });
    return;
  }
  if (p.kind === 'ruin') {
    for (let i = world.colliders.length - 1; i >= 0; i--) {
      const c = world.colliders[i];
      if (c.kind === 'ruin' && Math.hypot(c.x - p.x, c.z - p.z) < 1) pull(world, c);
    }
    let primary = null;
    for (const [hw, hd, lx, lz] of RUIN_WALLS) {
      const wpt = worldPoint(p.x, p.z, rot, lx * s, lz * s);
      const c = addBox(world, wpt.x, wpt.z, hw * s, hd * s, rot, { kind: 'ruin', owner: p, climb: false });
      if (!primary) primary = c;
    }
    p.col = primary;
  }
}

function dropDuplicateReefRocks(world) {
  const walk = [];
  for (const c of world.colliders) if (c.walkOver && c.kind === 'rock') walk.push(c);
  if (!walk.length) return;
  for (let i = world.colliders.length - 1; i >= 0; i--) {
    const c = world.colliders[i];
    if (c.walkOver || c.kind !== 'rock' || c.r !== 0.8) continue;
    let dup = false;
    for (let k = 0; k < walk.length; k++) {
      if (Math.abs(walk[k].x - c.x) < 0.05 && Math.abs(walk[k].z - c.z) < 0.05) { dup = true; break; }
    }
    if (dup) pull(world, c);
  }
}

function fitReefCoral(world) {
  const reef = world.decor?.reef;
  if (!reef) return;
  for (let i = 0; i < reef.length; i++) {
    const o = reef[i];
    if (o.kind !== 'coral' || !(o.s >= 1.3)) continue;
    const r = 0.4 * o.s;
    const ceiling = (o.y ?? world.heightAt(o.x, o.z)) + 1.15 * o.s;
    addCircle(world, o.x, o.z, r, { kind: 'coral', climb: false, ceiling, fitted: true });
  }
}

function fitBoab(world) {
  const b = world.windmillBoab;
  if (!b) return;
  for (const c of world.colliders) {
    if (c.kind === 'tree' && c.r != null && Math.abs(c.r - 3.3) < 0.05 && Math.hypot(c.x - b.x, c.z - b.z) < 1) {
      c.r = 4.2;
      return;
    }
  }
}

function nearestFarm(world, x, z) {
  let best = null, bd = 1e18;
  for (let dz = -120; dz <= 120; dz += 6) {
    for (let dx = -120; dx <= 120; dx += 6) {
      const px = x + dx, pz = z + dz;
      if (world.biomeAt(px, pz) !== 'farm') continue;
      if (world.waterAt?.(px, pz)) continue;
      if (world._blocked(px, pz, 1.4)) continue;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = { x: px, z: pz }; }
    }
  }
  return best;
}

function seatSheep(world) {
  let moved = 0;
  const sheep = (world.props || []).filter((p) => p.kind === 'sheep');
  for (const p of sheep) {
    if (world.biomeAt(p.x, p.z) === 'farm') continue;
    const spot = nearestFarm(world, p.x, p.z);
    if (!spot) continue;
    const dx = spot.x - p.x, dz = spot.z - p.z;
    p.x = spot.x;
    p.z = spot.z;
    p.y = world.heightAt(spot.x, spot.z);
    for (const c of world.colliders) {
      if (c.owner === p || (c.kind === 'sheep' && Math.hypot(c.x - (spot.x - dx), c.z - (spot.z - dz)) < 0.2)) {
        c.x += dx;
        c.z += dz;
      }
    }
    moved++;
  }
  world.sheepMoved = moved;
  return moved;
}

function pushClear(c, x, z) {
  if (c.r !== undefined) {
    let dx = x - c.x, dz = z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    return { x: c.x + dx * (c.r + 0.2), z: c.z + dz * (c.r + 0.2) };
  }
  let lx = x - c.x, lz = z - c.z;
  if (c.ca != null) {
    const dx = lx, dz = lz;
    lx = dx * c.ca - dz * c.cb;
    lz = dx * c.cb + dz * c.ca;
  }
  const ox = c.hw - Math.abs(lx), oz = c.hd - Math.abs(lz);
  let nlx = lx, nlz = lz;
  if (ox < oz) nlx = Math.sign(lx || 1) * (c.hw + 0.2);
  else nlz = Math.sign(lz || 1) * (c.hd + 0.2);
  if (c.ca != null) return { x: c.x + nlx * c.ca + nlz * c.cb, z: c.z - nlx * c.cb + nlz * c.ca };
  return { x: c.x + nlx, z: c.z + nlz };
}

function noteBuried(world) {
  const buried = [];
  const moved = [];
  const items = world.gather || [];
  const solid = world.colliders.filter((c) => !c.walkOver && c.ceiling == null && (c.fitted || c.owner || c.kind === 'fence' || c.kind === 'parkedcar' || c.kind === 'hull' || c.kind === 'trough' || c.kind === 'log' || c.kind === 'post' || c.kind === 'umbrella' || c.kind === 'outfall' || c.kind === 'ruin' || (c.kind === 'tree' && c.r >= 4)));
  for (let i = 0; i < items.length; i++) {
    const g = items[i];
    if (g.got) continue;
    let guard = 0;
    while (guard++ < 4) {
      let hit = null;
      for (let k = 0; k < solid.length; k++) if (pointInCol(solid[k], g.x, g.z, 0)) { hit = solid[k]; break; }
      if (!hit) break;
      const p = pushClear(hit, g.x, g.z);
      if (!Number.isFinite(p.x)) break;
      g.x = p.x; g.z = p.z; g.y = world.heightAt(p.x, p.z);
      moved.push(g.id || g.kind);
      if (guard === 4 && pointInCol(hit, g.x, g.z, 0)) buried.push(g.id || g.kind);
    }
  }
  world.gatherNudged = moved;
  world.buriedGather = buried;
  return buried;
}

export function fitSolidColliders(world) {
  if (!world?.colliders) return;
  const props = world.props || [];
  for (let i = 0; i < props.length; i++) fitProp(world, props[i]);
  dropDuplicateReefRocks(world);
  fitReefCoral(world);
  fitBoab(world);
  rebuildHash(world);
  seatSheep(world);
  if (world.sheepMoved) rebuildHash(world);
  noteBuried(world);
}

/** Coralhaven structures seated with the village. Safe to call once from seatColliders. */
export function addHavenStructureColliders(world, plan, layout) {
  if (!world?._addCircle || !plan) return;
  const shells = layout?.shells || [];
  for (let i = 0; i < shells.length; i++) {
    const sh = shells[i];
    world._addCircle(sh.x, sh.z, 1.05 * (sh.s || 1), { kind: 'haven', climb: false, havenShell: true });
  }
  if (plan.hall) {
    world.addOrientedBox(plan.hall.x, plan.hall.z, 1.0, 0.7, plan.hall.rot || 0, { kind: 'haven', climb: false, havenHall: true });
  }
  for (const s of plan.stalls || []) {
    world.addOrientedBox(s.x, s.z, 0.75, 0.4, s.rot || 0, { kind: 'haven', climb: false, havenStall: true });
    const bx = s.x - Math.sin(s.rot || 0) * 0.65;
    const bz = s.z - Math.cos(s.rot || 0) * 0.65;
    world._addCircle(bx, bz, 0.6, { kind: 'haven', climb: false, havenAlcove: true });
  }
  if (plan.vendor) world._addCircle(plan.vendor.x, plan.vendor.z, 0.5, { kind: 'haven', climb: false });
  if (plan.range?.sign) {
    const sg = plan.range.sign;
    world.addOrientedBox(sg.x, sg.z, 0.75, 0.2, sg.rot || 0, { kind: 'haven', climb: false });
  }
  for (const t of plan.range?.targets || []) world._addCircle(t.x, t.z, 0.3, { kind: 'haven', climb: false });
  if (plan.plot) {
    // ShellAlcove at the east shoulder, rot -PI/2, scale 0.78. Back and side walls only; den ring stays clear.
    const P = plan.plot;
    const ax = P.x + 4.3, az = P.z;
    const rot = -Math.PI / 2;
    const sc = 0.78;
    // Local back wall is -Z of the alcove. Side walls at local ±X. Opening faces the plot (+local Z after the turn).
    const back = worldPoint(ax, az, rot, 0, -1.55 * sc);
    world.addOrientedBox(back.x, back.z, 1.9 * sc, 0.22 * sc, rot, { kind: 'haven', climb: false, havenAlcove: true });
    for (const lx of [-2.15, 2.15]) {
      const side = worldPoint(ax, az, rot, lx * sc, -0.35 * sc);
      world.addOrientedBox(side.x, side.z, 0.22 * sc, 1.15 * sc, rot, { kind: 'haven', climb: false, havenAlcove: true });
    }
  }
}
