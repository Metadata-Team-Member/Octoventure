// Sunken village layout. Pure data: no Three.js. Same seed, same village.
import { SHORE_Z, BAND } from './bands.js';
import { grottoOf } from '../systems/reef.js';

const MIN = 14;

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function avoidOf(world) {
  const shell = world.shell || world._shell || { x: -60, z: SHORE_Z + 50 };
  const camps = world.npcCamps || [];
  const pearl = camps.find((c) => c.id === 'sea') || { x: shell.x - 8, z: Math.max(SHORE_Z + 18, shell.z + 2) };
  let grotto = { x: shell.x, z: shell.z + 80 };
  try { grotto = grottoOf(world) || grotto; } catch { /* a stub world */ }
  return { shell, pearl, grotto };
}

function clearOf(x, z, avoid) {
  return dist({ x, z }, avoid.shell) >= MIN && dist({ x, z }, avoid.pearl) >= MIN && dist({ x, z }, avoid.grotto) >= MIN;
}

function spotOk(world, x, z, avoid) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (z < SHORE_Z + 8 || z > 720) return false;
  if (Math.abs(x) > 640) return false;
  if (typeof world.bandAt === 'function' && world.bandAt(x, z) !== BAND.sea) return false;
  if (typeof world.isSea === 'function' && !world.isSea(x, z)) return false;
  const depth = world.seaDepth ? world.seaDepth(x, z) : 0;
  if (depth < 0.8 || depth > 4) return false;
  if (!clearOf(x, z, avoid)) return false;
  return true;
}

function hash(seed, i) {
  let h = (seed ^ (i * 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return (h ^ (h >>> 15)) >>> 0;
}

/** a village on the seabed, clear of the starting shell, Nana Pearl and the grotto */
export function planVillage(world) {
  const seed = (world.seed >>> 0) || 1;
  const avoid = avoidOf(world);
  const shell = avoid.shell;
  let best = null;
  let bestScore = 1e12;
  for (let i = 0; i < 420; i++) {
    const h = hash(seed, i + 3);
    const ang = ((h % 628) / 100);
    const rad = 22 + (h % 48);
    const x = shell.x + Math.cos(ang) * rad + ((hash(seed, i + 90) % 17) - 8);
    const z = Math.max(SHORE_Z + 16, shell.z + 10) + Math.abs(Math.sin(ang)) * (16 + (h % 36));
    if (!spotOk(world, x, z, avoid)) continue;
    const depth = world.seaDepth(x, z);
    const score = Math.abs(depth - 1.8) * 4 + Math.abs(rad - 34) * 0.02 + (h % 1000) * 1e-6;
    if (score < bestScore) { bestScore = score; best = { x, z, depth }; }
  }
  if (!best) {
    for (let z = SHORE_Z + 20; z <= 700 && !best; z += 4) {
      for (let x = shell.x - 90; x <= shell.x + 90; x += 4) {
        if (!spotOk(world, x, z, avoid)) continue;
        best = { x, z, depth: world.seaDepth(x, z) };
        break;
      }
    }
  }
  if (!best) {
    const x = shell.x + 36;
    const z = Math.min(700, Math.max(SHORE_Z + 40, shell.z + 36));
    best = { x, z, depth: world.seaDepth ? world.seaDepth(x, z) : 1.5 };
  }
  const cx = +best.x.toFixed(2);
  const cz = +best.z.toFixed(2);
  const yaw = ((hash(seed, 7) % 628) / 100);
  const local = (lx, lz) => ({ x: +(cx + Math.cos(yaw) * lx - Math.sin(yaw) * lz).toFixed(2), z: +(cz + Math.sin(yaw) * lx + Math.cos(yaw) * lz).toFixed(2) });
  const homes = [];
  const homeN = 5 + (hash(seed, 2) % 3);
  for (let i = 0; i < homeN; i++) {
    const a = (i / homeN) * Math.PI * 2 + 0.4;
    const rad = 6.2 + (i % 2) * 1.4;
    const p = local(Math.cos(a) * rad, Math.sin(a) * rad);
    homes.push({ kind: 'home', ...p, rot: a + Math.PI, scale: 1.7 + (i % 3) * 0.15, variant: i % 2 });
  }
  const lanterns = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    lanterns.push({ kind: 'lantern', ...local(Math.cos(a) * 3.3, Math.sin(a) * 3.3), rot: a });
  }
  const stalls = [0, 1, 2].map((i) => {
    const a = -0.9 + i * 0.7;
    return { kind: 'stall', ...local(Math.cos(a) * 8.4, Math.sin(a) * 4.6 - 1.2), rot: a + Math.PI, i };
  });
  const arch = { kind: 'arch', ...local(0, -9.2), rot: yaw };
  const hall = { kind: 'hall', ...local(0, 7.4), rot: yaw + 0.2 };
  const plaza = { kind: 'plaza', x: cx, z: cz, r: 4.2 };
  const sharkC = local(0, 16);
  let sx = sharkC.x, sz = sharkC.z;
  for (let k = 0; k < 12; k++) {
    const d = world.seaDepth ? world.seaDepth(sx, sz) : 2;
    if (d > 1.2) break;
    sz += 4;
  }
  const buildings = [...homes, ...lanterns, plaza, arch, hall, ...stalls, { kind: 'shark', x: sx, z: sz, r: 11 }];
  return { x: cx, z: cz, r: 14, depth: best.depth, yaw, buildings, stalls, homes, lanterns, plaza, arch, hall, shark: { x: sx, z: sz, r: 11 } };
}
