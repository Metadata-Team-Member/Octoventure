"""
Norfolk Island pine (Araucaria heterophylla) beach trees for Octoventure, built in Blender.

Builds the Norfolk Island pine pieces of src/assets/models/trees.glb as three variants
(norfolk / norfolk_b / norfolk_c and their far versions lod_norfolk / lod_norfolk_b /
lod_norfolk_c). tools/blender/trees.py calls build_pines() so one rebuild writes them all.

Each pine is ONE mesh with one material and vertex colours (COLOR_0), like the other trees,
so the game merges it into a single vertex-coloured geometry and draws it instanced.

Shape (after the reference photo):
  - one straight, slender, dark grey-brown trunk running to the tip, with faint whorl rings
  - branches in evenly spaced horizontal whorls (tiers), 5-7 branches per whorl
  - branches nearly horizontal, sagging a little mid-way on the lower tiers, tips curving up
  - foliage as overlapping soft clumps ("bottlebrush" sprays) along each branch,
    mostly upturned with a few hanging down, mid/deep green with lighter yellow-green new tips
  - narrow conical-to-columnar outline, short tiers at the top forming a sharp spire,
    longest tiers low down, bare trunk at the very bottom
  - open sky gaps between the tiers (the tiers are thin, not solid discs)

Usage (from the repository root):
  blender --background --python tools/blender/trees.py -- --out src/assets/models/trees.glb

Running this file on its own writes just the six pine pieces:
  blender --background --python tools/blender/norfolk_pine.py -- --out pines.glb
"""
import argparse
import math
import os
import sys

import bpy
import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
# Same vertex-colour mesh builder and colour helpers as tools/blender/trees.py.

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


TAU = math.pi * 2

BARK = hex_rgb(0x5B5148)
BARK_DARK = hex_rgb(0x3B342E)
BARK_HI = hex_rgb(0x746A5E)
BRANCH = hex_rgb(0x4A423A)
GREEN_DEEP = hex_rgb(0x1F4A2E)
GREEN_MID = hex_rgb(0x2E6638)
GREEN_LIT = hex_rgb(0x3F7C42)
TIP_LIGHT = hex_rgb(0x86A84A)
TIP_NEW = hex_rgb(0xA3BE55)


def rnd(a, b=0.0, c=0.0):
    return hnoise(a * 1.37 + c * 0.71, b * 2.11 + c * 0.37)


def add(p, q, s=1.0):
    return (p[0] + q[0] * s, p[1] + q[1] * s, p[2] + q[2] * s)


def norm(v):
    l = math.sqrt(sum(x * x for x in v)) or 1.0
    return (v[0] / l, v[1] / l, v[2] / l)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def bez(p0, p1, p2, t):
    u = 1 - t
    return tuple(u * u * p0[k] + 2 * u * t * p1[k] + t * t * p2[k] for k in range(3))


def bez_dir(p0, p1, p2, t):
    u = 1 - t
    return norm(tuple(2 * u * (p1[k] - p0[k]) + 2 * t * (p2[k] - p1[k]) for k in range(3)))


def tube(b, pts, radii, sides, cols, cap=True):
    """Tube through a polyline (Three.js coords)."""
    rings = []
    for i, p in enumerate(pts):
        if i == 0:
            d = norm(tuple(pts[1][k] - pts[0][k] for k in range(3)))
        elif i == len(pts) - 1:
            d = norm(tuple(pts[-1][k] - pts[-2][k] for k in range(3)))
        else:
            d = norm(tuple(pts[i + 1][k] - pts[i - 1][k] for k in range(3)))
        ref = (0, 0, 1) if abs(d[1]) > 0.9 else (0, 1, 0)
        u = norm(cross(ref, d))
        w = norm(cross(d, u))
        ring = []
        for j in range(sides):
            a = TAU * j / sides
            ring.append(add(add(p, u, math.cos(a) * radii[i]), w, math.sin(a) * radii[i]))
        rings.append(ring)
    for i in range(len(pts) - 1):
        for j in range(sides):
            k = (j + 1) % sides
            c0, c1 = cols[i], cols[i + 1]
            b.face([rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]], [c0, c1, c1, c0])
    if cap:
        top = rings[-1]
        for j in range(1, sides - 1):
            b.face([top[0], top[j], top[j + 1]], [cols[-1]] * 3)


