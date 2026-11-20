"""Warrior: the male body in a peasant tunic with ranger pauldrons, a plate cuirass, a helm,
a sword and a round shield (the armour and weapons are built here). Run as described in common.py."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401
from mathutils import Matrix  # noqa: E402
import common as c  # noqa: E402

def build_gear(arm, P, a):
    """Cuirass, helm, sword and shield: original low-poly parts, weighted to one bone each."""
    from math import pi
    g = []
    # chest and belly plates on the spine, a gorget on the neck
    g.append(c.prim("cyl", "cuirass", c.local_xf(arm, "spine_03", (0, 0.07, -0.015), (pi / 2, 0, 0)), (0.40, 0.27, 0.25), P["metal"], "spine_03", arm, seg=12))
    g.append(c.prim("cyl", "cuirass_trim", c.local_xf(arm, "spine_03", (0, 0.2, -0.015), (pi / 2, 0, 0)), (0.385, 0.265, 0.03), P["gold"], "spine_03", arm, seg=12))
    g.append(c.prim("cyl", "belly_plate", c.local_xf(arm, "spine_01", (0, 0.05, -0.01), (pi / 2, 0, 0)), (0.31, 0.2, 0.16), P["metal_dark"], "spine_01", arm, seg=12))
    g.append(c.prim("cyl", "gorget", c.local_xf(arm, "neck_01", (0, 0.02, 0), (pi / 2, 0, 0)), (0.17, 0.17, 0.05), P["metal_dark"], "neck_01", arm))
    # helm: a dome over the crown, a brim above the eyes (the outline is 3.5 cm wide, so nothing
    # thin hangs in front of the face: it would draw over the eyes) and a crest
    up = (-pi / 2, 0, 0)
    g.append(c.prim("dome", "helm", c.local_xf(arm, "head", (0, 0.14, 0.0), up), (0.30, 0.30, 0.30), P["metal"], "head", arm, seg=10))
    g.append(c.prim("cyl", "helm_brim", c.local_xf(arm, "head", (0, 0.172, 0.0), up), (0.315, 0.315, 0.02), P["metal_dark"], "head", arm, seg=10))
    g.append(c.prim("box", "crest", c.local_xf(arm, "head", (0, 0.30, -0.01)), (0.03, 0.07, 0.24), P["gold"], "head", arm))
    # heavier build: gauntlet bracers, shin guards and a broad belt
    for side in ("l", "r"):
        g.append(c.prim("cyl", "bracer_" + side, c.local_xf(arm, "lowerarm_" + side, (0, 0.13, 0), (-pi / 2, 0, 0)), (0.105, 0.105, 0.17), P["metal_dark"], "lowerarm_" + side, arm, seg=8))
        g.append(c.prim("cyl", "bracer_cuff_" + side, c.local_xf(arm, "lowerarm_" + side, (0, 0.215, 0), (-pi / 2, 0, 0)), (0.115, 0.115, 0.03), P["gold"], "lowerarm_" + side, arm, seg=8))
        g.append(c.prim("cyl", "greave_" + side, c.local_xf(arm, "calf_" + side, (0, 0.2, 0.0), (-pi / 2, 0, 0)), (0.17, 0.17, 0.3), P["metal_dark"], "calf_" + side, arm, seg=8))
        g.append(c.prim("sphere", "knee_" + side, c.local_xf(arm, "calf_" + side, (0, 0.01, 0.05)), (0.13, 0.13, 0.11), P["metal"], "calf_" + side, arm, seg=6))
    g.append(c.prim("cyl", "belt", c.local_xf(arm, "pelvis", (0, 0.07, -0.02), (-pi / 2, 0, 0)), (0.37, 0.27, 0.07), P["leather"], "pelvis", arm, seg=12))
    g.append(c.prim("box", "buckle", c.local_xf(arm, "pelvis", (0, 0.07, 0.125)), (0.07, 0.065, 0.03), P["gold"], "pelvis", arm))
    # sword in the right hand and heater shield on the left forearm (Quaternius Medieval Weapons,
    # CC0): the blade leaves along the fingers, the shield faces forward on the forearm
    sword = c.import_weapon(a.weapons, "Sword", P, 420, 2, 1.0)
    g.append(c.attach_weapon(sword, arm, "hand_r",
                             c.local_xf(arm, "hand_r", (0, 0.035, 0), (-pi / 2, 0, 0))))
    shield = c.import_weapon(a.weapons, "Shield_Heater", P, 700, 0, 0.46)
    to_forearm = c.axes((0, 1, 0), (0, 0, -1), (-1, 0, 0))
    g.append(c.attach_weapon(shield, arm, "lowerarm_l",
                             c.local_xf(arm, "lowerarm_l", (0, 0.12, 0.09)) @ to_forearm))
    return g



SPEC = {
    "id": "warrior",
    "mesh_name": "Warrior",
    "body": "Superhero_Male_FullBody.gltf",
    "body_prefix": "SuperHero",
    "head_budget": 1500,
    "brow": "brow",
    "iris": "wood",
    "palette": {
        "eye_white": "#ece6da", "brow": "#4a3322", "skin": "#d9a07a", "eye": "#1b1a22", "cloth_a": "#9b2f2f", "leather": "#4a3322",
        "metal": "#b9c2cc", "metal_dark": "#6f7b89", "gold": "#d8b04a", "wood": "#7a5530",
    },
    "clips": {  # standard clip -> library action (the shared clips are COMMON_CLIPS in common.py)
        "attack": "Sword_Attack", "cast": "Punch_Cross",
    },
    "outfit": [
        {"file": "Male_Peasant.gltf", "mesh": "Male_Peasant_Body", "slot": "cloth_a", "budget": 1300},
        {"file": "Male_Peasant.gltf", "mesh": "Male_Peasant_Arms", "slot": "cloth_a", "budget": 700, "hands": 1800,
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
