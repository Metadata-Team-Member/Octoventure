#!/usr/bin/env python3
"""
White Ewok + Cosy Mountain Cave + Walkable Gem Tunnel + 20-Pearl Chest
Generates src/assets/models/ewok_cave.glb in Octoventure's clean toon style.

Usage:
  blender --background --python tools/blender/ewok_cave.py -- \
    --out src/assets/models/ewok_cave.glb [--preview-dir /tmp/ewok_preview]
"""

import argparse
import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

# ---- Palette (sRGB hex, matching JS EWOK_CAVE_PALETTE) ----
PALETTE = {
    # White Ewok
    "FurWhite":      (0xf5f1e8, 0.85, 0.0),
    "FurCream":      (0xe8dfd0, 0.88, 0.0),
    "EarInner":      (0xd4b29c, 0.82, 0.0),
    "PawTan":        (0xc8b49e, 0.80, 0.0),
    "ClothTan":      (0xc49a6c, 0.90, 0.0),
    "ClothBrown":    (0xa67c52, 0.92, 0.0),
    "StitchDark":    (0x5a3d24, 0.92, 0.0),
    "EyeDark":       (0x1b1410, 0.15, 0.0),
    "EyeShine":      (0xffffff, 0.10, 0.8),
    "NoseDark":      (0x2b211c, 0.30, 0.0),
    "SmileDark":     (0x3a261c, 0.60, 0.0),
    "FangWhite":     (0xfffdf9, 0.25, 0.0),

    # Cave & Portal
    "RockMid":       (0x7c7672, 0.95, 0.0),
    "RockDark":      (0x595452, 0.95, 0.0),
    "RockLight":     (0x9a938b, 0.92, 0.0),
    "MossGreen":     (0x6c9a45, 0.90, 0.0),
    "MossLight":     (0x8cb858, 0.88, 0.0),
    "WoodMid":       (0x8c5e3c, 0.88, 0.0),
    "WoodDark":      (0x5e3c24, 0.90, 0.0),
    "WoodLight":     (0xb58458, 0.85, 0.0),
    "RopeTan":       (0xd4b07a, 0.92, 0.0),
    "BuntingCream":  (0xf0dfc0, 0.88, 0.0),
    "BuntingOchre":  (0xe0a248, 0.88, 0.0),
    "BuntingTerra":  (0xc76b48, 0.88, 0.0),
    "BuntingSage":   (0x7a9e66, 0.88, 0.0),
    "LanternGlow":   (0xffe28a, 0.30, 1.4),
    "CaveWall":      (0x4f494e, 0.95, 0.0),
    "CaveWallWarm":  (0x635852, 0.94, 0.0),
    "FloorStone":    (0x706c68, 0.92, 0.0),
    "PlinthStone":   (0x8b8680, 0.90, 0.0),
    "GoldBand":      (0xf2c14e, 0.35, 0.15),
    "PearlWhite":    (0xfaf7ff, 0.20, 0.7),

    # Coloured Wall Gems
    "GemRuby":       (0xe63956, 0.22, 0.75),
    "GemAmethyst":   (0xa65ce6, 0.22, 0.75),
    "GemEmerald":    (0x2ecc71, 0.22, 0.75),
    "GemSapphire":   (0x3498f5, 0.22, 0.75),
    "GemCitrine":    (0xf7c948, 0.22, 0.75),
    "GemTurquoise":  (0x26e0d0, 0.22, 0.75),
}


def srgb_to_linear(hex_val):
    r = ((hex_val >> 16) & 0xff) / 255.0
    g = ((hex_val >> 8) & 0xff) / 255.0
    b = (hex_val & 0xff) / 255.0
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_materials():
    mats = {}
    for name, (hex_val, rough, emit) in PALETTE.items():
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        col = srgb_to_linear(hex_val)
        bsdf.inputs["Base Color"].default_value = col
        bsdf.inputs["Roughness"].default_value = rough
        if emit > 0.0:
            bsdf.inputs["Emission Color"].default_value = col
            bsdf.inputs["Emission Strength"].default_value = emit
        mats[name] = m
    return mats


def new_mesh_obj(name, mats):
    me = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    mat_idx = {}
    for i, (k, m) in enumerate(mats.items()):
        obj.data.materials.append(m)
        mat_idx[k] = i
    bm = bmesh.new()
    return obj, bm, mat_idx


def finish_mesh(obj, bm, origin=(0, 0, 0)):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.location = origin
    return obj


def _xform(center, rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(Vector(center))
    m @= Euler(rot, "XYZ").to_matrix().to_4x4()
    m @= Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    return m


def _apply_faces(verts, mat_i, smooth=True):
    vset = set(verts)
    for f in {f for v in verts for f in v.link_faces}:
        if all(v in vset for v in f.verts):
            f.material_index = mat_i
            f.smooth = smooth


def add_ellipsoid(bm, center, radii, mat_i, rot=(0, 0, 0), seg=14, rings=9, smooth=True):
    res = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.transform(bm, matrix=_xform(center, rot, radii), verts=res["verts"])
    _apply_faces(res["verts"], mat_i, smooth)
    return res["verts"]


def add_box(bm, center, size, mat_i, rot=(0, 0, 0), smooth=False):
    res = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=_xform(center, rot, size), verts=res["verts"])
    _apply_faces(res["verts"], mat_i, smooth)
    return res["verts"]


def add_cone(bm, center, r1, r2, depth, mat_i, rot=(0, 0, 0), seg=10, smooth=True):
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=seg,
        radius1=r1, radius2=r2, depth=depth
    )
    bmesh.ops.transform(bm, matrix=_xform(center, rot), verts=res["verts"])
    _apply_faces(res["verts"], mat_i, smooth)
    return res["verts"]


def add_torus(bm, center, major, minor, mat_i, rot=(0, 0, 0), maj_seg=18, min_seg=7, scale=(1, 1, 1)):
    rings = []
    for i in range(maj_seg):
        a = (i / maj_seg) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(min_seg):
            b = (j / min_seg) * math.tau
            r = major + minor * math.cos(b)
            v = bm.verts.new((r * ca, r * sa, minor * math.sin(b)))
            ring.append(v)
        rings.append(ring)
    verts = [v for r in rings for v in r]
    for i in range(maj_seg):
        r0 = rings[i]
        r1 = rings[(i + 1) % maj_seg]
        for j in range(min_seg):
            j1 = (j + 1) % min_seg
            f = bm.faces.new((r0[j], r1[j], r1[j1], r0[j1]))
            f.material_index = mat_i
            f.smooth = True
    bmesh.ops.transform(bm, matrix=_xform(center, rot, scale), verts=verts)
    return verts


