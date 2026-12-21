"""Build 6 soft-toon biome Octopus NPCs for Octoventure and export to src/assets/models/npc_*.glb.

Run:
    blender -b --python tools/blender/biome_npcs.py

Each NPC matches the Octoventure hero octopus conventions:
- Soft-toon rounded silhouettes, high-contrast colour-blind-friendly palettes
- Built in Blender with +Z up and face toward -Y (glTF export_yup=True -> +Y up, +Z forward)
- Grounded with origin at z=0 under the mantle centre
- Scale: ~24 cm span (0.756 world units at CM=0.0315) — slightly larger than the 20 cm hero
- Lightweight: ~3,000–6,500 triangles, < 300 KB per GLB
- Animations: idle (72f), talk (36f), celebrate (32f) at 24 FPS
"""

from __future__ import annotations

import json
import math
import struct
import subprocess
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "src" / "assets" / "models"
PREVIEW_DIR = Path("/tmp/octo-npc-previews")
CONTACT_SHEET = ROOT / "tools" / "blender" / "biome-npcs-preview.png"

CM = 0.0315
FPS = 24
IDLE_FRAMES = 72
TALK_FRAMES = 36
CELEB_FRAMES = 32

N_ARMS = 8
ARM_SEGS = 4  # seg0, seg1, seg2, tip — clean & lightweight


