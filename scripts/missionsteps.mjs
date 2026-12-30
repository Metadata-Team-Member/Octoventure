// Mission steps, the step chime, and the save waypoint. No browser.
import { emptyMissions, accept, onEvent, tick, turnIn, stepStatus, noteStepCues, reconcileCrafts, MISSIONS, missionById } from '../src/systems/missions.js';
import { SAVE_VERSION, migrate, readSaveText, validateSave, MIGRATIONS } from '../src/systems/save.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

const ctx = (counts, made = []) => ({
  count: (id) => counts[id] || 0,
  made: new Set(made),
});
const row = (rows, id) => rows.find((r) => r.id === id);
const currents = (rows) => rows.filter((r) => r.current).map((r) => r.id);

{
  const s = emptyMissions();
  accept(s, 'ocean_first_den');
  let rows = stepStatus(s, 'ocean_first_den', ctx({}));
  ok(currents(rows).join() === 'pebbles' && row(rows, 'pebbles').count === 0 && row(rows, 'pebbles').need === 3, 'Shell Sweet Home starts on pebbles 0/3');
  rows = stepStatus(s, 'ocean_first_den', ctx({ pebble: 2 }));
  ok(row(rows, 'pebbles').current && row(rows, 'pebbles').count === 2 && row(rows, 'pebbles').done === false, 'two pebbles show 2/3 and stay current');
  rows = stepStatus(s, 'ocean_first_den', ctx({ pebble: 3 }));
  ok(row(rows, 'pebbles').done && row(rows, 'shell').current && row(rows, 'shell').count === 0, 'three pebbles tick the first step and move on');
  rows = stepStatus(s, 'ocean_first_den', ctx({ shellhalf: 1 }));
  ok(row(rows, 'shell').done && !row(rows, 'pebbles').done && row(rows, 'pebbles').count === 0 && row(rows, 'pebbles').current && !row(rows, 'craft').current, 'collecting the half shell first ticks only the shell and stays on pebbles 0/3');
  rows = stepStatus(s, 'ocean_first_den', ctx({ shellhalf: 1, pebble: 1 }));
  ok(row(rows, 'pebbles').count === 1 && row(rows, 'pebbles').current && !row(rows, 'craft').current, 'one pebble with the half shell shows pebbles 1/3 and does not advance');
  rows = stepStatus(s, 'ocean_first_den', ctx({ shellhalf: 1, pebble: 2 }));
  ok(row(rows, 'pebbles').count === 2 && row(rows, 'pebbles').current && !row(rows, 'craft').current, 'two pebbles with the half shell shows pebbles 2/3 and does not advance');
  rows = stepStatus(s, 'ocean_first_den', ctx({ shellhalf: 1, pebble: 3 }));
  ok(row(rows, 'pebbles').done && row(rows, 'shell').done && row(rows, 'craft').current, 'the third pebble after the half shell moves on to crafting the Den');
  rows = stepStatus(s, 'ocean_first_den', ctx({ pebble: 3, shellhalf: 1 }));
  ok(row(rows, 'shell').done && row(rows, 'craft').current, 'a half shell ticks the second step');
  rows = stepStatus(s, 'ocean_first_den', ctx({}, ['den']));
  ok(row(rows, 'pebbles').done && row(rows, 'shell').done && row(rows, 'craft').done && row(rows, 'place').current, 'crafting the Den keeps the collected steps ticked');
  onEvent(s, 'den', { band: 'shore' });
  rows = stepStatus(s, 'ocean_first_den', ctx({}, ['den']));
  ok(s.states.ocean_first_den === 'ready_to_turn_in' && row(rows, 'place').done && row(rows, 'back').current && row(rows, 'back').label === 'Return to Nana Pearl', 'placing the Den makes the return to Nana Pearl current');
  ok(s.progress.ocean_first_den?.flags?.den === true, 'placing the Den sets its own step flag');
  ok(currents(rows).length === 1, 'only one step is current');
}
{
  const checkFlag = (id, ev, payload, flag) => {
    const s = emptyMissions();
    s.states[id] = 'active';
    onEvent(s, ev, payload);
    ok(s.progress[id]?.flags?.[flag] === true, `${id} records its own ${flag} step flag`);
  };
  checkFlag('ocean_baby_tide', 'baby', {}, 'baby');
  checkFlag('shore_lighthouse_view', 'poi', { id: 'light' }, 'light');
  checkFlag('town_hedge_dash', 'maze', { wet: 0.6 }, 'maze');
  checkFlag('outback_red_rock', 'rock', {}, 'rock');
  checkFlag('waste_apex_trial', 'combat', { band: 'waste', tier: 3, kind: 'fox', method: 'venom' }, 'apex');
}

