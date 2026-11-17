"""Decorative map props from the Kenney Nature Kit (CC0), normalised to the model standard
(`docs/design/23-model-standard.md` section 11): metres, Y up, pivot at the base centre, uniform scale 1,
no textures, every material re-assigned to a palette-slot colour, flat facets. One .glb per prop.
Run under Blender in background mode (nothing here fetches the kit; unzip it by hand):

    Blender --background --python tools/models/props/nature.py -- \
        --kit "<kit>/Models/GLTF format" --out public/assets/models/props [--sheet sheet.png]

The slot colours are the hexes of `src/render/models/palette.ts` (the test `nature-props-glb`
checks every material name and colour against that table).
"""

import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import bpy  # noqa: E402
import bmesh  # noqa: E402
import common as c  # noqa: E402

# token -> sRGB hex, copied from palette.ts
PALETTE = {
    "bark": "#a9783f", "leaf_light": "#7fe07a", "leaf_dark": "#43b05b", "stone": "#b8b2c7",
    "grass_light": "#a5e86b", "grass_mid": "#70cf5c", "grass_dark": "#3fa14f",
    "grove_light": "#7fd6a0", "grove_mid": "#3fae86", "path_sand": "#ecd9ab",
    "flower_pink": "#ff8fc2", "flower_gold": "#ffd45e", "flower_white": "#fff6ee",
    "ash_light": "#cdbfb2", "ash_mid": "#a39489", "ash_dark": "#73655d",
    "basalt_light": "#7f8aa3", "basalt_mid": "#555f7a", "basalt_dark": "#363d57",
    "cinder_dark": "#5e2a2c", "ink": "#2b2140",
}

# kit material -> token, per colourway
VERDANT = {
    "leafsGreen": "leaf_dark", "leafsDark": "grove_mid", "woodBark": "bark", "woodBarkDark": "bark",
    "woodInner": "path_sand", "grass": "grass_dark", "dirt": "stone", "stone": "stone",
    "colorPurple": "flower_pink", "colorRed": "flower_white", "colorYellow": "flower_gold",
    "_defaultMat": "stone",
}
ASHEN = {
    "leafsGreen": "ash_dark", "leafsDark": "ash_dark", "woodBark": "basalt_dark",
    "woodBarkDark": "basalt_dark", "woodInner": "cinder_dark", "grass": "ash_mid",
    "dirt": "basalt_mid", "stone": "basalt_mid", "_defaultMat": "basalt_mid",
}
DEAD = ("leafsGreen", "leafsDark", "grass")  # faces dropped from a dead tree

# out id -> (kit file, colourway, height-or-extent in metres, how, material overrides, dropped materials)
H, X = "height", "extent"
SPECS = {
    # Verdant Maw: living forest
    "verdant_tree_round": ("tree_default", VERDANT, 5.0, H, {}, ()),
    "verdant_tree_oak": ("tree_oak", VERDANT, 4.4, H, {"leafsGreen": "leaf_light"}, ()),
    "verdant_tree_tall": ("tree_tall", VERDANT, 6.2, H, {}, ()),
    "verdant_tree_pine": ("tree_pineTallA", VERDANT, 6.6, H, {"leafsDark": "grove_mid"}, ()),
    "verdant_bush": ("plant_bushLarge", VERDANT, 2.2, X, {"grass": "leaf_dark"}, ()),
    "verdant_grass": ("grass_leafs", VERDANT, 1.0, X, {"grass": "grass_mid"}, ()),
    "verdant_flower_pink": ("flower_purpleA", VERDANT, 0.7, H, {}, ()),
    "verdant_flower_gold": ("flower_yellowA", VERDANT, 0.7, H, {}, ()),
    "verdant_flower_white": ("flower_redA", VERDANT, 0.7, H, {}, ()),
    "verdant_rock_large": ("rock_largeA", VERDANT, 2.4, X, {}, ()),
    "verdant_rock_tall": ("rock_tallA", VERDANT, 2.2, X, {}, ()),
    "verdant_log": ("log_large", VERDANT, 3.2, X, {}, ()),
    "verdant_stump": ("stump_round", VERDANT, 1.3, X, {}, ()),
    # Ashen Highlands: dead wood and dark stone
    "ashen_tree_dead_oak": ("tree_oak", ASHEN, 4.4, H, {}, DEAD),
    "ashen_tree_dead_thin": ("tree_thin", ASHEN, 5.4, H, {}, DEAD),
    "ashen_tree_dead_round": ("tree_default", ASHEN, 5.0, H, {}, DEAD),
    "ashen_stump": ("stump_old", ASHEN, 1.5, X, {}, ()),
    "ashen_stump_round": ("stump_round", ASHEN, 1.3, X, {"woodBark": "cinder_dark"}, ()),
    "ashen_log": ("log_large", ASHEN, 3.2, X, {}, ()),
    "ashen_rock_tall": ("stone_tallA", ASHEN, 2.4, X, {}, ()),
    "ashen_rock_large": ("stone_largeA", ASHEN, 2.8, X, {"stone": "basalt_dark"}, ()),
    "ashen_stone": ("stone_smallA", ASHEN, 1.1, X, {"stone": "ash_dark"}, ()),
    "ashen_rock_spire": ("stone_tallE", ASHEN, 3.4, X, {"stone": "basalt_light"}, ()),
}


