// Blender daisy flower pieces (src/assets/models/flowers.glb, built by tools/blender/flowers.py).
// Keeps stem, centre and petal separate so systems/flowers.js can curl the petals when touched.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const NAME_RE = /^(stem|centre|petal)$/;
let _geos = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}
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
  const byName = {}, groups = {};
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    let name = obj.name;
    for (let p = obj; p && !NAME_RE.test(name); p = p.parent) name = p?.name || '';
    if (!NAME_RE.test(name)) return;
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);
    const col = colourAttr(g);
    if (!col) return;
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { arr[i * 3] = col.getX(i); arr[i * 3 + 1] = col.getY(i); arr[i * 3 + 2] = col.getZ(i); }
    for (const attr of Object.keys(g.attributes)) if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    (groups[name] ??= []).push(g);
  });
  for (const [name, parts] of Object.entries(groups)) {
    const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!merged) continue;
    merged.computeBoundingBox(); merged.computeBoundingSphere(); merged.userData.shared = true;
    byName[name] = merged;
  }
  return ['stem', 'centre', 'petal'].every((n) => byName[n]) ? byName : null;
}
async function parseGlb(buffer) { return collect((await new GLTFLoader().parseAsync(buffer, '')).scene); }
function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs'), { dirname, join } = process.getBuiltinModule('path'), { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/flowers.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}
function bytesFromUrl(url) {
  if (typeof url === 'string' && url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out.buffer;
  }
  const xhr = new XMLHttpRequest(); xhr.open('GET', url, false); xhr.overrideMimeType('text/plain; charset=x-user-defined'); xhr.send(null);
  const text = xhr.responseText, out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255;
  return out.buffer;
}
export async function installFlowersFromUrl(url) { if (!_geos) _geos = await parseGlb(bytesFromUrl(url)); return _geos; }
export function blenderFlowerPieces() {
  return _geos ? { stem: _geos.stem.clone(), centre: _geos.centre.clone(), petal: _geos.petal.clone() } : null;
}
if (isNode()) { try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; } }
