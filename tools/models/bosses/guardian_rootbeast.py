"""Rootbeast (guardian_rootbeast): the forest's guardian, a colossus of grown-together roots that
walks on knotted legs and drags fists like uprooted stumps. A horned wooden skull-mask with ember
eyes and a fanged maw, a spread of branching antlers, a mantle of moss with hanging beards, a young
tree rooted in its back, thorns along the spine and sap burning in the cracks of its chest. Reads as
a wide, low mass with huge arms, the opposite of the Rootheart's tall open frame. Original design
(06 section 11). Run as described in boss_common.py."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_common import add, build_boss, k, parse_args, pt, sym  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

BARK, MOSS, BONE, GLOW = "boss_bark", "boss_moss", "demon_horn", "boss_glow"

DIMS = {
    "spine": [pt(0, 0, 1.35), pt(0, 0.1, 1.8), pt(0, 0.28, 2.3), pt(0, 0.5, 2.62), pt(0, 0.72, 2.68),
              pt(0, 0.98, 2.95)],
    "leg": [pt(0.55, 0, 1.35), pt(0.66, 0.2, 0.76), pt(0.66, -0.02, 0.24), pt(0.66, 0.5, 0.1)],
    "arm": [pt(1.02, 0.28, 2.45), pt(1.42, 0.42, 1.68), pt(1.42, 0.78, 0.95), pt(1.42, 0.98, 0.45)],
    "tail": [pt(0, -0.3, 1.32), pt(0, -0.82, 1.06), pt(0, -1.38, 0.82), pt(0, -1.9, 0.66)],
}


def V(x, f, z):
    return pt(x, f, z)


def body(b):
    """The bark body: one fused mass, weights flowing across the joints."""
    s = k.Sculpt()
    e, cap = k.bm_ellipsoid, k.bm_capsule
    s.add(e(V(0, 0.02, 1.42), (0.62, 0.46, 0.42), seg=14), "pelvis")
    s.add(cap(V(0, 0.06, 1.55), V(0, 0.2, 2.05), 0.42, 0.56), "spine_01")
    s.add(e(V(0, 0.24, 2.28), (0.96, 0.66, 0.6), seg=18), "spine_02")
    s.add(e(V(0, -0.1, 2.52), (0.76, 0.56, 0.52), seg=14), "spine_02")
    for x in (0.4, -0.4):
        s.add(e(V(x, 0.7, 2.22), (0.44, 0.24, 0.34), seg=12), "spine_02")
        s.add(e(V(x * 0.5, 0.56, 1.8), (0.26, 0.2, 0.24), seg=10), "spine_01")
    s.add(cap(V(0, 0.44, 2.52), V(0, 0.72, 2.68), 0.36, 0.28), "neck")
    s.add(e(V(0, 0.76, 2.82), (0.38, 0.36, 0.34), seg=14), "head")
    for side, sx in (("_l", 1), ("_r", -1)):
        s.add(e(V(sx * 1.0, 0.26, 2.46), (0.48, 0.46, 0.46), seg=14), "arm" + side)
        s.add(cap(V(sx * 1.08, 0.3, 2.34), V(sx * 1.42, 0.42, 1.72), 0.32, 0.23), "arm" + side)
        s.add(cap(V(sx * 1.42, 0.45, 1.64), V(sx * 1.42, 0.78, 1.0), 0.28, 0.45), "forearm" + side)
        s.add(e(V(sx * 1.42, 0.88, 0.74), (0.46, 0.42, 0.38), seg=12), "hand" + side)
        for dx, f in ((-0.24, 1.08), (0.04, 1.16), (0.3, 1.04)):
            s.add(cap(V(sx * (1.42 + dx * 0.6), 0.96, 0.74), V(sx * (1.42 + dx), f, 0.26), 0.17, 0.11), "hand" + side)
        s.add(cap(V(sx * 1.18, 0.98, 0.78), V(sx * 0.9, 1.14, 0.46), 0.16, 0.09), "hand" + side)
        s.add(cap(V(sx * 0.52, 0.02, 1.34), V(sx * 0.66, 0.2, 0.8), 0.4, 0.25), "leg" + side)
        s.add(cap(V(sx * 0.66, 0.2, 0.76), V(sx * 0.66, -0.02, 0.28), 0.26, 0.3), "shin" + side)
        s.add(e(V(sx * 0.66, 0.1, 0.16), (0.34, 0.36, 0.17), seg=12), "foot" + side)
        for dx, f in ((-0.22, 0.52), (0.02, 0.64), (0.26, 0.5)):
            s.add(cap(V(sx * (0.66 + dx * 0.4), 0.2, 0.2), V(sx * (0.66 + dx), f, 0.09), 0.14, 0.08), "foot" + side)
    s.add(cap(V(0, -0.28, 1.34), V(0, -0.82, 1.06), 0.3, 0.2), "tail")
    s.add(cap(V(0, -0.82, 1.06), V(0, -1.38, 0.82), 0.2, 0.13), "tail_02")
    s.add(cap(V(0, -1.38, 0.82), V(0, -1.9, 0.66), 0.13, 0.06), "tail_03")
    b.fuse(s, BARK, voxel=0.055, triangles=5200, smooth=2, blend=0.1, rough=0.009, seed=5, surface=True)


def bark_cords(b):
    for side, sx in (("_l", 1), ("_r", -1)):
        sh, el, wr = V(sx * 1.05, 0.3, 2.38), V(sx * 1.42, 0.42, 1.68), V(sx * 1.42, 0.8, 0.94)
        b.ridges(sh, el, 6, 0.085, BARK, "arm" + side, phase=0.3, seed=11)
        b.ridges(el, wr, 8, 0.105, BARK, "forearm" + side, phase=0.1, seed=13)
        b.ridges(V(sx * 0.54, 0.04, 1.28), V(sx * 0.66, 0.2, 0.82), 6, 0.085, BARK, "leg" + side, seed=17)
        b.ridges(V(sx * 0.66, 0.18, 0.72), V(sx * 0.66, 0.0, 0.28), 6, 0.08, BARK, "shin" + side, seed=19)
        # a root that twists right round the forearm
        pts = []
        for i in range(11):
            t = i / 10
            a = el.lerp(wr, 0.05 + 0.9 * t)
            turn = t * 7.0 * sx + 1.0
            out = Vector((math.cos(turn), math.sin(turn), 0)).normalized()
            hit = b.radial(a, out)
            if hit is not None:
                pts.append(hit[0] + out * 0.07)
        b.add(k.bm_tube(pts, [0.02] + [0.085] * (len(pts) - 2) + [0.02], 6), BARK, "forearm" + side)
    b.ridges(V(0, 0.08, 1.55), V(0, 0.2, 2.1), 9, 0.095, BARK, "spine_01", phase=0.2, seed=23)
    # great roots running down the back from under the moss to the hips
    for x, bend in ((0.0, 0.0), (0.3, 0.16), (-0.3, -0.16), (0.58, 0.2), (-0.58, -0.2)):
        pts = []
        for i, z in enumerate((2.66, 2.4, 2.12, 1.84, 1.56)):
            p, n = b.surface.toward(V(x + bend * math.sin(i * 1.4) - x * i * 0.13, -0.5, z), (0, 1, 0))
            pts.append(p + n * 0.035)
        b.add(k.bm_tube(pts, [0.05, 0.1, 0.095, 0.07, 0.015], 6), BARK, at=pts[2])


def head(b):
    """The skull-mask, the maw and the antlers."""
    mask = k.Sculpt()
    e, cap = k.bm_ellipsoid, k.bm_capsule
    mask.add(e(V(0, 0.99, 2.88), (0.31, 0.2, 0.22), seg=14), "head")
    mask.add(cap(V(-0.31, 1.07, 2.99), V(0, 1.15, 2.94), 0.075, 0.09), "head")
    mask.add(cap(V(0.31, 1.07, 2.99), V(0, 1.15, 2.94), 0.075, 0.09), "head")
    mask.add(cap(V(0, 1.1, 2.9), V(0, 1.38, 2.68), 0.13, 0.095), "head")
    for sx in (1, -1):
        mask.add(cap(V(sx * 0.3, 1.0, 2.84), V(sx * 0.18, 1.2, 2.62), 0.085, 0.06), "head")
        mask.add(cap(V(sx * 0.2, 0.95, 3.04), V(sx * 0.07, 0.9, 3.22), 0.09, 0.03), "head")
    b.fuse(mask, BONE, voxel=0.028, triangles=1100, smooth=1, blend=0.05)
    for sx in (1, -1):
        eye = V(sx * 0.16, 1.18, 2.865)
        b.add(k.bm_ring(eye + V(0, -0.015, 0), (sx * 0.25, -1, 0), 0.088, 0.034, 10, 5), BARK, "head")
        b.add(k.bm_ellipsoid(eye, (0.07, 0.045, 0.058), seg=8, rings=6), GLOW, "head")
        # a heavy brow of bark over each eye
        b.add(k.bm_tube([V(sx * 0.02, 1.22, 2.93), V(sx * 0.18, 1.24, 3.0), V(sx * 0.37, 1.07, 3.08)],
                        [0.035, 0.065, 0.02], 6), BARK, "head")
        # nostril slits
        b.add(k.bm_ellipsoid(V(sx * 0.055, 1.455, 2.72), (0.022, 0.02, 0.045), seg=6, rings=4), BARK, "head")
    # lower jaw, the fire in the maw and the fangs
    jaw = k.Sculpt()
    jaw.add(cap(V(-0.27, 0.9, 2.5), V(0, 1.24, 2.3), 0.11, 0.12), "head")
    jaw.add(cap(V(0.27, 0.9, 2.5), V(0, 1.24, 2.3), 0.11, 0.12), "head")
    jaw.add(e(V(0, 0.9, 2.42), (0.25, 0.24, 0.12), seg=12), "head")
    b.fuse(jaw, BARK, voxel=0.032, triangles=500, smooth=1, blend=0.05)
    b.add(k.bm_ellipsoid(V(0, 1.02, 2.52), (0.2, 0.16, 0.085), seg=10, rings=6), GLOW, "head")
    for x, f, up, size in ((0.05, 1.31, 1, 0.1), (0.15, 1.2, 1, 0.19), (0.24, 1.05, 1, 0.12)):
        for sx in (1, -1):
            base = V(sx * x, f, 2.38 if up else 2.66)
            b.add(k.bm_horn(base, base + V(sx * 0.015, 0.03, size * 0.6), base + V(sx * 0.03, 0.0, size * 1.1), 0.042, 6,
                            3), BONE, "head")
    for x, f, size in ((0.05, 1.36, 0.1), (0.15, 1.24, 0.17), (0.24, 1.1, 0.1)):
        for sx in (1, -1):
            base = V(sx * x, f, 2.68)
            b.add(k.bm_horn(base, base + V(sx * 0.01, 0.03, -size * 0.6), base + V(sx * 0.0, 0.0, -size), 0.038, 6, 3),
                  BONE, "head")
    # antlers: a heavy wooden beam each side forking into pale tines
    for sx in (1, -1):
        beam = [V(sx * 0.22, 0.8, 3.02), V(sx * 0.62, 0.68, 3.36), V(sx * 1.1, 0.52, 3.46), V(sx * 1.5, 0.5, 3.72),
                V(sx * 1.68, 0.6, 4.14)]
        b.add(k.bm_tube(beam[:4], [0.19, 0.15, 0.125, 0.1], 8, cap=False), BARK, "head")
        b.add(k.bm_tube(beam[3:] + [V(sx * 1.66, 0.74, 4.36)], [0.1, 0.065, 0.0], 8), BONE, "head")
        for a, mid, tip, r in (
            (beam[1], V(sx * 0.66, 0.66, 3.74), V(sx * 0.52, 0.76, 4.12), 0.105),
            (beam[2], V(sx * 1.14, 0.5, 3.86), V(sx * 1.04, 0.62, 4.28), 0.095),
            (beam[2], V(sx * 1.36, 0.72, 3.38), V(sx * 1.6, 0.95, 3.55), 0.075),
            (beam[3], V(sx * 1.84, 0.46, 3.74), V(sx * 2.06, 0.5, 4.0), 0.078),
        ):
            b.add(k.bm_horn(a, mid, tip, r, 6, 5), BONE, "head")
        b.add(k.bm_horn(beam[1].lerp(beam[0], 0.5), V(sx * 0.4, 1.02, 3.36), V(sx * 0.52, 1.18, 3.62), 0.08, 6, 4), BONE,
              "head")


def moss_mantle(b):
    """Moss over the shoulders and hump, with beards hanging from its edges."""
    moss = k.Sculpt()
    e = k.bm_ellipsoid
    rng = k.Rand(41)
    for x, f, z, r in ((0, -0.18, 2.9, 0.5), (0.45, -0.1, 2.85, 0.4), (-0.45, -0.1, 2.85, 0.4), (0, 0.22, 2.84, 0.36),
                       (0, -0.5, 2.6, 0.34), (0.32, -0.42, 2.62, 0.3), (-0.32, -0.42, 2.62, 0.3)):
        moss.add(e(V(x, f, z), (r, r * 0.9, r * 0.46), seg=12), "spine_02")
        for _i in range(3):
            moss.add(e(V(x + rng(-r, r) * 0.8, f + rng(-r, r) * 0.7, z + rng(-0.02, 0.1)), (r * 0.38,) * 3, seg=8),
                     "spine_02")
    for side, sx in (("_l", 1), ("_r", -1)):
        for x, f, z, r in ((1.02, 0.24, 2.84, 0.4), (1.26, 0.3, 2.68, 0.3), (0.8, 0.14, 2.9, 0.3)):
            moss.add(e(V(sx * x, f, z), (r, r * 0.95, r * 0.44), seg=12), "arm" + side)
            for _i in range(3):
                moss.add(e(V(sx * x + rng(-r, r) * 0.8, f + rng(-r, r) * 0.7, z + rng(-0.02, 0.09)), (r * 0.36,) * 3,
                           seg=8), "arm" + side)
    b.fuse(moss, MOSS, voxel=0.055, triangles=2600, smooth=1, blend=0.1, rough=0.03, seed=9)

    def beard(top, length, width, bone, lean=Vector((0, 0, 0))):
        mid = top + Vector((0, 0, -length * 0.55)) + lean * 0.5
        end = top + Vector((0, 0, -length)) + lean
        b.add(k.bm_tube([top, mid, end], [width * 1.5, width * 1.15, 0.0], 6, flat=0.55), MOSS, bone)
        side = Vector((width * 1.3, 0, -length * 0.08))
        for sx in (1, -1):
            start = top + Vector((sx * side.x, side.y, side.z))
            b.add(k.bm_tube([start, start + Vector((sx * 0.02, 0, -length * 0.3)),
                             start + Vector((sx * 0.03, 0, -length * 0.55))], [width, width * 0.6, 0.0], 5, flat=0.55),
                  MOSS, bone)

    for side, sx in (("_l", 1), ("_r", -1)):
        for i, (x, f, z, length) in enumerate(((1.4, 0.42, 2.64, 0.6), (1.45, 0.18, 2.66, 0.46), (1.26, 0.6, 2.68, 0.5),
                                               (1.02, 0.66, 2.72, 0.34), (1.3, -0.02, 2.7, 0.55))):
            beard(V(sx * x, f, z), length, 0.095, "arm" + side, V(sx * 0.07, 0, 0))
        for i, (x, f, z, length) in enumerate(((1.76, 0.62, 1.5, 0.45), (1.72, 0.45, 1.4, 0.36))):
            beard(V(sx * x, f, z), length, 0.08, "forearm" + side)
    for x, f, z, length in ((0.0, -0.76, 2.55, 0.62), (0.28, -0.7, 2.56, 0.46), (-0.28, -0.7, 2.56, 0.5),
                            (0.52, -0.5, 2.6, 0.42), (-0.52, -0.5, 2.6, 0.38)):
        beard(V(x, f, z), length, 0.12, "spine_02", V(0, -0.1, 0))
    for x, f, length in ((0.0, 1.2, 0.22), (0.15, 1.12, 0.15), (-0.15, 1.12, 0.17)):
        beard(V(x, f, 2.28), length, 0.075, "head", V(0, -0.04, 0))


def sapling_and_thorns(b):
    rng = k.Rand(73)
    # a young tree rooted in the hump, off to one side
    trunk = [V(-0.34, -0.34, 2.8), V(-0.52, -0.5, 3.22), V(-0.44, -0.58, 3.62), V(-0.58, -0.62, 3.94)]
    b.add(k.bm_tube(trunk, [0.14, 0.095, 0.07, 0.035], 7), BARK, "spine_02")
    for a, tip in ((trunk[1], V(-0.96, -0.52, 3.52)), (trunk[2], V(-0.1, -0.72, 3.92))):
        b.add(k.bm_tube([a, a.lerp(tip, 0.55) + Vector((0, 0, 0.1)), tip], [0.06, 0.04, 0.015], 6), BARK, "spine_02")
    for centre, r in ((V(-0.6, -0.63, 4.04), 0.3), (V(-1.0, -0.52, 3.6), 0.23), (V(-0.06, -0.74, 4.0), 0.24),
                      (V(-0.36, -0.5, 3.8), 0.2)):
        leaf = k.bm_ico(centre, (r, r, r * 0.72), sub=2)
        k.roughen(leaf, r * 0.22, int(rng(1, 9999)))
        b.add(leaf, MOSS, "spine_02")
    for sx in (1, -1):  # roots of the sapling gripping the back
        b.add(k.bm_tube([trunk[0] + V(0, 0, 0.06), V(-0.34 + sx * 0.3, -0.52, 2.72), V(-0.34 + sx * 0.46, -0.6, 2.4)],
                        [0.09, 0.06, 0.0], 6), BARK, "spine_02")
    # thorns down the spine and along the tail
    for x, f, z, size, bone in (
        (0.4, -0.42, 2.82, 0.62, "spine_02"), (0.08, -0.56, 2.76, 0.52, "spine_02"),
        (0.0, -0.66, 2.3, 0.42, "spine_02"), 
        (0.0, -0.55, 1.85, 0.34, "spine_01"), (0.0, -0.72, 1.3, 0.28, "tail"), (0.0, -1.18, 1.05, 0.24, "tail_02"),
        (0.0, -1.62, 0.84, 0.18, "tail_03"),
    ):
        base = V(x, f + 0.14, z - 0.08)
        out = Vector((x * 0.7, 0.55, 0.8)).normalized()  # Blender +Y is the back
        b.add(k.bm_horn(base, base + out * size * 0.65, base + out * size + Vector((0, size * 0.3, -size * 0.06)),
                        size * 0.2, 7, 5), BONE, bone)
    b.add(k.bm_horn(V(0, -1.88, 0.66), V(0, -2.2, 0.66), V(0, -2.42, 0.96), 0.12, 7, 5), BONE, "tail_03")
    for side, sx in (("_l", 1), ("_r", -1)):
        for base, mid, tip, r in (
            (V(1.24, 0.2, 2.82), V(1.6, 0.1, 3.18), V(1.92, 0.08, 3.28), 0.16),
            (V(1.0, 0.04, 2.9), V(1.14, -0.18, 3.28), V(1.36, -0.34, 3.46), 0.12),
        ):
            b.add(k.bm_horn(Vector((base.x * sx, base.y, base.z)), Vector((mid.x * sx, mid.y, mid.z)),
                            Vector((tip.x * sx, tip.y, tip.z)), r, 7, 5), BONE, "arm" + side)
        b.add(k.bm_horn(V(sx * 1.58, 0.22, 1.66), V(sx * 1.86, 0.02, 1.72), V(sx * 2.0, -0.14, 1.9), 0.1, 7, 4), BONE,
              "forearm" + side)
        b.add(k.bm_horn(V(sx * 0.66, 0.36, 0.8), V(sx * 0.7, 0.66, 0.86), V(sx * 0.72, 0.76, 1.1), 0.095, 7, 4), BONE,
              "shin" + side)
        for dx, f in ((-0.22, 1.2), (0.04, 1.3), (0.3, 1.16)):
            # knuckle thorns and root claws into the ground
            k0 = V(sx * (1.42 + dx * 0.8), f - 0.1, 0.74)
            b.add(k.bm_horn(k0, k0 + V(sx * dx * 0.1, 0.2, 0.06), k0 + V(sx * dx * 0.2, 0.3, 0.22), 0.07, 6, 3), BONE,
                  "hand" + side)
            c0 = V(sx * (1.42 + dx), f - 0.1, 0.3)
            b.add(k.bm_horn(c0, c0 + V(sx * dx * 0.2, 0.24, -0.04), c0 + V(sx * dx * 0.3, 0.26, -0.29), 0.095, 7, 4),
                  BONE, "hand" + side)
        for dx, f in ((-0.22, 0.52), (0.02, 0.64), (0.26, 0.5)):
            c0 = V(sx * (0.66 + dx), f, 0.12)
            b.add(k.bm_horn(c0, c0 + V(sx * dx * 0.1, 0.16, 0.02), c0 + V(sx * dx * 0.2, 0.24, -0.11), 0.07, 6, 3), BONE,
                  "foot" + side)
    # shelf fungus on one shoulder, glowing
    for x, f, z, r in ((1.46, 0.52, 2.42, 0.17), (1.52, 0.4, 2.24, 0.12), (1.38, 0.62, 2.22, 0.09)):
        b.add(k.bm_ellipsoid(V(x, f, z), (r, r, r * 0.3), seg=10, rings=5), BONE, "arm_l")
        b.add(k.bm_ellipsoid(V(x, f, z - r * 0.2), (r * 0.82, r * 0.82, r * 0.24), seg=10, rings=4), GLOW, "arm_l")


def sap(b):
    """Burning sap: a split heartwood on the chest and veins down the arms."""
    front = (0, -1, 0)
    heart = V(0, 0.9, 2.2)
    co, normal = b.surface.toward(heart, front)
    b.add(k.bm_ellipsoid(co + normal * 0.005, (0.22, 0.11, 0.29), seg=12, rings=8), GLOW, "spine_02")
    for sx in (1, -1):
        for a, mid, end in (((0.06, 0.34), (0.17, 0.39), (0.2, 0.5)), ((0.13, 0.04), (0.34, 0.08), (0.56, 0.02)),
                            ((0.08, -0.14), (0.16, -0.34), (0.12, -0.56))):
            pts = [V(sx * 0.03, 0.9, 2.2 + a[1] * 0.4), V(sx * a[0], 0.9, 2.2 + a[1] * 0.7),
                   V(sx * mid[0], 0.9, 2.2 + mid[1]), V(sx * end[0], 0.9, 2.2 + end[1])]
            b.vein(pts, front, 0.048, GLOW, lift=1.0)
        # the cage of roots pulled open round the heartwood
        for a, c_, d in (((0.18, 2.54), (0.38, 2.22), (0.15, 1.84)),):
            pts = []
            for x, z in (a, c_, d):
                p, n = b.surface.toward(V(sx * x, 0.9, z), front)
                pts.append(p + n * 0.08)
            b.add(k.bm_tube(pts, [0.04, 0.1, 0.03], 7), BARK, "spine_02")
        side = (sx, 0, 0)
        b.vein([V(sx * 1.7, 0.62, 1.55), V(sx * 1.7, 0.72, 1.36), V(sx * 1.7, 0.62, 1.2), V(sx * 1.7, 0.78, 1.0)], side,
               0.032, GLOW, "forearm" + ("_l" if sx > 0 else "_r"), lift=2.6)
    for x, z in ((0.24, 2.68), (-0.3, 2.56), (0.04, 2.4)):
        p, n = b.surface.toward(V(x, -0.5, z), (0, 1, 0))
        b.add(k.bm_ellipsoid(p + n * 0.1, (0.08, 0.08, 0.09), seg=8, rings=6), GLOW, "spine_02")


def meshes(b, D):
    body(b)
    bark_cords(b)
    sap(b)
    head(b)
    moss_mantle(b)
    sapling_and_thorns(b)


# Style: the beast slouches, so the clips are heavy: wide stomps, little speed, both fists slam.
BEAST = {
    "stride": 26, "arm_swing": 6, "knee": 28, "twist": 6, "bob": 0.09, "breath": 3, "idle_bob": 0.03,
    # both fists up and back, then down into the ground
    "raised": sym({"arm_l": (-142, -22, 0), "forearm_l": (-30, 0, 0), "spine_01": (-16, 0, 0),
                   "spine_02": (-12, 0, 0), "head": (-10, 0, 0), "_dz": 0.12}),
    "strike": sym({"arm_l": (-35, -8, 0), "forearm_l": (-20, 0, 0), "spine_01": (22, 0, 0),
                   "spine_02": (18, 0, 0), "head": (6, 0, 0), "_dz": -0.25,
                   "leg_l": (-18, 0, 0), "shin_l": (22, 0, 0)}),
    # arms flung wide, head back, a tremor
    "cast_up": sym({"arm_l": (-62, -62, 0), "forearm_l": (-34, 0, 0), "spine_02": (-10, 0, 0),
                    "head": (-18, 0, 0), "_dz": 0.05}),
    "cast_shake": sym({"arm_l": (6, -6, 0), "head": (4, 0, 8)}),
    "recoil": sym({"spine_01": (-14, 0, 0), "spine_02": (-12, 0, 0), "head": (-22, 0, 0),
                   "arm_l": (22, -10, 0), "_dz": -0.05}),
    "stagger": sym({"spine_01": (-10, 0, 0), "head": (-18, 0, 0), "arm_l": (20, -12, 0),
                    "leg_l": (-12, 0, 0), "shin_l": (24, 0, 0), "_dz": -0.2}),
    "kneel": sym({"leg_l": (-80, -6, 0), "shin_l": (120, 0, 0), "spine_01": (26, 0, 0), "spine_02": (20, 0, 0),
                  "head": (26, 0, 0), "arm_l": (-14, -8, 0), "_dz": -0.75}),
    "roar": sym({"arm_l": (-38, -48, 0), "forearm_l": (-44, 0, 0), "spine_01": (-14, 0, 0),
                 "spine_02": (-18, 0, 0), "head": (-30, 0, 0), "_dz": 0.1}),
    "roar_shake": sym({"arm_l": (5, -5, 0), "head": (-3, 0, 6), "spine_02": (2, 0, 0)}),
}
BEAST["fallen"] = add(BEAST["kneel"], {"root": (0, 82, 0), "head": (10, 0, 0), "_rz": 0.0})
BEAST["tail"] = True

SPEC = {
    "id": "guardian_rootbeast", "mesh_name": "Rootbeast", "dims": DIMS, "tokens": (BARK, MOSS, BONE, GLOW),
    "glow": (GLOW,), "meshes": meshes, "style": BEAST, "height": 4.4, "scale": 0.93,
    "previews": (("idle", 1, 0), ("idle", 1, 40), ("idle", 1, 90), ("idle", 1, 180), ("attack", 11, 40),
                 ("attack", 15, 40), ("move", 7, 60), ("death", 46, 40)),
}

build_boss(parse_args(), SPEC)
