// Factory interior tests. The rules run in node first; the playable build is checked in headless Chrome.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toxinFillMult, cleanFactoryInterior, factoryRoute, factoryGuideTarget, factoryRoom, inToxinPool, inCleanBasin } from '../src/systems/factoryInterior.js';
import { resolveFactory, factoryFloor } from '../src/world/factoryInteriorColliders.js';
import { readSaveText, SAVE_VERSION } from '../src/systems/save.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

{
  const floor = toxinFillMult({ tier: 'heavy', shell: 0.9, polish: 0.08, perk: 0.08, shop: 0.3, kelp: true, shieldClosed: 1 });
  ok(floor === 0.25, `toxin fill never drops below a quarter (${floor})`);
  const heavy = toxinFillMult({ tier: 'heavy', shell: 0, polish: 0, perk: 0, shop: 0, kelp: false, shieldClosed: 0 });
  const kelp = toxinFillMult({ tier: 'none', shell: 0, polish: 0, perk: 0, shop: 0, kelp: true, shieldClosed: 0 });
  const bare = toxinFillMult({ tier: 'none', shell: 0, polish: 0, perk: 0, shop: 0, kelp: false, shieldClosed: 0 });
  ok(heavy === 0.5 && kelp === 0.7 && bare === 1, `heavy armour and kelp slow the toxin (${heavy}, ${kelp}, ${bare})`);
  ok(inToxinPool(15.2, 0.2) && !inToxinPool(0, 0) && inCleanBasin(1.4, 1.6) && !inCleanBasin(1.4 + 2.5, 1.6), 'pools and the clean basin match the notes');
  const blocked = (x, z, dx, squeeze) => {
    let px = x, pz = z;
    for (let i = 0; i < 30; i++) {
      const r = resolveFactory(px + dx, pz, 0.3, { y: 0, squeeze: !!squeeze, prevX: px, prevZ: pz });
      px = r.x; pz = r.z;
    }
    return px;
  };
  ok(blocked(-24, 0, -0.25) > -26, 'the Pipeworks west wall stops a walk');
  ok(blocked(-1.5, -1, -0.25) > -4, 'the hub pump stops a walk');
  ok(blocked(10, 4.5, 0.25) < 12.4, 'a vat stops a walk');
  ok(blocked(-5.8, -16, -0.25) > -7.2, 'the conveyor stops a walk from the floor');
  const grate = blocked(-20.6, 0, -0.2, false);
  const squeezed = blocked(-20.6, 0, -0.2, true);
  ok(grate > -21.7 && squeezed < -22.2, `the grate blocks standing and lets a squeeze through (${grate.toFixed(2)} -> ${squeezed.toFixed(2)})`);
  const stop = resolveFactory(0, 9.8, 0.3, { y: 0, prevX: 0, prevZ: 9.2 });
  ok(stop.z < 9.55, `the exit stop keeps the octopus inside the doorway (${stop.z.toFixed(2)})`);
  ok(factoryFloor(-15.6, 4.2, 2) === 2.4 && factoryFloor(-15.6, 4.2, 0) === 0, 'the catwalk holds you once you are up, and stays a floor when you are under it');
  ok(factoryFloor(-11.6, 4.7, 0) > 1 && factoryFloor(-11.6, 4.7, 0) < 2.4, 'the east stairs have a walkable height');
  ok(factoryFloor(-8, -10.9, 0) > 0.4 && factoryFloor(-8, -16, 1.2) === 1.3, 'the conveyor ramp rises and the belt is a deck once you are up');
  const path = factoryRoute(-16, 0, 20, 0);
  ok(factoryRoom(-16, 0) === 'w1' && path.some((p) => Math.abs(p.x + 9.2) < 0.1) && path.some((p) => Math.abs(p.x - 9.2) < 0.1), 'the Guide route between wings uses the archways');
  const done = { valves: [true, true, true], parts: [true, true, true] };
  const exit = factoryGuideTarget(done, 0, 0);
  ok(exit && exit.label === 'Exit' && exit.z === 9.2, 'a finished factory sends the Guide to the exit');
  const messy = cleanFactoryInterior({ valves: [true, 'no', 1], parts: [true, true, true], complete: true, vesperSaid: true, inside: true }, true);
  ok(messy.valves.join() === 'true,false,false' && messy.complete === false && messy.vesperSaid === false && messy.inside === true, 'a damaged interior block is repaired');
  ok(cleanFactoryInterior({ valves: [true, true, true], parts: [true, true, true], inside: true }, false).inside === false, 'a locked door clears the interior block');
  const v19 = { v: 19, seed: 45, fresh: false, saved: 1, octo: { x: 12, z: -4, heading: 0.2, health: 80, energy: 70 }, run: 1, sea: false, shells: { n: 0, o: [], r: [] }, babies: [], inv: { counts: {}, seen: [], made: [] }, fx: { buff: {}, ink: 0, venom: false, lethal: false }, dens: [], decor: [], carry: null, got: [], explored: [], env: { t: 0.3, abs: 1, kind: 'clear', target: 'clear', timer: 10, heat: 0, rain: 0, dark: 0 }, factoryUnlocked: false };
  const up = readSaveText(JSON.stringify(v19));
  ok(SAVE_VERSION === 22 && up && up.v === 22 && up.octo.x === 12 && up.factoryInterior.valves.join() === 'false,false,false' && up.factoryInterior.inside === false, 'a v19 save migrates to v20 with an empty factory');
}

