// Living Coast expansion checks. Node logic, then the live build in headless Chrome.
import puppeteer from 'puppeteer-core';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WorldData } from '../src/world/worldData.js';
import { carveCamps } from '../src/world/npcCamps.js';
import { planVillage } from '../src/world/villagePlan.js';
import { grottoOf, starGeometry, fishGeometry } from '../src/systems/reef.js';
import { BAND } from '../src/world/bands.js';
import { Inventory } from '../src/systems/items.js';
import { emptyMarket, trade, cleanMarket, MARKET_GOODS } from '../src/systems/market.js';
import { readSaveText, validateSave, SAVE_VERSION } from '../src/systems/save.js';
import { isDecorId } from '../src/systems/placeables.js';
import { scheduledEvent, conditionsOk, dayIndex, EVENT_IDS } from '../src/systems/events.js';
import { ENTRIES } from '../src/systems/journal.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

const STAR_BEFORE = 42;
const FISH_BEFORE = 34;

for (const seed of [45, 1, 42, 2026]) {
  const world = new WorldData(seed);
  carveCamps(world);
  const a = planVillage(world);
  const b = planVillage(world);
  const shell = world.shell;
  const pearl = world.npcCamps.find((c) => c.id === 'sea');
  const grotto = grottoOf(world);
  const far = (p) => Math.hypot(a.x - p.x, a.z - p.z);
  ok(world.bandAt(a.x, a.z) === BAND.sea && world.isSea(a.x, a.z), `seed ${seed}: village is in the sea`);
  ok(a.depth >= 8 && a.depth <= 13, `seed ${seed}: seabed depth ${a.depth.toFixed(2)}`);
  ok(far(shell) >= 14 && far(grotto) >= 14 && far(pearl) < 6, `seed ${seed}: clear of the shell and grotto, Nana Pearl on the plaza (${far(shell).toFixed(1)}, ${far(pearl).toFixed(1)}, ${far(grotto).toFixed(1)})`);
  ok(a.x === b.x && a.z === b.z && a.homes.length >= 5 && a.stalls.length === 3, `seed ${seed}: same plan twice, homes and stalls`);
}

const star = starGeometry();
const fish = fishGeometry();
ok(star.attributes.position.count > STAR_BEFORE, `softer sea stars (${star.attributes.position.count} verts)`);
ok(fish.attributes.position.count > FISH_BEFORE && fish.attributes.aWag, `softer fish (${fish.attributes.position.count} verts)`);
const sn = star.attributes.normal;
ok(!!sn && sn.count === star.attributes.position.count, 'sea star normals');
ok(!!fish.attributes.normal && fish.attributes.normal.count === fish.attributes.position.count, 'fish normals');

{
  const inv = new Inventory();
  const stalls = emptyMarket();
  const before = JSON.stringify(inv.toJSON());
  ok(trade(inv, stalls, 'pearl_lantern') === false, 'trade without stock fails');
  ok(JSON.stringify(inv.toJSON()) === before && stalls.owned.length === 0, 'a failed trade leaves the satchel alone');
  inv.add('pebble', 2);
  inv.add('shellhalf', 1);
  ok(trade(inv, stalls, 'pearl_lantern') === true, 'trade with stock succeeds');
  ok(inv.count('pebble') === 0 && inv.count('shellhalf') === 0 && stalls.owned.includes('pearl_lantern'), 'the cost is spent and the lantern is owned');
  ok(trade(inv, stalls, 'pearl_lantern') === false && stalls.owned.length === 1, 'a unique good cannot be bought twice');
  inv.add('kelp', 1);
  inv.add('mussel', 1);
  ok(trade(inv, stalls, 'bait_bundle') === true && inv.count('bait') === 2, 'a bait bundle can be bought and grants bait');
  const dirty = cleanMarket({ owned: ['nope', 'kelp_ribbon', 'kelp_ribbon', 4], charm: 'cowrie_charm', polish: 'yes' });
  ok(dirty.owned.length === 1 && dirty.owned[0] === 'kelp_ribbon' && dirty.charm === null && dirty.polish === false, 'cleanMarket drops unknown ids and a charm that was never owned');
  ok(MARKET_GOODS.length === 10, 'the reef market has ten goods');
}

