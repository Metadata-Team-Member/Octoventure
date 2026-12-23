// HUD, feel, jetty and reef-market checks. Run after `npm run build`.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { frameDt } from '../src/util/rng.js';
import { CONFIG } from '../src/config.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

ok(frameDt(2) === 0.05 && frameDt(1 / 60) === 1 / 60, 'a long frame stays capped at 50 ms');
ok(CONFIG.octopus.waterSpeedMult > 1 && CONFIG.camera.maxPitch <= 1.22, 'wading stays quicker than a walk, and the lens stops short of straight down');

const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/opt/google/chrome/chrome'].find(existsSync);
if (!chrome) { console.error('No Chrome found'); process.exit(2); }
const file = resolve('play/index.html');
if (!existsSync(file)) { console.error('play/index.html missing'); process.exit(2); }

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.setViewport({ width: 1280, height: 800 });
await page.goto(pathToFileURL(file).href + '?seed=2026&nosave=1', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3, { timeout: 240000 });

const boot = await page.evaluate(() => {
  const b = document.getElementById('play');
  return { text: b.textContent, disabled: b.disabled, state: window.__game.state };
});
ok(boot.text === 'Play' && boot.disabled === false && boot.state === 'menu', `Play is ready once the scene is (${boot.text}, disabled ${boot.disabled})`);
await page.click('#play');
await page.evaluate(() => { const G = window.__game; G.clearPredators(); G.freezeTime(true); G.setTime(0.45); });

const hud = await page.evaluate(() => {
  const g = window.__game.game;
  if (g.paused) g.setPaused(false);
  g.playHud.update(0.016);
  const root = document.getElementById('play-hud').shadowRoot;
  const text = root.textContent || '';
  const slots = [...root.querySelectorAll('.quick button')].map((b) => b.querySelector('kbd')?.textContent + ':' + b.dataset.id);
  const body = document.body.innerText;
  return {
    goal: /Swim to Nana Pearl in Coralhaven/.test(text),
    tide: /Tide request/.test(text),
    level: /Level/.test(text),
    moist: /Moisture/.test(text),
    stam: /Stamina/.test(text),
    slots,
    leaked: /\b(level|xp|badge)\b/i.test(body),
    state: g.state,
  };
});
ok(hud.goal && hud.tide && hud.level && hud.moist && hud.stam, 'the tracker and vitals show the first swim, the tide request, level, moisture and stamina');
ok(hud.slots.length === 4 && hud.slots.map((s) => s[0]).join('') === '1234', `quick slots are 1 to 4 (${hud.slots.join(' ')})`);
ok(!hud.leaked, 'those words stay out of the page text');

const pins = await page.evaluate(() => {
  const g = window.__game.game;
  g.minimapOn = true; g.minimap.setOn(true); g.minimap.draw();
  const kinds = g.landmarks().map((p) => p.kind).sort();
  const root = document.getElementById('play-hud').shadowRoot;
  const legend = root.querySelector('.legend').textContent;
  g.openSatchel();
  g.satchel.setTab('map');
  const map = document.querySelector('#satchel .map-legend')?.textContent || '';
  g.closeSatchel();
  if (g.paused) g.setPaused(false);
  return { kinds, legend, map };
});
ok(pins.kinds.includes('village') && pins.kinds.includes('pearl') && pins.kinds.includes('home'), `markers exist for Coralhaven, Nana Pearl and home (${pins.kinds.join(',')})`);
ok(/Coralhaven/.test(pins.legend) && /Home/.test(pins.legend) && /Nana Pearl/.test(pins.legend), 'the minimap legend names each marker');
ok(/Coralhaven/.test(pins.map) && /Home/.test(pins.map) && /Nana Pearl/.test(pins.map), 'the satchel map carries the same legend');

