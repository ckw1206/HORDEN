"""The horde's finished models (docs/design/23-model-standard.md section 8.1).

Run under Blender in background mode, never imported by the game:

    blender --background --factory-startup --python tools/models/horde.py -- \
        [--out public/assets/models/enemies] [--only <id>] [--preview <dir>]

The input is `tools/models/base/enemies/<id>.glb`: the rig, clips and body `enemies.py` builds from
the CC0 Quaternius pack. This script keeps the skeleton and clips and finishes the model:

  * the pack's hand weapons and costume pieces are removed;
  * proportions are reshaped per kind, so no two kinds share a silhouette;
  * original detail is added (eyes, horns, claws, plates, feathers, spore sacs), each part weighted
    from the surface it sits on;
  * every material is a `slot_<token>` of palette.ts, at most MAX_SLOTS per model;
  * the model is scaled to its height of the size ladder (23 section 8.1), presentation only: the
    colliders do not change.

The elite `elite_alpha` takes the skeleton and clips only; its body is built here.
"""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import common as c  # noqa: E402
import enemies as base  # noqa: E402
import kit as k  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
BASE_DIR = os.path.join(HERE, "base", "enemies")
LOD0_TRIS = base.LOD0_TRIS
LOD1_TRIS = base.LOD1_TRIS
MAX_SLOTS = 6
UP = Vector((0, 0, 1))
FRONT = Vector((0, -1, 0))
BACK = Vector((0, 1, 0))


def V(x, y, z):
    return Vector((x, y, z))


# ---------------------------------------------------------------- loading


