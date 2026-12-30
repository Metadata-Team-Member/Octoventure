"""Cluster reef: one dense, mounded rocky bommie packed with mixed coral.

Exports src/assets/models/coral_cluster.glb: a single mesh object "CoralCluster",
one material, vertex colours (COLOR_0), origin at the ground contact point,
footprint centred. Meant to be instanced and rotated around the outskirts of
Coralhaven, so it is built asymmetric with no plain back: tall branching coral
rises at several uneven spots around the mound, mid-height clumps sit on the
tiers, and low bushy coral, sponges, mushroom discs and coralline crusts crowd
the foot and the rubble skirt. Shelves and overhangs leave fish-sized gaps.

Built from the existing Coralhaven decor coral (staghorn, table, brain, sea fan,
anemone) and the five new species in tools/blender/reef_species.py, plus extra
branching, bushy and shelf forms in the same style.

Usage (from the repository root):
  blender --background --python tools/blender/coral_cluster.py -- \
    --out src/assets/models/coral_cluster.glb --preview-dir /path/to/previews
"""
import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402
import reef_species as RS  # noqa: E402
import coral_forms as CF  # noqa: E402

TAU = math.tau
R = RS
MB = RS.MB


def lin_to_srgb(c):
    return c * 12.92 if c <= 0.0031308 else 1.055 * (c ** (1 / 2.4)) - 0.055


class Cluster:
    """Collects transformed copies of source meshes, with per-corner sRGB colours."""

    def __init__(self):
        self.bm = bmesh.new()
        self.corner_col = {}

    def add(self, src_bm, colours, matrix, tint=None, tint_amt=0.0):
        """src_bm: bmesh of the source. colours: dict (face index, loop index) -> srgb, or None.
        tint multiplies toward a colour."""
        vmap = {}
        for v in src_bm.verts:
            vmap[v] = self.bm.verts.new(matrix @ v.co)
        for f in src_bm.faces:
            try:
                nf = self.bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            nf.smooth = f.smooth
            cols = []
            for li, loop in enumerate(f.loops):
                c = colours.get((f.index, li)) if colours else None
                if c is None:
                    c = (0.8, 0.7, 0.6)
                if tint is not None and tint_amt > 0:
                    c = R.mix(c, tint, tint_amt)
                cols.append(c)
            self.corner_col[nf] = cols


def decimate_object(obj, ratio):
    """Collapse a source mesh before it is copied into the cluster. Keeps colours."""
    if ratio >= 0.999:
        return
    m = obj.modifiers.new("dec", "DECIMATE")
    m.ratio = ratio
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier="dec")
    obj.select_set(False)


def decimate_bm(bm, colours, ratio, name="tmp"):
    """Decimate a generated bmesh, returning (bmesh, corner colours)."""
    if ratio >= 0.999:
        return bm, colours
    me = bpy.data.meshes.new(name)
    # store corner colours on the mesh before decimation so they interpolate
    bm.faces.ensure_lookup_table()
    bm.to_mesh(me)
    attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    for f in bm.faces:
        for li, loop in enumerate(f.loops):
            c = colours.get((f.index, li), (0.8, 0.7, 0.6))
            attr.data[loop.index].color = (R.s2l(c[0]), R.s2l(c[1]), R.s2l(c[2]), 1.0)
    me.color_attributes.active_color = attr
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    decimate_object(obj, ratio)
    out_bm, out_cols = source_from_object(obj)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me)
    return out_bm, out_cols


