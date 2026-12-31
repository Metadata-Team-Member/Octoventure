// =====================================================================
//  The satchel's hand-drawn map (t256u): kelp paper, watercolour biome washes with soft blended edges, a blobby
//  fog-of-war, doodled icons, a dotted wander-trail, an octopus compass rose and hand-lettered biome names that never
//  overlap. Only what has been explored is drawn; the sea is neither drawn nor named until it has been found.
//  Pure canvas-2D (no ctx.filter, so it looks the same in Safari); it is redrawn only when the map page opens.
// =====================================================================
import { BIOME_INFO } from '../world/biomes.js';

const INK = 'rgba(58, 52, 34, 0.78)';
const FONT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", "Patrick Hand", cursive';
/** watercolour wash per biome (a little more saturated than the lighting tints, which are mostly near-white) */
export const WASH = {
  suburb: [158, 196, 120], town: [176, 172, 182], farm: [226, 200, 120], bush: [120, 168, 104], riverbank: [118, 178, 186],
  wetland: [104, 150, 120], dunes: [238, 214, 150], beach: [244, 226, 170], headland: [150, 158, 170], estuary: [120, 186, 190],
  sea: [96, 160, 206], desert: [222, 140, 96], rainforest: [72, 140, 88],
  mudflat: [186, 162, 128], wasteland: [150, 128, 158],
};
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** deterministic paper texture: base colour, fibres and stains (same every time, so the page doesn't shimmer) */
function paper(ctx, W, H) {
  ctx.fillStyle = '#cfd9b6'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) {
    const x = hash(i, 1) * W, y = hash(i, 2) * H, r = 30 + hash(i, 3) * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${hash(i, 4) < 0.5 ? '120,110,60' : '250,250,230'},0.07)`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.strokeStyle = 'rgba(90, 100, 50, 0.10)'; ctx.lineWidth = 1;
  for (let i = 0; i < 140; i++) {            // kelp fibres
    const x = hash(i, 5) * W, y = hash(i, 6) * H, a = hash(i, 7) * 0.6 - 0.3, l = 10 + hash(i, 8) * 40;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + l / 2, y + Math.sin(a) * l * 0.5 + 3, x + l * Math.cos(a), y + l * Math.sin(a)); ctx.stroke();
  }
  // darker deckled border
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(80, 70, 30, 0.28)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

/** small doodles, drawn in ink with a slightly wobbly hand */
const DOODLE = {
  tree(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s); c.lineTo(x, y + s * 0.2); c.stroke(); c.beginPath(); c.arc(x - s * 0.35, y, s * 0.42, 0, 6.28); c.arc(x + s * 0.35, y - s * 0.05, s * 0.4, 0, 6.28); c.arc(x, y - s * 0.4, s * 0.45, 0, 6.28); c.fill(); },
  palm(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s); c.quadraticCurveTo(x + s * 0.2, y, x + s * 0.1, y - s * 0.4); c.stroke(); for (let i = 0; i < 5; i++) { const a = -2.6 + i * 0.55; c.beginPath(); c.moveTo(x + s * 0.1, y - s * 0.4); c.quadraticCurveTo(x + Math.cos(a) * s * 0.5, y - s * 0.9, x + Math.cos(a) * s * 0.9, y - s * 0.4 + Math.sin(a + 1.6) * s * 0.1); c.stroke(); } },
  house(c, x, y, s) { c.beginPath(); c.moveTo(x - s * 0.6, y + s * 0.6); c.lineTo(x - s * 0.6, y - s * 0.05); c.lineTo(x, y - s * 0.65); c.lineTo(x + s * 0.6, y - s * 0.05); c.lineTo(x + s * 0.6, y + s * 0.6); c.closePath(); c.stroke(); c.strokeRect(x - s * 0.14, y + s * 0.18, s * 0.28, s * 0.42); },
  wave(c, x, y, s) { for (let k = 0; k < 2; k++) { c.beginPath(); for (let i = 0; i <= 12; i++) { const t = i / 12; c.lineTo(x - s + t * s * 2, y + k * s * 0.5 + Math.sin(t * 9.4) * s * 0.18); } c.stroke(); } },
  wheat(c, x, y, s) { for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(x + k * s * 0.3, y + s); c.quadraticCurveTo(x + k * s * 0.35, y, x + k * s * 0.5, y - s * 0.6); c.stroke(); c.beginPath(); c.ellipse(x + k * s * 0.5, y - s * 0.65, s * 0.12, s * 0.28, k * 0.3, 0, 6.28); c.fill(); } },
  reed(c, x, y, s) { for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(x + k * s * 0.25, y + s); c.quadraticCurveTo(x + k * s * 0.3, y, x + k * s * 0.45, y - s * 0.5); c.stroke(); } c.beginPath(); c.ellipse(x, y - s * 0.2, s * 0.1, s * 0.3, 0, 0, 6.28); c.fill(); },
  dune(c, x, y, s) { c.beginPath(); c.moveTo(x - s, y + s * 0.4); c.quadraticCurveTo(x - s * 0.3, y - s * 0.6, x + s * 0.2, y + s * 0.1); c.quadraticCurveTo(x + s * 0.6, y - s * 0.3, x + s, y + s * 0.4); c.stroke(); },
  rock(c, x, y, s) { c.beginPath(); c.moveTo(x - s * 0.8, y + s * 0.4); c.quadraticCurveTo(x - s * 0.6, y - s * 0.5, x, y - s * 0.45); c.quadraticCurveTo(x + s * 0.7, y - s * 0.4, x + s * 0.8, y + s * 0.4); c.closePath(); c.stroke(); },
  cactus(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s); c.lineTo(x, y - s * 0.6); c.moveTo(x, y); c.quadraticCurveTo(x - s * 0.5, y, x - s * 0.5, y - s * 0.4); c.moveTo(x, y + s * 0.2); c.quadraticCurveTo(x + s * 0.5, y + s * 0.2, x + s * 0.5, y - s * 0.3); c.stroke(); },
  fern(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s); c.quadraticCurveTo(x + s * 0.4, y, x + s * 0.1, y - s * 0.8); c.stroke(); for (let i = 1; i < 5; i++) { const t = i / 5, px = x + s * 0.3 * Math.sin(t * 2.5), py = y + s - t * s * 1.7; c.beginPath(); c.moveTo(px, py); c.lineTo(px - s * 0.35 * (1 - t), py - s * 0.15); c.moveTo(px, py); c.lineTo(px + s * 0.35 * (1 - t), py - s * 0.15); c.stroke(); } },
  puddle(c, x, y, s) { c.beginPath(); c.ellipse(x - s * 0.3, y, s * 0.55, s * 0.22, 0, 0, 6.28); c.stroke(); c.beginPath(); c.ellipse(x + s * 0.45, y + s * 0.35, s * 0.3, s * 0.13, 0, 0, 6.28); c.stroke(); },
  chimney(c, x, y, s) { c.strokeRect(x - s * 0.7, y, s * 1.1, s * 0.6); c.strokeRect(x + s * 0.15, y - s * 0.8, s * 0.25, s * 0.8); for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + s * (0.35 + i * 0.25), y - s * (1.0 + i * 0.25), s * (0.14 + i * 0.05), 0, 6.28); c.stroke(); } },
  jetty(c, x, y, s) { c.strokeRect(x - s * 0.8, y - s * 0.12, s * 1.6, s * 0.24); for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(x + i * s * 0.35, y + s * 0.12); c.lineTo(x + i * s * 0.35, y + s * 0.5); c.stroke(); } },
};
const BIOME_DOODLE = { suburb: 'house', town: 'house', farm: 'wheat', bush: 'tree', riverbank: 'reed', wetland: 'reed', dunes: 'dune', beach: 'palm', headland: 'rock', estuary: 'jetty', sea: 'wave', desert: 'cactus', rainforest: 'fern', mudflat: 'puddle', wasteland: 'chimney' };

function shellDoodle(c, x, y, s) {      // a den: a little spiral shell
  c.fillStyle = '#f3dcc9'; c.beginPath(); c.ellipse(x, y, s, s * 0.8, 0, 0, 6.28); c.fill(); c.stroke();
  c.beginPath(); for (let i = 0; i < 26; i++) { const a = i * 0.45, r = s * (1 - i / 30) * 0.8; c.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.7); } c.stroke();
}
function babyDoodle(c, x, y, s) {      // a tiny octopus with a heart
  c.fillStyle = '#e9b98d'; c.beginPath(); c.ellipse(x, y - s * 0.2, s * 0.6, s * 0.5, 0, 0, 6.28); c.fill(); c.stroke();
  for (let i = 0; i < 4; i++) { const ax = x - s * 0.45 + i * s * 0.3; c.beginPath(); c.moveTo(ax, y + s * 0.2); c.quadraticCurveTo(ax + (i % 2 ? 0.2 : -0.2) * s, y + s * 0.55, ax, y + s * 0.8); c.stroke(); }
  c.fillStyle = 'rgba(70,140,230,0.9)'; c.beginPath(); c.arc(x - s * 0.2, y - s * 0.25, s * 0.09, 0, 6.28); c.arc(x + s * 0.2, y - s * 0.25, s * 0.09, 0, 6.28); c.fill();
}
function roomDoodle(c, x, y, s) {
  c.strokeRect(x - s, y - s * 0.7, s * 2, s * 1.4);
  c.strokeRect(x - s * 0.35, y - s * 0.05, s * 0.7, s * 0.45);
}
function mazeDoodle(c, x, y, s) {
  c.strokeRect(x - s, y - s, s * 2, s * 2);
  c.beginPath(); c.moveTo(x - s, y); c.lineTo(x, y); c.lineTo(x, y - s * 0.4); c.stroke();
}
function puddleDoodle(c, x, y, s) { c.fillStyle = 'rgba(90, 170, 220, 0.55)'; c.beginPath(); c.ellipse(x, y, s, s * 0.55, 0.3, 0, 6.28); c.fill(); c.strokeStyle = 'rgba(40, 100, 150, 0.55)'; c.stroke(); }

/** the compass rose: an octopus whose eight arms point to N, NE, E, ...; the N arm curls up and carries the letter */
function compass(c, x, y, s) {
  c.save(); c.translate(x, y);
  c.strokeStyle = INK; c.fillStyle = 'rgba(232, 196, 150, 0.9)'; c.lineWidth = 1.6; c.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 4, L = s * (i % 2 ? 0.62 : 1), w = i % 2 ? 1.1 : 1.8;
    c.lineWidth = w;
    c.beginPath(); c.moveTo(Math.cos(a) * s * 0.22, Math.sin(a) * s * 0.22);
    const mx = Math.cos(a + 0.25) * L * 0.6, my = Math.sin(a + 0.25) * L * 0.6, ex = Math.cos(a) * L, ey = Math.sin(a) * L;
    c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
    c.beginPath(); c.arc(ex + Math.cos(a + 1.6) * 2.2, ey + Math.sin(a + 1.6) * 2.2, 2.2, a, a + 4); c.stroke();   // curled tip
  }
  c.lineWidth = 1.6;
  c.beginPath(); c.ellipse(0, 0, s * 0.3, s * 0.26, 0, 0, 6.28); c.fill(); c.stroke();
  c.fillStyle = INK; c.beginPath(); c.arc(-s * 0.1, -s * 0.03, 1.6, 0, 6.28); c.arc(s * 0.1, -s * 0.03, 1.6, 0, 6.28); c.fill();
  c.strokeStyle = 'rgba(60,130,220,0.85)'; c.lineWidth = 1;
  for (const [rx, ry] of [[-0.14, 0.1], [0.14, 0.1], [0, 0.14]]) { c.beginPath(); c.arc(rx * s, ry * s, 1.8, 0, 6.28); c.stroke(); }
  c.fillStyle = INK; c.font = `bold ${Math.round(s * 0.42)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('N', 0, -s * 1.28);
  c.restore();
}

/** hand-lettered label along a gentle arc, centred at (x, y), rotated by `ang`; returns nothing (layout picks the spot) */
function arcText(c, text, x, y, ang, bend) {
  const w = c.measureText(text).width;
  c.save(); c.translate(x, y); c.rotate(ang);
  let px = -w / 2;
  for (const ch of text) {
    const cw = c.measureText(ch).width, t = (px + cw / 2) / (w / 2 || 1);
    c.save(); c.translate(px + cw / 2, bend * t * t * w * 0.5); c.rotate(bend * t * 1.0);
    c.fillText(ch, 0, 0); c.restore();
    px += cw;
  }
  c.restore();
}

/** pick label boxes that never overlap each other, the compass or the edges (greedy, biggest region first) */
export function placeLabels(items, W, H, blocked = []) {
  const placed = [...blocked], out = [];
  const hit = (b) => b.x0 < 6 || b.y0 < 6 || b.x1 > W - 6 || b.y1 > H - 6 || placed.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0);
  const offs = [[0, 0], [0, -22], [0, 22], [-30, -12], [30, -12], [-30, 14], [30, 14], [0, -44], [0, 44], [-60, 0], [60, 0], [-50, -34], [50, -34], [-50, 34], [50, 34], [0, -66], [0, 66]];
  for (const it of [...items].sort((a, b) => b.n - a.n)) {
    let done = null;
    for (const [dx, dy] of offs) {
      const x = it.x + dx, y = it.y + dy, hw = it.w / 2 + 4, hh = 11 + Math.abs(it.ang) * it.w * 0.25;
      const b = { x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh };
      if (!hit(b)) { done = { ...it, x, y, box: b }; break; }
    }
    if (done) { placed.push(done.box); out.push(done); }
  }
  return out;
}

