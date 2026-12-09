"""Build the self-hosted UI faces in public/fonts/ from their upstream variable fonts.

  python tools/fonts/subset-fonts.py <NotoSansTC[wght].ttf> <Cinzel[wght].ttf>

Needs fontTools with brotli (`pip install fonttools brotli`); it is a build step run by hand
when the character set changes, never at runtime. Outputs:

- NotoSansTC-subset.woff2: the weight axis pinned to 500..900 (the 500, 700 and 900 weights of
  the type scale) and the glyphs of tools/fonts/noto-sans-tc-chars.txt
  (written by collect-chars.mjs).
- Cinzel-Bold.woff2: a static 700 instance, Basic Latin and Latin-1 only (the wordmark and
  the fantasy titles).
"""

import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent.parent / "public" / "fonts"


def read_charset() -> list[int]:
    codes = []
    for line in (HERE / "noto-sans-tc-chars.txt").read_text("utf8").splitlines():
        line = line.strip()
        if line:
            codes.append(int(line[2:], 16))
    return codes


def write_subset(font: TTFont, codes: list[int], axes: dict, out: pathlib.Path) -> None:
    """Subset the variable font first, then pin its axes: instancing a whole CJK font before
    subsetting trips fontTools on its lazily loaded glyph variations."""
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.hinting = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=codes)
    subsetter.subset(font)
    font = instancer.instantiateVariableFont(font, axes)
    font.flavor = "woff2"
    font.recalcTimestamp = False  # the head table keeps the upstream date: same input, same bytes
    font.save(out, reorderTables=True)
    print(f"{out.name}: {out.stat().st_size} bytes")


def main() -> None:
    noto_path, cinzel_path = sys.argv[1], sys.argv[2]
    write_subset(TTFont(noto_path), read_charset(), {"wght": (500, 900)}, OUT / "NotoSansTC-subset.woff2")
    latin = list(range(0x20, 0x7F)) + list(range(0xA0, 0x100))
    write_subset(TTFont(cinzel_path), latin, {"wght": 700}, OUT / "Cinzel-Bold.woff2")


if __name__ == "__main__":
    main()
