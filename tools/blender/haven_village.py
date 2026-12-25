"""Build soft-toon Coralhaven reef-wall dressing & village shopkeeper critters -> src/assets/models/haven_village.glb"""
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

    def cone(self, r, h, col, x=0, y=0, z=0, seg=6, rx=0, ry=0, rz=0):
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=0.0, depth=h)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def ball(self, r, col, x=0, y=0, z=0, sx=1, sy=1, sz=1, seg=7, rings=4):
        vs = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)['verts']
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

# 1. reef_shelf (unit 1x1x1 beveled sandstone ledge, scaled & tinted per shelf)
b = Builder("reef_shelf")
b.box(1.0, 1.0, 1.0, 0xffffff, 0, 0, 0, bevel=0.08)
b.finish()

# 2. reef_plate (scalloped table coral platter, white for per-tier tinting)
b = Builder("reef_plate")
b.cyl(2.15, 2.45, 0.32, 0xffffff, 0, 0, 0, seg=8)
b.finish()

# 3. reef_sponge (soft organic tube sponge)
b = Builder("reef_sponge")
b.ball(1.15, 0xffffff, 0, 0, 0, sx=0.35, sy=1.55, sz=0.7, seg=6, rings=4)
b.finish()

# 4. reef_kelp_blade (unit 1m tall wavy kelp ribbon, scaled & tinted per blade)
b = Builder("reef_kelp_blade")
b.box(0.28, 0.52, 0.55, 0xffffff, 0, -0.24, 0, rz=0.05)
b.box(0.22, 0.52, 0.46, 0xffffff, -0.04, 0.24, 0, rz=-0.07)
b.finish()

# 5. keeper_crab (cute village stall crab with eye stalks & pincers)
b = Builder("keeper_crab")
b.ball(0.16, 0xf0a06a, 0, 1.02, 0.28, sx=1.12, sy=0.82, sz=0.95, seg=7, rings=4)
for side in (-1, 1):
    b.cyl(0.02, 0.02, 0.16, 0xf0a06a, side*0.07, 1.18, 0.3, seg=5)
    b.ball(0.045, 0xf7fbff, side*0.08, 1.28, 0.32, seg=5, rings=3)
    b.ball(0.022, 0x1a1208, side*0.09, 1.29, 0.36, seg=4, rings=3)
    b.ball(0.055, 0xf0a06a, side*0.2, 1.02, 0.36, sx=0.8, sy=0.7, sz=1.2, seg=5, rings=3)
b.finish()

# 6. keeper_fish (cute village stall reef fish)
b = Builder("keeper_fish")
b.ball(0.14, 0x6ec8e0, 0, 1.05, 0.3, sx=1.5, sy=0.85, sz=0.7, seg=7, rings=4)
b.cone(0.085, 0.17, 0x6ec8e0, 0, 1.05, 0.08, seg=5, rx=math.pi/2)
b.ball(0.036, 0xf7fbff, 0.08, 1.1, 0.4, seg=5, rings=3)
b.ball(0.018, 0x1a1208, 0.09, 1.11, 0.43, seg=4, rings=3)
b.finish()

# 7. keeper_seahorse (cute village stall seahorse)
b = Builder("keeper_seahorse")
b.ball(0.12, 0xe07a9a, 0, 1.12, 0.26, sx=0.8, sy=1.4, sz=0.8, seg=7, rings=4)
b.ball(0.06, 0xe07a9a, 0, 1.16, 0.38, sx=0.7, sy=0.7, sz=1.4, seg=5, rings=3)
b.ball(0.032, 0xf7fbff, 0.05, 1.24, 0.32, seg=5, rings=3)
b.ball(0.016, 0x1a1208, 0.06, 1.25, 0.35, seg=4, rings=3)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/haven_village.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
