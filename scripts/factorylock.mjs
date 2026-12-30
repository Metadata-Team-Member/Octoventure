// Factory lock tests (headless Chrome). Run after `npm run build`.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const external = [];
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
await page.goto(pathToFileURL(resolve('play/index.html')).href + '?seed=45', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3, { timeout: 240000 });
await page.click('#play');
const E = (f, ...a) => page.evaluate(f, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = async (n) => { const f0 = await E(() => window.__game.frame); await page.waitForFunction((t) => window.__game.frame >= t, { timeout: 60000 }, f0 + n); };
await E(() => { const G = window.__game; G.clearPredators(); G.freezeTime(true); G.setTime(0.45); G.setWeather('clear'); G.game.world.rain.length = 0; G.game.setPaused(false); if (G.game.seaBeat) G.game.seaBeat.t = -1; });

const spot = await E(() => {
  const g = window.__game.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  window.__game.teleport(f.x + 3, f.z + 9.2);
  g.octopus.y = f.y;
  g.advance(0.2);
  const body = g.view.factory?.group?.getObjectByName('factory_body');
  const old = !g.view.usedFactoryModel;
  return { used: !!g.view.usedFactoryModel, body: !!body, old, x: g.octopus.x, z: g.octopus.z, smoke: g.world.smoke.length };
});
ok(spot.used && spot.body && !spot.old && spot.smoke === 2, `the new factory replaces the old mesh (${JSON.stringify(spot)})`);

const before = await E(() => {
  const g = window.__game.game;
  g.caseFile.revealed = false;
  const hint = document.getElementById('talk-hint').textContent;
  return { hint, revealed: g.caseFile.revealed };
});
await page.keyboard.press('KeyE');
await page.waitForFunction(() => {
  const g = window.__game.game;
  if (g.seaBeat) g.seaBeat.t = -1;
  const host = document.getElementById('play-hud');
  const queued = (g.playHud?.toasts || []).some((t) => String(t.text).includes('Locked tight'));
  const shown = ((host && host.shadowRoot && host.shadowRoot.textContent) || '').includes('Locked tight');
  const open = !document.getElementById('factory-lock').hidden;
  return queued || shown || open;
}, { timeout: 4000 }).catch(() => {});
const noticed = await E(() => {
  const g = window.__game.game;
  const host = document.getElementById('play-hud');
  const queued = (g.playHud?.toasts || []).map((t) => t.text).join('|');
  const shown = (host && host.shadowRoot ? host.shadowRoot.textContent : '');
  return {
    open: !document.getElementById('factory-lock').hidden,
    text: (queued + shown).includes('Locked tight'),
  };
});
ok(/Factory door/.test(before.hint) && noticed.text && !noticed.open, `before the reveal, E shows a friendly notice and no dialog ${JSON.stringify({ before, noticed })}`);

await E(() => {
  const g = window.__game.game;
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
});
await frames(2);
const hint2 = await E(() => document.getElementById('talk-hint').textContent);
ok(/Factory lock/.test(hint2), 'after the reveal the hint offers the factory lock');
await page.keyboard.press('KeyE');
await frames(3);
const opened = await E(() => {
  const root = document.getElementById('factory-lock');
  const names = [...root.querySelectorAll('.fl-name')].map((n) => n.textContent).join(',');
  const labels = [...root.querySelectorAll('.fl-wheel')].map((n) => n.getAttribute('aria-label')).join('|');
  return { open: !root.hidden, title: root.querySelector('h2').textContent, names, labels, role: root.querySelector('.fl-dialog').getAttribute('role') };
});
ok(opened.open && opened.title === 'Factory lock' && opened.names === 'Circle,Triangle,Square,Star,Diamond,Hexagon' && /Circle wheel, currently 0/.test(opened.labels) && opened.role === 'dialog', 'E opens six wheels in panel order');
await page.keyboard.press('Escape');
await frames(2);

await E(() => window.__game.mockPad({ axes: [0, 0, 0, 0], buttons: [] }));
await frames(2);
const r3 = async (down) => E((d) => { const btn = new Array(17).fill(false); for (const i of d) btn[i] = true; window.__game.mockPad({ axes: [0, 0, 0, 0], buttons: btn }); }, down);
await r3([11]);
await frames(3);
const byPad = await E(() => !document.getElementById('factory-lock').hidden);
await r3([]);
await frames(2);
ok(byPad, 'R3 opens the factory lock');
await page.keyboard.press('Escape');
await frames(2);
await E(() => window.__game.mockPad(null));

await page.keyboard.press('KeyE');
await frames(2);
const x0 = await E(() => ({ x: window.__game.game.octopus.x, z: window.__game.game.octopus.z, shots: window.__game.game.shots.length, photo: !!window.__game.game.photo?.on }));
await page.keyboard.down('KeyW');
await page.keyboard.press('KeyJ');
await page.keyboard.press('KeyP');
await frames(4);
await page.keyboard.up('KeyW');
const held = await E(() => ({ x: window.__game.game.octopus.x, z: window.__game.game.octopus.z, shots: window.__game.game.shots.length, photo: !!window.__game.game.photo?.on, open: !document.getElementById('factory-lock').hidden }));
ok(held.open && Math.hypot(held.x - x0.x, held.z - x0.z) < 0.05 && held.shots === x0.shots && !held.photo, 'keys while the lock is open do not move, fire or photograph');
await E(() => {
  const g = window.__game.game;
  g.factoryWheels = [0, 0, 0, 0, 0, 0];
  g.factoryLockUi.sel = 0;
  g.factoryLockUi.paint();
  g.syncFactoryWheels(true);
});
await page.keyboard.press('ArrowUp');
await frames(4);
const wheel = await E(() => {
  const g = window.__game.game;
  const mesh = g.view.factory.group.getObjectByName('lock_wheel_0');
  return { digit: g.factoryWheels[0], rot: mesh.rotation.x };
});
ok(wheel.digit === 1 && wheel.rot < -0.2, `arrow up turns the first wheel and the 3D wheel (${JSON.stringify(wheel)})`);

await page.keyboard.press('KeyS');
await frames(4);
const back = await E(() => window.__game.game.factoryWheels[0]);
ok(back === 0, 'S turns the wheel back down');

const upBtn = await page.$('#factory-lock .fl-wheel .fl-up');
await upBtn.click();
await frames(3);
const clicked = await E(() => window.__game.game.factoryWheels[0]);
ok(clicked === 1, 'a mouse click turns a wheel');
await page.keyboard.press('ArrowDown');
await frames(3);

const box = await upBtn.boundingBox();
if (box) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
await frames(3);
const tapped = await E(() => window.__game.game.factoryWheels[0]);
ok(tapped === 1, 'a touch tap turns a wheel');
await page.keyboard.press('ArrowDown');
await frames(2);

await E(() => window.__game.mockPad({ axes: [0, 0, 0, 0], buttons: [] }));
await frames(1);
await E(() => { const btn = new Array(17).fill(false); btn[12] = true; window.__game.mockPad({ axes: [0, -0.9, 0, 0], buttons: btn }); });
await frames(3);
const padTurn = await E(() => window.__game.game.factoryWheels[0]);
await E(() => window.__game.mockPad(null));
ok(padTurn === 1, `the gamepad turns a wheel up (${padTurn})`);

await page.click('#factory-lock .fl-case');
await frames(4);
const sat = await E(() => ({
  open: window.__game.satchelOpen,
  tab: window.__game.game.satchel.tab,
  lock: document.getElementById('factory-lock').hidden,
}));
ok(sat.open && sat.tab === 'missions' && sat.lock, 'Case File opens the Satchel on Missions');
await page.keyboard.press('Escape');
await frames(3);
await E(() => window.__game.game.setPaused(false));

await E(() => {
  const g = window.__game.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  window.__game.teleport(f.x + 3, f.z + 9.2);
  g.octopus.y = f.y;
});
await frames(2);
await page.keyboard.press('KeyE');
await frames(2);
const health = await E(() => window.__game.game.octopus.health);
const beforeSave = await E(() => localStorage.getItem('octo.save.v2'));
await page.keyboard.press('Enter');
await frames(3);
const wrong = await E(() => ({
  status: document.querySelector('#factory-lock .fl-status')?.textContent || '',
  health: window.__game.game.octopus.health,
  open: window.__game.game.factoryUnlocked,
  dialog: !document.getElementById('factory-lock').hidden,
  wheels: window.__game.game.factoryWheels.slice(),
  paused: window.__game.game.paused,
}));
ok(/Not quite/.test(wrong.status) && Math.abs(wrong.health - health) < 1 && wrong.open === false, `a wrong code is friendly and changes nothing ${JSON.stringify({ wrong, health })}`);
await page.waitForFunction(() => !window.__game.game._lockWobble, { timeout: 2000 });

const answer = [3, 4, 8, 1, 2, 7];
await E((vals) => {
  const g = window.__game.game;
  g.saveEnabled = true;
  g.factoryWheels = vals.slice();
  g.factoryLockUi.paint();
  g.syncFactoryWheels(true);
}, answer);
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.game.factoryUnlocked === true, { timeout: 5000 });
await sleep(400);
await E(() => window.__game.advance(2));
const unlocked = await E(() => {
  const g = window.__game.game;
  const raw = JSON.parse(localStorage.getItem('octo.save.v2') || 'null');
  const door = g.view.factory.group.getObjectByName('lock_door');
  const host = document.getElementById('play-hud');
  const shown = (host && host.shadowRoot ? host.shadowRoot.textContent : '') + document.body.innerText;
  const toast = shown.includes('Factory door unlocked');
  return { open: g.factoryUnlocked, saved: raw && raw.factoryUnlocked === true, yaw: door.rotation.y, toast, dialog: document.getElementById('factory-lock').hidden };
});
ok(unlocked.open && unlocked.saved && unlocked.toast && unlocked.dialog && unlocked.yaw < -1.2, `the right code unlocks, saves, toasts once and swings the door (${JSON.stringify(unlocked)})`);

