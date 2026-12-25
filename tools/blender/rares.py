"""Build soft-toon rare find models for Octoventure -> src/assets/models/rares.glb"""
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

    def cyl(self, rt, rb, h, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, seg=6):
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=rb, radius2=rt, depth=h)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def ball(self, r, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, sx=1, sy=1, sz=1, seg=7, rings=4):
        vs = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz), (sx, sy, sz))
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

# 1. rare_shell (cradling shell for pearl)
b = Builder("rare_shell")
b.ball(0.16, 0xf3dcc9, 0, 0.08, 0, sx=0.9, sy=0.5, sz=0.75, seg=7, rings=4)
b.finish()

# 2. rare_pearl
b = Builder("rare_pearl")
b.ball(0.072, 0xfff8ee, 0, 0, 0, seg=6, rings=4)
b.finish()

# 3. rare_frog (cute glowing green tree frog)
b = Builder("rare_frog")
b.ball(0.11, 0x8dffb0, 0, 0.08, 0, sx=1.15, sy=0.72, sz=1.35, seg=7, rings=4)
for sx in (-1, 1):
    b.ball(0.024, 0x142018, sx*0.045, 0.13, 0.085, seg=5, rings=3)
    b.ball(0.04, 0x76eb9a, sx*0.1, 0.04, -0.05, sx=0.7, sy=0.6, sz=1.2, seg=5, rings=3)
b.finish()

# 4. rare_bloom_stem, 5. rare_bloom_petal, 6. rare_bloom_bud
b = Builder("rare_bloom_stem")
b.cyl(0.018, 0.026, 0.2, 0x6aaa48, 0, 0.1, 0, seg=5)
b.ball(0.045, 0x6aaa48, 0.04, 0.08, 0, rz=-0.4, sx=1.4, sy=0.35, sz=0.7, seg=5, rings=3)
b.finish()

b = Builder("rare_bloom_petal")
for i in range(5):
    a = i * 2 * math.pi / 5.0
    b.ball(0.052, 0xff8fb0, math.cos(a)*0.065, 0, math.sin(a)*0.065, ry=-a, sx=1.35, sy=0.35, sz=0.85, seg=5, rings=3)
b.ball(0.036, 0xffe066, 0, 0.012, 0, seg=5, rings=3)
b.finish()

b = Builder("rare_bloom_bud")
b.ball(0.06, 0xff8fb0, 0, 0, 0, sx=0.9, sy=1.15, sz=0.9, seg=6, rings=4)
b.finish()

# 7. rare_crab (cute pale moonrace ghost crab)
b = Builder("rare_crab")
b.ball(0.11, 0xf6f1e6, 0, 0.05, 0, sx=1.15, sy=0.45, sz=0.9, seg=7, rings=4)
for sx in (-1, 1):
    b.ball(0.022, 0x142018, sx*0.04, 0.09, 0.07, seg=5, rings=3)
    b.ball(0.032, 0xf0e7d6, sx*0.13, 0.04, 0.05, sx=1.2, sy=0.5, sz=0.7, seg=4, rings=3)
b.finish()

# 8. rare_mushroom (cute fairy-ring toadstool)
b = Builder("rare_mushroom")
b.cyl(0.014, 0.02, 0.11, 0xf4f0e4, 0, 0.055, 0, seg=5)
b.ball(0.072, 0xd45a68, 0, 0.115, 0, sx=1.0, sy=0.48, sz=1.0, seg=7, rings=4)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/rares.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
