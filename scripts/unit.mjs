// Fast, headless sanity checks of the world generator (no browser needed).
import assert from 'node:assert/strict';
import { WorldData } from '../src/world/worldData.js';
import { BIOMES, NB, COAST_KINDS } from '../src/world/biomes.js';
import { PROP_GEO } from '../src/world/props.js';
import { CONFIG, TERRAIN } from '../src/config.js';
import { dailySeed, perthDate } from '../src/util/daily.js';
import { Progress } from '../src/systems/progress.js';
import { PARTS, treeGeometries } from '../src/world/models.js';
import { treeConnectivity } from '../src/world/treeCheck.js';
import { waterDisc } from '../src/world/placement.js';
import { BANDS, EDGE, WALK_BOUNDS } from '../src/world/bands.js';
import { existsSync, readFileSync } from 'node:fs';
import { Inventory, RECIPES, RAW, MADE, ALL_ITEMS, FX, USABLE, LORE, loreOf, POLLEN, pollenOf } from '../src/systems/items.js';
import { GATHER_COUNT, GATHER_KINDS, HABITAT, BIOME_MATERIALS } from '../src/world/gather.js';
import { mulberry32, frameDt, angleDiff } from '../src/util/rng.js';
import { separate, minGap } from '../src/util/separate.js';
import { ICON_IDS, icon } from '../src/ui/icons.js';
import { Levels, BADGES, xpForLevel, levelOf, perks, XP } from '../src/systems/levels.js';
import { Journal, ENTRIES, TABS, RARE, ENTRY_IDS } from '../src/systems/journal.js';
import { inkDeter, inkUnder, cloudCovers, INK_NEAR, INK_AQUA_NEAR, INK_BLIND, INK_AQUA_BLIND, INK_BIRD_RANGE, AQUA, FLYERS } from '../src/systems/ink.js';
import { Music, ROOT, MOOD } from '../src/systems/music.js';
import { SAVE_VERSION, SAVE_KEY, LEGACY_KEYS, validateSave, migrate, readSaveText, encodeCode, decodeCode, loadSave, writeSave, clearSave, MIGRATIONS, exploreCell, unpackCell } from '../src/systems/save.js';
import { CLUES, makeNumbers, emptyCaseFile, cleanCaseFile, syncClues, earnedClues, hasAllClues, orderedCode, CODE_ORDER } from '../src/systems/caseFile.js';
import * as THREE from 'three';
import { seat, instanceSpec, geoHeight, probesOf } from '../src/world/placement.js';
import { buildGeoLib } from '../src/world/geoLib.js';
import { beetleTemplate } from '../src/world/beetleModel.js';
import { crabTemplate } from '../src/world/crabModel.js';
import { octopusTemplate, OCTO_HEX } from '../src/world/octopusModel.js';
import { Predator, humanCanStep, HUMAN_WADE } from '../src/entities/predators.js';
import { flapInsideLocal, flapOutside, flapAllows, FLAP_STEP, FLAP_COOL } from '../src/systems/places.js';
import { planRooms, planTower, towerFloor, nextPetIdle, ROOM_KINDS } from '../src/world/places.js';
import { coralhavenPiece, CORALHAVEN_TINT } from '../src/world/coralhavenModel.js';
import { REEF_SPECIES_NAMES, REEF_CLUSTER_NAME, reefPiece, reefReady } from '../src/world/reefSpeciesModel.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const WORLD = CONFIG.worldSeed;
const SEEDS = [WORLD, 1, 7, 42, 1234, 2026, 555];            // the one world, plus a few debug seeds (the generator must stay sound for any seed)
const worlds = {};
const t0 = performance.now();

for (const seed of SEEDS) {
  const w = worlds[seed] = new WorldData(seed);
  const w2 = new WorldData(seed);
  ok(w.heightAt(10, 20) === w2.heightAt(10, 20), 'seeded worlds are reproducible');
  ok(w.angle === w2.angle, 'ocean direction is seeded');
  ok(w.props.length === w2.props.length && w.shells.length === w2.shells.length, `props/shells reproducible (seed ${seed})`);
  ok(w.half === 800, 'world is 1600 m across (4x the area of the first version)');
  // banded world: every game begins in the sea by the big shell; the land runs north from the beach in bands
  ok(w.banded && w.shell && w.isSea(w.start.x, w.start.z) && Math.hypot(w.start.x - w.shell.x, w.start.z - w.shell.z) < 30, `start is in the sea by the big shell (seed ${seed})`);
  { const d = w.seaLevel - w.heightAt(w.start.x, w.start.z); ok(d > 0.3 && d < 2.6, `the start is a gentle swimming depth (${d.toFixed(2)} m)`); }
  // swim north from the shell: the beach is close
  let land = -1; for (let d = 0; d < 200; d += 1) { if (w.heightAt(w.shell.x, w.shell.z - d) > w.seaLevel + 0.2) { land = d; break; } }
  ok(land > 5 && land < 90, `the beach is a short swim north of the shell (seed ${seed}: ${land} m)`);
  // walk from home (in the suburbs) straight towards the sea: land first, then the sea, a real but reasonable trek
  let reached = false, minH = 99, dist = 0;
  for (let d = 0; d < 1500; d += 2) {
    const x = w.home.x + w.dir.x * d, z = w.home.z + w.dir.z * d;
    if (w.isSea(x, z)) { reached = true; dist = d; break; }
    if (w.progress(x, z) < 0.88) minH = Math.min(minH, w.heightAt(x, z));
  }
  ok(reached, `sea reachable along the sea direction from home (seed ${seed})`);
  ok(minH > 0, `no flooded hollows on the way (seed ${seed}, min ${minH.toFixed(2)})`);
  ok(dist > 150 && dist < 600, `home-to-sea distance is a walk (seed ${seed}: ${dist} m)`);
  // inland (north of the shore) stays land: no second ocean
  for (let z = 300; z > -660; z -= 20) for (const x of [-600, -200, 200, 600]) ok(!w.isSea(x, z), `inland stays land (seed ${seed})`);
  const kinds = {};
  for (const q of w.waters) kinds[q.kind] = (kinds[q.kind] || 0) + 1;
  ok((kinds.puddle || 0) > 100 && (kinds.stream || 0) >= 8 && (kinds.drip || 0) >= 8 && (kinds.sprinkler || 0) >= 4, `water variety (seed ${seed}): ${JSON.stringify(kinds)}`);
  ok(w.rain.length >= 8, 'rain clouds');
  let near = false;
  for (const q of w.waters) if (Math.hypot(q.x - w.home.x, q.z - w.home.z) < 30) near = true;
  ok(near, 'water near home');
  const q = w.waters.find((a) => a.kind === 'puddle');
  ok(w.waterAt(q.x, q.z), 'waterAt finds a puddle');
  ok(w.decor.trees.length > 1500 && w.decor.rocks.length > 400 && w.decor.grass.length > 5000, 'decor generated');
  ok(w.houses.length >= 20, `houses (${w.houses.length})`);
  // collisions resolve
  const t = w.decor.trees.find((q) => q.kind !== 'bush' && q.kind !== 'norfolk');
  const r = w.resolve(t.x, t.z, 0.7);
  ok(Math.hypot(r.x - t.x, r.z - t.z) >= 0.4, 'collision pushes out of a tree');
  // every terrain type used by typeAt exists in the config table
  for (let i = 0; i < 600; i++) {
    const x = (Math.random() - 0.5) * 1500, z = (Math.random() - 0.5) * 1500;
    ok(TERRAIN[w.typeAt(x, z)], 'valid type ' + w.typeAt(x, z));
  }
  // ---- biomes: every one exists, is reachable (land points, not blocked) and is dominant somewhere
  for (const name of BIOMES) {
    const s = w.findBiomeSpot(name);
    ok(s && s.w > 0.6, `biome ${name} exists with a clear core (seed ${seed})`);
    ok(w.biomeAt(s.x, s.z) === name, `biomeAt agrees at the core of ${name}`);
  }
  // biome weights are normalised and continuous (no hard borders): max change per metre is small
  let prev = null, worst = 0;
  for (let d = -60; d < 700; d += 1) {
    const q = w.biomes.weights(w.start.x + w.dir.x * d, w.start.z + w.dir.z * d);
    let sum = 0; for (let i = 0; i < NB; i++) sum += q[i];
    ok(Math.abs(sum - 1) < 1e-6, 'weights sum to 1');
    if (prev) { let m = 0; for (let i = 0; i < NB; i++) m = Math.max(m, Math.abs(q[i] - prev[i])); worst = Math.max(worst, m); }
    prev = q.slice ? Array.from(q) : q;
  }
  ok(worst < 0.2, `biome weights are continuous (seed ${seed}: max step ${worst.toFixed(3)}/m)`);
  // the start itself is in the suburbs (a backyard to begin in)
  ok(w.biomeAt(w.home.x, w.home.z) === 'suburb', `home is in a suburb (${w.biomeAt(w.home.x, w.home.z)})`);
  ok(w.biomeAt(w.start.x, w.start.z) === 'sea', 'the start is out in the sea');
  // biome order along the straight run: inland -> coast, ending in a coast biome then sea
  const order = [];
  for (let d = -900; d < 1000; d += 4) {                   // from the far north (the wasteland) down through the bands to the sea
    const x = w.home.x + w.dir.x * d, z = w.home.z + w.dir.z * d;
    if (Math.abs(x) > w.half || Math.abs(z) > w.half || w.edgeOut(x, z) > -10) continue;
    const b = w.biomeAt(x, z); if (order[order.length - 1] !== b) order.push(b);
    if (b === 'sea') break;
  }
  ok(order.length >= 4, `the run crosses several biomes (seed ${seed}): ${order.join(' > ')}`);
  ok(order[order.length - 1] === 'sea', 'the run ends in the sea');
  ok(['beach', 'headland', 'estuary', 'wetland', 'dunes'].includes(order[order.length - 2]), `a coast biome precedes the sea: ${order.join(' > ')}`);
  // props: all kinds placed have geometry, colliders exist for solid ones
  const pk = new Set(w.props.map((p) => p.kind));
  for (const k of pk) ok(PROP_GEO[k], `geometry for prop kind ${k}`);
  // hidden mechanics data
  ok(w.shells.length >= 220 && w.babies.length >= 12 && w.hides.length > 80 && w.tunnels.length > 30, `collectibles & hiding places (shells ${w.shells.length}, babies ${w.babies.length}, hides ${w.hides.length}, tunnels ${w.tunnels.length})`);
  ok(w.landmarks.some((l) => l.kind === 'lighthouse'), 'a lighthouse on the coast');
  ok(w.landmarks.filter((l) => l.kind === 'norfolk').length >= 3, 'Norfolk pines on the coast');
}
console.log(`generated ${SEEDS.length * 2} worlds in ${(performance.now() - t0).toFixed(0)} ms (${((performance.now() - t0) / (SEEDS.length * 2)).toFixed(0)} ms each)`);

// every biome has its own palette: the sets of ground types, props and tree kinds differ between biomes
{
  const w = worlds[2026];
  const gt = {}, tr = {}, pr = {};
  const dom = (x, z) => w.biomeAt(x, z);
  for (let i = 0; i < 20000; i++) {
    const x = (Math.random() - 0.5) * 1560, z = (Math.random() - 0.5) * 1560;
    const b = dom(x, z); if (b === 'sea') continue;
    (gt[b] ??= {})[w.baseType(x, z)] = 1;
  }
  for (const t of w.decor.trees) (tr[dom(t.x, t.z)] ??= {})[t.kind] = 1;
  for (const p of w.props) (pr[dom(p.x, p.z)] ??= {})[p.kind] = 1;
  const sig = (b) => JSON.stringify([Object.keys(gt[b] || {}).sort(), Object.keys(tr[b] || {}).sort(), Object.keys(pr[b] || {}).sort()]);
  const sigs = BIOMES.filter((b) => b !== 'sea').map((b) => sig(b));
  ok(new Set(sigs).size === sigs.length, 'every biome has a distinct mix of ground, trees and props');
  ok(tr.bush && tr.bush.gum && tr.wetland.mangrove, 'eucalypts in the bush, mangroves in the wetland');
  ok(pr.farm.barn && pr.town.shop && pr.suburb.fence && pr.beach.umbrella && pr.estuary.plank, 'signature props per biome');
}

// the banded world is laid out on the 1600 m map (its bands are fixed in metres), so its density is set per band, not per map size
{
  const save = CONFIG.worldSize;
  // bigger sizes work too
  CONFIG.worldSize = 2400;
  const huge = new WorldData(5);
  CONFIG.worldSize = save;
  ok(huge.half === 1200, 'worldSize is configurable (2400 m)');
  let hugeSea = false; for (let d = 0; d < 2400 && !hugeSea; d += 2) hugeSea = huge.isSea(huge.start.x + huge.dir.x * d, huge.start.z + huge.dir.z * d);
  ok(hugeSea, 'the sea is reachable in a 2400 m world too');
  ok(huge.banded && huge.shells.length > worlds[2026].shells.length * 1.2, 'a 2400 m world still builds the bands (and scatters more shells)');
}

// hidden shell armour: 6% each, capped at 50%, never visible
{
  const p = new Progress();
  ok(p.armor === 0, 'no armour at the start');
  for (let i = 0; i < 3; i++) p.addShell();
  ok(Math.abs(p.armor - 0.18) < 1e-9, 'three shells = 18% armour');
  for (let i = 0; i < 40; i++) p.addShell();
  ok(p.armor === CONFIG.shells.maxArmor, 'armour is capped at 50%');
}

// self-discovery balance: drying is slow (>= 5 minutes from full to empty on plain ground, even on hot asphalt > 2 min)
ok(100 / (CONFIG.octopus.baseDryRate * 1.0) >= 300, 'at least 5 min of health on normal ground');
ok(100 / (CONFIG.octopus.baseDryRate * 2.2) >= 120, 'at least 2 min of health on the hottest ground');
ok(CONFIG.octopus.waterSpeedMult > 1, 'wading is faster than walking');
{
  const w = worlds[7];
  ok(!w.isShallow(w.home.x, w.home.z), 'home is not shallow water');
  let found = false;
  for (let d = 0; d < 1200 && !found; d += 1) found = w.isShallow(w.home.x + w.dir.x * d, w.home.z + w.dir.z * d);
  ok(found, 'shallows exist before the open sea');
}
// daily seed: same Perth calendar day -> same seed; next day differs; the day rolls over at Perth midnight (UTC+8)
ok(dailySeed(new Date('2026-11-16T00:00:00+08:00')) === dailySeed(new Date('2026-11-16T23:59:00+08:00')), 'daily seed stable within a Perth day');
ok(dailySeed(new Date('2026-11-16T12:00:00+08:00')) !== dailySeed(new Date('2026-11-17T12:00:00+08:00')), 'daily seed differs between days');
ok(perthDate(new Date('2026-11-16T17:00:00Z')) === '2026-11-17', 'Perth date rolls over at 16:00 UTC');
{ const a = new WorldData(dailySeed(new Date('2026-11-16T12:00:00+08:00'))), b = new WorldData(dailySeed(new Date('2026-11-16T20:00:00+08:00')));
  ok(a.angle === b.angle && a.waters.length === b.waters.length && a.shells.length === b.shells.length, 'daily seed reproduces the same world'); }
// predators show awareness through body language only: no sprite / text marker code may exist in the predator module
{ const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../src/entities/predators.js', import.meta.url), 'utf8');
  ok(!/Sprite|setMark|makeMark|CanvasTexture|fillText/.test(src), 'predators.js has no sprite / canvas-text markers above heads'); }

// cicadas are gone for good: no cicada voice in the audio engine or the ambience mix (other sounds remain)
{ const au = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/systems/atmosphere.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/world/biomes.js', import.meta.url), 'utf8');
  ok(!/cicada/i.test(au), 'no cicada sound code anywhere in audio / atmosphere / biome ambience');
  ok(/birds/.test(au) && /wind/.test(au) && /surf|wave/.test(au), 'the other ambient sounds are still there'); }
// no ground marks at all (t246u: the trail read as car tracks): no trail module, no print/footprint/stamp mesh in effects
{ const fx = readFileSync(new URL('../src/systems/effects.js', import.meta.url), 'utf8');
  ok(!existsSync(new URL('../src/systems/trail.js', import.meta.url)), 'the trail module is gone');
  ok(!/print|trail|CircleGeometry|footstep/i.test(fx.replace(/\(No ground trail\/footprints: removed in t246u\.\)/, '')), 'effects draws no trail / footprint marks'); }
