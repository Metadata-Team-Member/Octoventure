"""
Soft-toon coastal wooden estuary jetty + octopus-friendly timber slipway ramps for Octoventure.

Exports a single multi-mesh GLB containing:
  - JettyPlank      : open-deck coastal timber plank section (for boardwalks & ramp landings)
  - JettyBay0       : elevated open-deck bay with square posts, cross-beam, knee braces (shallow)
  - JettyBay1       : elevated open-deck bay with mid-depth posts + lower tie-beam (waterline)
  - JettyBay2       : elevated open-deck bay with deep posts + lower tie-beam (deep estuary)
  - JettyPylon      : standalone square bevelled coastal timber post with wet-base staining
  - JettyRampLand   : gentle smooth wooden slipway ramp (beach approach, NO stairs)
  - JettyRampWater  : gentle smooth wooden slipway ramp (waterline side access, NO stairs)

Usage:
  blender --background --python tools/blender/jetty.py -- \
    --out src/assets/models/jetty.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector


# Authored sRGB palette (matched in src/world/jettyModel.js)
# Strong light/dark value separation for crisp soft-toon readability & colour-blind clarity.
PALETTE = {
    "WoodLight":   (0.76, 0.59, 0.40),  # sun-bleached coastal pine plank
    "WoodMid":     (0.64, 0.47, 0.30),  # warm weathered honey timber
    "WoodWarm":    (0.56, 0.39, 0.24),  # rich cedar plank variation
    "WoodBeam":    (0.42, 0.29, 0.18),  # sturdy structural stringer / cross-beam / kerb
    "WoodBrace":   (0.36, 0.24, 0.15),  # diagonal knee braces & cleats (crisp contrast)
    "WoodPostDry": (0.46, 0.33, 0.21),  # square timber post upper dry zone
    "WoodPostCap": (0.80, 0.68, 0.50),  # pale sun-bleached bevelled post cap
    "WoodPostWet": (0.28, 0.20, 0.14),  # damp tidal splash zone
    "WoodPostSub": (0.18, 0.14, 0.11),  # deep submerged waterlogged timber
    "RopeCollar":  (0.74, 0.64, 0.44),  # weathered hemp mooring wrap on bollards
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_materials():
    mats = {}
    for name, (r, g, b) in PALETTE.items():
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (
            srgb_to_linear(r),
            srgb_to_linear(g),
            srgb_to_linear(b),
            1.0,
        )
        bsdf.inputs["Roughness"].default_value = 0.88
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.15
        mats[name] = mat
    return mats


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add_box(bm, center, size, rot=(0.0, 0.0, 0.0), mat_idx=0, bevel_w=0.0):
    """Append an optionally bevelled box into bmesh bm with material_index mat_idx."""
    sx, sy, sz = size
    m_rot = Euler(rot, "XYZ").to_matrix().to_4x4()
    m_loc = Matrix.Translation(Vector(center))
    m_scl = Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Identity(4))
    verts = res["verts"]
    edges = list({e for v in verts for e in v.link_edges})
    faces = list({f for v in verts for f in v.link_faces})
    if bevel_w > 0.0:
        # Apply scale before bevel so bevel width is uniform in world units
        bmesh.ops.transform(bm, matrix=m_scl, verts=verts)
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel_w,
            offset_type="OFFSET",
            segments=1,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        all_verts = [v for v in set(verts) | set(bev["verts"]) if v.is_valid]
        all_faces = list({f for v in all_verts for f in v.link_faces if f.is_valid})
        bmesh.ops.transform(bm, matrix=m_loc @ m_rot, verts=all_verts)
        for f in all_faces:
            f.material_index = mat_idx
            f.smooth = False
    else:
        bmesh.ops.transform(bm, matrix=m_loc @ m_rot @ m_scl, verts=verts)
        for f in faces:
            f.material_index = mat_idx
            f.smooth = False


def add_beam_between(bm, p0, p1, thickness, mat_idx=0, bevel_w=0.015):
    """Create a square-section timber beam connecting p0 to p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-4:
        return
    mid = (v0 + v1) * 0.5
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    rot = q.to_euler("XYZ")
    add_box(bm, mid, (thickness, thickness, length), rot=rot, mat_idx=mat_idx, bevel_w=bevel_w)


