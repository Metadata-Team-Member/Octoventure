"""
Lightweight Ningaloo Reef Coralhaven hub-city modular kit for Octoventure.

Exports a single multi-mesh GLB (same convention as tools/blender/jetty.py: each modular
piece is ONE named mesh object with several flat material slots, pivot at its base centre,
all pieces exported at the origin) containing:
  - CoralArch      : sweeping natural limestone arch, ribbed underside, plate-coral shoulders,
                     glowing turquoise inlay along the inner curve
  - ReefPillar     : spiral-fluted limestone reef spire with stepped base, coral outcrops and
                     glowing nacre inlays near the crown
  - ShellAlcove    : oversized Australian bailer-shell alcove with ribbed spiral shell, open
                     arched entrance and warm pearlescent inner lining
  - CraftBench     : curved coral-limestone workbench with clam-shell bowls, kelp rope coil,
                     sea-glass chisel and a small lantern on a coral post
  - ShellLantern   : slender curved coral stand holding a semi-open scallop shell with a
                     glowing teal pearl-orb core
  - PlazaMedallion : circular bevelled limestone plaza disc with concentric carved wave rings
                     and glowing turquoise mosaic inlays

Blender +Z up (glTF export_yup=True -> Three.js +Y up). Pieces face -Y in Blender
(-> +Z forward in Three.js).

Usage:
  blender --background --python tools/blender/coralhaven_kit.py -- \
    --out src/assets/models/coralhaven_kit.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector


# Authored sRGB palette. Strong light/dark value separation so every piece reads by
# shape and contrast, not colour alone (colour-blind friendly).
# Glow* materials are the ONLY emissive ones, so a loader can split each piece into a
# vertex-coloured body and a vertex-coloured glow part by material name.
PALETTE = {
    "LimeLight":   (0.85, 0.81, 0.72),   # sun-bleached limestone top faces
    "LimePale":    (0.79, 0.74, 0.65),   # #c9bca6 warm weathered coastal limestone
    "LimeMid":     (0.66, 0.60, 0.52),   # #a89984 pale sandstone
    "LimeShade":   (0.49, 0.44, 0.38),   # shaded undersides / carved grooves
    "LimeDeep":    (0.33, 0.30, 0.26),   # deep recesses, alcove shadow
    "SandBed":     (0.80, 0.73, 0.60),   # pale sand inside the alcove
    "CoralWarm":   (0.88, 0.46, 0.37),   # #e0765e terracotta-coral
    "CoralWarmDk": (0.66, 0.31, 0.25),   # coral underside / shading
    "CoralFoam":   (0.48, 0.84, 0.77),   # #7ad7c4 sea-foam coral
    "CoralFoamDk": (0.30, 0.60, 0.56),
    "CoralLav":    (0.79, 0.53, 0.71),   # #c988b4 lavender-pink coralline
    "CoralLavDk":  (0.56, 0.35, 0.50),
    "Nacre":       (0.96, 0.98, 1.00),   # #f6fbff pearlescent cream-white lining
    "NacreShade":  (0.84, 0.80, 0.86),   # pearlescent shadow band (slight lilac)
    "Kelp":        (0.36, 0.50, 0.27),   # coiled kelp rope
    "KelpLight":   (0.52, 0.64, 0.36),
    "SeaGlass":    (0.55, 0.86, 0.80),   # frosted sea-glass tool
    "WoodHaft":    (0.50, 0.36, 0.23),   # tool handle
    "GlowTeal":    (0.13, 0.90, 0.83),   # #22e5d4 glowing inlay (emissive)
    "GlowDeep":    (0.07, 0.60, 0.66),   # #1398a8 deeper glowing inlay (emissive)
    "GlowCore":    (0.78, 1.00, 0.97),   # bright lantern core (emissive)
}
EMISSIVE = {"GlowTeal": 1.6, "GlowDeep": 0.9, "GlowCore": 3.0}

MAT_PROPS = {
    # name: (roughness, specular)
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_materials():
    mats = {}
    for name, (r, g, b) in PALETTE.items():
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        lin = (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)
        bsdf.inputs["Base Color"].default_value = lin
        bsdf.inputs["Roughness"].default_value = 0.86
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.18
        if name in EMISSIVE:
            bsdf.inputs["Roughness"].default_value = 0.35
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = lin
                bsdf.inputs["Emission Strength"].default_value = EMISSIVE[name]
        if name in ("Nacre", "NacreShade"):
            # soft pearlescent lustre so shell linings stay readable in shadowed alcoves
            bsdf.inputs["Roughness"].default_value = 0.45
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = lin
                bsdf.inputs["Emission Strength"].default_value = 0.32 if name == "Nacre" else 0.22
        if name == "SeaGlass":
            bsdf.inputs["Roughness"].default_value = 0.25
        mats[name] = mat
    return mats


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_mesh_obj(name, mats):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for mn in mats.keys():
        mesh.materials.append(mats[mn])
    idx = {mn: i for i, mn in enumerate(mats.keys())}
    return obj, idx


# ----------------------------------------------------------------------------- helpers
def _finish_faces(faces, mat_idx, smooth):
    for f in faces:
        if f.is_valid:
            f.material_index = mat_idx
            f.smooth = smooth


def add_box(bm, center, size, rot=(0.0, 0.0, 0.0), mat_idx=0, bevel_w=0.0):
    sx, sy, sz = size
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = res["verts"]
    if bevel_w > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        # bevel in local units is fine for our chunky bevels
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_w / max(sx, sy, sz), segments=1, affect="EDGES", clamp_overlap=True)
    faces = list({f for v in verts if v.is_valid for f in v.link_faces})
    _finish_faces(faces, mat_idx, False)


def add_ellipsoid(bm, center, radii, rot=(0.0, 0.0, 0.0), mat_idx=0, seg=10, rings=6, smooth=False):
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=m)
    faces = list({f for v in res["verts"] for f in v.link_faces})
    _finish_faces(faces, mat_idx, smooth)


def add_cone(bm, center, r_bottom, r_top, depth, rot=(0.0, 0.0, 0.0), mat_idx=0, seg=8, smooth=False):
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r_bottom, radius2=r_top, depth=depth, matrix=m)
    faces = list({f for v in res["verts"] for f in v.link_faces})
    _finish_faces(faces, mat_idx, smooth)


def loft(bm, rings, mat_idx=0, close=True, cap_start=False, cap_end=False, smooth=False, flip=False, mat_fn=None):
    """Bridge successive rings of 3D points. mat_fn(i_ring, j_seg) may override material."""
    vrings = [[bm.verts.new(Vector(p)) for p in ring] for ring in rings]
    n = len(rings[0])
    faces = []
    for i in range(len(vrings) - 1):
        a, b = vrings[i], vrings[i + 1]
        rng = range(n) if close else range(n - 1)
        for j in rng:
            k = (j + 1) % n
            quad = [a[j], a[k], b[k], b[j]]
            # drop degenerate quads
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
            mi = mat_fn(i, j) if mat_fn else mat_idx
            _finish_faces([f], mi, smooth)
            faces.append(f)
    if cap_start:
        try:
            f = bm.faces.new(vrings[0][::-1] if not flip else vrings[0])
            _finish_faces([f], mat_idx, False)
        except ValueError:
            pass
    if cap_end:
        try:
            f = bm.faces.new(vrings[-1] if not flip else vrings[-1][::-1])
            _finish_faces([f], mat_idx, False)
        except ValueError:
            pass
    return vrings


def lathe(bm, profile, seg, mat_idx=0, smooth=False, cx=0.0, cy=0.0, r_fn=None, mat_fn=None, cap_bottom=True, cap_top=True, flip=False):
    """Revolve a profile [(r, z), ...] (bottom -> top) around the Z axis.
    r_fn(j, i, r, z) can modulate radius (fluting, waves)."""
    rings = []
    for i, (r, z) in enumerate(profile):
        ring = []
        for j in range(seg):
            a = 2.0 * math.pi * j / seg
            rr = r_fn(j, i, r, z, a) if r_fn else r
            ring.append((cx + rr * math.cos(a), cy + rr * math.sin(a), z))
        rings.append(ring)
    return loft(bm, rings, mat_idx, close=True, cap_start=cap_bottom and profile[0][0] > 1e-4,
                cap_end=cap_top and profile[-1][0] > 1e-4, smooth=smooth, mat_fn=mat_fn, flip=flip)


def tube_along(bm, pts, radii, seg, mat_idx=0, up_hint=Vector((0, 1, 0)), smooth=False, section=None, cap=True):
    """Sweep a circular (or custom) cross-section along a polyline."""
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p)
        if i == 0:
            t = Vector(pts[1]) - p
        elif i == n - 1:
            t = p - Vector(pts[i - 1])
        else:
            t = Vector(pts[i + 1]) - Vector(pts[i - 1])
        t.normalize()
        side = t.cross(up_hint)
        if side.length < 1e-4:
            side = t.cross(Vector((1, 0, 0)))
        side.normalize()
        up = side.cross(t).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        ring = []
        for j in range(seg):
            a = 2.0 * math.pi * j / seg
            sx, sy = math.cos(a), math.sin(a)
            if section:
                sx, sy = section(j, sx, sy)
            ring.append(p + side * (sx * r) + up * (sy * r))
        rings.append(ring)
    return loft(bm, rings, mat_idx, close=True, cap_start=cap, cap_end=cap, smooth=smooth)


def recalc(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def finalize(bm, obj):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def tri_count(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


# ----------------------------------------------------------------------------- 1. CoralArch
def arch_curve(t, half_span, spring_z, crown_z):
    """Centreline of the arch band for t in [0,1] (left foot -> right foot)."""
    # legs rise nearly straight, then a rounded crown: superellipse-like
    a = math.pi * (1.0 - t)  # pi .. 0
    # power keeps legs steep
    p = 0.62
    cx = math.copysign(abs(math.cos(a)) ** p, math.cos(a))
    sz = max(0.0, math.sin(a)) ** 0.80
    x = half_span * cx
    z = spring_z * (1.0 - sz) + crown_z * sz if sz > 0 else spring_z
    # blend leg bottoms
    if sz < 0.02:
        z = spring_z * (sz / 0.02) * 0 + z
    return x, z


def arch_centerline(n, half_span, spring_z, crown_z, foot_flare=0.0):
    pts = []
    for i in range(n + 1):
        t = i / n
        a = math.pi * (1.0 - t)
        p = 0.58
        cx = math.copysign(abs(math.cos(a)) ** p, math.cos(a))
        s = math.sin(a)
        # vertical legs: below spring, x stays near the leg line
        if s <= 0.0:
            z = 0.0
        x = half_span * cx
        z = spring_z + (crown_z - spring_z) * (max(s, 0.0) ** 0.82)
        # legs: extend down to ground by lowering z when the curve parameter is near the ends
        pts.append([x, z, s])
    return pts


def build_coral_arch(mats):
    obj, idx = create_mesh_obj("CoralArch", mats)
    bm = bmesh.new()
    HALF = 5.05          # centreline half-span at the crown spring
    CROWN = 6.05         # centreline height at the crown
    DEPTH = 2.3          # arch thickness front-to-back (Y)
    N = 40

    # Build centreline: param u from 0..1. Use angle phi from -leg_extra .. pi+leg_extra
    # Legs continue straight down from the springing.
    pts = []
    leg_h = 1.9
    # left leg bottom -> left spring
    leg_steps = 4
    for i in range(leg_steps):
        z = leg_h * i / leg_steps
        pts.append(Vector((-HALF - 0.25 * (1 - z / leg_h), 0.0, z)))
    arc_steps = N
    for i in range(arc_steps + 1):
        a = math.pi * (1.0 - i / arc_steps)
        p = 0.60
        cx = math.copysign(abs(math.cos(a)) ** p, math.cos(a))
        s = math.sin(a)
        pts.append(Vector((HALF * cx, 0.0, leg_h + (CROWN - leg_h) * (s ** 0.84))))
    for i in range(1, leg_steps + 1):
        z = leg_h * (1 - i / leg_steps)
        pts.append(Vector((HALF + 0.25 * (1 - z / leg_h), 0.0, z)))

    M = len(pts)
    tang = []
    for i in range(M):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == M - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        t.normalize()
        nrm = Vector((t.z, 0.0, -t.x))  # rotate tangent -90deg in XZ -> points outward-ish
        # ensure normal points away from arch centre (0,0,leg_h)
        if nrm.dot(pts[i] - Vector((0, 0, leg_h))) < 0:
            nrm = -nrm
        tang.append((t, nrm.normalized()))

    def half_thick(i):
        u = i / (M - 1)
        # thicker at feet, slimmer at crown, slight natural irregularity
        foot = max(0.0, 1.0 - min(u, 1 - u) / 0.22)
        wob = 0.05 * math.sin(u * 17.0) + 0.03 * math.sin(u * 31.0 + 1.0)
        return 0.62 + 0.40 * foot * foot + wob

    rings = []
    inner_pts = []
    outer_pts = []
    for i, p in enumerate(pts):
        t, nrm = tang[i]
        h = half_thick(i)
        po = p + nrm * h
        pi_ = p - nrm * h
        outer_pts.append(po)
        inner_pts.append(pi_)
        d = DEPTH * 0.5 * (1.0 + 0.10 * max(0.0, 1.0 - min(i, M - 1 - i) / 6.0))
        # chamfered rectangular section: 8 points (outer face, outer edges bevelled)
        bev = 0.14
        ring = [
            po + Vector((0, -d + bev, 0)) + nrm * 0.0,
            po + Vector((0, d - bev, 0)),
            po - nrm * bev + Vector((0, d, 0)),
            pi_ + nrm * bev + Vector((0, d, 0)),
            pi_ + Vector((0, d - bev, 0)),
            pi_ + Vector((0, -d + bev, 0)),
            pi_ + nrm * bev + Vector((0, -d, 0)),
            po - nrm * bev + Vector((0, -d, 0)),
        ]
        rings.append(ring)

    def arch_mat(i, j):
        # j: 0 outer face, 1 outer/+Y bevel? mapping by ring index:
        # edges: 0 outer(+? ) let's classify: segment j connects ring[j]->ring[j+1]
        # 0: outer face, 1: outer corner, 2: +Y side, 3: inner corner, 4: inner face,
        # 5: inner corner, 6: -Y side, 7: outer corner
        u = i / (M - 1)
        if j == 0:
            return idx["LimeLight"]
        if j == 4:
            return idx["LimeShade"]
        if j in (3, 5):
            return idx["LimeMid"]
        # side faces: banded strata for carved-stone readability
        band = int(i / 3) % 3
        return idx["LimePale"] if band != 2 else idx["LimeMid"]

    loft(bm, rings, idx["LimePale"], close=True, cap_start=True, cap_end=True, mat_fn=arch_mat)
    recalc(bm)

    # Ribbed underside: raised transverse ribs across the inner (soffit) face
    for k in range(3, M - 3, 3):
        p = inner_pts[k]
        t, nrm = tang[k]
        # rib sits slightly proud of the soffit, oriented along Y
        add_box(bm, p - nrm * 0.06, (0.22, DEPTH * 0.92, 0.16),
                rot=(0.0, math.atan2(t.x, t.z) * -1.0 + 0.0, 0.0), mat_idx=idx["LimeMid"])

    # Glowing turquoise inlay band along the inner arch curve, on both side faces and soffit
    for side in (-1, 1):
        strip_a, strip_b = [], []
        for i in range(2, M - 2):
            p = inner_pts[i]
            t, nrm = tang[i]
            base = p - nrm * 0.015
            y = side * (DEPTH * 0.5 + 0.012)
            strip_a.append(base - nrm * 0.16 + Vector((0, y, 0)))
            strip_b.append(base - nrm * 0.34 + Vector((0, y, 0)))
        rings2 = [[strip_a[i], strip_b[i]] for i in range(len(strip_a))]
        loft(bm, rings2, idx["GlowTeal"], close=False, flip=(side < 0))
    # soffit inlay (underside), centred
    sa, sb = [], []
    for i in range(2, M - 2):
        p = inner_pts[i]
        t, nrm = tang[i]
        base = p - nrm * 0.012
        sa.append(base + Vector((0, -0.11, 0)))
        sb.append(base + Vector((0, 0.11, 0)))
    loft(bm, [[sa[i], sb[i]] for i in range(len(sa))], idx["GlowDeep"], close=False)

    # Plate-coral ledges encrusting the shoulders + feet, chunky tiered shelves
    def shoulder_point(u):
        i = int(round(u * (M - 1)))
        return outer_pts[i], tang[i][1], i

    plates = [
        (0.20, -1, 1.25, "CoralWarm", "CoralWarmDk"),
        (0.27, 1, 1.05, "CoralFoam", "CoralFoamDk"),
        (0.35, -1, 0.85, "CoralLav", "CoralLavDk"),
        (0.80, 1, 1.25, "CoralFoam", "CoralFoamDk"),
        (0.73, -1, 1.05, "CoralWarm", "CoralWarmDk"),
        (0.65, 1, 0.85, "CoralLav", "CoralLavDk"),
        (0.06, -1, 0.95, "CoralLav", "CoralLavDk"),
        (0.94, 1, 0.95, "CoralWarm", "CoralWarmDk"),
    ]
    for u, side, size, top, bot in plates:
        po, nrm, i = shoulder_point(u)
        y = side * (DEPTH * 0.5 - 0.15)
        c = po + Vector((0, y, 0)) + nrm * 0.05
        # tiered plate: lower darker disc + upper lighter disc, slightly tilted outward
        tilt = math.atan2(nrm.x, nrm.z) * 0.35
        add_cone(bm, c - nrm * 0.02 + Vector((0, side * 0.22, -0.06)), size * 0.52, size * 0.50, 0.12,
                 rot=(side * math.radians(78), tilt, 0.0), mat_idx=idx[bot], seg=10)
        add_cone(bm, c + Vector((0, side * 0.30, 0.02)), size * 0.44, size * 0.40, 0.10,
                 rot=(side * math.radians(74), tilt, 0.0), mat_idx=idx[top], seg=10)

    # Foot buttress blocks
    for s in (-1, 1):
        add_box(bm, (s * (HALF + 0.30), 0.0, 0.28), (2.5, DEPTH + 0.55, 0.56), mat_idx=idx["LimeMid"], bevel_w=0.08)
        add_box(bm, (s * (HALF + 0.26), 0.0, 0.66), (2.05, DEPTH + 0.15, 0.22), mat_idx=idx["LimePale"], bevel_w=0.05)

    # keep the base exactly on z = 0 (foot bevels dipped slightly below ground)
    for v in bm.verts:
        if v.co.z < 0.0:
            v.co.z = 0.0

    finalize(bm, obj)
    return obj


# ----------------------------------------------------------------------------- 2. ReefPillar
def build_reef_pillar(mats):
    obj, idx = create_mesh_obj("ReefPillar", mats)
    bm = bmesh.new()
    SEG = 16

    # Stepped base (octagonal-ish, 16 sides) with crisp value steps
    lathe(bm, [(1.60, 0.0), (1.60, 0.30), (1.46, 0.36)], SEG, idx["LimeMid"])
    lathe(bm, [(1.38, 0.36), (1.38, 0.62), (1.22, 0.70)], SEG, idx["LimePale"])
    lathe(bm, [(1.16, 0.70), (1.12, 0.92), (0.98, 1.00)], SEG, idx["LimeLight"])

    # Shaft: spiral fluted column, tapering, slight entasis
    z0, z1 = 1.00, 6.75
    levels = 22
    prof = []
    for i in range(levels + 1):
        t = i / levels
        r = 0.86 - 0.20 * t + 0.05 * math.sin(t * math.pi)
        prof.append((r, z0 + (z1 - z0) * t))
    FLUTES = 8

    def flute(j, i, r, z, a):
        t = (z - z0) / (z1 - z0)
        twist = t * 2.6  # spiral twist up the shaft
        # carved groove profile: rounded ridges with darker grooves between
        f = math.cos(FLUTES * (a - twist))
        return r + 0.075 * f * (1.0 - 0.15 * t)

    def shaft_mat(i, j):
        # grooves (where radius dips) get the shaded tone -> carved relief reads by value
        t = i / levels
        twist = t * 2.6
        a = 2.0 * math.pi * (j + 0.5) / SEG
        f = math.cos(FLUTES * (a - twist))
        if f < -0.25:
            return idx["LimeShade"]
        if f > 0.55:
            return idx["LimeLight"]
        return idx["LimePale"]

    lathe(bm, prof, SEG, idx["LimePale"], r_fn=flute, mat_fn=shaft_mat)

    # Glowing spiral inlay: a thin turquoise ribbon winding up the shaft inside one groove
    rib_a, rib_b = [], []
    steps = 44
    for k in range(steps + 1):
        t = k / steps
        z = z0 + 0.25 + (z1 - z0 - 0.55) * t
        r = 0.86 - 0.20 * t + 0.05 * math.sin(t * math.pi)
        twist = t * 2.6
        a = twist + math.pi / FLUTES  # centre of a groove
        rr = r - 0.07 + 0.035
        rib_a.append((rr * math.cos(a), rr * math.sin(a), z - 0.055))
        rib_b.append((rr * math.cos(a), rr * math.sin(a), z + 0.055))
    # ribbon may face inward; build as quad strip and recalc later
    loft(bm, [[rib_a[k], rib_b[k]] for k in range(len(rib_a))], idx["GlowTeal"], close=False)

    # Capital: stepped crown
    lathe(bm, [(0.66, z1), (0.92, z1 + 0.10), (0.96, z1 + 0.30)], SEG, idx["LimeMid"])
    lathe(bm, [(0.96, z1 + 0.30), (1.04, z1 + 0.40), (0.98, z1 + 0.56), (0.70, z1 + 0.66)], SEG, idx["LimeLight"])
    # glowing nacre band under the crown lip
    lathe(bm, [(0.965, z1 + 0.31), (1.045, z1 + 0.345), (0.965, z1 + 0.385)], SEG, idx["GlowTeal"], cap_bottom=False, cap_top=False)
    # crown finial: faceted nacre crystal cluster (glowing softly)
    add_cone(bm, (0, 0, z1 + 0.66 + 0.30), 0.30, 0.0, 0.62, mat_idx=idx["Nacre"], seg=6)
    for q in range(4):
        a = q * math.pi / 2 + math.pi / 4
        add_cone(bm, (0.30 * math.cos(a), 0.30 * math.sin(a), z1 + 0.80), 0.13, 0.0, 0.40,
                 rot=(0.30 * math.sin(a) * -1, 0.30 * math.cos(a), 0.0), mat_idx=idx["GlowCore"], seg=5)

    # Coral outcrops clinging to the shaft and base
    outcrops = [
        (0.9, 0.95, 0.55, "CoralWarm", "CoralWarmDk", "branch"),
        (3.4, 2.6, 0.42, "CoralFoam", "CoralFoamDk", "plate"),
        (5.2, 4.3, 0.40, "CoralLav", "CoralLavDk", "branch"),
        (2.1, 1.5, 0.38, "CoralLav", "CoralLavDk", "plate"),
        (4.3, 5.6, 0.34, "CoralWarm", "CoralWarmDk", "plate"),
    ]
    for a, z, s, top, bot, kind in outcrops:
        t = max(0.0, min(1.0, (z - z0) / (z1 - z0)))
        r = (0.86 - 0.20 * t + 0.05 * math.sin(t * math.pi)) if z > z0 else 1.25
        bx, by = math.cos(a) * r, math.sin(a) * r
        if kind == "plate":
            add_cone(bm, (bx * 1.12, by * 1.12, z - 0.05), s * 0.95, s * 0.9, 0.10,
                     rot=(math.pi / 2 - 0.35, 0.0, a - math.pi / 2), mat_idx=idx[bot], seg=10)
            add_cone(bm, (bx * 1.25, by * 1.25, z + 0.05), s * 0.78, s * 0.72, 0.09,
                     rot=(math.pi / 2 - 0.30, 0.0, a - math.pi / 2), mat_idx=idx[top], seg=10)
        else:
            # branching coral: short tapered fingers fanning outward
            for q, (da, dz, ln) in enumerate([(-0.35, 0.10, 0.9), (0.0, 0.35, 1.15), (0.35, 0.12, 0.85)]):
                aa = a + da
                d = Vector((math.cos(aa), math.sin(aa), dz)).normalized()
                p0 = Vector((bx, by, z))
                p1 = p0 + d * s * ln * 1.6
                tube_along(bm, [p0, (p0 + p1) * 0.5 + Vector((0, 0, 0.04)), p1], [s * 0.26, s * 0.20, s * 0.07], 6,
                           idx[top] if q != 1 else idx[bot])

    recalc(bm)
    finalize(bm, obj)
    return obj


# ----------------------------------------------------------------------------- 3. ShellAlcove
def build_shell_alcove(mats):
    """Oversized Australian bailer shell used as an alcove; the wide aperture faces -Y.

    Local frame: u = 0 at the apex (top, slightly behind centre), u = 1 at the base rim.
    theta runs around the shell; theta = -pi/2 (-Y) is the aperture side, and negative
    theta (front-left) carries the rolled outer lip + short spire of a bailer shell.
    """
    obj, idx = create_mesh_obj("ShellAlcove", mats)
    bm = bmesh.new()
    NU = 12          # rows from apex to base
    NT = 32          # columns around
    ZB = 0.30        # base rim height
    ZT = 4.05        # apex height
    RX, RY = 2.62, 2.30
    WALL = 0.16
    RIBS = 16

    def profile(u):
        # radius fraction: rounded dome, fullest around the upper-middle, tucking in at the base
        s = math.sin(min(1.0, u * 1.08) * math.pi * 0.5) ** 0.72
        base_tuck = 1.0 - 0.10 * max(0.0, (u - 0.82) / 0.18) ** 1.5
        return max(0.05, s * base_tuck)

    def centre_y(u):
        return 0.35 + 0.30 * (1.0 - u) ** 1.5

    def surf(u, th, scale=1.0, inset=0.0):
        p = profile(u)
        rib = 1.0 + 0.045 * math.cos(RIBS * th + 2.2 * u) * min(1.0, u * 3.0)
        # rolled outer lip on the left side of the aperture (bailer lip), flaring outward low down
        lip = 0.0
        d = (th + math.pi * 0.5 + 0.95)
        if u > 0.35:
            lip = 0.16 * math.exp(-(d * d) / 0.20) * ((u - 0.35) / 0.65)
        rr_x = RX * p * rib * scale + lip - inset
        rr_y = RY * p * rib * scale + lip * 0.6 - inset
        x = rr_x * math.cos(th)
        y = centre_y(u) + rr_y * math.sin(th)
        z = ZT - (ZT - ZB) * (u ** 1.02)
        # base rim rises toward the back a touch
        return Vector((x, y, z))

    HALF_W = 1.95
    SILL = 0.62          # opening reaches down to the sand floor

    def ap_top(x):
        q = min(1.0, abs(x) / HALF_W)
        return SILL + 2.75 * (1.0 - q ** 2.2) ** 0.5

    def in_aperture(u, th):
        """True if this surface patch is cut away to form the arched aperture opening."""
        p = surf(u, th)
        if math.sin(th) > -0.12:
            return False
        if abs(p.x) >= HALF_W:
            return False
        return p.z < ap_top(p.x)

    thetas = [-math.pi + 2 * math.pi * j / NT for j in range(NT)]
    us = [i / NU for i in range(NU + 1)]

    def build_surface(inset, scale, flip, mat_fn):
        grid = [[bm.verts.new(surf(u, th, scale, inset)) for th in thetas] for u in us]
        for i in range(NU):
            for j in range(NT):
                k = (j + 1) % NT
                u_mid = 0.5 * (us[i] + us[i + 1])
                th_mid = thetas[j] + math.pi / NT
                if in_aperture(u_mid, th_mid):
                    continue
                quad = [grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]]
                if flip:
                    quad = quad[::-1]
                try:
                    f = bm.faces.new(quad)
                except ValueError:
                    continue
                _finish_faces([f], mat_fn(i, j, th_mid, u_mid), False)
        return grid

    def outer_mat(i, j, th, u):
        ribv = math.cos(RIBS * th + 2.2 * u)
        if u < 0.22:
            return idx["LimeLight"]
        if ribv < -0.15:
            return idx["LimeMid"]
        return idx["LimePale"] if (i % 3) != 2 else idx["LimeLight"]

    def inner_mat(i, j, th, u):
        # pearlescent lining with soft warm bands
        if i % 4 == 3:
            return idx["NacreShade"]
        return idx["Nacre"]

    outer = build_surface(0.0, 1.0, True, outer_mat)
    inner = build_surface(WALL, 1.0, False, inner_mat)

    # close the base rim: ring between outer and inner bottom edges
    for j in range(NT):
        k = (j + 1) % NT
        try:
            f = bm.faces.new([outer[NU][j], outer[NU][k], inner[NU][k], inner[NU][j]])
            _finish_faces([f], idx["LimeMid"], False)
        except ValueError:
            pass
    # apex cap (small)
    try:
        f = bm.faces.new(outer[0])
        _finish_faces([f], idx["LimeLight"], False)
    except ValueError:
        pass

    # aperture rim: connect outer and inner along boundary edges that border the opening
    def edge_on_boundary(i, j):
        pass

    # Walk boundary: for each kept face adjacent to a cut face, bridge.
    # Simpler robust approach: for every grid edge, if exactly one of its adjacent patches is cut, it's boundary.
    def patch_cut(i, j):
        u_mid = 0.5 * (us[i] + us[i + 1])
        th_mid = thetas[j] + math.pi / NT
        return in_aperture(u_mid, th_mid)

    # Smooth the stair-stepped cut: snap every boundary vertex onto the analytic arch curve.
    bnd_verts = set()
    for i in range(NU):
        for j in range(NT):
            k = (j + 1) % NT
            jl = (j - 1) % NT
            cut = patch_cut(i, j)
            if patch_cut(i, jl) != cut:
                bnd_verts.add((i, j)); bnd_verts.add((i + 1, j))
            if i > 0 and patch_cut(i - 1, j) != cut:
                bnd_verts.add((i, j)); bnd_verts.add((i, k))
    for (i, j) in bnd_verts:
        for grid in (outer, inner):
            v = grid[i][j]
            x, z = v.co.x, v.co.z
            # distance to the arch top curve and to the vertical side jambs
            d_top = abs(z - ap_top(x)) if abs(x) <= HALF_W + 0.05 else 9.0
            d_side = abs(abs(x) - HALF_W) if z <= ap_top(min(abs(x), HALF_W - 1e-3)) + 0.05 else 9.0
            if d_top <= d_side and d_top < 0.9:
                # move along z onto the arch curve (keeps the vertex on its own surface radius)
                v.co.z = ap_top(x)
            elif d_side < 0.9:
                sgn = 1.0 if x >= 0 else -1.0
                # slide along the ring toward |x| = HALF_W
                r_xy = math.hypot(x, v.co.y - centre_y(us[i]))
                if r_xy > HALF_W:
                    v.co.x = sgn * HALF_W

    boundary = []
    # horizontal edges between row i vertices (between rows) ... consider edges of patches
    for i in range(NU):
        for j in range(NT):
            k = (j + 1) % NT
            cut = patch_cut(i, j)
            # left neighbour column j-1
            jl = (j - 1) % NT
            # vertical edge at column j between rows i and i+1: separates patch jl and patch j
            if patch_cut(i, jl) != cut:
                boundary.append(("v", i, j))
            # horizontal edge at row i between columns j and k: separates patch (i-1,j) and patch (i,j)
            if i > 0 and patch_cut(i - 1, j) != cut:
                boundary.append(("h", i, j))
            if i == 0 and cut:
                boundary.append(("h", 0, j))
    for kind, i, j in boundary:
        if kind == "v":
            a = (i, j)
            b = (i + 1, j)
        else:
            a = (i, j)
            b = (i, (j + 1) % NT)
        try:
            f = bm.faces.new([outer[a[0]][a[1]], inner[a[0]][a[1]], inner[b[0]][b[1]], outer[b[0]][b[1]]])
            _finish_faces([f], idx["CoralWarm"], False)
        except ValueError:
            pass

    # rolled lip ridge along the aperture rim (outer side), warm pale
    # base plinth: low limestone slab, slightly oval
    lathe(bm, [(2.85, 0.0), (2.90, 0.10), (2.72, 0.30)], 24, idx["LimeMid"], cy=0.25,
          r_fn=lambda j, i, r, z, a: r * (1.0 + 0.06 * math.sin(a)))
    lathe(bm, [(2.66, 0.30), (2.60, 0.36)], 24, idx["LimePale"], cy=0.25)

    # sand floor inside
    floor = []
    for j in range(NT):
        th = thetas[j]
        floor.append(Vector((RX * 0.80 * math.cos(th), centre_y(1.0) + RY * 0.80 * math.sin(th), 0.37)))
    f = bm.faces.new([bm.verts.new(p) for p in floor])
    f.material_index = idx["SandBed"]

    # short bailer spire at the apex, tilted back, with spiral whorl ridges
    apex = surf(0.0, 0.0)
    sp_base = Vector((apex.x - 0.10, apex.y + 0.10, apex.z - 0.12))
    lathe(bm, [(0.42, sp_base.z), (0.34, sp_base.z + 0.20), (0.20, sp_base.z + 0.36), (0.0, sp_base.z + 0.48)], 10,
          idx["LimeLight"], cx=sp_base.x, cy=sp_base.y,
          mat_fn=lambda i, j: idx["LimeMid"] if j % 2 else idx["LimeLight"])

    # small coral clumps at the base sides
    for a, top, bot in [(0.10, "CoralFoam", "CoralFoamDk"), (math.pi - 0.10, "CoralLav", "CoralLavDk"),
                        (math.pi * 0.5, "CoralWarm", "CoralWarmDk")]:
        bx, by = 2.95 * math.cos(a), 0.25 + 2.55 * math.sin(a)
        add_cone(bm, (bx, by, 0.40), 0.46, 0.40, 0.10, mat_idx=idx[bot], seg=9)
        add_cone(bm, (bx * 1.0, by, 0.51), 0.34, 0.28, 0.10, mat_idx=idx[top], seg=9)

    # glowing rim markers flanking the entrance on the plinth
    for s in (-1, 1):
        add_ellipsoid(bm, (s * 1.75, -1.95, 0.40), (0.13, 0.13, 0.11), mat_idx=idx["GlowTeal"], seg=8, rings=4)

    # NOTE: no recalc_face_normals here: the pearlescent lining must keep inward-facing normals.
    finalize(bm, obj)
    return obj


# ----------------------------------------------------------------------------- 4. CraftBench
def build_craft_bench(mats):
    obj, idx = create_mesh_obj("CraftBench", mats)
    bm = bmesh.new()
    # Curved (crescent) workbench: arc centred behind the bench, opening toward -Y (player side)
    R = 2.6
    A0, A1 = math.radians(215), math.radians(325)  # front arc, centred on -Y (270deg)
    CY = 1.55  # shift so bench centre sits near origin
    NSEG = 14
    TOP_Z = 0.92

    def arc_pt(u, r, z):
        a = A0 + (A1 - A0) * u
        return Vector((r * math.cos(a), CY + r * math.sin(a), z))

    # Body: thick curved slab from z 0.12 to 0.84, top slab slightly wider
    def curved_slab(r_in, r_out, z_bot, z_top, mat_side, mat_top, mat_bot=None):
        rings = []
        for i in range(NSEG + 1):
            u = i / NSEG
            rings.append([
                arc_pt(u, r_out, z_bot),
                arc_pt(u, r_out, z_top),
                arc_pt(u, r_in, z_top),
                arc_pt(u, r_in, z_bot),
            ])
        vr = [[bm.verts.new(p) for p in ring] for ring in rings]
        for i in range(NSEG):
            for j in range(4):
                k = (j + 1) % 4
                f = bm.faces.new([vr[i][j], vr[i + 1][j], vr[i + 1][k], vr[i][k]])
                mi = mat_side
                if j == 1:
                    mi = mat_top
                elif j == 3:
                    mi = mat_bot if mat_bot is not None else mat_side
                _finish_faces([f], mi, False)
        for end, flip in ((0, True), (NSEG, False)):
            vs = vr[end][::-1] if flip else vr[end]
            f = bm.faces.new(vs)
            _finish_faces([f], mat_side, False)

    curved_slab(0.95, 1.95, 0.10, 0.80, idx["LimeMid"], idx["LimeMid"], idx["LimeShade"])
    curved_slab(0.85, 2.08, 0.80, TOP_Z, idx["LimePale"], idx["LimeLight"], idx["LimeShade"])
    # feet
    curved_slab(1.05, 1.85, 0.0, 0.10, idx["LimeShade"], idx["LimeShade"])
    # carved groove band on the front face (value contrast)
    rings = []
    for i in range(NSEG + 1):
        u = i / NSEG
        rings.append([arc_pt(u, 1.955, 0.40), arc_pt(u, 1.955, 0.50)])
    loft(bm, rings, idx["LimeShade"], close=False)
    # glowing turquoise inlay strip just under the tabletop lip on the front
    rings = []
    for i in range(1, NSEG):
        u = i / NSEG
        rings.append([arc_pt(u, 2.085, 0.83), arc_pt(u, 2.085, 0.875)])
    loft(bm, rings, idx["GlowDeep"], close=False)

    # Two smooth clam-shell material bowls on the bench top
    def clam_bowl(cx, cy, cz, r, top, bot):
        # lower valve: shallow ridged dish
        seg = 14
        prof = [(0.0, cz), (r * 0.55, cz + 0.02), (r * 0.90, cz + 0.10), (r, cz + 0.20), (r * 0.92, cz + 0.24)]
        lathe(bm, prof, seg, idx[bot], cx=cx, cy=cy, cap_bottom=True, cap_top=False,
              r_fn=lambda j, i, rr, z, a: rr * (1.0 + 0.05 * math.cos(9 * a)))
        # inner dish surface (slightly inset, lighter)
        lathe(bm, [(0.0, cz + 0.07), (r * 0.5, cz + 0.09), (r * 0.86, cz + 0.24)], seg, idx[top], cx=cx, cy=cy,
              cap_bottom=False, cap_top=False,
              r_fn=lambda j, i, rr, z, a: rr * (1.0 + 0.05 * math.cos(9 * a)))
        # contents: a few small crafting bits
        return

    clam_bowl(-0.95, -0.05, TOP_Z, 0.46, "Nacre", "CoralLav")
    clam_bowl(0.55, -0.35, TOP_Z, 0.40, "Nacre", "CoralFoam")
    # crafting bits in bowls
    for (x, y, m) in [(-1.05, -0.02, "CoralWarm"), (-0.85, -0.12, "GlowTeal"), (-0.95, 0.10, "LimeLight")]:
        add_ellipsoid(bm, (x, y, TOP_Z + 0.17), (0.09, 0.09, 0.07), mat_idx=idx[m], seg=6, rings=4)
    for (x, y, m) in [(0.48, -0.38, "Kelp"), (0.66, -0.30, "SeaGlass")]:
        add_ellipsoid(bm, (x, y, TOP_Z + 0.16), (0.08, 0.08, 0.06), mat_idx=idx[m], seg=6, rings=4)

    # Coiled kelp rope on the right of the bench
    coil_c = Vector((1.25, 0.15, TOP_Z))
    for q, rr in enumerate((0.30, 0.21, 0.12)):
        pts = []
        for k in range(17):
            a = 2 * math.pi * k / 16
            pts.append(coil_c + Vector((rr * math.cos(a), rr * math.sin(a), 0.045 + 0.0 * q)))
        tube_along(bm, pts, 0.045, 5, idx["Kelp"] if q % 2 == 0 else idx["KelpLight"], up_hint=Vector((0, 0, 1)))
    # rope tail
    tube_along(bm, [coil_c + Vector((0.30, 0.0, 0.045)), coil_c + Vector((0.42, -0.25, 0.04)), coil_c + Vector((0.30, -0.48, 0.035))],
               0.04, 5, idx["Kelp"], up_hint=Vector((0, 0, 1)))

    # Sea-glass chisel / tool lying on the bench
    haft_a = Vector((-0.25, -0.55, TOP_Z + 0.05))
    haft_b = Vector((0.05, -0.20, TOP_Z + 0.05))
    tube_along(bm, [haft_a, haft_b], 0.045, 6, idx["WoodHaft"], up_hint=Vector((0, 0, 1)))
    blade_c = Vector((0.16, -0.07, TOP_Z + 0.04))
    add_box(bm, blade_c, (0.10, 0.30, 0.035), rot=(0.0, 0.0, math.radians(-40)), mat_idx=idx["SeaGlass"], bevel_w=0.01)

    # Coral post with small glowing lantern at the back-left of the bench
    px, py = -1.45, 0.75
    lathe(bm, [(0.20, 0.0), (0.18, 0.12)], 8, idx["LimeMid"], cx=px, cy=py)
    tube_along(bm, [(px, py, 0.1), (px - 0.03, py + 0.02, 0.8), (px + 0.06, py + 0.02, 1.25)], [0.10, 0.085, 0.07], 7, idx["CoralWarm"])
    # lantern arm
    tube_along(bm, [(px + 0.06, py + 0.02, 1.22), (px + 0.30, py - 0.05, 1.30)], 0.035, 5, idx["CoralWarmDk"])
    lx, ly = px + 0.34, py - 0.07
    add_cone(bm, (lx, ly, 1.28), 0.05, 0.05, 0.06, mat_idx=idx["LimeShade"], seg=6)
    add_ellipsoid(bm, (lx, ly, 1.14), (0.12, 0.12, 0.14), mat_idx=idx["GlowCore"], seg=8, rings=5)
    # lantern cage ribs
    for q in range(4):
        a = q * math.pi / 2 + math.pi / 4
        tube_along(bm, [(lx + 0.13 * math.cos(a), ly + 0.13 * math.sin(a), 1.26),
                        (lx + 0.15 * math.cos(a), ly + 0.15 * math.sin(a), 1.14),
                        (lx + 0.10 * math.cos(a), ly + 0.10 * math.sin(a), 1.01)], 0.018, 4, idx["LimeMid"])
    add_cone(bm, (lx, ly, 1.0), 0.11, 0.06, 0.05, mat_idx=idx["LimeMid"], seg=6)

    recalc(bm)
    finalize(bm, obj)
    return obj


# ----------------------------------------------------------------------------- 5. ShellLantern
def build_shell_lantern(mats):
    obj, idx = create_mesh_obj("ShellLantern", mats)
    bm = bmesh.new()
    # base
    lathe(bm, [(0.30, 0.0), (0.30, 0.08), (0.24, 0.14), (0.16, 0.18)], 10, idx["LimeMid"])
    lathe(bm, [(0.155, 0.18), (0.15, 0.22)], 10, idx["GlowDeep"], cap_bottom=False, cap_top=False)
    # slender curved coral stand (S-curve)
    pts = []
    radii = []
    steps = 10
    for k in range(steps + 1):
        t = k / steps
        z = 0.18 + 1.05 * t
        x = 0.16 * math.sin(t * math.pi * 1.15) - 0.02
        pts.append((x, 0.0, z))
        radii.append(0.075 - 0.025 * t)
    tube_along(bm, pts, radii, 7, idx["CoralWarm"])
    # small coral branch nub
    tube_along(bm, [(0.10, 0.0, 0.62), (0.26, 0.05, 0.74), (0.32, 0.06, 0.86)], [0.04, 0.03, 0.012], 5, idx["CoralWarmDk"])

    top = Vector(pts[-1])
    # lower scallop shell half (cup), hinge at back (+Y)
    hinge = top + Vector((0.0, 0.16, 0.02))
    seg = 12
    ribs = 7

    def scallop_half(hinge, tilt, upper, mat_out, mat_in):
        # fan of radial ribs from hinge; tilt rotates around X
        rings = []
        radii_s = [0.04, 0.16, 0.30, 0.38]
        for ri, rr in enumerate(radii_s):
            ring = []
            for j in range(seg + 1):
                u = j / seg
                a = math.radians(-80 + 160 * u)  # fan spread in XY from hinge toward -Y
                ribv = math.cos(ribs * math.pi * u * 2 / 2 * 1.0)
                rr2 = rr * (1.0 + (0.06 * math.cos(ribs * 2 * math.pi * u) if ri > 0 else 0.0))
                # local coords: fan in plane, cup curvature
                lx = rr2 * math.sin(a)
                ly = -rr2 * math.cos(a)
                cup = 0.10 * math.sin(math.pi * min(1.0, rr / 0.38)) * (0.6 + 0.4 * math.cos(a))
                lz = cup if upper else -cup * 0.9
                p = Vector((lx, ly, lz))
                p.rotate(Euler((tilt, 0, 0), "XYZ"))
                ring.append(hinge + p)
            rings.append(ring)
        loft(bm, rings, idx[mat_out], close=False, cap_start=False, cap_end=False)
        # thickness: second surface slightly offset
        rings2 = []
        for ri, rr in enumerate(radii_s):
            ring = []
            for j in range(seg + 1):
                u = j / seg
                a = math.radians(-80 + 160 * u)
                rr2 = rr * (1.0 + (0.06 * math.cos(ribs * 2 * math.pi * u) if ri > 0 else 0.0))
                lx = rr2 * math.sin(a)
                ly = -rr2 * math.cos(a)
                cup = 0.10 * math.sin(math.pi * min(1.0, rr / 0.38)) * (0.6 + 0.4 * math.cos(a))
                lz = (cup - 0.035) if upper else (-cup * 0.9 + 0.035)
                p = Vector((lx, ly, lz))
                p.rotate(Euler((tilt, 0, 0), "XYZ"))
                ring.append(hinge + p)
            rings2.append(ring)
        loft(bm, rings2, idx[mat_in], close=False, flip=True)
        # rim edge band connecting outer edge of both surfaces
        edge_a = rings[-1]
        edge_b = rings2[-1]
        loft(bm, [[edge_a[j], edge_b[j]] for j in range(seg + 1)], idx[mat_out], close=False)

    scallop_half(hinge, math.radians(-8), False, "Nacre", "NacreShade")
    scallop_half(hinge, math.radians(-62), True, "CoralLav", "Nacre")

    # glowing pearl-orb core resting in the lower shell
    orb_c = hinge + Vector((0.0, -0.20, 0.07))
    add_ellipsoid(bm, orb_c, (0.13, 0.13, 0.13), mat_idx=idx["GlowCore"], seg=10, rings=6, smooth=True)
    # teal halo ring around orb base
    lathe(bm, [(0.15, orb_c.z - 0.07), (0.18, orb_c.z - 0.05), (0.15, orb_c.z - 0.03)], 12, idx["GlowTeal"],
          cx=orb_c.x, cy=orb_c.y, cap_bottom=False, cap_top=False)

    recalc(bm)
    finalize(bm, obj)
    return obj


# ----------------------------------------------------------------------------- 6. PlazaMedallion
def build_plaza_medallion(mats):
    obj, idx = create_mesh_obj("PlazaMedallion", mats)
    bm = bmesh.new()
    SEG = 36
    R = 5.0
    # bevelled disc: side wall, bevel, top
    lathe(bm, [(R - 0.10, 0.0), (R, 0.08), (R, 0.22), (R - 0.16, 0.32)], SEG, idx["LimeMid"])
    # top surface built as concentric annuli with carved wave rings
    # profile (r, z) from outer to centre, with grooves (lower z) and ridges
    top = [
        (R - 0.16, 0.32),
        (4.70, 0.35),
        (4.55, 0.30),   # groove
        (4.40, 0.35),
        (4.05, 0.35),
        (3.95, 0.37),
        (3.80, 0.37),
        (3.70, 0.30),   # groove (inlay)
        (3.55, 0.37),
        (3.10, 0.35),
        (2.70, 0.37),
        (2.58, 0.30),   # groove
        (2.45, 0.37),
        (2.00, 0.35),
        (1.60, 0.38),
        (1.48, 0.31),   # groove (inlay)
        (1.35, 0.38),
        (0.90, 0.37),
        (0.0, 0.39),
    ]
    groove_rs = {4.55, 2.58}
    inlay_rs = {3.70, 1.48}

    def wave(j, i, r, z, a):
        if r <= 0.01:
            return r
        # carved wave rings: gentle radial scalloping of the outer rings
        amp = 0.05 if r > 2.0 else 0.03
        freq = 16 if r > 3.0 else 12
        return r + amp * math.sin(freq * a)

    def top_mat(i, j):
        r_next = top[i + 1][0]
        r_cur = top[i][0]
        z_next = top[i + 1][1]
        z_cur = top[i][1]
        if (z_next < 0.315 and r_next in inlay_rs) or (z_cur < 0.315 and r_cur in inlay_rs):
            return idx["GlowTeal"]
        if z_next < 0.315 or z_cur < 0.315:
            return idx["LimeShade"]
        if i in (4, 5, 9, 13):
            return idx["LimePale"]
        return idx["LimeLight"] if i % 2 == 0 else idx["LimePale"]

    prof = list(reversed(top))  # centre -> outer? lathe expects; order doesn't matter for faces but normals
    # build from outer to inner to keep consistent; use loft directly
    rings = []
    for i, (r, z) in enumerate(top):
        ring = []
        for j in range(SEG):
            a = 2 * math.pi * j / SEG
            rr = wave(j, i, r, z, a)
            ring.append((rr * math.cos(a), rr * math.sin(a), z))
        rings.append(ring)
    loft(bm, rings, idx["LimeLight"], close=True, cap_start=False, cap_end=False, mat_fn=top_mat, flip=True)

    # radial mosaic spokes: glowing turquoise inlays between rings (8 spokes), slightly raised
    for q in range(8):
        a = q * math.pi / 4 + math.pi / 8
        for (r0, r1) in ((2.72, 3.52), (1.62, 2.42)):
            rm = 0.5 * (r0 + r1)
            cx, cy = rm * math.cos(a), rm * math.sin(a)
            add_box(bm, (cx, cy, 0.372), (r1 - r0, 0.16, 0.025), rot=(0, 0, a), mat_idx=idx["GlowDeep"])
    # centre star mosaic: 8-point nacre/turquoise star in the middle
    star = []
    for k in range(16):
        a = k * math.pi / 8 + math.pi / 2
        rr = 0.78 if k % 2 == 0 else 0.34
        star.append(bm.verts.new(Vector((rr * math.cos(a), rr * math.sin(a), 0.405))))
    f = bm.faces.new(star)
    f.material_index = idx["GlowTeal"]
    star2 = []
    for k in range(16):
        a = k * math.pi / 8 + math.pi / 2 + math.pi / 8
        rr = 0.30 if k % 2 == 0 else 0.14
        star2.append(bm.verts.new(Vector((rr * math.cos(a), rr * math.sin(a), 0.415))))
    f = bm.faces.new(star2)
    f.material_index = idx["Nacre"]

    # rim notches: carved blocks around the bevel for shape contrast
    for q in range(16):
        a = q * 2 * math.pi / 16
        add_box(bm, ((R - 0.02) * math.cos(a), (R - 0.02) * math.sin(a), 0.15), (0.10, 0.34, 0.16), rot=(0, 0, a),
                mat_idx=idx["LimeShade"])

    recalc(bm)
    finalize(bm, obj)
    return obj


# ----------------------------------------------------------------------------- previews
def _look_at(cam, target):
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_underwater_studio():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 860
    scene.render.film_transparent = False
    scene.eevee.taa_render_samples = 32
    try:
        scene.eevee.use_bloom = True
    except Exception:
        pass
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("UnderwaterStudio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (srgb_to_linear(0.045), srgb_to_linear(0.20), srgb_to_linear(0.25), 1.0)
    bg.inputs["Strength"].default_value = 1.0

    lights = []
    sun_data = bpy.data.lights.new("KeySun", type="SUN")
    sun_data.energy = 2.6
    sun_data.color = (0.80, 0.95, 1.0)
    sun_data.angle = math.radians(12)
    sun = bpy.data.objects.new("KeySun", sun_data)
    sun.rotation_euler = Euler((math.radians(28), math.radians(8), math.radians(30)), "XYZ")
    bpy.context.collection.objects.link(sun)
    lights.append(sun)

    fill_data = bpy.data.lights.new("FillSun", type="SUN")
    fill_data.energy = 0.9
    fill_data.color = (0.55, 0.80, 0.95)
    fill = bpy.data.objects.new("FillSun", fill_data)
    fill.rotation_euler = Euler((math.radians(60), 0.0, math.radians(-140)), "XYZ")
    bpy.context.collection.objects.link(fill)
    lights.append(fill)

    rim_data = bpy.data.lights.new("RimSun", type="SUN")
    rim_data.energy = 1.2
    rim_data.color = (0.45, 0.95, 0.95)
    rim = bpy.data.objects.new("RimSun", rim_data)
    rim.rotation_euler = Euler((math.radians(115), 0.0, math.radians(200)), "XYZ")
    bpy.context.collection.objects.link(rim)
    lights.append(rim)
    return lights


def add_studio_floor(size=80.0):
    mesh = bpy.data.meshes.new("StudioFloor")
    bm = bmesh.new()
    s = size
    vs = [bm.verts.new(v) for v in ((-s, -s, -0.01), (s, -s, -0.01), (s, s, -0.01), (-s, s, -0.01))]
    bm.faces.new(vs)
    bm.to_mesh(mesh)
    bm.free()
    mat = bpy.data.materials.new("StudioFloor")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (srgb_to_linear(0.06), srgb_to_linear(0.24), srgb_to_linear(0.29), 1.0)
    bsdf.inputs["Roughness"].default_value = 0.95
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("StudioFloor", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def render_view(out_path, cam_pos, target, lens=45, res=(1400, 860)):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = res
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("Cam", cam_data)
    cam.location = Vector(cam_pos)
    _look_at(cam, target)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def show_only(objs, visible):
    for o in objs:
        vis = o in visible
        o.hide_render = not vis
        o.hide_viewport = not vis


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="src/assets/models/coralhaven_kit.glb")
    parser.add_argument("--preview-dir", default="")
    args = parser.parse_args(argv)

    clear_scene()
    mats = make_materials()

    arch = build_coral_arch(mats)
    pillar = build_reef_pillar(mats)
    alcove = build_shell_alcove(mats)
    bench = build_craft_bench(mats)
    lantern = build_shell_lantern(mats)
    plaza = build_plaza_medallion(mats)
    pieces = [arch, pillar, alcove, bench, lantern, plaza]

    for o in pieces:
        o.location = (0.0, 0.0, 0.0)
        o.hide_viewport = False
        o.hide_render = False
        o.select_set(True)
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        dims = (max(v.x for v in bb) - min(v.x for v in bb),
                max(v.y for v in bb) - min(v.y for v in bb),
                max(v.z for v in bb) - min(v.z for v in bb))
        print(f"PIECE {o.name}: tris={tri_count(o)} verts={len(o.data.vertices)} "
              f"dims=({dims[0]:.2f}, {dims[1]:.2f}, {dims[2]:.2f}) zmin={min(v.z for v in bb):.3f}")

    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_copyright="Octoventure",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")

    if args.preview_dir:
        setup_underwater_studio()
        add_studio_floor()
        pd = args.preview_dir

        # 1) overview: all six pieces side-by-side at true relative scale
        show_only(pieces, pieces)
        layout = {
            plaza: (-12.5, 6.5, 0.0),
            arch: (0.5, 5.5, 0.0),
            pillar: (10.0, 5.5, 0.0),
            alcove: (-9.0, -8.8, 0.0),
            bench: (-1.0, -7.0, 0.0),
            lantern: (4.5, -7.0, 0.0),
        }
        for o, loc in layout.items():
            o.location = loc
        render_view(os.path.join(pd, "preview-kit-overview.png"), (1.0, -38.0, 17.0), (-0.5, -0.5, 2.6), lens=38,
                    res=(1600, 900))

        # 2) hero: plaza + arch + pillars + lanterns assembled
        copies = []
        def dup(o, loc, rot_z=0.0):
            c = o.copy()
            c.data = o.data
            c.location = loc
            c.rotation_euler = (0.0, 0.0, rot_z)
            bpy.context.collection.objects.link(c)
            copies.append(c)
            return c

        plaza.location = (0.0, 0.0, 0.0)
        arch.location = (0.0, 6.6, 0.0)
        pillar.location = (-7.4, 2.6, 0.0)
        lantern.location = (-4.6, -3.6, 0.0)
        p2 = dup(pillar, (7.4, 2.6, 0.0))
        l2 = dup(lantern, (4.6, -3.6, 0.0))
        l3 = dup(lantern, (-6.2, -0.8, 0.0))
        l4 = dup(lantern, (6.2, -0.8, 0.0))
        hero = [plaza, arch, pillar, lantern, p2, l2, l3, l4]
        show_only(pieces + copies, hero)
        render_view(os.path.join(pd, "preview-arch-pillar-plaza.png"), (7.0, -19.5, 5.6), (0.0, 1.2, 2.6), lens=36)

        # 3) alcove + bench + lantern
        for c in copies:
            bpy.data.objects.remove(c, do_unlink=True)
        copies.clear()
        alcove.location = (-2.2, 0.4, 0.0)
        alcove.rotation_euler = (0.0, 0.0, math.radians(-18))
        bench.location = (2.6, -0.8, 0.0)
        bench.rotation_euler = (0.0, 0.0, math.radians(12))
        lantern.location = (5.3, 0.9, 0.0)
        show_only(pieces, [alcove, bench, lantern])
        render_view(os.path.join(pd, "preview-alcove-bench.png"), (1.2, -14.5, 5.6), (0.9, 0.0, 1.8), lens=42)


if __name__ == "__main__":
    main()
