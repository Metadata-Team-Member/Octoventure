// A light festive layer for Coralhaven: two instanced sparkle shapes and one bunting mesh.
import * as THREE from 'three';

const BUBBLES = 42;
const LANTERNS = 18;
const PENNANTS = 28;

function triangle() {
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([
    0, 0.42, 0,
    -0.28, -0.22, 0,
    0.28, -0.22, 0,
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

function paintInstances(mesh, count, hueOf) {
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    c.set(hueOf(i));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
}

/**
 * Three extra draws at most. Hidden until the celebration starts, and restored from a save
 * without playing the fanfare again.
 */
export function createCelebration(scene, plan) {
  if (!scene) return null;
  const cx = plan?.x || 0;
  const cz = plan?.z || 760;
  const group = new THREE.Group();
  group.name = 'haven-celebration';
  group.visible = false;
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false });
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 7, 5), mat, BUBBLES);
  const lanterns = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42, 0), mat, LANTERNS);
  const bunting = new THREE.InstancedMesh(triangle(), mat, PENNANTS);
  bubbles.name = 'celebration-bubbles';
  lanterns.name = 'celebration-lanterns';
  bunting.name = 'celebration-bunting';
  paintInstances(bubbles, BUBBLES, (i) => [0x7ee0ef, 0xf2c14e, 0xf2fbff, 0xef8d6a, 0x8fd48a][i % 5]);
  paintInstances(lanterns, LANTERNS, (i) => [0xf2c14e, 0x7ee0ef, 0xf2fbff][i % 3]);
  paintInstances(bunting, PENNANTS, (i) => (i % 2 ? 0xf2c14e : 0x7ee0ef));
  for (const mesh of [bubbles, lanterns, bunting]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = mesh === bunting ? PENNANTS : mesh === lanterns ? LANTERNS : BUBBLES;
    group.add(mesh);
  }
  scene.add(group);

  const dummy = new THREE.Object3D();
  const seeds = [];
  for (let i = 0; i < BUBBLES; i++) {
    const a = (i / BUBBLES) * Math.PI * 2;
    seeds.push({
      a, rad: 6 + (i % 7) * 1.7,
      y0: 1.2 + (i % 5) * 0.8,
      rise: 7 + (i % 4) * 1.4,
      speed: 0.18 + (i % 5) * 0.03,
      s: 0.45 + (i % 6) * 0.12,
      phase: i * 0.37,
    });
  }
  let time = 0;

  function writeBubbles(reduced) {
    const drift = reduced ? 0.15 : 1;
    for (let i = 0; i < BUBBLES; i++) {
      const s = seeds[i];
      const u = ((time * s.speed * drift + s.phase) % 1);
      const y = s.y0 + u * s.rise;
      const wob = reduced ? 0 : Math.sin(time * 0.6 + s.phase) * 0.35;
      dummy.position.set(cx + Math.cos(s.a) * (s.rad + wob), y, cz + Math.sin(s.a) * (s.rad + wob));
      dummy.scale.setScalar(s.s * (0.75 + 0.35 * (1 - u)));
      dummy.rotation.set(0, s.a, 0);
      dummy.updateMatrix();
      bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  }

  function writeStill() {
    for (let i = 0; i < LANTERNS; i++) {
      const a = (i / LANTERNS) * Math.PI * 2;
      dummy.position.set(cx + Math.cos(a) * 14, 5.2, cz + Math.sin(a) * 14);
      dummy.scale.setScalar(0.7 + (i % 3) * 0.15);
      dummy.rotation.set(0, a, 0);
      dummy.updateMatrix();
      lanterns.setMatrixAt(i, dummy.matrix);
    }
    lanterns.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < PENNANTS; i++) {
      const a = (i / PENNANTS) * Math.PI * 2;
      dummy.position.set(cx + Math.cos(a) * 17, 3.6, cz + Math.sin(a) * 17);
      dummy.scale.setScalar(1.15);
      dummy.rotation.set(0, -a + Math.PI / 2, (i % 2 ? 0.4 : -0.4));
      dummy.updateMatrix();
      bunting.setMatrixAt(i, dummy.matrix);
    }
    bunting.instanceMatrix.needsUpdate = true;
  }
  writeStill();
  writeBubbles(true);

  return {
    group,
    setOn(on) { group.visible = !!on; },
    update(dt, reduced) {
      if (!group.visible) return;
      time += typeof dt === 'number' && dt > 0 ? dt : 0;
      writeBubbles(!!reduced);
    },
    dispose() {
      scene.remove(group);
      bubbles.geometry.dispose();
      lanterns.geometry.dispose();
      bunting.geometry.dispose();
      mat.dispose();
    },
  };
}
