#!/usr/bin/env python3
"""
Patch ONLY land_0_7 (West sea cave mouth at x=-730, z=560) and land_8_7 (East sea cave mouth
at x=+730, z=600) in the shipped src/assets/models/landscape.glb.

All other 88 land tiles, 46 land LODs, 16 mountain sectors, and 16 mountain LODs are preserved
bit-for-bit from the input GLB.

Usage:
  blender --background --python tools/blender/patch_sea_cave_mouths.py -- \
    --in src/assets/models/landscape.glb --out src/assets/models/landscape.glb
"""

import argparse
import json
import math
import os
import struct
import sys
import tempfile

import bpy
import bmesh


# Cave mouth specs (must match src/world/seaCaveSpots.js)
MOUTHS = {
    "land_0_7": {
        "x0": -900.0, "z0": 500.0, "step": 10.0, "n": 20,
        "cx": -730.0, "cz": 560.0, "dir_x": -1.0,  # inward is -X, ocean is +X
    },
    "land_8_7": {
        "x0": 700.0, "z0": 500.0, "step": 10.0, "n": 20,
        "cx": 730.0, "cz": 600.0, "dir_x": 1.0,    # inward is +X, ocean is -X
    },
}


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def lerp(a, b, t):
    return a + (b - a) * t


def srgb_to_linear_rgb(r, g, b):
    def lin(c):
        c = clamp(c, 0.0, 1.0)
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def linear_to_srgb(c):
    c = clamp(c, 0.0, 1.0)
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055


def hash2(x, y):
    n = math.sin(x * 127.1 + y * 311.7) * 43758.5453123
    return n - math.floor(n)


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, total_len = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "Not a valid GLB"
    j_len, j_type = struct.unpack_from("<II", data, 12)
    assert j_type == 0x4E4F534A
    gltf = json.loads(data[20:20 + j_len].decode("utf-8"))
    b_off = 20 + j_len
    b_len, b_type = struct.unpack_from("<II", data, b_off)
    assert b_type == 0x004E4942
    bin_data = data[b_off + 8:b_off + 8 + b_len]
    return gltf, bin_data


def read_accessor(gltf, bin_data, acc_idx):
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    cnt = acc["count"]
    ctype = acc["type"]
    comp = acc["componentType"]
    comp_n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[ctype]
    fmt_c = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}[comp]
    sz = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[comp]
    vals = struct.unpack_from(f"<{cnt * comp_n}{fmt_c}", bin_data, off)
    if acc.get("normalized"):
        div = 255.0 if comp == 5121 else (65535.0 if comp == 5123 else 1.0)
        vals = tuple(v / div for v in vals)
    if comp_n == 1:
        return list(vals)
    return [vals[i:i + comp_n] for i in range(0, len(vals), comp_n)]


def rock_arch_color(x, y, z, depth_in):
    """Coastal cliff rock colour matching Octoventure's toon terrain palette, darkening into the cave throat."""
    n = (hash2(math.floor(x * 0.5), math.floor(z * 0.5)) - 0.5) * 0.08
    # Coastal cliff grey-slate (linear -> sRGB approx 0.42, 0.44, 0.47)
    r, g, b = 0.42 + n, 0.44 + n, 0.47 + n
    # Wet dark waterline band
    wet = math.exp(-((y - 0.1) / 1.1) ** 2)
    r *= (1.0 - 0.32 * wet)
    g *= (1.0 - 0.25 * wet)
    b *= (1.0 - 0.18 * wet)
    # Darken smoothly into the rocky throat so it reads as a deep sea cave even from afar
    dk = clamp(depth_in / 7.0, 0.0, 1.0)
    r = lerp(r, 0.11, dk * 0.85)
    g = lerp(g, 0.16, dk * 0.80)
    b = lerp(b, 0.23, dk * 0.72)
    return (clamp(r, 0.04, 0.95), clamp(g, 0.05, 0.95), clamp(b, 0.07, 0.95))


