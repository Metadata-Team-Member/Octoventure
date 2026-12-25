"""
Collectible seashell models for Octoventure: a ribbed scallop fan (two colour
variants), a spiral turban, a glossy cowrie with its toothed slit, and the big
ribbed hide-away shell. Soft-toon style, colours baked into COLOR_0.

Each shell is ONE mesh object with one material, so the game merges it into a
single vertex-coloured geometry and draws it instanced. Sizes, origins and
facing (+Z in Three.js, which is -Y in Blender) match the earlier code-built
shells in src/world/shells.js.

Blender +Z up (glTF export_yup=True -> Three.js +Y up).

Usage:
  blender --background --python tools/blender/shells.py -- \
    --out src/assets/models/shells.glb --preview-dir /path/to/previews
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    return tuple(((h >> s) & 255) / 255.0 for s in (16, 8, 0))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def scale(c, k):
    return tuple(min(1.0, v * k) for v in c)


def hsh(n):
    s = math.sin(n * 127.1 + 311.7) * 43758.5453
    return s - math.floor(s)


# Same palette as the code-built shells (sRGB hex).
CREAM = hex_rgb(0xF3E4D2)
PINK = hex_rgb(0xE7B2A2)
SAND = hex_rgb(0xE3CBA6)
BROWN = hex_rgb(0x8D6648)
DEEP = hex_rgb(0xB9806A)
PEARL = hex_rgb(0xFAF1EA)
EAR = hex_rgb(0xF0DFCC)
SLIT = hex_rgb(0x6A4A3A)
TOOTH = hex_rgb(0xF7ECE0)
MOUTH = hex_rgb(0x4A3535)


class Builder:
    """Collects faces (lists of (position, colour, smooth)) and writes one mesh."""

    def __init__(self):
        self.faces = []

    def face(self, pts, cols, smooth=True):
        self.faces.append((pts, cols, smooth))

    def grid(self, nu, nv, f, wrap=False, smooth=True, flip=False):
        """f(u, v) -> (pos, colour); u rows 0..nu, v columns 0..nv."""
        cols_n = nv if wrap else nv + 1
        P = [[f(i / nu, j / nv) for j in range(cols_n)] for i in range(nu + 1)]
        for i in range(nu):
            for j in range(nv):
                j2 = (j + 1) % cols_n if wrap else j + 1
                a, b, c, d = P[i][j], P[i][j2], P[i + 1][j], P[i + 1][j2]
                q = [a, c, d, b]
                if flip:
                    q = q[::-1]
                self.faces.append(([x[0] for x in q], [x[1] for x in q], smooth))

    def to_object(self, name):
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        col = bm.loops.layers.float_color.new("Col")
        vmap = {}

        def vert(p):
            key = (round(p[0], 6), round(p[1], 6), round(p[2], 6))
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
                vs.append(v); cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]:
                vs.pop(); cs.pop()
            # drop degenerate faces
            if len(set(vs)) < 3:
                continue
            cols = cs
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            f.smooth = smooth
            for loop, c in zip(f.loops, cols):
                lin = tuple(srgb_to_linear(v) for v in c)
                loop[col] = (lin[0], lin[1], lin[2], 1.0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        mat = bpy.data.materials.new(name="Shell")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = 0.55
        attr = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        mat.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
        mesh.materials.append(mat)
        return obj


def xform(p, m):
    v = m @ Vector(p)
    return (v.x, v.y, v.z)


# ---------------------------------------------------------------- scallop
def scallop(variant):
    """Ribbed fan, ~9 ribs, growth lines, scalloped rim, two hinge ears. Built in Three.js axes, then converted."""
    B = Builder()
    R, H, T, half, ribs = 0.3, 0.14, 0.02, 0.95, 9
    NU, NV = 6, 36

    def fan(under):
        def f(u, v):
            s = u
            phi = (v * 2 - 1) * half
            rib = math.cos((phi / half) * math.pi * ribs)
            edge = 1 + 0.03 * math.cos((phi / half) * math.pi * ribs) * s
            rr = R * s * edge
            dome = H * (1 - (s * 0.92) ** 2) * (1 - 0.28 * (phi / half) ** 2)
            y = max(0.0, dome) + 0.014 * rib * s ** 0.8 - (T * (0.4 + 0.6 * s) if under else 0)
            growth = 0.035 * math.sin(s * 30)
            c = mix(CREAM, SAND if variant else PINK, 0.5 + 0.45 * rib).lerp if False else mix(CREAM, SAND if variant else PINK, 0.5 + 0.45 * rib)
            c = mix(c, DEEP, (1 - s) * 0.45)
            # soft radial bands of colour, like a real scallop
            c = mix(c, SAND if variant else PINK, 0.18 * (0.5 + 0.5 * math.sin(s * 14)))
            c = mix(PEARL, CREAM, s) if under else scale(c, 1 + growth)
            return ((rr * math.sin(phi), y, rr * math.cos(phi) - R * 0.45), c)
        return f

    top = fan(False)
    bot = fan(True)
    B.grid(NU, NV, top)
    B.grid(2, NV, bot, flip=True)
    B.grid(1, NV, lambda u, v: bot(1, v) if u else top(1, v))
    # hinge line closing the back between the ears
    B.grid(1, 6, lambda u, v: bot(0.0, v) if u else top(0.0, v))

    # ears: small flattened lobes either side of the hinge
    for sx in (-1, 1):
        cx, cy, cz = sx * 0.08, 0.028, -R * 0.42
        seg, rings = 8, 4
        rx, ry, rz = 0.034 * 1.45, 0.034 * 0.55, 0.034 * 1.05
        rot = sx * -0.2
        pts = []
        for i in range(rings + 1):
            lat = math.pi * i / rings
            row = []
            for j in range(seg):
                lon = 2 * math.pi * j / seg
                x = math.sin(lat) * math.cos(lon) * rx
                y = math.cos(lat) * ry
                z = math.sin(lat) * math.sin(lon) * rz
                xr = x * math.cos(rot) - y * math.sin(rot)
                yr = x * math.sin(rot) + y * math.cos(rot)
                row.append(((cx + xr, cy + yr, cz + z), EAR))
            pts.append(row)
        for i in range(rings):
            for j in range(seg):
                j2 = (j + 1) % seg
                q = [pts[i][j], pts[i + 1][j], pts[i + 1][j2], pts[i][j2]]
                B.face([p for p, _ in q], [c for _, c in q])
    return B


# ---------------------------------------------------------------- turban
def turban():
    B = Builder()
    turns, nu, nv, q = 3.2, 32, 9, 0.52

    def f(u, v):
        th = u * turns * math.pi * 2
        g = q ** (th / (math.pi * 2))
        a = v * math.pi * 2
        flare = 1 + 0.45 * math.exp(-th * 1.6)
        # low spiral ridges running along the whorl (turban shells have beaded spiral cords)
        cord = 0.045 * math.cos(a * 5) * (0.4 + 0.6 * g)
        rt = 0.098 * g * flare * (1 + cord)
        Rc = 0.17 * g
        yc = 0.2 * (1 - g) + 0.1
        rad = Rc + rt * math.cos(a)
        p = (math.cos(th) * rad, yc + rt * math.sin(a) * 1.05, math.sin(th) * rad)
        band = 0.5 + 0.5 * math.sin(a * 2 + th * 0.6)
        c = mix(CREAM, BROWN, band * 0.55 + (1 - g) * 0.25)
        c = mix(c, PINK, 0.12 * (1 - band))
        c = scale(c, 0.8 + 0.2 * (0.5 + 0.5 * math.sin(a - 0.6)))
        return (p, c)

    B.grid(nu, nv, f, wrap=True)
    # close the aperture end with a darker lip disc so the opening reads as a mouth
    end = [f(0.0, j / nv) for j in range(nv)]
    cx = sum(p[0][0] for p in end) / nv
    cy = sum(p[0][1] for p in end) / nv
    cz = sum(p[0][2] for p in end) / nv
    for j in range(nv):
        a, b = end[j], end[(j + 1) % nv]
        B.face([a[0], b[0], (cx, cy, cz)], [mix(a[1], SLIT, 0.35), mix(b[1], SLIT, 0.35), mix(CREAM, PEARL, 0.5)], smooth=False)
    return B


# ---------------------------------------------------------------- cowrie
def cowrie():
    """Glossy humped oval; the underside carries a dark toothed slit along its length."""
    B = Builder()
    a, b, c = 0.21, 0.135, 0.15
    NU, NV = 12, 18

    def body(u, v):
        lat = u * math.pi
        lon = v * math.pi * 2
        x = math.cos(lat)
        y = math.sin(lat) * math.cos(lon)
        z = math.sin(lat) * math.sin(lon)
        hump = 1 + 0.12 * max(0.0, y)
        yy = y * b * hump
        zz = z * c * (1 - 0.18 * x * x)
        dorsal = max(0.0, y)
        spot = 0.35 if hsh(math.floor(x * 9) * 7 + math.floor(z * 9) * 13) > 0.78 else 0
        col = mix(CREAM, BROWN, dorsal ** 0.7 * 0.9 + spot * dorsal)
        if y < -0.35:
            col = mix(col, PEARL, 0.8)
        col = mix(col, CREAM, abs(z) ** 3 * 0.5)
        # the aperture: a dark narrow slit along the underside, between the two lips
        if y < -0.2 and abs(zz) < 0.02 and abs(x) < 0.86:
            col = SLIT
            yy += 0.012 * max(0.0, -y)   # sunk slightly into the base
        elif y < -0.2 and abs(zz) < 0.05 and abs(x) < 0.9:
            col = mix(col, TOOTH, 0.6)
        return ((x * a, yy, zz), col)

    B.grid(NU, NV, body, wrap=True)

    # teeth: little ridges on both lips of the slit, sitting on the base
    for i in range(-3, 4):
        for s in (-1, 1):
            x = i * 0.045
            # base height of the underside at this x (lon = pi is the bottom)
            xr = max(-1.0, min(1.0, x / a))
            yb = -b * math.sqrt(max(0.0, 1 - xr * xr)) * 0.98
            cx, cy, cz = x, yb + 0.004, s * 0.034
            r = 0.009
            seg = 4
            tip = (cx, cy - r * 0.7, cz)
            ring = [(cx + math.cos(2 * math.pi * j / seg) * r * 1.2, cy + r * 0.3, cz + math.sin(2 * math.pi * j / seg) * r * 0.6) for j in range(seg)]
            for j in range(seg):
                B.face([ring[j], ring[(j + 1) % seg], tip], [TOOTH, TOOTH, TOOTH])
    return B


# ---------------------------------------------------------------- big shell
def big_shell():
    B = Builder()
    NU, NV = 7, 40

    def dome(u, v):
        psi = u * math.pi / 2
        phi = v * math.pi * 2
        rib = math.cos(phi * 10)
        rr = 1 + 0.05 * rib * math.sin(psi * 2)
        p = (math.sin(psi) * math.cos(phi) * 1.1 * rr, math.cos(psi) * 0.8 * rr, math.sin(psi) * math.sin(phi) * 1.3 * rr)
        c = mix(CREAM, PINK, 0.5 + 0.5 * rib)
        c = mix(c, DEEP, 0.25 * (1 - math.sin(psi)))
        c = scale(c, 1 + 0.04 * math.sin(psi * 11))
        return (p, c)

    B.grid(NU, NV, dome, wrap=True)
    # dark mouth at the front (+z Three = -y Blender). Built as a flattened dark ellipsoid patch.
    seg, rings = 12, 5
    cx, cy, cz = 0.0, 0.3, 1.24
    sx, sy, sz = 0.62, 0.42, 0.16
    rows = []
    for i in range(rings + 1):
        lat = math.pi * i / rings
        row = []
        for j in range(seg):
            lon = 2 * math.pi * j / seg
            row.append(((cx + math.sin(lat) * math.cos(lon) * sx, cy + math.cos(lat) * sy, cz + math.sin(lat) * math.sin(lon) * sz), MOUTH))
        rows.append(row)
    for i in range(rings):
        for j in range(seg):
            j2 = (j + 1) % seg
            q = [rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]]
            B.face([p for p, _ in q], [c for _, c in q])
    return B


def three_to_blender(p):
    # inverse of export_yup: Three (x, y, z) <- Blender (x, z, -y)  =>  Blender = (x, -z, y)
    return (p[0], -p[2], p[1])


def convert(builder):
    out = Builder()
    for pts, cols, smooth in builder.faces:
        out.faces.append(([three_to_blender(p) for p in pts], cols, smooth))
    return out


def apply_three_rotation(builder, rx=0.0, ry=0.0):
    """Apply Three.js Euler rotations (rotateX then rotateY) to points already in Three axes."""
    out = Builder()
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    for pts, cols, smooth in builder.faces:
        np_ = []
        for (x, y, z) in pts:
            # rotateX
            y1 = y * cx - z * sx
            z1 = y * sx + z * cx
            # rotateY
            x2 = x * cy + z1 * sy
            z2 = -x * sy + z1 * cy
            np_.append((x2, y1, z2))
        out.faces.append((np_, cols, smooth))
    return out


def build_all():
    objs = []
    objs.append(convert(scallop(0)).to_object("ScallopPink"))
    objs.append(convert(scallop(1)).to_object("ScallopSand"))
    objs.append(convert(apply_three_rotation(turban(), -0.75, 0.6)).to_object("Turban"))
    objs.append(convert(apply_three_rotation(cowrie(), -1.15, 0.0)).to_object("Cowrie"))
    objs.append(convert(big_shell()).to_object("BigShell"))
    return objs


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="src/assets/models/shells.glb")
    parser.add_argument("--preview-dir", default="")
    args = parser.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = build_all()
    for o in objs:
        o.data.calc_loop_triangles()
        print(f"PIECE {o.name}: tris={len(o.data.loop_triangles)} verts={len(o.data.vertices)} dims=({o.dimensions.x:.3f}, {o.dimensions.y:.3f}, {o.dimensions.z:.3f})")
        o.select_set(True)

    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_texcoords=False,
    )
    print(f"Exported ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
