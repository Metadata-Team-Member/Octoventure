// Curved lighthouse ramp. The GLB is imported on demand so Node tests that
// only need the place maths do not have to parse a model file.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toonMat } from './toon.js';

let _cache = null;
let _loading = null;
let _base = null;
let _glow = null;

function mats() {
  if (!_base) {
    _base = toonMat({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    _base.userData.shared = true;
  }
  if (!_glow) {
    _glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    _glow.userData.shared = true;
  }
  return { base: _base, glow: _glow };
}

function bake(gltf) {
  gltf.scene.updateMatrixWorld(true);
  const sections = [];
  for (let i = 0; i < 7; i++) {
    const name = `ramp_${String(i).padStart(2, '0')}`;
    const node = gltf.scene.getObjectByName(name);
    if (!node) continue;
    const group = new THREE.Group();
    group.name = name;
    const inv = node.matrixWorld.clone().invert();
    const { base, glow } = mats();
    node.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const geo = obj.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld));
      const isGlow = (obj.name || '').includes('glow');
      const mesh = new THREE.Mesh(geo, isGlow ? glow : base);
      mesh.name = isGlow ? `${name}_glow` : name;
      mesh.castShadow = !isGlow;
      mesh.receiveShadow = !isGlow;
      geo.userData.shared = true;
      group.add(mesh);
    });
    sections.push(group);
  }
  return sections;
}

export function preloadLighthouseRamp() {
  if (_cache || _loading) return _loading || Promise.resolve(_cache);
  _loading = import('../assets/models/lighthouse_ramp.glb?url')
    .then((mod) => new GLTFLoader().loadAsync(mod.default))
    .then((gltf) => {
      _cache = bake(gltf);
      return _cache;
    })
    .catch((err) => {
      console.warn('lighthouse ramp failed to load', err);
      _loading = null;
      return null;
    });
  return _loading;
}

/** Fresh groups that share the cached geometry. Null until the file has loaded. */
export function cloneLighthouseRamp() {
  if (!_cache) return null;
  return _cache.map((src) => {
    const g = new THREE.Group();
    g.name = src.name;
    for (const m of src.children) {
      const mesh = new THREE.Mesh(m.geometry, m.material);
      mesh.name = m.name;
      mesh.castShadow = m.castShadow;
      mesh.receiveShadow = m.receiveShadow;
      g.add(mesh);
    }
    return g;
  });
}
