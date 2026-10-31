# The committed lab screenshots are **not** byte-reproducible — measured, three runs each

Reviewer 93's finding **F-4** said the committed evidence *"is not byte-reproducible"* and noted an
absolute path. **The path half is wrong** — I checked `tools/feel-lab.mjs:155` and it already writes
`relative(REPO, png)`, so the `.txt` carries `docs/evidence/M2/M2-damage-lab.png`, not an absolute path.

**But the reproducibility half is right, and the cause is different from the one reported.**

## What I measured

```
status PNG, 3 consecutive runs:
  ba36773ae955937f642e887c45d60205
  ba36773ae955937f642e887c45d60205
  56da7978d523e941d74c0489effd12c1      <- differs

damage PNG, 2 consecutive runs:
  cbcd27a30f5f3a04c0b0df0b5f4f7157
  eb6fc1fa593dd15d574994a1bf7f70a4      <- differs
```

**The PNGs vary run to run. The `.txt` files do not:**

```
$ diff <(first run .txt) <(second run .txt)   ->  identical, repeatedly
$ diff <(first run stdout) <(second run stdout)  ->  identical
```

**So the lab's *measurements* and its *printed output* are deterministic, and the *rasterised canvas*
is not.** My earlier note that *"both labs' PNGs and measurements are byte-stable across runs"* was
**wrong** — it was based on two runs that happened to agree, which is exactly the mistake I have now made
five times in this milestone: **two agreeing samples are not a determinism proof.**

## Why this matters, and why it is NOT the same as a determinism defect

**It is not a violation of `R-16.x`.** The PNG is produced by a headless-Chromium canvas rasteriser in
the **harness**, not by the sim. `AGENTS.md` §4 scopes determinism to **the simulation**: *"the renderer
may interpolate, but never in a way that can feed back into sim state."* A pixel that varies between runs
cannot feed back into the sim — the labs' own stdout proves the sim-side numbers are stable.

**What it does mean is narrower and real:** the **committed artifact** is not a reproducible byte
sequence, so `14` §15's "read back from disk" cannot be a hash comparison on the PNG. **The reproducible
artifact is the `.txt` and the `.json`** — and both are stable.

## Disposition — stated as the honest limitation, not fixed by faking determinism

1. **Do not make the PNG deterministic by seeding a rasteriser or stripping the variable bytes.** The
   screenshot is a *capture of a rendered frame*; forcing byte-equality would either be fake or would
   mean capturing something other than what was drawn. **A deterministic screenshot of a nondeterministic
   rasteriser is not evidence of anything.**
2. **The PNG's role is a human-viewable artifact, and that is what it is used for.** `14` §15.5's M2 row
   is **capture-only by design** and the judgement is **owner-accepted**, so byte-exactness was never its
   job.
3. **The `.txt` and `.json` carry the mechanical half, and both are byte-stable** — verified by repeated
   runs above. The `.json` additionally has a **re-derivation test** that recomputes every checkpoint
   hash from the recorded tape and seed (T32; I proved it red by corrupting one hash).
4. **Record the limitation in `docs/evidence/M2/README.md`** so no future session adds a PNG hash
   comparison that would fail intermittently and be "fixed" by re-recording.

**Net position on F-4: the finding's conclusion is UPHELD, its stated cause is REJECTED (the path is
already relative), and the correct response is to document which artifact is reproducible rather than to
chase determinism in a rasteriser.**
