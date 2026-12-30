#!/usr/bin/env python3
"""
Octoventure - abandoned wasteland factory exterior (cute, storybook, slightly run-down).
Builds src/assets/models/factory_exterior.glb. Not wired into the game yet (Phase 2).

Local coordinates (glTF / Three.js, Y up), matching the existing 'factory' prop:
  origin  = centre of the factory footprint, at ground level (y = 0)
  +Z      = front of the factory (the big door with the combination lock faces +Z)
  +X      = river side (the river runs east of the factory on the fixed world)
  -Z      = back, where the two chimneys stand
The existing factory is placed with rot 0, so +Z faces south and +X faces east, toward the river.

Usage (from the repository root):
  blender --background --python tools/blender/factory_exterior.py -- \
    --out src/assets/models/factory_exterior.glb --previews /tmp/factory_previews
"""

import argparse
import json
import math
import os
import struct
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

TAU = math.tau
PARENT_POS = {}


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexc(h):
    return (((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0)


def shade(h, k):
    """Multiply an sRGB hex colour by k (k < 1 darker, k > 1 lighter)."""
    r, g, b = hexc(h)
    f = lambda v: int(max(0, min(255, round(v * k * 255))))
    return (f(r) << 16) | (f(g) << 8) | f(b)


# ---------------------------------------------------------------- palette (muted, warm, storybook)
BRICK = 0xB5654A
BRICK_DARK = 0x8E4A36
MORTAR = 0xCDBBA6
PLINTH = 0x7D746C
IRON = 0x7E9A98          # faded teal corrugated iron
IRON_DARK = 0x5E7A79
IRON_ROOF = 0x8A8F86
RUST = 0xA9603A
RUST_DARK = 0x7C4328
PIPE = 0x8C6A55
PIPE_BAND = 0x5F4A3E
GLASS = 0x6F8E9E
GLASS_LIT = 0xA9C6CF
FRAME = 0x4E5A5C
DOOR = 0x3F6F78
DOOR_DARK = 0x2C5158
BRASS = 0xD9A441
BRASS_DARK = 0x9C7226
CREAM = 0xF1E6CF
INK = 0x2B2A30
OIL = 0x2A2230
OIL_SHEEN = 0x4B3A63
MURK = 0x6E6A4A
CHANNEL = 0x6B6258
WEED = 0x8A9A4E
WEED_DARK = 0x66763A
WOOD = 0x9A7550
WOOD_DARK = 0x6E5236
CRATE = 0xB08A5A
BARREL_A = 0x5C7F8C
BARREL_B = 0xA9603A
BARREL_C = 0x8C8456
SMOKE = 0xDCD6E4
LAMP_WARM = 0xF6C453
LAMP_COOL = 0x8FD3E8
SIGN = 0xD8CDB6
CONCRETE = 0xA39C90


# ---------------------------------------------------------------- mesh builder (authors in Three.js coords)
class MB:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.layer = self.bm.loops.layers.color.new("Col")

    # -- low level
    def _col(self, c):
        if isinstance(c, int):
            c = hexc(c)
        return (srgb_to_lin(c[0]), srgb_to_lin(c[1]), srgb_to_lin(c[2]), 1.0)

    def face(self, pts, col, smooth=False):
        vs = [self.bm.verts.new((p[0], -p[2], p[1])) for p in pts]
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.smooth = smooth
        c = self._col(col)
        for l in f.loops:
            l[self.layer] = c
        return f

    def solid(self, verts, faces, cols, smooth=False):
        """verts in three coords; cols: one colour or per-face list."""
        vs = [self.bm.verts.new((p[0], -p[2], p[1])) for p in verts]
        for i, fc in enumerate(faces):
            try:
                f = self.bm.faces.new([vs[k] for k in fc])
            except ValueError:
                continue
            f.smooth = smooth
            c = self._col(cols[i] if isinstance(cols, (list, tuple)) and len(cols) == len(faces) and not isinstance(cols, tuple) else cols)
            for l in f.loops:
                l[self.layer] = c

    # -- transforms: a local frame is (origin, axes) with axes = 3 column vectors in three coords
    def box(self, cx, cy, cz, sx, sy, sz, col, rot=None, top=None, bevel=0.0):
        """Axis aligned box; rot = (rx, ry, rz) three Euler XYZ applied about the box centre."""
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        P = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz),
             (-hx, hy, -hz), (hx, hy, -hz), (hx, hy, hz), (-hx, hy, hz)]
        F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        M = Matrix.Identity(3)
        if rot:
            M = Matrix.Rotation(rot[0], 3, 'X') @ Matrix.Rotation(rot[1], 3, 'Y') @ Matrix.Rotation(rot[2], 3, 'Z')
        W = []
        for p in P:
            v = M @ Vector(p)
            W.append((v.x + cx, v.y + cy, v.z + cz))
        cols = col
        if top is not None:
            cols = [col, top, col, col, col, col]
        self.solid(W, F, cols)

    def prism(self, verts2d, z0, z1, col, side=None, plane="xy", offset=(0, 0, 0)):
        """Extrude a 2D polygon. plane 'xy': polygon in XY extruded along Z (front-facing shapes)."""
        n = len(verts2d)
        ox, oy, oz = offset
        V = []
        for (a, b) in verts2d:
            V.append((a + ox, b + oy, z0 + oz))
        for (a, b) in verts2d:
            V.append((a + ox, b + oy, z1 + oz))
        F = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
        for i in range(n):
            j = (i + 1) % n
            F.append((i, j, n + j, n + i))
        cols = [col, col] + [side if side is not None else col] * n
        self.solid(V, F, cols)

    def cyl(self, p0, p1, r0, r1, col, seg=10, cap=True, cap_col=None, smooth=True):
        """Cylinder/cone frustum from p0 to p1 (three coords)."""
        a = Vector(p0)
        b = Vector(p1)
        d = b - a
        if d.length < 1e-6:
            return
        d.normalize()
        up = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
        u = d.cross(up).normalized()
        v = d.cross(u).normalized()
        ring0, ring1 = [], []
        for i in range(seg):
            t = TAU * i / seg
            off = u * math.cos(t) + v * math.sin(t)
            ring0.append(tuple(a + off * r0))
            ring1.append(tuple(b + off * r1))
        V = ring0 + ring1
        F = []
        cols = []
        for i in range(seg):
            j = (i + 1) % seg
            F.append((i, j, seg + j, seg + i))
            cols.append(col)
        if cap:
            F.append(tuple(range(seg - 1, -1, -1)))
            cols.append(cap_col if cap_col is not None else col)
            if r1 > 1e-5:
                F.append(tuple(range(seg, 2 * seg)))
                cols.append(cap_col if cap_col is not None else col)
        self.solid(V, F, cols, smooth=smooth)

    def tube_path(self, pts, r, col, seg=8, smooth=True):
        for i in range(len(pts) - 1):
            self.cyl(pts[i], pts[i + 1], r, r, col, seg=seg, cap=(i == 0 or i == len(pts) - 2), smooth=smooth)
        # elbow balls hide the joints
        for p in pts[1:-1]:
            self.ball(p, r * 1.02, col, seg=seg, rings=4)

    def ball(self, c, r, col, seg=8, rings=5, scale=(1, 1, 1), rot=None):
        M = Matrix.Identity(3)
        if rot:
            M = Matrix.Rotation(rot[0], 3, 'X') @ Matrix.Rotation(rot[1], 3, 'Y') @ Matrix.Rotation(rot[2], 3, 'Z')
        V = []
        idx = {}
        # poles
        def add(p):
            v = M @ Vector((p[0] * scale[0], p[1] * scale[1], p[2] * scale[2]))
            V.append((v.x + c[0], v.y + c[1], v.z + c[2]))
            return len(V) - 1
        top = add((0, r, 0))
        bot = add((0, -r, 0))
        for j in range(1, rings):
            phi = math.pi * j / rings
            for i in range(seg):
                th = TAU * i / seg
                idx[(j, i)] = add((r * math.sin(phi) * math.cos(th), r * math.cos(phi), r * math.sin(phi) * math.sin(th)))
        F = []
        for i in range(seg):
            k = (i + 1) % seg
            F.append((top, idx[(1, k)], idx[(1, i)]))
            F.append((bot, idx[(rings - 1, i)], idx[(rings - 1, k)]))
        for j in range(1, rings - 1):
            for i in range(seg):
                k = (i + 1) % seg
                F.append((idx[(j, i)], idx[(j, k)], idx[(j + 1, k)], idx[(j + 1, i)]))
        self.solid(V, F, col, smooth=True)

    def disc(self, c, r, col, seg=16, normal="y", ry=1.0):
        V = []
        for i in range(seg):
            t = TAU * i / seg
            if normal == "y":
                V.append((c[0] + math.cos(t) * r, c[1], c[2] + math.sin(t) * r * ry))
            elif normal == "z":
                V.append((c[0] + math.cos(t) * r, c[1] + math.sin(t) * r * ry, c[2]))
            else:
                V.append((c[0], c[1] + math.sin(t) * r * ry, c[2] + math.cos(t) * r))
        self.face(V, col)

    def blob(self, c, r, col, seg=14, squash=(1.0, 0.08, 1.0), wobble=0.12, seed=0, normal="y"):
        """Flat irregular puddle / patch."""
        V = []
        for i in range(seg):
            t = TAU * i / seg
            k = 1.0 + wobble * math.sin(3 * t + seed * 1.7) + wobble * 0.6 * math.sin(5 * t + seed * 2.9)
            if normal == "y":
                V.append((c[0] + math.cos(t) * r * k * squash[0], c[1], c[2] + math.sin(t) * r * k * squash[2]))
            else:
                V.append((c[0] + math.cos(t) * r * k, c[1] + math.sin(t) * r * k, c[2]))
        self.face(V, col)

    def to_object(self, material, parent=None, origin=(0, 0, 0), location=None):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        # shift geometry so the object origin sits at the pivot
        ox, oy, oz = origin
        for v in self.bm.verts:
            v.co -= Vector((ox, -oz, oy))
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        mesh.materials.append(material)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        loc = location if location is not None else origin
        if parent is not None:
            obj.parent = parent
            pp = PARENT_POS.get(parent.name, (0, 0, 0))
            loc = (loc[0] - pp[0], loc[1] - pp[1], loc[2] - pp[2])
        obj.location = (loc[0], -loc[2], loc[1])
        return obj


