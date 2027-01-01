// =====================================================================
//  Game - ties world, octopus, predators, camera, HUD and audio together.
// =====================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { WorldData } from './world/worldData.js';
import { WorldView, FOG_COLOR } from './world/worldView.js';
import { setFade, FADE } from './world/fade.js';
import { Octopus } from './entities/octopus.js';
import { PredatorManager } from './entities/predators.js';
import { NpcManager } from './entities/npcs.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { GameAudio } from './audio.js';
import { Music } from './systems/music.js';
import { Progress } from './systems/progress.js';
import { Environment } from './systems/environment.js';
import { Atmosphere } from './systems/atmosphere.js';
import { dailySeed } from './util/daily.js';
import { CarManager } from './entities/cars.js';
import { Collectibles } from './systems/collect.js';
import { Flowers } from './systems/flowers.js';
import { Effects } from './systems/effects.js';
import { Gatherer } from './systems/gather.js';
import { Abilities } from './systems/abilities.js';
import { Inventory, FX, POLLEN, POLLEN_COLOR, loreOf, pollenOf } from './systems/items.js';
import { Satchel } from './ui/satchel.js';
import { FactoryLockUI } from './ui/factoryLock.js';
import { DialogueUI } from './ui/dialogue.js';
import { Clock } from './ui/clock.js';
import { MiniMap } from './ui/minimap.js';
import { Compass } from './ui/compass.js';
import { PlayHud, objectiveView as buildObjective, quickSlots } from './ui/playhud.js';
import { Journal, TABS } from './systems/journal.js';
import { Plankton } from './systems/plankton.js';
import { Levels } from './systems/levels.js';
import { Shimmer } from './systems/shimmer.js';
import { SeaBeat } from './systems/seabeat.js';
import { Critters } from './systems/critters.js';
import { Reef } from './systems/reef.js';
import { Decor } from './systems/decor.js';
import { Places } from './systems/places.js';
import { RareFinds } from './systems/rares.js';
import { TOON } from './world/toon.js';
import { TIER, PEOPLE, BITE, killTier, nipsFor, killXP, lethal } from './systems/combat.js';
import { BIOMES, BIOME_INFO } from './world/biomes.js';
import { DevTools } from './systems/devfly.js';
import { snapshot, applySave, writeSave, clearSave, encodeCode, decodeCode, exploreCell, unpackCell } from './systems/save.js';
import { OpeningBeat } from './systems/opening.js';
import { InkDecoy } from './systems/decoy.js';
import { Haul } from './systems/haul.js';
import { Toys } from './systems/toys.js';
import { Nooks } from './systems/nooks.js';
import { EwokCaves } from './systems/ewokCaves.js';
import { SeaCaves } from './world/seaCaves.js';
import { Guide } from './systems/guide.js';
import { jettyDeckAt } from './world/jettyModel.js';
import { todayKey, favourFor, favourById, stampDay } from './systems/tide.js';
import { emptyMissions, FINALE_REWARD, grantStoryReward, onEvent, tick as missionTick, missionById, progressLabel, npcMark as npcMarkOf, noteStepCues, stepStatus, stepWhere, trackedId, reconcileCrafts, activeNext, npcById } from './systems/missions.js';
import { rewardEntries } from './systems/rewardInfo.js';
import { begin as beginTalk, act as actTalk } from './systems/dialogue.js';
import { emptyCaseFile, syncClues, hasAllClues, orderedCode, clueByElder } from './systems/caseFile.js';
import { canUseLock, checkLock, correctWheels, emptyWheels, DOOR_OPEN_ANGLE, factoryDoorPoint } from './systems/factoryLock.js';
import { emptyFactoryInterior, VALVES, PARTS, toxinFillMult, inToxinPool, inCleanBasin, inWing2, nearValve, nearPart, nearExit, FACTORY_SPAWN } from './systems/factoryInterior.js';
import { emptyFiltration, filtrationSite, foundationLine, advanceFiltration as stepFiltration, jumpFiltration, riverColour } from './systems/filtration.js';
import { emptyFinale, lavaEntranceSite, entranceLocal, entranceReturn, createLavaProxy, clampLavaCamera, lavaNearDrop, lavaNearExitTalk, lavaWalksOut, ALCOVE_PROMPT, ENTER_PROMPT, LEAVE_PROMPT, DROP_PROMPT, INSPECT_LINE, BLOCKED_LINE, DROP_TOAST, HERO_TOAST, FINALE_LINES, WARM_LINES } from './systems/finale.js';
import { createFiltration } from './world/filtrationModel.js';
import { createLavaEntrance, createLavaCavern, installLavaCavernFromUrl, lavaCavernAssetUrl } from './world/lavaModel.js';
import { createCelebration } from './world/celebration.js';
import { createFactoryProxy, clampFactoryCamera, factoryFloor } from './world/factoryInteriorColliders.js';
import { installInteriorFromUrl, createFactoryInterior, interiorAssetUrl } from './world/factoryInteriorModel.js';
import { openFactoryDoorCollider, keepOutsideFactory, clampFactoryExteriorCamera } from './world/factoryColliders.js';
import { carveCamps } from './world/npcCamps.js';
import { Village } from './world/village.js';
import { MarketPanel } from './ui/market.js';
import { ChestPanel } from './ui/chest.js';
import { ArmourPanel } from './ui/armour.js';
import { AbilityPanel } from './ui/ability.js';
import { PlotDecorPanel } from './ui/plotDecor.js';
import { emptyMarket, emptyArmour, emptyChest, clampPearls, armourCut, armourSwim, armourTier } from './systems/market.js';
import { emptyPowers, cooldownOf, staminaOf, burstSeconds, addRangeScore, bestRange, RANGE_SECONDS } from './systems/powers.js';
import { strikeTarget } from './world/rangeDress.js';
import { WorldEvents } from './systems/events.js';
import { PhotoMode } from './ui/photo.js';
import { WaypointMark } from './world/waypointMark.js';
import { ROCK, clampToWalk } from './world/bands.js';
import { clamp, damp, lerp, mulberry32, frameDt } from './util/rng.js';
const _fadeT = new THREE.Vector3(), _camOff = new THREE.Vector3(), _camWant = new THREE.Vector3();   // (t241u: camera scratch, no per-frame allocation)

const TRAIL_MAX = 1200;
const CAUSE = { dry: 'The octopus dried out', gull: 'Pecked by a seagull', cat: 'Caught by a cat', dog: 'Chased down by a dog', fox: 'Caught by a fox', crab: 'Pinched by a crab', eagle: 'Snatched by an eagle', human: 'Picked up by a person', car: 'Hit by a car', magpie: 'Swooped by a magpie', kookaburra: 'Swooped by a kookaburra' };

