# M6 — Render and presentation — implementation plan

**Derives from:** `15-roadmap.md` §5 M6 (Goal / Read / Deliverables / Exit gate / Non-goals /
Blocks), §3.1, §3.3 (objects and the model pipeline).
**Status:** not started. **Owner doc(s):** `09-presentation.md` (the R3F scene, per-class
strategies, VFX, audio, the **asset pipeline** at §11), `13-performance.md` §7/§9 (the budgets and
the tiers), `02-simulation.md` §9.1 (`RenderSnapshot`), `16-object-specs.md` (the per-object specs
and the placeholder set).

> `15` §5 M6 says *what* and *when*. This document says **how**. **Where it would repeat `15`, it
> cites `15` by section**; every rule number is an `R-*` ID, never restated (`AGENTS.md` §1).

## 1. What this milestone is (citing `15`)

M6 is **the first milestone where the game is rendered in a browser** (`15` §3.1). The M5 replay
*renders* — rooms, enemies, VFX, damage numbers, camera — and the frame budget is measured on the
stress scene at all three tiers (`15` §5 M6). It is a **replay, not a game**: input is not wired to
a controllable character (`15` §3.1). M6 also ships **the placeholder object set and the model
import pipeline** — *"this is the first milestone that needs a mesh for anything, so it is the first
that needs the objects and the intake path that produces them"* (`15` §5 M6).

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — moving 3D** (`15` §3.1's M6 row). This is the **first milestone where the game is rendered in a browser** — the game becomes visible to an ordinary visitor for the first time since M0's blank canvas. | **Almost** (`15` §3.1's M6 row). *"It is a **replay, not a game** — input is not wired to a controllable character yet."* The honest summary: M6 gives you **something to watch**, M7 gives you **something to play**. | **The frame-time breakdown per `13` §7** — `15` §3.2 names this as M6's own extension: *"M6 the frame-time breakdown per `13` §7."* The surface already exists in design: `13` §11.3's in-game overlay, **toggled by `F3` and the URL flag `?perf=1`** (so an automated Playwright run can force it on or leave it off), off by default, excluded from shipping builds unless the dev flag is set. |

**The dev affordance is designed, not invented — and it has a cost line.** `13` §11.3 fixes the
toggle, the default (off) and the build exclusion; `PERF_PROFILER_BUDGET_MS` is `13` §2.1's own line,
not a new number. **`13` §11.4 is binding and M6 must honour it:** *"the profiler is write-only from
the sim's perspective."* Sim systems increment plain counters in a `PerfCounters` struct (L0
`core`); **there is no `sim` → profiler-overlay path**, and a system that read frame time to change
its work would be a determinism defect. `13` §11.5: the tier detector is the **one** legitimate
reader of frame time and it lives **outside** the sim.

## 3. Exit gate — exactly how it is checked

M6's gate is the milestone with the most parts. **All four halves are required.**

```
<pm> run test:browser -- --grep "@M6"     # per 14 §15.5's M6 row
<pm> run test:perf                        # the 13 §10 stress scene; see the command note below
```

| # | Half | Pass condition | Source |
|---|---|---|---|
| **1** | **The replay renders** | `window.__horden.isRunning()` resolves true within the boot budget; `phase()` is reported; `renderStats().triangles > 0` **and** `renderStats().calls > 0` (a mounted-but-empty scene **fails** this); zero console errors. | `14` §15.5's M6 row |
| **2** | **Budgets at all three tiers** | `renderStats().calls` ≤ `13` §7.1's budget and `.triangles` ≤ §7.2's, measured at **High/Med/Low**, with the **profiler output pasted**. | `15` §5 M6; `13` §7.1/§7.2 |
| **3** | **Tier-invariance of gameplay** | Tier changes must not alter a single gameplay outcome — rerun the M1 replay at each tier and confirm an **identical hash** (`13` §9.5's correctness rule). | `15` §5 M6; `13` §9.5 |
| **4** | **Every MVP object resolves** | Every object in `16-object-specs.md` resolves to a **real asset or a labelled placeholder**, **and** the intake step **rejects a deliberately non-conforming model** with a named error (file, field, violated contract line) rather than silently accepting it. | `15` §5 M6 |
| **5** | **The harness is deleted** | `src/render/harness/**` is **deleted**, asserted by a **file-existence check in the architecture suite** (`tests/architecture/**`, M0's), beside the layer rules it already enforces. | `15` §11.3.5; `15` §5 M6 |

**Artifacts (named, per `14` §15.5):** `artifacts/browser/M6-replay.png` +
`artifacts/browser/M6-counters.json` (the sampled counter values, **with the scene-load counts that
prove the sample was taken at load**).

**Playwright DOES apply to M6** — this is a **real browser gate**, not a capture-only row. `14`
§15.5's M6 row names `pnpm test:browser -- --grep "@M6"`, and its gate condition is: *"**PASS** iff
the counters are non-zero **and** within `13` §7.1/§7.2. **FAIL** on zero counters (nothing
rendered), on an over-budget counter (gates A7/A8 of `13` §12), or on any console error."*
**Contrast with M2–M5, which must NOT ship a Playwright assertion** (`14` §15.5's M2–M5 row).

> **Command note — a real gap in the perf half.** `13` §12's gates are read via `tests/perf/**`
> (**M6's own write scope**), and `14` §3's stage-6 gate is `pnpm build && pnpm test:browser`; the
> authoritative A1–A4/A7/A8 run is `tests/perf/render-budget.spec.ts` (`14` §3's row 6/row 734).
> **`15` §5 M6 names no perf command**, and `pnpm test:perf` above is **this plan's composition from
> `14` §3's stage table, not a command `15` declares.** Per `AGENTS.md` §10 the command surface is a
> declared TODO and *"Do not guess a command to fill a row"*; the dispatch must confirm this row
> against `14`'s stage table before it is quoted as evidence.

**The §11.5 M6 playtest row is split, and the halves are governed differently.** The **mechanical
half is `14` §15.5's M6 row unchanged** (counters non-zero and within `13` §7.1/§7.2,
tier-invariant hash, zero console errors) — **machine-verified**. The **subjective half** —
`pnpm feel` → `artifacts/playtest/M6-camera.webm` — asks whether the camera and VFX **serve** the
fight or obscure it; it is `09` §12's own readability rule and **owner-accepted, not
machine-verified** (`15` §11.5).

## 4. Work breakdown — ordered tasks

Scopes are `15` §5 M6's, including its two corrections: `src/ui/sim-bridge/**` (not
`services/sim-bridge`, per the LAY-1 resolution and `IR-5a`) and the FIX 2 addition of
`src/services/assets/**` + `src/services/audio/**`.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | **The object-spec join.** Every MVP object resolves to its spec record: `objectId`, class, collision shape, dimensions, budgets, clips, `glbPath`, `status`. | the object records in `11-content-schemas.md`'s schema + `16`'s roster; consumption in `src/render/**` and `src/services/assets/**` | **M5's gate landed** | `15` §5 M6: *"every MVP object in `16-object-specs.md` resolves to a real asset or a labelled placeholder."* **`status: placeholder` is a legal shipped state** (`09` §11.10) | M |
| **T2** | **The asset intake pipeline: converter + validator.** Build-time conversion of glTF/GLB/FBX/OBJ into a conforming GLB, with the hard/warning error classes. | `src/services/assets/**`; the converter's build step; manifests at `content/assets/<assetId>.asset.json` | T1 | A **deliberately non-conforming model is rejected** with file, field and **violated contract line**; a conforming one passes through | L |
| **T3** | **The per-asset manifest set.** One manifest per asset that needs declarations. | `content/assets/<assetId>.asset.json` | T2 | Manifest carries **only what the converter cannot infer** (`09` §11.6.1); *"a field that is absent is absent — it is not defaulted to a fabricated value"* | M |
| **T4** | **The placeholder object set.** The full greybox pass, built to `16` §5.1's build sheet. | `public/assets/models/**`; the placeholder construction in `src/render/**` | T1 | Every placeholder is **sized by `16` §5.1**, has the clips its class requires, **pivot at feet centre and `+Z` forward**, and renders **through the same code path as the final asset** (`16` §5.3 point 5 — *"A placeholder that takes a special code path is a defect"*) | L |
| **T5** | **The GLB/texture loader.** Runtime load of conforming GLBs only, with the fallback policy. | `src/services/assets/**` | T2, T3 | **The loader only ever sees a conforming GLB** (`09` §11.6.2); a failed load substitutes a sized placeholder primitive and logs a diagnostic naming the file **and** the asset id; `R-18.16` holds — *"a missing asset never alters sim state"* | M |
| **T6** | **The R3F scene + the canvas host fill.** Root scene graph, the three scene-graph roots. | `src/render/**` (`render/scene/**` — **created by M0**, *filled* here: `15` §5 M0 says *"M6 **fills** `render/scene`; it does not create it"*) | — | One canvas, one loop, one skeleton (`09` §2.1); **what React builds once vs what the driver mutates per frame** is respected (`09` §2.2) | M |
| **T7** | **Per-class rendering strategy + instancing.** The strategy table implemented as written. | `src/render/**` (`render/actors/**`) | T6 | The rule is mechanical: **does a mesh-kind ever exceed `PERF_INSTANCE_THRESHOLD` in the frustum?** If yes it is instanced **by construction, not by judgement** (`09` §3.2; `13` §7.4) | L |
| **T8** | **The instance-data bridge.** Snapshot → GPU, with `alpha` interpolation between the two most recent sim states. | `src/render/**` | T7 | **The bridge allocates nothing per frame** (`09` §4.4) — asserted, not reviewed | M |
| **T9** | **The camera rig.** Follow spring, pitch/yaw clamps, collision push-in, lock-on and boss framing, screen shake. | `src/render/**` | T8 | **Camera reads `lockOnHandle`, which the sim already publishes** — `15` §5 M6: *"Render therefore re-derives nothing; it reads the handle the sim publishes."* **No render-derived value flows back into `InputFrame.aimYaw`** (`R-14.8`) | M |
| **T10** | **VFX.** The effect registry, particle strategy and limits, the event bindings, the global budget and overflow policy. | `src/render/**`; effect records | T8 | The **event names are verbatim from `02` §8.2**; the effect budget and overflow policy are `09` §6.5's; a registered effect either plays or is not registered (`09` §11.10 — fake functionality forbidden) | L |
| **T11** | **Damage numbers + hit flash.** Damage numbers, hit flash, crit indicators, level-up/evolution presentation. | `src/render/**` | T10 | The **overflow policy is the owner's** — `15` §5 M7's A4 closure: `08` withdrew "accumulate"; the policy is `13`'s, with `09`'s below-the-cap aggregation | M |
| **T12** | **Telegraph presentation.** | `src/render/**` | T10 | **Timing is locked to sim ticks, never frame time** (`09` §8.1) | M |
| **T13** | **The audio bus.** | `src/services/audio/**` (`cues.ts`, the bus layout) | T6 | Voice limits and the steal policy are `09` §9.5's; a failed cue is **skipped, counted and logged — audio is never blocking** (`09` §11.9); browser autoplay-unlock is handled (`09` §9.6) | M |
| **T14** | **The UI sim-bridge.** Writes the UI projection into the Zustand store. | `src/ui/sim-bridge/**` | T6 | **L5, not L3** — the LAY-1 fix (`10` §2.3, `IR-5a`). The bridge *writes* the UI projection; it is **not** a path for UI to read the sim | S |
| **T15** | **The perf overlay.** The `13` §11.1 metric table, `F3` / `?perf=1` toggle, off by default. | `src/render/**`, `src/ui/**` | T7, T10 | **Write-only from the sim's perspective** (`13` §11.4): counters incremented by sim, read by the overlay, **no sim → overlay path**; cost is `PERF_PROFILER_BUDGET_MS` (`13` §2.1) | M |
| **T16** | **Tier detection + application.** The detector, the hysteresis rule, the tier application points. | `src/services/**` (outside sim — `13` §11.5), `src/render/**` | T7, T15 | `13` §9.4's hysteresis (anti-oscillation) and §9.5's **correctness rule: gameplay is identical across tiers** | M |
| **T17** | **Delete the harness + add the existence assertion.** | delete `src/render/harness/**` (**M2's scope**); add the check to `tests/architecture/**` (**M0's**) | T6–T12 | `15` §11.3.5: *"If the harness is still load-bearing at M6, that is a finding about an unowned responsibility, not a reprieve."* | S |
| **T18** | **The stress-scene measurement at all three tiers.** | `tests/perf/**` | T16, T7 | Profiler output **pasted**; counters within `13` §7.1/§7.2; **identical hash at every tier** | L |
| **T19** | **The §11.5 M6 capture.** `artifacts/playtest/M6-camera.webm`. | `artifacts/playtest/**` (build output) | T18 | A continuous capture where the observer can follow the player and see telegraphs through the effects | S |

**Est.** is relative size only — `15` §3 makes a milestone a repo state, not a time box.

## 5. Order and dependencies (why this order)

```
M5 gate landed (hard precondition — M5 is a serialization point for M6/M7/M8)
   └─► T1 object join ─┬─► T2 intake ─► T3 manifests ─► T5 loader
                       └─► T4 placeholder set
   T6 scene ─► T7 strategy/instancing ─► T8 bridge ─┬─► T9 camera
                                                     ├─► T10 VFX ─┬─► T11 damage numbers
                                                     │            └─► T12 telegraphs
                                                     └─► T13 audio
   T14 sim-bridge ◄── T6            T15 overlay + T16 tiers ◄── T7
   T17 delete harness ◄── T6..T12   T18 measure ◄── T16    T19 capture ◄── T18
```

Three ordering claims, each with its reason:

1. **M5's gate first, and this is the design's widest barrier.** `15` §6: *"The M5 barrier is
   intentional. M6, M7 and M8 all consume the completed run shape."* `15` §5 M6's goal is *"the M5
   replay renders"* — the replay tape is M5's artifact.
2. **T2 precedes T4 and T5, and T4 precedes T18.** The placeholder set is the *normal working case*
   (`16` §5), not the failure fallback (`09` §11.9). `16` §5.2 separates the two **tints** precisely
   so that *"a working greybox does not become indistinguishable from a failed load"* — a build that
   ships T4 without T2's error path cannot tell the two states apart. And T18 cannot measure a scene
   that has no meshes.
3. **T17 comes after T6–T12 but before the milestone is called done.** The harness's deletion is
   **a gate, not cleanup**: `15` §11.3.5 makes it *"the condition that keeps §11.3's harness legal
   under `AGENTS.md` §5 — evidence, not a phase built early"*, and it is *"the only assertion §11
   adds to a machine gate."*

**What M6 blocks.** `15` §5 M6: **nothing directly; M7 requires it** (`M7 ∥ M6` is **NOT SAFE** —
`15` §6: *"M6 ships damage numbers; M7 must render them through `13`'s overflow policy … Both also
write the projection consumer. **M7 waits for M6.**"*). M6 ∥ M8 is **SAFE** (`15` §6: verified
disjoint on the corrected scopes).

**Concurrency.** `AGENTS.md` §2 caps workers at **4 in flight**; M6 ∥ M8 is the only safe parallel
pair in this region of the ladder, so M8 may run alongside M6. Within M6: T2 ∥ T4 ∥ T6 are disjoint;
T9 ∥ T10 ∥ T13 are disjoint.

## 6. Interfaces this milestone freezes or consumes

**Freezes (new).**

- **The asset intake contract's implementation** — `09` §11 owns the *contract the converter
  enforces*; **M6 owns the converter and the loader** (`15` §3.3's reconciliation: *"'Already
  specified' describes the specification, not the artifact"*). The manifest shape is `09` §11.6.1's.
- **The instance-data bridge** and **the mesh-kind registry** — consumed by M7, never re-owned.

**Consumes (does not own).**

- **`02` §9.1's `RenderSnapshot`** — **the only channel from sim to render.** `10` §16.2 S6: the
  snapshot declares `camera?: never` because **render owns the camera**. M6 reads the snapshot and
  **writes nothing back**.
- **`R-14.8`** — determinism of control. **This is M6's sharpest risk**: the known defect **A11**
  (a render-derived lock-on yaw pushed *down* into `services/input`, becoming `InputFrame.aimYaw`
  and therefore changing gameplay aim) is **CLOSED** (`15` §5 M6's verification table). **M6 has no
  A11 fix to perform** — it **consumes** the `lockOnHandle` field that `02` already declares.
- `R-18.16` — *"a missing asset never alters sim state"* — the binding rule behind `09` §11.9's
  fallback.
- `R-2.7`'s capsules — the placeholder sizes and the fallback primitives key off the collision shape.
- `13` §7's budgets, §9's tiers and §10's stress scene — **`13` owns all three**.
- **`16-object-specs.md`** — **`16` owns the swap contract and the frozen set**; M6 conforms.
- `10` §7.8's *"Add or replace an object's 3D model"* recipe — the executable procedure for a swap.

**Multiplayer seam (`10` §16).** M6 is where S6 is most exposed and where the temptation is highest:

- **S6 — no player dimension in the snapshot or the projection.** `RenderSnapshot.player` is
  singular and `lockOnHandle` sits *"beside `player` — a single field"*. `10` §16.2: **"Do not add a
  player dimension to snapshot or projection."** A split-screen idea is explicitly *not* contemplated
  (`13` §15a.1's A1: *"No tier in §9 recovers this"*).
- **S3 — do not partition the state hash.** The renderer never touches it.
- **A1 (`13` §15a.1) — one viewport.** Every render budget line is per-frame for **one camera**. A
  second viewport multiplies the viewport-dependent lines and **no tier recovers it**. Do not build
  toward split-screen.
- Per `10` §16.4, a change that would make S1–S8 false must **say so in the same change**. M6
  intends none.

## 7. Tests this milestone adds (mapped to `14` §2's taxonomy)

| Kind (`14` §2) | What M6 adds | Home |
|---|---|---|
| **1 — Unit** | Intake validation: each hard error class fires on its own fixture; the normalisation steps (unit scale, axis, pivot, clip renaming) each transform correctly. | `tests/unit/**` |
| **5 — Browser end-to-end** | The M6 Playwright row: boot, `isRunning()`, `renderStats().calls`/`.triangles` non-zero and within budget, zero console errors. **A real gate** (`14` §15.5). | `tests/browser/**` |
| **6 — Performance regression** | The `13` §10 stress scene at **all three tiers**; hot-path allocations = 0; the **tier-invariant hash** assertion. | `tests/perf/**` |
| **7 — Architecture** | The **harness-existence assertion** (`src/render/harness/**` deleted) beside the existing layer rules — *"the only assertion §11 adds to a machine gate"* (`15` §11.3.5). Plus: no `sim` → `render` import; **no `sim` → profiler-overlay path** (`13` §11.4). | `tests/architecture/**` (M0's) |

**Non-vacuity.** `14` §15.4's blank-page controls must keep failing — `14` §15.4's controls are
*"every spec fails on a blank page"*, and the M6 row **must keep failing at zero load** (`14` §15.6:
*"the M6/M7/M8 rows must keep failing at zero load"*). A counter gate that passes against an empty
scene asserts nothing.

## 8. The feel criterion (what the player should feel, how it is checked)

**M6 is the milestone where the game becomes visible, and the human question changes shape.** `15`
§11.3.4 states it precisely: M6 asks *"Do the camera and the VFX serve the fight, or obscure it?"* —
and explicitly **cannot** answer *"whether it is controllable — input is not wired until M7."*

**How it is checked — the split row `15` §11.5 defines:**

| Half | What | Acceptance |
|---|---|---|
| **Mechanical** | `14` §15.5's M6 row unchanged: counters non-zero and within `13` §7.1/§7.2, tier-invariant hash, zero console errors. | **Machine-verified** (`14` §15.5 governs) |
| **Subjective** | `artifacts/playtest/M6-camera.webm`: the camera and VFX **serve** the fight rather than obscuring it — the observer can follow the player and see the telegraphs through the effects. **FAIL if** the observer loses the player, or cannot see a telegraph that the sim emitted. | **Owner-accepted** — and `15` §11.5 calls it *"the half that catches `09` §12's readability defect"* |

**`09` §12 makes readability a binding rule, not a preference:** *"any VFX that a playtest shows to
be unreadable at the cap is a defect."* **`09` §10.4 restates it for the layer:** readability
outranks beauty, and `09` §10.5's **anti-goal is realism**.

**The specific trap this row catches.** A replay can be watched but not played, so the observer
cannot compensate for a bad camera with skill. If the camera hides the player, the *replay* is
unwatchable and the failure is unambiguous — which is why this row works even without input.

## 9. Scalability property that must not break

**This is the second milestone where scalability bites hardest, and the design's own numbers show a
2-player run overshooting the frame budget.**

- **The module pair is `src/render` + `src/services/assets`; the property is that frame cost is
  bounded by *budget*, not by *entity count*, and that scaling a tier never changes a gameplay
  outcome.**

- **The headroom is measured and thin.** `13` §15a.2: *"The 1-tick frame has **1.42 ms of headroom,
  total** … headroom is *derived*, not additive capacity."* And `13` §15a.1's **A1** is the
  design's own worked example of overshoot: a 2-player split-screen frame is
  **24.85 ms against a 16.67 ms budget — 8.18 ms over**, and *"No tier in §9 recovers this."*
  **That is why M6 must not build toward a second viewport** (`10` §16.2 S6).

- **Instancing is decided by measurement, not taste.** `09` §3.2: *"the measured test is simply:
  does a mesh-kind *ever* exceed `PERF_INSTANCE_THRESHOLD` in the frustum?"* At the stress scene,
  ≥250 enemies and up to 900 projectiles are on screen against a draw-call budget of 150 — individual
  meshes would be **thousands of draw calls**.

- **The asset pipeline is a bundle-size decision as much as a runtime one.** `09` §11.6.2 gives four
  reasons for build-time conversion; the load-bearing one here is *"It contradicts `13`'s budget
  posture"* — shipping FBX/OBJ parsers the game never uses is *"exactly the trade `13` §7 exists to
  prevent."*

- **Pool everything the renderer churns.** `AGENTS.md` §4 names *damage numbers and particles*
  explicitly. `09` §3.1's strategy table already caps them per tier (`PERF_DAMAGE_NUMBERS_LIVE_MAX`).
  The check is a **pool-invariant test**: allocate, release everything, assert pool length and zero
  live objects.

- **Tiers are a correctness-preserving optimization.** `13` §9.5 is the rule; `15` §5 M6's gate
  restates it as the hash re-run. A tier that changes a spawn count, a collision or a query result
  has broken the sim, not the renderer.

- **Budget conflicts resolve downward.** `09` §11.3: *"If a per-asset budget and `13` §7.2 conflict,
  **`13` §7.2 wins** and LOD/density absorb the difference."*

## 10. Traps and known risks

**Trap: `15` §5 M6's `src/sim/snapshot/**` scope is a contingency, not a deliverable.** *"If the
snapshot shape proves sufficient as specified, **M6 writes nothing in `src/sim/snapshot/**` at
all**."* A worker who edits the snapshot shape because it is convenient, rather than because it is
insufficient, has widened an L2 scope for no reason.

**Trap: A11 is CLOSED — do not re-fix it.** `15` §5 M6's verification table checks all four cited
sites and finds each closed. **M6 consumes `lockOnHandle`; it does not add it.** A worker who
"fixes" A11 will add a field that already exists.

**Trap: the sim-bridge path was corrected, and the old one is wrong.** `15` §5 M6: *"This read
`src/services/sim-bridge/**`. The LAY-1 resolution moved the projection bridge … to
**`ui/sim-bridge` (L5)** — see `10` §2.3 and the new `IR-5a`."* `REVIEW-FINDINGS` §2.5 records that
`10` §3.2 previously contradicted its own config.

**Trap: the harness's deletion is a gate.** `15` §11.3.5: *"If M6 finds the harness still
load-bearing, that is a finding, not a reprieve."* It means the harness grew a responsibility M6
does not cover, and the response is to **name that responsibility and give it an owner** — never to
keep an unowned second renderer.

**Trap: the profiler must not leak into the sim.** `13` §11.4 is binding and caught by the
architecture test. `R-16.3` forbids even reading a wall clock inside `sim`; `13` §11.5 keeps the tier
detector outside.

**Trap: placeholders must not take a special code path.** `16` §5.3 point 5 is *"the load-bearing
one"*: *"If the greybox is drawn by a debug renderer, 'swap the model later' is not free, and the
owner's stated goal is not met."* This is also `09` §11.10's fake-functionality rule.

**Trap: placeholders and failed loads must be **visually distinguishable**.** `16` §5.2's
separation exists because `09` §11.9 tints a failure with a warning/debug colour — if the working
placeholder used it too, *"an operator would chase a phantom asset error."*

**Trap: `AGENTS.md` §5's honesty rule applies to art.** `09` §11.10: *"**There is no finished art to
describe.**"* §10's art direction is the **target**, not shipped assets, and the loading screen must
label prototype art as "prototype art". `11` §5.1's `modelId` values are largely **`TBD`** — only
`emberling`'s is fixed (`16` §5.1 note ¹). **`TBD` is legal**; inventing a plausible-looking key is
not.

**Trap: the intake step never guesses.** `09` §11.4.2: scale is *"never silently inferred from mesh
bounds"*, the forward axis is *"declared per-asset in the manifest (`forwardOverride`), never
auto-detected"*, and clip renaming happens *"through an explicit `clipMap` in the manifest, never
through fuzzy matching."* `09` §11.5.3 lists what is never done: *"Not silently rescaled, not
silently re-pivoted, not silently renamed to the nearest clip, not silently decimated into budget."*

**Trap: OBJ can never be a shipped unit or boss asset.** `09` §11.4.1: OBJ carries *"no skeleton, no
skin weights, no animation clips, no PBR factors"*, so it *"can never satisfy §11.3's animation-naming
row"* and is **placeholder-only**. A worker who imports an OBJ as a character mesh has silently
dropped the clip contract.

**Trap: the FBX tool choice is not ratified.** `09` §11.4.4: *"**Which FBX tool is primary is a tool
choice the owner has not ratified**"* — Blender headless is the recommended default, but
*"provisioning a DCC on a build machine is an owner call, not a design call."*

**Trap (`15` §5 M6's own note): the deliverable/scope reconciliation.** The first version listed the
import pipeline as a deliverable while scoping **no path that could hold it**. The resolution is
`15` §3.3's: **`09` §11.3/§11.6 own the contract; M6 owns the converter and the loader at
`services/assets`.** Neither document edits the other (`AGENTS.md` §1).

**Trap: `13` §7's gates are read through `window.__horden`.** `14` §15.3 records that the surface
gains a **sixth** member, `renderStats()`, and that *"the layer rules (§10) forbid the spec importing
`render` directly"*. A spec that imports `render` into the test process is a layer violation.

**Trap: the harness-deletion check needs a home.** `tests/architecture/**` is **M0's scope**. M6
**adds one assertion** to an existing suite; it does not take ownership of the suite. If M6's worker
rewrites M0's architecture test, that is a scope breach.

## 11. Out of scope for this milestone

- **No playable input.** `15` §3.1: input is not wired to a controllable character until M7. The M6
  build is a **replay**.
- **No menus, HUD, character select, level-up overlay, pause or results screen** — `08`'s, M7's.
- **No post-processing beyond the tiers' named bloom/vignette** (`15` §5 M6 non-goals); the
  anti-goal is realism (`09` §10.5).
- **No runtime importer.** `15` §3.3: *"FBX/OBJ parsing happens at **build time**."* No in-game
  asset browser, no modelling tools, no DCC plugin (`09` §11.6.3).
- **No claim that any asset exists** — every object ships as a real conforming GLB or as a
  **visibly labelled placeholder** (`15` §3.3).
- **No particle systems, post-processing, audio, camera shake, telegraphs or LOD in the harness** —
  those are `09`'s, and the harness is deleted at M6 (`15` §11.3.2 point 1, §11.3.5).
- **No split-screen, no second viewport, no co-op** (`10` §16.2 S6; `13` §15a.1 A1).
- **No new command invented for `AGENTS.md` §10** — and see §3's command note: the perf command is
  composed from `14` §3's stage table and must be confirmed, not assumed.
- **No scope beyond the MVP ceiling** (`AGENTS.md` §5).