const lay = await page.evaluate(() => {
  const g = window.__game.game;
  if (g.paused) g.setPaused(false);
  g.minimapOn = true; g.minimap.setOn(true);
  g.playHud.update(0);
  const root = document.getElementById('play-hud').shadowRoot;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  };
  const parts = {
    tracker: box(root.querySelector('.tracker')),
    vitals: box(root.querySelector('.vitals')),
    quick: box(root.querySelector('.quick')),
    legend: box(root.querySelector('.legend')),
    clock: box(document.getElementById('clock')),
    map: box(document.getElementById('minimap')),
  };
  const hit = (a, b) => a.w > 2 && b.w > 2 && !(a.r <= b.l + 1 || a.l >= b.r - 1 || a.b <= b.t + 1 || a.t >= b.b - 1);
  const ids = Object.keys(parts);
  const pairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (hit(parts[ids[i]], parts[ids[j]])) pairs.push(ids[i] + '+' + ids[j]);
  const panel = document.querySelector('#satchel .sat-panel');
  g.openSatchel();
  const sat = panel.getBoundingClientRect();
  g.closeSatchel();
  if (g.paused) g.setPaused(false);
  return { pairs, satW: sat.width, satL: sat.left, satR: sat.right, vw: innerWidth, vh: innerHeight };
});
ok(lay.pairs.length === 0, `desktop HUD does not overlap (${lay.pairs.join(', ') || 'clear'})`);
ok(lay.satW >= 1000 && lay.satL >= 0 && lay.satR <= lay.vw + 1, `the satchel is wide and on screen (${Math.round(lay.satW)} px)`);

await page.setViewport({ width: 390, height: 844 });
const phone = await page.evaluate(() => {
  const g = window.__game.game;
  if (g.satchelOpen) g.closeSatchel();
  if (g.paused) g.setPaused(false);
  document.getElementById('touch').hidden = false;
  g.minimapOn = true; g.minimap.setOn(true);
  g.tideClock.update(g.env, false);
  g.playHud.update(0);
  const root = document.getElementById('play-hud').shadowRoot;
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const parts = {
    tracker: box(root.querySelector('.tracker')),
    vitals: box(root.querySelector('.vitals')),
    quick: box(root.querySelector('.quick')),
    stick: box(document.getElementById('stick')),
    camo: box(document.getElementById('btn-camo')),
    clock: box(document.getElementById('clock')),
    map: box(document.getElementById('minimap')),
    bag: box(document.getElementById('btn-bag')),
    menu: box(document.getElementById('btn-menu')),
  };
  const hit = (a, b) => a.w > 2 && b.w > 2 && !(a.r <= b.l + 1 || a.l >= b.r - 1 || a.b <= b.t + 1 || a.t >= b.b - 1);
  const ids = Object.keys(parts);
  const pairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (hit(parts[ids[i]], parts[ids[j]])) pairs.push(ids[i] + '+' + ids[j]);
  document.getElementById('touch').hidden = true;
  return { pairs };
});
ok(phone.pairs.length === 0, `phone HUD stays clear of the controls (${phone.pairs.join(', ') || 'clear'})`);
await page.setViewport({ width: 1280, height: 800 });

const feel = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus;
  if (g.paused) g.setPaused(false);
  const item = g.gather.items().find((q) => !q.got && q.kind === 'kelp') || g.gather.items().find((q) => !q.got && q.id[0] === 'o');
  g.playHud.toasts.length = 0;
  g.playHud.showing = null;
  g.playHud.el.toasts.innerHTML = '';
  const ding0 = g.audio.dingHits || 0;
  G.teleport(item.x + 1.4, item.z);
  g.advance(0.05);
  const prompt = g.gatherPrompt();
  G.teleport(item.x, item.z);
  g.gather.scan(o);
  g.advance(0.35);
  const root = document.getElementById('play-hud').shadowRoot;
  const pop = root.querySelector('.pop')?.textContent || '';
  g.advance(0.9);
  const toast = (root.querySelector('.toast')?.textContent || '') + g.playHud.toasts.map((t) => t.text).join(' ');
  const ding = (g.audio.dingHits || 0) - ding0;
  const notes = g.audio.scoopNotes.length;
  G.teleportToOcean(18);
  g.input.yaw = Math.atan2(-(g.world.dir?.x || 0), -(g.world.dir?.z || 1));
  o.swim = 1;
  o.stamina = 100;
  G.pressKey('KeyW'); G.pressKey('ShiftLeft');
  g.advance(1.3);
  const boosted = { stam: o.stamina, on: o.boosting, sprint: o.sprinting, jet: g.audio.jetHits || 0, speed: o.speed };
  G.releaseKey('ShiftLeft');
  const low = o.stamina;
  g.advance(1.2);
  const regen = o.stamina > low + 8 && o.boosting === false;
  G.releaseKey('KeyW');
  const sun = g.nooks.list.find((n) => n.id === 'sun');
  G.teleport(sun.x, sun.z);
  o.swim = 0;
  G.pressKey('KeyW'); G.pressKey('ShiftLeft');
  g.advance(0.45);
  const land = { sprint: o.sprinting, water: o.waterKind, stam: o.stamina };
  G.releaseKey('KeyW'); G.releaseKey('ShiftLeft');
  return { prompt, pop, toast, ding, notes, boosted, regen, land, kind: item.kind };
});
ok(/Swim over to collect/.test(feel.prompt), `a nearby gatherable shows a prompt (${feel.prompt})`);
ok(/\+1 /.test(feel.pop) && feel.notes > 0, `a pickup shows a +1 pill and rings the scoop chime (${feel.pop})`);
ok(/First Discovery/.test(feel.toast) && feel.ding > 0, `the first of a kind raises a toast and a ding (${feel.toast})`);
ok(feel.boosted.on && feel.boosted.sprint && feel.boosted.stam < 80 && feel.boosted.jet > 0, `shift in the water spends stamina and whooshes (${feel.boosted.stam.toFixed(0)}, jet ${feel.boosted.jet})`);
ok(feel.regen, 'stamina returns when the boost lets go');
ok(feel.land.sprint === true && !feel.land.water, `shift on land still sprints (${feel.land.water})`);