export class Game {
  /** the map's dotted wander-trail: a point every 8 m, thinned (every other point dropped) when it grows past the cap */
  recordTrail(x, z) {
    const t = this.trail, n = t.length;
    if (n && (x - t[n - 2]) ** 2 + (z - t[n - 1]) ** 2 < 64) return;
    t.push(Math.round(x), Math.round(z));
    if (t.length > TRAIL_MAX * 2) { const k = []; for (let i = 0; i < t.length; i += 4) k.push(t[i], t[i + 1]); this.trail = k; }
  }
  constructor(canvas, params) {
    this.canvas = canvas;
    this.params = params;
    this.frame = 0;
    this.state = 'menu';
    this.runTime = 0;
    this.fps = 60;
    // t248u soft toon look: phones / tablets (touch only) get a lighter setup - no shadow map (blob shadows instead) and a lower
    // pixel-ratio cap; everyone gets toon materials and a hue-preserving tone curve (ACES greyed the saturated palette).
    this.mobile = params.get('mobile') === '1' || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
    document.body.classList.toggle('is-mobile', !!this.mobile);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.mobile || (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? CONFIG.graphics.mobilePixelRatioCap : CONFIG.graphics.pixelRatioCap));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    if (params.get('size')) CONFIG.worldSize = Math.max(800, Math.min(4800, Math.round(Number(params.get('size')) / 100) * 100 || CONFIG.worldSize));
    this.shadows = params.get('shadows') === '1' || (params.get('shadows') !== '0' && CONFIG.graphics.shadows && !this.mobile);
    CONFIG.graphics.shadows = this.shadows;             // read by the world view / predators / cars when they decide who casts
    this.renderer.shadowMap.enabled = this.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;  // (was PCFSoft: soft toon bands do the softening, a 4-tap PCF is enough)
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG_COLOR, CONFIG.graphics.fogNear, CONFIG.graphics.fogFar);
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.22, 1100);
    this.hud = new Hud();
    this.armPlay(false);
    this.input = new Input(canvas);
    this.audio = new GameAudio();
    this._croakHeard = 0;
    this._chirpHeard = 0;
    this.music = new Music();
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8d8466, 1.35);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.position.set(60, 90, 40);
    if (this.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(CONFIG.graphics.shadowMapSize, CONFIG.graphics.shadowMapSize);
      const R = CONFIG.graphics.shadowRange, sc = this.sun.shadow.camera; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = 260;
      this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.4;
    }
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.buildSky();
    this.atmo = new Atmosphere(this);
    this.camPos = new THREE.Vector3();
    this.camInit = false;
    this.clock = new THREE.Clock();
    this.deadShown = false;
    this.progress = new Progress();
    this.inv = new Inventory();
    this.inv.onCraft = (r, all) => { this.levels.did('craft', { all }); this.journal.seeItem(r.out); if (r.out === 'rainbow') this.levels.did('rainbow'); this.quest('craft', { id: r.out }); };
    this.levels = new Levels(); this.levels.allBiomes = BIOMES.length; this.freshBadges = new Set();
    this.journal = new Journal();
    this.shimmer = new Shimmer(this.scene);
    this.seaBeat = new SeaBeat(this.scene);
    this.opening = new OpeningBeat(this.scene);
    this.decoy = new InkDecoy(this.scene);
    this.haul = new Haul(this);
    this.toys = new Toys(this);
    this.nooks = new Nooks(this);
    this.explored = new Set(); this.trail = []; this.saveT = 0; this.pendingSave = null;
    // saves are for the real game: a fixed ?seed= / ?daily world (tests, sharing a link) never reads or overwrites the one in the browser
    this.saveEnabled = !params.has('seed') && !params.has('daily') && !params.has('nosave');
    this.satchelOpen = false; this._suspendTick = false;
    this.satchel = new Satchel(this.hud.el.satchel, this);
    this.tideClock = new Clock(this.hud.el.clock);
    this.minimap = new MiniMap(this.hud.el.minimap, this);
    this.compass = new Compass(document.body);
    this.compass.setVisible(false);
    this.waypoint = null;
    this._stepSeen = null;
    this.waypointMark = new WaypointMark(this.scene);
    this.guide = new Guide(this);
    this.playHud = new PlayHud(document.getElementById('play-hud'), this);
    this.dialogue = new DialogueUI(this);
    this.stalls = emptyMarket();
    this.marketOpen = false;
    this.marketUi = new MarketPanel(this);
    this.chestOpen = false;
    this.chestUi = new ChestPanel(this);
    this.armourOpen = false;
    this.armourUi = new ArmourPanel(this);
    this.abilityOpen = false;
    this.abilityUi = new AbilityPanel(this);
    this.plotDecorOpen = false;
    this.plotDecorUi = new PlotDecorPanel(this);
    this.plotDecor = [];
    this.pearls = 0;
    this.chest = emptyChest();
    this.armour = emptyArmour();
    this.pearlGot = [];
    this.powers = emptyPowers();
    this.powerCool = { inkCannon: 0, bubbleCannon: 0, superBurst: 0 };
    this.rangeBest = 0;
    this.rangeOn = false;
    this.rangeLeft = 0;
    this.rangeScore = 0;
    this.shots = [];
    this._atRange = false;
    this.missions = emptyMissions();
    this.caseFile = emptyCaseFile(CONFIG.worldSeed);
    this.factoryUnlocked = false;
    this.factoryWheels = emptyWheels();
    this.factoryLockOpen = false;
    this.factoryLockUi = new FactoryLockUI(this);
    this.factoryInterior = emptyFactoryInterior();
    this.filtration = emptyFiltration();
    this.filtrationSite = null;
    this._filtrationView = null;
    this._filtrationSeated = false;
    this._filtrationCols = null;
    this.finale = emptyFinale();
    this.lavaSite = null;
    this._lavaEntrance = null;
    this._lavaCavern = null;
    this._lavaSeated = false;
    this._lavaCol = null;
    this._lavaInside = false;
    this._lavaOutdoor = null;
    this._lavaLoading = null;
    this._lavaReady = false;
    this._lavaPhase = null;
    this._lavaPhaseT = 0;
    this._pendingLavaEnter = false;
    this._lavaExitArmed = false;
    this._finaleFanfare = false;
    this.lavaProxy = createLavaProxy();
    this._celebration = null;
    this._factoryInside = false;
    this._factoryOutdoor = null;
    this._factoryView = null;
    this._factoryLoading = null;
    this._facPhase = null;
    this._facPhaseT = 0;
    this._pendingFactoryEnter = false;
    this._toxin = 0;
    this._exitArmed = false;
    this._grateTold = false;
    this._basinSaid = false;
    this._toxinWarned = false;
    this._factoryIntroSaid = false;
    this._humQuiet = 0;
    this.factoryProxy = createFactoryProxy(() => this.octopus?.y || 0);
    this._doorMsgAt = -100;
    this.session = null;
    this.talking = false;
    document.getElementById('mission-pin')?.addEventListener('click', () => { this._pinFold = !this._pinFold; this.updatePin(); });
    this.plankton = new Plankton(this.scene);
    this.reef = new Reef(this.scene);
    this.decor = new Decor(this);
    this.seaMoment = null;
    window.addEventListener('resize', () => this.resize());
    // a lost GL context draws nothing; let the browser restore it, and if it does not, reload quietly (the save is already on disk)
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this._glLost) return;
      this._glLost = true;
      try { this.saveNow('gl'); } catch { /* a half-built world or blocked storage */ }
      this._glTimer = setTimeout(() => { try { location.reload(); } catch { /* not a browser */ } }, 700);
    }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      this._glLost = false;
      if (this._glTimer) { clearTimeout(this._glTimer); this._glTimer = null; }
      try { this.clock.getDelta(); this.resize(); } catch { /* the reload covers a restore that cannot rebuild buffers */ }
      if (!this.raf) this.raf = requestAnimationFrame(this.tick);
    }, false);
    this.resize();
    this.paused = false;
    this.initSettings();
    this.input.onLockChange = (locked) => this.onLockChange(locked);
    this.dev = new DevTools(this);
    this.photo = new PhotoMode(this);
    this.onFirstDen = () => { if (this.markFirst('den')) this.feelPop(); };
    this.hud.el.pause.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('#keys')) return;   // the controls list is for reading, not clicking
      // Phones and tablets have no pointer lock, so requestLock() does nothing and the pause menu stayed open.
      // Resume straight away when the pointer cannot be locked; desktop still resumes when the lock returns.
      const i = this.input;
      if (this.paused && this.state === 'playing' && (!i.lockSupported || i.lockFailed)) { this.setPaused(false); return; }
      i.requestLock();
    });   // the controls list is for reading, not clicking
    this.input.onKey = (e) => {
      if (this.dev?.key(e)) return;                 // dev tools: Enter opens the command box; while flying they take every key
      if (e.code === 'KeyN' && !e.repeat && this.state !== 'menu') this.cycleSound();
      if (this.factoryLockOpen) { this.factoryLockUi?.onKey(e); return; }
      if (this.satchelOpen) { this.satchelKey(e); return; }
      if (e.code === 'KeyP' && !e.repeat && (this.state === 'playing' || this.photo?.on)) {
        this.input.pressed.delete('KeyP');
        if (!this.session && !this.marketOpen && !this.chestOpen && !this.armourOpen && !this.abilityOpen && !this.plotDecorOpen && !this.factoryLockOpen && !this.paused && !this.dev?.busy) {
          if (this.photo?.on) this.photo.exit();
          else this.photo?.enter();
        }
        return;
      }
      if (e.code === 'Escape' && this.photo?.on) {
        this.input.pressed.delete('Escape');
        this._photoLeave = true;
        this.photo.exit();
        return;
      }
      if (e.code === 'Escape' && !e.repeat && this.marketOpen) {
        this.input.pressed.delete('Escape');
        this.closeMarket();
        return;
      }
      if (e.code === 'Escape' && !e.repeat && (this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen)) {
        this.input.pressed.delete('Escape');
        if (this.chestOpen) this.closeChest();
        if (this.armourOpen) this.closeArmour();
        if (this.abilityOpen) this.closeAbility();
        if (this.plotDecorOpen) this.closePlotDecor();
        return;
      }
      if (e.code === 'Escape' && !e.repeat && this.session) {
        this.input.pressed.delete('Escape');
        this.closeTalk();
        return;
      }
      if (e.code === 'Escape' && !e.repeat && this.state === 'playing') {
        this.input.pressed.delete('Escape');
        // Esc toggles pause even when the browser never reports the pointer unlock.
        if (this.input.isLocked) {
          this._escAt = performance.now();
          this.setPaused(!this.paused);
          this.input.releaseLock();
          return;
        }
        if (this.paused && this._lockPauseAt && performance.now() - this._lockPauseAt < 280) return;
        if (this.paused) this.setPaused(false);
        else this.setPaused(true);
        return;
      }
      if (e.code === 'KeyG' && !e.repeat && this.state === 'playing') {
        const tag = e.target?.tagName;
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;
        if (!typing && !this.satchelOpen && !this.session && !this.marketOpen && !this.chestOpen && !this.armourOpen && !this.abilityOpen && !this.plotDecorOpen && !this.factoryLockOpen && !this.photo?.on && !this.paused && !this.dev?.busy) {
          this.input.pressed.delete('KeyG');
          this.guide?.toggle();
        }
        return;
      }
      if (e.code === 'KeyM' && !e.repeat && this.state === 'playing') { this.toggleMini(); return; }
      if (/^Digit[1-4]$/.test(e.code) && !e.repeat && this.state === 'playing' && !this.satchelOpen && !this.session && !this.marketOpen && !this.chestOpen && !this.armourOpen && !this.abilityOpen && !this.plotDecorOpen && !this.factoryLockOpen && !this.photo?.on && !this.paused) {
        this.useQuick(+e.code.slice(5) - 1);
        return;
      }
      if (e.code === 'Tab' && !e.repeat && this.state === 'playing') {
        if (this.marketOpen) this.closeMarket();
        if (this.chestOpen) this.closeChest();
        if (this.armourOpen) this.closeArmour();
        if (this.abilityOpen) this.closeAbility();
        if (this.plotDecorOpen) this.closePlotDecor();
        this.openSatchel();
        return;
      }
      // press any (real) key to start
      if (this.state === 'menu' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(F\d+|Tab|Escape|Shift.*|Control.*|Alt.*|Meta.*|CapsLock)$/.test(e.code)) this.begin();
      if (e.code === 'KeyR' && this.state !== 'playing' && this.state !== 'menu') {
        if (this.state === 'dead') this.returnToCoralhaven();
        else this.restart();
      }
    };
    this.hud.el.play.addEventListener('click', (e) => { this.begin(); if (e.shiftKey && !this.daily) { this.daily = true; this.saveSettings(); this.restart(); } });
    this.hud.el.opts.addEventListener('click', (e) => {
      e.stopPropagation();                                    // chips must not count as "click to resume"
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.diff) this.setDifficulty(b.dataset.diff);
      else if (b === this.hud.el.daily) { this.daily = !this.daily; this.saveSettings(); this.newRun(); }
      else if (b === this.hud.el.newWorld) this.newRun();
      else if (b === this.hud.el.copy) this.copyCode();
      else if (b === this.hud.el.paste) this.togglePaste();
    });
    this.hud.el.motion?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.reduced = !this.reduced;
      this.saveSettings();
    });
    this.hud.el.restart.addEventListener('click', () => {
      if (this.state === 'dead') this.returnToCoralhaven();
      else this.restart();
    });
    const ci = this.hud.el.codeIn;
    ci.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.applyCode(ci.value); });
    ci.addEventListener('keyup', (e) => e.stopPropagation());
    ci.addEventListener('paste', () => setTimeout(() => { if (/^\s*OCTO[01]-/.test(ci.value)) this.applyCode(ci.value); }, 0));
    // keep the save fresh when the page is hidden or closed
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.saveNow('hidden'); });
    window.addEventListener('pagehide', () => this.saveNow('hide'));
    window.addEventListener('beforeunload', () => this.saveNow('unload'));
    this.hud.el.start.addEventListener('click', () => this.begin());
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(900, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x4d9de0) }, mid: { value: new THREE.Color(0x9fd0f0) }, horizon: { value: new THREE.Color(FOG_COLOR) } },
      vertexShader: `varying vec3 vP;
void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; varying vec3 vP;
void main(){
  float h = normalize(vP).y;
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.18, h));
  c = mix(c, top, smoothstep(0.15, 0.75, h));
  if (h < 0.0) c = horizon;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
    });
    this.sky = new THREE.Mesh(geo, this.skyMat);
    this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.getDrawingBufferSize(TOON.uRes.value);
    TOON.uOutlinePx.value = 1.4 * this.renderer.getPixelRatio();
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ settings (difficulty / daily seed)
  initSettings() {
    let st = {}; try { st = JSON.parse(localStorage.getItem('octo.settings') || '{}'); } catch { /* storage unavailable */ }
    const d = (this.params.get('difficulty') || st.difficulty || CONFIG.difficulty || 'normal').toLowerCase();
    CONFIG.difficulty = CONFIG.difficulties[d] ? d : 'normal';
    this.daily = this.params.has('daily') ? this.params.get('daily') !== '0' : !!st.daily;
    this.minimapOn = st.minimap !== false;
    let preferStill = false;
    try { preferStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* no matchMedia */ }
    this.reduced = typeof st.reduced === 'boolean' ? st.reduced : preferStill;
    this.hud.setOptions({ difficulty: CONFIG.difficulty, daily: this.daily, reduced: this.reduced });
    this.minimap?.setOn(this.minimapOn);
  }
  saveSettings() {
    this.hud.setOptions({ difficulty: CONFIG.difficulty, daily: this.daily, reduced: this.reduced });
    try { localStorage.setItem('octo.settings', JSON.stringify({ difficulty: CONFIG.difficulty, daily: this.daily, minimap: !!this.minimapOn, reduced: !!this.reduced })); } catch { /* ignore */ }
  }
  toggleMini() {
    this.minimapOn = !this.minimapOn;
    this.saveSettings();
    this.minimap?.setOn(this.minimapOn);
    if (this.minimapOn) this.compassPing();
  }
  setDifficulty(d) { if (!CONFIG.difficulties[d]) return; CONFIG.difficulty = d; this.saveSettings(); }
  /** pause-menu: leave the pause overlay and begin again somewhere else in the (one) world; Daily gives the day's shared start */
  newRun() { this.restart(); }

  /** a fresh swim starts just south of the Coralhaven arch, looking through it at Nana Pearl and the channel home */
  placeCoralhaven(rnd) {
    const plan = this.village?.plan, w = this.world;
    const arch = plan?.arch;
    if (!plan || !arch || !w) return w?.pickSpawn(rnd);
    this._spawnN = (this._spawnN || 0) + 1;
    const n = this._spawnN;
    let x = arch.x + (rnd() - 0.5) * 1.2 + (n % 2 ? 0.38 : -0.38);
    let z = arch.z + 4.35 + rnd() * 1.15 + (n % 3) * 0.22;
    const last = this._lastSpawn;
    if (last && Math.hypot(x - last.x, z - last.z) < 0.45) x += x >= arch.x ? 0.7 : -0.7;
    for (let i = 0; i < 8 && !(w.isSea(x, z) && !w._blocked?.(x, z, 0.55)); i++) z -= 0.35;
    if (!w.isSea(x, z)) { x = arch.x; z = arch.z + 4.6; }
    w.setSpawn(x, z);
    this._lastSpawn = { x: w.start.x, z: w.start.z };
    const dx = arch.x - w.start.x, dz = arch.z - w.start.z;
    this._faceYaw = Math.atan2(-dx, -dz);
    return w.start;
  }

  /** back on the plaza, same world, same satchel. Health, moisture and stamina come back. */
  returnToCoralhaven() {
    const o = this.octopus, w = this.world, plan = this.village?.plan;
    if (!o || !w || !plan) { this.restart(); return; }
    const arch = plan.arch;
    const x = arch ? arch.x : plan.x;
    const z = arch ? arch.z + 4.8 : plan.z + 8;
    o.x = x; o.z = z;
    o.y = w.heightAt(x, z) + 1.15;
    o.alive = true;
    o.health = CONFIG.octopus.maxHealth;
    o.energy = CONFIG.camo.maxEnergy;
    o.staminaMax = o.staminaMax || 100;
    o.stamina = o.staminaMax;
    o.deadT = 0;
    o.speed = 0;
    o.swim = 1;
    o.dive = 0.45;
    o.hiddenIn = null;
    o.tunnel = null;
    o.climb = null;
    o.carried = null;
    o.camoWanted = false;
    o.hurtFlash = 0;
    const dx = (arch ? arch.x : plan.x) - o.x, dz = (arch ? arch.z : plan.z) - o.z;
    const yaw = Math.atan2(-dx, -dz);
    o.heading = yaw;
    this.input.yaw = yaw;
    this.input.looked = false;
    this._faceYaw = yaw;
    this.inland = false;
    this.seaMoment = null;
    this.panYaw = 0;
    const fade = document.getElementById('fade');
    if (fade) fade.style.opacity = '0';
    this.state = 'playing';
    this.deadShown = false;
    this.hud.setEndVisible(false);
    this.input.requestLock();
    if (o.group) o.group.position.set(o.x, o.y, o.z);
    this.saveSoon?.('haven');
  }

  // ------------------------------------------------------------------ worlds
  newWorld(seed, save = null) {
    this.setFactoryCutaway(false);
    const hadWorld = this.hadWorld;
    if (this.view) { this.events?.dispose(); this.events = null; this.village?.dispose(); this.village = null; this.marketOpen = false; this.marketUi?.close(); this.npcs?.dispose(); this.session = null; this.talking = false; this.dialogue?.hide(); this.ewokCaves?.dispose(); this.ewokCaves = null; this.seaCaves?.dispose(); this.seaCaves = null; this.places?.dispose(); this.rares?.dispose(); this.decor?.clear(); this.view.dispose(); this.predators.dispose(); this.cars?.dispose(); this.collect?.dispose(); this.fx?.dispose(); this.flowers?.dispose(); this.abilities?.dispose(); this.gather?.dispose(); this.critters?.dispose(); }
    // ONE fixed world for everyone (CONFIG.worldSeed); ?seed= is a dev/debug override only. Each new game starts somewhere else in it.
    const dbg = this.params.get('seed') ? Number(this.params.get('seed')) : CONFIG.seed;
    const s = seed ?? dbg ?? CONFIG.worldSeed;
    this.hadWorld = true;
    const g0 = performance.now();
    this.world = new WorldData(s);
    carveCamps(this.world);
    this.genMs = performance.now() - g0;
    this.reef.bind(this.world);
    this.village = new Village(this.scene);
    this.village.rebuild(this.world);
    this.events = new WorldEvents(this.scene);
    // where this game begins: a saved position, the day's shared start, or Coralhaven in front of the arch
    if (save?.octo && !save.fresh) this.world.setSpawn(save.octo.x, save.octo.z);
    else if (this.daily) this.world.pickSpawn(mulberry32(dailySeed()));
    else this.placeCoralhaven(mulberry32((Math.random() * 4294967296) >>> 0));
    this.view = new WorldView(this.world, this.scene, { shadows: this.shadows, mobile: this.mobile });
    if (!this.octopus) this.octopus = new Octopus(this.world, this.scene); else this.octopus.reset(this.world);
    this.env = new Environment(this.world);
    this.atmo.attachGlow(this.octopus.group);
    this.predators = new PredatorManager(this.world, this.scene);
    this.cars = new CarManager(this.world, this.scene);
    this.fx = new Effects(this.world, this.scene);
    this.progress.reset();
    this.collect = new Collectibles(this.world, this.scene, this.progress, this.audio);
    this.flowers = new Flowers(this.world, this.scene, this.audio);
    this.flowers.onPollen = (id, hex, x, y, z) => this.collectPollen(id, hex, x, y, z);
    this.inv.reset();
    this.gather = new Gatherer(this.world, this.scene, this.audio, this.mobile);
    this.gather.onTouch = (g) => {
      const name = loreOf(g.kind)?.name || 'item';
      this.playHud?.pop('+1 ' + name);
    };
    this.gather.onPick = (g) => {
      this.inv.add(g.kind);
      this.audio.scoopChain(this.runTime);
      if (!this.reduced && this.octopus) this.octopus.pop = Math.min(1, 0.22 + (this.audio.scoopN || 1) * 0.07);
      this.audio.gather(g.x, g.y, g.z);
      this.levels.did('gather');
      const name = loreOf(g.kind)?.name || 'item';
      const fresh = this.journal.seeItem(g.kind);
      if (fresh) this.notice('First Discovery: ' + name, 'find');
    };
    this.abilities = new Abilities(this, this.gather);
    this.critters = new Critters(this.world, this.scene, this.mobile);
    this.world.scent = []; this.lastScent = null;
    this.runTime = 0; this.deadShown = false; this.threat = 0;
    this.progress.reset(); this.seaMoment = null; this.grottoMoment = null; this.panYaw = 0;
    this.levels.reset(); this.levels.allBiomes = BIOMES.length; this.freshBadges.clear(); this.lv = { babies: 0, shells: 0, cowries: 0, biomeT: 0, rain: 0, chased: false, calmT: 0 };
    this.journal.reset();
    this.missions = emptyMissions();
    this.caseFile = emptyCaseFile(s);
    this.factoryUnlocked = false;
    this.factoryWheels = emptyWheels();
    this._lockAnswer = null;
    this.factoryLockOpen = false;
    this._lockWobble = false;
    this.factoryLockUi?.close();
    this.factoryInterior = emptyFactoryInterior();
    this.filtration = emptyFiltration();
    this.filtrationSite = null;
    this._filtrationSeated = false;
    this._filtrationCols = null;
    if (this._filtrationView) { this._filtrationView.dispose(); this._filtrationView = null; }
    this.finale = emptyFinale();
    this.lavaSite = null;
    this._lavaSeated = false;
    this._lavaCol = null;
    this._lavaInside = false;
    this._lavaOutdoor = null;
    this._lavaPhase = null;
    this._lavaPhaseT = 0;
    this._pendingLavaEnter = false;
    this._lavaExitArmed = false;
    this._finaleFanfare = false;
    if (this._lavaEntrance) { this._lavaEntrance.dispose(); this._lavaEntrance = null; }
    if (this._lavaCavern) this._lavaCavern.group.visible = false;
    this._factoryInside = false;
    this._factoryOutdoor = null;
    this._facPhase = null;
    this._facPhaseT = 0;
    this._pendingFactoryEnter = false;
    this._toxin = 0;
    this._exitArmed = false;
    this._grateTold = false;
    this._basinSaid = false;
    this._toxinWarned = false;
    this._factoryIntroSaid = false;
    this._humQuiet = 0;
    if (this._factoryView) { this._factoryView.group.visible = false; this._factoryView.snap(this.factoryInterior); }
    if (this.input) this.input.suppressLook = false;
    this.waypoint = null;
    this._stepSeen = null;
    this.stalls = emptyMarket();
    this.pearls = 0;
    this.chest = emptyChest();
    this.armour = emptyArmour();
    this.pearlGot = [];
    this.marketOpen = false;
    this.chestOpen = false;
    this.armourOpen = false;
    this.abilityOpen = false;
    this.plotDecorOpen = false;
    this.plotDecor = [];
    this.powers = emptyPowers();
    this.powerCool = { inkCannon: 0, bubbleCannon: 0, superBurst: 0 };
    this.rangeBest = 0;
    this.rangeOn = false;
    this.rangeLeft = 0;
    this.rangeScore = 0;
    this.shots = [];
    this._atRange = false;
    this.eventLog = { seen: [] };
    this.guideState = { landmarks: [], photos: 0 };
    this.feelState = { firsts: [], intro: false };
    this.verbsState = { squeeze: false, inkDecoy: false, carry: false };
    this.dailyRequest = { lastKey: '', request: '', done: false };
    this.calendarState = { days: [] };
    this.marketOpen = false;
    this.session = null; this.talking = false; this._sipN = 0; this._wasPuddle = false; this._sneak = new Set();
    this.camInit = false;
    const faceArch = this._faceYaw != null && !this.daily && !(save && !save.fresh);
    this.input.yaw = faceArch ? this._faceYaw : (this.world.banded ? 0 : Math.random() * Math.PI * 2);
    this.input.pitch = CONFIG.camera.pitch; this.input.zoom = 0;
    this.input.looked = false;
    if (faceArch && this.octopus) {
      this.octopus.heading = this._faceYaw;
      const y = this.world.heightAt(this.octopus.x, this.octopus.z);
      this.octopus.y = y + 1.15;
      this.octopus.swim = 1;
      this.octopus.dive = 0.45;
    }
    this.explored = new Set(); this.trail = []; this.saveT = 0; this.pendingSave = null;
    if (save) { applySave(this, save); this.pendingSave = save; }
    else if (hadWorld && this.saveEnabled) clearSave();          // a brand new world replaces whatever was saved
    this.syncFactoryDoor(true);
    this.seatFiltration();
    this.seatLavaEntrance();
    this.ensureCelebration();
    this._celebration?.setOn(!!this.finale?.celebrated && !this._pendingLavaEnter);
    if (this._pendingFactoryEnter) {
      const o0 = this.octopus;
      this._factoryOutdoor = o0 ? { x: o0.x, z: o0.z, y: o0.y, heading: o0.heading } : null;
      void this._finishPendingEnter();
    }
    if (this._pendingLavaEnter) {
      const o1 = this.octopus;
      this._lavaOutdoor = o1 ? { x: o1.x, z: o1.z, y: o1.y, heading: o1.heading } : this.rememberLavaDoor();
      void this._finishPendingLava();
    }
    // banded: every game begins in the sea, so the sea moment is the homecoming (back to the water after going inland, to the town or beyond)
    this.inland = !this.world.banded || [...this.explored].some((n) => { const c = unpackCell(n); return this.world.bandAt(c.ix * 100 + 50, c.iz * 100 + 50) >= 2; });
    if (this.reef) this.reef.seen = !!this.levels.st.grotto;
    this.rares = new RareFinds(this);
    this.places = new Places(this);
    this.places.applyDebug(this.params);
    this.lv.babies = this.progress.babies; this.lv.shells = this.progress.shells; this.applyPerks();
    this.opening?.reset();
    if ((!save || save.fresh) && !this.feelState?.intro) this.opening?.begin(this);
    this.decoy?.reset(this.world);
    this.haul?.reset();
    this.toys?.reset(this.world);
    this.nooks?.reset(this.world);
    this.ewokCaves = new EwokCaves(this);
    this.seaCaves = new SeaCaves(this);
    if (this.world) {
      this.world.deckAt = (x, z) => this.seaCaves?.deckAt(x, z) ?? this.ewokCaves?.deckAt(x, z) ?? this.nooks?.deckAt(x, z) ?? jettyDeckAt(this.world, x, z, this.octopus?.y);
      this.world.seaCaveWaterAt = (x, z) => this.seaCaves?.waterAt(x, z) ?? null;
    }
    this.clinkN = 0;
    this.clinkWhy = '';
    this.placeTightGap();
    this._shells0 = this.progress?.shells || 0;
    this._cowries0 = this.progress?.cowries || 0;
    this._reefT = 0;
    this._seenN = this.journal?.seen?.size || 0;
    this.stampN = 0;
    this.nookN = 0;
    this.nookWhy = '';
    this.npcs = new NpcManager(this);
    this.updateCamera(0.016, true);
  }
  // ------------------------------------------------------------------ saving (no login: this browser's localStorage)
  saveNow(why = '') {
    try {
      if (!this.saveEnabled || this.state !== 'playing' || !this.octopus?.alive || !this.world || this.hud.el.loading.hidden === false) return false;
      return writeSave(snapshot(this));
    } catch { return false; }
  }
  saveSoon(why) { return this.saveNow(why); }
  /** "Copy code": the whole save as one short text */
  async copyCode() {
    if (this.state !== 'playing' || !this.octopus.alive) return false;
    const code = await encodeCode(snapshot(this)), chip = this.hud.el.copy;
    this.hud.el.codeIn.value = code;
    try { await navigator.clipboard.writeText(code); chip.classList.add('on'); setTimeout(() => chip.classList.remove('on'), 1100); return true; }
    catch { this.hud.el.codeIn.hidden = false; this.hud.el.codeIn.focus(); this.hud.el.codeIn.select(); return false; }      // no clipboard access: show the code to copy by hand
  }
  togglePaste() { const i = this.hud.el.codeIn; i.hidden = !i.hidden; if (!i.hidden) { i.value = ''; i.focus(); } }
  /** "Paste code": rebuild that world and carry on. A bad code just shakes the box. */
  async applyCode(text) {
    const i = this.hud.el.codeIn, s = await decodeCode(text);
    if (!s) { i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake'); return false; }
    i.hidden = true; i.value = '';
    this.hud.setLoading(true);
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    this.newWorld(s.seed, s);
    this.state = 'playing'; this.hud.setLoading(false);
    this.setPaused(false); this.input.requestLock(); this.audio.resume();
    this.saveNow('code');
    return true;
  }

  /** pointer lock gained / lost: losing it mid-game pauses; regaining it resumes */
  onLockChange(locked) {
    this.canvas.classList.toggle('locked', locked);
    if (!locked && this.dev?.fly) { this.dev.exitFly(); return; }   // Esc in a browser drops the lock first: that is the way out of fly mode
    if (locked) { if (this._reLock) { clearTimeout(this._reLock); this._reLock = null; } if (this.satchelOpen) this.closeSatchel(); if (!this._rebuilding) this.setPaused(false); return; }
    if (!locked && this.photo?.on) return;   // a click on the photo strip drops the lock; that is not a pause
    if (this._photoLeave) { this._photoLeave = false; return; }
    if (this.talking || this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen || this._rebuilding) return;
    if (!locked && this.input._selfUnlock && performance.now() - this.input._selfUnlock < 2000) return;
    if (this.state === 'playing' && this.input.everLocked) {
      if (this._escAt && performance.now() - this._escAt < 280) return;
      this._lockPauseAt = performance.now();
      this.setPaused(true);
    }
  }
  /** N cycles all sound → effects only (music off) → muted. */
  cycleSound() {
    this.soundMode = ((this.soundMode ?? 0) + 1) % 3;
    const mode = this.soundMode;
    if (this.music) { this.music.enabled = mode === 0; this.music.applyLevel(); }
    this.audio.setMuted(mode === 2);
    return mode;
  }
  setPaused(on) {
    if (this.paused === on) {
      // Tab can open the satchel while already paused: keep its bed, and hush the score.
      if (on && this.satchelOpen) { this.music?.setSatchel(true); this.audio.resume(); }
      return;
    }
    this.paused = on;
    if (on) this.saveNow('pause');
    this.hud.setPauseVisible(on && !this.satchelOpen);
    this.input.pressed.clear();
    if (on) {
      this.input.keys.clear();
      if (this.satchelOpen) { this.music?.setSatchel(true); this.audio.resume(); }
      else this.audio.ctx?.suspend?.();
    } else {
      this.music?.setSatchel(false);
      this.audio.resume();
      this.clock.getDelta();
    }
    this.minimap?.sync();
  }

  // ------------------------------------------------------------------ the satchel (Tab)
  /** Tab: the game stops completely (nothing dries, nothing moves) while the satchel is open */
  openSatchel() {
    if (this.state !== 'playing' || this.satchelOpen) return false;
    if (this.decor?.carry) this.decor.stow();
    this.satchelOpen = true; this._reLock = null;
    this.hud.setPauseVisible(false);
    this.satchel.open(); this.hud.setSatchelVisible(true);
    this.tideClock?.update(this.env, true);
    this.setPaused(true);
    this.input.releaseLock();
    this.compassPing();
    this.saveSoon?.('satchel');
    return true;
  }
  closeSatchel() {
    if (!this.satchelOpen) return false;
    this.satchelOpen = false; this._suspendTick = false; this.satchel.close(); this.hud.setSatchelVisible(false);
    const i = this.input;
    const needLock = i.lockSupported && i.everLocked && i._mock == null && !i.lockFailed;
    if (needLock) {
      // back to a real pause until the pointer returns: the satchel bed stops, the score stays quiet
      this.audio.ctx?.suspend?.();
      i.requestLock();
      this._reLock = setTimeout(() => { this._reLock = null; if (this.paused && !this.satchelOpen) this.hud.setPauseVisible(true); }, 450);
    } else this.setPaused(false);
    return true;
  }
  toggleSatchel() { return this.satchelOpen ? this.closeSatchel() : this.openSatchel(); }
  satchelKey(e) {
    const c = e.code;
    if (c === 'Tab' || c === 'Escape') { if (!e.repeat) this.closeSatchel(); return; }
    const dir = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }[c];
    if (dir) { e.preventDefault(); this.satchel.nav(dir[0], dir[1]); }
    else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) this.satchel.activate(); }
    else if (!e.repeat && (c === 'KeyQ' || c === 'BracketLeft' || c === 'PageUp')) { e.preventDefault(); this.satchel.prevTab(); }
    else if (!e.repeat && (c === 'KeyE' || c === 'BracketRight' || c === 'PageDown')) { e.preventDefault(); this.satchel.nextTab(); }
    else if (!e.repeat && /^Digit[1-5]$/.test(c)) { const i = +c.slice(-1) - 1; if (TABS[i]) { e.preventDefault(); this.satchel.setTab(TABS[i]); } }
  }

  begin() {
    if (this.state !== 'menu' || !this.world) return;
    const cont = !!this.pendingSave;
    if (this.pendingSave) { const s = this.pendingSave, o = this.octopus; this.pendingSave = null; o.health = s.octo.health; o.energy = s.octo.energy; for (const k in s.fx.buff) o.buff[k] = s.fx.buff[k]; o.inkCharges = s.fx.ink; o.venomReady = s.fx.venom; o.lethalDose = !!s.fx.lethal; }
    this.input.requestLock();
    this.audio.start(); this.audio.resume();
    this.music.attach(this.audio); this.music.start();
    this.state = 'playing';
    this.hud.setStartVisible(false);
    if (!cont) { this._welcome = 20; this.showWhisper(); }
  }

  /** a first-launch line that fades itself. Kept out of the page text so it never becomes a HUD. */
  showWhisper() {
    const host = document.getElementById('whisper');
    if (!host) return;
    if (!host.shadowRoot) {
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>:host{display:block} p{margin:0;padding:8px 14px;border-radius:999px;background:linear-gradient(180deg,rgba(14,60,70,0.94),rgba(9,38,48,0.94));color:#f2fbff;border:1px solid rgba(242,251,255,0.35);font:600 13px/1.3 "Segoe UI",system-ui,sans-serif;box-shadow:0 8px 22px rgba(0,0,0,0.35)}</style><p>WASD to move · E to talk · Tab for Satchel · Esc for controls</p>';
    }
    host.hidden = false;
    this._whisper = 9;
  }

  restart(seed) {
    // Stay paused until the new start exists. Unpausing first lets the old spot drift
    // (and lets "playing && !paused" become true) before pickSpawn runs, so two Daily
    // starts could be sampled at different places.
    this._rebuilding = true;
    if (!this.paused) this.setPaused(true);
    this.input.requestLock();
    this.audio.resume();
    this.hud.setEndVisible(false);
    this.hud.setLoading(true);
    // let the browser paint the "building" card before the (short) synchronous generation
    requestAnimationFrame(() => setTimeout(() => {
      this.newWorld(seed);
      this.state = 'playing';
      this.hud.setLoading(false);
      this._rebuilding = false;
      this.setPaused(false);
      this.clock.getDelta();
    }, 30));
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    const inp = this.input.read(dt);
    if (inp.menu && this.state === 'playing') {
      if (this.satchelOpen) this.closeSatchel();
      if (this.session) this.closeTalk();
      if (this.marketOpen) this.closeMarket();
      if (this.chestOpen) this.closeChest();
      if (this.armourOpen) this.closeArmour();
      if (this.abilityOpen) this.closeAbility();
      if (this.plotDecorOpen) this.closePlotDecor();
      if (this.factoryLockOpen) this.closeFactoryLock();
      this.setPaused(true);
      return;
    }
    if (inp.bag && this.state === 'playing' && !this.satchelOpen) { this.openSatchel(); return; }
    if (inp.pause && this.state === 'playing') { if (this.session) this.closeTalk(); if (this.marketOpen) this.closeMarket(); if (this.chestOpen) this.closeChest(); if (this.armourOpen) this.closeArmour(); if (this.abilityOpen) this.closeAbility(); if (this.plotDecorOpen) this.closePlotDecor(); if (this.factoryLockOpen) this.closeFactoryLock(); this.setPaused(true); return; }
    if (inp.satchel && this.state === 'playing') { this.openSatchel(); return; }
    const o = this.octopus, world = this.world;
    const playing = this.state === 'playing';

    // camera-relative movement
    const yaw = this.input.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const control = { mx: fx * inp.f + rx * inp.r, mz: fz * inp.f + rz * inp.r, sprint: inp.sprint, camo: inp.camo, climbKey: inp.climb, pitch: this.input.pitch };
    if (!playing) { control.mx = control.mz = 0; control.camo = false; control.sprint = false; }

    if (this.places?.locking || this._facPhase || this._lavaPhase) { control.mx = 0; control.mz = 0; control.sprint = false; }
    let justOpened = false;
    let openedLock = false;
    if (this.factoryLockOpen && (!o?.alive || this.state !== 'playing')) this.closeFactoryLock();
    if (playing && this.factoryLockOpen && !openedLock) {
      if (inp.gp?.talk) this.closeFactoryLock();
      else this.factoryLockUi?.readPad(inp.gp);
    } else if (playing && !this.places?.indoor && !this.session && !this.marketOpen && !this.chestOpen && !this.armourOpen && !this.abilityOpen && !this.plotDecorOpen && !this.factoryLockOpen && inp.talk) {
      if (this._factoryInside) { this.onFactoryInteriorTalk(); justOpened = true; }
      else if (this._lavaInside) { this.onLavaTalk(); justOpened = true; }
      else {
      const near = this.npcs?.nearest(o.x, o.z, 3.8);
      if (near) { this.openTalk(near.id); justOpened = true; }
      else if (this.village?.stallNear(o.x, o.z, 3.2)) { this.openMarket(); justOpened = true; }
      else if (this.village?.chestNear(o.x, o.z, 3.2)) { this.openChest(); justOpened = true; }
      else if (this.village?.armourNear(o.x, o.z, 3.2)) { this.openArmour(); justOpened = true; }
      else if (this.village?.rangeNear(o.x, o.z, 3.2)) { this.startRange(); justOpened = true; }
      else if (this.village?.abilityNear(o.x, o.z, 3.2)) { this.openAbility(); justOpened = true; }
      else if (this.village?.benchNear(o.x, o.z, 3.2)) { this.openPlotDecor(); justOpened = true; }
      else if (this.seaCaves?.tryClaimReward(o, 3.6)) { justOpened = true; }
      else if (this.ewokCaves?.tryOpenChest(o, 3.3)) { justOpened = true; }
      else if (this.factoryDoorNear()) { this.onFactoryTalk(); openedLock = !!this.factoryLockOpen; justOpened = true; }
      else if (this.filtrationNear() && this.filtrationPrompt()) { this.onFiltrationTalk(); justOpened = true; }
      else if (this.lavaEntranceNear()) { this.onLavaEntranceTalk(); justOpened = true; }
      }
    }
    const talking = !!(playing && this.session && !this.session.closed);
    const marketing = !!(playing && (this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen));
    this.talking = talking;
    if (world) { world.talking = talking; world.sunny = this.env?.kind === 'clear' || this.env?.kind === 'heatwave'; }
    o.dialogueSafe = talking || marketing;
    o.polish = this.stalls?.polish ? 0.08 : 0;
    o.shopArmor = armourCut(this.armour);
    o.armourSwim = armourSwim(this.armour);
    if (talking || marketing) { control.mx = 0; control.mz = 0; control.camo = false; control.sprint = false; control.climbKey = false; }
    if (this.factoryLockOpen) inp.squeeze = false;
    const wasCamo = o.camoWanted, wasHealth = o.health, wasWater = o.waterKind;
    const indoors = !!this.places?.indoor;
    const inFactory = !!this._factoryInside;
    const inLava = !!this._lavaInside;
    const awayLevel = inFactory || inLava;
    if (inFactory && (this._toxin || 0) > 0.75) { control.mx *= 0.85; control.mz *= 0.85; }
    o.reducedMotion = !!this.reduced;
    if (this._camoPulse > 0) { this._camoPulse = Math.max(0, this._camoPulse - dt); control.camo = true; }
    if (this._squeezePulse > 0) this._squeezePulse = Math.max(0, this._squeezePulse - dt);
    o.squeezeHeld = !!inp.squeeze || this._squeezePulse > 0;
    o.spongeHeld = this.haul?.id === 'sponge';
    const nook = playing && this.nooks?.near(o);
    o.nookRest = !!nook;
    o.nookId = nook?.id || '';
    o.nookLift = nook ? (nook.seatY || 0) : 0;
    o.nookRain = !!(nook && nook.id === 'jetty' && this.env?.raining);
    const climbing = !!o.climb;
    if (this.state === 'menu') { o.update(dt, control, world); }
    else o.update(dt, control, inLava ? this.lavaProxy : inFactory ? this.factoryProxy : indoors ? this.places.proxy : world);
    if (inFactory && climbing && !o.climb) {
      const top = factoryFloor(o.x, o.z, 3);
      if (top > o.y + 0.35) o.y = top;
    }
    if (o.boosting) {
      this._boostT = (this._boostT || 0) + dt;
      if (!this._boostOn || this._boostT > 0.42) {
        this._boostOn = true;
        this._boostT = 0;
        if (!this.reduced) this.audio?.jet?.();
      }
    } else { this._boostOn = false; this._boostT = 0; }
    if (!Number.isFinite(o.x) || !Number.isFinite(o.z) || !Number.isFinite(o.y) || !Number.isFinite(o.speed) || !Number.isFinite(o.heading)) {
      o.speed = 0; o.heading = 0;
      o.x = world.start?.x || 0; o.z = world.start?.z || 0;
      o.y = world.heightAt(o.x, o.z);
    }
    this.reef?.update(dt, this);
    if (playing && !this.places?.indoor && !awayLevel) this.decor?.update(dt);

    if (playing) {
      this.runTime += dt;
      if (this._whisper > 0) {
        this._whisper -= dt;
        if (this._whisper <= 0) { this._whisper = 0; const host = document.getElementById('whisper'); if (host) host.hidden = true; }
      }
      if (this._welcome > 0) this._welcome -= dt;
      this.tickFavour(dt);
      if (!awayLevel) this.places?.update(dt, o);
      if (this._facPhase) this.stepFactoryPhase(dt);
      else if (this._lavaPhase) this.stepLavaPhase(dt);
      else if (inFactory) this.tickFactoryInterior(dt, o);
      else if (inLava) this.tickLava(dt, o);
      const away = !!(this.places?.indoor || awayLevel);
      if (!away && !this.inSeparateLevel && !this._facPhase && !this._lavaPhase && o.alive) keepOutsideFactory(world, o);
      if (!away) {
        const cell = exploreCell(o.x, o.z);
        if (!this.explored.has(cell)) { this.explored.add(cell); this.levels.did('cell'); }
        if (!this.inland && world.bandAt(o.x, o.z) >= 2) this.inland = true;
        this.recordTrail(o.x, o.z);
      }
      this.saveT += dt; if (this.saveT >= 30) { this.saveT = 0; this.saveNow('timer'); }
      this.env.update(dt);
      if (!away) {
      this.env.updatePuddles(dt, o);
      // abilities: ink (water only) and the venom bite (last resort)
      if (o.alive && !talking && !marketing) {
        if (inp.ink) this.tryInk(); if (inp.bite) this.tryBite(); if (inp.nip && !this.decor?.interact() && !this.tryCarry()) this.tryNip();
        if (inp.shelter) this.abilities.quickShelter(); if (inp.boost) this.abilities.quickBoost(); if (inp.den) this.abilities.use('den');
        if (inp.inkPow) this.tryInkCannon();
        if (inp.bubPow) this.tryBubbleCannon();
        if (inp.burstPow) this.trySuperBurst();
      } else if (talking && !justOpened) {
        if (inp.ink) this.dialogueAct('close');
        else if (inp.talk) this.dialogueAdvance();
      }
      this.leaveScent(o);
      const ev = this.predators.update(dt, o);
      if (o.camoProtected && this.missions?.states?.waste_apex_trial === 'active') {
        const band = world.bandAt(o.x, o.z);
        const list = this.predators.list;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          if (!p.dead && p.ignore > 4) this.quest('combat', { band, kind: p.kind, tier: TIER[p.kind] ?? 2, method: 'camo', key: 'c' + i });
        }
      }
      const carInfo = this.cars.update(dt, o);
      this.carInfo = carInfo;
      if (o.hitByCar) { o.hitByCar = false; this.audio.carHit(); }
      this.fx.update(dt, o, { step: (wet, spd) => this.audio.step(wet, spd) });
      this.collect.update(dt, o, this.runTime);
      if (this.world.bait) { this.world.bait.t -= dt; if (this.world.bait.t <= 0) this.world.bait = null; }
      if (this.world.clink) { this.world.clink.t -= dt; if (this.world.clink.t <= 0) this.world.clink = null; }
      const flowerTouches = this.flowers.touches;
      this.flowers.update(dt, o, this.runTime);
      if (this.flowers.touches > flowerTouches) this.journal.seeHow('flower');
      if ((this.flowers.sips || 0) > (this._sipN || 0)) {
        const n = this.flowers.sips - (this._sipN || 0);
        this._sipN = this.flowers.sips;
        this.quest('dew', { band: world.bandAt(o.x, o.z), n });
      }
      const puddle = (o.waterKind === 'puddle' || o.waterKind === 'pond') && world.bandAt(o.x, o.z) === 3;
      if (puddle && !this._wasPuddle) this.quest('puddle', { band: 3 });
      this._wasPuddle = !!puddle;
      if (this.missions?.states?.shore_gull_sneak === 'active') {
        if (o.health < wasHealth - 0.4) this.quest('hit', {});
        else if (o.camoWanted && world.bandAt(o.x, o.z) === 1) {
          const list = this.predators.list;
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (p.dead || (p.kind !== 'gull' && p.kind !== 'crab')) continue;
            const d2 = (p.x - o.x) ** 2 + (p.z - o.z) ** 2, key = p.kind + ':' + i;
            if (d2 < 64 && d2 > 1 && !this._sneak.has(key)) { this._sneak.add(key); this.quest('sneak', { key }); }
          }
        }
      }
      this.gather.update(dt, o);
      if (!talking && !marketing) this.scoopPearl();
      this.abilities.update(dt);
      if (o.restEvent) { o.restEvent = false; this.saveSoon?.('den'); }
      if (o.clinkEvent) { const why = o.clinkEvent; o.clinkEvent = null; this.noteClink(why); }
      if (o.nookEvent) { const why = o.nookEvent; o.nookEvent = null; this.noteNook(why); }
      this.haul?.update();
      this.toys?.update(dt, o);
      if (o.tunnelEvent) {
        const tight = !!o.tunnelEvent.tight;
        o.tunnelEvent = null;
        this.audio.squeeze();
        if (tight && this.verbsState) this.verbsState.squeeze = true;
      }
      if (o.climbEvent) { o.climbEvent = null; this.audio.climb(); }
      if (o.hideEvent) o.hideEvent = null;
      this.threat = damp(this.threat ?? 0, ev.threat, 4, dt);
      if (!this.forceAlarm) o.alarm = damp(o.alarm, this.threat > 0.04 ? 1 : 0, 9, dt);
      for (const e of ev.events) {
        if (e.type === 'alert') this.audio.creature(e.kind, e.x, e.y ?? 1.5, e.z);
        else if (e.type === 'call') this.audio.creature(e.kind, e.x, e.y ?? 2, e.z);
        else if (e.type === 'grab') this.audio.grab();
        else if (e.type === 'thump') this.audio.thump(e.amp, e.x, e.y, e.z);
      }
      if (o.health < wasHealth - 4 && wasHealth - o.health > dt * 30) this.audio.hurt();
      if (o.camoWanted && !wasCamo) { this.audio.camo(true); }
      if (!o.camoWanted && wasCamo) { this.audio.camo(false); }
      if (o.waterKind && !wasWater) this.audio.splash(o.waterKind, o.speed);
      } else {
        this.abilities.update(dt);
        this.threat = damp(this.threat ?? 0, 0, 4, dt);
        o.alarm = damp(o.alarm, 0, 8, dt);
      }
      this.updateLevels(dt);
      this.tickPowers(dt);
      if (!o.alive) { if (inFactory) this.factoryWoozy(); else if (inLava) this.lavaRest(); else this.onDeath(); }
      else if (!away && this.inland && world.isSea(o.x, o.z) && o.y < world.seaLevel - 0.2 && this.progress.markSea(this.runTime)) this.onSeaReached();
    } else {
      this.threat = damp(this.threat ?? 0, 0, 4, dt);
      o.alarm = damp(o.alarm, 0, 6, dt);
    }
    if (this.state === 'dead' && !this.deadShown && o.deadT > 1.4) {
      this.deadShown = true;
      this.hud.setEndVisible(true);
      this.input.releaseLock();       // free the cursor so the Restart button can be clicked
    }

    this.updateSeaMoment(dt);
    this.updateGrottoMoment(dt);
    if (playing) this.opening?.update(dt, this);
    if (playing) this.decoy?.update(dt, world);
    this.shimmer.update(dt, o);
    this.seaBeat.update(dt, o, world.seaLevel);
    if (playing && !this.places?.indoor && !awayLevel) { this.critters.preds = this.predators.list; this.critters.update(dt, o, world.night, world.raining ? (this.env?.rain || 1) : 0); }
    if (playing && !this.places?.indoor && !awayLevel) this.rares?.update(dt, o);
    if (this.state === 'playing' && !this.paused && o?.alive && !this.places?.indoor && !awayLevel) {
      this.ewokCaves?.update(dt, o);
      this.seaCaves?.update(dt, o);
    }
    if (playing) { this.updateJournal(); this.tickGuide(); this.noteDiscoveries(); }
    if (!this.places?.indoor && !awayLevel) this.plankton?.update(dt, { night: world.night, biome: world.biomeAt(o.x, o.z), o, seaLevel: world.seaLevel });
    if (!this.places?.indoor && !awayLevel) {
      if (this.village) {
        this.village._cam = this.camera;
        if (!this.village.bubbleAt) this.village.bubbleAt = (x, y, z) => this.fx?.rise?.(x, y, z);
        this.village.setBabyCount(this.progress?.babies || 0);
        this.village.rangeActive = !!(playing && this.rangeOn && this.village.dress?.visible);
        this.village.update(dt, world, o);
      }
    }
    if (playing && !this.places?.indoor && !awayLevel) this.tickEvents(dt);
    if (playing && this.missions && !this.places?.indoor && !awayLevel) {
      const band = world.bandAt(o.x, o.z);
      const ids = missionTick(this.missions, dt, {
        night: world.night > 0.55,
        sea: band === 0 && !!o.waterKind,
        glow: (this.plankton?.glow || 0) > 0.35,
        shore: band === 1 && !o.waterKind,
        still: (o.speed || 0) < 0.2,
        dried: o.health < 8 && !o.waterKind,
        biome: world.biomeAt(o.x, o.z),
        raining: !!(world.raining || this.env?.kind === 'rain' || this.env?.kind === 'storm'),
        storm: this.env?.kind === 'storm',
        nearRock: (o.x - ROCK.x) ** 2 + (o.z - ROCK.z) ** 2 < 70 * 70,
      });
      if (ids.length) this.noteReady(ids);
    }
    this.cueSteps();
    this.waypointMark?.update(dt, this);
    this.guide?.update(dt);
    this.updateWayScreen();
    const tower = !!this.places?.tower;
    const remembered = this._factoryInside && this._factoryOutdoor;
    const rememberedLava = this._lavaInside && this._lavaOutdoor;
    const viewAt = remembered
      ? { x: this._factoryOutdoor.x, y: this._factoryOutdoor.y ?? o.y, z: this._factoryOutdoor.z }
      : rememberedLava
        ? { x: this._lavaOutdoor.x, y: this._lavaOutdoor.y ?? o.y, z: this._lavaOutdoor.z }
        : (!tower && this.places?.indoor && this.places.outdoor) ? { x: this.places.outdoor.x, y: o.y, z: this.places.outdoor.z } : { x: o.x, y: o.y, z: o.z };
    if (this.view) this.view.reducedMotion = !!this.reduced;
    this.syncFactoryWheels(false);
    if (!this.seaCaves?.indoor) this.view.update(dt, viewAt, this.camera);
    if (this.view) {
      const hideWorld = (this.places?.indoor && !tower) || this.seaCaves?.indoor || this._factoryInside || this._lavaInside;
      this.view.root.visible = !hideWorld;
    }
    if (this._factoryView) this._factoryView.group.visible = !!this._factoryInside || this._facPhase === 'out';
    if (this._factoryView) this._factoryView.update(dt, { valves: this.factoryInterior.valves, parts: this.factoryInterior.parts, complete: this.factoryInterior.complete, reduced: !!this.reduced });
    if (this._lavaCavern) this._lavaCavern.group.visible = !!this._lavaInside || this._lavaPhase === 'out';
    if (this._lavaEntrance) this._lavaEntrance.apply({ revealed: !!this.filtration?.wastePackaged }, dt, !!this.reduced);
    if (this._lavaCavern && (this._lavaInside || this._lavaPhase)) this._lavaCavern.apply(this.finale, dt, !!this.reduced);
    const showParty = !!this.finale?.celebrated && !this._lavaInside && !this._factoryInside && !this._lavaPhase && !this._facPhase;
    this._celebration?.setOn(showParty);
    this._celebration?.update(dt, !!this.reduced);
    this.updateCamera(dt);
    if (!this.seaCaves?.indoor) this.updateAtmosphere(dt);
    this.hud.update(o);
    this.compass?.setVisible(this.state === 'playing'); this.compass?.update(o.heading);
    this.playHud?.update(dt);
    this.tideClock?.update(this.env, this.clockHidden());
    this.minimap?.tick(dt);
    if (playing && o?.alive) this.tickFiltration(dt);
    const coast = (this.places?.indoor || this._factoryInside || this._lavaInside) ? 0.35 : clamp(1 + world.distToSea(o.x, o.z) / 420, 0, 1);
    if (playing) this.updateAmbient(dt);
    this.audio.update(dt, {
      coast, ambient: this.atmo.ambient, cam: this.camera, health: o.health, moving: o.moving, swim: o.swim, night: world.night,
      indoor: !!(this.places?.indoor || this._factoryInside || this._lavaInside),
      factory: this._lavaInside ? null : this.factoryAudio(o),
      pump: this.filtrationPump(o),
      lava: this._lavaInside ? { inside: true } : null,
      car: this.carInfo ? { dist: this.carInfo.dist, x: this.carInfo.x, y: world.heightAt(this.carInfo.x, this.carInfo.z) + 1, z: this.carInfo.z, horn: this.carInfo.horn, speed: this.carInfo.speed } : null,
    });
    if (this.audio.croakBeat !== this._croakHeard) {
      this._croakHeard = this.audio.croakBeat;
      if (!this.places?.indoor) this.critters?.croakNear(this.camera.position);
    }
    if (this.audio.chirpBeat !== this._chirpHeard) {
      this._chirpHeard = this.audio.chirpBeat;
      if (!this.places?.indoor) this.critters?.songNear(this.camera.position);
    }
    if (!this._factoryInside && !this._lavaInside) this.npcs?.update(dt, o);
    this.updatePin();
    const hint = document.getElementById('talk-hint');
    if (hint) {
      if (inFactory) {
        const line = this.factoryInteriorPrompt(o);
        hint.hidden = !line;
        if (line) hint.textContent = line;
      } else if (inLava) {
        const line = this.lavaInteriorPrompt(o);
        hint.hidden = !line;
        if (line) hint.textContent = line;
      } else {
      const quiet = !!(this.seaMoment || this.grottoMoment);
      const npcNear = !quiet && playing && !talking && !marketing && this.npcs?.nearest(o.x, o.z, 3.8);
      const stall = !quiet && !npcNear && playing && !talking && !marketing && !this.places?.indoor && this.village?.stallNear(o.x, o.z, 3.2);
      const chest = !quiet && !npcNear && !stall && playing && !talking && !marketing && !this.places?.indoor && this.village?.chestNear(o.x, o.z, 3.2);
      const armour = !quiet && !npcNear && !stall && !chest && playing && !talking && !marketing && !this.places?.indoor && this.village?.armourNear(o.x, o.z, 3.2);
      const range = !quiet && !npcNear && !stall && !chest && !armour && playing && !talking && !marketing && !this.places?.indoor && this.village?.rangeNear(o.x, o.z, 3.2);
      const ability = !quiet && !npcNear && !stall && !chest && !armour && !range && playing && !talking && !marketing && !this.places?.indoor && this.village?.abilityNear(o.x, o.z, 3.2);
      const plot = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && playing && !talking && !marketing && !this.places?.indoor && this.village?.plotNear(o.x, o.z);
      const bench = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && playing && !talking && !marketing && !this.places?.indoor && this.village?.benchNear(o.x, o.z);
      const caveChest = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && !plot && !bench && playing && !talking && !marketing && !this.places?.indoor && this.ewokCaves?.nearChest(o.x, o.z, 3.3);
      const factory = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && !plot && !bench && !caveChest && playing && !talking && !marketing && this.factoryDoorNear();
      const filt = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && !plot && !bench && !caveChest && !factory && playing && !talking && !marketing && this.filtrationNear() && this.filtrationPrompt();
      const lavaDoor = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && !plot && !bench && !caveChest && !factory && !filt && playing && !talking && !marketing && this.lavaEntranceNear();
      const climb = !quiet && !npcNear && !stall && !chest && !armour && !range && !ability && !plot && !bench && !factory && !filt && !lavaDoor && playing && !talking && !marketing && !o.climb && (o.pushT > 0.2) && !!o.alive;
      this._atRange = !!(playing && !this.places?.indoor && this.village?.rangeNear(o.x, o.z, 8));
      hint.hidden = !(npcNear || stall || chest || armour || range || ability || climb || plot || bench || caveChest || factory || filt || lavaDoor);
      if (stall) hint.textContent = 'Press E to interact — Reef Market';
      else if (chest) hint.textContent = 'Press E — Storage chest';
      else if (armour) hint.textContent = 'Press E — Armourer';
      else if (range) hint.textContent = 'Press E — Target range';
      else if (ability) hint.textContent = 'Press E — Ability shop';
      else if (plot && bench) hint.textContent = 'Home Plot. Press Tab for the Satchel, craft at this bench if you need to, choose Den, and place it in the marked square. Decorate it with things you carry. Press E — Home decor.';
      else if (plot) hint.textContent = 'Home Plot. Open the Satchel with Tab, choose Den, and place it in the marked square. Then decorate it with things you carry.';
      else if (bench) hint.textContent = 'Craft bench. Open the Satchel with Tab to craft. Place your den on the Home Plot beside this bench. Press E — Home decor.';
      else if (caveChest) hint.textContent = 'E · Open Cave Chest (+20 Pearls)';
      else if (factory) hint.textContent = this.factoryPrompt();
      else if (filt) hint.textContent = this.filtrationPrompt();
      else if (lavaDoor) hint.textContent = this.lavaEntrancePrompt();
      else if (npcNear) hint.textContent = 'E · Talk';
      else if (climb) hint.textContent = 'R · Climb';
      }
    }
    if (playing && this.factoryUnlocked && !awayLevel && !this._factoryReady && !this._factoryLoading) this.preloadFactoryInterior(o);
    if (playing && this.filtration?.wastePackaged && !this._lavaInside && !this._lavaReady && !this._lavaLoading) this.preloadLavaCavern(o);
    if (playing && this.factoryUnlocked && !this.factoryLockOpen && !talking && !marketing && !awayLevel) this.noteDoorwayWalk();
    if (playing && this.marketOpen && !this.places?.indoor && !this.village?.stallNear(o.x, o.z, 4.4)) this.closeMarket();
    if (playing && this.chestOpen && !this.places?.indoor && !this.village?.chestNear(o.x, o.z, 4.4)) this.closeChest();
    if (playing && this.armourOpen && !this.places?.indoor && !this.village?.armourNear(o.x, o.z, 4.4)) this.closeArmour();
    if (playing && this.abilityOpen && !this.places?.indoor && !this.village?.abilityNear(o.x, o.z, 4.4)) this.closeAbility();
    if (playing && this.plotDecorOpen && !this.places?.indoor && !this.village?.benchNear(o.x, o.z, 4.4)) this.closePlotDecor();
    this.music.update(dt, this);
    if (this.params.get('debug') === '1') {
      this.hud.setDebug(`fps ${this.fps.toFixed(0)}  state ${this.state}\npos ${o.x.toFixed(0)},${o.z.toFixed(0)}  h ${o.y.toFixed(1)}\nseed ${world.seed}  sea-dir ${(world.angle * 57.3).toFixed(0)}°  to-sea ${(-world.distToSea(o.x, o.z)).toFixed(0)}m\nterrain ${o.terrain}  water ${o.waterKind}\npredators ${this.predators.list.length}`);
    }
  }

  // ------------------------------------------------------------------ levels & badges (t241u / t242u): felt, never shown as numbers
  applyPerks() {
    const P = this.levels.perks, o = this.octopus;
    if (o) { o.perkDry = P.dry; o.perkCamo = P.camo; }
    this.applyMissionPerks();
  }
  applyMissionPerks() {
    const o = this.octopus; if (!o) return;
    const has = (id) => !!this.missions?.perks?.includes(id);
    o.perkSwim = has('swim') ? 1.15 : 1;
    o.perkCrawl = has('crawl') ? 1.1 : 1;
    o.perkCamoMax = has('camo') ? 1.1 : 1;
    o.perkSunny = has('sunny') ? 0.9 : 1;
    o.perkDew = has('dew') ? 1.15 : 1;
    o.perkShell = has('shell') ? 0.08 : 0;
    o.perkVenomCut = has('venom') ? 2 : 0;
  }
  updateLevels(dt) {
    const o = this.octopus, w = this.world, L = this.levels, S = this.lv, p = this.progress;
    if (p.babies > S.babies) {
      const firstBaby = S.babies === 0;
      for (let i = S.babies; i < p.babies; i++) { L.did('baby'); this.quest('baby', {}); }
      S.babies = p.babies; this.journal.seeHow('baby');
      if (firstBaby && this.markFirst('baby')) this.feelPop();
      this.notice(firstBaby ? 'A baby octopus' : 'Baby octopus found', 'find');
    }
    if (p.shells > S.shells) {
      const firstShell = S.shells === 0;
      const cowrie = (p.cowries || 0) > (S.cowries || 0);
      for (let i = S.shells; i < p.shells; i++) { L.did('shell'); this.quest('shell', {}); }
      S.shells = p.shells;
      S.cowries = p.cowries || 0;
      if (firstShell && this.markFirst('shell')) this.feelPop();
      this.notice(cowrie ? 'A pearl cowrie' : (firstShell ? 'First shell' : 'Shell found'), 'find');
    }
    S.biomeT -= dt;
    if (S.biomeT <= 0 && !this.places?.indoor) {
      S.biomeT = 0.5;
      const b = w.biomeAt(o.x, o.z);
      L.did('biome', b);
      this.quest('biome', { id: b });
      if (b && !this._biomesSeen?.has(b)) {
        if (!this._biomesSeen) this._biomesSeen = new Set();
        const first = this._biomesSeen.size === 0;
        this._biomesSeen.add(b);
        if (!first) this.notice('New area: ' + (BIOME_INFO[b]?.label || b), 'place');
      }
    }
    if (!this.places?.indoor && o.waterKind && w.night > 0.7) L.did('night');
    if (!this.places?.indoor && w.raining && !o.waterKind && o.moving) { S.rain += dt; if (S.rain >= 1) { S.rain -= 1; L.did('rain'); } }
    if (this.env.boltEvent && o.alive) L.did('storm');
    // getting away: something was really on to us, and then everything stayed calm for a few seconds
    if (this.threat > 0.5) { S.chased = true; S.calmT = 0; }
    else if (S.chased && this.threat < 0.04) { S.calmT += dt; if (S.calmT > 3) { S.chased = false; S.calmT = 0; L.did('escape'); } }
    for (const e of L.drain()) {
      if (e.type === 'level') {
        if (!this.reduced) { this.shimmer.burst('level'); this.octopus.playOnce('celebrate'); this.octopus.pop = 1; this.audio.levelUp(); }
        this.applyPerks();
        if (e.level % 5 === 0) this.markFirst('lv' + e.level);
      }
      else if (e.type === 'badge') { this.freshBadges.add(e.id); if (!this.reduced) { this.shimmer.burst('badge'); this.audio.badge(); } }
    }
  }
  /** remember a milestone once. No words and no numbers: the world just notices. */
  markFirst(id) {
    if (!this.feelState) this.feelState = { firsts: [], intro: false };
    if (this.feelState.firsts.includes(id)) return false;
    this.feelState.firsts.push(id);
    return true;
  }
  /** a soft in-world pop. Reduced motion records the milestone and skips the show. */
  feelPop() {
    if (this.reduced) return;
    if (this.octopus) { this.octopus.pop = 1; this.octopus.playOnce('celebrate'); }
    this.shimmer?.burst('level');
    this.audio?.milestone();
  }

  /** a crack near the big shell, one size tighter than a pipe. Walk in only while squeezing. */
  placeTightGap() {
    const w = this.world, s = w?.shell;
    if (!w || !s || w.tunnels.some((t) => t.tight)) return;
    const a = { x: s.x + 3.4, z: s.z + 9 };
    const b = { x: a.x, z: a.z + 6.5 };
    w.tunnels.push({ a, b, kind: 'crack', wet: true, tight: true });
  }

  /** one elder favour for this Perth day. Skipping a day leaves an empty stamp, never a scolding. */
  tickFavour(dt) {
    const key = todayKey();
    const cur = this.dailyRequest || { lastKey: '', request: '', done: false };
    if (cur.lastKey !== key) {
      const f = favourFor(key);
      this.dailyRequest = { lastKey: key, request: f.id, done: false };
      this._shells0 = this.progress?.shells || 0;
      this._cowries0 = this.progress?.cowries || 0;
      this._reefT = 0;
    }
    this.calendarState = stampDay(this.calendarState, key, 'visit');
    const d = this.dailyRequest;
    if (!d || d.done || !this.octopus?.alive) return;
    const o = this.octopus, w = this.world;
    if (!w) return;
    if (d.request === 'cowrie' && (this.progress?.cowries || 0) > (this._cowries0 || 0)) this.finishFavour();   // a cowrie, not just any shell
    else if (d.request === 'reef' && w.night > 0.55 && w.isSea(o.x, o.z)) {
      this._reefT = (this._reefT || 0) + dt;
      if (this._reefT >= 20) this.finishFavour();   // a real quiet minute, not a swim-by
    } else if (d.request === 'tide' && w.bandAt(o.x, o.z) === 1 && (this.env?.tide ?? 0) < -0.2) this.finishFavour();
  }
  finishFavour() {
    const d = this.dailyRequest;
    if (!d || d.done) return false;
    d.done = true;
    this.calendarState = stampDay(this.calendarState, d.lastKey, 'favour');
    if (!this.reduced) this.audio?.milestone?.();
    this.saveSoon?.('favour');
    return true;
  }
  favourLine(npcId) {
    const f = favourById(this.dailyRequest?.request);
    if (!f || f.npc !== npcId) return '';
    const noticed = this.verbsState?.squeeze
      ? 'I saw you slip a tight crack. Clever arms. '
      : (this.eventLog?.seen?.length ? 'The world put on a show, and you were there. ' : '');
    const trophies = (this.missions?.trophies || []).length > 0;
    const charm = !!this.stalls?.charm;
    const kept = trophies && charm ? 'That charm suits you, and your den trophies say you have been busy. '
      : trophies ? 'I hear your den has trophies now. Lovely to see. '
      : charm ? 'That charm suits you. ' : '';
    return noticed + kept + (this.dailyRequest.done ? f.thanks : f.ask);
  }
  favourView() {
    const key = this.dailyRequest?.lastKey || todayKey();
    const f = favourById(this.dailyRequest?.request) || favourFor(key);
    const days = this.calendarState?.days || [];
    return {
      who: f.who,
      line: this.dailyRequest?.done ? f.thanks : f.ask,
      done: !!this.dailyRequest?.done,
      days: days.map((d) => ({ key: d.key, marks: d.marks || [] })),
    };
  }

  /** a soft clink: a tossed stone, a shell closing, or a jar settling */
  noteClink(why) {
    this.clinkN = (this.clinkN || 0) + 1;
    this.clinkWhy = why || '';
    this.audio?.clink?.();
  }
  /**
   * Nip near a pebble, shell half, crab or sponge picks it up.
   * Nip again clinks the stone down, or puts the sponge back.
   * A predator in reach still gets the bite.
   */
  tryCarry() {
    const o = this.octopus;
    if (!o?.alive || o.tunnel || o.carried || o.dialogueSafe || !this.haul) return false;
    if (this.decor?.carry) return false;
    if (this.haul.id) return this.haul.release(o);
    if (this.predators?.nearest(o, BITE.nipRange)) return false;
    return this.haul.pickNear(o);
  }

  // ------------------------------------------------------------------ abilities
  /** ink cloud: only works in water (or from a crafted ink sac). A second tap, quickly, leaves a blob instead of spending another squirt. */
  tryInk() {
    const o = this.octopus, w = this.world, A = CONFIG.abilities;
    if (o.tunnel || o.carried) return false;
    const now = this.runTime || 0;
    const since = now - (this._inkAt ?? -10);
    if (since > 0.05 && since < 0.48 && this._inkOk) {
      this._inkOk = false;
      this._inkAt = -10;
      return this.leaveDecoy();
    }
    const charge = o.inkCharges > 0;                                   // a full ink sac: squirt anywhere, as often as it holds
    if (!charge && (o.inkCool > 0 || !(o.waterKind || w.isShallow(o.x, o.z)))) return false;
    if (charge) o.inkCharges--; else o.inkCool = A.inkCooldown;
    o.playOnce('ink');
    this.fx.ink(o.x, o.y + 0.3, o.z);
    this.audio.ink();
    this._inkAt = now;
    this._inkOk = true;
    const band = w.bandAt(o.x, o.z);
    const list = this.predators?.list || [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.dead) continue;
      if ((p.x - o.x) ** 2 + (p.z - o.z) ** 2 < 81) this.quest('combat', { band, kind: p.kind, tier: TIER[p.kind] ?? 2, method: 'ink', key: 'ink' + i });
    }
    return true;
  }
  /** the blob stays put. Ink charge and cooldown are left as the first tap set them. */
  leaveDecoy() {
    const o = this.octopus;
    this.decoy?.place(o.x, o.y + 0.2, o.z, this.world);
    if (this.verbsState) this.verbsState.inkDecoy = true;
    this.audio?.plop?.();
    return 'decoy';
  }
  /**
   * Beak bite (t250u, left click / X / pad X): a quick nip at whatever is right in front. The octopus lunges either way (a snap of
   * the beak at the air if nothing is there). A nipped animal flinches; small ones (up to one tier above what the octopus can kill)
   * back off for a moment; enough nips finish something the octopus's level can kill, otherwise it just bolts.
   */
  tryNip() {
    const o = this.octopus;
    if (o.nipCool > 0 || o.tunnel || o.carried || !o.alive) return false;
    o.nipCool = BITE.nipCooldown; o.nipT = 1; o.nipHard = 0;
    o.playOnce('bite');
    const p = this.predators.nearest(o, BITE.nipRange * (o.sz / 0.42));
    this.audio.snap(!!p);
    if (!p) return false;
    const tier = TIER[p.kind] ?? 2, kt = killTier(this.levels.level);
    o.shake = Math.max(o.shake, 0.2);
    if (p.nip() <= 0) {
      if (tier <= kt) this.killPredator(p, false);
      else { p.scare(CONFIG.abilities.biteScare * 0.6); p.hp = nipsFor(tier); }
    } else if (tier <= kt + 1) p.scare(BITE.nipScare);
    return true;
  }
  /**
   * Venomous bite (t250u / t251u, right click / B / pad RT): tetrodotoxin from the bacteria in its saliva goes in with the bite.
   * At low levels it is a deterrent (the predator bolts for a good while); from level 3 it kills small predators, then bigger ones
   * as the octopus levels up (systems/combat.js). A crafted lethal dose makes the next one lethal to any predator (never people).
   * The venom gland (amber rings) still makes it reach further and frighten for longer.
   */
  tryBite() {
    const o = this.octopus, A = CONFIG.abilities;
    if (o.biteCool > 0 || o.tunnel || o.carried || !o.alive) return false;
    const V = o.venomReady;
    const p = this.predators.nearest(o, A.biteRange * (V ? FX.venomRange : 1));
    if (!p) { if (o.nipT <= 0) { o.nipT = 1; o.nipHard = 0.3; this.audio.snap(false); } o.playOnce('venomBite'); return false; }     // nothing in reach: a snap at the air, venom kept
    const dose = o.lethalDose && (TIER[p.kind] ?? 2) < PEOPLE;
    o.venomReady = false;
    o.biteCool = Math.max(0.5, BITE.venomCooldown - (o.perkVenomCut || 0)); o.biteFlash = 1; o.nipT = 1; o.nipHard = 0.6; o.shake = Math.max(o.shake, 0.55);
    o.playOnce('venomBite');
    this.fx.venom(o.x, o.y, o.z, p.x - o.x, p.z - o.z);
    this.audio.bite();
    const method = dose ? 'dose' : 'venom';
    this.quest('combat', { band: this.world.bandAt(o.x, o.z), kind: p.kind, tier: TIER[p.kind] ?? 2, method, key: 'v' + (p._mid ?? (p._mid = (this._mid = (this._mid || 0) + 1))) });
    if (lethal(p.kind, this.levels.level, dose)) { if (dose) o.lethalDose = false; this.killPredator(p, true); }
    else p.scare(A.biteScare * (V ? FX.venomScare : 1));
    return true;
  }
  killPredator(p, venom) {
    const tier = Math.min(4, TIER[p.kind] ?? 2);
    p.die();
    this.audio.kill(p.x, p.y + 0.5, p.z, tier);
    this.levels.did('kill', { tier, venom, xp: killXP(tier, venom) });
    this.kills = (this.kills || 0) + 1;
  }
  /** the dogs' trail: a breadcrumb of scent points that fade after half a minute (water washes it away) */
  leaveScent(o) {
    const w = this.world, sc = w.scent;
    w.scentNow = this.runTime;
    if (o.moving && !o.waterKind && !o.tunnel && !o.swim && (!this.lastScent || Math.hypot(o.x - this.lastScent.x, o.z - this.lastScent.z) > 1.6)) {
      sc.push({ x: o.x, z: o.z, t: this.runTime }); this.lastScent = { x: o.x, z: o.z };
    }
    if (o.waterKind) sc.length = 0;
    while (sc.length && this.runTime - sc[0].t > 32) sc.shift();
    if (sc.length > 80) sc.shift();
  }

  onDeath() {
    if (this.state !== 'playing') return;
    this.state = 'dead';
    const o = this.octopus;
    this.audio.die();
    this.hud.el.endTitle.textContent = CAUSE[o.lastDamage] || 'The octopus dried out';
    this.hud.el.restart.textContent = 'Return to Coralhaven';
  }

  /** first arrival in the open sea: a quiet moment (camera drifts out to sea, surf swells, gentle fade) - and play simply continues */
  /** pollen brushed from a flower: into the satchel, the journal, and a short tint on the arm tips */
  collectPollen(id, hex, x, y, z) {
    if (!POLLEN.includes(id)) return false;
    this.inv.add(id);
    this.journal.seeItem(id);
    this.levels.did('pollen', id);
    this.octopus.pollenCol.setHex(hex || POLLEN_COLOR[id] || 0xffe066);
    this.octopus.pollenT = 4.5;
    this.octopus.scoopToward?.(x, y, z);
    this.quest?.('pollen', { id });   // "Pollen & Paint": three different colours brushed
    return true;
  }

  onSeaReached() {
    this.levels.did('sea');
    this.seaMoment = { t: 0, dur: 7 };
    this.seaBeat.start(this.octopus, this.world.seaLevel);
    this.audio.seaArrival();
  }
  updateSeaMoment(dt) {
    const m = this.seaMoment;
    const fade = document.getElementById('fade');
    if (!m) { if (!this.opening?.on) this.panYaw = 0; return; }
    if (this.input?.looked) { this.panYaw = 0; return; }
    m.t += dt;
    const k = m.t / m.dur;
    if (k >= 1) { this.seaMoment = null; this.panYaw = 0; if (fade) fade.style.opacity = '0'; return; }
    const bell = Math.sin(Math.PI * k);
    // look out over the water, then drift back to wherever the player was looking
    const w = this.world, want = Math.atan2(-w.dir.x, -w.dir.z);   // yaw whose camera forward points at the sea
    let d = want - this.input.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.panYaw = d * bell * 0.8;
    if (fade) fade.style.opacity = (bell * 0.4).toFixed(3);
  }
  /** swimming into the grotto after a baby has been led to water: a calm drift, then play goes on */
  updateGrottoMoment(dt) {
    const m = this.grottoMoment;
    if (!m) return;
    const fade = document.getElementById('fade');
    m.t += dt;
    const k = m.t / m.dur;
    if (k >= 1) { this.grottoMoment = null; this.panYaw = 0; if (fade) fade.style.opacity = '0'; return; }
    if (this.input?.looked) { this.panYaw = 0; return; }
    const bell = Math.sin(Math.PI * k);
    const g = this.reef?.grotto, o = this.octopus;
    if (g && o) {
      const want = Math.atan2(-(g.x - o.x), -(g.z - o.z));
      let d = want - this.input.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.panYaw = d * bell * 0.65;
    }
    if (fade) fade.style.opacity = (bell * 0.38).toFixed(3);
  }

  fmt(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }

  updateCamera(dt, snap = false) {
    const o = this.octopus, C = CONFIG.camera;
    if (this.input?.looked && this.panYaw) { this.input.yaw += this.panYaw; this.panYaw = 0; }
    const k = o.sz ?? 1;                                          // the camera scales with the octopus: close and low, so the world towers
    const dist = clamp(C.distance + this.input.zoom, C.minDistance, C.maxDistance) * k;
    const yaw = this.input.yaw + (this.panYaw || 0), pitch = this.input.pitch;
    const tx = o.x, ty = o.y + 0.9 * k, tz = o.z;
    const off = _camOff.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
    // swimming at depth: the camera drops down beside the octopus so the water is visible around it
    const dv = o.dive || 0;
    const want = _camWant.set(tx + off.x, ty + C.height * 0.4 * k + off.y * (1 - dv * 0.8) - dv * 0.5 * k, tz + off.z);
    const separated = this._factoryInside || this._lavaInside;
    const caveFloorY = (!this.places?.indoor && !separated && this.seaCaves?.cameraClamp(o, want, k)) ?? ((!this.places?.indoor && !separated && this.ewokCaves) ? this.ewokCaves.cameraClamp(o, want, k) : null);
    if (this._factoryInside) clampFactoryCamera(o, want);
    else if (this._lavaInside) clampLavaCamera(o, want);
    else if (caveFloorY == null) {
      const gy = (this.places?.indoor && !this.places.tower) ? (this.places.indoor.entry ?? this.places.indoor.y ?? 0) : this.world.heightAt(want.x, want.z);
      if (want.y < gy + 0.9 * k) want.y = gy + 0.9 * k;
    }
    const factoryOutdoor = !this.inSeparateLevel;
    if (factoryOutdoor) clampFactoryExteriorCamera(this.world, o, want);
    if (!this.camInit || snap) { this.camPos.copy(want); this.camInit = true; }
    else this.camPos.lerp(want, 1 - Math.exp(-14 * dt));
    if (this._factoryInside) clampFactoryCamera(o, this.camPos);
    else if (this._lavaInside) clampLavaCamera(o, this.camPos);
    else if (caveFloorY != null) this.seaCaves?.cameraClamp(o, this.camPos, k);
    if (factoryOutdoor) clampFactoryExteriorCamera(this.world, o, this.camPos);
    this.camera.position.copy(this.camPos);
    if (o.shake > 0.01) { const sk = o.shake * o.shake * 0.5 * k; this.camera.position.x += (Math.random() - 0.5) * sk; this.camera.position.y += (Math.random() - 0.5) * sk; this.camera.position.z += (Math.random() - 0.5) * sk; }
    if (o.thump > 0.01) this.camera.position.y -= o.thump * 0.35 * k * (Math.sin(performance.now() * 0.06) > 0 ? 1 : 0.4);
    if (!this.debugCam && !separated && caveFloorY != null) this.seaCaves?.cameraClamp(o, this.camera.position, k);
    if (factoryOutdoor && !this.debugCam) clampFactoryExteriorCamera(this.world, o, this.camera.position);
    if (!this.debugCam) this.camPos.copy(this.camera.position);
    const inSeaCam = caveFloorY != null;
    const near = inSeaCam ? 0.08 : 0.22;
    if (this.camera.near !== near) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
    FADE.uOn.value = inSeaCam ? 0 : 1;
    setFade(this.camera.position, _fadeT.set(tx, ty, tz), k);
    if (this.debugCam) { const d = this.debugCam; this.camera.position.set(d.x, d.y, d.z); this.camera.lookAt(d.lx, d.ly, d.lz); }
    else this.camera.lookAt(tx, ty + 0.2 * k, tz);
    this.sky.position.copy(this.camera.position);
    // sun & shadow follow the octopus
    const L = this.atmo.lightDir; this.sun.position.set(tx + L.x * 120, ty + L.y * 120, tz + L.z * 120);
    this.sun.target.position.set(tx, ty, tz);
    this.sun.target.updateMatrixWorld();
  }

  updateAtmosphere(dt) {
    const o = this.octopus, w = this.world;
    const prox = clamp(1 + w.distToSea(o.x, o.z) / 380, 0, 1);       // 0 far inland ... 1 at shore
    this.atmo.update(dt, this.env, this.camera, o, prox, this.view.time);
  }

  clockHidden() {
    return this.state !== 'playing' || this.paused || this.satchelOpen || !!this.seaBeat?.active || this.hud.el.start?.hidden === false;
  }
  updateJournal() {
    const J = this.journal, o = this.octopus;
    for (const p of this.predators.list) {
      if (!p.dead && p.group.visible && Math.hypot(p.x - o.x, p.z - o.z) < 22) J.seePred(p.kind);
    }
    for (const id of this.critters.kindsNear(o, 16)) J.seeCritter(id);
  }

  /** landmarks, reef life and trophies for the field guide. Landmarks also land in the v12 guide block. */
  tickGuide() {
    const o = this.octopus, w = this.world;
    if (!o || !w) return;
    const near = (x, z, r) => (o.x - x) ** 2 + (o.z - z) ** 2 < r * r;
    const v = this.village?.plan;
    if (v && near(v.x, v.z, 16)) this.markLandmark('village');
    if (v?.hall && near(v.hall.x, v.hall.z, 8)) this.markLandmark('clamhall');
    if (v?.arch && near(v.arch.x, v.arch.z, 6)) this.markLandmark('arch');
    if (this.places?.tower) this.markLandmark('lamp');
    if (near(ROCK.x, ROCK.z, 48)) this.markLandmark('redrock');
    const maze = this.places?.plan?.maze;
    if (maze && near(maze.x, maze.z, 4.5)) this.markLandmark('maze');
    for (const p of this.places?.plan?.pois || []) {
      if (p.id !== 'drain') continue;
      if (near(p.x, p.z, 5) || (p.x2 != null && near(p.x2, p.z2, 5))) this.markLandmark('drain');
    }
    const reef = this.reef;
    if (reef?.turtle) {
      const tp = reef.turtle.position;
      if (near(tp.x, tp.z, 14)) this.journal?.seeHow('reef:turtle');
    }
    const shark = this.village?.shark;
    if (shark && near(shark.position.x, shark.position.z, 9)) this.journal?.seeHow('reef:shark');
    if (reef?.grotto && (o.swim > 0.2 || o.waterKind)) {
      const d = Math.hypot(o.x - reef.grotto.x, o.z - reef.grotto.z);
      const school = reef.school && Math.hypot(o.x - reef.school.x, o.z - reef.school.z) < 8;
      if (d < 16 || school) this.journal?.seeHow('reef:fish');
      if (d < 12) this.journal?.seeHow('reef:star');
    }
    const trophies = this.missions?.trophies || [];
    if (trophies.length) {
      this.journal?.seeHow('trophy:any');
      for (const id of trophies) this.journal?.seeHow('trophy:' + id);
    }
  }
  markLandmark(id) {
    if (!this.guideState) this.guideState = { landmarks: [], photos: 0 };
    const fresh = !this.guideState.landmarks.includes(id);
    if (fresh) this.guideState.landmarks.push(id);
    const n = this.journal?.seeHow('landmark:' + id) || 0;
    if (fresh && n) {
      const names = { village: 'Coralhaven', clamhall: 'Clam hall', arch: 'The arch', lamp: 'Lamp tower', redrock: 'Red rock', maze: 'Hedge maze', drain: 'Storm drain' };
      this.notice('New area: ' + (names[id] || 'somewhere new'), 'place');
    }
  }

  /** a photograph counts as meeting whatever is in front of the lens, a little further off than a walk-up */
  photoDiscover() {
    const o = this.octopus;
    if (!o || !this.journal) return 0;
    const reach = 30;
    for (const id of this.critters?.kindsNear(o, reach) || []) this.journal.seeCritter(id);
    for (const p of this.predators?.list || []) {
      if (!p.dead && Math.hypot(p.x - o.x, p.z - o.z) < reach) this.journal.seePred(p.kind);
    }
    this.tickGuide();
    return this.noteDiscoveries();
  }

  /** first sights get a stamp in the journal and a soft chime. Nothing is written on the screen. */
  noteDiscoveries() {
    const n = this.journal?.seen?.size || 0;
    if (this._seenN == null) { this._seenN = n; return 0; }
    const added = n - this._seenN;
    if (added > 0) {
      this._seenN = n;
      this.stampN = (this.stampN || 0) + added;
      if (!this.reduced) this.audio?.stamp?.();
    }
    return Math.max(0, added);
  }

  /** curling up in a sunbeam, a shell bed, or under a jetty */
  noteNook(why) {
    this.nookN = (this.nookN || 0) + 1;
    this.nookWhy = why || '';
    if (!this.reduced) this.audio?.breathe?.();
  }

  /** kelp, clam hall, porch gusts and tin-roof rain. Rate-limited so the notes stay sparse. */
  updateAmbient(dt) {
    const a = this.audio;
    if (!a || !this.octopus || !this.world) return;
    this._ambT = (this._ambT || 0) - dt;
    if (this._ambT > 0) return;
    this._ambT = 0.34;
    const o = this.octopus, w = this.world;
    const rain = !!(w.raining || this.env?.raining || this.env?.kind === 'rain' || this.env?.kind === 'storm');
    if (this.places?.indoor && !this.places.tower) {
      if (rain) a.tinRain?.();
      return;
    }
    if ((o.swim || 0) > 0.25) {
      const fans = this.village?.sway || [];
      for (let i = 0; i < fans.length; i++) {
        const f = fans[i];
        if ((f.position.x - o.x) ** 2 + (f.position.z - o.z) ** 2 < 2.8 * 2.8) { a.kelpChime?.(); break; }
      }
    }
    const hall = this.village?.plan?.hall;
    if (hall && (hall.x - o.x) ** 2 + (hall.z - o.z) ** 2 < 8 * 8) a.clamHum?.();
    const biome = w.biomeAt(o.x, o.z);
    if ((biome === 'suburb' || biome === 'town') && (w.gust || 0) > 0.2) a.porchChime?.();
  }

  /** world events: show the one that fits, remember it, and hand out its small reward once */
  tickEvents(dt) {
    const ev = this.events, o = this.octopus;
    if (!ev || !o) return;
    ev.update(dt, this);
    const id = ev.active;
    if (!id) return;
    this.noteEvent(id);
    if (id === 'lowtide') {
      const find = ev.collectPool(o.x, o.z);
      if (find) this.rewardPool(find);
    } else if (id === 'meteors' && ev.takeStar(o.x, o.z)) {
      this.decor?.placeKeep('starpebble', ev.star?.userData?.x ?? o.x, ev.star?.userData?.z ?? o.z);
    }
  }
  noteEvent(id) {
    if (!this.eventLog) this.eventLog = { seen: [] };
    if (this.eventLog.seen.includes(id)) return;
    this.eventLog.seen.push(id);
    this.journal?.seeHow('event:' + id);
    if (id === 'bloom') {
      const o = this.octopus;
      this._bloomSips = (this._bloomSips || 0) + 1;
      o.health = Math.min(CONFIG.octopus.maxHealth, (o.health || 0) + 4);
      o.wetness = Math.min(1, (o.wetness || 0) + 0.08);
    }
  }
  rewardPool(find) {
    const id = find === 'shell' ? 'shellhalf' : find === 'rare' ? 'coral' : 'pebble';
    this.inv?.add(id);
    this.journal?.seeItem(id);
    this._poolRewards = (this._poolRewards || 0) + 1;
  }

  // ------------------------------------------------------------------ biome octopuses, talk, missions
  quest(type, payload) {
    if (!this.missions) return [];
    const ids = onEvent(this.missions, type, payload || {});
    if (ids.length) this.noteReady(ids);
    return ids;
  }
  noteReady(ids) {
    if (!ids?.length) return;
    const m = missionById(ids[0]);
    const el = document.getElementById('mission-toast');
    if (el && m) {
      el.hidden = false;
      el.textContent = '★ ' + m.title;
      clearTimeout(this._toast);
      this._toast = setTimeout(() => { el.hidden = true; }, 2400);
    }
    this.audio?.telepathy?.();
  }
  grantMission(reward) {
    if (!reward) return;
    if (reward.xp) this.levels?.add(reward.xp);
    for (const it of reward.items || []) if (it?.id) this.inv?.add(it.id, it.n || 1);
    this.applyMissionPerks();
    if ((reward.trophies || []).includes('Six Tides Legend')) { this.shimmer?.burst('level'); this.npcs?.rainbowBurst?.(); }
    const m = missionById(reward.id);
    this.playHud?.rewardToast?.({
      heading: 'Mission complete!',
      subtitle: m?.title || '',
      entries: rewardEntries(reward),
      icon: 'trophy',
    });
    this.saveSoon?.('mission');
  }
  noteCaseClues() {
    if (!this.caseFile) return;
    const added = syncClues(this.caseFile, this.missions);
    for (const id of added) {
      const clue = clueByElder(id);
      const who = npcById(id);
      if (!clue || !who) continue;
      this.playHud?.rewardToast?.({
        heading: 'New clue for your Case File',
        subtitle: clue.title,
        description: clue.text,
        entries: [
          { icon: 'case_' + clue.shape, label: `Mystery number ${this.caseFile.numbers[id]}` },
          { icon: 'case_file', label: 'From ' + who.name },
        ],
        icon: 'case_file',
      });
    }
    if (added.length) {
      if (this.satchel) {
        this.satchel.caseFileOpen = true;
        if (this.satchel.isOpen && this.satchel.tab === 'missions') this.satchel.render();
      }
      this.saveSoon?.('case');
    }
  }
  caseRevealLines() {
    const code = orderedCode(this.caseFile) || '';
    const shown = code.split('').join(' - ');
    return [
      'I\'ve laid out every clue you gathered, and they all point the same way.',
      'The old factory in the wasteland was left running long ago, and nobody looks after it now. Its machines keep going, and oil drips from them into the river, which carries it all the way down to the sea.',
      'Each friend gave you a number marked with a shape. The shapes show the order: star, circle, hexagon, triangle, diamond, square.',
      `The code is ${shown}.`,
      'The factory door has a combination lock with a shape for each wheel. Find the factory in the wasteland and match the shapes to your Case File.',
    ];
  }
  offerCaseReveal(session, afterHandIn) {
    if (!session || session.npcId !== 'waste' || !this.caseFile || this.caseFile.revealed) return;
    if (!hasAllClues(this.caseFile)) return;
    if (!afterHandIn && session.offer?.mode === 'turnin') {
      session.caseRevealPending = true;
      return;
    }
    session.lines.push(...this.caseRevealLines());
    this.caseFile.revealed = true;
    session.caseRevealPending = false;
    this.saveSoon?.('case');
  }
  factoryLandmark() {
    return (this.world?.landmarks || []).find((l) => l.kind === 'factory') || null;
  }
  factoryLocal() {
    const f = this.factoryLandmark();
    const o = this.octopus;
    if (!f || !o) return null;
    return { f, lx: o.x - f.x, lz: o.z - f.z, dy: Math.abs((o.y || 0) - f.y) };
  }
  factoryDoorNear() {
    if (this.places?.indoor || this._factoryInside || this._lavaInside) return false;
    const loc = this.factoryLocal();
    if (!loc || loc.dy > 3) return false;
    return loc.lx >= -0.2 && loc.lx <= 6.6 && loc.lz >= 7.2 && loc.lz <= 11.0;
  }
  factoryPrompt() {
    const key = this.talkKey();
    if (this.factoryUnlocked) return key + ' — Enter factory';
    if (this.caseFile?.revealed) return key + ' — Factory lock';
    return key + ' — Factory door';
  }
  talkKey() {
    const pad = !!this.input?.pad?.connected;
    return pad ? 'Press R3' : this.mobile ? 'Tap Talk' : 'Press E';
  }
  get factoryInside() { return !!this._factoryInside; }
  get lavaInside() { return !!this._lavaInside; }
  get inSeparateLevel() { return !!(this.places?.indoor || this._factoryInside || this._lavaInside); }
  onFactoryTalk() {
    if (this.factoryUnlocked) { void this.enterFactory(); return; }
    if (!canUseLock(this.caseFile)) {
      this.notice('Locked tight. Maybe the elders know something…');
      return;
    }
    this.openFactoryLock();
  }
  openFactoryLock() {
    if (this.factoryLockOpen || this.session || this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.satchelOpen || this.photo?.on || this.paused || this.state !== 'playing') return false;
    if (!canUseLock(this.caseFile)) return false;
    this.factoryLockOpen = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; }
    if (this.input) this.input.suppressLook = true;
    this.factoryLockUi?.open();
    this.input?.releaseLock?.();
    return true;
  }
  closeFactoryLock(relock = true) {
    if (!this.factoryLockOpen) return false;
    this.factoryLockOpen = false;
    if (this.input) {
      this.input.suppressLook = false;
      this.input.keys.clear();
      this.input.pressed.clear();
    }
    this.factoryLockUi?.close();
    if (this.octopus) this.octopus.dialogueSafe = !!(this.session || this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen);
    if (relock && this.state === 'playing' && !this.paused && !this.satchelOpen) this.input?.requestLock?.();
    return true;
  }
  tryFactoryCode() {
    if (!this.factoryLockOpen || this._lockWobble || this.factoryUnlocked) return;
    if (checkLock(this.caseFile, this.factoryWheels)) { this.unlockFactory(); return; }
    this.audio?.lockWrong?.();
    this.factoryLockUi?.wobble(!!this.reduced);
    this._lockWobble = true;
    setTimeout(() => { this._lockWobble = false; }, 350);
  }
  unlockFactory() {
    if (this.factoryUnlocked) return;
    this.factoryUnlocked = true;
    this._lockAnswer = correctWheels(this.caseFile);
    this.saveNow('factory');
    this.closeFactoryLock();
    this.audio?.lockOpen?.();
    this.playHud?.rewardToast?.({
      heading: 'Factory door unlocked',
      subtitle: 'The old wasteland factory',
      description: 'The wheels click into place and the big door swings open.',
      entries: [{ icon: 'case_file', label: 'Factory door opened' }],
      icon: 'case_file',
    });
    const swing = () => {
      this.audio?.doorOpen?.();
      const fac = this.view?.factory;
      if (fac) fac.setDoor(true, !!this.reduced);
      else this.finishFactoryDoor();
      if (this.reduced) this.finishFactoryDoor();
    };
    if (this.reduced) swing();
    else setTimeout(swing, 250);
  }
  finishFactoryDoor() {
    if (!this.world) return;
    openFactoryDoorCollider(this.world, DOOR_OPEN_ANGLE);
    const o = this.octopus;
    if (!o) return;
    const r = this.world.resolve(o.x, o.z, 0.55);
    if (r && (r.x !== o.x || r.z !== o.z)) { o.x = r.x; o.z = r.z; }
  }
  syncFactoryDoor(snap) {
    const fac = this.view?.factory;
    if (fac) fac.onOpened = () => this.finishFactoryDoor();
    if (this.factoryUnlocked && !this._lockAnswer) this._lockAnswer = correctWheels(this.caseFile);
    this.syncFactoryWheels(!!snap || !!this.factoryUnlocked || !!this.reduced);
    if (fac) fac.setDoor(!!this.factoryUnlocked, !!snap || !!this.reduced);
    if (snap && this.factoryUnlocked) this.finishFactoryDoor();
  }
  syncFactoryWheels(immediate) {
    const fac = this.view?.factory;
    if (!fac) return;
    const values = this.factoryUnlocked ? (this._lockAnswer || correctWheels(this.caseFile) || this.factoryWheels) : this.factoryWheels;
    fac.setWheels(values, !!immediate || !!this.reduced || !!this.factoryUnlocked);
  }
  factoryAudio(o) {
    const inside = !!this._factoryInside;
    if (inside) return { inside: true, quiet: this._humQuiet || 0, open: true, complete: !!this.factoryInterior?.complete, dist: 0 };
    const f = this.factoryLandmark();
    if (!f || !o) return null;
    return { dist: Math.hypot(o.x - f.x, o.z - f.z), open: !!this.factoryUnlocked, complete: !!this.factoryInterior?.complete, inside: false };
  }
  showDoorwayLine() {
    this.notice('It\'s a dark doorway, and the machines rumble softly inside… Let\'s get ready before going in.');
    this._doorMsgAt = this.runTime || 0;
  }
  noteDoorwayWalk() {
    if (this.factoryUnlocked) return;
    const loc = this.factoryLocal();
    if (!loc || loc.dy > 3) return;
    if (loc.lx < 0.6 || loc.lx > 5.4 || loc.lz < 7.2 || loc.lz > 8.0) return;
    if ((this.runTime || 0) - (this._doorMsgAt || -100) < 8) return;
    this.showDoorwayLine();
  }
  preloadFactoryInterior(o) {
    const f = this.factoryLandmark();
    if (!f || !o) return;
    if (Math.hypot(o.x - f.x, o.z - f.z) > 30) return;
    void this.ensureFactoryInterior().catch(() => {});
  }
  async ensureFactoryInterior() {
    if (this._factoryView) return this._factoryView;
    if (this._factoryLoading) return this._factoryLoading;
    const job = (async () => {
      await installInteriorFromUrl(interiorAssetUrl());
      const view = createFactoryInterior(this.scene);
      if (!view) throw new Error('interior');
      view.onClunk = () => { if (!this.reduced) this.audio?.valveShut?.(); };
      this._factoryView = view;
      this._factoryReady = true;
      view.snap(this.factoryInterior);
      view.group.visible = !!this._factoryInside;
      return view;
    })();
    this._factoryLoading = job;
    try { return await job; }
    finally { if (this._factoryLoading === job) this._factoryLoading = null; }
  }
  async enterFactory() {
    if (!this.factoryUnlocked || this._factoryInside || this._facPhase || this.state !== 'playing') return false;
    try {
      await this.ensureFactoryInterior();
    } catch {
      this.notice('The doorway is stuck for now. Try again in a moment.');
      return false;
    }
    this._factoryOutdoor = null;
    this._facPhase = 'in';
    this._facPhaseT = 0;
    return true;
  }
  leaveFactory() {
    if (!this._factoryInside || this._facPhase) return false;
    this._facPhase = 'out';
    this._facPhaseT = 0;
    return true;
  }
  stepFactoryPhase(dt) {
    const o = this.octopus;
    this._facPhaseT += dt;
    const k = Math.min(1, this._facPhaseT / 0.3);
    const el = document.getElementById('fade');
    if (el) el.style.opacity = (k < 0.5 ? k * 2 : (1 - k) * 2).toFixed(3);
    if (o) o.group.scale.setScalar(Math.max(0.05, (o.sz || 1) * (1 - Math.sin(k * Math.PI) * 0.65)));
    if (k < 1) return;
    if (this._facPhase === 'in') this.placeInsideFactory(true);
    else this.finishLeaveFactory();
    this._facPhase = null;
    if (o) o.group.scale.setScalar(o.sz || 1);
    if (el && !this.seaMoment && !this.grottoMoment) el.style.opacity = '0';
  }
  placeInsideFactory(intro) {
    const o = this.octopus;
    if (!o) return;
    if (!this._factoryOutdoor) this._factoryOutdoor = { x: o.x, z: o.z, y: o.y, heading: o.heading };
    this._factoryInside = true;
    this.factoryInterior.inside = true;
    this._exitArmed = false;
    this._toxin = 0;
    o.x = FACTORY_SPAWN.x;
    o.y = FACTORY_SPAWN.y;
    o.z = FACTORY_SPAWN.z;
    o.heading = Math.PI;
    o.speed = 0;
    o.swim = 0;
    o.dive = 0;
    o.climb = null;
    o.alive = true;
    if (this.input) this.input.yaw = 0;
    this.camInit = false;
    if (this._factoryView) {
      this._factoryView.snap(this.factoryInterior);
      this._factoryView.group.visible = true;
    }
    if (this.view) this.view.root.visible = false;
    if (this._factoryView) this._factoryView.group.visible = true;
    this.setFactoryCutaway(true);
    this.paintToxin();
    if (intro && !this._factoryIntroSaid) {
      this._factoryIntroSaid = true;
      this.notice('Inside the old factory. Three valves keep the machines running, and three parts could help clean the river.');
    }
  }
  finishLeaveFactory() {
    const o = this.octopus;
    const door = factoryDoorPoint(this.world);
    let x = this._factoryOutdoor?.x, z = this._factoryOutdoor?.z;
    if (x == null || z == null) { x = door?.x ?? 0; z = door?.z ?? 0; }
    if (this.world && o) {
      let r = this.world.resolve(x, z, 0.55);
      if (door && Math.hypot(r.x - x, r.z - z) > 1.4) r = this.world.resolve(door.x, door.z, 0.55);
      o.x = r.x; o.z = r.z;
      o.y = this.world.heightAt(o.x, o.z);
      o.heading = 0;
      o.speed = 0;
      o.swim = 0;
      o.dive = 0;
      o.climb = null;
    }
    if (this.input) this.input.yaw = Math.PI;
    this._factoryInside = false;
    this.factoryInterior.inside = false;
    this.setFactoryCutaway(false);
    if (this._factoryView) this._factoryView.group.visible = false;
    if (this.view) {
      this.view.root.visible = true;
      this.view.flushAround(o.x, o.z, 80);
    }
    this.camInit = false;
    this.paintToxin();
  }
  /** Hide outdoor scenery while the factory is its own level, and put it back exactly as it was. */
  setFactoryCutaway(on) {
    if (on) {
      if (this._cutHidden) return;
      const keep = new Set([this.octopus?.group, this._factoryView?.group, this._lavaCavern?.group, this.sky, this.guide?.beacon, this.guide?.mesh].filter(Boolean));
      const saved = [];
      const kids = this.scene?.children || [];
      for (let i = 0; i < kids.length; i++) {
        const c = kids[i];
        if (!c.visible || c.isLight || keep.has(c)) continue;
        saved.push(c);
        c.visible = false;
      }
      this._cutHidden = saved;
    } else if (this._cutHidden) {
      for (let i = 0; i < this._cutHidden.length; i++) this._cutHidden[i].visible = true;
      this._cutHidden = null;
    }
  }
  async _finishPendingEnter() {
    const pending = this._pendingFactoryEnter;
    if (!pending) return;
    try {
      await this.ensureFactoryInterior();
      if (!this._pendingFactoryEnter) return;
      this._pendingFactoryEnter = false;
      this.placeInsideFactory(false);
    } catch {
      this._pendingFactoryEnter = false;
      if (this.factoryInterior) this.factoryInterior.inside = false;
      this.notice('The doorway is stuck for now. Try again in a moment.');
    }
  }
  factoryInteriorPrompt(o) {
    if (!o) return '';
    for (let i = 0; i < 3; i++) {
      if (!this.factoryInterior.valves[i] && nearValve(o.x, o.z, i, 2.2)) return this.talkKey() + ' — Shut off the ' + VALVES[i].shape + ' valve';
    }
    for (let i = 0; i < 3; i++) {
      if (!this.factoryInterior.parts[i] && nearPart(o.x, o.z, i, 2.2)) return this.talkKey() + ' — Pick up the ' + PARTS[i].name;
    }
    if (nearExit(o.x, o.z, 2.5)) return this.talkKey() + ' — Leave factory';
    if (!o.climb && o.pushT > 0.2 && o._hit?.col?.climb) return 'R · Climb';
    return '';
  }
  onFactoryInteriorTalk() {
    const o = this.octopus;
    if (!o || this._facPhase) return;
    for (let i = 0; i < 3; i++) {
      if (!this.factoryInterior.valves[i] && nearValve(o.x, o.z, i, 2.2)) { this.shutValve(i); return; }
    }
    for (let i = 0; i < 3; i++) {
      if (!this.factoryInterior.parts[i] && nearPart(o.x, o.z, i, 2.2)) { this.collectPart(i); return; }
    }
    if (nearExit(o.x, o.z, 2.5)) this.leaveFactory();
  }
  shutValve(i) {
    const s = this.factoryInterior;
    if (!s || s.valves[i] || i < 0 || i > 2) return false;
    s.valves[i] = true;
    const v = VALVES[i];
    this.playHud?.rewardToast?.({ heading: v.heading, description: v.text, icon: v.icon, entries: [{ icon: v.icon, label: v.shape + ' valve' }] });
    if (this.reduced && this._factoryView) this._factoryView.snap(s);
    if (this.reduced) this.audio?.valveShut?.();
    this.noteFactoryComplete();
    this.saveNow('factory');
    return true;
  }
  collectPart(i) {
    const s = this.factoryInterior;
    if (!s || s.parts[i] || i < 0 || i > 2) return false;
    s.parts[i] = true;
    const p = PARTS[i];
    const node = this._factoryView?.group?.getObjectByName(['part_filter_housing', 'part_pump_rotor', 'part_pressure_seal'][i]);
    if (node) node.visible = false;
    this.octopus?.scoopToward?.(p.x, p.y, p.z);
    this.playHud?.rewardToast?.({ heading: p.heading, description: p.text, icon: 'case_file', entries: [{ icon: 'case_file', label: p.name }] });
    this.noteFactoryComplete();
    this.saveNow('factory');
    return true;
  }
  noteFactoryComplete() {
    const s = this.factoryInterior;
    if (!s || s.complete) return;
    if (!s.valves.every(Boolean) || !s.parts.every(Boolean)) return;
    s.complete = true;
    this._humQuiet = 0;
    this.playHud?.rewardToast?.({
      heading: 'Factory shut down!',
      description: 'All three valves are closed and you have the filter parts. Head back out when you\'re ready.',
      icon: 'case_file',
      entries: [{ icon: 'case_file', label: 'Factory shut down' }],
    });
    this.saveNow('factory');
  }
  tickFactoryInterior(dt, o) {
    if (!o || !this.factoryInterior) return;
    const moved = Math.hypot(o.x - FACTORY_SPAWN.x, o.z - FACTORY_SPAWN.z);
    if (moved > 1.2) this._exitArmed = true;
    if (this._exitArmed && o.z > 8.6 && Math.abs(o.x) < 2.2) { this.leaveFactory(); return; }
    if (!this.factoryInterior.valves[2] && o.y > 1.05 && o.x >= -9.6 && o.x <= -6.6 && o.z <= -11.4 && o.z >= -23.6) {
      const hit = { x: o.x, z: o.z, y: o.y, squeeze: !!o.squeezeHeld, prevX: o.x, prevZ: o.z, hit: false };
      const r = this.factoryProxy.resolve(o.x, Math.max(-23.5, o.z - 0.8 * dt), 0.7 * (o.sz || 1), hit);
      o.x = r.x; o.z = r.z;
    }
    for (let i = 0; i < 3; i++) {
      if (!this.factoryInterior.parts[i] && nearPart(o.x, o.z, i, 1.3)) { this.collectPart(i); break; }
    }
    if (o._hit?.hit && o._hit.col?.grate && !o.squeezeHeld && !this._grateTold) {
      this._grateTold = true;
      const pad = !!this.input?.pad?.connected;
      const how = pad ? 'Hold LB + RB to squeeze under it.' : this.mobile ? 'Hold SQUEEZE to squeeze under it.' : 'Hold Z to squeeze under it.';
      this.notice('A low gap under the grate. ' + how);
    }
    const valve2 = !!this.factoryInterior.valves[1];
    const inPool = !valve2 && inToxinPool(o.x, o.z);
    const inBasin = inCleanBasin(o.x, o.z);
    if (inPool) {
      const mult = toxinFillMult({
        tier: this.armour?.equipped,
        shell: o.armor, polish: o.polish, perk: o.perkShell, shop: o.shopArmor,
        kelp: o.buff?.kelp > 0, shieldClosed: o.shieldClosed || 0,
      });
      this._toxin = Math.min(1, (this._toxin || 0) + 0.09 * mult * dt);
    } else this._toxin = Math.max(0, (this._toxin || 0) - (inBasin ? 0.4 : 0.03) * dt);
    if (inBasin && !this._basinSaid) {
      this._basinSaid = true;
      this.notice('Clean water. You feel fresh again.');
    }
    if ((this._toxin || 0) >= 0.5 && !this._toxinWarned) {
      this._toxinWarned = true;
      this.notice('The oily water is making you feel queasy. The clean basin in the Pump Hall will freshen you up.');
    }
    if ((this._toxin || 0) >= 1) { this.factoryWoozy(); return; }
    if (this.factoryInterior.complete) this._humQuiet = Math.min(1, (this._humQuiet || 0) + dt / 3);
    this.paintToxin(inPool);
    if (inWing2(o.x, o.z) || (this._toxin || 0) > 0.001) this.paintToxin(true);
  }
  factoryWoozy() {
    const o = this.octopus;
    if (!o || !this._factoryInside) return;
    o.alive = true;
    o.health = Math.max(60, o.health || 0);
    o.deadT = 0;
    o.lastDamage = null;
    o.x = FACTORY_SPAWN.x;
    o.y = 0;
    o.z = FACTORY_SPAWN.z;
    o.heading = Math.PI;
    o.speed = 0;
    o.climb = null;
    o.tunnel = null;
    o.carried = null;
    this._toxin = 0;
    this._exitArmed = false;
    this.camInit = false;
    if (this.state === 'dead') this.state = 'playing';
    this.notice('You feel woozy and wake up by the door, safe and sound.');
    const el = document.getElementById('fade');
    if (el) {
      el.style.opacity = '0.8';
      setTimeout(() => { if (!this._facPhase && el.style.opacity === '0.8') el.style.opacity = '0'; }, 320);
    }
    this.paintToxin();
  }
  paintToxin(force) {
    const el = document.getElementById('toxin');
    if (!el) return;
    const show = !!this._factoryInside && (force || (this._toxin || 0) > 0.001 || (this.octopus && inWing2(this.octopus.x, this.octopus.z)));
    el.hidden = !show;
    const pct = Math.round(Math.max(0, Math.min(1, this._toxin || 0)) * 100);
    const fill = el.querySelector('.toxin-fill');
    const label = el.querySelector('.toxin-pct');
    if (fill) fill.style.width = pct + '%';
    if (label) label.textContent = pct + '%';
    el.classList.toggle('hot', pct >= 75);
    const meter = el.querySelector('.toxin-bar');
    if (meter) meter.setAttribute('aria-valuenow', String(pct));
  }
  offerFactoryVesper(session, afterHandIn) {
    if (!session || session.npcId !== 'waste') return;
    const s = this.factoryInterior;
    if (!s?.complete || s.vesperSaid) return;
    if (!afterHandIn && session.offer?.mode === 'turnin') {
      session.factoryVesperPending = true;
      return;
    }
    session.lines.push(
      'You shut the old factory down? Wonderful. The drips will stop feeding the river now.',
      'Bring those three parts to the river mouth. Together we can build a filtration system to clean the water that\'s already there.',
    );
    s.vesperSaid = true;
    session.factoryVesperPending = false;
    this.saveSoon?.('factory');
  }
  rememberLavaDoor() {
    return entranceReturn(this.lavaSite, this.world);
  }
  seatLavaEntrance() {
    if (!this.world || this._lavaSeated) return;
    this._lavaSeated = true;
    const site = lavaEntranceSite(this.world);
    this.lavaSite = site;
    const view = createLavaEntrance(this.scene);
    this._lavaEntrance = view;
    if (!view || !site) return;
    view.place(site.x, site.y, site.z, site.yaw);
    view.apply({ revealed: !!this.filtration?.wastePackaged }, 0, !!this.reduced);
    this.addLavaCollider();
  }
  addLavaCollider() {
    const site = this.lavaSite;
    if (!this.world || !site || this._lavaCol) return;
    const c = entranceLocal(site, 0, -0.6);
    this._lavaCol = this.world.addOrientedBox(c.x, c.z, 4.2, 2.6, site.yaw || 0, {
      kind: 'lava', climb: false, ceiling: site.y + 6,
    });
  }
  ensureCelebration() {
    if (this._celebration || !this.scene) return;
    const plan = this.village?.plan || { x: 0, z: 760 };
    this._celebration = createCelebration(this.scene, plan);
  }
  lavaEntranceNear() {
    const site = this.lavaSite, o = this.octopus;
    if (!site || !o || this.places?.indoor || this._factoryInside || this._lavaInside || this._lavaPhase) return false;
    const door = entranceLocal(site, 0, 2.2);
    return Math.hypot(o.x - door.x, o.z - door.z) <= 2.6 && Math.abs((o.y || 0) - site.y) < 4;
  }
  lavaEntrancePrompt() {
    const key = this.talkKey();
    if (this.filtration?.wastePackaged) return key + ' — ' + ENTER_PROMPT;
    return key + ' — ' + ALCOVE_PROMPT;
  }
  onLavaEntranceTalk() {
    if (this._lavaPhase || this._lavaInside) return;
    if (!this.filtration?.wastePackaged) { this.notice(INSPECT_LINE); return; }
    void this.enterLava();
  }
  preloadLavaCavern(o) {
    const site = this.lavaSite;
    if (!site || !o || !this.filtration?.wastePackaged) return;
    if (Math.hypot(o.x - site.x, o.z - site.z) > 30) return;
    void this.ensureLavaCavern().catch(() => {});
  }
  async ensureLavaCavern() {
    if (this._lavaCavern) return this._lavaCavern;
    if (this._lavaLoading) return this._lavaLoading;
    const job = (async () => {
      await installLavaCavernFromUrl(lavaCavernAssetUrl());
      const view = createLavaCavern(this.scene);
      if (!view) throw new Error('cavern');
      this._lavaCavern = view;
      this._lavaReady = true;
      view.group.visible = !!this._lavaInside;
      return view;
    })();
    this._lavaLoading = job;
    try { return await job; }
    finally { if (this._lavaLoading === job) this._lavaLoading = null; }
  }
  async enterLava() {
    if (!this.filtration?.wastePackaged || this._lavaInside || this._factoryInside || this.places?.indoor || this._lavaPhase || this._facPhase || this.state !== 'playing') return false;
    try {
      await this.ensureLavaCavern();
    } catch {
      this.notice(BLOCKED_LINE);
      return false;
    }
    if (!this._lavaCavern) { this.notice(BLOCKED_LINE); return false; }
    this._lavaOutdoor = this.rememberLavaDoor();
    this._lavaPhase = 'in';
    this._lavaPhaseT = 0;
    return true;
  }
  leaveLava() {
    if (!this._lavaInside || this._lavaPhase) return false;
    this._lavaPhase = 'out';
    this._lavaPhaseT = 0;
    return true;
  }
  stepLavaPhase(dt) {
    const o = this.octopus;
    this._lavaPhaseT += dt;
    const k = Math.min(1, this._lavaPhaseT / 0.3);
    const el = document.getElementById('fade');
    if (el) el.style.opacity = (k < 0.5 ? k * 2 : (1 - k) * 2).toFixed(3);
    if (o) o.group.scale.setScalar(Math.max(0.05, (o.sz || 1) * (1 - Math.sin(k * Math.PI) * 0.65)));
    if (k < 1) return;
    if (this._lavaPhase === 'in') this.placeInsideLava();
    else this.finishLeaveLava();
    this._lavaPhase = null;
    if (o) o.group.scale.setScalar(o.sz || 1);
    if (el && !this.seaMoment && !this.grottoMoment) el.style.opacity = '0';
  }
  placeInsideLava() {
    const o = this.octopus;
    if (!o) return;
    if (!this._lavaOutdoor) this._lavaOutdoor = this.rememberLavaDoor();
    this._lavaInside = true;
    if (this.finale) this.finale.inside = true;
    this._lavaExitArmed = false;
    o.x = 0;
    o.y = 0;
    o.z = -2.2;
    o.heading = Math.PI;
    o.speed = 0;
    o.swim = 0;
    o.dive = 0;
    o.climb = null;
    o.alive = true;
    if (this.input) this.input.yaw = 0;
    this.camInit = false;
    this._celebration?.setOn(false);
    if (this._lavaCavern) this._lavaCavern.group.visible = true;
    if (this.view) this.view.root.visible = false;
    this.setFactoryCutaway(true);
  }
  finishLeaveLava() {
    const o = this.octopus;
    const back = this._lavaOutdoor || this.rememberLavaDoor();
    if (this.world && o && back) {
      let r = this.world.resolve(back.x, back.z, 0.55);
      o.x = r.x; o.z = r.z;
      o.y = this.world.heightAt(o.x, o.z);
      o.heading = 0;
      o.speed = 0;
      o.swim = 0;
      o.dive = 0;
      o.climb = null;
    }
    if (this.input) this.input.yaw = Math.PI;
    this._lavaInside = false;
    if (this.finale) this.finale.inside = false;
    this.setFactoryCutaway(false);
    if (this._lavaCavern) this._lavaCavern.group.visible = false;
    if (this.view && o) {
      this.view.root.visible = true;
      this.view.flushAround(o.x, o.z, 80);
    }
    this.camInit = false;
    this._celebration?.setOn(!!this.finale?.celebrated);
  }
  async _finishPendingLava() {
    if (!this._pendingLavaEnter) return;
    try {
      await this.ensureLavaCavern();
      if (!this._pendingLavaEnter) return;
      this._pendingLavaEnter = false;
      this.placeInsideLava();
    } catch {
      this._pendingLavaEnter = false;
      if (this.finale) this.finale.inside = false;
      this.notice(BLOCKED_LINE);
    }
  }
  lavaInteriorPrompt(o) {
    if (!o) return '';
    if (!this.finale?.wasteDisposed && lavaNearDrop(o.x, o.z)) return this.talkKey() + ' — ' + DROP_PROMPT;
    if (this._lavaExitArmed && lavaNearExitTalk(o.x, o.z)) return this.talkKey() + ' — ' + LEAVE_PROMPT;
    return '';
  }
  onLavaTalk() {
    const o = this.octopus;
    if (!o || this._lavaPhase) return;
    if (!this.finale?.wasteDisposed && lavaNearDrop(o.x, o.z)) { this.dropWaste(); return; }
    if (this._lavaExitArmed && lavaNearExitTalk(o.x, o.z)) this.leaveLava();
  }
  dropWaste() {
    if (!this._lavaInside || this.finale?.wasteDisposed || this._lavaPhase) return false;
    this.finale.wasteDisposed = true;
    this._lavaCavern?.beginDrop();
    if (this.reduced) this._lavaCavern?.apply(this.finale, 2, true);
    this.audio?.lavaSizzle?.();
    this.playHud?.rewardToast?.(DROP_TOAST);
    this.saveNow('finale');
    return true;
  }
  tickLava(dt, o) {
    if (!o) return;
    if (Math.hypot(o.x, o.z + 2.2) >= 1.2) this._lavaExitArmed = true;
    if (this._lavaExitArmed && lavaWalksOut(o.x, o.z)) { this.leaveLava(); return; }
  }
  lavaRest() {
    const o = this.octopus;
    if (!o || !this._lavaInside) return;
    o.alive = true;
    o.health = Math.max(70, o.health || 0);
    o.deadT = 0;
    o.lastDamage = null;
    o.x = 0;
    o.y = 0;
    o.z = -2.2;
    o.heading = Math.PI;
    o.speed = 0;
    o.climb = null;
    this._lavaExitArmed = false;
    this.camInit = false;
    if (this.state === 'dead') this.state = 'playing';
    this.notice('The cavern is warm. You rest a moment by the path.');
  }
  grantFinale() {
    if (!this.finale || this.finale.celebrated) return false;
    this.finale.celebrated = true;
    this.finale.inside = !!this._lavaInside;
    grantStoryReward(this.missions, FINALE_REWARD);
    this.playHud?.rewardToast?.(HERO_TOAST);
    if (!this._finaleFanfare) {
      this._finaleFanfare = true;
      this.audio?.finaleFanfare?.();
    }
    this.ensureCelebration();
    this._celebration?.setOn(!this._lavaInside);
    this.saveNow('finale');
    return true;
  }
  offerFinaleNana(session, afterHandIn) {
    if (!session || session.npcId !== 'sea') return;
    const fin = this.finale;
    if (!fin?.wasteDisposed || fin.celebrated) return;
    if (!afterHandIn && session.offer?.mode === 'turnin') {
      session.finalePending = true;
      return;
    }
    session.lines.push(...FINALE_LINES);
    session.finalePending = false;
    this.grantFinale();
  }
  warmFinaleLine(session) {
    if (!session || !this.finale?.celebrated) return;
    if (session.offer?.mode || session.finalePending) return;
    const line = WARM_LINES[session.npcId];
    if (line && !session.lines.includes(line)) session.lines.push(line);
  }
  filtrationNear() {
    const s = this.filtrationSite, o = this.octopus;
    if (!s || !o || this.places?.indoor || this._factoryInside || this._lavaInside) return false;
    return Math.hypot(o.x - s.x, o.z - s.z) <= 2.6;
  }
  filtrationPrompt() {
    if (!this.filtration || !this.filtrationSite) return '';
    if (this.filtration.built) return '';
    const key = this.talkKey();
    if (!this.factoryInterior?.complete) return key + ' — Look at the old foundation';
    return key + ' — Build the filtration system';
  }
  onFiltrationTalk() {
    const f = this.filtration;
    if (!f || f.built) return;
    if (this.factoryInterior?.complete) { this.buildFiltration(); return; }
    this.notice(foundationLine(!!this.factoryInterior?.vesperSaid));
  }
  buildFiltration() {
    const f = this.filtration;
    if (!f || f.built || !this.factoryInterior?.complete) return false;
    f.built = true;
    f.progress = 0;
    f.toasted = 0;
    f.wastePackaged = false;
    this._filtrationView?.beginPop();
    this._filtrationView?.apply(f, 0, !!this.reduced);
    this.syncRiverClarity();
    this.playHud?.rewardToast?.({
      heading: 'Filtration system built!',
      description: 'The three parts fit together perfectly. Clean water trickles back into the river.',
    });
    this.saveNow('filtration');
    this.refreshFiltrationCard();
    return true;
  }
  filtrationPaused() {
    if (this.paused || this.satchelOpen || this.session || this.factoryLockOpen) return true;
    if (this.places?.indoor || this._factoryInside || this._lavaInside) return true;
    if (typeof document !== 'undefined' && document.hidden) return true;
    return false;
  }
  tickFiltration(dt) {
    const f = this.filtration;
    if (!f) return;
    const paused = this.filtrationPaused();
    if (!paused && f.built && f.progress < 100) {
      const prev = f.progress;
      const fired = stepFiltration(f, dt);
      this.toastFiltration(fired);
      if (Math.floor(f.progress + 1e-6) !== Math.floor(prev + 1e-6)) this.refreshFiltrationCard();
    }
    this._filtrationView?.apply(f, paused ? 0 : dt, !!this.reduced);
    this.syncRiverClarity();
  }
  toastFiltration(fired) {
    for (const m of fired || []) this.playHud?.rewardToast?.({ heading: m.heading, description: m.text });
  }
  setFiltrationProgress(pct) {
    const f = this.filtration;
    if (!f?.built) return f?.progress || 0;
    const fired = jumpFiltration(f, pct);
    this.toastFiltration(fired);
    this._filtrationView?.apply(f, 0, !!this.reduced);
    this.syncRiverClarity();
    this.refreshFiltrationCard();
    return f.progress;
  }
  advanceFiltration(seconds) {
    this.tickFiltration(Math.max(0, Number(seconds) || 0));
    return this.filtration?.progress || 0;
  }
  refreshFiltrationCard() {
    if (this.satchelOpen && this.satchel?.tab === 'missions') this.satchel.render();
  }
  syncRiverClarity() {
    const color = this.view?.river?.material?.color;
    if (!color) return;
    const f = this.filtration;
    color.setHex(riverColour(f?.progress || 0, !!f?.built));
  }
  filtrationPump(o) {
    const f = this.filtration, s = this.filtrationSite;
    if (!f?.built || !s || !o || this.filtrationPaused()) return null;
    return { on: true, x: s.x, y: (s.y || 0) + 1.1, z: s.z, dist: Math.hypot(o.x - s.x, o.z - s.z) };
  }
  seatFiltration() {
    if (!this.world || this._filtrationSeated) return;
    this._filtrationSeated = true;
    const site = filtrationSite(this.world);
    this.filtrationSite = site;
    if (!site) return;
    const view = createFiltration(this.scene);
    this._filtrationView = view;
    if (!view) return;
    view.place(site.x, site.y, site.z, site.yaw);
    view.apply(this.filtration, 0, !!this.reduced);
    this.addFiltrationColliders();
    this.syncRiverClarity();
  }
  _filtrationBox(box) {
    const site = this.filtrationSite;
    const [name, x0, x1, y0, y1, z0, z1] = box;
    const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2;
    const hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
    const yaw = site.yaw || 0, co = Math.cos(yaw), si = Math.sin(yaw);
    const x = site.x + lx * co + lz * si;
    const z = site.z - lx * si + lz * co;
    return this.world.addOrientedBox(x, z, hw, hd, yaw, {
      kind: 'filtration', climb: false, ceiling: site.y + y1, filtration: name,
    });
  }
  addFiltrationColliders() {
    if (!this.world || !this.filtrationSite || this._filtrationCols) return;
    const boxes = [
      ['filter_plinth', -2.47, 2.47, -0.8, 0.75, -1.72, 1.72],
      ['filter_intake_pipe', -4.14, -2.3, -0.3, 1.4, -0.45, 0.12],
      ['outflow_lip', -1, -0.1, 0, 0.42, 1.77, 2.13],
    ];
    if (this.filtration?.wastePackaged) boxes.push(['waste_canister', 2.51, 3.59, 0, 1.93, 0.04, 1.07]);
    this._filtrationCols = boxes.map((b) => this._filtrationBox(b));
  }
  addCanisterCollider() {
    if (!this._filtrationCols || this._filtrationCols.some((c) => c?.filtration === 'waste_canister')) return;
    this._filtrationCols.push(this._filtrationBox(['waste_canister', 2.51, 3.59, 0, 1.93, 0.04, 1.07]));
  }
  offerFiltrationVesper(session, afterHandIn) {
    if (!session || session.npcId !== 'waste') return;
    const f = this.filtration;
    if (!f?.built || f.wastePackaged || f.progress < 100) return;
    if (!afterHandIn && session.offer?.mode === 'turnin') {
      session.filtrationPending = true;
      return;
    }
    session.lines.push(
      'The river is clear again! Look how it sparkles.',
      'I\'ve gathered the filtered waste and sealed it safely in this canister. Here it is, ready for its final resting place.',
      'There\'s a secret entrance hidden in the wasteland mountains. I\'ll mark it on your map next time we talk.',
    );
    f.wastePackaged = true;
    session.filtrationPending = false;
    this.addCanisterCollider();
    this._filtrationView?.apply(f, 0, !!this.reduced);
    this.playHud?.rewardToast?.({
      heading: 'Waste packaged',
      description: 'Vesper sealed the filtered waste in a sturdy canister by the filtration station.',
    });
    this.saveNow('filtration');
    this.refreshFiltrationCard();
  }
  openTalk(npcId) {
    if (!this.missions) return;
    const session = beginTalk(npcId, this.missions);
    if (npcId === 'sea' && (this.progress?.babies || 0) > 0 && this.feelState && !this.feelState.firsts.includes('kinder')) {
      this.feelState.firsts.push('kinder');
      session.lines.unshift('Every little one you bring home makes the market kinder to you.');
      this.saveSoon?.('kinder');
    }
    const extra = this.favourLine(npcId);
    if (extra) session.lines.push(extra);
    this.offerCaseReveal(session, false);
    this.offerFactoryVesper(session, false);
    this.offerFiltrationVesper(session, false);
    const finaleAlready = !!this.finale?.celebrated;
    this.offerFinaleNana(session, false);
    if (finaleAlready) this.warmFinaleLine(session);
    this.session = session;
    this.talking = true;
    if (this.world) this.world.talking = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; }
    const n = this.npcs?.byId(npcId);
    if (this.npcs) { this.npcs.talking = n; if (n) this.npcs.play(n, 'talk', false); this.npcs.pulse(true); }
    this.audio?.telepathy?.();
    this.dialogue?.show(session);
    if (session.ready?.length) this.noteReady(session.ready);
    this.input?.releaseLock?.();
  }
  closeTalk() {
    const n = this.npcs?.talking;
    this.session = null;
    this.talking = false;
    if (this.world) this.world.talking = false;
    if (this.octopus) this.octopus.dialogueSafe = false;
    if (n && this.npcs) this.npcs.play(n, 'idle', false);
    if (this.npcs) { this.npcs.talking = null; this.npcs.ringOn = false; }
    this.dialogue?.hide();
    if (this.state === 'playing') this.input?.requestLock?.();
  }
  openMarket() {
    if (this.marketOpen || this.session || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen || this.state !== 'playing') return false;
    this.marketOpen = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; this.octopus.polish = this.stalls?.polish ? 0.08 : 0; }
    this.marketUi?.open();
    this.input?.releaseLock?.();
    return true;
  }
  closeMarket() {
    if (!this.marketOpen) return false;
    this.marketOpen = false;
    this.marketUi?.close();
    if (this.octopus) this.octopus.dialogueSafe = !!this.session;
    if (this.state === 'playing' && !this.paused) this.input?.requestLock?.();
    return true;
  }
  openChest() {
    if (this.chestOpen || this.session || this.marketOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen || this.state !== 'playing') return false;
    this.chestOpen = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; }
    this.chestUi?.open();
    this.input?.releaseLock?.();
    return true;
  }
  closeChest() {
    if (!this.chestOpen) return false;
    this.chestOpen = false;
    this.chestUi?.close();
    if (this.octopus) this.octopus.dialogueSafe = !!this.session;
    if (this.state === 'playing' && !this.paused) this.input?.requestLock?.();
    return true;
  }
  openArmour() {
    if (this.armourOpen || this.session || this.marketOpen || this.chestOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen || this.state !== 'playing') return false;
    this.armourOpen = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; }
    this.armourUi?.open();
    this.input?.releaseLock?.();
    return true;
  }
  closeArmour() {
    if (!this.armourOpen) return false;
    this.armourOpen = false;
    this.armourUi?.close();
    if (this.octopus) this.octopus.dialogueSafe = !!this.session;
    if (this.state === 'playing' && !this.paused) this.input?.requestLock?.();
    return true;
  }
  openAbility() {
    if (this.abilityOpen || this.session || this.marketOpen || this.chestOpen || this.armourOpen || this.plotDecorOpen || this.factoryLockOpen || this.state !== 'playing') return false;
    this.abilityOpen = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; }
    this.abilityUi?.open();
    this.input?.releaseLock?.();
    return true;
  }
  closeAbility() {
    if (!this.abilityOpen) return false;
    this.abilityOpen = false;
    this.abilityUi?.close();
    if (this.octopus) this.octopus.dialogueSafe = !!this.session;
    if (this.state === 'playing' && !this.paused) this.input?.requestLock?.();
    return true;
  }
  openPlotDecor() {
    if (this.plotDecorOpen || this.session || this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.factoryLockOpen || this.state !== 'playing') return false;
    this.plotDecorOpen = true;
    if (this.octopus) { this.octopus.dialogueSafe = true; this.octopus.camoWanted = false; }
    this.plotDecorUi?.open();
    this.input?.releaseLock?.();
    return true;
  }
  closePlotDecor() {
    if (!this.plotDecorOpen) return false;
    this.plotDecorOpen = false;
    this.plotDecorUi?.close();
    if (this.octopus) this.octopus.dialogueSafe = !!this.session;
    if (this.state === 'playing' && !this.paused) this.input?.requestLock?.();
    return true;
  }
  panelsBusy() {
    return !!(this.session || this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen || this.paused || this.photo?.on || this.satchelOpen);
  }
  startRange() {
    if (this.rangeOn || this.panelsBusy()) return false;
    this.rangeOn = true;
    this.rangeLeft = RANGE_SECONDS;
    this.rangeScore = 0;
    return true;
  }
  tryInkCannon() {
    const o = this.octopus;
    if (!o?.alive || o.tunnel || o.carried || this.panelsBusy()) return false;
    const lv = this.powers?.inkCannon | 0;
    if (lv < 1 || (this.powerCool?.inkCannon || 0) > 0) return false;
    const water = !!(o.waterKind || this.world?.isShallow(o.x, o.z));
    if ((o.inkCharges || 0) > 0) o.inkCharges--;
    else if (!water) return false;
    this.powerCool.inkCannon = cooldownOf('inkCannon', lv);
    const h = o.heading || 0;
    this.shots.push({ kind: 'ink', id: 'inkCannon', x: o.x + Math.sin(h) * 0.7, y: o.y + 0.35, z: o.z + Math.cos(h) * 0.7, hx: Math.sin(h), hz: Math.cos(h), speed: 14, t: 0, life: 0.48 });
    this.audio?.ink?.();
    return true;
  }
  tryBubbleCannon() {
    const o = this.octopus;
    if (!o?.alive || o.tunnel || o.carried || this.panelsBusy()) return false;
    const lv = this.powers?.bubbleCannon | 0;
    if (lv < 1 || (this.powerCool?.bubbleCannon || 0) > 0) return false;
    this.powerCool.bubbleCannon = cooldownOf('bubbleCannon', lv);
    const h = o.heading || 0;
    this.shots.push({ kind: 'bubble', id: 'bubbleCannon', x: o.x + Math.sin(h) * 0.55, y: o.y + 0.28, z: o.z + Math.cos(h) * 0.55, hx: Math.sin(h), hz: Math.cos(h), speed: 12, t: 0, life: 0.5 });
    this.audio?.plop?.();
    return true;
  }
  trySuperBurst() {
    const o = this.octopus;
    if (!o?.alive || o.tunnel || o.carried || this.panelsBusy()) return false;
    const lv = this.powers?.superBurst | 0;
    if (lv < 1 || (this.powerCool?.superBurst || 0) > 0) return false;
    const cost = staminaOf('superBurst', lv);
    if ((o.stamina ?? 0) < cost) return false;
    o.stamina = Math.max(0, o.stamina - cost);
    o.burstT = burstSeconds(lv);
    this.powerCool.superBurst = cooldownOf('superBurst', lv);
    return true;
  }
  startleNear(x, z, r) {
    const list = this.predators?.list || [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || p.dead || p.carrying) continue;
      if (Math.hypot(p.x - x, p.z - z) <= r) p.startle(1.1);
    }
  }
  scoreAt(id, x, z, r) {
    const v = this.village;
    if (!this.rangeOn || !v?.dress?.visible) return;
    const hit = strikeTarget(v, x, z, r);
    if (hit < 0) return;
    this.rangeScore = addRangeScore(this.rangeScore, id);
    this.rangeBest = bestRange(this.rangeBest, this.rangeScore);
    const y = (v.rangeState?.[hit]?.y || 0) + 1.1;
    this.fx?.splash?.(x, y, z, 8);
    this.audio?.plop?.();
  }
  tickShots(dt) {
    let blob = null;
    for (const s of this.shots) {
      s.t += dt;
      s.x += s.hx * s.speed * dt;
      s.z += s.hz * s.speed * dt;
      if (s.kind === 'bubble') {
        this.fx?.bubbleShot?.(s.x, s.y, s.z, s.hx, s.hz);
        this.startleNear(s.x, s.z, 1.15);
        this.scoreAt(s.id, s.x, s.z, 0.95);
      } else if (s.t < s.life) {
        blob = s;
        this.scoreAt(s.id, s.x, s.z, 0.95);
      }
      if (s.t >= s.life) {
        if (s.kind === 'ink') {
          this.fx?.ink?.(s.x, s.y, s.z);
          this.scoreAt(s.id, s.x, s.z, 1.45);
        }
        s.dead = true;
      }
    }
    if (blob) this.fx?.placeBlob?.(blob.x, blob.y, blob.z, true);
    else this.fx?.placeBlob?.(0, 0, 0, false);
    if (this.shots.some((s) => s.dead)) this.shots = this.shots.filter((s) => !s.dead);
  }
  tickPowers(dt) {
    const c = this.powerCool;
    if (c) {
      if (c.inkCannon > 0) c.inkCannon = Math.max(0, c.inkCannon - dt);
      if (c.bubbleCannon > 0) c.bubbleCannon = Math.max(0, c.bubbleCannon - dt);
      if (c.superBurst > 0) c.superBurst = Math.max(0, c.superBurst - dt);
    }
    if (this.rangeOn) {
      this.rangeLeft = Math.max(0, (this.rangeLeft || 0) - dt);
      if (this.rangeLeft <= 0) {
        this.rangeOn = false;
        this.rangeBest = bestRange(this.rangeBest, this.rangeScore);
        this.saveSoon?.('range');
      }
    }
    this.tickShots(dt);
  }
  syncShopArmour() {
    const o = this.octopus;
    if (!o) return;
    const tier = armourTier(this.armour?.equipped || 'none');
    o.shopArmor = tier.cut;
    o.armourSwim = tier.swim;
    o.setShopBands?.(tier.bands);
  }
  scoopPearl() {
    const o = this.octopus;
    const spot = this.village?.scoopPearls(o.x, o.z, 1.6);
    if (!spot || this.pearlGot.includes(spot.id)) return;
    this.pearlGot.push(spot.id);
    this.pearls = clampPearls((this.pearls || 0) + 1);
    this.village.notePearl(spot.id);
    this.playHud?.pop('+1 Pearl');
    this.audio?.pearlPickup?.(this.runTime);
    o.scoopToward?.(spot.x, spot.y ?? o.y, spot.z);
    this.saveSoon?.('pearl');
  }
  dialogueAct(action) {
    if (!this.session) return;
    const res = actTalk(this.session, action, this.missions, this.caseFile);
    if (res.player) this.npcs?.pulse(false);
    else if (!res.closed) this.npcs?.pulse(true);
    this.audio?.telepathy?.();
    if (res.reward) this.grantMission(res.reward);
    this.noteCaseClues();
    if (action === 'turnin' && res.reward && this.session && !this.session.closed) {
      this.offerCaseReveal(this.session, true);
      this.offerFactoryVesper(this.session, true);
      this.offerFiltrationVesper(this.session, true);
      this.offerFinaleNana(this.session, true);
    }
    if (res.celebrate) {
      const n = this.npcs?.byId(this.session.npcId);
      if (n) this.npcs.play(n, 'celebrate', true);
      if (!this.reduced && this.octopus) this.octopus.pop = 1;
    }
    if (res.closed || this.session.closed) this.closeTalk();
    else this.dialogue?.show(this.session);
  }
  dialogueAdvance() {
    if (!this.session) return;
    const more = this.session.i < this.session.lines.length - 1;
    const mode = this.session.offer?.mode;
    if (!more && mode === 'offer') this.dialogueAct('accept');
    else if (!more && mode === 'turnin') this.dialogueAct('turnin');
    else this.dialogueAct('next');
  }
  updatePin() {
    const el = document.getElementById('mission-pin');
    if (!el) return;
    const id = this.missions?.pinned;
    const m = id && missionById(id);
    if (!m) { el.hidden = true; return; }
    el.hidden = false;
    const label = progressLabel(this.missions, id);
    el.textContent = this._pinFold ? '•' : (label ? m.title + ' — ' + label : m.title);
  }
  compassPing() {
    if (!this.missions?.perks?.includes('shell_compass')) return;
    const camps = this.world?.npcCamps || [];
    if (!camps.some((c) => !this.missions.met.includes(c.id))) return;
    this.shimmer?.burst('badge');
    this.audio?.telepathy?.();
  }
  npcMark(id) { return this.missions ? npcMarkOf(this.missions, id) : ''; }

  landmarks() {
    const w = this.world, pins = [];
    const v = this.village?.plan;
    if (v) pins.push({ x: v.x, z: v.z, kind: 'village' });
    const pearl = (w?.npcCamps || []).find((c) => c.id === 'sea');
    if (pearl) pins.push({ x: pearl.x, z: pearl.z, kind: 'pearl' });
    const den = this.abilities?.dens?.[0];
    if (den) pins.push({ x: den.x, z: den.z, kind: 'home' });
    else if (w?.shell) pins.push({ x: w.shell.x, z: w.shell.z, kind: 'home' });
    if (this.filtration?.wastePackaged && this.lavaSite) {
      pins.push({ x: this.lavaSite.x, z: this.lavaSite.z, kind: 'lava', label: 'Secret Mountain Entrance' });
    }
    return pins;
  }
  missionCtx() {
    const inv = this.inv;
    return { count: (id) => inv?.count?.(id) || 0, made: inv?.made };
  }
  cueSteps() {
    if (!this.missions || this.state !== 'playing') return;
    const mctx = this.missionCtx();
    const rec = reconcileCrafts(this.missions, mctx);
    if (rec.length) this.noteReady(rec);
    const sound = this._stepSeen instanceof Set;
    if (!sound) this._stepSeen = new Set();
    const res = noteStepCues(this._stepSeen, this.missions, mctx, this.audio, sound);
    this._stepSeen = res.seen;
    if (res.pulsed?.length) this.playHud?.pulseSteps?.(res.pulsed);
    if (res.nextLabel && (res.dings || res.ready)) this.playHud?.toast?.('Next: ' + res.nextLabel, 'note', true);
  }
  placeOf(where) {
    if (!where || !this.world) return null;
    if (where === 'plot') {
      const p = this.village?.plan?.plot;
      return p ? { x: p.x, z: p.z } : null;
    }
    if (where === 'rock') return { x: ROCK.x, z: ROCK.z };
    if (where === 'maze') {
      const m = this.places?.plan?.maze;
      return m ? { x: m.x, z: m.z } : null;
    }
    if (where === 'light' || where === 'drain') {
      const hit = (this.places?.plan?.pois || []).find((q) => q.id === where);
      return hit ? { x: hit.x, z: hit.z } : null;
    }
    if (typeof where === 'string' && where.startsWith('npc:')) {
      const id = where.slice(4);
      const live = this.npcs?.byId?.(id);
      if (live?.root?.position) return { x: live.root.position.x, z: live.root.position.z };
      const c = (this.world.npcCamps || []).find((q) => q.id === id);
      return c ? { x: c.x, z: c.z } : null;
    }
    if (where === 'haven:pebble' || where === 'haven:shellhalf') {
      const kind = where.slice(6);
      const got = this.gather?.collected;
      const o = this.octopus;
      let best = null, bd = Infinity;
      for (const g of this.world.gather || []) {
        if (!g.haven || g.kind !== kind) continue;
        if (g.got || got?.has?.(g.id)) continue;
        const d = o ? (g.x - o.x) ** 2 + (g.z - o.z) ** 2 : 0;
        if (d < bd) { bd = d; best = g; }
      }
      return best ? { x: best.x, z: best.z, dip: true } : null;
    }
    if (where === 'ingredient:fungi' || where === 'ingredient:pb') return this._ingredientPlace(where);
    return null;
  }
  _ingredientPlace(where) {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const fungiN = this.inv?.count?.('fungi') || 0;
    const pbN = this.inv?.count?.('pb') || 0;
    const gotN = this.gather?.collected?.size || 0;
    const sig = where + ':' + fungiN + ':' + pbN + ':' + gotN;
    if (this._ingSig === sig && now - (this._ingAt || 0) < 1000) return this._ingPt || null;
    const o = this.octopus;
    let best = null, bd = Infinity;
    if (where === 'ingredient:fungi') {
      const got = this.gather?.collected;
      for (const g of this.world.gather || []) {
        if (g.kind !== 'fungi' || g.got || got?.has?.(g.id)) continue;
        const d = o ? (g.x - o.x) ** 2 + (g.z - o.z) ** 2 : 0;
        if (d < bd) { bd = d; best = g; }
      }
    } else {
      const t = this.flowers?.t || 0;
      for (const f of this.world.decor?.flowers || []) {
        if (pollenOf(f.color ?? 0xffe066) !== 'pb') continue;
        if ((f.polAt ?? 0) > t) continue;
        const d = o ? (f.x - o.x) ** 2 + (f.z - o.z) ** 2 : 0;
        if (d < bd) { bd = d; best = f; }
      }
    }
    this._ingSig = sig;
    this._ingAt = now;
    this._ingPt = best ? { x: best.x, z: best.z, dip: true } : null;
    return this._ingPt;
  }
  placeWaypoint(x, z, opt = {}) {
    const w = this.world;
    if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z)) return;
    let cx, cz;
    if (w?.banded) {
      const p = clampToWalk(x, z, 0);
      cx = p.x; cz = p.z;
    } else {
      const half = w?.half || 800;
      cx = Math.min(half, Math.max(-half, x));
      cz = Math.min(half, Math.max(-half, z));
    }
    const cur = this.waypoint;
    if (opt.toggle && cur && Math.hypot(cur.x - cx, cur.z - cz) < 14) {
      this.clearWaypoint('manual');
      return;
    }
    this.waypoint = { x: +cx.toFixed(2), z: +cz.toFixed(2) };
    if (opt.dip) this.waypoint.dip = true;
    if (this.satchelOpen && this.satchel?.tab === 'map') this.satchel.renderMap?.();
    this.saveSoon?.('waypoint');
  }
  clearWaypoint(why) {
    if (!this.waypoint) return;
    this.waypoint = null;
    if (why === 'arrive') {
      this.audio?.stepDing?.();
      this.shimmer?.burst?.('badge');
    }
    if (this.satchelOpen && this.satchel?.tab === 'map') this.satchel.renderMap?.();
    this.saveSoon?.('waypoint');
  }
  guideTo(where) {
    const p = this.placeOf(where);
    if (!p) return;
    this.placeWaypoint(p.x, p.z, { toggle: false, dip: !!p.dip });
    if (this.guide && !this.guide.on) this.guide.toggle();
  }
  missionAim() {
    const nxt = activeNext(this.missions);
    if (nxt) {
      const p = this.placeOf('npc:' + nxt);
      if (p) {
        const wp = this.waypoint;
        if (!(wp && Math.hypot(wp.x - p.x, wp.z - p.z) < 8)) return { x: p.x, z: p.z, shape: 'diamond' };
      }
    }
    const id = trackedId(this.missions);
    if (!id) return null;
    const cur = stepStatus(this.missions, id, this.missionCtx()).find((r) => r.current);
    const where = stepWhere(cur);
    if (!where) return null;
    const p = this.placeOf(where);
    if (!p) return null;
    const wp = this.waypoint;
    if (wp && Math.hypot(wp.x - p.x, wp.z - p.z) < 8) return null;
    return { x: p.x, z: p.z, shape: String(where).startsWith('npc:') ? 'diamond' : 'drop' };
  }
  updateWayScreen() {
    const w = this.waypoint;
    const o = this.octopus;
    const cam = this.camera;
    if (!w || !o || !cam || this.photo?.on) { this._wayScreen = null; return; }
    const y = this.world?.heightAt?.(w.x, w.z) || 0;
    const v = this._wayV || (this._wayV = new THREE.Vector3());
    v.set(w.x, y + 3, w.z);
    v.project(cam);
    const behind = v.z > 1;
    let ux = v.x, uy = -v.y;
    if (behind) { ux = -ux; uy = -uy; }
    const off = behind || Math.abs(v.x) > 0.9 || Math.abs(v.y) > 0.9;
    const width = window.innerWidth || 1, height = window.innerHeight || 1;
    const narrow = width < 760;
    const padX = narrow ? 132 : 36, padY = narrow ? 72 : 48;
    const hw = Math.max(20, width / 2 - padX), hh = Math.max(20, height / 2 - padY);
    const ax = Math.abs(ux) < 1e-4 ? 1e6 : hw / Math.abs(ux);
    const ay = Math.abs(uy) < 1e-4 ? 1e6 : hh / Math.abs(uy);
    const t = Math.min(ax, ay);
    this._wayScreen = {
      off, dist: Math.hypot(o.x - w.x, o.z - w.z),
      x: width / 2 + ux * t, y: height / 2 + uy * t,
      ang: Math.atan2(uy, ux),
    };
  }
  objectiveView() { return buildObjective(this); }
  gatherPrompt() {
    const g = this.nearGather();
    if (!g) return '';
    const name = loreOf(g.kind)?.name || 'item';
    return 'Swim over to collect · ' + name;
  }
  nearGather() { return this.gather?.nearestLoose?.(this.octopus) || null; }
  notice(text, kind = 'note') {
    if (!text || this.state !== 'playing') return;
    this.playHud?.toast(text, kind);
  }
  armPlay(ready) {
    this._sceneReady = !!ready;
    const b = this.hud?.el?.play;
    if (!b) return;
    b.textContent = ready ? 'Play' : 'Loading…';
    b.disabled = !ready;
  }
  useQuick(i) {
    if (this.state !== 'playing' || this.paused || this.satchelOpen || this.factoryLockOpen) return false;
    const s = quickSlots(this)[i];
    if (!s) return false;
    if (s.kind === 'item') return !!this.abilities?.use(s.id);
    if (s.id === 'ink') { this.tryInk?.(); return true; }
    if (s.id === 'bite') { this.tryNip?.(); return true; }
    if (s.id === 'squeeze') { this._squeezePulse = 0.45; return true; }
    if (s.id === 'camo') { this._camoPulse = 1.1; return true; }
    return false;
  }

  /** Key P / Esc from either a real keydown (already handled) or pressKey, which only fills input.pressed. */
  photoEdge() {
    const pr = this.input?.pressed;
    if (!pr || !this.photo) return;
    const p = pr.has('KeyP');
    const esc = this.photo.on && pr.has('Escape');
    if (!p && !esc) return;
    if (p) pr.delete('KeyP');
    if (esc) pr.delete('Escape');
    if (this.satchelOpen || this.session || this.marketOpen || this.chestOpen || this.armourOpen || this.abilityOpen || this.plotDecorOpen || this.factoryLockOpen || this.paused || this.dev?.busy || this.state !== 'playing') return;
    if (esc) { this._photoLeave = true; this.photo.exit(); return; }
    if (p) this.photo.toggle();
  }

  render() { this.renderer.render(this.scene, this.camera); }
  tick = () => {
    if (this._glLost) { this.raf = 0; return; }
    const dt = frameDt(this.clock.getDelta());
    if (dt > 0) this.fps = lerp(this.fps, 1 / dt, 0.05);
    if (this._suspendTick) { this.render(); this.frame++; this.raf = requestAnimationFrame(this.tick); return; }
    this.photoEdge();
    if (this.photo?.on) { this.photo.update(dt); this.render(); this.frame++; this.raf = requestAnimationFrame(this.tick); return; }
    if (this.dev?.busy) { if (this.dev.fly) this.dev.update(dt); this.render(); this.frame++; this.raf = requestAnimationFrame(this.tick); return; }   // typing a dev command or flying: the world waits
    if (!this.paused) this.update(dt);
    else {
      if (this.factoryUnlocked && this.view?.factories) {
        for (const fac of this.view.factories) fac.update(dt, { dist: 0, reduced: !!this.reduced });
      }
      if (this.input._menuEdge) {
        this.input._menuEdge = false;
        if (this.satchelOpen) this.closeSatchel();
        if (this._reLock) { clearTimeout(this._reLock); this._reLock = null; }
        this.setPaused(false);
      } else if (this.input._bagEdge) {
        this.input._bagEdge = false;
        if (this.state === 'playing' && !this.satchelOpen) this.openSatchel();
      }
      const gp = this.input.pad.poll(dt);
      if (gp && this.state === 'playing') {
        if (this.satchelOpen) {
          if (gp.back || gp.ink || gp.pause) this.closeSatchel();
          else if (this.satchel.tab === 'map') {
            if (gp.navX || gp.navY) this.satchel.nudgeMap(gp.navX, -gp.navY, 0.18);
            if (Math.abs(gp.r) + Math.abs(gp.f) > 0.05) this.satchel.nudgeMap(gp.r, gp.f, dt);
            if (gp.a) this.satchel.placeCursor();
            if (gp.nip) this.clearWaypoint('manual');
            if (gp.shelter) this.satchel.prevTab();
            if (gp.boost) this.satchel.nextTab();
          } else {
            if (gp.navX || gp.navY) this.satchel.nav(gp.navX, gp.navY);
            if (gp.a) this.satchel.activate();
            if (gp.shelter) this.satchel.prevTab();
            if (gp.boost) this.satchel.nextTab();
          }
        } else if (gp.back) this.openSatchel();
        else if (gp.pause) this.setPaused(false);
      }
      if (this.satchelOpen) this.satchel.tick(dt);
      this.playHud?.update(0);
      this.tideClock?.update(this.env, this.clockHidden());
    }
    this.render();
    if (this.state === 'menu' && !this._warm && this.frame >= 2 && this.view) {
      this._warm = true;
      this.renderer.compile(this.scene, this.camera);   // pay for shader compile while Play is still on screen
      this.armPlay(true);
    }
    this.frame++;
    this.raf = requestAnimationFrame(this.tick);
  };
  run() { this.clock.start(); this.raf = requestAnimationFrame(this.tick); }

  /** advance the simulation without rendering (used by tests / debug) */
  advance(seconds, step = 1 / 30) {
    this._suspendTick = true;
    try { for (let t = 0; t < seconds; t += step) this.update(step); }
    finally { this._suspendTick = false; this.clock.getDelta(); }   // drop wall time so the next tick does not also apply it
  }
}
