"""Horde enemy models (docs/design/23-model-standard.md section 8, D-553).

Run under Blender in background mode, never imported by the game:

    /Applications/Blender.app/Contents/MacOS/Blender --background \
        --python tools/models/enemies.py -- --src <Big/glTF dir> --out <dir> [--preview <dir>] [--only <id>]

The sources are the Quaternius "Ultimate Monsters" models (CC0, public/assets/models/enemies/SOURCES.md).
They share one 43-bone rig, 14 clips and one flat-swatch colour atlas. Per model this script:

  * reads each face's colour from the atlas swatch under its UV centre and keeps one flat
    palette-slot material per colour (slot_<hex>, at most MAX_SLOTS): no textures, no UVs (R-27.5);
  * folds the fingers into the hands, drops the unweighted helper bones and renames the joint
    bones to the standard's names (R-27.2);
  * scales the model to its collider (09 section 3.4) and stands it on y = 0 (R-27.1);
  * bakes the six clips of R-27.4 at 30 frames per second with common.bake_clip;
  * builds two skinned meshes on the one skeleton: lod0 and lod1 (R-27.5, 13 section 7.5);
  * measures the walk stride (metres of ground per move cycle) and writes it as the armature's
    custom property strideM, which exports as glTF node extras.

Everything shared with the player build (clip sampling, decimation, sharp edges, export options)
comes from common.py.
"""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
import numpy as np  # noqa: E402
import common as c  # noqa: E402

MAX_SLOTS = 6
LOD0_TRIS = 1500
LOD1_TRIS = 500
MAX_BONES = 40  # MODEL_BONES_ENEMY_MAX
MAX_HEIGHT_OVER_COLLIDER = 1.35
WELD_M = 1e-4  # joins the vertices a UV split doubled (source units, before scaling)

# the standard's joint names (R-27.2) for the monsters' bones
RENAMES = {"Head": "head", "UpperArm.L": "arm_l", "UpperArm.R": "arm_r",
           "UpperLeg.L": "leg_l", "UpperLeg.R": "leg_r"}
# fingers are renamed with a prefix fold_fingers recognises and folds into the hand
FINGERS = {"Index": "index_", "Middle": "middle_", "Pinky": "pinky_", "Thumb": "thumb_"}
# bones whose vertices are not the body's width: arms, hands, and the weapon object
LIMB_PREFIXES = ("Shoulder", "UpperArm", "LowerArm", "Index", "Middle", "Pinky", "Thumb", "index_",
                 "middle_", "pinky_", "thumb_")
BODY_GROUPS = ("Torso", "Abdomen", "Hips", "Body", "UpperLeg", "LowerLeg")

# standard clip -> source action; "move" is per model
CLIP_SOURCES = {"idle": "Idle", "attack": "Punch", "cast": "Weapon", "hit": "HitReact", "death": "Death"}
LOOP = ("idle", "move")


def red_to_gold(rgb):
    """The Gilded Imp: the red body swatch becomes the gold of palette `elite_gold` (slot colour only)."""
    r, g, b = rgb
    return (216, 176, 74) if r > 1.6 * g and r > 1.6 * b else rgb


# id -> source model, move clip, collider (w, h) from render/models/recipes/demons/dims.ts
SPECS = {
    "basic_crawler": {"src": "Orc", "move": "Walk", "w": 0.8, "h": 1.2},
    "fast_skitter": {"src": "Birb", "move": "Run", "w": 0.7, "h": 1.0},
    "tank_bulwark": {"src": "Yeti", "move": "Walk", "w": 1.1, "h": 1.6},
    "ranged_spitter": {"src": "Cactoro", "move": "Walk", "w": 0.8, "h": 1.3},
    "explosive_bloom": {"src": "MushroomKing", "move": "Walk", "w": 0.9, "h": 1.1},
    "treasure_imp": {"src": "Demon", "move": "Run", "w": 0.7, "h": 1.0, "recolour": red_to_gold},
    "elite_alpha": {"src": "Orc_Skull", "move": "Walk", "w": 1.2, "h": 1.8},
    "elite_stormshell": {"src": "BlueDemon", "move": "Walk", "w": 1.2, "h": 1.8},
}


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--src", required=True, help="Ultimate Monsters Big/glTF folder")
    p.add_argument("--out", required=True, help="output folder for the .glb files")
    p.add_argument("--preview", default="", help="optional folder for preview PNGs")
    p.add_argument("--only", default="", help="build one id")
    return p.parse_args(argv)