// water entry (t246u): a soft splash with bubbles, not a hard thud; the world goes muffled under water
{ const au = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  const sp = au.slice(au.indexOf('  splash('), au.indexOf('  submerge('));
  ok(/bubbles\(/.test(sp) && /highpass/.test(sp) && !/this\.noise\(/.test(sp), 'water entry = airy spray + plip + bubbles (no raw noise hit)');
  ok(!/swish\([^)]*,\s*([1-4]\d{2}|[1-9]\d)\s*,/.test(sp), 'no low-frequency thump in the splash');
  ok(/this\.lp\b/.test(au) && /submerge\(\)/.test(au) && /surface\(\)/.test(au), 'master lowpass muffles the world under water, with going-under / surfacing sounds'); }
// soft toon look (t248u): no PBR material is built anywhere in the game code, outlines only via the toon module
{ const { readdirSync } = await import('node:fs');
  const walk = (u) => readdirSync(u, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(new URL(d.name + '/', u)) : d.name.endsWith('.js') ? [new URL(d.name, u)] : []);
  for (const f of walk(new URL('../src/', import.meta.url))) { const t = readFileSync(f, 'utf8'); ok(!/new THREE\.(MeshStandardMaterial|MeshPhysicalMaterial|PointLight)\(/.test(t), `${f.pathname.split('/src/')[1]}: no PBR material / point light`); }
  const tn = readFileSync(new URL('../src/world/toon.js', import.meta.url), 'utf8');
  ok(/MeshToonMaterial/.test(tn) && /gradientMap/.test(tn) && /uRim/.test(tn), 'toon module: banded gradient + rim light');
  ok(/BackSide/.test(tn) && /uOutlinePx/.test(tn), 'outline = thin screen-space inverted hull'); }
// trees: every primitive overlaps the rest, so canopies / fronds / branches are always attached to the trunk
{ PARTS.on = true; const T = treeGeometries(); PARTS.on = false;
  ok(Object.keys(T).length >= 9, 'all tree kinds built');
  for (const [k, g] of Object.entries(T)) { const r = treeConnectivity(g.userData.parts, -0.03); ok(r.components.length === 1, `${k}: foliage and branches are connected to the trunk (loose ${JSON.stringify(r.loose)})`); }
  // the checker itself must catch a floating canopy
  { const parts = T.oak.userData.parts.map((t) => Float32Array.from(t)); const last = parts[parts.length - 1]; for (let i = 1; i < last.length; i += 3) last[i] += 3;   // lift one crown blob off the tree
    ok(treeConnectivity(parts, -0.03).components.length === 2, 'checker flags a canopy blob floating above its tree'); } }
// still water: a carved puddle / pond is one level disc, at or just under the lowest bank, never tilted
for (const seed of [1, 42, 2026]) {
  const w = worlds[seed]; let n = 0, bad = 0;
  for (const q of w.waters) {
    if (!['puddle', 'pond', 'tidepool', 'trough', 'dam'].includes(q.kind) || !q.carve) continue;
    const d = waterDisc(w, q); n++;
    if (d.gx !== 0 || d.gz !== 0) { bad++; continue; }
    let lo = 1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; lo = Math.min(lo, w.heightAt(q.x + Math.cos(a) * q.r * 1.05, q.z + Math.sin(a) * q.r * 1.05)); }
    if (d.y0 > lo + 0.35) bad++;      // never floats above the bank
  }
  ok(n > 20 && bad === 0, `seed ${seed}: ${n} carved still-water discs are level and sit within the bank (${bad} bad)`);
}
// shells: real shell shapes (smooth, naturally coloured, finite, a few centimetres to ~half a unit across), no metal look
{ const { scallop, turban, cowrie, bigShell } = await import('../src/world/shells.js');
  for (const [k, g] of Object.entries({ scallop: scallop(0), turban: turban(), cowrie: cowrie(), big: bigShell() })) {
    g.computeBoundingBox(); const b = g.boundingBox, P = g.attributes.position.array, Cc = g.attributes.color.array;
    ok(P.every(Number.isFinite) && g.attributes.normal && Cc.length === P.length, `${k}: finite positions, normals and baked colours`);
    const sz = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    ok(k === 'big' ? sz > 1.5 : sz > 0.25 && sz < 0.7, `${k}: sensible size (${sz.toFixed(2)})`);
    let r = 0, g2 = 0, bl = 0; for (let i = 0; i < Cc.length; i += 3) { r += Cc[i]; g2 += Cc[i + 1]; bl += Cc[i + 2]; }
    ok(r >= bl && r / Cc.length > 0.12, `${k}: warm sand / cream / pink / brown tones, not metallic grey or blue`);
  }
  const col = readFileSync(new URL('../src/systems/collect.js', import.meta.url), 'utf8');
  ok(/metalness: 0/.test(col) && !/wireframe|metalness: [1-9]/.test(col), 'shell material is non-metallic'); }
// babies: plenty, spread over the world, a good share along the run from start to sea, and some close to the start
{ let tot = 0, corr = 0, close = 0;
  for (const seed of SEEDS) { const w = worlds[seed]; tot += w.babies.length;
    ok(w.babies.length >= 24, `seed ${seed}: ${w.babies.length} baby octopuses`);
    const d = w.babies.map((b) => Math.hypot(b.x - w.start.x, b.z - w.start.z)); ok(d.filter((x) => x < 250).length >= 3, `seed ${seed}: at least 3 babies within 250 u of the start`);
    corr += w.babies.filter((b) => Math.abs(w.lateral(b.x, b.z) - w.lateral(w.start.x, w.start.z)) < 170 && w.progress(b.x, b.z) > 0 && w.progress(b.x, b.z) < 0.97).length; }
  ok(corr / SEEDS.length >= 9, `${(corr / SEEDS.length).toFixed(1)} babies per world lie along the start-to-sea corridor`); }
// ---- the endless land: no edge, tiles generated on demand, identical whatever the visiting order, seams are continuous
{ const seed = 2026;
  const A = new WorldData(seed), Bw = new WorldData(seed);
  const orig = []; for (let i = 0; i < 400; i++) { const x = -790 + (i * 37) % 1580, z = -790 + (i * 91) % 1580; orig.push([x, z, A.heightAt(x, z)]); }
  const tiles = [[4, 1], [10, 10], [-3, 2], [0, -4], [5, 5], [-7, -7]];
  for (const [rx, rz] of tiles) A.regions.generate(rx, rz);
  for (const [rx, rz] of [...tiles].reverse()) Bw.regions.generate(rx, rz);
  for (const [rx, rz] of tiles) {
    const a = A.regions.get(rx, rz), b = Bw.regions.get(rx, rz), j = (o) => JSON.stringify(o);
    ok(j(a.decor) === j(b.decor) && j(a.waters.map((q) => [q.kind, q.x, q.z, q.r, q.H])) === j(b.waters.map((q) => [q.kind, q.x, q.z, q.r, q.H])) && a.shells.length === b.shells.length && a.babies.length === b.babies.length, `far tile ${rx},${rz} is identical whatever order tiles are visited in`);
    ok(a.rect.x1 - a.rect.x0 === 400, 'far tiles are 400 u square');
    for (const t of a.decor.trees) ok(t.x > a.rect.x0 - 31 && t.x < a.rect.x1 + 31 && t.z > a.rect.z0 - 31 && t.z < a.rect.z1 + 31, 'far tile content stays inside its tile (plus the skirt)');
  }
  ok(orig.every(([x, z, h]) => A.heightAt(x, z) === h), 'generating far tiles never changes the original map terrain');
  // heights are continuous across tile seams and at huge distances (float32 mesh precision stays sub-millimetre-ish: see DESIGN.md)
  for (const [bx, bz] of [[A.half + 400 * 3, 123.4], [-A.half - 400 * 12, 700], [5000, -5000], [-9000, 9000]]) {
    const sx = Math.round((bx + A.half) / 400) * 400 - A.half;
    let worst = 0; for (let k = 0; k < 30; k++) { const z = bz + k * 1.3; worst = Math.max(worst, Math.abs(A.heightAt(sx + 0.01, z) - A.heightAt(sx - 0.01, z))); }
    ok(worst < 0.02, `terrain is continuous across a tile seam near ${bx.toFixed(0)},${bz.toFixed(0)} (max step ${worst.toFixed(4)})`);
    ok(Number.isFinite(A.heightAt(bx, bz)) && Math.abs(A.heightAt(bx, bz)) < 400, 'terrain exists (finite) very far from the start');
    ok(Math.abs(Math.fround(bx) - bx) < 0.001 && Math.abs(Math.fround(A.heightAt(bx, bz)) - A.heightAt(bx, bz)) < 1e-5, 'float32 vertex precision at ~10 km is below a millimetre');
  }
  // banded world: no far tiles are made while playing (the ranges close the map)
  ok(A.regions.ensure(0, 0, 3000) === 0, 'the banded world never streams far tiles');
  // harshness rises northwards (by the sea it is 0, the wasteland is the harshest), never falls
  let prev = -1; for (let z = 700; z >= -690; z -= 20) { const v = A.harshAt(0, z); ok(v >= prev - 1e-9, 'harshness never decreases going north'); prev = v; }
  ok(A.harshAt(0, 420) === 0 && A.harshAt(0, 200) < 0.05 && A.harshAt(0, -600) > 0.4, `the shore and town are gentle, the far north is harsh (${A.harshAt(0, -600).toFixed(2)})`);
  // the far north is barer: fewer puddles and flowers per hectare than the town band, and drier grass
  const C = worlds[seed], inB = (o, i) => C.bandAt(o.x, o.z) === i;
  const per = (i) => { const area = 1380 * (Math.min(BANDS[i].z1, 460) - Math.max(BANDS[i].z0, -690)) / 1e4; return { p: C.waters.filter((q) => q.kind === 'puddle' && inB(q, i)).length / area, f: C.decor.flowers.filter((q) => inB(q, i)).length / area, g: C.decor.grass.filter((q) => inB(q, i)), area }; };
  const T = per(2), Wz = per(5), dry = (l) => l.filter((g) => g.dry).length / Math.max(1, l.length);
  ok(Wz.p < 0.5 * T.p && Wz.f < 0.6 * T.f, `the wasteland has far fewer puddles (${T.p.toFixed(1)} -> ${Wz.p.toFixed(1)} /ha) and flowers (${T.f.toFixed(1)} -> ${Wz.f.toFixed(1)} /ha) than the town band`);
  ok(dry(Wz.g) > dry(T.g) + 0.3, `wasteland grass is mostly dry (${(100 * dry(T.g)).toFixed(0)}% -> ${(100 * dry(Wz.g)).toFixed(0)}%)`);
  // babies and shells are found in every land band
  for (let i = 1; i < BANDS.length; i++) ok(C.babies.some((b) => inB(b, i)) || i === 1, `baby octopuses are hidden in the ${BANDS[i].id} band`);
  ok(new Set(C.babies.map((b) => b.id)).size === C.babies.length, 'baby ids are unique');
}

// ================================================================ gatherables + satchel (t236u)
{
  const w = worlds[2026], w2 = new WorldData(2026);
  ok(w.gather.length === w2.gather.length && w.gather.every((g, i) => g.id === w2.gather[i].id && g.kind === w2.gather[i].kind && g.x === w2.gather[i].x && g.z === w2.gather[i].z), 'gatherables are reproducible (same ids, kinds and positions)');
  const kinds = {}; for (const g of w.gather) kinds[g.kind] = (kinds[g.kind] || 0) + 1;
  ok(GATHER_KINDS.length === 22 && GATHER_KINDS.every((k) => kinds[k] > 0), `all 22 kinds are scattered (${JSON.stringify(kinds)})`);
  const K = w.areaScale;
  ok(GATHER_KINDS.every((k) => kinds[k] >= GATHER_COUNT[k] * K * 0.4), 'every kind reaches at least 40% of its target density');
  ok(new Set(w.gather.map((g) => g.id)).size === w.gather.length && w.gather.every((g) => /^o\d+$/.test(g.id) || /^o_haven_[a-z0-9_]+$/.test(g.id)), 'item ids are unique and stable (o0, o1 ..., plus the Coralhaven floor)');
  const by = (k) => w.gather.filter((g) => g.kind === k);
  const sea = (g) => w.tAt(g.x, g.z) > 1.0;
  ok(by('kelp').every((g) => sea(g) && g.y < -0.1) && by('sponge').every(sea) && by('coral').every(sea) && by('anemone').every(sea), 'kelp, sponge, coral and anemones live on the sea floor');
  ok(by('shrimp').every((g) => g.pool && Math.hypot(g.x - g.pool.x, g.z - g.pool.z) < g.pool.r), 'every shrimp sits inside its pool');
  ok(by('snail').every((g) => !w.isSea(g.x, g.z) && (w.tAt(g.x, g.z) < 1.0 || w.heightAt(g.x, g.z) > w.seaLevel + 0.3)), 'snails are on land (mangrove mud above the tide counts)');
  ok(by('crab').every((g) => !w.waterAt(g.x, g.z)), 'crabs are not in water');
  ok(by('cap').every((g) => { const b = w.biomeAt(g.x, g.z); return ['suburb', 'town', 'beach', 'dunes', 'estuary', 'coast', 'headland'].some((n) => String(b).toLowerCase().includes(n)) || w.tAt(g.x, g.z) > 0.7; }), 'bottle caps are in built-up areas or on the shore');
  ok(w.gather.every((g) => Number.isFinite(g.x + g.z + g.y + g.rot + g.s) && g.s > 0.5 && g.s < 2), 'every item has finite numbers and a sane size');
  const pict = icon('beetle');
  ok(pict.includes('#FF5A2A') && pict.includes('#2A221C') && pict.includes('#F3E6C8') && !pict.includes('2f7a63') && !pict.includes('9fe0c8'), 'the beetle pictogram is a red-orange shell with dark spots, not the old green one');
  const bt = beetleTemplate();
  const names = bt.clips.map((c) => c.name).sort();
  ok(names.join() === 'idle,walk', `the beetle glb has idle and walk (${names.join('+')})`);
  const dur = Object.fromEntries(bt.clips.map((c) => [c.name, c.duration]));
  ok(Math.abs(dur.idle - 2) < 0.05 && Math.abs(dur.walk - 0.5) < 0.05, `idle is 2 s and walk is 0.5 s (${dur.idle}, ${dur.walk})`);
  bt.geo.computeBoundingBox();
  const bb = bt.geo.boundingBox, len = bb.max.z - bb.min.z, tall = bb.max.y - bb.min.y;
  ok(len > 0.035 && len < 0.06 && tall < 0.03 && bb.min.y > -0.001 && bb.min.y < 0.002, `the beetle mesh is about 1.4 cm, origin on the ground (len ${len.toFixed(4)} u, y0 ${bb.min.y.toFixed(4)})`);
  const fullTris = bt.geo.index ? bt.geo.index.count / 3 : bt.geo.attributes.position.count / 3;
  const farTris = bt.farGeo.attributes.position.count / 3;
  ok(fullTris > 2000 && fullTris < 2400 && farTris > 40 && farTris < 220, `full beetle is the glb (${fullTris} tris) and the stand-in is cheap (${farTris} tris)`);
  const bgeo = buildGeoLib().gather.beetle;
  bgeo.computeBoundingBox();
  ok(Math.abs((bgeo.boundingBox.max.z - bgeo.boundingBox.min.z) - len) < 0.01, 'the gather stand-in is that same mesh');
  const beetles = by('beetle');
  let worstH = 0, worstB = 0, badScale = 0;
  const v = new THREE.Vector3();
  for (const g of beetles) {
    const m = new THREE.Matrix4();
    seat(w, bgeo, instanceSpec('gather', 'beetle', g, geoHeight(bgeo)), m);
    const e = m.elements, sx = Math.hypot(e[0], e[1], e[2]);
    if (Math.abs(sx - g.s) > 1e-3 || g.s < 0.9 || g.s > 1.2) badScale++;
    const pos = bgeo.attributes.position;
    let hover = -1e9, bury = -1e9;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      const gap = v.y - w.heightAt(v.x, v.z);
      if (gap > hover) hover = gap;
      if (-gap > bury) bury = -gap;
    }
    if (hover > worstH) worstH = hover;
    if (bury > worstB) worstB = bury;
  }
  ok(beetles.length > 0 && badScale === 0, `beetles keep SIZE 0.9–1.2 around the real mesh (${beetles.length}, bad scale ${badScale})`);
  ok(worstH < 0.0315 && worstB < 0.04, `beetles sit on the ground (worst hover ${worstH.toFixed(4)} u, bury ${worstB.toFixed(4)} u)`);
  const ct = crabTemplate();
  const cnames = ct.clips.map((c) => c.name).sort();
  ok(cnames.join() === 'idle,snap,walk', `the crab glb has idle, walk and snap (${cnames.join('+')})`);
  const cdur = Object.fromEntries(ct.clips.map((c) => [c.name, c.duration]));
  ok(Math.abs(cdur.idle - 2) < 0.05 && Math.abs(cdur.walk - 0.5) < 0.05 && Math.abs(cdur.snap - 0.4) < 0.05, `crab idle is 2 s, walk 0.5 s, snap about 0.4 s (${cdur.idle}, ${cdur.walk}, ${cdur.snap})`);
  ct.geo.computeBoundingBox();
  const cb = ct.geo.boundingBox, cwide = cb.max.x - cb.min.x, ctall = cb.max.y - cb.min.y;
  ok(cwide > 0.26 && cwide < 0.31 && ctall > 0.09 && ctall < 0.13 && cb.min.y > -0.002 && cb.min.y < 0.004, `the crab is the real-size glb, feet on the origin (leg span ${cwide.toFixed(4)} u, tall ${ctall.toFixed(4)}, y0 ${cb.min.y.toFixed(4)})`);
  const cFull = ct.geo.index ? ct.geo.index.count / 3 : ct.geo.attributes.position.count / 3;
  const cFar = ct.farGeo.attributes.position.count / 3;
  ok(cFull > 2400 && cFull < 2800 && cFar > 40 && cFar < 220, `full crab is the glb (${cFull} tris) and the stand-in is cheap (${cFar} tris)`);
  const cgeo = buildGeoLib().gather.crab;
  cgeo.computeBoundingBox();
  ok(Math.abs((cgeo.boundingBox.max.x - cgeo.boundingBox.min.x) - cwide) < 0.02 && cgeo.boundingBox.min.y > -0.002 && cgeo.boundingBox.min.y < 0.008, 'the gather stand-in keeps the crab width and the feet');
  const crabs = by('crab');
  let cHover = 0, cBury = 0, cBad = 0;
  const feet = probesOf(cgeo);
  for (const g of crabs) {
    const m = new THREE.Matrix4();
    seat(w, cgeo, instanceSpec('gather', 'crab', g, geoHeight(cgeo)), m);
    const e = m.elements, sx = Math.hypot(e[0], e[1], e[2]);
    if (Math.abs(sx - g.s) > 1e-3 || g.s < 0.9 || g.s > 1.15) cBad++;
    let hover = -1e9, bury = -1e9;
    for (const p of feet.pts) {
      v.set(p[0], p[1], p[2]).applyMatrix4(m);
      const gap = v.y - w.heightAt(v.x, v.z);
      if (gap > hover) hover = gap;
      if (-gap > bury) bury = -gap;
    }
    if (hover > cHover) cHover = hover;
    if (bury > cBury) cBury = bury;
  }
  ok(crabs.length > 0 && cBad === 0, `crabs keep SIZE 0.9–1.15 around the real mesh (${crabs.length}, bad scale ${cBad})`);
  ok(cHover < 0.0315 && cBury < 0.08, `crab feet sit on the ground (worst hover ${cHover.toFixed(4)} u, bury ${cBury.toFixed(4)} u)`);
  const ot = octopusTemplate();
  const onames = ot.clips.map((c) => c.name).sort().join();
  ok(onames === 'bite,celebrate,idle,ink,scoop,swim,swimIdle,threat,venomBite,walk', `the octopus glb has the locomotion and one-shot clips (${onames})`);
  const odur = Object.fromEntries(ot.clips.map((c) => [c.name, c.duration]));
  ok(Math.abs(odur.idle - 3) < 0.02 && Math.abs(odur.walk - 1) < 0.02 && Math.abs(odur.swim - 1.167) < 0.02 && Math.abs(odur.swimIdle - 3) < 0.02, `octopus idle/swimIdle are 3 s, walk 1 s, swim ~1.17 s`);
  ok(Math.abs(odur.bite - 0.417) < 0.02 && Math.abs(odur.venomBite - 0.75) < 0.02 && Math.abs(odur.ink - 0.5) < 0.02 && Math.abs(odur.scoop - 0.5) < 0.02 && Math.abs(odur.celebrate - 0.833) < 0.02 && Math.abs(odur.threat - 1) < 0.02, 'one-shots match the authored lengths');
  const oMeshes = [];
  ot.scene.traverse((o) => { if (o.isSkinnedMesh) oMeshes.push(o); });
  ok(oMeshes.length === 9 && oMeshes.every((m) => m.material.type === 'MeshToonMaterial'), `the octopus keeps ${oMeshes.length} separate toon parts`);
  const oTris = oMeshes.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count / 3 : 0), 0);
  ok(oTris > 13000 && oTris < 16000, `the octopus glb is about 14k triangles (${oTris})`);
  const bodyHex = new THREE.Color(OCTO_HEX.body), ringHex = new THREE.Color(OCTO_HEX.rings);
  ok(ot.mats.body.color.equals(bodyHex) && ot.mats.rings.color.equals(ringHex) && ot.mats.belly && ot.mats.ringEdge && ot.mats.ringCore && ot.mats.eye && ot.mats.beak && ot.mats.sucker && ot.mats.highlight, 'toon colours are the authored sRGB hexes, not the linearised glTF ones');
  // far regions: items with their own prefix, deterministic per tile
  const C = new WorldData(2026), r1 = C.regions.generate(6, 1), C2 = new WorldData(2026), r2 = C2.regions.generate(6, 1);
  ok(r1.gather.length > 5 && r1.gather.length === r2.gather.length && r1.gather.every((g, i) => g.id === r2.gather[i].id && g.x === r2.gather[i].x), `far tiles hold gatherables too (${r1.gather.length}), reproducible`);
  ok(r1.gather.every((g) => g.id.startsWith('r6_1_')), 'far tile item ids carry the tile');
  const allIds = C.gather.map((g) => g.id); ok(new Set(allIds).size === allIds.length, 'ids stay unique across the original map and far tiles');
  ok(C.regions.list.flatMap((r) => r.shells).every((s) => typeof s.id === 'string'), 'far shells carry stable ids too');
}
{
  ok(ALL_ITEMS.length === RAW.length + POLLEN.length + MADE.length && RAW.length === 22 && POLLEN.length === 7 && MADE.length === 22, '22 gathered things, 7 pollens and 22 made ones');
  ok(ALL_ITEMS.every((id) => ICON_IDS.includes(id)), 'every item has a pictogram');
  ok(RECIPES.every((r) => ALL_ITEMS.includes(r.out) && Object.keys(r.in).every((k) => RAW.includes(k) || POLLEN.includes(k))), 'recipes make known items from raw things');
  ok(MADE.every((m) => RECIPES.some((r) => r.out === m)) && MADE.every((m) => USABLE.has(m)), 'every made item has a recipe and can be used');
  const inv = new Inventory();
  ok(inv.slots().length === 0 && inv.visibleRecipes().length === 0, 'an empty satchel shows nothing');
  inv.add('crab'); ok(inv.visibleRecipes().map((r) => r.id).join() === 'feast', 'a recipe appears with its first ingredient');
  ok(inv.craft('feast') && inv.count('feast') === 1 && inv.count('crab') === 0 && inv.seen.has('crab'), 'crafting consumes ingredients; seen items stay known');
  ok(!inv.craft('feast'), 'a recipe without ingredients can not be crafted');
  inv.add('shellhalf', 2); inv.add('pebble', 3); inv.add('shellhalf', 1);
  ok(inv.craft('den') && inv.count('pebble') === 0 && inv.count('shellhalf') === 2 && inv.craft('shield-shell') && inv.count('shield') === 1, 'den and shield recipes work');
  inv.add('shrimp', 2); inv.add('snail', 2); inv.add('jar'); inv.add('cap'); inv.add('sponge'); inv.add('coral'); inv.add('kelp'); inv.add('lettuce'); inv.add('coconut', 2);
  ok(['inksac', 'gland', 'hideaway', 'mimic', 'wrap', 'shield-coco'].every((id) => inv.craft(id)), 'every other recipe crafts');
  inv.add('kelp'); inv.add('moss', 2); inv.add('sponge'); inv.add('beetle'); inv.add('urchin', 2); inv.add('propagule'); inv.add('worm'); inv.add('spawn');
  ok(['wrap-moss', 'gland-beetle', 'mimic-moss', 'tonic', 'meal'].every((id) => inv.craft(id)) && inv.count('tonic') === 1 && inv.count('meal') === 1 && inv.count('wrap') === 2 && inv.count('mimic') === 2, 'the biome recipes craft too (sea + bush wrap and mimic, bush + headland gland, headland + mangrove tonic, farm + wetland meal)');
  const j = JSON.parse(JSON.stringify(inv.toJSON())), inv2 = new Inventory().load(j);
  ok(JSON.stringify(inv2.toJSON()) === JSON.stringify(inv.toJSON()), 'the satchel round-trips through JSON');
  const bad = new Inventory().load({ counts: { crab: -5, hax: 9, jar: 1e9, kelp: 'x' }, seen: ['crab', 42, 'zzz'], made: ['den', 'crab'] });
  ok(bad.count('crab') === 0 && bad.count('hax') === 0 && bad.count('jar') === 999 && bad.count('kelp') === 0 && bad.made.has('den') && !bad.made.has('crab'), 'garbage in a loaded satchel is cleaned up');
  ok(FX.denMax === 3 && FX.shield > 10 && FX.mimicDrain < 1 && FX.kelpDry < 1, 'effect numbers are sane');
  ok(ALL_ITEMS.every((id) => loreOf(id)?.name && loreOf(id)?.note), 'every item has a name and a short tooltip note');
  ok(!loreOf('not-a-thing') && !('shell' in LORE), 'unknown items have no lore (hidden shell armour stays unmentioned)');
}



