"""Modular house interior room shells for Octoventure, built in Blender."""
import argparse, math, os, sys
import bpy, bmesh

TAU = math.pi * 2
RW = 6.6
RD = 5.6
HH = 2.4
WT = 0.12
DOOR = 1.15
DOOR_H = 2.02
FLOOR_Y = 0.04

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_rgb(h):
    return tuple(((h >> s) & 255) / 255.0 for s in (16, 8, 0))

def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def shade(c, f):
    return tuple(max(0.0, min(1.0, v * f)) for v in c)

class Builder:
    def __init__(self):
        self.faces = []
    def face(self, pts, cols, smooth=False):
        self.faces.append((pts, cols, smooth))
    def to_object(self, name, mat_name="HouseRoom"):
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
        for pts, cols, smooth in self.faces:
            vs, cs = [], []
            for p, c in zip(pts, cols):
                v = vert(p)
                if vs and vs[-1] is v:
                    continue
                vs.append(v)
                cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]:
                vs.pop()
                cs.pop()
            if len(set(vs)) < 3:
                continue
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            f.smooth = smooth
            for loop, c in zip(f.loops, cs):
                lin = tuple(srgb_to_linear(v) for v in c)
                loop[col] = (lin[0], lin[1], lin[2], 1.0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mat = bpy.data.materials.get(mat_name) or bpy.data.materials.new(mat_name)
        mesh.materials.append(mat)
        return obj

def rot(p, rx=0.0, ry=0.0, rz=0.0):
    x, y, z = p
    if rz:
        c, s = math.cos(rz), math.sin(rz)
        x, y = x * c - y * s, x * s + y * c
    if ry:
        c, s = math.cos(ry), math.sin(ry)
        x, z = x * c + z * s, -x * s + z * c
    if rx:
        c, s = math.cos(rx), math.sin(rx)
        y, z = y * c - z * s, y * s + z * c
    return (x, y, z)

def xf(p, at=(0, 0, 0), r=(0, 0, 0)):
    q = rot(p, *r)
    return (q[0] + at[0], q[1] + at[1], q[2] + at[2])

def box(b, w, h, d, col, at=(0, 0, 0), r=(0, 0, 0), col_top=None, col_bot=None):
    hw, hh, hd = w / 2, h / 2, d / 2
    V = [(-hw, -hh, -hd), (hw, -hh, -hd), (hw, hh, -hd), (-hw, hh, -hd),
         (-hw, -hh,  hd), (hw, -hh,  hd), (hw, hh,  hd), (-hw, hh,  hd)]
    W = [xf(v, at, r) for v in V]
    ct = col_top or shade(col, 1.06)
    cb = col_bot or shade(col, 0.90)
    C = [ct if v[1] > 0 else cb for v in V]
    for a, c, e, f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 7, 3), (1, 2, 6, 5)]:
        b.face([W[a], W[c], W[e], W[f]], [C[a], C[c], C[e], C[f]], False)

def cyl(b, p0, p1, r0, r1, sides, c0, c1=None, cap0=True, cap1=True, smooth=True):
    ax = [p1[i] - p0[i] for i in range(3)]
    L = math.sqrt(sum(v * v for v in ax)) or 1.0
    ax = [v / L for v in ax]
    up = (0, 0, 1) if abs(ax[1]) > 0.9 else (0, 1, 0)
    u = [up[1] * ax[2] - up[2] * ax[1], up[2] * ax[0] - up[0] * ax[2], up[0] * ax[1] - up[1] * ax[0]]
    lu = math.sqrt(sum(v * v for v in u)) or 1.0
    u = [v / lu for v in u]
    w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]]
    ring = lambda c, r: [tuple(c[k] + (u[k] * math.cos(TAU * j / sides) + w[k] * math.sin(TAU * j / sides)) * r for k in range(3)) for j in range(sides)]
    A, B = ring(p0, r0), ring(p1, r1)
    c1 = c1 or c0
    for j in range(sides):
        k = (j + 1) % sides
        b.face([A[j], B[j], B[k], A[k]], [c0, c1, c1, c0], smooth)
    if cap0:
        for j in range(1, sides - 1):
            b.face([A[0], A[j + 1], A[j]], [c0] * 3, False)
    if cap1:
        for j in range(1, sides - 1):
            b.face([B[0], B[j], B[j + 1]], [c1] * 3, False)

# Wall-local helper: builds in a wall's own frame where:
#   u = along wall [-span/2, +span/2]
#   y = vertical [0, HH]
#   n = inward normal into the room (0 = wall centre plane, +WT/2 = inner wall surface)
class WallFrame:
    def __init__(self, b, side, span):
        self.b = b
        self.side = side  # 'north', 'south', 'east', 'west'
        self.span = span

    def pt(self, u, y, n):
        if self.side == 'north':
            return (u, y, RD / 2 - n)
        if self.side == 'south':
            return (-u, y, -RD / 2 + n)
        if self.side == 'east':
            return (RW / 2 - n, y, -u)
        # west
        return (-RW / 2 + n, y, u)

    def box(self, u, y, n, wu, h, dn, col, col_top=None, col_bot=None):
        p = self.pt(u, y, n)
        if self.side in ('north', 'south'):
            box(self.b, wu, h, dn, col, p, (0, 0, 0), col_top, col_bot)
        else:
            box(self.b, dn, h, wu, col, p, (0, 0, 0), col_top, col_bot)

    def cyl(self, u0, y0, n0, u1, y1, n1, r0, r1, sides, c0, c1=None):
        cyl(self.b, self.pt(u0, y0, n0), self.pt(u1, y1, n1), r0, r1, sides, c0, c1)

