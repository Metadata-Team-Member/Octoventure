// =====================================================================
//  WorldView - turns a WorldData into three.js objects and animates the
//  scenery (water, sprinklers, drips, rain, clouds, wind specks, sea).
//
//  The world is 1600 m across (or more), so everything static is CHUNKED:
//  the map is cut into 100 m chunks, each with its own terrain mesh and
//  per-kind InstancedMeshes (trees, rocks, grass, props, water ...). Chunks
//  are built near-first (a few ms per frame), hidden beyond the fog, and the
//  small stuff (grass, flowers ...) is further culled by distance.
// =====================================================================
import { rockMeshSurfaceAt } from './placement.js';
import { caveContaining } from './ewokCaveSpots.js';
import * as THREE from 'three';
import { blenderPropStreet } from './propsStreetModel.js';
import { reefFishTemplate } from './reefFishModel.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMat, addPatch } from './toon.js';
import { CONFIG, TERRAIN } from '../config.js';
import { smoothstep as ss, lerp, clamp } from '../util/rng.js';
import { tint, merge, at, puff, rbox, rockGeometry } from './models.js';
import { HUE_KINDS, LANDMARK_KINDS } from './props.js';
import { buildGeoLib } from './geoLib.js';
import { NORFOLK_VARIANTS } from './treeModel.js';

/** which Norfolk Island pine variant (0..2) stands at a spot: a fixed hash of its position */
function norfolkVariant(x, z) {
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return Math.floor((h - Math.floor(h)) * NORFOLK_VARIANTS.length) % NORFOLK_VARIANTS.length;
}
import { applyFade, applyBend } from './fade.js';
import { seat, instanceSpec, geoHeight, waterDisc, discMatrix, fitDisc, ringMin } from './placement.js';
import { EDGE, HAVEN, SHORE_Z, walkBox, isDryWasteland } from './bands.js';
import { createWindmillBoabMesh, boabSwayU } from './windmillBoabModel.js';
import { createFactoryMesh } from './factoryModel.js';
import { blenderPuddle } from './puddleModel.js';
import { blenderLandscapeData } from './landscapeModel.js';

export const FOG_COLOR = 0xcfe6f2;
export const CHUNK = 100;
let _dot;
/** soft round sprite so particle 'points' are circles, not squares */
let _halo = null;
/** a very soft round falloff (for glow halos; no visible edge even when large) */
export function haloTexture() {
  if (_halo) return _halo;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) { const t = i / 8; grd.addColorStop(t, `rgba(255,255,255,${(Math.exp(-t * t * 4.5) * (1 - t)).toFixed(3)})`); }
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  _halo = new THREE.CanvasTexture(c);
  return _halo;
}
export function dotTexture() {
  if (_dot) return _dot;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'); const grd = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  _dot = new THREE.CanvasTexture(c);
  return _dot;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

const RIBBON_V = [-1, -0.46, 0, 0.46, 1];
const RIBBON_A = [0.14, 0.58, 1, 0.58, 0.14];

/** tileable pale dashes. Mostly clear, so a low opacity sheet stays a hint rather than a second sea. */
function dashTexture(wide, tall, n, along) {
  const cv = document.createElement('canvas');
  cv.width = wide; cv.height = tall;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, wide, tall);
  g.lineCap = 'round';
  let s = 91;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const stroke = (x0, y0, x1, y1, w, a) => {
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + (rnd() - 0.5) * tall * 0.18, x1, y1);
    g.stroke();
  };
  for (let i = 0; i < n; i++) {
    const x = rnd() * wide, y = tall * (0.18 + rnd() * 0.64);
    const len = (along ? 22 + rnd() * 70 : 10 + rnd() * 28);
    const rise = along ? (rnd() - 0.5) * 8 : (rnd() - 0.5) * tall * 0.55;
    const a = 0.18 + rnd() * (along ? 0.55 : 0.4);
    const w = (along ? 1.4 : 1.1) + rnd() * 2.4;
    const paint = (dx) => stroke(x + dx, y, x + dx + len, y + rise, w, a);
    paint(0);
    if (x < len) paint(wide);
    if (x + len > wide - 8) paint(-wide);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** shoreline foam: a soft broken white band, strongest through the middle, with gaps so it is not a solid bar. */
function foamTexture() {
  const wide = 256, tall = 64, cv = document.createElement('canvas');
  cv.width = wide; cv.height = tall;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, wide, tall);
  const grd = g.createLinearGradient(0, 0, 0, tall);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.28, 'rgba(255,255,255,0.18)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.72)');
  grd.addColorStop(0.72, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, wide, tall);
  g.globalCompositeOperation = 'destination-out';
  let s = 17;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 22; i++) {
    g.fillStyle = `rgba(0,0,0,${0.45 + rnd() * 0.55})`;
    g.beginPath();
    g.ellipse(rnd() * wide, tall * (0.18 + rnd() * 0.64), 10 + rnd() * 28, 4 + rnd() * 10, rnd() * 3, 0, 6.2832);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const x = rnd() * wide, y = tall * (0.32 + rnd() * 0.36), len = 18 + rnd() * 40;
    g.strokeStyle = `rgba(255,255,255,${0.35 + rnd() * 0.5})`;
    g.lineWidth = 1.2 + rnd() * 2.2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + len * 0.5, y + (rnd() - 0.5) * 8, x + len, y + (rnd() - 0.5) * 4);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** soft sea sheen: wide faint ellipses, not thin strokes (those turn into scratches at a grazing angle). */
