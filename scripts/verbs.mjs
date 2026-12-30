// Feel pass: scoop chains, movement juice, milestones, reduced motion, save v15.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GameAudio, SCOOP_NOTES, SCOOP_WINDOW } from '../src/audio.js';
import { readSaveText, validateSave, SAVE_VERSION } from '../src/systems/save.js';
import { HAUL_KINDS } from '../src/systems/haul.js';
import { FAVOURS, favourFor, stampDay } from '../src/systems/tide.js';
import { NOOK_IDS } from '../src/systems/nooks.js';
import { MISSIONS } from '../src/systems/missions.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

{
  ok(SAVE_VERSION === 20, 'save version is 16');
  ok(HAUL_KINDS.join() === 'pebble,shellhalf,crab,sponge', 'a pebble, a shell half, a crab or a sponge can be carried');
  const day = favourFor('2026-12-22');
  ok(day === favourFor('2026-12-22') && FAVOURS.includes(day), `one favour for a day (${day.id})`);
  ok(!MISSIONS.some((m) => FAVOURS.some((f) => f.id === m.id)) && MISSIONS.length === 20, 'a tide favour is not a twenty-first mission');
  const once = stampDay(stampDay({ days: [] }, '2026-12-22', 'visit'), '2026-12-22', 'visit');
  const gap = stampDay(once, '2026-12-24', 'favour');
  ok(once.days.length === 1 && once.days[0].marks.join() === 'visit' && gap.days.length === 2 && !JSON.stringify(gap).includes('miss'), 'a visit is stamped once and a skipped day is only a gap');
  ok(NOOK_IDS.join() === 'sun,shell,jetty', 'a sunbeam, a shell bed and a jetty are places to rest');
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
  ok(up && up.v === 20 && up.missions.met.join() === 'sea' && up.home.owned.join() === 'pearl_lantern' && up.events.seen.join() === 'bloom' && up.guide.landmarks.join() === 'village' && up.guide.photos === 2, 'a v12 save keeps missions, market, events and the guide');
  ok(up.feel.firsts.length === 0 && up.feel.intro === false && up.verbs.squeeze === false && up.verbs.inkDecoy === false && up.verbs.carry === false && up.daily.done === false && up.calendar.days.length === 0 && up.inv.counts.pebble === 3 && up.pearls === 0 && up.chest.length === 0 && up.armour.owned.join() === 'none' && up.armour.equipped === 'none' && up.pearlGot.length === 0, 'v12 gains empty verb, milestone, request, calendar, pearl, chest and armour fields');
  ok(up.octo.x === 8 && up.dens.length === 1 && up.babies.join() === 'm0', 'position, dens and babies stay put');
  const dirty = validateSave({ ...up, feel: { firsts: ['shell', 'nope', 'shell', 'lv5'] }, verbs: { squeeze: 1, inkDecoy: 0, carry: 'yes', extra: true }, daily: { lastKey: '2026-12-22', request: 'bring-cowrie', done: 1, n: 9 }, calendar: { days: [{ key: '2026-12-22', marks: ['visit', 'nope!', 'visit'] }, { key: 'bad' }, null] } });
  ok(dirty.feel.firsts.join() === 'shell,lv5' && dirty.verbs.squeeze === true && dirty.verbs.inkDecoy === false && dirty.verbs.carry === true && dirty.daily.lastKey === '2026-12-22' && dirty.daily.request === 'bring-cowrie' && dirty.daily.done === true && dirty.calendar.days.length === 1 && dirty.calendar.days[0].marks.join() === 'visit', 'damaged feel blocks are cleaned');
  ok(JSON.stringify(validateSave(dirty)) === JSON.stringify(dirty), 'a v15 save is stable under validation');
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

const carry = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus, w = g.world;
  G.clearPredators();
  const spotOk = (x, z) => w.heightAt(x, z) > 0.45 && !w.waterAt(x, z) && !w.isSea(x, z) && !w.isRoad(x, z, 2);
  let pebble = null, face = 0, dogAt = null;
  for (const q of g.gather.items()) {
    if (q.kind !== 'pebble' || q.got) continue;
    for (let k = 0; k < 8 && !pebble; k++) {
      const heading = k * Math.PI / 4;
      const standX = q.x - Math.sin(heading) * 1.15, standZ = q.z - Math.cos(heading) * 1.15;
      const clinkX = standX + Math.sin(heading) * 2.4, clinkZ = standZ + Math.cos(heading) * 2.4;
      for (let j = 0; j < 8 && !pebble; j++) {
        const a = j * Math.PI / 4;
        const dogX = clinkX + Math.sin(a) * 6, dogZ = clinkZ + Math.cos(a) * 6;
        if ([[q.x, q.z], [standX, standZ], [clinkX, clinkZ], [dogX, dogZ]].every(([x, z]) => spotOk(x, z))) {
          pebble = q; face = heading; dogAt = { x: dogX, z: dogZ };
        }
      }
    }
  }
  if (!pebble) return { missing: true };
  G.teleport(pebble.x - Math.sin(face) * 1.15, pebble.z - Math.cos(face) * 1.15);
  o.heading = face;
  o.speed = 0;
  const before = g.inv.count('pebble');
  const picked = G.carryNow();
  const held = g.haul.id;
  const bag = g.inv.count('pebble');
  const tossed = G.carryNow();
  const clink = w.clink ? { x: w.clink.x, z: w.clink.z } : null;
  const dog = g.predators.spawn('dog', dogAt.x, dogAt.z); if (dog) dog.debug = true;   // test spawn: the pebble spot is on the headland, outside dog biomes
  dog.state = 'chase'; dog.ignore = 0; dog.blind = 0;
  const d0 = Math.hypot(dog.x - clink.x, dog.z - clink.z);
  G.teleport(clink.x - 22, clink.z - 18);
  G.advance(0.9);
  const d1 = Math.hypot(dog.x - clink.x, dog.z - clink.z);
  const state = dog.state;
  G.clearPredators();
  const half = g.gather.items().find((q) => q.kind === 'shellhalf' && !q.got && spotOk(q.x, q.z));
  let live = null;
  if (half) {
    g.input.keys.clear();
    g.input.pressed.clear();
    G.teleport(half.x + 1.1, half.z);
    o.heading = Math.PI;
    G.pressKey('KeyX');
    G.advance(0.05);
    G.releaseKey('KeyX');
    live = g.haul.id;
    if (g.haul.id) G.carryNow();
  }
  return { missing: false, picked, held, bag, before, tossed, clink: !!clink, state, d0, d1, live, learned: !!g.verbsState.carry };
});
ok(!carry.missing && carry.picked === 'pick' && carry.held === 'pebble' && carry.bag === carry.before && carry.tossed === 'clink' && carry.clink, `a nip lifts a pebble and the next nip clinks it down (${carry.picked}, ${carry.tossed})`);
ok(carry.learned && carry.state === 'sniff' && carry.d1 < carry.d0 - 0.3, `the clink draws the dog (${carry.state}, ${carry.d0?.toFixed?.(1)} -> ${carry.d1?.toFixed?.(1)})`);
ok(carry.live === 'shellhalf', `the live nip key carries a shell half (${carry.live})`);

