"""Shared pipeline of the human player-class models (docs/design/23-model-standard.md §8).

Run by a class script under Blender in background mode, never imported by the game:

    /Applications/Blender.app/Contents/MacOS/Blender --background \
        --python tools/models/warrior.py -- --base <dir> --outfits <dir> --ual <file> --out <glb>

The sources are three CC0 packs by Quaternius (see public/assets/models/SOURCES.md): the
Universal Base Characters and the Modular Character Outfits (both [Standard]) and the Universal
Animation Library ([Standard], UAL1_Standard.glb). All three share one 65-bone humanoid rig.
The script combines them into one skinned mesh and applies the model standard:

  * bones: fingers and leaf bones dropped; the joint bones are renamed to the standard's names
    (head, arm_l, arm_r, leg_l, leg_r); animation tracks are renamed to match;
  * clips: idle, move, attack, cast, hit, death, taken from the library or authored here;
  * materials: no textures; one flat colour per palette slot (slot_<name>);
  * triangles: decimated to the player budget (R-27.5, 09 section 11.3);
  * export: one .glb, meshopt-compressed.
"""

import argparse
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- arguments


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--base", required=True, help="Universal Base Characters [Standard] folder")
    p.add_argument("--outfits", required=True, help="Modular Character Outfits [Standard] folder")
    p.add_argument("--ual", required=True, help="UAL1_Standard.glb")
    p.add_argument("--out", required=True, help="output .glb")
    p.add_argument("--weapons", required=True, help="Medieval Weapons folder (holds FBX/)")
    p.add_argument("--preview", default="", help="optional folder for preview PNGs")
    return p.parse_args(argv)


def base_gltf(root, name):
    return os.path.join(root, "Base Characters", "Godot - UE", name)


def outfit_gltf(root, name):
    return os.path.join(root, "Exports", "glTF (Godot-Unreal)", "Outfits", name)


def hair_gltf(root, name):
    return os.path.join(root, "Hairstyles", "Rigged to Head Bone", "glTF (Godot -Unreal)", name)


# ---------------------------------------------------------------- palette (09 section 10.8 style)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


MATERIAL_CACHE = {}


