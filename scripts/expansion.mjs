// Living Coast expansion checks. Node logic, then the live build in headless Chrome.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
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
  ok(a.depth >= 0.8 && a.depth <= 4, `seed ${seed}: seabed depth ${a.depth.toFixed(2)}`);
  ok(far(shell) >= 14 && far(pearl) >= 14 && far(grotto) >= 14, `seed ${seed}: clear of shell, Nana Pearl and the grotto (${far(shell).toFixed(1)}, ${far(pearl).toFixed(1)}, ${far(grotto).toFixed(1)})`);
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
  ok(SAVE_VERSION === 12, 'save version is 12');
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
  ok(up && up.v === 12 && up.missions.met.join() === 'sea' && up.missions.trophies.join() === 'Pearl Pin' && up.inv.counts.pebble === 2 && up.dens.length === 1 && up.decor.length === 1, 'a v11 save keeps missions, the satchel, dens and decor');
  ok(up.home.owned.length === 0 && up.home.charm === null && up.events.seen.length === 0 && up.guide.photos === 0 && up.guide.landmarks.length === 0, 'v11 gains an empty market, event list and guide');
  const messy = validateSave({ ...up, home: { owned: ['nope', 'pearl_lantern', 'pearl_lantern'], charm: 'cowrie_charm', polish: true }, events: { seen: ['bloom', 'nope', 'bloom'] }, guide: { landmarks: ['village', 'nope'], photos: 9.8 }, decor: [...up.decor, { id: 'Pearl Pin', x: 3, z: 4, rot: 1, denx: 1, denz: 2 }, { id: 'not-a-thing', x: 0, z: 0, rot: 0, denx: 0, denz: 0 }] });
  ok(messy.home.owned.join() === 'pearl_lantern' && messy.home.charm === null && messy.events.seen.join() === 'bloom' && messy.guide.landmarks.join() === 'village' && messy.guide.photos === 9, 'damaged home, events and guide blocks are cleaned');
  ok(messy.decor.some((p) => p.id === 'Pearl Pin') && !messy.decor.some((p) => p.id === 'not-a-thing') && isDecorId('Pearl Pin'), 'a trophy can be saved as decor and junk ids cannot');
  const old = readSaveText(JSON.stringify({ v: 10, seed: 45, fresh: true, octo: { heading: 0, health: 90, energy: 90 }, run: 0, sea: false, shells: { n: 0, o: [], r: [] }, babies: [], inv: { counts: {}, seen: [], made: [] }, fx: { buff: {}, ink: 0, venom: false }, dens: [], decor: [], carry: null, got: [], explored: [], env: { t: 0.2, abs: 1, kind: 'clear', target: 'clear', timer: 10, heat: 0, rain: 0, dark: 0 }, lv: { xp: 15, b: [], st: {} }, journal: { seen: [], tab: 'bag' } }));
  ok(old && old.v === 12 && old.missions && old.home && old.events && old.guide && old.lv.xp === 15, 'a v10 save still migrates, and gains missions plus the new blocks');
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
ok(market.hint.includes('Trade'), `near a stall the hint says trade (${market.hint})`);
ok(market.camo === true && market.marketWhileCamo === false, 'Space camouflages beside a stall and does not open the market');
ok(market.names.length === 10, `the market lists ${market.names.length} goods`);
ok(/14,\s*60,\s*70/.test(market.bg) && /242,\s*251,\s*255/.test(market.color), 'the market card is dark teal with light text');
ok(market.close === 'Close', 'the market closes with Close');
ok(market.after.pebble === 2 && market.after.shell === 1 && market.after.owned.includes('pearl_lantern'), `trade spends pebble and shell (${market.after.pebble}, ${market.after.shell})`);
ok(market.still === 1, 'trading the lantern again does not duplicate it');
ok(market.closed === true, 'Close hides the market');
ok(market.talk === true && market.marketHidden === true, 'E beside Nana Pearl opens dialogue, not the market');
ok(problems.length === 0, `still no page errors (${problems.slice(0, 3).join(' | ') || 'clean'})`);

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