const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!chrome) { console.log('FAIL  no Chrome binary'); process.exit(1); }
const external = [];
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
await page.goto(pathToFileURL(resolve('play/index.html')).href + '?autostart=1&seed=45', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3 && window.__game.state === 'playing', { timeout: 240000 });
const E = (f, ...a) => page.evaluate(f, ...a);
await E(() => { const G = window.__game; G.clearPredators(); G.freezeTime(true); G.setTime(0.45); G.setWeather('clear'); G.game.world.rain.length = 0; G.game.setPaused(false); if (G.game.seaBeat) G.game.seaBeat.t = -1; });

const before = await E(() => {
  const G = window.__game, g = G.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  g.factoryUnlocked = false;
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  G.teleport(f.x + 3, f.z + 9);
  g.octopus.y = f.y;
  g.advance(0.2);
  const hint = document.getElementById('talk-hint').textContent;
  const outdoor = { x: g.octopus.x, z: g.octopus.z, y: g.octopus.y };
  const denied = g.enterFactory();
  return { hint, denied: denied && typeof denied.then === 'function' ? 'promise' : denied, x: g.octopus.x, inside: g.factoryInside, outdoor };
});
const denied = await E(() => window.__game.game.enterFactory());
ok(/Factory lock/.test(before.hint) && denied === false && !before.inside, `before the unlock the doorway stays a lock (${JSON.stringify(before)})`);

