"""Build the Octoventure soft-toon coastal tabby cat and export src/assets/models/cat.glb.

Run from the repo with:
    blender -b --python tools/blender/cat.py -- /path/to/preview-cat.png

Style
-----
Cute Australian coastal ginger-and-cream tabby cat in soft-toon style:
warm apricot-ginger coat with darker cinnamon tabby stripes on back, forehead,
and curved upright tail; fluffy cream cheeks, bib, belly, and paws; pointed
ears with soft pink inner ears; tiny pink nose; oversized glossy dark eyes
with bright emerald-gold iris rims and crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, nose toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Length ~2.35 u, height ~1.45 u (drawn at SIZE.cat = 0.8).

Animations (24 fps, looping)
----------------------------
- idle  (48 fr / 2.0 s): gentle breath, slow curious tail sway, ear twitch
- walk  (16 fr / 0.67 s): poised feline 4-leg stride with swaying upright tail
- stalk (24 fr / 1.0 s): low-crouched sneaking prowl with twitching tail tip
- run   (12 fr / 0.5 s): agile bounding pounce gallop
"""

from __future__ import annotations

import math
import os
import subprocess
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
GLB_PATH = ROOT / "src" / "assets" / "models" / "cat.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "cat-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("CAT_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("CAT_PREVIEW")
)

# Soft-toon palette (authored sRGB, matched in src/world/catModel.js)
GINGER = (0xE3 / 255, 0x8C / 255, 0x40 / 255, 1.0)
STRIPE = (0x9A / 255, 0x4D / 255, 0x1E / 255, 1.0)
CREAM = (0xFA / 255, 0xF0 / 255, 0xDA / 255, 1.0)
PINK = (0xF2 / 255, 0x9B / 255, 0xA8 / 255, 1.0)
EYE = (0x15 / 255, 0x14 / 255, 0x14 / 255, 1.0)
IRIS = (0x6E / 255, 0xB8 / 255, 0x4B / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)
DARK = (0x2A / 255, 0x1F / 255, 0x1B / 255, 1.0)

FPS = 24
IDLE_FRAMES = 48
WALK_FRAMES = 16
STALK_FRAMES = 24
RUN_FRAMES = 12


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba: tuple[float, float, float, float], rough: float = 0.78):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = rough
    m.diffuse_color = rgba
    return m


def mesh_from_bm(name: str, bm: bmesh.types.BMesh):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def ellipsoid(name: str, loc, rad, rot=(0, 0, 0), segs=14, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = rad
    for v in bm.verts:
        v.co.x *= rx
        v.co.y *= ry
        v.co.z *= rz
    obj = mesh_from_bm(name, bm)
    obj.location = Vector(loc)
    obj.rotation_euler = rot
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def cone_part(name: str, loc, r_bot, r_top, height, rot=(0, 0, 0), segs=10):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=height)
    obj = mesh_from_bm(name, bm)
    obj.location = Vector(loc)
    obj.rotation_euler = rot
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def tube(name: str, pts, radii, sides=10):
    bm = bmesh.new()
    ring_verts = []
    for i, (pt, rad) in enumerate(zip(pts, radii)):
        p = Vector(pt)
        if i == 0:
            t = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1:
            t = (p - Vector(pts[i - 1])).normalized()
        else:
            t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        u = t.cross(up).normalized()
        v = t.cross(u).normalized()
        ring = []
        for s in range(sides):
            a = 2 * math.pi * s / sides
            ring.append(bm.verts.new(p + (u * math.cos(a) + v * math.sin(a)) * rad))
        ring_verts.append(ring)
    for i in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    return mesh_from_bm(name, bm)


