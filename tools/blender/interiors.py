"""House interior furniture and journal finds for Octoventure, built in Blender."""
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
    def face(self, pts, cols, smooth=False): self.faces.append((pts, cols, smooth))
    def to_object(self, name, mat_name="Mat"):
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
        for pts, cols, smooth in self.faces:
            vs, cs = [], []
            for p, c in zip(pts, cols):
                v = vert(p)
                if vs and vs[-1] is v: continue
                vs.append(v); cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]: vs.pop(); cs.pop()
            if len(set(vs)) < 3: continue
            try: f = bm.faces.new(vs)
            except ValueError: continue
            f.smooth = smooth
            for loop, c in zip(f.loops, cs):
                lin = tuple(srgb_to_linear(v) for v in c)
                loop[col] = (lin[0], lin[1], lin[2], 1.0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh); bm.free()
        mesh.materials.append(bpy.data.materials.new(mat_name))
        return obj

def rot(p, rx=0.0, ry=0.0, rz=0.0):
    x, y, z = p
    if rz: c, s = math.cos(rz), math.sin(rz); x, y = x*c - y*s, x*s + y*c
    if ry: c, s = math.cos(ry), math.sin(ry); x, z = x*c + z*s, -x*s + z*c
    if rx: c, s = math.cos(rx), math.sin(rx); y, z = y*c - z*s, y*s + z*c
    return (x, y, z)

def xf(p, at=(0,0,0), r=(0,0,0)):
    q = rot(p, *r); return (q[0]+at[0], q[1]+at[1], q[2]+at[2])

def box(b, w, h, d, col, at=(0,0,0), r=(0,0,0), col_top=None):
    hw, hh, hd = w/2, h/2, d/2
    V = [(-hw,-hh,-hd),(hw,-hh,-hd),(hw,hh,-hd),(-hw,hh,-hd),
         (-hw,-hh, hd),(hw,-hh, hd),(hw,hh, hd),(-hw,hh, hd)]
    W = [xf(v, at, r) for v in V]
    ct = col_top or col
    C = [ct if v[1] > 0 else col for v in V]
    for a, c, e, f in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(2,3,7,6),(0,4,7,3),(1,2,6,5)]:
        b.face([W[a], W[c], W[e], W[f]], [C[a], C[c], C[e], C[f]], False)

def octa(b, c, sc, c0, c1=None, r=(0,0,0)):
    c1 = c1 or c0
    V = [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]
    F = [(0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5)]
    W = [xf((v[0]*sc[0], v[1]*sc[1], v[2]*sc[2]), c, r) for v in V]
    cols = [mix(c0, c1, (v[1]+1)/2) for v in V]
    for a, d, e in F: b.face([W[a], W[d], W[e]], [cols[a], cols[d], cols[e]], True)

def tube(b, p0, p1, r0, r1, sides, c0, c1=None, cap0=False, cap1=False, smooth=True):
    ax = [p1[i]-p0[i] for i in range(3)]
    L = math.sqrt(sum(v*v for v in ax)) or 1.0
    ax = [v/L for v in ax]
    up = (0,0,1) if abs(ax[1]) > 0.9 else (0,1,0)
    u = [up[1]*ax[2]-up[2]*ax[1], up[2]*ax[0]-up[0]*ax[2], up[0]*ax[1]-up[1]*ax[0]]
    lu = math.sqrt(sum(v*v for v in u)); u = [v/lu for v in u]
    w = [ax[1]*u[2]-ax[2]*u[1], ax[2]*u[0]-ax[0]*u[2], ax[0]*u[1]-ax[1]*u[0]]
    ring = lambda c, r: [tuple(c[k] + (u[k]*math.cos(TAU*j/sides) + w[k]*math.sin(TAU*j/sides))*r for k in range(3)) for j in range(sides)]
    A, B = ring(p0, r0), ring(p1, r1); c1 = c1 or c0
    for j in range(sides):
        k = (j+1)%sides; b.face([A[j], B[j], B[k], A[k]], [c0, c1, c1, c0], smooth)
    if cap0:
        for j in range(1, sides-1): b.face([A[0], A[j+1], A[j]], [c0]*3, False)
    if cap1:
        for j in range(1, sides-1): b.face([B[0], B[j], B[j+1]], [c1]*3, False)

