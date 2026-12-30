// =====================================================================
//  WorldData - the pure (no three.js) description of one generated world:
//  terrain height, terrain type, biomes, water sources, colliders and decoration spots.
//  Everything is derived from a seed so a world can be reproduced exactly (daily seed!).
//  Biome logic lives in biomes.js, the placement of each biome's props in areas.js.
// =====================================================================
import { Regions } from './regions.js';
import { CONFIG } from '../config.js';
import { makeNoise } from '../util/noise.js';
import { mulberry32, clamp, lerp, smoothstep } from '../util/rng.js';
import { BiomeField, B, BIOMES, COAST_KINDS, bandZw } from './biomes.js';
import { placeAreas } from './areas.js';
import { scatterGather } from './gather.js';
import { SHORE_Z, SPAN, EDGE, WALL, bandOfZ, ISLETS, ROCK, HAVEN, WALK_BOUNDS, clampToWalk, walkBox, isDryWasteland } from './bands.js';
import { EWOK_CAVE_SPECS, TUNNEL_LEN, resolveCaveWalls, caveLocal } from './ewokCaveSpots.js';
import { SEA_CAVE_SPECS, resolveSeaCaveWalls } from './seaCaveSpots.js';
import { hasBlenderLandscape, blenderLandscapeHeightAt } from './landscapeModel.js';
import { planVillage } from './villagePlan.js';
import { fitSolidColliders, orientBox } from './solidColliders.js';
import { addFactoryYardColliders } from './factoryColliders.js';

const ss = smoothstep;
void WALL;

export class Hash {
  constructor(cell = 16) { this.cell = cell; this.map = new Map(); }
  key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }
  add(x, z, reach, item) {
    const c = this.cell;
    const x0 = Math.floor((x - reach) / c), x1 = Math.floor((x + reach) / c);
    const z0 = Math.floor((z - reach) / c), z1 = Math.floor((z + reach) / c);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const k = this.key(ix, iz);
      let a = this.map.get(k);
      if (!a) { a = []; this.map.set(k, a); }
      a.push(item);
    }
  }
  at(x, z) { return this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) || EMPTY; }
  /** remove one item from every cell that holds it */
  drop(item) {
    for (const a of this.map.values()) {
      for (let i = a.length - 1; i >= 0; i--) if (a[i] === item) a.splice(i, 1);
    }
  }
}
const EMPTY = [];

/** Local-space test for an axis-aligned or yawed box. `pad` is added on both axes. */
export function boxHits(c, x, z, pad = 0) {
  let lx = x - c.x, lz = z - c.z;
  if (c.ca != null) {
    const dx = lx, dz = lz;
    lx = dx * c.ca - dz * c.cb;
    lz = dx * c.cb + dz * c.ca;
  }
  return Math.abs(lx) < c.hw + pad && Math.abs(lz) < c.hd + pad;
}

function pushOutBox(c, x, z, rad) {
  let lx = x - c.x, lz = z - c.z;
  if (c.ca != null) {
    const dx = lx, dz = lz;
    lx = dx * c.ca - dz * c.cb;
    lz = dx * c.cb + dz * c.ca;
  }
  const px = clamp(lx, -c.hw, c.hw), pz = clamp(lz, -c.hd, c.hd);
  const ddx = lx - px, ddz = lz - pz;
  const d = Math.hypot(ddx, ddz);
  if (d >= rad) return null;
  let nlx = lx, nlz = lz;
  if (d > 1e-5) { nlx = px + (ddx / d) * rad; nlz = pz + (ddz / d) * rad; }
  else if (c.terrace) { /* lifted onto the terrace top instead of shoved sideways */ }
  else {
    const ox = c.hw - Math.abs(lx), oz = c.hd - Math.abs(lz);
    if (ox < oz) nlx += Math.sign(lx || 1) * (ox + rad);
    else nlz += Math.sign(lz || 1) * (oz + rad);
  }
  if (c.ca != null) {
    return { x: c.x + nlx * c.ca + nlz * c.cb, z: c.z - nlx * c.cb + nlz * c.ca };
  }
  return { x: c.x + nlx, z: c.z + nlz };
}

/** 1 inside a house lot, falling smoothly to 0 across `blend` metres (chebyshev, so the corners stay level too) */
function housePadWeight(p, x, z) {
  const dx = x > p.x ? x - p.x : p.x - x;
  let ax = 0;
  if (dx > p.hx) { ax = (dx - p.hx) / p.blend; if (ax >= 1) return 0; }
  let az = 0;
  if (z < p.z0) { az = (p.z0 - z) / p.blend; if (az >= 1) return 0; }
  else if (z > p.z1) { az = (z - p.z1) / p.blend; if (az >= 1) return 0; }
  const t = ax > az ? ax : az;
  if (t <= 0) return 1;
  const u = 1 - t;
  return u * u * (3 - 2 * u);
}

const STILL = new Set(['puddle', 'dam', 'pond', 'tidepool', 'drip', 'aircon', 'trough', 'sludge']);


export class WorldData {
  constructor(seed = Math.floor(Math.random() * 1e9), cfg = CONFIG) {
    this.cfg = cfg;
    this.seed = seed >>> 0;
    this.rnd = mulberry32(this.seed ^ 0x9e3779b9);
    this.n = makeNoise(this.seed);
    this.half = cfg.worldSize / 2;
    this.areaScale = (cfg.worldSize / 800) ** 2;      // all "counts" in CONFIG are per 800 x 800 m, so density stays the same on bigger maps

    // --- the banded world (bands.js): the sea is always to the south (+z), the bands climb north to the ranges ---------
    this.rnd();                                                         // (kept: the old random sea angle, so the rest of the stream is unchanged)
    this.banded = true;
    this.angle = Math.PI / 2;
    this.dir = { x: 0, z: 1 };                                          // points TOWARDS the sea
    this.perp = { x: -this.dir.z, z: this.dir.x };                     // along the shoreline
    this.cStart = SHORE_Z - SPAN;
    this.cCoast = SHORE_Z;
    this.edge = EDGE;
    this.roadOff = { x: this.rnd() * 90, z: this.rnd() * 90 };

    this.carveHash = new Hash(16);
    this.padHash = new Hash(16);   // levelled house lots (see addHousePad)
    this.waterHash = new Hash(16);
    this.colHash = new Hash(12);
    this.centreHash = new Hash(32);
    this.creekHash = new Hash(24);
    this.waters = [];        // every static water source: {kind,x,z,r,H,carve}
    this.rain = [];          // moving rain clouds: {x,z,r,vx,vz}
    this.temp = [];          // temporary storm puddles (Environment adds / removes them)
    this.seasonal = [];      // sources that only exist at certain times: {kind,gate,x,z,r}
    this.gates = { dew: 0, wet: 0 };
    this.dryMult = 1; this.night = 0; this.weatherKind = 'clear'; this.gust = 0; this.raining = false;
    this.seaLevel = 0;       // tide: the Environment moves this a little (+-0.5) over time
    this.houses = [];
    this.ewokCaves = [];
    this.seaCaves = SEA_CAVE_SPECS;
    this.pads = [];          // {x,z,H,hx,z0,z1,blend} flat lots under houses, blended at the edge
    this.taps = [];          // visual props for drips / seeps / sprinklers / aircon
    this.sprinklers = [];
    this.colliders = [];     // circles {x,z,r} and boxes {x,z,hw,hd}  (+ optional climb/h/kind)
    this.props = [];         // visual props {kind,x,z,y,rot,s,...} (instanced per chunk by the view)
    this.hides = [];         // hiding places {x,z,r,kind}
    this.tunnels = [];       // squeeze-through gaps {a:{x,z},b:{x,z},kind,wet}
    this.shells = [];        // hidden collectible shells {x,z,y,got}
    this.babies = [];        // baby octopuses to rescue {id,x,z,y,kind,found}
    this.landmarks = [];     // {kind,x,z}
    this.gather = [];        // gatherable items {id,kind,x,z,y,rot,s} (see gather.js); far regions append theirs
    this.creek = [];         // creek centre-line nodes (every ~2.4 m)
    this.coast = null;

    this.regions = new Regions(this);
    this._makeCoast();
    this._makeCreek();
    this.biomes = new BiomeField(this);
    this._placeStart();
    this._placeWater();
    this._placeEwokCaves();
    // Lay the world out on the analytic terrain (the same heights tools/blender/export_world_heights.mjs baked the
    // landscape from), so every house lot, water carve and prop lands exactly where the Blender mesh expects it.
    this._placingOnAnalytic = true;
    this.freezeTerrain();                 // everything below is placed on the exact terrain mesh
    // On the steep snow slope, overlapping stream discs pull the carved bed away from the smoothed water height.
    // Seat the visible headwater ribbon just above the drawn bed so it neither floats nor sinks in.
    for (const p of this.creek) {
      if (!p.melt || p.H == null) continue;
      p.H = this.heightAt(p.x, p.z) + 0.08;
    }
    placeAreas(this);
    // gatherables (crabs, kelp, pebbles ...): their own random stream, so adding / tuning them never moves anything else
    const gr = mulberry32((seed ^ 0x6a7e51) >>> 0), e = 30;
    this.gather = scatterGather(this, gr, { rect: { x0: -this.half + e, x1: this.half - e, z0: -this.half + e, z1: this.half - e }, K: this.areaScale, decor: this.decor, waters: this.waters, prefix: 'o' });
    // Layout done: from here on the ground is the Blender landscape mesh (seed 45). Drop the cached analytic grid so
    // heightAt reads the sculpted surface that is drawn.
    this._placingOnAnalytic = false;
    if (this._grid) { this._grid = new Map(); this._tk = NaN; this._tt = null; }
    for (const p of this.creek) {
      if (!p.melt || p.H == null) continue;
      p.H = this.heightAt(p.x, p.z) + 0.08;
    }
    if (this.banded) {
      this._stripDryWasteland();
      this._clearCaveApproaches();
      this._seatHavenGather();
      this._keepRainInMap();
    }
    fitSolidColliders(this);
    this._wideCol = true;
    addFactoryYardColliders(this);
  }

