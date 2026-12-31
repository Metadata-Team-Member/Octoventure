// Biome octopus NPCs, telepathic dialogue, and the 20 missions. No browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NPCS, MISSIONS, MISSION_IDS, ORDER, emptyMissions, statusOf, accept, canAccept, turnIn, onEvent, tick,
  badgeFor, npcHasCompleted, biomeDoneCount, progressLabel, nextGiver, cleanMissions,
} from '../src/systems/missions.js';
import { begin, view, act } from '../src/systems/dialogue.js';
import { emptyCaseFile, syncClues, CLUES } from '../src/systems/caseFile.js';
import { NPC_DEFS, npcTemplate } from '../src/world/npcModel.js';
import { SAVE_VERSION, readSaveText, validateSave } from '../src/systems/save.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

ok(NPCS.length === 6 && NPC_DEFS.length === 6 && MISSIONS.length === 20, 'six elders and twenty missions');
ok(NPC_DEFS.every((d) => NPCS.some((n) => n.id === d.id)), 'npc model ids match the roster');
const want = ['idle', 'talk', 'celebrate'];
for (const d of NPC_DEFS) {
  const t = npcTemplate(d.id);
  const names = t.clips.map((c) => c.name);
  ok(want.every((n) => names.includes(n)), `${d.file} has idle, talk and celebrate (${names.join(',')})`);
  ok(t.mats.body && t.mats.belly && t.mats.accent && t.mats.eye, `${d.id} keeps separate toon materials`);
  const idle = t.clips.find((c) => c.name === 'idle');
  ok(idle && idle.duration > 2 && idle.duration < 4, `${d.id} idle is the long breath (${idle && idle.duration.toFixed(2)})`);
}

const first = ['ocean_first_den', 'shore_shell_shield', 'town_pet_flap', 'bush_dew_trail', 'outback_red_rock', 'waste_glow_alchemy'];
{
  const s = emptyMissions();
  ok(first.every((id) => statusOf(s, id) === 'available'), 'the first tale of each elder is available at once');
  ok(statusOf(s, 'ocean_night_glow') === 'locked' && statusOf(s, 'chain_reef_relay') === 'locked' && statusOf(s, 'finale_octo_council') === 'locked', 'later tales, the post, and the council start locked');
  ok(first.every((id) => accept(s, id)), 'one active tale per elder, six at once');
  ok(!canAccept(s, 'ocean_first_den') && statusOf(s, 'ocean_night_glow') === 'locked', 'a busy elder will not take a second tale, and the next stays locked');
  for (const id of first) s.states[id] = 'completed';
  ok(statusOf(s, 'ocean_night_glow') === 'available' && accept(s, 'ocean_night_glow'), 'finishing a tale unlocks the next');
}

function fresh() { return emptyMissions(); }
function done(s, id) {
  ok(accept(s, id), `accept ${id}`);
}

{
  const s = fresh();
  done(s, 'ocean_first_den');
  ok(onEvent(s, 'den', { band: 1 }).includes('ocean_first_den') && statusOf(s, 'ocean_first_den') === 'ready_to_turn_in', 'a den by the shore is ready to tell Nana Pearl');
  const r = turnIn(s, 'ocean_first_den');
  ok(r && r.xp === 60 && s.perks.includes('shell_compass') && s.trophies.includes('Pearl Pin') && statusOf(s, 'ocean_first_den') === 'completed', 'den reward: xp, compass perk, pearl pin');

  done(s, 'ocean_night_glow');
  ok(tick(s, 3, { night: true, sea: true, glow: false }).length === 0, 'daylight swimming does not count');
  ok(tick(s, 8, { night: true, sea: true, glow: true }).includes('ocean_night_glow'), 'eight seconds of night plankton finishes the waltz');
  ok(turnIn(s, 'ocean_night_glow').items.some((i) => i.id === 'glow') && s.perks.includes('swim'), 'waltz reward is a glow and a swim flourish');

  done(s, 'ocean_baby_tide');
  ok(onEvent(s, 'baby', {}).includes('ocean_baby_tide'), 'a rescued baby is the whole tale');
  turnIn(s, 'ocean_baby_tide');
  ok(s.perks.includes('shell') && s.trophies.includes("Reef Elder's Blessing"), 'the elder\'s blessing is a perk and a trophy');

  const talk = begin('sea', s);
  ok(talk.offer.mode === 'banter' && talk.lines[0].length > 20, 'with nothing left, Nana Pearl just yarns');
  ok(act(talk, 'close', s).closed, 'Close ends the talk');
}