def add_tube(bm, pts, radii, mat_i, seg=8, smooth=True, cap=True, up_hint=None):
    if isinstance(radii, (int, float)):
        radii = [radii] * len(pts)
    vecs = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(vecs):
        if i == 0:
            t = (vecs[1] - vecs[0]).normalized()
        elif i == len(vecs) - 1:
            t = (vecs[-1] - vecs[-2]).normalized()
        else:
            t = (vecs[i + 1] - vecs[i - 1]).normalized()
        up = Vector(up_hint) if up_hint is not None else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)))
        u = t.cross(up).normalized()
        v = t.cross(u).normalized()
        r = radii[i]
        ring = []
        for k in range(seg):
            a = (k / seg) * math.tau
            pt = p + (u * math.cos(a) + v * math.sin(a)) * r
            ring.append(bm.verts.new(pt))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(seg):
            k1 = (k + 1) % seg
            f = bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
            f.material_index = mat_i
            f.smooth = smooth
    if cap and len(rings) >= 2:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f0.material_index = mat_i
        f0.smooth = False
        f1 = bm.faces.new(rings[-1])
        f1.material_index = mat_i
        f1.smooth = False


# ============================================================================
#  1. WHITE EWOK (separate named animated parts, facing -Y in Blender -> +Z in Three.js)
# ============================================================================

