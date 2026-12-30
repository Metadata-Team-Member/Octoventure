#!/usr/bin/env python3
"""
Octoventure - river-mouth water filtration station and sealed toxic waste canister.
Builds src/assets/models/filtration_unit.glb. Not wired into the game yet (Phase 5).

Local coordinates (glTF / Three.js, Y up, metres):
  origin  = centre of the plinth footprint, y = 0 at the ground the station stands on
  -X      = river side: the intake pipe reaches out toward -X and down into the water
  +X      = land side, where the sealed waste canister sits on its cradle
  +Z      = front, where the progress dial, the rotor window and the outflow chute face
  -Z      = back
  the plinth skirt reaches down to y = -0.8 so the station never hovers on a gentle slope

Usage (from the repository root):
  blender --background --python tools/blender/filtration_unit.py -- \
    --out src/assets/models/filtration_unit.glb --previews /tmp/filtration_previews
"""

import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import factory_exterior as fx  # noqa: E402
import factory_interior as fi  # noqa: E402  (oriented shape helpers, export sanitising)

MB = fx.MB
TAU = math.tau
shade = fx.shade

BRICK = fx.BRICK
BRICK_DARK = fx.BRICK_DARK
MORTAR = fx.MORTAR
PLINTH = fx.PLINTH
STONE = 0x8E8A82
STONE_DARK = 0x6B675F
STONE_LIGHT = 0xA9A398
IRON = fx.IRON
IRON_DARK = fx.IRON_DARK
PIPE = fx.PIPE
PIPE_BAND = fx.PIPE_BAND
BRASS = fx.BRASS
BRASS_DARK = fx.BRASS_DARK
CREAM = fx.CREAM
INK = fx.INK
DOOR = fx.DOOR
DOOR_DARK = fx.DOOR_DARK
GLASS_LIT = 0xBFE6EE
STEEL = 0x7C8488
WATER = 0x5CCBE4
WATER_DEEP = 0x2E9CC4
WATER_HI = 0xDDF7FC
TEAL = 0x2F6F78
TEAL_DARK = 0x214F57
HAZARD = 0xE8B23A
MOSS = 0x6E8A46
SAFE = 0x6FBF73

# progress dial
DIAL_C = (1.42, 1.2, 1.3)
DIAL_R = 0.56
NEEDLE_ZERO = 220.0      # degrees, standard maths angle (0 = +X, counter-clockwise) seen from the front (+Z)
NEEDLE_SWEEP = -260.0    # degrees; negative = clockwise when seen from the front
ROTOR_C = (-0.55, 1.62, 0.66)
CAN_C = (3.05, 0.0, 0.55)


def ticks_angle(pct):
    return math.radians(NEEDLE_ZERO + NEEDLE_SWEEP * pct / 100.0)


# ---------------------------------------------------------------- filter_base
def stone_block_ring(mb, x0, x1, z0, z1, y0, y1, step=0.62):
    """Low stone skirt made of chunky blocks around a rectangle."""
    def run(ax0, az0, ax1, az1):
        n = max(1, int(round(math.hypot(ax1 - ax0, az1 - az0) / step)))
        for i in range(n):
            t = (i + 0.5) / n
            x = ax0 + (ax1 - ax0) * t
            z = az0 + (az1 - az0) * t
            horiz = abs(ax1 - ax0) > abs(az1 - az0)
            sx = (abs(ax1 - ax0) / n) * 0.94 if horiz else 0.34
            sz = 0.34 if horiz else (abs(az1 - az0) / n) * 0.94
            col = (STONE, STONE_LIGHT, STONE_DARK)[i % 3]
            mb.box(x, (y0 + y1) / 2, z, sx, y1 - y0, sz, col)
    run(x0, z0, x1, z0)
    run(x0, z1, x1, z1)
    run(x0, z0, x0, z1)
    run(x1, z0, x1, z1)