function waveStreakTexture() {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, S, S);
  let s = 53;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16; i++) {
    const x = rnd() * S, y = rnd() * S, rx = 14 + rnd() * 22, ry = 4 + rnd() * 7;
    const a = 0.05 + rnd() * 0.1;
    g.fillStyle = `rgba(236,250,255,${a})`;
    g.beginPath();
    g.ellipse(x, y, rx, ry, -0.6, 0, 6.2832);
    g.fill();
    if (x < 28 || y < 20) {
      g.beginPath();
      g.ellipse(x + S, y + S, rx, ry, -0.6, 0, 6.2832);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** one triangle sheet along the creek and its tributary. u runs downstream, v is -1..1 across. */
function ribbonGeometry(lists, lift) {
  const pos = [], col = [], uv = [], idx = [];
  const cols = RIBBON_V.length;
  for (const pts of lists) {
    const seq = [];
    for (const p of pts) if (p.r != null && p.H != null) seq.push(p);
    if (seq.length < 2) continue;
    const dist = [0];
    for (let i = 1; i < seq.length; i++) dist.push(dist[i - 1] + Math.hypot(seq[i].x - seq[i - 1].x, seq[i].z - seq[i - 1].z));
    const normals = [];
    for (let i = 0; i < seq.length; i++) {
      const a = seq[Math.max(0, i - 1)], b = seq[Math.min(seq.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      let nx = -tz, nz = tx;
      if (i && nx * normals[i - 1].x + nz * normals[i - 1].z < 0) { nx = -nx; nz = -nz; }
      normals.push({ x: nx, z: nz });
    }
    const base = pos.length / 3;
    for (let i = 0; i < seq.length; i++) {
      const p = seq[i], nrm = normals[i];
      const fade = (p.s > 0.96 ? 1 - Math.min(1, (p.s - 0.96) / 0.04) : 1) * (i > seq.length - 12 ? (seq.length - 1 - i) / 11 : 1);
      for (let c = 0; c < cols; c++) {
        const v = RIBBON_V[c];
        pos.push(p.x + nrm.x * p.r * 1.12 * v, p.H + lift, p.z + nrm.z * p.r * 1.12 * v);
        const a = RIBBON_A[c] * fade;
        col.push(1, 1, 1, a);
        uv.push(dist[i] / 3.4, v);
      }
    }
    for (let i = 0; i < seq.length - 1; i++) {
      for (let c = 0; c < cols - 1; c++) {
        const i0 = base + i * cols + c, i1 = i0 + 1, i2 = i0 + cols, i3 = i2 + 1;
        idx.push(i0, i1, i2, i1, i3, i2);
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** like instanced(), but every instance is seated on the terrain by placement.js (base on the ground, tilted/sunk as the category needs) */
function instancedSeat(world, geo, mat, list, cat, sub, color) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  mesh.count = list.length; mesh.name = sub;
  const gh = geoHeight(geo);
  list.forEach((o, i) => {
    seat(world, geo, instanceSpec(cat, sub, o, gh), _m);
    mesh.setMatrixAt(i, _m);
    if (color) { color(o, _c); mesh.setColorAt(i, _c); }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** colour of a hue-tinted prop (cars, umbrellas, towels, boat hulls) */
function hueColor(p, c) {
  const h = p.hue ?? p.tint ?? 0;
  const grey = (h * 7) % 1 < 0.3;
  return c.setHSL(h, grey ? 0.05 : 0.62, grey ? 0.62 : 0.52);
}
const coralColor = (o, c) => c.setHSL((0.92 + o.hue * 0.2) % 1, 0.62, 0.56);

// far-distance (m) beyond which a small-stuff mesh is hidden even though its chunk is drawn
/** chunks whose centre is further than this draw their trees with the low-detail geometry */
const LOD_DIST = 150;
/** deterministic puddle outline 0..3 from position */
const PUDDLE_LIFT = 0.16;   // seat the modelled basin above the carved floor; the water stays level
// ground pools drawn with the Blender puddle model (containers: trough, birdbath, bowl keep their own water inside the prop)
const MODELLED_POOLS = new Set(['puddle', 'pond', 'drip', 'aircon', 'hose', 'dam', 'tidepool']);
function puddleVariant(o) {
  const h = Math.sin(o.x * 12.9898 + o.z * 78.233) * 43758.5453;
  return Math.floor((h - Math.floor(h)) * 4) % 4;
}
const FAR = { grass: 135, flower: 110, reed: 190, beach: 120, seagrass: 120, reef: 200, drop: 160 };
// on a phone, small yard / shore clutter is only a pixel or two past ~150 m: those per-chunk draws are skipped there
const SMALL_PROPS = new Set(['post', 'plank', 'tin', 'letterbox', 'bin', 'bowl', 'birdbath', 'crabpot', 'towel', 'umbrella', 'shellhide', 'slab',
  'coralhead', 'lamp', 'haybale', 'trough', 'sheep', 'drain', 'cairn', 'hollowlog', 'culvert', 'log', 'fencehole', 'pipe', 'hoist', 'fence']);
const MOBILE_PROP_FAR = 115;

export class WorldView {
  constructor(world, scene, opts = {}) {
    this.world = world;
    this.mobile = !!opts.mobile;
    this.far = this.mobile
      ? { grass: 95, flower: 72, reed: 130, beach: 80, seagrass: 80, reef: 130, drop: 100 }
      : FAR;
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.disposables = [];
    this.time = 0;
    this.shadows = opts.shadows ?? CONFIG.graphics.shadows;
    this.stats = { chunksBuilt: 0, chunksTotal: 0, buildMs: 0 };
    this._initChunks();
    this._buildSea();
    this._buildSeaVeil();
    this._buildRiver();
    this._buildShoreFoam();
    this._buildLandmarks();
    this._buildBlenderLandscape();
    if (world.banded) { this._buildFins(); this._buildSmoke(); }
    this._buildProps();
    this._buildRain();
    this._buildClouds();
    this._buildWind();
    this._buildTransient();
    this._buildFish();
    const s = world.start;
    this.flushAround(s.x, s.z, 120);   // nearest chunks only; the rest of the ring streams in on the start screen (6 ms a frame)
    this.visRadius = CONFIG.graphics.fogFar + (this.mobile ? 0 : 70);
    this._cullT = 0;
  }

  track(o) { this.disposables.push(o); return o; }

  // ------------------------------------------------------------ chunk bookkeeping
  _initChunks() {
    const w = this.world;
    this.chunks = new Map();                      // chunk key -> THREE.Group (the land is endless: chunks stream in and out around the player)
    this.stats.chunksTotal = 0;
    this.buckets = new Map();
    const d = w.decor;
    const put = (x, z, cat, sub, item) => {
      const key = this._key(x, z);
      let b = this.buckets.get(key); if (!b) { b = {}; this.buckets.set(key, b); }
      const c = (b[cat] ??= {});
      (c[sub] ??= []).push(item);
    };
    this._put = put;
    this.landTrees = [];
    for (const t of d.trees) { if (t.kind === 'norfolk') this.landTrees.push(t); else put(t.x, t.z, 'tree', t.kind, t); }
    for (const r of d.rocks) put(r.x, r.z, 'rock', 'r', r);
    const inEwokCave = (x, z) => !!caveContaining(w.ewokCaves, x, z, 3.2, 4.2);
    for (const g of d.grass) if (!inEwokCave(g.x, g.z)) put(g.x, g.z, 'grass', 'g', g);
    for (const f of d.flowers) if (!inEwokCave(f.x, f.z)) put(f.x, f.z, 'flower', 'f', f);
    for (const r of d.reeds) if (!inEwokCave(r.x, r.z)) put(r.x, r.z, 'reed', 'r', r);
    for (const b of d.beach) put(b.x, b.z, 'beach', b.kind, b);
    for (const s of d.seagrass) put(s.x, s.z, 'seagrass', 's', s);
    for (const r of d.reef) put(r.x, r.z, 'reef', r.kind, r);
    this.landProps = [];
    for (const p of w.props) { if (LANDMARK_KINDS.has(p.kind)) this.landProps.push(p); else put(p.x, p.z, 'prop', p.kind, p); }
    for (const q of w.waters) { if (q.kind !== 'sprinkler' && q.kind !== 'rain' && q.kind !== 'sea') put(q.x, q.z, 'water', 'w', q); }
    // far (generated) regions feed the same buckets as they appear
    w.regions.onGenerate((reg) => this._ingest(reg));
    // shared geometry & materials
    this.vcMat = this.track(toonMat({ vertexColors: true, roughness: 0.9 }));
    this.whiteMat = this.track(toonMat({ color: 0xffffff, roughness: 0.95 }));
    this.grassMat = this.track(toonMat({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    for (const m of [this.vcMat, this.whiteMat, this.grassMat]) applyFade(m);
    applyBend(this.grassMat);                     // t256u: tufts sway in the wind and part around the camera line instead of only dithering   // occluders dither away between the camera and the octopus
    this.terrainMat = this.track(toonMat({ vertexColors: true, roughness: 0.95, metalness: 0 }));   // smooth (was flat-shaded facets)
    this._uSea = { value: 0 };
    this._uTime = { value: 0 };
    this._uDay = { value: 1 };
    this._uMobile = { value: this.mobile ? 1 : 0 };
    this._uSand = { value: new THREE.Color(0xf0c98a) };
    this._uDamp = { value: new THREE.Color(0xd8ae72) };
    this._uPebble = { value: new THREE.Color(0xd4b888) };
    this._uPebbleTop = { value: new THREE.Color(0xecd2a4) };
    this._uHaven = { value: new THREE.Vector4(HAVEN.x, HAVEN.z, HAVEN.floorR, HAVEN.rimR) };
    this._uChannel = { value: new THREE.Vector3(HAVEN.channelHalf, HAVEN.channelZ, 36) };
    addPatch(this.terrainMat, 'shore5', (sh) => {
      sh.uniforms.uSea = this._uSea;
      sh.uniforms.uTime = this._uTime;
      sh.uniforms.uDay = this._uDay;
      sh.uniforms.uMobile = this._uMobile;
      sh.uniforms.uSand = this._uSand;
      sh.uniforms.uDamp = this._uDamp;
      sh.uniforms.uPebble = this._uPebble;
      sh.uniforms.uPebbleTop = this._uPebbleTop;
      sh.uniforms.uHaven = this._uHaven;
      sh.uniforms.uChannel = this._uChannel;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aShore;\nvarying float vShore;\nvarying float vGround;\nvarying vec2 vGroundXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShore = aShore;\n  vGround = position.y;\n  vGroundXZ = position.xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uSea;
uniform float uTime;
uniform float uDay;
uniform float uMobile;
uniform vec3 uSand;
uniform vec3 uDamp;
uniform vec3 uPebble;
uniform vec3 uPebbleTop;
uniform vec4 uHaven;
uniform vec3 uChannel;
varying float vShore;
varying float vGround;
varying vec2 vGroundXZ;
float gHavenMask;
vec3 gHavenSand;
float havenHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float havenNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = havenHash(i);
  float b = havenHash(i + vec2(1.0, 0.0));
  float c = havenHash(i + vec2(0.0, 1.0));
  float d = havenHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float depth = uSea - vGround;
            float coast = clamp(vShore, 0.0, 1.0);
            vec3 pale = vec3(0.96, 0.84, 0.58);
            vec3 turq = vec3(0.22, 0.84, 0.78);
            vec3 deepC = vec3(0.05, 0.24, 0.42);
            float k1 = smoothstep(0.0, 1.15, depth);
            float k2 = smoothstep(1.05, 4.2, depth);
            vec3 bed = mix(mix(pale, turq, k1), deepC, k2);
            float under = coast * smoothstep(-0.05, 0.45, depth);
            vec2 hp = vGroundXZ - uHaven.xy;
            float radial = length(hp);
            float nse = sin(vGroundXZ.x * 0.07 + 1.7) * sin(vGroundXZ.y * 0.05);
            float bowl = 1.0 - smoothstep(uHaven.z, uHaven.w + nse * 6.0, radial);
            float across = 1.0 - smoothstep(uChannel.x * 0.55, uChannel.x * 1.25, abs(hp.x));
            float z0 = uChannel.y - uChannel.z;
            float along = smoothstep(z0 - 8.0, z0 + 12.0, vGroundXZ.y) * (1.0 - smoothstep(uHaven.y - 4.0, uHaven.y + 14.0, vGroundXZ.y));
            float mask = clamp(max(bowl, across * along), 0.0, 1.0);
            float wetMask = mask * smoothstep(0.0, 0.35, depth);
            gHavenMask = wetMask;
            vec3 sand = uSand;
            vec2 p = vGroundXZ;
            float dist = distance(cameraPosition.xz, p);
            float detail = uMobile > 0.5 ? 0.28 : (1.0 - smoothstep(16.0, 48.0, dist));
            float field = sin(p.x * 0.085 + 1.7) * sin(p.y * 0.073 - 0.4) * 0.65 + sin(p.x * 0.041 - p.y * 0.033) * 0.35;
            float dampM = smoothstep(0.16, 0.46, field * 0.5 + 0.5);
            float rimD = smoothstep(0.08, 0.2, field * 0.5 + 0.5) * (1.0 - smoothstep(0.42, 0.62, field * 0.5 + 0.5));
            vec3 dampCol = mix(uDamp, uDamp * 1.22 + uSand * 0.15, clamp(rimD * 1.6, 0.0, 1.0));
            sand = mix(sand, dampCol, dampM * 0.55);
            float n1 = havenNoise(p * 0.16);
            float n2 = havenNoise(p * 0.43 + vec2(7.3, 2.1));
            float clump = n1 * 0.70 + n2 * 0.30;
            float mound = smoothstep(0.38, 0.68, clump);
            float smallN = 0.0;
            float slope = 0.0;
            if (uMobile < 0.5) {
              smallN = havenNoise(p * 1.15 + vec2(3.1, 8.7));
              slope = n1 - havenNoise((p + vec2(0.85, 0.45)) * 0.16);
            }
            float smallM = smoothstep(0.42, 0.72, smallN) * detail;
            float ripWarp = havenNoise(p * 0.11 + vec2(2.0, 5.0)) - 0.5;
            float ripSide = havenNoise(p * 0.23 + vec2(8.0, 1.4));
            vec2 flow = vec2(0.82, 0.57);
            float ripAlong = p.x * flow.x + p.y * flow.y + ripWarp * 1.7 + 0.55 * sin(p.y * flow.x - p.x * flow.y);
            float fork = smoothstep(0.62, 0.86, havenNoise(p * 0.08 + vec2(9.0, 3.0)));
            float phase = ripAlong * 5.2 + ripSide * 0.85 + fork * sin(ripAlong * 2.4);
            float rip = sin(phase);
            float ripN = rip * 0.5 + 0.5;
            float slopeR = cos(phase);
            float heightV = mound * 0.62 + smallM * 0.14 + (ripN - 0.5) * 0.55 + slope * 0.12;
            float crest = smoothstep(0.05, 0.9, rip);
            float trough = smoothstep(0.05, 0.9, -rip);
            float ripLit = clamp(0.72 + slopeR * 0.16 + crest * 0.14 - trough * 0.16, 0.62, 1.16);
            float shade = mix(0.86, 1.08, smoothstep(-0.05, 0.95, heightV)) * mix(0.86, 1.06, ripLit);
            sand *= shade;
            float grain = havenNoise(p * 5.5);
            sand *= mix(1.0, 0.9 + 0.16 * grain, detail);
            vec2 cell = floor(p / 1.3);
            vec2 cf = (p / 1.3) - cell;
            float hasP = step(0.70, havenHash(cell));
            vec2 centre = vec2(0.22 + 0.56 * havenHash(cell + vec2(3.1, 1.7)), 0.22 + 0.56 * havenHash(cell + vec2(8.7, 4.2)));
            float rad = 0.08 + 0.08 * havenHash(cell + vec2(2.4, 6.5));
            vec2 dlt = (cf - centre) * 1.3;
            float ell = length(dlt) / max(rad, 0.04);
            float pebble = (1.0 - smoothstep(0.72, 1.05, ell)) * hasP * detail;
            float top = smoothstep(-0.2, 0.85, -dlt.y / max(rad, 0.04));
            vec3 pebCol = mix(uPebble, uPebbleTop, top * 0.7);
            float shad = (1.0 - smoothstep(0.85, 1.55, length(dlt - vec2(0.07, 0.05)) / max(rad, 0.04))) * hasP * detail * (1.0 - pebble);
            sand = mix(sand, sand * 0.78, clamp(shad, 0.0, 0.65));
            sand = mix(sand, pebCol, clamp(pebble, 0.0, 1.0));
            vec2 cauWarp = vec2(
              havenNoise(p * 0.17 + vec2(uTime * 0.03, 0.4)),
              havenNoise(p * 0.15 + vec2(1.7, -uTime * 0.025))
            );
            vec2 cq = p * 0.33 + (cauWarp - 0.5) * 2.2;
            float nA = havenNoise(cq * 1.7 + vec2(uTime * 0.04, 0.2));
            float nB = havenNoise(cq * 2.15 + vec2(-uTime * 0.03, 3.1));
            float cau = smoothstep(0.62, 0.9, nA * 0.62 + nB * 0.38);
            cau = cau * cau;
            if (uMobile > 0.5) cau *= 0.4;
            sand += vec3(0.064, 0.076, 0.074) * cau * mix(0.25, 1.0, uDay) * mix(0.35, 1.0, detail);
            gHavenSand = sand;
            vec3 lit = mix(diffuseColor.rgb, bed, under * 0.86 * (1.0 - wetMask));
            diffuseColor.rgb = mix(lit, sand, wetMask);
            float above = -depth;
            float wet = coast * (1.0 - wetMask) * (1.0 - smoothstep(0.0, 1.5, above)) * smoothstep(-0.2, 0.15, above);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.30, 0.18), wet * 0.62);
          }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += gHavenSand * vec3(1.18, 0.92, 0.62) * gHavenMask * (0.18 + 0.08 * uDay);`);
    });
    this.waterMat = this.track(toonMat({ color: 0x4aa8dc, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.lib = buildGeoLib();
    this.world._rockLib = this.lib;
    this.world.rockMeshSurfaceAt = rockMeshSurfaceAt;                       // the same geometry the placement audit uses
    const L = this.lib;
    this.geo = {
      tree: Object.fromEntries(Object.entries(L.tree).map(([k, g]) => [k, this.track(g)])),
      treeLod: Object.fromEntries(Object.entries(L.treeLod).map(([k, g]) => [k, this.track(g)])),
      rock: this.track(L.rock), grass: this.track(L.grass), reed: this.track(L.reed), flower: this.track(L.flower),
      shell: this.track(L.shell), weed: this.track(L.weed), wood: this.track(L.wood),
      seagrass: this.track(L.seagrass), coral: this.track(L.coral),
      water: this.track(new THREE.CircleGeometry(1, 22)),
      prop: L.propCache,
    };
    this.geo.water.rotateX(-Math.PI / 2);
    this.puddleGeo = null;
    {
      const basin = [0, 1, 2, 3].map((i) => blenderPuddle('basin_' + i));
      const water = [0, 1, 2, 3].map((i) => blenderPuddle('water_' + i));
      const storm = [0, 1, 2, 3].map((i) => blenderPuddle('storm_' + i));
      const edge = [0, 1, 2, 3].map((i) => blenderPuddle('edge_' + i));
      if ([...basin, ...water, ...storm, ...edge].every(Boolean)) {
        this.puddleGeo = { basin: basin.map((g) => this.track(g)), water: water.map((g) => this.track(g)), storm: storm.map((g) => this.track(g)), edge: edge.map((g) => this.track(g)) };
      }
    }
    this.puddleWaterMat = this.track(toonMat({ color: 0xffffff, vertexColors: true, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.geo.pad = this.track(new THREE.CircleGeometry(1, 9, 0.35, Math.PI * 2 - 0.7)); this.geo.pad.rotateX(-Math.PI / 2);   // a lily pad: a disc with a notch
    this.sludgeMat = this.track(toonMat({ color: 0xffffff, roughness: 0.35, metalness: 0, transparent: true, opacity: 0.92, emissive: 0x1a0c22, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.padMat = this.track(toonMat({ color: 0x6f9a52, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.tcol = {};
    for (const k in TERRAIN) this.tcol[k] = new THREE.Color(TERRAIN[k].color);
    this.shadowKinds = new Set(['house0', 'house1', 'house2', 'shop', 'barn', 'silo', 'shed', 'bin', 'parkedcar', 'lamp', 'shack', 'hull', 'umbrella', 'cairn', 'slab', 'hollowlog', 'birdbath', 'trough']);
    this._queue = [];
    this._lastCC = '';
  }
  _ck(ix, iz) { return iz * 1000003 + ix; }
  _key(x, z) { const h = this.world.half; return this._ck(Math.floor((x + h) / CHUNK), Math.floor((z + h) / CHUNK)); }
  _ingest(reg) {
    const put = this._put, d = reg.decor;
    for (const t of d.trees) put(t.x, t.z, 'tree', t.kind, t);
    for (const r of d.rocks) put(r.x, r.z, 'rock', 'r', r);
    for (const g of d.grass) put(g.x, g.z, 'grass', 'g', g);
    for (const f of d.flowers) put(f.x, f.z, 'flower', 'f', f);
    for (const r of d.reeds) put(r.x, r.z, 'reed', 'r', r);
    for (const b of d.beach) put(b.x, b.z, 'beach', b.kind, b);
    for (const s of d.seagrass) put(s.x, s.z, 'seagrass', 's', s);
    for (const r of d.reef) put(r.x, r.z, 'reef', r.kind, r);
    for (const p of reg.props) put(p.x, p.z, 'prop', p.kind, p);
    for (const q of reg.waters) put(q.x, q.z, 'water', 'w', q);
    reg.shells.forEach((sh, i) => put(sh.x, sh.z, 'shell', sh.k, sh));
  }
  /** far regions this chunk needs (its own, plus any whose 30 m skirt reaches it): generated before the chunk is built */
  _needRegions(ix, iz) {
    const R = this.world.regions, h = this.world.half, S = 30;
    const x0 = -h + ix * CHUNK - S, x1 = -h + (ix + 1) * CHUNK + S, z0 = -h + iz * CHUNK - S, z1 = -h + (iz + 1) * CHUNK + S;
    const [ax, az] = R.tileOf(x0, z0), [bx, bz] = R.tileOf(x1, z1);
    for (let rz = az; rz <= bz; rz++) for (let rx = ax; rx <= bx; rx++) if (!R.isOriginal(rx, rz)) R.generate(rx, rz);
  }
  _disposeChunk(key) {
    const grp = this.chunks.get(key); if (!grp) return;
    this.root.remove(grp);
    for (const o of grp.children) {
      if (o.isInstancedMesh) { o.dispose(); if (o.userData.ownGeo) o.geometry.dispose(); }
      else if (o.geometry) {
        const lod = o.userData.lod;
        if (lod) { for (const g of lod) g.dispose(); }
        else o.geometry.dispose();
      }
    }
    this.chunks.delete(key);
    this.stats.chunksFreed = (this.stats.chunksFreed ?? 0) + 1;
  }
  _propGeo(kind) {
    const had = kind in this.lib.propCache; const g = this.lib.propGeo(kind); if (!had) this.track(g); return g;
  }

  /** one mesh for many seated copies (phone chunks: one draw instead of one per kind).
   *  Every copy is baked to non-indexed triangles so mixed indexed/non-indexed props can share the mesh. */
  _merged(bits) {
    if (!bits.length) return null;
    const geos = [];
    for (const it of bits) {
      const src = it.geo;
      const g = src.index ? src.toNonIndexed() : src.clone();
      g.applyMatrix4(it.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position.count, t = it.color;
      const col = g.attributes.color;
      if (!col || col.itemSize < 3) {
        const a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { a[i * 3] = t.r; a[i * 3 + 1] = t.g; a[i * 3 + 2] = t.b; }
        g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      } else {
        for (let i = 0; i < n; i++) col.setXYZ(i, col.getX(i) * t.r, col.getY(i) * t.g, col.getZ(i) * t.b);
      }
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return null;
    merged.computeBoundingSphere();
    return new THREE.Mesh(merged, this.vcMat);
  }

  /** build every not-yet-built chunk whose centre is within r metres (synchronous: used at start and on teleports) */
  flushAround(x, z, r) {
    const h = this.world.half, rr = Math.ceil(r / CHUNK) + 1;
    const px = Math.floor((x + h) / CHUNK), pz = Math.floor((z + h) / CHUNK);
    for (let iz = pz - rr; iz <= pz + rr; iz++) for (let ix = px - rr; ix <= px + rr; ix++) {
      if (this.chunks.has(this._ck(ix, iz))) continue;
      const [cx, cz] = this._chunkCentre(ix, iz);
      if (Math.hypot(cx - x, cz - z) < r && this._chunkWanted(ix, iz)) this._buildChunk(ix, iz);
    }
  }
  _chunkCentre(ix, iz) { const h = this.world.half; return [-h + (ix + 0.5) * CHUNK, -h + (iz + 0.5) * CHUNK]; }
  /** banded world: no chunks deep in the ranges or far out to sea (the backdrop covers them) */
  _chunkWanted(ix, iz) {
    const w = this.world; if (!w.banded) return true;
    const [cx, cz] = this._chunkCentre(ix, iz);
    return w.edgeOut(cx, cz) < 270 && cz < EDGE.sea + 270;
  }

  _buildChunk(ix, iz) {
    const t0 = performance.now();
    const key = this._ck(ix, iz), h = this.world.half;
    if (!this.world.banded) this._needRegions(ix, iz);
    const grp = new THREE.Group();
    const x0 = -h + ix * CHUNK, z0 = -h + iz * CHUNK;
    const [cx, cz] = this._chunkCentre(ix, iz);
    grp.userData = { cx, cz, items: [] };
    const add = (mesh, far = 0) => { mesh.userData.far = far; grp.add(mesh); grp.userData.items.push(mesh); return mesh; };
    const b = this.buckets.get(key) || {};
    const sh = this.shadows;
    if (b.tree) {
      if (this.mobile) {
        const bits = [], lodBits = [];
        for (const kind in b.tree) {
          const geo = this.geo.tree[kind], lod = this.geo.treeLod[kind], gh = geoHeight(geo);
          for (const o of b.tree[kind]) {
            seat(this.world, geo, instanceSpec('tree', kind, o, gh), _m);
            const matrix = _m.clone(), color = _c.setScalar(o.tint).clone();
            bits.push({ geo, matrix, color });
            if (lod) lodBits.push({ geo: lod, matrix, color });
          }
        }
        const m = this._merged(bits);
        if (m) {
          const far = lodBits.length ? this._merged(lodBits) : null;
          if (far) m.userData.lod = [m.geometry, far.geometry];
          add(m);
        }
      } else for (const kind in b.tree) {
        const m = instancedSeat(this.world, this.geo.tree[kind], this.vcMat, b.tree[kind], 'tree', kind, (o, c) => c.setScalar(o.tint));
        m.castShadow = sh && kind !== 'bush'; add(m);
        m.userData.lod = [this.geo.tree[kind], this.geo.treeLod[kind]];
      }
    }
    if (b.rock) {
      const m = instancedSeat(this.world, this.geo.rock, this.whiteMat, b.rock.r, 'rock', 'r', (o, c) => c.set(o.mound ? 0xb5623a : o.red ? 0x8e4630 : o.dark ? 0x56595f : 0x8f8d88).multiplyScalar(o.tint));
      m.castShadow = sh; m.receiveShadow = sh; add(m);
    }
    if (b.grass) add(instancedSeat(this.world, this.geo.grass, this.grassMat, b.grass.g, 'grass', 'g',
      (o, c) => (o.wet ? c.set(0x4f8a3a) : o.dry ? c.set(0xb8a45a) : c.set(0x6fa83c)).multiplyScalar(o.tint)), this.far.grass);
    if (b.flower) {
      const fm = instancedSeat(this.world, this.geo.flower, this.vcMat, b.flower.f, 'flower', 'f', (o, c) => c.set(o.color));
      b.flower.f.forEach((f, i) => { f.inst = { mesh: fm, i }; });        // systems/flowers.js swaps a touched flower for an animated copy
      add(fm, this.far.flower);
    }
    if (b.reed) add(instancedSeat(this.world, this.geo.reed, this.vcMat, b.reed.r, 'reed', 'r'), this.far.reed);
    if (b.beach) {
      const col = { shell: 0xffffff, weed: 0x3f5a2c, wood: 0x7a5d44 };
      if (this.mobile) {
        const bits = [];
        for (const kind in b.beach) {
          const geo = this.geo[kind];
          for (const o of b.beach[kind]) {
            seat(this.world, geo, instanceSpec('beach', kind, o, geoHeight(geo)), _m);
            bits.push({ geo, matrix: _m.clone(), color: _c.set(col[kind]).clone() });
          }
        }
        const m = this._merged(bits); if (m) add(m, this.far.beach);
      } else for (const kind in b.beach) add(instancedSeat(this.world, this.geo[kind], kind === 'shell' ? this.vcMat : this.whiteMat, b.beach[kind], 'beach', kind, (o, c) => c.set(col[kind])), this.far.beach);
    }
    if (b.seagrass) add(instancedSeat(this.world, this.geo.seagrass, this.vcMat, b.seagrass.s, 'seagrass', 's', (o, c) => c.setHSL(0.27 + (o.rot % 1) * 0.07, 0.55, 0.3)), this.far.seagrass);
    if (b.reef) {
      if (this.mobile) {
        const bits = [];
        const pushReef = (kind, list, colorOf) => {
          const geo = kind === 'coral' ? this.geo.coral : this.geo.rock;
          for (const o of list) {
            seat(this.world, geo, instanceSpec('reef', kind, o, geoHeight(geo)), _m);
            bits.push({ geo, matrix: _m.clone(), color: colorOf(o, _c).clone() });
          }
        };
        if (b.reef.coral) pushReef('coral', b.reef.coral, coralColor);
        if (b.reef.rock) pushReef('rock', b.reef.rock, (o, c) => c.set(0x62807c));
        const m = this._merged(bits); if (m) add(m, this.far.reef);
      } else {
        if (b.reef.coral) add(instancedSeat(this.world, this.geo.coral, this.vcMat, b.reef.coral, 'reef', 'coral', coralColor), this.far.reef);
        if (b.reef.rock) add(instancedSeat(this.world, this.geo.rock, this.whiteMat, b.reef.rock, 'reef', 'rock', (o, c) => c.set(0x62807c)), this.far.reef);
      }
    }
    if (b.prop) {
      const hue = (kind) => HUE_KINDS.has(kind);
      const drawKind = (kind, list) => {
        const m = instancedSeat(this.world, this._propGeo(kind), this.vcMat, list, 'prop', kind, (o, c) => (hue(kind) ? hueColor(o, c) : c.setScalar(o.tint)));
        m.castShadow = sh && this.shadowKinds.has(kind); m.receiveShadow = sh && (kind.startsWith('house') || kind === 'barn'); add(m, this.mobile && SMALL_PROPS.has(kind) ? MOBILE_PROP_FAR : 0);
      };
      if (this.mobile) {
        const bits = [], big = [];
        for (const kind in b.prop) {
          const geo = this._propGeo(kind), gh = geoHeight(geo);
          const dest = SMALL_PROPS.has(kind) ? bits : big;
          for (const o of b.prop[kind]) {
            seat(this.world, geo, instanceSpec('prop', kind, o, gh), _m);
            const c = hue(kind) ? hueColor(o, _c) : _c.setScalar(o.tint ?? 1);
            dest.push({ geo, matrix: _m.clone(), color: c.clone() });
          }
        }
        const m = this._merged(bits); if (m) add(m, MOBILE_PROP_FAR);
        const bm = this._merged(big); if (bm) add(bm);
      } else for (const kind in b.prop) drawKind(kind, b.prop[kind]);
    }
    if (b.water) {
      const colors = { puddle: 0x4aa8dc, pond: 0x2f8fc8, tidepool: 0x57c2d6, stream: 0x5ab6e6, drip: 0x58b0e0, trough: 0x5aa6c8, dam: 0x3d86a8, estuary: 0x4fa3c0, birdbath: 0x6cc0ea, bowl: 0x6cc0ea, aircon: 0x58b0e0, hose: 0x58b0e0, swamp: 0x3f7f78, creek: 0x4ea6d6 };
      const waters = b.water.w.filter((o) => !o.dryGone && o.kind !== 'sludge' && (o.ribbon || o.kind === 'stream' || !isDryWasteland(this.world, o.x, o.z)));
      const modelled = this.puddleGeo ? waters.filter((o) => MODELLED_POOLS.has(o.kind) && o.carve) : [];
      const flatStorm = this.puddleGeo ? waters.filter((o) => MODELLED_POOLS.has(o.kind) && !o.carve) : [];
      const modelledSet = new Set([...modelled, ...flatStorm]);
      const list = waters.filter((o) => o.kind !== 'sludge' && !o.ribbon && !modelledSet.has(o)), sludge = waters.filter((o) => o.kind === 'sludge');
      if (sludge.length) {                       // purple / mustard sludge: its own opaque-ish material so the colour is not tinted blue like water
        const sm = new THREE.InstancedMesh(this.geo.water, this.sludgeMat, sludge.length);
        sludge.forEach((o, i) => { const d = waterDisc(this.world, o); discMatrix(d, o.x, o.z, d.r, d.r, (o.x * 7.1 + o.z) % 6.28, _m); sm.setMatrixAt(i, _m); sm.setColorAt(i, _c.set(o.alt ? 0xd9b23a : 0x8d55c6)); });
        sm.instanceMatrix.needsUpdate = true; if (sm.instanceColor) sm.instanceColor.needsUpdate = true; sm.computeBoundingSphere(); sm.renderOrder = 2; add(sm);
      }
      if (modelled.length) this._addModelledPuddles(modelled, add);
      if (flatStorm.length) this._addFlatStormPools(flatStorm, add);
      if (list.length) {
      const m = new THREE.InstancedMesh(this.geo.water, this.waterMat, list.length);
      m.count = list.length;
      list.forEach((o, i) => {
        const d = waterDisc(this.world, o);
        discMatrix(d, o.x, o.z, d.r, d.r * (o.kind === 'puddle' ? 0.82 + ((o.x * 3.3) % 0.2) : 1), (o.x * 7.1 + o.z) % 6.28, _m);
        m.setMatrixAt(i, _m); m.setColorAt(i, _c.set(colors[o.kind] ?? 0x4aa8dc));
      });
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
      m.renderOrder = 2; add(m, this.mobile ? MOBILE_PROP_FAR : 0);
      const pads = [];
      for (const o of list) {
        if (o.kind !== 'pond' || !o.carve) continue;
        if (!this.world.banded || this.world.biomeAt(o.x, o.z) !== 'wetland') continue;
        const d = waterDisc(this.world, o), n = 4 + Math.floor(((o.x * 13.7 + o.z * 3.1) % 1 + 1) % 1 * 6);
        for (let k = 0; k < n; k++) {
          const a = k * 2.399 + o.x, rr = d.r * (modelledSet.has(o) ? 0.16 + 0.22 * (((k * 0.618 + o.z) % 1 + 1) % 1) : 0.3 + 0.5 * (((k * 0.618 + o.z) % 1 + 1) % 1));
          pads.push({ x: o.x + Math.cos(a) * rr, z: o.z + Math.sin(a) * rr, y: d.y0 + (modelledSet.has(o) ? PUDDLE_LIFT : 0) + 0.025, s: 0.28 + 0.18 * ((k * 0.37) % 1), rot: a * 3 });
        }
      }
      if (pads.length) {
        const pm = new THREE.InstancedMesh(this.geo.pad, this.padMat, pads.length);
        pads.forEach((p, i) => { _e.set(0, p.rot, 0); _q.setFromEuler(_e); _m.compose(_v.set(p.x, p.y, p.z), _q, _s.set(p.s, 1, p.s)); pm.setMatrixAt(i, _m); });
        pm.instanceMatrix.needsUpdate = true; pm.computeBoundingSphere(); pm.renderOrder = 3; add(pm, this.far.reed);
      }
      }
    }
    for (const m of grp.userData.items) m.userData.cull = true;
    this.root.add(grp);
    this.chunks.set(key, grp);
    this.stats.chunksBuilt++; this.stats.chunksTotal = this.chunks.size;
    this.stats.buildMs += performance.now() - t0;
    return grp;
  }


  /** modelled puddles and ponds: one merged mud-basin mesh and one merged water mesh for the chunk */
  _addModelledPuddles(items, add) {
    const basins = [], waters = [];
    for (const o of items) {
      const d = waterDisc(this.world, o);
      const v = puddleVariant(o);
      const yaw = (o.x * 7.1 + o.z) % 6.28;
      _e.set(0, yaw, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(o.x, d.y0 + PUDDLE_LIFT, o.z), _q, _s.set(d.r, 1, d.r));
      const biome = this.world.banded ? this.world.biomeAt(o.x, o.z) : '';
      const tint = biome === 'wetland' || biome === 'mudflat' ? _c.set(0xb7c49a)
        : biome === 'beach' || biome === 'dunes' || biome === 'desert' || biome === 'estuary' ? _c.set(0xe2cfa6)
        : _c.set(0xffffff);
      basins.push({ geo: this.puddleGeo.basin[v], matrix: _m.clone(), color: tint.clone() });
      const wc = { pond: 0x2f8fc8, dam: 0x3d86a8, tidepool: 0x57c2d6 }[o.kind] ?? 0x4aa8dc;
      waters.push({ geo: this.puddleGeo.water[v], matrix: _m.clone(), color: _c.set(wc).clone() });
    }
    const bm = this._merged(basins);
    if (bm) { bm.receiveShadow = this.shadows; add(bm); }
    const wm = this._merged(waters);
    if (wm) { wm.material = this.puddleWaterMat; wm.renderOrder = 2; add(wm, this.mobile ? MOBILE_PROP_FAR : 0); }
  }

  /** uncarved ground pools: the organic storm-puddle sheet plus its flat damp ring, tilted to the ground */
  _addFlatStormPools(items, add) {
    const waters = [], edges = [];
    for (const o of items) {
      const d = waterDisc(this.world, o);
      const v = puddleVariant(o);
      discMatrix(d, o.x, o.z, d.r, d.r, (o.x * 7.1 + o.z) % 6.28, _m);
      waters.push({ geo: this.puddleGeo.storm[v], matrix: _m.clone(), color: _c.set(0x4aa8dc).clone() });
      edges.push({ geo: this.puddleGeo.edge[v], matrix: _m.clone(), color: _c.set(0xffffff).clone() });
    }
    const em = this._merged(edges);
    if (em) { em.renderOrder = 1; add(em); }
    const wm = this._merged(waters);
    if (wm) { wm.material = this.puddleWaterMat; wm.renderOrder = 2; add(wm, this.mobile ? MOBILE_PROP_FAR : 0); }
  }

  /** stream chunks near the player (budgeted) and cull what is out of range */
  _streamAndCull(dt, px, pz, force) {
    const h = this.world.half, R = this.visRadius;
    this.world.regions.ensure(px, pz, R + 80, 1);           // far tiles are made ahead of the player, one per frame at most (no hitch when a chunk needs one)
    const pix = Math.floor((px + h) / CHUNK), piz = Math.floor((pz + h) / CHUNK);
    // never leave the chunk under/around the player unbuilt
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ix = pix + dx, iz = piz + dz;
      if (!this.chunks.has(this._ck(ix, iz)) && this._chunkWanted(ix, iz)) this._buildChunk(ix, iz);
    }
    const cc = pix + ',' + piz;
    if (cc !== this._lastCC) {
      this._lastCC = cc;
      this._queue = [];
      const rr = Math.ceil((R + 60) / CHUNK);
      for (let iz = piz - rr; iz <= piz + rr; iz++) for (let ix = pix - rr; ix <= pix + rr; ix++) {
        if (this.chunks.has(this._ck(ix, iz))) continue;
        const [cx, cz] = this._chunkCentre(ix, iz); const d = Math.hypot(cx - px, cz - pz);
        if (d < R + 30 && this._chunkWanted(ix, iz)) this._queue.push({ ix, iz, d });
      }
      this._queue.sort((a, b) => b.d - a.d);     // pop() takes the nearest
      // let go of chunks well behind the player so memory stays flat however far they roam
      const keepD = R + 150;
      for (const [k, grp] of [...this.chunks]) if (Math.hypot(grp.userData.cx - px, grp.userData.cz - pz) > keepD) this._disposeChunk(k);
      this.stats.chunksTotal = this.chunks.size;
    }
    const t0 = performance.now();
    while (this._queue.length && performance.now() - t0 < 6) {
      const q = this._queue.pop();
      if (!this.chunks.has(this._ck(q.ix, q.iz))) this._buildChunk(q.ix, q.iz);
    }
    // culling pass (cheap, ~10 Hz)
    this._cullT -= dt;
    if (this._cullT > 0 && !force) return;
    this._cullT = 0.1;
    const R2 = R * R;
    let vis = 0;
    for (const grp of this.chunks.values()) {
      const u = grp.userData, dx = u.cx - px, dz = u.cz - pz, d2 = dx * dx + dz * dz;
      const on = d2 < R2;
      grp.visible = on;
      if (!on) continue;
      vis++;
      const d = Math.sqrt(d2);
      for (const m of u.items) {
        const far = m.userData.far; if (far) m.visible = d - 70 < far;
        const lod = m.userData.lod; if (lod) m.geometry = lod[d > LOD_DIST ? 1 : 0];
      }
    }
    this.stats.chunksVisible = vis;
    if (this.landTiles) {
      const landR2 = (R + 165) * (R + 165);
      const lodD = (this.mobile ? 210 : 280);
      for (let i = 0; i < this.landTiles.length; i++) {
        const m = this.landTiles[i], u = m.userData;
        const dx = u.cx - px, dz = u.cz - pz;
        const d2 = dx * dx + dz * dz;
        const nearTile = Math.abs(dx) < 110 && Math.abs(dz) < 110;
        if (this._havenHid && u.cz < SHORE_Z + 40) { m.visible = false; continue; }
        const on = d2 < landR2 || nearTile;
        m.visible = on;
        if (on && u.lod) m.geometry = u.lod[(nearTile || d2 <= lodD * lodD) ? 0 : 1];
      }
    }
    if (this.mtnSectors) {
      const mtnLod2 = (this.mobile ? 950 : 1200) ** 2;
      for (let i = 0; i < this.mtnSectors.length; i++) {
        const m = this.mtnSectors[i], u = m.userData;
        if (u.lod) {
          const d2 = (u.cx - px) * (u.cx - px) + (u.cz - pz) * (u.cz - pz);
          m.geometry = u.lod[d2 > mtnLod2 ? 1 : 0];
        }
      }
    }
  }

  /** Deep in Coralhaven the land is already lost in the water fog, so don't draw it. */
  _havenCull(px, pz) {
    const H = HAVEN;
    const dx = px - H.x, dz = pz - H.z;
    const inBowl = dx * dx + dz * dz < (H.rimR + 12) * (H.rimR + 12)
      || (Math.abs(dx) < H.channelHalf + 8 && pz > H.channelZ - 10 && pz < H.z);
    const deep = inBowl && this.world.seaDepth(px, pz) > 6;
    const dress = this.scene.getObjectByName('haven-dress');
    if (dress) dress.visible = !!deep;
    if (!deep) {
      if (this.ranges) this.ranges.visible = true;
      if (this.landmarkGroup) this.landmarkGroup.visible = true;
      if (this._havenHid) {
        this._havenHid = false;
        if (this.landTiles) {
          const landR2 = (this.visRadius + 165) * (this.visRadius + 165);
          for (let i = 0; i < this.landTiles.length; i++) {
            const m = this.landTiles[i], u = m.userData;
            m.visible = (u.cx - px) * (u.cx - px) + (u.cz - pz) * (u.cz - pz) < landR2;
          }
        }
        const R2 = this.visRadius * this.visRadius;
        for (const grp of this.chunks.values()) {
          const u = grp.userData;
          grp.visible = (u.cx - px) ** 2 + (u.cz - pz) ** 2 < R2;
        }
      }
      return;
    }
    this._havenHid = true;
    if (this.ranges) this.ranges.visible = false;
    // Norfolk pines and coastal landmarks ignore the underwater fog (fog: false), so hide them while deep in the basin
    if (this.landmarkGroup) this.landmarkGroup.visible = false;
    for (const grp of this.chunks.values()) {
      // also hide shore-band chunks (beach, dunes, headland trees) that sit above the underwater horizon
      if (grp.userData.cz < SHORE_Z + 60) grp.visible = false;
    }
    if (this.landTiles) {
      for (let i = 0; i < this.landTiles.length; i++) {
        if (this.landTiles[i].userData.cz < SHORE_Z + 40) this.landTiles[i].visible = false;
      }
    }
  }

  /** True when the camera is in Coralhaven's bowl or swim channel. */
  _havenSkyHide(x, z) {
    const H = HAVEN;
    const dx = x - H.x, dz = z - H.z;
    if (dx * dx + dz * dz < H.rimR * H.rimR) return true;
    return Math.abs(x - H.x) < H.channelHalf + 6 && z > H.channelZ - 40 && z < H.z + 10;
  }

  // ------------------------------------------------------------ flowing river (visual; the discs still carve and hydrate)
  _buildRiver() {
    const w = this.world;
    const geo = ribbonGeometry([w.creek, w.creekTrib], 0.04);
    if (!geo) return;
    this.track(geo);
    const base = this.track(toonMat({
      color: 0x3aa6d6, vertexColors: true, transparent: true, opacity: 0.8, side: THREE.DoubleSide,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4,
    }));
    const tex = this.track(dashTexture(256, 64, 46, true));
    tex.repeat.set(1, 1);
    this.riverFlowTex = tex;
    const flow = this.track(toonMat({
      color: 0xf4fbff, map: tex, vertexColors: true, transparent: true, opacity: 0.42, side: THREE.DoubleSide,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -6,
    }));
    base.forceSinglePass = true;
    flow.forceSinglePass = true;
    const sheet = (mat, name, order) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = order;
      mesh.castShadow = false; mesh.receiveShadow = false;
      this.root.add(mesh);
      return mesh;
    };
    this.river = sheet(base, 'river', 2);
    this.riverFlow = sheet(flow, 'riverFlow', 3);
    this.riverFlow.position.y = 0.015;
    this._buildSnowmelt();
  }

  /** Pale meltwater foam and sparkles where the snow feeds the river. Two draw calls. */
  _buildSnowmelt() {
    const w = this.world;
    const head = w.creek?.[0];
    if (!head || !w.banded) return;
    const next = w.creek[Math.min(4, w.creek.length - 1)];
    let dx = next.x - head.x, dz = next.z - head.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const y = (head.H ?? w.heightAt(head.x, head.z)) + 0.08;
    const foam = new THREE.Group();
    foam.name = 'snowmelt';
    const mat = this.track(new THREE.MeshBasicMaterial({
      color: 0xf4fbff, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide,
    }));
    // frothy patch plus two short rills running down into the stream
    const patch = new THREE.Mesh(this.track(new THREE.CircleGeometry(2.4, 18)), mat);
    patch.rotation.x = -Math.PI / 2;
    patch.scale.set(1.15, 1, 0.85);
    patch.position.set(head.x - dx * 1.1, y, head.z - dz * 1.1);
    patch.renderOrder = 4;
    foam.add(patch);
    for (const side of [-1, 1]) {
      const rill = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.55, 4.2)), mat);
      rill.rotation.x = -Math.PI / 2;
      rill.rotation.z = Math.atan2(dx, dz) + side * 0.28;
      rill.position.set(head.x - dx * 2.2 + (-dz) * side * 1.1, y + 0.02, head.z - dz * 2.2 + dx * side * 1.1);
      rill.renderOrder = 4;
      foam.add(rill);
    }
    this.root.add(foam);
    this.snowmelt = foam;

    const N = 36;
    const pts = new Float32Array(N * 3);
    this.meltSeeds = [];
    for (let i = 0; i < N; i++) {
      this.meltSeeds.push({ u: Math.random(), side: (Math.random() - 0.5) * 2.2, ph: Math.random() * 6.28 });
      pts[i * 3] = head.x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = head.z;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.track(pg);
    const pm = this.track(new THREE.PointsMaterial({
      color: 0xeaf8ff, size: 0.28, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true,
    }));
    const spark = new THREE.Points(pg, pm);
    spark.name = 'snowmeltSparkles';
    spark.frustumCulled = false;
    spark.renderOrder = 5;
    this.root.add(spark);
    this.meltSpark = spark;
    this.meltHead = { x: head.x, z: head.z, y, dx, dz };
  }

  // ------------------------------------------------------------ tide line: two wispy foam sheets on the coast curve
  _buildShoreFoam() {
    const w = this.world;
    const us = [];
    for (let u = EDGE.west - 30; u <= EDGE.east + 30; u += 7) us.push(u);
    this._foamU = us;
    const cols = 5, n = us.length;
    const pos = new Float32Array(n * cols * 3);
    const col = new Float32Array(n * cols * 4);
    const uv = new Float32Array(n * cols * 2);
    const alpha = [0, 0.55, 1, 0.55, 0];
    const idx = [];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < cols; c++) {
        const k = i * cols + c;
        col[k * 4] = 1; col[k * 4 + 1] = 1; col[k * 4 + 2] = 1; col[k * 4 + 3] = alpha[c];
        uv[k * 2] = i * 0.35; uv[k * 2 + 1] = c / (cols - 1);
      }
      if (i === n - 1) continue;
      for (let c = 0; c < cols - 1; c++) {
        const i0 = i * cols + c, i1 = i0 + 1, i2 = i0 + cols, i3 = i2 + 1;
        idx.push(i0, i2, i1, i1, i2, i3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.track(geo);
    const texA = this.track(foamTexture());
    const texB = texA.clone();
    texB.needsUpdate = true;
    this.track(texB);
    this.foamTexA = texA; this.foamTexB = texB;
    const wash = (sign) => {
      const uWash = { value: 0 }, uDir = { value: new THREE.Vector2(w.dir.x, w.dir.z) };
      const mat = this.track(toonMat({
        color: 0xffffff, map: sign > 0 ? texA : texB, vertexColors: true, transparent: true, opacity: 0.72, side: THREE.DoubleSide,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -8,
      }));
      addPatch(mat, 'foam' + sign, (sh) => {
        sh.uniforms.uWash = uWash; sh.uniforms.uDir = uDir;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uWash;\nuniform vec2 uDir;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.x += uDir.x * uWash;\n  transformed.z += uDir.y * uWash;');
      });
      mat.forceSinglePass = true;
      mat.userData.uWash = uWash;
      return mat;
    };
    this.foamMatA = wash(1); this.foamMatB = wash(-1);
    const mesh = (mat, name, ox, oy) => {
      const m = new THREE.Mesh(geo, mat);
      m.name = name; m.frustumCulled = false; m.renderOrder = 4;
      m.castShadow = false; m.receiveShadow = false;
      m.position.set(w.dir.x * ox, oy, w.dir.z * ox);
      this.root.add(m);
      return m;
    };
    this.foam = mesh(this.foamMatA, 'shoreFoam', 0, 0);
    this.foamB = mesh(this.foamMatB, 'shoreFoamB', 0.32, 0.012);
    this._foamPos = pos;
    this._foamGeo = geo;
    this._foamY = 999;
    this._seatFoam(w.seaLevel);
  }

  /** move the foam strip onto the height contour at this tide, without rebuilding the land */
  _seatFoam(seaY) {
    const w = this.world, pos = this._foamPos, cols = 5;
    const across = [-1.35, -0.68, 0, 0.68, 1.35];
    const dir = w.dir;
    const hAt = (u, tt) => { const p = w.shorePoint(u, tt); return { p, h: w.heightAt(p.x, p.z) }; };
    for (let i = 0; i < this._foamU.length; i++) {
      const u = this._foamU[i];
      let lo = 0.72, hi = 1.14;
      let a = hAt(u, lo);
      if (a.h < seaY) { lo = 0.5; a = hAt(u, lo); }
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) * 0.5, q = hAt(u, mid);
        if (q.h > seaY) { lo = mid; a = q; } else hi = mid;
      }
      const p = hAt(u, (lo + hi) * 0.5).p;
      for (let c = 0; c < cols; c++) {
        const k = (i * cols + c) * 3, o = across[c] - 0.4;
        pos[k] = p.x + dir.x * o;
        pos[k + 1] = seaY + 0.08;
        pos[k + 2] = p.z + dir.z * o;
      }
    }
    const attr = this._foamGeo.getAttribute('position');
    attr.needsUpdate = true;
    this._foamGeo.computeVertexNormals();
    this._foamGeo.computeBoundingSphere();
    this._foamY = seaY;
  }

  // ------------------------------------------------------------ a second, slower skin just above the sea
  _buildSeaVeil() {
    const size = this.sea?.userData.size || Math.max(6000, CONFIG.worldSize * 3);
    const geo = this.track(new THREE.PlaneGeometry(size, size, 8, 8));
    geo.rotateX(-Math.PI / 2);
    const tex = this.track(waveStreakTexture());
    tex.repeat.set(size / 96, size / 96);
    this.seaVeilTex = tex;
    const mat = this.track(toonMat({
      color: 0xd8f6ff, map: tex, transparent: true, opacity: 0.2,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10,
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'seaVeil'; mesh.frustumCulled = false; mesh.renderOrder = 3;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.position.copy(this.sea.position);
    mesh.position.y += 0.02;
    mesh.rotation.copy(this.sea.rotation);
    this.seaVeil = mesh;
    this.root.add(mesh);
  }

  // ------------------------------------------------------------ sea
  _buildSea() {
    const w = this.world;
    const size = Math.max(6000, CONFIG.worldSize * 3);
    // one giant quad interpolates depth so badly that the waterline shimmers against the beach.
    // smaller cells keep polygonOffset local, so the edge stays put at every tide and camera distance.
    const seg = 72;
    const geo = this.track(new THREE.PlaneGeometry(size, size, seg, seg));
    geo.rotateX(-Math.PI / 2);
    // normal map made of soft noise, scrolled to look like ripples
    const S = 256, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, S);
    const hgt = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * Math.PI * 2, v = y / S * Math.PI * 2;
      hgt[y * S + x] = Math.sin(u * 3 + Math.sin(v * 2) * 1.3) * 0.5 + Math.sin(v * 4 + u * 2) * 0.35 + Math.sin(u * 7 - v * 5) * 0.2 + Math.sin(u * 11 + v * 9) * 0.1;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = hgt[y * S + ((x + 1) % S)] - hgt[y * S + ((x + S - 1) % S)];
      const dy = hgt[((y + 1) % S) * S + x] - hgt[((y + S - 1) % S) * S + x];
      const i = (y * S + x) * 4;
      img.data[i] = 128 + dx * 60; img.data[i + 1] = 128 + dy * 60; img.data[i + 2] = 255; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = this.track(new THREE.CanvasTexture(cv));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(size / 28, size / 28);
    this.seaTex = tex;
    const mat = this.track(toonMat({ color: 0x2c93c4, roughness: 0.18, metalness: 0.05, normalMap: tex, normalScale: new THREE.Vector2(0.55, 0.55), transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    const sea = new THREE.Mesh(geo, mat);
    const centre = w.cCoast - 400 + size / 2;
    sea.position.set(w.dir.x * centre, 0, w.dir.z * centre);
    sea.rotation.y = -w.angle;           // local +x now points along the sea direction
    sea.receiveShadow = false;
    sea.renderOrder = 2;                 // with the other water, after the opaque beach, so the offset edge is stable
    sea.userData.size = size;
    this.sea = sea;
    this.root.add(sea);
  }

  // ------------------------------------------------------------ landmarks (lighthouse, Norfolk pines, windmills, water tower): always drawn, hazed
  _buildLandmarks() {
    this.landMat = this.track(toonMat({ vertexColors: true, roughness: 0.9, fog: false, color: 0xb0b0b0, emissive: 0x606a70 }));
    const g = new THREE.Group();
    const trees = this.landTrees;
    if (trees.length) {
      // Norfolk pines keep their own bark and foliage colours: the landmark haze tint (grey colour + fog emissive)
      // washed their dark vertex colours to flat pale grey. fog stays off like the other landmarks.
      // double-sided: the pine foliage is made of thin single-sided sprays
      this.norfolkMat = this.track(toonMat({ vertexColors: true, roughness: 0.9, fog: false, side: THREE.DoubleSide }));
      // three Norfolk Island pine variants (different heights, tier counts, slight asymmetry), picked from
      // each tree's position so placement and the random sequence stay exactly as before
      const variants = NORFOLK_VARIANTS.map(() => []);
      for (const t of trees) variants[norfolkVariant(t.x, t.z)].push(t);
      variants.forEach((list, vi) => {
        if (!list.length) return;
        const geo = this.geo.tree[NORFOLK_VARIANTS[vi]] ?? this.geo.tree.norfolk;
        const m = instancedSeat(this.world, geo, this.norfolkMat, list, 'tree', 'norfolk', (o, c) => c.setScalar(o.tint));
        m.name = NORFOLK_VARIANTS[vi];
        m.castShadow = this.shadows; g.add(m);
      });
    }
    const byKind = new Map();
    for (const p of this.landProps) {
      let a = byKind.get(p.kind); if (!a) { a = []; byKind.set(p.kind, a); }
      a.push(p);
    }
    for (const [kind, list] of byKind) {
      if (kind === 'factory' && this._placeFactories(list, g)) continue;
      const mesh = instancedSeat(this.world, this._propGeo(kind), this.landMat, list, 'prop', kind, (o, c) => c.setScalar(o.tint ?? 1));
      mesh.castShadow = this.shadows; g.add(mesh);
    }
    const wb = this.world.windmillBoab;
    if (wb) {
      const built = createWindmillBoabMesh(this.vcMat, this.shadows);
      if (built) {
        built.group.position.set(wb.x, wb.y, wb.z);
        built.group.rotation.y = wb.rot;
        g.add(built.group);
        this.boabGroup = built.group;
        this.boabRotor = built.rotor;
      }
    }
    this.landmarkGroup = g;
    this.root.add(g);
  }

  _placeFactories(list, g) {
    if (!this.factoryMat) {
      this.factoryMat = this.track(toonMat({ vertexColors: true, roughness: 0.9, fog: false, side: THREE.DoubleSide, color: 0xb0b0b0, emissive: 0x606a70 }));
    }
    const built = [];
    for (const p of list) {
      const mesh = createFactoryMesh(this.factoryMat, this.shadows);
      if (!mesh) return false;
      mesh.group.position.set(p.x, p.y ?? 0, p.z);
      mesh.group.rotation.y = 0;
      mesh.group.scale.set(1, 1, 1);
      g.add(mesh.group);
      built.push(mesh);
    }
    if (!built.length) return false;
    this.factories = built;
    this.factory = built[0];
    this.usedFactoryModel = true;
    return true;
  }

  // ------------------------------------------------------------ Blender-sculpted landscape tiles & alpine mountain ranges
  _buildBlenderLandscape() {
    const data = blenderLandscapeData();
    if (!data) return;
    const w = this.world;
    const isCanonical = w.banded && w.seed === CONFIG.worldSeed;

    const attachShore = (srcGeo) => {
      const g = srcGeo.clone();
      const pos = g.attributes.position;
      const shoreA = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        if (!isCanonical) pos.setY(i, w.heightAt(x, z));
        const type = w.typeAt(x, z);
        shoreA[i] = ss(0.9, 0.99, w.tAt(x, z)) * ((type === 'rock' || type === 'headland') ? 0.28 : 1);
      }
      if (!isCanonical) { pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); }
      g.setAttribute('aShore', new THREE.BufferAttribute(shoreA, 1));
      this.track(g);
      return g;
    };

    const landGrp = new THREE.Group();
    landGrp.name = 'blender-landscape';
    this.landTiles = [];
    for (let i = 0; i < data.tiles.length; i++) {
      const t = data.tiles[i];
      if (!t) continue;
      const geo = attachShore(t.geo);
      const lodGeo = t.lodGeo ? attachShore(t.lodGeo) : null;
      const mesh = new THREE.Mesh(geo, this.terrainMat);
      mesh.name = 'land_' + t.tx + '_' + t.tz;
      mesh.receiveShadow = this.shadows;
      mesh.castShadow = false;
      mesh.frustumCulled = true;
      mesh.userData = { cx: t.cx, cz: t.cz, lod: lodGeo ? [geo, lodGeo] : null };
      landGrp.add(mesh);
      this.landTiles.push(mesh);
    }
    this.landGroup = landGrp;
    this.root.add(landGrp);

    if (w.banded && data.mountains.length) {
      this.rangeMat = this.track(toonMat({ vertexColors: true, roughness: 0.94, fog: false, color: 0xffffff }));
      const mtnGrp = new THREE.Group();
      mtnGrp.name = 'blender-mountains';
      this.mtnSectors = [];
      for (let i = 0; i < data.mountains.length; i++) {
        const sec = data.mountains[i];
        const mesh = new THREE.Mesh(sec.geo, this.rangeMat);
        mesh.name = 'mtn_' + sec.name;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = true;
        mesh.userData = { cx: sec.cx, cz: sec.cz, lod: sec.lodGeo ? [sec.geo, sec.lodGeo] : null };
        mtnGrp.add(mesh);
        this.mtnSectors.push(mesh);
      }
      this.ranges = mtnGrp;
      this.root.add(mtnGrp);
    }
  }

  // ------------------------------------------------------------ banded world: grey shark fins patrolling beyond the reef (they never come in)
  _buildFins() {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0); shape.quadraticCurveTo(-0.05, 0.25, 0.25, 1.05); shape.quadraticCurveTo(0.25, 0.4, 0.55, 0); shape.lineTo(-0.5, 0);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 5 });
    g.translate(0, -0.12, -0.04); g.scale(1.4, 1.4, 1.4); this.track(g);
    const mat = this.track(toonMat({ color: 0x737d88, roughness: 0.6 }));
    this.fins = [];
    for (let i = 0; i < 5; i++) this.fins.push({ cx: -500 + i * 250, cz: EDGE.sea + 25 + (i % 2) * 18, rx: 70 + i * 9, rz: 14 + (i % 3) * 5, sp: 0.045 + 0.01 * (i % 3), ph: i * 1.7 });
    this.finMesh = new THREE.InstancedMesh(g, mat, this.fins.length);
    this.finMesh.frustumCulled = false;
    this.root.add(this.finMesh);
    this._updateFins(0);
  }
  _updateFins(t) {
    const w = this.world;
    this.fins.forEach((f, i) => {
      const a = f.ph + t * f.sp, x = f.cx + Math.cos(a) * f.rx, z = Math.max(EDGE.sea + 6, f.cz + Math.sin(a) * f.rz);
      const dx = -Math.sin(a) * f.rx, dz = Math.cos(a) * f.rz;
      _e.set(0, Math.atan2(dz, dx) * -1, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(x, w.seaLevel + 0.05 + 0.06 * Math.sin(t * 1.3 + i), z), _q, _s.setScalar(1));
      this.finMesh.setMatrixAt(i, _m);
    });
    this.finMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ banded world: soft smoke puffs from the factory chimneys
  _buildSmoke() {
    const st = this.world.smoke; if (!st?.length) return;
    const g = this.track(new THREE.IcosahedronGeometry(1, 1));
    const mat = this.track(toonMat({ color: 0xd8d0e0, roughness: 1 }));
    this.puffs = [];
    for (const s of st) for (let k = 0; k < 7; k++) this.puffs.push({ s, ph: k / 7 });
    this.smokeMesh = new THREE.InstancedMesh(g, mat, this.puffs.length);
    this.smokeMesh.frustumCulled = false;
    this.root.add(this.smokeMesh);
    this._updateSmoke(0);
  }
  _updateSmoke(t) {
    this.puffs.forEach((p, i) => {
      const u = (t * 0.09 + p.ph) % 1, sc = 0.9 + u * 2.6;
      const shrink = u < 0.1 ? u / 0.1 : u > 0.8 ? (1 - u) / 0.2 : 1;
      _m.compose(_v.set(p.s.x + u * 9 + Math.sin(u * 7 + i) * 0.8, p.s.y + 0.8 + u * 14, p.s.z - u * 3), _q.identity(), _s.setScalar(Math.max(0.001, sc * shrink)));
      this.smokeMesh.setMatrixAt(i, _m);
    });
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ fish (ambient life in the sea)
  _buildFish() {
    const fishTpl = reefFishTemplate();
    const geo = fishTpl?.staticGeo || this.track(merge([at(tint(puff(1, 1), 0xffffff), 0, 0, 0, 0, 0, 0, 0.36, 0.15, 0.11), at(tint(puff(1, 0), 0xe0e0e0), -0.4, 0, 0, 0, 0, 0, 0.13, 0.15, 0.03)]));
    this.fishN = 36;
    this.fishMesh = new THREE.InstancedMesh(geo, this.track(toonMat({ vertexColors: true, roughness: 0.5 })), this.fishN);
    this.fishMesh.frustumCulled = false; this.fishMesh.count = 0;
    for (let i = 0; i < this.fishN; i++) this.fishMesh.setColorAt(i, _c.setHSL(0.05 + (i % 3) * 0.14 + (i % 7) * 0.01, fishTpl ? 0.35 : 0.6, fishTpl ? 0.88 : 0.6));
    this.root.add(this.fishMesh);
    this.schools = [];
    for (let i = 0; i < 4; i++) this.schools.push({ x: 0, z: 0, y: -2, r: 5 + i, a: i * 1.7, ok: false });
    this._schoolFor = null;
  }
  _updateFish(dt, px, pz) {
    const w = this.world, t = this.time;
    const near = Math.hypot(px - (this._schoolFor?.x ?? 1e9), pz - (this._schoolFor?.z ?? 1e9)) < 90;
    if (!near) {
      this._schoolFor = { x: px, z: pz };
      for (const s of this.schools) {
        s.ok = false;
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * 6.28, d = 14 + Math.random() * 60;
          const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
          if (w.isSea(x, z) && w.heightAt(x, z) < -1.4) { s.x = x; s.z = z; s.y = w.heightAt(x, z) + 0.8 + Math.random() * 1.6; s.ok = true; break; }
        }
      }
    }
    let n = 0;
    const per = this.fishN / this.schools.length;
    for (const s of this.schools) {
      if (!s.ok) continue;
      for (let i = 0; i < per; i++) {
        const a = t * (0.35 + 0.05 * (i % 3)) + i * 0.7 + s.a;
        const x = s.x + Math.cos(a) * s.r + Math.sin(t * 0.3 + i) * 1.2, z = s.z + Math.sin(a) * s.r + Math.cos(t * 0.27 + i) * 1.2;
        _v.set(x, s.y + Math.sin(t + i * 2) * 0.35, z); _q.setFromEuler(_e.set(0, -a, 0)); _s.setScalar(0.8 + (i % 4) * 0.12);
        _m.compose(_v, _q, _s); this.fishMesh.setMatrixAt(n++, _m);
      }
    }
    this.fishMesh.count = n;
    this.fishMesh.instanceMatrix.needsUpdate = true;
    this.fishMesh.visible = n > 0;
  }

  // ------------------------------------------------------------ taps, seeps, sprinklers, drips
  _buildProps() {
    const w = this.world;
    this.drips = [];
    const parts = [];                       // every tap/seep/AC/pump merged into ONE static mesh
    const P = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => parts.push(at(g, x, y, z, rx, ry, rz, sx, sy, sz));
    const cylG = (r1, r2, h, hex, seg = 8) => tint(new THREE.CylinderGeometry(r1, r2, h, seg), hex);
    const boxG = (a, b, c, hex) => tint(rbox(a, b, c, Math.min(0.1, Math.min(a, b, c) * 0.3)), hex);     // bevelled (t256u)
    for (const t of w.taps) {
      const y = ringMin(w, t.x, t.z, 0.9, 8);          // lowest ground under the fixture: the base never floats
      if (t.type === 'tap') {
        const g = blenderPropStreet('tap');
        if (g) P(g, t.x, y, t.z);
        else {
          P(cylG(0.12, 0.14, 2.0, 0x8a949c), t.x - 0.35, y + 0.95, t.z);
          P(cylG(0.09, 0.09, 0.8, 0x8a949c), t.x, y + 2.0, t.z, 0, 0, Math.PI / 2);
          P(tint(new THREE.TorusGeometry(0.18, 0.04, 6, 10), 0xd24a3a), t.x - 0.35, y + 2.15, t.z, Math.PI / 2);
        }
        this._dripSpot(t.x, t.z, 2.0, y);
      } else if (t.type === 'ac') {
        const g = blenderPropStreet('ac');
        if (g) P(g, t.x, y, t.z, 0, t.rot);
        else {
          P(boxG(1.3, 0.9, 0.55, 0xc9ced3), t.x, y + 2.4, t.z, 0, t.rot);
          P(boxG(1.1, 0.5, 0.06, 0x7d858c), t.x, y + 2.4, t.z + 0.3, 0, t.rot);
          P(boxG(0.14, 2.0, 0.14, 0x8a949c), t.x - 0.5, y + 1.0, t.z - 0.1);
          P(boxG(0.14, 2.0, 0.14, 0x8a949c), t.x + 0.5, y + 1.0, t.z - 0.1);
        }
        this._dripSpot(t.x, t.z, 1.95, y);
      } else if (t.type === 'pump') {
        const g = blenderPropStreet('pump');
        if (g) P(g, t.x, y, t.z);
        else {
          P(cylG(0.35, 0.4, 1.4, 0x2f6aa8, 10), t.x, y + 0.7, t.z);
          P(cylG(0.1, 0.1, 1.0, 0x8a949c), t.x + 0.5, y + 1.3, t.z, 0, 0, Math.PI / 2);
          P(cylG(0.2, 0.2, 0.3, 0x1c1c1e, 8), t.x, y + 1.5, t.z);
        }
        this._dripSpot(t.x + 0.9, t.z, 1.2, y);
      } else {
        const rock = tint(rockGeometry(1), 0x8b8a86);
        P(rock, t.x - 0.9, y + 1.0, t.z, 0, t.rot, 0, 2.2, 1.7, 1.8);
        P(tint(puff(0.8, 1), 0x5c8a3c), t.x - 0.7, y + 2.1, t.z, 0, 0, 0, 1.2, 0.5, 1);
        this._dripSpot(t.x, t.z, 2.1, y);
      }
    }
    // sprinkler posts
    this.sprays = [];
    for (const sp of w.sprinklers) {
      const y = ringMin(w, sp.x, sp.z, 0.3, 8);
      const sg = blenderPropStreet('sprinkler');
      if (sg) P(sg, sp.x, y, sp.z);
      else { P(cylG(0.16, 0.2, 0.5, 0x8a949c), sp.x, y + 0.2, sp.z); P(cylG(0.07, 0.07, 0.4, 0xe0b020, 6), sp.x, y + 0.6, sp.z); }
      this.sprays.push({ x: sp.x, y: y + 0.7, z: sp.z, reach: sp.r * 0.95, phase: Math.random() });
    }
    if (parts.length) {
      const m = new THREE.Mesh(this.track(merge(parts)), this.vcMat);
      m.castShadow = this.shadows; this.root.add(m);
    }
    // drop particles
    const total = this.drips.length * 3;
    const dgeo = this.track(new THREE.SphereGeometry(0.09, 5, 4));
    const dmat = this.track(toonMat({ color: 0x7ec8f2, roughness: 0.1, transparent: true, opacity: 0.9 }));
    this.dropMesh = new THREE.InstancedMesh(dgeo, dmat, Math.max(1, total));
    this.dropMesh.count = total;
    this.dropMesh.frustumCulled = false;
    this.root.add(this.dropMesh);
    const rgeo = this.track(new THREE.RingGeometry(0.85, 1.0, 20));
    rgeo.rotateX(-Math.PI / 2);
    const rmat = this.track(new THREE.MeshBasicMaterial({ color: 0xd8f1ff, transparent: true, opacity: 0.55, depthWrite: false }));
    this.rippleMesh = new THREE.InstancedMesh(rgeo, rmat, Math.max(1, total));
    this.rippleMesh.count = total; this.rippleMesh.frustumCulled = false;
    this.root.add(this.rippleMesh);

    this.sprinkleN = 140;
    const pts = new Float32Array(this.sprays.length * this.sprinkleN * 3);
    const pg = this.track(new THREE.BufferGeometry());
    pg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const pm = this.track(new THREE.PointsMaterial({ color: 0xd6f0ff, size: 4, sizeAttenuation: false, map: dotTexture(), alphaTest: 0.02, transparent: true, opacity: 0.85, depthWrite: false }));
    this.sprayPoints = new THREE.Points(pg, pm);
    this.sprayPoints.frustumCulled = false;
    this.root.add(this.sprayPoints);
  }
  _dripSpot(x, z, h, y) {
    this.drips.push({ x, z, top: y + h, ground: y + 0.08, phase: Math.random() * 3 });
  }

  // ------------------------------------------------------------ rain
  _buildRain() {
    const w = this.world;
    this.rainN = 150;
    const cgeo = this.track(merge([
      at(tint(new THREE.IcosahedronGeometry(4, 1), 0x7c8591), 0, 0, 0, 0, 0, 0, 1.6, 0.6, 1.2),
      at(tint(new THREE.IcosahedronGeometry(3.4, 1), 0x6f7883), 5, -0.4, 1.5, 0, 0, 0, 1.5, 0.6, 1.1),
      at(tint(new THREE.IcosahedronGeometry(3.2, 1), 0x838c97), -5.5, -0.2, -1, 0, 0, 0, 1.4, 0.6, 1.2),
      at(tint(new THREE.IcosahedronGeometry(3.0, 1), 0x6a737e), 1, 0.6, -3.6, 0, 0, 0, 1.5, 0.6, 1.1),
    ]));
    const cmat = this.track(toonMat({ vertexColors: true, roughness: 1, fog: false }));
    const pts = new Float32Array(w.rain.length * this.rainN * 3);
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = this.track(new THREE.PointsMaterial({ color: 0xbfe3ff, size: 3, sizeAttenuation: false, map: dotTexture(), alphaTest: 0.02, transparent: true, opacity: 0.8, depthWrite: false }));
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.frustumCulled = false;
    this.root.add(this.rainPoints);
    this.rainSeeds = new Float32Array(this.rainN * 3);
    for (let i = 0; i < this.rainSeeds.length; i++) this.rainSeeds[i] = Math.random();
    this.cloudMesh = new THREE.InstancedMesh(cgeo, cmat, Math.max(1, w.rain.length));
    this.cloudMesh.count = w.rain.length;
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.castShadow = false;
    this.root.add(this.cloudMesh);
    for (let c = 0; c < w.rain.length; c++) {
      const cl = w.rain[c];
      _m.compose(_v.set(cl.x, w.baseHeight(cl.x, cl.z) + 24, cl.z), _q.identity(), _s.set(1, 1, 1));
      this.cloudMesh.setMatrixAt(c, _m);
    }
    if (w.rain.length) this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  _buildClouds() {
    const geo = this.track(merge([
      at(tint(new THREE.IcosahedronGeometry(8, 1), 0xffffff), 0, 0, 0, 0, 0, 0, 1.6, 0.5, 1.1),
      at(tint(new THREE.IcosahedronGeometry(6, 1), 0xf4f8fc), 12, -1, 3, 0, 0, 0, 1.5, 0.5, 1),
      at(tint(new THREE.IcosahedronGeometry(6.5, 1), 0xf6f9fd), -13, -1, -2, 0, 0, 0, 1.5, 0.5, 1),
    ]));
    const mat = this.track(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92 }));
    this.skyClouds = [];
    this.skyCloudMesh = new THREE.InstancedMesh(geo, mat, 16);
    this.skyCloudMesh.frustumCulled = false;
    this.skyCloudMesh.count = 16;
    const r = (a, b) => a + Math.random() * (b - a);
    const box = this.world.banded ? walkBox(43) : null;
    for (let i = 0; i < 16; i++) {
      let x = r(-600, 600), z = r(-600, 600);
      if (box) {
        x = box.west + r(0, 1) * (box.east - box.west);
        z = box.north + r(0, 1) * (box.sea - box.north);
      }
      this.skyClouds.push({ x, y: r(110, 160), z, rot: r(0, 6), s: r(0.8, 1.8) });
    }
    this.root.add(this.skyCloudMesh);
    this._syncSkyClouds();
  }
  _syncSkyClouds() {
    for (let i = 0; i < this.skyClouds.length; i++) {
      const m = this.skyClouds[i];
      _e.set(0, m.rot, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(m.x, m.y, m.z), _q, _s.setScalar(m.s));
      this.skyCloudMesh.setMatrixAt(i, _m);
    }
    this.skyCloudMesh.instanceMatrix.needsUpdate = true;
  }

  _buildWind() {
    this.windN = 120;
    const g = this.track(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.windN * 3), 3));
    this.windSeeds = Array.from({ length: this.windN }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: 0.7 + Math.random() }));
    const m = this.track(new THREE.PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, map: dotTexture(), alphaTest: 0.02, transparent: true, opacity: 0.55, depthWrite: false }));
    this.windPoints = new THREE.Points(g, m);
    this.windPoints.frustumCulled = false;
    this.windPoints.visible = CONFIG.hints.seaWind;
    this.root.add(this.windPoints);
  }

  // ------------------------------------------------------------ storm puddles, dew, gated water (one instanced mesh each)
  _buildTransient() {
    const w = this.world;
    const geo = this.track(new THREE.CircleGeometry(1, 20)); geo.rotateX(-Math.PI / 2);
    this.tempMat = this.track(toonMat({ color: 0x4a9fd0, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.82, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.tempMesh = new THREE.InstancedMesh(geo, this.tempMat, CONFIG.env.maxTempPuddles + 10);
    this.tempMesh.count = 0; this.tempMesh.frustumCulled = false; this.tempMesh.renderOrder = 2;
    this.root.add(this.tempMesh);
    this.tempStorm = null;
    if (this.puddleGeo) {
      // storm puddles: organic flat sheets plus a flat damp-mud ring, one instanced mesh per outline
      const cap = CONFIG.env.maxTempPuddles + 10;
      this.tempStorm = [0, 1, 2, 3].map((i) => {
        const wm = new THREE.InstancedMesh(this.puddleGeo.storm[i], this.tempMat, cap);
        const em = new THREE.InstancedMesh(this.puddleGeo.edge[i], this.vcMat, cap);
        for (const m of [wm, em]) { m.count = 0; m.frustumCulled = false; m.visible = false; this.root.add(m); }
        wm.renderOrder = 2; em.renderOrder = 1;
        return { wm, em, n: 0 };
      });
      this.tempMesh.visible = false;
    }
    const gated = w.seasonal;
    this.gatedMat = this.track(toonMat({ color: 0xd8f2ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.0, emissive: 0x7fb6d8, emissiveIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false }));
    // morning dew: soft wet sheen on organic storm-puddle outlines (one instanced mesh per outline), not flat pale circles
    this.dewList = gated.filter((q) => q.gate === 'dew');
    this.binList = gated.filter((q) => q.gate !== 'dew');
    this.dewGeo = this.puddleGeo ? this.puddleGeo.storm : null;
    this.dewMeshes = null;
    if (this.dewGeo) {
      this.dewMat = this.track(toonMat({ color: 0x9fd0e4, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.0, emissive: 0x3d6f86, emissiveIntensity: 0.15, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false }));
      this.dewMeshes = [0, 1, 2, 3].map((i) => {
        const m = new THREE.InstancedMesh(this.dewGeo[i], this.dewMat, Math.max(1, this.dewList.length));
        m.count = 0; m.frustumCulled = false; m.renderOrder = 2; m.visible = false; this.root.add(m);
        return m;
      });
    }
    const binGeo = geo;
    this.gatedMesh = new THREE.InstancedMesh(binGeo, this.gatedMat, Math.max(1, this.binList.length));
    this.gatedMesh.count = this.binList.length; this.gatedMesh.frustumCulled = false; this.gatedMesh.renderOrder = 2;
    this.gatedLast = -1;
    this.root.add(this.gatedMesh);
  }
  _updateTransient() {
    const w = this.world, M = _m;
    // storm puddles grow and shrink
    const T = w.temp;
    if (this.tempStorm) {
      for (const g of this.tempStorm) g.n = 0;
      for (let i = 0; i < T.length; i++) {
        const q = T[i];
        if (isDryWasteland(w, q.x, q.z)) continue;
        const r = Math.max(0.001, q.r * q.grow);
        q._fit ??= fitDisc(w, q.x, q.z, q.r);
        discMatrix(q._fit, q.x, q.z, r, r, q.x * 3.1, M);
        const g = this.tempStorm[puddleVariant(q)];
        g.wm.setMatrixAt(g.n, M); g.em.setMatrixAt(g.n, M); g.n++;
      }
      for (const g of this.tempStorm) {
        g.wm.count = g.n; g.em.count = g.n;
        g.wm.visible = g.n > 0; g.em.visible = g.n > 0;
        g.wm.instanceMatrix.needsUpdate = true; g.em.instanceMatrix.needsUpdate = true;
      }
    } else {
    this.tempMesh.count = T.length;
    for (let i = 0; i < T.length; i++) {
      const q = T[i], r = Math.max(0.001, q.r * q.grow);
      q._fit ??= fitDisc(w, q.x, q.z, q.r);
      discMatrix(q._fit, q.x, q.z, r, r * 0.85, q.x * 3.1, M); this.tempMesh.setMatrixAt(i, M);
    }
    this.tempMesh.instanceMatrix.needsUpdate = true;
    }
    // dew / bin lids: fade in and out with their gate
    const key = Math.round((w.gates.dew * 7 + w.gates.wet * 13) * 50);
    if (key !== this.gatedLast) {
      this.gatedLast = key;
      let any = 0;
      const dewOn = clamp(w.gates.dew * 2.2 - 0.3, 0, 1);
      if (this.dewMeshes) {
        const counts = [0, 0, 0, 0];
        for (const q of this.dewList) {
          const r = Math.max(0.001, q.r * dewOn);
          q._fit ??= fitDisc(w, q.x, q.z, q.r);
          discMatrix(q._fit, q.x, q.z, r, r, (q.x * 7.1 + q.z) % 6.28, M);
          const v = puddleVariant(q);
          this.dewMeshes[v].setMatrixAt(counts[v]++, M);
        }
        this.dewMeshes.forEach((m, v) => { m.count = counts[v]; m.visible = counts[v] > 0 && dewOn > 0.01; m.instanceMatrix.needsUpdate = true; });
        this.dewMat.opacity = 0.2 * dewOn;
        any = Math.max(any, dewOn);
      }
      let binAny = 0;
      const bins = this.dewMeshes ? this.binList : w.seasonal;
      for (let i = 0; i < bins.length; i++) {
        const q = bins[i], on = clamp(w.gates[q.gate] * 2.2 - 0.3, 0, 1);
        binAny = Math.max(binAny, on);
        const r = Math.max(0.001, q.r * (q.gate === 'dew' ? 1 : 0.55) * on);
        q._fit ??= fitDisc(w, q.x, q.z, q.r * (q.gate === 'dew' ? 1 : 0.55));
        discMatrix(q._fit, q.x, q.z, r, r, 0, M);
        if (q.lift) M.elements[13] += q.lift - 0.03;            // bin lids: the lid is above the ground
        this.gatedMesh.setMatrixAt(i, M);
      }
      this.gatedMesh.instanceMatrix.needsUpdate = true;
      this.gatedMat.opacity = 0.55 * (binAny > 0 ? 1 : 0);
      this.gatedMesh.visible = binAny > 0.01;
    }
  }

  // ------------------------------------------------------------ per-frame
  update(dt, playerPos, camera) {
    this.time += dt;
    const t = this.time, w = this.world;
    w.update(dt, playerPos);
    this.seaTex.offset.set(t * 0.012, t * 0.007);
    this.sea.material.opacity = 0.72;
    this.sea.position.y = w.seaLevel;
    if (this._uSea) this._uSea.value = w.seaLevel;
    if (this._uTime) this._uTime.value = t;
    if (this._uDay) this._uDay.value = 1 - (w.night || 0);
    if (this.riverFlowTex) this.riverFlowTex.offset.x = -t * 0.42;
    if (this.meltSpark && this.meltHead) {
      const h = this.meltHead, arr = this.meltSpark.geometry.attributes.position.array;
      for (let i = 0; i < this.meltSeeds.length; i++) {
        const sd = this.meltSeeds[i];
        const u = (sd.u + t * 0.18) % 1;
        // droplets drift from the snow down into the head of the stream
        const along = -3.2 + u * 5.4;
        arr[i * 3] = h.x + h.dx * along + (-h.dz) * sd.side * (1 - u * 0.45);
        arr[i * 3 + 1] = h.y + 0.15 + Math.sin(t * 2.2 + sd.ph) * 0.12 + (1 - u) * 0.35;
        arr[i * 3 + 2] = h.z + h.dz * along + h.dx * sd.side * (1 - u * 0.45);
      }
      this.meltSpark.geometry.attributes.position.needsUpdate = true;
      if (this.snowmelt) this.snowmelt.children[0].material.opacity = 0.62 + 0.12 * Math.sin(t * 1.4);
    }
    if (this.foamMatA) {
      const wash = 0.15 * Math.sin(t * 0.8);
      this.foamMatA.userData.uWash.value = wash;
      this.foamMatB.userData.uWash.value = -wash * 0.7;
      this.foamTexA.offset.x = t * 0.04;
      this.foamTexB.offset.x = -t * 0.028;
      if (Math.abs(w.seaLevel - this._foamY) > 0.03) this._seatFoam(w.seaLevel);
    }
    if (playerPos) {                                   // the sea is endless: the plane follows the player along the shore and out to sea (snapped so the ripples don't slide)
      const lat = Math.round(w.lateral(playerPos.x, playerPos.z) / 28) * 28;
      const along = Math.round((playerPos.x * w.dir.x + playerPos.z * w.dir.z) / 28) * 28, c = Math.max(w.cCoast - 400 + this.sea.userData.size / 2, along);
      this.sea.position.x = w.dir.x * c + w.perp.x * lat; this.sea.position.z = w.dir.z * c + w.perp.z * lat;
    }
    if (this.seaVeil) {
      this.seaVeil.position.copy(this.sea.position);
      this.seaVeil.position.y += 0.02;
      this.seaVeil.rotation.copy(this.sea.rotation);
      this.seaVeilTex.offset.set(t * 0.016, -t * 0.011);
    }
    this._updateTransient();
    if (playerPos && this.finMesh) {
      const nearSea = playerPos.z > EDGE.sea - 260; this.finMesh.visible = nearSea; if (nearSea) this._updateFins(t);
    }
    if (playerPos && this.smokeMesh) {
      const s = this.world.smoke[0], near = Math.hypot(playerPos.x - s.x, playerPos.z - s.z) < 420; this.smokeMesh.visible = near; if (near) this._updateSmoke(t);
    }
    if (playerPos) {
      this._streamAndCull(dt, playerPos.x, playerPos.z);
      this._havenCull(playerPos.x, playerPos.z);
      this._updateFish(dt, playerPos.x, playerPos.z);
    }
    // landmarks sit in the haze: tint them with the fog colour and dim them at night
    if (this.boabRotor) {
      // Gentle desert breeze spin with subtle wind-gust speed modulation
      this.boabRotor.rotation.z -= dt * (0.58 + 0.14 * Math.sin(t * 0.45));
      boabSwayU.value = t;
    }
    if (this.scene.fog) {
      this.landMat.emissive.copy(this.scene.fog.color).multiplyScalar(0.55);
      const lum = 0.2 + 0.5 * clamp((this.scene.fog.color.r + this.scene.fog.color.g + this.scene.fog.color.b) / 2.2, 0, 1);
      this.landMat.color.setScalar(lum);
      if (this.factoryMat) {
        this.factoryMat.emissive.copy(this.landMat.emissive);
        this.factoryMat.color.copy(this.landMat.color);
      }
    }
    if (this.factories && this.factories.length) {
      const px = playerPos ? playerPos.x : 0;
      const pz = playerPos ? playerPos.z : 0;
      for (let i = 0; i < this.factories.length; i++) {
        const fac = this.factories[i];
        const fp = fac.group.position;
        const dist = playerPos ? Math.hypot(px - fp.x, pz - fp.z) : 0;
        fac.update(dt, { dist, reduced: !!this.reducedMotion });
      }
    }
    this.waterMat.emissive?.setHex(0x0a2a3c);
    this.waterMat.emissiveIntensity = 0.25 + 0.08 * Math.sin(t * 2);

    // drops + ripples
    const n = this.drips.length;
    for (let i = 0; i < n; i++) {
      const d = this.drips[i];
      for (let k = 0; k < 3; k++) {
        const ph = ((t * 0.9 + d.phase + k / 3) % 1);
        const idx = i * 3 + k;
        const fall = ph < 0.55 ? ph / 0.55 : 1;
        const y = lerp(d.top, d.ground, fall * fall);
        _v.set(d.x, y, d.z);
        _s.setScalar(ph < 0.55 ? 1 : 0.0001);
        _m.compose(_v, _q.identity(), _s);
        this.dropMesh.setMatrixAt(idx, _m);
        const rp = clamp((ph - 0.55) / 0.45, 0, 1);
        _v.set(d.x, d.ground + 0.03, d.z);
        _s.setScalar(ph < 0.55 ? 0.0001 : 0.15 + rp * 1.1);
        _m.compose(_v, _q.identity(), _s);
        this.rippleMesh.setMatrixAt(idx, _m);
      }
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;
    this.rippleMesh.instanceMatrix.needsUpdate = true;

    // sprinklers
    const N = this.sprinkleN, arr = this.sprayPoints.geometry.attributes.position.array;
    for (let s = 0; s < this.sprays.length; s++) {
      const sp = this.sprays[s];
      const rot = t * 1.1 + sp.phase * 6.28;
      for (let i = 0; i < N; i++) {
        const jet = i % 4;
        const f = ((i / N) * 3.7 + t * 0.9 + (i * 0.37)) % 1;
        const a = rot + jet * (Math.PI / 2) + Math.sin(i * 7.1) * 0.08;
        const r = sp.reach * f;
        const idx = (s * N + i) * 3;
        arr[idx] = sp.x + Math.cos(a) * r;
        arr[idx + 1] = sp.y + 4 * 2.3 * f * (1 - f) + Math.sin(i) * 0.05;
        arr[idx + 2] = sp.z + Math.sin(a) * r;
      }
    }
    this.sprayPoints.geometry.attributes.position.needsUpdate = true;

    // rain clouds: pack only the ones inside the map and near enough to see
    const R = this.rainN, rp = this.rainPoints.geometry.attributes.position.array;
    const px = playerPos ? playerPos.x : (w.start?.x || 0);
    const pz = playerPos ? playerPos.z : (w.start?.z || 0);
    const vis = (this.visRadius || 400) + 100;
    const vis2 = vis * vis;
    const rainBox = w.banded ? walkBox(14) : null;
    let ci = 0, di = 0;
    for (let c = 0; c < w.rain.length; c++) {
      const cl = w.rain[c];
      if (rainBox && (cl.x < rainBox.west - 0.5 || cl.x > rainBox.east + 0.5 || cl.z < rainBox.north - 0.5 || cl.z > rainBox.sea + 0.5)) continue;
      const dx = cl.x - px, dz = cl.z - pz;
      if (dx * dx + dz * dz > vis2) continue;
      const gy = w.baseHeight(cl.x, cl.z);
      const top = gy + 22;
      _m.compose(_v.set(cl.x, top + 2, cl.z), _q.identity(), _s.set(1, 1, 1));
      this.cloudMesh.setMatrixAt(ci, _m);
      ci++;
      for (let i = 0; i < R; i++) {
        const f = (this.rainSeeds[i * 3] + t * (0.9 + this.rainSeeds[i * 3 + 1] * 0.5)) % 1;
        const a = this.rainSeeds[i * 3 + 1] * 6.283 * 7, rr = Math.sqrt(this.rainSeeds[i * 3 + 2]) * cl.r * 1.05;
        const idx = di * 3;
        di++;
        rp[idx] = cl.x + Math.cos(a) * rr; rp[idx + 1] = top - f * (top - gy); rp[idx + 2] = cl.z + Math.sin(a) * rr;
      }
    }
    this.cloudMesh.count = ci;
    this.cloudMesh.visible = ci > 0;
    if (ci) this.cloudMesh.instanceMatrix.needsUpdate = true;
    this.rainPoints.visible = di > 0;
    if (di) this.rainPoints.geometry.attributes.position.needsUpdate = true;
    this.rainPoints.geometry.setDrawRange(0, di);

    // sky clouds stay inside the walking map (non-banded worlds still wrap around the player)
    const hideSky = !!(camera && w.banded && camera.position.y < w.seaLevel - 0.05 && this._havenSkyHide(camera.position.x, camera.position.z));
    if (hideSky) {
      this.skyCloudMesh.visible = false;
    } else if (playerPos) {
      this.skyCloudMesh.visible = true;
      const skyBox = w.banded ? walkBox(43) : null;
      for (const m of this.skyClouds) {
        m.x += dt * 2.5;
        if (skyBox) {
          if (m.x > skyBox.east) {
            m.x = skyBox.west;
            if (Math.abs(m.x - playerPos.x) < 90) m.z = playerPos.z > 0 ? skyBox.north + 12 : skyBox.sea - 12;
          } else if (m.x < skyBox.west) {
            m.x = skyBox.east;
            if (Math.abs(m.x - playerPos.x) < 90) m.z = playerPos.z > 0 ? skyBox.north + 12 : skyBox.sea - 12;
          }
          if (m.z > skyBox.sea) m.z = skyBox.north + 8;
          else if (m.z < skyBox.north) m.z = skyBox.sea - 8;
        } else {
          if (m.x - playerPos.x > 700) m.x -= 1400; else if (m.x - playerPos.x < -700) m.x += 1400;
          if (m.z - playerPos.z > 700) m.z -= 1400; else if (m.z - playerPos.z < -700) m.z += 1400;
        }
      }
      this._syncSkyClouds();
    }

    // wind specks: float around the player, blowing from the sea toward the land
    if (this.windPoints.visible && playerPos) {
      const wp = this.windPoints.geometry.attributes.position.array;
      const wx = -w.dir.x, wz = -w.dir.z;
      for (let i = 0; i < this.windN; i++) {
        const s = this.windSeeds[i];
        const gv = 1 + w.gust * 7; s.x = (s.x + dt * 0.05 * s.s * wx * gv + 1) % 1; s.z = (s.z + dt * 0.05 * s.s * wz * gv + 1) % 1;
        const ox = ((s.x * 60 - playerPos.x) % 60 + 90) % 60 - 30, oz = ((s.z * 60 - playerPos.z) % 60 + 90) % 60 - 30;
        wp[i * 3] = playerPos.x + ox; wp[i * 3 + 1] = playerPos.y + 0.6 + s.y * 7 + Math.sin(t * 1.3 + i) * 0.3; wp[i * 3 + 2] = playerPos.z + oz;
      }
      this.windPoints.geometry.attributes.position.needsUpdate = true;
      // fewer specks the further we are from the coast so it stays subtle
      this.windPoints.material.opacity = 0.18 + 0.45 * clamp(1 - Math.abs(w.distToSea(playerPos.x, playerPos.z)) / 420, 0, 1) + 0.3 * w.gust;
    }
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.isMesh || o.isPoints) {
        if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose?.();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m?.dispose?.();
      }
      if (o.isInstancedMesh) o.dispose();
    });
    this.disposables.forEach((d) => d.dispose?.());
  }
}
