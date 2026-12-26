// =====================================================================
//  White Ewok + Cosy Mountain Cave GLB loader (Octoventure toon style).
//  Bakes each named mesh from src/assets/models/ewok_cave.glb into shared
//  vertex-colored base + emissive glow toon geometries, preserving pivot
//  origins for procedural Three.js animation.
// =====================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMat } from './toon.js';
import ewokCaveUrl from '../assets/models/ewok_cave.glb?url';

export const EWOK_CAVE_PALETTE = {
  // White Ewok
  FurWhite:     0xf5f1e8,
  FurCream:     0xe8dfd0,
  EarInner:     0xd4b29c,
  PawTan:       0xc8b49e,
  ClothTan:     0xc49a6c,
  ClothBrown:   0xa67c52,
  StitchDark:   0x5a3d24,
  EyeDark:      0x1b1410,
  EyeShine:     0xffffff,
  NoseDark:     0x2b211c,
  SmileDark:    0x3a261c,
  FangWhite:    0xfffdf9,

  // Cave & Portal
  RockMid:      0x7c7672,
  RockDark:     0x595452,
  RockLight:    0x9a938b,
  MossGreen:    0x6c9a45,
  MossLight:    0x8cb858,
  WoodMid:      0x8c5e3c,
  WoodDark:     0x5e3c24,
  WoodLight:    0xb58458,
  RopeTan:      0xd4b07a,
  BuntingCream: 0xf0dfc0,
  BuntingOchre: 0xe0a248,
  BuntingTerra: 0xc76b48,
  BuntingSage:  0x7a9e66,
  LanternGlow:  0xffe28a,
  CaveWall:     0x4f494e,
  CaveWallWarm: 0x635852,
  FloorStone:   0x706c68,
  PlinthStone:  0x8b8680,
  GoldBand:     0xf2c14e,
  PearlWhite:   0xfaf7ff,

  // Coloured Wall Gems
  GemRuby:      0xe63956,
  GemAmethyst:  0xa65ce6,
  GemEmerald:   0x2ecc71,
  GemSapphire:  0x3498f5,
  GemCitrine:   0xf7c948,
  GemTurquoise: 0x26e0d0,
};

const GLOW_MATS = new Set([
  'LanternGlow', 'EyeShine', 'PearlWhite',
  'GemRuby', 'GemAmethyst', 'GemEmerald', 'GemSapphire', 'GemCitrine', 'GemTurquoise',
]);

const PART_NAMES = [
  'ewok_body', 'ewok_head', 'ewok_arm_l', 'ewok_arm_r', 'ewok_leg_l', 'ewok_leg_r',
  'cave_portal', 'cave_tunnel', 'cave_gems', 'chest_base', 'chest_lid',
];

let _cache = null;
let _loading = null;
let _baseMat = null;
let _tunnelMat = null;
let _glowMat = null;

function sharedMats() {
  if (!_baseMat) {
    _baseMat = toonMat({ vertexColors: true, roughness: 0.88 });
    _baseMat.userData.shared = true;
  }
  if (!_tunnelMat) {
    // Warm lantern-lit ambient bounce so the walkable cave tunnel is clearly visible without PointLights
    _tunnelMat = toonMat({ vertexColors: true, roughness: 0.92, emissive: 0x4a3826, emissiveIntensity: 0.62 });
    _tunnelMat.userData.shared = true;
  }
  if (!_glowMat) {
    _glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    _glowMat.userData.shared = true;
  }
  return { baseMat: _baseMat, tunnelMat: _tunnelMat, glowMat: _glowMat };
}

function bakeNode(rootNode) {
  const baseParts = [];
  const glowParts = [];
  const col = new THREE.Color();
  const invRoot = rootNode.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4();

  rootNode.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    let g = obj.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    rel.multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(rel);
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const matName = (obj.material?.name || '').split('.')[0];
    const hex = EWOK_CAVE_PALETTE[matName] ?? 0x9a938b;
    col.setHex(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (GLOW_MATS.has(matName)) glowParts.push(g);
    else baseParts.push(g);
  });

  const mergeList = (list) => {
    if (!list.length) return null;
    const m = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (list.length > 1) for (const g of list) g.dispose();
    if (m) {
      m.computeBoundingBox();
      m.computeBoundingSphere();
      m.userData.shared = true;
    }
    return m;
  };

  return {
    pos: rootNode.position.clone(),
    base: mergeList(baseParts),
    glow: mergeList(glowParts),
  };
}

export async function loadEwokCaveAsset() {
  if (_cache) return _cache;
  if (_loading) return _loading;
  _loading = new GLTFLoader().loadAsync(ewokCaveUrl).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const parts = {};
    for (const name of PART_NAMES) {
      const node = gltf.scene.getObjectByName(name);
      if (node) parts[name] = bakeNode(node);
    }
    _cache = parts;
    return parts;
  }).catch((err) => {
    console.warn('ewok_cave.glb failed to load:', err);
    _loading = null;
    return null;
  });
  return _loading;
}

function makePartGroup(name, data, castShadow = true, useTunnelMat = false) {
  const g = new THREE.Group();
  g.name = name;
  if (!data) return g;
  g.position.copy(data.pos);
  const { baseMat, tunnelMat, glowMat } = sharedMats();
  if (data.base) {
    const m = new THREE.Mesh(data.base, useTunnelMat ? tunnelMat : baseMat);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    g.add(m);
  }
  if (data.glow) {
    const m = new THREE.Mesh(data.glow, glowMat);
    m.castShadow = false;
    m.receiveShadow = false;
    g.add(m);
  }
  return g;
}

/** Build one cave + White Ewok + hinged 20-pearl chest instance from the cached GLB. */
export function instantiateEwokCave(asset) {
  const caveGroup = new THREE.Group();
  caveGroup.name = 'ewok_cave_instance';

  const portal = makePartGroup('cave_portal', asset.cave_portal, true);
  const tunnel = makePartGroup('cave_tunnel', asset.cave_tunnel, false, true);
  const gems = makePartGroup('cave_gems', asset.cave_gems, false);
  const chestBase = makePartGroup('chest_base', asset.chest_base, true);
  const chestLid = makePartGroup('chest_lid', asset.chest_lid, true);
  caveGroup.add(portal, tunnel, gems, chestBase, chestLid);

  // White Ewok character group with clean named limb pivots
  const ewokGroup = new THREE.Group();
  ewokGroup.name = 'white_ewok';
  const body = makePartGroup('ewok_body', asset.ewok_body, true);
  const head = makePartGroup('ewok_head', asset.ewok_head, true);
  const armL = makePartGroup('ewok_arm_l', asset.ewok_arm_l, true);
  const armR = makePartGroup('ewok_arm_r', asset.ewok_arm_r, true);
  const legL = makePartGroup('ewok_leg_l', asset.ewok_leg_l, true);
  const legR = makePartGroup('ewok_leg_r', asset.ewok_leg_r, true);
  ewokGroup.add(body, head, armL, armR, legL, legR);
  caveGroup.add(ewokGroup);

  return {
    caveGroup,
    ewokGroup,
    chestLid,
    parts: {
      body, head, armL, armR, legL, legR,
      bodyY: body.position.y,
      headY: head.position.y,
      armLY: armL.position.y,
      armRY: armR.position.y,
    },
  };
}
