"""Shared helpers for the Coralhaven Phase 4 decor and reef-life model packs.

Used by tools/blender/coralhaven_decor.py and tools/blender/coralhaven_life.py.
Builds on tools/blender/coralhaven_props_common.py (and through it the kit palette,
export flags and underwater preview studio) so the new packs share one look.

Conventions (same as the kit and the Phase 2/3 props):
  - Blender +Z up; glTF export_yup=True -> Three.js +Y up
  - pieces face -Y in Blender (-> +Z forward in Three.js)
  - origin at the ground contact point, footprint centred; swimmers rest their
    lowest point (belly or fin tip) on Z=0 so a slot can be lifted by code
  - each slot is ONE named mesh object with flat material slots, no textures
  - Glow* materials are the only emissive ones (loader splits them into a glow mesh)

Extra palette entries (authored sRGB) extend the kit palette for reef colour:
  CoralPink, CoralOrange, CoralSun (yellow), ReefBlue, ReefBlueDk, WhaleGrey,
  WhaleGreyDk, TurtleOlive, AnemoneTip, plus GlowPearl and GlowJelly (emissive).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Euler, Vector  # noqa: E402
import coralhaven_props_common as C  # noqa: E402

TAU = math.tau

EXTRA_PALETTE = {
    "CoralPink":   (0.95, 0.55, 0.62),
    "CoralOrange": (0.96, 0.55, 0.24),
    "CoralSun":    (0.97, 0.80, 0.30),
    "ReefBlue":    (0.20, 0.42, 0.78),
    "ReefBlueDk":  (0.10, 0.20, 0.46),
    "WhaleGrey":   (0.36, 0.47, 0.58),
    "WhaleGreyDk": (0.22, 0.31, 0.41),
    "TurtleOlive": (0.45, 0.55, 0.30),
    "AnemoneTip":  (0.86, 0.62, 0.92),
    "GlowPearl":   (0.98, 0.96, 1.00),
    "GlowJelly":   (0.70, 0.86, 1.00),
}
EXTRA_EMISSIVE = {"GlowPearl": 2.2, "GlowJelly": 1.8}


def make_materials():
    mats = C.make_materials()
    for name, (r, g, b) in EXTRA_PALETTE.items():
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        lin = (C.srgb_to_linear(r), C.srgb_to_linear(g), C.srgb_to_linear(b), 1.0)
        bsdf.inputs["Base Color"].default_value = lin
        bsdf.inputs["Roughness"].default_value = 0.86
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.18
        if name in EXTRA_EMISSIVE:
            bsdf.inputs["Roughness"].default_value = 0.3
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = lin
                bsdf.inputs["Emission Strength"].default_value = EXTRA_EMISSIVE[name]
        mats[name] = mat
    return mats


def new_piece(name, mats):
    return C.create_mesh_obj(name, mats)


def sweep(bm, pts, radii, seg=8, mat=0, section=None, up_hint=(0, 0, 1), cap_start=True,
          cap_end=True, smooth=True, mat_fn=None):
    """Sweep a cross-section along a polyline.
    radii: scalar, list, or list of (rx, ry) pairs. section(j, a) -> (sx, sy) shapes the ring.
    mat_fn(i_ring, j_seg) picks a material per quad."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    up_hint = Vector(up_hint)
    rings = []
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - p
        elif i == n - 1:
            t = p - pts[i - 1]
        else:
            t = pts[i + 1] - pts[i - 1]
        t.normalize()
        side = t.cross(up_hint)
        if side.length < 1e-4:
            side = t.cross(Vector((1, 0, 0)))
        side.normalize()
        up = side.cross(t).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rx, ry = r if isinstance(r, (list, tuple)) else (r, r)
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            sx, sy = math.cos(a), math.sin(a)
            if section:
                sx, sy = section(j, a)
            ring.append(bm.verts.new(p + side * (sx * rx) + up * (sy * ry)))
        rings.append(ring)
    for i in range(n - 1):
        a, b = rings[i], rings[i + 1]
        for j in range(seg):
            k = (j + 1) % seg
            try:
                f = bm.faces.new((a[j], a[k], b[k], b[j]))
            except ValueError:
                continue
            f.material_index = mat_fn(i, j) if mat_fn else mat
            f.smooth = smooth
    if cap_start:
        try:
            f = bm.faces.new(rings[0][::-1])
            f.material_index = mat
            f.smooth = False
        except ValueError:
            pass
    if cap_end:
        try:
            f = bm.faces.new(rings[-1])
            f.material_index = mat
            f.smooth = False
        except ValueError:
            pass
    return rings


def loft(bm, rings, mat=0, close=True, cap_start=False, cap_end=False, smooth=True, mat_fn=None, flip=False):
    return C.kit.loft(bm, rings, mat, close=close, cap_start=cap_start, cap_end=cap_end,
                      smooth=smooth, flip=flip, mat_fn=mat_fn)