def slot(name, color, emission=0.0):
    """One flat-colour material per palette slot; the name is the slot, the colour is the palette entry."""
    key = (name, color, emission)
    if key in MATERIAL_CACHE:
        return MATERIAL_CACHE[key]
    m = bpy.data.materials.new("slot_" + name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    rgba = hex_linear(color)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 0.0
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = emission
    m.diffuse_color = rgba
    MATERIAL_CACHE[key] = m
    return m


# ---------------------------------------------------------------- import helpers


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATERIAL_CACHE.clear()


def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def remove_objects(objs):
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


def meshes(objs):
    return [o for o in objs if o.type == "MESH" and o.name.split(".")[0] != "Icosphere"]


def adopt(mesh_objs, arm):
    """Skin imported meshes to `arm` (all packs share the rig and sit at the origin)."""
    for m in mesh_objs:
        for mod in m.modifiers:
            if mod.type == "ARMATURE":
                mod.object = arm
        m.parent = arm
        m.matrix_parent_inverse = Matrix.Identity(4)


def load_clips(ual_path, wanted):
    """Import the animation library; keep one action per standard clip ({standard: library})."""
    objs = import_gltf(ual_path)
    kept = {}
    for std_name, lib_name in wanted.items():
        act = bpy.data.actions[lib_name].copy()
        act.use_fake_user = True
        kept[std_name] = act
    for act in list(bpy.data.actions):
        if act not in kept.values():
            bpy.data.actions.remove(act)
    remove_objects(objs)
    return kept


# ---------------------------------------------------------------- geometry helpers


def select_only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def keep_head(obj, arm_bones=("Head", "neck_01"), min_weight=0.5):
    """Delete everything of a body mesh that is not head and neck (the outfit covers the rest)."""
    groups = {g.index for g in obj.vertex_groups if g.name in arm_bones}
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    layer = bm.verts.layers.deform.verify()
    drop = [
        v for v in bm.verts
        if sum(w for gi, w in v[layer].items() if gi in groups) < min_weight
    ]
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()


def scale_about_center(obj, factor):
    """Grow a piece about its own centre (heavier armour on the same rig)."""
    me = obj.data
    n = len(me.vertices)
    center = sum((v.co for v in me.vertices), Vector()) / n
    for v in me.vertices:
        v.co = center + (v.co - center) * factor


def tint_by_bones(obj, bones, material):
    """Give the faces mostly weighted to `bones` (after folding, the hands) their own material."""
    me = obj.data
    me.materials.append(material)
    idx = len(me.materials) - 1
    gi = {g.index for g in obj.vertex_groups if g.name in bones}
    heavy = [sum(w.weight for w in v.groups if w.group in gi) >= 0.5 for v in me.vertices]
    for poly in me.polygons:
        if sum(heavy[v] for v in poly.vertices) * 2 >= len(poly.vertices):
            poly.material_index = idx


def fold_fingers_and_leaves(arm_obj, mesh_objs):
    """Merge finger and leaf-bone weights into their parent bone, then delete those bones."""
    bones = arm_obj.data.bones
    drop = {}
    for b in bones:
        n = b.name
        if n.endswith("_leaf_l") or n.endswith("_leaf_r") or any(
            n.startswith(f) for f in ("index_", "middle_", "ring_", "pinky_", "thumb_")
        ):
            p = b.parent
            while p is not None and p.name in drop:
                p = p.parent
            drop[n] = p.name
    for name in list(drop):
        # the parent may itself be dropped: resolve to the first surviving ancestor
        t = drop[name]
        while t in drop:
            t = drop[t]
        drop[name] = t
    for m in mesh_objs:
        names = {g.index: g.name for g in m.vertex_groups}
        for v in m.data.vertices:
            moves = [(g.group, g.weight) for g in v.groups if names.get(g.group) in drop]
            for gi, w in moves:
                dest = m.vertex_groups[drop[names[gi]]]
                dest.add([v.index], w, "ADD")
        for n in drop:
            if n in m.vertex_groups:
                m.vertex_groups.remove(m.vertex_groups[n])
    select_only(arm_obj)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_obj.data.edit_bones
    for n in drop:
        if n in eb:
            eb.remove(eb[n])
    bpy.ops.object.mode_set(mode="OBJECT")
    return set(drop)


# the standard's joint names (R-27.2) for the library's bones
RENAMES = {
    "Head": "head",
    "upperarm_l": "arm_l",
    "upperarm_r": "arm_r",
    "thigh_l": "leg_l",
    "thigh_r": "leg_r",
}


def rename_bones(arm_obj, mesh_objs, actions):
    for old, new in RENAMES.items():
        arm_obj.data.bones[old].name = new  # also renames the matching vertex groups
    for act in actions:
        for fc in fcurves_of(act):
            for old, new in RENAMES.items():
                fc.data_path = fc.data_path.replace('["%s"]' % old, '["%s"]' % new)


def fcurves_of(action):
    out = []
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                out.extend(bag.fcurves)
    return out


def prune_action(action, bone_names):
    """Drop the tracks of bones the skeleton no longer has."""
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in list(bag.fcurves):
                    if fc.data_path.startswith("pose.bones["):
                        bone = fc.data_path.split('"')[1]
                        if bone not in bone_names:
                            bag.fcurves.remove(fc)


# ---------------------------------------------------------------- decimation


def tri_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def decimate(obj, target):
    """Collapse-decimate `obj` to about `target` triangles; vertex groups survive."""
    n = tri_count(obj)
    if n <= target:
        return n
    mod = obj.modifiers.new("dec", "DECIMATE")
    mod.ratio = max(0.02, target / n)
    mod.use_collapse_triangulate = True
    select_only(obj)
    with bpy.context.temp_override(object=obj, active_object=obj):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return tri_count(obj)


def mirror_copy(obj, name):
    """A copy of `obj` mirrored across x = 0, its left/right vertex groups swapped."""
    me = obj.data.copy()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.scale(bm, vec=Vector((-1, 1, 1)), verts=bm.verts)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    new = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(new)
    for g in obj.vertex_groups:
        n = g.name
        swapped = n[:-2] + ("_r" if n.endswith("_l") else "_l") if n.endswith(("_l", "_r")) else n
        new.vertex_groups.new(name=swapped)
    names = {g.index: g.name for g in obj.vertex_groups}
    for v in obj.data.vertices:
        for g in v.groups:
            n = names[g.group]
            sn = n[:-2] + ("_r" if n.endswith("_l") else "_l") if n.endswith(("_l", "_r")) else n
            new.vertex_groups[sn].add([v.index], g.weight, "REPLACE")
    for mod in obj.modifiers:
        m2 = new.modifiers.new(mod.name, mod.type)
        if mod.type == "ARMATURE":
            m2.object = mod.object
    new.parent = obj.parent
    new.matrix_parent_inverse = Matrix.Identity(4)
    return new


# ---------------------------------------------------------------- primitives for props


def local_xf(arm, bone, loc=(0, 0, 0), rot=(0, 0, 0)):
    """Armature-space transform of a point `loc` and turn `rot` (radians) in `bone`'s own frame.

    A bone's frame has Y along the bone, Z toward the character's front (Blender -Y) and X
    sideways. Props are authored in these frames so they follow the bone in every clip.
    """
    from mathutils import Euler
    return arm.data.bones[bone].matrix_local @ Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()


def prim(kind, name, xf, size, mat, bone, arm, seg=8, bell_top=0.55, weights=None):
    """A low-poly prop part placed by `xf` (armature space), fully weighted to `bone`.

    `dome` is the upper half of a sphere (open below): a helm shell. Cylinders and cones run
    along the part's own Z.
    """
    bm = bmesh.new()
    if kind == "box":
        bmesh.ops.create_cube(bm, size=1.0)
    elif kind == "cyl":
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=0.5, radius2=0.5, depth=1.0)
    elif kind == "cone":
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=0.5, radius2=0.0, depth=1.0)
    elif kind == "bell":  # an open flared skirt: wide at the bottom (z -0.5), narrow at the top
        bmesh.ops.create_cone(bm, cap_ends=False, segments=seg, radius1=0.5, radius2=0.5 * bell_top, depth=1.0)
    elif kind == "sphere":
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(3, seg // 2), radius=0.5)
    elif kind == "dome":
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(3, seg // 2), radius=0.5)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context="VERTS")
    else:
        raise ValueError(kind)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    me.materials.append(mat)
    if weights is None:
        vg = obj.vertex_groups.new(name=bone)
        vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
    else:  # weights(vertex_position) -> {bone: weight}
        groups = {}
        for v in me.vertices:
            for b, w in weights(v.co).items():
                if w > 0.001:
                    groups.setdefault(b, obj.vertex_groups.new(name=b) if b not in obj.vertex_groups else obj.vertex_groups[b]).add([v.index], w, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)
    return obj


# ---------------------------------------------------------------- imported weapon props (CC0 pack)

# the pack's material names -> palette slots (a class palette names each slot)
WEAPON_SLOTS = {
    "Steel": "metal", "LightSteel": "metal", "DarkSteel": "metal_dark", "Gold": "gold",
    "LightWood": "wood", "DarkWood": "leather", "White": "metal", "Red": "cloth_a",
}


def weapon_gltf_dir(root):
    return os.path.join(root, "FBX")


def import_weapon(root, name, P, tris, along, length_m):
    """Import `FBX/<name>.fbx` (Quaternius Medieval Weapons, CC0), paint it with the class
    palette, decimate it and scale it so its extent along axis `along` (0, 1 or 2) is `length_m`.
    The object keeps the pack's axes; attach_weapon() places it."""
    objs = import_fbx(os.path.join(weapon_gltf_dir(root), name + ".fbx"))
    found = [o for o in objs if o.type == "MESH"]
    obj = join(found, name) if len(found) > 1 else found[0]
    select_only(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = obj.data
    for i, m in enumerate(me.materials):
        me.materials[i] = P[WEAPON_SLOTS[m.name.split(".")[0]]]
    decimate(obj, tris)
    scale = length_m / obj.dimensions[along]
    me.transform(Matrix.Scale(scale, 4))
    me.update()
    return obj


def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def attach_weapon(obj, arm, bone, xf):
    """Place a prop by `xf` (armature space, applied to its vertices) and skin it to `bone`."""
    obj.data.transform(xf)
    obj.data.update()
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    obj.modifiers.clear()
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    obj.parent = arm
    obj.matrix_world = Matrix.Identity(4)
    obj.matrix_parent_inverse = Matrix.Identity(4)
    return obj


def axes(x, y, z):
    """A 4x4 whose columns are the images of the prop's X, Y and Z axes."""
    return Matrix(((x[0], y[0], z[0], 0), (x[1], y[1], z[1], 0), (x[2], y[2], z[2], 0), (0, 0, 0, 1)))


def bone_pos(arm, name, tail=False):
    b = arm.data.bones[name]
    return Vector(b.tail_local if tail else b.head_local)


# ---------------------------------------------------------------- join, export


def join(objs, name):
    select_only(objs[0])
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    return out


def strip_uvs_and_attrs(obj):
    me = obj.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    # one smooth shading, normals from the faces
    for p in me.polygons:
        p.use_smooth = True


def limit_weights(obj, count=4):
    select_only(obj)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=count)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)


def to_nla(arm_obj, actions):
    """One NLA track per clip, named by the standard's clip name (exported as that animation)."""
    arm_obj.animation_data_create()
    ad = arm_obj.animation_data
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    ad.action = None
    for name, act in actions.items():
        act.name = name
        track = ad.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(act.frame_range[0]), act)
        strip.name = name


