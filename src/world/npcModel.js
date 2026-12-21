// Biome octopus NPCs (src/assets/models/npc_*.glb). Same split as octopusModel.js:
// the browser passes bytes in via installNpcModelFromUrl (the `?url` import lives
// in entities/npcs.js). Node reads the files itself. No Vite import in this module.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assignToonMaterials } from './toonGlb.js';

export const NPC_HEX = {
  sea: { body: 0x1B9AAA, belly: 0xD8F3EE, accent: 0xFF6B6B, trim: 0xF4C95D, propA: 0xFF7B89, propB: 0xF9F6EE, propC: 0x2B585A, eye: 0x1A1A1A, highlight: 0xFFFFFF },
  shore: { body: 0xF05D5E, belly: 0xF7E7CE, accent: 0xFFD166, trim: 0x1D3557, propA: 0x1D3557, propB: 0xFFD166, propC: 0xE63946, eye: 0x1A1A1A, highlight: 0xFFFFFF },
  town: { body: 0x3D5A80, belly: 0xF4EDE0, accent: 0xE0FBFC, trim: 0xC84B31, propA: 0xE9C46A, propB: 0xC84B31, propC: 0xB8C4CC, eye: 0x1A1A1A, highlight: 0xFFFFFF },
  bush: { body: 0x2D6A4F, belly: 0xD8F3DC, accent: 0xF9C74F, trim: 0x6F4E37, propA: 0x7F5539, propB: 0xF9C74F, propC: 0x52B788, eye: 0x1A1A1A, highlight: 0xFFFFFF },
  outback: { body: 0xB84A1E, belly: 0xF5DEC4, accent: 0x2EC4B6, trim: 0xD4A338, propA: 0x5C3A21, propB: 0x2EC4B6, propC: 0xD4A338, eye: 0x1A1A1A, highlight: 0xFFFFFF },
  waste: { body: 0x5A3E85, belly: 0xE6DDF5, accent: 0xFFE156, trim: 0x44E5A3, propA: 0x2B2D42, propB: 0x44E5A3, propC: 0xFFE156, eye: 0x1A1A1A, highlight: 0xFFFFFF },
};

export const NPC_FILE = {
  sea: 'npc_ocean.glb',
  shore: 'npc_shore.glb',
  town: 'npc_town.glb',
  bush: 'npc_bush.glb',
  outback: 'npc_outback.glb',
  waste: 'npc_waste.glb',
};

export const NPC_DEFS = Object.keys(NPC_FILE).map((id) => ({ id, file: NPC_FILE[id], hex: NPC_HEX[id] }));

const _tpl = {};

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

async function parseGlb(buffer, hex) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return assignToonMaterials(gltf, hex, hex.body);
}

function readBytesNode(file) {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models', file));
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

export async function installNpcModelFromUrl(id, url) {
  if (_tpl[id]) return _tpl[id];
  const hex = NPC_HEX[id];
  if (!hex) throw new Error('unknown npc');
  _tpl[id] = await parseGlb(bytesFromUrl(url), hex);
  return _tpl[id];
}

export function npcTemplate(id) {
  const t = _tpl[id];
  if (!t) throw new Error('npc glb is not ready');
  return t;
}

if (isNode()) {
  for (const d of NPC_DEFS) _tpl[d.id] = await parseGlb(readBytesNode(d.file), d.hex);
}