# ---------------------------------------------------------------- colours


def flatten_colours(mesh_objs, atlas_path, recolour):
    """Give every face its swatch colour as a flat slot material; return {hex: faces}."""
    img = bpy.data.images.load(atlas_path)
    img.colorspace_settings.name = "Non-Color"  # the file's own sRGB values, not linearised ones
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    faces = []  # (object, polygon index, rgb)
    src = {}
    for o in mesh_objs:
        uv = o.data.uv_layers[0].data
        for poly in o.data.polygons:
            u = sum(uv[i].uv[0] for i in poly.loop_indices) / poly.loop_total
            v = sum(uv[i].uv[1] for i in poly.loop_indices) / poly.loop_total
            rgb = px[min(h - 1, max(0, int(v * h))), min(w - 1, max(0, int(u * w))), :3]
            rgb = tuple(int(round(float(x) * 255)) for x in rgb)
            src[rgb] = src.get(rgb, 0) + 1
            faces.append((o, poly.index, recolour(rgb) if recolour else rgb))
    print("SRC", {"%02x%02x%02x" % k: v for k, v in sorted(src.items(), key=lambda kv: -kv[1])})
    count = {}
    for _o, _i, rgb in faces:
        count[rgb] = count.get(rgb, 0) + 1
    # more colours than slots: the rarest folds into its nearest kept colour
    while len(count) > MAX_SLOTS:
        rare = min(count, key=count.get)
        n = count.pop(rare)
        near = min(count, key=lambda k: sum((a - b) ** 2 for a, b in zip(k, rare)))
        count[near] += n
        faces = [(o, i, near if rgb == rare else rgb) for o, i, rgb in faces]
    palette = sorted(count)
    hexes = ["%02x%02x%02x" % rgb for rgb in palette]
    index = {rgb: k for k, rgb in enumerate(palette)}
    for o in mesh_objs:
        o.data.materials.clear()
        for hx in hexes:
            o.data.materials.append(c.slot(hx, "#" + hx))
    for o, i, rgb in faces:
        o.data.polygons[i].material_index = index[rgb]
    bpy.data.images.remove(img)
    return {hx: count[rgb] for hx, rgb in zip(hexes, palette)}


# ---------------------------------------------------------------- bones


def fold_fingers(arm_obj, mesh_objs):
    """Merge the weights of the finger bones into the nearest surviving ancestor, then delete them.

    A monster's hands are mitts at the size they are seen (common.fold_leaves keeps the three
    bones of each finger for the human classes, which the bone cap of an enemy has no room for).
    """
    drop = {}
    for b in arm_obj.data.bones:
        if any(b.name.startswith(f) for f in FINGERS.values()):
            p = b.parent
            while p is not None and p.name in drop:
                p = p.parent
            drop[b.name] = p.name
    for name in list(drop):
        t = drop[name]
        while t in drop:
            t = drop[t]
        drop[name] = t
    for m in mesh_objs:
        names = {g.index: g.name for g in m.vertex_groups}
        for v in m.data.vertices:
            for gi, w in [(g.group, g.weight) for g in v.groups if names.get(g.group) in drop]:
                m.vertex_groups[drop[names[gi]]].add([v.index], w, "ADD")
        for n in drop:
            if n in m.vertex_groups:
                m.vertex_groups.remove(m.vertex_groups[n])
    c.select_only(arm_obj)
    bpy.ops.object.mode_set(mode="EDIT")
    for n in drop:
        if n in arm_obj.data.edit_bones:
            arm_obj.data.edit_bones.remove(arm_obj.data.edit_bones[n])
    bpy.ops.object.mode_set(mode="OBJECT")


