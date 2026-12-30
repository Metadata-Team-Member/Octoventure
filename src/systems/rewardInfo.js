// Mission reward lines for dialogue, the satchel and the hand-in toast. No DOM.
import { loreOf } from './items.js';
import { perkLabel } from './missions.js';

function itemName(id) {
  return loreOf(id)?.name || 'Something shiny';
}

/** Ordered reward rows: XP, items, perks, trophies. Empty groups are skipped. */
export function rewardEntries(reward) {
  const out = [];
  if (!reward) return out;
  const xp = reward.xp | 0;
  if (xp > 0) out.push({ icon: 'reward_xp', label: `+${xp} XP` });
  for (const it of reward.items || []) {
    if (!it?.id) continue;
    const n = it.n || 1;
    const name = itemName(it.id);
    out.push({ icon: it.id, label: n > 1 ? `${name} ×${n}` : name });
  }
  for (const id of reward.perks || []) {
    if (!id) continue;
    out.push({ icon: 'reward_perk', label: 'Perk: ' + perkLabel(id) });
  }
  for (const name of reward.trophies || []) {
    if (!name) continue;
    out.push({ icon: 'trophy', label: 'Trophy: ' + name });
  }
  return out;
}