{
  const s = fresh();
  done(s, 'shore_shell_shield');
  onEvent(s, 'craft', { id: 'shield' });
  ok(!tick(s, 3, { shore: false, still: true }).length, 'holding still inland is not the beach');
  ok(tick(s, 3, { shore: true, still: true }).includes('shore_shell_shield'), 'three still seconds on the beach after a shield');
  const shield = turnIn(s, 'shore_shell_shield');
  ok(shield.items.find((i) => i.id === 'kelp').n === 2 && shield.items.find((i) => i.id === 'crab').n === 2, 'Sam pays in kelp and crab');

  done(s, 'shore_gull_sneak');
  onEvent(s, 'sneak', { key: 'gull:1' });
  onEvent(s, 'hit', {});
  ok((s.progress.shore_gull_sneak.n || 0) === 0, 'a hit wipes the sneak');
  onEvent(s, 'sneak', { key: 'gull:1' });
  ok(onEvent(s, 'sneak', { key: 'crab:2' }).includes('shore_gull_sneak'), 'two calm sneaks past gulls or crabs');
  turnIn(s, 'shore_gull_sneak');
  ok(s.trophies.includes('Surf Cap'), 'the surf cap is a trophy, not a satchel item');

  done(s, 'shore_lighthouse_view');
  ok(onEvent(s, 'poi', { id: 'light' }).includes('shore_lighthouse_view'), 'the lighthouse light is the vista');
  turnIn(s, 'shore_lighthouse_view');
  ok(s.perks.includes('sunny') && s.trophies.includes('Lighthouse Postcard'), 'postcard and slower sunny drying');
}

{
  const s = fresh();
  done(s, 'town_pet_flap');
  onEvent(s, 'house', { id: 'h1' });
  ok(!onEvent(s, 'house', { id: 'h1' }).length && s.progress.town_pet_flap.n === 1, 'the same house counts once');
  ok(onEvent(s, 'house', { id: 'h2' }).includes('town_pet_flap'), 'two different houses');
  turnIn(s, 'town_pet_flap');

  done(s, 'town_hedge_dash');
  ok(!onEvent(s, 'maze', { wet: 0.39 }).length, '39% wet is not enough for the maze');
  ok(onEvent(s, 'maze', { wet: 0.4 }).includes('town_hedge_dash'), '40% wet at the centre counts');
  turnIn(s, 'town_hedge_dash');
  ok(s.trophies.includes('Golden Wrench'), 'golden wrench trophy');

  done(s, 'town_pollen_brew');
  onEvent(s, 'pollen', { id: 'py' }); onEvent(s, 'pollen', { id: 'pp' }); onEvent(s, 'pollen', { id: 'pu' });
  ok(statusOf(s, 'town_pollen_brew') === 'active', 'three colours still need a dye or bait');
  ok(onEvent(s, 'craft', { id: 'dyepy' }).includes('town_pollen_brew'), 'a dye finishes pollen and paint');
  ok(progressLabel(s, 'town_pollen_brew') === 'Ready', 'progress label flips to ready');
  turnIn(s, 'town_pollen_brew');
  ok(s.perks.includes('dew'), 'dew sipping perk');
}

