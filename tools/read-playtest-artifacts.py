#!/usr/bin/env python3
"""Read the M4 playtest artifacts back and report their measured contents.

This is the read-back half of `15` §11.5's M4 evidence. `AGENTS.md` §6 requires
that an artifact be read from disk rather than believed from a summary, and that
"a worker's report is a self-report, not evidence". A `.png` carries no numbers
and a `.webm` carries no counters, so this script exists to turn a capture into
numbers a reviewer can check.

It reports, per artifact file:

  * PNG — dimensions, the number of distinct colours, and the pixel count per
    `R-11.16` archetype tint lane. The lane census is the check that matters:
    the stress scene holds all five Survival archetypes, so a capture showing
    one lane means the crowd collapsed onto a single coordinate rather than
    rendering as a crowd.
  * WebM — the container's own duration and byte size, so "30 seconds" is read
    from the file rather than quoted from the run that made it.
  * JSON — the counter sample as stored.

Usage:  python3 tools/read-playtest-artifacts.py
Exit 0 when every expected file exists and is non-empty; 1 otherwise.

No third-party imports: PNG decoding is stdlib `zlib` so this runs anywhere the
repo does, with no new dependency for a verification script.
"""

from __future__ import annotations

import json
import re
import struct
import sys
import zlib
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAYTEST = ROOT / "artifacts" / "playtest"

# The palette's single declaration site (`AGENTS.md` §1). The tool **parses** it
# from the renderer rather than restating it: a restated copy had already drifted
# (lane 2 was written here as 77 while the renderer's `0.3 × 255` is 76),
# absorbed only by the match tolerance below. Deriving it means the two cannot
# diverge silently again.
PALETTE_SOURCE = ROOT / "src" / "render" / "harness" / "lab-renderer.ts"

# Tolerance for matching a decoded pixel to a palette lane. The shader writes
# the palette value straight through with no blending, so an exact match is
# expected; the tolerance only absorbs the PNG filter round-trip. It stays small
# deliberately — a loose tolerance is what hid the drifted lane-2 value.
TOL = 2

# The spatial cell edge, in pixels, for the crowd assertion (A1). The measure is
# the count of **distinct occupied `(lane, cell)` pairs** per lane.
CELL_PX = 16

# The sound crowd measure (A1). A lane counts as "spread" only if it occupies at
# least this many distinct 16 px cells. Derived, not guessed: on the verified
# `M4-stress.png` the five lanes occupy 527/437/288/281/183 cells, while each of
# the five lanes of a **collapsed** scene occupies exactly **1**. The floor sits
# ~40x above the collapsed case and well under the thinnest real lane, so it
# separates the two populations with wide margin in both directions.
MIN_CELLS_PER_LANE = 40

# The canvas clear colour (`gl.clearColor(0.05, 0.06, 0.09, 1)`), i.e. "no
# entity here". Anything else is drawn geometry or label text.
CLEAR = (13, 15, 23)


class PaletteError(Exception):
    """Raised when the palette cannot be derived from its authority."""


def _palette_from_source(path: Path) -> dict[int, tuple[str, tuple[int, int, int]]]:
    """Derive the tint palette from `lab-renderer.ts`, its single owner.

    Parses the exported `PALETTE` array of `[r, g, b]` floats in `0..1` and
    quantises each to 0-255 the way the framebuffer does (`round(v * 255)`).

    **Fails loudly rather than falling back.** If the declaration is reshaped and
    this parser stops matching, the tool must say so: a silent fallback to a
    stale hard-coded table is precisely the defect this function removes.
    """
    text = path.read_text(encoding="utf-8")
    match = re.search(r"export const PALETTE[^=]*=\s*\[(.*?)\n\];", text, re.S)
    if match is None:
        raise PaletteError(
            f"{path}: could not find the exported PALETTE declaration. This tool derives "
            "the palette from that file (AGENTS.md §1: one declaration site); if the "
            "declaration moved or was reshaped, update _palette_from_source."
        )

    rows = re.findall(r"\[\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\]", match.group(1))
    if not rows:
        raise PaletteError(f"{path}: the PALETTE declaration parsed to zero rows.")

    # Lane index is the row's declaration position, matching the renderer's
    # `PALETTE[tint % PALETTE.length]` lookup.
    labels = {
        0: "unspecified/grey",
        1: "basic_crawler",
        2: "fast_skitter",
        3: "tank_bulwark",
        4: "ranged_spitter",
        5: "explosive_bloom",
        6: "elite_alpha",
    }
    palette: dict[int, tuple[str, tuple[int, int, int]]] = {}
    for idx, (r, g, b) in enumerate(rows):
        palette[idx] = (
            labels.get(idx, f"lane_{idx}"),
            (
                int(round(float(r) * 255)),
                int(round(float(g) * 255)),
                int(round(float(b) * 255)),
            ),
        )
    return palette


