#!/usr/bin/env python3
"""
Octoventure - secret wasteland mountain entrance and volcanic lava-pit cavern.
Builds:
  - src/assets/models/lava_entrance.glb
  - src/assets/models/lava_cavern.glb

Local coordinates (glTF / Three.js, Y up, metres):
  lava_entrance.glb:
    origin = archway threshold at ground level (y = 0)
    +Z     = outward toward the wasteland (south when seated at yaw = 0)
    -Z     = recessed into the mountain flank
    plinth skirt extends to y = -1.5 so it embeds cleanly on the foothill slope

  lava_cavern.glb:
    origin = entrance archway threshold (z = 0, y = 0)
    -Z     = deeper into the cavern along the winding rocky path to the circular
             overlook (z = -42.5) and the glowing lava pit (z = -55.0)
    cavern_ceiling is a separate node so gameplay can hide it for a clean camera.

Usage (from repository root):
  blender --background --python tools/blender/lava_cavern.py -- \
    --out-entrance src/assets/models/lava_entrance.glb \
    --out-cavern src/assets/models/lava_cavern.glb \
    --previews /tmp/lava_previews
"""

import argparse
import math
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import factory_exterior as fx  # noqa: E402
import factory_interior as fi  # noqa: E402

MB = fx.MB
TAU = math.tau
shade = fx.shade

# Warm storybook volcanic palette (distinct luminance steps, colour-blind friendly)
BASALT = 0x524A59
BASALT_DARK = 0x3C3643
BASALT_LIGHT = 0x6F6678
STONE = 0x6A646E
STONE_WARM = 0x7E7478
STONE_HI = 0x998E8E
RECESS = 0x1A151D
BRASS = 0xC89B3C
BRASS_DARK = 0x8C6824
TEAL = 0x2F6F78
TEAL_DARK = 0x214F57
HAZARD = 0xE8B23A
INK = 0x1B181F

# Glowing volcanic tones
AMBER = 0xF5A623
AMBER_HI = 0xFFD97D
GOLD = 0xFFE89E
LAVA_HOT = 0xFFF099
LAVA_BRIGHT = 0xFFB830
LAVA_MID = 0xF0681C
LAVA_DEEP = 0xB83214
LAVA_CRUST = 0x4A2624
PUFF_CORE = 0xFFF8DC
PUFF_GOLD = 0xFFD86B
PUFF_MIST = 0xFFEAB0


def path_x(z):
    """Smooth S-curve centreline for the rocky path between z = -2 and z = -37."""
    if z >= -3.0 or z <= -37.0:
        return 0.0
    t = (-z - 3.0) / 34.0
    env = math.sin(math.pi * t) ** 1.35
    return 3.2 * math.sin(TAU * t) * env


def path_dx_dz(z):
    eps = 0.05
    return (path_x(z + eps) - path_x(z - eps)) / (2.0 * eps)


def add_crystal_cluster(mb, x, y, z, scale=1.0, seed=0, col=AMBER, tip_col=AMBER_HI):
    rng = random.Random(seed)
    count = 4
    for i in range(count):
        ang = TAU * i / count + rng.uniform(-0.3, 0.3)
        tilt = rng.uniform(0.12, 0.42) if i > 0 else rng.uniform(0.0, 0.12)
        h = (0.75 + rng.uniform(0.0, 0.45)) * scale * (1.15 if i == 0 else 0.78)
        r = (0.14 + rng.uniform(0.0, 0.06)) * scale
        ox = x + math.cos(ang) * r * (0.0 if i == 0 else 1.2)
        oz = z + math.sin(ang) * r * (0.0 if i == 0 else 1.2)
        tx = ox + math.cos(ang) * math.sin(tilt) * h
        ty = y + math.cos(tilt) * h
        tz = oz + math.sin(ang) * math.sin(tilt) * h
        mx = ox + (tx - ox) * 0.65
        my = y + (ty - y) * 0.65
        mz = oz + (tz - oz) * 0.65
        mb.cyl((ox, y - 0.05, oz), (mx, my, mz), r, r * 0.85, col, seg=5, cap=True, smooth=False)
        mb.cyl((mx, my, mz), (tx, ty, tz), r * 0.85, 0.015 * scale, tip_col, seg=5, cap=True, smooth=False)