def card(b, pts, cols, double=True):
    b.face(pts, cols)


def trunk(b, H, lod, rings_y):
    sides = 5 if lod else 7
    segs = 10 if lod else 22
    pts, radii, cols = [], [], []
    r0, r1 = 0.30, 0.035
    # The placement audit treats every vertex in the bottom 6% of a tree as a ground-contact point,
    # so the trunk goes straight from its base ring to a ring above that band (no ring in between).
    ts = [0.0] + [i / segs for i in range(segs + 1) if i / segs >= 0.075]
    for i, t in enumerate(ts):
        y = H * t
        pts.append((0, y, 0))
        radii.append(r0 + (r1 - r0) * (t ** 0.85) + (0.05 * (1 - t * 8) if t < 0.125 else 0))
        # faint darker rings where each branch whorl grows out of the trunk
        near = min((abs(y - ry) for ry in rings_y), default=9)
        base = mix(BARK, BARK_HI, 0.25 + 0.3 * hnoise(i, 3.0))
        cols.append(mix(base, BARK_DARK, 0.7) if (near < H / segs * 0.5 and not lod) else base)
    tube(b, pts, radii, sides, cols, cap=True)


def tuft(b, base, d, side, size, col_base, col_tip, lod, seed):
    """A small upturned bottlebrush spray: two crossed upright triangles (near) or one (far).
    Single-sided cards: the game draws the pines with a double-sided material, and the
    exported material is marked double-sided too."""
    axis = norm((d[0] * 0.5, 1.0, d[2] * 0.5))
    h = size
    w = size * 0.27
    planes = [side] if lod else [side, norm(cross(axis, side))]
    for across in planes:
        tip = add(base, axis, h)
        left = add(add(base, across, w), axis, h * 0.12)
        right = add(add(base, across, -w), axis, h * 0.12)
        card(b, [left, tip, right], [col_base, col_tip, col_base])


def plume(b, base, direction, across, length, width, col_base, col_tip):
    """Soft narrow clump made of two triangles: tapers at the base and rounds toward the tip."""
    direction = norm(direction)
    left = add(add(base, direction, length * 0.52), across, width)
    right = add(add(base, direction, length * 0.40), across, -width * 0.85)
    tip = add(add(base, direction, length), across, width * 0.12)
    mid = mix(col_base, col_tip, 0.5)
    card(b, [base, left, right], [col_base, mid, mid])
    card(b, [left, tip, right], [mid, col_tip, mid])


