// Finale tests: the secret mountain entrance, the lava cavern, and the Coralhaven celebration.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WorldData } from '../src/world/worldData.js';
import {
  cleanFinale, emptyFinale, lavaEntranceSite, lavaPathX, clampLavaWalk, finaleBlock,
} from '../src/systems/finale.js';
import { readSaveText, SAVE_VERSION, migrate } from '../src/systems/save.js';
import { isTrophy, isKeep, isDecorId } from '../src/systems/placeables.js';
import { FINALE_REWARD, grantStoryReward, emptyMissions } from '../src/systems/missions.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

{
  ok(SAVE_VERSION === 22, 'save version is 22');
  const messy = cleanFinale({ wasteDisposed: 'yes', celebrated: 1, inside: 'in' }, true);
  ok(messy.wasteDisposed === false && messy.celebrated === false && messy.inside === false, 'non-booleans are repaired');
  const early = cleanFinale({ wasteDisposed: true, celebrated: true, inside: true }, false);
  ok(!early.wasteDisposed && !early.celebrated && !early.inside, 'an unfinished packaging clears the finale');
  const half = cleanFinale({ wasteDisposed: false, celebrated: true, inside: true }, true);
  ok(half.wasteDisposed === false && half.celebrated === false && half.inside === true, 'a celebration needs the waste to be disposed');
  ok(finaleBlock({ wasteDisposed: true, celebrated: true, inside: false }, true).wasteDisposed === true, 'a finished block stays');
  const world = new WorldData(45);
  const site = lavaEntranceSite(world);
  ok(site && site.x === -140 && site.z === -720 && site.yaw === 0 && site.fallback === false && world.biomeAt(site.x, site.z) === 'wasteland' && Math.abs(site.y - 9.85) < 0.05, `seed 45 site (${site && site.x}, ${site && site.z}, y ${site && site.y})`);
  let bad = 0;
  for (let z = -37; z <= -1; z += 1) {
    const c = clampLavaWalk(12, z, 0.3);
    const onDisc = Math.hypot(c.x, c.z + 42.5) <= 4.46;
    if (!onDisc && Math.abs(c.x - lavaPathX(c.z)) > 2.16) bad++;
    if (c.z > -0.8 || (c.z < -38 && !onDisc)) bad++;
  }
  const pit = clampLavaWalk(0, -55, 0.3);
  const rim = Math.hypot(pit.x, pit.z + 42.5);
  ok(bad === 0 && rim <= 4.46 && pit.z < -40, `the path and overlook keep the octopus on the rock (${bad}, rim ${rim.toFixed(2)})`);
  let back = { x: 0, z: -46 };
  for (let i = 0; i < 400; i++) back = clampLavaWalk(back.x, back.z + 0.15, 0.5);
  ok(back.z > -1.5, `the octopus can walk from the lava back to the door (z ${back.z.toFixed(2)})`);
  ok(Math.abs(lavaPathX(-20)) < 1e-6 && Math.abs(lavaPathX(-10)) > 0.2, 'the centreline bends and returns to the middle');
  const v21 = { v: 21, seed: 45, fresh: true, saved: 1, octo: { heading: 0, health: 80, energy: 70 }, run: 1, sea: false, shells: { n: 0, o: [], r: [] }, babies: [], inv: { counts: {}, seen: [], made: [] }, fx: { buff: {}, ink: 0, venom: false, lethal: false }, dens: [], decor: [], carry: null, got: [], explored: [], env: { t: 0.3, abs: 1, kind: 'clear', target: 'clear', timer: 10, heat: 0, rain: 0, dark: 0 }, filtration: { built: true, progress: 100, wastePackaged: true } };
  const up = readSaveText(JSON.stringify(v21));
  ok(up && up.v === 22 && up.finale && up.finale.wasteDisposed === false && up.finale.celebrated === false && up.finale.inside === false, 'a v21 save migrates with an empty finale');
  ok(migrate({ v: 23, seed: 1 }) === null && readSaveText(JSON.stringify({ v: 23, seed: 1 })) === null, 'a v23 save is ignored');
  ok(emptyFinale().wasteDisposed === false, 'a new finale is empty');

  ok(isTrophy('Reef Hero') && isKeep('Reef Hero') && isDecorId('Reef Hero'), 'Reef Hero is a registered trophy, keepsake and decor item');
  const fresh = emptyMissions();
  ok(grantStoryReward(fresh, FINALE_REWARD) && !grantStoryReward(fresh, FINALE_REWARD) && fresh.trophies.join() === 'Reef Hero', 'the finale reward gives Reef Hero once');
  ok(FINALE_REWARD.items.length === 0 && FINALE_REWARD.xp === 0 && !('pearls' in FINALE_REWARD), 'the finale reward gives no pearls or other items');
  const old = { ...v21, v: 22, pearls: 7, missions: { ...emptyMissions(), trophies: ['Pearl Pin', 'Reef Hero'] }, finale: { wasteDisposed: true, celebrated: true, inside: false } };
  const oldRead = readSaveText(JSON.stringify(old));
  ok(oldRead && oldRead.missions.trophies.join() === 'Pearl Pin,Reef Hero' && oldRead.pearls === 7, 'an earlier save keeps its Reef Hero trophy and pearls');
  const unfinished = readSaveText(JSON.stringify({ ...old, missions: emptyMissions(), finale: emptyFinale() }));
  ok(unfinished && !unfinished.missions.trophies.includes('Reef Hero'), 'an unfinished story does not get Reef Hero');
  const placed = readSaveText(JSON.stringify({ ...oldRead, decor: [{ id: 'Reef Hero', x: 1, z: 2, rot: 0, denx: 1, denz: 2 }] }));
  ok(placed && placed.decor.length === 1 && placed.decor[0].id === 'Reef Hero', 'placed Reef Hero decor survives a save');
  const carried = readSaveText(JSON.stringify({ ...oldRead, carry: 'Reef Hero' }));
  ok(carried && carried.carry === 'Reef Hero', 'a carried Reef Hero survives a save');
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
  G.clearPredators(); G.freezeTime(true); G.setWeather('clear');
  G.game.world.rain.length = 0; G.game.setPaused(false);
  G.game.reduced = false;
  if (G.game.seaBeat) G.game.seaBeat.t = -1;
});

