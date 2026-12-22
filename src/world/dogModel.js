// Coastal beach dog predator (src/assets/models/dog.glb, built by tools/blender/dog.py).
// Same split as seagullModel.js: the browser inlines the file via a Vite ?url import in
// main.js (that import must not live here: node unit tests load predators.js, which
// loads this module, and node does not understand ?url). Node reads the same bytes.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeToonSkinned } from './toonGlb.js';

// Authored sRGB from tools/blender/dog.py — not the linearised glTF colours.
export const DOG_TINT = {
  DogGold: 0xE09B43, DogCaramel: 0x9C5B29, DogCream: 0xF9EBCC, DogNose: 0x1E1816,
  DogTongue: 0xF27A8A, DogBandana: 0x209CAE, DogEye: 0x151212, DogIris: 0x4D2C16,
  DogHighlight: 0xFFFFFF,
};
export const DOG_CLIPS = ['idle', 'walk', 'run', 'sniff'];

const SPEC = {
  tint: DOG_TINT, part: {}, budget: {}, fallback: 0xE09B43,
  clipNames: DOG_CLIPS,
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
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/dog.glb'));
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

export async function installDogFromUrl(url) {
  if (_tpl) return _tpl;
  _tpl = await parseGlb(bytesFromUrl(url));
  return _tpl;
}

/** Parsed template, or null when the model has not loaded (callers fall back to the procedural dog). */
export function dogTemplate() {
  return _tpl;
}

if (isNode()) _tpl = await parseGlb(readBytesNode());