def build(kit, name, spec):
    src, colourway, size, how, override, drop = spec
    c.reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(kit, src + ".glb"))
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    c.select_only(objs[0])
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.parent = None
    obj.matrix_world = obj.matrix_world.copy()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = obj.data
    mat_names = [m.name for m in me.materials]
    tokens = dict(colourway)
    tokens.update(override)

    bm = bmesh.new()
    bm.from_mesh(me)
    doomed = [f for f in bm.faces if mat_names[f.material_index] in drop]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    slots = []
    for f in bm.faces:
        token = tokens[mat_names[f.material_index]]
        if token not in slots:
            slots.append(token)
        f.material_index = slots.index(token)
        f.smooth = False
    bm.to_mesh(me)
    bm.free()
    # clearing the material list resets every face to slot 0, so the indices are put back after
    indices = [poly.material_index for poly in me.polygons]
    me.materials.clear()
    for token in slots:
        me.materials.append(c.slot(token, PALETTE[token]))
    for poly, index in zip(me.polygons, indices):
        poly.material_index = index

    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    extent = hi[2] - lo[2] if how == H else max(hi[i] - lo[i] for i in range(3))
    k = size / extent
    from mathutils import Matrix
    me.transform(Matrix.Translation(((lo[0] + hi[0]) / -2, (lo[1] + hi[1]) / -2, -lo[2])))
    me.transform(Matrix.Scale(k, 4))
    c.strip_uvs_and_attrs(obj)
    for p in me.polygons:
        p.use_smooth = False
    obj.name = name
    obj.location = (0, 0, 0)
    return obj


def export(obj, path):
    c.select_only(obj)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_texcoords=False,
        export_normals=True, export_materials="EXPORT", export_yup=True, export_animations=False,
        export_meshopt_compression_enable=True,
    )


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    p = argparse.ArgumentParser()
    p.add_argument("--kit", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--sheet")
    a = p.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    for name, spec in SPECS.items():
        obj = build(a.kit, name, spec)
        out = os.path.join(a.out, name + ".glb")
        export(obj, out)
        obj.data.calc_loop_triangles()
        print("PROP", name, len(obj.data.loop_triangles), "tris", os.path.getsize(out), "bytes")
    if a.sheet:
        sheet(a.out, a.sheet)


def sheet(out_dir, path):
    """A contact sheet of every exported prop in a grid, for a look (Workbench, flat colours)."""
    c.reset()
    names = sorted(SPECS)
    cols = 8
    for i, name in enumerate(names):
        bpy.ops.import_scene.gltf(filepath=os.path.join(out_dir, name + ".glb"))
        root = [o for o in bpy.context.scene.objects if o.parent is None and o.name.startswith(name[:10]) or o.name == name]
    # place by import order: each import adds one object tree
    top = [o for o in bpy.context.scene.objects if o.parent is None]
    for i, o in enumerate(top):
        o.location = ((i % cols) * 7.0, -(i // cols) * 7.0, 0)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.light = "STUDIO"
    scene.render.resolution_x, scene.render.resolution_y = 1800, 700
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 62
    cam.location = (24, -40, 32)
    cam.rotation_euler = (1.0, 0, 0.5)
    from mathutils import Vector
    direction = Vector((24, -7, 0)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


main()
