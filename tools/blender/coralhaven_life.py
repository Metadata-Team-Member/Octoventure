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
WS_STATIONS = [
    # y, z_center, half_width, half_height  (head at -Y, blunt and wide right at the front)
    (-4.42, 1.00, 1.02, 0.30),
    (-4.28, 1.02, 1.22, 0.40),
    (-3.90, 1.05, 1.30, 0.50),
    (-3.20, 1.10, 1.28, 0.62),
    (-2.20, 1.14, 1.18, 0.70),
    (-1.00, 1.16, 1.05, 0.72),
    (0.20, 1.16, 0.90, 0.66),
    (1.30, 1.15, 0.70, 0.56),
    (2.30, 1.14, 0.48, 0.44),
    (3.10, 1.14, 0.30, 0.34),
    (3.65, 1.14, 0.17, 0.28),
]
WS_SEG = 24


def _interp(stations, y):
    if y <= stations[0][0]:
        return stations[0][1:]
    if y >= stations[-1][0]:
        return stations[-1][1:]
    for i in range(len(stations) - 1):
        a, b = stations[i], stations[i + 1]
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(a[k] + t * (b[k] - a[k]) for k in range(1, 4))
    return stations[-1][1:]


def _ws_section(a, y):
    """Rounded cross-section, squarer and flatter toward the head. Returns (sx, sz) in [-1, 1]."""
    t = max(0.0, min(1.0, (-y - 1.5) / 2.6))  # 0 mid-body, 1 at the snout
    p = 2.0 + 1.3 * t
    c, s = math.cos(a), math.sin(a)
    sx = math.copysign(abs(c) ** (2.0 / p), c)
    sz = math.copysign(abs(s) ** (2.0 / p), s)
    if sz < 0:
        sz *= 0.86  # slightly flatter belly
    return sx, sz


class WhaleSharkSurface:
    def __init__(self):
        self.st = WS_STATIONS

    def point(self, y, a):
        z, hw, hh = _interp(self.st, y)
        sx, sz = _ws_section(a, y)
        return Vector((hw * sx, y, z + hh * sz))

    def normal(self, y, a):
        e = 0.01
        dy = self.point(min(y + e, self.st[-1][0]), a) - self.point(max(y - e, self.st[0][0]), a)
        da = self.point(y, a + e) - self.point(y, a - e)
        n = da.cross(dy)
        if n.length < 1e-9:
            n = Vector((math.cos(a), 0, math.sin(a)))
        n.normalize()
        ref = Vector((math.cos(a), 0, math.sin(a)))
        if n.dot(ref) < 0:
            n = -n
        return n


def _decal(bm, surf, y, a, ry, ra, mat, seg=6, lift=0.012, stretch_a=1.0):
    """Small flat pale patch lying on the body surface. ry: half-length along body."""
    c = surf.point(y, a)
    n = surf.normal(y, a)
    ty = surf.point(min(y + 0.02, surf.st[-1][0]), a) - surf.point(max(y - 0.02, surf.st[0][0]), a)
    ty = (ty - n * ty.dot(n)).normalized()
    ta = n.cross(ty).normalized()
    c = c + n * lift
    vs = []
    for k in range(seg):
        t = TAU * k / seg
        vs.append(bm.verts.new(c + ty * (math.cos(t) * ry) + ta * (math.sin(t) * ra * stretch_a)))
    try:
        f = bm.faces.new(vs)
        f.material_index = mat
        f.smooth = False
    except ValueError:
        pass


