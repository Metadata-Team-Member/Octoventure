// River-mouth filtration: where the station sits, and how the clean-up advances.
// No rendering here, so saves and tests can use it on their own.
const FROM = 0x3aa6d6;
const TO = 0x5fd3e0;

export const FILTRATION_MILESTONES = [
  { at: 25, bit: 1, heading: 'River clean-up 25%', text: 'The water near the station is starting to look clearer.' },
  { at: 50, bit: 2, heading: 'River clean-up 50%', text: 'Halfway there! The river is losing its dull, oily shimmer.' },
  { at: 75, bit: 4, heading: 'River clean-up 75%', text: 'Almost done. The river sparkles a little more each minute.' },
  { at: 100, bit: 8, heading: 'River clean-up 100%!', text: 'The river is clear and bright again. Talk to Alchemist Vesper to package the filtered waste.' },
];

const FOUNDATION = 'An old stone foundation by the river. It looks like it was built for something.';
const FOUNDATION_HINT = 'This could be the place for the filtration system Vesper mentioned.';

const FOOT_X = [-2.5, 0, 3.7];
const FOOT_Z = [-2.1, 0, 2.3];

const SITE_ORDER = [{ s: 0.965, d: 11 }];
for (const s of [0.955, 0.96, 0.97]) {
  for (const d of [10.5, 11.5, 12, 12.5]) SITE_ORDER.push({ s, d });
}

export function emptyFiltration() {
  return { built: false, progress: 0, wastePackaged: false, toasted: 0 };
}

function clampProgress(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, v));
}

export function milestoneMask(progress) {
  let mask = 0;
  const p = clampProgress(progress);
  for (const m of FILTRATION_MILESTONES) if (p >= m.at) mask |= m.bit;
  return mask;
}

/** Repair a saved block. The factory must be shut down before the station can exist. */
export function cleanFiltration(raw, factoryComplete) {
  const e = emptyFiltration();
  const src = raw && typeof raw === 'object' ? raw : {};
  e.built = src.built === true;
  e.progress = clampProgress(src.progress);
  e.wastePackaged = src.wastePackaged === true;
  if (!factoryComplete) {
    e.built = false;
    e.progress = 0;
  }
  if (!e.built) e.progress = 0;
  if (e.progress < 100) e.wastePackaged = false;
  e.toasted = milestoneMask(e.progress);
  return e;
}

export function filtrationBlock(state, factoryComplete) {
  const s = cleanFiltration(state, !!factoryComplete);
  return { built: s.built, progress: +s.progress.toFixed(4), wastePackaged: s.wastePackaged };
}

/** Milestones crossed since `prev`, each only once. Progress never goes backwards. */
export function advanceFiltration(state, dt) {
  if (!state?.built) return [];
  const prev = clampProgress(state.progress);
  const step = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.progress = Math.min(100, prev + step * (100 / 120));
  return crossedMilestones(state, prev);
}

export function jumpFiltration(state, pct) {
  if (!state?.built) return [];
  const prev = clampProgress(state.progress);
  const next = clampProgress(pct);
  state.progress = Math.max(prev, next);
  return crossedMilestones(state, prev);
}

function crossedMilestones(state, prev) {
  if (typeof state.toasted !== 'number' || !Number.isFinite(state.toasted)) state.toasted = milestoneMask(prev);
  const fired = [];
  for (const m of FILTRATION_MILESTONES) {
    if (state.toasted & m.bit) continue;
    if (prev < m.at && state.progress >= m.at - 1e-6) {
      state.toasted |= m.bit;
      fired.push(m);
    }
  }
  return fired;
}

export function needleSweep(progress) {
  return -Math.PI * (260 / 180) * (clampProgress(progress) / 100);
}

