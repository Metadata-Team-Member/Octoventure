// Factory interior rules: valves, parts, toxin and the way the Guide walks between rooms.
// No rendering here, so saves and tests can use it on their own.
import { combinedArmour } from './market.js';

export const FACTORY_SPAWN = { x: 0, y: 0, z: 6.4 };
export const FACTORY_EXIT = { x: 0, z: 9.2 };

export const VALVES = [
  { shape: 'Triangle', icon: 'case_triangle', x: -24.75, y: 2.5, z: 0, axis: 'x', wing: 'Pipeworks',
    heading: 'Triangle valve shut', text: 'The Pipeworks drips slow down and stop.' },
  { shape: 'Square', icon: 'case_square', x: 23.75, y: 2.4, z: 0.6, axis: 'x', wing: 'Vat Room',
    heading: 'Square valve shut', text: 'The Vat Room pools stop bubbling and spreading.' },
  { shape: 'Diamond', icon: 'case_diamond', x: -5.5, y: 2.4, z: -24.25, axis: 'z', wing: 'Conveyor Loft',
    heading: 'Diamond valve shut', text: 'The loft conveyor and gears slow to a stop.' },
];

export const PARTS = [
  { name: 'Filter housing', x: -23.6, y: 1.15, z: 3.2,
    heading: 'Filter housing collected', text: 'A sturdy brass part for cleaning the river water.' },
  { name: 'Pump rotor', x: 22.6, y: 0.9, z: -2.6,
    heading: 'Pump rotor collected', text: 'The piece that moves clean water through the works.' },
  { name: 'Pressure seal', x: -2.6, y: 0.9, z: -23.4,
    heading: 'Pressure seal collected', text: 'It keeps the cleaned water from leaking back.' },
];

export const CHECKLIST = [
  { icon: 'case_triangle', label: 'Triangle valve (Pipeworks)' },
  { icon: 'case_square', label: 'Square valve (Vat Room)' },
  { icon: 'case_diamond', label: 'Diamond valve (Conveyor Loft)' },
  { icon: 'case_file', label: 'Filter housing' },
  { icon: 'case_file', label: 'Pump rotor' },
  { icon: 'case_file', label: 'Pressure seal' },
];

const POOLS = [
  { x: 15.2, z: 0.2, rx: 2.4, rz: 1.7 },
  { x: 19.6, z: -1.6, rx: 2.8, rz: 1.9 },
  { x: 22.4, z: -0.2, rx: 1.6, rz: 1.3 },
];

const BASIN = { x: 1.4, z: 1.6, water: 2.2, rim: 2.65 };

const PORTALS = {
  hub: { w1: [-9.2, 0], w2: [9.2, 0], w3: [-5.5, -9.2] },
  w1: { hub: [-9.2, 0] },
  w2: { hub: [9.2, 0] },
  w3: { hub: [-5.5, -9.2], alcove: [0.7, -17.8] },
  alcove: { w3: [0.7, -17.8] },
};

const ARMOUR_FILL = { light: 0.8, medium: 0.65, heavy: 0.5 };

export function emptyFactoryInterior() {
  return {
    valves: [false, false, false],
    parts: [false, false, false],
    complete: false,
    vesperSaid: false,
    inside: false,
  };
}

function bool3(a) {
  const out = [false, false, false];
  if (!Array.isArray(a)) return out;
  for (let i = 0; i < 3; i++) out[i] = a[i] === true;
  return out;
}

/** Repair a saved block. A locked door clears it. Complete only when all six are done. */
export function cleanFactoryInterior(raw, unlocked) {
  const e = emptyFactoryInterior();
  if (!unlocked) return e;
  const src = raw && typeof raw === 'object' ? raw : {};
  e.valves = bool3(src.valves);
  e.parts = bool3(src.parts);
  const six = e.valves.every(Boolean) && e.parts.every(Boolean);
  e.complete = six;
  e.vesperSaid = six && src.vesperSaid === true;
  e.inside = src.inside === true;
  return e;
}

export function factoryDoneCount(state) {
  const s = state || emptyFactoryInterior();
  let n = 0;
  for (let i = 0; i < 3; i++) {
    if (s.valves[i]) n++;
    if (s.parts[i]) n++;
  }
  return n;
}