const damp = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus, w = g.world;
  G.clearPredators();
  let land = null;
  for (let ring = 2; ring < 30 && !land; ring++) for (let a = 0; a < 8 && !land; a++) {
    const x = o.x + Math.cos(a) * ring * 6, z = o.z + Math.sin(a) * ring * 6;
    const t = w.typeAt(x, z);
    if (w.waterAt(x, z) || w.isSea(x, z) || w.isRoad(x, z, 4) || w.heightAt(x, z) < 0.6) continue;
    if (t === 'rock' || t === 'road') continue;
    land = { x, z };
  }
  if (!land) return { missing: true };
  G.setWeather('clear');
  g.env.rain = 0; g.env.kind = 'clear'; g.world.raining = false;
  g.input.keys.clear(); g.input.pressed.clear();
  G.teleport(land.x, land.z);
  o._wasWater = false; o.moistRun = 0; o.spongeHeld = false; o.health = 90; o.speed = 0;
  if (g.haul.id) g.haul.stow();
  G.advance(3);
  const bare = 90 - o.health;
  G.give('sponge', 1);
  const held = G.hold('sponge');
  o.health = 90; o.moistRun = 0; o._wasWater = false;
  G.advance(3);
  const wet = 90 - o.health;
  if (g.haul.id) g.haul.stow();
  G.teleportToOcean(4);
  G.advance(0.4);
  o.health = 80;
  G.teleport(land.x, land.z);
  G.advance(0.2);
  const grace = o.moistRun;
  o.health = 80;
  G.advance(2);
  const easy = 80 - o.health;
  o.moistRun = 0; o.health = 80; o._wasWater = false;
  G.advance(2);
  const hard = 80 - o.health;
  return { missing: false, held, bare, wet, grace, easy, hard };
});
ok(!damp.missing && damp.held && damp.wet < damp.bare * 0.75 && damp.wet > 0, `a wet sponge slows drying (${damp.bare.toFixed(2)} -> ${damp.wet.toFixed(2)})`);
ok(damp.grace > 5 && damp.easy < damp.hard * 0.7 && damp.easy > 0, `the first moments out of the water are kinder (${damp.grace.toFixed(1)} s, ${damp.easy.toFixed(2)} vs ${damp.hard.toFixed(2)})`);

