// Reef stall trades. Pure data + logic, no Three.js.
import { ALL_ITEMS, LORE } from './items.js';

export const MARKET_GOODS = [
  { id: 'pearl_lantern', name: 'Pearl lantern', kind: 'decor', cost: { pebble: 2, shellhalf: 1 }, desc: 'A soft pearl on a post, for beside the den.' },
  { id: 'wind_spinner', name: 'Shell wind spinner', kind: 'decor', cost: { shellhalf: 2, kelp: 1 }, desc: 'Shells that turn when the breeze comes in.' },
  { id: 'coral_sprig', name: 'Coral sprig', kind: 'decor', cost: { coral: 1 }, desc: 'A little branch of the reef, to keep at home.' },
  { id: 'mosaic_tile', name: 'Mosaic tile', kind: 'decor', cost: { pebble: 3, py: 1 }, desc: 'A spiral of shell and stone, touched with pollen.' },
  { id: 'cowrie_charm', name: 'Cowrie charm', kind: 'charm', cost: { mussel: 2, shellhalf: 1 }, desc: 'A small cowrie to wear.' },
  { id: 'kelp_ribbon', name: 'Kelp ribbon', kind: 'charm', cost: { kelp: 3 }, desc: 'A ribbon of kelp for the portrait.' },
  { id: 'pearl_circlet', name: 'Pearl circlet', kind: 'charm', cost: { shellhalf: 2, pebble: 2 }, desc: 'A ring of tiny pearls.' },
  { id: 'bait_bundle', name: 'Sweet bait', kind: 'consumable', give: { bait: 2 }, cost: { kelp: 1, mussel: 1 }, desc: 'A bundle of sweet bait.' },
  { id: 'tonic_cup', name: 'Tonic', kind: 'consumable', give: { tonic: 1 }, cost: { coral: 1, pebble: 1 }, desc: 'A small cup of tonic.' },
  { id: 'shell_polish', name: 'Shell polish', kind: 'upgrade', cost: { shellhalf: 3, kelp: 2 }, desc: 'Collected shells hide you a touch better.' },
];

export const SPECIAL_GOODS = [
  { id: 'grotto_crystal', name: 'Grotto Crystal', kind: 'keepsake', cost: null, desc: 'A glowing sea-cave crystal from the Western Grotto. Pearls cannot buy one.' },
  { id: 'crystal_charm', name: 'Crystal Charm', kind: 'charm', cost: null, desc: 'A glowing sea-crystal charm from the Eastern Grotto. Pearls cannot buy one.' },
];
const BY_ID = Object.fromEntries([...MARKET_GOODS, ...SPECIAL_GOODS].map((g) => [g.id, g]));
export const MARKET_IDS = MARKET_GOODS.map((g) => g.id);
const GOOD = new Set([...MARKET_IDS, ...SPECIAL_GOODS.map((g) => g.id)]);
const CHARMS = new Set([...MARKET_GOODS, ...SPECIAL_GOODS].filter((g) => g.kind === 'charm').map((g) => g.id));

export function goodById(id) { return BY_ID[id] || null; }

export function emptyMarket() {
  return { owned: [], charm: null, polish: false };
}

function payOk(inv, cost) {
  for (const k in cost) {
    if (!ALL_ITEMS.includes(k)) return false;
    if (!inv || inv.count(k) < cost[k]) return false;
  }
  return true;
}

export function canTrade(inv, stalls, goodId) {
  const g = goodById(goodId);
  if (!g || !g.cost || !inv || !stalls) return false;
  if (g.kind !== 'consumable' && stalls.owned.includes(g.id)) return false;
  return payOk(inv, g.cost);
}

/** subtract the cost and record the good. False if it cannot be paid. */
export function trade(inv, stalls, goodId) {
  if (!canTrade(inv, stalls, goodId)) return false;
  const g = goodById(goodId);
  for (const k in g.cost) {
    if (!inv.take(k, g.cost[k])) return false;
  }
  if (!stalls.owned.includes(g.id)) stalls.owned.push(g.id);
  if (g.give) {
    for (const k in g.give) inv.add(k, g.give[k]);
  }
  if (g.id === 'shell_polish') stalls.polish = true;
  return true;
}

export function equipCharm(stalls, id) {
  if (!stalls) return false;
  if (id == null) { stalls.charm = null; return true; }
  if (!CHARMS.has(id) || !stalls.owned.includes(id)) return false;
  stalls.charm = stalls.charm === id ? null : id;
  return true;
}

export function cleanMarket(raw) {
  const e = emptyMarket();
  if (!raw || typeof raw !== 'object') return e;
  if (Array.isArray(raw.owned)) {
    for (const id of raw.owned) {
      if (typeof id === 'string' && GOOD.has(id) && !e.owned.includes(id)) e.owned.push(id);
      if (e.owned.length >= 24) break;
    }
  }
  if (typeof raw.charm === 'string' && CHARMS.has(raw.charm) && e.owned.includes(raw.charm)) e.charm = raw.charm;
  e.polish = raw.polish === true || e.owned.includes('shell_polish');
  return e;
}

