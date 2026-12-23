"""Build the Octoventure soft-toon laughing kookaburra and export src/assets/models/kookaburra.glb.

Run from the repo with:
    blender -b --python tools/blender/kookaburra.py -- /path/to/preview-kookaburra.png

Style
-----
Cute plump Australian laughing kookaburra in soft-toon style: oversized
rounded cream-white head with warm chestnut crown patch and iconic cheek
eye-stripe, big sturdy two-tone beak (dark upper, pale cream lower), rich
chocolate-brown wings flecked with sky-blue spots, cinnamon barred tail with
white tip, and big glossy eyes with crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, beak toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Length ~1.95 u, height ~1.40 u perched (SIZE.kookaburra = 1.05).

Animations (24 fps, looping)
----------------------------
- idle  (48 fr / 2.0 s): cosy perched breath, tail bob, curious head tilt
- fly   (12 fr / 0.5 s): sturdy flapping flight with tucked feet
- glide (24 fr / 1.0 s): smooth swooping glide
- laugh (24 fr / 1.0 s): iconic head-tilted-back laughing bob with wagging tail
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "kookaburra.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "kookaburra-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("KOOKABURRA_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("KOOKABURRA_PREVIEW")
)

CREAM = (0xF8 / 255, 0xF2 / 255, 0xE4 / 255, 1.0)
CHESTNUT = (0x6B / 255, 0x44 / 255, 0x29 / 255, 1.0)
CHOC = (0x4A / 255, 0x31 / 255, 0x22 / 255, 1.0)
SKY = (0x5A / 255, 0xC4 / 255, 0xE8 / 255, 1.0)
CINNAMON = (0xC9 / 255, 0x78 / 255, 0x3E / 255, 1.0)
BEAK_TOP = (0x2B / 255, 0x2A / 255, 0x2C / 255, 1.0)
BEAK_BOT = (0xEB / 255, 0xD9 / 255, 0xAE / 255, 1.0)
LEG = (0x7D / 255, 0x6A / 255, 0x56 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
IRIS = (0x5E / 255, 0x3A / 255, 0x20 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
FLY_FRAMES = 12
GLIDE_FRAMES = 24
LAUGH_FRAMES = 24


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


def tube(name: str, pts, radii, sides=8):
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


def build_kookaburra():
    mats = {
        "cream": make_mat("KookaCream", CREAM, 0.80),
        "chestnut": make_mat("KookaChestnut", CHESTNUT, 0.80),
        "choc": make_mat("KookaChoc", CHOC, 0.78),
        "sky": make_mat("KookaSky", SKY, 0.65),
        "cinnamon": make_mat("KookaCinnamon", CINNAMON, 0.78),
        "beak_top": make_mat("KookaBeakTop", BEAK_TOP, 0.42),
        "beak_bot": make_mat("KookaBeakBot", BEAK_BOT, 0.46),
        "leg": make_mat("KookaLeg", LEG, 0.72),
        "eye": make_mat("KookaEye", EYE, 0.12),
        "iris": make_mat("KookaIris", IRIS, 0.25),
        "hilite": make_mat("KookaHighlight", HILITE, 0.10),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Plump chunky cream belly & chocolate-brown back
    add(ellipsoid("torso", (0, 0.04, 0.68), (0.36, 0.48, 0.34), rot=(math.radians(16), 0, 0), segs=16, rings=10), "cream", "body")
    add(ellipsoid("back", (0, 0.10, 0.84), (0.32, 0.40, 0.20), rot=(math.radians(16), 0, 0), segs=12, rings=8), "choc", "body")

    # Iconic oversized rounded kookaburra head!
    add(ellipsoid("head", (0, -0.28, 1.08), (0.33, 0.34, 0.30), segs=16, rings=12), "cream", "head")
    add(ellipsoid("crown", (0, -0.24, 1.32), (0.20, 0.24, 0.095), segs=12, rings=8), "chestnut", "head")
    # Signature dark chestnut cheek eye-stripe
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"stripe_{tag}", (sx * 0.27, -0.24, 1.09), (0.08, 0.24, 0.075), rot=(0, 0, sx * math.radians(-12)), segs=10, rings=6), "chestnut", "head")

    # Big sturdy two-tone kookaburra beak
    add(cone_part("beak_top", (0, -0.78, 1.10), 0.115, 0.018, 0.50, rot=(math.radians(92), 0, 0), segs=10), "beak_top", "head")
    add(cone_part("beak_bot", (0, -0.74, 1.03), 0.095, 0.016, 0.44, rot=(math.radians(86), 0, 0), segs=10), "beak_bot", "head")

    # Big glossy friendly eyes with crisp catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (sx * 0.24, -0.44, 1.13), (0.068, 0.072, 0.076), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.265, -0.46, 1.132), (0.052, 0.056, 0.062), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.300, -0.484, 1.158), (0.018, 0.020, 0.021), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.294, -0.442, 1.108), (0.010, 0.010, 0.010), segs=6, rings=4), "hilite", "head")

    # Barred cinnamon-and-white tail
    add(ellipsoid("tail_main", (0, 0.68, 0.58), (0.19, 0.34, 0.050), rot=(math.radians(-16), 0, 0), segs=10, rings=6), "cinnamon", "tail")
    for ty, tz in ((0.58, 0.62), (0.74, 0.57)):
        add(ellipsoid(f"tbar_{ty:.2f}", (0, ty, tz), (0.195, 0.045, 0.054), rot=(math.radians(-16), 0, 0), segs=8, rings=4), "choc", "tail")
    add(ellipsoid("tail_tip", (0, 0.94, 0.50), (0.17, 0.10, 0.044), rot=(math.radians(-16), 0, 0), segs=8, rings=6), "cream", "tail")

    # Chocolate wings with bright sky-blue shoulder flecks
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"wing_in_{tag}", (sx * 0.62, 0.06, 0.78), (0.38, 0.26, 0.065), segs=12, rings=8), "choc", f"wing_{tag}")
        for fx, fy in ((0.46, 0.00), (0.64, 0.04), (0.56, 0.12)):
            add(ellipsoid(f"sky_{tag}_{fx:.2f}", (sx * fx, fy, 0.84), (0.075, 0.055, 0.025), segs=8, rings=6), "sky", f"wing_{tag}")
        add(ellipsoid(f"wing_out_{tag}", (sx * 1.12, 0.10, 0.77), (0.34, 0.20, 0.046), rot=(0, 0, sx * math.radians(8)), segs=10, rings=6), "choc", f"wing_out_{tag}")

    # Short sturdy perching legs
    for sx, tag in ((-1, "L"), (1, "R")):
        leg = tube(f"leg_{tag}", [(sx * 0.14, 0.04, 0.42), (sx * 0.14, 0.06, 0.20), (sx * 0.14, 0.02, 0.04)], [0.052, 0.036, 0.032], sides=8)
        add(leg, "leg", f"leg_{tag}")
        for tx, ty in ((-0.032, -0.050), (0.0, -0.068), (0.032, -0.050), (0.0, 0.050)):
            add(ellipsoid(f"toe_{tag}_{tx:.2f}_{ty:.2f}", (sx * 0.14 + tx, 0.02 + ty, 0.026), (0.022, 0.064, 0.020), segs=6, rings=4), "leg", f"leg_{tag}")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "KookaburraMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("KookaburraArmature")
    arm = bpy.data.objects.new("KookaburraArmature", arm_data)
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

    bone("root", (0, 0, 0), (0, 0, 0.22))
    bone("body", (0, 0, 0.68), (0, -0.30, 0.76), "root")
    bone("head", (0, -0.22, 0.96), (0, -0.82, 1.08), "body")
    bone("tail", (0, 0.46, 0.62), (0, 1.00, 0.48), "body")
    bone("wing_L", (-0.30, 0.02, 0.78), (-0.86, 0.06, 0.78), "body")
    bone("wing_out_L", (-0.86, 0.06, 0.78), (-1.42, 0.12, 0.76), "wing_L")
    bone("wing_R", (0.30, 0.02, 0.78), (0.86, 0.06, 0.78), "body")
    bone("wing_out_R", (0.86, 0.06, 0.78), (1.42, 0.12, 0.76), "wing_R")
    bone("leg_L", (-0.14, 0.04, 0.42), (-0.14, 0.02, 0.04), "body")
    bone("leg_R", (0.14, 0.04, 0.42), (0.14, 0.02, 0.04), "body")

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


def fold_wings(arm, fr):
    key_euler(arm.pose.bones["wing_L"], fr, (r(-14), r(-24), r(-78)))
    key_euler(arm.pose.bones["wing_out_L"], fr, (r(-6), 0, r(-18)))
    key_euler(arm.pose.bones["wing_R"], fr, (r(-14), r(24), r(78)))
    key_euler(arm.pose.bones["wing_out_R"], fr, (r(-6), 0, r(18)))

def animate_all(arm):
    bpy.context.scene.render.fps = FPS

    # 1. idle
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.015 * math.sin(ph)))
        key_euler(arm.pose.bones["head"], fr, (r(4 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (r(6 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (0, 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (0, 0, 0))
        fold_wings(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. fly
    act = ensure_action(arm, "fly", FLY_FRAMES)
    pose_mode(arm)
    for fr in range(0, FLY_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / FLY_FRAMES
        flap = math.sin(ph)
        outer = math.sin(ph - 0.8)
        key_loc(arm.pose.bones["body"], fr, (0, 0, -0.04 * flap))
        key_euler(arm.pose.bones["body"], fr, (r(-14), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(-42 * flap), 0, r(6)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-24 * outer), 0, 0))
        key_euler(arm.pose.bones["wing_R"], fr, (r(-42 * flap), 0, r(-6)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-24 * outer), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (r(58), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(58), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "fly")

    # 3. glide
    act = ensure_action(arm, "glide", GLIDE_FRAMES)
    pose_mode(arm)
    for fr in range(0, GLIDE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / GLIDE_FRAMES
        s = math.sin(ph)
        key_euler(arm.pose.bones["body"], fr, (r(-10), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(8 + 3 * s), 0, r(10)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-4), 0, r(6)))
        key_euler(arm.pose.bones["wing_R"], fr, (r(8 + 3 * s), 0, r(-10)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-4), 0, r(-6)))
        key_euler(arm.pose.bones["leg_L"], fr, (r(58), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(58), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "glide")

    # 4. laugh: joyful head-back cackle bob
    act = ensure_action(arm, "laugh", LAUGH_FRAMES)
    pose_mode(arm)
    for fr in range(0, LAUGH_FRAMES + 1, 3):
        ph = 2 * math.pi * fr / LAUGH_FRAMES
        bob = math.sin(ph * 3)
        key_euler(arm.pose.bones["head"], fr, (r(24 + 10 * bob), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (r(16 + 14 * bob), 0, 0))
        fold_wings(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "laugh")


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
    cam.location = Vector((2.5, -2.9, 1.75))
    cam.rotation_euler = (Vector((0, -0.05, 0.78)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/kookaburra-preview-raw.png"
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
    print("kookaburra preview saved:", targets)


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
    mesh_obj = build_kookaburra()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
