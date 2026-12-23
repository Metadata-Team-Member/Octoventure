// Mother-of-pearl pickup (src/assets/models/pearl.glb).
// The white-to-aqua gradient lives in the vertex colours. Do not paint over them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let _geo = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function keepColours(root) {
  const parts = [];
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g0 = obj.geometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    if (obj !== root) g.applyMatrix4(inv.clone().multiply(obj.matrixWorld));
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'color') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  });
  if (!parts.length) return null;
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  merged.userData.shared = true;
  return merged;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return keepColours(gltf.scene);
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/pearl.glb'));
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

export async function installPearlFromUrl(url) {
  if (_geo) return _geo;
  _geo = await parseGlb(bytesFromUrl(url));
  return _geo;
}

/** Shared pearl geometry with its vertex colours intact, or null if it has not loaded. */
export function pearlGeometry() {
  return _geo;
}

if (isNode()) _geo = await parseGlb(readBytesNode());
