// =====================================================================
//  Biome missions (pure data + logic, no three.js). Serializable on save v11.
//  States live in `states` only once accepted: active | ready_to_turn_in | completed.
//  A missing id is available when unlocked, otherwise locked.
// =====================================================================
import { MUD_FAR_Z, MUD_WEST_X } from './missionWhere.js';

export const NPCS = [
  { id: 'sea', name: 'Nana Pearl', role: 'Coral Elder', accent: '#FF6B6B' },
  { id: 'shore', name: 'Salty Sam', role: 'Surf Lifesaver', accent: '#FFD166' },
  { id: 'town', name: 'Tinker Baz', role: 'Backyard Tinkerer', accent: '#E0FBFC' },
  { id: 'bush', name: 'Ranger Wattle', role: 'Bush Naturalist', accent: '#F9C74F' },
  { id: 'outback', name: 'Ochre Ollie', role: 'Outback Explorer', accent: '#2EC4B6' },
  { id: 'waste', name: 'Alchemist Vesper', role: 'Crystal Alchemist', accent: '#FFE156' },
];

export const NPC_IDS = NPCS.map((n) => n.id);

export const ORDER = {
  sea: ['ocean_first_den', 'ocean_night_glow', 'ocean_baby_tide'],
  shore: ['shore_shell_shield', 'shore_gull_sneak', 'shore_lighthouse_view'],
  town: ['town_pet_flap', 'town_hedge_dash', 'town_pollen_brew'],
  bush: ['bush_dew_trail', 'bush_rain_dance', 'bush_predator_deter'],
  outback: ['outback_red_rock', 'outback_mud_sprint', 'outback_feast_craft'],
  waste: ['waste_glow_alchemy', 'waste_apex_trial', 'waste_drain_secret'],
};

const reward = (xp, items, perks, trophies) => ({ xp, items: items || [], perks: perks || [], trophies: trophies || [] });
const item = (id, n = 1) => ({ id, n });

export const MISSIONS = [
  { id: 'ocean_first_den', npc: 'sea', title: 'Shell Sweet Home', blurb: 'Craft a den and place it by the reef or the shore.', reward: reward(60, [], ['shell_compass'], ['Pearl Pin']) },
  { id: 'ocean_night_glow', npc: 'sea', title: 'Midnight Plankton Waltz', blurb: 'Swim through glowing night plankton for eight seconds.', reward: reward(85, [item('glow')], ['swim'], []) },
  { id: 'ocean_baby_tide', npc: 'sea', title: 'Little Lost Squirt', blurb: 'Rescue a lost baby octopus and come tell Nana Pearl.', reward: reward(110, [], ['shell'], ["Reef Elder's Blessing"]) },
  { id: 'shore_shell_shield', npc: 'shore', title: "Surf's Up, Shields Up", blurb: 'Craft a shell shield and hold still on the beach for three seconds.', reward: reward(80, [item('kelp', 2), item('crab', 2)], [], []) },
  { id: 'shore_gull_sneak', npc: 'shore', title: 'Dodge the Chip Thieves', blurb: 'Slip past two gulls or crabs on the shore in camouflage, without a hit.', reward: reward(100, [item('tonic')], [], ['Surf Cap']) },
  { id: 'shore_lighthouse_view', npc: 'shore', title: 'Top of the Light', blurb: 'Reach the lighthouse and look back over the shore.', reward: reward(130, [], ['sunny'], ['Lighthouse Postcard']) },
  { id: 'town_pet_flap', npc: 'town', title: 'Backyard House Guest', blurb: 'Slip through the flap of two different houses.', reward: reward(100, [item('jar'), item('cap', 2)], [], []) },
  { id: 'town_hedge_dash', npc: 'town', title: 'Maze Runner, Mate', blurb: 'Reach the hedge-maze centre while at least 40% wet.', reward: reward(140, [item('hideaway')], [], ['Golden Wrench']) },
  { id: 'town_pollen_brew', npc: 'town', title: 'Pollen & Paint', blurb: 'Brush three pollen colours and craft a dye or sweet bait.', reward: reward(125, [item('bait', 2)], ['dew'], []) },
  { id: 'bush_dew_trail', npc: 'bush', title: 'Sip Along the Creek', blurb: 'Sip dew from four land flowers in the bush.', reward: reward(115, [item('wrap')], [], []) },
  { id: 'bush_rain_dance', npc: 'bush', title: 'Gumleaf Rain Check', blurb: 'Meet the rain (or three bush puddles) and visit the rainforest.', reward: reward(145, [item('mimic')], [], ['Wattle Sprig']) },
  { id: 'bush_predator_deter', npc: 'bush', title: "Show 'Em the Rings", blurb: 'Deter or defeat two bush predators with venom or ink.', reward: reward(160, [item('gland')], [], ['Bush Ranger']) },
  { id: 'outback_red_rock', npc: 'outback', title: 'Heart of the Red Rock', blurb: 'Visit the big red rock and take in the view.', reward: reward(160, [item('meal')], [], ['Red Rock Postcard']) },
  { id: 'outback_mud_sprint', npc: 'outback', title: 'Mudflat Survivalist', blurb: 'Visit the mudflat and the red desert in one trip without drying out.', reward: reward(175, [item('inksac')], ['camo'], []) },
  { id: 'outback_feast_craft', npc: 'outback', title: 'Campfire Tucker', blurb: 'Craft a crab feast or a hearty meal.', reward: reward(165, [item('tonic', 2)], [], ['Slouch Hat']) },
  { id: 'waste_glow_alchemy', npc: 'waste', title: 'Sludge to Starlight', blurb: 'Craft glow mix or rainbow dust.', reward: reward(200, [item('dose')], [], []) },
  { id: 'waste_apex_trial', npc: 'waste', title: 'Apex of the North', blurb: 'Camouflage, venom, or a lethal dose against a tier-3 hunter up north.', reward: reward(230, [], ['venom'], ['Crystal Lantern']) },
  { id: 'waste_drain_secret', npc: 'waste', title: 'Echoes in the Drain', blurb: 'Look into the drain and find a rare thing or a shell.', reward: reward(210, [item('mimic'), item('feast')], [], []) },
  { id: 'chain_reef_relay', npc: 'town', turn: 'sea', secondary: true, title: 'The Great Aussie Post', blurb: 'Carry a shell parcel from Baz to Wattle, Ollie, and back to Pearl.', reward: reward(260, [], ['crawl'], ['Postman Octo']) },
  { id: 'finale_octo_council', npc: 'sea', turn: 'sea', secondary: true, title: 'Council of Six Tides', blurb: 'When every elder has a finished tale, return to Nana Pearl.', reward: reward(400, [], [], ['Grand Octoventure Crown', 'Six Tides Legend']) },
];