def add_stone_lantern(mb, x, y, z, scale=1.0):
    # Chunky basalt post + brass cap + warm glowing amber core
    mb.cyl((x, y - 0.1, z), (x, y + 0.25 * scale, z), 0.34 * scale, 0.28 * scale, BASALT_LIGHT, seg=6, smooth=False)
    mb.cyl((x, y + 0.25 * scale, z), (x, y + 1.15 * scale, z), 0.22 * scale, 0.18 * scale, STONE, seg=6, smooth=False)
    mb.cyl((x, y + 1.15 * scale, z), (x, y + 1.26 * scale, z), 0.30 * scale, 0.28 * scale, BRASS_DARK, seg=6, smooth=False)
    mb.cyl((x, y + 1.26 * scale, z), (x, y + 1.66 * scale, z), 0.20 * scale, 0.20 * scale, AMBER_HI, seg=6, smooth=False)
    mb.cyl((x, y + 1.66 * scale, z), (x, y + 1.88 * scale, z), 0.34 * scale, 0.08 * scale, BRASS, seg=6, smooth=False)
    # 3 slim corner struts around lantern glass
    for i in range(3):
        a = TAU * i / 3.0
        px = x + math.cos(a) * 0.22 * scale
        pz = z + math.sin(a) * 0.22 * scale
        mb.cyl((px, y + 1.24 * scale, pz), (px, y + 1.68 * scale, pz), 0.025 * scale, 0.025 * scale, BRASS_DARK, seg=4)


def add_boulder(mb, x, y, z, rx, ry, rz, col=BASALT, seed=0):
    rng = random.Random(seed)
    rot = (rng.uniform(-0.25, 0.25), rng.uniform(0, TAU), rng.uniform(-0.25, 0.25))
    mb.ball((x, y, z), 1.0, col, seg=7, rings=4, scale=(rx, ry, rz), rot=rot)


def add_basalt_arch(mb, cz, span_half=2.0, arch_h=3.3, depth=1.6, skirt=0.0):
    """Chunky stepped basalt archway centred at x=0, z=cz, open along Z."""
    # Side plinths + pillars
    for s in (-1, 1):
        px = s * (span_half + 0.65)
        if skirt > 0:
            mb.box(px, -skirt * 0.5, cz, 1.55, skirt, depth + 0.6, BASALT_DARK)
        mb.box(px, 0.35, cz, 1.5, 0.7, depth + 0.45, BASALT)
        mb.box(px, 1.55, cz, 1.22, 1.75, depth + 0.2, BASALT_LIGHT)
        mb.box(px, 2.6, cz, 1.38, 0.42, depth + 0.38, STONE)
        # Carved brass band
        mb.box(px, 2.38, cz, 1.26, 0.10, depth + 0.26, BRASS_DARK)

    # Stepped arch voussoirs over the opening
    steps = 7
    for i in range(steps):
        t = i / (steps - 1)
        ang = math.pi * (0.08 + 0.84 * t)
        ax = math.cos(ang) * (span_half + 0.45)
        ay = 2.45 + math.sin(ang) * (arch_h - 1.65)
        col = STONE_WARM if i == steps // 2 else (BASALT_LIGHT if i % 2 == 0 else STONE)
        w = 0.82 if i == steps // 2 else 0.68
        h = 0.88 if i == steps // 2 else 0.66
        mb.box(ax, ay, cz, w, h, depth + 0.32, col, rot=(0, 0, ang - math.pi * 0.5))

    # Top basalt lintel / mountain brow
    mb.box(0.0, arch_h + 1.05, cz - 0.15, span_half * 2.0 + 3.2, 0.95, depth + 0.7, BASALT)
    mb.box(0.0, arch_h + 1.70, cz - 0.35, span_half * 2.0 + 2.2, 0.65, depth + 0.5, BASALT_DARK)


def build_waste_canister(mb, cx, cy, cz):
    """Matches filtration_unit.py waste_canister: dark teal & brass + hazard triangle."""
    y0 = cy
    mb.cyl((cx, y0, cz), (cx, y0 + 1.15, cz), 0.42, 0.42, TEAL, seg=14)
    for yy in (0.12, 0.58, 0.98):
        mb.cyl((cx, y0 + yy, cz), (cx, y0 + yy + 0.09, cz), 0.46, 0.46, BRASS_DARK, seg=14)
        for i in range(8):
            a = TAU * i / 8
            mb.ball((cx + math.cos(a) * 0.465, y0 + yy + 0.045, cz + math.sin(a) * 0.465), 0.032, BRASS, seg=4, rings=3)
    mb.cyl((cx, y0 + 1.15, cz), (cx, y0 + 1.26, cz), 0.44, 0.36, TEAL_DARK, seg=14)
    mb.cyl((cx, y0 + 1.26, cz), (cx, y0 + 1.34, cz), 0.18, 0.18, BRASS, seg=10)
    # Carry handle
    mb.cyl((cx - 0.20, y0 + 1.30, cz), (cx - 0.20, y0 + 1.54, cz), 0.032, 0.032, BRASS, seg=6)
    mb.cyl((cx + 0.20, y0 + 1.30, cz), (cx + 0.20, y0 + 1.54, cz), 0.032, 0.032, BRASS, seg=6)
    mb.cyl((cx - 0.22, y0 + 1.54, cz), (cx + 0.22, y0 + 1.54, cz), 0.036, 0.036, BRASS, seg=6)
    # Hazard triangle emblem on both +Z and -Z so it reads from any angle
    for sign, facing in ((1, "+z"), (-1, "-z")):
        ez = cz + sign * 0.42
        ey = y0 + 0.60
        tri = fx.glyph("triangle", 0.24)
        fi.place_poly(mb, fx.scale_poly(tri, 1.18), (cx, ey, ez), facing, 0.0, 0.02, INK)
        fi.place_poly(mb, tri, (cx, ey, ez), facing, 0.02, 0.04, HAZARD)
        mb.box(cx, ey + 0.025, ez + sign * 0.046, 0.04, 0.15, 0.012, INK)
        mb.box(cx, ey - 0.105, ez + sign * 0.046, 0.045, 0.045, 0.012, INK)


