"""Build soft-toon farm, landmark & industrial props for Octoventure -> src/assets/models/props_farm.glb"""
import math, os, bpy, bmesh
from mathutils import Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_col(h):
    return (srgb_to_lin(((h >> 16) & 255) / 255.0),
            srgb_to_lin(((h >> 8) & 255) / 255.0),
            srgb_to_lin((h & 255) / 255.0), 1.0)

def t2b(x, y, z):
    # Three.js (x, y, z) -> Blender (x, -z, y)
    return Vector((x, -z, y))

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
        # rot is Three.js Euler XYZ; convert via basis matrix P: b = P * t
        # P = [[1,0,0],[0,0,-1],[0,1,0]]
        P = Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
        Pi = P.inverted()
        Mt = Matrix.Translation(pos) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        Mb = P @ Mt @ Pi
        bmesh.ops.transform(self.bm, matrix=Mb, verts=verts)

    def box(self, w, h, d, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, bevel=0.0):
        ret = bmesh.ops.create_cube(self.bm, size=1.0)
        vs = ret['verts']
        bmesh.ops.scale(self.bm, vec=(w, d, h), verts=vs)
        if bevel > 0:
            edges = list({e for v in vs for e in v.link_edges})
            r = bmesh.ops.bevel(self.bm, geom=edges, offset=min(bevel, min(w,h,d)*0.32), segments=1, affect='EDGES', clamp_overlap=True)
            vs = [v for v in (set(vs) | set(r.get('verts', []))) if v.is_valid]
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def cyl(self, rt, rb, h, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, seg=8):
        ret = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=rb, radius2=rt, depth=h)
        vs = ret['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def cone(self, r, h, col, x=0, y=0, z=0, seg=8, rx=0, ry=0, rz=0):
        ret = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=0.0, depth=h)
        vs = ret['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz))
        self._paint(vs, col)

    def ball(self, r, col, x=0, y=0, z=0, sx=1, sy=1, sz=1, seg=8, rings=5):
        ret = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)
        vs = ret['verts']
        self._xform(vs, (x, y, z), (0,0,0), (sx, sy, sz))
        self._paint(vs, col)

    def prism(self, w, d, h, col, x=0, y=0, z=0, ry=0):
        # Gable roof prism matching props.js prism(w, d, h): triangle in XY extruded along Z (Wait: props.js shape in XY, extruded Z by w, rotated Y PI/2 -> ridge along X, width w along X, depth d along Z, height h along Y)
        hw, hd = w * 0.5, d * 0.5
        # Create in Three.js coords directly via t2b
        pts_t = [(-hw, 0, -hd), (-hw, 0, hd), (-hw, h, 0),
                 ( hw, 0, -hd), ( hw, 0, hd), ( hw, h, 0)]
        vs = [self.bm.verts.new(t2b(*p)) for p in pts_t]
        faces = [(0,1,2), (5,4,3), (0,3,5,2), (1,4,5,2), (0,1,4,3)]
        for fi in faces:
            self.bm.faces.new([vs[i] for i in fi])
        self._xform(vs, (x, y, z), (0, ry, 0))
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

# 1. shop
b = Builder("shop")
b.box(11.0, 7.0, 9.0, 0xd9c7a6, 0, 1.5, 0, bevel=0.18)
b.box(11.5, 0.55, 9.5, 0x7a7a80, 0, 5.2, 0, bevel=0.08)
b.box(11.2, 0.35, 9.2, 0xcab592, 0, 4.85, 0)
b.box(8.2, 0.36, 1.9, 0xd04a4a, 0, 3.4, 4.95, rx=0.12, bevel=0.06)
for sx in (-3.6, 3.6):
    b.cyl(0.08, 0.08, 3.3, 0x7a7a80, sx, 1.65, 5.65, seg=6)
for wx in (-2.4, 2.4):
    b.box(2.4, 2.8, 0.12, 0xf2e9d8, wx, 1.5, 4.53)
    b.box(2.1, 2.5, 0.16, 0x9fd3ee, wx, 1.5, 4.56)
b.box(1.1, 2.3, 0.14, 0x7a5638, 0, 1.15, 4.55)
b.box(1.1, 0.9, 0.52, 0xb8bcc2, -5.75, 2.9, 0, bevel=0.06)
b.box(0.08, 0.65, 0.36, 0x6c737a, -6.02, 2.9, 0)
b.finish()

# 2. barn
b = Builder("barn")
b.box(14.4, 6.5, 9.4, 0xa6372b, 0, 1.25, 0, bevel=0.2)
b.prism(15.0, 10.0, 3.4, 0x6c6f75, 0, 4.45, 0)
b.box(4.6, 4.8, 0.22, 0xf1ece0, 0, 2.3, 4.74, bevel=0.05)
b.box(0.24, 5.0, 0.26, 0xa6372b, 0, 2.5, 4.88)
b.box(4.6, 0.24, 0.26, 0xa6372b, 0, 2.3, 4.86)
b.box(1.4, 1.3, 0.2, 0xf1ece0, 0, 5.7, 4.74)
b.box(1.1, 1.0, 0.24, 0x3a2824, 0, 5.7, 4.78)
b.finish()

