"""Shared pipeline of the boss models (docs/design/23-model-standard.md section 8).

Run by a boss script under Blender in background mode, never imported by the game:

    /Applications/Blender.app/Contents/MacOS/Blender --background \
        --python tools/models/bosses/guardian_rootbeast.py -- --out <glb> [--preview <dir>]

Everything is original: the meshes are built here from tapered cones, spheres and boxes, the
skeleton is generated from a table of points, and the clips are authored from poses. No pack is
imported. Frame (R-27.1): metres, Y up, front toward +Z, the character's left on +X, feet centre
at the origin. Blender's front is -Y and its left is +X; the glTF exporter converts. Points in
this file are written (left, forward, up).
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Euler, Matrix, Quaternion, Vector  # noqa: E402
import common as c  # noqa: E402

CLIPS = ("idle", "move", "attack", "cast", "hit", "death", "windup", "active", "recovery", "phase_break")


def parse_args():
    import argparse
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--preview", default="")
    return p.parse_args(argv)


def pt(x, f, z):
    """A point written (left, forward, up) in Blender's frame (front is -Y)."""
    return Vector((x, -f, z))


# ---------------------------------------------------------------- armature


def build_armature(D):
    """The skeleton from the point table `D` (see the boss scripts). Returns the armature object."""
    ad = bpy.data.armatures.new("Armature")
    arm = bpy.data.objects.new("Armature", ad)
    bpy.context.collection.objects.link(arm)
    c.select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = ad.edit_bones

    def bone(name, a, b, parent):
        e = eb.new(name)
        e.head, e.tail = Vector(a), Vector(b)
        if parent:
            e.parent = eb[parent]
        return e

    bone("root", pt(0, 0, 0), pt(0, 0, 0.3), None)
    sp = D["spine"]
    names = ["pelvis", "spine_01", "spine_02", "neck", "head"]
    for i, n in enumerate(names):
        bone(n, sp[i], sp[i + 1], "root" if i == 0 else names[i - 1])
    for side, s in (("_l", 1), ("_r", -1)):
        h, k, a, t = [Vector((p.x * s, p.y, p.z)) for p in D["leg"]]
        bone("leg" + side, h, k, "pelvis")
        bone("shin" + side, k, a, "leg" + side)
        bone("foot" + side, a, t, "shin" + side)
        sh, el, wr, fi = [Vector((p.x * s, p.y, p.z)) for p in D["arm"]]
        bone("arm" + side, sh, el, "spine_02")
        bone("forearm" + side, el, wr, "arm" + side)
        bone("hand" + side, wr, fi, "forearm" + side)
    tail = D.get("tail")
    if tail:
        bone("tail", tail[0], tail[1], "pelvis")
        bone("tail_02", tail[1], tail[2], "tail")
        bone("tail_03", tail[2], tail[3], "tail_02")
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


# ---------------------------------------------------------------- mesh parts


class Builder:
    """Collects parts, each fully weighted to one bone, and joins them into one skinned mesh."""

    def __init__(self, arm, palette, emissive=()):
        self.arm = arm
        self.P = {k: c.slot(k, v, 1.0 if k in emissive else 0.0) for k, v in palette.items()}
        self.objs = []

    def _add(self, bm, name, slot, bone):
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(obj)
        me.materials.append(self.P[slot])
        vg = obj.vertex_groups.new(name=bone)
        vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = self.arm
        obj.parent = self.arm
        obj.matrix_parent_inverse = Matrix.Identity(4)
        self.objs.append(obj)

    def limb(self, name, a, b, r1, r2, slot, bone, seg=8, flat=1.0):
        """A closed tapered cylinder from `a` (radius r1) to `b` (radius r2; 0 is a spike)."""
        a, b = Vector(a), Vector(b)
        d = b - a
        length = d.length
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=0.5, radius2=0.5 * (r2 / r1),
                              depth=1.0)
        bmesh.ops.scale(bm, vec=Vector((2 * r1, 2 * r1 * flat, length)), verts=bm.verts)
        rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=bm.verts)
        self._add(bm, name, slot, bone)

    def blob(self, name, center, radii, slot, bone, seg=10):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(4, seg // 2), radius=1.0)
        bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(center), verts=bm.verts)
        self._add(bm, name, slot, bone)

    def box(self, name, center, size, slot, bone, rot=(0, 0, 0)):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4(),
                            verts=bm.verts)
        self._add(bm, name, slot, bone)

    def finish(self, name):
        mesh = c.join(self.objs, name)
        c.strip_uvs_and_attrs(mesh)
        return mesh


