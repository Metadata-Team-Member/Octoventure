// =====================================================================
//  Flowers you can brush past. No prompts, no UI: when the octopus touches a daisy its petals curl shut and slowly reopen,
//  the stem bows away, and (if it still holds dew and the octopus is a little dry) a few dew drops sparkle off and give a tiny
//  sip of moisture. Now and then a butterfly or a bee lifts off and flutters away. A soft rustle / chime plays.
//
//  Performance: the thousands of flowers stay plain instances inside the world chunks. Only a touched flower is swapped for a
//  "live" copy from a small pool (8 meshes): its instance is hidden (zero-scale matrix) while the live copy animates, then the
//  original matrix is restored. Touch tests use a coarse grid and only look at the 3x3 cells around the octopus.
// =====================================================================
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { toonMat } from '../world/toon.js';
import { beeTemplate } from '../world/beeModel.js';
import { butterflyTemplate } from '../world/butterflyModel.js';
import { flowerPieces, FLOWER } from '../world/geoLib.js';
import { dotTexture } from '../world/worldView.js';
import { applyFade } from '../world/fade.js';
import { pollenOf, POLLEN_COLOR } from './items.js';

export const FLOWER_FX = {
  touch: 0.3, touchPerSize: 0.6,       // touch radius = touch + touchPerSize * octopus size (u)
  closeT: 0.4, holdT: 1.4, openT: 9,   // seconds: curl shut, stay shut, slowly reopen
  closed: 1.4,                          // petal hinge angle when shut (rad)
  cooldown: 150,                        // s before the same flower holds dew again
  sipGap: 6,                            // s between any two sips (can't be farmed by sweeping a patch)
  sip: 0.8,                             // health restored per sip (maxHealth is 100: roughly 2-3 s of life)
  poolN: 8, critterN: 3, sparkN: 24,
  critterChance: 0.22,
  pollenWait: 36,                       // seconds before the same flower has pollen again
};
const CELL = 6;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _ax = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const ease = (x) => x * x * (3 - 2 * x);

