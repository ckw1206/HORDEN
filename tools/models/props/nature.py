"""The map props: original low-poly trees, rocks, wood and ground cover of the Verdant Wilds and the
Ashen Highlands (docs/design/23-model-standard.md section 11, R-27.8). One .glb per prop: metres, Y up,
pivot at the base centre, uniform scale 1, flat facets, no textures, every material a `slot_<token>`
of src/render/models/palette.ts. The files carry no normals (the game computes one per facet).

Run under Blender in background mode (nothing is imported or downloaded):

    blender --background --factory-startup --python tools/models/props/nature.py -- \
        [--out public/assets/models/props] [--only <id>] [--sheet <png>]

Heights are those of the size ladder, except where a big prop's collider (content/maps/props) says
otherwise: the collider is the sim's and never changes here. A trunk's width matches its collider.
Blender frame: up is +Z; the exporter turns it to Y up.
"""

import argparse
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import common as c  # noqa: E402
import kit as k  # noqa: E402

TRIS_MAX = 250  # MODEL_PROP_TRIANGLES_MAX
BYTES_MAX = 8000  # MODEL_PROP_BYTES_MAX


def V(x, y, z):
    return Vector((x, y, z))


class Prop:
    """The pieces of one prop, each in one palette token. Pieces draw in the order their tokens first
    appear, so add what lies underneath first (ground cover writes no depth)."""

    def __init__(self, seed):
        self.rng = k.Rand(seed)
        self.pieces = []

    def add(self, bm, token):
        self.pieces.append((bm, token))

    # ------------------------------------------------------------ shapes

    def blob(self, centre, radii, token, rough=0.14, sub=1):
        """A faceted clump: a rough icosphere (20 triangles at sub 1, 80 at sub 2)."""
        bm = k.bm_ico((0, 0, 0), radii, sub=sub)
        k.roughen(bm, min(radii) * rough, int(self.rng(1, 100000)))
        turn = Matrix.Rotation(self.rng(0, 6.28), 3, "Z") @ Matrix.Rotation(self.rng(-0.3, 0.3), 3, "X")
        bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(centre)) @ turn.to_4x4(), verts=bm.verts)
        self.add(bm, token)

    def limb(self, points, radii, token, seg=5, cap=False):
        self.add(k.bm_tube([Vector(p) for p in points], radii, seg, cap=cap), token)

    def spike(self, base, tip, radius, token, seg=3):
        """An open cone to a point (`seg` triangles)."""
        self.add(k.bm_tube([Vector(base), Vector(tip)], [radius, 0.0], seg, cap=False), token)

    def disc(self, centre, radius, token, seg=8, rise=0.0, normal=(0, 0, 1)):
        """A fan facing `normal`, its middle raised by `rise` (`seg` triangles)."""
        n = Vector(normal).normalized()
        u = n.orthogonal().normalized()
        v = n.cross(u)
        bm = bmesh.new()
        mid = bm.verts.new(Vector(centre) + n * rise)
        ring = [bm.verts.new(Vector(centre) + u * math.cos(6.2832 * i / seg) * radius +
                             v * math.sin(6.2832 * i / seg) * radius) for i in range(seg)]
        for i in range(seg):
            bm.faces.new((mid, ring[i], ring[(i + 1) % seg]))
        self.add(bm, token)

    def prism(self, base, top, radius, token, seg=6, taper=0.85, tip=0.0, top_token=None):
        """A faceted column from `base` to `top`, closed by a low point `tip` metres above."""
        base, top = Vector(base), Vector(top)
        axis = (top - base).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        phase = self.rng(0, 1)
        bm = bmesh.new()
        lo, hi = [], []
        for i in range(seg):
            a = 6.2832 * (i + phase) / seg
            out = u * math.cos(a) + v * math.sin(a)
            lo.append(bm.verts.new(base + out * radius))
            hi.append(bm.verts.new(top + out * radius * taper + axis * self.rng(-0.08, 0.08) * radius))
        for i in range(seg):
            n = (i + 1) % seg
            bm.faces.new((lo[i], lo[n], hi[n], hi[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        lid = bmesh.new()
        mid = lid.verts.new(top + axis * tip)
        ring = [lid.verts.new(p.co.copy()) for p in hi]
        for i in range(seg):
            lid.faces.new((ring[i], ring[(i + 1) % seg], mid))
        self.add(bm, token)
        self.add(lid, top_token or token)

    def tier(self, z, radius, height, token, points=8, droop=0.18):
        """A jagged conifer skirt: a pointed roof over a shallow underside (2 * `points` triangles)."""
        bm = bmesh.new()
        top = bm.verts.new((0, 0, z + height))
        under = bm.verts.new((0, 0, z + height * 0.22))
        phase = self.rng(0, 6.28)
        ring = []
        for i in range(points):
            a = phase + 6.2832 * i / points
            r = radius * (1.0 if i % 2 == 0 else 0.68) * self.rng(0.92, 1.08)
            dz = -droop * height if i % 2 == 0 else droop * height * 0.4
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z + dz)))
        for i in range(points):
            n = (i + 1) % points
            bm.faces.new((ring[i], ring[n], top))
            bm.faces.new((ring[n], ring[i], under))
        self.add(bm, token)

    def trunk(self, points, radii, token, roots=4, seg=7, root_len=1.7):
        """A trunk with buttress roots; `radii[0]` is the collider's half-width or just under."""
        self.limb(points, radii, token, seg)
        base = Vector(points[0])
        r = radii[0]
        for i in range(roots):
            a = 6.2832 * (i + self.rng(-0.2, 0.2)) / roots
            d = V(math.cos(a), math.sin(a), 0)
            self.spike(base + d * r * 0.6 + V(0, 0, r * 1.1), base + d * r * root_len + V(0, 0, -0.02), r * 0.46,
                       token, 4)

    def branch(self, a, b, c_, radius, token, seg=4):
        self.limb([a, b, c_], [radius, radius * 0.62, 0.0], token, seg)

    # ------------------------------------------------------------ build

    def build(self, name):
        tokens = []
        objs = []
        for i, (bm, token) in enumerate(self.pieces):
            if token not in tokens:
                tokens.append(token)
            objs.append(k.obj_from_bm(bm, "p%03d" % i, k.slot(token)))
        obj = k.join(objs, name)
        me = obj.data
        # slot order is first use, whatever order the join left
        names = [m.name for m in me.materials]
        faces = [names[p.material_index] for p in me.polygons]
        order = ["slot_" + t for t in tokens]
        mats = [bpy.data.materials[n] for n in order]
        me.materials.clear()
        for m in mats:
            me.materials.append(m)
        for poly, n in zip(me.polygons, faces):
            poly.material_index = order.index(n)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        # nothing below the ground
        for v in me.vertices:
            v.co.z = max(v.co.z, 0.0)
        # the pivot is the base centre: stretch each side of x and y to the same reach, which leaves
        # what stands at the origin (a trunk on its collider) where it is
        for axis in (0, 1):
            lo = min(v.co[axis] for v in me.vertices)
            hi = max(v.co[axis] for v in me.vertices)
            reach = (hi - lo) / 2
            assert lo < 0 < hi, "%s does not straddle its pivot" % name
            for v in me.vertices:
                v.co[axis] *= reach / (hi if v.co[axis] > 0 else -lo)
        lowest = min(v.co.z for v in me.vertices)
        for v in me.vertices:
            v.co.z -= lowest
        # a binary grid of positions compresses far better than free floats
        for v in obj.data.vertices:
            v.co = Vector([round(x * 256) / 256 for x in v.co])
        k.canonical(obj, sharp=False)
        for p in obj.data.polygons:
            p.use_smooth = False
        return obj


