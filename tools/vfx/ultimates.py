"""Ultimate-skill hero meshes (spec 23 section 5): meteor rock + chunks, tornado funnel + leaf, sundering
crescent + rock slab, Verdant Maw two jaw halves + thorn. Low-poly, UV'd along the effect's flow axis, one vertex
colour layer (occlusion in R, seam mask in G) that the shared ramp shaders read. No materials, no textures.

    Blender --background --factory-startup --python tools/vfx/ultimates.py -- [out_dir]

Default out: src/render/effects/assets/ultimates/. Seeded and deterministic.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Vector, noise


def rot_y(v, a):
    w = v.copy()
    w.rotate(Euler((0, a, 0)))
    return w

OUT = (sys.argv[sys.argv.index("--") + 1:] or ["src/render/effects/assets/ultimates"])[0] if "--" in sys.argv else "src/render/effects/assets/ultimates"


# ULT_ONLY=maw rebuilds just the files whose name starts with it.
ONLY = os.environ.get("ULT_ONLY", "")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_object(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def colors(bm, fn):
    """Vertex colour layer: R = occlusion, G = seam mask, B = height 0..1 along the model."""
    layer = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        for l in f.loops:
            r, g, b = fn(l.vert.co)
            l[layer] = (r, g, b, 1.0)


def export(ob, name, meshopt=False):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", use_selection=True,
                              export_apply=True, export_vertex_color="ACTIVE", export_materials="NONE", export_yup=True,
                              export_meshopt_compression_enable=meshopt)
    print("wrote", name, len(ob.data.polygons) * 1, "faces")


def rock(name, radius, subdiv, seed, craters):
    random.seed(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
    centres = [Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized() for _ in range(craters)]
    sizes = [random.uniform(.35, .7) for _ in range(craters)]
    for v in bm.verts:
        d = v.co.normalized()
        n = noise.fractal(d * 1.7 + Vector((seed, 0, 0)), 1.0, 2.0, 4) * .28 + noise.noise(d * 5.0) * .06
        dep = 0.0
        for c, s in zip(centres, sizes):
            a = math.acos(max(-1, min(1, d.dot(c))))
            if a < s:
                dep += (1 - (a / s) ** 2) * .22
        v.co = d * radius * (1 + n - dep)
    colors(bm, lambda p: (min(1, max(0, .5 + (p.length / radius - 1) * 2.2)), abs(noise.noise(p.normalized() * 2.3)) * 2, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = to_object(name, bm)
    return ob


def funnel(name, height=12.0, r0=.5, r1=5.0, segs=20, rings=12):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UV")
    verts = []
    for j in range(rings + 1):
        t = j / rings
        r = r0 + (r1 - r0) * (t ** 1.6)
        row = []
        for i in range(segs):
            a = i / segs * math.tau + t * 1.1  # a slight twist reads as spin even when still
            row.append(bm.verts.new((math.cos(a) * r, t * height, math.sin(a) * r)))
        verts.append(row)
    for j in range(rings):
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((verts[j][i], verts[j][i2], verts[j + 1][i2], verts[j + 1][i]))
            for l in f.loops:
                vi = list(l.vert.co)
                l[uv].uv = (math.atan2(l.vert.co.z, l.vert.co.x) / math.tau % 1.0, l.vert.co.y / height)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    colors(bm, lambda p: (1 - p.y / height * .3, 0, p.y / height))
    return to_object(name, bm)


def leaf(name):
    bm = bmesh.new()
    pts = [(0, 0, 0), (.12, .05, .1), (.18, .12, .28), (.1, .2, .5), (0, .24, .62), (-.1, .2, .5), (-.18, .12, .28), (-.12, .05, .1)]
    vs = [bm.verts.new((x, y, z)) for x, y, z in pts]
    bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    colors(bm, lambda p: (1, 0, p.z / .62))
    return to_object(name, bm)


def crescent(name, radius=6.0, arc=2.4, thick=.5, segs=32):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UV")
    rows = []
    for i in range(segs + 1):
        t = i / segs
        a = -arc / 2 + arc * t
        w = math.sin(t * math.pi) ** .7 * thick  # blade tapers to points at both tips
        p = lambda rr, yy: bm.verts.new((math.sin(a) * rr, yy, math.cos(a) * rr))
        rows.append((p(radius + w * 1.4, 0), p(radius, w * .6), p(radius - w * 1.2, 0), p(radius, -w * .6)))
    for i in range(segs):
        for k in range(4):
            k2 = (k + 1) % 4
            f = bm.faces.new((rows[i][k], rows[i + 1][k], rows[i + 1][k2], rows[i][k2]))
            for l in f.loops:
                l[uv].uv = (i / segs if l.vert in (rows[i][k], rows[i][k2]) else (i + 1) / segs, k / 4)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    colors(bm, lambda p: (1, 0, (math.atan2(p.x, p.z) / arc) + .5))
    return to_object(name, bm)


def slab(name):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * 1.1 + v.co.y * .15, v.co.y * 2.6 * (1 + .25 * (v.co.x > 0)), v.co.z * .5))
    colors(bm, lambda p: (.6 + .4 * (p.y + 1.3) / 2.6, 0, (p.y + 1.3) / 2.6))
    return to_object(name, bm)


# Verdant Maw jaw halves, authored in glTF space (+Y up, +Z forward = the mouth's direction, hinge at the
# back) in the closed pose: the lower jaw sits on y = 0, the lip plane of both halves is y = MAW_LIP_Y.
MAW_A, MAW_C, MAW_D, MAW_T = 1.45, 1.75, 1.15, 0.22  # semi-axes x, z, depth; shell thickness
MAW_LIP_Y = MAW_D


def smooth01(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def tooth(bm, col, base, lean, height, radius, sides=5):
    """A curved cone of `sides` faces: its root buried in the lip at `base`, its tip along `lean`."""
    rings = 3
    rows = []
    axis = lean.normalized()
    side_a = axis.cross(Vector((1, 0, 0)))
    if side_a.length < .2:
        side_a = axis.cross(Vector((0, 0, 1)))
    side_a.normalize()
    side_b = axis.cross(side_a).normalized()
    bend = Vector((-base.x, 0, -base.z)).normalized() * height * .22
    for j in range(rings + 1):
        t = j / rings
        c = base + axis * (height * t) + bend * t * t
        r = radius * (1 - t) ** .9
        if j == rings:
            v = bm.verts.new(c)
            col[v] = (1, 1, 0)
            rows.append([v])
            continue
        row = []
        for i in range(sides):
            ang = i / sides * math.tau + (.3 if j % 2 else 0)
            v = bm.verts.new(c + side_a * math.cos(ang) * r + side_b * math.sin(ang) * r)
            col[v] = (.55 + .45 * t, 1, 0)
            row.append(v)
        rows.append(row)
    for j in range(rings - 1):
        for i in range(sides):
            i2 = (i + 1) % sides
            bm.faces.new((rows[j][i], rows[j][i2], rows[j + 1][i2], rows[j + 1][i]))
    for i in range(sides):
        bm.faces.new((rows[rings - 1][i], rows[rings - 1][(i + 1) % sides], rows[rings][0]))


def maw_jaw(name, upper):
    """One jaw half: a thick half-ellipsoid shell (bark outside, hollow inside) with a ring of curved teeth.
    Vertex colour: R = occlusion (the hollow darkens with depth), G = tooth mask, B = 1 on the inner skin."""
    random.seed(41 if upper else 17)
    sph = bmesh.new()
    bmesh.ops.create_uvsphere(sph, u_segments=18, v_segments=11, radius=1.0)
    bmesh.ops.delete(sph, geom=[v for v in sph.verts if v.co.y > 1e-4], context="VERTS")
    sph.verts.ensure_lookup_table()
    sph.edges.ensure_lookup_table()
    unit = [v.co.copy() for v in sph.verts]
    faces = [[v.index for v in f.verts] for f in sph.faces]
    rim_edges = [(e.verts[0].index, e.verts[1].index) for e in sph.edges if len(e.link_faces) == 1]
    sph.free()

    bm = bmesh.new()
    col = {}
    outer, inner = [], []
    for u in unit:
        d = u.normalized()
        ribs = max(0.0, math.cos(math.atan2(u.y, u.x) * 6)) ** 2 * .1 * smooth01(.0, .3, -u.y)
        bump = noise.fractal(d * 2.2 + Vector((3, 1, 5)), 1.0, 2.0, 3) * .1
        pos = Vector((u.x * MAW_A, u.y * MAW_D, u.z * MAW_C))
        pos += Vector((u.x, u.y * .6, u.z)).normalized() * (ribs + bump)
        v = bm.verts.new(pos)
        col[v] = (.55 + .45 * (1 + u.y), 0, 0)  # darker toward the ground
        outer.append(v)
    for u in unit:
        pos = Vector((u.x * (MAW_A - MAW_T), u.y * (MAW_D - MAW_T), u.z * (MAW_C - MAW_T * 1.1)))
        pos += Vector((0, noise.noise(u * 2.5) * .05, 0))
        v = bm.verts.new(pos)
        depth = -u.y  # 0 at the lip, 1 at the bottom of the hollow
        col[v] = (.9 - .8 * smooth01(.0, .8, depth) ** .8, 0, 1)
        inner.append(v)
    for f in faces:
        bm.faces.new([outer[i] for i in f])
        bm.faces.new([inner[i] for i in reversed(f)])
    for i, j in rim_edges:
        quad = [outer[i], outer[j], inner[j], inner[i]]
        n = (quad[1].co - quad[0].co).cross(quad[3].co - quad[0].co)
        bm.faces.new(quad if n.y > 0 else list(reversed(quad)))

    # teeth along the inner edge of the lip, the upper half offset half a step so the two interlock
    step_phase = .5 if upper else 0.0
    count = 9
    for side in (-1, 1):
        for k in range(count):
            phi = .22 + (k + step_phase) / count * 2.05
            sp, cp = math.sin(phi), math.cos(phi)
            size = 1 - .55 * phi / 2.4
            h = (.55 + .45 * random.random()) * size * 1.3
            base = Vector((side * sp * (MAW_A - MAW_T * .85), -.08, cp * (MAW_C - MAW_T * 1.0)))
            lean = Vector((-side * sp * .28, 1.0, -cp * .12))
            tooth(bm, col, base, lean, h, .11 + .09 * size)
    for dx in (-.14, .14):  # the front pair
        base = Vector((dx, -.08, MAW_C - MAW_T * 1.0))
        tooth(bm, col, base, Vector((-dx * .5, 1.0, -.1)), 1.1 + random.random() * .2, .17)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts:  # the lip plane of the lower jaw sits at MAW_LIP_Y, its bottom on 0
        v.co.y += MAW_LIP_Y
    if upper:  # the upper jaw is the lower one mirrored about the lip plane
        for v in bm.verts:
            v.co.y = 2 * MAW_LIP_Y - v.co.y
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    layer = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        for l in f.loops:
            r, g, b = col[l.vert]
            l[layer] = (r, g, b, 1.0)
    for v in bm.verts:  # glTF space (x, y, z) to Blender (x, -z, y); the exporter maps it back
        v.co = Vector((v.co.x, -v.co.z, v.co.y))
    return to_object(name, bm)


def thorn(name, length=2.4):
    bm = bmesh.new()
    segs, rings = 6, 6
    rows = []
    for j in range(rings + 1):
        t = j / rings
        r = .28 * (1 - t) ** 1.2 + .01
        cx = math.sin(t * 1.3) * .35  # a curved spike
        rows.append([bm.verts.new((cx + math.cos(i / segs * math.tau) * r, t * length, math.sin(i / segs * math.tau) * r)) for i in range(segs)])
    for j in range(rings):
        for i in range(segs):
            i2 = (i + 1) % segs
            bm.faces.new((rows[j][i], rows[j][i2], rows[j + 1][i2], rows[j + 1][i]))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    colors(bm, lambda p: (1 - p.y / length * .5, 0, p.y / length))
    return to_object(name, bm)


def main():
    for name, builder in [
        ("meteor_rock", lambda n: rock(n, 2.1, 3, 7, 6)),
        ("meteor_chunk_a", lambda n: rock(n, .3, 2, 3, 2)),
        ("meteor_chunk_b", lambda n: rock(n, .3, 2, 9, 3)),
        ("meteor_chunk_c", lambda n: rock(n, .3, 2, 21, 2)),
        ("tornado_funnel", funnel),
        ("tornado_leaf", leaf),
        ("sundering_crescent", crescent),
        ("rock_slab", slab),
        ("maw_jaw_upper", lambda n: maw_jaw(n, True)),
        ("maw_jaw_lower", lambda n: maw_jaw(n, False)),
        ("maw_thorn", thorn),
    ]:
        if ONLY and not name.startswith(ONLY):
            continue
        reset()
        ob = builder(name)
        export(ob, name, meshopt=name.startswith("maw_jaw"))


main()
