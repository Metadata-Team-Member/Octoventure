"""
20 gatherable pickup models for Octoventure, built in Blender:
shrimp, snail, mussel, kelp, lettuce, sponge, coral, shellhalf, pebble, moss,
coconut, cap, jar, urchin, worm, spawn, propagule, ochre, fungi, anemone.
(crab and beetle already use their own GLB models.)

Origin at the base (y = 0), +Y up, facing +Z, soft-toon vertex colours in COLOR_0.
Every model is ONE mesh object with fewer triangles than the earlier code-built version.

Usage:
  blender --background --python tools/blender/gather.py -- --out src/assets/models/gather.glb
"""
import argparse, math, sys
import bpy, bmesh

TAU = math.pi * 2
def srgb_to_linear(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def hex_rgb(h): return tuple(((h >> s) & 255) / 255.0 for s in (16, 8, 0))
def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

class Builder:
    def __init__(self): self.faces = []
    def face(self, pts, cols): self.faces.append((pts, cols))
    def to_object(self, name):
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        col = bm.loops.layers.float_color.new("Col")
        vmap = {}
        def vert(p):
            q = (p[0], -p[2], p[1])
            key = (round(q[0], 5), round(q[1], 5), round(q[2], 5))
            v = vmap.get(key)
            if v is None: v = bm.verts.new(key); vmap[key] = v
            return v
        for pts, cols in self.faces:
            vs, cs = [], []
            for p, c in zip(pts, cols):
                v = vert(p)
                if vs and vs[-1] is v: continue
                vs.append(v); cs.append(c)
            if len(vs) > 1 and vs[0] is vs[-1]: vs.pop(); cs.pop()
            if len(set(vs)) < 3: continue
            try: f = bm.faces.new(vs)
            except ValueError: continue
            f.smooth = True
            for loop, c in zip(f.loops, cs):
                lin = tuple(srgb_to_linear(v) for v in c)
                loop[col] = (lin[0], lin[1], lin[2], 1.0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh); bm.free()
        mesh.materials.append(bpy.data.materials.new("Gather"))
        return obj

def rot(p, rx=0.0, ry=0.0, rz=0.0):
    x, y, z = p
    if rz: c, s = math.cos(rz), math.sin(rz); x, y = x*c - y*s, x*s + y*c
    if ry: c, s = math.cos(ry), math.sin(ry); x, z = x*c + z*s, -x*s + z*c
    if rx: c, s = math.cos(rx), math.sin(rx); y, z = y*c - z*s, y*s + z*c
    return (x, y, z)

def xf(p, at=(0,0,0), r=(0,0,0)):
    q = rot(p, *r); return (q[0]+at[0], q[1]+at[1], q[2]+at[2])

def ico(b, c, sc, c0, c1, r=(0,0,0), lumps=0.0, seed=0.0):
    t = (1 + math.sqrt(5)) / 2
    V = [(-1,t,0),(1,t,0),(-1,-t,0),(1,-t,0),(0,-1,t),(0,1,t),(0,-1,-t),(0,1,-t),(t,0,-1),(t,0,1),(-t,0,-1),(-t,0,1)]
    V = [tuple(v / math.sqrt(1+t*t) for v in p) for p in V]
    F = [(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),
         (3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)]
    P = []
    for x, y, z in V:
        k = 1.0 + (lumps * math.sin(x*5 + z*3 + seed) if lumps else 0.0)
        P.append((x*sc[0]*k, y*sc[1]*k, z*sc[2]*k))
    ys = [p[1] for p in P]; lo, hi = min(ys), max(ys)
    cols = [mix(c0, c1, (p[1]-lo)/((hi-lo) or 1)) for p in P]
    W = [xf(p, c, r) for p in P]
    for a, d, e in F: b.face([W[a], W[d], W[e]], [cols[a], cols[d], cols[e]])

def octa(b, c, sc, c0, c1, r=(0,0,0)):
    V = [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]
    F = [(0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5)]
    W = [xf((v[0]*sc[0], v[1]*sc[1], v[2]*sc[2]), c, r) for v in V]
    cols = [mix(c0, c1, (v[1]+1)/2) for v in V]
    for a, d, e in F: b.face([W[a], W[d], W[e]], [cols[a], cols[d], cols[e]])

def tube(b, p0, p1, r0, r1, sides, c0, c1=None, cap0=False, cap1=False):
    ax = [p1[i]-p0[i] for i in range(3)]
    L = math.sqrt(sum(v*v for v in ax)) or 1.0
    ax = [v/L for v in ax]
    up = (0,0,1) if abs(ax[1]) > 0.9 else (0,1,0)
    u = [up[1]*ax[2]-up[2]*ax[1], up[2]*ax[0]-up[0]*ax[2], up[0]*ax[1]-up[1]*ax[0]]
    lu = math.sqrt(sum(v*v for v in u)); u = [v/lu for v in u]
    w = [ax[1]*u[2]-ax[2]*u[1], ax[2]*u[0]-ax[0]*u[2], ax[0]*u[1]-ax[1]*u[0]]
    ring = lambda c, r: [tuple(c[k] + (u[k]*math.cos(TAU*j/sides) + w[k]*math.sin(TAU*j/sides))*r for k in range(3)) for j in range(sides)]
    A, B = ring(p0, r0), ring(p1, r1); c1 = c1 or c0
    for j in range(sides):
        k = (j+1)%sides; b.face([A[j], B[j], B[k], A[k]], [c0, c1, c1, c0])
    if cap0:
        for j in range(1, sides-1): b.face([A[0], A[j+1], A[j]], [c0]*3)
    if cap1:
        for j in range(1, sides-1): b.face([B[0], B[j], B[j+1]], [c1]*3)

def bowl(b, r, sy, outer, inner, rim):
    sides = 8
    y0 = r * sy
    out_r0 = [(math.cos(TAU*j/sides)*r*0.58, y0*0.26, math.sin(TAU*j/sides)*r*0.58) for j in range(sides)]
    out_r1 = [(math.cos(TAU*j/sides)*r, y0, math.sin(TAU*j/sides)*r) for j in range(sides)]
    in_r1  = [(math.cos(TAU*j/sides)*r*0.86, y0*0.97, math.sin(TAU*j/sides)*r*0.86) for j in range(sides)]
    bot_o, bot_i = (0, 0.0, 0), (0, y0*0.22, 0)
    for j in range(sides):
        k = (j+1)%sides
        b.face([out_r0[k], bot_o, out_r0[j]], [outer]*3)
        b.face([out_r0[j], out_r1[j], out_r1[k], out_r0[k]], [outer, rim, rim, outer])
        b.face([out_r1[j], in_r1[j], in_r1[k], out_r1[k]], [rim]*4)
        b.face([in_r1[j], bot_i, in_r1[k]], [inner]*3)

def ribbon(b, h, w0, bend, seed, c0, c1, seg=5, at=(0,0,0), yaw=0.0):
    rows = []
    for i in range(seg+1):
        t = i/seg; y = h*t; x = math.sin(t*3+seed)*bend*t; z = math.cos(t*2.2+seed*1.7)*bend*0.5*t
        w = w0*(1 - 0.72*t)*(1 + 0.2*math.sin(t*8+seed))
        rows.append((xf((x-w, y, z), at, (0, yaw, 0)), xf((x+w, y, z), at, (0, yaw, 0)), t))
    for i in range(seg):
        a0, a1, ta = rows[i]; c0p, c1p, tc = rows[i+1]
        ca, cb = mix(c0, c1, ta), mix(c0, c1, tc)
        b.face([a0, c0p, c1p, a1], [ca, cb, cb, ca])

# ---- 20 gatherables ----
def pebble(b):
    ico(b, (0, 0.06, 0), (0.14, 0.075, 0.10), hex_rgb(0xb9b3a8), hex_rgb(0xe3ddd0), (0, 0.5, 0), 0.08, 1)
    ico(b, (0.16, 0.042, 0.06), (0.09, 0.055, 0.075), hex_rgb(0x8f8a82), hex_rgb(0xc9c3b6), (0, 1.2, 0), 0.08, 2)

def mussel(b):
    ico(b, (0, 0.06, 0), (0.085, 0.065, 0.17), hex_rgb(0x1f2a44), hex_rgb(0x56638a), (0, 0.2, 0))
    ico(b, (0.11, 0.055, 0.03), (0.075, 0.058, 0.15), hex_rgb(0x232f4c), hex_rgb(0x5d6a92), (0, -0.35, 0))

def snail(b):
    ico(b, (0, 0.035, 0.02), (0.06, 0.035, 0.12), hex_rgb(0xc8b496), hex_rgb(0xdcc9ac))
    ico(b, (0, 0.11, -0.02), (0.095, 0.095, 0.095), hex_rgb(0x8e5c38), hex_rgb(0xd4a474), (0, 0.3, 0.15))
    octa(b, (0.04, 0.14, -0.03), (0.055, 0.055, 0.055), hex_rgb(0x6e4326), hex_rgb(0xb88454))
    for s in (-1, 1):
        tube(b, (s*0.02, 0.05, 0.11), (s*0.035, 0.09, 0.15), 0.008, 0.005, 3, hex_rgb(0xc8b496))

def kelp(b):
    c0, c1 = hex_rgb(0x2b5e2e), hex_rgb(0x5da04a)
    for i in range(3): ribbon(b, 1.35 + (i%2)*0.12, 0.055, 0.08, i*2.1, c0, c1, 6, (0, 0, 0), i*2.1)

def lettuce(b):
    c0, c1 = hex_rgb(0x3a8a3e), hex_rgb(0x7ee068)
    for i in range(5):
        a = i * TAU / 5
        octa(b, (math.cos(a)*0.11, 0.045, math.sin(a)*0.11), (0.12, 0.04, 0.09), c0, c1, (0.2, -a, 0.2))
    octa(b, (0, 0.07, 0), (0.10, 0.05, 0.10), c0, c1)

def sponge(b):
    c0, c1 = hex_rgb(0xc89a2c), hex_rgb(0xf4d25a)
    for (x, z, h, r) in [(0, 0, 0.26, 0.07), (0.10, 0.05, 0.20, 0.055), (-0.09, 0.04, 0.17, 0.05)]:
        tube(b, (x, 0, z), (x, h, z), r*1.1, r*0.85, 5, c0, c1, False, True)

def coral(b):
    # small staghorn fragment: a low base, three tapering branches that fork once, pale tips
    c0, c1, tip = hex_rgb(0xb84848), hex_rgb(0xe07870), hex_rgb(0xf8c8bc)
    octa(b, (0, 0.04, 0), (0.09, 0.05, 0.09), c0, c1)
    for i in range(3):
        a = i * 2.1 + 0.3
        dx, dz = math.cos(a), math.sin(a)
        mid = (dx * 0.05, 0.17, dz * 0.05)
        top = (dx * 0.09, 0.28 + (i % 2) * 0.04, dz * 0.09)
        tube(b, (0, 0.03, 0), mid, 0.034, 0.026, 4, c0, c1, False, False)
        tube(b, mid, top, 0.026, 0.014, 4, c1, c1, False, True)
        for s in (-1, 1):
            f = (top[0] + s * dz * 0.09 + dx * 0.035, top[1] + 0.07, top[2] - s * dx * 0.09 + dz * 0.035)
            tube(b, top, f, 0.015, 0.006, 3, c1, tip, False, True)

def shellhalf(b):
    bowl(b, 0.20, 0.55, hex_rgb(0xf0dcc8), hex_rgb(0xf6b8b0), hex_rgb(0xd9b99b))

def coconut(b):
    bowl(b, 0.24, 0.80, hex_rgb(0x6a4527), hex_rgb(0xf3ecdc), hex_rgb(0xefe3cb))

def moss(b):
    c0, c1 = hex_rgb(0x3a6e2e), hex_rgb(0x7ab84e)
    for i, (x, z, rx, ry) in enumerate([(0,0,0.16,0.08),(0.11,0.06,0.10,0.06),(-0.11,0.05,0.11,0.065),(0.02,-0.10,0.10,0.055)]):
        ico(b, (x, ry*0.65, z), (rx, ry, rx*0.92), c0, c1, (0, i, 0), 0.12, i)

def cap(b):
    c0, c1 = hex_rgb(0xb83830), hex_rgb(0xe85a4a)
    tube(b, (0, 0, 0), (0, 0.028, 0), 0.075, 0.072, 10, c0, c1, False, True)

def jar(b):
    # lying on its side along X, glass body + gold neck ring
    g0, g1 = hex_rgb(0x9ed4d0), hex_rgb(0xdaf4f0)
    tube(b, (-0.18, 0.14, 0), (0.14, 0.14, 0), 0.135, 0.135, 8, g0, g1, True, False)
    tube(b, (0.14, 0.14, 0), (0.21, 0.14, 0), 0.095, 0.095, 8, hex_rgb(0xd4a442), hex_rgb(0xf0c864), False, True)

def shrimp(b):
    c0, c1 = hex_rgb(0xe0765a), hex_rgb(0xf7b296)
    ico(b, (0, 0.045, 0.03), (0.045, 0.04, 0.08), c0, c1)
    octa(b, (0, 0.042, -0.05), (0.036, 0.032, 0.06), c0, c1)
    octa(b, (0, 0.03, -0.11), (0.045, 0.012, 0.035), c0, c1)
    for s in (-1, 1):
        tube(b, (s*0.015, 0.05, 0.09), (s*0.04, 0.07, 0.18), 0.005, 0.002, 3, c1)
        octa(b, (s*0.022, 0.06, 0.085), (0.01, 0.01, 0.01), hex_rgb(0x181818), hex_rgb(0x181818))

def urchin(b):
    c0, c1 = hex_rgb(0x3a2048), hex_rgb(0x6e3e82)
    ico(b, (0, 0.095, 0), (0.105, 0.085, 0.105), c0, c1)
    for i in range(10):
        a = i * 2.39996; y = 0.25 + (i / 10) * 0.72; r = math.sqrt(max(0.01, 1 - y*y))
        dx, dy, dz = math.cos(a)*r, y, math.sin(a)*r
        tube(b, (dx*0.08, 0.09 + dy*0.07, dz*0.08), (dx*0.16, 0.09 + dy*0.14, dz*0.16), 0.014, 0.003, 3, c0, c1)

def worm(b):
    c0, c1 = hex_rgb(0xb86858), hex_rgb(0xe09484)
    pts = [(-0.15, 0.016, -0.02), (-0.07, 0.018, 0.04), (0.02, 0.018, -0.03), (0.10, 0.018, 0.03), (0.16, 0.015, 0.0)]
    for i in range(len(pts)-1):
        tube(b, pts[i], pts[i+1], 0.016, 0.015, 5, c0, c1, i==0, i==len(pts)-2)

def spawn(b):
    c0, c1 = hex_rgb(0xc8e4d8), hex_rgb(0xf4fff8)
    dk = hex_rgb(0x28342e)
    for (x, y, z, r) in [(0,0.05,0,0.055),(0.055,0.04,0.03,0.042),(-0.05,0.04,0.035,0.042),(0.01,0.04,-0.055,0.042),(0.01,0.085,0.01,0.036)]:
        ico(b, (x, y, z), (r, r, r), c0, c1)
        octa(b, (x, y+r*0.2, z), (r*0.32, r*0.32, r*0.32), dk, dk)

def propagule(b):
    tube(b, (-0.18, 0.025, 0), (0.18, 0.032, 0), 0.016, 0.028, 5, hex_rgb(0x4c7c32), hex_rgb(0x7ca844), True, True)
    octa(b, (0.19, 0.032, 0), (0.032, 0.022, 0.022), hex_rgb(0x6e4b2a), hex_rgb(0x8a643c))

def ochre(b):
    ico(b, (0, 0.055, 0), (0.12, 0.065, 0.10), hex_rgb(0x8e3a1e), hex_rgb(0xd0683a), (0, 0.3, 0), 0.10, 3)
    ico(b, (0.11, 0.035, 0.05), (0.065, 0.042, 0.058), hex_rgb(0xa0482a), hex_rgb(0xe08a50), (0, 1.1, 0), 0.10, 4)

def fungi(b):
    st, c0, c1 = hex_rgb(0xe8dcc8), hex_rgb(0xb85838), hex_rgb(0xe89058)
    for (x, z, h, r) in [(0, 0, 0.085, 0.075), (0.075, 0.04, 0.058, 0.052), (-0.06, 0.05, 0.050, 0.044)]:
        tube(b, (x, 0, z), (x, h, z), r*0.24, r*0.20, 4, st)
        ico(b, (x, h + r*0.25, z), (r, r*0.55, r), c0, c1)

def anemone(b):
    c0, c1 = hex_rgb(0xa63a6e), hex_rgb(0xf282b8)
    tube(b, (0, 0, 0), (0, 0.11, 0), 0.075, 0.065, 6, hex_rgb(0x7c2a54), c0, False, True)
    for i in range(8):
        a = i * TAU / 8
        tube(b, (math.cos(a)*0.04, 0.10, math.sin(a)*0.04), (math.cos(a)*0.085, 0.22 + (i%2)*0.025, math.sin(a)*0.085), 0.015, 0.008, 3, c0, c1, False, True)

KINDS = {
    "shrimp": shrimp, "snail": snail, "mussel": mussel, "kelp": kelp, "lettuce": lettuce,
    "sponge": sponge, "coral": coral, "shellhalf": shellhalf, "pebble": pebble, "moss": moss,
    "coconut": coconut, "cap": cap, "jar": jar, "urchin": urchin, "worm": worm,
    "spawn": spawn, "propagule": propagule, "ochre": ochre, "fungi": fungi, "anemone": anemone,
}

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tot = 0
    for name, fn in KINDS.items():
        b = Builder(); fn(b); obj = b.to_object(name)
        t = sum(len(p.vertices) - 2 for p in obj.data.polygons); tot += t
        print("PIECE", name, "tris", t)
    print("TOTAL_GATHER", tot)
    bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_yup=True, export_apply=True, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False)
    print("Exported", args.out)
main()