# 3. silo
b = Builder("silo")
b.cyl(3.0, 3.05, 11.0, 0xc7ccd1, 0, 5.5, 0, seg=12)
for ry in (2.2, 5.5, 8.8):
    b.cyl(3.08, 3.08, 0.22, 0x9aa2aa, 0, ry, 0, seg=12)
b.cone(3.15, 2.25, 0x8f979f, 0, 12.12, 0, seg=12)
b.cyl(0.45, 0.45, 0.55, 0x7c848c, 0, 13.3, 0, seg=8)
b.finish()

# 4. windmill
b = Builder("windmill")
b.cyl(0.32, 0.82, 11.0, 0x9aa1a8, 0, 5.5, 0, seg=6)
b.cyl(0.5, 0.5, 0.5, 0x7e868e, 0, 11.2, 0.2, rx=math.pi/2, seg=8)
b.box(0.18, 1.2, 2.2, 0xc8483a, 0, 11.2, -1.5, bevel=0.04)
for i in range(6):
    a = i * math.pi / 3.0
    b.box(0.34, 3.3, 0.06, 0xe5e8ec, math.cos(a)*1.75, 11.35 + math.sin(a)*1.75, 0.5, rz=a + math.pi/2)
b.finish()

# 5. haybale
b = Builder("haybale")
b.cyl(0.95, 0.95, 1.4, 0xd2b24a, 0, 0.95, 0, rz=math.pi/2, seg=10)
b.cyl(0.97, 0.97, 0.08, 0xb89638, -0.35, 0.95, 0, rz=math.pi/2, seg=10)
b.cyl(0.97, 0.97, 0.08, 0xb89638,  0.35, 0.95, 0, rz=math.pi/2, seg=10)
b.finish()

# 6. fence
b = Builder("fence")
for x in (-2.9, 0.0, 2.9):
    b.cyl(0.09, 0.11, 1.5, 0x8a6a46, x, 0.75, 0, seg=6)
    b.ball(0.105, 0x7a5c3a, x, 1.52, 0, 1, 0.65, 1, seg=6, rings=4)
for ry in (0.25, 0.7, 1.2):
    b.box(6.0, 0.11, 0.08, 0xa88458, 0, ry, 0, bevel=0.02)
b.finish()

# 7. fencehole
b = Builder("fencehole")
b.box(1.0, 0.8, 0.22, 0x14110e, 0, 0.4, 0)
b.box(0.2, 0.9, 0.07, 0xa88458, -0.55, 0.45, 0.13, rz=0.15)
b.box(0.2, 0.7, 0.07, 0xa88458,  0.6,  0.35, -0.13, rz=-0.2)
b.finish()

# 8. shed
b = Builder("shed")
b.box(3.2, 2.4, 3.2, 0xb9a98a, 0, 1.2, 0, bevel=0.1)
b.box(3.65, 0.22, 3.65, 0x66707a, 0, 2.52, 0, rx=0.12, bevel=0.04)
b.box(0.95, 1.75, 0.12, 0x6b4a33, 0, 0.88, 1.62)
b.box(0.12, 0.12, 0.14, 0xd8c89a, 0.32, 0.9, 1.66)
b.finish()

# 9. trough
b = Builder("trough")
b.box(2.8, 0.52, 0.12, 0x8d9399, 0, 0.26,  0.7, bevel=0.03)
b.box(2.8, 0.52, 0.12, 0x8d9399, 0, 0.26, -0.7, bevel=0.03)
b.box(0.12, 0.52, 1.52, 0x8d9399,  1.4, 0.26, 0, bevel=0.03)
b.box(0.12, 0.52, 1.52, 0x8d9399, -1.4, 0.26, 0, bevel=0.03)
b.box(2.7, 0.08, 1.32, 0x6ea8c8, 0, 0.36, 0)
b.finish()

# 10. factory (keeps FACTORY_STACKS at [-6,19,-4] and [-1.5,15.2,-4.5])
b = Builder("factory")
b.box(22.0, 9.5, 14.0, 0x9a8f86, 0, 3.25, 0, bevel=0.22)
b.box(22.4, 2.1, 14.4, 0x6f6660, 0, -0.45, 0, bevel=0.14)
for x in (-7.5, -2.5, 2.5, 7.5):
    b.prism(14.2, 5.0, 2.2, 0x7d7f86, x, 8.0, 0, ry=math.pi/2)
    b.box(4.2, 1.6, 0.12, 0x3a3f4a, x + 0.6, 8.8, 0)
b.box(6.0, 5.2, 0.3, 0x8a6a4a, 3.0, 2.6, 7.05)
for x in (-8.0, -4.5):
    b.box(2.2, 1.6, 0.2, 0x3a3f4a, x, 4.6, 7.05)
b.cyl(1.1, 1.5, 20.0, 0x8a5e4e, -6.0, 10.0, -4.0, seg=10)
b.cyl(1.26, 1.26, 0.8, 0xe0b23a, -6.0, 18.6, -4.0, seg=10)
b.cyl(0.9, 1.25, 16.0, 0x7e5648, -1.5, 8.0, -4.5, seg=10)
b.cyl(1.06, 1.06, 0.7, 0xe0b23a, -1.5, 14.8, -4.5, seg=10)
b.finish()

