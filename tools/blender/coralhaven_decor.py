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
def build_coral_plate(mats):
    """CoralPlate: tiered table coral, wide flat plates (one material)."""
    obj, M = D.new_piece("CoralPlate", mats)
    bm = bmesh.new()
    m = M["CoralOrange"]
    D.lathe(bm, [(0.0, 0.0), (0.20, 0.0), (0.14, 0.16), (0.13, 0.34), (0.0, 0.36)], 6, m, smooth=False)
    tiers = [(0.30, 0.80, 0.0, 0.0), (0.62, 0.52, 0.10, -0.06), (0.86, 0.30, -0.06, 0.05)]
    seg = 10
    for (z, R, ox, oy) in tiers:
        top, bot = [], []
        for (rr, dz) in [(0.0, 0.05), (1.0, 0.0)]:
            rt, rb = [], []
            for j in range(seg):
                a = TAU * j / seg
                wob = 1 + 0.10 * math.sin(a * 3 + z * 7) + 0.05 * math.cos(a * 5)
                x = ox + math.cos(a) * R * rr * wob
                y = oy + math.sin(a) * R * rr * wob * 0.9
                zt = z + dz + 0.05 * rr * rr * math.sin(a * 2 + z)
                rt.append((x, y, zt))
                rb.append((x, y, zt - 0.06 + 0.03 * rr))
            top.append(rt)
            bot.append(rb)
        D.solid_grid(bm, top, bot, m, m, m, False)
    return D.finish(bm, obj)


def branch(bm, p0, direction, length, r0, r1, mat, seg=5, bend=(0, 0, 0), steps=3):
    d = Vector(direction).normalized()
    b = Vector(bend)
    pts, radii = [], []
    for k in range(steps + 1):
        t = k / steps
        pts.append(Vector(p0) + d * length * t + b * (t * t))
        radii.append(r0 + (r1 - r0) * t)
    D.sweep(bm, pts, radii, seg=seg, mat=mat, cap_end=r1 > 0.012)
    return Vector(pts[-1]), (Vector(pts[-1]) - Vector(pts[-2])).normalized()


def build_coral_staghorn(mats):
    """CoralStaghorn: branching antler coral (one material)."""
    obj, M = D.new_piece("CoralStaghorn", mats)
    bm = bmesh.new()
    m = M["CoralLav"]
    D.lathe(bm, [(0.0, 0.0), (0.22, 0.0), (0.18, 0.08), (0.0, 0.10)], 7, m, smooth=False)
    arms = [
        ((0.9, 0.2, 0.8), 0.55, (0.1, 0, 0.1)),
        ((-0.8, 0.35, 0.9), 0.60, (-0.1, 0, 0.1)),
        ((0.1, -0.9, 0.85), 0.52, (0, -0.1, 0.1)),
        ((-0.2, 0.8, 1.0), 0.45, (0, 0.1, 0.05)),
        ((0.0, 0.0, 1.0), 0.42, (0.05, 0, 0)),
    ]
    for k, (d, L, bend) in enumerate(arms):
        start = Vector((0, 0, 0.06 + 0.06 * (k % 3)))
        end, ed = branch(bm, start, d, L, 0.08, 0.045, m, seg=4, bend=bend)
        base = Vector(d).normalized()
        side = base.cross(Vector((0, 0, 1)))
        if side.length < 1e-3:
            side = Vector((1, 0, 0))
        side.normalize()
        for s in (-1, 1):
            fd = (ed + side * s * 0.7 + Vector((0, 0, 0.35))).normalized()
            branch(bm, end - ed * 0.02, fd, 0.30 + 0.05 * ((k + s) % 2), 0.042, 0.012, m, seg=3,
                   bend=(0, 0, 0.06), steps=2)
    return D.finish(bm, obj)


def build_coral_brain(mats):
    """CoralBrain: dome with meandering ridges (one material)."""
    obj, M = D.new_piece("CoralBrain", mats)
    bm = bmesh.new()
    m = M["CoralSun"]
    seg = 20
    rings_n = 6
    rings = []
    for i in range(rings_n + 1):
        psi = (i / rings_n) * math.pi / 2
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            groove = math.sin(a * 7 + 2.2 * math.sin(psi * 5.0) + 1.3 * math.sin(a * 3 + psi * 2))
            ridge = 0.045 * groove * math.sin(psi) ** 0.5
            rr = (0.62 * math.sin(psi) + ridge) if i < rings_n else 0.0
            z = 0.50 * math.cos(psi) + (0.03 * groove if i < rings_n else 0.03)
            if i == 0:
                z = 0.0
                rr = 0.60
            ring.append((rr * math.cos(a) * 1.08, rr * math.sin(a) * 0.95, max(z, 0.0)))
        rings.append(ring)
    D.loft(bm, rings, m, close=True, cap_start=True, smooth=True)
    return D.finish(bm, obj)


