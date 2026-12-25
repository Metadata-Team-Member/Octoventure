"""
Tree models for Octoventure, built in Blender: pine (rounded cedar), oak, palm, bush,
gum (eucalypt), paperbark, mangrove, willow, Norfolk Island pine, banksia and grass tree,
each in a near version and a cheaper far (LOD) version.

Each tree is ONE mesh object with one material and vertex colours (COLOR_0), so the game
merges it into a single vertex-coloured geometry and draws it instanced. Sizes and origins
(standing on y = 0) follow the earlier code-built trees in src/world/models.js.

Blender +Z up (glTF export_yup=True -> Three.js +Y up). Shapes are described in Three.js
coordinates (Y up) and converted on the way into Blender.

Usage:
  blender --background --python tools/blender/trees.py -- --out src/assets/models/trees.glb
"""
import argparse
import math
import sys
import bpy
import bmesh

TAU = math.pi * 2


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    return tuple(((h >> s) & 255) / 255.0 for s in (16, 8, 0))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


class Builder:
    """Faces in Three.js coordinates."""

    def __init__(self):
        self.faces = []

    def face(self, pts, cols):
        self.faces.append((pts, cols))

    def to_object(self, name):
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        col = bm.loops.layers.float_color.new("Col")
        vmap = {}

        def vert(p):
            q = (p[0], -p[2], p[1])  # Three -> Blender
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
                vs.append(v); cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]:
                vs.pop(); cs.pop()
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
        bm.to_mesh(mesh)
        bm.free()
        mat = bpy.data.materials.new("Tree")
        mesh.materials.append(mat)
        return obj


def rot(p, rx=0.0, ry=0.0, rz=0.0):
    x, y, z = p
    if rz:
        c, s = math.cos(rz), math.sin(rz); x, y = x * c - y * s, x * s + y * c
    if ry:
        c, s = math.cos(ry), math.sin(ry); x, z = x * c + z * s, -x * s + z * c
    if rx:
        c, s = math.cos(rx), math.sin(rx); y, z = y * c - z * s, y * s + z * c
    return (x, y, z)


def place(p, at_, r):
    q = rot(p, *r)
    return (q[0] + at_[0], q[1] + at_[1], q[2] + at_[2])


def tube(b, p0, p1, r0, r1, sides, col, cap_top=False):
    """Tapered tube from p0 to p1, no bottom cap (it sits in the ground or inside another part)."""
    ax = [p1[i] - p0[i] for i in range(3)]
    L = math.sqrt(sum(v * v for v in ax)) or 1.0
    ax = [v / L for v in ax]
    up = (0, 0, 1) if abs(ax[1]) > 0.9 else (0, 1, 0)
    u = [up[1] * ax[2] - up[2] * ax[1], up[2] * ax[0] - up[0] * ax[2], up[0] * ax[1] - up[1] * ax[0]]
    lu = math.sqrt(sum(v * v for v in u)); u = [v / lu for v in u]
    w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]]
    def ring(c, r):
        return [tuple(c[k] + (u[k] * math.cos(TAU * j / sides) + w[k] * math.sin(TAU * j / sides)) * r for k in range(3)) for j in range(sides)]
    A, B = ring(p0, r0), ring(p1, r1)
    for j in range(sides):
        k = (j + 1) % sides
        b.face([A[j], B[j], B[k], A[k]], [col] * 4)
    if cap_top:
        for j in range(1, sides - 1):
            b.face([B[0], B[j], B[j + 1]], [col] * 3)