class Model:
    """The base rig of one enemy, its body mesh (welded, in the bind pose) and its clips."""

    def __init__(self, eid):
        c.reset()
        bpy.context.scene.render.fps = c.OUT_FPS
        objs = c.import_gltf(os.path.join(BASE_DIR, eid + ".glb"))
        self.arm = next(o for o in objs if o.type == "ARMATURE")
        self.body = next(o for o in objs if o.type == "MESH" and o.name.startswith("lod0"))
        c.remove_objects([o for o in objs if o.type == "MESH" and o is not self.body])
        ad = self.arm.animation_data
        self.actions = {t.name: t.strips[0].action for t in ad.nla_tracks}
        for t in list(ad.nla_tracks):
            ad.nla_tracks.remove(t)
        ad.action = None
        base.clear_pose(self.arm)
        c.select_only(self.body)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
        bm = bmesh.new()
        bm.from_mesh(self.body.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(self.body.data)
        bm.free()
        self.parts = []  # added detail objects
        self.surface = None

    def head_of(self, bone):
        return self.arm.data.bones[bone].head_local.copy()

    def top_bones(self):
        names = {g.index: g.name for g in self.body.vertex_groups}
        return [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in self.body.data.vertices]

    # ------------------------------------------------------------ pieces of the source mesh

    def components(self):
        """The loose pieces of the body: faces, bounds, mean bone weights and slot counts of each."""
        me = self.body.data
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        names = {g.index: g.name for g in self.body.vertex_groups}
        layer = bm.verts.layers.deform.verify()
        seen, out = set(), []
        for f in bm.faces:
            if f.index in seen:
                continue
            stack, comp = [f], []
            seen.add(f.index)
            while stack:
                x = stack.pop()
                comp.append(x)
                for e in x.edges:
                    for g in e.link_faces:
                        if g.index not in seen:
                            seen.add(g.index)
                            stack.append(g)
            verts = {v for g in comp for v in g.verts}
            weights = {}
            for v in verts:
                for gi, w in v[layer].items():
                    weights[names[gi]] = weights.get(names[gi], 0.0) + w / len(verts)
            slots = {}
            for g in comp:
                n = me.materials[g.material_index].name[5:]
                slots[n] = slots.get(n, 0) + 1
            lo = Vector([min(v.co[i] for v in verts) for i in range(3)])
            hi = Vector([max(v.co[i] for v in verts) for i in range(3)])
            out.append({"faces": [g.index for g in comp], "verts": [v.index for v in verts], "lo": lo, "hi": hi,
                        "mid": (lo + hi) / 2, "weights": weights, "slots": slots})
        bm.free()
        return out

    def delete_faces(self, faces):
        if not faces:
            return
        bm = bmesh.new()
        bm.from_mesh(self.body.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in faces], context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bm.to_mesh(self.body.data)
        bm.free()

    def remove(self, extra):
        """Remove the held props (pieces of the left forearm with no mirror twin) and every piece
        `extra(piece)` names; return the eye pieces `extra` returned as "eye" so they can be rebuilt."""
        pieces = self.components()
        right = [p for p in pieces if p["weights"].get("LowerArm.R", 0) > 0.97]
        doomed, eyes = [], []
        for p in pieces:
            held = p["weights"].get("LowerArm.L", 0) > 0.97 and not any(
                (V(-q["mid"].x, q["mid"].y, q["mid"].z) - p["mid"]).length < 0.07 for q in right)
            verdict = extra(p)
            if held or verdict:
                doomed += p["faces"]
            if verdict == "eye":
                eyes.append(((p["lo"] + p["hi"]) / 2, max(p["hi"] - p["lo"]) / 2))
        self.delete_faces(doomed)
        return eyes

    # ------------------------------------------------------------ proportions

    def thicken(self, bone, to, factor):
        """Scale the cross-section of what follows `bone` about the line from its head to `to`'s head."""
        a = self.head_of(bone)
        b = self.head_of(to) if to else self.arm.data.bones[bone].tail_local.copy()
        axis = (b - a).normalized()
        gi = self.body.vertex_groups[bone].index
        for v in self.body.data.vertices:
            w = sum(g.weight for g in v.groups if g.group == gi)
            if w <= 0:
                continue
            on = a + axis * (v.co - a).dot(axis)
            v.co += (v.co - on) * (factor - 1.0) * w

    def swell(self, bones, centre, scale):
        """Scale what follows `bones` about `centre` by the per-axis `scale`."""
        ids = {self.body.vertex_groups[b].index for b in bones if b in self.body.vertex_groups}
        centre = Vector(centre)
        for v in self.body.data.vertices:
            w = min(1.0, sum(g.weight for g in v.groups if g.group in ids))
            if w <= 0:
                continue
            d = v.co - centre
            v.co += V(d.x * (scale[0] - 1), d.y * (scale[1] - 1), d.z * (scale[2] - 1)) * w

    def arm_length(self, factor):
        """Shorten or lengthen both arms from the shoulder, bones and skin together."""
        for side, sign in (("L", 1), ("R", -1)):
            upper, lower = "arm_" + side.lower(), "LowerArm." + side
            root = self.head_of(upper)
            ids = {self.body.vertex_groups[b].index for b in (upper, lower) if b in self.body.vertex_groups}
            for v in self.body.data.vertices:
                w = min(1.0, sum(g.weight for g in v.groups if g.group in ids))
                if w > 0 and sign * (v.co.x - root.x) > 0:
                    v.co.x += (v.co.x - root.x) * (factor - 1.0) * w
            c.select_only(self.arm)
            bpy.ops.object.mode_set(mode="EDIT")
            eb = self.arm.data.edit_bones
            for name in (upper, lower):
                bone = eb[name]
                head, tail = bone.head.copy(), bone.tail.copy()
                if name != upper:
                    head.x = root.x + (head.x - root.x) * factor
                tail.x = root.x + (tail.x - root.x) * factor
                bone.head, bone.tail = head, tail
            bpy.ops.object.mode_set(mode="OBJECT")

    # ------------------------------------------------------------ paint

    def paint(self, mapping, rule=None):
        """Map each pack slot (hex) to a palette token, then let `rule(bone, centre, normal)` re-paint."""
        me = self.body.data
        old = [m.name[5:] for m in me.materials]
        tokens = [mapping[name] for name in old]
        faces = [tokens[p.material_index] for p in me.polygons]
        if rule:
            top = self.top_bones()
            me.update()
            for i, poly in enumerate(me.polygons):
                votes = [top[v] for v in poly.vertices]
                bone = max(votes, key=votes.count)
                faces[i] = rule(bone, poly.center.copy(), poly.normal.copy(), faces[i]) or faces[i]
        order = sorted(set(faces))
        me.materials.clear()
        for token in order:
            me.materials.append(k.slot(token))
        for poly, token in zip(me.polygons, faces):
            poly.material_index = order.index(token)

    # ------------------------------------------------------------ added detail

    def ready(self):
        """Call after reshaping and before adding parts: parts take weights from this surface."""
        self.surface = k.Surface(self.body)

    def add(self, bm, token, at=None, weights=None):
        """A part in `token`, following the surface at `at` (or the given weight table)."""
        obj = k.obj_from_bm(bm, "part%d" % len(self.parts), k.slot(token))
        if weights is None:
            weights = self.surface.weights_at(at)
        k.weight(obj, self.arm, weights)
        self.parts.append(obj)
        return obj

    def spot(self, point, from_dir):
        return self.surface.toward(point, from_dir)

    def eyes(self, found, white="demon_glow", scale=1.1, brow=None, slit=False, lid=0.0):
        """Replace the pack's eyes: a bright ball, an ink pupil to the front and an optional brow ridge."""
        for centre, radius in found:
            r = radius * scale
            side = 1 if centre.x > 0 else -1
            head = {"head": 1.0}
            self.add(k.bm_ellipsoid(centre, (r, r, r * (1 - lid)), rot=k.look(FRONT), seg=8, rings=4), white, weights=head)
            look = V(side * 0.12, -1, 0).normalized()
            pupil = centre + look * (r * 0.9)
            self.add(k.bm_ellipsoid(pupil, (r * (0.2 if slit else 0.42), r * 0.2, r * (0.55 if slit else 0.42)),
                                    seg=5, rings=3), "ink", weights=head)
            if brow:
                inner = centre + V(-side * r * 0.8, -r * 0.85, r * 0.62)
                mid = centre + V(side * r * 0.1, -r * 0.95, r * 1.05)
                outer = centre + V(side * r * 1.1, -r * 0.55, r * 1.12)
                self.add(k.bm_tube([inner, mid, outer], [r * 0.2, r * 0.3, r * 0.08], 4), brow, weights=head)

    def spikes(self, token, zs, length, radius, tilt=0.5, x=0.0, direction=BACK, seg=5):
        """Curved spikes down the back (or whatever `direction` faces)."""
        for i, z in enumerate(zs):
            p, n = self.spot((x, 0.05, z), direction)
            out = (n + UP * tilt).normalized()
            size = length * (1.0 - 0.12 * i)
            self.add(k.bm_horn(p - n * radius * 0.5, p + n * size * 0.55, p + out * size, radius, seg, 3), token, p)

    def claws(self, token, length, radius, hands=True, feet=False):
        names = self.top_bones()
        for side, sign in (("L", 1), ("R", -1)):
            if hands:
                pts = [v.co for v, n in zip(self.body.data.vertices, names) if n == "LowerArm." + side]
                tip = max(sign * p.x for p in pts)
                end = [p for p in pts if sign * p.x > tip - length * 1.4]
                lo, hi = min(p.y for p in end), max(p.y for p in end)
                for i in range(3):
                    y = lo + (hi - lo) * (0.15 + 0.35 * i)
                    near = min(end, key=lambda p: (p.y - y) ** 2 - sign * p.x * 0.05)
                    a = near.copy()
                    self.add(k.bm_horn(a - V(sign * radius, 0, 0), a + V(sign * length * 0.8, 0, 0),
                                       a + V(sign * length, -length * 0.15, -length * 0.55), radius, 3, 2), token,
                             a, {"LowerArm." + side: 1.0})
            if feet:
                pts = [v.co for v, n in zip(self.body.data.vertices, names) if n in ("Foot." + side, "LowerLeg." + side)
                       and v.co.z < 0.12]
                front = min(p.y for p in pts)
                mid = sum(p.x for p in pts) / len(pts)
                width = max(p.x for p in pts) - min(p.x for p in pts)
                for i in (-1, 0, 1):
                    a = V(mid + i * width * 0.3, front + radius * 1.4, radius * 1.35)
                    self.add(k.bm_horn(a, a + V(0, -length * 0.7, radius * 0.2), a + V(0, -length, -radius * 1.2),
                                       radius, 3, 2), token, a, {"Foot." + side: 1.0})


# ---------------------------------------------------------------- the kinds


def mat_only(piece, *names):
    return set(piece["slots"]) <= set(names)


def is_eye(piece, z_lo, z_hi):
    return (piece["slots"].get("8f92a0", 0) >= 0.9 * len(piece["faces"]) and len(piece["faces"]) > 30
            and piece["weights"].get("head", 0) > 0.9 and z_lo < piece["mid"].z < z_hi and abs(piece["mid"].x) > 0.05)


def basic_crawler(m):
    """The Gloomimp: a squat, wide-jawed goblin with long ears, a spined back and a ragged wrap."""

    def drop(p):
        if is_eye(p, 1.1, 1.3):
            return "eye"
        if p["weights"].get("head", 0) > 0.9 and (mat_only(p, "2a6f8b") or mat_only(p, "85653c")):
            return True
        return False

    eyes = m.remove(drop)
    m.arm_length(0.82)
    m.swell(["head"], (0, 0, 1.0), (1.14, 1.06, 0.97))
    m.thicken("Torso", "Neck", 1.12)
    m.thicken("Abdomen", "Torso", 1.1)
    for s in ("l", "r"):
        m.thicken("leg_" + s, "LowerLeg." + s.upper(), 1.15)

    def paint(bone, at, normal, token):
        if token == "demon_imp":
            if bone in ("Torso", "Abdomen", "Hips", "Body", "Neck") and normal.y < -0.45:
                return "demon_pale"
            if bone.startswith("LowerArm") and abs(at.x) > 0.68:
                return "demon_dark"
            if bone.startswith("Foot"):
                return "demon_dark"
        return None

    m.paint({"738636": "demon_imp", "3b7942": "demon_dark", "5b354a": "ink", "85653c": "demon_dark",
             "8f92a0": "demon_horn", "2a6f8b": "demon_dark"}, paint)
    m.ready()
    m.eyes(eyes, scale=1.12, brow="demon_dark", slit=True)
    for s in (1, -1):  # long, notched ears swept back
        p, _n = m.spot((0, -0.05, 1.2), (s, 0, 0))
        mid = p + V(s * 0.17, 0.05, 0.11)
        m.add(k.bm_tube([p - V(s * 0.05, 0, 0), mid, p + V(s * 0.33, 0.14, 0.22)], [0.1, 0.105, 0.0], 6, flat=0.3),
              "demon_imp", weights={"head": 1.0})
        m.add(k.bm_tube([p + V(s * 0.03, -0.028, 0.01), mid + V(0, -0.034, 0), p + V(s * 0.27, 0.075, 0.18)],
                        [0.045, 0.055, 0.0], 4, flat=0.3), "demon_dark", weights={"head": 1.0})
        # lower tusks
        a = V(s * 0.11, -0.27, 0.97)
        q, _n = m.spot(a, FRONT)
        m.add(k.bm_horn(q + V(0, 0.03, -0.03), q + V(s * 0.02, -0.07, 0.03), q + V(s * 0.04, -0.02, 0.14), 0.035, 5, 3),
              "demon_horn", weights={"head": 1.0})
    # a crest of spines from brow to rump
    for i, y in enumerate((-0.16, -0.06, 0.04)):
        p, n = m.spot((0, y, 1.25), UP)
        m.add(k.bm_horn(p - V(0, 0, 0.03), p + V(0, 0.02, 0.13 - 0.01 * i), p + V(0, 0.12, 0.17 - 0.02 * i), 0.055, 5, 3),
              "demon_horn", weights={"head": 1.0})
    m.spikes("demon_horn", (0.98, 0.86, 0.73), 0.17, 0.055, tilt=0.6)
    # a ragged wrap hung from the belt
    for i in range(7):
        a = 2 * math.pi * i / 7
        d = V(math.sin(a), -math.cos(a), 0)
        p, n = m.spot((0, 0.1, 0.6), d)
        drop_len = 0.17 + 0.05 * (i % 3)
        m.add(k.bm_tube([p - d * 0.015 + V(0, 0, 0.03), p + d * 0.03 + V(0, 0, -drop_len * 0.5),
                         p + d * 0.045 + V(0, 0, -drop_len)], [0.1, 0.085, 0.0], 4, flat=0.18),
              "demon_dark", weights={"Hips": 1.0})
    m.claws("demon_horn", 0.1, 0.028)


def fast_skitter(m):
    """The Flitfiend: a lean runner with feathered forearms, a swept crest and a long fan tail."""
    eyes = m.remove(lambda p: "eye" if (p["weights"].get("head", 0) > 0.9 and 0.9 < p["mid"].z < 1.15
                                        and len(p["faces"]) > 50 and abs(p["mid"].x) > 0.05) else False)
    m.arm_length(0.8)
    # the head is carried forward, as a runner leans
    for v, bone in zip(m.body.data.vertices, m.top_bones()):
        if bone == "head":
            v.co.y -= 0.07
    eyes = [(centre + V(0, -0.07, 0), radius) for centre, radius in eyes]
    m.thicken("Torso", "Neck", 0.88)
    m.thicken("Abdomen", "Torso", 0.84)
    for s in ("L", "R"):
        m.thicken("arm_" + s.lower(), "LowerArm." + s, 0.75)
        m.thicken("leg_" + s.lower(), "LowerLeg." + s, 0.85)

    def paint(bone, at, normal, token):
        if token == "demon_fast":
            if bone.startswith("LowerArm") and abs(at.x) > 0.55:
                return "demon_fast_dark"
            if bone.startswith(("Foot", "LowerLeg")):
                return "demon_fast_dark"
            if bone == "head" and normal.z > 0.6:
                return "demon_fast_dark"
        return None

    m.paint({"355a96": "demon_fast", "979593": "demon_pale", "962118": "demon_horn", "1e1f22": "ink",
             "8f92a0": "demon_horn"}, paint)
    m.ready()
    m.eyes(eyes, scale=1.18, brow="demon_fast_dark")
    # crest feathers swept back
    for i, (x, y, z, length) in enumerate(((0, -0.13, 1.17, 0.45), (0.08, -0.07, 1.15, 0.34),
                                           (-0.08, -0.07, 1.15, 0.34), (0, -0.02, 1.08, 0.32))):
        p, _n = m.spot((x, y, z - 0.15), UP)
        end = p + V(x * 1.4, length * 0.92, length * 0.42)
        mid = p + V(x * 0.5, length * 0.35, length * 0.46)
        m.add(k.bm_tube([p - V(0, 0, 0.03), mid, end], [0.045, 0.075, 0.0], 5, flat=0.28),
              "demon_fast_dark" if i % 2 == 0 else "demon_pale", weights={"head": 1.0})
    # forearm blades: three long feathers behind each arm
    for side, s in (("L", 1), ("R", -1)):
        bone = "LowerArm." + side
        a, b = m.head_of(bone), m.arm.data.bones[bone].tail_local.copy()
        for i in range(3):
            t = 0.15 + 0.27 * i
            x = a.x + (b.x - a.x) * t * 0.86
            p, _n = m.spot((x, a.y, a.z), BACK)
            end = p + V(s * (0.16 + 0.03 * i), 0.2 - 0.015 * i, -0.05)
            m.add(k.bm_tube([p - V(0, 0.03, 0), p.lerp(end, 0.5) + V(0, 0.03, 0.01), end], [0.03, 0.055, 0.0], 4,
                            flat=0.25), "demon_fast_dark" if i != 1 else "demon_pale", weights={bone: 1.0})
    # fan tail
    p, _n = m.spot((0, 0.1, 0.52), BACK)
    for i, (x, z, length) in enumerate(((0, 0.12, 0.58), (0.15, 0.04, 0.46), (-0.15, 0.04, 0.46),
                                        (0.26, -0.06, 0.34), (-0.26, -0.06, 0.34))):
        end = p + V(x, length, z)
        m.add(k.bm_tube([p - V(0, 0.05, 0), p.lerp(end, 0.55) + V(0, 0, 0.07), end], [0.045, 0.08, 0.0], 5,
                        flat=0.25), "demon_fast_dark" if i % 3 == 0 else "demon_pale", weights={"Hips": 1.0})
    m.claws("demon_horn", 0.1, 0.024)


def tank_bulwark(m):
    """The Obsidian Brute: a broad block of a beast under slabs of stone, with ram horns and tusks."""

    eyes = m.remove(lambda p: "eye" if (p["weights"].get("head", 0) > 0.9 and 1.6 < p["mid"].z < 1.9
                                        and len(p["faces"]) > 50 and abs(p["mid"].x) > 0.05) else False)
    m.arm_length(0.74)
    m.swell(["Torso", "Abdomen"], (0, 0.18, 1.1), (1.34, 1.2, 1.04))
    m.swell(["Hips", "Body"], (0, 0.18, 0.8), (1.22, 1.12, 1.0))
    for s in ("L", "R"):
        m.thicken("arm_" + s.lower(), "LowerArm." + s, 1.3)
        m.thicken("LowerArm." + s, None, 1.2)
        m.thicken("leg_" + s.lower(), "LowerLeg." + s, 1.28)
        m.thicken("LowerLeg." + s, "Foot." + s, 1.2)
    m.swell(["head"], (0, 0.0, 1.5), (1.04, 1.04, 0.94))

    def paint(bone, at, normal, token):
        if token == "demon_tank" and bone in ("Torso", "Abdomen", "Hips", "Body") and normal.y < -0.55:
            return "demon_dark"
        return None

    m.paint({"a2a3a1": "demon_tank", "477d8d": "demon_dark", "5b354a": "ink", "c2a586": "demon_horn",
             "1e1f22": "ink", "8f92a0": "demon_horn"}, paint)
    m.ready()
    m.eyes(eyes, scale=0.95, brow="stone")
    rng = k.Rand(31)

    def slab(centre, direction, size, bone_weights):
        rot = k.look(direction)
        bm = k.bm_ico((0, 0, 0), size, sub=1)
        k.roughen(bm, min(size) * 0.28, int(rng(1, 9999)))
        bmesh.ops.transform(bm, matrix=Matrix.Translation(centre) @ rot.to_4x4(), verts=bm.verts)
        m.add(bm, "stone", centre, bone_weights)

    for x, z, s in ((0.0, 1.42, 0.27), (0.27, 1.25, 0.22), (-0.27, 1.25, 0.22), (0.0, 1.05, 0.21),
                    (0.2, 0.9, 0.15), (-0.2, 0.9, 0.15)):
        p, n = m.spot((x, 0.15, z), BACK)
        slab(p + n * s * 0.18, n, (s, s * 0.9, s * 0.55), None)
    for side, s in (("L", 1), ("R", -1)):
        root = m.head_of("arm_" + side.lower())
        p, _n = m.spot((root.x + s * 0.06, root.y, root.z - 0.1), UP)
        slab(p + V(0, 0, 0.02), V(s * 0.35, 0, 1), (0.27, 0.25, 0.17), {"arm_" + side.lower(): 0.5, "Shoulder." + side: 0.5})
        for dx, dy, h in ((0.02, -0.05, 0.34), (0.16, 0.1, 0.24)):
            a = p + V(s * dx, dy, 0.08)
            m.add(k.bm_crystal(a, a + V(s * h * 0.55, 0.02, h), 0.085), "stone", None,
                  {"arm_" + side.lower(): 0.5, "Shoulder." + side: 0.5})
        # curled ram horns
        base_at, _n = m.spot((0, -0.12, 1.92), (s, 0, 0.35))
        pts = [base_at + V(-s * 0.05, 0, 0), base_at + V(s * 0.17, 0.05, 0.13), base_at + V(s * 0.27, 0.17, -0.02),
               base_at + V(s * 0.24, 0.08, -0.21), base_at + V(s * 0.27, -0.11, -0.19)]
        m.add(k.bm_tube(pts, [0.11, 0.095, 0.075, 0.05, 0.0], 6), "demon_horn", weights={"head": 1.0})
        # tusks
        q, _n = m.spot((s * 0.13, -0.4, 1.45), FRONT)
        m.add(k.bm_horn(q + V(0, 0.04, -0.03), q + V(s * 0.04, -0.12, 0.02), q + V(s * 0.07, -0.05, 0.2), 0.055, 5, 3),
              "demon_horn", weights={"head": 1.0})
        # a stone gauntlet ridge on each forearm
        bone = "LowerArm." + side
        a, b = m.head_of(bone), m.arm.data.bones[bone].tail_local.copy()
        for i in range(3):
            x = a.x + (b.x - a.x) * (0.15 + 0.26 * i)
            q, n = m.spot((x, a.y, a.z), UP)
            slab(q + V(0, 0, 0.01), n, (0.11, 0.13, 0.07), {bone: 1.0})
    m.claws("demon_horn", 0.11, 0.04)


def ranged_spitter(m):
    """The Bogcaster: a ribbed barrel of a cactus with a spitting snout, spine tufts and a bloom."""

    def drop(p):
        if p["slots"].get("721923", 0) > 0 and p["hi"].z > 1.45:
            return True
        if p["weights"].get("head", 0) > 0.9 and 0.9 < p["mid"].z < 1.1 and len(p["faces"]) > 55:
            return "eye"
        return False

    eyes = m.remove(drop)
    m.arm_length(0.78)
    m.thicken("Torso", "Neck", 1.12)
    m.thicken("Abdomen", "Torso", 1.2)
    bm = bmesh.new()
    bm.from_mesh(m.body.data)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary and e.verts[0].co.z > 1.25], sides=0)
    bm.to_mesh(m.body.data)
    bm.free()

    def paint(bone, at, normal, token):
        if token == "demon_ranged":
            if bone.startswith(("LowerArm", "Foot")) and (abs(at.x) > 0.62 or at.z < 0.15):
                return "demon_ranged_dark"
        return None

    m.paint({"5d8132": "demon_ranged", "9e632a": "demon_horn", "1e1f22": "ink", "8f92a0": "demon_horn",
             "721923": "demon_ranged_dark"}, paint)
    m.ready()
    m.eyes(eyes, scale=1.15, brow="demon_ranged_dark", lid=0.1)
    # the snout: a flared barrel it spits through
    p, _n = m.spot((0, 0, 0.9), FRONT)
    head = {"head": 1.0}
    tip = p + V(0, -0.3, 0.0)
    m.add(k.bm_tube([p + V(0, 0.08, 0.01), p + V(0, -0.1, -0.005), p + V(0, -0.22, -0.005), tip],
                    [0.15, 0.1, 0.095, 0.14], 9, cap=False), "demon_ranged", weights=head)
    m.add(k.bm_ring(tip, (0, -1, 0), 0.125, 0.032, 9, 4), "demon_ranged_dark", weights=head)
    m.add(k.bm_ellipsoid(tip + V(0, 0.05, 0), (0.115, 0.03, 0.115), seg=8, rings=4), "ink", weights=head)
    m.add(k.bm_ico(tip + V(0, 0.015, -0.02), (0.06, 0.045, 0.055), sub=1), "demon_glow", weights=head)
    # a bloom where the crown of the head is
    top, _n = m.spot((0.03, 0.0, 1.0), UP)
    for i in range(7):
        a = 2 * math.pi * i / 7
        d = V(math.sin(a), math.cos(a), 0)
        m.add(k.bm_tube([top + d * 0.05, top + d * 0.16 + V(0, 0, 0.12), top + d * 0.15 + V(0, 0, 0.3)],
                        [0.04, 0.085, 0.0], 4, flat=0.3), "flower_pink", weights=head)
    m.add(k.bm_ico(top + V(0, 0, 0.07), (0.1, 0.1, 0.085), sub=1), "demon_glow", weights=head)
    # ribs down the trunk
    for a in (0.62, -0.62, 2.35, -2.35, math.pi):
        d = V(math.sin(a), -math.cos(a), 0)
        pts = []
        for z in (0.55, 0.86, 1.12, 1.3):
            q, n = m.spot((0, 0.05, z), d)
            pts.append((q + n * 0.006, m.surface.weights_at(q)))
        for (a0, w0), (a1, _w1) in zip(pts, pts[1:]):
            m.add(k.bm_tube([a0, a1], [0.028, 0.028], 3, cap=False), "demon_ranged_dark", weights=w0)
    # tufts of spines
    spots = ((1, -0.25, 1.28), (-1, -0.1, 1.2), (0.35, 1, 1.35), (-0.3, 1, 1.0), (0.8, 0.5, 0.72))
    for x, y, z in spots:
        d = V(x, y, 0).normalized()
        q, n = m.spot((0, 0.05, z), d)
        for dx, dz in ((0, 0.09), (0.07, -0.04), (-0.07, -0.04)):
            side = n.cross(UP).normalized()
            out = (n + side * dx * 4 + UP * dz * 4).normalized()
            m.add(k.bm_cone(q - n * 0.02, q + out * 0.13, 0.022, 4), "demon_horn", q)
    m.claws("demon_horn", 0.085, 0.022)


