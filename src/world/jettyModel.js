// Modular coastal wooden estuary jetty + octopus-friendly timber slipway ramps
// (src/assets/models/jetty.glb, built by tools/blender/jetty.py).
// Browser inlines the GLB via Vite ?url import in main.js; Node reads the same bytes directly.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Authored sRGB palette matching tools/blender/jetty.py
export const JETTY_TINT = {
  WoodLight:   0xc29666,
  WoodMid:     0xa3784d,
  WoodWarm:    0x8f633d,
  WoodBeam:    0x6b4a2e,
  WoodBrace:   0x5c3d26,
  WoodPostDry: 0x755436,
  WoodPostCap: 0xccad80,
  WoodPostWet: 0x473324,
  WoodPostSub: 0x2e241c,
  RopeCollar:  0xbda370,
};

let _geos = null;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function bakeStaticGroup(root) {
  const byPart = {};
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    // Top-level object name (or own name) identifies the modular jetty piece
    let key = obj.name;
    let p = obj.parent;
    while (p && p !== root) {
      if (p.name && p.name.startsWith('Jetty')) key = p.name;
      p = p.parent;
    }
    if (!key || !key.startsWith('Jetty')) return;
    const baseKey = key.split('_')[0];
    const g0 = obj.geometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g.applyMatrix4(obj.matrixWorld);
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const matName = (obj.material?.name || '').split('.')[0];
    const hex = JETTY_TINT[matName] ?? JETTY_TINT.WoodMid;
    const col = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    (byPart[baseKey] ??= []).push(g);
  });

  const out = {};
  for (const [k, list] of Object.entries(byPart)) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (list.length > 1) for (const g of list) g.dispose();
    if (merged) {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      out[k] = merged;
    }
  }
  return out;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return bakeStaticGroup(gltf.scene);
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/jetty.glb'));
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

export async function installJettyFromUrl(url) {
  if (_geos) return _geos;
  _geos = await parseGlb(bytesFromUrl(url));
  return _geos;
}

/** Return a fresh clone of one baked jetty piece, or null if not loaded yet. */
export function getJettyGeo(name) {
  const g = _geos?.[name];
  return g ? g.clone() : null;
}

/**
 * Walkable deck & smooth timber ramp height for the main estuary jetty.
 * Returns absolute world Y when the octopus is on a ramp or the elevated open deck,
 * and null when swimming freely underneath the pier or away from it.
 */
export function jettyDeckAt(world, x, z, curY = null) {
  const j = world?.jetty;
  if (!j || j.deckY == null) return null;

  // 1. Check octopus-friendly timber slipway ramps first (smooth slope from sand/water to deck)
  if (j.ramps) {
    for (const r of j.ramps) {
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
      const dx = x - r.x, dz = z - r.z;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= r.halfW && lz >= -0.35 && lz <= r.len + 0.35) {
        const t = Math.max(0, Math.min(1, lz / r.len));
        const rampY = r.y0 + (r.y1 - r.y0) * t;
        const ground = world.heightAt(x, z);
        if (rampY >= ground - 0.12) {
          return Math.max(rampY, ground);
        }
      }
    }
  }

  // 2. Check elevated open-plank estuary jetty deck
  const dx = x - j.a.x, dz = z - j.a.z;
  const along = dx * j.dirX + dz * j.dirZ;
  const across = dx * j.perpX + dz * j.perpZ;
  if (along >= -2.15 && along <= j.len + 2.15 && Math.abs(across) <= j.halfW) {
    if (curY == null || curY >= j.deckY - 1.05 || world.heightAt(x, z) > 0.45) return j.deckY;
  }

  return null;
}

if (isNode()) _geos = await parseGlb(readBytesNode());