def build_sea_fan(mats):
    """SeaFan: flat gorgonian fan with branching lattice."""
    obj, M = D.new_piece("SeaFan", mats)
    bm = bmesh.new()
    m = M["CoralPink"]
    D.lathe(bm, [(0.0, 0.0), (0.16, 0.0), (0.10, 0.06), (0.05, 0.10)], 6, m, smooth=False)
    D.sweep(bm, [(0, 0, 0.05), (0, 0.01, 0.30)], [0.05, 0.035], seg=3, mat=m)
    hub = Vector((0, 0, 0.30))
    nrib = 7
    span = math.radians(150)
    rib_pts = []
    for k in range(nrib):
        a = math.pi / 2 - span / 2 + span * k / (nrib - 1)
        L = 0.95 + 0.10 * math.cos((k - 4) * 0.8)
        d = Vector((math.cos(a), 0.0, math.sin(a)))
        wob = Vector((0, 0.03 * math.sin(k * 1.7), 0))
        D.sweep(bm, [hub, hub + d * L * 0.5 + wob, hub + d * L], [0.030, 0.022, 0.010], seg=3, mat=m)
        rib_pts.append((d, L))
    for frac in (0.45, 0.75):
        pts = [hub + d * L * frac + Vector((0, 0.012 * math.sin(k * 2.0), 0)) for k, (d, L) in enumerate(rib_pts)]
        D.sweep(bm, pts, 0.016, seg=3, mat=m)
    # thin membrane behind the lattice keeps the fan readable at distance
    rows_t, rows_b = [], []
    for frac in (0.0, 0.5, 1.0):
        rt, rb = [], []
        for (d, L) in rib_pts:
            p = hub + d * (0.02 + (L - 0.02) * frac)
            rt.append((p.x, 0.022, p.z))
            rb.append((p.x, 0.034, p.z))
        rows_t.append(rt)
        rows_b.append(rb)
    D.solid_grid(bm, rows_t, rows_b, m, m, m, True)
    return D.finish(bm, obj)


def tentacle(bm, base, tip, r, mat, seg=3):
    """Open tapered tentacle (no start cap) ending in a point."""
    D.sweep(bm, [base, tip], [r, 0.0], seg=seg, mat=mat, cap_start=False, cap_end=False)


def build_anemone(mats):
    """AnemoneClump: three anemones with waving tentacles (one material, under 300 tris)."""
    obj, M = D.new_piece("AnemoneClump", mats)
    bm = bmesh.new()
    m = M["CoralFoam"]
    spots = [(0.0, 0.0, 1.0), (0.42, 0.22, 0.72), (-0.36, 0.26, 0.62)]
    for (cx, cy, sc) in spots:
        D.lathe(bm, [(0.0, 0.0), (0.20 * sc, 0.0), (0.17 * sc, 0.12 * sc), (0.25 * sc, 0.34 * sc),
                     (0.08 * sc, 0.36 * sc)], 7, m, smooth=True, cx=cx, cy=cy)
        cnt = 8 if sc > 0.9 else 6
        for k in range(cnt):
            a = TAU * k / cnt + cx * 3
            base = Vector((cx + math.cos(a) * 0.17 * sc, cy + math.sin(a) * 0.17 * sc, 0.32 * sc))
            sway = 0.07 * math.sin(k * 2.1 + cx * 5)
            tip = base + Vector((math.cos(a) * (0.30 * sc + sway), math.sin(a) * (0.30 * sc + sway), 0.36 * sc))
            tentacle(bm, base, tip, 0.036 * sc, m)
        for k in range(2):
            a = TAU * k / 2 + 0.5
            base = Vector((cx + math.cos(a) * 0.05 * sc, cy + math.sin(a) * 0.05 * sc, 0.34 * sc))
            tip = base + Vector((math.cos(a) * 0.07 * sc, math.sin(a) * 0.07 * sc, 0.30 * sc))
            tentacle(bm, base, tip, 0.03 * sc, m)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- JellyLantern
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

