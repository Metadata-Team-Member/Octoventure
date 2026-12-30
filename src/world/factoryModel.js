// Detailed factory exterior. The node tree stays intact so the door, wheels and fan can move.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const REQUIRED = [
  'factory_body',
  'factory_fan', 'factory_fan_bracket',
  'factory_smoke', 'factory_smoke_small',
  'factory_oil_drips', 'factory_outflow_drips',
  'lock_door', 'lock_door_mesh', 'lock_handle', 'lock_panel',
];

const STEP = Math.PI / 5;
const OPEN = -95 * Math.PI / 180;
const DOOR_TIME = 1.6;
const DRIP_PERIOD = [1.8, 2.3];

let _template = null;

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
  const buf = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../assets/models/factory_exterior.glb'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function must(root, name) {
  const n = root.getObjectByName(name);
  if (!n) throw new Error('factory missing ' + name);
  return n;
}

function prepare(scene) {
  const root = scene.getObjectByName('factory_exterior');
  if (!root) throw new Error('factory missing factory_exterior');
  for (const name of REQUIRED) must(root, name);
  for (let i = 0; i < 6; i++) {
    const slot = must(root, 'lock_slot_' + i);
    const wheel = slot.getObjectByName('lock_wheel_' + i);
    if (!wheel) throw new Error('factory missing lock_wheel_' + i);
  }
  const smoke = root.getObjectByName('factory_smoke');
  const smokeSmall = root.getObjectByName('factory_smoke_small');
  if (smoke) smoke.visible = false;
  if (smokeSmall) smokeSmall.visible = false;
  root.traverse((o) => {
    if (o.geometry) o.geometry.userData.shared = true;
  });
  return root;
}

async function parseGlb(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return prepare(gltf.scene);
}

export async function installFactoryFromUrl(url) {
  if (_template) return _template;
  const buf = bytesFromUrl(url) ?? (await (await fetch(url)).arrayBuffer());
  _template = await parseGlb(buf);
  return _template;
}

export async function ensureFactory() {
  if (_template) return _template;
  if (isNode()) {
    try { _template = await parseGlb(readBytesNode()); } catch { _template = null; }
  }
  return _template;
}

export function factoryTemplate() { return _template; }

/**
 * One factory for a world. Geometry is shared with the template.
 * `mat` is the landmark toon material (vertex colours, already linear in the file).
 */
