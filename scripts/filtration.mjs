// River-mouth filtration tests. Rules run in node first; the playable build is checked in headless Chrome.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WorldData } from '../src/world/worldData.js';
import {
  cleanFiltration, emptyFiltration, filtrationSite, needleSweep, riverColour, jumpFiltration,
} from '../src/systems/filtration.js';
import { readSaveText, SAVE_VERSION, migrate } from '../src/systems/save.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

{
  ok(SAVE_VERSION === 22, 'save version is 22');
  const messy = cleanFiltration({ built: 'x', progress: 'no', wastePackaged: true }, true);
  ok(messy.built === false && messy.progress === 0 && messy.wastePackaged === false, 'a damaged filtration block is repaired');
  const locked = cleanFiltration({ built: true, progress: 80, wastePackaged: true }, false);
  ok(locked.built === false && locked.progress === 0 && locked.wastePackaged === false, 'an unfinished factory clears the station');
  const full = cleanFiltration({ built: true, progress: 140, wastePackaged: true }, true);
  ok(full.built === true && full.progress === 100 && full.wastePackaged === true, 'progress clamps at 100 and packaging stays');
  const mid = cleanFiltration({ built: true, progress: 40, wastePackaged: true }, true);
  ok(mid.built === true && mid.progress === 40 && mid.wastePackaged === false, 'waste is packaged only at 100%');
  ok(needleSweep(0) === 0 && needleSweep(50) < 0 && needleSweep(100) < needleSweep(50), 'the needle sweep is negative, clockwise from the front');
  ok(riverColour(0, false) === 0x3aa6d6 && riverColour(0, true) === 0x3aa6d6 && riverColour(100, true) === 0x5fd3e0, 'the river stays #3aa6d6 at 0% and clears at 100%');
  const st = emptyFiltration();
  st.built = true;
  const once = jumpFiltration(st, 100);
  ok(once.length === 4 && jumpFiltration(st, 100).length === 0 && st.progress === 100, '25, 50, 75 and 100 each fire once');
  const world = new WorldData(45);
  const site = filtrationSite(world);
  const dry = !world.waterAt(site.x, site.z);
  ok(site && Math.abs(site.x - 228.96) < 0.08 && Math.abs(site.z - 403) < 0.08 && Math.abs(site.y - 0.27) < 0.05 && Math.abs(site.yaw + 0.028) < 0.004 && dry && site.dist === 11, `seed 45 site (${site.x.toFixed(2)}, ${site.z.toFixed(2)}) yaw ${site.yaw.toFixed(3)}`);
  const v20 = { v: 20, seed: 45, fresh: true, saved: 1, octo: { heading: 0, health: 80, energy: 70 }, run: 1, sea: false, shells: { n: 0, o: [], r: [] }, babies: [], inv: { counts: {}, seen: [], made: [] }, fx: { buff: {}, ink: 0, venom: false, lethal: false }, dens: [], decor: [], carry: null, got: [], explored: [], env: { t: 0.3, abs: 1, kind: 'clear', target: 'clear', timer: 10, heat: 0, rain: 0, dark: 0 } };
  const up = readSaveText(JSON.stringify(v20));
  ok(up && up.v === 22 && up.filtration.built === false && up.filtration.progress === 0 && up.filtration.wastePackaged === false, 'a v20 save migrates with an empty filtration block');
  ok(migrate({ v: 23, seed: 1 }) === null && readSaveText(JSON.stringify({ v: 23, seed: 1 })) === null, 'a v23 save is ignored');
}