# ---------------------------------------------------------------- Verdant Wilds


def verdant_tree_round(p):
    """A full-crowned broadleaf, 5 m."""
    p.trunk([(0, 0, 0), (0.05, 0, 1.2), (0, 0.04, 2.5)], [0.38, 0.26, 0.2], "bark")
    p.branch((0, 0, 1.7), (0.5, 0.1, 2.3), (0.95, 0.15, 2.85), 0.15, "bark")
    p.branch((0, 0, 2.0), (-0.45, -0.2, 2.6), (-0.8, -0.35, 3.15), 0.13, "bark")
    p.blob((0.95, 0.2, 3.0), (0.85, 0.85, 0.68), "leaf_dark")
    p.blob((-0.85, -0.4, 3.25), (0.9, 0.85, 0.72), "leaf_dark")
    p.blob((-0.2, 0.8, 3.05), (0.85, 0.8, 0.66), "grove_mid")
    p.blob((0.2, -0.8, 3.15), (0.8, 0.8, 0.66), "grove_mid")
    p.blob((0.05, 0.05, 3.7), (1.35, 1.35, 1.0), "leaf_dark", 0.12)
    p.blob((0.45, -0.15, 4.35), (0.8, 0.8, 0.62), "leaf_light")
    p.blob((-0.5, 0.25, 4.25), (0.75, 0.72, 0.6), "leaf_light")


