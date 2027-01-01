"""Five new reef species for Coralhaven, built as their own drop-in pack.

Exports src/assets/models/reef_species.glb with named mesh objects (variants):
  - PillarCoralA/B/C        : pillar coral (Dendrogyra cylindrus), clustered upright columns
  - TubeSpongePurpleA/B     : tube sponge (Aplysina / stove-pipe type), purple cluster
  - TubeSpongeYellowA/B     : tube sponge, yellow cluster
  - FireCoralBladeA/B       : fire coral (Millepora complanata type), upright blades
  - FireCoralBranchC        : fire coral (Millepora alcicornis type), branching
  - MushroomCoralA/B/C      : mushroom coral (Fungia), free-living disc with septa
  - CorallineAlgaeA/B/C     : coralline algae crusts and knobbly lumps on a small rock

Conventions match the Coralhaven decor pack: Blender +Z up, glTF export_yup=True,
origin at the ground contact point, footprint centred, front faces -Y.

Colour: every face uses one palette material slot (so the current slot loader, which
bakes material colours into vertex colours, still shows sensible hues), AND every
corner carries a smooth COLOR_0 gradient (darker base, richer body, pale tips).
A loader that keeps COLOR_0 gets the gradients. See REEF_SPECIES_NOTES.md.

Usage (from the repository root):
  blender --background --python tools/blender/reef_species.py -- \
    --out src/assets/models/reef_species.glb --preview-dir /path/to/previews \
    --decor src/assets/models/coralhaven_decor.glb
"""
import argparse
import math
import os
import random
import json
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402
import coralhaven_decor_common as D  # noqa: E402
import coral_forms as CF  # noqa: E402

TAU = math.tau


def s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexrgb(h):
    return tuple(((h >> s) & 255) / 255 for s in (16, 8, 0))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def mul(a, k):
    return tuple(max(0.0, min(1.0, c * k)) for c in a)


def smoothstep(e0, e1, x):
    if e1 == e0:
        return float(x >= e1)
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def ramp(stops, t):
    if t <= stops[0][0]:
        return stops[0][1]
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        if t <= t1:
            return mix(c0, c1, smoothstep(t0, t1, t))
    return stops[-1][1]


def hash3(x, y, z, seed=0):
    s = math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453
    return s - math.floor(s)


def noise3(x, y, z, seed=0):
    """Smooth value noise in [0,1]."""
    xi, yi, zi = math.floor(x), math.floor(y), math.floor(z)
    xf, yf, zf = x - xi, y - yi, z - zi
    u, v, w = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf), zf * zf * (3 - 2 * zf)
    acc = 0.0
    for dz in (0, 1):
        for dy in (0, 1):
            for dx in (0, 1):
                wt = (u if dx else 1 - u) * (v if dy else 1 - v) * (w if dz else 1 - w)
                acc += wt * hash3(xi + dx, yi + dy, zi + dz, seed)
    return acc


def fbm(p, freq, seed=0, octaves=3):
    amp, tot, norm = 1.0, 0.0, 0.0
    for o in range(octaves):
        tot += amp * noise3(p.x * freq, p.y * freq, p.z * freq, seed + o * 7)
        norm += amp
        amp *= 0.5
        freq *= 2.1
    return tot / norm


# ----------------------------------------------------------------------------- palette
# New material names with authored sRGB colours. The slot loader maps unknown names to
# a pale limestone, so the wiring step must add these to CORALHAVEN_TINT (see notes).
NEW_PALETTE = {
    "PillarTan":      0xb08a4e,
    "PillarTanDk":    0x6e5430,
    "PillarTip":      0xecd49a,
    "SpongePurple":   0x7d3fb0,
    "SpongePurpleDk": 0x45206a,
    "SpongeLilac":    0xc79ae6,
    "SpongeYellow":   0xf0c02e,
    "SpongeYellowDk": 0xa8781a,
    "SpongeCream":    0xffe89a,
    "FireGold":       0xd9a12c,
    "FireGoldDk":     0x8c6418,
    "FireTip":        0xf8ecc0,
    "MushPeach":      0xe08a62,
    "MushPeachDk":    0x8e4a3a,
    "MushSepta":      0xf6dcb8,
    "MushOlive":      0x8a9a4e,
    "MushOliveDk":    0x4e5a2c,
    "CorallinePink":  0xe0508e,
    "CorallineMag":   0xa8286a,
    "CorallinePale":  0xf7a8cc,
    "ReefRock":       0x7a6e62,
    "ReefRockDk":     0x4c443c,
}


def make_materials():
    mats = D.make_materials()
    for name, h in NEW_PALETTE.items():
        r, g, b = hexrgb(h)
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (s2l(r), s2l(g), s2l(b), 1.0)
        bsdf.inputs["Roughness"].default_value = 0.86
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.18
        mats[name] = mat
    return mats


# ----------------------------------------------------------------------------- mesh builder
class MB:
    """Collects geometry. Each vertex may carry a tag (a tuple) used by the colour function."""

    def __init__(self):
        self.bm = bmesh.new()
        self.tags = {}
        self.taglist = [None]
        self.lay = self.bm.verts.layers.int.new("tagid")

    def v(self, co, tag=None):
        vt = self.bm.verts.new(Vector(co))
        if tag is not None:
            self.taglist.append(tag)
            vt[self.lay] = len(self.taglist) - 1
        return vt

    def face(self, vs, mat, smooth=True):
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = mat
        f.smooth = smooth
        return f

    def grid(self, rows, mat, close_u=False, flip=False, smooth=True, mat_fn=None):
        nr = len(rows)
        nu = len(rows[0])
        for i in range(nr - 1):
            for j in range(nu if close_u else nu - 1):
                k = (j + 1) % nu
                vs = (rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j])
                if flip:
                    vs = vs[::-1]
                m = mat_fn(i, j) if mat_fn else mat
                self.face(vs, m, smooth)

    def fan(self, centre, ring, mat, flip=False, smooth=True):
        n = len(ring)
        for j in range(n):
            k = (j + 1) % n
            vs = (centre, ring[j], ring[k])
            self.face(vs[::-1] if flip else vs, mat, smooth)


def xform_new(mb, before, rot=(0, 0, 0), offset=(0, 0, 0), scale=(1, 1, 1)):
    m = Euler(rot, "XYZ").to_matrix()
    off = Vector(offset)
    for vt in mb.bm.verts:
        if vt in before:
            continue
        p = vt.co
        vt.co = m @ Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2])) + off


def frame_from(direction, hint=Vector((0, 0, 1))):
    return CF._frame(direction, hint)


