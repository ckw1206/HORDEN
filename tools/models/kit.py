"""Shared shape kit of the original model parts (docs/design/23-model-standard.md section 8).

Used by the horde polish (horde.py), the bosses (bosses/) and the map props (props/nature.py) under
Blender in background mode; never imported by the game. Everything is built from numbers in the
calling script, with no random draws but `Rand` (a seeded integer hash), so a rebuild writes the same
geometry. Blender frame: front is -Y, the character's left is +X, up is +Z.

Colours come only from `src/render/models/palette.ts`: `palette()` reads the table and `slot(token)`
makes the flat `slot_<token>` material, so no hex is written in a build script.
"""

import math
import os
import re

import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

import common as c

PALETTE_TS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "render", "models",
                          "palette.ts")
_PALETTE = {}


def palette():
    """token -> sRGB hex, read from palette.ts (the only place a hex is written, 09 section 10.8)."""
    if not _PALETTE:
        text = open(PALETTE_TS, encoding="utf8").read()
        table = text[text.index("PALETTE_HEX"):]
        table = table[:table.index("\n};")]
        for key, value in re.findall(r'^\s*"?([a-zA-Z0-9_.]+)"?:\s*"(#[0-9a-fA-F]{6})"', table, re.M):
            _PALETTE[key] = value
    return _PALETTE


def slot(token, glow=0.0):
    """The flat material `slot_<token>` in that token's colour."""
    assert token != "warning", "a model never uses the warning token (09 section 10.8)"
    return c.slot(token, palette()[token], glow)


class Rand:
    """A seeded value in [0, 1) per call (an integer hash; no library random state)."""

    def __init__(self, seed):
        self.state = (seed * 2654435761 + 1) & 0xFFFFFFFF

    def __call__(self, lo=0.0, hi=1.0):
        s = self.state
        s ^= (s << 13) & 0xFFFFFFFF
        s ^= s >> 17
        s ^= (s << 5) & 0xFFFFFFFF
        self.state = s
        return lo + (hi - lo) * (s / 4294967296.0)


# ---------------------------------------------------------------- shapes: each returns a bmesh


