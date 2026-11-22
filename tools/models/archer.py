"""Archer: the male body in the ranger outfit with a hood, a bow and a quiver (bow and quiver
are built here). The library has no bow clip, so the `attack` clip is authored here: draw,
hold and release on the same rig. Run as described in common.py."""

import os
import sys
from math import pi

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import common as c  # noqa: E402


# ---------------------------------------------------------------- the bow


def build_gear(arm, P, a):
    g = []
    # bow in the left hand (Quaternius Medieval Weapons, CC0): the limbs run along the hand's
    # own Z; the grip wrap's centre is the pack's origin and sits in the palm, 0.035 m along the
    # hand bone; the string lies on the pack's +X, which goes to the hand's -Y, toward the
    # archer, so the bow's back faces the target and its belly the archer (D-595)
    bow = c.import_weapon(a.weapons, "Bow_Wooden", P, 420, 2, 1.15)
    to_hand = c.axes((0, -1, 0), (1, 0, 0), (0, 0, 1))
    g.append(c.attach_weapon(bow, arm, "hand_l",
                             c.local_xf(arm, "hand_l", (0, 0.035, 0)) @ to_hand))
    # quiver on the back with three arrows from the same pack
    q = c.local_xf(arm, "spine_03", (-0.06, 0.08, -0.15), (0.35, 0, 0.25))
    g.append(c.prim("cyl", "quiver", q, (0.1, 0.1, 0.34), P["leather"], "spine_03", arm, seg=8))
    for dx in (-0.025, 0.0, 0.025):
        arrow = c.import_weapon(a.weapons, "Arrow", P, 90, 1, 0.5)
        up = c.axes((1, 0, 0), (0, 0, -1), (0, 1, 0))
        g.append(c.attach_weapon(arrow, arm, "spine_03", q @ Matrix.Translation((dx, 0.0, 0.12)) @ up))
    return g


# ---------------------------------------------------------------- the authored bow clip

FPS_END = 24


def aim(pb, y_dir, up=None):
    """Turn pose bone `pb` so its Y runs along `y_dir`; with `up`, its Z is also set toward `up`."""
    cur = pb.matrix.to_3x3()
    y_dir = Vector(y_dir).normalized()
    if up is None:
        q = cur.col[1].rotation_difference(y_dir)
        rot = q.to_matrix() @ cur
    else:
        z = (Vector(up) - y_dir * Vector(up).dot(y_dir)).normalized()
        x = y_dir.cross(z).normalized()
        rot = Matrix((x, y_dir, z)).transposed()
    m = rot.to_4x4()
    m.translation = pb.matrix.translation
    pb.matrix = m
    bpy.context.view_layer.update()


POSES = {  # frame -> {bone: (y_dir, up or None)}   (Blender axes: the archer faces -Y, left is +X)
    0: None,  # the stance the clip starts from (the idle's first pose)
    5: {"upperarm_l": ((0.15, -1.0, 0.1), None), "lowerarm_l": ((0.1, -1.0, 0.1), None),
        "hand_l": ((0.1, -1.0, 0.1), (0, 0, 1)),
        "upperarm_r": ((-0.6, -0.5, 0.2), None), "lowerarm_r": ((-0.2, -0.9, 0.2), None),
        "hand_r": ((-0.2, -0.9, 0.2), (0, 0, 1))},
    12: {"upperarm_l": ((0.15, -1.0, 0.1), None), "lowerarm_l": ((0.1, -1.0, 0.1), None),
         "hand_l": ((0.1, -1.0, 0.1), (0, 0, 1)),
         "upperarm_r": ((-0.9, 0.35, 0.1), None), "lowerarm_r": ((0.8, -0.6, 0.1), None),
         "hand_r": ((0.8, -0.6, 0.1), (0, 0, 1))},
    16: {"upperarm_l": ((0.15, -1.0, 0.1), None), "lowerarm_l": ((0.1, -1.0, 0.1), None),
         "hand_l": ((0.1, -1.0, 0.1), (0, 0, 1)),
         "upperarm_r": ((-0.9, 0.35, 0.1), None), "lowerarm_r": ((0.8, -0.6, 0.1), None),
         "hand_r": ((0.8, -0.6, 0.1), (0, 0, 1))},
    18: {"upperarm_l": ((0.2, -1.0, 0.1), None), "lowerarm_l": ((0.15, -1.0, 0.1), None),
         "hand_l": ((0.15, -1.0, 0.1), (0, 0, 1)),
         "upperarm_r": ((-1.0, 0.25, 0.1), None), "lowerarm_r": ((-0.9, 0.3, 0.0), None),
         "hand_r": ((-0.9, 0.3, 0.0), (0, 0, 1))},
    24: None,
}
KEYED = ["upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"]