# ---------------------------------------------------------------------- FLOORS
def build_floor_tile(b):
    base = hex_rgb(0xc7d6dc)
    box(b, RW, 0.072, RD, base, (0, 0.0, 0), col_top=base, col_bot=shade(base, 0.85))
    c_a = hex_rgb(0xf4f1e8)
    c_b = hex_rgb(0x4bc2cc)
    c_c = hex_rgb(0x6ad3dc)
    nx, nz = 10, 8
    tw, td = RW / nx, RD / nz
    gap = 0.032
    for ix in range(nx):
        for iz in range(nz):
            x = -RW / 2 + (ix + 0.5) * tw
            z = -RD / 2 + (iz + 0.5) * td
            even = (ix + iz) % 2 == 0
            c = c_a if even else (c_b if (ix * 3 + iz) % 4 else c_c)
            box(b, tw - gap, 0.010, td - gap, c, (x, FLOOR_Y - 0.005, z), col_top=c, col_bot=shade(c, 0.92))

def build_floor_board(b):
    grout = hex_rgb(0x7c4a21)
    box(b, RW, 0.072, RD, grout, (0, 0.0, 0), col_top=grout, col_bot=shade(grout, 0.85))
    pal = [hex_rgb(0xdba04f), hex_rgb(0xcd8e3e), hex_rgb(0xe3ae60), hex_rgb(0xc48234)]
    rows = 12
    pw = RD / rows
    for iz in range(rows):
        z = -RD / 2 + (iz + 0.5) * pw
        # staggered planks along X
        segs = 3 if iz % 2 == 0 else 4
        sw = RW / segs
        for ix in range(segs):
            x = -RW / 2 + (ix + 0.5) * sw
            c = pal[(iz * 5 + ix * 3) % len(pal)]
            box(b, sw - 0.025, 0.010, pw - 0.022, c, (x, FLOOR_Y - 0.005, z), col_top=c, col_bot=shade(c, 0.90))

def build_floor_rug(b):
    # Timber base + vibrant geometric coastal rug (top at 0.046 so puddles at 0.05 stay visible)
    build_floor_board(b)
    rw, rd = RW * 0.72, RD * 0.62
    teal = hex_rgb(0x168096)
    gold = hex_rgb(0xf7b931)
    coral = hex_rgb(0xf26449)
    cream = hex_rgb(0xfff4de)
    box(b, rw, 0.006, rd, teal, (0, FLOOR_Y + 0.003, 0), col_top=teal)
    box(b, rw - 0.34, 0.002, rd - 0.34, gold, (0, FLOOR_Y + 0.005, 0), col_top=gold)
    box(b, rw - 0.58, 0.002, rd - 0.58, coral, (0, FLOOR_Y + 0.006, 0), col_top=coral)
    # Diamond motif in centre
    for sx in (-1.05, 0.0, 1.05):
        box(b, 0.52, 0.002, 0.52, cream, (sx, FLOOR_Y + 0.0068, 0), (0, math.pi / 4, 0), col_top=cream)
        box(b, 0.24, 0.002, 0.24, teal, (sx, FLOOR_Y + 0.0074, 0), (0, math.pi / 4, 0), col_top=teal)
    # Fringe tassels on left and right ends
    for sx in (-1, 1):
        for i in range(11):
            z = -rd * 0.44 + (rd * 0.88) * (i / 10.0)
            box(b, 0.14, 0.005, 0.06, cream, (sx * (rw / 2 + 0.07), FLOOR_Y + 0.0025, z), col_top=cream)

# ------------------------------------------------------------------ WALL BASE
PALETTES = {
    "kitchen": {
        "upper": hex_rgb(0xfff5dc),
        "lower": hex_rgb(0x6bd4c4),
        "trim":  hex_rgb(0xf9fbfd),
        "rail":  hex_rgb(0x289993),
        "accent": hex_rgb(0xff6b4a),
        "wood":  hex_rgb(0xd89b4c),
    },
    "lounge": {
        "upper": hex_rgb(0xfff7e6),
        "lower": hex_rgb(0x248aa3),
        "trim":  hex_rgb(0xd9994a),
        "rail":  hex_rgb(0xf5b833),
        "accent": hex_rgb(0xf7b731),
        "wood":  hex_rgb(0xb87638),
    },
    "bedroom": {
        "upper": hex_rgb(0x5eb4f5),
        "lower": hex_rgb(0xf4f7fb),
        "trim":  hex_rgb(0xffffff),
        "rail":  hex_rgb(0xf5c43d),
        "accent": hex_rgb(0xff7557),
        "wood":  hex_rgb(0xdba55c),
    },
    "laundry": {
        "upper": hex_rgb(0xebfbf6),
        "lower": hex_rgb(0xccebf5),
        "trim":  hex_rgb(0xffffff),
        "rail":  hex_rgb(0x2878d1),
        "accent": hex_rgb(0x2878d1),
        "wood":  hex_rgb(0xd8a05a),
    },
}

def wall_span(side):
    return RW + WT if side in ('north', 'south') else RD - WT

def add_base_solid_wall(wf, pal):
    span = wf.span
    dado_h = 0.92
    # Lower wall & upper wall
    wf.box(0, dado_h / 2, 0, span, dado_h, WT, pal["lower"])
    wf.box(0, dado_h + (HH - dado_h) / 2, 0, span, HH - dado_h, WT, pal["upper"])
    # Skirting board, dado rail, top cornice (inner face)
    wf.box(0, FLOOR_Y + 0.08, WT / 2 + 0.018, span - 0.04, 0.16, 0.036, pal["trim"])
    wf.box(0, dado_h, WT / 2 + 0.016, span - 0.04, 0.06, 0.032, pal["rail"])
    wf.box(0, HH - 0.045, WT / 2 + 0.020, span - 0.04, 0.09, 0.040, pal["trim"])

