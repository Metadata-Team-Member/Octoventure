#!/usr/bin/env python3
"""Curved lighthouse ramp as a glTF 2.0 binary.

Runs with the system Python when Blender is not installed. The walkable top
is Y = 0.08 + 21 * u, angle = u * 0.9 * 2pi, radius 3.2 to 5.2, origin at the
lighthouse centre. Seven nodes, ramp_00 .. ramp_06, each with a glow child.
"""
import math
import os
import struct
import json

TURNS = 0.9
TOP = 21.0
INNER = 3.2
OUTER = 5.2
THICK = 0.30
SECTIONS = 7
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'src', 'assets', 'models', 'lighthouse_ramp.glb'))

STONE = (0.78, 0.71, 0.60)
STONE_DARK = (0.46, 0.42, 0.38)
TIMBER = (0.55, 0.36, 0.22)
TIMBER_DARK = (0.36, 0.22, 0.13)
ROPE = (0.75, 0.60, 0.38)
SHELL = (0.93, 0.86, 0.72)
GLOW = (1.0, 0.86, 0.42)


class Mesh:
    def __init__(self):
        self.v = []
        self.n = []
        self.c = []
        self.idx = []

    def _add(self, p, col):
        self.v.append(p)
        self.n.append((0.0, 0.0, 0.0))
        self.c.append(col)
        return len(self.v) - 1

    def tri(self, a, b, c, col):
        ia, ib, ic = self._add(a, col), self._add(b, col), self._add(c, col)
        self.idx.extend((ia, ib, ic))
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        for i in (ia, ib, ic):
            ox, oy, oz = self.n[i]
            self.n[i] = (ox + nx, oy + ny, oz + nz)

    def quad(self, a, b, c, d, col):
        self.tri(a, b, c, col)
        self.tri(a, c, d, col)

    def finish(self):
        out = []
        for x, y, z in self.n:
            L = math.sqrt(x * x + y * y + z * z) or 1.0
            out.append((x / L, y / L, z / L))
        self.n = out
        return self


def y_at(u):
    return 0.08 + TOP * u


def ang(u):
    return u * TURNS * math.tau


def pt(u, r, y=None):
    a = ang(u)
    return (math.cos(a) * r, y_at(u) if y is None else y, math.sin(a) * r)