def build_ewok(mats):
    objs = []

    # ---- ewok_body (pivot at (0, 0, 0.44)) ----
    obj, bm, M = new_mesh_obj("ewok_body", mats)
    # Plump pear-shaped furry torso
    add_ellipsoid(bm, (0.0, 0.0, 0.02), (0.31, 0.27, 0.34), M["FurWhite"], seg=16, rings=10)
    # Soft lower belly fluff
    add_ellipsoid(bm, (0.0, -0.06, -0.06), (0.25, 0.22, 0.24), M["FurWhite"], seg=14, rings=8)
    # Cute little fluffy bear tail in back
    add_ellipsoid(bm, (0.0, 0.26, -0.10), (0.09, 0.09, 0.09), M["FurWhite"], seg=10, rings=7)
    # Fur chest tufts
    for dx in (-0.12, 0.0, 0.12):
        add_ellipsoid(bm, (dx, -0.23, -0.05), (0.065, 0.04, 0.075), M["FurCream"], rot=(0.2, 0, dx * 0.8), seg=8, rings=6)

    # Jagged-hemmed warm cloth shawl around shoulders/neck
    # Main draped cape cone
    n_shawl = 20
    top_r, bot_r = 0.22, 0.38
    z_top, z_bot = 0.34, 0.05
    ring_top, ring_mid, ring_bot = [], [], []
    for i in range(n_shawl):
        a = (i / n_shawl) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        # Front (-Y, sa < 0) hangs slightly lower like a kerchief point
        front_drop = max(0.0, -sa) * 0.11
        jag = (0.045 if i % 2 == 0 else -0.025)
        rt = top_r * (1.0 + 0.05 * math.cos(2 * a))
        rm = (top_r + bot_r) * 0.52
        rb = bot_r * (1.0 + 0.06 * max(0.0, -sa))
        ring_top.append(bm.verts.new((rt * ca, rt * sa, z_top)))
        ring_mid.append(bm.verts.new((rm * ca, rm * sa * 0.94, (z_top + z_bot) * 0.5 - front_drop * 0.4)))
        ring_bot.append(bm.verts.new((rb * ca, rb * sa * 0.92, z_bot - front_drop + jag)))
    for i in range(n_shawl):
        i1 = (i + 1) % n_shawl
        for rA, rB, m_key in ((ring_top, ring_mid, "ClothTan"), (ring_mid, ring_bot, "ClothBrown")):
            f = bm.faces.new((rA[i], rA[i1], rB[i1], rB[i]))
            f.material_index = M[m_key]
            f.smooth = True
    # Shawl thickness (solidify-like inner collar ring)
    add_torus(bm, (0.0, 0.0, 0.33), 0.23, 0.055, M["ClothBrown"], maj_seg=18, min_seg=7, scale=(1.05, 0.96, 0.85))
    # Two cute stitch bars on the front-left of the shawl (just like the reference)
    for sz in (0.14, 0.21):
        add_box(bm, (-0.11, -0.31, sz), (0.065, 0.022, 0.018), M["StitchDark"], rot=(0.15, 0.2, 0.25))
    objs.append(finish_mesh(obj, bm, origin=(0.0, 0.0, 0.44)))

    # ---- ewok_head (pivot at neck (0, 0, 0.80)) ----
    obj, bm, M = new_mesh_obj("ewok_head", mats)
    # Fluffy round white head
    add_ellipsoid(bm, (0.0, -0.02, 0.16), (0.31, 0.29, 0.27), M["FurWhite"], seg=18, rings=12)
    # Cheek fluff tufts (3 layered tufts per side)
    for s in (-1, 1):
        add_ellipsoid(bm, (s * 0.27, -0.10, 0.10), (0.11, 0.09, 0.095), M["FurWhite"], rot=(0, s * 0.2, s * 0.3), seg=10, rings=7)
        add_ellipsoid(bm, (s * 0.29, -0.06, 0.16), (0.09, 0.08, 0.075), M["FurWhite"], rot=(0, s * -0.15, s * 0.2), seg=10, rings=7)
        add_ellipsoid(bm, (s * 0.22, -0.15, 0.04), (0.095, 0.08, 0.075), M["FurCream"], seg=10, rings=7)
    # Forehead fur tufts (3 cute curved tufts peeking under hood)
    add_ellipsoid(bm, (-0.06, -0.25, 0.33), (0.065, 0.055, 0.085), M["FurWhite"], rot=(0.35, 0.35, 0.2), seg=8, rings=6)
    add_ellipsoid(bm, (0.01, -0.27, 0.35), (0.06, 0.05, 0.09), M["FurWhite"], rot=(0.45, -0.15, 0.0), seg=8, rings=6)
    add_ellipsoid(bm, (0.08, -0.24, 0.33), (0.055, 0.05, 0.075), M["FurCream"], rot=(0.35, -0.4, -0.2), seg=8, rings=6)

    # Round fluffy bear ears poking out of hood cutouts
    for s in (-1, 1):
        add_ellipsoid(bm, (s * 0.26, 0.01, 0.39), (0.12, 0.085, 0.12), M["FurWhite"], rot=(0.1, s * -0.25, s * -0.2), seg=12, rings=8)
        add_ellipsoid(bm, (s * 0.26, -0.04, 0.39), (0.072, 0.045, 0.072), M["EarInner"], rot=(0.1, s * -0.25, s * -0.2), seg=10, rings=7)

    # Warm stitched tan/brown cloth hood framing the face (open at front -Y)
    # Build a sculpted shell over the back/top/sides of the head
    u_seg, v_seg = 22, 12
    hood_grid = []
    for iv in range(v_seg + 1):
        # phi from back (+Y) around to front rim (-Y)
        v_t = iv / v_seg
        # latitude from bottom neck (-0.35 rad) to top crown (+1.48 rad)
        lat = -0.35 + v_t * 1.83
        cl, sl = math.cos(lat), math.sin(lat)
        row = []
        for iu in range(u_seg + 1):
            u_t = iu / u_seg
            # azimuth from -122 deg (front-left) around back (+Y = 0) to +122 deg (front-right)
            az = (-1.0 + 2.0 * u_t) * (math.pi * 0.78)
            # Slightly widen the hood rim around the cheeks
            rim = 1.0 + 0.07 * (abs(2.0 * u_t - 1.0) ** 2)
            rx = 0.345 * rim
            ry = 0.335
            rz = 0.32
            x = rx * cl * math.sin(az)
            y = ry * cl * math.cos(az) + 0.015
            z = 0.165 + rz * sl
            row.append(bm.verts.new((x, y, z)))
        hood_grid.append(row)
    for iv in range(v_seg):
        for iu in range(u_seg):
            f = bm.faces.new((
                hood_grid[iv][iu], hood_grid[iv][iu + 1],
                hood_grid[iv + 1][iu + 1], hood_grid[iv + 1][iu]
            ))
            # Slightly darker brown on the sides/rim, warmer tan on top crown
            f.material_index = M["ClothTan"] if iv > v_seg * 0.55 else M["ClothBrown"]
            f.smooth = True

    # Thick rolled hood brim framing the face (U-shaped arch around -Y face opening)
    brim_pts = []
    for k in range(17):
        t = k / 16.0
        ang = -0.38 + t * (math.pi + 0.76)  # right cheek -> over top -> left cheek
        bx = 0.345 * math.cos(ang)
        bz = 0.165 + 0.315 * math.sin(ang)
        by = -0.175 - 0.035 * math.sin(t * math.pi)
        brim_pts.append((bx, by, bz))
    add_tube(bm, brim_pts, 0.052, M["ClothTan"], seg=9, smooth=True, cap=True, up_hint=(0, 1, 0))

    # Dark-brown stitch bars along the two top hood seams (matching reference image!)
    for s in (-1, 1):
        for k in range(4):
            t = k / 3.0
            sx = s * (0.12 + 0.04 * (1 - t))
            sy = -0.19 + t * 0.24
            sz = 0.42 + 0.055 * math.sin(t * math.pi * 0.85)
            add_box(bm, (sx, sy, sz), (0.06, 0.018, 0.018), M["StitchDark"], rot=(0.3 * t, s * -0.25, s * 0.15))

    # Big glossy dark eyes with dual white catchlights
    for s in (-1, 1):
        ex, ey, ez = s * 0.135, -0.255, 0.175
        add_ellipsoid(bm, (ex, ey, ez), (0.062, 0.052, 0.066), M["EyeDark"], seg=14, rings=10)
        # Main bright white catchlight
        add_ellipsoid(bm, (ex - 0.020, ey - 0.042, ez + 0.022), (0.022, 0.014, 0.022), M["EyeShine"], seg=8, rings=6)
        # Tiny secondary catchlight
        add_ellipsoid(bm, (ex + 0.020, ey - 0.044, ez - 0.018), (0.010, 0.008, 0.010), M["EyeShine"], seg=6, rings=5)

    # Cute dark button nose
    add_ellipsoid(bm, (0.0, -0.30, 0.135), (0.052, 0.036, 0.034), M["NoseDark"], seg=12, rings=8)
    # Happy curved W-smile
    for s in (-1, 1):
        smile_pts = [
            (0.0, -0.298, 0.112),
            (0.0, -0.300, 0.088),
            (s * 0.042, -0.295, 0.078),
            (s * 0.088, -0.280, 0.095),
        ]
        add_tube(bm, smile_pts, 0.009, M["SmileDark"], seg=6, smooth=True, cap=True)
        # Tiny cute fang tip peeking below the smile!
        add_cone(bm, (s * 0.060, -0.288, 0.070), 0.013, 0.002, 0.026, M["FangWhite"], rot=(math.pi, 0, 0), seg=6, smooth=False)

    objs.append(finish_mesh(obj, bm, origin=(0.0, 0.0, 0.80)))

    # ---- ewok_arm_l & ewok_arm_r (pivots at shoulders (±0.23, -0.02, 0.60)) ----
    for side, s in (("l", 1), ("r", -1)):
        obj, bm, M = new_mesh_obj(f"ewok_arm_{side}", mats)
        # Shoulder ball tucked cleanly into torso so waving never creates a gap
        add_ellipsoid(bm, (0.0, 0.0, 0.0), (0.105, 0.095, 0.105), M["FurWhite"], seg=10, rings=7)
        # Arm extends downward & slightly outward from shoulder (0, 0, 0)
        add_ellipsoid(bm, (s * 0.11, -0.02, -0.09), (0.105, 0.092, 0.155), M["FurWhite"], rot=(0.12, s * 0.65, 0), seg=12, rings=8)
        # Tan paw pad at end
        add_ellipsoid(bm, (s * 0.20, -0.04, -0.18), (0.072, 0.062, 0.068), M["PawTan"], rot=(0.12, s * 0.65, 0), seg=10, rings=7)
        # 3 cute little finger nubs
        for k in (-1, 0, 1):
            add_ellipsoid(bm, (s * 0.24 + k * 0.010, -0.065 + k * 0.022, -0.225 + abs(k) * 0.01), (0.023, 0.021, 0.024), M["PawTan"], seg=6, rings=5)
        objs.append(finish_mesh(obj, bm, origin=(s * 0.23, -0.02, 0.60)))

    # ---- ewok_leg_l & ewok_leg_r (pivots at hips (±0.135, 0.0, 0.28)) ----
    for side, s in (("l", 1), ("r", -1)):
        obj, bm, M = new_mesh_obj(f"ewok_leg_{side}", mats)
        # Stubby fluffy leg down to z = -0.28 (world z = 0)
        add_ellipsoid(bm, (0.0, 0.0, -0.13), (0.115, 0.11, 0.16), M["FurWhite"], seg=12, rings=8)
        # Soft tan foot/paw resting flat at z = -0.28
        add_ellipsoid(bm, (0.0, -0.035, -0.245), (0.095, 0.115, 0.055), M["PawTan"], seg=10, rings=7)
        for k in (-1, 0, 1):
            add_ellipsoid(bm, (k * 0.040, -0.125, -0.255), (0.026, 0.028, 0.026), M["PawTan"], seg=6, rings=5)
        objs.append(finish_mesh(obj, bm, origin=(s * 0.135, 0.0, 0.28)))

    return objs


