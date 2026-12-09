"""Ultimate-skill hero meshes (spec 23 section 5): meteor rock + chunks, tornado funnel + leaf, sundering
crescent + rock slab, Verdant Maw jaw + thorn. Low-poly, UV'd along the effect's flow axis, one vertex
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


def export(ob, name):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", use_selection=True,
                              export_apply=True, export_vertex_color="ACTIVE", export_materials="NONE", export_yup=True)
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


def maw_jaw(name, radius=3.0, teeth=9):
    """Half-shell jaw (hemisphere, open to +Z) with jagged teeth; the effect rotates two copies to bite."""
    random.seed(11)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    for v in list(bm.verts):
        if v.co.y < -.05:
            v.co.y = -.05 * radius * .1
        v.co = Vector((v.co.x, max(v.co.y, 0) * .8, v.co.z * 1.0)) + Vector((0, noise.noise(v.co * 1.5) * .25, 0))
    for i in range(teeth):
        a = (i + .5) / teeth * math.pi
        base = Vector((math.cos(a) * radius * .95, .15, math.sin(a) * radius * .95))
        tip = base + Vector((-math.cos(a), .0, -math.sin(a))) * (.9 + random.random() * .5) + Vector((0, .8 + random.random() * .8, 0))
        b1 = base + rot_y(Vector((0, 0, .26)), a)
        b2 = base - rot_y(Vector((0, 0, .26)), a)
        vb1, vb2, vt = bm.verts.new(b1), bm.verts.new(b2), bm.verts.new(tip)
        vb3 = bm.verts.new(base + Vector((0, .35, 0)))
        bm.faces.new((vb1, vb2, vt)); bm.faces.new((vb2, vb3, vt)); bm.faces.new((vb3, vb1, vt))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    colors(bm, lambda p: (.55 + .45 * min(1, p.y / 1.2), abs(noise.noise(p * 1.6)) * 2, min(1, p.y / 2.4)))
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
        ("maw_jaw", maw_jaw),
        ("maw_thorn", thorn),
    ]:
        reset()
        ob = builder(name)
        export(ob, name)


main()