def verdant_tree_oak(p):
    """A broad, low oak on a thick forked bole, 4.4 m."""
    p.trunk([(0, 0, 0), (0, 0, 0.7), (0, 0, 1.45)], [0.62, 0.44, 0.4], "bark", roots=5, seg=7, root_len=1.55)
    p.limb([(0, 0, 1.3), (0.55, 0.1, 2.0), (1.2, 0.15, 2.7)], [0.3, 0.19, 0.08], "bark", 5)
    p.limb([(0, 0, 1.3), (-0.5, -0.1, 2.1), (-1.15, -0.25, 2.75)], [0.28, 0.18, 0.08], "bark", 5)
    p.branch((0, 0, 1.35), (0.05, 0.3, 2.3), (0.1, 0.75, 3.0), 0.2, "bark")
    p.blob((1.45, 0.2, 2.95), (1.15, 1.05, 0.72), "leaf_dark")
    p.blob((-1.4, -0.3, 3.0), (1.15, 1.1, 0.74), "leaf_light")
    p.blob((0.15, 1.15, 3.2), (1.15, 1.0, 0.74), "leaf_dark")
    p.blob((-0.05, -1.05, 3.1), (1.1, 1.0, 0.7), "leaf_dark")
    p.blob((0.1, 0.05, 3.6), (1.35, 1.35, 0.8), "leaf_light")
    p.blob((-0.5, 0.35, 3.95), (0.8, 0.8, 0.5), "leaf_light")


def verdant_tree_tall(p):
    """A slim pale-crowned birch shape in tiers, 5 m."""
    p.trunk([(0, 0, 0), (-0.06, 0.02, 1.5), (0.04, 0, 3.0), (0, 0, 4.2)], [0.27, 0.2, 0.14, 0.06], "bark", roots=3,
            seg=6)
    for z, a in ((0.9, 0.4), (1.45, 3.6), (1.15, 2.1)):
        d = V(math.cos(a), math.sin(a), 0)
        p.spike(d * 0.14 + V(0, 0, z), d * 0.55 + V(0, 0, z + 0.3), 0.07, "bark", 4)
    p.blob((0.12, 0.0, 2.35), (0.95, 0.9, 0.55), "grove_mid")
    p.blob((-0.35, 0.15, 2.95), (0.85, 0.8, 0.52), "grove_light")
    p.blob((0.35, -0.12, 3.45), (0.8, 0.78, 0.55), "grove_mid")
    p.blob((-0.18, -0.05, 4.05), (0.7, 0.68, 0.58), "grove_light")
    p.blob((0.06, 0.04, 4.62), (0.45, 0.45, 0.42), "grove_light")


def verdant_tree_pine(p):
    """A tall pine of five ragged skirts, 5 m."""
    p.trunk([(0, 0, 0), (0, 0, 1.4)], [0.28, 0.17], "bark", roots=4, seg=6)
    p.tier(0.95, 1.35, 1.2, "grove_dark", 12)
    p.tier(1.7, 1.15, 1.15, "grove_mid", 12)
    p.tier(2.45, 0.95, 1.1, "grove_dark", 10)
    p.tier(3.15, 0.74, 1.05, "grove_mid", 10)
    p.tier(3.85, 0.52, 1.15, "grove_light", 8)


def verdant_bush(p):
    """A berry bush, under 1 m."""
    p.blob((0.38, 0.1, 0.34), (0.55, 0.52, 0.42), "leaf_dark", 0.2)
    p.blob((-0.38, 0.16, 0.3), (0.54, 0.54, 0.38), "grove_mid", 0.2)
    p.blob((0.02, -0.12, 0.54), (0.58, 0.56, 0.38), "leaf_light", 0.2)
    for x, y, z in ((0.45, -0.38, 0.52), (-0.2, -0.45, 0.6), (0.1, 0.4, 0.82), (-0.62, 0.18, 0.5)):
        p.disc((x, y, z), 0.1, "flower_pink", 3, 0.07, (x, y, 0.7))


def tuft(p, tokens, blades, reach, height, width):
    for i in range(blades):
        a = 6.2832 * i / blades + p.rng(-0.35, 0.35)
        d = V(math.cos(a), math.sin(a), 0)
        out = p.rng(0.35, 1.0)
        base = d * reach * 0.25 * out
        tip = d * reach * out + V(0, 0, height * p.rng(0.65, 1.15) * (1.2 - out * 0.4))
        p.spike(base, tip, width, tokens[i % len(tokens)], 3)


def verdant_grass(p):
    """A tuft of blades, 0.3 m."""
    tuft(p, ("grass_mid", "grass_light", "grass_dark"), 8, 0.36, 0.32, 0.055)