function markHere(ctx, x, y) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#3d8fe0'; ctx.strokeStyle = '#1d4f86'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(0, -1, 5, 4.4, 0, 0, 6.28); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 4; i++) { const ax = -3.6 + i * 2.4; ctx.beginPath(); ctx.moveTo(ax, 2.5); ctx.quadraticCurveTo(ax + (i % 2 ? 1.2 : -1.2), 5.5, ax, 7.5); ctx.stroke(); }
  ctx.restore();
}

/** colour-blind pins: diamond = Coralhaven, shell = home, ringed dot = Nana Pearl */
export function drawLandmark(ctx, x, y, kind, s = 7) {
  ctx.save();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#1a1208';
  if (kind === 'village') {
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.8, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.8, y); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (kind === 'home') {
    ctx.fillStyle = '#f3dcc9';
    ctx.beginPath(); ctx.ellipse(x, y, s * 0.95, s * 0.75, 0, 0, 6.28); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = i * 0.5, r = s * (1 - i / 22) * 0.7;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.75);
    }
    ctx.stroke();
  } else if (kind === 'lava') {
    ctx.fillStyle = '#d85a32';
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.15);
    ctx.lineTo(x + s * 0.95, y + s * 0.72);
    ctx.lineTo(x - s * 0.95, y + s * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = '#f2fbff';
    ctx.stroke();
    ctx.fillStyle = '#f2fbff';
    starPath(ctx, x, y + s * 0.02, s * 0.32, s * 0.13);
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#1a1208';
    ctx.stroke();
  } else {
    ctx.fillStyle = '#3d8fe0';
    ctx.beginPath(); ctx.arc(x, y, s * 0.72, 0, 6.28); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, s * 0.28, 0, 6.28); ctx.stroke();
  }
  ctx.restore();
}