const pier = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus;
  G.releaseKey('KeyW'); G.releaseKey('ShiftLeft');
  const n = g.nooks.list.find((q) => q.id === 'jetty');
  const yaw = n.deck.yaw, rows = [];
  for (let lz = 0; lz <= 2.8; lz += 0.35) {
    const x = n.x + Math.sin(yaw) * lz, z = n.z + Math.cos(yaw) * lz;
    G.teleport(x, z);
    g.advance(0.12);
    rows.push({ swim: o.swim, y: o.y, deck: g.nooks.deckAt(o.x, o.z), gap: Math.abs(o.y - (g.nooks.deckAt(o.x, o.z) || 0)) });
  }
  const shell = g.nooks.list.find((q) => q.id === 'shell');
  return { rows, seat: shell.seatY };
});
ok(pier.rows.every((r) => r.deck != null && r.swim === 0 && r.gap < 0.05), `the jetty holds the octopus for its whole length (${pier.rows.map((r) => r.gap.toFixed(2)).join(' ')})`);
ok(pier.seat >= 0.12 && pier.seat < 0.2, `the shell bowl seat sits inside the rim (${pier.seat})`);

const market = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus;
  const stall = g.village.plan.stalls[0];
  G.teleport(stall.x + 0.4, stall.z);
  const x0 = o.x, z0 = o.z;
  o.swim = 1;
  g.advance(1.2);
  const drift = Math.hypot(o.x - x0, o.z - z0);
  const hint = document.getElementById('talk-hint').textContent;
  let keepers = 0;
  g.village.group.traverse((obj) => { if (obj.name === 'keeper') keepers++; });
  g.inv.reset();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
  g.advance(0.05);
  const first = document.querySelector('#market .mkt-row button')?.textContent;
  g.closeMarket();
  G.give('coral', 1);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
  g.advance(0.05);
  document.querySelector('#market [data-id="coral_sprig"]')?.click();
  const owned = g.stalls.owned.includes('coral_sprig');
  const left = g.inv.count('coral');
  g.closeMarket();
  if (g.paused) g.setPaused(false);
  // Esc while the pointer still reports locked
  G.mockLock(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  const paused = g.paused === true;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  const resumed = g.paused === false;
  G.mockLock(null);
  if (g.paused) g.setPaused(false);
  return { drift, hint, keepers, first, owned, left, paused, resumed };
});
ok(market.drift < 0.35, `the market does not drift the octopus (${market.drift.toFixed(2)} m)`);
ok(/Press E to interact — Reef Market/.test(market.hint), `the stall prompt names the market (${market.hint})`);
ok(market.keepers >= 3, `each stall has a shopkeeper (${market.keepers})`);
ok(market.first === 'Need more' && market.owned && market.left === 0, `the lantern still needs more, and one coral buys the sprig (${market.first}, left ${market.left})`);
ok(market.paused && market.resumed, 'Esc pauses and resumes even while the pointer stays locked');

ok(problems.length === 0, `no page errors (${problems.slice(0, 2).join(' | ') || 'clean'})`);
await browser.close();
if (failed) process.exit(1);
