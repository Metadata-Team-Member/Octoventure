import { blenderDriftwood } from './driftwoodModel.js';
import { blenderFlowerPieces } from './flowerModel.js';
import { blenderTree, TREE_KINDS } from './treeModel.js';
import { blenderFlora } from './floraModel.js';
// Every shared piece of geometry in one place, so the renderer (worldView / collect) and the placement audit use
// exactly the same meshes.
import * as THREE from 'three';
import { tint, merge, at, puff, rockGeometry, treeGeometries, grassGeometry, reedGeometry, seagrassGeometry, coralGeometry } from './models.js';
import { PROP_GEO } from './props.js';
import { scallop, turban, cowrie } from './shells.js';
import { buildGatherGeos } from './gatherModels.js';

/** a daisy built from separate pieces so the interactive version can curl its petals: a stem, a small centre and six petals
 *  that each hinge at the head centre (the base of the stem is the origin). The instanced flower is these pieces with the
 *  petals open, merged into one geometry; the live (touched) flower in systems/flowers.js animates the same pieces. */
export const FLOWER = { headY: 0.4, petals: 6, petalLen: 0.15, centre: 0.045 };
export function flowerPieces() {
  const b = blenderFlowerPieces(); if (b) return b;
  const stem = at(tint(new THREE.CylinderGeometry(0.018, 0.026, 0.36, 4), 0x4f8a3a), 0, 0.18, 0);
  const centre = at(tint(puff(FLOWER.centre, 1), 0xfff0b0), 0, FLOWER.headY + 0.005, 0, 0, 0, 0, 1, 0.8, 1);
  const petal = at(tint(puff(1, 1), 0xffffff), FLOWER.petalLen / 2 + 0.01, 0, 0, 0, 0, 0, FLOWER.petalLen / 2, 0.016, 0.045);   // pivot at the head centre
  return { stem, centre, petal };
}
export function flowerGeometry() {
  const { stem, centre, petal } = flowerPieces();
  const parts = [stem, centre];
  for (let i = 0; i < FLOWER.petals; i++) {
    const g = petal.clone(); g.rotateY((i / FLOWER.petals) * Math.PI * 2); g.translate(0, FLOWER.headY, 0); parts.push(g);
  }
  return merge(parts);
}

/** the three collectible-shell models by kind (c scallop, t turban, k cowrie) */
export const buildShellGeos = () => ({ c: scallop(0), t: turban(), k: cowrie() });

export function buildGeoLib() {
  const propCache = {};
  return {
    // Blender trees when trees.glb loaded; otherwise the code-built trees
    tree: blenderTrees(false) ?? treeGeometries(),
    treeLod: blenderTrees(true) ?? treeGeometries(true),
    rock: rockGeometry(1), grass: grassGeometry(), reed: reedGeometry(),
    flower: flowerGeometry(),
    shell: at(scallop(1), 0, 0, 0, 0, 0, 0, 0.55), weed: puff(0.3, 0), wood: blenderDriftwood() ?? new THREE.CapsuleGeometry(0.1, 1.4, 2, 6).rotateZ(Math.PI / 2),
    seagrass: seagrassGeometry(), coral: coralGeometry(),
    tree: treeGeometries(),
    treeLod: treeGeometries(true),
    // Blender rock and plants when flora.glb loaded; otherwise the code-built shapes
    rock: blenderFlora('rock') ?? rockGeometry(1), grass: blenderFlora('grass') ?? grassGeometry(), reed: blenderFlora('reed') ?? reedGeometry(),
    flower: flowerGeometry(),
    shell: at(scallop(1), 0, 0, 0, 0, 0, 0, 0.55), weed: blenderFlora('weed') ?? puff(0.3, 0), wood: new THREE.CapsuleGeometry(0.1, 1.4, 2, 6).rotateZ(Math.PI / 2),
    seagrass: blenderFlora('seagrass') ?? seagrassGeometry(), coral: blenderFlora('coral') ?? coralGeometry(),
    shellc: scallop(0), shellt: turban(), shellk: cowrie(),
    gather: buildGatherGeos(),
    propGeo(kind) { return (propCache[kind] ??= PROP_GEO[kind]()); },
    propCache,
  };
}

/** the Blender tree set (near or far), or null if trees.glb did not load */
function blenderTrees(lod) {
  const out = {};
  for (const k of TREE_KINDS) { const g = blenderTree(k, lod); if (!g) return null; out[k] = g; }
  return out;
}
