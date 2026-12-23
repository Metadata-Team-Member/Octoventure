"""Build the Octoventure soft-toon Australian wedge-tailed eagle and export src/assets/models/eagle.glb.

Run from the repo with:
    blender -b --python tools/blender/eagle.py -- /path/to/preview-eagle.png

Style
-----
Majestic-yet-cute Australian wedge-tailed eagle in soft-toon style: rich dark
espresso-chestnut plumage, golden-tawny nape feathers, unmistakable diamond /
wedge-shaped tail, curved golden hooked beak, broad soaring wings with splayed
primary feather tips, feathered legs with golden talons, and big expressive
eyes with warm amber-gold iris rims and crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, beak toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Length ~2.95 u, broad wingspan ~5.3 u (SIZE.eagle = 1.3).

Animations (24 fps, looping)
----------------------------
- idle  (48 fr / 2.0 s): regal perched stance with folded wings and alert head
- fly   (16 fr / 0.67 s): deep powerful soaring wingbeats
- glide (24 fr / 1.0 s): broad thermal-soaring glide with gentle wingtip flex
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "eagle.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "eagle-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("EAGLE_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("EAGLE_PREVIEW")
)

ESPRESSO = (0x38 / 255, 0x25 / 255, 0x1A / 255, 1.0)
DARK_WING = (0x22 / 255, 0x17 / 255, 0x12 / 255, 1.0)
TAWNY = (0xC8 / 255, 0x8A / 255, 0x36 / 255, 1.0)
GOLD_BEAK = (0xF0 / 255, 0xB8 / 255, 0x3A / 255, 1.0)
BEAK_TIP = (0x3D / 255, 0x2D / 255, 0x22 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
IRIS = (0xD9 / 255, 0x94 / 255, 0x26 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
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


def build_eagle():
    mats = {
        "espresso": make_mat("EagleEspresso", ESPRESSO, 0.78),
        "dark": make_mat("EagleDarkWing", DARK_WING, 0.76),
        "tawny": make_mat("EagleTawny", TAWNY, 0.78),
        "gold": make_mat("EagleGoldBeak", GOLD_BEAK, 0.42),
        "tip": make_mat("EagleBeakTip", BEAK_TIP, 0.40),
        "eye": make_mat("EagleEye", EYE, 0.12),
        "iris": make_mat("EagleIris", IRIS, 0.24),
        "hilite": make_mat("EagleHighlight", HILITE, 0.10),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Broad regal raptor torso
    add(ellipsoid("torso", (0, 0.04, 0.92), (0.44, 0.74, 0.40), rot=(math.radians(10), 0, 0), segs=16, rings=10), "espresso", "body")
    add(ellipsoid("mantle", (0, -0.20, 1.18), (0.36, 0.36, 0.18), rot=(math.radians(12), 0, 0), segs=12, rings=8), "tawny", "body")

    # Regal yet cute wedge-tailed eagle head with golden-tawny nape & brow ridge
    add(ellipsoid("head", (0, -0.66, 1.32), (0.30, 0.34, 0.28), segs=16, rings=12), "espresso", "head")
    add(ellipsoid("nape_gold", (0, -0.44, 1.36), (0.26, 0.24, 0.20), segs=12, rings=8), "tawny", "head")
    # Curved golden hooked beak
    add(cone_part("beak_base", (0, -1.04, 1.29), 0.115, 0.068, 0.28, rot=(math.radians(92), 0, 0), segs=10), "gold", "head")
    add(cone_part("beak_hook", (0, -1.21, 1.23), 0.066, 0.014, 0.20, rot=(math.radians(130), 0, 0), segs=8), "tip", "head")

    # Expressive big glossy raptor eyes with amber-gold iris & catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"brow_{tag}", (sx * 0.21, -0.78, 1.46), (0.09, 0.14, 0.045), rot=(0, sx * math.radians(-10), 0), segs=8, rings=6), "tawny", "head")
        add(ellipsoid(f"iris_{tag}", (sx * 0.23, -0.78, 1.36), (0.068, 0.075, 0.078), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.252, -0.798, 1.36), (0.052, 0.058, 0.062), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.286, -0.824, 1.386), (0.018, 0.020, 0.021), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.280, -0.780, 1.334), (0.010, 0.010, 0.010), segs=6, rings=4), "hilite", "head")

    # Unmistakable diamond / wedge-shaped tail!
    add(ellipsoid("tail_wide", (0, 0.94, 0.84), (0.42, 0.34, 0.052), rot=(math.radians(-6), 0, 0), segs=12, rings=6), "espresso", "tail")
    add(cone_part("tail_wedge", (0, 1.42, 0.78), 0.38, 0.04, 0.68, rot=(math.radians(-84), 0, 0), segs=6), "dark", "tail")

    # Broad soaring wings with golden leading bar & splayed primary feather tips
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"wing_in_{tag}", (sx * 1.00, 0.02, 1.02), (0.72, 0.44, 0.075), segs=12, rings=8), "espresso", f"wing_{tag}")
        add(ellipsoid(f"wing_bar_{tag}", (sx * 0.94, -0.18, 1.06), (0.62, 0.14, 0.045), segs=10, rings=6), "tawny", f"wing_{tag}")
        add(ellipsoid(f"wing_out_{tag}", (sx * 1.98, 0.08, 1.01), (0.58, 0.34, 0.052), rot=(0, 0, sx * math.radians(8)), segs=10, rings=6), "dark", f"wing_out_{tag}")
        # Iconic splayed finger-like primary feathers at the wingtips
        for fi, (fy, fz, fang) in enumerate(((-0.18, 0.04, -14), (-0.04, 0.02, -4), (0.10, 0.0, 6), (0.24, -0.02, 16))):
            add(ellipsoid(f"prim_{tag}_{fi}", (sx * 2.52, 0.08 + fy, 1.01 + fz), (0.24, 0.048, 0.024), rot=(0, sx * math.radians(10), sx * math.radians(fang)), segs=8, rings=4), "dark", f"wing_out_{tag}")

    # Feathered legs down to golden talons
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"thigh_{tag}", (sx * 0.22, 0.06, 0.56), (0.14, 0.15, 0.22), segs=10, rings=6), "espresso", f"leg_{tag}")
        leg = tube(f"leg_{tag}", [(sx * 0.22, 0.06, 0.42), (sx * 0.22, 0.04, 0.06)], [0.065, 0.048], sides=8)
        add(leg, "gold", f"leg_{tag}")
        for tx, ty in ((-0.052, -0.085), (0.0, -0.105), (0.052, -0.085), (0.0, 0.080)):
            add(ellipsoid(f"talon_{tag}_{tx:.2f}_{ty:.2f}", (sx * 0.22 + tx, 0.04 + ty, 0.040), (0.032, 0.092, 0.030), segs=6, rings=4), "gold", f"leg_{tag}")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "EagleMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("EagleArmature")
    arm = bpy.data.objects.new("EagleArmature", arm_data)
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
    bone("body", (0, 0, 0.92), (0, -0.45, 0.98), "root")
    bone("head", (0, -0.48, 1.24), (0, -1.10, 1.32), "body")
    bone("tail", (0, 0.72, 0.86), (0, 1.65, 0.76), "body")
    bone("wing_L", (-0.40, 0.0, 1.02), (-1.52, 0.04, 1.02), "body")
    bone("wing_out_L", (-1.52, 0.04, 1.02), (-2.68, 0.10, 1.00), "wing_L")
    bone("wing_R", (0.40, 0.0, 1.02), (1.52, 0.04, 1.02), "body")
    bone("wing_out_R", (1.52, 0.04, 1.02), (2.68, 0.10, 1.00), "wing_R")
    bone("leg_L", (-0.22, 0.06, 0.62), (-0.22, 0.04, 0.05), "body")
    bone("leg_R", (0.22, 0.06, 0.62), (0.22, 0.04, 0.05), "body")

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

    # 1. idle: perched regal stance
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.02 * math.sin(ph)))
        key_euler(arm.pose.bones["head"], fr, (r(3 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(-14), r(-22), r(-78)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-6), 0, r(-20)))
        key_euler(arm.pose.bones["wing_R"], fr, (r(-14), r(22), r(78)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-6), 0, r(20)))
        key_euler(arm.pose.bones["leg_L"], fr, (0, 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (0, 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. fly: deep powerful wingbeats
    act = ensure_action(arm, "fly", FLY_FRAMES)
    pose_mode(arm)
    for fr in range(0, FLY_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / FLY_FRAMES
        flap = math.sin(ph)
        outer = math.sin(ph - 0.85)
        key_loc(arm.pose.bones["body"], fr, (0, 0, -0.06 * flap))
        key_euler(arm.pose.bones["body"], fr, (r(-8), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(-36 * flap), 0, r(6)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-24 * outer), 0, 0))
        key_euler(arm.pose.bones["wing_R"], fr, (r(-36 * flap), 0, r(-6)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-24 * outer), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (r(64), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(64), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "fly")

    # 3. glide: broad thermal soaring with gentle upward dihedral
    act = ensure_action(arm, "glide", GLIDE_FRAMES)
    pose_mode(arm)
    for fr in range(0, GLIDE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / GLIDE_FRAMES
        s = math.sin(ph)
        key_euler(arm.pose.bones["body"], fr, (r(-6), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(12 + 3 * s), 0, r(4)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(6 + 2 * s), 0, r(4)))
        key_euler(arm.pose.bones["wing_R"], fr, (r(12 + 3 * s), 0, r(-4)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(6 + 2 * s), 0, r(-4)))
        key_euler(arm.pose.bones["leg_L"], fr, (r(64), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(64), 0, 0))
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
    cam_data.lens = 42
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.location = Vector((3.8, -4.6, 3.0))
    cam.rotation_euler = (Vector((0, 0.10, 1.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    # Render in soaring glide pose so the iconic wedge tail + broad splayed wings shine!
    arm.animation_data.use_nla = False
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    arm.animation_data.action = bpy.data.actions.get("glide")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/eagle-preview-raw.png"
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
    print("eagle preview saved:", targets)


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
    mesh_obj = build_eagle()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
