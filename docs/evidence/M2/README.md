# M2 evidence — §11.3 feel-check harness

Committed browser/sim evidence for `15-roadmap.md` §11.3's M2 feel-check labs,
per `14-testing.md` §15 (a **named artifact with the exact command that produced
it**, committed so it can be read back from disk).

These files were previously written to `artifacts/playtest/`, which is gitignored
scratch — so the evidence was never committed and could not be read back. They
now live here.

| File | What it shows |
|---|---|
| `M2-damage-lab.png` | the damage lab, captured from a real headless Chromium run of the §11.3 harness |
| `M2-damage-lab.txt` | the damage lab's measured numbers (`R-6.13`) printed by `pnpm feel` |
| `M2-status-lab.png` | the status lab, captured the same way |
| `M2-status-lab.txt` | the status lab's measured numbers (`R-8.4` stacking, `R-8.5` periodic ticks) |

## The commands that produce them

Both are real, runnable, and exit 0. Neither blocks.

```
pnpm feel --lab damage
pnpm feel --lab status
```

`pnpm feel` runs the lab **headlessly against the sim**
(`tools/feel-lab.mjs`): it starts a dev server only long enough to load the page,
has headless Chromium run the real sim and the real WebGL2 lab render, reads the
lab's measured numbers from the `window.__feelObservation` hook the harness
publishes, writes the full-page PNG here, prints the numbers as text, and exits
0. The interactive path is separate and still available:

```
pnpm feel:serve --lab damage      # opens a browser, blocks (the old behaviour)
```

The browser suite produces the same PNG paths as a second, independent capture:

```
pnpm run test:browser -- --grep "@M2"
```

`tests/browser/m2-feel-harness.spec.ts` asserts a **pixel-derived metric** (the
canvas capture's distinct-colour count and non-background pixel count) and drives
a **vacuity control** (`__renderEmpty`, which draws one empty frame) that must
collapse the metric to one colour and zero non-background pixels. The old
`statSync(path).size > 0` assertion could not fail — a blank-screen PNG passes
it.

## Measured values (from a decoded capture)

The full-page captures are **1288×1500**, background `(13,15,23)`; a decoded
capture carries **~179 distinct colours** and **~90,360 non-background pixels**
(the white lane `(255,255,255)` is ~87,918 px). The **status lab** carries
**1,400 px of the Shock/yellow lane `(224,209,87)`** (`lab-renderer.ts` palette
lane 4, tinted on its fixture targets) that the damage lab does not — the two
labs are visually distinct, not the same capture twice.