const entered = await E(async () => {
  const G = window.__game, g = G.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  G.teleport(f.x + 3, f.z + 9);
  g.octopus.y = f.y;
  g.advance(0.15);
  const front = G.drawCalls();
  G.teleport(0, 760);
  g.octopus.y = g.world.heightAt(0, 760);
  g.advance(0.2);
  const basin = G.drawCalls();
  G.teleport(f.x + 3, f.z + 9);
  g.octopus.y = f.y;
  g.factoryUnlocked = true;
  g.seaMoment = null;
  g.grottoMoment = null;
  g.advance(0.1);
  const hint = document.getElementById('talk-hint').textContent;
  const prompt = g.factoryPrompt();
  const near = g.factoryDoorNear();
  const outdoor = { x: g.octopus.x, z: g.octopus.z, heading: g.octopus.heading };
  const started = await g.enterFactory();
  g.advance(0.45);
  const o = g.octopus;
  let meshes = 0;
  g._factoryView.group.traverse((n) => {
    let p = n, show = n.isMesh;
    while (show && p) { if (!p.visible) show = false; p = p.parent; }
    if (show) meshes++;
  });
  const roof = g._factoryView.group.getObjectByName('factory_interior_roof');
  g.advance(0.2);
  const indoor = G.drawCalls();
  const host = document.getElementById('play-hud');
  const shown = (host && host.shadowRoot ? host.shadowRoot.textContent : '') + (g.playHud?.toasts || []).map((t) => t.text || t.heading || '').join(' ');
  return {
    hint, prompt, near, started, inside: g.factoryInside, places: !!g.places?.indoor,
    x: o.x, y: o.y, z: o.z, heading: o.heading, yaw: g.input.yaw,
    roof: roof ? roof.visible : null, meshes, indoor, front, basin,
    view: g.view.root.visible, group: g._factoryView.group.visible,
    notice: shown.includes('Inside the old factory'),
    outdoor,
  };
});
ok(/Enter factory/.test(entered.hint) && /Enter factory/.test(entered.prompt) && entered.started && entered.inside && !entered.places, `after the unlock the prompt says Enter factory and the factory is its own level (${JSON.stringify({ hint: entered.hint, prompt: entered.prompt, near: entered.near, started: entered.started, inside: entered.inside, places: entered.places })})`);
ok(Math.abs(entered.x) < 0.05 && Math.abs(entered.y) < 0.05 && Math.abs(entered.z - 6.4) < 0.05 && Math.abs(Math.abs(entered.heading) - Math.PI) < 0.05, `spawn is (0, 0, 6.4) facing north (${entered.x.toFixed(2)}, ${entered.y.toFixed(2)}, ${entered.z.toFixed(2)}, h ${entered.heading.toFixed(2)})`);
ok(entered.roof === false && entered.meshes === 21 && !entered.view && entered.group, `the roof is hidden and 21 interior meshes draw (${entered.meshes})`);
ok(entered.notice, 'the first visit says what the valves and parts are for');
ok(entered.indoor > 15 && entered.indoor < entered.front, `inside the factory draws less than the factory front (${entered.indoor} vs ${entered.front}, basin ${entered.basin})`);

const moved = await E(() => {
  const g = window.__game.game;
  const go = (x, z, heading, sec, squeeze, stop) => {
    window.__game.interiorTeleport(x, z);
    g.octopus.heading = heading;
    g.input.yaw = heading + Math.PI;
    g.input.keys.add('KeyW');
    if (squeeze) g.input.keys.add('KeyZ'); else g.input.keys.delete('KeyZ');
    const steps = Math.round(sec * 30);
    for (let i = 0; i < steps; i++) {
      g.update(1 / 30);
      if (stop && stop(g.octopus)) break;
    }
    g.input.keys.delete('KeyW');
    g.input.keys.delete('KeyZ');
    return { x: +g.octopus.x.toFixed(2), y: +g.octopus.y.toFixed(2), z: +g.octopus.z.toFixed(2) };
  };
  const wall = go(-24, -2, -Math.PI / 2, 2, false);
  const pump = go(-1.2, -1, -Math.PI / 2, 2, false);
  const vat = go(10, 4.6, Math.PI / 2, 2, false);
  const belt = go(-5.9, -16, -Math.PI / 2, 1.5, false);
  const grate = go(-20.5, 0, -Math.PI / 2, 1.6, false);
  const slip = go(-20.5, 0, -Math.PI / 2, 1.8, true, (o) => o.x < -22.4);
  const up = go(-15.6, 2.35, 0, 3.2, false, (o) => o.y > 2.05 && !o.climb);
  const down = go(up.x, up.z > 3.5 ? Math.min(up.z, 4.4) : 4.2, Math.PI, 3.2, false, (o) => o.y < 0.35 && !o.climb);
  window.__game.interiorTeleport(down.x, 4.2);
  const down2 = go(-15.6, 4.3, Math.PI, 3.2, false, (o) => o.y < 0.35 && !o.climb);
  const stair = go(-10.35, 4.7, -Math.PI / 2, 1.4, false, (o) => o.y > 1.6 || o.x < -12.6);
  const ramp = go(-8, -10.35, Math.PI, 1.2, false, (o) => o.y > 1.15);
  const host = document.getElementById('play-hud');
  const notes = ((host && host.shadowRoot && host.shadowRoot.textContent) || '') + (g.playHud?.toasts || []).map((t) => t.text || '').join(' ');
  return { wall, pump, vat, belt, grate, slip, up, down, down2, stair, ramp, grateNote: notes.includes('low gap under the grate') };
});
ok(moved.wall.x > -26 && moved.pump.x > -3.2 && moved.vat.x < 12.5 && moved.belt.x > -7, `walls, the pump, a vat and the conveyor block (${JSON.stringify({ wall: moved.wall, pump: moved.pump, vat: moved.vat, belt: moved.belt })})`);
ok(moved.grate.x > -21.7 && moved.slip.x < -22.3 && moved.grateNote, `squeeze slips under the grate and the hint names the key (${JSON.stringify({ grate: moved.grate, slip: moved.slip })})`);
ok(moved.up.y > 2 && moved.down2.y < 0.45, `a pipe climbs onto the catwalk and back down (${JSON.stringify({ up: moved.up, down: moved.down2 })})`);
ok(moved.stair.y > 1.2 && moved.ramp.y > 0.8, `the stairs and the conveyor ramp rise (${JSON.stringify({ stair: moved.stair, ramp: moved.ramp })})`);

