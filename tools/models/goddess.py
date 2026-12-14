"""Solenne, the goddess of the vigil, built from the owner's Celestial Mage sheet.

blender -b --factory-startup --python tools/models/goddess.py -- --out public/assets/models/goddess/solenne.glb
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from math import pi

import goddess_kit as kit
from goddess_kit import *  # noqa: F401,F403

PALETTE = {  # slot: (hex, emission); at most MODEL_GLTF_MATERIALS_MAX
    "gold": ("#d9a24c", 0.0), "white": ("#dfe3f4", 0.0), "navy": ("#2a3a78", 0.0),
    "suit": ("#1a1e38", 0.0), "blue": ("#2a62c4", 0.0), "gem": ("#4fd0ff", 0.6),
    "sheer": ("#aab6ee", 0.0), "skin": ("#e3b196", 0.0), "eye": ("#000000", 0.0), "eye_white": ("#ece6da", 0.0),
}


# ------------------------------------------------------------------ hood and head
def build_hood():
    piece("hat")
    bind("head")
    STATE["line"] = True
    ellipsoid("eye", (0, 0.000, 1.628), (0.076, 0.088, 0.110), 20, 14)  # the face: a black void
    STATE["line"] = False

    def curve(pix):  # right half top -> bottom, mirrored into a closed loop of 48
        half = catmull([(*P(*p), 0) for p in pix], 12)
        lens = [0.0]
        for a, b in zip(half, half[1:]):
            lens.append(lens[-1] + (b - a).length)
        pts = [interp([(l, p.x, p.y) for l, p in zip(lens, half)], lens[-1] * k / 14) for k in range(15)]
        return pts + [(-x, z) for x, z in pts[-2:0:-1]]

    inner = curve([(507, 52), (528, 72), (545, 102), (549, 138), (547, 174), (507, 200)])
    lip = curve([(507, 32), (537, 58), (558, 96), (566, 140), (566, 188), (507, 214)])
    wide = curve([(507, 10), (540, 34), (565, 82), (578, 140), (594, 196), (507, 220)])
    back = curve([(507, 16), (540, 40), (560, 90), (562, 140), (545, 180), (507, 196)])
    stack = [(inner, -0.072, 1.0), (inner, -0.092, 1.02), (lip, -0.098, 1.0), (wide, -0.048, 1.0),
             (wide, 0.020, 0.99), (back, 0.078, 0.90), (back, 0.108, 0.62), (back, 0.120, 0.20), (back, 0.121, 0.02)]
    rr = []
    for k, (loop, y, sc) in enumerate(stack):
        ring = []
        for x, z in loop:
            top = max(0.0, (z - 1.70) / 0.10)
            low = max(0.0, (1.66 - z) / 0.12)
            yy = y + (0.050 * low if k < 4 else 0) - (0.024 if k < 3 else 0) * top
            ring.append(V((x * sc, yy, 1.64 + (z - 1.64) * sc)))
        rr.append(ring)
    rings("white", rr, cap=False)
    for k, r in ((1, 0.0048), (2, 0.0032)):
        tube("gold", rr[k], r, sides=3, closed=True)
    for s in (-1, 1):  # gold sprigs on the hood
        for pts in ([(540, 62), (556, 92), (550, 125), (562, 150)], [(556, 92), (570, 108), (570, 130)]):
            path = catmull([(s * (P(*p)[0]), -0.100 + 0.004 * i, P(*p)[1]) for i, p in enumerate(pts)], 8)  # on the hood, clear of the face
            tube("gold", path, [0.001, 0.003, 0.001], sides=3)
    # cowl down the back
    bind("spine")
    cowl = [B(*p) for p in [(408, 130), (466, 118), (524, 130), (528, 185), (500, 200), (466, 232),
                            (432, 200), (404, 185)]]
    panel("white", cowl, lambda x, z: 0.128 - abs(x) * 0.30 - max(0, z - 1.55) * 0.3, off=0.0, thick=0.03,
          trim=0, side=1)


# ------------------------------------------------------------------ chest and waist
def build_chest():
    piece("robe")
    bind("spine")
    tf = torso_front
    for s in (-1, 1):
        def m(pix):
            return pix if s < 0 else mir(pix)
        PP("gold", m([(432, 236), (466, 224), (500, 244), (503, 282), (485, 300), (455, 304), (430, 280)]), tf,
           off=0.006, step=0.009, trim_mat="blue", trim=0.005)
        scroll("gold", m([(440, 262), (455, 244), (480, 248), (488, 266), (472, 276), (464, 264), (474, 258)]),
               tf, off=0.012)
        scroll("gold", m([(446, 290), (462, 280), (486, 288), (498, 268)]), tf, off=0.012)
        PP("blue", m([(434, 196), (470, 188), (507, 228), (507, 246), (466, 216), (430, 228)]), tf, off=0.013)
        PP("white", m([(420, 222), (436, 232), (432, 300), (440, 345), (428, 342), (414, 300)]), tf, off=0.008)
        PP("blue", m([(428, 284), (452, 310), (507, 334), (507, 356), (448, 336), (426, 316)]), tf, off=0.015)
        PP("gold", m([(430, 318), (452, 338), (470, 372), (466, 392), (448, 368), (440, 344)]), tf, off=0.008)
        diamond((P(*m([(428, 318)])[0])[0], tf(*P(*m([(428, 318)])[0])) - 0.02, P(428, 318)[1]), 0.018, 0.034)
    PP("blue", [(490, 196), (524, 196), (532, 214), (507, 242), (482, 214)], tf, off=0.017)
    PP("gold", [(507, 292), (530, 322), (507, 346), (484, 322)], tf, off=0.019)
    PP("gold", [(466, 338), (490, 346), (507, 362), (524, 346), (548, 338), (534, 378), (507, 398), (480, 378)],
       tf, off=0.012)
    PP("blue", [(468, 372), (507, 402), (546, 372), (544, 388), (507, 418), (470, 388)], tf, off=0.015)
    PP("gold", [(474, 392), (507, 420), (540, 392), (534, 428), (507, 446), (480, 428)], tf, off=0.009)
    scroll("gold", [(488, 312), (507, 340), (526, 312)], tf, off=0.024)
    scroll("gold", [(490, 408), (507, 428), (524, 408)], tf, off=0.018)
    for py, w, h in ((222, 0.030, 0.048), (320, 0.020, 0.034), (380, 0.016, 0.028)):
        x, z = P(507, py)
        diamond((x, tf(x, z) - 0.028, z), w, h)
    # gorget and neck rings
    for z, rx, ry, r in ((1.525, 0.070, 0.050, 0.009), (1.548, 0.046, 0.043, 0.006)):
        tube("gold" if z > 1.53 else "blue",
             [V((rx * math.cos(q), ry * math.sin(q), z + 0.012 * math.sin(q)))
              for q in (2 * math.pi * j / 18 for j in range(18))], r, closed=True)


def build_waist():
    bind("cloth")
    cf = cloth_front
    PP("gold", [(432, 418), (470, 436), (507, 466), (544, 436), (582, 418), (590, 444), (548, 470), (507, 512),
                (466, 470), (424, 444)], cf, off=0.014, thick=0.012, trim=0.0055)
    PP("blue", [(446, 438), (472, 448), (507, 480), (542, 448), (568, 438), (566, 450), (540, 462), (507, 496),
                (474, 462), (448, 450)], cf, off=0.019, trim=0.003)
    PP("blue", [(478, 428), (507, 414), (536, 428), (528, 466), (507, 484), (486, 466)], cf, off=0.026)
    x, z = P(507, 446)
    diamond((x, cf(x, z) - 0.036, z), 0.052, 0.068, 0.016)
    for s in (-1, 1):
        def m(pix):
            return pix if s < 0 else mir(pix)

        def hip(x, z):
            rx, f, _ = interp(TORSO, z)
            return -0.085 + 0.55 * max(0.0, abs(x) - 0.07)
        PP("blue", m([(420, 428), (452, 450), (446, 500), (420, 540), (392, 560), (396, 500)]), hip, off=0.016,
           thick=0.014, trim=0.006)
        PP("gold", m([(396, 462), (424, 440), (418, 500), (388, 548)]), hip, off=0.026, trim_mat="gold")
        PP("white", m([(392, 466), (400, 520), (382, 566), (350, 606), (366, 540)]), hip, off=0.012)
        PP("white", m([(428, 490), (442, 500), (428, 560), (402, 606), (408, 548)]), hip, off=0.030)
        scroll("gold", m([(410, 455), (434, 470), (424, 500), (408, 492), (418, 480)]), hip, off=0.026)
        for px, py, w, h in ((434, 466, 0.020, 0.040), (404, 540, 0.020, 0.044), (386, 580, 0.018, 0.038)):
            x, z = P(*m([(px, py)])[0])
            diamond((x, hip(x, z) - 0.034, z), w, h)
        # belt band around the side and back
        tube("gold", [V((s * 0.118 * math.sin(a), -0.092 * math.cos(a), 1.105 + 0.025 * (1 - math.cos(a))))
                      for a in (math.pi * j / 15 for j in range(2, 16))], 0.011, squash=0.6)
        tube("blue", [V((s * 0.112 * math.sin(a), -0.088 * math.cos(a), 1.075 + 0.03 * (1 - math.cos(a))))
                      for a in (math.pi * j / 15 for j in range(2, 16))], 0.012, squash=0.6)


def build_skirt():
    bind("cloth")
    for s in (-1, 1):
        # navy main skirt: open in front, meets behind
        g = sheet("navy", s * 46, s * 180, 1.085, zig(0.24, 0.17, 3.5), (0.112, 0.088), (0.315, 0.29),
                  na=22, wave=0.05, inset="blue", off=0.0)
        # runes down the open front edge
        col = g[1]
        for k in range(4, 16, 2):
            a, b, d = col[k], g[2][k + 1], col[k + 2]
            tube("gold", [a.lerp(b, i / 4) for i in range(4)] + [b.lerp(d, i / 4) for i in range(5)], 0.0035, sides=4)
        for k, w in ((7, 0.030), (12, 0.022)):
            p = g[2][k]
            diamond(p * 1.0 + V((p.x, p.y, 0)).normalized() * 0.014, w, w * 2.1, 0.010, face=(p.x, p.y, 0.1))
        # white tails over the navy: front-side long, rear long
        front_tail = lambda u: 0.34 - 0.16 * math.sin(math.pi * u) ** 3 + 0.14 * u
        sheet("white", s * 82, s * 112, 1.07, front_tail, (0.122, 0.098), (0.38, 0.30), na=5, inset="gold",
              off=0.006)
        rear_tail = lambda u: 0.40 - 0.30 * math.sin(math.pi * u) ** 2
        g2 = sheet("white", s * 116, s * 150, 1.07, rear_tail, (0.122, 0.102), (0.40, 0.38), na=6, inset="gold",
                   off=0.012)
        for gg, i, j in ((g2, 3, 16), (g2, 3, 8)):
            p = gg[i][j]
            diamond(p + V((p.x, p.y, 0)).normalized() * 0.012, 0.022, 0.05, 0.008, face=(p.x, p.y, 0.15))
    cf, cb = cloth_front, cloth_back
    # front tabard: two tiers
    PP("white", [(466, 488), (548, 488), (546, 560), (538, 640), (558, 660), (532, 720), (507, 752), (482, 720),
                 (456, 660), (476, 640), (468, 560)], cf, off=0.006, trim=0.006)
    PP("white", [(486, 712), (528, 712), (534, 790), (546, 850), (507, 935), (468, 850), (480, 790)], cf,
       off=-0.004, trim=0.006)
    for pix in ([(474, 500), (484, 560), (478, 620)], [(540, 500), (530, 560), (536, 620)],
                [(486, 690), (507, 730), (528, 690)], [(492, 780), (507, 815), (522, 780)]):
        scroll("gold", pix, cf, off=0.017)
    PP("gold", [(507, 605), (540, 650), (524, 664), (507, 700), (490, 664), (474, 650)], cf, off=0.015)
    PP("blue", [(507, 624), (526, 650), (507, 682), (488, 650)], cf, off=0.022)
    x, z = P(507, 652)
    diamond((x, cf(x, z) - 0.032, z), 0.030, 0.052)
    # back tabard
    PP("white", [(432, 470), (500, 470), (496, 580), (500, 700), (516, 800), (520, 880), (466, 985), (412, 880),
                 (416, 800), (432, 700), (436, 580)], cb, side=1, off=0.006, trim=0.006)
    for py in (545, 680):
        PP("gold", [(436, py - 20), (466, py + 8), (496, py - 20), (492, py + 16), (466, py + 46), (440, py + 16)],
           cb, side=1, off=0.014)
    for py, w, h in ((562, 0.028, 0.048), (668, 0.028, 0.046), (880, 0.050, 0.120)):
        x, z = B(466, py)
        diamond((x, cb(x, z) + 0.028, z), w, h, face=(0, 1, 0))
    PP("gold", [(466, 820), (502, 872), (486, 892), (466, 950), (446, 892), (430, 872)], cb, side=1, off=0.012)


def build_shoulders():
    bind("shoulder")
    for s in (-1, 1):
        dome("gold", (s * 0.190, 0.005, 1.462), (0.078, 0.092, 0.070), 24, s)
        dome("gold", (s * 0.232, 0.005, 1.432), (0.066, 0.078, 0.058), 40, s)
        dome("white", (s * 0.262, 0.005, 1.412), (0.052, 0.064, 0.048), 52, s, 108)
        dome("blue", (s * 0.170, 0.000, 1.495), (0.058, 0.070, 0.048), 8, s, 80)
        blade(s, (392, 170), (288, 56), 0.040, 0.005, 0.060, bend=0.10)
        blade(s, (385, 185), (258, 112), 0.036, -0.010, 0.040, bend=0.09)
        blade(s, (372, 205), (250, 188), 0.032, -0.022, 0.022, bend=0.07)
        blade(s, (378, 225), (296, 234), 0.024, -0.040, -0.010, bend=0.03)
        blade(s, (405, 150), (370, 76), 0.022, 0.030, 0.070, bend=0.08)
        blade(s, (380, 190), (300, 130), 0.022, 0.050, 0.120, bend=0.08)
        for px, py, w, h in ((396, 158, 0.030, 0.056), (386, 212, 0.036, 0.052), (420, 186, 0.022, 0.040)):
            x, z = P(px, py)
            diamond((-s * x, -0.094 if py > 200 else -0.084, z), w, h, 0.014)
        diamond((s * 0.200, 0.100, 1.470), 0.040, 0.064, face=(0, 1, 0.2))


def build_arms():
    bind("arm")
    for s in (-1, 1):
        bind("arm")
        xs = [0.12 + 0.468 * i / 22 for i in range(23)]
        tube("suit", [V((s * x, 0, arm_at(x)[1])) for x in xs], [arm_at(x)[0] for x in xs], 10)
        band(s, 0.200, 0.262, 0.006, "navy")
        band(s, 0.282, 0.345, 0.012, "white", flare=0.014)
        band(s, 0.338, 0.372, 0.011, "blue")
        band(s, 0.425, 0.505, 0.009, "gold", flare=0.006)
        band(s, 0.450, 0.480, 0.018, "blue")
        piece("gloves")
        band(s, 0.548, 0.572, 0.008, "gold", flare=0.003)
        piece("robe")
        diamond((s * 0.465, -0.056, 1.412), 0.028, 0.040)
        piece("gloves")
        bind("arm")
        build_hand(s)
        piece("robe")
        bind("arm")

        def m(pix):
            return pix if s < 0 else mir(pix)
        yf = lambda x, z: -0.014
        PP("navy", m([(196, 268), (244, 266), (250, 300), (236, 330), (206, 340), (180, 368), (190, 330),
                      (176, 300)]), yf, off=0.030, trim=0.004)
        PP("white", m([(250, 268), (300, 264), (296, 320), (276, 345), (262, 312), (246, 322)]), yf,
           off=0.018, trim=0.0025)
        PP("gold", m([(176, 254), (214, 256), (222, 292), (196, 318), (190, 290), (172, 300)]), yf,
           off=0.040, trim=0.0035)
        PP("blue", m([(186, 263), (206, 266), (210, 288), (192, 300)]), yf, off=0.046, trim=0.0025)
        for pix, mat in (([(200, 300), (240, 290), (232, 356), (214, 328)], "navy"),
                         ([(236, 296), (282, 286), (270, 340), (252, 316)], "navy")):
            PP(mat, m(pix), lambda x, z: 0.03, off=0.0, trim=0.0035)
        # elbow spur
        tube("gold", [V((s * 0.43, 0.005, 1.39)), V((s * 0.40, 0.02, 1.345)), V((s * 0.355, 0.03, 1.325))],
             [0.011, 0.006, 0.001], 6)


def build_legs_armor():
    bind("shin")
    for s in (-1, 1):
        bind("shin")
        lf = leg_front(s)
        greave(s, 0.085, 0.455, 0.007, "white")
        greave(s, 0.150, 0.172, 0.012, "blue")
        greave(s, 0.085, 0.140, 0.014, "white")
        greave(s, 0.430, 0.490, 0.010, "gold")

        def m(pix):
            return pix if s < 0 else mir(pix)
        PP("gold", m([(428, 858), (452, 884), (482, 866), (496, 912), (484, 956), (466, 996), (450, 952),
                      (436, 912)]), lf, off=0.020, thick=0.012)
        PP("blue", m([(462, 890), (478, 912), (466, 960), (450, 915)]), lf, off=0.028)
        PP("gold", m([(458, 990), (474, 1028), (492, 1040), (478, 1072), (464, 1104), (448, 1048)]), lf, off=0.015)
        PP("blue", m([(464, 1020), (476, 1046), (464, 1076), (456, 1046)]), lf, off=0.022)
        scroll("gold", m([(458, 1000), (490, 1040), (478, 1110), (486, 1140)]), lf, off=0.012)
        PP("gold", m([(452, 1108), (478, 1082), (506, 1110), (492, 1124), (478, 1150), (464, 1124)]), lf,
           off=0.024)
        for px, py, w, h in ((465, 915, 0.022, 0.046), (478, 1112, 0.018, 0.030)):
            x, z = P(*m([(px, py)])[0])
            diamond((x, lf(x, z) - 0.034, z), w, h)
        # side fin on the knee
        tube("gold", [V((s * 0.095, -0.01, 0.43)), V((s * 0.122, -0.005, 0.50)), V((s * 0.128, 0.0, 0.575))],
             [0.016, 0.009, 0.001], 4, squash=0.45)
        diamond((s * 0.103, -0.02, 0.455), 0.022, 0.044, face=(s, -0.5, 0))
        # foot: pointed boot with heel
        bind("foot")
        cx = s * 0.047
        sec = [(0.048, 0.060, 0.026, 0.040), (0.025, 0.064, 0.036, 0.056), (-0.012, 0.058, 0.040, 0.052),
               (-0.060, 0.040, 0.040, 0.034), (-0.108, 0.027, 0.033, 0.025), (-0.150, 0.018, 0.018, 0.016),
               (-0.182, 0.012, 0.002, 0.006)]
        rr = [[V((cx + rx * math.cos(q), y, max(0.008, z + rz * math.sin(q))))  # above the sole plate
               for q in (2 * math.pi * j / 12 for j in range(12))] for y, z, rx, rz in sec]
        rings("white", rr)
        rings("gold", [[V((cx + (p.x - cx) * 1.08, p.y, p.z * 1.05)) for p in r] for r in rr[4:]])
        rings("blue", [[V((cx + (p.x - cx) * 1.07, p.y, 0.0 if p.z <= 0.0081 else p.z * 0.45)) for p in r] for r in rr[:5]])  # the sole
        for k in (1, 3, 4):
            tube("gold", [rr[k][j] + V((0, 0, 0.002)) for j in range(0, 7)], 0.006, sides=3)
        tube("gold", [V((cx, -0.085, 0.064)), V((cx, -0.14, 0.038)), V((cx, -0.19, 0.012))],
             [0.020, 0.012, 0.001], 4, squash=0.5)
        tube("gold", [V((cx, 0.040, 0.055)), V((cx, 0.052, 0.001))], [0.017, 0.008], 8)
        tube("gold", [V((cx - 0.028, -0.03, 0.010)), V((cx, -0.18, 0.008)), V((cx + 0.028, -0.03, 0.010))], 0.006, 5)
        greave(s, 0.070, 0.105, 0.017, "gold", trim=False)


# ------------------------------------------------------------------ back
def build_back():
    bind("spine")
    tb = torso_back
    PP("gold", [(466, 208), (512, 262), (466, 330), (420, 262)], tb, side=1, off=0.052, thick=0.02, trim=0.007)
    PP("blue", [(466, 222), (500, 262), (466, 312), (432, 262)], tb, side=1, off=0.058)
    x, z = B(466, 262)
    diamond((x, tb(x, z) + 0.068, z), 0.062, 0.100, 0.022, face=(0, 1, 0))
    for s in (-1, 1):
        def m(pix):
            return pix if s < 0 else mir(pix, 466)
        PP("gold", m([(390, 220), (420, 232), (500, 370), (478, 384)]), tb, side=1, off=0.012)
        PP("blue", m([(384, 232), (398, 236), (470, 356), (462, 372)]), tb, side=1, off=0.016)
        PP("white", m([(404, 250), (428, 290), (420, 330), (398, 300)]), tb, side=1, off=0.008)
        PP("gold", m([(396, 352), (466, 392), (466, 408), (400, 370)]), tb, side=1, off=0.010)
    PP("white", [(440, 330), (466, 320), (492, 330), (480, 370), (466, 400), (452, 370)], tb, side=1, off=0.020)
    PP("blue", [(448, 345), (466, 356), (484, 345), (466, 392)], tb, side=1, off=0.027)
    bind("cloth")
    PP("gold", [(420, 440), (466, 472), (512, 440), (504, 480), (466, 520), (428, 480)], cloth_back, side=1,
       off=0.020)
    x, z = B(466, 470)
    diamond((x, cloth_back(x, z) + 0.034, z), 0.050, 0.062, face=(0, 1, 0))


def build_streamers():
    bind("ribbon")
    def pt(px, py, y, s):
        x, z = P(px, py)
        return (-s * x, y, z)
    for s in (-1, 1):
        ribbon([pt(*a, s) for a in ((402, 232, 0.075), (388, 370, 0.11), (355, 540, 0.14), (282, 710, 0.17),
                                    (165, 838, 0.19), (78, 928, 0.19), (88, 1012, 0.17), (138, 1090, 0.15))],
               [0.035, 0.055, 0.080, 0.110, 0.140, 0.120, 0.065, 0.020], face=-s * 0.7)
        ribbon([pt(*a, s) for a in ((328, 252, 0.035), (318, 380, 0.09), (352, 560, 0.18), (330, 760, 0.27),
                                    (268, 880, 0.31), (262, 985, 0.31), (318, 1068, 0.29))],
               [0.028, 0.045, 0.070, 0.095, 0.115, 0.075, 0.020], face=-s * 1.2)


# ------------------------------------------------------------------ polish
def skirt_line(mat, s, angles_ts, params, r, lift):
    """a raised line drawn on a skirt panel: control points are (angle degrees, t)"""
    top, bot, r0, r1, wave = params
    pts = catmull([(a, t, 0) for a, t in angles_ts], 6)
    path = []
    for p in pts:
        a = math.radians(s * p.x)
        q = skirt_point(a, p.y, top, bot(abs(p.x)), r0, r1, wave)
        path.append(q + V((math.sin(a), -math.cos(a), 0)) * lift)
    tube(mat, path, [r * 0.3, r, r, r * 0.25], sides=3)


def build_polish():
    navy_bot = zig(0.24, 0.17, 3.5)
    for s in (-1, 1):
        bind("cloth")
        navy = (1.085, lambda a: navy_bot((a - 46) / 134), (0.112, 0.088), (0.315, 0.29), 0.05)
        for a, t in ((58, 0.50), (150, 0.42), (168, 0.66)):
            skirt_line("gold", s, [(a - 7, t + 0.12), (a, t + 0.02), (a + 6, t + 0.07), (a + 2, t + 0.13),
                                   (a - 1, t + 0.09)], navy, 0.0045, 0.010)
            skirt_line("gold", s, [(a, t + 0.02), (a + 3, t - 0.09), (a + 9, t - 0.12)], navy, 0.0035, 0.010)
        front = (1.07, lambda a: 0.34 - 0.16 * math.sin(math.pi * (a - 82) / 30) ** 3 + 0.14 * (a - 82) / 30,
                 (0.122, 0.098), (0.38, 0.30), 0.0)
        skirt_line("gold", s, [(90, 0.30), (101, 0.46), (93, 0.60), (103, 0.74), (97, 0.82)], front, 0.0045, 0.016)
        skirt_line("blue", s, [(94, 0.34), (106, 0.50), (99, 0.62), (107, 0.72)], front, 0.0035, 0.016)

        def m(pix):
            return pix if s < 0 else mir(pix)

        def mb(pix):
            return pix if s < 0 else mir(pix, 466)

        # waist and abdomen scrollwork
        bind("spine")
        scroll("gold", m([(476, 344), (466, 356), (478, 368), (486, 358)]), torso_front, off=0.020)
        scroll("gold", m([(480, 404), (492, 424), (504, 430)]), torso_front, off=0.020)
        scroll("gold", mb([(410, 236), (436, 262), (428, 292), (444, 316)]), torso_back, off=0.022, side=1)
        bind("cloth")
        scroll("gold", m([(486, 458), (472, 448), (456, 446)]), cloth_front, off=0.030)
        scroll("gold", m([(498, 540), (486, 566), (494, 590), (503, 578)]), cloth_front, off=0.018)
        scroll("gold", m([(498, 800), (488, 836), (496, 870), (507, 900)]), cloth_front, off=0.012)
        scroll("gold", mb([(452, 590), (440, 620), (452, 640)]), cloth_back, off=0.022, side=1)
        scroll("gold", mb([(448, 740), (432, 780), (446, 820), (460, 800)]), cloth_back, off=0.022, side=1)

        # second feather layer and studs on the pauldrons
        bind("shoulder")
        blade(s, (376, 190), (276, 92), 0.018, 0.028, 0.085, bend=0.11, inlay=False)
        blade(s, (368, 214), (270, 150), 0.018, 0.012, 0.070, bend=0.08, inlay=False)
        blade(s, (372, 228), (300, 262), 0.016, -0.030, 0.000, bend=-0.02, inlay=False)
        for px, py in ((352, 232), (372, 244), (396, 250)):
            x, z = P(px, py)
            diamond((-s * x, -0.090, z), 0.016, 0.024, 0.008, bezel=False)

        # bell cuff behind the hanging flaps
        bind("arm")
        for x0, x1, g0, g1, mat in ((0.372, 0.425, 0.026, 0.012, "navy"), (0.505, 0.540, 0.014, 0.006, "white")):
            rr = []
            for x, g in ((x0, g0), (x1, g1)):
                rad, z = arm_at(x)
                rr.append([V((s * x, (rad + g) * math.cos(q), z + (rad + g) * math.sin(q) - g * 0.5))
                           for q in (2 * math.pi * j / 10 for j in range(10))])
            rings(mat, rr, cap=False)
            tube("gold", rr[0], 0.0045, sides=3, closed=True)

        # boot wings
        bind("shin")
        for z, h in ((0.135, 0.085), (0.205, 0.060)):
            tube("gold", [V((s * 0.070, -0.004, z)), V((s * 0.096, 0.006, z + h * 0.55)),
                          V((s * 0.100, 0.020, z + h))], [0.012, 0.007, 0.001], 4, squash=0.45)
        scroll("gold", m([(470, 935), (462, 960), (468, 985)]), leg_front(s), off=0.040)

    # hood hem filigree
    bind("head")
    for s in (-1, 1):
        for pix in ([(546, 120), (558, 140), (552, 164), (564, 178)], [(528, 46), (548, 70), (556, 94)]):
            path = catmull([(s * P(*p)[0], P(*p)[1], 0) for p in pix], 5)
            tube("gold", [V((p.x, -0.108 + 0.5 * max(0, abs(p.x) - 0.05), p.y)) for p in path],
                 [0.001, 0.003, 0.001], sides=3)




# ------------------------------------------------------------------ the staff
def parts(arm):
    build_hood()
    piece("robe")
    bind("spine")
    torso_shell("suit", 0.865, 1.61, 0.0)
    bind("leg")
    for s in (-1, 1):
        leg_shell("suit", s, 0.07, 0.97, 0.0)
    for f in (build_chest, build_waist, build_skirt, build_shoulders, build_arms, build_legs_armor, build_back,
              build_streamers, build_polish):
        piece("robe")
        f()


run(lambda: build_goddess(FEMALE, PALETTE, parts, under="navy", brow="suit"))