{
  ok(SAVE_VERSION === 14, 'save version is 14');
  const v11 = {
    v: 11, seed: 45, fresh: false, saved: 10,
    octo: { x: 4, z: 5, heading: 0.2, health: 80, energy: 70 }, run: 3, sea: false,
    shells: { n: 1, o: [], r: [] }, babies: [],
    inv: { counts: { pebble: 2 }, seen: ['pebble'], made: [] },
    fx: { buff: { shield: 0, jar: 0, kelp: 0, mimic: 0, feast: 0, tonic: 0 }, ink: 0, venom: false, lethal: false },
    dens: [{ x: 1, z: 2 }], decor: [{ id: 'pebble', x: 1.2, z: 2.2, rot: 0, denx: 1, denz: 2 }], carry: null, got: [], explored: [],
    env: { t: 0.4, abs: 10, kind: 'clear', target: 'clear', timer: 20, heat: 0, rain: 0, dark: 0 },
    lv: { xp: 0, b: [], st: {} }, journal: { seen: [], tab: 'bag' },
    missions: { met: ['sea'], states: { ocean_first_den: 'active' }, progress: {}, pinned: null, perks: [], trophies: ['Pearl Pin'] },
  };
  const up = readSaveText(JSON.stringify(v11));
  ok(up && up.v === 14 && up.missions.met.join() === 'sea' && up.missions.trophies.join() === 'Pearl Pin' && up.inv.counts.pebble === 2 && up.dens.length === 1 && up.decor.length === 1, 'a v11 save keeps missions, the satchel, dens and decor');
  ok(up.home.owned.length === 0 && up.home.charm === null && up.events.seen.length === 0 && up.guide.photos === 0 && up.guide.landmarks.length === 0, 'v11 gains an empty market, event list and guide');
  const messy = validateSave({ ...up, home: { owned: ['nope', 'pearl_lantern', 'pearl_lantern'], charm: 'cowrie_charm', polish: true }, events: { seen: ['bloom', 'nope', 'bloom'] }, guide: { landmarks: ['village', 'nope'], photos: 9.8 }, decor: [...up.decor, { id: 'Pearl Pin', x: 3, z: 4, rot: 1, denx: 1, denz: 2 }, { id: 'not-a-thing', x: 0, z: 0, rot: 0, denx: 0, denz: 0 }] });
  ok(messy.home.owned.join() === 'pearl_lantern' && messy.home.charm === null && messy.events.seen.join() === 'bloom' && messy.guide.landmarks.join() === 'village' && messy.guide.photos === 9, 'damaged home, events and guide blocks are cleaned');
  ok(messy.decor.some((p) => p.id === 'Pearl Pin') && !messy.decor.some((p) => p.id === 'not-a-thing') && isDecorId('Pearl Pin'), 'a trophy can be saved as decor and junk ids cannot');
  const old = readSaveText(JSON.stringify({ v: 10, seed: 45, fresh: true, octo: { heading: 0, health: 90, energy: 90 }, run: 0, sea: false, shells: { n: 0, o: [], r: [] }, babies: [], inv: { counts: {}, seen: [], made: [] }, fx: { buff: {}, ink: 0, venom: false }, dens: [], decor: [], carry: null, got: [], explored: [], env: { t: 0.2, abs: 1, kind: 'clear', target: 'clear', timer: 10, heat: 0, rain: 0, dark: 0 }, lv: { xp: 15, b: [], st: {} }, journal: { seen: [], tab: 'bag' } }));
  ok(old && old.v === 14 && old.missions && old.home && old.events && old.guide && old.lv.xp === 15, 'a v10 save still migrates, and gains missions plus the new blocks');
  const seen = validateSave({ ...up, guide: { landmarks: ['village', 'maze', 'lamp', 'nope', 'village'], photos: 4.2 } });
  ok(seen && seen.guide.landmarks.join() === 'village,maze,lamp' && seen.guide.photos === 4, 'guide landmarks round-trip in v12 and junk is dropped');
  ok(JSON.stringify(validateSave(seen).guide) === JSON.stringify(seen.guide), 'a seen guide validates again');
}

