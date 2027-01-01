// New Coralhaven reef species and the cluster bommie.
// Both GLBs carry COLOR_0 gradients. This loader keeps them.
// The older Coralhaven kit still goes through bakePiece and stays flat-tinted.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { recolorReefGeometry, vivifyReefGeometry, recolorCluster } from './reefPalette.js';

export const REEF_SPECIES_NAMES = [
  'PillarCoralA', 'PillarCoralB', 'PillarCoralC',
  'TubeSpongePurpleA', 'TubeSpongePurpleB',
  'TubeSpongeYellowA', 'TubeSpongeYellowB',
  'FireCoralBladeA', 'FireCoralBladeB', 'FireCoralBranchC',
  'MushroomCoralA', 'MushroomCoralB', 'MushroomCoralC',
  'CorallineAlgaeA', 'CorallineAlgaeB', 'CorallineAlgaeC',
];
export const REEF_CLUSTER_NAME = 'CoralCluster';
const NAMES = [...REEF_SPECIES_NAMES, REEF_CLUSTER_NAME];

let _pieces = {};
let _ready = false;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function colorToFloat3(g, material) {
  const pos = g.attributes.position;
  const n = pos.count;
  const out = new Float32Array(n * 3);
  const src = g.getAttribute('color');
  if (src && src.count >= n) {
    for (let i = 0; i < n; i++) {
      out[i * 3] = src.getX(i);
      out[i * 3 + 1] = src.getY(i);
      out[i * 3 + 2] = src.getZ(i);
    }
  } else {
    const c = material?.color;
    const r = c?.r ?? 0.79, gr = c?.g ?? 0.74, b = c?.b ?? 0.65;
    for (let i = 0; i < n; i++) {
      out[i * 3] = r;
      out[i * 3 + 1] = gr;
      out[i * 3 + 2] = b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

function bakeColored(node) {
  const parts = [];
  node.updateMatrixWorld(true);
  const invRoot = node.matrixWorld.clone().invert();
  node.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g0 = obj.geometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    if (obj !== node) g.applyMatrix4(invRoot.clone().multiply(obj.matrixWorld));
    colorToFloat3(g, obj.material);
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'color') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  });
  if (!parts.length) return null;
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) for (const g of parts) g.dispose();
  if (!merged) return null;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  merged.userData.shared = true;
  return merged;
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

function readModel(file) {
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

async function parseBuffer(buffer) {
  if (!buffer) return {};
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  gltf.scene.updateMatrixWorld(true);
  const out = {};
  for (const name of NAMES) {
    const node = gltf.scene.getObjectByName(name);
    if (!node || out[name]) continue;
    const geo = bakeColored(node);
    if (geo) out[name] = recolorSpecies(name, geo);
  }
  return out;
}


// Base hues for the new species. Orange and tan species move to the vivid palette;
// already colourful species are just made brighter and more saturated.
const SPECIES_BASE = {
  PillarCoralA: 318, PillarCoralB: 196, PillarCoralC: 290,
  TubeSpongeYellowA: 54, TubeSpongeYellowB: 54,
  FireCoralBladeA: 176, FireCoralBladeB: 92,
  MushroomCoralA: 334,
};
function recolorSpecies(name, geo) {
  if (name in SPECIES_BASE) return recolorReefGeometry(geo, SPECIES_BASE[name]);
  if (name === 'FireCoralBranchC') return vivifyReefGeometry(geo, { sat: 1.1, lift: 1.1 });
  if (name === REEF_CLUSTER_NAME) return recolorCluster(geo);
  return vivifyReefGeometry(geo);
}

export function reefPiece(name) {
  return _pieces[name] || null;
}

export function reefReady() {
  return _ready;
}

/** Top of a piece above its origin, in metres at scale 1. */
export function reefHeight(name) {
  const g = _pieces[name];
  if (g?.boundingBox) return Math.max(0.05, g.boundingBox.max.y);
  return 1;
}

/** Horizontal reach of the mesh at scale 1. */
export function reefFoot(name) {
  const g = _pieces[name];
  const b = g?.boundingBox;
  if (!b) return name === REEF_CLUSTER_NAME ? 3.7 : 0.55;
  return Math.max(Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z));
}

async function ingest(buffer) {
  const parsed = await parseBuffer(buffer);
  Object.assign(_pieces, parsed);
  _ready = REEF_SPECIES_NAMES.every((n) => _pieces[n]) && !!_pieces[REEF_CLUSTER_NAME];
  return _pieces;
}

/** Browser: pass the inlined model URLs. A missing file leaves Coralhaven as it was. */
export async function installReefModelsFromUrls({ species, cluster } = {}) {
  if (species) await ingest(bytesFromUrl(species));
  if (cluster) await ingest(bytesFromUrl(cluster));
  return _pieces;
}

/** Node tests read the GLBs beside the other models. */
export async function ensureReefModels() {
  if (_ready) return _pieces;
  await ingest(readModel('reef_species.glb'));
  await ingest(readModel('coral_cluster.glb'));
  return _pieces;
}

if (isNode()) await ensureReefModels();