def leaves(p, token, count, reach):
    for i in range(count):
        a = 6.2832 * i / count + 0.7
        d = V(math.cos(a), math.sin(a), 0)
        p.spike(d * 0.03, d * reach + V(0, 0, 0.09), 0.07, token, 3)


def verdant_flower_pink(p):
    """Open star blooms."""
    leaves(p, "grass_dark", 3, 0.22)
    for x, y, z, r in ((0.12, 0.02, 0.32, 0.13), (-0.1, 0.1, 0.24, 0.1), (-0.04, -0.13, 0.19, 0.09)):
        p.spike((x * 0.3, y * 0.3, 0), (x, y, z), 0.022, "grass_dark", 3)
        star = bmesh.new()
        mid = star.verts.new((x, y, z - 0.015))
        ring = []
        for i in range(10):
            a = 6.2832 * i / 10
            rr = r if i % 2 == 0 else r * 0.45
            ring.append(star.verts.new((x + rr * math.cos(a), y + rr * math.sin(a), z + (0.035 if i % 2 == 0 else 0.0))))
        for i in range(10):
            star.faces.new((mid, ring[i], ring[(i + 1) % 10]))
        p.add(star, "flower_pink")
        p.disc((x, y, z), r * 0.32, "flower_gold", 4, r * 0.3)


def verdant_flower_gold(p):
    """Round button heads on leaning stems."""
    leaves(p, "grass_dark", 4, 0.2)
    for x, y, z, r in ((0.1, 0.07, 0.34, 0.08), (-0.12, 0.05, 0.26, 0.07), (0.02, -0.12, 0.3, 0.075)):
        p.spike((x * 0.3, y * 0.3, 0), (x, y, z), 0.02, "grass_dark", 3)
        p.disc((x, y, z - 0.025), r, "flower_gold", 6, 0.02, (0, 0, -1))
        p.disc((x, y, z - 0.025), r, "flower_gold", 6, 0.07)


def verdant_flower_white(p):
    """Arching stems hung with bells."""
    leaves(p, "grass_dark", 3, 0.24)
    for a, h in ((0.3, 0.36), (2.5, 0.3), (4.4, 0.33)):
        d = V(math.cos(a), math.sin(a), 0)
        top = d * 0.07 + V(0, 0, h)
        end = d * 0.19 + V(0, 0, h - 0.04)
        p.limb([d * 0.02, top, end], [0.018, 0.012, 0.0], "grass_dark", 3)
        for at, r in ((top.lerp(end, 0.4), 0.05), (end, 0.045)):
            p.add(k.bm_tube([at + V(0, 0, 0.005), at + V(0, 0, -0.085)], [0.0, r * 1.1], 4, cap=False), "flower_white")


def verdant_rock_large(p):
    """A low mossy boulder with its fallen pieces; as high as its collider."""
    p.blob((0.05, 0, 0.17), (1.0, 0.86, 0.5), "stone", 0.2, sub=2)
    p.blob((0.9, -0.5, 0.1), (0.4, 0.34, 0.26), "stone", 0.28)
    p.blob((-0.9, 0.45, 0.07), (0.33, 0.3, 0.2), "stone", 0.28)
    p.blob((-0.18, 0.1, 0.55), (0.62, 0.55, 0.13), "grass_dark", 0.2)
    p.blob((0.4, -0.15, 0.5), (0.32, 0.3, 0.1), "grass_mid", 0.2)
    tufts = ((0.75, 0.55), (-0.7, -0.6))
    for x, y in tufts:
        for i in range(3):
            p.spike((x + (i - 1) * 0.07, y, 0), (x + (i - 1) * 0.16, y, 0.28 + 0.06 * (i == 1)), 0.05, "grass_mid")


def verdant_rock_tall(p):
    """A leaning standing stone, mossed at the crown, 2.2 m."""
    p.blob((0, 0, 0.9), (0.74, 0.66, 1.18), "stone", 0.17, sub=2)
    p.blob((0.62, -0.28, 0.5), (0.42, 0.4, 0.66), "stone", 0.22)
    p.blob((-0.58, 0.34, 0.26), (0.46, 0.42, 0.42), "stone", 0.22)
    p.blob((-0.04, 0.02, 1.98), (0.46, 0.42, 0.2), "grass_dark", 0.2)
    p.blob((0.62, -0.28, 1.1), (0.26, 0.26, 0.1), "grass_mid", 0.2)
    p.blob((-0.45, -0.2, 0.08), (0.3, 0.28, 0.14), "grass_dark", 0.2)


