// Blender modular house interior room shells (house_rooms.glb)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FLOORS = ['floor_tile', 'floor_board', 'floor_rug'];
const KINDS = ['kitchen', 'lounge', 'bedroom', 'laundry'];
const SIDES = ['north', 'south', 'east', 'west'];
const NAMES = new Set(FLOORS);
for (const k of KINDS) {
  for (const s of SIDES) {
    NAMES.add(`${k}_${s}_solid`);
    NAMES.add(`${k}_${s}_door`);
  }
}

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
    for (let i = 0; i < a.count; i++) {
      const v = a.getX(i) + a.getY(i) + a.getZ(i);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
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
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const arr = new Float32Array(col.count * 3);
    for (let i = 0; i < col.count; i++) {
      arr[i * 3] = col.getX(i);
      arr[i * 3 + 1] = col.getY(i);
      arr[i * 3 + 2] = col.getZ(i);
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
  return [...NAMES].every((n) => byName[n]) ? byName : null;
}
async function parseGlb(buffer) {
  return collect((await new GLTFLoader().parseAsync(buffer, '')).scene);
}
function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/house_rooms.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}
function bytesFromUrl(url) {
  if (typeof url === 'string' && url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out.buffer;
  }
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url, false);
  xhr.overrideMimeType('text/plain; charset=x-user-defined');
  xhr.send(null);
  const text = xhr.responseText, out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255;
  return out.buffer;
}
export async function installHouseRoomsFromUrl(url) {
  if (!_geos) _geos = await parseGlb(bytesFromUrl(url));
  return _geos;
}
export function houseRoomsReady() { return !!_geos; }
export function blenderHouseRoom(name) { const g = _geos?.[name]; return g ? g.clone() : null; }
if (isNode()) { try { _geos = await parseGlb(readBytesNode()); } catch { _geos = null; } }
