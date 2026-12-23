// Reef stall trades. Pure data + logic, no Three.js.
import { ALL_ITEMS } from './items.js';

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

const BY_ID = Object.fromEntries(MARKET_GOODS.map((g) => [g.id, g]));
export const MARKET_IDS = MARKET_GOODS.map((g) => g.id);
const GOOD = new Set(MARKET_IDS);
const CHARMS = new Set(MARKET_GOODS.filter((g) => g.kind === 'charm').map((g) => g.id));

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
  if (!g || !inv || !stalls) return false;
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
