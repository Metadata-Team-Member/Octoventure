"""Coralhaven Reef Market characters (drop-in slots for src/world/coralhavenModel.js).

Exports src/assets/models/coralhaven_npcs.glb with two named mesh objects:
  - MarketVendor : cheerful Reef Market merchant, a round coral-pink octopus in a kelp
                   merchant cap and apron, with a pearl satchel and a waving tentacle
  - Armourer     : sturdy shell-smith, a broad hermit crab in a spiral bailer shell with
                   a limestone anvil, shell-plate armour blanks and a shell hammer

Origin at the ground contact point, centred. Front faces -Y (Blender) -> +Z (Three.js).
Flat material slots from the Coralhaven kit palette; Glow* = emissive inlays only.
No lights, no textures.

Usage:
  blender --background --python tools/blender/coralhaven_npcs.py -- \
    --out src/assets/models/coralhaven_npcs.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Euler, Vector  # noqa: E402
import coralhaven_props_common as C  # noqa: E402

TAU = math.tau


# ----------------------------------------------------------------------------- MarketVendor
def build_market_vendor(mats):
    obj, M = C.create_mesh_obj("MarketVendor", mats)
    bm = bmesh.new()
    PINK, PINK_DK = M["CoralLav"], M["CoralLavDk"]

    # --- tentacle skirt: eight short arms curling out and up at the tips
    n_arms = 8
    for i in range(n_arms):
        a = TAU * i / n_arms + TAU / 16
        ca, sa = math.cos(a), math.sin(a)
        reach = 0.62
        pts, rad = [], []
        steps = 9
        for k in range(steps + 1):
            t = k / steps
            r = 0.16 + reach * (t ** 0.85)
            z = 0.30 * (1 - t) ** 1.6 + 0.07 + 0.16 * max(0.0, t - 0.72) / 0.28
            pts.append((ca * r, sa * r, z))
            rad.append(C.lerp(0.15, 0.035, t ** 0.9))
        C.tube(bm, pts, rad, seg=8, mat=PINK if i % 2 == 0 else PINK_DK)
        t = 0.62
        r = 0.16 + reach * (t ** 0.85)
        C.ellipsoid(bm, (ca * r, sa * r, 0.30 * (1 - t) ** 1.6 + 0.07 + 0.075), (0.045, 0.045, 0.03),
                    mat=M["Nacre"], seg=8, rings=5)

    # --- body: rounded mantle with a paler belly patch
    C.ellipsoid(bm, (0, 0.02, 0.66), (0.46, 0.42, 0.50), mat=PINK, seg=22, rings=14)
    C.ellipsoid(bm, (0, -0.30, 0.52), (0.27, 0.16, 0.26), mat=M["NacreShade"], seg=16, rings=10)

    # --- apron: kelp-green bib and waist band with a pearl button
    C.ellipsoid(bm, (0, -0.33, 0.47), (0.25, 0.10, 0.24), mat=M["Kelp"], seg=16, rings=10)
    C.torus(bm, (0, -0.0, 0.70), 0.40, 0.028, mat=M["KelpLight"], maj_seg=24, min_seg=6,
            scale=(1.0, 0.95, 1.0))
    C.ellipsoid(bm, (0, -0.435, 0.60), (0.045, 0.03, 0.045), mat=M["Nacre"], seg=10, rings=6)

    # --- face
    C.eyes(bm, M, 0, -0.36, 0.80, spacing=0.16, r=0.125)
    C.smile(bm, M, 0, -0.462, 0.62, w=0.10, depth=0.035, thick=0.016)
    for s in (-1, 1):
        C.ellipsoid(bm, (s * 0.30, -0.30, 0.68), (0.065, 0.035, 0.04), mat=M["CoralWarm"], seg=10, rings=6)

    # --- merchant cap: kelp beret with a small scallop-shell badge
    C.ellipsoid(bm, (0.03, 0.02, 1.12), (0.36, 0.33, 0.13), rot=(0.10, -0.12, 0), mat=M["Kelp"], seg=20, rings=10)
    C.torus(bm, (0.0, 0.0, 1.07), 0.35, 0.035, rot=(0.10, -0.12, 0), mat=M["KelpLight"], maj_seg=24, min_seg=6)
    C.ellipsoid(bm, (0.04, 0.03, 1.25), (0.035, 0.035, 0.035), mat=M["KelpLight"], seg=8, rings=5)
    C.ellipsoid(bm, (0.0, -0.30, 1.15), (0.085, 0.03, 0.07), mat=M["Nacre"], seg=12, rings=7)
    for k in range(3):
        C.box(bm, (-0.04 + k * 0.04, -0.328, 1.15), (0.008, 0.01, 0.10), mat=M["NacreShade"])

    # --- pearl satchel on the left hip with pearls peeking out
    C.ellipsoid(bm, (-0.46, -0.16, 0.42), (0.17, 0.13, 0.16), mat=M["WoodHaft"], seg=16, rings=10)
    C.ellipsoid(bm, (-0.46, -0.25, 0.50), (0.15, 0.05, 0.08), rot=(0.4, 0, 0), mat=M["LimeShade"], seg=14, rings=8)
    for (dx, dz, rr) in ((-0.05, 0.56, 0.055), (0.05, 0.57, 0.05), (0.0, 0.60, 0.05)):
        C.ellipsoid(bm, (-0.46 + dx, -0.17, dz), (rr, rr, rr), mat=M["Nacre"], seg=12, rings=8)
    strap = C.bezier((0.30, -0.20, 0.98), (0.34, -0.40, 0.80), (-0.05, -0.46, 0.62), (-0.40, -0.26, 0.52), 14)
    C.tube(bm, strap, 0.028, seg=6, mat=M["WoodHaft"], section=lambda j, sx, sy: (sx * 1.6, sy * 0.5))

    # --- waving tentacle on the right, raised in greeting, holding a glowing pearl
    wave = C.bezier((0.34, -0.10, 0.40), (0.62, -0.16, 0.52), (0.70, -0.24, 0.86), (0.58, -0.30, 1.08), 12)
    rads = [C.lerp(0.12, 0.045, (k / 12) ** 0.8) for k in range(13)]
    C.tube(bm, wave, rads, seg=8, mat=PINK)
    C.ellipsoid(bm, (0.58, -0.32, 1.16), (0.085, 0.085, 0.085), mat=M["Nacre"], seg=14, rings=9)
    C.torus(bm, (0.58, -0.32, 1.10), 0.06, 0.018, mat=M["GlowTeal"], maj_seg=14, min_seg=6)

    return C.finish_piece(bm, obj)


# ----------------------------------------------------------------------------- Armourer
def spiral_shell(bm, M, origin, scale=1.0, seg=28):
    """Turbo-snail spiral shell: a lathe cone whose radius swells once per whorl, with a
    contrasting spiral band, tilted so the spire points up and back."""
    H = 0.86 * scale
    prof = []
    N = 26
    for k in range(N + 1):
        t = k / N
        base = 0.40 * scale * (1 - t) ** 0.75
        prof.append((max(base, 0.012 * scale), H * t))

    def r_fn(j, i, r, z, a):
        t = z / H
        whorl = math.sin(a * 1.0 + t * 3.0 * TAU)
        return r * (1.0 + 0.07 * whorl)

    def mat_fn(i, j):
        t = (i + 0.5) / N
        a = TAU * (j + 0.5) / seg
        band = math.sin(a + t * 3.0 * TAU)
        if band > 0.55:
            return M["CoralWarmDk"]
        return M["LimePale"] if j % 2 == 0 else M["LimeLight"]

    tmp = bmesh.new()
    C.lathe(tmp, prof, seg=seg, mat=M["LimePale"], smooth=True, r_fn=r_fn, mat_fn=mat_fn)
    rotm = Euler((math.radians(-62), math.radians(0), math.radians(-18)), "XYZ").to_matrix()
    for v in tmp.verts:
        v.co = rotm @ v.co + Vector(origin)
    me = bpy.data.meshes.new("tmp")
    tmp.to_mesh(me)
    tmp.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def build_armourer(mats):
    obj, M = C.create_mesh_obj("Armourer", mats)
    bm = bmesh.new()
    BODY, BODY_DK = M["CoralWarm"], M["CoralWarmDk"]

    # --- walking legs: three pairs of short stout legs
    for s in (-1, 1):
        for k, yy in enumerate((-0.16, 0.02, 0.20)):
            pts = [(s * 0.22, yy, 0.30), (s * 0.40, yy + 0.02 * (k - 1), 0.20), (s * 0.50, yy + 0.04 * (k - 1), 0.04)]
            C.tube(bm, pts, [0.065, 0.055, 0.04], seg=7, mat=BODY_DK)

    # --- body
    C.ellipsoid(bm, (0, -0.04, 0.40), (0.34, 0.32, 0.24), mat=BODY, seg=20, rings=12)
    C.ellipsoid(bm, (0, -0.30, 0.36), (0.20, 0.10, 0.14), mat=M["CoralFoam"], seg=14, rings=8)

    # --- spiral shell home on the back
    spiral_shell(bm, M, (0.02, 0.20, 0.42), scale=1.05)

    # --- eye stalks with big eyes
    for s in (-1, 1):
        C.tube(bm, [(s * 0.12, -0.24, 0.56), (s * 0.15, -0.30, 0.74)], [0.04, 0.045], seg=7, mat=BODY)
        C.ellipsoid(bm, (s * 0.15, -0.31, 0.80), (0.085, 0.075, 0.09), mat=M["Nacre"], seg=12, rings=8)
        C.ellipsoid(bm, (s * 0.15, -0.375, 0.79), (0.045, 0.03, 0.05), mat=M["LimeDeep"], seg=10, rings=7)
        C.ellipsoid(bm, (s * 0.15 - 0.018, -0.40, 0.815), (0.016, 0.012, 0.016), mat=M["Nacre"], seg=6, rings=4)
    C.smile(bm, M, 0, -0.405, 0.40, w=0.07, depth=0.025, thick=0.013)
    # leather work apron
    C.ellipsoid(bm, (0, -0.27, 0.30), (0.20, 0.07, 0.15), mat=M["WoodHaft"], seg=14, rings=8)

    # --- right claw raised, gripping a shell hammer
    C.tube(bm, [(0.26, -0.14, 0.42), (0.46, -0.26, 0.46), (0.56, -0.36, 0.58)], [0.07, 0.075, 0.08], seg=8, mat=BODY)
    C.ellipsoid(bm, (0.58, -0.40, 0.64), (0.13, 0.11, 0.12), mat=BODY, seg=14, rings=9)
    C.tube(bm, [(0.56, -0.48, 0.70), (0.50, -0.58, 0.78)], [0.05, 0.02], seg=7, mat=BODY_DK)
    C.tube(bm, [(0.62, -0.46, 0.60), (0.60, -0.58, 0.66)], [0.05, 0.02], seg=7, mat=BODY_DK)
    C.tube(bm, [(0.57, -0.53, 0.66), (0.60, -0.60, 1.10)], [0.026, 0.024], seg=7, mat=M["WoodHaft"])
    C.box(bm, (0.60, -0.61, 1.12), (0.26, 0.14, 0.14), rot=(0, 0.12, 0), mat=M["LimeMid"], bevel=0.03)
    C.box(bm, (0.60, -0.61, 1.12), (0.08, 0.15, 0.15), rot=(0, 0.12, 0), mat=M["Kelp"], bevel=0.015)

    # --- left claw resting toward the anvil
    C.tube(bm, [(-0.26, -0.14, 0.40), (-0.46, -0.28, 0.36), (-0.58, -0.40, 0.40)], [0.07, 0.075, 0.08], seg=8, mat=BODY)
    C.ellipsoid(bm, (-0.62, -0.44, 0.42), (0.13, 0.11, 0.10), mat=BODY, seg=14, rings=9)

    # --- limestone anvil on a stump, in front-left
    ax, ay = -0.78, -0.62
    C.cone(bm, (ax, ay, 0.14), 0.22, 0.18, 0.28, mat=M["WoodHaft"], seg=12)
    C.box(bm, (ax, ay, 0.34), (0.40, 0.30, 0.12), mat=M["LimeShade"], bevel=0.025)
    C.box(bm, (ax, ay, 0.46), (0.22, 0.20, 0.14), mat=M["LimeMid"], bevel=0.02)
    C.box(bm, (ax, ay, 0.56), (0.50, 0.26, 0.08), mat=M["LimeLight"], bevel=0.02)
    C.cone(bm, (ax + 0.34, ay, 0.56), 0.12, 0.01, 0.22, rot=(0, math.pi / 2, 0), mat=M["LimeLight"], seg=10)
    C.box(bm, (ax, ay - 0.135, 0.56), (0.20, 0.012, 0.03), mat=M["GlowTeal"])

    # --- shell-plate armour blanks stacked beside the anvil, plus one leaning plate
    for k in range(3):
        C.ellipsoid(bm, (ax - 0.02 + 0.015 * k, ay + 0.42, 0.035 + k * 0.055),
                    (0.22 - 0.02 * k, 0.17 - 0.015 * k, 0.035),
                    rot=(0, 0, 0.25 * k), mat=M["Nacre"] if k % 2 == 0 else M["NacreShade"], seg=16, rings=6)
    C.ellipsoid(bm, (ax + 0.46, ay + 0.30, 0.26), (0.20, 0.035, 0.26), rot=(-0.25, 0.0, 0.3),
                mat=M["SeaGlass"], seg=16, rings=8)

    return C.finish_piece(bm, obj)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/coralhaven_npcs.glb")
    ap.add_argument("--preview-dir", default="")
    args = ap.parse_args(argv)

    C.clear_scene()
    mats = C.make_materials()
    vendor = build_market_vendor(mats)
    armourer = build_armourer(mats)
    pieces = [vendor, armourer]
    for o in pieces:
        o.location = (0, 0, 0)
        C.report(o)
    out = C.export_glb(pieces, args.out)
    print(f"Exported {out} ({os.path.getsize(out)} bytes)")

    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        C.studio()
        vendor.location = (-1.25, 0, 0)
        armourer.location = (1.25, 0, 0)
        C.show_only(pieces, pieces)
        C.render(os.path.join(pd, "npcs-both-front.png"), (0.4, -6.2, 2.4), (0.0, 0, 0.8), lens=45, res=(1500, 900))
        C.render(os.path.join(pd, "npcs-both-three-quarter.png"), (4.6, -4.8, 2.8), (0.0, 0, 0.8), lens=45, res=(1500, 900))
        C.show_only(pieces, [vendor])
        C.render(os.path.join(pd, "vendor-front.png"), (-1.25 + 0.6, -3.6, 1.5), (-1.25, 0, 0.75), lens=50)
        C.render(os.path.join(pd, "vendor-side.png"), (-1.25 + 3.4, -1.2, 1.3), (-1.25, 0, 0.75), lens=50)
        C.render(os.path.join(pd, "vendor-back.png"), (-1.25 - 1.4, 3.4, 1.9), (-1.25, 0, 0.75), lens=50)
        C.show_only(pieces, [armourer])
        C.render(os.path.join(pd, "armourer-front.png"), (1.25 + 0.5, -4.0, 1.6), (1.25, 0, 0.75), lens=50)
        C.render(os.path.join(pd, "armourer-side.png"), (1.25 - 3.8, -1.4, 1.4), (1.25, 0, 0.75), lens=50)
        C.render(os.path.join(pd, "armourer-back.png"), (1.25 + 1.6, 3.8, 2.0), (1.25, 0, 0.8), lens=50)


if __name__ == "__main__":
    main()
