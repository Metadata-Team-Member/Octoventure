// Axis-aligned boxes and walkable floors for the factory interior.
// Copied from the interior notes. The two "under the catwalk" boxes are left out
// so the octopus can walk beneath the decks. The basin rim is a low step, not a wall.
import { inBasinRim, inCleanBasin } from '../systems/factoryInterior.js';

const LINES = [
  'hub_south_wall -9.4 -2.4 0 8.6 9 9.4',
  'hub_south_wall -2.4 2.4 5.2 8.6 9 9.4',
  'hub_south_wall 2.4 9.4 0 8.6 9 9.4',
  'hub_north_wall -9.4 -7.8 0 8.6 -9.4 -9',
  'hub_north_wall -7.8 -3.2 4.8 8.6 -9.4 -9',
  'hub_north_wall -3.2 9.4 0 8.6 -9.4 -9',
  'hub_west_wall -9.4 -9 0 8.6 -9 -2.3',
  'hub_west_wall -9.4 -9 4.8 8.6 -2.3 2.3',
  'hub_west_wall -9.4 -9 0 8.6 2.3 9',
  'hub_east_wall 9 9.4 0 8.6 -9 -2.3',
  'hub_east_wall 9 9.4 4.8 8.6 -2.3 2.3',
  'hub_east_wall 9 9.4 0 8.6 2.3 9',
  'hub_pump -6.5 -2.7 0 3.7 -3.1 0.75',
  'hub_crates_sw -8.5 -7.1 0 1.9 6.9 8.3',
  'hub_barrel_se 7.3 8.3 0 1.27 7.1 8.1',
  'hub_barrel_ne 7.2 8.2 0 1.27 -8.3 -7.3',
  'hub_crate_nw -8.5 -7.3 0 1 -8.4 -7.2',
  'wing1_west_wall -26.4 -26 0 8.6 -6.4 6.4',
  'wing1_north_wall -26.4 -9.4 0 8.6 6 6.4',
  'wing1_south_wall -26.4 -9.4 0 8.6 -6.4 -6',
  'wing1_grate_north -21.75 -21.45 0.55 3.7 -6 -1.2',
  'wing1_grate_south -21.75 -21.45 0.55 3.7 1.2 6',
  'wing1_grate_over_gap -21.75 -21.45 0.55 3.7 -1.2 1.2',
  'wing1_part_pedestal -24.3 -22.9 0.35 1.15 2.5 3.9',
  'wing1_crate -11.7 -10.3 0 1.1 -5.6 -4.2',
  'wing1_barrel -12.9 -11.9 0 1.27 -5.5 -4.5',
  'wing2_east_wall 25 25.4 0 8.6 -7.4 7.4',
  'wing2_north_wall 9.4 25.4 0 8.6 7 7.4',
  'wing2_south_wall 9.4 25.4 0 8.6 -7.4 -7',
  'vat_14 12.05 15.95 0 4.38 2.65 6.55',
  'vat_18 16.45 20.75 0 5.18 2.75 7.05',
  'vat_22 21.05 24.55 0 3.98 2.45 5.95',
  'wing2_part_pedestal 21.9 23.3 0 0.9 -3.3 -1.9',
  'wing2_barrel 9.9 10.9 0 1.27 5.3 6.3',
  'wing3_north_wall -11.9 4.7 0 8.6 -25.9 -25.5',
  'wing3_west_wall -11.9 -11.5 0 8.6 -25.9 -9.2',
  'wing3_east_wall 0.5 0.9 0 8.6 -25.9 -19.8',
  'wing3_east_wall 0.5 0.9 3.4 8.6 -19.8 -15.8',
  'wing3_east_wall 0.5 0.9 0 8.6 -15.8 -9.2',
  'alcove_east_wall 4.3 4.7 0 8.6 -20.4 -15.2',
  'alcove_north_wall 0.5 4.7 0 8.6 -15.6 -15.2',
  'alcove_south_wall 0.5 4.7 0 8.6 -20.4 -20',
  'wing3_conveyor -9.6 -6.6 0 1.3 -23.6 -11.4',
  'alcove_crates 2.5 3.9 0 1.9 -19.5 -18.1',
  'alcove_barrel 2.9 3.9 0 1.27 -17.1 -16.1',
  'wing3_part_pedestal -3.3 -1.9 0 0.9 -24.1 -22.7',
  'wing3_crate -11.1 -9.7 0 1.1 -11.1 -9.7',
  'exit_outer_stop -2.6 2.6 0 5.2 9.55 9.9',
  'climb_pipe_1 -16 -15.2 0 2.6 2.85 3.65',
  'climb_pipe_2 -19 -18.2 0 2.6 2.85 3.65',
];

