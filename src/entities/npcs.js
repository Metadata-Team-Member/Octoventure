// The six biome octopuses. Visual scale is 1 (real size). Mixers only run nearby.
// Telepathic rings are a pool of six toruses — nothing is allocated per frame.
import * as THREE from 'three';
import { blenderExtra } from '../world/extrasModel.js';
import { standHeightAt } from '../world/village.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { installNpcModelFromUrl, npcTemplate } from '../world/npcModel.js';
import oceanUrl from '../assets/models/npc_ocean.glb?url';
import shoreUrl from '../assets/models/npc_shore.glb?url';
import townUrl from '../assets/models/npc_town.glb?url';
import bushUrl from '../assets/models/npc_bush.glb?url';
import outbackUrl from '../assets/models/npc_outback.glb?url';
import wasteUrl from '../assets/models/npc_waste.glb?url';

let _ready = null;
/** Load all six elders once. Not top-level: the page can finish loading first. */
export function ensureNpcModels() {
  if (!_ready) {
    _ready = (async () => {
      await installNpcModelFromUrl('sea', oceanUrl);
      await installNpcModelFromUrl('shore', shoreUrl);
      await installNpcModelFromUrl('town', townUrl);
      await installNpcModelFromUrl('bush', bushUrl);
      await installNpcModelFromUrl('outback', outbackUrl);
      await installNpcModelFromUrl('waste', wasteUrl);
    })();
  }
  return _ready;
}

const MIX_R2 = 45 * 45;
const MARK_R2 = 18 * 18;
const RING_N = 6;
const BLUE = 0x1E6BFF;
const RAINBOW = [0xff5d5d, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0xb197fc];