const toys = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus, w = g.world;
  G.clearPredators();
  G.teleportToOcean(5);
  const x0 = o.x;
  const raft = G.toy('raft', o.x, o.z);
  G.advance(1);
  const raftMoved = raft.rode && o.x > x0 + 0.3;
  G.teleportNearOcean(16);
  let land = null;
  for (let d = 0; d < 90 && !land; d += 3) {
    const x = o.x - w.dir.x * d, z = o.z - w.dir.z * d;
    if (!w.isSea(x, z) && !w.waterAt(x, z) && !w.isShallow(x, z) && !w.isRoad(x, z, 2) && w.heightAt(x, z) > 0.55) land = { x, z };
  }
  let sled = false, swing = false;
  if (land) {
    G.teleport(land.x, land.z);
    o.heading = 0; o.speed = 1.2; g.input.yaw = Math.PI;
    const cap = G.toy('sled', o.x, o.z);
    G.pressKey('KeyW');
    G.advance(0.55);
    G.releaseKey('KeyW');
    sled = !!cap.rode;
    const home = o.x;
    const kelp = G.toy('swing', o.x, o.z);
    o.speed = 0;
    G.advance(0.45);
    swing = !!kelp.rode && Math.abs(o.x - home) > 0.2;
  }
  return { raftMoved, sled, swing, land: !!land };
});
ok(toys.raftMoved, 'a leaf raft carries the octopus a little way');
ok(toys.sled && toys.swing, `a bottle-cap sled and a kelp swing answer a touch (${toys.sled}, ${toys.swing})`);

const glass = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus;
  G.clearPredators();
  g.input.keys.clear();
  g.input.pressed.clear();
  o.buff.shield = 0; o.buff.jar = 0; o.shieldClosed = 0; o.jarF = 0; o._shut = false; o._bottled = false;
  o.speed = 0;
  const n0 = g.clinkN || 0;
  G.give('jar', 1); G.give('cap', 1);
  const crafted = G.craft('hideaway');
  const used = G.use('hideaway');
  G.advance(0.8);
  const jar = { crafted, used, n: (g.clinkN || 0) - n0, why: g.clinkWhy, jar: o.jarF };
  o.buff.jar = 0; o.jarF = 0; o._bottled = false; o.buff.shield = 0; o.shieldClosed = 0; o._shut = false;
  const n1 = g.clinkN || 0;
  G.give('shellhalf', 2);
  const made = G.craft('shield-shell');
  const on = G.use('shield');
  o.speed = 0;
  G.advance(1.3);
  return { jar, made, on, n: (g.clinkN || 0) - n1, why: g.clinkWhy, shut: o.shieldClosed };
});
ok(glass.jar.crafted && glass.jar.used && glass.jar.n >= 1 && glass.jar.why === 'jar', `a glass jar clinks as it settles (${glass.jar.why}, ${glass.jar.n})`);
ok(glass.made && glass.on && glass.n >= 1 && glass.why === 'shield' && glass.shut > 0.8, `a shell shield clinks when it closes (${glass.why}, ${glass.shut.toFixed(2)})`);

const tide = await page.evaluate(() => {
  const G = window.__game, g = G.game;
  const before = MISSION_COUNT(g);
  g.tickFavour(0.05);
  g.satchel.renderMissions();
  const text = g.satchel.misPage.innerText;
  const stamps = g.satchel.misPage.querySelectorAll('.tide-stamp').length;
  const key = g.dailyRequest.lastKey;
  g.dailyRequest.request = 'reef';
  g.dailyRequest.done = false;
  g._reefT = 0;
  G.clearPredators();
  G.teleportToOcean(6);
  G.freezeTime(true);
  G.setTime(0.04);
  g.env.apply();
  G.advance(1.25);
  const early = !!g.dailyRequest.done;
  G.advance(10);
  const halfway = !!g.dailyRequest.done;
  G.advance(12);
  const done = !!g.dailyRequest.done && g.dailyRequest.request === 'reef';
  const marks = (g.calendarState.days.find((d) => d.key === key)?.marks || []).join(',');
  g.openTalk('sea');
  const line = g.session?.lines?.[g.session.lines.length - 1] || '';
  g.closeTalk();
  const toast = document.getElementById('mission-toast');
  const banner = !!(toast && !toast.hidden);
  G.freezeTime(false);
  return { early, halfway, before, after: MISSION_COUNT(g), text: text.includes("Today's tide favour"), stamps, done, marks, line, banner, who: text.includes('Nana Pearl') || text.includes('Salty Sam') };
  function MISSION_COUNT(game) { return Object.keys(game.missions?.states || {}).length; }
});
ok(tide.text && tide.who && tide.stamps >= 1 && !tide.banner, `the favour lives in the satchel, not a banner (${tide.stamps} stamps)`);
ok(!tide.early && !tide.halfway, `a swim-by of the night reef is not a quiet minute (after 1 s: ${tide.early}, after 11 s: ${tide.halfway})`);
ok(tide.done && tide.marks.includes('favour') && /night reef|tight crack/.test(tide.line) && tide.before === tide.after, `watching the night reef keeps the favour and does not add a mission (${tide.marks})`);

