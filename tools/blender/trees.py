"""
Tree models for Octoventure, built in Blender: pine (rounded cedar), oak, palm, bush,
gum (eucalypt), paperbark, mangrove, willow, Norfolk Island pine, banksia and grass tree,
each in a near version and a cheaper far (LOD) version.

Each tree is ONE mesh object with one material and vertex colours (COLOR_0), so the game
merges it into a single vertex-coloured geometry and draws it instanced. Sizes and origins
(standing on y = 0) follow the earlier code-built trees in src/world/models.js.

Bark detail is painted directly into vertex colours (no textures/images), with species-
specific WA/Australian bark patterns on the near models and simple 2-tone trunks on LODs.

Usage:
  blender --background --python tools/blender/trees.py -- --out src/assets/models/trees.glb
"""
import argparse
import os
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


def hnoise(a, b):
    """Deterministic pseudo-noise in [0, 1] for organic bark patches."""
    x = math.sin(a * 12.9898 + b * 78.233) * 43758.5453
    return x - math.floor(x)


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
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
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
    """Simple tapered tube (single segment, flat or 2-tone tuple col)."""
    if isinstance(col, tuple) and len(col) == 2 and isinstance(col[0], tuple):
        c0, c1 = col
    else:
        c0 = c1 = col
    bark_tube(b, p0, p1, r0, r1, sides, 1, lambda t, j, s: mix(c0, c1, t), cap_top=cap_top)


def bark_tube(b, p0, p1, r0, r1, sides, segs, col_fn, cap_top=False, rad_fn=None):
    """Multi-ring tapered trunk with per-vertex bark colour and optional subtle relief."""
    ax = [p1[i] - p0[i] for i in range(3)]
    L = math.sqrt(sum(v * v for v in ax)) or 1.0
    ax = [v / L for v in ax]
    up = (0, 0, 1) if abs(ax[1]) > 0.9 else (0, 1, 0)
    u = [up[1] * ax[2] - up[2] * ax[1], up[2] * ax[0] - up[0] * ax[2], up[0] * ax[1] - up[1] * ax[0]]
    lu = math.sqrt(sum(v * v for v in u)); u = [v / lu for v in u]
    w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]]

    rings = []
    cols = []
    for i in range(segs + 1):
        t = i / segs
        c = tuple(p0[k] + (p1[k] - p0[k]) * t for k in range(3))
        r_base = r0 + (r1 - r0) * t
        ring = []
        rcols = []
        for j in range(sides):
            ang = TAU * j / sides
            rk = rad_fn(t, j, sides) if rad_fn else 1.0
            r = r_base * rk
            ring.append(tuple(c[k] + (u[k] * math.cos(ang) + w[k] * math.sin(ang)) * r for k in range(3)))
            rcols.append(col_fn(t, j, sides))
        rings.append(ring)
        cols.append(rcols)

    for i in range(segs):
        A, B = rings[i], rings[i + 1]
        CA, CB = cols[i], cols[i + 1]
        for j in range(sides):
            k = (j + 1) % sides
            b.face([A[j], B[j], B[k], A[k]], [CA[j], CB[j], CB[k], CA[k]])

    if cap_top:
        B = rings[-1]
        CB = cols[-1]
        for j in range(1, sides - 1):
            b.face([B[0], B[j], B[j + 1]], [CB[0], CB[j], CB[j + 1]])


def blob(b, centre, scale_, base, tip, detail=0, r=(0, 0, 0), lumps=0.0, seed=0.0):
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


# --- Species bark functions ---
def furrowed_bark(ridge_hex, furrow_hex, seed=0.0):
    c_r, c_f = hex_rgb(ridge_hex), hex_rgb(furrow_hex)
    def fn(t, j, s):
        # Vertical ridges & fissures with slight organic wobble
        groove = 1.0 if (j % 2 == 0) else 0.15
        n = hnoise(j * 1.7 + seed, round(t * 4) * 1.3 + seed)
        return mix(c_f, c_r, groove * (0.72 + 0.28 * n) * (0.85 + 0.15 * t))
    return fn


