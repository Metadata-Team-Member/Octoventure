"""
Friendly, cute, gender-neutral soft-toon beachgoer + bucket for Octoventure, built in Blender.
Skinned to HumanArmature with 5 NLA clips: idle, walk, wade, attack, scare.
Unscaled height ~4.15 u (standing on y = 0 in Three.js, facing +Z = -Y in Blender), matching
SPECIES.human.build() in src/entities/predators.js so SIZE.human (1.8) and BODY_R stay identical.
Also exports a separate unskinned 'Bucket' mesh that predators.js parents to arm_R when hasBucket.

Usage:
  blender --background --python tools/blender/human.py -- --out src/assets/models/human.glb
"""
import argparse, math, sys
import bpy, bmesh
from mathutils import Vector

TAU = math.pi * 2

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, hex_col):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        r = ((hex_col >> 16) & 255) / 255.0
        g = ((hex_col >> 8) & 255) / 255.0
        b = (hex_col & 255) / 255.0
        s2l = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        bsdf.inputs["Base Color"].default_value = (s2l(r), s2l(g), s2l(b), 1.0)
        bsdf.inputs["Roughness"].default_value = 0.85
    return m

# Helper: build a part in Three.js coords (x right, y up, z forward) -> Blender (x, -z, y)
def add_part(parts, name, mat, vg_name, fn):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    fn(bm)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        v.co = Vector((x, -z, y))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh); bm.free()
    obj.data.materials.append(mat)
    if vg_name:
        vg = obj.vertex_groups.new(name=vg_name)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    parts.append(obj)
    return obj

def bm_ellipsoid(bm, cx, cy, cz, rx, ry, rz, seg=8, rings=5):
    """Low-poly smooth ellipsoid in Three.js coords."""
    verts = []
    top = bm.verts.new((cx, cy + ry, cz))
    bot = bm.verts.new((cx, cy - ry, cz))
    for i in range(1, rings):
        phi = math.pi * i / rings
        y = cy + math.cos(phi) * ry
        sr = math.sin(phi)
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            ring.append(bm.verts.new((cx + math.cos(a) * rx * sr, y, cz + math.sin(a) * rz * sr)))
        verts.append(ring)
    for j in range(seg):
        k = (j + 1) % seg
        bm.faces.new((top, verts[0][k], verts[0][j]))
        bm.faces.new((bot, verts[-1][j], verts[-1][k]))
    for i in range(len(verts) - 1):
        for j in range(seg):
            k = (j + 1) % seg
            bm.faces.new((verts[i][j], verts[i][k], verts[i + 1][k], verts[i + 1][j]))

def bm_cyl(bm, cx, y0, y1, cz, rx0, rz0, rx1, rz1, seg=7, cap0=True, cap1=True):
    r0 = [bm.verts.new((cx + math.cos(TAU*j/seg)*rx0, y0, cz + math.sin(TAU*j/seg)*rz0)) for j in range(seg)]
    r1 = [bm.verts.new((cx + math.cos(TAU*j/seg)*rx1, y1, cz + math.sin(TAU*j/seg)*rz1)) for j in range(seg)]
    for j in range(seg):
        k = (j + 1) % seg
        bm.faces.new((r0[j], r1[j], r1[k], r0[k]))
    if cap0:
        bm.faces.new(tuple(reversed(r0)))
    if cap1:
        bm.faces.new(tuple(r1))

