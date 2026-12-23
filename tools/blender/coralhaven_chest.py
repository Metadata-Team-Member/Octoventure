"""Coralhaven Storage Chest (drop-in slot for src/world/coralhavenModel.js).

Exports src/assets/models/coralhaven_chest.glb with one named mesh object:
  - StorageChest : giant clam storage chest, its fluted top valve propped open like a
                   lid to show a pearly inside, pearls and a rolled kelp bundle, with
                   barnacles and a glowing hinge pearl. The open lid and ridged rim make
                   it read as a chest by silhouette alone.

Origin at the ground contact point, centred. Front faces -Y (Blender) -> +Z (Three.js).
Flat material slots from the Coralhaven kit palette; Glow* = emissive inlays only.
No lights, no textures.

Usage:
  blender --background --python tools/blender/coralhaven_chest.py -- \
    --out src/assets/models/coralhaven_chest.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Euler, Vector  # noqa: E402
import coralhaven_props_common as C  # noqa: E402

TAU = math.tau
SEG = 40
RIBS = 10


def rib_r(j, i, r, z, a):
    # scalloped clam ribs: rounded ridges around the rim
    return r * (1.0 + 0.075 * math.cos(RIBS * a))


def valve(bm, M, outer, inner, rim_z, depth, flip=False, lip_mat=None):
    """Half-shell built as a lathe. flip=True makes the upper valve (dome up)."""
    sgn = -1.0 if flip else 1.0
    # outer surface from the hinge/umbo to the rim, then inner surface back
    prof = []
    steps = 7
    for k in range(steps + 1):
        t = k / steps
        r = 0.70 * math.sin(t * math.pi / 2) ** 0.9
        z = rim_z + sgn * depth * (1 - math.cos(t * math.pi / 2)) * -1.0 * -1.0
        z = rim_z - sgn * depth * math.cos(t * math.pi / 2)
        prof.append((max(r, 0.02), z))
    # rim lip
    prof.append((0.73, rim_z + sgn * 0.015))
    prof.append((0.66, rim_z + sgn * 0.03))
    for k in range(steps, -1, -1):
        t = k / steps
        r = 0.64 * math.sin(t * math.pi / 2) ** 0.9
        z = rim_z - sgn * (depth - 0.07) * math.cos(t * math.pi / 2) + sgn * 0.0
        prof.append((max(r, 0.015), z))
    if flip:
        prof = prof[::-1]

    def mat_fn(i, j):
        # profile index ranges: outer 0..steps, lip, inner
        if i <= steps:
            return outer if (j % 4) < 3 else outer
        if i <= steps + 2:
            return lip_mat if lip_mat is not None else outer
        return inner

    C.lathe(bm, prof, seg=SEG, mat=outer, smooth=True, r_fn=rib_r, mat_fn=mat_fn)


def build_chest(mats):
    obj, M = C.create_mesh_obj("StorageChest", mats)
    bm = bmesh.new()

    # --- lower valve, resting on the sand
    valve(bm, M, M["CoralFoam"], M["Nacre"], rim_z=0.50, depth=0.46, flip=False, lip_mat=M["NacreShade"])
    # foot so the shell sits flat
    C.lathe(bm, [(0.0, 0.0), (0.30, 0.0), (0.34, 0.06), (0.26, 0.12), (0.0, 0.13)], seg=18, mat=M["CoralFoamDk"])

    # --- contents: pearls and a kelp bundle nestled in the bowl
    for (x, y, z, r) in ((-0.20, -0.10, 0.46, 0.11), (0.02, -0.20, 0.45, 0.10), (0.22, -0.06, 0.46, 0.105),
                         (-0.05, 0.02, 0.52, 0.10), (0.12, 0.10, 0.50, 0.09)):
        C.ellipsoid(bm, (x, y, z), (r, r, r), mat=M["Nacre"], seg=14, rings=9)
    C.tube(bm, [(-0.30, 0.16, 0.44), (0.0, 0.24, 0.47), (0.30, 0.16, 0.44)], [0.06, 0.075, 0.06], seg=8,
           mat=M["Kelp"])
    C.torus(bm, (0.0, 0.22, 0.47), 0.085, 0.02, rot=(math.pi / 2, 0, 0), mat=M["KelpLight"], maj_seg=12, min_seg=6)

    # --- upper valve (lid), hinged at the back (+Y) and opened about 65 degrees
    lid = bmesh.new()
    valve(lid, M, M["CoralFoam"], M["Nacre"], rim_z=0.0, depth=0.40, flip=True, lip_mat=M["NacreShade"])
    hinge = Vector((0.0, 0.66, 0.50))
    rotm = Euler((math.radians(-112), 0.0, 0.0), "XYZ").to_matrix()
    for v in lid.verts:
        # lid rim starts at z=0 in its own frame; its back edge is at +Y ~0.7
        p = v.co.copy()
        p.y -= 0.66
        v.co = rotm @ p + hinge
    import bpy
    me = bpy.data.meshes.new("lid")
    lid.to_mesh(me)
    lid.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)

    # --- hinge: two chunky knuckles and a glowing pearl pivot
    for s in (-1, 1):
        C.tube(bm, [(s * 0.12, 0.62, 0.50), (s * 0.26, 0.62, 0.50)], 0.07, seg=10, mat=M["CoralFoamDk"])
    C.ellipsoid(bm, (0.0, 0.66, 0.52), (0.08, 0.08, 0.08), mat=M["GlowTeal"], seg=12, rings=8)

    # --- barnacles on the lower valve front
    for (a, zz, r) in ((-1.9, 0.26, 0.07), (-1.45, 0.18, 0.055), (4.9, 0.30, 0.06), (-2.4, 0.34, 0.05)):
        rr = 0.62 * math.sin(max(0.05, (zz / 0.46)) * math.pi / 2) ** 0.9 + 0.02
        C.cone(bm, (rr * math.cos(a), rr * math.sin(a), zz), r, r * 0.55, r * 0.9,
               rot=(math.sin(a) * -1.2, math.cos(a) * 1.2, 0), mat=M["Nacre"], seg=8)

    # --- small front clasp: a shell latch so the front reads clearly
    C.ellipsoid(bm, (0.0, -0.72, 0.47), (0.10, 0.05, 0.08), mat=M["GlowDeep"], seg=12, rings=7)

    return C.finish_piece(bm, obj)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/coralhaven_chest.glb")
    ap.add_argument("--preview-dir", default="")
    args = ap.parse_args(argv)

    C.clear_scene()
    mats = C.make_materials()
    chest = build_chest(mats)
    chest.location = (0, 0, 0)
    C.report(chest)
    out = C.export_glb([chest], args.out)
    print(f"Exported {out} ({os.path.getsize(out)} bytes)")

    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        C.studio()
        C.render(os.path.join(pd, "chest-front.png"), (1.0, -3.2, 1.7), (0, 0.1, 0.6), lens=50)
        C.render(os.path.join(pd, "chest-three-quarter.png"), (2.6, -2.4, 1.9), (0, 0.1, 0.6), lens=50)
        C.render(os.path.join(pd, "chest-side.png"), (3.4, 0.2, 1.2), (0, 0.1, 0.6), lens=50)
        C.render(os.path.join(pd, "chest-back.png"), (-1.6, 3.2, 1.9), (0, 0.1, 0.6), lens=50)


if __name__ == "__main__":
    main()
