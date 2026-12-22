// Feel pass: scoop chains, movement juice, milestones, reduced motion, save v13.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GameAudio, SCOOP_NOTES, SCOOP_WINDOW } from '../src/audio.js';
import { readSaveText, validateSave, SAVE_VERSION } from '../src/systems/save.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

{
  ok(SAVE_VERSION === 13, 'save version is 13');
  const audio = new GameAudio();
  const a = audio.scoopChain(1);
  const b = audio.scoopChain(1.4);
  const c = audio.scoopChain(1.9);
  ok(a !== b && b !== c && a !== c && audio.scoopNotes.join() === [a, b, c].join(), `three scoops in one reach play three tones (${audio.scoopNotes.join(', ')})`);
  ok(SCOOP_NOTES.indexOf(a) === 0 && SCOOP_NOTES.indexOf(b) === 1 && SCOOP_NOTES.indexOf(c) === 2, 'the tones climb the pentatonic scale');
  const again = audio.scoopChain(1.9 + SCOOP_WINDOW + 0.2);
  ok(again === a && audio.scoopN === 1, 'a short pause starts the chain again');

  const v12 = {
    v: 12, seed: 45, fresh: false, saved: 20,
    octo: { x: 8, z: -4, heading: 0.4, health: 77, energy: 66 }, run: 12, sea: true,
    shells: { n: 2, o: [], r: [] }, babies: ['m0'],
    inv: { counts: { pebble: 3, kelp: 1 }, seen: ['pebble', 'kelp'], made: [] },
    fx: { buff: { shield: 0, jar: 0, kelp: 0, mimic: 0, feast: 0, tonic: 0 }, ink: 1, venom: false, lethal: false },
    dens: [{ x: 2, z: 3 }], decor: [], carry: null, got: ['o1'], explored: [],
    env: { t: 0.3, abs: 4, kind: 'clear', target: 'clear', timer: 30, heat: 0, rain: 0, dark: 0 },
    lv: { xp: 40, b: [], st: {} }, journal: { seen: [], tab: 'bag' },
    missions: { met: ['sea'], states: {}, progress: {}, pinned: null, perks: [], trophies: [] },
    home: { owned: ['pearl_lantern'], charm: null },
    events: { seen: ['bloom'] },
    guide: { landmarks: ['village'], photos: 2 },
  };
  const up = readSaveText(JSON.stringify(v12));
  ok(up && up.v === 13 && up.missions.met.join() === 'sea' && up.home.owned.join() === 'pearl_lantern' && up.events.seen.join() === 'bloom' && up.guide.landmarks.join() === 'village' && up.guide.photos === 2, 'a v12 save keeps missions, market, events and the guide');
  ok(up.feel.firsts.length === 0 && up.feel.intro === false && up.verbs.squeeze === false && up.verbs.inkDecoy === false && up.verbs.carry === false && up.daily.done === false && up.calendar.days.length === 0 && up.inv.counts.pebble === 3, 'v12 gains empty verb, milestone, request and calendar fields');
  ok(up.octo.x === 8 && up.dens.length === 1 && up.babies.join() === 'm0', 'position, dens and babies stay put');
  const dirty = validateSave({ ...up, feel: { firsts: ['shell', 'nope', 'shell', 'lv5'] }, verbs: { squeeze: 1, inkDecoy: 0, carry: 'yes', extra: true }, daily: { lastKey: '2026-12-22', request: 'bring-cowrie', done: 1, n: 9 }, calendar: { days: [{ key: '2026-12-22', marks: ['visit', 'nope!', 'visit'] }, { key: 'bad' }, null] } });
  ok(dirty.feel.firsts.join() === 'shell,lv5' && dirty.verbs.squeeze === true && dirty.verbs.inkDecoy === false && dirty.verbs.carry === true && dirty.daily.lastKey === '2026-12-22' && dirty.daily.request === 'bring-cowrie' && dirty.daily.done === true && dirty.calendar.days.length === 1 && dirty.calendar.days[0].marks.join() === 'visit', 'damaged feel blocks are cleaned');
  ok(JSON.stringify(validateSave(dirty)) === JSON.stringify(dirty), 'a v13 save is stable under validation');
}

if (failed) { console.error(`\n${failed} failed`); process.exit(1); }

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
await page.goto(pathToFileURL(file).href + '?autostart=1&seed=45&nosave=1', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3 && window.__game.state === 'playing', { timeout: 240000 });