// ================================================================ one fixed world, many starts, blended biomes (t239u)
{
  const W = worlds[WORLD];
  ok(CONFIG.worldSeed === WORLD && W.seed === WORLD, `there is ONE canonical world (seed ${WORLD})`);
  const W2 = new WorldData(WORLD);
  ok(W.angle === W2.angle && W.heightAt(-200, 90) === W2.heightAt(-200, 90) && W.biomes.nameAt(150, -300) === W2.biomes.nameAt(150, -300) && W.gather.length === W2.gather.length && W.props.length === W2.props.length, 'the one world is identical every time it is built');
  // ---- start points: random per game, valid, spread out, reproducible when the seed of the pick is shared (daily start)
  const rs = mulberry32(2026), starts = [];
  for (let i = 0; i < 80; i++) { const p = W.pickSpawn(rs, false); if (p.x !== W.home.x || p.z !== W.home.z) starts.push(p); }
  ok(starts.length >= 70, `start points are found (${starts.length} of 80 picks)`);
  ok(starts.every((p) => W.spawnOk(p.x, p.z) && W.isSea(p.x, p.z) && Math.hypot(p.x - W.shell.x, p.z - W.shell.z) < 30), 'every start is in the sea, a few strokes from the big shell');
  ok(starts.every((p) => { const d = W.seaLevel - W.heightAt(p.x, p.z); return d > 0.35 && d < 2.4 && !W._blocked(p.x, p.z, 1.2); }), 'every start is a calm swimming depth, clear of rocks and coral');
  ok(new Set(starts.map((p) => Math.round(p.x) + ',' + Math.round(p.z))).size > 20, 'starts vary a little around the shell');
  const a1 = W2.pickSpawn(mulberry32(777), false), a2 = W2.pickSpawn(mulberry32(777), false), a3 = W2.pickSpawn(mulberry32(778), false);
  ok(a1.x === a2.x && a1.z === a2.z && (a1.x !== a3.x || a1.z !== a3.z), 'the same pick seed (the daily start) gives the same start; another seed another start');
  const d1 = W2.pickSpawn(mulberry32(dailySeed(new Date('2026-11-16T12:00:00+08:00'))), false), d2 = W2.pickSpawn(mulberry32(dailySeed(new Date('2026-11-16T20:00:00+08:00'))), false), d3 = W2.pickSpawn(mulberry32(dailySeed(new Date('2026-11-17T12:00:00+08:00'))), false);
  ok(d1.x === d2.x && d1.z === d2.z && (d1.x !== d3.x || d1.z !== d3.z), 'the daily start is shared within a Perth day and changes tomorrow');
  W2.setSpawn(starts[0].x, starts[0].z); ok(W2.start.x === starts[0].x && W2.home.x === W.home.x, 'moving the start keeps the canonical home point');
  { const W3 = new WorldData(WORLD); W3.setSpawn(-5000, 9000); ok(Math.abs(W3.start.x) <= WALK_BOUNDS.east + 0.01 && W3.start.z <= WALK_BOUNDS.sea, 'an old position outside the bands comes back inside'); W3.setSpawn(NaN, 1); ok(Number.isFinite(W3.start.x) && Math.hypot(W3.start.x - W3.shell.x, W3.start.z - W3.shell.z) < 20, 'a broken position falls back to the shell'); }

  // ---- every biome within reach of every start
  const cell = 40, grid = {}; for (const n of BIOMES) grid[n] = [];
  for (let x = -780; x < 800; x += cell) for (let z = -780; z < 800; z += cell) grid[W.biomes.nameAt(x, z)].push([x, z]);
  ok(BIOMES.every((n) => grid[n].length >= 4), `all ${BIOMES.length} biomes exist in the one world (${BIOMES.map((n) => n + ' ' + grid[n].length).join(', ')})`);
  let worst = 0, worstB = '';
  for (const p of starts) for (const n of BIOMES) { let d = 1e9; for (const [x, z] of grid[n]) d = Math.min(d, Math.hypot(x - p.x, z - p.z)); if (d > worst) { worst = d; worstB = n; } }
  ok(worst < 1300, `every biome is within ${worst.toFixed(0)} m of every start (the farthest is ${worstB}; limit 1300 m: the wasteland is the long walk north)`);
  // ---- natural neighbours: what borders what
  const adj = {};
  for (let x = -780; x < 780; x += 20) for (let z = -780; z < 780; z += 20) {
    const a = W.biomes.nameAt(x, z); for (const [dx, dz] of [[20, 0], [0, 20]]) { const b = W.biomes.nameAt(x + dx, z + dz); if (a !== b) { const k = [a, b].sort().join('|'); adj[k] = (adj[k] || 0) + 1; } }
  }
  const has = (a, b) => (adj[[a, b].sort().join('|')] || 0) > 0;
  ok(has('suburb', 'farm') && has('farm', 'bush') && has('bush', 'wetland') && has('beach', 'sea') && has('dunes', 'beach') && has('headland', 'sea') && has('estuary', 'sea'), `natural neighbours exist: suburb-farm, farm-bush, bush-wetland, dunes-beach, beach/headland/estuary-sea`);
  ok(!has('suburb', 'sea') && !has('town', 'sea') && !has('farm', 'sea') && !has('suburb', 'headland') && !has('town', 'beach') && !has('farm', 'beach'), 'and unnatural ones do not (no suburbs on the sea, no farm on the beach)');
  const kinds = W.coast.segments.sort((p, q) => p.a - q.a).map((s) => COAST_KINDS[s.kind]).join('>');
  ok(kinds === 'headland>beach>estuary>mangrove' || kinds === 'mangrove>estuary>beach>headland', `the coast runs ${kinds} (headland beside beach, river mouth beside mangroves)`);
  // ---- blended ecotones: along many straight lines, wherever the dominant biome changes the two overlap for a stretch (no hard seams) and the blend is neither a pin-prick nor a smear
  const widths = [], seams = []; const rl = mulberry32(99);
  for (let L = 0; L < 120; L++) {
    const x0 = rl.range(-760, 760), z0 = rl.range(-760, 760), a = rl() * 6.2832, c = Math.cos(a), s2 = Math.sin(a);
    let prev = null, prevName = null;
    const pts = [];
    for (let d = 0; d < 700; d += 2) { const x = x0 + c * d, z = z0 + s2 * d; if (Math.abs(x) > 790 || Math.abs(z) > 790) break; pts.push(Array.from(W.biomes.weights(x, z))); }
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1].indexOf(Math.max(...pts[i - 1])), Bb = pts[i].indexOf(Math.max(...pts[i]));
      if (A === Bb) continue;
      const na = BIOMES[A], nb = BIOMES[Bb];
      if (na === 'riverbank' || nb === 'riverbank') continue;                  // the creek is a narrow corridor by design
      let lo = i, hi = i;
      while (lo > 0 && pts[lo][A] > 0.1 && pts[lo][Bb] > 0.1) lo--;
      while (hi < pts.length - 1 && pts[hi][A] > 0.1 && pts[hi][Bb] > 0.1) hi++;
      const wd = (hi - lo) * 2;
      if (lo > 1 && hi < pts.length - 2) widths.push({ w: wd, pair: na + '>' + nb });          // fully inside the line
      i = hi;
    }
  }
  widths.sort((p, q) => p.w - q.w);
  const med = widths[Math.floor(widths.length / 2)].w, thin = widths.filter((x) => x.w < 16).length;
  ok(widths.length > 150, `${widths.length} biome crossings sampled`);
  console.log(`one world: farthest biome ${worst.toFixed(0)} m from any start (${worstB}); ${widths.length} crossings, median blend ${med} m, widest ${widths[widths.length - 1].w} m, ${thin} thin; ${Object.keys(adj).length} neighbour pairs: ${Object.entries(adj).sort((p, q) => q[1] - p[1]).map(([k, v]) => k + ' ' + v).join(', ')}`);
  ok(med >= 30 && med <= 120, `typical blend band is 30-120 m wide (median ${med} m)`);
  ok(thin / widths.length < 0.06, `almost no hard seams: ${thin} of ${widths.length} crossings blend over < 16 m`);
  { const p98 = widths[Math.floor(widths.length * 0.98)]; ok(p98.w < 330, `no blend is a smear (98th percentile ${p98.w} m; the widest, ${widths[widths.length - 1].w} m ${widths[widths.length - 1].pair}, is a line grazing a band edge)`); }
  // weights stay continuous along random lines across the whole map and a long way beyond it
  let step = 0;
  for (let L = 0; L < 60; L++) { const x0 = rl.range(-2400, 2400), z0 = rl.range(-2400, 2400), a = rl() * 6.2832; let pw = null; for (let d = 0; d < 300; d += 1) { const q = Array.from(W.biomes.weights(x0 + Math.cos(a) * d, z0 + Math.sin(a) * d)); if (pw) for (let i = 0; i < q.length; i++) step = Math.max(step, Math.abs(q[i] - pw[i])); pw = q; } }
  ok(step < 0.2, `biome weights are continuous everywhere, including far tiles (max step ${step.toFixed(3)}/m)`);
  // the mosaic is not stripes: at the same distance from the sea, going along the shore, the inland biome changes
  { const seq = new Set(); for (let u = -700; u <= 700; u += 20) { const p = W.shorePoint(u, 0.3); seq.add(W.biomes.nameAt(p.x, p.z)); } ok(seq.size >= 3, `at one distance from the sea the land varies along the shore (${[...seq].join(', ')})`); }

  // ---- materials differ per biome
  const dist = {};
  for (const g of W.gather) { const b = W.biomes.nameAt(g.x, g.z); (dist[g.kind] ||= {})[b] = (dist[g.kind]?.[b] || 0) + 1; }
  ok(GATHER_KINDS.every((k) => Object.values(dist[k] || {}).reduce((p, q) => p + q, 0) > 0), 'every material is found in the one world');
  ok(GATHER_KINDS.every((k) => { const t = Object.values(dist[k]).reduce((p, q) => p + q, 0); const inB = HABITAT[k].biomes.reduce((p, b) => p + (dist[k][b] || 0), 0); return inB / t > 0.97; }), 'each material is found in the biomes the HABITAT table gives it (and almost nowhere else)');
  const bm = BIOME_MATERIALS;
  ok(['suburb', 'town', 'farm', 'bush', 'wetland', 'dunes', 'beach', 'headland', 'estuary', 'sea'].every((b) => bm[b].length >= 2), `every biome offers at least two materials (${BIOMES.map((b) => b + ':' + bm[b].length).join(' ')})`);
  ok(bm.farm.includes('worm') && bm.bush.includes('beetle') && bm.wetland.includes('propagule') && bm.wetland.includes('spawn') && bm.headland.includes('urchin') && bm.suburb.includes('cap') && bm.sea.includes('coral'), 'signature materials: worm on the farm, beetle in the bush, seed pods and spawn in the wetland, urchins on the headland, caps in the suburbs, coral in the sea');
  const uniq = GATHER_KINDS.filter((k) => HABITAT[k].biomes.length <= 2).length; ok(uniq >= 7, `${uniq} materials live in only one or two biomes`);
  for (const k of ['urchin', 'worm', 'beetle', 'spawn', 'propagule']) ok((dist[k] ? Object.values(dist[k]).reduce((p, q) => p + q, 0) : 0) >= GATHER_COUNT[k] * W.areaScale * 0.4, `${k} reaches 40% of its target density in the one world`);
  // recipes need more than one biome
  const home = (r) => Object.keys(r.in).filter((k) => HABITAT[k]).map((k) => new Set(HABITAT[k].biomes));
  const multi = RECIPES.filter((r) => { const sets = home(r); if (sets.length < 2) return false; return [...sets[0]].filter((b) => sets.every((st) => st.has(b))).length === 0; });
  ok(multi.length >= 5, `${multi.length} of ${RECIPES.length} recipes need ingredients from different biomes (${multi.map((r) => r.id).join(', ')})`);
  ok(['tonic', 'meal', 'wrap-moss', 'gland-beetle', 'mimic-moss'].every((id) => multi.some((r) => r.id === id)), 'the new recipes each combine two biomes');
}

