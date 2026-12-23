"""Build the Octoventure soft-toon Australian lace/sand goanna and export src/assets/models/goanna.glb.

Run from the repo with:
    blender -b --python tools/blender/goanna.py -- /path/to/preview-goanna.png

Style
-----
Charming Australian sand/lace goanna in soft-toon style: sleek rounded
charcoal-brown lizard body with high-contrast creamy-gold banded stripes and
spots (colour-blind friendly), pale sandy belly, strong sprawling legs with
cute splayed toes, long tapering striped tail, expressive lifted snout with
big glossy eyes, golden iris rims, and crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, nose toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0). Length ~2.80 u, height ~0.68 u (drawn at SIZE.goanna = 1.15).

Animations (24 fps, looping)
----------------------------
- idle (48 fr / 2.0 s): relaxed breathing, slow tail sway, curious head bob
- walk (16 fr / 0.67 s): classic side-to-side lizard gait with sweeping tail
- run  (12 fr / 0.5 s): brisk waddling lizard sprint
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "goanna.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "goanna-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("GOANNA_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("GOANNA_PREVIEW")
)

# Soft-toon palette (authored sRGB, matched in src/world/goannaModel.js)
CHARCOAL = (0x3B / 255, 0x36 / 255, 0x32 / 255, 1.0)
GOLD_BAND = (0xF0 / 255, 0xD3 / 255, 0x8A / 255, 1.0)
BELLY = (0xDF / 255, 0xC8 / 255, 0x9E / 255, 1.0)
CLAW = (0x24 / 255, 0x1E / 255, 0x1B / 255, 1.0)
TONGUE = (0xD9 / 255, 0x62 / 255, 0x7A / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x12 / 255, 1.0)
IRIS = (0xC7 / 255, 0x8E / 255, 0x2C / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 48
WALK_FRAMES = 16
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


def build_goanna():
    mats = {
        "charcoal": make_mat("GoannaCharcoal", CHARCOAL, 0.78),
        "gold": make_mat("GoannaGold", GOLD_BAND, 0.76),
        "belly": make_mat("GoannaBelly", BELLY, 0.80),
        "claw": make_mat("GoannaClaw", CLAW, 0.60),
        "tongue": make_mat("GoannaTongue", TONGUE, 0.48),
        "eye": make_mat("GoannaEye", EYE, 0.12),
        "iris": make_mat("GoannaIris", IRIS, 0.24),
        "hilite": make_mat("GoannaHighlight", HILITE, 0.10),
    }

    parts = []

    def add(obj, mat_key: str, vg: str):
        assign_mat_and_vg(obj, mats[mat_key], vg)
        parts.append(obj)
        return obj

    # Sleek rounded monitor lizard torso
    add(ellipsoid("torso", (0, 0.0, 0.34), (0.27, 0.62, 0.20), segs=16, rings=10), "charcoal", "body")
    add(ellipsoid("belly", (0, 0.0, 0.23), (0.21, 0.54, 0.12), segs=12, rings=8), "belly", "body")

    # High-contrast creamy-gold lace bands across back
    for i, by in enumerate((-0.34, -0.12, 0.10, 0.32)):
        rx = 0.25 if abs(by) < 0.25 else 0.21
        add(ellipsoid(f"band_{i}", (0, by, 0.435), (rx * 1.02, 0.055, 0.095), segs=10, rings=6), "gold", "body")

    # Strong neck & expressive lifted goanna head
    add(tube("neck", [(0, -0.50, 0.36), (0, -0.78, 0.48)], [0.16, 0.14], sides=10), "charcoal", "head")
    add(ellipsoid("neck_band", (0, -0.64, 0.49), (0.14, 0.05, 0.08), segs=8, rings=6), "gold", "head")
    add(ellipsoid("head", (0, -0.92, 0.52), (0.175, 0.23, 0.135), segs=14, rings=10), "charcoal", "head")
    add(ellipsoid("snout", (0, -1.12, 0.50), (0.12, 0.18, 0.095), segs=12, rings=8), "charcoal", "head")
    add(ellipsoid("snout_stripe", (0, -1.10, 0.56), (0.095, 0.045, 0.045), segs=8, rings=6), "gold", "head")
    add(ellipsoid("jaw", (0, -1.03, 0.44), (0.13, 0.20, 0.065), segs=10, rings=6), "belly", "head")

    # Big expressive glossy eyes with golden iris & white catchlights
    for sx, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"iris_{tag}", (sx * 0.135, -0.98, 0.575), (0.054, 0.056, 0.058), segs=10, rings=8), "iris", "head")
        add(ellipsoid(f"eye_{tag}", (sx * 0.148, -1.00, 0.578), (0.042, 0.045, 0.048), segs=10, rings=8), "eye", "head")
        add(ellipsoid(f"hi1_{tag}", (sx * 0.162, -1.022, 0.598), (0.016, 0.014, 0.017), segs=6, rings=5), "hilite", "head")
        add(ellipsoid(f"hi2_{tag}", (sx * 0.140, -1.024, 0.560), (0.009, 0.008, 0.009), segs=6, rings=4), "hilite", "head")

    # Peeking forked tongue
    add(tube("tongue", [(0, -1.25, 0.47), (0, -1.36, 0.46)], [0.015, 0.010], sides=6), "tongue", "head")

    # Four sprawling muscular lizard legs with cute splayed toes
    leg_defs = [
        ("leg_FL", -1, -0.36),
        ("leg_FR", 1, -0.36),
        ("leg_BL", -1, 0.38),
        ("leg_BR", 1, 0.38),
    ]
    for lname, sx, ly in leg_defs:
        leg = tube(
            lname,
            [(sx * 0.20, ly, 0.30), (sx * 0.38, ly - 0.04, 0.24), (sx * 0.40, ly - 0.08, 0.06)],
            [0.095, 0.075, 0.062],
            sides=8,
        )
        add(leg, "charcoal", lname)
        add(ellipsoid(f"foot_{lname}", (sx * 0.41, ly - 0.11, 0.055), (0.085, 0.10, 0.048), segs=8, rings=6), "charcoal", lname)
        # Cute splayed toes
        for td in (-0.06, 0.0, 0.06):
            add(ellipsoid(f"toe_{lname}_{td:.2f}", (sx * 0.42 + td, ly - 0.20, 0.042), (0.024, 0.052, 0.024), segs=6, rings=4), "claw", lname)

    # Long tapering striped goanna tail (2 bones for smooth S-sway)
    tail1 = tube("tail1", [(0, 0.56, 0.30), (0, 0.90, 0.22), (0, 1.20, 0.15)], [0.15, 0.11, 0.08], sides=8)
    add(tail1, "charcoal", "tail1")
    tail2 = tube("tail2", [(0, 1.20, 0.15), (0, 1.48, 0.10), (0, 1.72, 0.06)], [0.08, 0.052, 0.024], sides=8)
    add(tail2, "charcoal", "tail2")
    for ty, tz, tr, tb in ((0.76, 0.26, 0.125, "tail1"), (1.04, 0.19, 0.095, "tail1"), (1.32, 0.13, 0.068, "tail2"), (1.56, 0.08, 0.044, "tail2")):
        add(ellipsoid(f"tband_{ty:.2f}", (0, ty, tz), (tr * 1.05, 0.052, tr * 1.05), segs=8, rings=6), "gold", tb)

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "GoannaMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("GoannaArmature")
    arm = bpy.data.objects.new("GoannaArmature", arm_data)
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
    bone("body", (0, 0, 0.34), (0, -0.45, 0.36), "root")
    bone("head", (0, -0.52, 0.38), (0, -1.12, 0.52), "body")
    bone("tail1", (0, 0.56, 0.30), (0, 1.20, 0.15), "body")
    bone("tail2", (0, 1.20, 0.15), (0, 1.72, 0.06), "tail1")
    bone("leg_FL", (-0.22, -0.36, 0.30), (-0.40, -0.44, 0.05), "body")
    bone("leg_FR", (0.22, -0.36, 0.30), (0.40, -0.44, 0.05), "body")
    bone("leg_BL", (-0.22, 0.38, 0.30), (-0.40, 0.30, 0.05), "body")
    bone("leg_BR", (0.22, 0.38, 0.30), (0.40, 0.30, 0.05), "body")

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
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.015 * math.sin(ph)))
        key_euler(arm.pose.bones["head"], fr, (r(4 * math.sin(ph)), 0, 0))
        key_euler(arm.pose.bones["tail1"], fr, (0, 0, r(8 * math.sin(ph))))
        key_euler(arm.pose.bones["tail2"], fr, (0, 0, r(12 * math.sin(ph - 0.8))))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "idle")

    # 2. walk: lizard side-to-side sway + sweeping legs
    act = ensure_action(arm, "walk", WALK_FRAMES)
    pose_mode(arm)
    for fr in range(0, WALK_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / WALK_FRAMES
        s = math.sin(ph)
        key_euler(arm.pose.bones["body"], fr, (0, 0, r(10 * s)))
        key_euler(arm.pose.bones["head"], fr, (0, 0, r(-8 * s)))
        key_euler(arm.pose.bones["tail1"], fr, (0, 0, r(-18 * s)))
        key_euler(arm.pose.bones["tail2"], fr, (0, 0, r(-22 * math.sin(ph - 0.8))))
        key_euler(arm.pose.bones["leg_FL"], fr, (0, 0, r(26 * s)))
        key_euler(arm.pose.bones["leg_BR"], fr, (0, 0, r(26 * s)))
        key_euler(arm.pose.bones["leg_FR"], fr, (0, 0, r(-26 * s)))
        key_euler(arm.pose.bones["leg_BL"], fr, (0, 0, r(-26 * s)))
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "walk")

    # 3. run: brisk waddling sprint
    act = ensure_action(arm, "run", RUN_FRAMES)
    pose_mode(arm)
    for fr in range(0, RUN_FRAMES + 1, 2):
        ph = 2 * math.pi * fr / RUN_FRAMES
        s = math.sin(ph)
        key_loc(arm.pose.bones["body"], fr, (0, 0, 0.03 * abs(s)))
        key_euler(arm.pose.bones["body"], fr, (0, 0, r(16 * s)))
        key_euler(arm.pose.bones["head"], fr, (r(-6), 0, r(-12 * s)))
        key_euler(arm.pose.bones["tail1"], fr, (0, 0, r(-26 * s)))
        key_euler(arm.pose.bones["tail2"], fr, (0, 0, r(-30 * math.sin(ph - 0.7))))
        key_euler(arm.pose.bones["leg_FL"], fr, (0, 0, r(38 * s)))
        key_euler(arm.pose.bones["leg_BR"], fr, (0, 0, r(38 * s)))
        key_euler(arm.pose.bones["leg_FR"], fr, (0, 0, r(-38 * s)))
        key_euler(arm.pose.bones["leg_BL"], fr, (0, 0, r(-38 * s)))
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
    cam.location = Vector((2.6, -3.2, 1.5))
    cam.rotation_euler = (Vector((0, 0.05, 0.32)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/goanna-preview-raw.png"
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
    print("goanna preview saved:", targets)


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
    mesh_obj = build_goanna()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
