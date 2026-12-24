// Cosmetic pieces for the Home Plot. Bought with Pearls. They do not change how the octopus plays.
import { pearlPrice } from './market.js';

export const PLOT_DECOR = [
  { id: 'jellyLantern', name: 'Jelly lantern', price: 120, line: 'A soft glow beside the plot.' },
  { id: 'coralGarden', name: 'Coral garden', price: 200, line: 'A small anemone clump.' },
  { id: 'kelpBunting', name: 'Kelp bunting', price: 150, line: 'Flags strung across the plot.' },
  { id: 'pearlPath', name: 'Pearl path', price: 250, line: 'Pale stones underfoot.' },
  { id: 'miniFountain', name: 'Mini clam fountain', price: 600, line: 'A little clam and a pearl.' },
];

const KNOWN = new Set(PLOT_DECOR.map((d) => d.id));

export function plotDecorSpec(id) {
  return PLOT_DECOR.find((d) => d.id === id) || null;
}

/** Known ids only, no duplicates, at most 32. */
export function cleanPlotDecor(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const id of a) {
    if (typeof id !== 'string' || !KNOWN.has(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= 32) break;
  }
  return out;
}

export function buyPlotDecor(pearls, owned, id, babies) {
  const spec = plotDecorSpec(id);
  const have = cleanPlotDecor(owned);
  const wallet = Math.max(0, Math.floor(Number(pearls) || 0));
  if (!spec) return { ok: false, reason: 'unknown', pearls: wallet, owned: have };
  if (have.includes(id)) return { ok: false, reason: 'owned', pearls: wallet, owned: have };
  const price = pearlPrice(spec.price, babies);
  if (wallet < price) return { ok: false, reason: 'poor', pearls: wallet, owned: have, price };
  return { ok: true, pearls: wallet - price, owned: have.concat(id), price };
}