// ?seed= never reads a save, so the reload uses the ordinary address. The saved world is still seed 45.
await page.goto(pathToFileURL(resolve('play/index.html')).href, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.frame > 3, { timeout: 240000 });
const re = await E(() => {
  const g = window.__game.game;
  const door = g.view?.factory?.group?.getObjectByName('lock_door');
  const host = document.getElementById('play-hud');
  const shown = (host && host.shadowRoot ? host.shadowRoot.textContent : '') + document.body.innerText;
  return { open: g.factoryUnlocked, yaw: door ? door.rotation.y : 0, toast: shown.includes('Factory door unlocked') };
});
ok(re.open && re.yaw < -1.2 && !re.toast, 'reloading keeps the door open without another toast');
await page.click('#play');
await E(() => { const G = window.__game; G.freezeTime(true); G.clearPredators(); G.game.setPaused(false); });
await frames(2);

const doorMsg = await E(() => {
  const g = window.__game.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  window.__game.teleport(f.x + 3, f.z + 14);
  g.octopus.y = f.y;
  g.octopus.heading = Math.PI;
  for (let i = 0; i < 50; i++) {
    g.octopus.speed = 16;
    g.octopus.heading = Math.PI;
    g.update(0.05);
  }
  const lz = g.octopus.z - f.z;
  window.__game.teleport(f.x + 3, f.z + 7.6);
  g.octopus.y = f.y;
  const wasOpen = g.factoryUnlocked;
  g.factoryUnlocked = false;
  g._doorMsgAt = -100;
  g.noteDoorwayWalk();
  g.factoryUnlocked = wasOpen;
  g.playHud?.update(0.05);
  const host = document.getElementById('play-hud');
  const shown = (host && host.shadowRoot ? host.shadowRoot.textContent : '') + document.body.innerText;
  const text = shown.includes('dark doorway');
  return { lz, text };
});
ok(doorMsg.lz > 6.2 && doorMsg.text, `the doorway speaks and the building stays solid (${JSON.stringify(doorMsg)})`);