// Story trophies are kept outside the mission list: the story itself gives them.
export const FINALE_REWARD = reward(0, [], [], ['Reef Hero']);

/** Give a story reward once. Returns true if anything new was added. */
export function grantStoryReward(state, story) {
  if (!state || !Array.isArray(state.trophies)) return false;
  let added = false;
  for (const p of story.perks) if (!state.perks.includes(p)) { state.perks.push(p); added = true; }
  for (const t of story.trophies) if (!state.trophies.includes(t)) { state.trophies.push(t); added = true; }
  return added;
}

export const MISSION_IDS = MISSIONS.map((m) => m.id);
const BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

/** Ordered steps for every tale. Worked out from the same counters onEvent and tick already keep. */
const STEP_LIST = {
  ocean_first_den: [
    { id: 'pebbles', label: 'Pebbles', kind: 'have', item: 'pebble', n: 3, where: 'haven:pebble', hint: 'dive to the sandy floor in Coralhaven' },
    { id: 'shell', label: 'Half shell', kind: 'have', item: 'shellhalf', n: 1, where: 'haven:shellhalf', hint: 'dive to the sandy floor in Coralhaven' },
    { id: 'craft', label: 'Craft a Den in your Satchel', kind: 'craft', item: 'den' },
    { id: 'place', label: 'Place your Den', kind: 'event', event: 'den', n: 1, hint: 'on the Home Plot or by the shore', where: 'plot' },
    { id: 'back', label: 'Return to Nana Pearl', kind: 'turnin', npc: 'sea' },
  ],
  ocean_night_glow: [
    { id: 'glow', label: 'Swim through the night glow', kind: 'event', event: 'glow', n: 8, where: 'biome:sea', hint: 'in the night sea' },
    { id: 'back', label: 'Return to Nana Pearl', kind: 'turnin', npc: 'sea' },
  ],
  ocean_baby_tide: [
    { id: 'baby', label: 'Rescue a lost baby', kind: 'event', event: 'baby', n: 1, where: 'baby', hint: 'a lost baby octopus' },
    { id: 'back', label: 'Return to Nana Pearl', kind: 'turnin', npc: 'sea' },
  ],
  shore_shell_shield: [
    { id: 'craft', label: 'Craft a shell shield', kind: 'craft', item: 'shield' },
    { id: 'still', label: 'Hold still on the beach', kind: 'event', event: 'still', n: 3, where: 'biome:beach', hint: 'on the beach' },
    { id: 'back', label: 'Return to Salty Sam', kind: 'turnin', npc: 'shore' },
  ],
  shore_gull_sneak: [
    { id: 'sneak', label: 'Slip past gulls or crabs', kind: 'event', event: 'sneak', n: 2, where: 'biome:beach', hint: 'along the shore' },
    { id: 'back', label: 'Return to Salty Sam', kind: 'turnin', npc: 'shore' },
  ],
  shore_lighthouse_view: [
    { id: 'light', label: 'Reach the lighthouse', kind: 'event', event: 'light', n: 1, where: 'light' },
    { id: 'back', label: 'Return to Salty Sam', kind: 'turnin', npc: 'shore' },
  ],
  town_pet_flap: [
    { id: 'houses', label: 'Slip through two house flaps', kind: 'event', event: 'houses', n: 2, where: 'houses', hint: 'a house with a pet flap' },
    { id: 'back', label: 'Return to Tinker Baz', kind: 'turnin', npc: 'town' },
  ],
  town_hedge_dash: [
    { id: 'maze', label: 'Reach the hedge-maze centre', kind: 'event', event: 'maze', n: 1, where: 'maze' },
    { id: 'back', label: 'Return to Tinker Baz', kind: 'turnin', npc: 'town' },
  ],
  town_pollen_brew: [
    { id: 'pollen', label: 'Brush three pollen colours', kind: 'event', event: 'pollen', n: 3, where: 'flowers', hint: 'brush a flower' },
    { id: 'craft', label: 'Craft a dye or sweet bait', kind: 'craft', item: 'bait', alts: ['dye'] },
    { id: 'back', label: 'Return to Tinker Baz', kind: 'turnin', npc: 'town' },
  ],
  bush_dew_trail: [
    { id: 'dew', label: 'Sip dew from bush flowers', kind: 'event', event: 'dew', n: 4, where: 'biome:rainforest', hint: 'rainforest gully' },
    { id: 'back', label: 'Return to Ranger Wattle', kind: 'turnin', npc: 'bush' },
  ],
  bush_rain_dance: [
    { id: 'wet', label: 'Meet the rain or three bush puddles', kind: 'event', event: 'wet', n: 1, where: 'biome:rainforest', hint: 'rain, or puddles in the rainforest' },
    { id: 'forest', label: 'Visit the rainforest', kind: 'event', event: 'forest', n: 1, where: 'biome:rainforest', hint: 'the rainforest gully' },
    { id: 'back', label: 'Return to Ranger Wattle', kind: 'turnin', npc: 'bush' },
  ],
  bush_predator_deter: [
    { id: 'preds', label: 'Deter two bush predators', kind: 'event', event: 'predators', n: 2, where: 'biome:rainforest', hint: 'in the rainforest gully' },
    { id: 'back', label: 'Return to Ranger Wattle', kind: 'turnin', npc: 'bush' },
  ],
  outback_red_rock: [
    { id: 'rock', label: 'Visit the big red rock', kind: 'event', event: 'rock', n: 1, where: 'rock' },
    { id: 'back', label: 'Return to Ochre Ollie', kind: 'turnin', npc: 'outback' },
  ],
  outback_mud_sprint: [
    { id: 'mud', label: 'Cross the mudflat', kind: 'event', event: 'mud', n: 1 },
    { id: 'desert', label: 'Cross the red desert', kind: 'event', event: 'desert', n: 1 },
    { id: 'back', label: 'Return to Ochre Ollie', kind: 'turnin', npc: 'outback' },
  ],
  outback_feast_craft: [
    { id: 'craft', label: 'Craft a crab feast or a hearty meal', kind: 'craft', item: 'feast', alts: ['meal'] },
    { id: 'back', label: 'Return to Ochre Ollie', kind: 'turnin', npc: 'outback' },
  ],
  waste_glow_alchemy: [
    { id: 'craft', label: 'Craft glow mix or rainbow dust', kind: 'craft', item: 'glowmix', alts: ['rainbow'] },
    { id: 'back', label: 'Return to Alchemist Vesper', kind: 'turnin', npc: 'waste' },
  ],
  waste_apex_trial: [
    { id: 'apex', label: 'Face a northern hunter', kind: 'event', event: 'apex', n: 1 },
    { id: 'back', label: 'Return to Alchemist Vesper', kind: 'turnin', npc: 'waste' },
  ],
  waste_drain_secret: [
    { id: 'drain', label: 'Look into the drain', kind: 'event', event: 'drain', n: 1, where: 'drain' },
    { id: 'find', label: 'Find a rare thing or a shell', kind: 'event', event: 'find', n: 1 },
    { id: 'back', label: 'Return to Alchemist Vesper', kind: 'turnin', npc: 'waste' },
  ],
  chain_reef_relay: [
    { id: 'wattle', label: 'Hand the parcel to Ranger Wattle', kind: 'event', event: 'relay-bush', n: 1, where: 'npc:bush' },
    { id: 'ollie', label: 'Hand the parcel to Ochre Ollie', kind: 'event', event: 'relay-outback', n: 1, where: 'npc:outback' },
    { id: 'back', label: 'Return to Nana Pearl', kind: 'turnin', npc: 'sea' },
  ],
  finale_octo_council: [
    { id: 'council', label: 'Every elder has a finished tale', kind: 'event', event: 'council', n: 1 },
    { id: 'back', label: 'Return to Nana Pearl', kind: 'turnin', npc: 'sea' },
  ],
};
for (const m of MISSIONS) m.steps = STEP_LIST[m.id] || [];

