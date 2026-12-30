import { blenderVillageShark } from './villageSharkModel.js';
import { blenderHavenVillage } from './havenVillageModel.js';
// Sunken coral and shell village. Procedural rounded toon meshes, no textures.
import * as THREE from 'three';
import { toonMat, outlineMat, outline, addPatch } from './toon.js';
import { merge, at, puff, rbox, tint, smooth } from './models.js';
import { scallop, turban } from './shells.js';
import { planVillage, HAVEN_RIM_H } from './villagePlan.js';
import { SHORE_Z, HAVEN } from './bands.js';
import { waterDisc } from './placement.js';
import { coralhavenPiece, coralhavenSlot } from './coralhavenModel.js';
import { addHavenDress, syncHavenDress } from './havenDress.js';
import { planHavenDecor, syncPlotDecor } from './havenDecor.js';
import { addHavenStructureColliders } from './solidColliders.js';
import { planReefUpgrade, addReefUpgradeColliders } from './reefUpgrade.js';

const PLAZA_SINK = 0.04;
const PLAZA_Y_SCALE = 0.55;

/** top of the raised plaza medallion at (x, z), or null when (x, z) is off it or the kit is not loaded */
export function plazaTopAt(world, x, z) {
  const t = world?.havenPlazaTop;
  if (!t) return null;
  return (x - t.x) ** 2 + (z - t.z) ** 2 <= t.r * t.r ? t.y : null;
}

/** top of any raised Coralhaven terrace panel (market stage, south stage, armourer terrace) at (x, z), or null */
export function terraceTopAt(world, x, z) {
  const list = world?.havenTerraces;
  if (!list) return null;
  let top = null;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (Math.abs(x - t.x) <= t.hw && Math.abs(z - t.z) <= t.hd) {
      if (top == null || t.top > top) top = t.top;
    }
  }
  return top;
}

/** ground a character stands on: the seabed, or the plaza medallion / terrace stage top where higher */
/** Local height of a modelled puddle surface. Local y = 0 is the water, seated at y0 + 0.16. */
const PUDDLE_SEAT = 0.16;
const MODELLED_POOLS = new Set(['puddle', 'pond', 'drip', 'aircon', 'hose', 'dam', 'tidepool']);
function puddleLocalY(f) {
  if (f <= 0.55) return -0.09;
  if (f <= 0.90) return -0.09 + (f - 0.55) / 0.35 * 0.14;
  if (f <= 1.00) return 0.05;
  if (f <= 1.28) return 0.045 + (f - 1.00) / 0.28 * (-0.345);
  return -0.30;
}
export function puddleStandAt(world, x, z) {
  const list = world.carveHash?.at(x, z);
  if (!list || !list.length) return null;
  let best = null;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (!MODELLED_POOLS.has(o.kind) || !o.carve) continue;
    const d = waterDisc(world, o);
    const f = Math.hypot(x - o.x, z - o.z) / d.r;
    if (f > 1.28) continue;
    const seat = d.y0 + PUDDLE_SEAT;
    // Inside the water, stand on the water. On the rim and outer skirt, stand on the mud.
    const local = f <= 0.78 ? 0.012 : puddleLocalY(f) + 0.012;
    const y = seat + local;
    if (best == null || y > best) best = y;
  }
  return best;
}

export function standHeightAt(world, x, z) {
  let h = world.heightAt(x, z);
  const t = plazaTopAt(world, x, z);
  if (t != null && t > h) h = t;
  const tt = terraceTopAt(world, x, z);
  if (tt != null && tt > h) h = tt;
  const pw = puddleStandAt(world, x, z);
  if (pw != null && pw > h) h = pw;
  return h;
}

function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

function sharkGeo() {
  const b = blenderVillageShark(); if (b) return b;
  const parts = [];
  const cols = [0x7ea4bc, 0x8eb4c8, 0x6d93ad, 0x9ec0d2];
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const rad = 0.18 + 0.62 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * (1 - t * 0.35);
    const z = -t * 5.4 + 2.2;
    parts.push(at(tint(puff(Math.max(0.16, rad), 1), cols[i % cols.length]), 0, Math.sin(t * 2.2) * 0.05, z));
  }
  parts.push(at(tint(puff(0.22, 1), 0xdfeaf2), 0.55, 0.22, 0.4));
  parts.push(at(tint(puff(0.22, 1), 0xdfeaf2), -0.55, 0.22, 0.4));
  parts.push(at(tint(smooth(new THREE.SphereGeometry(0.16, 8, 6)), 0xe8eef4), 0, 0.15, 2.15, 0.4, 0, 0, 0.7, 0.45, 1.1));
  parts.push(at(tint(puff(0.28, 1), 0xc5d5e2), 0, 0.42, -0.2, 0, 0, 0.4, 0.35, 0.9, 0.7));
  parts.push(at(tint(puff(0.34, 1), 0xd5e2ec), 0, 0.05, -3.15, 0.6, 0, 0, 0.15, 0.85, 0.7));
  for (let i = 0; i < 10; i++) {
    const z = 1.4 - i * 0.42;
    const x = (i % 2 ? 0.28 : -0.28) * (0.6 + (i % 3) * 0.15);
    parts.push(at(tint(puff(0.07, 0), 0xf4f7fb), x, 0.28, z));
  }
  parts.push(at(tint(puff(0.06, 0), 0x1a1a1a), 0.16, 0.12, 2.05));
  parts.push(at(tint(puff(0.06, 0), 0x1a1a1a), -0.16, 0.12, 2.05));
  return merge(parts);
}