{
  ok(dayIndex(0, 720) === 0 && dayIndex(719, 720) === 0 && dayIndex(720, 720) === 1, 'day index follows the day length');
  ok(scheduledEvent(45, 0) === null && scheduledEvent(45, 3) === scheduledEvent(45, 3), 'day 0 is quiet and a later day is stable');
  const quiet = [];
  for (let d = 1; d < 40; d++) if (!scheduledEvent(45, d)) quiet.push(d);
  ok(quiet.length >= 1, 'some days stay quiet');
  ok(EVENT_IDS.every((id) => { for (let d = 1; d < 80; d++) if (scheduledEvent(7, d) === id) return true; return false; }), 'each event can be scheduled');
  ok(conditionsOk('lowtide', { band: BAND.shore, tide: -0.42, night: 0 }) && !conditionsOk('lowtide', { band: BAND.shore, tide: -0.2, night: 0 }) && !conditionsOk('lowtide', { band: BAND.sea, tide: -0.5, night: 0 }), 'low tide only on the shore when the tide is right out');
  ok(conditionsOk('bloom', { band: BAND.sea, night: 0.6, tide: 0 }) && !conditionsOk('bloom', { band: BAND.sea, night: 0.2, tide: 0 }) && !conditionsOk('bloom', { band: BAND.shore, night: 0.9, tide: 0 }), 'bloom only at night in the sea');
  ok(conditionsOk('meteors', { band: BAND.outback, night: 0.8, tide: 0 }) && !conditionsOk('meteors', { band: BAND.outback, night: 0.2, tide: 0 }) && !conditionsOk('meteors', { band: BAND.town, night: 0.9, tide: 0 }), 'meteors only at night in the outback');
  for (const how of ['event:lowtide', 'event:bloom', 'event:meteors']) ok(ENTRIES.some((e) => e.how === how && e.title && e.note), `journal has ${how}`);
  for (const how of ['landmark:village', 'landmark:clamhall', 'landmark:arch', 'landmark:lamp', 'landmark:redrock', 'landmark:drain', 'landmark:maze', 'reef:turtle', 'reef:shark', 'reef:fish', 'reef:star', 'trophy:any', 'trophy:Pearl Pin']) {
    const e = ENTRIES.find((x) => x.how === how);
    ok(!!e && e.title && e.note && !/toughen|armou?r|counter/i.test(e.title + e.note), `journal has ${how}`);
  }
  const au = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  const sp = au.slice(au.indexOf('  splash('), au.indexOf('  submerge('));
  ok(sp.startsWith("  splash(kind = 'pond', speed = 4)") && sp.includes('this.bubbles(small ? 3 : 7') && !/cicada/i.test(au), 'splash is unchanged and there is no cicada');
  ok(/kelpChime\(/.test(au) && /clamHum\(/.test(au) && /porchChime\(/.test(au) && /tinRain\(/.test(au), 'kelp, clam, porch and tin-roof sounds are in the audio');
}

const chrome = process.env.CHROME_PATH || [
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/opt/pw-browsers/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',
].find(existsSync);
const file = resolve('play/index.html');
if (!chrome || !existsSync(file)) {
  console.error(chrome ? 'play/index.html missing - run npm run build first' : 'No Chrome/Edge found. Set CHROME_PATH.');
  process.exit(2);
}

const browser = await puppeteer.launch({
  executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 700 });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 240)); });
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const url = pathToFileURL(file).href + '?autostart=1&seed=45&nosave=1';
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3 && window.__game.state === 'playing', { timeout: 240000 });
await page.evaluate(() => window.__game.teleportToVillage());
await page.evaluate(() => window.__game.advance(1));
await page.evaluate(() => {
  const G = window.__game;
  const v = G.game.village.plan;
  const y = G.game.world.seaLevel + 6;
  G.setDebugCam(v.x + 18, y, v.z + 14, v.x, G.game.world.heightAt(v.x, v.z) + 0.6, v.z);
});
await page.evaluate(() => window.__game.advance(0.2));
const info = await page.evaluate(() => {
  const g = window.__game.game;
  const v = g.village;
  const roles = [];
  v?.group?.traverse((o) => { if (o.userData?.role) roles.push(o.userData.role); });
  const names = (v?.group?.children || []).map((c) => c.name);
  return { roles, names, children: v?.group?.children?.length || 0, x: g.octopus.x, z: g.octopus.z };
});
ok(info.children >= 7, `village group has ${info.children} parts (${info.names.join(',')})`);
for (const role of ['homes', 'lanterns', 'plaza', 'arch', 'hall', 'stalls', 'shark']) {
  ok(info.roles.includes(role) || info.names.includes(role), `village has ${role}`);
}
const shot = resolve('docs/living-coast-village.png');
await page.screenshot({ path: shot });
ok(problems.length === 0, `no page errors (${problems.slice(0, 3).join(' | ') || 'clean'})`);

