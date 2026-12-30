// Sea-cave containment, floor and camera. Reads the GLB from disk (no Vite URL).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  SEA_CAVE_SPECS, TUNNEL_END_S, GROTTO_CENTER, pathFrame,
  seaCaveLocal, seaCaveWorld, seaCaveSafe, seaCaveZone, visibleFloorAt,
  cameraInside, nearestSeaSafe, resolveSeaCaveWalls,
} from '../src/world/seaCaveSpots.js';

const RAD = 0.294;
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

function move(cave, from, to, rad = RAD) {
  const a = seaCaveWorld(cave, from.lx, from.lz);
  const b = seaCaveWorld(cave, to.lx, to.lz);
  const out = { x: b.x, z: b.z, y: 0, prevX: a.x, prevZ: a.z, hit: false, col: null };
  resolveSeaCaveWalls(SEA_CAVE_SPECS, b.x, b.z, rad, out);
  const loc = seaCaveLocal(cave, out.x, out.z);
  return { ...out, lx: loc.lx, lz: loc.lz, safe: seaCaveSafe(loc.lx, loc.lz, rad), zone: seaCaveZone(loc.lx, loc.lz, rad) };
}

for (const cave of SEA_CAVE_SPECS) {
  const centre = [];
  for (let s = 0; s <= TUNNEL_END_S; s += 2) {
    const f = pathFrame(s);
    centre.push(seaCaveSafe(f.x, f.z, RAD));
  }
  ok(centre.every(Boolean), `${cave.id}: centreline from mouth to tunnel end is safe`);
  ok(seaCaveSafe(GROTTO_CENTER.plinthX, GROTTO_CENTER.plinthZ, RAD), `${cave.id}: plinth is safe`);
  const mouth = pathFrame(0);
  const deep = pathFrame(8);
  ok(seaCaveSafe(mouth.x, mouth.z, RAD) && seaCaveSafe(deep.x, deep.z, RAD), `${cave.id}: mouth and s=8 overlap the safe area`);

  const slid = move(cave, { lx: deep.x, lz: deep.z }, { lx: deep.x + deep.nx * 8, lz: deep.z + deep.nz * 8 });
  ok(slid.safe && slid.hit && slid.col == null, `${cave.id}: an 8 m step into the wall slides and stays safe`);

  for (const dist of [3, 10]) {
    const boosted = move(cave, { lx: deep.x, lz: deep.z }, { lx: deep.x + deep.nx * dist, lz: deep.z + deep.nz * dist });
    ok(boosted.safe, `${cave.id}: a ${dist} m step toward the wall stays in the safe area`);
    const out = move(cave, { lx: deep.x, lz: deep.z }, { lx: deep.x - deep.nx * dist, lz: deep.z - deep.nz * dist });
    ok(out.safe, `${cave.id}: a ${dist} m step the other way stays in the safe area`);
  }

  const side = { lx: GROTTO_CENTER.x + GROTTO_CENTER.nx * 6, lz: GROTTO_CENTER.z + GROTTO_CENTER.nz * 2 };
  ok(seaCaveSafe(side.lx, side.lz, RAD), `${cave.id}: grotto side sample starts safe`);
  const outG = move(cave, side, { lx: side.lx + GROTTO_CENTER.nx * 10, lz: side.lz + GROTTO_CENTER.nz * 10 });
  ok(outG.safe, `${cave.id}: a 10 m step out of the grotto side stays safe`);

  const entered = move(cave, { lx: 0, lz: 12 }, { lx: 0, lz: -6 });
  ok(entered.zone >= 1 && seaCaveSafe(entered.lx, entered.lz, RAD), `${cave.id}: the mouth lets you swim in`);
  const left = move(cave, { lx: mouth.x, lz: mouth.z }, { lx: 0, lz: 14 });
  ok(left.zone === 0 || left.zone === 1, `${cave.id}: the mouth lets you swim out`);

  const blocked = move(cave, { lx: 18, lz: -12 }, { lx: 0, lz: -12 });
  ok(seaCaveZone(18, -12, RAD) === -1 && seaCaveSafe(0, -12, RAD), `${cave.id}: the side-entry sample starts in the rock and ends inside`);
  ok(!blocked.safe && blocked.zone === -1, `${cave.id}: swimming in through a side wall is stopped outside`);
  ok(blocked.safe || blocked.zone <= 0, `${cave.id}: side rock stops a shortcut into the tunnel`);

  const farA = seaCaveWorld(cave, 40, 40);
  const farB = seaCaveWorld(cave, 48, 46);
  const open = { x: farB.x, z: farB.z, prevX: farA.x, prevZ: farA.z, hit: false, col: null };
  const held = resolveSeaCaveWalls(SEA_CAVE_SPECS, farB.x, farB.z, RAD, open);
  ok(held === false && open.x === farB.x && open.z === farB.z, `${cave.id}: open water outside the cave is not trapped`);

  const unsafe = { lx: deep.x + deep.nx * 6, lz: deep.z + deep.nz * 6 };
  ok(!seaCaveSafe(unsafe.lx, unsafe.lz, RAD), `${cave.id}: a point in the wall is outside the safe area`);
  const near = nearestSeaSafe(unsafe.lx, unsafe.lz, RAD);
  ok(seaCaveSafe(near.lx, near.lz, RAD), `${cave.id}: an old save in the wall moves to a safe point`);

  const bend = pathFrame(18 + 9);
  ok(cameraInside(bend.x, visibleFloorAt(bend.x, bend.z) + 1.2, bend.z), `${cave.id}: a camera on the bend stays inside`);
  ok(!cameraInside(bend.x + bend.nx * 8, 1, bend.z + bend.nz * 8), `${cave.id}: a camera in the rock is rejected`);
}

