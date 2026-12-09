# Self-hosted fonts

The interface faces of the HORDEN design system, served from `/fonts/` and declared by
`FONT_FACE_CSS` in `src/ui/root/kit/window-css.ts`. Each is licensed under the SIL Open Font
License 1.1; the licence text sits beside it. Nothing is fetched from a font service at runtime.

| File | Family | Upstream | Licence |
|---|---|---|---|
| `NotoSansTC-subset.woff2` (built from `NotoSansTC[wght].ttf`) | Noto Sans TC, variable 500–900, subset | https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/notosanstc | `NotoSansTC-OFL.txt` |
| `Cinzel-Bold.woff2` (built from `Cinzel[wght].ttf`) | Cinzel 700, Latin | https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/cinzel | `Cinzel-OFL.txt` |
| `PixelifySans-wght.ttf` (from `PixelifySans[wght].ttf`) | Pixelify Sans, variable 400–700 (keycaps) | https://github.com/google/fonts/tree/5bb28733cec313b63fbd415b574b5ae35c8aa8b8/ofl/pixelifysans | `PixelifySans-OFL.txt` |
| `Silkscreen-Bold.ttf` | Silkscreen Bold (the damage-number atlas, `R-29.8`) | https://github.com/google/fonts/tree/5bb28733cec313b63fbd415b574b5ae35c8aa8b8/ofl/silkscreen | `Silkscreen-OFL.txt` |
| `Cubic_11.woff2` | Cubic 11 (俐方體11號), v1.500 (CJK fallback) | https://github.com/ACh-K/Cubic-11/tree/4c566f7d6cc5c05ee360fe9cff56b5da1fcafd4d/fonts/web | `Cubic11-OFL.txt` |

The two built files are subsets, which the OFL permits (they keep the upstream names and
licence). Rebuild them when the interface gains a character the subset lacks
(`tests/unit/ui/font-subset.test.ts` fails then):

```text
node tools/fonts/collect-chars.mjs
python tools/fonts/subset-fonts.py <NotoSansTC[wght].ttf> <Cinzel[wght].ttf>
```

`subset-fonts.py` needs fontTools 4.60.1 with brotli. The same inputs give the same bytes.

Upstream SHA-256 of the built files' sources:

```text
864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f  NotoSansTC[wght].ttf
f4d83d34d1f6c741193e4acf4b3dff9531e5a67b6aa65228d00a7db72a4e0f34  Cinzel[wght].ttf
```

SHA-256 of the served files:

```text
f6c701b40b02b2ce706611beaad04b7168988c45c62ae5048380cc5249898514  NotoSansTC-subset.woff2
6fcf4d3d209f0cc395d04008fe1c07ba6c5d40198867fd10961e244b53045da2  Cinzel-Bold.woff2
9ba86cd010a4de309d263ceff8e8044092c9db7efda869620cb9ff1c4389e8a5  PixelifySans-wght.ttf
768476aa712d4f5c3e18d3bce80f980a8bd3f72b7094d22ec5e768df3acfed61  Silkscreen-Bold.ttf
d28e92846e00c3696b30d950d4eddf445dd90b2a970e67cdb629796c1997ef67  Cubic_11.woff2
```