def lying_log(p, wood, heart, patch):
    """A fallen trunk along x, 2.2 m, its cut ends showing."""
    pts = [V(-1.1, 0.02, 0.25), V(-0.35, -0.03, 0.23), V(0.45, 0.02, 0.22), V(1.1, 0.0, 0.21)]
    radii = [0.26, 0.23, 0.22, 0.2]
    p.limb(pts, radii, wood, 7)
    p.disc(pts[0], 0.26, heart, 7, 0.02, (-1, 0, 0))
    p.disc(pts[-1], 0.2, heart, 7, 0.02, (1, 0, 0))
    p.disc(pts[0] + V(-0.03, 0, 0), 0.11, wood, 6, 0.0, (-1, 0, 0))
    p.limb([(-0.25, 0, 0.3), (-0.38, 0.16, 0.55)], [0.09, 0.055], wood, 5)
    p.disc((-0.38, 0.16, 0.55), 0.055, heart, 5, 0.01, (-0.3, 0.4, 1))
    p.spike((0.55, -0.1, 0.25), (0.78, -0.48, 0.38), 0.08, wood, 5)
    p.blob((0.2, 0.02, 0.4), (0.34, 0.18, 0.08), patch, 0.25)


def toadstool(p, at, height, radius, stem, cap, seg=6):
    at = Vector(at)
    top = at + V(0, 0, height)
    p.limb([at, top], [radius * 0.3, radius * 0.22], stem, 4)
    p.disc(top, radius, stem, seg, 0.0, (0, 0, -1))
    p.disc(top, radius, cap, seg, radius * 0.75)


def verdant_log(p):
    lying_log(p, "bark", "path_sand", "grass_mid")
    toadstool(p, (0.6, 0.12, 0.38), 0.07, 0.08, "flower_white", "flower_pink", 5)
    toadstool(p, (0.75, 0.15, 0.37), 0.05, 0.055, "flower_white", "flower_pink", 5)


def stump(p, wood, heart, radius, height):
    p.limb([(0, 0, 0), (0, 0, height * 0.55), (0, 0, height)], [radius * 1.18, radius, radius * 0.94], wood, 9)
    p.disc((0, 0, height), radius * 0.94, heart, 9, 0.012)
    p.disc((0, 0, height + 0.016), radius * 0.55, wood, 7, 0.004)
    p.disc((0, 0, height + 0.024), radius * 0.4, heart, 7, 0.006)
    for i in range(5):
        a = 6.2832 * i / 5 + 0.4
        d = V(math.cos(a), math.sin(a), 0)
        p.spike(d * radius * 0.7 + V(0, 0, height * 0.45), d * radius * 2.0, radius * 0.38, wood, 4)


def verdant_stump(p):
    stump(p, "bark", "path_sand", 0.34, 0.42)
    p.spike((0.2, 0.2, 0.4), (0.27, 0.28, 0.62), 0.08, "bark", 4)
    toadstool(p, (0.42, -0.26, 0.0), 0.14, 0.1, "flower_white", "flower_gold", 5)


def verdant_mushrooms(p):
    """The signature piece: a fairy ring."""
    for i, (r, h) in enumerate(((0.13, 0.24), (0.09, 0.15), (0.11, 0.2), (0.14, 0.27), (0.085, 0.13))):
        a = 6.2832 * i / 5 + p.rng(-0.2, 0.2)
        toadstool(p, (0.62 * math.cos(a), 0.62 * math.sin(a), 0), h, r, "flower_white", "flower_pink")


def verdant_stone(p):
    """Small stones in the grass."""
    p.blob((0.07, 0.0, 0.08), (0.24, 0.2, 0.15), "stone", 0.25)
    p.disc((-0.24, 0.13, 0.0), 0.13, "stone", 5, 0.1)
    p.spike((0.2, -0.2, 0), (0.26, -0.24, 0.16), 0.04, "grass_mid")


# ---------------------------------------------------------------- Ashen Highlands