def add_base_door_wall(wf, pal):
    span = wf.span
    dado_h = 0.92
    side_w = (span - DOOR * 2) / 2
    for sgn in (-1, 1):
        cu = sgn * (DOOR + side_w / 2)
        wf.box(cu, dado_h / 2, 0, side_w, dado_h, WT, pal["lower"])
        wf.box(cu, dado_h + (HH - dado_h) / 2, 0, side_w, HH - dado_h, WT, pal["upper"])
        # Both sides get skirting, dado rail, cornice (for shared walls!)
        for fn in (-1, 1):
            wf.box(cu, FLOOR_Y + 0.08, fn * (WT / 2 + 0.016), side_w - 0.02, 0.16, 0.032, pal["trim"])
            wf.box(cu, dado_h, fn * (WT / 2 + 0.014), side_w - 0.02, 0.055, 0.028, pal["rail"])
            wf.box(cu, HH - 0.045, fn * (WT / 2 + 0.018), side_w - 0.02, 0.09, 0.036, pal["trim"])
    # Lintel above doorway
    lh = HH - DOOR_H
    wf.box(0, DOOR_H + lh / 2, 0, DOOR * 2 + 0.02, lh, WT, pal["upper"])
    for fn in (-1, 1):
        wf.box(0, HH - 0.045, fn * (WT / 2 + 0.018), DOOR * 2 + 0.02, 0.09, 0.036, pal["trim"])
    # Crisp doorway architrave jambs + header on both faces
    for sgn in (-1, 1):
        wf.box(sgn * (DOOR + 0.045), DOOR_H / 2 + 0.02, 0, 0.09, DOOR_H, WT + 0.06, pal["trim"])
    wf.box(0, DOOR_H + 0.045, 0, DOOR * 2 + 0.18, 0.09, WT + 0.06, pal["trim"])

def add_window(wf, u, y, w, h, frame_c, curtain_c=None, blinds_c=None, louvre=False):
    n0 = WT / 2 + 0.02
    glass = hex_rgb(0x9be8ff)
    glass_hi = hex_rgb(0xdcf7ff)
    # Recessed glass panel
    wf.box(u, y, n0, w - 0.10, h - 0.10, 0.03, glass, col_top=glass_hi, col_bot=glass)
    # Outer frame
    ft = 0.075
    wf.box(u, y + h / 2 - ft / 2, n0 + 0.025, w, ft, 0.06, frame_c)
    wf.box(u, y - h / 2 + ft / 2, n0 + 0.035, w + 0.10, ft + 0.02, 0.10, frame_c)  # windowsill
    for sgn in (-1, 1):
        wf.box(u + sgn * (w / 2 - ft / 2), y, n0 + 0.025, ft, h, 0.06, frame_c)
    # Mullions or louvres
    if louvre:
        slats = 6
        for i in range(slats):
            sy = (y - h / 2 + 0.14) + (h - 0.28) * (i / (slats - 1))
            wf.box(u, sy, n0 + 0.035, w - 0.14, 0.035, 0.05, frame_c)
    else:
        wf.box(u, y, n0 + 0.028, 0.045, h - 0.12, 0.04, frame_c)
        wf.box(u, y + 0.02, n0 + 0.028, w - 0.12, 0.045, 0.04, frame_c)
    # Blinds
    if blinds_c:
        for i in range(5):
            sy = y + h / 2 - 0.11 - i * 0.09
            wf.box(u, sy, n0 + 0.045, w - 0.16, 0.04, 0.03, blinds_c)
    # Curtains + rod
    if curtain_c:
        rod_c = hex_rgb(0x4a5568)
        wf.cyl(u - w / 2 - 0.18, y + h / 2 + 0.09, n0 + 0.06, u + w / 2 + 0.18, y + h / 2 + 0.09, n0 + 0.06, 0.022, 0.022, 8, rod_c)
        for sgn in (-1, 1):
            wf.box(u + sgn * (w / 2 + 0.18), y + h / 2 + 0.09, n0 + 0.06, 0.06, 0.06, 0.06, hex_rgb(0xf5c43d))
            # Pleated curtain panel
            for p in range(3):
                pu = u + sgn * (w / 2 - 0.04 + p * 0.065)
                c = shade(curtain_c, 1.0 - p * 0.07)
                wf.box(pu, y - 0.04, n0 + 0.065 + (p % 2) * 0.015, 0.068, h + 0.18, 0.045, c)
            # Tie-back band
            wf.box(u + sgn * (w / 2 + 0.02), y - 0.22, n0 + 0.075, 0.22, 0.05, 0.06, hex_rgb(0xf5c43d))

def add_frame_art(wf, u, y, w, h, frame_c, art_c, accent_c):
    n0 = WT / 2 + 0.025
    wf.box(u, y, n0, w, h, 0.04, frame_c)
    wf.box(u, y, n0 + 0.018, w - 0.10, h - 0.10, 0.02, art_c)
    wf.box(u - w * 0.12, y - h * 0.08, n0 + 0.028, w * 0.36, h * 0.28, 0.012, accent_c)
    wf.box(u + w * 0.16, y + h * 0.14, n0 + 0.028, w * 0.20, h * 0.20, 0.012, hex_rgb(0xffe066))

def add_sconce(wf, u, y, shade_c):
    n0 = WT / 2 + 0.02
    wf.box(u, y - 0.08, n0 + 0.02, 0.08, 0.14, 0.04, hex_rgb(0xc99a3b))
    wf.cyl(u, y - 0.02, n0 + 0.08, u, y + 0.14, n0 + 0.08, 0.075, 0.05, 10, shade_c, shade(shade_c, 1.15))

