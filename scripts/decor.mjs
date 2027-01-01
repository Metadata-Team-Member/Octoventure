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
import { planReefUpgrade, groundSpan } from '../src/world/reefUpgrade.js';
import { REEF_SPECIES_NAMES, REEF_CLUSTER_NAME, reefFoot } from '../src/world/reefSpeciesModel.js';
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

  // Locked on main. Updated when the decor reef was spread out so pieces sit beside each other.
  const decorHash = (layout) => {
    let h = 0x811c9dc5;
    const mix = (n) => { h ^= Math.imul(Math.round(n * 100), 0x01000193); h = Math.imul(h, 0x01000193) >>> 0; };
    mix(layout.fountain.x); mix(layout.fountain.z); mix(layout.coralCount);
    for (const k of Object.keys(layout.coral).sort()) for (const c of layout.coral[k]) { mix(c.x); mix(c.z); mix(c.y); }
    return (h >>> 0).toString(16).padStart(8, '0').slice(0, 8);
  };
  const locked = { 45: '779e4e31', 7: 'b9a5b726', 2026: 'b0b9a15e' };
  ok(decorHash(a) === locked[seed], `seed ${seed} existing reef layout is unchanged (${decorHash(a)})`);

  const reef = planReefUpgrade(world, plan, a);
  const again = planReefUpgrade(world, plan, a);
  ok(JSON.stringify(reef) === JSON.stringify(again), `seed ${seed} reef upgrade is stable`);
  const counts = {};
  let total = 0;
  for (const name of REEF_SPECIES_NAMES) { counts[name] = reef.pieces[name].length; total += counts[name]; }
  const sum = (list) => list.reduce((n, name) => n + counts[name], 0);
  ok(sum(['PillarCoralA', 'PillarCoralB', 'PillarCoralC']) >= 14 && sum(['PillarCoralA', 'PillarCoralB', 'PillarCoralC']) <= 20, `seed ${seed} pillar coral ${sum(['PillarCoralA', 'PillarCoralB', 'PillarCoralC'])}`);
  ok(sum(['TubeSpongePurpleA', 'TubeSpongePurpleB', 'TubeSpongeYellowA', 'TubeSpongeYellowB']) >= 16 && sum(['TubeSpongePurpleA', 'TubeSpongePurpleB', 'TubeSpongeYellowA', 'TubeSpongeYellowB']) <= 24, `seed ${seed} tube sponges in range`);
  ok(sum(['FireCoralBladeA', 'FireCoralBladeB', 'FireCoralBranchC']) >= 16 && sum(['FireCoralBladeA', 'FireCoralBladeB', 'FireCoralBranchC']) <= 24, `seed ${seed} fire coral in range`);
  ok(sum(['MushroomCoralA', 'MushroomCoralB', 'MushroomCoralC']) >= 24 && sum(['MushroomCoralA', 'MushroomCoralB', 'MushroomCoralC']) <= 36, `seed ${seed} mushroom coral in range`);
  ok(sum(['CorallineAlgaeA', 'CorallineAlgaeB', 'CorallineAlgaeC']) >= 20 && sum(['CorallineAlgaeA', 'CorallineAlgaeB', 'CorallineAlgaeC']) <= 30, `seed ${seed} coralline algae in range`);
  ok(total >= 90 && total <= 130 && REEF_SPECIES_NAMES.every((name) => counts[name] >= 1), `seed ${seed} ${total} new pieces, every variant present`);
  let rGap = 0, rSunk = 0, rClose = 0, channel = 0, mission = 0, pearl = 0;
  const missionIds = new Set(['o_haven_shell_0', 'o_haven_pebble_0', 'o_haven_pebble_1', 'o_haven_pebble_2']);
  for (const name of REEF_SPECIES_NAMES) for (const it of reef.pieces[name]) {
    const floor = havenFloorAt(world, plan, it.x, it.z);
    if (Math.abs(it.y - floor) > 0.15) rGap++;
    if (!(it.y >= floor - 1e-3)) rSunk++;
    const lx = it.x - plan.x, lz = it.z - plan.z;
    if (lz < -8 && Math.abs(lx) < 16) channel++;
    for (const z of zones) if ((it.x - z.x) ** 2 + (it.z - z.z) ** 2 < 9) rClose++;
    for (const g of world.gather || []) if (missionIds.has(g.id) && (it.x - g.x) ** 2 + (it.z - g.z) ** 2 < 4) mission++;
    for (const p of plan.pearls || []) if ((it.x - p.x) ** 2 + (it.z - p.z) ** 2 < 4) pearl++;
  }
  ok(rGap === 0 && rSunk === 0, `seed ${seed} new species sit on the floor (gaps ${rGap}, sunk ${rSunk})`);
  ok(rClose === 0 && channel === 0 && mission === 0 && pearl === 0, `seed ${seed} new species keep clear (close ${rClose}, channel ${channel}, mission ${mission}, pearls ${pearl})`);
  ok(reef.clusters.length >= 8 && reef.clusters.length <= 12, `seed ${seed} cluster reefs ${reef.clusters.length}`);
  let cSeat = 0, cNorth = 0, cRad = 0, cCave = 0, cEdge = 0, cClear = 0;
  const mouths = [[-730, 560], [730, 600]];
  for (const it of reef.clusters) {
    const foot = reefFoot(REEF_CLUSTER_NAME) * it.s;
    const span = groundSpan(world, plan, it.x, it.z, Math.min(3.1, foot * 0.72));
    const floor = havenFloorAt(world, plan, it.x, it.z);
    if (Math.abs(it.y - span.low) > 1e-3 || it.y > floor + 0.02 || floor - it.y > 0.45) cSeat++;
    const lx = it.x - plan.x, lz = it.z - plan.z;
    const rad = Math.hypot(lx, lz);
    if (rad < 51.5 || rad > 56.001) cRad++;
    if (rad + foot > 60.501) cEdge++;
    if (lz < -62 * 0.42 + foot && Math.abs(lx) < 22 + foot) cNorth++;
    for (const [mx, mz] of mouths) if ((it.x - mx) ** 2 + (it.z - mz) ** 2 < (80 + foot) ** 2) cCave++;
    const spots = [
      plan.range && { x: plan.range.x, z: plan.range.z, r: 8 },
      plan.ability && { x: plan.ability.x, z: plan.ability.z, r: 3.6 },
      plan.shark && { x: plan.shark.x, z: plan.shark.z, r: plan.shark.r || 8 },
      plan.arch && { x: plan.arch.x, z: plan.arch.z, r: 3 },
      plan.gate && { x: plan.gate.x, z: plan.gate.z, r: 3 },
    ].filter(Boolean);
    for (const p of plan.stalls || []) spots.push({ x: p.x, z: p.z, r: 2.4 });
    for (const p of plan.pearls || []) spots.push({ x: p.x, z: p.z, r: 2 });
    for (const g of world.gather || []) if (missionIds.has(g.id)) spots.push({ x: g.x, z: g.z, r: 2 });
    for (const spt of spots) {
      if (Math.hypot(it.x - spt.x, it.z - spt.z) < foot * 0.45 + spt.r) cClear++;
    }
  }
  ok(cSeat === 0 && cNorth === 0 && cRad === 0 && cCave === 0 && cEdge === 0 && cClear === 0, `seed ${seed} clusters sit inside the rim, clear of the north gap, caves and interactables (seat ${cSeat}, north ${cNorth}, rad ${cRad}, edge ${cEdge}, cave ${cCave}, clear ${cClear})`);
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
    const want = ['PillarCoralA', 'PillarCoralB', 'PillarCoralC', 'TubeSpongePurpleA', 'TubeSpongePurpleB', 'TubeSpongeYellowA', 'TubeSpongeYellowB', 'FireCoralBladeA', 'FireCoralBladeB', 'FireCoralBranchC', 'MushroomCoralA', 'MushroomCoralB', 'MushroomCoralC', 'CorallineAlgaeA', 'CorallineAlgaeB', 'CorallineAlgaeC', 'CoralCluster'];
    const reef = {};
    let tinted = 0;
    if (dress) dress.traverse((o) => {
      if (!o.isInstancedMesh || want.indexOf(o.name) < 0) return;
      reef[o.name] = o.count;
      if (o.instanceColor) tinted++;
    });
    g.audio.start(); g.audio.resume();
    const pSpot = g.village.plan.pearls[0];
    const h0 = g.audio.pearlHits || 0, c0 = g.audio.count || 0;
    if (pSpot) { g.octopus.x = pSpot.x; g.octopus.z = pSpot.z; g.scoopPearl(); }
    return { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, dress: !!dress?.visible, y, pearlHits: (g.audio.pearlHits || 0) - h0, pearlTones: (g.audio.count || 0) - c0, uiGain: !!g.audio.uiGain, reef, tinted };
  });
  ok(info.dress && info.calls <= 300, `basin draw calls ${info.calls} (tris ${info.tris}, dress ${info.dress}) stay at or under 300`);
  ok(info.calls <= 290, `basin draw calls ${info.calls} stay at or under 290`);
  const reefWant = { PillarCoralA: 6, PillarCoralB: 5, PillarCoralC: 6, TubeSpongePurpleA: 5, TubeSpongePurpleB: 4, TubeSpongeYellowA: 5, TubeSpongeYellowB: 4, FireCoralBladeA: 7, FireCoralBladeB: 6, FireCoralBranchC: 6, MushroomCoralA: 11, MushroomCoralB: 10, MushroomCoralC: 10, CorallineAlgaeA: 8, CorallineAlgaeB: 8, CorallineAlgaeC: 8, CoralCluster: 10 };
  const missing = Object.entries(reefWant).filter(([name, n]) => info.reef?.[name] !== n).map(([name, n]) => `${name}:${info.reef?.[name]}/${n}`);
  ok(missing.length === 0 && info.tinted === 0, `haven-dress has every new reef mesh untinted (${missing.join(', ') || 'all present'})`);
  ok(info.pearlHits === 1 && info.pearlTones >= 4 && info.uiGain, `picking up a pearl plays the crystalline chime on uiGain (hits ${info.pearlHits}, tones ${info.pearlTones})`);
  ok(problems.length === 0, `no page errors (${problems[0] || 'none'})`);
  await browser.close();
}

if (failed) {
  console.error(`decor checks failed (${failed})`);
  process.exit(1);
}
console.log('decor checks passed');