export function createFactoryMesh(mat, shadows) {
  if (!_template || !mat) return null;
  const group = _template.clone(true);
  group.name = 'factory_exterior';
  const cast = new Set(['factory_body', 'lock_door_mesh']);
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.material = mat;
    o.castShadow = !!(shadows && cast.has(o.name));
    o.receiveShadow = o.name === 'factory_body' || o.name === 'lock_door_mesh';
    o.frustumCulled = true;
  });

  const door = group.getObjectByName('lock_door');
  const fan = group.getObjectByName('factory_fan');
  const oil = group.getObjectByName('factory_oil_drips');
  const outflow = group.getObjectByName('factory_outflow_drips');
  const smoke = group.getObjectByName('factory_smoke');
  const smokeSmall = group.getObjectByName('factory_smoke_small');
  if (smoke) smoke.visible = false;
  if (smokeSmall) smokeSmall.visible = false;
  const wheels = [];
  for (let i = 0; i < 6; i++) wheels.push(group.getObjectByName('lock_wheel_' + i));

  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 5.4),
    new THREE.MeshBasicMaterial({ color: 0x06181e, side: THREE.DoubleSide }),
  );
  plane.name = 'factory_doorway';
  plane.position.set(3.0, 3.1, 7.04);
  plane.castShadow = false;
  plane.receiveShadow = false;
  group.add(plane);

  const small = [];
  const panel = group.getObjectByName('lock_panel');
  const handle = group.getObjectByName('lock_handle');
  if (panel) small.push(panel);
  if (handle) small.push(handle);
  if (oil) small.push(oil);
  if (outflow) small.push(outflow);

  const shown = [0, 0, 0, 0, 0, 0];
  const angle = [0, 0, 0, 0, 0, 0];
  const target = [0, 0, 0, 0, 0, 0];
  let doorOpen = false;
  let doorT = 0;
  let doorGoal = 0;
  let openedSent = false;
  let onOpened = null;
  const dripT = [0, 0];

  function applyWheels() {
    for (let i = 0; i < 6; i++) if (wheels[i]) wheels[i].rotation.x = angle[i];
  }

  function setWheels(values, immediate) {
    if (!values) return;
    for (let i = 0; i < 6; i++) {
      const v = ((values[i] % 10) + 10) % 10;
      const prev = shown[i];
      if (immediate) {
        shown[i] = v;
        angle[i] = -v * STEP;
        target[i] = angle[i];
      } else if (v !== prev) {
        let delta = v - prev;
        if (delta > 5) delta -= 10;
        if (delta < -5) delta += 10;
        shown[i] = v;
        target[i] = angle[i] - delta * STEP;
      }
    }
    if (immediate) applyWheels();
  }

  function notifyOpened() {
    if (openedSent || !doorOpen || doorT < 1) return;
    openedSent = true;
    if (onOpened) onOpened();
  }

  function setDoor(open, immediate) {
    const want = !!open;
    if (want === doorOpen && (!immediate || doorT === doorGoal)) return;
    doorOpen = want;
    doorGoal = want ? 1 : 0;
    if (!want) openedSent = false;
    if (immediate) {
      doorT = doorGoal;
      if (door) door.rotation.y = doorT * OPEN;
      notifyOpened();
    }
  }

  function update(dt, opts) {
    const dist = opts && opts.dist != null ? opts.dist : 0;
    const reduced = !!(opts && opts.reduced);
    const far = dist > 150;
    const tiny = dist > 90;
    for (let i = 0; i < small.length; i++) small[i].visible = !tiny;

    const speed = STEP / 0.12;
    for (let i = 0; i < 6; i++) {
      if (reduced) angle[i] = target[i];
      else {
        const diff = target[i] - angle[i];
        if (Math.abs(diff) <= speed * dt) angle[i] = target[i];
        else angle[i] += Math.sign(diff) * speed * dt;
      }
    }
    applyWheels();

    if (reduced) doorT = doorGoal;
    else if (doorT !== doorGoal) {
      const step = dt / DOOR_TIME;
      doorT = doorGoal > doorT ? Math.min(doorGoal, doorT + step) : Math.max(doorGoal, doorT - step);
    }
    const s = doorT * doorT * (3 - 2 * doorT);
    if (door) door.rotation.y = s * OPEN;
    notifyOpened();

    if (far || reduced) {
      if (reduced) {
        if (oil) oil.scale.set(1, 1, 1);
        if (outflow) outflow.scale.set(1, 1, 1);
      }
      return;
    }
    if (fan) fan.rotation.z += dt * 0.8;
    const nodes = [oil, outflow];
    for (let i = 0; i < 2; i++) {
      const node = nodes[i];
      if (!node) continue;
      dripT[i] = (dripT[i] + dt) % DRIP_PERIOD[i];
      const u = dripT[i] / DRIP_PERIOD[i];
      let sy, sxz;
      if (u < 0.9) {
        const t = u / 0.9;
        sy = 0.25 + 0.75 * (t * t);
        sxz = 1;
      } else {
        const t = (u - 0.9) / 0.1;
        sy = 1 + (0.01 - 1) * t;
        sxz = 1 + (0.01 - 1) * t;
      }
      node.scale.set(sxz, sy, sxz);
    }
  }

  return {
    group,
    setWheels,
    setDoor,
    update,
    set onOpened(fn) { onOpened = fn; },
  };
}