def create_mesh_obj(name, mats):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat_names = list(mats.keys())
    for mn in mat_names:
        mesh.materials.append(mats[mn])
    idx_map = {mn: i for i, mn in enumerate(mat_names)}
    return obj, idx_map


def build_deck_into(bm, idx, width=3.20, length=4.20, plank_count=10):
    """
    Build an open-plank coastal timber deck with visible board seams, tonal variation,
    longitudinal under-deck stringers, and low edge kerb rails (NO tall walls).
    Top of planks sits cleanly at Blender Z = +0.09 (Three.js Y = +0.09).
    """
    plank_tones = ["WoodLight", "WoodMid", "WoodWarm", "WoodMid", "WoodLight",
                   "WoodWarm", "WoodLight", "WoodMid", "WoodLight", "WoodWarm"]
    step = length / plank_count
    plank_y = step * 0.86  # 14% visible gap between boards!
    plank_thick = 0.085
    z_top = 0.09
    z_mid = z_top - plank_thick * 0.5

    for i in range(plank_count):
        y = -length * 0.5 + (i + 0.5) * step
        # Subtle organic width/height variation for hand-built coastal charm
        w_var = width - (0.04 if i % 3 == 0 else 0.0)
        z_var = 0.004 if i % 2 == 0 else -0.003
        tone = plank_tones[i % len(plank_tones)]
        add_box(
            bm,
            (0.0, y, z_mid + z_var),
            (w_var, plank_y, plank_thick),
            mat_idx=idx[tone],
            bevel_w=0.0,
        )

    # Two sturdy longitudinal under-deck stringer beams
    for sx in (-1.18, 1.18):
        add_box(
            bm,
            (sx, 0.0, -0.08),
            (0.20, length, 0.19),
            mat_idx=idx["WoodBeam"],
            bevel_w=0.0,
        )

    # Center light stiffening joist
    add_box(
        bm,
        (0.0, 0.0, -0.06),
        (0.14, length, 0.14),
        mat_idx=idx["WoodBeam"],
        bevel_w=0.0,
    )

    # Low coastal kerb edge rails (only 0.09m above deck - open airy silhouette!)
    for sx in (-1.53, 1.53):
        add_box(
            bm,
            (sx, 0.0, 0.115),
            (0.11, length * 0.98, 0.11),
            mat_idx=idx["WoodBeam"],
            bevel_w=0.0,
        )


def add_post_with_zones(bm, idx, x, y, z_top, z_bot, size=0.32, bollard=False):
    """
    Build a sturdy square bevelled timber post with realistic tidal wet-timber staining zones
    and a pale sun-bleached chamfered cap.
    """
    # Tidal zones in local coords (deck at world Y = 1.55, mid-tide = 0.0 -> local Z = -1.55)
    z_wet_top = -0.85
    z_sub_top = -1.45

    cuts = [z_top]
    for zc in (z_wet_top, z_sub_top):
        if z_bot + 0.08 < zc < z_top - 0.08:
            cuts.append(zc)
    cuts.append(z_bot)

    for i in range(len(cuts) - 1):
        za, zb = cuts[i], cuts[i + 1]
        h = za - zb
        zm = (za + zb) * 0.5
        if zm > z_wet_top:
            mat = "WoodPostDry"
        elif zm > z_sub_top:
            mat = "WoodPostWet"
        else:
            mat = "WoodPostSub"
        # Slight upward taper for authentic timber piling look
        s = size * (1.03 if mat == "WoodPostSub" else 1.0)
        add_box(bm, (x, y, zm), (s, s, h + 0.01), mat_idx=idx[mat], bevel_w=0.025)

    # Sun-bleached bevelled timber cap
    cap_h = 0.065
    add_box(
        bm,
        (x, y, z_top + cap_h * 0.45),
        (size * 0.94, size * 0.94, cap_h),
        mat_idx=idx["WoodPostCap"],
        bevel_w=0.02,
    )

    # Optional hemp rope mooring wrap near top of bollard
    if bollard:
        add_box(
            bm,
            (x, y, z_top - 0.14),
            (size + 0.06, size + 0.06, 0.085),
            mat_idx=idx["RopeCollar"],
            bevel_w=0.022,
        )


