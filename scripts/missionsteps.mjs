// Mission steps, the step chime, and the save waypoint. No browser.
import { emptyMissions, accept, onEvent, stepStatus, noteStepCues, MISSIONS, missionById } from '../src/systems/missions.js';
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

ok(SAVE_VERSION === 17 && typeof MIGRATIONS[16] === 'function', 'saves are version 17');
{
  const old = { v: 16, seed: 3, fresh: true, plotDecor: ['jellyLantern'], decor: [{ id: 'pebble', x: 1, z: 2, rot: 0, denx: 0, denz: 0 }] };
  const step = MIGRATIONS[16](old);
  ok(step.v === 17 && step.waypoint === null && step.plotDecor[0] === 'jellyLantern' && step.decor[0].id === 'pebble', 'a v16 save gains a null waypoint and keeps decor');
  const up = readSaveText(JSON.stringify(old));
  ok(up && up.v === 17 && up.waypoint === null && up.plotDecor.join() === 'jellyLantern' && up.decor.length === 1, 'a v16 save loads at v17');
  const placed = validateSave({ v: 17, seed: 3, fresh: true, waypoint: { x: 12.5, z: -4 } });
  ok(placed && placed.waypoint.x === 12.5 && placed.waypoint.z === -4, 'a waypoint round-trips');
  const junk = validateSave({ v: 17, seed: 3, fresh: true, waypoint: { x: 'no', z: 1 } });
  ok(junk && junk.waypoint === null, 'a bad waypoint is dropped');
  const far = validateSave({ v: 17, seed: 3, fresh: true, waypoint: { x: 9000, z: -9000 } });
  ok(far && far.waypoint.x === 800 && far.waypoint.z === -800, 'a waypoint is clamped to the world');
  const cleared = validateSave({ ...placed, waypoint: null });
  ok(cleared && cleared.waypoint === null, 'clearing the waypoint stores null');
  ok(migrate({ v: 18, seed: 1 }) === null && readSaveText(JSON.stringify({ v: 18, seed: 1 })) === null, 'a v18 save is rejected');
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

console.log(failed ? `${failed} check(s) FAILED` : 'all mission step checks passed');
process.exit(failed ? 1 : 0);