const DYE_IDS = ['dyepy', 'dyepp', 'dyepu', 'dyepw', 'dyepr', 'dyepb', 'dyepd'];

function invCount(ctx, id) {
  if (!ctx || !id) return 0;
  if (typeof ctx.count === 'function') return Number(ctx.count(id)) || 0;
  if (ctx.counts && typeof ctx.counts === 'object') return Number(ctx.counts[id]) || 0;
  return 0;
}
function madeHas(ctx, id) {
  const made = ctx?.made;
  if (!made || !id) return false;
  if (typeof made.has === 'function') return made.has(id);
  if (Array.isArray(made)) return made.includes(id);
  return false;
}
function ownsCraft(state, missionId, step, ctx) {
  const items = [step.item, ...(step.alts || [])].filter(Boolean);
  for (const it of items) {
    if (it === 'dye') {
      if (DYE_IDS.some((id) => madeHas(ctx, id) || invCount(ctx, id) > 0)) return true;
      const made = ctx?.made;
      const list = made && typeof made[Symbol.iterator] === 'function' ? [...made] : [];
      if (list.some((k) => typeof k === 'string' && k.startsWith('dye'))) return true;
    } else if (madeHas(ctx, it) || invCount(ctx, it) > 0) return true;
  }
  const flags = state.progress?.[missionId]?.flags;
  if (flags?.crafted || flags?.craft) return true;
  return false;
}
function eventBits(state, missionId, step) {
  const p = state.progress?.[missionId];
  const need = step.n || 1;
  const n = p?.n || 0;
  const flags = p?.flags || {};
  let count = 0;
  switch (step.event) {
    case 'glow':
    case 'still':
    case 'sneak':
    case 'houses':
    case 'pollen':
    case 'dew':
    case 'predators':
      count = n;
      break;
    case 'relay-bush': count = n >= 2 ? 1 : 0; break;
    case 'relay-outback': count = n >= 3 ? 1 : 0; break;
    case 'wet': if (flags.wet) return { count: 1, need: 1, done: true }; if (flags.puddles > 0) return { count: Math.min(3, flags.puddles), need: 3, done: false }; count = 0; break;
    case 'forest': count = flags.forest ? 1 : 0; break;
    case 'mud': count = flags.mud ? 1 : 0; break;
    case 'desert': count = flags.desert ? 1 : 0; break;
    case 'drain': count = flags.drain ? 1 : 0; break;
    case 'find': count = flags.find ? 1 : 0; break;
    case 'den': count = flags.den ? 1 : 0; break;
    case 'baby': count = flags.baby ? 1 : 0; break;
    case 'light': count = flags.light ? 1 : 0; break;
    case 'maze': count = flags.maze ? 1 : 0; break;
    case 'rock': count = flags.rock ? 1 : 0; break;
    case 'apex': count = flags.apex ? 1 : 0; break;
    case 'council': count = NPC_IDS.every((npc) => npcHasCompleted(state, npc)) ? 1 : 0; break;
    default: count = 0;
  }
  const done = count >= need;
  return { count: done ? need : Math.min(need, count), need, done };
}

/**
 * Steps in order. Only the first unfinished step is current.
 * A `have` step stays ticked once a later step is done (crafting spends the pieces).
 * ctx: { count(id), made: Set|string[] }
 */
