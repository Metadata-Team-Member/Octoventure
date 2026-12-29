"""Build soft-toon reef life & reef grotto props for Octoventure -> src/assets/models/reef_life.glb"""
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

    def ball(self, r, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, sx=1, sy=1, sz=1, seg=8, rings=5):
        vs = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz), (sx, sy, sz))
        self._paint(vs, col)

    def cyl(self, rt, rb, h, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, seg=7):
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=rb, radius2=rt, depth=h)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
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

# 1. turtle (cute soft-toon sea turtle matching reef.js proportions)
b = Builder("turtle")
b.ball(0.55, 0x2f7a52, 0, 0.04, 0, sx=1.25, sy=0.52, sz=1.52, seg=8, rings=5)   # shell dome
b.ball(0.46, 0x3b8f60, 0, 0.16, 0, sx=1.0,  sy=0.35, sz=1.22, seg=7, rings=4)   # shell scute ridge
b.ball(0.42, 0xd8c89c, 0, -0.09, 0, sx=1.06, sy=0.3,  sz=1.22, seg=7, rings=4)  # warm plastron belly
b.ball(0.26, 0x459a6a, 0, 0.08, 0.74, sx=0.92, sy=0.82, sz=1.12, seg=7, rings=4) # cute head
for sx in (-1, 1):
    b.ball(0.055, 0x162018, sx*0.14, 0.14, 0.92, seg=5, rings=3)                 # dark cute eyes
    b.ball(0.22, 0x3d8f62, sx*0.6, -0.02, 0.18, ry=sx*-0.35, sx=0.85, sy=0.2, sz=1.45, seg=6, rings=4) # front flippers
    b.ball(0.14, 0x3d8f62, sx*0.42, -0.04, -0.62, ry=sx*0.4, sx=0.65, sy=0.18, sz=1.0, seg=5, rings=3) # rear flippers
b.ball(0.11, 0x3d8f62, 0, 0.03, -0.82, sx=0.45, sy=0.75, sz=0.8, seg=5, rings=3) # tail
b.finish()

# 2. hatchling (cute tiny baby sea turtle for InstancedMesh)
b = Builder("hatchling")
b.ball(0.11, 0xffffff, 0, 0.01, 0, sx=1.1, sy=0.52, sz=1.35, seg=6, rings=4)
b.ball(0.055, 0xffffff, 0, 0.02, 0.15, sx=0.9, sy=0.8, sz=1.1, seg=5, rings=3)
for sx in (-1, 1):
    b.ball(0.05, 0xffffff, sx*0.12, 0.0, 0.04, ry=sx*-0.3, sx=0.8, sy=0.22, sz=1.35, seg=5, rings=3)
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

# 3. reef_coral (Porites boulder bommie: lumpy rounded mound with small lobes and short knobbly columns, white for material tinting)
b = Builder("reef_coral")
b.ball(0.40, 0xffffff, 0, -0.02, 0, sx=1.1, sy=0.8, sz=1.05, seg=8, rings=5)
for (r, x, y, z, sx, sy, sz) in [(0.20, 0.25, 0.12, 0.08, 1.0, 0.8, 1.0),
                                (0.18, -0.24, 0.10, -0.12, 1.0, 0.8, 1.0),
                                (0.16, -0.04, 0.24, 0.18, 1.0, 0.75, 1.0),
                                (0.14, 0.06, 0.20, -0.24, 1.0, 0.75, 1.0),
                                (0.12, 0.14, 0.26, 0.02, 0.9, 0.8, 0.9)]:
    b.ball(r, 0xffffff, x, y, z, sx, sy, sz, seg=6, rings=3)
b.finish()

# 4. reef_kelp (curved tapering kelp frond)
b = Builder("reef_kelp")
b.cyl(0.05, 0.075, 0.65, 0xffffff, 0, 0.32, 0, rz=0.06, seg=5)
b.cyl(0.025, 0.05, 0.6, 0xffffff, -0.05, 0.9, 0.02, rz=-0.1, seg=5)
b.finish()

# 5. reef_arch (organic grotto rock arch matching reef.js bounds)
b = Builder("reef_arch")
b.cyl(0.42, 0.52, 1.85, 0xffffff, -0.82, 0.92, 0, rz=-0.08, seg=6)
b.cyl(0.42, 0.52, 1.85, 0xffffff,  0.82, 0.92, 0, rz= 0.08, seg=6)
b.ball(0.62, 0xffffff, 0, 1.85, 0, sx=1.48, sy=0.72, sz=0.92, seg=6, rings=4)
b.ball(0.42, 0xffffff, -0.52, 1.62, 0.04, seg=5, rings=3)
b.ball(0.42, 0xffffff,  0.52, 1.62, 0.04, seg=5, rings=3)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/reef_life.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
