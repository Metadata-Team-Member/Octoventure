#!/usr/bin/env python3
"""
Octoventure - abandoned wasteland factory interior (hub + three wings).
Builds src/assets/models/factory_interior.glb. Not wired into the game yet (Phase 4).

Local coordinates (glTF / Three.js, Y up, metres). The interior is its own level space:
  origin  = centre of the Central Pump Hall floor (y = 0)
  +Z      = south, where the entrance / exit doorway is (matches the exterior door facing +Z)
  -Z      = north
  -X      = west, Wing 1 Pipeworks
  +X      = east, Wing 2 Vat Room
  Wing 3 Conveyor Loft is north (-Z), entered through the north-west archway.

Usage (from the repository root):
  blender --background --python tools/blender/factory_interior.py -- \
    --out src/assets/models/factory_interior.glb --previews /tmp/factory_interior_previews
"""

import argparse
import json
import math
import os
import struct
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import factory_exterior as fx  # noqa: E402  (shared mesh builder, palette and glyphs)

MB = fx.MB
empty = fx.empty
glyph = fx.glyph
shade = fx.shade
TAU = math.tau

# palette, shared with the exterior
BRICK = fx.BRICK
BRICK_DARK = fx.BRICK_DARK
MORTAR = fx.MORTAR
IRON = fx.IRON
IRON_DARK = fx.IRON_DARK
RUST = fx.RUST
RUST_DARK = fx.RUST_DARK
PIPE = fx.PIPE
PIPE_BAND = fx.PIPE_BAND
GLASS = fx.GLASS
GLASS_LIT = 0xF3DDB0   # warm skylight glass, reads as glass rather than open sky
FRAME = fx.FRAME
DOOR = fx.DOOR
DOOR_DARK = fx.DOOR_DARK
BRASS = fx.BRASS
BRASS_DARK = fx.BRASS_DARK
CREAM = fx.CREAM
INK = fx.INK
OIL = fx.OIL
OIL_SHEEN = fx.OIL_SHEEN
WEED = fx.WEED
WEED_DARK = fx.WEED_DARK
WOOD = fx.WOOD
WOOD_DARK = fx.WOOD_DARK
CRATE = fx.CRATE
BARREL_A = fx.BARREL_A
BARREL_B = fx.BARREL_B
BARREL_C = fx.BARREL_C
LAMP_WARM = fx.LAMP_WARM
CONCRETE = fx.CONCRETE

# interior-only colours
FLOOR = 0x8E8478
FLOOR_DARK = 0x6F675E
FLOOR_TILE = 0xA79C8C
GROUT = 0x5E564E
IRON_IN = 0x6E8C8A
STEEL = 0x7C8488
STEEL_DARK = 0x555E62
GRATE = 0x4A5256
WATER = 0x7FD4E6
WATER_DEEP = 0x3E9DB8
WATER_HI = 0xD8F6FB
TILE = 0xD9E6E2
TILE_BLUE = 0x8FC4CC
TOX_A = 0x7E8A3C
TOX_B = 0x9AA24A
TOX_C = 0xB7A24E
TOX_DARK = 0x4E5526
VAT_A = 0x6F8F86
VAT_B = 0x8A7A5A
VAT_C = 0x6C7F92
BELT = 0x3E3A3C
MOSS = 0x6E8A46
GLOW = 0xFFE2A0
SAFE_GREEN = 0x6FBF73
HAZARD = 0xD9663F

# ---------------------------------------------------------------- layout constants
HUB = 9.0                 # hub interior half size (18 x 18)
WT = 0.4                  # wall thickness
WALL_TOP = 8.6
BRICK_TOP = 3.4
EAVE = 8.6
PEAK = 10.2
ARCH_W = 4.6
ARCH_H = 4.8

W1 = dict(x0=-26.0, x1=-9.0, z0=-6.0, z1=6.0)      # Pipeworks 17 x 12
W2 = dict(x0=9.0, x1=25.0, z0=-7.0, z1=7.0)        # Vat Room 16 x 14
W3 = dict(x0=-11.5, x1=0.5, z0=-25.5, z1=-9.0)     # Conveyor Loft 12 x 16.5
W3_ARCH_X = -5.5
ALC = dict(x0=0.5, x1=4.3, z0=-20.0, z1=-15.6)     # side alcove off the loft

COLLIDERS = []   # (name, x0, x1, y0, y1, z0, z1)
PLATFORMS = []   # (name, x0, x1, z0, z1, top_y)


def solid_box(name, x0, x1, y0, y1, z0, z1):
    COLLIDERS.append((name, x0, x1, y0, y1, z0, z1))


# ---------------------------------------------------------------- oriented shape helpers
def basis(facing):
    """Return (right, up, normal) for a face direction."""
    up = Vector((0, 1, 0))
    n = {"+z": Vector((0, 0, 1)), "-z": Vector((0, 0, -1)),
         "+x": Vector((1, 0, 0)), "-x": Vector((-1, 0, 0)),
         "+y": Vector((0, 1, 0))}[facing]
    if facing == "+y":
        return Vector((1, 0, 0)), Vector((0, 0, -1)), n
    right = up.cross(n).normalized() * -1.0
    # choose right so that shapes are not mirrored when seen from the front
    right = n.cross(up).normalized()
    return right, up, n


def place_poly(mb, pts, centre, facing, d0, d1, col, side=None):
    """Extrude a 2D polygon (u along 'right', v up) from depth d0 to d1 along the facing normal."""
    right, up, n = basis(facing)
    c = Vector(centre)
    V = []
    for d in (d0, d1):
        for (u, v) in pts:
            p = c + right * u + up * v + n * d
            V.append((p.x, p.y, p.z))
    k = len(pts)
    F = [tuple(range(k - 1, -1, -1)), tuple(range(k, 2 * k))]
    for i in range(k):
        j = (i + 1) % k
        F.append((i, j, k + j, k + i))
    cols = [col, col] + [side if side is not None else col] * k
    mb.solid(V, F, cols)


def ring_band(mb, outer, inner, centre, facing, d, col):
    right, up, n = basis(facing)
    c = Vector(centre)
    k = len(outer)
    for i in range(k):
        j = (i + 1) % k
        def P(poly, idx):
            p = c + right * poly[idx][0] + up * poly[idx][1] + n * d
            return (p.x, p.y, p.z)
        mb.face([P(outer, i), P(outer, j), P(inner, j), P(inner, i)], col)
        mb.face([P(inner, i), P(inner, j), P(outer, j), P(outer, i)], col)


def emblem(mb, kind, centre, facing, r, plate=CREAM, ink=INK, fill=None, depth=0.05):
    """Outlined embossed shape on a round plate: dark outline, cream rim, coloured centre."""
    right, up, n = basis(facing)
    # plate disc
    c = Vector(centre)
    seg = 18
    for (rr, dd0, dd1, cc) in ((r * 1.55, 0.0, depth * 0.6, ink), (r * 1.38, depth * 0.6, depth, plate)):
        V = []
        for d in (dd0, dd1):
            for i in range(seg):
                t = TAU * i / seg
                p = c + right * (math.cos(t) * rr) + up * (math.sin(t) * rr) + n * d
                V.append((p.x, p.y, p.z))
        F = [tuple(range(seg - 1, -1, -1)), tuple(range(seg, 2 * seg))]
        for i in range(seg):
            j = (i + 1) % seg
            F.append((i, j, seg + j, seg + i))
        mb.solid(V, F, cc)
    outer = glyph(kind, r)
    inner = fx.scale_poly(outer, 0.66)
    place_poly(mb, outer, centre, facing, depth, depth + 0.05, ink)
    ring_band(mb, fx.scale_poly(outer, 0.88), inner, centre, facing, depth + 0.075, plate)
    place_poly(mb, inner, centre, facing, depth + 0.05, depth + 0.07, fill if fill is not None else DOOR)


def flat_shape(mb, kind, centre, facing, r, col, d0=0.0, d1=0.03):
    place_poly(mb, glyph(kind, r), centre, facing, d0, d1, col)


# ---------------------------------------------------------------- generic props
def lantern(mb, x, y, z, drop_from=None, s=1.0):
    """Warm hanging industrial lantern; y is the centre of the lamp cage."""
    if drop_from is not None:
        mb.cyl((x, y + 0.45 * s, z), (x, drop_from, z), 0.035, 0.035, INK, seg=5)
    mb.cyl((x, y + 0.34 * s, z), (x, y + 0.5 * s, z), 0.12 * s, 0.26 * s, INK, seg=8)
    mb.ball((x, y, z), 0.3 * s, GLOW, seg=8, rings=5, scale=(1, 1.15, 1))
    mb.cyl((x, y + 0.36 * s, z), (x, y + 0.42 * s, z), 0.34 * s, 0.34 * s, BRASS_DARK, seg=8)
    mb.cyl((x, y - 0.42 * s, z), (x, y - 0.34 * s, z), 0.2 * s, 0.3 * s, BRASS_DARK, seg=8)
    for i in range(4):
        a = TAU * i / 4 + 0.4
        px, pz = x + math.cos(a) * 0.3 * s, z + math.sin(a) * 0.3 * s
        mb.cyl((px, y - 0.36 * s, pz), (px, y + 0.38 * s, pz), 0.025, 0.025, INK, seg=4)


def wall_lamp(mb, x, y, z, facing):
    right, up, n = basis(facing)
    c = Vector((x, y, z))
    b = c + n * 0.35
    mb.cyl((c.x, c.y + 0.3, c.z), (b.x, b.y + 0.3, b.z), 0.04, 0.04, INK, seg=5)
    mb.cyl((b.x, b.y + 0.3, b.z), (b.x, b.y + 0.18, b.z), 0.05, 0.28, BRASS_DARK, seg=8)
    mb.ball((b.x, b.y - 0.02, b.z), 0.22, GLOW, seg=8, rings=5, scale=(1, 1.1, 1))
    mb.cyl((b.x, b.y - 0.3, b.z), (b.x, b.y - 0.22, b.z), 0.1, 0.16, BRASS_DARK, seg=8)


def crate(mb, x, y, z, s, ry=0.0, col=CRATE):
    fx.crate(mb, x, y, z, s, ry, col)


def barrel(mb, x, z, col, y0=0.0, tipped=False, ry=0.0):
    fx.barrel(mb, x, z, col, tipped=tipped, ry=ry, y0=y0)


def moss(mb, x, z, r=0.6, y=0.012, seed=0):
    mb.blob((x, y, z), r, MOSS, seed=seed, squash=(1.2, 1, 0.9), wobble=0.18)
    mb.blob((x + r * 0.3, y + 0.004, z - r * 0.2), r * 0.55, shade(MOSS, 1.2), seed=seed + 2, wobble=0.2)


def weeds(mb, x, z, h=0.6, n=5):
    fx.weed(mb, x, z, h=h, n=n)


def rivets_line(mb, p0, p1, count, r=0.05, col=BRASS_DARK):
    a = Vector(p0)
    b = Vector(p1)
    for i in range(count):
        p = a.lerp(b, (i + 0.5) / count)
        mb.ball((p.x, p.y, p.z), r, col, seg=5, rings=3)


def pipe_flange(mb, p, axis, r):
    a = Vector(p)
    d = Vector(axis).normalized() * 0.06
    mb.cyl(tuple(a - d), tuple(a + d), r * 1.35, r * 1.35, PIPE_BAND, seg=10)


