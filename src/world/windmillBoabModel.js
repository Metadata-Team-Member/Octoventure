// Outback Windmill Boab landmark (src/assets/models/windmill_boab.glb, built by tools/blender/windmill_boab.py).
// Exports separate BoabTrunk and BoabRotor geometries + hub pivot so Three.js spins the 3 giant notched
// eucalyptus leaf blades smoothly every frame. Works in both Vite browser builds and Node unit tests.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BOAB_TINT = {
  BoabBarkMain:   0xC88342,
  BoabBarkLight:  0xDC9E5B,
  BoabBarkDeep:   0x9A5D2B,
  BoabBarkShadow: 0x76431D,
  BoabHubWood:    0xA8642D,
  BoabHubCap:     0xD59553,
  LeafMain:       0x5B8E52,
  LeafLight:      0x74A865,
  LeafDark:       0x406A3A,
  LeafVein:       0xA2C488,
  LeafPatch:      0xD19D5C,
  ScrubMid:       0x527340,
  ScrubLight:     0x709356,
  ScrubDark:      0x374F2A,
  FlowerCream:    0xF5E0A3,
  FlowerOchre:    0xE8AF5E,
};

let _tpl = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function bakeNodeGeometry(rootNode) {
  const parts = [];
  const col = new THREE.Color();
  rootNode.updateMatrixWorld(true);
  const invRoot = rootNode.matrixWorld.clone().invert();

  rootNode.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    // Transform into rootNode's local space (usually identity for Blender multi-material split primitives)
    if (o !== rootNode) {
      const rel = invRoot.clone().multiply(o.matrixWorld);
      g.applyMatrix4(rel);
    }
    const matName = o.material?.name || '';
    const hex = BOAB_TINT[matName] ?? 0xC88342;
    col.setHex(hex);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    }
    parts.push(g);
  });

  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.userData.shared = true;
  return merged;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  gltf.scene.updateMatrixWorld(true);
  const trunkNode = gltf.scene.getObjectByName('BoabTrunk');
  const rotorNode = gltf.scene.getObjectByName('BoabRotor');
  if (!trunkNode || !rotorNode) throw new Error('windmill_boab.glb missing BoabTrunk or BoabRotor node');

  const trunkGeo = bakeNodeGeometry(trunkNode);
  const rotorGeo = bakeNodeGeometry(rotorNode);
  const rotorPivot = {
    position: rotorNode.position.clone(),
    quaternion: rotorNode.quaternion.clone(),
    scale: rotorNode.scale.clone(),
  };
  return { trunkGeo, rotorGeo, rotorPivot };
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/windmill_boab.glb'));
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

export async function installWindmillBoabFromUrl(url) {
  if (_tpl) return _tpl;
  _tpl = await parseGlb(bytesFromUrl(url));
  return _tpl;
}

export function windmillBoabTemplate() {
  return _tpl;
}

/** Build the Outback Windmill Boab scene group + spinning rotor mesh. */
export function createWindmillBoabMesh(mat, shadows = false) {
  if (!_tpl) return null;
  const group = new THREE.Group();
  group.name = 'WindmillBoab';

  const trunk = new THREE.Mesh(_tpl.trunkGeo, mat);
  trunk.name = 'BoabTrunk';
  trunk.castShadow = shadows;
  trunk.receiveShadow = shadows;
  group.add(trunk);

  const pivot = new THREE.Group();
  pivot.name = 'BoabRotorPivot';
  pivot.position.copy(_tpl.rotorPivot.position);
  pivot.quaternion.copy(_tpl.rotorPivot.quaternion);
  pivot.scale.copy(_tpl.rotorPivot.scale);

  const rotor = new THREE.Mesh(_tpl.rotorGeo, mat);
  rotor.name = 'BoabRotor';
  rotor.castShadow = shadows;
  pivot.add(rotor);
  group.add(pivot);

  return { group, rotor, pivot };
}

if (isNode()) _tpl = await parseGlb(readBytesNode());