# ============================================================================
#  2. COSY MOUNTAIN CAVE PORTAL + WALKABLE GEM TUNNEL + PEARL CHEST
#     Entrance at Y = 0 facing -Y (Three.js +Z); tunnel extends to Y = 15.6 (Three.js -Z)
# ============================================================================

def build_cave_portal(mats):
    obj, bm, M = new_mesh_obj("cave_portal", mats)
    rng = random.Random(42)

    # ---- Outer mossy rocky hillside shell covering the tunnel (y = -0.6 to 16.5) ----
    # Arch mound with deep buried skirt (z down to -2.6) so it seats into sloped mountains with zero gaps
    n_y = 11
    n_a = 14
    outer_rings = []
    for iy in range(n_y):
        t = iy / (n_y - 1)
        y = -0.4 + t * 17.2
        # Slightly wider at the front flanking boulders and tapering cleanly at the back into the mountain
        w_scale = 1.08 - 0.16 * (t ** 1.5)
        h_scale = 1.05 + 0.12 * math.sin(t * math.pi)
        ring = []
        for ia in range(n_a):
            u = ia / (n_a - 1)  # 0 = left buried skirt, 0.5 = crown, 1 = right buried skirt
            if u < 0.12:
                # Deep buried left skirt
                x = -4.6 * w_scale
                z = -2.6 + (u / 0.12) * 2.6
            elif u > 0.88:
                # Deep buried right skirt
                x = 4.6 * w_scale
                z = (1.0 - u) / 0.12 * 2.6 - 2.6
            else:
                ang = ((u - 0.12) / 0.76) * math.pi  # 0 (left) -> pi (right)
                wob = 0.22 * math.sin(iy * 1.7 + ia * 1.3) + 0.12 * math.cos(iy * 2.3 - ia * 0.9)
                x = -math.cos(ang) * (4.4 * w_scale + wob)
                z = math.sin(ang) * (4.1 * h_scale + wob * 0.7)
            ring.append(bm.verts.new((x, y, z)))
        outer_rings.append(ring)

    for iy in range(n_y - 1):
        r0, r1 = outer_rings[iy], outer_rings[iy + 1]
        for ia in range(n_a - 1):
            f = bm.faces.new((r0[ia], r0[ia + 1], r1[ia + 1], r1[ia]))
            # Mossy green on the upper mound, rocky grey on lower flanks
            u_mid = (ia + 0.5) / (n_a - 1)
            if 0.30 < u_mid < 0.70:
                f.material_index = M["MossLight"] if (iy + ia) % 3 == 0 else M["MossGreen"]
            else:
                f.material_index = M["RockDark"] if (iy + ia) % 2 == 0 else M["RockMid"]
            f.smooth = False

    # Back cap closing the rear of the outer mound
    back_c = bm.verts.new((0.0, 17.4, 1.2))
    br = outer_rings[-1]
    for ia in range(n_a - 1):
        f = bm.faces.new((br[ia], br[ia + 1], back_c))
        f.material_index = M["RockDark"]
        f.smooth = False

    # ---- Sculpted mossy flanking boulders & rocky entrance arch ----
    arch_boulders = [
        # Left flank boulders (seated behind the timber frame, buried deep)
        (-3.25, 0.30, 0.30, (1.35, 1.10, 1.65), "RockMid"),
        (-4.05, 0.45, -0.35, (1.40, 1.20, 1.85), "RockDark"),
        (-3.00, 0.35, 2.15, (1.15, 0.95, 1.15), "RockLight"),
        (-3.55, 0.55, 1.55, (1.10, 1.05, 1.05), "MossGreen"),
        # Right flank boulders (seated behind the timber frame, buried deep)
        (3.25, 0.30, 0.30, (1.35, 1.10, 1.65), "RockMid"),
        (4.05, 0.45, -0.35, (1.40, 1.20, 1.85), "RockDark"),
        (3.00, 0.35, 2.15, (1.15, 0.95, 1.15), "RockLight"),
        (3.55, 0.55, 1.55, (1.10, 1.05, 1.05), "MossGreen"),
        # Top arch keystone boulders + moss caps
        (-1.45, 0.35, 3.45, (1.25, 1.00, 0.90), "RockMid"),
        (0.05, 0.25, 3.72, (1.45, 1.05, 0.92), "RockLight"),
        (1.50, 0.35, 3.40, (1.25, 1.00, 0.88), "RockMid"),
        (-0.85, 0.55, 4.00, (1.50, 1.20, 0.65), "MossGreen"),
        (0.95, 0.55, 3.95, (1.55, 1.20, 0.65), "MossLight"),
    ]
    for (bx, by, bz, rad, mkey) in arch_boulders:
        rot = (rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), rng.uniform(-0.4, 0.4))
        add_ellipsoid(bm, (bx, by, bz), rad, M[mkey], rot=rot, seg=9, rings=6, smooth=False)

    # ---- Rough-hewn timber posts & lintel beam with rope lashings ----
    # Left & right vertical timber posts (buried 0.8 m below ground so never float)
    for s in (-1, 1):
        add_cone(bm, (s * 1.86, -0.80, 1.18), 0.25, 0.22, 3.96, M["WoodMid"], rot=(0.02, s * -0.02, 0), seg=9, smooth=False)
        # Timber knot nubs
        add_ellipsoid(bm, (s * 2.02, -0.92, 1.35), (0.06, 0.05, 0.07), M["WoodDark"], seg=6, rings=5, smooth=False)
        add_ellipsoid(bm, (s * 1.70, -0.90, 2.05), (0.05, 0.05, 0.06), M["WoodDark"], seg=6, rings=5, smooth=False)
    # Chunky horizontal lintel log across top
    add_cone(bm, (0.0, -0.84, 2.82), 0.25, 0.24, 5.15, M["WoodMid"], rot=(0, math.pi / 2, 0.015), seg=9, smooth=False)
    # Little mossy patch on the lintel
    add_ellipsoid(bm, (-0.55, -0.84, 3.04), (0.52, 0.17, 0.09), M["MossLight"], seg=8, rings=5, smooth=True)

    # Criss-cross rope lashing rings at both top corners
    for s in (-1, 1):
        cx, cy, cz = s * 1.86, -0.82, 2.82
        add_torus(bm, (cx, cy, cz - 0.14), 0.25, 0.048, M["RopeTan"], rot=(0, 0, 0), maj_seg=14, min_seg=6)
        add_torus(bm, (cx, cy, cz - 0.24), 0.25, 0.045, M["RopeTan"], rot=(0, 0, 0), maj_seg=14, min_seg=6)
        add_torus(bm, (cx, cy, cz), 0.29, 0.048, M["RopeTan"], rot=(0.0, math.pi / 4, 0.25), maj_seg=14, min_seg=6)
        add_torus(bm, (cx, cy, cz), 0.29, 0.048, M["RopeTan"], rot=(0.0, -math.pi / 4, -0.25), maj_seg=14, min_seg=6)

    # ---- Triangular cloth bunting flags strung across the lintel ----
    bunting_pts = []
    for k in range(11):
        t = k / 10.0
        bx = -1.65 + t * 3.30
        bz = 2.66 - 0.22 * math.sin(t * math.pi)
        bunting_pts.append((bx, -1.02, bz + 0.04))
    add_tube(bm, bunting_pts, 0.020, M["RopeTan"], seg=6, smooth=True)
    flag_mats = ["BuntingCream", "BuntingTerra", "BuntingOchre", "BuntingCream", "BuntingSage"]
    for i, mkey in enumerate(flag_mats):
        t0 = 0.08 + i * 0.175
        t1 = t0 + 0.14
        tm = (t0 + t1) * 0.5
        x0, x1, xm = -1.65 + t0 * 3.30, -1.65 + t1 * 3.30, -1.65 + tm * 3.30
        z0 = 2.66 - 0.22 * math.sin(t0 * math.pi)
        z1 = 2.66 - 0.22 * math.sin(t1 * math.pi)
        zm = (z0 + z1) * 0.5 - 0.42
        # Double-sided thin flag prism
        v0 = bm.verts.new((x0, -1.03, z0 + 0.04))
        v1 = bm.verts.new((x1, -1.03, z1 + 0.04))
        v2 = bm.verts.new((xm, -1.05, zm + 0.04))
        v3 = bm.verts.new((x0, -0.99, z0 + 0.04))
        v4 = bm.verts.new((x1, -0.99, z1 + 0.04))
        v5 = bm.verts.new((xm, -1.01, zm + 0.04))
        for verts in ((v0, v1, v2), (v4, v3, v5), (v0, v2, v5, v3), (v1, v4, v5, v2)):
            f = bm.faces.new(verts)
            f.material_index = M[mkey]
            f.smooth = False

    # ---- Two warm glowing hanging paper lanterns flanking the opening ----
    for s in (-1, 1):
        lx, ly, lz = s * 2.32, -0.94, 2.22
        # Hanging cord from lintel end
        add_tube(bm, [(lx, ly + 0.06, 2.75), (lx, ly, lz + 0.22)], 0.018, M["RopeTan"], seg=6)
        # Top & bottom dark caps
        add_cone(bm, (lx, ly, lz + 0.19), 0.13, 0.08, 0.07, M["WoodDark"], seg=10, smooth=False)
        add_cone(bm, (lx, ly, lz - 0.19), 0.08, 0.12, 0.06, M["WoodDark"], seg=10, smooth=False)
        # Warm glowing paper lantern globe
        add_ellipsoid(bm, (lx, ly, lz), (0.19, 0.19, 0.20), M["LanternGlow"], seg=12, rings=8, smooth=True)
        # Side festoon bulb further out
        bx2, by2, bz2 = s * 3.25, -0.80, 2.05
        add_tube(bm, [(lx, ly, 2.70), (s * 2.78, -0.88, 2.38), (bx2, by2, bz2 + 0.12)], 0.016, M["RopeTan"], seg=5)
        add_ellipsoid(bm, (bx2, by2, bz2), (0.11, 0.11, 0.12), M["LanternGlow"], seg=10, rings=7, smooth=True)

    # ---- Wooden signpost with cute bear-face icon (left of entrance) ----
    sx, sy = -2.48, -1.45
    # Post buried deep
    add_box(bm, (sx, sy, 0.35), (0.15, 0.15, 1.95), M["WoodDark"], rot=(0, 0, 0.15))
    # Sign plank board facing -Y (slightly angled toward approaching player)
    srot = (0, 0, 0.18)
    add_box(bm, (sx, sy - 0.06, 1.05), (0.92, 0.10, 0.68), M["WoodLight"], rot=srot)
    # Cute raised bear-face icon on front of board (computed in board's rotated local frame)
    ca, sa = math.cos(0.18), math.sin(0.18)
    def sign_pt(lx, ly, lz):
        return (sx + lx * ca - ly * sa, sy - 0.06 + lx * sa + ly * ca, 1.05 + lz)
    add_ellipsoid(bm, sign_pt(0.0, -0.065, -0.03), (0.24, 0.035, 0.20), M["BuntingCream"], rot=srot, seg=12, rings=7)
    for es in (-1, 1):
        add_ellipsoid(bm, sign_pt(es * 0.19, -0.065, 0.14), (0.085, 0.032, 0.085), M["BuntingCream"], rot=srot, seg=10, rings=6)
        add_ellipsoid(bm, sign_pt(es * 0.088, -0.095, 0.00), (0.034, 0.022, 0.036), M["StitchDark"], rot=srot, seg=8, rings=5)
    add_ellipsoid(bm, sign_pt(0.0, -0.098, -0.06), (0.044, 0.024, 0.028), M["StitchDark"], rot=srot, seg=8, rings=5)

    # ---- Stacked firewood pile beside left post ----
    fx, fy = -1.78, -1.20
    logs = [
        (0.0, 0.0, 0.11), (0.23, 0.02, 0.11), (0.45, -0.02, 0.11),
        (0.11, 0.01, 0.30), (0.34, -0.01, 0.30),
        (0.22, 0.0, 0.48),
    ]
    for lx, ly, lz in logs:
        add_cone(bm, (fx + lx, fy + ly, lz), 0.11, 0.105, 0.62, M["WoodMid"], rot=(math.pi / 2, 0, 0.12), seg=8, smooth=False)

    # ---- Cosy wooden bench with draped cloth on right side ----
    bx, by = 2.65, -1.55
    brot = (0, 0, -0.22)
    # Seat plank
    add_box(bm, (bx, by, 0.46), (1.35, 0.50, 0.11), M["WoodMid"], rot=brot)
    # Legs (extended down -0.55 m so they seat cleanly on sloped ground)
    for ls in (-1, 1):
        lx = bx + ls * 0.48 * math.cos(-0.22)
        ly = by + ls * 0.48 * math.sin(-0.22)
        add_box(bm, (lx, ly, -0.02), (0.16, 0.40, 0.90), M["WoodDark"], rot=brot)
    # Draped woven blanket on one end of the bench
    add_box(bm, (bx + 0.32, by - 0.08, 0.525), (0.46, 0.54, 0.045), M["BuntingCream"], rot=brot)
    add_box(bm, (bx + 0.28, by - 0.32, 0.38), (0.46, 0.04, 0.28), M["BuntingCream"], rot=brot)

    # ---- Flat stepping stones leading into the cave ----
    stones = [
        (0.05, -0.85, 0.46, 0.34),
        (-0.28, -1.65, 0.40, 0.30),
        (0.22, -2.35, 0.44, 0.32),
        (-0.10, -3.10, 0.38, 0.28),
    ]
    for stx, sty, rx, ry in stones:
        add_ellipsoid(bm, (stx, sty, -0.02), (rx, ry, 0.06), M["RockLight"], seg=9, rings=5, smooth=False)

    return finish_mesh(obj, bm, origin=(0, 0, 0))


