"""Shared pipeline of the human player-class models (docs/design/23-model-standard.md §8).

Run by a class script under Blender in background mode, never imported by the game:

    /Applications/Blender.app/Contents/MacOS/Blender --background \
        --python tools/models/warrior.py -- --base <dir> --outfits <dir> --ual <file> --out <glb>

The sources are three CC0 packs by Quaternius (see public/assets/models/SOURCES.md): the
Universal Base Characters and the Modular Character Outfits (both [Standard]) and the Universal
Animation Library ([Standard], UAL1_Standard.glb). All three share one 65-bone humanoid rig.
The script combines them into one skinned mesh and applies the model standard:

  * bones: leaf bones dropped, fingers kept; the joint bones are renamed to the standard's names
    (head, arm_l, arm_r, leg_l, leg_r); animation tracks are renamed to match;
  * clips: idle, move, walk, sprint, jump_start, jump_loop, jump_land, roll, hit, death, attack
    and cast, sampled from the library at its own 30 frames per second (COMMON_CLIPS) or
    authored here;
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

# The angle past which two faces keep a hard edge (mark_sharp): BUILD_SHARP_DEG, R-27.16.
SHARP_DEGREES = 35.0
# The distance within which open-edge vertices of two pieces are merged (weld_seams), metres:
# BUILD_SEAM_WELD_M, R-27.16.
SEAM_WELD_M = 0.004

# The outline width the game draws (PRES_OUTLINE_WIDTH_M) and the radius over which the build
# smooths the outline's directions (BUILD_OUTLINE_SMOOTH_M), metres: R-27.16.
OUTLINE_WIDTH_M = 0.035
OUTLINE_SMOOTH_M = 0.05
# A hull triangle must keep at least this cosine against its surface triangle (BUILD_OUTLINE_MIN_COS).
OUTLINE_MIN_COS = 0.5
# A hull stops at this fraction of the distance to the next part of the model in its way
# (BUILD_OUTLINE_CLEARANCE).
OUTLINE_CLEARANCE = 0.5
# Twice the area, square metres, below which a triangle's normal is lost in the file's position
# rounding and the hull check skips it (BUILD_OUTLINE_SLIVER, R-27.16).
OUTLINE_SLIVER = 4e-5
# The point attribute that marks the vertices of a piece that takes no outline (the eyes and
# eyebrows: a 3.5 cm halo around a 1 cm eye draws over the whole face).
NO_OUTLINE = "_NO_OUTLINE"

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
    """Import the animation library; keep a copy of each library action named in `wanted`."""
    objs = import_gltf(ual_path)
    kept = {}
    for lib_name in wanted:
        act = bpy.data.actions[lib_name].copy()
        act.use_fake_user = True
        kept[lib_name] = act
    for act in list(bpy.data.actions):
        if act not in kept.values():
            bpy.data.actions.remove(act)
    remove_objects(objs)
    return kept


# The library's actions are in scene frames at 24 per second (what the importer makes of the
# file's seconds); the game's clips are baked at the library's own 30 frames per second, so a
# clip's length is a whole number of frames and a loop closes on exactly its first pose
# (R-27.9).
SRC_FPS = 24.0
OUT_FPS = 30
# The largest deviation from the bind pose, per channel, below which a finger bone's channel is
# not written (a quaternion component of 0.02 is about 2.3 degrees): BUILD_FINGER_KEY_TOL, R-27.16.
FINGER_KEY_TOL = 0.02

# Clips every class carries. A value is a library action name (the whole action), or a list of
# (action, first frame, last frame) windows at OUT_FPS, played back to back; a last frame of
# None runs to the action's end. A class spec's "clips" overrides or adds (attack, cast).
COMMON_CLIPS = {
    "idle": "Idle_Loop",
    "move": "Jog_Fwd_Loop",
    "walk": "Walk_Loop",
    "sprint": "Sprint_Loop",
    # the launch and tuck of the jump (the library's start clip holds the tuck afterwards)
    "jump_start": [("Jump_Start", 0, 15)],
    "jump_loop": "Jump_Loop",
    # the landing absorb and the rise out of it
    "jump_land": [("Jump_Land", 0, 15)],
    # the tumble that carries the root: the 26 frames in which the library's roll travels
    "roll": [("Roll", 0, 26)],
    "hit": "Hit_Chest",
    "death": "Death01",
}
LOOP_CLIPS = ("idle", "move", "walk", "sprint", "jump_loop")


def clip_parts(entry):
    """A clips-table value as a list of (action, first frame, last frame)."""
    return [(entry, 0, None)] if isinstance(entry, str) else list(entry)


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


def paint_eyes(obj, texture, P, iris_slot):
    """Give the faces of the source eye mesh their own colours by reading the pack's eye texture.

    The pack draws the eye (lid skin, white, iris, pupil) on one texture. The build keeps no
    texture, so each face takes the palette slot of the texture region its centre falls in:
    `eye_white`, the class's `iris_slot` colour, `eye` (the pupil), and `skin` for the lid.
    """
    img = bpy.data.images.load(texture)
    w, h = img.size
    px = img.pixels[:]

    def kind(u, v):
        i = (min(h - 1, max(0, int(v * h))) * w + min(w - 1, max(0, int(u * w)))) * 4
        r, g, b = px[i], px[i + 1], px[i + 2]
        top = max(r, g, b)
        sat = (top - min(r, g, b)) / top if top > 0 else 0.0
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        if lum < 0.02 or (sat > 0.6 and lum < 0.35):
            return "iris"
        return "white" if lum > 0.55 and sat < 0.35 else "lid"

    # the iris is the dark-and-saturated disc: its centre and radius come from the texture itself
    disc = [(x / w, y / h) for y in range(0, h, 2) for x in range(0, w, 2) if kind(x / w, y / h) == "iris"]
    cx = sum(p[0] for p in disc) / len(disc)
    cy = sum(p[1] for p in disc) / len(disc)
    radius = max(math.hypot(p[0] - cx, p[1] - cy) for p in disc)
    print("EYE texture: iris centre (%.3f, %.3f), radius %.3f from %d samples" % (cx, cy, radius, len(disc)))
    me = obj.data
    layer = me.uv_layers[0].data
    base = len(me.materials)
    for m in (P["eye_white"], P[iris_slot], P["eye"], P["skin"]):
        me.materials.append(m)
    for poly in me.polygons:
        uv = sum((layer[li].uv for li in poly.loop_indices), Vector((0, 0))) / poly.loop_total
        k = kind(uv.x, uv.y)
        if k == "iris":
            d = math.hypot(uv.x - cx, uv.y - cy)
            poly.material_index = base + (2 if d < radius * 0.42 else 1)
        else:
            poly.material_index = base + (0 if k == "white" else 3)
    # the first (single-colour) slot is no longer used
    for i in range(base):
        me.materials[i] = P["eye"]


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


FINGERS = ("index", "middle", "ring", "pinky", "thumb")
# the bones of a hand, both sides: the hand and the three bones of each finger
HAND_BONES = tuple(
    n for side in ("l", "r") for n in ["hand_" + side] + ["%s_%02d_%s" % (f, i, side) for f in FINGERS for i in (1, 2, 3)]
)


def fold_leaves(arm_obj, mesh_objs):
    """Merge the weights of the end-of-chain leaf bones into their parent bone, then delete them.

    The finger bones (three per finger) stay: the hands keep their fingers and bend them with
    the library's clips. A leaf bone is only a marker at a chain's tip and moves nothing.
    """
    bones = arm_obj.data.bones
    drop = {b.name: b.parent.name for b in bones if "_leaf_" in b.name}
    for m in mesh_objs:
        names = {g.index: g.name for g in m.vertex_groups}
        for v in m.data.vertices:
            moves = [(g.group, g.weight) for g in v.groups if names.get(g.group) in drop]
            for gi, w in moves:
                m.vertex_groups[drop[names[gi]]].add([v.index], w, "ADD")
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


def decimate(obj, target, free=None):
    """Collapse-decimate `obj` to about `target` triangles; vertex groups survive.

    With `free` (a set of vertex indices), only those vertices may move: the rest of the mesh,
    and so every face made only of them, is left as it is (Blender's collapse decimator keeps
    a vertex whose group weight is 0).
    """
    n = tri_count(obj)
    if n <= target:
        return n
    mod = obj.modifiers.new("dec", "DECIMATE")
    mod.ratio = max(0.02, target / n)
    mod.use_collapse_triangulate = True
    if free is not None:
        vg = obj.vertex_groups.new(name="_free")
        vg.add(list(range(len(obj.data.vertices))), 0.0, "REPLACE")
        vg.add(sorted(free), 1.0, "REPLACE")
        mod.vertex_group = vg.name
        mod.vertex_group_factor = 1.0
    select_only(obj)
    with bpy.context.temp_override(object=obj, active_object=obj):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if free is not None:
        obj.vertex_groups.remove(obj.vertex_groups["_free"])
    return tri_count(obj)


def hand_region(obj):
    """The vertices of `obj` that belong to a hand or a finger (at least half their weight on one
    of HAND_BONES), and the triangles made only of such vertices."""
    names = {g.index: g.name for g in obj.vertex_groups}
    inside = set()
    for v in obj.data.vertices:
        total = sum(g.weight for g in v.groups) or 1.0
        if sum(g.weight for g in v.groups if names[g.group] in HAND_BONES) / total >= 0.5:
            inside.add(v.index)
    obj.data.calc_loop_triangles()
    tris = sum(1 for t in obj.data.loop_triangles if all(i in inside for i in t.vertices))
    return inside, tris


def decimate_with_hands(obj, rest, hands):
    """Reduce a piece that carries the hands to `rest` triangles outside the hands and `hands`
    inside them (both together), so the fingers are not decimated with the sleeves."""
    inside, hand_tris = hand_region(obj)
    all_verts = set(range(len(obj.data.vertices)))
    # outside the hands first (the hands stay as they are), then the hands (the rest stays)
    decimate(obj, hand_tris + rest, free=all_verts - inside)
    inside, hand_tris = hand_region(obj)
    decimate(obj, tri_count(obj) - hand_tris + hands, free=inside)


def weld_seams(obj, distance=SEAM_WELD_M):
    """Close the cracks between pieces: merge open-edge vertices that lie within `distance`.

    Each piece is decimated on its own, so two pieces cut along one line (the head and the
    collar, a sleeve and a glove, a bodice and a belt) end up with different vertices along it.
    Only vertices on an open edge are merged, so a closed part (an eye, a plate) never moves.
    """
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    border = [v for v in bm.verts if any(len(e.link_faces) == 1 for e in v.link_edges)]
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=border, dist=distance)
    bm.to_mesh(obj.data)
    bm.free()
    print("WELD", obj.name, before, "->", len(obj.data.vertices), "of", len(border), "open-edge vertices")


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
        if bone not in arm.data.bones:
            raise ValueError("%s: bound to %r, which is not a bone of the rig" % (name, bone))
        vg = obj.vertex_groups.new(name=bone)
        vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
    else:  # weights(vertex_position) -> {bone: weight}
        groups = {}
        for v in me.vertices:
            for b, w in weights(v.co).items():
                if w > 0.001:
                    if b not in arm.data.bones:  # a group no bone names exports as a stray bone
                        raise ValueError("%s: weight on %r, which is not a bone of the rig" % (name, b))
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
    clean_imported(obj)
    decimate(obj, tris)
    drop_degenerate(obj)
    assert_sound(obj)
    scale = length_m / obj.dimensions[along]
    me.transform(Matrix.Scale(scale, 4))
    me.update()
    return obj


# The distance within which two vertices of an imported prop are one vertex, in the pack's own
# units (a prop is about 2 units across before it is scaled): BUILD_CLEAN_MERGE, R-27.16.
CLEAN_MERGE = 1e-4
# A face smaller than this (square pack units) is a sliver with no normal: BUILD_CLEAN_MIN_AREA,
# R-27.16.
CLEAN_MIN_AREA = 1e-8


def clean_imported(obj):
    """Make an imported prop one connected, honest surface before it is decimated.

    The pack's meshes carry vertices that sit on top of each other (one per material or shading
    seam), faces with no area and edges shared by more than two faces. The collapse decimator
    treats each coincident vertex as its own boundary, so it tears the seam open and leaves
    duplicate and zero-area faces behind: the hull of such a mesh cannot be drawn (no normal
    on a sliver) and the exporter reports the mesh as not valid. So: merge coincident vertices,
    drop what has no area, and orient the normals outward (R-27.16).
    """
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=CLEAN_MERGE)
    bm.to_mesh(obj.data)
    bm.free()
    drop_degenerate(obj)


def drop_degenerate(obj):
    """Delete faces with no area and faces that repeat another's vertices, then loose vertices
    and orient the normals outward. The decimator can leave both kinds behind."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < CLEAN_MIN_AREA], context="FACES")
    seen = set()
    repeated = []
    for f in bm.faces:
        key = tuple(sorted(v.index for v in f.verts))
        if key in seen:
            repeated.append(f)
        seen.add(key)
    bmesh.ops.delete(bm, geom=repeated, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def sort_faces(obj):
    """Order the faces by material, then by their vertex indices, so a rebuild writes the same
    file: the decimator and the cleaning leave the faces of a prop in an order that varies from
    run to run (R-27.16)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.index_update()
    bm.faces.index_update()
    order = sorted(bm.faces, key=lambda f: (f.material_index, tuple(sorted(v.index for v in f.verts))))
    rank = {f.index: i for i, f in enumerate(order)}
    bm.faces.sort(key=lambda f: rank[f.index])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def assert_sound(obj):
    """Fail the build when a mesh has a face with no area, a repeated face or any problem the
    mesh validator reports: such a mesh draws with torn outlines (R-27.16)."""
    me = obj.data
    me.calc_loop_triangles()
    flat = sum(1 for t in me.loop_triangles if t.area < CLEAN_MIN_AREA * 1e-4)
    seen = set()
    repeated = 0
    for p in me.polygons:
        key = tuple(sorted(p.vertices))
        repeated += key in seen
        seen.add(key)
    if flat or repeated or me.validate(verbose=True):
        raise ValueError("%s: %d zero-area triangles, %d repeated faces (or an invalid mesh)" % (obj.name, flat, repeated))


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
    mark_sharp(obj)


def mark_sharp(obj, degrees=SHARP_DEGREES):
    """Smooth shading with a hard edge wherever two faces meet at more than `degrees`.

    The exporter writes split normals along sharp edges, so a box, a helm or a plate keeps its
    corners while a limb or a robe stays round.
    """
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    limit = math.radians(degrees)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0.0) > limit)
    bm.to_mesh(obj.data)
    bm.free()


def bake_outline(obj, width=OUTLINE_WIDTH_M, radius=OUTLINE_SMOOTH_M, min_cos=OUTLINE_MIN_COS):
    """Write the `_OUTLINE` point attribute: the direction each vertex's outline hull moves along,
    already scaled, so the game's inverted hull cannot fold over itself (R-27.16).

    The game draws an outline by pushing a copy of the mesh out along its normals by `width`.
    That is only a clean shell where the surface is smooth on the scale of `width`; a model with
    fingers, a face and plate edges is not (a triangle a few millimetres across next to its
    neighbour pushed in another direction turns inside out, and the turned triangle is drawn in
    front of the surface as a dark scratch). So the direction is the surface normal averaged over
    `radius` (a low-frequency field, which a fine detail cannot flip), and a vertex whose hull
    triangle would still turn more than acos(`min_cos`) away from its surface triangle has its
    push shortened until none does. Vertices at one position share one direction.
    """
    import numpy as np
    from mathutils.kdtree import KDTree
    me = obj.data
    me.calc_loop_triangles()
    n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(n, 3)
    tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tri)
    tri = tri.reshape(-1, 3)
    # vertices at one position are one hull vertex
    keys = {}
    gid = np.empty(n, dtype=np.int64)
    for i in range(n):
        gid[i] = keys.setdefault(tuple(np.round(co[i] * 1e5).astype(np.int64)), len(keys))
    g = len(keys)
    pos = np.zeros((g, 3))
    pos[gid] = co
    t = gid[tri]
    cross = np.cross(pos[t[:, 1]] - pos[t[:, 0]], pos[t[:, 2]] - pos[t[:, 0]])
    area2 = np.linalg.norm(cross, axis=1)
    ok = area2 > 1e-12
    normal = np.zeros((g, 3))
    for k in range(3):
        np.add.at(normal, t[ok, k], cross[ok] / area2[ok, None] * area2[ok, None])  # area weighted
    unit = normal / np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    # average over `radius`, nearer vertices counting more
    tree = KDTree(g)
    for i in range(g):
        tree.insert(pos[i].tolist(), i)
    tree.balance()
    direction = np.empty((g, 3))
    for i in range(g):
        acc = np.zeros(3)
        for _co, j, dist in tree.find_range(pos[i].tolist(), radius):
            acc += unit[j] * (1.0 - dist / radius)
        norm = np.linalg.norm(acc)
        direction[i] = acc / norm if norm > 1e-9 else unit[i]
    # a hull that would run into another part of the model (a fold of skin, the gap between two
    # fingers, a garment under a plate) is shortened to a fraction of the distance to that part
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    tree_bvh = BVHTree.FromPolygons([Vector(c) for c in co], [tuple(int(i) for i in tr) for tr in tri])
    own = [set() for _ in range(g)]
    for ti, tr in enumerate(gid[tri]):
        for k in tr:
            own[k].add(ti)
    scale = np.ones(g)
    for i in range(g):
        origin = Vector(pos[i]) + Vector(direction[i]) * 1e-5
        heading = Vector(direction[i])
        travelled = 0.0
        for _try in range(4):
            hit = tree_bvh.ray_cast(origin, heading, width * 1.5 - travelled)
            if hit[0] is None:
                break
            if hit[2] not in own[i]:
                scale[i] = min(scale[i], OUTLINE_CLEARANCE * (travelled + hit[3]) / width)
                break
            travelled += hit[3] + 1e-5
            origin = hit[0] + heading * 1e-5
    # shorten the push where a hull triangle still turns away from its surface triangle
    # the file keeps a position as a mantissa of 10 bits under one exponent per vertex (meshopt's
    # exponential filter), about a millimetre near the head, so the check is made on the positions
    # as the file will hold them, rounded either way, and skips a sliver whose normal that
    # rounding loses (OUTLINE_SLIVER, twice its area)
    magnitude = np.maximum(np.abs(pos).max(axis=1), 1e-9)
    step = (2.0 ** (np.floor(np.log2(magnitude)) - 10))[:, None]
    checks = []
    for grid in (np.round(pos / step) * step, np.floor(pos / step) * step):
        flat_cross = np.cross(grid[t[:, 1]] - grid[t[:, 0]], grid[t[:, 2]] - grid[t[:, 0]])
        flat_len = np.linalg.norm(flat_cross, axis=1)
        keep = flat_len >= OUTLINE_SLIVER
        checks.append((grid, t[keep], flat_cross[keep] / flat_len[keep, None]))
    for rounds in range(200):  # a push only ever shortens, and a push of none cannot fold
        bad_ids = []
        for grid, good, flat in checks:
            moved = grid + direction * (scale * width)[:, None]
            c2 = np.cross(moved[good[:, 1]] - moved[good[:, 0]], moved[good[:, 2]] - moved[good[:, 0]])
            l2 = np.linalg.norm(c2, axis=1)
            cos = np.einsum("ij,ij->i", c2, flat) / np.maximum(l2, 1e-12)
            bad = (cos < min_cos) | (l2 < 1e-12)
            if bad.any():
                bad_ids.append(np.unique(good[bad]))
        if not bad_ids:
            break
        scale[np.unique(np.concatenate(bad_ids))] *= 0.7
        scale[scale < 0.05] = 0.0  # a push this short is none (and the check sees it as none)
    else:
        raise ValueError("the outline hull still folds after 200 rounds")
    print("OUTLINE settled in", rounds, "rounds")
    scale[scale < 0.05] = 0.0
    left = 0
    for grid, good, flat in checks:
        moved = grid + direction * (scale * width)[:, None]
        c2 = np.cross(moved[good[:, 1]] - moved[good[:, 0]], moved[good[:, 2]] - moved[good[:, 0]])
        left += int((np.einsum("ij,ij->i", c2, flat) <= 0).sum())
    print("OUTLINE folded hull triangles left (the file's rounding, both ways):", left)
    marked = me.attributes.get(NO_OUTLINE)
    if marked is not None:
        flags = np.empty(n)
        marked.data.foreach_get("value", flags)
        scale[np.unique(gid[flags > 0.5])] = 0.0
        me.attributes.remove(marked)
    print("OUTLINE directions over %d positions; %d shortened, %d removed" % (g, int((scale < 1).sum()), int((scale == 0).sum())))
    attr = me.attributes.get("_OUTLINE") or me.attributes.new("_OUTLINE", "FLOAT_VECTOR", "POINT")
    # the exporter turns positions and normals into glTF's frame (x, z, -y) but writes a custom
    # attribute as it is, so the direction is written already in that frame
    push = direction[gid] * scale[gid, None]
    attr.data.foreach_set("vector", np.stack([push[:, 0], push[:, 2], -push[:, 1]], axis=1).reshape(-1))
    me.update()


def limit_weights(obj, count=4):
    select_only(obj)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=count)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)


# per clip name: the (bone, "translation" | "rotation" | "scale") channels left at the bind pose
STATIC_CHANNELS = {}
GLTF_PATH = {"location": "translation", "rotation_quaternion": "rotation", "scale": "scale"}


def bake_clip(arm_obj, name, parts, library, loop):
    """Sample `parts` of library actions at OUT_FPS into one new action `name`.

    Channels that never leave their rest value are not written. A loop clip's last key is its
    first, so the pose at the end of the clip is the pose at its start (R-27.9).
    """
    scene = bpy.context.scene
    arm_obj.animation_data_create()
    frames = []  # one {bone: (location, quaternion, scale)} per output frame
    for index, (lib_name, first, last) in enumerate(parts):
        act = library[lib_name]
        arm_obj.animation_data.action = act
        if len(act.slots):
            arm_obj.animation_data.action_slot = act.slots[0]
        src0 = act.frame_range[0]
        end = (act.frame_range[1] - src0) / SRC_FPS * OUT_FPS if last is None else last
        last_frame = int(round(end))
        # a window's end frame is the next window's first frame, so it is not repeated
        stop = last_frame if index + 1 < len(parts) else last_frame + 1
        for f in range(first, stop):
            src = src0 + f / OUT_FPS * SRC_FPS
            scene.frame_set(int(math.floor(src)), subframe=src - math.floor(src))
            bpy.context.view_layer.update()
            frames.append({pb.name: (tuple(pb.location), tuple(pb.rotation_quaternion), tuple(pb.scale))
                           for pb in arm_obj.pose.bones})
    arm_obj.animation_data.action = None
    if loop:
        frames[-1] = frames[0]
    # one hemisphere per bone, so linear sampling never turns the long way round
    for bone in frames[0]:
        prev = frames[0][bone][1]
        for fr in frames[1:]:
            loc, quat, scl = fr[bone]
            if sum(a * b for a, b in zip(prev, quat)) < 0:
                quat = tuple(-v for v in quat)
                fr[bone] = (loc, quat, scl)
            prev = quat

    static = STATIC_CHANNELS.setdefault(name, set())
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    slot = act.slots.new("OBJECT", arm_obj.name)
    bag = act.layers.new("Layer").strips.new(type="KEYFRAME").channelbag(slot, ensure=True)
    rest = {"location": (0.0, 0.0, 0.0), "rotation_quaternion": (1.0, 0.0, 0.0, 0.0), "scale": (1.0, 1.0, 1.0)}
    for bone in frames[0]:
        # a finger that never turns by more than FINGER_KEY_TOL stays at its bind pose: the file
        # keeps the finger motion that reads and not the sub-degree wobble of every finger
        tol = FINGER_KEY_TOL if bone in HAND_BONES and not bone.startswith("hand_") else 1e-5
        for slot_i, prop in enumerate(("location", "rotation_quaternion", "scale")):
            width = len(rest[prop])
            if max(abs(fr[bone][slot_i][k] - rest[prop][k]) for fr in frames for k in range(width)) < tol:
                static.add((bone, GLTF_PATH[prop]))
                continue
            wrote = False
            for k in range(width):
                values = [fr[bone][slot_i][k] for fr in frames]
                if all(abs(v - rest[prop][k]) < 1e-5 for v in values):
                    continue
                wrote = True
                fc = bag.fcurves.new('pose.bones["%s"].%s' % (bone, prop), index=k, group_name=bone)
                fc.keyframe_points.add(len(values))
                fc.keyframe_points.foreach_set("co", [x for i, v in enumerate(values) for x in (float(i), v)])
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
            if not wrote:
                static.add((bone, GLTF_PATH[prop]))
    return act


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
        if len(act.slots):
            strip.action_slot = act.slots[0]


def prune_static_channels(path):
    """Drop the animation channels that only restate the bind pose, and the data they point to.

    The exporter samples every bone's translation, rotation and scale into every clip, so a
    skeleton with fingers writes about a hundred channels a clip that never move (the JSON of
    those, not their data, is most of the file). A channel the bake left at the bind pose
    (STATIC_CHANNELS) is the node's own rest value, so removing it changes nothing a loader
    plays. Accessors and buffer views nothing refers to are removed and the binary chunk is
    packed again, byte for byte, compressed views included.
    """
    import json
    import struct
    with open(path, "rb") as fh:
        raw = fh.read()
    jlen, _jt = struct.unpack_from("<II", raw, 12)
    doc = json.loads(raw[20:20 + jlen])
    blen, _bt = struct.unpack_from("<II", raw, 20 + jlen)
    binary = raw[28 + jlen:28 + jlen + blen]
    renamed = {new: old for old, new in RENAMES.items()}
    names = [n.get("name", "") for n in doc["nodes"]]
    for anim in doc["animations"]:
        static = STATIC_CHANNELS.get(anim["name"], set())  # a clip not baked by bake_clip keeps all
        keep = [ch for ch in anim["channels"]
                if (renamed.get(names[ch["target"]["node"]], names[ch["target"]["node"]]), ch["target"]["path"]) not in static]
        used = sorted({ch["sampler"] for ch in keep})
        remap = {old: new for new, old in enumerate(used)}
        anim["samplers"] = [anim["samplers"][i] for i in used]
        for ch in keep:
            ch["sampler"] = remap[ch["sampler"]]
        anim["channels"] = keep
    # accessors still referred to
    refs = set()
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            refs.update(prim["attributes"].values())
            if "indices" in prim:
                refs.add(prim["indices"])
    for skin in doc.get("skins", []):
        if "inverseBindMatrices" in skin:
            refs.add(skin["inverseBindMatrices"])
    for anim in doc["animations"]:
        for smp in anim["samplers"]:
            refs.update((smp["input"], smp["output"]))
    acc_map = {old: new for new, old in enumerate(sorted(refs))}
    accessors = [doc["accessors"][i] for i in sorted(refs)]
    images = doc.get("images", [])
    view_ids = sorted({a["bufferView"] for a in accessors} | {i["bufferView"] for i in images})
    view_map = {old: new for new, old in enumerate(view_ids)}
    out = bytearray()
    virtual = 0
    views = []
    for old in view_ids:
        bv = dict(doc["bufferViews"][old])
        ext = bv.get("extensions", {}).get("EXT_meshopt_compression")
        if ext is not None:
            ext = dict(ext)
            start = ext["byteOffset"]
            chunk = binary[start:start + ext["byteLength"]]
            ext["byteOffset"] = len(out)
            out += chunk + b"\0" * (-len(chunk) % 4)
            bv["extensions"] = {"EXT_meshopt_compression": ext}
            bv["byteOffset"] = virtual
            virtual += bv["byteLength"] + (-bv["byteLength"] % 4)
        else:
            chunk = binary[bv["byteOffset"]:bv["byteOffset"] + bv["byteLength"]]
            bv["byteOffset"] = len(out)
            out += chunk + b"\0" * (-len(chunk) % 4)
        views.append(bv)
    for item in accessors + images:
        item["bufferView"] = view_map[item["bufferView"]]
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            prim["attributes"] = {k: acc_map[v] for k, v in prim["attributes"].items()}
            if "indices" in prim:
                prim["indices"] = acc_map[prim["indices"]]
    for skin in doc.get("skins", []):
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = acc_map[skin["inverseBindMatrices"]]
    for anim in doc["animations"]:
        for smp in anim["samplers"]:
            smp["input"], smp["output"] = acc_map[smp["input"]], acc_map[smp["output"]]
    doc["accessors"] = accessors
    doc["bufferViews"] = views
    for buf in doc["buffers"]:
        if buf.get("extensions", {}).get("EXT_meshopt_compression", {}).get("fallback"):
            buf["byteLength"] = virtual
        else:
            buf["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    body = bytes(out) + b"\0" * (-len(out) % 4)
    total = 12 + 8 + len(text) + 8 + len(body)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        fh.write(struct.pack("<II", len(body), 0x004E4942) + body)


def export(path, arm_obj, mesh_obj):
    # importing a glTF (the weapons) puts the scene back to 24 fps: the clips export at 30
    bpy.context.scene.render.fps = OUT_FPS
    bpy.context.scene.render.fps_base = 1.0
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
        export_attributes=True,
        export_meshopt_compression_enable=True,
    )
    prune_static_channels(path)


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
    clips = {**COMMON_CLIPS, **spec["clips"]}
    authored = set(spec.get("authored", ()))
    library_names = sorted({lib for entry in clips.values() for lib, _f, _l in clip_parts(entry)} - authored)
    library = load_clips(a.ual, library_names)

    base = import_gltf(base_gltf(a.base, spec["body"]))
    arm = next(o for o in base if o.type == "ARMATURE")
    found = meshes(base)
    head = next(o for o in found if o.name.startswith(spec["body_prefix"]))
    eyes = next(o for o in found if o.name.startswith("Eyes"))
    brows = next(o for o in found if o.name.startswith("Eyebrows"))
    keep_head(head)
    for feature in (eyes, brows):  # features drawn on the face take no outline (bake_outline)
        feature.data.attributes.new(NO_OUTLINE, "FLOAT", "POINT").data.foreach_set(
            "value", [1.0] * len(feature.data.vertices))
    parts = {"head": (head, spec["head_budget"], {}, "skin"),
             "eyes": (eyes, spec.get("eye_budget", 480), {}, "eye"), "brows": (brows, 120, {}, spec.get("brow", "leather"))}
    junk = [o for o in found if o not in (head, eyes, brows)]

    if spec.get("hair"):
        hair = import_gltf(hair_gltf(a.base, spec["hair"]))
        hm = meshes(hair)[0]
        parts["hair"] = (hm, spec.get("hair_budget", 500), {}, "hair")
        junk += [o for o in hair if o.type == "ARMATURE"]

    hand_budgets = {}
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
            if "hands" in item:
                hand_budgets[m.name] = item["hands"]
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

    paint_eyes(eyes, os.path.join(a.base, "Base Characters", "Textures", "T_Eye_Brown.png"), P, spec["iris"])
    fold_leaves(arm, keep)
    for obj, _b, _r, _s in parts.values():
        for prefix, regions in spec.get("regions", {}).items():
            if obj.name.startswith(prefix):
                for region in regions:
                    tint_by_bones(obj, region["bones"], P[region["slot"]])
    for act in library.values():
        prune_action(act, {b.name for b in arm.data.bones})
    if "extra_clips" in spec:
        spec["extra_clips"](arm, library)
    actions = {name: bake_clip(arm, name, clip_parts(entry), library, name in LOOP_CLIPS)
               for name, entry in clips.items()}
    for act in library.values():
        bpy.data.actions.remove(act)
    rename_bones(arm, keep, actions.values())
    for obj, budget, _r, _s in parts.values():
        if obj.name in hand_budgets:
            decimate_with_hands(obj, budget, hand_budgets[obj.name])
        else:
            decimate(obj, budget)

    pieces = keep + spec["gear"](arm, P, a)
    mesh = join(pieces, spec["mesh_name"])
    weld_seams(mesh)
    strip_uvs_and_attrs(mesh)
    limit_weights(mesh)
    sort_faces(mesh)
    bake_outline(mesh)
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
