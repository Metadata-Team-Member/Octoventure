// =====================================================================
//  Octopus - the player. Model, movement, drying, camouflage.
//  The body is the blue-ringed glb (real size, world scale 1). this.sz stays
//  0.42 for movement, camera and collision; the mesh is counter-scaled inside
//  the group so the real-scale test still sees group.scale === sz.
// =====================================================================
import * as THREE from 'three';
import { blenderExtra } from '../world/extrasModel.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { toonMat, outlineMat } from '../world/toon.js';
import { CONFIG, TERRAIN, diff } from '../config.js';
import { clamp, damp, dampAngle, lerp } from '../util/rng.js';
import { FX } from '../systems/items.js';
import { combinedArmour } from '../systems/market.js';
import { merge, at, tint } from '../world/models.js';
import { installOctopusFromUrl, octopusTemplate, OCTO_HEX } from '../world/octopusModel.js';
import octopusUrl from '../assets/models/octopus.glb?url';
import { standHeightAt, terraceTopAt } from '../world/village.js';
import { inspectSeaCave } from '../world/seaCaveSpots.js';

await installOctopusFromUrl(octopusUrl);

const BIRD_CAUSES = new Set(['gull', 'eagle', 'magpie', 'kookaburra']);
const INK_TINT = new THREE.Color(0x3a3350), VENOM_TINT = new THREE.Color(0xffd23f), LETHAL_TINT = new THREE.Color(0xa45bff);
// scratch objects for animate() (no per-frame allocation)
const _ground = new THREE.Color(), _camoT = new THREE.Color(), _camoD = new THREE.Color(), _grey = new THREE.Color();
const _qN = new THREE.Quaternion(), _qY = new THREE.Quaternion(), _UP = new THREE.Vector3(0, 1, 0), _nV = new THREE.Vector3(), _tipV = new THREE.Vector3();
const _pollenM = new THREE.Matrix4(), _pollenInv = new THREE.Matrix4();

const ARMS = 8;
const SKIN = new THREE.Color(OCTO_HEX.body);
const BELLY = new THREE.Color(OCTO_HEX.belly);
const RING_BLUE = new THREE.Color(OCTO_HEX.rings);
const RING_EDGE = new THREE.Color(OCTO_HEX.ringEdge);
const PALE = new THREE.Color(0xeaf6ff);
const PALE_EDGE = new THREE.Color(0xb9c6d2);
const RING_FLASH = new THREE.Color(0x1a8cff);
const DEAD = new THREE.Color(0x8c8480);
const LOCO = new Set(['idle', 'walk', 'swim', 'swimIdle']);
const ONCE = new Set(['bite', 'venomBite', 'ink', 'scoop', 'celebrate', 'threat']);
const SCOOP_DUR = 0.5;
const FADE = 0.2;

/** inverted-hull outline that skins with the mesh (a plain Mesh child stays in the bind pose) */
function skinnedHull(mesh, mat) {
  const h = new THREE.SkinnedMesh(mesh.geometry, mat);
  h.bindMode = mesh.bindMode;
  h.bind(mesh.skeleton, mesh.bindMatrix);
  h.position.copy(mesh.position);
  h.quaternion.copy(mesh.quaternion);
  h.scale.copy(mesh.scale);
  h.frustumCulled = false;
  h.castShadow = false;
  h.receiveShadow = false;
  h.userData.isOutline = true;
  h.renderOrder = (mesh.renderOrder || 0) + 1;
  mesh.parent.add(h);
  return h;
}

export class Octopus {
  constructor(world, scene) {
    this.world = world;
    this.group = new THREE.Group();
    this.sz = CONFIG.octopus.size ?? 1;           // real-scale perspective: the octopus is small, the world is big
    this.group.scale.setScalar(this.sz);
    scene.add(this.group);
    const tpl = octopusTemplate();
    this.mat = tpl.mats.body;
    this.bellyMat = tpl.mats.belly;
    this.ringBlue = tpl.mats.rings;
    this.ringBlack = tpl.mats.ringEdge;
    this.ringBlue.emissive = RING_BLUE.clone();
    this.ringBlue.emissiveIntensity = 0.35;
    this.ringBlack.emissive = RING_EDGE.clone();
    this.ringBlack.emissiveIntensity = 0.2;
    this.alarm = 0;          // 0..1, set by the game when a predator has noticed us (rings flash)
    this.flashT = 0;
    this.build(tpl);
    this.reset(world);
  }