export class Flowers {
  constructor(world, scene, audio) {
    this.world = world; this.scene = scene; this.audio = audio;
    this.rand = Math.random;
    this.t = 0; this.nextSip = 0; this.touches = 0; this.sips = 0;
    this.grid = null;
    this.live = [];
    const P = flowerPieces();
    this.geo = { stem: P.stem, centre: P.centre, petal: P.petal };
    this.pool = [];
    for (let i = 0; i < FLOWER_FX.poolN; i++) this.pool.push(this._makeLive());
    // ---- dew sparkles
    const N = FLOWER_FX.sparkN;
    this.sp = new Float32Array(N * 3); this.sv = new Float32Array(N * 3); this.sl = new Float32Array(N); this.si = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3));
    this.sMat = new THREE.PointsMaterial({ color: 0xeafcff, size: 3.6, sizeAttenuation: false, map: dotTexture(), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    this.sPts = new THREE.Points(g, this.sMat); this.sPts.frustumCulled = false; this.sPts.renderOrder = 5; scene.add(this.sPts);
    for (let i = 0; i < N; i++) this.sp[i * 3 + 1] = -999;
    // ---- butterflies and bees
    this.critters = [];
    const wing = new THREE.PlaneGeometry(1, 1); wing.translate(0.5, 0, 0); wing.rotateX(-Math.PI / 2);
    this.wingGeo = wing; this.bodyGeo = new THREE.CapsuleGeometry(0.4, 1.2, 2, 5); this.bodyGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < FLOWER_FX.critterN; i++) this.critters.push(this._makeCritter());
    this.bees = [];
    for (let i = 0; i < 2; i++) { const bee = this._makeBee(); bee.bi = i; this.bees.push(bee); }
    const gp = new Float32Array(8 * 3); gp.fill(0); for (let i = 0; i < 8; i++) gp[i * 3 + 1] = -999;
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    this.glintMat = new THREE.PointsMaterial({ color: 0xfff6c8, size: 2.4, sizeAttenuation: false, map: dotTexture(), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    this.glint = new THREE.Points(gg, this.glintMat); this.glint.frustumCulled = false; this.glint.renderOrder = 4; scene.add(this.glint);
    const pp = new Float32Array(16 * 3); const pv = new Float32Array(16 * 3); this.puffP = pp; this.puffV = pv; this.puffL = new Float32Array(16); this.puffI = 0;
    for (let i = 0; i < 16; i++) pp[i * 3 + 1] = -999;
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    this.puffMat = new THREE.PointsMaterial({ color: 0xffe066, size: 3.2, sizeAttenuation: false, map: dotTexture(), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    this.puffPts = new THREE.Points(pg, this.puffMat); this.puffPts.frustumCulled = false; this.puffPts.renderOrder = 5; scene.add(this.puffPts);
    this.onPollen = null;
  }

  _makeBee() {
    const tpl = beeTemplate();
    if (tpl) {
      const root = new THREE.Group(); root.visible = false;
      const model = SkeletonUtils.clone(tpl.scene);
      this._beeMat ??= toonMat({ vertexColors: true, roughness: 0.72 });
      model.traverse((o) => { if (o.isSkinnedMesh) { o.material = this._beeMat; o.frustumCulled = false; } });
      root.add(model); this.scene.add(root);
      const mixer = new THREE.AnimationMixer(model);
      const clip = tpl.clipsByName?.fly || tpl.clips?.[0];
      if (clip) { const a = mixer.clipAction(clip); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); }
      return { root, wl: null, wr: null, mixer, isGlb: true, on: false, buzz: false, t: 0, flower: null, ph: Math.random() * 6 };
    }
    const mat = new THREE.MeshBasicMaterial({ color: 0xe9eef4, side: THREE.DoubleSide });
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0xe6b422 });
    const root = new THREE.Group(); root.visible = false; root.scale.setScalar(0.07);
    const body = new THREE.Mesh(this.bodyGeo, bodyMat);
    const wl = new THREE.Mesh(this.wingGeo, mat), wr = new THREE.Mesh(this.wingGeo, mat); wr.scale.x = -1;
    root.add(body, wl, wr); this.scene.add(root);
    return { root, wl, wr, on: false, buzz: false, t: 0, flower: null, ph: Math.random() * 6 };
  }

  _makeLive() {
    const mat = toonMat({ vertexColors: true, roughness: 0.9 }); applyFade(mat);
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body); root.visible = false;
    body.add(new THREE.Mesh(this.geo.stem, mat), new THREE.Mesh(this.geo.centre, mat));
    const hinges = [];
    for (let i = 0; i < FLOWER.petals; i++) {
      const pivot = new THREE.Group(); pivot.position.y = FLOWER.headY; pivot.rotation.y = (i / FLOWER.petals) * Math.PI * 2;
      const hinge = new THREE.Group(); hinge.add(new THREE.Mesh(this.geo.petal, mat)); pivot.add(hinge); body.add(pivot); hinges.push(hinge);
    }
    this.scene.add(root);
    return { root, body, hinges, mat, busy: false };
  }
  _makeCritter() {
    const bTpl = beeTemplate(), fTpl = butterflyTemplate();
    if (bTpl && fTpl) {
      const root = new THREE.Group(); root.visible = false;
      this._beeMat ??= toonMat({ vertexColors: true, roughness: 0.72 });
      const mk = (tpl) => {
        const m = SkeletonUtils.clone(tpl.scene);
        m.traverse((o) => { if (o.isSkinnedMesh) { o.material = this._beeMat; o.frustumCulled = false; } });
        const mixer = new THREE.AnimationMixer(m);
        const clip = tpl.clipsByName?.fly || tpl.clips?.[0];
        if (clip) { const a = mixer.clipAction(clip); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); }
        return { m, mixer };
      };
      const bm = mk(bTpl), fm = mk(fTpl);
      bm.m.visible = false; fm.m.visible = false;
      root.add(bm.m, fm.m); this.scene.add(root);
      return { root, isGlb: true, beeM: bm.m, beeMix: bm.mixer, bflyM: fm.m, bflyMix: fm.mixer, on: false, t: 0 };
    }
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x2b2420 });
    const root = new THREE.Group(); root.visible = false;
    const body = new THREE.Mesh(this.bodyGeo, bodyMat);
    const wl = new THREE.Mesh(this.wingGeo, mat), wr = new THREE.Mesh(this.wingGeo, mat); wr.scale.x = -1;
    root.add(body, wl, wr); this.scene.add(root);
    return { root, body, wl, wr, mat, bodyMat, on: false, t: 0 };
  }

  _build() {
    this.grid = new Map();
    const add = (f) => { const k = Math.floor(f.x / CELL) * 1000003 + Math.floor(f.z / CELL); let c = this.grid.get(k); if (!c) this.grid.set(k, c = []); c.push(f); };
    for (const f of this.world.decor.flowers) add(f);
    this.world.regions.onGenerate((reg) => { for (const f of reg.decor.flowers) add(f); });    // the endless far land has flowers too
  }
  /** flowers within r of (x, z) (grid lookup, no allocation when none) */
  near(x, z, r, out = []) {
    if (!this.grid) this._build();
    out.length = 0;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), r2 = r * r;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.grid.get((cx + i) * 1000003 + (cz + j)); if (!c) continue;
      for (const f of c) { const dx = f.x - x, dz = f.z - z; if (dx * dx + dz * dz < r2) out.push(f); }
    }
    return out;
  }

  update(dt, o, runTime) {
    this.t += dt;
    const F = FLOWER_FX;
    if (o.alive && !o.tunnel && !o.climb && !o.carried && !o.swim && !o.waterKind) {
      const hits = this.near(o.x, o.z, F.touch + F.touchPerSize * (o.sz ?? 1), this._hits ??= []);
      for (const f of hits) if (!f.live && Math.abs((f.y ?? o.y) - o.y) < 1.2) this.touch(f, o);
    }
    for (let i = this.live.length - 1; i >= 0; i--) if (!this._anim(this.live[i], dt)) { this._finish(this.live[i]); this.live.splice(i, 1); }
    this._sparks(dt); this._critters(dt); this._bees(dt, o); this._glints(o); this._puffs(dt);
  }

  /** the octopus brushes flower f. Returns the live record, or null if nothing happens (all pool slots busy / no instance) */
  touch(f, o) {
    if (f.live) return null;
    const slot = this.pool.find((s) => !s.busy); const inst = f.inst;
    if (!slot || !inst || !inst.mesh.parent) return null;
    const F = FLOWER_FX;
    this.touches++;
    inst.mesh.getMatrixAt(inst.i, _m); f.m0 = _m.clone(); _m.decompose(_p, _q, _s);
    inst.mesh.setMatrixAt(inst.i, ZERO); inst.mesh.instanceMatrix.needsUpdate = true;
    slot.busy = true; f.live = slot;
    slot.root.position.copy(_p); slot.root.visible = true; slot.root.quaternion.identity();
    slot.body.quaternion.copy(_q); slot.body.scale.copy(_s);
    slot.mat.color.setHex(f.color ?? 0xffffff);
    const dx = f.x - o.x, dz = f.z - o.z, l = Math.hypot(dx, dz) || 1;
    const rec = { f, slot, t: 0, dx: dx / l, dz: dz / l, mesh: inst.mesh };
    this.live.push(rec);
    // dew: only if this flower still has some, nothing was sipped in the last few seconds and the octopus could use it
    const now = this.t;
    const dew = now >= (f.cd ?? 0) && now >= this.nextSip && o.health < (o.maxHealth ?? 100) - 0.5;
    if (dew) {
      f.cd = now + F.cooldown; this.nextSip = now + F.sipGap; this.sips++;
      o.health = Math.min(100, o.health + F.sip * (o.perkDew ?? 1));
      this._burst(_p.x, _p.y + FLOWER.headY * _s.y, _p.z);
    }
    this.audio?.flower?.(_p.x, _p.y + 0.3, _p.z, dew);
    if (this.rand() < F.critterChance) this._lift(_p.x, _p.y + FLOWER.headY * _s.y, _p.z, f.color ?? 0xffffff);
    if ((f.polAt ?? 0) <= now) {
      f.polAt = now + F.pollenWait;
      const id = pollenOf(f.color ?? 0xffe066);
      const hex = POLLEN_COLOR[id] ?? 0xffe066;
      this._puff(_p.x, _p.y + FLOWER.headY * _s.y, _p.z, hex);
      for (const b of this.bees) if (b.flower === f && !b.buzz) { b.buzz = true; b.t = 0; b.flower = null; }
      this.onPollen?.(id, hex, _p.x, _p.y + 0.3, _p.z);
    }
    return rec;
  }

  _anim(r, dt) {
    const F = FLOWER_FX; r.t += dt;
    const inst = r.f.inst;
    if (inst && inst.mesh !== r.mesh) {          // chunk was rebuilt while this flower was animating: hide the fresh copy again
      r.mesh = inst.mesh; if (inst.mesh.parent) { inst.mesh.setMatrixAt(inst.i, ZERO); inst.mesh.instanceMatrix.needsUpdate = true; }
    }
    const t = r.t, a = F.closeT, b = a + F.holdT;
    const c = t < a ? ease(t / a) : t < b ? 1 : 1 - ease(Math.min(1, (t - b) / F.openT));
    r.curl = c;
    for (const h of r.slot.hinges) h.rotation.z = c * F.closed;
    // the stem bows away from the octopus and wobbles back upright
    const bow = 0.34 * Math.exp(-t * 1.3) * Math.cos(t * 7.5) + 0.14 * Math.exp(-t * 0.5) * (1 - Math.exp(-t * 6));
    _ax.set(r.dz, 0, -r.dx);
    r.slot.root.quaternion.setFromAxisAngle(_ax, bow);
    return t < b + F.openT;
  }
  _finish(r) {
    const f = r.f, inst = f.inst;
    if (inst && inst.mesh.parent !== null && f.m0) { inst.mesh.setMatrixAt(inst.i, f.m0); inst.mesh.instanceMatrix.needsUpdate = true; }
    r.slot.root.visible = false; r.slot.busy = false; f.live = null;
  }

  // ---- dew sparkles
  _burst(x, y, z) {
    const n = FLOWER_FX.sparkN, k = 5 + Math.floor(this.rand() * 3);
    for (let j = 0; j < k; j++) {
      const i = this.si++ % n, a = this.rand() * 6.283, sp = 0.35 + this.rand() * 0.6;
      this.sp[i * 3] = x; this.sp[i * 3 + 1] = y; this.sp[i * 3 + 2] = z;
      this.sv[i * 3] = Math.cos(a) * sp; this.sv[i * 3 + 1] = 0.9 + this.rand() * 0.9; this.sv[i * 3 + 2] = Math.sin(a) * sp;
      this.sl[i] = 0.7 + this.rand() * 0.5;
    }
  }
  _sparks(dt) {
    const n = FLOWER_FX.sparkN; let any = false;
    for (let i = 0; i < n; i++) {
      if (this.sl[i] <= 0) continue; any = true;
      this.sl[i] -= dt; this.sv[i * 3 + 1] -= 2.6 * dt;
      this.sp[i * 3] += this.sv[i * 3] * dt; this.sp[i * 3 + 1] += this.sv[i * 3 + 1] * dt; this.sp[i * 3 + 2] += this.sv[i * 3 + 2] * dt;
      if (this.sl[i] <= 0) { this.sl[i] = 0; this.sp[i * 3 + 1] = -999; }
    }
    this.sMat.opacity = 0.7 + 0.3 * Math.sin(this.t * 40);          // the whole burst glints
    if (any || this._sparkOn) this.sPts.geometry.attributes.position.needsUpdate = true;
    this._sparkOn = any;
  }

  // ---- a butterfly or a bee lifts off
  _lift(x, y, z, color) {
    const c = this.critters.find((k) => !k.on); if (!c) return null;
    const bee = this.rand() < 0.4;
    c.on = true; c.t = 0; c.bee = bee; c.root.visible = true;
    c.x = x; c.y = y + 0.05; c.z = z; c.h = this.rand() * 6.283; c.turn = (this.rand() - 0.5) * 2.2; c.ph = this.rand() * 6;
    c.sp = bee ? 1.6 : 0.9; c.life = bee ? 6 : 8;
    if (c.isGlb) { c.beeM.visible = bee; c.bflyM.visible = !bee; c.root.scale.setScalar(1); }
    else if (bee) { c.mat.color.setHex(0xe9eef4); c.bodyMat.color.setHex(0xe6b422); c.root.scale.setScalar(0.07); c.wl.scale.set(1.1, 1, 0.8); c.wr.scale.set(-1.1, 1, 0.8); }
    else { c.mat.color.setHex([0xf3c552, 0xe8f0ff, 0xff9f7a, 0xc9a7ff][Math.floor(this.rand() * 4)] || color); c.bodyMat.color.setHex(0x2b2420); c.root.scale.setScalar(0.1); c.wl.scale.set(1.6, 1, 1.4); c.wr.scale.set(-1.6, 1, 1.4); }
    return c;
  }
  _critters(dt) {
    for (const c of this.critters) {
      if (!c.on) continue;
      c.t += dt; if (c.t > c.life) { c.on = false; c.root.visible = false; continue; }
      c.h += (c.turn + Math.sin(c.t * 1.7 + c.ph) * 1.4) * dt;
      c.x += Math.sin(c.h) * c.sp * dt; c.z += Math.cos(c.h) * c.sp * dt;
      c.y += (c.t < 2.5 ? 0.35 : 0.05) * dt + Math.sin(c.t * (c.bee ? 9 : 4) + c.ph) * 0.004;
      c.root.position.set(c.x, c.y, c.z); c.root.rotation.y = c.isGlb ? c.h : c.h + Math.PI;
      if (c.isGlb) {
        (c.bee ? c.beeMix : c.bflyMix).update(dt);
        const fade = Math.min(1, (c.life - c.t) / 1.2); c.root.scale.setScalar(fade);
      } else {
        const k = Math.sin(c.t * (c.bee ? 70 : 24)) * (c.bee ? 0.6 : 0.95);
        c.wl.rotation.z = k; c.wr.rotation.z = -k;
        const fade = Math.min(1, (c.life - c.t) / 1.2); const base = c.bee ? 0.07 : 0.1; c.root.scale.setScalar(base * fade);
      }
    }
  }

  _bees(dt, o) {
    if (!o) return;
    const near = this.near(o.x, o.z, 9, this._beeNear ??= []);
    for (const b of this.bees) {
      if (b.buzz) {
        b.t += dt;
        const a = b.ph + b.t * 8;
        b.root.visible = true;
        const br = 0.48 + (b.bi || 0) * 0.28;
        b.root.position.set(o.x + Math.cos(a) * br, o.y + 0.32 + (b.bi || 0) * 0.16, o.z + Math.sin(a) * br);
        if (b.isGlb) { b.root.rotation.y = -a; b.mixer.update(dt * 1.6); }
        else { const k = Math.sin(b.t * 70) * 0.6; b.wl.rotation.z = k; b.wr.rotation.z = -k; }
        if (b.t > 2.6) { b.buzz = false; b.root.visible = false; }
        continue;
      }
      if (!b.flower) {
        b.flower = this._beeFlower(b, near);
        b.t = 0;
        b.hop = 2.2 + ((b.bi || 0) * 0.7);
      }
      b.t += dt;
      if (b.t > 6) { b.flower = null; b.root.visible = false; continue; }
      if (!b.flower) { b.root.visible = false; continue; }
      // now and then move on to a different nearby flower head
      b.hop = (b.hop ?? 3) - dt;
      if (b.hop <= 0 && near.length > 1) {
        const next = this._beeFlower(b, near, b.flower);
        if (next) b.flower = next;
        b.hop = 2.4 + ((b.ph + b.t) % 1.6);
      }
      b.root.visible = true;
      const bi = b.bi || 0;
      const spd = 1.15 + bi * 0.45 + (b.ph % 0.4);
      const ang = b.ph * (1.7 + bi) + this.t * spd * (bi % 2 ? -1 : 1);
      // short hover, then a brief landing on the flower head
      const land = Math.sin(this.t * (0.55 + bi * 0.17) + b.ph * 2.0);
      const settled = land > 0.72;
      const rad = settled ? 0.04 : 0.16 + bi * 0.13 + 0.05 * Math.sin(this.t * 1.7 + b.ph);
      const lift = settled ? 0.30 : 0.42 + bi * 0.10 + Math.sin(this.t * 2.3 + b.ph) * 0.04;
      b.root.position.set(
        b.flower.x + Math.cos(ang) * rad,
        (b.flower.y ?? o.y) + lift,
        b.flower.z + Math.sin(ang) * rad,
      );
      if (b.isGlb) { b.root.rotation.y = this.t * 0.8 + b.ph; b.mixer.update(dt); }
      else { const k = Math.sin(this.t * 40 + b.ph) * 0.35; b.wl.rotation.z = k; b.wr.rotation.z = -k; }
    }
    this._beeSeparate();
  }

  _beeFlower(b, near, avoid) {
    if (!near.length) return null;
    const taken = new Set();
    for (const o of this.bees) if (o !== b && o.flower && !o.buzz) taken.add(o.flower);
    const start = ((b.ph * 10 | 0) + (b.bi || 0) * 3) % near.length;
    let fallback = null;
    for (let k = 0; k < near.length; k++) {
      const f = near[(start + k) % near.length];
      if (f === avoid) continue;
      if (!fallback) fallback = f;
      if (!taken.has(f)) return f;
    }
    return fallback || near[start];
  }

  _beeSeparate() {
    const minD = 0.28;
    for (let i = 0; i < this.bees.length; i++) {
      const a = this.bees[i];
      if (!a.root.visible) continue;
      for (let j = i + 1; j < this.bees.length; j++) {
        const c = this.bees[j];
        if (!c.root.visible) continue;
        let dx = c.root.position.x - a.root.position.x;
        let dy = c.root.position.y - a.root.position.y;
        let dz = c.root.position.z - a.root.position.z;
        let d = Math.hypot(dx, dy, dz);
        if (d >= minD) continue;
        if (d < 1e-4) { dx = 1; dy = 0.2; dz = 0.3; d = Math.hypot(dx, dy, dz); }
        const push = (minD - d) * 0.5;
        dx /= d; dy /= d; dz /= d;
        a.root.position.x -= dx * push; a.root.position.y -= dy * push * 0.4; a.root.position.z -= dz * push;
        c.root.position.x += dx * push; c.root.position.y += dy * push * 0.4; c.root.position.z += dz * push;
      }
    }
  }

  _glints(o) {
    const pos = this.glint.geometry.attributes.position;
    if (!o?.alive) { for (let i = 0; i < 8; i++) pos.setY(i, -999); pos.needsUpdate = true; return; }
    const near = this.near(o.x, o.z, 7, this._gNear ??= []);
    let n = 0;
    for (let i = 0; i < near.length && n < 8; i++) {
      const f = near[i];
      if (f.live || (f.polAt ?? 0) > this.t) continue;
      pos.setXYZ(n++, f.x, (f.y ?? 0) + 0.55 + Math.sin(this.t * 5 + f.x) * 0.03, f.z);
    }
    for (let i = n; i < 8; i++) pos.setY(i, -999);
    pos.needsUpdate = true;
    this.glintMat.opacity = 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(this.t * 6));
  }

  _puff(x, y, z, hex) {
    this.puffMat.color.setHex(hex);
    const k = 6;
    for (let j = 0; j < k; j++) {
      const i = this.puffI++ % 16, a = this.rand() * 6.283, sp = 0.25 + this.rand() * 0.45;
      this.puffP[i * 3] = x; this.puffP[i * 3 + 1] = y; this.puffP[i * 3 + 2] = z;
      this.puffV[i * 3] = Math.cos(a) * sp; this.puffV[i * 3 + 1] = 0.4 + this.rand() * 0.5; this.puffV[i * 3 + 2] = Math.sin(a) * sp;
      this.puffL[i] = 0.7;
    }
  }
  _puffs(dt) {
    let any = false;
    for (let i = 0; i < 16; i++) {
      if (this.puffL[i] <= 0) continue; any = true;
      this.puffL[i] -= dt; this.puffV[i * 3 + 1] -= 1.2 * dt;
      this.puffP[i * 3] += this.puffV[i * 3] * dt; this.puffP[i * 3 + 1] += this.puffV[i * 3 + 1] * dt; this.puffP[i * 3 + 2] += this.puffV[i * 3 + 2] * dt;
      if (this.puffL[i] <= 0) { this.puffL[i] = 0; this.puffP[i * 3 + 1] = -999; }
    }
    if (any || this._puffOn) this.puffPts.geometry.attributes.position.needsUpdate = true;
    this._puffOn = any;
  }

  dispose() {
    for (const r of this.live) this._finish(r);
    for (const s of this.pool) { this.scene.remove(s.root); s.mat.dispose(); }
    for (const c of this.critters) { this.scene.remove(c.root); c.mat?.dispose(); c.bodyMat?.dispose(); }
    for (const b of this.bees) this.scene.remove(b.root);
    this._beeMat?.dispose();
    this.scene.remove(this.sPts); this.sPts.geometry.dispose(); this.sMat.dispose();
    this.scene.remove(this.glint); this.glint.geometry.dispose(); this.glintMat.dispose();
    this.scene.remove(this.puffPts); this.puffPts.geometry.dispose(); this.puffMat.dispose();
    for (const g of [this.geo.stem, this.geo.centre, this.geo.petal, this.wingGeo, this.bodyGeo]) g.dispose();
  }
}