def ashen_tree_dead_oak(p):
    """A gnarled dead oak with a forked crown, 4.4 m."""
    p.trunk([(0, 0, 0), (0.08, 0.02, 0.9), (-0.05, 0, 1.8)], [0.46, 0.3, 0.27], "basalt_dark", roots=5, seg=7,
            root_len=1.8)
    p.limb([(-0.05, 0, 1.7), (0.55, 0.05, 2.55), (0.75, 0.15, 3.4), (1.2, 0.2, 4.0)], [0.22, 0.15, 0.1, 0.0],
           "basalt_dark", 5)
    p.limb([(-0.05, 0, 1.7), (-0.6, -0.1, 2.4), (-1.25, -0.2, 2.8), (-1.55, -0.2, 3.55)], [0.2, 0.14, 0.09, 0.0],
           "basalt_dark", 5)
    p.limb([(-0.05, 0, 1.75), (-0.05, 0.35, 2.9), (-0.45, 0.6, 3.7), (-0.45, 0.65, 4.4)], [0.16, 0.12, 0.07, 0.0],
           "basalt_dark", 5)
    p.branch((0.68, 0.12, 3.1), (1.2, -0.3, 3.35), (1.5, -0.55, 3.9), 0.08, "ash_dark")
    p.branch((-1.0, -0.17, 2.65), (-1.1, -0.65, 2.95), (-1.0, -0.9, 3.4), 0.07, "ash_dark")
    p.branch((0.35, 0.03, 2.25), (0.55, -0.5, 2.55), (0.45, -0.75, 3.1), 0.07, "ash_dark")
    p.spike((0.2, -0.25, 0.55), (0.24, -0.3, 1.35), 0.06, "cinder_light")


def ashen_tree_dead_thin(p):
    """A tall bare spar with short broken limbs, 5 m."""
    p.trunk([(0, 0, 0), (-0.1, 0, 1.3), (0.08, 0.04, 2.8), (-0.04, 0, 4.0), (0.05, 0, 5.0)],
            [0.34, 0.2, 0.14, 0.09, 0.0], "basalt_mid", roots=4, seg=6)
    for z, a, length, rise in ((1.6, 0.3, 0.85, 0.45), (2.3, 3.4, 1.0, 0.55), (2.95, 1.7, 0.75, 0.5),
                               (3.5, 5.0, 0.7, 0.55), (4.1, 2.6, 0.45, 0.4)):
        d = V(math.cos(a), math.sin(a), 0)
        root = V(0, 0, z)
        p.branch(root, root + d * length * 0.65 + V(0, 0, rise * 0.4), root + d * length + V(0, 0, rise), 0.09,
                 "basalt_mid")
        p.spike(root + d * length * 0.55 + V(0, 0, rise * 0.35),
                root + d * length * 0.6 + V(0, 0, rise * 1.25), 0.035, "ash_dark")


def ashen_tree_dead_round(p):
    """A snapped, leaning bole: splintered top, one long arm, a hollow burnt dark, 3.8 m."""
    p.trunk([(0, 0, 0), (0.1, 0, 1.0), (0.34, 0, 2.2), (0.52, 0, 2.9)], [0.46, 0.34, 0.3, 0.27], "ash_dark", roots=5,
            seg=8, root_len=1.8)
    for dx, dy, h, r in ((0.16, 0.0, 0.9, 0.14), (-0.12, 0.13, 0.55, 0.12), (-0.05, -0.17, 0.4, 0.11),
                         (-0.18, -0.02, 0.28, 0.09)):
        p.spike((0.52 + dx * 0.8, dy * 0.8, 2.82), (0.58 + dx * 1.2, dy * 1.2, 2.9 + h), r, "ash_dark", 4)
    p.disc((0.52, 0, 2.9), 0.25, "cinder_dark", 8, -0.08)
    p.limb([(0.2, 0, 1.55), (-0.65, 0.05, 2.15), (-1.3, 0.1, 2.25), (-1.75, 0.1, 2.9)], [0.19, 0.13, 0.09, 0.0],
           "ash_dark", 5)
    p.branch((-1.05, 0.08, 2.2), (-1.25, 0.1, 1.85), (-1.5, 0.12, 1.7), 0.07, "ash_dark")
    p.disc((0.13, -0.37, 0.9), 0.19, "cinder_dark", 6, 0.015, (0, -1, 0.1))


def ashen_stump(p):
    """A splintered stump."""
    p.limb([(0, 0, 0), (0, 0, 0.18), (0, 0, 0.3)], [0.46, 0.36, 0.34], "basalt_dark", 8)
    p.disc((0, 0, 0.3), 0.34, "cinder_dark", 8, -0.06)
    for i, h in enumerate((0.34, 0.14, 0.24, 0.1, 0.3, 0.16)):
        a = 6.2832 * i / 6 + p.rng(-0.2, 0.2)
        d = V(math.cos(a), math.sin(a), 0)
        p.spike(d * 0.26 + V(0, 0, 0.26), d * 0.31 + V(0, 0, 0.3 + h), 0.12, "basalt_dark", 4)
    for i in range(4):
        a = 6.2832 * i / 4 + 0.6
        d = V(math.cos(a), math.sin(a), 0)
        p.spike(d * 0.28 + V(0, 0, 0.16), d * 0.74, 0.13, "basalt_dark", 4)


