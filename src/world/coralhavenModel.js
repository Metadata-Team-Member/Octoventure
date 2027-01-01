// Modular Ningaloo Reef Coralhaven architectural kit
// (src/assets/models/coralhaven_kit.glb, built by tools/blender/coralhaven_kit.py).
// Splits each piece into a vertex-coloured body geometry and an emissive glow geometry
// so the turquoise sea-temple inlays pop underwater with zero extra real-time lights.
// Browser inlines the GLB via Vite ?url import in main.js; Node reads the same bytes directly.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { recolorReefGeometry, vivifyReefGeometry } from './reefPalette.js';

// Authored sRGB palette matching tools/blender/coralhaven_kit.py
export const CORALHAVEN_TINT = {
  LimeLight:   0xd9cfba,
  LimePale:    0xc9bca6,
  LimeMid:     0xa89984,
  LimeShade:   0x7d7061,
  LimeDeep:    0x544d42,
  SandBed:     0xccba99,
  CoralWarm:   0xe0765e,
  CoralWarmDk: 0xa84f40,
  CoralFoam:   0x7ad7c4,
  CoralFoamDk: 0x4d998f,
  CoralLav:    0xc988b4,
  CoralLavDk:  0x8f5980,
  Nacre:       0xf6fbff,
  NacreShade:  0xd6ccdb,
  Kelp:        0x5c8045,
  KelpLight:   0x85a35c,
  SeaGlass:    0x8cdbcc,
  WoodHaft:    0x805c3b,
  GlowTeal:    0x22e5d4,
  GlowDeep:    0x1398a8,
  GlowCore:    0xc7fff7,
  GlowPearl:   0xfaf5ff,
  GlowJelly:   0xb3dbff,
  CoralPink:   0xf28c9e,
  CoralSun:    0xf7cc4c,
  CoralOrange: 0xf58c3d,
  WhaleGrey:   0x5c7894,
  WhaleGreyDk: 0x384f69,
  ReefBlue:    0x336bc7,
  ReefBlueDk:  0x193375,
  TurtleOlive: 0x738c4c,
};

export const CORALHAVEN_GLOW_MATS = new Set(['GlowTeal', 'GlowDeep', 'GlowCore', 'GlowPearl', 'GlowJelly']);

export const CORALHAVEN_PIECES = [
  'CoralArch',
  'ReefPillar',
  'ShellAlcove',
  'CraftBench',
  'ShellLantern',
  'PlazaMedallion',
];

/** Drop-in Blender slots. Gameplay places these by name; a missing file uses a procedural stand-in. */
export const CORALHAVEN_SLOTS = [
  'MarketVendor', 'Armourer', 'StorageChest',
  'TargetRangeHull', 'TargetRangeSign', 'TargetPost', 'TargetPop', 'AbilityShop',
  'ClamFountain', 'HouseShellA', 'HouseShellB', 'HouseShellC',
  'CoralPlate', 'CoralStaghorn', 'CoralBrain', 'SeaFan', 'AnemoneClump',
  'JellyLantern', 'KelpBunting', 'PearlPathStone', 'SeagrassTuft',
  'WhaleShark', 'MantaRay', 'SeaTurtle', 'MoonJelly', 'Clownfish', 'BlueTang', 'Pufferfish', 'Seahorse',
];
const SLOT_FILE = {
  MarketVendor: 'coralhaven_npcs.glb',
  Armourer: 'coralhaven_npcs.glb',
  StorageChest: 'coralhaven_chest.glb',
  TargetRangeHull: 'coralhaven_range.glb',
  TargetRangeSign: 'coralhaven_range.glb',
  TargetPost: 'coralhaven_range.glb',
  TargetPop: 'coralhaven_range.glb',
  AbilityShop: 'coralhaven_range.glb',
  ClamFountain: 'coralhaven_decor.glb',
  HouseShellA: 'coralhaven_decor.glb',
  HouseShellB: 'coralhaven_decor.glb',
  HouseShellC: 'coralhaven_decor.glb',
  CoralPlate: 'coralhaven_decor.glb',
  CoralStaghorn: 'coralhaven_decor.glb',
  CoralBrain: 'coralhaven_decor.glb',
  SeaFan: 'coralhaven_decor.glb',
  AnemoneClump: 'coralhaven_decor.glb',
  JellyLantern: 'coralhaven_decor.glb',
  KelpBunting: 'coralhaven_decor.glb',
  PearlPathStone: 'coralhaven_decor.glb',
  SeagrassTuft: 'coralhaven_decor.glb',
  WhaleShark: 'coralhaven_life.glb',
  MantaRay: 'coralhaven_life.glb',
  SeaTurtle: 'coralhaven_life.glb',
  MoonJelly: 'coralhaven_life.glb',
  Clownfish: 'coralhaven_life.glb',
  BlueTang: 'coralhaven_life.glb',
  Pufferfish: 'coralhaven_life.glb',
  Seahorse: 'coralhaven_life.glb',
};

