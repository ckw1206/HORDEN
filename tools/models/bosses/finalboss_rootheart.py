"""Rootheart (finalboss_rootheart): a tall, upright crowned archfiend of shadow around a glowing
root-heart. Dark body, violet pauldrons and root halo, bone crown, horns and claws, a heart in a
cage of thorns, a skirt of hanging root tendrils. Reads as a slim, towering figure with a ringed
head and a back halo, the opposite of the Rootbeast's low bulk. Original design (06 section 11).
Run as described in boss_common.py."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_common import add, build_boss, parse_args, pt, sym  # noqa: E402

DIMS = {
    "spine": [pt(0, 0, 1.75), pt(0, 0, 2.15), pt(0, 0.03, 2.75), pt(0, 0.05, 3.3), pt(0, 0.1, 3.45),
              pt(0, 0.12, 3.95)],
    "leg": [pt(0.32, 0, 1.75), pt(0.38, 0.25, 0.95), pt(0.36, -0.02, 0.2), pt(0.36, 0.4, 0.06)],
    "arm": [pt(0.85, 0, 3.1), pt(1.15, 0.1, 2.25), pt(1.1, 0.5, 1.5), pt(1.1, 0.65, 1.1)],
}

PALETTE = {"shadow": "#241a38", "violet": "#5b3a8c", "bone": "#d9cfae", "glow": "#ff4f7a"}


def meshes(b, D):
    sh, vi, bo, gl = "shadow", "violet", "bone", "glow"
    b.blob("pelvis", pt(0, 0, 1.8), (0.42, 0.3, 0.28), sh, "pelvis", 10)
    b.limb("abdomen", pt(0, 0, 2.0), pt(0, 0.02, 2.65), 0.3, 0.38, sh, "spine_01", 10)
    b.blob("chest", pt(0, 0.02, 2.95), (0.72, 0.45, 0.55), sh, "spine_02", 12)
    # the root-heart in a cage of bone thorns
    b.blob("heart", pt(0, 0.42, 2.95), (0.26, 0.2, 0.26), gl, "spine_02", 8)
    for i in range(6):
        a = i * math.pi / 3
        x, z = 0.4 * math.cos(a), 0.4 * math.sin(a)
        b.limb("cage%d" % i, pt(x * 0.6, 0.3, 2.95 + z * 0.6), pt(x, 0.78, 2.95 + z), 0.07, 0.0, bo, "spine_02", 4)
    # head: skull, glowing eyes, a ring crown and two swept horns
    b.blob("skull", pt(0, 0.12, 3.7), (0.27, 0.3, 0.32), sh, "head", 10)
    for s in (1, -1):
        b.blob("eye", pt(0.11 * s, 0.38, 3.75), (0.06, 0.04, 0.04), gl, "head", 6)
        b.limb("horn", pt(0.2 * s, 0.1, 3.9), pt(0.5 * s, -0.25, 4.3), 0.07, 0.0, bo, "head", 5)
    for i in range(7):
        a = i * 2 * math.pi / 7
        x, f = 0.3 * math.cos(a), 0.3 * math.sin(a) + 0.1
        b.limb("crown%d" % i, pt(x, f, 3.95), pt(x * 1.2, f * 1.2 - 0.02, 4.3 + 0.1 * (i % 2)), 0.06, 0.0, bo,
               "head", 4)
    # root halo: three branches per side rising from the back
    for s in (1, -1):
        for i, (tx, tz) in enumerate(((0.8, 3.7), (1.1, 4.0), (1.4, 3.3))):
            b.limb("halo%d" % i, pt(0.3 * s, -0.35, 2.9), pt(tx * s, -0.5, tz), 0.14, 0.04, vi, "spine_02", 6)
            b.limb("halotip%d" % i, pt(tx * s, -0.5, tz), pt((tx + 0.2) * s, -0.55, tz + 0.45), 0.05, 0.0, bo,
                   "spine_02", 4)
    # tendril skirt hanging from the waist
    for i in range(10):
        a = i * 2 * math.pi / 10
        x, f = 0.34 * math.cos(a), 0.3 * math.sin(a)
        b.limb("tendril%d" % i, pt(x, f, 1.85), pt(x * 2.4, f * 2.4, 0.6 + 0.12 * (i % 3)), 0.13, 0.0,
               vi if i % 2 else sh, "pelvis", 5)
    for s, sd in ((1, "_l"), (-1, "_r")):
        sho, el, wr, fi = [pt(p.x * s, -p.y, p.z) for p in D["arm"]]
        b.blob("pauldron", sho, (0.4, 0.36, 0.3), vi, "arm" + sd, 10)
        for i, (dx, dz) in enumerate(((0.1, 0.4), (0.3, 0.3), (0.45, 0.1))):
            b.limb("pthorn", pt(s * (0.85 + dx * 0.5), 0, 3.3), pt(s * (0.9 + dx * 1.4), 0, 3.45 + dz), 0.09, 0.0,
                   bo, "arm" + sd, 4)
        b.limb("upperarm", sho, el, 0.2, 0.16, sh, "arm" + sd, 8)
        b.limb("forearm", el, wr, 0.16, 0.2, vi, "forearm" + sd, 8)
        b.blob("hand", pt(s * 1.1, 0.6, 1.35), (0.2, 0.2, 0.22), sh, "hand" + sd, 8)
        for dx in (-0.12, -0.04, 0.04, 0.12):
            b.limb("claw", pt(s * (1.1 + dx), 0.7, 1.3), pt(s * (1.1 + dx * 1.5), 1.05, 0.85), 0.05, 0.0, bo,
                   "hand" + sd, 4)
        hp, kn, an, to = [pt(p.x * s, -p.y, p.z) for p in D["leg"]]
        b.limb("thigh", hp, kn, 0.24, 0.17, sh, "leg" + sd, 8)
        b.limb("kneespike", pt(s * 0.38, 0.3, 0.95), pt(s * 0.38, 0.65, 1.05), 0.09, 0.0, bo, "shin" + sd, 5)
        b.limb("shin", kn, an, 0.17, 0.11, vi, "shin" + sd, 8)
        b.blob("ankle", pt(s * 0.36, 0.05, 0.14), (0.15, 0.15, 0.14), sh, "foot" + sd, 8)
        b.box("foot", pt(s * 0.36, 0.2, 0.06), (0.26, 0.6, 0.12), sh, "foot" + sd)
        for dx in (-0.08, 0.0, 0.08):
            b.limb("toe", pt(s * (0.36 + dx), 0.5, 0.06), pt(s * (0.36 + dx), 0.8, 0.02), 0.05, 0.0, bo, "foot" + sd, 4)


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
    "id": "finalboss_rootheart", "mesh_name": "Rootheart", "dims": DIMS, "palette": PALETTE,
    "emissive": ("glow",), "meshes": meshes, "style": LORD, "height": 4.5,
    "previews": (("idle", 1, 0), ("idle", 1, 50), ("idle", 1, 90), ("attack", 11, 50), ("attack", 15, 50),
                 ("cast", 27, 20), ("move", 7, 90), ("death", 46, 50)),
}

build_boss(parse_args(), SPEC)