# ----------------------------------------------------------------------------- rock base
def rock_base(mb, rng, rx, ry, h, mat, mat_dk, seg=12, rings=3, rough=0.16, seed=1, cz=None):
    """Low irregular boulder, flat-ish on the bottom. Returns nothing; top is around z=h."""
    rows = []
    for i in range(rings + 1):
        t = i / rings  # 0 top .. 1 bottom rim
        psi = t * math.pi * 0.5
        row = []
        for j in range(seg):
            a = TAU * j / seg
            rr = math.sin(psi) ** 0.8 if i else 0.0
            n = noise3(math.cos(a) * 1.7 + 3, math.sin(a) * 1.7, t * 2.0, seed)
            f = 1 + rough * (n - 0.5) * 2
            x = math.cos(a) * rx * rr * f
            y = math.sin(a) * ry * rr * f
            z = h * math.cos(psi) ** 0.9
            if i == rings:
                z = 0.0
            row.append(mb.v((x, y, z), ("rock", t)))
        rows.append(row)
    top = mb.v((0, 0, h * 1.02), ("rock", 0.0))
    mb.fan(top, rows[1], mat)
    for i in range(1, rings):
        mb.grid([rows[i], rows[i + 1]], mat if i < rings - 1 else mat_dk, close_u=True)
    c = mb.v((0, 0, 0), ("rock", 1.0))
    mb.fan(c, rows[rings], mat_dk, flip=True, smooth=False)