function markTexture(ch) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = '#fff8ee';
  g.beginPath();
  if (ch === '★') {
    g.moveTo(32, 6); g.lineTo(39, 24); g.lineTo(58, 26); g.lineTo(43, 38); g.lineTo(48, 56); g.lineTo(32, 46); g.lineTo(16, 56); g.lineTo(21, 38); g.lineTo(6, 26); g.lineTo(25, 24); g.closePath();
  } else {
    g.moveTo(32, 4); g.lineTo(58, 32); g.lineTo(32, 60); g.lineTo(6, 32); g.closePath();
  }
  g.fill();
  g.strokeStyle = '#1a120c'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#1a120c';
  g.font = 'bold 28px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(ch, 32, ch === '★' ? 34 : 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class NpcManager {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'npcs';
    game.scene.add(this.group);
    this.list = [];
    this.talking = null;
    this.ringOn = false;
    this.ringFromNpc = true;
    this.ringT = 0;
    this._ringGeo = new THREE.TorusGeometry(0.18, 0.016, 6, 16);
    this.rings = [];
    for (let i = 0; i < RING_N; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(this._ringGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({ mesh, mat });
    }
    this._markTex = { '!': markTexture('!'), '★': markTexture('★') };
    this._made = [];
    const camps = game.world?.npcCamps || [];
    for (const camp of camps) this.spawn(camp);
  }

  spawn(camp) {
    let tpl;
    try { tpl = npcTemplate(camp.id); } catch { return; }
    const model = SkeletonUtils.clone(tpl.scene);
    model.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
    const mixer = new THREE.AnimationMixer(model);
    const clips = {};
    for (const name of ['idle', 'talk', 'celebrate']) {
      const clip = (tpl.clips || []).find((a) => a.name === name);
      if (clip) clips[name] = mixer.clipAction(clip);
    }
    const root = new THREE.Group();
    const y = standHeightAt(this.game.world, camp.x, camp.z);
    root.position.set(camp.x, y, camp.z);
    if (camp.door && Number.isFinite(camp.door.x)) {
      root.rotation.y = Math.atan2(camp.door.x - camp.x, camp.door.z - camp.z);
    }
    root.add(model);
    const bRug = blenderExtra('npc_rug');
    const rugGeo = bRug ?? new THREE.RingGeometry(0.46, 0.68, 20);
    const rug = new THREE.Mesh(rugGeo, new THREE.MeshBasicMaterial({ color: camp.accent || BLUE, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    if (!bRug) rug.rotation.x = -Math.PI / 2;
    rug.position.y = 0.02;
    root.add(rug);
    this._made.push(rugGeo, rug.material);
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._markTex['!'], transparent: true, depthWrite: false }));
    mark.position.y = 0.72;
    mark.scale.setScalar(0.28);
    mark.visible = false;
    mark.userData.kind = '';
    root.add(mark);
    this._made.push(mark.material);
    this.group.add(root);
    const npc = { id: camp.id, accent: camp.accent || BLUE, root, mixer, clips, action: 'idle', mark };
    mixer.addEventListener('finished', (e) => {
      if (e.action === clips.celebrate) this.play(npc, this.talking === npc ? 'talk' : 'idle', false);
    });
    if (clips.idle) { clips.idle.play(); }
    this.list.push(npc);
  }

  byId(id) { return this.list.find((n) => n.id === id) || null; }

  nearest(x, z, r) {
    let best = null, bd = r * r;
    for (const n of this.list) {
      const d = (n.root.position.x - x) ** 2 + (n.root.position.z - z) ** 2;
      if (d <= bd) { bd = d; best = n; }
    }
    return best;
  }

  play(n, name, once) {
    const next = n.clips[name];
    if (!next) return;
    const prev = n.clips[n.action];
    next.enabled = true;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = !!once;
    if (prev && prev !== next) {
      next.reset().play();
      prev.crossFadeTo(next, 0.22, false);
    } else next.reset().play();
    n.action = name;
  }

  face(n, x, z) {
    n.root.rotation.y = Math.atan2(x - n.root.position.x, z - n.root.position.z);
  }

  pulse(fromNpc) {
    this.ringOn = true;
    this.ringFromNpc = !!fromNpc;
    this.ringT = 0;
  }

  update(dt, player) {
    if (!player) return;
    const px = player.x, pz = player.z;
    const state = this.game.missions;
    for (const n of this.list) {
      const dx = n.root.position.x - px, dz = n.root.position.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < MIX_R2) n.mixer.update(dt);
      if (this.talking === n) this.face(n, px, pz);
      else if (n.action === 'talk') this.play(n, 'idle', false);
      let kind = '';
      if (d2 < MARK_R2 && state && this.talking !== n) {
        const mark = this.game.npcMark?.(n.id) || '';
        kind = mark;
      }
      const welcome = (this.game._welcome || 0) > 0 && n.id === 'sea' && this.talking !== n;
      if (!kind && welcome) kind = '!';
      if (welcome) this.face(n, px, pz);
      if (kind) {
        if (n.mark.userData.kind !== kind) {
          n.mark.material.map = this._markTex[kind] || this._markTex['!'];
          n.mark.userData.kind = kind;
        }
        n.mark.visible = true;
        n.mark.scale.setScalar(welcome ? 0.46 : 0.28);
      } else { n.mark.visible = false; n.mark.scale.setScalar(0.28); }
    }
    this.stepRings(dt, player);
    this.stepRainbow(dt, player);
  }

  /** finale: a short rainbow ring burst that spreads out around the player octopus */
  rainbowBurst() { this.rainbowT = 0; }

  stepRainbow(dt, player) {
    if (this.rainbowT == null) return;
    this.rainbowT += dt;
    const life = 2.6;
    if (this.rainbowT >= life) {
      this.rainbowT = null;
      for (const r of this.rainbow || []) r.mesh.visible = false;
      return;
    }
    if (!this.rainbow) {
      this._rainbowGeo = new THREE.TorusGeometry(0.5, 0.022, 6, 40);
      this.rainbow = RAINBOW.map((hex) => {
        const mat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0, depthWrite: false });
        const mesh = new THREE.Mesh(this._rainbowGeo, mat);
        mesh.rotation.x = Math.PI / 2;
        mesh.visible = false;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return { mesh, mat };
      });
    }
    const f = this.rainbowT / life;
    this.rainbow.forEach((r, i) => {
      const fi = Math.max(0, Math.min(1, f * 1.35 - i * 0.06));
      r.mesh.visible = fi > 0;
      r.mesh.position.set(player.x, player.y + 0.05 + i * 0.05, player.z);
      r.mesh.scale.setScalar(0.6 + fi * (2.2 + i * 0.35));
      r.mat.opacity = 0.85 * (1 - fi);
    });
  }

  stepRings(dt, player) {
    if (!this.ringOn || !this.talking) {
      for (const r of this.rings) r.mesh.visible = false;
      return;
    }
    this.ringT += dt;
    const n = this.talking;
    const ax = n.root.position.x, ay = n.root.position.y + 0.34, az = n.root.position.z;
    const bx = player.x, by = player.y + 0.22, bz = player.z;
    const hex = this.ringFromNpc ? n.accent : BLUE;
    for (let i = 0; i < RING_N; i++) {
      const u = (this.ringT * 0.45 + i / RING_N) % 1;
      const t = this.ringFromNpc ? u : 1 - u;
      const mesh = this.rings[i].mesh;
      mesh.visible = true;
      mesh.position.set(ax + (bx - ax) * t, ay + (by - ay) * t + Math.sin(this.ringT * 5 + i) * 0.03, az + (bz - az) * t);
      const s = 0.7 + u * 0.85;
      mesh.scale.setScalar(s);
      this.rings[i].mat.color.setHex(hex);
      this.rings[i].mat.opacity = 0.28 + 0.4 * (0.5 + 0.5 * Math.sin(this.ringT * 7 + i));
      mesh.lookAt(bx, by, bz);
    }
  }

  dispose() {
    this.game.scene.remove(this.group);
    this._ringGeo.dispose();
    this._rainbowGeo?.dispose();
    for (const r of this.rainbow || []) r.mat.dispose();
    for (const r of this.rings) r.mat.dispose();
    for (const m of this._made) m.dispose?.();
    this._markTex['!'].dispose();
    this._markTex['★'].dispose();
    for (const n of this.list) n.mixer.stopAllAction();
    this.list.length = 0;
    this.talking = null;
  }
}