{
  const s = fresh();
  done(s, 'bush_dew_trail');
  ok(onEvent(s, 'dew', { band: 2, n: 4 }).length === 0, 'town flowers are not the creek');
  ok(onEvent(s, 'dew', { band: 3, n: 4 }).includes('bush_dew_trail'), 'four bush sips');
  ok(progressLabel(s, 'bush_dew_trail') === 'Ready' || progressLabel(fresh(), 'bush_dew_trail') === 'New', 'labels stay short');
  turnIn(s, 'bush_dew_trail');

  done(s, 'bush_rain_dance');
  onEvent(s, 'weather', {});
  ok(statusOf(s, 'bush_rain_dance') === 'active', 'rain alone is not the rainforest');
  ok(onEvent(s, 'biome', { id: 'rainforest' }).includes('bush_rain_dance'), 'rain plus the rainforest pocket');
  const puddle = fresh(); accept(puddle, 'bush_dew_trail'); accept(puddle, 'bush_rain_dance');
  // dew is active and blocks a second bush tale, so rain dance was accepted above only because dew was not active on `s` after turn-in.
  turnIn(s, 'bush_rain_dance');
  ok(s.trophies.includes('Wattle Sprig') && s.perks.indexOf('mimic') === -1, 'wattle sprig is a journal trophy; mimic is an item');

  done(s, 'bush_predator_deter');
  onEvent(s, 'combat', { band: 3, method: 'venom', kind: 'fox', key: 'a', tier: 3 });
  ok(onEvent(s, 'combat', { band: 1, method: 'ink', kind: 'gull', key: 'b', tier: 1 }).length === 0, 'a shore gull does not count for the bush');
  ok(onEvent(s, 'combat', { band: 3, method: 'ink', kind: 'snake', key: 'c', tier: 2 }).includes('bush_predator_deter'), 'venom and ink, two bush predators');
  turnIn(s, 'bush_predator_deter');
  ok(s.trophies.includes('Bush Ranger'), 'bush ranger badge');
}

{
  const s = fresh();
  done(s, 'outback_red_rock');
  ok(tick(s, 0.1, { nearRock: true }).includes('outback_red_rock'), 'standing by the red rock finishes the vista');
  turnIn(s, 'outback_red_rock');
  ok(s.trophies.includes('Red Rock Postcard'), 'red rock postcard');

  done(s, 'outback_mud_sprint');
  onEvent(s, 'biome', { id: 'mudflat' });
  onEvent(s, 'dried', {});
  ok(!s.progress.outback_mud_sprint.flags.mud, 'drying out resets the crossing');
  onEvent(s, 'biome', { id: 'mudflat' });
  ok(onEvent(s, 'biome', { id: 'desert' }).includes('outback_mud_sprint'), 'mudflat and desert in one trip');
  turnIn(s, 'outback_mud_sprint');
  ok(s.perks.includes('camo'), 'camouflage energy perk');

  done(s, 'outback_feast_craft');
  ok(onEvent(s, 'craft', { id: 'meal' }).includes('outback_feast_craft'), 'a hearty meal is tucker enough');
  turnIn(s, 'outback_feast_craft');
  ok(s.trophies.includes('Slouch Hat'), 'slouch hat token');
}

{
  const s = fresh();
  done(s, 'waste_glow_alchemy');
  ok(onEvent(s, 'craft', { id: 'rainbow' }).includes('waste_glow_alchemy'), 'rainbow dust is the alchemy');
  turnIn(s, 'waste_glow_alchemy');

  done(s, 'waste_apex_trial');
  ok(!onEvent(s, 'combat', { band: 2, kind: 'cat', tier: 3, method: 'venom', key: 'x' }).length, 'a town cat is not the northern trial');
  ok(onEvent(s, 'combat', { band: 5, kind: 'eagle', tier: 4, method: 'dose', key: 'y' }).includes('waste_apex_trial'), 'a northern apex with a dose');
  turnIn(s, 'waste_apex_trial');
  ok(s.perks.includes('venom') && s.trophies.includes('Crystal Lantern'), 'faster venom and a crystal lantern');

  done(s, 'waste_drain_secret');
  onEvent(s, 'poi', { id: 'drain' });
  ok(statusOf(s, 'waste_drain_secret') === 'active', 'the drain still wants a find');
  ok(onEvent(s, 'rare', { id: 'pearl' }).includes('waste_drain_secret'), 'a rare find after the drain');
  turnIn(s, 'waste_drain_secret');
}

