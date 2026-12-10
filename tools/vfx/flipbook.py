"""Render the skill-effect flipbook atlas (`01` R-32.1) in Blender.

Eight sequences of eight frames, each a greyscale coverage image, packed 8 x 8 into one
2048 x 2048 PNG of 256 px cells with a 2 px transparent gutter inside each cell. Rows, top to
bottom: smoke, flame, explosion, spark, magic, slash, pulse, glint (`render/effects/layer` names
them).

Smoke, flame and explosion are Cycles renders of procedural volumes: an emission shader paired
with an absorption of the same density, so a pixel is the coverage `1 - exp(-depth)` and the
emission's own variation shades the inside. The other five are thin shapes, drawn per pixel.
Everything is original work from seeded noise.

    blender --background --factory-startup --python tools/vfx/flipbook.py -- [out.png]

Default output: src/render/effects/assets/flipbook/flipbook.png.
"""

import math
import os
import struct
import sys
import tempfile
import zlib

import bpy
import numpy as np

CELL = 256
PAD = 2
FRAMES = 8
SIZE = CELL * FRAMES
INNER = CELL - 2 * PAD
SAMPLES = 64
TAU = 2 * math.pi


# --- Volume sequences ----------------------------------------------------------------------


class Graph:
    """A thin builder over a shader node tree: every helper returns an output socket."""

    def __init__(self, tree):
        self.tree = tree

    def node(self, kind, **props):
        node = self.tree.nodes.new(kind)
        for key, value in props.items():
            setattr(node, key, value)
        return node

    def feed(self, socket, value):
        if isinstance(value, (int, float, tuple, list)):
            socket.default_value = value
        else:
            self.tree.links.new(value, socket)

    def math(self, op, a, b=None, clamp=False):
        node = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.feed(node.inputs[0], a)
        if b is not None:
            self.feed(node.inputs[1], b)
        return node.outputs[0]

    def add(self, a, b):
        return self.math("ADD", a, b)

    def sub(self, a, b):
        return self.math("SUBTRACT", a, b)

    def mul(self, a, b):
        return self.math("MULTIPLY", a, b)

    def sstep(self, a, b, v):
        """Smoothstep of v from a (0) to b (1)."""
        node = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        self.feed(node.inputs["Value"], v)
        self.feed(node.inputs["From Min"], a)
        self.feed(node.inputs["From Max"], b)
        return node.outputs["Result"]

    def vec(self, op, a, b=None):
        node = self.node("ShaderNodeVectorMath", operation=op)
        self.feed(node.inputs[0], a)
        if b is not None:
            self.feed(node.inputs[1], b)
        return node.outputs["Value" if op == "LENGTH" else "Vector"]

    def xyz(self, v):
        node = self.node("ShaderNodeSeparateXYZ")
        self.feed(node.inputs[0], v)
        return node.outputs

    def combine(self, x, y, z):
        node = self.node("ShaderNodeCombineXYZ")
        for socket, value in zip(node.inputs, (x, y, z)):
            self.feed(socket, value)
        return node.outputs[0]

    def noise(self, v, scale, w, detail=2.0, roughness=0.55):
        node = self.node("ShaderNodeTexNoise", noise_dimensions="4D")
        self.feed(node.inputs["Vector"], v)
        self.feed(node.inputs["W"], w)
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = roughness
        return node.outputs["Fac"]

    def cells(self, v, scale, w):
        """Distance to the nearest Voronoi point: low inside a lobe, high in the creases."""
        node = self.node("ShaderNodeTexVoronoi", voronoi_dimensions="4D", feature="F1")
        self.feed(node.inputs["Vector"], v)
        self.feed(node.inputs["W"], w)
        node.inputs["Scale"].default_value = scale
        return node.outputs["Distance"]


def smoke(g, p, t):
    """A cauliflower puff that swells, rises a little, opens up and thins."""
    drift = g.combine(0.0, 0.0, -0.22 * t)
    q = g.vec("ADD", p, drift)
    r = g.vec("LENGTH", q)
    body = 0.34 + 0.40 * math.sqrt(t)
    lobes = g.sub(0.55, g.cells(q, 2.6, 1.3 + 0.7 * t))
    grain = g.sub(g.noise(q, 4.5, 4.0 + 1.1 * t, detail=3.0), 0.5)
    surface = g.add(g.mul(lobes, 0.42), g.mul(grain, 0.55))
    solid = g.sstep(-0.02, 0.12, g.add(g.sub(body, r), surface))
    holes = g.sstep(0.30 + 0.24 * t, 0.58 + 0.20 * t, g.noise(q, 2.8, 9.0 + 1.4 * t))
    density = g.mul(g.mul(solid, g.add(0.2, g.mul(holes, 0.8))), 7.0 * (1.0 - 0.78 * t))
    z = g.xyz(q)[2]
    light = g.sstep(-body, body, g.add(z, g.mul(lobes, 0.7)))
    shade = g.add(0.30, g.mul(light, 0.80))
    return density, shade