# =====================================================================
# MODEL 1: lava_entrance.glb
# =====================================================================
def build_entrance():
    fx.PARENT_POS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = fi.make_material()
    root = fx.empty("lava_entrance", (0, 0, 0))

    # 1. entrance_body
    body_empty = fx.empty("entrance_body", (0, 0, 0), root)
    mb = MB("entrance_body_mesh")

    # Plinth & stepped entry apron with skirt down to y = -1.5 m
    mb.box(0.0, -0.75, -0.4, 7.6, 1.5, 4.6, BASALT_DARK)
    mb.box(0.0, 0.04, 0.5, 4.8, 0.12, 2.4, STONE)
    mb.box(0.0, -0.04, 1.55, 4.2, 0.12, 0.8, STONE_WARM)

    # Basalt archway
    add_basalt_arch(mb, cz=0.0, span_half=1.95, arch_h=3.35, depth=1.65, skirt=1.5)

    # Recessed dark volcanic tunnel backing (z = -0.7 to -2.6)
    mb.box(0.0, 2.0, -2.55, 4.4, 4.2, 0.4, RECESS)
    for s in (-1, 1):
        mb.box(s * 2.25, 2.0, -1.55, 0.6, 4.2, 2.2, BASALT_DARK)
    mb.box(0.0, 4.1, -1.55, 5.0, 0.6, 2.2, BASALT_DARK)
    # Dark basalt recess floor + subtle warm ember glow deep inside
    mb.box(0.0, 0.02, -1.25, 4.4, 0.14, 2.6, BASALT_DARK)
    mb.box(0.0, 0.10, -2.05, 3.2, 0.08, 0.85, LAVA_DEEP)
    mb.box(0.0, 0.14, -2.20, 2.2, 0.06, 0.48, LAVA_MID)

    # Mountain-flank framing boulders & rocky shoulders (embedding into -Z slope)
    boulders = [
        (-3.6, 0.6, -0.6, 1.45, 1.25, 1.35, BASALT, 11),
        ( 3.6, 0.6, -0.6, 1.45, 1.25, 1.35, BASALT, 12),
        (-3.9, 1.9, -1.3, 1.35, 1.45, 1.30, BASALT_DARK, 13),
        ( 3.9, 1.9, -1.3, 1.35, 1.45, 1.30, BASALT_DARK, 14),
        (-2.6, 4.3, -1.1, 1.40, 0.95, 1.25, BASALT_LIGHT, 15),
        ( 2.6, 4.3, -1.1, 1.40, 0.95, 1.25, BASALT_LIGHT, 16),
        ( 0.0, 5.0, -1.4, 2.10, 0.95, 1.35, BASALT, 17),
        (-3.2, -0.4, 0.9, 0.95, 0.75, 0.85, STONE, 18),
        ( 3.2, -0.4, 0.9, 0.95, 0.75, 0.85, STONE, 19),
    ]
    for bx, by, bz, rx, ry, rz, col, sd in boulders:
        add_boulder(mb, bx, by, bz, rx, ry, rz, col=col, seed=sd)

    # Warm glowing volcanic crystal clusters beside the threshold
    add_crystal_cluster(mb, -2.55, 0.05, 1.15, scale=0.82, seed=21)
    add_crystal_cluster(mb,  2.55, 0.05, 1.15, scale=0.82, seed=22)
    add_crystal_cluster(mb, -3.15, 1.55, 0.15, scale=0.55, seed=23)
    add_crystal_cluster(mb,  3.15, 1.55, 0.15, scale=0.55, seed=24)

    mb.to_object(mat, parent=body_empty, origin=(0, 0, 0), location=(0, 0, 0))

    # 2. entrance_glow_rune (separate node above the arch for Phase 6 activation!)
    rune_pivot = (0.0, 4.35, 1.18)
    rune_empty = fx.empty("entrance_glow_rune", rune_pivot, root)
    rmb = MB("entrance_glow_rune_mesh")
    # Carved diamond brass/stone plaque + bright glowing star emblem
    dia = fx.glyph("diamond", 0.72)
    fi.place_poly(rmb, fx.scale_poly(dia, 1.12), rune_pivot, "+z", -0.06, 0.06, BRASS_DARK)
    fi.place_poly(rmb, dia, rune_pivot, "+z", 0.04, 0.12, INK)
    star = fx.glyph("star", 0.46)
    fi.place_poly(rmb, fx.scale_poly(star, 1.14), rune_pivot, "+z", 0.10, 0.16, AMBER)
    fi.place_poly(rmb, star, rune_pivot, "+z", 0.15, 0.22, GOLD)
    # Four tiny corner ember studs
    for sx, sy in ((0, 0.56), (0, -0.56), (0.56, 0), (-0.56, 0)):
        rmb.ball((rune_pivot[0] + sx, rune_pivot[1] + sy, rune_pivot[2] + 0.11), 0.065, AMBER_HI, seg=6, rings=4)
    rmb.to_object(mat, parent=rune_empty, origin=rune_pivot, location=rune_pivot)

    # 3. entrance_threshold empty
    fx.empty("entrance_threshold", (0.0, 0.0, 1.8), root)
    return root