function box(line) {
  const p = line.split(/\s+/);
  const x0 = +p[1], x1 = +p[2], y0 = +p[3], y1 = +p[4], z0 = +p[5], z1 = +p[6];
  const c = {
    name: p[0],
    x0, x1, y0, y1, z0, z1,
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    hw: Math.abs(x1 - x0) / 2,
    hd: Math.abs(z1 - z0) / 2,
    h: Math.max(0.4, y1 - y0),
  };
  if (p[0] === 'wing1_grate_over_gap') c.grate = true;
  if (p[0] === 'wing3_conveyor') c.ceiling = 1.05;
  if (p[0] === 'climb_pipe_1' || p[0] === 'climb_pipe_2') { c.climb = true; c.h = 1.15; }
  if (y0 >= 3.2) c.overhead = y0;
  return c;
}

export const FACTORY_BOXES = LINES.map(box);

const STEP = 1.45;

function rampX(x, z, x0, x1, z0, z1, xFloor, xTop, top) {
  if (x < x0 || x > x1 || z < z0 || z > z1) return null;
  const t = (x - xFloor) / (xTop - xFloor);
  return top * Math.max(0, Math.min(1, t));
}

function rampZ(x, z, x0, x1, z0, z1, zFloor, zTop, top) {
  if (x < x0 || x > x1 || z < z0 || z > z1) return null;
  const t = (z - zFloor) / (zTop - zFloor);
  return top * Math.max(0, Math.min(1, t));
}

function inRect(x, z, x0, x1, z0, z1) {
  return x >= x0 && x <= x1 && z >= z0 && z <= z1;
}

/** Tops the octopus may stand on at this spot (the floor is always 0). */
export function factorySurfaces(x, z) {
  const tops = [0];
  if (inCleanBasin(x, z)) return tops;
  if (inBasinRim(x, z)) tops.push(0.5);
  if (inRect(x, z, -25.8, -21.8, -5.8, 5.8)) tops.push(0.35);
  if (inRect(x, z, -21.2, -13, 3.6, 5.8)) tops.push(2.4);
  const s1 = rampX(x, z, -13, -10.2, 3.7, 5.7, -10.2, -13, 2.4);
  if (s1 != null) tops.push(s1);
  if (inRect(x, z, 15, 23.6, -6.8, -4.6)) tops.push(2.2);
  if (inRect(x, z, 11.35, 12.65, -6.35, -5.05)) tops.push(1.3);
  if (inRect(x, z, 12.75, 13.85, -6.25, -5.15)) tops.push(1.65);
  if (inRect(x, z, 13.85, 14.95, -6.25, -5.15)) tops.push(2.1);
  const s2 = rampZ(x, z, 22.2, 24.4, -4.6, -1.4, -1.4, -4.6, 2.2);
  if (s2 != null) tops.push(s2);
  if (inRect(x, z, -9.6, -6.6, -11.4, -10.5)) {
    const t = (-10.5 - z) / 0.9;
    tops.push(1.3 * Math.max(0, Math.min(1, t)));
  }
  if (inRect(x, z, -9.6, -6.6, -23.6, -11.4)) tops.push(1.3);
  return tops;
}

export function factoryFloor(x, z, feetY = 0) {
  const tops = factorySurfaces(x, z);
  const cap = (Number.isFinite(feetY) ? feetY : 0) + STEP;
  let best = 0;
  for (let i = 0; i < tops.length; i++) if (tops[i] <= cap && tops[i] >= best) best = tops[i];
  return best;
}

function inFootprint(x, z) {
  if (x >= -9.5 && x <= 9.5 && z >= -9.5 && z <= 9.5) return true;
  if (x >= -26.5 && x <= -8.9 && z >= -6.5 && z <= 6.5) return true;
  if (x >= 8.9 && x <= 25.5 && z >= -7.5 && z <= 7.5) return true;
  if (x >= -12 && x <= 1 && z >= -26 && z <= -8.9) return true;
  if (x >= 0.4 && x <= 4.8 && z >= -20.5 && z <= -15.1) return true;
  return false;
}