export class Village {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'village';
    this.group.frustumCulled = false;
    scene.add(this.group);
    this.plan = null;
    this.t = 0;
    this.near = false;
    this.mats = [];
    this.geos = [];
    this.lanternMats = [];
    this.sway = [];
    this.bubbles = [];
    this.keepers = [];
    this.shark = null;
    this.beamMat = null;
    this.outline = outlineMat(0x1a2430, 0.9);
    this.shellMat = toonMat({ vertexColors: true });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.mats.push(this.outline, this.shellMat, this.glowMat);
  }

  keepGeo(g) { this.geos.push(g); return g; }
  keepMat(m) { this.mats.push(m); return m; }

  dispose() {
    this.clear();
    for (const g of this.geos) g.dispose?.();
    for (const m of this.mats) m.dispose?.();
    this.geos.length = 0;
    this.mats.length = 0;
    this.scene.remove(this.group);
  }

  clear() {
    const kill = (o) => {
      o.traverse?.((c) => {
        if (c.userData?.ownGeo) c.geometry?.dispose?.();
        if (c.userData?.ownMat) c.material?.dispose?.();
      });
    };
    while (this.group.children.length) {
      const c = this.group.children.pop();
      kill(c);
      this.group.remove(c);
    }
    this.lanternMats = [];
    this.sway = [];
    this.bubbles = [];
    this.keepers = [];
    this.shark = null;
    this.beamMat = null;
    this.dress = null;
    this.pearlMesh = null;
    this.babyMesh = null;
    this.pearlGot = new Set();
    this.babyN = 0;
  }

  rebuild(world) {
    this.clear();
    if (!world) return null;
    this.plan = planVillage(world);
    const plan = this.plan;
    const yAt = (x, z) => world.heightAt(x, z);
    const add = (obj, role) => {
      obj.userData.role = role;
      this.group.add(obj);
      return obj;
    };

    const shellA = this.keepGeo(scallop(0));
    const shellB = this.keepGeo(scallop(1));
    const turb = this.keepGeo(turban());

    const hasBlenderRoofs = !!coralhavenSlot('HouseShellA')?.base;
    const homes = new THREE.Group();
    homes.name = 'homes';
    for (const h of plan.homes) {
      const g = new THREE.Group();
      if (!hasBlenderRoofs) {
        const roof = mesh(h.variant ? shellB : shellA, this.shellMat);
        roof.scale.setScalar(h.scale * 2.1);
        roof.position.y = 0.55;
        roof.rotation.y = h.rot;
        g.add(roof);
      }
      const body = mesh(turb, this.shellMat);
      body.scale.setScalar(h.scale * 1.35);
      body.rotation.y = h.rot + 0.4;
      const doorMat = this.keepMat(toonMat({ color: 0x24343c }));
      const door = mesh(this.keepGeo(puff(0.28, 1)), doorMat);
      door.scale.set(1.1, 1.35, 0.45);
      door.position.set(Math.sin(h.rot) * 0.7, 0.32, Math.cos(h.rot) * 0.7);
      g.add(body, door);
      outline(g, this.outline);
      g.position.set(h.x, yAt(h.x, h.z), h.z);
      homes.add(g);
    }
    add(homes, 'homes');


    const plaza = new THREE.Group();
    plaza.name = 'plaza';
    const floorY = yAt(plan.x, plan.z);
    const kitPlaza = coralhavenPiece('PlazaMedallion');
    // The Blender medallion is a raised stone disc, so anything standing on the plaza must use its top, not the seabed.
    world.havenPlazaTop = null;
    if (kitPlaza?.base) {
      const scXZ = plan.plaza.r / 5.03;
      if (!kitPlaza.base.boundingBox) kitPlaza.base.computeBoundingBox();
      world.havenPlazaTop = {
        x: plan.x, z: plan.z, r: plan.plaza.r,
        y: floorY - PLAZA_SINK + kitPlaza.base.boundingBox.max.y * PLAZA_Y_SCALE,
      };
      const baseM = mesh(kitPlaza.base, this.shellMat);
      baseM.position.set(plan.x, floorY - PLAZA_SINK, plan.z);
      baseM.scale.set(scXZ, PLAZA_Y_SCALE, scXZ);
      plaza.add(baseM);
      if (kitPlaza.glow) {
        const glowM = new THREE.Mesh(kitPlaza.glow, this.glowMat);
        glowM.castShadow = false; glowM.receiveShadow = false;
        glowM.position.set(plan.x, floorY - PLAZA_SINK, plan.z);
        glowM.scale.set(scXZ, PLAZA_Y_SCALE, scXZ);
        plaza.add(glowM);
      }
    } else {
      const disc = mesh(this.keepGeo(new THREE.CircleGeometry(plan.plaza.r, 28)), this.keepMat(toonMat({ color: 0x146e72, emissive: 0x3dffe4, emissiveIntensity: 0.55 })));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(plan.x, floorY + 0.04, plan.z);
      plaza.add(disc);
      const ring = mesh(this.keepGeo(new THREE.RingGeometry(plan.plaza.r * 0.62, plan.plaza.r * 0.78, 24)), this.keepMat(toonMat({ color: 0xb8fff4, emissive: 0x9fffee, emissiveIntensity: 0.7 })));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(plan.x, floorY + 0.06, plan.z);
      plaza.add(ring);
      const pebble = this.keepGeo(puff(0.16, 0));
      const sand = this.keepMat(toonMat({ color: 0xf0e2cc }));
      const rose = this.keepMat(toonMat({ color: 0xe7b2a2 }));
      for (let i = 0; i < 10; i++) {
        const t = i / 10;
        const a = t * Math.PI * 6.2;
        const rad = 1.1 + t * 3.4;
        const bit = mesh(i % 2 ? shellA : pebble, i % 2 ? this.shellMat : (i % 4 ? sand : rose));
        const sc = i % 2 ? 0.42 : 1;
        bit.scale.setScalar(sc);
        bit.position.set(plan.x + Math.cos(a) * rad, floorY + 0.08, plan.z + Math.sin(a) * rad);
        bit.rotation.y = a;
        plaza.add(bit);
      }
    }
    add(plaza, 'plaza');

    const lanterns = new THREE.Group();
    lanterns.name = 'lanterns';
    const nL = plan.lanterns.length;
    const dummy = new THREE.Object3D();
    const kitLantern = coralhavenPiece('ShellLantern');
    if (kitLantern?.base) {
      const baseM = new THREE.InstancedMesh(kitLantern.base, this.shellMat, Math.max(1, nL));
      baseM.castShadow = false; baseM.receiveShadow = true;
      const glowM = kitLantern.glow ? new THREE.InstancedMesh(kitLantern.glow, this.glowMat, Math.max(1, nL)) : null;
      if (glowM) { glowM.castShadow = false; glowM.receiveShadow = false; }
      for (let i = 0; i < nL; i++) {
        const L = plan.lanterns[i];
        // Lanterns ring the plaza on top of the raised medallion
        const onPlaza = plazaTopAt(world, L.x, L.z);
        const y = onPlaza != null ? onPlaza - 0.03 : yAt(L.x, L.z) - 0.06;
        dummy.position.set(L.x, y, L.z);
        dummy.rotation.set(0, L.rot || 0, 0);
        dummy.scale.setScalar(1.05);
        dummy.updateMatrix();
        baseM.setMatrixAt(i, dummy.matrix);
        if (glowM) glowM.setMatrixAt(i, dummy.matrix);
      }
      baseM.count = nL; baseM.instanceMatrix.needsUpdate = true; baseM.computeBoundingSphere();
      lanterns.add(baseM);
      if (glowM) { glowM.count = nL; glowM.instanceMatrix.needsUpdate = true; glowM.computeBoundingSphere(); lanterns.add(glowM); }
    } else {
      const postMat = this.keepMat(toonMat({ color: 0xc4b09a }));
      const postGeo = this.keepGeo(smooth(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 6)));
      const pearlMat = this.keepMat(toonMat({ color: 0xfff6ea, emissive: 0xffe2a8, emissiveIntensity: 0.35 }));
      this.lanternMats.push(pearlMat);
      const pearlGeo = this.keepGeo(puff(0.22, 1));
      const posts = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, nL));
      const pearls = new THREE.InstancedMesh(pearlGeo, pearlMat, Math.max(1, nL));
      posts.castShadow = false; pearls.castShadow = false;
      posts.receiveShadow = true; pearls.receiveShadow = false;
      for (let i = 0; i < nL; i++) {
        const L = plan.lanterns[i];
        const y = yAt(L.x, L.z);
        dummy.position.set(L.x, y + 0.55, L.z);
        dummy.rotation.set(0, L.rot || 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
        dummy.position.set(L.x, y + 1.22, L.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pearls.setMatrixAt(i, dummy.matrix);
      }
      posts.count = nL; pearls.count = nL;
      posts.instanceMatrix.needsUpdate = true;
      pearls.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
      pearls.computeBoundingSphere();
      lanterns.add(posts, pearls);
    }
    add(lanterns, 'lanterns');

    const arch = new THREE.Group();
    arch.name = 'arch';
    arch.add(this.meshArch(plan.arch));
    if (plan.gate) {
      const gate = this.meshArch(plan.gate);
      arch.add(gate);
    }
    add(arch, 'arch');

    const hall = new THREE.Group();
    hall.name = 'hall';
    const lower = mesh(shellA, this.shellMat);
    const upper = mesh(shellB, this.shellMat);
    lower.scale.set(4.2, 1.6, 3.4);
    upper.scale.set(3.8, 1.5, 3.1);
    upper.rotation.z = Math.PI * 0.92;
    upper.position.y = 1.15;
    const pearl = mesh(this.keepGeo(puff(0.35, 1)), this.keepMat(toonMat({ color: 0xfff4e4, emissive: 0xffe8c0, emissiveIntensity: 0.25 })));
    pearl.position.set(0, 0.45, 0.2);
    hall.add(lower, upper, pearl);
    hall.position.set(plan.hall.x, yAt(plan.hall.x, plan.hall.z), plan.hall.z);
    hall.rotation.y = plan.hall.rot;
    add(hall, 'hall');

    const stalls = new THREE.Group();
    stalls.name = 'stalls';
    const wood = this.keepMat(toonMat({ color: 0xc9845a }));
    const box = this.keepGeo(rbox(1.5, 0.7, 0.8, 0.08, 2));
    const liftAt = (x, z) => {
      let lift = 0;
      for (const t of plan.terraces || []) {
        if (Math.abs(x - t.x) <= t.hw && Math.abs(z - t.z) <= t.hd) lift = Math.max(lift, t.lift);
      }
      return lift;
    };
    const kitAlcove = coralhavenPiece('ShellAlcove');
    const nSt = plan.stalls.length;
    const stallAlcBase = kitAlcove?.base ? new THREE.InstancedMesh(kitAlcove.base, this.shellMat, Math.max(1, nSt)) : null;
    const stallAlcGlow = kitAlcove?.glow ? new THREE.InstancedMesh(kitAlcove.glow, this.glowMat, Math.max(1, nSt)) : null;
    if (stallAlcBase) { stallAlcBase.castShadow = false; stallAlcBase.receiveShadow = true; }
    if (stallAlcGlow) { stallAlcGlow.castShadow = false; stallAlcGlow.receiveShadow = false; }
    for (let idx = 0; idx < nSt; idx++) {
      const s = plan.stalls[idx];
      const g = new THREE.Group();
      g.userData.stall = s.i;
      const counter = mesh(box, wood);
      counter.position.y = 0.4;
      g.add(counter, this.shopkeeper(s.i, shellA));
      const sy = yAt(s.x, s.z) + liftAt(s.x, s.z);
      if (stallAlcBase) {
        // Place the bailer-shell alcove just behind the counter, opening out toward the plaza
        const bx = s.x - Math.sin(s.rot) * 0.65;
        const bz = s.z - Math.cos(s.rot) * 0.65;
        dummy.position.set(bx, sy - 0.04, bz);
        dummy.rotation.set(0, s.rot, 0);
        dummy.scale.setScalar(0.5);
        dummy.updateMatrix();
        stallAlcBase.setMatrixAt(idx, dummy.matrix);
        if (stallAlcGlow) stallAlcGlow.setMatrixAt(idx, dummy.matrix);
      } else {
        const awn = mesh(shellA, this.shellMat);
        awn.scale.set(1.6, 0.7, 1.2);
        awn.position.y = 1.15;
        g.add(awn);
      }
      g.position.set(s.x, sy, s.z);
      g.rotation.y = s.rot;
      stalls.add(g);
    }
    if (stallAlcBase) {
      stallAlcBase.count = nSt; stallAlcBase.instanceMatrix.needsUpdate = true; stallAlcBase.computeBoundingSphere();
      stalls.add(stallAlcBase);
    }
    if (stallAlcGlow) {
      stallAlcGlow.count = nSt; stallAlcGlow.instanceMatrix.needsUpdate = true; stallAlcGlow.computeBoundingSphere();
      stalls.add(stallAlcGlow);
    }
    add(stalls, 'stalls');

    const shark = new THREE.Group();
    shark.name = 'shark';
    const sharkGeometry = this.keepGeo(sharkGeo());
    const body = mesh(sharkGeometry, this.keepMat(this.sharkSwimMat(toonMat({ vertexColors: true }), sharkGeometry)));
    shark.add(body);
    // Own outline material so the ink line bends with the tail instead of staying rigid.
    outline(shark, this.keepMat(this.sharkSwimMat(outlineMat(0x1a2430, 0.9), sharkGeometry)));
    shark.userData.loop = plan.shark;
    shark.userData.ang = (world.seed % 628) / 100;
    this.shark = shark;
    add(shark, 'shark');
    this.placeShark(0, world);

    const life = new THREE.Group();
    life.name = 'life';
    const fanMat = this.keepMat(toonMat({ color: 0x3e9a78 }));
    const fanGeo = this.keepGeo(puff(0.35, 1));
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      const x = plan.x + Math.cos(a) * (5 + (i % 3));
      const z = plan.z + Math.sin(a) * (5 + (i % 2));
      const fan = mesh(fanGeo, i % 2 ? fanMat : this.keepMat(toonMat({ color: 0xd46a9a })));
      fan.scale.set(0.45, 1.1, 0.2);
      fan.position.set(x, yAt(x, z) + 0.4, z);
      fan.userData.base = fan.rotation.z;
      this.sway.push(fan);
      life.add(fan);
    }
    const bubGeo = this.keepGeo(puff(0.08, 0));
    const bubMat = this.keepMat(toonMat({ color: 0xd7f4ff, transparent: true, opacity: 0.55 }));
    const chim = plan.homes[0];
    for (let i = 0; i < 6; i++) {
      const b = mesh(bubGeo, bubMat);
      b.userData.ownGeo = false;
      b.position.set(chim.x, yAt(chim.x, chim.z) + 0.8 + i * 0.35, chim.z);
      b.userData.ph = i / 6;
      this.bubbles.push(b);
      life.add(b);
    }
    add(life, 'life');
    this.addHavenModules(world, plan, yAt, add);
    this.havenLayout = planHavenDecor(world, plan);
    this.reefLayout = planReefUpgrade(world, plan, this.havenLayout);
    this.seatColliders(world, plan);
    this.seedMarket(world, plan);
    addHavenDress(this, world, plan);
    // No sea current anywhere in the Coralhaven basin: the flat floor (54 m) plus the rim (88 m) and a buffer past the rim.
    world.marketCalm = { x: plan.x, z: plan.z, r: HAVEN.rimR + 10 };
    return plan;
  }

  /** a sea creature peeking from a shell at the stall */
  shopkeeper(i, shellGeo) {
    const g = new THREE.Group();
    g.name = 'keeper';
    const shell = mesh(shellGeo, this.shellMat);
    shell.scale.set(0.7, 0.55, 0.7);
    shell.position.set(0.15, 0.95, 0.05);
    shell.rotation.set(0.4, 0.6, 0.2);
    const kName = ['keeper_crab', 'keeper_fish', 'keeper_seahorse'][i % 3];
    const kGeo = blenderHavenVillage(kName);
    if (kGeo) {
      const kMat = this.keepMat(toonMat({ vertexColors: true }));
      g.add(mesh(this.keepGeo(kGeo), kMat), shell);
      g.userData.baseY = 0;
      g.userData.ph = i * 1.7;
      this.keepers.push(g);
      return g;
    }
    const cols = [0xf0a06a, 0x6ec8e0, 0xe07a9a];
    const bodyMat = this.keepMat(toonMat({ color: cols[i % cols.length] }));
    const eyeMat = this.keepMat(toonMat({ color: 0xf7fbff }));
    const pupil = this.keepMat(toonMat({ color: 0x1a1208 }));
    if (i % 3 === 0) {
      const body = mesh(this.keepGeo(new THREE.SphereGeometry(0.16, 8, 6)), bodyMat);
      body.position.set(0, 1.02, 0.28);
      const stalkGeo = this.keepGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 5));
      const eyeGeo = this.keepGeo(new THREE.SphereGeometry(0.045, 6, 5));
      const dotGeo = this.keepGeo(new THREE.SphereGeometry(0.02, 5, 4));
      for (const side of [-1, 1]) {
        const stalk = mesh(stalkGeo, bodyMat);
        stalk.position.set(side * 0.07, 1.18, 0.3);
        const eye = mesh(eyeGeo, eyeMat);
        eye.position.set(side * 0.08, 1.28, 0.32);
        const dot = mesh(dotGeo, pupil);
        dot.position.set(side * 0.09, 1.29, 0.36);
        g.add(stalk, eye, dot);
      }
      g.add(body);
    } else if (i % 3 === 1) {
      const body = mesh(this.keepGeo(new THREE.SphereGeometry(0.14, 8, 6)), bodyMat);
      body.scale.set(1.5, 0.85, 0.7);
      body.position.set(0, 1.05, 0.3);
      const tail = mesh(this.keepGeo(new THREE.ConeGeometry(0.08, 0.16, 5)), bodyMat);
      tail.rotation.x = Math.PI / 2;
      tail.position.set(0, 1.05, 0.08);
      const eye = mesh(this.keepGeo(new THREE.SphereGeometry(0.035, 6, 5)), eyeMat);
      eye.position.set(0.08, 1.1, 0.4);
      const dot = mesh(this.keepGeo(new THREE.SphereGeometry(0.016, 5, 4)), pupil);
      dot.position.set(0.09, 1.11, 0.43);
      g.add(body, tail, eye, dot);
    } else {
      const body = mesh(this.keepGeo(new THREE.SphereGeometry(0.12, 8, 6)), bodyMat);
      body.scale.set(0.8, 1.4, 0.8);
      body.position.set(0, 1.12, 0.26);
      const snout = mesh(this.keepGeo(new THREE.SphereGeometry(0.06, 6, 5)), bodyMat);
      snout.scale.set(0.7, 0.7, 1.4);
      snout.position.set(0, 1.16, 0.38);
      const eye = mesh(this.keepGeo(new THREE.SphereGeometry(0.03, 6, 5)), eyeMat);
      eye.position.set(0.05, 1.24, 0.32);
      g.add(body, snout, eye);
    }
    g.add(shell);
    g.userData.baseY = 0;
    g.userData.ph = i * 1.7;
    this.keepers.push(g);
    return g;
  }

  /** a coral and a shell half beside the first stall, so a first trade is in reach */
  seedMarket(world, plan) {
    const stall = plan.stalls?.[0];
    if (!stall || !world.gather) return;
    const put = (id, kind, dx, dz) => {
      if (world.gather.some((g) => g.id === id)) return;
      const x = stall.x + dx, z = stall.z + dz;
      world.gather.push({ id, kind, x, z, y: world.heightAt(x, z), rot: 0.6, s: 1 });
    };
    put('omktcoral', 'coral', 1.15, 0.35);
    put('omktshell', 'shellhalf', 1.25, -0.45);
  }

  /** Subtle side-to-side tail swim: a body wave starts behind the head and grows toward the tail, plus a slight whole-body sway. */
  sharkSwimMat(mat, geo) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const head = bb.max.z, len = Math.max(0.5, bb.max.z - bb.min.z);
    const halfW = Math.max(0.2, (bb.max.x - bb.min.x) * 0.5);
    this.sharkSwimU = this.sharkSwimU || { value: new THREE.Vector2(0, 1) };
    const u = this.sharkSwimU;
    const glsl = `
{
  float skS = clamp((${head.toFixed(3)} - position.z) / ${len.toFixed(3)}, 0.0, 1.0);
  float skA = uSharkSwim.x * 2.6;
  float skTail = smoothstep(0.25, 1.0, skS);
  skTail *= skTail;
  float skLat = sin(skA - skS * 3.2) * skTail * ${(len * 0.075).toFixed(3)};
  // gentle whole-body sway, small at the head
  skLat += sin(skA * 0.5) * ${(len * 0.012).toFixed(3)} * (1.0 - skS * 0.5);
  transformed.x += skLat * uSharkSwim.y;
  // pectoral fins: out past the body sides, a small slow flap
  float skPec = smoothstep(${(halfW * 0.55).toFixed(3)}, ${(halfW * 0.95).toFixed(3)}, abs(position.x))
    * (1.0 - smoothstep(0.45, 0.75, skS));
  transformed.y += sin(skA * 0.5 + 1.2) * skPec * ${(len * 0.018).toFixed(3)} * uSharkSwim.y;
}`;
    addPatch(mat, 'villageSharkSwim', (sh) => {
      sh.uniforms.uSharkSwim = u;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uSharkSwim;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + glsl);
    });
    return mat;
  }

  placeShark(ang, world) {
    const s = this.shark;
    if (!s || !world) return;
    const loop = s.userData.loop;
    const x = loop.x + Math.cos(ang) * loop.r;
    const z = loop.z + Math.sin(ang) * loop.r * 0.72;
    const y = world.heightAt(x, z) + 1.35;
    s.position.set(x, y, z);
    s.rotation.y = -ang + Math.PI / 2;
  }

  update(dt, world, player) {
    if (!this.plan || !world || !player) return;
    const inland = player.z < SHORE_Z - 40 && (world.seaDepth?.(player.x, player.z) || 0) < 0.25;
    this.group.visible = !inland;
    if (inland) { this.near = false; return; }
    const dx = player.x - this.plan.x, dz = player.z - this.plan.z;
    this.near = dx * dx + dz * dz < 120 * 120;
    if (!this.near) return;
    this.t += dt;
    const night = world.night || 0;
    for (let i = 0; i < this.lanternMats.length; i++) {
      const m = this.lanternMats[i];
      m.emissiveIntensity = 0.2 + night * 0.7 + Math.sin(this.t * 1.6 + i) * 0.08;
    }
    if (this.beamMat) this.beamMat.opacity = 0.10 + 0.04 * (0.5 + 0.5 * Math.sin(this.t * 0.55));
    if (this.beamGroup) {
      this.beamGroup.position.x = Math.sin(this.t * 0.07) * 0.85;
      this.beamGroup.position.z = Math.cos(this.t * 0.05) * 0.65;
    }
    for (let i = 0; i < this.sway.length; i++) {
      const f = this.sway[i];
      f.rotation.z = Math.sin(this.t * 0.8 + i) * 0.18;
    }
    for (let i = 0; i < this.keepers.length; i++) {
      const k = this.keepers[i];
      k.position.y = (k.userData.baseY || 0) + Math.sin(this.t * 2.2 + (k.userData.ph || 0)) * 0.035;
    }
    const chim = this.plan.homes[0];
    const baseY = world.heightAt(chim.x, chim.z) + 0.7;
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const u = (this.t * 0.22 + b.userData.ph) % 1;
      b.position.y = baseY + u * 2.4;
      b.position.x = chim.x + Math.sin(u * 8 + i) * 0.15;
    }
    if (this.shark) {
      this.shark.userData.ang += dt * 0.18;
      this.placeShark(this.shark.userData.ang, world);
      if (this.sharkSwimU) this.sharkSwimU.value.set(this.t, 1);
      // slow, slight roll with the tail beat
      this.shark.rotation.z = Math.sin(this.t * 1.3) * 0.035;
    }
    if (this.dress?.visible) syncHavenDress(this, world, this.t, dt, !!this.rangeActive);
  }

  setBabyCount(n) {
    this.babyN = Math.max(0, Math.min(12, n | 0));
  }

  setPearlGot(ids) {
    this.pearlGot = new Set(ids || []);
    this.syncPearls(this.t || 0);
  }

  notePearl(id) {
    if (!this.pearlGot) this.pearlGot = new Set();
    this.pearlGot.add(id);
  }

  syncPearls(t) {
    const mesh = this.pearlMesh;
    const spots = this.plan?.pearls || [];
    if (!mesh || !spots.length) return;
    const dummy = this._dummy || (this._dummy = new THREE.Object3D());
    const got = this.pearlGot || new Set();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const hide = got.has(s.id);
      const bob = hide ? 0 : Math.sin(t * 1.2 + i) * 0.05;
      dummy.position.set(s.x, (s.y || 0) + bob, s.z);
      dummy.rotation.set(0, t * 0.15 + i, 0);
      dummy.scale.setScalar(hide ? 0.0001 : 1.7);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = spots.length;
    mesh.instanceMatrix.needsUpdate = true;
  }

  syncBabies(world, t) {
    const mesh = this.babyMesh;
    const plan = this.plan;
    if (!mesh || !plan) return;
    const n = this.babyN || 0;
    const dummy = this._dummy || (this._dummy = new THREE.Object3D());
    for (let i = 0; i < n; i++) {
      const ang = t * 0.18 + i * (Math.PI * 2 / 12);
      const rad = 3.2 + (i % 5) * 0.55;
      const x = plan.x + Math.sin(ang) * rad;
      const z = plan.z + Math.cos(ang) * rad * 0.86;
      // Babies wander across the plaza, so stand on the medallion top where it is raised, and only bob upward.
      const y = standHeightAt(world, x, z) + 0.01 + (Math.sin(t * 1.5 + i) * 0.5 + 0.5) * 0.06;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, -ang + Math.PI / 2, 0);
      dummy.scale.setScalar(0.92);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** a pearl on the floor within reach, or null */
  scoopPearls(x, z, r = 1.6) {
    const spots = this.plan?.pearls || [];
    const got = this.pearlGot;
    for (const s of spots) {
      if (got?.has(s.id)) continue;
      if (Math.hypot(s.x - x, s.z - z) <= r) return s;
    }
    return null;
  }

  chestNear(x, z, r = 3.2) {
    const c = this.plan?.chest;
    if (!c) return null;
    return Math.hypot(x - c.x, z - c.z) <= r ? c : null;
  }

  armourNear(x, z, r = 3.2) {
    const c = this.plan?.armourer;
    if (!c) return null;
    return Math.hypot(x - c.x, z - c.z) <= r ? c : null;
  }

  rangeNear(x, z, r = 3.2) {
    const c = this.plan?.range?.sign;
    if (!c) return null;
    return Math.hypot(x - c.x, z - c.z) <= r ? c : null;
  }

  abilityNear(x, z, r = 3.2) {
    const c = this.plan?.ability;
    if (!c) return null;
    return Math.hypot(x - c.x, z - c.z) <= r ? c : null;
  }

  /** nearest stall within r, or null */
  stallNear(x, z, r = 3.2) {
    const stalls = this.plan?.stalls || [];
    let best = null, bd = r;
    for (const s of stalls) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  plotNear(x, z, r) {
    const p = this.plan?.plot;
    if (!p) return null;
    const reach = r ?? (p.r + 1.2);
    return Math.hypot(x - p.x, z - p.z) <= reach ? p : null;
  }

  benchNear(x, z, r = 3.4) {
    const b = this.plan?.bench;
    if (!b) return null;
    return Math.hypot(x - b.x, z - b.z) <= r ? b : null;
  }

  syncPlotOwned(owned) {
    this.plotOwned = owned || [];
    syncPlotDecor(this, this.plotOwned);
  }

  /** lowest terrain height under a piece's footprint (sampled grid), so a base on a slope never shows a gap */
  groundUnder(world, x, z, hx, hz, rot = 0) {
    const c = Math.cos(rot), s = Math.sin(rot);
    let lo = Infinity;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const lx = (i / 3) * hx, lz = (j / 3) * hz;
      lo = Math.min(lo, world.heightAt(x + c * lx + s * lz, z - s * lx + c * lz));
    }
    return lo;
  }

  /** Coralhaven arch using Blender CoralArch kit piece (procedural fallback if GLB unavailable). */
  meshArch(spec) {
    const g = new THREE.Group();
    const span = spec.span || 2.4;
    const tall = spec.tall || 1;
    const kitArch = coralhavenPiece('CoralArch');
    if (kitArch?.base) {
      // Native CoralArch leg centres sit at +/-5.35 m; scale so legs align with foot colliders at +/-span.
      const sx = span / 5.35;
      const sy = sx * Math.min(1.12, Math.max(0.95, tall * 0.92));
      const baseM = mesh(kitArch.base, this.shellMat);
      baseM.scale.set(sx, sy, sx);
      baseM.position.y = -0.08;
      g.add(baseM);
      if (kitArch.glow) {
        const glowM = new THREE.Mesh(kitArch.glow, this.glowMat);
        glowM.castShadow = false; glowM.receiveShadow = false;
        glowM.scale.set(sx, sy, sx);
        glowM.position.y = -0.08;
        g.add(glowM);
      }
    } else {
      const coral = this.keepMat(toonMat({ color: 0xe07a78 }));
      const coral2 = this.keepMat(toonMat({ color: 0xf2b37a }));
      const puffG = this.keepGeo(puff(0.45, 1));
      const left = mesh(puffG, coral);
      const right = mesh(puffG, coral2);
      left.position.set(-span, 0.9 * tall, 0);
      right.position.set(span, 0.9 * tall, 0);
      left.scale.set(0.8 * tall, 2.5 * tall, 0.8 * tall);
      right.scale.set(0.8 * tall, 2.5 * tall, 0.8 * tall);
      const arc = mesh(this.keepGeo(new THREE.TorusGeometry(span, 0.28 * tall, 6, 16, Math.PI)), coral);
      arc.position.y = 0.05;
      g.add(left, right, arc);
      outline(g, this.outline);
    }
    g.position.set(spec.x, 0, spec.z);
    g.rotation.y = spec.rot || 0;
    return g;
  }

  addHavenModules(world, plan, yAt, add) {
    const dummy = new THREE.Object3D();
    const yOf = (x, z) => yAt(x, z);

    if (plan.arch) {
      const arch = this.group.children.find((c) => c.name === 'arch');
      const y = yOf(plan.arch.x, plan.arch.z);
      if (arch) arch.children[0].position.y = y;
      if (plan.gate && arch?.children[1]) arch.children[1].position.y = yOf(plan.gate.x, plan.gate.z);
    }

    const pillars = new THREE.Group();
    pillars.name = 'pillars';
    const pCount = plan.pillars?.length || 0;
    const pN = Math.max(1, pCount);
    const kitPillar = coralhavenPiece('ReefPillar');
    if (kitPillar?.base) {
      const pBase = new THREE.InstancedMesh(kitPillar.base, this.shellMat, pN);
      pBase.castShadow = false; pBase.receiveShadow = true;
      const pGlow = kitPillar.glow ? new THREE.InstancedMesh(kitPillar.glow, this.glowMat, pN) : null;
      if (pGlow) { pGlow.castShadow = false; pGlow.receiveShadow = false; }
      for (let i = 0; i < pCount; i++) {
        const p = plan.pillars[i];
        dummy.position.set(p.x, yOf(p.x, p.z) - 0.10, p.z);
        dummy.rotation.set(0, p.rot || 0, 0);
        dummy.scale.setScalar(0.68);
        dummy.updateMatrix();
        pBase.setMatrixAt(i, dummy.matrix);
        if (pGlow) pGlow.setMatrixAt(i, dummy.matrix);
      }
      pBase.count = pCount; pBase.instanceMatrix.needsUpdate = true; pBase.computeBoundingSphere();
      pillars.add(pBase);
      if (pGlow) { pGlow.count = pCount; pGlow.instanceMatrix.needsUpdate = true; pGlow.computeBoundingSphere(); pillars.add(pGlow); }
    } else {
      const pGeo = this.keepGeo(smooth(new THREE.CylinderGeometry(0.34, 0.48, 3.4, 7)));
      const pMat = this.keepMat(toonMat({ color: 0xe7d7c4, emissive: 0x1a4c52, emissiveIntensity: 0.08 }));
      const pMesh = new THREE.InstancedMesh(pGeo, pMat, pN);
      pMesh.castShadow = false;
      pMesh.receiveShadow = true;
      for (let i = 0; i < pCount; i++) {
        const p = plan.pillars[i];
        dummy.position.set(p.x, yOf(p.x, p.z) + 1.7, p.z);
        dummy.rotation.set(0, p.rot || 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pMesh.setMatrixAt(i, dummy.matrix);
      }
      pMesh.count = pCount;
      pMesh.instanceMatrix.needsUpdate = true;
      pMesh.computeBoundingSphere();
      pillars.add(pMesh);
    }
    add(pillars, 'pillars');

    const shelves = new THREE.Group();
    shelves.name = 'terraces';
    const tN = Math.max(1, plan.terraces?.length || 0);
    const tGeo = this.keepGeo(new THREE.BoxGeometry(1, 1, 1));
    const tMat = this.keepMat(toonMat({ color: 0xd9cbb4, emissive: 0x143e44, emissiveIntensity: 0.06 }));
    const tMesh = new THREE.InstancedMesh(tGeo, tMat, tN);
    tMesh.castShadow = false;
    tMesh.receiveShadow = true;
    for (let i = 0; i < (plan.terraces?.length || 0); i++) {
      const t = plan.terraces[i];
      const y = yOf(t.x, t.z);
      dummy.position.set(t.x, y + t.lift * 0.5, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.hw * 2, Math.max(0.4, t.lift), t.hd * 2);
      dummy.updateMatrix();
      tMesh.setMatrixAt(i, dummy.matrix);
    }
    tMesh.count = plan.terraces?.length || 0;
    tMesh.instanceMatrix.needsUpdate = true;
    tMesh.computeBoundingSphere();
    shelves.add(tMesh);
    add(shelves, 'terraces');

    const plot = new THREE.Group();
    plot.name = 'plot';
    if (plan.plot) {
      const P = plan.plot;
      const y = yOf(P.x, P.z);
      const ring = mesh(this.keepGeo(new THREE.RingGeometry(P.r * 0.72, P.r, 20)), this.keepMat(toonMat({ color: 0xf2fbff, emissive: 0x8ef6ea, emissiveIntensity: 0.45 })));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(P.x, y + 0.05, P.z);
      plot.add(ring);
      const postGeo = this.keepGeo(smooth(new THREE.BoxGeometry(0.18, 0.7, 0.18)));
      const postMat = this.keepMat(toonMat({ color: 0xf2fbff }));
      const posts = new THREE.InstancedMesh(postGeo, postMat, 4);
      posts.castShadow = false;
      const c = P.r * 0.78;
      const corners = [[c, c], [c, -c], [-c, c], [-c, -c]];
      for (let i = 0; i < 4; i++) {
        dummy.position.set(P.x + corners[i][0], y + 0.35, P.z + corners[i][1]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
      }
      posts.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
      plot.add(posts);
      const kitAlc = coralhavenPiece('ShellAlcove');
      if (kitAlc?.base) {
        // Frame the east shoulder of the Home Plot while keeping the marked ring clear for placing a Den
        const ax = P.x + 4.3, az = P.z;
        // ShellAlcove footprint is ~5.3 x 4.5 m at scale 0.78, turned -90 deg (local x runs along world z)
        const ay = this.groundUnder(world, ax, az, 2.3, 2.65, 0) - 0.08;
        const alcBase = mesh(kitAlc.base, this.shellMat);
        alcBase.position.set(ax, ay, az);
        alcBase.rotation.y = -Math.PI / 2;
        alcBase.scale.setScalar(0.78);
        plot.add(alcBase);
        if (kitAlc.glow) {
          const alcGlow = new THREE.Mesh(kitAlc.glow, this.glowMat);
          alcGlow.castShadow = false; alcGlow.receiveShadow = false;
          alcGlow.position.set(ax, ay, az);
          alcGlow.rotation.y = -Math.PI / 2;
          alcGlow.scale.setScalar(0.78);
          plot.add(alcGlow);
        }
      }
    }
    add(plot, 'plot');

    const bench = new THREE.Group();
    bench.name = 'bench';
    if (plan.bench) {
      const B = plan.bench;
      const kitBench = coralhavenPiece('CraftBench');
      if (kitBench?.base) {
        // CraftBench footprint is ~2.7 x 1.4 m at scale 0.78; seat it on the lowest ground under that footprint
        const y = this.groundUnder(world, B.x, B.z, 1.35, 0.75, 0) - 0.06;
        const bBase = mesh(kitBench.base, this.shellMat);
        bBase.position.set(B.x, y, B.z);
        bBase.rotation.y = 0; // face +Z toward the Home Plot
        bBase.scale.setScalar(0.78);
        bench.add(bBase);
        if (kitBench.glow) {
          const bGlow = new THREE.Mesh(kitBench.glow, this.glowMat);
          bGlow.castShadow = false; bGlow.receiveShadow = false;
          bGlow.position.set(B.x, y, B.z);
          bGlow.rotation.y = 0;
          bGlow.scale.setScalar(0.78);
          bench.add(bGlow);
        }
      } else {
        const y = yOf(B.x, B.z);
        const wood = this.keepMat(toonMat({ color: 0xc9845a }));
        const top = mesh(this.keepGeo(new THREE.BoxGeometry(1.5, 0.12, 0.7)), wood);
        top.position.set(B.x, y + 0.72, B.z);
        const legGeo = this.keepGeo(new THREE.BoxGeometry(0.12, 0.6, 0.12));
        for (const s of [[-0.6, -0.24], [-0.6, 0.24], [0.6, -0.24], [0.6, 0.24]]) {
          const leg = mesh(legGeo, wood);
          leg.position.set(B.x + s[0], y + 0.32, B.z + s[1]);
          bench.add(leg);
        }
        const mark = mesh(this.keepGeo(new THREE.BoxGeometry(0.34, 0.08, 0.34)), this.keepMat(toonMat({ color: 0x1a6d78, emissive: 0x3dffe4, emissiveIntensity: 0.4 })));
        mark.position.set(B.x, y + 0.8, B.z);
        bench.add(top, mark);
      }
    }
    add(bench, 'bench');

    const beams = new THREE.Group();
    beams.name = 'beams';
    // Scattered, slender underwater god rays: thin ribbons leaning at one natural sun angle,
    // feathered to nothing at the water surface, at the seabed and along both side edges.
    const TW = 32, TH = 64;
    const texData = new Uint8Array(TW * TH * 4);
    for (let ty = 0; ty < TH; ty++) {
      const vFade = Math.pow(Math.sin(Math.PI * (ty / (TH - 1))), 1.25);
      for (let tx = 0; tx < TW; tx++) {
        const hFade = Math.pow(Math.sin(Math.PI * (tx / (TW - 1))), 0.9);
        const a = Math.round(255 * vFade * hFade);
        const k = (ty * TW + tx) * 4;
        texData[k] = a; texData[k + 1] = a; texData[k + 2] = a; texData[k + 3] = a;
      }
    }
    const rayTex = new THREE.DataTexture(texData, TW, TH, THREE.RGBAFormat);
    rayTex.magFilter = THREE.LinearFilter;
    rayTex.minFilter = THREE.LinearFilter;
    rayTex.needsUpdate = true;
    this.keepTex = this.keepTex || [];
    this.keepTex.push(rayTex);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xc9fff7, alphaMap: rayTex, transparent: true, opacity: 0.12, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    beamMat.forceSinglePass = true;
    this.keepMat(beamMat);
    this.beamMat = beamMat;
    // lx, lz relative to the plaza; w = ribbon width; lean = tilt from vertical (rad); twist = ribbon facing
    const rays = [
      { lx: -9.5, lz: 3.0, w: 0.9, lean: 0.36, twist: 0.3 },
      { lx: -6.0, lz: -5.5, w: 0.55, lean: 0.40, twist: 1.1 },
      { lx: -2.5, lz: 7.5, w: 0.75, lean: 0.33, twist: 0.6 },
      { lx: 1.5, lz: -8.0, w: 1.1, lean: 0.38, twist: 0.2 },
      { lx: 4.0, lz: 4.5, w: 0.6, lean: 0.42, twist: 1.4 },
      { lx: 7.5, lz: -2.0, w: 0.85, lean: 0.35, twist: 0.8 },
      { lx: 11.0, lz: 3.5, w: 0.7, lean: 0.39, twist: 0.4 },
      { lx: 14.5, lz: -1.0, w: 0.5, lean: 0.34, twist: 1.2 },
      { lx: -13.0, lz: -3.0, w: 0.8, lean: 0.37, twist: 0.9 },
      { lx: -4.0, lz: 12.0, w: 0.65, lean: 0.41, twist: 0.1 },
      { lx: 5.5, lz: 11.0, w: 0.95, lean: 0.36, twist: 0.7 },
      { lx: 9.0, lz: -9.5, w: 0.6, lean: 0.40, twist: 1.0 },
    ];
    const rayPlane = new THREE.PlaneGeometry(1, 1, 1, 1);
    const parts = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eul = new THREE.Euler();
    const top = (world.seaLevel ?? 0) - 0.15;
    for (const r of rays) {
      const x = plan.x + r.lx, z = plan.z + r.lz;
      const y = yOf(x, z) - 0.1;
      const h = Math.max(3, top - y);
      // one ribbon per ray, facing roughly north-south so the spawn and channel views see its face
      for (const cross of [0]) {
        const g = rayPlane.clone();
        const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -r.lean);
        const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (r.twist - 0.7) * 0.45 + cross);
        q.copy(lean).multiply(yaw);
        m4.compose(new THREE.Vector3(x, y + h * 0.5, z), q, new THREE.Vector3(r.w, h / Math.cos(r.lean), 1));
        g.applyMatrix4(m4);
        parts.push(g);
      }
    }
    rayPlane.dispose();
    const beamGeo = this.keepGeo(merge(parts));
    for (const g of parts) g.dispose();
    const beamMesh = mesh(beamGeo, beamMat);
    beamMesh.receiveShadow = false;
    beamMesh.frustumCulled = false;
    beamMesh.renderOrder = 4;
    beams.add(beamMesh);
    this.beamGroup = beams;
    add(beams, 'beams');
  }

  seatColliders(world, plan) {
    if (!world?._addCircle || !plan) return;
    const foot = (spec) => {
      if (!spec) return;
      const span = spec.span || 2.4;
      const c = Math.cos(spec.rot || 0), s = Math.sin(spec.rot || 0);
      for (const lx of [-span, span]) {
        const x = spec.x + c * lx, z = spec.z - s * lx;
        world._addCircle(x, z, 0.72, { kind: 'haven', climb: false });
      }
    };
    foot(plan.arch);
    foot(plan.gate);
    for (const p of plan.pillars || []) world._addCircle(p.x, p.z, 0.62, { kind: 'haven', climb: false });
    world.havenTerraces = [];
    for (const t of plan.terraces || []) {
      const top = world.heightAt(t.x, t.z) + t.lift;
      world.havenTerraces.push({ x: t.x, z: t.z, hw: t.hw, hd: t.hd, top });
      // Make the full terrace panel solid underneath its top surface so the octopus never sinks under the stage on phone or PC
      world._addBox(t.x, t.z, t.hw, t.hd, { kind: 'haven', climb: false, terrace: true, ceiling: top - 0.15 });
    }
    if (plan.bench) {
      const ceiling = world.heightAt(plan.bench.x, plan.bench.z) + 0.85;
      const kitBench = coralhavenPiece('CraftBench');
      const hw = kitBench?.base ? 1.3 : 0.75;
      const hd = kitBench?.base ? 0.65 : 0.35;
      world._addBox(plan.bench.x, plan.bench.z, hw, hd, { kind: 'haven', climb: false, ceiling });
    }
    // Colliders follow the Blender models (giant clam ~1.6 x 2.1 m, hermit-crab armourer ~1.8 m, kiosk base r 1.28 m).
    if (plan.chest) world._addCircle(plan.chest.x, plan.chest.z, 0.85, { kind: 'haven', climb: false });
    if (plan.armourer) world._addCircle(plan.armourer.x, plan.armourer.z, 0.9, { kind: 'haven', climb: false });
    if (plan.range) {
      // the wreck is ~6.6 m long: a row of circles along its length, turned with the hull
      const hr = plan.range.rot || 0;
      for (const off of [-2.3, -0.75, 0.75, 2.3]) {
        world._addCircle(plan.range.x + Math.cos(hr) * off, plan.range.z - Math.sin(hr) * off, 1.3, { kind: 'haven', climb: false });
      }
    }
    if (plan.ability) world._addCircle(plan.ability.x, plan.ability.z, 1.25, { kind: 'haven', climb: false });
    const fountain = this.havenLayout?.fountain;
    if (fountain) world._addCircle(fountain.x, fountain.z, 1.15, { kind: 'haven', climb: false });
    const posts = plan.wall || [];
    for (let i = 0; i < posts.length; i++) {
      const a = posts[i], b = posts[(i + 1) % posts.length];
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 18) continue;
      const steps = Math.max(1, Math.round(d / 4));
      const gy = Math.max(world.heightAt(a.x, a.z), world.heightAt(b.x, b.z));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        world._addCircle(a.x + dx * t, a.z + dz * t, 2.2, { kind: 'haven', climb: false, havenRim: true, ceiling: gy + HAVEN_RIM_H });
      }
    }
    addHavenStructureColliders(world, plan, this.havenLayout);
    addReefUpgradeColliders(world, this.reefLayout);
  }
}
