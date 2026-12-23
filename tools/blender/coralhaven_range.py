"""Coralhaven Phase 3 target range props (slots SuperGrok's Phase 3 loader will pick up).

Exports src/assets/models/coralhaven_range.glb with five named mesh objects:
  - TargetRangeHull : broken wooden shipwreck hull lying on its side, snapped ribs
                      rising like a whale skeleton, kelp and a little coral growth
  - TargetRangeSign : driftwood signpost with a plank board carved with a target mark
  - TargetPost      : short driftwood post with a rope ring, for targets to sit on
  - TargetPop       : pop-up target, a painted barrel buoy with bold bands and a ring
                      handle on top; pivot at its base, sized for instancing (~1 m tall)
  - AbilityShop     : small scallop-shell kiosk with a striped awning, counter, pearl
                      jars and a glowing lantern

Every piece: origin at the ground contact point, centred. Front faces -Y (Blender)
-> +Z (Three.js). Flat material slots from the Coralhaven kit palette; Glow* =
emissive inlays only. No lights, no textures.

Usage:
  blender --background --python tools/blender/coralhaven_range.py -- \
    --out src/assets/models/coralhaven_range.glb \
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


def join_into(bm, tmp):
    me = bpy.data.meshes.new("tmp")
    tmp.to_mesh(me)
    tmp.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def xform(tmp, rot=(0, 0, 0), offset=(0, 0, 0), scale=(1, 1, 1)):
    m = Euler(rot, "XYZ").to_matrix()
    for v in tmp.verts:
        p = v.co.copy()
        p = Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2]))
        v.co = m @ p + Vector(offset)


# ----------------------------------------------------------------------------- TargetRangeHull
def hull_section(hw, hh, jag, n=8, thick=0.11):
    """Closed strip around an open U cross-section: outer arc, then inner arc back.
    Returns 2*(n+1) (y, z) points; keel at the bottom, gunwales at the top."""
    outer = []
    for k in range(n + 1):
        a = math.pi * k / n            # 0 = port gunwale ... pi = starboard gunwale
        y = -hw * math.cos(a)
        z = hh * (1.0 - math.sin(a) ** 0.75)
        outer.append((y, z))
    # jagged broken gunwale tops
    outer[0] = (outer[0][0], outer[0][1] + jag)
    outer[-1] = (outer[-1][0], outer[-1][1] - jag * 0.6)
    inner = []
    for (y, z) in outer:
        dy, dz = y - 0.0, z - hh * 0.45
        Ln = math.hypot(dy / max(hw, 0.1), dz / max(hh, 0.1)) or 1.0
        inner.append((y - (dy / max(hw, 0.1)) / Ln * thick, z - (dz / max(hh, 0.1)) / Ln * thick))
    return outer, inner


HULL_ROLL = math.radians(64)


def build_hull(mats):
    obj, M = C.create_mesh_obj("TargetRangeHull", mats)
    bm = bmesh.new()
    L = 6.6
    stations = 15
    n = 8
    tmp = bmesh.new()
    rings = []
    rib_frames = []
    for s in range(stations):
        u = s / (stations - 1)
        x = -L / 2 + L * u
        taper = math.sin(math.pi * (0.08 + 0.84 * u)) ** 0.45
        hw = 0.45 + 0.95 * taper
        hh = 0.55 + 1.25 * taper
        if u > 0.86:   # broken bow: lower freeboard
            hh *= 1.0 - 0.55 * (u - 0.86) / 0.14
        jag = 0.08 * math.sin(s * 2.3) + 0.05 * math.sin(s * 4.7)
        outer, inner = hull_section(hw, hh, jag, n=n)
        pts = outer + inner[::-1]
        rings.append([tmp.verts.new((x, y, z)) for (y, z) in pts])
        rib_frames.append((x, hw, hh, u))
    npts = len(rings[0])
    m = n + 1
    for s in range(stations - 1):
        a, b = rings[s], rings[s + 1]
        for j in range(npts):
            k = (j + 1) % npts
            f = tmp.faces.new((a[j], a[k], b[k], b[j]))
            if j < m - 1:          # outer planking with alternating strakes
                strake = j // 2
                f.material_index = M["WoodHaft"] if strake % 2 == 0 else M["LimeShade"]
                f.smooth = True
            elif j >= m + 1 or j == npts - 1:   # inner lining
                f.material_index = M["LimeShade"] if s % 4 else M["WoodHaft"]
                f.smooth = True
            else:                  # gunwale rims
                f.material_index = M["LimeMid"]
                f.smooth = False
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        try:
            f = tmp.faces.new(ring[::-1] if flip else ring)
            f.material_index = M["LimeShade"]
        except ValueError:
            pass

    rot = Euler((HULL_ROLL, 0.0, 0.0), "XYZ").to_matrix()
    for v in tmp.verts:
        v.co = rot @ v.co
    zmin = min(v.co.z for v in tmp.verts)
    for v in tmp.verts:
        v.co.z -= zmin
    join_into(bm, tmp)

    # ribs: frames along the inside of the hull; some broken, their ends jutting up
    for k, idx in enumerate((3, 5, 7, 9, 11)):
        x, hw, hh, u = rib_frames[idx]
        hw -= 0.14
        broken = {1: 0.80, 3: 0.62}.get(k, 1.0)
        pts = []
        nr = 12
        for i in range(nr + 1):
            t = (i / nr) * broken
            a = math.pi * t
            y = -hw * math.cos(a)
            z = hh * (1.0 - math.sin(a) ** 0.75) + 0.10
            pts.append(Vector((x, y, z)))
        if k in (0, 4):   # rib rises past the gunwale, snapped tip
            e = pts[-1]
            pts.append(Vector((e.x, e.y + 0.04, e.z + 0.5)))
        rp = [rot @ p for p in pts]
        rp = [(p.x, p.y, p.z - zmin) for p in rp]
        C.tube(bm, rp, [0.065] * len(rp), seg=6, mat=M["LimePale"] if k % 2 == 0 else M["LimeLight"],
               up_hint=Vector((1, 0, 0)))

    # kelp and coral growing on the wreck, fallen mast beside it
    for (x, y, h, mm) in ((-3.0, -0.2, 1.4, "Kelp"), (3.1, 0.3, 1.7, "KelpLight"), (-1.2, 1.6, 1.2, "Kelp")):
        C.tube(bm, [(x, y, 0.0), (x + 0.08, y + 0.05, h * 0.5), (x - 0.05, y + 0.12, h)], [0.07, 0.06, 0.02],
               seg=5, mat=M[mm], section=lambda j, sx, sy: (sx * 1.8, sy * 0.4))
    for (x, y, r, mm) in ((-2.0, -0.9, 0.26, "CoralWarm"), (0.9, -1.0, 0.20, "CoralLav"), (2.4, 1.5, 0.22, "CoralFoam")):
        C.ellipsoid(bm, (x, y, r * 0.5), (r, r * 0.8, r * 0.6), mat=M[mm], seg=10, rings=6)
    C.tube(bm, [(-0.8, -1.6, 0.13), (2.0, -2.0, 0.12)], [0.13, 0.10], seg=8, mat=M["WoodHaft"])
    return C.finish_piece(bm, obj)


# ----------------------------------------------------------------------------- TargetRangeSign
def build_sign(mats):
    obj, M = C.create_mesh_obj("TargetRangeSign", mats)
    bm = bmesh.new()
    # driftwood post, slightly bent
    C.tube(bm, [(0, 0, 0), (0.03, 0.01, 0.9), (-0.02, 0.0, 1.8), (0.02, 0.02, 2.35)],
           [0.11, 0.095, 0.085, 0.07], seg=8, mat=M["WoodHaft"])
    # stone footing
    C.lathe(bm, [(0.0, 0.0), (0.34, 0.0), (0.30, 0.12), (0.18, 0.18), (0.0, 0.19)], seg=10, mat=M["LimeMid"])
    # board: rounded plank with a target mark (rings read by shape)
    C.box(bm, (0.0, -0.10, 1.78), (1.50, 0.08, 0.78), rot=(0, 0.04, 0), mat=M["LimePale"], bevel=0.04)
    C.box(bm, (0.0, -0.10, 2.15), (1.56, 0.10, 0.08), rot=(0, 0.04, 0), mat=M["WoodHaft"], bevel=0.02)
    C.box(bm, (0.0, -0.10, 1.41), (1.56, 0.10, 0.08), rot=(0, 0.04, 0), mat=M["WoodHaft"], bevel=0.02)
    # target roundel on the board face: outer ring, middle, bull
    for (rad, tube_r, m) in ((0.27, 0.035, "CoralWarm"), (0.15, 0.035, "CoralWarmDk")):
        C.torus(bm, (-0.36, -0.15, 1.78), rad, tube_r, rot=(math.pi / 2, 0, 0), mat=M[m], maj_seg=20, min_seg=6)
    C.ellipsoid(bm, (-0.36, -0.155, 1.78), (0.06, 0.02, 0.06), mat=M["GlowTeal"], seg=10, rings=6)
    # three "wave" grooves to the right of the roundel, like carved lettering
    for k in range(3):
        pts = []
        for i in range(9):
            t = i / 8
            pts.append((0.08 + 0.55 * t, -0.146, 1.92 - k * 0.14 + 0.025 * math.sin(t * TAU * 1.5)))
        C.tube(bm, pts, 0.018, seg=5, mat=M["LimeShade"])
    # rope lashings
    for z in (1.52, 2.04):
        C.torus(bm, (0.0, -0.02, z), 0.12, 0.025, mat=M["Kelp"], maj_seg=12, min_seg=5)
    return C.finish_piece(bm, obj)


# ----------------------------------------------------------------------------- TargetPost
def build_post(mats):
    obj, M = C.create_mesh_obj("TargetPost", mats)
    bm = bmesh.new()
    C.lathe(bm, [(0.0, 0.0), (0.36, 0.0), (0.33, 0.10), (0.20, 0.16), (0.0, 0.17)], seg=12, mat=M["LimeMid"])
    C.lathe(bm, [(0.13, 0.10), (0.12, 0.5), (0.11, 1.0), (0.12, 1.25), (0.0, 1.27)], seg=10, mat=M["WoodHaft"],
            r_fn=lambda j, i, r, z, a: r * (1 + 0.04 * math.sin(3 * a + z * 4)))
    # rope coil ring near the top
    C.torus(bm, (0.0, 0.0, 1.12), 0.135, 0.03, mat=M["Kelp"], maj_seg=14, min_seg=6)
    C.torus(bm, (0.0, 0.0, 1.05), 0.135, 0.025, mat=M["KelpLight"], maj_seg=14, min_seg=6)
    # little barnacles at the foot
    C.cone(bm, (0.17, -0.12, 0.17), 0.06, 0.035, 0.06, mat=M["Nacre"], seg=7)
    return C.finish_piece(bm, obj)


# ----------------------------------------------------------------------------- TargetPop
def build_pop(mats):
    obj, M = C.create_mesh_obj("TargetPop", mats)
    bm = bmesh.new()
    # barrel buoy: rounded barrel with bold horizontal bands (shape + value contrast)
    prof = [(0.0, 0.0), (0.22, 0.0), (0.27, 0.08), (0.31, 0.30), (0.31, 0.62), (0.27, 0.84),
            (0.20, 0.92), (0.0, 0.93)]
    zs = [p[1] for p in prof]

    def mat_fn(i, j):
        z = (zs[i] + zs[min(i + 1, len(zs) - 1)]) / 2
        if 0.34 <= z < 0.56:
            return M["Nacre"]
        return M["CoralWarm"]

    C.lathe(bm, prof, seg=16, mat=M["CoralWarm"], smooth=True, mat_fn=mat_fn)
    # raised hoop ridges top and bottom (silhouette detail)
    C.torus(bm, (0, 0, 0.20), 0.295, 0.025, mat=M["CoralWarmDk"], maj_seg=16, min_seg=5)
    C.torus(bm, (0, 0, 0.72), 0.29, 0.025, mat=M["CoralWarmDk"], maj_seg=16, min_seg=5)
    # bullseye disc on the front (-Y), standing proud so it reads at distance
    C.tube(bm, [(0, -0.29, 0.46), (0, -0.33, 0.46)], [0.17, 0.17], seg=16, mat=M["Nacre"])
    C.tube(bm, [(0, -0.33, 0.46), (0, -0.345, 0.46)], [0.105, 0.105], seg=16, mat=M["CoralWarmDk"])
    C.tube(bm, [(0, -0.345, 0.46), (0, -0.36, 0.46)], [0.05, 0.05], seg=12, mat=M["GlowCore"])
    # ring handle on top
    C.torus(bm, (0, 0, 1.00), 0.075, 0.022, rot=(math.pi / 2, 0, 0), mat=M["LimeDeep"], maj_seg=14, min_seg=6)
    return C.finish_piece(bm, obj)


# ----------------------------------------------------------------------------- AbilityShop
def build_shop(mats):
    obj, M = C.create_mesh_obj("AbilityShop", mats)
    bm = bmesh.new()
    # round limestone base
    C.lathe(bm, [(0.0, 0.0), (1.25, 0.0), (1.28, 0.10), (1.18, 0.20), (0.0, 0.20)], seg=24, mat=M["LimeMid"])
    C.torus(bm, (0, 0, 0.20), 1.12, 0.03, mat=M["GlowDeep"], maj_seg=28, min_seg=5)

    # back: big upright scallop shell (fan) as the kiosk back wall
    fan = bmesh.new()
    seg = 22
    ribs = 9
    rows = 6
    grid_o, grid_i = [], []
    for r_i in range(rows + 1):
        t = r_i / rows
        ro, ri = [], []
        for j in range(seg + 1):
            a = math.pi * (0.08 + 0.84 * j / seg)
            scall = 1.0 + 0.05 * math.cos(ribs * math.pi * j / seg)
            rad = (0.15 + 1.25 * t) * scall
            x = rad * math.cos(a)
            z = 0.2 + rad * math.sin(a) * 1.05
            ro.append(fan.verts.new((x, 0.55 + 0.10 * t, z)))
            ri.append(fan.verts.new((x * 0.94, 0.45 + 0.10 * t, z - 0.02)))
        grid_o.append(ro)
        grid_i.append(ri)
    for r_i in range(rows):
        for j in range(seg):
            f = fan.faces.new((grid_o[r_i][j], grid_o[r_i][j + 1], grid_o[r_i + 1][j + 1], grid_o[r_i + 1][j]))
            f.material_index = M["CoralLav"] if (j // 1) % 2 == 0 else M["CoralLavDk"]
            f.smooth = True
            f = fan.faces.new((grid_i[r_i][j + 1], grid_i[r_i][j], grid_i[r_i + 1][j], grid_i[r_i + 1][j + 1]))
            f.material_index = M["Nacre"]
            f.smooth = True
    # rim band
    for j in range(seg):
        f = fan.faces.new((grid_o[rows][j], grid_i[rows][j], grid_i[rows][j + 1], grid_o[rows][j + 1]))
        f.material_index = M["NacreShade"]
    join_into(bm, fan)
    # hinge knob at the fan base
    C.ellipsoid(bm, (0, 0.52, 0.28), (0.20, 0.14, 0.12), mat=M["CoralLavDk"], seg=12, rings=7)

    # counter in front
    C.box(bm, (0, -0.45, 0.62), (1.70, 0.55, 0.84), mat=M["LimePale"], bevel=0.05)
    C.box(bm, (0, -0.45, 1.07), (1.86, 0.68, 0.09), mat=M["LimeLight"], bevel=0.03)
    C.box(bm, (0, -0.73, 0.70), (1.20, 0.02, 0.10), mat=M["GlowTeal"])

    # side posts and a striped awning over the counter
    for s in (-1, 1):
        C.tube(bm, [(s * 0.92, -0.70, 0.2), (s * 0.92, -0.70, 2.05)], [0.06, 0.05], seg=8, mat=M["WoodHaft"])
        C.tube(bm, [(s * 0.92, 0.45, 0.2), (s * 0.92, 0.45, 2.30)], [0.06, 0.05], seg=8, mat=M["WoodHaft"])
    stripes = 7
    for k in range(stripes):
        x0 = -1.08 + 2.16 * k / stripes
        x1 = -1.08 + 2.16 * (k + 1) / stripes
        m = M["CoralWarm"] if k % 2 == 0 else M["Nacre"]
        vs = [bm.verts.new(p) for p in ((x0, 0.50, 2.30), (x1, 0.50, 2.30), (x1, -0.95, 1.98), (x0, -0.95, 1.98))]
        f = bm.faces.new(vs)
        f.material_index = m
        # thickness
        vs2 = [bm.verts.new((p[0], p[1], p[2] - 0.04)) for p in ((x0, 0.50, 2.30), (x1, 0.50, 2.30), (x1, -0.95, 1.98), (x0, -0.95, 1.98))]
        f2 = bm.faces.new(vs2[::-1])
        f2.material_index = m
        # scalloped front valance
        C.box(bm, ((x0 + x1) / 2, -0.95, 1.90), ((x1 - x0) * 0.98, 0.04, 0.16), mat=m, bevel=0.02)

    # goods on the counter: pearl jars and a shell
    for (x, h) in ((-0.55, 0.26), (0.55, 0.22)):
        C.lathe(bm, [(0.0, 1.12), (0.12, 1.12), (0.14, 1.12 + h * 0.7), (0.09, 1.12 + h), (0.0, 1.12 + h)],
                seg=10, mat=M["SeaGlass"], cx=x, cy=-0.45)
        C.ellipsoid(bm, (x, -0.45, 1.16), (0.06, 0.06, 0.06), mat=M["Nacre"], seg=10, rings=6)
    C.ellipsoid(bm, (0.0, -0.50, 1.15), (0.16, 0.13, 0.05), mat=M["CoralFoam"], seg=12, rings=6)

    # glowing lantern hanging from the awning front
    C.tube(bm, [(0.70, -0.90, 1.86), (0.70, -0.90, 1.72)], 0.015, seg=5, mat=M["LimeDeep"])
    C.ellipsoid(bm, (0.70, -0.90, 1.62), (0.09, 0.09, 0.11), mat=M["GlowCore"], seg=10, rings=7)
    C.torus(bm, (0.70, -0.90, 1.62), 0.095, 0.015, rot=(0, math.pi / 2, 0), mat=M["GlowDeep"], maj_seg=12, min_seg=5)
    return C.finish_piece(bm, obj)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/coralhaven_range.glb")
    ap.add_argument("--preview-dir", default="")
    args = ap.parse_args(argv)

    C.clear_scene()
    mats = C.make_materials()
    hull = build_hull(mats)
    sign = build_sign(mats)
    post = build_post(mats)
    pop = build_pop(mats)
    shop = build_shop(mats)
    pieces = [hull, sign, post, pop, shop]
    for o in pieces:
        o.location = (0, 0, 0)
        C.report(o)
    out = C.export_glb(pieces, args.out)
    print(f"Exported {out} ({os.path.getsize(out)} bytes)")

    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        C.studio()
        layout = {hull: (-4.2, 1.2, 0), sign: (1.2, 1.6, 0), post: (3.0, 1.4, 0), pop: (4.3, 1.2, 0),
                  shop: (1.6, -2.8, 0)}
        for o, loc in layout.items():
            o.location = loc
        C.show_only(pieces, pieces)
        C.render(os.path.join(pd, "range-overview.png"), (0.5, -12.5, 6.0), (-0.2, -0.2, 1.3), lens=36, res=(1600, 900))
        for o, name, d, h in ((hull, "range-hull", 9.0, 2.4), (sign, "range-sign", 4.6, 1.6),
                              (post, "range-post", 3.4, 1.0), (pop, "range-pop", 2.8, 0.8),
                              (shop, "range-shop", 6.0, 2.2)):
            C.show_only(pieces, [o])
            lx, ly, _ = layout[o]
            C.render(os.path.join(pd, name + "-front.png"), (lx + d * 0.35, ly - d, h), (lx, ly, h * 0.55), lens=48)
            C.render(os.path.join(pd, name + "-side.png"), (lx + d, ly - d * 0.25, h), (lx, ly, h * 0.55), lens=48)


if __name__ == "__main__":
    main()
