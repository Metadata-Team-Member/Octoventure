// Quiet places to curl up. No marker, no words: stand still and the octopus rests.
import * as THREE from 'three';
import { toonMat } from '../world/toon.js';

export const NOOK_IDS = ['sun', 'shell', 'jetty'];

export class Nooks {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.root = new THREE.Group();
    game.scene.add(this.root);
    this.warm = toonMat({ color: 0xe2b15a, roughness: 0.55 });
    this.rock = toonMat({ color: 0x8d7a66, roughness: 0.9 });
    this.shell = toonMat({ color: 0xf0e2cf, roughness: 0.45 });
    this.wood = toonMat({ color: 0x6b5140, roughness: 0.8 });
  }

  reset(world) {
    for (const n of this.list) this.root.remove(n.mesh);
    this.list.length = 0;
    this.seed(world);
  }

  seed(world) {
    const s = world?.shell;
    if (!s) return;
    const spots = [
      ['sun', s.x + 22, s.z + 14],
      ['shell', s.x - 16, s.z + 20],
      ['jetty', s.x + 8, s.z + 30],
    ];
    for (const [id, x, z] of spots) {
      if (world.isSea(x, z) || world.isShallow(x, z)) continue;
      if (world.isRoad(x, z, 2) || world.heightAt(x, z) < 0.4) continue;
      this.place(id, x, z);
    }
  }

  place(id, x, z) {
    const mesh = new THREE.Group();
    if (id === 'shell') {
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), this.shell);
      bowl.scale.y = 0.45;
      bowl.position.y = 0.06;
      mesh.add(bowl);
    } else if (id === 'jetty') {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.34), this.wood);
      plank.position.y = 0.42;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 5), this.wood);
      post.position.y = 0.2;
      mesh.add(plank, post);
    } else {
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), this.rock);
      stone.position.y = 0.1;
      const beam = new THREE.Mesh(new THREE.CircleGeometry(0.34, 8), this.warm);
      beam.rotation.x = -Math.PI / 2;
      beam.position.y = 0.03;
      mesh.add(stone, beam);
    }
    mesh.frustumCulled = false;
    this.root.add(mesh);
    const nook = { id, x, z, r: 0.62, mesh };
    this.list.push(nook);
    this.seat(nook);
    return nook;
  }

  seat(n) {
    const w = this.game.world;
    const y = w ? Math.max(w.heightAt(n.x, n.z), w.seaLevel || 0) : 0;
    n.mesh.position.set(n.x, y, n.z);
  }

  near(o) {
    if (!o) return null;
    let best = null;
    let bestD = 1e9;
    for (const n of this.list) {
      const d = Math.hypot(o.x - n.x, o.z - n.z);
      if (d <= n.r && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }
}