def branch(b, y0, ang, length, droop, rise, lod, tier_t, seed, thick):
    dx, dz = math.cos(ang), math.sin(ang)
    p0 = (dx * 0.12, y0, dz * 0.12)
    p2 = (dx * length, y0 - droop + rise, dz * length)
    p1 = (dx * length * 0.55, y0 - droop * 1.6, dz * length * 0.55)
    side = (-dz, 0, dx)
    top_scale = 0.38 + 0.62 * min(1.0, (1 - tier_t) / 0.32)
    if not lod:
        n = 2 if length > 0.9 else 1
        pts = [bez(p0, p1, p2, i / n) for i in range(n + 1)]
        radii = [thick * (1 - 0.75 * i / n) for i in range(n + 1)]
        tube(b, pts, radii, 3, [BRANCH] * (n + 1), cap=False)

    # Overlapping clumps along the whole branch, leaving only small sky gaps within the tier.
    if length > 1.2:
        count = 3 if lod else (7 if length > 1.9 else 6)
    elif length >= 0.55:
        count = 2 if lod else 4
    else:
        count = 2 if lod else 3
    start = 0.08 if length > 0.8 else 0.02
    for k in range(count):
        f = k / max(1, count - 1)
        t = start + (1.0 - start) * f * 0.86
        p = bez(p0, p1, p2, t)
        d = bez_dir(p0, p1, p2, t)
        size = (0.50 + 0.16 * t) * (1.35 if lod else 1.0) * (0.85 + 0.15 * (1 - tier_t))
        size *= (0.65 + 0.35 * top_scale) * (0.92 + 0.16 * rnd(seed, k, 1))
        size = min(size, max(0.20, length * 0.85))
        shade = rnd(seed, k, 2)
        cb = mix(GREEN_DEEP, GREEN_MID, 0.3 + 0.5 * shade)
        ct = mix(GREEN_LIT, TIP_LIGHT, 0.30 + 0.45 * t) if t > 0.6 else mix(GREEN_MID, GREEN_LIT, 0.5 + 0.4 * shade)
        sgn = 1 if (k + int(seed)) % 2 == 0 else -1
        up = norm((d[0] * 1.05 + side[0] * 0.28 * sgn, 0.72, d[2] * 1.05 + side[2] * 0.28 * sgn))
        base = add(p, side, 0.0)
        base = (base[0], base[1] - 0.07, base[2])
        # first clump is mostly upright, readable from the side
        upright = norm(cross(up, side))
        first = side if (lod or k % 3 != 1) else norm(add(side, upright, 0.85 * sgn))
        plume(b, base, up, first, size, size * 0.34, cb, ct)
        if not lod:
            # second clump spreads sideways, so the tier also looks full from above and below
            flat = norm((d[0] * 1.0 + side[0] * 0.65 * sgn, 0.30, d[2] * 1.0 + side[2] * 0.65 * sgn))
            across = norm(cross((0, 1, 0), flat))
            across = norm((across[0], across[1] + 0.55 * sgn, across[2]))
            if k % 2 == 0 or length <= 1.2:
                plume(b, base, flat, across, size * 1.0, size * 0.36, mix(cb, GREEN_DEEP, 0.2), mix(cb, ct, 0.8))
            else:
                # a lighter sideways spray between the fuller clumps
                tip2 = add(base, flat, size * 1.05)
                l2 = add(add(base, flat, size * 0.30), across, size * 0.40)
                r2 = add(add(base, flat, size * 0.30), across, -size * 0.40)
                card(b, [l2, tip2, r2], [cb, mix(cb, ct, 0.8), cb])
            if k % 2 == 1 and length > 1.2 and tier_t < 0.8:
                hang = norm((d[0] * 1.0 - side[0] * 0.25 * sgn, -0.38, d[2] * 1.0 - side[2] * 0.25 * sgn))
                hb = (p[0], p[1] + 0.03, p[2])
                ha = side if k % 4 == 1 else norm(add(side, (0, 1, 0), 0.7))
                plume(b, hb, hang, ha, size * 0.68, size * 0.25, GREEN_DEEP, mix(GREEN_MID, GREEN_LIT, 0.45))
    # upturned tip spray, lighter new growth
    d = bez_dir(p0, p1, p2, 1.0)
    tipc = mix(TIP_LIGHT, TIP_NEW, rnd(seed, 7))
    ts = (0.60 if lod else 0.52) * (0.55 + 0.45 * top_scale)
    ts = min(ts, max(0.22, length * 0.9))
    tb = bez(p0, p1, p2, 0.86)
    axis = norm((d[0] * 0.85, 0.78, d[2] * 0.85))
    plume(b, tb, axis, side, ts, ts * 0.30, mix(GREEN_MID, GREEN_LIT, 0.6), tipc)
    if not lod:
        plume(b, tb, axis, norm(cross(axis, side)), ts, ts * 0.28, mix(GREEN_MID, GREEN_LIT, 0.6), tipc)


VARIANTS = {
    # name: height, tiers, branches per whorl, lowest tier, longest branch, phase, asym
    "norfolk":   dict(H=18.8, tiers=17, per=6, y0=3.3, L=2.55, phase=0.0, asym=0.10),
    "norfolk_b": dict(H=17.2, tiers=15, per=6, y0=2.9, L=2.75, phase=0.5, asym=0.16),
    "norfolk_c": dict(H=19.6, tiers=18, per=6, y0=3.8, L=2.35, phase=0.25, asym=0.08),
}