const valves = await E(() => {
  const g = window.__game.game;
  const cards = () => {
    const bits = [];
    const grab = (t) => { if (t) bits.push(`${t.heading || ''} ${t.description || ''} ${t.text || ''}`.trim()); };
    grab(g.playHud?.showing);
    for (const t of g.playHud?.toasts || []) grab(t);
    return bits.join(' | ');
  };
  const spot = [[-24.75, 1.6], [23.75, 2.3], [-5.5, -22.4]];
  const axes = ['x', 'x', 'z'];
  const out = [];
  for (let i = 0; i < 3; i++) {
    window.__game.interiorTeleport(spot[i][0], spot[i][1]);
    g.advance(0.15);
    const hint = document.getElementById('talk-hint').textContent;
    const gear0 = i === 2 ? g._factoryView.group.getObjectByName('loft_gear_1').rotation.z : 0;
    if (i === 2) g.advance(0.5);
    const gear1 = i === 2 ? g._factoryView.group.getObjectByName('loft_gear_1').rotation.z : 0;
    g.input.pressed.add('KeyE');
    g.update(1 / 30);
    g.advance(0.35);
    const title = ['Triangle valve shut', 'Square valve shut', 'Diamond valve shut'][i];
    const toastN = () => (g.playHud?.toasts || []).filter((t) => t.heading === title).length + ((g.playHud?.showing?.text === title) ? 1 : 0);
    const n1 = toastN();
    g.shutValve(i);
    g.advance(0.15);
    const n2 = toastN();
    g.advance(2.3);
    if (i === 0 || i === 2) g.advance(6);
    const node = g._factoryView.group.getObjectByName('valve_' + (i + 1));
    const gauge = g._factoryView.group.getObjectByName('board_gauge_' + (i + 1));
    const gear2 = i === 2 ? g._factoryView.group.getObjectByName('loft_gear_1').rotation.z : 0;
    g.advance(0.5);
    const gear3 = i === 2 ? g._factoryView.group.getObjectByName('loft_gear_1').rotation.z : 0;
    const drip = g._factoryView.group.getObjectByName('wing1_drips');
    out.push({
      hint,
      shut: g.factoryInterior.valves[i] === true,
      again: g.shutValve(i),
      rot: node.rotation[axes[i]],
      gauge: gauge.rotation.z,
      gearMove: i === 2 ? Math.abs(gear1 - gear0) : 0,
      gearStop: i === 2 ? Math.abs(gear3 - gear2) : 0,
      drip: i === 0 ? drip.scale.y : 1,
      toast: n1,
      toast2: n2,
    });
  }
  return { out, text: cards() };
});
ok(valves.out.every((v, i) => /Shut off the (Triangle|Square|Diamond) valve/.test(v.hint) && v.shut && v.again === false && v.rot > 10 && Math.abs(v.gauge - 80 * Math.PI / 180) < 0.08), `each valve turns on its axle and the needle swings +80° (${JSON.stringify(valves.out.map((v) => ({ rot: +v.rot.toFixed(2), gauge: +v.gauge.toFixed(2), hint: v.hint })))})`);
ok(valves.out.every((v) => v.toast === 1 && v.toast2 === 1), `each valve toasts once, by shape (${JSON.stringify(valves.out.map((v) => ({ toast: v.toast, toast2: v.toast2, hint: v.hint })))})`);
ok(valves.out[0].drip < 0.35 && valves.out[2].gearMove > 0.05 && valves.out[2].gearStop < 0.03, `drips stop and the loft gears spin, then stop (${JSON.stringify({ drip: valves.out[0].drip, gearMove: valves.out[2].gearMove, gearStop: valves.out[2].gearStop })})`);