def build_cave_tunnel(mats):
    obj, bm, M = new_mesh_obj("cave_tunnel", mats)

    # ---- Walkable smooth stone floor (top at z = 0.0, buried -0.45 m underneath) ----
    add_box(bm, (0.0, 7.6, -0.225), (3.8, 16.4, 0.45), M["FloorStone"], smooth=False)
    # Subtle flagstone accent slabs flush at z = 0.008
    for i in range(11):
        fy = 0.6 + i * 1.32
        fx = (0.28 if i % 2 == 0 else -0.24)
        add_ellipsoid(bm, (fx, fy, -0.015), (0.58, 0.42, 0.032), M["PlinthStone"], seg=8, rings=4, smooth=False)

    # ---- Arched rocky tunnel interior (inward-facing normals!) ----
    # Width ~3.5 m, height ~2.85 m, running y = -0.2 to y = 15.6
    n_y = 14
    n_a = 12
    rings = []
    for iy in range(n_y):
        t = iy / (n_y - 1)
        y = -0.2 + t * 15.8
        # Slightly wider chamber around the chest at the back (t > 0.78)
        chamber = 1.0 + 0.20 * max(0.0, (t - 0.72) / 0.28)
        ring = []
        for ia in range(n_a):
            ang = (ia / (n_a - 1)) * math.pi  # 0 (right floor) -> pi/2 (crown) -> pi (left floor)
            wob = 0.14 * math.sin(iy * 2.1 + ia * 1.6) + 0.08 * math.cos(iy * 1.3 - ia * 2.2)
            # Keep bottom flush with floor
            if ia == 0 or ia == n_a - 1:
                wob = 0.0
            rx = (1.78 * chamber + wob)
            rz = (2.85 * (1.0 + 0.08 * max(0.0, (t - 0.72) / 0.28)) + wob * 0.7)
            x = math.cos(ang) * rx
            z = max(-0.08, math.sin(ang) * rz)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    # Build faces with INWARD-facing winding (and we'll keep them double-walled via outer shell)
    # Note: finish_mesh calls recalc_face_normals, so to ensure the tunnel wall is always solid
    # with clean inward normals, give the arch a thick shell (inner + outer surface) or keep it closed!
    # Let's extrude an outer ring 0.35 m outside so recalc_face_normals ALWAYS makes inner faces point INWARD!
    outer_rings = []
    for iy in range(n_y):
        ring = []
        for ia in range(n_a):
            v = rings[iy][ia].co
            ang = (ia / (n_a - 1)) * math.pi
            ox = v.x + math.cos(ang) * 0.38
            oz = v.z + math.sin(ang) * 0.38
            ring.append(bm.verts.new((ox, v.y, oz)))
        outer_rings.append(ring)

    for iy in range(n_y - 1):
        ir0, ir1 = rings[iy], rings[iy + 1]
        or0, or1 = outer_rings[iy], outer_rings[iy + 1]
        for ia in range(n_a - 1):
            m_i = M["CaveWallWarm"] if (iy + ia) % 3 == 0 else M["CaveWall"]
            # Inner face (inward normal)
            f_in = bm.faces.new((ir0[ia], ir1[ia], ir1[ia + 1], ir0[ia + 1]))
            f_in.material_index = m_i
            f_in.smooth = False
            # Outer face (outward normal)
            f_out = bm.faces.new((or0[ia], or0[ia + 1], or1[ia + 1], or1[ia]))
            f_out.material_index = M["RockDark"]
            f_out.smooth = False
        # Close bottom edges on left and right
        for edge_ia in (0, n_a - 1):
            f_bot = bm.faces.new((ir0[edge_ia], or0[edge_ia], or1[edge_ia], ir1[edge_ia]))
            f_bot.material_index = M["CaveWall"]
            f_bot.smooth = False

    # Close front rim (iy = 0)
    for ia in range(n_a - 1):
        f_fr = bm.faces.new((rings[0][ia], rings[0][ia + 1], outer_rings[0][ia + 1], outer_rings[0][ia]))
        f_fr.material_index = M["RockDark"]
        f_fr.smooth = False

    # Close back wall of the chamber (iy = n_y - 1) as a thick solid wall
    bc_in = bm.verts.new((0.0, 15.65, 1.35))
    bc_out = bm.verts.new((0.0, 16.05, 1.35))
    for ia in range(n_a - 1):
        f_bi = bm.faces.new((rings[-1][ia], bc_in, rings[-1][ia + 1]))
        f_bi.material_index = M["CaveWallWarm"] if ia % 2 == 0 else M["CaveWall"]
        f_bi.smooth = False
        f_bo = bm.faces.new((outer_rings[-1][ia], outer_rings[-1][ia + 1], bc_out))
        f_bo.material_index = M["RockDark"]
        f_bo.smooth = False
    # Close the bottom floor-to-center triangle on the back wall so zero gap shows behind the chest
    f_bb = bm.faces.new((rings[-1][-1], bc_in, rings[-1][0]))
    f_bb.material_index = M["CaveWall"]
    f_bb.smooth = False
    f_bbo = bm.faces.new((outer_rings[-1][-1], outer_rings[-1][0], bc_out))
    f_bbo.material_index = M["RockDark"]
    f_bbo.smooth = False

    # ---- Warm interior hanging wall lanterns along the tunnel ----
    for ly in (3.8, 8.4, 13.0):
        for s in (-1, 1):
            lx = s * 1.48
            lz = 2.02
            add_box(bm, (lx + s * 0.14, ly, lz + 0.16), (0.32, 0.08, 0.08), M["WoodDark"])
            add_ellipsoid(bm, (lx, ly, lz), (0.13, 0.13, 0.16), M["LanternGlow"], seg=10, rings=7, smooth=True)
            add_cone(bm, (lx, ly, lz + 0.15), 0.10, 0.05, 0.06, M["WoodDark"], seg=8, smooth=False)

    # ---- Stone plinth for the 20-pearl chest at the far end (y = 13.8) ----
    add_cone(bm, (0.0, 13.8, 0.12), 0.95, 0.85, 0.24, M["PlinthStone"], seg=8, smooth=False)

    return finish_mesh(obj, bm, origin=(0, 0, 0))