def flame(g, p, t):
    """A tongue of fire: a round base, a warped taper, and licks that tear off the top."""
    x, y, z = g.xyz(p)
    h = g.mul(g.add(z, 0.85), 1.0 / 1.7)
    rise = g.combine(x, y, g.sub(z, 2.6 * t))
    amp = g.add(0.08, g.mul(g.math("MAXIMUM", h, 0.0), 0.55))
    sway = g.mul(g.sub(g.noise(rise, 1.7, 2.0 + 1.5 * t, detail=1.0), 0.5), amp)
    wx = g.add(x, sway)
    radial = g.math("SQRT", g.add(g.mul(wx, wx), g.mul(y, y)))
    base = g.sstep(-0.02, 0.22, h)
    taper = g.math("POWER", g.sub(1.0, g.math("MINIMUM", g.math("MAXIMUM", h, 0.0), 1.0)), 0.85)
    width = g.mul(g.mul(g.math("SQRT", base), taper), 0.50 * (1.0 - 0.12 * t))
    streak = g.combine(g.mul(x, 1.7), g.mul(y, 1.7), g.sub(g.mul(z, 0.8), 3.4 * t))
    tongues = g.sub(g.noise(streak, 2.4, 5.0 + 1.2 * t, detail=3.0), 0.5)
    bite = g.mul(tongues, g.add(0.35, g.mul(h, 1.6)))
    field = g.add(g.sub(width, radial), g.mul(bite, 0.55))
    solid = g.mul(g.sstep(-0.01, 0.07, field), g.sstep(-0.01, 0.08, h))
    density = g.mul(solid, 9.0)
    heart = g.sstep(0.0, 0.30, field)
    cool = g.sub(1.0, g.mul(g.sstep(0.25, 1.0, h), 0.45))
    shade = g.mul(g.add(0.42, g.mul(heart, 0.85)), cool)
    return density, shade


def explosion(g, p, t):
    """A fireball that bursts out, hollows, and breaks into rolling clumps."""
    r = g.vec("LENGTH", p)
    radius = 0.24 + 0.64 * math.sqrt(t)
    lobes = g.sub(0.55, g.cells(p, 2.4 - 0.7 * t, 3.0 + 1.6 * t))
    grain = g.sub(g.noise(p, 4.0, 7.0 + 2.0 * t, detail=3.0), 0.5)
    surface = g.add(g.mul(lobes, 0.40), g.mul(grain, 0.50))
    outer = g.add(g.sub(radius, r), surface)
    solid = g.sstep(-0.02, 0.09, outer)
    if t > 0.1:
        hollow = radius * min(1.0, (t - 0.1) * 1.15)
        solid = g.mul(solid, g.sstep(hollow - 0.22, hollow + 0.06, g.add(r, g.mul(grain, 0.7))))
        solid = g.mul(
            solid,
            g.sstep(0.16 + 0.32 * t, 0.44 + 0.24 * t, g.noise(p, 3.0, 11.0 + t)),
        )
    density = g.mul(solid, 10.0 * (1.0 - 0.72 * t * t))
    core = g.sub(1.0, g.sstep(0.0, radius, r))
    veins = g.sstep(0.0, 0.30, g.sub(g.cells(p, 4.2, 2.0 + t), 0.18))
    shade = g.add(
        g.add(0.62 - 0.16 * t, g.mul(core, 1.0 - 0.6 * t)),
        g.mul(g.sub(1.0, veins), 0.55 * (1.0 - 0.5 * t)),
    )
    creases = g.sstep(-0.28, 0.22, g.add(lobes, grain))
    shade = g.mul(shade, g.add(0.45, g.mul(creases, 0.70)))
    return density, shade