# =====================================================================
# MODEL 2: lava_cavern.glb
# =====================================================================
def build_cavern():
    fx.PARENT_POS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = fi.make_material()
    root = fx.empty("lava_cavern", (0, 0, 0))

    # 1. cavern_exit_arch (at z = 0, facing -Z into the cavern)
    arch_empty = fx.empty("cavern_exit_arch", (0, 0, 0), root)
    amb = MB("cavern_exit_arch_mesh")
    add_basalt_arch(amb, cz=0.0, span_half=1.9, arch_h=3.25, depth=1.4, skirt=0.4)
    # Closed warm-lit exit recess behind z = +0.6
    amb.box(0.0, 1.8, 1.05, 4.4, 3.8, 0.5, RECESS)
    amb.box(0.0, 1.65, 0.78, 3.3, 2.8, 0.08, TEAL_DARK)
    # Back basalt wall closing off z = +0.6..+1.5
    for s in (-1, 1):
        amb.box(s * 3.8, 4.8, 0.8, 3.8, 9.8, 1.8, BASALT_DARK)
    amb.box(0.0, 6.8, 0.8, 4.6, 5.8, 1.8, BASALT)
    amb.to_object(mat, parent=arch_empty, origin=(0, 0, 0), location=(0, 0, 0))

    # 2. cavern_path_and_walls (winding rocky path + chasm walls + circular overlook + caldera)
    path_empty = fx.empty("cavern_path_and_walls", (0, 0, 0), root)
    pmb = MB("cavern_path_and_walls_mesh")

    # Path segments from z = 0.5 to z = -38.5
    path_half_w = 2.45  # walkable width = 4.9 m
    z_step = 2.0
    zs = [0.5 - i * z_step for i in range(20)]  # 0.5 down to -37.5

    for idx in range(len(zs) - 1):
        z0 = zs[idx]
        z1 = zs[idx + 1]
        zm = 0.5 * (z0 + z1)
        x0 = path_x(z0)
        x1 = path_x(z1)
        xm = 0.5 * (x0 + x1)
        yaw = math.atan2(x0 - x1, z0 - z1)
        seg_len = math.hypot(x1 - x0, z1 - z0) + 0.35

        # Main rocky bridge / causeway deck (top at y = 0.0)
        pmb.box(xm, -0.55, zm, path_half_w * 2.0, 1.1, seg_len, STONE, rot=(0, yaw, 0))
        # Dark basalt underside support skirt down into the chasm
        pmb.box(xm, -2.6, zm, path_half_w * 1.65, 3.1, seg_len * 0.96, BASALT_DARK, rot=(0, yaw, 0))

        # Subtle flat flagstone accent slabs along the path (very low, y = 0.015)
        slab_col = STONE_HI if idx % 2 == 0 else STONE_WARM
        off = (0.45 if idx % 2 == 0 else -0.45)
        pmb.box(xm + off, 0.01, zm, 1.7, 0.03, 1.25, slab_col, rot=(0, yaw + (0.08 if idx % 2 else -0.08), 0))

        # Guard boulders along both edges of the path (keep player safely on path)
        for side in (-1, 1):
            bx = xm + side * (path_half_w + 0.42)
            bz = zm + (0.35 if side > 0 else -0.35)
            seed = 100 + idx * 7 + (1 if side > 0 else 0)
            col = BASALT_LIGHT if (idx + (1 if side > 0 else 0)) % 2 == 0 else BASALT
            add_boulder(pmb, bx, 0.38, bz, 0.72, 0.62 + (idx % 3) * 0.12, 0.85, col=col, seed=seed)

            # Deep chasm magma glow floor below on both sides (warm storybook drama)
            gx = xm + side * (path_half_w + 3.6)
            pmb.box(gx, -2.2, zm, 5.4, 0.35, z_step + 0.5, LAVA_MID if idx % 2 == 0 else LAVA_BRIGHT)

            # Terraced volcanic canyon walls flaring outward for an open, dramatic feel
            wx = xm + side * (path_half_w + 6.4)
            pmb.box(wx, 1.8, zm, 3.0, 9.6, z_step + 0.8, BASALT if idx % 2 == 0 else BASALT_DARK)
            pmb.box(wx - side * 1.3, -1.2, zm, 2.0, 3.4, z_step + 0.6, BASALT_LIGHT)
            pmb.box(wx + side * 1.1, 6.8, zm, 2.8, 4.8, z_step + 0.7, STONE)

    # Circular stone overlook platform centred at (0, 0, -42.5), radius 5.3 m
    ov_z = -42.5
    ov_r = 5.3
    # Platform stone drum & support column down into the volcanic chasm
    pmb.cyl((0.0, -4.5, ov_z), (0.0, 0.0, ov_z), ov_r * 0.82, ov_r, BASALT_DARK, seg=20, smooth=False)
    pmb.cyl((0.0, -0.35, ov_z), (0.0, 0.0, ov_z), ov_r + 0.25, ov_r + 0.15, STONE, seg=20, smooth=False)
    # Decorative raised brass-and-stone compass ring in the centre of the overlook
    pmb.cyl((0.0, 0.0, ov_z), (0.0, 0.025, ov_z), 2.8, 2.8, STONE_WARM, seg=16, smooth=False)
    pmb.cyl((0.0, 0.02, ov_z), (0.0, 0.038, ov_z), 2.1, 2.1, BRASS_DARK, seg=16, smooth=False)
    pmb.cyl((0.0, 0.03, ov_z), (0.0, 0.045, ov_z), 1.85, 1.85, STONE_HI, seg=16, smooth=False)

    # Low carved stone parapet rail around the overlook (open on south entry arc)
    # Angles: 0 = +X, pi/2 = +Z (south entry), pi = -X, -pi/2 = -Z (north lava pit)
    rail_segs = 14
    for i in range(rail_segs):
        # Cover from angle -0.15*pi around north (-0.5*pi) to -1.15*pi?
        # Let's place around the whole perimeter EXCEPT south opening (angle between +0.28*pi and +0.72*pi)
        ang = -0.78 * math.pi + (i / (rail_segs - 1)) * (1.56 * math.pi)
        # Map ang=0 -> -Z (north facing lava pit), +/- pi -> +Z (south entry)
        # Actually easier: theta=0 is north (-Z), theta increases clockwise
        theta = -0.76 * math.pi + (i / (rail_segs - 1)) * (1.52 * math.pi)
        rx = math.sin(theta) * (ov_r - 0.35)
        rz = ov_z - math.cos(theta) * (ov_r - 0.35)
        # Low carved stone parapet with an open drop notch at the front so the lava pit shines!
        is_notch = abs(theta) < 0.22
        rail_h = 0.22 if is_notch else 0.44
        pmb.box(rx, rail_h * 0.5, rz, 1.35, rail_h, 0.52, STONE_WARM if is_notch else BASALT_LIGHT, rot=(0, -theta, 0))
        if i % 2 == 0 and not is_notch:
            pmb.box(rx, 0.36, rz, 0.58, 0.72, 0.62, STONE, rot=(0, -theta, 0))
            pmb.box(rx, 0.75, rz, 0.68, 0.08, 0.72, BRASS_DARK, rot=(0, -theta, 0))

    # Two low brass-trimmed drop-notch flanking pillars at the north rim of the overlook
    for s in (-1, 1):
        px = s * 1.80
        pz = ov_z - (ov_r - 0.55)
        pmb.box(px, 0.44, pz, 0.68, 0.88, 0.68, STONE)
        pmb.box(px, 0.92, pz, 0.78, 0.10, 0.78, BRASS)

    # Huge volcanic caldera walls curving around the lava pit (centre (0, -3.2, -55.0), radius 11..14 m)
    pit_z = -55.0
    pit_y = -1.5
    caldera_segs = 22
    for i in range(caldera_segs):
        ang = TAU * i / caldera_segs
        cx = math.sin(ang) * 12.6
        cz = pit_z - math.cos(ang) * 12.6
        # Leave an opening where the overlook meets the caldera on the south side
        if cz > -45.5 and abs(cx) < 6.2:
            continue
        h = 13.5 + 2.2 * math.sin(i * 1.7)
        col = BASALT if i % 2 == 0 else BASALT_DARK
        pmb.box(cx, pit_y + h * 0.45, cz, 4.4, h, 3.6, col, rot=(0, -ang, 0))
        # Inner basalt ledge / rim boulders above the lava
        ix = math.sin(ang) * 10.6
        iz = pit_z - math.cos(ang) * 10.6
        add_boulder(pmb, ix, pit_y + 1.1, iz, 1.65, 1.35, 1.55, col=BASALT_LIGHT, seed=300 + i)
        # Dramatic volcanic rock spires on the far north wall
        if cz < -58.0 and i % 2 == 0:
            sx = math.sin(ang) * 11.2
            sz = pit_z - math.cos(ang) * 11.2
            pmb.cyl((sx, pit_y + 0.5, sz), (sx * 0.96, pit_y + 7.5 + (i % 3) * 1.4, sz + 0.4), 1.3, 0.35, BASALT_LIGHT, seg=6, smooth=False)

    # Dark basalt crater floor underneath the lava (prevents any bottom seam)
    pmb.cyl((0.0, pit_y - 1.2, pit_z), (0.0, pit_y - 0.3, pit_z), 13.0, 13.0, LAVA_CRUST, seg=20, smooth=False)

    pmb.to_object(mat, parent=path_empty, origin=(0, 0, 0), location=(0, 0, 0))

    # 3. cavern_crystals_and_lanterns (warm glowing wayfinding along the path + caldera accents)
    cl_empty = fx.empty("cavern_crystals_and_lanterns", (0, 0, 0), root)
    cmb = MB("cavern_crystals_and_lanterns_mesh")

    # Alternating warm stone lanterns along the rocky path
    for idx, lz in enumerate((-4.0, -10.5, -17.0, -23.5, -30.0, -36.5)):
        side = -1 if idx % 2 == 0 else 1
        lx = path_x(lz) + side * (path_half_w + 0.15)
        add_stone_lantern(cmb, lx, 0.0, lz, scale=0.95)

    # Glowing amber crystal clusters tucked along the path walls and caldera ledges
    crystal_spots = [
        (-3.2, 0.3, -1.5, 0.78, 401),
        ( 3.2, 0.3, -1.5, 0.78, 402),
        (path_x(-7.5) + 3.2, 0.4, -7.5, 0.85, 403),
        (path_x(-14.0) - 3.3, 0.4, -14.0, 0.90, 404),
        (path_x(-20.5) + 3.3, 0.4, -20.5, 0.85, 405),
        (path_x(-27.0) - 3.3, 0.4, -27.0, 0.92, 406),
        (path_x(-33.5) + 3.2, 0.4, -33.5, 0.88, 407),
        # Overlook flanking braziers (crystal flames atop the two drop-notch pillars!)
        (-1.80, 0.96, ov_z - (ov_r - 0.55), 0.68, 408),
        ( 1.80, 0.96, ov_z - (ov_r - 0.55), 0.68, 409),
        # Far caldera glowing crystal veins framing the lava pit
        (-8.8, pit_y + 2.2, -59.5, 1.35, 410),
        ( 8.8, pit_y + 2.2, -59.5, 1.35, 411),
        ( 0.0, pit_y + 2.8, -65.2, 1.55, 412),
        (-6.0, pit_y + 2.0, -63.8, 1.20, 413),
        ( 6.0, pit_y + 2.0, -63.8, 1.20, 414),
    ]
    for cx, cy, cz, sc, sd in crystal_spots:
        add_crystal_cluster(cmb, cx, cy, cz, scale=sc, seed=sd)

    cmb.to_object(mat, parent=cl_empty, origin=(0, 0, 0), location=(0, 0, 0))

    # 4. cavern_ceiling (high arch ribs; Phase 6 hides this node so 3rd-person camera never clips)
    ceil_empty = fx.empty("cavern_ceiling", (0, 0, 0), root)
    rmb = MB("cavern_ceiling_mesh")
    for rz in (-6.0, -16.0, -26.0, -36.0, -48.0):
        rx = path_x(rz) if rz > -38.0 else 0.0
        span = 11.5 if rz < -40.0 else 7.8
        for k in range(5):
            ang = math.pi * (0.12 + 0.76 * k / 4.0)
            ax = rx + math.cos(ang) * span
            ay = 8.2 + math.sin(ang) * 4.2
            rmb.box(ax, ay, rz, 3.6, 1.1, 2.2, BASALT_DARK, rot=(0, 0, ang - math.pi * 0.5))
    rmb.to_object(mat, parent=ceil_empty, origin=(0, 0, 0), location=(0, 0, 0))

    # 5. lava_surface (separate node at pivot (0, -3.2, -55.0) for gentle pulsing/bobbing)
    lava_pivot = (0.0, pit_y, pit_z)
    lava_empty = fx.empty("lava_surface", lava_pivot, root)
    lmb = MB("lava_surface_mesh")
    # Concentric swirled glowing magma rings + crust plates
    lmb.disc((0.0, pit_y + 0.00, pit_z), 11.2, LAVA_DEEP, seg=24, normal="y")
    lmb.disc((0.0, pit_y + 0.04, pit_z), 9.4, LAVA_MID, seg=24, normal="y")
    lmb.disc((0.0, pit_y + 0.08, pit_z), 6.8, LAVA_BRIGHT, seg=20, normal="y")
    lmb.disc((0.0, pit_y + 0.12, pit_z), 3.6, LAVA_HOT, seg=18, normal="y")
    # Swirling bright gold-orange magma ribbons
    for i in range(6):
        a0 = TAU * i / 6.0
        pts = []
        for k in range(6):
            t = k / 5.0
            rad = 1.8 + t * 7.6
            ang = a0 + t * 1.15
            pts.append((math.cos(ang) * rad, pit_y + 0.11, pit_z + math.sin(ang) * rad))
        lmb.tube_path(pts, 0.34, LAVA_HOT if i % 2 == 0 else LAVA_BRIGHT, seg=6)
    # Dark basalt crust islands floating around the outer rim for contrast
    for i in range(8):
        ang = TAU * i / 8.0 + 0.25
        rad = 7.6 + (i % 2) * 1.4
        lmb.blob((math.cos(ang) * rad, pit_y + 0.07, pit_z + math.sin(ang) * rad), 1.05, LAVA_CRUST, seg=8, squash=(1.2, 0.18, 0.85), wobble=0.18, seed=500 + i)
    lmb.to_object(mat, parent=lava_empty, origin=lava_pivot, location=lava_pivot)

    # 6. lava_bubbles (separate node at pivot (0, -3.2, -55.0) for animated bobbing)
    bub_empty = fx.empty("lava_bubbles", lava_pivot, root)
    bmb = MB("lava_bubbles_mesh")
    rng = random.Random(606)
    for i in range(14):
        ang = TAU * i / 14.0 + rng.uniform(-0.2, 0.2)
        rad = rng.uniform(1.2, 8.2)
        r = rng.uniform(0.32, 0.72)
        bx = math.cos(ang) * rad
        bz = pit_z + math.sin(ang) * rad
        col = LAVA_HOT if rad < 4.5 else LAVA_BRIGHT
        bmb.ball((bx, pit_y + 0.12, bz), r, col, seg=8, rings=5, scale=(1.0, 0.65, 1.0))
    bmb.to_object(mat, parent=bub_empty, origin=lava_pivot, location=lava_pivot)

    # 7. lava_drop_canister (separate node at pivot (0, 0.9, -47.5), hidden until player drops it)
    can_pivot = (0.0, 0.95, -47.5)
    can_empty = fx.empty("lava_drop_canister", can_pivot, root)
    can_mb = MB("lava_drop_canister_mesh")
    build_waste_canister(can_mb, can_pivot[0], can_pivot[1] - 0.6, can_pivot[2])
    can_mb.to_object(mat, parent=can_empty, origin=can_pivot, location=can_pivot)

    # 8. lava_drop_puff (separate node at pivot (0, -2.8, -55.0), golden-white steam/sparkle burst)
    puff_pivot = (0.0, -1.1, pit_z)
    puff_empty = fx.empty("lava_drop_puff", puff_pivot, root)
    fmb = MB("lava_drop_puff_mesh")
    # Central bright puff + ring of rising steam clouds
    fmb.ball((0.0, -0.7, pit_z), 1.35, PUFF_CORE, seg=10, rings=6)
    for i in range(7):
        a = TAU * i / 7.0
        fmb.ball((math.cos(a) * 1.45, -0.9 + (i % 2) * 0.45, pit_z + math.sin(a) * 1.45), 0.85, PUFF_MIST, seg=8, rings=5)
    # 8 golden star-sparkles bursting upward
    for i in range(8):
        a = TAU * i / 8.0 + 0.2
        rad = 1.9 + (i % 2) * 0.7
        sy = 0.2 + (i % 3) * 0.65
        fmb.ball((math.cos(a) * rad, sy, pit_z + math.sin(a) * rad), 0.26, PUFF_GOLD, seg=6, rings=4)
    fmb.to_object(mat, parent=puff_empty, origin=puff_pivot, location=puff_pivot)

    # Empty markers for exact Phase 6 gameplay wiring
    fx.empty("cavern_spawn", (0.0, 0.0, -2.2), root)
    fx.empty("lava_drop_point", (0.0, 0.0, -47.2), root)
    fx.empty("lava_pit_center", (0.0, pit_y, pit_z), root)

    return root


