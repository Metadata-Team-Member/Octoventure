// Exports canonical WorldData(45) terrain grids and metadata for tools/blender/landscape.py.
// Run: node tools/blender/export_world_heights.mjs /tmp/octo_heightfield
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { CONFIG, TERRAIN } from '../../src/config.js';
import { WorldData } from '../../src/world/worldData.js';
import { BIOMES } from '../../src/world/biomes.js';
import { EDGE, ROCK, HAVEN, ISLETS } from '../../src/world/bands.js';
import { clamp, smoothstep as ss } from '../../src/util/rng.js';
import * as P from '../../src/world/placement.js';

const outDir = process.argv[2] || '/tmp/octo_heightfield';
fs.mkdirSync(outDir, { recursive: true });

// Ensure we compute from the analytic WorldData(45), ignoring any previously baked landscape.glb
process.env.OCTO_NO_BAKED_LANDSCAPE = '1';
const w = new WorldData(CONFIG.worldSeed);

const TILE = 200;
const X_MIN = -900, Z_MIN = -900;
const NX_TILES = 9, NZ_TILES = 10; // x in [-900, 900], z in [-900, 1100]

const TYPE_NAMES = Object.keys(TERRAIN);
const TYPE_IDX = Object.fromEntries(TYPE_NAMES.map((k, i) => [k, i]));
const BIOME_IDX = Object.fromEntries(BIOMES.map((k, i) => [k, i]));

const tcol = {};
for (const k of TYPE_NAMES) tcol[k] = new THREE.Color(TERRAIN[k].color);
const bedC = new THREE.Color(0x1c5c70);
const lipC = new THREE.Color(0xe7cb8c);
const tmpC = new THREE.Color();

// Step size per tile: 5m on playable land + Coralhaven, 10m on foothills, 20m on open sea
function tileStep(tx, tz) {
  if (tx === 0 || tx === NX_TILES - 1 || tz === 0) return 10;
  if (tz >= 7) {
    // Coastal headland (tx=2,3, tz=7) & Coralhaven (tx=4, tz=7,8) stay at 5m
    if ((tz === 7 && tx >= 2 && tx <= 4) || (tz === 8 && tx === 4)) return 5;
    return 20;
  }
  return 5;
}

// Build a global 5m height cache so we can verify/nudge any single 5m puddle dip clip before exporting
const G5_CELL = 5;
const G5_NX = (1800 / G5_CELL) + 1; // 361
const G5_NZ = (2000 / G5_CELL) + 1; // 401
const h5 = new Float32Array(G5_NX * G5_NZ);
for (let iz = 0; iz < G5_NZ; iz++) {
  const z = Z_MIN + iz * G5_CELL;
  for (let ix = 0; ix < G5_NX; ix++) {
    const x = X_MIN + ix * G5_CELL;
    h5[iz * G5_NX + ix] = w.rawHeightAt(x, z);
  }
}