def author_bow_clip(arm, actions):
    """Author the bow draw, hold and release as actions['Bow_Draw'] (24 frames, one second)."""
    scene = bpy.context.scene
    arm.animation_data_create()
    for t in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(t)
    idle = actions["Idle_Loop"]
    arm.animation_data.action = idle
    if len(idle.slots):
        arm.animation_data.action_slot = idle.slots[0]
    scene.frame_set(1)
    stance = {pb.name: (pb.location.copy(), pb.rotation_quaternion.copy(), pb.scale.copy()) for pb in arm.pose.bones}
    arm.animation_data.action = None
    act = bpy.data.actions.new("Bow_Draw")
    act.use_fake_user = True
    arm.animation_data.action = act
    arm.animation_data_create()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    def key_all(frame, only=None):
        for pb in arm.pose.bones:
            if only is None or pb.name in only:
                pb.keyframe_insert("location", frame=frame)
                pb.keyframe_insert("rotation_quaternion", frame=frame)
                pb.keyframe_insert("scale", frame=frame)

    def restore():
        for pb in arm.pose.bones:
            pb.location, pb.rotation_quaternion, pb.scale = [v.copy() for v in stance[pb.name]]
        bpy.context.view_layer.update()

    for frame, pose in POSES.items():
        restore()
        if pose:
            for name in KEYED:  # parents first: the order of KEYED is root to tip
                y_dir, up = pose[name]
                aim(arm.pose.bones[name], y_dir, up)
        key_all(frame)
    restore()
    arm.animation_data.action = None
    actions["Bow_Draw"] = act


SPEC = {
    "id": "archer",
    "mesh_name": "Archer",
    "body": "Superhero_Male_FullBody.gltf",
    "body_prefix": "SuperHero",
    "head_budget": 1500,
    "brow": "brow",
    "iris": "cloth_a",
    "palette": {
        "eye_white": "#ece6da", "brow": "#5a3b24", "skin": "#d9a07a", "eye": "#1b1a22", "cloth_a": "#3f6b3a", "cloth_b": "#c9a23a",
        "leather": "#5a3b24", "gold": "#d8b04a", "wood": "#8a5a2e", "metal": "#b9c2cc", "metal_dark": "#6f7b89",
    },
    "clips": {
        "attack": "Bow_Draw", "cast": "Spell_Simple_Shoot",
    },
    "authored": ("Bow_Draw",),
    "outfit": [
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Body_Belt", "slot": "leather", "budget": 300},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Body", "slot": "cloth_a", "budget": 1100},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Arms_Bracer", "slot": "leather", "budget": 400},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Arms", "slot": "cloth_a", "budget": 600, "hands": 1800,
         "rules": {"MI_Regular_Male": "skin"}},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Legs", "slot": "leather", "budget": 600},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Feet_Boots", "slot": "leather", "budget": 800},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Head_Hood", "slot": "cloth_a", "budget": 800},
    ],
    "extra_clips": author_bow_clip,
    "gear": build_gear,
    "previews": (("idle", 1, 0), ("attack", 5, 60), ("attack", 12, 60), ("attack", 18, 60)),
}

c.build_class(c.parse_args(), SPEC)
