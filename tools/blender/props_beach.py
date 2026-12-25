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
b.cyl(0.95, 0.65, 0.72, 0xffffff, 0, 0.36, 0, seg=10)
# stretch along Z by rebuilding with tapered boat sections on y=0..0.78
b.bm.clear()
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

# 11. coralhead
b = Builder("coralhead")
b.ball(0.9,  0xff8a7a,  0,    0.55,  0,    1.25, 0.7, 1.2, seg=7, rings=4)
b.ball(0.62, 0xffc24a,  0.75, 1.05,  0.2,  1.0,  1.0, 1.0, seg=6, rings=4)
b.ball(0.56, 0xb07ae0, -0.7,  0.95, -0.3,  1.0,  1.0, 1.0, seg=6, rings=4)
b.ball(0.46, 0xff9ec4,  0.1,  1.45,  0.45, 1.0,  1.0, 1.0, seg=6, rings=3)
b.ball(0.4,  0xffa04a, -0.2,  1.3,  -0.55, 1.0,  1.0, 1.0, seg=6, rings=3)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/props_beach.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
