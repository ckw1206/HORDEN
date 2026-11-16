"""Rootbeast (guardian_rootbeast): a hunched, thorned forest fiend, all bulk. Bark body, moss
shoulders and hump, ivory thorns, amber glowing eyes and sap. Reads as a wide, low brute with
huge arms that hang to the knees. Original design (06 section 11). Run as described in
boss_common.py."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_common import add, build_boss, parse_args, pt, sym  # noqa: E402

DIMS = {
    "spine": [pt(0, 0, 1.35), pt(0, 0.1, 1.8), pt(0, 0.3, 2.3), pt(0, 0.45, 2.7), pt(0, 0.62, 2.8),
              pt(0, 0.8, 3.05)],
    "leg": [pt(0.5, 0, 1.35), pt(0.55, 0.15, 0.75), pt(0.55, 0, 0.2), pt(0.55, 0.45, 0.1)],
    "arm": [pt(0.95, 0.3, 2.45), pt(1.2, 0.6, 1.7), pt(1.15, 0.85, 0.95), pt(1.15, 0.95, 0.55)],
    "tail": [pt(0, -0.3, 1.3), pt(0, -0.8, 1.05), pt(0, -1.4, 0.85), pt(0, -1.95, 0.7)],
}

PALETTE = {"bark": "#6a4a2c", "moss": "#4a8a3c", "thorn": "#e0d3a8", "glow": "#ffb040"}


def meshes(b, D):
    bark, moss, thorn, glow = "bark", "moss", "thorn", "glow"
    # torso: pelvis, belly, chest, a mossy hump on the back
    b.blob("pelvis", pt(0, 0.05, 1.45), (0.72, 0.5, 0.45), bark, "pelvis", 12)
    b.blob("belly", pt(0, 0.2, 1.85), (0.78, 0.6, 0.55), bark, "spine_01", 12)
    b.blob("chest", pt(0, 0.3, 2.3), (1.0, 0.78, 0.72), bark, "spine_02", 12)
    b.blob("hump", pt(0, -0.25, 2.6), (0.75, 0.55, 0.42), moss, "spine_02", 10)
    # back thorns (spine_02) and a cluster on the hump
    for i, (x, f, z, tx, tf, tz) in enumerate([
        (0, -0.45, 2.85, 0, -0.75, 3.55), (0.4, -0.35, 2.8, 0.7, -0.6, 3.4), (-0.4, -0.35, 2.8, -0.7, -0.6, 3.4),
        (0.7, -0.1, 2.75, 1.2, -0.2, 3.2), (-0.7, -0.1, 2.75, -1.2, -0.2, 3.2),
        (0, -0.55, 2.4, 0, -1.1, 2.7), (0.45, -0.5, 2.45, 0.9, -0.95, 2.6), (-0.45, -0.5, 2.45, -0.9, -0.95, 2.6),
    ]):
        b.limb("backthorn%d" % i, pt(x, f, z), pt(tx, tf, tz), 0.16, 0.0, thorn, "spine_02", 5)
    # head forward on the shoulders: skull, jaw, tusks, glowing eyes, branch antlers
    b.blob("skull", pt(0, 0.78, 2.9), (0.42, 0.46, 0.38), bark, "head", 10)
    b.box("jaw", pt(0, 1.0, 2.66), (0.56, 0.42, 0.2), bark, "head")
    for s in (1, -1):
        b.limb("tusk", pt(0.2 * s, 1.1, 2.7), pt(0.26 * s, 1.18, 3.1), 0.07, 0.0, thorn, "head", 5)
        b.blob("eye", pt(0.2 * s, 1.17, 2.95), (0.08, 0.06, 0.07), glow, "head", 6)
        b.limb("antler", pt(0.22 * s, 0.7, 3.15), pt(0.55 * s, 0.6, 3.6), 0.07, 0.04, bark, "head", 5)
        b.limb("tine1", pt(0.44 * s, 0.63, 3.4), pt(0.85 * s, 0.7, 3.65), 0.05, 0.0, thorn, "head", 4)
        b.limb("tine2", pt(0.55 * s, 0.6, 3.6), pt(0.5 * s, 0.5, 3.95), 0.05, 0.0, thorn, "head", 4)
    # glowing sap pustules on the hump
    for i, (x, f, z) in enumerate([(0.3, -0.7, 2.7), (-0.35, -0.65, 2.6), (0.0, -0.8, 2.45)]):
        b.blob("sap%d" % i, pt(x, f, z), (0.1, 0.1, 0.1), glow, "spine_02", 6)
    # arms, legs
    for s, sd in ((1, "_l"), (-1, "_r")):
        sh, el, wr, fi = [pt(p.x * s, -p.y, p.z) for p in D["arm"]]
        b.blob("pauldron", sh, (0.5, 0.45, 0.4), moss, "arm" + sd, 10)
        for i, dx in enumerate((0.3, 0.55)):
            b.limb("shthorn", pt(s * (0.95 + dx * 0.6), 0.25, 2.75), pt(s * (1.15 + dx), 0.2, 3.3 + dx * 0.3),
                   0.12, 0.0, thorn, "arm" + sd, 5)
        b.limb("upperarm", sh, el, 0.36, 0.3, bark, "arm" + sd, 9)
        b.blob("elbow", el, (0.32, 0.32, 0.32), bark, "forearm" + sd, 8)
        b.limb("forearm", el, wr, 0.3, 0.42, bark, "forearm" + sd, 9)
        b.blob("fist", pt(s * 1.15, 0.9, 0.7), (0.48, 0.42, 0.42), bark, "hand" + sd, 10)
        for i, dx in enumerate((-0.25, 0, 0.25)):  # root claws and knuckle thorns
            b.limb("claw", pt(s * (1.15 + dx), 1.05, 0.55), pt(s * (1.15 + dx * 1.3), 1.25, 0.05), 0.1, 0.0,
                   thorn, "hand" + sd, 5)
            b.limb("knuckle", pt(s * (1.15 + dx), 1.1, 0.85), pt(s * (1.15 + dx), 1.4, 0.95), 0.07, 0.0, thorn,
                   "hand" + sd, 4)
        hp, kn, an, to = [pt(p.x * s, p.y * -1, p.z) for p in D["leg"]]
        b.limb("thigh", hp, kn, 0.4, 0.32, bark, "leg" + sd, 9)
        b.blob("knee", kn, (0.34, 0.34, 0.34), bark, "shin" + sd, 8)
        b.limb("kneethorn", pt(s * 0.55, 0.4, 0.8), pt(s * 0.55, 0.75, 0.9), 0.1, 0.0, thorn, "shin" + sd, 5)
        b.limb("shin", kn, an, 0.32, 0.25, bark, "shin" + sd, 9)
        b.box("foot", pt(s * 0.55, 0.2, 0.12), (0.52, 0.9, 0.24), bark, "foot" + sd)
        for dx in (-0.17, 0.0, 0.17):
            b.limb("toeclaw", pt(s * (0.55 + dx), 0.6, 0.12), pt(s * (0.55 + dx), 0.95, 0.04), 0.07, 0.0, thorn,
                   "foot" + sd, 4)
    # root tail with a thorn tip
    t = D["tail"]
    b.limb("tail1", t[0], t[1], 0.3, 0.22, bark, "tail", 8)
    b.limb("tail2", t[1], t[2], 0.22, 0.15, bark, "tail_02", 8)
    b.limb("tail3", t[2], t[3], 0.15, 0.05, bark, "tail_03", 6)
    b.limb("tailthorn", t[3], pt(0, -2.5, 0.8), 0.14, 0.0, thorn, "tail_03", 5)


# Style: the beast slouches, so the clips are heavy: wide stomps, little speed, both fists slam.
BEAST = {
    "stride": 28, "arm_swing": 5, "knee": 28, "twist": 6, "bob": 0.09, "breath": 3, "idle_bob": 0.03,
    # both fists up and back, then down into the ground
    "raised": sym({"arm_l": (-150, -18, 0), "forearm_l": (-30, 0, 0), "spine_01": (-16, 0, 0),
                   "spine_02": (-12, 0, 0), "head": (-10, 0, 0), "_dz": 0.12}),
    "strike": sym({"arm_l": (-35, -6, 0), "forearm_l": (-20, 0, 0), "spine_01": (22, 0, 0),
                   "spine_02": (18, 0, 0), "head": (10, 0, 0), "_dz": -0.25,
                   "leg_l": (-18, 0, 0), "shin_l": (22, 0, 0)}),
    # arms flung wide, head back, a tremor
    "cast_up": sym({"arm_l": (-70, -80, 0), "forearm_l": (-30, 0, 0), "spine_02": (-10, 0, 0),
                    "head": (-18, 0, 0), "_dz": 0.05}),
    "cast_shake": sym({"arm_l": (6, -6, 0), "head": (4, 0, 8)}),
    "recoil": sym({"spine_01": (-14, 0, 0), "spine_02": (-12, 0, 0), "head": (-26, 0, 0),
                   "arm_l": (24, -10, 0), "_dz": -0.05}),
    "stagger": sym({"spine_01": (-10, 0, 0), "head": (-20, 0, 0), "arm_l": (20, -12, 0),
                    "leg_l": (-12, 0, 0), "shin_l": (24, 0, 0), "_dz": -0.2}),
    "kneel": sym({"leg_l": (-80, -6, 0), "shin_l": (120, 0, 0), "spine_01": (28, 0, 0), "spine_02": (22, 0, 0),
                  "head": (30, 0, 0), "arm_l": (-10, -6, 0), "_dz": -0.75}),
    "roar": sym({"arm_l": (-40, -60, 0), "forearm_l": (-40, 0, 0), "spine_01": (-14, 0, 0),
                 "spine_02": (-18, 0, 0), "head": (-34, 0, 0), "_dz": 0.1}),
    "roar_shake": sym({"arm_l": (5, -5, 0), "head": (-3, 0, 6), "spine_02": (2, 0, 0)}),
}
BEAST["fallen"] = add(BEAST["kneel"], {"root": (0, 82, 0), "head": (10, 0, 0), "_rz": 0.0})

SPEC = {
    "id": "guardian_rootbeast", "mesh_name": "Rootbeast", "dims": DIMS, "palette": PALETTE,
    "emissive": ("glow",), "meshes": meshes, "style": BEAST, "height": 3.6,
    "previews": (("idle", 1, 0), ("idle", 1, 50), ("idle", 1, 90), ("attack", 11, 50), ("attack", 15, 50),
                 ("move", 7, 90), ("death", 46, 50)),
}

build_boss(parse_args(), SPEC)