def pine(b, lod):
    d = -1 if lod else 1
    if lod:
        tube(b, (0, 0, 0), (0, 1.6, 0), 0.28, 0.16, 5, (hex_rgb(0x4E3420), hex_rgb(0x745034)), True)
    else:
        bark_tube(b, (0, 0, 0), (0, 1.6, 0), 0.28, 0.16, 8, 4, furrowed_bark(0x785336, 0x49301C, 1.0), True)
    tiers = [(2.0, 1.45, 0.85, 0x2F6B3C, 0x3F8A4A, 0.0), (3.0, 1.15, 0.8, 0x347A43, 0x46944F, 0.6),
             (3.9, 0.82, 0.75, 0x3B8A4A, 0x52A45A, 1.2), (4.6, 0.45, 0.5, 0x449652, 0x5CB062, 0.0)]
    for i, (y, rx, ry, c0, c1, ryaw) in enumerate(tiers):
        blob(b, (0, y, 0), (rx, ry, rx), hex_rgb(c0), hex_rgb(c1), d, (0, ryaw, 0), 0.05, i)


def oak(b, lod):
    d = -1 if lod else 1
    if lod:
        tube(b, (0, 0, 0), (0, 2.2, 0), 0.4, 0.24, 5, (hex_rgb(0x4B3725), hex_rgb(0x6E5238)), True)
        tube(b, (0.05, 1.75, 0.02), along((0.05, 1.75, 0.02), (0, 0, -0.75), 1.2), 0.17, 0.1, 4, hex_rgb(0x6A4E34), True)
        tube(b, (-0.05, 1.8, -0.03), along((-0.05, 1.8, -0.03), (0.2, 0, 0.7), 1.1), 0.16, 0.1, 4, hex_rgb(0x6A4E34), True)
    else:
        oak_fn = furrowed_bark(0x6F543B, 0x433122, 2.5)
        bark_tube(b, (0, 0, 0), (0, 2.2, 0), 0.4, 0.24, 8, 5, oak_fn, True,
                  rad_fn=lambda t, j, s: 1.0 + (0.09 if t < 0.05 else 0.0) + (0.025 if j % 2 == 0 else -0.025))
        bark_tube(b, (0.05, 1.75, 0.02), along((0.05, 1.75, 0.02), (0, 0, -0.75), 1.2), 0.17, 0.1, 6, 2, oak_fn, True)
        bark_tube(b, (-0.05, 1.8, -0.03), along((-0.05, 1.8, -0.03), (0.2, 0, 0.7), 1.1), 0.16, 0.1, 6, 2, oak_fn, True)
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
    q0 = p
    c_tan, c_pale, c_scar = hex_rgb(0x9E8259), hex_rgb(0xB49A70), hex_rgb(0x6B5438)
    for i in range(4):
        lean = (0, 0, -0.07 - i * 0.02)
        q = along(p, lean, 1.0)
        # Overlap neighbouring trunk segments so the leaf-scar joints never show a gap.
        if i > 0:
            back = along((0, 0, 0), (0, 0, -0.07 - (i - 1) * 0.02), 0.22)
            p = (p[0] - back[0], p[1] - back[1], p[2] - back[2])
        if lod:
            tube(b, p, q, 0.25 - i * 0.02, 0.2 - i * 0.02, s, hex_rgb(0x92744A if i % 2 else 0xAC9064), i == 3)
        else:
            # Ring leaf-scars: 2 rings per segment -> dark scar band at ring boundary, pale tan internode
            def palm_col(t, j, ss, seg_i=i):
                if t < 0.15 or t > 0.85:
                    return mix(c_scar, c_tan, 0.25 * hnoise(j, seg_i))
                return mix(c_tan, c_pale, 0.55 + 0.3 * hnoise(j + seg_i, t * 3))
            def palm_rad(t, j, ss):
                return 0.94 if (t < 0.12 or t > 0.88) else 1.03
            bark_tube(b, p, q, 0.25 - i * 0.02, 0.2 - i * 0.02, s, 2, palm_col, i == 3, rad_fn=palm_rad)
        if i > 0:
            # leaf-scar collar across the joint, wider than the trunk, so the segments read as one trunk
            jr = 0.25 - (i - 1) * 0.02
            blob(b, q0, (jr * 1.02, 0.09, jr * 1.02), c_scar, c_tan, -1)
        q0 = q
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
            # Frond midrib: runs from inside the crown through the inner lobe and the bend knot
            # out into the drooping outer lobe, so no part of the frond floats free.
            rib = hex_rgb(0x3A8F45)
            outer = rot((1.87, 0.1, 0.0), 0, 0, -0.45)   # centre of the drooping outer lobe
            pts = [(0.0, 0.02, 0.0), (0.75, 0.15, 0.0), (1.33, 0.36, 0.0), outer]
            wp = []
            for k, lp0 in enumerate(pts):
                lp = rot(lp0, 0, a, 0)
                wp.append((lp[0] + cx, lp[1] + cy, lp[2]))
            for k in range(3):
                r0 = (0.075, 0.05, 0.04)[k]
                r1 = (0.05, 0.04, 0.025)[k]
                tube(b, wp[k], wp[k + 1], r0, r1, 4, rib)
        else:
            # Far palms: one lobe per frond; a short midrib ties it into the crown.
            rib = hex_rgb(0x3A8F45)
            l0 = rot((0.0, 0.02, 0.0), 0, a, 0)
            l1 = rot(rot((1.2, 0.12, 0.0), 0, 0, 0.12), 0, a, 0)
            tube(b, (l0[0] + cx, l0[1] + cy, l0[2]), (l1[0] + cx, l1[1] + cy, l1[2]), 0.07, 0.035, 4, rib)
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
    """WA ghost / salmon gum: dark rough stocking at base, smooth pale cream trunk with grey/tan peeling streaks."""
    d = -1 if lod else 1
    c_stock = hex_rgb(0x5E5246)
    c_cream = hex_rgb(0xE6DFD0)
    c_grey  = hex_rgb(0x9C988E)
    c_tan   = hex_rgb(0xC69D74)
    # The trunk leans toward -X, so its top sits about 0.23 off the origin. The old branch
    # bases were placed as if the trunk were upright ((0.1, 4.3, 0) and (-0.1, 4.2, 0.1)),
    # which left the +X branch starting outside the trunk. Start both branches on the
    # leaned centreline, low enough that every base-ring vertex is buried in the trunk,
    # and keep the original tips so the branches still reach the canopy.
    trunk_top = along((0, 0, 0), (0, 0, 0.05), 4.6)

    def on_trunk(y):
        t = y / trunk_top[1]
        return (trunk_top[0] * t, y, trunk_top[2] * t)

    b1_base = on_trunk(4.05)
    b2_base = on_trunk(3.95)
    b1_tip = along((0.1, 4.3, 0), (0, 0, -0.55), 2.9 if lod else 2.4)
    b2_tip = along((-0.1, 4.2, 0.1), (0.3, 0, 0.6), 2.7 if lod else 2.2)
    if lod:
        tube(b, (0, 0, 0), along((0, 0, 0), (0, 0, 0.05), 4.6), 0.38, 0.2, 5, (c_stock, c_cream), True)
        # Far gum: branches reach well into the canopy clumps (the octahedron clumps sit higher than the round near ones).
        tube(b, b1_base, b1_tip, 0.2, 0.1, 4, c_cream, True)
        tube(b, b2_base, b2_tip, 0.16, 0.09, 4, c_cream, True)
    else:
        def gum_col(t, j, s):
            if t < 0.18:
                # Rough dark stocking at base with slight vertical ragged edge
                return mix(c_stock, hex_rgb(0x746657), hnoise(j * 2.1, t * 7.0))
            if t < 0.26:
                return mix(c_stock, c_cream, (t - 0.18) / 0.08)
            # Peeling grey and warm salmon-tan vertical patches on pale cream trunk
            streak = hnoise(j * 1.35, math.floor(t * 3.5))
            if streak > 0.72:
                return mix(c_cream, c_tan, 0.78)
            if streak < 0.28:
                return mix(c_cream, c_grey, 0.72)
            return mix(c_cream, hex_rgb(0xD8D0BE), streak)

        def gum_branch(t, j, s):
            n = hnoise(j * 1.9, round(t * 2))
            return mix(c_cream, c_tan if n > 0.65 else c_grey, 0.35 if (n > 0.65 or n < 0.25) else 0.0)

        bark_tube(b, (0, 0, 0), along((0, 0, 0), (0, 0, 0.05), 4.6), 0.38, 0.2, 8, 7, gum_col, True,
                  rad_fn=lambda t, j, s: 1.08 if t < 0.05 else 1.0)
        bark_tube(b, b1_base, b1_tip, 0.2, 0.12, 5, 2, gum_branch, True)
        bark_tube(b, b2_base, b2_tip, 0.16, 0.1, 5, 2, gum_branch, True)
    for i, (c, sc, c0, c1) in enumerate([
        ((1.4, 6.8, 0), (1.5, 0.775, 1.375), 0x5F8D70, 0x7CAB8A),
        ((-1.2, 6.7, 0.4), (1.56, 0.806, 1.43), 0x56836A, 0x74A283),
        ((0.1, 7.7 - (0.3 if lod else 0.0), -0.3), (1.21, 0.682, 1.1), 0x679A7A, 0x84B592),
        ((0.55, 5.9, 0.55), (0.88, 0.496, 0.8), 0x5E8E70, 0x7AA886)]):
        blob(b, c, sc, hex_rgb(c0), hex_rgb(c1), d, (0, i * 0.7, 0), 0.07, i * 2.1)