def build_whale_shark(mats):
    obj, M = D.new_piece("WhaleShark", mats)
    bm = bmesh.new()
    top, side_col, belly = M["WhaleGreyDk"], M["WhaleGrey"], M["Nacre"]
    pale = M["Nacre"]
    surf = WhaleSharkSurface()
    seg = WS_SEG

    def mat_fn(i, j):
        a = TAU * (j + 0.5) / seg
        up = math.sin(a)
        y = (WS_STATIONS[i][0] + WS_STATIONS[i + 1][0]) * 0.5
        # pale underside; the pale belly rises a little onto the lower flank
        if up < -0.42:
            return belly
        if up < -0.12:
            return side_col
        return top

    pts = [(0, y, z) for (y, z, hw, hh) in WS_STATIONS]
    radii = [(hw, hh) for (y, z, hw, hh) in WS_STATIONS]
    D.sweep(bm, pts, radii, seg=seg, mat=top,
            section=lambda j, a: _ws_section(a, 0.0), mat_fn=mat_fn)
    # NOTE: sweep uses one section for all rings; reshape rings per station for the blunt head
    # (done below by moving vertices)
    rings_by_y = {}
    for v in bm.verts:
        rings_by_y.setdefault(round(v.co.y, 3), []).append(v)
    for (y, z, hw, hh) in WS_STATIONS:
        vs = rings_by_y.get(round(y, 3), [])
        if len(vs) != seg:
            continue
        for j, v in enumerate(sorted(vs, key=lambda v: math.atan2(v.co.z - z, v.co.x) % TAU)):
            a = TAU * j / seg
            sx, sz = _ws_section(a, y)
            v.co.x = hw * sx
            v.co.z = z + hh * sz
    # the front cap is the wide flat mouth plate: dark rim, pale inside
    for f in bm.faces:
        if len(f.verts) == seg and all(abs(v.co.y - WS_STATIONS[0][0]) < 1e-3 for v in f.verts):
            f.material_index = side_col

    # tail: tall crescent, upper lobe longer
    fin(bm, [(0, 3.55, 1.22), (0, 4.30, 2.50), (0, 4.50, 2.40), (0, 4.02, 1.22), (0, 4.28, 0.32),
             (0, 4.08, 0.28), (0, 3.55, 1.02)], 0.09, top, normal=(1, 0, 0))
    # pectoral fins, long, swept back and slightly down
    for s in (-1, 1):
        fin(bm, [(s * 0.95, -2.55, 0.78), (s * 2.45, -1.45, 0.40), (s * 2.72, -1.05, 0.36),
                 (s * 2.05, -1.05, 0.55), (s * 1.05, -1.55, 0.72)], 0.08, top, normal=(0, 0, 1))
    # dorsal fin
    fin(bm, [(0, 0.25, 1.78), (0, 0.95, 2.50), (0, 1.12, 2.47), (0, 1.25, 1.72)], 0.08, top, normal=(1, 0, 0))
    # second small dorsal and pelvic fins
    fin(bm, [(0, 2.35, 1.52), (0, 2.70, 1.86), (0, 2.82, 1.84), (0, 2.88, 1.46)], 0.06, top, normal=(1, 0, 0))
    for s in (-1, 1):
        fin(bm, [(s * 0.45, 1.25, 0.66), (s * 0.95, 1.75, 0.48), (s * 0.88, 1.92, 0.50), (s * 0.42, 1.72, 0.66)],
            0.05, side_col, normal=(0, 0, 1))

    # side ridges: three low keels along each flank, the upper one running onto the tail
    for s in (-1, 1):
        for (ang_deg, y0, y1, r) in ((4, -2.6, 3.55, 0.035), (-20, -2.4, 2.6, 0.03), (26, -2.2, 3.2, 0.028)):
            a = math.radians(ang_deg) if s > 0 else math.pi - math.radians(ang_deg)
            n_pts = 7
            pts_r, rad = [], []
            for k in range(n_pts):
                y = y0 + (y1 - y0) * k / (n_pts - 1)
                p = surf.point(y, a)
                n = surf.normal(y, a)
                pts_r.append(p + n * r * 0.35)
                rad.append(r * (0.6 + 0.4 * math.sin(math.pi * k / (n_pts - 1))))
            D.sweep(bm, pts_r, rad, seg=4, mat=side_col)

    # thin pale transverse stripes across the back and upper flanks
    stripe_ys = [-2.75 + 0.62 * k for k in range(9)]
    for y in stripe_ys:
        steps = 9
        a0, a1 = math.radians(-8), math.radians(188)
        left, right = [], []
        for k in range(steps):
            a = a0 + (a1 - a0) * k / (steps - 1)
            n = surf.normal(y, a)
            left.append(bm.verts.new(surf.point(y - 0.035, a) + n * 0.012))
            right.append(bm.verts.new(surf.point(y + 0.035, a) + n * 0.012))
        for k in range(steps - 1):
            try:
                f = bm.faces.new((left[k], left[k + 1], right[k + 1], right[k]))
                f.material_index = pale
                f.smooth = False
            except ValueError:
                pass

    # regular grid of small pale spots: rows between the stripes, columns around the back
    spot_rows = [-3.05 + 0.62 * k for k in range(10)]
    cols = [14, 40, 66, 90, 114, 140, 166]
    for ri, y in enumerate(spot_rows):
        for ci, deg in enumerate(cols):
            # stagger alternate rows a touch for a natural checkerboard
            d = deg + (6 if ri % 2 else 0)
            if d > 176:
                continue
            a = math.radians(d)
            _decal(bm, surf, y, a, 0.075, 0.075, pale, seg=6)
    # a few spots on the broad head
    for (y, deg) in ((-3.75, 45), (-3.75, 135), (-3.55, 90), (-4.0, 70), (-4.0, 110), (-3.7, 20), (-3.7, 160)):
        _decal(bm, surf, y, math.radians(deg), 0.065, 0.065, pale, seg=6)

    # wide mouth straight across the very front of the blunt head
    yf = WS_STATIONS[0][0]
    z0, hw0, hh0 = WS_STATIONS[0][1], WS_STATIONS[0][2], WS_STATIONS[0][3]
    mw, mh = hw0 * 0.86, 0.085
    mz = z0 - 0.02
    outer = []
    for k in range(16):
        t = TAU * k / 16
        outer.append((math.cos(t) * mw, mz + math.sin(t) * mh))
    ov = [bm.verts.new((x, yf - 0.012, z)) for (x, z) in outer]
    try:
        f = bm.faces.new(ov)
        f.material_index = M["LimeDeep"]
        f.smooth = False
    except ValueError:
        pass
    # pale upper lip line just above the mouth
    lip = [bm.verts.new((x * 1.04, yf - 0.014, z + 0.035)) for (x, z) in outer[:9]]
    lip2 = [bm.verts.new((x * 1.04, yf - 0.014, z + 0.075)) for (x, z) in outer[:9]]
    for k in range(8):
        try:
            f = bm.faces.new((lip[k], lip[k + 1], lip2[k + 1], lip2[k]))
            f.material_index = pale
            f.smooth = False
        except ValueError:
            pass
    # small eyes at the front corners of the head
    for s in (-1, 1):
        a = math.radians(8) if s > 0 else math.pi - math.radians(8)
        p = surf.point(-3.95, a)
        blob(bm, p, (0.065, 0.085, 0.065), M["LimeDeep"], seg=6, rings=4)
    return D.finish(bm, obj)