const market = await page.evaluate(() => {
  const G = window.__game;
  const stall = G.game.village.plan.stalls[0];
  G.teleport(stall.x + 0.4, stall.z);
  G.give('pebble', 4);
  G.give('shellhalf', 2);
  G.advance(0.05);
  const hint = document.getElementById('talk-hint').textContent;
  G.pressKey('Space');
  G.advance(0.25);
  const camo = G.game.octopus.camoWanted;
  const marketWhileCamo = G.game.marketOpen;
  G.releaseKey('Space');
  G.advance(0.05);
  G.pressKey('KeyE');
  G.advance(0.05);
  const panel = document.getElementById('market');
  const card = panel.querySelector('.mkt-card');
  const style = getComputedStyle(card);
  const names = [...panel.querySelectorAll('.mkt-row strong')].map((n) => n.textContent);
  const close = panel.querySelector('[data-act="close"]').textContent;
  panel.querySelector('[data-id="pearl_lantern"]').click();
  const after = { pebble: G.inv.count('pebble'), shell: G.inv.count('shellhalf'), owned: G.game.stalls.owned.slice() };
  panel.querySelector('[data-id="pearl_lantern"]').click();
  const still = G.game.stalls.owned.length;
  panel.querySelector('[data-act="close"]').click();
  const camp = G.game.world.npcCamps.find((c) => c.id === 'sea');
  G.teleport(camp.x, camp.z);
  G.advance(0.1);
  G.pressKey('KeyE');
  G.advance(0.05);
  return {
    hint, camo, marketWhileCamo,
    open: !panel.hidden === false ? false : true,
    wasOpen: names.length > 0 && !style.display,
    names, close,
    bg: style.backgroundImage || '',
    color: style.color,
    after, still,
    closed: panel.hidden,
    talk: !document.getElementById('dialogue').hidden,
    marketHidden: panel.hidden,
  };
});
ok(/Press E to interact/.test(market.hint) && /Reef Market/.test(market.hint), `near a stall the hint names the Reef Market (${market.hint})`);
ok(market.camo === true && market.marketWhileCamo === false, 'Space camouflages beside a stall and does not open the market');
ok(market.names.length === 10, `the market lists ${market.names.length} goods`);
ok(/14,\s*60,\s*70/.test(market.bg) && /242,\s*251,\s*255/.test(market.color), 'the market card is dark teal with light text');
ok(market.close === 'Close', 'the market closes with Close');
ok(market.after.pebble === 2 && market.after.shell === 1 && market.after.owned.includes('pearl_lantern'), `trade spends pebble and shell (${market.after.pebble}, ${market.after.shell})`);
ok(market.still === 1, 'trading the lantern again does not duplicate it');
ok(market.closed === true, 'Close hides the market');
ok(market.talk === true && market.marketHidden === true, 'E beside Nana Pearl opens dialogue, not the market');
ok(problems.length === 0, `still no page errors (${problems.slice(0, 3).join(' | ') || 'clean'})`);