def gauge_small(mb, centre, facing, r=0.28):
    """Decorative wall gauge (not animated)."""
    right, up, n = basis(facing)
    c = Vector(centre)
    back = c + n * 0.06
    mb.cyl(tuple(c), tuple(c + n * 0.1), r * 1.15, r * 1.15, BRASS_DARK, seg=14)
    mb.cyl(tuple(c + n * 0.1), tuple(c + n * 0.13), r, r, CREAM, seg=14)
    for i in range(7):
        a = math.radians(220 - i * 260 / 6)
        p = c + right * (math.cos(a) * r * 0.78) + up * (math.sin(a) * r * 0.78) + n * 0.14
        mb.ball((p.x, p.y, p.z), 0.025, INK, seg=4, rings=3)
    a = math.radians(150)
    tip = c + right * (math.cos(a) * r * 0.7) + up * (math.sin(a) * r * 0.7) + n * 0.15
    mb.cyl(tuple(c + n * 0.15), (tip.x, tip.y, tip.z), 0.025, 0.012, HAZARD, seg=4)
    mb.cyl(tuple(c - n * 0.0 + Vector((0, -r * 1.1, 0))), tuple(c + Vector((0, -r * 1.5, 0))), 0.04, 0.04, BRASS_DARK, seg=5)


# ---------------------------------------------------------------- architecture
def floor_slab(mb, x0, x1, z0, z1, col=FLOOR, y0=-0.3):
    mb.box((x0 + x1) / 2, (y0 - 0.0) / 2, (z0 + z1) / 2, x1 - x0, -y0, z1 - z0, col, top=col)


def floor_tiles(mb, x0, x1, z0, z1, step=1.5, col=GROUT, y=0.006):
    x = x0 + step
    while x < x1 - 0.1:
        mb.box(x, y, (z0 + z1) / 2, 0.05, 0.012, z1 - z0, col)
        x += step
    z = z0 + step
    while z < z1 - 0.1:
        mb.box((x0 + x1) / 2, y, z, x1 - x0, 0.012, 0.05, col)
        z += step


def wall_run(mb, axis, fixed, a0, a1, openings, inward, name, collide=True):
    """Wall along axis 'x' (constant z = fixed) or 'z' (constant x = fixed).
    openings: list of (c0, c1, bottom, top). inward: +1 if the room is on the +side of fixed."""
    def piece(b0, b1, y0, y1):
        if b1 - b0 < 0.01 or y1 - y0 < 0.01:
            return
        mid = (b0 + b1) / 2
        ln = b1 - b0
        cy = (y0 + y1) / 2
        h = y1 - y0
        if axis == "x":
            x, z, sx, sz = mid, fixed, ln, WT
        else:
            x, z, sx, sz = fixed, mid, WT, ln
        # brick lower, iron upper
        if y0 < BRICK_TOP:
            yt = min(y1, BRICK_TOP)
            if axis == "x":
                mb.box(x, (y0 + yt) / 2, z, sx, yt - y0, sz, BRICK)
            else:
                mb.box(x, (y0 + yt) / 2, z, sx, yt - y0, sz, BRICK)
            # mortar courses on the inner face
            yy = math.floor(y0 / 1.1) * 1.1 + 1.1
            while yy < yt - 0.05:
                if yy > y0 + 0.05:
                    if axis == "x":
                        mb.box(x, yy, z + inward * (WT / 2 + 0.008), sx, 0.045, 0.016, MORTAR)
                    else:
                        mb.box(x + inward * (WT / 2 + 0.008), yy, z, 0.016, 0.045, sz, MORTAR)
                yy += 1.1
        if y1 > BRICK_TOP:
            yb = max(y0, BRICK_TOP)
            if axis == "x":
                mb.box(x, (yb + y1) / 2, z, sx, y1 - yb, sz, IRON_IN)
            else:
                mb.box(x, (yb + y1) / 2, z, sx, y1 - yb, sz, IRON_IN)
            # corrugation ribs on the inner face
            t = b0 + 0.25
            while t < b1 - 0.1:
                if axis == "x":
                    mb.box(t, (yb + y1) / 2, z + inward * (WT / 2 + 0.03), 0.1, y1 - yb, 0.06, shade(IRON_IN, 0.82))
                else:
                    mb.box(fixed + inward * (WT / 2 + 0.03), (yb + y1) / 2, t, 0.06, y1 - yb, 0.1, shade(IRON_IN, 0.82))
                t += 0.75
        # brass trim band at the brick/iron join, and a skirting
        if y0 < BRICK_TOP < y1:
            if axis == "x":
                mb.box(x, BRICK_TOP, z + inward * (WT / 2 + 0.05), sx, 0.16, 0.1, BRASS_DARK)
            else:
                mb.box(x + inward * (WT / 2 + 0.05), BRICK_TOP, z, 0.1, 0.16, sz, BRASS_DARK)
        if y0 <= 0.01:
            if axis == "x":
                mb.box(x, 0.16, z + inward * (WT / 2 + 0.04), sx, 0.32, 0.08, shade(BRICK_DARK, 0.8))
            else:
                mb.box(x + inward * (WT / 2 + 0.04), 0.16, z, 0.08, 0.32, sz, shade(BRICK_DARK, 0.8))
        if collide:
            if axis == "x":
                solid_box(name, b0, b1, y0, y1, fixed - WT / 2, fixed + WT / 2)
            else:
                solid_box(name, fixed - WT / 2, fixed + WT / 2, y0, y1, b0, b1)

    if a1 < a0:
        a0, a1 = a1, a0
    cuts = sorted(openings, key=lambda o: o[0])
    cur = a0
    for (c0, c1, ob, ot) in cuts:
        piece(cur, c0, 0.0, WALL_TOP)
        if ob > 0.01:
            piece(c0, c1, 0.0, ob)
        piece(c0, c1, ot, WALL_TOP)
        cur = c1
    piece(cur, a1, 0.0, WALL_TOP)


def arch_frame(mb, axis, fixed, c, inward, w=ARCH_W, h=ARCH_H, shape=None, label_col=BRASS):
    """Brass archway trim around an opening, plus an optional shape plaque above it."""
    hw = w / 2
    for s in (-1, 1):
        b = c + s * (hw + 0.22)
        if axis == "z":   # wall constant x
            mb.box(fixed + inward * (WT / 2 + 0.12), h / 2, b, 0.24, h + 0.3, 0.44, label_col)
            mb.box(fixed + inward * (WT / 2 + 0.2), 0.2, b, 0.36, 0.4, 0.6, BRASS_DARK)
        else:
            mb.box(b, h / 2, fixed + inward * (WT / 2 + 0.12), 0.44, h + 0.3, 0.24, label_col)
            mb.box(b, 0.2, fixed + inward * (WT / 2 + 0.2), 0.6, 0.4, 0.36, BRASS_DARK)
    # lintel
    if axis == "z":
        mb.box(fixed + inward * (WT / 2 + 0.12), h + 0.25, c, 0.24, 0.42, w + 0.9, label_col)
    else:
        mb.box(c, h + 0.25, fixed + inward * (WT / 2 + 0.12), w + 0.9, 0.42, 0.24, label_col)
    # rivets on jambs
    for s in (-1, 1):
        b = c + s * (hw + 0.22)
        for yy in (1.2, 2.4, 3.6):
            if axis == "z":
                mb.ball((fixed + inward * (WT / 2 + 0.25), yy, b), 0.06, BRASS_DARK, seg=5, rings=3)
            else:
                mb.ball((b, yy, fixed + inward * (WT / 2 + 0.25)), 0.06, BRASS_DARK, seg=5, rings=3)
    if shape:
        py = h + 1.25
        if axis == "z":
            facing = "+x" if inward > 0 else "-x"
            centre = (fixed + inward * (WT / 2 + 0.02), py, c)
            mb.box(fixed + inward * (WT / 2 + 0.06), py, c, 0.12, 1.5, 1.5, BRASS_DARK)
        else:
            facing = "+z" if inward > 0 else "-z"
            centre = (c, py, fixed + inward * (WT / 2 + 0.02))
            mb.box(c, py, fixed + inward * (WT / 2 + 0.06), 1.5, 1.5, 0.12, BRASS_DARK)
        emblem(mb, shape, centre, facing, 0.46, fill=DOOR)


def window_high(mb, axis, fixed, c, inward, w=2.2, h=1.8, y=5.9):
    if axis == "x":
        zf = fixed + inward * (WT / 2)
        mb.box(c, y, zf + inward * 0.03, w, h, 0.06, GLASS_LIT)
        for s in (-1, 1):
            mb.box(c + s * (w / 2 + 0.1), y, zf + inward * 0.08, 0.2, h + 0.4, 0.16, FRAME)
            mb.box(c, y + s * (h / 2 + 0.1), zf + inward * 0.08, w + 0.4, 0.2, 0.16, FRAME)
        mb.box(c, y, zf + inward * 0.07, 0.08, h, 0.05, FRAME)
        mb.box(c, y, zf + inward * 0.07, w, 0.08, 0.05, FRAME)
        mb.box(c - w * 0.25, y + 0.1, zf + inward * 0.065, w * 0.1, h * 0.7, 0.01, 0xE6F4F6)
    else:
        xf = fixed + inward * (WT / 2)
        mb.box(xf + inward * 0.03, y, c, 0.06, h, w, GLASS_LIT)
        for s in (-1, 1):
            mb.box(xf + inward * 0.08, y, c + s * (w / 2 + 0.1), 0.16, h + 0.4, 0.2, FRAME)
            mb.box(xf + inward * 0.08, y + s * (h / 2 + 0.1), c, 0.16, 0.2, w + 0.4, FRAME)
        mb.box(xf + inward * 0.07, y, c, 0.05, h, 0.08, FRAME)
        mb.box(xf + inward * 0.07, y, c, 0.05, 0.08, w, FRAME)


