// A thin beam, a floor ring and a few sparkles. Three draws, no lights.
import * as THREE from 'three';
import { exploreCell } from '../systems/save.js';

export class WaypointMark {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.frustumCulled = false;
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x9ee7ff, transparent: true, opacity: 0.42, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.26, 7, 8, 1, true), beamMat);
    beam.position.y = 3.55;
    beam.frustumCulled = false;
    beam.castShadow = false;
    beam.receiveShadow = false;
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf2fbff, transparent: true, opacity: 0.55, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.045, 6, 18), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    ring.frustumCulled = false;
    ring.castShadow = false;
    const n = 16;
    const pos = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xf2fbff, size: 0.14, transparent: true, opacity: 0.85, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    pts.frustumCulled = false;
    this.group.add(beam, ring, pts);
    scene.add(this.group);
    this.beam = beam;
    this.ring = ring;
    this.pts = pts;
    this.pos = pos;
    this.n = n;
    this.spin = 0;
  }

  update(dt, game) {
    const w = game.waypoint;
    const o = game.octopus;
    const world = game.world;
    if (!w || !o || !world || game.places?.indoor) {
      this.group.visible = false;
      return;
    }
    const dist = Math.hypot(o.x - w.x, o.z - w.z);
    if (dist < 2.5) {
      this.group.visible = false;
      game.clearWaypoint?.('arrive');
      return;
    }
    const seen = game.explored?.has?.(exploreCell(w.x, w.z));
    if (!seen) {
      this.group.visible = false;
      return;
    }
    const y = world.heightAt(w.x, w.z);
    this.group.position.set(w.x, y, w.z);
    this.group.visible = true;
    const fade = dist < 3 ? Math.max(0, (dist - 2.5) / 0.5) : 1;
    this.beam.material.opacity = 0.42 * fade;
    this.ring.material.opacity = 0.55 * fade;
    this.pts.material.opacity = 0.85 * fade;
    this.spin += dt;
    this.ring.rotation.z = this.spin * 0.7;
    for (let i = 0; i < this.n; i++) {
      const t = (this.spin * 0.32 + i / this.n) % 1;
      const a = i * 2.35 + this.spin;
      const rad = 0.18 + (i % 3) * 0.08;
      this.pos[i * 3] = Math.cos(a) * rad;
      this.pos[i * 3 + 1] = 0.3 + t * 6.6;
      this.pos[i * 3 + 2] = Math.sin(a) * rad;
    }
    this.pts.geometry.attributes.position.needsUpdate = true;
  }
}