def brick_band(mb, x0, x1, z0, z1, y0, y1):
    mb.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, BRICK)
    # mortar lines and staggered joints on the front and back
    rows = 3
    for r in range(1, rows):
        y = y0 + (y1 - y0) * r / rows
        for z in (z1 + 0.005, z0 - 0.005):
            mb.box((x0 + x1) / 2, y, z, x1 - x0, 0.035, 0.012, MORTAR)
    for r in range(rows):
        y = y0 + (y1 - y0) * (r + 0.5) / rows
        x = x0 + 0.3 + (0.3 if r % 2 else 0.0)
        while x < x1 - 0.1:
            for z in (z1 + 0.005, z0 - 0.005):
                mb.box(x, y, z, 0.03, (y1 - y0) / rows * 0.8, 0.012, MORTAR)
            x += 0.6


def dial(mb):
    cx, cy, cz = DIAL_C
    # brass post and dial body
    mb.cyl((cx, 0.42, cz - 0.1), (cx, cy - 0.3, cz - 0.1), 0.09, 0.09, BRASS_DARK, seg=8)
    mb.cyl((cx, cy, cz - 0.16), (cx, cy, cz + 0.02), DIAL_R + 0.1, DIAL_R + 0.1, BRASS_DARK, seg=24)
    mb.cyl((cx, cy, cz + 0.02), (cx, cy, cz + 0.07), DIAL_R + 0.04, DIAL_R + 0.04, BRASS, seg=24)
    mb.cyl((cx, cy, cz + 0.07), (cx, cy, cz + 0.085), DIAL_R - 0.04, DIAL_R - 0.04, CREAM, seg=24)
    # progress arc: small dots along the sweep
    for k in range(27):
        pct = k * 100 / 26
        a = ticks_angle(pct)
        rr = DIAL_R - 0.1
        mb.ball((cx + math.cos(a) * rr, cy + math.sin(a) * rr, cz + 0.09), 0.018, shade(TEAL, 1.1), seg=4, rings=3)
    # milestone marks, each a different shape so the dial reads without colour
    marks = ((25, "circle"), (50, "triangle"), (75, "square"), (100, "diamond"))
    for pct, kind in marks:
        a = ticks_angle(pct)
        rr = DIAL_R - 0.2
        mx, my = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        fi.flat_shape(mb, kind, (mx, my, cz + 0.085), "+z", 0.075, INK, 0.0, 0.012)
        # bold tick on the rim
        tx, ty = cx + math.cos(a) * (DIAL_R - 0.02), cy + math.sin(a) * (DIAL_R - 0.02)
        mb.box(tx, ty, cz + 0.092, 0.1, 0.035, 0.012, INK, rot=(0, 0, a))
    # 0 mark: a small bar at the start
    a = ticks_angle(0)
    mb.box(cx + math.cos(a) * (DIAL_R - 0.2), cy + math.sin(a) * (DIAL_R - 0.2), cz + 0.092, 0.07, 0.025, 0.012, INK, rot=(0, 0, a))
    # little droplet emblem under the dial centre
    mb.ball((cx, cy - 0.3, cz + 0.09), 0.06, WATER_DEEP, seg=6, rings=4, scale=(1, 1.25, 0.4))


