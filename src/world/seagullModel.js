// Silver gull predator (src/assets/models/seagull.glb, built by tools/blender/seagull.py).
// Same split as crabModel.js: the browser inlines the file via a Vite ?url import in
// main.js (that import must not live here: node unit tests load predators.js, which
// loads this module, and node does not understand ?url). Node reads the same bytes.
// Every primitive is baked into one skinned mesh with vertex colours, so a gull is
// one draw call plus its skinned outline.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeToonSkinned } from './toonGlb.js';

// Authored sRGB from tools/blender/seagull.py — not the linearised glTF colours.
export const GULL_TINT = {
  GullWhite: 0xFFFFFC, GullSilver: 0xB9C3CC, GullSilverDark: 0x9CA8B3, GullBlack: 0x1B1D22,
  GullOrange: 0xF25A1E, GullEye: 0x141212, GullEyeRing: 0xF3C9A8, GullHighlight: 0xFFFFFF,
};
export const GULL_CLIPS = ['idle', 'walk', 'fly', 'glide', 'swoop'];

const SPEC = {
  tint: GULL_TINT, part: {}, budget: {}, fallback: 0xFFFFFC,
  clipNames: GULL_CLIPS,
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
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/seagull.glb'));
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

export async function installSeagullFromUrl(url) {
  if (_tpl) return _tpl;
  _tpl = await parseGlb(bytesFromUrl(url));
  return _tpl;
}

/** Parsed template, or null when the model has not loaded (callers fall back to the old procedural gull). */
export function seagullTemplate() {
  return _tpl;
}

if (isNode()) _tpl = await parseGlb(readBytesNode());