PALETTE = _palette_from_source(PALETTE_SOURCE)

# The five `R-11.16` Survival archetype lanes `fight-lab`'s `TINT_BY_ID` assigns.
ARCHETYPE_LANES: tuple[int, ...] = (1, 2, 3, 4, 5)


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c


def decode_png(path: Path) -> tuple[int, int, list[bytes]]:
    """Decode an 8-bit truecolour PNG into unfiltered scanlines.

    Supports colour type 2 (RGB) and 6 (RGBA), bit depth 8 — which is what
    Playwright's `page.screenshot` produces. Anything else raises, rather than
    silently reporting an empty image.
    """
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path}: not a PNG")
    width, height = struct.unpack(">II", data[16:24])
    bit_depth, colour_type = data[24], data[25]
    if bit_depth != 8 or colour_type not in (2, 6):
        raise ValueError(f"{path}: unsupported bit depth {bit_depth} colour type {colour_type}")
    channels = 3 if colour_type == 2 else 4

    i, idat = 8, bytearray()
    while i < len(data):
        (length,) = struct.unpack(">I", data[i : i + 4])
        kind = data[i + 4 : i + 8]
        if kind == b"IDAT":
            idat += data[i + 8 : i + 8 + length]
        i += 12 + length
    raw = zlib.decompress(bytes(idat))

    stride = width * channels
    previous = bytearray(stride)
    rows: list[bytes] = []
    pos = 0
    for _ in range(height):
        filt = raw[pos]
        pos += 1
        line = bytearray(raw[pos : pos + stride])
        pos += stride
        if filt:
            for x in range(stride):
                a = line[x - channels] if x >= channels else 0
                b = previous[x]
                c = previous[x - channels] if x >= channels else 0
                if filt == 1:
                    line[x] = (line[x] + a) & 0xFF
                elif filt == 2:
                    line[x] = (line[x] + b) & 0xFF
                elif filt == 3:
                    line[x] = (line[x] + (a + b) // 2) & 0xFF
                elif filt == 4:
                    line[x] = (line[x] + _paeth(a, b, c)) & 0xFF
                else:
                    raise ValueError(f"{path}: unknown filter {filt}")
        rows.append(bytes(line))
        previous = line
    return width, height, rows


def lane_census(path: Path) -> dict:
    """Count pixels per palette lane, and measure **where** each lane is drawn.

    The spatial half is the part that matters (A1). A colour count alone cannot
    tell a real crowd from a collapsed one: five lanes rendered as a 5-pixel
    stack still put every lane's colour on the canvas, so `lanes_present` reads
    "5 of 5" and the pre-fix failure mode is reported as a pass. The sound
    measure is the count of **distinct occupied `(lane, cell)` pairs** per lane,
    which is large only when a lane genuinely covers the arena.

    Measured on the verified capture: lanes occupy 527/437/288/281/183 cells of
    `CELL_PX` px. On a five-lane collapse each lane occupies exactly 1.
    """
    width, height, rows = decode_png(path)
    # Sample every pixel: the capture is ~1.9M pixels and the census is the
    # evidence, so subsampling could report a lane as absent when it is merely
    # thin. 2M iterations in Python is ~1s, acceptable for a read-back.
    colours: Counter[tuple[int, int, int]] = Counter()
    cells: dict[int, set[tuple[int, int]]] = {idx: set() for idx in PALETTE}
    for y, row in enumerate(rows):
        for x in range(0, width * 3, 3):
            pixel = (row[x], row[x + 1], row[x + 2])
            colours[pixel] += 1
            for idx, (_name, (pr, pg, pb)) in PALETTE.items():
                if (
                    abs(pixel[0] - pr) <= TOL
                    and abs(pixel[1] - pg) <= TOL
                    and abs(pixel[2] - pb) <= TOL
                ):
                    cells[idx].add((x // 3 // CELL_PX, y // CELL_PX))
                    break

    lanes = {idx: 0 for idx in PALETTE}
    for (r, g, b), count in colours.items():
        for idx, (_name, (pr, pg, pb)) in PALETTE.items():
            if abs(r - pr) <= TOL and abs(g - pg) <= TOL and abs(b - pb) <= TOL:
                lanes[idx] += count
                break

    drawn = sum(v for k, v in colours.items() if k != CLEAR)
    lane_cells = {idx: len(cells[idx]) for idx in PALETTE}
    archetype_cells = {idx: lane_cells[idx] for idx in ARCHETYPE_LANES}
    return {
        "width": width,
        "height": height,
        "distinct_colours": len(colours),
        "drawn_pixels": drawn,
        "clear_pixels": colours.get(CLEAR, 0),
        "lanes": lanes,
        "lanes_present": sorted(i for i, n in lanes.items() if n > 0 and i != 0),
        "lane_cells": lane_cells,
        "archetype_cells": archetype_cells,
        "collapsed_lanes": sorted(
            i for i in ARCHETYPE_LANES if 0 < archetype_cells[i] < MIN_CELLS_PER_LANE
        ),
        "spread_lanes": sorted(i for i in ARCHETYPE_LANES if archetype_cells[i] >= MIN_CELLS_PER_LANE),
        "top_colours": colours.most_common(8),
    }


def _vint(buf: bytes, pos: int) -> tuple[int, int]:
    """Read an EBML variable-length integer; returns (value, next position)."""
    first = buf[pos]
    length, mask = 1, 0x80
    while length <= 8 and not (first & mask):
        mask >>= 1
        length += 1
    value = first & (mask - 1)
    for k in range(1, length):
        value = (value << 8) | buf[pos + k]
    return value, pos + length


def _find_element(buf: bytes, target: bytes) -> bytes | None:
    """Return the payload of the first element whose id matches `target`.

    A flat scan for the 2-4 byte id followed by a well-formed size is enough
    here: the ids we want (`TimecodeScale` 0x2AD7B1, `Duration` 0x4489) are
    unambiguous in a live-recorded WebM, and a full EBML tree walk would be a
    lot of machinery for two reads. The id's *payload* is returned so the caller
    decodes it according to its own type.
    """
    start = 0
    while True:
        at = buf.find(target, start)
        if at < 0:
            return None
        try:
            size, payload = _vint(buf, at + len(target))
        except IndexError:
            return None
        if 0 < size <= 8 and payload + size <= len(buf):
            return buf[payload : payload + size]
        start = at + 1


def webm_info(path: Path) -> dict:
    """Byte size plus the container's own duration, when it states one.

    `Duration` is a float in `TimecodeScale` units (default 1 ms). Playwright's
    live recording does write it, so the clip's length can be read from the file
    instead of quoted from the run that produced it — which is the point: the
    row says "30 seconds" and this is what makes that checkable by a reviewer.
    """
    data = path.read_bytes()
    info: dict = {"bytes": len(data), "duration_s": None, "timecode_scale_ns": None}

    scale_payload = _find_element(data, b"\x2a\xd7\xb1")  # TimecodeScale
    if scale_payload:
        info["timecode_scale_ns"] = int.from_bytes(scale_payload, "big")

    dur_payload = _find_element(data, b"\x44\x89")  # Duration
    if dur_payload is not None:
        raw = (
            struct.unpack(">f", dur_payload)[0]
            if len(dur_payload) == 4
            else struct.unpack(">d", dur_payload)[0]
            if len(dur_payload) == 8
            else None
        )
        scale = info["timecode_scale_ns"] or 1_000_000
        if raw is not None:
            info["duration_s"] = round(raw * scale / 1e9, 3)
    return info


def main() -> int:
    expected = [
        "M4-fight-30s.webm",
        "M4-caps.json",
        "M4-fight.txt",
        "M4-stress.png",
        "M4-stress-counters.json",
        "M4-stress.txt",
    ]
    if not PLAYTEST.is_dir():
        print(f"MISSING directory: {PLAYTEST}")
        return 1

    failures: list[str] = []
    print(f"artifacts/playtest/ — read back from disk\n")

    for name in expected:
        path = PLAYTEST / name
        if not path.is_file():
            failures.append(f"{name}: MISSING")
            print(f"  {name:28s} MISSING")
            continue
        if path.stat().st_size == 0:
            failures.append(f"{name}: zero bytes")
            print(f"  {name:28s} ZERO BYTES")
            continue
        print(f"  {name:28s} {path.stat().st_size:>8d} bytes OK")

    print()
    png = PLAYTEST / "M4-stress.png"
    if png.is_file():
        census = lane_census(png)
        print(f"M4-stress.png  {census['width']}x{census['height']}")
        print(f"  distinct colours : {census['distinct_colours']}")
        print(f"  drawn pixels     : {census['drawn_pixels']} (clear {census['clear_pixels']})")
        print(f"  R-11.16 tint lanes (cells = distinct {CELL_PX}px cells occupied):")
        for idx in sorted(PALETTE):
            if idx == 0:
                continue
            label, rgb = PALETTE[idx]
            n = census["lanes"][idx]
            cell_count = census["lane_cells"][idx]
            in_archetype_set = idx in ARCHETYPE_LANES
            if n == 0:
                mark = "ABSENT  "
            elif in_archetype_set and cell_count < MIN_CELLS_PER_LANE:
                mark = "COLLAPSED"
            else:
                mark = "spread  "
            print(
                f"    lane {idx} {label:16s} rgb{rgb} {mark} {n:>7d} px  {cell_count:>5d} cells"
            )

        present = census["lanes_present"]
        collapsed = census["collapsed_lanes"]
        spread = census["spread_lanes"]
        print(f"  lanes present    : {len(present)} of 5 -> {present}")
        print(f"  lanes spread     : {len(spread)} of 5 (>= {MIN_CELLS_PER_LANE} cells) -> {spread}")

        # A1: the assertion is SPATIAL. Patching only the `present < 5` threshold
        # would leave the stacked-lanes case passing, because a 5-pixel stack
        # still puts all five colours on the canvas.
        if len(present) < 5:
            failures.append(
                f"M4-stress.png: only {len(present)} of the five R-11.16 lanes rendered"
            )
            print(
                f"\n  WARNING: only {len(present)} of the five R-11.16 lanes rendered.\n"
                "  The scene holds all five archetypes, so a missing lane means the\n"
                "  entities are occluding one another or collapsing onto one point —\n"
                "  check `publishRenderSnapshot`'s row handling before citing this PNG."
            )
        if collapsed:
            failures.append(
                "M4-stress.png: lane(s) "
                + ", ".join(str(i) for i in collapsed)
                + f" occupy < {MIN_CELLS_PER_LANE} distinct {CELL_PX}px cells (crowd collapsed)"
            )
            print(
                f"\n  WARNING: lane(s) {collapsed} are present as COLOUR but occupy fewer\n"
                f"  than {MIN_CELLS_PER_LANE} distinct {CELL_PX}px cells. Every lane's colour being\n"
                "  on the canvas does NOT mean the crowd rendered: five lanes stacked in\n"
                "  a 5-pixel block satisfy the colour count and are the exact pre-fix\n"
                "  failure mode. This is a spatial assertion — assert WHERE, not how many."
            )
        if not present and not collapsed:
            failures.append("M4-stress.png: no R-11.16 lane rendered at all")
        print()

    counters = PLAYTEST / "M4-stress-counters.json"
    if counters.is_file():
        c = json.loads(counters.read_text())
        print("M4-stress-counters.json")
        for key in ("runTimeS", "tick", "enemiesAlive", "maxEnemiesAlive", "pooledAlive",
                    "projectilesAlive", "accumulator", "atConcurrencyCap", "droppedByCap"):
            if key in c:
                print(f"  {key:20s} {c[key]}")
        print()

    webm = PLAYTEST / "M4-fight-30s.webm"
    if webm.is_file():
        info = webm_info(webm)
        print("M4-fight-30s.webm")
        print(f"  bytes            : {info['bytes']}")
        print(f"  container        : WebM/EBML")
        dur = info["duration_s"]
        print(f"  duration         : {dur if dur is not None else 'not stated by the container'}")
        if dur is not None and not (29.0 <= dur <= 32.0):
            print(f"  WARNING: duration {dur}s is outside the 30s window `15` §1698 requires.")
        print()

    caps = PLAYTEST / "M4-caps.json"
    if caps.is_file():
        c = json.loads(caps.read_text())
        print("M4-caps.json")
        print(f"  scene            : {c.get('scene')}")
        print(f"  captureSeconds   : {c.get('captureSeconds')}")
        print(f"  captureElapsedMs : {c.get('captureElapsedMs')}")
        for i, s in enumerate(c.get("samples", [])):
            print(
                f"  sample {i}: t={s['runTimeS']:.2f}s tick={s['tick']} "
                f"alive={s['enemiesAlive']}/{s['maxEnemiesAlive']} "
                f"pooled={s['pooledAlive']} cap={s['atConcurrencyCap']} drops={s['droppedByCap']}"
            )
        print()

    if failures:
        print("FAILURES:")
        for f in failures:
            print(f"  - {f}")
        return 1
    print("all expected artifacts present and non-empty")
    return 0


if __name__ == "__main__":
    sys.exit(main())