const quiet = await E(() => {
  const G = window.__game, g = G.game;
  const site = G.lavaSite();
  const door = { x: site.x, z: site.z + 2.2 };
  G.teleport(door.x, door.z);
  g.octopus.y = g.world.heightAt(door.x, door.z);
  g.advance(0.3);
  const hint = document.getElementById('talk-hint').textContent;
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  const host = document.getElementById('play-hud');
  const note = ((host && host.shadowRoot && host.shadowRoot.textContent) || '') + (g.playHud?.toasts || []).map((t) => (t.text || '') + (t.heading || '')).join(' ');
  const marks = g.landmarks().filter((m) => m.kind === 'lava');
  const cols = (g.world.colliders || []).filter((c) => c.kind === 'lava');
  return { site, hint, note, rune: G.lavaVisible('entrance_glow_rune'), marks: marks.length, cols: cols.length, y: g._lavaEntrance?.group?.position?.y, ground: g.world.heightAt(site.x, site.z) };
});
ok(quiet.site && quiet.site.x === -140 && quiet.site.z === -720 && quiet.site.fallback === false, `the entrance is seated at (-140, -720) (${JSON.stringify(quiet.site)})`);
ok(Math.abs((quiet.y ?? 99) - quiet.ground) < 0.05, 'the arch sits on the ground');
ok(quiet.rune === false && quiet.marks === 0 && /Look at the rocky alcove/.test(quiet.hint) && /strange rocky alcove/.test(quiet.note), `before packaging the alcove is quiet (${quiet.hint})`);
ok(quiet.cols === 1, `one solid entrance collider (${quiet.cols})`);