# --------------------------------------------------------- ROOM DETAILS
def detail_kitchen_solid(wf, pal):
    n0 = WT / 2
    if wf.side == 'north':
        # Continuous lower bench + cabinets (depth 0.38)
        cab_c = hex_rgb(0x2fa8a8)
        top_c = pal["wood"]
        wf.box(-0.15, FLOOR_Y + 0.37, n0 + 0.19, 5.7, 0.74, 0.38, cab_c)
        wf.box(-0.15, FLOOR_Y + 0.77, n0 + 0.20, 5.82, 0.07, 0.42, top_c)
        # Cabinet door panels & handles
        for ix in range(7):
            du = -2.55 + ix * 0.78
            if ix == 1:
                # Built-in oven front
                wf.box(du, FLOOR_Y + 0.38, n0 + 0.385, 0.68, 0.62, 0.03, hex_rgb(0x3a4859))
                wf.box(du, FLOOR_Y + 0.34, n0 + 0.40, 0.50, 0.34, 0.02, hex_rgb(0x222c38))
                wf.box(du, FLOOR_Y + 0.58, n0 + 0.405, 0.48, 0.04, 0.03, hex_rgb(0xe2e8f0))
                # Stovetop burners
                for bx in (-0.16, 0.16):
                    for bn in (0.12, 0.28):
                        wf.cyl(du + bx, FLOOR_Y + 0.805, n0 + bn, du + bx, FLOOR_Y + 0.825, n0 + bn, 0.08, 0.08, 10, hex_rgb(0x28303a))
                continue
            wf.box(du, FLOOR_Y + 0.36, n0 + 0.385, 0.64, 0.56, 0.025, shade(cab_c, 1.08))
            wf.box(du + 0.20, FLOOR_Y + 0.48, n0 + 0.405, 0.04, 0.14, 0.025, hex_rgb(0xf5c43d))
        # Splashback mosaic tiles
        tile_a, tile_b = hex_rgb(0xfff9eb), hex_rgb(0x47c6d1)
        for ix in range(14):
            for iy in range(3):
                tu = -2.85 + ix * 0.42
                ty = FLOOR_Y + 0.88 + iy * 0.16
                if tu > 0.35 and tu < 2.25 and ty > 1.05:
                    continue
                wf.box(tu, ty, n0 + 0.015, 0.39, 0.14, 0.025, tile_a if (ix + iy) % 2 == 0 else tile_b)
        # Upper cabinets + rangehood
        for cu in (-2.55, -0.95, -0.25):
            wf.box(cu, 1.86, n0 + 0.15, 0.66, 0.64, 0.28, hex_rgb(0xf7f9fc))
            wf.box(cu, 1.86, n0 + 0.295, 0.54, 0.52, 0.02, hex_rgb(0x52c7c7))
            wf.box(cu + 0.18, 1.68, n0 + 0.315, 0.035, 0.12, 0.025, hex_rgb(0xf5c43d))
        # Sculpted rangehood over oven (u = -1.77)
        wf.box(-1.77, 1.62, n0 + 0.19, 0.78, 0.18, 0.36, hex_rgb(0xdbe4ee))
        wf.box(-1.77, 2.02, n0 + 0.13, 0.34, 0.66, 0.22, hex_rgb(0xc6d3e1))
        # Window with coral valance + herb pots
        add_window(wf, 1.35, 1.56, 1.55, 0.96, pal["trim"], curtain_c=pal["accent"])
        for hu, hc in ((1.05, 0x3db85c), (1.58, 0x5ad14f)):
            wf.cyl(hu, 1.12, n0 + 0.08, hu, 1.24, n0 + 0.08, 0.055, 0.07, 8, hex_rgb(0xd4623b))
            wf.cyl(hu, 1.24, n0 + 0.08, hu, 1.36, n0 + 0.08, 0.085, 0.04, 8, hex_rgb(hc))
    elif wf.side == 'west':
        # Retro turquoise fridge (u = 1.45, depth 0.40)
        fr_c = hex_rgb(0x1ec0cf)
        wf.box(1.55, FLOOR_Y + 0.96, n0 + 0.20, 0.88, 1.92, 0.40, fr_c, col_top=shade(fr_c, 1.12))
        wf.box(1.55, FLOOR_Y + 1.34, n0 + 0.405, 0.84, 0.03, 0.02, hex_rgb(0x127885))
        wf.box(1.22, FLOOR_Y + 1.60, n0 + 0.42, 0.045, 0.24, 0.04, hex_rgb(0xf2f6fa))
        wf.box(1.22, FLOOR_Y + 1.05, n0 + 0.42, 0.045, 0.34, 0.04, hex_rgb(0xf2f6fa))
        # Cute fridge magnets
        for mu, my, mc in ((1.65, 1.66, 0xff6b4a), (1.82, 1.54, 0xf7c931), (1.50, 1.48, 0x6ce05a)):
            wf.box(mu, my, n0 + 0.41, 0.08, 0.08, 0.02, hex_rgb(mc))
        # Open pantry & colourful crockery shelves (u = -0.35)
        wf.box(-0.35, FLOOR_Y + 0.40, n0 + 0.17, 1.75, 0.80, 0.34, hex_rgb(0x2fa8a8))
        wf.box(-0.35, FLOOR_Y + 0.82, n0 + 0.18, 1.82, 0.06, 0.38, pal["wood"])
        for sy in (1.32, 1.78):
            wf.box(-0.35, sy, n0 + 0.12, 1.65, 0.05, 0.22, pal["wood"])
            for j, jc in enumerate((0xff6b4a, 0xf7b931, 0x3eb8c9, 0x6bc953)):
                ju = -0.95 + j * 0.40
                wf.cyl(ju, sy + 0.025, n0 + 0.12, ju, sy + 0.22, n0 + 0.12, 0.075, 0.065, 8, hex_rgb(jc))
    elif wf.side == 'east':
        # Sunny window with timber blinds + hanging copper pans (keep z=0.4 floor clear for sink)
        add_window(wf, -0.35, 1.54, 1.50, 0.96, pal["trim"], blinds_c=pal["wood"])
        # Utensil rail & hanging pans at u = 1.45
        wf.cyl(0.85, 1.72, n0 + 0.06, 2.05, 1.72, n0 + 0.06, 0.018, 0.018, 6, hex_rgb(0x4a5568))
        for pu, pr, pc in ((1.08, 0.13, 0xe07a3d), (1.45, 0.15, 0xd4623b), (1.82, 0.11, 0xf2a93b)):
            wf.box(pu, 1.54, n0 + 0.06, 0.035, 0.28, 0.03, hex_rgb(0x3a4859))
            wf.cyl(pu, 1.34, n0 + 0.05, pu, 1.34, n0 + 0.10, pr, pr, 10, hex_rgb(pc))
    else:  # south
        # Chalkboard menu + framed fruit art
        wf.box(-1.65, 1.52, n0 + 0.03, 1.15, 0.78, 0.05, pal["wood"])
        wf.box(-1.65, 1.52, n0 + 0.05, 1.02, 0.64, 0.02, hex_rgb(0x233d3a))
        for ly in (1.68, 1.54, 1.40):
            wf.box(-1.65, ly, n0 + 0.065, 0.72, 0.03, 0.01, hex_rgb(0xf7f4dc))
        add_frame_art(wf, 1.65, 1.52, 0.95, 0.72, pal["wood"], hex_rgb(0xfff5d6), pal["accent"])