export function stepStatus(state, id, ctx) {
  const m = BY_ID[id];
  const steps = m?.steps || [];
  const st = state ? statusOf(state, id) : 'locked';
  const blank = (step) => ({
    id: step.id, label: step.label, kind: step.kind, npc: step.npc || null,
    where: step.where || (step.kind === 'turnin' && step.npc ? 'npc:' + step.npc : null),
    hint: step.hint || '', done: false, current: false, count: 0, need: step.n || 1,
  });
  if (!steps.length) return [];
  if (st !== 'active' && st !== 'ready_to_turn_in' && st !== 'completed') return steps.map(blank);
  const rows = steps.map((step) => {
    const row = blank(step);
    if (step.kind === 'have') {
      const need = step.n || 1;
      const count = invCount(ctx, step.item);
      row.need = need;
      row.count = Math.min(need, count);
      row.done = count >= need;
    } else if (step.kind === 'craft') {
      row.need = 1;
      row.done = ownsCraft(state, id, step, ctx);
      row.count = row.done ? 1 : 0;
    } else if (step.kind === 'event') {
      const bits = eventBits(state, id, step);
      row.need = bits.need; row.count = bits.count; row.done = bits.done;
    } else {
      row.need = 1; row.count = 0; row.done = false;
    }
    return row;
  });
  if (st === 'ready_to_turn_in' || st === 'completed') {
    for (const row of rows) if (row.kind !== 'turnin') { row.done = true; row.count = row.need; }
  }
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== 'have' || rows[i].done) continue;
    // Only a later craft or placement proves the pieces were gathered and then spent.
    // A later `have` step (the half shell) being done says nothing about the pebbles.
    if (rows.slice(i + 1).some((r) => r.done && r.kind !== 'turnin' && r.kind !== 'have')) {
      rows[i].done = true;
      rows[i].count = rows[i].need;
    }
  }
  if (st === 'completed') {
    for (const row of rows) if (row.kind === 'turnin') { row.done = true; row.count = row.need; }
  }
  let found = false;
  for (const row of rows) {
    row.current = !found && !row.done;
    if (row.current) found = true;
  }
  if (id === 'waste_glow_alchemy' && st === 'active') {
    const craft = rows.find((r) => r.kind === 'craft' && !r.done);
    if (craft) {
      const fungi = invCount(ctx, 'fungi');
      const pb = invCount(ctx, 'pb');
      if (fungi < 1) craft.where = 'ingredient:fungi';
      else if (pb < 1) craft.where = 'ingredient:pb';
      else craft.where = 'craft:glowmix';
      craft.hint = (fungi >= 1 && pb >= 1)
        ? 'Open your Satchel and craft Glow mix'
        : `Ghost fungi ${Math.min(1, fungi)}/1, Blue pollen ${Math.min(1, pb)}/1`;
    }
  }
  return rows;
}

/** At most four rows: recent done steps, the current one, and the next. */
export function visibleSteps(rows) {
  const list = rows || [];
  const i = list.findIndex((r) => r.current);
  if (i < 0) return list.filter((r) => r.done).slice(-4);
  const out = [...list.slice(0, i).filter((r) => r.done), list[i]];
  if (list[i + 1]) out.push(list[i + 1]);
  while (out.length > 4) out.shift();
  return out;
}

export function stepWhere(row) {
  if (!row || row.done) return null;
  return row.where || null;
}

export function stepText(row) {
  if (!row) return '';
  const show = row.kind === 'have' || row.need > 1;
  const n = show ? ` ${Math.min(row.need, Math.max(0, Math.floor(row.count)))}/${row.need}` : '';
  const hint = row.current && row.hint ? ` (${row.hint})` : '';
  return `${row.label}${n}${hint}`;
}

export function trackedId(state) {
  if (!state) return null;
  const states = state.states || {};
  let id = state.pinned;
  if (!id || (states[id] !== 'active' && states[id] !== 'ready_to_turn_in')) {
    id = Object.keys(states).find((k) => states[k] === 'active' || states[k] === 'ready_to_turn_in') || null;
  }
  return id || null;
}

/**
 * Remember which steps are already done. With sound false, only seed the set (no chime).
 * A batch that makes the hand-in step current plays one ready flourish, not a ding per row.
 */
export function noteStepCues(seen, state, ctx, audio, sound) {
  const next = seen instanceof Set ? seen : new Set();
  const ids = Object.keys(state?.states || {});
  if (!sound) {
    for (const id of ids) for (const row of stepStatus(state, id, ctx)) if (row.done) next.add(id + ':' + row.id);
    return { seen: next, dings: 0, ready: 0, nextLabel: '', pulsed: [] };
  }
  let dings = 0, ready = 0, nextLabel = '';
  const pulsed = [];
  for (const id of ids) {
    const rows = stepStatus(state, id, ctx);
    const fresh = [];
    for (const row of rows) {
      const key = id + ':' + row.id;
      if (!row.done) { next.delete(key); continue; }
      if (next.has(key)) continue;
      next.add(key);
      if (row.kind !== 'turnin') fresh.push(row);
    }
    if (!fresh.length) continue;
    const turn = rows.find((r) => r.kind === 'turnin');
    const cur = rows.find((r) => r.current);
    if (cur) nextLabel = stepText(cur);
    if (turn?.current) {
      ready += 1;
      audio?.stepReady?.();
      for (const row of fresh) pulsed.push(id + ':' + row.id);
    } else {
      for (const row of fresh) {
        dings += 1;
        audio?.stepDing?.();
        pulsed.push(id + ':' + row.id);
      }
    }
  }
  return { seen: next, dings, ready, nextLabel, pulsed };
}
export const PERK_IDS = ['shell_compass', 'swim', 'shell', 'sunny', 'dew', 'camo', 'venom', 'crawl'];
const PERK_SET = new Set(PERK_IDS);
// human-readable perk names for the Missions tab (never the internal ids)
export const PERK_LABEL = {
  shell_compass: 'Shell compass (shimmer toward unmet octopuses)',
  swim: 'Faster swimming underwater (+15%)',
  shell: 'Bonus shell defence',
  sunny: 'Slower drying in sunny weather',
  dew: 'Faster flower dew sipping (+15%)',
  camo: 'More camouflage energy (+10%)',
  venom: 'Faster venom recharge (-2 s)',
  crawl: 'Faster crawling on land (+10%)',
};
export function perkLabel(id) { return PERK_LABEL[id] || 'Mission perk'; }
const APEX = new Set(['cat', 'fox', 'goanna', 'eagle', 'dog']);
const RELAY = ['bush', 'outback', 'sea'];

