"""The Mage from the owner's Mage sheet: the textured mesh is kept as generated, its hanging arms
are raised into the rig's T-pose and it is bound to the hero skeleton and clips. The staff is a
separate model (mage_staff.py).

blender -b --factory-startup --python tools/models/mage_sheet.py -- --source <textured.glb> --out <mage.glb>
"""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Quaternion, Vector as V  # noqa: E402
import common as c  # noqa: E402
import goddess_kit as kit  # noqa: E402

HEIGHT = 1.80  # to the tip of the hood
ARM_Z = 1.41  # the rig's arms run level at this height
# the sheet's arm hangs from the shoulder: (x, y, z, radius) down the left arm
ARM = [(0.135, -0.040, 1.400, 0.060), (0.200, -0.066, 1.165, 0.080), (0.250, -0.082, 0.985, 0.064),
       (0.268, -0.095, 0.915, 0.050), (0.285, -0.115, 0.815, 0.050)]
WRIST_AT = 3  # index of the wrist in ARM
TEXTURE_PX = 2048
JPEG_QUALITY = 85
FACE_Z, FACE_X = (1.47, 1.67), -0.0035  # the face, which takes no outline
STAFF_AXIS = V((0.2, 0.0, 0.98)).normalized()  # across the palm, the thumb's way
# (time 0..1, upper arm, forearm, staff, chest lean in radians); the character faces -Y, its right is -X.
# Both clips start and end on the idle pose.
STAFF_KEYS = {
    "attack": [  # draw back, thrust the gem at the target, hold
        (0.25, (-0.45, 0.25, -0.85), (-0.25, -0.55, 0.3), (-0.1, -0.6, 0.8), -0.05),
        (0.5, (-0.25, -0.8, -0.45), (-0.05, -1.0, 0.1), (0.0, -1.0, 0.1), 0.18),
        (0.7, (-0.25, -0.8, -0.45), (-0.05, -1.0, 0.1), (0.0, -1.0, 0.1), 0.18),
    ],
    "cast": [  # raise the staff, then level it forward
        (0.3, (-0.45, -0.55, -0.45), (-0.1, -0.45, 0.9), (-0.05, -0.45, 0.9), -0.08),
        (0.55, (-0.3, -0.85, -0.3), (-0.05, -0.95, 0.3), (0.0, -0.95, 0.3), 0.12),
        (0.75, (-0.3, -0.85, -0.3), (-0.05, -0.95, 0.3), (0.0, -0.95, 0.3), 0.12),
    ],
}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--preview", default="")
    return ap.parse_args(argv)


def is_face(p):
    return FACE_Z[0] < p.z < FACE_Z[1] and abs(p.x - FACE_X) < 0.075 and p.y < -0.06


def load_source(path):
    """the textured mesh, stood on the floor at HEIGHT, facing -y"""
    objs = c.import_gltf(path)
    ob = next(o for o in objs if o.type == "MESH")
    bpy.context.view_layer.update()
    ob.data.transform(ob.matrix_world)
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    c.remove_objects([o for o in objs if o is not ob])
    co = [v.co for v in ob.data.vertices]
    low, high = min(p.z for p in co), max(p.z for p in co)
    s = HEIGHT / (high - low)
    feet = [p for p in co if p.z < low + 0.06 / s]
    mid = (min(p.x for p in feet) + max(p.x for p in feet)) / 2
    ob.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-mid, 0, -low)))
    bm = bmesh.new()  # the file splits vertices at every UV seam: collapsing them apart would tear the surface
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def segment_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - a - ab * t).length, t


def arm_of(p):
    """(side, along) for a point of an arm, else None; `along` is metres from the shoulder"""
    s = 1 if p.x >= 0 else -1
    q = V((abs(p.x), p.y, p.z))
    if q.z > 1.44 or q.z < 0.78:
        return None
    run, best = 0.0, None
    for a, b in zip(ARM, ARM[1:]):
        va, vb = V(a[:3]), V(b[:3])
        d, t = segment_dist(q, va, vb)
        radius = a[3] + (b[3] - a[3]) * t
        if d < radius and (best is None or d / radius < best[0]):
            best = (d / radius, run + (vb - va).length * t)
        run += (vb - va).length
    return None if best is None else (s, best[1])


def arm_lengths():
    pts = [V(a[:3]) for a in ARM]
    wrist = sum((b - a).length for a, b in zip(pts[:WRIST_AT], pts[1:WRIST_AT + 1]))
    elbow = (pts[1] - pts[0]).length
    return elbow, wrist


