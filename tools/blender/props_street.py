"""Build soft-toon suburb, street & fixture props for Octoventure -> src/assets/models/props_street.glb"""
import math, os, bpy, bmesh
from mathutils import Matrix, Vector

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

    def torus(self, R, r, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, maj=10, min_s=5):
        verts = []
        for i in range(maj):
            a = 2 * math.pi * i / maj
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for j in range(min_s):
                b = 2 * math.pi * j / min_s
                cb, sb = math.cos(b), math.sin(b)
                px = (R + r * cb) * ca
                py = (R + r * cb) * sa
                pz = r * sb
                ring.append(self.bm.verts.new((px, py, pz)))
            verts.append(ring)
        all_v = [v for ring in verts for v in ring]
        for i in range(maj):
            ni = (i + 1) % maj
            for j in range(min_s):
                nj = (j + 1) % min_s
                self.bm.faces.new([verts[i][j], verts[ni][j], verts[ni][nj], verts[i][nj]])
        self._xform(all_v, (x, y, z), (rx, ry, rz))
        self._paint(all_v, col)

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

# 1. bin (Australian wheelie bin)
b = Builder("bin")
b.box(0.8, 1.0, 0.9, 0x2f7d4a, 0, 0.5, 0, bevel=0.06)
b.box(0.86, 0.11, 0.96, 0x276540, 0, 1.05, 0, bevel=0.03)
b.cyl(0.12, 0.12, 0.1, 0x222222, -0.3, 0.2, 0.46, rx=math.pi/2, seg=6)
b.cyl(0.12, 0.12, 0.1, 0x222222,  0.3, 0.2, 0.46, rx=math.pi/2, seg=6)
b.finish()

# 2. birdbath
b = Builder("birdbath")
b.cyl(0.18, 0.28, 0.9, 0xa8a6a0, 0, 0.45, 0, seg=7)
b.cyl(0.7, 0.35, 0.22, 0xb8b6b0, 0, 1.0, 0, seg=9)
b.cyl(0.58, 0.58, 0.04, 0x6cc0ea, 0, 1.1, 0, seg=9)
b.finish()

# 3. bowl (outdoor pet bowl)
b = Builder("bowl")
b.cyl(0.42, 0.34, 0.16, 0xd04a4a, 0, 0.08, 0, seg=9)
b.cyl(0.33, 0.33, 0.03, 0x6cc0ea, 0, 0.15, 0, seg=9)
b.finish()

# 4. tin (lying tin can)
b = Builder("tin")
b.cyl(0.36, 0.36, 0.85, 0xc9ced4, 0, 0.36, 0, rz=math.pi/2, seg=10)
b.cyl(0.37, 0.37, 0.05, 0x1b1b1d, 0.43, 0.36, 0, rz=math.pi/2, seg=10)
b.cyl(0.37, 0.37, 0.3, 0xd04a4a, -0.1, 0.36, 0, rz=math.pi/2, seg=10)
b.finish()

# 5. hoist (Australian Hills Hoist with washing)
b = Builder("hoist")
b.cyl(0.09, 0.13, 4.7, 0x9aa3ab, 0, 2.35, 0, seg=6)
b.box(6.4, 0.1, 0.1, 0x9aa3ab, 0, 4.55, 0)
b.box(0.1, 0.1, 6.4, 0x9aa3ab, 0, 4.55, 0)
for r in (1.2, 2.0, 2.8):
    b.box(r*2, 0.04, 0.04, 0xdfe3e6, 0, 4.5,  r)
    b.box(r*2, 0.04, 0.04, 0xdfe3e6, 0, 4.5, -r)
    b.box(0.04, 0.04, r*2, 0xdfe3e6,  r, 4.5, 0)
    b.box(0.04, 0.04, r*2, 0xdfe3e6, -r, 4.5, 0)
b.box(0.9, 1.0, 0.06, 0xf2c94c,  1.2, 3.95,  2.0, bevel=0.02)
b.box(0.8, 0.7, 0.06, 0x6aa6ff, -1.0, 4.1,  -2.8, bevel=0.02)
b.finish()

# 6. letterbox
b = Builder("letterbox")
b.cyl(0.08, 0.1, 1.7, 0x7a5a3a, 0, 0.85, 0, seg=6)
b.box(0.75, 0.6, 0.95, 0xc8483a, 0, 1.95, 0, bevel=0.09)
b.box(0.5, 0.06, 0.08, 0x222222, 0, 2.08, 0.48)
b.finish()

# 7. lamp
b = Builder("lamp")
b.cyl(0.08, 0.1, 5.0, 0x4d5258, 0, 2.5, 0, seg=6)
b.box(0.62, 0.16, 0.34, 0x4d5258, 0.2, 5.0, 0, bevel=0.04)
b.box(0.42, 0.06, 0.22, 0xfff0c0, 0.2, 4.9, 0)
b.finish()

# 8. drain
b = Builder("drain")
b.box(1.3, 0.08, 0.8, 0x1b1c1f, 0, 0.02, 0, bevel=0.02)
for x in (-0.45, -0.15, 0.15, 0.45):
    b.box(0.07, 0.1, 0.8, 0x8a8f95, x, 0.05, 0)
b.finish()

# 9. culvert
b = Builder("culvert")
b.cyl(0.85, 0.85, 1.4, 0xb9b6ae, 0, 0.55, 0, rx=math.pi/2, seg=12)
b.cyl(0.62, 0.62, 1.45, 0x0e0e10, 0, 0.55, 0, rx=math.pi/2, seg=12)
b.finish()

# 10. pipe
b = Builder("pipe")
b.cyl(0.55, 0.55, 1.2, 0x6c7a86, 0, 0.45, 0, rx=math.pi/2, seg=10)
b.cyl(0.4, 0.4, 1.25, 0x0e0e10, 0, 0.45, 0, rx=math.pi/2, seg=10)
b.finish()

# 11. tap (worldView fixture)
b = Builder("tap")
b.cyl(0.12, 0.14, 2.0, 0x8a949c, -0.35, 0.95, 0, seg=7)
b.cyl(0.09, 0.09, 0.8, 0x8a949c, 0.0, 2.0, 0, rz=math.pi/2, seg=7)
b.torus(0.18, 0.04, 0xd24a3a, -0.35, 2.15, 0, rx=0, maj=8, min_s=5)
b.finish()

# 12. ac (worldView fixture)
b = Builder("ac")
b.box(1.3, 0.9, 0.55, 0xc9ced3, 0, 2.4, 0, bevel=0.06)
b.box(1.1, 0.5, 0.06, 0x7d858c, 0, 2.4, 0.3)
b.box(0.14, 2.0, 0.14, 0x8a949c, -0.5, 1.0, -0.1)
b.box(0.14, 2.0, 0.14, 0x8a949c,  0.5, 1.0, -0.1)
b.finish()

# 13. pump (worldView fixture)
b = Builder("pump")
b.cyl(0.35, 0.4, 1.4, 0x2f6aa8, 0, 0.7, 0, seg=9)
b.cyl(0.1, 0.1, 1.0, 0x8a949c, 0.5, 1.3, 0, rz=math.pi/2, seg=7)
b.cyl(0.2, 0.2, 0.3, 0x1c1c1e, 0, 1.5, 0, seg=7)
b.finish()

# 14. sprinkler (worldView fixture)
b = Builder("sprinkler")
b.cyl(0.16, 0.2, 0.5, 0x8a949c, 0, 0.2, 0, seg=7)
b.cyl(0.07, 0.07, 0.4, 0xe0b020, 0, 0.6, 0, seg=6)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/props_street.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