def source_from_object(obj):
    """Return (bmesh, colours dict) from a mesh object, reading Col or material colour."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    colours = {}
    attr = obj.data.color_attributes.get("Col") or obj.data.color_attributes.get("Color")
    mats = obj.data.materials
    if attr is not None and attr.domain == "POINT":
        for f in bm.faces:
            cols = []
            for loop in f.loops:
                c = attr.data[loop.vert.index].color
                cols.append(tuple(lin_to_srgb(c[k]) for k in range(3)))
            colours[(f.index, 0)] = None
            for li in range(len(f.loops)):
                colours[(f.index, li)] = cols[li]
    elif attr is not None:
        li_all = 0
        for f in bm.faces:
            for li, loop in enumerate(f.loops):
                c = attr.data[loop.index].color
                colours[(f.index, li)] = tuple(lin_to_srgb(c[k]) for k in range(3))
    else:
        for f in bm.faces:
            m = mats[f.material_index] if f.material_index < len(mats) else None
            rgb = (0.8, 0.75, 0.65)
            if m and m.use_nodes:
                bsdf = m.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    bc = bsdf.inputs["Base Color"].default_value
                    rgb = tuple(lin_to_srgb(bc[k]) for k in range(3))
            for li in range(len(f.loops)):
                colours[(f.index, li)] = rgb
    return bm, colours


def bake_mb(mb, colour_fn):
    """Turn an MB into (bmesh, colours) without creating an object."""
    bm = mb.bm
    ids = [v[mb.lay] for v in bm.verts]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    idx = {v: i for i, v in enumerate(bm.verts)}
    colours = {}
    for f in bm.faces:
        for li, loop in enumerate(f.loops):
            vi = idx[loop.vert]
            tid = ids[vi]
            tag = mb.taglist[tid] if tid < len(mb.taglist) else None
            colours[(f.index, li)] = colour_fn(tag, loop.vert.co.copy(), "")
    return bm, colours


# ----------------------------------------------------------------------------- rock bommie
def mound(mb, rng, cx, cy, rx, ry, h, base_z, mat, mat_dk, seg=28, rings=7, rough=0.18, seed=1,
          lobes=3, shelf=0.0, top_flat=0.55):
    """Irregular rocky mound / shelf. Returns nothing. Surface height can be queried with mound_z."""
    rows = []
    for i in range(rings + 1):
        t = i / rings  # 0 top centre .. 1 base
        row = []
        for j in range(seg):
            a = TAU * j / seg
            prof = math.sin(t * math.pi * 0.5)
            rr = prof ** 0.75
            n = R.noise3(math.cos(a) * 1.6 + 5, math.sin(a) * 1.6, t * 2.2, seed)
            lob = 1 + 0.10 * math.sin(a * lobes + seed) + 0.06 * math.sin(a * (lobes + 2) - seed * 0.7)
            f = (1 + rough * (n - 0.5) * 2) * lob
            # shelf: bulge outward near the lower part, undercut below
            if shelf:
                f *= 1 + shelf * math.sin(min(1.0, t) * math.pi) ** 2
            x = cx + math.cos(a) * rx * rr * f
            y = cy + math.sin(a) * ry * rr * f
            z = base_z + h * (math.cos(t * math.pi * 0.5) ** top_flat)
            if i == rings:
                z = base_z - 0.05
            row.append(mb.v((x, y, z), ("rock", t)))
        rows.append(row)
    top = mb.v((cx, cy, base_z + h * 1.01), ("rock", 0.0))
    mb.fan(top, rows[1], mat)
    for i in range(1, rings):
        mb.grid([rows[i], rows[i + 1]], mat if i < rings - 2 else mat_dk, close_u=True)
    c = mb.v((cx, cy, base_z - 0.05), ("rock", 1.0))
    mb.fan(c, rows[rings], mat_dk, flip=True, smooth=False)


def colour_rock(tag, p, mn):
    t = tag[1] if tag else 0.5
    c = R.ramp([(0.0, R.hexrgb(0x8a7a6a)), (0.5, R.hexrgb(0x6a5c50)), (1.0, R.hexrgb(0x3e3630))], t)
    n = R.fbm(p, 3.0, 3, 3)
    c = R.mul(c, 0.86 + 0.28 * n)
    # subtle pink coralline staining on the rock
    m = R.noise3(p.x * 1.3, p.y * 1.3, p.z * 1.3, 21)
    if m > 0.62:
        c = R.mix(c, R.hexrgb(0xa85a7a), 0.35 * R.smoothstep(0.62, 0.8, m))
    return c


# ----------------------------------------------------------------------------- extra coral forms
def colour_branch(dark, body, tip, height, fuzz=0.0):
    d, b, t = R.hexrgb(dark), R.hexrgb(body), R.hexrgb(tip)

    def fn(tag, p, mn):
        h = tag[1] if tag else 0.5
        u = max(0.0, min(1.2, h / height))
        c = R.ramp([(0.0, d), (0.45, b), (0.85, R.mix(b, t, 0.45)), (1.05, t)], u)
        if fuzz:
            n = R.noise3(p.x * 30, p.y * 30, p.z * 30, 7)
            c = R.mul(c, 1 - fuzz + 2 * fuzz * n)
        return c
    return fn


def _finger(mb, pts, radii, seg, tag="br"):
    """Tube with a rounded dome tip instead of a flat cut end."""
    before = set(mb.bm.verts)
    pts = [Vector(p) for p in pts]
    radii = list(radii)
    tip_r = radii[-1]
    direction = (pts[-1] - pts[-2]).normalized() if len(pts) > 1 else Vector((0, 0, 1))
    # two dome rings then a tip point
    dome_pts = []
    dome_r = []
    for k, (along, frac) in enumerate(((0.35, 0.86), (0.68, 0.52))):
        dome_pts.append(pts[-1] + direction * tip_r * along)
        dome_r.append(tip_r * frac)
    CF.tube(mb.bm, [tuple(p) for p in pts + dome_pts], radii + dome_r, seg, 0, cap_start=False, cap_end=False)
    # tip point
    tip = pts[-1] + direction * tip_r * 0.95
    # connect last ring to tip by finding ring verts near the dome end
    # tube() does not return rings to caller here, so rebuild a small cap fan from nearby verts
    end = pts[-1] + direction * tip_r * 0.68
    ring = [v for v in mb.bm.verts if v not in before and (v.co - end).length < tip_r * 0.75]
    tip_v = mb.bm.verts.new(tip)
    if len(ring) >= 3:
        # order ring around direction
        side, upv = CF._frame(direction)
        ring.sort(key=lambda v: math.atan2((v.co - end).dot(upv), (v.co - end).dot(side)))
        for j in range(len(ring)):
            a = ring[j]
            b = ring[(j + 1) % len(ring)]
            try:
                f = mb.bm.faces.new((a, b, tip_v))
                f.smooth = True
            except ValueError:
                pass
    for v in mb.bm.verts:
        if v not in before:
            mb.taglist.append((tag, v.co.z))
            v[mb.lay] = len(mb.taglist) - 1


def branching(mats, seed, palette, height=1.6, roots=4, depth=3, spread=0.7, radius=0.06, up=0.7,
              flat=None, children=(2, 3), seg=3, fuzz=0.0, tip_frac=0.3, radial=0, twigs=0):
    """Fleshy branching colony: thick curved fingers that fork, with blunt rounded tips.
    palette = (dark, body, tip)."""
    mb = MB()
    rng = random.Random(seed)

    def curve(p0, d, L, r, steps, end_frac):
        d = Vector(d).normalized()
        pts = [Vector(p0)]
        cur = Vector(p0)
        cd = d.copy()
        for _ in range(steps):
            wobble = Vector((rng.uniform(-0.10, 0.10), rng.uniform(-0.10, 0.10), 0))
            cd = (cd + Vector((0, 0, up * 0.22)) + wobble).normalized()
            cur = cur + cd * (L / steps)
            pts.append(cur.copy())
        radii = []
        for i in range(steps + 1):
            t = i / steps
            radii.append(r * (1.0 - (1.0 - end_frac) * t))
        radii[-1] = max(radii[-1], r * 0.62)
        _finger(mb, [tuple(p) for p in pts], radii, seg)
        return pts, cd, radii[-1]

    def grow(p0, d, L, r, level):
        steps = 3
        pts, cd, r_end = curve(p0, d, L, r, steps, 0.78)
        # a few short, thick side fingers, never thin thorns
        if twigs and level > 0:
            side, upv = CF._frame(cd)
            for i in range(1, len(pts) - 1):
                if rng.random() > 0.65:
                    continue
                a = rng.uniform(0, TAU)
                rd = (side * math.cos(a) + upv * math.sin(a) + cd * 0.45 + Vector((0, 0, 0.35))).normalized()
                rl = max(r * 2.4, L * 0.22)
                end = pts[i] + rd * rl
                _finger(mb, [tuple(pts[i]), tuple(end)], [r * 0.62, r * 0.48], seg)
        if level <= 0:
            return
        nch = rng.randint(*children)
        side, upv = CF._frame(cd)
        base_a = rng.uniform(0, TAU)
        for c in range(nch):
            a = base_a + TAU * c / nch + rng.uniform(-0.3, 0.3)
            out = side * math.cos(a) + upv * math.sin(a)
            nd = (cd * 0.78 + out * spread + Vector((0, 0, up * 0.5))).normalized()
            grow(pts[-1] - cd * r_end * 0.25, nd, L * rng.uniform(0.62, 0.78), max(r_end * 0.86, r * 0.62), level - 1)

    stems = max(5, roots + 2)
    grow((0, 0, 0), (0, 0, 1), height * 0.34, radius * 1.45, min(depth, 2))
    for k in range(stems):
        a = TAU * k / stems + rng.uniform(-0.25, 0.25)
        lean = rng.uniform(0.12, 0.42)
        d = Vector((math.cos(a) * lean, math.sin(a) * lean, 1.0)).normalized()
        start = (math.cos(a) * radius * rng.uniform(0.5, 1.6), math.sin(a) * radius * rng.uniform(0.5, 1.6), height * rng.uniform(0.0, 0.08))
        grow(start, d, height * rng.uniform(0.46, 0.66), radius * rng.uniform(0.85, 1.1), depth - 1)
    return bake_mb(mb, colour_branch(*palette, height * 0.98, fuzz))


def bushy(mats, seed, palette, size=0.5, count=26, length=0.32, radius=0.022, fuzz=0.12):
    """Low bushy clump of short, thick, blunt forked fingers."""
    mb = MB()
    rng = random.Random(seed)
    radius = max(radius, length * 0.22)
    count = max(8, int(count * 0.62))
    for k in range(count):
        a = rng.uniform(0, TAU)
        rr = size * math.sqrt(rng.uniform(0, 1)) * 0.52
        x, y = math.cos(a) * rr, math.sin(a) * rr
        lean = rng.uniform(0.12, 0.7)
        d = Vector((math.cos(a) * lean, math.sin(a) * lean, 1.0)).normalized()
        L = length * rng.uniform(0.7, 1.1)
        r = radius * rng.uniform(0.85, 1.15)
        pts = [Vector((x, y, 0.0))]
        cur = pts[0].copy()
        cd = d.copy()
        for _ in range(2):
            cd = (cd + Vector((0, 0, 0.2))).normalized()
            cur = cur + cd * (L / 2)
            pts.append(cur.copy())
        _finger(mb, [tuple(p) for p in pts], [r, r * 0.95, r * 0.72], 3)
        side, upv = CF._frame(cd)
        for c in range(rng.randint(1, 2)):
            aa = rng.uniform(0, TAU)
            out = side * math.cos(aa) + upv * math.sin(aa)
            fd = (cd * 0.6 + out * 0.75 + Vector((0, 0, 0.3))).normalized()
            fl = L * rng.uniform(0.35, 0.55)
            p1 = pts[-1] + fd * fl
            _finger(mb, [tuple(pts[-1] - cd * r * 0.2), tuple(p1)], [r * 0.72, r * 0.5], 3)
    return bake_mb(mb, colour_branch(*palette, length * 1.15, fuzz))


def lobed_sponge(mats, seed, palette, lobes=7, size=0.5):
    """Yellow lobed sponge: cluster of rounded lobes with small oscule dimples."""
    mb = MB()
    rng = random.Random(seed)
    M = {m.name: i for i, m in enumerate(mats.values())}
    dark, body, tip = [R.hexrgb(h) for h in palette]
    for k in range(lobes):
        a = TAU * k / lobes + rng.uniform(-0.2, 0.2)
        rr = 0.0 if k == 0 else size * rng.uniform(0.45, 0.7)
        x, y = math.cos(a) * rr, math.sin(a) * rr
        r = size * (0.42 if k == 0 else rng.uniform(0.26, 0.36))
        h = r * rng.uniform(0.8, 1.1)
        seg, rings = 10, 5
        rows = []
        for i in range(1, rings + 1):
            psi = i / rings * math.pi * 0.62
            row = []
            for j in range(seg):
                aa = TAU * j / seg
                n = R.noise3(math.cos(aa) * 2 + k, math.sin(aa) * 2, i * 0.7, seed)
                f = 1 + 0.1 * (n - 0.5) * 2
                row.append(mb.v((x + math.cos(aa) * r * math.sin(psi) * f, y + math.sin(aa) * r * math.sin(psi) * f,
                                 h * max(0.0, math.cos(psi)) ** 0.8), ("lobe", math.cos(psi), 0)))
            rows.append(row)
        top = mb.v((x, y, h * 1.0), ("lobe", 1.0, 1))
        mb.fan(top, rows[0], 0)
        for i in range(rings - 1):
            mb.grid([rows[i], rows[i + 1]], 0, close_u=True)
        bc = mb.v((x, y, -0.02), ("lobe", 0.0, 0))
        mb.fan(bc, rows[-1], 0, flip=True, smooth=False)

    def fn(tag, p, mn):
        t = tag[1] if tag else 0.5
        c = R.ramp([(0.0, dark), (0.5, body), (1.0, tip)], t)
        if tag and tag[2]:
            c = R.mix(c, dark, 0.5)
        n = R.noise3(p.x * 25, p.y * 25, p.z * 25, 4)
        return R.mul(c, 0.92 + 0.16 * n)
    return bake_mb(mb, fn)


def shelf_coral(mats, seed, palette, radius=0.7, tiers=2):
    """Thin foliose shelf / plate coral with wavy rim, stacked tiers."""
    mb = MB()
    rng = random.Random(seed)
    dark, body, tip = [R.hexrgb(h) for h in palette]
    seg = 28
    for t_i in range(tiers):
        Rr = radius * (1 - 0.35 * t_i)
        z0 = 0.12 + t_i * 0.22
        ox, oy = rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08)
        phase = rng.uniform(0, TAU)
        top_rows, bot_rows = [], []
        for ri, rr in enumerate((0.0, 0.35, 0.7, 1.0)):
            tr, br = [], []
            for j in range(seg):
                a = TAU * j / seg
                wob = 1 + 0.08 * math.sin(a * 5 + phase) + 0.04 * math.sin(a * 9 - phase)
                x = ox + math.cos(a) * Rr * rr * wob
                y = oy + math.sin(a) * Rr * rr * wob
                z = z0 + 0.10 * rr * rr + 0.02 * math.sin(a * 7 + phase) * rr
                tr.append(mb.v((x, y, z), ("shelf", rr, 0)))
                br.append(mb.v((x, y, z - 0.035), ("shelf", rr, 1)))
            top_rows.append(tr)
            bot_rows.append(br)
        for i in range(3):
            mb.grid([top_rows[i], top_rows[i + 1]], 0, close_u=True)
            mb.grid([bot_rows[i], bot_rows[i + 1]], 0, close_u=True, flip=True)
        mb.grid([top_rows[3], bot_rows[3]], 0, close_u=True, flip=True)
    # stalk
    CF.tube(mb.bm, [(0, 0, 0), (0, 0, 0.14)], [0.12, 0.08], 6, 0, cap_end=False)
    for v in mb.bm.verts:
        if v not in mb.taglist:
            pass
    # tag stalk verts
    for v in mb.bm.verts:
        if id(v) not in ():
            pass
    # any untagged verts: assign via layer default 0 -> None -> treated as shelf base
    def fn(tag, p, mn):
        if not tag:
            return dark
        rr, under = tag[1], tag[2]
        if under:
            return R.mix(dark, body, 0.3)
        return R.ramp([(0.0, dark), (0.5, body), (0.9, R.mix(body, tip, 0.6)), (1.0, tip)], rr)
    return bake_mb(mb, fn)


# ----------------------------------------------------------------------------- assembly
def T(x, y, z, rot=0.0, s=1.0, tilt=(0.0, 0.0)):
    return (Matrix.Translation(Vector((x, y, z)))
            @ Euler((tilt[0], tilt[1], rot), "XYZ").to_matrix().to_4x4()
            @ Matrix.Scale(s, 4))


# Rock layout: (cx, cy, rx, ry, height, base_z, lobes, shelf, seed)
ROCKS = [
    (0.0, 0.0, 2.3, 2.0, 1.25, 0.0, 3, 0.0, 1),        # main mound
    (-1.5, 0.9, 1.2, 1.0, 1.55, 0.0, 4, 0.0, 2),       # taller shoulder
    (1.6, 0.7, 1.1, 0.95, 1.05, 0.0, 3, 0.0, 3),
    (0.9, -1.5, 1.25, 1.0, 0.75, 0.0, 4, 0.0, 4),
    (-1.3, -1.3, 1.0, 0.9, 0.62, 0.0, 3, 0.0, 5),
    (2.3, -0.6, 0.8, 0.7, 0.5, 0.0, 3, 0.0, 6),
    (-2.4, -0.2, 0.75, 0.7, 0.45, 0.0, 4, 0.0, 7),
    (0.2, 1.9, 0.9, 0.7, 0.7, 0.0, 3, 0.0, 8),
    # overhanging shelves
    (1.9, -1.2, 0.95, 0.8, 0.22, 0.62, 5, 0.25, 9),
    (-2.0, 0.9, 0.85, 0.7, 0.2, 0.95, 4, 0.25, 10),
    (0.3, -2.0, 0.9, 0.6, 0.18, 0.42, 5, 0.3, 11),
]


def rock_height(x, y):
    best = 0.0
    for (cx, cy, rx, ry, h, bz, lobes, shelf, seed) in ROCKS:
        dx, dy = (x - cx) / rx, (y - cy) / ry
        d = math.sqrt(dx * dx + dy * dy)
        if d >= 1.0:
            continue
        # invert rr = sin(t*pi/2)^0.75 -> t
        rr = d
        t = math.asin(min(1.0, rr ** (1 / 0.75))) / (math.pi * 0.5)
        z = bz + h * (math.cos(t * math.pi * 0.5) ** 0.55)
        best = max(best, z)
    return best


SPECIES_RATIO = 0.10
EXTRA_RATIO = 0.11


def build_cluster(mats, decor_path, species_objs):
    rng = random.Random(45)
    cl = Cluster()
    # rock
    mb = MB()
    Mr = {m.name: i for i, m in enumerate(mats.values())}
    for (cx, cy, rx, ry, h, bz, lobes, shelf, seed) in ROCKS:
        sub = MB()
        mound(sub, rng, cx, cy, rx, ry, h, bz, Mr["ReefRock"], Mr["ReefRockDk"], seg=30, rings=8,
              rough=0.16, seed=seed, lobes=lobes, shelf=shelf)
        bm, cols = bake_mb(sub, colour_rock)
        cl.add(bm, cols, Matrix.Identity(4))
        bm.free()
    # rubble skirt
    for k in range(26):
        a = TAU * k / 26 + rng.uniform(-0.1, 0.1)
        d = rng.uniform(2.6, 3.4)
        x, y = math.cos(a) * d * 1.05, math.sin(a) * d * 0.92
        sub = MB()
        s = rng.uniform(0.14, 0.34)
        R.rock_base(sub, rng, s * 1.2, s, s * 0.7, Mr["ReefRock"], Mr["ReefRockDk"], seg=9, rings=3, rough=0.3, seed=20 + k)
        bm, cols = bake_mb(sub, colour_rock)
        cl.add(bm, cols, T(x, y, -0.02, rng.uniform(0, TAU)))
        bm.free()

    src = {}
    for o in species_objs:
        decimate_object(o, SPECIES_RATIO)
        src[o.name] = source_from_object(o)
    # existing decor coral
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(decor_path))
    for o in bpy.data.objects:
        if o not in before and o.type == "MESH":
            nm = o.name.split(".")[0]
            if nm in ("CoralPlate", "CoralStaghorn", "CoralBrain", "SeaFan", "AnemoneClump"):
                decimate_object(o, 0.7)
                src[nm] = source_from_object(o)
    for o in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(o, do_unlink=True)

    extra = {}
    # tall slender branching: purple, coral-pink, magenta, orange
    extra["TallPurple"] = branching(mats, 1, (0x3a1a6a, 0x7a3cc0, 0xd8b0f4), height=2.45, roots=4, depth=3, spread=0.72, radius=0.072)
    extra["TallPink"] = branching(mats, 2, (0x8a2a4a, 0xf07a8a, 0xffd0c8), height=2.2, roots=4, depth=3, spread=0.74, radius=0.066)
    extra["TallMagenta"] = branching(mats, 3, (0x6a1050, 0xd0308a, 0xffa8d8), height=2.0, roots=4, depth=3, spread=0.76, radius=0.062)
    extra["TallOrange"] = branching(mats, 4, (0x8a3a10, 0xf07a2a, 0xffd0a0), height=1.9, roots=4, depth=3, spread=0.74, radius=0.060)
    # mid-height yellow-gold fuzzy branching
    extra["GoldFuzzy"] = branching(mats, 5, (0x8a5a08, 0xf0b020, 0xfff0a0), height=1.2, roots=5, depth=3, spread=0.9, radius=0.055, fuzz=0.08, radial=0, twigs=0)
    extra["GoldFuzzy2"] = branching(mats, 6, (0x7a4a08, 0xe8a818, 0xffe890), height=1.0, roots=4, depth=3, spread=0.95, radius=0.05, fuzz=0.08, radial=0, twigs=0)
    # teal-blue spiky branching heads
    extra["TealSpiky"] = branching(mats, 7, (0x0e4a5a, 0x2aa8b8, 0xc8fff4), height=1.3, roots=5, depth=3, spread=0.82, radius=0.048, children=(2, 3), twigs=0)
    extra["BlueSpiky"] = branching(mats, 8, (0x142a6a, 0x3a6ad8, 0xc0d8ff), height=1.1, roots=4, depth=3, spread=0.86, radius=0.046, twigs=0)
    # low bushy clumps
    extra["BushMagenta"] = bushy(mats, 11, (0x6a1050, 0xd8308e, 0xffb0e0), size=0.6, count=22, length=0.40)
    extra["BushYellow"] = bushy(mats, 12, (0x8a6408, 0xf2c42a, 0xfff2b0), size=0.55, count=20, length=0.36)
    extra["BushTurq"] = bushy(mats, 13, (0x0a5a5a, 0x28c8b8, 0xd0fff6), size=0.55, count=20, length=0.38)
    extra["BushPink"] = bushy(mats, 14, (0x8a3048, 0xf08090, 0xffd8d0), size=0.45, count=18, length=0.32)
    extra["LobedYellow"] = lobed_sponge(mats, 21, (0xb87808, 0xf6c02a, 0xffe88a), lobes=7, size=0.55)
    extra["ShelfGreen"] = shelf_coral(mats, 31, (0x2a6a3a, 0x6cc06a, 0xd8f8b0), radius=0.75, tiers=2)
    extra["ShelfPink"] = shelf_coral(mats, 32, (0x8a3050, 0xe0708a, 0xffd0d8), radius=0.65, tiers=2)
    extra["ShelfOrange"] = shelf_coral(mats, 33, (0x8a4010, 0xf0903a, 0xffe0b0), radius=0.6, tiers=3)

    for nm in list(extra):
        extra[nm] = decimate_bm(extra[nm][0], extra[nm][1], EXTRA_RATIO, nm)

    def put(name, x, y, s=1.0, rot=None, dz=0.0, sink=0.04, tint=None, amt=0.0, tilt=(0, 0)):
        bm, cols = extra[name] if name in extra else src[name]
        z = rock_height(x, y) - sink + dz
        cl.add(bm, cols, T(x, y, z, rng.uniform(0, TAU) if rot is None else rot, s, tilt), tint, amt)

    # --- tall branching, spread unevenly around the mound (no plain back)
    put("TallPurple", -1.35, 1.05, 1.15)
    put("TallPink", -0.45, 1.45, 1.05)
    put("TallMagenta", 0.85, 1.15, 0.95)
    put("TallOrange", 1.7, 0.45, 1.0)
    put("TallPurple", 1.15, -0.85, 0.78)
    put("TallPink", -1.85, -0.55, 0.82)
    put("TallOrange", -0.55, 0.15, 0.88)
    put("TallMagenta", -0.15, -1.15, 0.72)
    put("TallPurple", 0.35, 0.35, 0.8)
    put("SeaFan", 1.2, 1.4, 1.4, rot=0.6, tint=R.hexrgb(0xd0409a), amt=0.55)
    put("SeaFan", -1.0, 1.7, 1.3, rot=2.2, tint=R.hexrgb(0x9a50d0), amt=0.5)
    put("SeaFan", 2.0, 0.0, 1.1, rot=1.4, tint=R.hexrgb(0xf0a030), amt=0.45)

    # --- mid tier
    put("GoldFuzzy", -1.9, 0.2, 1.0)
    put("GoldFuzzy2", 0.9, 1.35, 1.0)
    put("GoldFuzzy", 1.9, -0.3, 0.85)
    put("TealSpiky", -0.2, 1.6, 1.0)
    put("BlueSpiky", -1.6, -1.1, 1.0)
    put("TealSpiky", 0.6, -1.2, 0.95)
    put("BlueSpiky", 2.1, 0.9, 0.8)
    put("PillarCoralB", 0.1, 1.0, 0.75)
    put("PillarCoralA", -2.1, -0.9, 0.6)
    put("FireCoralBladeA", 1.3, -1.5, 0.9)
    put("FireCoralBranchC", -0.6, -1.6, 1.0)
    put("ShelfPink", -0.1, -0.9, 1.0)
    put("LobedYellow", 1.7, 0.1, 0.9)
    put("ShelfGreen", -1.2, -1.7, 1.0)
    put("ShelfPink", 2.2, -1.1, 0.9)
    put("ShelfOrange", -2.3, 0.6, 0.9)
    put("TubeSpongePurpleA", 0.9, 0.1, 0.8)
    put("TubeSpongeYellowB", -0.8, 0.5, 0.75)

    # --- low front / foot, all around
    low = [
        ("BushMagenta", -0.6, -2.0, 1.1), ("BushYellow", 0.5, -2.1, 1.0), ("BushTurq", 1.5, -1.9, 1.1),
        ("BushPink", -1.7, -1.8, 1.0), ("BushTurq", -2.4, -0.9, 0.9), ("BushMagenta", 2.5, -0.2, 0.9),
        ("BushYellow", -2.2, 1.5, 0.9), ("BushMagenta", 0.9, 2.0, 0.9), ("BushTurq", 2.3, 1.3, 0.8),
        ("BushPink", -0.4, 2.2, 0.8),
        ("LobedYellow", 0.0, -1.6, 1.0), ("LobedYellow", -1.4, 0.1, 0.8),
        ("TubeSpongeYellowA", 1.1, -0.9, 0.75), ("TubeSpongePurpleB", -2.0, -1.4, 0.7),
        ("TubeSpongeYellowB", 2.0, -1.7, 0.65),
        ("CoralBrain", -1.0, -2.2, 1.0), ("CoralBrain", 1.9, 1.6, 0.9), ("CoralBrain", -2.5, 0.3, 0.8),
        ("AnemoneClump", 0.3, -2.5, 1.1), ("AnemoneClump", -2.6, -0.5, 0.9), ("AnemoneClump", 1.4, 2.1, 0.9),
        ("MushroomCoralA", 0.9, -2.5, 1.0), ("MushroomCoralB", -0.3, -2.7, 0.9), ("MushroomCoralC", 2.6, -1.0, 0.9),
        ("MushroomCoralA", -2.0, 1.9, 0.8),
        ("CorallineAlgaeA", 1.8, -2.3, 1.1), ("CorallineAlgaeB", -1.1, -2.6, 1.0), ("CorallineAlgaeC", 2.8, 0.5, 1.0),
        ("CorallineAlgaeA", -2.7, 1.0, 0.9), ("CorallineAlgaeB", 0.2, 2.6, 0.9),
        ("FireCoralBladeB", -2.5, -1.6, 0.7),
    ]
    for nm, x, y, s in low:
        put(nm, x, y, s, sink=0.03)
    # --- filler: pack the gaps so the bommie reads as densely covered
    fillers = ["BushMagenta", "BushYellow", "BushTurq", "BushPink", "BushMagenta", "BushYellow",
               "LobedYellow", "CorallineAlgaeB", "BushTurq", "TubeSpongePurpleB", "BushPink", "BushMagenta",
               "BushYellow", "BushTurq"]
    placed = 0
    tries = 0
    spots = []
    while placed < 18 and tries < 1400:
        tries += 1
        a = rng.uniform(0, TAU)
        d = math.sqrt(rng.uniform(0, 1))
        x = math.cos(a) * d * 2.7
        y = math.sin(a) * d * 2.4
        z = rock_height(x, y)
        if z < 0.12:
            continue
        if any((x - sx) ** 2 + (y - sy) ** 2 < 0.16 ** 2 for sx, sy in spots):
            continue
        spots.append((x, y))
        nm = fillers[placed % len(fillers)]
        bm, cols = extra[nm] if nm in extra else src[nm]
        sc = rng.uniform(0.7, 1.05)
        cl.add(bm, cols, T(x, y, z - 0.04, rng.uniform(0, TAU), sc))
        placed += 1
    print("FILLERS", placed)

    for nm, x, y, s_ in [("BushMagenta", -0.2, -2.3, 1.3), ("BushYellow", 0.8, -2.4, 1.2), ("BushTurq", 1.8, -2.2, 1.25),
                        ("BushPink", -1.3, -2.4, 1.2), ("BushTurq", -2.3, -1.9, 1.15), ("BushMagenta", 2.4, -1.4, 1.1),
                        ("BushYellow", -2.6, 0.9, 1.1), ("BushMagenta", 1.2, 2.3, 1.1), ("BushTurq", -0.6, 2.5, 1.05),
                        ("LobedYellow", 0.3, -2.0, 1.1), ("BushPink", 2.6, 0.6, 1.0), ("BushYellow", -1.8, 2.1, 1.05)]:
        put(nm, x, y, s_, sink=0.02)

    # cover bare rock in the middle with low clumps
    for nm, x, y, s_ in [
        ("BushMagenta", -0.3, -0.2, 1.15), ("BushYellow", 0.45, -0.15, 1.05),
        ("BushTurq", -0.9, 0.35, 1.0), ("BushPink", 0.7, 0.55, 1.0),
        ("LobedYellow", 0.15, -0.55, 1.15), ("BushMagenta", 1.25, 0.15, 0.95),
        ("BushYellow", -1.35, -0.15, 1.0), ("BushTurq", 0.2, 0.85, 0.95),
        ("GoldFuzzy2", -0.55, -0.55, 0.85), ("TealSpiky", 1.45, -0.15, 0.8),
    ]:
        put(nm, x, y, s_, sink=0.03)

    # coral sitting on the sand around the skirt
    for nm, x, y, s in [("MushroomCoralB", 3.2, -1.6, 0.9), ("MushroomCoralC", -3.1, -1.2, 0.9),
                        ("CorallineAlgaeC", 3.0, 1.4, 1.0), ("BushTurq", -3.2, 0.6, 0.8),
                        ("MushroomCoralA", 0.4, -3.2, 0.8), ("CorallineAlgaeA", -0.8, 3.0, 0.9)]:
        bm, cols = src[nm] if nm in src else extra[nm]
        cl.add(bm, cols, T(x, y, 0.0, rng.uniform(0, TAU), s))

    # build object
    bm = cl.bm
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    dx = -(min(xs) + max(xs)) / 2
    dy = -(min(ys) + max(ys)) / 2
    for v in bm.verts:
        v.co.x += dx
        v.co.y += dy
    me = bpy.data.meshes.new("CoralCluster")
    obj = bpy.data.objects.new("CoralCluster", me)
    bpy.context.collection.objects.link(obj)
    # corner colours keyed by face: faces may be reordered? store before to_mesh via face index
    bm.faces.ensure_lookup_table()
    face_cols = []
    for f in bm.faces:
        face_cols.append(cl.corner_col.get(f, [(0.7, 0.6, 0.5)] * len(f.loops)))
    bm.to_mesh(me)
    bm.free()
    me.update()
    mat = bpy.data.materials.new("ReefCluster")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.86
    me.materials.append(mat)
    attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    li = 0
    for fi, p in enumerate(me.polygons):
        cols = face_cols[fi]
        for k in range(len(p.loop_indices)):
            c = cols[k] if k < len(cols) else cols[-1]
            attr.data[p.loop_start + k].color = (R.s2l(c[0]), R.s2l(c[1]), R.s2l(c[2]), 1.0)
    me.color_attributes.active_color = attr
    return obj


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/coral_cluster.glb")
    ap.add_argument("--preview-dir", default="")
    ap.add_argument("--decor", default="src/assets/models/coralhaven_decor.glb")
    args = ap.parse_args(argv)
    R.D.C.clear_scene()
    mats = R.make_materials()
    species = R.build_all(mats)
    obj = build_cluster(mats, args.decor, species)
    for o in species:
        bpy.data.objects.remove(o, do_unlink=True)
    tris = sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    bb = [Vector(c) for c in obj.bound_box]
    size = tuple(max(v[i] for v in bb) - min(v[i] for v in bb) for i in range(3))
    print("CLUSTER tris=%d size=(%.2f x %.2f x %.2f) zmin=%.2f" % (tris, size[0], size[1], size[2], min(v.z for v in bb)))
    out = R.export_glb([obj], args.out)
    print("Exported %s (%d bytes)" % (os.path.basename(out), os.path.getsize(out)))
    if args.preview_dir:
        pd = os.path.abspath(args.preview_dir)
        os.makedirs(pd, exist_ok=True)
        R.D.studio()
        for o in list(bpy.data.objects):
            if o.name.startswith("StudioFloor"):
                bpy.data.objects.remove(o, do_unlink=True)
        for o in bpy.data.objects:
            if o.type == "LIGHT":
                o.data.color = (1.0, 0.97, 0.92) if o.name.startswith("Key") else (0.82, 0.9, 1.0)
                o.data.energy *= 1.15
        bg = bpy.context.scene.world.node_tree.nodes.get("Background")
        bg.inputs["Color"].default_value = (R.s2l(0.10), R.s2l(0.30), R.s2l(0.36), 1.0)
        floor = R.sand_floor()
        R.use_vertex_colours([obj])
        for k in range(4):
            obj.rotation_euler = (0, 0, k * math.pi / 2)
            bpy.context.view_layer.update()
            R.D.render(os.path.join(pd, "cluster-rot%d.png" % (k * 90)), (0.4, -8.2, 3.6), (0, 0, 1.5), lens=42, res=(1400, 1000))
        obj.rotation_euler = (0, 0, 0)
        # wide shot: rotated copies around a sandy basin edge
        copies = [obj]
        spots = [(-9.5, 2.0, 0.4), (-5.0, 5.2, 2.1), (0.5, 6.4, 3.6), (6.0, 5.0, 5.0), (10.0, 1.6, 1.2)]
        obj.location = (-9.5, 2.0, 0)
        obj.rotation_euler = (0, 0, 0.4)
        for i, (x, y, r) in enumerate(spots[1:]):
            d = obj.copy()
            d.data = obj.data
            bpy.context.collection.objects.link(d)
            d.location = (x, y, 0)
            d.rotation_euler = (0, 0, r)
            sc = 0.85 + 0.08 * (i % 3)
            d.scale = (sc, sc, sc)
            copies.append(d)
        R.D.render(os.path.join(pd, "cluster-basin-wide.png"), (0.0, -19.5, 10.5), (0.0, 3.0, 1.6), lens=30, res=(2000, 1000))


if __name__ == "__main__":
    main()
