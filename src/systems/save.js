// =====================================================================
//  Saving progress (t238u). No login, no server: the game keeps one small save in this browser's localStorage and carries on from it
//  next time (Play simply continues). A short "code" (compressed, base64) can move the same save to another browser.
//
//  The save holds nothing personal: the world seed, where the octopus is and how it is, what it carries and has made, which
//  things were taken from the world, which babies were found, and the time of day / weather. See DESIGN.md for the schema.
//
//  Everything read back is validated and clamped, so a damaged, hand-edited or foreign save can never break the game: at worst it is ignored.
//  Versioned: every format change adds a step to MIGRATIONS (older saves are carried forward; saves from a newer game are ignored).
// =====================================================================
import { Inventory, ALL_ITEMS } from './items.js';
import { CONFIG } from '../config.js';
import { Levels } from './levels.js';
import { Journal } from './journal.js';
import { cleanMissions, FINALE_REWARD, grantStoryReward } from './missions.js';
import { WALK_BOUNDS } from '../world/bands.js';
import { SEA_CAVE_SPECS, inspectSeaCave, seaCaveLocal, seaCaveWorld, seaCaveSafe, nearestSeaSafe, seaCaveDeckAt } from '../world/seaCaveSpots.js';
import { isDecorId } from './placeables.js';
import { cleanMarket, cleanChest, cleanArmour, clampPearls } from './market.js';
import { cleanPowers, clampRangeBest } from './powers.js';
import { cleanPlotDecor } from './plotDecor.js';
import { cleanCaseFile } from './caseFile.js';
import { cleanFactoryUnlocked } from './factoryLock.js';
import { cleanFactoryInterior, emptyFactoryInterior } from './factoryInterior.js';
import { cleanFiltration, filtrationBlock } from './filtration.js';
import { cleanFinale, finaleBlock } from './finale.js';

export const SAVE_KEY = 'octo.save.v2';
export const LEGACY_KEYS = ['octo.save.v1'];          // older games kept their save here; it is carried forward on first load, then removed
export const SAVE_VERSION = 22;
const WEATHER_KINDS = ['clear', 'heatwave', 'rain', 'storm'];
const BUFFS = ['shield', 'jar', 'kelp', 'mimic', 'feast', 'tonic'];
const MAX_TRAIL = 1200;
/** optional wander-trail (flat [x, z, ...] whole metres; older saves simply have none) */
const trail = (a) => { if (!Array.isArray(a)) return []; const t = a.slice(-MAX_TRAIL * 2); const ok = t.every((n) => Number.isInteger(n) && Math.abs(n) < 1e6); return ok && t.length % 2 === 0 ? t : []; };
const MAX_IDS = 6000, MAX_CELLS = 6000, MAX_DENS = 3;

