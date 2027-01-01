// Bright, vibrant reef colours for Coralhaven.
// Vertex colours are recoloured once when the models load: orange and dull tones move to a
// vivid palette (magenta, purple, hot pink, electric blue, teal, lime, yellow, coral pink),
// shading (light and dark parts) is kept. Each placed piece then gets its own hue from a
// per-instance attribute, so neighbours differ in hue and brightness. Rock bases stay rock.
import * as THREE from 'three';
import { addPatch } from './toon.js';

// Stylised, fully saturated reef palette. rgb is the vivid sRGB colour; v scales brightness
// per entry so the variety reads through brightness as well as hue (colour-blind friendly).
export const REEF_HUES = [
  { h: 322, v: 1.00, rgb: [1.00, 0.12, 0.63] }, // hot magenta #ff1fa0
  { h: 263, v: 0.94, rgb: [0.54, 0.17, 1.00] }, // electric violet #8a2bff
  { h: 330, v: 1.06, rgb: [1.00, 0.24, 0.66] }, // hot pink
  { h: 222, v: 0.96, rgb: [0.12, 0.42, 1.00] }, // royal blue #1f6bff
  { h: 183, v: 1.04, rgb: [0.00, 0.83, 0.88] }, // vivid cyan teal #00d4e0
  { h: 100, v: 1.02, rgb: [0.44, 0.88, 0.16] }, // bright lime #6fe02a
  { h: 47, v: 1.10, rgb: [1.00, 0.82, 0.25] },  // sunny yellow #ffd23f
  { h: 0, v: 1.00, rgb: [1.00, 0.29, 0.29] },   // coral red #ff4a4a
  { h: 205, v: 1.08, rgb: [0.10, 0.62, 1.00] }, // bright sky blue
  { h: 290, v: 1.04, rgb: [0.80, 0.22, 1.00] }, // vivid orchid
];

const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const srgb2lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

function rgb2hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx > 1e-6 ? d / mx : 0, mx];
}

function hsv2rgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

/** True for warm orange / tan tones (not yellow, not red-pink). */
export function isOrange(h, s, v) {
  return h >= 12 && h <= 50 && s >= 0.28 && v >= 0.12;
}

function isRock(h, s, v) {
  // Rock bases are dark/mid neutral greys or browns; bright pale/white coral tips (v >= 0.62) are NOT rock.
  return (s < 0.22 && v < 0.62) || v < 0.08;
}

export function vertexHsv(col, i) {
  return rgb2hsv(lin2srgb(col.getX(i)), lin2srgb(col.getY(i)), lin2srgb(col.getZ(i)));
}


/** Palette entry whose hue is closest to h. */
export function nearestEntry(h) {
  let best = REEF_HUES[0], bd = 1e9;
  for (const e of REEF_HUES) {
    let d = Math.abs(e.h - h) % 360;
    if (d > 180) d = 360 - d;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

/**
 * Fully saturated colour for a palette entry, shaded by the model's own value v:
 * darker saturated base, bright tips. Never mixes in grey or white.
 */
function vividShade(entry, v) {
  const t = Math.max(0, Math.min(1, v));
  const k = 0.34 + 0.66 * Math.pow(t, 0.78);
  return entry.rgb.map((c) => Math.min(1, c * k));
}

/**
 * Recolour one geometry in place to baseHue, keeping shading.
 * geo.userData.reefBaseHue records the hue so per-instance shifts can be relative to it.
 */
export function recolorReefGeometry(geo, baseHue, { sat = 0.82, lift = 1.0 } = {}) {
  const col = geo?.attributes?.color;
  if (!col || geo.userData.reefRecolored) return geo;
  geo.userData.reefRecolored = true;
  geo.userData.reefBaseHue = baseHue;
  for (let i = 0; i < col.count; i++) {
    let [h, s, v] = vertexHsv(col, i);
    if (isRock(h, s, v)) continue;
    let dh = h - 20;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    const [nr, ng, nb] = vividShade(nearestEntry(baseHue), v);
    col.setXYZ(i, srgb2lin(nr), srgb2lin(ng), srgb2lin(nb));
  }
  col.needsUpdate = true;
  return geo;
}

/** Boost saturation and brightness without changing hue (for pieces that are already a good colour). */
export function vivifyReefGeometry(geo, { sat = 1.25, lift = 1.12 } = {}) {
  const col = geo?.attributes?.color;
  if (!col || geo.userData.reefRecolored) return geo;
  geo.userData.reefRecolored = true;
  // First pass: find the dominant hue of saturated coral body vertices so pale/white tips inherit the same hue.
  let sinH = 0, cosH = 0, satCount = 0;
  for (let i = 0; i < col.count; i++) {
    const [h, s, v] = vertexHsv(col, i);
    if (s >= 0.22 && v >= 0.08) {
      const rad = (h * Math.PI) / 180;
      sinH += Math.sin(rad); cosH += Math.cos(rad); satCount++;
    }
  }
  const bodyHue = satCount ? ((Math.atan2(sinH, cosH) * 180) / Math.PI + 360) % 360 : 0;
  for (let i = 0; i < col.count; i++) {
    const [h, s, v] = vertexHsv(col, i);
    if (isRock(h, s, v)) continue;
    const useHue = s < 0.22 ? bodyHue : h;
    let entry = nearestEntry(useHue);
    // Electric violet is too dark in luminance for the stored gradient; orchid keeps the purple family and the light/dark spread.
    if (entry === REEF_HUES[1]) entry = REEF_HUES[9];
    const [nr, ng, nb] = vividShade(entry, v);
    col.setXYZ(i, srgb2lin(nr), srgb2lin(ng), srgb2lin(nb));
  }
  geo.userData.reefBaseHue = bodyHue;
  col.needsUpdate = true;
  return geo;
}

const HUE_GLSL = `
vec3 reefPaletteColour(float idx) {
  int i = int(idx + 0.5);
  if (i == 0) return vec3(1.00, 0.12, 0.63);
  if (i == 1) return vec3(0.54, 0.17, 1.00);
  if (i == 2) return vec3(1.00, 0.24, 0.66);
  if (i == 3) return vec3(0.12, 0.42, 1.00);
  if (i == 4) return vec3(0.00, 0.83, 0.88);
  if (i == 5) return vec3(0.44, 0.88, 0.16);
  if (i == 6) return vec3(1.00, 0.82, 0.25);
  if (i == 7) return vec3(1.00, 0.29, 0.29);
  if (i == 8) return vec3(0.10, 0.62, 1.00);
  return vec3(0.80, 0.22, 1.00);
}
vec3 reefToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}`;

/** Patch a toon material so each instance rotates its hue by aReefHue.x degrees and scales brightness by aReefHue.y. */
export function patchReefHue(mat, key) {
  addPatch(mat, key, (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aReefHue;\nvarying vec2 vReefHue;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vReefHue = aReefHue;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vReefHue;' + HUE_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n          {\n            float reefMx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));\n            float reefMn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));\n            float reefSat = reefMx > 0.001 ? (reefMx - reefMn) / reefMx : 0.0;\n            if ((reefSat > 0.18 || reefMx > 0.35) && vReefHue.x >= 0.0) {\n              // Repaint with the vivid palette colour, keeping the model own light/dark shading.\n              float reefV = reefMx;\n              float reefK = 0.42 + 0.58 * pow(clamp(reefV, 0.0, 1.0), 0.75);\n              diffuseColor.rgb = reefToLinear(reefPaletteColour(vReefHue.x)) * reefK * vReefHue.y;\n            }\n          }');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n          totalEmissiveRadiance += diffuseColor.rgb * 0.22;')
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
          // Reefs keep their saturation through the underwater fog: only a third of the usual fog.
          float reefFogFactor = smoothstep( fogNear, fogFar, vFogDepth ) * 0.34;
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, reefFogFactor );
        #endif`);
  });
  return mat;
}