export function riverColour(progress, built) {
  if (!built || !(progress > 0)) return FROM;
  const t = clampProgress(progress) / 100;
  const fr = (FROM >> 16) & 255, fg = (FROM >> 8) & 255, fb = FROM & 255;
  const tr = (TO >> 16) & 255, tg = (TO >> 8) & 255, tb = TO & 255;
  const r = Math.round(fr + (tr - fr) * t);
  const g = Math.round(fg + (tg - fg) * t);
  const b = Math.round(fb + (tb - fb) * t);
  return (r << 16) | (g << 8) | b;
}

export function foundationLine(vesperSaid) {
  return vesperSaid ? FOUNDATION_HINT : FOUNDATION;
}

function creekNodes(world) {
  return (world?.creek || []).filter((p) => p && p.r != null && Number.isFinite(p.x) && Number.isFinite(p.z));
}

function nearestNode(nodes, s) {
  let best = null, bd = Infinity, bi = -1;
  for (let i = 0; i < nodes.length; i++) {
    const d = Math.abs((nodes[i].s ?? 0) - s);
    if (d < bd) { bd = d; best = nodes[i]; bi = i; }
  }
  return { node: best, index: bi };
}

function eastNormal(nodes, index) {
  const a = nodes[Math.max(0, index - 2)];
  const b = nodes[Math.min(nodes.length - 1, index + 2)];
  let tx = b.x - a.x, tz = b.z - a.z;
  const len = Math.hypot(tx, tz) || 1;
  tx /= len; tz /= len;
  let nx = -tz, nz = tx;
  if (nx < 0 || (Math.abs(nx) < 1e-8 && nz < 0)) { nx = -nx; nz = -nz; }
  return { nx, nz };
}

function tooNear(x, z, rad, site) {
  const reach = 4 + (Number.isFinite(rad) ? Math.max(0, rad) : 0);
  return (x - site.x) ** 2 + (z - site.z) ** 2 < reach * reach;
}

function siteClear(world, site) {
  const co = Math.cos(site.yaw), si = Math.sin(site.yaw);
  let minH = Infinity, maxH = -Infinity;
  for (const lx of FOOT_X) {
    for (const lz of FOOT_Z) {
      const x = site.x + lx * co + lz * si;
      const z = site.z - lx * si + lz * co;
      if (world.waterAt?.(x, z)) return false;
      if (world.isRoad?.(x, z, 0.4)) return false;
      const h = world.heightAt(x, z);
      if (!Number.isFinite(h)) return false;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
  }
  if (maxH - minH >= 0.35) return false;
  if (world.waterAt?.(site.x, site.z)) return false;
  for (const c of world.colliders || []) {
    if (c.kind === 'filtration') continue;
    const rad = c.r != null ? c.r : Math.hypot(c.hw || 0, c.hd || 0);
    if (tooNear(c.x, c.z, rad, site)) return false;
  }
  for (const p of world.props || []) if (tooNear(p.x, p.z, 0.6, site)) return false;
  for (const h of world.hides || []) if (tooNear(h.x, h.z, h.r || 0, site)) return false;
  for (const g of world.gather || []) if (tooNear(g.x, g.z, 0.4, site)) return false;
  return true;
}

function candidate(world, nodes, spec) {
  const { node, index } = nearestNode(nodes, spec.s);
  if (!node) return null;
  const n = eastNormal(nodes, index);
  const x = node.x + n.nx * spec.d;
  const z = node.z + n.nz * spec.d;
  const yaw = Math.atan2(-n.nz, n.nx);
  const y = world.heightAt(x, z);
  return { x, z, y, yaw, nx: n.nx, nz: n.nz, s: node.s, dist: spec.d, anchorX: node.x, anchorZ: node.z };
}

/** East-bank site. Same spot every time for a seed. No random numbers. */
export function filtrationSite(world) {
  const nodes = creekNodes(world);
  if (!nodes.length || typeof world?.heightAt !== 'function') return null;
  let first = null;
  for (const spec of SITE_ORDER) {
    const site = candidate(world, nodes, spec);
    if (!site) continue;
    if (!first) first = site;
    if (siteClear(world, site)) return site;
  }
  return first;
}
