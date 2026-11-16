"""Warrior: the male body in a peasant tunic with ranger pauldrons, a plate cuirass, a helm,
a sword and a round shield (the armour and weapons are built here). Run as described in common.py."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401
from mathutils import Matrix  # noqa: E402
import common as c  # noqa: E402

SWORD_ROT = {
    "+Z": (0, 0, 0), "-Z": (3.14159, 0, 0), "+Y": (-1.5708, 0, 0), "-Y": (1.5708, 0, 0),
    "+X": (0, 1.5708, 0), "-X": (0, -1.5708, 0),
}
SWORD_DEFAULT = "+Y"


def build_gear(arm, P):
    """Cuirass, helm, sword and shield: original low-poly parts, weighted to one bone each."""
    from math import pi
    g = []
    # chest and belly plates on the spine, a gorget on the neck
    g.append(c.prim("cyl", "cuirass", c.local_xf(arm, "spine_03", (0, 0.07, -0.015), (pi / 2, 0, 0)), (0.40, 0.27, 0.25), P["metal"], "spine_03", arm, seg=12))
    g.append(c.prim("cyl", "cuirass_trim", c.local_xf(arm, "spine_03", (0, 0.2, -0.015), (pi / 2, 0, 0)), (0.385, 0.265, 0.03), P["gold"], "spine_03", arm, seg=12))
    g.append(c.prim("cyl", "belly_plate", c.local_xf(arm, "spine_01", (0, 0.05, -0.01), (pi / 2, 0, 0)), (0.31, 0.2, 0.16), P["metal_dark"], "spine_01", arm, seg=12))
    g.append(c.prim("cyl", "gorget", c.local_xf(arm, "neck_01", (0, 0.02, 0), (pi / 2, 0, 0)), (0.17, 0.17, 0.05), P["metal_dark"], "neck_01", arm))
    # helm: a dome over the crown, a brim, a nasal bar and a crest
    up = (-pi / 2, 0, 0)
    g.append(c.prim("dome", "helm", c.local_xf(arm, "head", (0, 0.075, 0.0), up), (0.30, 0.30, 0.30), P["metal"], "head", arm, seg=10))
    g.append(c.prim("cyl", "helm_brim", c.local_xf(arm, "head", (0, 0.082, 0.0), up), (0.315, 0.315, 0.028), P["metal_dark"], "head", arm, seg=10))
    g.append(c.prim("box", "nasal", c.local_xf(arm, "head", (0, 0.05, 0.14)), (0.025, 0.11, 0.02), P["metal_dark"], "head", arm))
    g.append(c.prim("box", "crest", c.local_xf(arm, "head", (0, 0.215, -0.01)), (0.03, 0.07, 0.24), P["gold"], "head", arm))
    # heavier build: gauntlet bracers, shin guards and a broad belt
    for side in ("l", "r"):
        g.append(c.prim("cyl", "bracer_" + side, c.local_xf(arm, "lowerarm_" + side, (0, 0.13, 0), (-pi / 2, 0, 0)), (0.105, 0.105, 0.17), P["metal_dark"], "lowerarm_" + side, arm, seg=8))
        g.append(c.prim("cyl", "bracer_cuff_" + side, c.local_xf(arm, "lowerarm_" + side, (0, 0.215, 0), (-pi / 2, 0, 0)), (0.115, 0.115, 0.03), P["gold"], "lowerarm_" + side, arm, seg=8))
        g.append(c.prim("cyl", "greave_" + side, c.local_xf(arm, "calf_" + side, (0, 0.2, 0.0), (-pi / 2, 0, 0)), (0.17, 0.17, 0.3), P["metal_dark"], "calf_" + side, arm, seg=8))
        g.append(c.prim("sphere", "knee_" + side, c.local_xf(arm, "calf_" + side, (0, 0.01, 0.05)), (0.13, 0.13, 0.11), P["metal"], "calf_" + side, arm, seg=6))
    g.append(c.prim("cyl", "belt", c.local_xf(arm, "pelvis", (0, 0.07, -0.02), (-pi / 2, 0, 0)), (0.37, 0.27, 0.07), P["leather"], "pelvis", arm, seg=12))
    g.append(c.prim("box", "buckle", c.local_xf(arm, "pelvis", (0, 0.07, 0.125)), (0.07, 0.065, 0.03), P["gold"], "pelvis", arm))
    # sword in the right hand: the grip is the hand's own axis, the blade leaves along SWORD_AXIS
    hand = "hand_r"
    rot = SWORD_ROT[os.environ.get("SWORD_AXIS", SWORD_DEFAULT)]
    def sx(z):
        return c.local_xf(arm, hand, (0, 0.035, 0), rot) @ Matrix.Translation((0, 0, z))
    g.append(c.prim("cyl", "grip", sx(0.0), (0.034, 0.034, 0.15), P["leather"], hand, arm, seg=6))
    g.append(c.prim("box", "guard", sx(0.09), (0.13, 0.02, 0.025), P["gold"], hand, arm))
    g.append(c.prim("box", "blade", sx(0.48), (0.06, 0.012, 0.74), P["metal"], hand, arm))
    g.append(c.prim("cone", "tip", sx(0.87), (0.06, 0.012, 0.09), P["metal"], hand, arm, seg=4))
    g.append(c.prim("sphere", "pommel", sx(-0.09), (0.05, 0.05, 0.05), P["gold"], hand, arm, seg=6))
    # round shield on the left forearm
    fa = "lowerarm_l"
    g.append(c.prim("cyl", "shield", c.local_xf(arm, fa, (0, 0.12, 0.09)), (0.40, 0.40, 0.045), P["metal_dark"], fa, arm, seg=12))
    g.append(c.prim("cyl", "shield_rim", c.local_xf(arm, fa, (0, 0.12, 0.085)), (0.43, 0.43, 0.03), P["gold"], fa, arm, seg=12))
    g.append(c.prim("sphere", "shield_boss", c.local_xf(arm, fa, (0, 0.12, 0.13)), (0.14, 0.14, 0.08), P["metal"], fa, arm, seg=8))
    return g



SPEC = {
    "id": "warrior",
    "mesh_name": "Warrior",
    "body": "Superhero_Male_FullBody.gltf",
    "body_prefix": "SuperHero",
    "head_budget": 1500,
    "palette": {
        "skin": "#d9a07a", "eye": "#1b1a22", "cloth_a": "#9b2f2f", "leather": "#4a3322",
        "metal": "#b9c2cc", "metal_dark": "#6f7b89", "gold": "#d8b04a", "wood": "#6b4a2b",
    },
    "clips": {  # standard clip -> library action
        "idle": "Idle_Loop", "move": "Jog_Fwd_Loop", "attack": "Sword_Attack",
        "cast": "Punch_Cross", "hit": "Hit_Chest", "death": "Death01",
    },
    "outfit": [
        {"file": "Male_Peasant.gltf", "mesh": "Male_Peasant_Body", "slot": "cloth_a", "budget": 1300},
        {"file": "Male_Peasant.gltf", "mesh": "Male_Peasant_Arms", "slot": "cloth_a", "budget": 1100,
         "rules": {"MI_Regular_Male": "skin"}},
        {"file": "Male_Peasant.gltf", "mesh": "Male_Peasant_Legs", "slot": "leather", "budget": 700},
        {"file": "Male_Peasant.gltf", "mesh": "Male_Peasant_Feet", "slot": "leather", "budget": 450},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Acc_Pauldron", "slot": "metal", "budget": 420,
         "mirror": True},
    ],
    "grow": {"Male_Ranger_Acc_Pauldron": 1.35},
    "gear": build_gear,
    "previews": (("idle", 1, 0), ("idle", 1, 90), ("attack", 12, 60), ("attack", 20, 60)),
}

c.build_class(c.parse_args(), SPEC)