const parts = await E(() => {
  const g = window.__game.game;
  const names = ['part_filter_housing', 'part_pump_rotor', 'part_pressure_seal'];
  const at = [[-23.6, 2.05], [22.6, -3.75], [-2.6, -22.2]];
  const got = [];
  for (let i = 0; i < 3; i++) {
    const before = (g.playHud?.toasts || []).filter((t) => t.heading && t.heading.includes('collected')).length + ((g.playHud?.showing?.heading || '').includes('collected') ? 1 : 0);
    window.__game.interiorTeleport(at[i][0], at[i][1]);
    g.advance(0.25);
    const node = g._factoryView.group.getObjectByName(names[i]);
    got.push({ have: g.factoryInterior.parts[i] === true, hidden: node.visible === false, again: g.collectPart(i), before });
  }
  const cards = () => {
    const bits = [];
    const grab = (t) => { if (t) bits.push(`${t.heading || ''} ${t.description || ''} ${t.text || ''}`); };
    grab(g.playHud?.showing);
    for (const t of g.playHud?.toasts || []) grab(t);
    return bits.join(' | ');
  };
  const text = cards();
  const light = g._factoryView.group.getObjectByName('exit_door_light');
  let glow = 0;
  light.traverse((n) => { if (n.isMesh && n.material && n.material.emissiveIntensity > glow) glow = n.material.emissiveIntensity; });
  g.advance(3.2);
  return { got, text, complete: g.factoryInterior.complete === true, quiet: g._humQuiet, glow, xp: g.levels.xp };
});
ok(parts.got.every((p) => p.have && p.hidden && p.again === false), `each part is collected once and hidden (${JSON.stringify(parts.got)})`);
ok(/Filter housing collected/.test(parts.text) && /Pump rotor collected/.test(parts.text) && /Pressure seal collected/.test(parts.text) && /Factory shut down!/.test(parts.text) && (parts.text.match(/Factory shut down!/g) || []).length === 1, 'parts and the shutdown toast appear once');
ok(parts.complete && parts.quiet > 0.9 && parts.glow > 0.4, `the lamp brightens and the hum settles (${JSON.stringify({ quiet: parts.quiet, glow: parts.glow })})`);