def roof(mb, x0, x1, z0, z1, teeth=3, axis="x"):
    """Sawtooth roof: sloped panels with glazed vertical faces, plus trusses. axis = direction the teeth step along."""
    if axis == "x":
        span0, span1 = x0, x1
    else:
        span0, span1 = z0, z1
    step = (span1 - span0) / teeth
    for i in range(teeth):
        a0 = span0 + i * step
        a1 = a0 + step
        # slope from (a0, EAVE) up to (a1, PEAK); glazed face at a1 from EAVE to PEAK
        if axis == "x":
            mb.face([(a0, EAVE, z0), (a1, PEAK, z0), (a1, PEAK, z1), (a0, EAVE, z1)], 0x7E857C)
            mb.face([(a0, EAVE - 0.12, z1), (a1, PEAK - 0.12, z1), (a1, PEAK - 0.12, z0), (a0, EAVE - 0.12, z0)], 0x9A8C7A)
            mb.face([(a1, EAVE, z0), (a1, PEAK, z0), (a1, PEAK, z1), (a1, EAVE, z1)], GLASS_LIT)
            mb.face([(a1 - 0.02, EAVE, z1), (a1 - 0.02, PEAK, z1), (a1 - 0.02, PEAK, z0), (a1 - 0.02, EAVE, z0)], shade(GLASS, 0.8))
            # mullions on the glass
            z = z0 + 1.2
            while z < z1 - 0.5:
                mb.box(a1 - 0.06, (EAVE + PEAK) / 2, z, 0.08, PEAK - EAVE, 0.08, FRAME)
                z += 1.6
        else:
            mb.face([(x0, EAVE, a0), (x0, PEAK, a1), (x1, PEAK, a1), (x1, EAVE, a0)], 0x7E857C)
            mb.face([(x1, EAVE - 0.12, a0), (x1, PEAK - 0.12, a1), (x0, PEAK - 0.12, a1), (x0, EAVE - 0.12, a0)], 0x9A8C7A)
            mb.face([(x0, EAVE, a1), (x0, PEAK, a1), (x1, PEAK, a1), (x1, EAVE, a1)], GLASS_LIT)
            x = x0 + 1.2
            while x < x1 - 0.5:
                mb.box(x, (EAVE + PEAK) / 2, a1 - 0.06, 0.08, PEAK - EAVE, 0.08, FRAME)
                x += 1.6
    # trusses across, below the eaves
    if axis == "x":
        for i in range(teeth + 1):
            a = span0 + i * step
            a = min(max(a, x0 + 0.2), x1 - 0.2)
            mb.box(a, EAVE - 0.25, (z0 + z1) / 2, 0.22, 0.3, z1 - z0, RUST_DARK)
    else:
        for i in range(teeth + 1):
            a = span0 + i * step
            a = min(max(a, z0 + 0.2), z1 - 0.2)
            mb.box((x0 + x1) / 2, EAVE - 0.25, a, x1 - x0, 0.3, 0.22, RUST_DARK)
    # close the sawtooth ends above the wall tops so no sky shows through
    gable = IRON_IN
    if axis == "x":
        for zc in (z0, z1):
            for i in range(teeth):
                a0 = span0 + i * step
                a1 = a0 + step
                mb.face([(a0, EAVE, zc), (a1, EAVE, zc), (a1, PEAK, zc)], gable)
                mb.face([(a0, EAVE, zc), (a1, PEAK, zc), (a1, EAVE, zc)], gable)
        mb.face([(x1, EAVE, z0), (x1, PEAK, z0), (x1, PEAK, z1), (x1, EAVE, z1)], gable)
        mb.face([(x1, EAVE, z1), (x1, PEAK, z1), (x1, PEAK, z0), (x1, EAVE, z0)], gable)
    else:
        for xc in (x0, x1):
            for i in range(teeth):
                a0 = span0 + i * step
                a1 = a0 + step
                mb.face([(xc, EAVE, a0), (xc, EAVE, a1), (xc, PEAK, a1)], gable)
                mb.face([(xc, EAVE, a0), (xc, PEAK, a1), (xc, EAVE, a1)], gable)
        mb.face([(x0, EAVE, z1), (x0, PEAK, z1), (x1, PEAK, z1), (x1, EAVE, z1)], gable)
        mb.face([(x1, EAVE, z1), (x1, PEAK, z1), (x0, PEAK, z1), (x0, EAVE, z1)], gable)


def railing(mb, pts, y, h=0.95, post_every=1.6):
    """Railing along a polyline of (x, z) points, deck top at y."""
    for i in range(len(pts) - 1):
        (x0, z0), (x1, z1) = pts[i], pts[i + 1]
        L = math.hypot(x1 - x0, z1 - z0)
        ang = math.atan2(x1 - x0, z1 - z0)
        mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
        ry = math.atan2(x1 - x0, z1 - z0)
        mb.box(mx, y + h, mz, 0.07, 0.07, L, BRASS, rot=(0, ry, 0))
        mb.box(mx, y + h * 0.5, mz, 0.04, 0.04, L, BRASS_DARK, rot=(0, ry, 0))
        n = max(1, int(round(L / post_every)))
        for k in range(n + 1):
            t = k / n
            px, pz = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
            mb.box(px, y + h / 2, pz, 0.08, h, 0.08, IRON_DARK)


def deck(mb, x0, x1, z0, z1, top, thick=0.16, col=STEEL):
    mb.box((x0 + x1) / 2, top - thick / 2, (z0 + z1) / 2, x1 - x0, thick, z1 - z0, col, top=shade(col, 1.12))
    # grating lines
    if x1 - x0 > z1 - z0:
        x = x0 + 0.3
        while x < x1 - 0.1:
            mb.box(x, top + 0.006, (z0 + z1) / 2, 0.04, 0.012, z1 - z0 - 0.1, GRATE)
            x += 0.3
    else:
        z = z0 + 0.3
        while z < z1 - 0.1:
            mb.box((x0 + x1) / 2, top + 0.006, z, x1 - x0 - 0.1, 0.012, 0.04, GRATE)
            z += 0.3
    # edge trim
    mb.box((x0 + x1) / 2, top - thick - 0.06, z0 + 0.05, x1 - x0, 0.12, 0.1, RUST_DARK)
    mb.box((x0 + x1) / 2, top - thick - 0.06, z1 - 0.05, x1 - x0, 0.12, 0.1, RUST_DARK)


def stairs(mb, x_bottom, z0, z1, x_top, top, steps=8, axis="x"):
    """Straight stair. axis 'x': climbs along X from x_bottom (floor) to x_top (deck)."""
    rise = top / steps
    run = (x_top - x_bottom) / steps
    for i in range(steps):
        h = rise * (i + 1)
        if axis == "x":
            cx = x_bottom + run * (i + 0.5)
            mb.box(cx, h / 2, (z0 + z1) / 2, abs(run) + 0.02, h, z1 - z0, STEEL, top=shade(STEEL, 1.15))
            mb.box(cx - math.copysign(abs(run) / 2 - 0.05, run), h + 0.01, (z0 + z1) / 2, 0.08, 0.03, z1 - z0, LAMP_WARM)
        else:
            cz = x_bottom + run * (i + 0.5)
            mb.box((z0 + z1) / 2, h / 2, cz, z1 - z0, h, abs(run) + 0.02, STEEL, top=shade(STEEL, 1.15))
    # stringers
    if axis == "x":
        for zz in (z0 + 0.06, z1 - 0.06):
            mb.box((x_bottom + x_top) / 2, top / 2 + 0.1, zz, math.hypot(x_top - x_bottom, top), 0.18, 0.08, RUST_DARK,
                   rot=(0, 0, math.atan2(top, x_top - x_bottom)))
    else:
        for xx in (z0 + 0.06, z1 - 0.06):
            mb.box(xx, top / 2 + 0.1, (x_bottom + x_top) / 2, 0.08, 0.18, math.hypot(x_top - x_bottom, top), RUST_DARK,
                   rot=(math.atan2(top, x_bottom - x_top), 0, 0))


def valve_wheel(mb, c, facing, r, shape, rim=BRASS):
    """Chunky spoked hand wheel. Axle along the facing normal; wheel plane perpendicular to it."""
    right, up, n = basis(facing)
    cc = Vector(c)
    # axle stub behind
    mb.cyl(tuple(cc - n * 0.55), tuple(cc), 0.13, 0.13, STEEL_DARK, seg=8)
    # rim as a ring of short cylinders
    seg = 20
    for i in range(seg):
        a0 = TAU * i / seg
        a1 = TAU * (i + 1) / seg
        p0 = cc + right * (math.cos(a0) * r) + up * (math.sin(a0) * r)
        p1 = cc + right * (math.cos(a1) * r) + up * (math.sin(a1) * r)
        mb.cyl(tuple(p0), tuple(p1), 0.11, 0.11, rim, seg=6)
    # spokes
    for i in range(6):
        a = TAU * i / 6 + 0.26
        p1 = cc + right * (math.cos(a) * (r - 0.05)) + up * (math.sin(a) * (r - 0.05))
        mb.cyl(tuple(cc), tuple(p1), 0.065, 0.05, BRASS_DARK, seg=6)
        # grip knobs on the rim
        k = cc + right * (math.cos(a) * (r + 0.12)) + up * (math.sin(a) * (r + 0.12))
        mb.ball((k.x, k.y, k.z), 0.12, shade(rim, 0.9), seg=6, rings=4)
    # hub
    mb.cyl(tuple(cc - n * 0.12), tuple(cc + n * 0.14), r * 0.36, r * 0.36, BRASS_DARK, seg=12)
    emblem(mb, shape, tuple(cc + n * 0.14), facing, r * 0.24, depth=0.03)


def pedestal(mb, x, z, y0=0.0, h=0.9, r=0.55):
    mb.cyl((x, y0, z), (x, y0 + 0.12, z), r * 1.2, r * 1.2, BRASS_DARK, seg=12)
    mb.cyl((x, y0 + 0.12, z), (x, y0 + h - 0.1, z), r, r * 0.92, shade(STEEL, 0.9), seg=12)
    mb.cyl((x, y0 + h - 0.1, z), (x, y0 + h, z), r * 1.12, r * 1.12, BRASS, seg=12)
    for i in range(8):
        a = TAU * i / 8
        mb.ball((x + math.cos(a) * r * 1.02, y0 + h - 0.05, z + math.sin(a) * r * 1.02), 0.04, BRASS_DARK, seg=4, rings=3)


