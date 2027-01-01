// Coralhaven living reef: fountain, coral, house dressing and ambient life.
// Built once. Sway is a vertex shader. Reef life is seeded loops, no physics.
// Everything seated uses havenFloorAt. Hidden with haven-dress when you leave the basin.
import * as THREE from 'three';
import { toonMat, addPatch } from './toon.js';
import { merge, at, tint } from './models.js';
import { coralhavenSlot, coralhavenPiece } from './coralhavenModel.js';
import { havenFloorAt } from './havenDress.js';
import { patchReefHue, setReefHues } from './reefPalette.js';

const PLAZA_SINK = 0.04;
const PLAZA_Y_SCALE = 0.55;

export const DECOR_SLOT_NAMES = [
  'ClamFountain', 'HouseShellA', 'HouseShellB', 'HouseShellC',
  'CoralPlate', 'CoralStaghorn', 'CoralBrain', 'SeaFan', 'AnemoneClump',
  'JellyLantern', 'KelpBunting', 'PearlPathStone', 'SeagrassTuft',
];
export const LIFE_SLOT_NAMES = [
  'WhaleShark', 'MantaRay', 'SeaTurtle', 'MoonJelly', 'Clownfish', 'BlueTang', 'Pufferfish', 'Seahorse',
];

const CORAL_WANT = {
  CoralPlate: 92,
  CoralStaghorn: 84,
  CoralBrain: 76,
  SeaFan: 86,
  AnemoneClump: 64,
  SeagrassTuft: 108,
};
const CORAL_TINT = {
  CoralPlate: [0xe07a78, 0xf2b37a, 0xc988b4, 0xe08a4a],
  CoralStaghorn: [0xf2b37a, 0xe07a78, 0xf2c14e, 0xd46a9a],
  CoralBrain: [0xc988b4, 0xd46a9a, 0x8f5980, 0xe07a78],
  SeaFan: [0x3e9a78, 0x5c8045, 0x7ad7c4, 0xc988b4],
  AnemoneClump: [0xf2c14e, 0xe08a4a, 0x7ad7c4, 0xd46a9a],
  SeagrassTuft: [0x5c8045, 0x85a35c, 0x3e9a78, 0x4d998f],
};

function hash(seed, i) {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return (h ^ (h >>> 15)) >>> 0;
}
function unit(seed, i) { return (hash(seed, i) % 10000) / 10000; }

function merged(parts) {
  const g = merge(parts);
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

function ground(geo) {
  geo.computeBoundingBox();
  const dy = -geo.boundingBox.min.y;
  if (dy) geo.translate(0, dy, 0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function plateGeo() { return ground(tint(new THREE.CylinderGeometry(0.72, 0.86, 0.18, 7), 0xffffff)); }
function stagGeo() {
  return ground(merged([
    at(tint(new THREE.CylinderGeometry(0.07, 0.11, 0.95, 5), 0xffffff), 0, 0.48, 0),
    at(tint(new THREE.CylinderGeometry(0.05, 0.08, 0.72, 5), 0xffffff), 0.32, 0.92, 0, 0, 0, 0.7),
    at(tint(new THREE.CylinderGeometry(0.05, 0.08, 0.66, 5), 0xffffff), -0.28, 0.86, 0.08, 0.2, 0, -0.65),
    at(tint(new THREE.CylinderGeometry(0.04, 0.06, 0.5, 4), 0xffffff), 0.08, 1.15, -0.12, -0.4, 0.3, 0.4),
  ]));
}
function brainGeo() { return ground(tint(new THREE.SphereGeometry(0.42, 7, 5), 0xffffff)); }
function fanGeo() { return ground(tint(new THREE.BoxGeometry(0.12, 1.15, 0.72), 0xffffff)); }
function anemoneGeo() {
  const parts = [at(tint(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 6), 0xffffff), 0, 0.06, 0)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(at(tint(new THREE.CylinderGeometry(0.035, 0.05, 0.55, 4), 0xffffff), Math.cos(a) * 0.16, 0.36, Math.sin(a) * 0.16));
    parts.push(at(tint(new THREE.SphereGeometry(0.08, 5, 4), 0xffffff), Math.cos(a) * 0.16, 0.66, Math.sin(a) * 0.16));
  }
  return ground(merged(parts));
}
function grassGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    parts.push(at(tint(new THREE.BoxGeometry(0.06, 0.85, 0.16), 0xffffff), Math.cos(a) * 0.08, 0.42, Math.sin(a) * 0.08, 0, a, 0.12));
  }
  return ground(merged(parts));
}
function shellAGeo() { return ground(tint(new THREE.SphereGeometry(0.7, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), 0xffffff)); }
function shellBGeo() {
  return ground(merged([
    at(tint(new THREE.TorusGeometry(0.38, 0.16, 5, 8), 0xffffff), 0, 0.28, 0, Math.PI / 2, 0, 0),
    at(tint(new THREE.ConeGeometry(0.22, 0.45, 6), 0xffffff), 0, 0.55, 0),
  ]));
}
function shellCGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.62, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), 0xffffff), 0, 0.15, 0),
    at(tint(new THREE.SphereGeometry(0.5, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.45), 0xffffff), 0, 0.2, 0.15, -0.8, 0, 0),
  ]));
}
function lanternGeo() {
  return ground(merged([
    at(tint(new THREE.CylinderGeometry(0.05, 0.07, 0.7, 5), 0xffffff), 0, 0.35, 0),
    at(tint(new THREE.SphereGeometry(0.16, 6, 5), 0xffffff), 0, 0.78, 0),
  ]));
}
function lanternGlowGeo() { return ground(tint(new THREE.SphereGeometry(0.22, 6, 5), 0xffffff)); }
function buntingGeo() { return ground(tint(new THREE.ConeGeometry(0.12, 0.28, 3), 0xffffff)); }
function stoneGeo() { return ground(tint(new THREE.SphereGeometry(0.22, 6, 4), 0xffffff)); }
function fountainGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.9, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), 0xf3e2cf), 0, 0.2, 0, 0.4, 0, 0, 1.3, 0.7, 1.1),
    at(tint(new THREE.SphereGeometry(0.85, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.48), 0xe7d3b8), 0, 0.55, 0, 2.2, 0, 0.2, 1.25, 0.55, 1.05),
  ]));
}
function pearlGeo() { return tint(new THREE.SphereGeometry(0.22, 8, 6), 0xf7fbff); }
function fishGeo() { return ground(tint(new THREE.SphereGeometry(0.16, 6, 4), 0xffffff)); }
function tangGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.2, 6, 4), 0xffffff), 0, 0.12, 0, 0, 0, 0, 1.6, 0.45, 0.7),
    at(tint(new THREE.ConeGeometry(0.08, 0.18, 4), 0xffffff), 0, 0.12, -0.28, Math.PI / 2, 0, 0),
  ]));
}
function jellyGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.28, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), 0xffffff), 0, 0.2, 0),
    at(tint(new THREE.CylinderGeometry(0.02, 0.015, 0.45, 4), 0xffffff), 0.08, -0.1, 0),
    at(tint(new THREE.CylinderGeometry(0.02, 0.015, 0.5, 4), 0xffffff), -0.08, -0.12, 0.04),
  ]));
}
function turtleGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.28, 6, 5), 0xffffff), 0, 0.22, 0, 0, 0, 0, 1.3, 0.55, 1),
    at(tint(new THREE.SphereGeometry(0.1, 5, 4), 0xffffff), 0, 0.16, 0.32),
  ]));
}
function pufferGeo() { return ground(tint(new THREE.IcosahedronGeometry(0.22, 0), 0xffffff)); }
function horseGeo() {
  return ground(merged([
    at(tint(new THREE.CylinderGeometry(0.04, 0.05, 0.35, 5), 0xffffff), 0, 0.2, 0, 0.4, 0, 0),
    at(tint(new THREE.SphereGeometry(0.08, 5, 4), 0xffffff), 0.08, 0.4, 0.05),
    at(tint(new THREE.BoxGeometry(0.02, 0.16, 0.08), 0xffffff), -0.02, 0.08, -0.04),
  ]));
}
function whaleGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.55, 7, 5), 0xffffff), 0, 0.4, 0, 0, 0, 0, 0.7, 0.55, 2.2),
    at(tint(new THREE.BoxGeometry(1.1, 0.08, 0.35), 0xffffff), 0, 0.45, -1.05),
  ]));
}
function mantaGeo() {
  return ground(merged([
    at(tint(new THREE.SphereGeometry(0.35, 6, 4), 0xffffff), 0, 0.12, 0, 0, 0, 0, 2.4, 0.12, 1.3),
    at(tint(new THREE.BoxGeometry(0.15, 0.05, 0.45), 0xffffff), 0, 0.12, -0.55),
  ]));
}

