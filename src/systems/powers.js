// Coralhaven ability shop and target-range scoring. Pure data: no Three.js.
import { clampPearls, pearlPrice } from './market.js';

export const POWER_IDS = ['inkCannon', 'bubbleCannon', 'superBurst'];

export const POWERS = {
  inkCannon: {
    id: 'inkCannon',
    name: 'Ink Cannon',
    line: 'Fires an ink blob that bursts into a cloud.',
    key: 'J',
    prices: [150, 250, 450],
    cooldown: [4, 3, 2],
    score: 2,
  },
  bubbleCannon: {
    id: 'bubbleCannon',
    name: 'Bubble Cannon',
    line: 'A stream of bubbles that startles, and pops range targets.',
    key: 'K',
    prices: [200, 320, 550],
    cooldown: [3, 2.2, 1.5],
    score: 1,
  },
  superBurst: {
    id: 'superBurst',
    name: 'Super Burst',
    line: 'A short jet of speed the way you are moving.',
    key: 'L',
    prices: [250, 400, 700],
    cooldown: [6, 5, 4],
    stamina: [20, 16, 12],
    burst: 0.6,
    score: 0,
  },
};

export const RANGE_SECONDS = 60;
export const RANGE_BEST_MAX = 9999;

export function emptyPowers() {
  return { inkCannon: 0, bubbleCannon: 0, superBurst: 0 };
}

export function cleanPowers(raw) {
  const e = emptyPowers();
  const src = raw && typeof raw === 'object' ? raw : {};
  for (const id of POWER_IDS) {
    const n = Math.floor(Number(src[id]));
    e[id] = Number.isFinite(n) ? Math.max(0, Math.min(3, n)) : 0;
  }
  return e;
}

/** Player level required before the ability can become `next` (1, 2 or 3). */
export function powerNeed(next) {
  const n = Math.floor(Number(next) || 0);
  if (n >= 3) return 6;
  if (n >= 2) return 3;
  return 1;
}

export function cooldownOf(id, level) {
  const p = POWERS[id];
  const lv = Math.floor(Number(level) || 0);
  if (!p || lv < 1) return 0;
  return p.cooldown[Math.min(3, lv) - 1];
}

export function staminaOf(id, level) {
  const p = POWERS[id];
  const lv = Math.floor(Number(level) || 0);
  if (!p?.stamina || lv < 1) return 0;
  return p.stamina[Math.min(3, lv) - 1];
}

export function burstSeconds(level) {
  const lv = Math.floor(Number(level) || 0);
  if (lv < 1) return 0;
  return POWERS.superBurst.burst;
}

export function nextBasePrice(id, level) {
  const p = POWERS[id];
  const lv = Math.floor(Number(level) || 0);
  if (!p || lv < 0 || lv >= 3) return 0;
  return p.prices[lv];
}

/**
 * Buy the next level. `level` 0 is the first purchase. Does not touch the satchel.
 * Returns the cleaned ability block even when the buy is refused.
 */
export function buyPower(pearls, powers, id, babies, playerLevel) {
  const cur = cleanPowers(powers);
  const have = clampPearls(pearls);
  if (!POWERS[id]) return { ok: false, pearls: have, abilities: cur, cost: 0, reason: 'unknown', need: 1 };
  const lv = cur[id];
  if (lv >= 3) return { ok: false, pearls: have, abilities: cur, cost: 0, reason: 'max', need: 6 };
  const need = powerNeed(lv + 1);
  const pl = Math.floor(Number(playerLevel) || 0);
  if (pl < need) return { ok: false, pearls: have, abilities: cur, cost: pearlPrice(nextBasePrice(id, lv), babies), reason: 'level', need };
  const cost = pearlPrice(nextBasePrice(id, lv), babies);
  if (have < cost) return { ok: false, pearls: have, abilities: cur, cost, reason: 'poor', need };
  cur[id] = lv + 1;
  return { ok: true, pearls: have - cost, abilities: cur, cost, reason: 'bought', need };
}

export function hitScore(id) {
  return POWERS[id]?.score || 0;
}

export function addRangeScore(score, id) {
  return Math.max(0, Math.floor(Number(score) || 0) + hitScore(id));
}

export function bestRange(prev, score) {
  const a = Math.max(0, Math.floor(Number(prev) || 0));
  const b = Math.max(0, Math.floor(Number(score) || 0));
  return Math.min(RANGE_BEST_MAX, Math.max(a, b));
}

export function clampRangeBest(n) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.min(RANGE_BEST_MAX, v);
}
