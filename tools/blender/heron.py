"""Build the Octoventure soft-toon white-faced heron and export src/assets/models/heron.glb.

Run from the repo with:
    blender -b --python tools/blender/heron.py -- /path/to/preview-heron.png

Style
-----
Graceful-yet-cute Australian white-faced heron in soft-toon style: soft coastal
blue-grey plumage with deeper slate wingtips, crisp snowy-white face and throat
mask, slender S-curved neck, long golden-yellow wading legs, sharp pale-yellow
and slate bill, sweeping wings, and big glossy eyes with bright gold iris rims
and crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, beak toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Height ~1.98 u, length ~1.45 u standing (SIZE.heron = 1.05).

Animations (24 fps, looping)
----------------------------
- idle  (48 fr / 2.0 s): poised wading stillness with gentle neck breath
- walk  (20 fr / 0.83 s): deliberate stately wading steps with neck bob
- fly   (16 fr / 0.67 s): slow graceful wingbeats with trailing golden legs
- glide (24 fr / 1.0 s): smooth coastal glide with curved neck & trailing legs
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "heron.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "heron-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("HERON_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("HERON_PREVIEW")
)

BLUE_GREY = (0x7F / 255, 0x95 / 255, 0xAA / 255, 1.0)
SLATE = (0x4E / 255, 0x62 / 255, 0x78 / 255, 1.0)
WHITE = (0xFA / 255, 0xFA / 255, 0xF7 / 255, 1.0)
GOLD_LEG = (0xE5 / 255, 0xB4 / 255, 0x38 / 255, 1.0)
BILL = (0x3E / 255, 0x46 / 255, 0x50 / 255, 1.0)
BILL_BASE = (0xD8 / 255, 0xB8 / 255, 0x52 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
IRIS = (0xE2 / 255, 0xC2 / 255, 0x36 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
WALK_FRAMES = 20
FLY_FRAMES = 16
GLIDE_FRAMES = 24


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba: tuple[float, float, float, float], rough: float = 0.76):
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


def build_heron():
    mats = {
        "grey": make_mat("HeronBlueGrey", BLUE_GREY, 0.78),
        "slate": make_mat("HeronSlate", SLATE, 0.76),
        "white": make_mat("HeronWhite", WHITE, 0.80),
        "leg": make_mat("HeronGoldLeg", GOLD_LEG, 0.58),
        "bill": make_mat("HeronBill", BILL, 0.44),
        "bill_base": make_mat("HeronBillBase", BILL_BASE, 0.48),
        "eye": make_mat("HeronEye", EYE, 0.12),
        "iris": make_mat("HeronIris", IRIS, 0.24),
        "hilite": make_mat("HeronHighlight", HILITE, 0.10),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Graceful oval coastal blue-grey body perched high on wading legs
    add(ellipsoid("torso", (0, 0.04, 1.18), (0.24, 0.46, 0.24), rot=(math.radians(18), 0, 0), segs=16, rings=10), "grey", "body")
    add(ellipsoid("chest_plume", (0, -0.26, 1.14), (0.17, 0.16, 0.20), segs=10, rings=8), "white", "body")
    add(ellipsoid("tail", (0, 0.56, 1.05), (0.14, 0.22, 0.045), rot=(math.radians(-18), 0, 0), segs=10, rings=6), "slate", "body")

    # Slender graceful S-curved neck
    neck = tube(
        "neck",
        [(0, -0.28, 1.24), (0, -0.34, 1.44), (0, -0.24, 1.64), (0, -0.32, 1.80)],
        [0.095, 0.072, 0.068, 0.076],
        sides=10,
    )
    add(neck, "grey", "head")
    add(ellipsoid("throat_white", (0, -0.36, 1.68), (0.068, 0.072, 0.15), segs=8, rings=6), "white", "head")

    # Cute heron head with iconic crisp white face mask & little crown plume
    add(ellipsoid("head_crown", (0, -0.30, 1.85), (0.145, 0.18, 0.14), segs=14, rings=10), "grey", "head")
    add(ellipsoid("face_mask", (0, -0.37, 1.83), (0.142, 0.14, 0.125), segs=12, rings=8), "white", "head")
    add(ellipsoid("crest_plume", (0, -0.10, 1.87), (0.045, 0.14, 0.035), rot=(math.radians(-10), 0, 0), segs=8, rings=6), "slate", "head")

    # Sharp pale-yellow/slate heron bill
    add(cone_part("bill_base", (0, -0.56, 1.83), 0.052, 0.036, 0.18, rot=(math.radians(90), 0, 0), segs=8), "bill_base", "head")
    add(cone_part("bill_tip", (0, -0.80, 1.83), 0.036, 0.008, 0.32, rot=(math.radians(90), 0, 0), segs=8), "bill", "head")

    # Big glossy eyes with bright lemon-gold iris & catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (sx * 0.115, -0.40, 1.87), (0.046, 0.050, 0.052), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.130, -0.415, 1.87), (0.036, 0.040, 0.043), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.154, -0.432, 1.888), (0.013, 0.015, 0.016), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.150, -0.404, 1.852), (0.008, 0.008, 0.008), segs=6, rings=4), "hilite", "head")

    # Sweeping blue-grey & slate wings
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"wing_in_{tag}", (sx * 0.58, 0.04, 1.24), (0.40, 0.24, 0.048), segs=12, rings=8), "grey", f"wing_{tag}")
        add(ellipsoid(f"wing_out_{tag}", (sx * 1.12, 0.08, 1.23), (0.36, 0.20, 0.038), rot=(0, 0, sx * math.radians(10)), segs=10, rings=6), "slate", f"wing_out_{tag}")

    # Long graceful golden-yellow wading legs
    for sx, tag in ((-1, "L"), (1, "R")):
        leg = tube(f"leg_{tag}", [(sx * 0.11, 0.02, 0.98), (sx * 0.11, 0.06, 0.52), (sx * 0.11, 0.02, 0.04)], [0.036, 0.024, 0.022], sides=8)
        add(leg, "leg", f"leg_{tag}")
        for tx, ty in ((-0.036, -0.060), (0.0, -0.078), (0.036, -0.060), (0.0, 0.056)):
            add(ellipsoid(f"toe_{tag}_{tx:.2f}_{ty:.2f}", (sx * 0.11 + tx, 0.02 + ty, 0.022), (0.016, 0.074, 0.016), segs=6, rings=4), "leg", f"leg_{tag}")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "HeronMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("HeronArmature")
    arm = bpy.data.objects.new("HeronArmature", arm_data)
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

    bone("root", (0, 0, 0), (0, 0, 0.30))
    bone("body", (0, 0, 1.18), (0, -0.32, 1.24), "root")
    bone("head", (0, -0.28, 1.32), (0, -0.45, 1.88), "body")
    bone("wing_L", (-0.22, 0.0, 1.24), (-0.86, 0.04, 1.24), "body")
    bone("wing_out_L", (-0.86, 0.04, 1.24), (-1.46, 0.10, 1.22), "wing_L")
    bone("wing_R", (0.22, 0.0, 1.24), (0.86, 0.04, 1.24), "body")
    bone("wing_out_R", (0.86, 0.04, 1.24), (1.46, 0.10, 1.22), "wing_R")
    bone("leg_L", (-0.11, 0.02, 0.98), (-0.11, 0.02, 0.04), "body")
    bone("leg_R", (0.11, 0.02, 0.98), (0.11, 0.02, 0.04), "body")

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

    # 1. idle: poised wading stillness
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.015 * math.sin(ph)))
        key_euler(arm.pose.bones["head"], fr, (r(4 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (0, 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (0, 0, 0))
        fold_wings(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. walk: stately wading stride
    act = ensure_action(arm, "walk", WALK_FRAMES)
    pose_mode(arm)
    for fr in range(0, WALK_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / WALK_FRAMES
        s = math.sin(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, abs(s) * 0.04))
        key_euler(arm.pose.bones["head"], fr, (r(8 * s), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (r(24 * s), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(-24 * s), 0, 0))
        fold_wings(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "walk")

    # 3. fly: slow sweeping wingbeats with trailing golden legs
    act = ensure_action(arm, "fly", FLY_FRAMES)
    pose_mode(arm)
    for fr in range(0, FLY_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / FLY_FRAMES
        flap = math.sin(ph)
        outer = math.sin(ph - 0.85)
        key_loc(arm.pose.bones["body"], fr, (0, 0, -0.05 * flap))
        key_euler(arm.pose.bones["body"], fr, (r(-14), 0, 0))
        key_euler(arm.pose.bones["head"], fr, (r(14), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(-40 * flap), 0, r(6)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-24 * outer), 0, 0))
        key_euler(arm.pose.bones["wing_R"], fr, (r(-40 * flap), 0, r(-6)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-24 * outer), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (r(78), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(78), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "fly")

    # 4. glide: smooth coastal glide
    act = ensure_action(arm, "glide", GLIDE_FRAMES)
    pose_mode(arm)
    for fr in range(0, GLIDE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / GLIDE_FRAMES
        s = math.sin(ph)
        key_euler(arm.pose.bones["body"], fr, (r(-12), 0, 0))
        key_euler(arm.pose.bones["head"], fr, (r(12), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(8 + 3 * s), 0, r(8)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-4), 0, r(6)))
        key_euler(arm.pose.bones["wing_R"], fr, (r(8 + 3 * s), 0, r(-8)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-4), 0, r(-6)))
        key_euler(arm.pose.bones["leg_L"], fr, (r(78), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(78), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "glide")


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
    cam.location = Vector((2.9, -3.3, 2.0))
    cam.rotation_euler = (Vector((0, -0.05, 1.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/heron-preview-raw.png"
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
    print("heron preview saved:", targets)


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
    mesh_obj = build_heron()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