def build_human():
    # Inclusive, gender-neutral coastal palette
    m_skin  = make_mat("skin",  0xd9a27b)
    m_shirt = make_mat("shirt", 0x3b8ea5)  # coastal teal rashie/tee
    m_short = make_mat("short", 0x334766)  # navy boardshorts
    m_hat   = make_mat("hat",   0xe8c98a)  # sandy sun hat
    m_band  = make_mat("band",  0xd96b52)  # warm coral hat band
    m_hair  = make_mat("hair",  0x3b2a1e)
    m_shoe  = make_mat("shoe",  0xedeae2)
    m_eye   = make_mat("eye",   0x1a1a1e)
    m_cheek = make_mat("cheek", 0xe8968a)

    parts = []
    # Pelvis / boardshorts waist
    add_part(parts, "hips", m_short, "hips", lambda bm: bm_cyl(bm, 0, 1.55, 2.02, 0, 0.48, 0.34, 0.46, 0.32, 8))
    # Torso (relaxed coastal tee)
    add_part(parts, "torso", m_shirt, "spine", lambda bm: bm_cyl(bm, 0, 1.98, 3.24, 0, 0.46, 0.32, 0.54, 0.34, 8))
    # Neck
    add_part(parts, "neck", m_skin, "spine", lambda bm: bm_cyl(bm, 0, 3.20, 3.44, 0.02, 0.16, 0.16, 0.15, 0.15, 6, False, False))
    # Friendly rounded head
    add_part(parts, "head_m", m_skin, "head", lambda bm: bm_ellipsoid(bm, 0, 3.74, 0.04, 0.42, 0.42, 0.40, 10, 6))
    # Soft wavy hair under hat
    add_part(parts, "hair_m", m_hair, "head", lambda bm: bm_ellipsoid(bm, 0, 3.84, -0.05, 0.44, 0.34, 0.42, 8, 4))
    # Cute wide-brimmed coastal sun hat (bucket hat) + coral band
    add_part(parts, "hat_crown", m_hat, "head", lambda bm: bm_cyl(bm, 0, 3.96, 4.24, -0.02, 0.45, 0.45, 0.34, 0.34, 9))
    add_part(parts, "hat_band", m_band, "head", lambda bm: bm_cyl(bm, 0, 3.97, 4.05, -0.02, 0.46, 0.46, 0.44, 0.44, 9, False, False))
    add_part(parts, "hat_brim", m_hat, "head", lambda bm: bm_cyl(bm, 0, 3.93, 3.98, -0.02, 0.72, 0.72, 0.46, 0.46, 9))
    # Friendly eyes & rosy cheeks
    for s, nm in [(-1, "L"), (1, "R")]:
        add_part(parts, f"eye_{nm}", m_eye, "head", lambda bm, s=s: bm_ellipsoid(bm, s*0.15, 3.76, 0.40, 0.055, 0.065, 0.04, 6, 3))
        add_part(parts, f"cheek_{nm}", m_cheek, "head", lambda bm, s=s: bm_ellipsoid(bm, s*0.24, 3.66, 0.34, 0.065, 0.04, 0.03, 5, 3))

    # Arms (rounded shoulder caps + short sleeves + forearms + rounded hands)
    for s, nm in [(-1, "arm_L"), (1, "arm_R")]:
        sx = s * 0.58
        add_part(parts, f"shoulder_{nm}", m_shirt, "spine", lambda bm, s=s: bm_ellipsoid(bm, s * 0.50, 3.06, 0, 0.22, 0.20, 0.22, 6, 4))
        add_part(parts, f"sleeve_{nm}", m_shirt, nm, lambda bm, sx=sx: bm_cyl(bm, sx, 2.66, 3.16, 0, 0.16, 0.16, 0.19, 0.19, 6))
        add_part(parts, f"forearm_{nm}", m_skin, nm, lambda bm, sx=sx: bm_cyl(bm, sx, 1.88, 2.68, 0, 0.11, 0.11, 0.14, 0.14, 6))
        add_part(parts, f"hand_{nm}", m_skin, nm, lambda bm, sx=sx: bm_ellipsoid(bm, sx, 1.80, 0.02, 0.13, 0.14, 0.13, 6, 4))

    # Legs (boardshort thighs + lower legs + sandals/shoes)
    for s, nm in [(-1, "L"), (1, "R")]:
        lx = s * 0.25
        add_part(parts, f"thigh_{nm}", m_short, f"leg_{nm}", lambda bm, lx=lx: bm_cyl(bm, lx, 1.02, 1.66, 0, 0.20, 0.20, 0.22, 0.22, 6))
        add_part(parts, f"shin_{nm}", m_skin, f"shin_{nm}", lambda bm, lx=lx: bm_cyl(bm, lx, 0.20, 1.04, 0, 0.13, 0.13, 0.16, 0.16, 6))
        add_part(parts, f"foot_{nm}", m_shoe, f"shin_{nm}", lambda bm, lx=lx: bm_ellipsoid(bm, lx, 0.11, 0.12, 0.17, 0.11, 0.30, 6, 4))

    # Join all human parts into one mesh
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    human_obj = bpy.context.view_layer.objects.active
    human_obj.name = "Human"
    tris = sum(len(p.vertices) - 2 for p in human_obj.data.polygons)
    print("PIECE Human tris", tris)
    return human_obj