function sampleH5(x, z) {
  const fx = clamp((x - X_MIN) / G5_CELL, 0, G5_NX - 1.0001);
  const fz = clamp((z - Z_MIN) / G5_CELL, 0, G5_NZ - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const a = h5[iz * G5_NX + ix];
  const b = h5[iz * G5_NX + ix + 1];
  const d = h5[(iz + 1) * G5_NX + ix];
  if (u + v <= 1) return a + u * (b - a) + v * (d - a);
  const e = h5[(iz + 1) * G5_NX + ix + 1];
  return e + (1 - u) * (d - e) + (1 - v) * (b - e);
}

// Gently relieve any 5m vertex that causes a rim clip on a carved still-water basin
const DIP_KINDS = new Set(['puddle', 'dam', 'pond', 'tidepool', 'drip', 'aircon', 'trough']);
{
  const origH = w.heightAt.bind(w);
  w.heightAt = sampleH5;
  const waterItems = P.waterDiscs(w);
  let fixed = 0;
  for (const wd of waterItems) {
    const q = wd.q;
    if (!DIP_KINDS.has(q.kind) || !q.carve) continue;
    const plane = (dx, dz) => wd.y0 + wd.gx * dx + wd.gz * dz;
    let clip = -1e9;
    for (let k = 0; k < 36; k++) {
      const a = (k + 0.37) / 36 * Math.PI * 2;
      const dx = Math.cos(a) * wd.r, dz = Math.sin(a) * wd.r;
      clip = Math.max(clip, sampleH5(q.x + dx, q.z + dz) - plane(dx, dz));
    }
    if (clip > q.depth + 0.09) {
      // Lower 5m vertices inside the puddle rim slightly toward the basin level
      const reach = wd.r + G5_CELL * 0.85;
      const ix0 = Math.max(0, Math.floor((q.x - reach - X_MIN) / G5_CELL));
      const ix1 = Math.min(G5_NX - 1, Math.ceil((q.x + reach - X_MIN) / G5_CELL));
      const iz0 = Math.max(0, Math.floor((q.z - reach - Z_MIN) / G5_CELL));
      const iz1 = Math.min(G5_NZ - 1, Math.ceil((q.z + reach - Z_MIN) / G5_CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const vx = X_MIN + ix * G5_CELL, vz = Z_MIN + iz * G5_CELL;
          const dist = Math.hypot(vx - q.x, vz - q.z);
          if (dist < reach) {
            const target = wd.y0 + q.depth * (dist <= wd.r ? 0.25 : 0.65);
            if (h5[iz * G5_NX + ix] > target) {
              h5[iz * G5_NX + ix] = target;
            }
          }
        }
      }
      fixed++;
    }
  }
  w.heightAt = origH;
  console.log(`Relieved ${fixed} clipped 5m water rim(s)`);
}

// Compute sculptMask (0 = keep exact height for gameplay pads/roads/water/caves/Coralhaven, 255 = allow Blender micro-sculpt)
function sculptMaskAt(x, z) {
  // Never sculpt over roads
  if (w.isRoad(x, z, 3.0)) return 0;
  // Never sculpt near carved water or puddles/creek
  const carves = w.carveHash.at(x, z);
  for (let i = 0; i < carves.length; i++) {
    const c = carves[i];
    if (Math.hypot(x - c.x, z - c.z) < c.r * 2.4 + 3.0) return 0;
  }
  // Never sculpt over house pads or Ewok cave trenches
  const pads = w.padHash.at(x, z);
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (Math.abs(x - p.x) < p.hx + p.blend + 3.0 && z > p.z0 - p.blend - 3.0 && z < p.z1 + p.blend + 3.0) return 0;
  }
  // Keep Coralhaven floor & plot level
  if (Math.hypot(x - HAVEN.x, z - HAVEN.z) < HAVEN.rimR + 6) return 0;
  // Keep shore waterline smooth for tide shader
  if (Math.abs(w.tAt(x, z) - 1.0) < 0.03) return 0;
  // Keep Ewok cave approaches clean
  for (const c of w.ewokCaves) {
    if (Math.hypot(x - c.x, z - c.z) < 22) return 0;
  }
  // Keep river headwaters smooth
  if (w.creekMelt && Math.hypot(x - w.creekMelt.x, z - w.creekMelt.z) < 18) return 0;
  return 255;
}

