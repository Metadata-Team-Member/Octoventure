"""
Iridescent white Ningaloo Pearl currency model for Octoventure.

Exports a single named mesh object "Pearl":
  - smooth sphere, 0.5 m diameter, centred on the origin (pivot at the sphere centre,
    so it spins cleanly for world drops, shop counters and HUD / icon renders)
  - ONE material slot ("PearlWhite") plus a smooth per-vertex colour gradient (COLOR_0):
    pearlescent cream-white body, soft warm-cream highlight on the upper-left,
    cool aqua sheen on the lower rim and a faint lilac-pink sheen on the opposite rim
  - low roughness, soft self-lustre (low emission) so it pops against dark teal water
  - no lights, no textures

Blender +Z up (glTF export_yup=True -> Three.js +Y up). Same export flags and flat
material-slot convention as tools/blender/jetty.py, so a loader can bake the material
colours into vertex colours.

Usage:
  blender --background --python tools/blender/pearl.py -- \
    --out src/assets/models/pearl.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


# Authored sRGB palette. Subtle value steps keep the pearl bright and round while the
# hue shifts (cream / aqua / lilac) suggest nacre iridescence.
# Authored sRGB gradient endpoints for the mother-of-pearl sheen (baked into COLOR_0).
SHEEN = {
    "body":   (0.955, 0.975, 0.995),   # #f6fbff pearlescent white
    "cream":  (0.990, 0.960, 0.905),   # warm cream highlight (upper front-left)
    "aqua":   (0.760, 0.930, 0.935),   # cool aqua rim sheen (lower right)
    "lilac":  (0.905, 0.850, 0.960),   # faint lilac-pink rim sheen (right)
    "shade":  (0.800, 0.850, 0.900),   # soft cool underside
}
LUSTRE = 0.18   # gentle self-lustre


def make_materials():
    mat = bpy.data.materials.new(name="PearlWhite")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.22
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35
    # Preview only: drive base colour from the baked COLOR_0 sheen (the glTF export
    # writes the colour attribute itself; the game tints from vertex colours).
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = LUSTRE
    return mat


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def mix(c1, c2, t):
    return tuple(c1[i] + (c2[i] - c1[i]) * t for i in range(3))


def build_pearl(mat):
    mesh = bpy.data.meshes.new("Pearl")
    obj = bpy.data.objects.new("Pearl", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)

    R = 0.25
    SEG, RINGS = 32, 20
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=SEG, v_segments=RINGS, radius=R)
    for f in bm.faces:
        f.smooth = True

    # Directions (Blender frame; front faces -Y)
    light = Vector((-0.45, -0.62, 0.64)).normalized()
    aqua = Vector((0.35, -0.55, -0.76)).normalized()
    lilac = Vector((0.86, -0.30, 0.10)).normalized()

    col = bm.loops.layers.float_color.new("Col")
    for f in bm.faces:
        for loop in f.loops:
            n = loop.vert.co.normalized()
            c = SHEEN["body"]
            c = mix(c, SHEEN["shade"], 0.55 * smoothstep(-0.35, -0.95, n.z))
            c = mix(c, SHEEN["aqua"], 0.70 * smoothstep(0.25, 0.95, n.dot(aqua)))
            c = mix(c, SHEEN["lilac"], 0.55 * smoothstep(0.35, 0.98, n.dot(lilac)))
            c = mix(c, SHEEN["cream"], 0.75 * smoothstep(0.55, 0.97, n.dot(light)))
            lin = tuple(srgb_to_linear(v) for v in c)
            loop[col] = (lin[0], lin[1], lin[2], 1.0)

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return obj


def setup_underwater_studio():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 48
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("UnderwaterStudio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (srgb_to_linear(0.035), srgb_to_linear(0.16), srgb_to_linear(0.20), 1.0)
    bg.inputs[1].default_value = 0.7
    try:
        scene.view_settings.view_transform = "Standard"
    except TypeError:
        pass

    def sun(name, energy, rot, color):
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = color
        ld.angle = math.radians(12)
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = rot
        bpy.context.collection.objects.link(lo)

    sun("KeySun", 2.6, (math.radians(48), 0.0, math.radians(-32)), (1.0, 0.97, 0.92))
    sun("FillSun", 0.9, (math.radians(70), 0.0, math.radians(140)), (0.70, 0.90, 1.0))
    sun("RimSun", 0.5, (math.radians(115), 0.0, math.radians(200)), (0.75, 0.95, 1.0))

    # dark teal floor disc under the pearl for a soft contact shadow
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.6, depth=0.02, location=(0, 0, -0.26 - 0.01))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fm = bpy.data.materials.new("StudioFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (srgb_to_linear(0.05), srgb_to_linear(0.22), srgb_to_linear(0.27), 1.0)
    fb.inputs["Roughness"].default_value = 0.9
    floor.data.materials.append(fm)


def render_view(out_path, cam_pos, target, lens=60, res=(1200, 1000)):
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(cam_pos)
    direction = Vector(target) - Vector(cam_pos)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="src/assets/models/pearl.glb")
    parser.add_argument("--preview-dir", default="")
    args = parser.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = make_materials()
    pearl = build_pearl(mat)
    pearl.select_set(True)
    tris = sum(max(0, len(p.vertices) - 2) for p in pearl.data.polygons)
    dims = pearl.dimensions
    print(f"PIECE Pearl: tris={tris} verts={len(pearl.data.vertices)} "
          f"dims=({dims.x:.3f}, {dims.y:.3f}, {dims.z:.3f})")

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
        export_vertex_color="ACTIVE",
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")

    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        setup_underwater_studio()
        render_view(os.path.join(pd, "preview-pearl.png"), (0.55, -1.35, 0.55), (0.0, 0.0, 0.0), lens=70)


if __name__ == "__main__":
    main()