def volume_scene():
    scene = bpy.context.scene
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.seed = 7
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.volume_biased = True
    scene.cycles.volume_step_rate = 1.0
    scene.cycles.volume_max_steps = 1024
    scene.render.resolution_x = INNER
    scene.render.resolution_y = INNER
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0.0
    scene.view_settings.view_transform = "Raw"
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    world = bpy.data.worlds.new("black")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0, 0, 0, 1)
    scene.world = world

    camera = bpy.data.cameras.new("front")
    camera.type = "ORTHO"
    camera.ortho_scale = 2.0
    eye = bpy.data.objects.new("front", camera)
    eye.location = (0.0, -4.0, 0.0)
    eye.rotation_euler = (math.pi / 2, 0.0, 0.0)
    scene.collection.objects.link(eye)
    scene.camera = eye

    bpy.ops.mesh.primitive_cube_add(size=2.0)
    cube = bpy.context.object
    material = bpy.data.materials.new("volume")
    material.use_nodes = True
    cube.data.materials.append(material)
    return scene, material


def render_volume(scene, material, build, t, tmp):
    tree = material.node_tree
    tree.nodes.clear()
    g = Graph(tree)
    p = g.node("ShaderNodeTexCoord").outputs["Object"]
    density, shade = build(g, p, t)
    emission = g.node("ShaderNodeEmission")
    g.feed(emission.inputs["Strength"], g.mul(density, shade))
    absorb = g.node("ShaderNodeVolumeAbsorption")
    absorb.inputs["Color"].default_value = (0, 0, 0, 1)
    g.feed(absorb.inputs["Density"], density)
    both = g.node("ShaderNodeAddShader")
    tree.links.new(emission.outputs[0], both.inputs[0])
    tree.links.new(absorb.outputs[0], both.inputs[1])
    out = g.node("ShaderNodeOutputMaterial")
    tree.links.new(both.outputs[0], out.inputs["Volume"])

    scene.render.filepath = os.path.join(tmp, "frame.exr")
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    pixels = np.empty(INNER * INNER * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    # Blender's rows run bottom first; the atlas is written top first.
    return np.flipud(pixels.reshape(INNER, INNER, 4)[:, :, 0]).astype(np.float64)


# --- Drawn sequences -----------------------------------------------------------------------


def hash01(x, y, s):
    """A lattice hash to [0, 1), on integer arrays."""
    h = (x.astype(np.int64) * 374761393) ^ (y.astype(np.int64) * 668265263) ^ (s * 2147483647)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h ^ (h >> 16)) / 4294967296.0


def noise(x, y, s):
    xi = np.floor(x)
    yi = np.floor(y)
    fx = x - xi
    fy = y - yi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    a = hash01(xi, yi, s)
    b = hash01(xi + 1, yi, s)
    c = hash01(xi, yi + 1, s)
    d = hash01(xi + 1, yi + 1, s)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def sstep(a, b, v):
    k = np.clip((v - a) / (b - a), 0.0, 1.0)
    return k * k * (3 - 2 * k)


def line(distance, width):
    """A soft-edged stroke of the given half width."""
    return 1.0 - sstep(width * 0.35, width, distance)


def segment(u, v, ax, ay, bx, by):
    """Distance to the segment a-b, and the position along it (0 at a, 1 at b)."""
    dx, dy = bx - ax, by - ay
    k = np.clip(((u - ax) * dx + (v - ay) * dy) / max(dx * dx + dy * dy, 1e-9), 0.0, 1.0)
    return np.hypot(u - ax - k * dx, v - ay - k * dy), k


def seeded(i, s):
    return float(hash01(np.array(i), np.array(s), 17))


def spark(u, v, t):
    """Streaks of uneven length and speed flying out of a flash, with embers behind them."""
    out = np.zeros_like(u)
    ease = 1 - (1 - t) ** 2
    for i in range(18):
        angle = TAU * (i + 0.8 * (seeded(i, 1) - 0.5)) / 18
        reach = 0.52 + 0.42 * seeded(i, 2)
        head = 0.10 + reach * ease
        tail = max(0.04, head - (0.18 + 0.24 * seeded(i, 3)) * (1 - 0.6 * t))
        c, s = math.cos(angle), math.sin(angle)
        d, k = segment(u, v, tail * c, tail * s, head * c, head * s)
        width = (0.018 + 0.026 * seeded(i, 4)) * (1 - 0.5 * t)
        out = np.maximum(out, line(d, 0.004 + width * k) * (0.15 + 0.85 * k**1.5))
        ember = 0.12 + (reach - 0.14) * ease * (0.55 + 0.4 * seeded(i, 5))
        twist = angle + 0.5 * (seeded(i, 6) - 0.5)
        dot = np.hypot(u - ember * math.cos(twist), v - ember * math.sin(twist))
        out = np.maximum(out, line(dot, 0.028 * (1 - 0.6 * t)) * (0.7 if i % 2 else 0.0))
    r = np.hypot(u, v)
    flash = np.exp(-((r / (0.10 + 0.10 * t)) ** 2)) * (1 - t) ** 1.6
    return (out + flash) * (1 - 0.55 * t * t)