  // ---------------- coordinates ----------------------------------------------------
  /** 0 at the start line, 1 at the shoreline (not warped). */
  progress(x, z) { return (x * this.dir.x + z * this.dir.z - this.cStart) / (this.cCoast - this.cStart); }
  /** metres along the shoreline (perpendicular to the sea direction) */
  lateral(x, z) { return x * this.perp.x + z * this.perp.z; }
  /** progress with an irregular coastline / biome borders. */
  tAt(x, z) {
    const n = this.n;
    const w = n.fbm(x * 0.0055 + 311, z * 0.0055 - 77, 3) * 0.04 + n.fbm(x * 0.0016 + 9, z * 0.0016 - 3, 2) * 0.03;
    const j = n.noise2(x * 0.04, z * 0.04) * 0.008;
    return this.progress(x, z) + w + j + this.shoreShift(x) / SPAN;
  }
  /**
   * metres the waterline moves inland (north, +) or out to sea (south, −).
   * A headland on the west, a sandy bay in the middle, a cove to the east — not one straight beach.
   */
  shoreShift(x) {
    const ss = smoothstep;
    const head = ss(-560, -400, x) * (1 - ss(-340, -200, x));
    const bay = ss(-210, -70, x) * (1 - ss(50, 190, x));
    const cove = ss(170, 270, x) * (1 - ss(390, 510, x));
    return -46 * head + 38 * bay + 26 * cove + 14 * Math.sin(x * 0.009 + 0.45);
  }
  /** meters from the shoreline along the sea direction (negative = on land) */
  distToSea(x, z) { return (this.tAt(x, z) - 1.0) * (this.cCoast - this.cStart); }
  get span() { return this.cCoast - this.cStart; }
  /** point on the (unwarped) shoreline at lateral position u */
  shorePoint(u, tt = 1) {
    const c = this.cStart + tt * this.span;
    return { x: this.dir.x * c + this.perp.x * u, z: this.dir.z * c + this.perp.z * u };
  }

  /** 0 by the sea and in the suburbs, rising through the outback to 0.6 in the wasteland: the land gets drier and harsher, silently */
  harshAt(x, z) {
    const t = this.progress(x, z);
    return 0.45 * ss(0.0, -0.3, t) + 0.15 * ss(-0.3, -0.45, t);
  }
  /** the band (bands.js index: 0 sea .. 5 wasteland) at x,z, using the same wandering borders as the biomes */
  bandAt(x, z) {
    if (this.tAt(x, z) > 1.0) return 0;
    const zw = bandZw(this.n, x, z);
    if (this.tAt(x, z) > 0.81) return 1;
    return Math.max(2, bandOfZ(zw));
  }
  /** metres past the inner edge of the land (west, east and north ranges); negative inside */
  edgeOut(x, z) { return Math.max(EDGE.west - x, x - EDGE.east, EDGE.north - z); }
  /** the soft wall: where the octopus (or anything that walks) may be. The foothills open out to the sculpted mountains. */
  clampToBounds(x, z, out = { x, z, hit: false }) {
    out.x = x; out.z = z; out.hit = false;
    if (!this.banded) return out;
    const b = WALK_BOUNDS;
    if (out.x < b.west) { out.x = b.west; out.hit = true; }
    else if (out.x > b.east) { out.x = b.east; out.hit = true; }
    if (out.z < b.north) { out.z = b.north; out.hit = true; }
    else if (out.z > b.sea) { out.z = b.sea; out.hit = true; }
    return out;
  }
  /** the big shell in the shallows where every game begins (the future Octo house) */
  get shell() { return this._shell; }

  // ---------------- coast stretches & the creek (decided first: no heights needed) -----------------
  _makeCoast() {
    const rnd = this.rnd;
    for (let i = 0; i < 5; i++) rnd();                                 // (the old random stretch widths: keep the stream in step)
    // one fixed shore, west to east: rocky headland | beach with dunes behind (the start) | river mouth + jetty | mangroves.
    // lateral u = -x, so the stretches run east to west in u.
    const segs = [{ kind: 1, a: -6000, b: -300 }, { kind: 3, a: -300, b: -110 }, { kind: 0, a: -110, b: 330 }, { kind: 2, a: 330, b: 6000 }];
    this.coast = { segments: segs, period: 1e6, shift: 0, estuaryU: -205, kinds: COAST_KINDS };
  }
  /** which stretch of coast is at lateral u: index into COAST_KINDS (dominant) */
  coastKindAt(u) { return this.biomes.coastKinds(u).reduce((best, v, i, arr) => (v > arr[best] ? i : best), 0); }
  /** lateral centre of the nearest stretch of the given kind (for tests / landmark placement) */
  coastCentre(kindName, near = 0) {
    const k = COAST_KINDS.indexOf(kindName), c = this.coast;
    let best = null;
    for (const s of c.segments) if (s.kind === k) for (const off of [-c.period, 0, c.period]) {
      const a = this.banded ? Math.max(s.a, -(EDGE.east - 50)) : s.a, b = this.banded ? Math.min(s.b, EDGE.east - 50) : s.b;   // (banded: the part of the stretch inside the ranges)
      const m = (a + b) / 2 + off + c.shift;
      if (best === null || Math.abs(m - near) < Math.abs(best - near)) best = m;
    }
    return best;
  }