const open = await E(() => {
  const G = window.__game, g = G.game;
  g.filtration.built = true;
  g.filtration.progress = 100;
  g.filtration.wastePackaged = true;
  g.factoryInterior.complete = true;
  g.factoryUnlocked = true;
  const site = G.lavaSite();
  G.teleport(site.x, site.z + 2.2);
  g.octopus.y = g.world.heightAt(site.x, site.z + 2.2);
  g.setPaused(false);
  g.advance(0.4);
  const hint = document.getElementById('talk-hint').textContent;
  const guide = g.guide.objective();
  g.waypoint = { x: 4, z: 8 };
  const way = g.guide.objective();
  g.waypoint = null;
  const marks = g.landmarks().filter((m) => m.kind === 'lava');
  g.openSatchel();
  g.satchel.setTab('map');
  g.satchel.render();
  const labels = (g.satchel.mapInfo?.labels || []).map((l) => l.label);
  const panel = document.querySelector('#satchel .sat-panel');
  const overflow = panel ? panel.scrollWidth > panel.clientWidth + 8 : true;
  g.closeSatchel();
  g.setPaused(false);
  return { hint, guide, way, rune: G.lavaVisible('entrance_glow_rune'), marks, labels, overflow };
});
ok(/Enter volcanic cavern/.test(open.hint) && open.rune === true, 'after packaging the rune shows and the prompt says enter');
ok(open.marks.length === 1 && open.marks[0].label === 'Secret Mountain Entrance' && open.labels.includes('Secret Mountain Entrance') && !open.overflow, `the map marks the entrance (${(open.labels || []).join('|')})`);
ok(open.guide && open.guide.label === 'Secret Mountain Entrance' && open.way && open.way.x === 4, 'the Guide points at the entrance, and a waypoint still wins');

const inside = await E(async () => {
  const G = window.__game, g = G.game;
  const site = G.lavaSite();
  G.teleport(site.x, site.z + 2.2);
  g.octopus.y = g.world.heightAt(site.x, site.z + 2.2);
  g.setPaused(false);
  const started = await g.enterLava();
  g.advance(0.45);
  const o = g.octopus;
  const spawn = { x: o.x, z: o.z, heading: o.heading, yaw: g.input.yaw };
  const pred = G.spawnPredator('dog', 6, 0);
  const px = pred ? pred.x : null;
  const prog = g.filtration.progress;
  g.filtration.built = true;
  g.filtration.progress = 10;
  g.advance(1);
  const movedPred = pred ? Math.hypot(pred.x - px, pred.z - pred.z) : 0;
  const held = g.filtration.progress;
  g.input.keys.add('KeyW');
  g.octopus.x = 9;
  g.octopus.z = -20;
  g.advance(0.5);
  g.input.keys.delete('KeyW');
  const pathX = g.lavaProxy.resolve(9, -20, 0.3, { y: 0 });
  g.octopus.x = 0;
  g.octopus.z = -50;
  g.input.keys.add('KeyS');
  g.advance(0.35);
  g.input.keys.delete('KeyS');
  const deep = { x: o.x, z: o.z };
  return {
    started, inside: g.lavaInside, x: spawn.x, z: spawn.z, heading: spawn.heading, yaw: spawn.yaw,
    ceiling: G.lavaVisible('cavern_ceiling'), view: g.view.root.visible,
    held, movedPred, pathX, deep, spawnZ: -2.2,
  };
});
ok(inside.started && inside.inside && !inside.view && inside.ceiling === false && Math.abs(inside.x) < 0.4 && Math.abs(inside.z + 2.2) < 0.4, 'entering hides the outdoors and the cavern ceiling');
ok(Math.abs(inside.heading - Math.PI) < 0.25 || Math.cos(inside.heading) < -0.8, `the octopus faces north (${inside.heading})`);
ok(Math.abs(inside.yaw) < 0.35 || Math.abs(Math.cos(inside.yaw) + 1) > 1, `the camera looks down the path (${inside.yaw})`);
ok(inside.held === 10, 'filtration progress pauses inside the cavern');
ok(Math.abs(inside.pathX.x) <= 2.2 && inside.deep.z > -48, `the path and overlook stop a fall (${inside.pathX.x.toFixed(2)}, ${inside.deep.z.toFixed(2)})`);