const STAND = {
  ClamFountain: fountainGeo,
  HouseShellA: shellAGeo,
  HouseShellB: shellBGeo,
  HouseShellC: shellCGeo,
  CoralPlate: plateGeo,
  CoralStaghorn: stagGeo,
  CoralBrain: brainGeo,
  SeaFan: fanGeo,
  AnemoneClump: anemoneGeo,
  JellyLantern: lanternGeo,
  KelpBunting: buntingGeo,
  PearlPathStone: stoneGeo,
  SeagrassTuft: grassGeo,
  WhaleShark: whaleGeo,
  MantaRay: mantaGeo,
  SeaTurtle: turtleGeo,
  MoonJelly: jellyGeo,
  Clownfish: fishGeo,
  BlueTang: tangGeo,
  Pufferfish: pufferGeo,
  Seahorse: horseGeo,
};

/** Procedural stand-in for one slot. Always returns a geometry, even with no GLB. */
export function decorStandIn(name) {
  const fn = STAND[name];
  return fn ? fn() : null;
}

export function interactableZones(plan) {
  const zones = [];
  const add = (x, z, r = 3) => { if (Number.isFinite(x) && Number.isFinite(z)) zones.push({ x, z, r }); };
  add(plan.x, plan.z, 3);
  for (const s of plan.stalls || []) add(s.x, s.z, 3);
  add(plan.chest?.x, plan.chest?.z, 3);
  add(plan.vendor?.x, plan.vendor?.z, 3.4);
  add(plan.armourer?.x, plan.armourer?.z, 3.4);
  add(plan.hall?.x, plan.hall?.z, 3.6);
  add(plan.spawn?.x, plan.spawn?.z, 3);
  add(plan.range?.sign?.x, plan.range?.sign?.z, 3);
  add(plan.ability?.x, plan.ability?.z, 3.4);
  add(plan.bench?.x, plan.bench?.z, 3);
  if (plan.plot) {
    add(plan.plot.x, plan.plot.z, 3);
    add(plan.plot.x + 4.3, plan.plot.z, 3);
  }
  return zones;
}

function tooClose(zones, x, z, pad = 0) {
  for (let i = 0; i < zones.length; i++) {
    const q = zones[i];
    if ((q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + pad) ** 2) return true;
  }
  return false;
}

function onTerrace(plan, x, z, pad = 1.0) {
  for (const t of plan?.terraces || []) {
    if (Math.abs(x - t.x) <= t.hw + pad && Math.abs(z - t.z) <= t.hd + pad) return true;
  }
  return false;
}

function seat(world, plan, x, z) {
  return { x, z, y: havenFloorAt(world, plan, x, z) };
}

/** Fixed spots on the Home Plot for bought cosmetics. Clear of the den centre and the bench.
 *  They sit on the north-east to south-east rim: the near side for the usual chase camera (which looks south
 *  as the player arrives from the plaza) and clear of the tall pink sea fan on the north rim.
 *  `ry` turns a piece to follow the rim. */
export function plotCosmeticSpots(plan) {
  const p = plan?.plot;
  if (!p) return {};
  const atP = (dx, dz, ry = 0) => ({ x: +(p.x + dx).toFixed(2), z: +(p.z + dz).toFixed(2), ry });
  return {
    miniFountain: atP(2.75, -2.0),
    jellyLantern: atP(1.05, 2.9),
    pearlPath: atP(2.35, 2.35, 0.79),
    coralGarden: atP(-2.45, 2.0),
    kelpBunting: atP(3.1, 0.55, 1.4),
  };
}

function pushStone(out, world, plan, x, z, rot, s) {
  const p = seat(world, plan, x, z);
  out.push({ ...p, rot, s, seat: true });
}

function ensurePlazaTop(world, plan) {
  if (world.havenPlazaTop || !plan?.plaza) return;
  const piece = coralhavenPiece('PlazaMedallion');
  const floorY = world.heightAt(plan.x, plan.z);
  if (!piece?.base) return;
  if (!piece.base.boundingBox) piece.base.computeBoundingBox();
  world.havenPlazaTop = {
    x: plan.x, z: plan.z, r: plan.plaza.r,
    y: floorY - PLAZA_SINK + piece.base.boundingBox.max.y * PLAZA_Y_SCALE,
  };
}

/** Horizontal reach of a decor piece at scale 1 (bounding radius in x/z). */
const _footCache = new Map();
export function decorFoot(type) {
  if (_footCache.has(type)) return _footCache.get(type);
  const g = coralhavenSlot(type)?.base;
  let f = 0.6;
  if (g) {
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox;
    f = Math.max(Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z));
  }
  _footCache.set(type, f);
  return f;
}

/**
 * Spread the decor reef so pieces sit beside each other instead of stacking.
 * Each piece keeps a footprint circle (reach x scale); overlapping pairs are pushed apart
 * along the line between them over several passes, with a small gap. Pieces never move onto
 * terraces, into the channel, onto the plaza or within 3 m of an interactable, and fixed
 * dressing (path stones, house shells, lanterns, gardens, fountain) pushes coral away.
 * Deterministic: no random numbers, fixed pass count.
 */