def add_gem_cluster(bm, pos, inward_dir, mat_i, rng, scale=1.0):
    """Add a cluster of 3 angled faceted hexagonal crystal prisms sticking out of a cave wall."""
    base = Vector(pos)
    nrm = Vector(inward_dir).normalized()
    up = Vector((0, 0, 1)) if abs(nrm.z) < 0.9 else Vector((1, 0, 0))
    u = nrm.cross(up).normalized()
    v = nrm.cross(u).normalized()

    count = rng.choice([2, 3, 3, 4])
    for i in range(count):
        tilt_u = rng.uniform(-0.45, 0.45) if i > 0 else rng.uniform(-0.12, 0.12)
        tilt_v = rng.uniform(-0.45, 0.45) if i > 0 else rng.uniform(-0.12, 0.12)
        axis = (nrm + u * tilt_u + v * tilt_v).normalized()
        h = rng.uniform(0.32, 0.56) * scale * (1.0 if i == 0 else 0.72)
        r = rng.uniform(0.085, 0.135) * scale * (1.0 if i == 0 else 0.75)
        offset = u * rng.uniform(-0.11, 0.11) + v * rng.uniform(-0.11, 0.11)
        p0 = base + offset - axis * 0.22

        # Build hexagonal prism + pointed pyramid tip
        rot_q = Vector((0, 0, 1)).rotation_difference(axis)
        mat4 = Matrix.Translation(p0) @ rot_q.to_matrix().to_4x4()
        seg = 6
        r_bot = []
        r_mid = []
        for k in range(seg):
            a = (k / seg) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            r_bot.append(bm.verts.new(mat4 @ Vector((r * ca, r * sa, 0.0))))
            r_mid.append(bm.verts.new(mat4 @ Vector((r * 0.85 * ca, r * 0.85 * sa, h * 0.72))))
        tip = bm.verts.new(mat4 @ Vector((0.0, 0.0, h)))
        for k in range(seg):
            k1 = (k + 1) % seg
            f1 = bm.faces.new((r_bot[k], r_bot[k1], r_mid[k1], r_mid[k]))
            f1.material_index = mat_i
            f1.smooth = False
            f2 = bm.faces.new((r_mid[k], r_mid[k1], tip))
            f2.material_index = mat_i
            f2.smooth = False
        fb = bm.faces.new(list(reversed(r_bot)))
        fb.material_index = mat_i
        fb.smooth = False