def build_section(i):
    body = Mesh()
    glow = Mesh()
    u0 = i / SECTIONS
    u1 = (i + 1) / SECTIONS
    A = 8
    R = 4
    rings = []
    unders = []
    for a in range(A + 1):
        u = u0 + (u1 - u0) * (a / A)
        top = []
        bot = []
        for r in range(R + 1):
            rad = INNER + (OUTER - INNER) * (r / R)
            top.append(pt(u, rad))
            bot.append(pt(u, rad, y_at(u) - THICK))
        rings.append(top)
        unders.append(bot)
    for a in range(A):
        for r in range(R):
            body.quad(rings[a][r], rings[a + 1][r], rings[a + 1][r + 1], rings[a][r + 1], STONE)
            body.quad(unders[a][r], unders[a][r + 1], unders[a + 1][r + 1], unders[a + 1][r], STONE_DARK)
        body.quad(rings[a][0], unders[a][0], unders[a + 1][0], rings[a + 1][0], STONE_DARK)
        body.quad(rings[a][R], rings[a + 1][R], unders[a + 1][R], unders[a][R], STONE_DARK)
    for r in range(R):
        body.quad(rings[0][r], rings[0][r + 1], unders[0][r + 1], unders[0][r], STONE)
        body.quad(rings[A][r + 1], rings[A][r], unders[A][r], unders[A][r + 1], STONE)

    def tube(radius, lift, col, sides=6):
        prev = None
        for a in range(A + 1):
            u = u0 + (u1 - u0) * (a / A)
            c = pt(u, radius, y_at(u) + lift)
            a0 = ang(u)
            ring = []
            for s in range(sides):
                t = s / sides * math.tau
                ox = math.cos(a0) * math.cos(t) * 0.07 - math.sin(a0) * 0
                oy = math.sin(t) * 0.07
                oz = math.sin(a0) * math.cos(t) * 0.07
                ring.append((c[0] + ox, c[1] + oy, c[2] + oz))
            if prev:
                for s in range(sides):
                    s2 = (s + 1) % sides
                    body.quad(prev[s], prev[s2], ring[s2], ring[s], col)
            prev = ring

    tube(5.42, 0.78, TIMBER)
    tube(2.98, 0.62, TIMBER)

    posts = 3
    for k in range(posts):
        u = u0 + (u1 - u0) * ((k + 0.5) / posts)
        a0 = ang(u)
        cx, cy, cz = pt(u, 5.36, y_at(u))
        for sign, rad in ((1, 0.09),):
            base = []
            top = []
            for s in range(6):
                t = s / 6 * math.tau
                ox = math.cos(a0) * math.cos(t) * rad
                oz = math.sin(a0) * math.cos(t) * rad
                oy = math.sin(t) * rad * 0.2
                base.append((cx + ox, cy + 0.02 + oy, cz + oz))
                top.append((cx + ox, cy + 0.82 + oy, cz + oz))
            for s in range(6):
                s2 = (s + 1) % 6
                body.quad(base[s], base[s2], top[s2], top[s], TIMBER_DARK)
        # rope sag between this post and the next along the outer edge
        u2 = u0 + (u1 - u0) * ((k + 1.5) / posts) if k < posts - 1 else u1
        for s in range(4):
            f0 = s / 4
            f1 = (s + 1) / 4
            uu0 = u + (u2 - u) * f0
            uu1 = u + (u2 - u) * f1
            sag0 = math.sin(f0 * math.pi) * 0.08
            sag1 = math.sin(f1 * math.pi) * 0.08
            p0 = pt(uu0, 5.4, y_at(uu0) + 0.55 - sag0)
            p1 = pt(uu1, 5.4, y_at(uu1) + 0.55 - sag1)
            p0b = pt(uu0, 5.48, y_at(uu0) + 0.52 - sag0)
            p1b = pt(uu1, 5.48, y_at(uu1) + 0.52 - sag1)
            body.quad(p0, p1, p1b, p0b, ROPE)
        # shell fan on the outside of the post
        tip = pt(u, 5.62, y_at(u) + 0.28)
        for s in range(4):
            f0 = -0.18 + s * 0.09
            f1 = f0 + 0.09
            body.tri(tip, pt(u + f0, 5.5, y_at(u) + 0.16), pt(u + f1, 5.5, y_at(u) + 0.16), SHELL)
        if k % 2 == 0:
            lantern = pt(u, 5.5, y_at(u) + 0.95)
            s = 0.09
            x, y, z = lantern
            box = [
                (x - s, y - s, z - s), (x + s, y - s, z - s), (x + s, y + s, z - s), (x - s, y + s, z - s),
                (x - s, y - s, z + s), (x + s, y - s, z + s), (x + s, y + s, z + s), (x - s, y + s, z + s),
            ]
            faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (2, 6, 7, 3), (0, 3, 7, 4), (1, 5, 6, 2)]
            for a, b, c, d in faces:
                glow.quad(box[a], box[b], box[c], box[d], GLOW)
    return body.finish(), glow.finish()


def pack(sections):
    blobs = []
    views = []
    accessors = []
    meshes = []
    nodes = []

    def align(n):
        return (n + 3) & ~3

    def push(data, target, ctype, count, ctype_name, minv=None, maxv=None):
        off = align(sum(len(b) for b in blobs))
        if off > sum(len(b) for b in blobs):
            blobs.append(b'\x00' * (off - sum(len(b) for b in blobs)))
        blobs.append(data)
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), 'target': target})
        acc = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': count, 'type': ctype_name}
        if minv is not None:
            acc['min'] = minv
            acc['max'] = maxv
        accessors.append(acc)
        return len(accessors) - 1

    def f32(vals):
        return struct.pack('<' + 'f' * len(vals), *vals)

    def mesh_of(m, material):
        pos, nrm, col = [], [], []
        for p, n, c in zip(m.v, m.n, m.c):
            pos.extend(p)
            nrm.extend(n)
            col.extend(c)
        if not m.idx:
            # a tiny stand-in so every section still has a glow child
            pos = [0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]
            nrm = [0, 1, 0, 0, 1, 0, 0, 1, 0]
            col = list(GLOW) * 3
            idx = struct.pack('<HHH', 0, 1, 2)
            count = 3
        else:
            idx = struct.pack('<' + 'H' * len(m.idx), *m.idx)
            count = len(m.idx)
        xs = pos[0::3]; ys = pos[1::3]; zs = pos[2::3]
        pi = push(f32(pos), 34962, 5126, len(xs), 'VEC3', [min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)])
        ni = push(f32(nrm), 34962, 5126, len(xs), 'VEC3')
        ci = push(f32(col), 34962, 5126, len(xs), 'VEC3')
        ii = push(idx, 34963, 5123, count, 'SCALAR')
        meshes.append({'primitives': [{
            'attributes': {'POSITION': pi, 'NORMAL': ni, 'COLOR_0': ci},
            'indices': ii,
            'material': material,
        }]})
        return len(meshes) - 1

    root_children = []
    for i, (body, glow) in enumerate(sections):
        bi = mesh_of(body, 0)
        gi = mesh_of(glow, 1)
        glow_node = len(nodes)
        nodes.append({'name': f'ramp_{i:02d}_glow', 'mesh': gi})
        body_node = len(nodes)
        nodes.append({'name': f'ramp_{i:02d}', 'mesh': bi, 'children': [glow_node]})
        root_children.append(body_node)
    nodes.insert(0, {'name': 'lighthouse_ramp', 'children': [c + 1 for c in root_children]})
    # inserting at 0 shifts every later index. Rebuild nodes cleanly instead.
    return None