function separateReef(world, plan, coral, gardens, stones, shells, lanterns, fountain, fountainZone, zones, houseZones) {
  const cx = plan.x, cz = plan.z;
  const plaza = plan.plaza;
  const items = [];
  for (const type of Object.keys(coral)) {
    for (const c of coral[type]) items.push({ it: c, r: decorFoot(type) * (c.s || 1) * (type === 'SeagrassTuft' ? 0.8 : 1) });
  }
  const fixed = [];
  for (const q of stones || []) fixed.push({ x: q.x, z: q.z, r: 0.32 });
  for (const q of shells || []) fixed.push({ x: q.x, z: q.z, r: 1.9 });
  for (const q of lanterns || []) fixed.push({ x: q.x, z: q.z, r: 0.35 });
  for (const q of gardens || []) fixed.push({ x: q.x, z: q.z, r: decorFoot('AnemoneClump') * (q.s || 1) });
  if (fountain) fixed.push({ x: fountain.x, z: fountain.z, r: 2.2 });
  const valid = (x, z) => {
    const lx = x - cx, lz = z - cz;
    const rad = Math.hypot(lx, lz);
    if (rad > 47.5 || rad < 6.5) return false;
    if (lz < -8 && Math.abs(lx) < 16) return false;
    if (tooClose(zones, x, z)) return false;
    if (onTerrace(plan, x, z, 1.1)) return false;
    if (tooClose(houseZones, x, z)) return false;
    if ((x - fountainZone.x) ** 2 + (z - fountainZone.z) ** 2 < fountainZone.r * fountainZone.r) return false;
    if (plan.range && (x - plan.range.x) ** 2 + (z - plan.range.z) ** 2 < 16) return false;
    if (plaza && rad < (plaza.r || 0) + 0.4) return false;
    return true;
  };
  const GAP = 0.12;
  const tryMove = (p, nx, nz) => {
    if (!valid(nx, nz)) return false;
    p.it.x = nx; p.it.z = nz;
    return true;
  };
  for (let pass = 0; pass < 80; pass++) {
    let moved = 0;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        const need = a.r + b.r + GAP;
        let dx = b.it.x - a.it.x, dz = b.it.z - a.it.z;
        let d = Math.hypot(dx, dz);
        if (d >= need) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1e-4; }
        const push = (need - d) * 0.5 + 0.002;
        const ux = dx / d, uz = dz / d;
        const ax = a.it.x - ux * push, az = a.it.z - uz * push;
        const bx = b.it.x + ux * push, bz = b.it.z + uz * push;
        const okA = valid(ax, az), okB = valid(bx, bz);
        if (okA && okB) { a.it.x = ax; a.it.z = az; b.it.x = bx; b.it.z = bz; moved++; }
        else if (okB) { if (tryMove(b, b.it.x + ux * push * 2, b.it.z + uz * push * 2)) moved++; }
        else if (okA) { if (tryMove(a, a.it.x - ux * push * 2, a.it.z - uz * push * 2)) moved++; }
        else {
          const sx = -uz, sz = ux;
          if (tryMove(b, b.it.x + sx * push, b.it.z + sz * push)) moved++;
          else if (tryMove(a, a.it.x - sx * push, a.it.z - sz * push)) moved++;
        }
      }
      for (const f of fixed) {
        const need = a.r + f.r + GAP * 0.5;
        let dx = a.it.x - f.x, dz = a.it.z - f.z;
        let d = Math.hypot(dx, dz);
        if (d >= need) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1e-4; }
        const push = need - d + 0.002;
        if (tryMove(a, a.it.x + (dx / d) * push, a.it.z + (dz / d) * push)) moved++;
      }
    }
    if (!moved) break;
  }
  // Anything still stacked (boxed in by the channel, a terrace or an interactable) moves to the
  // nearest open patch of sand found on a small spiral search.
  const clearAt = (p, x, z) => {
    if (!valid(x, z)) return false;
    for (const q of items) {
      if (q === p) continue;
      if ((q.it.x - x) ** 2 + (q.it.z - z) ** 2 < (q.r + p.r + GAP) ** 2) return false;
    }
    for (const f of fixed) {
      if ((f.x - x) ** 2 + (f.z - z) ** 2 < (f.r + p.r + GAP * 0.5) ** 2) return false;
    }
    return true;
  };
  const stacked = (p) => {
    for (const q of items) {
      if (q === p) continue;
      if ((q.it.x - p.it.x) ** 2 + (q.it.z - p.it.z) ** 2 < ((q.r + p.r + GAP) * 0.92) ** 2) return true;
    }
    return false;
  };
  for (let round = 0; round < 3; round++) {
    let any = false;
    for (const p of items) {
      if (!stacked(p)) continue;
      let done = false;
      for (let ring = 1; ring <= 48 && !done; ring++) {
        const rad = ring * 0.6;
        const steps = 8 + ring * 4;
        const off = (p.it.x * 0.37 + p.it.z * 0.71) % (Math.PI * 2);
        for (let k = 0; k < steps && !done; k++) {
          const a = off + (k / steps) * Math.PI * 2;
          const x = p.it.x + Math.cos(a) * rad, z = p.it.z + Math.sin(a) * rad;
          if (clearAt(p, x, z)) { p.it.x = x; p.it.z = z; done = true; any = true; }
        }
      }
    }
    if (!any) break;
  }
  for (const p of items) p.it.y = havenFloorAt(world, plan, p.it.x, p.it.z);
}