def raise_arms(ob, arms):
    """turn each hanging arm about its shoulder until it runs level along x"""
    shoulder, wrist_pt = V(ARM[0][:3]), V(ARM[WRIST_AT][:3])
    for i, (s, along) in arms.items():
        v = ob.data.vertices[i]
        a = V((s * shoulder.x, shoulder.y, shoulder.z))
        axis = V((s * (wrist_pt.x - shoulder.x), wrist_pt.y - shoulder.y, wrist_pt.z - shoulder.z)).normalized()
        turn = axis.rotation_difference(V((s, 0, 0)))
        t = kit.ramp(along, 0.0, 0.10)
        q = Quaternion().slerp(turn, t)
        v.co = a + V((0, 0, (ARM_Z - shoulder.z) * t)) + q @ (v.co - a)


def joints():
    """left-hand joint positions on this body"""
    shoulder = V(ARM[0][:3])
    elbow = V((kit.ELBOW, ARM[1][1], ARM_Z))
    wrist = V((kit.WRIST, ARM[WRIST_AT][1], ARM_Z))
    out = {
        "arm_l": (shoulder.x, shoulder.y, ARM_Z), "lowerarm_l": tuple(elbow), "hand_l": tuple(wrist),
    }
    for name, pts in kit.finger_joints().items():
        for k in range(3):
            out["%s_0%d_l" % (name, k + 1)] = tuple(pts[k] + V((0, wrist.y, 0)))
    return out


def fit_rig(arm):
    """move the arm joints onto this body; bones keep their direction, so the clips still apply. The legs
    stay as the rig has them: the stride speeds of R-27.10 are measured on those lengths"""
    c.select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    inv = arm.matrix_world.inverted()
    for name, pos in joints().items():
        for side, sx in (("_l", 1), ("_r", -1)):
            bone = arm.data.edit_bones[name[:-2] + side]
            target = inv @ V((sx * pos[0], pos[1], pos[2]))
            delta = target - bone.head
            bone.head, bone.tail = bone.head + delta, bone.tail + delta
    bpy.ops.object.mode_set(mode="OBJECT")


def body_weights(p, arm):
    if arm:
        return kit.weights("arm", p, None, "l" if arm[0] > 0 else "r")
    if p.z > 1.50:
        return kit.weights("head", p, None, "l")
    side = "l" if p.x >= 0 else "r"
    boot = p.z < 0.20 and abs(abs(p.x) - 0.09) < 0.085  # the toes reach well forward of the shin
    if boot or (p.z < 0.50 and abs(abs(p.x) - 0.09) < 0.065 and -0.17 < p.y < 0.06):
        return kit.weights("leg", p, None, side)
    return kit.weights("cloth", p, None, side)


def bind_body(ob, arms, rig):
    groups = {}
    for v in ob.data.vertices:
        for bone, w in body_weights(v.co, arms.get(v.index)).items():
            if w > 0.001:
                if bone not in groups:
                    assert bone in rig.data.bones, bone
                    groups[bone] = ob.vertex_groups.new(name=bone)
                groups[bone].add([v.index], w, "REPLACE")


def free_arms(ob):
    """below the shoulder an arm is free: a face bridging it to the body would stretch into a web"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bridge = []
    for f in bm.faces:
        hits = [arm_of(v.co) for v in f.verts]
        along = [h[1] for h in hits if h]
        if along and len(along) < len(hits) and max(along) > 0.12:
            bridge.append(f)
    bmesh.ops.delete(bm, geom=bridge, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


def one_texture(ob):
    """one material holding the base colour alone, resized: the game's toon shading lights it"""
    nodes = ob.data.materials[0].node_tree.nodes
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    image = bsdf.inputs["Base Color"].links[0].from_node.image
    image.scale(TEXTURE_PX, TEXTURE_PX)
    image.pack()
    mat = bpy.data.materials.new("slot_sheet")
    mat.use_nodes = True
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    out = mat.node_tree.nodes["Principled BSDF"]
    mat.node_tree.links.new(tex.outputs["Color"], out.inputs["Base Color"])
    out.inputs["Metallic"].default_value = 0.0
    out.inputs["Roughness"].default_value = 1.0
    ob.data.materials.clear()
    ob.data.materials.append(mat)


def finish(arm, ob):
    ob.name = ob.data.name = "Mage"
    ob.parent = arm
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.modifiers.clear()
    ob.modifiers.new("Armature", "ARMATURE").object = arm
    c.limit_weights(ob)
    c.drop_degenerate(ob)
    c.mark_sharp(ob)
    flags = np.array([float(is_face(v.co)) for v in ob.data.vertices], dtype=np.float32)
    ob.data.attributes.new(c.NO_OUTLINE, "FLOAT", "POINT").data.foreach_set("value", flags)
    c.bake_outline(ob)
    kit.calm_head(ob)
    settle_outline(ob)
    return ob