export function missionById(id) { return BY_ID[id] || null; }
export function npcById(id) { return NPCS.find((n) => n.id === id) || null; }

export function emptyMissions() {
  return { met: [], states: {}, progress: {}, pinned: null, perks: [], trophies: [], nextNpc: null, nextFrom: null };
}

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** clamp a missions block so a damaged save cannot crash the game */
export function cleanMissions(raw) {
  const e = emptyMissions();
  if (!raw || typeof raw !== 'object') return e;
  const seen = new Set();
  if (Array.isArray(raw.met)) {
    for (const id of raw.met) {
      if (typeof id !== 'string' || !NPC_IDS.includes(id) || seen.has(id)) continue;
      seen.add(id); e.met.push(id);
      if (e.met.length >= 6) break;
    }
  }
  const src = raw.states && typeof raw.states === 'object' ? raw.states : {};
  for (const id of MISSION_IDS) {
    const st = src[id];
    if (st === 'active' || st === 'ready_to_turn_in' || st === 'completed') e.states[id] = st;
  }
  const pr = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};
  for (const id of MISSION_IDS) {
    if (!e.states[id]) continue;
    const p = pr[id];
    const bits = [];
    const flags = {};
    let n = 0;
    if (p && typeof p === 'object') {
      n = Math.round(num(p.n, 0, 999, 0) * 1000) / 1000;
      if (Array.isArray(p.bits)) {
        for (const b of p.bits) {
          if (typeof b === 'string' && b.length > 0 && b.length <= 40) bits.push(b);
          if (bits.length >= 24) break;
        }
      }
      if (p.flags && typeof p.flags === 'object') {
        for (const k of Object.keys(p.flags)) {
          if (!/^[A-Za-z0-9_]+$/.test(k) || k.length > 24) continue;
          const v = p.flags[k];
          if (typeof v === 'boolean') flags[k] = v;
          else if (typeof v === 'number' && Number.isFinite(v)) flags[k] = Math.round(num(v, 0, 999, 0) * 1000) / 1000;
          else if (typeof v === 'string' && v.length <= 24 && /^[A-Za-z0-9_-]+$/.test(v)) flags[k] = v;
          if (Object.keys(flags).length >= 12) break;
        }
      }
    }
    e.progress[id] = { n, bits, flags };
  }
  e.pinned = typeof raw.pinned === 'string' && MISSION_IDS.includes(raw.pinned) ? raw.pinned : null;
  if (Array.isArray(raw.perks)) for (const id of raw.perks) { if (PERK_SET.has(id) && !e.perks.includes(id)) e.perks.push(id); }
  if (Array.isArray(raw.trophies)) {
    for (const t of raw.trophies) {
      if (typeof t === 'string' && t.length > 0 && t.length <= 48) e.trophies.push(t);
      if (e.trophies.length >= 40) break;
    }
  }
  const hadNext = Object.prototype.hasOwnProperty.call(raw, 'nextNpc');
  if (!hadNext) {
    const anyDone = MISSION_IDS.some((id) => e.states[id] === 'completed');
    const anyLive = MISSION_IDS.some((id) => e.states[id] === 'active' || e.states[id] === 'ready_to_turn_in');
    if (anyDone && !anyLive) {
      let from = null;
      for (const id of MISSION_IDS) if (e.states[id] === 'completed') from = BY_ID[id].turn || BY_ID[id].npc;
      e.nextNpc = nextGiver(e, from);
    } else e.nextNpc = null;
  } else {
    e.nextNpc = typeof raw.nextNpc === 'string' && NPC_IDS.includes(raw.nextNpc) ? raw.nextNpc : null;
  }
  e.nextFrom = typeof raw.nextFrom === 'string' && NPC_IDS.includes(raw.nextFrom) ? raw.nextFrom : null;
  if (e.nextNpc && !hasOffer(e, e.nextNpc)) {
    const again = nextGiver(e, e.nextNpc);
    e.nextNpc = again && hasOffer(e, again) ? again : null;
  }
  return e;
}

export function biomeDoneCount(state) {
  let n = 0;
  for (const npc of NPC_IDS) for (const id of ORDER[npc]) if (state.states[id] === 'completed') n++;
  return n;
}

export function npcHasCompleted(state, npc) {
  return (ORDER[npc] || []).some((id) => state.states[id] === 'completed');
}

export function isUnlocked(state, id) {
  if (id === 'chain_reef_relay') return biomeDoneCount(state) >= 2;
  if (id === 'finale_octo_council') return NPC_IDS.every((n) => npcHasCompleted(state, n));
  const m = BY_ID[id];
  if (!m) return false;
  const list = ORDER[m.npc] || [];
  const i = list.indexOf(id);
  if (i <= 0) return true;
  return state.states[list[i - 1]] === 'completed';
}

export function statusOf(state, id) {
  const st = state.states[id];
  if (st === 'active' || st === 'ready_to_turn_in' || st === 'completed') return st;
  return isUnlocked(state, id) ? 'available' : 'locked';
}

export function badgeFor(status) {
  if (status === 'available') return { shape: 'diamond', text: '! New' };
  if (status === 'active') return { shape: 'square', text: '? In Progress' };
  if (status === 'ready_to_turn_in') return { shape: 'star', text: 'Ready' };   // the star shape is drawn once by CSS (.shape-star::before)
  if (status === 'completed') return { shape: 'check', text: '✓ Completed' };
  return { shape: 'dot', text: 'Locked' };
}

