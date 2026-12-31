// Blender tree models (src/assets/models/trees.glb, built by tools/blender/trees.py, with the
// Norfolk Island pines from tools/blender/norfolk_pine.py).
// One merged, vertex-coloured geometry per tree kind, near ("gum") and far ("lod_gum").
// Same split as pearlModel.js so Node unit tests and the Vite single-file browser bundle both work.
// If the file cannot be loaded, models.js keeps the earlier code-built trees.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TREE_KINDS = ['pine', 'oak', 'palm', 'bush', 'gum', 'paperbark', 'mangrove', 'willow', 'norfolk', 'banksia', 'grasstree'];
const NAME_RE = /^(lod_)?(pine|oak|palm|bush|gum|paperbark|mangrove|willow|norfolk|norfolk_b|norfolk_c|banksia|grasstree)$/;
/** Norfolk Island pine variants (tools/blender/norfolk_pine.py); 'norfolk' is the first one */
export const NORFOLK_VARIANTS = ['norfolk', 'norfolk_b', 'norfolk_c'];

let _geos = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

/** the colour attribute that actually carries the baked colours (Blender can also write a plain white colour layer) */
function colourAttr(g) {
  let best = null, bestVar = 0;
  for (const name of Object.keys(g.attributes)) {
    if (!name.startsWith('color')) continue;
    const a = g.attributes[name];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < a.count; i++) { const v = a.getX(i) + a.getY(i) + a.getZ(i); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const variance = hi - lo + (hi < 2.99 ? 0.001 : 0);
    if (!best || variance > bestVar) { best = a; bestVar = variance; }
  }
  return best;
}

function collect(root) {
  const byName = {};
  root.updateMatrixWorld(true);
  const groups = {};
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    let name = obj.name;
    for (let p = obj; p && !NAME_RE.test(name); p = p.parent) name = p?.name || '';
    if (!NAME_RE.test(name)) return;
    const g0 = obj.geometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g.applyMatrix4(obj.matrixWorld);
    const col = colourAttr(g);
    if (!col) return;
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { arr[i * 3] = col.getX(i); arr[i * 3 + 1] = col.getY(i); arr[i * 3 + 2] = col.getZ(i); }
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    (groups[name] ??= []).push(g);
  });
  for (const [name, parts] of Object.entries(groups)) {
    const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    merged.userData.shared = true;
    byName[name] = merged;
  }
  const need = TREE_KINDS.flatMap((k) => [k, 'lod_' + k]);
  return need.every((n) => byName[n]) ? byName : null;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return collect(gltf.scene);
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/trees.glb'));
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

export async function installTreesFromUrl(url) {
  if (_geos) return _geos;
  _geos = await parseGlb(bytesFromUrl(url));
  return _geos;
}

/** A fresh copy of one Blender tree geometry, or null if not loaded. */
export function blenderTree(kind, lod = false) {
  const g = _geos?.[(lod ? 'lod_' : '') + kind];
  return g ? g.clone() : null;
}

if (isNode()) {
  try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; }
}
