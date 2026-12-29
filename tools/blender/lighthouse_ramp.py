#!/usr/bin/env python3
"""Build the Octoventure lighthouse spiral ramp in Blender 4.5 and export GLB.

Run headless:
    blender --background --python tools/blender/lighthouse_ramp.py

Contract (matches src/world/lighthouseRampModel.js and src/systems/places.js):
- Walkable top surface at glTF Y = 0.08 + 21.0 * u, angle = u * 0.9 * 2pi,
  radius 3.2..5.2 m, origin at the lighthouse centre.
- Seven section nodes: ramp_00 .. ramp_06, each with a glow child ramp_0i_glow.
- Vertex-coloured toon meshes (COLOR_0), clean glTF metadata (generator "Octoventure").
"""
import json
import math
import os
import struct

import bpy
import bmesh
from mathutils import Vector

TURNS = 0.9
TOP = 21.0
INNER = 3.2
OUTER = 5.2
THICK = 0.34
SECTIONS = 7
ANG_STEPS = 14  # 98 smooth angular segments (~3.3 deg/step) across 0.9 turn

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "..", "src", "assets", "models", "lighthouse_ramp.glb"))

# sRGB toon palette (converted to linear when stored in Blender FLOAT_COLOR)
STONE_A = (0.80, 0.73, 0.62)
STONE_B = (0.74, 0.67, 0.56)
STONE_CURB = (0.86, 0.80, 0.69)
STONE_SIDE = (0.55, 0.50, 0.44)
STONE_UNDER = (0.43, 0.39, 0.35)
TIMBER = (0.56, 0.37, 0.22)
TIMBER_LIGHT = (0.65, 0.45, 0.28)
TIMBER_DARK = (0.36, 0.22, 0.13)
ROPE = (0.78, 0.64, 0.42)
IRON = (0.24, 0.27, 0.30)
GLOW = (1.00, 0.88, 0.46)


