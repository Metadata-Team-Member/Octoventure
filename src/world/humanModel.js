// Blender beachgoer / person + bucket (src/assets/models/human.glb, built by tools/blender/human.py).
// Skinned soft-toon model with 5 clips (idle, walk, wade, attack, scare) + separate Bucket geometry.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeToonSkinned } from './toonGlb.js';

export const HUMAN_TINT = {
  skin: 0xd9a27b, shirt: 0x3b8ea5, short: 0x334766, hat: 0xe8c98a,
  band: 0xd96b52, hair: 0x3b2a1e, shoe: 0xedeae2, eye: 0x1a1a1e, cheek: 0xe8968a,
};
export const HUMAN_CLIPS = ['idle', 'walk', 'wade', 'attack', 'scare'];
const SPEC = { tint: HUMAN_TINT, part: {}, budget: {}, fallback: 0x3b8ea5, clipNames: HUMAN_CLIPS };

let _tpl = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function extractBucket(gltf) {
  const parts = [];
  const bTint = { bucket: 0x2f86d9, bucket_rim: 0xcfe3f6 };
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    if (!/bucket/i.test(o.name) && !/bucket/i.test(o.parent?.name || '')) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const pos = g.attributes.position, arr = new Float32Array(pos.count * 3);
    const col = new THREE.Color(bTint[o.material?.name] ?? 0x2f86d9);
    for (let i = 0; i < pos.count; i++) { arr[i*3] = col.r; arr[i*3+1] = col.g; arr[i*3+2] = col.b; }
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  });
  if (!parts.length) return null;
  const out = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  out.userData.shared = true;
  return out;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const bucketGeo = extractBucket(gltf);
  const tpl = bakeToonSkinned(gltf, SPEC);
  tpl.geo.userData.shared = true;
  tpl.bucketGeo = bucketGeo;
  tpl.clipsByName = Object.fromEntries(tpl.clips.map((c) => [c.name, c]));
  return tpl;
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs'), { dirname, join } = process.getBuiltinModule('path'), { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/human.glb'));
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

export async function installHumanFromUrl(url) { if (!_tpl) _tpl = await parseGlb(bytesFromUrl(url)); return _tpl; }
export function humanTemplate() { return _tpl; }
if (isNode()) { try { _tpl = await parseGlb(readBytesNode()); } catch { _tpl = null; } }
