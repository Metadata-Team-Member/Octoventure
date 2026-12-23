"""Shared helpers for the Coralhaven Phase 2/3 drop-in props.

Used by tools/blender/coralhaven_npcs.py, coralhaven_chest.py and coralhaven_range.py.
Reuses the palette, material setup, export flags and underwater preview studio of
tools/blender/coralhaven_kit.py so every Coralhaven model shares one look.

Conventions (same as the kit):
  - Blender +Z up; glTF export_yup=True -> Three.js +Y up
  - pieces face -Y in Blender (-> +Z forward in Three.js)
  - origin at the ground contact point, centred
  - each piece is ONE named mesh object with flat material slots (no textures)
  - Glow* materials are the only glow ones; the game splits them into a glow mesh
"""
import importlib.util
import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("coralhaven_kit", os.path.join(_HERE, "coralhaven_kit.py"))
kit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kit)

srgb_to_linear = kit.srgb_to_linear
make_materials = kit.make_materials
clear_scene = kit.clear_scene
create_mesh_obj = kit.create_mesh_obj
tri_count = kit.tri_count
recalc = kit.recalc
finalize = kit.finalize


def _T(center, rot, scale=(1, 1, 1)):
    return (Matrix.Translation(Vector(center))
            @ Euler(rot, "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))


def _faces_of(verts):
    return list({f for v in verts if v.is_valid for f in v.link_faces})


def _finish(faces, mat_idx, smooth):
    for f in faces:
        if f.is_valid:
            f.material_index = mat_idx
            f.smooth = smooth


def ellipsoid(bm, center, radii, rot=(0, 0, 0), mat=0, seg=16, rings=10, smooth=True):
    res = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0,
                                   matrix=_T(center, rot, radii))
    fs = _faces_of(res["verts"])
    _finish(fs, mat, smooth)
    return fs


def box(bm, center, size, rot=(0, 0, 0), mat=0, bevel=0.0, segments=2, smooth=False):
    sx, sy, sz = size
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=_T(center, rot, size))
    verts = res["verts"]
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segments, affect="EDGES",
                        clamp_overlap=True, profile=0.7)
    fs = _faces_of(verts)
    _finish(fs, mat, smooth)
    return fs


def cone(bm, center, r_bottom, r_top, depth, rot=(0, 0, 0), mat=0, seg=12, smooth=True, caps=True):
    res = bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg,
                                radius1=r_bottom, radius2=r_top, depth=depth, matrix=_T(center, rot))
    fs = _faces_of(res["verts"])
    _finish(fs, mat, smooth)
    # keep the caps flat so rims stay crisp
    for f in fs:
        if len(f.verts) > 4:
            f.smooth = False
    return fs


def torus(bm, center, major, minor, rot=(0, 0, 0), mat=0, maj_seg=20, min_seg=8, smooth=True, scale=(1, 1, 1)):
    """Torus in the XY plane (axis Z) before rotation."""
    m = _T(center, rot, scale)
    verts = []
    for i in range(maj_seg):
        a = 2 * math.pi * i / maj_seg
        ring = []
        for j in range(min_seg):
            b = 2 * math.pi * j / min_seg
            r = major + minor * math.cos(b)
            p = Vector((r * math.cos(a), r * math.sin(a), minor * math.sin(b)))
            ring.append(bm.verts.new(m @ p))
        verts.append(ring)
    fs = []
    for i in range(maj_seg):
        for j in range(min_seg):
            i2 = (i + 1) % maj_seg
            j2 = (j + 1) % min_seg
            f = bm.faces.new((verts[i][j], verts[i2][j], verts[i2][j2], verts[i][j2]))
            fs.append(f)
    _finish(fs, mat, smooth)
    return fs


def tube(bm, pts, radii, seg=8, mat=0, smooth=True, up_hint=Vector((0, 1, 0)), cap=True, section=None):
    return kit.tube_along(bm, pts, radii, seg, mat_idx=mat, up_hint=up_hint, smooth=smooth,
                          section=section, cap=cap)


def lathe(bm, profile, seg=16, mat=0, smooth=True, cx=0.0, cy=0.0, r_fn=None, mat_fn=None,
          cap_bottom=True, cap_top=True):
    return kit.lathe(bm, profile, seg, mat_idx=mat, smooth=smooth, cx=cx, cy=cy, r_fn=r_fn,
                     mat_fn=mat_fn, cap_bottom=cap_bottom, cap_top=cap_top)


def curve_pts(fn, n):
    return [fn(i / n) for i in range(n + 1)]


def bezier(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append(tuple(u**3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t**3 * p3[k] for k in range(3)))
    return out


def lerp(a, b, t):
    return a + (b - a) * t


def drop_to_ground(bm):
    """Shift so the lowest vertex sits at z=0 and the footprint is centred on x/y."""
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zmin = min(v.co.z for v in bm.verts)
    dx = -(min(xs) + max(xs)) / 2
    dy = -(min(ys) + max(ys)) / 2
    for v in bm.verts:
        v.co.x += dx
        v.co.y += dy
        v.co.z -= zmin


def finish_piece(bm, obj, center=True):
    recalc(bm)
    if center:
        drop_to_ground(bm)
    finalize(bm, obj)
    return obj


def eyes(bm, M, cx, cy, cz, spacing, r=0.13, look=(0, -1), pupil=0.62):
    """Two big friendly toon eyes on the front (-Y) of a head. look unused (front is -Y)."""
    for s in (-1, 1):
        x = cx + s * spacing
        ellipsoid(bm, (x, cy, cz), (r, r * 0.72, r * 1.15), mat=M["Nacre"], seg=14, rings=9)
        ellipsoid(bm, (x + s * r * 0.05, cy - r * 0.50, cz - r * 0.05), (r * pupil, r * 0.42, r * pupil * 1.15),
                  mat=M["LimeDeep"], seg=12, rings=8)
        ellipsoid(bm, (x - r * 0.18, cy - r * 0.78, cz + r * 0.34), (r * 0.22, r * 0.14, r * 0.22),
                  mat=M["Nacre"], seg=8, rings=6)


def smile(bm, M, cx, cy, cz, w=0.16, depth=0.05, thick=0.018, mat="LimeDeep", n=8):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = cx - w + 2 * w * t
        z = cz - depth * math.sin(math.pi * t) * 1.0 + depth * 0.0
        pts.append((x, cy, z))
    tube(bm, pts, thick, seg=6, mat=M[mat])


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
        export_cameras=False,
        export_lights=False,
    )
    return out_path


def report(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    dims = tuple(max(getattr(v, a) for v in bb) - min(getattr(v, a) for v in bb) for a in "xyz")
    print(f"PIECE {o.name}: tris={tri_count(o)} verts={len(o.data.vertices)} "
          f"dims=({dims[0]:.2f}, {dims[1]:.2f}, {dims[2]:.2f}) zmin={min(v.z for v in bb):.3f}")


def studio():
    kit.setup_underwater_studio()
    kit.add_studio_floor()


def render(path, cam_pos, target, lens=50, res=(1200, 900)):
    kit.render_view(path, cam_pos, target, lens=lens, res=res)


def show_only(objs, visible):
    kit.show_only(objs, visible)
