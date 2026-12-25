"""Australian brick suburb houses (house0, house1, house2) for Octoventure."""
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

def prism(b, w, d, R, y0, col):
    hw, hd = w/2, d/2
    L = [(-hw, y0, -hd), (-hw, y0, hd), (-hw, y0+R, 0)]
    Rg = [(hw, y0, -hd), (hw, y0, hd), (hw, y0+R, 0)]
    b.face([L[0], L[1], L[2]], [col]*3, False)
    b.face([Rg[1], Rg[0], Rg[2]], [col]*3, False)
    b.face([L[0], L[2], Rg[2], Rg[0]], [col]*4, False)
    b.face([L[2], L[1], Rg[1], Rg[2]], [col]*4, False)

def window_at(b, x, y, z, ry=0.0):
    P = lambda lx, ly, lz: xf((lx, ly, lz), (x, y, z), (0, ry, 0))
    frame, glass, sill, wbox = hex_rgb(0xf6f1e6), hex_rgb(0x9fd3ee), hex_rgb(0xf6f1e6), hex_rgb(0x8a5a3a)
    box(b, 1.55, 1.55, 0.14, frame, P(0, 0, 0), (0, ry, 0))
    box(b, 1.22, 1.22, 0.16, glass, P(0, 0, 0.02), (0, ry, 0))
    box(b, 0.08, 1.22, 0.18, frame, P(0, 0, 0.03), (0, ry, 0))
    box(b, 1.22, 0.08, 0.18, frame, P(0, 0, 0.03), (0, ry, 0))
    box(b, 1.80, 0.14, 0.36, sill,  P(0, -0.84, 0.10), (0, ry, 0))
    box(b, 1.50, 0.34, 0.34, wbox,  P(0, -1.10, 0.16), (0, ry, 0))
    for lx, ly, fc in [(-0.45, -0.88, 0xe86a8a), (0.0, -0.86, 0xffd35a), (0.45, -0.88, 0xb88ae8)]:
        octa(b, P(lx, ly, 0.20), (0.16, 0.16, 0.16), hex_rgb(fc))

def build_house(b, w, d, h, wall_h, roof_h):
    wall, roof = hex_rgb(wall_h), hex_rgb(roof_h)
    wall_hi, roof_hi = mix(wall, (1,1,1), 0.10), mix(roof, (1,1,1), 0.12)
    R = 2.3; ov = 0.45; half = d/2 + ov
    slope = math.atan2(R, d/2); sl = math.hypot(half, R * half / (d/2))
    top = h
    box(b, w, h + 2.0, d, wall, (0, (h - 2.0)/2, 0), (0,0,0), wall_hi)
    box(b, w + 0.3, 0.7, d + 0.3, hex_rgb(0xb7aa98), (0, 0.0, 0))
    prism(b, w, d, R, top, wall)
    box(b, w + 0.9, 0.26, sl, roof, (0, top + R/2 + 0.12, -half/2), (-slope, 0, 0), roof_hi)
    box(b, w + 0.9, 0.26, sl, roof, (0, top + R/2 + 0.12,  half/2), ( slope, 0, 0), roof_hi)
    box(b, w + 1.0, 0.20, 0.22, roof_hi, (0, top + R + 0.15, 0))
    gut = hex_rgb(0xe8e8ea)
    box(b, w + 0.6, 0.11, 0.12, gut, (0, top - 0.15,  d/2 + ov - 0.1))
    box(b, w + 0.6, 0.11, 0.12, gut, (0, top - 0.15, -d/2 - ov + 0.1))
    tube(b, (w/2 - 0.05, 0, d/2 + 0.2), (w/2 - 0.05, top, d/2 + 0.2), 0.07, 0.07, 5, gut)
    box(b, 1.7, 2.6, 0.14, hex_rgb(0xf6f1e6), (0, 1.3, d/2 + 0.05))
    box(b, 1.3, 2.3, 0.20, hex_rgb(0x6b4a33), (0, 1.18, d/2 + 0.08))
    octa(b, (0.42, 1.15, d/2 + 0.22), (0.08, 0.08, 0.08), hex_rgb(0xe8c25a))
    box(b, 2.0, 0.28, 0.80, hex_rgb(0xc9c2b4), (0, 0.14, d/2 + 0.40))
    window_at(b, -w*0.3, 2.7, d/2 + 0.05, 0.0)
    window_at(b,  w*0.3, 2.7, d/2 + 0.05, 0.0)
    window_at(b,  w/2 + 0.05, 2.7, 0.0,  math.pi/2)
    window_at(b, -w/2 - 0.05, 2.7, 0.0, -math.pi/2)
    box(b, 0.90, 3.0, 0.90, hex_rgb(0x9a6650), (w*0.25, top + 1.60, -d*0.18))
    box(b, 1.15, 0.22, 1.15, hex_rgb(0x7a5040), (w*0.25, top + 3.15, -d*0.18))

SPECS = [
    ("house0",  9.0, 8.0, 4.6, 0xd59a78, 0xb4533a),
    ("house1", 11.0, 9.0, 5.2, 0xe2c09a, 0xa8432f),
    ("house2",  8.0, 7.5, 4.2, 0xc4866a, 0xc56a42),
]

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, w, d, h, wall, roof in SPECS:
        b = Builder(); build_house(b, w, d, h, wall, roof); obj = b.to_object(name, "House")
        print("PIECE", name, "tris", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)
main()