def build_base(mat, root):
    b = fx.empty("filter_base", (0, 0, 0), root)
    mb = MB("filter_base_mesh")
    # buried skirt, stone blocks, brick body, stone cap
    mb.box(0, -0.5, 0, 4.5, 0.6, 3.3, STONE_DARK)
    stone_block_ring(mb, -2.3, 2.3, -1.7, 1.7, -0.22, 0.16, step=0.58)
    mb.box(0, -0.03, 0, 4.45, 0.38, 3.25, STONE_DARK)
    brick_band(mb, -2.15, 2.15, -1.55, 1.55, 0.16, 0.62)
    mb.box(0, 0.68, 0, 4.6, 0.14, 3.45, STONE_LIGHT)
    mb.box(0, 0.755, 0, 4.3, 0.02, 3.15, STONE)
    # moss patches on the skirt
    for (x, z, r) in ((-1.9, 1.72, 0.32), (1.6, -1.72, 0.26), (-2.32, -0.9, 0.22)):
        mb.blob((x, 0.165, z), r, MOSS, seg=8, wobble=0.2, seed=int(x * 3))

    # brass mounting frame: four posts and a top rail carrying the housing
    for (x, z) in ((-1.45, -0.85), (0.35, -0.85), (-1.45, 0.5), (0.35, 0.5)):
        mb.box(x, 1.35, z, 0.12, 1.2, 0.12, BRASS_DARK)
        mb.box(x, 0.8, z, 0.2, 0.08, 0.2, BRASS)
    mb.box(-0.55, 1.98, -0.85, 2.1, 0.1, 0.12, BRASS)
    mb.box(-0.55, 1.98, 0.5, 2.1, 0.1, 0.12, BRASS)
    mb.box(-1.45, 1.98, -0.17, 0.12, 0.1, 1.5, BRASS)
    mb.box(0.35, 1.98, -0.17, 0.12, 0.1, 1.5, BRASS)
    # saddle under the housing
    mb.box(-0.55, 0.84, -0.17, 1.5, 0.16, 1.1, BRASS_DARK)

    # intake: pipe from the housing out to the river side (-X), sloping gently down to a grate at the water's edge
    mb.cyl((-1.15, 1.2, -0.17), (-2.05, 1.2, -0.17), 0.17, 0.17, PIPE, seg=10)
    mb.ball((-2.05, 1.2, -0.17), 0.18, PIPE, seg=8, rings=5)
    mb.cyl((-2.05, 1.2, -0.17), (-2.75, 0.42, -0.17), 0.17, 0.17, PIPE, seg=10)
    mb.ball((-2.75, 0.42, -0.17), 0.18, PIPE, seg=8, rings=5)
    mb.cyl((-2.75, 0.42, -0.17), (-3.75, 0.02, -0.17), 0.17, 0.17, PIPE, seg=10)
    mb.cyl((-1.5, 1.2, -0.17), (-1.6, 1.2, -0.17), 0.23, 0.23, PIPE_BAND, seg=10)
    mb.cyl((-2.62, 0.56, -0.17), (-2.68, 0.5, -0.17), 0.23, 0.23, PIPE_BAND, seg=10)
    # intake grate: brass collar and a round grate facing out toward the river
    d = Vector((-1.0, -0.4, 0)).normalized()
    g0 = Vector((-3.75, 0.02, -0.17))
    g1 = g0 + d * 0.3
    mb.cyl(tuple(g0), tuple(g1), 0.26, 0.26, BRASS_DARK, seg=12, cap=False)
    mb.cyl(tuple(g1 - d * 0.015), tuple(g1 + d * 0.015), 0.22, 0.22, INK, seg=12)
    side = Vector((0, 0, 1))
    up2 = d.cross(side).normalized()
    for k in (-1, 0, 1):
        c = g1 + d * 0.02 + up2 * (k * 0.1)
        mb.cyl(tuple(c - side * 0.2), tuple(c + side * 0.2), 0.016, 0.016, BRASS, seg=4)
        c = g1 + d * 0.025 + side * (k * 0.1)
        mb.cyl(tuple(c - up2 * 0.2), tuple(c + up2 * 0.2), 0.016, 0.016, BRASS, seg=4)

    # clean outflow chute on the front (+Z), from the housing down to a little stone lip
    mb.cyl((-0.55, 1.05, 0.45), (-0.55, 0.86, 1.2), 0.16, 0.16, PIPE, seg=10)
    mb.box(-0.55, 0.66, 1.62, 0.62, 0.08, 0.9, BRASS_DARK, rot=(-0.42, 0, 0))
    for s in (-1, 1):
        mb.box(-0.55 + s * 0.31, 0.76, 1.62, 0.06, 0.2, 0.9, BRASS, rot=(-0.42, 0, 0))
    mb.box(-0.55, 0.2, 1.95, 0.9, 0.4, 0.36, STONE)
    mb.box(-0.55, 0.41, 1.95, 0.7, 0.04, 0.26, WATER_DEEP)

    # front pipe from housing to dial post area: a brass feed pipe
    mb.cyl((0.2, 1.25, -0.17), (0.95, 1.25, -0.17), 0.09, 0.09, BRASS, seg=8)
    mb.cyl((0.95, 1.25, -0.17), (0.95, 1.25, 0.9), 0.09, 0.09, BRASS, seg=8)
    mb.ball((0.95, 1.25, -0.17), 0.1, BRASS_DARK, seg=6, rings=4)

    dial(mb)

    # rotor window housing: brass ring on the front of the filter chamber, with glass behind the rotor
    rx, ry, rz = ROTOR_C
    mb.cyl((rx, ry, rz - 0.2), (rx, ry, rz - 0.02), 0.66, 0.66, BRASS_DARK, seg=20)
    mb.cyl((rx, ry, rz - 0.02), (rx, ry, rz + 0.0), 0.56, 0.56, DOOR_DARK, seg=20)
    mb.to_object(mat, parent=b, origin=(0, 0, 0), location=(0, 0, 0))
    return b


