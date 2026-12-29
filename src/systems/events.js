// Gentle world events. Scheduling is pure; the view is a small pooled scene.
import * as THREE from 'three';
import { blenderExtra } from '../world/extrasModel.js';
import { CONFIG } from '../config.js';
import { BAND, isDryWasteland } from '../world/bands.js';

export const EVENT_IDS = ['lowtide', 'bloom', 'meteors'];
const SET = new Set(EVENT_IDS);

export function emptyEvents() {
  return { seen: [] };
}

export function cleanEvents(raw) {
  const e = emptyEvents();
  const src = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.seen) ? raw.seen : []);
  for (const id of src) {
    if (typeof id === 'string' && SET.has(id) && !e.seen.includes(id)) e.seen.push(id);
  }
  return e;
}

export function dayIndex(abs, dayLength = CONFIG.env.dayLength) {
  const d = dayLength > 0 ? dayLength : 720;
  return Math.max(0, Math.floor((abs || 0) / d));
}

/** which scheduled event belongs to this in-game day, or null on a quiet day */
export function scheduledEvent(seed, day) {
  if (day < 1) return null;
  let h = ((seed >>> 0) ^ Math.imul(day + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  if ((h % 5) === 0) return null;
  return EVENT_IDS[h % 3];
}

/** the event may show only in its band, time and tide */
export function conditionsOk(id, ctx) {
  if (!SET.has(id) || !ctx) return false;
  const band = ctx.band;
  const night = ctx.night || 0;
  const tide = ctx.tide ?? 0;
  if (id === 'lowtide') return band === BAND.shore && tide <= -0.4;
  if (id === 'bloom') return band === BAND.sea && night >= 0.55;
  if (id === 'meteors') return band === BAND.outback && night >= 0.55;
  return false;
}

export function noteSeen(state, id) {
  const e = cleanEvents(state);
  if (SET.has(id) && !e.seen.includes(id)) e.seen.push(id);
  return e;
}

const _v = new THREE.Vector3();

export class WorldEvents {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'events';
    scene.add(this.root);
    this.forced = null;
    this.active = null;
    this.pools = [];
    this.star = null;
    this.taken = new Set();
    this.seenFlash = '';
    this._build();
  }

  _build() {
    const poolMat = new THREE.MeshBasicMaterial({ color: 0x7ec8e3, transparent: true, opacity: 0.45, depthWrite: false });
    const disc = new THREE.CircleGeometry(1.1, 10);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(disc, poolMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.userData.kind = 'pool';
      this.root.add(m);
      this.pools.push(m);
    }
    const glowMat = new THREE.PointsMaterial({
      color: 0x9dffd8, size: 7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const n = 48;
    const pos = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.bloom = new THREE.Points(g, glowMat);
    this.bloom.frustumCulled = false;
    this.bloom.visible = false;
    this.root.add(this.bloom);
    this.bloomN = n;
    this.streaks = [];
    const sMat = new THREE.MeshBasicMaterial({ color: 0xfff4d2, transparent: true, opacity: 0.0, depthWrite: false });
    const sGeo = new THREE.PlaneGeometry(0.08, 1.4);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(sGeo, sMat.clone());
      m.visible = false;
      m.userData.ph = i / 8;
      this.root.add(m);
      this.streaks.push(m);
    }
    const pebble = new THREE.Mesh(blenderExtra('star_pebble') ?? new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff6c8 }));
    pebble.visible = false;
    pebble.userData.kind = 'starpebble';
    this.star = pebble;
    this.root.add(pebble);
    this._disc = disc;
  }

  dispose() {
    this.root.traverse((o) => { o.geometry?.dispose?.(); if (o.material?.dispose && !o.material.userData?.shared) o.material.dispose?.(); });
    this.scene.remove(this.root);
  }

  force(id) { this.forced = SET.has(id) ? id : null; this.active = this.forced; }

  /** id that should be running now (forced wins) */
  current(world, env, x, z) {
    if (this.forced) return this.forced;
    if (!world || !env) return null;
    const day = dayIndex(env.abs);
    const id = scheduledEvent(world.seed, day);
    if (!id) return null;
    const band = world.bandAt?.(x, z);
    if (!conditionsOk(id, { band, night: world.night || env.night || 0, tide: env.tide })) return null;
    return id;
  }

  update(dt, game) {
    const w = game.world, env = game.env, o = game.octopus;
    if (!w || !o) return;
    const id = this.current(w, env, o.x, o.z);
    this.active = id;
    for (const p of this.pools) p.visible = false;
    this.bloom.visible = false;
    for (const s of this.streaks) s.visible = false;
    if (this.star && !this.star.userData.got) this.star.visible = false;
    if (!id) return;
    if (id === 'lowtide') this._pools(w, o);
    else if (id === 'bloom') this._bloom(dt, o, w);
    else if (id === 'meteors') this._meteors(dt, o, w);
  }

  _pools(world, o) {
    const spots = this._poolSpots(world, o.x, o.z);
    for (let i = 0; i < this.pools.length; i++) {
      const s = spots[i];
      const m = this.pools[i];
      if (!s || this.taken.has(i)) { m.visible = false; m.userData.find = null; continue; }
      m.visible = true;
      m.position.set(s.x, world.heightAt(s.x, s.z) + 0.04, s.z);
      m.userData.find = s.find;
    }
  }

  _poolSpots(world, x, z) {
    const out = [];
    const seed = world.seed >>> 0;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + (seed % 17) * 0.01;
      const rad = i === 0 ? 0.7 : 3.2 + i * 1.4;
      const px = x + Math.cos(a) * rad;
      const pz = z + Math.sin(a) * rad;
      if (world.bandAt(px, pz) !== BAND.shore || isDryWasteland(world, px, pz)) { out.push(null); continue; }
      const finds = ['shell', 'pearl', 'rare'];
      out.push({ x: px, z: pz, find: finds[i % 3] });
    }
    return out;
  }

  /** stand in a pool to collect its find. Returns the find id or null. */
  collectPool(x, z) {
    if (this.active !== 'lowtide') return null;
    for (let i = 0; i < this.pools.length; i++) {
      const m = this.pools[i];
      if (!m.visible || this.taken.has(i)) continue;
      if (Math.hypot(m.position.x - x, m.position.z - z) < 1.35) {
        const find = m.userData.find;
        this.taken.add(i);
        m.visible = false;
        m.userData.find = null;
        return find;
      }
    }
    return null;
  }

  _bloom(dt, o, world) {
    this.bloom.visible = true;
    this.bloom.material.opacity = 0.35 + 0.4 * (world.night || 0.7);
    const pos = this.bloom.geometry.attributes.position.array;
    const t = (this._bt = (this._bt || 0) + dt);
    for (let i = 0; i < this.bloomN; i++) {
      const a = t * 0.3 + i;
      const r = 2 + (i % 9) * 1.1;
      pos[i * 3] = o.x + Math.cos(a) * r;
      pos[i * 3 + 1] = (world.seaLevel || 0) - 0.4 - (i % 5) * 0.15;
      pos[i * 3 + 2] = o.z + Math.sin(a * 0.9) * r;
    }
    this.bloom.geometry.attributes.position.needsUpdate = true;
  }

  _meteors(dt, o, world) {
    const t = (this._mt = (this._mt || 0) + dt);
    for (let i = 0; i < this.streaks.length; i++) {
      const s = this.streaks[i];
      const u = (t * 0.15 + s.userData.ph) % 1;
      s.visible = u < 0.85;
      s.material.opacity = (1 - u) * 0.85;
      const x = o.x - 18 + (i % 4) * 9 + Math.sin(i) * 4;
      const z = o.z - 10 + Math.floor(i / 4) * 8;
      const y = 28 - u * 26;
      s.position.set(x, Math.max(world.heightAt(x, z) + 1, y), z);
      s.lookAt(_v.set(x + 2, y - 4, z + 1));
    }
    if (this.star && !this.star.userData.got) {
      if (!this.star.userData.placed) {
        this.star.userData.placed = true;
        this.star.userData.x = o.x + 3.2;
        this.star.userData.z = o.z + 1.4;
      }
      const x = this.star.userData.x, z = this.star.userData.z;
      this.star.visible = true;
      this.star.position.set(x, world.heightAt(x, z) + 0.12, z);
    }
  }

  takeStar(x, z) {
    if (!this.star?.visible || this.star.userData.got) return false;
    if (Math.hypot(this.star.position.x - x, this.star.position.z - z) > 1.4) return false;
    this.star.userData.got = true;
    this.star.visible = false;
    return true;
  }
}
