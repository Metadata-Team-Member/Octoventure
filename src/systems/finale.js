// The finale: where the mountain entrance sits, how the cavern path stays safe,
// and the three saved flags. No rendering here, so saves and tests can use it alone.
export function emptyFinale() {
  return { wasteDisposed: false, celebrated: false, inside: false };
}

/** Repair a saved block. The waste must be packaged before the finale can begin. */
export function cleanFinale(raw, wastePackaged) {
  const e = emptyFinale();
  const src = raw && typeof raw === 'object' ? raw : {};
  e.wasteDisposed = src.wasteDisposed === true;
  e.celebrated = src.celebrated === true;
  e.inside = src.inside === true;
  if (!wastePackaged) {
    e.wasteDisposed = false;
    e.celebrated = false;
    e.inside = false;
  }
  if (!e.wasteDisposed) e.celebrated = false;
  return e;
}

export function finaleBlock(state, wastePackaged) {
  const s = cleanFinale(state, !!wastePackaged);
  return { wasteDisposed: s.wasteDisposed, celebrated: s.celebrated, inside: s.inside };
}

export function lavaPathX(z) {
  if (z >= -3 || z <= -37) return 0;
  const t = (-z - 3) / 34;
  return 3.2 * Math.sin(Math.PI * 2 * t) * Math.pow(Math.sin(Math.PI * t), 1.35);
}

const OVERLOOK = { x: 0, z: -42.5, r: 4.45 };
const DROP = { x: 0, z: -47.2 };
const EXIT = { x: 0, z: -0.8 };

/** Keep feet inside the path, the overlook, and short of the exit arch.
 *  The walkable floor is the union of the path corridor and the overlook disc;
 *  the path runs a little into the disc so there is no seam to get stuck on
 *  when walking back from the lava to the door. */
export function clampLavaWalk(x, z, rad) {
  const pad = Math.min(0.7, Math.max(0, rad || 0));
  const half = Math.max(0.7, 2.15 - pad);
  const reach = Math.max(1.4, OVERLOOK.r - pad);
  // path corridor, overlapping the overlook disc by about 2 m
  let ax = x, az = z;
  if (az > -0.8) az = -0.8;
  if (az < -40.5) az = -40.5;
  const cx = lavaPathX(az);
  if (ax > cx + half) ax = cx + half;
  if (ax < cx - half) ax = cx - half;
  // overlook disc
  let dx = x - OVERLOOK.x, dz = z - OVERLOOK.z;
  const d = Math.hypot(dx, dz) || 1;
  if (d > reach) { dx *= reach / d; dz *= reach / d; }
  const bx = OVERLOOK.x + dx, bz = OVERLOOK.z + dz;
  const da = Math.hypot(ax - x, az - z), db = Math.hypot(bx - x, bz - z);
  return da <= db ? { x: ax, z: az } : { x: bx, z: bz };
}

export function createLavaProxy() {
  return {
    hides: [],
    tunnels: [],
    raining: false,
    gates: null,
    sunny: false,
    dryMult: 0.25,
    seaLevel: -40,
    typeAt() { return 'rock'; },
    heightAt() { return 0; },
    deckAt() { return null; },
    isSea() { return false; },
    isShallow() { return false; },
    normalAt(x, z, out = { x: 0, y: 1, z: 0 }) { out.x = 0; out.y = 1; out.z = 0; return out; },
    harshAt() { return 0; },
    biomeAt() { return 'wasteland'; },
    bandAt() { return 4; },
    waterAt() { return null; },
    resolve(x, z, rad, out) {
      const c = clampLavaWalk(x, z, rad);
      if (out) {
        out.x = c.x;
        out.z = c.z;
        out.hit = Math.hypot(c.x - x, c.z - z) > 0.001;
        if (!Number.isFinite(out.y)) out.y = 0;
      }
      return c;
    },
  };
}

/** Pull the camera back toward the octopus so it stays in the open cavern. */
export function clampLavaCamera(o, want) {
  if (!o || !want) return;
  const tx = o.x, ty = (o.y || 0) + 0.9 * (o.sz || 1), tz = o.z;
  const dx = want.x - tx, dy = want.y - ty, dz = want.z - tz;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const ok = (x, y, z) => {
    if (y < 0.35 || y > 6.8) return false;
    const c = clampLavaWalk(x, z, 0);
    return Math.hypot(c.x - x, c.z - z) < 0.35;
  };
  if (ok(want.x, want.y, want.z)) return;
  const n = Math.min(48, Math.max(1, Math.ceil(len / 0.25)));
  let lx = tx, ly = ty, lz = tz;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const sx = tx + dx * t, sy = ty + dy * t, sz = tz + dz * t;
    if (!ok(sx, sy, sz)) { want.x = lx; want.y = ly; want.z = lz; return; }
    lx = sx; ly = sy; lz = sz;
  }
}

export function lavaNearDrop(x, z, reach = 3.2) {
  return Math.hypot(x - DROP.x, z - DROP.z) <= reach;
}

export function lavaNearExitTalk(x, z, reach = 2.4) {
  return Math.hypot(x, z + 0.5) <= reach;
}

export function lavaWalksOut(x, z) {
  return z > -1.2 && Math.abs(x) < 2;
}

/** Centreline samples from here to the overlook, or back to the exit. */
export function lavaRoute(x, z, disposed) {
  const pts = [{ x, z }];
  if (!disposed) {
    let zz = Math.min(z, -2);
    while (zz > DROP.z + 5.5) {
      zz -= 6;
      pts.push({ x: lavaPathX(Math.max(zz, -37)), z: Math.max(zz, -37) });
    }
    pts.push({ x: DROP.x, z: DROP.z });
  } else {
    let zz = z;
    while (zz < EXIT.z - 5.5) {
      zz += 6;
      pts.push({ x: lavaPathX(zz), z: zz });
    }
    pts.push({ x: EXIT.x, z: EXIT.z });
  }
  return pts;
}