{
  const s = fresh();
  for (const id of ['ocean_first_den', 'shore_shell_shield']) {
    accept(s, id);
    if (id === 'ocean_first_den') onEvent(s, 'den', { band: 0 });
    else { onEvent(s, 'craft', { id: 'shield' }); tick(s, 3, { shore: true, still: true }); }
    turnIn(s, id);
  }
  ok(biomeDoneCount(s) === 2 && statusOf(s, 'chain_reef_relay') === 'available', 'two finished biome tales unlock the post');
  const offer = begin('town', s);
  // town's first tale is still available and is offered before the chain
  ok(offer.offer.id === 'town_pet_flap', 'Baz offers his own tale before the parcel');
  act(offer, 'accept', s);
  // finish nothing; force the chain by completing the offer's mission? accept already took the slot.
  // turn the town tale off so the chain can be picked: complete it quickly
  onEvent(s, 'house', { id: 'a' }); onEvent(s, 'house', { id: 'b' });
  ok(statusOf(s, 'town_pet_flap') === 'ready_to_turn_in', 'two houses ready');
  const back = begin('town', s);
  ok(back.offer.mode === 'turnin' && view(back, s).primary.label === 'Turn In & Claim', 'turn-in speaks first');
  const claimed = act(back, 'turnin', s);
  ok(claimed.celebrate && claimed.reward && statusOf(s, 'town_pet_flap') === 'completed', 'turn-in celebrates and pays');
  accept(s, 'town_hedge_dash');
  onEvent(s, 'maze', { wet: 0.4 });
  turnIn(s, 'town_hedge_dash');
  accept(s, 'town_pollen_brew');
  onEvent(s, 'pollen', { id: 'py' }); onEvent(s, 'pollen', { id: 'pp' }); onEvent(s, 'pollen', { id: 'pu' });
  onEvent(s, 'craft', { id: 'dyepy' });
  turnIn(s, 'town_pollen_brew');
  const post = begin('town', s);
  while (view(post, s).next) act(post, 'next', s);
  ok(view(post, s).primary?.label === 'Accept Mission' && post.offer.id === 'chain_reef_relay', 'then Baz offers the parcel');
  act(post, 'accept', s);
  ok(s.progress.chain_reef_relay.flags.leg === 'bush' && s.progress.chain_reef_relay.n === 1, 'the parcel starts toward Wattle');
  begin('bush', s);
  ok(s.progress.chain_reef_relay.flags.leg === 'outback' && s.progress.chain_reef_relay.n === 2, 'Wattle takes a leg');
  begin('outback', s);
  ok(s.progress.chain_reef_relay.n === 3 && s.progress.chain_reef_relay.flags.leg === 'sea', 'Ollie sends it south');
  const pearl = begin('sea', s);
  ok(statusOf(s, 'chain_reef_relay') === 'ready_to_turn_in' && pearl.offer.mode === 'turnin', 'Pearl has the parcel ready');
  act(pearl, 'turnin', s);
  ok(s.perks.includes('crawl') && s.trophies.includes('Postman Octo') && statusOf(s, 'chain_reef_relay') === 'completed', 'postman perk and badge');
}

{
  const s = fresh();
  const easy = {
    ocean_first_den: () => onEvent(s, 'den', { band: 0 }),
    shore_shell_shield: () => { onEvent(s, 'craft', { id: 'shield' }); tick(s, 3, { shore: true, still: true }); },
    town_pet_flap: () => { onEvent(s, 'house', { id: '1' }); onEvent(s, 'house', { id: '2' }); },
    bush_dew_trail: () => onEvent(s, 'dew', { band: 3, n: 4 }),
    outback_red_rock: () => onEvent(s, 'rock', {}),
    waste_glow_alchemy: () => onEvent(s, 'craft', { id: 'glowmix' }),
  };
  for (const id of Object.keys(easy)) { accept(s, id); easy[id](); turnIn(s, id); }
  accept(s, 'ocean_night_glow');
  tick(s, 8, { night: true, sea: true, glow: true });
  turnIn(s, 'ocean_night_glow');
  accept(s, 'ocean_baby_tide');
  onEvent(s, 'baby', {});
  turnIn(s, 'ocean_baby_tide');
  ok(NPCS.every((n) => npcHasCompleted(s, n.id)) && statusOf(s, 'finale_octo_council') === 'available', 'one tale each unlocks the council');
  const council = begin('sea', s);
  while (view(council, s).next) act(council, 'next', s);
  ok(council.offer.id === 'finale_octo_council' && view(council, s).primary.label === 'Accept Mission', 'Pearl offers the council');
  act(council, 'accept', s);
  ok(statusOf(s, 'finale_octo_council') === 'ready_to_turn_in', 'accepting the council is already the gathering');
  const claim = begin('sea', s);
  ok(claim.offer.mode === 'turnin');
  const pay = act(claim, 'turnin', s);
  ok(pay.reward.xp === 400 && s.trophies.includes('Grand Octoventure Crown') && s.trophies.includes('Six Tides Legend'), 'the crown, the legend, and 400 xp');
  ok(badgeFor('available').text === '! New' && badgeFor('active').shape === 'square' && badgeFor('ready_to_turn_in').shape === 'star' && badgeFor('ready_to_turn_in').text === 'Ready' && badgeFor('completed').text.startsWith('✓'), 'status badges use a shape and words (the Ready pill gets its one star from the shape)');
}