export function planHavenDecor(world, plan) {
  ensurePlazaTop(world, plan);
  const seed = (world.seed >>> 0) || 1;
  const zones = interactableZones(plan);
  const cx = plan.x, cz = plan.z;
  // East of Nana, still on the plaza, so the south arch and the north channel stay open.
  const fountain = seat(world, plan, cx + 3.55, cz + 0.35);
  fountain.rot = -0.4;
  fountain.seat = true;
  const fountainZone = { x: fountain.x, z: fountain.z, r: 1.7 };

  const stones = [];
  const pushIf = (x, z, rot, s, salt) => {
    if (tooClose(zones, x, z, 0.05)) return;
    if ((x - fountain.x) ** 2 + (z - fountain.z) ** 2 < 1.7 * 1.7) return;
    const lx = x - cx, lz = z - cz;
    if (lz < -7 && Math.abs(lx) < 6) return;
    pushStone(stones, world, plan, x, z, rot, s);
    void salt;
  };
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    pushIf(cx + Math.cos(a) * 4.7, cz + Math.sin(a) * 4.7, a, 0.72 + unit(seed, 400 + i) * 0.35, i);
  }
  const spokes = [[0.35, 1], [-1, 0.12], [1, -0.08]];
  for (let s = 0; s < spokes.length; s++) {
    const dx = spokes[s][0], dz = spokes[s][1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    for (let k = 0; k < 8; k++) {
      const dist = 8.2 + k * 2.4;
      const side = (k % 2 ? 0.85 : -0.85);
      const x = cx + (dx / len) * dist + nx * side;
      const z = cz + (dz / len) * dist + nz * side;
      if ((x - cx) ** 2 + (z - cz) ** 2 > 46 * 46) continue;
      pushIf(x, z, Math.atan2(dx, dz), 0.68 + unit(seed, 500 + s * 20 + k) * 0.45, k);
    }
  }

  const homes = plan.homes || [];
  const houseZones = homes.map((h) => ({ x: h.x, z: h.z, r: 2.55 }));
  const coral = {};
  for (const type of Object.keys(CORAL_WANT)) coral[type] = [];
  const placed = [];
  let n = 0;
  for (let i = 0; n < 520 && i < 5000; i++) {
    const u = unit(seed, 1000 + i);
    const v = unit(seed, 2000 + i);
    const ang = u * Math.PI * 2;
    const rad = 7.8 + Math.pow(v, 1.32) * 38;
    const lx = Math.sin(ang) * rad;
    const lz = Math.cos(ang) * rad;
    if (lz < -8 && Math.abs(lx) < 16) continue;
    const x = cx + lx, z = cz + lz;
    if (tooClose(zones, x, z)) continue;
    if (onTerrace(plan, x, z, 1.1)) continue;
    if (tooClose(houseZones, x, z)) continue;
    if ((x - fountainZone.x) ** 2 + (z - fountainZone.z) ** 2 < fountainZone.r * fountainZone.r) continue;
    if (plan.range && (x - plan.range.x) ** 2 + (z - plan.range.z) ** 2 < 16) continue;
    let near = false;
    for (let p = Math.max(0, placed.length - 40); p < placed.length; p++) {
      if ((placed[p].x - x) ** 2 + (placed[p].z - z) ** 2 < 1.35 * 1.35) { near = true; break; }
    }
    if (near) continue;
    const keys = Object.keys(CORAL_WANT);
    let type = keys[hash(seed, 3000 + i) % keys.length];
    if (coral[type].length >= CORAL_WANT[type]) {
      type = keys.find((k) => coral[k].length < CORAL_WANT[k]);
      if (!type) break;
    }
    const tints = CORAL_TINT[type];
    const item = {
      ...seat(world, plan, x, z),
      rot: unit(seed, 4000 + i) * Math.PI * 2,
      tilt: (unit(seed, 5000 + i) - 0.5) * 0.35,
      s: 0.85 + unit(seed, 6000 + i) * 0.75,
      tint: tints[hash(seed, 7000 + i) % tints.length],
      seat: true,
    };
    coral[type].push(item);
    placed.push(item);
    n++;
  }

  const shells = [];
  const lanterns = [];
  const gardens = [];
  const shellNames = ['HouseShellA', 'HouseShellB', 'HouseShellC'];
  homes.forEach((h, i) => {
    const face = h.rot || 0;
    const fx = Math.sin(face), fz = Math.cos(face);
    const sx = Math.cos(face), sz = -Math.sin(face);
    shells.push({
      slot: shellNames[i % 3],
      ...seat(world, plan, h.x, h.z),
      rot: face,
      s: 0.96 + (i % 3) * 0.08,
      seat: true,
    });
    const lantern = seat(world, plan, h.x + sx * 1.15 + fx * 0.55, h.z + sz * 1.15 + fz * 0.55);
    if (!tooClose(zones, lantern.x, lantern.z, 0)) lanterns.push({ ...lantern, rot: face, s: 0.85, seat: true });
    const garden = seat(world, plan, h.x + fx * 1.85, h.z + fz * 1.85);
    if (!tooClose(zones, garden.x, garden.z, 0)) {
      gardens.push({
        ...garden,
        rot: face,
        tilt: 0.05,
        s: 0.95,
        tint: CORAL_TINT.AnemoneClump[i % 4],
        seat: true,
      });
    }
  });

  separateReef(world, plan, coral, gardens, stones, shells, lanterns, fountain, fountainZone, zones, houseZones);

  const flags = [];
  const pairs = [];
  const usedPairs = new Set();
  for (let i = 0; i < homes.length; i++) {
    for (let j = i + 1; j < homes.length; j++) {
      const d = Math.hypot(homes[i].x - homes[j].x, homes[i].z - homes[j].z);
      if (d >= 4 && d < 18) pairs.push({ i, j, d });
    }
  }
  pairs.sort((p, q) => p.d - q.d);
  const maxStrings = Math.min(6, pairs.length);
  const perSpan = maxStrings >= 6 ? 2 : 3;
  for (let sIdx = 0; sIdx < pairs.length && usedPairs.size < maxStrings; sIdx++) {
    const { i, j, d } = pairs[sIdx];
    const key = `${i}:${j}`;
    if (usedPairs.has(key)) continue;
    usedPairs.add(key);
    const a = homes[i], b = homes[j];
    const dx = b.x - a.x, dz = b.z - a.z;
    const ya = havenFloorAt(world, plan, a.x, a.z);
    const yb = havenFloorAt(world, plan, b.x, b.z);
    // KelpBunting runs along +X (4.1 m wide), so align +X with (dx, dz).
    const rot = Math.atan2(-dz, dx);
    const segScale = Math.max(0.42, Math.min(0.95, (d * 0.82) / (perSpan * 4.1)));
    for (let k = 0; k < perSpan; k++) {
      const u = (k + 0.5) / perSpan;
      const x = a.x + dx * u;
      const z = a.z + dz * u;
      const sag = Math.sin(Math.PI * u) * 0.22;
      flags.push({
        x, z,
        y: ya + (yb - ya) * u + 1.78 - sag,
        rot,
        s: segScale,
        ph: k + sIdx,
        seat: false,
      });
    }
  }

  const life = [];
  function addLife(kind, x, z, extra) {
    const p = seat(world, plan, x, z);
    life.push({ kind, ...p, cx: plan.x, cz: plan.z, fy: havenFloorAt(world, plan, plan.x, plan.z), ...extra });
  }
  gardens.forEach((g, gi) => {
    for (let k = 0; k < 3; k++) addLife('Clownfish', g.x, g.z, { rot: g.rot + k, ph: gi * 1.7 + k, s: 0.78 });
  });
  for (let s = 0; s < 2; s++) {
    const n = s === 0 ? 10 : 12;
    const r = s === 0 ? 9.2 : 12.4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      addLife('BlueTang', cx + Math.cos(a) * r, cz + Math.sin(a) * r, { ph: i * 0.4 + s, r, school: s, s: 0.82 });
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    const r = 16 + (i % 3) * 3.5;
    addLife('MoonJelly', cx + Math.cos(a) * r, cz + Math.sin(a) * r, { ph: i * 0.8, s: 0.72 + (i % 3) * 0.14 });
  }
  addLife('SeaTurtle', cx + 22, cz + 4, { ph: 0.2, r: 22, s: 0.65 });
  addLife('SeaTurtle', cx - 18, cz + 14, { ph: 2.1, r: 24, s: 0.58 });
  addLife('Pufferfish', cx + 18, cz - 10, { ph: 0.3, s: 0.85 });
  addLife('Pufferfish', cx - 16, cz + 16, { ph: 1.1, s: 0.85 });
  addLife('Seahorse', cx + 14, cz + 20, { ph: 0.6, s: 0.75 });
  addLife('Seahorse', cx - 22, cz - 6, { ph: 1.8, s: 0.75 });
  addLife('WhaleShark', cx + 46, cz, { ph: 0.6, r: 44, s: 1.25 });
  addLife('MantaRay', cx + 34, cz + 8, { ph: 0.3, r: 34, s: 1.0 });
  addLife('MantaRay', cx - 30, cz + 12, { ph: 2.4, r: 32, s: 0.88 });

  let coralCount = gardens.length;
  for (const k in coral) coralCount += coral[k].length;

  return { fountain, stones, coral, shells, lanterns, gardens, flags, life, coralCount, zones };
}

/** Occasional slow backward loop for a manta, about once every 75 s per animal, lasting ~7 s.
 *  Eased in and out so the pitch starts and ends level with no pop. */
function mantaSomersault(t, ph) {
  const period = 75;
  const dur = 7.2;
  const local = (t + ph * 11.3) % period;
  if (local >= dur) return 0;
  const u = local / dur;
  const e = u * u * u * (u * (u * 6 - 15) + 10); // smootherstep
  return -e * Math.PI * 2;
}