let _kit = null;
let _slots = {};

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function bakePiece(node) {
  const baseParts = [];
  const glowParts = [];
  const col = new THREE.Color();
  node.updateMatrixWorld(true);
  const invRoot = node.matrixWorld.clone().invert();

  node.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g0 = obj.geometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    if (obj !== node) {
      const rel = invRoot.clone().multiply(obj.matrixWorld);
      g.applyMatrix4(rel);
    }
    const hasVCol = !!g.attributes.color;
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'color') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const matName = (obj.material?.name || '').split('.')[0];
    const n = g.attributes.position.count;
    if (hasVCol) {
      const src = g.attributes.color;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = src.getX(i);
        arr[i * 3 + 1] = src.getY(i);
        arr[i * 3 + 2] = src.getZ(i);
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    } else {
      const hex = CORALHAVEN_TINT[matName] ?? CORALHAVEN_TINT.LimePale;
      col.setHex(hex);
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = col.r;
        arr[i * 3 + 1] = col.g;
        arr[i * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (CORALHAVEN_GLOW_MATS.has(matName)) glowParts.push(g);
    else baseParts.push(g);
  });

  const mergeList = (list) => {
    if (!list.length) return null;
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (list.length > 1) for (const g of list) g.dispose();
    if (merged) {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      merged.userData.shared = true;
    }
    return merged;
  };

  return {
    base: mergeList(baseParts),
    glow: mergeList(glowParts),
  };
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  gltf.scene.updateMatrixWorld(true);
  const out = {};
  for (const name of CORALHAVEN_PIECES) {
    const node = gltf.scene.getObjectByName(name);
    if (node) out[name] = bakePiece(node);
  }
  return out;
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/coralhaven_kit.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function bytesFromUrl(url) {
  if (typeof url === 'string' && url.startsWith('data:')) {
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out.buffer;
  }
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url, false);
  xhr.overrideMimeType('text/plain; charset=x-user-defined');
  xhr.send(null);
  const text = xhr.responseText;
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255;
  return out.buffer;
}

export async function installCoralhavenFromUrl(url) {
  if (_kit) return _kit;
  _kit = await parseGlb(bytesFromUrl(url));
  return _kit;
}

/** Return { base, glow } shared geometries for one named Coralhaven piece, or null if not loaded. */
export function coralhavenPiece(name) {
  return _kit?.[name] ?? null;
}

export function hasCoralhavenKit() {
  return !!_kit;
}

export function coralhavenSlot(name) {
  return _slots[name] ?? null;
}

function readOptional(file) {
  try {
    const { readFileSync, existsSync } = process.getBuiltinModule('fs');
    const { dirname, join } = process.getBuiltinModule('path');
    const { fileURLToPath } = process.getBuiltinModule('url');
    const p = join(dirname(fileURLToPath(import.meta.url)), '../assets/models/', file);
    if (!existsSync(p)) return null;
    const buf = readFileSync(p);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } catch { return null; }
}

async function parseSlotBuffer(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  gltf.scene.updateMatrixWorld(true);
  const out = {};
  for (const name of CORALHAVEN_SLOTS) {
    const node = gltf.scene.getObjectByName(name);
    if (node) out[name] = bakePiece(node);
  }
  recolorDecorReef(out);
  return out;
}

// Coralhaven decor reef: orange plates and golden brains move to vivid colours, the rest get brighter.
const DECOR_BASE = { CoralPlate: 318, CoralBrain: 276, CoralStaghorn: 348 };
function recolorDecorReef(slots) {
  for (const [name, hue] of Object.entries(DECOR_BASE)) {
    if (slots[name]?.base) recolorReefGeometry(slots[name].base, hue);
  }
  for (const name of ['SeaFan', 'AnemoneClump']) {
    if (slots[name]?.base) vivifyReefGeometry(slots[name].base, { sat: 1.2, lift: 1.1 });
  }
}

/** Browser: pass inlined urls for the optional Coralhaven slot files when they exist. */
export async function installCoralhavenSlotsFromUrls({ npcs, chest, range, decor, life } = {}) {
  if (npcs) Object.assign(_slots, await parseSlotBuffer(bytesFromUrl(npcs)));
  if (chest) Object.assign(_slots, await parseSlotBuffer(bytesFromUrl(chest)));
  if (range) Object.assign(_slots, await parseSlotBuffer(bytesFromUrl(range)));
  if (decor) Object.assign(_slots, await parseSlotBuffer(bytesFromUrl(decor)));
  if (life) Object.assign(_slots, await parseSlotBuffer(bytesFromUrl(life)));
  return _slots;
}

if (isNode()) _kit = await parseGlb(readBytesNode());
if (isNode()) {
  const seen = new Set();
  for (const name of CORALHAVEN_SLOTS) {
    const file = SLOT_FILE[name];
    if (seen.has(file)) continue;
    seen.add(file);
    const bytes = readOptional(file);
    if (bytes) Object.assign(_slots, await parseSlotBuffer(bytes));
  }
}
