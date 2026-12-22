"""Build the Octoventure soft-toon Australian coastal butterfly and export src/assets/models/butterfly.glb.

Run from the repo with:
    blender -b --python tools/blender/butterfly.py

Style
-----
Cute Australian coastal butterfly with a plump dark-chocolate body, oversized
expressive glossy eyes with crisp white catchlights, curled antennae with gold
tips, and vibrant patterned wings (sunset orange, golden yellow, deep coastal
navy borders, sky-blue accent spots, and crisp white dots) rigged for smooth
flap animation.

Scale & Orientation
-------------------
Blender +Z up, face toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Centered at origin (flying critter), wingspan ~0.28 u.

Animations (24 fps, looping)
----------------------------
- fly  (12 fr / 0.5 s): graceful full wingbeat + gentle body bob
- rest (36 fr / 1.5 s): wings gently half-folded and breathing slowly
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "butterfly.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "butterfly-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("BUTTERFLY_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("BUTTERFLY_PREVIEW")
)

BODY = (0x2E / 255, 0x22 / 255, 0x1A / 255, 1.0)
ORANGE = (0xF6 / 255, 0x86 / 255, 0x2B / 255, 1.0)
GOLD = (0xFF / 255, 0xD2 / 255, 0x4C / 255, 1.0)
NAVY = (0x1B / 255, 0x24 / 255, 0x3D / 255, 1.0)
SKY = (0x4A / 255, 0xC8 / 255, 0xFF / 255, 1.0)
WHITE = (1.0, 1.0, 1.0, 1.0)
EYE = (0x12 / 255, 0x10 / 255, 0x10 / 255, 1.0)
BLUSH = (0xF5 / 255, 0x8E / 255, 0x82 / 255, 1.0)

FPS = 24
FLY_FRAMES = 12
REST_FRAMES = 36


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


def wing_slab(name: str, outline_xy, z_mid: float, thickness: float):
    """Build a crisp thin double-sided wing slab from a 2D outline (x, y)."""
    bm = bmesh.new()
    cx = sum(p[0] for p in outline_xy) / len(outline_xy)
    cy = sum(p[1] for p in outline_xy) / len(outline_xy)
    ht = thickness * 0.5
    tc = bm.verts.new((cx, cy, z_mid + ht))
    bc = bm.verts.new((cx, cy, z_mid - ht))
    top = [bm.verts.new((x, y, z_mid + ht)) for x, y in outline_xy]
    bot = [bm.verts.new((x, y, z_mid - ht)) for x, y in outline_xy]
    n = len(outline_xy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((tc, top[i], top[j]))
        bm.faces.new((bc, bot[j], bot[i]))
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    return mesh_from_bm(name, bm)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_butterfly():
    mats = {
        "body": make_mat("BflyBody", BODY, 0.72),
        "orange": make_mat("BflyOrange", ORANGE, 0.65),
        "gold": make_mat("BflyGold", GOLD, 0.65),
        "navy": make_mat("BflyNavy", NAVY, 0.68),
        "sky": make_mat("BflySky", SKY, 0.55),
        "white": make_mat("BflyWhite", WHITE, 0.20),
        "eye": make_mat("BflyEye", EYE, 0.12),
        "blush": make_mat("BflyBlush", BLUSH, 0.65),
    }

    parts = []

    def add(obj, mat_key, group):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Cute plump thorax & tapered abdomen
    add(ellipsoid("thorax", (0, -0.008, 0.0), (0.022, 0.032, 0.022), segs=10, rings=8), "body", "body")
    add(ellipsoid("abdomen", (0, 0.044, -0.004), (0.017, 0.044, 0.016), rot=(-0.10, 0, 0), segs=10, rings=8), "body", "body")

    # Adorable oversized round head with BIG glossy eyes & catchlights
    add(ellipsoid("head", (0, -0.048, 0.008), (0.028, 0.026, 0.027), segs=12, rings=8), "body", "body")
    for s, tag in ((-1, "L"), (1, "R")):
        add(ellipsoid(f"eye_{tag}", (s * 0.017, -0.068, 0.014), (0.015, 0.012, 0.016), rot=(0, s * 0.28, 0), segs=10, rings=8), "eye", "body")
        add(ellipsoid(f"hilite1_{tag}", (s * 0.013, -0.078, 0.020), (0.0058, 0.0045, 0.0062), segs=6, rings=5), "white", "body")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.021, -0.076, 0.009), (0.0028, 0.0025, 0.0028), segs=6, rings=5), "white", "body")
        add(ellipsoid(f"blush_{tag}", (s * 0.023, -0.060, -0.002), (0.0065, 0.005, 0.0045), segs=6, rings=5), "blush", "body")

    # Curled antennae with bright gold knobs
    for s, tag in ((-1, "L"), (1, "R")):
        add(
            tube(
                f"ant_{tag}",
                [(s * 0.011, -0.056, 0.030), (s * 0.025, -0.078, 0.058), (s * 0.040, -0.092, 0.068)],
                [0.0032, 0.0025, 0.0022],
                sides=5,
            ),
            "body",
            "body",
        )
        add(ellipsoid(f"ant_tip_{tag}", (s * 0.042, -0.094, 0.069), (0.0055, 0.0055, 0.0055), segs=6, rings=5), "gold", "body")

    # Vibrant sculpted wings (left & right separate bones)
    # Outer dark navy silhouette + inner vibrant orange & gold panels + sky-blue & white spots
    def oval_wing(cx, cy, rx, ry, rot_deg, n=14):
        ang0 = math.radians(rot_deg)
        ca, sa = math.cos(ang0), math.sin(ang0)
        pts = []
        for k in range(n):
            t = 2 * math.pi * k / n
            lx, ly = rx * math.cos(t), ry * math.sin(t)
            x = cx + lx * ca - ly * sa
            y = cy + lx * sa + ly * ca
            pts.append((max(0.012, x), y))
        return pts

    fore_navy = oval_wing(0.088, -0.028, 0.074, 0.048, -18, n=16)
    fore_orange = oval_wing(0.084, -0.026, 0.055, 0.035, -18, n=14)
    hind_navy = oval_wing(0.066, 0.046, 0.052, 0.042, 22, n=14)
    hind_gold = oval_wing(0.062, 0.044, 0.038, 0.030, 22, n=12)

    for s, tag in ((-1, "L"), (1, "R")):
        def mirror(pts):
            out = [(s * x, y) for x, y in pts]
            return list(reversed(out)) if s < 0 else out

        add(wing_slab(f"fore_navy_{tag}", mirror(fore_navy), 0.008, 0.006), "navy", f"wing_{tag}")
        add(wing_slab(f"fore_orange_{tag}", mirror(fore_orange), 0.008, 0.0085), "orange", f"wing_{tag}")
        add(wing_slab(f"hind_navy_{tag}", mirror(hind_navy), 0.005, 0.006), "navy", f"wing_{tag}")
        add(wing_slab(f"hind_gold_{tag}", mirror(hind_gold), 0.005, 0.0085), "gold", f"wing_{tag}")

        # Sky-blue accent spots + crisp white margin dots (visible both top & bottom)
        add(ellipsoid(f"spot_sky1_{tag}", (s * 0.102, -0.036, 0.008), (0.019, 0.015, 0.006), segs=8, rings=6), "sky", f"wing_{tag}")
        add(ellipsoid(f"spot_sky2_{tag}", (s * 0.066, 0.048, 0.005), (0.016, 0.014, 0.006), segs=8, rings=6), "sky", f"wing_{tag}")
        for idx, (dx, dy) in enumerate(((0.140, -0.044), (0.142, -0.016), (0.096, 0.064))):
            add(ellipsoid(f"dot_{idx}_{tag}", (s * dx, dy, 0.008), (0.007, 0.007, 0.0055), segs=6, rings=5), "white", f"wing_{tag}")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "ButterflyMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("ButterflyArmature")
    arm = bpy.data.objects.new("ButterflyArmature", arm_data)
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

    bone("root", (0, 0, -0.04), (0, 0, 0.0))
    bone("body", (0, 0.02, 0.0), (0, -0.05, 0.0), "root")
    bone("wing_L", (-0.014, 0.0, 0.008), (-0.13, 0.0, 0.008), "body")
    bone("wing_R", (0.014, 0.0, 0.008), (0.13, 0.0, 0.008), "body")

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


def animate_all(arm):
    bpy.context.scene.render.fps = FPS

    # 1. fly: graceful full wingbeat
    act = ensure_action(arm, "fly", FLY_FRAMES)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    for fr, ang, bob in ((0, 56, 0.0), (3, 12, -0.010), (6, -42, -0.018), (9, 14, -0.008), (12, 56, 0.0)):
        arm.pose.bones["body"].location = (0, 0, bob)
        arm.pose.bones["body"].keyframe_insert("location", frame=fr)
        arm.pose.bones["wing_L"].rotation_euler = (0, 0, r(ang))
        arm.pose.bones["wing_L"].keyframe_insert("rotation_euler", frame=fr)
        arm.pose.bones["wing_R"].rotation_euler = (0, 0, r(-ang))
        arm.pose.bones["wing_R"].keyframe_insert("rotation_euler", frame=fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "fly")

    # 2. rest: wings gently half-folded upward, slow breath
    act = ensure_action(arm, "rest", REST_FRAMES)
    bpy.ops.object.mode_set(mode="POSE")
    for fr, ang in ((0, 58), (18, 44), (36, 58)):
        arm.pose.bones["wing_L"].rotation_euler = (0, 0, r(ang))
        arm.pose.bones["wing_L"].keyframe_insert("rotation_euler", frame=fr)
        arm.pose.bones["wing_R"].rotation_euler = (0, 0, r(-ang))
        arm.pose.bones["wing_R"].keyframe_insert("rotation_euler", frame=fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    push_nla(arm, act, "rest")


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

    cam.location = Vector((0.30, -0.44, 0.34))
    cam.rotation_euler = (Vector((0, -0.01, 0.01)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("fly")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(1)

    tmp_png = "/tmp/butterfly-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)

    targets = [str(PREVIEW_REPO)] + ([str(PREVIEW_EXTRA)] if PREVIEW_EXTRA else [])
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (240, 245, 248, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "[out.save(p, 'PNG') for p in %r]"
    ) % (tmp_png, targets)
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("butterfly preview saved:", targets)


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
    mesh_obj = build_butterfly()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
