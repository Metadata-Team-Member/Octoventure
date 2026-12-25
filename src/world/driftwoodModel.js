// Blender driftwood model (src/assets/models/driftwood.glb, built by tools/blender/driftwood.py).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let _geo = null;
function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}
function collect(root) {
  const parts = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);
    for (const attr of Object.keys(g.attributes)) if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  });
  if (!parts.length) return null;
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  merged.computeBoundingBox(); merged.computeBoundingSphere(); merged.userData.shared = true;
  return merged;
}
async function parseGlb(buffer) { return collect((await new GLTFLoader().parseAsync(buffer, '')).scene); }
function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs'), { dirname, join } = process.getBuiltinModule('path'), { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/driftwood.glb'));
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
export async function installDriftwoodFromUrl(url) { if (!_geo) _geo = await parseGlb(bytesFromUrl(url)); return _geo; }
export function blenderDriftwood() { return _geo ? _geo.clone() : null; }
if (isNode()) { try { _geo = await parseGlb(readBytesNode()); } catch { _geo = null; } }