# ---------------------------------------------------------------- hub: Central Pump Hall
def build_hub(mb, roofmb):
    H = HUB
    o = H + WT / 2
    floor_slab(mb, -o - WT / 2, o + WT / 2, -o - WT / 2, o + WT / 2, FLOOR)
    floor_tiles(mb, -H, H, -H, H, 1.5)
    # south wall (+Z): exit doorway
    wall_run(mb, "x", o, -o - WT / 2, o + WT / 2, [(-2.4, 2.4, 0.0, 5.2)], -1, "hub_south_wall")
    # north wall (-Z): wing 3 archway, offset west
    wall_run(mb, "x", -o, -o - WT / 2, o + WT / 2, [(W3_ARCH_X - ARCH_W / 2, W3_ARCH_X + ARCH_W / 2, 0.0, ARCH_H)], +1, "hub_north_wall")
    # west wall: wing 1
    wall_run(mb, "z", -o, -H, H, [(-ARCH_W / 2, ARCH_W / 2, 0.0, ARCH_H)], +1, "hub_west_wall")
    # east wall: wing 2
    wall_run(mb, "z", o, -H, H, [(-ARCH_W / 2, ARCH_W / 2, 0.0, ARCH_H)], -1, "hub_east_wall")

    arch_frame(mb, "z", -o, 0.0, +1, shape="triangle")
    arch_frame(mb, "z", o, 0.0, -1, shape="square")
    arch_frame(mb, "x", -o, W3_ARCH_X, +1, shape="diamond")

    # windows
    window_high(mb, "x", o, -5.6, -1)
    window_high(mb, "x", o, 5.6, -1)
    window_high(mb, "z", -o, -5.8, +1, w=2.0)
    window_high(mb, "z", o, -4.6, -1)
    window_high(mb, "z", o, 4.6, -1)

    # big central pump: chunky riveted drum with pipes, west of the puddle
    px, pz = -4.6, -1.2
    mb.cyl((px, 0, pz), (px, 0.35, pz), 1.9, 1.9, BRASS_DARK, seg=16)
    mb.cyl((px, 0.35, pz), (px, 3.3, pz), 1.6, 1.6, VAT_A, seg=16)
    for yy in (0.9, 2.0, 3.0):
        mb.cyl((px, yy, pz), (px, yy + 0.16, pz), 1.68, 1.68, BRASS_DARK, seg=16)
    mb.cyl((px, 3.3, pz), (px, 3.55, pz), 1.75, 1.5, BRASS, seg=16)
    mb.cyl((px, 3.55, pz), (px, 3.7, pz), 1.2, 1.2, shade(VAT_A, 0.8), seg=16)
    # bolts around the bands
    for yy in (0.98, 2.08):
        for i in range(12):
            a = TAU * i / 12
            mb.ball((px + math.cos(a) * 1.7, yy, pz + math.sin(a) * 1.7), 0.06, BRASS, seg=4, rings=3)
    # flywheel on the south face of the pump
    fw = (px, 1.9, pz + 1.75)
    mb.cyl((fw[0], fw[1], fw[2] - 0.1), (fw[0], fw[1], fw[2] + 0.12), 0.95, 0.95, RUST_DARK, seg=16)
    mb.cyl((fw[0], fw[1], fw[2] + 0.12), (fw[0], fw[1], fw[2] + 0.16), 0.72, 0.72, shade(RUST, 0.9), seg=16)
    for i in range(6):
        a = TAU * i / 6
        mb.box(fw[0] + math.cos(a) * 0.42, fw[1] + math.sin(a) * 0.42, fw[2] + 0.17, 0.8, 0.1, 0.06, RUST, rot=(0, 0, a))
    mb.cyl((fw[0], fw[1], fw[2] + 0.1), (fw[0], fw[1], fw[2] + 0.3), 0.18, 0.18, BRASS, seg=8)
    gauge_small(mb, (px + 0.9, 2.5, pz + 1.62), "+z", 0.26)
    solid_box("hub_pump", px - 1.9, px + 1.9, 0, 3.7, pz - 1.9, pz + 1.95)
    # pipes from pump up to the ceiling and across to the board
    mb.tube_path([(px, 3.7, pz), (px, 7.4, pz), (px, 7.9, pz - 0.6), (px, 7.9, -8.4)], 0.28, PIPE, seg=8)
    mb.tube_path([(px + 1.6, 1.6, pz), (px + 3.0, 1.6, pz), (px + 3.0, 0.5, pz)], 0.22, RUST, seg=8)
    for yy in (5.0, 6.6):
        pipe_flange(mb, (px, yy, pz), (0, 1, 0), 0.28)

    # ceiling pipe runs along the east and west, high up
    mb.tube_path([(-8.6, 7.6, 8.6), (-8.6, 7.6, -8.6)], 0.22, PIPE, seg=8)
    mb.tube_path([(8.6, 7.3, 8.6), (8.6, 7.3, -8.6)], 0.26, RUST, seg=8)
    for zz in (-6, -2, 2, 6):
        pipe_flange(mb, (-8.6, 7.6, zz), (0, 0, 1), 0.22)
        pipe_flange(mb, (8.6, 7.3, zz), (0, 0, 1), 0.26)
    # brackets
    for zz in (-7, 0, 7):
        mb.box(-8.85, 7.6, zz, 0.3, 0.12, 0.16, IRON_DARK)
        mb.box(8.85, 7.3, zz, 0.3, 0.12, 0.16, IRON_DARK)

    # clean water basin near the centre
    bx, bz = 1.4, 1.6
    R = 2.3
    seg = 24
    # basin wall as an open ring (no cap), so it never covers the water
    for i in range(seg):
        a0 = TAU * i / seg
        a1 = TAU * (i + 1) / seg
        def BP(a, rr, yy):
            return (bx + math.cos(a) * rr, yy, bz + math.sin(a) * rr)
        wo, wi = R + 0.34, R - 0.02
        mb.face([BP(a0, wo, 0.0), BP(a1, wo, 0.0), BP(a1, wo, 0.42), BP(a0, wo, 0.42)], TILE)
        mb.face([BP(a0, wo, 0.42), BP(a1, wo, 0.42), BP(a1, wi, 0.42), BP(a0, wi, 0.42)], TILE)
        mb.face([BP(a1, wi, 0.0), BP(a0, wi, 0.0), BP(a0, wi, 0.42), BP(a1, wi, 0.42)], shade(TILE, 0.85))
    # brass rim as a ring, open in the middle so the clean water shows
    for i in range(seg):
        a0 = TAU * i / seg
        a1 = TAU * (i + 1) / seg
        def RP(a, rr, yy):
            return (bx + math.cos(a) * rr, yy, bz + math.sin(a) * rr)
        ri, ro = R - 0.02, R + 0.32
        mb.face([RP(a0, ri, 0.5), RP(a1, ri, 0.5), RP(a1, ro, 0.5), RP(a0, ro, 0.5)], BRASS)
        mb.face([RP(a0, ri, 0.3), RP(a0, ri, 0.5), RP(a1, ri, 0.5), RP(a1, ri, 0.3)], BRASS_DARK)
    mb.cyl((bx, 0.0, bz), (bx, 0.08, bz), R, R, WATER_DEEP, seg=seg)
    # tile pattern on the rim top
    for i in range(seg):
        a = TAU * (i + 0.5) / seg
        mb.box(bx + math.cos(a) * (R + 0.16), 0.505, bz + math.sin(a) * (R + 0.16), 0.26, 0.012, 0.05, TILE_BLUE, rot=(0, -a, 0))
    # floor ring of pale tiles around the basin
    mb.cyl((bx, 0.0, bz), (bx, 0.012, bz), R + 1.1, R + 1.1, TILE_BLUE, seg=seg)
    mb.cyl((bx, 0.012, bz), (bx, 0.014, bz), R + 0.36, R + 0.36, FLOOR, seg=seg)
    solid_box("hub_basin_rim", bx - R - 0.35, bx + R + 0.35, 0, 0.5, bz - R - 0.35, bz + R + 0.35)

    # master pressure board on the north wall
    bcx = 3.0
    nz = -H + 0.02
    mb.box(bcx, 4.3, nz + 0.12, 6.6, 4.4, 0.24, INK)
    mb.box(bcx, 4.3, nz + 0.26, 6.3, 4.1, 0.12, BRASS, top=shade(BRASS, 1.08))
    mb.box(bcx, 4.3, nz + 0.33, 5.9, 3.7, 0.03, shade(BRASS, 0.86))
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cyl((bcx + sx * 2.95, 4.3 + sy * 1.85, nz + 0.32), (bcx + sx * 2.95, 4.3 + sy * 1.85, nz + 0.4), 0.09, 0.07, BRASS_DARK, seg=6)
    # decorative pipe header above the board with three drops to the gauges
    mb.tube_path([(bcx - 3.4, 7.2, nz + 0.45), (bcx + 3.4, 7.2, nz + 0.45)], 0.16, PIPE, seg=8)
    for i in range(3):
        gx = bcx + (i - 1) * 2.0
        mb.tube_path([(gx, 7.2, nz + 0.45), (gx, 6.6, nz + 0.45), (gx, 6.6, nz + 0.2)], 0.08, BRASS_DARK, seg=6)
        # gauge body (static); needle is a separate node
        gc = (gx, 4.55, nz + 0.34)
        mb.cyl((gc[0], gc[1], gc[2]), (gc[0], gc[1], gc[2] + 0.12), 0.86, 0.86, BRASS_DARK, seg=20)
        mb.cyl((gc[0], gc[1], gc[2] + 0.12), (gc[0], gc[1], gc[2] + 0.16), 0.74, 0.74, CREAM, seg=20)
        # dial zones: hatched hazard arc on the right, dotted safe arc on the left (readable without colour)
        for k in range(6):
            a = math.radians(20 + k * 12)
            p = (gc[0] + math.cos(a) * 0.6, gc[1] + math.sin(a) * 0.6, gc[2] + 0.17)
            mb.box(p[0], p[1], p[2], 0.16, 0.035, 0.01, HAZARD, rot=(0, 0, a + math.pi / 2))
        for k in range(6):
            a = math.radians(160 - k * 12)
            p = (gc[0] + math.cos(a) * 0.6, gc[1] + math.sin(a) * 0.6, gc[2] + 0.17)
            mb.ball(p, 0.035, SAFE_GREEN, seg=4, rings=3)
        for k in range(9):
            a = math.radians(200 - k * 27.5)
            p = (gc[0] + math.cos(a) * 0.66, gc[1] + math.sin(a) * 0.66, gc[2] + 0.17)
            mb.ball(p, 0.025, INK, seg=4, rings=3)
        emblem(mb, ["triangle", "square", "diamond"][i], (gx, 3.05, nz + 0.34), "+z", 0.34, depth=0.03)
    # little status lamps under the board
    for i in range(3):
        gx = bcx + (i - 1) * 2.0
        mb.cyl((gx, 2.35, nz + 0.34), (gx, 2.35, nz + 0.44), 0.12, 0.12, BRASS_DARK, seg=8)

    # lanterns
    for (x, z) in ((-6.5, 6.2), (6.5, 6.2), (-6.5, -6.4), (6.8, -6.4)):
        lantern(mb, x, 5.6, z, drop_from=EAVE - 0.4)
    wall_lamp(mb, -3.4, 5.6, o, "-z")
    wall_lamp(mb, 3.4, 5.6, o, "-z")

    # corner clutter and weeds
    crate(mb, -7.8, 0, 7.6, 1.1, 0.2)
    crate(mb, -7.6, 1.1, 7.7, 0.8, -0.3)
    barrel(mb, 7.8, 7.6, BARREL_A)
    barrel(mb, 7.7, -7.8, BARREL_C)
    crate(mb, -7.9, 0, -7.8, 1.0, 0.4)
    solid_box("hub_crates_sw", -8.5, -7.1, 0, 1.9, 6.9, 8.3)
    solid_box("hub_barrel_se", 7.3, 8.3, 0, 1.27, 7.1, 8.1)
    solid_box("hub_barrel_ne", 7.2, 8.2, 0, 1.27, -8.3, -7.3)
    solid_box("hub_crate_nw", -8.5, -7.3, 0, 1.0, -8.4, -7.2)
    weeds(mb, -8.5, 5.6, 0.55)
    moss(mb, 8.3, -5.6, 0.6, seed=3)
    weeds(mb, 8.4, 5.4, 0.5)
    moss(mb, -8.4, -6.2, 0.5, seed=5)

    roof(roofmb, -o - WT / 2, o + WT / 2, -o - WT / 2, o + WT / 2, teeth=3, axis="x")