def export_glb(path):
    out = os.path.abspath(path)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_vertex_color="MATERIAL",
        export_all_vertex_colors=True,
        export_materials="EXPORT",
        export_extras=False,
        export_copyright="Octoventure",
    )
    fi.sanitize_glb(out)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    meshes = sum(1 for o in bpy.data.objects if o.type == "MESH")
    size = os.path.getsize(out)
    print(f"EXPORTED {out}: {size:,} bytes, {tris:,} tris, {meshes} meshes")
    return size, tris, meshes


def setup_render(bg_col=(0.18, 0.14, 0.16, 1.0), bg_strength=1.0):
    scene = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.eevee.taa_render_samples = 20
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = bg_col
    bg.inputs[1].default_value = bg_strength

    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(frm, to, lens=35):
        cam_data.lens = lens
        cam.location = (frm[0], -frm[2], frm[1])
        t = Vector((to[0], -to[2], to[1]))
        d = t - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    def point(x, y, z, power, color=(1.0, 0.78, 0.45)):
        ld = bpy.data.lights.new("pt", "POINT")
        ld.energy = power
        ld.color = color
        lo = bpy.data.objects.new("pt", ld)
        scene.collection.objects.link(lo)
        lo.location = (x, -z, y)

    return scene, look, point


def render_entrance_preview(folder):
    os.makedirs(folder, exist_ok=True)
    scene, look, point = setup_render(bg_col=(0.55, 0.48, 0.44, 1.0), bg_strength=1.1)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 2.8
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(48), 0, math.radians(-30))
    point(0.0, 3.8, 2.5, 120, (1.0, 0.80, 0.45))

    # Wasteland foothill ground plane sloping up behind the entrance
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.30, 0.27, 0.24, 1)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.05))
    bpy.context.object.rotation_euler = (math.radians(12), 0, 0)
    bpy.context.object.data.materials.append(gm)

    look((5.8, 3.8, 8.8), (0.0, 2.2, 0.0), lens=36)
    scene.render.filepath = os.path.join(folder, "lava_entrance.png")
    bpy.ops.render.render(write_still=True)