def detail_lounge_solid(wf, pal):
    n0 = WT / 2
    if wf.side == 'north':
        # Sculpted brick fireplace (u = -1.35, depth 0.38)
        brick = hex_rgb(0xd45b3b)
        brick2 = hex_rgb(0xbf4c2e)
        wf.box(-1.35, FLOOR_Y + 0.62, n0 + 0.19, 1.56, 1.24, 0.38, brick)
        wf.box(-1.35, FLOOR_Y + 1.68, n0 + 0.15, 1.05, 0.92, 0.30, brick2)
        # Hearth recess + cheerful glowing cartoon logs/embers
        wf.box(-1.35, FLOOR_Y + 0.38, n0 + 0.35, 0.86, 0.68, 0.10, hex_rgb(0x262226))
        wf.cyl(-1.60, FLOOR_Y + 0.14, n0 + 0.36, -1.10, FLOOR_Y + 0.14, n0 + 0.36, 0.065, 0.065, 8, hex_rgb(0x6e3f21))
        wf.box(-1.35, FLOOR_Y + 0.28, n0 + 0.37, 0.38, 0.28, 0.08, hex_rgb(0xff8c1a), col_top=hex_rgb(0xffe066))
        wf.box(-1.35, FLOOR_Y + 0.34, n0 + 0.39, 0.20, 0.22, 0.06, hex_rgb(0xffe45e))
        # Timber mantelpiece + clock + mini photos
        wf.box(-1.35, FLOOR_Y + 1.26, n0 + 0.22, 1.74, 0.09, 0.44, pal["wood"])
        wf.cyl(-1.35, FLOOR_Y + 1.44, n0 + 0.20, -1.35, FLOOR_Y + 1.44, n0 + 0.32, 0.14, 0.14, 12, hex_rgb(0x248aa3))
        wf.cyl(-1.35, FLOOR_Y + 1.44, n0 + 0.325, -1.35, FLOOR_Y + 1.44, n0 + 0.34, 0.10, 0.10, 12, hex_rgb(0xfff8e6))
        wf.box(-1.88, FLOOR_Y + 1.42, n0 + 0.24, 0.20, 0.24, 0.05, pal["accent"])
        wf.box(-0.82, FLOOR_Y + 1.40, n0 + 0.24, 0.22, 0.20, 0.05, hex_rgb(0x47c6d1))
        # Big sunny picture window with marigold curtains
        add_window(wf, 1.35, 1.50, 1.75, 1.08, pal["trim"], curtain_c=pal["accent"])
    elif wf.side == 'west':
        # Media console + wide ocean-wave TV + slim side speakers
        wf.box(0.0, FLOOR_Y + 0.26, n0 + 0.18, 2.20, 0.52, 0.36, pal["wood"])
        for du in (-0.65, 0.0, 0.65):
            wf.box(du, FLOOR_Y + 0.26, n0 + 0.365, 0.56, 0.36, 0.025, shade(pal["wood"], 1.12))
            wf.box(du, FLOOR_Y + 0.34, n0 + 0.385, 0.14, 0.03, 0.02, hex_rgb(0xf5c43d))
        # Wall-mounted TV
        wf.box(0.0, 1.24, n0 + 0.05, 1.62, 0.92, 0.07, hex_rgb(0x232d3b))
        wf.box(0.0, 1.24, n0 + 0.088, 1.48, 0.78, 0.015, hex_rgb(0x32b5d9), col_top=hex_rgb(0x7be0f7))
        wf.box(-0.25, 1.06, n0 + 0.098, 0.75, 0.24, 0.01, hex_rgb(0x197da3))
        wf.box(0.32, 1.36, n0 + 0.098, 0.24, 0.24, 0.01, hex_rgb(0xffe066))
        # Slim speaker columns
        for su in (-1.35, 1.35):
            wf.box(su, FLOOR_Y + 0.58, n0 + 0.14, 0.24, 1.16, 0.24, hex_rgb(0x2c3a4a))
            for sy in (0.45, 0.85):
                wf.cyl(su, sy, n0 + 0.26, su, sy, n0 + 0.28, 0.07, 0.07, 10, hex_rgb(0xf5b833))
    elif wf.side == 'east':
        # Built-in colourful bookcase + coastal painting
        wf.box(-1.05, FLOOR_Y + 1.04, n0 + 0.16, 1.38, 2.08, 0.32, pal["wood"])
        wf.box(-1.05, FLOOR_Y + 1.04, n0 + 0.18, 1.22, 1.92, 0.26, shade(pal["wood"], 0.75))
        book_cols = [0xff6b4a, 0x3eb8c9, 0xf7b931, 0x52c46d, 0x5e7ce2, 0xf25c84]
        for s_idx, sy in enumerate((0.46, 0.96, 1.46, 1.88)):
            wf.box(-1.05, sy, n0 + 0.17, 1.26, 0.05, 0.30, pal["wood"])
            for bi in range(6):
                bu = -1.52 + bi * 0.18
                bh = 0.26 + ((bi + s_idx) % 3) * 0.05
                bc = hex_rgb(book_cols[(bi + s_idx * 2) % len(book_cols)])
                wf.box(bu, sy + 0.025 + bh / 2, n0 + 0.18, 0.13, bh, 0.22, bc)
        add_frame_art(wf, 1.15, 1.48, 1.25, 0.86, pal["wood"], hex_rgb(0x6fd0eb), hex_rgb(0xff7852))
    else:  # south
        add_sconce(wf, -1.75, 1.56, hex_rgb(0xffe68a))
        add_sconce(wf, 1.75, 1.56, hex_rgb(0xffe68a))
        add_frame_art(wf, 0.0, 1.52, 1.45, 0.78, pal["wood"], hex_rgb(0x289bb5), hex_rgb(0xf7c23e))