def build_exit(mat, root):
    o = HUB + WT / 2
    fr = empty("exit_door_frame", (0, 0, o), root)
    mb = MB("exit_door_frame_mesh")
    zi = o - WT / 2
    # sturdy brass archway on the inside of the south doorway
    for s in (-1, 1):
        mb.box(s * 2.75, 2.7, zi - 0.16, 0.6, 5.4, 0.34, BRASS)
        mb.box(s * 2.75, 0.22, zi - 0.22, 0.84, 0.44, 0.5, BRASS_DARK)
        for yy in (1.0, 2.2, 3.4, 4.6):
            mb.ball((s * 2.75, yy, zi - 0.35), 0.07, BRASS_DARK, seg=5, rings=3)
    mb.box(0, 5.5, zi - 0.16, 6.1, 0.55, 0.34, BRASS)
    # rounded arch head: stepped blocks
    for i in range(11):
        t = math.pi * (i + 0.5) / 11
        x = -math.cos(t) * 2.4
        y = 5.2 + math.sin(t) * 0.0
        mb.box(x, 5.2 + math.sin(t) * 0.0 - 0.0, zi - 0.16, 0.01, 0.01, 0.01, BRASS)
    # keystone with a small gear emblem
    mb.box(0, 5.55, zi - 0.36, 0.8, 0.8, 0.1, BRASS_DARK)
    mb.cyl((0, 5.55, zi - 0.41), (0, 5.55, zi - 0.46), 0.26, 0.26, CREAM, seg=10)
    mb.cyl((0, 5.55, zi - 0.46), (0, 5.55, zi - 0.49), 0.1, 0.1, BRASS_DARK, seg=8)
    # dark teal door leaves, swung open inward against the jambs (the way out)
    for s in (-1, 1):
        mb.box(s * 2.25, 2.55, zi - 1.25, 0.16, 5.0, 2.2, DOOR)
        mb.box(s * 2.15, 2.55, zi - 1.25, 0.04, 4.6, 1.9, DOOR_DARK)
        for yy in (1.2, 3.9):
            mb.box(s * 2.1, yy, zi - 0.6, 0.06, 0.22, 1.0, INK)
    # threshold plate
    mb.box(0, 0.02, zi - 0.3, 4.8, 0.04, 0.9, BRASS_DARK)
    # dusk outside beyond the doorway, so the opening reads as the way back out
    zb = o + WT / 2 + 0.05
    mb.box(0, 4.15, zb, 4.8, 2.1, 0.06, 0x3E5C78)
    mb.box(0, 2.55, zb, 4.8, 1.1, 0.06, 0xC98462)
    mb.box(0, 0.95, zb, 4.8, 2.3, 0.06, 0x6E5344)
    mb.box(0, -0.05, o + WT / 2 + 0.6, 4.8, 0.1, 1.2, 0x6E5344)
    mb.box(0, 2.02, zb - 0.02, 4.8, 0.08, 0.04, 0xF0C48A)
    mb.to_object(mat, parent=fr, origin=(0, 0, o), location=(0, 0, o))

    lt = empty("exit_door_light", (0, 6.35, zi - 0.45), root)
    lm = MB("exit_door_light_mesh")
    x, y, z = 0, 6.35, zi - 0.45
    lm.cyl((x, y + 0.3, z), (x, y + 0.55, z), 0.3, 0.18, BRASS_DARK, seg=8)
    lm.ball((x, y, z), 0.3, GLOW, seg=8, rings=5, scale=(1.2, 0.9, 1.0))
    lm.cyl((x, y - 0.05, z), (x, y + 0.08, z), 0.36, 0.36, BRASS, seg=10)
    for s in (-1, 1):
        lm.box(s * 1.6, y - 0.1, z + 0.1, 0.5, 0.3, 0.2, shade(GLOW, 0.9))
        lm.box(s * 1.6, y + 0.1, z + 0.1, 0.56, 0.08, 0.24, BRASS_DARK)
    lm.to_object(mat, parent=lt, origin=(x, y, z), location=(x, y, z))