const guide = await E(() => {
  const g = window.__game.game;
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  g.caseFile.revealed = false;
  g.factoryUnlocked = false;
  const pre = g.guide.objective();
  g.caseFile.revealed = true;
  g.caseFile.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  g.factoryUnlocked = false;
  const mid = g.guide.objective();
  g.waypoint = { x: 12, z: -4, dip: false };
  const way = g.guide.objective();
  g.waypoint = null;
  g.factoryUnlocked = true;
  const after = g.guide.objective();
  const doorish = mid && Math.abs(mid.x - (f.x + 3)) < 0.2 && Math.abs(mid.z - (f.z + 9)) < 0.2 && mid.label === 'Factory door';
  const preDoor = pre && Math.abs(pre.x - (f.x + 3)) < 0.2 && Math.abs(pre.z - (f.z + 9)) < 0.2;
  const afterDoor = after && Math.abs(after.x - (f.x + 3)) < 0.2 && Math.abs(after.z - (f.z + 9)) < 0.2;
  return { preDoor, doorish, way: way && way.x === 12, afterDoor };
});
ok(!guide.preDoor && guide.doorish && guide.way && guide.afterDoor, `the Guide points at the door after the reveal, and still after the unlock until the factory is shut down (${JSON.stringify(guide)})`);

