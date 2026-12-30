// Camp spots for the six biome octopuses. No three.js. Called after the world
// exists and before the view bakes trees and props, so a small clearing is real.
import { SHORE_Z, ROCK, BAND, HAVEN } from './bands.js';
import { planPlaces } from './places.js';

const ZONES = [
  { id: 'sea', z0: SHORE_Z + 18, z1: SHORE_Z + 90, seabed: true, accent: 0xFF6B6B },
  { id: 'shore', z0: 390, z1: 445, accent: 0xFFD166 },
  { id: 'town', z0: 40, z1: 250, accent: 0xE0FBFC },
  { id: 'bush', z0: -220, z1: -80, accent: 0xF9C74F },
  { id: 'outback', z0: -440, z1: -300, accent: 0x2EC4B6, near: ROCK },
  { id: 'waste', z0: -620, z1: -510, accent: 0xFFE156 },
];

function clearOfStart(world, x, z) {
  const s = world.start;
  if (!s) return true;
  return (x - s.x) ** 2 + (z - s.z) ** 2 > 30;
}

function spotOk(world, x, z, zone) {
  if (!clearOfStart(world, x, z)) return false;
  if (typeof world.bandAt === 'function' && world.bandAt(x, z) !== BAND[zone.id]) return false;
  if (zone.seabed) return (world.seaDepth?.(x, z) || 0) > 0.35 && (world.seaDepth?.(x, z) || 0) < 3;
  if (world.waterAt?.(x, z)) return false;
  if (world.isRoad?.(x, z, 6)) return false;
  if (world._blocked?.(x, z, 1.8)) return false;
  const h = world.heightAt(x, z);
  if (!(h >= 0.12 && h < 6)) return false;
  if (zone.near) {
    const d = Math.hypot(x - zone.near.x, z - zone.near.z);
    if (d < 30 || d > 52) return false;
  }
  return true;
}

function search(world, zone, x0, x1) {
  let best = null, score = 1e9;
  for (let z = zone.z0; z <= zone.z1; z += 8) {
    for (let x = x0; x <= x1; x += 10) {
      if (!spotOk(world, x, z, zone)) continue;
      const prefer = zone.near ? Math.hypot(x - zone.near.x, z - zone.near.z) : Math.abs(x);
      if (prefer < score) { score = prefer; best = { x, z }; }
    }
  }
  return best;
}

export function planCamps(world) {
  const camps = [];
  for (const zone of ZONES) {
    let spot = null;
    if (zone.id === 'sea') {
      // Nana Pearl stands in the open on the Coralhaven plaza, not beside the shell.
      spot = { x: HAVEN.x, z: HAVEN.z };
    } else if (zone.id === 'town') {
      const homes = planPlaces(world).homes || [];
      if ((world.seed >>> 0) === 45) {
        const h = homes.find((q) => q.id === 'h15') || homes.find((q) => Math.hypot(q.x + 240.61, q.z - 222.32) < 2);
        if (h) {
          spot = {
            x: +(h.x + 1.8).toFixed(2),
            z: +(h.z + h.d / 2 + 2.2).toFixed(2),
            homeId: h.id,
            door: h.door ? { x: h.door.x, z: h.door.z } : null,
          };
        }
      }
      if (!spot) {
        const offs = [[1.8, 2.2], [2.8, 3.2], [0.8, 2.6]];
        for (const h of homes) {
          if (spot) break;
          if (!h.pet) continue;   // only houses with a pet flap
          for (const [dx, dz] of offs) {
            const x = h.x + dx, z = h.z + h.d / 2 + dz;
            if (!spotOk(world, x, z, zone)) continue;
            spot = { x, z, homeId: h.id, door: h.door ? { x: h.door.x, z: h.door.z } : null };
            break;
          }
        }
      }
      if (!spot && world.houses?.length) {
        for (const h of world.houses) {
          if (h.z < zone.z0 || h.z > zone.z1) continue;
          const x = h.x + (h.w || 4) * 0.5 + 3.4, z = h.z;
          if (spotOk(world, x, z, zone)) { spot = { x, z }; break; }
        }
      }
    }
    if (!spot) {
      const x0 = zone.near ? zone.near.x - 70 : -220;
      const x1 = zone.near ? zone.near.x + 70 : 220;
      spot = search(world, zone, x0, x1);
    }
    if (!spot) spot = { x: zone.near ? zone.near.x - 36 : 0, z: (zone.z0 + zone.z1) / 2 };
    camps.push({
      id: zone.id, x: spot.x, z: spot.z, accent: zone.accent,
      homeId: spot.homeId || null,
      door: spot.door || null,
    });
  }
  return camps;
}

const R2 = 3.5 * 3.5;
const near = (camps, x, z) => camps.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < R2);

/** drop trees, rocks and small props inside each camp. Houses (box colliders) stay. */
export function carveCamps(world) {
  const camps = planCamps(world);
  world.npcCamps = camps;
  const removedProps = new Set();
  if (Array.isArray(world.props)) {
    const keep = [];
    for (const p of world.props) {
      if (near(camps, p.x, p.z)) removedProps.add(p);
      else keep.push(p);
    }
    world.props = keep;
  }
  const decor = world.decor;
  if (decor) {
    if (decor.trees) decor.trees = decor.trees.filter((p) => !near(camps, p.x, p.z));
    if (decor.rocks) decor.rocks = decor.rocks.filter((p) => !near(camps, p.x, p.z));
  }
  if (Array.isArray(world.colliders)) {
    const keep = [];
    for (const c of world.colliders) {
      const owned = c.owner && removedProps.has(c.owner);
      const circle = c.r !== undefined && c.hw == null;
      const drop = owned || (circle && c.kind !== 'house' && c.kind !== 'wall' && c.kind !== 'fence' && c.kind !== 'factoryYard' && near(camps, c.x, c.z));
      if (drop) world.colHash?.drop?.(c);
      else keep.push(c);
    }
    world.colliders = keep;
  }
  world.sanctuaryAt = (x, z) => {
    if (x && typeof x === 'object') { z = x.z; x = x.x; }
    for (const c of camps) if ((c.x - x) ** 2 + (c.z - z) ** 2 < 64) return true;
    return false;
  };
  return camps;
}