# ---------------------------------------------------------------- filter_housing (matches part_filter_housing)
def build_housing(mat, root):
    hc = (-0.55, 0.92, -0.17)
    h = fx.empty("filter_housing", hc, root)
    mb = MB("filter_housing_mesh")
    x, y, z = hc
    mb.cyl((x, y, z), (x, y + 1.5, z), 0.62, 0.62, BRASS, seg=16)
    for yy in (0.16, 1.24):
        mb.cyl((x, y + yy, z), (x, y + yy + 0.14, z), 0.7, 0.7, BRASS_DARK, seg=16)
    # rivets around the bands
    for yy in (0.23, 1.31):
        for i in range(12):
            a = TAU * i / 12
            mb.ball((x + math.cos(a) * 0.705, y + yy, z + math.sin(a) * 0.705), 0.035, BRASS, seg=4, rings=3)
    # side window showing the filter pleats (on the -X side, river side)
    mb.box(x - 0.6, y + 0.75, z, 0.06, 0.7, 0.56, GLASS_LIT)
    for k in range(5):
        mb.box(x - 0.64, y + 0.5 + k * 0.13, z, 0.02, 0.05, 0.5, CREAM)
    # top neck
    mb.cyl((x, y + 1.5, z), (x, y + 1.66, z), 0.42, 0.34, BRASS_DARK, seg=12)
    # side pipe stubs
    mb.cyl((x, y + 0.75, z - 0.62), (x, y + 0.75, z - 0.86), 0.14, 0.14, PIPE, seg=8)
    mb.to_object(mat, parent=h, origin=hc, location=hc)


# ---------------------------------------------------------------- filter_rotor (matches part_pump_rotor), spin axis Z
def build_rotor(mat, root):
    rc = ROTOR_C
    r = fx.empty("filter_rotor", rc, root)
    mb = MB("filter_rotor_mesh")
    x, y, z = rc
    mb.cyl((x, y, z + 0.0), (x, y, z + 0.1), 0.5, 0.5, BRASS_DARK, seg=18)
    mb.cyl((x, y, z + 0.02), (x, y, z + 0.09), 0.42, 0.42, shade(BRASS, 0.8), seg=18)
    for i in range(8):
        a = TAU * i / 8
        mb.box(x + math.cos(a) * 0.27, y + math.sin(a) * 0.27, z + 0.13, 0.36, 0.1, 0.12, BRASS, rot=(0, 0, a + 0.5))
    mb.cyl((x, y, z + 0.02), (x, y, z + 0.24), 0.13, 0.13, STEEL, seg=10)
    mb.cyl((x, y, z + 0.24), (x, y, z + 0.3), 0.16, 0.1, BRASS_DARK, seg=8)
    # front brass ring frame around the window (fixed look, part of the rotor node but symmetric)
    mb.to_object(mat, parent=r, origin=rc, location=rc)
    # ring frame stays on the base? keep it with the rotor: it is rotationally symmetric, so spinning is invisible.