/** old formats -> the next one. Each takes a plain object at version N and returns it at N + 1. */
export const MIGRATIONS = {
  // v0 was an early prototype shape: { v:0, seed, pos:{x,z}, hp }  ->  the v1 layout
  0: (o) => ({ v: 1, seed: o.seed, octo: { x: o.pos?.x, z: o.pos?.z, heading: o.heading ?? 0, health: o.hp ?? 100, energy: o.energy ?? 100 }, run: o.run ?? 0 }),
  // v1 saves belonged to a per-seed random world. v2 has ONE fixed world, so the old map no longer exists: keep what the octopus
  // IS (satchel, effects, health, the armour and baby tally, the clock and weather) and drop everything tied to the old map
  // (position, which things were picked up, den spots, explored cells). `fresh` = "begin at a new start point in the one world".
  1: (o) => {
    const p = o.octo, okN = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e6;
    if (!p || typeof p !== 'object' || !okN(p.x) || !okN(p.z) || typeof o.seed !== 'number' || !Number.isInteger(o.seed) || o.seed < 0 || o.seed > 4294967295) throw new Error('not a v1 save');   // damaged v1 saves stay refused
    return {
    v: 2, seed: CONFIG.worldSeed, fresh: true, saved: o.saved,
    octo: { heading: o.octo?.heading, health: o.octo?.health, energy: o.octo?.energy },
    run: o.run, sea: o.sea,
    shells: { n: o.shells?.n, o: [], r: [] },
    babies: (Array.isArray(o.babies) ? o.babies : []).slice(0, 2000).map((_, i) => 'm' + i),
    inv: o.inv, fx: o.fx, dens: [], got: [], explored: [], env: o.env,
    };
  },
  // v3 (t241u) adds levels & badges. Older saves start at level 1, with what they already did counted towards the badges.
  // v4 (t250u) adds the crafted lethal venom dose (fx.lethal) and kill tallies (lv.st.kills / bigKill); older saves have neither.
  3: (o) => ({ ...o, v: 4, fx: { ...(o.fx && typeof o.fx === 'object' ? o.fx : {}), lethal: false } }),
  // v5 (t254u) adds the field journal (discovered ids) and the last satchel tab.
  4: (o) => ({ ...o, v: 5, journal: { seen: [], tab: 'bag' } }),
  // v6 adds the quiet-cave flag on the level stats (missing means not found).
  5: (o) => ({ ...o, v: 6 }),
  // v7 adds den decorations and anything the octopus is carrying home.
  6: (o) => ({ ...o, v: 7, decor: Array.isArray(o.decor) ? o.decor : [], carry: null }),
  // v8 records which rare finds have been met (lv.st.rare). Older saves simply have none; load treats a missing list as empty.
  7: (o) => ({ ...o, v: 8 }),
  // v9 records which pollen colours have been gathered (lv.st.pollen). Older saves have none.
  8: (o) => {
    const st0 = o.lv && o.lv.st && typeof o.lv.st === 'object' ? o.lv.st : {};
    const st = {
      ...st0,
      pollen: Array.isArray(st0.pollen) ? st0.pollen : [],
      homes: Array.isArray(st0.homes) ? st0.homes : [],
      pois: Array.isArray(st0.pois) ? st0.pois : [],
      maze: !!st0.maze, mazewet: !!st0.mazewet, rainbow: !!st0.rainbow, secret: !!st0.secret,
    };
    const lv = o.lv && typeof o.lv === 'object' ? { ...o.lv, st } : o.lv;
    return { ...o, v: 9, lv };
  },
  // v10: the world was rebuilt as bands from the sea (south) to the ranges (north), so the old map is gone again. Keep what the
  // octopus IS and has earned (satchel, effects, health, levels, badges, journal, shell and baby tallies, clock and weather) and
  // drop what was tied to the old map (position, picked-up spots, dens, explored cells, trail). Den decorations and anything
  // being carried go back into the satchel. `fresh` = begin by the big shell in the sea.
  9: (o) => {
    const p = o.octo, okN = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e6;
    if (!o.fresh && (!p || typeof p !== 'object' || !okN(p.x) || !okN(p.z))) throw new Error('not a v9 save');   // a damaged save stays refused
    const inv0 = o.inv && typeof o.inv === 'object' ? o.inv : {};
    const counts = { ...(inv0.counts && typeof inv0.counts === 'object' ? inv0.counts : {}) };
    const back = [...(Array.isArray(o.decor) ? o.decor.map((d) => d && d.id) : []), o.carry];
    for (const id of back) if (typeof id === 'string' && ALL_ITEMS.includes(id)) counts[id] = Math.min(999, (Number(counts[id]) || 0) + 1);
    return {
      ...o, v: 10, fresh: true,
      octo: { heading: o.octo?.heading, health: o.octo?.health, energy: o.octo?.energy },
      shells: { n: o.shells?.n, o: [], r: [] },
      babies: (Array.isArray(o.babies) ? o.babies : []).slice(0, 2000).map((_, i) => 'm' + i),
      inv: { ...inv0, counts }, dens: [], decor: [], carry: null, got: [], explored: [], trail: [],
    };
  },
  // v11 adds the biome-octopus missions (who you've met, what's active, perks and trophies). Older saves start with none.
  10: (o) => ({
    ...o, v: 11,
    missions: { met: [], states: {}, progress: {}, pinned: null, perks: [], trophies: [] },
  }),
  // v12 adds the reef market, discovered world events and the field-guide landmarks. Older saves start with none.
  11: (o) => ({
    ...o, v: 12,
    home: o.home && typeof o.home === 'object' ? o.home : { owned: [], charm: null },
    events: o.events && typeof o.events === 'object' ? o.events : { seen: [] },
    guide: o.guide && typeof o.guide === 'object' ? o.guide : { landmarks: [], photos: 0 },
  }),
  // v13 adds the verb flags, milestone firsts, the daily tide request and the tide calendar. Older saves start empty.
  12: (o) => ({
    ...o, v: 13,
    feel: o.feel && typeof o.feel === 'object' ? o.feel : { firsts: [] },
    verbs: o.verbs && typeof o.verbs === 'object' ? o.verbs : { squeeze: false, inkDecoy: false, carry: false },
    daily: o.daily && typeof o.daily === 'object' ? o.daily : { lastKey: '', request: '', done: false },
    calendar: o.calendar && typeof o.calendar === 'object' ? o.calendar : { days: [] },
  }),
  // v14 adds the pearl wallet, the home-plot chest, bought armour and which reef pearls were picked up.
  13: (o) => ({
    ...o, v: 14,
    pearls: 0,
    chest: [],
    armour: { owned: ['none'], equipped: 'none' },
    pearlGot: [],
  }),
  // v15 adds the three Coralhaven abilities (0 = locked) and the target-range best score.
  14: (o) => ({
    ...o, v: 15,
    abilities: { inkCannon: 0, bubbleCannon: 0, superBurst: 0 },
    rangeBest: 0,
  }),
  // v16 adds owned Home Plot cosmetics. Placed den pieces stay in `decor`.
  15: (o) => ({ ...o, v: 16, plotDecor: [] }),
  // v17 adds one map waypoint (or none).
  16: (o) => ({ ...o, v: 17, waypoint: null }),
  // v18 adds the Case File. Older saves gain their numbers on load, and clues already earned.
  17: (o) => ({ ...o, v: 18, caseFile: null }),
  // v19 records whether the factory door has been unlocked.
  18: (o) => ({ ...o, v: 19, factoryUnlocked: false }),
  // v20 records the factory interior: three valves, three parts, and whether the octopus was inside.
  19: (o) => {
    const next = { ...o, v: 20 };
    delete next.factoryInterior;
    next.factoryInterior = { valves: [false, false, false], parts: [false, false, false], complete: false, vesperSaid: false, inside: false };
    return next;
  },
  // v21 records the river-mouth filtration station.
  20: (o) => ({
    ...o, v: 21,
    filtration: { built: false, progress: 0, wastePackaged: false },
  }),
  // v22 records the lava-cavern finale: the waste, the celebration, and whether the octopus was inside.
  21: (o) => ({
    ...o,
    v: 22,
    finale: { wasteDisposed: false, celebrated: false, inside: false },
  }),
  2: (o) => ({ ...o, v: 3, lv: { xp: 0, b: [], st: { cells: Array.isArray(o.explored) ? o.explored.length : 0, babies: Array.isArray(o.babies) ? o.babies.length : 0, sea: !!o.sea, shells: Number(o.shells?.n) || 0 } } }),
};

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const ids = (a, re, max = MAX_IDS) => (Array.isArray(a) ? a.filter((s) => typeof s === 'string' && s.length <= 40 && re.test(s)).slice(0, max) : []);
const ID_RE = /^[A-Za-z0-9_]+$/;
const EVENT_OK = new Set(['lowtide', 'bloom', 'meteors']);
const LANDMARK_OK = new Set(['village', 'clamhall', 'arch', 'lamp', 'redrock', 'drain', 'maze']);
function cleanDecor(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const p of a) {
    if (!p || !isDecorId(p.id)) continue;
    if (![p.x, p.z, p.denx, p.denz].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6)) continue;
    out.push({ id: p.id, x: p.x, z: p.z, rot: num(p.rot, -100, 100, 0), denx: p.denx, denz: p.denz });
    if (out.length >= 24) break;
  }
  return out;
}
function cleanHome(raw) {
  const m = cleanMarket(raw);
  return { owned: m.owned, charm: m.charm };
}
function cleanEventsBlock(raw) {
  const seen = [];
  const src = raw && Array.isArray(raw.seen) ? raw.seen : [];
  for (const id of src) {
    if (typeof id === 'string' && EVENT_OK.has(id) && !seen.includes(id)) seen.push(id);
    if (seen.length >= 8) break;
  }
  return { seen };
}
function cleanGuide(raw) {
  const landmarks = [];
  const src = raw && Array.isArray(raw.landmarks) ? raw.landmarks : [];
  for (const id of src) {
    if (typeof id === 'string' && id.length <= 24 && LANDMARK_OK.has(id) && !landmarks.includes(id)) landmarks.push(id);
    if (landmarks.length >= 16) break;
  }
  return { landmarks, photos: Math.floor(num(raw && raw.photos, 0, 9999, 0)) };
}
function cleanWaypoint(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw.x, z = raw.z;
  if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const b = WALK_BOUNDS;
  const wp = {
    x: Math.min(b.east, Math.max(b.west, x)),
    z: Math.min(b.sea, Math.max(b.north, z)),
  };
  if (raw.dip === true) wp.dip = true;
  return wp;
}
function cleanEwokCaves(a) {
  const out = [];
  for (const id of ids(a, /^ewok_[we][0-3]$/, 16)) {
    if (!out.includes(id)) out.push(id);
    if (out.length >= 8) break;
  }
  return out;
}
function cleanPearlGot(a) {
  const out = [];
  for (const id of ids(a, /^pearl[0-9]{1,2}$/, 16)) {
    if (!out.includes(id)) out.push(id);
    if (out.length >= 8) break;
  }
  return out;
}
const FIRST_OK = new Set(['baby', 'shell', 'den', 'lv5', 'lv10', 'lv15', 'lv20', 'lv25', 'lv30', 'kinder']);
function cleanFeel(raw) {
  const firsts = [];
  const src = raw && Array.isArray(raw.firsts) ? raw.firsts : [];
  for (const id of src) {
    if (typeof id === 'string' && FIRST_OK.has(id) && !firsts.includes(id)) firsts.push(id);
    if (firsts.length >= 16) break;
  }
  return { firsts, intro: !!(raw && raw.intro) };
}
function cleanVerbs(raw) {
  const v = raw && typeof raw === 'object' ? raw : {};
  return { squeeze: !!v.squeeze, inkDecoy: !!v.inkDecoy, carry: !!v.carry };
}
function cleanDailyBlock(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const key = typeof d.lastKey === 'string' && d.lastKey.length <= 16 && /^[0-9-]*$/.test(d.lastKey) ? d.lastKey : '';
  const request = typeof d.request === 'string' && d.request.length <= 40 && /^[a-z0-9:-]*$/i.test(d.request) ? d.request : '';
  return { lastKey: key, request, done: !!d.done };
}
function cleanCalendar(raw) {
  const days = [];
  const src = raw && Array.isArray(raw.days) ? raw.days : [];
  for (const day of src) {
    if (!day || typeof day !== 'object') continue;
    const key = typeof day.key === 'string' && /^[0-9-]{8,12}$/.test(day.key) ? day.key : '';
    if (!key || days.some((x) => x.key === key)) continue;
    const marks = [];
    const ms = Array.isArray(day.marks) ? day.marks : [];
    for (const m of ms) {
      if (typeof m === 'string' && m.length <= 12 && /^[a-z]+$/.test(m) && !marks.includes(m)) marks.push(m);
      if (marks.length >= 6) break;
    }
    days.push({ key, marks });
    if (days.length >= 7) break;
  }
  return { days };
}