# 11. ruin
b = Builder("ruin")
b.box(7.0, 2.4, 0.9, 0xa69f92, 0, 1.2, 0, bevel=0.18)
b.box(0.9, 3.4, 5.0, 0x9d9688, -3.5, 1.7, -2.4, bevel=0.18)
b.box(3.4, 1.3, 0.9, 0xa39c8f, -1.6, 0.65, -4.8, bevel=0.16)
b.box(0.9, 4.2, 0.9, 0xa29b8e, 1.6, 2.1, -4.8, bevel=0.14)
b.box(0.9, 4.2, 0.9, 0xa29b8e, 4.4, 2.1, -4.8, bevel=0.14)
b.box(3.8, 0.9, 0.95, 0x9a9386, 3.0, 4.6, -4.8, bevel=0.14)
b.box(1.2, 0.8, 1.0, 0x968f83, 2.6, 0.4, 1.6, ry=0.4, bevel=0.16)
b.box(0.9, 0.6, 0.9, 0x9d9688, -1.2, 0.3, 2.2, ry=0.9, bevel=0.16)
b.finish()

# 12. shack
b = Builder("shack")
b.box(6.4, 3.0, 5.2, 0x9aa7a0, 0, 1.5, 0, bevel=0.12)
b.box(7.0, 0.24, 5.8, 0x8f969c, 0, 3.2, 0, rx=0.1, bevel=0.04)
b.box(1.1, 2.0, 0.14, 0x6b4a33, 0, 1.0, 2.62)
b.box(1.4, 1.1, 0.14, 0x9fd3ee, -2.0, 1.8, 2.62)
b.finish()

# 13. lighthouse
b = Builder("lighthouse")
b.cyl(2.2, 3.3, 8.0, 0xf4f4f0, 0, 4.0, 0, seg=12)
b.cyl(2.0, 2.2, 5.0, 0xc23b32, 0, 10.5, 0, seg=12)
b.cyl(1.8, 2.0, 5.0, 0xf4f4f0, 0, 15.5, 0, seg=12)
b.cyl(1.7, 1.8, 3.0, 0xc23b32, 0, 19.5, 0, seg=12)
b.cyl(2.7, 2.7, 0.55, 0x2a2a2e, 0, 21.2, 0, seg=12)
b.cyl(1.3, 1.3, 1.8, 0xfff2b0, 0, 22.3, 0, seg=10)
b.cone(1.75, 1.65, 0xc23b32, 0, 23.92, 0, seg=10)
b.ball(0.28, 0xe8b84a, 0, 24.85, 0, seg=6, rings=4)
b.finish()

# 14. watertower
b = Builder("watertower")
for x, z in ((-1.5,-1.5),(1.5,-1.5),(-1.5,1.5),(1.5,1.5)):
    b.cyl(0.15, 0.17, 12.0, 0x8b929a, x, 6.0, z, seg=5)
b.cyl(3.4, 3.4, 4.2, 0xcdd3d8, 0, 14.0, 0, seg=12)
b.cyl(3.48, 3.48, 0.2, 0x8b929a, 0, 13.0, 0, seg=12)
b.cyl(3.48, 3.48, 0.2, 0x8b929a, 0, 15.0, 0, seg=12)
b.cone(3.55, 1.65, 0x8b929a, 0, 16.92, 0, seg=12)
b.finish()

# 15. outfall
b = Builder("outfall")
b.box(9.0, 4.8, 1.4, 0xa8a49c, 0, 2.4, 0, bevel=0.18)
b.cyl(1.8, 1.8, 1.8, 0xb9b6ae, 0, 2.0, 0.6, rx=math.pi/2, seg=12)
b.cyl(1.38, 1.38, 1.9, 0x141416, 0, 2.0, 0.66, rx=math.pi/2, seg=12)
b.box(2.2, 0.5, 2.6, 0x9a968e, 0, 0.25, 1.6, bevel=0.1)
b.finish()

# 16. sheep (cute woolly grazing sheep)
b = Builder("sheep")
b.ball(1.0, 0xf4efe4, 0, 1.3, 0, 1.0, 0.85, 1.3, seg=8, rings=5)
b.ball(0.62, 0xf8f4ea, 0, 1.75, 0.2, 1.0, 0.85, 1.0, seg=7, rings=4)
b.ball(0.4, 0x3a3030, 0, 1.35, 1.35, 0.9, 1.0, 1.15, seg=7, rings=4)
for sx in (-1, 1):
    b.ball(0.13, 0x3a3030, sx*0.36, 1.55, 1.25, 1.0, 0.5, 1.4, seg=5, rings=3)
    b.ball(0.055, 0xffffff, sx*0.18, 1.46, 1.68, seg=5, rings=3)
for x, z in ((-0.45,0.65),(0.45,0.65),(-0.45,-0.7),(0.45,-0.7)):
    b.cyl(0.12, 0.1, 0.9, 0x3a3030, x, 0.45, z, seg=6)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/props_farm.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
