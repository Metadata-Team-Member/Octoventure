#!/usr/bin/env python3
"""
Octoventure — Sea Crystal Cave interior (Kirby-inspired glowing ocean grotto).
Builds src/assets/models/sea_crystal_cave.glb in Octoventure's clean toon vertex-colour style.

Local coordinate system:
  (0, 0, 0) = cave mouth centre at sea level (y = 0)
  +Z        = outward toward the ocean
  -Z        = inward into the coastal mountain cliff
  +X        = gentle bend direction (curves 60 deg so there is zero line of sight from grotto to outside)

Usage:
  blender --background --python tools/blender/sea_crystal_cave.py -- \
    --out src/assets/models/sea_crystal_cave.glb
"""

import argparse
import json
import math
import os
import random
import struct
import sys

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector


# ---- Deterministic path geometry (mirrored in src/world/seaCaveSpots.js) ----
STRAIGHT_LEN = 18.0
BEND_RADIUS = 18.0
BEND_ANGLE = math.radians(60.0)   # 60-degree bend -> zero sightline from grotto to mouth
NECK_LEN = 8.0
GROTTO_RX = 14.5
GROTTO_RZ = 12.5
GROTTO_CEIL = 10.2
FLOOR_Y = -2.6
LAG_FLOOR_Y = -2.2
PLINTH_Y = 0.55
PLINTH_R = 3.1


def path_frame(s):
    """Return (x, z, tx, tz, nx, nz) along the tunnel centreline for arc-length s >= 0.
    (tx, tz) is unit forward (inward), (nx, nz) is unit right (+X side at mouth).
    """
    bend_len = BEND_RADIUS * BEND_ANGLE
    if s <= STRAIGHT_LEN:
        return 0.0, -s, 0.0, -1.0, 1.0, 0.0
    if s <= STRAIGHT_LEN + bend_len:
        a = (s - STRAIGHT_LEN) / BEND_RADIUS
        ca, sa = math.cos(a), math.sin(a)
        x = BEND_RADIUS * (1.0 - ca)
        z = -STRAIGHT_LEN - BEND_RADIUS * sa
        tx, tz = sa, -ca
        nx, nz = ca, sa
        return x, z, tx, tz, nx, nz
    rem = s - STRAIGHT_LEN - bend_len
    ca, sa = math.cos(BEND_ANGLE), math.sin(BEND_ANGLE)
    bx = BEND_RADIUS * (1.0 - ca)
    bz = -STRAIGHT_LEN - BEND_RADIUS * sa
    tx, tz = sa, -ca
    nx, nz = ca, sa
    return bx + rem * tx, bz + rem * tz, tx, tz, nx, nz


def grotto_centre():
    bend_len = BEND_RADIUS * BEND_ANGLE
    s_g = STRAIGHT_LEN + bend_len + NECK_LEN + GROTTO_RZ * 0.88
    x, z, tx, tz, nx, nz = path_frame(s_g)
    return x, z, tx, tz, nx, nz


def hash2(x, y, seed=0.0):
    n = math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123
    return n - math.floor(n)


def noise2(x, y, seed=0.0):
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = hash2(ix, iy, seed)
    b = hash2(ix + 1, iy, seed)
    c = hash2(ix, iy + 1, seed)
    d = hash2(ix + 1, iy + 1, seed)
    return (a + (b - a) * ux) + ((c - a) + (a - b - c + d) * ux) * uy


def fbm2(x, y, seed=0.0):
    return 0.65 * noise2(x, y, seed) + 0.35 * noise2(x * 2.13, y * 2.13, seed + 17.0)


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def lerp(a, b, t):
    return a + (b - a) * t