/** carry an old save forward to `target`; null if it is from the future / unreadable. `table` lets tests plug in their own steps. */
export function migrate(o, target = SAVE_VERSION, table = MIGRATIONS) {
  if (!o || typeof o !== 'object' || !Number.isInteger(o.v) || o.v < 0 || o.v > target) return null;
  let cur = o;
  while (cur.v < target) {
    const step = table[cur.v];
    if (typeof step !== 'function') return null;
    let nx; try { nx = step(cur); } catch { return null; }
    if (!nx || nx.v !== cur.v + 1) return null;
    cur = nx;
  }
  return cur;
}

/** check + clamp a save of the current version; returns a clean copy or null */
export function validateSave(o) {
  if (!o || typeof o !== 'object' || o.v !== SAVE_VERSION) return null;
  const seed = o.seed;
  if (typeof seed !== 'number' || !Number.isFinite(seed) || seed < 0 || seed > 4294967295 || Math.floor(seed) !== seed) return null;
  const p = o.octo || {};
  const fresh = !!o.fresh;                                  // migrated from an older world: no position, begin at a new start
  if (!fresh && (typeof p.x !== 'number' || typeof p.z !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.z) || Math.abs(p.x) > 1e6 || Math.abs(p.z) > 1e6)) return null;
  const e = o.env || {};
  const fx = o.fx || {}, buff = {};
  for (const k of BUFFS) buff[k] = num(fx.buff?.[k], 0, 600, 0);
  const dens = Array.isArray(o.dens) ? o.dens.filter((d) => d && Number.isFinite(d.x) && Number.isFinite(d.z) && Math.abs(d.x) < 1e6 && Math.abs(d.z) < 1e6).slice(-MAX_DENS).map((d) => ({ x: d.x, z: d.z })) : [];
  const sh = o.shells || {};
  const inv = new Inventory().load(o.inv).toJSON();
  const cells = Array.isArray(o.explored) ? o.explored.filter((n) => Number.isInteger(n) && n >= 0 && n < 1e9).slice(0, MAX_CELLS) : [];
  const factoryUnlocked = cleanFactoryUnlocked(o.factoryUnlocked, cleanCaseFile(o.caseFile, seed, cleanMissions(o.missions)));
  const factoryInterior = cleanFactoryInterior(o.factoryInterior, factoryUnlocked);
  const filtration = cleanFiltration(o.filtration, factoryInterior.complete);
  const filtrationSave = { built: filtration.built, progress: filtration.progress, wastePackaged: filtration.wastePackaged };
  const finale = finaleBlock(o.finale, filtrationSave.wastePackaged);
  const missions = cleanMissions(o.missions);
  // Earlier saves already keep 'Reef Hero' in the trophies list; restore it if a finished story lacks it.
  if (finale.celebrated) grantStoryReward(missions, FINALE_REWARD);
  return {
    v: SAVE_VERSION, seed, fresh, saved: num(o.saved, 0, 4e12, 0),
    octo: { x: fresh ? null : p.x, z: fresh ? null : p.z, heading: num(p.heading, -1000, 1000, 0), health: num(p.health, 1, 100, 100), energy: num(p.energy, 0, 100, 100) },
    run: num(o.run, 0, 1e9, 0),
    sea: !!o.sea,
    shells: { n: Math.floor(num(sh.n, 0, 100000, 0)), o: (Array.isArray(sh.o) ? sh.o.filter((n) => Number.isInteger(n) && n >= 0 && n < 100000).slice(0, MAX_IDS) : []), r: ids(sh.r, ID_RE) },
    babies: ids(o.babies, ID_RE, 2000),
    inv,
    fx: { buff, ink: Math.floor(num(fx.ink, 0, 20, 0)), venom: !!fx.venom, lethal: !!fx.lethal },
    dens,
    decor: cleanDecor(o.decor),
    carry: (typeof o.carry === 'string' && isDecorId(o.carry)) ? o.carry : null,
    got: ids(o.got, ID_RE),
    explored: cells,
    ...(Array.isArray(o.trail) ? { trail: trail(o.trail) } : {}),      // optional (older saves have none)
    env: { t: num(e.t, 0, 1, 0.35), abs: num(e.abs, 0, 1e9, 0), kind: WEATHER_KINDS.includes(e.kind) ? e.kind : 'clear', target: WEATHER_KINDS.includes(e.target) ? e.target : 'clear', timer: num(e.timer, 0, 1e6, 60), heat: num(e.heat, 0, 1, 0), rain: num(e.rain, 0, 1, 0), dark: num(e.dark, 0, 1, 0) },
    lv: new Levels().load(o.lv).toJSON(),
    journal: new Journal().load(o.journal).toJSON(),
    missions,
    home: cleanHome(o.home),
    events: cleanEventsBlock(o.events),
    guide: cleanGuide(o.guide),
    feel: cleanFeel(o.feel),
    verbs: cleanVerbs(o.verbs),
    daily: cleanDailyBlock(o.daily),
    calendar: cleanCalendar(o.calendar),
    pearls: clampPearls(o.pearls),
    chest: cleanChest(o.chest),
    armour: cleanArmour(o.armour),
    pearlGot: cleanPearlGot(o.pearlGot),
    ...(Array.isArray(o.ewokCaves) ? { ewokCaves: cleanEwokCaves(o.ewokCaves) } : {}),
    ...(Array.isArray(o.seaCaves) ? { seaCaves: cleanEwokCaves(o.seaCaves) } : {}),
    abilities: cleanPowers(o.abilities),
    rangeBest: clampRangeBest(o.rangeBest),
    plotDecor: cleanPlotDecor(o.plotDecor),
    waypoint: cleanWaypoint(o.waypoint),
    caseFile: cleanCaseFile(o.caseFile, seed, cleanMissions(o.missions)),
    factoryUnlocked,
    factoryInterior,
    filtration: filtrationSave,
    finale,
  };
}
/** parse -> migrate -> validate (null when anything is wrong) */
export function readSaveText(text) {
  let o; try { o = JSON.parse(text); } catch { return null; }
  return validateSave(migrate(o));
}