def detail_bedroom_solid(wf, pal):
    n0 = WT / 2
    if wf.side == 'north':
        # Tall coastal double wardrobe (u = -1.95, depth 0.38)
        w_c = hex_rgb(0x2878b5)
        wf.box(-1.95, FLOOR_Y + 1.05, n0 + 0.19, 1.46, 2.10, 0.38, w_c, col_top=shade(w_c, 1.12))
        wf.box(-1.95, FLOOR_Y + 2.12, n0 + 0.21, 1.56, 0.08, 0.42, pal["trim"])
        for sgn in (-1, 1):
            wf.box(-1.95 + sgn * 0.35, FLOOR_Y + 1.05, n0 + 0.385, 0.62, 1.84, 0.025, shade(w_c, 1.10))
            wf.cyl(-1.95 + sgn * 0.08, FLOOR_Y + 1.08, n0 + 0.40, -1.95 + sgn * 0.08, FLOOR_Y + 1.08, n0 + 0.44, 0.04, 0.04, 8, hex_rgb(0xf5c43d))
        # Glowing wall bedside lamp
        add_sconce(wf, -0.55, 1.46, hex_rgb(0xffe885))
        # Sunny bedroom window with coral curtains
        add_window(wf, 1.25, 1.52, 1.65, 1.02, pal["trim"], curtain_c=pal["accent"])
    elif wf.side == 'west':
        # Low chest of drawers + cute lamp + gallery wall trio
        dr_c = hex_rgb(0x3a94d4)
        wf.box(-0.15, FLOOR_Y + 0.37, n0 + 0.18, 1.55, 0.74, 0.36, dr_c)
        wf.box(-0.15, FLOOR_Y + 0.76, n0 + 0.19, 1.64, 0.06, 0.40, pal["wood"])
        for dy in (0.20, 0.42, 0.62):
            wf.box(-0.15, dy, n0 + 0.365, 1.36, 0.16, 0.025, hex_rgb(0xf4f8fc))
            for kx in (-0.35, 0.35):
                wf.box(-0.15 + kx, dy, n0 + 0.385, 0.06, 0.04, 0.03, hex_rgb(0xf5c43d))
        # Table lamp on dresser
        wf.cyl(-0.68, FLOOR_Y + 0.79, n0 + 0.18, -0.68, FLOOR_Y + 0.98, n0 + 0.18, 0.06, 0.045, 8, hex_rgb(0xff7557))
        wf.cyl(-0.68, FLOOR_Y + 0.96, n0 + 0.18, -0.68, FLOOR_Y + 1.18, n0 + 0.18, 0.15, 0.10, 10, hex_rgb(0xfff099))
        # Gallery wall trio: round mirror + 2 posters
        wf.cyl(-1.45, 1.56, n0 + 0.02, -1.45, 1.56, n0 + 0.06, 0.36, 0.36, 14, hex_rgb(0xf5c43d))
        wf.cyl(-1.45, 1.56, n0 + 0.06, -1.45, 1.56, n0 + 0.07, 0.30, 0.30, 14, hex_rgb(0xc8f2ff))
        add_frame_art(wf, 0.15, 1.58, 0.88, 0.68, pal["trim"], hex_rgb(0xff9a76), hex_rgb(0xffe066))
        add_frame_art(wf, 1.45, 1.56, 0.72, 0.88, pal["trim"], hex_rgb(0x38b6b6), hex_rgb(0xf5c43d))
    elif wf.side == 'east':
        # Study desk nook + colourful bunting pennants
        wf.box(-0.75, FLOOR_Y + 0.70, n0 + 0.18, 1.45, 0.06, 0.36, pal["wood"])
        for lx in (-1.42, -0.08):
            wf.box(lx, FLOOR_Y + 0.35, n0 + 0.18, 0.06, 0.70, 0.32, pal["trim"])
        # Pinboard above desk
        wf.box(-0.75, 1.42, n0 + 0.03, 1.15, 0.68, 0.04, hex_rgb(0xd99a5b))
        for nu, ny, nc in ((-1.02, 1.52, 0xffe066), (-0.68, 1.38, 0x6ce0b8), (-0.38, 1.50, 0xff8a75)):
            wf.box(nu, ny, n0 + 0.055, 0.22, 0.20, 0.015, hex_rgb(nc))
        # Cute bunting flags along u = 0.3..2.1
        wf.cyl(0.25, 1.98, n0 + 0.04, 2.15, 1.98, n0 + 0.04, 0.012, 0.012, 6, pal["trim"])
        for bi, bc in enumerate((0xff6b4a, 0xf7c931, 0x4bc2cc, 0x6ce05a, 0xff85a1, 0xf7c931)):
            bu = 0.42 + bi * 0.31
            wf.box(bu, 1.84, n0 + 0.045, 0.18, 0.22, 0.02, hex_rgb(bc))
    else:  # south
        # Tall bedroom mirror + coat hooks
        wf.box(-1.65, 1.24, n0 + 0.03, 0.66, 1.56, 0.05, pal["wood"])
        wf.box(-1.65, 1.24, n0 + 0.058, 0.54, 1.42, 0.015, hex_rgb(0xd2f3ff))
        wf.box(1.65, 1.48, n0 + 0.03, 1.10, 0.14, 0.05, pal["wood"])
        for hu in (1.28, 1.52, 1.78, 2.02):
            wf.cyl(hu, 1.48, n0 + 0.055, hu, 1.48, n0 + 0.12, 0.025, 0.032, 6, hex_rgb(0xf5c43d))