const opening = await page.evaluate(() => {
  const g = window.__game.game;
  const text = document.body.innerText;
  const first = {
    on: !!g.opening?.on,
    intro: !!g.feelState?.intro,
    shell: !!g.opening?.shell?.visible,
    fish: !!g.opening?.fish?.visible,
    lamp: !!g.opening?.lamp?.visible,
    glints: g.opening?.glintCount || 0,
    chime: (g.audio?.placeHits?.kelp || 0) >= 1,
  };
  const again = g.opening.begin(g);
  g.feelState.intro = false;
  g.opening.reset();
  const replay = g.opening.begin(g);
  g.explored.add(1);
  return { first, again, replay, text: /tutorial|press w|click to|swim to/i.test(text) };
});
ok(opening.first.on && opening.first.intro && opening.first.shell && opening.first.fish && opening.first.lamp, 'a fresh start plays the opening once (shell, light, fish)');
ok(opening.first.chime && opening.first.glints > 0, `the opening chimes and leaves sea glints (${opening.first.glints})`);
ok(opening.again === false && opening.replay === true, 'a save that has already seen the opening does not play it; a new one does');
ok(!opening.text, 'the opening adds no tutorial text');

const scoops = await page.evaluate(() => {
  const G = window.__game, g = G.game;
  const skip = new Set(['crab', 'shrimp', 'beetle']);
  const items = g.gather.items().filter((q) => !q.got && !skip.has(q.kind));
  const picked = [];
  for (const it of items) {
    if (picked.length >= 4) break;
    const near = picked.some((p) => Math.hypot(p.x - it.x, p.z - it.z) < 2.2);
    if (near) continue;
    picked.push(it);
  }
  const sum = () => { const c = g.inv.toJSON().counts; let n = 0; for (const k in c) n += c[k]; return n; };
  g.audio.scoopNotes = []; g.audio.scoopN = 0; g.audio.scoopAt = -10;
  const before = sum();
  for (const it of picked.slice(0, 3)) {
    G.teleport(it.x, it.z);
    g.octopus.y = g.world.heightAt(it.x, it.z);
    G.advance(0.9);
  }
  const notes = g.audio.scoopNotes.slice();
  const got = sum() - before;
  let x = 40, z = 80;
  for (let guard = 0; guard < 40; guard++) {
    x = ((guard * 47) % 240) - 120;
    z = 60 + guard * 5;
    const close = g.gather.items().some((q) => !q.got && Math.hypot(q.x - x, q.z - z) < 4);
    if (!close) break;
  }
  G.teleport(x, z);
  G.advance(3.2);
  const quiet = g.audio.scoopNotes.length;
  let reset = null;
  const fourth = picked[3];
  if (fourth) {
    G.teleport(fourth.x, fourth.z);
    g.octopus.y = g.world.heightAt(fourth.x, fourth.z);
    G.advance(0.9);
    reset = g.audio.scoopNotes[quiet] ?? null;
  }
  return { got, notes, reset, quiet, found: picked.length };
});

ok(scoops.found >= 4, `four separate scoops were in reach (${scoops.found})`);
ok(scoops.got >= 3 && scoops.notes.length >= 3, `three live scoops added ${scoops.got} items and ${scoops.notes.length} notes`);
ok(scoops.notes.length === scoops.got, `one note per item, not a bonus item (${scoops.notes.length} notes, ${scoops.got} items)`);
const first3 = scoops.notes.slice(0, 3);
ok(new Set(first3).size === 3, `the live chain plays three different tones (${first3.join(', ')})`);
ok(scoops.reset === first3[0], `after a pause the next scoop starts again (${scoops.reset})`);

