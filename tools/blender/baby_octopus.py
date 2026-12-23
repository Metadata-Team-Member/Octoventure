"""Build the Octoventure soft-toon cute baby blue-ringed octopus and export src/assets/models/baby_octopus.glb.

Run from the repo with:
    blender -b --python tools/blender/baby_octopus.py

Style
-----
Super cute miniature blue-ringed baby octopus matching the player octopus's
golden-ochre charm: chubby rounded baby dome mantle, soft cream belly/suckers,
electric-blue rings with navy borders, rosy cheeks, oversized glossy puppy-dog
eyes with crisp double white catchlights, and 8 stubby curly tentacles.

Scale & Orientation
-------------------
Blender +Z up, face toward -Y (glTF export_yup=True -> +Y up, +Z forward).
Origin on the ground (Z=0) beneath the arms. Total span ~0.50 u, height ~0.40 u,
matching babyGeometry() in src/systems/collect.js.

Animations (24 fps, looping)
----------------------------
- idle (36 fr / 1.5 s): adorable gentle squash-bob and curly tentacle wiggle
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
GLB_PATH = ROOT / "src" / "assets" / "models" / "baby_octopus.glb"
PREVIEW_REPO = ROOT / "tools" / "blender" / "baby-octopus-preview.png"
PREVIEW_EXTRA = (
    os.environ.get("BABY_OCTO_PREVIEW")
    or next((a for a in sys.argv[sys.argv.index("--") + 1:] if a.lower().endswith(".png")), None)
    if "--" in sys.argv
    else os.environ.get("BABY_OCTO_PREVIEW")
)

BODY = (0xE8 / 255, 0xB0 / 255, 0x30 / 255, 1.0)
BELLY = (0xF8 / 255, 0xE7 / 255, 0xBE / 255, 1.0)
RING = (0x1E / 255, 0x6B / 255, 0xFF / 255, 1.0)
RING_EDGE = (0x0A / 255, 0x1C / 255, 0x66 / 255, 1.0)
BLUSH = (0xF3 / 255, 0x8D / 255, 0x7A / 255, 1.0)
EYE = (0x14 / 255, 0x12 / 255, 0x14 / 255, 1.0)
HILITE = (1.0, 1.0, 1.0, 1.0)

FPS = 24
IDLE_FRAMES = 36


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def make_mat(name: str, rgba, rough: float = 0.58):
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
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.select_set(False)
    return obj


def tube(name: str, pts, radii, sides=7):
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


def ring_patch(name: str, center, normal, major_r: float, minor_r: float, segs=10, tube_segs=5):
    """Build a small torus ring sitting flush on the mantle surface."""
    n = Vector(normal).normalized()
    up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    u = n.cross(up).normalized()
    v = n.cross(u).normalized()
    c = Vector(center)
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        radial = u * math.cos(a) + v * math.sin(a)
        rc = c + radial * major_r
        ring = []
        for j in range(tube_segs):
            b = 2 * math.pi * j / tube_segs
            pt = rc + (radial * math.cos(b) + n * math.sin(b)) * minor_r
            ring.append(bm.verts.new(pt))
        rings.append(ring)
    for i in range(segs):
        inext = (i + 1) % segs
        for j in range(tube_segs):
            jnext = (j + 1) % tube_segs
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    return mesh_from_bm(name, bm)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def assign_group(obj, group_name: str):
    vg = obj.vertex_groups.get(group_name) or obj.vertex_groups.new(name=group_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def build_baby_octopus():
    mats = {
        "body": make_mat("BabyOctoBody", BODY, 0.55),
        "belly": make_mat("BabyOctoBelly", BELLY, 0.65),
        "ring": make_mat("BabyOctoRing", RING, 0.30),
        "ring_edge": make_mat("BabyOctoRingEdge", RING_EDGE, 0.45),
        "blush": make_mat("BabyOctoBlush", BLUSH, 0.60),
        "eye": make_mat("BabyOctoEye", EYE, 0.10),
        "hilite": make_mat("BabyOctoHighlight", HILITE, 0.08),
    }

    parts = []

    def add(obj, mat_key, group):
        set_mat(obj, mats[mat_key])
        assign_group(obj, group)
        parts.append(obj)
        return obj

    # Chubby oversized baby mantle dome + soft cream underside
    add(ellipsoid("mantle", (0, 0.015, 0.245), (0.165, 0.175, 0.165), rot=(0.14, 0, 0), segs=12, rings=8), "body", "head")
    add(ellipsoid("head_base", (0, -0.015, 0.145), (0.145, 0.145, 0.105), segs=12, rings=8), "body", "head")
    add(ellipsoid("belly", (0, -0.010, 0.088), (0.120, 0.120, 0.055), segs=10, rings=6), "belly", "head")

    # HUGE adorable glossy eyes with double white catchlights + rosy cheeks!
    for s, tag in ((-1, "L"), (1, "R")):
        # Subtle eye brow bump
        add(ellipsoid(f"brow_{tag}", (s * 0.082, -0.115, 0.205), (0.048, 0.038, 0.034), segs=8, rings=6), "body", "head")
        # Big glossy dark puppy-dog eye
        add(ellipsoid(f"eye_{tag}", (s * 0.080, -0.132, 0.180), (0.052, 0.040, 0.056), rot=(0, s * 0.28, 0), segs=10, rings=8), "eye", "head")
        # Big bright main catchlight + secondary sparkle dot
        add(ellipsoid(f"hilite1_{tag}", (s * 0.068, -0.166, 0.202), (0.020, 0.014, 0.022), segs=8, rings=6), "hilite", "head")
        add(ellipsoid(f"hilite2_{tag}", (s * 0.094, -0.162, 0.160), (0.0095, 0.008, 0.0095), segs=6, rings=5), "hilite", "head")
        # Rosy cheek
        add(ellipsoid(f"blush_{tag}", (s * 0.112, -0.118, 0.130), (0.026, 0.016, 0.014), segs=8, rings=6), "blush", "head")

    # Electric-blue rings placed cleanly proud on the chubby mantle surface (visible from front 3/4 & all sides!)
    dome_c = Vector((0.0, 0.015, 0.245))
    dome_r = (0.165, 0.175, 0.165)
    ring_dirs = [
        ((0.0, -0.45, 0.89), 0.034),     # front forehead crown ring
        ((-0.68, -0.46, 0.56), 0.030),   # front-left temple ring
        ((0.68, -0.46, 0.56), 0.030),    # front-right temple ring
        ((-0.74, 0.45, 0.50), 0.030),    # back-left ring
        ((0.74, 0.45, 0.50), 0.030),     # back-right ring
        ((0.0, 0.88, 0.48), 0.034),      # back-center ring
    ]
    for idx, (dvec, mr) in enumerate(ring_dirs):
        dn = Vector(dvec).normalized()
        pos = Vector((
            dome_c.x + dn.x * dome_r[0] * 1.01,
            dome_c.y + dn.y * dome_r[1] * 1.01,
            dome_c.z + dn.z * dome_r[2] * 1.01,
        ))
        add(ring_patch(f"ring_edge_{idx}", pos, dn, mr, 0.012, segs=9, tube_segs=4), "ring_edge", "head")
        add(ring_patch(f"ring_blue_{idx}", pos + dn * 0.005, dn, mr, 0.0085, segs=9, tube_segs=4), "ring", "head")

    # 8 stubby, super-cute smooth curly baby tentacles radiating out with curled-up tips!
    for i in range(8):
        ang = -math.pi * 0.5 + (i + 0.5) * (2 * math.pi / 8)
        dx, dy = math.cos(ang), math.sin(ang)
        curl_dir = 1.0 if i % 2 == 0 else -1.0
        tx, ty = -dy * curl_dir, dx * curl_dir
        pts = [
            (dx * 0.080, dy * 0.080, 0.088),
            (dx * 0.130, dy * 0.130, 0.056),
            (dx * 0.178 + tx * 0.010, dy * 0.178 + ty * 0.010, 0.036),
            (dx * 0.218 + tx * 0.025, dy * 0.218 + ty * 0.025, 0.038),
            (dx * 0.240 + tx * 0.044, dy * 0.240 + ty * 0.044, 0.062),
            (dx * 0.232 + tx * 0.060, dy * 0.232 + ty * 0.060, 0.090),
            (dx * 0.210 + tx * 0.064, dy * 0.210 + ty * 0.064, 0.102),
        ]
        radii = [0.044, 0.038, 0.032, 0.026, 0.020, 0.014, 0.008]
        grp = f"arm_{i}"
        add(tube(f"arm_{i}", pts, radii, sides=6), "body", grp)
        for k in (1, 3):
            sx, sy, sz = pts[k]
            add(ellipsoid(f"sucker_{i}_{k}", (sx, sy, sz - 0.020), (0.014, 0.014, 0.009), segs=6, rings=4), "belly", grp)

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "BabyOctoMesh"
    return mesh_obj


def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("BabyOctoArmature")
    arm = bpy.data.objects.new("BabyOctoArmature", arm_data)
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

    bone("root", (0, 0, 0), (0, 0, 0.08))
    bone("head", (0, 0, 0.08), (0, 0, 0.34), "root")
    for i in range(8):
        ang = -math.pi * 0.5 + (i + 0.5) * (2 * math.pi / 8)
        dx, dy = math.cos(ang), math.sin(ang)
        bone(f"arm_{i}", (dx * 0.085, dy * 0.085, 0.075), (dx * 0.23, dy * 0.23, 0.065), "root")

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm


def r(deg: float) -> float:
    return math.radians(deg)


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

    for fr in range(0, IDLE_FRAMES + 1, 6):
        ph = 2 * math.pi * fr / IDLE_FRAMES
        arm.pose.bones["head"].location = (0, 0, 0.018 * math.sin(ph))
        arm.pose.bones["head"].keyframe_insert("location", frame=fr)
        arm.pose.bones["head"].rotation_euler = (r(4 * math.sin(ph)), r(5 * math.cos(ph)), 0)
        arm.pose.bones["head"].keyframe_insert("rotation_euler", frame=fr)
        for i in range(8):
            w = math.sin(ph + i * 0.85)
            arm.pose.bones[f"arm_{i}"].rotation_euler = (r(10 * w), 0, r(8 * math.cos(ph + i)))
            arm.pose.bones[f"arm_{i}"].keyframe_insert("rotation_euler", frame=fr)

    bpy.ops.object.mode_set(mode="OBJECT")
    track = arm.animation_data.nla_tracks.new()
    track.name = "idle"
    strip = track.strips.new("idle", 0, act)
    strip.action_frame_start = 0
    strip.action_frame_end = IDLE_FRAMES
    arm.animation_data.action = None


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
    cam_data.lens = 52
    cam_data.clip_start = 0.005
    cam_data.clip_end = 20
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector((0.46, -0.78, 0.42))
    cam.rotation_euler = (Vector((0, -0.02, 0.19)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    arm.animation_data.use_nla = False
    arm.animation_data.action = bpy.data.actions.get("idle")
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(6)

    tmp_png = "/tmp/baby-octo-preview-raw.png"
    scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)

    targets = [str(PREVIEW_REPO)] + ([str(PREVIEW_EXTRA)] if PREVIEW_EXTRA else [])
    script = (
        "from PIL import Image; "
        "im = Image.open(%r).convert('RGBA'); "
        "bg = Image.new('RGBA', im.size, (232, 245, 247, 255)); "
        "out = Image.alpha_composite(bg, im).convert('RGB'); "
        "[out.save(p, 'PNG') for p in %r]"
    ) % (tmp_png, targets)
    subprocess.check_call(["/usr/bin/python3", "-c", script])
    print("baby octopus preview saved:", targets)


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
    mesh_obj = build_baby_octopus()
    arm = build_armature(mesh_obj)
    animate_all(arm)
    render_preview(arm)
    export_glb(arm)


if __name__ == "__main__":
    main()
