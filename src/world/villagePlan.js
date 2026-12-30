// Sunken village layout. Pure data: no Three.js. Same seed, same village.
import { HAVEN } from './bands.js';

/** Coralhaven reef rim, metres above local ground. Shelves and colliders share this cap. */
export const HAVEN_RIM_H = 4.3;

function hash(seed, i) {
  let h = (seed ^ (i * 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return (h ^ (h >>> 15)) >>> 0;
}

function planWall(local) {
  const posts = [];
  const R = 62;
  const segs = 28;
  for (let i = 0; i < segs; i++) {
    const a = ((i + 0.5) / segs) * Math.PI * 2;
    const lx = Math.sin(a) * R;
    const lz = -Math.cos(a) * R;
    if (lz < -R * 0.42 && Math.abs(lx) < 22) continue;
    const p = local(lx, lz);
    posts.push({ x: p.x, z: p.z, a: +a.toFixed(4), i });
  }
  return posts;
}

function planPearls(seed, local) {
  const n = 3 + (hash(seed, 41) % 4);
  const spots = [];
  for (let i = 0; spots.length < n && i < 90; i++) {
    const h = hash(seed, 90 + i);
    const ang = ((h % 10000) / 10000) * Math.PI * 2;
    const rad = 9 + ((h >>> 12) % 10000) / 10000 * 24;
    const lx = Math.sin(ang) * rad;
    const lz = Math.cos(ang) * rad;
    // The north swim channel stays clear (north is −z).
    if (lz < -10 && Math.abs(lx) < 20) continue;
    if (lx * lx + lz * lz < 49) continue;
    if (Math.hypot(lx - 15, lz - 2) < 7) continue;
    if (Math.hypot(lx + 16.5, lz - 2.2) < 8) continue;
    if (Math.hypot(lx - 22, lz + 4.2) < 4.5) continue;
    if (Math.hypot(lx - 20.8, lz - 5.2) < 3.5) continue;
    const p = local(lx, lz);
    if (spots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 5)) continue;
    spots.push({ id: 'pearl' + spots.length, kind: 'pearl', x: p.x, z: p.z });
  }
  return spots;
}

/**
 * Coralhaven on the amphitheatre floor. North (−z) stays open: that is the swim back to the beach.
 * The welcome arch sits just south of Nana Pearl so a new game faces her and the channel beyond.
 * Seed only changes how many shell-homes ring the south side.
 */
export function planVillage(world) {
  const seed = (world.seed >>> 0) || 1;
  const H = HAVEN;
  const cx = H.x;
  const cz = H.z;
  const depth = world.seaDepth ? world.seaDepth(cx, cz) : 12;
  const yaw = 0;
  const local = (lx, lz) => ({ x: +(cx + lx).toFixed(2), z: +(cz + lz).toFixed(2) });
  const homeSpots = [[-7.2, 4.4], [7.4, 4.8], [-8.6, 0.2], [8.8, -0.4], [-6.2, 8.4], [6.4, 8.6], [-9.4, 6.6]];
  const homeN = 5 + (hash(seed, 2) % 3);
  const homes = [];
  for (let i = 0; i < homeN; i++) {
    const [lx, lz] = homeSpots[i];
    const p = local(lx, lz);
    const a = Math.atan2(lx, lz);
    homes.push({ kind: 'home', ...p, rot: a + Math.PI, scale: 1.7 + (i % 3) * 0.15, variant: i % 2 });
  }
  const lanterns = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    lanterns.push({ kind: 'lantern', ...local(Math.sin(a) * 4.2, Math.cos(a) * 4.2), rot: a });
  }
  const stalls = [0, 1, 2].map((i) => ({
    kind: 'stall', ...local(-16.5, 2.2 + (i - 1) * 3.6), rot: Math.PI / 2, i,
  }));
  const arch = { kind: 'arch', ...local(0, 6.2), rot: 0, span: 2.8, tall: 1.05 };
  const gate = { kind: 'arch', ...local(0, -16), rot: 0, span: 6.4, tall: 1.45 };
  const hall = { kind: 'hall', ...local(12.5, -6.5), rot: -0.6 };
  const plaza = { kind: 'plaza', x: cx, z: cz, r: 5.4 };
  const plot = { kind: 'plot', x: H.plot.x, z: H.plot.z, r: H.plot.r };
  const bench = { kind: 'bench', ...local(15, -1.6), rot: Math.PI };
  const armourer = { kind: 'armourer', slot: 'Armourer', ...local(22, -4.2), rot: Math.PI * 0.15 };
  const chest = { kind: 'chest', slot: 'StorageChest', ...local(20.8, 5.2), rot: -0.35 };
  const vendor = { kind: 'vendor', slot: 'MarketVendor', ...local(-13.9, 2.2), rot: Math.PI / 2 };
  const range = {
    kind: 'range', slot: 'TargetRangeHull', ...local(-36, 28), rot: 0,
    sign: { kind: 'sign', slot: 'TargetRangeSign', ...local(-36, 22.6), rot: Math.PI },
    targets: [0, 1, 2, 3, 4].map((i) => ({ ...local(-36 + (i - 2) * 2.15, 25.2) })),
  };
  const ability = { kind: 'ability', slot: 'AbilityShop', ...local(-24, 36), rot: Math.PI };
  const pearls = planPearls(seed, local);
  const wall = planWall(local);
  const pillars = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const lx = Math.sin(a) * 26, lz = Math.cos(a) * 26;
    if (lz < -14 && Math.abs(lx) < 12) continue;
    pillars.push({ kind: 'pillar', ...local(lx, lz), rot: a });
  }
  const terraces = [
    // The market row sits on the east lip. The solid block stops short of the counters so a swimmer is not pushed out of the shop.
    { kind: 'terrace', ...local(-18, 3), hw: 6.5, hd: 5.2, lift: 1.7, block: { ...local(-20.9, 3), hw: 3.6, hd: 4.8 } },
    { kind: 'terrace', ...local(0, 18), hw: 8.2, hd: 3.6, lift: 1.55 },
    { kind: 'terrace', ...local(24, -8), hw: 3.4, hd: 2.6, lift: 1.35 },
  ];
  const shark = { x: cx + 34, z: cz + 6, r: 10 };
  const spawn = { kind: 'spawn', ...local(0, 11) };
  const buildings = [
    ...homes, ...lanterns, plaza, arch, gate, hall, ...stalls, plot, bench, armourer, chest, vendor, range, ability, ...pearls, ...pillars, ...terraces,
    { kind: 'shark', x: shark.x, z: shark.z, r: shark.r },
  ];
  return {
    x: cx, z: cz, r: 30, depth, yaw, buildings, stalls, homes, lanterns, plaza, arch, gate, hall, shark,
    pillars, terraces, plot, bench, armourer, chest, vendor, pearls, wall, spawn, range, ability,
  };
}