// ---------------------------------------------------------------- pearls, selling, chest, armour
// Pearls are a wallet, not a satchel item. Shop prices below are in Pearls.
// Quest pieces stay in the satchel (Kept). Everything else has an integer price.

export const PEARL_MAX = 99999;
export const CHEST_SLOTS = 24;

/** mission craft targets: never sold */
export const KEPT_ITEMS = ['den', 'shield', 'gland', 'hideaway', 'mimic', 'dose', 'rainbow'];
const KEPT = new Set(KEPT_ITEMS);

/** one Pearl price per sellable satchel item. Common 1–2, uncommon 3–5, rare 8–15. */
export const SELL_PRICE = {
  kelp: 1, lettuce: 1, pebble: 1, moss: 1, snail: 1,
  shellhalf: 2, mussel: 2, shrimp: 2, worm: 2,
  coconut: 3, cap: 3,
  crab: 4, sponge: 4, beetle: 4, spawn: 4, propagule: 4,
  coral: 5, jar: 5, urchin: 5, anemone: 5,
  py: 8, pp: 8, pu: 8, pw: 8, pr: 8, pb: 8, pd: 8,
  inksac: 8, glow: 8,
  wrap: 9, bait: 9,
  ochre: 10, feast: 10, dyepy: 10, dyepp: 10, dyepu: 10, dyepw: 10, dyepr: 10, dyepb: 10, dyepd: 10,
  tonic: 11,
  fungi: 12, meal: 12,
  glowmix: 14,
};

export function clampPearls(n) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return 0;
  return Math.min(PEARL_MAX, Math.max(0, v));
}

export function isKept(id) { return KEPT.has(id); }

export function sellLine(q) {
  const pearls = `${q.total} ${q.total === 1 ? 'Pearl' : 'Pearls'}`;
  return `Sell ${q.n} ${q.name} for ${pearls}?`;
}

export function sellUnit(id) {
  if (!ALL_ITEMS.includes(id) || KEPT.has(id)) return 0;
  return SELL_PRICE[id] || 0;
}

/** How many of `id` would sell, and for how many Pearls. Does not change the satchel. */
export function sellQuote(inv, id, all = false) {
  const name = LORE[id]?.name || 'Item';
  if (!ALL_ITEMS.includes(id)) return { ok: false, reason: 'unknown', id, name, n: 0, unit: 0, total: 0, kept: false };
  if (KEPT.has(id) || !SELL_PRICE[id]) return { ok: false, reason: 'kept', id, name, n: 0, unit: 0, total: 0, kept: true };
  const have = inv?.count?.(id) || 0;
  const n = all ? have : Math.min(1, have);
  const unit = SELL_PRICE[id];
  return { ok: n > 0, reason: n > 0 ? 'ok' : 'empty', id, name, n, unit, total: unit * n, kept: false };
}

/**
 * Sell one, or every one, of a satchel item for Pearls.
 * Refuses Kept items, unknown ids, and a wallet that cannot take even one.
 * Returns the new wallet. Mutates the satchel only on success.
 */
export function sellItems(inv, pearls, id, all = false) {
  const havePearls = clampPearls(pearls);
  const q = sellQuote(inv, id, all);
  if (!q.ok) return { ok: false, pearls: havePearls, n: 0, total: 0, reason: q.reason };
  const room = PEARL_MAX - havePearls;
  const can = Math.min(q.n, Math.floor(room / q.unit));
  if (can < 1) return { ok: false, pearls: havePearls, n: 0, total: 0, reason: 'full' };
  if (!inv.take(id, can)) return { ok: false, pearls: havePearls, n: 0, total: 0, reason: 'empty' };
  return { ok: true, pearls: havePearls + q.unit * can, n: can, total: q.unit * can, reason: 'sold' };
}

/** percent off Coralhaven Pearl prices: 3% per rescued baby, capped at 30% */
export function shopDiscount(babies) {
  const n = Math.max(0, Math.floor(Number(babies) || 0));
  return Math.min(30, n * 3);
}

/** integer Pearl price after the baby discount. Zero stays zero. Anything else is at least 1. */
export function pearlPrice(base, babies) {
  const b = Math.max(0, Math.floor(Number(base) || 0));
  if (b <= 0) return 0;
  const off = shopDiscount(babies) / 100;
  return Math.max(1, Math.ceil(b * (1 - off)));
}