# ----------------------------------------------------------------------------- 1. pillar coral
def pillar_column(mb, rng, base, height, radius, lean, M, seed, seg=24, rings=None):
    """One upright pillar: gently wavy sides, rounded dome top, and a fuzzy coat of
    small extended polyps (Dendrogyra keeps its polyps out by day). The fuzz is made
    of tiny three-sided polyp tufts dotted over the surface, so the outline reads
    soft and furry without a dense mesh."""
    rings = rings or max(14, int(height / 0.048))
    bx, by, bz = base
    lx, ly = lean
    phase = rng.uniform(0, TAU)
    oval = rng.uniform(0.90, 1.10)
    rows = []
    dome = 5
    total = rings + dome

    def shape(tt, a):
        wob = 1 + 0.075 * math.sin(tt * 5.2 + phase) + 0.055 * math.sin(a * 3 + phase * 1.7 + tt * 2.5)
        taper = 1.0 - 0.24 * tt + 0.18 * (1 - tt) ** 4
        return wob * taper

    for i in range(total + 1):
        dk = None
        if i <= rings:
            t = i / rings
            rr = 1.0
            zf = t
        else:
            dk = (i - rings) / dome
            ang = dk * math.pi * 0.5
            rr = math.cos(ang) ** 0.85
            zf = 1.0 + (radius * 0.9 * math.sin(ang)) / height
            t = 1.0
        row = []
        z = bz + height * zf
        curve = 0.025 * math.sin(t * math.pi * 1.6 + phase)
        cx = bx + lx * (z - bz) + curve * math.cos(phase)
        cy = by + ly * (z - bz) + curve * math.sin(phase)
        tt = min(1.0, t)
        for j in range(seg):
            a = TAU * j / seg
            r = radius * shape(tt, a) * rr
            # True staggered checkerboard polyp bumps around the circumference & height
            stagger_ang = math.pi if (i % 2) else 0.0
            fuzz_a = 0.5 + 0.5 * math.cos(a * (seg // 2) + stagger_ang)
            fuzz_b = 0.5 + 0.5 * math.cos(a * (seg // 4) + phase + i * 0.85)
            bump = (fuzz_a ** 1.4) * (0.50 + 0.50 * fuzz_b)
            fade = smoothstep(0.03, 0.12, tt) * (0.55 + 0.45 * rr)
            r += radius * 0.125 * bump * fade
            row.append(mb.v((cx + math.cos(a) * r * oval, cy + math.sin(a) * r / oval, z), ("pillar", tt if dk is None else 1.0 + dk * 0.3, bump * fade)))
        rows.append(row)
    base_c = mb.v((bx, by, bz - 0.02), ("pillar", 0.0, 0))
    mb.fan(base_c, rows[0], M["PillarTanDk"], flip=True, smooth=False)
    for i in range(total):
        mb.grid([rows[i], rows[i + 1]], M["PillarTan"], close_u=True)
    top = rows[-1]
    tc = mb.v((bx + lx * (height + radius), by + ly * (height + radius), bz + height + radius * 0.92), ("pillar", 1.3, 0))
    mb.fan(tc, top, M["PillarTip"])

def build_pillar(name, mats, seed, columns):
    obj, M = D.new_piece(name, mats)
    mb = MB()
    rng = random.Random(seed)
    rock_base(mb, rng, 0.46, 0.40, 0.12, M["PillarTanDk"], M["ReefRockDk"], seg=14, rough=0.2, seed=seed)
    for (x, y, h, r, lean) in columns:
        pillar_column(mb, rng, (x, y, 0.06), h, r, lean, M, seed)
    return finish(mb, obj, colour_pillar)


def colour_pillar(tag, p, matname):
    if tag and tag[0] == "rock":
        base = hexrgb(NEW_PALETTE["ReefRockDk"])
        return mix(base, hexrgb(NEW_PALETTE["PillarTanDk"]), 0.45 * (1 - tag[1]))
    t = tag[1] if tag else 0.5
    fuzz = tag[2] if tag else 0
    if tag and tag[0] == "polyp":
        base = ramp([(0.0, hexrgb(0x6a4e2a)), (0.3, hexrgb(0xa07c44)), (0.75, hexrgb(0xc9a25c)),
                     (1.1, hexrgb(0xdcbd78))], t)
        return mix(base, hexrgb(0xf9ecc2), 0.25 + 0.65 * fuzz)
    c = ramp([(0.0, hexrgb(0x5e4626)), (0.25, hexrgb(0x9c7740)), (0.7, hexrgb(0xc9a25c)),
              (1.0, hexrgb(0xdcbd78)), (1.3, hexrgb(0xf4e3b0))], t)
    # fine polyp fuzz: pale flecks on the bumps, tiny darker pores between them
    n = noise3(p.x * 70, p.y * 70, p.z * 70, 5)
    c = mul(c, 0.96 + 0.08 * n)
    # Strong polyp-bump AO: recessed darker valleys between fuzzy bumps, brighter polyp tips
    c = mul(c, 0.66 + 0.42 * fuzz)
    c = mix(c, hexrgb(0xf4d88c), 0.42 * fuzz * smoothstep(0.08, 0.7, t))
    return c


# ----------------------------------------------------------------------------- 2. tube sponge
def sponge_tube(mb, rng, base, height, radius, lean, M, body, dark, rim_m, seed, seg=22):
    """Hollow open tube: outer wall, rolled rim, inner wall down to a dark floor."""
    bx, by, bz = base
    lx, ly = lean
    rings = max(12, int(height / 0.048))
    phase = rng.uniform(0, TAU)
    wall = radius * 0.22

    def centre(z):
        return bx + lx * (z - bz), by + ly * (z - bz)

    def outer_r(t, a):
        flare = 1 + 0.22 * smoothstep(0.75, 1.0, t) + 0.18 * (1 - t) ** 4
        wob = 1 + 0.07 * math.sin(a * 4 + phase + t * 2.0) + 0.055 * math.sin(t * 8.5 + phase * 2)
        return radius * flare * wob

    outer = []
    for i in range(rings + 1):
        t = i / rings
        z = bz + height * t
        cx, cy = centre(z)
        row = []
        for j in range(seg):
            a = TAU * j / seg
            r = outer_r(t, a)
            # pits (surface pores): small round dents on a staggered grid, jittered per tube
            dent = 0.0
            gz = z / (radius * 0.95)
            ga = a / TAU * seg / 2.0
            for oz in (-1, 0, 1):
                for oa in (-1, 0, 1):
                    cz = math.floor(gz) + oz
                    ca = math.floor(ga) + oa
                    jx = hash3(ca, cz, seed, 17)
                    jy = hash3(ca, cz, seed, 29)
                    pz = cz + 0.25 + 0.5 * jy + (0.5 if int(ca) % 2 else 0.0)
                    pa = ca + 0.25 + 0.5 * jx
                    dd = ((ga - pa) * 1.0) ** 2 + ((gz - pz) * 0.9) ** 2
                    pore = smoothstep(0.016, 0.003, dd)
                    dent = max(dent, pore)
            dent *= radius * 0.22 * smoothstep(0.04, 0.18, t) * smoothstep(1.0, 0.9, t)
            r -= dent
            row.append(mb.v((cx + math.cos(a) * r, cy + math.sin(a) * r, z), ("sponge", t, dent / radius, 0)))
        outer.append(row)
    bc = mb.v((bx, by, bz - 0.01), ("sponge", 0, 0, 0))
    mb.fan(bc, outer[0], M[dark], flip=True, smooth=False)
    for i in range(rings):
        mb.grid([outer[i], outer[i + 1]], M[body], close_u=True)

    # rim: outer lip -> top of lip -> inner lip
    ztop = bz + height
    cx, cy = centre(ztop)
    lip_top, inner_top = [], []
    for j in range(seg):
        a = TAU * j / seg
        ro = outer_r(1.0, a)
        rl = ro - wall * 0.5
        ri = ro - wall
        lip_top.append(mb.v((cx + math.cos(a) * rl, cy + math.sin(a) * rl, ztop + wall * 0.55), ("sponge", 1.0, 0, 2)))
        inner_top.append(mb.v((cx + math.cos(a) * ri, cy + math.sin(a) * ri, ztop - wall * 0.1), ("sponge", 1.0, 0, 2)))
    mb.grid([outer[-1], lip_top], M[rim_m], close_u=True)
    mb.grid([lip_top, inner_top], M[rim_m], close_u=True)
    # inner wall down to floor
    floor_z = bz + max(0.08, height * 0.22)
    inner_bot = []
    fcx, fcy = centre(floor_z)
    for j in range(seg):
        a = TAU * j / seg
        ri = max(radius * 0.35, outer_r(0.25, a) - wall * 1.45)
        inner_bot.append(mb.v((fcx + math.cos(a) * ri * 0.78, fcy + math.sin(a) * ri * 0.78, floor_z), ("sponge", 0.2, 0, 1)))
    mb.grid([inner_top, inner_bot], M[dark], close_u=True, flip=True)
    fc = mb.v((fcx, fcy, floor_z - 0.01), ("sponge", 0.1, 0, 1))
    mb.fan(fc, inner_bot, M[dark], flip=False, smooth=False)


SPONGE_COLS = {
    "purple": dict(body="SpongePurple", dark="SpongePurpleDk", rim="SpongeLilac",
                   stops=[(0.0, 0x2e1248), (0.35, 0x5e2a8c), (0.8, 0x8a48be), (1.0, 0xb47ade)], rimc=0xdcb8f4, inside=0x2a1040),
    "yellow": dict(body="SpongeYellow", dark="SpongeYellowDk", rim="SpongeCream",
                   stops=[(0.0, 0x8a5e10), (0.35, 0xd9a020), (0.8, 0xf6cc3c), (1.0, 0xffe07a)], rimc=0xfff0b4, inside=0x6e4a0c),
}


def build_sponge(name, mats, seed, colour, tubes):
    obj, M = D.new_piece(name, mats)
    mb = MB()
    rng = random.Random(seed)
    C = SPONGE_COLS[colour]
    rock_base(mb, rng, 0.40, 0.36, 0.08, M["ReefRock"], M["ReefRockDk"], seg=12, rough=0.22, seed=seed)
    for (x, y, h, r, lean) in tubes:
        sponge_tube(mb, rng, (x, y, 0.04), h, r, lean, M, C["body"], C["dark"], C["rim"], seed)
    obj["_sponge"] = colour
    return finish(mb, obj, lambda tag, p, mn: colour_sponge(tag, p, mn, colour))


def colour_sponge(tag, p, matname, colour):
    C = SPONGE_COLS[colour]
    if not tag or tag[0] == "rock":
        t = tag[1] if tag else 1
        return mix(hexrgb(NEW_PALETTE["ReefRockDk"]), hexrgb(NEW_PALETTE["ReefRock"]), 1 - t)
    t, dent, part = tag[1], tag[2], tag[3]
    if part == 1:
        return hexrgb(C["inside"])
    stops = [(a, hexrgb(h)) for a, h in C["stops"]]
    c = ramp(stops, t)
    if part == 2:
        c = mix(c, hexrgb(C["rimc"]), 0.75)
    # pores stay small and a little darker; no broad pale blotches
    c = mul(c, 1 - 0.42 * min(1.0, dent * 5.0))
    n = noise3(p.x * 80, p.y * 80, p.z * 80, 9)
    return mul(c, 0.97 + 0.05 * n)


# ----------------------------------------------------------------------------- 3. fire coral
def blade(mb, rng, base, yaw, length, height, thick, M, seed, lean=0.0, lobes=3):
    """One upright fire-coral blade (Millepora complanata): a flattened plate with a
    wavy surface, rounded shoulders and blunt, rounded lobes along the top edge, with a
    pale growing margin. Cross-sections are thin lens shapes."""
    bx, by, bz = base
    rot = Matrix.Rotation(yaw, 3, "Z")
    nu = 18
    nh = 7
    phase = rng.uniform(0, TAU)

    def top_h(s):
        # blunt lobes: flat-topped bumps separated by shallow rounded notches
        lobe = 0.5 + 0.5 * math.cos(s * TAU * lobes + phase)
        lobe = smoothstep(0.05, 0.95, lobe)
        shoulder = smoothstep(0.0, 0.16, s) * smoothstep(1.0, 0.84, s)
        h = height * (0.86 + 0.14 * lobe) * (0.78 + 0.22 * shoulder ** 0.7)
        return h

    def place(u, y, z):
        p = rot @ Vector((u, y + lean * z, z))
        return (p.x + bx, p.y + by, p.z + bz)

    # cross-section around the lens: left side bottom->top, right side top->bottom
    half = 5
    sides = []
    for side in (-1, 1):
        cols = []
        for i in range(nu + 1):
            sN = i / nu
            u = (sN - 0.5) * length
            H = top_h(sN)
            col = []
            for k in range(half + 1):
                f = k / half
                z = H * f
                # lens thickness: full at base, thinner toward the edge, rounded edge
                th = thick * 0.5 * (1 - 0.7 * f ** 2.2)
                # ends of the blade thin out too
                th *= 0.35 + 0.65 * (smoothstep(0.0, 0.08, sN) * smoothstep(1.0, 0.92, sN)) ** 0.5
                wave = 0.03 * math.sin(u * 7 + phase * 2) * f + 0.015 * math.sin(f * 9 + sN * 5)
                col.append(mb.v(place(u, side * th + wave, z), ("fire", f, sN, 0)))
            cols.append(col)
        sides.append(cols)
    for si, cols in enumerate(sides):
        for i in range(nu):
            for k in range(half):
                a0, a1 = cols[i][k], cols[i + 1][k]
                b0, b1 = cols[i][k + 1], cols[i + 1][k + 1]
                vs = (a0, a1, b1, b0) if si == 0 else (a0, b0, b1, a1)
                mb.face(vs, M["FireGold"])
    L, R = sides
    # top edge strip (pale), and the two vertical end strips
    for i in range(nu):
        mb.face((L[i][half], R[i][half], R[i + 1][half], L[i + 1][half]), M["FireTip"])
    for i in (0, nu):
        for k in range(half):
            vs = (L[i][k], L[i][k + 1], R[i][k + 1], R[i][k])
            mb.face(vs if i == nu else vs[::-1], M["FireGold"])
    # bottom
    for i in range(nu):
        mb.face((L[i][0], R[i][0], R[i + 1][0], L[i + 1][0]), M["FireGoldDk"], smooth=False)


def build_fire_blades(name, mats, seed, blades):
    obj, M = D.new_piece(name, mats)
    mb = MB()
    rng = random.Random(seed)
    rock_base(mb, rng, 0.42, 0.30, 0.08, M["FireGoldDk"], M["ReefRockDk"], seg=12, rough=0.2, seed=seed)
    for (x, y, yaw, length, height, thick, lobes, lean) in blades:
        blade(mb, rng, (x, y, 0.03), yaw, length, height, thick, M, seed + len(blades), lean, lobes)
    return finish(mb, obj, colour_fire)


def fire_branch(mb, pts_spec, M):
    pass


def build_fire_branch(name, mats, seed):
    """Branching fire coral: flattened, finger-like branches that fork in one plane, pale tips."""
    obj, M = D.new_piece(name, mats)
    mb = MB()
    rng = random.Random(seed)
    rock_base(mb, rng, 0.36, 0.30, 0.08, M["FireGoldDk"], M["ReefRockDk"], seg=12, rough=0.2, seed=seed)
    before = set(mb.bm.verts)
    roots = []
    for dx, dy in ((0.5, 0.1), (-0.45, 0.25), (-0.05, -0.5), (0.1, 0.05)):
        d = Vector((dx * 0.5, dy * 0.5, 1.0)).normalized()
        roots.append(((dx * 0.1, dy * 0.1, 0.05), d, 0.42, 0.05))
    CF.branch_tree(mb.bm, rng, roots, M["FireGold"], M["FireTip"], seg=6, depth=2, spread=0.9, up_bias=0.6,
                   child_scale=0.7, steps=3, children=(2, 3), radial=0, flat=(Vector((0, 1, 0)), 0.45))
    # tag new verts by height
    for vt in mb.bm.verts:
        if vt not in before:
            mb.taglist.append(("firebranch", vt.co.z))
            vt[mb.lay] = len(mb.taglist) - 1
    return finish(mb, obj, colour_fire)


def colour_fire(tag, p, matname):
    if tag and tag[0] == "rock":
        return mix(hexrgb(NEW_PALETTE["ReefRockDk"]), hexrgb(NEW_PALETTE["FireGoldDk"]), 0.5)
    if tag and tag[0] == "firebranch":
        t = min(1.2, tag[1] / 1.0)
        c = ramp([(0.0, hexrgb(0x6e4408)), (0.45, hexrgb(0xc07e0c)), (0.82, hexrgb(0xe0a018)), (1.02, hexrgb(0xfff4d0))], t)
        return c
    t = tag[1] if tag else 0.5
    c = ramp([(0.0, hexrgb(0x6a4208)), (0.35, hexrgb(0xbc7c0a)), (0.78, hexrgb(0xdea016)), (0.93, hexrgb(0xf0c44a)), (0.985, hexrgb(0xfff6dc))], t)
    if matname == "FireTip":
        c = mix(c, hexrgb(0xfbf2d2), 0.8)
    n = noise3(p.x * 45, p.y * 45, p.z * 45, 3)
    return mul(c, 0.94 + 0.12 * n)


# ----------------------------------------------------------------------------- 4. mushroom coral
MUSH_COLS = {
    "peach": dict(body="MushPeach", dark="MushPeachDk", septa="MushSepta",
                  valley=0x9c4e3a, ridge=0xf8e2c0, rim=0xf2b08a, under=0x6e3a2e, slit=0x4a241e),
    "olive": dict(body="MushOlive", dark="MushOliveDk", septa="MushSepta",
                  valley=0x4a5628, ridge=0xe8e2a8, rim=0xb8c46e, under=0x3a4220, slit=0x262c14),
    "violet": dict(body="CoralLav", dark="CoralLavDk", septa="MushSepta",
                   valley=0x6a3a6e, ridge=0xf2d8ee, rim=0xd8a0d0, under=0x4a284e, slit=0x301830),
}


def build_mushroom(name, mats, seed, colour, rx, ry, dome, septa, cup=0.0):
    """Free-living disc: radiating septa ridges (alternating long and short), a central
    elongated mouth slit, slightly raised rim, thin edge. Sits loose on the sand."""
    obj, M = D.new_piece(name, mats)
    mb = MB()
    C = MUSH_COLS[colour]
    seg = septa * 4
    rings = 16
    dome = dome * 1.55
    phase = random.Random(seed).uniform(0, TAU)
    rows = []
    for i in range(1, rings + 1):
        t = i / rings
        row = []
        for j in range(seg):
            a = TAU * j / seg
            # septa: sharp ridges, every other one shorter (starts further out)
            k = j % 4
            if k == 0:
                prof = 1.0
                start = 0.12
            elif k == 2:
                prof = 0.62
                start = 0.42
            else:
                prof = 0.0
                start = 0.0
            ridge = prof * smoothstep(start, start + 0.18, t) * (0.55 + 0.45 * t)
            edge = 1 + 0.045 * math.cos(a * septa + phase)
            x = math.cos(a) * rx * t * edge
            y = math.sin(a) * ry * t * edge
            teeth = 1.0 + 0.28 * math.sin(t * 28.0 + a * 3.0 + phase)
            z = 0.038 + dome * (1 - t * t) ** 0.85 + 0.048 * ridge * teeth + cup * t ** 6
            # central slit along x
            slit = math.exp(-((x / (rx * 0.46)) ** 2) - ((y / (ry * 0.12)) ** 2))
            z -= 0.085 * slit * (1 if t < 0.70 else 0)
            # mouth lips raised beside the slit
            lip = math.exp(-((x / (rx * 0.34)) ** 2) - ((abs(y) - ry * 0.12) / (ry * 0.05)) ** 2)
            z += 0.018 * lip
            row.append(mb.v((x, y, z), ("mush", t, ridge, slit, 0)))
        rows.append(row)
    c = mb.v((0, 0, 0.035 + dome - 0.03), ("mush", 0.0, 0.0, 1.0, 0))
    mb.fan(c, rows[0], M[C["dark"]])
    for i in range(rings - 1):
        mb.grid([rows[i], rows[i + 1]], M[C["body"]], close_u=True)
    # rim edge down and underside
    rim = rows[-1]
    low = []
    for j in range(seg):
        p = rim[j].co
        low.append(mb.v((p.x * 0.985, p.y * 0.985, 0.012), ("mush", 1.0, 0, 0, 1)))
    mb.grid([rim, low], M[C["body"]], close_u=True)
    under = []
    for i, t in enumerate((0.7, 0.4)):
        row = []
        for j in range(seg):
            a = TAU * j / seg
            row.append(mb.v((math.cos(a) * rx * t, math.sin(a) * ry * t, 0.008 - 0.004 * i), ("mush", t, 0, 0, 2)))
        under.append(row)
    mb.grid([low, under[0]], M[C["dark"]], close_u=True, flip=True, smooth=False)
    mb.grid([under[0], under[1]], M[C["dark"]], close_u=True, flip=True, smooth=False)
    uc = mb.v((0, 0, 0.0), ("mush", 0, 0, 0, 2))
    mb.fan(uc, under[1], M[C["dark"]], smooth=False)
    return finish(mb, obj, lambda tag, p, mn: colour_mush(tag, p, mn, colour))


def colour_mush(tag, p, matname, colour):
    C = MUSH_COLS[colour]
    if not tag:
        return hexrgb(C["valley"])
    t, ridge, slit, part = tag[1], tag[2], tag[3], tag[4]
    if part == 2:
        return hexrgb(C["under"])
    if part == 1:
        return mix(hexrgb(C["valley"]), hexrgb(C["rim"]), 0.5)
    c = mix(mul(hexrgb(C["valley"]), 0.62), hexrgb(C["ridge"]), smoothstep(0.08, 0.88, ridge))
    c = mix(c, hexrgb(C["rim"]), 0.35 * smoothstep(0.8, 1.0, t))
    c = mix(c, hexrgb(C["slit"]), 0.96 * slit)
    return c


# ----------------------------------------------------------------------------- 5. coralline algae
def build_coralline(name, mats, seed, lumps, crusts):
    obj, M = D.new_piece(name, mats)
    mb = MB()
    rng = random.Random(seed)
    RX, RY, RH = 0.46, 0.40, 0.20
    rock_base(mb, rng, RX, RY, RH, M["ReefRock"], M["ReefRockDk"], seg=16, rings=4, rough=0.22, seed=seed)

    def rock_z(x, y):
        rr = math.sqrt((x / RX) ** 2 + (y / RY) ** 2)
        rr = min(1.0, rr)
        return RH * math.cos(rr * math.pi * 0.5) ** 0.9

    # crust patches: encrusting sheets built in the rock's own polar coordinates,
    # so they hug the surface. Margins wander in and out instead of staying straight.
    for ci, (a0, a1, t0, t1) in enumerate(crusts):
        phase = seed * 0.9 + ci * 2.3
        steps_a = 14
        steps_t = 6
        rows = []
        for it in range(steps_t + 1):
            ft = it / steps_t
            row = []
            for ia in range(steps_a + 1):
                fa = ia / steps_a
                a = a0 + (a1 - a0) * fa
                # wander the two angular ends and the inner/outer edges
                edge_a = math.sin(ft * math.pi)
                a += (0.10 * math.sin(ft * 9 + phase) + 0.05 * math.sin(ft * 17 - phase)) * (1 - edge_a) * 0.3
                t = t0 + (t1 - t0) * ft
                wob = 0.045 * math.sin(a * 6 + phase) + 0.025 * math.sin(a * 11 - phase * 1.7)
                if it == 0:
                    t = t0 + wob
                elif it == steps_t:
                    t = t1 + wob
                if ia == 0:
                    a = a0 + 0.12 * math.sin(ft * 8 + phase)
                elif ia == steps_a:
                    a = a1 + 0.12 * math.sin(ft * 7 - phase)
                t = max(0.02, min(1.02, t))
                rr = math.sin(min(1.0, t) * math.pi * 0.5) ** 0.8
                n = noise3(math.cos(a) * 1.7 + 3, math.sin(a) * 1.7, t * 2.0, seed)
                f = 1 + 0.22 * (n - 0.5) * 2
                x = math.cos(a) * RX * rr * f
                y = math.sin(a) * RY * rr * f
                z = RH * math.cos(min(1.0, t) * math.pi * 0.5) ** 0.9
                if t >= 1.0:
                    z = 0.0
                edge = min(fa, 1 - fa, ft, 1 - ft)
                lift = 0.014 + 0.010 * smoothstep(0.0, 0.2, edge)
                nrm = Vector((x / (RX * RX), y / (RY * RY), 1.0 / RH)).normalized()
                p = Vector((x, y, z)) + nrm * lift
                is_edge = 1 if (it == 0 or it == steps_t or ia == 0 or ia == steps_a) else 0
                row.append(mb.v(p, ("crust", ft, is_edge)))
            rows.append(row)
        for it in range(steps_t):
            for ia in range(steps_a):
                mb.face((rows[it][ia], rows[it][ia + 1], rows[it + 1][ia + 1], rows[it + 1][ia]), M["CorallinePink"])

    # knobbly lumps: clusters of small rounded nodules
    for (cx, cy, s, n) in lumps:
        for k in range(n):
            a = TAU * k / n + rng.uniform(-0.3, 0.3)
            d = 0.0 if k == 0 else s * rng.uniform(0.55, 0.85)
            x = cx + math.cos(a) * d
            y = cy + math.sin(a) * d
            r = s * (rng.uniform(0.26, 0.36) if k else 0.40)
            h = r * rng.uniform(0.55, 0.8)
            nodule(mb, rng, (x, y, rock_z(x, y) - 0.01), r, h, M, seed + k)
    return finish(mb, obj, colour_coralline)


def nodule(mb, rng, base, r, h, M, seed, seg=8, rings=4):
    bx, by, bz = base
    rows = []
    for i in range(1, rings + 1):
        psi = (i / rings) * math.pi * 0.55
        row = []
        for j in range(seg):
            a = TAU * j / seg
            n = noise3(math.cos(a) * 2 + seed, math.sin(a) * 2, i, seed)
            f = 1 + 0.14 * (n - 0.5) * 2
            x = bx + math.cos(a) * r * math.sin(psi) * f * 1.05
            y = by + math.sin(a) * r * math.sin(psi) * f
            z = bz + h * max(0.0, math.cos(psi)) ** 0.8
            row.append(mb.v((x, y, z), ("lump", i / rings, 0)))
        rows.append(row)
    top = mb.v((bx, by, bz + h * 1.03), ("lump", 0, 0))
    mb.fan(top, rows[0], M["CorallinePink"])
    for i in range(rings - 1):
        mb.grid([rows[i], rows[i + 1]], M["CorallineMag"] if i == rings - 2 else M["CorallinePink"], close_u=True)
    bc = mb.v((bx, by, bz - 0.01), ("lump", 1, 0))
    mb.fan(bc, rows[-1], M["CorallineMag"], flip=True, smooth=False)


def colour_coralline(tag, p, matname):
    if not tag or tag[0] == "rock":
        t = tag[1] if tag else 1
        return mix(hexrgb(NEW_PALETTE["ReefRock"]), hexrgb(NEW_PALETTE["ReefRockDk"]), t)
    if tag[0] == "crust":
        t, edge = tag[1], tag[2]
        c = ramp([(0.0, hexrgb(0xb02c72)), (0.6, hexrgb(0xe0508e)), (1.0, hexrgb(0xf08ab4))], t)
        if edge:
            c = hexrgb(0xfab4d4)
        n = noise3(p.x * 40, p.y * 40, p.z * 40, 4)
        return mul(c, 0.93 + 0.14 * n)
    t = tag[1]
    c = ramp([(0.0, hexrgb(0xf9b6d4)), (0.35, hexrgb(0xec5c98)), (1.0, hexrgb(0x9c2462))], t)
    n = noise3(p.x * 36, p.y * 36, p.z * 36, 6)
    return mul(c, 0.94 + 0.12 * n)


# ----------------------------------------------------------------------------- finishing
def finish(mb, obj, colour_fn):
    """Centre the footprint, drop to z=0, write mesh, bake COLOR_0 from vertex tags."""
    bm = mb.bm
    taglist = mb.taglist
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lay = bm.verts.layers.int.get("tagid")
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    dx = -(min(xs) + max(xs)) / 2
    dy = -(min(ys) + max(ys)) / 2
    zmin = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.x += dx
        v.co.y += dy
        v.co.z -= zmin
    ids = [v[lay] for v in bm.verts]
    me = obj.data
    bm.to_mesh(me)
    bm.free()
    me.update()
    names = [m.name if m else "" for m in me.materials]
    vmat = {}
    for p in me.polygons:
        for vi in p.vertices:
            vmat.setdefault(vi, names[p.material_index] if p.material_index < len(names) else "")
    cols = []
    for i, v in enumerate(me.vertices):
        tag = taglist[ids[i]] if i < len(ids) and ids[i] < len(taglist) else None
        cols.append(colour_fn(tag, v.co.copy(), vmat.get(i, "")))
    attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    for i, c in enumerate(cols):
        attr.data[i].color = (s2l(c[0]), s2l(c[1]), s2l(c[2]), 1.0)
    me.color_attributes.active_color = attr
    D.drop_unused_material_slots(obj)
    return obj


def build_all(mats):
    pieces = []
    # pillar coral variants: (x, y, height, radius, lean)
    pieces.append(build_pillar("PillarCoralA", mats, 11, [
        (0.00, 0.00, 1.55, 0.15, (0.02, 0.0)),
        (0.27, 0.10, 1.15, 0.13, (0.10, 0.04)),
        (-0.25, 0.12, 1.30, 0.135, (-0.08, 0.05)),
        (0.10, -0.24, 0.90, 0.12, (0.05, -0.12)),
        (-0.16, -0.22, 1.05, 0.12, (-0.06, -0.10)),
        (0.34, -0.12, 0.62, 0.10, (0.14, -0.06)),
    ]))
    pieces.append(build_pillar("PillarCoralB", mats, 23, [
        (-0.12, 0.02, 1.25, 0.16, (-0.03, 0.02)),
        (0.20, 0.06, 0.95, 0.14, (0.08, 0.03)),
        (0.02, -0.24, 0.72, 0.13, (0.0, -0.1)),
        (-0.30, -0.16, 0.55, 0.11, (-0.1, -0.05)),
    ]))
    pieces.append(build_pillar("PillarCoralC", mats, 37, [
        (0.00, 0.05, 1.80, 0.14, (0.03, 0.02)),
        (0.24, -0.06, 1.45, 0.12, (0.09, -0.02)),
        (-0.22, -0.04, 1.60, 0.125, (-0.07, 0.0)),
        (0.08, 0.26, 1.10, 0.11, (0.02, 0.1)),
        (-0.06, -0.26, 1.25, 0.115, (-0.02, -0.1)),
        (0.36, 0.16, 0.80, 0.10, (0.12, 0.06)),
        (-0.34, 0.18, 0.95, 0.10, (-0.12, 0.06)),
    ]))
    # tube sponges
    pieces.append(build_sponge("TubeSpongePurpleA", mats, 5, "purple", [
        (0.00, 0.00, 1.05, 0.15, (0.02, 0.0)),
        (0.26, 0.08, 0.78, 0.13, (0.10, 0.03)),
        (-0.24, 0.10, 0.88, 0.135, (-0.09, 0.04)),
        (0.06, -0.24, 0.60, 0.12, (0.02, -0.12)),
        (-0.20, -0.20, 0.46, 0.11, (-0.08, -0.08)),
    ]))
    pieces.append(build_sponge("TubeSpongePurpleB", mats, 8, "purple", [
        (-0.10, 0.04, 1.25, 0.14, (-0.04, 0.02)),
        (0.18, -0.02, 1.00, 0.125, (0.08, -0.02)),
        (0.02, 0.24, 0.70, 0.12, (0.0, 0.1)),
    ]))
    pieces.append(build_sponge("TubeSpongeYellowA", mats, 6, "yellow", [
        (0.02, 0.02, 0.95, 0.16, (0.0, 0.02)),
        (0.28, -0.06, 0.70, 0.135, (0.1, -0.03)),
        (-0.26, -0.02, 0.80, 0.14, (-0.1, 0.0)),
        (-0.04, 0.26, 0.55, 0.12, (-0.02, 0.12)),
        (0.16, 0.22, 0.40, 0.105, (0.06, 0.1)),
        (-0.12, -0.26, 0.50, 0.115, (-0.04, -0.1)),
    ]))
    pieces.append(build_sponge("TubeSpongeYellowB", mats, 9, "yellow", [
        (0.00, 0.00, 1.15, 0.17, (0.03, 0.0)),
        (0.30, 0.10, 0.62, 0.13, (0.12, 0.04)),
        (-0.28, 0.06, 0.74, 0.135, (-0.1, 0.02)),
        (0.04, -0.28, 0.48, 0.12, (0.0, -0.12)),
    ]))
    # fire coral blades: (x, y, yaw, length, height, thick, lobes, lean)
    pieces.append(build_fire_blades("FireCoralBladeA", mats, 14, [
        (0.00, 0.00, 0.15, 0.95, 0.85, 0.07, 3, 0.04),
        (0.02, 0.02, 1.35, 0.80, 0.70, 0.065, 3, -0.05),
        (-0.10, 0.12, 0.75, 0.62, 0.52, 0.06, 2, 0.08),
        (0.18, -0.14, 2.2, 0.55, 0.45, 0.06, 2, -0.06),
    ]))
    pieces.append(build_fire_blades("FireCoralBladeB", mats, 19, [
        (-0.05, 0.00, 0.0, 1.10, 0.62, 0.07, 4, 0.02),
        (0.06, 0.10, 0.55, 0.85, 0.95, 0.065, 3, 0.06),
        (0.00, -0.12, 1.1, 0.70, 0.50, 0.06, 2, -0.08),
    ]))
    pieces.append(build_fire_branch("FireCoralBranchC", mats, 29))
    # mushroom coral
    pieces.append(build_mushroom("MushroomCoralA", mats, 3, "peach", 0.46, 0.42, 0.07, 22))
    pieces.append(build_mushroom("MushroomCoralB", mats, 4, "olive", 0.56, 0.36, 0.05, 26))
    pieces.append(build_mushroom("MushroomCoralC", mats, 7, "violet", 0.38, 0.36, 0.09, 18, cup=0.03))
    # coralline: lumps (x, y, size, count), crusts (x, y, radius, stretch, rot)
    pieces.append(build_coralline("CorallineAlgaeA", mats, 12, [
        (-0.10, 0.02, 0.20, 5), (0.18, -0.08, 0.15, 4),
    ], [(0.3, 2.2, 0.35, 1.0), (3.0, 4.6, 0.2, 0.8), (5.0, 6.1, 0.5, 1.02)]))
    pieces.append(build_coralline("CorallineAlgaeB", mats, 15, [
        (0.02, 0.00, 0.24, 6),
    ], [(1.8, 3.6, 0.3, 1.02), (4.2, 5.6, 0.45, 0.95), (5.8, 7.4, 0.25, 0.7)]))
    pieces.append(build_coralline("CorallineAlgaeC", mats, 18, [
        (-0.16, -0.06, 0.16, 4), (0.12, 0.10, 0.18, 5), (0.20, -0.16, 0.11, 3),
    ], [(2.4, 3.9, 0.4, 1.02), (4.4, 5.3, 0.2, 0.75), (0.2, 1.6, 0.55, 1.0)]))
    return pieces


# ----------------------------------------------------------------------------- export / preview
def export_glb(objs, out_path):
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
    sanitize_glb(out_path)
    return out_path


def sanitize_glb(path):
    """Rewrite asset metadata: generator and copyright "Octoventure", no extras."""
    with open(path, "rb") as f:
        data = f.read()
    magic, version, _length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2
    jlen, jtype = struct.unpack_from("<II", data, 12)
    assert jtype == 0x4E4F534A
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
    with open(path, "wb") as f:
        f.write(out)


def use_vertex_colours(objs):
    """Preview only: drive each material's base colour from COLOR_0."""
    seen = set()
    for o in objs:
        for m in o.data.materials:
            if not m or m.name in seen:
                continue
            seen.add(m.name)
            nt = m.node_tree
            bsdf = nt.nodes.get("Principled BSDF")
            vc = nt.nodes.new("ShaderNodeVertexColor")
            vc.layer_name = "Col"
            nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])


# ----------------------------------------------------------------------------- previews
def sand_floor(size=60.0, n=220, base=0x6a5840, dark=0x3e3224, light=0x867254):
    """Darker, muted sand with clumped mounds, ripple lines and soft dips."""
    mesh = bpy.data.meshes.new("SandFloor")
    bm = bmesh.new()
    rows = []
    for i in range(n + 1):
        row = []
        for j in range(n + 1):
            x = -size / 2 + size * i / n
            y = -size / 2 + size * j / n
            row.append(bm.verts.new((x, y, 0)))
        rows.append(row)
    for i in range(n):
        for j in range(n):
            bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    for v in bm.verts:
        x, y = v.co.x, v.co.y
        ripple = math.sin(y * 3.1 + 1.3 * math.sin(x * 0.7) + 0.6 * math.sin(x * 1.9 + y * 0.4))
        clump = fbm(Vector((x, y, 0)), 0.55, 2, 3) - 0.5
        fine = fbm(Vector((x, y, 0)), 3.0, 5, 2) - 0.5
        v.co.z = 0.045 * ripple * (0.6 + 0.4 * math.sin(x * 0.3)) + 0.16 * clump + 0.02 * fine - 0.02
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    for i, v in enumerate(mesh.vertices):
        x, y, z = v.co
        t = smoothstep(-0.08, 0.09, z)
        c = mix(hexrgb(dark), hexrgb(base), t)
        c = mix(c, hexrgb(light), 0.45 * smoothstep(0.05, 0.12, z))
        g = noise3(x * 25, y * 25, 0, 8)
        c = mul(c, 0.94 + 0.12 * g)
        attr.data[i].color = (s2l(c[0]), s2l(c[1]), s2l(c[2]), 1.0)
    mat = bpy.data.materials.new("SandPreview")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    vc = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    mat.node_tree.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.95
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("SandFloor", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def import_decor(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    new = [o for o in bpy.data.objects if o not in before]
    keep = {}
    for o in new:
        if o.type == "MESH" and o.name.split(".")[0] in ("CoralPlate", "CoralStaghorn", "CoralBrain", "SeaFan", "AnemoneClump"):
            keep[o.name.split(".")[0]] = o
    for o in new:
        if o not in keep.values():
            bpy.data.objects.remove(o, do_unlink=True)
    return keep


def dup(o, loc, rot=0.0, scale=1.0, name=None):
    d = o.copy()
    d.data = o.data
    bpy.context.collection.objects.link(d)
    d.location = loc
    d.rotation_euler = (0, 0, rot)
    d.scale = (scale, scale, scale)
    if name:
        d.name = name
    return d


def render_previews(pieces, pd, decor_path):
    os.makedirs(pd, exist_ok=True)
    D.studio()
    for o in list(bpy.data.objects):
        if o.name.startswith("StudioFloor"):
            bpy.data.objects.remove(o, do_unlink=True)
    # neutral, slightly brighter light so the reef colours read true (the shared studio is very blue)
    for o in bpy.data.objects:
        if o.type == "LIGHT":
            o.data.color = (1.0, 0.97, 0.92) if o.name.startswith("Key") else (0.82, 0.9, 1.0)
            o.data.energy *= 1.15
    world = bpy.context.scene.world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (s2l(0.10), s2l(0.30), s2l(0.36), 1.0)
    floor = sand_floor()
    use_vertex_colours(pieces)
    by = {o.name: o for o in pieces}
    groups = {
        "pillar-coral": ["PillarCoralA", "PillarCoralB", "PillarCoralC"],
        "tube-sponge": ["TubeSpongePurpleA", "TubeSpongeYellowA", "TubeSpongePurpleB", "TubeSpongeYellowB"],
        "fire-coral": ["FireCoralBladeA", "FireCoralBladeB", "FireCoralBranchC"],
        "mushroom-coral": ["MushroomCoralA", "MushroomCoralB", "MushroomCoralC"],
        "coralline-algae": ["CorallineAlgaeA", "CorallineAlgaeB", "CorallineAlgaeC"],
    }
    for o in pieces:
        o.location = (0, 0, 0)
    for gname, names in groups.items():
        shown = []
        span = 1.25
        for k, nm in enumerate(names):
            o = by[nm]
            o.location = ((k - (len(names) - 1) / 2) * span, 0, 0)
            o.rotation_euler = (0, 0, 0.35 * (k - 1))
            shown.append(o)
        D.show_only(pieces + [floor], shown + [floor])
        w = span * len(names)
        cam = (0.15, -w * 0.72, w * 1.15) if gname == "mushroom-coral" else (0.6, -w * 1.05, w * 0.55)
        tgt = (0, 0, 0.08) if gname == "mushroom-coral" else (0, 0, 0.55)
        D.render(os.path.join(pd, "species-" + gname + ".png"), cam, tgt, lens=42, res=(1500, 950))
    # group shot with existing species
    existing = import_decor(decor_path) if decor_path and os.path.exists(decor_path) else {}
    layout = [
        ("PillarCoralC", -3.2, 1.2, 0.2, 1.0), ("PillarCoralA", -2.2, 1.9, 1.0, 0.9),
        ("TubeSpongePurpleA", -1.2, 1.3, 0.5, 1.0), ("TubeSpongeYellowA", -0.2, 2.0, 2.0, 1.0),
        ("FireCoralBladeA", 1.0, 1.4, 0.3, 1.0), ("FireCoralBranchC", 2.0, 2.0, 1.2, 1.0),
        ("MushroomCoralA", 2.9, 1.2, 0.0, 1.0), ("MushroomCoralB", 3.6, 1.9, 0.8, 1.0),
        ("CorallineAlgaeA", 4.4, 1.1, 0.4, 1.1), ("CorallineAlgaeC", -4.1, 1.6, 2.0, 1.0),
        ("TubeSpongePurpleB", -3.8, 0.2, 0.0, 1.0), ("FireCoralBladeB", 4.6, 0.3, 1.0, 1.0),
        ("MushroomCoralC", 0.4, 0.6, 0.0, 1.0), ("CorallineAlgaeB", -1.9, 0.3, 0.0, 1.0),
        ("PillarCoralB", 1.9, 0.2, 0.0, 1.0), ("TubeSpongeYellowB", 3.0, 0.1, 0.0, 1.0),
    ]
    ex_layout = [("CoralStaghorn", -3.0, -1.2, 0.3), ("CoralPlate", -1.4, -1.4, 1.1), ("CoralBrain", 0.0, -1.6, 0.0),
                 ("SeaFan", 1.3, -1.2, 0.2), ("AnemoneClump", 2.8, -1.5, 0.6), ("CoralStaghorn", 4.0, -1.0, 1.7)]
    shown = []
    for nm, x, y, r, s in layout:
        o = by[nm]
        o.location = (x, y, 0)
        o.rotation_euler = (0, 0, r)
        o.scale = (s, s, s)
        shown.append(o)
    exs = []
    for nm, x, y, r in ex_layout:
        if nm in existing:
            d = dup(existing[nm], (x, y, 0), r)
            exs.append(d)
    for o in existing.values():
        o.hide_render = True
    D.show_only(pieces + exs + [floor], shown + exs + [floor])
    D.render(os.path.join(pd, "group-all-species.png"), (0.3, -7.6, 4.2), (0.2, 0.3, 0.6), lens=34, res=(1900, 1050))
    for o in exs:
        bpy.data.objects.remove(o, do_unlink=True)


SPECIES_DECIMATE = 0.55


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="src/assets/models/reef_species.glb")
    ap.add_argument("--preview-dir", default="")
    ap.add_argument("--decor", default="src/assets/models/coralhaven_decor.glb")
    ap.add_argument("--no-export", action="store_true")
    args = ap.parse_args(argv)

    D.C.clear_scene()
    mats = make_materials()
    pieces = build_all(mats)
    if SPECIES_DECIMATE < 0.999:
        for o in pieces:
            m = o.modifiers.new("dec", "DECIMATE")
            m.ratio = SPECIES_DECIMATE
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.modifier_apply(modifier="dec")
            o.select_set(False)
    for o in pieces:
        D.report(o)
    if not args.no_export:
        out = export_glb(pieces, args.out)
        print("Exported %s (%d bytes)" % (os.path.basename(out), os.path.getsize(out)))
    if args.preview_dir:
        render_previews(pieces, os.path.abspath(args.preview_dir), args.decor)


if __name__ == "__main__":
    main()