const ev = await page.evaluate(() => {
  const G = window.__game, g = G.game, w = g.world;
  g.closeTalk?.();
  G.freezeTime(true);
  const find = (band) => {
    for (let z = -700; z <= 750; z += 18) {
      for (let x = -160; x <= 160; x += 20) {
        if (w.bandAt(x, z) !== band) continue;
        if (w.bandAt(x + 2, z) === band && w.bandAt(x, z + 2) === band) return { x, z };
      }
    }
    return null;
  };
  const shore = find(1), outback = find(4), sea = { x: g.village.plan.x, z: g.village.plan.z };
  G.setTide(-0.45);
  G.teleport(shore.x, shore.z);
  G.startEvent('lowtide');
  g.advance(0.3);
  const pools = G.events();
  const rewards = g._poolRewards || 0;
  G.startEvent('lowtide');
  g.advance(0.3);
  const rewards2 = g._poolRewards || 0;
  const seenTide = g.eventLog.seen.includes('lowtide') && g.journal.has('ev-lowtide');
  G.setTime(0.02);
  G.teleport(sea.x, sea.z);
  G.setHealth(50);
  G.startEvent('bloom');
  g.advance(0.35);
  const bloom = G.events();
  const sips = g._bloomSips || 0;
  G.startEvent('bloom');
  g.advance(0.25);
  const sips2 = g._bloomSips || 0;
  G.teleport(outback.x, outback.z);
  G.startEvent('meteors');
  g.advance(0.4);
  const sky = G.events();
  const star = g.events.star;
  if (star?.userData?.x != null) G.teleport(star.userData.x, star.userData.z);
  g.advance(0.25);
  const pebble = (g.decor.list || []).some((p) => p.id === 'starpebble');
  const seen = g.eventLog.seen.slice();
  G.startEvent('nope');
  G.setTime(0.5);
  G.teleport(sea.x, sea.z);
  g.advance(0.2);
  const off = G.events();
  G.setTide(-0.45);
  G.setTime(0.4);
  G.teleport(shore.x, shore.z);
  G.startEvent('lowtide');
  g.advance(0.15);
  G.setDebugCam(shore.x + 8, w.seaLevel + 6, shore.z + 6, shore.x, w.heightAt(shore.x, shore.z) + 0.2, shore.z);
  return { shore: !!shore, outback: !!outback, pools: pools.pools, rewards, rewards2, seenTide, bloom: bloom.bloom, sips, sips2, streaks: sky.streaks, pebble, seen, offBloom: off.bloom, offActive: off.active };
});
ok(ev.shore && ev.pools >= 1 && ev.rewards >= 1 && ev.seenTide, `low tide shows pools and a find can be collected (${ev.pools}, rewards ${ev.rewards})`);
ok(ev.rewards2 === ev.rewards, `forcing low tide again does not pay twice (${ev.rewards} -> ${ev.rewards2})`);
ok(ev.bloom && ev.sips === 1 && ev.sips2 === 1, `night bloom glows and the sip of moisture happens once (${ev.sips} -> ${ev.sips2})`);
ok(ev.outback && ev.streaks >= 1 && ev.pebble && ev.seen.includes('meteors'), `meteors leave streaks and a star pebble (${ev.streaks})`);
ok(ev.offBloom === false && !ev.offActive, 'clearing the event hides the bloom');
await page.screenshot({ path: resolve('docs/event-lowtide.png') });
await page.evaluate(() => {
  const G = window.__game, g = G.game, v = g.village.plan;
  G.setTime(0.02);
  G.teleport(v.x, v.z);
  G.startEvent('bloom');
  g.advance(0.2);
  G.setDebugCam(v.x + 8, g.world.seaLevel + 5, v.z + 6, v.x, g.world.seaLevel - 0.5, v.z);
});
await page.screenshot({ path: resolve('docs/event-bloom.png') });
await page.evaluate(() => {
  const G = window.__game, g = G.game, w = g.world;
  let spot = null;
  for (let z = -450; z < -290 && !spot; z += 20) for (let x = 250; x < 480; x += 24) if (w.bandAt(x, z) === 4) spot = { x, z };
  G.setTime(0.02);
  G.teleport(spot.x, spot.z);
  G.startEvent('meteors');
  g.advance(0.3);
  const h = w.heightAt(spot.x, spot.z);
  G.setDebugCam(spot.x + 6, h + 8, spot.z + 8, spot.x, h + 4, spot.z);
});
await page.screenshot({ path: resolve('docs/event-meteors.png') });
ok(problems.length === 0, `event page has no errors (${problems.slice(0, 3).join(' | ') || 'clean'})`);

const key = (code) => page.evaluate((c) => {
  const g = window.__game.game;
  if (g.paused) g.setPaused(false);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c === 'KeyP' ? 'p' : 'Escape', bubbles: true }));
  return { on: !!g.photo?.on, paused: !!g.paused, state: g.state };
}, code);

const blocked = await page.evaluate(() => {
  const G = window.__game, g = G.game;
  g.closeTalk?.();
  g.closeMarket?.();
  if (g.satchelOpen) g.closeSatchel();
  if (g.paused) g.setPaused(false);
  G.clearDebugCam();
  G.startEvent('nope');
  g.openTalk('sea');
  const talking = !!g.session;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }));
  const duringTalk = !!g.photo?.on;
  g.closeTalk();
  g.openSatchel();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }));
  const duringBag = !!g.photo?.on;
  g.closeSatchel();
  if (g.paused) g.setPaused(false);
  return { talking, duringTalk, duringBag, paused: g.paused, satchel: g.satchelOpen };
});
ok(blocked.talking && blocked.duringTalk === false && blocked.duringBag === false && blocked.paused === false, `P does nothing while talking or in the satchel (${JSON.stringify(blocked)})`);

