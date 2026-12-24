// Coralhaven living-reef checks: stand-ins, a stable layout, floor seating, clear interactables,
// coral counts, basin draw calls, and reef life that stays finite for two minutes.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WorldData } from '../src/world/worldData.js';
import { planVillage } from '../src/world/villagePlan.js';
import { havenFloorAt } from '../src/world/havenDress.js';
import { CORALHAVEN_SLOTS } from '../src/world/coralhavenModel.js';
import {
  DECOR_SLOT_NAMES, LIFE_SLOT_NAMES, decorStandIn, planHavenDecor, lifePosition, interactableZones,
} from '../src/world/havenDecor.js';
import { PLOT_DECOR, cleanPlotDecor, buyPlotDecor } from '../src/systems/plotDecor.js';
import { pearlPrice } from '../src/systems/market.js';
import { GameAudio } from '../src/audio.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

for (const name of [...DECOR_SLOT_NAMES, ...LIFE_SLOT_NAMES]) {
  ok(CORALHAVEN_SLOTS.includes(name), `${name} is a Coralhaven slot`);
  const geo = decorStandIn(name);
  ok(!!geo && geo.attributes?.position?.count > 0, `${name} has a procedural stand-in`);
}

ok(pearlPrice(120, 0) === 120 && pearlPrice(120, 4) === 106 && pearlPrice(200, 4) === 176 && pearlPrice(600, 12) === 420, 'home decor uses the baby discount');
ok(cleanPlotDecor(['jellyLantern', 'nope', 'jellyLantern', 'miniFountain']).join() === 'jellyLantern,miniFountain', 'owned decor keeps known ids once');
ok(cleanPlotDecor(Array.from({ length: 40 }, () => 'pearlPath')).length === 1, 'duplicates collapse');
const bought = buyPlotDecor(100, [], 'jellyLantern', 0);
ok(!bought.ok && bought.reason === 'poor', 'a short wallet cannot buy a lantern');
const got = buyPlotDecor(120, [], 'jellyLantern', 0);
ok(got.ok && got.pearls === 0 && got.owned.join() === 'jellyLantern', '120 pearls buys the jelly lantern');
ok(buyPlotDecor(500, got.owned, 'jellyLantern', 0).reason === 'owned', 'a piece is not bought twice');
ok(PLOT_DECOR.length === 5, 'five home decor pieces');
const pa = new GameAudio();
const pFreq = pa.pearlPickup(1.5);
ok(pa.pearlHits === 1 && pa.scoopNotes.length === 1 && pFreq > 0, 'pearlPickup records a pearl chime hit and scoop note');

function seated(layout) {
  const out = [];
  if (layout.fountain?.seat) out.push(layout.fountain);
  for (const s of layout.stones) if (s.seat) out.push(s);
  for (const k of Object.keys(layout.coral)) for (const c of layout.coral[k]) if (c.seat !== false) out.push(c);
  for (const s of layout.shells) if (s.seat) out.push(s);
  for (const s of layout.lanterns) if (s.seat) out.push(s);
  for (const s of layout.gardens) if (s.seat) out.push(s);
  return out;
}

for (const seed of [45, 7, 2026]) {
  const world = new WorldData(seed);
  const plan = planVillage(world);
  const a = planHavenDecor(world, plan);
  const b = planHavenDecor(world, plan);
  ok(JSON.stringify(a) === JSON.stringify(b), `seed ${seed} lays the reef out the same way twice`);
  ok(a.coralCount >= 300 && a.coralCount <= 600, `seed ${seed} coral count is ${a.coralCount} (want 300–600)`);
  const zones = interactableZones(plan);
  let gap = 0, sunk = 0, close = 0;
  for (const p of seated(a)) {
    const floor = havenFloorAt(world, plan, p.x, p.z);
    if (!(p.y >= floor - 1e-3)) sunk++;
    if (Math.abs(p.y - floor) > 0.15) gap++;
    for (const z of zones) {
      if ((p.x - z.x) ** 2 + (p.z - z.z) ** 2 < 3 * 3) close++;
    }
  }
  ok(gap === 0 && sunk === 0, `seed ${seed} seated props sit on the floor (gaps ${gap}, sunk ${sunk})`);
  ok(close === 0, `seed ${seed} keeps 3 m clear of every interactable (${close} too close)`);
  const nana = Math.hypot(a.fountain.x - plan.x, a.fountain.z - plan.z);
  ok(nana >= 3 && nana < 6, `seed ${seed} fountain stays on the plaza and clear of Nana (${nana.toFixed(2)} m)`);
  const pose = { x: 0, y: 0, z: 0, ry: 0, rx: 0, s: 1 };
  let bad = 0;
  for (let t = 0; t <= 120; t += 0.5) {
    for (const item of a.life) {
      lifePosition(item, t, pose);
      if (![pose.x, pose.y, pose.z, pose.ry, pose.rx, pose.s].every(Number.isFinite)) bad++;
      if (pose.y < item.fy - 0.05) bad++;
    }
  }
  ok(bad === 0 && a.life.length > 20, `seed ${seed} reef life stays finite for 120 s (${a.life.length} creatures)`);
  ok(a.flags.length >= 12 && a.flags.length <= 18 && a.flags.every((f) => f.seat === false), `seed ${seed} kelp bunting hangs between roofs (${a.flags.length} flags)`);
}

const html = resolve('play/index.html');
const chrome = process.env.CHROME_PATH;
if (!existsSync(html) || !chrome) {
  ok(false, 'play/index.html and CHROME_PATH are required for the basin draw-call check');
} else {
  const browser = await puppeteer.launch({
    executablePath: chrome, headless: true,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e.message).slice(0, 180)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 180)); });
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(pathToFileURL(html).href + '?autostart=1&seed=45&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__game && window.__game.frame > 8 && window.__game.state === 'playing', { timeout: 180000 });
  const info = await page.evaluate(() => {
    const G = window.__game, g = G.game;
    G.clearPredators();
    G.freezeTime(true); G.setTime(0.42); G.setWeather('clear');
    const v = G.teleportToVillage();
    g.advance(0.6);
    const y = g.world.heightAt(v.x, v.z);
    G.setDebugCam(v.x + 18, y + 8, v.z + 14, v.x, y + 0.6, v.z);
    g.updateCamera(0.05);
    g.view.update(0.05, { x: v.x, y, z: v.z }, g.camera);
    g.render();
    const dress = g.scene.getObjectByName('haven-dress');
    g.audio.start(); g.audio.resume();
    const pSpot = g.village.plan.pearls[0];
    const h0 = g.audio.pearlHits || 0, c0 = g.audio.count || 0;
    if (pSpot) { g.octopus.x = pSpot.x; g.octopus.z = pSpot.z; g.scoopPearl(); }
    return { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, dress: !!dress?.visible, y, pearlHits: (g.audio.pearlHits || 0) - h0, pearlTones: (g.audio.count || 0) - c0, uiGain: !!g.audio.uiGain };
  });
  ok(info.dress && info.calls <= 300, `basin draw calls ${info.calls} (tris ${info.tris}, dress ${info.dress}) stay at or under 300`);
  ok(info.pearlHits === 1 && info.pearlTones >= 4 && info.uiGain, `picking up a pearl plays the crystalline chime on uiGain (hits ${info.pearlHits}, tones ${info.pearlTones})`);
  ok(problems.length === 0, `no page errors (${problems[0] || 'none'})`);
  await browser.close();
}

if (failed) {
  console.error(`decor checks failed (${failed})`);
  process.exit(1);
}
console.log('decor checks passed');