def export(path, arm_obj, mesh_obj):
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
        export_yup=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_optimize_animation_size=True,
        export_force_sampling=True,
        export_frame_step=1,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        export_meshopt_compression_enable=True,
    )


# ---------------------------------------------------------------- icons and previews


def render_icon(arm_obj, action, path, size=128, yaw_deg=25.0):
    """A transparent head-and-shoulders still of the posed character: the camp roster icon."""
    scene = bpy.context.scene
    scene.render.film_transparent = True
    render_preview(arm_obj, action, 1, path, yaw_deg=yaw_deg, size=(size, size), ortho=0.95, centre_z=1.38)
    scene.render.film_transparent = False


# ---------------------------------------------------------------- previews (not part of the export)


def render_preview(arm_obj, action, frame, path, yaw_deg=0.0, size=(480, 640), ortho=2.6, centre_z=1.0):
    """Workbench render of the posed character, to check the build by eye."""
    import mathutils
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.light = "STUDIO"
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = path
    scene.world = scene.world or bpy.data.worlds.new("w")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    if action is not None and hasattr(action, "slots") and len(action.slots):
        arm_obj.animation_data.action_slot = action.slots[0]
    for t in arm_obj.animation_data.nla_tracks:
        t.mute = True
    scene.frame_set(frame + 1)
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    cam = bpy.data.objects.get("PreviewCam")
    if cam is None:
        cd = bpy.data.cameras.new("PreviewCam")
        cd.type = "ORTHO"
        cd.ortho_scale = ortho
        cam = bpy.data.objects.new("PreviewCam", cd)
        bpy.context.collection.objects.link(cam)
    scene.camera = cam
    yaw = math.radians(yaw_deg)
    cam.data.ortho_scale = ortho
    cam.location = (4.0 * math.sin(yaw), -4.0 * math.cos(yaw), centre_z)
    cam.rotation_euler = (math.radians(90), 0, yaw)
    bpy.ops.render.render(write_still=True)
    for t in arm_obj.animation_data.nla_tracks:
        t.mute = False
    arm_obj.animation_data.action = None