def detail_laundry_solid(wf, pal):
    n0 = WT / 2
    if wf.side == 'north':
        # Front-loader washing machine (u = -1.95) + tumble dryer (u = -0.92) + folding bench
        app_c = hex_rgb(0xf5f9fc)
        wf.box(-1.95, FLOOR_Y + 0.43, n0 + 0.19, 0.88, 0.86, 0.38, app_c)
        # Round cobalt porthole door
        wf.cyl(-1.95, FLOOR_Y + 0.42, n0 + 0.38, -1.95, FLOOR_Y + 0.42, n0 + 0.42, 0.25, 0.25, 14, hex_rgb(0x2878d1))
        wf.cyl(-1.95, FLOOR_Y + 0.42, n0 + 0.42, -1.95, FLOOR_Y + 0.42, n0 + 0.435, 0.18, 0.18, 14, hex_rgb(0x7bd4f7))
        wf.box(-1.66, FLOOR_Y + 0.74, n0 + 0.39, 0.22, 0.10, 0.02, hex_rgb(0x2878d1))
        wf.cyl(-2.22, FLOOR_Y + 0.74, n0 + 0.39, -2.22, FLOOR_Y + 0.74, n0 + 0.42, 0.05, 0.05, 8, hex_rgb(0xff6b4a))
        # Tumble dryer
        wf.box(-0.92, FLOOR_Y + 0.43, n0 + 0.19, 0.88, 0.86, 0.38, shade(app_c, 0.96))
        wf.box(-0.92, FLOOR_Y + 0.42, n0 + 0.39, 0.48, 0.44, 0.03, hex_rgb(0x3a516b))
        wf.box(-0.92, FLOOR_Y + 0.42, n0 + 0.405, 0.38, 0.34, 0.02, hex_rgb(0x6388ad))
        # Continuous timber folding bench + detergent bottles
        wf.box(-1.44, FLOOR_Y + 0.89, n0 + 0.20, 2.08, 0.06, 0.42, pal["wood"])
        for bu, bh, bc in ((-2.18, 0.26, 0xff6b4a), (-1.92, 0.22, 0x2878d1), (-1.68, 0.28, 0xf7b931)):
            wf.box(bu, FLOOR_Y + 0.92 + bh / 2, n0 + 0.18, 0.14, bh, 0.12, hex_rgb(bc))
        # Overhead laundry cupboards
        for cu in (-1.95, -0.92):
            wf.box(cu, 1.86, n0 + 0.15, 0.88, 0.64, 0.28, hex_rgb(0xf4f9fc))
            wf.box(cu, 1.86, n0 + 0.295, 0.76, 0.52, 0.02, hex_rgb(0x8cd9ea))
            wf.box(cu + 0.24, 1.68, n0 + 0.315, 0.04, 0.14, 0.025, hex_rgb(0x2878d1))
        # High frosted louvre window
        add_window(wf, 1.35, 1.62, 1.60, 0.84, pal["trim"], louvre=True)
    elif wf.side == 'west':
        # Tall broom & linen cupboard (u = 1.35, keeps u < -0.8 floor clear for bath at (-2.15, -1.5))
        wf.box(1.35, FLOOR_Y + 1.05, n0 + 0.18, 1.15, 2.10, 0.36, hex_rgb(0x3a8dd6))
        wf.box(1.35, FLOOR_Y + 1.05, n0 + 0.365, 1.00, 1.92, 0.025, hex_rgb(0xf4f9fc))
        wf.box(0.98, FLOOR_Y + 1.08, n0 + 0.385, 0.04, 0.20, 0.03, hex_rgb(0x2878d1))
        # Wall-mounted towel/drying rail with colourful hanging towels (high, y > 1.1)
        wf.cyl(-1.45, 1.82, n0 + 0.10, 0.25, 1.82, n0 + 0.10, 0.02, 0.02, 6, hex_rgb(0x4a5568))
        for tu, tc in ((-1.15, 0xff6b4a), (-0.60, 0xf7b931), (-0.05, 0x35b8a8)):
            wf.box(tu, 1.50, n0 + 0.11, 0.38, 0.62, 0.05, hex_rgb(tc))
    elif wf.side == 'east':
        # Woven laundry basket in corner u = -1.75 (z = +1.75, clear of sink at z = 0.4)
        bsk = hex_rgb(0xd49a52)
        wf.cyl(-1.75, FLOOR_Y, n0 + 0.19, -1.75, FLOOR_Y + 0.54, n0 + 0.19, 0.24, 0.30, 12, bsk, shade(bsk, 1.12))
        for ox, oc in ((-0.08, 0xff6b4a), (0.06, 0xf7b931), (0.0, 0x3eb8c9)):
            wf.box(-1.75 + ox, FLOOR_Y + 0.58, n0 + 0.19, 0.24, 0.12, 0.20, hex_rgb(oc))
        # High towel shelf at u = 1.15 (z = -1.15)
        wf.box(1.15, 1.48, n0 + 0.14, 1.45, 0.06, 0.26, pal["wood"])
        for j, tc in enumerate((0x2878d1, 0xff6b4a, 0xf7b931)):
            tu = 0.72 + j * 0.42
            for k in range(3):
                wf.box(tu, 1.55 + k * 0.09, n0 + 0.14, 0.32, 0.075, 0.22, shade(hex_rgb(tc), 1.0 - k * 0.08))
    else:  # south
        # Wall-mounted folded ironing board + utility hooks
        wf.box(-1.75, 1.24, n0 + 0.05, 0.42, 1.28, 0.06, hex_rgb(0x47c6d1))
        wf.box(-1.75, 1.24, n0 + 0.085, 0.34, 1.16, 0.02, hex_rgb(0xf7b931))
        wf.box(1.65, 1.52, n0 + 0.03, 1.10, 0.14, 0.05, pal["wood"])
        for hu in (1.28, 1.65, 2.02):
            wf.cyl(hu, 1.52, n0 + 0.055, hu, 1.52, n0 + 0.12, 0.025, 0.03, 6, hex_rgb(0x2878d1))