const tiles = [];
for (let tz = 0; tz < NZ_TILES; tz++) {
  for (let tx = 0; tx < NX_TILES; tx++) {
    const step = tileStep(tx, tz);
    const n = TILE / step;
    const stride = n + 1;
    const x0 = X_MIN + tx * TILE;
    const z0 = Z_MIN + tz * TILE;
    const count = stride * stride;

    const heights = new Float32Array(count);
    const colors = new Uint8Array(count * 3);
    const masks = new Uint8Array(count);
    const biomes = new Uint8Array(count);
    const types = new Uint8Array(count);

    for (let iz = 0; iz <= n; iz++) {
      const z = z0 + iz * step;
      const giz = Math.round((z - Z_MIN) / G5_CELL);
      for (let ix = 0; ix <= n; ix++) {
        const x = x0 + ix * step;
        const gix = Math.round((x - X_MIN) / G5_CELL);
        const idx = iz * stride + ix;

        const hh = h5[giz * G5_NX + gix];
        heights[idx] = hh;

        const type = w.typeAt(x, z);
        tmpC.copy(tcol[type] ?? tcol.grass);
        const v = 0.9 + 0.2 * w.n.noise2(x * 0.35, z * 0.35) + 0.06 * w.n.noise2(x * 0.05 + 3, z * 0.05);
        tmpC.multiplyScalar(v);
        if (type === 'pasture' || type === 'plough' || type === 'lawn' || type === 'grass') {
          const mix = 0.5 + 0.5 * w.n.fbm(x * 0.012 + 2, z * 0.012 - 3, 2);
          const mate = type === 'plough' || type === 'grass' ? tcol.pasture : tcol.plough;
          tmpC.lerp(mate, mix * 0.16);
        }
        for (const q of w.waterHash.at(x, z)) {
          if (q.kind === 'sprinkler' && Math.hypot(x - q.x, z - q.z) < q.r) tmpC.multiplyScalar(0.8);
        }
        if (w.creekDist(x, z) < 20 && hh > -1.2 && w.tAt(x, z) < 1.05) {
          const span = w.creekSpan(x, z);
          if (span) {
            const edge = span.r * 0.92;
            if (span.d < edge) tmpC.lerp(bedC, 0.7);
            else if (span.d < span.r + 1.2) {
              const k = 1 - (span.d - edge) / (span.r + 1.2 - edge);
              tmpC.lerp(lipC, clamp(k, 0, 1) * 0.8);
            }
          }
        }
        // Convert linear THREE.Color to sRGB uint8
        const srgb = tmpC.clone().convertLinearToSRGB();
        colors[idx * 3] = Math.round(clamp(srgb.r, 0, 1) * 255);
        colors[idx * 3 + 1] = Math.round(clamp(srgb.g, 0, 1) * 255);
        colors[idx * 3 + 2] = Math.round(clamp(srgb.b, 0, 1) * 255);

        masks[idx] = sculptMaskAt(x, z);
        biomes[idx] = BIOME_IDX[w.biomeAt(x, z)] ?? 0;
        types[idx] = TYPE_IDX[type] ?? 0;
      }
    }

    const base = `tile_${tx}_${tz}`;
    fs.writeFileSync(path.join(outDir, base + '.h.f32'), Buffer.from(heights.buffer));
    fs.writeFileSync(path.join(outDir, base + '.c.u8'), Buffer.from(colors.buffer));
    fs.writeFileSync(path.join(outDir, base + '.m.u8'), Buffer.from(masks.buffer));
    fs.writeFileSync(path.join(outDir, base + '.b.u8'), Buffer.from(biomes.buffer));
    fs.writeFileSync(path.join(outDir, base + '.t.u8'), Buffer.from(types.buffer));

    tiles.push({ tx, tz, x0, z0, step, n });
  }
}

const meta = {
  tileSize: TILE,
  xMin: X_MIN,
  zMin: Z_MIN,
  nxTiles: NX_TILES,
  nzTiles: NZ_TILES,
  edge: EDGE,
  rock: ROCK,
  haven: HAVEN,
  islets: ISLETS,
  creekMelt: w.creekMelt,
  ewokCaves: w.ewokCaves.map((c) => ({ id: c.id, side: c.side, x: c.x, z: c.z, dirX: c.dirX, floorY: c.floorY })),
  typeNames: TYPE_NAMES,
  biomeNames: BIOMES,
  tiles,
};
fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
console.log(`Exported ${tiles.length} tiles + meta.json to ${outDir}`);
