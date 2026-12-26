// Outback Windmill Boab landmark (src/assets/models/windmill_boab.glb, built by tools/blender/windmill_boab.py).
// Exports separate BoabTrunk and BoabRotor geometries + hub pivot so Three.js spins the 3 giant notched
// eucalyptus leaf blades smoothly every frame. Works in both Vite browser builds and Node unit tests.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addPatch } from './toon.js';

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
    const n = g.attributes.position.count;
    // Preserve baked bark vertex colours from windmill_boab.glb when present and varied;
    // otherwise fall back to the flat palette tint for non-bark meshes (rotor/leaves).
    let srcCol = null;
    for (const k of Object.keys(g.attributes)) {
      if (!k.startsWith('color')) continue;
      const a = g.attributes[k];
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < a.count; i++) { const v = a.getX(i) + a.getY(i) + a.getZ(i); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > 0.005 || hi < 2.98) { srcCol = a; break; }
    }
    const colors = new Float32Array(n * 3);
    if (srcCol) {
      for (let i = 0; i < n; i++) {
        colors[i * 3] = srcCol.getX(i);
        colors[i * 3 + 1] = srcCol.getY(i);
        colors[i * 3 + 2] = srcCol.getZ(i);
      }
    } else {
      const matName = o.material?.name || '';
      const hex = BOAB_TINT[matName] ?? 0xC88342;
      col.setHex(hex);
      for (let i = 0; i < n; i++) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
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


// Gentle breeze on the small upper branch and its leaves. Weight is 0 where the branch joins the
// trunk and grows toward the tip, and only on the +X upper side, so the trunk, hub bough and roots stay still.
export const boabSwayU = { value: 0 };

function addBranchSway(geo) {
  const pos = geo.attributes.position;
  const w = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (y < 7.4 || x < 0.9) { w[i] = 0; continue; }
    const t = Math.min(1, Math.max(0, (x - 0.9) / 5.2));
    w[i] = t * t * (3 - 2 * t);
  }
  geo.setAttribute('aBoabSway', new THREE.BufferAttribute(w, 1));
}

function branchSwayMat(mat) {
  const m = mat.clone();
  m._patches = [...(mat._patches || [])];
  addPatch(m, 'boabBranchSway', (sh) => {
    sh.uniforms.uBoabSway = boabSwayU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBoabSway;\nattribute float aBoabSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float bw = aBoabSway;
          float bt = uBoabSway;
          transformed.y += sin(bt * 1.35 + position.x * 0.55) * bw * 0.10;
          transformed.z += sin(bt * 0.95 + position.x * 0.4 + 1.3) * bw * 0.07;
          transformed.x += sin(bt * 1.1 + 0.6) * bw * 0.025;
        }`);
  });
  return m;
}

/** Build the Outback Windmill Boab scene group + spinning rotor mesh. */
export function createWindmillBoabMesh(mat, shadows = false) {
  if (!_tpl) return null;
  const group = new THREE.Group();
  group.name = 'WindmillBoab';

  if (!_tpl.trunkGeo.attributes.aBoabSway) addBranchSway(_tpl.trunkGeo);
  const trunk = new THREE.Mesh(_tpl.trunkGeo, branchSwayMat(mat));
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
