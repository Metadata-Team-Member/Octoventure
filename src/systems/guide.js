// Guide (G): a soft teal beacon over the current objective and a trail of glowing bubbles that
// leads around buildings, fences and walls. Off by default. One instanced bubble draw, one beacon draw.
import * as THREE from 'three';
import { trackedId, stepStatus, stepWhere, activeNext } from './missions.js';
import { canUseLock, factoryDoorPoint } from './factoryLock.js';
import { factoryGuideTarget, factoryRoute } from './factoryInterior.js';
import { lavaGuideTarget, lavaRoute } from './finale.js';
import { factoryFloor } from '../world/factoryInteriorColliders.js';
import { caveDeckAt, caveLocal, TUNNEL_LEN } from '../world/ewokCaveSpots.js';
import { standHeightAt } from '../world/village.js';

const MAX_BUBBLES = 64;
const SPACING = 2.0;
const LEAD = 110;
const CELL = 2.0;
const FADE_TOGGLE = 0.3;

function orientedPad(c, x, z, pad) {
  let lx = x - c.x, lz = z - c.z;
  if (c.ca != null) {
    const dx = lx, dz = lz;
    lx = dx * c.ca - dz * c.cb;
    lz = dx * c.cb + dz * c.ca;
  }
  return Math.abs(lx) < c.hw + pad && Math.abs(lz) < c.hd + pad;
}

function bubbleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 30, 2, 32, 32, 30);
  grd.addColorStop(0, 'rgba(235,255,255,0.95)');
  grd.addColorStop(0.35, 'rgba(150,240,245,0.55)');
  grd.addColorStop(0.72, 'rgba(70,210,220,0.28)');
  grd.addColorStop(0.9, 'rgba(120,245,250,0.75)');
  grd.addColorStop(1, 'rgba(80,220,230,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(32, 32, 30, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Guide {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.fade = 0;
    this.time = 0;
    this.repath = 0;
    this.path = [];
    this.bubbles = [];
    this.bubbleN = 0;
    this.target = null;

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x5fe6e0, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 16, 18, 1, true), beamMat);
    this.beam.position.y = 8;
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 6;
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xc8fffb, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 16, 10, 1, true), coreMat);
    this.core.position.y = 8;
    this.core.frustumCulled = false;
    this.core.renderOrder = 6;
    this.beacon = new THREE.Group();
    this.beacon.add(this.beam, this.core);
    this.beacon.visible = false;
    this.beacon.frustumCulled = false;
    game.scene.add(this.beacon);

    const geo = new THREE.PlaneGeometry(1, 1);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BUBBLES), 1);
    geo.setAttribute('aAlpha', this.alpha);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { map: { value: bubbleTexture() }, uFade: { value: 0 } },
      vertexShader: `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vA;
        void main() {
          vUv = uv;
          vA = aAlpha;
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map;
        uniform float uFade;
        varying vec2 vUv;
        varying float vA;
        void main() {
          vec4 t = texture2D(map, vUv);
          float a = t.a * vA * uFade;
          if (a < 0.004) discard;
          gl_FragColor = vec4(t.rgb, a);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_BUBBLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    game.scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._p = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
  }

  toggle() {
    this.on = !this.on;
    this.repath = 0;
    return this.on;
  }

  groundY(x, z) {
    if (this.game.lavaInside) return 0.45;
    if (this.game.factoryInside) return factoryFloor(x, z, this.game.octopus?.y || 0) + 0.35;
    const w = this.game.world;
    // Same floor the octopus stands on: seabed, Coralhaven plaza medallion, terrace stages, puddle surfaces.
    let y = standHeightAt(w, x, z);
    const rock = w.rockSurfaceAt?.(x, z);
    if (rock != null && rock > y) y = rock;
    const deck = caveDeckAt(w.ewokCaves, x, z, (px, pz) => w.heightAt(px, pz));
    if (deck != null && deck > y) y = deck;
    const d2 = w.deckAt?.(x, z);
    if (d2 != null && d2 > y) y = d2;
    // In the sea the octopus swims above the seabed: keep the bubbles in the water column near the cruise depth
    // instead of burying them on the seabed where the terrace and water hide them.
    if (w.isSea?.(x, z)) {
      const cruise = w.havenCruise?.(x, z);
      const swimY = cruise != null ? w.seaLevel - cruise : w.seaLevel - 1.2;
      if (swimY > y + 0.3) y = swimY - 0.6;
    }
    const t = this.target;
    if (t?.dip && Math.hypot(x - t.x, z - t.z) < 12) {
      const floor = w.heightAt(x, z) + 0.4;
      const k = 1 - Math.hypot(x - t.x, z - t.z) / 12;
      y = y + (floor - y) * k;
    }
    return y;
  }

  /** Current objective: a placed map waypoint first, then the tracked mission step, then Coralhaven, then a baby. */
  objective() {
    const g = this.game, w = g.world;
    if (!w) return null;
    if (g.waypoint) return { x: g.waypoint.x, z: g.waypoint.z, dip: !!g.waypoint.dip };
    if (g.lavaInside) {
      const t = lavaGuideTarget(g.octopus?.x || 0, g.octopus?.z || 0, !!g.finale?.wasteDisposed);
      return { x: t.x, z: t.z, y: 0.55, label: t.label };
    }
    if (g.factoryInside) {
      const t = factoryGuideTarget(g.factoryInterior, g.octopus?.x || 0, g.octopus?.z || 0);
      if (t) return { x: t.x, z: t.z, y: factoryFloor(t.x, t.z, 0) + 0.4, label: t.label };
    }
    if (canUseLock(g.caseFile) && !g.factoryUnlocked) {
      const door = factoryDoorPoint(w);
      if (door) return { x: door.x, z: door.z, y: door.y, label: 'Factory door' };
    }
    if (g.factoryUnlocked && !g.factoryInterior?.complete) {
      const door = factoryDoorPoint(w);
      if (door) return { x: door.x, z: door.z, y: door.y, label: 'Factory door' };
    }
    const filt = g.filtration;
    const site = g.filtrationSite;
    if (g.factoryInterior?.complete && filt && !filt.built && site) {
      return { x: site.x, z: site.z, y: (site.y || 0) + 0.7, label: 'River mouth' };
    }
    if (filt?.built && filt.progress >= 100 && !filt.wastePackaged) {
      const who = g.placeOf?.('npc:waste');
      if (who) return { x: who.x, z: who.z, label: 'Alchemist Vesper' };
    }
    if (filt?.wastePackaged && !g.finale?.wasteDisposed && g.lavaSite) {
      return { x: g.lavaSite.x, z: g.lavaSite.z, y: (g.lavaSite.y || 0) + 0.8, label: 'Secret Mountain Entrance' };
    }
    if (g.finale?.wasteDisposed && !g.finale?.celebrated) {
      const nana = g.placeOf?.('npc:sea');
      if (nana) return { x: nana.x, z: nana.z, label: 'Nana Pearl' };
    }
    const filtering = !!(filt?.built && filt.progress < 100);
    const nxt = activeNext(g.missions);
    if (nxt) {
      const p = g.placeOf?.('npc:' + nxt);
      if (p) return p;
    }
    const id = trackedId(g.missions);
    if (id) {
      const rows = stepStatus(g.missions, id, g.missionCtx?.() || { count: () => 0 });
      const cur = rows.find((r) => r.current);
      let where = stepWhere(cur);
      if (!where) {
        const nxt = rows.find((r) => !r.done && stepWhere(r));
        where = nxt ? stepWhere(nxt) : null;
      }
      const p = where ? g.placeOf(where) : null;
      if (where === 'craft:glowmix') return null;
      if (typeof where === 'string' && where.startsWith('ingredient:') && !p) return null;
      if (p) return p;
    }
    if (filtering && site) return { x: site.x, z: site.z, y: (site.y || 0) + 0.9, label: 'Filtration station' };
    const met = g.missions?.met || [];
    const sea = (w.npcCamps || []).find((c) => c.id === 'sea');
    if (!met.includes('sea') && sea) return { x: sea.x, z: sea.z };
    const o = g.octopus;
    let best = null, bd = Infinity;
    for (const b of w.babies || []) {
      if (b.found) continue;
      const d = (b.x - o.x) ** 2 + (b.z - o.z) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    if (best) return { x: best.x, z: best.z };
    if (sea) return { x: sea.x, z: sea.z };
    return null;
  }

  blocked(x, z) {
    const w = this.game.world;
    const caves = w.ewokCaves;
    if (caves && caves.length) {
      for (let i = 0; i < caves.length; i++) {
        const c = caves[i];
        const loc = caveLocal(c, x, z);
        const mouth = Math.abs(loc.lat) <= 1.55 && loc.depth > -1.4 && loc.depth < TUNNEL_LEN + 0.3;
        if (mouth) continue;
        if (loc.depth >= -0.45 && loc.depth <= 16.8 && Math.abs(loc.lat) <= 4.97) return true;
      }
    }
    const list = w.colHash.at(x, z);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.walkOver) continue;
      if (c.r !== undefined) {
        const rr = c.r + 0.45;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 < rr * rr) return true;
      } else if (orientedPad(c, x, z, 0.45)) return true;
    }
    return false;
  }

  /** A grid cell is blocked when an obstacle overlaps the cell square, so thin fences between cell centres still count. */
  cellBlocked(x, z) {
    if (this.blocked(x, z)) return true;
    const w = this.game.world;
    const half = CELL * 0.5;
    const list = w.colHash.at(x, z);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.walkOver) continue;
      if (c.r !== undefined) {
        const dx = Math.max(Math.abs(x - c.x) - half, 0), dz = Math.max(Math.abs(z - c.z) - half, 0);
        const rr = c.r + 0.3;
        if (dx * dx + dz * dz < rr * rr) return true;
      } else if (orientedPad(c, x, z, half + 0.3)) return true;
    }
    return false;
  }

  deepSea(x, z) {
    const w = this.game.world;
    return !!(w.isSea?.(x, z) && (w.seaDepth?.(x, z) ?? 0) > 1.2);
  }

  findPath(sx, sz, tx, tz) {
    const dx = tx - sx, dz = tz - sz;
    const dist = Math.hypot(dx, dz);
    let gx = tx, gz = tz;
    if (dist > LEAD) { gx = sx + dx / dist * LEAD; gz = sz + dz / dist * LEAD; }
    const n = Math.ceil((LEAD + 16) / CELL) * 2 + 1;
    const ox = sx - ((n - 1) / 2) * CELL, oz = sz - ((n - 1) / 2) * CELL;
    const idx = (ix, iz) => iz * n + ix;
    const cx = (ix) => ox + ix * CELL, cz = (iz) => oz + iz * CELL;
    const clampi = (v) => Math.max(1, Math.min(n - 2, v));
    const sIx = clampi(Math.round((sx - ox) / CELL)), sIz = clampi(Math.round((sz - oz) / CELL));
    let gIx = clampi(Math.round((gx - ox) / CELL)), gIz = clampi(Math.round((gz - oz) / CELL));
    const N = n * n;
    const blocked = new Uint8Array(N);
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) blocked[idx(ix, iz)] = this.cellBlocked(cx(ix), cz(iz)) ? 1 : 0;
    blocked[idx(sIx, sIz)] = 0;
    if (blocked[idx(gIx, gIz)]) {
      let best = null, bd = Infinity;
      for (let r = 1; r <= 4 && !best; r++) {
        for (let dz2 = -r; dz2 <= r; dz2++) for (let dx2 = -r; dx2 <= r; dx2++) {
          const ix = gIx + dx2, iz = gIz + dz2;
          if (ix < 1 || iz < 1 || ix >= n - 1 || iz >= n - 1 || blocked[idx(ix, iz)]) continue;
          const d = dx2 * dx2 + dz2 * dz2;
          if (d < bd) { bd = d; best = [ix, iz]; }
        }
      }
      if (best) { gIx = best[0]; gIz = best[1]; }
    }
    const gScore = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const start = idx(sIx, sIz), goal = idx(gIx, gIz);
    const avoidSea = !this.deepSea(sx, sz) && !this.deepSea(gx, gz);
    const heap = [];
    const h = (i) => Math.hypot((i % n) - gIx, Math.floor(i / n) - gIz);
    const push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    gScore[start] = 0;
    push(start, h(start));
    let iter = 0, found = false, closest = start, closestH = h(start);
    while (heap.length && iter++ < 6000) {
      const [, cur] = pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal) { found = true; break; }
      const hc = h(cur);
      if (hc < closestH) { closestH = hc; closest = cur; }
      const ix = cur % n, iz = Math.floor(cur / n);
      for (let dz2 = -1; dz2 <= 1; dz2++) for (let dx2 = -1; dx2 <= 1; dx2++) {
        if (!dx2 && !dz2) continue;
        const jx = ix + dx2, jz = iz + dz2;
        if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
        const j = idx(jx, jz);
        if (blocked[j] || closed[j]) continue;
        if (dx2 && dz2 && (blocked[idx(ix + dx2, iz)] || blocked[idx(ix, iz + dz2)])) continue;
        let step = dx2 && dz2 ? 1.4142 : 1;
        if (avoidSea && this.deepSea(cx(jx), cz(jz))) step *= 6;
        const ng = gScore[cur] + step;
        if (ng < gScore[j]) { gScore[j] = ng; came[j] = cur; push(j, ng + h(j)); }
      }
    }
    const end = found ? goal : closest;
    const cells = [];
    for (let c = end; c !== -1; c = came[c]) { cells.push(c); if (c === start) break; }
    cells.reverse();
    const pts = [{ x: sx, z: sz }];
    for (let k = 1; k < cells.length; k++) pts.push({ x: cx(cells[k] % n), z: cz(Math.floor(cells[k] / n)) });
    if (found && dist <= LEAD) pts.push({ x: tx, z: tz });
    return pts;
  }

  rebuildTrail() {
    const o = this.game.octopus;
    const t = this.target;
    this.bubbleN = 0;
    if (!o || !t) { this.path = []; return; }
    if (this.game.lavaInside) {
      this.path = lavaRoute(o.x, o.z, !!this.game.finale?.wasteDisposed);
      let carry = SPACING * 0.6;
      for (let i = 1; i < this.path.length && this.bubbleN < MAX_BUBBLES; i++) {
        const a = this.path[i - 1], b = this.path[i];
        const seg = Math.hypot(b.x - a.x, b.z - a.z);
        if (seg < 1e-4) continue;
        let d = carry;
        while (d <= seg && this.bubbleN < MAX_BUBBLES) {
          const f = d / seg;
          const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
          let bbl = this.bubbles[this.bubbleN];
          if (!bbl) bbl = this.bubbles[this.bubbleN] = { x: 0, z: 0, y: 0, ph: this.bubbleN * 0.73 };
          bbl.x = x; bbl.z = z; bbl.y = this.groundY(x, z);
          this.bubbleN++;
          d += SPACING;
        }
        carry = d - seg;
      }
      return;
    }
    if (this.game.factoryInside) {
      this.path = factoryRoute(o.x, o.z, t.x, t.z);
      let carry = SPACING * 0.6;
      for (let i = 1; i < this.path.length && this.bubbleN < MAX_BUBBLES; i++) {
        const a = this.path[i - 1], b = this.path[i];
        const seg = Math.hypot(b.x - a.x, b.z - a.z);
        if (seg < 1e-4) continue;
        let d = carry;
        while (d <= seg && this.bubbleN < MAX_BUBBLES) {
          const f = d / seg;
          const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
          let bbl = this.bubbles[this.bubbleN];
          if (!bbl) bbl = this.bubbles[this.bubbleN] = { x: 0, z: 0, y: 0, ph: this.bubbleN * 0.73 };
          bbl.x = x; bbl.z = z; bbl.y = this.groundY(x, z);
          this.bubbleN++;
          d += SPACING;
        }
        carry = d - seg;
      }
      return;
    }
    this.path = this.findPath(o.x, o.z, t.x, t.z);
    let carry = SPACING * 0.6;
    for (let i = 1; i < this.path.length && this.bubbleN < MAX_BUBBLES; i++) {
      const a = this.path[i - 1], b = this.path[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (seg < 1e-4) continue;
      let d = carry;
      while (d <= seg && this.bubbleN < MAX_BUBBLES) {
        const f = d / seg;
        const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
        // pooled bubble records: rewritten in place, never allocated per refresh
        let bbl = this.bubbles[this.bubbleN];
        if (!bbl) bbl = this.bubbles[this.bubbleN] = { x: 0, z: 0, y: 0, ph: this.bubbleN * 0.73 };
        bbl.x = x; bbl.z = z; bbl.y = this.groundY(x, z);
        this.bubbleN++;
        d += SPACING;
      }
      carry = d - seg;
    }
  }

  update(dt) {
    const g = this.game;
    const want = this.on && g.state === 'playing' && !g.places?.indoor ? 1 : 0;
    const step = dt / FADE_TOGGLE;
    if (this.fade < want) this.fade = Math.min(want, this.fade + step);
    else if (this.fade > want) this.fade = Math.max(want, this.fade - step);
    this.time += dt;
    if (this.fade <= 0.001) {
      this.beacon.visible = false;
      this.mesh.visible = false;
      this.mesh.count = 0;
      return;
    }
    const o = g.octopus;
    if (!o || !g.world) return;
    this.target = this.objective();
    this.repath -= dt;
    if (this.on && this.repath <= 0) {
      this.repath = 0.5;
      this.rebuildTrail();
    }
    const t = this.target;
    const ease = this.fade * this.fade * (3 - 2 * this.fade);
    if (t) {
      const dist = Math.hypot(o.x - t.x, o.z - t.z);
      const near = Math.max(0, Math.min(1, (dist - 2.5) / 3.0));
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 1.6);
      const a = ease * near;
      this.beacon.position.set(t.x, this.groundY(t.x, t.z), t.z);
      const s = 0.92 + 0.12 * pulse;
      this.beacon.scale.set(s, 1 + 0.04 * pulse, s);
      this.beam.material.opacity = (0.16 + 0.12 * pulse) * a;
      this.core.material.opacity = (0.28 + 0.16 * pulse) * a;
      this.beacon.visible = a > 0.004;
    } else this.beacon.visible = false;

    const cam = g.camera;
    this._q.copy(cam.quaternion);
    const arr = this.alpha.array;
    let count = 0;
    for (let i = 0; i < this.bubbleN && count < MAX_BUBBLES; i++) {
      const b = this.bubbles[i];
      const loop = (this.time * 0.35 + b.ph * 0.16) % 1;
      const life = Math.sin(loop * Math.PI);
      const bob = 0.22 + loop * 0.35 + Math.sin(this.time * 2.1 + b.ph) * 0.04;
      const wob = 1 + Math.sin(this.time * 3.0 + b.ph) * 0.08;
      const r = 0.16;
      this._p.set(b.x, b.y + bob, b.z);
      this._s.set(r * 2 * wob, r * 2 / wob, 1);
      this._m.compose(this._p, this._q, this._s);
      this.mesh.setMatrixAt(count, this._m);
      arr[count] = 0.25 + 0.75 * life;
      count++;
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alpha.needsUpdate = true;
    this.mesh.material.uniforms.uFade.value = ease;
    this.mesh.visible = count > 0;
  }
}