def paperbark(b, lod):
    """WA Melaleuca: cream trunk with layered papery bands and soft peeling edges."""
    d = -1 if lod else 1
    c_cream = hex_rgb(0xEFE8D6)
    c_buff  = hex_rgb(0xD7C8AC)
    c_peel  = hex_rgb(0x9E886B)
    c_dark  = hex_rgb(0x746049)
    if lod:
        tube(b, (0, 0, 0), (0, 3.0, 0), 0.44, 0.3, 5, (c_buff, c_cream), True)
    else:
        def pb_col(t, j, s):
            # Layered horizontal papery sheets with soft peeling dark crevices
            band = (t * 6.0 + 0.18 * math.sin(j * 1.4)) % 1.0
            if band < 0.22:
                return mix(c_dark, c_peel, hnoise(j, round(t * 7)))
            if band < 0.55:
                return mix(c_buff, c_cream, 0.45)
            return mix(c_cream, c_buff, 0.2 * hnoise(j * 2, t * 5))
        def pb_rad(t, j, s):
            band = (t * 6.0 + 0.18 * math.sin(j * 1.4)) % 1.0
            return 1.045 if band > 0.55 else 0.985
        bark_tube(b, (0, 0, 0), (0, 3.0, 0), 0.44, 0.3, 8, 7, pb_col, True, rad_fn=pb_rad)
    for i, (c, sc, c0, c1) in enumerate([
        ((0, 3.7, 0), (1.92, 1.312, 1.92), 0x386F45, 0x4E8F5A),
        ((1.0, 3.2, 0.5), (1.1, 1.1, 1.1), 0x437F4F, 0x5A9C66),
        ((-0.9, 3.3, -0.4), (1.0, 1.0, 1.0), 0x31683F, 0x4A8656)]):
        blob(b, c, sc, hex_rgb(c0), hex_rgb(c1), d, (0, i, 0), 0.06, i)