def detail_door_flanks(wf, pal, kind):
    # Subtle side-panel wall detail that never enters doorway [-1.15, +1.15]
    # Keep depth <= 0.08 so it never clips furniture or blocks shared-wall passage!
    span = wf.span
    flank_u = DOOR + (span / 2 - DOOR) / 2
    if kind == 'kitchen':
        # Cute round wall clock on one flank
        n0 = WT / 2 + 0.02
        wf.cyl(-flank_u, 1.62, n0, -flank_u, 1.62, n0 + 0.04, 0.22, 0.22, 12, pal["accent"])
        wf.cyl(-flank_u, 1.62, n0 + 0.04, -flank_u, 1.62, n0 + 0.05, 0.17, 0.17, 12, hex_rgb(0xfff9eb))
    elif kind == 'lounge':
        add_sconce(wf, flank_u, 1.58, hex_rgb(0xffe68a))
        add_sconce(wf, -flank_u, 1.58, hex_rgb(0xffe68a))
    elif kind == 'bedroom':
        add_frame_art(wf, flank_u, 1.54, 0.62, 0.62, pal["trim"], pal["accent"], hex_rgb(0xffe066))
    elif kind == 'laundry':
        n0 = WT / 2 + 0.02
        wf.box(-flank_u, 1.56, n0 + 0.02, 0.56, 0.10, 0.04, pal["wood"])
        for du in (-0.16, 0.0, 0.16):
            wf.cyl(-flank_u + du, 1.56, n0 + 0.04, -flank_u + du, 1.56, n0 + 0.09, 0.02, 0.025, 6, pal["accent"])

DETAIL_SOLID = {
    "kitchen": detail_kitchen_solid,
    "lounge": detail_lounge_solid,
    "bedroom": detail_bedroom_solid,
    "laundry": detail_laundry_solid,
}

def render_previews(objs, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 800
    scene.render.resolution_y = 600
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("PrevWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.06, 0.18, 0.24, 1.0)
        bg.inputs[1].default_value = 0.85

    # Vertex-colour material for preview
    mat = bpy.data.materials.get("HouseRoom")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.85
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])

    # Sun + fill lights
    sun_d = bpy.data.lights.new("Sun", type='SUN')
    sun_d.energy = 2.6
    sun_o = bpy.data.objects.new("Sun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(52), math.radians(18), math.radians(-35))

    # Camera looking from SE elevated 3/4 into North + West walls (so room interior is wide open!)
    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 34
    cam_o = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o
    # Remember Blender coords = (Three.x, -Three.z, Three.y)
    # North wall is Three z=+2.8 -> Blender y=-2.8; West wall is Three x=-3.3 -> Blender x=-3.3
    # Camera at Three (+4.6, 5.4, -5.2) -> Blender (+4.6, +5.2, +5.4) looking at (-0.4, -0.4, 0.9)
    from mathutils import Vector
    cam_o.location = Vector((4.8, 5.4, 5.2))
    direction = Vector((-0.5, -0.6, 0.85)) - cam_o.location
    cam_o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    floor_map = {"kitchen": "floor_tile", "lounge": "floor_rug", "bedroom": "floor_board", "laundry": "floor_tile"}
    for kind in ("kitchen", "lounge", "bedroom", "laundry"):
        show = {floor_map[kind], f"{kind}_north_solid", f"{kind}_west_solid", f"{kind}_south_door"}
        for name, obj in objs.items():
            vis = name in show
            obj.hide_render = not vis
            obj.hide_viewport = not vis
        scene.render.filepath = os.path.join(out_dir, f"preview_{kind}.png")
        bpy.ops.render.render(write_still=True)
        print("RENDERED", scene.render.filepath)

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--preview-dir", default="")
    args = ap.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = {}
    tot = 0

    for fname, fn in (("floor_tile", build_floor_tile), ("floor_board", build_floor_board), ("floor_rug", build_floor_rug)):
        b = Builder()
        fn(b)
        obj = b.to_object(fname, "HouseRoom")
        t = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        tot += t
        objs[fname] = obj
        print("PIECE", fname, "tris", t)

    for kind in ("kitchen", "lounge", "bedroom", "laundry"):
        pal = PALETTES[kind]
        for side in ("north", "south", "east", "west"):
            span = wall_span(side)
            # Solid wall
            b = Builder()
            wf = WallFrame(b, side, span)
            add_base_solid_wall(wf, pal)
            DETAIL_SOLID[kind](wf, pal)
            name = f"{kind}_{side}_solid"
            obj = b.to_object(name, "HouseRoom")
            t = sum(len(p.vertices) - 2 for p in obj.data.polygons)
            tot += t
            objs[name] = obj
            print("PIECE", name, "tris", t)

            # Doorway wall
            b = Builder()
            wf = WallFrame(b, side, span)
            add_base_door_wall(wf, pal)
            detail_door_flanks(wf, pal, kind)
            name = f"{kind}_{side}_door"
            obj = b.to_object(name, "HouseRoom")
            t = sum(len(p.vertices) - 2 for p in obj.data.polygons)
            tot += t
            objs[name] = obj
            print("PIECE", name, "tris", t)

    print("TOTAL_HOUSE_ROOMS", tot)
    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_texcoords=False,
        export_animations=False,
    )
    print("Exported", args.out)

    if args.preview_dir:
        render_previews(objs, args.preview_dir)

main()
