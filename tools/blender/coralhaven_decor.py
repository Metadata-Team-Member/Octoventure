"""Coralhaven Phase 4 decor pack: "Living Ningaloo Reef" dressing.

Exports src/assets/models/coralhaven_decor.glb with thirteen named mesh objects:
  - ClamFountain   : giant open clam on a low stone base, big glowing pearl inside
  - HouseShellA    : spiral conch shell roof, sized to cap the existing shell-homes
  - HouseShellB    : ribbed scallop fan shell roof with hinge ears
  - HouseShellC    : nautilus dome shell roof with spiral chamber bands
  - CoralPlate     : tiered table coral on a short stalk (wide flat silhouette)
  - CoralStaghorn  : branching staghorn coral (antler silhouette)
  - CoralBrain     : brain coral dome with meandering ridges (round silhouette)
  - SeaFan         : gorgonian sea fan, flat lattice (fan silhouette)
  - AnemoneClump   : three anemones with waving tentacles
  - JellyLantern   : curved post holding a glowing jellyfish-bell lantern
  - KelpBunting    : ~4 m strand of kelp-leaf pennants (span runs along X)
  - PearlPathStone : flat stepping stone with a small pearl inlay
  - SeagrassTuft   : clump of ribbon seagrass blades

Every piece: origin at the ground contact point, footprint centred. Front faces -Y
(Blender) -> +Z (Three.js). Flat material slots, no textures. Glow* = emissive only:
GlowPearl (fountain pearl, path-stone inlay) and GlowJelly (lantern bell), plus the
kit GlowTeal rings.

House roofs: the existing shell-homes (src/world/village.js) are a turban body
(~1.1-1.3 m wide, top ~0.65-0.75 m) under a scallop roof (~1.8-2.1 m wide, sitting at
y 0.49-0.55, top ~1.05-1.14 m). Each roof here is ~2.4-2.6 m across with its rim at
Z=0, so code can drop it onto a home at about y 0.5 (replacing the scallop roof) or
scale it per home (home scale 1.7-2.0).

Usage:
  blender --background --python tools/blender/coralhaven_decor.py -- \
    --out src/assets/models/coralhaven_decor.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402
import coralhaven_decor_common as D  # noqa: E402

TAU = math.tau


# ----------------------------------------------------------------------------- ClamFountain
def clam_valve(bm, M, hinge, rot, cup_sign, width, length, cup, ribs=7, nu=4, nv=28,
               mat_out="Nacre", mat_in="NacreShade", outer_ribs=True):
    """One fluted giant-clam valve hinged at the hinge point, spreading toward -Y.
    rot = rotation about X (negative raises the -Y lip). cup_sign = +1 if the cup faces
    up (lower valve), -1 if it faces down (upper valve)."""
    m = Matrix.Translation(Vector(hinge)) @ Euler((rot, 0, 0), "XYZ").to_matrix().to_4x4()

    def surf(inset, inside):
        rows = []
        for i in range(nu + 1):
            s = max(i / nu, 0.02)
            row = []
            for j in range(nv + 1):
                v = j / nv
                phi = (v * 2 - 1) * math.radians(82)
                rib = math.cos(phi / math.radians(82) * math.pi * ribs)
                edge = 1 + 0.09 * rib * s ** 6          # fluted lip
                rr = s * edge
                x = width * 0.5 * rr * math.sin(phi)
                y = -length * rr * math.cos(phi)
                bowl = cup * math.sin(s * math.pi * 0.5) ** 0.9
                flute = 0.05 * rib * s ** 1.5
                if inside:
                    z = cup_sign * (bowl * 0.82 + flute * 0.6) + cup_sign * inset * 0.0
                else:
                    z = cup_sign * (bowl + flute) - cup_sign * inset
                row.append(m @ Vector((x, y, z)))
            rows.append(row)
        return rows

    lower = cup_sign > 0
    outer = surf(0.0, False)
    inner = surf(0.07, True)
    D.grid_surface(bm, outer, M[mat_out], True, flip=not lower)
    D.grid_surface(bm, inner, M[mat_in], True, flip=lower)
    # rim band between outer and inner along the lip and the two sides
    D.grid_surface(bm, [outer[-1], inner[-1]], M["CoralLav"], True, flip=not lower)
    for side in (0, -1):
        so = [r[side] for r in outer]
        si = [r[side] for r in inner]
        D.grid_surface(bm, [so, si], M["NacreShade"], True, flip=(side == 0) == lower)
    D.grid_surface(bm, [outer[0], inner[0]], M["NacreShade"], True, flip=not lower)


def build_clam_fountain(mats):
    obj, M = D.new_piece("ClamFountain", mats)
    bm = bmesh.new()
    # small rocky foot under the clam
    D.lathe(bm, [(0.0, 0.0), (0.95, 0.0), (1.02, 0.10), (0.88, 0.22), (0.0, 0.24)], 12, M["LimeMid"],
            smooth=False, r_fn=lambda j, i, r, z, a: r * (1 + 0.05 * math.sin(a * 5 + i)))
    hinge = (0, 0.78, 0.62)
    # lower valve: hinge at the back, front lip raised so the bowl faces the viewer
    clam_valve(bm, M, hinge, math.radians(28), 1.0, width=2.7, length=1.9, cup=0.55,
               mat_out="Nacre", mat_in="SeaGlass")
    # upper valve: swung open ~70 degrees, standing behind the pearl
    clam_valve(bm, M, (0, 0.80, 0.66), math.radians(-72), -1.0, width=2.7, length=1.8, cup=0.42,
               mat_out="Nacre", mat_in="Nacre")
    for s in (-1, 1):
        D.ellipsoid(bm, (s * 0.34, 0.82, 0.64), (0.15, 0.13, 0.12), mat=M["NacreShade"], seg=8, rings=5)
    # the glowing pearl, resting in the lower valve
    D.ellipsoid(bm, (0, 0.05, 0.98), (0.42, 0.42, 0.42), mat=M["GlowPearl"], seg=14, rings=9)
    # small pearls and a teal glow ring around the foot
    D.torus(bm, (0, 0, 0.2), 1.0, 0.03, mat=M["GlowTeal"], maj_seg=20, min_seg=4)
    for k in range(5):
        a = TAU * k / 5 + 0.5
        D.ellipsoid(bm, (math.sin(a) * 0.98, math.cos(a) * 0.98, 0.2), (0.08, 0.08, 0.07),
                    mat=M["Nacre"], seg=6, rings=4)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- house shell roofs
def roof_underside(bm, M, rx, ry, z=0.0):
    """Pearly underside closing a roof shell, so it reads from below too."""
    n = 20
    vs = [bm.verts.new((rx * math.cos(TAU * j / n), ry * math.sin(TAU * j / n), z + 0.03)) for j in range(n)]
    c = bm.verts.new((0, 0, z + 0.05))
    for j in range(n):
        f = bm.faces.new((c, vs[(j + 1) % n], vs[j]))
        f.material_index = M["NacreShade"]
        f.smooth = False


def build_house_conch(mats):
    """HouseShellA: spiral conch. A flared body whorl with a tall stepped spire."""
    obj, M = D.new_piece("HouseShellA", mats)
    bm = bmesh.new()
    seg = 28

    def body_r(j, i, r, z, a):
        return r * (1 + 0.035 * math.cos(a * 14))

    prof = [(0.0, 0.0), (0.90, 0.0), (1.0, 0.10), (0.98, 0.28), (0.86, 0.46), (0.66, 0.60),
            (0.44, 0.70), (0.30, 0.74), (0.0, 0.76)]
    D.lathe(bm, prof, seg, M["CoralWarm"], smooth=True, r_fn=body_r,
            mat_fn=lambda i, j: M["CoralWarmDk"] if i == 1 else (M["Nacre"] if i >= 6 else M["CoralWarm"]))
    # stepped spire, leaning back (+Y)
    spire = [(0.30, 0.74, 0.00), (0.25, 0.88, 0.05), (0.20, 1.02, 0.10), (0.15, 1.15, 0.15),
             (0.10, 1.27, 0.19), (0.055, 1.38, 0.22)]
    for k, (r, z, dy) in enumerate(spire):
        D.lathe(bm, [(r * 0.85, z - 0.06), (r * 1.10, z - 0.01), (r, z + 0.05), (r * 0.72, z + 0.09), (0.0, z + 0.10)],
                16, M["CoralWarm"] if k % 2 == 0 else M["Nacre"], smooth=True, cy=dy,
                r_fn=lambda j, i, rr, zz, a: rr * (1 + 0.08 * math.cos(a * 9)))
    D.cone(bm, (0, 0.24, 1.50), 0.05, 0.0, 0.12, mat=M["CoralWarmDk"], seg=8)
    # shoulder knobs around the body
    for k in range(9):
        a = TAU * k / 9 + 0.2
        x = math.cos(a) * 0.80
        y = math.sin(a) * 0.80
        D.cone(bm, (x, y, 0.50), 0.09, 0.0, 0.22, rot=(math.sin(a) * 0.9, -math.cos(a) * 0.9, 0),
               mat=M["Nacre"], seg=6)
    # flared aperture wing at the front (-Y)
    rows_t, rows_b = [], []
    for i in range(4):
        s = i / 3
        rt, rb = [], []
        for j in range(13):
            v = j / 12
            x = -0.85 + 1.7 * v
            y = -0.72 - 0.40 * s * math.sin(math.pi * v) ** 0.6
            z = 0.10 + 0.08 * s + 0.04 * math.sin(v * math.pi * 6)
            rt.append((x, y, z + 0.05))
            rb.append((x, y, z - 0.02))
        rows_t.append(rt)
        rows_b.append(rb)
    D.solid_grid(bm, rows_t, rows_b, M["CoralWarm"], M["Nacre"], M["CoralWarmDk"])
    roof_underside(bm, M, 0.88, 0.88)
    for v in bm.verts:
        v.co.x *= 1.20
        v.co.y *= 1.12
    return D.finish(bm, obj)


def build_house_scallop(mats):
    """HouseShellB: ribbed scallop fan roof with two hinge ears at the back."""
    obj, M = D.new_piece("HouseShellB", mats)
    bm = bmesh.new()
    ribs = 11
    nu, nv = 6, 44
    half = math.radians(82)

    def fan(under):
        rows = []
        for i in range(nu + 1):
            s = 0.05 + 0.95 * i / nu
            row = []
            for j in range(nv + 1):
                phi = (j / nv * 2 - 1) * half
                rib = math.cos(phi / half * math.pi * ribs)
                edge = 1 + 0.035 * rib * s ** 8
                rr = s * edge
                x = 1.25 * rr * math.sin(phi)
                y = 1.20 * rr * math.cos(phi) - 0.55
                dome = 0.80 * (1 - (s * 0.9) ** 2) * (1 - 0.22 * (phi / half) ** 2)
                z = max(0.0, dome) + 0.07 * rib * s ** 0.8
                if under:
                    z = z * 0.55 - 0.02
                row.append((x, y, z + 0.04))
            rows.append(row)
        return rows

    top = fan(False)
    bot = fan(True)
    for rows in (top, bot):
        for row in rows:
            for k, p in enumerate(row):
                row[k] = (p[0], -p[1], p[2])   # hinge at the back (+Y), fan opening toward the front (-Y)

    def top_mat(i, j):
        return M["CoralPink"] if (j // 2) % 2 else M["Nacre"]

    D.solid_grid(bm, top, bot, M["CoralPink"], M["NacreShade"], M["CoralWarm"], True, top_mat)
    for s in (-1, 1):
        D.box(bm, (s * 0.30, 0.66, 0.10), (0.42, 0.26, 0.10), rot=(0, 0, s * 0.25), mat=M["Nacre"], bevel=0.03)
    return D.finish(bm, obj)


def build_house_nautilus(mats):
    """HouseShellC: nautilus dome. A round dome wrapped by a logarithmic spiral ridge
    and chamber bands."""
    obj, M = D.new_piece("HouseShellC", mats)
    bm = bmesh.new()
    seg = 32
    R = 1.22
    prof = [(R * 0.97, 0.0)]
    for k in range(9):
        t = k / 8
        ang = t * math.pi / 2
        prof.append((R * math.cos(ang) ** 0.9, 0.02 + 0.95 * math.sin(ang) ** 0.85))
    prof[-1] = (0.0, prof[-1][1])

    def mat_fn(i, j):
        a = TAU * j / seg
        band = int((a / TAU) * 4 + i * 0.8) % 3
        return [M["CoralSun"], M["CoralWarm"], M["Nacre"]][band]

    D.lathe(bm, prof, seg, M["CoralSun"], smooth=True, mat_fn=mat_fn)
    pts, rad = [], []
    turns = 1.6
    n = 44
    for k in range(n + 1):
        t = k / n
        th = t * turns * TAU
        g = 0.08 + 0.88 * t ** 1.15
        x = math.cos(th) * R * g
        y = math.sin(th) * R * g
        rr = min(1.0, math.hypot(x, y) / R)
        z = 0.02 + 0.95 * math.cos(rr * math.pi / 2) ** 0.85 + 0.045
        pts.append((x, y, z))
        rad.append(0.035 + 0.05 * t)
    D.sweep(bm, pts, rad, seg=5, mat=M["CoralWarmDk"])
    D.ellipsoid(bm, (0, 0, 0.96), (0.16, 0.16, 0.08), mat=M["Nacre"], seg=10, rings=5)
    roof_underside(bm, M, R * 0.95, R * 0.95)
    for v in bm.verts:
        v.co.y *= 0.95
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- corals
# Species shapes follow tools/blender/CORAL_NOTES.md (Ningaloo growth forms).
import random  # noqa: E402
import coral_forms as CF  # noqa: E402


def _foot(bm, m, r=0.2, seg=7):
    D.lathe(bm, [(0.0, 0.0), (r, 0.0), (r * 0.8, 0.05), (0.0, 0.07)], seg, m, smooth=False)


def _disc_plate(bm, z, R, ox, oy, thick, ridges, phase, seg, body, rim, under):
    """Closed thin disc plate: centre vertex, concentric rings, wrapped all the way round."""
    top_c = bm.verts.new((ox, oy, z))
    bot_c = bm.verts.new((ox, oy, z - thick))
    tops, bots = [], []
    for rr in (0.62, 1.0):
        rt, rb = [], []
        for j in range(seg):
            a = TAU * j / seg
            scallop = 1 + 0.07 * math.sin(a * 7 + phase) + 0.03 * math.sin(a * 3 - phase)
            rad = R * rr * scallop
            x = ox + math.cos(a) * rad
            y = oy + math.sin(a) * rad * 0.94
            dish = 0.07 * rr * rr * R
            ridge = ridges * max(0.0, math.cos(a * 7 + phase)) ** 2 * math.sin(rr * math.pi)
            zt = z + dish + ridge
            rt.append(bm.verts.new((x, y, zt)))
            rb.append(bm.verts.new((x, y, zt - thick * (1.0 - 0.45 * rr))))
        tops.append(rt)
        bots.append(rb)

    def face(vs, m):
        try:
            f = bm.faces.new(vs)
            f.material_index = m
            f.smooth = True
        except ValueError:
            pass

    for j in range(seg):
        k = (j + 1) % seg
        face((top_c, tops[0][j], tops[0][k]), body)
        face((bot_c, bots[0][k], bots[0][j]), under)
        for i in range(1):
            m = rim
            face((tops[i][j], tops[i + 1][j], tops[i + 1][k], tops[i][k]), m)
            face((bots[i][k], bots[i + 1][k], bots[i + 1][j], bots[i][j]), under)
        face((tops[1][j], bots[1][j], bots[1][k], tops[1][k]), rim)


def build_coral_plate(mats):
    """CoralPlate: table Acropora. A stout central stalk carries a broad, thin, slightly
    dished table with a scalloped pale margin and low radial ridges of branchlets;
    a smaller shelf plate grows from the stalk below it."""
    obj, M = D.new_piece("CoralPlate", mats)
    bm = bmesh.new()
    body, rim, under = M["CoralOrange"], M["SandBed"], M["CoralWarmDk"]
    _foot(bm, under, 0.17)
    D.lathe(bm, [(0.0, 0.0), (0.13, 0.0), (0.09, 0.16), (0.075, 0.62), (0.0, 0.64)], 6, body, smooth=True)
    _disc_plate(bm, 0.62, 0.86, 0.0, 0.0, 0.045, 0.035, 0.0, 9, body, rim, under)
    _disc_plate(bm, 0.34, 0.46, 0.10, -0.04, 0.04, 0.02, 1.3, 7, body, rim, under)
    return D.finish(bm, obj)


def build_coral_staghorn(mats):
    """CoralStaghorn: branching Acropora grown by repeated forking. Thick tapering
    branches, short radial branchlets, pale axial tips."""
    obj, M = D.new_piece("CoralStaghorn", mats)
    bm = bmesh.new()
    body, tip, dark = M["SandBed"], M["Nacre"], M["LimeMid"]
    rng = random.Random(17)
    _foot(bm, dark, 0.17, seg=6)
    roots = []
    for k, (dx, dy) in enumerate([(0.62, 0.22), (-0.55, 0.34), (-0.08, -0.66), (0.06, 0.06)]):
        d = Vector((dx, dy, 1.0)).normalized()
        roots.append(((dx * 0.08, dy * 0.08, 0.04), d, 0.46, 0.055))
    CF.branch_tree(bm, rng, roots, body, tip, seg=3, depth=2, spread=1.25, up_bias=0.42,
                   child_scale=0.66, steps=2, children=(2, 2), radial=0, mat_radial=body)
    return D.finish(bm, obj)


def build_coral_brain(mats):
    """CoralBrain: massive Platygyra-type dome. A regular grid is draped over the dome and
    carved into long meandering ridges and dark winding valleys (maze pattern); ridge
    tops are lighter than the valley floors. A grid (not a polar fan) keeps the pattern
    even, with no pinched triangles at the crown."""
    obj, M = D.new_piece("CoralBrain", mats)
    bm = bmesh.new()
    ridge, groove, mid = M["CoralSun"], M["LimeDeep"], M["SandBed"]
    RX, RY, RZ = 0.64, 0.58, 0.46
    N = 11

    def field(x, y):
        # one family of wandering bands, bent by a slow cross wave and a gentle swirl,
        # so the dome reads as long meandering ridges and valleys like Platygyra
        swirl = 0.9 * math.sin(2.2 * x + 1.7 * y) + 0.5 * math.sin(3.1 * y - 1.3 * x + 0.8)
        return math.sin(7.2 * y + 2.6 * math.sin(2.3 * x + 0.5) + swirl)

    def relief(x, y):
        # flat-topped ridges separated by narrow, steep valleys
        v = abs(field(x, y))
        r = min(1.0, v * 1.45)
        return r * r * (3 - 2 * r)

    def surface(u, v):
        # square grid -> disc (concentric mapping), then onto the dome
        if abs(u) < 1e-9 and abs(v) < 1e-9:
            x = y = 0.0
        elif abs(u) >= abs(v):
            rr = u
            t = (math.pi / 4) * (v / u)
            x, y = rr * math.cos(t), rr * math.sin(t)
        else:
            rr = v
            t = (math.pi / 4) * (u / v)
            x, y = rr * math.sin(t), rr * math.cos(t)
        d2 = min(1.0, x * x + y * y)
        edge = min(1.0, math.sqrt(d2) * 3.0)
        z = RZ * math.sqrt(1.0 - d2) + 0.11 * (relief(x, y) - 0.5) * edge
        return (x * RX, y * RY, max(z, 0.0))

    grid = []
    for i in range(N + 1):
        row = []
        for j in range(N + 1):
            u = -1 + 2 * i / N
            v = -1 + 2 * j / N
            # pull the outer square onto the unit circle edge
            row.append(bm.verts.new(surface(u, v)))
        grid.append(row)
    for i in range(N):
        for j in range(N):
            vs = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            c = f.calc_center_median()
            r = relief(c.x / RX, c.y / RY)
            f.material_index = ridge if r > 0.7 else (mid if r > 0.34 else groove)
            f.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    # skirt down to the seabed and a bottom cap
    border = []
    for i in range(N):
        border.append(grid[i][0])
    for j in range(N):
        border.append(grid[N][j])
    for i in range(N, 0, -1):
        border.append(grid[i][N])
    for j in range(N, 0, -1):
        border.append(grid[0][j])
    low = [bm.verts.new((v.co.x, v.co.y, 0.0)) for v in border]
    nb = len(border)
    for k in range(nb):
        m = (k + 1) % nb
        try:
            f = bm.faces.new((border[k], low[k], low[m], border[m]))
            f.material_index = mid
        except ValueError:
            pass
    c = bm.verts.new((0, 0, 0))
    for k in range(nb):
        try:
            f = bm.faces.new((c, low[(k + 1) % nb], low[k]))
            f.material_index = mid
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return D.finish(bm, obj)


def build_sea_fan(mats):
    """SeaFan: gorgonian sea fan. A short holdfast feeds radiating ribs that fork
    outward into a broad planar fan; wavy cross-links join the ribs into the
    typical reticulate mesh. Open lattice, no solid membrane."""
    obj, M = D.new_piece("SeaFan", mats)
    bm = bmesh.new()
    body, link, tip = M["CoralLav"], M["CoralLavDk"], M["CoralPink"]
    D.lathe(bm, [(0.0, 0.0), (0.11, 0.0), (0.06, 0.05), (0.03, 0.08)], 5, body, smooth=False)
    hub = Vector((0, 0, 0.20))
    CF.tube(bm, [(0, 0, 0.04), hub], [0.032, 0.024], 3, body)
    nrib = 7
    span = math.radians(118)
    ribs = []
    for k in range(nrib):
        a = math.pi / 2 - span / 2 + span * k / (nrib - 1)
        L = 0.92 - 0.10 * abs(k - (nrib - 1) / 2) / ((nrib - 1) / 2) + 0.04 * math.sin(k * 2.3)
        d = Vector((math.cos(a), 0.0, math.sin(a)))
        side = Vector((-d.z, 0, d.x))
        pts = [hub, hub + d * L * 0.5 + Vector((0, 0.015 * math.sin(k * 1.9), 0)), hub + d * L]
        CF.tube(bm, pts, [0.026, 0.019, 0.011], 3, [body, tip], cap_end=True)
        # outer fork on alternate ribs
        if k % 2 == 0 and 0 < k < nrib - 1:
            b0 = hub + d * L * 0.62
            for s in (-1, 1):
                fd = (d + side * s * 0.38).normalized()
                CF.tube(bm, [b0, b0 + fd * L * 0.40], [0.012, 0.006], 3, tip, cap_end=True)
        ribs.append((d, L, a))
    # wavy cross links between neighbouring ribs
    for frac in (0.42, 0.74):
        for k in range(nrib - 1):
            (d0, L0, a0), (d1, L1, a1) = ribs[k], ribs[k + 1]
            p0 = hub + d0 * L0 * frac
            p1 = hub + d1 * L1 * frac
            pm = (p0 + p1) * 0.5
            out = (pm - hub).normalized()
            pm = pm + out * 0.025 * (1 if int(frac * 100) % 2 else -1) + Vector((0, 0.008 * math.sin(k * 2 + frac * 9), 0))
            CF.tube(bm, [p0, pm, p1], [0.009, 0.009, 0.009], 3, link, cap_end=False)
    return D.finish(bm, obj)


def build_anemone(mats):
    """AnemoneClump: three anemones. Each has a squat column, a flat oral disc with a darker
    mouth, and a crown of slim tentacles that lean well outward and droop at the tips,
    pale at the tips, so the silhouette reads as an anemone rather than a branching coral."""
    obj, M = D.new_piece("AnemoneClump", mats)
    bm = bmesh.new()
    col, mouth, tip = M["CoralFoam"], M["LimeDeep"], M["Nacre"]
    spots = [(0.0, 0.0, 1.0), (0.42, 0.22, 0.72), (-0.36, 0.26, 0.62)]
    for (cx, cy, sc) in spots:
        D.lathe(bm, [(0.0, 0.0), (0.17 * sc, 0.0), (0.15 * sc, 0.12 * sc), (0.19 * sc, 0.24 * sc),
                     (0.21 * sc, 0.27 * sc), (0.0, 0.27 * sc)], 6, col, smooth=True, cx=cx, cy=cy)
        D.lathe(bm, [(0.07 * sc, 0.272 * sc), (0.0, 0.262 * sc)], 5, mouth, smooth=False, cx=cx, cy=cy)
        rings = [(6 if sc > 0.9 else 5, 0.17, 0.30, 0.16), (3, 0.09, 0.16, 0.20)]
        for ring, (cnt, rad, reach, hgt) in enumerate(rings):
            for k in range(cnt):
                a = TAU * k / cnt + cx * 3 + ring * 0.45
                ca, sa = math.cos(a), math.sin(a)
                wob = 0.04 * math.sin(k * 2.1 + cx * 5)
                base = Vector((cx + ca * rad * sc, cy + sa * rad * sc, 0.26 * sc))
                mid = base + Vector((ca * reach * 0.45 * sc, sa * reach * 0.45 * sc, hgt * 0.85 * sc))
                end = base + Vector((ca * (reach + wob) * sc, sa * (reach + wob) * sc, hgt * 0.75 * sc))
                tipp = end + Vector((ca * 0.07 * sc, sa * 0.07 * sc, -0.07 * sc))
                CF.tube(bm, [base, mid, tipp], [0.024 * sc, 0.017 * sc, 0.009 * sc], 3,
                        [col, tip], cap_end=True)
    return D.finish(bm, obj)


def jelly_bell(bm, M, center, r, h, mat_bell, tentacles=6, tlen=0.45, seg=14, arms=True):
    cx, cy, cz = center
    prof = [(0.0, cz + h), (r * 0.55, cz + h * 0.92), (r * 0.9, cz + h * 0.55), (r, cz + h * 0.18),
            (r * 0.94, cz), (r * 0.80, cz + h * 0.06), (0.0, cz + h * 0.12)]
    D.lathe(bm, prof, seg, mat_bell, smooth=True, cx=cx, cy=cy, cap_bottom=False, cap_top=False,
            r_fn=lambda j, i, rr, z, a: rr * (1 + 0.05 * math.cos(a * tentacles)) if i in (3, 4) else rr)
    for k in range(tentacles):
        a = TAU * k / tentacles
        x = cx + math.cos(a) * r * 0.78
        y = cy + math.sin(a) * r * 0.78
        L = tlen * (0.8 + 0.2 * math.sin(k * 1.9))
        pts = [(x, y, cz + 0.02),
               (x + math.cos(a) * 0.03, y + math.sin(a) * 0.03 + 0.02 * math.sin(k), cz - L * 0.5),
               (x - 0.02 * math.sin(k * 2), y + 0.03, cz - L)]
        D.sweep(bm, pts, [0.018, 0.014, 0.006], seg=4, mat=mat_bell)
    if arms:
        for k in range(3):
            a = TAU * k / 3
            x = cx + math.cos(a) * r * 0.25
            y = cy + math.sin(a) * r * 0.25
            D.blade(bm, [(x, y, cz + 0.05), (x + 0.03, y, cz - tlen * 0.35), (x - 0.02, y + 0.02, cz - tlen * 0.7)],
                    [r * 0.22, r * 0.30, 0.02], 0.012, M["Nacre"], normal=(math.cos(a), math.sin(a), 0))


def build_jelly_lantern(mats):
    obj, M = D.new_piece("JellyLantern", mats)
    bm = bmesh.new()
    D.lathe(bm, [(0.0, 0.0), (0.24, 0.0), (0.20, 0.08), (0.12, 0.12), (0.0, 0.12)], 10, M["LimeMid"], smooth=False)
    post = [(0, 0, 0.08), (0.0, 0.0, 1.2), (0.03, 0.0, 1.9), (0.16, 0.0, 2.25), (0.42, 0.0, 2.36), (0.62, 0.0, 2.30)]
    D.sweep(bm, post, [0.075, 0.065, 0.058, 0.05, 0.042, 0.03], seg=7, mat=M["LimePale"])
    D.torus(bm, (0, 0, 0.9), 0.078, 0.018, mat=M["GlowTeal"], maj_seg=10, min_seg=4)
    D.sweep(bm, [(0.62, 0, 2.30), (0.62, 0, 2.12)], [0.012, 0.012], seg=4, mat=M["WoodHaft"])
    jelly_bell(bm, M, (0.62, 0, 1.62), 0.36, 0.46, M["GlowJelly"], tentacles=7, tlen=0.62)
    D.torus(bm, (0, 0, 0.16), 0.10, 0.025, mat=M["Kelp"], maj_seg=10, min_seg=4)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- KelpBunting
def build_kelp_bunting(mats):
    obj, M = D.new_piece("KelpBunting", mats)
    bm = bmesh.new()
    span = 4.0
    n = 16

    def sz(x):
        return 1.25 - 0.22 * (1 - (2 * x / span) ** 2)

    pts = [(-span / 2 + span * i / n, 0.0, sz(-span / 2 + span * i / n)) for i in range(n + 1)]
    D.sweep(bm, pts, 0.022, seg=4, mat=M["WoodHaft"])
    for x in (-span / 2, span / 2):
        D.ellipsoid(bm, (x, 0, sz(x)), (0.06, 0.06, 0.06), mat=M["WoodHaft"], seg=6, rings=4)
    flags = 7
    for k in range(flags):
        x = -span / 2 + span * (k + 0.5) / flags
        z = sz(x)
        L = 0.66 + 0.10 * (k % 2)
        w = 0.36
        sway = 0.06 * math.sin(k * 1.3)
        mat = M["Kelp"] if k % 2 == 0 else M["KelpLight"]
        rows_t, rows_b = [], []
        rows = 5
        for i in range(rows + 1):
            t = i / rows
            rt, rb = [], []
            for j in range(5):
                v = j / 4 * 2 - 1
                ww = w * (1 - t) ** 0.55 * (1 + 0.14 * math.sin(t * 14 + j))
                if t > 0.92:
                    ww *= 0.5
                px = x + v * ww * 0.5 + sway * t * t
                py = 0.02 * math.sin(t * 6 + k) * (1 - abs(v))
                pz = z - 0.03 - L * t
                rt.append((px, py - 0.008, pz))
                rb.append((px, py + 0.008, pz))
            rows_t.append(rt)
            rows_b.append(rb)
        D.solid_grid(bm, rows_t, rows_b, mat, mat, mat, True)
        D.sweep(bm, [(x, -0.012, z - 0.03), (x + sway * 0.5, -0.012, z - 0.03 - L * 0.5),
                     (x + sway, -0.012, z - 0.03 - L)],
                [0.012, 0.010, 0.004], seg=3, mat=M["KelpLight"] if k % 2 == 0 else M["Kelp"])
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- PearlPathStone
def build_path_stone(mats):
    obj, M = D.new_piece("PearlPathStone", mats)
    bm = bmesh.new()
    seg = 12
    rings = []
    for (z, rr) in [(0.0, 0.40), (0.07, 0.44), (0.11, 0.40)]:
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            wob = 1 + 0.06 * math.sin(a * 3 + 1) + 0.04 * math.cos(a * 5)
            ring.append((math.cos(a) * rr * wob * 1.15, math.sin(a) * rr * wob * 0.9, z))
        rings.append(ring)
    D.loft(bm, rings, M["LimePale"], close=True, cap_start=True, cap_end=False, smooth=False,
           mat_fn=lambda i, j: M["LimeMid"] if i == 0 else M["LimePale"])
    top = [(x * 0.92, y * 0.92, 0.125) for (x, y, z) in rings[-1]]
    c = bm.verts.new((0, 0, 0.135))
    vs = [bm.verts.new(p) for p in top]
    rim = [bm.verts.new(p) for p in rings[-1]]
    for j in range(seg):
        k = (j + 1) % seg
        f = bm.faces.new((c, vs[j], vs[k]))
        f.material_index = M["SandBed"]
        f.smooth = False
        f = bm.faces.new((vs[j], rim[j], rim[k], vs[k]))
        f.material_index = M["LimeLight"]
        f.smooth = False
    D.ellipsoid(bm, (0, 0, 0.14), (0.11, 0.11, 0.07), mat=M["GlowPearl"], seg=10, rings=5)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- SeagrassTuft
def build_seagrass(mats):
    obj, M = D.new_piece("SeagrassTuft", mats)
    bm = bmesh.new()
    blades = 7
    for k in range(blades):
        a = TAU * k / blades + 0.4 * math.sin(k * 2.3)
        L = 0.55 + 0.35 * (0.5 + 0.5 * math.sin(k * 1.7))
        lean = 0.18 + 0.12 * math.sin(k * 3.1)
        d = Vector((math.cos(a), math.sin(a), 0))
        base = d * 0.04
        pts = []
        for i in range(5):
            t = i / 4
            p = base + d * lean * t * t * 2.2 + Vector((0, 0, L * t))
            p += Vector((-d.y, d.x, 0)) * 0.05 * math.sin(t * 5 + k)
            pts.append(p)
        w = 0.07 + 0.02 * (k % 3)
        D.blade(bm, pts, [w, w * 1.05, w * 0.9, w * 0.6, 0.008], 0.012,
                M["Kelp"], normal=(d.x, d.y, 0))
    return D.finish(bm, obj)


BUILDERS = [
    ("ClamFountain", build_clam_fountain),
    ("HouseShellA", build_house_conch),
    ("HouseShellB", build_house_scallop),
    ("HouseShellC", build_house_nautilus),
    ("CoralPlate", build_coral_plate),
    ("CoralStaghorn", build_coral_staghorn),
    ("CoralBrain", build_coral_brain),
    ("SeaFan", build_sea_fan),
    ("AnemoneClump", build_anemone),
    ("JellyLantern", build_jelly_lantern),
    ("KelpBunting", build_kelp_bunting),
    ("PearlPathStone", build_path_stone),
    ("SeagrassTuft", build_seagrass),
]


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/coralhaven_decor.glb")
    ap.add_argument("--preview-dir", default="")
    args = ap.parse_args(argv)

    D.C.clear_scene()
    mats = D.make_materials()
    pieces = []
    for name, fn in BUILDERS:
        o = fn(mats)
        o.location = (0, 0, 0)
        D.report(o)
        pieces.append(o)
    out = D.export_glb(pieces, args.out)
    print(f"Exported {os.path.basename(out)} ({os.path.getsize(out)} bytes)")

    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        D.studio()
        layout = {
            "ClamFountain": (0.0, 0.0),
            "HouseShellA": (-4.2, 0.4), "HouseShellB": (-4.2, -3.0), "HouseShellC": (-4.2, 3.6),
            "JellyLantern": (3.6, 0.6), "KelpBunting": (0.2, 4.4),
            "CoralPlate": (3.4, -3.2), "CoralStaghorn": (4.8, -3.0), "CoralBrain": (2.2, -3.4),
            "SeaFan": (6.2, -1.6), "AnemoneClump": (6.2, -3.8),
            "PearlPathStone": (2.6, 2.4), "SeagrassTuft": (3.6, 2.8),
        }
        for o in pieces:
            o.location = (*layout[o.name], 0)
        D.show_only(pieces, pieces)
        D.render(os.path.join(pd, "decor-overview.png"), (1.0, -13.0, 8.0), (0.4, 0.2, 0.8), lens=32, res=(1800, 1000))
        for o in pieces:
            D.show_only(pieces, [o])
            lx, ly, _ = o.location
            size = max(o.dimensions)
            d = size * 1.9 + 0.8
            h = o.dimensions.z
            D.render(os.path.join(pd, f"decor-{o.name}.png"), (lx + d * 0.45, ly - d, h * 0.55 + d * 0.35),
                     (lx, ly, h * 0.5), lens=50, res=(800, 700))


if __name__ == "__main__":
    main()