def render_cavern_previews(folder):
    os.makedirs(folder, exist_ok=True)
    # Hide ceiling & drop puff for clean previews (show canister poised at overlook on overview!)
    for name in ("cavern_ceiling", "lava_drop_puff"):
        obj = bpy.data.objects.get(name)
        if obj:
            obj.hide_render = True
            for ch in obj.children:
                ch.hide_render = True

    scene, look, point = setup_render(bg_col=(0.14, 0.11, 0.14, 1.0), bg_strength=0.9)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 1.6
    sun.color = (1.0, 0.88, 0.78)
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(52), 0, math.radians(-25))

    # Warm magma glow from the lava pit and path lanterns
    point(0.0, 1.5, -55.0, 4500, (1.0, 0.58, 0.18))
    point(0.0, 4.5, -45.0, 1800, (1.0, 0.72, 0.35))
    point(0.0, 3.8, -28.0, 1200, (1.0, 0.75, 0.42))
    point(0.0, 3.8, -12.0, 1100, (1.0, 0.78, 0.48))

    # Shot 1: High cutaway overview of the winding rocky path leading to the lava pit
    look((18.0, 30.0, -2.0), (0.0, -0.5, -35.0), lens=26)
    scene.render.filepath = os.path.join(folder, "lava_cavern_overview.png")
    bpy.ops.render.render(write_still=True)

    # Shot 2: Player-height 3rd-person view on the stone overlook looking into the glowing lava pit
    look((0.0, 3.2, -39.5), (0.0, -1.1, -55.0), lens=28)
    scene.render.filepath = os.path.join(folder, "lava_pit_overlook.png")
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-entrance", default="src/assets/models/lava_entrance.glb")
    ap.add_argument("--out-cavern", default="src/assets/models/lava_cavern.glb")
    ap.add_argument("--previews", default=None)
    ap.add_argument("--no-export", action="store_true")
    args = ap.parse_args(argv)

    build_entrance()
    if not args.no_export:
        export_glb(args.out_entrance)
    if args.previews:
        render_entrance_preview(args.previews)

    build_cavern()
    if not args.no_export:
        export_glb(args.out_cavern)
    if args.previews:
        render_cavern_previews(args.previews)


if __name__ == "__main__":
    main()