# ---------------------------------------------------------------- filter_seal (matches part_pressure_seal)
def build_seal(mat, root):
    sc = (-0.55, 2.56, -0.17)
    s = fx.empty("filter_seal", sc, root)
    mb = MB("filter_seal_mesh")
    x, y, z = sc
    mb.cyl((x, y, z), (x, y + 0.16, z), 0.66, 0.66, BRASS, seg=20)
    mb.cyl((x, y + 0.16, z), (x, y + 0.17, z), 0.44, 0.44, INK, seg=20)
    mb.cyl((x, y + 0.16, z), (x, y + 0.28, z), 0.4, 0.4, BRASS_DARK, seg=20)
    mb.cyl((x, y + 0.28, z), (x, y + 0.29, z), 0.22, 0.22, CREAM, seg=20)
    for i in range(8):
        a = TAU * i / 8
        mb.cyl((x + math.cos(a) * 0.54, y + 0.16, z + math.sin(a) * 0.54), (x + math.cos(a) * 0.54, y + 0.2, z + math.sin(a) * 0.54), 0.05, 0.05, INK, seg=5)
    # clamp wheel on top
    mb.cyl((x, y + 0.29, z), (x, y + 0.5, z), 0.07, 0.07, STEEL, seg=8)
    mb.cyl((x, y + 0.46, z), (x, y + 0.52, z), 0.24, 0.24, BRASS_DARK, seg=12, cap=False)
    for i in range(4):
        a = TAU * i / 4
        mb.box(x + math.cos(a) * 0.12, y + 0.49, z + math.sin(a) * 0.12, 0.24, 0.04, 0.04, BRASS_DARK, rot=(0, -a, 0))
    mb.to_object(mat, parent=s, origin=sc, location=sc)


# ---------------------------------------------------------------- filter_gauge_needle
def build_needle(mat, root):
    nc = DIAL_C
    n = fx.empty("filter_gauge_needle", nc, root)
    mb = MB("filter_gauge_needle_mesh")
    cx, cy, cz = nc
    a = ticks_angle(0)
    tip = (cx + math.cos(a) * 0.4, cy + math.sin(a) * 0.4, cz + 0.12)
    tail = (cx - math.cos(a) * 0.12, cy - math.sin(a) * 0.12, cz + 0.12)
    mb.cyl(tail, tip, 0.04, 0.01, INK, seg=5)
    mb.cyl((cx, cy, cz + 0.085), (cx, cy, cz + 0.15), 0.075, 0.075, BRASS_DARK, seg=10)
    mb.to_object(mat, parent=n, origin=nc, location=nc)


# ---------------------------------------------------------------- filter_water_stream
def build_stream(mat, root):
    st = fx.empty("filter_water_stream", (-0.55, 0.8, 1.25), root)
    mb = MB("filter_water_stream_mesh")
    # ribbon leaving the chute lip and falling into the little pool on the stone lip
    pts = [(-0.55, 0.74, 1.22), (-0.55, 0.66, 1.5), (-0.55, 0.52, 1.74), (-0.55, 0.42, 1.92)]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        w0 = 0.22 + i * 0.02
        mb.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w0 * 2, 0.05,
               math.dist(a, b) + 0.02, WATER if i % 2 == 0 else WATER_DEEP,
               rot=(math.atan2(a[1] - b[1], b[2] - a[2]), 0, 0))
    # sparkles
    for (x, y, z, r) in ((-0.72, 0.6, 1.6, 0.035), (-0.4, 0.5, 1.8, 0.03), (-0.56, 0.46, 1.98, 0.04), (-0.3, 0.44, 1.9, 0.025)):
        mb.ball((x, y, z), r, WATER_HI, seg=4, rings=3)
    # splash pool
    mb.blob((-0.55, 0.435, 1.95), 0.3, WATER, seg=10, squash=(1.1, 0.08, 0.8), wobble=0.1, seed=2)
    mb.to_object(mat, parent=st, origin=(-0.55, 0.8, 1.25), location=(-0.55, 0.8, 1.25))


