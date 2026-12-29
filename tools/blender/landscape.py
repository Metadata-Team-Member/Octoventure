"""
Blender 4.5 script to sculpt the entire Octoventure landscape and mountain ranges.
Reads exported WorldData(45) heightfield tiles from --heights and exports a compact,
chunked, LOD-equipped GLB to --out (src/assets/models/landscape.glb).

Usage:
  node tools/blender/export_world_heights.mjs /tmp/octo_heightfield
  blender -b --python tools/blender/landscape.py -- --heights /tmp/octo_heightfield --out src/assets/models/landscape.glb
"""
import argparse
import json
import math
import os
import struct
import sys

import bpy
import bmesh
from mathutils import Vector, noise


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(e0, e1, x):
    if e0 == e1:
        return 0.0 if x < e0 else 1.0
    t = clamp((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def linear_to_srgb(c):
    c = clamp(c, 0.0, 1.0)
    if c <= 0.0031308:
        return c * 12.92
    return 1.055 * (c ** (1.0 / 2.4)) - 0.055


def hex_srgb(h):
    return (((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0)


def fbm2(x, z, octaves=3, seed_off=0.0):
    val = 0.0
    amp = 0.5
    freq = 1.0
    for _ in range(octaves):
        val += amp * noise.noise(Vector((x * freq + seed_off, z * freq - seed_off * 0.7, 1.37)))
        freq *= 2.03
        amp *= 0.5
    return val


def ridged2(x, z, octaves=4, seed_off=0.0):
    val = 0.0
    amp = 0.55
    freq = 1.0
    weight = 1.0
    for _ in range(octaves):
        n = noise.noise(Vector((x * freq + seed_off, z * freq + seed_off * 0.6, 2.71)))
        sig = 1.0 - abs(n)
        sig = sig * sig * weight
        weight = clamp(sig * 1.8, 0.15, 1.0)
        val += sig * amp
        freq *= 2.08
        amp *= 0.48
    return val


# ---------------- Land micro-sculpting (deterministic by world (x, z) so tile edges match 100%) ----------------
def land_sculpt_delta(x, z, h, mask_f, biome_name, type_name, meta):
    if mask_f <= 0.001:
        return 0.0
    rock = meta["rock"]
    edge = meta["edge"]
    eo = max(edge["west"] - x, x - edge["east"], edge["north"] - z)

    # Uluru red-rock strata & fluted ribs
    dx_r = (x - rock["x"]) / rock["rx"]
    dz_r = (z - rock["z"]) / rock["rz"]
    rr = math.hypot(dx_r, dz_r)
    if rr < 1.08 and h > 4.0:
        strata = math.sin(h * 1.65 + fbm2(x * 0.03, z * 0.03, 2, 11.0) * 1.4) * 0.45
        flute = (ridged2(x * 0.045, z * 0.045, 2, 5.2) - 0.5) * 0.9
        return (strata + flute) * smoothstep(1.08, 0.72, rr) * mask_f

    # Outer foothills: sculpted rocky ridges & erosion gullies rising toward the mountains
    if eo > 28.0:
        fk = smoothstep(28.0, 140.0, eo)
        ridge = (ridged2(x * 0.011, z * 0.011, 3, 23.0) - 0.45) * 3.8
        gully = fbm2(x * 0.025, z * 0.025, 2, 41.0) * 1.4
        # Keep snowmelt headwaters corridor gently incised
        cm = meta.get("creekMelt")
        if cm:
            dc = math.hypot(x - cm["x"], z - cm["z"])
            if dc < 55.0:
                fk *= smoothstep(18.0, 55.0, dc)
        return (ridge + gully) * fk * mask_f

    # Biome-specific subtle micro-detail on playable land (kept gentle so props & gameplay stay clean)
    if biome_name in ("dunes", "beach"):
        # Wind-rippled sand ridges running roughly east-west along the coast
        ripple = math.sin(z * 0.24 + fbm2(x * 0.02, z * 0.02, 2, 3.1) * 3.2) * 0.22
        return ripple * mask_f
    if biome_name == "headland" or type_name == "headland":
        crag = (ridged2(x * 0.035, z * 0.035, 2, 7.7) - 0.45) * 0.55
        return crag * mask_f
    if biome_name in ("bush", "rainforest"):
        swell = fbm2(x * 0.035, z * 0.035, 2, 13.4) * 0.32
        return swell * mask_f
    if biome_name in ("desert", "wasteland"):
        ridge = (ridged2(x * 0.028, z * 0.028, 2, 19.1) - 0.45) * 0.34
        return ridge * mask_f
    if biome_name in ("farm", "suburb", "town"):
        swell = fbm2(x * 0.025, z * 0.025, 2, 29.3) * 0.14
        return swell * mask_f
    return fbm2(x * 0.03, z * 0.03, 2, 37.0) * 0.12 * mask_f


def shade_land_color(x, z, h, slope, curv, base_rgb, biome_name, type_name, meta):
    r, g, b = base_rgb
    edge = meta["edge"]
    eo = max(edge["west"] - x, x - edge["east"], edge["north"] - z)

    # Colour-blind-friendly toon value contrast:
    # Steep slopes -> cooler dark slate rock-face contrast
    if slope > 0.28 and type_name not in ("road", "paving", "sand", "wet"):
        rk = smoothstep(0.28, 0.72, slope)
        if type_name == "redrock" or biome_name == "desert":
            rock_c = hex_srgb(0x7c341c)
        elif eo > 20.0:
            rock_c = hex_srgb(0x4c5872)
        else:
            rock_c = hex_srgb(0x555c68)
        r = lerp(r, rock_c[0], rk * 0.65)
        g = lerp(g, rock_c[1], rk * 0.65)
        b = lerp(b, rock_c[2], rk * 0.65)

    # Foothill snowline & scree transition near high northern/side ranges
    if eo > 20.0:
        snow_n = fbm2(x * 0.018, z * 0.018, 2, 71.0) * 5.0
        # Snow dips lower around northern river headwaters
        cm = meta.get("creekMelt")
        melt_boost = 0.0
        if cm:
            dc = math.hypot(x - cm["x"], z - cm["z"])
            melt_boost = 7.0 * (1.0 - smoothstep(10.0, 95.0, dc))
        snow_h = 28.0 + snow_n - melt_boost
        if h > snow_h - 4.0 and slope < 0.72:
            sk = smoothstep(snow_h - 4.0, snow_h + 4.5, h) * (1.0 - smoothstep(0.48, 0.75, slope))
            snow_c = hex_srgb(0xf3f5fa) if curv >= -0.02 else hex_srgb(0xd4dff0)
            r = lerp(r, snow_c[0], sk)
            g = lerp(g, snow_c[1], sk)
            b = lerp(b, snow_c[2], sk)

    # Uluru sandstone horizontal banding (high value contrast)
    if type_name == "redrock" and h > 3.5:
        band = 0.88 + 0.18 * math.sin(h * 1.45)
        r *= band
        g *= band * 0.96
        b *= band * 0.92

    # Crisp toon directional + cavity/crest shading (boosts 3D readability & value separation)
    # Convex crests slightly warmer/brighter, concave gullies slightly darker/cooler
    tone = 1.0 + clamp(curv * 0.55, -0.14, 0.12)
    r *= tone
    g *= tone
    b *= (tone * (1.03 if curv < -0.04 else 0.99))

    # Keep roads crisp & distinct in value
    if type_name == "road":
        r, g, b = lerp(r, 0.30, 0.25), lerp(g, 0.31, 0.25), lerp(b, 0.35, 0.25)

    return (clamp(r, 0.0, 1.0), clamp(g, 0.0, 1.0), clamp(b, 0.0, 1.0))


# ---------------- Sculpted Mountain Ranges ----------------
def mountain_height_and_color(x, z, border_h_fn, meta):
    """
    Computes genuine sculpted alpine mountain height & toon vertex color for (x, z)
    outside the playable land border (x < -880, x > 880, or z < -880).
    Seamlessly blends into border_h_fn(x, z) along the inner edge (d = 0..45m).
    """
    edge = meta["edge"]
    # Signed distance past the -880 / +880 / -880 inner mountain skirt
    dx_w = max(0.0, -880.0 - x)
    dx_e = max(0.0, x - 880.0)
    dz_n = max(0.0, -880.0 - z)
    d_in = max(dx_w, dx_e, dz_n)
    # Combine corner distance smoothly so NW and NE corners form dramatic massifs
    d_corner = math.hypot(max(dx_w, dx_e), dz_n)
    d = lerp(d_in, d_corner, 0.45)

    # Taper down at the far south coastal ends (z > 650 -> headlands plunging toward the sea)
    south_taper = 1.0 - smoothstep(520.0, 1020.0, z)
    # Outer back-slope envelope so mountains look like real ranges rather than vertical walls
    rise = smoothstep(0.0, 175.0, d)
    crest_env = smoothstep(0.0, 230.0, d) * (1.0 - 0.32 * smoothstep(330.0, 460.0, d))

    # Multi-scale ridged multifractal geology: primary spine + secondary spurs + erosion gullies
    # Domain warp for natural curved ridgelines
    wx = x + fbm2(x * 0.0032, z * 0.0032, 2, 101.0) * 68.0
    wz = z + fbm2(x * 0.0032, z * 0.0032, 2, 207.0) * 68.0

    primary_ridge = ridged2(wx * 0.0036, wz * 0.0036, 4, 17.0)
    spur_ridge = ridged2(wx * 0.0085, wz * 0.0085, 3, 53.0)
    gully = fbm2(wx * 0.017, wz * 0.017, 2, 89.0)

    # North range is the grand alpine wall; west & east ranges are dramatic flanking cordilleras
    is_north = smoothstep(-760.0, -960.0, z)
    max_peak = lerp(168.0, 238.0, is_north) * (0.35 + 0.65 * south_taper)

    mtn_h = max_peak * crest_env * (0.32 + 0.68 * primary_ridge)
    mtn_h += 38.0 * rise * (spur_ridge - 0.35) * (0.4 + 0.6 * south_taper)
    mtn_h += 12.0 * rise * gully

    # Glacial snowmelt cirque behind the northern river headwaters (creekMelt)
    cm = meta.get("creekMelt")
    cirque_k = 0.0
    if cm and z < -840.0:
        # Amphitheatre valley centered on creekMelt.x, z = -960, flanked by two towering snow shoulders
        dx_c = (x - cm["x"]) / 85.0
        dz_c = (z - (-965.0)) / 95.0
        rc = math.hypot(dx_c, dz_c)
        if rc < 1.6:
            # Carve a smooth U-shaped glacial bowl in the center, boost shoulders on either side
            bowl = 1.0 - smoothstep(0.15, 0.95, rc)
            mtn_h = lerp(mtn_h, 52.0 + 36.0 * smoothstep(-880.0, -1060.0, z), bowl * 0.68)
            cirque_k = bowl
            shoulder = smoothstep(0.55, 1.0, abs(dx_c)) * (1.0 - smoothstep(1.1, 1.65, rc))
            mtn_h += 34.0 * shoulder * rise

    base_h = border_h_fn(x, z)
    # Seamless stitch at the inner seam (d = 0..45m)
    blend = smoothstep(0.0, 48.0, d)
    h = lerp(base_h, base_h * 0.55 + mtn_h, blend)
    return h, d, cirque_k, south_taper


def mountain_vertex_color(x, z, h, slope, curv, d, cirque_k, south_taper):
    # Foothill alpine grass -> dry scree -> dark slate cliff -> bright snow cap
    foothill_c = hex_srgb(0x879976)
    scree_c = hex_srgb(0xa098b0)
    rock_lit = hex_srgb(0x7282a0)
    rock_dark = hex_srgb(0x515f7c)
    snow_lit = hex_srgb(0xf6f7fc)
    snow_shad = hex_srgb(0xcfdbf0)

    # Elevation bands with organic noise modulation
    n_var = fbm2(x * 0.011, z * 0.011, 2, 313.0) * 18.0
    # Start at foothill olive-sage near the inner seam, transition to scree then slate rock
    k_scree = smoothstep(26.0, 62.0, h + n_var * 0.6)
    k_rock = smoothstep(55.0, 108.0, h + n_var * 0.8)

    r = lerp(foothill_c[0], scree_c[0], k_scree)
    g = lerp(foothill_c[1], scree_c[1], k_scree)
    b = lerp(foothill_c[2], scree_c[2], k_scree)

    # Steep rock faces show crisp dark slate crags at any elevation above 22m
    cliff_k = smoothstep(0.36, 0.72, slope) * smoothstep(18.0, 45.0, h)
    rock_k = max(k_rock * 0.75, cliff_k)
    # Darken crevices (negative curvature), brighten sunlit ridges
    crag_c = rock_dark if curv < -0.04 else rock_lit
    r = lerp(r, crag_c[0], rock_k)
    g = lerp(g, crag_c[1], rock_k)
    b = lerp(b, crag_c[2], rock_k)

    # Natural snowline: lower on the northern range & inside the glacial snowmelt cirque,
    # higher toward the sunny southern coastal headlands; steep cliffs shed snow!
    is_north = smoothstep(-500.0, -900.0, z)
    snowline = lerp(118.0, 74.0, is_north) - 24.0 * cirque_k + 32.0 * (1.0 - south_taper) + n_var
    # Snow accumulates deeper in concave gullies (curv < 0)
    snowline += clamp(curv * 35.0, -14.0, 14.0)
    snow_slope_keep = 1.0 - smoothstep(0.56, 0.82, slope)
    snow_k = smoothstep(snowline - 10.0, snowline + 14.0, h) * snow_slope_keep
    if snow_k > 0.001:
        sc = snow_shad if curv < -0.02 else snow_lit
        r = lerp(r, sc[0], snow_k)
        g = lerp(g, sc[1], snow_k)
        b = lerp(b, sc[2], snow_k)

    # Directional toon shading & subtle valley AO
    tone = 1.0 + clamp(curv * 0.6, -0.18, 0.14)
    return (clamp(r * tone, 0.0, 1.0), clamp(g * tone, 0.0, 1.0), clamp(b * tone, 0.0, 1.0))


def make_grid_object(name, nx, nz, xs, zs, hs, cols, mat):
    """
    Build a Blender mesh object from an (nx+1) x (nz+1) grid in Three.js (x, y, z) coords.
    Maps (wx, wy, wz) -> Blender (wx, -wz, wy) so export_yup=True outputs exact (wx, wy, wz).
    Triangulates every quad along the b-d diagonal: (a, d, b) and (b, d, e).
    """
    stride = nx + 1
    bm = bmesh.new()
    verts = []
    for iz in range(nz + 1):
        for ix in range(nx + 1):
            i = iz * stride + ix
            v = bm.verts.new((xs[i], -zs[i], hs[i]))
            verts.append(v)
    bm.verts.ensure_lookup_table()

    for iz in range(nz):
        for ix in range(nx):
            a = iz * stride + ix
            b = a + 1
            d = a + stride
            e = d + 1
            # Two triangles per quad, b-d diagonal, CCW upward normal
            bm.faces.new((verts[a], verts[d], verts[b]))
            bm.faces.new((verts[b], verts[d], verts[e]))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    # Vertex color attribute (BYTE_COLOR on POINT domain -> compact glTF COLOR_0)
    ca = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    flat = [0.0] * (len(verts) * 4)
    for i, (r, g, b_c) in enumerate(cols):
        o = i * 4
        # Blender BYTE_COLOR stores linear RGBA floats via foreach_set; glTF exporter encodes linear
        flat[o] = srgb_to_linear(r)
        flat[o + 1] = srgb_to_linear(g)
        flat[o + 2] = srgb_to_linear(b_c)
        flat[o + 3] = 1.0
    ca.data.foreach_set("color", flat)

    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------- Compact GLB Post-Processor ----------------
def optimize_glb(path):
    """
    1. Cleans metadata (removes Blender version / paths -> privacy safe).
    2. Packs COLOR_0 from UNSIGNED_SHORT (8 B/vert) to UNSIGNED_BYTE (4 B/vert).
    3. Deduplicates identical INDICES bufferViews across all grid tiles (~1 MB saved!).
    """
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
    bin_in = data[b_off + 8:b_off + 8 + b_len]

    # 1. Privacy-clean asset metadata
    gltf["asset"] = {"version": "2.0", "generator": "Octoventure"}
    gltf.pop("extras", None)

    accessors = gltf.get("accessors", [])
    old_bvs = gltf.get("bufferViews", [])

    # Identify which accessors are COLOR_0 and which are indices
    color_accs = set()
    index_accs = set()
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                index_accs.add(p["indices"])
            c_idx = p.get("attributes", {}).get("COLOR_0")
            if c_idx is not None:
                color_accs.add(c_idx)

    # Rebuild binary buffer with deduplicated indices and uint8 COLOR_0
    new_bin = bytearray()
    new_bvs = []
    idx_dedup = {}  # bytes -> new bufferView index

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
        offset = len(new_bin)
        new_bin.extend(raw_bytes)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        bv_idx = len(new_bvs)
        new_bvs.append(bv)
        if dedup:
            idx_dedup[(target, raw_bytes)] = bv_idx
        return bv_idx

    for ai, acc in enumerate(accessors):
        bv_i = acc.get("bufferView")
        if bv_i is None:
            continue
        obv = old_bvs[bv_i]
        start = obv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        comp = acc["componentType"]
        ctype = acc["type"]
        cnt = acc["count"]
        comp_n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[ctype]
        comp_sz = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[comp]
        byte_len = cnt * comp_n * comp_sz
        raw = bin_in[start:start + byte_len]
        target = obv.get("target")

        if ai in color_accs and comp == 5123:
            # Convert normalized UNSIGNED_SHORT -> normalized UNSIGNED_BYTE
            shorts = struct.unpack("<%dH" % (cnt * comp_n), raw)
            raw = bytes((v * 255 + 32768) // 65535 for v in shorts)
            acc["componentType"] = 5121
            acc["normalized"] = True
            acc.pop("byteOffset", None)
            acc["bufferView"] = append_bv(raw, target=target, dedup=False)
        elif ai in index_accs:
            acc.pop("byteOffset", None)
            acc["bufferView"] = append_bv(raw, target=target, dedup=True)
        else:
            acc.pop("byteOffset", None)
            acc["bufferView"] = append_bv(raw, target=target, dedup=False)

    pad4()
    gltf["bufferViews"] = new_bvs
    gltf["buffers"] = [{"byteLength": len(new_bin)}]

    j_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(j_bytes) & 3:
        j_bytes += b" "

    total = 12 + 8 + len(j_bytes) + 8 + len(new_bin)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(j_bytes), 0x4E4F534A))
        f.write(j_bytes)
        f.write(struct.pack("<II", len(new_bin), 0x004E4942))
        f.write(new_bin)


def grid_slope_curvature(hs, nx, nz, dx, dz, ix, iz):
    stride = nx + 1
    left, right = max(0, ix - 1), min(nx, ix + 1)
    up, down = max(0, iz - 1), min(nz, iz + 1)
    hl = hs[iz * stride + left]
    hr = hs[iz * stride + right]
    hu = hs[up * stride + ix]
    hd = hs[down * stride + ix]
    gx = (hr - hl) / ((right - left) * dx)
    gz = (hd - hu) / ((down - up) * dz)
    h = hs[iz * stride + ix]
    curv = (2.0 * h - hl - hr) / dx + (2.0 * h - hu - hd) / dz
    return math.hypot(gx, gz), curv


def make_lod_object(name, nx, nz, factor, xs, zs, hs, cols, mat):
    ids = [
        iz * (nx + 1) + ix
        for iz in range(0, nz + 1, factor)
        for ix in range(0, nx + 1, factor)
    ]
    return make_grid_object(
        name, nx // factor, nz // factor,
        [xs[i] for i in ids], [zs[i] for i in ids],
        [hs[i] for i in ids], [cols[i] for i in ids], mat,
    )


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--heights", default="/tmp/octo_heightfield")
    repo_root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    default_out = os.path.join(repo_root, "src", "assets", "models", "landscape.glb")
    ap.add_argument("--out", default=default_out, help="Output GLB path (default: src/assets/models/landscape.glb)")
    args = ap.parse_args(argv)

    with open(os.path.join(args.heights, "meta.json"), "r", encoding="utf-8") as f:
        meta = json.load(f)

    bpy.ops.wm.read_factory_settings(use_empty=True)

    mat = bpy.data.materials.new("TerrainToon")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.95
        bsdf.inputs["Specular IOR Level"].default_value = 0.0

    type_names = meta["typeNames"]
    biome_names = meta["biomeNames"]
    tile_size = meta["tileSize"]
    x_min = meta["xMin"]
    z_min = meta["zMin"]
    nx_tiles = meta["nxTiles"]
    nz_tiles = meta["nzTiles"]

    # Load all 90 tiles and apply deterministic Blender land sculpting
    tile_data = {}
    for t in meta["tiles"]:
        tx, tz, x0, z0, step, n = t["tx"], t["tz"], t["x0"], t["z0"], t["step"], t["n"]
        stride = n + 1
        cnt = stride * stride
        base = os.path.join(args.heights, f"tile_{tx}_{tz}")
        with open(base + ".h.f32", "rb") as f:
            hs = list(struct.unpack(f"<{cnt}f", f.read()))
        with open(base + ".c.u8", "rb") as f:
            cb = f.read()
        with open(base + ".m.u8", "rb") as f:
            mb = f.read()
        with open(base + ".b.u8", "rb") as f:
            bb = f.read()
        with open(base + ".t.u8", "rb") as f:
            tb = f.read()

        xs = [0.0] * cnt
        zs = [0.0] * cnt
        for iz in range(stride):
            for ix in range(stride):
                i = iz * stride + ix
                x = x0 + ix * step
                z = z0 + iz * step
                xs[i] = x
                zs[i] = z
                h = hs[i]
                hs[i] = h + land_sculpt_delta(
                    x, z, h, mb[i] / 255.0,
                    biome_names[bb[i]], type_names[tb[i]], meta,
                )
        tile_data[(tx, tz)] = {
            "info": t, "xs": xs, "zs": zs, "hs": hs,
            "cb": cb, "bb": bb, "tb": tb,
        }

    # Stitch finer tile edges to their coarser neighbours so different resolutions meet without cracks.
    original = {key: list(td["hs"]) for key, td in tile_data.items()}
    for key, td in tile_data.items():
        t = td["info"]
        tx, tz, step, n = t["tx"], t["tz"], t["step"], t["n"]
        stride = n + 1
        hs = td["hs"]
        for dx, dz in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nk = (tx + dx, tz + dz)
            if nk not in tile_data:
                continue
            nt = tile_data[nk]["info"]
            if nt["step"] <= step:
                continue
            ratio = int(round(nt["step"] / step))
            nh = original[nk]
            ns = nt["n"] + 1
            for k in range(n + 1):
                if dx:
                    ix = 0 if dx < 0 else n
                    iz = k
                    nix = nt["n"] if dx < 0 else 0
                else:
                    ix = k
                    iz = 0 if dz < 0 else n
                    niz = nt["n"] if dz < 0 else 0

                def neighbour(j):
                    if dx:
                        return nh[j * ns + nix]
                    return nh[niz * ns + j]

                lo = k // ratio
                rem = k % ratio
                if rem == 0:
                    value = neighbour(lo)
                else:
                    value = lerp(neighbour(lo), neighbour(lo + 1), rem / ratio)
                hs[iz * stride + ix] = value

    for key, td in sorted(tile_data.items()):
        t = td["info"]
        tx, tz, step, n = t["tx"], t["tz"], t["step"], t["n"]
        stride = n + 1
        xs, zs, hs = td["xs"], td["zs"], td["hs"]
        cb, bb, tb = td["cb"], td["bb"], td["tb"]
        cols = []
        for iz in range(stride):
            for ix in range(stride):
                i = iz * stride + ix
                slope, curv = grid_slope_curvature(hs, n, n, step, step, ix, iz)
                base_rgb = tuple(cb[i * 3 + c] / 255.0 for c in range(3))
                cols.append(shade_land_color(
                    xs[i], zs[i], hs[i], slope, curv, base_rgb,
                    biome_names[bb[i]], type_names[tb[i]], meta,
                ))
        td["cols"] = cols
        make_grid_object(f"land_{tx}_{tz}", n, n, xs, zs, hs, cols, mat)
        if step == 5:
            make_lod_object(f"land_lod_{tx}_{tz}", n, n, 4, xs, zs, hs, cols, mat)

    x_max = x_min + nx_tiles * tile_size
    z_max = z_min + nz_tiles * tile_size

    def border_h_fn(x, z):
        # Keep the upper edges just inside the last tile.
        x = clamp(x, x_min, x_max - 0.01)
        z = clamp(z, z_min, z_max - 0.01)
        tx = int((x - x_min) // tile_size)
        tz = int((z - z_min) // tile_size)
        td = tile_data[(tx, tz)]
        t = td["info"]
        n, step = t["n"], t["step"]
        fx = clamp((x - t["x0"]) / step, 0.0, float(n))
        fz = clamp((z - t["z0"]) / step, 0.0, float(n))
        ix = min(int(fx), n - 1)
        iz = min(int(fz), n - 1)
        u, v = fx - ix, fz - iz
        stride = n + 1
        hs = td["hs"]
        i = iz * stride + ix
        a, b = hs[i], hs[i + 1]
        d, e = hs[i + stride], hs[i + stride + 1]
        if u + v <= 1.0:
            return a + u * (b - a) + v * (d - a)
        return e + (1.0 - u) * (d - e) + (1.0 - v) * (b - e)

    sectors = []
    for side in ("w", "e"):
        for s in range(5):
            sx = -1320.0 if side == "w" else 880.0
            sz = -900.0 + s * 390.0
            sectors.append((f"{side}{s}", sx, sz, 440.0, 390.0, 20, 26))
    for s in range(6):
        sectors.append((f"n{s}", -1320.0 + s * 440.0, -1320.0, 440.0, 440.0, 26, 20))

    cache = {}

    def mountain_at(x, z):
        key = (x, z)
        if key not in cache:
            cache[key] = mountain_height_and_color(x, z, border_h_fn, meta)
        return cache[key]

    for sid, sx, sz, width, depth, nx, nz in sectors:
        # Each sector has a full grid and a half-resolution distant grid.
        for lod in (False, True):
            gx, gz = (nx // 2, nz // 2) if lod else (nx, nz)
            dx, dz = width / gx, depth / gz
            xs, zs, hs, params = [], [], [], []
            for iz in range(gz + 1):
                for ix in range(gx + 1):
                    x = sx + ix * dx
                    z = sz + iz * dz
                    h, d, cirque_k, south_taper = mountain_at(x, z)
                    xs.append(x)
                    zs.append(z)
                    hs.append(h)
                    params.append((d, cirque_k, south_taper))
            cols = []
            for iz in range(gz + 1):
                for ix in range(gx + 1):
                    i = iz * (gx + 1) + ix
                    slope, curv = grid_slope_curvature(hs, gx, gz, dx, dz, ix, iz)
                    d, cirque_k, south_taper = params[i]
                    cols.append(mountain_vertex_color(
                        xs[i], zs[i], hs[i], slope, curv, d, cirque_k, south_taper,
                    ))
            name = f"mtn_lod_{sid}" if lod else f"mtn_{sid}"
            make_grid_object(name, gx, gz, xs, zs, hs, cols, mat)

    out_dir = os.path.dirname(os.path.abspath(args.out))
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_normals=False,
        export_texcoords=False,
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_animations=False,
        export_extras=False,
    )
    optimize_glb(args.out)
    print(f"Exported {len(bpy.data.objects)} landscape objects to {args.out}")


if __name__ == "__main__":
    main()
