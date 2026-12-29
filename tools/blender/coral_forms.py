"""Procedural coral shapes for the Octoventure Blender packs.

Coordinates are Blender coordinates (+Z up). Each helper adds faces to a bmesh and
takes material indices (decor pack) so the loader can bake flat colours per face.
Shapes follow real reef growth forms: branching staghorn (space-colonisation style
growth with pale axial tips), tiered table coral, meandering brain coral, boulder
bommies, foliose plates, finger coral, leather coral, gorgonian sea fans and anemones.
"""
import math
import random

import bmesh
from mathutils import Vector

TAU = math.tau


def _frame(d, hint=Vector((0, 0, 1))):
    d = Vector(d).normalized()
    side = d.cross(hint)
    if side.length < 1e-4:
        side = d.cross(Vector((1, 0, 0)))
    side.normalize()
    up = side.cross(d).normalized()
    return side, up


def tube(bm, pts, radii, seg, mats, cap_start=False, cap_end=True, smooth=True, flat=None):
    """Sweep a tube. mats: one material or a list per segment. flat=(axis, squash) squashes the section."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    rings = []
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - p
        elif i == n - 1:
            t = p - pts[i - 1]
        else:
            t = pts[i + 1] - pts[i - 1]
        side, up = _frame(t)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            q = p + side * (math.cos(a) * r) + up * (math.sin(a) * r)
            if flat:
                ax, sq = flat
                q = q - ax * ((q - p).dot(ax)) * (1 - sq) + ax * 0
            ring.append(bm.verts.new(q))
        rings.append(ring)
    for i in range(n - 1):
        m = mats[i] if isinstance(mats, (list, tuple)) else mats
        a, b = rings[i], rings[i + 1]
        for j in range(seg):
            k = (j + 1) % seg
            try:
                f = bm.faces.new((a[j], a[k], b[k], b[j]))
            except ValueError:
                continue
            f.material_index = m
            f.smooth = smooth
    if cap_start:
        m = mats[0] if isinstance(mats, (list, tuple)) else mats
        try:
            f = bm.faces.new(rings[0][::-1])
            f.material_index = m
        except ValueError:
            pass
    if cap_end and (radii[-1] if isinstance(radii, (list, tuple)) else radii) > 1e-4:
        m = mats[-1] if isinstance(mats, (list, tuple)) else mats
        try:
            f = bm.faces.new(rings[-1])
            f.material_index = m
        except ValueError:
            pass
    return rings


def branch_tree(bm, rng, roots, mat_body, mat_tip, seg=4, depth=2, spread=0.62, up_bias=0.55,
                child_scale=0.62, tip_frac=0.28, steps=2, children=(2, 3), radial=0, mat_radial=None,
                flat=None, curl=0.0):
    """Grow a branching colony.
    roots: list of (start, direction, length, radius).
    Each branch curves gently upward, then splits into 2-3 daughter branches that spread
    apart and turn up (staghorn / finger habit). Terminal segments take the pale tip colour.
    radial: number of short radial branchlets per segment (staghorn corallites)."""
    tips = []

    def grow(p0, d, L, r, level, phase):
        d = Vector(d).normalized()
        pts = [Vector(p0)]
        dirs = [d]
        cur = Vector(p0)
        cd = d.copy()
        for s in range(steps):
            cd = (cd + Vector((0, 0, up_bias * 0.35)) + Vector((rng.uniform(-curl, curl), rng.uniform(-curl, curl), 0))).normalized()
            cur = cur + cd * (L / steps)
            pts.append(cur.copy())
            dirs.append(cd.copy())
        r_end = r * (0.62 if level > 0 else 0.45)
        radii = [r + (r_end - r) * (i / steps) for i in range(steps + 1)]
        terminal = level == 0
        mats = []
        for i in range(steps):
            mats.append(mat_tip if terminal and (i + 1) / steps > 1 - tip_frac - 1e-6 else mat_body)
        if terminal:
            radii[-1] = r_end * 0.55
        tube(bm, pts, radii, seg, mats, cap_start=False, cap_end=True, flat=flat)
        if radial and not terminal:
            for i in range(steps):
                mid = (pts[i] + pts[i + 1]) * 0.5
                side, up = _frame(dirs[i + 1])
                for k in range(radial):
                    a = TAU * k / radial + phase + i * 0.9
                    rd = (side * math.cos(a) + up * math.sin(a) + dirs[i + 1] * 0.55).normalized()
                    rl = r * rng.uniform(1.1, 1.7)
                    tube(bm, [mid, mid + rd * rl], [r * 0.42, r * 0.2], 3, mat_radial if mat_radial is not None else mat_body,
                         cap_end=True)
        if terminal:
            tips.append(pts[-1])
            return
        nch = rng.randint(*children)
        side, up = _frame(dirs[-1])
        base_a = rng.uniform(0, TAU)
        for c in range(nch):
            a = base_a + TAU * c / nch + rng.uniform(-0.3, 0.3)
            out = side * math.cos(a) + up * math.sin(a)
            nd = (dirs[-1] * 1.0 + out * spread + Vector((0, 0, up_bias * 0.5))).normalized()
            grow(pts[-1] - dirs[-1] * r_end * 0.3, nd, L * child_scale * rng.uniform(0.85, 1.12),
                 r_end * rng.uniform(0.82, 0.95), level - 1, phase + c)

    for k, (p0, d, L, r) in enumerate(roots):
        grow(p0, d, L, r, depth, k * 1.3)
    return tips


def dome(bm, center, radii, seg, rings, mat_fn, displace=None, bottom=True, smooth=True, zmin=None):
    """UV dome / ball. displace(psi, a, i, j) -> radial offset factor (multiplier - 1)."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rows = []
    for i in range(rings + 1):
        psi = (i / rings) * (math.pi if bottom else math.pi / 2)
        row = []
        for j in range(seg):
            a = TAU * j / seg
            f = 1.0 + (displace(psi, a, i, j) if displace else 0.0)
            x = cx + math.sin(psi) * math.cos(a) * rx * f
            y = cy + math.sin(psi) * math.sin(a) * ry * f
            z = cz + math.cos(psi) * rz * f
            if zmin is not None:
                z = max(z, zmin)
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    # collapse poles
    top = bm.verts.new((cx, cy, cz + rz))
    bot = bm.verts.new((cx, cy, cz - rz)) if bottom else None
    for i in range(rings):
        for j in range(seg):
            k = (j + 1) % seg
            if i == 0:
                vs = (top, rows[1][j], rows[1][k])
            elif i == rings - 1 and bottom:
                vs = (rows[i][j], rows[i][k], bot)
            else:
                vs = (rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j])
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            f.material_index = mat_fn(i, j)
            f.smooth = smooth
    return rows
