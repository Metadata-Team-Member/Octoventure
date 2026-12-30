// Solid-collider audit. No browser. Seed 45 plus one other seed.
import assert from 'node:assert/strict';
import { WorldData } from '../src/world/worldData.js';
import { planCamps, carveCamps } from '../src/world/npcCamps.js';
import { boxHits } from '../src/world/worldData.js';
import { planVillage } from '../src/world/villagePlan.js';
import { planHavenDecor } from '../src/world/havenDecor.js';
import { planReefUpgrade, addReefUpgradeColliders, reefColliderRadius } from '../src/world/reefUpgrade.js';
import { REEF_SPECIES_NAMES } from '../src/world/reefSpeciesModel.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

function nearAxis(rot) {
  const s = Math.sin(rot || 0), co = Math.cos(rot || 0);
  return Math.min(Math.abs(s), Math.abs(co)) < 0.12;
}

function hashHas(world, c) {
  const list = world.colHash.at(c.x, c.z);
  if (list.includes(c)) return true;
  const reach = c.r !== undefined ? c.r + 1 : Math.hypot(c.hw, c.hd) + 1;
  const cell = world.colHash.cell;
  const x0 = Math.floor((c.x - reach) / cell), x1 = Math.floor((c.x + reach) / cell);
  const z0 = Math.floor((c.z - reach) / cell), z1 = Math.floor((c.z + reach) / cell);
  for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
    const a = world.colHash.map.get(world.colHash.key(ix, iz));
    if (a && a.includes(c)) return true;
  }
  return false;
}

