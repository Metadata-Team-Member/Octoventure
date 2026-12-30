// Coralhaven Phase 2 dressing: reef wall, pearl pickups, plaza babies,
// and the Blender slots (vendor, armourer, chest) with procedural stand-ins.
// Built once. The wall does not animate. Pearls and babies are instanced.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { merge, at, tint } from './models.js';
import { coralhavenSlot } from './coralhavenModel.js';
import { blenderHavenVillage } from './havenVillageModel.js';
import { pearlGeometry } from './pearlModel.js';
import { babyOctopusTemplate } from './babyOctopusModel.js';
import { addRange, syncRange } from './rangeDress.js';
import { addHavenDecor, syncHavenDecor } from './havenDecor.js';
import { addReefUpgrade } from './reefUpgrade.js';

const FOG_TOP = new THREE.Color(0x0c3e48);

function fadeCrest(geo) {
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  if (!pos || !col) return geo;
  let hi = -1e9;
  for (let i = 0; i < pos.count; i++) hi = Math.max(hi, pos.getY(i));
  const fog = FOG_TOP;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - (hi - 4.5)) / 4.5));
    if (t <= 0) continue;
    col.setXYZ(i, col.getX(i) * (1 - t) + fog.r * t, col.getY(i) * (1 - t) + fog.g * t, col.getZ(i) * (1 - t) + fog.b * t);
  }
  return geo;
}