def hex_rgba(h: int) -> tuple[float, float, float, float]:
    return (((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0, 1.0)


NPCS = [
    {
        "id": "ocean",
        "band": "sea",
        "title": "Nana Pearl (Ocean)",
        "file": "npc_ocean.glb",
        "scale": 1.18,
        "colors": {
            "body": 0x1B9AAA,
            "belly": 0xD8F3EE,
            "accent": 0xFF6B6B,
            "trim": 0xF4C95D,
            "propA": 0xFF7B89,  # coral crown
            "propB": 0xF9F6EE,  # pearl
            "propC": 0x2B585A,  # kelp satchel
            "eye": 0x1A1A1A,
            "highlight": 0xFFFFFF,
        },
        "prop_style": "ocean",
    },
    {
        "id": "shore",
        "band": "shore",
        "title": "Salty Sam (Shore)",
        "file": "npc_shore.glb",
        "scale": 1.14,
        "colors": {
            "body": 0xF05D5E,
            "belly": 0xF7E7CE,
            "accent": 0xFFD166,
            "trim": 0x1D3557,
            "propA": 0x1D3557,  # lifesaver cap navy
            "propB": 0xFFD166,  # lifesaver cap yellow
            "propC": 0xE63946,  # shades & visor red
            "eye": 0x1A1A1A,
            "highlight": 0xFFFFFF,
        },
        "prop_style": "shore",
    },
    {
        "id": "town",
        "band": "town",
        "title": "Tinker Baz (Suburb & Farm)",
        "file": "npc_town.glb",
        "scale": 1.15,
        "colors": {
            "body": 0x3D5A80,
            "belly": 0xF4EDE0,
            "accent": 0xE0FBFC,
            "trim": 0xC84B31,
            "propA": 0xE9C46A,  # straw hat
            "propB": 0xC84B31,  # hat ribbon & bandana
            "propC": 0xB8C4CC,  # wrench steel
            "eye": 0x1A1A1A,
            "highlight": 0xFFFFFF,
        },
        "prop_style": "town",
    },
    {
        "id": "bush",
        "band": "bush",
        "title": "Ranger Wattle (Bush)",
        "file": "npc_bush.glb",
        "scale": 1.15,
        "colors": {
            "body": 0x2D6A4F,
            "belly": 0xD8F3DC,
            "accent": 0xF9C74F,
            "trim": 0x6F4E37,
            "propA": 0x7F5539,  # ranger hat
            "propB": 0xF9C74F,  # wattle puffs
            "propC": 0x52B788,  # leaf cape
            "eye": 0x1A1A1A,
            "highlight": 0xFFFFFF,
        },
        "prop_style": "bush",
    },
    {
        "id": "outback",
        "band": "outback",
        "title": "Ochre Ollie (Mud & Outback)",
        "file": "npc_outback.glb",
        "scale": 1.16,
        "colors": {
            "body": 0xB84A1E,
            "belly": 0xF5DEC4,
            "accent": 0x2EC4B6,
            "trim": 0xD4A338,
            "propA": 0x5C3A21,  # Akubra slouch hat
            "propB": 0x2EC4B6,  # goggles lens
            "propC": 0xD4A338,  # brass buckle & rim
            "eye": 0x1A1A1A,
            "highlight": 0xFFFFFF,
        },
        "prop_style": "outback",
    },
    {
        "id": "waste",
        "band": "waste",
        "title": "Alchemist Vesper (Wasteland)",
        "file": "npc_waste.glb",
        "scale": 1.18,
        "colors": {
            "body": 0x5A3E85,
            "belly": 0xE6DDF5,
            "accent": 0xFFE156,
            "trim": 0x44E5A3,
            "propA": 0x2B2D42,  # visor frame / pack
            "propB": 0x44E5A3,  # glowing crystal cyan-lime
            "propC": 0xFFE156,  # glowing crystal yellow
            "eye": 0x1A1A1A,
            "highlight": 0xFFFFFF,
        },
        "prop_style": "waste",
    },
]


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (
        bpy.data.meshes,
        bpy.data.armatures,
        bpy.data.materials,
        bpy.data.actions,
        bpy.data.curves,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for item in list(block):
            block.remove(item)
    scene = bpy.context.scene
    scene.frame_start = 0
    scene.frame_end = IDLE_FRAMES
    scene.render.fps = FPS
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def make_mat(name: str, hex_col: int, roughness=0.55, metallic=0.0, emission=0.0):
    col = hex_rgba(hex_col)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = col
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = col if emission else (0, 0, 0, 1)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def shade_smooth(obj):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def apply_all(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str, weight=1.0):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add([v.index for v in obj.data.vertices], weight, "REPLACE")


def add_sphere(name, radius, loc, scale=(1, 1, 1), rot=(0, 0, 0), segs=16, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    apply_all(obj)
    shade_smooth(obj)
    return obj


def add_cyl(name, radius, depth, loc, scale=(1, 1, 1), rot=(0, 0, 0), verts=14):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    apply_all(obj)
    shade_smooth(obj)
    return obj


def add_cone(name, r1, r2, depth, loc, rot=(0, 0, 0), verts=14):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rot
    apply_all(obj)
    shade_smooth(obj)
    return obj


def add_torus(name, major_r, minor_r, loc, rot=(0, 0, 0), maj_segs=20, min_segs=8):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=maj_segs,
        minor_segments=min_segs,
        major_radius=major_r,
        minor_radius=minor_r,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    apply_all(obj)
    shade_smooth(obj)
    return obj


def add_tapered_tube(name, points, radii, circ=8):
    """Build a smooth closed tapered tube along 3D points."""
    mesh = bpy.data.meshes.new(name)
    verts = []
    faces = []
    n_pts = len(points)

    # Compute smooth Frenet-like frames
    prev_up = Vector((0, 0, 1))
    for k, (pt, rad) in enumerate(zip(points, radii)):
        if k == 0:
            tang = (points[1] - points[0]).normalized()
        elif k == n_pts - 1:
            tang = (points[-1] - points[-2]).normalized()
        else:
            tang = (points[k + 1] - points[k - 1]).normalized()
        if abs(tang.dot(prev_up)) > 0.96:
            prev_up = Vector((1, 0, 0))
        side = tang.cross(prev_up).normalized()
        up = side.cross(tang).normalized()
        prev_up = up
        for j in range(circ):
            ang = 2.0 * math.pi * j / circ
            offset = (side * math.cos(ang) + up * math.sin(ang)) * rad
            verts.append(pt + offset)

    for k in range(n_pts - 1):
        base0 = k * circ
        base1 = (k + 1) * circ
        for j in range(circ):
            jn = (j + 1) % circ
            faces.append((base0 + j, base0 + jn, base1 + jn, base1 + j))

    # Tip cap
    tip_idx = len(verts)
    verts.append(points[-1] + (points[-1] - points[-2]).normalized() * (radii[-1] * 0.6))
    last_base = (n_pts - 1) * circ
    for j in range(circ):
        jn = (j + 1) % circ
        faces.append((last_base + j, last_base + jn, tip_idx))

    # Root cap
    root_idx = len(verts)
    verts.append(points[0])
    for j in range(circ):
        jn = (j + 1) % circ
        faces.append((jn, j, root_idx))

    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    shade_smooth(obj)
    return obj


def paint_belly_faces(obj, body_mat, belly_mat):
    """Assign belly_mat to downward-facing polygons on an arm mesh."""
    obj.data.materials.clear()
    obj.data.materials.append(body_mat)
    obj.data.materials.append(belly_mat)
    for p in obj.data.polygons:
        if p.normal.z < -0.22:
            p.material_index = 1
        else:
            p.material_index = 0


def arm_dir(i: int) -> Vector:
    # 8 arms spread evenly; front pair straddles -Y so face reads clearly
    ang = (i + 0.5) * (2.0 * math.pi / N_ARMS) - math.pi / 2.0
    return Vector((math.cos(ang), math.sin(ang), 0.0))


def arm_joints_cm(i: int, s: float):
    d = arm_dir(i)
    # Slight organic variation per arm
    curl_up = 0.9 if i in (0, 7) else 0.55
    pts = [
        d * (1.8 * s) + Vector((0, 0, 1.35 * s)),
        d * (4.4 * s) + Vector((0, 0, 0.72 * s)),
        d * (7.1 * s) + Vector((0, 0, 0.52 * s)),
        d * (9.2 * s) + Vector((0, 0, (0.65 + curl_up * 0.45) * s)),
        d * (10.3 * s) + Vector((0, 0, (1.15 + curl_up * 0.65) * s)),
    ]
    return [p * CM for p in pts]


def skin_arm_mesh(obj, bone_names, joints):
    """Smoothly weight arm vertices along its 4-bone chain."""
    for bn in bone_names:
        if bn not in obj.vertex_groups:
            obj.vertex_groups.new(name=bn)
    segs = []
    for k in range(len(bone_names)):
        a = joints[k]
        b = joints[k + 1]
        ab = b - a
        segs.append((a, ab, max(ab.length_squared, 1e-9)))

    for v in obj.data.vertices:
        p = v.co
        best_k = 0
        best_d2 = 1e18
        best_t = 0.0
        for k, (a, ab, l2) in enumerate(segs):
            t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
            q = a + ab * t
            d2 = (p - q).length_squared
            if d2 < best_d2:
                best_d2 = d2
                best_k = k
                best_t = t
        # Blend near joints
        if best_t > 0.75 and best_k + 1 < len(bone_names):
            w2 = (best_t - 0.75) / 0.25 * 0.5
            obj.vertex_groups[bone_names[best_k]].add([v.index], 1.0 - w2, "REPLACE")
            obj.vertex_groups[bone_names[best_k + 1]].add([v.index], w2, "REPLACE")
        elif best_t < 0.25 and best_k > 0:
            w1 = (0.25 - best_t) / 0.25 * 0.5
            obj.vertex_groups[bone_names[best_k]].add([v.index], 1.0 - w1, "REPLACE")
            obj.vertex_groups[bone_names[best_k - 1]].add([v.index], w1, "REPLACE")
        else:
            obj.vertex_groups[bone_names[best_k]].add([v.index], 1.0, "REPLACE")


def build_base_octopus(cfg, mats):
    """Build the charming soft-toon octopus body, mantle, eyes, spots & 8 arms."""
    s = cfg["scale"]
    parts = []

    # 1. Head / face base (rounded dome facing -Y)
    head = add_sphere(
        "Head",
        2.55 * s * CM,
        (0.0, -0.55 * s * CM, 2.35 * s * CM),
        scale=(1.04, 1.08, 0.88),
        segs=14,
        rings=10,
    )
    set_mat(head, mats["body"])
    assign_group(head, "head", 1.0)
    parts.append(head)

    # 2. Swept-back teardrop mantle
    mantle = add_sphere(
        "Mantle",
        2.85 * s * CM,
        (0.0, 2.25 * s * CM, 3.85 * s * CM),
        scale=(0.94, 1.24, 0.96),
        rot=(math.radians(24), 0, 0),
        segs=16,
        rings=12,
    )
    set_mat(mantle, mats["body"])
    assign_group(mantle, "head", 1.0)
    parts.append(mantle)

    # 3. Soft neck bridge connecting head & mantle
    bridge = add_sphere(
        "Bridge",
        2.35 * s * CM,
        (0.0, 0.85 * s * CM, 3.05 * s * CM),
        scale=(0.96, 1.15, 0.88),
        rot=(math.radians(16), 0, 0),
        segs=14,
        rings=10,
    )
    set_mat(bridge, mats["body"])
    assign_group(bridge, "head", 1.0)
    parts.append(bridge)

    # 4. Lower skirt / web ring grounding the octopus smoothly
    skirt = add_sphere(
        "Skirt",
        3.05 * s * CM,
        (0.0, 0.0, 0.95 * s * CM),
        scale=(1.08, 1.08, 0.34),
        segs=14,
        rings=8,
    )
    set_mat(skirt, mats["belly"])
    assign_group(skirt, "body", 1.0)
    parts.append(skirt)

    # 5. Cute big glossy eyes + crisp highlights + brow sockets
    for side in (-1, 1):
        ex = side * 1.92 * s * CM
        ey = -2.05 * s * CM
        ez = 3.05 * s * CM
        # Brow mound
        brow = add_sphere(
            f"Brow_{side}",
            0.96 * s * CM,
            (ex * 0.92, ey * 0.88, ez * 1.02),
            scale=(1.05, 0.95, 1.02),
            segs=12,
            rings=8,
        )
        set_mat(brow, mats["body"])
        assign_group(brow, "head", 1.0)
        parts.append(brow)

        # Eye ball
        eye = add_sphere(
            f"Eye_{side}",
            0.82 * s * CM,
            (ex, ey, ez),
            segs=12,
            rings=8,
        )
        set_mat(eye, mats["eye"])
        assign_group(eye, "head", 1.0)
        parts.append(eye)

        # Primary catchlight
        hl = add_sphere(
            f"Highlight_{side}",
            0.22 * s * CM,
            (ex + side * 0.22 * s * CM, ey - 0.68 * s * CM, ez + 0.30 * s * CM),
            segs=8,
            rings=6,
        )
        set_mat(hl, mats["highlight"])
        assign_group(hl, "head", 1.0)
        parts.append(hl)

        # Cheek blush / cute spot below eye
        cheek = add_sphere(
            f"Cheek_{side}",
            0.44 * s * CM,
            (side * 2.15 * s * CM, -1.55 * s * CM, 2.02 * s * CM),
            scale=(0.8, 0.6, 0.55),
            segs=10,
            rings=6,
        )
        set_mat(cheek, mats["accent"])
        assign_group(cheek, "head", 1.0)
        parts.append(cheek)

    # 6. High-contrast decorative spots on mantle sides (colour-blind friendly markings)
    spot_specs = [
        (2.15, 2.4, 4.1, 0.42),
        (-2.15, 2.4, 4.1, 0.42),
        (1.65, 3.8, 3.4, 0.36),
        (-1.65, 3.8, 3.4, 0.36),
        (0.0, 4.6, 3.7, 0.40),
    ]
    for idx, (sx, sy, sz, sr) in enumerate(spot_specs):
        sp = add_sphere(
            f"Spot_{idx}",
            sr * s * CM,
            (sx * s * CM, sy * s * CM, sz * s * CM),
            scale=(1.0, 1.0, 0.65),
            segs=10,
            rings=6,
        )
        set_mat(sp, mats["accent"])
        assign_group(sp, "head", 1.0)
        parts.append(sp)

    # 7. Eight tapered arms with cream undersides & subtle accent dots
    bones = [
        ("root", None, Vector((0, 0, 0)), Vector((0, 0, 1.0 * s * CM))),
        ("body", "root", Vector((0, 0, 1.0 * s * CM)), Vector((0, 0, 2.1 * s * CM))),
        ("head", "body", Vector((0, 0, 2.1 * s * CM)), Vector((0, 1.6 * s * CM, 4.3 * s * CM))),
        ("prop_hat", "head", Vector((0, 1.4 * s * CM, 5.2 * s * CM)), Vector((0, 1.4 * s * CM, 7.2 * s * CM))),
    ]

    for i in range(N_ARMS):
        joints = arm_joints_cm(i, s)
        # Subdivide into 9 smooth path points for tapered tube
        pts = []
        rads = []
        base_r = [1.05, 0.84, 0.62, 0.38, 0.16]
        for k in range(len(joints) - 1):
            p0, p1 = joints[k], joints[k + 1]
            r0, r1 = base_r[k] * s * CM, base_r[k + 1] * s * CM
            steps = 2
            for st in range(steps):
                t = st / steps
                pts.append(p0.lerp(p1, t))
                rads.append(r0 + (r1 - r0) * t)
        pts.append(joints[-1])
        rads.append(base_r[-1] * s * CM)

        arm_obj = add_tapered_tube(f"Arm_{i}", pts, rads, circ=8)
        paint_belly_faces(arm_obj, mats["body"], mats["belly"])

        bnames = [f"arm{i}_seg0", f"arm{i}_seg1", f"arm{i}_seg2", f"arm{i}_tip"]
        parent = "body"
        for k, bn in enumerate(bnames):
            bones.append((bn, parent, joints[k], joints[k + 1]))
            parent = bn
        skin_arm_mesh(arm_obj, bnames, joints)
        parts.append(arm_obj)

        # Two cute accent dots along top of each arm
        for dk, u in enumerate((0.35, 0.62)):
            idx_p = int(u * (len(pts) - 1))
            dot_pos = pts[idx_p] + Vector((0, 0, rads[idx_p] * 0.88))
            dot = add_sphere(
                f"ArmDot_{i}_{dk}",
                rads[idx_p] * 0.34,
                dot_pos,
                scale=(1.0, 1.0, 0.45),
                segs=8,
                rings=6,
            )
            set_mat(dot, mats["accent"])
            assign_group(dot, bnames[min(dk + 1, 2)], 1.0)
            parts.append(dot)

    return parts, bones


def add_biome_props(cfg, mats, parts):
    """Add iconic Aussie biome accessories to give each NPC an unmistakable silhouette."""
    s = cfg["scale"]
    style = cfg["prop_style"]

    if style == "ocean":
        # Coral Crown + Gleaming Pearl + Kelp Satchel
        # Crown band on mantle top
        band = add_torus(
            "CoralBand",
            1.75 * s * CM,
            0.28 * s * CM,
            (0.0, 1.35 * s * CM, 5.75 * s * CM),
            rot=(math.radians(18), 0, 0),
            maj_segs=18,
            min_segs=8,
        )
        set_mat(band, mats["trim"])
        assign_group(band, "prop_hat", 1.0)
        parts.append(band)

        # 5 branching coral antlers around crown
        for k in range(5):
            ang = math.radians(-65 + k * 32.5)
            bx = math.sin(ang) * 1.55 * s * CM
            by = (1.35 - math.cos(ang) * 1.25) * s * CM
            bz = 5.85 * s * CM
            h = (1.95 if k == 2 else 1.55) * s * CM
            stem = add_cone(
                f"CoralStem_{k}",
                0.28 * s * CM,
                0.15 * s * CM,
                h,
                (bx, by, bz + h * 0.45),
                rot=(math.radians(-12), math.sin(ang) * 0.35, 0),
                verts=10,
            )
            set_mat(stem, mats["propA"])
            assign_group(stem, "prop_hat", 1.0)
            parts.append(stem)
            # Rounded coral tip bulb
            tip = add_sphere(
                f"CoralTip_{k}",
                0.24 * s * CM,
                (bx + math.sin(ang) * 0.35 * s * CM, by - 0.15 * s * CM, bz + h * 0.92),
                segs=10,
                rings=6,
            )
            set_mat(tip, mats["propA"])
            assign_group(tip, "prop_hat", 1.0)
            parts.append(tip)

        # Big gleaming central pearl
        pearl = add_sphere(
            "CrownPearl",
            0.68 * s * CM,
            (0.0, 0.05 * s * CM, 5.95 * s * CM),
            segs=14,
            rings=10,
        )
        set_mat(pearl, mats["propB"])
        assign_group(pearl, "prop_hat", 1.0)
        parts.append(pearl)

        # Woven kelp satchel slung on right side of mantle
        bag = add_sphere(
            "KelpSatchel",
            1.15 * s * CM,
            (2.55 * s * CM, 1.45 * s * CM, 2.35 * s * CM),
            scale=(0.62, 1.05, 0.92),
            rot=(0, math.radians(15), math.radians(-18)),
            segs=12,
            rings=8,
        )
        set_mat(bag, mats["propC"])
        assign_group(bag, "head", 1.0)
        parts.append(bag)
        clasp = add_sphere(
            "SatchelPearl",
            0.30 * s * CM,
            (3.15 * s * CM, 1.35 * s * CM, 2.45 * s * CM),
            segs=10,
            rings=6,
        )
        set_mat(clasp, mats["propB"])
        assign_group(clasp, "head", 1.0)
        parts.append(clasp)

    elif style == "shore":
        # Aussie Surf Lifesaver Quartered Cap + Round Shell Sunglasses + Zinc Nose Dab
        # Cap dome (split into two contrasting halves via offset shells/panels)
        cap_y = 1.20 * s * CM
        cap_z = 5.45 * s * CM
        dome_red = add_sphere(
            "CapRed",
            2.05 * s * CM,
            (0.0, cap_y, cap_z),
            scale=(1.02, 1.08, 0.72),
            rot=(math.radians(18), 0, 0),
            segs=16,
            rings=10,
        )
        set_mat(dome_red, mats["propA"])
        assign_group(dome_red, "prop_hat", 1.0)
        parts.append(dome_red)

        # Yellow cross-stripe panels on cap
        stripe = add_sphere(
            "CapYellowBand",
            2.08 * s * CM,
            (0.0, cap_y, cap_z + 0.06 * s * CM),
            scale=(0.46, 1.10, 0.73),
            rot=(math.radians(18), 0, 0),
            segs=14,
            rings=10,
        )
        set_mat(stripe, mats["propB"])
        assign_group(stripe, "prop_hat", 1.0)
        parts.append(stripe)

        # Cap visor brim
        visor = add_sphere(
            "CapVisor",
            1.65 * s * CM,
            (0.0, -0.55 * s * CM, 5.15 * s * CM),
            scale=(1.15, 0.85, 0.16),
            rot=(math.radians(8), 0, 0),
            segs=14,
            rings=6,
        )
        set_mat(visor, mats["propC"])
        assign_group(visor, "prop_hat", 1.0)
        parts.append(visor)

        # Cap top button
        btn = add_sphere(
            "CapButton",
            0.34 * s * CM,
            (0.0, cap_y + 0.45 * s * CM, cap_z + 1.40 * s * CM),
            segs=10,
            rings=6,
        )
        set_mat(btn, mats["propB"])
        assign_group(btn, "prop_hat", 1.0)
        parts.append(btn)

        # Cool sunglasses perched just above eyes on brow
        for side in (-1, 1):
            rim = add_torus(
                f"ShadeRim_{side}",
                0.76 * s * CM,
                0.14 * s * CM,
                (side * 1.45 * s * CM, -1.75 * s * CM, 4.18 * s * CM),
                rot=(math.radians(72), 0, side * math.radians(18)),
                maj_segs=16,
                min_segs=6,
            )
            set_mat(rim, mats["propB"])
            assign_group(rim, "head", 1.0)
            parts.append(rim)
            lens = add_cyl(
                f"ShadeLens_{side}",
                0.68 * s * CM,
                0.12 * s * CM,
                (side * 1.45 * s * CM, -1.75 * s * CM, 4.18 * s * CM),
                rot=(math.radians(72), 0, side * math.radians(18)),
                verts=14,
            )
            set_mat(lens, mats["propC"])
            assign_group(lens, "head", 1.0)
            parts.append(lens)
        bridge = add_cyl(
            "ShadeBridge",
            0.12 * s * CM,
            1.4 * s * CM,
            (0.0, -1.92 * s * CM, 4.22 * s * CM),
            rot=(0, math.radians(90), 0),
            verts=8,
        )
        set_mat(bridge, mats["propB"])
        assign_group(bridge, "head", 1.0)
        parts.append(bridge)

        # Cute white zinc-cream dab on snout
        zinc = add_sphere(
            "ZincDab",
            0.46 * s * CM,
            (0.0, -2.95 * s * CM, 2.35 * s * CM),
            scale=(1.2, 0.45, 0.65),
            segs=10,
            rings=6,
        )
        set_mat(zinc, mats["highlight"])
        assign_group(zinc, "head", 1.0)
        parts.append(zinc)

    elif style == "town":
        # Wide Aussie Backyard Straw Hat + Red Bandana + Chunky Tinkerer Wrench
        hat_y = 1.35 * s * CM
        hat_z = 5.55 * s * CM
        brim = add_cyl(
            "StrawBrim",
            3.35 * s * CM,
            0.24 * s * CM,
            (0.0, hat_y, hat_z),
            scale=(1.05, 1.02, 1.0),
            rot=(math.radians(16), 0, 0),
            verts=20,
        )
        set_mat(brim, mats["propA"])
        assign_group(brim, "prop_hat", 1.0)
        parts.append(brim)

        crown = add_cone(
            "StrawCrown",
            1.88 * s * CM,
            1.45 * s * CM,
            1.75 * s * CM,
            (0.0, hat_y + 0.25 * s * CM, hat_z + 0.92 * s * CM),
            rot=(math.radians(16), 0, 0),
            verts=18,
        )
        set_mat(crown, mats["propA"])
        assign_group(crown, "prop_hat", 1.0)
        parts.append(crown)

        ribbon = add_torus(
            "HatRibbon",
            1.85 * s * CM,
            0.22 * s * CM,
            (0.0, hat_y + 0.08 * s * CM, hat_z + 0.34 * s * CM),
            rot=(math.radians(16), 0, 0),
            maj_segs=18,
            min_segs=6,
        )
        set_mat(ribbon, mats["propB"])
        assign_group(ribbon, "prop_hat", 1.0)
        parts.append(ribbon)

        # Red bandana around lower collar
        bandana = add_torus(
            "Bandana",
            2.38 * s * CM,
            0.34 * s * CM,
            (0.0, -0.35 * s * CM, 1.48 * s * CM),
            rot=(math.radians(8), 0, 0),
            maj_segs=18,
            min_segs=8,
        )
        set_mat(bandana, mats["propB"])
        assign_group(bandana, "body", 1.0)
        parts.append(bandana)

        knot = add_cone(
            "BandanaKnot",
            0.62 * s * CM,
            0.12 * s * CM,
            1.15 * s * CM,
            (0.0, -2.75 * s * CM, 1.25 * s * CM),
            rot=(math.radians(150), 0, 0),
            verts=8,
        )
        set_mat(knot, mats["propB"])
        assign_group(knot, "body", 1.0)
        parts.append(knot)

        # Chunky soft-toon wrench held on front-right tentacle (arm0)
        j0 = arm_joints_cm(0, s)[2]
        shaft = add_cyl(
            "WrenchShaft",
            0.22 * s * CM,
            2.9 * s * CM,
            j0 + Vector((0.35 * s * CM, -0.35 * s * CM, 1.45 * s * CM)),
            rot=(math.radians(18), math.radians(-22), 0),
            verts=10,
        )
        set_mat(shaft, mats["propC"])
        assign_group(shaft, "arm0_seg2", 1.0)
        parts.append(shaft)
        head_w = add_torus(
            "WrenchHead",
            0.55 * s * CM,
            0.20 * s * CM,
            j0 + Vector((-0.15 * s * CM, -0.82 * s * CM, 2.80 * s * CM)),
            rot=(math.radians(75), math.radians(-22), 0),
            maj_segs=14,
            min_segs=6,
        )
        set_mat(head_w, mats["propC"])
        assign_group(head_w, "arm0_seg2", 1.0)
        parts.append(head_w)

    elif style == "bush":
        # Bush Ranger Hat + Golden Wattle Sprig + Gum-Leaf Capelet
        hat_y = 1.30 * s * CM
        hat_z = 5.55 * s * CM
        brim = add_cyl(
            "RangerBrim",
            3.10 * s * CM,
            0.24 * s * CM,
            (0.0, hat_y, hat_z),
            scale=(1.04, 1.06, 1.0),
            rot=(math.radians(17), 0, 0),
            verts=20,
        )
        set_mat(brim, mats["propA"])
        assign_group(brim, "prop_hat", 1.0)
        parts.append(brim)

        crown = add_cone(
            "RangerCrown",
            1.85 * s * CM,
            1.15 * s * CM,
            2.05 * s * CM,
            (0.0, hat_y + 0.30 * s * CM, hat_z + 1.05 * s * CM),
            rot=(math.radians(17), 0, 0),
            verts=16,
        )
        set_mat(crown, mats["propA"])
        assign_group(crown, "prop_hat", 1.0)
        parts.append(crown)

        band = add_torus(
            "RangerBand",
            1.82 * s * CM,
            0.22 * s * CM,
            (0.0, hat_y + 0.08 * s * CM, hat_z + 0.34 * s * CM),
            rot=(math.radians(17), 0, 0),
            maj_segs=18,
            min_segs=6,
        )
        set_mat(band, mats["propC"])
        assign_group(band, "prop_hat", 1.0)
        parts.append(band)

        # Golden wattle puffs tucked into the right side of the hatband
        for k, (wx, wy, wz) in enumerate([(1.95, 0.75, 6.25), (2.25, 0.45, 6.72), (1.72, 0.35, 6.82)]):
            puff = add_sphere(
                f"WattlePuff_{k}",
                0.38 * s * CM,
                (wx * s * CM, wy * s * CM, wz * s * CM),
                segs=10,
                rings=6,
            )
            set_mat(puff, mats["propB"])
            assign_group(puff, "prop_hat", 1.0)
            parts.append(puff)

        # Gum-leaf capelet draped over the back of the mantle (3 soft leaf petals)
        for k, ang_deg in enumerate((-32, 0, 32)):
            ang = math.radians(ang_deg)
            lx = math.sin(ang) * 2.15 * s * CM
            ly = (3.45 - abs(ang_deg) * 0.015) * s * CM
            lz = 2.65 * s * CM
            leaf = add_sphere(
                f"CapeLeaf_{k}",
                1.45 * s * CM,
                (lx, ly, lz),
                scale=(0.68, 0.25, 1.35),
                rot=(math.radians(-28), 0, ang),
                segs=12,
                rings=8,
            )
            set_mat(leaf, mats["propC"])
            assign_group(leaf, "head", 1.0)
            parts.append(leaf)

    elif style == "outback":
        # Aussie Akubra Slouch Hat (side pinned up!) + Turquoise Explorer Goggles + Swag Roll
        hat_y = 1.35 * s * CM
        hat_z = 5.55 * s * CM
        # Main brim
        brim = add_cyl(
            "SlouchBrim",
            3.35 * s * CM,
            0.24 * s * CM,
            (0.0, hat_y, hat_z),
            scale=(1.08, 1.04, 1.0),
            rot=(math.radians(16), math.radians(-8), 0),
            verts=20,
        )
        set_mat(brim, mats["propA"])
        assign_group(brim, "prop_hat", 1.0)
        parts.append(brim)

        # Turned-up left brim flap + brass pin badge
        flap = add_sphere(
            "SlouchFlap",
            1.45 * s * CM,
            (-2.35 * s * CM, hat_y - 0.15 * s * CM, hat_z + 0.95 * s * CM),
            scale=(0.24, 1.15, 0.92),
            rot=(math.radians(16), math.radians(18), 0),
            segs=12,
            rings=8,
        )
        set_mat(flap, mats["propA"])
        assign_group(flap, "prop_hat", 1.0)
        parts.append(flap)

        badge = add_sphere(
            "SlouchBadge",
            0.36 * s * CM,
            (-2.55 * s * CM, hat_y - 0.15 * s * CM, hat_z + 0.95 * s * CM),
            scale=(0.55, 1.0, 1.0),
            segs=10,
            rings=6,
        )
        set_mat(badge, mats["propC"])
        assign_group(badge, "prop_hat", 1.0)
        parts.append(badge)

        crown = add_cone(
            "SlouchCrown",
            1.90 * s * CM,
            1.38 * s * CM,
            1.95 * s * CM,
            (0.0, hat_y + 0.25 * s * CM, hat_z + 0.95 * s * CM),
            rot=(math.radians(16), math.radians(-8), 0),
            verts=18,
        )
        set_mat(crown, mats["propA"])
        assign_group(crown, "prop_hat", 1.0)
        parts.append(crown)

        # Explorer goggles strapped across front of hat crown
        for side in (-1, 1):
            g_rim = add_torus(
                f"GoggleRim_{side}",
                0.68 * s * CM,
                0.18 * s * CM,
                (side * 0.98 * s * CM, -0.35 * s * CM, hat_z + 0.72 * s * CM),
                rot=(math.radians(78), 0, side * math.radians(22)),
                maj_segs=14,
                min_segs=6,
            )
            set_mat(g_rim, mats["propC"])
            assign_group(g_rim, "prop_hat", 1.0)
            parts.append(g_rim)
            g_lens = add_sphere(
                f"GoggleLens_{side}",
                0.60 * s * CM,
                (side * 0.98 * s * CM, -0.35 * s * CM, hat_z + 0.72 * s * CM),
                scale=(1.0, 0.45, 1.0),
                rot=(math.radians(-12), 0, side * math.radians(22)),
                segs=12,
                rings=8,
            )
            set_mat(g_lens, mats["propB"])
            assign_group(g_lens, "prop_hat", 1.0)
            parts.append(g_lens)

        # Rolled swag pack on back of mantle
        swag = add_cyl(
            "SwagRoll",
            0.85 * s * CM,
            3.10 * s * CM,
            (0.0, 4.35 * s * CM, 2.35 * s * CM),
            rot=(0, math.radians(90), 0),
            verts=14,
        )
        set_mat(swag, mats["propC"])
        assign_group(swag, "head", 1.0)
        parts.append(swag)

    elif style == "waste":
        # Glowing Crystal Visor + Antenna Coil + Crystal Alembic Backpack
        # Sleek visor band across brow
        visor_frame = add_torus(
            "VisorFrame",
            2.15 * s * CM,
            0.26 * s * CM,
            (0.0, 0.15 * s * CM, 4.35 * s * CM),
            rot=(math.radians(18), 0, 0),
            maj_segs=18,
            min_segs=6,
        )
        set_mat(visor_frame, mats["propA"])
        assign_group(visor_frame, "prop_hat", 1.0)
        parts.append(visor_frame)

        # Glowing visor shield in front
        visor_glass = add_sphere(
            "VisorGlass",
            1.95 * s * CM,
            (0.0, -1.05 * s * CM, 4.32 * s * CM),
            scale=(1.12, 0.52, 0.34),
            rot=(math.radians(14), 0, 0),
            segs=16,
            rings=8,
        )
        set_mat(visor_glass, mats["propB"])
        assign_group(visor_glass, "prop_hat", 1.0)
        parts.append(visor_glass)

        # Little sensor antenna on top of mantle
        ant_stem = add_cyl(
            "AntStem",
            0.14 * s * CM,
            1.85 * s * CM,
            (0.75 * s * CM, 1.45 * s * CM, 6.25 * s * CM),
            rot=(0, math.radians(14), 0),
            verts=8,
        )
        set_mat(ant_stem, mats["propA"])
        assign_group(ant_stem, "prop_hat", 1.0)
        parts.append(ant_stem)
        ant_orb = add_sphere(
            "AntOrb",
            0.42 * s * CM,
            (0.98 * s * CM, 1.45 * s * CM, 7.20 * s * CM),
            segs=12,
            rings=8,
        )
        set_mat(ant_orb, mats["propC"])
        assign_group(ant_orb, "prop_hat", 1.0)
        parts.append(ant_orb)

        # Crystal cluster sprouting from mantle crest / alchemy pack
        crystals = [
            (0.0, 1.65, 6.75, 0.62, 2.65, (0.12, 0.0, 0.0), "propB"),
            (-1.15, 1.95, 6.30, 0.48, 2.10, (0.18, -0.38, 0.0), "propC"),
            (1.05, 2.05, 6.15, 0.46, 1.95, (0.18, 0.38, 0.0), "propB"),
        ]
        for k, (cx, cy, cz, cr, ch, crot, mkey) in enumerate(crystals):
            crys = add_cone(
                f"Crystal_{k}",
                cr * s * CM,
                0.08 * s * CM,
                ch * s * CM,
                (cx * s * CM, cy * s * CM, cz * s * CM),
                rot=crot,
                verts=6,
            )
            set_mat(crys, mats[mkey])
            assign_group(crys, "prop_hat", 1.0)
            parts.append(crys)

        # Alchemy flask strapped to back
        flask = add_sphere(
            "AlchemyFlask",
            1.15 * s * CM,
            (0.0, 4.45 * s * CM, 2.85 * s * CM),
            scale=(1.0, 0.85, 1.15),
            segs=12,
            rings=8,
        )
        set_mat(flask, mats["propA"])
        assign_group(flask, "head", 1.0)
        parts.append(flask)
        flask_glow = add_sphere(
            "AlchemyGlow",
            0.82 * s * CM,
            (0.0, 4.75 * s * CM, 2.85 * s * CM),
            segs=10,
            rings=6,
        )
        set_mat(flask_glow, mats["propC"])
        assign_group(flask_glow, "head", 1.0)
        parts.append(flask_glow)


def join_objects(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def triangle_count(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def build_armature(bones):
    arm_data = bpy.data.armatures.new("NpcArmature")
    arm = bpy.data.objects.new("NpcArmature", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb_map = {}
    for name, parent_name, head, tail in bones:
        eb = arm_data.edit_bones.new(name)
        eb.head = head
        eb.tail = tail
        if (eb.tail - eb.head).length < 1e-4:
            eb.tail = eb.head + Vector((0, 0, 0.01))
        if parent_name and parent_name in eb_map:
            eb.parent = eb_map[parent_name]
        eb_map[name] = eb
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm


def bind_mesh(mesh, arm):
    mesh.parent = arm
    mod = mesh.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True


def ensure_action(arm, name, frame_end):
    act = bpy.data.actions.new(name=name)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = frame_end
    return act


def push_nla(arm, action, name):
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = None
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.name = name
    strip.action_frame_start = 0
    strip.action_frame_end = action.frame_range[1]


def zero_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)


def key_pose(pb, frame, loc=None, rot=None, scale=None):
    if loc is not None:
        pb.location = loc
        pb.keyframe_insert("location", frame=frame)
    if rot is not None:
        pb.rotation_euler = rot
        pb.keyframe_insert("rotation_euler", frame=frame)
    if scale is not None:
        pb.scale = scale
        pb.keyframe_insert("scale", frame=frame)


def animate_idle(arm, s):
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    zero_pose(arm)
    pb_body = arm.pose.bones["body"]
    pb_head = arm.pose.bones["head"]
    pb_hat = arm.pose.bones["prop_hat"]

    for f in (0, 18, 36, 54, IDLE_FRAMES):
        ph = 2.0 * math.pi * f / IDLE_FRAMES
        bob = math.sin(ph) * 0.14 * s * CM
        sway = math.sin(ph) * 0.045
        tilt = math.cos(ph) * 0.035
        key_pose(pb_body, f, loc=(0, 0, bob), rot=(tilt * 0.5, sway * 0.5, 0))
        key_pose(pb_head, f, rot=(tilt, sway, 0), scale=(1.0 + math.sin(ph) * 0.025, 1.0 - math.sin(ph) * 0.015, 1.0 + math.sin(ph) * 0.025))
        key_pose(pb_hat, f, rot=(tilt * 0.6, sway * 0.8, 0))
        for i in range(N_ARMS):
            aph = ph + i * 0.78
            for k, bn in enumerate((f"arm{i}_seg0", f"arm{i}_seg1", f"arm{i}_seg2", f"arm{i}_tip")):
                pb = arm.pose.bones[bn]
                curl = math.sin(aph - k * 0.5) * (0.04 + k * 0.035)
                key_pose(pb, f, rot=(curl, 0, math.cos(aph) * 0.03))
    push_nla(arm, act, "idle")


def animate_talk(arm, s):
    act = ensure_action(arm, "talk", TALK_FRAMES)
    zero_pose(arm)
    pb_body = arm.pose.bones["body"]
    pb_head = arm.pose.bones["head"]
    pb_hat = arm.pose.bones["prop_hat"]

    for f in (0, 9, 18, 27, TALK_FRAMES):
        ph = 2.0 * math.pi * f / TALK_FRAMES
        bob = abs(math.sin(ph)) * 0.24 * s * CM
        nod = math.sin(ph * 2.0) * 0.10
        yaw = math.sin(ph) * 0.14
        key_pose(pb_body, f, loc=(0, 0, bob), rot=(0, 0, yaw * 0.4))
        key_pose(pb_head, f, rot=(nod, yaw * 0.3, yaw), scale=(1.0 + abs(math.sin(ph)) * 0.04, 1.0, 1.0 + abs(math.sin(ph)) * 0.04))
        key_pose(pb_hat, f, rot=(nod * 0.7, 0, 0))
        for i in range(N_ARMS):
            front = i in (0, 7)
            aph = ph + (0.0 if i == 0 else math.pi if i == 7 else i * 0.7)
            for k, bn in enumerate((f"arm{i}_seg0", f"arm{i}_seg1", f"arm{i}_seg2", f"arm{i}_tip")):
                pb = arm.pose.bones[bn]
                amp = (0.18 + k * 0.08) if front else (0.05 + k * 0.03)
                lift = (math.sin(aph) * 0.5 + 0.5) * amp if front else math.sin(aph) * amp
                key_pose(pb, f, rot=(-lift, 0, math.cos(aph) * 0.06))
    push_nla(arm, act, "talk")


def animate_celebrate(arm, s):
    act = ensure_action(arm, "celebrate", CELEB_FRAMES)
    zero_pose(arm)
    pb_root = arm.pose.bones["root"]
    pb_head = arm.pose.bones["head"]
    pb_hat = arm.pose.bones["prop_hat"]

    frames = [0, 6, 12, 16, 22, 27, CELEB_FRAMES]
    for f in frames:
        u = f / CELEB_FRAMES
        # Happy hop peak around u = 0.45
        hop = max(0.0, math.sin(u * math.pi)) ** 1.2 * 2.2 * s * CM
        squash = 1.0 - 0.10 * math.sin(u * 2.0 * math.pi)
        wiggle = math.sin(u * 4.0 * math.pi) * 0.18
        key_pose(pb_root, f, loc=(0, 0, hop), rot=(0, 0, wiggle))
        key_pose(pb_head, f, rot=(-0.18 * math.sin(u * math.pi), 0, wiggle * 0.6), scale=(1.0 / math.sqrt(squash), 1.0 / math.sqrt(squash), squash))
        key_pose(pb_hat, f, loc=(0, 0, hop * 0.18), rot=(-0.12 * math.sin(u * math.pi), 0, 0))
        for i in range(N_ARMS):
            wave = math.sin(u * math.pi) * 0.42 + math.sin(u * 4.0 * math.pi + i) * 0.12
            for k, bn in enumerate((f"arm{i}_seg0", f"arm{i}_seg1", f"arm{i}_seg2", f"arm{i}_tip")):
                pb = arm.pose.bones[bn]
                key_pose(pb, f, rot=(-wave * (0.6 + k * 0.25), 0, 0))
    push_nla(arm, act, "celebrate")


def export_glb(path: Path, arm):
    path.parent.mkdir(parents=True, exist_ok=True)
    if arm and arm.animation_data:
        arm.animation_data.action = None
        arm.animation_data.use_nla = True
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_copyright="Octoventure",
        use_selection=False,
        use_visible=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_skins=True,
        export_all_influences=False,
        export_morph=False,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_nla_strips=True,
        export_def_bones=False,
        export_anim_single_armature=True,
        export_reset_pose_bones=True,
        export_optimize_animation_size=True,
        export_force_sampling=False,
        export_bake_animation=False,
        export_rest_position_armature=True,
        export_draco_mesh_compression_enable=False,
        export_extras=False,
        export_action_filter=False,
        export_extra_animations=True,
    )


def render_preview(arm, out_path: Path, s: float):
    scene = bpy.context.scene
    vs = scene.view_settings
    for name in ("Standard", "Khronos PBR Neutral", "AgX"):
        try:
            vs.view_transform = name
            break
        except Exception:
            continue
    vs.exposure = 0.18
    vs.gamma = 1.0

    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 560
    scene.render.resolution_y = 560
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True

    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_shadows = False
    shading.show_cavity = False
    shading.use_world_space_lighting = True
    if hasattr(shading, "studio_light"):
        for cand in ("outdoor.sl", "plain.sl", "studio.sl", "Default"):
            try:
                shading.studio_light = cand
                break
            except Exception:
                pass

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50
    cam_data.clip_start = 0.001
    cam_data.clip_end = 20
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector((13.4 * s, -20.5 * s, 11.5 * s)) * CM
    look = Vector((0.0, 0.3 * s, 3.5 * s)) * CM
    cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()

    if arm.animation_data:
        arm.animation_data.use_nla = False
        arm.animation_data.action = bpy.data.actions.get("idle")
    scene.frame_set(12)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)

    # Restore for export
    if arm.animation_data:
        arm.animation_data.action = None
        arm.animation_data.use_nla = True
    bpy.data.objects.remove(cam, do_unlink=True)


def inspect_glb(path: Path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise SystemExit(f"not a GLB: {path}")
    chunk_len, chunk_type = struct.unpack_from("<I4s", data, 12)
    gltf = json.loads(data[20 : 20 + chunk_len])
    tris = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            acc = gltf["accessors"][prim["indices"]]
            tris += acc["count"] // 3
    anims = [a["name"] for a in gltf.get("animations", [])]
    skins = gltf.get("skins", [])
    joints = len(skins[0].get("joints", [])) if skins else 0
    mats = [m["name"] for m in gltf.get("materials", [])]
    return {
        "file": path.name,
        "bytes": path.stat().st_size,
        "triangles": tris,
        "animations": anims,
        "joints": joints,
        "materials": mats,
    }


def build_contact_sheet(entries):
    """Compose a labelled 3x2 high-contrast contact sheet PNG using PIL."""
    helper = r"""
import json, sys
from PIL import Image, ImageDraw, ImageFont

entries = json.loads(sys.argv[1])
out_path = sys.argv[2]

cell_w, cell_h = 560, 620
cols, rows = 3, 2
pad = 24
title_h = 74
W = cols * cell_w + (cols + 1) * pad
H = title_h + rows * cell_h + (rows + 1) * pad

canvas = Image.new("RGB", (W, H), (242, 234, 218))
draw = ImageDraw.Draw(canvas)

def load_font(sz):
    for p in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()

f_title = load_font(34)
f_label = load_font(22)
f_sub = load_font(16)

draw.text((pad, 20), "Octoventure — Biome Octopus NPCs (6 Bands)", fill=(34, 42, 54), font=f_title)

for idx, e in enumerate(entries):
    r, c = divmod(idx, cols)
    x0 = pad + c * (cell_w + pad)
    y0 = title_h + pad + r * (cell_h + pad)
    # Card background
    draw.rounded_rectangle([x0, y0, x0 + cell_w, y0 + cell_h], radius=18, fill=(252, 248, 240), outline=(210, 198, 178), width=2)
    im = Image.open(e["preview"]).convert("RGBA")
    bg = Image.new("RGBA", im.size, (252, 248, 240, 255))
    comp = Image.alpha_composite(bg, im).convert("RGB")
    canvas.paste(comp, (x0, y0))
    # Footer bar
    draw.line([(x0 + 16, y0 + 556), (x0 + cell_w - 16, y0 + 556)], fill=(224, 214, 196), width=2)
    draw.text((x0 + 18, y0 + 564), e["title"], fill=(28, 36, 48), font=f_label)
    meta = f"{e['file']}  •  {e['triangles']} tris  •  {e['bytes']//1024} KB"
    draw.text((x0 + 18, y0 + 592), meta, fill=(92, 98, 108), font=f_sub)

canvas.save(out_path, "PNG")
print("contact_sheet:", out_path)
"""
    subprocess.check_call(["/usr/bin/python3", "-c", helper, json.dumps(entries), str(CONTACT_SHEET)])


def main():
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    summary = []
    for cfg in NPCS:
        clear_scene()
        mats = {}
        for k, h in cfg["colors"].items():
            em = 0.45 if (cfg["id"] == "waste" and k in ("propB", "propC")) or k == "highlight" else 0.0
            rough = 0.22 if k in ("eye", "highlight", "propB") else 0.55
            mats[k] = make_mat(k, h, roughness=rough, emission=em)

        parts, bones = build_base_octopus(cfg, mats)
        add_biome_props(cfg, mats, parts)
        mesh = join_objects(f"NpcOctopus_{cfg['id']}", parts)
        arm = build_armature(bones)
        bind_mesh(mesh, arm)

        animate_idle(arm, cfg["scale"])
        animate_talk(arm, cfg["scale"])
        animate_celebrate(arm, cfg["scale"])

        preview_path = PREVIEW_DIR / f"{cfg['id']}.png"
        render_preview(arm, preview_path, cfg["scale"])

        out_glb = MODELS_DIR / cfg["file"]
        export_glb(out_glb, arm)
        rep = inspect_glb(out_glb)
        rep["title"] = cfg["title"]
        rep["band"] = cfg["band"]
        rep["preview"] = str(preview_path)
        summary.append(rep)
        print(f"BUILT {cfg['file']}: {rep['triangles']} tris, {rep['bytes']} bytes, anims={rep['animations']}")

    build_contact_sheet(summary)
    print("\n=== SUMMARY JSON ===")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)