def mirrored(p):
    return Vector((-p.x, p.y, p.z))


# ---------------------------------------------------------------- clips

# A pose is {bone: (rx, ry, rz)} in degrees about the armature's axes (X toward the left, Y toward
# the back, Z up), applied in the bone's parent frame. Reading the signs: +rx tips an upright part
# (spine, head) forward and swings a hanging limb back; +rz turns the part toward the left; +ry
# tips an upright part to the right and swings a hanging left limb inward. "_dz" lifts the pelvis.


def sym(pose):
    """Mirror a pose written for the left side onto the right (rx stays, ry and rz flip)."""
    out = dict(pose)
    for k, v in pose.items():
        if k.endswith("_l"):
            out[k[:-2] + "_r"] = (v[0], -v[1], -v[2])
    return out


def merge(*poses):
    out = {}
    for p in poses:
        out.update(p)
    return out


def add(a, b, k=1.0):
    """Pose a plus k times pose b."""
    out = dict(a)
    for n, v in b.items():
        if n in ("_dz", "_rz"):
            out[n] = out.get(n, 0.0) + k * v
        else:
            o = out.get(n, (0, 0, 0))
            out[n] = tuple(o[i] + k * v[i] for i in range(3))
    return out


def lowest(mesh):
    """The lowest z of the posed skinned mesh."""
    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    z = min(v.co.z for v in me.vertices)
    ev.to_mesh_clear()
    return z


def author_clip(arm, mesh, name, keys):
    """One action named `name` from `keys` = [(frame, pose)], every bone keyed at every frame.

    At each key the body is lifted until the lowest vertex rests on the ground: the pelvis for
    a standing pose, the root bone for a pose with "_rz" (a body toppled onto its side lies on
    the floor, not in it). A stride, a bob or a kneel therefore never pushes the mesh through
    the floor.
    """
    ad = arm.animation_data_create()
    act = bpy.data.actions.new(name)
    ad.action = act
    names = {n for _f, p in keys for n in p if n not in ("_dz", "_rz")}
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    def apply(pose, dz, rz):
        for pb in arm.pose.bones:
            rest = pb.bone.matrix_local.to_3x3()
            rx, ry, rzz = pose.get(pb.name, (0, 0, 0))
            ra = Euler((math.radians(rx), math.radians(ry), math.radians(rzz)), "XYZ").to_matrix()
            pb.rotation_quaternion = (rest.inverted() @ ra @ rest).to_quaternion()
            up = dz if pb.name == "pelvis" else rz if pb.name == "root" else 0.0
            pb.location = rest.inverted() @ Vector((0, 0, up))
        bpy.context.view_layer.update()

    for frame, pose in keys:
        dz, rz = pose.get("_dz", 0.0), pose.get("_rz", 0.0)
        apply(pose, dz, rz)
        low = lowest(mesh)
        if low < 0:
            if "_rz" in pose:
                rz -= low
            else:
                dz -= low
            apply(pose, dz, rz)
        for pb in arm.pose.bones:
            if pb.name in names or pb.name in ("pelvis", "root"):
                pb.keyframe_insert("rotation_quaternion", frame=frame, group=pb.name)
                if pb.name in ("pelvis", "root"):
                    pb.keyframe_insert("location", frame=frame, group=pb.name)
    ad.action = None
    return act


def stand(S):
    """Walk-cycle poses for style `S` (stride in degrees, bob in metres)."""
    s, a, k = S["stride"], S["arm_swing"], S["knee"]
    fwd = {"leg_l": (-s, 0, 0), "shin_l": (k * 0.3, 0, 0), "leg_r": (s, 0, 0), "shin_r": (k, 0, 0),
           "arm_l": (a, 0, 0), "arm_r": (-a, 0, 0), "spine_02": (0, 0, -S["twist"]), "_dz": -S["bob"]}
    mid_l = {"leg_l": (0, 0, 0), "shin_l": (k, 0, 0), "leg_r": (0, 0, 0), "shin_r": (0, 0, 0),
             "arm_l": (0, 0, 0), "arm_r": (0, 0, 0), "_dz": 0.0}
    back = {"leg_l": (s, 0, 0), "shin_l": (k, 0, 0), "leg_r": (-s, 0, 0), "shin_r": (k * 0.3, 0, 0),
            "arm_l": (-a, 0, 0), "arm_r": (a, 0, 0), "spine_02": (0, 0, S["twist"]), "_dz": -S["bob"]}
    mid_r = {"leg_l": (0, 0, 0), "shin_l": (0, 0, 0), "leg_r": (0, 0, 0), "shin_r": (k, 0, 0),
             "arm_l": (0, 0, 0), "arm_r": (0, 0, 0), "_dz": 0.0}
    for pose in (fwd, mid_l, back, mid_r):  # feet stay flat: undo the leg and shin pitch
        for side in ("_l", "_r"):
            pose["foot" + side] = (-(pose["leg" + side][0] + pose["shin" + side][0]), 0, 0)
    return fwd, mid_l, back, mid_r


