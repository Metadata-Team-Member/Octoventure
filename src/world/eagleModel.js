// Australian wedge-tailed eagle predator (src/assets/models/eagle.glb, built by tools/blender/eagle.py).
// Same split as dogModel.js: the browser inlines the file via a Vite ?url import in
// main.js (that import must not live here: node unit tests load predators.js, which
// loads this module, and node does not understand ?url). Node reads the same bytes.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeToonSkinned } from './toonGlb.js';

export const EAGLE_TINT = {
  EagleEspresso: 0x38251A,
  EagleDarkWing: 0x221712,
  EagleTawny: 0xC88A36,
  EagleGoldBeak: 0xF0B83A,
  EagleBeakTip: 0x3D2D22,
  EagleEye: 0x141212,
  EagleIris: 0xD99426,
  EagleHighlight: 0xFFFFFF,
};
export const EAGLE_CLIPS = ['idle','fly','glide'];

const SPEC = {
  tint: EAGLE_TINT, part: {}, budget: {}, fallback: 0x38251A,
  clipNames: EAGLE_CLIPS,
};

let _tpl = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const tpl = bakeToonSkinned(gltf, SPEC);
  tpl.geo.userData.shared = true;
  tpl.clipsByName = Object.fromEntries(tpl.clips.map((c) => [c.name, c]));
  return tpl;
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/eagle.glb'));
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

export async function installEagleFromUrl(url) {
  if (_tpl) return _tpl;
  _tpl = await parseGlb(bytesFromUrl(url));
  return _tpl;
}

/** Parsed template, or null when the model has not loaded (callers fall back to the procedural model). */
export function eagleTemplate() {
  return _tpl;
}

if (isNode()) _tpl = await parseGlb(readBytesNode());
