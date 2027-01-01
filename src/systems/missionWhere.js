// Where a mission step sends the guide. Pure lookups on the world. No three.js.
import { ROCK } from '../world/bands.js';
import { BIOMES } from '../world/biomes.js';
import { planCamps } from '../world/npcCamps.js';
import { planPlaces } from '../world/places.js';
import { planVillage } from '../world/villagePlan.js';

/** The mudflat crossing finishes on the northern side, still west of the red desert. */
export const MUD_FAR_Z = -420;
export const MUD_WEST_X = -40;

const BIOME_BOX = {
  sea: { x0: -220, x1: 220, z0: 560, z1: 820, step: 40 },
  beach: { x0: -420, x1: 420, z0: 400, z1: 530, step: 24 },
  rainforest: { x0: -660, x1: -430, z0: -250, z1: -70, step: 16 },
  desert: { x0: 80, x1: 640, z0: -470, z1: -290, step: 20 },
  wasteland: { x0: -320, x1: 320, z0: -660, z1: -500, step: 20 },
  bush: { x0: -220, x1: 220, z0: -230, z1: -70, step: 20 },
};

const plans = new WeakMap();
const anchors = new WeakMap();
const muds = new WeakMap();

function extra(world) {
  let e = plans.get(world);
  if (!e) plans.set(world, e = {});
  return e;
}

function placesOf(env) {
  if (env.places?.plan) return env.places.plan;
  const e = extra(env.world);
  if (!e.places) e.places = planPlaces(env.world);
  return e.places;
}

function villageOf(env) {
  if (env.village?.plan) return env.village.plan;
  const e = extra(env.world);
  if (!e.village) e.village = planVillage(env.world);
  return e.village;
}

function campsOf(env) {
  if (env.world.npcCamps?.length) return env.world.npcCamps;
  const e = extra(env.world);
  if (!e.camps) e.camps = planCamps(env.world);
  return e.camps;
}

function biomeAnchor(world, name) {
  let box = anchors.get(world);
  if (!box) anchors.set(world, box = {});
  if (Object.prototype.hasOwnProperty.call(box, name)) return box[name];
  const band = BIOME_BOX[name];
  const id = BIOMES.indexOf(name);
  let best = null;
  let bw = 0;
  if (band && id >= 0) {
    for (let z = band.z0; z <= band.z1; z += band.step) {
      for (let x = band.x0; x <= band.x1; x += band.step) {
        const wgt = world.biomes.weights(x, z)[id];
        if (wgt < 0.62 || wgt <= bw) continue;
        if (name === 'sea') {
          if (!world.isSea?.(x, z)) continue;
        } else {
          const h = world.heightAt(x, z);
          if (h < 0.25 || world.waterAt?.(x, z) || world._blocked?.(x, z, 1.2)) continue;
        }
        best = { x, z };
        bw = wgt;
        if (wgt > 0.9) break;
      }
      if (bw > 0.9) break;
    }
  }
  box[name] = best;
  return best;
}

function mudEnds(world) {
  let hit = muds.get(world);
  if (hit) return hit;
  const points = [];
  let start = null;
  for (let z = -250; z >= -480; z -= 12) {
    for (let x = -620; x <= -80; x += 20) {
      if (world.biomeAt(x, z) !== 'mudflat') continue;
      const h = world.heightAt(x, z);
      if (h < 0.2 || world.waterAt?.(x, z) || world._blocked?.(x, z, 1.1)) continue;
      const p = { x, z };
      points.push(p);
      if (z >= -300 && (!start || z > start.z || (z === start.z && Math.abs(x + 260) < Math.abs(start.x + 260)))) start = p;
    }
  }
  if (!start && points.length) start = points[0];
  let far = null;
  if (start) {
    for (const p of points) {
      if (p.z > MUD_FAR_Z || Math.abs(p.x - start.x) > 90) continue;
      if (!far || p.z < far.z) far = p;
    }
  }
  if (!far) {
    for (const p of points) if (!far || p.z < far.z) far = p;
  }
  hit = { start, far, points };
  muds.set(world, hit);
  return hit;
}