const still = await page.evaluate(() => {
  const g = window.__game.game, o = g.octopus;
  const sum = () => { const c = g.inv.toJSON().counts; let n = 0; for (const k in c) n += c[k]; return n; };
  g.reduced = true;
  o.moving = true; o.speed = 1.5; o.walkPhase = 1.2; o.alive = true; o.swim = 0.4;
  o.reducedMotion = false;
  o.applyJuice(0.05);
  const moving = { press: o.juice.press, bob: o.juice.bob, lean: o.juice.lean };
  o.reducedMotion = true;
  o.pop = 1;
  o.applyJuice(0.05);
  const held = { press: o.juice.press, bob: o.juice.bob, lean: o.juice.lean, pop: o.juice.pop, sy: o.meshRoot.scale.y * o.sz };
  const before = sum();
  const skip = new Set(['crab', 'shrimp', 'beetle']);
  const it = g.gather.items().find((q) => !q.got && !skip.has(q.kind) && Math.hypot(q.x - o.x, q.z - o.z) > 3);
  if (it) {
    window.__game.teleport(it.x, it.z);
    o.y = g.world.heightAt(it.x, it.z);
    window.__game.advance(0.9);
  }
  const after = sum();
  g.shimmer.active = 0;
  g.audio.milestoneHits = 0;
  const lv = g.levels.level;
  g.levels.add(500);
  g.updateLevels(0.05);
  const words = document.body.innerText.match(/\b(level|combo|first shell|first den)\b/i);
  const quiet = { lv, now: g.levels.level, shimmer: g.shimmer.active, hits: g.audio.milestoneHits, dry: o.perkDry, words: words && words[0] };
  g.reduced = false;
  o.reducedMotion = false;
  g.feelState.firsts = g.feelState.firsts.filter((id) => id !== 'shell');
  g.lv.shells = g.progress.shells;
  g.progress.shells += 1;
  g.updateLevels(0.05);
  const shell = g.feelState.firsts.includes('shell');
  const pop = o.pop > 0 || o.clip === 'celebrate';
  g.feelState.firsts = g.feelState.firsts.filter((id) => id !== 'den');
  const dens = g.abilities.dens.length;
  window.__game.teleportToBiome('bush');
  let placed = false;
  for (let i = 0; i < 24 && !placed; i++) {
    window.__game.teleport(g.octopus.x + ((i % 5) - 2) * 4, g.octopus.z + (Math.floor(i / 5) - 1) * 4);
    placed = !!g.abilities.placeDen();
  }
  return {
    moving, held, before, after, found: !!it,
    lv: quiet.lv, now: quiet.now, shimmer: quiet.shimmer, hits: quiet.hits, dry: quiet.dry,
    words: words && words[0], shell, pop, placed, den: g.feelState.firsts.includes('den'), dens,
    fifth: g.feelState.firsts.filter((id) => id.startsWith('lv')),
  };
});

ok(still.moving.press > 0 && Math.abs(still.moving.bob) > 0 && still.moving.lean > 0, `movement juice while walking (${still.moving.press.toFixed(3)}, ${still.moving.bob.toFixed(3)}, ${still.moving.lean.toFixed(3)})`);
ok(still.held.press === 0 && still.held.bob === 0 && still.held.lean === 0 && still.held.pop === 0 && Math.abs(still.held.sy - 1) < 1e-4, 'reduced motion holds the body still');
ok(still.found && still.after === still.before + 1, `reduced motion still collects exactly one item (${still.before} -> ${still.after})`);
ok(still.now > still.lv && still.shimmer === 0 && still.hits === 0 && still.dry < 1 && !still.words, `a quiet level-up still changes the level (${still.lv} -> ${still.now}) and writes nothing`);
ok(still.fifth.some((id) => id === 'lv5' || id === 'lv10'), `every fifth level is remembered (${still.fifth.join(',')})`);
ok(still.shell && still.pop, 'the first shell is a pop in the world, not a sentence');
ok(still.placed && still.den && still.dens === 0, 'the first den is celebrated once');