const toxin = await E(() => {
  const g = window.__game.game;
  const o = g.octopus;
  g.factoryInterior.valves[1] = false;
  g._toxin = 0;
  g._toxinWarned = false;
  window.__game.interiorTeleport(15.2, 0.2);
  const h0 = o.health;
  g.advance(1);
  const bare = g._toxin;
  g._toxin = 0;
  g.armour.equipped = 'heavy';
  g.advance(1);
  const heavy = g._toxin;
  g._toxin = 0;
  g.armour.equipped = 'none';
  o.buff.kelp = 30;
  g.advance(1);
  const kelp = g._toxin;
  o.buff.kelp = 0;
  window.__game.interiorTeleport(0, 0);
  g.advance(1);
  const faded = g._toxin;
  o.health = 40;
  g._toxin = 0.8;
  g._basinSaid = false;
  window.__game.interiorTeleport(1.4, 1.6);
  g.advance(1);
  const healed = o.health;
  const cleared = g._toxin;
  const kind = o.waterKind;
  window.__game.interiorTeleport(15.2, 0.2);
  g._toxin = 1;
  g.advance(0.12);
  const woozy = { x: o.x, z: o.z, health: o.health, toxin: g._toxin, state: g.state, end: !document.getElementById('end').hidden, parts: g.factoryInterior.parts.join() };
  o.alive = false;
  o.health = 0;
  g.advance(0.1);
  const dead = { x: o.x, z: o.z, health: o.health, state: g.state, end: !document.getElementById('end').hidden, alive: o.alive };
  const host = document.getElementById('play-hud');
  const notes = ((host && host.shadowRoot && host.shadowRoot.textContent) || '') + (g.playHud?.toasts || []).map((t) => t.text || '').join(' ');
  return { bare, heavy, kelp, faded, healed, cleared, kind, h0, woozy, dead, basin: notes.includes('Clean water'), queasy: notes.includes('oily water') };
});
ok(toxin.bare > 0.07 && toxin.bare < 0.12 && toxin.heavy < toxin.bare * 0.7 && toxin.kelp < toxin.bare * 0.85 && toxin.faded < toxin.kelp, `toxin rises in a pool, slower in heavy armour and kelp, and fades outside (${JSON.stringify({ bare: +toxin.bare.toFixed(3), heavy: +toxin.heavy.toFixed(3), kelp: +toxin.kelp.toFixed(3), faded: +toxin.faded.toFixed(3) })})`);
ok(toxin.kind === 'factoryClean' && toxin.healed > 46 && toxin.healed < 52 && toxin.cleared < 0.45 && toxin.basin, `the basin restores about 8 health a second and clears toxin (${JSON.stringify({ kind: toxin.kind, healed: toxin.healed, cleared: +toxin.cleared.toFixed(2) })})`);
ok(Math.abs(toxin.woozy.x) < 0.2 && Math.abs(toxin.woozy.z - 6.4) < 0.2 && toxin.woozy.health >= 59 && toxin.woozy.toxin === 0 && toxin.woozy.state === 'playing' && !toxin.woozy.end && toxin.dead.state === 'playing' && !toxin.dead.end && toxin.dead.health >= 59 && toxin.dead.alive, `a full gauge or a collapse wakes you by the door, still inside (${JSON.stringify({ woozy: toxin.woozy, dead: toxin.dead })})`);