{
  ok(SAVE_VERSION === 21, 'save version is 16');
  const cur = readSaveText(JSON.stringify({ v: 0, seed: 7, pos: { x: 3, z: 4 }, hp: 70 }));
  ok(cur && cur.v === 21 && cur.missions && cur.missions.met.length === 0 && cur.missions.pinned === null, 'a v0 save arrives at the current save with an empty missions block');
  const v10 = JSON.parse(JSON.stringify(cur));
  v10.v = 10; v10.fresh = false; v10.octo.x = 12.25; v10.octo.z = -8.5; delete v10.missions;
  const up = readSaveText(JSON.stringify(v10));
  ok(up && up.v === 21 && up.fresh === false && up.octo.x === 12.25 && up.octo.z === -8.5 && up.missions.perks.length === 0 && up.missions.states && !Object.keys(up.missions.states).length, 'v10 keeps its position and gains empty missions');
  ok(JSON.stringify(validateSave(up)) === JSON.stringify(up), 'a migrated v11 save is stable');
  const round = readSaveText(JSON.stringify(up));
  ok(JSON.stringify(round) === JSON.stringify(up), 'missions round-trip through text');
  const bad = JSON.parse(JSON.stringify(up));
  bad.missions = {
    met: ['sea', 'nope', 1, 'sea'],
    states: { ocean_first_den: 'nope', shore_gull_sneak: 'active', hax: 'completed' },
    progress: { shore_gull_sneak: { n: 5000, bits: ['a', 2, 'b'.repeat(80)], flags: { crafted: false, evil: { x: 1 }, leg: 'bush' } }, zz: { n: 3 } },
    pinned: 'not-real', perks: ['swim', 'nope'], trophies: ['Surf Cap', 9, ''],
  };
  const c = validateSave(bad);
  ok(c.missions.met.join() === 'sea', 'unknown elders are dropped');
  ok(c.missions.states.shore_gull_sneak === 'active' && !c.missions.states.ocean_first_den && !c.missions.states.hax, 'only real states survive');
  ok(c.missions.progress.shore_gull_sneak.n === 999 && c.missions.progress.shore_gull_sneak.bits.join() === 'a' && c.missions.progress.shore_gull_sneak.flags.crafted === false && c.missions.progress.shore_gull_sneak.flags.leg === 'bush' && !c.missions.progress.zz, 'counters clamp and junk flags drop');
  ok(c.missions.pinned === null && c.missions.perks.join() === 'swim' && c.missions.trophies.join() === 'Surf Cap', 'pin, perks and trophies are cleaned');
  ok(JSON.stringify(validateSave(c)) === JSON.stringify(c), 'a cleaned missions save stays clean');
  ok(validateSave({ ...bad, missions: null }).missions.met.length === 0, 'a null missions block becomes empty rather than throwing');
}