# ----------------------------------------------------------------------------- MantaRay
# Half outline (x, y), clockwise from the middle of the front edge, round the left wing
# tip and back to the middle of the rear edge. Mirrored for the right side.
MANTA_OUTLINE = [
    (0.00, -1.25),
    (-0.42, -1.22),
    (-1.05, -1.02),
    (-1.75, -0.66),
    (-2.40, -0.22),
    (-2.85, 0.22),   # swept wing tip
    (-2.30, 0.34),
    (-1.65, 0.52),
    (-1.05, 0.80),
    (-0.55, 1.12),
    (-0.22, 1.32),
    (0.00, 1.38),
]
MANTA_NU = 24   # samples across the span
MANTA_NV = 9    # samples from leading to trailing edge


def _outline_lr(y_unused=None):
    left = MANTA_OUTLINE
    right = [(-x, y) for (x, y) in reversed(MANTA_OUTLINE)][1:]
    return left, right


def _resample(poly, n):
    pts = [Vector((x, y, 0)) for (x, y) in poly]
    seg = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    total = sum(seg)
    out = []
    for k in range(n):
        d = total * k / (n - 1)
        acc = 0
        for i, L in enumerate(seg):
            if d <= acc + L or i == len(seg) - 1:
                t = 0 if L == 0 else (d - acc) / L
                out.append(pts[i].lerp(pts[i + 1], max(0.0, min(1.0, t))))
                break
            acc += L
    return out