def explosive_bloom(m):
    """The burster: a swollen fungus, its back crowded with glowing sacs under a spotted, gilled cap."""
    eyes = m.remove(lambda p: "eye" if (p["weights"].get("head", 0) > 0.9 and 0.85 < p["mid"].z < 1.05
                                        and len(p["faces"]) > 50 and abs(p["mid"].x) > 0.05) else False)
    m.arm_length(0.8)
    m.thicken("Abdomen", "Torso", 1.55)
    m.thicken("Torso", "Neck", 1.15)
    m.swell(["Hips"], (0, 0.12, 0.45), (1.38, 1.35, 1.0))
    for v in m.body.data.vertices:  # a wavy, wider cap rim
        if v.co.z > 1.09:
            r = math.hypot(v.co.x, v.co.y)
            if r > 0.28:
                a = math.atan2(v.co.x, v.co.y)
                v.co.x *= 1.1
                v.co.y *= 1.1
                v.co.z += 0.045 * math.sin(a * 6)

    def paint(bone, at, normal, token):
        if token == "demon_blast" and bone == "head" and normal.z < -0.3:
            return "demon_dark"
        if token == "demon_pale" and bone.startswith(("LowerArm", "Foot", "LowerLeg")):
            if abs(at.x) > 0.55 or at.z < 0.2:
                return "demon_dark"
        return None

    m.paint({"a58c72": "demon_pale", "2a6f8b": "demon_blast", "738636": "demon_glow", "1e1f22": "ink",
             "8f92a0": "demon_pale"}, paint)
    m.ready()
    m.eyes(eyes, white="demon_glow", scale=1.15, brow="demon_dark")
    # pale spots over the cap
    for x, y, r in ((0, -0.28, 0.085), (0.27, -0.1, 0.07), (-0.24, -0.14, 0.1), (0.14, 0.18, 0.105),
                    (-0.22, 0.18, 0.065), (0.02, 0.0, 0.09)):
        p, n = m.spot((x, y, 1.2), UP)
        m.add(k.bm_tube([p - n * 0.015, p + n * 0.018], [r, r * 0.7], 5), "flower_white", weights={"head": 1.0})
    # gills under the rim
    for i in range(8):
        a = 2 * math.pi * i / 8
        d = V(math.sin(a), -math.cos(a), 0)
        m.add(k.bm_tube([V(0, -0.02, 1.12) + d * 0.2, V(0, -0.02, 1.1) + d * 0.43], [0.05, 0.02], 3, flat=0.25, cap=False),
              "demon_dark", weights={"head": 1.0})
    # swollen sacs on the back and flanks, each with a dark collar
    for x, y, z, r in ((0.0, 1.0, 0.76, 0.19), (0.55, 0.8, 0.58, 0.15), (-0.55, 0.8, 0.62, 0.16),
                       (0.9, 0.2, 0.74, 0.11), (-0.9, 0.2, 0.48, 0.12)):
        d = V(x, y, 0).normalized()
        p, n = m.spot((0, 0.08, z), d)
        centre = p + n * r * 0.45
        m.add(k.bm_ellipsoid(centre, (r, r, r), rot=k.look(n), seg=7, rings=4), "demon_glow", p)
        if r > 0.13:
            m.add(k.bm_ring(p + n * r * 0.12, n, r * 0.86, r * 0.18, 7, 3), "demon_blast", p)
    # two more sacs bulging low on the front, so it reads as about to burst from any side
    for x, z, r in ((0.8, 0.56, 0.11), (-0.7, 0.4, 0.12)):
        d = V(x, -0.65, 0).normalized()
        p, n = m.spot((0, 0.08, z), d)
        m.add(k.bm_ellipsoid(p + n * r * 0.35, (r, r, r), rot=k.look(n), seg=7, rings=4), "demon_glow", p)


