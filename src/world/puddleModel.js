// Blender puddle and pond models (src/assets/models/puddles.glb, built by tools/blender/puddles.py).
// Four organic outlines, each with basin_N (mud basin, rim and buried skirt), water_N (tucked water sheet),
// storm_N (flat storm-puddle sheet) and edge_N (flat damp ring for storm puddles).
// If the file cannot be loaded, the earlier flat water circles are kept.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PUDDLE_KINDS = [0, 1, 2, 3].flatMap((i) => ['basin_' + i, 'water_' + i, 'storm_' + i, 'edge_' + i]);
const NAME_RE = /^(basin|water|storm|edge)_[0-3]$/;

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


/** Reverse winding and normals when a flat sheet faces downward, so it draws from above. */
function faceUp(g) {
  const n = g.attributes.normal;
  let down = 0;
  for (let i = 0; i < n.count; i++) if (n.getY(i) < -0.2) down++;
  if (down < n.count * 0.5) return;
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 3) {
    for (const attr of Object.values(g.attributes)) {
      for (let k = 0; k < attr.itemSize; k++) {
        const a = attr.array[i * attr.itemSize + k];
        attr.array[i * attr.itemSize + k] = attr.array[(i + 2) * attr.itemSize + k];
        attr.array[(i + 2) * attr.itemSize + k] = a;
      }
    }
  }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  n.needsUpdate = true;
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
    // The still-water sheets were exported facing down, so the basin mud hid them from above.
    if (name.startsWith('water_')) faceUp(g);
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
  const need = PUDDLE_KINDS;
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
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/puddles.glb'));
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

export async function installPuddlesFromUrl(url) {
  if (_geos) return _geos;
  _geos = await parseGlb(bytesFromUrl(url));
  return _geos;
}

/** A fresh copy of one Blender geometry, or null if not loaded. */
export function blenderPuddle(kind) {
  const g = _geos?.[kind];
  return g ? g.clone() : null;
}

if (isNode()) {
  try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; }
}
