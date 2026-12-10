"""Rootheart (finalboss_rootheart): a tall, upright crowned archfiend of shadow around a glowing
root-heart. A narrow dark body with an open ribcage of pale roots round a faceted pink heart, a
masked face with slanted burning eyes under a crown of spires and two swept horns, layered violet
pauldrons, long clawed arms with crystals on the forearms, a robe of hanging root petals and a broken
halo of thorned roots behind the shoulders. Reads as a slim, towering figure with a ringed head and a
back halo, the opposite of the Rootbeast's low bulk. Original design (06 section 11).
Run as described in boss_common.py."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_common import add, build_boss, k, parse_args, pt, sym  # noqa: E402
from mathutils import Vector  # noqa: E402

DARK, MAIN, BONE, HEART = "boss_dark", "boss_main", "demon_horn", "boss_heart"

DIMS = {
    "spine": [pt(0, 0, 1.75), pt(0, 0, 2.15), pt(0, 0.03, 2.75), pt(0, 0.05, 3.3), pt(0, 0.1, 3.45),
              pt(0, 0.12, 3.95)],
    "leg": [pt(0.32, 0, 1.75), pt(0.38, 0.25, 0.95), pt(0.36, -0.02, 0.2), pt(0.36, 0.4, 0.06)],
    "arm": [pt(0.85, 0, 3.1), pt(1.15, 0.1, 2.25), pt(1.1, 0.5, 1.5), pt(1.1, 0.65, 1.1)],
}
V = pt


def mx(p, s):
    return Vector((p.x * s, p.y, p.z))


def body(b):
    s = k.Sculpt()
    e, cap = k.bm_ellipsoid, k.bm_capsule
    s.add(e(V(0, 0, 1.8), (0.36, 0.28, 0.26), seg=12), "pelvis")
    s.add(cap(V(0, 0, 1.95), V(0, 0.01, 2.55), 0.2, 0.2), "spine_01")
    s.add(e(V(0, -0.14, 3.0), (0.7, 0.34, 0.5), seg=14), "spine_02")
    for sx in (1, -1):
        s.add(cap(V(sx * 0.42, 0.0, 2.62), V(sx * 0.46, 0.06, 3.12), 0.17, 0.25), "spine_02")
    s.add(cap(V(0.7, 0.04, 3.18), V(-0.7, 0.04, 3.18), 0.17, 0.17), "spine_02")
    s.add(cap(V(0, 0.03, 3.28), V(0, 0.1, 3.55), 0.16, 0.12), "neck")
    s.add(e(V(0, 0.12, 3.72), (0.2, 0.2, 0.26), seg=12), "head")
    for side, sx in (("_l", 1), ("_r", -1)):
        s.add(e(V(sx * 0.85, 0, 3.1), (0.24, 0.24, 0.24), seg=12), "arm" + side)
        s.add(cap(V(sx * 0.88, 0.02, 3.02), V(sx * 1.15, 0.1, 2.25), 0.17, 0.12), "arm" + side)
        s.add(cap(V(sx * 1.15, 0.12, 2.22), V(sx * 1.1, 0.5, 1.55), 0.12, 0.21), "forearm" + side)
        s.add(e(V(sx * 1.1, 0.6, 1.36), (0.17, 0.16, 0.2), seg=10), "hand" + side)
        for dx, f, z in ((-0.1, 0.9, 1.02), (0.0, 0.95, 0.98), (0.1, 0.9, 1.02)):
            s.add(cap(V(sx * (1.1 + dx * 0.5), 0.66, 1.3), V(sx * (1.1 + dx * 1.7), f, z), 0.06, 0.035), "hand" + side)
        s.add(cap(V(sx * 0.32, 0, 1.76), V(sx * 0.38, 0.25, 0.98), 0.27, 0.16), "leg" + side)
        s.add(cap(V(sx * 0.38, 0.25, 0.98), V(sx * 0.36, -0.02, 0.26), 0.16, 0.12), "shin" + side)
        s.add(e(V(sx * 0.36, 0.1, 0.12), (0.17, 0.26, 0.12), seg=10), "foot" + side)
        for dx in (-0.09, 0.0, 0.09):
            s.add(cap(V(sx * (0.36 + dx * 0.5), 0.26, 0.1), V(sx * (0.36 + dx), 0.5, 0.06), 0.06, 0.04), "foot" + side)
    b.fuse(s, DARK, voxel=0.045, triangles=4200, smooth=2, blend=0.1, rough=0.006, seed=7, surface=True)


def heart(b):
    front = (0, -1, 0)
    for sx in (1, -1):
        lobe = k.bm_ico(V(sx * 0.11, 0.24, 3.0), (0.17, 0.15, 0.17), sub=2)
        b.add(lobe, HEART, "spine_02")
    b.add(k.bm_tube([V(0, 0.24, 3.0), V(0, 0.25, 2.8), V(0, 0.25, 2.55)], [0.22, 0.17, 0.0], 8), HEART, "spine_02")
    # roots from the heart into the body
    for sx in (1, -1):
        for a, bb, c_ in ((V(sx * 0.2, 0.2, 3.05), V(sx * 0.42, 0.1, 3.2), V(sx * 0.7, 0.1, 3.18)),
                          (V(sx * 0.12, 0.2, 2.75), V(sx * 0.3, 0.06, 2.6), V(sx * 0.42, 0.06, 2.35))):
            b.add(k.bm_tube([a, bb, c_], [0.045, 0.035, 0.0], 5), HEART, "spine_02")
    # the ribs: pale roots curving round the heart, tips left apart so it shows
    for z, w in ((3.22, 1.0), (3.04, 1.05), (2.86, 1.0), (2.68, 0.88), (2.52, 0.72)):
        for sx in (1, -1):
            pts = [V(sx * 0.46 * w, 0.0, z), V(sx * 0.46 * w, 0.28, z - 0.01), V(sx * 0.3 * w, 0.46, z - 0.02),
                   V(sx * 0.1, 0.5, z - 0.05)]
            b.add(k.bm_tube(pts, [0.065, 0.06, 0.05, 0.0], 6), BONE, "spine_02")
    # a sternum spine: pale root down the middle of the back
    for i, z in enumerate((3.2, 2.95, 2.7, 2.45)):
        p, n = b.surface.toward(V(0, -0.5, z), (0, 1, 0))
        b.add(k.bm_horn(p, p + n * 0.1 + Vector((0, 0.05, 0.08)), p + n * 0.22 + Vector((0, 0.08, 0.24)), 0.07, 6, 3),
              BONE, "spine_02")


def head(b):
    e, cap = k.bm_ellipsoid, k.bm_capsule
    mask = k.Sculpt()
    mask.add(e(V(0, 0.27, 3.74), (0.16, 0.1, 0.22), seg=12), "head")
    mask.add(cap(V(0, 0.28, 3.6), V(0, 0.38, 3.4), 0.11, 0.03), "head")
    for sx in (1, -1):
        mask.add(cap(V(sx * 0.1, 0.3, 3.86), V(sx * 0.2, 0.2, 3.9), 0.045, 0.04), "head")
        mask.add(cap(V(sx * 0.13, 0.3, 3.66), V(sx * 0.18, 0.2, 3.66), 0.04, 0.035), "head")
    b.fuse(mask, BONE, voxel=0.024, triangles=800, smooth=1, blend=0.04)
    for sx in (1, -1):
        eye = V(sx * 0.085, 0.37, 3.77)
        b.add(k.bm_ellipsoid(eye, (0.065, 0.03, 0.03), seg=8, rings=6), HEART, "head")
        b.add(k.bm_tube([V(sx * 0.02, 0.37, 3.86), V(sx * 0.13, 0.36, 3.86), V(sx * 0.22, 0.3, 3.8)],
                        [0.025, 0.03, 0.0], 5), DARK, "head")
    # forehead gem and a dark seam down the face
    b.add(k.bm_crystal(V(0, 0.36, 3.88), V(0, 0.4, 4.02), 0.04, 5), HEART, "head")
    b.add(k.bm_tube([V(0, 0.375, 3.7), V(0, 0.4, 3.55), V(0, 0.4, 3.44)], [0.012, 0.016, 0.0], 4), DARK, "head")
    # a back-swept hood of dark root behind the mask
    hood = k.Sculpt()
    hood.add(e(V(0, -0.02, 3.78), (0.27, 0.24, 0.31), seg=12), "head")
    hood.add(cap(V(0, -0.1, 3.5), V(0, -0.2, 3.1), 0.2, 0.12), "head")
    b.fuse(hood, DARK, voxel=0.04, triangles=700, smooth=1, blend=0.05)
    # crown: a band, nine spires fanning round the back and sides, two great swept horns
    b.add(k.bm_ring(V(0, 0.08, 3.95), (0, 0.15, 1), 0.3, 0.035, 14, 5), MAIN, "head")
    for i in range(9):
        a = math.pi * (0.1 + 0.8 * i / 8)  # an arc over the back of the head
        x, f = 0.3 * math.cos(a), 0.3 * math.sin(a) * -0.8 + 0.1
        h = 0.34 + 0.2 * math.sin(math.pi * i / 8)
        b.add(k.bm_horn(V(x, f, 3.93), V(x * 1.15, f - 0.02, 3.93 + h * 0.6), V(x * 1.5, f - 0.06, 3.93 + h),
                        0.05, 6, 4), BONE, "head")
    for sx in (1, -1):
        b.add(k.bm_horn(V(sx * 0.18, 0.14, 3.92), V(sx * 0.75, 0.05, 4.0), V(sx * 0.66, -0.12, 4.52), 0.1, 8, 7),
              BONE, "head")
        b.add(k.bm_horn(V(sx * 0.3, 0.1, 3.96), V(sx * 0.5, 0.0, 4.2), V(sx * 0.34, -0.1, 4.4), 0.06, 6, 5), BONE, "head")


def shoulders_and_arms(b):
    e = k.bm_ellipsoid
    for side, sx in (("_l", 1), ("_r", -1)):
        pa = k.Sculpt()
        a = "arm" + side
        for i, (x, z, r) in enumerate(((0.92, 3.3, 0.36), (1.02, 3.18, 0.34), (1.1, 3.04, 0.3))):
            pa.add(e(V(sx * x, 0, z), (r, r * 0.9, r * 0.32), rot=k.look(Vector((sx * 0.55, 0, 1)), (0, 1, 0)), seg=12), a)
        b.fuse(pa, MAIN, voxel=0.04, triangles=900, smooth=1, blend=0.05)
        for x, z, tx, tz, r in ((0.8, 3.4, 0.98, 3.95, 0.1), (1.0, 3.34, 1.3, 3.72, 0.09), (1.14, 3.2, 1.56, 3.4, 0.08)):
            b.add(k.bm_horn(V(sx * x, 0, z), V(sx * (x + tx) / 2, 0, (z + tz) / 2 + 0.1), V(sx * tx, 0, tz), r, 6, 4), BONE, a)
        # vambrace bands and cords on the forearm
        el, wr = V(sx * 1.15, 0.12, 2.22), V(sx * 1.1, 0.5, 1.55)
        b.ridges(el, wr, 5, 0.05, MAIN, "forearm" + side, seed=31)
        for t in (0.25, 0.55, 0.8):
            c0 = el.lerp(wr, t)
            b.add(k.bm_ring(c0, (wr - el), 0.13 + 0.09 * t, 0.028, 10, 4), MAIN, "forearm" + side)
        # crystals on the outside of the forearm
        for t, size in ((0.3, 0.32), (0.55, 0.26), (0.75, 0.2)):
            c0 = el.lerp(wr, t) + V(sx * 0.14, 0, 0) - V(0, 0, 0)
            b.add(k.bm_crystal(c0, c0 + V(sx * 0.12, -0.06 + 0.02 * t, 0) + V(0, 0, size), 0.06, 5, twist=0.2), HEART,
                  "forearm" + side)
        # long talons
        for dx, f, z in ((-0.1, 0.9, 1.02), (0.0, 0.95, 0.98), (0.1, 0.9, 1.02)):
            tip0 = V(sx * (1.1 + dx * 1.7), f, z)
            b.add(k.bm_horn(tip0, tip0 + V(sx * dx * 0.5, 0.1, -0.1), tip0 + V(sx * dx * 0.7, 0.2, -0.38), 0.045, 6, 4),
                  BONE, "hand" + side)
        thumb = V(sx * 0.98, 0.62, 1.34)
        b.add(k.bm_horn(thumb, thumb + V(sx * -0.14, 0.14, 0), thumb + V(sx * -0.2, 0.3, -0.16), 0.05, 6, 4), BONE, "hand" + side)
        # thorns at the elbow and hoofs
        b.add(k.bm_horn(V(sx * 1.2, 0.1, 2.24), V(sx * 1.5, 0.0, 2.3), V(sx * 1.72, -0.12, 2.5), 0.07, 6, 4), BONE, "forearm" + side)
        b.add(k.bm_horn(V(sx * 0.38, 0.34, 0.98), V(sx * 0.38, 0.56, 1.0), V(sx * 0.38, 0.72, 1.18), 0.07, 6, 4), BONE, "shin" + side)
        for dx in (-0.09, 0.0, 0.09):
            t0 = V(sx * (0.36 + dx), 0.5, 0.07)
            b.add(k.bm_horn(t0, t0 + V(0, 0.1, 0.0), t0 + V(sx * dx * 0.3, 0.22, -0.04), 0.045, 6, 3), BONE, "foot" + side)
        # armoured thigh and shin plates
        b.ridges(V(sx * 0.33, 0, 1.7), V(sx * 0.38, 0.25, 1.0), 5, 0.05, MAIN, "leg" + side, seed=37)
        b.ridges(V(sx * 0.38, 0.22, 0.95), V(sx * 0.36, 0, 0.3), 5, 0.045, MAIN, "shin" + side, seed=41)


def robe_and_halo(b):
    rng = k.Rand(53)
    # robe: overlapping petals round the back and sides, the front left open to show the legs
    for layer, (rx, rz, bottom, token, count) in enumerate(((0.4, 0.34, 0.3, DARK, 9), (0.3, 0.26, 0.5, MAIN, 7))):
        for i in range(count):
            a = math.radians(-125 + 250 * i / (count - 1)) + layer * 0.12  # round the back and sides; the front stays open
            top = V(rx * math.sin(a), -rz * math.cos(a), 1.95)
            drop = rng(-0.08, 0.1)
            mid = V(rx * 1.7 * math.sin(a), -rz * 1.7 * math.cos(a), 1.2)
            end = V(rx * 2.5 * math.sin(a), -rz * 2.5 * math.cos(a), bottom + drop)
            wgt = "pelvis"
            b.add(k.bm_tube([top, mid, end], [0.24, 0.3, 0.0], 6, flat=0.3), token, wgt)
    # cloak strands from the shoulders down the back
    for sx in (1, -1):
        for x, z, length in ((0.5, 3.1, 1.5), (0.25, 3.0, 1.9), (0.62, 3.0, 1.1)):
            top = V(sx * x, -0.34, z)
            b.add(k.bm_tube([top, top + V(sx * 0.03, -0.12, -length * 0.5), top + V(sx * 0.05, -0.2, -length)],
                            [0.1, 0.12, 0.0], 6, flat=0.3), MAIN, "spine_02")
    # halo: a broken ring of thorned root behind the shoulders, with pale tips and hanging shards
    centre = V(0, -0.55, 3.45)
    arcs = ((0.35, 2.9), (3.3, 5.55))
    for a0, a1 in arcs:
        b.add(k.bm_ring(centre, (0, 1, 0), 1.1, 0.08, 18, 6, arc=(a0, a1)), MAIN, "spine_02")
    for i in range(12):
        a = 0.35 + (2.55 * i / 5 if i < 6 else 3.3 + 2.25 * (i - 6) / 5)
        pos = centre + Vector((1.1 * math.cos(a), 0, 1.1 * math.sin(a)))
        out = Vector((math.cos(a), 0, math.sin(a)))
        b.add(k.bm_horn(pos, pos + out * 0.16, pos + out * (0.3 + 0.1 * (i % 3)), 0.06, 6, 3), BONE, "spine_02")
    for ang in (0.6, 1.3, 2.1, 2.75, 3.6, 4.4, 5.2):
        pos = centre + Vector((1.1 * math.cos(ang) * 0.0, 0, 0)) + Vector((0.78 * math.cos(ang), 0.0, 0.78 * math.sin(ang)))
        b.add(k.bm_crystal(pos, pos + Vector((0.0, -0.04, 0.0)) + Vector((0.07 * math.cos(ang), 0, 0.2)), 0.05, 5, twist=0.3), HEART, "spine_02")
    # spokes: roots grow from the nape up to the upper arc, so the halo is held to the body
    nape = V(0, -0.3, 3.4)
    for ang in (0.75, 1.5708, 2.39):
        on = centre + Vector((1.1 * math.cos(ang), 0, 1.1 * math.sin(ang)))
        mid = nape.lerp(on, 0.5) + Vector((0, -0.12, 0))
        b.add(k.bm_tube([nape, mid, on], [0.1, 0.07, 0.07], 6), MAIN, "spine_02")
    # struts joining the halo to the back
    for sx in (1, -1):
        b.add(k.bm_tube([V(sx * 0.2, -0.3, 3.0), V(sx * 0.7, -0.5, 3.1), V(sx * 1.2, -0.55, 3.35)], [0.08, 0.075, 0.05], 6),
              MAIN, "spine_02")


def meshes(b, D):
    body(b)
    heart(b)
    head(b)
    shoulders_and_arms(b)
    robe_and_halo(b)


# Style: upright and deliberate: long strides, little bob, one clawed arm sweeps, arms spread to cast.
LORD = {
    "stride": 24, "arm_swing": 10, "knee": 30, "twist": 5, "bob": 0.05, "breath": 2, "idle_bob": 0.02,
    "raised": sym({"arm_l": (-120, -35, 0), "forearm_l": (-40, 0, 0), "spine_02": (-10, 0, -10),
                   "head": (-8, 0, 0), "_dz": 0.04}),
    "strike": sym({"arm_l": (-40, -5, 20), "forearm_l": (-15, 0, 0), "spine_01": (18, 0, 14),
                   "spine_02": (16, 0, 14), "head": (10, 0, 0), "_dz": -0.15, "leg_l": (-16, 0, 0),
                   "shin_l": (20, 0, 0)}),
    "cast_up": sym({"arm_l": (-100, -70, 0), "forearm_l": (-20, 0, 0), "spine_02": (-8, 0, 0),
                    "head": (-14, 0, 0), "_dz": 0.1}),
    "cast_shake": sym({"arm_l": (5, -5, 0), "head": (3, 0, 6)}),
    "recoil": sym({"spine_01": (-12, 0, 0), "spine_02": (-10, 0, 0), "head": (-26, 0, 0),
                   "arm_l": (24, -10, 0), "_dz": -0.04}),
    "stagger": sym({"spine_01": (-8, 0, 0), "head": (-18, 0, 0), "arm_l": (20, -12, 0), "leg_l": (-12, 0, 0),
                    "shin_l": (24, 0, 0), "_dz": -0.2}),
    "kneel": sym({"leg_l": (-85, -6, 0), "shin_l": (125, 0, 0), "spine_01": (24, 0, 0), "spine_02": (20, 0, 0),
                  "head": (34, 0, 0), "arm_l": (-8, -6, 0), "_dz": -1.0}),
    "roar": sym({"arm_l": (-30, -85, 0), "forearm_l": (-20, 0, 0), "spine_01": (-12, 0, 0),
                 "spine_02": (-16, 0, 0), "head": (-34, 0, 0), "_dz": 0.12}),
    "roar_shake": sym({"arm_l": (5, -5, 0), "head": (-3, 0, 6), "spine_02": (2, 0, 0)}),
}
LORD["fallen"] = add(LORD["kneel"], {"root": (0, 82, 0), "head": (10, 0, 0), "_rz": 0.0})

SPEC = {
    "id": "finalboss_rootheart", "mesh_name": "Rootheart", "dims": DIMS, "tokens": (DARK, MAIN, BONE, HEART),
    "glow": (HEART,), "meshes": meshes, "style": LORD, "height": 4.5, "scale": 0.88,
    "previews": (("idle", 1, 0), ("idle", 1, 50), ("idle", 1, 90), ("idle", 1, 180), ("attack", 11, 50),
                 ("cast", 27, 20), ("move", 7, 90), ("death", 46, 50)),
}

build_boss(parse_args(), SPEC)