# ---------------------------------------------------------------- the class build


def paint(obj, rules, default):
    """Give every material slot of `obj` its palette slot (`rules` by source material name)."""
    me = obj.data
    for i, m in enumerate(me.materials):
        me.materials[i] = rules.get(m.name if m else "", default)


def build_class(a, spec):
    """Build, preview and export one class from `spec` (see warrior.py for the fields)."""
    reset()
    P = {k: slot(k, v) for k, v in spec["palette"].items()}
    actions = load_clips(a.ual, spec["clips"])

    base = import_gltf(base_gltf(a.base, spec["body"]))
    arm = next(o for o in base if o.type == "ARMATURE")
    found = meshes(base)
    head = next(o for o in found if o.name.startswith(spec["body_prefix"]))
    eyes = next(o for o in found if o.name.startswith("Eyes"))
    brows = next(o for o in found if o.name.startswith("Eyebrows"))
    keep_head(head)
    parts = {"head": (head, spec["head_budget"], {}, "skin"),
             "eyes": (eyes, 150, {}, "eye"), "brows": (brows, 120, {}, spec.get("brow", "leather"))}
    junk = [o for o in found if o not in (head, eyes, brows)]

    if spec.get("hair"):
        hair = import_gltf(hair_gltf(a.base, spec["hair"]))
        hm = meshes(hair)[0]
        parts["hair"] = (hm, spec.get("hair_budget", 500), {}, "hair")
        junk += [o for o in hair if o.type == "ARMATURE"]

    by_file = {}
    for item in spec["outfit"]:
        by_file.setdefault(item["file"], []).append(item)
    for fname, items in by_file.items():
        objs = import_gltf(outfit_gltf(a.outfits, fname))
        for m in meshes(objs):
            item = next((i for i in items if m.name.startswith(i["mesh"])), None)
            if item is None:
                junk.append(m)
                continue
            parts[m.name] = (m, item["budget"], item.get("rules", {}), item["slot"])
            if item.get("mirror"):
                parts[m.name + "_mirror"] = (None, item["budget"], item.get("rules", {}), item["slot"], m)
        junk += [o for o in objs if o.type == "ARMATURE" or o.name.split(".")[0] == "Icosphere"]

    # mirrored pieces (a single pauldron becomes a pair)
    for key, val in list(parts.items()):
        if val[0] is None:
            parts[key] = (mirror_copy(val[4], key), *val[1:4])
    keep = [v[0] for v in parts.values()]
    doomed = {o.name for o in junk} | {o.name for o in bpy.data.objects if o.name.split(".")[0] == "Icosphere"}
    remove_objects([bpy.data.objects[n] for n in doomed if n in bpy.data.objects and bpy.data.objects[n] not in keep])
    for obj, _b, _r, _s in parts.values():
        if obj.name.split(".")[0] in spec.get("grow", {}):
            scale_about_center(obj, spec["grow"][obj.name.split(".")[0]])
    adopt(keep, arm)
    for obj, _b, rules, slot_name in parts.values():
        paint(obj, {k: P[v] for k, v in rules.items()}, P[slot_name])

    fold_fingers_and_leaves(arm, keep)
    for obj, _b, _r, _s in parts.values():
        for prefix, regions in spec.get("regions", {}).items():
            if obj.name.startswith(prefix):
                for region in regions:
                    tint_by_bones(obj, region["bones"], P[region["slot"]])
    for act in actions.values():
        prune_action(act, {b.name for b in arm.data.bones})
    if "extra_clips" in spec:
        spec["extra_clips"](arm, actions)
    rename_bones(arm, keep, actions.values())
    for obj, budget, _r, _s in parts.values():
        decimate(obj, budget)

    pieces = keep + spec["gear"](arm, P, a)
    mesh = join(pieces, spec["mesh_name"])
    strip_uvs_and_attrs(mesh)
    limit_weights(mesh)
    print("OBJS", [(o.name, o.type) for o in bpy.data.objects if o.type in ("MESH","ARMATURE")])
    print("TRIS", tri_count(mesh), "BONES", len(arm.data.bones))

    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        for clip, frame, yaw in spec.get("previews", (("idle", 1, 0), ("idle", 1, 90), ("attack", 12, 60))):
            render_preview(arm, actions[clip], frame,
                           os.path.join(a.preview, "%s_%s_%d_%d.png" % (spec["id"], clip, frame, yaw)), yaw_deg=yaw)
    render_icon(arm, actions["idle"], os.path.join(os.path.dirname(os.path.abspath(a.out)), spec["id"] + "-icon.png"))
    to_nla(arm, actions)
    export(a.out, arm, mesh)
    print("OUT", a.out, os.path.getsize(a.out))