def treasure_imp(m):
    """The Gilded Imp: a gold imp with ridged horns, hauling a bulging sack that spills coins."""

    def drop(p):
        if is_eye(p, 0.85, 1.1) or (p["weights"].get("head", 0) > 0.9 and 0.85 < p["mid"].z < 1.05
                                    and len(p["faces"]) > 55 and abs(p["mid"].x) > 0.05):
            return "eye"
        if p["weights"].get("head", 0) > 0.9 and mat_only(p, "222422") and p["mid"].z > 1.15 and abs(p["mid"].x) < 0.05:
            return True  # the ring floating over its head
        return False

    eyes = m.remove(drop)
    m.arm_length(0.8)
    m.swell(["head"], (0, 0, 0.85), (1.08, 1.04, 1.02))

    def paint(bone, at, normal, token):
        if token == "tint_imp_gold":
            if bone in ("Torso", "Abdomen", "Hips", "Body") and normal.y < -0.45:
                return "demon_glow"
            if bone.startswith("LowerArm") and abs(at.x) > 0.62:
                return "demon_gold_dark"
            if bone.startswith("Foot"):
                return "demon_gold_dark"
        if token == "demon_gold_dark" and bone == "head" and at.z > 1.05:
            return "demon_horn"
        return None

    m.paint({"d8b04a": "tint_imp_gold", "222422": "demon_gold_dark", "1e1f22": "ink", "8f92a0": "demon_horn"}, paint)
    m.ready()
    m.eyes(eyes, white="demon_horn", scale=1.18, brow="demon_gold_dark", slit=True)
    # the hoard: a sack slung on the back, tied at the neck, coins spilling out
    p, _n = m.spot((0, 0.1, 0.72), BACK)
    centre = p + V(0, 0.2, -0.02)
    torso = {"Torso": 0.6, "Abdomen": 0.4}
    bm = k.bm_ico(centre, (0.27, 0.23, 0.26), sub=2)
    k.roughen(bm, 0.018, 7)
    m.add(bm, "bark", weights=torso)
    neck = centre + V(0.02, 0.03, 0.24)
    m.add(k.bm_tube([neck - V(0, 0, 0.06), neck + V(0, 0, 0.05), neck + V(0.01, 0.01, 0.13)], [0.12, 0.075, 0.14], 8,
                    cap=False), "bark", weights=torso)
    m.add(k.bm_ring(neck + V(0, 0, 0.045), (0, 0, 1), 0.082, 0.025, 9, 4), "demon_gold_dark", weights=torso)
    rng = k.Rand(77)
    coins = [(neck + V(rng(-0.08, 0.08), rng(-0.07, 0.08), rng(0.1, 0.16)), rng(-0.6, 0.6)) for _i in range(6)]
    coins += [(centre + V(0.27, 0.05, 0.02), 1.4), (centre + V(-0.2, 0.17, -0.1), -1.2), (centre + V(0.08, 0.235, 0.05), 0.0)]
    for at, tilt in coins:
        n = V(math.sin(tilt), 0.35, math.cos(tilt)).normalized()
        m.add(k.bm_tube([at - n * 0.012, at + n * 0.012], [0.062, 0.062], 7), "demon_glow", weights=torso)
    # a long tail with a leaf-shaped tip
    r, _n = m.spot((0, 0.1, 0.45), BACK)
    pts = [r - V(0, 0.04, 0), r + V(0.03, 0.22, -0.12), r + V(0.16, 0.42, -0.07), r + V(0.3, 0.46, 0.14)]
    m.add(k.bm_tube(pts, [0.055, 0.04, 0.028, 0.018], 5), "tint_imp_gold", weights={"Hips": 1.0})
    m.add(k.bm_tube([pts[-1], pts[-1] + V(0.03, 0.01, 0.06), pts[-1] + V(0.08, 0.01, 0.15)], [0.01, 0.065, 0.0], 5,
                    flat=0.3), "demon_gold_dark", weights={"Hips": 1.0})
    m.claws("demon_horn", 0.075, 0.022)


