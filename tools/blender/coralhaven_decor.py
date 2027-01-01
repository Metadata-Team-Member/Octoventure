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


def _s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _finish_vcol(bm, obj, base_srgb, ao_layer, target_foot=None):
    """Centre footprint, drop to z=0, write mesh, and bake smooth COLOR_0 from per-vertex ao_layer."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    dx = -(min(xs) + max(xs)) / 2
    dy = -(min(ys) + max(ys)) / 2
    zmin = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.x += dx
        v.co.y += dy
        v.co.z -= zmin
    if target_foot is not None:
        cur_foot = max(max(abs(v.co.x), abs(v.co.y)) for v in bm.verts)
        if cur_foot > 1e-6:
            sc = target_foot / cur_foot
            for v in bm.verts:
                v.co.x *= sc
                v.co.y *= sc
    bm.verts.ensure_lookup_table()
    aos = [float(v[ao_layer]) for v in bm.verts]
    bm.verts.layers.float.remove(ao_layer)
    me = obj.data
    bm.to_mesh(me)
    bm.free()
    me.update()
    while len(me.color_attributes) > 0:
        me.color_attributes.remove(me.color_attributes[0])
    attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    br, bg, bb = base_srgb
    for i, a in enumerate(aos):
        t = max(0.0, min(1.0, a))
        # Dark saturated crevices (0.18) to bright saturated crests/tips (1.00), never white
        k = 0.18 + 0.82 * t
        attr.data[i].color = (_s2l(br * k), _s2l(bg * k), _s2l(bb * k), 1.0)
    me.color_attributes.active_color = attr
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    print(f"VCOL {obj.name}: n={len(aos)} ao={min(aos):.2f}..{max(aos):.2f}")
    D.drop_unused_material_slots(obj)
    return obj


def _foot(bm, m, r=0.2, seg=12, ao_lay=None, ao_val=0.32):
    before = set(bm.verts)
    D.lathe(bm, [(0.0, 0.0), (r, 0.0), (r * 0.86, 0.055), (0.0, 0.075)], seg, m, smooth=True)
    if ao_lay is not None:
        for v in bm.verts:
            if v not in before:
                v[ao_lay] = ao_val


def _tiered_plate(bm, ao_lay, z, R, ox, oy, thick, phase, seg, rings, body, rim, under, lobes=11, rad_ridges=19):
    """Lush organic table coral plate with scalloped frilly margin, radial corallite ridges,
    subtle dishing, bumpy top relief, and deep AO shading in radial troughs & underside."""
    def edge_mod(a):
        return (
            1.0
            + 0.068 * math.sin(a * lobes + phase)
            + 0.028 * math.cos(a * (lobes - 3) - phase * 1.3)
            + 0.018 * math.sin(a * 4 + phase * 0.7)
        )

    def ruffle_z(a, rr):
        # Frilly ruffled outer margin waves
        return (
            (0.032 * math.sin(a * lobes + phase) + 0.016 * math.cos(a * (lobes + 4) - phase))
            * (rr ** 2.4)
        )

    def ridge_h(a, rr):
        # Radial corallite ridges fanning out from centre with delicate bumpy nodules
        w = 0.5 + 0.5 * math.cos(a * rad_ridges + phase * 0.8 + 0.35 * math.sin(rr * 5.0 + a * 3.0))
        w = w ** 1.7
        nodule = 0.5 + 0.5 * math.sin(rr * 24.0 + a * 7.0 + phase)
        env = math.sin(min(1.0, rr) * math.pi) ** 0.75
        return w * (0.72 + 0.28 * nodule) * env

    top_c = bm.verts.new((ox, oy, z + 0.01))
    top_c[ao_lay] = 0.42
    bot_c = bm.verts.new((ox, oy, z - thick * 1.35))
    bot_c[ao_lay] = 0.14

    tops, bots = [], []
    for ri in range(1, rings + 1):
        rr = ri / rings
        rt, rb = [], []
        for j in range(seg):
            a = TAU * j / seg
            em = edge_mod(a)
            rad = R * rr * (1.0 + (em - 1.0) * (rr ** 1.25))
            x = ox + math.cos(a) * rad
            y = oy + math.sin(a) * rad * 0.94
            dish = 0.095 * (rr ** 1.85) * R
            rh = ridge_h(a, rr)
            rf = ruffle_z(a, rr)
            zt = z + dish + 0.044 * rh + rf
            th = thick * (1.05 - 0.62 * (rr ** 0.9))
            zb = zt - max(0.016, th) - 0.014 * (1.0 - rr)
            vt = bm.verts.new((x, y, zt))
            # AO: troughs dark (0.34), radial ridges bright (0.82), scalloped outer growing edge brightest (0.98)
            vt[ao_lay] = min(1.0, 0.34 + 0.44 * rh + 0.26 * (rr ** 2.2))
            vb = bm.verts.new((x, y, zb))
            vb[ao_lay] = 0.14 + 0.26 * (rr ** 1.8)
            rt.append(vt)
            rb.append(vb)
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
        for ri in range(rings - 1):
            m = rim if ri >= rings - 2 else body
            face((tops[ri][j], tops[ri + 1][j], tops[ri + 1][k], tops[ri][k]), m)
            face((bots[ri][k], bots[ri + 1][k], bots[ri + 1][j], bots[ri][j]), under)
        # Bevelled rounded outer rim connecting top & bottom
        face((tops[-1][j], bots[-1][j], bots[-1][k], tops[-1][k]), rim)


def build_coral_plate(mats):
    """CoralPlate: lush 3-tier table Acropora. Fluted gnarled stalk supporting three
    overlapping ruffled, scalloped plates with prominent radial corallite ridges and AO shading."""
    obj, M = D.new_piece("CoralPlate", mats)
    bm = bmesh.new()
    ao_lay = bm.verts.layers.float.new("ao")
    body, rim, under = M["CoralOrange"], M["SandBed"], M["CoralWarmDk"]

    # Fluted gnarled central stalk with root buttresses
    seg_s, rings_s = 18, 8
    stalk_rows = []
    for ri in range(rings_s + 1):
        t = ri / rings_s
        z = t * 0.56
        base_r = 0.20 * (1.0 - t) ** 2.2 + 0.088 + 0.035 * (t ** 2.5)
        row = []
        for j in range(seg_s):
            a = TAU * j / seg_s
            flute = 1.0 + 0.14 * math.sin(a * 6 + t * 2.2) * (1.0 - 0.5 * t)
            r = base_r * flute
            ox = 0.025 * math.sin(t * math.pi)
            oy = -0.015 * math.sin(t * math.pi * 1.3)
            v = bm.verts.new((ox + math.cos(a) * r, oy + math.sin(a) * r, z))
            v[ao_lay] = 0.22 + 0.25 * t + 0.08 * math.sin(a * 6 + t * 2.2)
            row.append(v)
        stalk_rows.append(row)
    for ri in range(rings_s):
        for j in range(seg_s):
            k = (j + 1) % seg_s
            f = bm.faces.new((stalk_rows[ri][j], stalk_rows[ri][k], stalk_rows[ri + 1][k], stalk_rows[ri + 1][j]))
            f.material_index = under if ri < 3 else body
            f.smooth = True
    bc = bm.verts.new((0, 0, 0))
    bc[ao_lay] = 0.15
    for j in range(seg_s):
        k = (j + 1) % seg_s
        f = bm.faces.new((bc, stalk_rows[0][k], stalk_rows[0][j]))
        f.material_index = under

    # 3 overlapping scalloped ruffled tiers (keeps exact ~1.73x0.68x1.59 bounding footprint)
    _tiered_plate(bm, ao_lay, 0.54, 0.80, 0.00, 0.00, 0.048, 0.0, 72, 11, body, rim, under, lobes=10, rad_ridges=24)
    _tiered_plate(bm, ao_lay, 0.33, 0.50, 0.15, -0.08, 0.042, 1.4, 52, 8, body, rim, under, lobes=8, rad_ridges=16)
    _tiered_plate(bm, ao_lay, 0.18, 0.33, -0.18, 0.11, 0.036, 2.7, 40, 6, body, rim, under, lobes=7, rad_ridges=12)
    return _finish_vcol(bm, obj, (1.0, 0.18, 0.65), ao_lay, target_foot=0.8627469540)


def build_coral_staghorn(mats):
    """CoralStaghorn: smooth branching antler Acropora colony with rounded cylindrical limbs,
    hemispherical growing tips, radial corallite nubs, and crotch-to-tip AO shading."""
    obj, M = D.new_piece("CoralStaghorn", mats)
    bm = bmesh.new()
    ao_lay = bm.verts.layers.float.new("ao")
    body, tip, dark = M["CoralPink"], M["CoralSun"], M["CoralWarmDk"]
    rng = random.Random(17)

    # Organic encrusted holdfast mound
    seg_b, rings_b = 16, 4
    brows = []
    for ri in range(rings_b + 1):
        t = ri / rings_b
        psi = t * math.pi * 0.5
        row = []
        for j in range(seg_b):
            a = TAU * j / seg_b
            wob = 1.0 + 0.14 * math.sin(a * 5 + 0.7) + 0.08 * math.cos(a * 3 - 0.5)
            r = 0.22 * math.sin(psi) * wob
            z = 0.095 * math.cos(psi)
            v = bm.verts.new((math.cos(a) * r, math.sin(a) * r, z))
            v[ao_lay] = 0.22 + 0.16 * (1.0 - t)
            row.append(v)
        brows.append(row)
    top_b = bm.verts.new((0, 0, 0.10))
    top_b[ao_lay] = 0.38
    bot_b = bm.verts.new((0, 0, 0.0))
    bot_b[ao_lay] = 0.16
    for j in range(seg_b):
        k = (j + 1) % seg_b
        bm.faces.new((top_b, brows[1][j], brows[1][k])).material_index = dark
        bm.faces.new((bot_b, brows[-1][k], brows[-1][j])).material_index = dark
        for ri in range(1, rings_b):
            f = bm.faces.new((brows[ri][j], brows[ri][k], brows[ri + 1][k], brows[ri + 1][j]))
            f.material_index = dark
            f.smooth = True

    def smooth_limb(pts, radii, aos, seg, mat_idx, dome_tip=True):
        n = len(pts)
        rings = []
        for i, p in enumerate(pts):
            t_vec = (pts[1] - p) if i == 0 else ((p - pts[i - 1]) if i == n - 1 else (pts[i + 1] - pts[i - 1]))
            side, up = CF._frame(t_vec)
            r = radii[i]
            ring = []
            for j in range(seg):
                a = TAU * j / seg
                q = p + side * (math.cos(a) * r) + up * (math.sin(a) * r)
                vt = bm.verts.new(q)
                vt[ao_lay] = aos[i]
                ring.append(vt)
            rings.append(ring)
        for i in range(n - 1):
            a_r, b_r = rings[i], rings[i + 1]
            for j in range(seg):
                k = (j + 1) % seg
                try:
                    f = bm.faces.new((a_r[j], a_r[k], b_r[k], b_r[j]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass
        if dome_tip:
            # Smooth 2-ring hemispherical rounded antler tip
            t_end = (pts[-1] - pts[-2]).normalized()
            side, up = CF._frame(t_end)
            r_end = radii[-1]
            mid_ring = []
            for j in range(seg):
                a = TAU * j / seg
                q = pts[-1] + t_end * (r_end * 0.62) + (side * math.cos(a) + up * math.sin(a)) * (r_end * 0.76)
                vt = bm.verts.new(q)
                vt[ao_lay] = min(1.0, aos[-1] + 0.06)
                mid_ring.append(vt)
            tip_v = bm.verts.new(pts[-1] + t_end * (r_end * 1.05))
            tip_v[ao_lay] = 1.0
            for j in range(seg):
                k = (j + 1) % seg
                try:
                    f1 = bm.faces.new((rings[-1][j], rings[-1][k], mid_ring[k], mid_ring[j]))
                    f1.material_index = tip
                    f1.smooth = True
                    f2 = bm.faces.new((mid_ring[j], mid_ring[k], tip_v))
                    f2.material_index = tip
                    f2.smooth = True
                except ValueError:
                    pass

    def grow(p0, d, L, r, level, ao0, phase):
        d = Vector(d).normalized()
        steps = 4 if level > 0 else 3
        seg = 8 if level == 2 else (7 if level == 1 else 6)
        pts = [Vector(p0)]
        dirs = [d]
        cur = Vector(p0)
        cd = d.copy()
        for s in range(steps):
            cd = (cd + Vector((0, 0, 0.24)) + Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), 0))).normalized()
            cur = cur + cd * (L / steps)
            pts.append(cur.copy())
            dirs.append(cd.copy())
        r_end = r * (0.68 if level > 0 else 0.50)
        radii = [r + (r_end - r) * (i / steps) for i in range(steps + 1)]
        ao1 = min(0.96, ao0 + (0.22 if level > 0 else 0.30))
        aos = [ao0 + (ao1 - ao0) * (i / steps) for i in range(steps + 1)]
        smooth_limb(pts, radii, aos, seg, body if level > 0 else tip, dome_tip=(level == 0))

        # Short radial corallite nubs along primary & secondary antlers
        if level >= 1:
            for si in range(1, steps):
                side, up = CF._frame(dirs[si])
                for nb in range(2):
                    ang = phase + si * 2.1 + nb * math.pi + rng.uniform(-0.4, 0.4)
                    nd = (side * math.cos(ang) + up * math.sin(ang) + dirs[si] * 0.65).normalized()
                    nr = radii[si] * 0.42
                    nl = radii[si] * rng.uniform(1.3, 1.9)
                    p_start = pts[si] - nd * (nr * 0.2)
                    p_mid = p_start + nd * (nl * 0.6)
                    p_end = p_start + nd * nl
                    smooth_limb([p_start, p_mid, p_end], [nr, nr * 0.78, nr * 0.46],
                                [aos[si] * 0.85, aos[si], min(1.0, aos[si] + 0.16)], 5, tip, dome_tip=True)

        if level == 0:
            return
        nch = 2 if level == 1 else rng.choice([2, 3])
        side, up = CF._frame(dirs[-1])
        base_a = rng.uniform(0, TAU)
        for c in range(nch):
            a = base_a + TAU * c / nch + rng.uniform(-0.28, 0.28)
            out = side * math.cos(a) + up * math.sin(a)
            spread = 1.05 if level == 2 else 0.82
            nd = (dirs[-1] * 1.0 + out * spread + Vector((0, 0, 0.30))).normalized()
            grow(pts[-1] - dirs[-1] * (r_end * 0.35), nd, L * rng.uniform(0.62, 0.74),
                 r_end * rng.uniform(0.84, 0.94), level - 1, ao1 * 0.88, phase + c * 1.7)

    roots = [
        ((0.08, 0.03, 0.05), (0.85, 0.32, 0.85), 0.44, 0.058),
        ((-0.07, 0.05, 0.05), (-0.78, 0.48, 0.86), 0.43, 0.055),
        ((-0.02, -0.08, 0.05), (-0.12, -0.88, 0.82), 0.42, 0.055),
        ((0.06, -0.06, 0.05), (0.62, -0.65, 0.88), 0.40, 0.050),
        ((0.00, 0.02, 0.06), (0.06, 0.10, 1.00), 0.40, 0.056),
    ]
    for k, (p0, d, L, r) in enumerate(roots):
        grow(p0, d, L, r, 2, 0.30, k * 1.9)
    return _finish_vcol(bm, obj, (1.0, 0.26, 0.30), ao_lay, target_foot=0.5822640657)


def build_coral_brain(mats):
    """CoralBrain: high-detail Platygyra/Diploria meandering brain coral dome.
    A dense concentric-mapped grid (N=56, ~6.4k tris) carved with deep steep-walled
    labyrinthine valleys, plump notched ridges, and rich groove-to-ridge AO vertex colours."""
    obj, M = D.new_piece("CoralBrain", mats)
    bm = bmesh.new()
    ao_lay = bm.verts.layers.float.new("ao")
    ridge, groove, mid = M["CoralSun"], M["LimeDeep"], M["SandBed"]
    RX, RY, RZ = 0.64, 0.58, 0.48
    N = 62

    def warp(x, y):
        # Smooth organic domain warp creating tight Platygyra/Diploria labyrinth meanders
        wx = x + 0.26 * math.sin(3.1 * y + 0.5) + 0.14 * math.cos(4.6 * x - 2.8 * y + 1.2)
        wy = y + 0.25 * math.cos(3.3 * x - 0.4) + 0.13 * math.sin(4.1 * y + 3.0 * x - 0.7)
        return wx, wy

    def field(x, y):
        wx, wy = warp(x, y)
        w1 = math.sin(16.5 * wy + 2.8 * math.sin(3.8 * wx + 0.4))
        w2 = math.sin(14.5 * (0.60 * wx - 0.80 * wy) + 2.2 * math.cos(3.5 * wy - 0.9))
        blend = 0.5 + 0.5 * math.sin(2.6 * x - 2.3 * y + 0.3)
        return w1 * (0.68 + 0.32 * blend) + w2 * (0.32 - 0.32 * blend) * 0.90

    def relief(x, y):
        # Deep narrow steep-walled valleys (0) separated by plump rounded ridges (1)
        f = abs(field(x, y))
        r = min(1.0, f * 1.48)
        r = r * r * (3.0 - 2.0 * r)
        # Subtle fine septal cross-notches along the ridge shoulders
        sept = 0.06 * math.sin(28.0 * x + 19.0 * y) * r * (1.0 - 0.35 * r)
        return max(0.0, min(1.0, r + sept))

    def surface(u, v):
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
        rad = math.sqrt(d2)
        # Gently organic boulder outline so it isn't a mathematical circle
        lobing = 1.0 + 0.035 * math.sin(math.atan2(y, x) * 5 + 0.4)
        base_z = RZ * (max(0.0, 1.0 - d2) ** 0.54)
        rel = relief(x, y)
        # Fade groove depth smoothly right at the seabed skirt
        fade = min(1.0, max(0.0, (1.0 - rad) * 6.5)) * 0.85 + 0.15
        # Displace along outward dome normal for deep undercut-looking brain grooves
        depth = 0.088 * (rel - 0.42) * fade
        nx, ny = x * 0.7, y * 0.7
        nz = math.sqrt(max(0.05, 1.0 - 0.49 * d2))
        px = (x * RX * lobing) + nx * depth
        py = (y * RY * lobing) + ny * depth
        pz = max(0.015, base_z + nz * depth)
        return (px, py, pz), rel, rad

    grid = []
    for i in range(N + 1):
        row = []
        for j in range(N + 1):
            u = -1.0 + 2.0 * i / N
            v = -1.0 + 2.0 * j / N
            co, rel, rad = surface(u, v)
            vt = bm.verts.new(co)
            # Strong groove-to-ridge AO: deep dark valleys (0.04) -> bright crests (1.0)
            # Slight darkening near the sand contact skirt
            skirt_ao = 0.65 + 0.35 * (1.0 - rad ** 3)
            vt[ao_lay] = max(0.02, min(1.0, (rel ** 1.45) * skirt_ao))
            row.append(vt)
        grid.append(row)

    for i in range(N):
        for j in range(N):
            vs = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            avg_ao = sum(v[ao_lay] for v in vs) * 0.25
            f.material_index = ridge if avg_ao > 0.62 else (mid if avg_ao > 0.26 else groove)
            f.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()

    # Skirt down to seabed + bottom cap
    border = []
    for i in range(N):
        border.append(grid[i][0])
    for j in range(N):
        border.append(grid[N][j])
    for i in range(N, 0, -1):
        border.append(grid[i][N])
    for j in range(N, 0, -1):
        border.append(grid[0][j])
    low = []
    for v in border:
        lv = bm.verts.new((v.co.x * 0.96, v.co.y * 0.96, 0.0))
        lv[ao_lay] = 0.14
        low.append(lv)
    nb = len(border)
    for k in range(nb):
        m = (k + 1) % nb
        try:
            f = bm.faces.new((border[k], low[k], low[m], border[m]))
            f.material_index = groove
            f.smooth = True
        except ValueError:
            pass
    c = bm.verts.new((0, 0, 0))
    c[ao_lay] = 0.10
    for k in range(nb):
        try:
            f = bm.faces.new((c, low[(k + 1) % nb], low[k]))
            f.material_index = groove
        except ValueError:
            pass
    return _finish_vcol(bm, obj, (0.58, 0.20, 1.0), ao_lay, target_foot=0.6383693814)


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
    """AnemoneClump: three lush bubble-tip sea anemones with pleated fleshy columns,
    recessed oral discs, and smooth curving tentacles ending in cute bulbous rounded tips."""
    obj, M = D.new_piece("AnemoneClump", mats)
    bm = bmesh.new()
    ao_lay = bm.verts.layers.float.new("ao")
    col, mouth, tip = M["CoralFoam"], M["CoralFoamDk"], M["CoralSun"]
    spots = [(0.0, 0.0, 1.0), (0.42, 0.22, 0.74), (-0.36, 0.26, 0.64)]

    for (cx, cy, sc) in spots:
        # Pleated fleshy column
        seg_c = 14
        prof = [
            (0.18 * sc, 0.00, 0.22),
            (0.16 * sc, 0.09 * sc, 0.34),
            (0.18 * sc, 0.18 * sc, 0.44),
            (0.22 * sc, 0.25 * sc, 0.52),
            (0.19 * sc, 0.26 * sc, 0.36),
            (0.08 * sc, 0.24 * sc, 0.18),
        ]
        c_rows = []
        for (pr, pz, pao) in prof:
            row = []
            for j in range(seg_c):
                a = TAU * j / seg_c
                pleat = 1.0 + 0.06 * math.sin(a * 7 + cx * 4)
                vt = bm.verts.new((cx + math.cos(a) * pr * pleat, cy + math.sin(a) * pr * pleat, pz))
                vt[ao_lay] = pao
                row.append(vt)
            c_rows.append(row)
        for ri in range(len(c_rows) - 1):
            for j in range(seg_c):
                k = (j + 1) % seg_c
                f = bm.faces.new((c_rows[ri][j], c_rows[ri][k], c_rows[ri + 1][k], c_rows[ri + 1][j]))
                f.material_index = mouth if ri >= 4 else col
                f.smooth = True
        mc = bm.verts.new((cx, cy, 0.225 * sc))
        mc[ao_lay] = 0.12
        bc = bm.verts.new((cx, cy, 0.0))
        bc[ao_lay] = 0.14
        for j in range(seg_c):
            k = (j + 1) % seg_c
            bm.faces.new((mc, c_rows[-1][j], c_rows[-1][k])).material_index = mouth
            bm.faces.new((bc, c_rows[0][k], c_rows[0][j])).material_index = col

        # Two dense rings of smooth, curving, bulbous bubble-tip tentacles
        rings = [
            (11 if sc > 0.9 else 9, 0.175, 0.29, 0.17),
            (7 if sc > 0.9 else 6, 0.105, 0.17, 0.21),
        ]
        for ring_i, (cnt, rad, reach, hgt) in enumerate(rings):
            for k in range(cnt):
                a = TAU * k / cnt + cx * 3.1 + ring_i * 0.42
                ca, sa = math.cos(a), math.sin(a)
                wob = 0.035 * math.sin(k * 2.3 + cx * 5.0)
                swirl = 0.03 * math.cos(k * 1.7 + ring_i)
                sx, sy = -sa, ca
                base = Vector((cx + ca * rad * sc, cy + sa * rad * sc, 0.245 * sc))
                pts, rads, aos = [], [], []
                for st in range(7):
                    u = st / 6.0
                    rr_u = (reach + wob) * (u ** 0.92) * sc
                    zz_u = hgt * (math.sin(u * math.pi * 0.76) * 1.06) * sc
                    sw_u = swirl * math.sin(u * math.pi) * 1.6 * sc
                    pts.append(base + Vector((ca * rr_u + sx * sw_u, sa * rr_u + sy * sw_u, zz_u)))
                    # Smooth taper + cute bulbous bubble-tip swell near u=0.83
                    bulb = 0.012 * math.exp(-((u - 0.83) / 0.14) ** 2)
                    rads.append((0.025 * (1.0 - 0.42 * u) + bulb) * sc)
                    aos.append(0.24 + 0.76 * (u ** 0.85))
                tseg = 6
                trings = []
                for pi, p in enumerate(pts):
                    tv = (pts[1] - p) if pi == 0 else ((p - pts[pi - 1]) if pi == len(pts) - 1 else (pts[pi + 1] - pts[pi - 1]))
                    side, up = CF._frame(tv)
                    tr = []
                    for j in range(tseg):
                        ta = TAU * j / tseg
                        vt = bm.verts.new(p + (side * math.cos(ta) + up * math.sin(ta)) * rads[pi])
                        vt[ao_lay] = aos[pi]
                        tr.append(vt)
                    trings.append(tr)
                for pi in range(len(pts) - 1):
                    for j in range(tseg):
                        jn = (j + 1) % tseg
                        f = bm.faces.new((trings[pi][j], trings[pi][jn], trings[pi + 1][jn], trings[pi + 1][j]))
                        f.material_index = tip if pi >= 2 else col
                        f.smooth = True
                # Rounded end cap
                t_dir = (pts[-1] - pts[-2]).normalized()
                cap_v = bm.verts.new(pts[-1] + t_dir * (rads[-1] * 0.9))
                cap_v[ao_lay] = 1.0
                for j in range(tseg):
                    jn = (j + 1) % tseg
                    f = bm.faces.new((trings[-1][j], trings[-1][jn], cap_v))
                    f.material_index = tip
                    f.smooth = True
    return _finish_vcol(bm, obj, (0.05, 0.85, 0.88), ao_lay, target_foot=0.7140243649)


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



def _export_decor_glb(objs, out_path):
    import bpy, json, struct
    for o in bpy.context.scene.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = objs[0]
    out_path = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_copyright="Octoventure",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_cameras=False,
        export_lights=False,
    )
    with open(out_path, "rb") as f:
        data = f.read()
    jlen, jtype = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
    gltf["asset"] = {"version": "2.0", "generator": "Octoventure", "copyright": "Octoventure"}
    gltf.pop("extras", None)
    for k in ("nodes", "meshes", "materials", "scenes"):
        for item in gltf.get(k, []):
            item.pop("extras", None)
    bin_chunk = data[20 + jlen:]
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js += b" " * ((4 - (len(js) % 4)) % 4)
    total = 12 + 8 + len(js) + len(bin_chunk)
    out = bytearray(struct.pack("<III", 0x46546C67, 2, total))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + bin_chunk
    with open(out_path, "wb") as f:
        f.write(out)
    return out_path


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
    out = _export_decor_glb(pieces, args.out)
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

