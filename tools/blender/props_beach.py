"""Build soft-toon beach, nature & reef-city props for Octoventure -> src/assets/models/props_beach.glb"""
import math, os, bpy, bmesh
from mathutils import Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_col(h):
    return (srgb_to_lin(((h >> 16) & 255) / 255.0),
            srgb_to_lin(((h >> 8) & 255) / 255.0),
            srgb_to_lin((h & 255) / 255.0), 1.0)

class Builder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col_layer = self.bm.loops.layers.color.new("Col")

    def _paint(self, verts, col_hex):
        c = hex_col(col_hex)
        vset = set(verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                for l in f.loops:
                    l[self.col_layer] = c

    def _xform(self, verts, pos, rot=(0,0,0), scale=(1,1,1)):
        P = Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
        Pi = P.inverted()
        Mt = Matrix.Translation(pos) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        bmesh.ops.transform(self.bm, matrix=P @ Mt @ Pi, verts=verts)

    def box(self, w, h, d, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, bevel=0.0):
        vs = bmesh.ops.create_cube(self.bm, size=1.0)['verts']
        bmesh.ops.scale(self.bm, vec=(w, d, h), verts=vs)
        if bevel > 0:
            edges = list({e for v in vs for e in v.link_edges})
            r = bmesh.ops.bevel(self.bm, geom=edges, offset=min(bevel, min(w,h,d)*0.32), segments=1, affect='EDGES', clamp_overlap=True)
            vs = [v for v in (set(vs) | set(r.get('verts', []))) if v.is_valid]
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def cyl(self, rt, rb, h, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, seg=8):
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=rb, radius2=rt, depth=h)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def cone(self, r, h, col, x=0, y=0, z=0, seg=8, rx=0, ry=0, rz=0):
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=0.0, depth=h)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def ball(self, r, col, x=0, y=0, z=0, sx=1, sy=1, sz=1, seg=8, rings=5):
        vs = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)['verts']
        self._xform(vs, (x, y, z), (0,0,0), (sx, sy, sz))
        self._paint(vs, col)

    def hemi_cup(self, r, col, x=0, y=0, z=0, sx=1, sy=1, sz=1, seg=10, rings=4):
        # lower hemisphere bowl (open top)
        vs = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings*2, radius=r)['verts']
        del_v = [v for v in vs if v.co.z > 0.001]
        bmesh.ops.delete(self.bm, geom=del_v, context='VERTS')
        vs = [v for v in vs if v.is_valid]
        self._xform(vs, (x, y, z), (0,0,0), (sx, sy, sz))
        self._paint(vs, col)

    def finish(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.collection.objects.link(obj)
        mat = bpy.data.materials.new(self.name + "_mat")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        obj.data.materials.append(mat)
        return obj

# 1. hull (solid grounded boat hull on y=0, white outer hull for HUE_KINDS tinting + wood seats)
b = Builder("hull")
b.box(1.85, 0.62, 4.0, 0xffffff, 0, 0.32, 0, bevel=0.22)
b.cone(0.88, 1.65, 0xffffff, 0, 0.36, 2.75, seg=6, rx=math.pi/2)
b.box(1.65, 0.14, 3.9, 0x6d4a2e, 0, 0.62, -0.05)
b.box(1.68, 0.1, 0.38, 0x8a603e, 0, 0.72, 0.95)
b.box(1.68, 0.1, 0.38, 0x8a603e, 0, 0.72, -0.85)
b.finish()

# 2. umbrella (white canopy for HUE_KINDS tinting)
b = Builder("umbrella")
b.cyl(0.04, 0.045, 2.4, 0xcfcfcf, 0, 1.2, 0, seg=6)
b.cone(1.62, 0.72, 0xffffff, 0, 2.52, 0, seg=10)
b.ball(0.09, 0xffffff, 0, 2.9, 0, seg=6, rings=3)
b.finish()

# 3. towel (white for HUE_KINDS tinting)
b = Builder("towel")
b.box(1.9, 0.045, 1.0, 0xffffff, 0, 0.03, 0, bevel=0.015)
b.box(1.92, 0.05, 0.12, 0xeef4f8, 0, 0.032,  0.34)
b.box(1.92, 0.05, 0.12, 0xeef4f8, 0, 0.032, -0.34)
b.finish()

# 4. post
b = Builder("post")
b.cyl(0.07, 0.095, 1.1, 0x8a7a5a, 0, 0.55, 0, seg=6)
b.cyl(0.085, 0.085, 0.08, 0x746448, 0, 1.1, 0, seg=6)
b.finish()

# 5. crabpot
b = Builder("crabpot")
b.cyl(0.55, 0.6, 0.55, 0x5a4a38, 0, 0.28, 0, seg=8)
b.cyl(0.3, 0.55, 0.15, 0x3c3226, 0, 0.6, 0, seg=8)
b.finish()

# 6. cairn
b = Builder("cairn")
b.ball(0.6,  0x8a8984, 0,    0.35, 0,    1.2, 0.7, 1.2, seg=7, rings=4)
b.ball(0.42, 0x908f89, 0.05, 0.9,  0,    1.0, 0.7, 1.0, seg=7, rings=4)
b.ball(0.28, 0x95948e, 0,    1.3,  0.03, 1.0, 0.75, 1.0, seg=6, rings=3)
b.finish()

# 7. slab
b = Builder("slab")
b.ball(0.55, 0x77756f, -0.9, 0.3,  0,   1.0, 0.8, 1.0, seg=6, rings=4)
b.ball(0.5,  0x75736d,  0.9, 0.28, 0.1, 1.0, 0.8, 1.0, seg=6, rings=4)
b.box(2.8, 0.38, 2.0, 0x8c8a85, 0, 0.78, 0, ry=0.2, bevel=0.1)
b.finish()

# 8. hollowlog
b = Builder("hollowlog")
b.cyl(0.62, 0.64, 3.2, 0x6b4d33, 0, 0.62, 0, rz=math.pi/2, seg=9)
b.cyl(0.38, 0.38, 3.28, 0x1b130d, 0, 0.62, 0, rz=math.pi/2, seg=9)
b.finish()

# 9. log
b = Builder("log")
b.cyl(0.36, 0.38, 2.8, 0x7a5d44, 0, 0.3, 0, rz=math.pi/2, seg=9)
b.cyl(0.3,  0.3,  2.84, 0xc9a77a, 0, 0.3, 0, rz=math.pi/2, seg=9)
b.finish()

# 10. arch (reef rock arch)
b = Builder("arch")
b.ball(1.1,  0x8a8478, -2.2, 1.3, 0,    1.0, 1.7,  1.0, seg=7, rings=4)
b.ball(1.05, 0x837d72,  2.2, 1.3, 0,    1.0, 1.7,  1.0, seg=7, rings=4)
b.ball(1.0,  0x8f897d,  0,   3.1, 0,    3.0, 0.75, 1.0, seg=8, rings=4)
b.ball(0.6,  0x9a9488, -1.6, 2.7, 0.1,  1.0, 1.0,  1.0, seg=6, rings=3)
b.ball(0.6,  0x948e82,  1.6, 2.7, -0.1, 1.0, 1.0,  1.0, seg=6, rings=3)
b.finish()


def _tube3(b, p0, p1, r0, r1, sides, c0, c1=None, cap1=True):
    """Tapered tube between two points given in Three.js coords (y up)."""
    from mathutils import Vector as V
    P = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    a = P @ V(p0)
    c = P @ V(p1)
    d = c - a
    L = d.length or 1.0
    rot = d.to_track_quat('Z', 'Y')
    n0 = len(b.bm.verts)
    res = bmesh.ops.create_cone(b.bm, cap_ends=True, cap_tris=True, segments=sides, radius1=r0, radius2=r1, depth=L)
    vs = res['verts']
    bmesh.ops.transform(b.bm, matrix=Matrix.Translation((a + c) / 2) @ rot.to_matrix().to_4x4(), verts=vs)
    b._paint(vs, c0)
    if c1 is not None and c1 != c0:
        cc = hex_col(c1)
        for f in b.bm.faces:
            if all(v in set(vs) for v in f.verts):
                for l in f.loops:
                    if (l.vert.co - c).length < (l.vert.co - a).length:
                        l[b.col_layer] = cc

# 11. coralhead (reef coral head: Porites boulder base with a staghorn thicket, finger-coral lobes, a brain dome,
#     a leather-coral cap, a mushroom-coral disc and a slender sea whip)
b = Builder("coralhead")
b.ball(0.9,  0xd98a72,  0,    0.35,  0,    1.3, 0.5, 1.2, seg=7, rings=4)
b.ball(0.5,  0xc47a66, -0.55, 0.45, -0.35, 1.0, 0.8, 1.0, seg=6, rings=3)
# brain dome (massive coral) on the left, with a lighter crown
b.ball(0.5,  0xe0b85a, -0.62, 0.72, 0.28, 1.05, 0.72, 1.0, seg=7, rings=4)
b.ball(0.34, 0xf2d27a, -0.62, 0.98, 0.28, 1.0, 0.45, 0.95, seg=6, rings=3)
# finger coral (Porites cylindrica) cluster on the right: blunt upright fingers
for (x, z, h, rr) in [(0.72, 0.18, 0.62, 0.13), (0.95, -0.05, 0.48, 0.11), (0.58, -0.18, 0.42, 0.11),
                      (0.82, 0.42, 0.4, 0.1), (1.05, 0.22, 0.34, 0.09)]:
    _tube3(b, (x, 0.45, z), (x + 0.05, 0.45 + h, z - 0.03), rr, rr * 0.85, 4, 0xb07ae0, 0xd2a8f0)
# staghorn (Acropora) thicket in the middle: tapering branches that fork, pale tips
for (x, z, dx, dz, h) in [(0.0, 0.05, 0.25, 0.1, 1.05), (-0.15, -0.2, -0.2, -0.3, 0.9), (0.18, -0.25, 0.3, -0.35, 0.95)]:
    top = (x + dx, 0.5 + h, z + dz)
    mid = (x + dx * 0.45, 0.5 + h * 0.5, z + dz * 0.45)
    _tube3(b, (x, 0.45, z), mid, 0.12, 0.085, 4, 0xff8a7a, 0xffa58f)
    _tube3(b, mid, top, 0.085, 0.04, 4, 0xffa58f, 0xffd2c4)
    for s in (-1, 1):
        f = (top[0] + s * 0.26 - dz * 0.3, top[1] + 0.36, top[2] + s * 0.12 + dx * 0.3)
        _tube3(b, top, f, 0.055, 0.022, 3, 0xffa58f, 0xffe0d4)
# leather coral (Sarcophyton) at the front: a short stout stalk under a thin, wavy-edged fleshy cap
_tube3(b, (0.05, 0.42, 0.62), (0.02, 0.66, 0.66), 0.15, 0.19, 5, 0xd8b27a, 0xe6c894)
b.ball(0.36, 0xe9c27e, 0.02, 0.68, 0.66, sx=1.0, sy=0.16, sz=0.9, seg=8, rings=3)
b.ball(0.30, 0xf3d79a, 0.02, 0.71, 0.66, sx=1.0, sy=0.10, sz=0.9, seg=8, rings=2)
# mushroom coral (Fungia) lying on the base at the front right: a low oval disc
b.ball(0.24, 0x8fd0b8, 0.62, 0.50, 0.62, sx=1.25, sy=0.22, sz=0.85, seg=7, rings=3)
b.ball(0.08, 0xb8e6d4, 0.62, 0.55, 0.62, sx=1.6, sy=0.25, sz=0.6, seg=5, rings=2)
# sea whip (gorgonian): one long, thin, gently curving rod rising behind the staghorn
whip = [(-0.95, 0.40, -0.30), (-1.02, 0.95, -0.36), (-0.98, 1.50, -0.46), (-0.86, 2.00, -0.52)]
for i in range(3):
    _tube3(b, whip[i], whip[i + 1], 0.042 - i * 0.009, 0.033 - i * 0.009, 3, 0xe0607a, 0xf08aa0)
b.finish()


out = os.path.join(os.getcwd(), "src/assets/models/props_beach.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