function paintLavaLabels(ctx, marks, to) {
  const out = [];
  ctx.save();
  ctx.font = '700 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1a1208';
  ctx.fillStyle = '#f2fbff';
  for (const m of marks || []) {
    if (m.kind !== 'lava' || !m.label) continue;
    const [x, y] = to(m.x, m.z);
    const ly = y - 16;
    ctx.strokeText(m.label, x, ly);
    ctx.fillText(m.label, x, ly);
    out.push({ label: m.label, x, y: ly, kind: 'lava' });
  }
  ctx.restore();
  return out;
}

function paintLandmarks(ctx, marks, to, clip) {
  for (const m of marks || []) {
    if (m.x == null || m.z == null) continue;
    let [x, y] = to(m.x, m.z);
    if (clip) {
      const dx = x - clip.cx, dy = y - clip.cy, d = Math.hypot(dx, dy);
      if (d > clip.r) { x = clip.cx + dx / d * clip.r; y = clip.cy + dy / d * clip.r; }
    }
    drawLandmark(ctx, x, y, m.kind, clip ? 9.5 : 8);
  }
}

function starPath(ctx, x, y, R, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 ? r : R;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Map pin: teardrop plus a star, dark and light strokes, so it is not colour alone. */
export function paintTeardrop(ctx, x, y, s = 8, hollow = false) {
  ctx.save();
  ctx.translate(x, y);
  if (!hollow) {
    ctx.fillStyle = 'rgba(26, 18, 8, 0.35)';
    ctx.beginPath();
    ctx.ellipse(1.4, s * 0.35, s * 0.55, s * 0.22, 0, 0, 6.28);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.15);
  ctx.bezierCurveTo(s * 0.9, -s * 0.35, s * 0.72, s * 0.45, 0, s * 0.95);
  ctx.bezierCurveTo(-s * 0.72, s * 0.45, -s * 0.9, -s * 0.35, 0, -s * 1.15);
  ctx.closePath();
  if (!hollow) {
    ctx.fillStyle = '#f2c14e';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1a1208';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#f2fbff';
    ctx.stroke();
    ctx.fillStyle = '#f2fbff';
    starPath(ctx, 0, -s * 0.08, s * 0.28, s * 0.12);
    ctx.fill();
    ctx.strokeStyle = '#1a1208';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1a1208';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#f2fbff';
    ctx.stroke();
  }
  ctx.restore();
}

function hollowDiamond(ctx, x, y, s) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.82, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.82, y); ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#1a1208';
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#f2fbff';
  ctx.stroke();
  ctx.restore();
}

