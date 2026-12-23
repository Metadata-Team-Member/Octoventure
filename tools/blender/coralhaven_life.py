"""Coralhaven Phase 4 reef-life pack: ambient Ningaloo creatures.

Exports src/assets/models/coralhaven_life.glb with eight named mesh objects:
  - WhaleShark : ~9 m whale shark, broad flat head, white spots and stripes, ridged back
  - MantaRay   : manta with wide swept wings, cephalic fins and a thin tail
  - SeaTurtle  : green turtle with domed shell, flippers and head
  - MoonJelly  : translucent-looking moon jelly bell with short fringe and oral arms
  - Clownfish  : small orange clownfish with three pale bands
  - BlueTang   : blue tang with dark palette marking and yellow tail
  - Pufferfish : pufferfish with short spines, pale belly
  - Seahorse   : upright seahorse with horse-like snout, belly ridges, curled tail

Every creature is ONE mesh object (no rigs, no child nodes). Swimmers face -Y in
Blender (-> +Z forward in Three.js). Origin: footprint centred, lowest point on Z=0
(belly or fin tip), so code lifts a slot to its swimming height. Flat material slots,
no textures; GlowJelly is the only emissive material (moon jelly bell).

Sizes are in game units (the player octopus is ~0.5 m across, shell-homes ~2 m wide).

Usage:
  blender --background --python tools/blender/coralhaven_life.py -- \
    --out src/assets/models/coralhaven_life.glb \
    --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Euler, Vector  # noqa: E402
import coralhaven_decor_common as D  # noqa: E402

TAU = math.tau


def blob(bm, center, radii, mat, seg=8, rings=5, rot=(0, 0, 0)):
    return D.ellipsoid(bm, center, radii, rot=rot, mat=mat, seg=seg, rings=rings, smooth=True)


def eye_pair(bm, M, x, y, z, r=0.05, seg=6):
    for s in (-1, 1):
        blob(bm, (s * x, y, z), (r, r, r), M["Nacre"], seg=seg, rings=4)
        blob(bm, (s * (x + r * 0.35), y - r * 0.1, z), (r * 0.55, r * 0.55, r * 0.55), M["LimeDeep"], seg=seg, rings=4)


def body_loft(bm, stations, seg, mat_fn, up_hint=(0, 0, 1)):
    """stations: list of (y, z_center, half_width, half_height). Body runs along Y, head at -Y."""
    pts = [(0, y, z) for (y, z, hw, hh) in stations]
    radii = [(hw, hh) for (y, z, hw, hh) in stations]
    return D.sweep(bm, pts, radii, seg=seg, mat=0, up_hint=up_hint, mat_fn=mat_fn)


def fin(bm, outline, thick, mat, normal=(0, 0, 1)):
    """Flat fin from a closed outline of 3D points, extruded along normal."""
    n = Vector(normal).normalized() * (thick * 0.5)
    top = [Vector(p) + n for p in outline]
    bot = [Vector(p) - n for p in outline]
    tv = [bm.verts.new(p) for p in top]
    bv = [bm.verts.new(p) for p in bot]
    for verts, flip in ((tv, False), (bv, True)):
        try:
            f = bm.faces.new(verts[::-1] if flip else verts)
            f.material_index = mat
            f.smooth = False
        except ValueError:
            pass
    m = len(outline)
    for i in range(m):
        k = (i + 1) % m
        try:
            f = bm.faces.new((tv[i], bv[i], bv[k], tv[k]))
            f.material_index = mat
            f.smooth = False
        except ValueError:
            pass


# ----------------------------------------------------------------------------- WhaleShark
def build_whale_shark(mats):
    obj, M = D.new_piece("WhaleShark", mats)
    bm = bmesh.new()
    top, bot, belly = M["WhaleGreyDk"], M["WhaleGrey"], M["Nacre"]
    L = 9.0
    # y from nose (-4.3) to tail peduncle (3.6)
    stations = [
        (-4.30, 1.05, 0.55, 0.22),
        (-4.05, 1.08, 1.05, 0.36),
        (-3.40, 1.12, 1.25, 0.62),
        (-2.20, 1.18, 1.22, 0.82),
        (-0.80, 1.20, 1.10, 0.86),
        (0.60, 1.18, 0.90, 0.74),
        (1.90, 1.15, 0.62, 0.56),
        (2.90, 1.14, 0.36, 0.40),
        (3.60, 1.14, 0.18, 0.30),
    ]
    seg = 12

    def section(j, a):
        # flattened head: square off the top slightly
        sx, sy = math.cos(a), math.sin(a)
        return sx, sy

    def mat_fn(i, j):
        a = TAU * (j + 0.5) / seg
        up = math.sin(a)
        # stripes: pale bands across the back
        if up < -0.35:
            return belly
        stripe = (i in (3, 5)) and up > 0.0
        if stripe:
            return M["Nacre"]
        return top if up > 0.15 else bot

    pts = [(0, y, z) for (y, z, hw, hh) in stations]
    radii = [(hw, hh) for (y, z, hw, hh) in stations]
    D.sweep(bm, pts, radii, seg=seg, mat=top, section=section, mat_fn=mat_fn)
    # tail: tall crescent, upper lobe longer
    fin(bm, [(0, 3.5, 1.2), (0, 4.35, 2.55), (0, 4.55, 2.45), (0, 4.05, 1.25), (0, 4.35, 0.35),
             (0, 4.15, 0.30), (0, 3.5, 1.0)], 0.10, top, normal=(1, 0, 0))
    # pectoral fins, swept back and down
    for s in (-1, 1):
        fin(bm, [(s * 0.95, -2.3, 0.85), (s * 2.55, -1.1, 0.45), (s * 2.75, -0.75, 0.42),
                 (s * 1.9, -0.9, 0.62), (s * 1.0, -1.4, 0.78)], 0.09, top, normal=(0, 0, 1))
    # dorsal fin
    fin(bm, [(0, 0.2, 1.95), (0, 0.95, 2.65), (0, 1.15, 2.62), (0, 1.25, 1.85)], 0.08, top, normal=(1, 0, 0))
    # second small dorsal and pelvic fins
    fin(bm, [(0, 2.3, 1.6), (0, 2.65, 1.95), (0, 2.8, 1.92), (0, 2.85, 1.5)], 0.06, top, normal=(1, 0, 0))
    for s in (-1, 1):
        fin(bm, [(s * 0.5, 1.2, 0.62), (s * 1.05, 1.75, 0.42), (s * 0.95, 1.95, 0.45), (s * 0.45, 1.7, 0.62)],
            0.06, bot, normal=(0, 0, 1))
    # white spots on the back and flanks
    spots = [(-2.6, 0.55), (-2.0, 0.8), (-1.4, 0.5), (-0.9, 0.85), (-0.3, 0.55), (0.3, 0.8), (0.9, 0.5),
             (1.5, 0.7), (2.1, 0.45), (-3.0, 0.25), (-1.7, 0.15), (-0.5, 0.2), (0.6, 0.15), (1.8, 0.2)]
    for k, (y, side) in enumerate(spots):
        # find station radius by interpolation
        for i in range(len(stations) - 1):
            if stations[i][0] <= y <= stations[i + 1][0]:
                t = (y - stations[i][0]) / (stations[i + 1][0] - stations[i][0])
                z = stations[i][1] + t * (stations[i + 1][1] - stations[i][1])
                hw = stations[i][2] + t * (stations[i + 1][2] - stations[i][2])
                hh = stations[i][3] + t * (stations[i + 1][3] - stations[i][3])
                break
        for s in (-1, 1):
            ang = math.radians(25 + 50 * side)
            x = s * hw * math.cos(ang) * 0.99
            zz = z + hh * math.sin(ang) * 0.99
            blob(bm, (x, y, zz), (0.07, 0.11, 0.07), M["Nacre"], seg=5, rings=3)
    # eyes on the sides of the broad head, mouth line
    for s in (-1, 1):
        blob(bm, (s * 1.12, -3.75, 1.12), (0.07, 0.09, 0.08), M["LimeDeep"], seg=6, rings=4)
    D.sweep(bm, [(-1.0, -4.02, 0.98), (0, -4.32, 0.95), (1.0, -4.02, 0.98)], [0.035, 0.04, 0.035], seg=4,
            mat=M["LimeDeep"])
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- MantaRay
def build_manta(mats):
    obj, M = D.new_piece("MantaRay", mats)
    bm = bmesh.new()
    top, belly = M["ReefBlueDk"], M["Nacre"]
    # half outline from nose around the left wing to the tail root, mirrored
    half = [
        (0.00, -1.55), (-0.55, -1.45), (-1.25, -1.05), (-2.05, -0.45), (-2.60, 0.10),
        (-2.15, 0.42), (-1.40, 0.62), (-0.70, 0.95), (-0.25, 1.25), (0.00, 1.32),
    ]
    outline = half + [(-x, y) for (x, y) in reversed(half[:-1])][1:]
    n = len(outline)

    def thick_at(x, y):
        r = math.hypot(x / 2.6, (y + 0.1) / 1.5)
        return max(0.025, 0.30 * (1 - min(1.0, r)) ** 0.8)

    def ring(scale, zoff, upper):
        pts = []
        for (x, y) in outline:
            t = thick_at(x, y)
            z = 0.36 + (t if upper else -t * 0.55) * scale + zoff
            pts.append((x * scale, -0.1 + (y + 0.1) * scale, z))
        return pts

    top_rings = [ring(0.0 + 1e-3, 0.0, True)]
    # centre point instead of tiny ring
    c_top = (0, -0.1, 0.36 + 0.30)
    rows_top = [[c_top] * n, ring(0.55, 0.0, True), ring(1.0, 0.0, True)]
    rows_bot = [[(0, -0.1, 0.36 - 0.165)] * n, ring(0.55, 0.0, False), ring(1.0, 0.0, False)]
    D.grid_surface(bm, rows_top, top, True, close_u=True)
    D.grid_surface(bm, rows_bot, belly, True, flip=True, close_u=True)
    # rim
    D.grid_surface(bm, [rows_top[-1], rows_bot[-1]], top, False, close_u=True)
    # cephalic fins curling forward
    for s in (-1, 1):
        D.sweep(bm, [(s * 0.42, -1.42, 0.36), (s * 0.50, -1.85, 0.30), (s * 0.40, -2.15, 0.34)],
                [(0.12, 0.05), (0.09, 0.04), (0.04, 0.025)], seg=5, mat=top)
    # thin tail
    D.sweep(bm, [(0, 1.25, 0.36), (0, 2.3, 0.34), (0, 3.3, 0.33)], [0.05, 0.03, 0.008], seg=4, mat=top)
    # eyes on the sides of the head
    for s in (-1, 1):
        blob(bm, (s * 0.58, -1.32, 0.40), (0.07, 0.07, 0.07), M["LimeDeep"], seg=6, rings=4)
    # pale shoulder patches
    for s in (-1, 1):
        blob(bm, (s * 0.55, -0.55, 0.60), (0.28, 0.34, 0.04), belly, seg=8, rings=3)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- SeaTurtle
def build_turtle(mats):
    obj, M = D.new_piece("SeaTurtle", mats)
    bm = bmesh.new()
    shell, skin, belly = M["TurtleOlive"], M["KelpLight"], M["SandBed"]
    # domed carapace
    seg = 14
    rings = []
    prof = [(0.62, 0.22), (0.66, 0.30), (0.58, 0.50), (0.40, 0.64), (0.18, 0.72), (0.0, 0.74)]
    for (r, z) in prof:
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            ring.append((r * math.cos(a) * 0.95, r * math.sin(a) * 1.25, z))
        rings.append(ring)
    D.loft(bm, rings, shell, close=True, cap_start=True, smooth=True,
           mat_fn=lambda i, j: M["Kelp"] if (j % 2 == 0 and i in (1, 2)) else shell)
    # plastron
    D.lathe(bm, [(0.0, 0.12), (0.50, 0.14), (0.60, 0.22)], seg, belly, smooth=True)
    for v in bm.verts[-seg * 3 - 2:]:
        v.co.y *= 1.3
    # head
    blob(bm, (0, -1.02, 0.36), (0.20, 0.27, 0.18), skin, seg=8, rings=5)
    eye_pair(bm, M, 0.15, -1.12, 0.42, r=0.045)
    # front flippers, swept back
    for s in (-1, 1):
        fin(bm, [(s * 0.40, -0.55, 0.26), (s * 1.25, -0.95, 0.20), (s * 1.45, -0.80, 0.20),
                 (s * 1.05, -0.30, 0.24), (s * 0.45, -0.20, 0.26)], 0.06, skin, normal=(0, 0, 1))
        fin(bm, [(s * 0.30, 0.55, 0.24), (s * 0.70, 0.95, 0.20), (s * 0.62, 1.10, 0.20),
                 (s * 0.25, 0.80, 0.24)], 0.05, skin, normal=(0, 0, 1))
    # tail
    D.cone(bm, (0, 0.92, 0.26), 0.07, 0.01, 0.22, rot=(math.pi / 2, 0, 0), mat=skin, seg=5)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- MoonJelly
def build_moon_jelly(mats):
    obj, M = D.new_piece("MoonJelly", mats)
    bm = bmesh.new()
    bell = M["GlowJelly"]
    seg = 16
    r, h = 0.55, 0.36
    prof = [(0.0, h), (r * 0.55, h * 0.90), (r * 0.9, h * 0.52), (r, h * 0.12), (r * 0.97, 0.0),
            (r * 0.86, h * 0.10), (r * 0.45, h * 0.22), (0.0, h * 0.24)]
    D.lathe(bm, prof, seg, bell, smooth=True, cap_bottom=False, cap_top=False,
            r_fn=lambda j, i, rr, z, a: rr * (1 + 0.025 * math.cos(a * 8)) if i in (3, 4) else rr)
    # four pale horseshoe gonads visible through the bell
    for k in range(4):
        a = TAU * k / 4 + math.pi / 4
        D.torus(bm, (math.cos(a) * r * 0.36, math.sin(a) * r * 0.36, h * 0.62), 0.075, 0.022,
                mat=M["Nacre"], maj_seg=8, min_seg=4)
    # short fringe tentacles
    for k in range(12):
        a = TAU * k / 12
        x, y = math.cos(a) * r * 0.9, math.sin(a) * r * 0.9
        L = 0.42 + 0.08 * math.sin(k * 1.7)
        D.sweep(bm, [(x, y, 0.02), (x * 1.04, y * 1.04 + 0.02 * math.sin(k), -L * 0.5),
                     (x * 1.0 + 0.03 * math.sin(k * 2), y * 1.0, -L)], [0.012, 0.009, 0.003], seg=3, mat=bell)
    # frilly oral arms
    for k in range(4):
        a = TAU * k / 4
        x, y = math.cos(a) * r * 0.22, math.sin(a) * r * 0.22
        D.blade(bm, [(x, y, 0.06), (x * 1.6 + 0.03, y * 1.6, -0.22), (x * 1.3 - 0.03, y * 1.3, -0.50)],
                [0.12, 0.17, 0.02], 0.012, M["Nacre"], normal=(math.cos(a), math.sin(a), 0))
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- small fish helpers
def fish_tail(bm, y, z, length, height, thick, mat, fork=0.35):
    h = height * 0.5
    fin(bm, [(0, y, z + 0.05), (0, y + length, z + h), (0, y + length * (1 - fork), z),
             (0, y + length, z - h), (0, y, z - 0.05)], thick, mat, normal=(1, 0, 0))


def build_clownfish(mats):
    obj, M = D.new_piece("Clownfish", mats)
    bm = bmesh.new()
    orange, white = M["CoralOrange"], M["Nacre"]
    stations = [(-0.26, 0.16, 0.025, 0.05), (-0.18, 0.17, 0.055, 0.11), (-0.06, 0.18, 0.07, 0.14),
                (0.06, 0.18, 0.06, 0.125), (0.16, 0.17, 0.035, 0.08), (0.22, 0.17, 0.018, 0.045)]
    seg = 8

    def mat_fn(i, j):
        return white if i in (1, 3) else orange

    body_loft(bm, stations, seg, mat_fn)
    # black edges of the bands: thin dark bands omitted to save tris; bands read by shape/contrast
    fish_tail(bm, 0.21, 0.17, 0.13, 0.17, 0.015, orange, fork=0.25)
    fin(bm, [(0, -0.10, 0.30), (0, 0.02, 0.38), (0, 0.12, 0.34), (0, 0.15, 0.27)], 0.012, orange, normal=(1, 0, 0))
    fin(bm, [(0, 0.02, 0.07), (0, 0.12, 0.0), (0, 0.17, 0.03), (0, 0.15, 0.09)], 0.012, orange, normal=(1, 0, 0))
    for s in (-1, 1):
        fin(bm, [(s * 0.06, -0.08, 0.15), (s * 0.13, -0.02, 0.12), (s * 0.12, 0.02, 0.12), (s * 0.06, 0.0, 0.15)],
            0.008, orange, normal=(0, 0, 1))
    eye_pair(bm, M, 0.045, -0.19, 0.20, r=0.026)
    return D.finish(bm, obj)


def build_blue_tang(mats):
    obj, M = D.new_piece("BlueTang", mats)
    bm = bmesh.new()
    blue, dark, yellow = M["ReefBlue"], M["ReefBlueDk"], M["CoralSun"]
    stations = [(-0.30, 0.20, 0.02, 0.05), (-0.22, 0.21, 0.04, 0.13), (-0.10, 0.22, 0.05, 0.19),
                (0.04, 0.22, 0.048, 0.19), (0.16, 0.21, 0.035, 0.13), (0.24, 0.20, 0.018, 0.05)]
    seg = 8

    def mat_fn(i, j):
        a = TAU * (j + 0.5) / seg
        # dark "palette" marking along the upper flank
        if i in (2, 3) and math.sin(a) > 0.2:
            return dark
        return blue

    body_loft(bm, stations, seg, mat_fn)
    fish_tail(bm, 0.23, 0.20, 0.14, 0.22, 0.014, yellow, fork=0.2)
    fin(bm, [(0, -0.16, 0.38), (0, -0.02, 0.46), (0, 0.16, 0.40), (0, 0.20, 0.30)], 0.012, blue, normal=(1, 0, 0))
    fin(bm, [(0, -0.06, 0.06), (0, 0.06, 0.0), (0, 0.18, 0.04), (0, 0.20, 0.10)], 0.012, blue, normal=(1, 0, 0))
    for s in (-1, 1):
        fin(bm, [(s * 0.045, -0.12, 0.19), (s * 0.10, -0.06, 0.16), (s * 0.09, -0.02, 0.16)], 0.008, blue,
            normal=(0, 0, 1))
    eye_pair(bm, M, 0.035, -0.23, 0.25, r=0.026)
    return D.finish(bm, obj)


def build_pufferfish(mats):
    obj, M = D.new_piece("Pufferfish", mats)
    bm = bmesh.new()
    back, belly = M["CoralSun"], M["Nacre"]
    stations = [(-0.30, 0.22, 0.05, 0.06), (-0.22, 0.23, 0.13, 0.14), (-0.08, 0.24, 0.18, 0.19),
                (0.06, 0.24, 0.17, 0.18), (0.18, 0.23, 0.10, 0.11), (0.25, 0.22, 0.04, 0.05)]
    seg = 8

    def mat_fn(i, j):
        a = TAU * (j + 0.5) / seg
        return belly if math.sin(a) < -0.4 else back

    body_loft(bm, stations, seg, mat_fn)
    # short spines
    for k in range(10):
        a = TAU * k / 10 + 0.2
        if math.sin(a) < -0.3:
            continue
        y = -0.12 + 0.22 * ((k * 7) % 5) / 4
        rr = 0.17
        x = math.cos(a) * rr
        z = 0.24 + math.sin(a) * 0.18
        d = Vector((math.cos(a), 0, math.sin(a)))
        base = Vector((x, y, z))
        D.cone(bm, base + d * 0.03, 0.022, 0.0, 0.07, rot=(0, math.atan2(d.x, d.z), 0), mat=back, seg=3)
    fish_tail(bm, 0.24, 0.22, 0.12, 0.16, 0.014, M["KelpLight"], fork=0.1)
    fin(bm, [(0, 0.10, 0.38), (0, 0.17, 0.46), (0, 0.22, 0.36)], 0.012, M["KelpLight"], normal=(1, 0, 0))
    for s in (-1, 1):
        fin(bm, [(s * 0.16, -0.08, 0.22), (s * 0.25, -0.02, 0.20), (s * 0.24, 0.03, 0.20), (s * 0.16, 0.02, 0.22)],
            0.008, M["KelpLight"], normal=(0, 0, 1))
    eye_pair(bm, M, 0.10, -0.22, 0.30, r=0.04, seg=5)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- Seahorse
def build_seahorse(mats):
    obj, M = D.new_piece("Seahorse", mats)
    bm = bmesh.new()
    body, belly = M["CoralSun"], M["SandBed"]
    # body curve: tail curled at the bottom, belly forward (-Y), head at top facing -Y
    pts = [
        (0, 0.10, 0.10), (0, 0.17, 0.06), (0, 0.20, 0.13), (0, 0.14, 0.19), (0, 0.06, 0.22),
        (0, 0.02, 0.32), (0, 0.00, 0.44), (0, 0.02, 0.56), (0, 0.06, 0.66), (0, 0.04, 0.74),
    ]
    radii = [(0.018, 0.018), (0.025, 0.025), (0.032, 0.032), (0.04, 0.04), (0.05, 0.05),
             (0.075, 0.085), (0.085, 0.10), (0.075, 0.085), (0.055, 0.06), (0.05, 0.055)]
    seg = 7

    def mat_fn(i, j):
        a = TAU * (j + 0.5) / seg
        if i >= 4 and math.sin(a) < -0.3 and j % 1 == 0 and i <= 7:
            return belly
        return body

    D.sweep(bm, pts, radii, seg=seg, mat=body, up_hint=(0, 1, 0), mat_fn=mat_fn)
    # head with coronet and snout
    blob(bm, (0, 0.0, 0.80), (0.055, 0.075, 0.065), body, seg=8, rings=5)
    D.sweep(bm, [(0, -0.05, 0.79), (0, -0.14, 0.765), (0, -0.21, 0.75)], [0.032, 0.024, 0.02], seg=6, mat=body)
    for k in range(3):
        D.cone(bm, (0, 0.02 + k * 0.03, 0.87 - k * 0.005), 0.018, 0.0, 0.05, rot=(-0.3 * k, 0, 0), mat=body, seg=4)
    eye_pair(bm, M, 0.05, -0.035, 0.82, r=0.02, seg=5)
    # dorsal fin on the back
    fin(bm, [(0, 0.09, 0.50), (0, 0.17, 0.53), (0, 0.17, 0.62), (0, 0.09, 0.64)], 0.01, M["CoralWarm"], normal=(1, 0, 0))
    # belly ridges
    for k in range(4):
        z = 0.34 + k * 0.08
        D.torus(bm, (0, 0.01, z), 0.085 - 0.004 * k, 0.012, mat=belly, maj_seg=7, min_seg=3, scale=(1, 1.1, 1))
    return D.finish(bm, obj)


BUILDERS = [
    ("WhaleShark", build_whale_shark),
    ("MantaRay", build_manta),
    ("SeaTurtle", build_turtle),
    ("MoonJelly", build_moon_jelly),
    ("Clownfish", build_clownfish),
    ("BlueTang", build_blue_tang),
    ("Pufferfish", build_pufferfish),
    ("Seahorse", build_seahorse),
]


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/coralhaven_life.glb")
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


if __name__ == "__main__":
    main()