/** Pose of one ambient creature at time t. Writes into `out` so the frame loop allocates nothing. */
export function lifePosition(item, t, out) {
  const o = out || { x: 0, y: 0, z: 0, ry: 0, rx: 0, s: 1 };
  const ph = item.ph || 0;
  const base = item.y || 0;
  o.s = item.s || 1;
  o.rx = 0;
  o.rz = 0;
  if (item.kind === 'Clownfish') {
    const w = Math.sin(t * 1.7 + ph) * 0.55;
    o.x = item.x + Math.sin(item.rot || 0) * w;
    o.z = item.z + Math.cos(item.rot || 0) * w;
    o.y = base + 0.55 + Math.sin(t * 3.1 + ph) * 0.05;
    o.ry = (item.rot || 0) + Math.sin(t * 1.7 + ph);
  } else if (item.kind === 'BlueTang') {
    const ang = t * 0.28 + ph;
    const r = item.r || 10;
    o.x = item.cx + Math.cos(ang) * r;
    o.z = item.cz + Math.sin(ang) * r;
    o.y = item.fy + 3.3 + Math.sin(t * 0.8 + ph) * 0.12;
    o.ry = -ang;
  } else if (item.kind === 'MoonJelly') {
    o.x = item.x + Math.sin(t * 0.15 + ph) * 0.8;
    o.z = item.z + Math.cos(t * 0.12 + ph) * 0.6;
    o.y = item.fy + 3.4 + Math.sin(t * 0.45 + ph) * 0.9;
    o.ry = t * 0.1 + ph;
    o.s = (item.s || 1) * (1 + Math.sin(t * 1.4 + ph) * 0.06);
  } else if (item.kind === 'SeaTurtle') {
    const ang = t * 0.09 + ph;
    const r = item.r || 22;
    o.x = item.cx + Math.cos(ang) * r;
    o.z = item.cz + Math.sin(ang) * r * 0.86;
    o.y = item.fy + 2.7;
    o.ry = -ang;
  } else if (item.kind === 'Pufferfish' || item.kind === 'Seahorse') {
    o.x = item.x + Math.sin(t * 0.4 + ph) * 0.25;
    o.z = item.z + Math.cos(t * 0.35 + ph) * 0.2;
    o.y = item.y + (item.kind === 'Seahorse' ? 0.75 : 0.55) + Math.sin(t * 1.2 + ph) * 0.1;
    o.ry = ph + t * 0.2;
  } else if (item.kind === 'WhaleShark') {
    const ang = t * 0.035 + ph;
    const r = item.r || 48;
    o.x = item.cx + Math.cos(ang) * r;
    o.z = item.cz + Math.sin(ang) * r * 0.8;
    o.y = item.fy + 7.2 + Math.sin(t * 0.45 + ph) * 0.10;
    o.ry = -ang;
    // steady circle, so a steady gentle bank into the turn (local +X points away from the centre)
    o.rz = 0.10 + Math.sin(t * 0.21 + ph) * 0.03;
  } else if (item.kind === 'MantaRay') {
    const ang = t * 0.07 + ph;
    const r = item.r || 36;
    o.x = item.cx + Math.cos(ang) * r;
    o.z = item.cz + Math.sin(ang) * r * 0.9;
    // gentle bob, rising a little on each downstroke
    o.y = item.fy + 5.6 + Math.sin(t * 3.1 + ph * 2.3) * 0.10 + Math.sin(t * 0.33 + ph) * 0.18;
    o.ry = -ang;
    o.rx = Math.sin(t * 0.5 + ph) * 0.05;
    o.rz = 0.16 + Math.sin(t * 0.27 + ph) * 0.05;
    o.rx += mantaSomersault(t, ph);
  } else {
    o.x = item.x; o.y = base; o.z = item.z; o.ry = 0;
  }
  return o;
}


// ---------------------------------------------------------------------------
// Whale shark and manta ray swimming (vertex shader, no extra draw calls).
// Both are single static meshes drawn as InstancedMesh, so the swim is a smooth bend of the
// vertices in the vertex shader, driven by one shared clock plus a per-instance phase.
// Local axes (Blender -Y forward becomes +Z): +Z is the head, X is across, Y is up.
//  - Whale shark: side-to-side (X) tail sweep. The bend starts behind the head and grows
//    toward the tail, so the broad head barely moves. Pectoral fins make a small slow flap.
//  - Manta ray: up-and-down (Y) wing beat that travels from the body out to the wing tips,
//    with a short glide (smaller beats) every few strokes, plus a gentle cephalic-fin curl.
const SWIM_KINDS = new Set(['WhaleShark', 'MantaRay', 'Clownfish', 'BlueTang', 'Pufferfish', 'Seahorse', 'MoonJelly', 'SeaTurtle']);

const WHALE_SWIM_GLSL = `
{
  float wsS = clamp((4.42 - position.z) / 8.92, 0.0, 1.0);
  float wsA = uSwim.x * 2.7 + aSwimPhase;
  float wsTail = smoothstep(0.22, 1.0, wsS);
  wsTail *= wsTail;
  float wsLat = sin(wsA - wsS * 3.4) * wsTail * 0.62;
  // slight whole-body sway, kept tiny so the head stays steady
  wsLat += sin(wsA) * 0.025 * (1.0 - wsS);
  transformed.x += wsLat * uSwim.y;
  // pectoral fins: out past the body sides, just behind the head
  float wsPec = smoothstep(1.25, 2.2, abs(position.x))
    * smoothstep(-0.4, 0.6, position.z) * (1.0 - smoothstep(2.3, 3.0, position.z));
  transformed.y += sin(wsA * 0.5 + 1.2) * wsPec * 0.10 * uSwim.y;
}`;

const MANTA_SWIM_GLSL = `
{
  float mrU = clamp(abs(position.x) / 2.85, 0.0, 1.0);
  float mrA = uSwim.x * 3.1 + aSwimPhase;
  // glide: every few beats the strokes ease off for a moment, then build again
  float mrGlide = 0.66 + 0.34 * sin(uSwim.x * 0.62 + aSwimPhase * 1.7);
  float mrWing = smoothstep(0.10, 1.0, mrU);
  mrWing = mrWing * mrWing * (3.0 - 2.0 * mrWing) * 0.35 + mrWing * 0.65;
  // wave travels from the body out to the tip, and the trailing edge lags a little
  float mrLag = mrU * 2.3 + clamp((0.6 - position.z) / 2.6, 0.0, 1.0) * mrU * 0.7;
  transformed.y += sin(mrA - mrLag) * mrWing * 0.50 * mrGlide * uSwim.y;
  // cephalic fins: the two horns in front of the head, |x| about 0.3-0.5, z beyond the front edge
  float mrCeph = smoothstep(1.22, 1.75, position.z)
    * smoothstep(0.22, 0.32, abs(position.x)) * (1.0 - smoothstep(0.52, 0.66, abs(position.x)));
  float mrCurl = sin(uSwim.x * 0.9 + aSwimPhase) * 0.5 + 0.5;
  transformed.y -= mrCurl * mrCeph * 0.07 * uSwim.y;
  transformed.z -= mrCurl * mrCeph * 0.05 * uSwim.y;
}`;


// Small reef fish: side-to-side tail swim. A body wave starts behind the head and grows toward the
// tail, so the head stays steady and the tail sweeps. Seahorse sways gently along its upright body.
const FISH_SWIM_GLSL = `
{
  float fsS = clamp((0.30 - position.z) / 0.64, 0.0, 1.0);
  float fsA = uSwim.x * 7.2 + aSwimPhase;
  float fsTail = smoothstep(0.18, 1.0, fsS);
  fsTail = fsTail * fsTail * 0.75 + fsTail * 0.25;
  float fsLat = sin(fsA - fsS * 3.2) * fsTail * 0.075;
  fsLat += sin(fsA) * 0.006 * (1.0 - fsS);
  transformed.x += fsLat * uSwim.y;
}`;