def build_cave_gems(mats):
    obj, bm, M = new_mesh_obj("cave_gems", mats)
    rng = random.Random(1337)
    gem_keys = ["GemRuby", "GemAmethyst", "GemEmerald", "GemSapphire", "GemCitrine", "GemTurquoise"]

    # Place 20 colourful crystal clusters sticking out of left, right, and upper tunnel walls
    spots = [
        # (y, wall_angle_deg: 0=right floor, 90=crown, 180=left floor, gem_idx, scale)
        (1.6,  24, 0, 1.05),
        (2.4, 152, 1, 1.10),
        (3.2,  42, 2, 0.95),
        (4.3, 138, 3, 1.15),
        (5.1,  18, 4, 1.00),
        (5.9, 160, 5, 1.10),
        (6.7,  52, 0, 0.90),
        (7.4, 128, 2, 1.05),
        (8.1,  28, 1, 1.15),
        (9.0, 154, 4, 1.00),
        (9.8,  45, 5, 1.10),
        (10.6, 135, 0, 1.05),
        (11.3,  20, 3, 1.15),
        (12.1, 156, 2, 1.10),
        (12.8,  55, 1, 1.00),
        (13.5, 124, 4, 1.15),
        (14.3,  32, 5, 1.20),
        (14.5, 148, 0, 1.20),
        # Back wall flanking the treasure chest!
        (15.35,  65, 3, 1.25),
        (15.35, 115, 4, 1.25),
    ]
    for (y, deg, gi, sc) in spots:
        ang = math.radians(deg)
        t = max(0.0, (y + 0.2) / 15.8)
        chamber = 1.0 + 0.20 * max(0.0, (t - 0.72) / 0.28)
        rx = 1.72 * chamber
        rz = 2.78 * (1.0 + 0.08 * max(0.0, (t - 0.72) / 0.28))
        px = math.cos(ang) * rx
        pz = math.sin(ang) * rz
        # Point inward toward tunnel centerline
        inward = (-math.cos(ang), rng.uniform(-0.18, 0.18), -math.sin(ang) * 0.45 + 0.12)
        add_gem_cluster(bm, (px, y, pz), inward, M[gem_keys[gi]], rng, scale=sc)

    return finish_mesh(obj, bm, origin=(0, 0, 0))


