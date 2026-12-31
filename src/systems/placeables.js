// Placeable ids that are not satchel items: mission trophies and market decor.
import { ALL_ITEMS } from './items.js';
import { MARKET_GOODS } from './market.js';
import { MISSIONS, FINALE_REWARD } from './missions.js';

export const TROPHY_IDS = Object.freeze([...new Set([...MISSIONS.flatMap((m) => m.reward.trophies), ...FINALE_REWARD.trophies])]);
export const MARKET_DECOR_IDS = Object.freeze(MARKET_GOODS.filter((g) => g.kind === 'decor').map((g) => g.id));
const KEEP = new Set([...TROPHY_IDS, ...MARKET_DECOR_IDS]);
const EVENT_DECOR = new Set(['starpebble']);

export function isTrophy(id) { return TROPHY_IDS.includes(id); }
export function isKeep(id) { return KEEP.has(id) || EVENT_DECOR.has(id); }
export function isDecorId(id) { return typeof id === 'string' && (ALL_ITEMS.includes(id) || KEEP.has(id) || EVENT_DECOR.has(id)); }