export function resolveFactory(x, z, rad, out) {
  const feet = out && Number.isFinite(out.y) ? out.y : 0;
  const squeeze = !!(out && out.squeeze);
  const prevX = out && Number.isFinite(out.prevX) ? out.prevX : x;
  const prevZ = out && Number.isFinite(out.prevZ) ? out.prevZ : z;
  if (!out) out = { x, z, hit: false };
  out.x = x; out.z = z; out.hit = false; out.col = null;
  const list = FACTORY_BOXES;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.grate && squeeze) continue;
      if (c.ceiling != null && feet > c.ceiling) continue;
      if (c.overhead != null && feet + 0.9 < c.overhead) continue;
      const px = Math.max(c.x - c.hw, Math.min(c.x + c.hw, out.x));
      const pz = Math.max(c.z - c.hd, Math.min(c.z + c.hd, out.z));
      const dx = out.x - px, dz = out.z - pz, d = Math.hypot(dx, dz);
      if (d < rad) {
        if (d > 1e-5) { out.x = px + (dx / d) * rad; out.z = pz + (dz / d) * rad; }
        else {
          const ox = c.hw - Math.abs(out.x - c.x), oz = c.hd - Math.abs(out.z - c.z);
          if (ox < oz) out.x += Math.sign(out.x - c.x || 1) * (ox + rad);
          else out.z += Math.sign(out.z - c.z || 1) * (oz + rad);
        }
        out.hit = true;
        out.col = c;
      }
    }
  }
  if (!inFootprint(out.x, out.z)) {
    out.x = prevX; out.z = prevZ; out.hit = true;
  }
  return out;
}

const VOLUMES = [
  { x0: -8.6, x1: 8.6, y0: 0.35, y1: 7.8, z0: -8.6, z1: 8.6 },
  { x0: -9.7, x1: -8.5, y0: 0.35, y1: 4.4, z0: -1.9, z1: 1.9 },
  { x0: 8.5, x1: 9.7, y0: 0.35, y1: 4.4, z0: -1.9, z1: 1.9 },
  { x0: -7.4, x1: -3.6, y0: 0.35, y1: 4.4, z0: -9.7, z1: -8.5 },
  { x0: -2.0, x1: 2.0, y0: 0.35, y1: 4.8, z0: 8.5, z1: 9.2 },
  { x0: -25.6, x1: -8.9, y0: 0.35, y1: 7.8, z0: -5.6, z1: 5.6 },
  { x0: 8.9, x1: 24.6, y0: 0.35, y1: 7.8, z0: -6.6, z1: 6.6 },
  { x0: -11.1, x1: 0.55, y0: 0.35, y1: 7.8, z0: -25.1, z1: -8.9 },
  { x0: 0.45, x1: 1.15, y0: 0.35, y1: 3.0, z0: -19.6, z1: -16.0 },
  { x0: 0.85, x1: 3.9, y0: 0.35, y1: 7.8, z0: -19.6, z1: -16.0 },
];

function cameraInside(x, y, z) {
  for (let i = 0; i < VOLUMES.length; i++) {
    const v = VOLUMES[i];
    if (x >= v.x0 && x <= v.x1 && y >= v.y0 && y <= v.y1 && z >= v.z0 && z <= v.z1) return true;
  }
  return false;
}

/** Pull a camera point back along the line to the octopus so it stays inside the rooms. */
export function clampFactoryCamera(o, want) {
  if (!o || !want) return;
  const tx = o.x, ty = (o.y || 0) + 0.9 * (o.sz || 1), tz = o.z;
  const dx = want.x - tx, dy = want.y - ty, dz = want.z - tz;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const n = Math.min(48, Math.max(1, Math.ceil(len / 0.25)));
  let lx = tx, ly = ty, lz = tz;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const sx = tx + dx * t, sy = ty + dy * t, sz = tz + dz * t;
    if (!cameraInside(sx, sy, sz)) { want.x = lx; want.y = ly; want.z = lz; return; }
    lx = sx; ly = sy; lz = sz;
  }
}

export function createFactoryProxy(getFeetY) {
  const feet = () => {
    const y = getFeetY ? getFeetY() : 0;
    return Number.isFinite(y) ? y : 0;
  };
  return {
    hides: [],
    tunnels: [],
    raining: false,
    gates: null,
    sunny: false,
    dryMult: 0.3,
    seaLevel: -40,
    typeAt() { return 'mossy'; },
    heightAt(x, z) { return factoryFloor(x, z, feet()); },
    deckAt() { return null; },
    isSea() { return false; },
    isShallow() { return false; },
    normalAt(x, z, out = { x: 0, y: 1, z: 0 }) { out.x = 0; out.y = 1; out.z = 0; return out; },
    harshAt() { return 0; },
    biomeAt() { return 'suburb'; },
    bandAt() { return 4; },
    waterAt(x, z) { return inCleanBasin(x, z) ? { kind: 'factoryClean', x, z, r: 2.2 } : null; },
    resolve(x, z, rad, out) { return resolveFactory(x, z, rad, out || { x, z, y: feet(), hit: false }); },
  };
}