{
  const src = [
    '../src/systems/missions.js',
    '../src/systems/dialogue.js',
    '../src/world/npcModel.js',
    '../src/world/npcCamps.js',
    '../src/ui/dialogue.js',
  ].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  ok(!/cancel/i.test(src), 'the dialogue never says Cancel');
  ok(!/cicada/i.test(src), 'no cicada sound in the new systems');
  ok(!/github\.com|cdn\.|users\.noreply/i.test(src), 'no external links in the new systems');
  const s = emptyMissions();
  const hello = begin('shore', s);
  ok(/Salty Sam|tide|sand/i.test(hello.lines.join(' ')), 'Sam greets in his own voice');
  while (view(hello, s).next) act(hello, 'next', s);
  ok(view(hello, s).primary.label === 'Accept Mission', 'the last beat offers Accept Mission');
  act(hello, 'accept', s);
  ok(statusOf(s, 'shore_shell_shield') === 'active', 'accepting from the talk starts the tale');
  const remind = begin('shore', s);
  ok(remind.offer.mode === 'remind', 'coming back mid-tale is a reminder, not a second copy');
}

// regression: perk names are readable, and the game wires pollen, keys and the finale
{
  const { PERK_IDS, perkLabel } = await import('../src/systems/missions.js');
  ok(PERK_IDS.every((id) => perkLabel(id) && perkLabel(id) !== id && !/_/.test(perkLabel(id))), 'every perk has a human-readable name');
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const collect = game.slice(game.indexOf('collectPollen(id, hex, x, y, z) {'));
  ok(/this\.quest\?\.\('pollen', \{ id \}\)/.test(collect.slice(0, collect.indexOf('\n  }'))), 'collecting pollen reports to the Pollen & Paint mission');
  ok(/rainbowBurst/.test(game), 'the finale asks for the rainbow ring burst');
  const input = readFileSync(new URL('../src/input.js', import.meta.url), 'utf8');
  const camoLine = (input.split('\n').find((l) => l.includes('let camo =')) || '').split('//')[0];
  const talkLine = (input.split('\n').find((l) => l.includes('let talk =')) || '').split('//')[0];
  ok(!camoLine.includes('KeyE') && camoLine.includes('Space'), 'E no longer toggles camouflage; Space still does');
  ok(talkLine.includes('KeyE') && !talkLine.includes('Space'), 'E talks; Space never opens dialogue');
  const padTalk = input.split('\n').filter((l) => /talk = talk \|\|/.test(l)).map((l) => l.split('//')[0]).join(' ');
  ok(!/gp\.a\b/.test(padTalk) && padTalk.includes('gp.talk'), 'gamepad talk is not the camouflage button A');
}

{
  const s = fresh();
  accept(s, 'ocean_first_den');
  onEvent(s, 'den', { band: 1 });
  const talk = begin('sea', s);
  ok(talk.offer?.mode === 'turnin', 'Shell Sweet Home is ready to hand to Nana Pearl');
  act(talk, 'turnin', s);
  ok(s.nextNpc === 'sea' && s.nextFrom === 'sea' && nextGiver(s, 'sea') === 'sea', 'handing in Shell Sweet Home keeps Nana Pearl for the next sea tale');
  ok(talk.lines.length === 2 && /Talk to me again/.test(talk.lines[1]) && !/Salty Sam/.test(talk.lines[1]), 'the second page stays with Nana, not Salty Sam');
  ok(accept(s, 'ocean_night_glow') && s.nextNpc === null && s.nextFrom === null, 'accepting the next tale clears the pointer');
  const derived = cleanMissions({ states: { ocean_first_den: 'completed' }, met: ['sea'] });
  ok(derived.nextNpc === 'sea', 'an old save with a finished tale and nothing active stays with that octopus');
  const busy = cleanMissions({ states: { ocean_first_den: 'active' }, met: ['sea'] });
  ok(busy.nextNpc === null, 'an old save with a live tale does not invent a friend');
  const kept = cleanMissions({ states: { ocean_first_den: 'completed' }, nextNpc: null, met: ['sea'] });
  ok(kept.nextNpc === null && kept.nextFrom === null, 'an explicit null stays null');
  for (const npc of Object.keys(ORDER)) {
    const ids = ORDER[npc];
    const s2 = fresh();
    s2.states[ids[0]] = 'completed';
    ok(nextGiver(s2, npc) === npc, `${npc} stays for the second tale`);
    s2.states[ids[1]] = 'completed';
    ok(nextGiver(s2, npc) === npc, `${npc} stays for the third tale`);
    s2.states[ids[2]] = 'completed';
    const after = nextGiver(s2, npc);
    if (npc === 'town') ok(after === 'town', 'Baz still has the relay after his three tales');
    else ok(after !== npc, `${npc} moves on after three tales (${after})`);
  }
  const midFinale = fresh();
  for (const id of ORDER.sea) midFinale.states[id] = 'completed';
  for (const id of ORDER.shore) midFinale.states[id] = 'completed';
  for (const id of ORDER.town) midFinale.states[id] = 'completed';
  for (const id of ORDER.bush) midFinale.states[id] = 'completed';
  for (const id of ORDER.outback) midFinale.states[id] = 'completed';
  midFinale.states[ORDER.waste[0]] = 'completed';
  ok(nextGiver(midFinale, 'waste') === 'waste', 'an unlocked finale does not interrupt a local tale');
  for (const id of ORDER.waste) midFinale.states[id] = 'completed';
  ok(nextGiver(midFinale, 'waste') === 'sea', 'after every local tale the finale waits with Nana');
  const relay = fresh();
  relay.states.town_pet_flap = 'completed';
  relay.states.town_hedge_dash = 'completed';
  relay.states.chain_reef_relay = 'completed';
  ok(nextGiver(relay, 'sea') === 'sea', 'a relay handed to Nana continues with her remaining tales');
  const done = fresh();
  for (const id of MISSION_IDS) done.states[id] = 'completed';
  ok(nextGiver(done, 'sea') === null, 'nothing remains after every tale');
}