const drop = await E(() => {
  const G = window.__game, g = G.game;
  G.interiorTeleport(0, -46.6);
  g._lavaExitArmed = true;
  g.advance(0.2);
  const hint = document.getElementById('talk-hint').textContent;
  const before = (g.playHud?.toasts || []).filter((t) => t.heading === 'Toxic waste disposed!').length + (g.playHud?.showing?.text === 'Toxic waste disposed!' ? 1 : 0);
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  const mid = G.lavaVisible('lava_drop_canister');
  g.advance(2);
  const toasts = (g.playHud?.toasts || []).filter((t) => t.heading === 'Toxic waste disposed!').length + (g.playHud?.showing?.text === 'Toxic waste disposed!' ? 1 : 0);
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  const again = (g.playHud?.toasts || []).filter((t) => t.heading === 'Toxic waste disposed!').length + (g.playHud?.showing?.text === 'Toxic waste disposed!' ? 1 : 0);
  const guide = g.guide.objective();
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  g.openSatchel();
  g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
  g.satchel.render();
  const text = document.querySelector('#satchel .case-finale')?.innerText || '';
  const wide = (document.querySelector('#satchel .case-finale')?.scrollWidth || 0) > (document.querySelector('#satchel .case-finale')?.clientWidth || 0) + 4;
  g.closeSatchel();
  g.setPaused(false);
  return {
    hint, before, mid, toasts, again, guide,
    can: G.lavaVisible('lava_drop_canister'), puff: G.lavaVisible('lava_drop_puff'),
    disposed: g.finale.wasteDisposed, text, wide,
  };
});
ok(/Drop toxic waste/.test(drop.hint), 'the overlook offers the drop');
ok(drop.disposed && drop.before === 0 && drop.toasts === 1 && drop.again === 1 && drop.can === false && drop.puff === false, 'the drop happens once and the props hide');
ok(/✓ Toxic waste disposed in the lava pit/.test(drop.text) && /✓ Secret mountain entrance found/.test(drop.text) && !/✓ Story complete/.test(drop.text) && !drop.wide, `the Case File records the drop (${drop.text.replace(/\s+/g, ' ').slice(0, 180)})`);
ok(drop.guide && drop.guide.label === 'Cavern exit', `the Guide turns back (${drop.guide && drop.guide.label})`);

const left = await E(() => {
  const G = window.__game, g = G.game;
  G.interiorTeleport(0, -1.0);
  g._lavaExitArmed = true;
  g.advance(0.2);
  const hint = document.getElementById('talk-hint').textContent;
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  g.advance(0.45);
  const o = g.octopus;
  const guide = g.guide.objective();
  return {
    hint, inside: g.lavaInside, view: g.view.root.visible, heading: o.heading, x: o.x, z: o.z, guide,
  };
});
ok(/Leave cavern/.test(left.hint) && !left.inside && left.view && Math.abs(left.heading) < 0.3 && Math.abs(left.x + 140) < 1.2 && Math.abs(left.z + 717.4) < 1.5, `leaving returns to the threshold facing south (${left.x.toFixed(1)}, ${left.z.toFixed(1)})`);
ok(left.guide && left.guide.label === 'Nana Pearl', `the Guide points at Nana Pearl (${left.guide && left.guide.label})`);

