// =====================================================================
//  Cars - a hazard on the streets of the suburbs and town.
//  They drive the road grid and turn at intersections. Unlike every predator
//  they do NOT care that the octopus is camouflaged (a car can't be fooled:
//  it simply isn't looking), so there's an audio warning instead: engine
//  noise that swells as one approaches, and a horn if it is bearing down on you.
// =====================================================================
import * as THREE from 'three';
import { toonMat } from '../world/toon.js';
import { CONFIG } from '../config.js';
import { PROP_GEO, CAR_SCALE } from '../world/props.js';

export class CarManager {
  constructor(world, scene) {
    this.world = world; this.scene = scene; this.cars = [];
    this.geo = PROP_GEO.parkedcar();
    const want = Math.round((CONFIG.predators.cars ?? 0) * world.areaScale);
    const rnd = world.rnd;
    for (let i = 0, made = 0; i < want * 60 && made < want; i++) {
      const s = world._spotB(['suburb', 'town'], { tries: 20, minW: 0.5, notRoad: false, maxSlope: 0.5 });
      if (!s || Math.hypot(s.x - world.start.x, s.z - world.start.z) < 70) continue;
      const c = this.snapToRoad(s.x, s.z, rnd() < 0.5);
      if (!c) continue;
      const mid = world.roadCenter(c.x, c.z, c.alongX);
      if (!world.isRoad(mid.x, mid.z)) continue;
      this.cars.push(this.make(c, rnd));
      made++;
    }
    this.spaceSpawns();
  }
  lineP(x, z) { const w = this.world.biomeWeights(x, z); return w[1] > 0.4 ? 64 : 92; }    // town / suburb grid spacing
  snapToRoad(x, z, alongX) {
    const w = this.world, P = this.lineP(x, z);
    if (alongX) { const k = Math.round((z - w.roadOff.z) / P); return { x, z: w.roadOff.z + k * P, alongX: true }; }
    const k = Math.round((x - w.roadOff.x) / P); return { x: w.roadOff.x + k * P, z, alongX: false };
  }
  make(c, rnd) {
    const mat = toonMat({ vertexColors: true, roughness: 0.55, metalness: 0.2 });
    const hue = rnd();
    const grey = (hue * 7) % 1 < 0.3;
    mat.color.setHSL(hue, grey ? 0.05 : 0.62, grey ? 0.62 : 0.5);
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.castShadow = CONFIG.graphics.shadows;
    this.scene.add(mesh);
    const dir = rnd() < 0.5 ? 1 : -1;
    const car = { mesh, x: c.x, z: c.z, alongX: c.alongX, dir, speed: 7 + rnd() * 4, hornT: 0, hitCool: 0, heading: 0, lane: 1.9, turnCool: 0, flips: 0 };
    this.seatOnRoad(car);
    this.place(car);
    return car;
  }
  /** true when the centre line still has road `dist` metres along `dir` (no extra rng). */
  roadAhead(c, dir, dist = 12) {
    const w = this.world;
    const ax = c.alongX ? c.x + dir * dist : c.x;
    const az = c.alongX ? c.z : c.z + dir * dist;
    const look = w.roadCenter(ax, az, c.alongX);
    return w.isRoad(look.x, look.z);
  }
  /** point the car down a stretch that actually continues. Same random draws as before. */
  seatOnRoad(car) {
    if (this.roadAhead(car, car.dir, 12)) return;
    if (this.roadAhead(car, -car.dir, 12)) { car.dir = -car.dir; return; }
    for (const d of [car.dir, -car.dir]) {
      for (let s = 4; s <= 48; s += 4) {
        const x = car.alongX ? car.x + d * s : car.x;
        const z = car.alongX ? car.z : car.z + d * s;
        const mid = this.world.roadCenter(x, z, car.alongX);
        if (!this.world.isRoad(mid.x, mid.z)) continue;
        car.x = mid.x; car.z = mid.z; car.dir = d;
        if (this.roadAhead(car, d, 12)) return;
      }
    }
  }
  /** drop a later car that spawned on top of an earlier one. No random draws. */
  spaceSpawns() {
    const kept = [];
    for (const c of this.cars) {
      if (kept.some((o) => Math.hypot(o.px - c.px, o.pz - c.pz) < 18)) {
        this.scene.remove(c.mesh);
        c.mesh.material.dispose();
        continue;
      }
      kept.push(c);
    }
    this.cars = kept;
  }
  /** turn onto the crossing street, or slide back to the centre line. */
  steerOnto(c) {
    const w = this.world;
    const P = this.lineP(c.x, c.z);
    const tryAxis = (alongX, x, z) => {
      const mid = w.roadCenter(x, z, alongX);
      if (!w.isRoad(mid.x, mid.z)) return false;
      const trial = { x: mid.x, z: mid.z, alongX };
      const d = this.roadAhead(trial, 1, 12) ? 1 : (this.roadAhead(trial, -1, 12) ? -1 : 0);
      if (!d) return false;
      c.x = mid.x; c.z = mid.z; c.alongX = alongX; c.dir = d;
      return true;
    };
    if (c.alongX) {
      const off = w.roadOff.x;
      const lineAt = off + Math.round((c.x - off) / P) * P;
      if (tryAxis(false, lineAt, c.z)) return true;
    } else {
      const off = w.roadOff.z;
      const lineAt = off + Math.round((c.z - off) / P) * P;
      if (tryAxis(true, c.x, lineAt)) return true;
    }
    const back = w.roadCenter(c.x, c.z, c.alongX);
    if (w.isRoad(back.x, back.z)) {
      if (c.alongX) c.z = back.z; else c.x = back.x;
      c.speed = Math.max(4, c.speed * 0.85);
      return true;
    }
    return false;
  }
  /** ease off when the car ahead is close, so two bodies never share a lane. */
  keepApart(c) {
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    for (const o of this.cars) {
      if (o === c || o.alongX !== c.alongX) continue;
      const dx = o.px - c.px, dz = o.pz - c.pz;
      const d = Math.hypot(dx, dz);
      if (d >= 6.6 || d < 0.05) continue;
      if (dx * fx + dz * fz <= 0) continue;
      const back = (6.6 - d) * 0.65;
      if (c.alongX) c.x -= c.dir * back; else c.z -= c.dir * back;
      c.speed = Math.min(c.speed, Math.max(3.5, o.speed * 0.9));
      this.place(c);
    }
    for (const o of this.cars) {
      if (o === c || o.alongX === c.alongX) continue;
      const dx = o.px - c.px, dz = o.pz - c.pz;
      const d = Math.hypot(dx, dz);
      if (d >= 3.4 || d < 0.05) continue;
      const push = (3.4 - d) * 0.55;
      if (c.alongX) c.x -= c.dir * push; else c.z -= c.dir * push;
      this.place(c);
    }
  }
  place(car) {
    const w = this.world;
    const cpos = w.roadCenter(car.x, car.z, car.alongX);
    const ahead = w.roadCenter(car.alongX ? car.x + car.dir : car.x, car.alongX ? car.z : car.z + car.dir, car.alongX);
    let tx = ahead.x - cpos.x, tz = ahead.z - cpos.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const heading = Math.atan2(tx, tz);
    // drive on the left: offset to the left of the way the car is facing
    car.px = cpos.x + Math.cos(heading) * car.lane;
    car.pz = cpos.z - Math.sin(heading) * car.lane;
    car.heading = heading;
    car.mesh.position.set(car.px, w.heightAt(car.px, car.pz), car.pz);
    car.mesh.rotation.y = car.heading;
  }
  update(dt, player) {
    const w = this.world;
    let nearest = null, nd = 1e9, warn = false;
    for (const c of this.cars) {
      const d = Math.hypot(c.px - player.x, c.pz - player.z);
      c.mesh.visible = d < CONFIG.graphics.fogFar + 40;
      if (d > 230) continue;
      c.hitCool = Math.max(0, c.hitCool - dt);
      c.turnCool = Math.max(0, (c.turnCool || 0) - dt);
      // drive: look ahead, turn at intersections, u-turn only when the reverse is actually road
      const step = c.speed * dt * c.dir;
      const nx = c.alongX ? c.x + step : c.x, nz = c.alongX ? c.z : c.z + step;
      const ax = c.alongX ? c.x + c.dir * 9 : c.x, az = c.alongX ? c.z : c.z + c.dir * 9;
      const look = w.roadCenter(ax, az, c.alongX);
      if (!w.isRoad(look.x, look.z)) {
        if (c.turnCool <= 0) {
          const prev = c.dir;
          if (this.roadAhead(c, -c.dir, 12)) { c.dir = -c.dir; c.speed = 7 + w.rnd() * 4; }
          else this.steerOnto(c);
          if (c.dir !== prev) c.flips = (c.flips || 0) + 1;
          c.turnCool = 0.85;
        }
      } else {
        const P = this.lineP(c.x, c.z);
        // crossing the centre line of the perpendicular street: maybe turn
        const prev = c.alongX ? c.x : c.z, nxt = c.alongX ? nx : nz;
        const off = c.alongX ? w.roadOff.x : w.roadOff.z;
        const kPrev = Math.floor((prev - off) / P), kNext = Math.floor((nxt - off) / P);
        if (c.turnCool <= 0 && kPrev !== kNext && w.rnd() < 0.4) {
          const kc = Math.max(kPrev, kNext);
          const lineAt = off + kc * P;
          const tx = c.alongX ? lineAt : c.x, tz = c.alongX ? c.z : lineAt;
          const trial = { x: tx, z: tz, alongX: !c.alongX };
          let nd = w.rnd() < 0.5 ? 1 : -1;
          if (!this.roadAhead(trial, nd, 9) && this.roadAhead(trial, -nd, 9)) nd = -nd;
          else if (!this.roadAhead(trial, nd, 9)) nd = 0;
          if (nd) {
            const was = c.dir;
            if (c.alongX) c.x = lineAt; else c.z = lineAt;
            c.alongX = !c.alongX; c.dir = nd;
            if (c.dir !== was) c.flips = (c.flips || 0) + 1;
            c.turnCool = 0.85;
          } else { c.x = nx; c.z = nz; }
        } else { c.x = nx; c.z = nz; }
      }
      this.place(c);
      this.keepApart(c);
      // collision / warning
      if (d < nd) { nd = d; nearest = c; }
      if (player.alive && !player.tunnel) {
        const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
        const rx = player.x - c.px, rz = player.z - c.pz;
        const along = rx * fx + rz * fz, lat = rx * fz - rz * fx;
        if (Math.abs(along) < 2.5 * CAR_SCALE && Math.abs(lat) < 1.0 * CAR_SCALE + 0.3 && c.hitCool <= 0) {
          c.hitCool = 1.6;
          player.damage(CONFIG.abilities.carDamage, 'car', { ignoreCamo: true });
          // knocked clear of the road
          const sgn = lat >= 0 ? 1 : -1;
          const kx = fz * sgn, kz = -fx * sgn;
          const r = w.resolve(player.x + kx * 3.6, player.z + kz * 3.6, 0.7 * (player.sz ?? 1));
          player.x = r.x; player.z = r.z; player.shake = 1; player.hitByCar = true;
        }
        if (along > 0 && along < 34 && Math.abs(lat) < 3.6 && d < 40) { warn = true; if (c.hornT <= 0) c.hornT = 1.8; }
      }
      c.hornT = Math.max(0, c.hornT - dt);
    }
    return nearest && nd < 90 ? { dist: nd, x: nearest.px, z: nearest.pz, horn: warn && nearest.hornT > 1.6, speed: nearest.speed } : null;
  }
  dispose() { for (const c of this.cars) { this.scene.remove(c.mesh); c.mesh.material.dispose(); } this.geo.dispose(); this.cars = []; }
}