def bm_ellipsoid(center, radii, rot=None, seg=10, rings=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings or max(4, seg // 2 + 1), radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    m = Matrix.Translation(Vector(center))
    if rot is not None:
        m = m @ rot.to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def bm_ico(center, radii, sub=1, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    m = Matrix.Translation(Vector(center))
    if rot is not None:
        m = m @ rot.to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def _frames(points):
    """A tangent and two cross axes per point of a polyline, carried along without twisting."""
    pts = [Vector(p) for p in points]
    tangents = []
    for i in range(len(pts)):
        a = pts[max(0, i - 1)]
        b = pts[min(len(pts) - 1, i + 1)]
        tangents.append((b - a).normalized())
    first = tangents[0]
    ref = Vector((0, 0, 1)) if abs(first.z) < 0.9 else Vector((1, 0, 0))
    u = first.cross(ref).normalized()
    out = []
    prev = first
    for t in tangents:
        u = (prev.rotation_difference(t) @ u).normalized()
        prev = t
        out.append((t, u, t.cross(u).normalized()))
    return pts, out


def bm_tube(points, radii, seg=6, flat=1.0, cap=True, twist=0.0):
    """A tube through `points` with a radius per point; a radius of 0 at an end closes to a point.

    `flat` squashes the cross-section along its second axis (1 is round, 0.3 a blade)."""
    pts, frames = _frames(points)
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    bm = bmesh.new()
    rings = []
    for i, (p, r) in enumerate(zip(pts, radii)):
        _t, u, v = frames[i]
        if r <= 1e-6:
            rings.append([bm.verts.new(p)])
            continue
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + twist * i
            ring.append(bm.verts.new(p + u * (math.cos(a) * r) + v * (math.sin(a) * r * flat)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        for k in range(seg):
            n = (k + 1) % seg
            if len(a) == 1:
                bm.faces.new((a[0], b[n], b[k]))
            elif len(b) == 1:
                bm.faces.new((a[k], a[n], b[0]))
            else:
                bm.faces.new((a[k], a[n], b[n], b[k]))
    if cap:
        if len(rings[0]) > 1:
            bm.faces.new(list(reversed(rings[0])))
        if len(rings[-1]) > 1:
            bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_capsule(a, b, r1, r2, seg=10):
    """A tapered limb with rounded ends: a tube with a short dome at each end."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    pts = [a - d * r1 * 0.8, a - d * r1 * 0.45, a, a.lerp(b, 0.5), b, b + d * r2 * 0.45, b + d * r2 * 0.8]
    radii = [0.0, r1 * 0.75, r1, (r1 + r2) * 0.52, r2, r2 * 0.75, 0.0]
    return bm_tube(pts, radii, seg)


def bm_cone(base, tip, radius, seg=5, flat=1.0):
    return bm_tube([base, tip], [radius, 0.0], seg, flat)


def bm_horn(base, mid, tip, radius, seg=6, steps=4, flat=1.0):
    """A curved horn: a quadratic curve from `base` through `mid`'s pull to `tip`, tapering to a point."""
    p0, p1, p2 = Vector(base), Vector(mid), Vector(tip)
    pts, radii = [], []
    for i in range(steps + 1):
        t = i / steps
        pts.append(p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t)
        radii.append(radius * (1 - t) ** 0.8)
    return bm_tube(pts, radii, seg, flat)


def bm_crystal(base, tip, radius, seg=5, waist=0.62, twist=0.0):
    """A faceted shard: a prism that narrows to a point past `waist` of its length."""
    base, tip = Vector(base), Vector(tip)
    pts = [base, base.lerp(tip, waist), tip]
    return bm_tube(pts, [radius * 0.72, radius, 0.0], seg, twist=twist)


def bm_ring(center, normal, radius, thick, seg=12, tube_seg=5, arc=(0.0, 2 * math.pi)):
    n = Vector(normal).normalized()
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    u = n.cross(ref).normalized()
    v = n.cross(u).normalized()
    closed = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6
    bm = bmesh.new()
    rings = []
    count = seg if closed else seg + 1
    for i in range(count):
        a = arc[0] + (arc[1] - arc[0]) * i / seg
        out = u * math.cos(a) + v * math.sin(a)
        ring = []
        for k in range(tube_seg):
            b = 2 * math.pi * k / tube_seg
            ring.append(bm.verts.new(Vector(center) + out * (radius + math.cos(b) * thick) + n * math.sin(b) * thick))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for k in range(tube_seg):
            m = (k + 1) % tube_seg
            bm.faces.new((a[k], a[m], b[m], b[k]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_box(center, size, rot=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES", profile=0.5)
    m = Matrix.Translation(Vector(center))
    if rot is not None:
        m = m @ rot.to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def look(direction, up=(0, 0, 1)):
    """A 3x3 rotation whose Z axis is `direction` (for shapes built along Z)."""
    z = Vector(direction).normalized()
    ref = Vector(up)
    if abs(z.dot(ref.normalized())) > 0.97:
        ref = Vector((0, 1, 0))
    x = ref.cross(z).normalized()
    y = z.cross(x).normalized()
    return Matrix((x, y, z)).transposed()


def roughen(bm, amount, seed):
    """Move each vertex along its normal by up to `amount` (a hash of its index), for stone and bark."""
    bm.normal_update()
    bm.verts.index_update()
    moves = []
    for v in bm.verts:
        r = Rand(seed * 977 + v.index)
        r()
        moves.append((v, v.normal * r(-amount, amount)))
    for v, d in moves:
        v.co += d
    return bm


def obj_from_bm(bm, name, material):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    me.materials.append(material)
    return obj


# ---------------------------------------------------------------- skinning


def weight(obj, arm, weights):
    """Bind `obj` to `arm` with one weight table {bone: weight} for every vertex."""
    total = sum(weights.values())
    for bone, w in weights.items():
        assert bone in arm.data.bones, "%s: %r is not a bone" % (obj.name, bone)
        obj.vertex_groups.new(name=bone).add(list(range(len(obj.data.vertices))), w / total, "REPLACE")
    bind(obj, arm)


def bind(obj, arm):
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)


class Surface:
    """Queries on a skinned mesh in its bind pose: where a ray meets it and what weights it has there."""

    def __init__(self, obj):
        me = obj.data
        me.calc_loop_triangles()
        self.co = [v.co.copy() for v in me.vertices]
        self.tris = [tuple(t.vertices) for t in me.loop_triangles]
        self.bvh = BVHTree.FromPolygons(self.co, self.tris)
        names = {g.index: g.name for g in obj.vertex_groups}
        self.weights = [{names[g.group]: g.weight for g in v.groups if g.weight > 1e-4} for v in me.vertices]
        self.kd = KDTree(len(self.co))
        for i, p in enumerate(self.co):
            self.kd.insert(p, i)
        self.kd.balance()

    def weights_at(self, point):
        _co, index, _d = self.kd.find(Vector(point))
        return dict(self.weights[index])

    def cast(self, origin, direction):
        """(point, normal) where the ray from `origin` first meets the surface, or None."""
        hit = self.bvh.ray_cast(Vector(origin), Vector(direction).normalized())
        return None if hit[0] is None else (hit[0], hit[1])

    def toward(self, point, from_dir, reach=3.0):
        """The outermost surface point met coming from `from_dir` toward `point`."""
        d = Vector(from_dir).normalized()
        hit = self.cast(Vector(point) + d * reach, -d)
        if hit is None:
            co, normal, _i, _d = self.bvh.find_nearest(Vector(point))
            return co, normal
        return hit


# ---------------------------------------------------------------- organic union


class Sculpt:
    """Overlapping shapes, each following one bone, fused into one smooth skin.

    The union is a voxel remesh; weights are blended from the distance to each source shape, so a
    joint bends smoothly."""

    def __init__(self):
        self.parts = []  # (bmesh, bone)

    def add(self, bm, bone):
        self.parts.append((bm, bone))

    def build(self, name, arm, material, voxel, triangles, smooth=2, blend=0.06):
        sources = []
        union = bmesh.new()
        for bm, bone in self.parts:
            bm.verts.index_update()
            verts = [v.co.copy() for v in bm.verts]
            faces = [[v.index for v in f.verts] for f in bm.faces]
            sources.append((BVHTree.FromPolygons(verts, faces), bone))
            new = [union.verts.new(p) for p in verts]
            for f in faces:
                union.faces.new([new[i] for i in f])
            bm.free()
        self.parts = []
        obj = obj_from_bm(union, name, material)
        c.select_only(obj)
        obj.data.remesh_voxel_size = voxel
        obj.data.remesh_voxel_adaptivity = 0.0
        bpy.ops.object.voxel_remesh()
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for _i in range(smooth):
            bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.to_mesh(obj.data)
        bm.free()
        c.decimate(obj, triangles)
        obj.data.materials.clear()
        obj.data.materials.append(material)
        if arm is None:
            return obj
        groups = {}
        for v in obj.data.vertices:
            near = {}
            for tree, bone in sources:
                co, normal, _i, dist = tree.find_nearest(v.co)
                if (v.co - co).dot(normal) < 0:
                    dist = 0.0
                near[bone] = min(dist, near.get(bone, 1e9))
            lowest = min(near.values())
            top = sorted(((math.exp(-(d - lowest) / blend), b) for b, d in near.items()), reverse=True)[:4]
            top = [(w, b) for w, b in top if w > 0.03]
            total = sum(w for w, _b in top)
            for w, bone in top:
                if bone not in groups:
                    groups[bone] = obj.vertex_groups.new(name=bone)
                groups[bone].add([v.index], w / total, "REPLACE")
        bind(obj, arm)
        return obj


def paint_faces(obj, rule):
    """Re-paint faces: `rule(centre, normal)` returns a token or None (keep)."""
    me = obj.data
    me.update()
    index = {m.name: i for i, m in enumerate(me.materials)}
    for poly in me.polygons:
        token = rule(poly.center.copy(), poly.normal.copy())
        if token is None:
            continue
        mat = slot(token)
        if mat.name not in index:
            index[mat.name] = len(me.materials)
            me.materials.append(mat)
        poly.material_index = index[mat.name]


def join(objs, name):
    obj = c.join(objs, name) if len(objs) > 1 else objs[0]
    obj.name = name
    obj.data.name = name
    return obj


def used_slots(obj):
    """Drop material slots no face uses; return the slot names."""
    c.select_only(obj)
    bpy.ops.object.material_slot_remove_unused()
    return [m.name for m in obj.data.materials]


def canonical(obj, sharp=True):
    """Rebuild the mesh with its faces in one fixed order, so its edges are numbered the same on every
    run: the decimator breaks ties by element order, and joins and cleanups leave that order
    varying (R-27.16). Vertex order, vertex groups and materials are kept."""
    me = obj.data
    names = [g.name for g in obj.vertex_groups]
    verts = [tuple(v.co) for v in me.vertices]
    weights = [[(g.group, g.weight) for g in v.groups] for v in me.vertices]
    faces = []
    for p in me.polygons:
        ids = list(p.vertices)
        first = ids.index(min(ids))
        faces.append((p.material_index, ids[first:] + ids[:first]))
    faces.sort()
    new = bpy.data.meshes.new(me.name + "_c")
    new.from_pydata(verts, [], [ids for _m, ids in faces])
    for mat in me.materials:
        new.materials.append(mat)
    for poly, (mat, _ids) in zip(new.polygons, faces):
        poly.material_index = mat
    name = me.name
    obj.data = new
    bpy.data.meshes.remove(me)
    new.name = name
    obj.vertex_groups.clear()
    for group in names:
        obj.vertex_groups.new(name=group)
    for i, groups in enumerate(weights):
        for g, w in groups:
            obj.vertex_groups[g].add([i], w, "REPLACE")
    if sharp:
        c.mark_sharp(obj)
