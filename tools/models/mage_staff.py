"""The Mage's crystal staff, built from the owner's staff sheet as its own file. The origin is the
middle of the grip wrap and the staff stands along +y in the file, the crystal up.

blender -b --factory-startup --python tools/models/mage_staff.py -- --out <mage-staff.glb>
"""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Vector as V  # noqa: E402
import common as c  # noqa: E402
import goddess_kit as kit  # noqa: E402

PALETTE = {"wood": ("#8a5a36", 0.0), "navy": ("#263252", 0.0), "gold": ("#c29a4e", 0.0),
           "crystal": ("#4fc8f0", 0.6)}
ALIASES = {"gem": "crystal"}  # diamond() sets its stones in the slot named "gem"
LENGTH_M = 1.6
K = LENGTH_M / 1350  # metres per pixel of the sheet's front view
MID_X, GRIP_Y = 128, 705


def at(px, py, y=0.0):
    """a point of the sheet's front view"""
    return V(((px - MID_X) * K, y, (GRIP_Y - py) * K))


def lathe(mat, profile, sides=8, centre=128):
    """a body of revolution from (sheet y, sheet half width) pairs, top to bottom"""
    rr = []
    for py, half in profile:
        o = at(centre, py)
        r = half * K
        rr.append([o + V((r * math.cos(q), r * math.sin(q), 0))
                   for q in (2 * math.pi * j / sides for j in range(sides))])
    kit.rings(mat, rr, smooth=False)


def horn(mat, pts, radii, depth=0.0):
    path = kit.catmull([at(px, py, depth) for px, py in pts], 6)
    kit.tube(mat, path, [r * K for r in radii], sides=6, squash=0.7)


def build():
    argv = sys.argv[sys.argv.index("--") + 1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--preview", default="")
    a = ap.parse_args(argv)
    c.reset()
    kit.PARTS.clear()
    kit.make_materials(PALETTE)
    kit.ALIAS.update(ALIASES)

    lathe("crystal", [(150, 1), (265, 62), (300, 52), (385, 22)], sides=6)
    lathe("wood", [(440, 18), (500, 28), (520, 36), (540, 24), (590, 18), (615, 32), (636, 22)])
    lathe("navy", [(636, 22), (650, 24), (760, 20), (770, 22)], sides=10)
    lathe("wood", [(768, 17), (1320, 16)])
    lathe("navy", [(1315, 26), (1330, 20), (1358, 22)])
    lathe("gold", [(1352, 22), (1372, 30), (1500, 1)], sides=6)
    lathe("gold", [(362, 30), (385, 42), (420, 30), (445, 20)])
    lathe("navy", [(445, 24), (500, 29)])
    lathe("gold", [(632, 26), (642, 26)], sides=10)
    for s in (-1, 1):
        def m(pts):
            return [(px if s < 0 else 2 * MID_X - px, py) for px, py in pts]
        horn("gold", m([(108, 400), (55, 370), (20, 310), (12, 222)]), [16, 17, 12, 1])
        horn("gold", m([(108, 405), (70, 400), (40, 390), (14, 385)]), [15, 13, 9, 1])
        horn("gold", m([(115, 415), (75, 425), (68, 452), (72, 486)]), [12, 11, 8, 1], depth=-0.02)
        horn("gold", m([(108, 395), (86, 360), (82, 325), (88, 295)]), [12, 10, 7, 1], depth=0.035)
    for s in (-1, 1):  # front and back blades over the crystal's foot, gems below
        horn("gold", [(128, 400), (128, 360), (128, 310)], [20, 14, 1], depth=s * 0.062)
        for py, w, h, d in ((408, 26, 52, 0.066), (520, 18, 34, 0.052), (618, 16, 24, 0.045)):
            o = at(128, py, s * d)
            kit.diamond(o, w * K, h * K, 0.016, face=(0, s, 0))
    mesh = c.join(list(kit.PARTS), "MageStaff")
    mesh.name = mesh.data.name = "MageStaff"
    c.strip_uvs_and_attrs(mesh)
    c.drop_degenerate(mesh)
    c.select_only(mesh)
    bpy.ops.object.material_slot_remove_unused()
    c.sort_faces(mesh)
    c.bake_outline(mesh)
    print("TRIS", c.tri_count(mesh), "MATERIALS", [m.name for m in mesh.data.materials])
    if a.preview:
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_WORKBENCH"
        scene.display.shading.color_type = "MATERIAL"
        cam = bpy.data.cameras.new("c")
        cam.type, cam.ortho_scale = "ORTHO", 2.0
        eye = bpy.data.objects.new("c", cam)
        scene.collection.objects.link(eye)
        scene.camera = eye
        scene.render.resolution_x, scene.render.resolution_y = 260, 900
        for name, yaw in (("front", 0.0), ("side", math.pi / 2)):
            eye.location = (3 * math.sin(yaw), -3 * math.cos(yaw), (GRIP_Y - 825) * K)
            eye.rotation_euler = (math.pi / 2, 0, yaw)
            scene.render.filepath = os.path.join(os.path.abspath(a.preview), "staff_%s.png" % name)
            bpy.ops.render.render(write_still=True)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    c.select_only(mesh)
    bpy.ops.export_scene.gltf(filepath=a.out, export_format="GLB", use_selection=True, export_texcoords=False,
                              export_normals=True, export_yup=True, export_attributes=True, export_meshopt_compression_enable=True)
    print("OUT", a.out, os.path.getsize(a.out))


build()
