// A fresh swim's first minute: one glinting shell, one soft light, one fish, and a few
// glints further out to sea. No words. A save that has already seen it does not play it again.
import * as THREE from 'three';
import { blenderExtra } from '../world/extrasModel.js';

const GLINTS = 3;

export class OpeningBeat {
  constructor(scene) {
    this.on = false;
    this.t = 0;
    this.took = false;
    this.shellPos = { x: 0, y: 0, z: 0 };
    const shellMat = new THREE.MeshBasicMaterial({ color: 0xf4e2b8, transparent: true });
    this.shellMat = shellMat;
    this.shell = new THREE.Mesh(blenderExtra('open_shell') ?? new THREE.SphereGeometry(0.11, 8, 6), shellMat);
    this.fade = -1;   // >= 0 while the props are fading out after the beat
    this.shell.visible = false;
    this.shell.frustumCulled = false;
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xd8f7ff, transparent: true, opacity: 0.85, depthWrite: false });
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), this.lampMat);
    this.lamp.visible = false;
    this.lamp.frustumCulled = false;
    const fishMat = new THREE.MeshBasicMaterial({ color: 0x3aa0c8, transparent: true });
    this.fishMat = fishMat;
    const fg = blenderExtra('open_fish');
    this.fish = new THREE.Mesh(fg ?? new THREE.ConeGeometry(0.07, 0.26, 5), fishMat);
    if (!fg) this.fish.rotation.x = Math.PI / 2;
    this.fish.visible = false;
    this.fish.frustumCulled = false;
    this.glints = [];
    const gMat = new THREE.MeshBasicMaterial({ color: 0xfff4c4, transparent: true, opacity: 0.9, depthWrite: false });
    for (let i = 0; i < GLINTS; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), gMat);
      m.visible = false;
      m.frustumCulled = false;
      this.glints.push(m);
    }
    this.group = new THREE.Group();
    this.group.add(this.shell, this.lamp, this.fish, ...this.glints);
    scene.add(this.group);
  }

  reset() {
    this.on = false;
    this.t = 0;
    this.took = false;
    this.fade = -1;
    this.setFade(1);
    this.shell.visible = false;
    this.lamp.visible = false;
    this.fish.visible = false;
    for (const g of this.glints) g.visible = false;
  }

  /** start once. Returns false if this save has already had the beat. */
  begin(game) {
    if (game.feelState?.intro) return false;
    const o = game.octopus, w = game.world;
    if (!o || !w?.dir) return false;
    const arch = game.village?.plan?.arch;
    const dx = arch ? arch.x - o.x : w.dir.x;
    const dz = arch ? arch.z - o.z : w.dir.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const reach = Math.min(3.4, Math.max(1.6, len * 0.55));
    const x = o.x + ux * reach, z = o.z + uz * reach;
    const y = Math.min(w.seaLevel - 0.15, w.heightAt(x, z) + 0.2);
    this.shellPos = { x, y, z };
    this.shell.position.set(x, y, z);
    const ax = arch ? arch.x : x, az = arch ? arch.z : z;
    const ay = Math.min(w.seaLevel - 0.25, w.heightAt(ax, az) + 0.45);
    this.lamp.position.set(ax, ay + 0.35, az);
    this.fish.position.set(ax + w.perp.x * 0.9, ay, az + w.perp.z * 0.9);
    this.shell.visible = true;
    this.lamp.visible = true;
    this.fish.visible = true;
    this.on = true;
    this.t = 0;
    this.took = false;
    this.fade = -1;
    this.setFade(1);
    if (game.feelState) game.feelState.intro = true;
    game.audio?.kelpChime?.();
    return true;
  }

  /** the beat ends: start fading the shell, lamp and fish out */
  end() {
    if (!this.on) return;
    this.on = false;
    this.fade = 0;
  }

  setFade(k) {
    if (this.shellMat) { this.shellMat.opacity = k; this.shellMat.depthWrite = k >= 1; }
    if (this.fishMat) { this.fishMat.opacity = k; this.fishMat.depthWrite = k >= 1; }
    if (this.lampMat && k < 1) this.lampMat.opacity = Math.min(this.lampMat.opacity, k);
  }

  get glintCount() { return this.glints.filter((g) => g.visible).length; }

  /** a point further along the sea direction that is actually in the sea */
  _seaPoint(w, ox, oz, dist) {
    const dx = w.dir.x, dz = w.dir.z;
    let d = dist;
    for (let step = 0; step < 10; step++) {
      const x = ox + dx * d, z = oz + dz * d;
      if (w.isSea?.(x, z)) return { x, z, d };
      d += 8;
    }
    return null;
  }

  update(dt, game) {
    const o = game.octopus, w = game.world;
    if (!o || !w) return;
    if (this.on) {
      this.t += dt;
      if (!game.reduced && this.t < 4 && !game.input?.looked) {
        const want = Math.atan2(-(this.shellPos.x - o.x), -(this.shellPos.z - o.z));
        let d = want - game.input.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const bell = Math.sin(Math.PI * Math.min(1, this.t / 4));
        game.panYaw = d * bell * 0.55;
      }
      if (!game.reduced) {
        this.fish.position.y += Math.sin(this.t * 3) * 0.002;
        this.fish.rotation.z = Math.sin(this.t * 4) * 0.4;
        this.lampMat.opacity = 0.55 + 0.3 * (0.5 + 0.5 * Math.sin(this.t * 5));
      } else this.lampMat.opacity = 0.7;
      const dx = o.x - this.shellPos.x, dz = o.z - this.shellPos.z;
      if (!this.took && dx * dx + dz * dz < 0.85 && Math.abs(o.y - this.shellPos.y) < 1.4) {
        this.took = true;
        this.shell.visible = false;
        game.inv?.add('shellhalf');
        game.audio?.scoopChain?.(game.runTime);
        game.levels?.did('gather');
        game.journal?.seeItem('shellhalf');
        this.end();   // taken: the lamp and fish bow out too
      }
      if (this.t > 8) this.end();
    } else if (this.fade >= 0) {
      // the beat is over: fade the props away so no dead, un-pickupable shell lingers
      this.fade += dt;
      const k = game.reduced ? 0 : Math.max(0, 1 - this.fade / 1.2);
      this.setFade(k);
      if (k <= 0) {
        this.fade = -1;
        this.shell.visible = false;
        this.lamp.visible = false;
        this.fish.visible = false;
      }
    }
    // Explore cells are 100 m, so a glint 9–25 m ahead is the cell the player
    // is already standing in. Hide a glint only once the octopus reaches it.
    const reduced = !!game.reduced;
    for (let i = 0; i < GLINTS; i++) {
      const g = this.glints[i];
      const spot = w.dir ? this._seaPoint(w, o.x, o.z, 9 + i * 8) : null;
      const near = spot && (o.x - spot.x) ** 2 + (o.z - spot.z) ** 2 < 36;
      g.visible = !reduced && !!spot && !near;
      if (g.visible) {
        const y = Math.min(w.seaLevel - 0.2, w.heightAt(spot.x, spot.z) + 0.4);
        g.position.set(spot.x, y, spot.z);
        g.scale.setScalar(0.85 + 0.25 * Math.sin(game.runTime * 3 + i));
      }
    }
  }
}
