// Sunken coral and shell village. Procedural rounded toon meshes, no textures.
import * as THREE from 'three';
import { toonMat, outlineMat, outline } from './toon.js';
import { merge, at, puff, rbox, tint, smooth } from './models.js';
import { scallop, turban } from './shells.js';
import { planVillage } from './villagePlan.js';

function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

function sharkGeo() {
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
    this.outline = outlineMat(0x1a2430, 0.9);
    this.shellMat = toonMat({ vertexColors: true });
    this.mats.push(this.outline, this.shellMat);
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

    const homes = new THREE.Group();
    homes.name = 'homes';
    for (const h of plan.homes) {
      const g = new THREE.Group();
      const roof = mesh(h.variant ? shellB : shellA, this.shellMat);
      roof.scale.setScalar(h.scale * 2.1);
      roof.position.y = 0.55;
      roof.rotation.y = h.rot;
      const body = mesh(turb, this.shellMat);
      body.scale.setScalar(h.scale * 1.35);
      body.rotation.y = h.rot + 0.4;
      const doorMat = this.keepMat(toonMat({ color: 0x24343c }));
      const door = mesh(this.keepGeo(puff(0.28, 1)), doorMat);
      door.scale.set(1.1, 1.35, 0.45);
      door.position.set(Math.sin(h.rot) * 0.7, 0.32, Math.cos(h.rot) * 0.7);
      g.add(roof, body, door);
      outline(g, this.outline);
      g.position.set(h.x, yAt(h.x, h.z), h.z);
      homes.add(g);
    }
    add(homes, 'homes');

    const lanterns = new THREE.Group();
    lanterns.name = 'lanterns';
    const postMat = this.keepMat(toonMat({ color: 0xc4b09a }));
    const postGeo = this.keepGeo(smooth(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 8)));
    for (const L of plan.lanterns) {
      const g = new THREE.Group();
      const post = mesh(postGeo, postMat);
      post.position.y = 0.55;
      const pearlMat = this.keepMat(toonMat({ color: 0xfff6ea, emissive: 0xffe2a8, emissiveIntensity: 0.35 }));
      this.lanternMats.push(pearlMat);
      const pearl = mesh(this.keepGeo(puff(0.22, 1)), pearlMat);
      pearl.position.y = 1.2;
      g.add(post, pearl);
      g.position.set(L.x, yAt(L.x, L.z), L.z);
      lanterns.add(g);
    }
    add(lanterns, 'lanterns');

    const plaza = new THREE.Group();
    plaza.name = 'plaza';
    const disc = mesh(this.keepGeo(new THREE.CircleGeometry(plan.plaza.r, 20)), this.keepMat(toonMat({ color: 0xd9c4a4 })));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(plan.x, yAt(plan.x, plan.z) + 0.03, plan.z);
    plaza.add(disc);
    const pebble = this.keepGeo(puff(0.16, 0));
    const sand = this.keepMat(toonMat({ color: 0xf0e2cc }));
    const rose = this.keepMat(toonMat({ color: 0xe7b2a2 }));
    for (let i = 0; i < 16; i++) {
      const t = i / 16;
      const a = t * Math.PI * 6.2;
      const rad = 0.6 + t * 3.1;
      const bit = mesh(i % 2 ? shellA : pebble, i % 2 ? this.shellMat : (i % 4 ? sand : rose));
      const sc = i % 2 ? 0.42 : 1;
      bit.scale.setScalar(sc);
      bit.position.set(plan.x + Math.cos(a) * rad, yAt(plan.x, plan.z) + 0.06, plan.z + Math.sin(a) * rad);
      bit.rotation.y = a;
      plaza.add(bit);
    }
    add(plaza, 'plaza');

    const arch = new THREE.Group();
    arch.name = 'arch';
    const coral = this.keepMat(toonMat({ color: 0xe07a78 }));
    const coral2 = this.keepMat(toonMat({ color: 0xf2b37a }));
    const puffG = this.keepGeo(puff(0.45, 1));
    const left = mesh(puffG, coral);
    const right = mesh(puffG, coral2);
    left.position.set(-1.1, 0.7, 0);
    right.position.set(1.1, 0.7, 0);
    left.scale.set(0.7, 1.6, 0.7);
    right.scale.set(0.7, 1.6, 0.7);
    const crown = mesh(puffG, coral);
    crown.position.set(0, 1.85, 0);
    crown.scale.set(1.8, 0.55, 0.7);
    arch.add(left, right, crown);
    outline(arch, this.outline);
    arch.position.set(plan.arch.x, yAt(plan.arch.x, plan.arch.z), plan.arch.z);
    arch.rotation.y = plan.arch.rot;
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
    for (const s of plan.stalls) {
      const g = new THREE.Group();
      g.userData.stall = s.i;
      const counter = mesh(box, wood);
      counter.position.y = 0.4;
      const awn = mesh(shellA, this.shellMat);
      awn.scale.set(1.6, 0.7, 1.2);
      awn.position.y = 1.15;
      g.add(counter, awn, this.shopkeeper(s.i, shellA));
      g.position.set(s.x, yAt(s.x, s.z), s.z);
      g.rotation.y = s.rot;
      stalls.add(g);
    }
    add(stalls, 'stalls');

    const shark = new THREE.Group();
    shark.name = 'shark';
    const body = mesh(this.keepGeo(sharkGeo()), this.keepMat(toonMat({ vertexColors: true })));
    shark.add(body);
    outline(shark, this.outline);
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
    this.seedMarket(world, plan);
    world.marketCalm = { x: plan.x, z: plan.z, r: 12 };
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
    const dx = player.x - this.plan.x, dz = player.z - this.plan.z;
    this.near = dx * dx + dz * dz < 120 * 120;
    if (!this.near) return;
    this.t += dt;
    const night = world.night || 0;
    for (let i = 0; i < this.lanternMats.length; i++) {
      const m = this.lanternMats[i];
      m.emissiveIntensity = 0.2 + night * 0.7 + Math.sin(this.t * 1.6 + i) * 0.08;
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
    }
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
}