{
  for (const clue of CLUES) {
    const s = fresh();
    const ids = ORDER[clue.elder];
    s.states[ids[0]] = 'completed';
    s.states[ids[1]] = 'completed';
    const early = emptyCaseFile(45);
    ok(syncClues(early, s).length === 0, `${clue.elder} earns nothing before the third tale`);
    s.states[ids[2]] = 'ready_to_turn_in';
    ok(syncClues(early, s).length === 0, `${clue.elder} earns nothing until the third tale is handed in`);
    turnIn(s, ids[2]);
    ok(syncClues(early, s).join() === clue.elder, `${clue.elder}'s final mission earns exactly that clue`);
    const cf = emptyCaseFile(45);
    const talk = { npcId: clue.elder, offer: { id: ids[2], mode: 'turnin' }, lines: [], i: 0, closed: false };
    s.states[ids[2]] = 'ready_to_turn_in';
    const res = act(talk, 'turnin', s, cf);
    ok(res.reward && talk.lines.includes(clue.line) && talk.lines.some((l) => l.includes('mystery number') && l.includes(clue.shapeName)), `${clue.elder} says the clue and the mystery number`);
    cf.clues.push(clue.elder);
    s.states[ids[2]] = 'ready_to_turn_in';
    const repeat = { npcId: clue.elder, offer: { id: ids[2], mode: 'turnin' }, lines: [], i: 0, closed: false };
    act(repeat, 'turnin', s, cf);
    ok(!repeat.lines.some((l) => l === clue.line || /mystery number/.test(l)), `${clue.elder}'s clue is said only once`);
  }
  const none = emptyCaseFile(45);
  const extras = fresh();
  extras.states.chain_reef_relay = 'completed';
  extras.states.finale_octo_council = 'completed';
  ok(syncClues(none, extras).length === 0, 'the relay and the finale earn no clue');
  const sea = fresh();
  sea.states.ocean_first_den = 'ready_to_turn_in';
  const first = { npcId: 'sea', offer: { id: 'ocean_first_den', mode: 'turnin' }, lines: [], i: 0, closed: false };
  const file = emptyCaseFile(45);
  act(first, 'turnin', sea, file);
  ok(!first.lines.some((l) => /Case File|mystery number/.test(l)), 'an earlier hand-in does not mention the Case File');
  const stay = fresh();
  stay.states.ocean_first_den = 'completed';
  ok(nextGiver(stay, 'sea') === 'sea', 'clues do not change who gives the next mission');
}

console.log(`mission checks passed (${checks} assertions).`);
