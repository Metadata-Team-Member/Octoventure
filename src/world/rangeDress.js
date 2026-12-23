// Shipwreck target range and the ability shop. Seated on havenFloorAt.
// The hull, the sign and the shop are merged meshes. The five pop-up buoys are one InstancedMesh.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { merge, at, tint } from './models.js';
import { coralhavenSlot } from './coralhavenModel.js';
import { havenFloorAt } from './havenDress.js';

function addMerged(village, parent, parts, x, y, z, rot) {
  const geo = merge(parts);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(village.keepGeo(geo), village.keepMat(toonMat({ vertexColors: true })));
  mesh.position.set(x, y, z);
  mesh.rotation.y = rot || 0;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function seatPiece(village, parent, slot, x, y, z, rot) {
  const piece = slot ? coralhavenSlot(slot) : null;
  if (!piece?.base) return false;
  const base = new THREE.Mesh(piece.base, village.shellMat);
  base.position.set(x, y, z);
  base.rotation.y = rot || 0;
  base.castShadow = false;
  base.receiveShadow = true;
  parent.add(base);
  if (piece.glow) {
    const glow = new THREE.Mesh(piece.glow, village.glowMat);
    glow.position.set(x, y, z);
    glow.rotation.y = rot || 0;
    glow.castShadow = false;
    parent.add(glow);
  }
  return true;
}

function hullFallback(village, parent, range, y) {
  const wood = 0x6b4630;
  const rib = 0x8d6244;
  const parts = [
    at(tint(new THREE.BoxGeometry(1.15, 0.42, 6.4), wood), 0, 0.28, 0.4),
    at(tint(new THREE.BoxGeometry(0.85, 0.32, 1.5), wood), 0, 0.42, -3.15, 0.35, 0, 0),
  ];
  for (let i = 0; i < 5; i++) {
    const z = -2.2 + i * 1.15;
    const lean = 0.62 + (i % 2) * 0.08;
    parts.push(at(tint(new THREE.BoxGeometry(0.16, 1.55, 0.2), rib), -1.05, 0.85, z, 0, 0, lean));
    parts.push(at(tint(new THREE.BoxGeometry(0.16, 1.55, 0.2), rib), 1.05, 0.85, z, 0, 0, -lean));
    parts.push(at(tint(new THREE.BoxGeometry(2.15, 0.12, 0.14), 0xcbb892), 0, 1.45, z));
  }
  const targets = range.targets || [];
  for (let i = 0; i < targets.length; i++) {
    const dx = targets[i].x - range.x;
    const dz = targets[i].z - range.z;
    const post = coralhavenSlot('TargetPost');
    if (post?.base) {
      const m = new THREE.Mesh(post.base, village.shellMat);
      m.position.set(range.x + dx, y, range.z + dz);
      m.castShadow = false;
      m.receiveShadow = true;
      parent.add(m);
    } else {
      parts.push(at(tint(new THREE.CylinderGeometry(0.08, 0.1, 1.05, 6), 0x5c4636), dx, 0.52, dz));
    }
  }
  addMerged(village, parent, parts, range.x, y, range.z, range.rot || 0);
}

function signFallback(village, parent, sign, y) {
  addMerged(village, parent, [
    at(tint(new THREE.CylinderGeometry(0.08, 0.1, 1.35, 6), 0x5c4636), 0, 0.68, 0),
    at(tint(new THREE.BoxGeometry(1.35, 0.72, 0.08), 0x0e4c58), 0, 1.35, 0),
    at(tint(new THREE.BoxGeometry(0.08, 0.42, 0.1), 0xf2c14e), -0.28, 1.32, 0.06),
    at(tint(new THREE.BoxGeometry(0.08, 0.42, 0.1), 0xf2c14e), 0.28, 1.32, 0.06),
    at(tint(new THREE.SphereGeometry(0.16, 8, 6), 0xe24b4b), 0, 1.42, 0.08),
  ], sign.x, y, sign.z, sign.rot || 0);
}

function shopFallback(village, parent, spec, y) {
  addMerged(village, parent, [
    at(tint(new THREE.BoxGeometry(1.45, 0.72, 0.62), 0xc9845a), 0, 0.4, 0),
    at(tint(new THREE.BoxGeometry(1.15, 0.62, 0.08), 0x0e3c46), 0, 1.05, 0.28),
    at(tint(new THREE.SphereGeometry(0.12, 7, 5), 0x14121f), -0.28, 1.02, 0.34),
    at(tint(new THREE.SphereGeometry(0.12, 7, 5), 0xd7f6ff), 0, 1.02, 0.34),
    at(tint(new THREE.SphereGeometry(0.1, 6, 5), 0xf2c14e), 0.28, 1.02, 0.34),
  ], spec.x, y, spec.z, spec.rot || 0);
}

export function addRange(village, world, plan) {
  const dress = village.dress;
  if (!dress || !plan?.range) return;
  const range = plan.range;
  const hull = new THREE.Group();
  hull.name = 'TargetRangeHull';
  const yH = havenFloorAt(world, plan, range.x, range.z);
  // The Blender hull opens toward its front (+Z); turn it so the ribs and inside face the firing line to the north.
  const hullGlb = !!coralhavenSlot('TargetRangeHull')?.base;
  if (!seatPiece(village, hull, 'TargetRangeHull', range.x, yH, range.z, (range.rot || 0) + (hullGlb ? Math.PI : 0))) hullFallback(village, hull, range, yH);
  dress.add(hull);
  const post = hullGlb ? coralhavenSlot('TargetPost') : null;
  if (post?.base) {
    const spots = range.targets || [];
    // one instanced mesh for all five posts, so they cost a single draw call
    const posts = new THREE.InstancedMesh(post.base, village.shellMat, Math.max(1, spots.length));
    posts.name = 'targetPosts';
    posts.count = spots.length;
    posts.castShadow = false;
    posts.receiveShadow = true;
    const d = new THREE.Object3D();
    spots.forEach((t, i) => {
      d.position.set(t.x, havenFloorAt(world, plan, t.x, t.z), t.z);
      d.updateMatrix();
      posts.setMatrixAt(i, d.matrix);
    });
    posts.instanceMatrix.needsUpdate = true;
    // posts sit at world positions; the hull group is untransformed
    posts.computeBoundingSphere();
    hull.add(posts);
  }

  const sign = range.sign;
  if (sign) {
    const g = new THREE.Group();
    g.name = 'TargetRangeSign';
    const yS = havenFloorAt(world, plan, sign.x, sign.z);
    if (!seatPiece(village, g, 'TargetRangeSign', sign.x, yS, sign.z, sign.rot || 0)) signFallback(village, g, sign, yS);
    dress.add(g);
    sign.y = yS;
  }

  const spots = range.targets || [];
  const pop = coralhavenSlot('TargetPop');
  const geo = pop?.base || village.keepGeo(new THREE.SphereGeometry(0.28, 8, 6));
  const mat = village.keepMat(toonMat({ vertexColors: !!pop?.base, color: pop?.base ? 0xffffff : 0xe24b4b }));
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  mesh.name = 'targets';
  mesh.count = spots.length;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  dress.add(mesh);
  village.targetMesh = mesh;
  village.targetRest = pop?.base ? 1.24 : 1.05;
  village.rangeState = spots.map((s, i) => ({
    t: i * 0.15,
    up: 0,
    hit: false,
    y: havenFloorAt(world, plan, s.x, s.z),
  }));
  range.y = yH;

  if (plan.ability) {
    const spec = plan.ability;
    const g = new THREE.Group();
    g.name = 'AbilityShop';
    const y = havenFloorAt(world, plan, spec.x, spec.z);
    spec.y = y;
    if (!seatPiece(village, g, spec.slot || 'AbilityShop', spec.x, y, spec.z, spec.rot || 0)) shopFallback(village, g, spec, y);
    dress.add(g);
  }
  syncRange(village, 0, false);
}

/** Pop-up buoys. `active` is true only during a round while the basin dressing is visible. */
export function syncRange(village, dt, active) {
  const mesh = village.targetMesh;
  const spots = village.plan?.range?.targets || [];
  const state = village.rangeState;
  if (!mesh || !state || !spots.length) return;
  const dummy = village._dummy || (village._dummy = new THREE.Object3D());
  for (let i = 0; i < spots.length; i++) {
    const st = state[i];
    const s = spots[i];
    if (active) {
      st.t += dt;
      const phase = (st.t + i * 0.48) % 2.6;
      if (st.hit && phase < 0.22) st.hit = false;
      if (st.hit) st.up = Math.max(0, st.up - dt * 6);
      else if (phase < 0.28) st.up = phase / 0.28;
      else if (phase < 1.35) st.up = 1;
      else if (phase < 1.62) st.up = 1 - (phase - 1.35) / 0.27;
      else st.up = 0;
    } else if (st.up > 0) st.up = Math.max(0, st.up - dt * 4);
    // GLB buoys rest on top of their post (1.27 m) and pop up from there; the procedural ball keeps its old hover.
    dummy.position.set(s.x, (st.y || 0) + (village.targetRest ?? 1.05) + st.up * 0.85, s.z);
    dummy.rotation.set(0, st.t * 0.4, 0);
    dummy.scale.setScalar(0.9);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/** Index of an upright target within reach, or -1. A hit knocks it down. */
export function strikeTarget(village, x, z, r = 0.95) {
  const spots = village.plan?.range?.targets || [];
  const state = village.rangeState || [];
  let best = -1;
  let bd = r;
  for (let i = 0; i < spots.length; i++) {
    const st = state[i];
    if (!st || st.hit || st.up < 0.62) continue;
    const d = Math.hypot(spots[i].x - x, spots[i].z - z);
    if (d <= bd) { bd = d; best = i; }
  }
  if (best >= 0) state[best].hit = true;
  return best;
}
