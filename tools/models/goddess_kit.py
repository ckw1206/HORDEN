"""Shared geometry, rig and export of the goddess model (`goddess.py`).

The skeleton, the clips and the head come from base/goddess_rig.glb, a class model built from the CC0
Quaternius packs (public/assets/models/characters/SOURCES.md); its joints are moved to the body before
the clips are baked.
"""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

import common as c

HERE = os.path.dirname(os.path.abspath(__file__))
V = Vector
BUST = 0.056

# ------------------------------------------------------------------ materials
MATS = {}
ALIAS = {}  # a shared shape's colour slot -> this hero's slot
PARTS = []
STATE = {"bind": "spine", "line": False, "piece": "body"}  # `line` parts take no outline


def bind(rule):
    STATE["bind"] = rule


def piece(name):
    """the file new parts go into: "body" or an equipment slot (R-23.1)"""
    STATE["piece"] = name


def make_materials(palette):
    MATS.clear()
    for old in list(bpy.data.materials):  # the rig file's materials would take the slot names
        bpy.data.materials.remove(old)
    for name, (hx, emission) in palette.items():
        MATS[name] = c.slot(name, hx, emission)


def add(mat, verts, faces, smooth=True):
    me = bpy.data.meshes.new("p")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MATS[ALIAS.get(mat, mat)])
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth:
        me.set_sharp_from_angle(angle=math.radians(38))
    ob = bpy.data.objects.new("p", me)
    bpy.context.collection.objects.link(ob)
    ob["bind"] = STATE["bind"]
    ob["piece"] = STATE["piece"]
    line = STATE["line"] or mat in ("gem", "void")
    me.attributes.new(c.NO_OUTLINE, "FLOAT", "POINT").data.foreach_set("value", [float(line)] * len(me.vertices))
    PARTS.append(ob)
    return ob


# ------------------------------------------------------------------ helpers
def P(px, py):
    """front-view pixel -> (x, z) metres"""
    return ((px - 507) / 657.0, (1190 - py) / 657.0)


def B(px, py):
    """back-view pixel -> (x, z) metres"""
    return (-(px - 466) / 642.0, (1190 - py) / 642.0)


def interp(table, z):
    if z <= table[0][0]:
        return table[0][1:]
    for a, b in zip(table, table[1:]):
        if z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return tuple(x + (y - x) * t for x, y in zip(a[1:], b[1:]))
    return table[-1][1:]


def catmull(pts, n):
    pts = [V(p) for p in pts]
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1:i + 3]
        for k in range(n):
            t = k / n
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append(pts[-1])
    return out


def rings(mat, rr, closed_ring=True, cap=True, smooth=True):
    n = len(rr[0])
    verts = [v for r in rr for v in r]
    faces = []
    for i in range(len(rr) - 1):
        for j in range(n if closed_ring else n - 1):
            k = (j + 1) % n
            faces.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    if cap and closed_ring:
        faces.append(tuple(range(n))[::-1])
        faces.append(tuple(range((len(rr) - 1) * n, len(rr) * n)))
    return add(mat, verts, faces, smooth)


def tube(mat, path, radii, sides=4, closed=False, squash=1.0):
    path = [V(p) for p in path]
    n = len(path)
    if not hasattr(radii, "__len__"):
        radii = [radii] * n
    elif len(radii) != n:
        radii = [interp([(i / (len(radii) - 1), r) for i, r in enumerate(radii)], k / (n - 1))[0] for k in range(n)]
    rr = []
    prev = None
    for i, p in enumerate(path):
        a = path[(i - 1) % n] if (closed or i > 0) else p
        b = path[(i + 1) % n] if (closed or i < n - 1) else p
        t = (b - a).normalized()
        if t.length < 1e-6:
            t = V((0, 0, 1))
        if prev is None:
            prev = t.orthogonal().normalized()
        u = (prev - t * prev.dot(t))
        u = u.normalized() if u.length > 1e-6 else t.orthogonal().normalized()
        prev = u
        w = t.cross(u)
        rr.append([p + (u * math.cos(q) + w * math.sin(q) * squash) * radii[i]
                   for q in (2 * math.pi * j / sides for j in range(sides))])
    if closed:
        rr.append(rr[0])
    was = STATE["line"]
    STATE["line"] = was or max(radii) < 0.0075
    ob = rings(mat, rr, cap=not closed)
    STATE["line"] = was
    return ob


def ellipsoid(mat, c, r, seg=14, ring=8, smooth=True):
    c = V(c)
    rr = []
    for i in range(ring + 1):
        a = -math.pi / 2 + math.pi * i / ring
        ca = max(math.cos(a), 0.02)
        rr.append([c + V((r[0] * ca * math.cos(2 * math.pi * j / seg), r[1] * ca * math.sin(2 * math.pi * j / seg),
                          r[2] * math.sin(a))) for j in range(seg)])
    return rings(mat, rr, smooth=smooth)


def diamond(c, w, h, d=0.012, face=(0, -1, 0), bezel=True, up=(0, 0, 1)):
    """faceted gem with a gold bezel; `face` is the outward normal"""
    c, f = V(c), V(face).normalized()
    up = V(up)
    up = (up - f * up.dot(f)).normalized()
    rt = up.cross(f).normalized()
    pts = [c + up * h / 2, c + rt * w / 2, c - up * h / 2, c - rt * w / 2]
    mid = [c.lerp(p, 0.5) + f * d * 0.8 for p in pts]
    verts = pts + mid + [c + f * d, c - f * d * 0.4]
    faces = []
    for i in range(4):
        j = (i + 1) % 4
        faces += [(i, j, 4 + j, 4 + i), (4 + i, 4 + j, 8), (j, i, 9)]
    add("gem", verts, faces, smooth=False)
    if bezel:
        rim = [c + (p - c) * 1.16 + f * d * 0.15 for p in pts]
        loop = []
        for i in range(4):
            loop += [rim[i].lerp(rim[(i + 1) % 4], k / 4) for k in range(4)]
        tube("gold", loop, max(0.0035, w * 0.09), sides=3, closed=True)