const SEAHORSE_SWIM_GLSL = `
{
  float shS = clamp((0.86 - position.y) / 0.86, 0.0, 1.0);
  float shA = uSwim.x * 3.4 + aSwimPhase;
  float shW = smoothstep(0.05, 1.0, shS);
  transformed.x += sin(shA - shS * 2.4) * shW * 0.035 * uSwim.y;
  transformed.z += sin(shA * 0.5 + 0.8) * shW * 0.012 * uSwim.y;
}`;

// Moon jelly: the bell contracts and relaxes (narrower and a little taller on the squeeze),
// tentacles trail and sway more toward their tips, and the whole jelly bobs gently.
const JELLY_SWIM_GLSL = `
{
  float mjA = uSwim.x * 2.3 + aSwimPhase;
  float mjPulse = sin(mjA);
  float mjBell = smoothstep(0.34, 0.62, position.y);
  float mjSqueeze = mjPulse * 0.5 + 0.5;
  transformed.x -= position.x * mjSqueeze * 0.16 * mjBell * uSwim.y;
  transformed.z -= position.z * mjSqueeze * 0.16 * mjBell * uSwim.y;
  transformed.y += mjSqueeze * 0.05 * mjBell * uSwim.y;
  float mjTent = (1.0 - smoothstep(0.05, 0.42, position.y)) * (1.0 - mjBell);
  float mjTip = 1.0 - clamp(position.y / 0.45, 0.0, 1.0);
  transformed.x += sin(mjA - 1.1 - mjTip * 1.6) * mjTent * (0.03 + 0.07 * mjTip) * uSwim.y;
  transformed.z += cos(mjA * 0.8 - mjTip * 1.3 + aSwimPhase) * mjTent * (0.02 + 0.05 * mjTip) * uSwim.y;
  transformed.y += sin(mjA - 0.6) * 0.045 * uSwim.y;
}`;

// Sea turtle: slow front-flipper strokes that sweep down and back, small rear-flipper kicks,
// a slight head sway, and a gentle glide where the strokes ease off.
const TURTLE_SWIM_GLSL = `
{
  float tuA = uSwim.x * 1.7 + aSwimPhase;
  float tuGlide = 0.72 + 0.28 * sin(uSwim.x * 0.45 + aSwimPhase);
  float tuStroke = sin(tuA);
  float tuFront = smoothstep(0.62, 1.15, abs(position.x)) * smoothstep(-0.15, 0.35, position.z);
  float tuSpan = clamp((abs(position.x) - 0.62) / 0.83, 0.0, 1.0);
  transformed.y += tuStroke * tuFront * tuSpan * 0.30 * tuGlide * uSwim.y;
  transformed.z -= tuStroke * tuFront * tuSpan * 0.10 * tuGlide * uSwim.y;
  float tuRear = smoothstep(0.55, 0.95, abs(position.x)) * (1.0 - smoothstep(-0.95, -0.55, position.z)) * (1.0 - smoothstep(-0.2, 0.1, position.z));
  transformed.y += sin(tuA + 1.4) * tuRear * 0.08 * uSwim.y;
  float tuHead = smoothstep(0.78, 1.05, position.z);
  transformed.x += sin(tuA * 0.5 + 0.4) * tuHead * 0.035 * uSwim.y;
  transformed.y += sin(tuA) * 0.018 * uSwim.y;
}`;

const LIFE_SWIM_GLSL = {
  WhaleShark: WHALE_SWIM_GLSL,
  MantaRay: MANTA_SWIM_GLSL,
  Clownfish: FISH_SWIM_GLSL,
  BlueTang: FISH_SWIM_GLSL,
  Pufferfish: FISH_SWIM_GLSL,
  Seahorse: SEAHORSE_SWIM_GLSL,
  MoonJelly: JELLY_SWIM_GLSL,
  SeaTurtle: TURTLE_SWIM_GLSL,
};

function swimMat(village, kind, uniform) {
  const m = village.keepMat(toonMat({ vertexColors: true }));
  const body = LIFE_SWIM_GLSL[kind] || MANTA_SWIM_GLSL;
  addPatch(m, 'havenSwim_' + kind, (sh) => {
    sh.uniforms.uSwim = uniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uSwim;\nattribute float aSwimPhase;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + body);
  });
  return m;
}

function addSwimPhase(mesh, items) {
  const arr = new Float32Array(Math.max(1, mesh.instanceMatrix.count));
  items.forEach((it, i) => { arr[i] = (it.ph || 0) * 2.3; });
  mesh.geometry.setAttribute('aSwimPhase', new THREE.InstancedBufferAttribute(arr, 1));
}

function geoFor(name) {
  const slot = coralhavenSlot(name);
  if (slot?.base) return slot.base;
  return decorStandIn(name);
}