def srgb_to_lin(c):
    def f(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (f(c[0]), f(c[1]), f(c[2]), 1.0)


def y_at(u):
    return 0.08 + TOP * u


def ang(u):
    return u * TURNS * math.tau


def bpt(u, r, y=None):
    """Return Blender Z-up point so glTF Y-up export lands at (cos(a)*r, y, sin(a)*r)."""
    a = ang(u)
    gy = y_at(u) if y is None else y
    return Vector((math.cos(a) * r, -math.sin(a) * r, gy))


def b_radial(u):
    a = ang(u)
    return Vector((math.cos(a), -math.sin(a), 0.0))


def b_tangent(u):
    a = ang(u)
    return Vector((-math.sin(a), -math.cos(a), 0.0))


class Builder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col_layer = self.bm.loops.layers.color.new("Col")

    def add_quad(self, p0, p1, p2, p3, col, smooth=False):
        vs = [self.bm.verts.new(p) for p in (p0, p1, p2, p3)]
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.smooth = smooth
        lc = srgb_to_lin(col)
        for lp in f.loops:
            lp[self.col_layer] = lc
        return f

    def add_tri(self, p0, p1, p2, col, smooth=False):
        vs = [self.bm.verts.new(p) for p in (p0, p1, p2)]
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.smooth = smooth
        lc = srgb_to_lin(col)
        for lp in f.loops:
            lp[self.col_layer] = lc
        return f

    def add_tube(self, centers, radii, sides, col, smooth=True, cap=True):
        """Sweep a circular tube along a 3D polyline of Blender points."""
        n = len(centers)
        if n < 2:
            return
        rings = []
        up = Vector((0.0, 0.0, 1.0))
        for i, c in enumerate(centers):
            if i == 0:
                t = (centers[1] - centers[0]).normalized()
            elif i == n - 1:
                t = (centers[-1] - centers[-2]).normalized()
            else:
                t = (centers[i + 1] - centers[i - 1]).normalized()
            if t.length < 1e-6:
                t = Vector((1.0, 0.0, 0.0))
            side = t.cross(up)
            if side.length < 1e-4:
                side = t.cross(Vector((1.0, 0.0, 0.0)))
            side.normalize()
            binorm = side.cross(t).normalized()
            rad = radii[i] if isinstance(radii, (list, tuple)) else radii
            ring = []
            for s in range(sides):
                th = (s / sides) * math.tau
                p = c + (side * math.cos(th) + binorm * math.sin(th)) * rad
                ring.append(p)
            rings.append(ring)

        for i in range(n - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(sides):
                s2 = (s + 1) % sides
                self.add_quad(r0[s], r0[s2], r1[s2], r1[s], col, smooth=smooth)

        if cap:
            c0 = centers[0]
            for s in range(sides):
                s2 = (s + 1) % sides
                self.add_tri(c0, rings[0][s2], rings[0][s], col, smooth=False)
            c1 = centers[-1]
            for s in range(sides):
                s2 = (s + 1) % sides
                self.add_tri(c1, rings[-1][s], rings[-1][s2], col, smooth=False)

    def add_post(self, base_pt, height, r_bot, r_top, sides, col, cap_col=None):
        """Vertical tapered octagonal post with chamfered cap and collar."""
        ring_b = []
        ring_t = []
        ring_cap = []
        for s in range(sides):
            th = (s / sides) * math.tau
            dx, dy = math.cos(th), math.sin(th)
            ring_b.append(base_pt + Vector((dx * r_bot, dy * r_bot, 0.0)))
            ring_t.append(base_pt + Vector((dx * r_top, dy * r_top, height)))
            ring_cap.append(base_pt + Vector((dx * (r_top * 0.62), dy * (r_top * 0.62), height + 0.06)))
        for s in range(sides):
            s2 = (s + 1) % sides
            self.add_quad(ring_b[s], ring_b[s2], ring_t[s2], ring_t[s], col, smooth=True)
            self.add_quad(ring_t[s], ring_t[s2], ring_cap[s2], ring_cap[s], cap_col or col, smooth=False)
        top_c = base_pt + Vector((0.0, 0.0, height + 0.06))
        for s in range(sides):
            s2 = (s + 1) % sides
            self.add_tri(top_c, ring_cap[s], ring_cap[s2], cap_col or col, smooth=False)

    def add_box(self, center, u_dir, v_dir, w_dir, hu, hv, hw, col):
        """Oriented box centred at center with half-extents hu, hv, hw."""
        pts = []
        for su in (-1, 1):
            for sv in (-1, 1):
                for sw in (-1, 1):
                    pts.append(center + u_dir * (su * hu) + v_dir * (sv * hv) + w_dir * (sw * hw))
        # indices: 0:(---) 1:(--+) 2:(-+-) 3:(-++) 4:(+--) 5:(+-+) 6:(++-) 7:(+++)
        faces = [
            (0, 2, 6, 4),  # -w
            (1, 5, 7, 3),  # +w
            (0, 4, 5, 1),  # -v
            (2, 3, 7, 6),  # +v
            (0, 1, 3, 2),  # -u
            (4, 6, 7, 5),  # +u
        ]
        for a, b, c, d in faces:
            self.add_quad(pts[a], pts[b], pts[c], pts[d], col, smooth=False)

    def to_object(self, material, parent=None):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-4)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        mesh.materials.append(material)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if parent is not None:
            obj.parent = parent
        return obj


def build_section(i, root_obj, stone_mat, glow_mat):
    name = f"ramp_{i:02d}"
    body = Builder(name)
    glow = Builder(f"{name}_glow")

    u0 = i / SECTIONS
    u1 = (i + 1) / SECTIONS

    # 1. Bevelled stone ramp deck profile (radius, dy from y_at(u))
    # Walkable flat top from INNER+0.08 to OUTER-0.08 at exact dy = 0.0,
    # with subtle 0.04 m bevelled curbs, sloped stone fascia, and tapered underside.
    profile = [
        (INNER + 0.06, 0.000),      # 0: inner walkable edge
        (INNER + 0.70, 0.000),      # 1: inner-mid
        (INNER + 1.30, 0.000),      # 2: outer-mid
        (OUTER - 0.06, 0.000),      # 3: outer walkable edge
        (OUTER + 0.03, -0.035),     # 4: outer bevelled lip
        (OUTER + 0.03, -0.150),     # 5: outer stone fascia
        (OUTER - 0.08, -THICK),     # 6: outer underside bevel
        (INNER + 0.08, -THICK),     # 7: inner underside bevel
        (INNER - 0.03, -0.150),     # 8: inner stone fascia
        (INNER - 0.03, -0.035),     # 9: inner bevelled lip
    ]
    P = len(profile)
    rings = []
    for k in range(ANG_STEPS + 1):
        u = u0 + (u1 - u0) * (k / ANG_STEPS)
        y = y_at(u)
        rings.append([bpt(u, r, y + dy) for (r, dy) in profile])

    for k in range(ANG_STEPS):
        r0, r1 = rings[k], rings[k + 1]
        # Subtle alternating sandstone paver bands along the spiral
        paver_col = STONE_A if ((i * ANG_STEPS + k) // 2) % 2 == 0 else STONE_B
        for p in range(P):
            p2 = (p + 1) % P
            if p in (0, 1, 2):
                col = paver_col
                sm = False
            elif p in (3, 9):
                col = STONE_CURB
                sm = False
            elif p in (4, 5, 7, 8):
                col = STONE_SIDE
                sm = True
            else:
                col = STONE_UNDER
                sm = True
            body.add_quad(r0[p], r1[p], r1[p2], r0[p2], col, smooth=sm)

    # End caps for each section (so sections look solid as they rise up)
    for end_idx, flip in ((0, False), (ANG_STEPS, True)):
        rg = rings[end_idx]
        mid = Vector((0.0, 0.0, 0.0))
        for v in rg:
            mid += v
        mid /= P
        for p in range(P):
            p2 = (p + 1) % P
            if flip:
                body.add_tri(mid, rg[p2], rg[p], STONE_SIDE, smooth=False)
            else:
                body.add_tri(mid, rg[p], rg[p2], STONE_SIDE, smooth=False)

    # 2. Curved timber edge stringers along outer & inner rim just below the bevel
    outer_str = [bpt(u0 + (u1 - u0) * (k / ANG_STEPS), OUTER + 0.06, y_at(u0 + (u1 - u0) * (k / ANG_STEPS)) - 0.14) for k in range(ANG_STEPS + 1)]
    inner_str = [bpt(u0 + (u1 - u0) * (k / ANG_STEPS), INNER - 0.05, y_at(u0 + (u1 - u0) * (k / ANG_STEPS)) - 0.14) for k in range(ANG_STEPS + 1)]
    body.add_tube(outer_str, 0.065, 6, TIMBER_DARK, smooth=True, cap=True)
    body.add_tube(inner_str, 0.055, 6, TIMBER_DARK, smooth=True, cap=True)

    # 3. Carved stone & timber corbel brackets underneath the outer edge (3 per section)
    for b in range(3):
        ub = u0 + (u1 - u0) * ((b + 0.5) / 3.0)
        rad_v = b_radial(ub)
        tan_v = b_tangent(ub)
        up_v = Vector((0.0, 0.0, 1.0))
        c = bpt(ub, OUTER - 0.35, y_at(ub) - THICK - 0.14)
        body.add_box(c, rad_v, tan_v, up_v, 0.34, 0.11, 0.15, STONE_SIDE)

    # 4. Smooth continuous curved handrails (outer + inner)
    outer_rail = [bpt(u0 + (u1 - u0) * (k / ANG_STEPS), OUTER + 0.16, y_at(u0 + (u1 - u0) * (k / ANG_STEPS)) + 0.82) for k in range(ANG_STEPS + 1)]
    inner_rail = [bpt(u0 + (u1 - u0) * (k / ANG_STEPS), INNER - 0.14, y_at(u0 + (u1 - u0) * (k / ANG_STEPS)) + 0.66) for k in range(ANG_STEPS + 1)]
    body.add_tube(outer_rail, 0.062, 8, TIMBER_LIGHT, smooth=True, cap=True)
    body.add_tube(inner_rail, 0.052, 6, TIMBER, smooth=True, cap=True)

    # 5. Bevelled timber posts along outer edge + inner support brackets
    n_posts = 4
    post_us = [u0 + (u1 - u0) * ((k + 0.5) / n_posts) for k in range(n_posts)]
    for idx, pu in enumerate(post_us):
        base = bpt(pu, OUTER + 0.14, y_at(pu) - 0.12)
        h = 1.04 if idx == 1 else 0.98
        body.add_post(base, h, 0.085, 0.072, 6, TIMBER_DARK, cap_col=TIMBER_LIGHT)

    # Inner handrail posts (2 per section)
    for k in range(2):
        pu = u0 + (u1 - u0) * ((k + 0.5) / 2.0)
        base = bpt(pu, INNER - 0.12, y_at(pu) - 0.10)
        body.add_post(base, 0.78, 0.065, 0.055, 6, TIMBER_DARK, cap_col=TIMBER)

    # 6. Graceful catenary-sagging nautical rope between outer posts
    rope_spans = [u0] + post_us + [u1]
    for s_idx in range(len(rope_spans) - 1):
        ra = rope_spans[s_idx]
        rb = rope_spans[s_idx + 1]
        pts = []
        sub = 4
        for j in range(sub + 1):
            t = j / sub
            u = ra + (rb - ra) * t
            sag = -0.10 * 4.0 * t * (1.0 - t)
            pts.append(bpt(u, OUTER + 0.15, y_at(u) + 0.46 + sag))
        body.add_tube(pts, 0.036, 6, ROPE, smooth=True, cap=False)

    # 7. Cosy post-top lantern on post #1 (iron frame in body, glowing core in glow)
    lu = post_us[1]
    l_base = bpt(lu, OUTER + 0.14, y_at(lu) + 0.98)
    rad_v = b_radial(lu)
    tan_v = b_tangent(lu)
    up_v = Vector((0.0, 0.0, 1.0))
    body.add_box(l_base + up_v * 0.04, rad_v, tan_v, up_v, 0.12, 0.12, 0.035, IRON)
    body.add_box(l_base + up_v * 0.30, rad_v, tan_v, up_v, 0.14, 0.14, 0.04, IRON)
    body.add_post(l_base + up_v * 0.34, 0.06, 0.07, 0.02, 6, IRON)
    # Glowing lantern core
    glow.add_post(l_base + up_v * 0.07, 0.20, 0.085, 0.085, 6, GLOW, cap_col=GLOW)

    # Subtle glowing guide studs inset along outer curb (high-contrast guidance)
    for k in range(3):
        su = u0 + (u1 - u0) * ((k + 0.5) / 3.0)
        sc = bpt(su, OUTER - 0.18, y_at(su) + 0.015)
        glow.add_box(sc, b_radial(su), b_tangent(su), up_v, 0.065, 0.11, 0.018, GLOW)

    body_obj = body.to_object(stone_mat, parent=root_obj)
    glow.to_object(glow_mat, parent=body_obj)


def sanitize_glb(path):
    """Ensure clean glTF metadata (generator='Octoventure', no extras/copyright leaks)."""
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
    bin_off = 20 + jlen
    bin_chunk = data[bin_off:]
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad = (4 - (len(js) % 4)) % 4
    js += b" " * pad
    total = 12 + 8 + len(js) + len(bin_chunk)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + bin_chunk
    with open(path, "wb") as f:
        f.write(out)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    stone_mat = bpy.data.materials.new("RampStone")
    stone_mat.use_nodes = True
    bsdf = stone_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        vcol = stone_mat.node_tree.nodes.new("ShaderNodeVertexColor")
        vcol.layer_name = "Col"
        stone_mat.node_tree.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.88

    glow_mat = bpy.data.materials.new("RampGlow")
    glow_mat.use_nodes = True
    gbsdf = glow_mat.node_tree.nodes.get("Principled BSDF")
    if gbsdf:
        gbsdf.inputs["Base Color"].default_value = (1.0, 0.88, 0.46, 1.0)
        gbsdf.inputs["Emission Color"].default_value = (1.0, 0.86, 0.42, 1.0)
        gbsdf.inputs["Emission Strength"].default_value = 1.0
        gbsdf.inputs["Roughness"].default_value = 0.35

    root = bpy.data.objects.new("lighthouse_ramp", None)
    bpy.context.scene.collection.objects.link(root)

    for i in range(SECTIONS):
        build_section(i, root, stone_mat, glow_mat)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_vertex_color="MATERIAL",
        export_all_vertex_colors=True,
        export_materials="EXPORT",
        export_extras=False,
    )
    sanitize_glb(OUT)

    total_tris = sum(
        sum(len(p.vertices) - 2 for p in obj.data.polygons)
        for obj in bpy.data.objects
        if obj.type == "MESH"
    )
    sz = os.path.getsize(OUT)
    print(f"Exported {OUT}: {sz} bytes, {total_tris} triangles")


if __name__ == "__main__":
    main()