function audit(seed) {
  const w = new WorldData(seed);
  const set = new Set(w.colliders);
  let hashOnly = 0;
  for (const a of w.colHash.map.values()) for (const c of a) if (!set.has(c)) hashOnly++;
  ok(hashOnly === 0, `seed ${seed}: every hash collider is in world.colliders (${hashOnly} strays)`);
  let missed = 0;
  for (const c of w.colliders) if (!hashHas(w, c)) missed++;
  ok(missed === 0, `seed ${seed}: every collider is registered across its edge cells (${missed} missed)`);

  const fences = (w.props || []).filter((p) => p.kind === 'fence');
  let diag = 0, badFence = 0;
  for (const p of fences) {
    const c = p.col;
    if (!c || c.fence == null) { badFence++; continue; }
    const s = p.s || 1;
    const long = Math.max(c.hw, c.hd), thin = Math.min(c.hw, c.hd);
    if (Math.abs(long - 3 * s) > 0.05 || Math.abs(thin - 0.18 * s) > 0.05) badFence++;
    if (!nearAxis(p.rot || 0)) {
      diag++;
      if (c.ca == null) badFence++;
    }
  }
  ok(fences.length > 0 && badFence === 0, `seed ${seed}: ${fences.length} fences are oriented boxes (${diag} diagonal, ${badFence} bad)`);

  const cars = (w.props || []).filter((p) => p.kind === 'parkedcar');
  ok(cars.length > 0 && cars.every((p) => p.col && Math.abs(Math.max(p.col.hw, p.col.hd) - 2.8 * (p.s || 1)) < 0.08 && p.col.climb), `seed ${seed}: parked cars use a 1.45 by 2.8 climbable box`);

  const hulls = (w.props || []).filter((p) => p.kind === 'hull');
  ok(hulls.every((p) => p.col && p.col.r == null && Math.abs(Math.max(p.col.hw, p.col.hd) - 2.75 * (p.s || 1)) < 0.08), `seed ${seed}: hulls are oriented boxes`);

  for (const kind of ['trough', 'log', 'post', 'umbrella']) {
    const list = (w.props || []).filter((p) => p.kind === kind);
    ok(list.length > 0 && list.every((p) => p.col), `seed ${seed}: every ${kind} has a collider (${list.length})`);
  }
  const logs = (w.props || []).filter((p) => p.kind === 'log');
  ok(logs.every((p) => p.col.climb && p.col.h > 0), `seed ${seed}: solid logs are climbable`);

  const arches = (w.props || []).filter((p) => p.kind === 'arch');
  ok(arches.length >= 1 && arches.every((p) => w.colliders.filter((c) => c.owner === p && c.r).length === 2), `seed ${seed}: each underwater arch has two foot circles`);
  ok(!w.colliders.some((c) => c.kind === 'rock' && c.r === 0.1), `seed ${seed}: arch centre circles are gone`);

  const outfalls = (w.props || []).filter((p) => p.kind === 'outfall');
  ok(outfalls.every((p) => p.col && Math.abs(p.col.hw - 4.5 * (p.s || 1)) < 0.05 && Math.abs(p.col.hd - 0.7 * (p.s || 1)) < 0.05), `seed ${seed}: outfall wall is 4.5 by 0.7`);

  const ruins = (w.props || []).filter((p) => p.kind === 'ruin');
  ok(ruins.every((p) => w.colliders.filter((c) => c.owner === p).length >= 5), `seed ${seed}: ruin follows the walls`);
  ok(!w.colliders.some((c) => c.kind === 'ruin' && c.hw === 4 && c.hd === 4), `seed ${seed}: the solid 4 by 4 ruin box is gone`);

  if (w.windmillBoab) {
    const b = w.colliders.find((c) => c.kind === 'tree' && Math.hypot(c.x - w.windmillBoab.x, c.z - w.windmillBoab.z) < 1);
    ok(b && Math.abs(b.r - 4.2) < 0.01, `seed ${seed}: boab radius is 4.2`);
  }

  const bigCoral = (w.decor?.reef || []).filter((o) => o.kind === 'coral' && o.s >= 1.3);
  let coralMiss = 0;
  for (const o of bigCoral) {
    if (!w.colliders.some((c) => c.kind === 'coral' && Math.hypot(c.x - o.x, c.z - o.z) < 0.2)) coralMiss++;
  }
  ok(coralMiss === 0, `seed ${seed}: large reef coral has a collider (${bigCoral.length}, missed ${coralMiss})`);
  const smallBlocked = (w.decor?.reef || []).filter((o) => o.kind === 'coral' && o.s < 1.3 && w.colliders.some((c) => c.kind === 'coral' && Math.hypot(c.x - o.x, c.z - o.z) < 0.2));
  ok(smallBlocked.length === 0, `seed ${seed}: small coral stays passable`);

  for (const kind of ['plank', 'hollowlog', 'pipe', 'culvert', 'tin', 'slab', 'shellhide', 'fencehole']) {
    const gained = (w.props || []).filter((p) => p.kind === kind && p.col);
    ok(gained.length === 0, `seed ${seed}: ${kind} stayed passable`);
  }

  ok((w.buriedGather || []).length === 0, `seed ${seed}: no gatherable sits inside a new solid collider (${(w.buriedGather || []).slice(0, 8).join(', ')})`);

  // A sample point on a diagonal fence is blocked; a point just beside it is the fence normal.
  const diagF = fences.find((p) => !nearAxis(p.rot || 0) && p.col?.ca != null);
  if (diagF) {
    ok(boxHits(diagF.col, diagF.x, diagF.z, 0), `seed ${seed}: a diagonal fence blocks its own centre`);
    const c = diagF.col;
    const nx = c.cb, nz = c.ca;
    const clear = { x: c.x + nx * (c.hd + 1.2), z: c.z + nz * (c.hd + 1.2) };
    ok(!boxHits(c, clear.x, clear.z, 0), `seed ${seed}: the side of a diagonal fence is clear`);
  }

  const camps = planCamps(w);
  if (seed === 45) {
    const town = camps.find((c) => c.id === 'town');
    ok(town && Math.abs(town.x + 238.81) < 0.05 && Math.abs(town.z - 229.02) < 0.05, `Baz is at (${town?.x}, ${town?.z})`);
    ok(town?.homeId === 'h15' && town.door && Math.abs(town.door.x + 243.69) < 0.05, `Baz is beside house h15`);
  }

  const f = (w.landmarks || []).find((l) => l.kind === 'factory');
  ok(!!f, `seed ${seed}: the factory landmark is still there`);
  const at = (lx, lz, rad = 0.35) => {
    const x = f.x + lx, z = f.z + lz;
    return w.colliders.some((c) => (c.r != null ? Math.hypot(x - c.x, z - c.z) < c.r + rad : boxHits(c, x, z, rad)));
  };
  ok(at(0, 0, 0.2), `seed ${seed}: the factory building stays solid`);
  ok(at(-8.6, 9.3, 0.1) && at(-7.5, 9.8, 0.1) && at(-8.1, 10.6, 0.1), `seed ${seed}: upright barrels block`);
  ok(at(9.6, 9.4, 0.15) && at(12.6, -8.6, 0.15), `seed ${seed}: tipped barrels block`);
  ok(at(10.2, -8.9, 0.15) && at(8.7, -9.3, 0.15) && at(-11.9, -2.6, 0.15), `seed ${seed}: crates block`);
  ok(at(-2.9, 9.6, 0.05) && at(-0.3, 9.6, 0.05), `seed ${seed}: sign posts block`);
  ok(at(-9.1, 10.4, 0.02) && !at(-14.3, 10.4, 0.3) && !at(-3.9, 10.4, 0.3), `seed ${seed}: the fence blocks the middle and both ends stay walkable`);
  ok(!w.colliders.some((c) => c.kind === 'factoryYard' && c.fence), `seed ${seed}: the factory fence is not a climbable fence`);
  ok(at(12.45, 2.6, 0.15) && at(-11.45, 4.8, 0.05) && at(11.45, -5.6, 0.05), `seed ${seed}: pipes block`);
  let path = true;
  for (let i = 0; i <= 24; i++) {
    const z = 14 + (8.5 - 14) * (i / 24);
    if (at(3, z, 0.4)) path = false;
  }
  ok(path, `seed ${seed}: the path from the yard to the door stays open`);
  const yards = w.colliders.filter((c) => c.kind === 'factoryYard').length;
  carveCamps(w);
  const left = w.colliders.filter((c) => c.kind === 'factoryYard').length;
  ok(yards > 0 && left === yards, `seed ${seed}: yard colliders survive camp carving (${left})`);

  const plan = planVillage(w);
  const decor = planHavenDecor(w, plan);
  const reef = planReefUpgrade(w, plan, decor);
  const before = w.colliders.length;
  let expect = 0;
  for (const name of ['PillarCoralA', 'PillarCoralB', 'PillarCoralC', 'TubeSpongePurpleA', 'TubeSpongePurpleB', 'TubeSpongeYellowA', 'TubeSpongeYellowB']) expect += reef.pieces[name].length;
  expect += reef.clusters.length;
  addReefUpgradeColliders(w, reef);
  const added = w.colliders.length - before;
  addReefUpgradeColliders(w, reef);
  ok(reef.ready && added === expect && w.colliders.length === before + expect, `seed ${seed}: seating the reef twice does not duplicate (${added} then ${w.colliders.length - before}, want ${expect})`);
  const cols = w.colliders.filter((c) => c.reefPiece);
  const solid = new Set(['PillarCoralA', 'PillarCoralB', 'PillarCoralC', 'TubeSpongePurpleA', 'TubeSpongePurpleB', 'TubeSpongeYellowA', 'TubeSpongeYellowB', 'CoralCluster']);
  const open = REEF_SPECIES_NAMES.filter((name) => !solid.has(name));
  let miss = 0, badR = 0, flat = 0, gatherHit = 0;
  const items = [...REEF_SPECIES_NAMES.flatMap((name) => reef.pieces[name] || []), ...reef.clusters];
  for (const it of items) {
    const c = cols.find((q) => q.reefPiece === it.name && Math.hypot(q.x - it.x, q.z - it.z) < 0.05);
    if (solid.has(it.name)) {
      if (!c || c.kind !== 'haven' || c.climb !== false) miss++;
      else if (Math.abs(c.r - reefColliderRadius(it.name, it.s)) > 0.02) badR++;
      else if (c.ceiling == null || Math.abs(c.ceiling - (it.y + it.h)) > 0.05) badR++;
    } else if (c) flat++;
  }
  for (const name of open) for (const it of reef.pieces[name]) {
    if (cols.some((c) => Math.hypot(c.x - it.x, c.z - it.z) < 0.15)) flat++;
  }
  for (const g of w.gather || []) {
    for (const c of cols) if ((g.x - c.x) ** 2 + (g.z - c.z) ** 2 < c.r * c.r) gatherHit++;
  }
  ok(reef.ready && miss === 0 && badR === 0, `seed ${seed}: pillars, tubes and clusters have a swim-over collider (${miss} missing, ${badR} wrong)`);
  ok(flat === 0, `seed ${seed}: fire coral, mushrooms and algae stay passable`);
  ok(gatherHit === 0, `seed ${seed}: no gatherable sits inside a new reef collider (${gatherHit})`);
  return w;
}

audit(45);
audit(2026);
console.log(`colliders ok (${n})`);