const party = await E(() => {
  const G = window.__game, g = G.game;
  const pearls = g.pearls || 0;
  g.openTalk('sea');
  const lines = (g.session?.lines || []).map(String);
  g.closeTalk();
  const trophies = (g.missions?.trophies || []).slice();
  const group = g.scene.getObjectByName('haven-celebration');
  g.openTalk('sea');
  const again = (g.session?.lines || []).map(String);
  g.closeTalk();
  g.setPaused(false);
  const v = G.teleportToVillage();
  const y = g.world.heightAt(v.x, v.z);
  G.setDebugCam(v.x + 18, y + 8, v.z + 14, v.x, y + 0.6, v.z);
  g.updateCamera(0.05);
  g.view.update(0.05, { x: v.x, y, z: v.z }, g.camera);
  const calls = G.drawCalls();
  G.clearDebugCam();
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  g.openSatchel();
  g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
  g.satchel.render();
  const text = document.querySelector('#satchel .case-finale')?.innerText || '';
  g.closeSatchel();
  g.setPaused(false);
  return { lines, again, trophies, pearls: g.pearls, same: (g.pearls || 0) === pearls, on: !!(group && group.visible), draws: group ? group.children.length : 0, calls, text };
});
ok(party.lines.filter((l) => l.includes('You did it, little blue')).length === 1 && party.lines.some((l) => l.includes('Reef Hero')) && party.again.filter((l) => l.includes('You did it, little blue')).length === 0, 'Nana says the finale once');
ok(party.trophies.includes('Reef Hero') && party.same && party.on && party.draws === 3 && party.calls <= 300, `Reef Hero, no pearls, celebration stays under 300 draws (${party.calls})`);
ok(/Story complete/.test(party.text), 'the Case File marks the story complete');

const hero = await E(() => {
  const g = window.__game.game;
  g.satchel.renderKeeps();
  const btn = [...g.satchel.keeps.querySelectorAll('button.keep')].find((b) => b.dataset.id === 'Reef Hero');
  const carried = g.decor.beginCarry('Reef Hero');
  const holding = g.decor.carry;
  g.decor.stow();
  const placed = g.decor.placeKeep('Reef Hero', 2, 2);
  const i = g.decor.list.findIndex((p) => p.id === 'Reef Hero');
  const mesh = i >= 0 && !!g.decor.list[i].mesh && g.decor.list[i].mesh.children.length > 0;
  if (i >= 0) { g.decor.pickup(i); g.decor.stow(); }
  return { bag: !!btn && btn.dataset.kind === 'trophy', carried, holding, placed, mesh, count: g.missions.trophies.filter((t) => t === 'Reef Hero').length };
});
ok(hero.bag && hero.carried && hero.holding === 'Reef Hero' && hero.placed && hero.mesh && hero.count === 1, 'Reef Hero shows in the satchel and can be placed as decor ' + JSON.stringify(hero));