// ---------------------------------------------------------------- reading the live game
const cellKey = (x, z) => (Math.floor(x / 100) + 5000) * 10000 + (Math.floor(z / 100) + 5000);
export const exploreCell = cellKey;
export const unpackCell = (n) => ({ ix: Math.floor(n / 10000) - 5000, iz: (n % 10000) - 5000 });
export function snapshot(game) {
  const o = game.octopus, w = game.world, env = game.env, inv = game.inv;
  const indoors = game.places?.indoor && game.places.outdoor;
  const inFactory = !!(game.factoryInside && game._factoryOutdoor);
  const inLava = !!(game.lavaInside && game._lavaOutdoor);
  const px = indoors ? game.places.outdoor.x : inFactory ? game._factoryOutdoor.x : inLava ? game._lavaOutdoor.x : o.x;
  const pz = indoors ? game.places.outdoor.z : inFactory ? game._factoryOutdoor.z : inLava ? game._lavaOutdoor.z : o.z;
  const heading = inFactory ? game._factoryOutdoor.heading : inLava ? (game._lavaOutdoor.heading ?? 0) : o.heading;
  const interior = cleanFactoryInterior({ ...(game.factoryInterior || emptyFactoryInterior()), inside: !!game.factoryInside }, game.factoryUnlocked === true);
  const filtration = filtrationBlock(game.filtration, interior.complete);
  const got = []; for (const g of game.gather.collected) got.push(g);
  const shellO = [], shellR = [];
  w.shells.forEach((s, i) => { if (!s.got) return; if (s.reg) { if (s.id) shellR.push(s.id); } else shellO.push(i); });
  for (const r of w.regions.list) for (const s of r.shells) if (s.got && s.id && !shellR.includes(s.id)) shellR.push(s.id);
  const buff = {}; for (const k of BUFFS) buff[k] = +o.buff[k].toFixed(1);
  return {
    v: SAVE_VERSION, seed: w.seed, saved: Date.now(),
    octo: { x: +px.toFixed(2), z: +pz.toFixed(2), heading: +heading.toFixed(3), health: +o.health.toFixed(1), energy: +o.energy.toFixed(1) },
    run: +game.runTime.toFixed(1), sea: !!game.progress.seaReached,
    shells: { n: game.progress.shells, o: shellO, r: shellR },
    babies: [...game.progress.rescued].map(String),
    inv: inv.toJSON(),
    fx: { buff, ink: o.inkCharges, venom: o.venomReady, lethal: !!o.lethalDose },
    dens: game.abilities.denList(),
    decor: game.decor?.toJSON() || [],
    carry: game.decor?.carry || null,
    got, explored: [...game.explored].slice(-MAX_CELLS), trail: (game.trail || []).slice(-MAX_TRAIL * 2),
    lv: game.levels.toJSON(),
    journal: game.journal.toJSON(),
    missions: cleanMissions(game.missions),
    home: cleanHome(game.stalls),
    events: cleanEventsBlock(game.eventLog),
    guide: cleanGuide(game.guideState),
    feel: cleanFeel(game.feelState),
    verbs: cleanVerbs(game.verbsState),
    daily: cleanDailyBlock(game.dailyRequest),
    calendar: cleanCalendar(game.calendarState),
    pearls: clampPearls(game.pearls),
    chest: cleanChest(game.chest),
    armour: cleanArmour(game.armour),
    pearlGot: cleanPearlGot(game.pearlGot),
    ewokCaves: cleanEwokCaves(game.ewokCaves?.toJSON()),
    seaCaves: cleanEwokCaves(game.seaCaves?.toJSON()),
    abilities: cleanPowers(game.powers),
    rangeBest: clampRangeBest(game.rangeBest),
    plotDecor: cleanPlotDecor(game.plotDecor),
    waypoint: cleanWaypoint(game.waypoint),
    caseFile: cleanCaseFile(game.caseFile, w.seed, game.missions),
    factoryUnlocked: cleanFactoryUnlocked(game.factoryUnlocked === true, game.caseFile),
    factoryInterior: interior,
    filtration,
    finale: finaleBlock({ ...(game.finale || {}), inside: !!game.lavaInside }, filtration.wastePackaged),
    env: { t: +env.t.toFixed(4), abs: +env.abs.toFixed(1), kind: env.kind, target: env.target, timer: +env.timer.toFixed(1), heat: +env.heat.toFixed(3), rain: +env.rain.toFixed(3), dark: +env.dark.toFixed(3) },
  };
}