const pressed = await key('KeyP');
const opened = await page.evaluate(() => {
  const g = window.__game.game;
  const hidden = ['talk-hint', 'mission-pin', 'minimap', 'clock'].every((id) => document.getElementById(id)?.hidden === true);
  const strip = document.getElementById('photo');
  const c0 = { x: g.camera.position.x, y: g.camera.position.y, z: g.camera.position.z };
  g.photo.orbit(120, -30);
  g.input.keys.add('KeyD');
  g.photo.update(0.05);
  g.input.keys.delete('KeyD');
  const c1 = { x: g.camera.position.x, y: g.camera.position.y, z: g.camera.position.z };
  const moved = Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z);
  const rt = g.runTime;
  return { on: !!g.photo?.on, hidden, strip: strip && strip.hidden === false, moved, rt, paused: g.paused };
});
ok(pressed.on && opened.on && opened.hidden && opened.strip && opened.moved > 0.15 && opened.paused === false, `P opens photo mode, hides overlays and orbits (${opened.moved.toFixed(2)}; press ${JSON.stringify(pressed)})`);
const frozenAt = opened.rt;
await new Promise((r) => setTimeout(r, 450));
const frozen = await page.evaluate((rt) => ({ rt: window.__game.game.runTime, same: Math.abs(window.__game.game.runTime - rt) < 0.05, on: !!window.__game.game.photo?.on }), frozenAt);
ok(frozen.on && frozen.same, `photo mode freezes the world (${frozenAt.toFixed(2)} -> ${frozen.rt.toFixed(2)})`);

const shotPhoto = await page.evaluate(() => {
  const g = window.__game.game;
  const downloads = [];
  const orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    downloads.push(this.download || '');
    return orig.apply(this, arguments);
  };
  const saved = g.photo.save();
  HTMLAnchorElement.prototype.click = orig;
  const hide = document.querySelector('#photo [data-act="hide"]');
  hide?.click();
  const hiddenOcto = g.octopus.group.visible === false;
  hide?.click();
  const shownOcto = g.octopus.group.visible === true;
  return {
    saved, hiddenOcto, shownOcto,
    name: downloads[0] || g.photo.lastName,
    head: (g.photo.lastPng || '').slice(0, 22),
    len: (g.photo.lastPng || '').length,
    colours: g.photo.colours,
    photos: g.guideState?.photos || 0,
  };
});
ok(shotPhoto.saved && shotPhoto.name === 'octoventure-photo.png' && shotPhoto.head === 'data:image/png;base64,' && shotPhoto.len > 1000 && shotPhoto.colours >= 2 && shotPhoto.photos >= 1 && shotPhoto.hiddenOcto && shotPhoto.shownOcto, `save photo is a real PNG named octoventure-photo.png (${shotPhoto.colours} colours, ${shotPhoto.len} chars)`);

await page.evaluate(() => document.querySelector('#photo [data-act="close"]')?.click());
const closed = await page.evaluate(() => {
  const g = window.__game.game;
  return { on: !!g.photo?.on, paused: g.paused, rt: g.runTime };
});
ok(closed.on === false && closed.paused === false, 'Close leaves photo mode without pausing');
await key('KeyP');
await key('Escape');
const esc = await page.evaluate(() => {
  const g = window.__game.game;
  return { on: !!g.photo?.on, paused: g.paused, rt: g.runTime };
});
ok(esc.on === false && esc.paused === false, 'Esc leaves photo mode without pausing');
// each frame advances game time by at most 0.05 s, so on a slow runner one frame inside a fixed
// wait can look frozen. Poll for up to 3 s until game time has clearly moved on.
let moving = false;
for (let i = 0; i < 30 && !moving; i++) {
  await new Promise((r) => setTimeout(r, 100));
  moving = await page.evaluate((rt) => window.__game.game.runTime > rt + 0.06, esc.rt);
}
ok(moving, 'the world moves again after photo mode');