def srgb_to_linear_rgb(r, g, b):
    def lin(c):
        c = clamp(c, 0.0, 1.0)
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def hex_rgb(h):
    return (((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0)


def rock_color(x, y, z, in_grotto_k):
    """Toon vertex colour for sea-cave rock: dark wet coastal stone near waterline,
    deep indigo-slate walls with gentle cyan/violet crystal light bounce inside the grotto."""
    n = fbm2(x * 0.14, z * 0.14 + y * 0.18, 3.7)
    # Base wet sea-rock (matches coastal cliff rock)
    base_r, base_g, base_b = 0.24, 0.27, 0.33
    # Grotto crystal-lit indigo-teal bounce
    grot_r, grot_g, grot_b = 0.20, 0.31, 0.44
    r = lerp(base_r, grot_r, in_grotto_k)
    g = lerp(base_g, grot_g, in_grotto_k)
    b = lerp(base_b, grot_b, in_grotto_k)

    # Wet dark band near waterline (y in -0.8 .. 0.8)
    wet = math.exp(-((y - 0.05) / 0.85) ** 2)
    r *= (1.0 - 0.28 * wet)
    g *= (1.0 - 0.20 * wet)
    b *= (1.0 - 0.14 * wet)

    # Sandy-slate submerged floor
    if y < -1.1:
        fk = clamp((-1.1 - y) / 1.2, 0.0, 1.0)
        r = lerp(r, 0.22, fk)
        g = lerp(g, 0.36, fk)
        b = lerp(b, 0.42, fk)

    # Subtle cyan/violet glow bounce higher in grotto vault
    if in_grotto_k > 0.2 and y > 1.0:
        vk = clamp((y - 1.0) / 8.0, 0.0, 1.0) * in_grotto_k
        r += 0.06 * vk * (0.5 + 0.5 * math.sin(x * 0.2 + z * 0.15))
        g += 0.09 * vk
        b += 0.14 * vk

    # Faceted rock variation
    d = (n - 0.5) * 0.11
    return (clamp(r + d, 0.05, 0.95), clamp(g + d, 0.06, 0.95), clamp(b + d, 0.08, 0.98))


def create_colored_mesh(name, verts, faces, vert_cols, uvs=None, mat=None):
    """Create a Blender mesh object with vertex colours in attribute 'Color' (exported as COLOR_0)."""
    me = bpy.data.meshes.new(name)
    # Blender uses Z-up; export_yup=True maps Blender (X, Y, Z) -> glTF (X, Z, -Y)
    # So to land at glTF (gx, gy, gz), we place Blender vertex at (gx, -gz, gy)!
    bverts = [(v[0], -v[2], v[1]) for v in verts]
    me.from_pydata(bverts, [], faces)
    me.update()

    # Vertex colour attribute (POINT domain -> clean COLOR_0 in glTF)
    col_attr = me.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for i, c in enumerate(vert_cols):
        col_attr.data[i].color = srgb_to_linear_rgb(c[0], c[1], c[2])
    me.color_attributes.active_color = col_attr
    me.color_attributes.render_color_index = 0

    if uvs is not None:
        uv_layer = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                uv_layer.data[li].uv = uvs[vi]

    if mat is not None:
        me.materials.append(mat)

    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def build_cavern_shell(mat):
    """Build the continuous rocky tunnel + vaulted grotto dome + floor + raised reward plinth + stalactites."""
    verts = []
    cols = []
    faces = []

    bend_len = BEND_RADIUS * BEND_ANGLE
    tunnel_end_s = STRAIGHT_LEN + bend_len + NECK_LEN

    # 1) Tunnel tube from s = -3.0 (overlaps landscape mouth arch) to s = tunnel_end_s
    # Cross-section: arch with submerged flat-ish floor at FLOOR_Y (-2.6) and domed roof at +4.4
    n_rings = 28
    n_seg = 16
    s_start = -3.5
    s_end = tunnel_end_s + 2.5

    ring_base = []
    for ri in range(n_rings + 1):
        t = ri / n_rings
        s = lerp(s_start, s_end, t)
        cx, cz, tx, tz, nx, nz = path_frame(max(0.0, s))
        if s < 0.0:
            cx, cz = 0.0, -s
        # Width & roof height flare slightly at mouth and when opening into grotto
        mouth_flare = max(0.0, 1.0 - (s + 3.5) / 8.0)
        grotto_flare = clamp((s - (tunnel_end_s - 4.0)) / 6.5, 0.0, 1.0)
        half_w = 3.7 + 0.9 * mouth_flare + 3.6 * (grotto_flare ** 1.5)
        roof_h = 4.35 + 0.55 * mouth_flare + 3.2 * (grotto_flare ** 1.5)
        floor_y = lerp(FLOOR_Y, LAG_FLOOR_Y, clamp(s / tunnel_end_s, 0.0, 1.0))
        in_grotto_k = clamp((s - STRAIGHT_LEN * 0.6) / (tunnel_end_s - STRAIGHT_LEN * 0.6), 0.0, 1.0)

        ring_start = len(verts)
        ring_base.append(ring_start)
        for si in range(n_seg):
            ang = (si / n_seg) * math.tau  # 0 = right, pi/2 = top, pi = left, 3pi/2 = bottom
            ca, sa = math.cos(ang), math.sin(ang)
            if sa >= 0.0:
                ly = sa * roof_h
                lx = ca * half_w
            else:
                # Flatten the floor gently so swimming/wading feels natural
                ly = sa * abs(floor_y)
                lx = ca * half_w * (0.92 + 0.08 * (1.0 + sa))

            wx = cx + nx * lx
            wz = cz + nz * lx
            # Organic rock displacement (smaller at mouth seam so it matches cleanly)
            disp_k = 0.25 if s < 1.5 else (0.55 if sa > -0.4 else 0.18)
            nval = (fbm2(wx * 0.22, wz * 0.22 + ly * 0.25, 11.3) - 0.5) * 2.0
            wx += nx * ca * nval * disp_k
            wz += nz * ca * nval * disp_k
            wy = ly + sa * nval * disp_k * 0.65

            verts.append((wx, wy, wz))
            cols.append(rock_color(wx, wy, wz, in_grotto_k))

    # Connect tunnel rings with inward-facing normals
    for ri in range(n_rings):
        r0 = ring_base[ri]
        r1 = ring_base[ri + 1]
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            # Winding so normals point INWARD toward tunnel centre
            faces.append((r0 + si, r0 + sj, r1 + sj, r1 + si))

    # 2) Vaulted Grotto Cavern (oval dome with organic rocky ribs & submerged floor)
    gx, gz, gtx, gtz, gnx, gnz = grotto_centre()
    # Entry direction from grotto centre back toward tunnel
    entry_ang = math.atan2(-gtz, -gtx)

    n_lat = 14   # bottom pole -> floor -> walls -> vaulted dome -> top pole
    n_lon = 32
    grotto_rings = []

    for li in range(n_lat + 1):
        v = li / n_lat  # 0 = floor centre, 1 = dome apex
        phi = -math.pi * 0.5 + v * math.pi  # -pi/2 .. +pi/2
        cp, sp = math.cos(phi), math.sin(phi)
        r_start = len(verts)
        grotto_rings.append(r_start)
        for ji in range(n_lon):
            th = (ji / n_lon) * math.tau
            ct, st = math.cos(th), math.sin(th)
            # Local grotto ellipse aligned with tunnel forward (gtx, gtz)
            fwd = ct * GROTTO_RZ * cp
            side = st * GROTTO_RX * cp
            wx = gx + gtx * fwd + gnx * side
            wz = gz + gtz * fwd + gnz * side
            if sp >= 0.0:
                wy = (sp ** 0.85) * GROTTO_CEIL
            else:
                # Flat-ish submerged lagoon floor
                wy = -abs(sp) ** 0.45 * abs(LAG_FLOOR_Y)

            # Organic faceted cavern ribs (fade near poles and tunnel opening)
            ang_world = math.atan2(wz - gz, wx - gx)
            da = abs((ang_world - entry_ang + math.pi) % math.tau - math.pi)
            open_mask = clamp((da - 0.36) / 0.25, 0.0, 1.0)
            pole_mask = math.sin(v * math.pi)
            rib = (fbm2(wx * 0.16, wz * 0.16 + wy * 0.2, 23.1) - 0.5) * 2.2
            rad_d = rib * pole_mask * open_mask * (0.95 if sp > -0.15 else 0.25)
            dx = wx - gx
            dz = wz - gz
            dl = math.hypot(dx, dz)
            if dl > 0.01:
                wx += (dx / dl) * rad_d
                wz += (dz / dl) * rad_d
            wy += rib * 0.35 * pole_mask * (0.8 if sp > 0.1 else 0.15)

            verts.append((wx, wy, wz))
            cols.append(rock_color(wx, wy, wz, 1.0))

    # Connect grotto rings (skip faces right in the tunnel mouth opening so tunnel connects cleanly!)
    for li in range(n_lat):
        r0 = grotto_rings[li]
        r1 = grotto_rings[li + 1]
        v_mid = (li + 0.5) / n_lat
        for ji in range(n_lon):
            jj = (ji + 1) % n_lon
            # Check midpoint angle against entry_ang
            p0 = verts[r0 + ji]
            p1 = verts[r1 + jj]
            mx = 0.5 * (p0[0] + p1[0])
            my = 0.5 * (p0[1] + p1[1])
            mz = 0.5 * (p0[2] + p1[2])
            ang_world = math.atan2(mz - gz, mx - gx)
            da = abs((ang_world - entry_ang + math.pi) % math.tau - math.pi)
            if da < 0.36 and my < 5.6 and my > -2.5 and v_mid > 0.15 and v_mid < 0.82:
                continue  # open doorway from tunnel into grotto
            # Inward-facing normals
            faces.append((r0 + ji, r1 + ji, r1 + jj, r0 + jj))

    # 3) Raised Central Rock Plinth in the lagoon for the crystal reward
    px, pz = gx + gtx * 1.2, gz + gtz * 1.2
    plinth_rings = [
        (PLINTH_R + 1.8, LAG_FLOOR_Y - 0.15),
        (PLINTH_R + 0.7, -0.7),
        (PLINTH_R + 0.15, PLINTH_Y - 0.12),
        (PLINTH_R - 0.25, PLINTH_Y),
        (0.0, PLINTH_Y + 0.08),
    ]
    n_ps = 14
    p_base = []
    for ri, (rad, py) in enumerate(plinth_rings):
        r_start = len(verts)
        p_base.append(r_start)
        if rad == 0.0:
            verts.append((px, py, pz))
            cols.append((0.36, 0.44, 0.52))
        else:
            for si in range(n_ps):
                a = (si / n_ps) * math.tau
                jit = 1.0 + 0.10 * math.sin(a * 3.0 + ri * 1.1) + 0.06 * math.cos(a * 5.0)
                wx = px + math.cos(a) * rad * jit
                wz = pz + math.sin(a) * rad * jit
                verts.append((wx, py, wz))
                c = rock_color(wx, py, wz, 1.0)
                # Slightly lighter stone on the plinth top so it reads clearly
                boost = 0.10 if py >= PLINTH_Y - 0.15 else 0.02
                cols.append((clamp(c[0] + boost, 0, 1), clamp(c[1] + boost, 0, 1), clamp(c[2] + boost * 1.1, 0, 1)))

    for ri in range(len(plinth_rings) - 2):
        r0, r1 = p_base[ri], p_base[ri + 1]
        for si in range(n_ps):
            sj = (si + 1) % n_ps
            faces.append((r0 + si, r0 + sj, r1 + sj, r1 + si))
    # Cap top of plinth
    r_top = p_base[-2]
    c_idx = p_base[-1]
    for si in range(n_ps):
        sj = (si + 1) % n_ps
        faces.append((r_top + si, r_top + sj, c_idx))

    # 4) Natural stone stalactites hanging from the grotto ceiling
    rng = random.Random(4501)
    for _ in range(18):
        ang = rng.uniform(0.0, math.tau)
        dist = rng.uniform(2.5, 11.2)
        sx = gx + math.cos(ang) * dist
        sz = gz + math.sin(ang) * dist
        # Estimate dome ceiling height at (sx, sz)
        rel = math.hypot((sx - gx) / GROTTO_RX, (sz - gz) / GROTTO_RZ)
        if rel > 0.85:
            continue
        ceil_y = ((1.0 - rel * rel) ** 0.43) * GROTTO_CEIL + 0.4
        length = rng.uniform(1.6, 3.6)
        r_top_s = rng.uniform(0.32, 0.72)
        segs = 6
        b_idx = len(verts)
        for si in range(segs):
            a = (si / segs) * math.tau
            verts.append((sx + math.cos(a) * r_top_s, ceil_y, sz + math.sin(a) * r_top_s))
            cols.append(rock_color(sx, ceil_y, sz, 1.0))
        mid_idx = len(verts)
        for si in range(segs):
            a = (si / segs) * math.tau
            verts.append((sx + math.cos(a) * r_top_s * 0.42, ceil_y - length * 0.55, sz + math.sin(a) * r_top_s * 0.42))
            cols.append(rock_color(sx, ceil_y - length * 0.55, sz, 1.0))
        tip_idx = len(verts)
        verts.append((sx, ceil_y - length, sz))
        cols.append((0.32, 0.44, 0.56))
        for si in range(segs):
            sj = (si + 1) % segs
            faces.append((b_idx + si, mid_idx + si, mid_idx + sj, b_idx + sj))
            faces.append((mid_idx + si, tip_idx, mid_idx + sj))

    return create_colored_mesh("grotto_shell", verts, faces, cols, mat=mat)


def add_crystal_prism(verts, faces, cols, base_pos, direction, length, radius, sides, col_base, col_tip):
    """Append one faceted hexagonal/pentagonal crystal spire with a sharp pyramidal tip."""
    d = Vector(direction).normalized()
    up_ref = Vector((0, 1, 0)) if abs(d.y) < 0.92 else Vector((1, 0, 0))
    u = d.cross(up_ref).normalized()
    v = d.cross(u).normalized()
    bp = Vector(base_pos)

    shaft_len = length * 0.72
    idx0 = len(verts)
    for si in range(sides):
        a = (si / sides) * math.tau
        off = (u * math.cos(a) + v * math.sin(a)) * radius
        p = bp + off
        verts.append((p.x, p.y, p.z))
        cols.append(col_base)

    idx1 = len(verts)
    for si in range(sides):
        a = (si / sides) * math.tau
        off = (u * math.cos(a) + v * math.sin(a)) * (radius * 0.86)
        p = bp + d * shaft_len + off
        verts.append((p.x, p.y, p.z))
        cols.append((
            lerp(col_base[0], col_tip[0], 0.65),
            lerp(col_base[1], col_tip[1], 0.65),
            lerp(col_base[2], col_tip[2], 0.65),
        ))

    tip_i = len(verts)
    tp = bp + d * length
    verts.append((tp.x, tp.y, tp.z))
    cols.append(col_tip)

    for si in range(sides):
        sj = (si + 1) % sides
        faces.append((idx0 + si, idx0 + sj, idx1 + sj, idx1 + si))
        faces.append((idx1 + si, idx1 + sj, tip_i))


def build_crystals(mat):
    """Build Kirby-inspired glowing ocean crystal clusters in soft blues, teals & violets,
    using distinct shapes & sizes (tall spires, broad quartz clusters, slender needles)
    so every cluster reads clearly without relying on colour alone."""
    verts, faces, cols = [], [], []
    rng = random.Random(4502)

    # Palette pairs: (base_rgb, bright_tip_rgb)
    PAL = [
        (hex_rgb(0x2fb7d6), hex_rgb(0xbef9ff)),  # luminous cyan-teal
        (hex_rgb(0x3a6ef0), hex_rgb(0xa8d8ff)),  # deep ocean blue
        (hex_rgb(0x7c5ce6), hex_rgb(0xe0c8ff)),  # soft violet-amethyst
        (hex_rgb(0x4fd1c5), hex_rgb(0xd8fff8)),  # seafoam aqua
    ]

    gx, gz, gtx, gtz, gnx, gnz = grotto_centre()
    entry_ang = math.atan2(-gtz, -gtx)

    # 1) Hero perimeter crystal clusters around the grotto lagoon (14 big varied clusters)
    for ci in range(14):
        th = (ci / 14.0) * math.tau + 0.18
        wx = gx + gtx * (math.cos(th) * GROTTO_RZ * 0.86) + gnx * (math.sin(th) * GROTTO_RX * 0.86)
        wz = gz + gtz * (math.cos(th) * GROTTO_RZ * 0.86) + gnz * (math.sin(th) * GROTTO_RX * 0.86)
        ang_w = math.atan2(wz - gz, wx - gx)
        if abs((ang_w - entry_ang + math.pi) % math.tau - math.pi) < 0.42:
            continue  # keep tunnel doorway clear

        inward = Vector((gx - wx, 0.0, gz - wz)).normalized()
        c_base, c_tip = PAL[ci % len(PAL)]
        # Alternate distinct cluster silhouettes (tall spire vs broad quartz vs fan)
        style = ci % 3
        n_spires = 5 if style == 0 else (7 if style == 1 else 4)
        base_y = rng.uniform(-1.3, 0.4)
        for k in range(n_spires):
            if style == 0:  # Tall hexagonal spires
                length = rng.uniform(3.2, 6.2) if k == 0 else rng.uniform(1.8, 4.0)
                rad = rng.uniform(0.42, 0.72) if k == 0 else rng.uniform(0.24, 0.48)
                sides = 6
            elif style == 1:  # Broad stubby quartz cluster
                length = rng.uniform(1.6, 3.2)
                rad = rng.uniform(0.48, 0.82)
                sides = 5
            else:  # Slender angled lance fan
                length = rng.uniform(2.8, 5.4)
                rad = rng.uniform(0.18, 0.34)
                sides = 6
            tilt_x = rng.uniform(-0.45, 0.45) + inward.x * rng.uniform(0.18, 0.55)
            tilt_z = rng.uniform(-0.45, 0.45) + inward.z * rng.uniform(0.18, 0.55)
            d = Vector((tilt_x, rng.uniform(0.65, 1.0), tilt_z)).normalized()
            off = Vector((rng.uniform(-0.9, 0.9), 0.0, rng.uniform(-0.9, 0.9)))
            add_crystal_prism(verts, faces, cols, (wx + off.x, base_y, wz + off.z), d, length, rad, sides, c_base, c_tip)

    # 2) Hanging crystal clusters on the grotto dome ceiling (8 clusters)
    for ci in range(8):
        th = (ci / 8.0) * math.tau + 0.4
        dist = rng.uniform(3.5, 9.5)
        wx = gx + math.cos(th) * dist
        wz = gz + math.sin(th) * dist
        rel = math.hypot((wx - gx) / GROTTO_RX, (wz - gz) / GROTTO_RZ)
        ceil_y = ((1.0 - rel * rel) ** 0.43) * GROTTO_CEIL + 0.2
        c_base, c_tip = PAL[(ci + 2) % len(PAL)]
        for k in range(3):
            length = rng.uniform(1.5, 3.1)
            rad = rng.uniform(0.20, 0.38)
            d = Vector((rng.uniform(-0.35, 0.35), -1.0, rng.uniform(-0.35, 0.35))).normalized()
            add_crystal_prism(verts, faces, cols, (wx + rng.uniform(-0.4, 0.4), ceil_y, wz + rng.uniform(-0.4, 0.4)), d, length, rad, 6, c_base, c_tip)

    # 3) Guiding crystal buds along the bent tunnel walls (leads the player around the bend!)
    bend_len = BEND_RADIUS * BEND_ANGLE
    tunnel_end_s = STRAIGHT_LEN + bend_len + NECK_LEN
    for ti in range(10):
        s = lerp(4.0, tunnel_end_s - 1.0, ti / 9.0)
        cx, cz, tx, tz, nx, nz = path_frame(s)
        side_sign = 1.0 if (ti % 2 == 0) else -1.0
        wx = cx + nx * side_sign * 3.45
        wz = cz + nz * side_sign * 3.45
        wy = rng.uniform(0.6, 2.3)
        c_base, c_tip = PAL[ti % len(PAL)]
        for k in range(3):
            d = Vector((-nx * side_sign * 0.7 + rng.uniform(-0.25, 0.25), rng.uniform(0.25, 0.75), -nz * side_sign * 0.7 + rng.uniform(-0.25, 0.25))).normalized()
            add_crystal_prism(verts, faces, cols, (wx, wy + rng.uniform(-0.25, 0.25), wz), d, rng.uniform(0.9, 1.8), rng.uniform(0.16, 0.30), 6, c_base, c_tip)

    # 4) Small accent crystals around the base of the central reward plinth
    px, pz = gx + gtx * 1.2, gz + gtz * 1.2
    for ki in range(6):
        a = (ki / 6.0) * math.tau + 0.3
        wx = px + math.cos(a) * (PLINTH_R - 0.15)
        wz = pz + math.sin(a) * (PLINTH_R - 0.15)
        c_base, c_tip = PAL[ki % len(PAL)]
        d = Vector((math.cos(a) * 0.38, 0.92, math.sin(a) * 0.38)).normalized()
        add_crystal_prism(verts, faces, cols, (wx, PLINTH_Y - 0.35, wz), d, rng.uniform(0.85, 1.45), rng.uniform(0.15, 0.25), 6, c_base, c_tip)

    return create_colored_mesh("grotto_crystals", verts, faces, cols, mat=mat)


def build_lagoon_water(mat):
    """Build the calm glowing lagoon water plane at y = 0 inside the tunnel & grotto."""
    verts, faces, cols, uvs = [], [], [], []
    bend_len = BEND_RADIUS * BEND_ANGLE
    tunnel_end_s = STRAIGHT_LEN + bend_len + NECK_LEN

    # Tunnel water strip (s = 0 .. tunnel_end_s + 2)
    n_t = 18
    for i in range(n_t + 1):
        s = lerp(-1.0, tunnel_end_s + 3.0, i / n_t)
        cx, cz, tx, tz, nx, nz = path_frame(max(0.0, s))
        if s < 0.0:
            cx, cz = 0.0, -s
        hw = 4.6 if s < 4.0 else (4.2 + 3.5 * clamp((s - (tunnel_end_s - 4.0)) / 7.0, 0.0, 1.0))
        c_mid = (0.14, 0.62, 0.78)
        c_edge = (0.09, 0.42, 0.62)
        for k, lx in enumerate((-hw, 0.0, hw)):
            wx = cx + nx * lx
            wz = cz + nz * lx
            verts.append((wx, -0.02, wz))
            cols.append(c_mid if k == 1 else c_edge)
            uvs.append((wx * 0.08, wz * 0.08))
    for i in range(n_t):
        r0 = i * 3
        r1 = (i + 1) * 3
        faces.append((r0, r0 + 1, r1 + 1, r1))
        faces.append((r0 + 1, r0 + 2, r1 + 2, r1 + 1))

    # Grotto lagoon oval disc
    gx, gz, gtx, gtz, gnx, gnz = grotto_centre()
    c_i = len(verts)
    verts.append((gx, -0.02, gz))
    cols.append((0.20, 0.76, 0.88))
    uvs.append((gx * 0.08, gz * 0.08))

    n_rings = 3
    n_seg = 28
    ring_i = []
    for ri in range(1, n_rings + 1):
        f = ri / n_rings
        r_start = len(verts)
        ring_i.append(r_start)
        for si in range(n_seg):
            a = (si / n_seg) * math.tau
            wx = gx + gtx * (math.cos(a) * GROTTO_RZ * 0.98 * f) + gnx * (math.sin(a) * GROTTO_RX * 0.98 * f)
            wz = gz + gtz * (math.cos(a) * GROTTO_RZ * 0.98 * f) + gnz * (math.sin(a) * GROTTO_RX * 0.98 * f)
            verts.append((wx, -0.02, wz))
            cols.append((lerp(0.20, 0.09, f), lerp(0.76, 0.44, f), lerp(0.88, 0.66, f)))
            uvs.append((wx * 0.08, wz * 0.08))

    for si in range(n_seg):
        sj = (si + 1) % n_seg
        faces.append((c_i, ring_i[0] + si, ring_i[0] + sj))
    for ri in range(n_rings - 1):
        r0, r1 = ring_i[ri], ring_i[ri + 1]
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            faces.append((r0 + si, r1 + si, r1 + sj, r0 + sj))

    return create_colored_mesh("grotto_lagoon", verts, faces, cols, uvs=uvs, mat=mat)


def build_caustic_veil(mat):
    """Lightweight inner dome band inside the grotto walls with UVs for cheap scrolling caustic light."""
    verts, faces, cols, uvs = [], [], [], []
    gx, gz, gtx, gtz, gnx, gnz = grotto_centre()
    entry_ang = math.atan2(-gtz, -gtx)

    n_lat = 6
    n_lon = 24
    rings = []
    for li in range(n_lat + 1):
        v = li / n_lat  # y from 0.2 up to 8.2
        phi = lerp(0.03, math.pi * 0.42, v)