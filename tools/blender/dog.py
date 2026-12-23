"""Build the Octoventure soft-toon coastal beach dog and export src/assets/models/dog.glb.

Run from the repo with:
    blender -b --python tools/blender/dog.py

Style
-----
Cute, friendly Australian coastal golden/kelpie pup in soft-toon style:
warm honey-gold coat, cream muzzle/chest/belly/paws/tail-tip, warm caramel
floppy ears and saddle patch, cute teal coastal bandana, glossy dark nose,
happy peeking pink tongue, and oversized expressive dark eyes with bright
white catchlights and friendly eyebrows.

Scale & Orientation
-------------------
Blender +Z up, nose toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0) between the paws. Total height ~1.9 u, length ~2.2 u,
matching the procedural dog in src/entities/predators.js (drawn at SIZE.dog = 1.05).

Animations (24 fps, looping)
----------------------------
- idle  (48 fr / 2.0 s): gentle breathing, happy tail wag, tiny head tilt
- walk  (16 fr / 0.67 s): cheerful 4-leg trot with bouncy head and wagging tail
- run   (12 fr / 0.5 s): eager bounding gallop with floppy ears bouncing
- sniff (24 fr / 1.0 s): head lowered sniffing the ground, curious tail wag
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "dog.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "dog-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("DOG_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("DOG_PREVIEW")
)

# Soft-toon palette (authored sRGB, matched in src/world/dogModel.js)
GOLD = (0xE0 / 255, 0x9B / 255, 0x43 / 255, 1.0)       # warm honey-golden coat
CARAMEL = (0x9C / 255, 0x5B / 255, 0x29 / 255, 1.0)    # floppy ears & back saddle
CREAM = (0xF9 / 255, 0xEB / 255, 0xCC / 255, 1.0)      # muzzle, chest, belly, paws, tail tip
NOSE = (0x1E / 255, 0x18 / 255, 0x16 / 255, 1.0)       # dark glossy nose & paw pads
TONGUE = (0xF2 / 255, 0x7A / 255, 0x8A / 255, 1.0)     # happy peeking tongue
BANDANA = (0x20 / 255, 0x9C / 255, 0xAE / 255, 1.0)    # coastal teal neckerchief
EYE = (0x15 / 255, 0x12 / 255, 0x12 / 255, 1.0)        # big glossy dark eye
IRIS = (0x4D / 255, 0x2C / 255, 0x16 / 255, 1.0)       # warm brown eye rim
HILITE = (1.0, 1.0, 1.0, 1.0)                          # crisp white catchlight

FPS = 24
IDLE_FRAMES = 48
WALK_FRAMES = 16
RUN_FRAMES = 12
SNIFF_FRAMES = 24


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
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.select_set(False)
    return obj


def tube(name: str, pts, radii, sides=10, cap_ends=True):
    bm = bmesh.new()
    ring_verts = []
    for i, (p, rad) in enumerate(zip(pts, radii)):
        p = Vector(p)
        if i == 0:
            t = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1:
            t = (p - Vector(pts[i - 1])).normalized()
        else:
            t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(up).normalized()
        v = t.cross(u).normalized()
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            ring.append(bm.verts.new(p + (u * math.cos(a) + v * math.sin(a)) * rad))
        ring_verts.append(ring)
    for i in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        for k in range(sides):
            kn = (k + 1) % sides
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    if cap_ends:
        bm.faces.new(list(reversed(ring_verts[0])))
        bm.faces.new(ring_verts[-1])
    return mesh_from_bm(name, bm)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_dog():
    mats = {
        "gold": make_mat("DogGold", GOLD, 0.82),
        "caramel": make_mat("DogCaramel", CARAMEL, 0.82),
        "cream": make_mat("DogCream", CREAM, 0.85),
        "nose": make_mat("DogNose", NOSE, 0.25),
        "tongue": make_mat("DogTongue", TONGUE, 0.45),
        "bandana": make_mat("DogBandana", BANDANA, 0.72),
        "eye": make_mat("DogEye", EYE, 0.15),
        "iris": make_mat("DogIris", IRIS, 0.35),
        "hilite": make_mat("DogHighlight", HILITE, 0.1),
    }

    parts = []

    def add(obj, mat_key, group):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Torso: rounded friendly pup body
    add(ellipsoid("torso", (0, 0.02, 0.92), (0.43, 0.72, 0.39), segs=12, rings=9), "gold", "body")
    # Fluffy cream chest ruff & belly
    add(ellipsoid("chest", (0, -0.50, 0.92), (0.35, 0.30, 0.34), segs=10, rings=8), "cream", "body")
    add(ellipsoid("belly", (0, 0.04, 0.68), (0.30, 0.50, 0.20), segs=10, rings=7), "cream", "body")
    # Caramel saddle patch on upper back
    add(ellipsoid("saddle", (0, 0.08, 1.13), (0.34, 0.42, 0.19), segs=10, rings=7), "caramel", "body")
    # Cute teal coastal bandana around neck with triangular bib in front
    add(ellipsoid("collar_band", (0, -0.52, 1.12), (0.34, 0.25, 0.11), rot=(0.35, 0, 0), segs=10, rings=6), "bandana", "body")
    add(ellipsoid("bandana_bib", (0, -0.74, 0.95), (0.19, 0.11, 0.21), rot=(0.40, 0, 0), segs=8, rings=6), "bandana", "body")

    # Head: oversized cute puppy head!
    add(ellipsoid("cranium", (0, -0.74, 1.44), (0.44, 0.43, 0.40), segs=12, rings=9), "gold", "head")
    # Soft cream cheeks & rounded muzzle
    add(ellipsoid("muzzle", (0, -1.10, 1.32), (0.24, 0.26, 0.19), segs=10, rings=8), "cream", "head")
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"cheek_{tag}", (s * 0.22, -0.96, 1.30), (0.17, 0.18, 0.15), segs=8, rings=6), "cream", "head")
    # Glossy button nose
    add(ellipsoid("nose", (0, -1.34, 1.38), (0.11, 0.09, 0.08), segs=10, rings=7), "nose", "head")
    add(ellipsoid("nose_shine", (-0.03, -1.41, 1.41), (0.03, 0.02, 0.02), segs=6, rings=5), "hilite", "head")
    # Happy peeking pink tongue
    add(ellipsoid("tongue", (0, -1.18, 1.15), (0.09, 0.11, 0.05), rot=(0.55, 0, 0), segs=8, rings=6), "tongue", "head")

    # BIG adorable glossy eyes with catchlights + friendly eyebrows
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (s * 0.21, -1.07, 1.50), (0.125, 0.08, 0.135), rot=(0, s * 0.25, 0), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (s * 0.215, -1.10, 1.50), (0.11, 0.085, 0.12), rot=(0, s * 0.25, 0), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hilite1_{tag}", (s * 0.185, -1.175, 1.545), (0.042, 0.03, 0.045), segs=7, rings=5), "hilite", "head")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.245, -1.165, 1.465), (0.020, 0.018, 0.020), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"brow_{tag}", (s * 0.20, -1.06, 1.66), (0.075, 0.045, 0.038), rot=(0, s * 0.18, -s * 0.18), segs=7, rings=5), "cream", "head")

    # Smooth rounded floppy caramel ears (separate bone groups so they bounce when running!)
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            ellipsoid(f"ear_{tag}", (s * 0.45, -0.68, 1.38), (0.10, 0.17, 0.32), rot=(0.12, -s * 0.22, s * 0.12), segs=10, rings=8),
            "caramel",
            f"ear_{tag}",
        )

    # Four sturdy puppy legs with rounded shoulder/hip joints and cute cream paws (Z=0 at bottom of paws)
    leg_specs = [
        ("leg_FL", -0.23, -0.42),
        ("leg_FR",  0.23, -0.42),
        ("leg_BL", -0.23,  0.46),
        ("leg_BR",  0.23,  0.46),
    ]
    for lname, lx, ly in leg_specs:
        # Rounded hip/shoulder sphere blending smoothly into torso
        add(ellipsoid(f"hip_{lname}", (lx, ly, 0.80), (0.16, 0.17, 0.17), segs=8, rings=6), "gold", lname)
        leg = tube(
            lname,
            [(lx, ly, 0.80), (lx, ly, 0.44), (lx, ly - 0.03, 0.12)],
            [0.145, 0.112, 0.095],
            sides=8,
        )
        add(leg, "gold", lname)
        add(ellipsoid(f"paw_{lname}", (lx, ly - 0.08, 0.095), (0.12, 0.15, 0.095), segs=8, rings=6), "cream", lname)

    # Happy curved wagging tail with cream tip
    tail_base = tube(
        "tail_base",
        [(0, 0.66, 1.04), (0, 0.90, 1.22), (0, 1.06, 1.48)],
        [0.11, 0.11, 0.095],
        sides=10,
    )
    add(tail_base, "gold", "tail")
    add(ellipsoid("tail_tip", (0, 1.10, 1.56), (0.105, 0.11, 0.125), segs=10, rings=8), "cream", "tail")

    # Join all parts into one mesh
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "DogMesh"
    for v in mesh_obj.data.vertices:
        v.co *= 1.30
    mesh_obj.data.update()
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("DogArmature")
    arm = bpy.data.objects.new("DogArmature", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head) * 1.30
        b.tail = Vector(tail) * 1.30
        if parent:
            b.parent = eb[parent]
        return b

    bone("root", (0, 0, 0), (0, 0, 0.30))
    bone("body", (0, 0, 0.92), (0, -0.45, 0.96), "root")
    bone("head", (0, -0.62, 1.26), (0, -1.05, 1.48), "body")
    bone("ear_L", (-0.38, -0.70, 1.64), (-0.48, -0.68, 1.14), "head")
    bone("ear_R", (0.38, -0.70, 1.64), (0.48, -0.68, 1.14), "head")
    bone("tail", (0, 0.66, 1.04), (0, 1.10, 1.56), "body")
    bone("leg_FL", (-0.25, -0.44, 0.80), (-0.25, -0.44, 0.08), "body")
    bone("leg_FR", (0.25, -0.44, 0.80), (0.25, -0.44, 0.08), "body")
    bone("leg_BL", (-0.25, 0.48, 0.80), (-0.25, 0.48, 0.08), "body")
    bone("leg_BR", (0.25, 0.48, 0.80), (0.25, 0.48, 0.08), "body")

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

    # 1. idle: happy wagging tail + gentle breath + cute head tilt
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.02 * math.sin(ph)))
        key_euler(arm.pose.bones["head"], fr, (r(3 * math.sin(ph)), r(6 * math.sin(ph * 0.5)), 0))
        key_euler(arm.pose.bones["tail"], fr, (0, 0, r(26 * math.sin(ph * 4))))
        key_euler(arm.pose.bones["ear_L"], fr, (0, 0, r(4 * math.sin(ph))))
        key_euler(arm.pose.bones["ear_R"], fr, (0, 0, r(-4 * math.sin(ph))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. walk: cheerful 4-leg trot
    act = ensure_action(arm, "walk", WALK_FRAMES)
    pose_mode(arm)
    for fr in range(0, WALK_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / WALK_FRAMES
        s = math.sin(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, abs(s) * 0.045))
        key_euler(arm.pose.bones["body"], fr, (r(3 * s), 0, 0))
        key_euler(arm.pose.bones["head"], fr, (r(-4 * abs(s)), 0, r(4 * s)))
        key_euler(arm.pose.bones["tail"], fr, (0, 0, r(22 * math.sin(ph * 2))))
        key_euler(arm.pose.bones["leg_FL"], fr, (r(28 * s), 0, 0))
        key_euler(arm.pose.bones["leg_BR"], fr, (r(28 * s), 0, 0))
        key_euler(arm.pose.bones["leg_FR"], fr, (r(-28 * s), 0, 0))
        key_euler(arm.pose.bones["leg_BL"], fr, (r(-28 * s), 0, 0))
        key_euler(arm.pose.bones["ear_L"], fr, (r(8 * abs(s)), 0, r(8 * abs(s))))
        key_euler(arm.pose.bones["ear_R"], fr, (r(8 * abs(s)), 0, r(-8 * abs(s))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "walk")

    # 3. run: eager bounding gallop with floppy ears bouncing
    act = ensure_action(arm, "run", RUN_FRAMES)
    pose_mode(arm)
    for fr in range(0, RUN_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / RUN_FRAMES
        s = math.sin(ph)
        c = math.cos(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.08 * max(0.0, s)))
        key_euler(arm.pose.bones["body"], fr, (r(10 * c), 0, 0))
        key_euler(arm.pose.bones["head"], fr, (r(-8 * c), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (r(-18), 0, r(16 * s)))
        key_euler(arm.pose.bones["leg_FL"], fr, (r(44 * s), 0, 0))
        key_euler(arm.pose.bones["leg_FR"], fr, (r(40 * math.sin(ph + 0.35)), 0, 0))
        key_euler(arm.pose.bones["leg_BL"], fr, (r(-44 * s), 0, 0))
        key_euler(arm.pose.bones["leg_BR"], fr, (r(-40 * math.sin(ph + 0.35)), 0, 0))
        key_euler(arm.pose.bones["ear_L"], fr, (r(18 * (0.5 + 0.5 * s)), 0, r(18 * (0.5 + 0.5 * s))))
        key_euler(arm.pose.bones["ear_R"], fr, (r(18 * (0.5 + 0.5 * s)), 0, r(-18 * (0.5 + 0.5 * s))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "run")

    # 4. sniff: head lowered tracking scent, tail wagging curiously
    act = ensure_action(arm, "sniff", SNIFF_FRAMES)
    pose_mode(arm)
    for fr in range(0, SNIFF_FRAMES + 1, 4):
        ph = 2 * math.pi * fr / SNIFF_FRAMES
        key_euler(arm.pose.bones["head"], fr, (r(36 + 5 * math.sin(ph * 2)), 0, r(14 * math.sin(ph))))
        key_euler(arm.pose.bones["tail"], fr, (0, 0, r(24 * math.sin(ph * 2))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "sniff")


def render_preview(arm):
    scene = bpy.context.scene
    for name in ("Standard", "Khronos PBR Neutral", "AgX"):
        try:
            scene.view_settings.view_transform = name
            break
        except Exception:
            continue
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = True
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_shadows = False
    shading.show_cavity = True

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50
    cam_data.clip_start = 0.01
    cam_data.clip_end = 50
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector((2.6 * 1.30, -3.5 * 1.30, 2.0 * 1.30))
    cam.rotation_euler = (Vector((0, -0.22 * 1.30, 0.95 * 1.30)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/dog-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)

    targets = [str(PREVIEW_REPO)] + ([str(PREVIEW_EXTRA)] if PREVIEW_EXTRA else [])
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (238, 244, 245, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "[out.save(p, 'PNG') for p in %r]"
    ) % (tmp_png, targets)
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("dog preview saved:", targets)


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
    mesh_obj = build_dog()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