export const ARMOUR_TIERS = [
  { id: 'none', name: 'None', price: 0, cut: 0, swim: 1, bands: 0 },
  { id: 'light', name: 'Light', price: 300, cut: 0.1, swim: 1, bands: 1 },
  { id: 'medium', name: 'Medium', price: 900, cut: 0.2, swim: 1, bands: 2 },
  { id: 'heavy', name: 'Heavy', price: 2200, cut: 0.3, swim: 0.92, bands: 3 },
];
const ARMOUR_IDS = new Set(ARMOUR_TIERS.map((t) => t.id));

export function armourTier(id) {
  return ARMOUR_TIERS.find((t) => t.id === id) || ARMOUR_TIERS[0];
}

export function emptyArmour() {
  return { owned: ['none'], equipped: 'none' };
}

export function cleanArmour(raw) {
  const e = emptyArmour();
  const src = raw && Array.isArray(raw.owned) ? raw.owned : [];
  for (const id of src) {
    if (typeof id === 'string' && ARMOUR_IDS.has(id) && !e.owned.includes(id)) e.owned.push(id);
  }
  if (!e.owned.includes('none')) e.owned.unshift('none');
  const eq = raw && typeof raw.equipped === 'string' && e.owned.includes(raw.equipped) ? raw.equipped : 'none';
  e.equipped = eq;
  return e;
}

export function buyArmour(pearls, armour, id, babies) {
  const tier = armourTier(id);
  const next = cleanArmour(armour);
  const have = clampPearls(pearls);
  if (!tier || tier.id === 'none' || tier.price <= 0) return { ok: false, pearls: have, armour: next, cost: 0, reason: 'none' };
  if (next.owned.includes(id)) return { ok: false, pearls: have, armour: next, cost: 0, reason: 'owned' };
  const cost = pearlPrice(tier.price, babies);
  if (have < cost) return { ok: false, pearls: have, armour: next, cost, reason: 'poor' };
  next.owned.push(id);
  return { ok: true, pearls: have - cost, armour: next, cost, reason: 'bought' };
}

export function equipArmour(armour, id) {
  const next = cleanArmour(armour);
  if (!ARMOUR_IDS.has(id) || !next.owned.includes(id)) return { ok: false, armour: next };
  next.equipped = id;
  return { ok: true, armour: next };
}

export function armourCut(armour) {
  return armourTier(cleanArmour(armour).equipped).cut;
}

export function armourSwim(armour) {
  return armourTier(cleanArmour(armour).equipped).swim;
}

/** hidden shell armour, polish, perk and the shop tier, still capped at 0.92 */
export function combinedArmour(shell, polish, perk, shop) {
  const s = Number(shell) || 0;
  const p = Number(polish) || 0;
  const k = Number(perk) || 0;
  const h = Number(shop) || 0;
  return Math.min(0.92, s * (1 + p) + k + h);
}

export function emptyChest() { return []; }

export function cleanChest(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (const s of raw) {
    if (!s || typeof s.id !== 'string' || !ALL_ITEMS.includes(s.id)) continue;
    const n = Math.floor(Number(s.n));
    if (!Number.isFinite(n) || n < 1) continue;
    const prev = out.find((x) => x.id === s.id);
    if (prev) prev.n = Math.min(999, prev.n + Math.min(999, n));
    else if (out.length < CHEST_SLOTS) out.push({ id: s.id, n: Math.min(999, n) });
  }
  return out;
}

/**
 * Move one, or a whole stack, between the satchel and the chest.
 * dir 'in' = satchel to chest, 'out' = chest to satchel.
 * Mutates the satchel. Returns a new chest array.
 */
export function moveStack(inv, chest, id, dir, all = false) {
  const next = cleanChest(chest);
  if (!inv || !ALL_ITEMS.includes(id)) return { ok: false, chest: next, n: 0, reason: 'unknown' };
  if (dir === 'in') {
    const have = inv.count(id);
    if (have < 1) return { ok: false, chest: next, n: 0, reason: 'empty' };
    let slot = next.find((s) => s.id === id);
    if (!slot && next.length >= CHEST_SLOTS) return { ok: false, chest: next, n: 0, reason: 'full' };
    const room = 999 - (slot?.n || 0);
    const n = Math.min(all ? have : 1, room);
    if (n < 1) return { ok: false, chest: next, n: 0, reason: 'full' };
    if (!inv.take(id, n)) return { ok: false, chest: next, n: 0, reason: 'empty' };
    if (!slot) { slot = { id, n: 0 }; next.push(slot); }
    slot.n += n;
    return { ok: true, chest: next, n, reason: 'moved' };
  }
  const slot = next.find((s) => s.id === id);
  if (!slot) return { ok: false, chest: next, n: 0, reason: 'empty' };
  const n = all ? slot.n : 1;
  if (!inv.add(id, n)) return { ok: false, chest: next, n: 0, reason: 'unknown' };
  slot.n -= n;
  return { ok: true, chest: next.filter((s) => s.n > 0), n, reason: 'moved' };
}