function swayMat(village, uniform) {
  const m = village.keepMat(toonMat({ vertexColors: true, side: THREE.DoubleSide }));
  addPatch(m, 'havenSway', (sh) => {
    sh.uniforms.uSwayT = uniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uSwayT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float swayH = max(transformed.y, 0.0);
        transformed.x += sin(uSwayT.x + transformed.z * 2.5) * swayH * 0.16;
        transformed.z += cos(uSwayT.y + transformed.x * 1.7) * swayH * 0.05;`);
  });
  return m;
}

function paint(mesh, items, colorOf) {
  const c = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    c.setHex(colorOf(items[i], i));
    mesh.setColorAt(i, c);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function makeInstances(village, geo, mat, capacity) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
  mesh.count = 0;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function hideAt(mesh, dummy, index) {
  dummy.position.set(0, -80, 0);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.setScalar(0.0001);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function writeItems(mesh, items, dummy, lift = 0, tail = 0) {
  const n = items.length;
  const cap = n + tail;
  mesh.count = Math.max(cap, 1);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    dummy.position.set(it.x, (it.y || 0) + lift, it.z);
    dummy.rotation.set(it.tilt || 0, it.rot || 0, it.roll || 0);
    dummy.scale.setScalar(it.s || 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  for (let i = n; i < mesh.count; i++) hideAt(mesh, dummy, i);
  mesh.instanceMatrix.needsUpdate = true;
}

export function addHavenDecor(village, world, plan) {
  const dress = village.dress;
  if (!dress || !plan) return;
  village._havenWorld = world;
  const layout = village.havenLayout || planHavenDecor(world, plan);
  village.havenLayout = layout;
  const dummy = village._dummy || (village._dummy = new THREE.Object3D());
  const swayU = { value: new THREE.Vector2() };
  village._swayU = swayU;
  const swimU = { value: new THREE.Vector2(0, 1) };
  village._swimU = swimU;
  village._swimMobile = typeof matchMedia === 'function'
    && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  const solid = village.keepMat(toonMat({ vertexColors: true }));
  const sway = swayMat(village, swayU);
  const glowMat = village.keepMat(toonMat({
    color: 0xd8fff8, emissive: 0x9fffee, emissiveIntensity: 0.85, transparent: true, opacity: 0.85, depthWrite: false,
  }));

  const vGlow = village.glowMat || glowMat;
  const fountainSlot = coralhavenSlot('ClamFountain');
  const hasFountainGlow = !!fountainSlot?.glow;
  const fountains = makeInstances(village, geoFor('ClamFountain'), solid, 2);
  fountains.name = 'ClamFountain';
  const pearl = makeInstances(village, hasFountainGlow ? fountainSlot.glow : pearlGeo(), hasFountainGlow ? vGlow : glowMat, 2);
  pearl.name = 'fountain-pearl';
  pearl.receiveShadow = false;
  writeItems(fountains, [layout.fountain], dummy, 0, 1);
  writeItems(pearl, [hasFountainGlow ? layout.fountain : { ...layout.fountain, y: layout.fountain.y + 0.55, s: 1 }], dummy, 0, 1);
  dress.add(fountains, pearl);

  const stoneSlot = coralhavenSlot('PearlPathStone');
  const stoneMesh = makeInstances(village, geoFor('PearlPathStone'), solid, layout.stones.length + 5);
  stoneMesh.name = 'PearlPathStone';
  writeItems(stoneMesh, layout.stones, dummy, 0, 5);
  paint(stoneMesh, layout.stones, (_it, i) => (stoneSlot?.base ? (i % 2 ? 0xffffff : 0xf4eee6) : (i % 2 ? 0xf4efe4 : 0xd7c4a4)));
  dress.add(stoneMesh);
  let stoneGlow = null;
  if (stoneSlot?.glow) {
    stoneGlow = makeInstances(village, stoneSlot.glow, vGlow, layout.stones.length + 5);
    stoneGlow.name = 'PearlPathStone-glow';
    stoneGlow.receiveShadow = false;
    writeItems(stoneGlow, layout.stones, dummy, 0, 5);
    dress.add(stoneGlow);
  }

  const coralMeshes = {};
  // Each coral type gets its own hue material so every piece can take its own vivid colour.
  const reefMats = new Map();
  const reefMatFor = (base) => {
    if (!reefMats.has(base)) reefMats.set(base, village.keepMat(patchReefHue(base.clone(), 'reefHue')));
    return reefMats.get(base);
  };
  const DECOR_HUES = {
    CoralPlate: { base: 318, picks: [0, 6, 3, 2, 6, 5, 8, 1, 6, 4, 7, 9] },
    CoralStaghorn: { base: 348, picks: [7, 6, 4, 0, 6, 3, 5, 2, 6, 8, 1, 9] },
    CoralBrain: { base: 276, picks: [1, 6, 3, 9, 6, 4, 0, 8, 6, 5, 2, 7] },
    SeaFan: { base: null, picks: [2, 6, 0, 9, 7, 6, 1, 4] },
    AnemoneClump: { base: null, picks: [4, 6, 5, 8, 6, 2, 3] },
  };
  for (const type of Object.keys(layout.coral)) {
    const hasGlb = !!coralhavenSlot(type)?.base;
    const items = type === 'AnemoneClump' ? layout.coral[type].concat(layout.gardens) : layout.coral[type];
    const tail = type === 'AnemoneClump' ? 1 : 0;
    const baseMat = (type === 'SeaFan' || type === 'SeagrassTuft' || type === 'AnemoneClump') ? sway : solid;
    const hueSpec = hasGlb ? DECOR_HUES[type] : null;
    const mat = hueSpec ? reefMatFor(baseMat) : baseMat;
    const mesh = makeInstances(village, geoFor(type), mat, items.length + tail);
    mesh.name = type;
    writeItems(mesh, items, dummy, 0, tail);
    paint(mesh, items, (it, i) => (hasGlb ? 0xffffff : (it.tint || 0xffffff)));
    if (hueSpec) {
      const slotGeo = coralhavenSlot(type)?.base;
      const baseHue = hueSpec.base ?? slotGeo?.userData?.reefBaseHue ?? 0;
      setReefHues(mesh, baseHue, hueSpec.picks);
    }
    dress.add(mesh);
    coralMeshes[type] = mesh;
  }

  const byShell = { HouseShellA: [], HouseShellB: [], HouseShellC: [] };
  for (const s of layout.shells) byShell[s.slot].push(s);
  for (const slot of Object.keys(byShell)) {
    const items = byShell[slot];
    if (!items.length) continue;
    const hasGlb = !!coralhavenSlot(slot)?.base;
    const mesh = makeInstances(village, geoFor(slot), solid, items.length);
    mesh.name = slot;
    writeItems(mesh, items, dummy, hasGlb ? 0.42 : 0);
    paint(mesh, items, () => (hasGlb ? 0xffffff : 0xf0d7c4));
    dress.add(mesh);
  }

  const lanternSlot = coralhavenSlot('JellyLantern');
  const hasLanternGlow = !!lanternSlot?.glow;
  const lanterns = makeInstances(village, geoFor('JellyLantern'), solid, layout.lanterns.length + 1);
  lanterns.name = 'JellyLantern';
  writeItems(lanterns, layout.lanterns, dummy, 0, 1);
  paint(lanterns, layout.lanterns, () => (lanternSlot?.base ? 0xffffff : 0xc9b8d4));
  const lglow = makeInstances(village, hasLanternGlow ? lanternSlot.glow : lanternGlowGeo(), hasLanternGlow ? vGlow : glowMat, layout.lanterns.length + 1);
  lglow.name = 'lantern-glow';
  lglow.receiveShadow = false;
  writeItems(lglow, hasLanternGlow ? layout.lanterns : layout.lanterns.map((it) => ({ ...it, y: it.y + 0.78, s: 1 })), dummy, 0, 1);
  dress.add(lanterns, lglow);

  const buntingGlb = !!coralhavenSlot('KelpBunting')?.base;
  const flags = makeInstances(village, geoFor('KelpBunting'), sway, Math.max(1, layout.flags.length + 5));
  flags.name = 'KelpBunting';
  writeItems(flags, layout.flags, dummy, 0, 5);
  paint(flags, layout.flags, (_it, i) => (buntingGlb ? 0xffffff : (i % 2 ? 0x85a35c : 0x5c8045)));
  dress.add(flags);

  const lifeMeshes = {};
  for (const kind of LIFE_SLOT_NAMES) {
    const items = layout.life.filter((q) => q.kind === kind);
    if (!items.length) continue;
    items.forEach((it, idx) => { it.slot = idx; });
    const lSlot = coralhavenSlot(kind);
    const hasGlb = !!lSlot?.base;
    const swim = SWIM_KINDS.has(kind);
    const mesh = makeInstances(village, geoFor(kind), swim ? swimMat(village, kind, swimU) : solid, items.length);
    if (swim) addSwimPhase(mesh, items);
    mesh.name = kind;
    mesh.receiveShadow = false;
    const tintHex = hasGlb ? 0xffffff : ({
      Clownfish: 0xf2a05a, BlueTang: 0x3d8fe0, MoonJelly: 0xd7c4f2, SeaTurtle: 0x6aaa72,
      Pufferfish: 0xf2c14e, Seahorse: 0xe07a9a, WhaleShark: 0x8ec9d6, MantaRay: 0x9fd0ea,
    }[kind] || 0xffffff);
    writeItems(mesh, items, dummy);
    paint(mesh, items, () => tintHex);
    dress.add(mesh);
    let glowMesh = null;
    if (lSlot?.glow) {
      // jelly bell glow is its own mesh; give it the same pulse so bell and glow stay together
      let glowUse = vGlow;
      if (swim && kind === 'MoonJelly') {
        glowUse = village.keepMat(vGlow.clone());
        glowUse._patches = [...(vGlow._patches || [])];
        const body = JELLY_SWIM_GLSL;
        addPatch(glowUse, 'havenSwim_MoonJellyGlow', (sh) => {
          sh.uniforms.uSwim = swimU;
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nuniform vec2 uSwim;\nattribute float aSwimPhase;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + body);
        });
      }
      glowMesh = makeInstances(village, lSlot.glow, glowUse, items.length);
      glowMesh.name = `${kind}-glow`;
      glowMesh.receiveShadow = false;
      writeItems(glowMesh, items, dummy);
      if (swim && kind === 'MoonJelly') addSwimPhase(glowMesh, items);
      dress.add(glowMesh);
    }
    lifeMeshes[kind] = { mesh, glowMesh, items };
  }

  village.havenDraw = {
    fountains, pearl, hasFountainGlow, stoneMesh, stoneGlow, coralMeshes,
    lanterns, lglow, hasLanternGlow, flags, lifeMeshes,
  };
  syncPlotDecor(village, village.plotOwned || []);
  syncHavenDecor(village, world, 0, 0);
}

export function syncPlotDecor(village, owned) {
  const layout = village.havenLayout;
  const draw = village.havenDraw;
  const plan = village.plan;
  if (!layout || !draw || !plan?.plot) return;
  const have = new Set(owned || []);
  const spots = plotCosmeticSpots(plan);
  const world = village._havenWorld;
  const dummy = village._dummy;
  if (!dummy || !world) return;
  const put = (mesh, index, x, z, rot, s, lift = 0) => {
    if (!mesh || index < 0 || index >= mesh.count) return;
    const y = havenFloorAt(world, plan, x, z);
    dummy.position.set(x, y + lift, z);
    dummy.rotation.set(0, rot || 0, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  };
  put(draw.fountains, 1, spots.miniFountain.x, spots.miniFountain.z, 0.2, have.has('miniFountain') ? 0.8 : 0.0001);
  put(draw.pearl, 1, spots.miniFountain.x, spots.miniFountain.z, draw.hasFountainGlow ? 0.2 : 0, have.has('miniFountain') ? (draw.hasFountainGlow ? 0.8 : 0.66) : 0.0001, draw.hasFountainGlow ? 0 : 0.55);
  const anem = draw.coralMeshes.AnemoneClump;
  if (anem) put(anem, layout.coral.AnemoneClump.length + layout.gardens.length, spots.coralGarden.x, spots.coralGarden.z, 0.4, have.has('coralGarden') ? 1.3 : 0.0001);
  put(draw.lanterns, layout.lanterns.length, spots.jellyLantern.x, spots.jellyLantern.z, 0, have.has('jellyLantern') ? 1.1 : 0.0001);
  put(draw.lglow, layout.lanterns.length, spots.jellyLantern.x, spots.jellyLantern.z, 0, have.has('jellyLantern') ? (draw.hasLanternGlow ? 1.1 : 1.3) : 0.0001, draw.hasLanternGlow ? 0 : 1.0);
  // pearl path: five stones in a line that follows the rim (local +X turned by spots.pearlPath.ry)
  const pr = spots.pearlPath.ry || 0, pc = Math.cos(pr), ps = Math.sin(pr);
  for (let k = 0; k < 5; k++) {
    const on = have.has('pearlPath') ? 1.45 : 0.0001;
    const d = (k - 2) * 0.8;
    const sx = spots.pearlPath.x + d * pc, sz = spots.pearlPath.z - d * ps;
    put(draw.stoneMesh, layout.stones.length + k, sx, sz, pr + k * 0.2, on);
    if (draw.stoneGlow) put(draw.stoneGlow, layout.stones.length + k, sx, sz, pr + k * 0.2, on);
  }
  const buntGlb = !!coralhavenSlot('KelpBunting')?.base;
  const bry = spots.kelpBunting.ry || 0;
  for (let k = 0; k < 5; k++) {
    const on = have.has('kelpBunting') ? (buntGlb ? (k === 0 ? 0.8 : 0.0001) : 1.0) : 0.0001;
    const d = buntGlb ? 0 : (k - 2) * 0.55;
    const x = spots.kelpBunting.x + d * Math.cos(bry), z = spots.kelpBunting.z - d * Math.sin(bry);
    const y = havenFloorAt(world, plan, x, z) + (buntGlb ? 1.35 : 1.15 - Math.sin((k / 5) * Math.PI) * 0.15);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, buntGlb ? bry : 0.2, 0);
    dummy.scale.setScalar(on);
    dummy.updateMatrix();
    draw.flags.setMatrixAt(layout.flags.length + k, dummy.matrix);
  }
  if (draw.flags) draw.flags.instanceMatrix.needsUpdate = true;
}

export function syncHavenDecor(village, world, t, dt = 0) {
  const draw = village.havenDraw;
  const layout = village.havenLayout;
  if (!draw || !layout) return;
  if (village._swayU) village._swayU.value.set(t * 1.3, t * 0.9);
  if (village._swimU) {
    // Distance throttle: full swim near the city, easing to a still pose when the camera is far away.
    // Phones start easing sooner. The clock itself always follows t, so nothing jumps when it fades back in.
    const cam = village._cam;
    let gain = 1;
    if (cam && village.plan) {
      const c = village.plan;
      const d = Math.hypot(cam.position.x - c.x, cam.position.z - c.z);
      const near = village._swimMobile ? 70 : 110;
      const far = village._swimMobile ? 120 : 180;
      const k = Math.min(1, Math.max(0, (d - near) / (far - near)));
      gain = 1 - k * k * (3 - 2 * k);
    }
    village._swimU.value.set(t, gain);
  }
  const dummy = village._dummy || (village._dummy = new THREE.Object3D());
  const pose = village._pose || (village._pose = { x: 0, y: 0, z: 0, ry: 0, rx: 0, s: 1 });
  const life = layout.life;
  for (let i = 0; i < life.length; i++) {
    const item = life[i];
    const bucket = draw.lifeMeshes[item.kind];
    if (!bucket) continue;
    lifePosition(item, t, pose);
    const idx = item.slot;
    if (idx == null || idx < 0) continue;
    dummy.position.set(pose.x, pose.y, pose.z);
    dummy.rotation.set(pose.rx || 0, pose.ry || 0, pose.rz || 0);
    dummy.scale.setScalar(pose.s || 1);
    dummy.updateMatrix();
    bucket.mesh.setMatrixAt(idx, dummy.matrix);
    if (bucket.glowMesh) bucket.glowMesh.setMatrixAt(idx, dummy.matrix);
  }
  for (const k in draw.lifeMeshes) {
    draw.lifeMeshes[k].mesh.instanceMatrix.needsUpdate = true;
    if (draw.lifeMeshes[k].glowMesh) draw.lifeMeshes[k].glowMesh.instanceMatrix.needsUpdate = true;
  }

  const f = layout.fountain;
  if (f && typeof village.bubbleAt === 'function' && dt > 0) {
    village._bubAcc = (village._bubAcc || 0) + dt;
    if (village._bubAcc >= 0.09) {
      village._bubAcc = 0;
      village.bubbleAt(f.x, f.y + (draw.hasFountainGlow ? 1.12 : 0.62), f.z);
      if (village.plotOwned && village.plotOwned.indexOf('miniFountain') >= 0 && village.plan) {
        const spot = plotCosmeticSpots(village.plan).miniFountain;
        if (spot) village.bubbleAt(spot.x, havenFloorAt(world, village.plan, spot.x, spot.z) + 0.4, spot.z);
      }
    }
  }
}

