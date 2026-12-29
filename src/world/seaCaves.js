// =====================================================================
//  Sea Crystal Caves runtime system:
//  - Exterior rocky arch mouths are sculpted into landscape.glb (always present).
//  - Interior grotto is built lazily on approach (< 72 m) and removed when far (> 92 m).
//  - Once past the tunnel bend (zero sightline to outside), hides outdoor terrain,
//    mountains, trees, clouds, rain and distant props; restores cleanly on exit.
//  - Smooth floor/water/camera queries + special Crystal rewards (pearls can't buy).
// =====================================================================
import * as THREE from 'three';
import {
  SEA_CAVE_SPECS, GROTTO_CENTER, GROTTO_RX, GROTTO_RZ, TUNNEL_HALF_W, TUNNEL_END_S,
  seaCavePlinthWorld, seaCaveLocal, seaCaveWorld, inspectSeaCave, seaCaveDeckAt,
} from './seaCaveSpots.js';
import { loadSeaCaveAsset, instantiateSeaCave } from './seaCaveModel.js';
import { clamp } from '../util/rng.js';

const LOAD_DIST    = 72.0;   // build interior lazily within 72 m
const UNLOAD_DIST  = 92.0;   // remove interior once > 92 m away
const CLAIM_AUTO_R = 2.4;
const CLAIM_ASK_R  = 3.6;

export class SeaCaves {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group();
    this.root.name = 'sea_caves_root';
    game.scene.add(this.root);

    this.claimed = new Set();
    this.caves = SEA_CAVE_SPECS.map((spec) => ({
      ...spec,
      plinthWorld: seaCavePlinthWorld(spec),
      inst: null,
      loading: false,
    }));

    this._asset = null;
    this._disposed = false;
    this._time = 0;

    // Outdoor visibility occlusion state (active when player is past the tunnel bend)
    this._outdoorHidden = false;
    this._savedVis = new Map();
    this._savedBg = null;
    this._savedFogColor = null;
    this._savedFogNear = null;
    this._savedFogFar = null;
    this._caveBg = new THREE.Color(0x071b28);

