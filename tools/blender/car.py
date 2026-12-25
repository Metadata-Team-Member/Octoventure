"""Friendly soft-toon car for Octoventure (+Z forward, unscaled; props.js applies CAR_SCALE)."""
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

def build_car(b):
    white, cab, win, bump = (1.0, 1.0, 1.0), hex_rgb(0xf4f6f8), hex_rgb(0x2a3640), hex_rgb(0x4a4f56)
    box(b, 2.0, 0.78, 4.24, white, (0, 0.80, 0.0), (0,0,0), white)
    hw0, hw1 = 0.86, 0.72
    y0, y1 = 1.16, 1.91
    zF0, zF1, zB0, zB1 = 0.92, 0.56, -1.42, -1.10
    C0 = [(-hw0,y0,zB0),(hw0,y0,zB0),(hw0,y0,zF0),(-hw0,y0,zF0)]
    C1 = [(-hw1,y1,zB1),(hw1,y1,zB1),(hw1,y1,zF1),(-hw1,y1,zF1)]
    b.face([C1[0], C1[3], C1[2], C1[1]], [cab]*4, False)
    for j in range(4):
        k = (j+1)%4; b.face([C0[j], C1[j], C1[k], C0[k]], [cab]*4, False)
    box(b, 1.44, 0.46, 0.06, win, (0, 1.54,  0.76), (-0.42, 0, 0))
    box(b, 1.44, 0.46, 0.06, win, (0, 1.54, -1.28), ( 0.38, 0, 0))
    box(b, 0.06, 0.44, 1.72, win, ( 0.82, 1.54, -0.25))
    box(b, 0.06, 0.44, 1.72, win, (-0.82, 1.54, -0.25))
    box(b, 2.08, 0.30, 0.34, bump, (0, 0.50,  2.10))
    box(b, 2.08, 0.30, 0.34, bump, (0, 0.50, -2.10))
    hl, tl = hex_rgb(0xfff6d8), hex_rgb(0xd84040)
    for sx in (-1, 1):
        octa(b, (sx*0.62, 0.92,  2.13), (0.16, 0.16, 0.09), hl)
        octa(b, (sx*0.68, 0.92, -2.13), (0.13, 0.11, 0.07), tl)
    tire, hub = hex_rgb(0x1e1e22), hex_rgb(0xd8dade)
    for sx, z in [(-1, 1.35), (1, 1.35), (-1, -1.35), (1, -1.35)]:
        tube(b, (sx*0.78, 0.44, z), (sx*1.18, 0.44, z), 0.44, 0.44, 10, tire, tire, True, True, True)
        octa(b, (sx*1.19, 0.44, z), (0.06, 0.20, 0.20), hub)

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = Builder(); build_car(b); obj = b.to_object("car", "Car")
    print("PIECE car tris", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)
main()