// ================================================================ levels & badges (t241u / t242u)
{
  ok(xpForLevel(1) === 0 && xpForLevel(2) === 60 && xpForLevel(5) === 420 && levelOf(0) === 1 && levelOf(59) === 1 && levelOf(60) === 2 && levelOf(1e9) === 30, 'level curve: 60 xp for level 2, 420 for level 5, capped at 30');
  ok(perks(1).dry === 1 && perks(11).dry < 0.9 && perks(30).dry >= 0.75 && perks(30).camo >= 0.8, 'hidden perks: a little slower drying and camo drain each level, bounded');
  ok(BADGES.length >= 15 && BADGES.length <= 42 && new Set(BADGES.map((b) => b.id)).size === BADGES.length, `${BADGES.length} distinct badges`);
  ok(BADGES.every((b) => b.title && b.note && !/toughen|armou?r|counter/i.test(b.note + b.title)), 'every badge has a tooltip name and note, none of which reveal hidden shell toughening');
  const { ICON_IDS } = await import('../src/ui/icons.js');
  ok(BADGES.every((b) => ICON_IDS.includes(b.glyph)), 'every badge has its own pictogram');
  const L = new Levels(); L.allBiomes = 13;
  for (let i = 0; i < 25; i++) L.did('cell');
  let ev = L.drain();
  ok(L.badges.has('wander') && ev.some((e) => e.type === 'badge' && e.id === 'wander'), 'exploring 25 new patches of ground earns the first badge (queued as an event)');
  L.did('biome', 'bush'); L.did('biome', 'bush'); L.did('biome', 'farm'); L.did('biome', 'beach');
  ok(L.st.biomes.size === 3 && L.badges.has('places3'), 'visiting three different places earns a badge; repeats count once');
  L.add(xpForLevel(L.level + 1) - L.xp - 5); L.drain(); const lv0 = L.level; L.did('baby'); ev = L.drain();
  ok(L.badges.has('baby1') && L.level > lv0 && ev.some((e) => e.type === 'level'), 'a rescue gives a lot of experience: a level-up event');
  for (let i = 0; i < 20; i++) L.did('rain'); ok(L.badges.has('rain'), 'twenty seconds dancing in the rain earns a badge');
  L.did('craft', { all: true }); ok(L.badges.has('craft1') && L.badges.has('craftAll'), 'crafting badges');
  L.add(5000); ev = L.drain(); ok(L.badges.has('level5') && L.badges.has('level10') && ev.filter((e) => e.type === 'level').length >= 5, 'a big jump queues one event per level gained and the level badges');
  const J = JSON.parse(JSON.stringify(L.toJSON())), L2 = new Levels().load(J);
  ok(L2.xp === Math.round(L.xp) && L2.level === L.level && L2.badges.size === L.badges.size && L2.st.biomes.size === 3 && L2.events.length === 0, 'levels round-trip through the save without replaying events');
  ok(new Levels().load('junk').level === 1 && new Levels().load({ xp: NaN, b: 5, st: 7 }).xp === 0, 'junk level data never throws');
}

// ================================================================ biting (t250u / t251u)
{
  const { TIER, killTier, nipsFor, killXP, lethal, BITE } = await import('../src/systems/combat.js');
  ok(killTier(1) === 0 && killTier(2) === 0 && killTier(3) === 1 && killTier(5) === 2 && killTier(8) === 3 && killTier(12) === 4 && killTier(30) === 4, 'the venomous bite kills bigger predators as the octopus levels up (L1-2 deterrent only)');
  ok(!lethal('crab', 1) && lethal('crab', 3) && !lethal('cat', 5) && lethal('cat', 8) && !lethal('dog', 11) && lethal('dog', 12), 'small first, then cats/foxes, then dogs and eagles');
  ok(lethal('dog', 1, true) && lethal('eagle', 1, true) && !lethal('human', 30, true) && !lethal('human', 30), 'a lethal dose kills any predator at any level; people are never killed');
  ok(Object.keys(TIER).length === 12 && nipsFor(1) < nipsFor(4) && nipsFor(TIER.human) > 1e6, 'beak nips needed grow with size (people: never)');
  ok(killXP(4, true) > killXP(1, false) && killXP(1, false) > 0, 'kills give experience, bigger and venomous more');
  ok(BITE.nipCooldown < 1 && BITE.venomCooldown > 5, 'beak bite is quick, the venomous bite has a real cooldown');
  const L = new Levels(); L.did('kill', { tier: 2, xp: killXP(2, true) }); ok(L.st.kills === 1 && L.st.bigKill === 2 && L.badges.has('hunter') && L.xp >= killXP(2, true), 'a kill counts, earns experience and the hunter badge');
  const Lp = new Levels(); for (const id of ['py', 'pp', 'pu', 'pw', 'pr', 'pb']) Lp.did('pollen', id); ok(!Lp.badges.has('pollen') && Lp.st.pollen.size === 6, 'six pollen colours are not every colour'); Lp.did('pollen', 'pd'); ok(Lp.badges.has('pollen') && Lp.toJSON().st.pollen.length === 7, 'the seventh pollen colour earns the badge and is saved');
  const inv = new Inventory(); inv.add('fungi'); inv.add('urchin'); ok(inv.craft('dose') && inv.count('dose') === 1, 'the lethal dose crafts from rainforest fungi + a headland urchin');
  const inv2 = new Inventory(); inv2.add('ochre'); inv2.add('spawn'); ok(inv2.craft('dose-ochre') && inv2.count('dose') === 1, '... or desert ochre + wetland frogspawn');
  ok(pollenOf(0xffe066) === 'py' && pollenOf(0xff8fa3) === 'pp' && pollenOf(0xc77dff) === 'pu' && pollenOf(0xffffff) === 'pw' && pollenOf(0xe24b4b) === 'pr' && pollenOf(0x6aa6ff) === 'pb' && pollenOf(0xf0b429) === 'pd', 'each flower colour maps to one pollen');
  const bag = new Inventory(); bag.add('py', 2); ok(bag.craft('dye-py') && bag.count('dyepy') === 1 && bag.count('py') === 0, 'two pinches of one pollen make a dye');
  const mix = new Inventory(); for (const id of POLLEN) mix.add(id); ok(mix.craft('rainbow') && mix.count('rainbow') === 1 && POLLEN.every((id) => mix.count(id) === 0), 'every pollen colour makes rainbow dust');
  const ui = readFileSync(new URL('../src/input.js', import.meta.url), 'utf8'), pad = readFileSync(new URL('../src/gamepad.js', import.meta.url), 'utf8');
  ok(/Mouse0/.test(ui) && /Mouse2/.test(ui) && /contextmenu[^\n]*preventDefault/.test(ui), 'left click bites, right click bites with venom, the context menu is suppressed');
  ok(/nip: edge\(2\)/.test(pad) && /bite: edge\(7\)/.test(pad), 'gamepad: X bites, RT bites with venom');
}

