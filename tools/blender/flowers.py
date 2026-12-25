"""
Daisy flower pieces for Octoventure: stem, centre, and a single petal hinged at (0, 0, 0)
extending along +X so systems/flowers.js can curl the 6 petals when touched, and geoLib.js
can merge them into the instanced flower. Soft-toon style, vertex colours in COLOR_0.

Usage:
  blender --background --python tools/blender/flowers.py -- --out src/assets/models/flowers.glb
"""
import argparse, math, sys
import bpy, bmesh

TAU = math.pi * 2
def srgb_to_linear(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def hex_rgb(h): return tuple(((h >> s) & 255) / 255.0 for s in (16, 8, 0))
def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

class Builder:
    def __init__(self): self.faces = []
    def face(self, pts, cols): self.faces.append((pts, cols))
    def to_object(self, name):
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
                v = bm.verts.new(key); vmap[key] = v
            return v
        for pts, cols in self.faces:
            vs, cs = [], []
            for p, c in zip(pts, cols):
                v = vert(p)
                if vs and vs[-1] is v: continue
                vs.append(v); cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]: vs.pop(); cs.pop()
            if len(set(vs)) < 3: continue
            try: f = bm.faces.new(vs)
            except ValueError: continue
            f.smooth = True
            for loop, c in zip(f.loops, cs):
                lin = tuple(srgb_to_linear(v) for v in c)
                loop[col] = (lin[0], lin[1], lin[2], 1.0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh); bm.free()
        mesh.materials.append(bpy.data.materials.new("Flower"))
        return obj

def build_stem(b):
    base, top = hex_rgb(0x3f752e), hex_rgb(0x5fa044)
    sides = 5
    rings = [(0.0, 0.026, 0.0), (0.19, 0.021, 0.008), (0.37, 0.018, 0.0)]
    R = []
    for y, r, ox in rings:
        R.append([(ox + math.cos(TAU * j / sides) * r, y, math.sin(TAU * j / sides) * r) for j in range(sides)])
    for i in range(len(R) - 1):
        c0 = mix(base, top, i / (len(R) - 1))
        c1 = mix(base, top, (i + 1) / (len(R) - 1))
        for j in range(sides):
            k = (j + 1) % sides
            b.face([R[i][j], R[i + 1][j], R[i + 1][k], R[i][k]], [c0, c1, c1, c0])
    # two small sepals / leaves near the base
    lc0, lc1 = hex_rgb(0x468034), hex_rgb(0x6ab04e)
    for ang in (0.4, 3.6):
        ca, sa = math.cos(ang), math.sin(ang)
        def lp(u, v, w): return (ca * u - sa * w, 0.09 + v, sa * u + ca * w)
        b.face([lp(0.02, 0.0, -0.015), lp(0.09, 0.04, 0.0), lp(0.02, 0.0, 0.015)], [lc0, lc1, lc0])

def build_centre(b):
    # domed golden-cream disc at y = 0.405 (headY + 0.005)
    c_bot, c_mid, c_top = hex_rgb(0xe8c456), hex_rgb(0xfae284), hex_rgb(0xfff4bd)
    sides = 8; r = 0.048; y0 = 0.405
    ring0 = [(math.cos(TAU * j / sides) * r * 0.72, y0 - 0.022, math.sin(TAU * j / sides) * r * 0.72) for j in range(sides)]
    ring1 = [(math.cos(TAU * j / sides) * r, y0 + 0.004, math.sin(TAU * j / sides) * r) for j in range(sides)]
    top = (0.0, y0 + 0.032, 0.0)
    bot = (0.0, y0 - 0.030, 0.0)
    for j in range(sides):
        k = (j + 1) % sides
        b.face([ring0[j], ring1[j], ring1[k], ring0[k]], [c_bot, c_mid, c_mid, c_bot])
        b.face([ring1[j], top, ring1[k]], [c_mid, c_top, c_mid])
        b.face([ring0[k], bot, ring0[j]], [c_bot, c_bot, c_bot])

def build_petal(b):
    # hinged at (0,0,0), extends along +X to ~0.16, slightly cupped, white so instance colour tints it
    c0, c1 = hex_rgb(0xf2f0ee), hex_rgb(0xffffff)
    # 4 longitudinal stations: x, half-width, y_mid, y_edge, half-thick
    st = [
        (0.012, 0.018, 0.000, 0.002, 0.007),
        (0.060, 0.042, 0.004, 0.009, 0.010),
        (0.118, 0.046, 0.006, 0.012, 0.009),
        (0.156, 0.024, 0.003, 0.006, 0.005),
    ]
    tip = (0.164, 0.002, 0.0)
    rings = []
    for x, hw, ym, ye, ht in st:
        rings.append([(x, ye, -hw), (x, ym + ht, 0.0), (x, ye, hw), (x, ym - ht, 0.0)])
    for i in range(len(rings) - 1):
        ca = mix(c0, c1, i / (len(rings) - 1))
        cb = mix(c0, c1, (i + 1) / (len(rings) - 1))
        for j in range(4):
            k = (j + 1) % 4
            b.face([rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]], [ca, cb, cb, ca])
    for j in range(4):
        k = (j + 1) % 4
        b.face([rings[-1][j], tip, rings[-1][k]], [c1, c1, c1])

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, fn in [("stem", build_stem), ("centre", build_centre), ("petal", build_petal)]:
        b = Builder(); fn(b); obj = b.to_object(name)
        print("PIECE", name, "tris", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)
main()
