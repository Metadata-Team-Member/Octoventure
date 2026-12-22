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
await browser.close();

if (failed) { console.error(`\n${failed} expansion check(s) FAILED`); process.exit(1); }
console.log('\nexpansion checks passed');