def build_couch(b):
    # origin at (0, 0, 0) = centre of couch footprint, legs at (+-0.6, +-0.5) relative to (-0.9, 0.65)
    leg_c, fab, fab_hi, cush = hex_rgb(0x6b4a33), hex_rgb(0x5b7fae), hex_rgb(0x7ca2d2), hex_rgb(0x7398c8)
    for sx in (-0.6, 0.6):
        for sz in (-0.5, 0.5):
            tube(b, (sx, 0.0, sz), (sx, 0.56, sz), 0.055, 0.065, 5, leg_c, leg_c, False, False, True)
    # seat base & two soft cushions
    box(b, 1.70, 0.24, 0.84, fab, (0, 0.68, 0.0), (0,0,0), fab_hi)
    box(b, 0.76, 0.12, 0.72, cush, (-0.40, 0.84, -0.02), (0,0,0), fab_hi)
    box(b, 0.76, 0.12, 0.72, cush, ( 0.40, 0.84, -0.02), (0,0,0), fab_hi)
    # backrest & armrests
    box(b, 1.70, 0.56, 0.20, fab, (0, 1.04, 0.34), (0,0,0), fab_hi)
    box(b, 0.16, 0.34, 0.84, fab, (-0.80, 0.90, 0.0), (0,0,0), fab_hi)
    box(b, 0.16, 0.34, 0.84, fab, ( 0.80, 0.90, 0.0), (0,0,0), fab_hi)

def build_table(b):
    top_c, top_hi, leg_c = hex_rgb(0xb89664), hex_rgb(0xd4b684), hex_rgb(0x8a5a3a)
    box(b, 1.12, 0.08, 0.72, top_c, (0, 0.72, 0), (0,0,0), top_hi)
    for sx in (-0.35, 0.35):
        for sz in (-0.25, 0.25):
            box(b, 0.08, 0.68, 0.08, leg_c, (sx, 0.34, sz))

def build_sink(b):
    cab, top, basin, chrome = hex_rgb(0xe2ddd4), hex_rgb(0xf4f1ea), hex_rgb(0xc6d4dc), hex_rgb(0xd9d9de)
    box(b, 0.70, 0.68, 0.50, cab, (0, 0.34, 0), (0,0,0), top)
    box(b, 0.52, 0.05, 0.36, basin, (0, 0.69, 0.02))
    # gooseneck tap
    tube(b, (0, 0.70, -0.16), (0, 0.98, -0.16), 0.025, 0.022, 5, chrome)
    tube(b, (0, 0.98, -0.16), (0, 0.94, -0.02), 0.022, 0.018, 5, chrome, chrome, False, True)

def build_bath(b):
    outer, inner, rim = hex_rgb(0xebe6dc), hex_rgb(0xd6e6ee), hex_rgb(0xf8f6f0)
    # tub body (hollowed look via dark-blue inner floor + 4 rim walls)
    box(b, 1.30, 0.28, 0.70, outer, (0, 0.14, 0), (0,0,0), inner)
    box(b, 1.30, 0.16, 0.08, rim, (0, 0.35,  0.31))
    box(b, 1.30, 0.16, 0.08, rim, (0, 0.35, -0.31))
    box(b, 0.08, 0.16, 0.54, rim, (-0.61, 0.35, 0))
    box(b, 0.08, 0.16, 0.54, rim, ( 0.61, 0.35, 0))

def build_tank(b):
    # origin at (0, 0, 0) = bottom of shelf at y=0.85
    wood, frame, water, fish, weed = hex_rgb(0xc4a574), hex_rgb(0x3a4a56), hex_rgb(0x88cde8), hex_rgb(0xf08c72), hex_rgb(0x56a85c)
    box(b, 0.70, 0.08, 0.35, wood, (0, 0.04, 0))
    box(b, 0.58, 0.04, 0.25, frame, (0, 0.10, 0))
    box(b, 0.58, 0.04, 0.25, frame, (0, 0.46, 0))
    box(b, 0.54, 0.32, 0.21, water, (0, 0.28, 0), (0,0,0), hex_rgb(0xb2e4f8))
    octa(b, (0.04, 0.28, 0.0), (0.07, 0.045, 0.035), fish, hex_rgb(0xffb49a))
    octa(b, (-0.14, 0.22, 0.02), (0.04, 0.09, 0.04), weed)

def build_bowl(b):
    outer, inner, rim = hex_rgb(0xd43d3d), hex_rgb(0x8ad0ec), hex_rgb(0xf06464)
    sides = 8
    r0, r1, ri = 0.19, 0.16, 0.13
    A = [(math.cos(TAU*j/sides)*r0, 0.0, math.sin(TAU*j/sides)*r0) for j in range(sides)]
    B = [(math.cos(TAU*j/sides)*r1, 0.12, math.sin(TAU*j/sides)*r1) for j in range(sides)]
    C = [(math.cos(TAU*j/sides)*ri, 0.10, math.sin(TAU*j/sides)*ri) for j in range(sides)]
    mid = (0, 0.06, 0)
    for j in range(sides):
        k = (j+1)%sides
        b.face([A[j], B[j], B[k], A[k]], [outer, rim, rim, outer], True)
        b.face([B[j], C[j], C[k], B[k]], [rim]*4, False)
        b.face([C[j], mid, C[k]], [inner]*3, False)