export function inToxinPool(x, z) {
  for (let i = 0; i < POOLS.length; i++) {
    const p = POOLS[i];
    const dx = (x - p.x) / p.rx, dz = (z - p.z) / p.rz;
    if (dx * dx + dz * dz <= 1) return true;
  }
  return false;
}

export function inCleanBasin(x, z) {
  return (x - BASIN.x) ** 2 + (z - BASIN.z) ** 2 <= BASIN.water * BASIN.water;
}

export function inBasinRim(x, z) {
  const d = (x - BASIN.x) ** 2 + (z - BASIN.z) ** 2;
  return d > BASIN.water * BASIN.water && d <= BASIN.rim * BASIN.rim;
}

export function inWing2(x, z) {
  return x >= 9 && x <= 25.6 && z >= -7.6 && z <= 7.6;
}

/**
 * How fast the toxin gauge fills, as a multiplier of the base 9% per second.
 * Armour, shell, kelp and a closed shield stack, and the result never drops below 0.25.
 */
export function toxinFillMult({ tier, shell, polish, perk, shop, kelp, shieldClosed }) {
  const armour = ARMOUR_FILL[tier] ?? 1;
  const comb = combinedArmour(shell, polish, perk, shop);
  const shellMul = 1 - 0.5 * comb;
  const kelpMul = kelp ? 0.7 : 1;
  const shieldMul = shieldClosed > 0.75 ? 0.5 : 1;
  return Math.max(0.25, armour * shellMul * kelpMul * shieldMul);
}

export function factoryRoom(x, z) {
  if (x <= -9.05) return 'w1';
  if (x >= 9.05) return 'w2';
  if (z <= -15.7 && x >= 0.45) return 'alcove';
  if (z <= -9.05) return 'w3';
  return 'hub';
}

function routeRooms(from, to) {
  if (from === to) return [from];
  const q = [from];
  const prev = { [from]: null };
  while (q.length) {
    const cur = q.shift();
    const doors = PORTALS[cur] || {};
    for (const next in doors) {
      if (next in prev) continue;
      prev[next] = cur;
      if (next === to) {
        const path = [to];
        let c = to;
        while (prev[c]) { c = prev[c]; path.push(c); }
        path.reverse();
        return path;
      }
      q.push(next);
    }
  }
  return [from, to];
}

/** Waypoints from one spot to another, through archways so the trail stays in the rooms. */
export function factoryRoute(sx, sz, tx, tz) {
  const a = factoryRoom(sx, sz), b = factoryRoom(tx, tz);
  const rooms = routeRooms(a, b);
  const pts = [{ x: sx, z: sz }];
  for (let i = 0; i < rooms.length - 1; i++) {
    const door = PORTALS[rooms[i]]?.[rooms[i + 1]];
    if (door) pts.push({ x: door[0], z: door[1] });
  }
  pts.push({ x: tx, z: tz });
  return pts;
}

/** Nearest open valve or uncollected part, or the exit once all six are done. */
export function factoryGuideTarget(state, x, z) {
  const s = state || emptyFactoryInterior();
  if (s.valves.every(Boolean) && s.parts.every(Boolean)) return { x: FACTORY_EXIT.x, z: FACTORY_EXIT.z, label: 'Exit' };
  let best = null, bd = Infinity;
  for (let i = 0; i < 3; i++) {
    if (!s.valves[i]) {
      const v = VALVES[i];
      const d = (v.x - x) ** 2 + (v.z - z) ** 2;
      if (d < bd) { bd = d; best = { x: v.x, z: v.z, label: v.shape + ' valve' }; }
    }
    if (!s.parts[i]) {
      const p = PARTS[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = { x: p.x, z: p.z, label: p.name }; }
    }
  }
  return best;
}

export function nearValve(x, z, i, reach = 2.2) {
  const v = VALVES[i];
  return (x - v.x) ** 2 + (z - v.z) ** 2 <= reach * reach;
}

export function nearPart(x, z, i, reach = 1.3) {
  const p = PARTS[i];
  return (x - p.x) ** 2 + (z - p.z) ** 2 <= reach * reach;
}

export function nearExit(x, z, reach = 2.5) {
  return (x - FACTORY_EXIT.x) ** 2 + (z - FACTORY_EXIT.z) ** 2 <= reach * reach;
}