def settle_outline(ob, width=c.OUTLINE_WIDTH_M):
    """calm_head's step can turn a hull triangle over: shorten those until none, against positions
    rounded to the millimetre as the file keeps them"""
    me = ob.data
    me.calc_loop_triangles()
    co = [V([round(x, 3) for x in v.co]) for v in me.vertices]
    same = {}
    for i, v in enumerate(me.vertices):
        same.setdefault(tuple(round(x, 4) for x in v.co), []).append(i)
    data = me.attributes["_OUTLINE"].data
    for _round in range(40):
        bad = set()
        for t in me.loop_triangles:
            a, b, d = (co[i] for i in t.vertices)
            surface = (b - a).cross(d - a)
            if surface.length < 2e-5:
                continue
            # the attribute is in glTF's frame (x, z, -y)
            x, y, z = (co[i] + V((w[0], -w[2], w[1])) * width for i in t.vertices for w in [data[i].vector])
            if surface.normalized().dot((y - x).cross(z - x).normalized()) <= 0.1:
                bad.update(tuple(round(x, 4) for x in me.vertices[i].co) for i in t.vertices)
        if not bad:
            break
        for key in bad:
            for i in same[key]:
                data[i].vector = [x * 0.5 for x in data[i].vector]
    print("OUTLINE settled after calm_head, left", len(bad))


def staff_clips(arm, library):
    """the staff hand (hand_r): carried still through every move, gem forward, and driving the attack
    and the cast. STAFF_AXIS is the staff's up in that bone's frame (render/models HELD_PROPS)."""
    bones = arm.pose.bones
    arm_bones = ["arm_r"] + [b.name for b in arm.data.bones["arm_r"].children_recursive]
    for pb in bones:
        pb.rotation_mode = "QUATERNION"
    arm.animation_data_create()

    def use(action):
        arm.animation_data.action = action
        if action is not None and len(action.slots):
            arm.animation_data.action_slot = action.slots[0]

    def basis(pb):
        return pb.location.copy(), pb.rotation_quaternion.copy(), pb.scale.copy()

    def put(pose):
        for name, (loc, rot, scale) in pose.items():
            pb = bones[name]
            pb.location, pb.rotation_quaternion, pb.scale = loc, rot, scale
        bpy.context.view_layer.update()

    def key(names, frame):
        for name in names:
            for path in ("location", "rotation_quaternion", "scale"):
                bones[name].keyframe_insert(path, frame=frame)

    def turn(name, rotation):
        """turn a posed bone in armature space about its own head"""
        pb = bones[name]
        head = Matrix.Translation(pb.matrix.translation)
        pb.matrix = head @ rotation.to_matrix().to_4x4() @ head.inverted() @ pb.matrix
        bpy.context.view_layer.update()

    def staff_dir():
        return (bones["hand_r"].matrix.to_3x3() @ STAFF_AXIS).normalized()

    use(library["idle"])
    bpy.context.scene.frame_set(int(library["idle"].frame_range[0]))
    bpy.context.view_layer.update()
    idle = {pb.name: basis(pb) for pb in bones}
    use(None)
    put(idle)
    rest = [bones["arm_r"].matrix.col[1].xyz.normalized(), bones["lowerarm_r"].matrix.col[1].xyz.normalized(),
            staff_dir(), 0.0]

    # carried: the arm keeps its idle pose, so the gem stays forward through the whole stride
    for name, action in library.items():
        if name in ("attack", "cast", "death"):
            continue
        bag = action.layers[0].strips[0].channelbag(action.slots[0])
        for curve in list(bag.fcurves):
            if any(curve.data_path.startswith('pose.bones["%s"]' % b) for b in arm_bones):
                bag.fcurves.remove(curve)
        use(action)
        put({n: idle[n] for n in arm_bones})
        key(arm_bones, int(action.frame_range[0]))
        use(None)

    for name, keys in STAFF_KEYS.items():
        last = int(round(library[name].frame_range[1]))
        track = [(0.0, rest)] + [(t, [V(a).normalized(), V(b).normalized(), V(s).normalized(), lean])
                                 for t, a, b, s, lean in keys] + [(1.0, rest)]
        poses = []
        for frame in range(last + 1):
            t = frame / last
            i = next(i for i in range(len(track) - 1) if t <= track[i + 1][0])
            (t0, p0), (t1, p1) = track[i], track[i + 1]
            u = (t - t0) / (t1 - t0)
            u = u * u * (3 - 2 * u)
            upper, fore, staff = (p0[k].lerp(p1[k], u).normalized() for k in range(3))
            put(idle)
            # +X turns the chest down toward the front (-Y)
            turn("spine_02", Quaternion((1, 0, 0), p0[3] + (p1[3] - p0[3]) * u))
            turn("arm_r", bones["arm_r"].matrix.col[1].xyz.rotation_difference(upper))
            turn("lowerarm_r", bones["lowerarm_r"].matrix.col[1].xyz.rotation_difference(fore))
            turn("hand_r", staff_dir().rotation_difference(staff))
            poses.append({pb.name: basis(pb) for pb in bones})
        bpy.data.actions.remove(library[name])
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        use(action)
        for frame, pose in enumerate(poses):
            for n, (loc, rot, scale) in pose.items():
                pb = bones[n]
                pb.location, pb.rotation_quaternion, pb.scale = loc, rot, scale
            key(list(pose) if frame in (0, last) else arm_bones + ["spine_02"], frame)
        use(None)
        library[name] = action