ok(MISSIONS.every((m) => Array.isArray(m.steps) && m.steps.length >= 2), 'every tale has at least two steps');
ok(MISSIONS.every((m) => {
  const last = m.steps[m.steps.length - 1];
  return last.kind === 'turnin' && last.npc === (m.turn || m.npc);
}), 'every tale ends by returning to its own octopus');
ok(missionById('chain_reef_relay').steps.at(-1).npc === 'sea' && missionById('finale_octo_council').steps.at(-1).npc === 'sea', 'the long journeys return to Nana Pearl');

{
  const s = emptyMissions();
  accept(s, 'ocean_first_den');
  const audio = { n: 0, r: 0, stepDing() { this.n += 1; }, stepReady() { this.r += 1; } };
  const seeded = noteStepCues(null, s, ctx({}), audio, false);
  ok(audio.n === 0 && audio.r === 0 && seeded.dings === 0, 'loading a tale plays no chime');
  const once = noteStepCues(seeded.seen, s, ctx({ pebble: 3 }), audio, true);
  ok(once.dings === 1 && audio.n === 1 && audio.r === 0, 'the pebble step chimes once');
  const again = noteStepCues(once.seen, s, ctx({ pebble: 3 }), audio, true);
  ok(again.dings === 0 && audio.n === 1, 'the same step does not chime again');
  const shell = noteStepCues(again.seen, s, ctx({ pebble: 3, shellhalf: 1 }), audio, true);
  ok(shell.dings === 1 && audio.n === 2, 'the half shell is its own chime');
  const made = noteStepCues(shell.seen, s, ctx({ pebble: 3, shellhalf: 1 }, ['den']), audio, true);
  ok(made.dings === 1 && audio.n === 3, 'crafting the Den chimes once');
  onEvent(s, 'den', { band: 1 });
  const ready = noteStepCues(made.seen, s, ctx({}, ['den']), audio, true);
  ok(ready.ready === 1 && audio.r === 1 && audio.n === 3, 'the hand-in flourish plays once and does not also ding');
  const quiet = noteStepCues(null, s, ctx({}, ['den']), { stepDing() { audio.n += 9; }, stepReady() { audio.r += 9; } }, false);
  ok(audio.n === 3 && audio.r === 1 && quiet.dings === 0, 'opening a save that is already ready plays nothing');
}

ok(SAVE_VERSION === 19 && typeof MIGRATIONS[16] === 'function' && typeof MIGRATIONS[17] === 'function' && typeof MIGRATIONS[18] === 'function', 'saves are version 19');
{
  const old = { v: 16, seed: 3, fresh: true, plotDecor: ['jellyLantern'], decor: [{ id: 'pebble', x: 1, z: 2, rot: 0, denx: 0, denz: 0 }] };
  const step = MIGRATIONS[16](old);
  ok(step.v === 17 && step.waypoint === null && step.plotDecor[0] === 'jellyLantern' && step.decor[0].id === 'pebble', 'a v16 save gains a null waypoint and keeps decor');
  const up = readSaveText(JSON.stringify(old));
  ok(up && up.v === 19 && up.waypoint === null && up.plotDecor.join() === 'jellyLantern' && up.decor.length === 1, 'a v16 save loads at v18');
  const placed = validateSave({ v: 19, seed: 3, fresh: true, waypoint: { x: 12.5, z: -4 } });
  ok(placed && placed.waypoint.x === 12.5 && placed.waypoint.z === -4, 'a waypoint round-trips');
  const junk = validateSave({ v: 19, seed: 3, fresh: true, waypoint: { x: 'no', z: 1 } });
  ok(junk && junk.waypoint === null, 'a bad waypoint is dropped');
  const far = validateSave({ v: 19, seed: 3, fresh: true, waypoint: { x: 9000, z: -9000 } });
  ok(far && far.waypoint.x === 878 && far.waypoint.z === -878, 'a waypoint is clamped to the walking bounds');
  const cleared = validateSave({ ...placed, waypoint: null });
  ok(cleared && cleared.waypoint === null, 'clearing the waypoint stores null');
  ok(migrate({ v: 20, seed: 1 }) === null && readSaveText(JSON.stringify({ v: 20, seed: 1 })) === null, 'a v19 save is rejected');
}