// ================================================================ saves (t238u)
{
  const fixture = () => ({
    v: 22, seed: WORLD, fresh: false, saved: 1700000000000,
    octo: { x: 120.5, z: -33.25, heading: 1.2, health: 61.5, energy: 40 }, run: 812.4, sea: true,
    shells: { n: 3, o: [4, 9, 12], r: ['r1_2_s3'] }, babies: ['0', 'r4_4_b1'],
    inv: { counts: { crab: 2, kelp: 3, shield: 1 }, seen: ['crab', 'kelp', 'shield'], made: ['shield'] },
    fx: { buff: { shield: 12.5, jar: 0, kelp: 40, mimic: 0, feast: 0, tonic: 6 }, ink: 2, venom: true, lethal: true },
    dens: [{ x: 10, z: 20 }, { x: -4, z: 8.5 }], decor: [], carry: null, got: ['o12', 'o40', 'r1_2_5'], explored: [50005000, 50015000],
    env: { t: 0.62, abs: 900, kind: 'rain', target: 'storm', timer: 55, heat: 0, rain: 0.8, dark: 0.3 },
    lv: { xp: 200, b: ['wander', 'baby1'], st: { cells: 30, biomes: ['bush', 'farm'], sea: false, babies: 2, gathered: 12, crafted: 1, madeAll: false, shells: 3, nightSwim: false, rainDance: 4, storm: false, escapes: 1, kills: 2, bigKill: 1, grotto: false, home: false, rare: [], pollen: [], homes: [], maze: false, mazewet: false, pois: [], rainbow: false, secret: false } },
    journal: { seen: [], tab: 'bag' },
    missions: { met: [], states: {}, progress: {}, pinned: null, perks: [], trophies: [], nextNpc: null, nextFrom: null },
    home: { owned: [], charm: null },
    events: { seen: [] },
    guide: { landmarks: [], photos: 0 },
    feel: { firsts: [], intro: false },
    verbs: { squeeze: false, inkDecoy: false, carry: false },
    daily: { lastKey: '', request: '', done: false },
    calendar: { days: [] },
    pearls: 0,
    chest: [],
    armour: { owned: ['none'], equipped: 'none' },
    pearlGot: [],
    abilities: { inkCannon: 0, bubbleCannon: 0, superBurst: 0 },
    rangeBest: 0,
    plotDecor: [],
    waypoint: null,
    caseFile: emptyCaseFile(WORLD),
    factoryUnlocked: false,
    factoryInterior: { valves: [false, false, false], parts: [false, false, false], complete: false, vesperSaid: false, inside: false },
    filtration: { built: false, progress: 0, wastePackaged: false },
    finale: { wasteDisposed: false, celebrated: false, inside: false },
  });
  const f = fixture(), v = validateSave(f);
  ok(v && JSON.stringify(v) === JSON.stringify(f), 'a good save validates unchanged');
  ok(JSON.stringify(readSaveText(JSON.stringify(f))) === JSON.stringify(f), 'a save round-trips through text');
  ok(SAVE_VERSION === 22 && SAVE_KEY === 'octo.save.v2' && LEGACY_KEYS.includes('octo.save.v1'), 'save key / version (v1 stays readable through the legacy key)');
  // corruption
  const junk = ['', 'null', '[]', '42', '"x"', '{', '{"v":1}', '{"v":2}', '{"v":"1","seed":1}', '{"v":2,"seed":9,"octo":{"x":"q","z":1}}', '{"v":2,"seed":-4,"octo":{"x":1,"z":1}}', '{"v":1,"seed":-4,"octo":{"x":1,"z":1}}', '{"v":1,"seed":1.5,"octo":{"x":1,"z":1}}', '{"v":1,"seed":5,"octo":{"x":"a","z":1}}', '{"v":1,"seed":5,"octo":{"x":1e12,"z":1}}', '{"v":-1,"seed":5}', '{"v":99,"seed":5,"octo":{"x":1,"z":1}}', 'not json at all \u0000\ufffd', '{"v":1,"seed":5,"octo":null}'];
  ok(junk.every((t) => readSaveText(t) === null), `${junk.length} kinds of damaged saves are all rejected, none throws`);
  const nanPos = fixture(); nanPos.octo = { ...nanPos.octo, x: NaN };
  ok(validateSave(nanPos) === null, 'a NaN position is not a save');
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('no'); } };
  ok(loadSave(throwing) === null && writeSave(fixture(), throwing) === false && clearSave(throwing) === undefined, 'blocked or full storage never throws');
  const wild = fixture(); wild.octo.health = -50; wild.octo.energy = 1e9; wild.env.t = 7; wild.env.kind = 'meteors'; wild.fx.buff.shield = 1e9; wild.fx.ink = 1e6; wild.inv.counts = { crab: -3, hax: 9, jar: 1e9 }; wild.got = ['o1', '<script>', 42, 'x'.repeat(100), 'o2']; wild.dens = [{ x: 1, z: 2 }, { x: 'a' }, null, { x: 1, z: 1 }, { x: 2, z: 2 }, { x: 3, z: 3 }]; wild.shells.o = [-1, 5, 1e9, 'a']; wild.hack = { evil: true };
  const cw = validateSave(wild);
  ok(cw && cw.octo.health === 1 && cw.octo.energy === 100 && cw.env.t === 1 && cw.env.kind === 'clear' && cw.fx.buff.shield === 600 && cw.fx.ink === 20, 'out-of-range numbers are clamped, unknown weather falls back');
  ok(cw.inv.counts.crab === undefined && cw.inv.counts.hax === undefined && cw.inv.counts.jar === 999 && cw.got.join() === 'o1,o2' && cw.dens.length === 3 && JSON.stringify(cw.shells.o) === '[5]' && !('hack' in cw), 'unknown items, odd ids, extra fields and bad dens are dropped');
  const big = fixture(); big.got = Array.from({ length: 20000 }, (_, i) => 'o' + i); big.explored = Array.from({ length: 20000 }, (_, i) => 50000000 + i);
  const cb = validateSave(big); ok(cb.got.length === 6000 && cb.explored.length === 6000, 'huge lists are capped');
  // migration
  const old = { v: 0, seed: 77, pos: { x: 5, z: -6 }, hp: 44 };
  const m0 = migrate(old, 1); ok(m0 && m0.v === 1 && m0.octo.x === 5 && m0.octo.health === 44, 'a v0 save is carried to v1');
  const m02 = migrate(old); ok(m02 && m02.v === 22 && m02.fresh === true && m02.seed === WORLD && m02.fx.lethal === false && Array.isArray(m02.journal?.seen) && Array.isArray(m02.decor) && Array.isArray(m02.lv.st.pollen), 'and on to the current save: the one world, a fresh start, no lethal dose, empty journal, no decor yet');
  ok(validateSave(m02) && validateSave(m02).seed === WORLD && validateSave(m02).octo.health === 44, 'a migrated save validates');
  const v8 = fixture(); v8.v = 8; delete v8.lv.st.pollen;
  const up9 = migrate(v8, 9), up = migrate(v8);
  ok(up9 && up9.v === 9 && Array.isArray(up9.lv.st.pollen) && up9.lv.st.pollen.length === 0 && up9.octo.x === 120.5, 'a v8 save migrates to v9 with an empty pollen list');
  ok(validateSave(up)?.lv.st.pollen.length === 0, 'that migrated save still validates');
  { // v9 -> v10: the banded world. The old map is gone: begin fresh by the big shell, keep what the octopus is and has earned
    const v9 = { ...fixture(), v: 9, decor: [{ id: 'pebble', x: 1, z: 2, rot: 0, denx: 0, denz: 0 }, { id: 'kelp', x: 3, z: 2, rot: 0, denx: 0, denz: 0 }], carry: 'crab' };
    const m = readSaveText(JSON.stringify(v9));
    ok(m && m.v === 22 && m.fresh === true && m.octo.x === null && m.octo.z === null, 'v9 -> v10: no old position (the game picks a valid spot by the shell)');
    ok(m.inv.counts.crab === 3 && m.inv.counts.kelp === 4 && m.inv.counts.pebble === 1 && m.inv.counts.shield === 1, 'v9 -> v10: den decorations and the carried item go back into the satchel');
    ok(m.lv.xp === 200 && m.lv.b.join() === 'wander,baby1' && m.lv.st.kills === 2 && m.lv.st.biomes.join() === 'bush,farm', 'v9 -> v10: level, badges and tallies are kept');
    ok(m.fx.venom === true && m.fx.lethal === true && m.fx.ink === 2 && m.octo.health === 61.5 && m.shells.n === 3 && m.babies.join() === 'm0,m1' && m.sea === true && m.env.kind === 'rain', 'v9 -> v10: effects, health, shell and baby tallies, clock and weather are kept');
    ok(m.got.length === 0 && m.dens.length === 0 && m.explored.length === 0 && m.shells.o.length === 0 && m.shells.r.length === 0 && m.decor.length === 0 && m.carry === null && (m.trail || []).length === 0, 'v9 -> v10: everything tied to the old map is dropped');
    ok(JSON.stringify(validateSave(m)) === JSON.stringify(m), 'a migrated v9 save is stable under validation');
  }
  ok(migrate({ v: 23, seed: 1 }) === null && migrate({ v: 1.5 }) === null && migrate({}) === null && migrate(null) === null, 'saves from a newer game or without a version are ignored');
  const table = { 0: MIGRATIONS[0], 1: (o) => ({ ...o, v: 2, extra: 'x' }), 2: (o) => ({ ...o, v: 3, more: 1 }) };
  const m3 = migrate({ v: 0, seed: 1 }, 3, table); ok(m3 && m3.v === 3 && m3.extra === 'x' && m3.more === 1, 'migrations chain one step at a time (v0 -> v3)');
  ok(migrate({ v: 1 }, 3, { 1: () => ({ v: 7 }) }) === null && migrate({ v: 1 }, 3, {}) === null && migrate({ v: 1 }, 2, { 1: () => { throw new Error('x'); } }) === null, 'a broken migration step fails safely');
  // v1 (a per-seed random world) -> v2 (the one world)
  const v1 = {
    v: 1, seed: 2026, saved: 1700000000000, octo: { x: 120.5, z: -33.25, heading: 1.2, health: 61.5, energy: 40 }, run: 812.4, sea: true,
    shells: { n: 3, o: [4, 9, 12], r: ['r1_2_s3'] }, babies: ['0', 'r4_4_b1'],
    inv: { counts: { crab: 2, kelp: 3, shield: 1 }, seen: ['crab', 'kelp', 'shield'], made: ['shield'] },
    fx: { buff: { shield: 12.5, jar: 0, kelp: 40, mimic: 0, feast: 0 }, ink: 2, venom: true },
    dens: [{ x: 10, z: 20 }], got: ['o12', 'o40'], explored: [50005000],
    env: { t: 0.62, abs: 900, kind: 'rain', target: 'storm', timer: 55, heat: 0, rain: 0.8, dark: 0.3 },
  };
  const mv = readSaveText(JSON.stringify(v1));
  ok(mv && mv.v === 22 && mv.fresh === true && mv.seed === WORLD && mv.octo.x === null && mv.octo.z === null && mv.journal.tab === 'bag' && mv.decor.length === 0 && mv.carry === null && mv.lv.st.home === false && mv.lv.st.grotto === false && Array.isArray(mv.lv.st.rare), 'a v1 save loads into the one world with no position (a fresh start is picked)');
  ok(mv.inv.counts.crab === 2 && mv.inv.counts.kelp === 3 && mv.inv.counts.shield === 1 && mv.fx.ink === 2 && mv.fx.venom === true && mv.fx.buff.kelp === 40 && mv.fx.buff.tonic === 0, 'v1: the satchel, ink, venom and effects are kept');
  ok(mv.shells.n === 3 && mv.babies.length === 2 && mv.octo.health === 61.5 && mv.octo.energy === 40 && mv.run === 812.4 && mv.sea === true && mv.env.kind === 'rain', 'v1: armour, baby tally, health, clock and weather are kept');
  ok(mv.dens.length === 0 && mv.got.length === 0 && mv.explored.length === 0 && mv.shells.o.length === 0 && mv.shells.r.length === 0, 'v1: everything tied to the old random map is dropped');
  ok(JSON.stringify(validateSave(mv)) === JSON.stringify(mv), 'a migrated v1 save is stable under validation');
  const badV1 = ['{"v":1}', '{"v":1,"seed":5,"octo":{"x":"a","z":1}}', '{"v":1,"seed":-1,"octo":{"x":1,"z":1}}', '{"v":1,"seed":5,"octo":{"x":1e12,"z":1}}', '{"v":1,"seed":5}'];
  ok(badV1.every((t) => readSaveText(t) === null), 'damaged v1 saves are still refused');
  const weird = { ...v1, inv: 'x', fx: 7, babies: 'many', shells: null, env: [] }; ok(readSaveText(JSON.stringify(weird)) !== undefined, 'odd field types in a v1 save never throw');
  // v2 -> v3 (levels & badges)
  { const v3 = { ...fixture(), v: 3, fx: { ...fixture().fx } }; delete v3.fx.lethal; delete v3.lv.st.kills; delete v3.lv.st.bigKill; const m = readSaveText(JSON.stringify(v3));
    ok(m && m.v === 22 && m.fx.lethal === false && m.lv.st.kills === 0 && m.lv.st.bigKill === 0 && m.lv.xp === 200 && m.fx.venom === true && m.octo.x === null && m.journal.seen.length === 0 && m.decor.length === 0 && m.lv.st.home === false && m.lv.st.grotto === false && Array.isArray(m.lv.st.rare), 'a v3 save migrates: no lethal dose, no kills yet, empty journal, no decor, cave unfound, no secrets yet, everything else kept'); }
  { const v2 = { ...fixture(), v: 2 }; delete v2.lv; const m = readSaveText(JSON.stringify(v2));
    ok(m && m.v === 22 && m.lv.xp === 0 && m.lv.st.cells === 2 && m.lv.st.babies === 2 && m.lv.st.sea === true && m.lv.st.shells === 3 && m.lv.st.home === false && m.lv.st.grotto === false && Array.isArray(m.lv.st.rare) && m.octo.x === null, 'a v2 save migrates forward: level 1, what it already did counts towards badges (and a fresh start in the banded world)'); }
  { const v6 = { ...fixture(), v: 6, lv: { ...fixture().lv, st: { ...fixture().lv.st, grotto: true, home: false } } }; delete v6.decor; delete v6.carry;
    const m = readSaveText(JSON.stringify(v6));
    ok(m && m.v === 22 && m.decor.length === 0 && m.carry === null && m.lv.st.grotto === true && m.lv.st.home === false && Array.isArray(m.lv.st.rare) && m.octo.x === null, 'a v6 grotto save migrates: empty decor, nothing carried, cave flag kept'); }
  { const v7 = { ...fixture(), v: 7, decor: [{ id: 'pebble', x: 1, z: 2, rot: 0, denx: 0, denz: 0 }], carry: 'kelp', lv: { ...fixture().lv, st: { ...fixture().lv.st, grotto: true, home: true } } };
    const m = readSaveText(JSON.stringify(v7));
    ok(m && m.v === 22 && m.decor.length === 0 && m.inv.counts.pebble === 1 && m.inv.counts.kelp === 4 && m.carry === null && m.lv.st.grotto === true && m.lv.st.home === true && Array.isArray(m.lv.st.rare) && m.octo.x === null, 'a v7 den save migrates: pieces and carry come back to the satchel (v10), no secrets yet'); }
  { const w = fixture(); w.lv = { xp: -5, b: ['hax', 'sea'], st: { cells: 'x', biomes: ['<b>', 'desert'], babies: 1e12 } }; const c = validateSave(w);
    ok(c && c.lv.xp === 0 && c.lv.b.join() === 'sea' && c.lv.st.cells === 0 && c.lv.st.biomes.join() === 'desert' && c.lv.st.babies === 1e7, 'damaged level data is cleaned'); }
  // storage
  const mem = (init) => { const d = { ...init }; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; }, d }; };
  const st = mem({}); ok(loadSave(st) === null, 'no save: nothing loaded');
  ok(writeSave(f, st) && JSON.stringify(loadSave(st)) === JSON.stringify(f), 'write then load');
  st.d[SAVE_KEY] = '{{{ garbage'; ok(loadSave(st) === null && !(SAVE_KEY in st.d), 'a damaged save is dropped, not kept');
  st.d[SAVE_KEY] = JSON.stringify({ v: 23, seed: 1 }); ok(loadSave(st) === null && (SAVE_KEY in st.d), 'a save from a newer game is ignored but left alone');
  clearSave(st); ok(!(SAVE_KEY in st.d), 'clear removes it');
  { // a save left by the previous game under the old key is carried forward once, then the old key is forgotten
    const lg = mem({ [LEGACY_KEYS[0]]: JSON.stringify(v1) }), got = loadSave(lg);
    ok(got && got.v === 22 && got.fresh && got.inv.counts.crab === 2 && !(LEGACY_KEYS[0] in lg.d) && JSON.parse(lg.d[SAVE_KEY]).v === 22, 'a legacy v1 save in storage migrates, is re-saved under the new key and the old one is removed');
    const lg2 = mem({ [LEGACY_KEYS[0]]: '{broken' }); ok(loadSave(lg2) === null && !(LEGACY_KEYS[0] in lg2.d), 'a damaged legacy save is dropped');
    const lg3 = mem({ [SAVE_KEY]: JSON.stringify(f), [LEGACY_KEYS[0]]: JSON.stringify(v1) }); ok(loadSave(lg3).octo.x === f.octo.x, 'a current save wins over a legacy one');
  }
  ok(writeSave(f, { setItem() { throw new Error('quota'); } }) === false && loadSave({ getItem() { throw new Error('denied'); } }) === null, 'unavailable storage never throws');
  // transfer codes
  const code = await encodeCode(f);
  ok(/^OCTO1-[0-9a-f]{8}-[A-Za-z0-9_-]+$/.test(code), `a code is plain text (${code.length} chars)`);
  ok(JSON.stringify(await decodeCode(code)) === JSON.stringify(f), 'a code decodes to the same save');
  ok(JSON.stringify(await decodeCode(`  ${code}\n`)) === JSON.stringify(f), 'surrounding spaces are fine');
  const flip = code.slice(0, -6) + (code.at(-6) === 'A' ? 'B' : 'A') + code.slice(-5);
  const bads = ['', 'hello', code.slice(0, 20), code.slice(0, -4), flip, code.replace('OCTO1', 'OCTO2'), 'OCTO1-00000000-AAAA', code + '!!', 'OCTO0-' + code.slice(6)];
  const res = await Promise.all(bads.map((b) => decodeCode(b)));
  ok(res.every((r) => r === null), 'damaged, tampered, truncated or foreign codes are all refused');
  const bigCode = await encodeCode(validateSave(big)); ok(bigCode.length < 40000, `even a very full save makes a manageable code (${bigCode.length} chars)`);
  ok(!/[0-9]{9,}@|mail|user|name|ip/.test(JSON.stringify(f).replace(/"[a-z]*"\s*:/g, '')) && !('name' in f) && !('email' in f), 'the save carries no personal data');
  {
    const v13 = fixture(); v13.v = 13; delete v13.pearls; delete v13.chest; delete v13.armour; delete v13.pearlGot;
    const m = readSaveText(JSON.stringify(v13));
    ok(m && m.v === 22 && m.pearls === 0 && m.chest.length === 0 && m.armour.owned.join() === 'none' && m.armour.equipped === 'none' && m.pearlGot.length === 0 && m.abilities.inkCannon === 0 && m.rangeBest === 0 && m.octo.x === 120.5, 'a v13 save gains an empty pearl wallet, chest and armour');
    ok(JSON.stringify(validateSave(m)) === JSON.stringify(m), 'a migrated v13 save is stable under validation');
    const wildP = fixture();
    wildP.pearls = -8; wildP.chest = [{ id: 'kelp', n: 3 }, { id: 'nope', n: 4 }, { id: 'kelp', n: 2 }, { id: 'pebble', n: 0 }];
    wildP.armour = { owned: ['light', 'nope', 'heavy', 'light'], equipped: 'medium' };
    wildP.pearlGot = ['pearl0', 'nope', 'pearl0', 'pearl12', 'pearl'];
    wildP.feel = { firsts: ['kinder', 'kinder', 'nope'], intro: false };
    const cp = validateSave(wildP);
    ok(cp.pearls === 0 && cp.chest.length === 1 && cp.chest[0].id === 'kelp' && cp.chest[0].n === 5 && cp.armour.owned.join() === 'none,light,heavy' && cp.armour.equipped === 'none' && cp.pearlGot.join() === 'pearl0,pearl12' && cp.feel.firsts.join() === 'kinder', 'bad pearls, chest stacks, armour and picked pearls are cleaned');
    const v14 = fixture(); v14.v = 14; delete v14.abilities; delete v14.rangeBest;
    const up15 = readSaveText(JSON.stringify(v14));
    ok(up15 && up15.v === 22 && up15.abilities.inkCannon === 0 && up15.abilities.bubbleCannon === 0 && up15.abilities.superBurst === 0 && up15.rangeBest === 0 && up15.pearls === 0 && up15.octo.x === 120.5, 'a v14 save gains locked abilities and a zero best score');
    ok(JSON.stringify(validateSave(up15)) === JSON.stringify(up15), 'a migrated v14 save is stable under validation');
    const wildA = fixture();
    wildA.abilities = { inkCannon: 9, bubbleCannon: -2, superBurst: 1.8, extra: 4 };
    wildA.rangeBest = 50000;
    const ca = validateSave(wildA);
    ok(ca.abilities.inkCannon === 3 && ca.abilities.bubbleCannon === 0 && ca.abilities.superBurst === 1 && ca.rangeBest === 9999 && !('extra' in ca.abilities), 'ability levels clamp to 0–3 and the best score caps at 9999');
    const v15 = fixture(); v15.v = 15; delete v15.plotDecor;
    const up16 = readSaveText(JSON.stringify(v15));
    ok(up16 && up16.v === 22 && Array.isArray(up16.plotDecor) && up16.plotDecor.length === 0 && up16.abilities.inkCannon === 0 && up16.decor.length === 0 && up16.octo.x === 120.5, 'a v15 save gains an empty home-decor list and keeps den decor');
    ok(JSON.stringify(validateSave(up16)) === JSON.stringify(up16), 'a migrated v15 save is stable under validation');
    const wildD = fixture();
    wildD.plotDecor = ['jellyLantern', 'nope', 'jellyLantern', 'miniFountain', 3];
    ok(validateSave(wildD).plotDecor.join() === 'jellyLantern,miniFountain', 'home decor keeps known ids once and drops the rest');
    const aged = { ...fixture(), v: 17 };
    delete aged.caseFile;
    aged.missions = { met: ['sea', 'bush'], states: { ocean_first_den: 'completed', ocean_night_glow: 'completed', ocean_baby_tide: 'completed', bush_predator_deter: 'completed' }, progress: {}, pinned: null, perks: [], trophies: [], nextNpc: null, nextFrom: null };
    const agedUp = readSaveText(JSON.stringify(aged));
    ok(agedUp && agedUp.v === 22 && agedUp.caseFile.clues.join() === 'sea,bush' && JSON.stringify(agedUp.caseFile.numbers) === JSON.stringify(makeNumbers(WORLD)) && agedUp.caseFile.revealed === false, 'a v17 save migrates to 18 with numbers for its seed and clues already earned');
    const keptNums = { sea: 9, shore: 8, town: 7, bush: 6, outback: 5, waste: 4 };
    const keptFile = { clues: ['waste', 'sea', 'shore', 'town', 'bush', 'outback'], numbers: keptNums, revealed: true };
    const keptSave = { ...fixture(), caseFile: keptFile };
    const keptBack = readSaveText(JSON.stringify(keptSave));
    ok(keptBack && JSON.stringify(keptBack.caseFile.numbers) === JSON.stringify(keptNums) && keptBack.caseFile.revealed === true && keptBack.caseFile.clues.length === 6, 'stored numbers and a finished reveal survive a save and load');
    const damaged = { ...fixture(), caseFile: { clues: ['sea', 'sea', 'nope', 'bush'], numbers: { sea: 1, shore: 1 }, revealed: true } };
    const repaired = validateSave(damaged);
    ok(repaired && repaired.caseFile.clues.join() === 'sea,bush' && repaired.caseFile.revealed === false && JSON.stringify(repaired.caseFile.numbers) === JSON.stringify(makeNumbers(WORLD)), 'damaged case file data is repaired, not refused');
    const code = await encodeCode(keptBack);
    ok(JSON.stringify((await decodeCode(code)).caseFile) === JSON.stringify(keptBack.caseFile), 'a transfer code carries the case file');
    const v18 = { ...fixture(), v: 18 };
    delete v18.factoryUnlocked;
    const up18 = readSaveText(JSON.stringify(v18));
    ok(up18 && up18.v === 22 && up18.factoryUnlocked === false && up18.caseFile.revealed === false && up18.factoryInterior.valves.join() === 'false,false,false' && up18.factoryInterior.complete === false && up18.factoryInterior.inside === false, 'a v18 save migrates to 20 with the door locked and an empty factory');
    const v19 = { ...fixture(), v: 19 };
    delete v19.factoryInterior;
    const up19 = readSaveText(JSON.stringify(v19));
    ok(up19 && up19.v === 22 && up19.factoryInterior.valves.join() === 'false,false,false' && up19.factoryInterior.parts.join() === 'false,false,false' && up19.factoryInterior.complete === false && up19.factoryInterior.vesperSaid === false && up19.factoryInterior.inside === false && up19.octo.x === 120.5, 'a v19 save migrates with an empty factory interior and keeps its place');
    const messyFactory = { ...fixture(), factoryUnlocked: true, caseFile: keptFile, factoryInterior: { valves: [true, 'no', 1], parts: [true, true, true], complete: true, vesperSaid: true, inside: true } };
    const fixedFactory = validateSave(messyFactory);
    ok(fixedFactory && fixedFactory.factoryInterior.valves.join() === 'true,false,false' && fixedFactory.factoryInterior.parts.join() === 'true,true,true' && fixedFactory.factoryInterior.complete === false && fixedFactory.factoryInterior.vesperSaid === false && fixedFactory.factoryInterior.inside === true, 'a damaged factory interior is repaired, and complete only when all six are done');
    const revealed18 = { ...fixture(), v: 18, caseFile: keptFile };
    delete revealed18.factoryUnlocked;
    const keptDoor = readSaveText(JSON.stringify(revealed18));
    ok(keptDoor && keptDoor.v === 22 && keptDoor.factoryUnlocked === false && keptDoor.caseFile.revealed === true && keptDoor.caseFile.clues.length === 6, 'a revealed v18 Case File keeps its clues and stays locked');
    const openSave = { ...fixture(), caseFile: keptFile, factoryUnlocked: true };
    const openBack = validateSave(openSave);
    ok(openBack && openBack.factoryUnlocked === true && openBack.v === 22, 'an unlocked v19 save stays unlocked when the Case File is revealed');
    const openCode = await encodeCode(openBack);
    ok((await decodeCode(openCode)).factoryUnlocked === true, 'a transfer code carries the unlocked door');
    for (const bad of ['yes', 1, null, undefined]) {
      const d = { ...fixture(), factoryUnlocked: bad };
      if (bad === undefined) delete d.factoryUnlocked;
      ok(validateSave(d).factoryUnlocked === false, 'a damaged factoryUnlocked value becomes false');
    }
    const earlyDoor = { ...fixture(), factoryUnlocked: true, caseFile: { ...emptyCaseFile(WORLD), revealed: false } };
    ok(validateSave(earlyDoor).factoryUnlocked === false, 'the door cannot stay unlocked before the Case File is revealed');
  }
}