const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!chrome) { console.log('FAIL  no Chrome binary'); process.exit(1); }
const external = [];
const browser = await puppeteer.launch({
  executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
await page.goto(pathToFileURL(resolve('play/index.html')).href + '?autostart=1&seed=45&nosave=1', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3 && window.__game.state === 'playing', { timeout: 240000 });
const E = (fn, ...args) => page.evaluate(fn, ...args);

await E(() => {
  const G = window.__game;
  G.clearPredators(); G.freezeTime(true); G.setTime(0.45); G.setWeather('clear');
  G.game.world.rain.length = 0; G.game.setPaused(false);
});

const found = await E(() => {
  const G = window.__game, g = G.game;
  const site = G.filtrationSite();
  const yaw = site.yaw || 0, co = Math.cos(yaw), si = Math.sin(yaw);
  const spot = { x: site.x + 1.15 * co + 2.2 * si, z: site.z - 1.15 * si + 2.2 * co };
  G.teleport(spot.x, spot.z);
  g.octopus.y = g.world.heightAt(spot.x, spot.z);
  g.advance(0.35);
  const hint = document.getElementById('talk-hint').textContent;
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  const host = document.getElementById('play-hud');
  const note = ((host && host.shadowRoot && host.shadowRoot.textContent) || '') + (g.playHud?.toasts || []).map((t) => t.text || '').join(' ');
  const vis = ['filter_base', 'filter_housing', 'filter_rotor', 'filter_seal', 'filter_water_stream', 'waste_canister'].map((n) => G.filtrationVisible(n));
  const cols = (g.world.colliders || []).filter((c) => c.kind === 'filtration').map((c) => c.filtration);
  const gx = site.x + (-4.05) * co + (-0.17) * si;
  const gz = site.z - (-4.05) * si + (-0.17) * co;
  return {
    site, hint, note, vis, cols,
    grate: { dSite: g.world.creekDist(site.x, site.z), dGrate: g.world.creekDist(gx, gz) },
    water: g.world.waterAt(site.x, site.z),
    y: g._filtrationView?.group?.position?.y,
    ground: g.world.heightAt(site.x, site.z),
    built: g.filtration.built,
    pos: { x: g.octopus.x, z: g.octopus.z },
  };
});
ok(found.site && Math.abs(found.site.x - 228.96) < 0.15 && Math.abs(found.site.z - 403) < 0.15 && Math.abs(found.site.yaw + 0.028) < 0.01, `placed near (228.96, 403) yaw ${found.site && found.site.yaw}`);
ok(!found.water && Math.abs((found.y ?? 9) - found.ground) < 0.02, 'the station is dry and seated on the ground');
ok(found.grate.dGrate < found.grate.dSite, `the intake faces the river (${found.grate.dGrate.toFixed(2)} < ${found.grate.dSite.toFixed(2)})`);
ok(found.vis[0] === true && found.vis.slice(1).every((v) => v === false), `only the foundation shows before shutdown (${found.vis.join(',')})`);
ok(/Look at the old foundation/.test(found.hint) && /old stone foundation/.test(found.note), 'looking at the foundation gives the inspect line');
ok(found.cols.includes('filter_plinth') && found.cols.includes('outflow_lip') && !found.cols.includes('waste_canister'), `colliders are present and the canister is not (${found.cols.join(',')})`);
ok(found.built === false, 'a new game has not built the station');

const built = await E(() => {
  const G = window.__game, g = G.game;
  const site = G.filtrationSite();
  const yaw = site.yaw || 0, co = Math.cos(yaw), si = Math.sin(yaw);
  const spot = { x: site.x + 1.15 * co + 2.2 * si, z: site.z - 1.15 * si + 2.2 * co };
  g.factoryInterior.valves = [true, true, true];
  g.factoryInterior.parts = [true, true, true];
  g.factoryInterior.complete = true;
  g.factoryUnlocked = true;
  G.teleport(spot.x, spot.z);
  g.octopus.y = g.world.heightAt(spot.x, spot.z);
  g.setPaused(false);
  g.advance(0.2);
  const hint = document.getElementById('talk-hint').textContent;
  const guide = g.guide.objective();
  g.waypoint = { x: 12, z: 20, dip: false };
  const way = g.guide.objective();
  g.waypoint = null;
  const before = (g.playHud?.toasts || []).filter((t) => t.heading === 'Filtration system built!').length;
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  g.advance(0.2);
  const vis = ['filter_housing', 'filter_rotor', 'filter_seal', 'filter_water_stream', 'filter_base', 'waste_canister'].map((n) => G.filtrationVisible(n));
  const toasts = (g.playHud?.toasts || []).filter((t) => t.heading === 'Filtration system built!').length + ((g.playHud?.showing?.text === 'Filtration system built!') ? 1 : 0);
  const again = g.buildFiltration();
  const spin0 = G.needleAngle();
  const rotor0 = g._filtrationView.rotorDelta();
  g.advanceFiltration(0.4);
  const rotor1 = g._filtrationView.rotorDelta();
  const colour0 = G.riverColor();
  const p0 = g.filtration.progress;
  g.advanceFiltration(30);
  const p30 = g.filtration.progress;
  g.paused = true;
  g.advanceFiltration(10);
  const held = g.filtration.progress;
  g.paused = false;
  g.session = { npcId: 'waste', lines: ['hello'], i: 0 };
  g.advanceFiltration(10);
  const heldTalk = g.filtration.progress;
  g.session = null;
  g.setFiltrationProgress(25);
  const n25 = G.needleAngle();
  g.setFiltrationProgress(50);
  const n50 = G.needleAngle();
  const c50 = G.riverColor();
  g.setFiltrationProgress(75);
  const n75 = G.needleAngle();
  g.setFiltrationProgress(100);
  const n100 = G.needleAngle();
  const c100 = G.riverColor();
  const miles = (g.playHud?.toasts || []).map((t) => t.heading).concat(g.playHud?.showing?.text || []);
  g.setFiltrationProgress(100);
  const miles2 = (g.playHud?.toasts || []).map((t) => t.heading).concat([g.playHud?.showing?.text || '']);
  return { hint, guide, way, before, vis, toasts, again, spin0, rotor0, rotor1, colour0, p0, p30, held, heldTalk, n25, n50, n75, n100, c50, c100, miles, miles2 };
});
ok(/Build the filtration system/.test(built.hint), 'after the shutdown the build prompt appears');
ok(built.guide && built.guide.label === 'River mouth' && built.way && built.way.x === 12, 'the Guide points at the river mouth, and a waypoint still wins');
ok(built.vis[0] && built.vis[1] && built.vis[2] && built.vis[3] && built.vis[4] && built.vis[5] === false, `building shows the three parts and the stream (${built.vis.join(',')})`);
ok(built.toasts === 1 && built.before === 0 && built.again === false, 'the build toast fires once');
ok(built.rotor1 > built.rotor0 + 0.5, `the rotor spins around Z (${built.rotor0.toFixed(2)} -> ${built.rotor1.toFixed(2)})`);
ok(built.colour0 === 0x3aa6d6 && built.p30 > built.p0 + 20 && built.p30 < 35, `about 25% after 30 seconds, river still the old colour at 0 (${built.p30.toFixed(2)})`);
ok(Math.abs(built.held - built.p30) < 0.01 && Math.abs(built.heldTalk - built.p30) < 0.01, 'progress pauses while paused and while talking');
ok(built.n100 < built.n75 && built.n75 < built.n50 && built.n50 < built.n25 && built.n25 < 0, `the needle moves clockwise (${[built.n25, built.n50, built.n75, built.n100].map((n) => n.toFixed(3)).join(', ')})`);
ok(built.c50 !== 0x3aa6d6 && built.c100 !== built.c50 && built.c100 === 0x5fd3e0, `river colour clears (${built.c50.toString(16)} -> ${built.c100.toString(16)})`);
ok(['River clean-up 25%', 'River clean-up 50%', 'River clean-up 75%', 'River clean-up 100%!'].every((h) => built.miles.includes(h)) && built.miles2.filter((h) => h === 'River clean-up 100%!').length === built.miles.filter((h) => h === 'River clean-up 100%!').length, 'each milestone toasts once');

const book = await E(async () => {
  const G = window.__game, g = G.game;
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  g.filtration.progress = 50;
  g.openSatchel();
  g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
  g.satchel.render();
  const text = document.querySelector('#satchel .case-river')?.innerText || '';
  const wide = (document.querySelector('#satchel .case-river')?.scrollWidth || 0) > (document.querySelector('#satchel .case-river')?.clientWidth || 0) + 4;
  const guide = (() => { g.closeSatchel(); g.setPaused(false); return g.guide.objective(); })();
  g.openTalk('waste');
  const early = (g.session?.lines || []).some((l) => String(l).includes('The river is clear again'));
  g.closeTalk();
  g.setFiltrationProgress(100);
  const atVesper = g.guide.objective();
  g.openTalk('waste');
  const lines = (g.session?.lines || []).map(String);
  const packaged = !!g.filtration.wastePackaged;
  const canister = G.filtrationVisible('waste_canister');
  const canCol = (g.world.colliders || []).some((c) => c.filtration === 'waste_canister');
  g.closeTalk();
  g.openTalk('waste');
  const again = (g.session?.lines || []).filter((l) => String(l).includes('The river is clear again')).length;
  g.closeTalk();
  g.setPaused(false);
  g.openSatchel();
  g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
  g.satchel.render();
  const after = document.querySelector('#satchel .case-river')?.innerText || '';
  g.closeSatchel();
  g.setPaused(false);
  const snap = G.snapshot();
  const old = { ...snap, v: 20 };
  delete old.filtration;
  const migrated = G.readSave(JSON.stringify(old));
  const code = await G.transfer(snap);
  const junk = { ...snap, filtration: { built: true, progress: 12, wastePackaged: true } };
  junk.factoryInterior = { valves: [true, true, true], parts: [true, true, true], complete: true, vesperSaid: true, inside: false };
  const repaired = G.readSave(JSON.stringify(junk));
  const future = G.migrate({ v: 23, seed: 45 });
  return { text, wide, guide, early, atVesper, lines, packaged, canister, canCol, again, after, migrated: migrated && migrated.filtration, code: code && code.filtration, repaired: repaired && repaired.filtration, future, snap: snap.filtration };
}, );
ok(/River filtration/.test(book.text) && /Clean-up: 50%/.test(book.text) && /25%/.test(book.text) && /50%/.test(book.text) && /75%/.test(book.text) && /100%/.test(book.text) && /not packaged yet/.test(book.text) && !book.wide, `the Case File shows the clean-up (${book.text.replace(/\s+/g, ' ').slice(0, 180)})`);
ok(book.guide && book.guide.label === 'Filtration station', `while filtering, the Guide points at the station (${book.guide && book.guide.label})`);
ok(book.early === false, 'Vesper does not package before 100%');
ok(book.atVesper && book.atVesper.label === 'Alchemist Vesper', 'at 100% the Guide points at Vesper');
ok(book.lines.filter((l) => l.includes('The river is clear again')).length === 1 && book.lines.some((l) => l.includes('secret entrance')) && book.packaged && book.canister && book.canCol && book.again === 0, 'Vesper packages the waste once and the canister appears');
ok(/sealed canister/.test(book.after) && /✓ Built at the river mouth/.test(book.after), 'the Case File ticks the packaged waste');
ok(book.migrated && book.migrated.built === false && book.code && book.code.built === true && book.code.progress === 100 && book.code.wastePackaged === true, 'a v20 save migrates empty, and a transfer code keeps the station');
ok(book.repaired && book.repaired.progress === 12 && book.repaired.wastePackaged === false && book.future === null, 'a damaged block is repaired and a v23 save is ignored');

for (const size of [[390, 844], [844, 390]]) {
  await page.setViewport({ width: size[0], height: size[1] });
  const phone = await E(() => {
    const g = window.__game.game;
    g.openSatchel();
    g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
    g.satchel.render();
    const box = document.querySelector('#satchel .case-river');
    const wide = box ? box.scrollWidth > box.clientWidth + 4 : true;
    const panel = document.querySelector('#satchel .sat-panel');
    const overflow = panel ? panel.scrollWidth > panel.clientWidth + 8 : true;
    g.closeSatchel();
    g.setPaused(false);
    return { wide, overflow, text: box ? box.innerText.includes('River filtration') : false };
  });
  ok(phone.text && !phone.wide && !phone.overflow, `Case File fits at ${size[0]}x${size[1]}`);
}

ok(problems.length === 0, `no console errors (${problems[0] || 'none'})`);
ok(external.length === 0, `no external requests (${external[0] || 'none'})`);

await browser.close();
if (failed) {
  console.error(`filtration checks failed (${failed})`);
  process.exit(1);
}
console.log('filtration checks passed');
