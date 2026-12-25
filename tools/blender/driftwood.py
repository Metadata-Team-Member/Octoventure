"""
Weathered beach driftwood log for Octoventure, built in Blender.
Lies along the X axis (~1.6 u long, ~0.10 u radius) with a gentle bend, tapered ends and a small
broken branch stub. Neutral pale vertex colours so the game's tint applies cleanly.

Usage:
  blender --background --python tools/blender/driftwood.py -- --out src/assets/models/driftwood.glb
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
            if v is None: v = bm.verts.new(key); vmap[key] = v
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
        mesh.materials.append(bpy.data.materials.new("Driftwood"))
        return obj

def build_wood(b):
    c_lo, c_hi = hex_rgb(0xd4d0ca), hex_rgb(0xffffff)
    sides = 5
    # 5 stations along X from -0.78 to +0.78 with gentle curve and taper
    st = [
        (-0.78, -0.01, -0.02, 0.055),
        (-0.42,  0.00,  0.03, 0.105),
        ( 0.00,  0.01,  0.04, 0.112),
        ( 0.42,  0.00, -0.01, 0.095),
        ( 0.78, -0.01, -0.04, 0.050),
    ]
    R = []
    for x, y, z, r in st:
        ring = []
        for j in range(sides):
            a = TAU * j / sides
            k = 1.0 + 0.08 * math.sin(a * 2 + x * 3)
            ring.append((x, y + math.sin(a) * r * k, z + math.cos(a) * r * k))
        R.append(ring)
    for i in range(len(R) - 1):
        for j in range(sides):
            k = (j + 1) % sides
            c = c_hi if math.sin(TAU * j / sides) > 0 else c_lo
            b.face([R[i][j], R[i + 1][j], R[i + 1][k], R[i][k]], [c] * 4)
    # cap both ends with a tapered point
    pL, pR = (-0.83, -0.01, -0.02), (0.83, -0.01, -0.04)
    for j in range(sides):
        k = (j + 1) % sides
        b.face([R[0][k], pL, R[0][j]], [c_lo] * 3)
        b.face([R[-1][j], pR, R[-1][k]], [c_lo] * 3)
    # small broken branch stub
    s0 = [(0.16 + math.cos(TAU * j / 4) * 0.048, 0.02 + math.sin(TAU * j / 4) * 0.048, 0.05) for j in range(4)]
    s1 = [(0.34 + math.cos(TAU * j / 4) * 0.024, 0.07 + math.sin(TAU * j / 4) * 0.024, 0.22) for j in range(4)]
    for j in range(4):
        k = (j + 1) % 4
        b.face([s0[j], s1[j], s1[k], s0[k]], [c_hi] * 4)
    b.face([s1[0], s1[1], s1[2], s1[3]], [c_lo] * 4)

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = Builder(); build_wood(b); obj = b.to_object("wood")
    print("PIECE wood tris", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)
main()