function asSpot(d, spot) {
  if (!spot || spot.x == null || spot.z == null) return null;
  const seen = typeof d.seen === 'function' ? (x, z) => d.seen(x, z) : spot.seen;
  return { x: spot.x, z: spot.z, metres: spot.metres, seen };
}
function spotSeen(spot) {
  if (!spot) return false;
  if (typeof spot.seen === 'function') return !!spot.seen(spot.x, spot.z);
  return spot.seen !== false;
}

/** Interior pin only on explored ground. Off the rim, or still in the fog, a shape on the edge. */
function paintMarker(ctx, spot, to, clip, shape) {
  if (!spot || spot.x == null || spot.z == null) return;
  const [x, y] = to(spot.x, spot.z);
  const show = spotSeen(spot);
  if (clip) {
    const dx = x - clip.cx, dy = y - clip.cy, dist = Math.hypot(dx, dy);
    const rim = clip.r;
    if (!show || dist > rim) {
      const ux = dist > 0.001 ? dx / dist : 0;
      const uy = dist > 0.001 ? dy / dist : -1;
      const px = clip.cx + ux * (rim - 6);
      const py = clip.cy + uy * (rim - 6);
      if (shape === 'diamond') hollowDiamond(ctx, px, py, 9);
      else paintTeardrop(ctx, px, py, 11, true);
      if (spot.metres != null && Number.isFinite(spot.metres)) {
        const lx = clip.cx + ux * (rim - 28);
        const ly = clip.cy + uy * (rim - 28);
        ctx.save();
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#1a1208';
        ctx.fillStyle = '#f2fbff';
        const label = Math.round(spot.metres) + ' m';
        ctx.strokeText(label, lx, ly);
        ctx.fillText(label, lx, ly);
        ctx.restore();
      }
      return;
    }
  } else if (!show) return;
  if (shape === 'diamond') hollowDiamond(ctx, x, y, clip ? 8 : 9);
  else paintTeardrop(ctx, x, y, clip ? 8 : 11, false);
}