def build_puddle(mat, root):
    bx, bz = 1.4, 1.6
    p = empty("hub_clean_puddle", (bx, 0.3, bz), root)
    mb = MB("hub_clean_puddle_mesh")
    seg = 24
    R = 2.25
    mb.cyl((bx, 0.05, bz), (bx, 0.3, bz), R, R, WATER, seg=seg, cap_col=WATER)
    # ripple rings and sparkle flecks, so the clean water reads by pattern
    for rr in (0.7, 1.35, 1.9):
        for i in range(seg):
            a0 = TAU * i / seg
            a1 = TAU * (i + 1) / seg
            if (i // 2) % 2 == 0:
                continue
            mb.face([(bx + math.cos(a0) * rr, 0.306, bz + math.sin(a0) * rr),
                     (bx + math.cos(a1) * rr, 0.306, bz + math.sin(a1) * rr),
                     (bx + math.cos(a1) * (rr + 0.07), 0.306, bz + math.sin(a1) * (rr + 0.07)),
                     (bx + math.cos(a0) * (rr + 0.07), 0.306, bz + math.sin(a0) * (rr + 0.07))], WATER_HI)
    for (dx, dz) in ((-0.9, 0.5), (0.6, -0.8), (1.2, 0.7), (-0.3, -1.4), (0.2, 0.9)):
        mb.box(bx + dx, 0.31, bz + dz, 0.22, 0.01, 0.06, WATER_HI, rot=(0, 0.6, 0))
        mb.box(bx + dx, 0.31, bz + dz, 0.06, 0.01, 0.22, WATER_HI, rot=(0, 0.6, 0))
    mb.to_object(mat, parent=p, origin=(bx, 0.3, bz), location=(bx, 0.3, bz))


def build_board_gauges(mat, root):
    nz = -HUB + 0.02
    for i, shape in enumerate(["triangle", "square", "diamond"]):
        gx = 3.0 + (i - 1) * 2.0
        gc = (gx, 4.55, nz + 0.52)
        g = empty(f"board_gauge_{i + 1}", gc, root)
        mb = MB(f"board_gauge_{i + 1}_mesh")
        # needle pointing into the hatched hazard zone (right). Phase 4 swings it to the dotted safe zone (left).
        a = math.radians(50)
        tip = (gc[0] + math.cos(a) * 0.58, gc[1] + math.sin(a) * 0.58, gc[2])
        tail = (gc[0] - math.cos(a) * 0.16, gc[1] - math.sin(a) * 0.16, gc[2])
        mb.cyl(tail, tip, 0.045, 0.012, INK, seg=5)
        mb.cyl((gc[0], gc[1], gc[2] - 0.02), (gc[0], gc[1], gc[2] + 0.05), 0.1, 0.1, BRASS_DARK, seg=8)
        mb.to_object(mat, parent=g, origin=gc, location=gc)


# ---------------------------------------------------------------- Wing 1: Pipeworks
CAT_TOP = 2.4
GRATE_X = -21.6
SQUEEZE_H = 0.55


def build_wing1(mb, roofmb):
    w = W1
    ox = w["x0"] - WT / 2
    wall_run(mb, "z", ox, w["z0"] - WT, w["z1"] + WT, [], +1, "wing1_west_wall")
    wall_run(mb, "x", w["z1"] + WT / 2, ox - WT / 2, -HUB - WT, [], -1, "wing1_north_wall")
    wall_run(mb, "x", w["z0"] - WT / 2, ox - WT / 2, -HUB - WT, [], +1, "wing1_south_wall")
    floor_slab(mb, ox - WT / 2, -HUB, w["z0"] - WT, w["z1"] + WT, shade(FLOOR, 0.92))
    floor_tiles(mb, w["x0"], w["x1"], w["z0"], w["z1"], 2.0, col=shade(GROUT, 1.05))
    window_high(mb, "x", w["z1"] + WT / 2, -14.0, -1, w=2.4)
    window_high(mb, "x", w["z0"] - WT / 2, -18.0, +1, w=2.4)
    window_high(mb, "z", ox, 3.6, +1, w=2.0)

    # catwalk along the north wall, reached by stairs near the entrance
    deck(mb, -21.2, -13.0, 3.6, 5.8, CAT_TOP)
    PLATFORMS.append(("wing1_catwalk", -21.2, -13.0, 3.6, 5.8, CAT_TOP))
    railing(mb, [(-21.2, 3.6), (-13.0, 3.6)], CAT_TOP)
    railing(mb, [(-21.2, 3.6), (-21.2, 5.8)], CAT_TOP)
    railing(mb, [(-21.2, 5.8), (-13.0, 5.8)], CAT_TOP, h=0.0 + 0.95)
    # support legs at the wall side and outer edge, kept off the walking line below? legs under deck edges
    for x in (-20.6, -17.0, -13.4):
        for z in (3.8, 5.6):
            mb.box(x, (CAT_TOP - 0.16) / 2, z, 0.16, CAT_TOP - 0.16, 0.16, RUST_DARK)
    stairs(mb, -10.2, 3.7, 5.7, -13.0, CAT_TOP, steps=8, axis="x")
    PLATFORMS.append(("wing1_stairs", -13.0, -10.2, 3.7, 5.7, CAT_TOP))
    solid_box("wing1_catwalk_under", -21.2, -13.0, 0, CAT_TOP - 0.2, 3.6, 5.8)

    # climbable vertical brass pipes beside the catwalk
    for i, (x, z) in enumerate(((-15.6, 3.25), (-18.6, 3.25))):
        mb.cyl((x, 0, z), (x, 7.6, z), 0.24, 0.24, BRASS, seg=10)
        for yy in (0.8, 1.8, 2.8, 3.8, 4.8, 5.8, 6.8):
            mb.cyl((x, yy, z), (x, yy + 0.1, z), 0.31, 0.31, BRASS_DARK, seg=10)
        mb.cyl((x, 0, z), (x, 0.18, z), 0.42, 0.42, BRASS_DARK, seg=10)
        mb.box(x, 6.9, z + 0.3, 0.12, 0.12, 0.6, IRON_DARK)
    # overhead pipe rack running west, with joints
    mb.tube_path([(-9.4, 6.6, -4.6), (-25.6, 6.6, -4.6)], 0.34, PIPE, seg=8)
    mb.tube_path([(-9.4, 5.7, -5.3), (-25.6, 5.7, -5.3)], 0.24, RUST, seg=8)
    mb.tube_path([(-24.8, 6.6, -4.6), (-25.4, 6.6, -4.6), (-25.4, 4.2, -4.6), (-25.4, 4.2, -1.0)], 0.3, PIPE, seg=8)
    for x in (-12, -16, -20, -24):
        pipe_flange(mb, (x, 6.6, -4.6), (1, 0, 0), 0.34)
        mb.box(x, 7.4, -5.0, 0.12, 1.6, 1.0, IRON_DARK)
    # drip spouts under the overhead pipe
    for x in (-13.5, -17.5, -20.0):
        mb.cyl((x, 6.3, -4.6), (x, 5.95, -4.6), 0.07, 0.05, PIPE_BAND, seg=6)
    # oil puddles below the drips
    for i, (x, z, r) in enumerate(((-13.5, -4.3, 1.1), (-17.5, -4.2, 0.9), (-20.0, -4.4, 0.8), (-15.4, -3.4, 0.6))):
        mb.blob((x, 0.015, z), r, OIL, seed=i + 1, squash=(1.3, 1, 0.8), wobble=0.16)
        mb.blob((x + 0.2, 0.02, z - 0.1), r * 0.45, OIL_SHEEN, seed=i + 4, squash=(1.2, 1, 0.7))

    # maintenance grate partition with a low squeeze gap
    gx = GRATE_X
    # frame
    mb.box(gx, 3.7, 0.0, 0.26, 0.22, 12.0, BRASS_DARK)
    mb.box(gx, SQUEEZE_H + 0.06, 0.0, 0.24, 0.12, 12.0, LAMP_WARM)   # painted lip marking the gap
    for z in (-5.9, -3.0, 3.0, 5.9):
        mb.box(gx, 1.85, z, 0.26, 3.7, 0.18, BRASS_DARK)
    # mesh bars
    z = -5.7
    while z < 5.8:
        mb.box(gx + 0.09, (SQUEEZE_H + 3.6) / 2, z, 0.04, 3.6 - SQUEEZE_H, 0.05, STEEL)
        z += 0.45
    y = SQUEEZE_H + 0.4
    while y < 3.5:
        mb.box(gx + 0.09, y, 0.0, 0.04, 0.05, 11.8, STEEL)
        y += 0.45
    for k in range(4):
        mb.box(gx - 0.9 + k * 0.6, 0.012, 0.0, 0.3, 0.012, 2.2, LAMP_WARM if k % 2 == 0 else INK)
    # side posts of the squeeze opening, with a triangle tag
    for z in (-1.3, 1.3):
        mb.box(gx, SQUEEZE_H / 2, z, 0.3, SQUEEZE_H, 0.22, BRASS_DARK)
    emblem(mb, "triangle", (gx + 0.12, 2.4, 0.0), "+x", 0.42, depth=0.03)
    solid_box("wing1_grate_north", gx - 0.15, gx + 0.15, SQUEEZE_H, 3.7, -6.0, -1.2)
    solid_box("wing1_grate_south", gx - 0.15, gx + 0.15, SQUEEZE_H, 3.7, 1.2, 6.0)
    solid_box("wing1_grate_over_gap", gx - 0.15, gx + 0.15, SQUEEZE_H, 3.7, -1.2, 1.2)

    # valve platform beyond the grate: low raised deck
    deck(mb, -25.8, -21.8, -5.8, 5.8, 0.35, thick=0.35, col=shade(STEEL, 0.9))
    PLATFORMS.append(("wing1_valve_platform", -25.8, -21.8, -5.8, 5.8, 0.35))
    # valve pipework on the west wall, feeding valve 1
    mb.tube_path([(-25.6, 2.15, 0.0), (-25.6, 7.8, 0.0)], 0.36, RUST, seg=10)
    mb.tube_path([(-25.6, 2.15, 0.0), (-25.2, 2.15, 0.0)], 0.3, RUST, seg=10)
    pipe_flange(mb, (-25.6, 4.6, 0.0), (0, 1, 0), 0.36)
    gauge_small(mb, (-25.55, 5.6, 1.3), "+x", 0.3)
    # pedestal for the filter housing
    pedestal(mb, -23.6, 3.2, y0=0.35, h=0.8)
    solid_box("wing1_part_pedestal", -24.3, -22.9, 0.35, 1.15, 2.5, 3.9)
    lantern(mb, -23.6, 5.8, 0.4, drop_from=EAVE - 0.4)
    lantern(mb, -16.5, 5.8, -1.0, drop_from=EAVE - 0.4)
    crate(mb, -11.0, 0, -4.9, 1.1, 0.3)
    barrel(mb, -12.4, -5.0, BARREL_B)
    solid_box("wing1_crate", -11.7, -10.3, 0, 1.1, -5.6, -4.2)
    solid_box("wing1_barrel", -12.9, -11.9, 0, 1.27, -5.5, -4.5)
    weeds(mb, -10.2, 5.4, 0.5)
    moss(mb, -25.2, -5.3, 0.7, seed=2)
    weeds(mb, -25.3, 5.3, 0.6)
    roof(roofmb, ox - WT / 2, -HUB - WT, w["z0"] - WT, w["z1"] + WT, teeth=3, axis="x")


def build_wing1_nodes(mat, root):
    # squeeze grate is part of the static wing mesh visually; add a marker empty for the gap
    empty("squeeze_grate_1", (GRATE_X, SQUEEZE_H / 2, 0.0), root)
    for i, (x, z) in enumerate(((-15.6, 3.25), (-18.6, 3.25))):
        empty(f"climb_pipe_{i + 1}", (x, 0, z), root)

    vc = (-24.75, 2.5, 0.0)
    v = empty("valve_1", vc, root)
    mb = MB("valve_1_mesh")
    valve_wheel(mb, vc, "+x", 1.05, "triangle")
    mb.to_object(mat, parent=v, origin=vc, location=vc)

    pc = (-23.6, 1.15, 3.2)
    p = empty("part_filter_housing", pc, root)
    mb = MB("part_filter_housing_mesh")
    x, y, z = pc
    mb.cyl((x, y, z), (x, y + 0.95, z), 0.42, 0.42, BRASS, seg=12)
    for yy in (0.12, 0.78):
        mb.cyl((x, y + yy, z), (x, y + yy + 0.1, z), 0.48, 0.48, BRASS_DARK, seg=12)
    # glass window showing the filter pleats
    mb.box(x + 0.4, y + 0.48, z, 0.06, 0.5, 0.42, GLASS_LIT)
    for k in range(4):
        mb.box(x + 0.44, y + 0.3 + k * 0.12, z, 0.02, 0.04, 0.36, CREAM)
    mb.cyl((x, y + 0.95, z), (x, y + 1.12, z), 0.3, 0.22, BRASS_DARK, seg=10)
    mb.cyl((x + 0.42, y + 0.48, z), (x + 0.62, y + 0.48, z), 0.12, 0.12, PIPE, seg=8)
    mb.cyl((x - 0.42, y + 0.48, z), (x - 0.62, y + 0.48, z), 0.12, 0.12, PIPE, seg=8)
    mb.to_object(mat, parent=p, origin=pc, location=pc)

    d = empty("wing1_drips", (-17.5, 5.95, -4.6), root)
    mb = MB("wing1_drips_mesh")
    for x, yy in ((-13.5, 5.4), (-17.5, 4.6), (-20.0, 5.1), (-17.5, 2.6)):
        mb.ball((x, yy, -4.6), 0.11, OIL, seg=6, rings=4, scale=(0.8, 1.4, 0.8))
    mb.cyl((-17.5, 5.95, -4.6), (-17.5, 5.6, -4.6), 0.05, 0.08, OIL, seg=6)
    mb.to_object(mat, parent=d, origin=(-17.5, 5.95, -4.6), location=(-17.5, 5.95, -4.6))


# ---------------------------------------------------------------- Wing 2: Vat Room
def vat(mb, x, z, r, h, col, leak_dir=(0, 1)):
    mb.cyl((x, 0, z), (x, 0.3, z), r + 0.25, r + 0.25, BRASS_DARK, seg=16)
    mb.cyl((x, 0.3, z), (x, h, z), r, r, col, seg=16)
    for yy in (0.8, h * 0.55, h - 0.35):
        mb.cyl((x, yy, z), (x, yy + 0.16, z), r + 0.08, r + 0.08, shade(col, 0.62), seg=16)
        for i in range(10):
            a = TAU * i / 10 + 0.3
            mb.ball((x + math.cos(a) * (r + 0.1), yy + 0.08, z + math.sin(a) * (r + 0.1)), 0.06, BRASS, seg=4, rings=3)
    # open top with murky contents
    mb.cyl((x, h, z), (x, h + 0.18, z), r + 0.14, r + 0.14, BRASS_DARK, seg=16)
    mb.cyl((x, h + 0.05, z), (x, h + 0.1, z), r - 0.08, r - 0.08, TOX_B, seg=16)
    # leaky seam streak down the front
    lx = x + leak_dir[0] * (r + 0.02)
    lz = z + leak_dir[1] * (r + 0.02)
    mb.box(lx, h * 0.45, lz, 0.16 if leak_dir[1] else 0.04, h * 0.7, 0.04 if leak_dir[1] else 0.16, TOX_DARK)
    solid_box(f"vat_{x:.1f}_{z:.1f}", x - r - 0.25, x + r + 0.25, 0, h + 0.18, z - r - 0.25, z + r + 0.25)


def build_wing2(mb, roofmb):
    w = W2
    ox = w["x1"] + WT / 2
    wall_run(mb, "z", ox, w["z0"] - WT, w["z1"] + WT, [], -1, "wing2_east_wall")
    wall_run(mb, "x", w["z1"] + WT / 2, HUB + WT, ox + WT / 2, [], -1, "wing2_north_wall")
    wall_run(mb, "x", w["z0"] - WT / 2, HUB + WT, ox + WT / 2, [], +1, "wing2_south_wall")
    floor_slab(mb, HUB, ox + WT / 2, w["z0"] - WT, w["z1"] + WT, shade(FLOOR, 0.9))
    floor_tiles(mb, w["x0"], w["x1"], w["z0"], w["z1"], 2.0)
    window_high(mb, "x", w["z1"] + WT / 2, 13.0, -1, w=2.4)
    window_high(mb, "x", w["z0"] - WT / 2, 20.0, +1, w=2.4)
    window_high(mb, "z", ox, -4.6, -1, w=2.0)

    vat(mb, 14.0, 4.6, 1.7, 4.2, VAT_A)
    vat(mb, 18.6, 4.9, 1.9, 5.0, VAT_B)
    vat(mb, 22.8, 4.2, 1.5, 3.8, VAT_C)
    # connecting pipes between vat tops and along the north wall
    mb.tube_path([(14.0, 4.6, 4.6), (14.0, 6.4, 4.6), (18.6, 6.4, 4.6), (18.6, 5.4, 4.9)], 0.2, PIPE, seg=8)
    mb.tube_path([(18.6, 6.4, 4.9), (22.8, 6.4, 4.9), (22.8, 4.2, 4.2)], 0.2, PIPE, seg=8)
    mb.tube_path([(11.0, 7.4, 6.4), (24.6, 7.4, 6.4)], 0.26, RUST, seg=8)
    gauge_small(mb, (16.3, 3.0, 6.75), "-z", 0.3)
    gauge_small(mb, (20.8, 3.2, 6.75), "-z", 0.3)

    # catwalk along the south wall to the far end, reached by stepping crates
    deck(mb, 15.0, 23.6, -6.8, -4.6, 2.2)
    PLATFORMS.append(("wing2_catwalk", 15.0, 23.6, -6.8, -4.6, 2.2))
    railing(mb, [(15.0, -4.6), (23.6, -4.6)], 2.2)
    railing(mb, [(23.6, -6.8), (23.6, -4.6)], 2.2)
    for x in (15.4, 19.3, 23.2):
        mb.box(x, 1.0, -6.5, 0.16, 2.0, 0.16, RUST_DARK)
        mb.box(x, 1.0, -4.9, 0.16, 2.0, 0.16, RUST_DARK)
    solid_box("wing2_catwalk_under", 15.0, 23.6, 0, 2.0, -6.8, -4.6)
    # stepping crates: 0.55, 1.1, 1.65 then deck at 2.2
    crate(mb, 12.0, 0, -5.7, 1.3, 0.1)
    # crate() makes a cube of side s, so stack smaller ones
    crate(mb, 13.3, 0, -5.7, 1.1, -0.15)
    crate(mb, 13.3, 1.1, -5.7, 0.55, 0.2)
    crate(mb, 14.4, 0, -5.7, 1.1, 0.05)
    crate(mb, 14.4, 1.1, -5.7, 1.0, -0.1)
    PLATFORMS.append(("wing2_step_1", 11.35, 12.65, -6.35, -5.05, 1.3))
    PLATFORMS.append(("wing2_step_2", 12.75, 13.85, -6.25, -5.15, 1.65))
    PLATFORMS.append(("wing2_step_3", 13.85, 14.95, -6.25, -5.15, 2.1))
    # ladder from catwalk end down near the valve? stairs at the east end down to the valve floor
    stairs(mb, -1.4, 22.2, 24.4, -4.6, 2.2, steps=7, axis="z")
    PLATFORMS.append(("wing2_stairs", 22.2, 24.4, -4.6, -1.4, 2.2))

    # valve 2 pipe on the east wall
    mb.tube_path([(24.6, 2.4, 0.6), (24.6, 7.6, 0.6)], 0.34, RUST, seg=10)
    mb.tube_path([(24.6, 2.4, 0.6), (24.2, 2.4, 0.6)], 0.28, RUST, seg=10)
    pipe_flange(mb, (24.6, 5.0, 0.6), (0, 1, 0), 0.34)
    pedestal(mb, 22.6, -2.6, h=0.9)
    solid_box("wing2_part_pedestal", 21.9, 23.3, 0, 0.9, -3.3, -1.9)

    lantern(mb, 12.5, 5.8, -1.5, drop_from=EAVE - 0.4)
    lantern(mb, 20.0, 5.8, -2.0, drop_from=EAVE - 0.4)
    barrel(mb, 10.4, 5.8, BARREL_C)
    solid_box("wing2_barrel", 9.9, 10.9, 0, 1.27, 5.3, 6.3)
    weeds(mb, 10.2, -6.4, 0.5)
    moss(mb, 24.3, 6.3, 0.6, seed=7)
    moss(mb, 10.0, 2.8, 0.5, seed=8)
    roof(roofmb, HUB + WT, ox + WT / 2, w["z0"] - WT, w["z1"] + WT, teeth=3, axis="x")


TOX_POOLS = [
    ("wing2_pool_a", 15.2, 0.2, 2.4, 1.7),
    ("wing2_pool_b", 19.6, -1.6, 2.8, 1.9),
    ("wing2_pool_c", 22.4, -0.2, 1.6, 1.3),
]


def build_toxin(mat, root):
    p = empty("wing2_toxin_pool", (19.6, 0.03, -1.6), root)
    mb = MB("wing2_toxin_pool_mesh")
    for i, (name, x, z, rx, rz) in enumerate(TOX_POOLS):
        mb.blob((x, 0.02, z), 1.0, TOX_DARK, seed=i + 2, squash=(rx + 0.25, 1, rz + 0.25), wobble=0.1)
        mb.blob((x, 0.035, z), 1.0, TOX_A if i != 1 else TOX_C, seed=i + 2, squash=(rx, 1, rz), wobble=0.1)
        # ridges: raised rings and bubble domes so the pool reads without colour
        for rr in (0.35, 0.65):
            seg = 22
            for k in range(seg):
                if k % 3 == 2:
                    continue
                a0 = TAU * k / seg
                a1 = TAU * (k + 1) / seg
                def P(a, f, yy):
                    return (x + math.cos(a) * rx * f, yy, z + math.sin(a) * rz * f)
                mb.face([P(a0, rr, 0.04), P(a1, rr, 0.04), P(a1, rr + 0.06, 0.075), P(a0, rr + 0.06, 0.075)], TOX_B)
                mb.face([P(a0, rr + 0.06, 0.075), P(a1, rr + 0.06, 0.075), P(a1, rr + 0.12, 0.04), P(a0, rr + 0.12, 0.04)], shade(TOX_A, 0.8))
        for (dx, dz, br) in ((0.3, 0.2, 0.28), (-0.5, -0.3, 0.22), (0.1, -0.5, 0.18), (-0.2, 0.45, 0.2)):
            mb.ball((x + dx * rx, 0.04, z + dz * rz), br, shade(TOX_B, 1.15), seg=7, rings=4, scale=(1, 0.7, 1))
    # dribbles from the vat leaks into the pools
    mb.blob((15.0, 0.025, 2.6), 0.5, TOX_DARK, seed=9, squash=(0.6, 1, 1.4))
    mb.to_object(mat, parent=p, origin=(19.6, 0.03, -1.6), location=(19.6, 0.03, -1.6))


def build_wing2_nodes(mat, root):
    vc = (23.75, 2.4, 0.6)
    v = empty("valve_2", vc, root)
    mb = MB("valve_2_mesh")
    valve_wheel(mb, vc, "-x", 1.05, "square")
    mb.to_object(mat, parent=v, origin=vc, location=vc)

    pc = (22.6, 0.9, -2.6)
    p = empty("part_pump_rotor", pc, root)
    mb = MB("part_pump_rotor_mesh")
    x, y, z = pc
    mb.cyl((x, y + 0.25, z), (x, y + 0.5, z), 0.62, 0.62, BRASS_DARK, seg=16)
    mb.cyl((x, y + 0.3, z), (x, y + 0.46, z), 0.5, 0.5, shade(BRASS, 0.8), seg=16)
    for i in range(8):
        a = TAU * i / 8
        mb.box(x + math.cos(a) * 0.34, y + 0.52, z + math.sin(a) * 0.34, 0.42, 0.26, 0.08, BRASS, rot=(0, -a + 0.5, 0))
    mb.cyl((x, y + 0.2, z), (x, y + 0.8, z), 0.16, 0.16, STEEL, seg=10)
    mb.cyl((x, y + 0.8, z), (x, y + 0.9, z), 0.2, 0.14, BRASS_DARK, seg=8)
    mb.to_object(mat, parent=p, origin=pc, location=pc)


# ---------------------------------------------------------------- Wing 3: Conveyor Loft
def build_wing3(mb, roofmb):
    w = W3
    oz = w["z0"] - WT / 2
    wall_run(mb, "x", oz, w["x0"] - WT, ALC["x1"] + WT, [], +1, "wing3_north_wall")
    wall_run(mb, "z", w["x0"] - WT / 2, oz - WT / 2, -HUB - WT / 2, [], +1, "wing3_west_wall")
    # east wall, with an opening into the alcove
    wall_run(mb, "z", w["x1"] + WT / 2, -HUB - WT / 2, oz - WT / 2, [(ALC["z0"] + 0.2, ALC["z1"] - 0.2, 0.0, 3.4)], -1, "wing3_east_wall")
    # south wall pieces are the hub north wall; fill the bit east of the hub? loft east edge x=0.5, hub ends at 9.2. The loft south side east of x=0.5 is alcove.
    floor_slab(mb, w["x0"] - WT, w["x1"] + WT, oz - WT / 2, -HUB, shade(FLOOR, 0.95))
    floor_tiles(mb, w["x0"], w["x1"], w["z0"], w["z1"], 2.0)
    # alcove
    a = ALC
    wall_run(mb, "z", a["x1"] + WT / 2, a["z0"] - WT, a["z1"] + WT, [], -1, "alcove_east_wall")
    wall_run(mb, "x", a["z1"] + WT / 2, w["x1"], a["x1"] + WT, [], -1, "alcove_north_wall")
    wall_run(mb, "x", a["z0"] - WT / 2, w["x1"], a["x1"] + WT, [], +1, "alcove_south_wall")
    floor_slab(mb, w["x1"], a["x1"] + WT, a["z0"] - WT, a["z1"] + WT, shade(FLOOR, 0.95))
    window_high(mb, "z", w["x0"] - WT / 2, -14.0, +1, w=2.2)
    window_high(mb, "z", w["x0"] - WT / 2, -22.0, +1, w=2.2)
    window_high(mb, "x", oz, -8.0, +1, w=2.2)

    # conveyor running north-south, west of centre, leaving a clear lane on the east
    cx0, cx1 = -9.6, -6.6
    cz0, cz1 = -23.6, -11.4
    for z in (cz0 + 0.4, (cz0 + cz1) / 2, cz1 - 0.4):
        for x in (cx0 + 0.1, cx1 - 0.1):
            mb.box(x, 0.45, z, 0.14, 0.9, 0.14, RUST_DARK)
    for x in (cx0, cx1):
        mb.box(x, 1.0, (cz0 + cz1) / 2, 0.12, 0.5, cz1 - cz0, STEEL_DARK)
    mb.box((cx0 + cx1) / 2, 0.86, (cz0 + cz1) / 2, cx1 - cx0 - 0.1, 0.08, cz1 - cz0, BELT)
    solid_box("wing3_conveyor", cx0, cx1, 0, 1.3, cz0, cz1)
    # crates riding the belt
    crate(mb, (cx0 + cx1) / 2, 1.25, -14.5, 1.0, 0.1)
    crate(mb, (cx0 + cx1) / 2, 1.25, -20.5, 0.9, -0.2)
    # hazard stripes on the side rails (pattern, not just colour)
    z = cz0 + 0.3
    k = 0
    while z < cz1 - 0.3:
        mb.box(cx1 + 0.01, 1.0, z, 0.02, 0.3, 0.3, LAMP_WARM if k % 2 == 0 else INK)
        z += 0.4
        k += 1

    # side alcove contents: crates and a barrel to duck behind
    crate(mb, 3.2, 0, -18.8, 1.1, 0.2)
    crate(mb, 3.3, 1.1, -18.9, 0.8, -0.2)
    barrel(mb, 3.4, -16.6, BARREL_A)
    solid_box("alcove_crates", 2.5, 3.9, 0, 1.9, -19.5, -18.1)
    solid_box("alcove_barrel", 2.9, 3.9, 0, 1.27, -17.1, -16.1)
    moss(mb, 1.2, -19.4, 0.5, seed=4)

    # valve 3 on the north wall
    mb.tube_path([(-5.5, 2.4, -25.1), (-5.5, 7.8, -25.1)], 0.34, RUST, seg=10)
    mb.tube_path([(-5.5, 2.4, -25.1), (-5.5, 2.4, -24.7)], 0.28, RUST, seg=10)
    pipe_flange(mb, (-5.5, 5.2, -25.1), (0, 1, 0), 0.34)
    mb.tube_path([(-11.0, 7.2, -24.9), (0.2, 7.2, -24.9)], 0.24, PIPE, seg=8)
    pedestal(mb, -2.6, -23.4, h=0.9)
    solid_box("wing3_part_pedestal", -3.3, -1.9, 0, 0.9, -24.1, -22.7)
    gauge_small(mb, (-8.6, 4.4, -25.25), "+z", 0.3)

    lantern(mb, -3.0, 5.8, -13.0, drop_from=EAVE - 0.4)
    lantern(mb, -8.0, 5.8, -18.0, drop_from=EAVE - 0.4)
    lantern(mb, -3.0, 5.8, -22.0, drop_from=EAVE - 0.4)
    crate(mb, -10.4, 0, -10.4, 1.1, 0.3)
    solid_box("wing3_crate", -11.1, -9.7, 0, 1.1, -11.1, -9.7)
    weeds(mb, -10.8, -24.6, 0.55)
    moss(mb, -0.2, -10.0, 0.5, seed=6)
    roof(roofmb, w["x0"] - WT, a["x1"] + WT, oz - WT / 2, -HUB - WT / 2, teeth=3, axis="z")


def gear(mb, c, facing, r, teeth=10, col=RUST):
    right, up, n = basis(facing)
    cc = Vector(c)
    mb.cyl(tuple(cc - n * 0.12), tuple(cc + n * 0.12), r, r, col, seg=18)
    mb.cyl(tuple(cc - n * 0.14), tuple(cc + n * 0.14), r * 0.62, r * 0.62, shade(col, 0.8), seg=14)
    mb.cyl(tuple(cc - n * 0.2), tuple(cc + n * 0.2), r * 0.2, r * 0.2, BRASS_DARK, seg=8)
    for i in range(teeth):
        a = TAU * i / teeth
        p = cc + right * (math.cos(a) * (r + 0.1)) + up * (math.sin(a) * (r + 0.1))
        if facing in ("+z", "-z"):
            mb.box(p.x, p.y, p.z, 0.26, 0.26, 0.22, shade(col, 0.9), rot=(0, 0, a))
        else:
            mb.box(p.x, p.y, p.z, 0.22, 0.26, 0.26, shade(col, 0.9), rot=(a, 0, 0))
    for i in range(4):
        a = TAU * i / 4 + 0.4
        p0 = cc + right * (math.cos(a) * r * 0.2) + up * (math.sin(a) * r * 0.2)
        p1 = cc + right * (math.cos(a) * r * 0.62) + up * (math.sin(a) * r * 0.62)
        mb.cyl(tuple(p0), tuple(p1), 0.06, 0.06, BRASS_DARK, seg=5)


def build_wing3_nodes(mat, root):
    # rollers
    cx0, cx1 = -9.6, -6.6
    cz0, cz1 = -23.6, -11.4
    rc = ((cx0 + cx1) / 2, 1.12, (cz0 + cz1) / 2)
    r = empty("conveyor_rollers", rc, root)
    mb = MB("conveyor_rollers_mesh")
    z = cz0 + 0.35
    while z < cz1 - 0.2:
        mb.cyl((cx0 + 0.12, 1.12, z), (cx1 - 0.12, 1.12, z), 0.17, 0.17, STEEL, seg=8)
        mb.cyl((cx0 + 0.12, 1.12, z), (cx0 + 0.2, 1.12, z), 0.2, 0.2, BRASS_DARK, seg=8)
        z += 0.55
    mb.to_object(mat, parent=r, origin=rc, location=rc)

    for i, (c, rad, face) in enumerate((((-3.2, 6.6, -16.5), 1.3, "+z"), ((-7.6, 6.9, -21.0), 0.95, "+z"))):
        g = empty(f"loft_gear_{i + 1}", c, root)
        mb = MB(f"loft_gear_{i + 1}_mesh")
        gear(mb, c, face, rad, teeth=12 if i == 0 else 9, col=RUST if i == 0 else BRASS_DARK)
        # hanger rod up to the roof
        mb.cyl((c[0], c[1], c[2]), (c[0], EAVE + 0.6, c[2]), 0.07, 0.07, INK, seg=6)
        mb.to_object(mat, parent=g, origin=c, location=c)

    vc = (-5.5, 2.4, -24.25)
    v = empty("valve_3", vc, root)
    mb = MB("valve_3_mesh")
    valve_wheel(mb, vc, "+z", 1.05, "diamond")
    mb.to_object(mat, parent=v, origin=vc, location=vc)

    pc = (-2.6, 0.9, -23.4)
    p = empty("part_pressure_seal", pc, root)
    mb = MB("part_pressure_seal_mesh")
    x, y, z = pc
    # ringed seal lying flat, with a raised inner ring and bolt holes
    seg = 20
    for (r0, r1, yy0, yy1, col) in ((0.66, 0.4, 0.0, 0.16, BRASS), (0.42, 0.26, 0.16, 0.26, BRASS_DARK), (0.26, 0.0, 0.0, 0.1, shade(BRASS, 0.85))):
        pass
    mb.cyl((x, y, z), (x, y + 0.16, z), 0.66, 0.66, BRASS, seg=seg)
    mb.cyl((x, y + 0.16, z), (x, y + 0.17, z), 0.44, 0.44, INK, seg=seg)
    mb.cyl((x, y + 0.16, z), (x, y + 0.28, z), 0.4, 0.4, BRASS_DARK, seg=seg)
    mb.cyl((x, y + 0.28, z), (x, y + 0.29, z), 0.22, 0.22, CREAM, seg=seg)
    for i in range(8):
        a = TAU * i / 8
        mb.cyl((x + math.cos(a) * 0.54, y + 0.16, z + math.sin(a) * 0.54), (x + math.cos(a) * 0.54, y + 0.2, z + math.sin(a) * 0.54), 0.05, 0.05, INK, seg=5)
    mb.to_object(mat, parent=p, origin=pc, location=pc)


# ---------------------------------------------------------------- export
def make_material():
    return fx.make_material("FactoryToon")


def quantize_colors(gltf, bin_chunk):
    """Store COLOR_0 as normalized unsigned bytes (VEC4, 4 bytes per vertex instead of 12)."""
    remap = {}
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            ai = prim["attributes"].get("COLOR_0")
            if ai is None:
                continue
            if ai in remap:
                prim["attributes"]["COLOR_0"] = remap[ai]
                continue
            acc = gltf["accessors"][ai]
            if acc["componentType"] != 5126 or acc["type"] != "VEC3":
                continue
            bv = gltf["bufferViews"][acc["bufferView"]]
            src = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            stride = bv.get("byteStride", 12)
            while len(bin_chunk) % 4:
                bin_chunk.append(0)
            off = len(bin_chunk)
            for k in range(acc["count"]):
                r, g, b = struct.unpack_from("<fff", bin_chunk, src + k * stride)
                bin_chunk += bytes(max(0, min(255, round(c * 255))) for c in (r, g, b)) + b"\xff"
            gltf["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": acc["count"] * 4, "target": 34962})
            gltf["accessors"].append({"bufferView": len(gltf["bufferViews"]) - 1, "componentType": 5121, "normalized": True,
                                      "count": acc["count"], "type": "VEC4"})
            remap[ai] = len(gltf["accessors"]) - 1
            prim["attributes"]["COLOR_0"] = remap[ai]
    used_acc = set()
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            used_acc.update(prim["attributes"].values())
            if "indices" in prim:
                used_acc.add(prim["indices"])
    acc_map, bv_map, new_accs, new_bvs = {}, {}, [], []
    new_bin = bytearray()
    for i, acc in enumerate(gltf["accessors"]):
        if i not in used_acc:
            continue
        acc = dict(acc)
        bvi = acc["bufferView"]
        if bvi not in bv_map:
            bv = gltf["bufferViews"][bvi]
            o = bv.get("byteOffset", 0)
            while len(new_bin) % 4:
                new_bin.append(0)
            chunk = bytes(bin_chunk[o:o + bv["byteLength"]])
            nb = {"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(chunk)}
            if "target" in bv:
                nb["target"] = bv["target"]
            if "byteStride" in bv:
                nb["byteStride"] = bv["byteStride"]
            new_bin += chunk
            new_bvs.append(nb)
            bv_map[bvi] = len(new_bvs) - 1
        acc["bufferView"] = bv_map[bvi]
        acc_map[i] = len(new_accs)
        new_accs.append(acc)
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            prim["attributes"] = {k: acc_map[v] for k, v in prim["attributes"].items()}
            if "indices" in prim:
                prim["indices"] = acc_map[prim["indices"]]
    gltf["accessors"] = new_accs
    gltf["bufferViews"] = new_bvs
    while len(new_bin) % 4:
        new_bin.append(0)
    gltf["buffers"][0]["byteLength"] = len(new_bin)
    bin_chunk[:] = new_bin


def sanitize_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, _length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2
    jlen, jtype = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
    gltf["asset"] = {"version": "2.0", "generator": "Octoventure", "copyright": "Octoventure"}
    gltf.pop("extras", None)
    for k in ("nodes", "meshes", "materials", "scenes"):
        for item in gltf.get(k, []):
            item.pop("extras", None)
    bin_chunk = bytearray(data[20 + jlen + 8:])
    quantize_colors(gltf, bin_chunk)
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js += b" " * ((4 - (len(js) % 4)) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk)
    out = bytearray(struct.pack("<III", 0x46546C67, 2, total))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(bin_chunk), 0x004E4942) + bin_chunk
    with open(path, "wb") as f:
        f.write(out)
    return gltf