const gap = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus;
  G.clearPredators();
  G.teleportToOcean(8);
  let ax = o.x, az = o.z;
  for (let i = 0; i < 24; i++) {
    const x = o.x + i * 4, z = o.z + 2;
    const near = g.world.tunnels.some((t) => Math.hypot(t.a.x - x, t.a.z - z) < 4 || Math.hypot(t.b.x - x, t.b.z - z) < 4);
    if (!near && g.world.isSea(x, z)) { ax = x; az = z; break; }
  }
  const a = { x: ax, z: az }, b = { x: ax, z: az + 8 };
  g.world.tunnels.push({ a, b, kind: 'crack', wet: true, tight: true });
  const stand = (squeeze) => {
    G.teleport(ax, az);
    o.heading = 0;
    o.tunnel = null;
    o.speed = 0;
    g.input.yaw = Math.PI;
    g.input.heldButtons.clear();
    if (squeeze) { g.input.heldButtons.add('Mouse0'); g.input.heldButtons.add('Mouse2'); }
    G.pressKey('KeyW');
    G.advance(squeeze ? 1.15 : 0.45);
    G.releaseKey('KeyW');
    return { z: o.z, tunnel: !!o.tunnel, learned: !!g.verbsState.squeeze };
  };
  g.verbsState.squeeze = false;
  const blocked = stand(false);
  const through = stand(true);
  g.input.heldButtons.clear();
  G.releaseKey('KeyW');
  o.tunnel = null;
  return { blocked, through, mouth: az, far: az + 8 };
});
ok(gap.blocked.z < gap.mouth + 3 && !gap.blocked.tunnel && !gap.blocked.learned, `a tight crack stays shut without squeeze (z ${gap.blocked.z.toFixed(2)})`);
ok(gap.through.z > gap.far - 0.2 && gap.through.learned, `squeeze slips through the tighter crack (z ${gap.through.z.toFixed(2)})`);

const blob = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus, w = g.world;
  const q = w.waters.find((a) => a.kind === 'pond' || a.kind === 'puddle');
  G.clearPredators();
  G.teleport(q.x, q.z);
  o.inkCool = 0; o.inkCharges = 0; g._inkAt = -10; g._inkOk = false;
  G.advance(0.25);
  const clouds0 = w.ink.length;
  const first = G.inkNow();
  const cool = o.inkCool;
  const charges = o.inkCharges;
  G.advance(0.22);
  const second = G.inkNow();
  const spot = w.decoy ? { x: w.decoy.x, z: w.decoy.z } : null;
  const dog = G.spawnPredator('dog', 11, 0);
  dog.state = 'chase'; dog.ignore = 0; dog.blind = 0;
  const d0 = spot ? Math.hypot(dog.x - spot.x, dog.z - spot.z) : 99;
  G.teleport(q.x - 16, q.z - 16);
  G.advance(0.85);
  const d1 = spot ? Math.hypot(dog.x - spot.x, dog.z - spot.z) : 99;
  const fromOcto = Math.hypot(dog.x - o.x, dog.z - o.z);
  const state = dog.state;
  G.clearPredators();
  return { first: !!first, second, cool, charges, clouds: w.ink.length - clouds0, spot: !!spot, state, d0, d1, fromOcto, learned: !!g.verbsState.inkDecoy };
});
ok(blob.first && blob.second === 'decoy' && blob.clouds === 1 && blob.cool > 5 && blob.charges === 0, `a second tap leaves a blob and does not spend another squirt (${blob.second}, clouds ${blob.clouds})`);
ok(blob.spot && blob.learned && blob.state === 'sniff' && blob.d1 < blob.d0 - 0.3 && blob.fromOcto > blob.d1, `the blob pulls the dog off the octopus once (${blob.state}, ${blob.d0.toFixed(1)} -> ${blob.d1.toFixed(1)}, octopus ${blob.fromOcto.toFixed(1)})`);

const chip = await page.evaluate(() => {
  const g = window.__game.game;
  g.setPaused(true);
  const btn = document.getElementById('chip-motion');
  const label = btn ? btn.textContent : '';
  btn?.click();
  const on = !!(btn && btn.classList.contains('on') && g.reduced === true);
  const saved = JSON.parse(localStorage.getItem('octo.settings') || '{}').reduced;
  btn?.click();
  const off = g.reduced === false && !btn.classList.contains('on');
  g.setPaused(false);
  const keys = document.getElementById('keys').innerText.toLowerCase();
  return { label, on, saved, off, leak: /shell|armou?r|tough|harden|hidden/.test(keys), inOpts: !!document.querySelector('#opts #chip-motion') };
});
ok(chip.label === 'Reduced motion' && chip.on && chip.saved === true && chip.off && !chip.inOpts, 'the pause chip toggles reduced motion and remembers it');
ok(!chip.leak, 'the controls list does not name a shell, armour or a hidden stat');
ok(problems.length === 0, `no page errors (${problems.slice(0, 3).join(' | ') || 'clean'})`);

await browser.close();
if (failed) { console.error(`\n${failed} failed`); process.exit(1); }
console.log('\nall verb checks passed');