def magic(u, v, t):
    """A turning rune circle: rim, runes, a six-point star and beads that trail light."""
    r = np.hypot(u, v)
    a = np.arctan2(v, u)
    turn = t * 1.4
    out = line(np.abs(r - 0.82), 0.032) * 0.95
    out = np.maximum(out, line(np.abs(r - 0.62), 0.024) * 0.75)
    # Runes between the two circles: three strokes picked per slot from a 3 x 3 grid.
    slots = 12
    pos = ((a - turn) / TAU * slots) % slots
    slot = np.floor(pos)
    gx = (pos - slot - 0.5) * (TAU * 0.72 / slots)
    gy = r - 0.72
    for i in range(slots):
        mask = slot == i
        rune = np.zeros_like(u)
        for j in range(3):
            pts = []
            for e in range(2):
                n = int(seeded(i * 7 + j * 2 + e, 9) * 9) % 9
                pts.append(((n % 3 - 1) * 0.075, (n // 3 - 1) * 0.055))
            d, _ = segment(gx, gy, pts[0][0], pts[0][1], pts[1][0], pts[1][1])
            rune = np.maximum(rune, line(d, 0.024))
        out = np.maximum(out, np.where(mask, rune * 0.9, 0.0))
    for tri in range(2):
        for i in range(3):
            a0 = -turn * 0.8 + tri * math.pi / 3 + i * TAU / 3
            a1 = a0 + TAU / 3
            d, _ = segment(
                u, v, 0.56 * math.cos(a0), 0.56 * math.sin(a0), 0.56 * math.cos(a1), 0.56 * math.sin(a1)
            )
            out = np.maximum(out, line(d, 0.019) * 0.6)
    for i in range(3):
        lead = turn * 2.6 + i * TAU / 3
        behind = (lead - a) % TAU
        trail = line(np.abs(r - 0.82), 0.045) * np.exp(-behind * 2.2)
        bead = np.hypot(u - 0.82 * math.cos(lead), v - 0.82 * math.sin(lead))
        out = np.maximum(out, np.maximum(trail, np.exp(-((bead / 0.065) ** 2))))
    glow = np.exp(-(((r - 0.72) / 0.18) ** 2)) * 0.18 + np.exp(-((r / 0.20) ** 2)) * 0.35
    return (out + glow) * (0.55 + 0.45 * math.sin(math.pi * min(1.0, t * 1.15)))


def slash(u, v, t):
    """A blade sweep: a hard bright leading edge and a tail combed into streaks."""
    r = np.hypot(u, v)
    a = np.arctan2(v, u)
    lead = -1.2 + 2.6 * t
    behind = lead - a
    arc = sstep(0.0, 0.07, behind) * (1 - sstep(0.25, 1.9 - 0.4 * t, behind))
    taper = np.clip(1 - behind / 1.9, 0.0, 1.0)
    outer = 0.84
    thick = (0.05 + 0.27 * taper) * (1 - 0.45 * t)
    body = sstep(outer - thick, outer - thick * 0.35, r) * (1 - sstep(outer, outer + 0.025, r))
    edge = np.exp(-(((r - outer + 0.012) / 0.020) ** 2))
    comb = noise(r * 34.0, a * 2.2 - t * 3.0, 31)
    streaks = 0.35 + 0.95 * sstep(0.25, 0.85, comb)
    glint = np.exp(-(((behind - 0.10) / 0.16) ** 2)) * np.exp(-(((r - outer) / 0.07) ** 2))
    return (body * streaks * 0.85 + edge + glint * 0.8) * arc * (1 - 0.55 * t)


def pulse(u, v, t):
    """A shock ring with a sharp front and a faint broken wake inside it."""
    r = np.hypot(u, v)
    a = np.arctan2(v, u)
    front = 0.14 + 0.78 * (1 - (1 - t) ** 1.7)
    wobble = noise(np.cos(a) * 5.0 + 9.0, np.sin(a) * 5.0 + 9.0, 41)
    inside = front - r
    ring = np.exp(-((inside / (0.018 + 0.016 * (1 - t))) ** 2))
    wake = np.where(inside > 0, np.exp(-inside / (0.07 + 0.12 * t)), 0.0)
    # Two rotated octaves, so the noise lattice does not show as squares.
    mottle = 0.6 * noise(u * 5.1 + v * 3.3 + 20.0, v * 5.1 - u * 3.3 + 20.0, 43)
    mottle = mottle + 0.4 * noise(u * 8.0 - v * 11.0 + 40.0, v * 8.0 + u * 11.0 + 40.0, 47)
    wake = wake * (0.55 + 0.55 * sstep(0.25, 0.75, mottle))
    return (ring * (0.75 + 0.5 * wobble) + wake * 0.42) * (1 - t * t)


def glint(u, v, t):
    """A star that blooms and twinkles out: long needles, short diagonals, a small halo."""
    s = math.sin(math.pi * min(1.0, t * 1.1))
    if s <= 0.01:
        return np.zeros_like(u)
    turn = 0.35 * (t - 0.4)
    out = np.zeros_like(u)
    for offset, length, width in ((0.0, 0.92, 0.060), (math.pi / 4, 0.46, 0.036)):
        c, d = math.cos(turn + offset), math.sin(turn + offset)
        x = u * c + v * d
        y = -u * d + v * c
        for along, across in ((x, y), (y, x)):
            reach = np.clip(np.abs(along) / (length * s + 1e-3), 0.0, 1.0)
            w = width * (1 - reach) ** 1.8 + 0.003
            out = np.maximum(out, np.exp(-((across / w) ** 2)) * (1 - reach) ** 0.6)
    r = np.hypot(u, v)
    halo = np.exp(-((r / (0.17 * s + 0.02)) ** 2)) + np.exp(-((r / (0.42 * s + 0.02)) ** 2)) * 0.22
    return (out + halo) * s**0.7


# --- Atlas ---------------------------------------------------------------------------------

# name, builder, and (for a volume) the gain that brings its brightest parts near white
ROWS = (
    ("smoke", smoke, 1.15),
    ("flame", flame, 1.10),
    ("explosion", explosion, 1.10),
    ("spark", spark, None),
    ("magic", magic, None),
    ("slash", slash, None),
    ("pulse", pulse, None),
    ("glint", glint, None),
)


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def write_png(path, pixels):
    """An 8-bit greyscale PNG with every scanline unfiltered."""
    raw = b"".join(b"\x00" + pixels[y].tobytes() for y in range(SIZE))
    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 0, 0, 0, 0)
    with open(path, "wb") as out:
        out.write(b"\x89PNG\r\n\x1a\n")
        out.write(chunk(b"IHDR", header))
        out.write(chunk(b"IDAT", zlib.compress(raw, 9)))
        out.write(chunk(b"IEND", b""))


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    here = os.path.dirname(os.path.abspath(__file__))
    out = (
        os.path.abspath(args[0])
        if args
        else os.path.join(here, "../../src/render/effects/assets/flipbook/flipbook.png")
    )
    axis = (np.arange(INNER) + 0.5) / INNER * 2 - 1
    u, v = np.meshgrid(axis, axis)
    # Fade to nothing at the rim of the inner square, so a frame never touches its gutter.
    rim = np.clip(8 * (1 - np.maximum(np.abs(u), np.abs(v))), 0.0, 1.0)
    atlas = np.zeros((SIZE, SIZE), dtype=np.uint8)
    scene, material = volume_scene()
    with tempfile.TemporaryDirectory() as tmp:
        for row, (_name, build, gain) in enumerate(ROWS):
            for f in range(FRAMES):
                t = f / (FRAMES - 1)
                if gain is None:
                    frame = build(u, v, t)
                else:
                    frame = render_volume(scene, material, build, t, tmp) * gain
                frame = np.clip(frame, 0.0, 1.0) * rim
                oy = row * CELL + PAD
                ox = f * CELL + PAD
                atlas[oy : oy + INNER, ox : ox + INNER] = np.round(frame * 255).astype(np.uint8)
    write_png(out, atlas)
    print(f"FLIPBOOK {out}: {os.path.getsize(out)} bytes")


main()
