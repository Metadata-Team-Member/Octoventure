// River-mouth filtration station. The node tree and vertex colours stay intact.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toonMat } from './toon.js';
import filtrationUrl from '../assets/models/filtration_unit.glb?url';
import { needleSweep } from '../systems/filtration.js';

const REQUIRED = [
  'filter_base', 'filter_housing', 'filter_rotor', 'filter_seal',
  'filter_gauge_needle', 'filter_water_stream', 'waste_canister', 'filter_site_marker',
];

const ROTOR_SPEED = 3.1;

let _template = null;
let _failed = false;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function bytesFromUrl(url) {
  if (typeof url === 'string' && url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out.buffer;
  }
  return null;
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/filtration_unit.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function prepare(scene) {
  const root = scene.getObjectByName('filtration_unit');
  if (!root) throw new Error('filtration missing root');
  for (const name of REQUIRED) {
    if (!root.getObjectByName(name)) throw new Error('filtration missing ' + name);
  }
  root.traverse((o) => { if (o.geometry) o.geometry.userData.shared = true; });
  return root;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return prepare(gltf.scene);
}

export function filtrationAssetUrl() { return filtrationUrl; }

export async function installFiltrationFromUrl(url) {
  if (_template || _failed) return _template;
  try {
    const buf = bytesFromUrl(url) ?? (await (await fetch(url)).arrayBuffer());
    _template = await parseGlb(buf);
    return _template;
  } catch {
    _failed = true;
    _template = null;
    return null;
  }
}

export async function ensureFiltration() {
  if (_template || _failed) return _template;
  if (isNode()) {
    try { _template = await parseGlb(readBytesNode()); } catch { _template = null; _failed = true; }
  }
  return _template;
}

export function filtrationReady() { return !!_template; }

/**
 * One station in the scene. Geometry stays shared. A failed load returns null
 * and the river bank stays empty.
 */
export function createFiltration(scene) {
  if (!_template || !scene) return null;
  const group = _template.clone(true);
  group.name = 'filtration_unit';
  const shared = toonMat({ vertexColors: true, side: THREE.DoubleSide });
  shared.name = 'FactoryToon';
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.material = shared;
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = true;
  });
  scene.add(group);

  const node = (name) => group.getObjectByName(name) || null;
  const housing = node('filter_housing');
  const rotor = node('filter_rotor');
  const seal = node('filter_seal');
  const needle = node('filter_gauge_needle');
  const stream = node('filter_water_stream');
  const canister = node('waste_canister');
  const base = node('filter_base');
  const needleZ = needle ? needle.rotation.z : 0;
  const rotorZ = rotor ? rotor.rotation.z : 0;
  const streamY = stream ? stream.position.y : 0;
  let spin = 0;
  let pop = 1;
  let time = 0;

  function scaleParts(s) {
    const k = s;
    if (housing) housing.scale.setScalar(k);
    if (rotor) rotor.scale.setScalar(k);
    if (seal) seal.scale.setScalar(k);
  }

  function apply(state, dt, reduced) {
    const built = !!state?.built;
    const packaged = !!(built && state?.wastePackaged);
    const progress = built ? (state.progress || 0) : 0;
    const step = typeof dt === 'number' && dt > 0 ? dt : 0;
    time += step;
    if (base) base.visible = true;
    if (housing) housing.visible = built;
    if (rotor) rotor.visible = built;
    if (seal) seal.visible = built;
    if (stream) stream.visible = built;
    if (canister) canister.visible = packaged;
    if (needle) {
      needle.visible = true;
      needle.rotation.z = needleZ + needleSweep(progress);
    }
    if (!built) {
      pop = 1;
      scaleParts(1);
    } else if (reduced) {
      pop = 1;
      scaleParts(1);
    } else {
      pop = Math.min(1, pop + step / 0.5);
      scaleParts(0.6 + 0.4 * pop);
    }
    if (built && !reduced) spin += step * ROTOR_SPEED;
    if (rotor) rotor.rotation.z = rotorZ + (built ? spin : 0);
    if (stream) {
      const bob = built && !reduced ? Math.sin(time * 2.2) * 0.02 : 0;
      stream.position.y = streamY + bob;
    }
  }

  return {
    group,
    place(x, y, z, yaw) {
      group.position.set(x, y, z);
      group.rotation.set(0, yaw || 0, 0);
    },
    beginPop() { pop = 0; scaleParts(0.6); },
    apply,
    needleDelta() { return needle ? needle.rotation.z - needleZ : 0; },
    rotorDelta() { return rotor ? rotor.rotation.z - rotorZ : 0; },
    visible(name) {
      const n = node(name);
      return !!(n && n.visible);
    },
    dispose() {
      scene.remove(group);
      shared.dispose();
    },
  };
}