def elite_stormshell(m):
    """The Thunderhorn: a storm-blue brute under a ridged shell that sprouts crackling crystal."""
    eyes = m.remove(lambda p: "eye" if (p["weights"].get("head", 0) > 0.9 and 1.8 < p["mid"].z < 2.1
                                        and len(p["faces"]) > 50 and abs(p["mid"].x) > 0.05) else False)
    m.arm_length(0.76)
    m.swell(["Torso"], (0, 0.2, 1.4), (1.2, 1.1, 1.0))
    for s in ("L", "R"):
        m.thicken("arm_" + s.lower(), "LowerArm." + s, 1.22)
        m.thicken("LowerArm." + s, None, 1.18)
        m.thicken("leg_" + s.lower(), "LowerLeg." + s, 1.18)

    def paint(bone, at, normal, token):
        if token == "demon_storm":
            if bone in ("Torso", "Abdomen", "Hips", "Body") and normal.y < -0.45:
                return "demon_pale"
            if bone.startswith("LowerArm") and abs(at.x) > 1.05:
                return "demon_dark"
            if bone.startswith("Foot"):
                return "demon_dark"
        return None

    m.paint({"316179": "demon_storm", "a5831c": "demon_pale", "1e1f22": "ink", "8f92a0": "demon_pale",
             "85653c": "demon_dark"}, paint)
    m.ready()
    m.eyes(eyes, white="lightning", scale=1.0, brow="demon_dark", slit=True)
    torso = {"Torso": 0.7, "Abdomen": 0.3}
    p, _n = m.spot((0, 0.2, 1.3), BACK)
    centre = p + V(0, 0.07, 0.03)
    # the shell: a dome, a gold rim and raised plates
    m.add(k.bm_ellipsoid(centre, (0.62, 0.62, 0.36), rot=k.look(BACK), seg=9, rings=4), "demon_dark", weights=torso)
    m.add(k.bm_ring(centre + V(0, 0.02, 0), (0, 1, 0), 0.615, 0.065, 11, 3), "elite_gold", weights=torso)
    for x, z, r in ((0.0, 0.05, 0.2), (0.0, 0.4, 0.14), (0.0, -0.31, 0.14), (0.32, 0.2, 0.14), (-0.32, 0.2, 0.14),
                    (0.32, -0.17, 0.14), (-0.32, -0.17, 0.14)):
        depth = 0.36 * math.sqrt(max(0.05, 1 - (x / 0.62) ** 2 - (z / 0.62) ** 2))
        at = centre + V(x, depth - 0.03, z)
        n = V(x / 0.62 ** 2, depth / 0.36 ** 2, z / 0.62 ** 2).normalized()
        m.add(k.bm_tube([at, at + n * 0.075], [r, r * 0.62], 5), "demon_storm", weights=torso)
    for x, z, h in ((0.0, 0.05, 0.42), (0.32, 0.2, 0.34), (-0.32, 0.2, 0.34), (0.0, 0.4, 0.34), (0.32, -0.17, 0.2),
                    (-0.32, -0.17, 0.2)):
        depth = 0.36 * math.sqrt(max(0.05, 1 - (x / 0.62) ** 2 - (z / 0.62) ** 2))
        at = centre + V(x, depth + 0.02, z)
        n = V(x * 1.9, 0.45, z * 1.9 + 0.35).normalized()
        m.add(k.bm_crystal(at, at + n * h, 0.075), "lightning", weights=torso)
    for side, s in (("L", 1), ("R", -1)):
        # gold-tipped horns over the pack's swept brow
        pts = [v.co for v in m.body.data.vertices if s * v.co.x > 0.55 and v.co.z > 2.0]
        end = max(pts, key=lambda q: s * q.x).copy()
        m.add(k.bm_horn(end - V(s * 0.17, 0, 0.02), end + V(s * 0.17, -0.02, 0.0), end + V(s * 0.19, -0.14, 0.3),
                        0.095, 5, 3), "elite_gold", weights={"head": 1.0})
        # shoulder crystals and gold bracers
        root = m.head_of("arm_" + side.lower())
        q, _n = m.spot((root.x + s * 0.12, root.y, root.z - 0.05), UP)
        w = {"arm_" + side.lower(): 0.6, "Shoulder." + side: 0.4}
        m.add(k.bm_ellipsoid(q, (0.2, 0.19, 0.1), seg=6, rings=4), "elite_gold", weights=w)
        for dx, dy, h in ((0.0, -0.02, 0.3), (0.12, 0.08, 0.2), (-0.09, 0.1, 0.17)):
            a = q + V(s * dx, dy, 0.03)
            m.add(k.bm_crystal(a, a + V(s * h * 0.3, h * 0.15, h), 0.06), "lightning", weights=w)
        bone = "LowerArm." + side
        a, b = m.head_of(bone), m.arm.data.bones[bone].tail_local.copy()
        mid = a.lerp(b, 0.5)
        up_p, _n = m.spot((mid.x, mid.y, mid.z), UP)
        down_p, _n = m.spot((mid.x, mid.y, mid.z), (0, 0, -1))
        ring_r = (up_p.z - down_p.z) / 2
        m.add(k.bm_ring(V(mid.x, mid.y, (up_p.z + down_p.z) / 2), (1, 0, 0), ring_r, 0.055, 7, 3), "elite_gold",
              weights={bone: 1.0})
    m.claws("demon_pale", 0.13, 0.04)