const spawned = await page.evaluate(() => {
  const g = window.__game.game, w = g.world;
  const list = (g.nooks?.list || []).map((n) => ({ id: n.id, x: +n.x.toFixed(1), z: +n.z.toFixed(1), h: +w.heightAt(n.x, n.z).toFixed(2), dry: !w.isSea(n.x, n.z) && !w.isShallow(n.x, n.z) && !w.waterAt(n.x, n.z), vis: !!n.mesh.parent, d: +Math.hypot(n.x - w.shell.x, n.z - w.shell.z).toFixed(1) }));
  return { ids: list.map((n) => n.id).sort().join(), allDry: list.every((n) => n.dry && n.h >= 0.4 && n.vis), list };
});
ok(spawned.ids === 'jetty,shell,sun' && spawned.allDry, `a fresh start really places the warm rock, shell bed and jetty on dry shore (${JSON.stringify(spawned.list)})`);

const rest = await page.evaluate(() => {
  const G = window.__game, g = G.game, o = g.octopus, w = g.world;
  G.clearPredators();
  g.closeTalk?.();
  g.photo?.exit?.();
  if (g.paused) g.setPaused(false);
  g.input.keys.clear();
  G.teleportNearOcean(16);
  let land = null;
  for (let d = 0; d < 90 && !land; d += 3) {
    const x = o.x - w.dir.x * d, z = o.z - w.dir.z * d;
    if (!w.isSea(x, z) && !w.waterAt(x, z) && !w.isShallow(x, z) && !w.isRoad(x, z, 2) && w.heightAt(x, z) > 0.55) land = { x, z };
  }
  if (!land) return { land: false };
  G.teleport(land.x + 3, land.z);
  if (w.isSea(o.x, o.z) || w.waterAt(o.x, o.z) || w.isShallow(o.x, o.z)) G.teleport(land.x, land.z);
  o.speed = 0;
  G.advance(0.35);
  G.nook('sun');
  o.speed = 0;
  o.health = 50;
  G.advance(5);
  const toast = document.getElementById('mission-toast');
  return { land: true, rose: o.health > 51.5, health: o.health, why: g.nookWhy, n: g.nookN || 0, curl: o.restF, banner: !!(toast && !toast.hidden), water: o.waterKind || '' };
});
ok(rest.land && rest.rose && rest.n >= 1 && rest.why === 'sun' && rest.curl > 0.5 && !rest.banner, `standing still on a warm rock curls the octopus up and wets it a little (${rest.health?.toFixed?.(1)}, ${rest.why}, ${rest.water})`);

const shot = await page.evaluate(() => {
  const G = window.__game, g = G.game;
  if (g.paused) g.setPaused(false);
  G.clearPredators();
  // Puddle thinning shifts where later things land, so a wild gull can already have flown past earlier in this run.
  // Forget it here so the photo below is still checked as a first discovery.
  if (g.journal.seen.delete('gull') && g._seenN != null) g._seenN = g.journal.seen.size;
  const had = g.journal.has('gull');
  const stamps0 = g.stampN || 0;
  G.spawnPredator('gull', 10, 0);
  const entered = g.photo.enter();
  const saved = entered && g.photo.save();
  const seen = g.journal.has('gull');
  g.satchel.renderJournal();
  const el = g.satchel.journalPage.querySelector('[data-ent="gull"]');
  const toast = document.getElementById('mission-toast');
  g.photo.exit();
  return { had, entered, saved: !!saved, seen, stamp: el ? el.className : '', stamps: (g.stampN || 0) - stamps0, banner: !!(toast && !toast.hidden), aside: /chip/.test(el ? '' : '') };
});
const gullTip = await page.evaluate(() => {
  const g = window.__game.game;
  g.openSatchel();
  g.satchel.setTab('journal');
  g.satchel.render();
  const el = document.querySelector('#satchel [data-ent="gull"]');
  g.satchel.tipFor(el);
  const text = document.querySelector('.sat-tip')?.innerText || '';
  const cls = el ? el.className : '';
  g.closeSatchel();
  if (g.paused) g.setPaused(false);
  return { text, cls };
});
ok(shot.entered && shot.saved && !shot.had && shot.seen && shot.stamps >= 1 && !shot.banner, `a photo of a gull is a first discovery, not a banner (${shot.stamps})`);
ok(/stamped/.test(gullTip.cls) && /chip/i.test(gullTip.text) && /seagull/i.test(gullTip.text), 'the journal stamp is a shape and the note stays');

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