{
  ok(CLUES.length === 6 && CLUES.map((c) => c.elder).join() === 'sea,shore,town,bush,outback,waste', 'six clues, one per elder, in journey order');
  const titles = ['The reef feels odd', 'A strange film on the tide', 'Something in the creek', 'Odd fungi by the river', 'A dark trickle from the north', 'Vesper\'s analysis'];
  const missions = ['ocean_baby_tide', 'shore_lighthouse_view', 'town_pollen_brew', 'bush_predator_deter', 'outback_feast_craft', 'waste_drain_secret'];
  const shapes = ['circle', 'triangle', 'square', 'star', 'diamond', 'hexagon'];
  ok(CLUES.every((c, i) => c.title === titles[i] && c.mission === missions[i] && c.shape === shapes[i] && c.shapeName === shapes[i] && c.text && c.line), 'each clue names its final mission, shape and words');
  const n45 = makeNumbers(45);
  ok(JSON.stringify(n45) === JSON.stringify(makeNumbers(45)), 'makeNumbers(45) is stable across calls');
  const digits = Object.values(n45);
  ok(digits.length === 6 && new Set(digits).size === 6 && digits.every((d) => Number.isInteger(d) && d >= 1 && d <= 9), 'seed 45 gives six different digits from 1 to 9');
  ok(JSON.stringify(makeNumbers(45)) !== JSON.stringify(makeNumbers(7)), 'different seeds can give different numbers');
  const early = emptyCaseFile(45);
  ok(syncClues(early, { states: { ocean_first_den: 'completed', ocean_night_glow: 'completed' } }).length === 0, 'the first or second mission earns no clue');
  ok(syncClues(early, { states: { ocean_baby_tide: 'completed' } }).join() === 'sea' && syncClues(early, { states: { ocean_baby_tide: 'completed' } }).length === 0, 'syncClues adds exactly the finished final mission, once');
  ok(earnedClues({ states: { chain_reef_relay: 'completed', finale_octo_council: 'completed', shore_shell_shield: 'completed' } }).length === 0, 'the relay, the finale and an early tale earn nothing');
  const messy = cleanCaseFile({ clues: ['town', 'town', 'nope', 'sea'], numbers: { sea: 4 }, revealed: true }, 45, { states: { bush_predator_deter: 'completed' } });
  ok(messy.clues.join() === 'town,sea,bush' && messy.revealed === false && JSON.stringify(messy.numbers) === JSON.stringify(makeNumbers(45)), 'cleanCaseFile drops unknown ids and duplicates, repairs numbers, and adds earned clues');
  ok(CODE_ORDER.join() === 'bush,sea,waste,shore,outback,town' && orderedCode(emptyCaseFile(45)) === [n45.bush, n45.sea, n45.waste, n45.shore, n45.outback, n45.town].join(''), 'orderedCode follows star, circle, hexagon, triangle, diamond, square');
  ok(!hasAllClues(early) && hasAllClues({ clues: ['sea', 'shore', 'town', 'bush', 'outback', 'waste'] }), 'hasAllClues needs every elder');
}

{
  const { ensureFactory } = await import('../src/world/factoryModel.js');
  const { checkLock, stepWheel, doorEdgePoint, DOOR_OPEN_ANGLE, canUseLock, cleanFactoryUnlocked, LOCK_SLOTS } = await import('../src/systems/factoryLock.js');
  const root = await ensureFactory();
  ok(!!root && root.name === 'factory_exterior', 'the factory model loads in Node');
  const door = root.getObjectByName('lock_door');
  const dp = door.position;
  ok(Math.abs(dp.x - 0.2) < 1e-3 && Math.abs(dp.y - 0.4) < 1e-3 && Math.abs(dp.z - 7.12) < 1e-3, 'the door hinge sits at (0.2, 0.4, 7.12)');
  let wheelsOk = true;
  for (let i = 0; i < 6; i++) {
    const slot = root.getObjectByName('lock_slot_' + i);
    const wheel = slot && slot.getObjectByName('lock_wheel_' + i);
    if (!wheel) wheelsOk = false;
  }
  ok(wheelsOk && LOCK_SLOTS.map((s) => s.shape).join() === 'circle,triangle,square,star,diamond,hexagon', 'six wheels sit in their slots, circle to hexagon');
  const file = emptyCaseFile(45);
  file.clues = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];
  const right = [3, 4, 8, 1, 2, 7];
  ok(!checkLock({ ...file, revealed: false }, right), 'the right wheels fail before the reveal');
  file.revealed = true;
  ok(canUseLock(file) && checkLock(file, right), 'seed 45 opens on 348127');
  ok(!checkLock(file, [1, 3, 7, 4, 2, 8]), 'typing the spoken code left to right does not open the door');
  ok([0, 1, 2, 3, 4, 5].every((i) => { const bad = right.slice(); bad[i] = (bad[i] + 1) % 10; return !checkLock(file, bad); }), 'any single wrong wheel fails');
  ok(!checkLock(file, [3, 4, 8]) && !checkLock(file, null) && !checkLock(file, ['3', '4', '8', '1', '2', '7']), 'a malformed code fails');
  const other = emptyCaseFile(7);
  other.clues = file.clues.slice();
  other.revealed = true;
  const otherWheels = LOCK_SLOTS.map((s) => other.numbers[s.elder]);
  ok(checkLock(other, otherWheels) && !checkLock(other, right), 'another seed uses its own numbers');
  ok(stepWheel([9, 0, 0, 0, 0, 0], 0, 1)[0] === 0 && stepWheel([0, 0, 0, 0, 0, 0], 1, -1)[1] === 9, 'wheels wrap from 9 to 0 and from 0 to 9');
  const shut = doorEdgePoint(0), swung = doorEdgePoint(DOOR_OPEN_ANGLE);
  ok(swung.z > shut.z, 'the open door free edge is further along +Z');
  ok(cleanFactoryUnlocked(true, file) === true && cleanFactoryUnlocked(true, { revealed: false }) === false, 'only a revealed Case File may keep the door unlocked');
}

{
  const { sellItems, sellQuote, sellLine, shopDiscount, pearlPrice, buyArmour, equipArmour, combinedArmour, moveStack, emptyArmour, cleanChest, PEARL_MAX, CHEST_SLOTS, SELL_PRICE, KEPT_ITEMS } = await import('../src/systems/market.js');
  const priced = Object.keys(SELL_PRICE);
  ok(ALL_ITEMS.every((id) => KEPT_ITEMS.includes(id) || priced.includes(id)) && KEPT_ITEMS.every((id) => !priced.includes(id)), 'every satchel item is either priced or kept');
  ok(priced.every((id) => { const p = SELL_PRICE[id]; return (p >= 1 && p <= 2) || (p >= 3 && p <= 5) || (p >= 8 && p <= 15); }), 'sell prices stay inside the common, uncommon and rare bands');
  const inv = new Inventory(); inv.add('kelp', 4);
  const q = sellQuote(inv, 'kelp', true);
  ok(q.ok && q.n === 4 && q.total === 4 && sellLine(q) === 'Sell 4 Kelp for 4 Pearls?', 'a sell quote names the stack and the pearl total');
  const one = sellItems(inv, 10, 'kelp', false);
  ok(one.ok && one.n === 1 && one.pearls === 11 && inv.count('kelp') === 3, 'selling one kelp pays one pearl');
  const rest = sellItems(inv, one.pearls, 'kelp', true);
  ok(rest.ok && rest.n === 3 && rest.total === 3 && inv.count('kelp') === 0, 'sell all pays for the rest of the stack');
  inv.add('den', 1);
  ok(sellItems(inv, 0, 'den', true).reason === 'kept' && inv.count('den') === 1, 'a quest item cannot be sold');
  ok(sellItems(new Inventory(), 0, 'nope', false).reason === 'unknown', 'an unknown id is refused');
  inv.add('pebble', 5);
  const full = sellItems(inv, PEARL_MAX, 'pebble', true);
  const some = sellItems(inv, PEARL_MAX - 2, 'pebble', true);
  ok(!full.ok && full.reason === 'full' && some.ok && some.n === 2 && some.pearls === PEARL_MAX && inv.count('pebble') === 3, 'a full wallet sells only as many as still fit');
  ok(shopDiscount(0) === 0 && shopDiscount(4) === 12 && shopDiscount(11) === 30, 'each rescued baby is 3% off, capped at 30%');
  ok(pearlPrice(300, 4) === 264 && pearlPrice(2200, 10) === 1540 && pearlPrice(1, 10) === 1 && pearlPrice(900, 0) === 900, 'pearl prices round up and never drop below 1');
  const poor = buyArmour(10, emptyArmour(), 'light', 0);
  ok(!poor.ok && poor.reason === 'poor' && poor.armour.owned.join() === 'none', 'armour is not bought without the pearls');
  const bought = buyArmour(1000, emptyArmour(), 'light', 4);
  ok(bought.ok && bought.cost === 264 && bought.pearls === 736 && bought.armour.equipped === 'none' && bought.armour.owned.join() === 'none,light', 'buying light armour does not equip it');
  ok(buyArmour(bought.pearls, bought.armour, 'light', 0).reason === 'owned', 'owned armour is not bought twice');
  const eq = equipArmour(bought.armour, 'light');
  const off = equipArmour(eq.armour, 'none');
  ok(eq.ok && eq.armour.equipped === 'light' && off.ok && off.armour.equipped === 'none' && !equipArmour(off.armour, 'heavy').ok, 'equip and unequip are free, and an unowned tier stays locked');
  ok(combinedArmour(0.06, 0, 0, 0) === 0.06 && combinedArmour(0.5, 0, 0, 0.1) === 0.6 && combinedArmour(0.8, 0.08, 0.08, 0.3) === 0.92, 'shop armour adds to the hidden shell armour inside the 0.92 cap');
  const bag = new Inventory(); bag.add('pebble', 5);
  const moved = moveStack(bag, [], 'pebble', 'in', false);
  const afterOne = bag.count('pebble');
  const allIn = moveStack(bag, moved.chest, 'pebble', 'in', true);
  const afterAll = bag.count('pebble');
  const back = moveStack(bag, allIn.chest, 'pebble', 'out', false);
  ok(moved.ok && moved.chest[0].n === 1 && afterOne === 4 && allIn.ok && allIn.chest[0].n === 5 && afterAll === 0 && back.ok && back.n === 1 && bag.count('pebble') === 1 && back.chest[0].n === 4, 'the chest moves one or a whole stack both ways');
  const packed = ALL_ITEMS.filter((id) => id !== 'pebble').slice(0, CHEST_SLOTS).map((id) => ({ id, n: 1 }));
  const blocked = moveStack(bag, packed, 'pebble', 'in', false);
  ok(CHEST_SLOTS === 24 && packed.length === 24 && !blocked.ok && blocked.reason === 'full' && bag.count('pebble') === 1, 'the chest holds 24 stacks and then refuses a new one');
  const cleaned = cleanChest([{ id: 'kelp', n: 2 }, { id: 'hax', n: 9 }, { id: 'kelp', n: 4 }]);
  ok(cleaned.length === 1 && cleaned[0].n === 6, 'unknown chest items are dropped and matching stacks merge');
}

// ================================================================ Coralhaven abilities and the target range
{
  const { buyPower, cooldownOf, staminaOf, addRangeScore, bestRange, emptyPowers, POWERS } = await import('../src/systems/powers.js');
  const { pearlPrice } = await import('../src/systems/market.js');
  ok(cooldownOf('inkCannon', 1) === 4 && cooldownOf('inkCannon', 2) === 3 && cooldownOf('inkCannon', 3) === 2 && cooldownOf('inkCannon', 0) === 0, 'Ink Cannon cooldowns are 4, 3 and 2 seconds');
  ok(cooldownOf('bubbleCannon', 1) === 3 && cooldownOf('bubbleCannon', 2) === 2.2 && cooldownOf('bubbleCannon', 3) === 1.5, 'Bubble Cannon cooldowns are 3, 2.2 and 1.5 seconds');
  ok(cooldownOf('superBurst', 1) === 6 && cooldownOf('superBurst', 2) === 5 && cooldownOf('superBurst', 3) === 4, 'Super Burst cooldowns are 6, 5 and 4 seconds');
  ok(staminaOf('superBurst', 1) === 20 && staminaOf('superBurst', 2) === 16 && staminaOf('superBurst', 3) === 12 && staminaOf('inkCannon', 1) === 0, 'Super Burst spends 20, 16 then 12 stamina');
  ok(pearlPrice(150, 0) === 150 && pearlPrice(150, 4) === 132 && pearlPrice(150, 12) === 105, 'the 150 Pearl price is 150, 132 and 105 with 0, 4 and 12 babies');
  const none = emptyPowers();
  const b0 = buyPower(150, none, 'inkCannon', 0, 1);
  const b4 = buyPower(132, none, 'inkCannon', 4, 1);
  const b12 = buyPower(105, none, 'inkCannon', 12, 1);
  ok(b0.ok && b0.cost === 150 && b0.pearls === 0 && b0.abilities.inkCannon === 1 && none.inkCannon === 0, 'buying Ink Cannon at full price does not touch the old block');
  ok(b4.ok && b4.cost === 132 && b12.ok && b12.cost === 105 && pearlPrice(200, 4) === 176 && pearlPrice(250, 12) === 175, 'shop prices use the same baby discount at 0, 4 and 12 rescued');
  const low = buyPower(500, { inkCannon: 1, bubbleCannon: 0, superBurst: 0 }, 'inkCannon', 0, 2);
  ok(!low.ok && low.reason === 'level' && low.need === 3 && low.abilities.inkCannon === 1, 'ability level 2 needs player level 3');
  const up = buyPower(500, { inkCannon: 1, bubbleCannon: 0, superBurst: 0 }, 'inkCannon', 0, 3);
  ok(up.ok && up.cost === 250 && up.abilities.inkCannon === 2, 'at player level 3 the Ink Cannon upgrade costs 250');
  const top = buyPower(900, up.abilities, 'inkCannon', 0, 5);
  ok(!top.ok && top.reason === 'level' && top.need === 6, 'ability level 3 needs player level 6');
  const poor = buyPower(100, none, 'bubbleCannon', 0, 1);
  ok(!poor.ok && poor.reason === 'poor' && poor.cost === 200 && poor.abilities.bubbleCannon === 0, 'a short wallet does not buy the Bubble Cannon');
  ok(buyPower(0, { inkCannon: 3, bubbleCannon: 3, superBurst: 3 }, 'superBurst', 0, 9).reason === 'max', 'level 3 cannot be bought again');
  ok(POWERS.superBurst.prices.join() === '250,400,700' && POWERS.bubbleCannon.prices.join() === '200,320,550', 'Bubble Cannon and Super Burst keep their listed prices');
  ok(addRangeScore(0, 'inkCannon') === 2 && addRangeScore(2, 'bubbleCannon') === 3 && addRangeScore(3, 'superBurst') === 3, 'Ink Cannon scores 2, Bubble Cannon scores 1, Super Burst scores 0');
  ok(bestRange(4, 9) === 9 && bestRange(9, 2) === 9 && bestRange(9999, 12000) === 9999, 'the best score only rises, and it caps at 9999');
}

// ================================================================ ink deterrence (t253u)
{
  const cloud = { x: 0, z: 0, r: 6.5, k: 1 };
  ok(cloudCovers(cloud, 0, 0) && cloudCovers(cloud, 6, 0) && !cloudCovers(cloud, 7, 0), 'a fully grown cloud covers its radius, not beyond');
  ok(cloudCovers(cloud, 7, 0, INK_NEAR) && !cloudCovers(cloud, 9, 0, INK_NEAR), '"near" reaches a little past the visible edge');
  ok(inkUnder([cloud], 4, 0) && !inkUnder([], 0, 0) && !inkUnder([{ x: 0, z: 0, r: 6.5, k: 0 }], 0, 0), 'inkUnder finds a covering cloud and ignores empty or ungrown ones');
  const inCloud = inkDeter('dog', 4, 0, 0, 0, [cloud]);
  ok(inCloud && inCloud.secs === INK_BLIND, 'a dog inside the cloud is deterred');
  const near = inkDeter('dog', 6.5 + INK_NEAR - 0.2, 0, 0, 0, [cloud]);
  ok(near, 'a dog just outside the visible edge is still near enough');
  ok(!inkDeter('dog', 12, 0, 0, 0, [cloud]), 'a dog well away from the cloud is not deterred');
  const crab = inkDeter('crab', 6.5 + INK_AQUA_NEAR - 0.2, 0, 0, 0, [cloud]);
  ok(crab && crab.secs === INK_AQUA_BLIND && crab.secs > INK_BLIND, 'a crab feels the cloud sooner and stays lost longer');
  const eagleOver = inkDeter('eagle', 20, 0, 0, 0, [cloud]);
  ok(eagleOver && eagleOver.secs === INK_BLIND, 'an eagle overhead loses sight when the octopus is under the cloud, even if the bird itself is not in it');
  ok(!inkDeter('eagle', INK_BIRD_RANGE + 2, 0, 0, 0, [cloud]), 'a far-off eagle is not affected by a cloud it cannot have been watching');
  ok(!inkDeter('dog', 20, 0, 0, 0, [cloud]), 'a land hunter far from the cloud is not deterred just because the octopus is under it');
  ok(!inkDeter('eagle', 15, 0, 20, 0, [cloud]), 'a bird does not lose sight if the octopus is outside the cloud');
  ok(!inkDeter('dog', 15, 0, 0, 0, [cloud]), 'a land hunter well outside the near-edge is not deterred');

  ok(AQUA.has('crab') && AQUA.has('gull') && FLYERS.has('eagle') && FLYERS.has('magpie') && FLYERS.has('kookaburra'), 'shore and flying kinds are classified');
}