def build_bucket():
    """Separate beach bucket (centred at origin) for toggling via hasBucket."""
    m_bkt = make_mat("bucket", 0x2f86d9)
    m_rim = make_mat("bucket_rim", 0xcfe3f6)
    parts = []
    add_part(parts, "b_body", m_bkt, None, lambda bm: bm_cyl(bm, 0, -0.25, 0.25, 0, 0.24, 0.24, 0.33, 0.33, 8))
    add_part(parts, "b_rim",  m_rim, None, lambda bm: bm_cyl(bm, 0,  0.22, 0.29, 0, 0.36, 0.36, 0.36, 0.36, 8))
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    bkt = bpy.context.view_layer.objects.active
    bkt.name = "Bucket"
    print("PIECE Bucket tris", sum(len(p.vertices) - 2 for p in bkt.data.polygons))
    return bkt

def build_armature(mesh_obj):
    arm_data = bpy.data.armatures.new("HumanArmature")
    arm = bpy.data.objects.new("HumanArmature", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    # Blender coords: (x, -z, y)
    def bone(name, h_three, t_three, parent=None):
        b = eb.new(name)
        b.head = Vector((h_three[0], -h_three[2], h_three[1]))
        b.tail = Vector((t_three[0], -t_three[2], t_three[1]))
        if parent: b.parent = eb[parent]
        return b
    bone("root",   (0, 0.0, 0),    (0, 0.4, 0))
    bone("hips",   (0, 1.75, 0),   (0, 2.05, 0), "root")
    bone("spine",  (0, 2.05, 0),   (0, 3.25, 0), "hips")
    bone("head",   (0, 3.35, 0),   (0, 4.15, 0), "spine")
    bone("arm_L",  (-0.68, 3.08, 0), (-0.68, 1.80, 0), "spine")
    bone("arm_R",  ( 0.68, 3.08, 0), ( 0.68, 1.80, 0), "spine")
    bone("leg_L",  (-0.25, 1.68, 0), (-0.25, 1.00, 0), "hips")
    bone("shin_L", (-0.25, 1.00, 0), (-0.25, 0.12, 0), "leg_L")
    bone("leg_R",  ( 0.25, 1.68, 0), ( 0.25, 1.00, 0), "hips")
    bone("shin_R", ( 0.25, 1.00, 0), ( 0.25, 0.12, 0), "leg_R")
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm

def r(deg): return math.radians(deg)

def ensure_action(arm, name, frames):
    act = bpy.data.actions.new(name)
    arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = frames
    return act

def push_nla(arm, act, name):
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, 0, act)
    st.action_frame_start = 0; st.action_frame_end = act.frame_range[1]
    arm.animation_data.action = None

def pose_reset(arm):
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"; pb.rotation_euler = (0,0,0); pb.location = (0,0,0)

def key_all(arm, f):
    for pb in arm.pose.bones:
        pb.keyframe_insert("rotation_euler", frame=f)
        pb.keyframe_insert("location", frame=f)

