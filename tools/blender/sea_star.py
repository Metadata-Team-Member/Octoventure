"""Build the Octoventure soft-toon cute sea star and export src/assets/models/sea_star.glb.

Run from the repo with:
    blender -b --python tools/blender/sea_star.py -- /path/to/preview.png

Style
-----
Adorable chubby 5-armed coral-tangerine sea star: softly rounded tapering arms,
raised golden-cream ridge bumps along each arm for tactile & colour-blind
readability, warm peach underside, rosy cheeks, tiny smile, and expressive
glossy dark eyes with crisp white catchlights on the central dome.

Scale & Orientation
-------------------
Blender +Z up, face toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Arm radius ~0.55 u (diameter ~1.10 u), underside sits flush around Z = -0.05..0.0,
central dome rises to Z ~ 0.19 u, matching reef.js seabed placement.

Animations (24 fps, looping)
----------------------------
- idle (24 fr / 1.0 s): gentle calm seabed breathing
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "sea_star.glb"
PREVIEW_EXTRA = (
    os.environ.get("SEA_STAR_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("SEA_STAR_PREVIEW")
)

BODY = (0xF4 / 255, 0x7A / 255, 0x42 / 255, 1.0)
BELLY = (0xFF / 255, 0xDE / 255, 0xB8 / 255, 1.0)
RIDGE = (0xFF / 255, 0xD2 / 255, 0x7A / 255, 1.0)
BLUSH = (0xF8 / 255, 0x8E / 255, 0x84 / 255, 1.0)
SMILE = (0x9C / 255, 0x35 / 255, 0x20 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x14 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 24


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba, rough: float = 0.70):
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
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def ellipsoid(name: str, loc, rad, rot=(0, 0, 0), segs=10, rings=7):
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


def build_arm_mesh(name: str, angle: float):
    """Build one plump rounded tapering sea star arm along XY angle."""
    bm = bmesh.new()
    ca, sa = math.cos(angle), math.sin(angle)
    px, py = -sa, ca
    # (reach, half_width, half_height, z_center)
    stations = [
        (0.08, 0.132, 0.095, 0.055),
        (0.20, 0.118, 0.082, 0.048),
        (0.33, 0.092, 0.064, 0.036),
        (0.44, 0.066, 0.048, 0.026),
        (0.515, 0.040, 0.032, 0.019),
        (0.545, 0.020, 0.018, 0.016),
    ]
    sides = 10
    rings = []
    for reach, rw, rh, zc in stations:
        ring = []
        for k in range(sides):
            u = 2.0 * math.pi * k / sides
            cu, su = math.cos(u), math.sin(u)
            # Slightly flatter underside so the arm rests snugly on the seabed
            zh = rh * (0.68 if su < 0 else 1.0)
            x = ca * reach + px * (cu * rw)
            y = sa * reach + py * (cu * rw)
            z = zc + su * zh
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            kn = (k + 1) % sides
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    # Rounded chubby tip cap
    tip_v = bm.verts.new((ca * 0.555, sa * 0.555, 0.014))
    for k in range(sides):
        kn = (k + 1) % sides
        bm.faces.new((tip_v, rings[-1][k], rings[-1][kn]))
    # Inner base cap
    base_v = bm.verts.new((ca * 0.04, sa * 0.04, 0.055))
    for k in range(sides):
        kn = (k + 1) % sides
        bm.faces.new((base_v, rings[0][kn], rings[0][k]))
    return mesh_from_bm(name, bm)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_sea_star():
    mats = {
        "body": make_mat("StarBody", BODY, 0.72),
        "belly": make_mat("StarBelly", BELLY, 0.78),
        "ridge": make_mat("StarRidge", RIDGE, 0.62),
        "blush": make_mat("StarBlush", BLUSH, 0.66),
        "smile": make_mat("StarSmile", SMILE, 0.55),
        "eye": make_mat("StarEye", EYE, 0.10),
        "hilite": make_mat("StarHighlight", HILITE, 0.06),
    }

    parts = []

    def add(obj, mat_key, group="body"):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Plump central disc dome + soft peach underside
    add(ellipsoid("hub_top", (0, 0, 0.075), (0.215, 0.215, 0.115), segs=12, rings=7), "body")
    add(ellipsoid("hub_belly", (0, 0, 0.008), (0.190, 0.190, 0.052), segs=10, rings=5), "belly")

    # 5 chubby arms (arm 0 points along +Y so face looks cleanly between two front arms toward -Y)
    for i in range(5):
        ang = math.pi / 2 + i * (2.0 * math.pi / 5.0)
        add(build_arm_mesh(f"arm_{i}", ang), "body")
        ca, sa = math.cos(ang), math.sin(ang)
        # Raised cute ridge bumps along each arm (tactile + colour-blind friendly!)
        for idx, (reach, rad, zc) in enumerate((
            (0.20, 0.032, 0.130),
            (0.30, 0.027, 0.105),
            (0.39, 0.022, 0.080),
            (0.47, 0.017, 0.058),
        )):
            add(ellipsoid(f"bump_{i}_{idx}", (ca * reach, sa * reach, zc), (rad, rad, rad * 0.85), segs=7, rings=5), "ridge")

    # Cute golden center crown dot on top of central hub (keeps face clean!)
    add(ellipsoid("hub_dot_top", (0.0, 0.02, 0.188), (0.032, 0.032, 0.022), segs=8, rings=5), "ridge")

    # Expressive glossy eyes with catchlights + rosy cheeks + tiny happy smile on the front-upper slope (-Y)
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"eye_{tag}", (s * 0.068, -0.115, 0.158), (0.032, 0.028, 0.032), rot=(0.55, 0, 0), segs=10, rings=7), "eye")
        add(ellipsoid(f"hilite1_{tag}", (s * 0.058, -0.134, 0.176), (0.012, 0.010, 0.012), segs=7, rings=5), "hilite")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.078, -0.130, 0.146), (0.006, 0.006, 0.006), segs=6, rings=4), "hilite")
        add(ellipsoid(f"blush_{tag}", (s * 0.112, -0.136, 0.132), (0.028, 0.022, 0.016), rot=(0.45, 0, -s * 0.2), segs=8, rings=5), "blush")

    # Tiny cheerful smile arc on the front slope
    for k, (sx, sy, sz) in enumerate(((-0.032, -0.158, 0.132), (0.0, -0.170, 0.124), (0.032, -0.158, 0.132))):
        add(ellipsoid(f"smile_{k}", (sx, sy, sz), (0.018, 0.013, 0.011), segs=7, rings=5), "smile")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "SeaStarMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("SeaStarArmature")
    arm = bpy.data.objects.new("SeaStarArmature", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones
    root = eb.new("root")
    root.head = Vector((0, 0, -0.05))
    root.tail = Vector((0, 0, 0.0))
    body = eb.new("body")
    body.head = Vector((0, 0, 0.0))
    body.tail = Vector((0, 0, 0.18))
    body.parent = root

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm


def animate_all(arm):
    bpy.context.scene.render.fps = FPS
    act = bpy.data.actions.new("idle")
    arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = IDLE_FRAMES

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"

    for fr, sz in ((0, 1.0), (12, 1.05), (24, 1.0)):
        arm.pose.bones["body"].scale = (1.0, 1.0, sz)
        arm.pose.bones["body"].keyframe_insert("scale", frame=fr)

    bpy.ops.object.mode_set(mode="OBJECT")
    track = arm.animation_data.nla_tracks.new()
    track.name = "idle"
    strip = track.strips.new("idle", 0, act)
    strip.action_frame_start = 0
    strip.action_frame_end = IDLE_FRAMES
    arm.animation_data.action = None


def render_preview(arm):
    if not PREVIEW_EXTRA:
        return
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
    cam_data.clip_start = 0.01
    cam_data.clip_end = 30
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector((0.35, -1.25, 1.05))
    cam.rotation_euler = (Vector((0.0, 0.0, 0.06)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(0)

    tmp_png = "/tmp/sea-star-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)

    Path(PREVIEW_EXTRA).parent.mkdir(parents=True, exist_ok=True)
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (230, 242, 246, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "out.save(%r, 'PNG')"
    ) % (tmp_png, str(PREVIEW_EXTRA))
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("sea_star preview saved:", PREVIEW_EXTRA)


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
    mesh_obj = build_sea_star()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