// ================================================================ field journal, map cells, tabs (t254u)
{
  ok(TABS.join() === 'bag,journal,map,collection,missions' && ENTRIES.length >= 30, `journal has ${ENTRIES.length} entries and five satchel pages`);
  ok(ENTRIES.every((e) => e.title && e.note && e.how && e.glyph && ICON_IDS.includes(e.glyph)), 'every journal entry has a title, note, discovery rule and pictogram');
  ok(ENTRIES.every((e) => e.glyph !== 'shell' && !/toughen|armou?r|counter/i.test(e.note + e.title)), 'journal notes never mention hidden shell toughening or a baby counter');
  const J = new Journal();
  ok(!J.has('kelp') && J.seeItem('kelp') && J.has('kelp') && !J.seeItem('kelp'), 'a material is discovered once, then stays known');
  ok(J.seePred('dog') && J.has('dog') && J.seeHow('baby') && J.has('octo-baby') && J.seeHow('flower') && J.has('flower'), 'creatures, a baby and a flower can be discovered');
  J.tab = 'map';
  const snap = J.toJSON(), J2 = new Journal().load(snap);
  ok(J2.has('kelp') && J2.has('dog') && J2.tab === 'map' && J2.seen.size === J.seen.size, 'the journal round-trips through JSON');
  ok(new Journal().load({ seen: ['kelp', 'hax', 7], tab: 'nope' }).tab === 'bag' && !new Journal().load({ seen: ['hax'] }).has('hax'), 'junk journal data is cleaned');
  const c = exploreCell(120, -40), u = unpackCell(c);
  ok(u.ix === 1 && u.iz === -1, 'explored cells pack and unpack as 100 m tiles');
  ok(RARE.includes('jar') && RARE.includes('fungi'), 'rare collection portraits are defined');
}

{ // t257u group separation: a flock stacked on one spot spreads out; immovable agents stay put; no allocation surprises
  const flock = Array.from({ length: 6 }, () => ({ x: 5, z: 5, y: 2, r: 0.5 }));
  ok(minGap(flock) === 0, 'a stacked flock starts fully overlapped');
  for (let k = 0; k < 40; k++) separate(flock, { passes: 3 });
  ok(minGap(flock) > 0.95, `a stacked flock of gulls spreads apart (min gap ${minGap(flock).toFixed(2)})`);
  const rock = { x: 0, z: 0, r: 1, w: 0 }, pup = { x: 0.3, z: 0, r: 0.5 };
  for (let k = 0; k < 10; k++) separate([rock, pup]);
  ok(rock.x === 0 && rock.z === 0 && Math.hypot(pup.x, pup.z) > 1.45, 'weight 0 agents are never pushed; the other one moves away');
  const far = [{ x: 0, z: 0, r: 0.5 }, { x: 40, z: 40, r: 0.5 }];
  ok(separate(far) === 0 && far[0].x === 0 && far[1].x === 40, 'distant animals are left alone');
  const ring = Array.from({ length: 30 }, (_, i) => ({ x: Math.cos(i) * 0.4, z: Math.sin(i) * 0.4, r: 0.4 }));
  for (let k = 0; k < 60; k++) separate(ring, { passes: 3 });
  ok(minGap(ring) > 0.9, `a crowd of 30 settles without overlap (min gap ${minGap(ring).toFixed(2)})`);
}


{ // adaptive music: every place has a mood, and hunt tension only follows a real hunt
  ok(BIOMES.every((n) => ROOT[n] > 0 && MOOD[n] && MOOD[n].ratio && MOOD[n].fifth), 'every biome has a root and a mood');
  const m = new Music();
  const o = { x: 0, z: 0 };
  ok(m.huntLevel(null, o) === 0 && m.huntLevel([], o) === 0, 'no predators means no hunt layer');
  ok(m.huntLevel([{ state: 'idle', x: 0, z: 0 }, { state: 'alert', x: 0, z: 0 }], o) === 0, 'idle or alert animals do not raise the hunt layer');
  ok(m.huntLevel([{ state: 'chase', x: 0, z: 0 }], o) === 1, 'a chase on top of the octopus is full tension');
  ok(m.huntLevel([{ state: 'swoop', x: 25, z: 0 }], o) === 0.5, 'hunt tension falls off with distance');
  ok(m.huntLevel([{ state: 'dive', x: 50, z: 0 }], o) === 0, 'a hunt 50 m away is silent');
  ok(m.huntLevel([{ state: 'wander', x: 0, z: 0 }, { state: 'pounce', x: 10, z: 0 }], o) > 0.79, 'the nearest hunting predator wins');
  ok(m.enabled === true && m.toggle() === false && m.toggle() === true, 'the score can be toggled off and on');
}

{ // rare finds: deterministic per tile, rare, and each one can be met
  const { RARE_IDS, planTile, rareOpen } = await import('../src/systems/rares.js');
  const { SECRET_IDS } = await import('../src/systems/journal.js');
  const w = new WorldData(45), w2 = new WorldData(2026);
  const pile = (world) => {
    const all = [];
    for (let rz = 0; rz < 4; rz++) for (let rx = 0; rx < 4; rx++) all.push(...planTile(world, rx, rz));
    return all;
  };
  const a = pile(w), b = pile(w);
  ok(JSON.stringify(a) === JSON.stringify(b), 'rare spots do not move between asks');
  const far = planTile(w, 8, -2);
  ok(JSON.stringify(far) === JSON.stringify(planTile(w, 8, -2)), 'a far tile\'s secrets are deterministic');
  const count = (list) => { const n = {}; for (const s of list) n[s.id] = (n[s.id] || 0) + 1; return n; };
  const c = count(a), c2 = count(pile(w2));
  for (const id of RARE_IDS) {
    ok(c[id] >= 1 && c[id] <= 12, `the one world has a few ${id} (${c[id] || 0})`);
    ok(c2[id] >= 1 && c2[id] <= 12, `seed 2026 has a few ${id} (${c2[id] || 0})`);
  }
  ok(a.length < 40, `secrets stay rare on the original map (${a.length})`);
  ok(a.every((s) => s.x > -800 && s.x < 800 && s.z > -800 && s.z < 800), 'original-map secrets stay inside it');
  ok(!rareOpen('glowfrog', 0.1, 1) && rareOpen('glowfrog', 0.8, 0) && !rareOpen('moonrace', 0.2, 1) && rareOpen('moonrace', 0.9, 0), 'the frog and the race only happen at night');
  ok(!rareOpen('rainbloom', 0.9, 0.1) && !rareOpen('rainbloom', 0, 0.9, true) && rareOpen('rainbloom', 0, 0.9, false) && rareOpen('rainbloom', 0, 0.5) && rareOpen('gold', 0, 0) && rareOpen('ring', 0, 0), 'the desert flower opens only after rain stops; shells and the ring do not wait');
  const L = new Levels();
  ok(!L.did('rare', 'nope') && L.badges.size === 0, 'an unknown secret is ignored');
  L.did('rare', 'gold');
  ok(L.badges.has('sgold') && L.st.rare.has('gold') && L.toJSON().st.rare.join() === 'gold', 'finding a golden shell earns its badge and is saved');
  ok(!L.did('rare', 'gold') && L.badges.size === 1, 'the same secret is only earned once');
  for (const id of ['pearl', 'glowfrog', 'rainbloom', 'moonrace', 'ring']) L.did('rare', id);
  ok(['spearl', 'sfrog', 'sbloom', 'srace', 'sring'].every((id) => L.badges.has(id)), 'each secret has its own badge');
  ok(SECRET_IDS.length === 6 && SECRET_IDS.every((id) => ENTRIES.some((e) => e.id === id && e.glyph && ICON_IDS.includes(e.glyph))), 'each secret has a journal entry and a pictogram');
}
{ // den decorations: a ring of things, then a home
  const { denNear, planSpot, countAt, HOME_NEED, DECOR_MAX } = await import('../src/systems/decor.js');
  const dens = [{ x: 0, z: 0 }, { x: 20, z: 0 }];
  ok(denNear(dens, 1, 0)?.x === 0 && denNear(dens, 19, 0)?.x === 20 && denNear(dens, 8, 0) === null, 'only a nearby den counts');
  const list = [];
  for (let i = 0; i < HOME_NEED; i++) {
    const s = planSpot(list, dens[0], i * 0.4);
    ok(s, `spot ${i} around the den`);
    list.push({ id: 'pebble', ...s, denx: 0, denz: 0 });
  }
  ok(countAt(list, 0, 0) === HOME_NEED, 'four things make a dressed den');
  ok(planSpot(list, dens[0], 0), 'the ring still has room before the cap');
  while (list.length < DECOR_MAX) { const s = planSpot(list, dens[0], list.length); if (!s) break; list.push({ id: 'kelp', ...s, denx: 0, denz: 0 }); }
  ok(list.length === DECOR_MAX && planSpot(list, dens[0], 1) === null, 'a den holds only a dozen decorations');
  const L = new Levels();
  L.did('home');
  ok(L.badges.has('home') && L.st.home && L.toJSON().st.home === true, 'a dressed den earns the home badge and it is saved');
  ok(!L.did('home') && L.badges.size === 1, 'the home badge is only earned once');
}
{ // a decoration is picked up only after a deliberate stop, never by walking past
  const { Decor } = await import('../src/systems/decor.js');
  const THREE = await import('three');
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  const game = {
    scene, octopus: { x: 0, z: 0, moving: true, camoActive: false, alive: true, carried: null, tunnel: null, waterKind: null, heading: 0, group },
    world: { waterAt() { return false; }, heightAt() { return 1; } },
    abilities: { dens: [{ x: 0, z: 0 }] },
    inv: { count: () => 1, take: () => true, add() {} },
    levels: { did() {} },
    saveSoon() {},
  };
  const d = new Decor(game);
  d.list.push({ id: 'pebble', x: 0.12, z: 0, rot: 0, denx: 0, denz: 0, cool: 0 });
  d.update(1);
  ok(d.carry == null && d.list.length === 1, 'walking past a decoration does not pick it up');
  game.octopus.moving = false;
  d.update(0.6);
  ok(d.carry == null && d.list.length === 1, 'standing on a decoration does not pick it up');
  ok(d.interact() === true && d.carry === 'pebble' && d.list.length === 0, 'a beak nip picks the decoration up');
  d.carry = null; d.hold = 0; d.still = 0;
  d.list.push({ id: 'kelp', x: 0.1, z: 0, rot: 0, denx: 0, denz: 0, cool: 0 });
  game.octopus.camoActive = true;
  d.update(0.8);
  ok(d.carry == null && d.list.length === 1 && d.list[0].rot !== 0, 'camouflage turns a decoration instead of picking it up');
  ok(d.interact() === false, 'camouflage does not nip a decoration into the satchel');
}

{ // the reef: one grotto per seed, current only while swimming at sea
  const { grottoOf, flowAt } = await import('../src/systems/reef.js');
  const a = new WorldData(45), b = new WorldData(45), c = new WorldData(2026);
  const ga = grottoOf(a), gb = grottoOf(b), gc = grottoOf(c);
  ok(ga.x === gb.x && ga.z === gb.z && ga.r === 8, 'the grotto is the same place for the same seed');
  ok(Math.hypot(ga.x - gc.x, ga.z - gc.z) > 1, 'a different seed can hide the grotto somewhere else');
  ok(a.isSea(ga.x, ga.z) && c.isSea(gc.x, gc.z) && a.seaDepth(ga.x, ga.z) > 1, 'the grotto sits in the sea, deep enough to swim');
  const flow = { x: 0, z: 0 };
  flowAt(a, a.home.x, a.home.z, 1, flow);
  ok(flow.x === 0 && flow.z === 0, 'there is no current on land');
  flowAt(a, ga.x, ga.z, 0.1, flow);
  ok(flow.x === 0 && flow.z === 0, 'a resting octopus is not carried');
  flowAt(a, ga.x, ga.z, 0.8, flow);
  ok(Math.hypot(flow.x, flow.z) > 0.2 && Math.hypot(flow.x, flow.z) < 1.2, `a swimming octopus gets a soft current (${Math.hypot(flow.x, flow.z).toFixed(2)})`);
  a.marketCalm = { x: ga.x, z: ga.z, r: 6 };
  flowAt(a, ga.x, ga.z, 0.8, flow);
  ok(flow.x === 0 && flow.z === 0, 'a marked calm pool has no current');
  delete a.marketCalm;
  flowAt(a, ga.x, ga.z, 0.8, flow);
  ok(Math.hypot(flow.x, flow.z) > 0.2 && Math.hypot(flow.x, flow.z) < 1.2, 'leaving the calm pool brings the grotto current back');
  const L = new Levels();
  L.did('grotto');
  ok(L.badges.has('grotto') && L.st.grotto && L.toJSON().st.grotto === true, 'finding the grotto earns the quiet-cave badge and is saved');
  const inv = new Inventory();
  inv.add('anemone'); inv.add('coral');
  ok(inv.craft('glow-coral') && inv.count('glow') === 1 && inv.count('anemone') === 0, 'an anemone and coral make a reef light');
  inv.add('anemone'); inv.add('urchin');
  ok(inv.craft('glow-urchin') && inv.count('glow') === 2, 'an anemone and an urchin make one too');
  ok(new Journal().seeHow('grotto') === 1, 'the cave has a journal entry');
}

{ // houses, the hedge maze and the small places (pure plan; the meshes are built by the game)
  const { planPlaces, mazeReachable, rayDist, dailyKind, POI_IDS } = await import('../src/world/places.js');
  const w = worlds[WORLD], a = planPlaces(w), b = planPlaces(w);
  ok(JSON.stringify(a) === JSON.stringify(b), 'houses, the maze and the places do not move between asks');
  ok(a.homes.length >= 15, `enough pet doors to explore (${a.homes.length})`);
  ok(a.homes.every((h) => /^h\d+$/.test(h.id) && ['lounge', 'kitchen', 'laundry', 'hall'].includes(h.layout) && h.door && h.door.z > h.z), 'each house has a layout and a flap in front of it');
  const ids = new Set(a.homes.map((h) => h.id));
  ok(ids.size === a.homes.length, 'house ids are unique');
  ok(a.maze && mazeReachable(a.maze.walls), 'the hedge maze has a way to the middle');
  ok(rayDist(w, a.maze.x, a.maze.z) > 30, 'the maze is off the straight walk to the sea');
  ok(POI_IDS.every((id) => a.pois.some((p) => p.id === id)), `every small place is in the world (${a.pois.map((p) => p.id).join(', ')})`);
  const drain = a.pois.find((p) => p.id === 'drain');
  ok(drain && Math.hypot(drain.x - drain.x2, drain.z - drain.z2) > 40, 'the storm drain joins two streets');
  const day = dailyKind(new Date('2026-06-01T04:00:00Z'));
  ok(['critter', 'flower', 'door'].includes(day.kind) && dailyKind(new Date('2026-06-01T10:00:00Z')).kind === day.kind, 'the daily surprise is one of three and stays put for a Perth day');
  const L = new Levels();
  for (let i = 0; i < 5; i++) L.did('homevisit', 'h' + i);
  ok(L.badges.has('homes5') && !L.badges.has('homes15') && L.toJSON().st.homes.length === 5, 'five houses earn the first house badge and are saved');
  for (let i = 5; i < 15; i++) L.did('homevisit', 'h' + i);
  ok(L.badges.has('homes15'), 'fifteen houses earn the neighbourhood badge');
  ok(!L.did('homevisit', 'h0') && L.st.homes.size === 15, 'the same house is not counted twice');
  L.did('maze', false);
  ok(L.badges.has('maze') && !L.badges.has('mazewet'), 'reaching the middle dry does not earn the wet badge');
  L.did('maze', true);
  ok(L.badges.has('mazewet') && L.toJSON().st.maze === true && L.toJSON().st.mazewet === true, 'a wet crossing earns the second maze badge');
  for (const id of POI_IDS) L.did('poi', id);
  ok(L.badges.has('places') && L.toJSON().st.pois.length === POI_IDS.length, 'every small place earns the corner badge');
  L.did('rainbow'); L.did('secret');
  ok(L.badges.has('rainbow') && L.badges.has('secret'), 'rainbow dust and the hidden light are badges');
  const J = new Journal();
  ok(J.seeHow('place:home') && J.seeHow('place:lounge') && J.seeHow('place:maze') && J.seeHow('place:shed') && J.has('find-photo') === false && J.seeHow('place:photo') && J.has('find-photo'), 'houses, the maze and the places fill journal pages');
  ok(a.homes.every((hm) => hm.entry === hm.y && hm.door.y === hm.y), 'the pet flap and the interior entry use the house ground');
  for (const hm of a.homes) {
    const g = w.heightAt(hm.door.x, hm.door.z);
    ok(Math.abs(g - hm.door.y) <= 0.05, `flap is on the grass (${hm.id}: door ${hm.door.y.toFixed(2)}, ground ${g.toFixed(2)})`);
  }
}