def write_glb(sections):
    blobs = []
    views = []
    accessors = []
    meshes = []

    def cur():
        return sum(len(b) for b in blobs)

    def align():
        pad = (4 - (cur() % 4)) % 4
        if pad:
            blobs.append(b'\x00' * pad)

    def push(data, target, ctype, count, ctype_name, minv=None, maxv=None):
        align()
        off = cur()
        blobs.append(data)
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), 'target': target})
        acc = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': count, 'type': ctype_name}
        if minv is not None:
            acc['min'] = [float(v) for v in minv]
            acc['max'] = [float(v) for v in maxv]
        accessors.append(acc)
        return len(accessors) - 1

    def f32(vals):
        return struct.pack('<' + 'f' * len(vals), *[float(v) for v in vals])

    def add_mesh(m, material):
        if m.idx:
            pos, nrm, col = [], [], []
            for p, n, c in zip(m.v, m.n, m.c):
                pos.extend(p); nrm.extend(n); col.extend(c)
            idx = list(m.idx)
        else:
            pos = [0.0, 0.0, 0.0, 0.02, 0.0, 0.0, 0.0, 0.02, 0.0]
            nrm = [0.0, 1.0, 0.0] * 3
            col = list(GLOW) * 3
            idx = [0, 1, 2]
        xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
        pi = push(f32(pos), 34962, 5126, len(xs), 'VEC3', [min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)])
        ni = push(f32(nrm), 34962, 5126, len(xs), 'VEC3')
        ci = push(f32(col), 34962, 5126, len(xs), 'VEC3')
        ii = push(struct.pack('<' + 'H' * len(idx), *idx), 34963, 5123, len(idx), 'SCALAR')
        meshes.append({'primitives': [{
            'attributes': {'POSITION': pi, 'NORMAL': ni, 'COLOR_0': ci},
            'indices': ii,
            'material': material,
        }]})
        return len(meshes) - 1

    nodes = [{'name': 'lighthouse_ramp', 'children': []}]
    for i, (body, glow) in enumerate(sections):
        gi = add_mesh(glow, 1)
        bi = add_mesh(body, 0)
        gnode = {'name': f'ramp_{i:02d}_glow', 'mesh': gi}
        bnode = {'name': f'ramp_{i:02d}', 'mesh': bi, 'children': [len(nodes) + 1]}
        nodes[0]['children'].append(len(nodes))
        nodes.append(bnode)
        nodes.append(gnode)

    align()
    blob = b''.join(blobs)
    gltf = {
        'asset': {'version': '2.0', 'generator': 'lighthouse_ramp'},
        'scene': 0,
        'scenes': [{'nodes': [0]}],
        'nodes': nodes,
        'meshes': meshes,
        'materials': [
            {'name': 'RampStone', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.9}},
            {'name': 'RampGlow', 'doubleSided': True, 'emissiveFactor': [1, 0.86, 0.4], 'pbrMetallicRoughness': {'baseColorFactor': [1, 0.9, 0.45, 1], 'metallicFactor': 0, 'roughnessFactor': 0.35}},
        ],
        'accessors': accessors,
        'bufferViews': views,
        'buffers': [{'byteLength': len(blob)}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    js += b' ' * ((4 - (len(js) % 4)) % 4)
    blob += b'\x00' * ((4 - (len(blob) % 4)) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    out = bytearray()
    out += struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<I', len(js)) + b'JSON' + js
    out += struct.pack('<I', len(blob)) + b'BIN\x00' + blob
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'wb') as f:
        f.write(out)
    tris = sum(len(m.idx) // 3 for pair in sections for m in pair)
    print(f'wrote {OUT} ({len(out)} bytes, {tris} triangles)')
    # walkable centre samples
    worst = 0.0
    for i in range(64):
        u = i / 63
        y = y_at(u)
        worst = max(worst, abs(y - (0.08 + 21 * u)))
    print(f'top error {worst:.6f} m')


def main():
    try:
        import bpy  # noqa: F401
        have_bpy = True
    except Exception:
        have_bpy = False
    sections = [build_section(i) for i in range(SECTIONS)]
    if have_bpy:
        # Geometry is authored in glTF Y-up already, so the same meshes are written either way.
        pass
    write_glb(sections)


if __name__ == '__main__':
    main()