def ashen_stump_round(p):
    """A burnt cut stump with cooling embers in its rings."""
    stump(p, "cinder_dark", "ash_dark", 0.34, 0.4)
    p.disc((0, 0, 0.432), 0.09, "cinder_light", 6, 0.008)
    p.spike((0.3, -0.12, 0.08), (0.34, -0.14, 0.38), 0.045, "cinder_light")


def ashen_log(p):
    lying_log(p, "basalt_dark", "cinder_dark", "ash_mid")
    for x, y in ((-0.6, -0.14), (0.45, 0.08), (0.75, -0.1)):
        p.blob((x, y, 0.4 if y > 0 else 0.36), (0.11, 0.06, 0.04), "cinder_light", 0.2)


def ashen_rock_tall(p):
    """A cluster of basalt columns, 2.4 m."""
    for x, y, h, r, token in ((0.0, 0.0, 2.34, 0.42, "basalt_mid"), (0.62, 0.1, 1.7, 0.34, "basalt_dark"),
                              (-0.56, 0.24, 1.45, 0.36, "basalt_dark"), (0.14, -0.62, 1.05, 0.32, "basalt_mid"),
                              (-0.36, -0.5, 0.66, 0.3, "basalt_mid"), (0.34, 0.6, 0.82, 0.3, "basalt_mid"),
                              (-0.84, -0.18, 0.36, 0.24, "basalt_dark")):
        p.prism((x, y, 0), (x * 1.04, y * 1.04, h), r, token, 6, 0.9, 0.08, "basalt_light")


def ashen_rock_large(p):
    """Low broken slabs; as high as its collider."""
    for x, y, h, r, lean in ((0.0, 0.0, 0.66, 0.68, 0.05), (0.82, -0.3, 0.36, 0.46, 0.1), (-0.78, 0.32, 0.46, 0.48, -0.1),
                             (-0.4, -0.66, 0.24, 0.34, -0.05), (0.42, 0.7, 0.3, 0.38, 0.05)):
        p.prism((x, y, 0), (x + lean, y, h), r, "basalt_dark", 7, 0.8, 0.04, "basalt_mid")
    p.limb([(-0.35, -0.3, 0.665), (0.0, 0.02, 0.685), (0.12, 0.38, 0.665)], [0.012, 0.045, 0.012], "cinder_light", 3)


def ashen_rock_spire(p):
    """Twisted needles of old rock, 2.8 m."""
    for x, y, h, r, bend in ((0.0, 0.0, 2.8, 0.62, 0.22), (0.7, -0.3, 1.9, 0.4, 0.4), (-0.66, 0.4, 1.55, 0.42, -0.3),
                             (-0.3, -0.7, 0.9, 0.34, -0.15)):
        p.add(k.bm_tube([V(x, y, 0), V(x + bend * 0.2, y, h * 0.38), V(x - bend * 0.15, y + 0.06, h * 0.7),
                         V(x + bend * 0.35, y, h)], [r, r * 0.66, r * 0.42, 0.0], 5, cap=False, twist=0.5),
              "basalt_light" if h > 1.6 else "basalt_mid")
    p.blob((0.55, 0.6, 0.14), (0.34, 0.3, 0.24), "basalt_mid", 0.28)
    p.blob((-0.8, -0.25, 0.1), (0.28, 0.26, 0.18), "basalt_mid", 0.28)


def ashen_stone(p):
    """A small cinder stone."""
    p.blob((0.02, 0.0, 0.1), (0.3, 0.24, 0.2), "ash_dark", 0.3)


def ashen_dry_grass(p):
    """Bleached grass."""
    tuft(p, ("ash_light", "path_sand", "ash_mid"), 8, 0.32, 0.34, 0.035)


def ashen_thorn(p):
    """A dead thorn bush, under 1 m."""
    for i in range(6):
        a = 6.2832 * i / 6 + p.rng(-0.3, 0.3)
        d = V(math.cos(a), math.sin(a), 0)
        side = V(-d.y, d.x, 0)
        h = p.rng(0.45, 0.85)
        elbow = d * p.rng(0.22, 0.34) + V(0, 0, h * 0.72)
        end = d * p.rng(0.5, 0.66) + side * p.rng(-0.18, 0.18) + V(0, 0, h)
        p.limb([d * 0.03, elbow, end], [0.045, 0.024, 0.0], "basalt_dark", 3)
        p.spike(elbow, elbow + side * (0.2 if i % 2 else -0.2) + V(0, 0, 0.14), 0.02, "ash_dark")