  build(tpl) {
    this.body = new THREE.Group();
    this.group.add(this.body);
    // group stays at sz (0.42) for the real-scale test. The glb is already 20 cm,
    // so a child undoes that scale and the world visual scale is 1. animate()
    // rewrites body.scale every frame for hide / death — the counter-scale must
    // not live there or it gets wiped.
    this.meshRoot = new THREE.Group();
    this.meshRoot.scale.setScalar(1 / this.sz);
    this.body.add(this.meshRoot);
    const model = SkeletonUtils.clone(tpl.scene);
    this.meshRoot.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    for (const clip of tpl.clips) {
      const a = this.mixer.clipAction(clip);
      if (LOCO.has(clip.name)) a.setLoop(THREE.LoopRepeat, Infinity);
      else if (ONCE.has(clip.name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions[clip.name] = a;
    }
    this.loco = null;
    this.once = null;
    this.clip = 'idle';
    this._threatPlayed = false;
    this.mixer.addEventListener('finished', (e) => this._onClipFinished(e));
    const skinned = [];
    model.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
    for (const m of skinned) if (m.material === this.mat) m.castShadow = !!CONFIG.graphics.shadows;
    this.outlineMat = outlineMat(0x2a1a14);
    this.outlines = skinned.map((m) => skinnedHull(m, this.outlineMat));
    this.arm0Tip = model.getObjectByName('arm0_tip');
    this.armA = Array.from({ length: ARMS }, (_, i) => (i / ARMS) * Math.PI * 2);
    this.scoops = [
      { on: false, arm: 0, t: 0, dur: SCOOP_DUR, x: 0, y: 0, z: 0 },
      { on: false, arm: 4, t: 0, dur: SCOOP_DUR, x: 0, y: 0, z: 0 },
    ];
    const pollenGeo = new THREE.SphereGeometry(0.008, 5, 4);
    this.pollenMat = toonMat({ color: 0xffe066 });
    this.pollenBones = [];
    for (let i = 0; i < ARMS; i++) {
      const bone = model.getObjectByName(`arm${i}_tip`);
      if (bone) this.pollenBones.push(bone);
    }
    // one instanced mesh, not a mesh per arm: the draw stays cheap while the tips are dusted
    this.pollenMesh = new THREE.InstancedMesh(pollenGeo, this.pollenMat, Math.max(1, this.pollenBones.length));
    this.pollenMesh.count = this.pollenBones.length;
    this.pollenMesh.visible = false;
    this.pollenMesh.castShadow = false;
    this.pollenMesh.frustumCulled = false;
    this.pollenMesh.userData.noOutline = true;
    this.meshRoot.add(this.pollenMesh);
    this.pollenT = 0; this.pollenCol = new THREE.Color(0xffe066); this._tipOn = false;
    this.eyeMat = tpl.mats.eye || null;
    this.eyeBase = this.eyeMat ? this.eyeMat.color.clone() : null;
    if (!CONFIG.graphics.shadows) {      // phones / ?shadows=0: a soft blob shadow under the octopus instead of the shadow map
      this.blob = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      this.blob.position.y = 0.04; this.blob.renderOrder = 3; this.group.add(this.blob);
    }
    this.playLoco('idle');
    this.mixer.update(0);
  }

  /** front-arm tip in the glb's own space (world scale 1), so a walk does not count as a scoop */
  tipSample() {
    const b = this.arm0Tip; if (!b) return { x: 0, y: 0, z: 0 };
    this.group.updateMatrixWorld(true);
    _tipV.setFromMatrixPosition(b.matrixWorld);
    this.meshRoot.worldToLocal(_tipV);
    return { x: _tipV.x, y: _tipV.y, z: _tipV.z };
  }

  playLoco(name) {
    if (this.once || !this.actions[name] || this.loco === name) { this.clip = this.once || this.loco || name; return; }
    const next = this.actions[name], prev = this.loco ? this.actions[this.loco] : null;
    next.enabled = true; next.reset().fadeIn(FADE).play();
    if (prev && prev !== next) prev.fadeOut(FADE);
    this.loco = name; this.clip = name;
  }

  /** one-shot, then the locomotion clip returns. Restarting the same one does not stack fades. */
  playOnce(name) {
    const next = this.actions[name]; if (!next) return;
    if (this.once === name) { next.reset().play(); this.clip = name; return; }
    const prev = this.once ? this.actions[this.once] : (this.loco ? this.actions[this.loco] : null);
    next.enabled = true; next.reset(); next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true;
    next.fadeIn(0.12).play();
    if (prev && prev !== next) prev.fadeOut(0.12);
    this.once = name; this.clip = name;
  }

  _onClipFinished(e) {
    if (!this.once || e.action !== this.actions[this.once]) return;
    const prev = e.action;
    this.once = null;
    const name = this.pickLoco();
    const next = this.actions[name];
    if (next) { next.enabled = true; next.reset().fadeIn(FADE).play(); }
    prev.fadeOut(FADE);
    this.loco = name; this.clip = name;
  }

  pickLoco() {
    if (!this.alive) return 'idle';
    if (this.swim > 0.3) return this.moving ? 'swim' : 'swimIdle';
    return this.moving ? 'walk' : 'idle';
  }

  reset(world) {
    this.world = world;
    this.x = world.start.x; this.z = world.start.z;
    this.y = world.heightAt(this.x, this.z);
    this.heading = Math.random() * Math.PI * 2;
    this.health = CONFIG.octopus.maxHealth;
    this.energy = CONFIG.camo.maxEnergy;
    this.staminaMax = 100;
    this.stamina = 100;
    this.boosting = false;
    this.pollenT = 0;
    if (this.pollenMesh) this.pollenMesh.visible = false;
    this._tipOn = false;
    if (this.scoops) { this.scoops[0].on = false; this.scoops[1].on = false; }
    this.camoWanted = false;
    this.camoBlend = 0;
    this.camoLocked = false;       // true after the energy ran out, until it recovers
    this.speed = 0;
    this.moving = false;
    this.sprinting = false;
    this.alive = true;
    this.won = false;
    this.terrain = 'lawn';
    this.waterKind = null;
    this.lastDamage = 'dry';
    this.walkPhase = 0;
    this.deadT = 0;
    this.camoColor = new THREE.Color(TERRAIN.lawn.color);
    this.distance = 0;
    this.hurtFlash = 0;
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(0, this.heading, 0);
    this.tmpN = { x: 0, y: 1, z: 0 };
    this.wetness = 0.5;
    this.splashT = 0;
    this.inkCool = 0; this.biteCool = 0; this.nipCool = 0; this.nipT = 0; this.nipHard = 0; this.lethalDose = false; this.biteReady = 1; this.hiddenIn = null; this.hideBlend = 0;
    this.burstT = 0;
    this.tunnel = null; this.climb = null; this.fenceClimb = null; this.fencePushT = 0; this.fenceCooldown = 0; this.pushT = 0; this.carried = null; this.swim = 0; this.dive = 0; this.invuln = 0;
    this.shake = 0; this.thump = 0; this.group.visible = true; this.pendingBabyGlow = 0;
    this.armor = 0;                // hidden: fraction of damage absorbed (set by the game from collected shells)
    this.shopArmor = 0;            // equipped Coralhaven armour, added inside the same 0.92 cap
    this.armourSwim = 1;           // heavy armour trims swim speed; 1 means no change
    this.setShopBands(0);
    // satchel effects (t236u): seconds left of each buff, plus smoothed 0..1 blends for the visuals
    this.buff = { shield: 0, jar: 0, kelp: 0, mimic: 0, feast: 0, tonic: 0 };
    this.shieldClosed = 0; this.jarF = 0; this.kelpF = 0; this.mimicF = 0; this.feastF = 0; this.restF = 0; this.restT = 0; this.restEvent = false;
    this.moistRun = 0; this.spongeHeld = false; this._wasWater = false; this.clinkEvent = null; this._shut = false; this._bottled = false;
    this.nookRest = false; this.nookId = ''; this.nookRain = false; this.nookT = 0; this.nookEvent = null; this._nookNoted = false;
    this.inkCharges = 0; this.venomReady = false; this.moveMult = 1;
    this.pop = 0; this.blinkT = 0; this.blinkHold = 0; this.blinkGap = 2.4; this.reducedMotion = false;
    this.juice = { press: 0, bob: 0, lean: 0, blink: 0, pop: 0 };
    if (this.meshRoot) { this.meshRoot.scale.setScalar(1 / this.sz); this.meshRoot.position.y = 0; this.meshRoot.rotation.x = 0; }
    if (this.eyeMat && this.eyeBase) this.eyeMat.color.copy(this.eyeBase);
  }

  greyOf(c, out = new THREE.Color()) { const l = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b; return out.setRGB(l * 0.95 + 0.06, l * 0.95 + 0.06, l * 0.95 + 0.06); }
  get camoActive() { return this.camoBlend > 0.85; }     // fully blended
  /** hidden: predators can't hurt or track you. Immediate while the key is held (and energy lasts), brief grace while fading out. */
  get camoProtected() { return this.alive && (this.camoWanted || this.camoBlend > 0.5 || !!this.tunnel || this.invuln > 0 || this.shieldClosed > 0.75); }
  /** how easily predators spot us (1 = normal): tucked inside a shell / tin / under a rock hides us even without camo */
  get visibility() { return (1 - this.hideBlend * (1 - CONFIG.abilities.hideNoticeMult)) * (1 - 0.7 * this.shieldClosed) * (this.buff.mimic > 0 ? FX.mimicNotice : 1); }
  /** the glass jar hides you from birds only (it is see-through to everything else) */
  get birdHidden() { return this.alive && this.buff.jar > 0 && this.jarF > 0.6; }
  /** drying multiplier from the satchel: kelp wrap on land, resting in a den, a closed shell */
  get dryScale() { return (this.perkDry ?? 1) * (this.buff.kelp > 0 ? FX.kelpDry : 1) * (this.restF > 0.5 ? FX.denDry : 1) * (this.shieldClosed > 0.75 ? 0.85 : 1); }
  get inWater() { return !!this.waterKind; }
  get hiding() { return this.camoWanted && this.alive; }

  /** opts.ignoreCamo: cars are the one hazard that doesn't care that we're camouflaged (they can't "see" us anyway) */
  damage(amount, cause, opts = {}) {
    if (!this.alive || this.won) return;
    if (this.camoProtected && !opts.ignoreCamo) return;            // camouflaged = untouchable
    if (this.birdHidden && BIRD_CAUSES.has(cause) && !opts.ignoreCamo) return;   // inside the jar: birds can't get at you
    if (this.tunnel && !opts.ignoreCamo) return;
    if (this.dialogueSafe) return;
    this.shake = Math.min(1, this.shake + amount / 28);
    const armor = combinedArmour(this.armor, this.polish, this.perkShell, this.shopArmor);
    this.health = Math.max(0, this.health - amount * CONFIG.predators.damageMult * diff().damage * (1 - armor));
    this.lastDamage = cause;
    this.hurtFlash = 1;
  }

  /** one shell-plate mesh on the body. 0 clears it. Rebuilt only when the tier changes. */
  setShopBands(n) {
    const want = Math.max(0, Math.min(3, n | 0));
    if (this._bandN === want) return;
    this._bandN = want;
    if (this.bandMesh) {
      this.meshRoot?.remove(this.bandMesh);
      this.bandMesh.geometry?.dispose();
      this.bandMesh = null;
    }
    if (!want || !this.meshRoot) return;
    const parts = [];
    for (let i = 0; i < want; i++) {
      const y = 0.22 + i * 0.16;
      const rad = 0.46 - i * 0.05;
      const tube = 0.04 + i * 0.012;
      const br = blenderExtra('octo_hat_ring');
      parts.push(br ? at(tint(br, i === want - 1 ? 0xf6fbff : 0xf3dcc9), 0, y, 0, 0, 0, 0, rad, tube * 10, rad) : at(tint(new THREE.TorusGeometry(rad, tube, 5, 12), i === want - 1 ? 0xf6fbff : 0xf3dcc9), 0, y, 0, Math.PI / 2, 0, 0));
    }
    if (!this.bandMat) {
      this.bandMat = toonMat({ vertexColors: true });
      this.bandMat.userData.own = true;
    }
    this.bandMesh = new THREE.Mesh(merge(parts), this.bandMat);
    for (const p of parts) p.dispose();
    this.bandMesh.castShadow = false;
    this.bandMesh.receiveShadow = false;
    this.bandMesh.frustumCulled = false;
    this.meshRoot.add(this.bandMesh);
  }

  /**
   * One nearby arm reaches for a pickup (~0.5 s, the scoop clip; arm0 is the front arm in the glb).
   * Two scoops can overlap. The walk is not frozen.
   */
  scoopToward(x, y, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const dx = x - this.x, dz = z - this.z;
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    const ang = Math.atan2(dx * c - dz * s, dx * s + dz * c);
    const a0 = this.scoops[0], a1 = this.scoops[1];
    let best = 0, bd = 99, free = -1, fd = 99;
    for (let i = 0; i < ARMS; i++) {
      const da = Math.atan2(Math.sin(this.armA[i] - ang), Math.cos(this.armA[i] - ang));
      const ad = da < 0 ? -da : da;
      if (ad < bd) { bd = ad; best = i; }
      const busy = (a0.on && a0.arm === i) || (a1.on && a1.arm === i);
      if (!busy && ad < fd) { fd = ad; free = i; }
    }
    const arm = free >= 0 ? free : best;
    let slot = null;
    if (a0.on && a0.arm === arm) slot = a0;
    else if (a1.on && a1.arm === arm) slot = a1;
    else if (!a0.on) slot = a0;
    else if (!a1.on) slot = a1;
    else slot = a0.t >= a1.t ? a0 : a1;
    slot.on = true; slot.arm = arm; slot.t = 0; slot.dur = SCOOP_DUR;
    slot.x = x; slot.y = Number.isFinite(y) ? y : this.y; slot.z = z;
    this.playOnce('scoop');
  }

  /** input: {mx, mz (world-space move vector, length<=1), sprint, camo} */
  update(dt, input, world) {
    const O = CONFIG.octopus, C = CONFIG.camo;
    this.terrain = world.typeAt(this.x, this.z);
    const T = TERRAIN[this.terrain];
    let water = this.alive && !this.won ? world.waterAt(this.x, this.z) : null;
    if (!water && this.alive && !this.won && world.isShallow(this.x, this.z)) water = { kind: 'sea' };
    this.waterKind = water ? water.kind : null;

    for (const k in this.buff) this.buff[k] = Math.max(0, this.buff[k] - dt);
    this.inkCool = Math.max(0, this.inkCool - dt); this.biteCool = Math.max(0, this.biteCool - dt); this.nipCool = Math.max(0, this.nipCool - dt); this.invuln = Math.max(0, this.invuln - dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.thump = Math.max(0, (this.thump || 0) - dt * 5);
    if (this.fenceCooldown > 0) this.fenceCooldown = Math.max(0, this.fenceCooldown - dt);
    if (this.fenceClimb && (this.carried || !this.alive || this.won)) this._abortFence(world);
    if (this.alive && !this.won && this.fenceClimb) {
      this.updateFenceClimb(dt, input, world);
      this.animate(dt);
      return;
    }
    if (this.alive && !this.won && (this.tunnel || this.climb || this.carried)) {
      this.updateSpecial(dt, input, world, water);
    } else if (this.alive && !this.won) {
      // ---- camouflage energy -------------------------------------------------
      if (this.camoLocked && this.energy >= C.minToStart) this.camoLocked = false;
      const wantCamo = input.camo && !this.camoLocked && this.energy > 0.5;
      this.camoWanted = wantCamo;
      if (wantCamo) {
        // tucked into a shell, tin or log, camouflage costs nothing
        if (!this.hiddenIn) this.energy = Math.max(0, this.energy - C.drainPerSec * diff().camoDrain * (this.buff.mimic > 0 ? FX.mimicDrain : 1) * (this.buff.tonic > 0 ? FX.tonicDrain : 1) * (this.perkCamo ?? 1) * dt);
        if (this.energy <= 0.01) { this.camoLocked = true; this.camoWanted = false; }
      } else {
        this.energy = Math.min(C.maxEnergy * (this.perkCamoMax ?? 1), this.energy + C.regenPerSec * dt);
      }
      this.camoBlend = clamp(this.camoBlend + (this.camoWanted ? dt / C.fadeTime : -dt / (C.fadeTime * 0.6)), 0, 1);

      // ---- movement ---------------------------------------------------------------
      let mx = input.mx, mz = input.mz;
      const mag = Math.hypot(mx, mz);
      if (mag > 1) { mx /= mag; mz /= mag; }
      const canMove = !this.camoWanted || C.moveSpeedMult > 0;
      const sprint = input.sprint && mag > 0.1 && canMove;
      const swimMul = water && this.swim > 0.3 ? CONFIG.abilities.swimSpeedMult * (this.perkSwim ?? 1) : 1;
      const groundMul = water ? 1 : (this.perkCrawl ?? 1);
      if (this.stamina == null) { this.staminaMax = 100; this.stamina = 100; }
      const waterBoost = !!(sprint && water && this.swim > 0.3 && this.stamina > 0.4);
      if (waterBoost) this.stamina = Math.max(0, this.stamina - 26 * dt);
      else this.stamina = Math.min(this.staminaMax || 100, this.stamina + (sprint && water ? 0 : 20) * dt);
      this.boosting = waterBoost;
      const boostMul = waterBoost ? 1.38 : 1;
      const openMul = water && this.swim > 0.55 ? 1.12 : 1;
      const armourMul = water && this.swim > 0.3 && this.armourSwim != null ? this.armourSwim : 1;
      const base = this.sz * (sprint ? O.sprintSpeed : O.walkSpeed) * (water ? O.waterSpeedMult * swimMul * openMul * armourMul : T.speed * groundMul) * (this.camoWanted ? C.moveSpeedMult : 1) * (this.hiddenIn ? 0.6 : 1) * boostMul;
      this.moveMult = (this.buff.jar > 0 ? 0.45 : 1) * (this.buff.shield > 0 && this.shieldClosed < 0.5 ? 0.88 : 1);
      let targetSpeed = canMove ? Math.min(1, mag) * base * this.moveMult * (this.devSpeed === 4 ? 4 : 1) : 0;
      if (this._rampHold) targetSpeed *= 0.45;
      if ((this.burstT || 0) > 0) {
        this.burstT = Math.max(0, this.burstT - dt);
        targetSpeed = Math.max(targetSpeed, base * 1.9 * this.moveMult * (this.devSpeed === 4 ? 4 : 1));
      }
      this.speed = damp(this.speed, targetSpeed, 12, dt);
      this.moving = this.speed > 0.5 * this.sz;
      this.sprinting = sprint && this.moving;
      if (mag > 0.1 && canMove) this.heading = dampAngle(this.heading, Math.atan2(mx, mz), O.turnRate, dt);
      const dist = this.speed * dt;
      if (dist > 0) {
        const dx = Math.sin(this.heading) * dist, dz = Math.cos(this.heading) * dist;
        let nx = this.x + dx, nz = this.z + dz;
        const hit = this._hit || (this._hit = { x: 0, z: 0, y: 0, hit: false });
        hit.y = this.y;
        hit.walkRocks = true;
        hit.squeeze = !!this.squeezeHeld;
        hit.prevX = this.x;
        hit.prevZ = this.z;
        const r = world.resolve(nx, nz, 0.7 * this.sz, hit);
        nx = r.x; nz = r.z;
        // Fence post climbing: pushing into a fence near a post climbs up the post onto the top rail (no leaping over fences)
        if (r.hit && r.col?.fence && !this.squeezeHeld && mag > 0.1 && !(this.fenceCooldown > 0)) {
          const post = this._nearFencePost(r.col.fence, this.x, this.z, 1.05);
          if (post) {
            this.fencePushT += dt;
            if (input.climbKey || this.fencePushT > 0.18) {
              this.startFencePostClimb(r.col.fence, post);
              this.fencePushT = 0;
            }
          } else this.fencePushT = 0;
          this.pushT = 0;
        } else {
          this.fencePushT = 0;
          // pushing into a wall / bale / shed (non-fence): climb over it
          if (r.hit && r.col?.climb && !r.col?.fence && mag > 0.1) {
            this.pushT += dt;
            if (input.climbKey || this.pushT > CONFIG.abilities.climbPush) this.startClimb(r.col, world);
          } else this.pushT = 0;
        }
        this.distance += Math.hypot(nx - this.x, nz - this.z);
        this.x = nx; this.z = nz;
      }

      this.updateHideAndTunnels(dt, mag, world);
      this.updateSatchelState(dt, mag);
      const wetNow = !!water;
      if (this._wasWater && !wetNow) this.moistRun = 7;
      if (wetNow) this.moistRun = 0;
      else if (this.moistRun > 0) this.moistRun = Math.max(0, this.moistRun - dt);
      this._wasWater = wetNow;
      // ---- drying / water -----------------------------------------------------------
      if (this.dialogueSafe) {
        // a conversation holds the moisture where it is
      } else if (water) {
        const gain = CONFIG.water[water.kind] ?? 20;
        this.health = Math.min(O.maxHealth, this.health + gain * dt);
        this.wetness = Math.min(1, this.wetness + dt * 1.5);
      } else if (world.raining && !this.tunnel && !this.hiddenIn) {
        // a rain shower (t241u): out in the open the octopus soaks it up instead of drying
        this.health = Math.min(O.maxHealth, this.health + (CONFIG.env.rainGain ?? 2.5) * (world.gates?.wet ?? 0.5) * dt);
        this.wetness = Math.min(1, this.wetness + dt * 0.4);
      } else {
        let rate = O.baseDryRate * T.dry * (world.dryMult ?? 1) * (1 + 0.9 * (world.harshAt?.(this.x, this.z) ?? 0)) * diff().dry;   // far inland the air is drier
        if (world.sunny) rate *= (this.perkSunny ?? 1);
        rate *= this.dryScale;
        if (this.sprinting) rate *= O.sprintDryMult;
        if (this.camoWanted) rate *= C.dryMult;
        if (this.moistRun > 0) rate *= 0.42;
        if (this.spongeHeld) rate *= 0.5;
        this.health = Math.max(0, this.health - rate * dt);
        this.wetness = Math.max(0, this.wetness - dt * 0.03 * T.dry);
        if (this.health <= 0) { this.lastDamage = 'dry'; }
      }
      if (this.health <= 0) { this.alive = false; this.camoWanted = false; this.speed = 0; }
    } else {
      this.speed = damp(this.speed, 0, 8, dt);
      this.camoBlend = clamp(this.camoBlend - dt * 2, 0, 1);
    }

    this.updateVertical(dt, input, world);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    if (!this.alive) this.deadT += dt;
    this.animate(dt);
  }

  // ------------------------------------------------------------ satchel effects (t236u)
  /** blends for the visuals + resting inside a den (still for a couple of seconds: slow recovery, little drying) */
  updateSatchelState(dt, mag) {
    const still = mag < 0.1 && this.speed < 0.6 * this.sz;
    this.shieldClosed = damp(this.shieldClosed, this.buff.shield > 0 && still && !this.carried ? 1 : 0, 5, dt);
    this.jarF = damp(this.jarF, this.buff.jar > 0 ? 1 : 0, 6, dt);
    const shut = this.shieldClosed > 0.82;
    if (shut && !this._shut) this.clinkEvent = 'shield';
    this._shut = shut;
    const bottled = this.jarF > 0.62;
    if (bottled && !this._bottled) this.clinkEvent = 'jar';
    this._bottled = bottled;
    this.kelpF = damp(this.kelpF, this.buff.kelp > 0 ? 1 : 0, 2.5, dt);
    this.mimicF = damp(this.mimicF, this.buff.mimic > 0 ? 1 : 0, 2.5, dt);
    this.feastF = damp(this.feastF, this.buff.feast > 0 ? 1 : 0, 2.5, dt);
    const inDen = this.hiddenIn?.kind === 'den' && still && !this.waterKind;
    this.restT = inDen ? this.restT + dt : 0;
    const resting = inDen && this.restT > 2;
    const nook = !!this.nookRest && still && !this.waterKind && !this.hiddenIn && !this.tunnel;
    this.nookT = nook ? (this.nookT || 0) + dt : 0;
    const napping = nook && this.nookT > 1.2;
    this.restF = damp(this.restF, (resting || napping) ? 1 : 0, 3, dt);
    if (resting) {
      this.health = Math.min(CONFIG.octopus.maxHealth, this.health + FX.denRest * dt);
      this._restSave = (this._restSave ?? 0) - dt;
      if (this._restSave <= 0) { this._restSave = 10; this.restEvent = true; }      // the game saves here (the den is a save point)
    } else this._restSave = 0;
    if (napping) {
      const rate = this.nookId === 'jetty' && this.nookRain ? 1.7 : 1.05;
      this.health = Math.min(CONFIG.octopus.maxHealth, this.health + rate * dt);
      if (!this._nookNoted) { this._nookNoted = true; this.nookEvent = this.nookId || 'sun'; }
    }
    if (!nook) this._nookNoted = false;
  }

  // ------------------------------------------------------------ abilities
  /** hiding places (tins, shells, logs, under slabs) and tunnel mouths (pipes, culverts, fence holes, drains) */
  updateHideAndTunnels(dt, mag, world) {
    // hide: walk into the middle of a hiding place; leave by walking out
    if (this.hiddenIn) {
      const h = this.hiddenIn;
      if (Math.hypot(this.x - h.x, this.z - h.z) > h.r + 0.5 * this.sz) this.hiddenIn = null;
    } else {
      for (const h of world.hides) {
        const dx = h.x - this.x, dz = h.z - this.z;
        if (Math.abs(dx) < 1 && Math.abs(dz) < 1 && dx * dx + dz * dz < (0.75 * this.sz * 1.4) ** 2) { this.hiddenIn = h; this.hideEvent = h; break; }
      }
    }
    this.hideBlend = damp(this.hideBlend, this.hiddenIn ? 1 : 0, 7, dt);
    // tunnels: walking into a mouth squeezes through to the other end.
    // A tight crack is one size smaller, and only opens while squeeze is held.
    if (!this.tunnel && mag > 0.1) {
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
      for (const t of world.tunnels) {
        const reach = (t.tight ? 0.95 : 1.5) * this.sz * 1.3;
        if (t.tight && !this.squeezeHeld) continue;
        for (let e = 0; e < 2; e++) {
          const m = e ? t.b : t.a, o = e ? t.a : t.b;
          const dx = m.x - this.x, dz = m.z - this.z;
          if (dx * dx + dz * dz > reach * reach) continue;
          const ex = o.x - m.x, ez = o.z - m.z, el = Math.hypot(ex, ez) || 1;
          if ((fx * ex + fz * ez) / el < -0.2) continue;             // must be heading into the mouth, not away from it
          this.tunnel = { t, from: m, to: o, k: 0, len: el, wet: t.wet, tight: !!t.tight };
          this.tunnelEvent = t; this.hiddenIn = null;
          return;
        }
      }
    }
  }
  _nearFencePost(fn, x, z, maxDist = 1.05) {
    const ca = Math.cos(fn.rot || 0), sa = Math.sin(fn.rot || 0);
    let best = null, bestD = maxDist;
    for (const lx of fn.postX) {
      const px = fn.x + lx * ca, pz = fn.z - lx * sa;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; best = { x: px, z: pz, lx }; }
    }
    return best;
  }
  _fenceFrame(fn) {
    const ca = Math.cos(fn.rot || 0), sa = Math.sin(fn.rot || 0);
    return { tx: ca, tz: -sa, nx: sa, nz: ca };
  }
  _fenceOff(fn) { return 0.18 * (fn?.s || 1) + 0.7 * this.sz + 0.2; }
  _fenceDry(world, x, z) {
    if (!world) return false;
    if (world.waterAt?.(x, z) || world.isSea?.(x, z)) return false;
    const y = world.heightAt?.(x, z);
    return Number.isFinite(y) && y > (world.seaLevel ?? 0) - 0.15;
  }
  _fencePointOk(world, x, z, baseY) {
    if (!world || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    const y = world.heightAt?.(x, z);
    if (!Number.isFinite(y) || y < baseY - 2) return false;
    const hit = { x, z, y, hit: false, col: null };
    const r = world.resolve(x, z, 0.7 * this.sz, hit);
    return !r.hit && Number.isFinite(r.x) && Number.isFinite(r.z);
  }
  _pickLanding(world, fc, preferSide) {
    const fn = fc?.fence;
    const cands = [];
    if (fn) {
      const { tx, tz, nx, nz } = this._fenceFrame(fn);
      const off = this._fenceOff(fn);
      const side = preferSide || fc.side || 1;
      cands.push({ x: this.x + nx * off * side, z: this.z + nz * off * side });
      cands.push({ x: this.x - nx * off * side, z: this.z - nz * off * side });
      cands.push({ x: fn.x + tx * (fn.halfLen + off), z: fn.z + tz * (fn.halfLen + off) });
      cands.push({ x: fn.x - tx * (fn.halfLen + off), z: fn.z - tz * (fn.halfLen + off) });
    }
    if (Number.isFinite(fc?.startX) && Number.isFinite(fc?.startZ)) cands.push({ x: fc.startX, z: fc.startZ });
    const base = Number.isFinite(fn?.y) ? fn.y : (world?.heightAt?.(this.x, this.z) ?? 0);
    let wet = null;
    for (const p of cands) {
      if (!this._fencePointOk(world, p.x, p.z, base)) continue;
      if (this._fenceDry(world, p.x, p.z)) return p;
      if (!wet) wet = p;
    }
    if (wet) return wet;
    if (Number.isFinite(fc?.startX)) return { x: fc.startX, z: fc.startZ };
    return { x: this.x, z: this.z };
  }
  _finishFence(world, x, z) {
    const fc = this.fenceClimb;
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      x = fc?.startX ?? this.x;
      z = fc?.startZ ?? this.z;
    }
    if (!Number.isFinite(x) || !Number.isFinite(z)) { x = 0; z = 0; }
    this.x = x; this.z = z;
    const gy = world?.heightAt?.(x, z);
    const rock = world?.rockSurfaceAt?.(x, z);
    const ground = Math.max(Number.isFinite(gy) ? gy : 0, Number.isFinite(rock) ? rock : -1e9);
    if (Number.isFinite(ground)) this.y = ground;
    this.speed = 0;
    this.fencePushT = 0;
    this.fenceCooldown = 0.6;
    this.fenceClimb = null;
    this.moving = false;
  }
  _abortFence(world) {
    const fc = this.fenceClimb;
    if (!fc) return;
    const spot = world ? this._pickLanding(world, fc, fc.side) : { x: fc.startX ?? this.x, z: fc.startZ ?? this.z };
    this._finishFence(world, spot.x, spot.z);
  }
  _beginDown(world, fc, preferSide) {
    const spot = this._pickLanding(world, fc, preferSide);
    fc.phase = 'down';
    fc.targetX = spot.x;
    fc.targetZ = spot.z;
    fc.downT = 0;
  }
  /** Keep a scripted step inside a sea cave. Pet doors far from a cave return immediately. */
  _seaHold(world, fromX, fromZ) {
    const caves = world?.seaCaves;
    if (!caves || !caves.length || !world.resolve) return;
    if (!inspectSeaCave(caves, fromX, fromZ) && !inspectSeaCave(caves, this.x, this.z)) return;
    const hit = this._hit || (this._hit = { x: 0, z: 0, y: 0, hit: false });
    hit.y = this.y;
    hit.hit = false;
    hit.col = null;
    hit.prevX = fromX;
    hit.prevZ = fromZ;
    const r = world.resolve(this.x, this.z, 0.7 * this.sz, hit);
    if (Number.isFinite(r.x) && Number.isFinite(r.z)) { this.x = r.x; this.z = r.z; }
  }
  startFencePostClimb(fn, post) {
    const { nx, nz } = this._fenceFrame(fn);
    const side = ((this.x - fn.x) * nx + (this.z - fn.z) * nz) >= 0 ? 1 : -1;
    this.fenceClimb = {
      phase: 'up', fence: fn, px: post.x, pz: post.z, lx: post.lx, side, offT: 0,
      startX: this.x, startZ: this.z, banFence: null, banDx: 0, banDz: 0,
    };
    this.speed = 0;
  }
  updateFenceClimb(dt, input, world) {
    const fc = this.fenceClimb;
    const fn = fc?.fence;
    if (!fc || !fn || !this.alive || !Number.isFinite(this.x) || !Number.isFinite(this.y) || !Number.isFinite(this.z) || !Number.isFinite(fn.railY)) {
      this._abortFence(world);
      return;
    }
    const { tx, tz, nx, nz } = this._fenceFrame(fn);
    let mx = Number(input.mx) || 0, mz = Number(input.mz) || 0;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const mag = Math.hypot(mx, mz);
    const along = mx * tx + mz * tz;
    const perp = mx * nx + mz * nz;

    if (fc.phase === 'up') {
      if (this.squeezeHeld) { this._beginDown(world, fc, fc.side); return; }
      const sideOff = 0.22 * fc.side;
      this.x = damp(this.x, fc.px + nx * sideOff, 10, dt);
      this.z = damp(this.z, fc.pz + nz * sideOff, 10, dt);
      this.heading = dampAngle(this.heading, Math.atan2(fc.px - this.x, fc.pz - this.z), 10, dt);
      this.y = Math.min(fn.railY, this.y + 2.6 * dt);
      this.speed = 1.6;
      this.moving = true;
      if (this.y >= fn.railY - 0.01) {
        this.x = fc.px; this.z = fc.pz; this.y = fn.railY;
        fc.phase = 'rail';
        fc.offT = 0;
        const c2 = Math.cos(fn.rot || 0), s2 = Math.sin(fn.rot || 0);
        const dx = fc.px - fn.x, dz = fc.pz - fn.z;
        fc.lx = dx * c2 - dz * s2;
      }
      return;
    }

    if (fc.phase === 'rail') {
      this.y = fn.railY;
      const walkSp = this.sz * CONFIG.octopus.walkSpeed * 0.9;
      if (Math.abs(along) > 0.12) {
        const dir = Math.sign(along);
        fc.lx += along * walkSp * dt;
        this.speed = Math.abs(along) * walkSp;
        this.moving = true;
        this.heading = dampAngle(this.heading, Math.atan2(tx * dir, tz * dir), 12, dt);
      } else {
        this.speed = damp(this.speed, 0, 10, dt);
        this.moving = false;
      }
      if (Math.abs(fc.lx) > fn.halfLen) {
        const endLx = Math.sign(fc.lx || 1) * fn.halfLen;
        const endX = fn.x + tx * endLx, endZ = fn.z + tz * endLx;
        const near = world.fencesNear?.(endX, endZ) || [];
        const seen = new Set();
        let next = null, bestD = 1.4, nextLx = 0;
        for (const c of near) {
          const f2 = c.fence;
          if (!f2 || f2 === fn || seen.has(f2)) continue;
          seen.add(f2);
          if (fc.banFence === f2) {
            const dot = mx * (fc.banDx || 0) + mz * (fc.banDz || 0);
            if (dot >= -0.05) continue;
          }
          const railOk = Math.abs((f2.railY ?? 0) - (fn.railY ?? 0)) <= 1;
          const baseOk = Math.abs((f2.y ?? 0) - (fn.y ?? 0)) <= 1;
          if (!railOk && !baseOk) continue;
          const c2 = Math.cos(f2.rot || 0), s2 = Math.sin(f2.rot || 0);
          const dx2 = endX - f2.x, dz2 = endZ - f2.z;
          const raw = dx2 * c2 - dz2 * s2;
          const clx = clamp(raw, -f2.halfLen, f2.halfLen);
          const px2 = f2.x + clx * c2, pz2 = f2.z - clx * s2;
          const d2 = Math.hypot(endX - px2, endZ - pz2);
          if (d2 < bestD) { bestD = d2; next = f2; nextLx = clx; }
        }
        if (next) {
          fc.banFence = fn;
          fc.banDx = tx * Math.sign(fc.lx || 1);
          fc.banDz = tz * Math.sign(fc.lx || 1);
          fc.fence = next;
          fc.lx = Math.max(-next.halfLen + 0.12, Math.min(next.halfLen - 0.12, nextLx));
          const c2 = Math.cos(next.rot || 0), s2 = Math.sin(next.rot || 0);
          this.x = next.x + fc.lx * c2;
          this.z = next.z - fc.lx * s2;
          this.y = next.railY;
          fc.offT = 0;
          return;
        }
        const sign = Math.sign(fc.lx) || 1;
        const off = this._fenceOff(fn);
        fc.phase = 'rail';
        this.x = endX; this.z = endZ;
        const spot = this._pickLanding(world, {
          fence: fn, side: fc.side, startX: fc.startX, startZ: fc.startZ,
        }, fc.side);
        const beyond = { x: fn.x + tx * sign * (fn.halfLen + off), z: fn.z + tz * sign * (fn.halfLen + off) };
        const base = fn.y ?? 0;
        const use = this._fencePointOk(world, beyond.x, beyond.z, base) ? beyond : spot;
        fc.phase = 'down';
        fc.targetX = use.x; fc.targetZ = use.z; fc.downT = 0;
        return;
      }
      this.x = fn.x + tx * fc.lx;
      this.z = fn.z + tz * fc.lx;
      if (mag < 0.2) fc.settled = true;
      // Holding forward as you arrive stays on the rail. After you let go, either side steps down.
      const back = perp * (fc.side || 1);
      const sideHold = mag > 0.25 && Math.abs(perp) > Math.abs(along) * 1.05 && Math.abs(perp) > 0.55 && (fc.settled || back > 0.55);
      if (sideHold || this.squeezeHeld) {
        fc.offT += dt;
        if (fc.offT > 0.18 || this.squeezeHeld) {
          const dropSide = Math.abs(perp) > 0.1 ? Math.sign(perp) : fc.side;
          this._beginDown(world, fc, dropSide);
          return;
        }
      } else fc.offT = 0;
      return;
    }

    if (fc.phase === 'down') {
      fc.downT = (fc.downT || 0) + dt;
      const txp = fc.targetX, tzp = fc.targetZ;
      if (!Number.isFinite(txp) || !Number.isFinite(tzp) || fc.downT > 1.5) {
        this._finishFence(world, txp, tzp);
        return;
      }
      const groundY = Math.max(world.heightAt(txp, tzp), world.rockSurfaceAt?.(txp, tzp) ?? -1e9);
      this.x = damp(this.x, txp, 9, dt);
      this.z = damp(this.z, tzp, 9, dt);
      this.y = Math.max(groundY, this.y - 4.2 * dt);
      this.speed = 1.4;
      this.moving = true;
      if (this.y <= groundY + 0.04) this._finishFence(world, txp, tzp);
    }
  }
  startClimb(col, world) {
    const dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    let ex = this.x, ez = this.z, ok = false;
    for (let d = 0.6 * this.sz; d < 14; d += 0.5 * this.sz) {
      const x = this.x + dx * d, z = this.z + dz * d;
      let inside;
      if (col.r !== undefined) inside = Math.hypot(x - col.x, z - col.z) < col.r + 0.1;
      else if (col.ca != null) {
        const ox = x - col.x, oz = z - col.z;
        const lx = ox * col.ca - oz * col.cb, lz = ox * col.cb + oz * col.ca;
        inside = Math.abs(lx) < col.hw + 0.1 && Math.abs(lz) < col.hd + 0.1;
      } else inside = Math.abs(x - col.x) < col.hw + 0.1 && Math.abs(z - col.z) < col.hd + 0.1;
      if (!inside) { ex = x + dx * 0.9 * this.sz; ez = z + dz * 0.9 * this.sz; ok = true; break; }
    }
    if (!ok) { this.pushT = 0; return; }
    const hit = this._hit || (this._hit = { x: 0, z: 0, y: 0, hit: false });
    hit.y = this.y;
    hit.prevX = this.x;
    hit.prevZ = this.z;
    const r = world.resolve(ex, ez, 0.7 * this.sz, hit);
    if (r.hit) { this.pushT = -0.8; return; }                   // something solid on the far side: not a way across
    const h = col.h || 1.2;
    this.climb = { from: { x: this.x, z: this.z }, to: { x: ex, z: ez }, k: 0, dur: 0.8 + h * 0.35, h };
    this.climbEvent = col; this.pushT = 0;
  }
  updateSpecial(dt, input, world, water) {
    const A = CONFIG.abilities;
    this.speed = damp(this.speed, 0, 10, dt);
    if (this.carried) {
      const c = this.carried, by = c.by;
      c.t += dt;
      this.x = by.x + Math.sin(by.heading) * 0.7 * (by.scale || 1); this.z = by.z + Math.cos(by.heading) * 0.7 * (by.scale || 1);
      this.carryY = by.y + 2.5 * (by.scale || 1);
      this.health = Math.max(0, this.health - (A.carryDamage / A.carryTime) * diff().damage * (1 - combinedArmour(this.armor, 0, 0, this.shopArmor)) * dt);
      this.lastDamage = 'human';
      this.hurtFlash = Math.max(this.hurtFlash, 0.4);
      this.camoWanted = !!input.camo && this.energy > 0.5;
      if (c.t >= A.carryTime || this.camoWanted || by.dead) {
        // dropped a few metres away
        const a = Math.random() * 6.28;
        const hit = this._hit || (this._hit = { x: 0, z: 0, y: 0, hit: false });
        hit.y = this.y;
        hit.prevX = this.x;
        hit.prevZ = this.z;
        const r = world.resolve(this.x + Math.cos(a) * 7, this.z + Math.sin(a) * 7, 0.7 * this.sz, hit);
        this.x = r.x; this.z = r.z; this.carried = null; this.invuln = 1.6; this.carryY = null; this.shake = 0.6;
        if (by.release) by.release();
      }
    } else if (this.tunnel) {
      const T = this.tunnel;
      T.k += (A.tunnelSpeed * (T.wet ? 1.2 : 1) * dt) / Math.max(1, T.len);
      const k = Math.min(1, T.k);
      this.x = lerp(T.from.x, T.to.x, k); this.z = lerp(T.from.z, T.to.z, k);
      this._seaHold(world, T.from.x, T.from.z);
      this.heading = dampAngle(this.heading, Math.atan2(T.to.x - T.from.x, T.to.z - T.from.z), 14, dt);
      if (T.wet) this.health = Math.min(CONFIG.octopus.maxHealth, this.health + A.tunnelWetGain * dt);
      else this.health = Math.max(0, this.health - CONFIG.octopus.baseDryRate * 0.5 * dt);
      this.wetness = T.wet ? 1 : this.wetness;
      if (T.k >= 1) {
        const tight = !!T.tight;
        this.tunnel = null; this.invuln = 0.6;
        const dx = T.to.x - T.from.x, dz = T.to.z - T.from.z, l = Math.hypot(dx, dz) || 1;
        this.x = T.to.x + dx / l * 1.4 * this.sz; this.z = T.to.z + dz / l * 1.4 * this.sz;
        this._seaHold(world, T.to.x, T.to.z);
        if (tight && !this.reducedMotion) this.pop = 1;
      }
    } else if (this.climb) {
      const C = this.climb;
      C.k += dt / C.dur;
      const k = Math.min(1, C.k), e = k * k * (3 - 2 * k);
      this.x = lerp(C.from.x, C.to.x, e); this.z = lerp(C.from.z, C.to.z, e);
      this._seaHold(world, C.from.x, C.from.z);
      this.climbLift = Math.sin(Math.PI * k) * (C.h + 0.7 * this.sz);
      if (C.k >= 1) { this.climb = null; this.climbLift = 0; }
    }
    // dry out slowly while being handled / climbing (tunnels handled above)
    if (!this.tunnel && !this.carried) this.health = Math.max(0, this.health - CONFIG.octopus.baseDryRate * (world.dryMult ?? 1) * (1 + 0.9 * (world.harshAt?.(this.x, this.z) ?? 0)) * diff().dry * dt);
    if (this.health <= 0) { this.alive = false; this.camoWanted = false; this.tunnel = null; this.climb = null; this.fenceClimb = null; this.carried = null; this.speed = 0; }
    this.camoBlend = clamp(this.camoBlend + (this.camoWanted ? dt / CONFIG.camo.fadeTime : -dt / (CONFIG.camo.fadeTime * 0.6)), 0, 1);
    this.moving = false; this.sprinting = false;
  }
  /** height: ground, or free swimming (depth follows the camera pitch) in deep sea water; lifted while climbing / carried */
  updateVertical(dt, input, world) {
    // the Coralhaven plaza medallion is raised above the seabed: rest on its top instead of sinking into it
    const baseFloor = standHeightAt(world, this.x, this.z);
    // Solid Coralhaven terrace panels: never stay underneath one, rise onto its top (sideways pushes would shove shoppers off the market lip)
    if (baseFloor > this.y && !this.carried && !this.climb && !this.tunnel && terraceTopAt(world, this.x, this.z) != null) this.y = baseFloor;
    const rockY = world.rockSurfaceAt?.(this.x, this.z);
    const floor = rockY != null && rockY > baseFloor ? rockY : baseFloor;
    // `&&` returns false when climbing or tunnelling — that is not a deck, and it is not a height.
    let deckY = null;
    if (!this.carried && !this.climb && !this.tunnel) deckY = world.deckAt?.(this.x, this.z) ?? null;
    if (deckY != null) {
      this.swim = 0;
      this.dive = 0;
      this.y = deckY;
      return;
    }
    const depth = world.seaLevel - floor;
    const sea = this.alive && world.isSea(this.x, this.z) && depth > 0.9;
    this.swim = damp(this.swim, sea ? 1 : 0, 6, dt);
    if (!sea && this.swim < 0.01) this.swim = 0;   // the ease never reaches 0 by itself, and `!o.swim` gates squelch, flowers and scent
    let target = floor;
    if (sea) {
      const surfaceY = world.seaLevel - 0.35 * this.sz;
      const cruise = world.havenCruise?.(this.x, this.z);
      if (cruise != null) {
        const mid = world.seaLevel - cruise;
        const up = clamp((0.55 - (input.pitch ?? 0.42)) / 0.55, 0, 1);
        const down = clamp(((input.pitch ?? 0.42) - 0.55) / 0.7, 0, 1);
        const floorY = Math.max(floor + 0.4 * this.sz, world.seaLevel - Math.min(depth - 0.3, 11));
        target = lerp(lerp(mid, surfaceY, up), floorY, down);
        this.dive = damp(this.dive, clamp(down + (1 - up) * 0.45, 0, 1), 3, dt);
      } else {
        const dive = clamp(((input.pitch ?? 0.42) - 0.4) / 0.6, 0, 1);
        const deepY = Math.max(floor + 0.35 * this.sz, world.seaLevel - Math.min(depth - 0.3, 6));
        this.dive = damp(this.dive, dive, 3, dt);
        target = lerp(surfaceY, deepY, this.dive);
      }
    } else this.dive = damp(this.dive, 0, 5, dt);
    const rim = world.havenRimTop?.(this.x, this.z);
    if (rim != null && this.y >= rim - 0.35 && !this.carried && !this.climb && !this.tunnel && target < rim) target = rim;
    if (this.carryY != null && this.carried) target = this.carryY;
    const depthLeft = world.seaLevel - floor;
    const leaving = !sea && !this.carried && !this.climb && this.swim > 0.02 && depthLeft < 1.35;
    if (leaving) {
      // the shore is a low step, not a launch: sit on the sand and keep walking
      this.swim = 0;
      this.dive = 0;
      this.y = floor;
    } else this.y = this.swim > 0.02 || this.carried ? damp(this.y, target, this.carried ? 20 : 5, dt) : target;
    if (!sea && !this.carried && !this.climb && !this.tunnel && this.nookLift) this.y = floor + this.nookLift;
    if (this.climb) this.y = floor + (this.climbLift || 0);
    if (this.tunnel) this.y = floor - 0.2;
  }

  animate(dt) {
    const world = this.world;
    this.walkPhase += dt * (this.speed / this.sz * 1.1 + (this.alive ? 1.2 : 0));
    const dry = 1 - clamp(this.health / CONFIG.octopus.maxHealth, 0, 1);
    const camo = Math.max(this.camoBlend, 0.5 * this.mimicF);
    const died = this.alive ? 0 : clamp(this.deadT / 1.2, 0, 1);

    // colour: skin -> dry & pale -> grey when dead; camo blends toward the ground colour
    const ground = _ground.set(TERRAIN[this.terrain].color);
    this.camoColor.lerp(ground, 1 - Math.exp(-6 * dt));
    const col = this.mat.color;
    // colour drains toward grey as health falls: full colour at 100, grey near 0
    col.copy(SKIN).lerp(this.greyOf(SKIN, _grey), dry * 0.95).lerp(DEAD, died);
    // camouflage: blend toward ground colour (a touch darker, like a shadow-pattern)
    const camoTarget = _camoT.copy(this.camoColor).multiplyScalar(0.92);
    col.lerp(camoTarget, camo * 0.96);
    if (this.inkCharges > 0) col.lerp(INK_TINT, 0.18 * Math.min(1, this.inkCharges / 2));   // a full ink sac shows through the skin
    this.mat.roughness = lerp(0.3, 0.85, Math.max(dry * 0.8, camo));
    // the cream underside takes the same tint, from its own authored colour
    const belly = this.bellyMat.color;
    belly.copy(BELLY).lerp(this.greyOf(BELLY, _grey), dry * 0.95).lerp(DEAD, died);
    belly.lerp(camoTarget, camo * 0.96);
    if (this.inkCharges > 0) belly.lerp(INK_TINT, 0.18 * Math.min(1, this.inkCharges / 2));
    this.bellyMat.roughness = this.mat.roughness;

    // ---- blue rings: calm glow -> flashing warning display when threatened -> hidden when camouflaged ----
    this.flashT += dt * (6 + this.alarm * 10);
    const pulse = 0.5 + 0.5 * Math.sin(this.flashT * 2.2);
    const shimmer = 0.5 + 0.5 * Math.sin(this.walkPhase * 1.7 + 1.0);       // slow iridescent drift
    const alarm = this.alive ? this.alarm : 0;
    const vis = (1 - camo) * (1 - died);
    const ringColor = this.ringBlue.color;
    ringColor.copy(RING_BLUE).lerp(RING_FLASH, Math.max(shimmer * 0.25, alarm * pulse * 0.8)).lerp(this.greyOf(RING_BLUE, _grey), dry * 0.85);
    this.ringBlue.emissive.copy(ringColor);
    this.ringBlue.emissiveIntensity = (0.2 + 0.08 * shimmer + alarm * (0.05 + 0.5 * pulse)) * vis + 0.02;
    // when camouflaged the rings fade into the ground colour
    ringColor.lerp(camoTarget, camo * 0.9);
    this.ringBlue.emissive.lerp(camoTarget, camo * 0.9);
    // camouflage energy cue: while hidden the (dark) rings get lighter and lighter as the camo runs out
    const warn = camo * Math.pow(1 - clamp(this.energy / CONFIG.camo.maxEnergy, 0, 1), 1.15);
    ringColor.lerp(PALE, warn);
    this.ringBlue.emissive.lerp(PALE, warn);
    this.ringBlue.emissiveIntensity += warn * 0.9;
    // the venom bite is ready (and something is after us): the rings pulse; a flash when it comes back; a bright bloom when a baby is found
    const ready = this.biteCool <= 0 && this.alive;
    if (ready && this.wasCooling) this.readyFlash = 1;
    this.wasCooling = this.biteCool > 0;
    this.readyFlash = Math.max(0, (this.readyFlash || 0) - dt * 1.2); this.biteFlash = Math.max(0, (this.biteFlash || 0) - dt * 2.5); this.glowBoost = Math.max(0, (this.glowBoost || 0) - dt * 0.35);
    const readyPulse = ready && this.alarm > 0.25 ? 0.55 * (0.5 + 0.5 * Math.sin(this.flashT * 3.4)) * (1 - camo) : 0;
    if (this.lethalDose) { const k = 0.55 * (0.6 + 0.4 * Math.sin(this.flashT * 2.7)); ringColor.lerp(LETHAL_TINT, k); this.ringBlue.emissive.lerp(LETHAL_TINT, k); }   // t250u: a violet flicker = a lethal dose is ready
    if (this.venomReady) { ringColor.lerp(VENOM_TINT, 0.6 * (0.7 + 0.3 * Math.sin(this.flashT * 1.6))); this.ringBlue.emissive.lerp(VENOM_TINT, 0.6); }
    this.ringBlue.emissiveIntensity += this.feastF * (0.75 + 0.25 * Math.sin(this.flashT * 1.3)) * vis;
    this.ringBlue.emissiveIntensity += (readyPulse + this.readyFlash * 0.8 + this.biteFlash * 1.2 + this.glowBoost * 1.4) * (1 - died);
    this.ringBlue.color.multiplyScalar(0.45).lerp(DEAD, died * 0.8);
    this.mat.transparent = false;
    // the navy rim flashes with the rings and fades when camouflaged; the centres, eyes, beak, suckers and catchlights stay put
    this.ringBlack.color.copy(RING_EDGE).lerp(_camoD.copy(camoTarget).multiplyScalar(0.55), camo * 0.9).lerp(PALE_EDGE, warn * 0.65);
    this.ringBlack.emissive.copy(this.ringBlue.emissive);
    this.ringBlack.emissiveIntensity = this.ringBlue.emissiveIntensity;

    // the clips own the squash and the lunge. body.scale is only the tuck into a shell, and a slump when dead.
    this.nipT = Math.max(0, this.nipT - dt * 4);
    const hb = this.hideBlend;
    const shrink = 1 - 0.35 * hb;
    this.body.scale.set(shrink, shrink * (1 - died * 0.4), shrink);
    this.body.position.set(0, -0.04 * hb, 0);
    this.body.rotation.set(0, 0, 0);

    // the predator threat display: one pose, then back to whatever the octopus was doing
    if (alarm > 0.6 && !this._threatPlayed && !this.once) { this._threatPlayed = true; this.playOnce('threat'); }
    if (alarm < 0.15) this._threatPlayed = false;
    this.playLoco(this.pickLoco());
    if (!this.once && this.loco === 'walk') {
      const pace = CONFIG.octopus.walkSpeed * this.sz;
      this.actions.walk.timeScale = clamp(this.speed / Math.max(0.05, pace), 0.4, 1.8);
    } else if (!this.once && this.loco === 'swim') {
      const pace = CONFIG.octopus.walkSpeed * CONFIG.octopus.waterSpeedMult * CONFIG.abilities.swimSpeedMult * this.sz;
      this.actions.swim.timeScale = clamp(this.speed / Math.max(0.05, pace), 0.45, 1.7);
    }

    if (this.fenceClimb?.phase === 'up') {
      // Tilt body vertically against the fence post while climbing up
      { const l = Math.hypot(1, 0.25); this.tmpN.x = -Math.sin(this.heading) / l; this.tmpN.y = 0.25 / l; this.tmpN.z = -Math.cos(this.heading) / l; }
    } else if (this.fenceClimb?.phase === 'rail' || this.swim > 0.3 || this.carried) {
      (this.tmpN.x = 0, this.tmpN.y = 1, this.tmpN.z = 0, this.tmpN);
    } else if (world.walkSurfaceNormalAt) {
      world.walkSurfaceNormalAt(this.x, this.z, this.tmpN);
    } else {
      world.normalAt(this.x, this.z, this.tmpN);
    }
    if (!this._smN) this._smN = new THREE.Vector3(0, 1, 0);
    const nk = dt ? Math.min(1, 1 - Math.exp(-14 * dt)) : 1;
    this._smN.lerp(this.tmpN, nk).normalize();
    const n = this._smN;
    this.group.position.set(this.x, this.y, this.z);
    const q = _qN.setFromUnitVectors(_UP, _nV.set(n.x, n.y, n.z));
    const yaw = _qY.setFromAxisAngle(_UP, this.heading);
    this.group.quaternion.copy(q.multiply(yaw));

    const s0 = this.scoops[0], s1 = this.scoops[1];
    if (s0.on) { s0.t += dt; if (s0.t >= s0.dur) s0.on = false; }
    if (s1.on) { s1.t += dt; if (s1.t >= s1.dur) s1.on = false; }
    if (this.pollenT > 0) {
      this.pollenT = Math.max(0, this.pollenT - dt);
      this.pollenMat.color.copy(this.pollenCol);
    }
    this.mixer.update(dt);
    const dusted = this.pollenT > 0;
    if (dusted) {
      this.pollenMesh.visible = true;
      this.group.updateMatrixWorld(true);
      _pollenInv.copy(this.meshRoot.matrixWorld).invert();
      for (let i = 0; i < this.pollenBones.length; i++) {
        _pollenM.copy(this.pollenBones[i].matrixWorld).premultiply(_pollenInv);
        this.pollenMesh.setMatrixAt(i, _pollenM);
      }
      this.pollenMesh.instanceMatrix.needsUpdate = true;
      this._tipOn = true;
    } else if (this._tipOn) {
      this.pollenMesh.visible = false;
      this._tipOn = false;
    }
    // outlines fade with camouflage (an outline would give the hiding octopus away).
    // in the water a darker rim stays until the octopus is deeply camouflaged, so it does not vanish into the teal.
    const wet = !!this.waterKind;
    const showLine = this.hideBlend < 0.5 && (wet ? camo < 0.8 : camo < 0.45);
    if (wet && showLine) this.outlineMat.color.setHex(0x041018);
    else this.outlineMat.color.setHex(0x2a1a14);
    for (const h of this.outlines) h.visible = showLine;

    // invisible inside a pipe; the shrink above tucks the whole body into a shell
    this.group.visible = !this.tunnel;
    this.applyJuice(dt);
  }

  /** modest foot press, head bob, current lean, blink and a happy pop. Reduced motion holds the mesh still. */
  applyJuice(dt) {
    const base = 1 / this.sz;
    const reduced = !!this.reducedMotion;
    this.pop = Math.max(0, (this.pop || 0) - dt * 2.4);
    if (reduced) {
      this.meshRoot.scale.setScalar(base);
      this.meshRoot.position.y = 0;
      this.meshRoot.rotation.x = 0;
      if (this.eyeMat && this.eyeBase) this.eyeMat.color.copy(this.eyeBase);
      this.juice = { press: 0, bob: 0, lean: 0, blink: 0, pop: 0 };
      return;
    }
    const moving = this.alive && this.moving ? 1 : 0;
    const step = moving ? Math.abs(Math.sin(this.walkPhase * 2)) : 0;
    const press = step * 0.045;
    const bob = moving * Math.sin(this.walkPhase * 2) * 0.012;
    const lean = (this.swim > 0.25 ? 0.1 : 0.045) * moving * Math.min(1, this.speed / 1.6);
    this.blinkT = (this.blinkT || 0) + dt;
    if (this.blinkT > (this.blinkGap || 2.4)) {
      this.blinkT = 0;
      this.blinkHold = 0.09;
      this.blinkGap = 1.5 + 2.1 * (0.5 + 0.5 * Math.sin((this.distance || 0) * 0.31 + this.walkPhase * 0.17));
    }
    this.blinkHold = Math.max(0, (this.blinkHold || 0) - dt);
    const blink = this.blinkHold > 0 ? 1 : 0;
    const pop = this.pop || 0;
    const flat = this.squeezeHeld ? 0.22 : 0;
    const curl = this.restF > 0.5 && !this.squeezeHeld ? 0.12 * this.restF : 0;
    const sy = base * (1 - press * 0.55 + pop * 0.07 - flat - curl);
    const sx = base * (1 + press * 0.28 + pop * 0.05 + flat * 0.45);
    this.meshRoot.scale.set(sx, sy, sx);
    this.meshRoot.position.y = bob + pop * 0.015;
    this.meshRoot.rotation.x = lean - curl * 1.4;
    if (this.eyeMat && this.eyeBase) this.eyeMat.color.copy(this.eyeBase).multiplyScalar(blink ? 0.2 : 1);
    this.juice = { press, bob, lean, blink, pop };
  }
}