def elite_alpha(m):
    """The Gloomlord: its own body on the elite skeleton, a hunched colossus of a demon with a
    gold horn crown, layered bone pauldrons, a spined back and fists that nearly reach the floor."""
    arm = m.arm
    skin = k.Sculpt()
    e = k.bm_ellipsoid
    cap = k.bm_capsule
    skin.add(e((0, 0.2, 0.73), (0.25, 0.2, 0.17), seg=12), "Hips")
    skin.add(e((0, 0.16, 0.97), (0.27, 0.23, 0.24), seg=12), "Abdomen")
    skin.add(e((0, 0.13, 1.28), (0.55, 0.34, 0.31), seg=14), "Torso")
    skin.add(e((0, 0.27, 1.46), (0.45, 0.27, 0.24), seg=12), "Torso")
    skin.add(cap((0, 0.08, 1.46), (0, -0.14, 1.55), 0.17, 0.15), "Neck")
    skin.add(e((0, -0.17, 1.62), (0.23, 0.23, 0.2), seg=12), "head")
    skin.add(e((0, -0.26, 1.47), (0.22, 0.18, 0.105), seg=12), "head")  # the jaw
    skin.add(cap((-0.2, -0.33, 1.67), (0.2, -0.33, 1.67), 0.065, 0.065), "head")  # the brow
    for side, s in (("L", 1), ("R", -1)):
        low = side.lower()
        skin.add(e((s * 0.4, 0.16, 1.39), (0.23, 0.22, 0.21), seg=12), "Shoulder." + side)
        skin.add(cap((s * 0.42, 0.16, 1.36), (s * 0.84, 0.13, 1.36), 0.145, 0.11), "arm_" + low)
        skin.add(cap((s * 0.92, 0.13, 1.36), (s * 1.24, 0.12, 1.37), 0.12, 0.2), "LowerArm." + side)
        skin.add(e((s * 1.39, 0.11, 1.37), (0.18, 0.21, 0.17), seg=12), "LowerArm." + side)
        for i, y in enumerate((-0.04, 0.11, 0.26)):
            skin.add(cap((s * 1.47, y, 1.38), (s * 1.6, y - 0.02, 1.35), 0.07, 0.055), "LowerArm." + side)
        skin.add(cap((s * 1.37, -0.05, 1.33), (s * 1.44, -0.17, 1.27), 0.075, 0.055), "LowerArm." + side)
        skin.add(cap((s * 0.24, 0.17, 0.72), (s * 0.27, 0.14, 0.43), 0.17, 0.12), "leg_" + low)
        skin.add(cap((s * 0.27, 0.15, 0.42), (s * 0.27, 0.19, 0.13), 0.125, 0.115), "LowerLeg." + side)
        skin.add(e((s * 0.28, 0.06, 0.085), (0.16, 0.24, 0.085), seg=10), "Foot." + side)
    c.remove_objects([m.body])
    m.body = skin.build("body", arm, k.slot("demon_dark"), voxel=0.034, triangles=820, smooth=3, blend=0.07)

    def paint(at, normal):
        if at.y < -0.05 and 0.95 < at.z < 1.5 and abs(at.x) < 0.36 and normal.y < -0.35:
            return "demon_imp"  # chest and belly
        if abs(at.x) > 1.3:
            return "demon_imp"  # fists
        if at.z < 0.17:
            return "demon_imp"  # feet
        if at.y < -0.28 and at.z > 1.38:
            return "demon_imp"  # face
        return None

    k.paint_faces(m.body, paint)
    m.ready()
    head = {"head": 1.0}
    torso = {"Torso": 1.0}
    # the face: deep-set burning eyes under a heavy brow, upward tusks and a grim mouth
    for s in (1, -1):
        p, _n = m.spot((s * 0.095, -0.2, 1.605), FRONT)
        m.add(k.bm_ico(p + V(0, 0.012, 0), (0.065, 0.042, 0.048), sub=1), "demon_glow", weights=head)
        m.add(k.bm_ellipsoid(p + V(0, -0.03, -0.002), (0.013, 0.012, 0.034), seg=4, rings=3), "ink", weights=head)
        m.add(k.bm_tube([p + V(-s * 0.07, -0.035, 0.025), p + V(s * 0.01, -0.05, 0.065), p + V(s * 0.1, 0.0, 0.09)],
                        [0.028, 0.04, 0.012], 3), "ink", weights=head)
        q, _n = m.spot((s * 0.125, -0.3, 1.465), FRONT)
        m.add(k.bm_horn(q + V(0, 0.05, -0.03), q + V(s * 0.05, -0.12, 0.01), q + V(s * 0.08, -0.06, 0.2), 0.048, 4, 3),
              "demon_horn", weights=head)
    p, _n = m.spot((0, -0.2, 1.5), FRONT)
    m.add(k.bm_tube([p + V(-0.13, 0.04, 0.005), p + V(0, -0.008, 0.02), p + V(0.13, 0.04, 0.005)], [0.012, 0.024, 0.012], 3),
          "ink", weights=head)
    # the crown: two great swept horns, a band across the brow and its points
    for s in (1, -1):
        root = V(s * 0.17, -0.16, 1.72)
        m.add(k.bm_tube([root - V(s * 0.05, 0, 0.04), root + V(s * 0.21, 0.02, 0.11), root + V(s * 0.37, -0.03, 0.31),
                         root + V(s * 0.25, -0.13, 0.55)], [0.105, 0.082, 0.052, 0.0], 5), "elite_gold", weights=head)
        at = root + V(s * 0.32, -0.01, 0.22)
        m.add(k.bm_cone(at - V(s * 0.04, 0, 0), at + V(s * 0.19, 0.0, 0.1), 0.045, 4), "elite_gold", weights=head)
    m.add(k.bm_ring((0, -0.16, 1.755), (0, -0.22, 1), 0.19, 0.036, 10, 3), "elite_gold", weights=head)
    for a, h in ((-0.55, 0.14), (0.0, 0.23), (0.55, 0.14)):
        at = V(math.sin(a) * 0.19, -0.16 - math.cos(a) * 0.19, 1.76 - math.cos(a) * 0.04)
        m.add(k.bm_crystal(at, at + V(math.sin(a) * 0.05, -0.03, h), 0.042, 4), "elite_gold", weights=head)
    for side, s in (("L", 1), ("R", -1)):
        # bone pauldrons with a gold rim and two spikes
        w = {"Shoulder." + side: 0.55, "arm_" + side.lower(): 0.45}
        rot = Matrix.Rotation(s * 0.3, 3, "Y")
        m.add(k.bm_ellipsoid((s * 0.47, 0.15, 1.51), (0.29, 0.28, 0.14), rot=rot, seg=8, rings=4), "demon_horn",
              weights=w)
        m.add(k.bm_ring((s * 0.49, 0.15, 1.485), rot @ UP, 0.275, 0.032, 8, 3), "elite_gold", weights=w)
        for x, y, h in ((0.4, 0.1, 0.34), (0.62, 0.18, 0.28)):
            a = V(s * x, y, 1.6)
            m.add(k.bm_horn(a, a + V(s * h * 0.35, 0.02, h * 0.65), a + V(s * h * 0.75, 0.06, h), 0.065, 4, 2),
                  "demon_horn", weights=w)
        # gold bracers, claws and toes
        bone = "LowerArm." + side
        m.add(k.bm_ring((s * 1.16, 0.12, 1.37), (1, 0, 0), 0.19, 0.05, 8, 3), "elite_gold", weights={bone: 1.0})
        for y in (-0.04, 0.11, 0.26):
            a = V(s * 1.61, y - 0.02, 1.35)
            m.add(k.bm_horn(a - V(s * 0.05, 0, 0), a + V(s * 0.1, 0, 0), a + V(s * 0.11, -0.02, -0.09), 0.042, 3, 2),
                  "demon_horn", weights={bone: 1.0})
        for dx in (-0.08, 0.08):
            a = V(s * 0.28 + dx, -0.15, 0.06)
            m.add(k.bm_horn(a, a + V(0, -0.1, 0.005), a + V(0, -0.15, -0.045), 0.048, 3, 2), "demon_horn",
                  weights={"Foot." + side: 1.0})
    # spines down the back
    for i, (z, h) in enumerate(((1.6, 0.36), (1.37, 0.36), (1.12, 0.24))):
        p, n = m.spot((0, 0.15, z), BACK)
        out = (n + UP * 0.8).normalized()
        m.add(k.bm_horn(p - n * 0.05, p + n * h * 0.6, p + out * h, 0.09 - 0.01 * i, 4, 2), "demon_horn", p)
    # a gold belt, a hanging tabard and a burning gem on the chest
    m.add(k.bm_ring((0, 0.17, 0.8), (0, 0, 1), 0.26, 0.055, 10, 3), "elite_gold", weights={"Hips": 1.0})
    m.add(k.bm_tube([V(0, -0.09, 0.8), V(0, -0.12, 0.6), V(0, -0.13, 0.36)], [0.17, 0.14, 0.0], 4, flat=0.2),
          "demon_imp", weights={"Hips": 1.0})
    m.add(k.bm_tube([V(0, -0.12, 0.76), V(0, -0.165, 0.5)], [0.03, 0.012], 3), "elite_gold", weights={"Hips": 1.0})
    p, _n = m.spot((0, 0, 1.27), FRONT)
    m.add(k.bm_ico(p, (0.1, 0.055, 0.12), sub=1), "demon_glow", weights=torso)
    m.add(k.bm_ring(p, (0, 1, 0), 0.115, 0.028, 6, 3), "elite_gold", weights=torso)


