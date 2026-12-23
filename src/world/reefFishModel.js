// Cute tropical reef fish (src/assets/models/reef_fish.glb, built by tools/blender/reef_fish.py).
// Same split as seagullModel.js so Node unit tests and Vite browser bundle both work.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeToonSkinned } from './toonGlb.js';

export const REEF_FISH_TINT = {
  FishBody: 0xFFE38E, FishBelly: 0xFFFBEE, FishStripe: 0xF87E4E,
  FishFin: 0xFFBD3D, FishFinTip: 0x5DDAE8, FishBlush: 0xF68C80,
  FishLip: 0xF27466, FishEye: 0x141214, FishHighlight: 0xFFFFFF,
};
export const REEF_FISH_CLIPS = ['swim'];

const SPEC = {
  tint: REEF_FISH_TINT, part: {}, budget: {}, fallback: 0xFFE38E,
  clipNames: REEF_FISH_CLIPS,
};

let _tpl = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function makeStaticGeo(geo) {
  const g = geo.clone();
  g.deleteAttribute('skinIndex');
  g.deleteAttribute('skinWeight');
  const pos = g.getAttribute('position');
  const wag = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (0.20 - z) / 0.72));
    wag[i] = t * t;
  }
  g.setAttribute('aWag', new THREE.BufferAttribute(wag, 1));
  g.userData.shared = true;
  return g;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const tpl = bakeToonSkinned(gltf, SPEC);
  tpl.geo.userData.shared = true;
  tpl.staticGeo = makeStaticGeo(tpl.geo);
  tpl.clipsByName = Object.fromEntries(tpl.clips.map((c) => [c.name, c]));
  return tpl;
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/reef_fish.glb'));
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

export async function installReefFishFromUrl(url) {
  if (_tpl) return _tpl;
  _tpl = await parseGlb(bytesFromUrl(url));
  return _tpl;
}

export function reefFishTemplate() {
  return _tpl;
}

if (isNode()) _tpl = await parseGlb(readBytesNode());