def build_chest(mats):
    # Chest sits on top of stone plinth at (0, 13.8, 0.24)
    # ---- chest_base ----
    obj_b, bm_b, M = new_mesh_obj("chest_base", mats)
    # Wooden chest box (width 1.12, depth 0.72, height 0.50)
    add_box(bm_b, (0.0, 0.0, 0.25), (1.12, 0.72, 0.50), M["WoodMid"])
    # Gold corner & center straps
    for gx in (-0.52, 0.0, 0.52):
        add_box(bm_b, (gx, 0.0, 0.25), (0.08, 0.76, 0.52), M["GoldBand"])
    # Bottom gold trim
    add_box(bm_b, (0.0, 0.0, 0.04), (1.16, 0.76, 0.08), M["GoldBand"])
    # Front lock plate facing -Y
    add_box(bm_b, (0.0, -0.37, 0.36), (0.20, 0.06, 0.22), M["GoldBand"])
    add_box(bm_b, (0.0, -0.40, 0.35), (0.05, 0.03, 0.09), M["WoodDark"])

    # Mound of gleaming pearls nestled inside the top of the chest!
    pearl_offsets = [
        (0.0, 0.0, 0.52), (-0.18, -0.08, 0.50), (0.18, -0.08, 0.50),
        (-0.22, 0.10, 0.49), (0.22, 0.10, 0.49), (0.0, -0.14, 0.49),
        (0.0, 0.14, 0.49), (-0.36, 0.0, 0.47), (0.36, 0.0, 0.47),
        (-0.10, 0.02, 0.57), (0.11, -0.02, 0.57), (0.0, 0.04, 0.61),
    ]
    for px, py, pz in pearl_offsets:
        add_ellipsoid(bm_b, (px, py, pz), (0.095, 0.095, 0.095), M["PearlWhite"], seg=10, rings=7, smooth=True)

    chest_base = finish_mesh(obj_b, bm_b, origin=(0.0, 13.8, 0.24))

    # ---- chest_lid (pivot at rear hinge: (0, 13.8 + 0.36, 0.24 + 0.50) = (0, 14.16, 0.74)) ----
    obj_l, bm_l, M = new_mesh_obj("chest_lid", mats)
    # Domed lid extending forward along -Y from hinge y = 0 to y = -0.72
    add_box(bm_l, (0.0, -0.36, 0.06), (1.14, 0.74, 0.12), M["WoodMid"])
    add_ellipsoid(bm_l, (0.0, -0.36, 0.12), (0.57, 0.37, 0.22), M["WoodMid"], seg=14, rings=8, smooth=True)
    # Gold bands arching over the domed lid
    for gx in (-0.52, 0.0, 0.52):
        add_ellipsoid(bm_l, (gx, -0.36, 0.12), (0.055, 0.385, 0.235), M["GoldBand"], seg=10, rings=7, smooth=True)
    # Front clasp tongue
    add_box(bm_l, (0.0, -0.73, 0.02), (0.16, 0.05, 0.14), M["GoldBand"])
    chest_lid = finish_mesh(obj_l, bm_l, origin=(0.0, 14.16, 0.74))

    return [chest_base, chest_lid]


# ============================================================================
#  3. STUDIO PREVIEW RENDERER & EXPORT
# ============================================================================

def setup_studio():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items else "BLENDER_EEVEE"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 640
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.35, 0.55, 0.65, 1.0)
    bg.inputs["Strength"].default_value = 0.75

    # Sun + fill
    sun_d = bpy.data.lights.new("Sun", type="SUN")
    sun_d.energy = 3.2
    sun = bpy.data.objects.new("Sun", sun_d)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = (0.85, 0.2, -0.55)

    # Interior cave lights so tunnel preview is clear
    for ly in (3.8, 8.4, 13.0):
        pl_d = bpy.data.lights.new(f"CaveLight_{ly}", type="POINT")
        pl_d.energy = 65.0
        pl_d.color = (1.0, 0.85, 0.55)
        pl = bpy.data.objects.new(f"CaveLight_{ly}", pl_d)
        bpy.context.collection.objects.link(pl)
        pl.location = (0.0, ly, 2.0)

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def render_view(cam, path, loc, target, lens=38):
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/ewok_cave.glb")
    ap.add_argument("--preview-dir", default="")
    args = ap.parse_args(argv)

    clear_scene()
    mats = make_materials()

    ewok_objs = build_ewok(mats)
    portal = build_cave_portal(mats)
    tunnel = build_cave_tunnel(mats)
    gems = build_cave_gems(mats)
    chest_objs = build_chest(mats)

    all_objs = ewok_objs + [portal, tunnel, gems] + chest_objs

    # Report triangle counts
    total_tris = 0
    for o in all_objs:
        tris = sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        total_tris += tris
        print(f"  {o.name:14s}: {tris:5d} tris, origin={tuple(round(c, 2) for c in o.location)}")
    print(f"Total tris: {total_tris}")

    # Export GLB
    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")

    # Optional preview renders (move ewok in front of cave for the exterior shot!)
    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        cam = setup_studio()

        # 1. White Ewok close-up (hide cave temporarily)
        for o in [portal, tunnel, gems] + chest_objs:
            o.hide_render = True
        # Raise left arm in a friendly wave for preview
        for o in ewok_objs:
            if o.name == "ewok_arm_l":
                o.rotation_euler = (0.0, -1.65, 0.2)
        render_view(cam, os.path.join(pd, "ewok_front.png"), (0.45, -2.35, 0.85), (0.0, 0.0, 0.62), lens=50)

        # 2. Cave entrance with Ewok standing outside
        for o in [portal, tunnel, gems] + chest_objs:
            o.hide_render = False
        for o in ewok_objs:
            o.location = (o.location.x + 1.05, o.location.y - 2.25, o.location.z)
        render_view(cam, os.path.join(pd, "cave_entrance.png"), (1.8, -8.2, 2.5), (0.0, 0.0, 1.45), lens=34)

        # 3. Inside the gem-studded tunnel looking toward the 20-pearl chest (lid slightly popped)
        for o in chest_objs:
            if o.name == "chest_lid":
                o.rotation_euler = (0.95, 0.0, 0.0)
        render_view(cam, os.path.join(pd, "cave_tunnel.png"), (0.0, 2.2, 1.45), (0.0, 13.8, 0.85), lens=26)


if __name__ == "__main__":
    main()
