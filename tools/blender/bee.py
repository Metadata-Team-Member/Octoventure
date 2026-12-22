"""Build the Octoventure soft-toon cute striped bee and export src/assets/models/bee.glb.

Run from the repo with:
    blender -b --python tools/blender/bee.py

Style
-----
Adorable plump golden-and-dark striped Australian native/honey bee:
fuzzy golden thorax & abdomen with crisp dark espresso stripes, creamy collar
tuft, curled antennae with gold tips, rosy cheek dots, oversized glossy dark
eyes with bright white catchlights, and translucent-look pale sky-blue/white
veined wings rigged for joyful flapping.

Scale & Orientation
-------------------
Blender +Z up, face toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Centered at origin (flying critter), total body length ~0.20 u.

Animations (24 fps, looping)
----------------------------
- fly (8 fr / 0.33 s): rapid joyful wing flap + gentle body bob + antennae wiggle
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "bee.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "bee-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("BEE_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("BEE_PREVIEW")
)

GOLD = (0xF7 / 255, 0xBC / 255, 0x28 / 255, 1.0)
STRIPE = (0x24 / 255, 0x1B / 255, 0x14 / 255, 1.0)
FLUFF = (0xFE / 255, 0xE6 / 255, 0x9E / 255, 1.0)
WING = (0xDF / 255, 0xF4 / 255, 0xFF / 255, 1.0)
BLUSH = (0xF4 / 255, 0x8A / 255, 0x7A / 255, 1.0)
EYE = (0x14 / 255, 0x11 / 255, 0x11 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
FLY_FRAMES = 8


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba, rough: float = 0.72):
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


def ellipsoid(name: str, loc, rad, rot=(0, 0, 0), segs=10, rings=8):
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


def tube(name: str, pts, radii, sides=8):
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
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    return mesh_from_bm(name, bm)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_bee():
    mats = {
        "gold": make_mat("BeeGold", GOLD, 0.75),
        "stripe": make_mat("BeeStripe", STRIPE, 0.65),
        "fluff": make_mat("BeeFluff", FLUFF, 0.88),
        "wing": make_mat("BeeWing", WING, 0.20),
        "blush": make_mat("BeeBlush", BLUSH, 0.65),
        "eye": make_mat("BeeEye", EYE, 0.12),
        "hilite": make_mat("BeeHighlight", HILITE, 0.08),
    }

    parts = []

    def add(obj, mat_key, group):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Plump chubby bumblebee body (centred around origin)
    add(ellipsoid("abdomen", (0, 0.015, 0.0), (0.068, 0.088, 0.064), segs=10, rings=7), "gold", "body")
    # Crisp dark stripes wrapping around the plump body
    add(ellipsoid("stripe1", (0, -0.008, 0.0), (0.069, 0.019, 0.065), segs=12, rings=7), "stripe", "body")
    add(ellipsoid("stripe2", (0, 0.036, 0.0), (0.065, 0.018, 0.061), segs=12, rings=7), "stripe", "body")
    add(ellipsoid("tail_tip", (0, 0.078, -0.004), (0.038, 0.026, 0.035), segs=10, rings=7), "stripe", "body")
    # Tiny cute stinger nub
    add(tube("stinger", [(0, 0.098, -0.006), (0, 0.118, -0.010)], [0.010, 0.002], sides=6), "stripe", "body")
    # Fluffy pale-gold collar tuft
    add(ellipsoid("fluff", (0, -0.048, 0.010), (0.056, 0.032, 0.052), segs=10, rings=7), "fluff", "body")

    # Cute round head
    add(ellipsoid("head", (0, -0.076, 0.008), (0.050, 0.045, 0.048), segs=10, rings=8), "gold", "body")

    # BIG oversized glossy eyes with bright catchlights + rosy cheeks
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"eye_{tag}", (s * 0.026, -0.112, 0.018), (0.022, 0.016, 0.024), rot=(0, s * 0.30, 0), segs=10, rings=8), "eye", "body")
        add(ellipsoid(f"hilite1_{tag}", (s * 0.021, -0.125, 0.026), (0.008, 0.006, 0.009), segs=8, rings=6), "hilite", "body")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.032, -0.123, 0.010), (0.004, 0.003, 0.004), segs=6, rings=5), "hilite", "body")
        add(ellipsoid(f"blush_{tag}", (s * 0.038, -0.104, -0.004), (0.011, 0.008, 0.007), segs=8, rings=6), "blush", "body")

    # Cute curled antennae with gold tips
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            tube(
                f"ant_{tag}",
                [(s * 0.018, -0.092, 0.048), (s * 0.034, -0.112, 0.078), (s * 0.048, -0.124, 0.088)],
                [0.005, 0.004, 0.0035],
                sides=6,
            ),
            "stripe",
            "body",
        )
        add(ellipsoid(f"ant_tip_{tag}", (s * 0.050, -0.126, 0.089), (0.0075, 0.0075, 0.0075), segs=8, rings=6), "gold", "body")

    # Four tiny tucked feet underneath
    for s, tag in ((-1, "L"), (1, "R")):
        for fy, ftag in ((-0.022, "F"), (0.020, "B")):
            add(ellipsoid(f"foot_{tag}_{ftag}", (s * 0.032, fy, -0.058), (0.010, 0.013, 0.014), segs=6, rings=5), "stripe", "body")

    # Cute rounded wings (separate L / R bones so they flap!)
    for s, tag in ((-1, "L"), (1, "R")):
        # Primary forewing (teardrop flattened ellipsoid)
        add(
            ellipsoid(f"wing_main_{tag}", (s * 0.078, -0.005, 0.068), (0.062, 0.036, 0.008), rot=(0.15, -s * 0.25, -s * 0.20), segs=10, rings=7),
            "wing",
            f"wing_{tag}",
        )
        # Smaller hindwing
        add(
            ellipsoid(f"wing_hind_{tag}", (s * 0.062, 0.034, 0.056), (0.042, 0.024, 0.007), rot=(0.10, -s * 0.20, -s * 0.35), segs=10, rings=6),
            "wing",
            f"wing_{tag}",
        )

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "BeeMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("BeeArmature")
    arm = bpy.data.objects.new("BeeArmature", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
        return b

    bone("root", (0, 0, -0.05), (0, 0, 0.0))
    bone("body", (0, 0.02, 0.0), (0, -0.08, 0.0), "root")
    bone("wing_L", (-0.022, 0.0, 0.056), (-0.11, 0.0, 0.075), "body")
    bone("wing_R", (0.022, 0.0, 0.056), (0.11, 0.0, 0.075), "body")

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm


def r(deg: float) -> float:
    return math.radians(deg)


def animate_all(arm):
    bpy.context.scene.render.fps = FPS
    act = bpy.data.actions.new("fly")
    arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = FLY_FRAMES

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"

    for fr, ang, bob in ((0, 38, 0.0), (2, 0, -0.006), (4, -36, -0.010), (6, 0, -0.004), (8, 38, 0.0)):
        arm.pose.bones["body"].location = (0, 0, bob)
        arm.pose.bones["body"].keyframe_insert("location", frame=fr)
        arm.pose.bones["wing_L"].rotation_euler = (0, 0, r(ang))
        arm.pose.bones["wing_L"].keyframe_insert("rotation_euler", frame=fr)
        arm.pose.bones["wing_R"].rotation_euler = (0, 0, r(-ang))
        arm.pose.bones["wing_R"].keyframe_insert("rotation_euler", frame=fr)

    bpy.ops.object.mode_set(mode="OBJECT")
    track = arm.animation_data.nla_tracks.new()
    track.name = "fly"
    strip = track.strips.new("fly", 0, act)
    strip.action_frame_start = 0
    strip.action_frame_end = FLY_FRAMES
    arm.animation_data.action = None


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
    cam_data.lens = 55
    cam_data.clip_start = 0.005
    cam_data.clip_end = 20
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector((0.32, -0.44, 0.24))
    cam.rotation_euler = (Vector((0, -0.02, 0.015)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("fly")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(1)

    tmp_png = "/tmp/bee-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)

    targets = [str(PREVIEW_REPO)] + ([str(PREVIEW_EXTRA)] if PREVIEW_EXTRA else [])
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (240, 246, 242, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "[out.save(p, 'PNG') for p in %r]"
    ) % (tmp_png, targets)
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("bee preview saved:", targets)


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
        export_frame_step=1,
        export_optimize_animation_size=True,
    )
    print("exported:", GLB_PATH, GLB_PATH.stat().st_size, "bytes")


def main():
    clear_scene()
    mesh_obj = build_bee()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