def norfolk_pine(b, variant, lod):
    v = VARIANTS[variant]
    H, T = v["H"], v["tiers"]
    top = H - 0.55                      # the spire above the last tier
    ys = [v["y0"] + (top - 0.35 - v["y0"]) * (i / (T - 1)) for i in range(T)]
    trunk(b, H, lod, ys)
    for i, y in enumerate(ys):
        t = i / (T - 1)                  # 0 bottom .. 1 top
        # longest tiers low down, tapering to short tiers near the spire; slight waviness
        L = v["L"] * ((1 - t) ** 0.78) * (0.92 + 0.08 * math.sin(i * 2.3)) + 0.22
        if i == 0:
            L *= 0.9                     # lowest tier a little shorter / sparser
        per = v["per"] if t < 0.75 else max(4, v["per"] - 1)
        if lod:
            per = max(4, per - 1)
        base_ang = v["phase"] * TAU + i * (TAU / per) * 0.5 + 0.13 * i
        for j in range(per):
            ang = base_ang + TAU * j / per + (rnd(i, j, 3) - 0.5) * 0.18
            lj = L * (1 + (rnd(i, j, 4) - 0.5) * 2 * v["asym"])
            if t > 0.78:
                lj *= 1.0 - 0.38 * ((t - 0.78) / 0.22)
            # lower branches sag a little then lift; upper branches angle upward
            droop = 0.22 * (1 - t) * lj / v["L"]
            rise = 0.18 + 0.55 * t * (lj / v["L"]) + 0.12 * (1 - t)
            if i == 0:
                droop += 0.12
            branch(b, y, ang, lj, droop, rise, lod, t, i * 10 + j, 0.045 * (1 - 0.5 * t) + 0.012)
        # short upright shoots around the trunk inside the whorl fill the centre
        if not lod and t < 0.9:
            for j in range(2):
                a = base_ang + TAU * (j + 0.5) / 3
                p = (math.cos(a) * 0.2, y + 0.02, math.sin(a) * 0.2)
                tuft(b, p, (math.cos(a), 0.3, math.sin(a)), (-math.sin(a), 0, math.cos(a)), 0.34, GREEN_DEEP, GREEN_MID, lod, i + j)
    # slim spire: small, steep shoots close to the trunk, ending in one narrow upright tip
    for q, (yy, ll) in enumerate(((top - 0.25, 0.20), (top + 0.10, 0.12))):
        per = 4 if not lod else 3
        for j in range(per):
            a = v["phase"] * TAU + TAU * j / per + q * 0.6
            dx, dz = math.cos(a), math.sin(a)
            p0 = (dx * 0.03, yy, dz * 0.03)
            direction = (dx * ll, 0.42, dz * ll)
            plume(b, p0, direction, (-dz, 0, dx), 0.44 - q * 0.05, 0.085 - q * 0.015,
                  GREEN_MID, mix(TIP_LIGHT, TIP_NEW, 0.35))
            if not lod:
                plume(b, p0, direction, (dx, 0, dz), 0.42 - q * 0.05, 0.07,
                      GREEN_DEEP, TIP_LIGHT)
    plume(b, (0, H - 0.48, 0), (0, 1, 0), (1, 0, 0), 0.48, 0.065, GREEN_MID, TIP_NEW)
    plume(b, (0, H - 0.48, 0), (0, 1, 0), (0, 0, 1), 0.48, 0.065, GREEN_MID, TIP_NEW)


def build_pines():
    """Create the six pine objects in the current Blender scene. Returns [(name, tris)]."""
    out = []
    for lod in (False, True):
        for name in VARIANTS:
            b = Builder()
            norfolk_pine(b, name, lod)
            obj = b.to_object(("lod_" if lod else "") + name)
            tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
            out.append((obj.name, tris))
    for o in bpy.data.objects:
        if o.type == "MESH" and "norfolk" in o.name:
            for m in o.data.materials:
                m.use_backface_culling = False
                m.use_backface_culling_shadow = False
    return out


def read_glb_json(path):
    import json
    import struct
    d = open(path, "rb").read()
    l = struct.unpack("<I", d[12:16])[0]
    return json.loads(d[20:20 + l])


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, help="glb to write (the six pine pieces only)")
    ap.add_argument("--preview", default="")
    args = ap.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, tris in build_pines():
        print("PIECE", name, "tris", tris)
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)



if __name__ == "__main__":
    main()