await E(() => {
  const g = window.__game.game;
  g.factoryUnlocked = false;
  g.factoryWheels = [0, 0, 0, 0, 0, 0];
  const f = g.world.landmarks.find((l) => l.kind === 'factory');
  window.__game.teleport(f.x + 3, f.z + 9.2);
  g.octopus.y = f.y;
});
for (const [w, h] of [[1280, 720], [390, 844], [360, 640], [844, 390]]) {
  await page.setViewport({ width: w, height: h });
  await frames(2);
  await page.keyboard.press('KeyE');
  await frames(2);
  const fit = await E(() => {
    const root = document.getElementById('factory-lock');
    const dialog = root.querySelector('.fl-dialog');
    const tryB = root.querySelector('.fl-try').getBoundingClientRect();
    const closeB = root.querySelector('.fl-close').getBoundingClientRect();
    const reach = (r) => r.width >= 36 && r.height >= 36 && r.bottom <= window.innerHeight + 2 && r.top >= -2;
    dialog.scrollTop = dialog.scrollHeight;
    const try2 = root.querySelector('.fl-try').getBoundingClientRect();
    const close2 = root.querySelector('.fl-close').getBoundingClientRect();
    return {
      hidden: root.hidden,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      dialog: dialog.scrollWidth <= dialog.clientWidth + 2,
      reach: (reach(tryB) && reach(closeB)) || (reach(try2) && reach(close2)),
    };
  });
  ok(!fit.hidden && !fit.overflow && fit.dialog && fit.reach, `the lock fits at ${w}×${h} (${JSON.stringify(fit)})`);
  await page.keyboard.press('Escape');
  await frames(1);
}

ok(problems.length === 0, 'no console errors' + (problems.length ? '\n' + problems.slice(0, 6).join('\n') : ''));
ok(external.length === 0, 'no external network requests' + (external.length ? '\n' + external.slice(0, 4).join('\n') : ''));
console.log(failed ? `${failed} check(s) FAILED` : 'factory lock checks passed');
await browser.close();
process.exit(failed ? 1 : 0);
