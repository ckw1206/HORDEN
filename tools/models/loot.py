"""Loot-drop meshes: six weapon pickups (sword, shield, bow, axe, hammer, dagger) from the
Quaternius Medieval Weapons pack (CC0), flat palette-slot colours, a few hundred triangles each,
centred on their pivot like every pickup. One .glb per item, no skeleton and no clips.
Run under Blender in background mode:

    Blender --background --python tools/models/loot.py -- --weapons <dir holding FBX/> --out <dir>
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import common as c  # noqa: E402

PALETTE = {
    "metal": "#c9d0d8", "metal_dark": "#7c8794", "gold": "#e0b84a", "wood": "#8a5a2e",
    "leather": "#5a3b24", "cloth_a": "#b03a3a",
}
# item -> (pack file, longest axis index in the pack's frame, length in metres, triangles)
ITEMS = {
    "sword": ("Sword", 2, 0.62, 260),
    "shield": ("Shield_Heater", 2, 0.5, 260),
    "bow": ("Bow_Wooden", 2, 0.62, 260),
    "axe": ("Axe", 2, 0.58, 260),
    "hammer": ("Hammer_Small", 2, 0.5, 260),
    "dagger": ("Dagger", 2, 0.42, 200),
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    p = argparse.ArgumentParser()
    p.add_argument("--weapons", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    for name, (fbx, axis, length, tris) in ITEMS.items():
        c.reset()
        P = {k: c.slot(k, v) for k, v in PALETTE.items()}
        obj = c.import_weapon(a.weapons, fbx, P, tris, axis, length)
        # centre on the pivot (a pickup is centred, `09` section 11.11), lying along +Y
        me = obj.data
        lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
        hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
        from mathutils import Matrix
        me.transform(Matrix.Translation([-(lo[i] + hi[i]) / 2 for i in range(3)]))
        c.strip_uvs_and_attrs(obj)
        obj.name = "loot_" + name
        c.select_only(obj)
        out = os.path.join(a.out, "loot_%s.glb" % name)
        bpy.ops.export_scene.gltf(
            filepath=out, export_format="GLB", use_selection=True, export_texcoords=False,
            export_normals=True, export_materials="EXPORT", export_yup=True, export_animations=False,
            export_meshopt_compression_enable=True,
        )
        obj.data.calc_loop_triangles()
        print("LOOT", name, len(obj.data.loop_triangles), "tris", os.path.getsize(out), "bytes")


main()