/**
 * draw the map
 * @param ctx 2D context, W/H canvas size
 * @param d { cells:[{x,z}] explored 100 m cells (centres), biomeAt(x,z), seaOk, trail:[x,z,...], dens:[{x,z}], babies:[{x,z}], puddles:[{x,z}], me:{x,z,heading} }
 */
export function drawMap(ctx, W, H, d) {
  paper(ctx, W, H);
  const cells = d.cells.filter((q) => d.seaOk || d.biomeAt(q.x, q.z) !== 'sea');
  if (!cells.length) {
    const marks = d.landmarks || [];
    const me = d.me || { x: 0, z: 0 };
    let minX = me.x, maxX = me.x, minZ = me.z, maxZ = me.z;
    for (const m of marks) { minX = Math.min(minX, m.x); maxX = Math.max(maxX, m.x); minZ = Math.min(minZ, m.z); maxZ = Math.max(maxZ, m.z); }
    const pad = 80;
    minX -= pad; minZ -= pad; maxX += pad; maxZ += pad;
    if (maxX - minX < 40) { minX -= 20; maxX += 20; }
    if (maxZ - minZ < 40) { minZ -= 20; maxZ += 20; }
    const sc = Math.min(W / (maxX - minX), H / (maxZ - minZ));
    const ox = (W - (maxX - minX) * sc) / 2, oz = (H - (maxZ - minZ) * sc) / 2;
    const to = (x, z) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];
    const unproject = (px, py) => ({ x: minX + (px - ox) / (sc || 1), z: minZ + (py - oz) / (sc || 1) });
    paintLandmarks(ctx, marks, to, null);
    const lavaLabels = paintLavaLabels(ctx, marks, to);
    paintMarker(ctx, asSpot(d, d.waypoint), to, null, 'drop');
    paintMarker(ctx, asSpot(d, d.target), to, null, 'diamond');
    compass(ctx, W - 54, H - 64, 26);
    if (d.me) markHere(ctx, ...to(me.x, me.z));
    return { labels: lavaLabels, project: to, unproject };
  }
  let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
  for (const q of cells) { minX = Math.min(minX, q.x); minZ = Math.min(minZ, q.z); maxX = Math.max(maxX, q.x); maxZ = Math.max(maxZ, q.z); }
  if (d.me) { minX = Math.min(minX, d.me.x); minZ = Math.min(minZ, d.me.z); maxX = Math.max(maxX, d.me.x); maxZ = Math.max(maxZ, d.me.z); }
  for (const m of d.landmarks || []) { minX = Math.min(minX, m.x); minZ = Math.min(minZ, m.z); maxX = Math.max(maxX, m.x); maxZ = Math.max(maxZ, m.z); }
  const pad = 170; minX -= pad; minZ -= pad; maxX += pad; maxZ += pad;
  const sc = Math.min(W / (maxX - minX), H / (maxZ - minZ));
  const ox = (W - (maxX - minX) * sc) / 2, oz = (H - (maxZ - minZ) * sc) / 2;
  const to = (x, z) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];

  // ---- 1. watercolour washes on their own layer: soft overlapping blots sampled every 25 m inside explored cells
  const wash = document.createElement('canvas'); wash.width = W; wash.height = H;
  const wc = wash.getContext('2d');
  const step = 25, rBlot = Math.max(6, step * sc * 1.25);
  const groups = new Map();
  for (const q of cells) for (let iz = 0; iz < 4; iz++) for (let ix = 0; ix < 4; ix++) {
    const x = q.x - 50 + (ix + 0.5) * step + (hash(q.x + ix, q.z + iz) - 0.5) * 10, z = q.z - 50 + (iz + 0.5) * step + (hash(q.z + iz, q.x - ix) - 0.5) * 10;
    const b = d.biomeAt(x, z);
    if (b === 'sea' && !d.seaOk) continue;
    const col = WASH[b] || [200, 210, 180];
    const [px, py] = to(x, z), r = rBlot * (0.85 + hash(x, z) * 0.4);
    const g = wc.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0.55)`); g.addColorStop(0.6, `rgba(${col[0]},${col[1]},${col[2]},0.32)`); g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    wc.fillStyle = g; wc.fillRect(px - r, py - r, r * 2, r * 2);
    const gg = groups.get(b) || { x: 0, z: 0, n: 0, pts: [] }; gg.x += x; gg.z += z; gg.n++; gg.pts.push(x, z); groups.set(b, gg);
  }
  // anchor each name on the wash itself: the sample nearest the biome's centroid (a scattered biome's centroid can be in the fog)
  for (const g of groups.values()) { const cx = g.x / g.n, cz = g.z / g.n; let bd = 1e18; for (let i = 0; i < g.pts.length; i += 2) { const dd = (g.pts[i] - cx) ** 2 + (g.pts[i + 1] - cz) ** 2; if (dd < bd) { bd = dd; g.ax = g.pts[i]; g.az = g.pts[i + 1]; } } }
  // ---- 2. blobby fog-of-war: a soft mask of overlapping circles around every explored cell; the wash only shows inside it
  const mask = document.createElement('canvas'); mask.width = W; mask.height = H;
  const mc = mask.getContext('2d');
  for (const q of cells) for (let k = 0; k < 3; k++) {
    const [px, py] = to(q.x + (hash(q.x, k) - 0.5) * 50, q.z + (hash(k, q.z) - 0.5) * 50), r = (62 + hash(q.x + k, q.z) * 30) * sc;
    const g = mc.createRadialGradient(px, py, r * 0.45, px, py, r);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    mc.fillStyle = g; mc.fillRect(px - r, py - r, r * 2, r * 2);
  }
  wc.globalCompositeOperation = 'destination-in'; wc.drawImage(mask, 0, 0);
  // a darker "pigment pooling" rim: the mask's edge, offset a hair
  ctx.save(); ctx.globalAlpha = 0.16; ctx.drawImage(mask, 1.5, 2); ctx.restore();
  ctx.drawImage(wash, 0, 0);
  // granulation speckles inside the explored area
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(120,110,80,0.10)';
  for (let i = 0; i < 260; i++) { const x = hash(i, 11) * W, y = hash(i, 12) * H; ctx.beginPath(); ctx.arc(x, y, 0.6 + hash(i, 13) * 1.3, 0, 6.28); ctx.fill(); }
  ctx.restore();

  // ---- 3. dotted wander-trail
  const tr = d.trail || [];
  if (tr.length >= 4) {
    ctx.save(); ctx.strokeStyle = 'rgba(120, 60, 40, 0.55)'; ctx.lineWidth = 1.6; ctx.setLineDash([1, 5]); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < tr.length; i += 2) {
      const [x, y] = to(tr[i], tr[i + 1]);
      const jump = i === 0 || Math.hypot(tr[i] - tr[i - 2], tr[i + 1] - tr[i - 1]) > 45;      // a den hop / new start: lift the pen
      if (jump) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();
  }
  // ---- 4. biome doodles (one or two per biome group, at the busiest spots). A name is drawn only once that biome has been walked.
  const known = d.known;
  const named = (b) => {
    if (b === 'sea') return !!d.seaOk;
    if (known && typeof known.has === 'function') return known.has(b);
    return b !== 'sea';
  };
  ctx.save(); ctx.strokeStyle = INK; ctx.fillStyle = 'rgba(70, 90, 50, 0.55)'; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const icons = [];
  for (const [b, g] of groups) {
    if (!named(b)) continue;
    const f = DOODLE[BIOME_DOODLE[b]]; if (!f) continue;
    const [x, y] = to(g.ax ?? g.x / g.n, g.az ?? g.z / g.n);
    const s = Math.max(5, Math.min(11, 3 + Math.sqrt(g.n) * 0.8));
    icons.push({ b, x, y: y + 18, s }); f(ctx, x, y + 18, s);
  }
  for (const p of (d.puddles || []).slice(0, 14)) { const [x, y] = to(p.x, p.z); puddleDoodle(ctx, x, y, 3 + hash(p.x, p.z) * 2); }
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
  for (const den of d.dens || []) { const [x, y] = to(den.x, den.z); shellDoodle(ctx, x, y, 6.5); }
  ctx.fillStyle = 'rgba(90, 60, 30, 0.7)';
  for (const p of d.decor || []) { const [x, y] = to(p.x, p.z); ctx.beginPath(); ctx.arc(x, y, 2.1, 0, 6.28); ctx.fill(); }
  for (const b of d.babies || []) { const [x, y] = to(b.x, b.z); babyDoodle(ctx, x, y, 6); }
  for (const m of d.marks || []) {
    const [x, y] = to(m.x, m.z);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
    if (m.kind === 'room') roomDoodle(ctx, x, y, 7);
    else if (m.kind === 'maze') mazeDoodle(ctx, x, y, 6);
    else { ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 6.28); ctx.stroke(); }
  }
  for (const n of d.npcs || []) {
    const [x, y] = to(n.x, n.z);
    ctx.fillStyle = '#1E6BFF'; ctx.strokeStyle = '#1a120c'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 6.28); ctx.fill(); ctx.stroke();
    if (n.mark) { ctx.fillStyle = '#1a120c'; ctx.font = '10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(n.mark, x + 5, y); }
  }
  ctx.restore();

  // ---- 5. labels (hand-lettered, slightly angled and curved, never overlapping each other, the icons or the compass)
  ctx.save();
  ctx.font = `16px ${FONT}`; ctx.fillStyle = 'rgba(52, 46, 28, 0.82)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const comp = { x0: W - 100, x1: W - 6, y0: H - 116, y1: H - 6 };
  const blocked = [comp, ...icons.map((i) => ({ x0: i.x - i.s, x1: i.x + i.s, y0: i.y - i.s, y1: i.y + i.s }))];
  const items = [];
  for (const [b, g] of groups) {
    if (!named(b)) continue;
    const label = BIOME_INFO[b]?.label || b; const [x, y] = to(g.ax, g.az);
    items.push({ b, label, x, y: y - 6, n: g.n, w: ctx.measureText(label).width, ang: (hash(g.n, b.length) - 0.5) * 0.24, bend: (hash(b.length, g.n) - 0.5) * 0.18 });
  }
  const labels = placeLabels(items, W, H, blocked);
  for (const l of labels) arcText(ctx, l.label, l.x, l.y, l.ang, l.bend);
  ctx.restore();

  // ---- 6. pins, then the octopus so a landmark never covers the marker
  paintLandmarks(ctx, d.landmarks, to, null);
  const lavaLabels = paintLavaLabels(ctx, d.landmarks, to);
  paintMarker(ctx, asSpot(d, d.waypoint), to, null, 'drop');
  paintMarker(ctx, asSpot(d, d.target), to, null, 'diamond');
  compass(ctx, W - 56, H - 66, 30);
  if (d.me) markHere(ctx, ...to(d.me.x, d.me.z));
  const unproject = (px, py) => ({ x: minX + (px - ox) / (sc || 1), z: minZ + (py - oz) / (sc || 1) });
  return { labels: labels.concat(lavaLabels), project: to, unproject };
}

/** world units from the octopus to the rim. About 140 m across the disc. */
const MINI_R = 65;

/**
 * The same watercolour and fog as the satchel map, cropped to a circle around the octopus.
 * No labels (nothing is written over the fog). The caller owns the scratch canvases.
 * @param d { cells, biomeAt, seaOk, trail, me:{x,z,heading} }
 */
export function drawMini(ctx, W, H, d, scratch) {
  const me = d.me || { x: 0, z: 0, heading: 0 };
  paper(ctx, W, H);
  ctx.save();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.5 - 1, 0, Math.PI * 2);
  ctx.clip();
  const cells = d.cells || [];
  const sc = (Math.min(W, H) * 0.46) / MINI_R;
  const to = (x, z) => [W / 2 + (x - me.x) * sc, H / 2 + (z - me.z) * sc];
  const reach = MINI_R + 90;
  if (cells.length && d.biomeAt && scratch) {
    const wash = scratch.wash, wc = scratch.wc, mask = scratch.mask, mc = scratch.mc;
    wc.setTransform(1, 0, 0, 1, 0, 0); wc.clearRect(0, 0, W, H);
    mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, W, H);
    wc.globalCompositeOperation = 'source-over';
    const step = 34, rBlot = Math.max(5, step * sc * 1.15);
    for (let n = 0; n < cells.length; n++) {
      const q = cells[n];
      if (Math.abs(q.x - me.x) > reach || Math.abs(q.z - me.z) > reach) continue;
      for (let k = 0; k < 4; k++) {
        const x = q.x - 40 + (k % 2) * 50, z = q.z - 40 + ((k / 2) | 0) * 50;
        const b = d.biomeAt(x, z);
        if (b === 'sea' && !d.seaOk) continue;
        const col = WASH[b] || [200, 210, 180];
        const [px, py] = to(x, z), r = rBlot * (0.9 + hash(x, z) * 0.3);
        const g = wc.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0.78)`);
        g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
        wc.fillStyle = g; wc.fillRect(px - r, py - r, r * 2, r * 2);
      }
      const [px, py] = to(q.x, q.z), r = (70 + hash(q.x, q.z) * 24) * sc;
      const g = mc.createRadialGradient(px, py, r * 0.4, px, py, r);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      mc.fillStyle = g; mc.fillRect(px - r, py - r, r * 2, r * 2);
    }
    wc.globalCompositeOperation = 'destination-in';
    wc.drawImage(mask, 0, 0);
    wc.globalCompositeOperation = 'source-over';
    ctx.drawImage(wash, 0, 0);
  }
  const tr = d.trail || [];
  if (tr.length >= 4) {
    ctx.save(); ctx.strokeStyle = 'rgba(120, 60, 40, 0.55)'; ctx.lineWidth = 1.4; ctx.setLineDash([1, 4]); ctx.lineCap = 'round';
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < tr.length; i += 2) {
      if (Math.abs(tr[i] - me.x) > reach || Math.abs(tr[i + 1] - me.z) > reach) { pen = false; continue; }
      const [x, y] = to(tr[i], tr[i + 1]);
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();
  }
  for (const n of d.npcs || []) {
    if (Math.abs(n.x - me.x) > reach || Math.abs(n.z - me.z) > reach) continue;
    const [x, y] = to(n.x, n.z);
    ctx.fillStyle = '#1E6BFF'; ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.28); ctx.fill();
    ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 1.2; ctx.stroke();
    if (n.mark) { ctx.fillStyle = '#1a120c'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(n.mark, x, y - 6); }
  }
  ctx.translate(W / 2, H / 2);
  ctx.rotate(Math.PI - (me.heading || 0));
  ctx.fillStyle = '#3d8fe0'; ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(7.5, 9); ctx.lineTo(0, 4); ctx.lineTo(-7.5, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  const rim = Math.min(W, H) * 0.46;
  ctx.save();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.5 - 2.5, 0, Math.PI * 2);
  ctx.strokeStyle = '#1a1208';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1a1208';
  ctx.fillStyle = '#f2fbff';
  ctx.strokeText('N', W / 2, 16);
  ctx.fillText('N', W / 2, 16);
  ctx.restore();
  paintLandmarks(ctx, d.landmarks, to, { cx: W / 2, cy: H / 2, r: rim });
  const clip = { cx: W / 2, cy: H / 2, r: rim };
  paintMarker(ctx, asSpot(d, d.waypoint), to, clip, 'drop');
  paintMarker(ctx, asSpot(d, d.target), to, clip, d.target?.shape || 'diamond');
}
