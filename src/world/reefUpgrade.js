// Extra Coralhaven reef: five new species among the existing coral, and
// rotated cluster mounds just inside the rim wall. Its own random stream, so
// the rest of the world stays put.
import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';
import { toonMat } from './toon.js';
import { SEA_CAVE_SPECS } from './seaCaveSpots.js';
import { decorFoot } from './havenDecor.js';
import { patchReefHue, setReefHues } from './reefPalette.js';
import {
  REEF_SPECIES_NAMES, REEF_CLUSTER_NAME, reefPiece, reefHeight, reefFoot,
} from './reefSpeciesModel.js';

const PILLARS = ['PillarCoralA', 'PillarCoralB', 'PillarCoralC'];
const TUBES = ['TubeSpongePurpleA', 'TubeSpongePurpleB', 'TubeSpongeYellowA', 'TubeSpongeYellowB'];
const FIRES = ['FireCoralBladeA', 'FireCoralBladeB', 'FireCoralBranchC'];
const MUSHROOMS = ['MushroomCoralA', 'MushroomCoralB', 'MushroomCoralC'];
const ALGAE = ['CorallineAlgaeA', 'CorallineAlgaeB', 'CorallineAlgaeC'];

const QUOTA = {
  PillarCoralA: 6, PillarCoralB: 5, PillarCoralC: 6,
  TubeSpongePurpleA: 5, TubeSpongePurpleB: 4,
  TubeSpongeYellowA: 5, TubeSpongeYellowB: 4,
  FireCoralBladeA: 7, FireCoralBladeB: 6, FireCoralBranchC: 6,
  MushroomCoralA: 11, MushroomCoralB: 10, MushroomCoralC: 10,
  CorallineAlgaeA: 8, CorallineAlgaeB: 8, CorallineAlgaeC: 8,
};

function floorAt(world, plan, x, z) {
  let y = world.heightAt(x, z);
  const t = world.havenPlazaTop;
  if (t && (x - t.x) ** 2 + (z - t.z) ** 2 <= t.r * t.r && t.y > y) y = t.y;
  for (const terr of plan?.terraces || []) {
    if (Math.abs(x - terr.x) <= terr.hw && Math.abs(z - terr.z) <= terr.hd) {
      const ty = world.heightAt(terr.x, terr.z) + terr.lift;
      if (ty > y) y = ty;
    }
  }
  return y;
}

/** Lowest and highest ground under a footprint. */
export function groundSpan(world, plan, x, z, rad) {
  const r = Math.max(0.15, rad);
  const pts = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7]];
  let low = Infinity, high = -Infinity;
  for (const [dx, dz] of pts) {
    const y = floorAt(world, plan, x + dx, z + dz);
    if (y < low) low = y;
    if (y > high) high = y;
  }
  return { low, high };
}

function colliderOf(name) {
  if (PILLARS.includes(name)) return 'pillar';
  if (TUBES.includes(name)) return 'tube';
  if (name === REEF_CLUSTER_NAME) return 'cluster';
  return null;
}

export function reefColliderRadius(name, scale) {
  const s = scale || 1;
  const kind = colliderOf(name);
  if (kind === 'pillar') return 0.45 * s;
  if (kind === 'tube') return 0.4 * s;
  if (kind === 'cluster') return 3 * s;
  return 0;
}

function emptyLayout() {
  const pieces = {};
  for (const name of REEF_SPECIES_NAMES) pieces[name] = [];
  return { pieces, clusters: [], ready: false };
}