def make_clips(arm, mesh, S):
    """The ten clips of a boss (R-27.4, 09 section 11.3) from the style table `S`."""
    I = {}  # the bind pose
    breathe = {"spine_02": (S["breath"], 0, 0), "head": (-S["breath"], 0, 0),
               "arm_l": (0, -S["breath"] * 1.5, 0), "_dz": S["idle_bob"]}
    breathe = sym(breathe)
    if S.get("tail"):
        breathe["tail"] = (0, 0, 14)
        breathe["tail_02"] = (0, 0, 10)
    fwd, mid_l, back, mid_r = stand(S)
    raised, strike = S["raised"], S["strike"]
    # halfway through the topple the body is tilted 41 degrees: lift it by sin(41) of the full lift
    topple = add(S["kneel"], add(S["fallen"], S["kneel"], -1.0), 0.5)
    topple["_rz"] = 0.66 * S["fallen"]["_rz"]
    clips = {
        "idle": [(1, I), (25, breathe), (49, I)],
        "move": [(1, fwd), (7, mid_l), (13, back), (19, mid_r), (25, fwd)],
        "attack": [(1, I), (11, raised), (15, strike), (23, strike), (31, I)],
        "windup": [(1, I), (19, raised), (25, raised)],
        "active": [(1, raised), (5, strike), (9, strike)],
        "recovery": [(1, strike), (9, strike), (21, I)],
        "cast": [(1, I), (11, S["cast_up"]), (27, add(S["cast_up"], S["cast_shake"])),
                 (33, S["cast_up"]), (41, I)],
        "hit": [(1, I), (4, S["recoil"]), (13, I)],
        "death": [(1, I), (10, S["stagger"]), (26, S["kneel"]), (36, topple), (46, S["fallen"])],
        "phase_break": [(1, I), (10, S["roar"]), (20, add(S["roar"], S["roar_shake"])),
                        (30, S["roar"]), (40, add(S["roar"], S["roar_shake"])), (50, I)],
    }
    out = {}
    for name in CLIPS:
        out[name] = author_clip(arm, mesh, name, clips[name])
    return out


# ---------------------------------------------------------------- preview and build


def render(arm, act, frame, path, yaw_deg, height, size=(520, 640)):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.light = "STUDIO"
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = path
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.color = (0.55, 0.6, 0.65)
    ad = arm.animation_data_create()
    ad.action = act
    if act is not None and len(act.slots):
        ad.action_slot = act.slots[0]
    for t in ad.nla_tracks:
        t.mute = True
    scene.frame_set(frame)
    cam = bpy.data.objects.get("PreviewCam")
    if cam is None:
        cd = bpy.data.cameras.new("PreviewCam")
        cd.type = "ORTHO"
        cam = bpy.data.objects.new("PreviewCam", cd)
        bpy.context.collection.objects.link(cam)
    cam.data.ortho_scale = height * 1.35
    scene.camera = cam
    yaw = math.radians(yaw_deg)
    cam.location = (8 * math.sin(yaw), -8 * math.cos(yaw), height * 0.5)
    cam.rotation_euler = (math.radians(90), 0, yaw)
    bpy.ops.render.render(write_still=True)
    for t in ad.nla_tracks:
        t.mute = False
    ad.action = None


def build_boss(a, spec):
    c.reset()
    D = spec["dims"]
    arm = build_armature(D)
    b = Builder(arm, spec["palette"], spec["emissive"])
    spec["meshes"](b, D)
    mesh = b.finish(spec["mesh_name"])
    S = dict(spec["style"], tail=bool(D.get("tail")))
    actions = make_clips(arm, mesh, S)
    print("TRIS", c.tri_count(mesh), "BONES", len(arm.data.bones), "CLIPS", sorted(actions))
    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        for clip, frame, yaw in spec["previews"]:
            render(arm, actions[clip], frame, os.path.join(a.preview, "%s_%s_%d_%d.png" % (
                spec["id"], clip, frame, yaw)), yaw, spec["height"])
    c.to_nla(arm, actions)
    c.export(a.out, arm, mesh)
    print("OUT", a.out, os.path.getsize(a.out))
