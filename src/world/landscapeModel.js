// Blender-sculpted landscape tiles and mountain ranges (src/assets/models/landscape.glb,
// built by tools/blender/landscape.py).
// Provides:
//   - 90 chunked 200m x 200m land/foothill/sea tiles (land_tx_tz) + far LODs (land_lod_tx_tz)
//   - 16 sculpted alpine mountain range sectors (mtn_*) + far LODs (mtn_lod_*)
//   - Exact O(1) height sampler blenderLandscapeHeightAt(x, z) matching the rendered triangles
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TILE_SIZE = 200;
const X_MIN = -900;
const Z_MIN = -900;
const NX_TILES = 9;
const NZ_TILES = 10;

const LAND_RE = /^land_(\d+)_(\d+)$/;
const LAND_LOD_RE = /^land_lod_(\d+)_(\d+)$/;
const MTN_RE = /^mtn_([wen]\d+)$/;
const MTN_LOD_RE = /^mtn_lod_([wen]\d+)$/;

let _data = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function tileStep(tx, tz) {
  if (tx === 0 || tx === NX_TILES - 1 || tz === 0) return 10;
  if (tz >= 7) {
    if ((tz === 7 && tx >= 2 && tx <= 4) || (tz === 8 && tx === 4)) return 5;
    return 20;
  }
  return 5;
}

function prepareGeo(obj) {
  const g = obj.geometry.clone();
  obj.updateMatrixWorld(true);
  if (!obj.matrixWorld.equals(new THREE.Matrix4())) g.applyMatrix4(obj.matrixWorld);
  // Ensure color attribute is named 'color' (Float32 RGB) for Three.js vertexColors
  const cAttr = g.attributes.color || g.attributes.color_0;
  if (cAttr && cAttr.itemSize === 4) {
    const rgb = new Float32Array(cAttr.count * 3);
    for (let i = 0; i < cAttr.count; i++) {
      rgb[i * 3] = cAttr.getX(i);
      rgb[i * 3 + 1] = cAttr.getY(i);
      rgb[i * 3 + 2] = cAttr.getZ(i);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  }
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'color') g.deleteAttribute(attr);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}

function extractHeightGrid(geo, x0, z0, step, n) {
  const stride = n + 1;
  const heights = new Float32Array(stride * stride);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), pz = pos.getZ(i);
    const ix = Math.round((px - x0) / step);
    const iz = Math.round((pz - z0) / step);
    if (ix >= 0 && ix <= n && iz >= 0 && iz <= n &&
        Math.abs(px - (x0 + ix * step)) < 0.05 &&
        Math.abs(pz - (z0 + iz * step)) < 0.05) {
      heights[iz * stride + ix] = pos.getY(i);
    }
  }
  return heights;
}

function collect(root) {
  root.updateMatrixWorld(true);
  const landMap = new Map();
  const landLodMap = new Map();
  const mtnMap = new Map();
  const mtnLodMap = new Map();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const name = obj.name || obj.parent?.name || '';
    let m;
    if ((m = LAND_RE.exec(name))) {
      const tx = Number(m[1]), tz = Number(m[2]);
      const step = tileStep(tx, tz);
      const n = TILE_SIZE / step;
      const x0 = X_MIN + tx * TILE_SIZE;
      const z0 = Z_MIN + tz * TILE_SIZE;
      const geo = prepareGeo(obj);
      const heights = extractHeightGrid(geo, x0, z0, step, n);
      landMap.set(tz * NX_TILES + tx, {
        tx, tz, x0, z0, step, n, stride: n + 1,
        cx: x0 + TILE_SIZE * 0.5, cz: z0 + TILE_SIZE * 0.5,
        geo, lodGeo: null, heights,
      });
    } else if ((m = LAND_LOD_RE.exec(name))) {
      const tx = Number(m[1]), tz = Number(m[2]);
      landLodMap.set(tz * NX_TILES + tx, prepareGeo(obj));
    } else if ((m = MTN_RE.exec(name))) {
      const geo = prepareGeo(obj);
      const c = new THREE.Vector3();
      geo.boundingBox.getCenter(c);
      mtnMap.set(m[1], { name: m[1], cx: c.x, cz: c.z, geo, lodGeo: null });
    } else if ((m = MTN_LOD_RE.exec(name))) {
      mtnLodMap.set(m[1], prepareGeo(obj));
    }
  });

  if (landMap.size < NX_TILES * NZ_TILES) return null;

  const tiles = new Array(NX_TILES * NZ_TILES);
  for (const [idx, tile] of landMap.entries()) {
    tile.lodGeo = landLodMap.get(idx) || null;
    tiles[idx] = tile;
  }
  const mountains = [];
  for (const [key, sec] of mtnMap.entries()) {
    sec.lodGeo = mtnLodMap.get(key) || null;
    mountains.push(sec);
  }
  return { tiles, mountains };
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return collect(gltf.scene);
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/landscape.glb'));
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

export async function installLandscapeFromUrl(url) {
  if (_data) return _data;
  _data = await parseGlb(bytesFromUrl(url));
  return _data;
}

export function hasBlenderLandscape() {
  return !!_data;
}

export function blenderLandscapeData() {
  return _data;
}

/**
 * Exact triangle-interpolated height of the rendered Blender landscape mesh at (x, z),
 * using the same b-d diagonal triangulation as landscape.py.
 * Returns null if (x, z) is outside the 1800m x 2000m tiled land bounds.
 */
export function blenderLandscapeHeightAt(x, z) {
  if (!_data) return null;
  const rx = x - X_MIN;
  const rz = z - Z_MIN;
  if (rx < 0 || rz < 0 || rx >= NX_TILES * TILE_SIZE || rz >= NZ_TILES * TILE_SIZE) return null;
  const tx = Math.floor(rx / TILE_SIZE);
  const tz = Math.floor(rz / TILE_SIZE);
  const tile = _data.tiles[tz * NX_TILES + tx];
  if (!tile) return null;
  const fx = (x - tile.x0) / tile.step;
  const fz = (z - tile.z0) / tile.step;
  let ix = Math.floor(fx);
  let iz = Math.floor(fz);
  if (ix >= tile.n) ix = tile.n - 1;
  if (iz >= tile.n) iz = tile.n - 1;
  if (ix < 0) ix = 0;
  if (iz < 0) iz = 0;
  const u = fx - ix;
  const v = fz - iz;
  const s = tile.stride;
  const h = tile.heights;
  const a = h[iz * s + ix];
  const b = h[iz * s + ix + 1];
  const d = h[(iz + 1) * s + ix];
  if (u + v <= 1) return a + u * (b - a) + v * (d - a);
  const e = h[(iz + 1) * s + ix + 1];
  return e + (1 - u) * (d - e) + (1 - v) * (b - e);
}

if (isNode()) {
  try { _data = await parseGlb(readBytesNode()); } catch { _data = null; }
}