export function planReefUpgrade(world, plan, layout) {
  const out = emptyLayout();
  if (!world || !plan || !layout) return out;
  if (!reefPiece(PILLARS[0]) || !reefPiece(REEF_CLUSTER_NAME)) return out;
  const rnd = mulberry32(((world.seed >>> 0) ^ 0x5eed3eef) >>> 0);
  const cx = plan.x, cz = plan.z;
  const zones = [];
  const addZone = (x, z, r) => { if (Number.isFinite(x) && Number.isFinite(z)) zones.push({ x, z, r }); };
  addZone(plan.x, plan.z, 3.2);
  for (const s of plan.stalls || []) addZone(s.x, s.z, 3.2);
  addZone(plan.chest?.x, plan.chest?.z, 3.2);
  addZone(plan.vendor?.x, plan.vendor?.z, 3.4);
  addZone(plan.armourer?.x, plan.armourer?.z, 3.4);
  addZone(plan.hall?.x, plan.hall?.z, 3.6);
  addZone(plan.spawn?.x, plan.spawn?.z, 3.2);
  addZone(plan.range?.sign?.x, plan.range?.sign?.z, 3.2);
  addZone(plan.range?.x, plan.range?.z, 6);
  addZone(plan.ability?.x, plan.ability?.z, 3.6);
  addZone(plan.bench?.x, plan.bench?.z, 3.2);
  addZone(plan.plot?.x, plan.plot?.z, 3.05);
  if (plan.plot) addZone(plan.plot.x + 4.3, plan.plot.z, 3.05);
  addZone(plan.arch?.x, plan.arch?.z, 3.6);
  addZone(plan.gate?.x, plan.gate?.z, 3.6);
  addZone(layout.fountain?.x, layout.fountain?.z, 2.2);
  if (plan.shark) addZone(plan.shark.x, plan.shark.z, 8);
  for (const h of plan.homes || []) addZone(h.x, h.z, 2.7);
  for (const p of plan.pillars || []) addZone(p.x, p.z, 1.7);
  for (const pearl of plan.pearls || []) addZone(pearl.x, pearl.z, 2.05);
  for (const g of world.gather || []) {
    if (g.id === 'o_haven_shell_0' || g.id === 'o_haven_pebble_0' || g.id === 'o_haven_pebble_1' || g.id === 'o_haven_pebble_2') {
      addZone(g.x, g.z, 2.05);
    }
  }
  for (const stone of layout.stones || []) addZone(stone.x, stone.z, 0.85);
  const coralPts = [];
  for (const key of Object.keys(layout.coral || {})) {
    const f = decorFoot(key) * (key === 'SeagrassTuft' ? 0.8 : 1);
    for (const c of layout.coral[key]) coralPts.push({ ...c, foot: f * (c.s || 1) });
  }
  for (const g of layout.gardens || []) coralPts.push({ ...g, foot: decorFoot('AnemoneClump') * (g.s || 1) });
  // Keep the new species beside the decor reef, not on top of it: clear each piece's own footprint.
  for (const c of coralPts) addZone(c.x, c.z, c.foot + 0.1);

  const taken = [];
  const nearTaken = (x, z, reach) => {
    for (let i = 0; i < taken.length; i++) {
      const q = taken[i];
      if ((q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + reach) ** 2) return true;
    }
    return false;
  };
  const onTerrace = (x, z, pad) => {
    for (const t of plan.terraces || []) {
      if (Math.abs(x - t.x) <= t.hw + pad && Math.abs(z - t.z) <= t.hd + pad) return true;
    }
    return false;
  };
  const channel = (x, z, reach) => {
    const lx = x - cx, lz = z - cz;
    const rad = Math.hypot(lx, lz);
    const half = 16 + Math.max(0, rad - 20) * 0.42 + reach;
    return lz < -(8 - Math.min(reach, 2)) && Math.abs(lx) < half;
  };
  const caveClose = (x, z, pad) => {
    for (const spec of SEA_CAVE_SPECS) {
      const m = spec.mouth || spec;
      const mx = m.x ?? spec.x, mz = m.z ?? spec.z;
      if (!Number.isFinite(mx) || !Number.isFinite(mz)) continue;
      if ((mx - x) ** 2 + (mz - z) ** 2 < (40 + pad) ** 2) return true;
    }
    return false;
  };

  function accept(name, x, z, s, slopeMax, sampleR) {
    const reach = Math.max(0.35, reefFoot(name) * s * 0.95);
    const lx = x - cx, lz = z - cz;
    const rad = Math.hypot(lx, lz);
    if (rad < 10 || rad > 49) return null;
    if (channel(x, z, reach)) return null;
    if (onTerrace(x, z, 1.15)) return null;
    if (caveClose(x, z, reach)) return null;
    for (let i = 0; i < zones.length; i++) {
      const q = zones[i];
      // Interactables are measured to the zone centre (the decor check uses 3 m).
      // Decor reef pieces carry their footprint (under 2 m); clear it plus this piece's reach.
      const need = q.r >= 2 ? Math.max(q.r, q.r >= 2.5 ? 3.05 : q.r) : q.r + reach + 0.08;
      if ((q.x - x) ** 2 + (q.z - z) ** 2 < need * need) return null;
    }
    if (nearTaken(x, z, reach)) return null;
    const span = groundSpan(world, plan, x, z, sampleR);
    const floor = floorAt(world, plan, x, z);
    if (!Number.isFinite(span.low) || !Number.isFinite(floor)) return null;
    if (span.high - span.low > slopeMax) return null;
    if (floor - span.low > 0.04 || span.high - floor > 0.08) return null;
    return {
      name, x, z, y: floor, rot: rnd() * Math.PI * 2, s,
      h: reefHeight(name) * s,
    };
  }

  function push(item, gap) {
    out.pieces[item.name].push(item);
    // Footprint-based spacing so neighbouring pieces sit beside each other, not stacked.
    taken.push({ x: item.x, z: item.z, r: Math.max(gap, reefFoot(item.name) * item.s) });
  }

  function scaleOf(name) {
    if (PILLARS.includes(name)) return 0.86 + rnd() * 0.18;
    if (MUSHROOMS.includes(name) || ALGAE.includes(name)) return 0.9 + rnd() * 0.32;
    return 0.88 + rnd() * 0.36;
  }

  function ringPoint(minR, maxR) {
    const ang = rnd() * Math.PI * 2;
    const rad = minR + rnd() * (maxR - minR);
    return { x: cx + Math.sin(ang) * rad, z: cz + Math.cos(ang) * rad };
  }

  function want(name) {
    return out.pieces[name].length < QUOTA[name];
  }

  function nextName(list) {
    return list.find((n) => want(n)) || null;
  }

  // Pillars in little stands of two or three.
  for (let g = 0; g < 160 && PILLARS.some(want); g++) {
    const spot = ringPoint(16, 44);
    const count = rnd() < 0.45 ? 3 : 2;
    let anchor = null;
    for (let k = 0; k < count; k++) {
      const name = nextName(PILLARS);
      if (!name) break;
      const ang = rnd() * Math.PI * 2;
      const d = k === 0 ? 0 : 1.7 + rnd() * 0.8;
      const x = (anchor?.x ?? spot.x) + Math.cos(ang) * d;
      const z = (anchor?.z ?? spot.z) + Math.sin(ang) * d;
      const item = accept(name, x, z, scaleOf(name), 0.14, 0.45);
      if (!item) continue;
      push(item, 0.7);
      anchor = anchor || item;
    }
  }
  // Tubes tucked beside the pillars, then anywhere a gap remains.
  const pillars = PILLARS.flatMap((n) => out.pieces[n]);
  for (let i = 0; i < pillars.length && TUBES.some(want); i++) {
    const name = nextName(TUBES);
    if (!name) break;
    const p = pillars[i % pillars.length];
    const ang = rnd() * Math.PI * 2;
    const d = 1.75 + rnd() * 0.8;
    const item = accept(name, p.x + Math.cos(ang) * d, p.z + Math.sin(ang) * d, scaleOf(name), 0.14, 0.4);
    if (item) push(item, 0.65);
  }
  for (let n = 0; n < 500 && TUBES.some(want); n++) {
    const name = nextName(TUBES);
    const spot = ringPoint(14, 46);
    const item = accept(name, spot.x, spot.z, scaleOf(name), 0.14, 0.4);
    if (item) push(item, 0.65);
  }
  for (let n = 0; n < 700 && FIRES.some(want); n++) {
    const name = nextName(FIRES);
    const spot = ringPoint(12, 47);
    const item = accept(name, spot.x, spot.z, scaleOf(name), 0.16, 0.35);
    if (item) push(item, 0.5);
  }
  // Mushroom discs in loose patches on open sand.
  for (let g = 0; g < 24 && MUSHROOMS.some(want); g++) {
    const spot = ringPoint(14, 46);
    const count = 4 + Math.floor(rnd() * 3);
    for (let k = 0; k < count && MUSHROOMS.some(want); k++) {
      const name = nextName(MUSHROOMS);
      const ang = rnd() * Math.PI * 2;
      const d = k === 0 ? 0 : 1.35 + rnd() * 1.4;
      const item = accept(name, spot.x + Math.cos(ang) * d, spot.z + Math.sin(ang) * d, scaleOf(name), 0.12, 0.4);
      if (item) push(item, 0.55);
    }
  }
  // Fill any mushroom quota the patches missed, on open sand.
  for (let n = 0; n < 1500 && MUSHROOMS.some(want); n++) {
    const name = nextName(MUSHROOMS);
    const spot = ringPoint(12, 47);
    const item = accept(name, spot.x, spot.z, scaleOf(name), 0.12, 0.4);
    if (item) push(item, 0.55);
  }
  // Pink crusts beside coral that is already there.
  for (let n = 0; n < coralPts.length && ALGAE.some(want); n++) {
    const name = nextName(ALGAE);
    if (!name) break;
    const c = coralPts[Math.floor(rnd() * coralPts.length)];
    const ang = rnd() * Math.PI * 2;
    const d = 1.35 + rnd() * 0.6;
    const item = accept(name, c.x + Math.cos(ang) * d, c.z + Math.sin(ang) * d, scaleOf(name), 0.16, 0.35);
    if (item) push(item, 0.45);
  }
  for (let n = 0; n < 400 && ALGAE.some(want); n++) {
    const name = nextName(ALGAE);
    const spot = ringPoint(12, 47);
    const item = accept(name, spot.x, spot.z, scaleOf(name), 0.16, 0.35);
    if (item) push(item, 0.45);
  }

  // Cluster mounds just inside the rim wall, framing the village.
  const mouths = SEA_CAVE_SPECS.map((spec) => ({ x: spec.x, z: spec.z }));
  const sweep = Math.PI * 2 - 2.05;
  const posts = plan.wall || [];
  for (let n = 0; n < 240 && out.clusters.length < 10; n++) {
    const a = 1.02 + rnd() * sweep;
    const rad = 51.5 + rnd() * 4.5;
    const s = 0.88 + rnd() * 0.24;
    const foot = reefFoot(REEF_CLUSTER_NAME) * s;
    const rot = rnd() * Math.PI * 2;
    const lx = Math.sin(a) * rad;
    const lz = -Math.cos(a) * rad;
    const x = cx + lx, z = cz + lz;
    if (rad + foot > 60.5) continue;
    if (lz < -62 * 0.42 + foot && Math.abs(lx) < 22 + foot) continue;
    if (caveClose(x, z, foot)) continue;
    let blocked = false;
    for (const m of mouths) {
      if ((m.x - x) ** 2 + (m.z - z) ** 2 < (80 + foot) ** 2) blocked = true;
    }
    if (blocked) continue;
    if (plan.range && (x - plan.range.x) ** 2 + (z - plan.range.z) ** 2 < (8 + foot) ** 2) continue;
    if (onTerrace(x, z, foot * 0.35)) continue;
    for (const q of zones) {
      const pad = q.r >= 2 ? 2.4 : 0.35;
      const need = (q.r >= 2 ? foot * 0.45 + pad : foot * 0.22 + pad);
      if ((q.x - x) ** 2 + (q.z - z) ** 2 < need * need) { blocked = true; break; }
    }
    if (blocked) continue;
    for (const q of taken) {
      if ((q.x - x) ** 2 + (q.z - z) ** 2 < (foot * 0.35 + q.r + 0.3) ** 2) { blocked = true; break; }
    }
    if (blocked) continue;
    for (const post of posts) {
      if ((post.x - x) ** 2 + (post.z - z) ** 2 < (foot + 0.7) ** 2) { blocked = true; break; }
    }
    if (blocked) continue;
    for (const c of out.clusters) {
      const other = reefFoot(REEF_CLUSTER_NAME) * c.s;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < (foot * 0.78 + other * 0.7) ** 2) blocked = true;
    }
    if (blocked) continue;
    const span = groundSpan(world, plan, x, z, Math.min(3.1, foot * 0.72));
    if (!Number.isFinite(span.low) || span.high - span.low > 0.9) continue;
    out.clusters.push({
      name: REEF_CLUSTER_NAME, x, z, y: span.low, rot, s,
      h: reefHeight(REEF_CLUSTER_NAME) * s,
    });
  }

  out.ready = true;
  return out;
}

