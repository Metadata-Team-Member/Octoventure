"""Build the Octoventure soft-toon Australian silver gull and export src/assets/models/seagull.glb.

Run from the repo with:
    blender -b --python tools/blender/seagull.py

Style
-----
Charming, sleek soft-toon silver gull (not blocky): crisp white head, neck,
breast, belly and tail; smooth pale silver-grey mantle and upper wings with
black wingtips carrying small white mirror spots; bright orange-red hooked
beak, legs and webbed feet; dark eyes with a pale eye-ring and a white catchlight.

Scale
-----
Authored in world units to match the old procedural gull in
src/entities/predators.js (about 1.56 u tall standing, ~1.95 u beak to tail).
The predator draws it at SIZE.gull = 1.15 like before.

Orientation
-----------
Blender +Z up, beak toward -Y. glTF export (export_yup=True) maps this to
+Y up and +Z forward, the same forward axis the procedural gull used.
Origin on the ground between the feet.

Animations (24 fps, looping)
----------------------------
- idle  (2.0 s): standing, breathing, small head bob and glance
- walk  (0.6 s): alternating steps with a head bob
- fly   (0.5 s): wings spread, one full wingbeat, legs tucked
- glide (1.2 s): wings spread and held, gentle dihedral sway, legs tucked
- swoop (0.6 s): wings swept back and partly bent, body pitched, legs down
"""

from __future__ import annotations

import json
import math
import shutil
import os
import sys
import struct
import subprocess
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
GLB_PATH = ROOT / "src" / "assets" / "models" / "seagull.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "seagull-preview.png"
# an optional second copy of the preview sheet: pass a path on the command line or set SEAGULL_PREVIEW
PREVIEW_EXTRA = os.environ.get("SEAGULL_PREVIEW") or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None) if "--" in sys.argv else os.environ.get("SEAGULL_PREVIEW")