    // Subtle cosmetic crystal glint orbiting the octopus when Crystal Charm is equipped
    this._charmGeo = new THREE.OctahedronGeometry(0.14, 0);
    this._charmMat = new THREE.MeshBasicMaterial({ color: 0x8ef3ff });
    this._charmMesh = new THREE.Mesh(this._charmGeo, this._charmMat);
    this._charmMesh.visible = false;
    this.root.add(this._charmMesh);
  }

  /** True when the player is past the cave bend and outdoor world is hidden. */
  get indoor() {
    return this._outdoorHidden;
  }

  /** Restore claimed sea cave IDs from save state. */
  loadClaimed(ids) {
    this.claimed.clear();
    if (Array.isArray(ids)) {
      for (const id of ids) {
        if (typeof id === 'string') this.claimed.add(id);
      }
    }
    for (const c of this.caves) {
      if (c.inst?.rewardMesh) c.inst.rewardMesh.visible = !this.claimed.has(c.id);
    }
  }

  toJSON() {
    return [...this.claimed];
  }

  /** Floor height override for octopus.js when swimming/wading inside a sea cave. */
  deckAt(x, z) {
    const w = this.game.world;
    return seaCaveDeckAt(this.caves, x, z, w ? (px, pz) => w.heightAt(px, pz) : null);
  }

  /** Return { kind: 'sea', y: seaLevel } when inside the submerged tunnel or lagoon. */
  waterAt(x, z) {
    const info = inspectSeaCave(this.caves, x, z);
    if (!info || info.inApproach) return null;
    const sl = this.game.world?.seaLevel ?? 0;
    if (info.floorY < sl - 0.15) return { kind: 'sea', y: sl };
    return null;
  }

  /** Return an unclaimed reward cave within range of (x, z), or null. */
  nearReward(x, z, range = CLAIM_ASK_R) {
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      if (this.claimed.has(c.id)) continue;
      if (Math.hypot(x - c.plinthWorld.x, z - c.plinthWorld.z) <= range) return c;
    }
    return null;
  }

  tryClaimReward(o, range = CLAIM_ASK_R) {
    const c = this.nearReward(o.x, o.z, range);
    if (!c) return false;
    this._claim(c);
    return true;
  }

  _claim(c) {
    if (this.claimed.has(c.id)) return;
    this.claimed.add(c.id);
    if (c.inst?.rewardMesh) c.inst.rewardMesh.visible = false;

    const g = this.game;
    if (c.rewardKind === 'item') {
      if (g.stalls && !g.stalls.owned.includes(c.rewardId)) g.stalls.owned.push(c.rewardId);
      g.hud?.toast?.('Found the Grotto Crystal! Kept safely in your Satchel.');
    } else if (c.rewardKind === 'charm') {
      if (g.stalls) {
        if (!g.stalls.owned.includes(c.rewardId)) g.stalls.owned.push(c.rewardId);
        if (!g.stalls.charm) g.stalls.charm = c.rewardId;
      }
      g.hud?.toast?.('Found the Crystal Charm! Pearls cannot buy this — check your Satchel.');
    }
    g.shimmer?.burst?.('badge');
    g.audio?.badge?.();
    g.saveNow?.();
  }

  _mountInterior(c) {
    if (c.inst || c.loading) return;
    if (this._asset) {
      this._attach(c, this._asset);
      return;
    }
    c.loading = true;
    loadSeaCaveAsset().then((asset) => {
      c.loading = false;
      if (this._disposed || !asset) return;
      this._asset = asset;
      // Only attach if player is still reasonably close
      const o = this.game.octopus;
      if (o && Math.hypot(o.x - c.x, o.z - c.z) <= UNLOAD_DIST) {
        this._attach(c, asset);
      }
    });
  }

  _attach(c, asset) {
    if (c.inst) return;
    const inst = instantiateSeaCave(asset);
    inst.group.position.set(c.x, 0, c.z);
    inst.group.rotation.y = c.rot;
    if (inst.rewardMesh) inst.rewardMesh.visible = !this.claimed.has(c.id);
    this.root.add(inst.group);
    c.inst = inst;
  }

  _unmountInterior(c) {
    if (!c.inst) return;
    this.root.remove(c.inst.group);
    c.inst = null;
  }

  _setOutdoorHidden(hide) {
    if (this._outdoorHidden === hide) return;
    this._outdoorHidden = hide;
    const g = this.game;
    const targets = [
      g.view?.root,
      g.places?.root,
      g.village?.root,
      g.ewokCaves?.root,
      g.reef?.root,
      g.predators?.root,
      g.critters?.root,
      g.flowers?.root,
      g.gather?.root,
      g.rares?.root,
      g.npcs?.root,
      g.cars?.root,
      g.decor?.root,
      g.collect?.root,
      g.sky,
    ].filter(Boolean);

    if (hide) {
      this._savedVis.clear();
      for (const obj of targets) {
        this._savedVis.set(obj, obj.visible);
        obj.visible = false;
      }
      this._savedBg = g.scene.background ? g.scene.background.clone?.() ?? g.scene.background : null;
      g.scene.background = this._caveBg;
      if (g.scene.fog) {
        this._savedFogColor = g.scene.fog.color.clone();
        this._savedFogNear = g.scene.fog.near;
        this._savedFogFar = g.scene.fog.far;
        g.scene.fog.color.copy(this._caveBg);
        g.scene.fog.near = 28;
        g.scene.fog.far = 95;
      }
    } else {
      for (const [obj, wasVis] of this._savedVis.entries()) {
        obj.visible = wasVis;
      }
      this._savedVis.clear();
      if (this._savedBg !== null) g.scene.background = this._savedBg;
      if (g.scene.fog && this._savedFogColor) {
        g.scene.fog.color.copy(this._savedFogColor);
        g.scene.fog.near = this._savedFogNear;
        g.scene.fog.far = this._savedFogFar;
      }
      this._savedBg = null;
      this._savedFogColor = null;
    }
  }

  update(dt, o) {
    if (!o || this._disposed) return;
    this._time += dt;

    // 1) Lazy load / unload interiors based on distance to mouth (or grotto centre)
    let anyLoaded = false;
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const dMouth = Math.hypot(o.x - c.x, o.z - c.z);
      const dPlinth = Math.hypot(o.x - c.plinthWorld.x, o.z - c.plinthWorld.z);
      const d = Math.min(dMouth, dPlinth);
      if (d <= LOAD_DIST) {
        this._mountInterior(c);
      } else if (d >= UNLOAD_DIST && c.inst) {
        this._unmountInterior(c);
      }

      if (c.inst) {
        anyLoaded = true;
        // Bob & spin hovering reward crystal
        if (c.inst.rewardMesh && c.inst.rewardMesh.visible) {
          c.inst.rewardMesh.position.y = c.inst.rewardBaseY + Math.sin(this._time * 2.2) * 0.16;
          c.inst.rewardMesh.rotation.y = this._time * 1.1;
        }
        // Gentle lagoon water breath synced to seaLevel
        if (c.inst.lagoonMesh) {
          const sl = this.game.world?.seaLevel ?? 0;
          c.inst.lagoonMesh.position.y = sl + Math.sin(this._time * 1.4) * 0.025;
        }
      }

      // Auto-claim reward when stepping onto the plinth
      if (!this.claimed.has(c.id) && dPlinth <= CLAIM_AUTO_R) {
        this._claim(c);
      }
    }

    // Scroll caustic wall texture once per frame (shared across loaded caves)
    if (anyLoaded && this._asset?.mats?.causticTex) {
      this._asset.mats.causticTex.offset.x = (this._time * 0.032) % 1;
      this._asset.mats.causticTex.offset.y = (this._time * 0.021 + Math.sin(this._time * 0.5) * 0.015) % 1;
    }

    // 2) Hide outdoor world once past the tunnel bend (zero sightline to outside)
    const info = inspectSeaCave(this.caves, o.x, o.z);
    this._setOutdoorHidden(!!(info && info.pastBend));

    // 3) Cosmetic Crystal Charm glint orbiting the octopus when equipped
    const wearingCrystal = this.game.stalls?.charm === 'crystal_charm';
    this._charmMesh.visible = wearingCrystal;
    if (wearingCrystal) {
      const a = this._time * 2.1;
      const k = o.sz ?? 1;
      this._charmMesh.position.set(
        o.x + Math.cos(a) * 0.85 * k,
        o.y + (0.95 + Math.sin(this._time * 3.1) * 0.14) * k,
        o.z + Math.sin(a) * 0.85 * k,
      );
      this._charmMesh.rotation.y = this._time * 2.4;
      this._charmMesh.rotation.x = 0.4;
      this._charmMesh.scale.setScalar(k);
    }
  }

  /**
   * Keep the camera cleanly inside tunnel walls/ceiling and grotto dome so it never clips behind rock.
   * Returns floorY when active (just like EwokCaves.cameraClamp), or null when outside.
   */
  cameraClamp(o, want, k = 1) {
    const info = inspectSeaCave(this.caves, o.x, o.z);
    if (!info || info.inApproach) return null;
    const c = info.cave;
    const wl = seaCaveLocal(c, want.x, want.z);
    const wInfo = inspectSeaCave([c], want.x, want.z);

    if (info.inGrotto) {
      const rx = GROTTO_RX - 2.0;
      const rz = GROTTO_RZ - 1.8;
      const gdx = wl.lx - GROTTO_CENTER.x;
      const gdz = wl.lz - GROTTO_CENTER.z;
      const gfwd = gdx * GROTTO_CENTER.tx + gdz * GROTTO_CENTER.tz;
      const gside = gdx * GROTTO_CENTER.nx + gdz * GROTTO_CENTER.nz;
      const ell = Math.hypot(gside / rx, gfwd / rz);
      if (ell > 1.0) {
        const nf = gfwd / ell;
        const ns = gside / ell;
        const w = seaCaveWorld(c, GROTTO_CENTER.x + GROTTO_CENTER.tx * nf + GROTTO_CENTER.nx * ns, GROTTO_CENTER.z + GROTTO_CENTER.tz * nf + GROTTO_CENTER.nz * ns);
        want.x = w.x;
        want.z = w.z;
      }
      const maxY = Math.max(2.2, (wInfo?.ceilY ?? info.ceilY) - 0.7);
      want.y = clamp(want.y, info.floorY + 0.6 * k, maxY);
      return info.floorY;
    }

    // Inside tunnel: keep camera laterally inside tunnel corridor and below tunnel roof
    if (info.inTunnel && info.frame) {
      const flare = Math.max(0, Math.min(1, (info.s - (TUNNEL_END_S - 4)) / 6.5));
      const maxLat = TUNNEL_HALF_W - 0.55 + flare * 2.8;
      const wLat = (wl.lx - info.frame.x) * info.frame.nx + (wl.lz - info.frame.z) * info.frame.nz;
      if (Math.abs(wLat) > maxLat) {
        const cl = Math.sign(wLat) * maxLat;
        const wFwd = (wl.lx - info.frame.x) * info.frame.tx + (wl.lz - info.frame.z) * info.frame.tz;
        const w = seaCaveWorld(
          c,
          info.frame.x + info.frame.tx * clamp(wFwd, -5, 5) + info.frame.nx * cl,
          info.frame.z + info.frame.tz * clamp(wFwd, -5, 5) + info.frame.nz * cl,
        );
        want.x = w.x;
        want.z = w.z;
      }
      want.y = clamp(want.y, info.floorY + 0.55 * k, info.ceilY - 0.65);
      return info.floorY;
    }
    return null;
  }

  dispose() {
    this._disposed = true;
    this._setOutdoorHidden(false);
    for (const c of this.caves) this._unmountInterior(c);
    this._charmGeo?.dispose();
    this._charmMat?.dispose();
    this.root.parent?.remove(this.root);
  }
}