def _manta_lead_trail():
    tip_l = min(range(len(MANTA_OUTLINE)), key=lambda i: MANTA_OUTLINE[i][0])
    lead = MANTA_OUTLINE[:tip_l + 1]
    trail = list(reversed(MANTA_OUTLINE[tip_l:]))
    return lead, trail


def _y_on(poly, x):
    for i in range(len(poly) - 1):
        (x0, y0), (x1, y1) = poly[i], poly[i + 1]
        if min(x0, x1) - 1e-9 <= x <= max(x0, x1) + 1e-9:
            t = 0 if x1 == x0 else (x - x0) / (x1 - x0)
            return y0 + t * (y1 - y0)
    return poly[-1][1]


class MantaSurface:
    def __init__(self):
        self.lead, self.trail = _manta_lead_trail()
        self.span = -min(p[0] for p in MANTA_OUTLINE)

    def lead_y(self, x):
        return _y_on(self.lead, -abs(x))

    def trail_y(self, x):
        return _y_on(self.trail, -abs(x))

    def thick(self, x, v):
        ax = min(1.0, abs(x) / self.span)
        body = 0.20 * max(0.0, 1 - (x / 0.95) ** 2) ** 1.2
        wing = 0.07 * (1 - ax) ** 0.8
        prof = math.sin(math.pi * min(1.0, max(0.0, v))) ** 0.7
        return 0.012 + (body + wing) * prof

    def top(self, x, v):
        yl, yt = self.lead_y(x), self.trail_y(x)
        y = yl + (yt - yl) * v
        ax = min(1.0, abs(x) / self.span)
        z = 0.30 + 0.34 * ax ** 2.2          # gentle upward curve toward the tips
        z += self.thick(x, v)                # raised central body
        return Vector((x, y, z))

    def bottom(self, x, v):
        p = self.top(x, v)
        p.z -= self.thick(x, v) * 1.55
        return p

    def normal(self, x, v):
        e = 0.01
        dx = self.top(min(x + e, self.span), v) - self.top(max(x - e, -self.span), v)
        dv = self.top(x, min(v + e, 1)) - self.top(x, max(v - e, 0))
        n = dx.cross(dv)
        if n.length < 1e-9:
            return Vector((0, 0, 1))
        n.normalize()
        if n.z < 0:
            n = -n
        return n