# ---------------------------------------------------------------- waste_canister
def build_canister(mat, root):
    cx, _, cz = CAN_C
    # cradle on the ground beside the station
    c = fx.empty("waste_canister", (cx, 0.0, cz), root)
    mb = MB("waste_canister_mesh")
    for s in (-1, 1):
        mb.box(cx + s * 0.42, 0.12, cz, 0.12, 0.24, 0.9, BRASS_DARK)
    mb.box(cx, 0.2, cz, 1.0, 0.08, 0.8, BRASS)
    y0 = 0.24
    mb.cyl((cx, y0, cz), (cx, y0 + 1.25, cz), 0.46, 0.46, TEAL, seg=16)
    for yy in (0.12, 0.62, 1.08):
        mb.cyl((cx, y0 + yy, cz), (cx, y0 + yy + 0.1, cz), 0.5, 0.5, BRASS_DARK, seg=16)
        for i in range(10):
            a = TAU * i / 10
            mb.ball((cx + math.cos(a) * 0.505, y0 + yy + 0.05, cz + math.sin(a) * 0.505), 0.035, BRASS, seg=4, rings=3)
    mb.cyl((cx, y0 + 1.25, cz), (cx, y0 + 1.36, cz), 0.48, 0.4, TEAL_DARK, seg=16)
    mb.cyl((cx, y0 + 1.36, cz), (cx, y0 + 1.44, cz), 0.2, 0.2, BRASS, seg=10)
    # carry handle
    mb.cyl((cx - 0.22, y0 + 1.4, cz), (cx - 0.22, y0 + 1.66, cz), 0.035, 0.035, BRASS, seg=6)
    mb.cyl((cx + 0.22, y0 + 1.4, cz), (cx + 0.22, y0 + 1.66, cz), 0.035, 0.035, BRASS, seg=6)
    mb.cyl((cx - 0.24, y0 + 1.66, cz), (cx + 0.24, y0 + 1.66, cz), 0.04, 0.04, BRASS, seg=6)
    # hazard triangle emblem on the front (+Z), embossed: yellow triangle, dark outline, dark "!"
    ez = cz + 0.46
    ey = y0 + 0.66
    tri = fx.glyph("triangle", 0.27)
    fi.place_poly(mb, fx.scale_poly(tri, 1.18), (cx, ey, ez), "+z", 0.0, 0.02, INK)
    fi.place_poly(mb, tri, (cx, ey, ez), "+z", 0.02, 0.04, HAZARD)
    mb.box(cx, ey + 0.03, ez + 0.05, 0.045, 0.17, 0.012, INK)
    mb.box(cx, ey - 0.12, ez + 0.05, 0.05, 0.05, 0.012, INK)
    mb.to_object(mat, parent=c, origin=(cx, 0.0, cz), location=(cx, 0.0, cz))


def build_all():
    fx.PARENT_POS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = fi.make_material()
    root = fx.empty("filtration_unit", (0, 0, 0))
    build_base(mat, root)
    build_housing(mat, root)
    build_rotor(mat, root)
    build_seal(mat, root)
    build_needle(mat, root)
    build_stream(mat, root)
    build_canister(mat, root)
    fx.empty("filter_site_marker", (0, 0, 0), root)
    return root


def render_previews(folder, needle_pct=None):
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.eevee.taa_render_samples = 24
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.62, 0.74, 0.78, 1)
    bg.inputs[1].default_value = 1.0

    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.0
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), 0, math.radians(-35))

    # preview ground: river on the -X side, bank on the rest
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.36, 0.26, 1)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(4, 0, -0.02))
    bpy.context.object.data.materials.append(gm)
    wm = bpy.data.materials.new("river")
    wm.use_nodes = True
    wm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.36, 0.42, 1)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(-7.0, 0, -0.12))
    bpy.context.object.scale = (6.0, 20, 1)
    bpy.context.object.data.materials.append(wm)

    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(frm, to):
        cam.location = (frm[0], -frm[2], frm[1])
        t = Vector((to[0], -to[2], to[1]))
        d = t - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    shots = [
        ("filtration_assembled", (5.6, 3.6, 8.2), (0.1, 1.2, 0.2), 38),
        ("filtration_closeup", (2.6, 2.2, 5.0), (1.0, 1.25, 0.6), 50),
    ]
    for name, frm, to, lens in shots:
        look(frm, to)
        cam_data.lens = lens
        scene.render.filepath = os.path.join(folder, f"{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/filtration_unit.glb")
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
        gltf = fi.sanitize_glb(out)
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
        print(f"EXPORTED {args.out}: {os.path.getsize(out)} bytes, {tris} triangles")
        for n in gltf.get("nodes", []):
            print("NODE", n.get("name"), n.get("translation"), "mesh" if "mesh" in n else "", n.get("children"))
        print("MATS", [m.get("name") for m in gltf.get("materials", [])], "IMAGES", len(gltf.get("images", [])))
    if args.previews:
        render_previews(args.previews)


if __name__ == "__main__":
    main()