def blob(b, centre, scale_, base, tip, detail=0, r=(0, 0, 0), lumps=0.0, seed=0.0):
    """Rounded canopy puff: icosahedron (detail 1 = 80 tris, 0 = 20) or octahedron (detail -1 = 8),
    darker at the base and lighter at the top."""
    if detail < 0:
        V = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
        F = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    else:
        t = (1 + math.sqrt(5)) / 2
        V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
        V = [tuple(c / math.sqrt(1 + t * t) for c in v) for v in V]
        F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
             (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        if detail >= 1:
            cache = {}
            def mid(i, j):
                key = (min(i, j), max(i, j))
                if key not in cache:
                    m = tuple((V[i][k] + V[j][k]) / 2 for k in range(3))
                    l = math.sqrt(sum(c * c for c in m))
                    V.append(tuple(c / l for c in m)); cache[key] = len(V) - 1
                return cache[key]
            NF = []
            for a, c, d in F:
                ab, bc, ca = mid(a, c), mid(c, d), mid(d, a)
                NF += [(a, ab, ca), (ab, c, bc), (ca, bc, d), (ab, bc, ca)]
            F = NF
    P = []
    for v in V:
        k = 1.0
        if lumps:
            k += lumps * math.sin(v[0] * 5.3 + v[2] * 3.7 + seed) * math.cos(v[1] * 4.1 + seed * 1.7)
        P.append((v[0] * scale_[0] * k, v[1] * scale_[1] * k, v[2] * scale_[2] * k))
    ys = [p[1] for p in P]; lo, hi = min(ys), max(ys)
    cols = [mix(base, tip, (p[1] - lo) / ((hi - lo) or 1)) for p in P]
    W = [place(p, centre, r) for p in P]
    for a, c, d in F:
        b.face([W[a], W[c], W[d]], [cols[a], cols[c], cols[d]])


def along(start, direction_rot, length):
    d = rot((0, length, 0), *direction_rot)
    return tuple(start[i] + d[i] for i in range(3))


BARK = hex_rgb(0x6B4A2C)


def pine(b, lod):
    d = -1 if lod else 1
    s = 5 if lod else 6
    tube(b, (0, 0, 0), (0, 1.6, 0), 0.28, 0.16, s, BARK, True)
    tiers = [(2.0, 1.45, 0.85, 0x2F6B3C, 0x3F8A4A, 0.0), (3.0, 1.15, 0.8, 0x347A43, 0x46944F, 0.6),
             (3.9, 0.82, 0.75, 0x3B8A4A, 0x52A45A, 1.2), (4.6, 0.45, 0.5, 0x449652, 0x5CB062, 0.0)]
    for i, (y, rx, ry, c0, c1, ryaw) in enumerate(tiers):
        blob(b, (0, y, 0), (rx, ry, rx), hex_rgb(c0), hex_rgb(c1), d, (0, ryaw, 0), 0.05, i)


def oak(b, lod):
    d = -1 if lod else 1
    s = 5 if lod else 6
    bark = hex_rgb(0x6A4A2C)
    tube(b, (0, 0, 0), (0, 2.2, 0), 0.4, 0.24, s, bark, True)
    tube(b, (0.05, 1.75, 0.02), along((0.05, 1.75, 0.02), (0, 0, -0.75), 1.2), 0.17, 0.1, 4 if lod else 5, bark, True)
    tube(b, (-0.05, 1.8, -0.03), along((-0.05, 1.8, -0.03), (0.2, 0, 0.7), 1.1), 0.16, 0.1, 4 if lod else 5, bark, True)
    for i, (c, sc, c0, c1) in enumerate([
        ((0, 3.0, 0), (1.45, 1.45, 1.45), 0x4A9038, 0x66B44E),
        ((1.0, 2.55, 0.35), (1.05, 1.05, 1.05), 0x52A040, 0x6CBC52),
        ((-0.95, 2.6, -0.45), (1.1, 1.1, 1.1), 0x438A34, 0x5AA846),
        ((0.15, 3.9, -0.2), (0.95, 0.95, 0.95), 0x5AAC46, 0x78C45A),
        ((0.1, 2.7, 1.0), (0.8, 0.8, 0.8), 0x4C9A3C, 0x66B44E)]):
        blob(b, c, sc, hex_rgb(c0), hex_rgb(c1), d, (0, i * 0.9, 0), 0.06, i * 1.3)


def palm(b, lod):
    d = -1 if lod else 0
    s = 5 if lod else 6
    p = (0, 0, 0)
    for i in range(4):
        lean = (0, 0, -0.07 - i * 0.02)
        q = along(p, lean, 1.0)
        tube(b, p, q, 0.25 - i * 0.02, 0.2 - i * 0.02, s, hex_rgb(0x9A7B4F if i % 2 else 0xA88A5C), i == 3)
        p = q
    cx, cy = 0.24, 3.75
    NF = 5 if lod else 7
    for i in range(NF):
        a = (i / NF) * TAU + 0.3
        col = hex_rgb(0x3F9B4A if i % 2 else 0x2F8A44)
        if lod:
            lobes = [((1.2, 0.12, 0), (1.3, 0.09, 0.3), 0.12, col)]
        else:
            lobes = [((0.75, 0.15, 0), (0.85, 0.09, 0.26), 0.35, col),
                     ((1.87, 0.1, 0), (0.75, 0.08, 0.22), -0.45, hex_rgb(0x56B058))]
        for (lc, ls, rz, lc_col) in lobes:
            lp = rot(rot(lc, 0, 0, rz), 0, a, 0)
            blob(b, (lp[0] + cx, lp[1] + cy, lp[2]), ls, lc_col, hex_rgb(0x5CB85E), d, (0, a, rz))
        if not lod:
            kp = rot((1.33, 0.36, 0), 0, a, 0)
            blob(b, (kp[0] + cx, kp[1] + cy, kp[2]), (0.14, 0.1, 0.14), col, col, -1)
    if not lod:
        for (ox, oy, oz, c) in [(0.15, -0.15, 0.1, 0x6A4A26), (-0.1, -0.18, 0.14, 0x5A3B1E), (0, -0.17, -0.16, 0x6A4A26)]:
            blob(b, (cx + ox, cy + oy, oz), (0.17, 0.17, 0.17), hex_rgb(c), hex_rgb(c), -1)
    blob(b, (cx, cy + 0.05, 0), (0.3, 0.3, 0.3), hex_rgb(0x3A8A40), hex_rgb(0x3A8A40), -1 if lod else 0)


def bush(b, lod):
    d = -1 if lod else 1
    for i, (c, sc, c0, c1) in enumerate([
        ((0, 0.55, 0), (1.035, 0.72, 1.035), 0x447F32, 0x62A446),
        ((0.62, 0.42, 0.3), (0.65, 0.52, 0.65), 0x4F9038, 0x6CB04C),
        ((-0.55, 0.4, -0.3), (0.6, 0.6, 0.6), 0x3E7530, 0x5A9A42),
        ((0.05, 0.95, 0.15), (0.5, 0.5, 0.5), 0x4A8A36, 0x68AA4A)]):
        blob(b, c, sc, hex_rgb(c0), hex_rgb(c1), d, (0, i, 0), 0.06, i)


def gum(b, lod):
    d = -1 if lod else 1
    s = 5 if lod else 6
    pale = hex_rgb(0xDCD5C2); pale2 = hex_rgb(0xD2CAB6)
    tube(b, (0, 0, 0), along((0, 0, 0), (0, 0, 0.05), 4.6), 0.38, 0.2, s, pale, True)
    tube(b, (0.1, 4.3, 0), along((0.1, 4.3, 0), (0, 0, -0.55), 2.4), 0.2, 0.12, 4 if lod else 5, pale2, True)
    tube(b, (-0.1, 4.2, 0.1), along((-0.1, 4.2, 0.1), (0.3, 0, 0.6), 2.2), 0.16, 0.1, 4 if lod else 5, pale2, True)
    for i, (c, sc, c0, c1) in enumerate([
        ((1.4, 6.8, 0), (1.5, 0.775, 1.375), 0x5F8D70, 0x7CAB8A),
        ((-1.2, 6.7, 0.4), (1.56, 0.806, 1.43), 0x56836A, 0x74A283),
        ((0.1, 7.7, -0.3), (1.21, 0.682, 1.1), 0x679A7A, 0x84B592),
        ((0.55, 5.9, 0.55), (0.88, 0.496, 0.8), 0x5E8E70, 0x7AA886)]):
        blob(b, c, sc, hex_rgb(c0), hex_rgb(c1), d, (0, i * 0.7, 0), 0.07, i * 2.1)


def paperbark(b, lod):
    d = -1 if lod else 1
    s = 5 if lod else 6
    tube(b, (0, 0, 0), (0, 3.0, 0), 0.44, 0.3, s, hex_rgb(0xEBE3CF), True)
    tube(b, (0, 0.6, 0), (0, 1.2, 0), 0.455, 0.43, s, hex_rgb(0x7A6650))
    for i, (c, sc, c0, c1) in enumerate([
        ((0, 3.7, 0), (1.92, 1.312, 1.92), 0x386F45, 0x4E8F5A),
        ((1.0, 3.2, 0.5), (1.1, 1.1, 1.1), 0x437F4F, 0x5A9C66),
        ((-0.9, 3.3, -0.4), (1.0, 1.0, 1.0), 0x31683F, 0x4A8656)]):
        blob(b, c, sc, hex_rgb(c0), hex_rgb(c1), d, (0, i, 0), 0.06, i)


def mangrove(b, lod):
    d = -1 if lod else 1
    tube(b, (0, 0.6, 0), (0, 2.0, 0), 0.2, 0.14, 4 if lod else 5, hex_rgb(0x4D3B26), True)
    rootL = math.hypot(0.9, 1.3); rootT = math.atan2(0.9, 1.3)
    n = 5 if lod else 6
    for i in range(n):
        a = (i / n) * TAU + 0.2
        base = (math.cos(a) * 0.9, 0.0, -math.sin(a) * 0.9)
        top = rot(rot((0, rootL, 0), 0, 0, rootT), 0, a, 0)
        tip = (top[0] + base[0], top[1], top[2] + base[2])
        tube(b, base, tip, 0.05, 0.11, 3 if lod else 4, hex_rgb(0x56422B))
    blob(b, (0, 2.5, 0), (1.44, 0.96, 1.44), hex_rgb(0x2B6437), hex_rgb(0x3F8248), d, lumps=0.05)
    blob(b, (0.7, 2.2, 0.3), (0.8, 0.8, 0.8), hex_rgb(0x367540), hex_rgb(0x4A8E52), d, (0, 1, 0), 0.05, 2)


def willow(b, lod):
    d = -1 if lod else 1
    tube(b, (0, 0, 0), (0, 2.2, 0), 0.42, 0.25, 5 if lod else 6, hex_rgb(0x5E4A30), True)
    blob(b, (0, 3.4, 0), (2.28, 1.52, 2.28), hex_rgb(0x7AA246), hex_rgb(0x9CC45E), d, lumps=0.04)
    NW = 6 if lod else 8
    for i in range(NW):
        a = (i / NW) * TAU
        c0, c1 = (0x76A046, 0x8EB85A) if i % 2 else (0x8BB454, 0xA2C86A)
        blob(b, (math.cos(a) * 1.9, 2.5, math.sin(a) * 1.9), (0.42, 1.45, 0.42), hex_rgb(c0), hex_rgb(c1), -1, (0, -a, 0))


def norfolk(b, lod):
    tube(b, (0, 0, 0), (0, 18.4, 0), 0.35, 0.14, 5 if lod else 6, hex_rgb(0x5A4A38), True)
    for i in range(9):
        y = 4 + i * 1.5; r = 2.0 - i * 0.16
        c0, c1 = (0x2A5F39, 0x3C7D4C) if i % 2 else (0x25553A, 0x356F45)
        blob(b, (0, y, 0), (r, 0.42, r), hex_rgb(c0), hex_rgb(c1), -1 if (lod or i >= 3) else 0, (0, i * 0.7, 0))
    blob(b, (0, 18.0, 0), (0.4, 0.8, 0.4), hex_rgb(0x2F6A40), hex_rgb(0x40854F), -1)


def banksia(b, lod):
    d = -1 if lod else 1
    tube(b, (0, 0, 0), along((0, 0, 0), (0, 0, 0.06), 1.9), 0.26, 0.15, 5 if lod else 6, hex_rgb(0x6A5440), True)
    blob(b, (0.05, 2.45, 0), (1.3225, 0.9775, 1.265), hex_rgb(0x55784A), hex_rgb(0x6F9460), d, lumps=0.06)
    blob(b, (0.75, 2.15, 0.35), (0.7, 0.7, 0.7), hex_rgb(0x5C8250), hex_rgb(0x76A066), d, (0, 1, 0), 0.05, 1)
    for i in range(3 if lod else 5):
        a = i * 1.3 + 0.4
        rr = (math.sin(a) * 0.3, 0, -math.cos(a) * 0.3)
        c = (math.cos(a) * 0.75, 2.75 + (i % 2) * 0.25, math.sin(a) * 0.7)
        blob(b, c, (0.13, 0.34, 0.13), hex_rgb(0xE8A83A), hex_rgb(0xF0BC55), -1, rr)


def grasstree(b, lod):
    d = -1 if lod else 1
    tube(b, (0, 0, 0), (0, 1.3, 0), 0.34, 0.26, 5 if lod else 6, hex_rgb(0x2B2522), True)
    blob(b, (0, 1.45, 0), (1.0, 0.55, 1.0), hex_rgb(0x5E7A34), hex_rgb(0x86A24A), d, lumps=0.08)
    blob(b, (0, 1.75, 0), (0.6, 0.6, 0.6), hex_rgb(0x6E8A3C), hex_rgb(0x92AC56), d, (0, 0.8, 0), 0.06, 1)
    tube(b, (0, 1.8, 0), (0, 4.2, 0), 0.08, 0.05, 4, hex_rgb(0x6A5A3A))
    blob(b, (0, 4.0, 0), (0.1, 0.55, 0.1), hex_rgb(0xC8A050), hex_rgb(0xD8B466), -1)


KINDS = {"pine": pine, "oak": oak, "palm": palm, "bush": bush, "gum": gum, "paperbark": paperbark,
         "mangrove": mangrove, "willow": willow, "norfolk": norfolk, "banksia": banksia, "grasstree": grasstree}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    x = 0.0
    for lod in (False, True):
        for name, fn in KINDS.items():
            b = Builder()
            fn(b, lod)
            obj = b.to_object(("lod_" if lod else "") + name)
            x += 0
            x += 6.0
            tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
            print("PIECE", obj.name, "tris", tris)
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)


main()
