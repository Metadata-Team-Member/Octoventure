"""Build the Octoventure soft-toon Australian magpie and export src/assets/models/magpie.glb.

Run from the repo with:
    blender -b --python tools/blender/magpie.py -- /path/to/preview-magpie.png

Style
-----
Iconic Australian magpie in cute soft-toon style: crisp glossy black and snowy
white pied plumage (white nape, back saddle, shoulder wing bar, and rump),
pale blue-grey pointed beak with dark tip, sturdy dark legs, and big glossy
eyes with warm chestnut iris rims and crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, beak toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Length ~2.25 u, height ~1.45 u perched (SIZE.magpie = 1.0).

Animations (24 fps, looping)
----------------------------
- idle  (48 fr / 2.0 s): alert perched breathing, subtle head tilt, folded wings
- walk  (16 fr / 0.67 s): jaunty hopping-stride walk with tail bob
- fly   (12 fr / 0.5 s): strong flapping wingbeats with tucked legs
- glide (24 fr / 1.0 s): sleek swooping glide with spread pied wings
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "magpie.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "magpie-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("MAGPIE_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("MAGPIE_PREVIEW")
)

BLACK = (0x1C / 255, 0x1F / 255, 0x26 / 255, 1.0)
WHITE = (0xFB / 255, 0xFB / 255, 0xF8 / 255, 1.0)
BEAK = (0xB8 / 255, 0xC4 / 255, 0xCE / 255, 1.0)
BEAK_TIP = (0x26 / 255, 0x2A / 255, 0x30 / 255, 1.0)
LEG = (0x2A / 255, 0x2E / 255, 0x34 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
IRIS = (0x8F / 255, 0x2E / 255, 0x1E / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
WALK_FRAMES = 16
FLY_FRAMES = 12
GLIDE_FRAMES = 24


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba: tuple[float, float, float, float], rough: float = 0.72):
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


def build_magpie():
    mats = {
        "black": make_mat("MagpieBlack", BLACK, 0.65),
        "white": make_mat("MagpieWhite", WHITE, 0.78),
        "beak": make_mat("MagpieBeak", BEAK, 0.45),
        "beak_tip": make_mat("MagpieBeakTip", BEAK_TIP, 0.42),
        "leg": make_mat("MagpieLeg", LEG, 0.68),
        "eye": make_mat("MagpieEye", EYE, 0.12),
        "iris": make_mat("MagpieIris", IRIS, 0.25),
        "hilite": make_mat("MagpieHighlight", HILITE, 0.10),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Plump sleek pied body
    add(ellipsoid("torso", (0, 0.04, 0.74), (0.31, 0.56, 0.30), rot=(math.radians(12), 0, 0), segs=16, rings=10), "black", "body")
    # Snowy white nape, upper back saddle & white rump
    add(ellipsoid("white_nape", (0, -0.14, 0.96), (0.25, 0.34, 0.14), rot=(math.radians(16), 0, 0), segs=12, rings=8), "white", "body")
    add(ellipsoid("white_rump", (0, 0.44, 0.78), (0.22, 0.20, 0.16), segs=10, rings=8), "white", "body")

    # Cute rounded magpie head
    add(ellipsoid("head", (0, -0.44, 1.12), (0.24, 0.26, 0.24), segs=16, rings=12), "black", "head")
    add(ellipsoid("head_nape", (0, -0.28, 1.10), (0.19, 0.15, 0.17), segs=10, rings=8), "white", "head")
    # Iconic pale blue-grey magpie beak with dark tip
    add(cone_part("beak_base", (0, -0.74, 1.09), 0.082, 0.042, 0.28, rot=(math.radians(90), 0, 0), segs=10), "beak", "head")
    add(cone_part("beak_tip", (0, -0.94, 1.09), 0.042, 0.010, 0.16, rot=(math.radians(90), 0, 0), segs=8), "beak_tip", "head")

    # Big glossy eyes with chestnut iris & bright white catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (sx * 0.185, -0.53, 1.16), (0.056, 0.064, 0.068), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.204, -0.545, 1.16), (0.044, 0.050, 0.055), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.232, -0.568, 1.184), (0.015, 0.018, 0.019), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.228, -0.532, 1.138), (0.009, 0.010, 0.010), segs=6, rings=4), "hilite", "head")

    # Pied tail (white base + broad black terminal band)
    add(ellipsoid("tail_base", (0, 0.72, 0.68), (0.16, 0.26, 0.045), rot=(math.radians(-10), 0, 0), segs=10, rings=6), "white", "tail")
    add(ellipsoid("tail_tip", (0, 1.04, 0.61), (0.20, 0.30, 0.040), rot=(math.radians(-10), 0, 0), segs=10, rings=6), "black", "tail")

    # Wings built in spread flight pose (folded in idle/walk via bone rotation!)
    for sx, tag in ((-1, "L"), (1, "R")):
        # Inner wing with iconic white shoulder bar
        add(ellipsoid(f"wing_in_{tag}", (sx * 0.62, 0.02, 0.84), (0.42, 0.26, 0.055), segs=12, rings=8), "black", f"wing_{tag}")
        add(ellipsoid(f"wing_bar_{tag}", (sx * 0.56, -0.04, 0.87), (0.34, 0.14, 0.045), segs=10, rings=6), "white", f"wing_{tag}")
        # Outer wing primaries
        add(ellipsoid(f"wing_out_{tag}", (sx * 1.18, 0.06, 0.83), (0.38, 0.21, 0.042), rot=(0, 0, sx * math.radians(10)), segs=10, rings=6), "black", f"wing_out_{tag}")

    # Sturdy dark magpie legs with cute toes
    for sx, tag in ((-1, "L"), (1, "R")):
        leg = tube(f"leg_{tag}", [(sx * 0.14, 0.06, 0.52), (sx * 0.14, 0.10, 0.28), (sx * 0.14, 0.04, 0.04)], [0.048, 0.032, 0.028], sides=8)
        add(leg, "leg", f"leg_{tag}")
        for tx, ty in ((-0.032, -0.055), (0.0, -0.072), (0.032, -0.055), (0.0, 0.052)):
            add(ellipsoid(f"toe_{tag}_{tx:.2f}_{ty:.2f}", (sx * 0.14 + tx, 0.04 + ty, 0.026), (0.020, 0.068, 0.020), segs=6, rings=4), "leg", f"leg_{tag}")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "MagpieMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("MagpieArmature")
    arm = bpy.data.objects.new("MagpieArmature", arm_data)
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

    bone("root", (0, 0, 0), (0, 0, 0.25))
    bone("body", (0, 0, 0.74), (0, -0.35, 0.80), "root")
    bone("head", (0, -0.34, 1.02), (0, -0.82, 1.12), "body")
    bone("tail", (0, 0.56, 0.72), (0, 1.15, 0.58), "body")
    bone("wing_L", (-0.28, -0.02, 0.84), (-0.90, 0.02, 0.84), "body")
    bone("wing_out_L", (-0.90, 0.02, 0.84), (-1.52, 0.08, 0.82), "wing_L")
    bone("wing_R", (0.28, -0.02, 0.84), (0.90, 0.02, 0.84), "body")
    bone("wing_out_R", (0.90, 0.02, 0.84), (1.52, 0.08, 0.82), "wing_R")
    bone("leg_L", (-0.14, 0.06, 0.52), (-0.14, 0.04, 0.04), "body")
    bone("leg_R", (0.14, 0.06, 0.52), (0.14, 0.04, 0.04), "body")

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
        key_euler(arm.pose.bones["tail"], fr, (r(4 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (0, 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (0, 0, 0))
        fold_wings(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. walk
    act = ensure_action(arm, "walk", WALK_FRAMES)
    pose_mode(arm)
    for fr in range(0, WALK_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / WALK_FRAMES
        s = math.sin(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, abs(s) * 0.05))
        key_euler(arm.pose.bones["body"], fr, (r(5 * abs(s)), 0, r(4 * s)))
        key_euler(arm.pose.bones["head"], fr, (r(-6 * abs(s)), 0, 0))
        key_euler(arm.pose.bones["tail"], fr, (r(8 * abs(s)), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (r(28 * s), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(-28 * s), 0, 0))
        fold_wings(arm, fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "walk")

    # 3. fly: strong wingbeats
    act = ensure_action(arm, "fly", FLY_FRAMES)
    pose_mode(arm)
    for fr in range(0, FLY_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / FLY_FRAMES
        flap = math.sin(ph)
        outer = math.sin(ph - 0.8)
        key_loc(arm.pose.bones["body"], fr, (0, 0, -0.04 * flap))
        key_euler(arm.pose.bones["body"], fr, (r(-12), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(-44 * flap), 0, r(6)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-26 * outer), 0, 0))
        key_euler(arm.pose.bones["wing_R"], fr, (r(-44 * flap), 0, r(-6)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-26 * outer), 0, 0))
        key_euler(arm.pose.bones["leg_L"], fr, (r(62), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(62), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "fly")

    # 4. glide: sleek soaring
    act = ensure_action(arm, "glide", GLIDE_FRAMES)
    pose_mode(arm)
    for fr in range(0, GLIDE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / GLIDE_FRAMES
        s = math.sin(ph)
        key_euler(arm.pose.bones["body"], fr, (r(-10), 0, 0))
        key_euler(arm.pose.bones["wing_L"], fr, (r(8 + 4 * s), 0, r(10)))
        key_euler(arm.pose.bones["wing_out_L"], fr, (r(-4), 0, r(6)))
        key_euler(arm.pose.bones["wing_R"], fr, (r(8 + 4 * s), 0, r(-10)))
        key_euler(arm.pose.bones["wing_out_R"], fr, (r(-4), 0, r(-6)))
        key_euler(arm.pose.bones["leg_L"], fr, (r(62), 0, 0))
        key_euler(arm.pose.bones["leg_R"], fr, (r(62), 0, 0))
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
    cam.location = Vector((2.6, -3.0, 1.75))
    cam.rotation_euler = (Vector((0, 0.05, 0.78)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/magpie-preview-raw.png"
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
    print("magpie preview saved:", targets)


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
    mesh_obj = build_magpie()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
