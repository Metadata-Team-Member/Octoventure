// =====================================================================
//  Sea Crystal Cave GLB loader & lightweight animated caustic texture.
//  Lazy-loaded on first approach (no startup cost, no real-time lights).
// =====================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toonMat } from './toon.js';
import seaCaveUrl from '../assets/models/sea_crystal_cave.glb?url';
import { GROTTO_CENTER, GROTTO_RX, GROTTO_RZ, visibleFloorAt } from './seaCaveSpots.js';

let _cache = null;
let _loading = null;
let _mats = null;

/** Procedural 256x256 tileable water-caustic texture (zero external requests, tiny memory). */
function makeCausticTexture() {
  if (typeof document === 'undefined') return null;
  const sz = 256;
  const cv = document.createElement('canvas');
  cv.width = sz;
  cv.height = sz;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, sz, sz);

  // Overlapping soft luminous water-web rings (wraps cleanly across tile edges)
  let s = 4507;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 36; i++) {
    const cx = rnd() * sz;
    const cy = rnd() * sz;
    const r = 16 + rnd() * 34;
    for (const ox of [-sz, 0, sz]) {
      for (const oy of [-sz, 0, sz]) {
        const x = cx + ox, y = cy + oy;
        if (x < -r || x > sz + r || y < -r || y > sz + r) continue;
        const grd = g.createRadialGradient(x, y, r * 0.55, x, y, r);
        grd.addColorStop(0.0, 'rgba(110, 235, 255, 0.0)');
        grd.addColorStop(0.65, 'rgba(130, 245, 255, 0.16)');
        grd.addColorStop(0.85, 'rgba(190, 252, 255, 0.34)');
        grd.addColorStop(1.0, 'rgba(110, 235, 255, 0.0)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function sharedMats() {
  if (_mats) return _mats;
  const shellMat = toonMat({
    vertexColors: true,
    roughness: 0.90,
    emissive: 0x16384d,
    emissiveIntensity: 0.62,
  });
  shellMat.userData.shared = true;
  shellMat.transparent = false;
  shellMat.opacity = 1;
  shellMat.depthWrite = true;
  shellMat.depthTest = true;
  shellMat.side = THREE.DoubleSide;

  const crystalMat = toonMat({
    vertexColors: true,
    roughness: 0.22,
    emissive: 0x3b96c8,
    emissiveIntensity: 0.72,
  });
  crystalMat.userData.shared = true;
  crystalMat.transparent = false;
  crystalMat.opacity = 1;
  crystalMat.depthWrite = true;
  crystalMat.depthTest = true;
  crystalMat.side = THREE.FrontSide;

  const lagoonMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  lagoonMat.depthTest = true;
  lagoonMat.userData.shared = true;

  const causticTex = makeCausticTexture();
  const causticMat = new THREE.MeshBasicMaterial({
    map: causticTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  causticMat.depthTest = true;
  causticMat.userData.shared = true;

  const rewardMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  rewardMat.transparent = false;
  rewardMat.opacity = 1;
  rewardMat.depthWrite = true;
  rewardMat.depthTest = true;
  rewardMat.userData.shared = true;

  _mats = { shellMat, crystalMat, lagoonMat, causticMat, causticTex, rewardMat };
  return _mats;
}

function prepareGeo(obj) {
  const g = obj.geometry.clone();
  const cAttr = g.attributes.color || g.attributes.color_0;
  if (cAttr && cAttr.itemSize === 4) {
    const rgb = new Float32Array(cAttr.count * 3);
    for (let i = 0; i < cAttr.count; i++) {
      rgb[i * 3]     = cAttr.getX(i);
      rgb[i * 3 + 1] = cAttr.getY(i);
      rgb[i * 3 + 2] = cAttr.getZ(i);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}

let _patchGeo = null;
function floorPatchGeo() {
  if (_patchGeo) return _patchGeo;
  const step = 0.5;
  const s0 = -5.5, s1 = 5.5, f0 = -10, f1 = -4;
  const ns = Math.round((s1 - s0) / step);
  const nf = Math.round((f1 - f0) / step);
  const nx = ns + 1, nz = nf + 1;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const nrm = new Float32Array(nx * nz * 3);
  const at = (ix, iz) => {
    let gs = s0 + ix * step, gf = f0 + iz * step;
    const q = Math.hypot(gs / GROTTO_RX, gf / GROTTO_RZ);
    if (q > 1) { gs /= q; gf /= q; }
    const lx = GROTTO_CENTER.x + GROTTO_CENTER.nx * gs + GROTTO_CENTER.tx * gf;
    const lz = GROTTO_CENTER.z + GROTTO_CENTER.nz * gs + GROTTO_CENTER.tz * gf;
    const y = visibleFloorAt(lx, lz) - 0.02;
    const i = (iz * nx + ix) * 3;
    pos[i] = lx; pos[i + 1] = y; pos[i + 2] = lz;
    nrm[i] = 0; nrm[i + 1] = 1; nrm[i + 2] = 0;
    col[i] = 0.22; col[i + 1] = 0.36; col[i + 2] = 0.42;
  };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) at(ix, iz);
  const idx = [];
  for (let iz = 0; iz < nf; iz++) {
    for (let ix = 0; ix < ns; ix++) {
      const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.userData.shared = true;
  _patchGeo = g;
  return g;
}

export function loadSeaCaveAsset() {
  if (_cache) return Promise.resolve(_cache);
  if (_loading) return _loading;
  _loading = new GLTFLoader().loadAsync(seaCaveUrl).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const parts = {};
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const name = obj.name || obj.parent?.name || '';
      parts[name] = {
        geo: prepareGeo(obj),
        pos: obj.position.clone(),
      };
    });
    _cache = { parts, mats: sharedMats() };
    return _cache;
  }).catch(() => null);
  return _loading;
}

export function instantiateSeaCave(asset) {
  const { parts, mats } = asset;
  const group = new THREE.Group();
  group.name = 'sea_crystal_cave_inst';

  const addPart = (name, mat, renderOrder = 0) => {
    const p = parts[name];
    if (!p) return null;
    const m = new THREE.Mesh(p.geo, mat);
    m.name = name;
    m.position.copy(p.pos);
    m.renderOrder = renderOrder;
    group.add(m);
    return m;
  };

  const shellMesh   = addPart('grotto_shell', mats.shellMat, 0);
  const crystalMesh = addPart('grotto_crystals', mats.crystalMat, 0);
  const lagoonMesh  = addPart('grotto_lagoon', mats.lagoonMat, 2);
  const causticMesh = addPart('grotto_caustics', mats.causticMat, 3);
  const rewardMesh  = addPart('grotto_reward', mats.rewardMat, 2);
  const rewardBaseY = rewardMesh ? rewardMesh.position.y : 1.7;
  const floorPatch = new THREE.Mesh(floorPatchGeo(), mats.shellMat);
  floorPatch.name = 'grotto_floor_patch';
  group.add(floorPatch);

  return {
    group,
    shellMesh,
    crystalMesh,
    lagoonMesh,
    causticMesh,
    rewardMesh,
    rewardBaseY,
    causticTex: mats.causticTex,
  };
}