def build_jetty_plank(mats):
    obj, idx = create_mesh_obj("JettyPlank", mats)
    bm = bmesh.new()
    build_deck_into(bm, idx, width=3.10, length=4.20, plank_count=10)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def build_jetty_bay(name, mats, z_bot, lower_tie=False, bollard_side=1):
    obj, idx = create_mesh_obj(name, mats)
    bm = bmesh.new()

    # Open plank deck
    build_deck_into(bm, idx, width=3.20, length=4.20, plank_count=10)

    # Square timber posts at X = +/- 1.44, Y = 0
    post_x = 1.44
    for s in (-1, 1):
        is_bollard = (s == bollard_side)
        z_top = 0.44 if is_bollard else 0.24
        add_post_with_zones(bm, idx, s * post_x, 0.0, z_top, z_bot, size=0.32, bollard=is_bollard)

    # Primary horizontal cross-beam tying post pair under the deck
    add_box(
        bm,
        (0.0, 0.0, -0.24),
        (post_x * 2.0 + 0.36, 0.24, 0.24),
        mat_idx=idx["WoodBeam"],
        bevel_w=0.0,
    )

    # Transverse diagonal knee braces (signature KHBBS di04 silhouette!)
    brace_low = max(z_bot + 0.28, -1.02)
    for s in (-1, 1):
        add_beam_between(
            bm,
            (s * (post_x - 0.08), 0.0, brace_low),
            (s * 0.42, 0.0, -0.22),
            thickness=0.16,
            mat_idx=idx["WoodBrace"],
            bevel_w=0.0,
        )

    # Longitudinal diagonal knee braces fore & aft up to the deck stringers
    for s in (-1, 1):
        for sy in (-1, 1):
            add_beam_between(
                bm,
                (s * (post_x - 0.06), sy * 0.06, brace_low),
                (s * 1.18, sy * 1.12, -0.10),
                thickness=0.15,
                mat_idx=idx["WoodBrace"],
                bevel_w=0.0,
            )

    # Optional lower horizontal tie-beam for deeper estuary bays
    if lower_tie and z_bot <= -2.4:
        add_box(
            bm,
            (0.0, 0.0, -1.30),
            (post_x * 2.0 + 0.14, 0.18, 0.18),
            mat_idx=idx["WoodPostWet"],
            bevel_w=0.0,
        )

    bm.to_mesh(obj.data)
    bm.free()
    return obj