def prepare_bones(arm, mesh_obj):
    """Fold fingers into the hands, drop unweighted bones, rename the joints; return the bone count."""
    for b in list(arm.data.bones):
        for old, new in FINGERS.items():
            if b.name.startswith(old):
                b.name = new + b.name[len(old):].replace(".", "_").lower()
                break
    fold_fingers(arm, [mesh_obj])
    weighted = set()
    names = {g.index: g.name for g in mesh_obj.vertex_groups}
    for v in mesh_obj.data.vertices:
        weighted.update(names[g.group] for g in v.groups if g.weight > 0)
    keep = set()
    for b in arm.data.bones:
        if b.name in weighted:
            while b is not None:
                keep.add(b.name)
                b = b.parent
    c.select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in list(arm.data.edit_bones):
        if eb.name not in keep:
            arm.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode="OBJECT")
    for g in list(mesh_obj.vertex_groups):
        if g.name not in keep:
            mesh_obj.vertex_groups.remove(g)
    count = len(arm.data.bones)
    assert count <= MAX_BONES, "%d bones exceed %d" % (count, MAX_BONES)
    return count


def rename_joints(arm, actions):
    for old, new in RENAMES.items():
        arm.data.bones[old].name = new  # the vertex groups follow
    for act in actions:
        for fc in c.fcurves_of(act):
            for old, new in RENAMES.items():
                fc.data_path = fc.data_path.replace('["%s"]' % old, '["%s"]' % new)


# ---------------------------------------------------------------- measuring