def build_plant(b):
    pot0, pot1, soil = hex_rgb(0xb04824), hex_rgb(0xd4663a), hex_rgb(0x523b28)
    leaf0, leaf1 = hex_rgb(0x4a8a34), hex_rgb(0x7ac454)
    tube(b, (0, 0.0, 0), (0, 0.18, 0), 0.12, 0.16, 7, pot0, pot1, False, True, True)
    tube(b, (0, 0.16, 0), (0, 0.20, 0), 0.165, 0.165, 7, pot1, pot1, False, True, True)
    octa(b, (0, 0.19, 0), (0.12, 0.03, 0.12), soil)
    for i in range(5):
        a = i * TAU / 5
        octa(b, (math.cos(a)*0.11, 0.30 + (i%2)*0.05, math.sin(a)*0.11), (0.11, 0.045, 0.07), leaf0, leaf1, (0.35, -a, 0.35))
    octa(b, (0, 0.37, 0), (0.08, 0.09, 0.08), leaf0, leaf1)

def build_bed(b):
    frame, matt, blanket, pillow = hex_rgb(0xc4a574), hex_rgb(0xf4efe6), hex_rgb(0x6b94b8), hex_rgb(0xfffaf2)
    box(b, 1.46, 0.16, 0.84, frame, (0, 0.08, 0))
    box(b, 0.10, 0.56, 0.86, frame, (-0.70, 0.28, 0))  # headboard
    box(b, 1.44, 0.18, 0.82, matt, (0.02, 0.25, 0))
    box(b, 0.96, 0.19, 0.84, blanket, (0.26, 0.26, 0), (0,0,0), hex_rgb(0x84aed2))
    box(b, 0.28, 0.10, 0.58, pillow, (-0.44, 0.38, 0))

# ---- 4 journal finds (unit scale ~1, scaled by s=0.05..0.10 in places.js) ----
def build_button(b):
    c0, c1, hole = hex_rgb(0xe6e2da), hex_rgb(0xfaf8f4), hex_rgb(0x6a645c)
    tube(b, (0, -0.22, 0), (0, 0.22, 0), 0.95, 0.95, 10, c0, c1, True, True, True)
    for sx in (-0.28, 0.28):
        for sz in (-0.28, 0.28):
            octa(b, (sx, 0.24, sz), (0.12, 0.05, 0.12), hole)

def build_marble(b):
    c0, c1, sw = hex_rgb(0x3a78d8), hex_rgb(0x8ec4ff), hex_rgb(0xeef8ff)
    octa(b, (0, 0, 0), (0.95, 0.95, 0.95), c0, c1)
    octa(b, (0.18, 0.25, 0.18), (0.52, 0.52, 0.52), c1, sw)

def build_glass(b):
    # frosted sea-glass shard
    c0, c1 = hex_rgb(0x78bfb0), hex_rgb(0xc6efe4)
    octa(b, (0, 0, 0), (1.05, 0.32, 0.72), c0, c1, (0.1, 0.4, 0.15))

def build_photo(b):
    # small framed beach photo lying slightly propped
    frame, sand, sea, sun = hex_rgb(0xf6efe6), hex_rgb(0xe8c98a), hex_rgb(0x58a8d8), hex_rgb(0xffe066)
    box(b, 1.35, 0.10, 1.00, frame, (0, 0.05, 0))
    box(b, 1.12, 0.04, 0.36, sand,  (0, 0.11,  0.22))
    box(b, 1.12, 0.04, 0.42, sea,   (0, 0.11, -0.18))
    octa(b, (0.32, 0.14, -0.22), (0.14, 0.04, 0.14), sun)

KINDS = {
    "couch": build_couch, "table": build_table, "sink": build_sink, "bath": build_bath,
    "tank": build_tank, "bowl": build_bowl, "plant": build_plant, "bed": build_bed,
    "button": build_button, "marble": build_marble, "glass": build_glass, "photo": build_photo,
}

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tot = 0
    for name, fn in KINDS.items():
        b = Builder(); fn(b); obj = b.to_object(name, "Interior")
        t = sum(len(p.vertices) - 2 for p in obj.data.polygons); tot += t
        print("PIECE", name, "tris", t)
    print("TOTAL_INTERIOR", tot)
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)
main()