const guide = await page.evaluate(() => {
  const G = window.__game, g = G.game, ROCK = { x: 430, z: -385 };
  const go = (x, z) => { G.teleport(x, z); g.advance(0.35); };
  const v = g.village.plan;
  go(v.x, v.z);
  go(v.hall.x, v.hall.z);
  go(v.arch.x, v.arch.z);
  const shark = g.village.shark?.position;
  if (shark) go(shark.x, shark.z);
  const grot = g.reef.grotto;
  if (grot) go(grot.x, grot.z);
  go(ROCK.x, ROCK.z);
  const drain = g.places.plan.pois.find((p) => p.id === 'drain');
  if (drain) go(drain.x, drain.z);
  const maze = g.places.plan.maze;
  if (maze) go(maze.x, maze.z);
  if (g.places.indoor || g.places.phase) g.places.leaveNow();
  g.places.tryEnterTower();
  g.advance(0.55);
  const lamp = g.guideState.landmarks.includes('lamp') && g.journal.has('lm-lamp');
  g.places.leaveNow();
  g.missions.trophies = ['Pearl Pin'];
  g.advance(0.2);
  const ids = ['lm-village', 'lm-hall', 'lm-arch', 'lm-lamp', 'lm-rock', 'lm-drain', 'lm-maze', 'rf-turtle', 'rf-shark', 'rf-fish', 'rf-star', 'tr-any', 'tr-pin', 'ev-lowtide'];
  const has = Object.fromEntries(ids.map((id) => [id, g.journal.has(id)]));
  g.openSatchel();
  g.satchel.setTab('journal');
  g.satchel.render();
  const dom = [...document.querySelectorAll('[data-ent]')].map((el) => el.dataset.ent);
  const sil = document.querySelector('[data-ent="lm-village"]');
  g.closeSatchel();
  if (g.paused) g.setPaused(false);
  return { has, landmarks: g.guideState.landmarks.slice(), dom: ids.every((id) => dom.includes(id)), lamp, seenClass: sil ? sil.className : '' };
});
ok(guide.has['lm-village'] && guide.has['lm-hall'] && guide.has['lm-arch'] && guide.lamp && guide.has['lm-rock'] && guide.has['lm-drain'] && guide.has['lm-maze'], `landmarks are discovered (${guide.landmarks.join(',')})`);
ok(guide.has['rf-turtle'] && guide.has['rf-shark'] && guide.has['rf-fish'] && guide.has['rf-star'], 'reef life is discovered');
ok(guide.has['tr-any'] && guide.has['tr-pin'] && guide.has['ev-lowtide'] && guide.dom, 'journal shows landmarks, reef life, trophies and events');
ok(/got/.test(guide.seenClass), 'a seen landmark is drawn in, not left as a silhouette');

const sound = await page.evaluate(() => {
  const G = window.__game, g = G.game, w = g.world;
  while ((g.soundMode ?? 0) !== 0) g.cycleSound();
  g.audio.muted = false;
  if (g.places.indoor || g.places.phase) g.places.leaveNow();
  const before = { ...g.audio.placeHits };
  const fan = g.village.sway?.[0];
  if (!fan) return { kelp: false, clam: false, porch: false, tin: false, miss: true, fan: false, hits: { ...g.audio.placeHits } };
  G.teleport(g.village.plan.x, g.village.plan.z);
  g.advance(0.45);
  G.teleport(fan.position.x, fan.position.z);
  g.advance(0.5);
  const kelp = g.audio.placeHits.kelp > before.kelp;
  const swim = g.octopus.swim;
  G.teleport(g.village.plan.hall.x, g.village.plan.hall.z);
  g.advance(0.45);
  const clam = g.audio.placeHits.clam > (before.clam || 0);
  let porchSpot = null;
  for (let z = 20; z < 280 && !porchSpot; z += 14) {
    for (let x = -180; x < 180; x += 16) {
      const b = w.biomeAt(x, z);
      if ((b === 'suburb' || b === 'town') && w.bandAt(x, z) === 2) { porchSpot = { x, z, b }; break; }
    }
  }
  if (!porchSpot || !fan) return { kelp: false, clam: false, porch: false, tin: false, swim, miss: true, fan: !!fan, hits: { ...g.audio.placeHits } };
  G.teleport(porchSpot.x, porchSpot.z);
  g.env.gustT = 3;
  g.env.gustLen = 5;
  g.env.nextGust = 40;
  g.advance(0.45);
  const porch = g.audio.placeHits.porch > before.porch;
  const gust = g.world.gust;
  const home = g.places.plan.homes[0];
  g.places.tryEnter(home);
  g.advance(0.55);
  g.env.target = 'rain';
  g.env.kind = 'rain';
  g.env.rain = 0.8;
  g.env.timer = 90;
  g.advance(0.45);
  const tin = g.audio.placeHits.tin > before.tin;
  const indoor = !!g.places.indoor && !g.places.tower;
  g.places.leaveNow();
  return { kelp, clam, porch, tin, swim, gust, indoor, biome: porchSpot?.b || null, hits: { ...g.audio.placeHits }, muted: g.audio.muted };
});
ok(sound.kelp && sound.clam && sound.porch && sound.tin && sound.muted === false, `place sounds play with sound on (${JSON.stringify(sound)})`);
ok(problems.length === 0, `photo and guide page has no errors (${problems.slice(0, 3).join(' | ') || 'clean'})`);