def build_jetty_pylon(mats):
    obj, idx = create_mesh_obj("JettyPylon", mats)
    bm = bmesh.new()
    # Standalone post with base at Z = 0, top at Z = 3.6
    add_box(bm, (0.0, 0.0, 0.70), (0.36, 0.36, 1.40), mat_idx=idx["WoodPostWet"], bevel_w=0.025)
    add_box(bm, (0.0, 0.0, 2.48), (0.33, 0.33, 2.20), mat_idx=idx["WoodPostDry"], bevel_w=0.025)
    add_box(bm, (0.0, 0.0, 3.61), (0.31, 0.31, 0.07), mat_idx=idx["WoodPostCap"], bevel_w=0.02)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def build_jetty_ramp(name, mats, ramp_len=5.4, drop=1.14, width=2.70, plank_count=14):
    """
    Octopus-friendly smooth wooden timber slipway ramp (NO stairs!).
    In Blender: starts at Y = 0, Z = +0.09 (flush with jetty deck top) and slopes smoothly
    toward Y = -ramp_len (Three.js +Z), ending at Z = +0.09 - drop.
    All lowest vertices (ramp foot apron & support post feet) sit cleanly at Z_bot = +0.09 - drop.
    """
    obj, idx = create_mesh_obj(name, mats)
    bm = bmesh.new()

    z_start = 0.09
    z_bot = z_start - drop
    pitch = math.atan2(drop, ramp_len)  # positive angle: tilts downward toward -Y
    slope_len = math.hypot(ramp_len, drop)
    plank_tones = ["WoodLight", "WoodMid", "WoodWarm", "WoodMid", "WoodLight"]

    # Smooth continuous plank surface along the ramp slope
    step = slope_len / plank_count
    plank_w = step * 0.93  # tight seams so an octopus glides effortlessly!
    plank_thick = 0.085
    cos_p, sin_p = math.cos(pitch), math.sin(pitch)

    for i in range(plank_count):
        s = (i + 0.5) * step
        # Centre along slope
        y_top = -s * cos_p
        z_top = z_start - s * sin_p
        # Offset half-thickness perpendicular (down-back) from surface normal
        y_c = y_top - sin_p * (plank_thick * 0.5)
        z_c = z_top - cos_p * (plank_thick * 0.5)
        # Keep bottom vertices from dipping below z_bot
        if z_c - plank_thick * 0.5 < z_bot:
            z_c = z_bot + plank_thick * 0.5
        add_box(
            bm,
            (0.0, y_c, z_c),
            (width, plank_w, plank_thick),
            rot=(pitch, 0.0, 0.0),
            mat_idx=idx[plank_tones[i % len(plank_tones)]],
            bevel_w=0.0,
        )

    # Very low-profile visual anti-slip coastal cross-cleats (flush 2.2cm visual strips, zero step snag)
    cleat_count = max(5, plank_count // 2)
    for k in range(1, cleat_count):
        s = (k / cleat_count) * slope_len
        y_c = -s * cos_p + sin_p * 0.012
        z_c = z_start - s * sin_p + cos_p * 0.012
        add_box(
            bm,
            (0.0, y_c, z_c),
            (width - 0.34, 0.075, 0.024),
            rot=(pitch, 0.0, 0.0),
            mat_idx=idx["WoodBrace"],
            bevel_w=0.0,
        )

    # Sturdy sloped side runner stringer beams + low kerb rails
    mid_s = slope_len * 0.5
    mid_y = -mid_s * cos_p
    mid_z = z_start - mid_s * sin_p
    for sx in (-width * 0.5 + 0.14, width * 0.5 - 0.14):
        # Under-ramp stringer
        add_box(
            bm,
            (sx, mid_y - sin_p * 0.11, mid_z - cos_p * 0.11),
            (0.18, slope_len * 0.96, 0.17),
            rot=(pitch, 0.0, 0.0),
            mat_idx=idx["WoodBeam"],
            bevel_w=0.0,
        )
    for sx in (-width * 0.5 - 0.04, width * 0.5 + 0.04):
        # Low side kerb rail
        add_box(
            bm,
            (sx, mid_y + sin_p * 0.04, mid_z + cos_p * 0.04),
            (0.11, slope_len * 0.98, 0.11),
            rot=(pitch, 0.0, 0.0),
            mat_idx=idx["WoodBeam"],
            bevel_w=0.0,
        )

    # Flat grounded timber toe-apron at the foot of the ramp (exact z_bot)
    add_box(
        bm,
        (0.0, -ramp_len - 0.06, z_bot + 0.045),
        (width + 0.16, 0.34, 0.09),
        mat_idx=idx["WoodPostWet"],
        bevel_w=0.0,
    )

    # Short sturdy support posts + cross-brace under the upper/mid ramp (feet cleanly at z_bot)
    for frac in (0.28, 0.62):
        py = -ramp_len * frac
        pz_top = z_start - drop * frac - 0.08
        if pz_top - z_bot > 0.22:
            for sx in (-width * 0.5 + 0.14, width * 0.5 - 0.14):
                add_post_with_zones(bm, idx, sx, py, pz_top, z_bot, size=0.24, bollard=False)
            # Cross-tie under ramp
            tie_z = max(z_bot + 0.14, pz_top - 0.16)
            add_box(
                bm,
                (0.0, py, tie_z),
                (width - 0.06, 0.16, 0.16),
                mat_idx=idx["WoodBrace"],
                bevel_w=0.0,
            )

    bm.to_mesh(obj.data)
    bm.free()
    return obj


def render_preview(objects_to_show, all_objects, out_path, cam_pos, target, ortho_scale=None):
    for o in all_objects:
        o.hide_render = o not in objects_to_show
        o.hide_viewport = o not in objects_to_show

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 680
    scene.render.film_transparent = False
    scene.eevee.taa_render_samples = 16

    # Bright coastal sky backdrop
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.52, 0.78, 0.90, 1.0)
    bg.inputs["Strength"].default_value = 0.85

    # Clean coastal sunlight + cool sky fill
    lights = []
    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.96, 0.88)
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = Euler((math.radians(52), math.radians(12), math.radians(38)), "XYZ")
    bpy.context.collection.objects.link(sun)
    lights.append(sun)

    fill_data = bpy.data.lights.new("Fill", type="SUN")
    fill_data.energy = 1.0
    fill_data.color = (0.72, 0.88, 1.0)
    fill = bpy.data.objects.new("Fill", fill_data)
    fill.rotation_euler = Euler((math.radians(65), 0.0, math.radians(-135)), "XYZ")
    bpy.context.collection.objects.link(fill)
    lights.append(fill)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 40
    if ortho_scale:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho_scale
    cam = bpy.data.objects.new("Cam", cam_data)
    cam.location = Vector(cam_pos)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)

    # Clean up preview helpers before next render / export
    bpy.data.objects.remove(cam, do_unlink=True)
    for l in lights:
        bpy.data.objects.remove(l, do_unlink=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="src/assets/models/jetty.glb")
    parser.add_argument("--preview-dir", default="")
    args = parser.parse_args(argv)

    clear_scene()
    mats = make_materials()

    plank = build_jetty_plank(mats)
    bay0 = build_jetty_bay("JettyBay0", mats, z_bot=-1.50, lower_tie=False, bollard_side=1)
    bay1 = build_jetty_bay("JettyBay1", mats, z_bot=-3.00, lower_tie=True, bollard_side=1)
    bay2 = build_jetty_bay("JettyBay2", mats, z_bot=-6.00, lower_tie=True, bollard_side=1)
    pylon = build_jetty_pylon(mats)
    ramp_land = build_jetty_ramp("JettyRampLand", mats, ramp_len=5.4, drop=0.96, width=2.70, plank_count=14)
    ramp_water = build_jetty_ramp("JettyRampWater", mats, ramp_len=6.2, drop=1.74, width=2.70, plank_count=16)

    all_objs = [plank, bay0, bay1, bay2, pylon, ramp_land, ramp_water]

    # Export GLB with all meshes visible at origin
    for o in all_objs:
        o.hide_viewport = False
        o.hide_render = False
        o.select_set(True)

    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")

    if args.preview_dir:
        # 1) Preview modular jetty section (2 connected bays side-by-side so deck + braces + bollards read clearly)
        bay1_copy = bay1.copy()
        bay1_copy.data = bay1.data
        bay1_copy.location = (0.0, 4.20, 0.0)
        bpy.context.collection.objects.link(bay1_copy)
        all_with_copy = all_objs + [bay1_copy]
        render_preview(
            [bay1, bay1_copy],
            all_with_copy,
            os.path.join(args.preview_dir, "preview-jetty-section.png"),
            cam_pos=(6.8, -5.8, 2.2),
            target=(0.0, 1.8, -0.7),
        )
        bpy.data.objects.remove(bay1_copy, do_unlink=True)

        # 2) Preview octopus-friendly wooden ramp connected to a jetty bay
        bay0.location = (0.0, 2.10, 0.0)
        ramp_water.location = (0.0, 0.0, 0.0)
        render_preview(
            [bay0, ramp_water],
            all_objs,
            os.path.join(args.preview_dir, "preview-jetty-ramp.png"),
            cam_pos=(8.4, -8.8, 3.1),
            target=(0.0, -2.4, -0.65),
        )


if __name__ == "__main__":
    main()