function merged(parts) {
  if (!parts.length) return null;
  const g = fadeCrest(merge(parts));
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

function wallMeshes(village, world, posts) {
  const blocks = [];
  const coral = [];
  const kelp = [];
  const yAt = (x, z) => world.heightAt(x, z);
  for (const post of posts) {
    const ground = yAt(post.x, post.z);
    const a = post.a || 0;
    // local +X runs along the ring; local +Z faces into the basin
    const yaw = -a;
    const inwardX = -Math.sin(a);
    const inwardZ = Math.cos(a);
    const face = (dist) => [post.x + inwardX * dist, post.z + inwardZ * dist];
    const shelves = [
      { y: 1.5 * 0.4, w: 15.6, d: 4.4, h: 2.7 * 0.4, col: 0xb79a74 },
      { y: 4.5 * 0.4, w: 13.4, d: 3.5, h: 2.2 * 0.4, col: 0xcbb892 },
      { y: 7.2 * 0.4, w: 11.2, d: 2.8, h: 1.9 * 0.4, col: 0xd7c4a4 },
      { y: 9.5 * 0.4, w: 8.4, d: 2.1, h: 1.5 * 0.4, col: 0xe4d3b4 },
    ];
    for (const s of shelves) {
      const [x, z] = face(0.15 * (s.y / 9));
      const sh = blenderHavenVillage('reef_shelf'); blocks.push(at(tint(sh ? sh.scale(s.w, s.h, s.d) : new THREE.BoxGeometry(s.w, s.h, s.d), s.col), x, ground + s.y, z, 0, yaw, 0));
    }
    const plates = [2.6 * 0.4, 5.4 * 0.4, 8.0 * 0.4];
    for (let n = 0; n < plates.length; n++) {
      const [x, z] = face(1.7);
      const col = n === 0 ? 0xe07a78 : n === 1 ? 0xf2b37a : 0xc988b4;
      coral.push(at(tint(blenderHavenVillage('reef_plate') ?? new THREE.CylinderGeometry(2.15, 2.45, 0.32, 8), col), x, ground + plates[n], z, 1.15, yaw + n * 0.35, 0, 1, 0.4, 1));
      const sp = blenderHavenVillage('reef_sponge'); coral.push(sp ? at(tint(sp, n % 2 ? 0x3e9a78 : 0xd46a9a), x, ground + plates[n] + 1.15 * 0.4, z, 0, yaw, 0, 1, 0.4, 1) : at(tint(new THREE.SphereGeometry(1.15, 7, 5), n % 2 ? 0x3e9a78 : 0xd46a9a), x, ground + plates[n] + 1.15 * 0.4, z, 0, yaw, 0, 0.35, 1.55 * 0.4, 0.7));
    }
    for (let k = 0; k < 4; k++) {
      const side = (k - 1.5) * 2.4;
      const [x, z] = face(2.2);
      const ox = Math.cos(yaw) * side;
      const oz = Math.sin(yaw) * side;
      const kb = blenderHavenVillage('reef_kelp_blade'); const kh = (4.2 + (k % 2) * 1.1) * 0.4; kelp.push(at(tint(kb ? kb.scale(1, kh, 1) : new THREE.BoxGeometry(0.28, kh, 0.55), k % 2 ? 0x5c8045 : 0x85a35c), x + ox, ground + 2.3 * 0.4, z + oz, 0, yaw, 0.08));
    }
  }
  const matB = village.keepMat(toonMat({ vertexColors: true }));
  const matC = village.keepMat(toonMat({ vertexColors: true }));
  const matK = village.keepMat(toonMat({ vertexColors: true }));
  const group = new THREE.Group();
  group.name = 'reef-wall';
  for (const [parts, mat] of [[blocks, matB], [coral, matC], [kelp, matK]]) {
    const geo = merged(parts);
    if (!geo) continue;
    const m = new THREE.Mesh(village.keepGeo(geo), mat);
    m.castShadow = false;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/** top of a raised market/south terrace at (x, z), or null when (x, z) is off every terrace */
function terraceTopAt(world, plan, x, z) {
  let top = null;
  for (const t of plan?.terraces || []) {
    if (Math.abs(x - t.x) <= t.hw && Math.abs(z - t.z) <= t.hd) {
      const y = world.heightAt(t.x, t.z) + t.lift;
      top = top == null ? y : Math.max(top, y);
    }
  }
  return top;
}

/** floor a prop or pickup rests on: seabed, plaza medallion top, or a terrace top */
export function havenFloorAt(world, plan, x, z) {
  let y = world.heightAt(x, z);
  const t = world.havenPlazaTop;
  if (t && (x - t.x) ** 2 + (z - t.z) ** 2 <= t.r * t.r && t.y > y) y = t.y;
  const tt = terraceTopAt(world, plan, x, z);
  if (tt != null && tt > y) y = tt;
  return y;
}

function slotGroup(village, world, plan, spec, fallback) {
  const g = new THREE.Group();
  g.name = spec.slot || spec.kind;
  const piece = spec.slot ? coralhavenSlot(spec.slot) : null;
  let y = village.groundUnder(world, spec.x, spec.z, 0.9, 0.7, spec.rot || 0);
  // Terraces and the plaza medallion are raised boxes/discs that heightAt does not know about.
  const floor = havenFloorAt(world, plan, spec.x, spec.z);
  if (floor > y) y = floor;
  if (piece?.base) {
    const base = new THREE.Mesh(piece.base, village.shellMat);
    base.position.set(spec.x, y, spec.z);
    base.rotation.y = spec.rot || 0;
    base.castShadow = false;
    base.receiveShadow = true;
    g.add(base);
    if (piece.glow) {
      const glow = new THREE.Mesh(piece.glow, village.glowMat);
      glow.position.set(spec.x, y, spec.z);
      glow.rotation.y = spec.rot || 0;
      glow.castShadow = false;
      glow.receiveShadow = false;
      g.add(glow);
    }
  } else fallback(g, spec, y);
  return g;
}

function addMerged(village, parent, parts, x, y, z, rot) {
  const geo = merge(parts);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(village.keepGeo(geo), village.keepMat(toonMat({ vertexColors: true })));
  mesh.position.set(x, y, z);
  mesh.rotation.y = rot || 0;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function chestFallback(village, g, spec, y) {
  const wood = 0x8d5a34;
  const lid = 0xc9845a;
  const band = 0xf3dcc9;
  addMerged(village, g, [
    at(tint(new THREE.BoxGeometry(1.15, 0.58, 0.72), wood), 0, 0.29, 0),
    at(tint(new THREE.BoxGeometry(1.22, 0.16, 0.8), lid), 0, 0.64, 0),
    at(tint(new THREE.BoxGeometry(0.18, 0.22, 0.08), band), 0, 0.4, 0.38),
    at(tint(new THREE.BoxGeometry(1.05, 0.06, 0.06), band), 0, 0.62, 0.38),
  ], spec.x, y, spec.z, spec.rot);
}

function armourFallback(village, g, spec, y) {
  addMerged(village, g, [
    at(tint(new THREE.BoxGeometry(1.35, 0.7, 0.55), 0xc9845a), 0, 0.4, 0),
    at(tint(new THREE.SphereGeometry(0.55, 8, 6), 0xe7d7c4), 0, 0.95, -0.15, 0, 0, 0, 1.1, 0.7, 0.8),
    at(tint(new THREE.BoxGeometry(0.62, 0.78, 0.08), 0xf3dcc9), 0, 1.15, 0.28),
    at(tint(new THREE.BoxGeometry(0.5, 0.08, 0.1), 0x1a6d78), 0, 1.05, 0.32),
    at(tint(new THREE.BoxGeometry(0.5, 0.08, 0.1), 0x1a6d78), 0, 1.22, 0.32),
    at(tint(new THREE.SphereGeometry(0.16, 7, 5), 0xf0a06a), 0.35, 1.05, 0.15),
  ], spec.x, y, spec.z, spec.rot);
}

function vendorFallback(village, g, spec, y) {
  addMerged(village, g, [
    at(tint(new THREE.SphereGeometry(0.28, 8, 6), 0xf3dcc9), 0, 0.34, 0, 0.4, 0.2, 0.1, 0.9, 0.7, 0.9),
    at(tint(new THREE.SphereGeometry(0.16, 7, 5), 0xf0a06a), 0, 0.55, 0.22),
    at(tint(new THREE.SphereGeometry(0.05, 6, 5), 0xf7fbff), 0.06, 0.62, 0.34),
    at(tint(new THREE.SphereGeometry(0.05, 6, 5), 0xf7fbff), -0.06, 0.62, 0.34),
    at(tint(new THREE.SphereGeometry(0.02, 5, 4), 0x1a1208), 0.07, 0.62, 0.38),
    at(tint(new THREE.SphereGeometry(0.02, 5, 4), 0x1a1208), -0.05, 0.62, 0.38),
  ], spec.x, y, spec.z, spec.rot);
}

export function addHavenDress(village, world, plan) {
  const dress = new THREE.Group();
  dress.name = 'haven-dress';
  if (plan.wall?.length) dress.add(wallMeshes(village, world, plan.wall));
  if (plan.vendor) dress.add(slotGroup(village, world, plan, plan.vendor, (g, spec, y) => vendorFallback(village, g, spec, y)));
  if (plan.armourer) dress.add(slotGroup(village, world, plan, plan.armourer, (g, spec, y) => armourFallback(village, g, spec, y)));
  if (plan.chest) dress.add(slotGroup(village, world, plan, plan.chest, (g, spec, y) => chestFallback(village, g, spec, y)));

  const spots = plan.pearls || [];
  const n = Math.max(1, spots.length);
  const pGeo = pearlGeometry();
  const pearlMat = village.keepMat(toonMat({ vertexColors: !!pGeo, color: pGeo ? 0xffffff : 0xf4fbff }));
  const pearlGeo = pGeo || village.keepGeo(new THREE.SphereGeometry(0.25, 10, 8));
  const pearls = new THREE.InstancedMesh(pearlGeo, pearlMat, n);
  pearls.name = 'pearls';
  pearls.castShadow = false;
  pearls.receiveShadow = true;
  pearls.count = spots.length;
  pearls.frustumCulled = false;
  dress.add(pearls);

  const babyTpl = babyOctopusTemplate();
  const bGeo = babyTpl?.staticGeo || village.keepGeo(new THREE.SphereGeometry(0.18, 8, 6));
  const babies = new THREE.InstancedMesh(bGeo, village.keepMat(toonMat({ vertexColors: !!babyTpl?.staticGeo, color: 0xffffff })), 12);
  babies.name = 'babies';
  babies.castShadow = false;
  babies.receiveShadow = false;
  babies.count = 0;
  babies.frustumCulled = false;
  dress.add(babies);

  village.group.add(dress);
  dress.visible = false;
  village.dress = dress;
  village.pearlMesh = pearls;
  village.babyMesh = babies;
  village.pearlGot = new Set();
  village.babyN = 0;
  village._dummy = village._dummy || new THREE.Object3D();
  for (const s of spots) s.y = havenFloorAt(world, plan, s.x, s.z) + 0.44;
  village.syncPearls(0);
  addRange(village, world, plan);
  addHavenDecor(village, world, plan);
  addReefUpgrade(village);
}

export function syncHavenDress(village, world, t, dt = 0, rangeActive = false) {
  if (!village.dress || !village.plan) return;
  village.syncPearls(t);
  village.syncBabies(world, t);
  syncRange(village, dt, !!rangeActive);
  syncHavenDecor(village, world, t, dt);
}