# id -> (finisher, idle height in metres: the size ladder of 23 section 8.1)
KINDS = {
    "basic_crawler": (basic_crawler, 1.18),
    "fast_skitter": (fast_skitter, 0.98),
    "tank_bulwark": (tank_bulwark, 1.62),
    "ranged_spitter": (ranged_spitter, 1.42),
    "explosive_bloom": (explosive_bloom, 1.18),
    "treasure_imp": (treasure_imp, 1.04),
    "elite_alpha": (elite_alpha, 1.98),
    "elite_stormshell": (elite_stormshell, 1.9),
}


# ---------------------------------------------------------------- assembly


def idle_height(arm, mesh, action):
    base.pose_to(arm, action, 0)
    zs = [p[2] for p in base.posed_vertices(mesh)]
    base.clear_pose(arm)
    return max(zs) - min(zs)


def assemble(m, height):
    """Join the parts onto the body inside the triangle budget, scale to `height`, make lod1."""
    spare = LOD0_TRIS - sum(c.tri_count(o) for o in m.parts)
    print("BUDGET detail", LOD0_TRIS - spare, "body", c.tri_count(m.body))
    assert spare >= 450, "the detail leaves %d triangles for the body" % spare
    c.decimate(m.body, spare)
    mesh = k.join([m.body, *m.parts], "lod0")
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(mesh.data)
    bm.free()
    if c.tri_count(mesh) > LOD0_TRIS:
        c.decimate(mesh, LOD0_TRIS)
    for mod in list(mesh.modifiers):
        mesh.modifiers.remove(mod)
    k.bind(mesh, m.arm)
    c.strip_uvs_and_attrs(mesh)
    c.limit_weights(mesh)
    slots = k.used_slots(mesh)
    assert len(slots) <= MAX_SLOTS, "%d slots: %s" % (len(slots), slots)
    s = height / idle_height(m.arm, mesh, m.actions["idle"])
    base.scale_and_ground(m.arm, mesh, m.actions, s)
    m.arm["strideM"] = float(m.arm["strideM"] * s)
    # feet on the ground in the idle pose (R-27.1): the bind pose stands there already
    k.canonical(mesh)  # the collapse depends on the element order
    lod1 = base.make_lod1(mesh)
    lod1.data.validate()  # the collapse can leave a repeated face behind
    k.canonical(lod1)
    for me in [x for x in bpy.data.meshes if x.users == 0]:
        bpy.data.meshes.remove(me)
    mesh.data.name, lod1.data.name = "lod0", "lod1"
    return mesh, lod1, slots


