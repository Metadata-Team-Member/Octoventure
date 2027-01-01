// Bright, vibrant reef colours for Coralhaven.
// Vertex colours are recoloured once when the models load: orange and dull tones move to a
// vivid palette (magenta, purple, hot pink, electric blue, teal, lime, yellow, coral pink),
// shading (light and dark parts) is kept. Each placed piece then gets its own hue from a
// per-instance attribute, so neighbours differ in hue and brightness. Rock bases stay rock.
import * as THREE from 'three';
import { addPatch } from './toon.js';

// Target hues in degrees, with a brightness factor so the variety is not hue alone.
export const REEF_HUES = [
  { h: 318, v: 1.00 }, // magenta
  { h: 276, v: 0.92 }, // purple
  { h: 334, v: 1.10 }, // hot pink
  { h: 222, v: 0.96 }, // electric blue
  { h: 176, v: 1.06 }, // teal
  { h: 92, v: 1.04 },  // lime
  { h: 54, v: 1.12 },  // yellow
  { h: 348, v: 1.00 }, // coral pink
  { h: 196, v: 1.10 }, // sky blue
  { h: 300, v: 1.06 }, // orchid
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
  return s < 0.22 || v < 0.08;
}

export function vertexHsv(col, i) {
  return rgb2hsv(lin2srgb(col.getX(i)), lin2srgb(col.getY(i)), lin2srgb(col.getZ(i)));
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
    h = baseHue + Math.max(-18, Math.min(18, dh * 0.25));
    s = Math.min(1, Math.max(sat, s * 1.05));
    v = Math.min(1, v * lift);
    const [nr, ng, nb] = hsv2rgb(h, s, v);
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
  let hs = 0, hc = 0;
  for (let i = 0; i < col.count; i++) {
    let [h, s, v] = vertexHsv(col, i);
    if (isRock(h, s, v)) continue;
    hs += h; hc++;
    s = Math.min(1, s * sat);
    v = Math.min(1, Math.pow(v, 0.85) * lift);
    const [nr, ng, nb] = hsv2rgb(h, s, v);
    col.setXYZ(i, srgb2lin(nr), srgb2lin(ng), srgb2lin(nb));
  }
  geo.userData.reefBaseHue = hc ? hs / hc : 0;
  col.needsUpdate = true;
  return geo;
}

const HUE_GLSL = `
vec3 reefHueShift(vec3 c, float deg, float bright) {
  float a = radians(deg);
  const vec3 k = vec3(0.57735027);
  float cs = cos(a);
  vec3 r = c * cs + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cs);
  return clamp(r * bright, 0.0, 1.0);
}`;

/** Patch a toon material so each instance rotates its hue by aReefHue.x degrees and scales brightness by aReefHue.y. */
export function patchReefHue(mat, key) {
  addPatch(mat, key, (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aReefHue;\nvarying vec2 vReefHue;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vReefHue = aReefHue;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vReefHue;' + HUE_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n          {\n            float reefMx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));\n            float reefMn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));\n            float reefSat = reefMx > 0.001 ? (reefMx - reefMn) / reefMx : 0.0;\n            if (reefSat > 0.18) diffuseColor.rgb = reefHueShift(diffuseColor.rgb, vReefHue.x, vReefHue.y);\n          }');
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
    if (orangeAccent && i % 4 === 0) { attr.setXY(i, 0, 1); continue; }
    const pick = REEF_HUES[picks[i % picks.length] % REEF_HUES.length];
    let d = pick.h - baseHue;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    attr.setXY(i, d, pick.v);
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
  geo.userData.reefBaseHue = 176;
  const swap = [176, 318, 54, 222, 334];
  for (let i = 0; i < col.count; i++) {
    let [h, s, v] = vertexHsv(col, i);
    if (s < 0.22 || v < 0.08) continue;
    if (isOrange(h, s, v)) {
      const cell = Math.abs(Math.floor(pos.getX(i) * 0.9) * 7 + Math.floor(pos.getZ(i) * 0.9) * 13 + Math.floor(pos.getY(i) * 0.9) * 3);
      if (cell % 6 === 0) {
        s = Math.min(1, s * 1.1);
        v = Math.min(1, v * 1.08);
      } else {
        h = swap[cell % swap.length];
        s = Math.min(1, Math.max(0.8, s));
        v = Math.min(1, Math.pow(v, 0.82) * 1.15);
      }
    } else {
      s = Math.min(1, s * 1.22);
      v = Math.min(1, Math.pow(v, 0.88) * 1.1);
    }
    const [nr, ng, nb] = hsv2rgbExport(h, s, v);
    col.setXYZ(i, srgb2lin(nr), srgb2lin(ng), srgb2lin(nb));
  }
  col.needsUpdate = true;
  return geo;
}
const hsv2rgbExport = hsv2rgb;
