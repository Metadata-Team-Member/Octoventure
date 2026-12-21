// =====================================================================
//  Biome missions (pure data + logic, no three.js). Serializable on save v11.
//  States live in `states` only once accepted: active | ready_to_turn_in | completed.
//  A missing id is available when unlocked, otherwise locked.
// =====================================================================

export const NPCS = [
  { id: 'sea', name: 'Nana Pearl', role: 'Coral Elder', accent: '#FF6B6B' },
  { id: 'shore', name: 'Salty Sam', role: 'Surf Lifesaver', accent: '#FFD166' },
  { id: 'town', name: 'Tinker Baz', role: 'Backyard Tinkerer', accent: '#E0FBFC' },
  { id: 'bush', name: 'Ranger Wattle', role: 'Bush Naturalist', accent: '#F9C74F' },
  { id: 'outback', name: 'Ochre Ollie', role: 'Outback Explorer', accent: '#2EC4B6' },
  { id: 'waste', name: 'Alchemist Vesper', role: 'Crystal Alchemist', accent: '#FFE156' },
];

export const NPC_IDS = NPCS.map((n) => n.id);

const ORDER = {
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
  { id: 'chain_reef_relay', npc: 'town', turn: 'sea', title: 'The Great Aussie Post', blurb: 'Carry a shell parcel from Baz to Wattle, Ollie, and back to Pearl.', reward: reward(260, [], ['crawl'], ['Postman Octo']) },
  { id: 'finale_octo_council', npc: 'sea', turn: 'sea', title: 'Council of Six Tides', blurb: 'When every elder has a finished tale, return to Nana Pearl.', reward: reward(400, [], [], ['Grand Octoventure Crown', 'Six Tides Legend']) },
];

export const MISSION_IDS = MISSIONS.map((m) => m.id);
const BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));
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
  return { met: [], states: {}, progress: {}, pinned: null, perks: [], trophies: [] };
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
  if (status === 'ready_to_turn_in') return { shape: 'star', text: '★ Ready' };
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
  return true;
}

export function turnIn(state, id) {
  if (state.states[id] !== 'ready_to_turn_in') return null;
  const m = BY_ID[id];
  if (!m) return null;
  state.states[id] = 'completed';
  for (const p of m.reward.perks) if (!state.perks.includes(p)) state.perks.push(p);
  for (const t of m.reward.trophies) if (!state.trophies.includes(t)) state.trophies.push(t);
  return { id, xp: m.reward.xp, items: m.reward.items.slice(), perks: m.reward.perks.slice(), trophies: m.reward.trophies.slice() };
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
    if (b === 0 || b === 1 || b === 'sea' || b === 'shore' || payload.nearReef) markReady(state, 'ocean_first_den', out);
  }
  if (type === 'craft' && payload.id === 'shield' && active('shore_shell_shield')) ensure(state, 'shore_shell_shield').flags.crafted = true;
  if (type === 'craft' && active('town_pollen_brew') && (payload.id === 'bait' || (typeof payload.id === 'string' && payload.id.startsWith('dyep')))) {
    ensure(state, 'town_pollen_brew').flags.craft = true;
    maybePollen(state, out);
  }
  if (type === 'craft' && active('outback_feast_craft') && (payload.id === 'feast' || payload.id === 'meal')) markReady(state, 'outback_feast_craft', out);
  if (type === 'craft' && active('waste_glow_alchemy') && (payload.id === 'glowmix' || payload.id === 'rainbow')) markReady(state, 'waste_glow_alchemy', out);
  if (type === 'baby' && active('ocean_baby_tide')) markReady(state, 'ocean_baby_tide', out);
  if (type === 'poi' && payload.id === 'light' && active('shore_lighthouse_view')) markReady(state, 'shore_lighthouse_view', out);
  if (type === 'house' && active('town_pet_flap')) {
    const p = ensure(state, 'town_pet_flap');
    const id = String(payload.id || '');
    if (id && !p.bits.includes(id)) { p.bits.push(id); p.n = p.bits.length; }
    if (p.n >= 2) markReady(state, 'town_pet_flap', out);
  }
  if (type === 'maze' && active('town_hedge_dash') && (payload.wet ?? 0) >= 0.4) markReady(state, 'town_hedge_dash', out);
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
  if (type === 'rock' && active('outback_red_rock')) markReady(state, 'outback_red_rock', out);
  if (type === 'combat' && active('waste_apex_trial')) {
    const north = (typeof payload.band === 'number' ? payload.band : 0) >= 3 || payload.band === 'bush' || payload.band === 'outback' || payload.band === 'waste';
    const method = payload.method;
    if (north && (payload.tier ?? 0) >= 3 && APEX.has(payload.kind) && (method === 'venom' || method === 'dose' || method === 'camo')) {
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
      else if (i >= 0) p.flags.leg = RELAY[i + 1];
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