/** South edge until you are standing on the mudflat, then the northern side. */
export function mudTarget(world, octopus) {
  const ends = mudEnds(world);
  if (!ends.start) return null;
  const on = octopus && world.biomeAt(octopus.x, octopus.z) === 'mudflat';
  const spot = on ? (ends.far || ends.start) : ends.start;
  return { x: spot.x, z: spot.z };
}

function nearest(list, octopus, pick) {
  let best = null;
  let bd = Infinity;
  for (const item of list) {
    const p = pick(item);
    if (!p) continue;
    const d = octopus ? (p.x - octopus.x) ** 2 + (p.z - octopus.z) ** 2 : 0;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function nearestBaby(env) {
  const found = env.rescued;
  const open = [];
  const all = [];
  for (const b of env.world.babies || []) {
    const p = { x: b.x, z: b.z };
    all.push(p);
    const id = b.id;
    if (b.found || found?.has?.(id) || found?.has?.(String(id))) continue;
    open.push(p);
  }
  return nearest(open.length ? open : all, env.octopus, (p) => p);
}

function nearestHouse(env) {
  const seen = new Set(env.missions?.progress?.town_pet_flap?.bits || []);
  const homes = placesOf(env).homes || [];
  const list = [];
  if (homes.length) {
    for (const h of homes) list.push({ id: h.id, x: h.door?.x ?? h.x, z: h.door?.z ?? h.z, seen: seen.has(h.id) });
  } else {
    for (const h of env.world.houses || []) {
      if (!h || h.farm || !(h.w > 2)) continue;
      list.push({ id: '', x: h.x, z: h.z + (h.d || 4) / 2 + 0.85, seen: false });
    }
  }
  const fresh = list.filter((h) => !h.seen);
  return nearest(fresh.length ? fresh : list, env.octopus, (h) => h);
}

function nearestFlower(env) {
  return nearest(env.world.decor?.flowers || [], env.octopus, (f) => (Number.isFinite(f.x) ? f : null));
}

function havenItem(env, kind) {
  const got = env.gather?.collected;
  const o = env.octopus;
  let best = null;
  let bd = Infinity;
  for (const g of env.world.gather || []) {
    if (!g.haven || g.kind !== kind) continue;
    if (g.got || got?.has?.(g.id)) continue;
    const d = o ? (g.x - o.x) ** 2 + (g.z - o.z) ** 2 : 0;
    if (d < bd) { bd = d; best = g; }
  }
  return best ? { x: best.x, z: best.z, dip: true } : null;
}

/** A world position for a step `where`, or null when that token is not a place. */
export function resolveWhere(where, env) {
  if (!where || !env?.world) return null;
  const world = env.world;
  if (where === 'plot') {
    const p = villageOf(env).plot;
    return p ? { x: p.x, z: p.z } : null;
  }
  if (where === 'rock') return { x: ROCK.x, z: ROCK.z };
  if (where === 'maze') {
    const m = placesOf(env).maze;
    return m ? { x: m.x, z: m.z } : null;
  }
  if (where === 'light' || where === 'drain') {
    const hit = (placesOf(env).pois || []).find((q) => q.id === where);
    return hit ? { x: hit.x, z: hit.z } : null;
  }
  if (typeof where === 'string' && where.startsWith('npc:')) {
    const id = where.slice(4);
    const live = env.npcs?.byId?.(id);
    if (live?.root?.position) return { x: live.root.position.x, z: live.root.position.z };
    const c = campsOf(env).find((q) => q.id === id);
    return c ? { x: c.x, z: c.z } : null;
  }
  if (where === 'haven:pebble' || where === 'haven:shellhalf') return havenItem(env, where.slice(6));
  if (where === 'ingredient:fungi' || where === 'ingredient:pb') return env.ingredient?.(where) || null;
  if (where === 'mud:cross') return mudTarget(world, env.octopus);
  if (where === 'baby') return nearestBaby(env);
  if (where === 'houses') return nearestHouse(env);
  if (where === 'flowers') return nearestFlower(env);
  if (typeof where === 'string' && where.startsWith('biome:')) return biomeAnchor(world, where.slice(6));
  return null;
}
