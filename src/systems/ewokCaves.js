// =====================================================================
//  White Ewok Mountain Caves — 8 caves (4 west, 4 east), passive White
//  Ewok walk-out + friendly wave, gem-studded walkable tunnels, and
//  20-pearl treasure chests persisted in save state.
// =====================================================================
import * as THREE from 'three';
import {
  TUNNEL_LEN, TUNNEL_HALF_W, CHEST_DEPTH, CAVE_REWARD_PEARLS,
  caveLocal, caveWorld, caveContaining, caveDeckAt,
} from '../world/ewokCaveSpots.js';
import { loadEwokCaveAsset, instantiateEwokCave } from '../world/ewokCaveModel.js';
import { clampPearls } from './market.js';
import { clamp, damp, dampAngle } from '../util/rng.js';

const EWOK_TRIGGER_DIST = 15.0;   // walk out when octopus comes within 15 m
const EWOK_RETURN_DIST  = 27.0;   // calmly return inside when octopus leaves far away
const EWOK_INSIDE_Z     = -2.1;   // starting local Z just inside the cave mouth
const EWOK_OUTSIDE_Z    =  4.4;   // target local Z outside the entrance
const EWOK_OUTSIDE_X    =  0.85;  // slightly to one side so player can walk straight in
const EWOK_WALK_SPEED   =  2.2;
const CHEST_AUTO_DIST   =  2.15;
const CHEST_PROMPT_DIST =  3.3;

export class EwokCaves {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group();
    this.root.name = 'ewok_caves_root';
    game.scene.add(this.root);

    this.caves = [];       // runtime entries matching world.ewokCaves
    this.opened = new Set();
    this.sparkles = [];
    this._sparkleGeo = new THREE.OctahedronGeometry(0.11, 0);
    this._sparkleMatA = new THREE.MeshBasicMaterial({ color: 0xfaf7ff });
    this._sparkleMatB = new THREE.MeshBasicMaterial({ color: 0xf7d060 });

    // Interior lighting uses warm lantern-lit toon emissive bounce (no PointLights).