def build_patched_tile_mesh(name, orig_pos, orig_col, orig_idx, spec):
    """
    Build a watertight patched tile mesh in Blender:
    - Preserves all grid vertices outside the 2x2 mouth patch (and stitches seamlessly to the 8 boundary vertices).
    - Raises flanking cliff shoulders slightly for a dramatic coastal headland look.
    - Carves a half-submerged rocky arch mouth opening into the cliff at (cx, cz), with a short dark
      rocky throat overlapping sea_crystal_cave.glb.
    - Places arch overhang vertices FIRST and regular grid vertices LAST so landscapeModel.js's
      extractHeightGrid() always records the submerged entrance channel floor height!
    """
    x0, z0, step, n = spec["x0"], spec["z0"], spec["step"], spec["n"]
    stride = n + 1
    cx, cz, dir_x = spec["cx"], spec["cz"], spec["dir_x"]

    # Map original grid vertices by (ix, iz)
    grid_y = {}
    grid_col_srgb = {}
    for i, p in enumerate(orig_pos):
        ix = round((p[0] - x0) / step)
        iz = round((p[2] - z0) / step)
        if 0 <= ix <= n and 0 <= iz <= n:
            grid_y[(ix, iz)] = p[1]
            c = orig_col[i]
            # orig_col in glTF COLOR_0 is linear RGB(A) normalized 0..1; convert to sRGB for our helper
            grid_col_srgb[(ix, iz)] = (linear_to_srgb(c[0]), linear_to_srgb(c[1]), linear_to_srgb(c[2]))

    icx = round((cx - x0) / step)      # 17 for West (-730), 3 for East (+730)
    icz = round((cz - z0) / step)      # 6 for West (560), 10 for East (600)
    in_step = int(round(dir_x))        # -1 for West, +1 for East
    out_step = -in_step                # +1 for West (ocean), -1 for East (ocean)

    # 1) Sculpt flanking coastal cliff shoulders & submerged approach channel on the grid
    # Approach seabed channel (ocean side of mouth)
    grid_y[(icx + out_step, icz)] = -2.45
    grid_y[(icx, icz)] = -2.60
    # Uphill roof ridge directly above the arch
    grid_y[(icx + in_step, icz)] = max(grid_y[(icx + in_step, icz)], 6.6)
    grid_col_srgb[(icx + in_step, icz)] = (0.43, 0.45, 0.48)

    # Flanking rocky headland shoulders at z = cz +- 10 and cz +- 20
    for dz_i, lift_in, lift_mid in ((-1, 3.8, 2.8), (1, 3.8, 2.8), (-2, 1.8, 1.1), (2, 1.8, 1.1)):
        for dx_i, lift in ((in_step, lift_in), (0, lift_mid)):
            k = (icx + dx_i, icz + dz_i)
            if k in grid_y:
                grid_y[k] += lift
                # Tint shoulder rockier
                oc = grid_col_srgb[k]
                grid_col_srgb[k] = (lerp(oc[0], 0.44, 0.65), lerp(oc[1], 0.45, 0.65), lerp(oc[2], 0.47, 0.65))

    # 2) Build sculpted 3D rocky arch & throat vertices FIRST (before grid vertices!)
    # Local coords: u = inward distance from cx along dir_x (0 at mouth, +8 inside throat, -10 oceanward)
    #               v = lateral offset from cz (-10 .. +10)
    arch_verts = []
    arch_cols = []
    arch_faces = []

    # Arch cross-section profile (11 points around the opening from left floor -> arch crown -> right floor)
    # Opening: half_w = 4.6m, crown = +4.8m, floor = -2.6m
    n_arch = 10  # 11 vertices: 0=left-floor, 1..9=arch curve, 10=right-floor
    half_w = 4.65
    crown_y = 4.85
    floor_y = -2.60

    def arch_ring_pts(u, flare=1.0, rock_jitter=0.35):
        pts = []
        for k in range(n_arch + 1):
            t = k / n_arch  # 0 (v=-hw, floor) -> 0.5 (v=0, crown) -> 1 (v=+hw, floor)
            ang = math.pi * (1.0 - t)  # pi -> 0
            ca, sa = math.cos(ang), math.sin(ang)
            v = ca * half_w * flare
            if k == 0 or k == n_arch:
                y = floor_y
            else:
                # Arch starts at floor_y and rises to crown_y
                y = floor_y + (crown_y - floor_y) * (sa ** 0.72) * flare
            # Subtle organic rock roughness
            jit = (hash2(u * 1.7 + k * 3.1, v * 1.3) - 0.5) * rock_jitter
            if 0 < k < n_arch:
                y += jit * 0.7
                v += ca * jit * 0.6
            wx = cx + dir_x * u
            wz = cz + v
            pts.append((wx, y, wz))
        return pts

    # 4 rings going inward along the arch throat: u = -1.5 (outer rocky lip), 0.5, 4.0, 8.5 (deep throat overlap)
    ring_us = [(-1.5, 1.06, 0.45), (0.5, 1.0, 0.35), (4.0, 0.96, 0.30), (8.5, 0.94, 0.25)]
    ring_starts = []
    for u, flare, jit in ring_us:
        rs = len(arch_verts)
        ring_starts.append(rs)
        for wx, wy, wz in arch_ring_pts(u, flare, jit):
            arch_verts.append((wx, wy, wz))
            arch_cols.append(rock_arch_color(wx, wy, wz, max(0.0, u + 1.5)))

    # Connect throat rings (inward-facing rock tunnel walls + floor strip)
    for ri in range(len(ring_starts) - 1):
        r0, r1 = ring_starts[ri], ring_starts[ri + 1]
        for k in range(n_arch):
            if dir_x < 0:
                arch_faces.append((r0 + k, r0 + k + 1, r1 + k + 1, r1 + k))
            else:
                arch_faces.append((r0 + k, r1 + k, r1 + k + 1, r0 + k + 1))
        # Submerged floor connecting left-floor (0) to right-floor (n_arch)
        if dir_x < 0:
            arch_faces.append((r0 + n_arch, r0 + 0, r1 + 0, r1 + n_arch))
        else:
            arch_faces.append((r0 + 0, r0 + n_arch, r1 + n_arch, r1 + 0))

    # Back cap at u = 8.5 (dark rock plug behind the throat, behind where interior renders — never visible
    # once interior loads because interior tunnel sits at s = -3.5..+44; only prevents void peek from >70m!)
    # Wait: DON'T cap at u=8.5, because when interior IS loaded, a cap at u=8.5 would block the tunnel!
    # Instead, leave u=8.5 open — at >70m from the ocean, the dark 10m-deep curved throat already looks completely dark!

    # Sculpted rocky brow / cliff-face collar wrapping from outer arch lip (ring_starts[0])
    # to the 8 boundary grid vertices of the 2x2 carved patch!
    # First, add an outer brow ridge ring slightly proud of the cliff face for chunky toon rock silhouette
    brow_start = len(arch_verts)
    for k in range(n_arch + 1):
        t = k / n_arch
        ang = math.pi * (1.0 - t)
        ca, sa = math.cos(ang), math.sin(ang)
        # Transition smoothly from inner arch lip toward the 20m x 20m surrounding cliff frame
        v = ca * (half_w + 2.6)
        u = lerp(2.0, -3.5, abs(ca))
        if k == 0 or k == n_arch:
            y = -1.6
        else:
            y = -0.8 + (crown_y + 2.8) * (sa ** 0.65)
        jit = (hash2(k * 7.3, cz * 0.1) - 0.5) * 0.65
        wx = cx + dir_x * (u + jit * 0.4)
        wz = cz + v + ca * jit * 0.5
        wy = y + jit * 0.5
        arch_verts.append((wx, wy, wz))
        arch_cols.append(rock_arch_color(wx, wy, wz, 0.0))

    # Stitch outer arch lip (ring_starts[0]) to brow ring (brow_start) — front-facing rocky arch face!
    r_lip = ring_starts[0]
    for k in range(n_arch):
        if dir_x < 0:
            arch_faces.append((r_lip + k, brow_start + k, brow_start + k + 1, r_lip + k + 1))
        else:
            arch_faces.append((r_lip + k, r_lip + k + 1, brow_start + k + 1, brow_start + k))

    # 3) Append the 21x21 regular grid vertices LAST so extractHeightGrid() gets exact grid heights!
    grid_base = len(arch_verts)
    all_verts = list(arch_verts)
    all_cols = list(arch_cols)
    for iz in range(stride):
        for ix in range(stride):
            wx = x0 + ix * step
            wz = z0 + iz * step
            all_verts.append((wx, grid_y[(ix, iz)], wz))
            all_cols.append(grid_col_srgb[(ix, iz)])

    def gv(ix, iz):
        return grid_base + iz * stride + ix

    # 4) Rebuild tile grid triangles, skipping ONLY the 4 quads inside the 2x2 mouth patch
    all_faces = list(arch_faces)
    patch_x0 = min(icx + in_step, icx + out_step)
    patch_x1 = max(icx + in_step, icx + out_step)
    patch_z0 = icz - 1
    patch_z1 = icz + 1

    for iz in range(n):
        for ix in range(n):
            if patch_x0 <= ix < patch_x1 and patch_z0 <= iz < patch_z1:
                continue  # replaced by sculpted 3D arch!
            a = gv(ix, iz)
            b = gv(ix + 1, iz)
            d = gv(ix, iz + 1)
            e = gv(ix + 1, iz + 1)
            # Same b-d diagonal triangulation as landscape.py
            all_faces.append((a, d, b))
            all_faces.append((b, d, e))

    # 5) Stitch brow ring + arch floor seamlessly to the 8 boundary grid vertices of the 2x2 patch!
    # Boundary vertices around the 2x2 patch:
    #   Left-ocean  : (icx + out_step, icz - 1)   [v = -10, u = -10]
    #   Mid-ocean   : (icx + out_step, icz)       [v = 0,   u = -10]  (submerged channel!)
    #   Right-ocean : (icx + out_step, icz + 1)   [v = +10, u = -10]
    #   Left-mid    : (icx,            icz - 1)   [v = -10, u = 0]
    #   Right-mid   : (icx,            icz + 1)   [v = +10, u = 0]
    #   Left-in     : (icx + in_step,  icz - 1)   [v = -10, u = +10]
    #   Mid-in      : (icx + in_step,  icz)       [v = 0,   u = +10]  (cliff ridge above arch!)
    #   Right-in    : (icx + in_step,  icz + 1)   [v = +10, u = +10]
    g_lo = gv(icx + out_step, icz - 1)
    g_mo = gv(icx + out_step, icz)
    g_ro = gv(icx + out_step, icz + 1)
    g_lm = gv(icx, icz - 1)
    g_rm = gv(icx, icz + 1)
    g_li = gv(icx + in_step, icz - 1)
    g_mi = gv(icx + in_step, icz)
    g_ri = gv(icx + in_step, icz + 1)

    def add_oriented_tri(p0, p1, p2):
        if dir_x < 0:
            all_faces.append((p0, p1, p2))
        else:
            all_faces.append((p0, p2, p1))

    # Stitch brow ring (k = 0..10, from left v=-hw to crown v=0 to right v=+hw) to upper/side cliff frame:
    # k=0..2 -> g_lm, k=2..3 -> g_li, k=3..7 -> g_mi, k=7..8 -> g_ri, k=8..10 -> g_rm
    # Fan triangles along the brow ring so EVERY edge is shared (watertight!)
    brow_anchors = [g_lm, g_lm, g_li, g_mi, g_mi, g_mi, g_mi, g_ri, g_rm, g_rm]
    for k in range(n_arch):
        add_oriented_tri(brow_start + k, brow_anchors[k], brow_start + k + 1)
    # Fill corners between adjacent anchors
    add_oriented_tri(brow_start + 2, g_lm, g_li)
    add_oriented_tri(brow_start + 3, g_li, g_mi)
    add_oriented_tri(brow_start + 7, g_mi, g_ri)
    add_oriented_tri(brow_start + 8, g_ri, g_rm)

    # Stitch ocean-side seabed & flanking shore slopes from (g_lo, g_mo, g_ro) to (g_lm, brow_0, lip_0, lip_10, brow_10, g_rm)
    # Left bank: g_lo - g_lm - brow_0 - lip_0 - g_mo
    add_oriented_tri(g_lo, g_lm, brow_start + 0)
    add_oriented_tri(g_lo, brow_start + 0, r_lip + 0)
    add_oriented_tri(g_lo, r_lip + 0, g_mo)
    # Submerged channel floor right in front of the arch, passing through gv(icx, icz) so
    # extractHeightGrid() records the exact submerged floor (-2.6 m) at the mouth centre!
    g_mc = gv(icx, icz)
    add_oriented_tri(g_mo, r_lip + 0, g_mc)
    add_oriented_tri(g_mo, g_mc, r_lip + n_arch)
    add_oriented_tri(g_mc, r_lip + 0, r_lip + n_arch)
    # Right bank: g_mo - lip_10 - brow_10 - g_rm - g_ro
    add_oriented_tri(g_mo, r_lip + n_arch, g_ro)
    add_oriented_tri(g_ro, r_lip + n_arch, brow_start + n_arch)
    add_oriented_tri(g_ro, brow_start + n_arch, g_rm)

    # Build Blender mesh & export to temporary GLB to get clean triangulated glTF buffers
    me = bpy.data.meshes.new(name)
    bverts = [(v[0], -v[2], v[1]) for v in all_verts]
    me.from_pydata(bverts, [], all_faces)
    me.update()

    col_attr = me.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for i, c in enumerate(all_cols):
        col_attr.data[i].color = srgb_to_linear_rgb(c[0], c[1], c[2])
    me.color_attributes.active_color = col_attr
    me.color_attributes.render_color_index = 0

    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def splice_patched_meshes(orig_path, patch_glb_path, out_path, patched_names):
    """Splice ONLY the patched meshes from patch_glb_path into orig_path, preserving every other mesh bit-for-bit."""
    gltf, bin_orig = read_glb(orig_path)
    p_gltf, bin_patch = read_glb(patch_glb_path)

    # Build map of patched mesh data by name
    patch_by_name = {}
    for m in p_gltf["meshes"]:
        name = m["name"]
        if name in patched_names:
            prim = m["primitives"][0]
            pos = read_accessor(p_gltf, bin_patch, prim["attributes"]["POSITION"])
            col = read_accessor(p_gltf, bin_patch, prim["attributes"]["COLOR_0"])
            idx = read_accessor(p_gltf, bin_patch, prim["indices"])
            patch_by_name[name] = (pos, col, idx)

    assert len(patch_by_name) == len(patched_names), f"Missing patched meshes: {set(patched_names) - set(patch_by_name)}"

    # Rebuild GLB binary buffer: copy untouched accessors verbatim; replace patched mesh accessors
    old_accs = gltf["accessors"]
    old_bvs = gltf["bufferViews"]

    # Find which accessor indices belong to patched meshes
    patched_mesh_map = {}
    for mi, m in enumerate(gltf["meshes"]):
        mname = m.get("name", "")
        if mname in patch_by_name:
            patched_mesh_map[mi] = mname

    # Also match via node names if mesh name differs
    for node in gltf.get("nodes", []):
        nname = node.get("name", "")
        if nname in patch_by_name and "mesh" in node:
            patched_mesh_map[node["mesh"]] = nname

    assert len(patched_mesh_map) == len(patched_names), f"Could not locate {patched_names} in original GLB"

    new_bin = bytearray()
    new_bvs = []
    idx_dedup = {}

    def pad4():
        rem = len(new_bin) & 3
        if rem:
            new_bin.extend(b"\x00" * (4 - rem))

    def append_bv(raw_bytes, target=None, dedup=False):
        if dedup:
            key = (target, raw_bytes)
            if key in idx_dedup:
                return idx_dedup[key]
        pad4()
        off = len(new_bin)
        new_bin.extend(raw_bytes)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        bi = len(new_bvs)
        new_bvs.append(bv)
        if dedup:
            idx_dedup[(target, raw_bytes)] = bi
        return bi

    # Identify index accessors for dedup
    index_accs = set()
    for m in gltf["meshes"]:
        for p in m.get("primitives", []):
            if "indices" in p:
                index_accs.add(p["indices"])

    # Copy all existing accessors verbatim first
    new_accs = []
    for ai, acc in enumerate(old_accs):
        acc_copy = dict(acc)
        bv_i = acc_copy.get("bufferView")
        if bv_i is not None:
            obv = old_bvs[bv_i]
            start = obv.get("byteOffset", 0) + acc_copy.get("byteOffset", 0)
            comp = acc_copy["componentType"]
            ctype = acc_copy["type"]
            cnt = acc_copy["count"]
            comp_n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[ctype]
            comp_sz = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[comp]
            raw = bin_orig[start:start + cnt * comp_n * comp_sz]
            acc_copy.pop("byteOffset", None)
            acc_copy["bufferView"] = append_bv(raw, target=obv.get("target"), dedup=(ai in index_accs))
        new_accs.append(acc_copy)

    # Replace primitives of ONLY the patched meshes with new accessors
    for mi, mname in patched_mesh_map.items():
        pos, col, idx = patch_by_name[mname]
        # POSITION (float32 VEC3)
        pos_raw = b"".join(struct.pack("<3f", p[0], p[1], p[2]) for p in pos)
        pmin = [min(p[c] for p in pos) for c in range(3)]
        pmax = [max(p[c] for p in pos) for c in range(3)]
        pos_acc_i = len(new_accs)
        new_accs.append({
            "bufferView": append_bv(pos_raw, target=34962),
            "componentType": 5126,
            "count": len(pos),
            "type": "VEC3",
            "min": pmin,
            "max": pmax,
        })
        # COLOR_0 (uint8 normalized VEC4)
        col_bytes = bytearray()
        for c in col:
            r = clamp(int(round(c[0] * 255.0)), 0, 255)
            g = clamp(int(round(c[1] * 255.0)), 0, 255)
            b = clamp(int(round(c[2] * 255.0)), 0, 255)
            a = clamp(int(round((c[3] if len(c) > 3 else 1.0) * 255.0)), 0, 255)
            col_bytes.extend((r, g, b, a))
        col_acc_i = len(new_accs)
        new_accs.append({
            "bufferView": append_bv(bytes(col_bytes), target=34962),
            "componentType": 5121,
            "normalized": True,
            "count": len(col),
            "type": "VEC4",
        })
        # INDICES (uint16 SCALAR)
        max_i = max(idx) if idx else 0
        if max_i < 65536:
            idx_raw = struct.pack(f"<{len(idx)}H", *idx)
            idx_comp = 5123
        else:
            idx_raw = struct.pack(f"<{len(idx)}I", *idx)
            idx_comp = 5125
        idx_acc_i = len(new_accs)
        new_accs.append({
            "bufferView": append_bv(idx_raw, target=34963, dedup=True),
            "componentType": idx_comp,
            "count": len(idx),
            "type": "SCALAR",
        })

        prim = gltf["meshes"][mi]["primitives"][0]
        prim["attributes"] = {"POSITION": pos_acc_i, "COLOR_0": col_acc_i}
        prim["indices"] = idx_acc_i

    pad4()
    gltf["asset"] = {"version": "2.0", "generator": "Octoventure"}