def empty(name, pos, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.5
    bpy.context.scene.collection.objects.link(o)
    if parent is not None:
        o.parent = parent
        pp = PARENT_POS.get(parent.name, (0, 0, 0))
        o.location = (pos[0] - pp[0], -(pos[2] - pp[2]), pos[1] - pp[1])
    else:
        o.location = (pos[0], -pos[2], pos[1])
    PARENT_POS[o.name] = pos
    return o


# ---------------------------------------------------------------- shape glyphs (2D outlines, centred, unit-ish)
def glyph(kind, r):
    if kind == "circle":
        return [(math.cos(TAU * i / 20) * r, math.sin(TAU * i / 20) * r) for i in range(20)]
    if kind == "triangle":
        return [(math.cos(math.pi / 2 + TAU * i / 3) * r * 1.12, math.sin(math.pi / 2 + TAU * i / 3) * r * 1.12 - r * 0.12) for i in range(3)]
    if kind == "square":
        s = r * 0.86
        return [(-s, -s), (s, -s), (s, s), (-s, s)]
    if kind == "star":
        pts = []
        for i in range(10):
            rr = r * 1.15 if i % 2 == 0 else r * 0.5
            a = math.pi / 2 + TAU * i / 10
            pts.append((math.cos(a) * rr, math.sin(a) * rr))
        return pts
    if kind == "diamond":
        return [(0, -r * 1.15), (r * 0.85, 0), (0, r * 1.15), (-r * 0.85, 0)]
    if kind == "hexagon":
        return [(math.cos(TAU * i / 6) * r, math.sin(TAU * i / 6) * r) for i in range(6)]
    raise ValueError(kind)


def scale_poly(pts, k, dy=0.0):
    return [(x * k, y * k + dy) for (x, y) in pts]


SHAPES = ["circle", "triangle", "square", "star", "diamond", "hexagon"]


def outline_band(mb, outer, inner, z0, z1, col, ox, oy):
    """Ring between two polygons with the same vertex count (an outlined emboss)."""
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        a = (outer[i][0] + ox, outer[i][1] + oy, z1)
        b = (outer[j][0] + ox, outer[j][1] + oy, z1)
        c = (inner[j][0] + ox, inner[j][1] + oy, z1)
        d = (inner[i][0] + ox, inner[i][1] + oy, z1)
        mb.face([a, b, c, d], col)
        # outer wall
        mb.face([(outer[i][0] + ox, outer[i][1] + oy, z0), (outer[j][0] + ox, outer[j][1] + oy, z0), b, a], shade(col, 0.7))


# ---------------------------------------------------------------- the building
X0, X1 = -11.0, 11.0
Z0, Z1 = -7.0, 7.0
WALL_TOP = 8.0
BRICK_TOP = 4.4
TEETH = [-7.5, -2.5, 2.5, 7.5]
TOOTH_W = 5.0

DOOR_CX = 3.0
DOOR_W = 5.6
DOOR_H = 5.4
DOOR_HINGE_X = DOOR_CX - DOOR_W / 2
DOOR_FRONT_Z = Z1 + 0.12


def brick_courses(mb, face):
    """Painted mortar lines and staggered brick joints on a wall face (cheap, flat detail)."""
    course = 0.55
    y = 0.55
    row = 0
    while y < BRICK_TOP - 0.1:
        if face in ("front", "back"):
            z = Z1 + 0.012 if face == "front" else Z0 - 0.012
            zz = (z, z + 0.012) if face == "front" else (z - 0.012, z)
            mb.box(0, y, (zz[0] + zz[1]) / 2, X1 - X0, 0.06, 0.024, MORTAR)
            x = X0 + (0.55 if row % 2 else 1.1)
            while x < X1 - 0.2:
                # skip joints hidden behind the door / windows is fine; they read as texture
                mb.box(x, y + course / 2, (zz[0] + zz[1]) / 2, 0.06, course - 0.06, 0.024, MORTAR)
                x += 1.1
        else:
            x = X1 + 0.012 if face == "right" else X0 - 0.012
            xx = x + 0.012 if face == "right" else x - 0.012
            mb.box((x + xx) / 2, y, 0, 0.024, 0.06, Z1 - Z0, MORTAR)
            z = Z0 + (0.55 if row % 2 else 1.1)
            while z < Z1 - 0.2:
                mb.box((x + xx) / 2, y + course / 2, z, 0.024, course - 0.06, 0.06, MORTAR)
                z += 1.1
        y += course
        row += 1


def corrugation(mb, face, y0, y1, a0, a1, col, step=0.42, depth=0.07):
    """Vertical ribs of corrugated iron along a wall span."""
    a = a0 + step / 2
    while a < a1:
        h = y1 - y0
        if face == "front":
            mb.box(a, (y0 + y1) / 2, Z1 + depth / 2, 0.12, h, depth, col)
        elif face == "back":
            mb.box(a, (y0 + y1) / 2, Z0 - depth / 2, 0.12, h, depth, col)
        elif face == "right":
            mb.box(X1 + depth / 2, (y0 + y1) / 2, a, depth, h, 0.12, col)
        else:
            mb.box(X0 - depth / 2, (y0 + y1) / 2, a, depth, h, 0.12, col)
        a += step


def window(mb, face, a, y, w, h, broken=False, boarded=False):
    """Chunky framed window with cross bars. face: front/back/right/left; a = position along the wall."""
    d = 0.16
    fr = 0.18
    if face in ("front", "back"):
        s = 1 if face == "front" else -1
        zf = (Z1 if s > 0 else Z0) + s * d / 2
        zg = (Z1 if s > 0 else Z0) + s * 0.05
        mb.box(a, y, zg, w, h, 0.06, GLASS if not broken else shade(GLASS, 0.7))
        mb.box(a, y + h / 2 + fr / 2, zf, w + 2 * fr, fr, d, FRAME)
        mb.box(a, y - h / 2 - fr / 2, zf, w + 2 * fr + 0.2, fr + 0.08, d + 0.1, CREAM)   # sill
        for sx in (-1, 1):
            mb.box(a + sx * (w / 2 + fr / 2), y, zf, fr, h, d, FRAME)
        mb.box(a, y, zf + s * 0.02, 0.09, h, d * 0.6, FRAME)
        mb.box(a, y, zf + s * 0.02, w, 0.09, d * 0.6, FRAME)
        # highlight streak on the glass
        mb.box(a - w * 0.22, y + h * 0.12, zg + s * 0.035, w * 0.12, h * 0.62, 0.01, GLASS_LIT, rot=(0, 0, 0.0))
        if boarded:
            mb.box(a, y + 0.1, zf + s * 0.1, w * 1.15, 0.32, 0.08, WOOD, rot=(0, 0, 0.32))
            mb.box(a, y - 0.25, zf + s * 0.1, w * 1.15, 0.32, 0.08, WOOD_DARK, rot=(0, 0, -0.25))
    else:
        s = 1 if face == "right" else -1
        xf = (X1 if s > 0 else X0) + s * d / 2
        xg = (X1 if s > 0 else X0) + s * 0.05
        mb.box(xg, y, a, 0.06, h, w, GLASS)
        mb.box(xf, y + h / 2 + fr / 2, a, d, fr, w + 2 * fr, FRAME)
        mb.box(xf, y - h / 2 - fr / 2, a, d + 0.1, fr + 0.08, w + 2 * fr + 0.2, CREAM)
        for sz in (-1, 1):
            mb.box(xf, y, a + sz * (w / 2 + fr / 2), d, h, fr, FRAME)
        mb.box(xf + s * 0.02, y, a, d * 0.6, h, 0.09, FRAME)
        mb.box(xf + s * 0.02, y, a, d * 0.6, 0.09, w, FRAME)
        mb.box(xg + s * 0.035, y + h * 0.12, a - w * 0.22, 0.01, h * 0.62, w * 0.12, GLASS_LIT)
        if boarded:
            mb.box(xf + s * 0.1, y + 0.1, a, 0.08, 0.32, w * 1.15, WOOD, rot=(0.32, 0, 0))


def crack(mb, face, pts, col=0x4A3028, wdt=0.07):
    """A jagged crack drawn as thin flat strips on a wall."""
    for i in range(len(pts) - 1):
        (a0, y0), (a1, y1) = pts[i], pts[i + 1]
        L = math.hypot(a1 - a0, y1 - y0)
        ang = math.atan2(y1 - y0, a1 - a0)
        am, ym = (a0 + a1) / 2, (y0 + y1) / 2
        if face == "front":
            mb.box(am, ym, Z1 + 0.02, L, wdt, 0.02, col, rot=(0, 0, ang))
        elif face == "right":
            mb.box(X1 + 0.02, ym, am, 0.02, wdt, L, col, rot=(ang, 0, 0))
        elif face == "left":
            mb.box(X0 - 0.02, ym, am, 0.02, wdt, L, col, rot=(-ang, 0, 0))
        else:
            mb.box(am, ym, Z0 - 0.02, L, wdt, 0.02, col, rot=(0, 0, ang))


def weed(mb, x, z, h=0.7, n=5, lean=0.0, col=WEED):
    for i in range(n):
        a = TAU * i / n + lean
        dx, dz = math.cos(a), math.sin(a)
        hh = h * (0.7 + 0.3 * ((i * 37) % 5) / 4)
        tip = (x + dx * hh * 0.45, hh, z + dz * hh * 0.45)
        side = (-dz * 0.07, dx * 0.07)
        mb.face([(x + side[0], 0.0, z + side[1]), (x - side[0], 0.0, z - side[1]), tip], col if i % 2 == 0 else WEED_DARK)
        mb.face([tip, (x - side[0], 0.0, z - side[1]), (x + side[0], 0.0, z + side[1])], col if i % 2 == 0 else WEED_DARK)


def barrel(mb, x, z, col, tipped=False, ry=0.0, y0=0.0):
    if not tipped:
        mb.cyl((x, y0, z), (x, y0 + 1.25, z), 0.46, 0.46, col, seg=12)
        mb.cyl((x, y0 + 0.42, z), (x, y0 + 1.0, z), 0.5, 0.5, col, seg=12)
        for yy in (0.22, 1.0):
            mb.cyl((x, y0 + yy, z), (x, y0 + yy + 0.09, z), 0.52, 0.52, shade(col, 0.62), seg=12)
        mb.cyl((x, y0 + 1.25, z), (x, y0 + 1.27, z), 0.44, 0.44, shade(col, 0.8), seg=12)
        mb.cyl((x + 0.18, y0 + 1.27, z + 0.1), (x + 0.18, y0 + 1.31, z + 0.1), 0.07, 0.07, INK, seg=6)
    else:
        d = Vector((math.cos(ry), 0, math.sin(ry)))
        a = Vector((x, 0.5, z)) - d * 0.62
        b = Vector((x, 0.5, z)) + d * 0.62
        mb.cyl(tuple(a), tuple(b), 0.46, 0.46, col, seg=12)
        for t in (0.2, 0.78):
            p = a.lerp(b, t)
            q = a.lerp(b, t + 0.07)
            mb.cyl(tuple(p), tuple(q), 0.5, 0.5, shade(col, 0.62), seg=12)
        # oil leaking from the open end
        e = b + d * 0.05
        mb.blob((e.x + d.x * 0.7, 0.025, e.z + d.z * 0.7), 0.75, OIL, seed=3, squash=(1.2, 1, 0.8))


def crate(mb, x, y, z, s, ry=0.0, col=CRATE):
    mb.box(x, y + s / 2, z, s, s, s, col, rot=(0, ry, 0))
    # plank lines and frame
    for k in (-0.3, 0.0, 0.3):
        pass
    c, sn = math.cos(ry), math.sin(ry)
    for face_s in (-1, 1):
        for k in (-0.28, 0.28):
            lx, lz = 0, face_s * (s / 2 + 0.012)
            wx = lx * c + lz * sn
            wz = -lx * sn + lz * c
            mb.box(x + wx, y + s / 2 + k * s, z + wz, s * 0.98, 0.07, 0.03, shade(col, 0.7), rot=(0, ry, 0))
        for k in (-0.42, 0.42):
            lx, lz = k * s, face_s * (s / 2 + 0.012)
            wx = lx * c + lz * sn
            wz = -lx * sn + lz * c
            mb.box(x + wx, y + s / 2, z + wz, 0.09, s * 0.98, 0.03, shade(col, 0.7), rot=(0, ry, 0))
    for face_s in (-1, 1):
        for k in (-0.28, 0.28):
            lx, lz = face_s * (s / 2 + 0.012), 0
            wx = lx * c + lz * sn
            wz = -lx * sn + lz * c
            mb.box(x + wx, y + s / 2 + k * s, z + wz, 0.03, 0.07, s * 0.98, shade(col, 0.7), rot=(0, ry, 0))


def build_body(mat, root):
    mb = MB("factory_body")
    # plinth / slab skirt (runs into the ground like the old prop)
    mb.box(0, -0.55, 0, 22.6, 1.9, 14.6, PLINTH, top=shade(PLINTH, 1.12))
    mb.box(0, 0.36, 0, 22.9, 0.16, 14.9, shade(PLINTH, 1.2))
    # brick lower walls
    mb.box(0, (0.4 + BRICK_TOP) / 2, 0, 22.0, BRICK_TOP - 0.4, 14.0, BRICK)
    # corner pilasters
    for sx in (-1, 1):
        for sz in (-1, 1):
            mb.box(sx * 10.85, (0.4 + BRICK_TOP) / 2 + 0.05, sz * 6.85, 0.7, BRICK_TOP - 0.3, 0.7, BRICK_DARK)
    for face in ("front", "back", "right", "left"):
        brick_courses(mb, face)
    # brick band / string course under the iron
    mb.box(0, BRICK_TOP + 0.08, 0, 22.3, 0.26, 14.3, BRICK_DARK)
    # corrugated upper walls
    mb.box(0, (BRICK_TOP + 0.2 + WALL_TOP) / 2, 0, 22.0, WALL_TOP - BRICK_TOP - 0.2, 14.0, IRON)
    for face in ("front", "back"):
        corrugation(mb, face, BRICK_TOP + 0.22, WALL_TOP, X0 + 0.2, X1 - 0.2, IRON_DARK)
    for face in ("right", "left"):
        corrugation(mb, face, BRICK_TOP + 0.22, WALL_TOP, Z0 + 0.2, Z1 - 0.2, IRON_DARK)
    # rust streaks running down from the iron onto the brick
    for (face, a, y_top, ln) in (("front", -9.4, 4.6, 2.2), ("front", -1.2, 4.6, 1.4), ("front", 8.9, 4.6, 2.6),
                                ("right", -3.0, 4.6, 1.8), ("right", 4.2, 4.6, 2.4), ("left", 1.5, 4.6, 1.6),
                                ("back", 5.0, 4.6, 2.0)):
        if face == "front":
            mb.box(a, y_top - ln / 2, Z1 + 0.03, 0.22, ln, 0.02, RUST)
            mb.box(a, y_top - ln - 0.15, Z1 + 0.03, 0.12, 0.3, 0.02, shade(RUST, 0.85))
        elif face == "right":
            mb.box(X1 + 0.03, y_top - ln / 2, a, 0.02, ln, 0.22, RUST)
        elif face == "left":
            mb.box(X0 - 0.03, y_top - ln / 2, a, 0.02, ln, 0.22, RUST)
        else:
            mb.box(a, y_top - ln / 2, Z0 - 0.03, 0.22, ln, 0.02, RUST)

    # ---- sawtooth roof: four teeth; each tooth slopes up toward +X and ends in a glazed vertical face
    roof_y = WALL_TOP
    for tx in TEETH:
        xa = tx - TOOTH_W / 2
        xb = tx + TOOTH_W / 2
        h = 2.3
        za, zb = Z0 - 0.25, Z1 + 0.25
        # sloped sheet (top)
        mb.face([(xa, roof_y + 0.05, za), (xb, roof_y + h, za), (xb, roof_y + h, zb), (xa, roof_y + 0.05, zb)], IRON_ROOF)
        # underside
        mb.face([(xa, roof_y - 0.05, zb), (xb, roof_y + h - 0.1, zb), (xb, roof_y + h - 0.1, za), (xa, roof_y - 0.05, za)], shade(IRON_ROOF, 0.7))
        # corrugation ribs across the slope
        n = 9
        for i in range(n):
            t = (i + 0.5) / n
            x = xa + (xb - xa) * t
            y = roof_y + 0.05 + h * t
            mb.box(x, y + 0.05, 0, 0.1, 0.08, zb - za, shade(IRON_ROOF, 0.82), rot=(0, 0, math.atan2(h, xb - xa)))
        # glazed vertical face at xb, looking toward +X
        if tx != TEETH[-1]:
            gx = xb
        else:
            gx = xb
        mb.box(gx + 0.02, roof_y + h / 2, 0, 0.1, h, zb - za - 0.1, GLASS)
        # glazing bars
        for k in range(1, 7):
            z = za + (zb - za) * k / 7
            mb.box(gx + 0.09, roof_y + h / 2, z, 0.06, h, 0.08, FRAME)
        mb.box(gx + 0.09, roof_y + h / 2, 0, 0.06, 0.08, zb - za, FRAME)
        mb.box(gx + 0.06, roof_y + h + 0.06, 0, 0.22, 0.16, zb - za + 0.1, IRON_DARK)   # ridge cap
        # triangular gable ends (front and back)
        for (zz, s) in ((zb, 1), (za, -1)):
            pts = [(xa, roof_y, zz), (xb, roof_y, zz), (xb, roof_y + h, zz)]
            if s < 0:
                pts = pts[::-1]
            mb.face(pts, IRON)
            # gable trim
        # end cheeks: the last tooth's glazed face is visible from the right; fine.
    # side roof edges: close the gap at the left end of the first tooth with a small wall
    mb.box(TEETH[0] - TOOTH_W / 2 - 0.05, roof_y + 0.1, 0, 0.2, 0.3, Z1 - Z0 + 0.5, IRON_DARK)
    # eaves fascia along front and back
    mb.box(0, roof_y - 0.08, Z1 + 0.3, 22.4, 0.3, 0.14, IRON_DARK)
    mb.box(0, roof_y - 0.08, Z0 - 0.3, 22.4, 0.3, 0.14, IRON_DARK)

    # ---- windows
    window(mb, "front", -8.0, 2.6, 2.2, 1.7)
    window(mb, "front", -4.6, 2.6, 2.2, 1.7, boarded=True)
    window(mb, "front", -6.3, 6.3, 2.6, 1.5)
    window(mb, "front", 8.4, 6.3, 2.6, 1.5)
    window(mb, "front", 8.4, 2.6, 2.4, 1.7)
    window(mb, "right", -3.6, 2.6, 2.2, 1.7, boarded=True)
    window(mb, "right", 0.2, 2.6, 2.2, 1.7)
    window(mb, "right", -1.8, 6.3, 3.0, 1.5)
    window(mb, "left", -3.0, 2.6, 2.2, 1.7)
    window(mb, "left", 2.4, 2.6, 2.2, 1.7)
    window(mb, "left", -0.3, 6.3, 3.0, 1.5)
    window(mb, "back", -6.0, 2.8, 2.4, 1.7)
    window(mb, "back", 2.0, 2.8, 2.4, 1.7, boarded=True)
    window(mb, "back", 7.0, 6.3, 2.6, 1.5)

    # ---- door frame (the door itself is lock_door)
    fx0, fx1 = DOOR_HINGE_X - 0.35, DOOR_CX + DOOR_W / 2 + 0.35
    mb.box(fx0 + 0.17, DOOR_H / 2 + 0.2, Z1 + 0.14, 0.36, DOOR_H + 0.4, 0.3, BRICK_DARK)
    mb.box(fx1 - 0.17, DOOR_H / 2 + 0.2, Z1 + 0.14, 0.36, DOOR_H + 0.4, 0.3, BRICK_DARK)
    mb.box((fx0 + fx1) / 2, DOOR_H + 0.42, Z1 + 0.14, fx1 - fx0, 0.44, 0.3, BRICK_DARK)
    mb.box((fx0 + fx1) / 2, 0.2, Z1 + 0.55, fx1 - fx0 + 0.6, 0.4, 1.3, CONCRETE, top=shade(CONCRETE, 1.1))   # step
    mb.box((fx0 + fx1) / 2, 0.08, Z1 + 1.45, fx1 - fx0 + 1.2, 0.16, 0.6, shade(CONCRETE, 0.92))

    # ---- cracks
    crack(mb, "front", [(-10.2, 4.2), (-9.9, 3.6), (-10.15, 3.1), (-9.8, 2.4), (-9.95, 1.9)])
    crack(mb, "front", [(6.6, 4.3), (6.9, 3.7), (6.65, 3.2), (6.95, 2.6)])
    crack(mb, "right", [(5.6, 4.0), (5.3, 3.3), (5.65, 2.7), (5.35, 1.8), (5.6, 1.2)])
    crack(mb, "left", [(-5.2, 3.9), (-4.9, 3.2), (-5.25, 2.5)])

    # ---- chimneys (tops kept at the old FACTORY_STACKS: [-6, 19, -4] and [-1.5, 15.2, -4.5])
    stacks = [(-6.0, -4.0, 19.0, 1.5, 1.1), (-1.5, -4.5, 15.2, 1.25, 0.9)]
    for (sx, sz, top, rb, rt) in stacks:
        base = 6.5
        mb.cyl((sx, base, sz), (sx, top - 0.8, sz), rb, rt, shade(BRICK, 0.92), seg=12)
        # brick rings
        yy = base + 1.2
        while yy < top - 1.4:
            r = rb + (rt - rb) * (yy - base) / (top - 0.8 - base)
            mb.cyl((sx, yy, sz), (sx, yy + 0.12, sz), r + 0.03, r + 0.03, MORTAR, seg=12)
            yy += 1.3
        # iron bands
        for yy in (base + 3.0, top - 3.2):
            r = rb + (rt - rb) * (yy - base) / (top - 0.8 - base)
            mb.cyl((sx, yy, sz), (sx, yy + 0.28, sz), r + 0.06, r + 0.06, PIPE_BAND, seg=12)
        # cream cap band (kept from the old model) with a dark lip
        mb.cyl((sx, top - 0.8, sz), (sx, top - 0.12, sz), rt + 0.16, rt + 0.16, 0xE0B23A, seg=12)
        mb.cyl((sx, top - 0.12, sz), (sx, top, sz), rt + 0.2, rt + 0.2, shade(BRICK_DARK, 0.8), seg=12)
        mb.cyl((sx, top - 0.02, sz), (sx, top + 0.01, sz), rt - 0.12, rt - 0.12, INK, seg=12)
        # soot streaks
        mb.box(sx + rt * 0.6, top - 2.2, sz + rt * 0.75, 0.25, 2.2, 0.05, 0x4A3A36)

    # ---- pipes
    # front wall: a horizontal rusty pipe high on the brick, with a drip elbow at the left
    zf = Z1 + 0.42
    mb.tube_path([(-10.6, 3.9, zf), (5.9, 3.9, zf)], 0.2, PIPE, seg=8)
    for x in (-9.5, -6.8, -3.9, -1.0, 1.8, 4.6):
        mb.cyl((x - 0.08, 3.9, zf), (x + 0.08, 3.9, zf), 0.27, 0.27, PIPE_BAND, seg=8)
        mb.box(x, 4.25, Z1 + 0.2, 0.1, 0.5, 0.45, PIPE_BAND)  # bracket
    # downpipe at the left end of the front pipe, ending in a dripping spout over an oily puddle
    mb.tube_path([(-10.6, 3.9, zf), (-10.6, 1.2, zf), (-10.6, 0.95, zf + 0.55)], 0.18, RUST, seg=8)
    mb.cyl((-10.6, 0.95, zf + 0.5), (-10.6, 0.95, zf + 0.72), 0.22, 0.22, PIPE_BAND, seg=8)
    # valve wheel on the front pipe
    vx, vy = -2.6, 3.9
    mb.cyl((vx, vy, zf + 0.18), (vx, vy, zf + 0.42), 0.07, 0.07, PIPE_BAND, seg=6)
    for i in range(8):
        a = TAU * i / 8
        mb.cyl((vx, vy, zf + 0.42), (vx + math.cos(a) * 0.36, vy + math.sin(a) * 0.36, zf + 0.42), 0.035, 0.035, BRASS_DARK, seg=4)
    ring = []
    mb.cyl((vx, vy, zf + 0.4), (vx, vy, zf + 0.46), 0.1, 0.1, BRASS_DARK, seg=6)
    # a torus-like wheel rim: short segments
    for i in range(12):
        a0, a1 = TAU * i / 12, TAU * (i + 1) / 12
        mb.cyl((vx + math.cos(a0) * 0.38, vy + math.sin(a0) * 0.38, zf + 0.42), (vx + math.cos(a1) * 0.38, vy + math.sin(a1) * 0.38, zf + 0.42), 0.045, 0.045, RUST, seg=4)

    # right (river) side: vertical pipe from roof, elbow to the outflow near the ground
    xr = X1 + 0.45
    mb.tube_path([(xr, 7.9, -5.6), (xr, 2.3, -5.6), (xr, 2.3, -2.2)], 0.24, PIPE, seg=8)
    for yy in (6.8, 4.6):
        mb.cyl((xr, yy, -5.6), (xr, yy + 0.16, -5.6), 0.31, 0.31, PIPE_BAND, seg=8)
    # outflow pipe: chunky, sticking out toward the river (+X), with a flanged mouth
    oy_, oz_ = 1.55, 2.6
    mb.cyl((X1 - 0.2, oy_, oz_), (X1 + 2.6, oy_, oz_), 0.62, 0.58, RUST, seg=12)
    mb.cyl((X1 + 2.3, oy_, oz_), (X1 + 2.62, oy_, oz_), 0.74, 0.74, PIPE_BAND, seg=12)
    mb.cyl((X1 + 2.62, oy_, oz_), (X1 + 2.66, oy_, oz_), 0.5, 0.5, 0x1E1A1C, seg=12)
    for i in range(6):   # bolts on the flange
        a = TAU * i / 6
        mb.cyl((X1 + 2.62, oy_ + math.sin(a) * 0.66, oz_ + math.cos(a) * 0.66), (X1 + 2.7, oy_ + math.sin(a) * 0.66, oz_ + math.cos(a) * 0.66), 0.05, 0.05, BRASS_DARK, seg=4)
    # support cradle under the outflow
    mb.box(X1 + 1.3, 0.45, oz_, 0.5, 0.9, 0.9, CONCRETE)
    # murky channel running from under the outflow toward the river (+X)
    ch_z = oz_
    mb.box(X1 + 4.6, 0.02, ch_z, 5.2, 0.08, 1.7, CHANNEL)
    for s in (-1, 1):
        mb.box(X1 + 4.6, 0.1, ch_z + s * 0.98, 5.2, 0.24, 0.26, CONCRETE)
    mb.blob((X1 + 4.6, 0.07, ch_z), 0.8, MURK, seg=12, squash=(3.0, 1, 0.85), wobble=0.06, seed=2)
    mb.blob((X1 + 2.9, 0.03, ch_z), 1.1, shade(MURK, 0.8), seg=12, squash=(1.0, 1, 0.8), wobble=0.1, seed=5)

    # left side: downpipe and a little vent
    mb.tube_path([(X0 - 0.35, 7.9, 4.8), (X0 - 0.35, 0.4, 4.8), (X0 - 0.9, 0.25, 4.8)], 0.16, PIPE, seg=8)

    # ---- oily puddles
    mb.blob((-10.6, 0.02, Z1 + 1.55), 1.05, OIL, seed=1, squash=(1.15, 1, 0.85))
    mb.blob((-10.25, 0.03, Z1 + 1.45), 0.45, OIL_SHEEN, seed=4, squash=(1.2, 1, 0.7))
    mb.blob((7.9, 0.02, Z1 + 2.6), 0.9, OIL, seed=6, squash=(1.3, 1, 0.8))
    mb.blob((8.1, 0.03, Z1 + 2.5), 0.35, OIL_SHEEN, seed=2)

    # ---- weeds
    for (x, z, h) in ((-11.6, 6.2, 0.8), (-11.4, -6.6, 0.7), (11.6, -6.3, 0.9), (-7.2, 7.6, 0.55), (-2.0, 7.5, 0.5),
                      (7.0, 7.6, 0.65), (11.7, 5.6, 0.6), (-11.7, 0.5, 0.75), (11.8, -0.6, 0.5), (6.9, -7.6, 0.6),
                      (-4.0, -7.6, 0.7), (X1 + 3.2, ch_z + 1.5, 0.6), (X1 + 6.2, ch_z - 1.5, 0.7), (-9.0, 8.2, 0.45)):
        weed(mb, x, z, h)

    # ---- barrels and crates
    barrel(mb, -8.6, 9.3, BARREL_A)
    barrel(mb, -7.5, 9.8, BARREL_B)
    barrel(mb, -8.1, 10.6, BARREL_C)
    barrel(mb, 9.6, 9.4, BARREL_B, tipped=True, ry=0.5)
    crate(mb, 10.2, 0.0, -8.9, 1.3, ry=0.2)
    crate(mb, 10.0, 1.3, -8.8, 1.0, ry=-0.15)
    crate(mb, 8.7, 0.0, -9.3, 1.1, ry=0.45)
    crate(mb, -11.9, 0.0, -2.6, 1.2, ry=0.1)
    barrel(mb, X1 + 1.6, -8.6, BARREL_A, tipped=True, ry=1.2)

    # ---- crooked sign with a blank panel (no text), left of the door
    px, pz = -1.6, 9.6
    mb.cyl((px - 1.3, 0, pz), (px - 1.42, 3.3, pz + 0.1), 0.11, 0.09, WOOD_DARK, seg=6)
    mb.cyl((px + 1.3, 0, pz), (px + 1.2, 3.1, pz - 0.05), 0.11, 0.09, WOOD_DARK, seg=6)
    tilt = 0.09
    mb.box(px - 0.1, 2.55, pz, 3.3, 1.5, 0.14, SIGN, rot=(0, 0, tilt))
    # panel frame and a painted gear emblem (no lettering)
    for (dx, dy, sx, sy) in ((0, 0.66, 3.1, 0.1), (0, -0.66, 3.1, 0.1), (-1.52, 0, 0.1, 1.4), (1.52, 0, 0.1, 1.4)):
        cxx = px - 0.1 + dx * math.cos(tilt) - dy * math.sin(tilt)
        cyy = 2.55 + dx * math.sin(tilt) + dy * math.cos(tilt)
        mb.box(cxx, cyy, pz + 0.08, sx, sy, 0.03, WOOD_DARK, rot=(0, 0, tilt))
    gx, gy = px - 0.1, 2.55
    mb.cyl((gx, gy, pz + 0.07), (gx, gy, pz + 0.11), 0.42, 0.42, DOOR, seg=12)
    for i in range(8):
        a = TAU * i / 8 + tilt
        mb.box(gx + math.cos(a) * 0.46, gy + math.sin(a) * 0.46, pz + 0.09, 0.2, 0.2, 0.04, DOOR, rot=(0, 0, a))
    mb.cyl((gx, gy, pz + 0.11), (gx, gy, pz + 0.13), 0.16, 0.16, SIGN, seg=10)
    # little bolts holding the panel
    for sx in (-1.35, 1.35):
        mb.cyl((px + sx, 2.55 + sx * tilt, pz + 0.07), (px + sx, 2.55 + sx * tilt, pz + 0.12), 0.05, 0.05, INK, seg=6)

    # ---- chain-link fence section on the left front yard
    fence_z = 10.4
    fa, fb = -13.6, -4.6
    fh = 2.2
    posts = [fa, (fa + fb) / 2, fb]
    for p in posts:
        mb.cyl((p, 0, fence_z), (p, fh + 0.15, fence_z), 0.09, 0.09, shade(IRON_DARK, 0.8), seg=6)
        mb.ball((p, fh + 0.18, fence_z), 0.11, shade(IRON_DARK, 0.9), seg=6, rings=3)
    mb.cyl((fa, fh, fence_z), (fb, fh - 0.08, fence_z), 0.05, 0.05, shade(IRON_DARK, 0.9), seg=5)   # sagging top rail
    # diagonal mesh wires
    span = fb - fa
    step = 0.55
    mesh_col = 0x9AA3A0
    n = int((span + fh) / step) + 1
    for i in range(-int(fh / step) - 1, n):
        for direction in (1, -1):
            # line: x = fa + i*step + direction * y
            pts = []
            for k in range(2):
                pass
            # clip the line to the rectangle [fa, fb] x [0.05, fh-0.05]
            y_lo, y_hi = 0.08, fh - 0.12
            xs = fa + i * step
            # param by y: x(y) = xs + direction * y
            cand = []
            for y in (y_lo, y_hi):
                x = xs + direction * y
                if fa - 1e-6 <= x <= fb + 1e-6:
                    cand.append((x, y))
            for x in (fa, fb):
                y = (x - xs) * direction
                if y_lo - 1e-6 <= y <= y_hi + 1e-6:
                    cand.append((x, y))
            uniq = []
            for c in cand:
                if not any(abs(c[0] - u[0]) < 1e-4 and abs(c[1] - u[1]) < 1e-4 for u in uniq):
                    uniq.append(c)
            if len(uniq) >= 2:
                (x0, y0), (x1, y1) = uniq[0], uniq[1]
                mb.cyl((x0, y0, fence_z), (x1, y1, fence_z), 0.018, 0.018, mesh_col, seg=3, cap=False, smooth=False)
    weed(mb, fa + 0.4, fence_z + 0.3, 0.6)
    weed(mb, fb - 1.2, fence_z - 0.35, 0.5)

    # ---- warning lights above the door: three shape-coded lamps (triangle, circle, diamond) with dark outlines
    ly = DOOR_H + 1.25
    for i, (shape, col) in enumerate((("triangle", LAMP_WARM), ("circle", LAMP_COOL), ("diamond", LAMP_WARM))):
        lx = DOOR_CX + (i - 1) * 1.25
        mb.box(lx, ly, Z1 + 0.1, 0.95, 0.95, 0.18, INK)
        mb.box(lx, ly, Z1 + 0.2, 0.8, 0.8, 0.06, shade(FRAME, 0.8))
        g_out = glyph(shape, 0.36)
        mb.prism(g_out, Z1 + 0.22, Z1 + 0.3, INK, offset=(lx, ly, 0))
        g_in = scale_poly(g_out, 0.74)
        mb.prism(g_in, Z1 + 0.3, Z1 + 0.36, col, side=shade(col, 0.8), offset=(lx, ly, 0))
    # lamp hood
    mb.box(DOOR_CX, ly + 0.62, Z1 + 0.3, 4.3, 0.12, 0.6, IRON_DARK, rot=(0.25, 0, 0))

    return mb.to_object(mat, parent=root)


def build_door(mat, root):
    hinge = (DOOR_HINGE_X, 0.4, DOOR_FRONT_Z)
    door = empty("lock_door", hinge, root)
    mb = MB("lock_door_mesh")
    zf = DOOR_FRONT_Z
    cx = DOOR_CX
    # slab
    mb.box(cx, 0.4 + DOOR_H / 2, zf + 0.1, DOOR_W, DOOR_H, 0.22, DOOR)
    # planks
    n = 7
    for i in range(1, n):
        x = DOOR_HINGE_X + DOOR_W * i / n
        mb.box(x, 0.4 + DOOR_H / 2, zf + 0.215, 0.05, DOOR_H - 0.1, 0.02, DOOR_DARK)
    # border frame and diagonal brace
    for (x, y, sx, sy) in ((cx, 0.4 + DOOR_H - 0.22, DOOR_W - 0.2, 0.26), (cx, 0.62, DOOR_W - 0.2, 0.26),
                           (DOOR_HINGE_X + 0.22, 0.4 + DOOR_H / 2, 0.26, DOOR_H - 0.2), (DOOR_HINGE_X + DOOR_W - 0.22, 0.4 + DOOR_H / 2, 0.26, DOOR_H - 0.2)):
        mb.box(x, y, zf + 0.24, sx, sy, 0.06, DOOR_DARK)
    mb.box(cx, 0.4 + DOOR_H / 2, zf + 0.235, 0.24, math.hypot(DOOR_W - 0.6, DOOR_H - 0.9), 0.05, DOOR_DARK,
           rot=(0, 0, math.atan2(DOOR_W - 0.6, DOOR_H - 0.9)))
    # rivets
    for i in range(n + 1):
        x = DOOR_HINGE_X + 0.22 + (DOOR_W - 0.44) * i / n
        for y in (0.62, 0.4 + DOOR_H - 0.22):
            mb.cyl((x, y, zf + 0.27), (x, y, zf + 0.31), 0.06, 0.05, BRASS_DARK, seg=6)
    # hinges (straps) on the left edge
    for y in (1.3, 0.4 + DOOR_H - 1.0):
        mb.box(DOOR_HINGE_X + 0.55, y, zf + 0.25, 1.1, 0.26, 0.07, INK)
        mb.cyl((DOOR_HINGE_X, y - 0.22, zf + 0.02), (DOOR_HINGE_X, y + 0.22, zf + 0.02), 0.13, 0.13, INK, seg=8)
    # little round window high on the door with a friendly cross
    wy = 0.4 + DOOR_H - 0.95
    mb.cyl((cx - 1.6, wy, zf + 0.2), (cx - 1.6, wy, zf + 0.25), 0.42, 0.42, INK, seg=14)
    mb.cyl((cx - 1.6, wy, zf + 0.25), (cx - 1.6, wy, zf + 0.27), 0.33, 0.33, GLASS_LIT, seg=14)
    door_obj = mb.to_object(mat, parent=door, origin=hinge, location=hinge)
    door_obj.name = "lock_door_mesh"

    # ---- lock panel: chunky brass housing on the right half of the door
    panel = empty("lock_panel", (cx + 0.55, 2.75, zf + 0.22), door)
    pm = MB("lock_panel_mesh")
    pcx, pcy = cx + 0.55, 2.75
    pz = zf + 0.22
    pw, ph = 4.3, 1.75
    pm.box(pcx, pcy, pz + 0.1, pw + 0.2, ph + 0.2, 0.2, INK)            # dark outline
    pm.box(pcx, pcy, pz + 0.2, pw, ph, 0.22, BRASS, top=shade(BRASS, 1.1))
    pm.box(pcx, pcy, pz + 0.315, pw - 0.3, ph - 0.3, 0.02, shade(BRASS, 0.86))
    for sx in (-1, 1):
        for sy in (-1, 1):
            pm.cyl((pcx + sx * (pw / 2 - 0.16), pcy + sy * (ph / 2 - 0.16), pz + 0.31), (pcx + sx * (pw / 2 - 0.16), pcy + sy * (ph / 2 - 0.16), pz + 0.36), 0.07, 0.06, BRASS_DARK, seg=6)
    # a small pointer arrow (triangle, pointing down) above the row marks the reading line? put a notch under each slot instead
    pm.to_object(mat, parent=panel, origin=(pcx, pcy, pz), location=(pcx, pcy, pz))

    # ---- six slots
    slot_w = 0.62
    gap = (pw - 0.5 - 6 * slot_w) / 5
    first = pcx - (pw - 0.5) / 2 + slot_w / 2
    wheels = []
    for i, shape in enumerate(SHAPES):
        sx = first + i * (slot_w + gap)
        slot_o = (sx, pcy, pz + 0.32)
        slot = empty(f"lock_slot_{i}", slot_o, panel)
        sm = MB(f"lock_slot_{i}_mesh")
        # slot window: dark recess with cream rim
        sm.box(sx, pcy - 0.05, pz + 0.33, slot_w, 1.25, 0.04, CREAM)
        sm.box(sx, pcy - 0.05, pz + 0.345, slot_w - 0.1, 1.15, 0.03, 0x3A3330)
        # shape glyph above the wheel: outlined emboss
        gy = pcy + 0.56
        gz = pz + 0.31
        outer = glyph(shape, 0.2)
        inner = scale_poly(outer, 0.62)
        sm.prism(outer, gz, gz + 0.05, INK, offset=(sx, gy, 0))
        outline_band(sm, scale_poly(outer, 0.86), inner, gz + 0.05, gz + 0.075, CREAM, sx, gy)
        sm.prism(inner, gz + 0.05, gz + 0.07, DOOR, offset=(sx, gy, 0))
        # small notch marker under the wheel (a triangle pointer) showing the reading position
        sm.prism([(-0.09, 0.0), (0.09, 0.0), (0.0, 0.12)], pz + 0.33, pz + 0.37, INK, offset=(sx, pcy - 0.72, 0))
        sm.to_object(mat, parent=slot, origin=slot_o, location=slot_o)

        # tumbler wheel: axis along X, pivot at its centre
        wc = (sx, pcy - 0.08, pz + 0.36)
        wm = MB(f"lock_wheel_{i}")
        r = 0.27
        half = (slot_w - 0.16) / 2
        wm.cyl((wc[0] - half, wc[1], wc[2]), (wc[0] + half, wc[1], wc[2]), r, r, CREAM, seg=14)
        # end caps darker
        wm.cyl((wc[0] - half - 0.005, wc[1], wc[2]), (wc[0] - half + 0.02, wc[1], wc[2]), r * 1.0, r * 1.0, shade(CREAM, 0.8), seg=14)
        # ten positions around the wheel: alternating raised pips, with one double-pip "start" marker; no numerals
        for k in range(10):
            a = TAU * k / 10
            # point on the rim; wheel axis X, so rim circle in YZ plane
            yy = wc[1] + math.cos(a) * r
            zz = wc[2] + math.sin(a) * r
            if k == 0:
                for dx in (-0.07, 0.07):
                    wm.box(wc[0] + dx, yy, zz, 0.06, 0.07, 0.07, INK, rot=(a, 0, 0))
            elif k % 2 == 0:
                wm.box(wc[0], yy, zz, 0.2, 0.05, 0.05, BRASS_DARK, rot=(a, 0, 0))
            else:
                wm.box(wc[0], yy, zz, 0.1, 0.045, 0.045, shade(INK, 1.6), rot=(a, 0, 0))
        wm.to_object(mat, parent=slot, origin=wc, location=wc)
        wheels.append(wc)

    # ---- big friendly handle: a chunky ring pull on the right edge of the door
    hx = DOOR_HINGE_X + DOOR_W - 0.62
    hy = 1.15
    hm = MB("lock_handle")
    hz = zf + 0.24
    hm.cyl((hx, hy + 0.55, hz), (hx, hy + 0.55, hz + 0.1), 0.2, 0.2, BRASS_DARK, seg=10)
    hm.cyl((hx, hy + 0.55, hz + 0.1), (hx, hy + 0.55, hz + 0.3), 0.08, 0.08, BRASS, seg=8)
    R = 0.42
    segs = 14
    for i in range(segs):
        a0 = TAU * i / segs
        a1 = TAU * (i + 1) / segs
        cyy = hy + 0.55 - R
        p0 = (hx + math.cos(a0) * R, cyy + math.sin(a0) * R, hz + 0.3)
        p1 = (hx + math.cos(a1) * R, cyy + math.sin(a1) * R, hz + 0.3)
        hm.cyl(p0, p1, 0.085, 0.085, BRASS, seg=6)
    hm.to_object(mat, parent=door, origin=(hx, hy, hz), location=(hx, hy, hz))
    return door


def build_fan(mat, root):
    # big cog on the left part of the front wall, slowly turning; axis along Z
    fc = (0.9, 6.35, Z1 + 0.2)
    # (placed on the iron band; windows at y 6.3 x -6.3 -> overlap?)
    fan = empty("factory_fan", fc, root)
    mb = MB("factory_fan_mesh")
    R = 1.05
    mb.cyl((fc[0], fc[1], fc[2]), (fc[0], fc[1], fc[2] + 0.22), R, R, RUST, seg=16)
    teeth = 10
    for i in range(teeth):
        a = TAU * i / teeth
        mb.box(fc[0] + math.cos(a) * (R + 0.12), fc[1] + math.sin(a) * (R + 0.12), fc[2] + 0.11, 0.42, 0.36, 0.22, RUST_DARK, rot=(0, 0, a))
    mb.cyl((fc[0], fc[1], fc[2] + 0.22), (fc[0], fc[1], fc[2] + 0.3), 0.62, 0.62, shade(RUST, 1.15), seg=14)
    # spokes / holes: four dark round holes
    for i in range(4):
        a = TAU * i / 4 + math.pi / 4
        mb.cyl((fc[0] + math.cos(a) * 0.78, fc[1] + math.sin(a) * 0.78, fc[2] + 0.215), (fc[0] + math.cos(a) * 0.78, fc[1] + math.sin(a) * 0.78, fc[2] + 0.235), 0.16, 0.16, 0x3A2A24, seg=8)
    mb.cyl((fc[0], fc[1], fc[2] + 0.3), (fc[0], fc[1], fc[2] + 0.42), 0.22, 0.18, BRASS_DARK, seg=8)
    mb.to_object(mat, parent=fan, origin=fc, location=fc)
    # wall bracket behind the cog
    bm = MB("factory_fan_bracket")
    bm.cyl((fc[0], fc[1], Z1), (fc[0], fc[1], fc[2] + 0.02), 0.3, 0.3, PIPE_BAND, seg=8)
    bm.to_object(mat, parent=root)
    return fan


def build_smoke(mat, root):
    top = (-6.0, 19.0, -4.0)
    sm = empty("factory_smoke", top, root)
    mb = MB("factory_smoke_puffs")
    puffs = [(0.0, 0.7, 0.0, 0.8), (0.35, 2.2, -0.15, 1.1), (0.9, 3.9, -0.35, 1.4), (1.6, 5.7, -0.6, 1.7), (2.4, 7.5, -0.85, 1.95)]
    for i, (dx, dy, dz, r) in enumerate(puffs):
        c = (top[0] + dx, top[1] + dy, top[2] + dz)
        mb.ball(c, r, SMOKE if i % 2 == 0 else shade(SMOKE, 0.94), seg=8, rings=5, scale=(1.0, 0.82, 1.0))
        mb.ball((c[0] + r * 0.55, c[1] - r * 0.15, c[2] + r * 0.25), r * 0.62, shade(SMOKE, 0.97), seg=7, rings=4)
    mb.to_object(mat, parent=sm, origin=top, location=top)
    # second, smaller trail on the short chimney
    top2 = (-1.5, 15.2, -4.5)
    sm2 = empty("factory_smoke_small", top2, root)
    mb2 = MB("factory_smoke_small_puffs")
    for i, (dx, dy, dz, r) in enumerate([(0.0, 0.55, 0.0, 0.6), (0.3, 1.8, -0.1, 0.85), (0.75, 3.1, -0.3, 1.1)]):
        mb2.ball((top2[0] + dx, top2[1] + dy, top2[2] + dz), r, SMOKE, seg=8, rings=5, scale=(1.0, 0.82, 1.0))
    mb2.to_object(mat, parent=sm2, origin=top2, location=top2)


def build_drips(mat, root):
    # oil drips under the front downpipe spout
    dm = empty("factory_oil_drips", (-10.6, 0.95, Z1 + 0.42 + 0.62), root)
    mb = MB("factory_oil_drips_mesh")
    x, z = -10.6, Z1 + 0.42 + 0.66
    mb.cyl((x, 0.86, z), (x, 0.62, z), 0.05, 0.07, OIL, seg=6)
    mb.ball((x, 0.56, z), 0.11, OIL, seg=6, rings=4, scale=(1, 1.3, 1))
    mb.ball((x, 0.2, z), 0.07, OIL, seg=6, rings=4, scale=(1, 1.3, 1))
    mb.to_object(mat, parent=dm, origin=(-10.6, 0.95, Z1 + 0.42 + 0.62), location=(-10.6, 0.95, Z1 + 0.42 + 0.62))
    # murky drips from the outflow mouth
    om = empty("factory_outflow_drips", (X1 + 2.66, 1.0, 2.6), root)
    mb2 = MB("factory_outflow_drips_mesh")
    x = X1 + 2.75
    mb2.cyl((x, 1.02, 2.6), (x, 0.2, 2.6), 0.2, 0.3, MURK, seg=8)
    mb2.ball((x + 0.05, 0.12, 2.6), 0.16, shade(MURK, 1.15), seg=6, rings=4)
    mb2.to_object(mat, parent=om, origin=(X1 + 2.66, 1.0, 2.6), location=(X1 + 2.66, 1.0, 2.6))


def make_material(name, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    vc = m.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    m.node_tree.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def sanitize_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, _length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2
    jlen, jtype = struct.unpack_from("<II", data, 12)
    assert jtype == 0x4E4F534A
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
    gltf["asset"] = {"version": "2.0", "generator": "Octoventure"}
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
    with open(path, "wb") as f:
        f.write(out)
    return gltf


def render_previews(folder):
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 950
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.62, 0.55, 0.50, 1)
    bg.inputs[1].default_value = 0.9
    # ground
    bpy.ops.mesh.primitive_plane_add(size=160, location=(0, 0, -0.01))
    g = bpy.context.active_object
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.36, 0.28, 0.22, 1)
    g.data.materials.append(gm)
    sun = bpy.data.lights.new("sun", 'SUN')
    sun.energy = 3.2
    sun.angle = 0.2
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(48), math.radians(10), math.radians(-35))
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 40
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(frm, to):
        cam.location = frm
        d = Vector(to) - Vector(frm)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

    shots = {
        # Blender coords: (x, -z, y). Front is +Z three = -Y blender.
        "front_three_quarter": ((29, -43, 18), (-0.5, -1.0, 11.2)),
        "door_closeup": ((3.6, -18.5, 3.2), (3.1, -7.2, 2.9)),
        "river_side": ((40, -15, 11), (4.5, 0.0, 8.5)),
    }
    for name, (frm, to) in shots.items():
        look(frm, to)
        cam_data.lens = 48 if name == "door_closeup" else 38
        scene.render.filepath = os.path.join(folder, f"factory_{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/factory_exterior.glb")
    ap.add_argument("--previews", default=None)
    args = ap.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = make_material("FactoryToon")
    root = empty("factory_exterior", (0, 0, 0))
    build_body(mat, root)
    build_door(mat, root)
    build_fan(mat, root)
    build_smoke(mat, root)
    build_drips(mat, root)

    out = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_vertex_color="MATERIAL", export_all_vertex_colors=True, export_materials="EXPORT", export_extras=False,
    )
    gltf = sanitize_glb(out)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"EXPORTED {args.out}: {os.path.getsize(out)} bytes, {tris} triangles")
    print("NODES", [n.get("name") for n in gltf.get("nodes", [])])
    if args.previews:
        render_previews(args.previews)


if __name__ == "__main__":
    main()