WHITE = (1.0, 1.0, 0.99, 1.0)
SILVER = (0xB9 / 255, 0xC3 / 255, 0xCC / 255, 1.0)
SILVER_DARK = (0x9C / 255, 0xA8 / 255, 0xB3 / 255, 1.0)
BLACK = (0x1B / 255, 0x1D / 255, 0x22 / 255, 1.0)
ORANGE = (0xF2 / 255, 0x5A / 255, 0x1E / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
RING = (0xF3 / 255, 0xC9 / 255, 0xA8 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
WALK_FRAMES = 14
FLY_FRAMES = 12
GLIDE_FRAMES = 29
SWOOP_FRAMES = 14


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials,
                  bpy.data.actions, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for item in list(block):
            block.remove(item)
    scene = bpy.context.scene
    scene.frame_start = 0
    scene.frame_end = IDLE_FRAMES
    scene.render.fps = FPS


def make_mat(name, color, roughness=0.8, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = color
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = color if emission else (0, 0, 0, 1)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def set_material(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def apply_all(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.select_set(False)


def shade_smooth(obj):
    obj.data.shade_smooth() if hasattr(obj.data, "shade_smooth") else None


def add_sphere(name, loc, scale, segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=segments, ring_count=rings, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.location = loc
    apply_all(obj)
    shade_smooth(obj)
    return obj


def mesh_from_bm(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    shade_smooth(obj)
    return obj


def assign_group(obj, group_name):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def tube(name, pts, radii, sides=8, cap=True, flatten=None):
    """Smooth tube through points with per-point radius. Rings are perpendicular to the tangent."""
    pts = [Vector(p) for p in pts]
    bm = bmesh.new()
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        t.normalize()
        up = Vector((0, 0, 1))
        if abs(t.dot(up)) > 0.95:
            up = Vector((0, 1, 0))
        a = t.cross(up).normalized()
        b = t.cross(a).normalized()
        ring = []
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            off = a * (math.cos(ang) * radii[i]) + b * (math.sin(ang) * radii[i])
            if flatten:
                off = flatten(off, i)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return mesh_from_bm(name, bm)


def join_objects(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    obj.location = (0.0, 0.0, 0.0)
    return obj


def triangle_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


# ---------------------------------------------------------------------------
# Wing: folded along the flank, tip toward the tail (+Y). Built as a closed
# loft so it has a rounded leading edge and a thin trailing edge.
# ---------------------------------------------------------------------------
def wing_surface(s, u):
    """Centre line of the SPREAD wing at span fraction u (0 shoulder, 1 tip).
    Span runs outward along X, the chord runs front-to-back along Y, thickness is Z."""
    x = s * (0.20 + 1.30 * u)
    y = -0.06 + 0.10 * u + 0.10 * u * u
    z = 1.04 + 0.05 * math.sin(math.pi * u) - 0.02 * u
    return Vector((x, y, z))


def wing_chord(u):
    # broad gull wing: wide near the body, tapering toward the primaries
    return 0.50 * (1.0 - 0.45 * u * u) + 0.02


def build_wing(s, mats):
    nu, nv = 16, 6
    bm = bmesh.new()
    top = [[None] * (nv + 1) for _ in range(nu + 1)]
    bot = [[None] * (nv + 1) for _ in range(nu + 1)]
    for i in range(nu + 1):
        u = i / nu
        c = wing_surface(s, u)
        chord = wing_chord(u)
        tip_scale = 1.0
        if u > 0.86:
            tip_scale = max(0.35, math.sqrt(max(0.0, 1.0 - ((u - 0.86) / 0.14) ** 2)))
        # primaries sweep back toward the tip
        sweep = 0.22 * max(0.0, u - 0.55) / 0.45
        for j in range(nv + 1):
            t = j / nv  # 0 trailing edge (back), 1 leading edge (front)
            y = (0.42 - t) * chord * tip_scale + sweep
            # slight camber: middle of the chord a touch higher
            camber = 0.025 * math.sin(math.pi * t)
            thick = 0.05 * (0.30 + 0.70 * math.sin(math.pi * (0.1 + 0.9 * t))) * (1 - 0.45 * u) * tip_scale
            p = c + Vector((0.0, y, camber))
            top[i][j] = bm.verts.new(p + Vector((0.0, 0.0, thick)))
            bot[i][j] = bm.verts.new(p - Vector((0.0, 0.0, thick * 0.7)))
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
            bm.faces.new((bot[i][j], bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j]))
    for i in range(nu):
        bm.faces.new((top[i][0], bot[i][0], bot[i + 1][0], top[i + 1][0]))
        bm.faces.new((top[i][nv], top[i + 1][nv], bot[i + 1][nv], bot[i][nv]))
    for j in range(nv):
        bm.faces.new((top[0][j], top[0][j + 1], bot[0][j + 1], bot[0][j]))
        bm.faces.new((top[nu][j], bot[nu][j], bot[nu][j + 1], top[nu][j + 1]))
    obj = mesh_from_bm("wing", bm)
    for m in (mats["silver"], mats["black"], mats["white"], mats["silver_dark"]):
        obj.data.materials.append(m)
    tag = "L" if s > 0 else "R"
    g_in = obj.vertex_groups.new(name=f"wing_{tag}")
    g_out = obj.vertex_groups.new(name=f"wing_{tag}2")
    g_body = obj.vertex_groups.new(name="body")
    sh = wing_surface(s, 0.0)
    tip = wing_surface(s, 1.0)
    axis = (tip - sh)
    L2 = axis.length_squared
    for v in obj.data.vertices:
        u = max(0.0, min(1.0, (v.co - sh).dot(axis) / L2))
        wb = (0.10 - u) / 0.10 * 0.55 if u < 0.10 else 0.0
        wo = max(0.0, min(1.0, (u - 0.42) / 0.18))
        wi = 1.0 - wo
        g_body.add([v.index], wb, "REPLACE")
        g_in.add([v.index], wi * (1 - wb), "REPLACE")
        g_out.add([v.index], wo * (1 - wb), "REPLACE")
    for poly in obj.data.polygons:
        u = (poly.center - sh).dot(axis) / L2
        if u >= 0.80:
            poly.material_index = 1
        elif u >= 0.72:
            poly.material_index = 3
        else:
            poly.material_index = 0
    return obj


def mirror_spots(s, mats, group):
    parts = []
    for k, (u, dy) in enumerate(((0.86, 0.02), (0.93, -0.06))):
        c = wing_surface(s, u)
        sweep = 0.22 * max(0.0, u - 0.55) / 0.45
        r = 0.040 if k == 0 else 0.032
        for zs in (1, -1):
            q = Vector((c.x, c.y + dy + sweep, c.z + zs * 0.028))
            sp = add_sphere(f"mirror_{k}{zs}", q, (r, r * 0.8, 0.010), segments=8, rings=5)
            set_material(sp, mats["white"])
            assign_group(sp, group)
            parts.append(sp)
    return parts


def build_tail(mats):
    bm = bmesh.new()
    nu, nv = 8, 8
    top = [[None] * (nv + 1) for _ in range(nu + 1)]
    bot = [[None] * (nv + 1) for _ in range(nu + 1)]
    for i in range(nu + 1):
        u = i / nu
        y = 0.42 + 0.56 * u
        half_w = 0.10 + 0.13 * math.sin(min(1.0, u * 1.15) * math.pi * 0.5)
        # rounded end
        if u > 0.85:
            half_w *= math.sqrt(max(0.05, 1 - ((u - 0.85) / 0.15) ** 2)) * 0.9 + 0.1
        z = 0.99 - 0.05 * u
        th = 0.035 * (1 - 0.5 * u)
        for j in range(nv + 1):
            t = j / nv
            x = -half_w + 2 * half_w * t
            edge = 1 - (2 * t - 1) ** 2
            top[i][j] = bm.verts.new((x, y, z + th * (0.3 + 0.7 * edge)))
            bot[i][j] = bm.verts.new((x, y, z - th * (0.3 + 0.7 * edge)))
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
            bm.faces.new((bot[i][j], bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j]))
    for i in range(nu):
        bm.faces.new((top[i][0], bot[i][0], bot[i + 1][0], top[i + 1][0]))
        bm.faces.new((top[i][nv], top[i + 1][nv], bot[i + 1][nv], bot[i][nv]))
    for j in range(nv):
        bm.faces.new((top[0][j], top[0][j + 1], bot[0][j + 1], bot[0][j]))
        bm.faces.new((top[nu][j], bot[nu][j], bot[nu][j + 1], top[nu][j + 1]))
    obj = mesh_from_bm("tail", bm)
    set_material(obj, mats["white"])
    assign_group(obj, "tail")
    return obj


def build_foot(s, mats, group):
    tag = "L" if s > 0 else "R"
    parts = []
    cx = s * 0.12
    # web: flat fan from ankle toward front (-Y)
    bm = bmesh.new()
    ankle = Vector((cx, 0.03, 0.022))
    n = 12
    outline = []
    for k in range(n + 1):
        a = -math.pi * 0.42 + math.pi * 0.84 * k / n
        # front is -Y; scalloped front edge between three toes
        rad = 0.19
        scall = 1.0 - 0.10 * (0.5 + 0.5 * math.cos(a * 6.0)) if abs(a) < 1.2 else 1.0
        outline.append(Vector((cx + math.sin(a) * rad * 0.72 * scall, 0.03 - math.cos(a) * rad * scall, 0.0)))
    top_c = bm.verts.new(ankle + Vector((0, 0, 0.018)))
    bot_c = bm.verts.new(ankle + Vector((0, 0, 0.0)))
    top = [bm.verts.new(p + Vector((0, 0, 0.016))) for p in outline]
    bot = [bm.verts.new(p) for p in outline]
    for k in range(n):
        bm.faces.new((top_c, top[k], top[k + 1]))
        bm.faces.new((bot_c, bot[k + 1], bot[k]))
        bm.faces.new((top[k], bot[k], bot[k + 1], top[k + 1]))
    bm.faces.new((top_c, bot_c, bot[0], top[0]))
    bm.faces.new((top_c, top[-1], bot[-1], bot_c))
    web = mesh_from_bm(f"web_{tag}", bm)
    set_material(web, mats["orange"])
    assign_group(web, group)
    parts.append(web)
    # little hind toe
    hind = tube(f"hind_{tag}", [(cx, 0.03, 0.02), (cx, 0.08, 0.012)], [0.014, 0.008], sides=6)
    set_material(hind, mats["orange"])
    assign_group(hind, group)
    parts.append(hind)
    return parts


def build_meshes(mats):
    parts = []
    bones = []

    # Body: plump teardrop, fuller breast at the front.
    body = add_sphere("body", (0, 0.02, 0.92), (0.30, 0.60, 0.29), segments=20, rings=12)
    for v in body.data.vertices:
        # taper toward the tail
        ty = (v.co.y - 0.02) / 0.60
        if ty > 0:
            v.co.x = 0.02 * 0 + v.co.x * (1 - 0.35 * ty * ty)
            v.co.z = 0.92 + (v.co.z - 0.92) * (1 - 0.25 * ty * ty)
    body.data.materials.append(mats["white"])
    body.data.materials.append(mats["silver"])
    for poly in body.data.polygons:
        c = poly.center
        # mantle: upper back behind the neck
        mantle = c.z > 1.07 and c.y > -0.22 and c.y < 0.56
        poly.material_index = 1 if mantle else 0
    assign_group(body, "body")
    parts.append(body)
    bones.append(("root", None, (0, 0, 0), (0, 0, 0.25)))
    bones.append(("body", "root", (0, 0.05, 0.92), (0, -0.25, 0.98)))

    # Neck + head
    neck = tube("neck", [(0, -0.30, 1.02), (0, -0.40, 1.16), (0, -0.45, 1.30)], [0.20, 0.175, 0.17], sides=12)
    set_material(neck, mats["white"])
    assign_group(neck, "neck")
    parts.append(neck)
    bones.append(("neck", "body", (0, -0.30, 1.04), (0, -0.44, 1.28)))

    head = add_sphere("head", (0, -0.47, 1.36), (0.205, 0.225, 0.205), segments=18, rings=12)
    set_material(head, mats["white"])
    assign_group(head, "head")
    parts.append(head)
    bones.append(("head", "neck", (0, -0.44, 1.30), (0, -0.60, 1.42)))

    # Beak: orange-red, slightly down-curved hooked tip, with a small gonys bump.
    beak_pts = [(0, -0.62, 1.35), (0, -0.76, 1.345), (0, -0.88, 1.325), (0, -0.965, 1.29), (0, -1.005, 1.255)]
    beak = tube("beak", beak_pts, [0.062, 0.056, 0.048, 0.034, 0.006], sides=10)
    set_material(beak, mats["orange"])
    assign_group(beak, "head")
    parts.append(beak)
    # mouth line: a thin darker seam is skipped to keep it lean.

    # Eyes: pale eye-ring, dark eye, catchlight.
    for s, tag in ((1, "L"), (-1, "R")):
        ex = s * 0.168
        ring = add_sphere(f"ring_{tag}", (ex, -0.545, 1.395), (0.028, 0.062, 0.062), segments=12, rings=8)
        set_material(ring, mats["ring"])
        assign_group(ring, "head")
        parts.append(ring)
        eye = add_sphere(f"eye_{tag}", (s * 0.182, -0.548, 1.395), (0.030, 0.046, 0.046), segments=12, rings=8)
        set_material(eye, mats["eye"])
        assign_group(eye, "head")
        parts.append(eye)
        hl = add_sphere(f"hl_{tag}", (s * 0.205, -0.566, 1.414), (0.012, 0.016, 0.016), segments=8, rings=5)
        set_material(hl, mats["hilite"])
        assign_group(hl, "head")
        parts.append(hl)

    # Wings
    for s, tag in ((1, "L"), (-1, "R")):
        w = build_wing(s, mats)
        w.name = f"wing_{tag}"
        parts.append(w)
        parts.extend(mirror_spots(s, mats, f"wing_{tag}2"))
        sh = wing_surface(s, 0.0)
        mid = wing_surface(s, 0.5)
        tip = wing_surface(s, 1.0)
        bones.append((f"wing_{tag}", "body", tuple(sh), tuple(mid)))
        bones.append((f"wing_{tag}2", f"wing_{tag}", tuple(mid), tuple(tip)))

    parts.append(build_tail(mats))
    bones.append(("tail", "body", (0, 0.44, 0.99), (0, 0.96, 0.94)))

    # Legs
    for s, tag in ((1, "L"), (-1, "R")):
        x = s * 0.12
        leg = tube(f"leg_{tag}", [(x, 0.04, 0.70), (x, 0.02, 0.36), (x, 0.03, 0.03)], [0.036, 0.026, 0.024], sides=8)
        set_material(leg, mats["orange"])
        assign_group(leg, f"leg_{tag}")
        parts.append(leg)
        parts.extend(build_foot(s, mats, f"foot_{tag}"))
        bones.append((f"leg_{tag}", "body", (x, 0.04, 0.70), (x, 0.03, 0.03)))
        bones.append((f"foot_{tag}", f"leg_{tag}", (x, 0.03, 0.03), (x, -0.15, 0.01)))
    return parts, bones


def build_armature(bones):
    data = bpy.data.armatures.new("GullArmature")
    arm = bpy.data.objects.new("GullArmature", data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    edit = {}
    for name, parent, head, tail in bones:
        eb = data.edit_bones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        edit[name] = eb
    for name, parent, _h, _t in bones:
        if parent:
            edit[name].parent = edit[parent]
            edit[name].use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def bind(mesh, arm):
    mesh.parent = arm
    mod = mesh.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True
    mod.use_bone_envelopes = False


def ensure_action(arm, name, frame_end):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    if hasattr(action, "use_frame_range"):
        action.use_frame_range = True
        action.frame_start = 0
        action.frame_end = frame_end
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = action
    if hasattr(action, "slots"):
        try:
            if len(action.slots) == 0:
                action.slots.new(id_type="OBJECT", name=arm.name)
            if hasattr(arm.animation_data, "action_slot") and action.slots:
                arm.animation_data.action_slot = action.slots[0]
        except Exception as exc:
            print("action slot note:", exc)
    return action


def zero_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)


def key_euler(pb, frame, euler, mode="XYZ"):
    pb.rotation_mode = mode
    pb.rotation_euler = euler
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def key_loc(pb, frame, loc):
    pb.location = loc
    pb.keyframe_insert(data_path="location", frame=frame)


def push_nla(arm, action, name):
    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == name:
            arm.animation_data.nla_tracks.remove(tr)
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, int(action.frame_range[0]), action)
    strip.action = action


def r(deg):
    return math.radians(deg)


def pose_mode(arm):
    if arm.animation_data:
        arm.animation_data.use_nla = False
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    zero_pose(arm)
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=0)
        pb.keyframe_insert(data_path="location", frame=0)


def tuck_legs(arm, fr, amount=1.0):
    for tag, s in (("L", 1), ("R", -1)):
        key_euler(arm.pose.bones[f"leg_{tag}"], fr, (r(100 * amount), 0, 0))
        key_euler(arm.pose.bones[f"foot_{tag}"], fr, (r(20 * amount), 0, 0))


def fold(arm, fr, lift=0.0):
    """Rest pose has the wings spread flat; fold them back over the tail when perched."""
    for tag, s in (("L", 1), ("R", -1)):
        key_euler(arm.pose.bones[f"wing_{tag}"], fr, (r(lift), 0, r(s * 88)), mode="XYZ")
        key_euler(arm.pose.bones[f"wing_{tag}2"], fr, (0, 0, r(s * 4)), mode="XYZ")


def spread(arm, fr, flap, outer=0.0, sweep=0.0, dihedral=0.0):
    """Wings spread (rest pose). flap: degrees up(+) / down(-); sweep: degrees back."""
    for tag, s in (("L", 1), ("R", -1)):
        key_euler(arm.pose.bones[f"wing_{tag}"], fr,
                  (r(flap), r(-s * dihedral), r(s * sweep)), mode="XYZ")
        key_euler(arm.pose.bones[f"wing_{tag}2"], fr, (r(outer), 0, r(s * sweep * 0.5)), mode="XYZ")


def animate_idle(arm):
    action = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    body = arm.pose.bones["body"]
    head = arm.pose.bones["head"]
    tail = arm.pose.bones["tail"]
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_loc(body, fr, (0, 0, 0.008 * math.sin(ph * 2)))
        key_euler(head, fr, (r(3 * math.sin(ph * 2)), r(10 * math.sin(ph)), r(0)))
        key_euler(tail, fr, (r(2 * math.sin(ph)), 0, 0))
        fold(arm, fr, 1.5 * math.sin(ph * 2))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, action, "idle")


def animate_walk(arm):
    action = ensure_action(arm, "walk", WALK_FRAMES)
    pose_mode(arm)
    body = arm.pose.bones["body"]
    head = arm.pose.bones["head"]
    steps = 7
    for k in range(steps + 1):
        fr = WALK_FRAMES * k / steps
        ph = 2 * math.pi * k / steps
        key_loc(body, fr, (0, 0, 0.015 * abs(math.sin(ph))))
        key_euler(body, fr, (r(4), 0, r(3 * math.sin(ph))))
        # head bob typical of walking gulls: forward on each step
        key_euler(head, fr, (r(6 * math.cos(ph * 2)), 0, 0))
        key_loc(head, fr, (0, -0.02 * (0.5 + 0.5 * math.cos(ph * 2)), 0))
        for tag, off in (("L", 0.0), ("R", math.pi)):
            a = ph + off
            key_euler(arm.pose.bones[f"leg_{tag}"], fr, (r(26 * math.sin(a)), 0, 0))
            key_euler(arm.pose.bones[f"foot_{tag}"], fr, (r(-14 * max(0.0, math.cos(a))), 0, 0))
        fold(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, action, "walk")


def animate_fly(arm):
    action = ensure_action(arm, "fly", FLY_FRAMES)
    pose_mode(arm)
    body = arm.pose.bones["body"]
    for fr, flap, outer, bob in (
        (0, 38, -10, 0.0),
        (3, 0, 12, -0.01),
        (6, -42, 18, -0.02),
        (9, 5, -14, 0.0),
        (12, 38, -10, 0.0),
    ):
        spread(arm, fr, flap, outer)
        key_loc(body, fr, (0, 0, bob))
        key_euler(body, fr, (r(-4), 0, 0))
        tuck_legs(arm, fr)
        key_euler(arm.pose.bones["tail"], fr, (r(-4), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, action, "fly")


def animate_glide(arm):
    action = ensure_action(arm, "glide", GLIDE_FRAMES)
    pose_mode(arm)
    for fr in (0, 7, 14, 22, 29):
        ph = 2 * math.pi * fr / GLIDE_FRAMES
        spread(arm, fr, 6 + 3 * math.sin(ph), -2, dihedral=6)
        tuck_legs(arm, fr)
        key_euler(arm.pose.bones["tail"], fr, (r(-3), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, action, "glide")


def animate_swoop(arm):
    action = ensure_action(arm, "swoop", SWOOP_FRAMES)
    pose_mode(arm)
    for fr in (0, 7, 14):
        ph = 2 * math.pi * fr / SWOOP_FRAMES
        spread(arm, fr, 14 + 6 * math.sin(ph), -28, sweep=38, dihedral=10)
        tuck_legs(arm, fr, 0.45)
        key_euler(arm.pose.bones["head"], fr, (r(-12), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, action, "swoop")


def render_preview(arm):
    scene = bpy.context.scene
    vs = scene.view_settings
    for name in ("Standard", "Khronos PBR Neutral", "AgX"):
        try:
            vs.view_transform = name
            break
        except Exception:
            continue
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = True
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_shadows = False
    shading.show_cavity = True
    world = bpy.data.worlds.new("GullPreviewWorld")
    world.use_nodes = False
    world.color = (0.95, 0.92, 0.86)
    scene.world = world
    if hasattr(shading, "background_type"):
        shading.background_type = "WORLD"
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50
    cam_data.clip_start = 0.01
    cam_data.clip_end = 50
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    def composite(src, dst):
        script = (
            "from PIL import Image; "
            "im = Image.open(%r).convert('RGBA'); "
            "bg = Image.new('RGBA', im.size, (245, 236, 220, 255)); "
            "Image.alpha_composite(bg, im).convert('RGB').save(%r, 'PNG')"
        ) % (str(src), str(dst))
        subprocess.check_call(["/usr/bin/python3", "-c", script])

    def shot(path, loc, look, action_name, frame, lens=50):
        cam_data.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(look) - cam.location).to_track_quat("-Z", "Y").to_euler()
        arm.animation_data.use_nla = False
        for pb in arm.pose.bones:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
        arm.animation_data.action = bpy.data.actions.get(action_name)
        if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
            arm.animation_data.action_slot = arm.animation_data.action.slots[0]
        scene.frame_set(frame)
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        composite(path, path)
        print("preview:", path)

    shots = [
        ("/tmp/gull-34.png", (2.6, -3.2, 2.2), (0, 0, 0.85), "idle", 0, 50),
        ("/tmp/gull-side.png", (4.2, -0.05, 1.1), (0, -0.05, 0.8), "idle", 0, 50),
        ("/tmp/gull-fly.png", (2.4, -3.0, 2.8), (0, 0, 1.0), "fly", 0, 42),
        ("/tmp/gull-flylow.png", (2.2, -2.6, -0.6), (0, 0, 0.9), "fly", 6, 42),
        ("/tmp/gull-glide-top.png", (0.6, -1.2, 5.0), (0, 0, 0.9), "glide", 0, 42),
        ("/tmp/gull-swoop.png", (2.6, -3.0, 2.4), (0, 0, 0.9), "swoop", 0, 42),
        ("/tmp/gull-walk.png", (2.6, -3.2, 2.0), (0, 0, 0.8), "walk", 4, 50),
        ("/tmp/gull-back.png", (-2.2, 3.2, 2.2), (0, 0, 0.9), "idle", 0, 50),
    ]
    for s in shots:
        shot(*s)
    for name in ("PreviewCam",):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    script = (
        "from PIL import Image, ImageDraw; "
        "names=[('34','Perched 3/4'),('side','Side profile'),('back','From behind'),('walk','Walking'),"
        "('fly','Flying, wings up'),('flylow','Flying from below'),('glide-top','Gliding from above'),('swoop','Swooping')]; "
        "W=H=640; out=Image.new('RGB',(W*4,H*2),(245,236,220)); "
        "[out.paste(Image.open('/tmp/gull-%s.png' % n).convert('RGB'),((i%4)*W,(i//4)*H)) for i,(n,l) in enumerate(names)]; "
        "d=ImageDraw.Draw(out); "
        "[d.text(((i%4)*W+16,(i//4)*H+14), l, fill=(90,70,50)) for i,(n,l) in enumerate(names)]; "
        "out.save(%r)" + ("; out.save(%r)" if PREVIEW_EXTRA else "")
    ) % ((str(PREVIEW_REPO), PREVIEW_EXTRA) if PREVIEW_EXTRA else (str(PREVIEW_REPO),))
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("preview sheet:", PREVIEW_REPO)


def export_glb():
    GLB_PATH.parent.mkdir(parents=True, exist_ok=True)
    arm = bpy.data.objects.get("GullArmature")
    if arm and arm.animation_data:
        arm.animation_data.action = None
        arm.animation_data.use_nla = True
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_PATH),
        export_format="GLB",
        export_copyright="Octoventure",
        use_selection=False,
        use_visible=True,
        export_apply=True,
        export_texcoords=False,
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
        export_optimize_animation_size=False,
        export_force_sampling=True,
        export_rest_position_armature=True,
        export_draco_mesh_compression_enable=False,
        export_extras=False,
    )
    print("exported:", GLB_PATH, "bytes", GLB_PATH.stat().st_size)


def inspect_glb(path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    chunk_len, chunk_type = struct.unpack_from("<I4s", data, 12)
    gltf = json.loads(data[20:20 + chunk_len])
    tris = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            tris += gltf["accessors"][prim["indices"]]["count"] // 3
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            acc = gltf["accessors"][prim["attributes"]["POSITION"]]
            for i in range(3):
                mn[i] = min(mn[i], acc["min"][i])
                mx[i] = max(mx[i], acc["max"][i])
    report = {
        "bytes": path.stat().st_size,
        "triangles": tris,
        "animations": [a["name"] for a in gltf.get("animations", [])],
        "joints": [gltf["nodes"][j]["name"] for j in gltf["skins"][0]["joints"]] if gltf.get("skins") else [],
        "bbox_min": mn, "bbox_max": mx,
        "materials": [m["name"] for m in gltf.get("materials", [])],
        "asset": gltf.get("asset"),
    }
    print("GLB inspect:", json.dumps(report, indent=2))
    return report


def main():
    clear_scene()
    mats = {
        "white": make_mat("GullWhite", WHITE),
        "silver": make_mat("GullSilver", SILVER),
        "silver_dark": make_mat("GullSilverDark", SILVER_DARK),
        "black": make_mat("GullBlack", BLACK),
        "orange": make_mat("GullOrange", ORANGE, roughness=0.55),
        "eye": make_mat("GullEye", EYE, roughness=0.2),
        "ring": make_mat("GullEyeRing", RING),
        "hilite": make_mat("GullHighlight", HILITE, roughness=0.25, emission=0.35),
    }
    parts, bones = build_meshes(mats)
    mesh = join_objects("Seagull", parts)
    print("joined mesh triangles:", triangle_count(mesh))
    arm = build_armature(bones)
    bind(mesh, arm)
    animate_idle(arm)
    animate_walk(arm)
    animate_fly(arm)
    animate_glide(arm)
    animate_swoop(arm)
    render_preview(arm)
    export_glb()
    inspect_glb(GLB_PATH)
    print("done")


if __name__ == "__main__":
    main()
