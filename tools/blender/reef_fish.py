"""Build the Octoventure soft-toon cute tropical reef fish and export src/assets/models/reef_fish.glb.

Run from the repo with:
    blender -b --python tools/blender/reef_fish.py -- /path/to/preview.png

Style
-----
Adorable plump Australian tropical reef fish: rounded streamlined sunlit-gold
body with soft coral-tangerine stripes, pearl-cream belly, cheerful rounded
dorsal/pectoral/pelvic/tail fins with sky-aqua tips, rosy cheeks, tiny smile,
and oversized glossy dark eyes with crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, nose toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Total length ~0.98 u (nose at -Y ~0.46, tail tip at +Y ~0.52), matching reef.js.

Animations (24 fps, looping)
----------------------------
- swim (12 fr / 0.50 s): lively tail swish + gentle pectoral fin flutter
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "reef_fish.glb"
PREVIEW_EXTRA = (
    os.environ.get("REEF_FISH_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("REEF_FISH_PREVIEW")
)

BODY = (0xFF / 255, 0xE3 / 255, 0x8E / 255, 1.0)
BELLY = (0xFF / 255, 0xFB / 255, 0xEE / 255, 1.0)
STRIPE = (0xF8 / 255, 0x7E / 255, 0x4E / 255, 1.0)
FIN = (0xFF / 255, 0xBD / 255, 0x3D / 255, 1.0)
FINTIP = (0x5D / 255, 0xDA / 255, 0xE8 / 255, 1.0)
BLUSH = (0xF6 / 255, 0x8C / 255, 0x80 / 255, 1.0)
LIP = (0xF2 / 255, 0x74 / 255, 0x66 / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x14 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
SWIM_FRAMES = 12


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba, rough: float = 0.60):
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


def loft_body(name: str, sections, sides=12):
    """Build a smooth closed body loft along Y from (y, rx, rz, z_off)."""
    bm = bmesh.new()
    rings = []
    for y, rx, rz, z_off in sections:
        ring = []
        for k in range(sides):
            a = 2.0 * math.pi * k / sides
            ring.append(bm.verts.new((math.cos(a) * rx, y, z_off + math.sin(a) * rz)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            kn = (k + 1) % sides
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    # Rounded nose and tail caps
    nose_y = sections[0][0] - 0.045
    nose_v = bm.verts.new((0.0, nose_y, sections[0][3]))
    for k in range(sides):
        kn = (k + 1) % sides
        bm.faces.new((nose_v, rings[0][kn], rings[0][k]))
    tail_y = sections[-1][0] + 0.035
    tail_v = bm.verts.new((0.0, tail_y, sections[-1][3]))
    for k in range(sides):
        kn = (k + 1) % sides
        bm.faces.new((tail_v, rings[-1][k], rings[-1][kn]))
    return mesh_from_bm(name, bm)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_fish():
    mats = {
        "body": make_mat("FishBody", BODY, 0.55),
        "belly": make_mat("FishBelly", BELLY, 0.62),
        "stripe": make_mat("FishStripe", STRIPE, 0.58),
        "fin": make_mat("FishFin", FIN, 0.48),
        "fintip": make_mat("FishFinTip", FINTIP, 0.42),
        "blush": make_mat("FishBlush", BLUSH, 0.62),
        "lip": make_mat("FishLip", LIP, 0.50),
        "eye": make_mat("FishEye", EYE, 0.10),
        "hilite": make_mat("FishHighlight", HILITE, 0.06),
    }

    parts = []

    def add(obj, mat_key, group):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Plump streamlined reef fish body (nose at -Y ~ -0.455, tail peduncle at +Y ~ 0.335)
    body_sections = [
        (-0.41, 0.065, 0.062, -0.005),
        (-0.30, 0.135, 0.135, 0.008),
        (-0.14, 0.168, 0.188, 0.014),
        (0.04, 0.155, 0.175, 0.010),
        (0.19, 0.095, 0.108, 0.004),
        (0.30, 0.048, 0.058, 0.000),
    ]
    add(loft_body("body_main", body_sections, sides=16), "body", "body")

    # Soft pearl-cream belly patch tucked smoothly underneath
    add(ellipsoid("belly", (0, -0.09, -0.072), (0.146, 0.260, 0.102), segs=12, rings=7), "belly", "body")

    # Two cute tropical coral-tangerine saddle stripes wrapping the plump body
    add(ellipsoid("stripe_front", (0, -0.11, 0.025), (0.178, 0.054, 0.188), rot=(0.10, 0, 0), segs=14, rings=8), "stripe", "body")
    add(ellipsoid("stripe_back", (0, 0.07, 0.018), (0.158, 0.050, 0.168), rot=(-0.08, 0, 0), segs=14, rings=8), "stripe", "body")

    # Cute tiny pouty smiling lips at the nose
    add(ellipsoid("lip_top", (0, -0.448, -0.012), (0.042, 0.022, 0.018), segs=8, rings=5), "lip", "body")
    add(ellipsoid("lip_bot", (0, -0.442, -0.032), (0.036, 0.020, 0.015), segs=8, rings=5), "lip", "body")

    # Big glossy expressive eyes with crisp twin white catchlights + rosy cheeks
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"eye_base_{tag}", (s * 0.118, -0.265, 0.048), (0.040, 0.052, 0.054), rot=(0, 0, -s * 0.36), segs=10, rings=7), "eye", "body")
        add(ellipsoid(f"hilite1_{tag}", (s * 0.149, -0.285, 0.068), (0.016, 0.018, 0.020), segs=8, rings=5), "hilite", "body")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.145, -0.246, 0.028), (0.008, 0.009, 0.010), segs=6, rings=5), "hilite", "body")
        add(ellipsoid(f"blush_{tag}", (s * 0.132, -0.235, -0.020), (0.028, 0.034, 0.020), rot=(0, 0, -s * 0.28), segs=8, rings=5), "blush", "body")

    # Cheerful rounded dorsal fin on top with aqua tip accent
    add(ellipsoid("dorsal_main", (0, 0.01, 0.210), (0.024, 0.160, 0.090), rot=(-0.20, 0, 0), segs=10, rings=6), "fin", "body")
    add(ellipsoid("dorsal_tip", (0, 0.025, 0.278), (0.028, 0.118, 0.038), rot=(-0.22, 0, 0), segs=10, rings=5), "fintip", "body")

    # Small cute ventral/pelvic fin underneath
    add(ellipsoid("ventral_fin", (0, 0.08, -0.155), (0.020, 0.088, 0.052), rot=(0.25, 0, 0), segs=8, rings=5), "fin", "body")

    # Pectoral side fins (rigged to fin_L / fin_R)
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            ellipsoid(f"pec_fin_{tag}", (s * 0.195, -0.055, -0.022), (0.092, 0.068, 0.020), rot=(0.12, s * 0.35, -s * 0.42), segs=8, rings=6),
            "fin",
            f"fin_{tag}",
        )
        add(
            ellipsoid(f"pec_tip_{tag}", (s * 0.242, -0.028, -0.034), (0.046, 0.044, 0.022), rot=(0.12, s * 0.35, -s * 0.42), segs=8, rings=5),
            "fintip",
            f"fin_{tag}",
        )

    # Plump forked rounded heart-shaped tail fin (extends to +Y ~ 0.52)
    add(ellipsoid("tail_upper", (0, 0.415, 0.072), (0.024, 0.118, 0.088), rot=(0.45, 0, 0), segs=8, rings=6), "fin", "tail")
    add(ellipsoid("tail_lower", (0, 0.415, -0.068), (0.024, 0.118, 0.084), rot=(-0.45, 0, 0), segs=8, rings=6), "fin", "tail")
    add(ellipsoid("tail_tip_u", (0, 0.478, 0.105), (0.018, 0.052, 0.048), rot=(0.45, 0, 0), segs=8, rings=5), "fintip", "tail")
    add(ellipsoid("tail_tip_l", (0, 0.478, -0.100), (0.018, 0.052, 0.045), rot=(-0.45, 0, 0), segs=8, rings=5), "fintip", "tail")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "ReefFishMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("ReefFishArmature")
    arm = bpy.data.objects.new("ReefFishArmature", arm_data)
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
    bone("body", (0, 0.05, 0.0), (0, -0.25, 0.0), "root")
    bone("tail", (0, 0.28, 0.0), (0, 0.50, 0.0), "body")
    bone("fin_L", (-0.14, -0.07, -0.02), (-0.26, -0.02, -0.03), "body")
    bone("fin_R", (0.14, -0.07, -0.02), (0.26, -0.02, -0.03), "body")

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm


def r(deg: float) -> float:
    return math.radians(deg)


def animate_all(arm):
    bpy.context.scene.render.fps = FPS
    act = bpy.data.actions.new("swim")
    arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = SWIM_FRAMES

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"

    for fr, tw, fw in ((0, 0, 0), (3, 18, 12), (6, 0, 0), (9, -18, -12), (12, 0, 0)):
        arm.pose.bones["tail"].rotation_euler = (0, 0, r(tw))
        arm.pose.bones["tail"].keyframe_insert("rotation_euler", frame=fr)
        arm.pose.bones["fin_L"].rotation_euler = (0, r(fw), 0)
        arm.pose.bones["fin_L"].keyframe_insert("rotation_euler", frame=fr)
        arm.pose.bones["fin_R"].rotation_euler = (0, r(-fw), 0)
        arm.pose.bones["fin_R"].keyframe_insert("rotation_euler", frame=fr)

    bpy.ops.object.mode_set(mode="OBJECT")
    track = arm.animation_data.nla_tracks.new()
    track.name = "swim"
    strip = track.strips.new("swim", 0, act)
    strip.action_frame_start = 0
    strip.action_frame_end = SWIM_FRAMES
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

    cam.location = Vector((1.15, -1.15, 0.42))
    cam.rotation_euler = (Vector((0.0, 0.02, 0.02)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("swim")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(2)

    tmp_png = "/tmp/reef-fish-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)

    Path(PREVIEW_EXTRA).parent.mkdir(parents=True, exist_ok=True)
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (226, 244, 248, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "out.save(%r, 'PNG')"
    ) % (tmp_png, str(PREVIEW_EXTRA))
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("reef_fish preview saved:", PREVIEW_EXTRA)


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
    mesh_obj = build_fish()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
