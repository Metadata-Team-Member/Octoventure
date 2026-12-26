"""
Puddle and pond models for Octoventure, built in Blender.

Four organic outlines (kidney, bean, three soft lobes, wobbly oval). Each outline makes:
  basin_N   opaque damp mud: shallow floor, inner wall, gently raised rim, outer skirt buried below y = 0
  water_N   flat water sheet cut to the same outline, inside the inner wall, above the floor, below the rim crest
  storm_N   flat water sheet of the same outline for temporary storm puddles (they tilt with the ground)
  edge_N    flat damp-mud ring around the storm sheet, no raised wall

Horizontal size: the widest outline radius is 1, so the game scales x/z by the puddle radius.
Vertical size is in metres and the game leaves y unscaled.
Local y = 0 is the water surface and the level the model is seated at.

Usage:
  blender --background --python tools/blender/puddles.py -- --out src/assets/models/puddles.glb
"""
import argparse
import math
import sys
import bpy
import bmesh

TAU = math.pi * 2
N = 24

FLOOR_Y = -0.09
CREST_Y = 0.05
SKIRT_Y = -0.30
WATER_Y = 0.0
F_FLOOR = 0.55
F_CREST_IN = 0.90
F_CREST_OUT = 1.00
F_SKIRT = 1.28
F_WATER = 0.72
STORM_Y = 0.012
EDGE_Y = 0.006
F_EDGE_IN = 0.94
F_EDGE_OUT = 1.20


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    return tuple(((h >> s) & 255) / 255.0 for s in (16, 8, 0))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def raw_outline(kind, a):
    if kind == 0:    # kidney
        return 1.0 + 0.10 * math.cos(a) - 0.15 * math.cos(2 * a) + 0.04 * math.sin(3 * a)
    if kind == 1:    # bean
        return 1.0 + 0.13 * math.sin(a) + 0.07 * math.cos(2 * a) - 0.04 * math.sin(3 * a)
    if kind == 2:    # softly lobed
        return 1.0 + 0.10 * math.cos(3 * a + 0.4) + 0.04 * math.sin(2 * a)
    return 0.92 + 0.07 * math.cos(2 * a) + 0.05 * math.sin(a + 0.6) + 0.025 * math.cos(4 * a)


def outline(kind):
    rs = [raw_outline(kind, TAU * j / N) for j in range(N)]
    m = max(rs)
    return [r / m for r in rs]


class Mesh:
    def __init__(self):
        self.faces = []   # (pts, cols) in Three.js coordinates, y up

    def face(self, pts, cols):
        self.faces.append((pts, cols))

    def to_object(self, name, face_up=False):
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        col = bm.loops.layers.float_color.new("Col")
        vmap = {}

        def vert(p):
            q = (p[0], -p[2], p[1])
            key = (round(q[0], 5), round(q[1], 5), round(q[2], 5))
            v = vmap.get(key)
            if v is None:
                v = bm.verts.new(key)
                vmap[key] = v
            return v

        for pts, cols in self.faces:
            vs, cs = [], []
            for p, c in zip(pts, cols):
                v = vert(p)
                if vs and vs[-1] is v:
                    continue
                vs.append(v)
                cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]:
                vs.pop()
                cs.pop()
            if len(set(vs)) < 3:
                continue
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            f.smooth = True
            for loop, c in zip(f.loops, cs):
                lin = tuple(srgb_to_linear(v) for v in c)
                loop[col] = (lin[0], lin[1], lin[2], 1.0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if face_up:
            # recalc_face_normals treats a lone flat sheet as a closed solid and, when the sheet sits on
            # Blender z = 0 (the still-water sheets), turns it over so it faces DOWN. Force every face of a
            # flat sheet to point up (Blender +z = Three.js +y) so the water is drawn from above.
            bm.normal_update()
            flipped = [f for f in bm.faces if f.normal.z < 0]
            if flipped:
                bmesh.ops.reverse_faces(bm, faces=flipped)
        bm.to_mesh(mesh)
        bm.free()
        mat = bpy.data.materials.new(name + "_mat")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        vc = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        mat.node_tree.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        mesh.materials.append(mat)
        return obj


def ring(rs, f, y):
    return [(math.cos(TAU * j / N) * rs[j] * f, y, math.sin(TAU * j / N) * rs[j] * f) for j in range(N)]


def band(m, A, B, ca, cb):
    for j in range(N):
        k = (j + 1) % N
        m.face([A[j], B[j], B[k], A[k]], [ca, cb, cb, ca])


def fan(m, R, y, col):
    c = (0, y, 0)
    for j in range(N):
        k = (j + 1) % N
        m.face([c, R[j], R[k]], [col, col, col])


def basin(kind):
    rs = outline(kind)
    m = Mesh()
    mud_deep = hex_rgb(0x4A3B2C)
    mud = hex_rgb(0x6B5640)
    mud_rim = hex_rgb(0x7D684C)
    mud_out = hex_rgb(0x6A5840)
    floor = ring(rs, F_FLOOR, FLOOR_Y)
    crest_in = ring(rs, F_CREST_IN, CREST_Y)
    crest_out = ring(rs, F_CREST_OUT, CREST_Y - 0.005)
    skirt = ring(rs, F_SKIRT, SKIRT_Y)
    fan(m, floor, FLOOR_Y, mud_deep)
    band(m, floor, crest_in, mud_deep, mud_rim)
    band(m, crest_in, crest_out, mud_rim, mud_rim)
    band(m, crest_out, skirt, mud, mud_out)
    return m


def water(kind, f, y):
    rs = outline(kind)
    m = Mesh()
    fan(m, ring(rs, f, y), y, hex_rgb(0xFFFFFF))
    return m


def edge(kind):
    rs = outline(kind)
    m = Mesh()
    band(m, ring(rs, F_EDGE_IN, EDGE_Y), ring(rs, F_EDGE_OUT, EDGE_Y), hex_rgb(0x5E4C38), hex_rgb(0x75624A))
    return m


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for i in range(4):
        for name, mesh in (("basin_%d" % i, basin(i)), ("water_%d" % i, water(i, F_WATER, WATER_Y)),
                           ("storm_%d" % i, water(i, 1.0, STORM_Y)), ("edge_%d" % i, edge(i))):
            obj = mesh.to_object(name, face_up=not name.startswith("basin_"))
            print("PIECE", obj.name, "tris", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)


main()