/** put a (validated) save into a game whose world was just built from save.seed */
export function applySave(game, s) {
  const o = game.octopus, w = game.world;
  if (!s.fresh) {
    o.x = s.octo.x; o.z = s.octo.z;
    if (w.banded) { const c = w.resolve(o.x, o.z, 0.3); if (c.x !== o.x || c.z !== o.z) { o.x = c.x; o.z = c.z; } }
    const seen = inspectSeaCave(SEA_CAVE_SPECS, o.x, o.z);
    if (seen && !seen.inApproach) {
      const loc = seaCaveLocal(seen.cave, o.x, o.z);
      if (!seaCaveSafe(loc.lx, loc.lz, 0.3)) {
        const safe = nearestSeaSafe(loc.lx, loc.lz, 0.3);
        const back = seaCaveWorld(seen.cave, safe.lx, safe.lz);
        o.x = back.x; o.z = back.z;
      }
      const deck = seaCaveDeckAt(SEA_CAVE_SPECS, o.x, o.z, (x, z) => w.heightAt(x, z));
      o.y = deck != null ? deck : w.heightAt(o.x, o.z);
    } else o.y = w.heightAt(o.x, o.z);
    o.heading = s.octo.heading; game.input.yaw = s.octo.heading + Math.PI;
  }
  o.health = s.octo.health; o.energy = s.octo.energy;
  game.runTime = s.run;
  game.progress.shells = s.shells.n; game.progress.rescued = new Set(s.babies); game.progress.seaReached = s.sea;
  o.armor = game.progress.armor;
  game.stalls = cleanMarket(s.home);
  game.eventLog = cleanEventsBlock(s.events);
  game.guideState = cleanGuide(s.guide);
  game.feelState = cleanFeel(s.feel);
  game.verbsState = cleanVerbs(s.verbs);
  game.dailyRequest = cleanDailyBlock(s.daily);
  game.calendarState = cleanCalendar(s.calendar);
  game.pearls = s.pearls;
  game.chest = s.chest;
  game.armour = s.armour;
  game.pearlGot = s.pearlGot.slice();
  game.ewokCaves?.loadOpened?.(s.ewokCaves || []);
  game.seaCaves?.loadClaimed?.(s.seaCaves || []);
  if (game.stalls && Array.isArray(s.seaCaves)) {
    const own = game.stalls.owned;
    if (s.seaCaves.includes('sea_west') && !own.includes('grotto_crystal')) own.push('grotto_crystal');
    if (s.seaCaves.includes('sea_east') && !own.includes('crystal_charm')) own.push('crystal_charm');
  }
  game.powers = s.abilities;
  game.rangeBest = s.rangeBest;
  game.plotDecor = s.plotDecor;
  game.waypoint = s.waypoint || null;
  game._stepSeen = null;
  game.village?.syncPlotOwned?.(s.plotDecor);
  game.powerCool = { inkCannon: 0, bubbleCannon: 0, superBurst: 0 };
  game.rangeOn = false;
  game.rangeLeft = 0;
  game.rangeScore = 0;
  game.shots = [];
  game.village?.setPearlGot?.(s.pearlGot);
  game.syncShopArmour?.();
  if (game.octopus) game.octopus.polish = game.stalls.polish ? 0.08 : 0;
  game.collect.restore(s.shells.o, s.shells.r, s.babies);
  game.inv.load(s.inv);
  for (const k of BUFFS) o.buff[k] = s.fx.buff[k];
  o.inkCharges = s.fx.ink; o.venomReady = s.fx.venom; o.lethalDose = !!s.fx.lethal;
  o.kelpF = o.buff.kelp > 0 ? 1 : 0; o.mimicF = o.buff.mimic > 0 ? 1 : 0; o.feastF = o.buff.feast > 0 ? 1 : 0; o.jarF = o.buff.jar > 0 ? 1 : 0;
  for (const d of s.dens) game.abilities.addDen(d.x, d.z, false);
  game.decor?.load(s.decor);
  if (s.carry && isDecorId(s.carry)) { game.decor.carry = s.carry; game.decor.syncCarryMesh(); }
  game.gather.markCollected(s.got);
  game.explored = new Set(s.explored); game.trail = (s.trail || []).slice();
  game.levels.load(s.lv); game.levels.check(); game.levels.drain();      // badges already deserved are granted quietly
  game.journal.load(s.journal); game.journal.syncItems(game.inv);
  game.missions = cleanMissions(s.missions);
  game.caseFile = cleanCaseFile(s.caseFile, s.seed, game.missions);
  game.factoryUnlocked = cleanFactoryUnlocked(s.factoryUnlocked, game.caseFile);
  game.factoryInterior = cleanFactoryInterior(s.factoryInterior, game.factoryUnlocked);
  game.filtration = cleanFiltration(s.filtration, game.factoryInterior.complete);
  game.finale = cleanFinale(s.finale, game.filtration.wastePackaged);
  if (game.finale.celebrated) grantStoryReward(game.missions, FINALE_REWARD);
  if (game.factoryInterior.inside && game.factoryUnlocked) game._pendingFactoryEnter = true;
  if (game.finale.inside) game._pendingLavaEnter = true;
  if (s.babies?.length) game.journal.seeHow('baby');
  const e = game.env, E = s.env;
  e.t = E.t; e.abs = E.abs; e.kind = E.kind; e.target = E.target; e.timer = E.timer; e.heat = E.heat; e.rain = E.rain; e.dark = E.dark;
  e.apply();
  game.view.flushAround(o.x, o.z, 170);
  game.camInit = false;
}