def mangrove(b, lod):
    """Coastal mangrove: grey-brown weathered trunk with darker mud-stained prop roots."""
    d = -1 if lod else 1
    c_tr1, c_tr2 = hex_rgb(0x6D6357), hex_rgb(0x554B3F)
    c_rt0, c_rt1 = hex_rgb(0x36291D), hex_rgb(0x524233)
    if lod:
        tube(b, (0, 0.6, 0), (0, 2.0, 0), 0.2, 0.14, 4, (c_tr2, c_tr1), True)
    else:
        bark_tube(b, (0, 0.6, 0), (0, 2.0, 0), 0.2, 0.14, 6, 4,
                  lambda t, j, s: mix(c_tr2, c_tr1, 0.35 + 0.65 * hnoise(j * 1.6, round(t * 4))), True)
    rootL = math.hypot(0.9, 1.3); rootT = math.atan2(0.9, 1.3)
    n = 5 if lod else 6
    for i in range(n):
        a = (i / n) * TAU + 0.2
        base = (math.cos(a) * 0.9, 0.0, -math.sin(a) * 0.9)
        top = rot(rot((0, rootL, 0), 0, 0, rootT), 0, a, 0)
        tip = (top[0] + base[0], top[1], top[2] + base[2])
        if lod:
            tube(b, base, tip, 0.05, 0.11, 3, (c_rt0, c_rt1))
        else:
            bark_tube(b, base, tip, 0.05, 0.11, 4, 2, lambda t, j, s: mix(c_rt0, c_rt1, t))
    blob(b, (0, 2.5, 0), (1.44, 0.96, 1.44), hex_rgb(0x2B6437), hex_rgb(0x3F8248), d, lumps=0.05)
    blob(b, (0.7, 2.2, 0.3), (0.8, 0.8, 0.8), hex_rgb(0x367540), hex_rgb(0x4A8E52), d, (0, 1, 0), 0.05, 2)