function giver(id) { return BY_ID[id]?.npc; }
function turnNpc(id) { return BY_ID[id]?.turn || BY_ID[id]?.npc; }

function activeBiomeCount(state) {
  let n = 0;
  for (const npc of NPC_IDS) for (const id of ORDER[npc]) {
    const st = state.states[id];
    if (st === 'active' || st === 'ready_to_turn_in') n++;
  }
  return n;
}

function npcBusy(state, npc) {
  return (ORDER[npc] || []).some((id) => {
    const st = state.states[id];
    return st === 'active' || st === 'ready_to_turn_in';
  });
}

export function canAccept(state, id) {
  if (statusOf(state, id) !== 'available') return false;
  if (id === 'chain_reef_relay' || id === 'finale_octo_council') return true;
  const m = BY_ID[id];
  if (!m || npcBusy(state, m.npc)) return false;
  if (activeBiomeCount(state) >= 6) return false;
  return true;
}

function ensure(state, id) {
  if (!state.progress[id]) state.progress[id] = { n: 0, bits: [], flags: {} };
  return state.progress[id];
}

function markReady(state, id, out) {
  if (state.states[id] !== 'active') return;
  state.states[id] = 'ready_to_turn_in';
  out.push(id);
}

export function accept(state, id) {
  if (!canAccept(state, id)) return false;
  ensure(state, id);
  if (id === 'finale_octo_council') state.states[id] = 'ready_to_turn_in';
  else state.states[id] = 'active';
  if (id === 'chain_reef_relay') {
    const p = state.progress[id];
    p.n = 1;
    p.flags.leg = 'bush';
  }
  state.nextNpc = null;
  state.nextFrom = null;
  return true;
}

export function turnIn(state, id) {
  if (state.states[id] !== 'ready_to_turn_in') return null;
  const m = BY_ID[id];
  if (!m) return null;
  state.states[id] = 'completed';
  if (state.pinned === id) state.pinned = null;
  for (const p of m.reward.perks) if (!state.perks.includes(p)) state.perks.push(p);
  for (const t of m.reward.trophies) if (!state.trophies.includes(t)) state.trophies.push(t);
  state.nextFrom = m.turn || m.npc;
  state.nextNpc = nextGiver(state, state.nextFrom);
  return { id, xp: m.reward.xp, items: m.reward.items.slice(), perks: m.reward.perks.slice(), trophies: m.reward.trophies.slice() };
}

const NPC_PLACE = {
  sea: 'back in Coralhaven',
  shore: 'on the shore',
  town: 'in town',
  bush: 'in the bush',
  outback: 'in the outback',
  waste: 'in the wasteland',
};

export function npcPlace(id) { return NPC_PLACE[id] || 'nearby'; }

function hasOffer(state, npc) {
  for (const id of ORDER[npc] || []) if (canAccept(state, id)) return true;
  for (const m of MISSIONS) if (m.npc === npc && canAccept(state, m.id)) return true;
  return false;
}

/** The next octopus with a tale, staying with fromNpc while they still have one. */
export function nextGiver(state, fromNpc) {
  if (!state) return null;
  const localLeft = (npc) => (ORDER[npc] || []).some((id) => canAccept(state, id));
  if (fromNpc && localLeft(fromNpc)) return fromNpc;
  if (fromNpc === 'town' && canAccept(state, 'chain_reef_relay')) return 'town';
  if (fromNpc === 'sea' && canAccept(state, 'finale_octo_council')) return 'sea';
  if (canAccept(state, 'finale_octo_council')) return 'sea';
  const idx = NPC_IDS.indexOf(fromNpc);
  const start = idx < 0 ? 0 : idx + 1;
  for (let k = 0; k < NPC_IDS.length; k++) {
    const npc = NPC_IDS[(start + k) % NPC_IDS.length];
    if (hasOffer(state, npc)) return npc;
  }
  return null;
}

/** The stored next friend, recomputed when that octopus no longer has a tale. */
export function activeNext(state) {
  if (!state || state.nextNpc == null) return null;
  if (!NPC_IDS.includes(state.nextNpc) || !hasOffer(state, state.nextNpc)) {
    const again = nextGiver(state, state.nextNpc);
    state.nextNpc = again && hasOffer(state, again) ? again : null;
    if (!state.nextNpc) state.nextFrom = null;
  }
  return state.nextNpc;
}

export function meet(state, npcId) {
  if (!NPC_IDS.includes(npcId) || state.met.includes(npcId)) return false;
  state.met.push(npcId);
  return true;
}

function bandIs(payload, id, index) {
  return payload.band === id || payload.band === index;
}

function maybePollen(state, out) {
  const p = state.progress.town_pollen_brew;
  if (p && (p.n || 0) >= 3 && p.flags.craft) markReady(state, 'town_pollen_brew', out);
}
function maybeRain(state, out) {
  const p = state.progress.bush_rain_dance;
  if (p && p.flags.wet && p.flags.forest) markReady(state, 'bush_rain_dance', out);
}
function maybeDrain(state, out) {
  const p = state.progress.waste_drain_secret;
  if (p && p.flags.drain && p.flags.find) markReady(state, 'waste_drain_secret', out);
}