def build_all():
    fx.PARENT_POS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = make_material()
    root = empty("factory_interior", (0, 0, 0))

    shell = MB("factory_interior_shell")
    roofmb = MB("factory_interior_roof")
    build_hub(shell, roofmb)
    shell.to_object(mat, parent=root)

    w1 = MB("wing1_pipeworks_static")
    build_wing1(w1, roofmb)
    w1.to_object(mat, parent=root)

    w2 = MB("wing2_vat_room_static")
    build_wing2(w2, roofmb)
    w2.to_object(mat, parent=root)

    w3 = MB("wing3_conveyor_loft_static")
    build_wing3(w3, roofmb)
    w3.to_object(mat, parent=root)

    roofmb.to_object(mat, parent=root)

    build_exit(mat, root)
    build_puddle(mat, root)
    build_board_gauges(mat, root)
    build_wing1_nodes(mat, root)
    build_toxin(mat, root)
    build_wing2_nodes(mat, root)
    build_wing3_nodes(mat, root)
    empty("interior_spawn", (0.0, 0.0, 6.4), root)
    return root


def render_previews(folder):
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 640
    scene.eevee.taa_render_samples = 16
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.55, 0.62, 0.66, 1)
    bg.inputs[1].default_value = 1.0

    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 2.6
    sun.angle = 0.3
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(35), math.radians(15), math.radians(-30))

    def point(x, y, z, power, color=(1.0, 0.82, 0.55)):
        ld = bpy.data.lights.new("p", "POINT")
        ld.energy = power
        ld.color = color
        ld.shadow_soft_size = 1.5
        ob = bpy.data.objects.new("p", ld)
        scene.collection.objects.link(ob)
        ob.location = (x, -z, y)

    for (x, y, z) in ((0, 6, 0), (-6, 5, 5), (6, 5, -5), (-17, 5, 0), (17, 5, 0), (-5, 5, -17), (-5, 5, -23), (2, 4, 7)):
        point(x, y, z, 900)

    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(frm, to):
        cam.location = (frm[0], -frm[2], frm[1])
        t = Vector((to[0], -to[2], to[1]))
        d = t - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    roof = bpy.data.objects.get("factory_interior_roof")
    shots = [
        ("interior_overview", (30, 40, 36), (-1, 0, -4), 40, True),
        ("interior_pump_hall", (0.2, 2.2, 7.6), (2.6, 3.6, -9), 24, False),
        ("interior_pipeworks", (-12.2, 1.9, -2.2), (-24.5, 1.5, 0.8), 22, False),
        ("interior_vat_room", (10.6, 2.6, -3.2), (22, 2.2, 1.5), 24, False),
        ("interior_conveyor_loft", (-4.6, 2.4, -10.4), (-6.0, 2.6, -24.5), 22, False),
        ("interior_exit", (-1.2, 2.6, -1.5), (0.2, 3.2, 9.4), 24, False),
    ]
    for name, frm, to, lens, hide_roof in shots:
        if roof:
            roof.hide_render = hide_roof
        look(frm, to)
        cam_data.lens = lens
        scene.render.filepath = os.path.join(folder, f"{name}.png")
        bpy.ops.render.render(write_still=True)
    if roof:
        roof.hide_render = False


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/factory_interior.glb")
    ap.add_argument("--previews", default=None)
    ap.add_argument("--no-export", action="store_true")
    args = ap.parse_args(argv)
    build_all()
    if not args.no_export:
        out = os.path.abspath(args.out)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
            export_vertex_color="MATERIAL", export_all_vertex_colors=True, export_materials="EXPORT", export_extras=False,
            export_copyright="Octoventure",
        )
        gltf = sanitize_glb(out)
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
        meshes = [o.name for o in bpy.data.objects if o.type == "MESH"]
        print(f"EXPORTED {args.out}: {os.path.getsize(out)} bytes, {tris} triangles, {len(meshes)} meshes")
        print("NODES", [n.get("name") for n in gltf.get("nodes", [])])
    if args.previews:
        render_previews(args.previews)


if __name__ == "__main__":
    main()