def grid_surface(bm, rows, mat=0, smooth=True, mat_fn=None, flip=False, close_u=False):
    """Surface from a list of rows (each a list of 3D points). close_u joins last column to first."""
    vr = [[bm.verts.new(Vector(p)) for p in row] for row in rows]
    ncol = len(rows[0])
    for i in range(len(rows) - 1):
        for j in range(ncol if close_u else ncol - 1):
            k = (j + 1) % ncol
            quad = [vr[i][j], vr[i][k], vr[i + 1][k], vr[i + 1][j]]
            uniq = []
            for v in quad:
                if v not in uniq:
                    uniq.append(v)
            if len(uniq) < 3:
                continue
            if flip:
                uniq = uniq[::-1]
            try:
                f = bm.faces.new(uniq)
            except ValueError:
                continue
            f.material_index = mat_fn(i, j) if mat_fn else mat
            f.smooth = smooth
    return vr


def solid_grid(bm, top_rows, bot_rows, mat_top=0, mat_bot=0, mat_rim=None, smooth=True,
               mat_top_fn=None, mat_bot_fn=None):
    """Closed thin shell: top sheet + bottom sheet + rim walls around the border."""
    mat_rim = mat_top if mat_rim is None else mat_rim
    tv = grid_surface(bm, top_rows, mat_top, smooth, mat_top_fn)
    bv = grid_surface(bm, bot_rows, mat_bot, smooth, mat_bot_fn, flip=True)
    nr, nc = len(top_rows), len(top_rows[0])

    def wall(pairs, flip):
        for (a, b) in pairs:
            quad = [tv[a[0]][a[1]], bv[a[0]][a[1]], bv[b[0]][b[1]], tv[b[0]][b[1]]]
            if flip:
                quad = quad[::-1]
            try:
                f = bm.faces.new(quad)
            except ValueError:
                continue
            f.material_index = mat_rim
            f.smooth = smooth

    wall([((0, j), (0, j + 1)) for j in range(nc - 1)], False)
    wall([((nr - 1, j + 1), (nr - 1, j)) for j in range(nc - 1)], False)
    wall([((i + 1, 0), (i, 0)) for i in range(nr - 1)], False)
    wall([((i, nc - 1), (i + 1, nc - 1)) for i in range(nr - 1)], False)
    return tv, bv


def blade(bm, pts, widths, thick, mat=0, normal=(0, 1, 0), smooth=True):
    """Flat ribbon/leaf along pts. widths = full width at each point. normal = face direction."""
    pts = [Vector(p) for p in pts]
    nrm = Vector(normal).normalized()
    n = len(pts)
    left, right = [], []
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - p
        elif i == n - 1:
            t = p - pts[i - 1]
        else:
            t = pts[i + 1] - pts[i - 1]
        side = t.cross(nrm)
        if side.length < 1e-5:
            side = Vector((1, 0, 0))
        side.normalize()
        w = widths[i] * 0.5
        left.append(p + side * w)
        right.append(p - side * w)
    top, bot = [], []
    for i in range(n):
        top.append([left[i] + nrm * thick * 0.5, right[i] + nrm * thick * 0.5])
        bot.append([left[i] - nrm * thick * 0.5, right[i] - nrm * thick * 0.5])
    solid_grid(bm, top, bot, mat, mat, mat, smooth)


def xform(bm, rot=(0, 0, 0), offset=(0, 0, 0), scale=(1, 1, 1)):
    m = Euler(rot, "XYZ").to_matrix()
    off = Vector(offset)
    for v in bm.verts:
        p = v.co
        v.co = m @ Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2])) + off


def finish(bm, obj):
    """Recalc normals, centre footprint on x/y, drop lowest vertex to z=0."""
    C.recalc(bm)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    dx = -(min(xs) + max(xs)) / 2
    dy = -(min(ys) + max(ys)) / 2
    zmin = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.x += dx
        v.co.y += dy
        v.co.z -= zmin
    C.finalize(bm, obj)
    return obj


def drop_unused_material_slots(obj):
    """Keep only material slots that faces actually use, so each slot exports the
    minimum number of primitives (one per used material)."""
    me = obj.data
    used = sorted({p.material_index for p in me.polygons})
    remap = {old: new for new, old in enumerate(used)}
    names = [me.materials[i].name for i in used]
    idx = [remap[p.material_index] for p in me.polygons]
    me.materials.clear()
    for nm in names:
        me.materials.append(bpy.data.materials[nm])
    for p, i in zip(me.polygons, idx):
        p.material_index = i


def export_glb(objs, out_path):
    for o in objs:
        drop_unused_material_slots(o)
    return C.export_glb(objs, out_path)


def report(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = [min(getattr(v, a) for v in bb) for a in "xyz"]
    hi = [max(getattr(v, a) for v in bb) for a in "xyz"]
    prims = len({p.material_index for p in o.data.polygons})
    mats = [m.name for m in o.data.materials]
    print(f"PIECE {o.name}: tris={C.tri_count(o)} prims={prims} mats={mats} "
          f"size=({hi[0]-lo[0]:.2f} x {hi[1]-lo[1]:.2f} x {hi[2]-lo[2]:.2f}) zmin={lo[2]:.3f}")


studio = C.studio
render = C.render
show_only = C.show_only
ellipsoid = C.ellipsoid
box = C.box
cone = C.cone
torus = C.torus
lathe = C.lathe