{
  const on = (st) => st.minimap !== false;
  let flag = on({});
  ok(flag === true && on({ minimap: false }) === false && on({ minimap: true }) === true, 'the mini map defaults on and a saved off is kept');
  flag = !flag;
  ok(flag === false, 'M can turn the mini map off');
  flag = !flag;
  ok(flag === true, 'M can turn the mini map on again');
}


// Audit regression checks
{
  // Pre-crafted shield before shore_shell_shield -> holding still counts and completes
  const s = emptyMissions();
  accept(s, 'shore_shell_shield');
  reconcileCrafts(s, ctx({}, ['shield']));
  const ready = tick(s, 3.2, { shore: true, still: true });
  ok(ready.includes('shore_shell_shield') && s.states.shore_shell_shield === 'ready_to_turn_in', 'pre-crafted shell shield reconciles so holding still completes shore_shell_shield');

  // Pre-crafted feast & glowmix -> immediately ready_to_turn_in
  const s2 = emptyMissions();
  s2.states.outback_feast_craft = 'active';
  s2.states.waste_glow_alchemy = 'active';
  const r2 = reconcileCrafts(s2, ctx({}, ['feast', 'glowmix']));
  ok(r2.includes('outback_feast_craft') && s2.states.outback_feast_craft === 'ready_to_turn_in', 'pre-crafted feast reconciles outback_feast_craft to ready_to_turn_in');
  ok(r2.includes('waste_glow_alchemy') && s2.states.waste_glow_alchemy === 'ready_to_turn_in', 'pre-crafted glowmix reconciles waste_glow_alchemy to ready_to_turn_in');

  // Pre-crafted bait + 3 pollen -> town_pollen_brew ready
  const s3 = emptyMissions();
  s3.states.town_pollen_brew = 'active';
  onEvent(s3, 'pollen', { id: 'a' }); onEvent(s3, 'pollen', { id: 'b' }); onEvent(s3, 'pollen', { id: 'c' });
  const r3 = reconcileCrafts(s3, ctx({}, ['bait']));
  ok(r3.includes('town_pollen_brew') && s3.states.town_pollen_brew === 'ready_to_turn_in', 'pre-crafted bait reconciles town_pollen_brew to ready_to_turn_in');

  // chain_reef_relay becomes ready_to_turn_in right after Ollie
  const s4 = emptyMissions();
  s4.states.chain_reef_relay = 'active';
  s4.progress.chain_reef_relay = { n: 1, bits: [], flags: { leg: 'bush' } };
  onEvent(s4, 'relay', { npc: 'bush' });
  const r4 = onEvent(s4, 'relay', { npc: 'outback' });
  ok(r4.includes('chain_reef_relay') && s4.states.chain_reef_relay === 'ready_to_turn_in', 'chain_reef_relay becomes ready_to_turn_in after Ollie so Nana Pearl gets her star');

  // turnIn clears stale pinned mission
  const s5 = emptyMissions();
  s5.states.ocean_first_den = 'ready_to_turn_in';
  s5.pinned = 'ocean_first_den';
  turnIn(s5, 'ocean_first_den');
  ok(s5.pinned === null, 'turning in a pinned mission clears the stale pin');

  // Re-completing a reverted step dings again
  const s6 = emptyMissions();
  accept(s6, 'ocean_first_den');
  const audio = { n: 0, stepDing() { this.n++; }, stepReady() {} };
  let seen = noteStepCues(null, s6, ctx({}), audio, false).seen;
  seen = noteStepCues(seen, s6, ctx({ pebble: 3 }), audio, true).seen;
  seen = noteStepCues(seen, s6, ctx({ pebble: 1 }), audio, true).seen;
  seen = noteStepCues(seen, s6, ctx({ pebble: 3 }), audio, true).seen;
  ok(audio.n === 2, 're-collecting pebbles after spending them plays the step ding again');

  // bush_rain_dance puddle counter shows 1/3 and 2/3
  const s7 = emptyMissions();
  s7.states.bush_rain_dance = 'active';
  onEvent(s7, 'puddle', { band: 3 });
  onEvent(s7, 'puddle', { band: 3 });
  const wetRow = stepStatus(s7, 'bush_rain_dance', ctx({})).find((r) => r.id === 'wet');
  ok(wetRow.count === 2 && wetRow.need === 3 && !wetRow.done, 'bush_rain_dance shows 2/3 bush puddles before third puddle');
}

console.log(failed ? `${failed} check(s) FAILED` : 'all mission step checks passed');
process.exit(failed ? 1 : 0);