const shell = readGlbPositions('src/assets/models/sea_crystal_cave.glb', 'grotto_shell');
let rays = 0;
for (const s of [1, 8, 18, 28, 40, TUNNEL_END_S]) {
  const f = pathFrame(s);
  for (const lat of [0, 1.2, 2.3]) {
    const x = f.x + f.nx * lat, z = f.z + f.nz * lat;
    const y = lowestHit(shell, x, z);
    const v = visibleFloorAt(x, z);
    ok(y != null && Math.abs(v - y) <= 0.15, `floor at s ${s.toFixed(1)} lat ${lat} is within 0.15 m of the shell (vis ${v.toFixed(2)}, mesh ${y == null ? 'none' : y.toFixed(2)})`);
    rays++;
  }
}
ok(rays === 18, 'compared 18 floor rays');

console.log(`seacaves ok (${n})`);

function readGlbPositions(file, meshName) {
  const data = readFileSync(file);
  const jsonLen = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = data.subarray(20 + jsonLen + 8);
  const mesh = json.meshes.find((m) => m.name === meshName) || json.meshes[0];
  const prim = mesh.primitives[0];
  const pacc = json.accessors[prim.attributes.POSITION];
  const pv = json.bufferViews[pacc.bufferView];
  const ps = (pv.byteOffset || 0) + (pacc.byteOffset || 0);
  const pos = [];
  for (let i = 0; i < pacc.count; i++) {
    const o = ps + i * 12;
    pos.push(bin.readFloatLE(o), bin.readFloatLE(o + 4), bin.readFloatLE(o + 8));
  }
  const iacc = json.accessors[prim.indices];
  const iv = json.bufferViews[iacc.bufferView];
  const is0 = (iv.byteOffset || 0) + (iacc.byteOffset || 0);
  const idx = [];
  for (let i = 0; i < iacc.count; i++) idx.push(bin.readUInt16LE(is0 + i * 2));
  return { pos, idx };
}

function lowestHit(mesh, x, z) {
  const { pos, idx } = mesh;
  let best = null;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
    const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const px = -e2z, pz = e2x;
    const det = e1x * px + e1z * pz;
    if (Math.abs(det) < 1e-8) continue;
    const inv = 1 / det;
    const sx = x - ax, sy = 30 - ay, sz = z - az;
    const u = (sx * px + sz * pz) * inv;
    if (u < -1e-4 || u > 1 + 1e-4) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = -qy * inv;
    if (v < -1e-4 || u + v > 1 + 1e-4) continue;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (tt < 0) continue;
    const y = 30 - tt;
    if (y < 1 && (best == null || y < best)) best = y;
  }
  return best;
}
