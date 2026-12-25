// Blender collectible seashells (src/assets/models/shells.glb, built by tools/blender/shells.py).
// One merged, vertex-coloured geometry per shell: ScallopPink, ScallopSand, Turban, Cowrie, BigShell.
// Same split as pearlModel.js so Node unit tests and the Vite single-file browser bundle both work.
// If the file cannot be loaded, shells.js keeps the earlier code-built shapes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let _geos = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function collect(root) {
  const byName = {};
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const groups = {};
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    let name = obj.name;
    for (let p = obj; p && !/^(ScallopPink|ScallopSand|Turban|Cowrie|BigShell)$/.test(name); p = p.parent) name = p?.name || '';
    const g0 = obj.geometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g.applyMatrix4(inv.clone().multiply(obj.matrixWorld));
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'color') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.color) return;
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
  const need = ['ScallopPink', 'ScallopSand', 'Turban', 'Cowrie', 'BigShell'];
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
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/shells.glb'));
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

export async function installShellsFromUrl(url) {
  if (_geos) return _geos;
  _geos = await parseGlb(bytesFromUrl(url));
  return _geos;
}

/** A fresh copy of one Blender shell geometry (callers may scale or rotate it), or null if not loaded. */
export function blenderShell(name) {
  const g = _geos?.[name];
  return g ? g.clone() : null;
}

if (isNode()) {
  try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; }
}
