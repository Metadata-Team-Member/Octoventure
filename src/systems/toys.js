// A few harmless toys. The world answers back: a leaf raft, a bottle-cap sled, a kelp swing.
import * as THREE from 'three';
import { toonMat } from '../world/toon.js';
import { blenderExtra } from '../world/extrasModel.js';

export class Toys {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.root = new THREE.Group();
    game.scene.add(this.root);
    this.leaf = toonMat({ color: 0x6a9a48, roughness: 0.8 });
    this.cap = toonMat({ color: 0xd7dde6, roughness: 0.35 });
    this.kelp = toonMat({ color: 0x2f8f62, roughness: 0.6 });
  }

  reset(world) {
    for (const t of this.list) this.root.remove(t.mesh);
    this.list.length = 0;
    this.seed(world);
  }

  seed(world) {
    const s = world?.shell;
    if (!s) return;
    const raft = { x: s.x - 18, z: s.z - 8 };
    if (world.isSea(raft.x, raft.z)) this.place('raft', raft.x, raft.z);
    const sled = { x: s.x + 10, z: s.z + 36 };
    if (!world.isSea(sled.x, sled.z) && !world.isRoad(sled.x, sled.z, 3) && world.heightAt(sled.x, sled.z) > 0.45) this.place('sled', sled.x, sled.z);
    const v = this.game.village?.plan;
    if (v) this.place('swing', v.x + 12, v.z + 11);
  }

  place(kind, x, z) {
    const mesh = new THREE.Group();
    const vcMat = this.vcMat ??= toonMat({ vertexColors: true });
    if (kind === 'raft') {
      const g = blenderExtra('toy_raft');
      if (g) mesh.add(new THREE.Mesh(g, vcMat));
      else { const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.5), this.leaf); leaf.position.y = 0.04; mesh.add(leaf); }
    } else if (kind === 'sled') {
      const g = blenderExtra('toy_sled');
      if (g) mesh.add(new THREE.Mesh(g, vcMat));
      else { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 8), this.cap); cap.position.y = 0.04; mesh.add(cap); }
    } else {
      const pg = blenderExtra('toy_swing_post'), vg = blenderExtra('toy_swing_vine');
      const post = pg ? new THREE.Mesh(pg, vcMat) : new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), this.kelp);
      if (!pg) post.position.y = 0.35;
      const vine = vg ? new THREE.Mesh(vg, vcMat) : new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), this.kelp);
      vine.position.y = 0.28;
      vine.name = 'vine';
      mesh.add(post, vine);
    }
    mesh.frustumCulled = false;
    this.root.add(mesh);
    const toy = { kind, x, z, homeX: x, homeZ: z, phase: 0, rode: false, mesh };
    this.list.push(toy);
    this.seat(toy);
    return toy;
  }

  seat(t) {
    const w = this.game.world;
    const y = w ? w.heightAt(t.x, t.z) : 0;
    t.mesh.position.set(t.x, y, t.z);
  }

  update(dt, o) {
    const w = this.game.world;
    for (const t of this.list) {
      t.phase += dt;
      if (t.kind === 'raft') {
        const drift = 0.62 * dt;
        if (o && o.waterKind && Math.hypot(o.x - t.x, o.z - t.z) < 0.72) {
          o.x += drift;
          t.x += drift;
          t.rode = true;
        }
      } else if (t.kind === 'sled') {
        if (o && !o.waterKind && !o.tunnel && o.speed > 0.2 && Math.hypot(o.x - t.x, o.z - t.z) < 0.7) {
          const step = 1.7 * dt;
          o.x += Math.sin(o.heading) * step;
          o.z += Math.cos(o.heading) * step;
          t.x = o.x;
          t.z = o.z;
          t.rode = true;
        }
      } else if (t.kind === 'swing') {
        const amp = 0.15 + (t.rode ? 0.7 : 0);
        if (o && !o.tunnel && Math.hypot(o.x - t.homeX, o.z - t.homeZ) < 0.8) {
          t.rode = true;
          o.x = t.homeX + Math.sin(t.phase * 2.6) * 0.85;
          o.z = t.homeZ;
        }
        t.x = t.homeX + Math.sin(t.phase * 2.6) * amp;
        const vine = t.mesh.getObjectByName('vine');
        if (vine) vine.rotation.z = Math.sin(t.phase * 2.6) * 0.5;
      }
      if (w) this.seat(t);
    }
  }
}