    this._asset = null;
    this._disposed = false;
    this._init();
  }

  _init() {
    const specs = this.game.world?.ewokCaves || [];
    this.caves = specs.map((spec) => ({
      ...spec,
      chestWorld: caveWorld(spec, CHEST_DEPTH, 0),
      inst: null,
      // Ewok state: 'inside' | 'walking_out' | 'outside' | 'walking_in'
      ewokState: 'inside',
      ewokLocalX: 0,
      ewokLocalZ: EWOK_INSIDE_Z,
      ewokYaw: 0,
      walkPhase: 0,
      idlePhase: Math.random() * Math.PI * 2,
      // Chest lid animation (0 = closed, 1 = open)
      lidOpen: this.opened.has(spec.id) ? 1 : 0,
    }));

    loadEwokCaveAsset().then((asset) => {
      if (this._disposed || !asset) return;
      this._asset = asset;
      for (const c of this.caves) {
        const inst = instantiateEwokCave(asset);
        inst.caveGroup.position.set(c.x, c.floorY, c.z);
        inst.caveGroup.rotation.y = c.rot;
        this._seatEwok(c, inst.ewokGroup);
        inst.chestLid.rotation.x = -1.08 * c.lidOpen;
        this.root.add(inst.caveGroup);
        c.inst = inst;
      }
    });
  }

  /** Restore opened chest IDs from save state. */
  loadOpened(ids) {
    this.opened.clear();
    if (Array.isArray(ids)) {
      for (const id of ids) {
        if (typeof id === 'string') this.opened.add(id);
      }
    }
    for (const c of this.caves) {
      c.lidOpen = this.opened.has(c.id) ? 1 : 0;
      if (c.inst) c.inst.chestLid.rotation.x = -1.08 * c.lidOpen;
    }
  }

  toJSON() {
    return [...this.opened];
  }

  /** Floor height override for octopus.js when walking into/inside a cave tunnel. */
  deckAt(x, z) {
    const w = this.game.world;
    return caveDeckAt(this.caves, x, z, w ? (px, pz) => w.heightAt(px, pz) : null);
  }

  /** Return the cave if (x, z) is inside its walkable tunnel, else null. */
  inside(x, z) {
    return caveContaining(this.caves, x, z, 0.2, TUNNEL_HALF_W + 0.25);
  }

  /** World height under the Ewok, as a local Y on the cave group. */
  _ewokLocalY(c) {
    const p = caveWorld(c, -c.ewokLocalZ, -c.ewokLocalX);
    const deck = this.deckAt(p.x, p.z);
    const gy = deck != null ? deck : this.game.world.heightAt(p.x, p.z);
    return gy - c.floorY;
  }

  _seatEwok(c, ewokGroup) {
    if (!ewokGroup) return;
    ewokGroup.position.set(c.ewokLocalX, this._ewokLocalY(c), c.ewokLocalZ);
  }

  /** Return an unopened cave chest within `range` metres of (x, z), or null. */
  nearChest(x, z, range = CHEST_PROMPT_DIST) {
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      if (this.opened.has(c.id)) continue;
      const d = Math.hypot(x - c.chestWorld.x, z - c.chestWorld.z);
      if (d <= range) return c;
    }
    return null;
  }

  /** Try opening a nearby chest (called on walk-up or pressing E). */
  tryOpenChest(o, range = CHEST_PROMPT_DIST) {
    if (!o?.alive) return false;
    const here = this.inside(o.x, o.z);
    if (!here) return false;
    const c = this.nearChest(o.x, o.z, range);
    if (!c || c.id !== here.id) return false;
    this.opened.add(c.id);
    const g = this.game;
    g.pearls = clampPearls((g.pearls || 0) + CAVE_REWARD_PEARLS);
    g.playHud?.pop?.('+' + CAVE_REWARD_PEARLS + ' Pearls');
    g.playHud?.toast?.('White Ewok Cave Chest: +' + CAVE_REWARD_PEARLS + ' Pearls!', 'note');
    g.audio?.pearlPickup?.(g.runTime);
    o.scoopToward?.(c.chestWorld.x, c.floorY + 0.7, c.chestWorld.z);
    this._spawnSparkles(c.chestWorld.x, c.floorY + 0.85, c.chestWorld.z);
    g.saveSoon?.('ewok_cave');
    return true;
  }

  _spawnSparkles(x, y, z) {
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(this._sparkleGeo, i % 2 === 0 ? this._sparkleMatA : this._sparkleMatB);
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 0.7 + Math.random() * 1.4;
      m.position.set(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4);
      this.root.add(m);
      this.sparkles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 1.6 + Math.random() * 1.6,
        vz: Math.sin(ang) * spd,
        age: 0,
        life: 0.9 + Math.random() * 0.5,
      });
    }
  }

  /**
   * Keep the third-person camera cleanly inside the arched cave tunnel when the
   * octopus is inside a cave, preventing clipping behind mountain rock walls.
   */
  cameraClamp(o, want, k = 1) {
    const c = this.inside(o.x, o.z);
    if (!c) return null;
    // Transform desired camera position into cave-local (depth, lat)
    const loc = caveLocal(c, want.x, want.z);
    const oLoc = caveLocal(c, o.x, o.z);
    // Keep camera closer when deep inside tunnel so the walls and gems frame nicely
    let d = clamp(loc.depth, -3.5, TUNNEL_LEN - 0.85);
    let l = clamp(loc.lat, -1.25, 1.25);
    // Ensure camera stays within ~3.8 m of the octopus along the tunnel so it never clips through the entrance arch
    if (oLoc.depth > 1.0) {
      d = clamp(d, oLoc.depth - 3.9, oLoc.depth + 3.9);
      d = clamp(d, 0.2, TUNNEL_LEN - 0.85);
    }
    const w = caveWorld(c, d, l);
    want.x = w.x;
    want.z = w.z;
    want.y = clamp(want.y, c.floorY + 0.55 * k, c.floorY + 2.35);
    return c.floorY;
  }

  update(dt, o) {
    if (!o) return;



    // 2. Update each cave's passive White Ewok and chest lid
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const distToMouth = Math.hypot(o.x - c.x, o.z - c.z);
      if (c.inst?.caveGroup) {
        const show = distToMouth < 350;
        c.inst.caveGroup.visible = show;
        if (!show) continue;
      }

      // State transitions
      if (c.ewokState === 'inside' && distToMouth <= EWOK_TRIGGER_DIST) {
        c.ewokState = 'walking_out';
      } else if ((c.ewokState === 'outside' || c.ewokState === 'walking_out') && distToMouth >= EWOK_RETURN_DIST) {
        c.ewokState = 'walking_in';
      } else if (c.ewokState === 'walking_in' && distToMouth <= EWOK_TRIGGER_DIST) {
        c.ewokState = 'walking_out';
      }

      // Movement & pose
      let walking = false;
      if (c.ewokState === 'walking_out') {
        const dx = EWOK_OUTSIDE_X - c.ewokLocalX;
        const dz = EWOK_OUTSIDE_Z - c.ewokLocalZ;
        const rem = Math.hypot(dx, dz);
        const step = EWOK_WALK_SPEED * dt;
        if (rem <= step + 0.04) {
          c.ewokLocalX = EWOK_OUTSIDE_X;
          c.ewokLocalZ = EWOK_OUTSIDE_Z;
          c.ewokState = 'outside';
        } else {
          c.ewokLocalX += (dx / rem) * step;
          c.ewokLocalZ += (dz / rem) * step;
          c.ewokYaw = dampAngle(c.ewokYaw, Math.atan2(dx, dz), 9, dt);
          walking = true;
        }
      } else if (c.ewokState === 'walking_in') {
        const dx = 0 - c.ewokLocalX;
        const dz = EWOK_INSIDE_Z - c.ewokLocalZ;
        const rem = Math.hypot(dx, dz);
        const step = EWOK_WALK_SPEED * dt;
        if (rem <= step + 0.04) {
          c.ewokLocalX = 0;
          c.ewokLocalZ = EWOK_INSIDE_Z;
          c.ewokYaw = 0;
          c.ewokState = 'inside';
        } else {
          c.ewokLocalX += (dx / rem) * step;
          c.ewokLocalZ += (dz / rem) * step;
          c.ewokYaw = dampAngle(c.ewokYaw, Math.atan2(dx, dz), 9, dt);
          walking = true;
        }
      } else if (c.ewokState === 'outside') {
        // Face the octopus warmly in cave-local coordinates
        const oLoc = caveLocal(c, o.x, o.z);
        // Cave-local +Z is outward (-depth), cave-local +X is -lat (since rot = +pi/2 maps +X to -Z)
        const oxLocal = -oLoc.lat;
        const ozLocal = -oLoc.depth;
        const wantYaw = Math.atan2(oxLocal - c.ewokLocalX, ozLocal - c.ewokLocalZ);
        c.ewokYaw = dampAngle(c.ewokYaw, wantYaw, 6, dt);
      }

      if (walking) c.walkPhase += dt * 9.5;
      c.idlePhase += dt * 2.8;

      if (c.inst) {
        const { ewokGroup, chestLid, parts } = c.inst;
        ewokGroup.position.set(c.ewokLocalX, this._ewokLocalY(c), c.ewokLocalZ);
        ewokGroup.rotation.y = c.ewokYaw;

        if (walking) {
          // Cute bouncy waddle walk cycle
          const s = Math.sin(c.walkPhase);
          const bounce = Math.abs(s) * 0.055;
          parts.legL.rotation.x = s * 0.52;
          parts.legR.rotation.x = -s * 0.52;
          parts.armL.rotation.x = -s * 0.42;
          parts.armR.rotation.x = s * 0.42;
          parts.armL.rotation.z = 0;
          parts.armR.rotation.z = 0;
          parts.body.position.y = parts.bodyY + bounce;
          parts.head.position.y = parts.headY + bounce;
          parts.armL.position.y = parts.armLY + bounce;
          parts.armR.position.y = parts.armRY + bounce;
          ewokGroup.rotation.z = s * 0.09;
          parts.head.rotation.z = -s * 0.06;
        } else {
          // Friendly idle bob + waving hand when outside!
          const bob = Math.sin(c.idlePhase) * 0.025;
          parts.legL.rotation.x = damp(parts.legL.rotation.x, 0, 10, dt);
          parts.legR.rotation.x = damp(parts.legR.rotation.x, 0, 10, dt);
          parts.armR.rotation.x = damp(parts.armR.rotation.x, 0, 10, dt);
          parts.armR.rotation.z = damp(parts.armR.rotation.z, 0, 10, dt);
          ewokGroup.rotation.z = damp(ewokGroup.rotation.z, 0, 10, dt);
          parts.body.position.y = parts.bodyY + bob;
          parts.head.position.y = parts.headY + bob;
          parts.armL.position.y = parts.armLY + bob;
          parts.armR.position.y = parts.armRY + bob;
          if (c.ewokState === 'outside' && distToMouth < 18) {
            const wave = Math.sin(c.idlePhase * 2.4) * 0.28;
            parts.armL.rotation.z = damp(parts.armL.rotation.z, 1.55 + wave, 9, dt);
            parts.armL.rotation.x = damp(parts.armL.rotation.x, -0.15, 9, dt);
            parts.head.rotation.z = damp(parts.head.rotation.z, Math.sin(c.idlePhase * 1.2) * 0.08, 6, dt);
          } else {
            parts.armL.rotation.z = damp(parts.armL.rotation.z, 0, 8, dt);
            parts.armL.rotation.x = damp(parts.armL.rotation.x, 0, 8, dt);
            parts.head.rotation.z = damp(parts.head.rotation.z, 0, 8, dt);
          }
        }

        // Smooth chest lid pop-open animation
        const wantOpen = this.opened.has(c.id) ? 1 : 0;
        if (Math.abs(c.lidOpen - wantOpen) > 0.002) {
          c.lidOpen = damp(c.lidOpen, wantOpen, 7, dt);
          chestLid.rotation.x = -1.08 * c.lidOpen;
        }
      }

      // Auto-open chest when octopus walks right up to it
      if (!this.opened.has(c.id)) {
        const cd = Math.hypot(o.x - c.chestWorld.x, o.z - c.chestWorld.z);
        if (cd <= CHEST_AUTO_DIST) {
          this.tryOpenChest(o, CHEST_AUTO_DIST + 0.2);
        }
      }
    }

    // 3. Update pearl sparkle particles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sp = this.sparkles[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.root.remove(sp.mesh);
        this.sparkles.splice(i, 1);
        continue;
      }
      sp.vy -= 2.4 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.rotation.y += 5 * dt;
      const s = 1 - sp.age / sp.life;
      sp.mesh.scale.setScalar(Math.max(0.01, s));
    }
  }

  dispose() {
    this._disposed = true;
    for (const sp of this.sparkles) this.root.remove(sp.mesh);
    this.sparkles.length = 0;
    this._sparkleGeo.dispose();
    this._sparkleMatA.dispose();
    this._sparkleMatB.dispose();
    this.game.scene.remove(this.root);
  }
}
