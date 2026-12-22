// A watery ink blob left by a double tap. Predators sniff it before they follow the octopus.
import * as THREE from 'three';

export class InkDecoy {
  constructor(scene) {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0x1c3358, transparent: true, opacity: 0.62, depthWrite: false }),
    );
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.blob = null;
  }

  reset(world) {
    this.blob = null;
    this.mesh.visible = false;
    if (world) world.decoy = null;
  }

  /** the blob stays where it was left. Returns the blob record. */
  place(x, y, z, world) {
    const blob = { x, y, z, t: 0, life: 7 };
    this.blob = blob;
    this.mesh.visible = true;
    this.mesh.position.set(x, y + 0.15, z);
    this.mesh.scale.setScalar(1);
    if (world) world.decoy = blob;
    return blob;
  }

  update(dt, world) {
    const b = this.blob;
    if (!b) { if (world) world.decoy = null; return; }
    b.t += dt;
    if (b.t >= b.life) { this.reset(world); return; }
    if (world) world.decoy = b;
    const k = 1 - b.t / b.life;
    this.mesh.position.set(b.x, b.y + 0.15 + Math.sin(b.t * 2.2) * 0.03, b.z);
    this.mesh.scale.setScalar(0.65 + 0.45 * k);
    this.mesh.material.opacity = 0.22 + 0.42 * k;
  }
}