def animate_all(arm):
    bpy.context.scene.render.fps = 24
    # 1. idle (32 frames): gentle breath & friendly look
    act = ensure_action(arm, "idle", 32); pose_reset(arm)
    for f in (0, 8, 16, 24, 32):
        s = math.sin(TAU * f / 32)
        arm.pose.bones["hips"].location = (0, 0, s * 0.03)
        arm.pose.bones["spine"].rotation_euler = (r(s * 2.5), 0, 0)
        arm.pose.bones["head"].rotation_euler = (r(-s * 2), r(s * 4), 0)
        arm.pose.bones["arm_L"].rotation_euler = (r(s * 3), 0, r(4))
        arm.pose.bones["arm_R"].rotation_euler = (r(-s * 3), 0, r(-4))
        key_all(arm, f)
    push_nla(arm, act, "idle")

    # 2. walk (24 frames): natural stride + opposite arm swing
    act = ensure_action(arm, "walk", 24); pose_reset(arm)
    for f in (0, 6, 12, 18, 24):
        ph = TAU * f / 24; s = math.sin(ph); c = math.cos(ph)
        arm.pose.bones["hips"].location = (0, 0, abs(s) * 0.08)
        arm.pose.bones["spine"].rotation_euler = (r(5), r(s * 5), 0)
        arm.pose.bones["leg_L"].rotation_euler = (r(s * 28), 0, 0)
        arm.pose.bones["shin_L"].rotation_euler = (r(max(0, -c) * 28), 0, 0)
        arm.pose.bones["leg_R"].rotation_euler = (r(-s * 28), 0, 0)
        arm.pose.bones["shin_R"].rotation_euler = (r(max(0, c) * 28), 0, 0)
        arm.pose.bones["arm_L"].rotation_euler = (r(-s * 22), 0, r(6))
        arm.pose.bones["arm_R"].rotation_euler = (r(s * 22), 0, r(-6))
        key_all(arm, f)
    push_nla(arm, act, "walk")

    # 3. wade (32 frames): higher knee lift, arms out for balance in water
    act = ensure_action(arm, "wade", 32); pose_reset(arm)
    for f in (0, 8, 16, 24, 32):
        ph = TAU * f / 32; s = math.sin(ph); c = math.cos(ph)
        arm.pose.bones["hips"].location = (0, 0, abs(s) * 0.06)
        arm.pose.bones["spine"].rotation_euler = (r(10), r(s * 6), r(s * 4))
        arm.pose.bones["leg_L"].rotation_euler = (r(s * 40 + 10), 0, 0)
        arm.pose.bones["shin_L"].rotation_euler = (r(max(0, -c) * 45 + 10), 0, 0)
        arm.pose.bones["leg_R"].rotation_euler = (r(-s * 40 + 10), 0, 0)
        arm.pose.bones["shin_R"].rotation_euler = (r(max(0, c) * 45 + 10), 0, 0)
        arm.pose.bones["arm_L"].rotation_euler = (r(-s * 16 + 12), 0, r(24))
        arm.pose.bones["arm_R"].rotation_euler = (r(s * 16 + 12), 0, r(-24))
        key_all(arm, f)
    push_nla(arm, act, "wade")

    # 4. attack / scoop (20 frames): lean forward & reach right arm + bucket out
    act = ensure_action(arm, "attack", 20); pose_reset(arm)
    for f in (0, 5, 10, 15, 20):
        s = math.sin(math.pi * f / 20)
        arm.pose.bones["hips"].location = (0, 0, -s * 0.14)
        arm.pose.bones["spine"].rotation_euler = (r(24 * s), r(-10 * s), 0)
        arm.pose.bones["arm_R"].rotation_euler = (r(58 * s), 0, r(-10))
        arm.pose.bones["arm_L"].rotation_euler = (r(-18 * s), 0, r(16))
        arm.pose.bones["leg_L"].rotation_euler = (r(18 * s), 0, 0)
        arm.pose.bones["leg_R"].rotation_euler = (r(-14 * s), 0, 0)
        key_all(arm, f)
    push_nla(arm, act, "attack")

    # 5. scare (20 frames): startled hop / arms raised
    act = ensure_action(arm, "scare", 20); pose_reset(arm)
    for f in (0, 5, 10, 15, 20):
        s = math.sin(TAU * f / 20)
        arm.pose.bones["hips"].location = (0, 0, abs(s) * 0.12)
        arm.pose.bones["spine"].rotation_euler = (r(-12), 0, r(s * 6))
        arm.pose.bones["arm_L"].rotation_euler = (r(65 + s * 15), 0, r(32))
        arm.pose.bones["arm_R"].rotation_euler = (r(65 - s * 15), 0, r(-32))
        arm.pose.bones["leg_L"].rotation_euler = (r(s * 24), 0, 0)
        arm.pose.bones["leg_R"].rotation_euler = (r(-s * 24), 0, 0)
        key_all(arm, f)
    push_nla(arm, act, "scare")
    bpy.ops.object.mode_set(mode="OBJECT")

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    clear_scene()
    human_obj = build_human()
    arm = build_armature(human_obj)
    animate_all(arm)
    build_bucket()
    if arm.animation_data:
        arm.animation_data.action = None
        arm.animation_data.use_nla = True
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", use_selection=False, use_visible=True,
        export_apply=True, export_texcoords=False, export_normals=True, export_materials="EXPORT",
        export_cameras=False, export_lights=False, export_yup=True, export_skins=True,
        export_all_influences=False, export_morph=False, export_animations=True,
        export_animation_mode="NLA_TRACKS", export_frame_step=2, export_optimize_animation_size=True)
    print("Exported", args.out)
main()