export function lavaGuideTarget(x, z, disposed) {
  const route = lavaRoute(x, z, disposed);
  let target = route[route.length - 1];
  for (let i = 1; i < route.length; i++) {
    const p = route[i];
    if (Math.hypot(p.x - x, p.z - z) > 3.5) { target = p; break; }
  }
  return {
    x: target.x, z: target.z, y: 0.7,
    label: disposed ? 'Cavern exit' : 'Lava overlook',
  };
}

function xScan() {
  const xs = [-140];
  for (let step = 20; step <= 520; step += 20) {
    xs.push(-140 + step, -140 - step);
  }
  return xs;
}

function dist2d(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

function clearance(world, x, z) {
  let col = 1e9;
  const cols = world.colliders || [];
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (c.kind === 'lava') continue;
    const rad = c.r != null ? c.r : Math.hypot(c.hw || 0, c.hd || 0);
    const d = dist2d(x, z, c.x, c.z) - rad;
    if (d < col) col = d;
  }
  let item = 1e9;
  const lists = [world.gather, world.props, world.shells, world.babies];
  for (let n = 0; n < lists.length; n++) {
    const list = lists[n];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || it.x == null) continue;
      const d = dist2d(x, z, it.x, it.z);
      if (d < item) item = d;
    }
  }
  let cave = 1e9;
  const caves = world.ewokCaves || [];
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    const d = dist2d(x, z, c.x, c.z);
    if (d < cave) cave = d;
  }
  const fac = (world.landmarks || []).find((l) => l.kind === 'factory');
  const factory = fac ? dist2d(x, z, fac.x, fac.z) : 1e9;
  const vesper = (world.npcCamps || []).find((c) => c.id === 'waste');
  const camp = vesper ? dist2d(x, z, vesper.x, vesper.z) : 1e9;
  const river = typeof world.creekDist === 'function' ? world.creekDist(x, z) : 1e9;
  return { col, item, cave, factory, camp, river };
}

function slopeOk(world, x, z) {
  const h = (px, pz) => world.heightAt(px, pz);
  const ns = (h(x, z - 6) - h(x, z + 6)) / 12;
  const ew = Math.abs(h(x + 5, z) - h(x - 5, z)) / 10;
  return ns >= 0.12 && ns <= 0.42 && ew <= 0.14;
}

/** First clear wasteland foothill, or the seed-45 spot if nothing else fits. */
export function lavaEntranceSite(world) {
  const fallback = () => ({
    x: -140, z: -720, y: world.heightAt(-140, -720), yaw: 0, fallback: true,
  });
  if (!world?.heightAt || !world.biomeAt) return { x: -140, z: -720, y: 0, yaw: 0, fallback: true };
  const xs = xScan();
  for (const z of [-720, -710, -730]) {
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      if (world.biomeAt(x, z) !== 'wasteland') continue;
      if (!slopeOk(world, x, z)) continue;
      const c = clearance(world, x, z);
      if (c.col < 12 || c.item < 10 || c.factory < 90 || c.camp < 70 || c.cave < 100 || c.river < 40) continue;
      return { x, z, y: world.heightAt(x, z), yaw: 0, fallback: false };
    }
  }
  return fallback();
}

export function entranceLocal(site, lx, lz) {
  const yaw = site?.yaw || 0;
  const co = Math.cos(yaw), si = Math.sin(yaw);
  return {
    x: site.x + lx * co + lz * si,
    z: site.z - lx * si + lz * co,
  };
}

export function entranceReturn(site, world) {
  const p = entranceLocal(site || { x: -140, z: -720, yaw: 0 }, 0, 2.6);
  const y = world?.heightAt ? world.heightAt(p.x, p.z) : (site?.y || 0);
  return { x: p.x, z: p.z, y, heading: 0 };
}

export const ALCOVE_PROMPT = 'Look at the rocky alcove';
export const ENTER_PROMPT = 'Enter volcanic cavern';
export const LEAVE_PROMPT = 'Leave cavern';
export const DROP_PROMPT = 'Drop toxic waste into the lava';
export const INSPECT_LINE = 'A strange rocky alcove in the mountain. Nothing to do here yet.';
export const BLOCKED_LINE = 'The rocky passage is blocked for now. Try again in a moment.';
export const DROP_TOAST = {
  heading: 'Toxic waste disposed!',
  description: 'Head back to Coralhaven for the celebration.',
};
export const HERO_TOAST = {
  heading: 'Reef Hero',
  description: 'Coralhaven is celebrating. Not a single pearl — just a grateful reef.',
};

export const FINALE_CHECKS = [
  { icon: 'case_star', label: 'Secret mountain entrance found', key: 'found' },
  { icon: 'case_circle', label: 'Toxic waste disposed in the lava pit', key: 'disposed' },
  { icon: 'case_diamond', label: 'Story complete — Coralhaven celebrates!', key: 'celebrated' },
];

export const FINALE_LINES = [
  'You did it, little blue! The reef can breathe easy again.',
  'You shut the old factory, cleaned the river, and tucked that nasty waste where it can never leak.',
  'Coralhaven is having a little celebration, just for you. You are our Reef Hero!',
];

export const WARM_LINES = {
  sea: 'The reef is sparkling today. Thank you, little Reef Hero.',
  shore: 'The tide looks happier. Coralhaven is celebrating you.',
  town: 'Word got around the creek. You are the reef\'s hero.',
  bush: 'The river smells like rain again. Well done, little one.',
  outback: 'Even the red country heard. The reef is safe.',
  waste: 'The waste is gone for good. I am glad we did this together.',
};