/** objective events. Returns ids that just became ready to turn in. */
export function onEvent(state, type, payload = {}) {
  const out = [];
  const active = (id) => state.states[id] === 'active';
  if (type === 'den' && active('ocean_first_den')) {
    const b = payload.band;
    if (b === 0 || b === 1 || b === 'sea' || b === 'shore' || payload.nearReef) { ensure(state, 'ocean_first_den').flags.den = true; markReady(state, 'ocean_first_den', out); }
  }
  if (type === 'craft' && payload.id === 'shield' && active('shore_shell_shield')) ensure(state, 'shore_shell_shield').flags.crafted = true;
  if (type === 'craft' && active('town_pollen_brew') && (payload.id === 'bait' || (typeof payload.id === 'string' && payload.id.startsWith('dyep')))) {
    ensure(state, 'town_pollen_brew').flags.craft = true;
    maybePollen(state, out);
  }
  if (type === 'craft' && active('outback_feast_craft') && (payload.id === 'feast' || payload.id === 'meal')) markReady(state, 'outback_feast_craft', out);
  if (type === 'craft' && active('waste_glow_alchemy') && (payload.id === 'glowmix' || payload.id === 'rainbow')) markReady(state, 'waste_glow_alchemy', out);
  if (type === 'baby' && active('ocean_baby_tide')) { ensure(state, 'ocean_baby_tide').flags.baby = true; markReady(state, 'ocean_baby_tide', out); }
  if (type === 'poi' && payload.id === 'light' && active('shore_lighthouse_view')) { ensure(state, 'shore_lighthouse_view').flags.light = true; markReady(state, 'shore_lighthouse_view', out); }
  if (type === 'house' && active('town_pet_flap')) {
    const p = ensure(state, 'town_pet_flap');
    const id = String(payload.id || '');
    if (id && !p.bits.includes(id)) { p.bits.push(id); p.n = p.bits.length; }
    if (p.n >= 2) markReady(state, 'town_pet_flap', out);
  }
  if (type === 'maze' && active('town_hedge_dash') && (payload.wet ?? 0) >= 0.4) { ensure(state, 'town_hedge_dash').flags.maze = true; markReady(state, 'town_hedge_dash', out); }
  if (type === 'pollen' && active('town_pollen_brew')) {
    const p = ensure(state, 'town_pollen_brew');
    const id = String(payload.id || '');
    if (id && !p.bits.includes(id)) { p.bits.push(id); p.n = p.bits.length; }
    maybePollen(state, out);
  }
  if (type === 'dew' && active('bush_dew_trail') && (bandIs(payload, 'bush', 3) || payload.land !== false)) {
    if (payload.band == null || bandIs(payload, 'bush', 3)) {
      const p = ensure(state, 'bush_dew_trail');
      p.n = Math.min(4, (p.n || 0) + (payload.n || 1));
      if (p.n >= 4) markReady(state, 'bush_dew_trail', out);
    }
  }
  if ((type === 'weather' || type === 'rain') && active('bush_rain_dance')) {
    ensure(state, 'bush_rain_dance').flags.wet = true;
    maybeRain(state, out);
  }
  if (type === 'puddle' && active('bush_rain_dance') && bandIs(payload, 'bush', 3)) {
    const p = ensure(state, 'bush_rain_dance');
    p.flags.puddles = Math.min(3, (p.flags.puddles || 0) + 1);
    if (p.flags.puddles >= 3) p.flags.wet = true;
    maybeRain(state, out);
  }
  if (type === 'biome' && payload.id === 'rainforest' && active('bush_rain_dance')) {
    ensure(state, 'bush_rain_dance').flags.forest = true;
    maybeRain(state, out);
  }
  if (type === 'biome' && active('outback_mud_sprint') && (payload.id === 'mudflat' || payload.id === 'desert')) {
    const p = ensure(state, 'outback_mud_sprint');
    if (payload.id === 'mudflat') p.flags.mud = true;
    if (payload.id === 'desert') p.flags.desert = true;
    if (p.flags.mud && p.flags.desert) markReady(state, 'outback_mud_sprint', out);
  }
  if (type === 'dried' && active('outback_mud_sprint')) {
    const p = ensure(state, 'outback_mud_sprint');
    p.flags.mud = false; p.flags.desert = false;
  }
  if (type === 'combat' && active('bush_predator_deter') && bandIs(payload, 'bush', 3) && (payload.method === 'venom' || payload.method === 'ink')) {
    const p = ensure(state, 'bush_predator_deter');
    const key = String(payload.key || payload.kind || p.bits.length);
    if (!p.bits.includes(key)) { p.bits.push(key); p.n = p.bits.length; }
    if (p.n >= 2) markReady(state, 'bush_predator_deter', out);
  }
  if (type === 'rock' && active('outback_red_rock')) { ensure(state, 'outback_red_rock').flags.rock = true; markReady(state, 'outback_red_rock', out); }
  if (type === 'combat' && active('waste_apex_trial')) {
    const north = (typeof payload.band === 'number' ? payload.band : 0) >= 3 || payload.band === 'bush' || payload.band === 'outback' || payload.band === 'waste';
    const method = payload.method;
    if (north && (payload.tier ?? 0) >= 3 && APEX.has(payload.kind) && (method === 'venom' || method === 'dose' || method === 'camo')) {
      ensure(state, 'waste_apex_trial').flags.apex = true;
      markReady(state, 'waste_apex_trial', out);
    }
  }
  if (type === 'poi' && payload.id === 'drain' && active('waste_drain_secret')) {
    ensure(state, 'waste_drain_secret').flags.drain = true;
    maybeDrain(state, out);
  }
  if ((type === 'rare' || type === 'shell') && active('waste_drain_secret')) {
    ensure(state, 'waste_drain_secret').flags.find = true;
    maybeDrain(state, out);
  }
  if (type === 'sneak' && active('shore_gull_sneak')) {
    const p = ensure(state, 'shore_gull_sneak');
    const key = String(payload.key || '');
    if (key && !p.bits.includes(key)) { p.bits.push(key); p.n = p.bits.length; }
    if (p.n >= 2) markReady(state, 'shore_gull_sneak', out);
  }
  if (type === 'hit' && active('shore_gull_sneak')) {
    const p = ensure(state, 'shore_gull_sneak');
    p.n = 0; p.bits = [];
  }
  if (type === 'relay' && active('chain_reef_relay')) {
    const p = ensure(state, 'chain_reef_relay');
    const next = p.flags.leg;
    if (payload.npc && payload.npc === next) {
      const i = RELAY.indexOf(next);
      p.n = i + 2;
      if (next === 'sea') markReady(state, 'chain_reef_relay', out);
      else if (i >= 0) {
        p.flags.leg = RELAY[i + 1];
        if (next === 'outback') markReady(state, 'chain_reef_relay', out);
      }
    }
  }
  return out;
}