def inside(pt, poly):
    x, y = pt
    r = False
    for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            r = not r
    return r


def seg_dist(p, a, b):
    ab = b - a
    t = max(0, min(1, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
    return (p - a - ab * t).length


def panel(mat, poly, yfun, off=0.008, thick=0.007, trim=0.0045, side=-1, step=0.03, trim_mat="gold"):
    """flat (x,z) outline draped on a depth function; side -1 front, +1 back"""
    bnd = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        a2, b2 = V(a), V(b)
        n = max(1, int((b2 - a2).length / min(step, 0.028)))
        bnd += [a2.lerp(b2, k / n) for k in range(n)]
    pts = list(bnd)
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    z = min(zs) + step / 2
    row = 0
    while z < max(zs):
        x = min(xs) + step / 2 + (row % 2) * step / 2
        while x < max(xs):
            q = V((x, z))
            if inside((x, z), poly) and min(seg_dist(q, a, b) for a, b in zip(bnd, bnd[1:] + bnd[:1])) > step * 0.45:
                pts.append(q)
            x += step
        z += step * 0.87
        row += 1
    n = len(bnd)
    res = delaunay_2d_cdt(pts, [(i, (i + 1) % n) for i in range(n)], [list(range(n))], 1, 1e-6)
    v2, tris = res[0], res[2]
    m = len(v2)
    front = [V((p.x, yfun(p.x, p.y) + side * off, p.y)) for p in v2]
    back = [V((p.x, p.y - side * thick, p.z)) for p in front]
    faces = [tuple(t) for t in tris] + [tuple(i + m for i in t)[::-1] for t in tris]
    edges = {}
    for t in tris:
        for i in range(len(t)):
            a, b = t[i], t[(i + 1) % len(t)]
            edges[(a, b)] = True
    faces += [(a, b, b + m, a + m) for (a, b) in edges if (b, a) not in edges]
    add(mat, front + back, faces)
    if trim:
        line = [V((p.x, yfun(p.x, p.y) + side * (off + 0.0015), p.y)) for p in bnd]
        tube(trim_mat, line, trim, sides=3, closed=True)


def PP(mat, pix, yfun, **kw):
    f = B if kw.get("side", -1) == 1 else P
    panel(mat, [f(*p) for p in pix], yfun, **kw)


def mir(pix, c=507):
    return [(2 * c - x, y) for x, y in pix]


def scroll(mat, pix, yfun, off=0.02, r=0.0028, side=-1):
    """raised filigree line, pixel control points"""
    f = B if side == 1 else P
    path = catmull([(*f(*p), 0) for p in pix], 5)
    tube(mat, [V((p.x, yfun(p.x, p.y) + side * off, p.y)) for p in path], [r * 0.4, r, r, r * 0.3], sides=3)


# ------------------------------------------------------------------ body surfaces
TORSO = [(0.86, 0.085, 0.060, 0.070), (0.95, 0.128, 0.082, 0.100), (1.04, 0.130, 0.082, 0.098),
         (1.12, 0.105, 0.072, 0.080), (1.21, 0.076, 0.058, 0.060), (1.29, 0.092, 0.068, 0.068),
         (1.37, 0.112, 0.074, 0.078), (1.44, 0.135, 0.076, 0.080), (1.49, 0.150, 0.060, 0.070),
         (1.52, 0.075, 0.046, 0.052), (1.56, 0.040, 0.038, 0.040), (1.62, 0.040, 0.040, 0.040)]


def bust(x, z):
    return BUST * math.exp(-(((abs(x) - 0.064) / 0.050) ** 4 + ((z - 1.405) / (0.052 if z > 1.405 else 0.042)) ** 2))


def torso_front(x, z):
    rx, f, _ = interp(TORSO, z)
    return -f * math.sqrt(max(1 - (x / rx) ** 2, 0.10)) - bust(x, z)


def torso_back(x, z):
    rx, _, b = interp(TORSO, z)
    return b * math.sqrt(max(1 - (x / rx) ** 2, 0.10))


LEG = [(0.07, 0.047, 0.027), (0.20, 0.049, 0.028), (0.35, 0.055, 0.042), (0.44, 0.059, 0.040),
       (0.52, 0.061, 0.038), (0.68, 0.069, 0.053), (0.85, 0.074, 0.070), (0.97, 0.070, 0.075)]


def leg_front(s):
    def f(x, z):
        cx, r = interp(LEG, z)
        return -r * math.sqrt(max(1 - ((x - s * cx) / r) ** 2, 0.12))
    return f


def cloth_front(x, z):
    hang = -0.090 - max(0.0, 1.05 - z) * 0.045 + abs(x) * 0.08
    return min(torso_front(x, z) - 0.012, hang) if z > 0.95 else hang


def cloth_back(x, z):
    t = min(1.0, max(0.0, (1.085 - z) / 0.84))
    k = t ** 0.85
    rx = 0.112 + 0.203 * k
    ry = 0.088 + (0.29 * 1.37 - 0.088) * k
    hang = ry * math.sqrt(max(1 - (x / rx) ** 2, 0.3)) + 0.045 * t * t + 0.030
    return max(torso_back(x, z) + 0.012, hang) if z > 0.95 else hang


def build_torso():
    bind("spine")
    n = 28
    rr = []
    z = 0.86
    while z <= 1.59:
        rx, f, b = interp(TORSO, z)
        ring = []
        for j in range(n):
            q = 2 * math.pi * j / n
            x, s = rx * math.cos(q), math.sin(q)
            y = (f * s - bust(x, z) * min(1, -s * 2.5)) if s < 0 else b * s
            ring.append(V((x, y, z)))
        rr.append(ring)
        z += 0.022
    rings("suit", rr)


def build_legs():
    bind("leg")
    for s in (-1, 1):
        rr = []
        for i in range(31):
            z = 0.07 + 0.90 * i / 30
            cx, r = interp(LEG, z)
            rr.append([V((s * cx + r * math.cos(q), r * math.sin(q), z))
                       for q in (2 * math.pi * j / 14 for j in range(14))])
        rings("suit", rr)


# ------------------------------------------------------------------ skirt and tabards
def skirt_point(a, t, z_top, z_bot, r0, r1, wave=0.0):
    """a = angle from front (-Y) toward +X; t 0 top .. 1 hem"""
    z = z_top + (z_bot - z_top) * t
    k = t ** 0.85
    rx = r0[0] + (r1[0] - r0[0]) * k
    back = (1 - math.cos(a)) / 2  # 0 front .. 1 back
    ry = r0[1] + (r1[1] * (0.42 + 0.95 * back) - r0[1]) * k
    w = 1 + wave * math.sin(a * 9) * t
    return V((rx * math.sin(a) * w, -ry * math.cos(a) * w + 0.008 + 0.045 * t * t, z))


def solid(mat, outer, inner):
    """a sheet with thickness from two matching grids: closed, so the cleanup orients it outward
    and the game, which draws front faces only, shows both of its sides"""
    return rings(mat, [a + b[::-1] for a, b in zip(outer, inner)])


def sheet(mat, a0, a1, top, bot, r0, r1, na=12, nt=18, wave=0.0, trim=0.006, inset=None, off=0.0):
    """curved skirt segment between two angles (degrees); `bot(u)` gives the hem height"""
    grid = []
    for i in range(na + 1):
        u = i / na
        a = math.radians(a0 + (a1 - a0) * u)
        col = []
        for j in range(nt + 1):
            t = j / nt
            p = skirt_point(a, t, top, bot(u), r0, r1, wave)
            col.append(p + V((math.sin(a) * off, -math.cos(a) * off, 0)))
        grid.append(col)
    inner = [[p - V((p.x, p.y, 0)).normalized() * 0.004 for p in col] for col in grid]
    solid(mat, grid, inner)
    edges = [grid[0], grid[-1], [c[-1] for c in grid]]
    for e in edges:
        tube("gold", e, trim, sides=3)
    if inset:
        inner = []
        for col in grid[2:-2]:
            inner.append(col[int(nt * 0.88)])
        tube(inset, inner, trim * 0.55, sides=3)
    return grid


def zig(base, amp, n):
    def f(u):
        tri = abs((u * n) % 1 - 0.5) * 2
        return base + amp * tri
    return f


# ------------------------------------------------------------------ shoulders
def blade(s, root, tip, width, y0, y1, bend=0.0, inlay=True):
    """one wing blade; root/tip are image-left front pixels, mirrored by s"""
    rx, rz = P(*root)
    tx, tz = P(*tip)
    a, b = V((-s * rx, y0, rz)), V((-s * tx, y1, tz))
    d = b - a
    nrm = V((-d.z, 0, d.x)).normalized()
    if nrm.z < 0:
        nrm = -nrm
    mid = a.lerp(b, 0.45) - nrm * bend * d.length
    spine = catmull([a, mid, b], 6)
    n = len(spine)
    rr = []
    core = []
    for i, p in enumerate(spine):
        u = i / (n - 1)
        w = width * (0.55 + 0.9 * math.sin(math.pi * min(u * 1.25, 1) * 0.5)) * (1 - u ** 2.2) + 0.0015
        th = 0.012 * (1 - u) + 0.002
        rr.append([p + nrm * w * 0.6, p + V((0, -th, 0)), p - nrm * w * 0.55, p + V((0, th, 0))])
        core.append((p + V((0, -th - 0.002, 0)) - nrm * w * 0.08, w))
    rings("gold", rr, smooth=False)
    tube("gold", [r[0] for r in rr], 0.003, sides=4)
    if inlay:
        seg = core[int(n * 0.12):int(n * 0.72)]
        for sgn in (1, -1):
            v = [c + nrm * w * 0.22 for c, w in seg] + [c - nrm * w * 0.20 for c, w in seg[::-1]]
            if sgn < 0:
                v = [V((p.x, p.y + 2 * (0.012 + 0.002), p.z)) for p in v]
            k = len(seg)
            add("blue", v, [(i, i + 1, 2 * k - 2 - i, 2 * k - 1 - i) for i in range(k - 1)])
        tube("gem", [c + V((0, -0.002, 0)) for c, _ in seg], [0.001, 0.0045, 0.001], sides=4)


def dome(mat, c, r, tilt, s, a_max=100, trim=True):
    """shoulder cap: part of an ellipsoid, opening downward/inward"""
    c = V(c)
    rot = Matrix.Rotation(math.radians(tilt * s), 3, "Y")
    rr = []
    for i in range(7):
        t = math.radians(4 + (a_max - 4) * i / 6)
        rr.append([c + rot @ V((r[0] * math.sin(t) * math.cos(q), r[1] * math.sin(t) * math.sin(q),
                                r[2] * math.cos(t))) for q in (2 * math.pi * j / 18 for j in range(18))])
    rr = [[c + (p - c) * 1.14 for p in ring] for ring in rr]
    rings(mat, rr, cap=False)
    add(mat, rr[0], [tuple(range(18))])
    if trim:
        tube("gold", rr[-1], 0.0065, sides=3, closed=True)
        tube("blue" if mat == "gold" else "gold", rr[4], 0.004, sides=3, closed=True)


# ------------------------------------------------------------------ arms and hands
ARM = [(0.135, 0.048, 1.445), (0.22, 0.045, 1.430), (0.30, 0.036, 1.422), (0.36, 0.031, 1.418),
       (0.43, 0.031, 1.414), (0.52, 0.024, 1.410), (0.585, 0.017, 1.410)]


def arm_at(x):
    r, z = interp(ARM, x)
    return r, z


def band(s, x0, x1, grow, mat, flare=0.0, sides=12):
    rr = []
    for i in range(3):
        u = i / 2
        x = x0 + (x1 - x0) * u
        r, z = arm_at(x)
        r += grow + flare * u
        rr.append([V((s * x, r * math.cos(q), z + r * math.sin(q))) for q in (2 * math.pi * j / sides for j in range(sides))])
    rings(mat, rr, cap=False)
    tube("gold", rr[0], 0.004, sides=3, closed=True)
    tube("gold", rr[-1], 0.004, sides=3, closed=True)


def build_hand(s, mat="suit", grow=1.0, rings_on=True):
    """palm faces front, fingers out along x, thumb up and forward"""
    before = len(PARTS)
    w = V((s * 0.585, 0.0, 1.410))

    def pt(x, y, z):
        return w + V((s * x, y, z))
    tube(mat, [pt(-0.02, 0, 0), pt(0.02, 0, 0.002), pt(0.055, 0, 0.004)], [0.018 * grow, 0.022 * grow, 0.024 * grow], 12, squash=0.6)
    for zz, length, spread in ((0.022, 0.078, 0.020), (0.007, 0.090, 0.004), (-0.008, 0.083, -0.012),
                               (-0.022, 0.064, -0.028)):
        base = pt(0.058, 0, zz)
        mid = base + V((s * length * 0.55, -0.004, spread * 0.7))
        tip = base + V((s * length, -0.018, spread * 1.3))
        tube(mat, catmull([pt(0.02, 0, zz * 0.5), base, mid, tip], 6), [0.011 * grow, 0.0085 * grow, 0.0075 * grow, 0.0048 * grow], 8)
        if rings_on:
            tube("gold", [mid.lerp(base, 0.25), mid.lerp(base, 0.05)], 0.0092, 8)
    tube(mat, catmull([pt(0.005, 0, 0.008), pt(0.030, -0.012, 0.030), pt(0.052, -0.024, 0.048),
                          pt(0.072, -0.030, 0.056)], 6), [0.014 * grow, 0.011 * grow, 0.0085 * grow, 0.005 * grow], 8)
    # fuse palm and fingers into one surface
    objs = [o for o in PARTS[before:] if o.data.materials[0] == MATS[mat]]
    PARTS[:] = PARTS[:before] + [o for o in PARTS[before:] if o not in objs]
    ob = c.join(objs, "hand")
    mod = ob.modifiers.new("r", "REMESH")
    mod.mode, mod.voxel_size, mod.use_smooth_shade = "VOXEL", 0.0042, True
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me
    me.materials.clear()
    me.materials.append(MATS[mat])
    ob["bind"] = "hand"
    dec = ob.modifiers.new("d", "DECIMATE")
    dec.ratio = min(1.0, 1100 / max(1, 2 * len(ob.data.polygons)))
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = me
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    flags = ob.data.attributes.get(c.NO_OUTLINE) or ob.data.attributes.new(c.NO_OUTLINE, "FLOAT", "POINT")
    flags.data.foreach_set("value", [1.0] * len(ob.data.vertices))
    ob["bind"] = "hand"
    ob["piece"] = STATE["piece"]
    PARTS.append(ob)


# ------------------------------------------------------------------ legs armour and boots
def greave(s, z0, z1, grow, mat, trim=True):
    rr = []
    steps = max(2, int((z1 - z0) / 0.045))
    for i in range(steps + 1):
        z = z0 + (z1 - z0) * i / steps
        cx, r = interp(LEG, z)
        r += grow
        rr.append([V((s * cx + r * math.cos(q), r * math.sin(q), z)) for q in (2 * math.pi * j / 14 for j in range(14))])
    rings(mat, rr, cap=False)
    if trim:
        tube("gold", rr[0], 0.005, sides=3, closed=True)
        tube("gold", rr[-1], 0.005, sides=3, closed=True)


# ------------------------------------------------------------------ streamers
def ribbon(path, widths, tip=True, face=0.0):
    path = catmull(path, 7)
    n = len(path)
    L, R = [], []
    for i, p in enumerate(path):
        u = i / (n - 1)
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        side = t.cross(V((face, 1, 0.0)).normalized()).normalized()
        side = Matrix.Rotation(0.55 * math.sin(u * 7.0), 3, t) @ side
        w = interp([(k / (len(widths) - 1), v) for k, v in enumerate(widths)], u)[0]
        L.append(p + side * w / 2)
        R.append(p - side * w / 2)
    mids = [a.lerp(b, 0.5) for a, b in zip(L, R)]
    rings("sheer", [[a, a.lerp(m, 0.5) + V((0, 0.008, 0)), m + V((0, 0.012, 0)), b.lerp(m, 0.5) + V((0, 0.006, 0)), b]
                    for a, m, b in zip(L, mids, R)], closed_ring=False, cap=False)
    k = int(n * 0.6)
    rings("white", [[a, a.lerp(b, 0.22)] for a, b in zip(L, R)], closed_ring=False, cap=False)
    for e in (L, R):
        tube("gold", e[:k + 1], [0.0015, 0.0025], 4)
        tube("gold", e[k:], [0.0025, 0.006, 0.0045], 4)
    for j in range(int(n * 0.66), n - 4, 3):
        tube("gold", [L[j].lerp(R[j], 0.2), L[j + 2].lerp(R[j + 2], 0.5), L[j + 3].lerp(R[j + 3], 0.8)],
             0.0028, 4)
    if tip:
        d = (path[-1] - path[-3]).normalized()
        e = path[-1]
        for q in (-0.5, 0.0, 0.55):
            dd = Matrix.Rotation(q, 3, "Y") @ d
            tube("gold", [L[-2].lerp(R[-2], 0.5 + q * 0.8), e + dd * 0.035, e + dd * 0.085 + V((0, 0, q * 0.03))],
                 [0.009, 0.006, 0.0005], 4, squash=0.4)


# ------------------------------------------------------------------ rig
ELBOW, WRIST = 0.370, 0.585
FINGERS = (("index", 0.022, 0.078, 0.020), ("middle", 0.007, 0.090, 0.004), ("ring", -0.008, 0.083, -0.012),
           ("pinky", -0.022, 0.064, -0.028))


def finger_joints():
    """left-hand joint positions (x from the centre line), matching build_hand"""
    out = {}
    w = V((WRIST, 0.0, 1.410))
    for name, zz, length, spread in FINGERS:
        base = w + V((0.058, 0, zz))
        mid = base + V((length * 0.55, -0.004, spread * 0.7))
        tip = base + V((length, -0.018, spread * 1.3))
        out[name] = [base, mid, mid.lerp(tip, 0.55), tip]
    out["thumb"] = [w + V(p) for p in ((0.005, 0, 0.008), (0.030, -0.012, 0.030), (0.052, -0.024, 0.048),
                                       (0.072, -0.030, 0.056))]
    return out


def fit_rig(arm):
    """move the joints onto this body; bones keep their length direction, so the clips still apply"""
    joints = finger_joints()
    left = {
        "leg_l": (0.072, 0.010, 0.944), "calf_l": (0.061, 0.000, 0.520), "foot_l": (0.048, 0.022, 0.080),
        "ball_l": (0.048, -0.085, 0.016), "lowerarm_l": (ELBOW, 0.004, 1.416), "hand_l": (WRIST, 0.0, 1.410),
    }
    for name, pts in joints.items():
        for k in range(3):
            left["%s_0%d_l" % (name, k + 1)] = tuple(pts[k])
    c.select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    inv = arm.matrix_world.inverted()
    for name, pos in left.items():
        for side, sx in (("_l", 1), ("_r", -1)):
            bone = arm.data.edit_bones[name[:-2] + side]
            target = inv @ V((sx * pos[0], pos[1], pos[2]))
            delta = target - bone.head
            bone.head, bone.tail = bone.head + delta, bone.tail + delta
    bpy.ops.object.mode_set(mode="OBJECT")


def ramp(x, lo, hi):
    t = min(1.0, max(0.0, (x - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def chain(value, stops):
    """blend along (position, bone) stops"""
    if value <= stops[0][0]:
        return {stops[0][1]: 1.0}
    for (a, na), (b, nb) in zip(stops, stops[1:]):
        if value <= b:
            t = ramp(value, a, b)
            return {na: 1 - t, nb: t} if na != nb else {na: 1.0}
    return {stops[-1][1]: 1.0}


SPINE = [(0.99, "pelvis"), (1.08, "spine_01"), (1.18, "spine_02"), (1.31, "spine_03"), (1.50, "spine_03"),
         (1.545, "neck_01"), (1.58, "head")]


def weights(rule, co, joints, side):
    x, y, z = co
    ax = abs(x)
    if rule == "spine":
        return chain(z, SPINE)
    if rule == "head":
        return chain(z, [(1.50, "spine_03"), (1.58, "head")])
    if rule == "leg":
        return chain(z, [(0.085, "foot_" + side), (0.13, "calf_" + side), (0.49, "calf_" + side),
                         (0.56, "leg_" + side), (0.89, "leg_" + side), (0.99, "pelvis")])
    if rule == "shin":
        return chain(z, [(0.075, "foot_" + side), (0.11, "calf_" + side), (0.49, "calf_" + side),
                         (0.56, "leg_" + side)])
    if rule == "foot":
        t = ramp(-y, 0.055, 0.11)
        return {"foot_" + side: 1 - t, "ball_" + side: t}
    if rule == "cloth":
        if z >= 1.10:
            return chain(z, SPINE)
        t = 0.82 * ramp(z, 1.09, 0.55) if False else 0.82 * (1 - ramp(z, 0.55, 1.09))
        left = ramp(x, -0.16, 0.16)
        return {"pelvis": 1 - t, "leg_l": t * left, "leg_r": t * (1 - left)}
    if rule == "shoulder":
        t = 0.55 * ramp(ax, 0.19, 0.31)
        return {"clavicle_" + side: 1 - t, "arm_" + side: t}
    if rule == "arm":
        return chain(ax, [(0.10, "spine_03"), (0.14, "clavicle_" + side), (0.20, "arm_" + side),
                          (ELBOW - 0.035, "arm_" + side), (ELBOW + 0.035, "lowerarm_" + side),
                          (WRIST - 0.025, "lowerarm_" + side), (WRIST + 0.01, "hand_" + side)])
    if rule == "ribbon":
        return chain(z, [(0.55, "pelvis"), (1.05, "pelvis"), (1.32, "spine_03")])
    if rule.startswith("bone:"):
        return {rule[5:]: 1.0}
    assert rule == "hand", rule
    p = V((ax, y, z))
    best = (seg_dist(p, V((WRIST, 0, 1.41)), V((WRIST + 0.05, 0, 1.41))) * 0.8, "hand_" + side)
    for name, pts in joints.items():
        for k in range(3):
            d = seg_dist(p, pts[k], pts[k + 1])
            if d < best[0]:
                best = (d, "%s_0%d_%s" % (name, k + 1, side))
    return {best[1]: 1.0}


def skin(arm):
    joints = finger_joints()
    if True:
        for ob in PARTS:
            rule = ob["bind"]
            if rule == "keep":
                continue
            groups = {}
            # a limb part belongs to one side, even where a trim crosses the centre line
            side = "l" if sum((ob.matrix_world @ v.co).x for v in ob.data.vertices) >= 0 else "r"
            for v in ob.data.vertices:
                for bone, w in weights(rule, ob.matrix_world @ v.co, joints, side).items():
                    if w > 0.001:
                        if bone not in groups:
                            assert bone in arm.data.bones, bone
                            groups[bone] = ob.vertex_groups.new(name=bone)
                        groups[bone].add([v.index], w, "REPLACE")


# ------------------------------------------------------------------ the base body
FEMALE = {
    "torso": TORSO, "leg": LEG, "arm": ARM, "bust": 0.056, "girth": 0.93,
}
MALE = {
    "torso": [(0.86, 0.085, 0.065, 0.070), (0.95, 0.128, 0.085, 0.095), (1.04, 0.122, 0.082, 0.086),
              (1.12, 0.112, 0.080, 0.080), (1.21, 0.112, 0.082, 0.080), (1.29, 0.132, 0.094, 0.090),
              (1.37, 0.158, 0.104, 0.100), (1.44, 0.180, 0.096, 0.100), (1.49, 0.180, 0.070, 0.085),
              (1.53, 0.085, 0.058, 0.065), (1.57, 0.050, 0.050, 0.052), (1.63, 0.048, 0.048, 0.050)],
    "leg": [(0.07, 0.048, 0.034), (0.20, 0.051, 0.036), (0.35, 0.058, 0.053), (0.44, 0.062, 0.049),
            (0.52, 0.064, 0.048), (0.68, 0.072, 0.064), (0.85, 0.078, 0.082), (0.97, 0.072, 0.085)],
    "arm": [(0.135, 0.062, 1.440), (0.22, 0.060, 1.428), (0.30, 0.048, 1.422), (0.37, 0.038, 1.418),
            (0.43, 0.043, 1.414), (0.52, 0.032, 1.410), (0.585, 0.022, 1.410)],
    "bust": 0.0, "girth": 0.95,
}


def set_body(shape):
    """the body every surface function measures from"""
    global TORSO, LEG, ARM, BUST
    TORSO, LEG, ARM, BUST = shape["torso"], shape["leg"], shape["arm"], shape["bust"]


def ring_at(x, y, z, rx, ry, n):
    return [V((x + rx * math.cos(q), y + ry * math.sin(q), z)) for q in (2 * math.pi * j / n for j in range(n))]


def torso_shell(mat, z0, z1, grow, n=28, step=0.022):
    """a band of the torso surface, `grow` metres outside the table (negative is inside)"""
    rr = []
    count = max(2, int(math.ceil((z1 - z0) / step)))
    for i in range(count + 1):
        z = z0 + (z1 - z0) * i / count
        rx, f, b = interp(TORSO, z)
        ring = []
        for j in range(n):
            q = 2 * math.pi * j / n
            x, s = (rx + grow) * math.cos(q), math.sin(q)
            y = ((f + grow) * s - bust(x, z) * min(1, -s * 2.5)) if s < 0 else (b + grow) * s
            ring.append(V((x, y, z)))
        rr.append(ring)
    return rings(mat, rr)  # closed, so the cleanup orients it outward


def leg_shell(mat, s, z0, z1, grow, n=14, step=0.045):
    rr = []
    count = max(2, int(math.ceil((z1 - z0) / step)))
    for i in range(count + 1):
        z = z0 + (z1 - z0) * i / count
        cx, r = interp(LEG, z)
        rr.append(ring_at(s * cx, 0, z, r + grow, r + grow, n))
    return rings(mat, rr)  # closed, so the cleanup orients it outward


def arm_shell(mat, s, x0, x1, grow, n=12, step=0.03):
    rr = []
    count = max(2, int(math.ceil((x1 - x0) / step)))
    for i in range(count + 1):
        x = x0 + (x1 - x0) * i / count
        r, z = interp(ARM, x)
        r += grow
        rr.append([V((s * x, r * math.cos(q), z + r * math.sin(q))) for q in (2 * math.pi * j / n for j in range(n))])
    return rings(mat, rr)  # closed, so the cleanup orients it outward


def foot_shape(mat, s, scale=1.0, toe="pointed"):
    cx = s * 0.048
    sec = [(0.050, 0.058, 0.026, 0.040), (0.025, 0.062, 0.036, 0.054), (-0.012, 0.056, 0.040, 0.050),
           (-0.060, 0.040, 0.041, 0.034), (-0.105, 0.028, 0.036, 0.026), (-0.145, 0.022, 0.024, 0.018),
           (-0.168, 0.018, 0.008, 0.010)]
    rr = [[V((cx + rx * scale * math.cos(q), y * (1 + (scale - 1) * 0.6), max(0.0, z + rz * scale * math.sin(q))))
           for q in (2 * math.pi * j / 12 for j in range(12))] for y, z, rx, rz in sec]
    return rings(mat, rr)


def build_body(shape, female):
    """a plain, smooth body with simple underwear"""
    g = shape["girth"]
    piece("body")
    bind("spine")
    rr = []
    z = 0.875
    while z <= 1.59:
        rx, f, b = interp(TORSO, z)
        ring = []
        for j in range(28):
            q = 2 * math.pi * j / 28
            x, s = rx * g * math.cos(q), math.sin(q)
            y = (f * g * s - bust(x, z) * g * min(1, -s * 2.5)) if s < 0 else b * g * s
            ring.append(V((x, y, z)))
        rr.append(ring)
        z += 0.022
    rings("skin", rr)
    torso_shell(STATE["under"], 0.875, 1.02, -0.002)
    if female:
        torso_shell(STATE["under"], 1.355, 1.455, -0.0015)
    bind("leg")
    for s in (-1, 1):
        rr = []
        for i in range(25):
            z = 0.07 + 0.88 * i / 24
            cx, r = interp(LEG, z)
            rr.append(ring_at(s * cx, 0, z, r * g, r * g, 14))
        rings("skin", rr)
        leg_shell(STATE["under"], s, 0.83, 0.95, -0.003)
    bind("arm")
    for s in (-1, 1):
        bind("shoulder")  # follows the chest and the arm, so the joint stays closed
        ellipsoid("skin", (s * 0.165, 0.002, 1.430), (0.070 * g, 0.064 * g, 0.064 * g), 14, 10)
        bind("arm")
        xs = [0.12 + 0.47 * i / 20 for i in range(21)]
        tube("skin", [V((s * x, 0, interp(ARM, x)[1])) for x in xs], [interp(ARM, x)[0] * g for x in xs], 10)
        build_hand(s, "skin", 0.86, rings_on=False)


# ------------------------------------------------------------------ the head
HEAD_SLOTS = ("skin", "eye", "eye_white", "hair", "brow")


def import_head(source):
    """the face, eyes and eyebrows of a class rig file, moved into the body piece"""
    objs = c.import_gltf(os.path.join(HERE, "base", source))
    mesh = max((o for o in objs if o.type == "MESH" and len(o.data.materials) > 1), key=lambda o: len(o.data.vertices))
    names = {g.index: g.name for g in mesh.vertex_groups}
    slots = [m.name.split(".")[0][len("slot_"):] for m in mesh.data.materials]
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    deform = bm.verts.layers.deform.verify()

    def on_head(v):
        w = v[deform]
        return sum(x for i, x in w.items() if names[i] in ("head", "neck_01")) > 0.5 * max(sum(w.values()), 1e-9)
    drop = [f for f in bm.faces if slots[f.material_index] not in HEAD_SLOTS or not all(on_head(v) for v in f.verts)
            or min((mesh.matrix_world @ v.co).z for v in f.verts) < 1.575]  # below that the neck flares
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    matrix = mesh.matrix_world.copy()
    out = bpy.data.meshes.new("head")
    bm.to_mesh(out)
    bm.free()
    out.transform(matrix)
    for name in slots:
        if name not in MATS and name in ("hair", "brow"):
            name = STATE["brow"]
        out.materials.append(MATS.get(name, MATS["skin"]))
    ob = bpy.data.objects.new("head", out)
    bpy.context.collection.objects.link(ob)
    for g in mesh.vertex_groups:
        ob.vertex_groups.new(name=g.name)
    flags = out.attributes.get(c.NO_OUTLINE) or out.attributes.new(c.NO_OUTLINE, "FLOAT", "POINT")
    marked = [0.0] * len(out.vertices)
    for p in out.polygons:
        if slots[p.material_index] != "skin":
            for v in p.vertices:
                marked[v] = 1.0
    flags.data.foreach_set("value", marked)
    ob["bind"], ob["piece"] = "keep", "body"
    PARTS.append(ob)
    c.remove_objects(objs)
    for act in list(bpy.data.actions):
        if not act.name.startswith("src_"):
            bpy.data.actions.remove(act)
    return ob


# ------------------------------------------------------------------ assembly and export
def load_rig(source):
    names = list(c.COMMON_CLIPS) + ["attack", "cast"]
    path = os.path.join(HERE, "base", source)
    library = c.load_clips(path, names)
    keep = set(library.values())
    objs = c.import_gltf(path)
    arm = next(o for o in objs if o.type == "ARMATURE")
    c.remove_objects([o for o in objs if o is not arm])
    for act in list(bpy.data.actions):
        if act not in keep:
            bpy.data.actions.remove(act)
    arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    for i, (name, act) in enumerate(library.items()):
        act.name = "src_%d" % i
    return arm, library


WELD_M = 0.0015


def weld(ob):
    """merge vertices closer than WELD_M: the file keeps positions to about a millimetre, so a
    thinner triangle arrives with no area"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD_M)
    bmesh.ops.dissolve_degenerate(bm, dist=WELD_M / 3, edges=bm.edges)
    for _ in range(8):  # needle triangles: merge the shortest edge of any thinner than WELD_M
        bmesh.ops.triangulate(bm, faces=bm.faces)
        used, pairs = set(), []
        for f in bm.faces:
            longest = max(e.calc_length() for e in f.edges)
            if longest > 0 and 2 * f.calc_area() / longest >= WELD_M * 0.8:
                continue
            a, b = min(f.edges, key=lambda e: e.calc_length()).verts
            if a not in used and b not in used:
                used.update((a, b))
                pairs.append((a, b))
        if not pairs:
            break
        bmesh.ops.weld_verts(bm, targetmap={a: b for a, b in pairs})
    bm.to_mesh(ob.data)
    bm.free()


def calm_head(mesh, scale=0.25):
    """a thinner outline on the head: its triangles are a few millimetres, so the file's rounding
    turns a full-width hull over, and a 3.5 cm halo draws over a face"""
    for v in mesh.data.vertices:
        if abs(v.co.x) < 0.12:
            k = 1 - (1 - scale) * ramp(v.co.z, 1.50, 1.60)  # eased, so no step folds the neck
            item = mesh.data.attributes["_OUTLINE"].data[v.index]
            item.vector = [x * k for x in item.vector]


def finish(arm, objs, name, target=None):
    """one skinned mesh from the parts of a piece, cleaned and with its outline baked"""
    for ob in objs:
        if ob["bind"] != "keep":  # the head keeps its eyes' tiny faces
            weld(ob)
    mesh = c.join(objs, name) if len(objs) > 1 else objs[0]
    mesh.name = mesh.data.name = name
    if target is not None:  # MODEL_GODDESS_TRIANGLES_MAX, with room for the cleanup; the fingers are kept whole
        _inside, hand_tris = c.hand_region(mesh)
        c.decimate_with_hands(mesh, target - hand_tris, hand_tris)
    mesh.parent = arm
    mesh.matrix_parent_inverse = Matrix.Identity(4)
    mesh.modifiers.clear()
    mesh.modifiers.new("Armature", "ARMATURE").object = arm
    for key in ("bind", "piece"):
        if key in mesh:
            del mesh[key]
    c.strip_uvs_and_attrs(mesh)
    c.limit_weights(mesh)
    c.drop_degenerate(mesh)
    c.select_only(mesh)
    bpy.ops.object.material_slot_remove_unused()
    c.sort_faces(mesh)
    c.bake_outline(mesh)
    calm_head(mesh)
    c.assert_sound(mesh)
    return mesh


TRIANGLES = 24500  # under MODEL_GODDESS_TRIANGLES_MAX (25,000, R-27.5)


def build_goddess(shape, palette, parts, under, brow):
    """the whole figure as one skinned mesh with the hero skeleton and clips"""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--preview", default="")
    a = ap.parse_args(argv)
    c.reset()
    PARTS.clear()
    c.RENAMES = {}  # the rig already carries the standard's joint names
    set_body(shape)
    STATE["under"], STATE["brow"] = under, brow
    arm, library = load_rig("goddess_rig.glb")
    fit_rig(arm)
    make_materials(palette)
    build_body(shape, True)
    parts(arm)
    skin(arm)
    actions = {name: c.bake_clip(arm, name, [(name, 0, None)], library, name in c.LOOP_CLIPS) for name in library}
    for act in library.values():
        bpy.data.actions.remove(act)
    mesh = finish(arm, list(PARTS), "Solenne", TRIANGLES)
    print("TRIS", c.tri_count(mesh), "BONES", len(arm.data.bones), "MATERIALS", len(mesh.data.materials))
    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        for clip, frame, yaw in (("idle", 1, 0), ("idle", 1, 90), ("idle", 1, 180), ("idle", 1, 35),
                                 ("cast", 8, 0), ("cast", 8, 90), ("hit", 4, 35), ("death", 70, 40)):
            c.render_preview(arm, actions[clip], frame,
                             os.path.join(a.preview, "%s_%d_%d.png" % (clip, frame, yaw)), yaw_deg=yaw)
    c.to_nla(arm, actions)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    c.export(a.out, arm, mesh)
    print("OUT", a.out, os.path.getsize(a.out))


def run(main):
    try:
        main()
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)


# ------------------------------------------------------------------ head wear
def head_bounds():
    head = next(o for o in PARTS if o["bind"] == "keep")
    co = [v.co for v in head.data.vertices]
    lo = V((min(p.x for p in co), min(p.y for p in co), min(p.z for p in co)))
    hi = V((max(p.x for p in co), max(p.y for p in co), max(p.z for p in co)))
    return head, lo, hi


def hair_cap(mat, offset=0.012):
    """a shell lifted off the scalp of the head in use, so it fits whichever head that is"""
    head, lo, hi = head_bounds()
    me = head.data
    mid = (lo.y + hi.y) / 2
    pick = [p for p in me.polygons
            if me.materials[p.material_index] == MATS["skin"]
            and (p.center.z > hi.z - 0.065 or (p.center.y > mid - 0.015 and p.center.z > hi.z - 0.17))]
    index = {}
    verts, faces = [], []
    for p in pick:
        face = []
        for i in p.vertices:
            if i not in index:
                index[i] = len(verts)
                verts.append(me.vertices[i].co + me.vertices[i].normal * offset)
            face.append(index[i])
        faces.append(tuple(face))
    add(mat, verts, faces)
    return lo, hi
