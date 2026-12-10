"""Shared pipeline of the boss models (docs/design/23-model-standard.md section 8).

Run by a boss script under Blender in background mode, never imported by the game:

    /Applications/Blender.app/Contents/MacOS/Blender --background \
        --python tools/models/bosses/guardian_rootbeast.py -- --out <glb> [--preview <dir>]

Everything is original: the meshes are built from numbers with the shared shape kit (kit.py), organic
masses fused by voxel remesh and hard details laid on them, in at most four palette tokens; the
skeleton is generated from a table of points and the clips are authored from poses. No pack is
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
import kit as k  # noqa: E402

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
    """The boss's meshes: organic masses fused by voxel remesh with weights blended between the bones
    (kit.Sculpt), and hard details (horns, plates, thorns, ridges) laid on their surface. One slot
    per palette token; `glow` names the tokens that emit."""

    def __init__(self, arm, tokens, glow=()):
        self.arm = arm
        self.P = {t: k.slot(t, 1.0 if t in glow else 0.0) for t in tokens}
        self.objs = []
        self.surface = None

    def fuse(self, sculpt, token, voxel, triangles, smooth=2, blend=0.12, rough=0.0, seed=1, surface=False):
        """Build a sculpt in `token`; `rough` breaks it into bark or stone facets. With `surface` the
        later details are placed and weighted from it."""
        obj = sculpt.build("fused%d" % len(self.objs), self.arm, self.P[token], voxel, triangles, smooth, blend)
        if rough > 0:
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            k.roughen(bm, rough, seed)
            bm.to_mesh(obj.data)
            bm.free()
        self.objs.append(obj)
        if surface:
            self.surface = k.Surface(obj)
        return obj

    def add(self, bm, token, bone=None, at=None):
        """A detail in `token`, following one bone, a weight table, or the surface at `at`."""
        obj = k.obj_from_bm(bm, "part%d" % len(self.objs), self.P[token])
        if isinstance(bone, dict):
            weights = bone
        elif bone:
            weights = {bone: 1.0}
        else:
            weights = self.surface.weights_at(at)
        k.weight(obj, self.arm, weights)
        self.objs.append(obj)
        return obj

    def radial(self, centre, direction):
        """(point, normal) where a ray from inside a mass at `centre` leaves it toward `direction`, or
        None when it meets nothing within the mass."""
        return self.surface.cast(centre, direction)

    def ridges(self, a, b, count, radius, token, bone, phase=0.0, steps=7, jag=0.025, twist=0.7, seed=3, lift=0.3):
        """Raised cords of bark along the limb from `a` to `b`, laid on its surface all round."""
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        rng = k.Rand(seed)
        for i in range(count):
            angle = phase + 2 * math.pi * i / count
            points, radii = [], []
            for j in range(steps):
                t = j / (steps - 1)
                turn = angle + twist * (t - 0.5) + rng(-jag, jag) * 3
                out = u * math.cos(turn) + v * math.sin(turn)
                hit = self.radial(a.lerp(b, 0.04 + 0.92 * t), out)
                if hit is None or (hit[0] - a.lerp(b, t)).length > (b - a).length:
                    continue
                points.append(hit[0] + out * radius * lift)
                radii.append(radius * (0.25 + 0.75 * math.sin(math.pi * (0.1 + 0.8 * t))))
            if len(points) >= 2:
                radii[0] = radii[-1] = 0.0
                self.add(k.bm_tube(points, radii, 5), token, bone)

    def vein(self, points, toward, radius, token, bone=None, lift=0.5):
        """A glowing crack: a thin jagged cord pressed onto the surface seen from `toward`."""
        on = []
        for p in points:
            co, normal = self.surface.toward(p, toward)
            on.append(co + normal * radius * lift)
        radii = [radius] * len(on)
        radii[0] = radii[-1] = 0.0
        self.add(k.bm_tube(on, radii, 4), token, bone, at=on[len(on) // 2])

    def finish(self, name):
        mesh = k.join(self.objs, name)
        for mod in list(mesh.modifiers):
            mesh.modifiers.remove(mod)
        k.bind(mesh, self.arm)
        bm = bmesh.new()
        bm.from_mesh(mesh.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(mesh.data)
        bm.free()
        c.limit_weights(mesh)
        k.canonical(mesh, sharp=False)
        c.strip_uvs_and_attrs(mesh)
        for me in [x for x in bpy.data.meshes if x.users == 0]:
            bpy.data.meshes.remove(me)
        mesh.data.name = name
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
    b = Builder(arm, spec["tokens"], spec["glow"])
    spec["meshes"](b, D)
    mesh = b.finish(spec["mesh_name"])
    assert len(k.used_slots(mesh)) <= 4, "a boss has at most four materials (09 section 11.3)"
    scale = spec.get("scale", 1.0)  # the drawn size on the size ladder; parts are laid out at 1
    if scale != 1.0:
        mesh.data.transform(Matrix.Scale(scale, 4))
        arm.data.transform(Matrix.Scale(scale, 4))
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