def pose_to(arm, act, frame):
    arm.animation_data_create()
    arm.animation_data.action = act
    if len(act.slots):
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def clear_pose(arm):
    """Back to the rest pose (an action set to None leaves the last pose on the bones)."""
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def posed_vertices(mesh_obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = mesh_obj.evaluated_get(dg)
    me = ev.to_mesh()
    pts = [tuple(v.co) for v in me.vertices]
    ev.to_mesh_clear()
    return pts


def idle_extent(arm, body, idle_action):
    """(height, body width) of the body in the first idle frame; the width is the torso and legs only."""
    pose_to(arm, idle_action, 0)
    pts = posed_vertices(body)
    names = {g.index: g.name for g in body.vertex_groups}
    zs = [p[2] for p in pts]
    xs = []
    for v, p in zip(body.data.vertices, pts):
        if not v.groups:
            continue
        top = names[max(v.groups, key=lambda g: g.weight).group]
        if top.startswith(BODY_GROUPS):
            xs.append(p[0])
    arm.animation_data.action = None
    return max(zs) - min(zs), max(xs) - min(xs)


def min_z_over(arm, mesh_obj, act, legs_only):
    """Lowest posed vertex over a clip; `legs_only` skips the long arms, which hang below the feet."""
    names = {g.index: g.name for g in mesh_obj.vertex_groups}
    leg = [v.groups and names[max(v.groups, key=lambda g: g.weight).group] in
           ("Foot.L", "Foot.R", "LowerLeg.L", "LowerLeg.R", "leg_l", "leg_r") for v in mesh_obj.data.vertices]
    n = int(act.frame_range[1]) + 1
    low = 1e9
    for f in range(0, n, 2):
        pose_to(arm, act, f)
        low = min(low, min(p[2] for p, ok in zip(posed_vertices(mesh_obj), leg) if ok or not legs_only))
    arm.animation_data.action = None
    return low


def stride_m(arm, move_action):
    """Metres of ground per move cycle: the planted foot's speed relative to the body times the cycle time."""
    n = int(move_action.frame_range[1]) + 1
    dt = 1.0 / c.OUT_FPS
    speeds = []
    for foot in ("Foot.L", "Foot.R"):
        ys, zs = [], []
        for f in range(n):
            pose_to(arm, move_action, f)
            head = arm.pose.bones[foot].head
            ys.append(head.y)
            zs.append(head.z)
        lo, hi = min(zs), max(zs)
        for k in range(n - 1):
            # the model faces -Y in Blender, so a planted foot slides toward +Y
            if zs[k] <= lo + 0.15 * (hi - lo) + 1e-4 and zs[k + 1] <= lo + 0.15 * (hi - lo) + 1e-4:
                speeds.append((ys[k + 1] - ys[k]) / dt)
    arm.animation_data.action = None
    speeds = sorted(s for s in speeds if s > 0)
    assert speeds, "no planted-foot samples"
    return speeds[len(speeds) // 2] * (n - 1) * dt


# ---------------------------------------------------------------- build


def scale_and_ground(arm, mesh_obj, library, s):
    """Scale the model by `s` about the origin (bones, vertices, clip translations) and stand it on y = 0."""
    for act in library.values():
        for fc in c.fcurves_of(act):
            if fc.data_path.endswith(".location"):
                for kp in fc.keyframe_points:
                    kp.co[1] *= s
                    kp.handle_left[1] *= s
                    kp.handle_right[1] *= s
                fc.update()
    for v in mesh_obj.data.vertices:
        v.co *= s
    c.select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in arm.data.edit_bones:
        eb.head *= s
        eb.tail *= s
    bpy.ops.object.mode_set(mode="OBJECT")
    # the bind pose's lowest vertex is the ground (R-27.1)
    dz = -min(v.co.z for v in mesh_obj.data.vertices)
    for v in mesh_obj.data.vertices:
        v.co.z += dz
    c.select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in arm.data.edit_bones:
        eb.head.z += dz
        eb.tail.z += dz
    bpy.ops.object.mode_set(mode="OBJECT")
    return dz


def make_lod1(lod0):
    lod1 = lod0.copy()
    lod1.data = lod0.data.copy()
    lod1.name = "lod1"
    lod1.data.name = "lod1"
    bpy.context.collection.objects.link(lod1)
    lod1.parent = lod0.parent
    lod1.matrix_parent_inverse = lod0.matrix_parent_inverse.copy()
    c.decimate(lod1, LOD1_TRIS)
    c.mark_sharp(lod1)
    c.limit_weights(lod1)
    return lod1


def export(path, arm, meshes):
    bpy.context.scene.render.fps = c.OUT_FPS
    bpy.context.scene.render.fps_base = 1.0
    bpy.ops.object.select_all(action="DESELECT")
    for o in [arm, *meshes]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_texcoords=False, export_normals=True, export_materials="EXPORT", export_yup=True,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_optimize_animation_size=True,
        export_force_sampling=True, export_frame_step=1, export_skins=True, export_all_influences=False,
        export_def_bones=False, export_meshopt_compression_enable=True, export_extras=True)


def build(a, eid, spec):
    c.reset()
    path = os.path.join(a.src, spec["src"] + ".gltf")
    objs = c.import_gltf(path)
    arm = next(o for o in objs if o.type == "ARMATURE")
    junk = [o for o in objs if o.type == "MESH" and o.name.split(".")[0] == "Icosphere"]
    found = [o for o in objs if o.type == "MESH" and o not in junk]
    c.remove_objects(junk)
    weapons = [o for o in found if o.name.endswith("_Weapon") or "Weapon" in o.name]
    body_objs = [o for o in found if o not in weapons]
    arm.animation_data_create()
    for t in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(t)
    arm.animation_data.action = None
    wanted = {**CLIP_SOURCES, "move": spec["move"]}
    library = {n: bpy.data.actions[n] for n in set(wanted.values())}
    for act in library.values():
        act.use_fake_user = True

    # measure the body in its first idle frame, before anything changes (the weapon is not the body)
    main = c.join(list(body_objs), "measure") if len(body_objs) > 1 else body_objs[0]
    height, width = idle_extent(arm, main, library["Idle"])
    clear_pose(arm)
    bind_height = max(p[2] for p in posed_vertices(main)) - min(p[2] for p in posed_vertices(main))
    h, w = spec["h"], spec["w"]
    # about the collider's height in the idle pose, widened toward the collider's width, and never
    # past 1.35 x the collider's height in the idle or the bind pose
    s = max(h / height, min(w / width, MAX_HEIGHT_OVER_COLLIDER * h / max(height, bind_height)))

    colours = flatten_colours([main, *weapons], os.path.join(a.src, "Atlas_Monsters.png"), spec.get("recolour"))
    mesh = c.join([main, *weapons], "lod0")
    mesh.data.name = "lod0"
    c.adopt([mesh], arm)
    c.strip_uvs_and_attrs(mesh)
    c.select_only(mesh)
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD_M)
    bm.to_mesh(mesh.data)
    bm.free()

    bones = prepare_bones(arm, mesh)
    for act in library.values():
        c.prune_action(act, {b.name for b in arm.data.bones})
    dz = scale_and_ground(arm, mesh, library, s)

    actions = {name: c.bake_clip(arm, name, c.clip_parts(src), library, name in LOOP)
               for name, src in wanted.items()}
    for act in library.values():
        bpy.data.actions.remove(act)
    rename_joints(arm, actions.values())
    c.decimate(mesh, LOD0_TRIS)
    c.weld_seams(mesh)
    c.mark_sharp(mesh)
    c.limit_weights(mesh)
    lod1 = make_lod1(mesh)

    stride = stride_m(arm, actions["move"]) if "Foot.L" in arm.data.bones else None
    arm["strideM"] = float(stride)
    arm["moveClip"] = spec["move"]
    per_clip = {n: round(min_z_over(arm, mesh, act, True), 3) for n, act in actions.items()}
    foot_min = min(per_clip.values())
    hand_min = min(min_z_over(arm, mesh, act, False) for act in actions.values())
    print("CLIPMIN legs", eid, per_clip, "all vertices %.3f" % hand_min)
    bind_min = min(v.co.z for v in mesh.data.vertices)
    zs = [v.co.z for v in mesh.data.vertices]
    xs = [v.co.x for v in mesh.data.vertices]

    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        lod1.hide_render = True
        top = max(zs)
        for clip, frame in (("idle", 1), ("move", 8)):
            for tag, yaw in (("front", 0), ("tq", 40)):
                c.render_preview(arm, actions[clip], frame,
                                 os.path.join(a.preview, "%s_%s_%s.png" % (eid, clip, tag)),
                                 yaw_deg=yaw, size=(480, 560), ortho=max(1.6, top * 1.35), centre_z=top / 2)
        lod1.hide_render = False

    c.to_nla(arm, actions)
    out = os.path.join(a.out, eid + ".glb")
    export(out, arm, [mesh, lod1])
    print("ROW", eid, spec["src"], "tris", c.tri_count(mesh), c.tri_count(lod1), "bones", bones,
          "bytes", os.path.getsize(out), "h %.2f" % (max(zs) - bind_min), "bodyW %.2f" % (width * s),
          "scale %.3f" % s, "bindMinZ %.3f" % bind_min, "clipLegMinZ %.3f" % foot_min,
          "stride %.3f" % stride, "slots", colours)
    verify(arm, mesh, lod1, actions)


def verify(arm, mesh, lod1, actions):
    names = sorted(b.name for b in arm.data.bones)
    left = [arm.data.bones[n].head_local.x for n in ("arm_l", "leg_l")]
    right = [arm.data.bones[n].head_local.x for n in ("arm_r", "leg_r")]
    sums = []
    for o in (mesh, lod1):
        gi = {g.index for g in o.vertex_groups}
        sums.extend(sum(g.weight for g in v.groups if g.group in gi) for v in o.data.vertices)
    print("VERIFY bones", len(names), names)
    print("VERIFY +X left", all(x > 0 for x in left), "-X right", all(x < 0 for x in right),
          "weights sum min/max %.4f %.4f" % (min(sums), max(sums)))
    print("VERIFY clips", {n: int(act.frame_range[1] - act.frame_range[0]) + 1 for n, act in actions.items()})


def main():
    a = parse()
    for eid, spec in SPECS.items():
        if not a.only or a.only == eid:
            build(a, eid, spec)


if __name__ == "__main__":
    main()