const kept = await E(async () => {
  const G = window.__game, g = G.game;
  const site = G.lavaSite();
  G.teleport(site.x, site.z + 2.2);
  g.setPaused(false);
  await g.enterLava();
  g.advance(0.45);
  g.factoryUnlocked = true;
  g.factoryInterior.valves = [true, true, true];
  g.factoryInterior.parts = [true, true, true];
  g.factoryInterior.complete = true;
  g.filtration.built = true;
  g.filtration.progress = 100;
  g.filtration.wastePackaged = true;
  const snap = G.snapshot();
  const code = await G.transfer(snap);
  localStorage.setItem('octo.save.v2', JSON.stringify(snap));
  const junk = { ...snap, finale: { wasteDisposed: 'no', celebrated: true, inside: true } };
  const repaired = G.readSave(JSON.stringify(junk));
  return {
    inside: snap.finale && snap.finale.inside === true && snap.finale.wasteDisposed === true && snap.finale.celebrated === true,
    ox: snap.octo.x, oz: snap.octo.z,
    interior: Math.abs(snap.octo.x) < 3 && snap.octo.z > -10 && snap.octo.z < 2,
    code: code && code.finale && code.finale.wasteDisposed === true && code.finale.celebrated === true,
    repaired: repaired && repaired.finale,
    future: G.migrate({ v: 23, seed: 45 }),
  };
});
ok(kept.inside && !kept.interior && Math.abs(kept.ox + 140) < 1.5 && kept.code, `a save inside stores the outdoor threshold (${kept.ox}, ${kept.oz})`);
const legacyHero = await E(() => {
  const G = window.__game, snap = G.snapshot();
  const old = JSON.parse(JSON.stringify(snap));
  old.missions.trophies = ['Pearl Pin', 'Reef Hero'];
  const a = G.readSave(JSON.stringify(old));
  const missing = JSON.parse(JSON.stringify(snap));
  missing.missions.trophies = ['Pearl Pin'];
  const b = G.readSave(JSON.stringify(missing));
  return { a: a && a.missions.trophies.join(), b: b && b.missions.trophies.join(), same: !!a && !!b && a.pearls === snap.pearls && b.pearls === snap.pearls };
});
ok(legacyHero.a === 'Pearl Pin,Reef Hero' && legacyHero.b === 'Pearl Pin,Reef Hero' && legacyHero.same, 'finished stories keep or recover Reef Hero when loaded, without changing pearls');
ok(kept.repaired && kept.repaired.wasteDisposed === false && kept.repaired.celebrated === false && kept.repaired.inside === true && kept.future === null, 'a damaged finale is repaired and a v23 save is ignored');

await page.goto(pathToFileURL(resolve('play/index.html')).href, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.game && window.__game.game.lavaInside === true, { timeout: 240000 });
const resumed = await E(() => {
  const g = window.__game.game;
  const o = g.octopus;
  return {
    inside: g.lavaInside, x: o.x, z: o.z, disposed: g.finale.wasteDisposed, celebrated: g.finale.celebrated,
    can: window.__game.lavaVisible('lava_drop_canister'),
    toast: (g.playHud?.toasts || []).some((t) => t.heading === 'Toxic waste disposed!') || g.playHud?.showing?.text === 'Toxic waste disposed!',
  };
});
ok(resumed.inside && Math.abs(resumed.x) < 0.4 && Math.abs(resumed.z + 2.2) < 0.4 && resumed.disposed && resumed.celebrated && resumed.can === false && !resumed.toast, `reloading resumes in the cavern without repeating the drop (${JSON.stringify(resumed)})`);

for (const size of [[390, 844], [844, 390]]) {
  await page.setViewport({ width: size[0], height: size[1] });
  const phone = await E(() => {
    const g = window.__game.game;
    if (g.lavaInside) g.leaveLava();
    g.advance(0.4);
    g.setPaused(false);
    g.openSatchel();
    g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
    g.satchel.render();
    const box = document.querySelector('#satchel .case-finale');
    const wide = box ? box.scrollWidth > box.clientWidth + 4 : true;
    g.satchel.setTab('map');
    g.satchel.render();
    const panel = document.querySelector('#satchel .sat-panel');
    const overflow = panel ? panel.scrollWidth > panel.clientWidth + 8 : true;
    const label = (g.satchel.mapInfo?.labels || []).some((l) => l.label === 'Secret Mountain Entrance');
    g.closeSatchel();
    g.setPaused(false);
    return { wide, overflow, label, text: !!(box && box.innerText.includes('Lava cavern')) };
  });
  ok(phone.text && phone.label && !phone.wide && !phone.overflow, `Case File and Map fit at ${size[0]}x${size[1]}`);
}

ok(problems.length === 0, `no console errors (${problems[0] || 'none'})`);
ok(external.length === 0, `no external requests (${external[0] || 'none'})`);

await browser.close();
if (failed) {
  console.error(`finale checks failed (${failed})`);
  process.exit(1);
}
console.log('finale checks passed');