{ // every house, suburb and farm, sits its front step on the terrain
  const lib = buildGeoLib();
  const m = new THREE.Matrix4();
  for (const seed of SEEDS) {
    const w = worlds[seed];
    ok(w.houses.length >= 20, `grounding covers the houses (seed ${seed}: ${w.houses.length})`);
    let farms = 0;
    for (const h of w.houses) {
      if (h.farm) farms++;
      const zF = h.z + h.d / 2;
      const step = w.heightAt(h.x, zF + 0.4);
      ok(Math.abs(step - h.y) <= 0.05, `front step is within 5 cm of the ground (seed ${seed}, y ${h.y.toFixed(2)}, ground ${step.toFixed(2)})`);
      for (const sx of [-1, 0, 1]) {
        const g = w.heightAt(h.x + sx, zF + 0.75);
        ok(Math.abs(g - h.y) <= 0.05, `step lip stays level (seed ${seed})`);
      }
      for (const sx of [-h.w / 2, h.w / 2]) {
        const g = w.heightAt(h.x + sx, zF);
        ok(h.y - g <= 0.15, `front corner is not above the ground (seed ${seed}, gap ${(h.y - g).toFixed(3)})`);
      }
      const prop = w.props.find((p) => p.kind === 'house' + h.variant && p.x === h.x && p.z === h.z);
      ok(prop && prop.fixedY === true && prop.y === h.y, 'the drawn house is fixed to the step');
      seat(w, lib.propGeo(prop.kind), instanceSpec('prop', prop.kind, prop), m);
      ok(Math.abs(m.elements[13] - h.y) < 1e-4, 'rendered step base is the house floor');
      const col = w.colliders.find((c) => c.kind === 'house' && c.x === h.x && c.z === h.z);
      ok(col && col.y === h.y, 'the house collider uses the same ground');
    }
    ok(farms >= 1, `farm houses are grounded too (seed ${seed}: ${farms})`);
  }
}

{ // a pet flap stands you clear of its own trigger
  const inn = flapInsideLocal();
  ok(inn.heading === 0 && inn.gap > 1 && inn.gap <= FLAP_STEP + 1e-9, `entry is inside the room, facing in (gap ${inn.gap.toFixed(2)} u)`);
  ok(inn.gap * 0.32 > 1.2 && inn.gap * 0.32 <= 1.5 + 1e-6, `entry is about 1.5 m inside (${(inn.gap * 0.32).toFixed(2)} m)`);
  ok(inn.z - inn.doorZ > 0.5, 'entry is outside the indoor mat');
  const out = flapOutside({ x: 3, z: 8 });
  ok(out.heading === 0 && Math.abs(out.x - 3) < 1e-9 && Math.abs(out.z - (8 + FLAP_STEP)) < 1e-9, 'exit is 1.5 m outside the flap, facing away');
  ok(Math.abs(FLAP_STEP * 0.32 - 1.5) < 1e-9 && FLAP_COOL === 1, 'the step is 1.5 m and the flap waits a second');
  ok(!flapAllows({ armed: false, cool: 0 }, true) && !flapAllows({ armed: true, cool: 0.4 }, true) && !flapAllows({ armed: true, cool: 0 }, false) && flapAllows({ armed: true, cool: 0 }, true), 'a flap fires only when it is armed, cooled down, and you are in it');
}

{ // multi-room houses, the lighthouse stair, bent roads
  const w = worlds[WORLD];
  const { planPlaces } = await import('../src/world/places.js');
  const plan = planPlaces(w);
  ok(plan.homes.every((h) => h.rooms && h.rooms.length >= 2 && h.rooms.length <= 3), 'each house is two or three rooms');
  ok(plan.homes.every((h) => h.rooms.every((r) => ROOM_KINDS.includes(r.kind)) && h.rooms[0].link == null && h.rooms[1].link === 'north' && (h.rooms.length < 3 || h.rooms[2].link === 'east')), 'rooms join north, then east');
  const again = planRooms(w.seed, 4);
  ok(JSON.stringify(again) === JSON.stringify(planRooms(w.seed, 4)) && again.length >= 2, 'a house plan does not change between visits');
  const shapes = new Set(plan.homes.map((h) => h.rooms.map((r) => r.kind).join('>')));
  ok(shapes.size >= 2, `houses are not all the same (${shapes.size} layouts)`);
  let peak = 0;
  for (let k = -8; k <= 8; k++) {
    ok(w.roadBow(120, k, false, false) === 0 || (((k % 4) + 4) % 4) !== 0, 'only every fourth street is straight');
    if ((((k % 4) + 4) % 4) === 0) ok(w.roadBow(40, k, true, true) === 0 && w.roadBow(-80, k, false, false) === 0, 'a straight street has no bow');
    for (let x = 0; x < 200; x += 3) peak = Math.max(peak, Math.abs(w.roadBow(1000 + x, k, false, false)));
  }
  ok(peak > 6, `a bent street leans (${peak.toFixed(1)})`);
  const feat = w.roadFeatures();
  ok(feat.deads.length >= 1, 'a suburb street ends in a cul-de-sac');
  for (const d of feat.deads) {
    ok(w.isRoad(d.x, d.z), 'the cul-de-sac bulb is road');
    ok(!w.isRoad(d.x - d.dir * (d.r + 16), d.z), 'the street does not continue past the bulb');
  }
  ok(feat.rb, 'the town has a roundabout');
  if (feat.rb) {
    const rb = feat.rb;
    ok(w.isRoad(rb.x + (rb.inner + rb.r) * 0.5, rb.z), 'the roundabout ring is road');
    ok(!w.isRoad(rb.x, rb.z), 'the roundabout island is not road');
  }
  let straight = false;
  {
    const P = 64;
    for (let k = -12; k <= 12 && !straight; k++) {
      if ((((k % 4) + 4) % 4) !== 0) continue;
      const z = w.roadOff.z + k * P;
      for (let x = -400; x <= 400 && !straight; x += 10) {
        if (w.biomes.weights(x, z)[1] <= 0.45) continue;
        if ([-14, -6, 0, 9, 14].every((d) => w.isRoad(x + d, z))) straight = true;
      }
    }
  }
  ok(straight, 'a town street still has a straight run a car can use');
  for (const hm of plan.homes) {
    ok(!w.isRoad(hm.x, hm.z) && !w.isRoad(hm.door.x, hm.door.z), `${hm.id} and its flap are off the street`);
    ok(Math.abs(w.heightAt(hm.door.x, hm.door.z) - hm.door.y) <= 0.05, `${hm.id} flap stays on the ground`);
  }
  const lh = w.landmarks.find((l) => l.kind === 'lighthouse');
  const tw = planTower(lh, w);
  ok(tw && tw.steps.length > 8, 'the lighthouse has a stair');
  for (let i = 1; i < tw.steps.length; i++) ok(tw.steps[i].y > tw.steps[i - 1].y + 0.4, 'each step is higher');
  ok(Math.hypot(tw.gap.x - lh.x, tw.gap.z - lh.z) > 3.6, 'the gap is outside the tower wall');
  ok(tw.top.y - lh.y >= 20, 'the stair climbs to the lamp');
  ok(Math.abs(w.heightAt(tw.gap.x, tw.gap.z) - lh.y) < 4, 'the gap sits on the ground by the tower');
  ok(Math.hypot(tw.gap.x - tw.steps[0].x, tw.gap.z - tw.steps[0].z) < 2.2, 'the gap meets the bottom step');
  for (const s of tw.steps) ok(Math.hypot(s.x - lh.x, s.z - lh.z) > 3.5, 'the route stays outside the wall');
  ok(tw.find.y >= tw.top.y && Math.hypot(tw.find.x - tw.top.x, tw.find.z - tw.top.z) < 0.8, 'the find sits on the top step');
  for (const s of tw.steps) ok(Math.abs(towerFloor(tw, s.x, s.z) - s.y) < 0.08, `the ramp matches step ${s.i}`);
  ok(nextPetIdle('nap', 4.6, 9, false) === 'stretch' && nextPetIdle('stretch', 1.3, 9, false) === 'groom' && nextPetIdle('groom', 2.4, 9, false) === 'nap', 'a pet naps, stretches, then grooms');
  ok(nextPetIdle('nap', 0.2, 1.2, false) === 'notice' && nextPetIdle('notice', 0.2, 1.0, false) === 'creep', 'a pet notices, then creeps in close');
  ok(nextPetIdle('creep', 3, 0.4, true) === 'nap' && nextPetIdle('notice', 1, 4, false) === 'nap', 'camouflage, or walking off, sends the pet back to a nap');
  const { starGeometry, fishGeometry } = await import('../src/systems/reef.js');
  const trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const star = starGeometry(), fish = fishGeometry();
  ok(trisOf(star) > 20 && trisOf(star) < 140, `a sea star is five thick arms (${trisOf(star)} tris)`);
  ok(trisOf(fish) > 20 && trisOf(fish) < 180 && fish.getAttribute('aWag'), `a reef fish is one low mesh with a tail (${trisOf(fish)} tris)`);
}

// ================================================================ people at the shore, perched birds, frame delta
{
  ok(frameDt(1 / 60) === 1 / 60 && frameDt(2) === 0.05 && frameDt(-1) === 0 && frameDt(NaN) === 0 && frameDt(undefined) === 0, 'a frame delta is capped at 50 ms and a bad one is dropped');
  ok(humanCanStep(0, 2) && humanCanStep(0.4, -0.2) && !humanCanStep(HUMAN_WADE + 0.2, -2) && !humanCanStep(0, 0.1), 'people can wade in the shallows and not on the sea floor or a dry hole');
  const scene = { add() {}, remove() {} };
  const shore = {
    // water covers the slope before the old 0.35 land wall, so a walker has to wade and then turn
    heightAt(x, z) { return 1.6 - Math.max(0, z) * 0.35; },
    seaDepth(x, z) { return Math.max(0, 0.85 - (1.6 - Math.max(0, z) * 0.35)); },
    resolve(x, z) { return { x, z }; },
    faceNormal() { return { x: 0, y: 1, z: 0 }; },
    night: 0, raining: false, weatherKind: 'clear', ink: null, bait: null,
  };
  const person = new Predator('human', 0, 0, shore, scene);
  person.heading = 0; person.state = 'wander';
  let maxD = 0, maxTurn = 0, prev = person.heading;
  for (let i = 0; i < 180; i++) {
    person.walkToward(0, 40, person.spec.walk, 1 / 30);
    maxD = Math.max(maxD, shore.seaDepth(person.x, person.z));
    const turn = Math.abs(angleDiff(prev, person.heading));
    if (i) maxTurn = Math.max(maxTurn, turn);
    prev = person.heading;
  }
  ok(maxD > 0.4 && maxD <= HUMAN_WADE + 0.05, `a person walking into the sea wades, then stops (depth ${maxD.toFixed(2)}, cap ${HUMAN_WADE})`);
  ok(maxTurn < 0.7, `turning back off the water is smooth (largest step ${maxTurn.toFixed(2)} rad, was a 1.2 snap)`);
  const stuck = new Predator('human', 0, 16, shore, scene);
  stuck.ignore = 99; stuck.state = 'groom'; stuck.timer = 40; stuck.heading = 0;
  const player = { x: 0, z: -40, alive: true, won: false, camoProtected: false, birdHidden: false, moving: false, visibility: 1, sprinting: false, damage() {} };
  const d0 = shore.seaDepth(stuck.x, stuck.z);
  stuck.update(1 / 30, player, shore);
  ok(stuck.y > shore.heightAt(stuck.x, stuck.z) + 1, `feet stay in the wade, not on the sea floor (y ${stuck.y.toFixed(2)}, floor ${shore.heightAt(stuck.x, stuck.z).toFixed(2)})`);
  for (let i = 0; i < 119; i++) stuck.update(1 / 30, player, shore);
  const d1 = shore.seaDepth(stuck.x, stuck.z);
  ok(d0 > 3 && d1 < d0 - 1, `a person already in deep water walks back out (${d0.toFixed(1)} -> ${d1.toFixed(1)})`);
  ok(stuck.wade <= 1 && stuck.sink < 0.2, 'the wade settles instead of popping the body under the surface');

  const farPlayer = { ...player, x: 200, z: 0 };
  const bird = (seed, x) => {
    const b = new Predator('magpie', x, 0, shore, scene);
    b.seed = seed; b.home = { x, z: 0 }; b.ignore = 99; b.state = 'perch'; b.alt = b.perchAlt; b.flightIn = 30; b.idleT = 0.2; b.idleHead = 0; b.phase = 1;
    return b;
  };
  const a = bird(0.2, 0), b = bird(4.8, 3);
  let varyA = 0, varyB = 0, wing = 0, differ = 0;
  const h0 = () => a.parts.head.rotation.y, w0 = a.parts.wings[0].rotation.z;
  for (let i = 0; i < 150; i++) {
    a.update(1 / 30, player, shore); b.update(1 / 30, player, shore);
    varyA = Math.max(varyA, Math.abs(h0() - 0));
    varyB = Math.max(varyB, Math.abs(b.parts.head.rotation.y));
    wing = Math.max(wing, Math.abs(a.parts.wings[0].rotation.z - w0));
    differ = Math.max(differ, Math.abs(a.idleHead - b.idleHead));
  }
  ok(a.state === 'perch' && b.state === 'perch', 'perched birds stay perched while the octopus is not close');
  ok(varyA > 0.2 && varyB > 0.15 && differ > 0.05, `idle heads move, and not in unison (magpie ${varyA.toFixed(2)}, other ${varyB.toFixed(2)}, apart ${differ.toFixed(2)})`);
  ok(wing > 0.05 || Math.abs(a.hopShift) > 0.02 || a.preen === 1 || a.wingFlick === 1, 'a near bird also preens, hops or flicks its wings');
  const statue = bird(1.3, 0); statue.x = 0; statue.home = { x: 0, z: 0 };
  for (let i = 0; i < 40; i++) statue.update(1 / 30, farPlayer, shore);
  ok(Math.abs(statue.idleHead) < 0.08 && statue.wingFlick === 0 && statue.state === 'perch', 'a distant perched bird stays still');
  const flyer = bird(2.2, 0);
  flyer.flightIn = 0.05; flyer.x = 0; flyer.z = 0; flyer.home = { x: 0, z: 0 }; flyer.perchOff = { x: 0, z: 0 };
  let flew = 0; const states = new Set();
  for (let i = 0; i < 150; i++) {
    flyer.update(1 / 30, player, shore); states.add(flyer.state);
    flew = Math.max(flew, Math.hypot(flyer.x - flyer.home.x, flyer.z - flyer.home.z));
  }
  ok(states.has('hopflight') && flew > 1.2 && flyer.state === 'perch', `a perched bird takes a short flight and lands again (went ${flew.toFixed(1)} u, ${[...states].join(',')})`);
}

// ================================================================ reef species keep their painted gradients
{
  ok(reefReady(), 'both reef GLBs loaded');
  const spread = (geo) => {
    const pos = geo.getAttribute('position');
    const col = geo.getAttribute('color');
    const box = geo.boundingBox;
    const mid = box ? (box.min.y + box.max.y) * 0.5 : 0;
    let lo = 1, hi = 0, top = 0, base = 0, nt = 0, nb = 0;
    const step = Math.max(1, Math.floor(pos.count / 500));
    for (let i = 0; i < pos.count; i += step) {
      const l = col.getX(i) * 0.299 + col.getY(i) * 0.587 + col.getZ(i) * 0.114;
      if (l < lo) lo = l;
      if (l > hi) hi = l;
      if (pos.getY(i) >= mid) { top += l; nt++; }
      else { base += l; nb++; }
    }
    return { lo, hi, top: nt ? top / nt : 0, base: nb ? base / nb : 0, pos: pos.count, col: col.count, item: col.itemSize };
  };
  for (const name of [...REEF_SPECIES_NAMES, REEF_CLUSTER_NAME]) {
    const geo = reefPiece(name);
    ok(!!geo, `${name} baked`);
    if (!geo) continue;
    const s = spread(geo);
    ok(s.col === s.pos && s.item === 3, `${name} color attribute matches vertices (${s.col}/${s.pos})`);
    ok(s.hi - s.lo > 0.2, `${name} keeps a colour gradient (${s.lo.toFixed(2)}–${s.hi.toFixed(2)})`);
  }
  for (const name of ['PillarCoralA', 'PillarCoralC', 'TubeSpongeYellowA', 'TubeSpongePurpleB', REEF_CLUSTER_NAME]) {
    const s = spread(reefPiece(name));
    ok(s.top > s.base + 0.05, `${name} is lighter at the top than the base (${s.top.toFixed(2)} vs ${s.base.toFixed(2)})`);
  }
  const tints = Object.values(CORALHAVEN_TINT).map((hex) => new THREE.Color(hex));
  for (const name of ['CoralArch', 'ReefPillar']) {
    const col = coralhavenPiece(name)?.base?.getAttribute('color');
    let bad = 0;
    const step = Math.max(1, Math.floor((col?.count || 1) / 600));
    for (let i = 0; col && i < col.count; i += step) {
      const hit = tints.some((t) => Math.abs(t.r - col.getX(i)) < 1e-4 && Math.abs(t.g - col.getY(i)) < 1e-4 && Math.abs(t.b - col.getZ(i)) < 1e-4);
      if (!hit) bad++;
    }
    ok(col && bad === 0, `${name} still uses the flat Coralhaven tint palette (${bad} stray samples)`);
  }
}

console.log(`unit checks passed (${checks} assertions).`);