def willow(b, lod):
    d = -1 if lod else 1
    if lod:
        tube(b, (0, 0, 0), (0, 2.2, 0), 0.42, 0.25, 5, (hex_rgb(0x413322), hex_rgb(0x635036)), True)
    else:
        bark_tube(b, (0, 0, 0), (0, 2.2, 0), 0.42, 0.25, 8, 5, furrowed_bark(0x655238, 0x3D3020, 4.1), True,
                  rad_fn=lambda t, j, s: 1.0 + (0.08 if t < 0.05 else 0.0) + (0.025 if j % 2 == 0 else -0.025))
    blob(b, (0, 3.4, 0), (2.28, 1.52, 2.28), hex_rgb(0x7AA246), hex_rgb(0x9CC45E), d, lumps=0.04)
    NW = 6 if lod else 8
    # Far willow curtains are octahedra, whose flat faces sit inside the round near shape: tuck them in so they meet the crown.
    wr = 1.72 if lod else 1.9
    for i in range(NW):
        a = (i / NW) * TAU
        c0, c1 = (0x76A046, 0x8EB85A) if i % 2 else (0x8BB454, 0xA2C86A)
        blob(b, (math.cos(a) * wr, 2.5, math.sin(a) * wr), (0.42, 1.45, 0.42), hex_rgb(c0), hex_rgb(c1), -1, (0, -a, 0))


def norfolk(b, lod):
    """Norfolk Island pine: grey-brown trunk with horizontal branch-whorl marks."""
    c_mid, c_whorl, c_hi = hex_rgb(0x62584E), hex_rgb(0x3F3831), hex_rgb(0x766C60)
    if lod:
        tube(b, (0, 0, 0), (0, 18.4, 0), 0.35, 0.14, 5, (c_whorl, c_mid), True)
    else:
        def nf_col(t, j, s):
            # Whorl marks every ~1.5m along the 18.4m trunk
            ring_i = round(t * 9)
            return mix(c_whorl, c_mid, 0.25) if (ring_i % 2 == 1) else mix(c_mid, c_hi, 0.35 + 0.35 * hnoise(j, ring_i))
        bark_tube(b, (0, 0, 0), (0, 18.4, 0), 0.35, 0.14, 6, 9, nf_col, True)
    for i in range(9):
        y = 4 + i * 1.5; r = 2.0 - i * 0.16
        c0, c1 = (0x2A5F39, 0x3C7D4C) if i % 2 else (0x25553A, 0x356F45)
        blob(b, (0, y, 0), (r, 0.42, r), hex_rgb(c0), hex_rgb(c1), -1 if (lod or i >= 3) else 0, (0, i * 0.7, 0))
    blob(b, (0, 18.0, 0), (0.4, 0.8, 0.4), hex_rgb(0x2F6A40), hex_rgb(0x40854F), -1)