def assign_mat_and_vg(obj, mat, vg_name: str):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    vg = obj.vertex_groups.new(name=vg_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_cat():
    mats = {
        "ginger": make_mat("CatGinger", GINGER, 0.80),
        "stripe": make_mat("CatStripe", STRIPE, 0.82),
        "cream": make_mat("CatCream", CREAM, 0.82),
        "pink": make_mat("CatPink", PINK, 0.55),
        "eye": make_mat("CatEye", EYE, 0.14),
        "iris": make_mat("CatIris", IRIS, 0.25),
        "hilite": make_mat("CatHighlight", HILITE, 0.10),
        "dark": make_mat("CatDark", DARK, 0.60),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Sleek rounded feline torso (nose toward -Y, tail toward +Y)
    add(ellipsoid("torso", (0, 0.04, 0.66), (0.31, 0.64, 0.30), segs=16, rings=10), "ginger", "body")
    add(ellipsoid("chest", (0, -0.44, 0.62), (0.24, 0.22, 0.24), segs=12, rings=8), "cream", "body")
    add(ellipsoid("belly", (0, 0.06, 0.48), (0.23, 0.48, 0.16), segs=12, rings=8), "cream", "body")
    add(ellipsoid("haunch", (0, 0.42, 0.68), (0.30, 0.32, 0.29), segs=12, rings=8), "ginger", "body")

    # Distinct tabby stripes across the back (colour-blind-friendly contrast)
    for i, sy in enumerate((-0.18, 0.06, 0.30)):
        add(ellipsoid(f"stripe_{i}", (0, sy, 0.87), (0.255, 0.075, 0.075), segs=10, rings=6), "stripe", "body")

    # Cute rounded feline head with fluffy cheeks
    add(ellipsoid("head", (0, -0.68, 1.00), (0.33, 0.30, 0.29), segs=16, rings=12), "ginger", "head")
    add(ellipsoid("forehead_mark", (0, -0.77, 1.225), (0.135, 0.095, 0.045), segs=10, rings=6), "stripe", "head")
    # Fluffy cream cheeks & muzzle pads
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"cheek_{tag}", (sx * 0.18, -0.82, 0.90), (0.15, 0.13, 0.12), segs=10, rings=8), "cream", "head")
        add(ellipsoid(f"whisker_pad_{tag}", (sx * 0.075, -0.96, 0.91), (0.08, 0.08, 0.07), segs=8, rings=6), "cream", "head")
    add(ellipsoid("chin", (0, -0.92, 0.82), (0.10, 0.10, 0.065), segs=8, rings=6), "cream", "head")
    add(ellipsoid("nose", (0, -1.03, 0.955), (0.048, 0.036, 0.034), segs=8, rings=6), "pink", "head")

    # Big expressive glossy cat eyes with emerald-gold iris & crisp catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (sx * 0.140, -0.895, 1.04), (0.088, 0.058, 0.094), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.142, -0.922, 1.04), (0.068, 0.048, 0.078), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.162, -0.962, 1.072), (0.024, 0.016, 0.026), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.122, -0.960, 1.012), (0.012, 0.010, 0.012), segs=6, rings=4), "hilite", "head")
        # Cute little dark cheek whisker dots
        add(ellipsoid(f"brow_{tag}", (sx * 0.14, -0.89, 1.155), (0.06, 0.03, 0.022), rot=(0, sx * -0.18, 0), segs=6, rings=4), "stripe", "head")

    # Pointed triangular ears with pink inner ears
    for sx, tag in ((-1, "L"), (1, "R")):
        ear_rot = (math.radians(-6), sx * math.radians(18), 0)
        add(cone_part(f"ear_{tag}", (sx * 0.21, -0.66, 1.32), 0.12, 0.022, 0.28, rot=ear_rot, segs=10), "ginger", f"ear_{tag}")
        add(cone_part(f"ear_in_{tag}", (sx * 0.21, -0.71, 1.30), 0.075, 0.012, 0.20, rot=ear_rot, segs=8), "pink", f"ear_{tag}")

    # Four graceful feline legs with cream socks/paws
    leg_defs = [
        ("leg_FL", -0.17, -0.36),
        ("leg_FR", 0.17, -0.36),
        ("leg_BL", -0.18, 0.40),
        ("leg_BR", 0.18, 0.40),
    ]
    for lname, lx, ly in leg_defs:
        leg = tube(
            lname,
            [(lx, ly, 0.60), (lx, ly + 0.02, 0.32), (lx, ly - 0.02, 0.09)],
            [0.105, 0.082, 0.072],
            sides=8,
        )
        add(leg, "ginger", lname)
        add(ellipsoid(f"paw_{lname}", (lx, ly - 0.06, 0.072), (0.088, 0.115, 0.072), segs=8, rings=6), "cream", lname)

    # Curved upright question-mark tail with tabby rings and cream tip
    tail_base = tube(
        "tail_base",
        [(0, 0.62, 0.72), (0, 0.88, 0.90), (0, 1.02, 1.18)],
        [0.082, 0.078, 0.072],
        sides=8,
    )
    add(tail_base, "ginger", "tail")
    add(ellipsoid("tail_joint", (0, 1.02, 1.18), (0.073, 0.073, 0.073), segs=8, rings=6), "ginger", "tail")
    tail_tip = tube(
        "tail_tip",
        [(0, 1.02, 1.18), (0, 1.06, 1.38), (0, 0.96, 1.50)],
        [0.072, 0.068, 0.060],
        sides=8,
    )
    add(tail_tip, "stripe", "tail_tip")
    add(ellipsoid("tail_end", (0, 0.94, 1.52), (0.068, 0.072, 0.068), segs=8, rings=6), "cream", "tail_tip")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "CatMesh"
    # Scale to ~2.35 u length so SIZE.cat (0.8) gives ~1.88 u (~3.6x octopus)
    for v in mesh_obj.data.vertices:
        v.co *= 1.08
    mesh_obj.data.update()
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("CatArmature")
    arm = bpy.data.objects.new("CatArmature", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    S = 1.08

    def bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head) * S
        b.tail = Vector(tail) * S
        if parent:
            b.parent = eb[parent]
        return b

    bone("root", (0, 0, 0), (0, 0, 0.25))
    bone("body", (0, 0, 0.66), (0, -0.42, 0.68), "root")
    bone("head", (0, -0.58, 0.96), (0, -0.96, 1.08), "body")
    bone("ear_L", (-0.21, -0.66, 1.20), (-0.26, -0.66, 1.46), "head")
    bone("ear_R", (0.21, -0.66, 1.20), (0.26, -0.66, 1.46), "head")
    bone("tail", (0, 0.62, 0.72), (0, 1.02, 1.18), "body")
    bone("tail_tip", (0, 1.02, 1.18), (0, 0.94, 1.52), "tail")
    bone("leg_FL", (-0.17, -0.36, 0.60), (-0.17, -0.36, 0.06), "body")
    bone("leg_FR", (0.17, -0.36, 0.60), (0.17, -0.36, 0.06), "body")
    bone("leg_BL", (-0.18, 0.40, 0.60), (-0.18, 0.40, 0.06), "body")
    bone("leg_BR", (0.18, 0.40, 0.60), (0.18, 0.40, 0.06), "body")

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm


def r(deg: float) -> float:
    return math.radians(deg)


def ensure_action(arm, name: str, frames: int):
    act = bpy.data.actions.new(name)
    arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = frames
    return act


def push_nla(arm, action, name: str):
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.action_frame_start = 0
    strip.action_frame_end = action.frame_range[1]
    arm.animation_data.action = None


def pose_mode(arm):
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)


def key_euler(pb, frame, eul):
    pb.rotation_euler = eul
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def key_loc(pb, frame, loc):
    pb.location = loc
    pb.keyframe_insert(data_path="location", frame=frame)


def animate_all(arm):
    bpy.context.scene.render.fps = FPS

    # 1. idle
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.016 * math.sin(ph)))
        key_euler(arm.pose.bones["head"], fr, (r(2.5 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (0, 0, r(14 * math.sin(ph))))
        key_euler(arm.pose.bones["tail_tip"], fr, (0, 0, r(22 * math.sin(ph * 2))))
        key_euler(arm.pose.bones["ear_L"], fr, (0, 0, r(6 * max(0.0, math.sin(ph * 3)))))
        key_euler(arm.pose.bones["ear_R"], fr, (0, 0, r(-4 * max(0.0, math.sin(ph * 2)))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. walk
    act = ensure_action(arm, "walk", WALK_FRAMES)
    pose_mode(arm)
    for fr in range(0, WALK_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / WALK_FRAMES
        s = math.sin(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, abs(s) * 0.03))
        key_euler(arm.pose.bones["body"], fr, (r(2 * s), 0, 0))
        key_euler(arm.pose.bones["head"], fr, (r(-3 * abs(s)), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (0, 0, r(16 * s)))
        key_euler(arm.pose.bones["tail_tip"], fr, (0, 0, r(18 * math.sin(ph + 0.6))))
        key_euler(arm.pose.bones["leg_FL"], fr, (r(26 * s), 0, 0))
        key_euler(arm.pose.bones["leg_BR"], fr, (r(26 * s), 0, 0))
        key_euler(arm.pose.bones["leg_FR"], fr, (r(-26 * s), 0, 0))
        key_euler(arm.pose.bones["leg_BL"], fr, (r(-26 * s), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "walk")

    # 3. stalk: low crouch prowl with twitching tail
    act = ensure_action(arm, "stalk", STALK_FRAMES)
    pose_mode(arm)
    for fr in range(0, STALK_FRAMES + 1, 3):
        ph = 2 * math.pi * fr / STALK_FRAMES
        s = math.sin(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, -0.14 + 0.015 * abs(s)))
        key_euler(arm.pose.bones["body"], fr, (r(6), 0, r(3 * s)))
        key_euler(arm.pose.bones["head"], fr, (r(-10), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (r(-40), 0, r(10 * math.sin(ph * 2))))
        key_euler(arm.pose.bones["tail_tip"], fr, (0, 0, r(32 * math.sin(ph * 4))))
        key_euler(arm.pose.bones["leg_FL"], fr, (r(16 * s + 14), 0, 0))
        key_euler(arm.pose.bones["leg_BR"], fr, (r(16 * s - 14), 0, 0))
        key_euler(arm.pose.bones["leg_FR"], fr, (r(-16 * s + 14), 0, 0))
        key_euler(arm.pose.bones["leg_BL"], fr, (r(-16 * s - 14), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "stalk")

    # 4. run: agile pounce gallop
    act = ensure_action(arm, "run", RUN_FRAMES)
    pose_mode(arm)
    for fr in range(0, RUN_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / RUN_FRAMES
        s = math.sin(ph)
        c = math.cos(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.08 * max(0.0, s)))
        key_euler(arm.pose.bones["body"], fr, (r(12 * c), 0, 0))
        key_euler(arm.pose.bones["head"], fr, (r(-8 * c), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (r(-28), 0, r(14 * s)))
        key_euler(arm.pose.bones["tail_tip"], fr, (0, 0, r(16 * c)))
        key_euler(arm.pose.bones["leg_FL"], fr, (r(46 * s), 0, 0))
        key_euler(arm.pose.bones["leg_FR"], fr, (r(42 * math.sin(ph + 0.3)), 0, 0))
        key_euler(arm.pose.bones["leg_BL"], fr, (r(-46 * s), 0, 0))
        key_euler(arm.pose.bones["leg_BR"], fr, (r(-42 * math.sin(ph + 0.3)), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "run")


def render_preview(arm):
    scene = bpy.context.scene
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

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 48
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.location = Vector((2.6, -3.2, 1.85))
    cam.rotation_euler = (Vector((0, -0.05, 0.85)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/cat-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)

    targets = [str(PREVIEW_REPO)] + ([str(PREVIEW_EXTRA)] if PREVIEW_EXTRA else [])
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (242, 240, 234, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "[out.save(p, 'PNG') for p in %r]"
    ) % (tmp_png, targets)
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("cat preview saved:", targets)


def export_glb(arm):
    GLB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if arm.animation_data:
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
        export_animation_mode="NLA_TRACKS",
        export_frame_step=2,
        export_optimize_animation_size=True,
    )
    print("exported:", GLB_PATH, GLB_PATH.stat().st_size, "bytes")


def main():
    clear_scene()
    mesh_obj = build_cat()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
