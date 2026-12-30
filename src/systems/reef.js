// Shallow reef life, a longshore current, and one quiet grotto.
// Props are built once and reused. Fish state lives in typed arrays (no per-frame alloc).
import * as THREE from 'three';
import { toonMat, outlineMat, outline, addPatch } from '../world/toon.js';
import { merge, at, smooth } from '../world/models.js';
import { damp, smoothstep as ss } from '../util/rng.js';
import { EDGE } from '../world/bands.js';
import { reefFishTemplate } from '../world/reefFishModel.js';
import { seaStarTemplate } from '../world/seaStarModel.js';
import { blenderReefLife } from '../world/reefLifeModel.js';

const FISH = 18;
const STARS = 7;
const BABIES = 5;
const _wag = { value: 0 };

function wagPatch(sh) {
  sh.uniforms.uWag = _wag;
  if (!sh.vertexShader.includes('attribute float aWag')) {
    const line = 'attribute float aWag;\nuniform float uWag;\n';
    if (sh.vertexShader.includes('#include <common>')) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + line);
    else sh.vertexShader = line + sh.vertexShader;
  }
  if (!sh.vertexShader.includes('uWag * 5.5')) {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float wag = sin(uWag * 5.5 + float(gl_InstanceID) * 1.7);
        transformed.x += wag * aWag * 0.22;
        transformed.y += wag * aWag * 0.03;
      }`);
  }
}

/** five soft arms, one mesh, rounded tips. Stays inside the existing triangle budget. */
export function starGeometry() {
  const pos = [];
  const idx = [];
  const V = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  const hub = [];
  for (let r = 0; r < 2; r++) {
    const rad = 0.07 + r * 0.05;
    const y = 0.03 + r * 0.05;
    const ring = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ring.push(V(Math.cos(a) * rad, y, Math.sin(a) * rad));
    }
    hub.push(ring);
  }
  const cap = V(0, 0.12, 0);
  const belly = V(0, 0.015, 0);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    idx.push(cap, hub[1][i], hub[1][j]);
    idx.push(belly, hub[0][j], hub[0][i]);
    idx.push(hub[0][i], hub[1][i], hub[0][j], hub[0][j], hub[1][i], hub[1][j]);
  }
  for (let arm = 0; arm < 5; arm++) {
    const a = (arm / 5) * Math.PI * 2 + Math.PI / 5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const px = Math.cos(a + Math.PI / 2), pz = Math.sin(a + Math.PI / 2);
    const cols = [];
    const sides = 4;
    for (let r = 0; r < 3; r++) {
      const t = r / 2;
      const reach = 0.18 + t * 0.28;
      const rad = 0.07 * (1 - t * 0.55);
      const y = 0.08 * (1 - t * 0.5);
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const u = (s / sides) * Math.PI * 2;
        ring.push(V(ca * reach + Math.cos(u) * px * rad, y + Math.sin(u) * rad * 0.7, sa * reach + Math.cos(u) * pz * rad));
      }
      cols.push(ring);
    }
    const tip = V(ca * 0.56, 0.03, sa * 0.56);
    for (let r = 0; r < cols.length - 1; r++) {
      for (let s = 0; s < sides; s++) {
        const j = (s + 1) % sides;
        idx.push(cols[r][s], cols[r + 1][s], cols[r][j], cols[r][j], cols[r + 1][s], cols[r + 1][j]);
      }
    }
    const last = cols[cols.length - 1];
    for (let s = 0; s < sides; s++) idx.push(last[s], tip, last[(s + 1) % sides]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return smooth(g);
}

/** a rounder body, side fins and a tail. aWag is 0 at the nose and 1 at the tail. */
export function fishGeometry() {
  const pos = [];
  const wag = [];
  const idx = [];
  const ring = (z, rx, ry, w, n = 8) => {
    const s = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(Math.cos(a) * rx, Math.sin(a) * ry, z);
      wag.push(w);
    }
    return s;
  };
  const nose = pos.length / 3;
  pos.push(0, 0, 0.46); wag.push(0);
  const rings = [
    ring(0.3, 0.07, 0.055, 0),
    ring(0.16, 0.12, 0.09, 0.02),
    ring(0.02, 0.16, 0.11, 0.08),
    ring(-0.12, 0.13, 0.09, 0.22),
    ring(-0.24, 0.07, 0.05, 0.48),
    ring(-0.32, 0.035, 0.028, 0.7),
  ];
  const N = 8;
  const fan = (a, b, flip) => {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (flip) idx.push(a, b + j, b + i);
      else idx.push(a, b + i, b + j);
    }
  };
  fan(nose, rings[0], false);
  for (let r = 0; r < rings.length - 1; r++) {
    const a = rings[r], b = rings[r + 1];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      idx.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }
  const tail = pos.length / 3;
  pos.push(0, 0.1, -0.52, 0, -0.1, -0.52, 0.18, 0.02, -0.42, -0.18, 0.02, -0.42, 0, 0, -0.34);
  wag.push(1, 1, 0.9, 0.9, 0.75);
  const base = rings[5];
  idx.push(base, tail + 4, tail, base + 2, tail + 2, tail + 4);
  idx.push(base + 4, tail + 1, tail + 4, base + 6, tail + 4, tail + 3);
  idx.push(tail, tail + 2, tail + 4, tail + 1, tail + 4, tail + 3);
  const fin = (x, y, z, w) => {
    const s = pos.length / 3;
    pos.push(x, y, z, x * 2.1, y + 0.03, z - 0.1, x * 1.5, y - 0.02, z + 0.08, x * 1.2, y + 0.05, z - 0.02);
    wag.push(w, w, w * 0.55, w * 0.7);
    idx.push(s, s + 1, s + 2, s, s + 3, s + 1);
    return s;
  };
  fin(0.1, 0.02, 0.02, 0.12);
  fin(-0.1, 0.02, 0.02, 0.12);
  const dorsal = pos.length / 3;
  pos.push(0, 0.1, 0.08, 0, 0.24, -0.02, 0, 0.08, -0.14, 0, 0.16, 0.02);
  wag.push(0.04, 0.18, 0.32, 0.12);
  idx.push(dorsal, dorsal + 1, dorsal + 3, dorsal + 3, dorsal + 1, dorsal + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWag', new THREE.Float32BufferAttribute(wag, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return smooth(g);
}

/** a fixed place in the sea for this world (same seed, same grotto) */
export function grottoOf(world) {
  const s = world.seed >>> 0;
  const along0 = (s % 700) - 350;
  for (let k = 0; k < 28; k++) {
    const along = along0 + ((k % 7) - 3) * 48;
    const out = 78 + (s % 36) + Math.floor(k / 7) * 22;
    const c = world.cCoast + out;
    const x = world.dir.x * c + world.perp.x * along;
    const z = world.dir.z * c + world.perp.z * along;
    const depth = world.seaDepth(x, z);
    if (world.isSea(x, z) && depth > 1.1 && depth < 7.5) return { x, z, r: 8 };
  }
  const c = world.cCoast + 140;
  return { x: world.dir.x * c, z: world.dir.z * c, r: 8 };
}

/** gentle current into `out` {x,z}. Zero on land and in the shallows. */
export function flowAt(world, x, z, swim, out) {
  out.x = 0; out.z = 0;
  if (!(swim > 0.35) || !world.isSea(x, z)) return out;
  const calm = world.marketCalm;
  if (calm && (x - calm.x) ** 2 + (z - calm.z) ** 2 <= calm.r * calm.r) return out;
  const depth = world.seaDepth(x, z);
  const k = Math.min(1, depth / 2.4) * Math.min(1, swim);
  const s = 0.7 * k;
  out.x = world.perp.x * s + world.dir.x * 0.12 * k;
  out.z = world.perp.z * s + world.dir.z * 0.12 * k;
  if (world.banded) {                         // out past the shark fins a soft return current turns a swimmer back towards the reef (no wall, no warning)
    const back = ss(EDGE.sea - 60, EDGE.sea - 5, z), side = ss(EDGE.east - 90, EDGE.east - 10, Math.abs(x));
    out.z -= 2.2 * back + 0.12 * k;
    out.x -= Math.sign(x) * 1.8 * side;
  }
  return out;
}

const _flow = { x: 0, z: 0 };
const _dummy = new THREE.Object3D();

export class Reef {
  constructor(scene) {
    this.scene = scene;
    this.world = null;
    this.grotto = null;
    this.built = false;
    this.seen = false;
    this.fish = new Float32Array(FISH * 4); // x, z, vx, vz offsets around the school
    this.phase = new Float32Array(FISH);
    for (let i = 0; i < FISH; i++) {
      const a = (i / FISH) * Math.PI * 2;
      this.fish[i * 4] = Math.cos(a) * (1.2 + (i % 3) * 0.4);
      this.fish[i * 4 + 1] = Math.sin(a) * (1.2 + (i % 3) * 0.4);
      this.fish[i * 4 + 2] = -Math.sin(a) * 0.6;
      this.fish[i * 4 + 3] = Math.cos(a) * 0.6;
      this.phase[i] = a;
    }
    this.t = 0;
    this.school = { x: 0, z: 0 };
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);
    this._flow = _flow;
  }

  bind(world) {
    this.world = world;
    this.grotto = grottoOf(world);
    this.seen = false;
    this.built = false;
    this._seated = false;
    this._schoolOn = false;
    this.clearProps();
  }

  clearProps() {
    const kill = (m) => {
      if (!m) return;
      m.traverse?.((o) => { if (!o.geometry?.userData?.shared) o.geometry?.dispose?.(); });
    };
    while (this.root.children.length) {
      const c = this.root.children.pop();
      this.root.remove(c);
      kill(c);
    }
    this.fishMesh = null; this.starMesh = null; this.turtle = null; this.babies = null; this.caustic = null; this.arches = null;
    this.fishMat = null; this.fishOutlineMat = null;
  }

  ensure() {
    if (this.built) return;
    this.built = true;
    const g = this.grotto;
    const coralMat = toonMat({ color: 0xef6a78 });
    const sandMat = toonMat({ color: 0xe7d3a1 });
    const kelpMat = toonMat({ color: 0x2f8f4e });
    const rockMat = toonMat({ color: 0x6d7c78 });
    const starTpl = seaStarTemplate();
    const fishTpl = reefFishTemplate();
    const starMat = starTpl ? toonMat({ vertexColors: true, roughness: 0.72 }) : toonMat({ color: 0xe07a3d });
    const fishMat = addPatch(fishTpl ? toonMat({ vertexColors: true, roughness: 0.55 }) : toonMat({ color: 0xf2c14e }), 'wag1', wagPatch);
    this.fishMat = fishMat;
    const shellMat = toonMat({ color: 0xf4e2c4 });

    const coralGeo = blenderReefLife('reef_coral') ?? new THREE.SphereGeometry(0.45, 6, 5);
    const kelpGeo = blenderReefLife('reef_kelp') ?? new THREE.CapsuleGeometry(0.06, 1.1, 2, 5);
    const archGeo = blenderReefLife('reef_arch') ?? merge([
      at(new THREE.CapsuleGeometry(0.46, 1.15, 2, 6), -0.82, 0.95, 0),
      at(new THREE.CapsuleGeometry(0.46, 1.15, 2, 6), 0.82, 0.95, 0),
      at(new THREE.SphereGeometry(0.62, 6, 5), 0, 1.85, 0, 0, 0, 0, 1.45, 0.72, 0.9),
      at(new THREE.SphereGeometry(0.4, 5, 4), -0.48, 1.62, 0.05),
      at(new THREE.SphereGeometry(0.4, 5, 4), 0.48, 1.62, 0.05),
    ]);
    this.arches = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const m = new THREE.Mesh(archGeo, rockMat);
      m.position.set(g.x + Math.cos(a) * 5.5, 0, g.z + Math.sin(a) * 5.5);
      m.rotation.y = -a;
      m.userData.lift = 0;
      this.arches.add(m);
      const head = new THREE.Mesh(coralGeo, i % 2 ? coralMat : sandMat);
      head.position.set(g.x + Math.cos(a + 0.4) * 3.2, 0, g.z + Math.sin(a + 0.4) * 3.2);
      head.scale.set(1.4, 0.8, 1.4);
      head.userData.lift = 0.28;
      this.arches.add(head);
      const frond = new THREE.Mesh(kelpGeo, kelpMat);
      frond.position.set(g.x + Math.cos(a) * 7.5, 0, g.z + Math.sin(a) * 7.5);
      frond.userData.lift = 0.15;
      this.arches.add(frond);
      const sand = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 5), sandMat);
      sand.position.set(g.x + Math.cos(a + 1.1) * 8.2, 0, g.z + Math.sin(a + 1.1) * 8.2);
      sand.scale.set(2.6, 0.16, 1.15);
      sand.rotation.y = a;
      sand.userData.lift = 0.02;
      this.arches.add(sand);
    }
    this.root.add(this.arches);

    const starGeo = starTpl?.staticGeo || starGeometry();
    this.starMesh = new THREE.InstancedMesh(starGeo, starMat, STARS);
    this.starMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < STARS; i++) {
      const a = (i / STARS) * Math.PI * 2;
      _dummy.position.set(g.x + Math.cos(a) * (2.2 + (i % 2)), 0, g.z + Math.sin(a) * (2.2 + (i % 2)));
      _dummy.rotation.set(-Math.PI / 2 * 0, a, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.starMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (starTpl) {
      const starTints = [0xffffff, 0xffe6dc, 0xfff2d6, 0xffdce8, 0xffe8d0, 0xf8e4ff, 0xfff6dc];
      const c = new THREE.Color();
      for (let i = 0; i < STARS; i++) this.starMesh.setColorAt(i, c.setHex(starTints[i % starTints.length]));
      if (this.starMesh.instanceColor) this.starMesh.instanceColor.needsUpdate = true;
    }
    this.starMesh.count = STARS;
    this.root.add(this.starMesh);
    outline(this.starMesh, outlineMat());

    const fishGeo = fishTpl?.staticGeo || fishGeometry();
    this.fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, FISH);
    if (fishTpl) {
      const fishTints = [0xffffff, 0xffe8da, 0xdff8ff, 0xfff4cc, 0xffe2ee, 0xe8ffe8];
      const c = new THREE.Color();
      for (let i = 0; i < FISH; i++) this.fishMesh.setColorAt(i, c.setHex(fishTints[i % fishTints.length]));
      if (this.fishMesh.instanceColor) this.fishMesh.instanceColor.needsUpdate = true;
    }
    this.fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fishMesh.frustumCulled = false;
    this.root.add(this.fishMesh);
    const fishOutline = addPatch(outlineMat(), 'wag1', wagPatch);
    this.fishOutlineMat = fishOutline;
    this.fishHull = outline(this.fishMesh, fishOutline)[0];

    const turtleGeo = blenderReefLife('turtle');
    this.turtle = new THREE.Group();
    if (turtleGeo) {
      this.turtle.add(new THREE.Mesh(turtleGeo, toonMat({ vertexColors: true })));
    } else {
      const shell = toonMat({ color: 0x2f7a52 });
      const skin = toonMat({ color: 0x3d8f62 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 7, 6), shell);
      body.scale.set(1.25, 0.5, 1.55);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 5), skin);
      belly.scale.set(1.05, 0.32, 1.2); belly.position.y = -0.08;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 5), skin);
      head.position.set(0, 0.08, 0.72); head.scale.set(0.9, 0.8, 1.15);
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), skin);
      tail.position.set(0, 0.05, -0.78); tail.scale.set(0.45, 0.9, 0.7);
      const flip = (x) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.22, 5, 4), skin); f.position.set(x, -0.02, 0.05); f.scale.set(0.7, 0.22, 1.3); return f; };
      this.turtle.add(body, belly, head, tail, flip(0.55), flip(-0.55));
    }
    outline(this.turtle, outlineMat());
    this.root.add(this.turtle);

    const babyGeo = blenderReefLife('hatchling') ?? new THREE.SphereGeometry(0.12, 6, 5);
    this.babies = new THREE.InstancedMesh(babyGeo, toonMat({ color: 0x4aa8ff }), BABIES);
    this.babies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.babies.count = 0;
    this.root.add(this.babies);

    const cgeo = new THREE.PlaneGeometry(16, 16);
    const ccv = document.createElement('canvas');
    ccv.width = ccv.height = 128;
    const cctx = ccv.getContext('2d');
    const cgrad = cctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    cgrad.addColorStop(0, 'rgba(200,244,255,0.95)');
    cgrad.addColorStop(0.45, 'rgba(180,238,255,0.5)');
    cgrad.addColorStop(0.78, 'rgba(150,225,250,0.14)');
    cgrad.addColorStop(1, 'rgba(150,225,250,0)');
    cctx.fillStyle = cgrad;
    cctx.fillRect(0, 0, 128, 128);
    const ctex = new THREE.CanvasTexture(ccv);
    this.caustic = new THREE.Mesh(cgeo, new THREE.MeshBasicMaterial({
      color: 0xc8f4ff, map: ctex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.caustic.rotation.x = -Math.PI / 2;
    this.caustic.renderOrder = 4;
    this.root.add(this.caustic);
    this.shellMat = shellMat;
  }

  seatY(mesh) {
    const w = this.world;
    mesh.traverse((o) => {
      if (!o.isMesh || o === this.caustic || o === this.fishMesh) return;
    });
    // seat arches and stars on the sea floor once
    if (this._seated) return;
    this._seated = true;
    const wld = this.world;
    this.arches.children.forEach((m) => {
      const lift = m.userData.lift != null ? m.userData.lift : 0.35;
      m.position.y = wld.heightAt(m.position.x, m.position.z) + lift;
    });
    for (let i = 0; i < STARS; i++) {
      this.starMesh.getMatrixAt(i, _dummy.matrix);
      _dummy.matrix.decompose(_dummy.position, _dummy.quaternion, _dummy.scale);
      _dummy.position.y = wld.heightAt(_dummy.position.x, _dummy.position.z) + (seaStarTemplate() ? 0.05 : 0.08);
      _dummy.updateMatrix();
      this.starMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.starMesh.instanceMatrix.needsUpdate = true;
    void mesh; void w;
  }

  update(dt, game) {
    const o = game.octopus, w = this.world;
    if (!o || !w || !this.grotto) return;
    this.t += dt;
    const sea = !!(o.swim > 0.25 && w.isSea(o.x, o.z));
    const near = Math.hypot(o.x - this.grotto.x, o.z - this.grotto.z) < 140;
    this.root.visible = near || sea;
    if (!near && !sea) return;
    this.ensure();
    this.seatY(this.root);

    if (sea) {
      flowAt(w, o.x, o.z, o.swim, _flow);
      if (!o.carried && !o.tunnel) {
        const nx = o.x + _flow.x * dt, nz = o.z + _flow.z * dt;
        const hit = { x: nx, z: nz, y: o.y, hit: false, prevX: o.x, prevZ: o.z };
        const r = w.resolve(nx, nz, 0.7 * (o.sz || 1), hit);
        o.x = r.x; o.z = r.z;
      }
    }

    // school drifts just ahead of a swimming octopus, else idles over the grotto
    const sx = sea ? o.x + w.perp.x * 4 : this.grotto.x;
    const sz = sea ? o.z + w.perp.z * 4 : this.grotto.z;
    if (!this._schoolOn) { this.school.x = sx; this.school.z = sz; this._schoolOn = true; }
    else {
      this.school.x = damp(this.school.x, sx, 0.6, dt);
      this.school.z = damp(this.school.z, sz, 0.6, dt);
    }
    const yFish = (w.seaLevel || 0) - 0.8;
    for (let i = 0; i < FISH; i++) {
      const px = this.fish[i * 4], pz = this.fish[i * 4 + 1];
      let vx = this.fish[i * 4 + 2], vz = this.fish[i * 4 + 3];
      // steer toward a ring and away from the origin of the school
      const ang = Math.atan2(pz, px) + 0.7;
      const tx = Math.cos(ang) * 2.4, tz = Math.sin(ang) * 2.4;
      vx += (tx - px) * 0.8 * dt;
      vz += (tz - pz) * 0.8 * dt;
      const sp = Math.hypot(vx, vz) || 1;
      const max = 1.4;
      if (sp > max) { vx = vx / sp * max; vz = vz / sp * max; }
      this.fish[i * 4] = px + vx * dt;
      this.fish[i * 4 + 1] = pz + vz * dt;
      this.fish[i * 4 + 2] = vx;
      this.fish[i * 4 + 3] = vz;
      _dummy.position.set(this.school.x + px, yFish + Math.sin(this.t * 2 + this.phase[i]) * 0.25, this.school.z + pz);
      _dummy.rotation.set(0, Math.atan2(vx, vz), 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.fishMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.fishMesh.instanceMatrix.needsUpdate = true;
    this.fishMesh.count = near || sea ? FISH : 0;
    if (this.fishHull) this.fishHull.count = this.fishMesh.count;
    _wag.value = this.t;

    const ta = this.t * 0.15;
    const tx = this.grotto.x + Math.cos(ta) * 10;
    const tz = this.grotto.z + Math.sin(ta) * 6;
    this.turtle.position.set(tx, w.heightAt(tx, tz) + 0.45, tz);
    this.turtle.rotation.y = -ta + Math.PI / 2;

    const wet = sea || !!o.waterKind;
    this.caustic.visible = wet;
    if (wet) {
      this.caustic.position.set(o.x, (w.seaLevel || 0) + 0.15, o.z);
      const pulse = 0.08 + 0.05 * Math.sin(this.t * 1.7);
      this.caustic.material.opacity = o.swim > 0.4 ? pulse * 1.4 : pulse;
      this.caustic.rotation.z = this.t * 0.15;
    }

    const inside = Math.hypot(o.x - this.grotto.x, o.z - this.grotto.z) < this.grotto.r;
    const babies = game.progress?.babies > 0 || (game.progress?.rescued && game.progress.rescued.size > 0);
    const showBabies = inside && babies && (o.swim > 0.2 || o.waterKind);
    this.babies.count = showBabies ? BABIES : 0;
    if (showBabies) {
      for (let i = 0; i < BABIES; i++) {
        const a = this.t * 0.4 + i * 1.25;
        const bx = this.grotto.x + Math.cos(a) * 1.6;
        const bz = this.grotto.z + Math.sin(a) * 1.6;
        _dummy.position.set(bx, w.heightAt(bx, bz) + 0.25 + Math.sin(this.t * 3 + i) * 0.08, bz);
        _dummy.rotation.set(0, -a, 0);
        _dummy.scale.setScalar(0.7 + (i % 2) * 0.15);
        _dummy.updateMatrix();
        this.babies.setMatrixAt(i, _dummy.matrix);
      }
      this.babies.instanceMatrix.needsUpdate = true;
      if (!this.seen && game.state === 'playing') {
        this.seen = true;
        game.levels?.did('grotto');
        game.journal?.seeHow('grotto');
        game.grottoMoment = { t: 0, dur: 6 };
      }
    }
  }
}