def banksia(b, lod):
    """WA banksia: rough, dark grey-brown tessellated (blocky) bark."""
    d = -1 if lod else 1
    c_dark, c_mid, c_grey = hex_rgb(0x372F29), hex_rgb(0x52453A), hex_rgb(0x665D54)
    if lod:
        tube(b, (0, 0, 0), along((0, 0, 0), (0, 0, 0.06), 1.9), 0.26, 0.15, 5, (c_dark, c_mid), True)
    else:
        def bk_col(t, j, s):
            # Tessellated blocky bark: alternating grey-brown plates & dark charcoal fissures
            ri = round(t * 5)
            chk = (ri + j) % 2
            n = hnoise(j * 2.3, ri * 3.1)
            if chk == 0:
                return mix(c_mid, c_grey, 0.35 + 0.45 * n)
            return mix(c_dark, c_mid, 0.3 * n)
        bark_tube(b, (0, 0, 0), along((0, 0, 0), (0, 0, 0.06), 1.9), 0.26, 0.15, 8, 5, bk_col, True,
                  rad_fn=lambda t, j, s: 1.03 if ((round(t * 5) + j) % 2 == 0) else 0.97)
    blob(b, (0.05, 2.45, 0), (1.3225, 0.9775, 1.265), hex_rgb(0x55784A), hex_rgb(0x6F9460), d, lumps=0.06)
    blob(b, (0.75, 2.15, 0.35), (0.7, 0.7, 0.7), hex_rgb(0x5C8250), hex_rgb(0x76A066), d, (0, 1, 0), 0.05, 1)
    for i in range(3 if lod else 5):
        a = i * 1.3 + 0.4
        rr = (math.sin(a) * 0.3, 0, -math.cos(a) * 0.3)
        c = (math.cos(a) * 0.75, 2.75 + (i % 2) * 0.25, math.sin(a) * 0.7)
        blob(b, c, (0.13, 0.34, 0.13), hex_rgb(0xE8A83A), hex_rgb(0xF0BC55), -1, rr)


def grasstree(b, lod):
    """WA Balga grass tree: black fire-scorched fibrous trunk with diamond leaf-base texture."""
    d = -1 if lod else 1
    c_char, c_soot, c_base, c_skirt = hex_rgb(0x161413), hex_rgb(0x282320), hex_rgb(0x47382A), hex_rgb(0x5E4A34)
    if lod:
        tube(b, (0, 0, 0), (0, 1.3, 0), 0.34, 0.26, 5, (c_char, c_base), True)
    else:
        def gt_col(t, j, s):
            if t > 0.85:
                return mix(c_base, c_skirt, hnoise(j, 9.0))
            # Spiral diamond leaf-base fibrous texture on scorched black trunk
            ri = round(t * 6)
            pat = (ri + j) % 2
            n = hnoise(j * 3.1, ri * 2.7)
            if pat == 0:
                return mix(c_char, c_soot, 0.4 + 0.4 * n)
            return mix(c_soot, c_base, 0.25 + 0.55 * n)
        bark_tube(b, (0, 0, 0), (0, 1.3, 0), 0.34, 0.26, 8, 6, gt_col, True,
                  rad_fn=lambda t, j, s: 1.04 if ((round(t * 6) + j) % 2 == 1) else 0.97)
    blob(b, (0, 1.45, 0), (1.0, 0.55, 1.0), hex_rgb(0x5E7A34), hex_rgb(0x86A24A), d, lumps=0.08)
    blob(b, (0, 1.75, 0), (0.6, 0.6, 0.6), hex_rgb(0x6E8A3C), hex_rgb(0x92AC56), d, (0, 0.8, 0), 0.06, 1)


KINDS = {"pine": pine, "oak": oak, "palm": palm, "bush": bush, "gum": gum, "paperbark": paperbark,
         "mangrove": mangrove, "willow": willow, "norfolk": norfolk, "banksia": banksia, "grasstree": grasstree}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for lod in (False, True):
        for name, fn in KINDS.items():
            if name == "norfolk":
                continue  # the Norfolk Island pines come from norfolk_pine.py (three variants)
            b = Builder()
            fn(b, lod)
            obj = b.to_object(("lod_" if lod else "") + name)
            tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
            print("PIECE", obj.name, "tris", tris)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from norfolk_pine import build_pines
    for name, tris in build_pines():
        print("PIECE", name, "tris", tris)
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)


main()