def build_manta(mats):
    obj, M = D.new_piece("MantaRay", mats)
    bm = bmesh.new()
    top, belly, pale = M["ReefBlueDk"], M["Nacre"], M["Nacre"]
    S = MantaSurface()
    nu, nv = MANTA_NU, MANTA_NV
    xs = [-S.span + 2 * S.span * i / nu for i in range(nu + 1)]
    top_rows, bot_rows = [], []
    for i, x in enumerate(xs):
        rt, rb = [], []
        for j in range(nv + 1):
            v = j / nv
            rt.append(S.top(x, v))
            rb.append(S.bottom(x, v))
        top_rows.append(rt)
        bot_rows.append(rb)
    tv = D.grid_surface(bm, top_rows, top, True)
    bv = D.grid_surface(bm, bot_rows, belly, True, flip=True)
    # rim around the outline: leading edge row j=0 and trailing edge row j=nv, plus the tips
    def wall(a, b):
        try:
            f = bm.faces.new((tv[a[0]][a[1]], bv[a[0]][a[1]], bv[b[0]][b[1]], tv[b[0]][b[1]]))
            f.material_index = top
            f.smooth = True
        except ValueError:
            pass
    for i in range(nu):
        wall((i + 1, 0), (i, 0))
        wall((i, nv), (i + 1, nv))
    for j in range(nv):
        wall((0, j), (0, j + 1))
        wall((nu, j + 1), (nu, j))

    # cephalic lobes: two horn-like fins curling forward from the front corners of the head
    for s in (-1, 1):
        D.sweep(bm, [(s * 0.34, -1.02, 0.40), (s * 0.46, -1.36, 0.37), (s * 0.47, -1.66, 0.40),
                     (s * 0.40, -1.86, 0.47)],
                [(0.14, 0.065), (0.115, 0.055), (0.085, 0.042), (0.035, 0.022)], seg=6, mat=top)
    # short thin tail
    D.sweep(bm, [(0, 1.30, 0.31), (0, 2.05, 0.30), (0, 2.75, 0.30)], [0.045, 0.025, 0.006], seg=4, mat=top)
    # small dorsal fin at the tail base
    fin(bm, [(0, 1.02, 0.40), (0, 1.22, 0.62), (0, 1.32, 0.60), (0, 1.36, 0.36)], 0.04, top, normal=(1, 0, 0))
    # eyes on the sides of the head, just behind the cephalic lobes
    for s in (-1, 1):
        blob(bm, (s * 0.62, -1.08, 0.36), (0.075, 0.075, 0.07), M["LimeDeep"], seg=6, rings=4)

    # pale crescent shoulder patches lying on the back
    for s in (-1, 1):
        cx, cv = s * 0.62, 0.40
        Ro, Ri, off = 0.36, 0.25, 0.11
        a0, a1 = math.radians(-62), math.radians(62)
        steps = 8
        outer, inner = [], []
        for k in range(steps + 1):
            a = a0 + (a1 - a0) * k / steps
            # crescent opens toward the tail (+y): outer arc further forward
            ox = cx + s * Ro * math.sin(a)
            oy = cv - Ro * math.cos(a) * 0.0 + Ro * math.cos(a)
            ix = cx + s * Ri * math.sin(a)
            iy = cv + Ri * math.cos(a) - off
            outer.append((ox, oy))
            inner.append((ix, iy))
        # map (x, y) -> (x, v) then to surface
        def place(x, y):
            yl, yt = S.lead_y(x), S.trail_y(x)
            v = 0.5 if yt == yl else (y - yl) / (yt - yl)
            v = max(0.02, min(0.98, v))
            p = S.top(x, v)
            return p + S.normal(x, v) * 0.012
        ov = [bm.verts.new(place(x, y)) for (x, y) in outer]
        iv = [bm.verts.new(place(x, y)) for (x, y) in inner]
        for k in range(steps):
            try:
                f = bm.faces.new((ov[k], ov[k + 1], iv[k + 1], iv[k]))
                f.material_index = pale
                f.smooth = False
            except ValueError:
                pass
    return D.finish(bm, obj)


def turtle_eyes(bm, M):
    """Cute cartoon eyes: big glossy dark eyes, a white sparkle and a soft brow line."""
    dark, white, skin = M["ReefBlueDk"], M["Nacre"], M["KelpLight"]
    for s in (-1, 1):
        # soft eye patch so the eye reads clearly against the green head
        blob(bm, (s * 0.15, -1.135, 0.425), (0.088, 0.062, 0.092), skin, seg=8, rings=5)
        # big dark glossy eye
        blob(bm, (s * 0.158, -1.165, 0.43), (0.072, 0.058, 0.080), dark, seg=8, rings=6)
        # white highlight sparkle, upper front of the eye
        blob(bm, (s * 0.176, -1.205, 0.462), (0.024, 0.018, 0.024), white, seg=6, rings=4)
        # small second sparkle
        blob(bm, (s * 0.140, -1.208, 0.405), (0.011, 0.009, 0.011), white, seg=5, rings=3)
        # soft brow line above the eye
        blob(bm, (s * 0.156, -1.15, 0.515), (0.062, 0.022, 0.014), dark, seg=6, rings=3, rot=(0, s * 0.25, 0))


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
    turtle_eyes(bm, M)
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