/**
 * One hue per instance. picks is a list of palette indices; the shift is relative to baseHue.
 * orangeEvery: keep every nth instance in its base colour when the base is an orange accent (0 = none).
 */
export function setReefHues(mesh, baseHue, picks, { orangeAccent = false } = {}) {
  const geo = mesh.geometry;
  const n = mesh.instanceMatrix.count;
  let attr = geo.getAttribute('aReefHue');
  if (!attr || attr.count < n) {
    attr = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    geo.setAttribute('aReefHue', attr);
  }
  for (let i = 0; i < n; i++) {
    if (orangeAccent && i % 4 === 0) { attr.setXY(i, -1, 1); continue; }
    const idx = picks[i % picks.length] % REEF_HUES.length;
    attr.setXY(i, idx, REEF_HUES[idx].v);
  }
  attr.needsUpdate = true;
}

/**
 * Cluster mounds mix several corals. Turn orange parts into vivid teal, magenta or yellow
 * (by coarse position, so each coral head changes as a whole), keep a small orange accent,
 * and brighten the rest.
 */
export function recolorCluster(geo) {
  const col = geo?.attributes?.color;
  const pos = geo?.attributes?.position;
  if (!col || geo.userData.reefRecolored) return geo;
  geo.userData.reefRecolored = true;
  geo.userData.reefBaseHue = 183;
  geo.computeBoundingBox();
  const y0 = geo.boundingBox.min.y, y1 = geo.boundingBox.max.y;
  const ySpan = Math.max(1e-4, y1 - y0);
  // vivid cyan, magenta, sunny yellow, royal blue, hot pink, lime, violet, coral red
  const swap = [4, 0, 6, 3, 2, 5, 1, 7];
  for (let i = 0; i < col.count; i++) {
    let [h, s, v] = vertexHsv(col, i);
    if (s < 0.22 || v < 0.08) continue;
    let entry;
    if (isOrange(h, s, v)) {
      const cell = Math.abs(Math.floor(pos.getX(i) * 0.9) * 7 + Math.floor(pos.getZ(i) * 0.9) * 13 + Math.floor(pos.getY(i) * 0.9) * 3);
      if (cell % 9 === 0) continue; // a few small orange accents stay
      entry = REEF_HUES[swap[cell % swap.length]];
    } else {
      entry = nearestEntry(h);
    }
    const [nr, ng, nb] = vividShade(entry, v);
    // Darker saturated base, brighter tips, so the mound reads lighter toward the top.
    const up = (pos.getY(i) - y0) / ySpan;
    const hk = 0.62 + 0.38 * up;
    col.setXYZ(i, srgb2lin(Math.min(1, nr * hk)), srgb2lin(Math.min(1, ng * hk)), srgb2lin(Math.min(1, nb * hk)));
  }
  col.needsUpdate = true;
  return geo;
}
