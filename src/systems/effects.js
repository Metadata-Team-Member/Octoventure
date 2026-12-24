// =====================================================================
//  Effects - small visual feedback that makes the octopus feel physical:
//  ink clouds (an ability), droplets shaken off, venom puff, ripples. (No ground trail/footprints: removed in t246u.)
// =====================================================================
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dotTexture } from '../world/worldView.js';
import { clamp } from '../util/rng.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

export class Effects {
  constructor(world, scene) {
    this.world = world; this.scene = scene;
    world.ink = [];                         // read by the predators: {x,z,r,k,t,life}
    // ---- ink clouds: a few translucent blobs per cloud
    this.inkPer = 14; this.inkMax = 5;
    const g = new THREE.IcosahedronGeometry(1, 1);
    this.inkMat = new THREE.MeshBasicMaterial({ color: 0x14121f, transparent: true, opacity: 0.55, depthWrite: false });
    this.inkMesh = new THREE.InstancedMesh(g, this.inkMat, this.inkPer * this.inkMax);
    this.inkMesh.count = 0; this.inkMesh.frustumCulled = false; this.inkMesh.renderOrder = 4;
    scene.add(this.inkMesh);
    this.inkSeeds = Array.from({ length: this.inkPer }, (_, i) => ({ a: i * 2.399, r: 0.25 + ((i * 53) % 10) / 14, h: ((i * 29) % 10) / 10, s: 0.5 + ((i * 17) % 10) / 12 }));
    // ---- droplets (shaken off a wet octopus; splash when entering water; venom puff)
    this.dN = 90; this.dp = new Float32Array(this.dN * 3); this.dv = new Float32Array(this.dN * 3); this.dl = new Float32Array(this.dN); this.dI = 0;
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(this.dp, 3));
    this.dMat = new THREE.PointsMaterial({ color: 0xbfe6ff, size: 3.4, sizeAttenuation: false, map: dotTexture(), transparent: true, opacity: 0.85, depthWrite: false });
    this.dPts = new THREE.Points(dg, this.dMat); this.dPts.frustumCulled = false; scene.add(this.dPts);
    for (let i = 0; i < this.dN; i++) this.dp[i * 3 + 1] = -999;
    // venom puff: its own tint
    this.vN = 40; this.vp = new Float32Array(this.vN * 3); this.vv = new Float32Array(this.vN * 3); this.vl = new Float32Array(this.vN); this.vI = 0;
    const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.BufferAttribute(this.vp, 3));
    this.vMat = new THREE.PointsMaterial({ color: 0x8dff6a, size: 5, sizeAttenuation: false, map: dotTexture(), transparent: true, opacity: 0.8, depthWrite: false });
    this.vPts = new THREE.Points(vg, this.vMat); this.vPts.frustumCulled = false; scene.add(this.vPts);
    for (let i = 0; i < this.vN; i++) this.vp[i * 3 + 1] = -999;
    this.bN = 36; this.bp = new Float32Array(this.bN * 3); this.bv = new Float32Array(this.bN * 3); this.bl = new Float32Array(this.bN); this.bI = 0;
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(this.bp, 3));
    this.bMat = new THREE.PointsMaterial({ color: 0xd7f6ff, size: 4.4, sizeAttenuation: false, map: dotTexture(), transparent: true, opacity: 0.85, depthWrite: false });
    this.bPts = new THREE.Points(bg, this.bMat); this.bPts.frustumCulled = false; scene.add(this.bPts);
    for (let i = 0; i < this.bN; i++) this.bp[i * 3 + 1] = -999;
    this.blob = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0x14121f }));
    this.blob.visible = false;
    this.blob.frustumCulled = false;
    scene.add(this.blob);
    this.stepT = 0; this.wasWater = false;
  }

  /** ink cloud at the octopus (the ability itself checks "in water" and the cooldown) */
  ink(x, y, z) {
    const A = CONFIG.abilities, w = this.world;
    if (w.ink.length >= this.inkMax) w.ink.shift();
    w.ink.push({ x, y, z, r: A.inkRadius, k: 0.1, t: 0, life: A.inkLife });
  }
  venom(x, y, z, dx, dz) {
    for (let i = 0; i < 18; i++) {
      const k = this.vI++ % this.vN, a = Math.atan2(dx, dz) + (Math.random() - 0.5) * 1.1, sp = 2.5 + Math.random() * 3;
      this.vp[k * 3] = x; this.vp[k * 3 + 1] = y + 0.7; this.vp[k * 3 + 2] = z;
      this.vv[k * 3] = Math.sin(a) * sp; this.vv[k * 3 + 1] = 0.8 + Math.random() * 1.5; this.vv[k * 3 + 2] = Math.cos(a) * sp; this.vl[k] = 0.9;
    }
  }
  splash(x, y, z, n = 14) {
    for (let i = 0; i < n; i++) {
      const k = this.dI++ % this.dN, a = Math.random() * 6.28, sp = 1 + Math.random() * 2.4;
      this.dp[k * 3] = x; this.dp[k * 3 + 1] = y + 0.2; this.dp[k * 3 + 2] = z;
      this.dv[k * 3] = Math.cos(a) * sp; this.dv[k * 3 + 1] = 2 + Math.random() * 2.5; this.dv[k * 3 + 2] = Math.sin(a) * sp; this.dl[k] = 0.9;
    }
  }
  /** bubble burst behind a jet-boost */
  jet(x, y, z, heading) {
    const back = heading + Math.PI;
    for (let i = 0; i < 5; i++) {
      const k = this.bI++ % this.bN, spread = (Math.random() - 0.5) * 0.7;
      this.bp[k * 3] = x - Math.sin(heading) * 0.25;
      this.bp[k * 3 + 1] = y + 0.12;
      this.bp[k * 3 + 2] = z - Math.cos(heading) * 0.25;
      this.bv[k * 3] = Math.sin(back + spread) * (0.8 + Math.random());
      this.bv[k * 3 + 1] = 0.7 + Math.random() * 1.1;
      this.bv[k * 3 + 2] = Math.cos(back + spread) * (0.8 + Math.random());
      this.bl[k] = 0.55;
    }
  }
  /** one hidden ink blob while a cannon shot is in the air (no draw when hidden) */
  placeBlob(x, y, z, on) {
    if (!this.blob) return;
    this.blob.visible = !!on;
    if (on) this.blob.position.set(x, y, z);
  }
  /** stamp the existing bubble points. No extra mesh. */
  bubbleShot(x, y, z, hx, hz) {
    for (let i = 0; i < 3; i++) {
      const k = this.bI++ % this.bN;
      const spread = (Math.random() - 0.5) * 0.4;
      const sp = 1.6 + Math.random() * 1.4;
      this.bp[k * 3] = x;
      this.bp[k * 3 + 1] = y + 0.12;
      this.bp[k * 3 + 2] = z;
      this.bv[k * 3] = hx * sp + spread;
      this.bv[k * 3 + 1] = 0.35 + Math.random() * 0.7;
      this.bv[k * 3 + 2] = hz * sp + spread * 0.6;
      this.bl[k] = 0.42;
    }
  }
  /** one rising bubble on the shared bubble points (fountain stream, no extra draw) */
  rise(x, y, z) {
    const k = this.bI++ % this.bN;
    const a = k * 2.399;
    this.bp[k * 3] = x + Math.cos(a) * 0.12;
    this.bp[k * 3 + 1] = y;
    this.bp[k * 3 + 2] = z + Math.sin(a) * 0.12;
    this.bv[k * 3] = Math.cos(a) * 0.04;
    this.bv[k * 3 + 1] = 0.62;
    this.bv[k * 3 + 2] = Math.sin(a) * 0.04;
    this.bl[k] = 1.5;
  }

  update(dt, o, ctx) {
    const w = this.world;
    // ---- ink clouds grow, drift, thin out
    for (let i = w.ink.length - 1; i >= 0; i--) { const c = w.ink[i]; c.t += dt; c.k = clamp(c.t / 0.7, 0.1, 1); if (c.t >= c.life) w.ink.splice(i, 1); }
    let n = 0;
    for (const c of w.ink) {
      const fade = clamp((c.life - c.t) / 2.2, 0, 1);
      for (let j = 0; j < this.inkPer; j++) {
        const sd = this.inkSeeds[j], a = sd.a + c.t * 0.25 * (j % 2 ? 1 : -1), rr = sd.r * c.r * c.k * 0.85;
        _v.set(c.x + Math.cos(a) * rr, c.y + 0.3 + sd.h * 1.8 * c.k + Math.sin(c.t * 0.8 + j) * 0.12, c.z + Math.sin(a) * rr);
        const s = sd.s * c.r * 0.34 * c.k * (0.55 + 0.45 * fade);
        _q.identity(); _s.set(s, s * 0.8, s);
        _m.compose(_v, _q, _s); this.inkMesh.setMatrixAt(n++, _m);
      }
    }
    this.inkMesh.count = n; this.inkMesh.instanceMatrix.needsUpdate = true;
    this.inkMat.opacity = w.ink.length ? 0.5 : 0;

    const wet = o.wetness ?? 0;
    const onDry = !o.waterKind && !o.swim && !o.tunnel && !o.climb && !o.carried && o.alive;
    // the wet squelch is NOT tied to the marks (that was a rapid squeak): one soft sound every couple of seconds at most
    this.stepGap = (this.stepGap ?? 2) - dt;
    if (onDry && o.moving && wet > 0.4 && this.stepGap <= 0) { this.stepGap = 2.4 + Math.random() * 2.6; ctx?.step?.(wet, o.speed); }
    // ---- droplets: shaken off while moving fast and wet, big splash on entering water
    if (o.alive && o.moving && wet > 0.4 && o.speed > 6 * (o.sz ?? 1) && Math.random() < dt * 14) this.splash(o.x, o.y, o.z, 1);
    const inW = !!o.waterKind;
    if (o.alive && o.boosting) this.jet(o.x, o.y, o.z, o.heading || 0);
    if (inW && !this.wasWater) this.splash(o.x, o.y, o.z, 16);
    if (inW && o.moving && Math.random() < dt * 10) this.splash(o.x, o.y, o.z, 1);
    this.wasWater = inW;
    for (let i = 0; i < this.dN; i++) {
      if (this.dl[i] <= 0) continue;
      this.dl[i] -= dt; this.dv[i * 3 + 1] -= 9 * dt;
      this.dp[i * 3] += this.dv[i * 3] * dt; this.dp[i * 3 + 1] += this.dv[i * 3 + 1] * dt; this.dp[i * 3 + 2] += this.dv[i * 3 + 2] * dt;
      if (this.dl[i] <= 0) this.dp[i * 3 + 1] = -999;
    }
    for (let i = 0; i < this.bN; i++) {
      if (this.bl[i] <= 0) continue;
      this.bl[i] -= dt;
      this.bp[i * 3] += this.bv[i * 3] * dt;
      this.bp[i * 3 + 1] += this.bv[i * 3 + 1] * dt;
      this.bp[i * 3 + 2] += this.bv[i * 3 + 2] * dt;
      if (this.bl[i] <= 0) this.bp[i * 3 + 1] = -999;
    }
    this.bPts.geometry.attributes.position.needsUpdate = true;
    this.dPts.geometry.attributes.position.needsUpdate = true;
    for (let i = 0; i < this.vN; i++) {
      if (this.vl[i] <= 0) continue;
      this.vl[i] -= dt; this.vv[i * 3 + 1] -= 2 * dt;
      this.vp[i * 3] += this.vv[i * 3] * dt; this.vp[i * 3 + 1] += this.vv[i * 3 + 1] * dt; this.vp[i * 3 + 2] += this.vv[i * 3 + 2] * dt;
      if (this.vl[i] <= 0) this.vp[i * 3 + 1] = -999;
    }
    this.vPts.geometry.attributes.position.needsUpdate = true;
  }
  dispose() {
    for (const o of [this.inkMesh, this.dPts, this.vPts, this.bPts, this.blob]) { if (!o) continue; this.scene.remove(o); o.geometry?.dispose(); o.material?.dispose(); o.dispose?.(); }
    this.world.ink = [];
  }
}