function writeMesh(village, geo, mat, items) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.count = items.length;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const dummy = village._dummy || (village._dummy = new THREE.Object3D());
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, it.rot || 0, 0);
    dummy.scale.setScalar(it.s || 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** One instanced mesh per variant, added to the haven dress so it hides outside the basin. */
export function addReefUpgrade(village) {
  const dress = village?.dress;
  const layout = village?.reefLayout;
  if (!dress || !layout?.ready) return;
  const mat = village.keepMat(patchReefHue(toonMat({ vertexColors: true }), 'reefHue'));
  const SPECIES_HUES = {
    PillarCoralA: { base: 318, picks: [0, 6, 2, 9, 7] },
    PillarCoralB: { base: 196, picks: [3, 6, 8, 4, 1] },
    PillarCoralC: { base: 276, picks: [1, 6, 9, 0, 3] },
    TubeSpongePurpleA: { picks: [1, 0, 9, 2] },
    TubeSpongePurpleB: { picks: [9, 1, 3, 0] },
    TubeSpongeYellowA: { base: 54, picks: [6, 6, 5, 6] },
    TubeSpongeYellowB: { base: 54, picks: [6, 4, 6, 6] },
    FireCoralBladeA: { base: 176, picks: [4, 8, 5, 3] },
    FireCoralBladeB: { base: 92, picks: [5, 6, 4, 8] },
    FireCoralBranchC: { picks: [0], accent: true },
    MushroomCoralA: { base: 334, picks: [2, 7, 0, 9, 6] },
    MushroomCoralB: { picks: [5, 4, 6, 8] },
    MushroomCoralC: { picks: [1, 6, 9, 2, 0] },
    CorallineAlgaeA: { picks: [2, 7, 0] },
    CorallineAlgaeB: { picks: [7, 6, 2, 9] },
    CorallineAlgaeC: { picks: [0, 9, 7] },
  };
  for (const name of REEF_SPECIES_NAMES) {
    const items = layout.pieces[name];
    const geo = items?.length ? reefPiece(name) : null;
    if (!geo) continue;
    const mesh = writeMesh(village, geo, mat, items);
    mesh.name = name;
    const spec = SPECIES_HUES[name] || { picks: [0] };
    setReefHues(mesh, spec.base ?? geo.userData?.reefBaseHue ?? 0, spec.picks, { orangeAccent: !!spec.accent });
    dress.add(mesh);
  }
  if (layout.clusters.length && reefPiece(REEF_CLUSTER_NAME)) {
    const clusterMat = village.keepMat(toonMat({ vertexColors: true }));
    const mesh = writeMesh(village, reefPiece(REEF_CLUSTER_NAME), clusterMat, layout.clusters);
    mesh.name = REEF_CLUSTER_NAME;
    dress.add(mesh);
  }
}

/** Solid circles for pillars, tube sponges and cluster mounds. Flat discs stay open. */
export function addReefUpgradeColliders(world, layout) {
  if (!world?._addCircle || !layout?.ready || world._reefUpgradeCol) return;
  world._reefUpgradeCol = true;
  const add = (item) => {
    const kind = colliderOf(item.name);
    if (!kind) return;
    const r = reefColliderRadius(item.name, item.s);
    if (r <= 0) return;
    world._addCircle(item.x, item.z, r, {
      kind: 'haven', climb: false, ceiling: item.y + item.h, reefPiece: item.name,
    });
  };
  for (const name of REEF_SPECIES_NAMES) for (const item of layout.pieces[name]) add(item);
  for (const item of layout.clusters) add(item);
}