const page2 = await browser.newPage();
await page2.setViewport({ width: 1100, height: 700 });
const problems2 = [];
page2.on('pageerror', (e) => problems2.push(e.message));
const bare = pathToFileURL(file).href + '?autostart=1';
await page2.goto(bare, { waitUntil: 'load', timeout: 120000 });
await page2.waitForFunction(() => window.__game && window.__game.state === 'playing' && window.__game.frame > 3, { timeout: 240000 });
const placed = await page2.evaluate(async () => {
  const G = window.__game, g = G.game;
  G.freezeTime(true);
  const home = g.world.home;
  G.teleport(home.x, home.z);
  g.advance(0.2);
  G.give('pebble', 3);
  G.give('shellhalf', 1);
  const crafted = G.craft('den');
  const used = G.use('den');
  g.missions.trophies = ['Pearl Pin'];
  g.openSatchel();
  g.satchel.render();
  const btn = document.querySelector('button.keep[data-id="Pearl Pin"]');
  const box = btn ? btn.getBoundingClientRect() : null;
  return { crafted, used, dens: g.abilities.dens.length, hasBtn: !!btn, box: box && { x: box.x + 8, y: box.y + 8 } };
});
ok(placed.crafted && placed.used && placed.dens === 1 && placed.hasBtn, `the bag shows the Pearl Pin and a den is down (${placed.dens})`);
if (placed.box) {
  await page2.mouse.move(placed.box.x, placed.box.y);
  await page2.mouse.down();
  await page2.mouse.move(12, 12, { steps: 4 });
  await page2.mouse.up();
}
const carried = await page2.evaluate(() => {
  const g = window.__game.game;
  const carry = g.decor.carry;
  g.closeSatchel();
  const o = g.octopus;
  o.speed = 0;
  o.moving = false;
  const den = g.abilities.dens[0];
  g.advance(0.9);
  const piece = g.decor.list[0];
  const saved = g.saveNow('trophy');
  return {
    carry, placed: piece?.id || null, n: g.decor.list.length, saved,
    stillCarry: g.decor.carry, den: den && { x: den.x, z: den.z }, ox: o.x, oz: o.z,
    water: den ? g.world.waterAt(den.x + 1.2, den.z) : null,
  };
});
ok(carried.carry === 'Pearl Pin' && carried.stillCarry == null && carried.placed === 'Pearl Pin' && carried.saved, `dragging the pin from the bag sets it by the den (${JSON.stringify(carried)})`);
await page2.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 });
await page2.waitForFunction(() => window.__game && window.__game.frame > 3 && window.__game.state === 'menu', { timeout: 240000 });
await page2.click('#play');
await page2.waitForFunction(() => window.__game && window.__game.state === 'playing', { timeout: 30000 });
const back = await page2.evaluate(() => {
  const G = window.__game, g = G.game;
  const piece = g.decor.list[0];
  if (!piece) return { n: 0 };
  G.teleport(piece.x, piece.z);
  g.advance(0.05);
  G.pressKey('KeyX');
  g.advance(0.05);
  return { n: g.decor.list.length, carry: g.decor.carry, id: piece.id };
});
ok(back.id === 'Pearl Pin' && back.n === 0 && back.carry === 'Pearl Pin', `the pin survives reload and a nip picks it up (${back.n}, ${back.carry})`);
ok(problems2.length === 0, `trophy page has no errors (${problems2.slice(0, 2).join(' | ') || 'clean'})`);

await browser.close();

if (failed) { console.error(`\n${failed} expansion check(s) FAILED`); process.exit(1); }
console.log('\nexpansion checks passed');
