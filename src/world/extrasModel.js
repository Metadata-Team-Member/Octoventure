// Blender extra world props (extras_world.glb)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const NAMES = new Set(['shelf','nook_shell','nook_jetty','nook_sun','toy_raft','toy_sled','toy_swing_post','toy_swing_vine','decor_bead','decor_post','decor_disc','decor_arm','decor_visitor','open_shell','open_fish','star_pebble','npc_rug','octo_hat_ring']);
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
    for (let p = obj; p && !NAMES.has(name); p = p.parent) name = p?.name || '';
    if (!NAMES.has(name)) return;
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
  return [...NAMES].every((n) => byName[n]) ? byName : null;
}
async function parseGlb(buffer) { return collect((await new GLTFLoader().parseAsync(buffer, '')).scene); }
function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs'), { dirname, join } = process.getBuiltinModule('path'), { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/extras_world.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}
function bytesFromUrl(url) {
  if (typeof url === 'string' && url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out.buffer;
  }
  return null;
}
export async function installExtrasFromUrl(url) {
  if (_geos) return _geos;
  const buf = bytesFromUrl(url) ?? (await (await fetch(url)).arrayBuffer());
  _geos = await parseGlb(buf);
  return _geos;
}
export async function ensureExtras() {
  if (_geos) return _geos;
  if (isNode()) { try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; } }
  return _geos;
}
export function blenderExtra(name) {
  return _geos?.[name]?.clone() ?? null;
}