// ---------------------------------------------------------------- browser storage (never throws)
const isFuture = (text) => { try { const o = JSON.parse(text); return Number.isInteger(o?.v) && o.v > SAVE_VERSION; } catch { return false; } };
/** a save from an older game (kept under an older key): carry it forward, store it under the current key, forget the old one. Never throws. */
function loadLegacy(storage) {
  for (const k of LEGACY_KEYS) {
    let text; try { text = storage.getItem(k); } catch { return null; }
    if (!text) continue;
    const s = readSaveText(text);
    if (s) { if (writeSave(s, storage)) { try { storage.removeItem(k); } catch { /* ignore */ } } return s; }
    if (!isFuture(text)) { try { storage.removeItem(k); } catch { /* ignore */ } }
  }
  return null;
}
export function loadSave(storage = globalThis.localStorage) {
  let text; try { text = storage?.getItem(SAVE_KEY); } catch { return null; }
  if (!text) return loadLegacy(storage);
  const s = readSaveText(text);
  if (!s && !isFuture(text)) { try { storage.removeItem(SAVE_KEY); } catch { /* ignore */ } }      // damaged: forget it rather than trip on it every time (a newer game's save is left alone)
  return s;
}
export function writeSave(s, storage = globalThis.localStorage) { try { storage.setItem(SAVE_KEY, JSON.stringify(s)); return true; } catch { return false; } }
export function clearSave(storage = globalThis.localStorage) { try { storage?.removeItem(SAVE_KEY); } catch { /* ignore */ } }

// ---------------------------------------------------------------- transfer code
//  OCTO1-<8 hex check>-<base64url of deflate-raw(JSON)>      (OCTO0-... = same but not compressed, where the browser can't compress)
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const fnv = (bytes) => { let h = 0x811c9dc5; for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
async function pipe(bytes, stream) {
  const rs = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(rs).arrayBuffer());
}
export async function encodeCode(save) {
  const raw = new TextEncoder().encode(JSON.stringify(save));
  let body, tag = 'OCTO1';
  try { body = await pipe(raw, new CompressionStream('deflate-raw')); } catch { body = raw; tag = 'OCTO0'; }
  return `${tag}-${fnv(raw)}-${b64(body)}`;
}
/** returns a clean save or null (wrong shape, damaged, tampered, from a newer game ...) */
export async function decodeCode(code) {
  try {
    const m = /^(OCTO[01])-([0-9a-f]{8})-([A-Za-z0-9_-]+)$/.exec(String(code).trim());
    if (!m || m[3].length > 200000) return null;
    let body = unb64(m[3]);
    const raw = m[1] === 'OCTO1' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
    if (raw.length > 2e6 || fnv(raw) !== m[2]) return null;
    return readSaveText(new TextDecoder().decode(raw));
  } catch { return null; }
}
