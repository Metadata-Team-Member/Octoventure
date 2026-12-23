"""Build the Octoventure soft-toon Australian carpet python and export src/assets/models/snake.glb.

Run from the repo with:
    blender -b --python tools/blender/snake.py -- /path/to/preview-snake.png

Style
-----
Cute, non-scary Australian coastal carpet python in soft-toon style:
smooth rounded S-curved body with warm olive-gold base, high-contrast dark
chocolate saddle bands edged in pale cream (colour-blind friendly), soft cream
belly, friendly rounded snout, big glossy dark eyes with warm amber iris rims
and crisp white catchlights, and a tiny forked coral tongue.

Scale & Orientation
-------------------
Blender +Z up, nose toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Length ~2.25 u, height ~0.40 u (drawn at SIZE.snake = 0.9).

Animations (24 fps, looping)
----------------------------
- idle    (48 fr / 2.0 s): gentle coiled sway, head bob, tiny tongue flick
- slither (16 fr / 0.67 s): smooth sinusoidal S-wave along the segmented spine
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "snake.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "snake-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("SNAKE_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("SNAKE_PREVIEW")
)

# Soft-toon palette (authored sRGB, matched in src/world/snakeModel.js)
GOLD = (0xC9 / 255, 0xA4 / 255, 0x46 / 255, 1.0)
CHOC = (0x3A / 255, 0x26 / 255, 0x18 / 255, 1.0)
CREAM = (0xF5 / 255, 0xE9 / 255, 0xC8 / 255, 1.0)
TONGUE = (0xEE / 255, 0x63 / 255, 0x74 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
IRIS = (0xB8 / 255, 0x7A / 255, 0x28 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
SLITHER_FRAMES = 16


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


def ellipsoid(name: str, loc, rad, rot=(0, 0, 0), segs=12, rings=8):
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


# Spine centerline from neck (-Y) to tail (+Y) in a smooth S-curve
SPINE_PTS = [
    (0.00, -0.78, 0.23),   # 0: neck start
    (0.06, -0.52, 0.14),   # 1
    (0.18, -0.24, 0.12),   # 2
    (0.20, 0.04, 0.12),    # 3
    (0.04, 0.30, 0.115),   # 4
    (-0.16, 0.56, 0.11),   # 5
    (-0.18, 0.82, 0.10),   # 6
    (-0.04, 1.04, 0.08),   # 7
    (0.08, 1.24, 0.06),    # 8
    (0.14, 1.40, 0.04),    # 9: tail tip
]
SPINE_RADS = [0.098, 0.115, 0.128, 0.130, 0.125, 0.118, 0.104, 0.085, 0.060, 0.025]
SEG_BONES = ["seg0", "seg0", "seg1", "seg1", "seg2", "seg2", "seg3", "seg3", "seg4"]


def build_snake():
    mats = {
        "gold": make_mat("SnakeGold", GOLD, 0.72),
        "choc": make_mat("SnakeChoc", CHOC, 0.74),
        "cream": make_mat("SnakeCream", CREAM, 0.76),
        "tongue": make_mat("SnakeTongue", TONGUE, 0.45),
        "eye": make_mat("SnakeEye", EYE, 0.12),
        "iris": make_mat("SnakeIris", IRIS, 0.22),
        "hilite": make_mat("SnakeHighlight", HILITE, 0.10),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Build one continuous smooth snake body tube with per-ring bone weights (zero pinch seams)
    dense_pts, dense_rads, dense_bones = [], [], []
    for i in range(len(SPINE_PTS) - 1):
        p0, p1 = Vector(SPINE_PTS[i]), Vector(SPINE_PTS[i + 1])
        r0, r1 = SPINE_RADS[i], SPINE_RADS[i + 1]
        for sub in (0.0, 0.5):
            dense_pts.append(p0.lerp(p1, sub))
            dense_rads.append(r0 + (r1 - r0) * sub)
            dense_bones.append(SEG_BONES[i])
    dense_pts.append(Vector(SPINE_PTS[-1]))
    dense_rads.append(SPINE_RADS[-1])
    dense_bones.append(SEG_BONES[-1])
    sides = 12
    body_obj = tube("snake_body", dense_pts, dense_rads, sides=sides)
    body_obj.data.materials.clear()
    body_obj.data.materials.append(mats["gold"])
    vg_map = {}
    for bn in set(SEG_BONES):
        vg_map[bn] = body_obj.vertex_groups.new(name=bn)
    for ring_i, bn in enumerate(dense_bones):
        v_indices = list(range(ring_i * sides, (ring_i + 1) * sides))
        vg_map[bn].add(v_indices, 1.0, "REPLACE")
    parts.append(body_obj)

    for i in range(len(SPINE_PTS) - 1):
        p0, p1 = Vector(SPINE_PTS[i]), Vector(SPINE_PTS[i + 1])
        r0, r1 = SPINE_RADS[i], SPINE_RADS[i + 1]
        pm = p0.lerp(p1, 0.5)
        rm = (r0 + r1) * 0.5
        bname = SEG_BONES[i]
        # High-contrast chocolate saddle diamond edged with cream ring
        if i < len(SPINE_PTS) - 2:
            tangent = (p1 - p0).normalized()
            yaw = math.atan2(-tangent.x, tangent.y)
            add(ellipsoid(f"cream_band_{i}", (pm.x, pm.y, pm.z + rm * 0.24), (rm * 0.99, 0.095, rm * 0.80), rot=(0, 0, yaw), segs=10, rings=6), "cream", bname)
            add(ellipsoid(f"choc_band_{i}", (pm.x, pm.y, pm.z + rm * 0.30), (rm * 0.92, 0.072, rm * 0.76), rot=(0, 0, yaw), segs=10, rings=6), "choc", bname)

    # Cute rounded friendly python head (slightly raised so eyes read clearly!)
    add(ellipsoid("head_main", (0, -0.94, 0.28), (0.175, 0.22, 0.135), segs=14, rings=10), "gold", "head")
    add(ellipsoid("head_crown", (0, -0.91, 0.36), (0.115, 0.13, 0.065), segs=10, rings=6), "choc", "head")
    add(ellipsoid("head_jaw", (0, -0.98, 0.205), (0.135, 0.18, 0.075), segs=10, rings=6), "cream", "head")
    add(ellipsoid("snout", (0, -1.11, 0.265), (0.115, 0.11, 0.090), segs=10, rings=8), "gold", "head")

    # Oversized glossy friendly eyes with amber iris & bright white catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (sx * 0.125, -1.03, 0.335), (0.056, 0.054, 0.058), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.136, -1.055, 0.338), (0.044, 0.044, 0.048), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.152, -1.078, 0.358), (0.016, 0.014, 0.017), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.126, -1.080, 0.320), (0.009, 0.008, 0.009), segs=6, rings=4), "hilite", "head")

    # Tiny forked coral tongue peeking out
    add(tube("tongue_stem", [(0, -1.17, 0.235), (0, -1.28, 0.23)], [0.016, 0.012], sides=6), "tongue", "head")
    for sx, tag in ((-1, "L"), (1, "R")):
        add(tube(f"tongue_fork_{tag}", [(0, -1.27, 0.23), (sx * 0.035, -1.35, 0.225)], [0.011, 0.006], sides=6), "tongue", "head")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "SnakeMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("SnakeArmature")
    arm = bpy.data.objects.new("SnakeArmature", arm_data)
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

    bone("root", (0, 0, 0), (0, 0, 0.20))
    bone("seg0", SPINE_PTS[0], SPINE_PTS[2], "root")
    bone("head", SPINE_PTS[0], (0, -1.15, 0.28), "seg0")
    bone("seg1", SPINE_PTS[2], SPINE_PTS[4], "seg0")
    bone("seg2", SPINE_PTS[4], SPINE_PTS[6], "seg1")
    bone("seg3", SPINE_PTS[6], SPINE_PTS[8], "seg2")
    bone("seg4", SPINE_PTS[8], SPINE_PTS[9], "seg3")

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


def animate_all(arm):
    bpy.context.scene.render.fps = FPS

    # 1. idle: calm breathing sway
    act = ensure_action(arm, "idle", IDLE_FRAMES)
    pose_mode(arm)
    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        key_euler(arm.pose.bones["seg0"], fr, (0, 0, r(4 * math.sin(ph))))
        key_euler(arm.pose.bones["seg1"], fr, (0, 0, r(6 * math.sin(ph - 0.8))))
        key_euler(arm.pose.bones["seg2"], fr, (0, 0, r(8 * math.sin(ph - 1.6))))
        key_euler(arm.pose.bones["seg3"], fr, (0, 0, r(10 * math.sin(ph - 2.4))))
        key_euler(arm.pose.bones["seg4"], fr, (0, 0, r(12 * math.sin(ph - 3.2))))
        key_euler(arm.pose.bones["head"], fr, (r(4 * math.sin(ph)), 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. slither: traveling S-wave
    act = ensure_action(arm, "slither", SLITHER_FRAMES)
    pose_mode(arm)
    for fr in range(0, SLITHER_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / SLITHER_FRAMES
        key_euler(arm.pose.bones["seg0"], fr, (0, 0, r(14 * math.sin(ph))))
        key_euler(arm.pose.bones["seg1"], fr, (0, 0, r(22 * math.sin(ph - 1.1))))
        key_euler(arm.pose.bones["seg2"], fr, (0, 0, r(26 * math.sin(ph - 2.2))))
        key_euler(arm.pose.bones["seg3"], fr, (0, 0, r(28 * math.sin(ph - 3.3))))
        key_euler(arm.pose.bones["seg4"], fr, (0, 0, r(30 * math.sin(ph - 4.4))))
        key_euler(arm.pose.bones["head"], fr, (0, 0, r(-10 * math.sin(ph))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "slither")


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
    cam_data.lens = 50
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.location = Vector((1.7, -2.5, 1.35))
    cam.rotation_euler = (Vector((0, -0.15, 0.22)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/snake-preview-raw.png"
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
    print("snake preview saved:", targets)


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
    mesh_obj = build_snake()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