def report(eid, m, mesh, lod1, slots, path):
    base.pose_to(m.arm, m.actions["idle"], 0)
    pts = base.posed_vertices(mesh)
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    base.clear_pose(m.arm)
    bind = min(v.co.z for v in mesh.data.vertices)
    print("ROW", eid, "tris", c.tri_count(mesh), c.tri_count(lod1), "bytes", os.path.getsize(path),
          "idle h %.3f w %.3f minz %.3f" % (hi[2] - lo[2], hi[0] - lo[0], lo[2]), "bindMinZ %.3f" % bind,
          "stride %.3f" % m.arm["strideM"], "slots", [n[5:] for n in slots])


def render(m, mesh, lod1, path_stem):
    lod1.hide_render = True
    top = max(v.co.z for v in mesh.data.vertices)
    for tag, yaw in (("front", 0), ("tq", 35), ("side", 90), ("back", 180)):
        c.render_preview(m.arm, m.actions["idle"], 0, "%s_%s.png" % (path_stem, tag), yaw_deg=yaw, size=(500, 500),
                         ortho=max(top * 1.5, 1.5), centre_z=top / 2)
    c.render_preview(m.arm, m.actions["move"], 8, "%s_move.png" % path_stem, yaw_deg=55, size=(500, 500),
                     ortho=max(top * 1.5, 1.5), centre_z=top / 2)
    c.render_preview(m.arm, m.actions["attack"], 11, "%s_attack.png" % path_stem, yaw_deg=40, size=(500, 500),
                     ortho=max(top * 1.7, 1.7), centre_z=top / 2)
    lod1.hide_render = False


def build(eid, out, preview):
    finish, height = KINDS[eid]
    m = Model(eid)
    finish(m)
    mesh, lod1, slots = assemble(m, height)
    if preview:
        os.makedirs(preview, exist_ok=True)
        render(m, mesh, lod1, os.path.join(preview, eid))
    c.to_nla(m.arm, m.actions)
    path = os.path.join(out, eid + ".glb")
    base.export(path, m.arm, [mesh, lod1])
    report(eid, m, mesh, lod1, slots, path)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", default=os.path.join(HERE, "..", "..", "public", "assets", "models", "enemies"))
    p.add_argument("--only", default="")
    p.add_argument("--preview", default="")
    a = p.parse_args(argv)
    for eid in KINDS:
        if not a.only or eid in a.only.split(","):
            build(eid, os.path.abspath(a.out), a.preview and os.path.abspath(a.preview))


if __name__ == "__main__":
    main()
