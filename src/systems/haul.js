// One small thing in the arms: a pebble, a shell half, a crab or a wet sponge.
// Nip near it to pick it up. Nip again to clink it down (or to put the sponge back in the bag).
import * as THREE from 'three';
import { toonMat } from '../world/toon.js';

export const HAUL_KINDS = ['pebble', 'shellhalf', 'crab', 'sponge'];
const KIND = new Set(HAUL_KINDS);
const CELL = 20;
const REACH = 1.25;
const COLOUR = { pebble: 0xb7a898, shellhalf: 0xf3dcc9, crab: 0xe07a4a, sponge: 0xe4b842 };

export class Haul {
  constructor(game) {
    this.game = game;
    this.id = null;
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 7, 6),
      toonMat({ color: 0xd9c4a0, roughness: 0.7 }),
    );
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    game.scene.add(this.mesh);
  }

  reset() {
    this.id = null;
    this.mesh.visible = false;
    const o = this.game.octopus;
    if (o) o.spongeHeld = false;
  }

  update() {
    const o = this.game.octopus;
    if (!o) return;
    if (o.carried && this.id) this.stow();
    if (!this.id) { this.mesh.visible = false; o.spongeHeld = false; return; }
    o.spongeHeld = this.id === 'sponge';
    this.mesh.visible = !o.tunnel;
    this.mesh.material.color.setHex(COLOUR[this.id] || 0xd9c4a0);
    const s = this.id === 'crab' ? 0.16 : 0.1;
    this.mesh.scale.setScalar(s / 0.09);
    this.mesh.position.set(
      o.x + Math.sin(o.heading) * 0.32,
      o.y + 0.2,
      o.z + Math.cos(o.heading) * 0.32,
    );
  }

  /** take one from the bag (a sponge for a dry walk, or a stone to clink) */
  hold(id) {
    if (!KIND.has(id) || this.id) return false;
    const inv = this.game.inv;
    if (!inv || inv.count(id) < 1 || !inv.take(id)) return false;
    this.id = id;
    if (this.game.verbsState) this.game.verbsState.carry = true;
    this.update();
    return true;
  }

  /** put it back. A grab or a knock does this on its own. */
  stow() {
    if (!this.id) return false;
    this.game.inv?.add(this.id);
    this.id = null;
    this.mesh.visible = false;
    if (this.game.octopus) this.game.octopus.spongeHeld = false;
    return true;
  }

  nearest(o) {
    const grid = this.game.gather?.grid;
    if (!grid || !o) return null;
    const cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL);
    let best = null, bd = REACH;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const cell = grid.get((cx + dx) + ',' + (cz + dz));
      if (!cell) continue;
      for (const g of cell) {
        if (g.got || !KIND.has(g.kind)) continue;
        const x = g.cx ?? g.x, z = g.cz ?? g.z;
        const d = Math.hypot(x - o.x, z - o.z);
        if (d < bd) { bd = d; best = g; }
      }
    }
    return best;
  }

  pickNear(o) {
    if (this.id || this.game.decor?.carry) return false;
    const g = this.nearest(o);
    if (!g) return false;
    g.got = true;
    this.game.gather.collected?.add(g.id);
    this.game.gather.release(g);
    this.id = g.kind;
    if (this.game.verbsState) this.game.verbsState.carry = true;
    this.game.audio?.plop?.();
    this.update();
    return 'pick';
  }

  /** nip again: a stone or a shell or a crab clinks down; a sponge goes back in the bag */
  release(o) {
    if (!this.id) return false;
    if (this.id === 'sponge') { this.stow(); return 'stow'; }
    const w = this.game.world;
    const dist = 2.4;
    const x = o.x + Math.sin(o.heading) * dist;
    const z = o.z + Math.cos(o.heading) * dist;
    if (w) w.clink = { x, z, t: 6 };
    this.id = null;
    this.mesh.visible = false;
    if (o) o.spongeHeld = false;
    this.game.noteClink?.('toss');
    return 'clink';
  }
}
