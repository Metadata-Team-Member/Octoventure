// Secret mountain entrance and the volcanic cavern. Vertex colours stay intact.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toonMat } from './toon.js';
import entranceUrl from '../assets/models/lava_entrance.glb?url';
import cavernUrl from '../assets/models/lava_cavern.glb?url';

const ENTRANCE_NODES = ['entrance_body', 'entrance_glow_rune', 'entrance_threshold'];
const CAVERN_NODES = [
  'cavern_exit_arch', 'cavern_path_and_walls', 'cavern_crystals_and_lanterns', 'cavern_ceiling',
  'lava_surface', 'lava_bubbles', 'lava_drop_canister', 'lava_drop_puff',
  'cavern_spawn', 'lava_drop_point', 'lava_pit_center',
];

let _entrance = null;
let _cavern = null;
let _entranceFailed = false;
let _cavernFailed = false;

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

function readBytesNode(file) {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/' + file));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function paint(group) {
  const shared = toonMat({ vertexColors: true, side: THREE.DoubleSide });
  shared.name = 'FactoryToon';
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.material = shared;
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = true;
  });
  return shared;
}

async function parseGlb(buffer, rootName, required) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const root = gltf.scene.getObjectByName(rootName) || gltf.scene;
  for (const name of required) {
    if (!root.getObjectByName(name)) throw new Error('lava missing ' + name);
  }
  root.traverse((o) => { if (o.geometry) o.geometry.userData.shared = true; });
  return root;
}

export function lavaEntranceAssetUrl() { return entranceUrl; }
export function lavaCavernAssetUrl() { return cavernUrl; }

export async function installLavaEntranceFromUrl(url) {
  if (_entrance || _entranceFailed) return _entrance;
  try {
    const buf = bytesFromUrl(url) ?? (await (await fetch(url)).arrayBuffer());
    _entrance = await parseGlb(buf, 'lava_entrance', ENTRANCE_NODES);
    return _entrance;
  } catch {
    _entranceFailed = true;
    _entrance = null;
    return null;
  }
}

export async function installLavaCavernFromUrl(url) {
  if (_cavern || _cavernFailed) return _cavern;
  try {
    const buf = bytesFromUrl(url) ?? (await (await fetch(url)).arrayBuffer());
    _cavern = await parseGlb(buf, 'lava_cavern', CAVERN_NODES);
    return _cavern;
  } catch {
    _cavernFailed = true;
    _cavern = null;
    return null;
  }
}

export function createLavaEntrance(scene) {
  if (!_entrance || !scene) return null;
  const group = _entrance.clone(true);
  group.name = 'lava_entrance';
  const shared = paint(group);
  scene.add(group);
  const rune = group.getObjectByName('entrance_glow_rune');
  const runeScale = rune ? rune.scale.x : 1;
  let time = 0;
  return {
    group,
    place(x, y, z, yaw) {
      group.position.set(x, y, z);
      group.rotation.set(0, yaw || 0, 0);
    },
    apply(state, dt, reduced) {
      const show = !!state?.revealed;
      if (rune) rune.visible = show;
      time += dt > 0 ? dt : 0;
      if (rune) {
        const pulse = show && !reduced ? 1 + 0.04 * Math.sin(time * 2.4) : 1;
        rune.scale.setScalar(runeScale * pulse);
      }
    },
    visible(name) {
      const n = group.getObjectByName(name);
      return !!(n && n.visible);
    },
    dispose() {
      scene.remove(group);
      shared.dispose();
    },
  };
}

export function createLavaCavern(scene) {
  if (!_cavern || !scene) return null;
  const group = _cavern.clone(true);
  group.name = 'lava_cavern';
  const shared = paint(group);
  scene.add(group);
  group.visible = false;
  const node = (name) => group.getObjectByName(name) || null;
  const ceiling = node('cavern_ceiling');
  const surface = node('lava_surface');
  const bubbles = node('lava_bubbles');
  const canister = node('lava_drop_canister');
  const puff = node('lava_drop_puff');
  if (ceiling) ceiling.visible = false;
  if (canister) canister.visible = false;
  if (puff) puff.visible = false;
  const surfaceY = surface ? surface.position.y : -1.5;
  const bubbleY = bubbles ? bubbles.position.y : -1.5;
  const canRest = canister ? canister.position.clone() : new THREE.Vector3(0, 0.95, -47.5);
  const puffRest = puff ? puff.position.clone() : new THREE.Vector3(0, -1.1, -55);
  let time = 0;
  let drop = null;

  function placeDrop(u) {
    if (!canister) return;
    const z = -47.5 + (-55 - -47.5) * u;
    const y = (0.95 + (-1.8 - 0.95) * u) + 12.1 * u * (1 - u);
    canister.position.set(0, y, z);
    canister.rotation.x = u * Math.PI * 1.6;
    canister.visible = u < 1;
  }

  function beginDrop() {
    drop = { t: 0, puff: -1 };
    if (canister) {
      canister.visible = true;
      canister.position.copy(canRest);
      canister.rotation.x = 0;
      canister.scale.setScalar(1);
    }
    if (puff) {
      puff.visible = false;
      puff.position.copy(puffRest);
      puff.scale.setScalar(0.35);
    }
  }

  function finishDrop() {
    drop = null;
    if (canister) canister.visible = false;
    if (puff) puff.visible = false;
  }

  function apply(state, dt, reduced) {
    const step = typeof dt === 'number' && dt > 0 ? dt : 0;
    time += reduced ? 0 : step;
    if (surface && !reduced) {
      surface.position.y = surfaceY + 0.06 * Math.sin(time * 1.4);
      surface.rotation.y += step * 0.08;
    } else if (surface) {
      surface.position.y = surfaceY;
    }
    if (bubbles && !reduced) {
      bubbles.position.y = bubbleY + 0.10 * Math.sin(time * 2.1 + 0.8);
      const sy = 1 + 0.18 * Math.sin(time * 2.4);
      bubbles.scale.set(1, sy, 1);
    } else if (bubbles) {
      bubbles.position.y = bubbleY;
      bubbles.scale.set(1, 1, 1);
    }
    if (!drop) {
      if (canister) canister.visible = false;
      if (puff) puff.visible = false;
      return;
    }
    if (reduced) {
      finishDrop();
      return;
    }
    drop.t += step;
    if (drop.puff < 0) {
      const u = Math.min(1, drop.t / 0.9);
      placeDrop(u);
      if (u >= 1) {
        drop.puff = 0;
        if (canister) canister.visible = false;
        if (puff) {
          puff.visible = true;
          puff.position.copy(puffRest);
          puff.scale.setScalar(0.35);
        }
      }
    } else {
      drop.puff += step;
      const u = Math.min(1, drop.puff / 0.65);
      if (puff) {
        puff.visible = u < 1;
        puff.position.y = puffRest.y + 1.2 * u;
        const s = 0.35 + (1.65 - 0.35) * u;
        puff.scale.setScalar(s);
      }
      if (u >= 1) finishDrop();
    }
  }

  return {
    group,
    beginDrop,
    dropping() { return !!drop; },
    apply,
    visible(name) {
      const n = node(name);
      return !!(n && n.visible);
    },
    nodeY(name) {
      const n = node(name);
      return n ? n.position.y : null;
    },
    dispose() {
      scene.remove(group);
      shared.dispose();
    },
  };
}