/** continuous objectives (night swim, holding still, weather, vistas). */
export function tick(state, dt, ctx = {}) {
  const out = [];
  if (state.states.ocean_night_glow === 'active' && ctx.night && ctx.sea && ctx.glow) {
    const p = ensure(state, 'ocean_night_glow');
    p.n = Math.min(8, (p.n || 0) + dt);
    if (p.n >= 8) markReady(state, 'ocean_night_glow', out);
  }
  if (state.states.shore_shell_shield === 'active') {
    const p = ensure(state, 'shore_shell_shield');
    if (p.flags.crafted && ctx.shore && ctx.still) {
      p.n = Math.min(3, (p.n || 0) + dt);
      if (p.n >= 3) markReady(state, 'shore_shell_shield', out);
    }
  }
  if (state.states.bush_rain_dance === 'active' && (ctx.raining || ctx.storm)) out.push(...onEvent(state, 'weather', {}));
  if (state.states.bush_rain_dance === 'active' && ctx.biome === 'rainforest') out.push(...onEvent(state, 'biome', { id: 'rainforest' }));
  if (state.states.outback_red_rock === 'active' && ctx.nearRock) out.push(...onEvent(state, 'rock', {}));
  if (state.states.outback_mud_sprint === 'active') {
    if (ctx.dried) out.push(...onEvent(state, 'dried', {}));
    else if (ctx.biome === 'mudflat' || ctx.biome === 'desert') out.push(...onEvent(state, 'biome', { id: ctx.biome }));
  }
  return out;
}

export function progressLabel(state, id) {
  const st = statusOf(state, id);
  if (st === 'locked') return 'Locked';
  if (st === 'available') return 'New';
  if (st === 'completed') return 'Done';
  if (st === 'ready_to_turn_in') return 'Ready';
  const p = state.progress[id];
  if (!p) return 'In progress';
  switch (id) {
    case 'ocean_night_glow': return `${Math.floor(p.n || 0)} / 8 s`;
    case 'shore_shell_shield': return `${Math.floor(p.n || 0)} / 3 s`;
    case 'shore_gull_sneak': return `${p.n || 0} / 2 sneaks`;
    case 'town_pet_flap': return `${p.n || 0} / 2 houses`;
    case 'town_pollen_brew': return `${Math.min(3, p.n || 0)} / 3 colours`;
    case 'bush_dew_trail': return `${p.n || 0} / 4 flowers`;
    case 'bush_predator_deter': return `${p.n || 0} / 2 predators`;
    case 'outback_mud_sprint': return `${(p.flags?.mud ? 1 : 0) + (p.flags?.desert ? 1 : 0)} / 2 places`;
    case 'chain_reef_relay': return `${p.n || 0} / 4 stops`;
    default: return 'In progress';
  }
}

/** floating ! or star, only for a mission this NPC can hand out or take back */
export function npcMark(state, npcId) {
  const ids = [...(ORDER[npcId] || [])];
  if (npcId === 'town') ids.push('chain_reef_relay');
  if (npcId === 'sea') ids.push('chain_reef_relay', 'finale_octo_council');
  for (const id of ids) {
    if (statusOf(state, id) === 'ready_to_turn_in' && turnNpc(id) === npcId) return '★';
  }
  for (const id of ids) {
    if (statusOf(state, id) === 'available' && giver(id) === npcId && canAccept(state, id)) return '!';
  }
  return '';
}

export function mapPins(state, camps, seen) {
  const out = [];
  if (!state) return out;
  for (const c of camps || []) {
    if (!state.met.includes(c.id)) continue;
    if (seen && !seen(c.x, c.z)) continue;
    out.push({ x: c.x, z: c.z, mark: npcMark(state, c.id) });
  }
  return out;
}

export function npcMissionIds(npcId) { return (ORDER[npcId] || []).slice(); }

export function pickOffer(state, npcId) {
  const ids = [...(ORDER[npcId] || [])];
  if (npcId === 'town') ids.push('chain_reef_relay');
  if (npcId === 'sea') ids.push('chain_reef_relay', 'finale_octo_council');
  for (const id of ids) if (statusOf(state, id) === 'ready_to_turn_in' && turnNpc(id) === npcId) return { id, mode: 'turnin' };
  for (const id of ids) if (statusOf(state, id) === 'available' && giver(id) === npcId && canAccept(state, id)) return { id, mode: 'offer' };
  if (state.states.chain_reef_relay === 'active') {
    const leg = state.progress.chain_reef_relay?.flags?.leg;
    if (npcId === 'town' || npcId === leg) return { id: 'chain_reef_relay', mode: 'remind' };
  }
  for (const id of ORDER[npcId] || []) if (state.states[id] === 'active') return { id, mode: 'remind' };
  return { id: null, mode: 'banter' };
}

/** Sync active craft missions when the player already crafted the item before accepting. Returns newly ready ids. */
export function reconcileCrafts(state, ctx) {
  const out = [];
  if (!state || !ctx) return out;
  const active = (id) => state.states?.[id] === 'active';
  const hasStepCraft = (id) => {
    const step = (BY_ID[id]?.steps || []).find((s) => s.kind === 'craft');
    return step ? ownsCraft(state, id, step, ctx) : false;
  };
  if (active('shore_shell_shield') && hasStepCraft('shore_shell_shield')) {
    ensure(state, 'shore_shell_shield').flags.crafted = true;
  }
  if (active('town_pollen_brew') && hasStepCraft('town_pollen_brew')) {
    ensure(state, 'town_pollen_brew').flags.craft = true;
    maybePollen(state, out);
  }
  if (active('outback_feast_craft') && hasStepCraft('outback_feast_craft')) {
    markReady(state, 'outback_feast_craft', out);
  }
  if (active('waste_glow_alchemy') && hasStepCraft('waste_glow_alchemy')) {
    markReady(state, 'waste_glow_alchemy', out);
  }
  return out;
}
