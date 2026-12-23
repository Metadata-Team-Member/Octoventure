"""Build the Octoventure soft-toon cute firefly/dusk insect and export src/assets/models/firefly.glb.

Run from the repo with:
    blender -b --python tools/blender/firefly.py -- /path/to/preview.png

Style
-----
Adorable plump dusk firefly: rounded dark-espresso head and thorax with warm
chestnut wing-covers, glowing warm amber-gold lantern abdomen with bright
luminous pale-gold tip, tiny curled antennae with gold beads, translucent-look
pale ice-blue/cream wings rigged for buzzing, rosy cheek dots, and oversized
glossy dark eyes with crisp white catchlights.

Scale & Orientation
-------------------
Blender +Z up, face toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Centered at origin (flying critter), total body length ~0.26 u, wingspan ~0.34 u,
matching critters.js flyGeo().

Animations (24 fps, looping)
----------------------------
- fly (8 fr / 0.33 s): rapid joyful wing flap + gentle body bob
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "firefly.glb"
PREVIEW_EXTRA = (
    os.environ.get("FIREFLY_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("FIREFLY_PREVIEW")
)

BODY = (0x2D / 255, 0x20 / 255, 0x18 / 255, 1.0)
SHELL = (0x62 / 255, 0x3D / 255, 0x26 / 255, 1.0)
COLLAR = (0xC9 / 255, 0x6A / 255, 0x36 / 255, 1.0)
GLOW = (0xFF / 255, 0xD5 / 255, 0x45 / 255, 1.0)
CORE = (0xFF / 255, 0xF7 / 255, 0xB8 / 255, 1.0)
WING = (0xE4 / 255, 0xF6 / 255, 0xFF / 255, 1.0)
BLUSH = (0xF4 / 255, 0x8A / 255, 0x7A / 255, 1.0)
EYE = (0x12 / 255, 0x10 / 255, 0x11 / 255, 1.0)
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


def make_mat(name: str, rgba, rough: float = 0.65):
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


def tube(name: str, pts, radii, sides=6):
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


def build_firefly():
    mats = {
        "body": make_mat("FireflyBody", BODY, 0.65),
        "shell": make_mat("FireflyShell", SHELL, 0.50),
        "collar": make_mat("FireflyCollar", COLLAR, 0.60),
        "glow": make_mat("FireflyGlow", GLOW, 0.25),
        "core": make_mat("FireflyCore", CORE, 0.15),
        "wing": make_mat("FireflyWing", WING, 0.20),
        "blush": make_mat("FireflyBlush", BLUSH, 0.62),
        "eye": make_mat("FireflyEye", EYE, 0.10),
        "hilite": make_mat("FireflyHighlight", HILITE, 0.06),
    }

    parts = []

    def add(obj, mat_key, group):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Plump dark-espresso thorax + warm sunset-copper pronotum collar
    add(ellipsoid("thorax", (0, -0.025, 0.004), (0.056, 0.058, 0.050), segs=10, rings=7), "body", "body")
    add(ellipsoid("collar", (0, -0.062, 0.024), (0.054, 0.026, 0.036), rot=(-0.22, 0, 0), segs=10, rings=6), "collar", "body")

    # Warm glowing amber-gold lantern abdomen + bright luminous core tip
    add(ellipsoid("lantern_base", (0, 0.055, -0.004), (0.066, 0.078, 0.060), rot=(0.14, 0, 0), segs=12, rings=8), "glow", "body")
    add(ellipsoid("lantern_tip", (0, 0.108, -0.014), (0.052, 0.054, 0.048), rot=(0.20, 0, 0), segs=12, rings=7), "core", "body")
    # Cute dark band separating thorax from glowing lantern
    add(ellipsoid("waist_band", (0, 0.012, 0.000), (0.056, 0.016, 0.050), segs=10, rings=6), "body", "body")

    # Parted chestnut wing-covers (elytra) framing the glowing abdomen
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            ellipsoid(f"elytra_{tag}", (s * 0.046, 0.024, 0.056), (0.026, 0.056, 0.012), rot=(0.35, -s * 0.42, -s * 0.35), segs=8, rings=6),
            "shell",
            "body",
        )

    # Cute round head facing -Y
    add(ellipsoid("head", (0, -0.095, 0.010), (0.052, 0.046, 0.048), segs=10, rings=7), "body", "body")

    # Big oversized glossy eyes with crisp twin white catchlights + rosy cheeks
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"eye_{tag}", (s * 0.028, -0.130, 0.020), (0.024, 0.017, 0.026), rot=(0, s * 0.30, 0), segs=10, rings=7), "eye", "body")
        add(ellipsoid(f"hilite1_{tag}", (s * 0.022, -0.144, 0.029), (0.009, 0.006, 0.010), segs=8, rings=5), "hilite", "body")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.034, -0.141, 0.012), (0.0045, 0.0035, 0.0045), segs=6, rings=5), "hilite", "body")
        add(ellipsoid(f"blush_{tag}", (s * 0.040, -0.120, -0.004), (0.012, 0.009, 0.008), segs=7, rings=5), "blush", "body")

    # Curled antennae with warm glowing gold tips
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            tube(
                f"ant_{tag}",
                [(s * 0.018, -0.112, 0.050), (s * 0.036, -0.136, 0.082), (s * 0.052, -0.150, 0.094)],
                [0.005, 0.004, 0.0035],
                sides=6,
            ),
            "body",
            "body",
        )
        add(ellipsoid(f"ant_tip_{tag}", (s * 0.055, -0.152, 0.096), (0.0085, 0.0085, 0.0085), segs=7, rings=5), "glow", "body")

    # Four tiny tucked feet underneath
    for s, tag in ((-1, "L"), (1, "R")):
        for fy, ftag in ((-0.038, "F"), (0.006, "B")):
            add(ellipsoid(f"foot_{tag}_{ftag}", (s * 0.030, fy, -0.048), (0.009, 0.012, 0.013), segs=6, rings=5), "body", "body")

    # Translucent-look pale sky-cream wings (wide and readable in flight)
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            ellipsoid(f"wing_main_{tag}", (s * 0.098, -0.012, 0.062), (0.082, 0.036, 0.007), rot=(0.12, -s * 0.22, -s * 0.14), segs=10, rings=6),
            "wing",
            f"wing_{tag}",
        )
        add(
            ellipsoid(f"wing_hind_{tag}", (s * 0.078, 0.032, 0.052), (0.058, 0.025, 0.006), rot=(0.08, -s * 0.18, -s * 0.30), segs=8, rings=5),
            "wing",
            f"wing_{tag}",
        )

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "FireflyMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("FireflyArmature")
    arm = bpy.data.objects.new("FireflyArmature", arm_data)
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
    bone("body", (0, 0.02, 0.0), (0, -0.09, 0.0), "root")
    bone("wing_L", (-0.022, -0.01, 0.052), (-0.14, -0.01, 0.070), "body")
    bone("wing_R", (0.022, -0.01, 0.052), (0.14, -0.01, 0.070), "body")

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

    for fr, ang, bob in ((0, 34, 0.0), (2, 0, -0.005), (4, -32, -0.009), (6, 0, -0.004), (8, 34, 0.0)):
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
    cam_data.clip_start = 0.005
    cam_data.clip_end = 20
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector((0.46, -0.34, 0.22))
    cam.rotation_euler = (Vector((0, 0.01, 0.01)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("fly")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(1)

    tmp_png = "/tmp/firefly-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)

    Path(PREVIEW_EXTRA).parent.mkdir(parents=True, exist_ok=True)
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (34, 42, 62, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "out.save(%r, 'PNG')"
    ) % (tmp_png, str(PREVIEW_EXTRA))
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("firefly preview saved:", PREVIEW_EXTRA)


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
    mesh_obj = build_firefly()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