  _makeCreek() {
    const rnd = this.rnd;
    const E = this.shorePoint(this.coast.estuaryU, 0.985);
    const mk = (S, T, amp, steps0) => {
      const len = Math.hypot(T.x - S.x, T.z - S.z) * 1.12;
      const steps = Math.max(8, Math.floor(len / 2.4));
      const p1 = rnd() * 6.28, p2 = rnd() * 6.28, f1 = rnd.range(6, 10), f2 = rnd.range(14, 20);
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const s = i / steps, env = Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.98 + 0.01)), 0.6);
        const m = amp * (Math.sin(s * f1 + p1) * 0.65 + Math.sin(s * f2 + p2) * 0.35) * env;
        pts.push({ x: lerp(S.x, T.x, s) + this.perp.x * m, z: lerp(S.z, T.z, s) + this.perp.z * m, s });
      }
      return pts;
    };
    // the river rises at the foot of the northern ranges and winds south through every band to the estuary
    const S = { x: 40 + rnd.range(-30, 30), z: EDGE.north + 40 };
    let main = mk(S, E, 68);
    // a tributary from the bush wetland that joins the main river out in the farmland
    const j = main[Math.floor(main.length * 0.62)];
    rnd();
    const S2 = { x: -230, z: -150 };
    const trib = mk(S2, j, 30);
    // Extend the main river upstream from the wasteland source into the snow on the northern ranges.
    // Existing nodes stay put; only new headwater nodes are prepended, then s is renormalised.
    {
      const head = main[0];
      const snowZ = -824;
      const span = head.z - snowZ;
      const steps = Math.max(6, Math.round(span / 2.4));
      const extra = [];
      for (let i = steps; i >= 1; i--) {
        const t = i / steps;
        const z = head.z - span * t;
        const x = head.x + Math.sin(t * 4.6) * 7 * Math.sin(Math.PI * t);
        extra.push({ x, z, s: 0, melt: true });
      }
      main = extra.concat(main);
      let total = 0;
      const lens = [0];
      for (let i = 1; i < main.length; i++) {
        total += Math.hypot(main[i].x - main[i - 1].x, main[i].z - main[i - 1].z);
        lens.push(total);
      }
      for (let i = 0; i < main.length; i++) main[i].s = total ? lens[i] / total : 0;
      this.creekMelt = { x: main[0].x, z: main[0].z };
    }
    this.creek = main; this.creekTrib = trib;
    for (const list of [main, trib]) {
      // Keep the original every-third-node hash samples: prepended melt nodes shift indices by 73.
      const off = list === main ? Math.max(0, list.findIndex((p) => !p.melt)) : 0;
      list.forEach((p, i) => {
        const oi = i - off;
        if (oi >= 0 ? oi % 3 === 0 : i % 3 === 0) this.creekHash.add(p.x, p.z, 26, p);
      });
    }
  }
  /** metres to the nearest creek centre line (1e9 when far) */
  creekDist(x, z) {
    const list = this.creekHash.at(x, z);
    let best = 1e9;
    for (let i = 0; i < list.length; i++) { const p = list[i]; const d = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z); if (d < best) best = d; }
    return best > 1e8 ? 1e9 : Math.sqrt(best);
  }
  /** creek progress s (0 source .. 1 mouth) at the nearest node (only valid when close) */
  creekS(x, z) {
    const list = this.creekHash.at(x, z); let best = 1e9, s = 0;
    for (const p of list) { const d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < best) { best = d; s = p.s; } }
    return s;
  }
  /** distance to the flowing centre line and the local half-width, or null when far. Visual only: physics still uses the discs. */
  creekSpan(x, z) {
    const list = this.creekHash.at(x, z);
    let best = 1e9, r = 0;
    for (let n = 0; n < list.length; n++) {
      const p = list[n];
      const arr = p.arm ? this.creekTrib : this.creek;
      if (!arr || p.i == null) continue;
      const i0 = Math.max(0, p.i - 3), i1 = Math.min(arr.length - 2, p.i + 3);
      for (let i = i0; i <= i1; i++) {
        const a = arr[i], b = arr[i + 1];
        if (a.r == null || b.r == null) continue;
        const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
        let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
        if (d < best) { best = d; r = a.r + (b.r - a.r) * t; }
      }
    }
    return best < 40 ? { d: best, r } : null;
  }

  // ---------------- terrain height -------------------------------------------------
  /** terrain before water carving */
  baseHeight(x, z) {
    const n = this.n;
    const w = this.biomes.weights(x, z);
    const tw = this.tAt(x, z);
    const u = this.lateral(x, z);
    const hills = ss(0.46, 0.6, tw);
    const amp = w[B.suburb] * 0.8 + w[B.town] * 0.45 + w[B.farm] * 1.9 + w[B.bush] * (3.4 + 5.2 * hills) + w[B.riverbank] * 1.6 +
      w[B.wetland] * 0.5 + w[B.dunes] * 2.4 + w[B.beach] * 0.9 + w[B.headland] * 7.5 + w[B.estuary] * 0.3 + w[B.sea] * 0.8 + w[B.desert] * 1.6 + w[B.rainforest] * (3.4 + 5.2 * hills) + w[B.mudflat] * 0.22 + w[B.wasteland] * 1.1;   // a rainforest gully keeps the bush hills' shape
    const low = w[B.wetland] + w[B.estuary] + w[B.mudflat] * 0.9;
    const cd = this.creekDist(x, z);
    // (the fine ground ripple is ironed out along the creek bed, so the water surface never hangs over a bump)
    let h = lerp(2.3, 1.1, low) + amp * (n.fbm(x * 0.011, z * 0.011, 4) + 1) * 0.95 + 0.22 * n.noise2(x * 0.13, z * 0.13) * (1 - low * 0.6) * (cd < 14 ? 0.25 + 0.75 * ss(3, 14, cd) : 1);
    // creek valley: the banks slope gently down to the water
    if (cd < 30) h -= 0.5 * (1 - ss(5, 30, cd)) * (1 - low);
    // ---- the shore: each stretch of coast has its own profile ------------------------------
    const coast = ss(0.76, 0.82, tw);
    if (coast > 0) {
      const ck = this.biomes.coastKinds(u);
      // beach (+ dunes behind): ridges, then a gentle slope into the sea
      let hb = h + ss(0.8, 0.84, tw) * (1 - ss(0.88, 0.95, tw)) * 3.0 * Math.pow(1 - Math.abs(n.noise2(x * 0.028 + 5, z * 0.028 - 9)), 2);
      hb = lerp(hb, 1.5 - 15 * (tw - 0.9), ss(0.84, 0.95, tw));
      // mangrove wetland: low, flat, muddy; shallow for a long way
      let hm = lerp(h, 0.75 - 4 * (tw - 0.9) + 0.1 * n.noise2(x * 0.2, z * 0.2), ss(0.8, 0.9, tw)) - 14 * ss(1.05, 1.3, tw);
      // headland: high ground, a cliff, a rocky shelf with pools, then deep water
      let hh = lerp(h, 0.55 + 0.35 * n.noise2(x * 0.09, z * 0.09), ss(0.9, 0.972, tw)) - 55 * ss(1.0, 1.1, tw) * 0.2 - 10 * ss(1.02, 1.2, tw);
      hh += ss(0.8, 0.85, tw) * (1 - ss(0.9, 0.95, tw)) * 1.5;
      // estuary: wide mudflats and channels
      let he = lerp(h, 0.5 - 3 * (tw - 0.9) + 0.08 * n.noise2(x * 0.15, z * 0.15), ss(0.82, 0.9, tw)) - 12 * ss(1.06, 1.3, tw);
      const hc = ck[0] * hb + ck[1] * hm + ck[2] * hh + ck[3] * he;
      h = lerp(h, hc, coast);
    }
    if (tw > 0.97 && tw < 1.02) h += 0.1 * n.noise2(x * 0.2, z * 0.2);        // tidal-flat ripples
    if (h < -7) h = -7;
    if (this.banded) {
      h = this._features(x, z, h, tw);
      h = this._ningaloo(x, z, h);
    }
    return h;
  }
  /** banded world: rocky islets and the reef out at sea, a big red rock in the outback, and the soft ranges round the edge */
  _features(x, z, h, tw) {
    const n = this.n;
    if (tw > 1.0) {
      for (const p of ISLETS) {
        const d = Math.hypot(x - p.x, (z - p.z) * 1.25);
        if (d > p.r) continue;
        const k = 1 - ss(p.r * 0.45, p.r, d + n.noise2(x * 0.08, z * 0.08) * 3);
        h = lerp(h, p.top + 0.5 * n.noise2(x * 0.12 + 3, z * 0.12), k);
      }
    }
    // the big red rock (a rounded, Uluru-like monolith): steep soft sides, a gently domed top
    {
      const dx = (x - ROCK.x) / ROCK.rx, dz = (z - ROCK.z) / ROCK.rz, rr = Math.hypot(dx, dz) + n.noise2(x * 0.05, z * 0.05) * 0.05;
      if (rr < 1.12) h += ROCK.h * ss(1.1, 0.78, rr) * (0.92 + 0.08 * (1 - rr * rr));
    }
    // the ranges: rolling soft foothills rising out of the land on three sides (and as headlands into the sea at the corners)
    const eo = this.edgeOut(x, z);
    if (eo > -40) {
      const k = ss(-30, 170, eo);
      h += 46 * Math.pow(k, 1.25) * (0.72 + 0.4 * (n.fbm(x * 0.007 + 13, z * 0.007 - 29, 3) * 0.5 + 0.5));
    }
    return h;
  }
  /**
   * Sunken amphitheatre south of the beach. The -7 m shelf stays everywhere else (shell, jetty, islets, grotto).
   * Inside the bowl the floor drops to -12 m. A north channel ramps back up toward the beach.
   */
  _ningaloo(x, z, h) {
    const H = HAVEN;
    if (z < H.channelZ - 36) return h;
    if (h > -0.35) return h;
    const dx = x - H.x, dz = z - H.z;
    const radial = Math.hypot(dx, dz);
    const gate = Math.abs(dx) < H.channelHalf && z < H.z && z > H.channelZ - 36;
    if (radial > H.rimR + 4 && !gate) return h;
    let out = h;
    if (radial < H.rimR) {
      const k = radial <= H.floorR ? 0 : ss(H.floorR, H.rimR, radial);
      out = lerp(H.floor, h, k);
    }
    if (gate) {
      const along = ss(H.channelZ, H.z - H.floorR * 0.45, z);
      const ramp = lerp(h, H.floor, along);
      const side = ss(H.channelHalf * 0.62, H.channelHalf, Math.abs(dx));
      const carved = lerp(ramp, radial < H.rimR ? out : h, side);
      const mouth = ss(H.channelZ - 36, H.channelZ + 18, z);
      out = lerp(h, carved, mouth);
    }
    const P = H.plot;
    if (P) {
      const pd = Math.hypot(x - P.x, z - P.z);
      if (pd < P.r + 2.4) {
        const pad = H.floor + P.lift;
        const u = ss(P.r, P.r + 2.4, pd);
        out = lerp(pad, out, u);
      }
    }
    if (out < -12) out = -12;
    return out;
  }
  /** metres below the surface to cruise while over the Coralhaven floor (null outside it) */
  havenCruise(x, z) {
    if (!this.banded) return null;
    const dx = x - HAVEN.x, dz = z - HAVEN.z;
    const R = HAVEN.floorR + 6;
    if (dx * dx + dz * dz > R * R) return null;
    return 7.5;
  }
  /**
   * THE ground height. Before freezeTerrain() it is the analytic terrain (+ carved puddles / streams); after, it is the
   * height of the terrain MESH that is drawn: the same 2.5 m grid, interpolated over the same triangles as
   * WorldView._terrainChunk (diagonal b-d), so nothing placed with it can hover above (or sink under) what the player sees.
   */
  heightAt(x, z) {
    if (!this._grid) return this.rawHeightAt(x, z);
    const cell = this._cell;
    const fx = (x + this.half) / cell, fz = (z + this.half) / cell;
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
    const a = this.gridH(ix, iz), b = this.gridH(ix + 1, iz), d = this.gridH(ix, iz + 1);
    if (u + v <= 1) return a + u * (b - a) + v * (d - a);
    const e = this.gridH(ix + 1, iz + 1);
    return e + (1 - u) * (d - e) + (1 - v) * (b - e);
  }
  /** lock the terrain: from now on heights come from the cached mesh grid (call after the last carve, before placing anything).
   *  The grid is unbounded: 64 x 64 vertex tiles are created on demand, so the land can go on forever. */
  freezeTerrain() {
    this._cell = this.cfg.terrainCell;
    this._grid = new Map(); this._tk = NaN; this._tt = null;
  }
  /** height of one mesh vertex (ix, iz = grid indices from the original map's -x/-z corner; may be negative), computed once */
  gridH(ix, iz) {
    const tx = ix >> 6, tz = iz >> 6, key = tz * 100003 + tx;
    let t;
    if (key === this._tk) t = this._tt;
    else {
      t = this._grid.get(key);
      if (!t) { t = new Float32Array(64 * 64).fill(NaN); this._grid.set(key, t); }
      this._tk = key; this._tt = t;
    }
    const k = (iz & 63) * 64 + (ix & 63);
    let v = t[k];
    if (v !== v) { t[k] = this.rawHeightAt(-this.half + ix * this._cell, -this.half + iz * this._cell); v = t[k]; }   // read back the float32: the first and later reads agree exactly
    return v;
  }
  _dirtyGrid(x, z, reach) {
    const c = this._cell;
    const i0 = Math.floor((x - reach + this.half) / c) - 1, i1 = Math.ceil((x + reach + this.half) / c) + 1;
    const j0 = Math.floor((z - reach + this.half) / c) - 1, j1 = Math.ceil((z + reach + this.half) / c) + 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = this._grid.get((j >> 6) * 100003 + (i >> 6)); if (t) t[(j & 63) * 64 + (i & 63)] = NaN;
    }
  }
  /** unit normal of the drawn triangle under (x, z) */
  faceNormal(x, z, out = { x: 0, y: 1, z: 0 }) {
    if (!this._grid) return this.normalAt(x, z, out);
    const cell = this._cell;
    const fx = (x + this.half) / cell, fz = (z + this.half) / cell;
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
    const a = this.gridH(ix, iz), b = this.gridH(ix + 1, iz), d = this.gridH(ix, iz + 1);
    let hx, hz;
    if (u + v <= 1) { hx = (b - a) / cell; hz = (d - a) / cell; }
    else { const e = this.gridH(ix + 1, iz + 1); hx = (e - d) / cell; hz = (e - b) / cell; }
    const l = Math.hypot(hx, 1, hz);
    out.x = -hx / l; out.y = 1 / l; out.z = -hz / l;
    return out;
  }
  /** terrain height including carved puddles, streams and levelled house lots (analytic; the mesh samples this at its vertices) */
  rawHeightAt(x, z) {
    if (!this._placingOnAnalytic && this.banded && this.seed === CONFIG.worldSeed && hasBlenderLandscape() && !(typeof process !== 'undefined' && process.env?.OCTO_NO_BAKED_LANDSCAPE)) {
      const bh = blenderLandscapeHeightAt(x, z);
      if (bh !== null) return bh;
    }
    const base = this.baseHeight(x, z);
    const list = this.carveHash.at(x, z);
    let h = base, wMax = 0;
    if (list.length) {
      let wSum = 0, hSum = 0;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const d = Math.hypot(x - c.x, z - c.z);
        const reach = c.r * 1.7;
        if (d >= reach) continue;
        const w = 1 - ss(c.r * 0.85, reach, d);
        wSum += w; hSum += w * (c.H - c.depth);
        if (w > wMax) wMax = w;
      }
      if (wSum) h = lerp(base, hSum / wSum, wMax);
    }
    const pads = this.padHash.at(x, z);
    if (!pads.length || wMax >= 1) return h;
    const keep = 1 - wMax;                                  // a real pool keeps its dip; a house lot never overlaps one
    for (let i = 0; i < pads.length; i++) {
      const k = housePadWeight(pads[i], x, z);
      if (k > 0) h = lerp(h, pads[i].H, k * keep);
    }
    return h;
  }
  /**
   * Level the ground under a house to H. The flat rect covers the footprint, the front step and one terrain cell past
   * them (so heightAt, which interpolates the mesh, is exactly H on the step). A smooth blend outside hides the cut.
   */
  /** Place the 8 White Ewok mountain caves (4 west, 4 east) and level a smooth trench under each tunnel before freezeTerrain(). */
  _placeEwokCaves() {
    if (!this.banded) return;
    const cell = this.cfg.terrainCell + 0.25;
    for (const spec of EWOK_CAVE_SPECS) {
      const floorY = this.baseHeight(spec.x, spec.z);
      const cave = { ...spec, floorY };
      this.ewokCaves.push(cave);
      // Level the terrain under the tunnel & entrance forecourt slightly below floorY so no terrain triangles clip inside the cave
      const xIn = spec.x - (TUNNEL_LEN + 1.0) * spec.dirX;
      const xOut = spec.x + 3.2 * spec.dirX;
      const cx = (xIn + xOut) * 0.5;
      const hx = Math.abs(xOut - xIn) * 0.5 + cell;
      const pad = {
        x: cx,
        z: spec.z,
        H: floorY - 0.14,
        hx,
        z0: spec.z - 2.4 - cell,
        z1: spec.z + 2.4 + cell,
        blend: 3.6,
      };
      this.pads.push(pad);
      const reach = Math.max(hx, 2.4 + cell) + pad.blend;
      this.padHash.add(cx, spec.z, reach, pad);
      if (this._grid) this._dirtyGrid(cx, spec.z, reach);
    }
  }
  addHousePad(h, H) {
    const cell = this.cfg.terrainCell + 0.25;
    const front = 1.7;                                     // step (0.8) plus the flap and the step-off in front of it
    const pad = {
      x: h.x, z: h.z, H,
      hx: h.w / 2 + cell,
      z0: h.z - h.d / 2 - cell,
      z1: h.z + h.d / 2 + front + cell,
      blend: 4.5,
    };
    this.pads.push(pad);
    const reach = Math.max(pad.hx, h.d / 2 + front + cell) + pad.blend;
    this.padHash.add(h.x, h.z, reach, pad);
    if (this._grid) this._dirtyGrid(h.x, h.z, reach);
    return pad;
  }
  normalAt(x, z, out = { x: 0, y: 1, z: 0 }) {
    const e = 0.8;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out.x = -dx / l; out.y = 2 * e / l; out.z = -dz / l;
    return out;
  }
  /** shallow sea / wet shoreline where the octopus can wade (fast + hydrating) */
  isShallow(x, z) { return this.tAt(x, z) > 0.95 && this.heightAt(x, z) < 0.12 + this.seaLevel; }
  isSea(x, z) { return !!this.seaCaveWaterAt?.(x, z) || (this.heightAt(x, z) < this.seaLevel - 0.25 && this.tAt(x, z) > 0.95); }
  /** metres of water above the sea floor here (0 on land) */
  seaDepth(x, z) { return this.tAt(x, z) > 0.95 ? Math.max(0, this.seaLevel - this.heightAt(x, z)) : 0; }

  // ---------------- biomes & terrain type ----------------------------------------------
  /** copy of the soft biome weights at x,z (index with B.xxx) */
  biomeWeights(x, z, out = new Float32Array(BIOMES.length)) { out.set(this.biomes.weights(x, z)); return out; }
  biomeAt(x, z) { return BIOMES[this.biomes.at(x, z)]; }

  /** streets: a bowed grid in the suburbs and town, straight every fourth line so a car still has a run.
   *  Between corners the other lines lean (the bow dies out at a crossing so the streets still meet).
   *  One town crossing is a roundabout. Two suburb streets stop in a cul-de-sac. */
  roadBow(along, k, town, ns) {
    if ((((k % 4) + 4) % 4) === 0) return 0;
    const P = town ? 64 : 92;
    let phase = along % P; if (phase < 0) phase += P;
    const edge = Math.min(phase, P - phase);
    const gate = edge <= 10 ? 0 : edge >= 28 ? 1 : (edge - 10) / 18;
    const A = town ? 7.5 + (Math.abs(k) % 3) * 2.2 : 11 + (Math.abs(k) % 3) * 3.2;
    const f = town ? 0.0034 : 0.0028;
    return gate * A * Math.sin(along * f + k * 1.27 + (ns ? 1.9 : 0.2));
  }
  /** cached roundabout and cul-de-sacs. Pure from the seed and roadOff; no extra random draws. */
  roadFeatures() {
    if (this._roads) return this._roads;
    const off = this.roadOff;
    const deads = [];
    const Ps = 92;
    for (let k = -12; k <= 12 && deads.length < 2; k++) {
      if ((((k % 4) + 4) % 4) === 0) continue;
      const z = off.z + k * Ps;
      const dir = deads.length ? 1 : -1;
      const x = off.x + dir * (dir < 0 ? 70 : 150);
      const w = this.biomes.weights(x, z);
      if (w[B.suburb] < 0.5 || w[B.town] > 0.4) continue;
      deads.push({ k, x, z, r: 8.2, dir });
    }
    const Pt = 64;
    let rb = null;
    const x0 = off.x + Math.round((40 - off.x) / Pt) * Pt;
    const z0 = off.z + Math.round((230 - off.z) / Pt) * Pt;
    for (let a = -3; a <= 3 && !rb; a++) for (let b = -3; b <= 3 && !rb; b++) {
      const x = x0 + a * Pt, z = z0 + b * Pt;
      const w = this.biomes.weights(x, z);
      if (w[B.town] > 0.5) rb = { x, z, r: 12.5, inner: 5.6 };
    }
    this._roads = { deads, rb };
    return this._roads;
  }
  /** false on the stopped side of a cul-de-sac street. Town streets and the straight lines stay open. */
  roadOpen(x, axis, k, town) {
    if (town || axis !== 'x') return true;
    const deads = this.roadFeatures().deads;
    for (let i = 0; i < deads.length; i++) {
      const d = deads[i];
      if (d.k !== k) continue;
      if (d.dir < 0 && x > d.x + 0.4) return false;
      if (d.dir > 0 && x < d.x - 0.4) return false;
    }
    return true;
  }
  /** centre of the nearest street. alongX: an east-west street (z bows with x). */
  roadCenter(x, z, alongX) {
    const w = this.biomes.weights(x, z);
    const town = w[B.town] > 0.4;
    const P = town ? 64 : 92;
    if (alongX) {
      const k = Math.round((z - this.roadOff.z) / P);
      const base = this.roadOff.z + k * P;
      return { x, z: base + this.roadBow(x, k, town, false), k, town, P };
    }
    const k = Math.round((x - this.roadOff.x) / P);
    const base = this.roadOff.x + k * P;
    return { x: base + this.roadBow(z, k, town, true), z, k, town, P };
  }
  isRoad(x, z, margin = 0) {
    const w = this.biomes.weights(x, z);
    const town = w[B.town] > 0.4, urb = w[B.suburb] + w[B.town];
    if (urb < 0.45) return false;
    const feat = this.roadFeatures();
    const rb = feat.rb;
    let island = false;
    if (rb && town) {
      const d = Math.hypot(x - rb.x, z - rb.z);
      if (d < rb.r + margin && d > rb.inner - margin) return true;
      if (d < rb.inner) island = true;
    }
    if (!island) {
      const P = town ? 64 : 92, hw = (town ? 5.0 : 4.2) + margin;
      const off = this.roadOff;
      const kz = Math.round((z - off.z) / P);
      for (let dk = -1; dk <= 1; dk++) {
        const k = kz + dk;
        if (!this.roadOpen(x, 'x', k, town)) continue;
        const cz = off.z + k * P + this.roadBow(x, k, town, false);
        if (Math.abs(z - cz) <= hw) return true;
      }
      const kx = Math.round((x - off.x) / P);
      for (let dk = -1; dk <= 1; dk++) {
        const k = kx + dk;
        const cx = off.x + k * P + this.roadBow(z, k, town, true);
        if (Math.abs(x - cx) <= hw) return true;
      }
    }
    const deads = feat.deads;
    for (let i = 0; i < deads.length; i++) {
      const d = deads[i];
      if (!town && Math.hypot(x - d.x, z - d.z) <= d.r + margin) return true;
    }
    return false;
  }
  inLot(x, z, margin = 0) {
    for (const l of this.lots || EMPTY) if (Math.abs(x - l.x) < l.hw + margin && Math.abs(z - l.z) < l.hd + margin) return true;
    return false;
  }
  /** rounded paddocks: warped low-frequency blobs, a thin gravel ribbon on some edges, no square grid */
  farmKind(x, z) {
    const n = this.n;
    const wx = n.fbm(x * 0.016 + 3, z * 0.016 - 8, 2) * 34;
    const wz = n.fbm(x * 0.016 - 11, z * 0.016 + 5, 2) * 34;
    const a = n.fbm((x + wx) * 0.0065 + 2, (z + wz) * 0.0065 - 4, 3);
    const b = n.fbm((x + wx) * 0.013 + 19, (z + wz) * 0.011 - 6, 2);
    if (Math.abs(a) < 0.055 && Math.abs(b) > 0.12) return 'gravel';
    return a * 0.8 + b * 0.2 > 0.02 ? 'plough' : 'pasture';
  }
  baseType(x, z) {
    const n = this.n;
    const tw = this.tAt(x, z);
    if (this.banded) {
      const eo = this.edgeOut(x, z);
      if (eo > 18) { const hh = this.baseHeight(x, z); return hh > 30 ? 'snow' : n.fbm(x * 0.03, z * 0.03, 2) > 0.05 ? 'alpine' : 'rock'; }
      if (tw > 1.0) return this.baseHeight(x, z) > 0.5 ? 'headland' : 'wet';
      if (Math.hypot((x - ROCK.x) / ROCK.rx, (z - ROCK.z) / ROCK.rz) < 0.98) return 'redrock';
    }
    if (tw > 1.0) return 'wet';
    const w = this.biomes.weights(x, z);
    // ground in an ecotone: soft blobs of both biomes across the blend, pure in the middle of each
    let id = 0, best = -9;
    for (let i = 0; i < w.length; i++) {
      if (w[i] < 0.02) continue;
      const sc = w[i] >= 0.86 ? w[i] + 1 : w[i] + 0.2 * n.fbm(x * 0.018 + i * 3.1, z * 0.018 - i * 1.7, 2);
      if (sc > best) { best = sc; id = i; }
    }
    switch (BIOMES[id]) {
      case 'suburb': {
        if (this.isRoad(x, z)) return 'road';
        const wx = n.fbm(x * 0.018 + 2, z * 0.018, 2) * 26;
        const wz = n.fbm(x * 0.018 - 6, z * 0.018 + 4, 2) * 26;
        return n.fbm((x + wx) * 0.01 + 8, (z + wz) * 0.01, 3) > 0.08 ? 'grass' : 'lawn';
      }
      case 'town': {
        if (this.isRoad(x, z)) return 'road';
        if (this.inLot(x, z, 0)) return 'paving';
        if (this.isRoad(x, z, 2.8)) return 'paving';
        const wx = n.fbm(x * 0.02 + 1, z * 0.02, 2) * 18;
        const wz = n.fbm(x * 0.02 + 5, z * 0.02 - 2, 2) * 18;
        return n.fbm((x + wx) * 0.012 + 4, (z + wz) * 0.012, 3) > 0.02 ? 'lawn' : 'paving';
      }
      case 'farm': return this.farmKind(x, z);
      case 'bush': {
        const r = n.fbm(x * 0.016 + 9, z * 0.016 - 4, 3);
        if (r > 0.34 && tw > 0.5) return 'rock';
        const wm = n.fbm(x * 0.012 - 80, z * 0.012 + 30, 3);
        if (wm > 0.42) return 'mud';
        const f = n.fbm(x * 0.02 + 50, z * 0.02 - 20, 3);
        if (f > 0.3) return 'grass';
        return f < -0.28 ? 'scrub' : 'litter';
      }
      case 'riverbank': {
        const cd = this.creekDist(x, z);
        if (cd < 4.5) return 'mud';
        return n.fbm(x * 0.05, z * 0.05) > 0.1 ? 'gravel' : 'bank';
      }
      case 'wetland':
        if (tw > 0.935) return 'wet';
        return n.fbm(x * 0.03 + 3, z * 0.03 + 11, 2) > 0.2 ? 'mud' : 'swamp';
      case 'dunes':
        return n.fbm(x * 0.03, z * 0.03 + 4, 3) > 0.15 ? 'dunegrass' : 'dune';
      case 'beach':
        return tw < 0.965 ? (n.fbm(x * 0.05 + 3, z * 0.05 + 11, 2) > 0.5 ? 'rock' : 'sand') : 'wet';
      case 'headland':
        if (tw > 0.975) return 'wet';
        if (tw > 0.93) return 'rock';
        {
          const f = n.fbm(x * 0.03 + 7, z * 0.03 - 2, 3);
          return f > 0.25 ? 'scrub' : f < -0.2 ? 'rock' : 'headland';
        }
      case 'desert': {
        const f = n.fbm(x * 0.02 + 31, z * 0.02 - 17, 3);
        return f > 0.3 ? 'gibber' : f < -0.22 ? 'spinifex' : 'redsand';
      }
      case 'rainforest':
        return n.fbm(x * 0.03 - 41, z * 0.03 + 5, 3) > 0.05 ? 'mossy' : 'fern';
      case 'estuary':
        return n.fbm(x * 0.05 + 3, z * 0.05 + 11, 2) > 0.4 ? 'sand' : tw > 0.93 ? 'wet' : 'swamp';
      case 'mudflat': {
        const f = n.fbm(x * 0.025 + 61, z * 0.025 - 7, 3);
        return f > 0.28 ? 'swamp' : f < -0.25 ? 'cracked' : 'mud';
      }
      case 'wasteland': {
        const f = n.fbm(x * 0.02 - 71, z * 0.02 + 19, 3);
        return f > 0.3 ? 'slag' : f < -0.3 ? 'paving' : 'ash';
      }
      default: return 'wet';
    }
  }
  typeAt(x, z) {
    let t = this.baseType(x, z);
    // muddy / wet rim around puddles and streams
    const list = this.carveHash.at(x, z);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.dryGone || c.kind === 'sludge') continue;
      if (Math.hypot(x - c.x, z - c.z) < c.r * 1.35) {
        if (t === 'sand' || t === 'dune' || t === 'dunegrass' || t === 'wet') return 'wet';
        if (t === 'rock' || t === 'headland' || t === 'road' || t === 'paving' || t === 'gravel') return t;
        return 'mud';
      }
    }
    return t;
  }

  // ---------------- water ----------------------------------------------------------
  waterAt(x, z) {
    const scw = this.seaCaveWaterAt?.(x, z);
    if (scw) return scw;
    // static sources
    const list = this.waterHash.at(x, z);
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w.kind === 'sludge') continue;                          // wasteland sludge is not water: it neither drinks nor drowns
      const lim = w.kind === 'sprinkler' ? w.r : w.r * 0.95;
      if (Math.hypot(x - w.x, z - w.z) < lim) {
        if (!best || (this.cfg.water[w.kind] ?? 20) > (this.cfg.water[best.kind] ?? 20)) best = w;
      }
    }
    if (best) return best;
    for (let i = 0; i < this.seasonal.length; i++) {
      const q = this.seasonal[i];
      if (this.gates[q.gate] > 0.3 && Math.abs(x - q.x) < q.r && Math.abs(z - q.z) < q.r && Math.hypot(x - q.x, z - q.z) < q.r) return q;
    }
    for (let i = 0; i < this.temp.length; i++) {
      const q = this.temp[i];
      if (q.grow > 0.5 && Math.hypot(x - q.x, z - q.z) < q.r * q.grow) return q;
    }
    for (const c of this.rain) if (Math.hypot(x - c.x, z - c.z) < c.r) return c;
    return null;
  }
  update(dt, anchor) {
    // Rain clouds stay inside the walking map. One that drifts too far from the octopus is
    // re-seeded on the far side, still inside the rectangle. The world random stream is not touched.
    const box = this.banded ? walkBox(14) : null;
    for (const c of this.rain) {
      c.x += c.vx * dt; c.z += c.vz * dt;
      if (box) {
        if (c.x < box.west) { c.x = box.west; c.vx = Math.abs(c.vx) || 0.2; }
        else if (c.x > box.east) { c.x = box.east; c.vx = -(Math.abs(c.vx) || 0.2); }
        if (c.z < box.north) { c.z = box.north; c.vz = Math.abs(c.vz) || 0.2; }
        else if (c.z > box.sea) { c.z = box.sea; c.vz = -(Math.abs(c.vz) || 0.2); }
      }
      if (anchor && Math.hypot(c.x - anchor.x, c.z - anchor.z) > 900) {
        const base = Math.atan2(anchor.z - c.z, anchor.x - c.x);
        let placed = false;
        for (let k = 0; k < 5; k++) {
          const a = base + (k - 2) * 0.55;
          const d = 220 + k * 70;
          let x = anchor.x + Math.cos(a) * d;
          let z = anchor.z + Math.sin(a) * d;
          if (box) {
            const p = clampToWalk(x, z, 14);
            const shifted = Math.hypot(p.x - x, p.z - z);
            if (shifted > 40 && k < 4) continue;
            x = p.x; z = p.z;
          }
          c.x = x; c.z = z;
          placed = true;
          break;
        }
        if (!placed && box) {
          const p = clampToWalk(anchor.x, anchor.z, 14);
          c.x = p.x; c.z = p.z;
        }
      }
    }
  }

  _addWater(kind, x, z, r, opts = {}) {
    // a still pool is a level dip: its water level is the LOWEST ground around its rim, so carving only ever digs (never
    // builds a lip) and the surface can never stand above the ground on the downhill side. Streams follow the slope instead.
    const H = opts.H ?? (STILL.has(kind) && opts.carve !== false ? this._ringMin(x, z, r) : this.baseHeight(x, z));
    const w = { kind, x, z, r, H, carve: opts.carve !== false, depth: opts.depth ?? (kind === 'puddle' ? 0.22 : 0.1) };
    this.waters.push(w);
    this.waterHash.add(x, z, r, w);
    this.centreHash.add(x, z, 0, w);
    if (w.carve) {
      this.carveHash.add(x, z, r * 1.7, w);
      if (this._grid) this._dirtyGrid(x, z, r * 1.7);     // a late carve: forget the cached mesh heights it changes
    }
    return w;
  }
  /** lowest and spread (max - min) of the natural ground around a ring of radius r (and the bank just outside it) */
  _ringStats(x, z, r) {
    let lo = this.baseHeight(x, z), hi = lo;
    for (const k of [1, 1.3]) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, h = this.baseHeight(x + Math.cos(a) * r * k, z + Math.sin(a) * r * k);
      if (h < lo) lo = h; if (h > hi) hi = h;
    }
    return { lo, hi, spread: hi - lo };
  }
  _ringMin(x, z, r) { return this._ringStats(x, z, r * 0.96).lo; }
  _slope(x, z, r) {
    const a = this.baseHeight(x + r, z), b = this.baseHeight(x - r, z), c = this.baseHeight(x, z + r), d = this.baseHeight(x, z - r);
    return Math.max(Math.abs(a - b), Math.abs(c - d)) / (2 * r);
  }
  /** is there NO water centre within distance d? */
  _farFromWater(x, z, d) {
    const c = this.centreHash.cell, r = Math.ceil(d / c);
    const ix = Math.floor(x / c), iz = Math.floor(z / c);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const list = this.centreHash.map.get(this.centreHash.key(ix + a, iz + b));
      if (!list) continue;
      for (const w of list) if (Math.hypot(w.x - x, w.z - z) < d) return false;
    }
    return true;
  }
  /** a random land spot inside one of the named biomes (dominant weight > minW); null after too many failures */
  _spotB(names, { minW = 0.55, maxSlope = 0.2, slopeR = 3, minH = 1.0, notRoad = true, tries = 120, edge = 40, rnd = this.rnd, rect = null } = {}) {
    const ids = names.map((nm) => B[nm]);
    for (let i = 0; i < tries; i++) {
      const x = rect ? rnd.range(rect.x0, rect.x1) : rnd.range(-this.half + edge, this.half - edge);
      const z = rect ? rnd.range(rect.z0, rect.z1) : rnd.range(-this.half + edge, this.half - edge);
      if (this.banded && this.edgeOut(x, z) > -8) continue;           // nothing is built up in the ranges
      const w = this.biomes.weights(x, z);
      let ok = false;
      for (const id of ids) if (w[id] > minW) { ok = true; break; }
      if (!ok) continue;
      if (notRoad && this.isRoad(x, z, 3)) continue;
      const h = this.baseHeight(x, z);
      if (h < minH) continue;
      if (this._slope(x, z, slopeR) > maxSlope) continue;
      return { x, z, tt: this.tAt(x, z) };
    }
    return null;
  }
  /** random land spot by progress range (kept for tests / generic use) */
  _spot(t0, t1, { maxSlope = 0.2, slopeR = 3, minH = 1.0, notRoad = true, tries = 80, edge = 40 } = {}) {
    for (let i = 0; i < tries; i++) {
      const x = this.rnd.range(-this.half + edge, this.half - edge);
      const z = this.rnd.range(-this.half + edge, this.half - edge);
      const tt = this.tAt(x, z);
      if (tt < t0 || tt > t1) continue;
      if (notRoad && this.isRoad(x, z, 3)) continue;
      const h = this.baseHeight(x, z);
      if (h < minH) continue;
      if (this._slope(x, z, slopeR) > maxSlope) continue;
      return { x, z, tt };
    }
    return null;
  }

  _placeStart() {
    // `home` is the canonical garden in the suburbs (its tap and puddle); the houses, maze and small places are laid out around it
    let sx = this.banded ? -215 : this.dir.x * this.cStart, sz = this.banded ? 235 : this.dir.z * this.cStart;
    for (let i = 0; i < 200; i++) {
      const x = sx + this.rnd.range(-26, 26) , z = sz + this.rnd.range(-26, 26);
      if (this.isRoad(x, z, 12) || this._slope(x, z, 3) > 0.12 || this.biomes.weights(x, z)[B.suburb] < 0.8 || this.baseHeight(x, z) < 1.5) continue;
      sx = x; sz = z; break;
    }
    this.start = { x: sx, z: sz };
    this.home = { x: sx, z: sz };
    if (!this.banded) return;
    // every game begins in the sea, beside a big shell in the shallows off the beach (the future Octo house)
    let shell = null;
    for (let zz = SHORE_Z + 18; zz < SHORE_Z + 160 && !shell; zz += 2) {
      const xx = -60, d = -this.baseHeight(xx, zz);
      if (d > 0.75 && d < 1.6) shell = { x: xx, z: zz };
    }
    this._shell = shell || { x: -60, z: SHORE_Z + 50 };
    this.start = { x: this._shell.x + 5, z: this._shell.z + 4 };
  }

  /**
   * ONE fixed world, a different start every game. `home` is where the canonical start garden is (its tap and puddle);
   * `start` is where THIS game begins. pickSpawn() chooses a dry, flat, walkable spot on the inland side of the map (so the
   * sea is a long way off in a direction the player cannot know), with a drink of water close by.
   */
  spawnOk(x, z) {
    if (this.banded) {                                                   // in the water near the big shell, clear of it and of the reef city
      const s = this._shell, d = this.seaLevel - this.heightAt(x, z);
      return !!s && Math.hypot(x - s.x, z - s.z) < 30 && d > 0.35 && d < 2.4 && !this._blocked(x, z, 1.6);
    }
    if (Math.abs(x) > this.half - 70 || Math.abs(z) > this.half - 70) return false;
    if (this.heightAt(x, z) < 1.0 || this.waterAt(x, z) || this._blocked(x, z, 3) || this.isRoad(x, z, 8) || this._slope(x, z, 3) > 0.15) return false;
    if (this.inLot(x, z, 4)) return false;
    const w = this.biomes.weights(x, z);
    if (w[B.suburb] + w[B.town] + w[B.farm] + w[B.bush] + w[B.riverbank] < 0.8) return false;
    for (const q of this.waters) { const d = Math.hypot(q.x - x, q.z - z) - q.r; if (d < 95 && d > 4) return true; }
    return false;
  }
  /** a random valid start point (rnd: a seeded random function, so the daily start is the same for everybody) */
  pickSpawn(rnd, apply = true) {
    if (this.banded) {
      const s = this._shell;
      for (let i = 0; i < 400; i++) {
        const a = rnd() * Math.PI * 2, d = rnd.range ? rnd.range(5, 16) : 5 + rnd() * 11;
        const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
        if (!this.spawnOk(x, z)) continue;
        if (apply) this.start = { x, z };
        return { x, z };
      }
      const p = { x: s.x + 5, z: s.z + 6 };
      if (apply) this.start = p;
      return p;
    }
    for (let i = 0; i < 800; i++) {
      const u = rnd.range(-0.78, 0.78) * this.half, t = rnd.range(-0.08, 0.5);
      const p = this.shorePoint(u, t);
      if (!this.spawnOk(p.x, p.z)) continue;
      if (apply) this.start = { x: p.x, z: p.z };
      return { x: p.x, z: p.z };
    }
    return { x: this.home.x, z: this.home.z };
  }
  setSpawn(x, z) {
    if (this.banded && Number.isFinite(x) && Number.isFinite(z)) { const c = this.clampToBounds(x, z, { x, z }); x = c.x; z = c.z; }   // an old position outside the ranges comes back inside
    if (!Number.isFinite(x) || !Number.isFinite(z)) { const s = this.shell || { x: 0, z: 0 }; x = s.x + 5; z = s.z + 6; }
    this.start = { x, z };
  }

  _placeWater() {
    const W = this.cfg.water, rnd = this.rnd, K = this.areaScale;
    const accept = { suburb: 0.72, town: 0.75, farm: 0.58, bush: 0.75, riverbank: 0.4, wetland: 0.05, dunes: 0.12, beach: 0.06, headland: 0.3, estuary: 0.05, sea: 0 };
    const dominant = (x, z) => { const w = this.biomes.weights(x, z); let id = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[id]) id = i; return BIOMES[id]; };

    // A friendly drip tap + puddle near the start so the first seconds teach the idea.
    {
      const a = rnd() * Math.PI * 2, d = 9;
      const tx = this.home.x + Math.cos(a) * d, tz = this.home.z + Math.sin(a) * d;
      this._addWater('drip', tx, tz, 2.3, { depth: 0.12 });
      this.taps.push({ type: 'tap', x: tx, z: tz, rot: rnd() * 6.28 });
      const px = this.home.x - Math.cos(a) * 14, pz = this.home.z - Math.sin(a) * 14;
      this._addWater('puddle', px, pz, 3.2);
    }
    // the creek and its tributary (stream discs along the centre line; they carve the channel)
    {
      const lay = (list, r0, r1) => {
        const hs = list.map((p) => this.baseHeight(p.x, p.z));
        const N = list.length;
        // Headwater nodes prepended above the old source must not renumber the original river:
        // progress s and the every-other-node disc parity stay tied to the original nodes.
        const meltN = list === this.creek ? list.findIndex((p) => !p.melt) : 0;
        const head = Math.max(0, meltN);
        const oldN = N - head;
        for (let i = 0; i < N; i++) {
          const oi = i - head;
          let sum = 0, c = 0;
          if (oi >= 0) {
            // average only the original nodes, so the old source height stays as it was
            for (let j = -8; j <= 8; j++) { sum += hs[head + clamp(oi + j, 0, oldN - 1)]; c++; }
          } else {
            for (let j = -8; j <= 8; j++) { sum += hs[clamp(i + j, 0, N - 1)]; c++; }
          }
          let H = sum / c - 0.08;
          const s = oi < 0 ? 0 : oi / (oldN - 1);
          if (s > 0.8) H = lerp(H, 0.12, ss(0.8, 1.0, s));        // the last stretch settles to sea level
          list[i].H = H;
          const p = list[i];
          if (this.tAt(p.x, p.z) > 0.985) break;
          let r = lerp(r0, r1, s) * (s > 0.9 ? 1 + (s - 0.9) * 12 : 1);
          if (list === this.creek && p.melt) {
            // taper toward the snowmelt source
            const k = Math.min(1, Math.max(0, (p.z - (-824)) / ((EDGE.north + 40) - (-824))));
            r = lerp(0.7, r, 0.25 + 0.75 * k);
          }
          list[i].r = r; list[i].i = i; list[i].arm = list === this.creekTrib ? 1 : 0;
          if ((oi >= 0 ? oi % 2 === 0 : false) || p.melt) {
            // t241u: a stream disc never hangs over a dip in its rim (the window average can sit above a local hollow)
            let Hd = H;
            if (s <= 0.93) { for (let k = 0; k < 8; k++) { const a = k * 0.785; Hd = Math.min(Hd, this.baseHeight(p.x + Math.cos(a) * r * 1.15, p.z + Math.sin(a) * r * 1.15) - 0.06); } }
            const q = this._addWater(s > 0.93 ? 'estuary' : 'stream', p.x, p.z, r, { H: Hd, depth: 0.1 });
            q.ribbon = true;   // the disc still carves and hydrates; the view draws a ribbon instead
          }
        }
      };
      lay(this.creek, 2.0, 3.6);
      lay(this.creekTrib, 1.7, 2.4);
    }
    const put = (kind, count, names, rr, opts = {}) => {
      let made = 0;
      for (let i = 0; i < count * (opts.spread !== undefined ? 40 : 8) && made < count; i++) {
        const s = this._spotB(names, { maxSlope: opts.maxSlope ?? 0.1, slopeR: rr[1], minH: opts.minH ?? 1.0, minW: opts.minW ?? 0.55 });
        if (!s) continue;
        if (opts.zone) { const b = dominant(s.x, s.z); if (rnd() > (accept[b] ?? 0.5)) continue; }
        if (!this._farFromWater(s.x, s.z, opts.spacing ?? 14)) continue;
        const r = rnd.range(rr[0], rr[1]);
        if (this.typeAt(s.x, s.z) === 'road') continue;
        if (opts.spread !== undefined && this._ringStats(s.x, s.z, r).spread > opts.spread) continue;     // too sloped to hold a level pool
        if (this.creekDist(s.x, s.z) < r + 12) continue;                                                     // the creek carves its own banks: keep pools clear of them
        this._addWater(kind, s.x, s.z, r, { depth: opts.depth ?? (kind === 'puddle' ? 0.22 : 0.1) });
        made++;
      }
      return made;
    };
    const ALL = ['suburb', 'town', 'farm', 'bush', 'riverbank', 'headland'];
    put('puddle', Math.round(W.puddleCount * 0.82 * K), ALL, [2.6, 4.4], { zone: true, spacing: 18, minW: 0.5, maxSlope: 0.05, spread: 0.15 });
    put('dam', Math.round(8 * K / 4 * 1), ['farm'], [9, 13], { spacing: 60, depth: 0.4, maxSlope: 0.04, spread: 0.5 });
    put('pond', Math.round((W.pondCount ?? 6) * K * 0.5), ['bush', 'suburb', 'riverbank'], [5, 8], { spacing: 40, depth: 0.35, maxSlope: 0.06, spread: 0.2 });
    put('pond', Math.round(10 * K), ['wetland'], [4, 8], { spacing: 18, depth: 0.3, maxSlope: 0.07, spread: 0.2, minH: 0.5, minW: 0.5 });
    put('tidepool', Math.round(W.tidepoolCount * K * 0.8), ['headland'], [2.6, 4.4], { spacing: 12, minH: 0.2, maxSlope: 0.1, spread: 0.24, depth: 0.2, minW: 0.3 });
    put('tidepool', Math.round(W.tidepoolCount * K * 0.15), ['beach', 'estuary'], [2.2, 3.4], { spacing: 25, minH: 0.2, maxSlope: 0.08, spread: 0.24, depth: 0.2, minW: 0.3 });
    if (this.banded) {
      // mud flats: puddles everywhere (the boardwalk runs over them); a few rare soaks out in the red outback
      put('puddle', Math.round(23 * K), ['mudflat'], [2.4, 5.0], { spacing: 13, minH: 0.4, maxSlope: 0.06, spread: 0.18, minW: 0.5 });
      put('puddle', Math.round(2 * K), ['desert'], [2.2, 3.2], { spacing: 90, maxSlope: 0.05, spread: 0.15 });
      // the oasis: one still pond near the big red rock (palms are planted round it in areas.js)
      for (let i = 0; i < 600 && !this.oasis; i++) {
        const a = rnd() * 6.28, d = rnd.range(85, 150), x = ROCK.x + Math.cos(a) * d, z = ROCK.z + Math.sin(a) * d * 0.7;
        if (this.biomes.weights(x, z)[B.desert] < 0.8 || this._slope(x, z, 8) > 0.06 || this._ringStats(x, z, 7).spread > 0.25 || this.creekDist(x, z) < 30) continue;
        this.oasis = this._addWater('pond', x, z, 7, { depth: 0.35 });
      }
      // wasteland: level pools of purple and yellow sludge (never green), and nothing to drink
      put('sludge', Math.round(9 * K), ['wasteland'], [3, 6.5], { spacing: 22, minH: 0.4, maxSlope: 0.06, spread: 0.2, depth: 0.25, minW: 0.6 });
      for (const q of this.waters) if (q.kind === 'sludge') q.alt = ((q.x * 13.7 + q.z * 7.3) % 2 + 2) % 2 > 1 ? 1 : 0;
    }
    // leaky taps in gardens, dripping seeps in the bush and on the headlands, pumps on the farm
    {
      const total = Math.round(W.dripCount * K);
      const plan = [['tap', ['suburb'], 0.28], ['seep', ['bush', 'headland'], 0.3], ['pump', ['farm'], 0.14], ['ac', ['town'], 0.28]];
      for (const [type, names, share] of plan) {
        let made = 0; const target = Math.round(total * share);
        for (let i = 0; i < 2000 && made < target; i++) {
          const s = this._spotB(names, { maxSlope: 0.12, tries: 30 });
          if (!s || !this._farFromWater(s.x, s.z, 20)) continue;
          if (this._ringStats(s.x, s.z, 2.3).spread > 0.2) continue;       // the little pools under taps and air-con units sit in level ground too
          if (type === 'ac') { if (this.isRoad(s.x, s.z, 8)) continue; this._addWater('aircon', s.x, s.z, 2.0, { depth: 0.08 }); }
          else if (type === 'pump') this._addWater('trough', s.x, s.z, 2.2, { depth: 0.1 });
          else this._addWater('drip', s.x, s.z, 2.3, { depth: 0.1 });
          this.taps.push({ type, x: s.x, z: s.z, rot: rnd() * 6.28 });
          made++;
        }
      }
    }
    // sprinklers on lawns (no carving, just a big wet zone)
    {
      let made = 0;
      const a = rnd() * 6.28;
      const first = { x: this.home.x + Math.cos(a) * 24, z: this.home.z + Math.sin(a) * 24 };
      const list = [];
      if (!this.isRoad(first.x, first.z, 8)) list.push(first);
      const target = Math.round(W.sprinklerCount * K);
      for (let i = 0; i < 600 && made + list.length < target; i++) {
        const s = this._spotB(['suburb', 'farm'], { maxSlope: 0.1, tries: 20 });
        if (!s || !this._farFromWater(s.x, s.z, 24)) continue;
        list.push(s); made++;
      }
      for (const s of list) this.sprinklers.push(this._addWater('sprinkler', s.x, s.z, 6.5, { carve: false }));
    }
    // The small streams of overlapping discs are gone: they clipped through the ground and the ribbon creek is enough.
    // Their random choices are still drawn, so everything placed after them stays where it was.
    for (let k = 0; k < Math.round(W.streamCount * K * 0.5); k++) {
      const s = this._spotB(['bush', 'farm'], { maxSlope: 0.3, tries: 60 });
      if (!s) continue;
      let x = s.x, z = s.z;
      let ang = Math.atan2(this.dir.z, this.dir.x) + rnd.range(-0.9, 0.9);
      const len = Math.floor(rnd.range(20, 40));
      let n = 0;
      for (let i = 0; i < len; i++) {
        n++;
        const gx = this.baseHeight(x + 4, z) - this.baseHeight(x - 4, z);
        const gz = this.baseHeight(x, z + 4) - this.baseHeight(x, z - 4);
        const want = Math.atan2(this.dir.z * 0.7 - gz * 0.35, this.dir.x * 0.7 - gx * 0.35);
        let d = want - ang; d = Math.atan2(Math.sin(d), Math.cos(d));
        ang += d * 0.25 + rnd.range(-0.28, 0.28);
        x += Math.cos(ang) * 2.4; z += Math.sin(ang) * 2.4;
        if (Math.abs(x) > this.half - 50 || Math.abs(z) > this.half - 50 || this.tAt(x, z) > 0.88) break;
      }
      void n;
    }
    // rain clouds drifting around
    for (let i = 0; i < Math.round(W.rainCloudCount * K); i++) {
      const s = this._spot(0.05, 0.85, { maxSlope: 9, minH: -5, notRoad: false, edge: 70 });
      if (!s) continue;
      const a = rnd() * 6.28;
      this.rain.push({ kind: 'rain', x: s.x, z: s.z, r: 12, vx: Math.cos(a) * W.rainCloudSpeed, vz: Math.sin(a) * W.rainCloudSpeed });
    }
    // one little shower near the start
    this.rain.push({ kind: 'rain', x: this.start.x + this.dir.x * 20 + 14, z: this.start.z + this.dir.z * 20 - 14, r: 12, vx: 0.5, vz: 0.3 });
  }

  // ---------------- colliders / props ------------------------------------------------
  _addCircle(x, z, r, extra) {
    const c = { x, z, r, ...extra };
    this.colliders.push(c);
    this.colHash.add(x, z, this._wideCol ? r + 1 : r, c);
    return c;
  }
  _addBox(x, z, hw, hd, extra) {
    let c = { x, z, hw, hd, ...extra };
    if (extra && extra.rot) c = orientBox(x, z, hw, hd, extra.rot, extra);
    this.colliders.push(c);
    const reach = this._wideCol ? Math.hypot(c.hw, c.hd) + 1 : Math.max(c.hw, c.hd);
    this.colHash.add(c.x, c.z, reach, c);
    return c;
  }
  /** Box that may be yawed. Reach follows the wide-hash rule once generation has finished. */
  addOrientedBox(x, z, hw, hd, rot, extra) {
    const c = orientBox(x, z, hw, hd, rot, extra);
    this.colliders.push(c);
    const reach = this._wideCol ? Math.hypot(c.hw, c.hd) + 1 : Math.max(c.hw, c.hd);
    this.colHash.add(c.x, c.z, reach, c);
    return c;
  }
  _blocked(x, z, pad = 0) {
    if (this.ewokCaves && this.ewokCaves.length) {
      for (let i = 0; i < this.ewokCaves.length; i++) {
        const c = this.ewokCaves[i];
        const depth = (c.x - x) * c.dirX;
        if (depth > -9.5 - pad && depth < TUNNEL_LEN + 3.0 + pad && Math.abs(z - c.z) < 6.5 + pad) return true;
      }
    }
    for (const w of this.waterHash.at(x, z)) if (w.kind !== 'sprinkler' && Math.hypot(x - w.x, z - w.z) < w.r * 1.5 + pad) return true;
    for (const c of this.colHash.at(x, z)) {
      if (c.r !== undefined) { if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true; }
      else if (boxHits(c, x, z, pad + 1)) return true;
    }
    return false;
  }

  // ---------------- collisions -----------------------------------------------------
  /** push a circle of radius `rad` at (x,z) out of obstacles; returns {x,z,hit} */
  /** Smooth walkable dome height across all rocks at (x, z), or null if off every rock. */
  rockSurfaceAt(x, z) {
    if (this.rockMeshSurfaceAt) return this.rockMeshSurfaceAt(this, x, z);
    const list = this.colHash.at(x, z);
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.walkOver) continue;
      const dx = x - c.x, dz = z - c.z;
      const ca = Math.cos(c.rot || 0), sa = Math.sin(c.rot || 0);
      const lx = dx * ca + dz * sa;
      const lz = -dx * sa + dz * ca;
      const rx = c.rx || c.r || 1, rz = c.rz || c.r || 1;
      const u2 = (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz);
      if (u2 >= 1) continue;
      // Smooth rounded dome: hugs the rock sides organically and meets the ground with finite slope (no vertical snap)
      const base = this.heightAt(c.x, c.z);
      const h = base + (c.hTop || 0.8) * Math.pow(1 - u2, 0.72);
      if (best == null || h > best) best = h;
    }
    return best;
  }

  /** Surface height including walkable rocks, plus surface normal for organic rock climbing. */
  walkSurfaceNormalAt(x, z, out) {
    const rockY = this.rockSurfaceAt(x, z);
    if (rockY == null) return this.normalAt(x, z, out);
    const e = 0.14;
    const hAt = (px, pz) => {
      const g = this.heightAt(px, pz);
      const rk = this.rockSurfaceAt(px, pz);
      return rk != null && rk > g ? rk : g;
    };
    const hx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e);
    const hz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
    const l = Math.hypot(hx, 1, hz) || 1;
    out.x = -hx / l; out.y = 1 / l; out.z = -hz / l;
    return out;
  }

  /** rain clouds created by the seeded layout are pulled inside the map without new random numbers */
  _keepRainInMap() {
    if (!this.banded) return;
    for (const c of this.rain) {
      const p = clampToWalk(c.x, c.z, 14);
      c.x = p.x; c.z = p.z;
    }
  }

  /**
   * Drop sludge and any other non-river water in the dry wasteland.
   * Carves stay, so the ground shape does not move. The discs themselves are gone.
   */
  _stripDryWasteland() {
    if (!this.banded) return;
    const keep = [];
    for (const w of this.waters) {
      const river = w.kind === 'stream' || w.ribbon;
      const dry = w.kind === 'sludge' || (!river && isDryWasteland(this, w.x, w.z));
      if (!dry) { keep.push(w); continue; }
      w.dryGone = true;
      this.waterHash.drop(w);
      this.centreHash.drop(w);
    }
    this.waters = keep;
  }

  /** Trees and rocks sitting on the centre line in front of a cave mouth, removed after layout. */
  _clearCaveApproaches() {
    if (!this.ewokCaves?.length || !this.decor) return;
    const kill = [];
    const consider = (obj) => {
      if (!obj) return;
      for (let i = 0; i < this.ewokCaves.length; i++) {
        const loc = caveLocal(this.ewokCaves[i], obj.x, obj.z);
        if (loc.depth <= -5 && loc.depth >= -22 && Math.abs(loc.lat) <= 3.2) { kill.push(obj); return; }
      }
    };
    for (const t of this.decor.trees || []) consider(t);
    for (const r of this.decor.rocks || []) consider(r);
    if (!kill.length) return;
    const set = new Set(kill);
    this.decor.trees = (this.decor.trees || []).filter((t) => !set.has(t));
    this.decor.rocks = (this.decor.rocks || []).filter((t) => !set.has(t));
    this.props = this.props.filter((p) => !set.has(p));
    const cols = [];
    for (const obj of kill) {
      for (const col of this.colliders) {
        if (col.kind !== 'tree' && col.kind !== 'rock') continue;
        if (Math.hypot(col.x - obj.x, col.z - obj.z) < 1.6) cols.push(col);
      }
    }
    if (!cols.length) return;
    const cset = new Set(cols);
    this.colliders = this.colliders.filter((c) => !cset.has(c));
    for (const col of cset) this.colHash.drop(col);
  }

  _havenBlocked(plan, x, z) {
    if ((x - HAVEN.x) ** 2 + (z - HAVEN.z) ** 2 > HAVEN.floorR * HAVEN.floorR) return true;
    if (Math.hypot(x - plan.x, z - plan.z) < 6.2) return true;
    for (const t of plan.terraces || []) {
      if (Math.abs(x - t.x) < (t.hw || 2) + 1 && Math.abs(z - t.z) < (t.hd || 2) + 1) return true;
    }
    const spots = [];
    for (const key of ['homes', 'stalls', 'pillars', 'lanterns', 'pearls']) {
      for (const s of plan[key] || []) spots.push(s);
    }
    for (const key of ['hall', 'chest', 'vendor', 'armourer', 'bench', 'plot', 'spawn', 'arch', 'gate', 'ability']) {
      if (plan[key]) spots.push(plan[key]);
    }
    for (const s of spots) {
      if (s && Number.isFinite(s.x) && Math.hypot(x - s.x, z - s.z) < 3) return true;
    }
    if (plan.range?.sign && Math.hypot(x - plan.range.sign.x, z - plan.range.sign.z) < 3) return true;
    return this._blocked(x, z, 0.4);
  }

  _havenFree(plan, x, z, salt) {
    let h = 2166136261;
    for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619) >>> 0;
    for (let ring = 0; ring < 18; ring++) {
      const n = 6 + ring * 4;
      for (let i = 0; i < n; i++) {
        const a = ((i + (h & 7)) / n) * Math.PI * 2;
        const px = x + Math.cos(a) * ring * 1.6;
        const pz = z + Math.sin(a) * ring * 1.6;
        if ((px - HAVEN.x) ** 2 + (pz - HAVEN.z) ** 2 > (HAVEN.floorR - 2) ** 2) continue;
        if (!this._havenBlocked(plan, px, pz)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }

  /** Shell Sweet Home materials on the Coralhaven floor. Appended so existing gather ids stay put. */
  _seatHavenGather() {
    if (!this.banded) return;
    const fixed = [
      { id: 'o_haven_shell_0', kind: 'shellhalf', x: 4, z: 747, s: 1.3, rot: 0.4 },
      { id: 'o_haven_pebble_0', kind: 'pebble', x: -12, z: 748, s: 1.1, rot: 1.1 },
      { id: 'o_haven_pebble_1', kind: 'pebble', x: 17, z: 785, s: 1.1, rot: 2.2 },
      { id: 'o_haven_pebble_2', kind: 'pebble', x: -9, z: 788, s: 1.1, rot: 0.7 },
    ];
    const canonical = this.seed === (this.cfg.worldSeed ?? 45);
    let plan = null;
    for (const it of fixed) {
      let x = it.x, z = it.z;
      if (!canonical) {
        plan = plan || planVillage(this);
        if (this._havenBlocked(plan, x, z)) {
          const p = this._havenFree(plan, x, z, it.id);
          x = p.x; z = p.z;
        }
      }
      this.gather.push({ id: it.id, kind: it.kind, x, z, y: this.heightAt(x, z), rot: it.rot, s: it.s, haven: true });
    }
  }

  /** Top of a Coralhaven rim collider under (x, z), or null. */
  havenRimTop(x, z) {
    const list = this.colHash.at(x, z);
    let top = null;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.havenRim || c.r == null || c.ceiling == null) continue;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz > c.r * c.r) continue;
      if (top == null || c.ceiling > top) top = c.ceiling;
    }
    return top;
  }

  /** Find a fence collider near (x, z) (used for post climbing and continuous rail walking). */
  fencesNear(x, z) {
    const list = this.colHash.at(x, z);
    const out = [];
    for (let i = 0; i < list.length; i++) if (list[i].fence) out.push(list[i]);
    return out;
  }

  resolve(x, z, rad, out = { x, z, hit: false }) {
    out.x = x; out.z = z; out.hit = false; out.col = null;
    for (let pass = 0; pass < 2; pass++) {
      const list = this.colHash.at(out.x, out.z);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.walkOver && out.walkRocks) continue;
        if (c.fence && out.squeeze) continue;
        if (c.ceiling != null && out.y != null && out.y > c.ceiling) continue;
        if (c.r !== undefined) {
          const dx = out.x - c.x, dz = out.z - c.z;
          const d = Math.hypot(dx, dz), m = c.r + rad;
          if (d < m) {
            const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0;
            out.x = c.x + nx * m; out.z = c.z + nz * m; out.hit = true; out.col = c;
          }
        } else {
          const pushed = pushOutBox(c, out.x, out.z, rad);
          if (pushed) {
            out.x = pushed.x; out.z = pushed.z; out.hit = true; out.col = c;
          }
        }
      }
    }
    const prevX = out.prevX, prevZ = out.prevZ;
    const inEwokCave = resolveCaveWalls(this.ewokCaves, out.x, out.z, rad, out);
    const inSea = resolveSeaCaveWalls(this.seaCaves, out.x, out.z, rad, out);
    if (prevX !== undefined) delete out.prevX;
    if (prevZ !== undefined) delete out.prevZ;
    const inCave = inEwokCave || inSea;
    if (this.banded && !inCave) {     // the soft wall up in the foothills and past the outer reef (no damage, no UI: it simply holds)
      const ox = out.x, oz = out.z, hit = out.hit;
      this.clampToBounds(ox, oz, out);
      out.hit = hit || out.x !== ox || out.z !== oz;
    }
    return out;
  }


  /** habitat sampling for predators: a free spot inside one of the named biomes (and, optionally, of a ground type) */
  habitatSpot(biomes, types, minFromStart = 35, minW = 0.5) {
    const ids = biomes ? biomes.map((n) => B[n]) : null;
    for (let i = 0; i < 500; i++) {
      const x = this.rnd.range(-this.half + 40, this.half - 40);
      const z = this.rnd.range(-this.half + 40, this.half - 40);
      if (Math.hypot(x - this.start.x, z - this.start.z) < minFromStart) continue;
      if (ids) { const w = this.biomes.weights(x, z); let ok = false; for (const id of ids) if (w[id] > minW) { ok = true; break; } if (!ok) continue; }
      if (types && !types.includes(this.baseType(x, z))) continue;
      const h = this.heightAt(x, z);
      if (h < 0.3) continue;
      if (this._blocked(x, z, 1.5)) continue;
      return { x, z };
    }
    return null;
  }
  /** a random reachable land point inside a biome (used by tests / teleport hooks): the most "central" of a few tries */
  findBiomeSpot(name, tries = 4000, clear = 7) {
    const id = B[name]; let best = null, bw = 0;
    const rnd = mulberry32(this.seed ^ 0xabcdef);
    const reedsNear = (x, z, r) => { for (const q of this.decor.reeds) if (Math.abs(q.x - x) < r && Math.abs(q.z - z) < r) return true; return false; };
    for (let i = 0; i < tries; i++) {
      const x = rnd.range(-this.half + 30, this.half - 30), z = rnd.range(-this.half + 30, this.half - 30);
      if (this.banded && (this.edgeOut(x, z) > -15 || z > EDGE.sea - 20)) continue;
      const w = this.biomes.weights(x, z)[id];
      if (w <= bw) continue;
      const h = this.heightAt(x, z);
      if (name !== 'sea' && h < 0.3) continue;
      if (name === 'sea' && !(this.isSea(x, z) && h < -1.2 && h > -4)) continue;
      // keep the spot clear of trees, rocks, props and reeds so a camera there sees something
      if (name !== 'sea' && (this._blocked(x, z, clear) || reedsNear(x, z, 5))) continue;
      best = { x, z, w }; bw = w;
      if (w > 0.97) break;
    }
    if ((!best || bw < 0.75) && clear > 1.2) { const alt = this.findBiomeSpot(name, tries, clear > 3 ? 3 : 1.2); if (alt && (!best || alt.w > bw)) return alt; }
    return best;
  }

}
