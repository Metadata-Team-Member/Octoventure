// Cute blue-ringed baby octopus (src/assets/models/baby_octopus.glb, built by tools/blender/baby_octopus.py).
// Same split as seagullModel.js so Node unit tests and Vite browser bundle both work.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeToonSkinned } from './toonGlb.js';

export const BABY_OCTO_TINT = {
  BabyOctoBody: 0xE8B030, BabyOctoBelly: 0xF8E7BE, BabyOctoRing: 0x1E6BFF,
  BabyOctoRingEdge: 0x0A1C66, BabyOctoBlush: 0xF38D7A, BabyOctoEye: 0x141214,
  BabyOctoHighlight: 0xFFFFFF,
};
export const BABY_OCTO_CLIPS = ['idle'];

const SPEC = {
  tint: BABY_OCTO_TINT, part: {}, budget: {}, fallback: 0xE8B030,
  clipNames: BABY_OCTO_CLIPS,
};

let _tpl = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function makeStaticGeo(geo) {
  const g = geo.clone();
  g.deleteAttribute('skinIndex');
  g.deleteAttribute('skinWeight');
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
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/baby_octopus.glb'));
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

export async function installBabyOctopusFromUrl(url) {
  if (_tpl) return _tpl;
  _tpl = await parseGlb(bytesFromUrl(url));
  return _tpl;
}

export function babyOctopusTemplate() {
  return _tpl;
}

if (isNode()) _tpl = await parseGlb(readBytesNode());
