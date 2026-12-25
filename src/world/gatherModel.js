// Blender gatherable pickup models (src/assets/models/gather.glb, built by tools/blender/gather.py).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const GATHER_GLB_KINDS = ['shrimp','snail','mussel','kelp','lettuce','sponge','coral','shellhalf','pebble','moss','coconut','cap','jar','urchin','worm','spawn','propagule','ochre','fungi','anemone'];
const NAME_SET = new Set(GATHER_GLB_KINDS);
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
    for (let p = obj; p && !NAME_SET.has(name); p = p.parent) name = p?.name || '';
    if (!NAME_SET.has(name)) return;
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
  return GATHER_GLB_KINDS.every((n) => byName[n]) ? byName : null;
}
async function parseGlb(buffer) { return collect((await new GLTFLoader().parseAsync(buffer, '')).scene); }
function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs'), { dirname, join } = process.getBuiltinModule('path'), { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/gather.glb'));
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
export async function installGatherFromUrl(url) { if (!_geos) _geos = await parseGlb(bytesFromUrl(url)); return _geos; }
export function blenderGather(kind) { const g = _geos?.[kind]; return g ? g.clone() : null; }
if (isNode()) { try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; } }
