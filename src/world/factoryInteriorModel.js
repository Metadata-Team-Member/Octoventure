// The abandoned factory, as its own little level. The node tree stays intact.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toonMat } from './toon.js';
import interiorUrl from '../assets/models/factory_interior.glb?url';

const REQUIRED = [
  'factory_interior_shell', 'factory_interior_roof',
  'wing1_pipeworks_static', 'wing2_vat_room_static', 'wing3_conveyor_loft_static',
  'exit_door_frame', 'exit_door_light', 'hub_clean_puddle',
  'board_gauge_1', 'board_gauge_2', 'board_gauge_3',
  'valve_1', 'valve_2', 'valve_3',
  'part_filter_housing', 'part_pump_rotor', 'part_pressure_seal',
  'wing1_drips', 'wing2_toxin_pool', 'conveyor_rollers',
  'loft_gear_1', 'loft_gear_2',
];

const TURNS = 1.75 * Math.PI * 2;
const SAFE = 80 * Math.PI / 180;
const AXES = ['x', 'x', 'z'];

let _template = null;
let _failed = false;

function isNode() {
  return typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
}

function bytesFromUrl(url) {
  if (typeof url === 'string' && url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out.buffer;
  }
  return null;
}

function readBytesNode() {
  const { readFileSync } = process.getBuiltinModule('fs');
  const { dirname, join } = process.getBuiltinModule('path');
  const { fileURLToPath } = process.getBuiltinModule('url');
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/factory_interior.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function must(root, name) {
  const n = root.getObjectByName(name);
  if (!n) throw new Error('interior missing ' + name);
  return n;
}

function prepare(scene) {
  const root = scene.getObjectByName('factory_interior');
  if (!root) throw new Error('interior missing factory_interior');
  for (const name of REQUIRED) must(root, name);
  const roof = root.getObjectByName('factory_interior_roof');
  if (roof) roof.visible = false;
  root.traverse((o) => { if (o.geometry) o.geometry.userData.shared = true; });
  return root;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return prepare(gltf.scene);
}

export function interiorAssetUrl() { return interiorUrl; }

export async function installInteriorFromUrl(url) {
  if (_template) return _template;
  if (_failed) throw new Error('interior unavailable');
  try {
    const buf = bytesFromUrl(url) ?? (await (await fetch(url)).arrayBuffer());
    _template = await parseGlb(buf);
    return _template;
  } catch (err) {
    _failed = false;
    throw err;
  }
}

export async function ensureInterior() {
  if (_template) return _template;
  if (isNode()) {
    try { _template = await parseGlb(readBytesNode()); } catch { _template = null; }
  }
  return _template;
}

export function interiorReady() { return !!_template; }

function named(group, name) { return group.getObjectByName(name) || null; }

/**
 * One interior in the scene. Geometry stays shared with the cached template.
 * The roof stays hidden so the rooms read as a cutaway. The exit lamp gets its
 * own material so a pulse does not tint the whole factory.
 */
export function createFactoryInterior(scene) {
  if (!_template || !scene) return null;
  const group = _template.clone(true);
  group.name = 'factory_interior';
  const shared = toonMat({ vertexColors: true, side: THREE.DoubleSide });
  shared.name = 'FactoryToon';
  let lightMat = null;
  group.traverse((o) => {
    if (!o.isMesh) return;
    let lamp = false;
    let p = o;
    while (p) { if (p.name === 'exit_door_light') lamp = true; p = p.parent; }
    if (lamp) {
      lightMat = shared.clone();
      lightMat.emissive = new THREE.Color(0xffe2a8);
      lightMat.emissiveIntensity = 0.06;
      o.material = lightMat;
    } else o.material = shared;
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = true;
  });
  const roof = named(group, 'factory_interior_roof');
  if (roof) roof.visible = false;
  scene.add(group);
  group.visible = false;

  const valves = [named(group, 'valve_1'), named(group, 'valve_2'), named(group, 'valve_3')];
  const gauges = [named(group, 'board_gauge_1'), named(group, 'board_gauge_2'), named(group, 'board_gauge_3')];
  const parts = [named(group, 'part_filter_housing'), named(group, 'part_pump_rotor'), named(group, 'part_pressure_seal')];
  const partY = parts.map((n) => (n ? n.position.y : 0));
  const drips = named(group, 'wing1_drips');
  const dripY = drips ? drips.position.y : 0;
  const pool = named(group, 'wing2_toxin_pool');
  const poolY = pool ? pool.position.y : 0;
  const puddle = named(group, 'hub_clean_puddle');
  const puddleY = puddle ? puddle.position.y : 0;
  const rollers = named(group, 'conveyor_rollers');
  const rollerY = rollers ? rollers.position.y : 0;
  const gears = [named(group, 'loft_gear_1'), named(group, 'loft_gear_2')];

  const spin = [0, 0, 0];
  const gauge = [0, 0, 0];
  const seen = [false, false, false];
  let time = 0;
  let dripT = 0;
  let dripStop = 0;
  let poolStop = 0;
  let gearStop = 0;
  let clunked = [false, false, false];
  let onClunk = null;

  function pose(i) {
    const axis = AXES[i];
    if (valves[i]) valves[i].rotation[axis] = spin[i] * TURNS;
    if (gauges[i]) gauges[i].rotation.z = gauge[i] * SAFE;
  }

  function snap(state) {
    const s = state || {};
    const valvesOn = s.valves || [false, false, false];
    const partsOn = s.parts || [false, false, false];
    for (let i = 0; i < 3; i++) {
      seen[i] = !!valvesOn[i];
      spin[i] = valvesOn[i] ? 1 : 0;
      gauge[i] = valvesOn[i] ? 1 : 0;
      clunked[i] = !!valvesOn[i];
      pose(i);
      if (parts[i]) {
        parts[i].visible = !partsOn[i];
        parts[i].position.y = partY[i];
      }
    }
    dripStop = valvesOn[0] ? 1 : 0;
    poolStop = valvesOn[1] ? 1 : 0;
    gearStop = valvesOn[2] ? 1 : 0;
    if (drips) { drips.position.y = dripY; drips.scale.set(1, 1, 1); }
    if (pool) pool.position.y = poolY - 0.12 * poolStop;
    if (rollers) rollers.position.y = rollerY;
  }

  function update(dt, state) {
    const s = state || {};
    const reduced = !!s.reduced;
    const valvesOn = s.valves || [false, false, false];
    const partsOn = s.parts || [false, false, false];
    const complete = !!s.complete;
    time += reduced ? 0 : dt;
    for (let i = 0; i < 3; i++) {
      const on = !!valvesOn[i];
      if (on && !seen[i]) seen[i] = true;
      if (!on) { spin[i] = 0; gauge[i] = 0; clunked[i] = false; pose(i); continue; }
      if (reduced) { spin[i] = 1; gauge[i] = 1; }
      else {
        const before = spin[i];
        spin[i] = Math.min(1, spin[i] + dt / 1.4);
        if (spin[i] >= 1) gauge[i] = Math.min(1, gauge[i] + dt / 1);
        if (before < 1 && spin[i] >= 1 && !clunked[i]) { clunked[i] = true; if (onClunk) onClunk(i); }
      }
      if (reduced && !clunked[i]) { clunked[i] = true; if (onClunk) onClunk(i); }
      pose(i);
    }
    const dWant = valvesOn[0] ? 1 : 0;
    dripStop = reduced ? dWant : dripStop + (dWant - dripStop) * Math.min(1, dt / 2);
    const pWant = valvesOn[1] ? 1 : 0;
    poolStop = reduced ? pWant : poolStop + (pWant - poolStop) * Math.min(1, dt / 2);
    const gWant = valvesOn[2] ? 1 : 0;
    gearStop = reduced ? gWant : gearStop + (gWant - gearStop) * Math.min(1, dt / 3);
    const dripRun = 1 - dripStop;
    if (drips) {
      if (reduced || dripRun < 0.02) {
        drips.position.y = dripY;
        drips.scale.set(1, dripRun < 0.02 ? 0.2 : 1, 1);
      } else {
        dripT = (dripT + dt * dripRun) % 1.9;
        const u = dripT / 1.9;
        drips.position.y = dripY - u * 0.85 * dripRun;
        drips.scale.set(1, 0.35 + 0.65 * (1 - u), 1);
      }
    }
    if (pool) {
      const bob = reduced || poolStop > 0.98 ? 0 : Math.sin(time * 1.5) * 0.035 * (1 - poolStop);
      pool.position.y = poolY - 0.12 * poolStop + bob;
    }
    if (puddle) puddle.position.y = puddleY + (reduced ? 0 : Math.sin(time * 1.6) * 0.025);
    const gearRun = 1 - gearStop;
    if (gears[0] && !reduced) gears[0].rotation.z += dt * 0.4 * gearRun;
    if (gears[1] && !reduced) gears[1].rotation.z -= dt * 0.4 * gearRun;
    if (rollers) rollers.position.y = rollerY + (reduced || gearRun < 0.02 ? 0 : Math.sin(time * 7) * 0.012 * gearRun);
    for (let i = 0; i < 3; i++) {
      const node = parts[i];
      if (!node) continue;
      if (partsOn[i]) { node.visible = false; continue; }
      node.visible = true;
      if (reduced) node.position.y = partY[i];
      else {
        node.position.y = partY[i] + Math.sin(time * 1.5 + i) * 0.06;
        node.rotation.y += dt * 0.55;
      }
    }
    if (lightMat) {
      const pulse = reduced ? 0.45 : 0.5 + 0.5 * Math.sin(time * (complete ? 2.4 : 1.2));
      if (complete) {
        lightMat.emissive.setRGB(1, 0.84, 0.5);
        lightMat.emissiveIntensity = 0.5 + 0.45 * pulse;
      } else {
        lightMat.emissive.setRGB(0.95, 0.78, 0.42);
        lightMat.emissiveIntensity = 0.04 + 0.05 * pulse;
      }
    }
  }

  return {
    group,
    roof,
    snap,
    update,
    set onClunk(fn) { onClunk = fn; },
    get spin() { return spin; },
    get gauge() { return gauge; },
  };
}
