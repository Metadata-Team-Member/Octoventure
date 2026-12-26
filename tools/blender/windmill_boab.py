"""Build the Octoventure soft-toon Outback Windmill Boab landmark and export
src/assets/models/windmill_boab.glb.

Run from the repo with:
    blender -b --python tools/blender/windmill_boab.py
    blender -b --python tools/blender/windmill_boab.py -- --front out_front.png --side out_side.png

Style
-----
Whimsical soft-toon Western Australian Outback Windmill Boab landmark for the
Wasteland: a fat, bottle-shaped sculpted boab trunk in warm sun-baked ochre and
terracotta-umber bark with organic vertical flutes, a chunky twisted bark collar
wrapping the upper trunk, a curved secondary upper branch with drooping leaves,
massive gnarled buttress roots plus separate smooth-arching root knuckles looping
out of the sand, hardy desert saltbush/scrub tufts with pale cream wildflowers
tucked into the root hollows, and a giant 3-blade notched eucalyptus-green leaf
windmill rotor mounted on a chunky rounded wooden nut-hub.

Scale & Orientation
-------------------
Blender +Z up, front toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Base rests at Z = 0 (with roots extending to Z = -0.38 so they seat solidly on
slightly sloped ground). Trunk height ~11.0 u; with the giant 3-blade rotor
spinning, total landmark height reaches ~16.8 u.

Exported Nodes
--------------
- BoabTrunk : static trunk, twisted collar, upper branch, gnarled roots, scrub
- BoabRotor : wooden nut-hub + 3 giant notched eucalyptus leaf blades centered
              at the hub pivot, lying in local XZ (glTF local XY) so rotating
              local Z spins the blades smoothly around the axle.
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parents[2]
GLB_PATH = ROOT / "src" / "assets" / "models" / "windmill_boab.glb"

# Authored sRGB hex palette (matched in src/world/windmillBoabModel.js)
PALETTE_HEX = {
    "BoabBarkMain":   0xC88342,
    "BoabBarkLight":  0xDC9E5B,
    "BoabBarkDeep":   0x9A5D2B,
    "BoabBarkShadow": 0x76431D,
    "BoabHubWood":    0xA8642D,
    "BoabHubCap":     0xD59553,
    "LeafMain":       0x5B8E52,
    "LeafLight":      0x74A865,
    "LeafDark":       0x406A3A,
    "LeafVein":       0xA2C488,
    "LeafPatch":      0xD19D5C,
    "ScrubMid":       0x527340,
    "ScrubLight":     0x709356,
    "ScrubDark":      0x374F2A,
    "FlowerCream":    0xF5E0A3,
    "FlowerOchre":    0xE8AF5E,
}


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(h: int):
    r = srgb_to_linear(((h >> 16) & 255) / 255.0)
    g = srgb_to_linear(((h >> 8) & 255) / 255.0)
    b = srgb_to_linear((h & 255) / 255.0)
    return (r, g, b, 1.0)


def parse_preview_args():
    front = os.environ.get("BOAB_PREVIEW_FRONT")
    side = os.environ.get("BOAB_PREVIEW_SIDE")
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        i = 0
        while i < len(args):
            if args[i] == "--front" and i + 1 < len(args):
                front = args[i + 1]
                i += 2
            elif args[i] == "--side" and i + 1 < len(args):
                side = args[i + 1]
                i += 2
            else:
                i += 1
    return front, side


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (
        bpy.data.meshes,
        bpy.data.armatures,
        bpy.data.materials,
        bpy.data.actions,
        bpy.data.cameras,
        bpy.data.lights,
        bpy.data.worlds,
    ):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def build_materials():
    mats = {}
    for name, hx in PALETTE_HEX.items():
        rgba = hex_to_linear_rgba(hx)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Roughness"].default_value = 0.85
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.18
        m.diffuse_color = rgba
        mats[name] = m
    return mats


def new_obj(name: str, bm: bmesh.types.BMesh, mat=None):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def sample_bezier(p0, p1, p2, p3, steps: int):
    pts = []
    v0, v1, v2, v3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        p = (mt ** 3) * v0 + 3 * (mt ** 2) * t * v1 + 3 * mt * (t ** 2) * v2 + (t ** 3) * v3
        pts.append(p)
    return pts


def make_swept_tube(
    pts,
    radii,
    segs=12,
    cap_start=True,
    cap_end=True,
    flute_amp=0.0,
    flute_freq=5,
    twist=0.0,
    mat_fn=None,
):
    """Build a smooth organic swept tube along 3D points with optional bark fluting."""
    bm = bmesh.new()
    rings = []
    n = len(pts)
    prev_nrm = None

    for i in range(n):
        p = Vector(pts[i])
        if i == 0:
            tan = (Vector(pts[1]) - p).normalized()
        elif i == n - 1:
            tan = (p - Vector(pts[i - 1])).normalized()
        else:
            tan = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()

        if prev_nrm is None:
            ref = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
            nrm = (ref - tan * ref.dot(tan)).normalized()
        else:
            nrm = prev_nrm - tan * prev_nrm.dot(tan)
            if nrm.length < 1e-5:
                ref = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
                nrm = (ref - tan * ref.dot(tan)).normalized()
            else:
                nrm.normalize()
        prev_nrm = nrm
        binrm = tan.cross(nrm).normalized()

        r_base = radii[i]
        t = i / max(1, n - 1)
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau + twist * t
            flute = 1.0 + flute_amp * math.sin(ang * flute_freq + t * 2.4)
            r = r_base * flute
            pos = p + (nrm * math.cos(ang) + binrm * math.sin(ang)) * r
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    bm.verts.ensure_lookup_table()
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        t = (i + 0.5) / max(1, n - 1)
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            if mat_fn is not None:
                f.material_index = mat_fn(i, s, t, segs)

    if cap_start:
        c0 = bm.verts.new(Vector(pts[0]))
        r0 = rings[0]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((c0, r0[sn], r0[s]))
            if mat_fn is not None:
                f.material_index = mat_fn(0, s, 0.0, segs)

    if cap_end:
        c1 = bm.verts.new(Vector(pts[-1]))
        r1 = rings[-1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((c1, r1[s], r1[sn]))
            if mat_fn is not None:
                f.material_index = mat_fn(n - 1, s, 1.0, segs)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_trunk(mats):
    """Build the fat bottle-shaped WA boab trunk with sculpted organic bark flutes."""
    bm = bmesh.new()
    slices = 26
    segs = 32
    rings = []

    for i in range(slices + 1):
        t = i / slices  # 0 at base (-0.38), 1 at crown (~10.1)
        z = -0.38 + t * 10.48

        # Bottle-shaped boab profile: wide root flare, fat rounded lower belly, graceful taper
        if t < 0.14:
            base_r = 4.35 - 0.52 * (t / 0.14)
        elif t < 0.52:
            u = (t - 0.14) / 0.38
            base_r = 3.83 + 0.36 * math.sin(u * math.pi) - 0.42 * u
        elif t < 0.86:
            u = (t - 0.52) / 0.34
            base_r = 3.41 * (1.0 - 0.44 * (u ** 1.1))
        else:
            u = (t - 0.86) / 0.14
            base_r = 1.91 * (1.0 - 0.35 * u)

        # Gentle organic curve toward +X and +Y at the crown (like Kirby reference)
        cx = 0.0 + 0.60 * (t ** 1.85) + 0.14 * math.sin(t * math.pi)
        cy = 0.0 + 0.30 * (t ** 1.75)

        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            twist_ang = ang + t * 0.55
            # Sculpted vertical bark flutes so toon lighting creates rich natural ridges
            flute_main = 0.075 * math.sin(twist_ang * 8.0)
            flute_sub = 0.032 * math.cos(twist_ang * 15.0 + t * 2.5)
            belly_bulge = 0.13 * math.sin(t * math.pi) * math.cos(ang - 0.35)
            root_flare = 0.20 * ((1.0 - min(1.0, t / 0.30)) ** 2) * (0.5 + 0.5 * math.cos(ang * 7.0 + 0.2))
            r = base_r * (1.0 + flute_main + flute_sub + belly_bulge + root_flare)
            x = cx + math.cos(ang) * r
            y = cy + math.sin(ang) * r
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    # Smooth color zones (no blocky zebra striping!): Main warm ochre bark, subtle deep umber at base & crown shadow
    for i in range(slices):
        r0, r1 = rings[i], rings[i + 1]
        t = (i + 0.5) / slices
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            if t < 0.09:
                f.material_index = 3  # deep umber ground contact shadow
            elif t < 0.17:
                f.material_index = 2  # warm terracotta-umber lower base
            elif t > 0.80:
                f.material_index = 1  # sunlit golden-ochre upper shoulder
            else:
                f.material_index = 0  # rich sun-baked ochre main bark

    top_center = bm.verts.new((0.70, 0.35, 10.55))
    top_ring = rings[-1]
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((top_center, top_ring[s], top_ring[sn]))
        f.material_index = 1

    bot_center = bm.verts.new((0.0, 0.0, -0.38))
    bot_ring = rings[0]
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((bot_center, bot_ring[sn], bot_ring[s]))
        f.material_index = 3

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_obj("TrunkBody", bm)
    for mname in ("BoabBarkMain", "BoabBarkLight", "BoabBarkDeep", "BoabBarkShadow"):
        obj.data.materials.append(mats[mname])
    return obj


def build_twisted_collar(mats):
    """Chunky twisted bark collar wrapping diagonally around the upper trunk."""
    pts = []
    radii = []
    steps = 30
    for i in range(steps + 1):
        u = i / steps
        ang = -2.35 + u * 4.45
        z = 6.65 + 1.45 * math.sin(u * math.pi * 0.88) + 0.50 * u
        tr_r = 2.38 + 0.30 * (1.0 - u)
        cx = 0.35 + 0.15 * u
        cy = 0.20 + 0.08 * u
        x = cx + math.cos(ang) * tr_r
        y = cy + math.sin(ang) * tr_r
        pts.append((x, y, z))
        taper = math.sin(u * math.pi) ** 0.45
        radii.append(0.28 + 0.42 * taper)

    bm = make_swept_tube(pts, radii, segs=12, flute_amp=0.13, flute_freq=3, twist=7.0)
    obj = new_obj("TwistedCollar", bm, mats["BoabBarkLight"])
    return obj


def build_secondary_branch(mats):
    """Curved secondary upper branch sweeping out to +X with drooping eucalyptus leaves."""
    pts = sample_bezier(
        (0.60, 0.25, 8.95),
        (2.40, 0.15, 10.75),
        (4.65, -0.25, 10.55),
        (5.85, -0.55, 9.15),
        steps=14,
    )
    n = len(pts)
    radii = [1.26 * ((1.0 - i / (n - 1)) ** 0.72) + 0.22 for i in range(n)]

    bm = make_swept_tube(pts, radii, segs=12, flute_amp=0.05, flute_freq=5, twist=1.0)
    branch_obj = new_obj("SecondaryBranch", bm, mats["BoabBarkLight"])

    objs = [branch_obj]
    tip = Vector(pts[-1])
    leaf_specs = [
        (2.55, 1.05, -0.25, -1.25, 0.12, 1),
        (2.05, 0.85, 0.42, -1.08, -0.22, 2),
        (1.65, 0.72, -0.95, 0.35, 0.28, 3),
    ]
    for idx, (L, W, yaw, pitch, roll, nseed) in enumerate(leaf_specs):
        l_obj = build_notched_leaf_mesh(f"BranchLeaf_{idx}", L, W, mats, notch_seed=nseed, add_patch=False, base=-0.12)
        l_obj.location = tip + Vector((0.0, 0.0, -0.05))
        l_obj.rotation_euler = Euler((pitch, roll, yaw), "XYZ")
        objs.append(l_obj)

    return objs


def build_roots(mats):
    """Smooth sculpted buttress roots + separate arching root knuckles around the base."""
    objs = []

    # 7 smooth buttress roots emerging cleanly FROM INSIDE the trunk belly down into z = -0.38
    buttress_angles = [-2.65, -1.88, -1.08, -0.28, 0.58, 1.48, 2.38]
    for idx, ang in enumerate(buttress_angles):
        ca, sa = math.cos(ang), math.sin(ang)
        reach = 5.5 + 0.55 * math.sin(idx * 2.1)
        pa = ang + 0.18 * math.sin(idx * 1.7)
        pca, psa = math.cos(pa), math.sin(pa)
        pts = sample_bezier(
            (ca * 1.75, sa * 1.75, 3.85 + 0.30 * math.cos(idx)),   # tucked well inside trunk!
            (ca * 3.70, sa * 3.70, 2.65),
            (pca * (reach * 0.88), psa * (reach * 0.88), 1.05),
            (pca * (reach * 1.05), psa * (reach * 1.05), -0.38),
            steps=10,
        )
        n = len(pts)
        radii = [1.18 - 0.56 * (i / (n - 1)) for i in range(n)]

        def mat_fn(i, s, t, segs):
            return 1 if t > 0.78 else 0

        bm = make_swept_tube(pts, radii, segs=12, flute_amp=0.05, flute_freq=4, twist=0.5, mat_fn=mat_fn)
        o = new_obj(f"ButtressRoot_{idx}", bm)
        o.data.materials.append(mats["BoabBarkMain"])
        o.data.materials.append(mats["BoabBarkDeep"])
        objs.append(o)

    # 5 smooth gnarled arching root knuckles looping UP out of the sand around the perimeter
    knuckles = [
        # (start_xy, mid_xy, end_xy, peak_z, rad)
        ((-3.6, -5.0), (-2.0, -6.2), (-0.5, -5.4), 1.75, 0.80),   # iconic foreground front-left arch
        ((-5.9, -3.1), (-6.5, -1.6), (-5.6, -0.2), 1.25, 0.64),   # left-front knuckle
        ((3.9, -4.5),  (5.6, -3.9),  (7.1, -2.7),  1.42, 0.70),   # sweeping right foreground arch
        ((5.5, 2.3),   (6.4, 3.8),   (5.0, 5.1),   1.28, 0.66),   # back-right arch
        ((-4.3, 4.4),  (-2.8, 5.8),  (-1.2, 5.1),  1.35, 0.68),   # back-left arch
    ]
    for idx, (sxy, mxy, exy, pz, rad) in enumerate(knuckles):
        p0 = Vector((sxy[0], sxy[1], -0.38))
        pm = Vector((mxy[0], mxy[1], pz))
        p3 = Vector((exy[0], exy[1], -0.38))
        # Smooth cubic Bezier arch peaking gently at pm
        c1 = p0.lerp(pm, 0.65) + Vector((0, 0, pz * 0.65))
        c2 = p3.lerp(pm, 0.65) + Vector((0, 0, pz * 0.65))
        pts = sample_bezier(p0, c1, c2, p3, steps=12)
        n = len(pts)
        radii = [rad * (0.72 + 0.34 * math.sin((i / (n - 1)) * math.pi)) for i in range(n)]

        def mat_fn(i, s, t, segs):
            return 1 if (t < 0.16 or t > 0.84) else 0

        bm = make_swept_tube(pts, radii, segs=12, flute_amp=0.05, flute_freq=4, twist=0.4, mat_fn=mat_fn)
        o = new_obj(f"ArchRoot_{idx}", bm)
        o.data.materials.append(mats["BoabBarkMain"])
        o.data.materials.append(mats["BoabBarkDeep"])
        objs.append(o)

    return objs


def build_scrub_tufts(mats):
    """Hardy Outback saltbush/scrub puffs and tiny pale cream/ochre desert wildflowers."""
    bm = bmesh.new()

    tuft_centers = [
        (-3.6, -2.5, 0.24, 1.08),
        (-2.1, -3.7, 0.20, 0.98),
        (-0.2, -4.3, 0.24, 1.15),
        (1.7, -3.6, 0.24, 1.04),
        (3.4, -2.2, 0.22, 1.18),
        (4.1, 0.4, 0.20, 0.95),
        (3.2, 2.8, 0.22, 1.08),
        (1.1, 4.1, 0.20, 0.98),
        (-1.6, 4.0, 0.22, 1.05),
        (-3.8, 2.4, 0.24, 1.12),
        (-4.5, -0.3, 0.22, 0.98),
        (-4.9, -4.0, 0.14, 0.84),
        (2.5, -5.0, 0.16, 0.90),
        (5.5, -3.6, 0.14, 0.84),
        (-2.4, -6.5, 0.14, 0.80),
    ]

    for idx, (cx, cy, cz, sc) in enumerate(tuft_centers):
        puff_offsets = [
            (0.0, 0.0, 0.25, 0.58, 0),
            (0.42, 0.24, 0.14, 0.44, 1),
            (-0.38, 0.28, 0.16, 0.46, 0),
            (0.14, -0.38, 0.12, 0.42, 2),
            (-0.26, -0.26, 0.34, 0.38, 1),
        ]
        for ox, oy, oz, rad, mat_idx in puff_offsets:
            ang = idx * 1.15
            rx = ox * math.cos(ang) - oy * math.sin(ang)
            ry = ox * math.sin(ang) + oy * math.cos(ang)
            loc = Vector((cx + rx * sc, cy + ry * sc, cz + oz * sc))
            ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rad * sc)
            for v in ret["verts"]:
                v.co.z *= 0.78
                v.co += loc
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = mat_idx

        for fl in range(3):
            fa = idx * 1.9 + fl * 2.15
            fr = (0.28 + 0.28 * (fl % 2)) * sc
            floc = Vector((cx + math.cos(fa) * fr, cy + math.sin(fa) * fr, cz + (0.50 + 0.08 * (fl % 2)) * sc))
            ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.13 * sc)
            for v in ret["verts"]:
                v.co += floc
            fmat = 3 if (idx + fl) % 2 == 0 else 4
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = fmat

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_obj("DesertScrub", bm)
    for mname in ("ScrubMid", "ScrubLight", "ScrubDark", "FlowerCream", "FlowerOchre"):
        obj.data.materials.append(mats[mname])
    return obj


LEAF_BASE = 0.42   # rotor blades start clear of the hub; branch leaves override this to 0 so they join the branch


def leaf_half_width(u: float, side: int, notch_seed: int) -> float:
    """Lush organic eucalyptus leaf paddle silhouette with wind-torn notches."""
    # Broad, graceful paddle shape (matching the Kirby reference's lush full leaf sails)
    base = (math.sin(math.pi * (u ** 0.68)) ** 0.85) * (0.42 + 0.58 * math.sin(math.pi * u))
    if u < 0.08:
        base = max(base, 0.16 * (u / 0.08) + 0.10)

    notches = [
        (0.36 + 0.04 * (notch_seed % 2), 0.070, 0.38, 1),
        (0.67 - 0.03 * (notch_seed % 3), 0.080, 0.44, -1),
        (0.51 + 0.05 * ((notch_seed + 1) % 2), 0.050, 0.26, 1 if notch_seed % 2 == 0 else -1),
    ]
    for cu, hw, depth, nside in notches:
        if side == nside:
            d = abs(u - cu) / hw
            if d < 1.0:
                bite = 0.5 * (1.0 + math.cos(d * math.pi))
                base *= (1.0 - depth * bite)

    return max(0.035, base)


def build_notched_leaf_mesh(name: str, length: float, max_width: float, mats, notch_seed: int = 0, add_patch: bool = True, base: float = None):
    """Build a thick, softly cupped, notched eucalyptus leaf blade extending along +X.

    Local axes:
      +X = length from hub to tip
       Z = blade width (-w..+w)
       Y = thickness / cup (-Y = front sunlit face, +Y = back shaded face)
    """
    bm = bmesh.new()
    u_steps = 26
    v_steps = 10

    top_grid = []
    bot_grid = []

    for iu in range(u_steps + 1):
        u = iu / u_steps
        x = (LEAF_BASE if base is None else base) + u * length
        wl = leaf_half_width(u, -1, notch_seed) * (max_width * 0.5)
        wr = leaf_half_width(u, 1, notch_seed) * (max_width * 0.5)
        arch_y = -0.40 * math.sin(u * math.pi) + 0.16 * (u ** 2)
        thick = 0.12 * (1.0 - 0.55 * u) + 0.04

        top_row = []
        bot_row = []
        for iv in range(v_steps + 1):
            v = -1.0 + 2.0 * (iv / v_steps)
            z = v * (wr if v >= 0 else wl)
            cup = 0.22 * (v * v) * math.sin(u * math.pi)
            midrib = -0.10 * math.exp(-((v / 0.14) ** 2)) * (1.0 - 0.45 * u)
            edge_pinch = 1.0 - 0.72 * (abs(v) ** 1.6)
            ht = thick * edge_pinch

            y_front = arch_y + cup + midrib - ht * 0.65
            y_back = arch_y + cup + ht * 0.55
            top_row.append(bm.verts.new((x, y_front, z)))
            bot_row.append(bm.verts.new((x, y_back, z)))
        top_grid.append(top_row)
        bot_grid.append(bot_row)

    # Material slots: 0=LeafMain, 1=LeafLight, 2=LeafDark, 3=LeafVein, 4=LeafPatch
    for iu in range(u_steps):
        u = (iu + 0.5) / u_steps
        for iv in range(v_steps):
            v = -1.0 + 2.0 * ((iv + 0.5) / v_steps)
            f_top = bm.faces.new((
                top_grid[iu][iv],
                top_grid[iu + 1][iv],
                top_grid[iu + 1][iv + 1],
                top_grid[iu][iv + 1],
            ))
            f_bot = bm.faces.new((
                bot_grid[iu][iv + 1],
                bot_grid[iu + 1][iv + 1],
                bot_grid[iu + 1][iv],
                bot_grid[iu][iv],
            ))

            # Clean, non-pixelated soft-toon color zones
            if abs(v) < 0.14 and u < 0.90:
                f_top.material_index = 3  # crisp pale eucalyptus midrib vein
            elif add_patch and notch_seed == 0 and 0.22 < u < 0.36 and v > 0.42:
                f_top.material_index = 4  # single warm sun-parched ochre notch patch
            elif abs(v) > 0.80:
                f_top.material_index = 2  # deeper gum-leaf outer margin
            elif abs(v) < 0.52 and 0.10 < u < 0.78:
                f_top.material_index = 1  # sunlit inner eucalyptus green
            else:
                f_top.material_index = 0  # rich main eucalyptus green

            f_bot.material_index = 2 if abs(v) > 0.40 else 0

    for iu in range(u_steps):
        f_l = bm.faces.new((bot_grid[iu][0], bot_grid[iu + 1][0], top_grid[iu + 1][0], top_grid[iu][0]))
        f_l.material_index = 2
        f_r = bm.faces.new((top_grid[iu][v_steps], top_grid[iu + 1][v_steps], bot_grid[iu + 1][v_steps], bot_grid[iu][v_steps]))
        f_r.material_index = 2

    for iv in range(v_steps):
        f_b = bm.faces.new((bot_grid[0][iv], top_grid[0][iv], top_grid[0][iv + 1], bot_grid[0][iv + 1]))
        f_b.material_index = 3
        f_t = bm.faces.new((top_grid[u_steps][iv], bot_grid[u_steps][iv], bot_grid[u_steps][iv + 1], top_grid[u_steps][iv + 1]))
        f_t.material_index = 2

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_obj(name, bm)
    for mname in ("LeafMain", "LeafLight", "LeafDark", "LeafVein", "LeafPatch"):
        obj.data.materials.append(mats[mname])
    return obj


def build_rotor(mats):
    """Build the giant 3-blade notched eucalyptus leaf windmill rotor + wooden nut-hub.

    Centered at local (0, 0, 0), blades in local XZ plane (normal along -Y)
    so in glTF Y-up the blades lie in local XY and rotate cleanly around local Z!
    """
    parts = []

    bm_hub = bmesh.new()
    ret = bmesh.ops.create_icosphere(bm_hub, subdivisions=3, radius=0.76)
    for v in ret["verts"]:
        v.co.y *= 0.80
    for f in bm_hub.faces:
        c = f.calc_center_median()
        f.material_index = 1 if c.y < -0.20 else 0
    bmesh.ops.recalc_face_normals(bm_hub, faces=bm_hub.faces)
    hub_obj = new_obj("RotorHub", bm_hub)
    hub_obj.data.materials.append(mats["BoabHubWood"])
    hub_obj.data.materials.append(mats["BoabHubCap"])
    parts.append(hub_obj)

    # 3 broad, lush notched eucalyptus leaf blades at 120 deg intervals
    blade_angles = [0.25, 0.25 + math.tau / 3.0, 0.25 + 2.0 * math.tau / 3.0]
    blade_sizes = [(6.7, 2.85), (6.3, 2.70), (6.0, 2.55)]
    for i, (ang, (L, W)) in enumerate(zip(blade_angles, blade_sizes)):
        blade = build_notched_leaf_mesh(f"RotorBlade_{i}", L, W, mats, notch_seed=i, add_patch=False)
        blade.rotation_euler = Euler((0.08, -ang, 0.0), "XYZ")
        parts.append(blade)

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = hub_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    rotor = bpy.context.view_layer.objects.active
    rotor.name = "BoabRotor"
    rotor.data.name = "BoabRotorMesh"

    # Outward-facing rotor plane perpendicular to the stubby hub branch:
    # R_z(-0.45) maps local -Y to (-sin(0.45), -cos(0.45)) = (-0.435, -0.900),
    # and R_x(-0.10) tilts the rotor slightly upward so lower blades swing outward
    # cleanly past the fat boab belly at all 360 deg rotation angles.
    rotor.location = Vector((-2.28, -4.60, 10.15))
    rotor.rotation_euler = Euler((-0.11, 0.0, -0.45), "XYZ")
    return rotor


def build_hub_axle(mats):
    """Natural stubby boab bough curving smoothly from the upper trunk shoulder out to the nut-hub."""
    pts = sample_bezier(
        (-0.05, -0.15, 9.15),
        (-0.80, -1.65, 9.90),
        (-1.58, -3.20, 10.12),
        (-2.14, -4.32, 10.10),
        steps=12,
    )
    n = len(pts)
    radii = [0.85 * ((1.0 - i / (n - 1)) ** 0.65) + 0.42 for i in range(n)]
    bm = make_swept_tube(pts, radii, segs=12, flute_amp=0.05, flute_freq=4)
    obj = new_obj("HubAxle", bm, mats["BoabBarkMain"])
    return obj


def join_objects(objs, name: str):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    out.data.name = name + "Mesh"
    return out


def setup_preview_scene():
    scene = bpy.context.scene
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT"
        if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
        else "CYCLES"
    )
    scene.render.resolution_x = 960
    scene.render.resolution_y = 720
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("BoabPreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear_rgba(0x88C4F2)
        bg.inputs["Strength"].default_value = 0.75

    bm_g = bmesh.new()
    bmesh.ops.create_cone(bm_g, cap_ends=True, cap_tris=False, segments=32, radius1=28.0, radius2=28.0, depth=0.2)
    for v in bm_g.verts:
        v.co.z -= 0.1
    g_mat = bpy.data.materials.new("PreviewSand")
    g_mat.use_nodes = True
    bsdf = g_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(0xC97D4A)
        bsdf.inputs["Roughness"].default_value = 0.95
    ground = new_obj("PreviewGround", bm_g, g_mat)

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 2.6
    sun_data.color = (1.0, 0.96, 0.88)
    sun = bpy.data.objects.new("Sun", sun_data)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = Euler((0.72, 0.22, -0.62), "XYZ")

    fill_data = bpy.data.lights.new("Fill", type="AREA")
    fill_data.energy = 320.0
    fill_data.size = 18.0
    fill_data.color = (0.78, 0.90, 1.0)
    fill = bpy.data.objects.new("Fill", fill_data)
    bpy.context.collection.objects.link(fill)
    fill.location = Vector((14.0, -10.0, 12.0))

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 36
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def aim_camera(cam, loc, target):
    cam.location = Vector(loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()



def hnoise(a: float, b: float) -> float:
    x = math.sin(a * 12.9898 + b * 78.233) * 43758.5453
    return x - math.floor(x)


def mix3(a, b, t: float):
    t = max(0.0, min(1.0, t))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def paint_boab_vertex_colors(objs):
    """Paint furrowed, mottled ochre-and-umber bark vertex colours onto Boab bark meshes,
    and bake flat palette colours onto non-bark meshes so COLOR_0 is complete after join."""
    c_main   = hex_to_linear_rgba(PALETTE_HEX["BoabBarkMain"])[:3]
    c_light  = hex_to_linear_rgba(PALETTE_HEX["BoabBarkLight"])[:3]
    c_deep   = hex_to_linear_rgba(PALETTE_HEX["BoabBarkDeep"])[:3]
    c_shadow = hex_to_linear_rgba(PALETTE_HEX["BoabBarkShadow"])[:3]
    bark_mats = {"BoabBarkMain", "BoabBarkLight", "BoabBarkDeep", "BoabBarkShadow"}

    for obj in objs:
        me = obj.data
        ca = me.color_attributes.get("Col")
        if ca is None:
            ca = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
        me.color_attributes.active_color = ca
        mats = [m.name if m else "" for m in me.materials]
        is_trunk = obj.name == "TrunkBody"
        is_bark_obj = obj.name.startswith(("TrunkBody", "TwistedCollar", "SecondaryBranch", "HubAxle", "ButtressRoot", "ArchRoot"))

        for poly in me.polygons:
            mname = mats[poly.material_index] if poly.material_index < len(mats) else ""
            if not is_bark_obj and mname not in bark_mats:
                hx = PALETTE_HEX.get(mname, 0xC88342)
                rgba = hex_to_linear_rgba(hx)
                for li in poly.loop_indices:
                    ca.data[li].color = rgba
                continue
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                x, y, z = v.x, v.y, v.z
                t = max(0.0, min(1.0, (z + 0.38) / 10.48))
                ang = math.atan2(y, x)
                if is_trunk:
                    twist = ang + t * 0.55
                    ridge = 0.5 + 0.5 * math.sin(twist * 8.0)
                    sub = 0.5 + 0.5 * math.cos(twist * 15.0 + t * 2.5)
                    furrow = ridge * 0.72 + sub * 0.28
                    patch = hnoise(math.floor((ang + math.pi) * 4.5), math.floor(z * 1.1))
                    streak = hnoise(math.floor((ang + math.pi) * 9.0), math.floor(z * 0.55))
                    col = mix3(c_deep, c_main, furrow)
                    if ridge > 0.68:
                        col = mix3(col, c_light, (ridge - 0.68) * 1.8)
                    elif ridge < 0.28:
                        col = mix3(col, c_shadow, (0.28 - ridge) * 1.6)
                    if patch > 0.66:
                        col = mix3(col, c_light, 0.35)
                    elif patch < 0.26:
                        col = mix3(col, c_deep, 0.45)
                    col = mix3(col, c_shadow, 0.16 * (1.0 - streak))
                    if t < 0.16:
                        col = mix3(c_shadow, col, t / 0.16)
                    elif t > 0.80:
                        col = mix3(col, c_light, (t - 0.80) / 0.20 * 0.45)
                else:
                    grain = 0.5 + 0.5 * math.sin(ang * 10.0 + z * 2.2)
                    patch = hnoise(round(x * 1.6 + y * 1.3, 0), round(z * 1.4, 0))
                    col = mix3(c_deep, c_main, 0.35 + 0.65 * grain)
                    if patch > 0.62:
                        col = mix3(col, c_light, 0.40)
                    elif patch < 0.28:
                        col = mix3(col, c_shadow, 0.35)
                    if obj.name.startswith(("ButtressRoot", "ArchRoot")) and z < 0.9:
                        col = mix3(c_shadow, col, max(0.0, z / 0.9))
                ca.data[li].color = (col[0], col[1], col[2], 1.0)


def main():
    front_png, side_png = parse_preview_args()
    clear_scene()
    mats = build_materials()

    trunk_parts = [
        build_trunk(mats),
        build_twisted_collar(mats),
        build_hub_axle(mats),
        *build_secondary_branch(mats),
        *build_roots(mats),
        build_scrub_tufts(mats),
    ]
    paint_boab_vertex_colors(trunk_parts)
    trunk = join_objects(trunk_parts, "BoabTrunk")
    rotor = build_rotor(mats)

    GLB_PATH.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    trunk.select_set(True)
    rotor.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_PATH),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=False,
        export_vertex_color="ACTIVE",
    )

    tri_trunk = sum(len(p.vertices) - 2 for p in trunk.data.polygons)
    tri_rotor = sum(len(p.vertices) - 2 for p in rotor.data.polygons)
    print(f"Exported {GLB_PATH} ({GLB_PATH.stat().st_size} bytes) | BoabTrunk: {tri_trunk} tris | BoabRotor: {tri_rotor} tris")

    if front_png or side_png:
        cam = setup_preview_scene()
        scene = bpy.context.scene
        if front_png:
            Path(front_png).parent.mkdir(parents=True, exist_ok=True)
            aim_camera(cam, (-8.5, -25.5, 9.5), (0.3, 0.0, 7.4))
            scene.render.filepath = str(front_png)
            bpy.ops.render.render(write_still=True)
            print(f"Rendered front preview: {front_png}")
        if side_png:
            Path(side_png).parent.mkdir(parents=True, exist_ok=True)
            aim_camera(cam, (21.0, -15.5, 10.8), (0.5, -0.8, 7.6))
            scene.render.filepath = str(side_png)
            bpy.ops.render.render(write_still=True)
            print(f"Rendered side preview: {side_png}")


if __name__ == "__main__":
    main()