const book = await E(() => {
  const g = window.__game.game;
  g.factoryInterior.valves[1] = true;
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  g.openSatchel();
  g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
  g.satchel.render();
  const rows = [...document.querySelectorAll('#satchel .case-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim());
  const door = [...document.querySelectorAll('#satchel .case-order')].map((n) => n.textContent);
  const head = document.querySelector('#satchel .case-shut h4')?.textContent || '';
  const wide = document.querySelector('#satchel .case-shut')?.scrollWidth > document.querySelector('#satchel .case-shut')?.clientWidth + 4;
  g.closeSatchel();
  g.setPaused(false);
  const guideIn = g.guide.objective();
  g.guide.on = true;
  g.guide.target = guideIn;
  g.guide.rebuildTrail();
  const via = (g.guide.path || []).some((p) => Math.hypot(p.x - guideIn.x, p.z - guideIn.z) < 0.2);
  return { rows, door, head, wide, guide: guideIn, via, bubbles: g.guide.bubbleN };
});
ok(book.head === 'Factory shutdown' && book.rows.length === 6 && book.rows.every((r) => /✓ Done/.test(r)) && book.door.some((t) => t.includes('The factory is shut down')), `the Case File ticks all six rows (${JSON.stringify(book.rows)})`);
ok(book.guide && book.guide.label === 'Exit' && Math.abs(book.guide.z - 9.2) < 0.1, `inside, a finished factory points the Guide at the exit (${JSON.stringify(book.guide)})`);

const talk = await E(() => {
  const g = window.__game.game;
  g._exitArmed = true;
  window.__game.interiorTeleport(0, 8.15);
  g.advance(0.2);
  const hint = document.getElementById('talk-hint').textContent;
  const outdoorBefore = g._factoryOutdoor;
  g.input.pressed.add('KeyE');
  g.update(1 / 30);
  g.advance(0.45);
  const o = g.octopus;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  const back = { x: o.x, z: o.z, heading: o.heading, inside: g.factoryInside, hidden: g._factoryView.group.visible === false, view: g.view.root.visible, parts: g.factoryInterior.parts.join() };
  window.__game.drawCalls();
  const frontNow = (() => { window.__game.teleport(f.x + 3, f.z + 9); o.y = f.y; g.advance(0.25); return window.__game.drawCalls(); })();
  const basinNow = (() => { window.__game.teleport(0, 760); o.y = g.world.heightAt(0, 760); g.advance(0.25); return window.__game.drawCalls(); })();
  g.factoryInterior.complete = true;
  const doorGuide = g.guide.objective();
  g.waypoint = { x: 4, z: 5, dip: false };
  const way = g.guide.objective();
  g.waypoint = null;
  g.openTalk('waste');
  const lines = (g.session?.lines || []).slice();
  const pending = !!g.session?.factoryVesperPending;
  if (pending) g.offerFactoryVesper(g.session, true);
  const lines2 = (g.session?.lines || []).slice();
  g.closeTalk();
  g.openTalk('waste');
  const again = (g.session?.lines || []).filter((l) => String(l).includes('filtration system')).length;
  g.closeTalk();
  g.setPaused(false);
  return { hint, back, outdoorBefore, frontNow, basinNow, doorGuide, way: way && way.x, lines: lines2, again, dx: back.x - (f.x + 3) };
});
ok(/Leave factory/.test(talk.hint) && !talk.back.inside && talk.back.hidden && talk.back.view && Math.abs(talk.back.heading) < 0.2 && talk.back.parts === 'true,true,true', `leaving returns outside, facing away, with the parts kept (${JSON.stringify(talk.back)})`);
ok(talk.frontNow > 150 && talk.basinNow > 180, `outdoor draw calls return after leaving (${talk.frontNow} at the door, ${talk.basinNow} in the basin)`);
ok(talk.doorGuide && talk.doorGuide.label !== 'Factory door' && talk.way === 4, 'outside, a shut factory no longer drags the Guide to the door, and a waypoint still wins');
ok(talk.lines.filter((l) => String(l).includes('You shut the old factory down')).length === 1 && talk.lines.filter((l) => String(l).includes('filtration system')).length === 1 && talk.again === 0, 'Vesper mentions the filtration once');

const saved = await E(async () => {
  const G = window.__game, g = G.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  G.teleport(f.x + 3, f.z + 9);
  g.octopus.y = f.y;
  g.factoryUnlocked = true;
  g.factoryInterior = { valves: [true, false, true], parts: [true, false, false], complete: false, vesperSaid: false, inside: false };
  await g.enterFactory();
  g.advance(0.45);
  g.saveEnabled = true;
  const snap = G.snapshot();
  const code = await G.transfer(snap);
  localStorage.setItem('octo.save.v2', JSON.stringify(snap));
  return {
    inside: snap.factoryInterior.inside === true,
    valves: snap.factoryInterior.valves.join(),
    ox: snap.octo.x, oz: snap.octo.z,
    doorX: f.x + 3, doorZ: f.z + 9,
    codeInside: code && code.factoryInterior && code.factoryInterior.inside === true && code.factoryInterior.valves.join() === 'true,false,true',
    interiorPos: Math.abs(snap.octo.x) < 2 && Math.abs(snap.octo.z - 6.4) < 1,
  };
});
ok(saved.inside && saved.valves === 'true,false,true' && !saved.interiorPos && saved.codeInside, `a save made inside stores the outdoor spot and the transfer code carries it (${JSON.stringify(saved)})`);

await page.goto(pathToFileURL(resolve('play/index.html')).href, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.game && window.__game.game.factoryInside === true, { timeout: 240000 });
const reloaded = await E(() => {
  const g = window.__game.game;
  const o = g.octopus;
  return { inside: g.factoryInside, x: o.x, z: o.z, valves: g.factoryInterior.valves.join(), parts: g.factoryInterior.parts.join(), state: g.state };
});
ok(reloaded.inside && Math.abs(reloaded.x) < 0.2 && Math.abs(reloaded.z - 6.4) < 0.2 && reloaded.valves === 'true,false,true' && reloaded.parts === 'true,false,false', `reloading inside the factory puts you at the spawn, not outdoors at interior coordinates (${JSON.stringify(reloaded)})`);

const guideMid = await E(() => {
  const g = window.__game.game;
  if (g.state === 'menu') g.begin();
  g.setPaused(false);
  if (g.seaBeat) g.seaBeat.t = -1;
  window.__game.interiorTeleport(-18, 0);
  g.advance(0.2);
  const t = g.guide.objective();
  g.guide.on = true;
  g.guide.target = t;
  g.guide.rebuildTrail();
  const path = g.guide.path || [];
  const arches = path.some((p) => Math.abs(p.x + 9.2) < 0.2);
  g.leaveFactory();
  g.advance(0.45);
  const out = g.guide.objective();
  const toxinEl = document.getElementById('toxin');
  return { t, arches, out, toxinHidden: toxinEl.hidden };
});
ok(guideMid.t && /valve|housing|rotor|seal/i.test(guideMid.t.label || '') && guideMid.arches, `inside, the Guide aims at the next job through the archways (${JSON.stringify(guideMid.t)})`);
ok(guideMid.out && guideMid.out.label === 'Factory door' && guideMid.toxinHidden, 'outside, an open unfinished factory points at the door and hides the toxin gauge');

for (const [w, h] of [[1280, 720], [390, 844], [844, 390]]) {
  await page.setViewport({ width: w, height: h });
  const fit = await E(async () => {
    const g = window.__game.game;
    if (!g.factoryInside) { await g.enterFactory(); g.advance(0.45); }
    g.caseFile.revealed = true;
    g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
    g._toxin = 0.4;
    window.__game.interiorTeleport(16, 0);
    g.advance(0.2);
    g.paintToxin(true);
    const toxin = document.getElementById('toxin').getBoundingClientRect();
    g.openSatchel();
    g.satchel.caseFileOpen = true; g.satchel.setTab('missions');
    g.satchel.render();
    const box = document.querySelector('#satchel .case-shut');
    const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
    const row = box ? box.scrollWidth <= box.clientWidth + 2 : false;
    g.closeSatchel();
    g.setPaused(false);
    return { overflow, row, toxin: toxin.width > 40 && toxin.right <= window.innerWidth + 1 && toxin.left >= -1, hidden: document.getElementById('toxin').hidden };
  });
  ok(!fit.overflow && fit.row && fit.toxin && !fit.hidden, `the checklist and toxin gauge fit at ${w}×${h} (${JSON.stringify(fit)})`);
}

ok(problems.length === 0, 'no console errors' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : ''));
ok(external.length === 0, 'no external network requests' + (external.length ? '\n' + external.slice(0, 4).join('\n') : ''));
console.log(failed ? `${failed} check(s) FAILED` : 'factory interior checks passed');
await browser.close();
process.exit(failed ? 1 : 0);