def preview(arm, actions, folder):
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light, scene.display.shading.color_type = "FLAT", "TEXTURE"
    scene.view_settings.view_transform = "Standard"
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    eye = bpy.data.objects.new("c", cam)
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.film_transparent = False
    shots = [("idle", 1, 0), ("idle", 1, 90), ("idle", 1, 180), ("idle", 1, 35), ("move", 8, 90), ("cast", 8, 0),
             ("attack", 6, 60), ("death", 70, 40)]
    views = [(c_, f, y, 2.4, 1.0, "%s_%d_%d" % (c_, f, y)) for c_, f, y in shots]
    views.append(("idle", 1, 0, 0.45, 1.56, "face"))
    arm.animation_data_create()
    for clip, frame, yaw, ortho, z, name in views:
        action = actions[clip]
        arm.animation_data.action = action
        if len(action.slots):
            arm.animation_data.action_slot = action.slots[0]
        scene.frame_set(frame)
        cam.ortho_scale = ortho
        eye.location = (4 * math.sin(math.radians(yaw)), -4 * math.cos(math.radians(yaw)), z)
        eye.rotation_euler = (math.pi / 2, 0, math.radians(yaw))
        scene.render.resolution_x, scene.render.resolution_y = (480, 480) if name == "face" else (480, 640)
        scene.render.filepath = os.path.join(os.path.abspath(folder), name + ".png")
        bpy.ops.render.render(write_still=True)
    arm.animation_data.action = None


def export(path, arm, mesh):
    bpy.context.scene.render.fps, bpy.context.scene.render.fps_base = c.OUT_FPS, 1.0
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_texcoords=True,
        export_normals=True, export_materials="EXPORT", export_image_format="JPEG",
        export_jpeg_quality=JPEG_QUALITY, export_yup=True, export_animations=True,
        export_animation_mode="NLA_TRACKS", export_optimize_animation_size=True, export_force_sampling=True,
        export_frame_step=1, export_skins=True, export_all_influences=False, export_def_bones=False,
        export_attributes=True, export_meshopt_compression_enable=True)
    c.prune_static_channels(path)


def build():
    a = args()
    c.reset()
    kit.PARTS.clear()
    c.RENAMES = {}
    elbow, wrist = arm_lengths()
    kit.ELBOW, kit.WRIST = ARM[0][0] + elbow, ARM[0][0] + wrist
    arm, library = kit.load_rig("goddess_rig.glb")
    fit_rig(arm)
    for old in list(bpy.data.materials):
        bpy.data.materials.remove(old)

    body = load_source(a.source)
    one_texture(body)
    free_arms(body)
    arms = {v.index: hit for v in body.data.vertices if (hit := arm_of(v.co))}
    raise_arms(body, arms)
    bind_body(body, arms, arm)

    staff_clips(arm, library)
    actions = {name: c.bake_clip(arm, name, [(name, 0, None)], library, name in c.LOOP_CLIPS) for name in library}
    for act in library.values():
        bpy.data.actions.remove(act)
    mesh = finish(arm, body)
    print("TRIS", c.tri_count(mesh), "BONES", len(arm.data.bones))
    if a.preview:
        preview(arm, actions, a.preview)
    c.to_nla(arm, actions)
    export(a.out, arm, mesh)
    print("OUT", a.out, os.path.getsize(a.out))


build()
