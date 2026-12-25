// Quiet places to curl up. No marker, no words: stand still and the octopus rests.
import * as THREE from 'three';
import { toonMat } from '../world/toon.js';
import { blenderExtra } from '../world/extrasModel.js';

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
    // The big shell sits in the shallows, so fixed offsets from it land in the sea.
    // Search the dry shore instead: walk inland (away from the sea) and along the beach.
    const dir = world.dir || { x: 0, z: 1 };
    const perp = world.perp || { x: 1, z: 0 };
    const dry = (x, z) => {
      if (world.isSea(x, z) || world.isShallow(x, z) || world.waterAt?.(x, z)) return false;
      if (world.isRoad(x, z, 2) || world.heightAt(x, z) < 0.75) return false;   // above the highest tide (sea level moves by up to 0.5)
      if (world._blocked?.(x, z, 0.9)) return false;
      return true;
    };
    const cands = [];
    for (let inland = 8; inland <= 120; inland += 2) {
      for (let lat = -80; lat <= 80; lat += 2) {
        const x = s.x - dir.x * inland + perp.x * lat, z = s.z - dir.z * inland + perp.z * lat;
        if (dry(x, z)) cands.push({ x, z, inland, lat, d: Math.hypot(inland, lat) });
      }
    }
    if (!cands.length) return;
    // warm rock: the dry spot nearest the shell; shell bed: a little further along the beach to one side;
    // jetty: further along to the other side. Each keeps a gap from the ones already placed.
    const byNear = cands.slice().sort((a, b) => a.d - b.d);
    const picks = [];
    const apart = (c) => picks.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= 7);
    const first = byNear[0];
    picks.push(first);
    const side = (sign) => {
      const want = sign * 14;
      const score = (c) => Math.abs((c.lat - first.lat) - want) + Math.abs(c.inland - first.inland) * 0.6;
      const pool = cands.filter(apart).sort((a, b) => score(a) - score(b));
      const c = pool[0] || cands.filter((q) => !picks.includes(q)).sort((a, b) => a.d - b.d)[0];
      if (c) picks.push(c);
    };
    side(-1);
    side(1);
    const ids = ['sun', 'shell', 'jetty'];
    picks.forEach((c, i) => this.place(ids[i], c.x, c.z));
  }

  place(id, x, z) {
    const mesh = new THREE.Group();
    const dir = this.game.world?.dir || { x: 0, z: 1 };
    const vcMat = this.vcMat ??= toonMat({ vertexColors: true });
    if (id === 'shell') {
      const g = blenderExtra('nook_shell');
      if (g) mesh.add(new THREE.Mesh(g, vcMat));
      else {
        const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), this.shell);
        bowl.scale.y = 0.55; bowl.position.y = 0.36 * 0.55;
        const lip = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 6, 14), this.shell);
        lip.rotation.x = Math.PI / 2; lip.position.y = bowl.position.y;
        mesh.add(bowl, lip);
      }
    } else if (id === 'jetty') {
      const g = blenderExtra('nook_jetty');
      if (g) mesh.add(new THREE.Mesh(g, vcMat));
      else {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 3.2), this.wood);
        deck.position.set(0, 0.28, 1.45); mesh.add(deck);
        for (let i = 0; i < 4; i++) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 5), this.wood);
          post.position.set(i % 2 ? 0.26 : -0.26, -0.02, 0.35 + i * 0.85); mesh.add(post);
        }
        const railL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 2.6), this.wood);
        railL.position.set(-0.32, 0.42, 1.5); const railR = railL.clone(); railR.position.x = 0.32;
        mesh.add(railL, railR);
      }
      mesh.rotation.y = Math.atan2(dir.x, dir.z);
    } else {
      const g = blenderExtra('nook_sun');
      if (g) mesh.add(new THREE.Mesh(g, vcMat));
      else {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.52), this.rock);
        slab.position.y = 0.08;
        const warm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.035, 0.44), this.warm);
        warm.position.y = 0.175;
        mesh.add(slab, warm);
      }
    }
    mesh.frustumCulled = false;
    this.root.add(mesh);
    const seatY = id === 'jetty' ? 0.32 : id === 'shell' ? 0.13 : 0.195;
    const nook = { id, x, z, r: 0.62, seatY, mesh };
    if (id === 'jetty') nook.deck = { yaw: mesh.rotation.y, hw: 0.4, z0: -0.22, z1: 3.15, top: 0.32 };
    this.list.push(nook);
    this.seat(nook);
    return nook;
  }

  seat(n) {
    const w = this.game.world;
    const y = w ? w.heightAt(n.x, n.z) : 0;
    n.mesh.position.set(n.x, y, n.z);
  }

  /** absolute deck height if (x, z) stands on the jetty planks, else null */
  deckAt(x, z) {
    for (const n of this.list) {
      const d = n.deck;
      if (!d) continue;
      const c = Math.cos(d.yaw), s = Math.sin(d.yaw);
      const dx = x - n.x, dz = z - n.z;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= d.hw && lz >= d.z0 && lz <= d.z1) return n.mesh.position.y + d.top;
    }
    return null;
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
