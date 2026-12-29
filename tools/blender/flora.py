"""
Small ground and water plants, and the rock, for Octoventure, built in Blender:
rock, grass, reed, weed (beach seaweed), seagrass and outdoor coral.

Each is ONE mesh object with vertex colours (COLOR_0), so the game merges it into a single
geometry and draws it instanced. These are the most numerous objects, so every one uses the
same or fewer triangles than the earlier code-built shape in src/world/models.js / geoLib.js.

The rock has two different halves: a rounded, lumpy dome on top and a flatter, wider,
slab-sided base underneath. Sunk partway into the ground it reads as one rock; turned upside
down (placement.js) and sunk, the other half shows, so one asset reads as two rocks.

Sizes, origins and colours follow the earlier code-built shapes. Blender +Z up
(glTF export_yup=True -> Three.js +Y up); shapes are described in Three.js coordinates (Y up).

Usage:
  blender --background --python tools/blender/flora.py -- --out src/assets/models/flora.glb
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


WHITE = (1.0, 1.0, 1.0)


class Builder:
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
        mesh.materials.append(bpy.data.materials.new("Flora"))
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


def xf(p, at=(0, 0, 0), r=(0, 0, 0)):
    q = rot(p, *r)
    return (q[0] + at[0], q[1] + at[1], q[2] + at[2])


def octa(b, centre, sc, base, tip, r=(0, 0, 0)):
    V = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    F = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    P = [(v[0] * sc[0], v[1] * sc[1], v[2] * sc[2]) for v in V]
    W = [xf(p, centre, r) for p in P]
    cols = [mix(base, tip, (v[1] + 1) / 2) for v in V]
    for a, c, d in F:
        b.face([W[a], W[c], W[d]], [cols[a], cols[c], cols[d]])


def tube(b, p0, p1, r0, r1, sides, col, tip_col=None):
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
    tc = tip_col or col
    for j in range(sides):
        k = (j + 1) % sides
        b.face([A[j], B[j], B[k], A[k]], [col, tc, tc, col])


def blade(b, h, w, bend, at, yaw, base, tip, segs=2):
    """A soft grass blade: a ribbon bending outward (+x), narrowing to a rounded tip. Double-sided drawing is
    handled by the material; 2 * segs + 1 triangles."""
    rows = []
    for i in range(segs + 1):
        t = i / segs
        y = h * t * (1 - 0.18 * bend * t)
        x = bend * h * t * t
        hw = w * 0.5 * (1 - 0.45 * t * t)
        rows.append(((x, y, -hw), (x, y, hw), t))
    tx, ty = bend * h * 1.06, h * (1 - 0.18 * bend) + w * 0.18
    tipP = (tx, ty, 0)
    T = lambda p: xf(p, at, (0, -yaw, 0))
    for i in range(segs):
        (a0, a1, ta), (c0, c1, tc) = rows[i], rows[i + 1]
        ca, cc = mix(base, tip, ta), mix(base, tip, tc)
        b.face([T(a0), T(c0), T(c1), T(a1)], [ca, cc, cc, ca])
    (c0, c1, tc) = rows[segs]
    cc = mix(base, tip, tc)
    b.face([T(c0), T(tipP), T(c1)], [cc, tip, cc])


# ---------------------------------------------------------------- rock: two different halves
def rock(b):
    # icosahedron, 80 triangles, same budget as the old rock
    t = (1 + math.sqrt(5)) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    V = [tuple(c / math.sqrt(1 + t * t) for c in v) for v in V]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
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
    P = []
    for x, y, z in V:
        if y >= 0:
            # top half: rounded dome with soft lumps, slightly leaning to one side
            k = 0.92 + 0.08 * math.sin(x * 4.3 + z * 2.9 + 0.7)
            P.append((x * k * 0.95 + 0.06 * y, y * 0.86 * k, z * k * 0.92))
        else:
            # bottom half: flatter, wider, slab-sided with a chipped corner
            ang = math.atan2(z, x)
            k = 1.02 + 0.10 * math.cos(ang * 3 + 0.4) - 0.06 * max(0.0, math.sin(ang * 2))
            yy = y * 0.62
            if y < -0.8:
                yy = -0.62  # flat underside
            P.append((x * k * 1.02, yy, z * k * 0.98))
    # centre vertically so the origin matches the old rock (around the middle)
    ys = [p[1] for p in P]
    off = (max(ys) + min(ys)) / 2
    P = [(p[0], p[1] - off, p[2]) for p in P]
    for a, c, d in NF:
        b.face([P[a], P[c], P[d]], [WHITE] * 3)


def grass(b):
    base, tip = hex_rgb(0x9A9A9A), WHITE
    for i in range(6):
        a = i / 6 * TAU + (i % 2) * 0.3
        h = 0.62 + ((i * 7) % 5) * 0.08
        blade(b, h, 0.17, 0.35 + (i % 3) * 0.08, (0.04, 0, 0), a, base, tip, 1)


def reed(b):
    base, tip = hex_rgb(0x5C8A3E), hex_rgb(0x8CB862)
    for i in range(5):
        a = i * 1.4 + 0.2
        blade(b, 1.5 + (i % 3) * 0.18, 0.09, 0.18, (math.cos(a) * 0.06, 0, math.sin(a) * 0.06), a, base, tip, 2)
    tube(b, (0.05, 0, 0.02), (0.05, 1.7, 0.02), 0.02, 0.015, 3, hex_rgb(0x6A8A40))
    octa(b, (0.05, 1.72, 0.02), (0.07, 0.21, 0.07), hex_rgb(0x6B4A2A), hex_rgb(0x7A5836))


def weed(b):
    # beach seaweed clump: a low lumpy mound (placement squashes it flat), 20 triangles like the old puff
    t = (1 + math.sqrt(5)) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    V = [tuple(c / math.sqrt(1 + t * t) for c in v) for v in V]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    P = []
    for x, y, z in V:
        k = 0.3 * (0.9 + 0.1 * math.sin(x * 6 + z * 4))
        P.append((x * k * 1.05, y * k * (0.8 if y < 0 else 1.0), z * k))
    for a, c, d in F:
        b.face([P[a], P[c], P[d]], [WHITE] * 3)


def seagrass(b):
    base, tip = hex_rgb(0xAAAAAA), WHITE
    for i in range(6):
        a = i * 1.1
        blade(b, 1.4 + (i % 3) * 0.3, 0.12, 0.3, (math.cos(a) * 0.1, 0, math.sin(a) * 0.1), a, base, tip, 2)


def _tube3(b, pts, radii, sides, cols, cap_end=True):
    """Tapered tube through pts (Three.js coords) with a colour per point."""
    rings = []
    n = len(pts)
    a0 = [pts[-1][k] - pts[0][k] for k in range(3)]
    L0 = math.sqrt(sum(v * v for v in a0)) or 1.0
    a0 = [v / L0 for v in a0]
    up = (1, 0, 0) if abs(a0[0]) < 0.9 else (0, 0, 1)
    for i, c in enumerate(pts):
        if i == 0:
            ax = [pts[1][k] - c[k] for k in range(3)]
        elif i == n - 1:
            ax = [c[k] - pts[i - 1][k] for k in range(3)]
        else:
            ax = [pts[i + 1][k] - pts[i - 1][k] for k in range(3)]
        L = math.sqrt(sum(v * v for v in ax)) or 1.0
        ax = [v / L for v in ax]
        # one fixed reference axis for every ring, so consecutive rings never twist apart
        u = [up[1] * ax[2] - up[2] * ax[1], up[2] * ax[0] - up[0] * ax[2], up[0] * ax[1] - up[1] * ax[0]]
        lu = math.sqrt(sum(v * v for v in u)) or 1.0
        u = [v / lu for v in u]
        w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]]
        r = radii[i]
        rings.append([tuple(c[k] + (u[k] * math.cos(TAU * j / sides) + w[k] * math.sin(TAU * j / sides)) * r for k in range(3)) for j in range(sides)])
    for i in range(n - 1):
        A, B = rings[i], rings[i + 1]
        for j in range(sides):
            k = (j + 1) % sides
            b.face([A[j], B[j], B[k], A[k]], [cols[i], cols[i + 1], cols[i + 1], cols[i]])
    if cap_end:
        b.face(rings[-1], [cols[-1]] * sides)


def coral(b):
    """Outdoor reef coral: a staghorn (Acropora) colony. Four tapering branches rise from a
    low base and fork once; short radial branchlets stud the branches and the tips are pale."""
    base, body, tip = hex_rgb(0xB8B8B8), hex_rgb(0xD6D6D6), WHITE
    # low encrusting base
    octa(b, (0, 0.06, 0), (0.40, 0.09, 0.40), base, body)

    def norm(v):
        L = math.sqrt(sum(c * c for c in v)) or 1.0
        return [c / L for c in v]

    def add(p, d, L):
        return tuple(p[k] + d[k] * L for k in range(3))

    S = 1.42
    arms = [(0.55, 0.2, 1.0), (-0.5, 0.35, 0.95), (0.0, -0.6, 1.0), (-0.1, 0.05, 1.25)]
    for n, (dx, dz, up) in enumerate(arms):
        d = norm((dx, up, dz))
        p0 = (dx * 0.12 * S, 0.04, dz * 0.12 * S)
        L = (0.62 if n < 3 else 0.70) * S
        pm = add(p0, d, L * 0.5)
        d2 = norm((d[0] * 0.8, d[1] + 0.25, d[2] * 0.8))
        p1 = add(pm, d2, L * 0.5)
        _tube3(b, [p0, pm, p1], [0.085 * S, 0.065 * S, 0.05 * S], 3, [base, body, body])
        # radial branchlets
        s = 1 if n % 2 else -1
        side = norm((-d2[2] * s + 0.2, 0.45, d2[0] * s))
        q0 = add(pm, d2, L * 0.2)
        _tube3(b, [q0, add(q0, side, 0.13 * S)], [0.035 * S, 0.018 * S], 3, [body, tip])
        # fork into two daughter branches with pale axial tips
        side = norm((-d2[2], 0.0, d2[0]))
        for s in (-1, 1):
            fd = norm((d2[0] + side[0] * 0.95 * s, d2[1] + 0.30, d2[2] + side[2] * 0.95 * s))
            q1 = add(p1, fd, (0.30 + 0.04 * ((n + s) % 2)) * S)
            qm = add(p1, fd, 0.17 * S)
            _tube3(b, [p1, qm, q1], [0.046 * S, 0.034 * S, 0.016 * S], 3, [body, body, tip])


KINDS = {"rock": rock, "grass": grass, "reed": reed, "weed": weed, "seagrass": seagrass, "coral": coral}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, fn in KINDS.items():
        b = Builder()
        fn(b)
        obj = b.to_object(name)
        print("PIECE", name, "tris", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)


main()
