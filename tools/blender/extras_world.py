"""Build soft-toon extras (shelf, nooks, toys, den decor, opening, star pebble, npc rug, octo hat ring) -> src/assets/models/extras_world.glb"""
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

    def ball(self, r, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, sx=1, sy=1, sz=1, seg=7, rings=4):
        vs = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)['verts']
        self._xform(vs, (x, y, z), (rx, ry, rz), (sx, sy, sz))
        self._paint(vs, col)

    def torus(self, R, r, col, x=0, y=0, z=0, rx=0, ry=0, rz=0, maj=12, min_s=5):
        verts = []
        for i in range(maj):
            a = 2 * math.pi * i / maj
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for j in range(min_s):
                b = 2 * math.pi * j / min_s
                cb, sb = math.cos(b), math.sin(b)
                ring.append(self.bm.verts.new(((R + r * cb) * ca, (R + r * cb) * sa, r * sb)))
            verts.append(ring)
        all_v = [v for ring in verts for v in ring]
        for i in range(maj):
            ni = (i + 1) % maj
            for j in range(min_s):
                nj = (j + 1) % min_s
                self.bm.faces.new([verts[i][j], verts[ni][j], verts[ni][nj], verts[i][nj]])
        self._xform(all_v, (x, y, z), (rx, ry, rz))
        self._paint(all_v, col)

    def hemi_cup(self, r, col, x=0, y=0, z=0, sx=1, sy=1, sz=1, seg=10, rings=4):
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

# 1. shelf (places.js wooden wall shelf with brackets, origin at bottom-center)
b = Builder("shelf")
b.box(0.9, 0.08, 0.28, 0xc4a574, 0, 0.04, 0, bevel=0.015)
b.box(0.06, 0.14, 0.22, 0x8a5a3a, -0.32, -0.06, -0.02)
b.box(0.06, 0.14, 0.22, 0x8a5a3a,  0.32, -0.06, -0.02)
b.finish()

# 2. nook_shell (cradle shell nook)
b = Builder("nook_shell")
b.hemi_cup(0.36, 0xf3dcc9, 0, 0.198, 0, 1.0, 0.55, 1.0, seg=10, rings=3)
b.torus(0.34, 0.032, 0xf8e9dc, 0, 0.198, 0, maj=12, min_s=5)
b.finish()

# 3. nook_jetty (mini wooden jetty nook)
b = Builder("nook_jetty")
b.box(0.72, 0.08, 3.2, 0xb68652, 0, 0.28, 1.45, bevel=0.02)
for i in range(4):
    b.cyl(0.045, 0.055, 0.72, 0x8a5e36, 0.26 if i % 2 else -0.26, -0.02, 0.35 + i * 0.85, seg=5)
b.box(0.04, 0.05, 2.6, 0x9e6e40, -0.32, 0.42, 1.5)
b.box(0.04, 0.05, 2.6, 0x9e6e40,  0.32, 0.42, 1.5)
b.finish()

# 4. nook_sun (warm flat sunning stone slab)
b = Builder("nook_sun")
b.box(0.78, 0.16, 0.52, 0x8c877c, 0, 0.08, 0, bevel=0.04)
b.box(0.68, 0.035, 0.42, 0xe8c48a, 0, 0.175, 0, bevel=0.01)
b.finish()

# 5. toy_raft (curved buoyant kelp-leaf raft)
b = Builder("toy_raft")
b.box(0.85, 0.045, 0.5, 0x6ea34b, 0, 0.04, 0, bevel=0.02)
b.box(0.78, 0.025, 0.05, 0x507d34, 0, 0.065, 0)
b.finish()

# 6. toy_sled (round bottle-cap sled)
b = Builder("toy_sled")
b.cyl(0.22, 0.24, 0.055, 0xd85a4a, 0, 0.04, 0, seg=9)
b.cyl(0.18, 0.18, 0.02, 0xf2e2c4, 0, 0.065, 0, seg=9)
b.finish()

# 7. toy_swing_post & 8. toy_swing_vine
b = Builder("toy_swing_post")
b.cyl(0.03, 0.038, 0.7, 0x5a8c44, 0, 0.35, 0, seg=5)
b.box(0.16, 0.04, 0.04, 0x5a8c44, 0.06, 0.68, 0)
b.finish()

b = Builder("toy_swing_vine")
b.cyl(0.022, 0.026, 0.45, 0x6ea34b, 0, 0, 0, seg=5)
b.finish()

# 9-13. decor.js pieces (white where material tints, vertex-coloured for visitor)
b = Builder("decor_bead")
b.ball(1.0, 0xffffff, 0, 0, 0, sx=1.0, sy=0.88, sz=1.0, seg=6, rings=4)
b.finish()

b = Builder("decor_post")
b.cyl(0.045, 0.055, 0.36, 0xffffff, 0, 0, 0, seg=6)
b.finish()

b = Builder("decor_disc")
b.cyl(0.2, 0.2, 0.045, 0xffffff, 0, 0, 0, seg=8)
b.finish()

b = Builder("decor_arm")
b.box(0.32, 0.03, 0.07, 0xffffff, 0, 0, 0, bevel=0.01)
b.finish()

b = Builder("decor_visitor")
b.ball(0.14, 0xe3b04a, 0, 0.16, 0, sx=1.0, sy=1.08, sz=1.0, seg=7, rings=4)
for sx in (-1, 1):
    b.ball(0.035, 0x1a1208, sx*0.055, 0.19, 0.12, seg=5, rings=3)
for i in range(6):
    a = i * math.pi / 3.0
    b.ball(0.038, 0xd89f3c, math.cos(a)*0.11, 0.04, math.sin(a)*0.11, sx=1.3, sy=0.6, sz=0.8, seg=4, rings=3)
b.finish()

# 14. open_shell & 15. open_fish (opening.js)
b = Builder("open_shell")
b.ball(0.11, 0xffffff, 0, 0, 0, sx=1.15, sy=0.65, sz=1.25, seg=7, rings=4)
b.finish()

b = Builder("open_fish")
b.ball(0.065, 0xffffff, 0, 0, 0.03, sx=0.75, sy=0.85, sz=1.65, seg=6, rings=4)
b.cone(0.055, 0.1, 0xffffff, 0, 0, -0.1, seg=4, rx=-math.pi/2)
b.finish()

# 16. star_pebble (events.js faceted glowing star pebble)
b = Builder("star_pebble")
b.ball(0.12, 0xffffff, 0, 0, 0, sx=1.1, sy=0.75, sz=1.1, seg=6, rings=3)
b.finish()

# 17. npc_rug (npcs.js woven camp mat ring, flat in XZ)
b = Builder("npc_rug")
b.torus(0.57, 0.095, 0xffffff, 0, 0, 0, maj=14, min_s=4)
b.finish()

# 18. octo_hat_ring (octopus.js unit radius=1 decorative beaded band in XZ)
b = Builder("octo_hat_ring")
b.torus(1.0, 0.1, 0xffffff, 0, 0, 0, maj=12, min_s=5)
b.finish()

out = os.path.join(os.getcwd(), "src/assets/models/extras_world.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='EXPORT', export_attributes=True, export_yup=True)
print("WROTE", out, os.path.getsize(out))
