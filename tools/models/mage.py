"""Mage: the female body in a peasant tunic, with a hood, a flared robe skirt, a staff and a
glowing focus (robe, staff and focus are built here). Run as described in common.py."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401
from mathutils import Matrix, Vector  # noqa: E402
import common as c  # noqa: E402

AXIS_UP = (1.5708, 0, 0)  # a prop's own Z runs along the hand's -Y (up the forearm when it hangs)


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def build_gear(arm, P, a):
    g = []
    # robe skirt: pelvis at the waist, easing onto the two legs toward the hem (split by side)
    top = c.bone_pos(arm, "pelvis").z + 0.1
    hem = 0.2
    height = top - hem

    def skirt_weights(co):
        t = smooth((top - co.z) / height)  # 0 at the waist, 1 at the hem
        left = min(1.0, max(0.0, 0.5 + co.x / 0.3))
        t *= 0.8  # the hem keeps a fifth on the hips, so the robe never tears open between the legs
        return {"pelvis": 1 - t, "leg_l": t * left, "leg_r": t * (1 - left)}

    g.append(c.prim("bell", "robe", Matrix.Translation(Vector((0, 0.03, hem + height / 2))), (0.62, 0.5, height),
                    P["cloth_a"], "pelvis", arm, seg=12, bell_top=0.5, weights=skirt_weights))
    g.append(c.prim("cyl", "sash", Matrix.Translation(Vector((0, 0.03, top - 0.01))), (0.37, 0.3, 0.06),
                    P["gold"], "pelvis", arm, seg=12))
    # staff in the right hand, with a glowing focus in a gold crown
    hand = "hand_r"

    def sx(z):
        return c.local_xf(arm, hand, (0, 0.035, 0), AXIS_UP) @ Matrix.Translation((0, 0, z))

    g.append(c.prim("cyl", "staff", sx(0.55), (0.04, 0.04, 1.5), P["wood"], hand, arm, seg=6))
    g.append(c.prim("cyl", "crown", sx(1.32), (0.13, 0.13, 0.05), P["gold"], hand, arm, seg=8))
    g.append(c.prim("sphere", "focus", sx(1.43), (0.15, 0.15, 0.15), P["glow"], hand, arm, seg=8))
    g.append(c.prim("cone", "spike", sx(-0.27), (0.05, 0.05, 0.08), P["gold"], hand, arm, seg=6))
    return g


SPEC = {
    "id": "mage",
    "mesh_name": "Mage",
    "body": "Superhero_Female_FullBody.gltf",
    "body_prefix": "Superhero_Female",
    "head_budget": 1900,
    "brow": "hair",
    "iris": "cloth_b",
    "palette": {
        "eye_white": "#ece6da", "skin": "#e3b196", "eye": "#1b2233", "hair": "#d9dde8", "cloth_a": "#5a3d9a",
        "cloth_b": "#2f6f8f", "leather": "#4a3322", "gold": "#e0b84a", "wood": "#6b4a2b",
        "glow": "#7fe8ff",
    },
    "clips": {
        "attack": "Spell_Simple_Shoot",
        # raise the hands, then release: the library's enter and exit clips back to back
        "cast": [("Spell_Simple_Enter", 0, None), ("Spell_Simple_Exit", 0, None)],
    },
    "outfit": [
        {"file": "Female_Peasant.gltf", "mesh": "Female_Peasant_Body", "slot": "cloth_b", "budget": 1400},
        {"file": "Female_Peasant.gltf", "mesh": "Female_Peasant_Arms", "slot": "cloth_b", "budget": 1000, "hands": 1500},
        {"file": "Female_Peasant.gltf", "mesh": "Female_Peasant_Legs", "slot": "cloth_a", "budget": 700},
        {"file": "Female_Peasant.gltf", "mesh": "Female_Peasant_Feet", "slot": "leather", "budget": 500},
        {"file": "Female_Ranger.gltf", "mesh": "Female_Ranger_Head_Hood", "slot": "cloth_a", "budget": 1100},
    ],
    "regions": {"Female_Peasant_Arms": [{"bones": list(c.HAND_BONES), "slot": "skin"}]},
    "gear": build_gear,
    "previews": (("idle", 1, 0), ("idle", 1, 90), ("attack", 6, 60), ("move", 8, 90)),
}

c.build_class(c.parse_args(), SPEC)