def ashen_obsidian(p):
    """The signature piece: glassy black shards over an ember crack."""
    p.disc((0, 0, 0.015), 0.62, "cinder_dark", 8, 0.04)
    p.limb([(-0.55, -0.12, 0.05), (-0.1, 0.06, 0.075), (0.22, -0.04, 0.07), (0.56, 0.14, 0.04)],
           [0.01, 0.055, 0.045, 0.01], "cinder_light", 3)
    for x, y, h, r, lx, ly in ((0.05, 0.2, 0.95, 0.16, 0.12, 0.18), (0.3, 0.12, 0.55, 0.12, 0.3, 0.05),
                               (-0.24, 0.18, 0.62, 0.13, -0.26, 0.12), (-0.12, -0.28, 0.36, 0.1, -0.1, -0.18),
                               (0.26, -0.3, 0.26, 0.09, 0.14, -0.14)):
        p.add(k.bm_crystal((x, y, 0.0), (x + lx, y + ly, h), r, 5, 0.66), "ink" if h > 0.5 else "basalt_dark")


PROPS = {
    f.__name__: f
    for f in (
        verdant_tree_round, verdant_tree_oak, verdant_tree_tall, verdant_tree_pine, verdant_bush, verdant_grass,
        verdant_flower_pink, verdant_flower_gold, verdant_flower_white, verdant_rock_large, verdant_rock_tall,
        verdant_log, verdant_stump, verdant_mushrooms, verdant_stone,
        ashen_tree_dead_oak, ashen_tree_dead_thin, ashen_tree_dead_round, ashen_stump, ashen_stump_round, ashen_log,
        ashen_rock_tall, ashen_rock_large, ashen_rock_spire, ashen_stone, ashen_dry_grass, ashen_thorn, ashen_obsidian,
    )
}


def export(obj, path):
    c.select_only(obj)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_texcoords=False,
        export_normals=False, export_materials="EXPORT", export_yup=True, export_animations=False,
        export_meshopt_compression_enable=True,
    )


def build(name):
    c.reset()
    for block in (bpy.data.meshes, bpy.data.materials):
        for item in [x for x in block if x.users == 0]:
            block.remove(item)
    p = Prop(sum(ord(ch) * (i + 1) for i, ch in enumerate(name)))
    PROPS[name](p)
    return p.build(name)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "..", "..", "..", "public", "assets", "models", "props"))
    ap.add_argument("--only", default="")
    ap.add_argument("--sheet", default="")
    a = ap.parse_args(argv)
    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    over = []
    for name in PROPS:
        if a.only and name not in a.only.split(","):
            continue
        obj = build(name)
        path = os.path.join(out, name + ".glb")
        export(obj, path)
        tris = c.tri_count(obj)
        size = os.path.getsize(path)
        lo = [min(v.co[i] for v in obj.data.vertices) for i in range(3)]
        hi = [max(v.co[i] for v in obj.data.vertices) for i in range(3)]
        print("PROP %s tris %d bytes %d size %.2f x %.2f x %.2f" % (name, tris, size, *[hi[i] - lo[i] for i in range(3)]))
        if tris > TRIS_MAX or size >= BYTES_MAX:
            over.append(name)
    if a.sheet:
        sheet(out, os.path.abspath(a.sheet))
    assert not over, "over budget: %s" % over


def sheet(out, path):
    """A contact sheet: each map's props in rows beside a 1.9 m post for scale."""
    c.reset()
    rows = [[n for n in PROPS if n.startswith("verdant")], [n for n in PROPS if n.startswith("ashen")]]
    y = 0.0
    big = ("tree", "spire", "rock_tall")
    lines = []
    for names in rows:
        lines.append([n for n in names if any(b in n for b in big)])
        lines.append([n for n in names if not any(b in n for b in big)])
    for i, names in enumerate(lines):
        small = i % 2 == 1
        step = 2.6 if small else 4.6
        x = -step * (len(names) - 1) / 2
        for name in names:
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=os.path.join(out, name + ".glb"))
            for o in set(bpy.data.objects) - before:
                if o.parent is None:
                    o.location = (x, y, 0)
            x += step
        y -= 8.0 if small else 4.5
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    shade = scene.display.shading
    shade.color_type = "MATERIAL"
    shade.light = "STUDIO"
    scene.view_settings.view_transform = "Standard"
    shade.background_type = "VIEWPORT"
    shade.background_color = (0.42, 0.5, 0.56)
    scene.render.resolution_x, scene.render.resolution_y = 2200, 1800
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 27
    target = Vector((0, y / 2 + 4.0, 1.2))
    cam.location = target + Vector((0, -40, 24))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
