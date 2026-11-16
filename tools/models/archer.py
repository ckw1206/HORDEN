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


def build_gear(arm, P):
    g = []
    hand = "hand_l"

    def bx(y, z):  # a point of the bow in the left hand's frame: z along the grip, y toward the archer
        return c.local_xf(arm, hand, (0, 0.035 + y, z))

    segs = [(0.0, 0.0, 0.12), (-0.05, 0.19, 0.2), (-0.15, 0.4, 0.22), (-0.27, 0.58, 0.18)]
    prev = None
    for sign in (1, -1):
        for i, (y, z, length) in enumerate(segs):
            nxt = segs[i + 1] if i + 1 < len(segs) else None
            if nxt is None:
                break
            y0, z0 = y, z
            y1, z1 = nxt[0], nxt[1]
            mid_y, mid_z = (y0 + y1) / 2, (z0 + z1) / 2
            seg_len = ((y1 - y0) ** 2 + (z1 - z0) ** 2) ** 0.5
            from math import atan2
            tilt = atan2(y1 - y0, z1 - z0)  # about X: turns the part's Z toward -Y as it goes up
            xf = bx(mid_y, sign * mid_z) @ Matrix.Rotation(-sign * tilt, 4, "X")
            g.append(c.prim("box", "limb", xf, (0.035, 0.03, seg_len + 0.01), P["wood"], hand, arm))
    g.append(c.prim("box", "grip_wrap", bx(0, 0), (0.045, 0.045, 0.11), P["leather"], hand, arm))
    g.append(c.prim("box", "string", bx(-0.27, 0), (0.008, 0.008, 1.16), P["string"], hand, arm))
    g.append(c.prim("sphere", "nock_l", bx(-0.27, 0.58), (0.03, 0.03, 0.03), P["gold"], hand, arm, seg=4))
    g.append(c.prim("sphere", "nock_r", bx(-0.27, -0.58), (0.03, 0.03, 0.03), P["gold"], hand, arm, seg=4))
    # quiver on the back with three fletched arrows
    q = c.local_xf(arm, "spine_03", (-0.06, 0.08, -0.15), (0.35, 0, 0.25))
    g.append(c.prim("cyl", "quiver", q, (0.1, 0.1, 0.34), P["leather"], "spine_03", arm, seg=8))
    for k, dx in enumerate((-0.025, 0.0, 0.025)):
        xf = c.local_xf(arm, "spine_03", (-0.06 + dx, 0.08, -0.15), (0.35, 0, 0.25)) @ Matrix.Translation((dx, 0.0, 0.21))
        g.append(c.prim("cyl", "arrow", xf, (0.012, 0.012, 0.16), P["wood"], "spine_03", arm, seg=4))
        g.append(c.prim("cone", "fletch", xf @ Matrix.Translation((0, 0, 0.1)), (0.04, 0.012, 0.06), P["cloth_b"], "spine_03", arm, seg=4))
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
    """Replace actions['attack'] with a bow draw, hold and release."""
    scene = bpy.context.scene
    arm.animation_data_create()
    for t in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(t)
    idle = actions["idle"]
    arm.animation_data.action = idle
    if len(idle.slots):
        arm.animation_data.action_slot = idle.slots[0]
    scene.frame_set(1)
    stance = {pb.name: (pb.location.copy(), pb.rotation_quaternion.copy(), pb.scale.copy()) for pb in arm.pose.bones}
    arm.animation_data.action = None
    act = bpy.data.actions.new("attack")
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
    old = actions["attack"]
    actions["attack"] = act
    bpy.data.actions.remove(old)


SPEC = {
    "id": "archer",
    "mesh_name": "Archer",
    "body": "Superhero_Male_FullBody.gltf",
    "body_prefix": "SuperHero",
    "head_budget": 1500,
    "palette": {
        "skin": "#d9a07a", "eye": "#1b1a22", "cloth_a": "#3f6b3a", "cloth_b": "#c9a23a",
        "leather": "#5a3b24", "gold": "#d8b04a", "wood": "#8a5a2e", "string": "#e6dcc0",
    },
    "clips": {
        "idle": "Idle_Loop", "move": "Jog_Fwd_Loop", "attack": "Pistol_Shoot",
        "cast": "Spell_Simple_Shoot", "hit": "Hit_Chest", "death": "Death01",
    },
    "outfit": [
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Body_Belt", "slot": "leather", "budget": 300},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Body", "slot": "cloth_a", "budget": 1100},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Arms_Bracer", "slot": "leather", "budget": 300},
        {"file": "Male_Ranger.gltf", "mesh": "Male_Ranger_Arms", "slot": "cloth_a", "budget": 900,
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
