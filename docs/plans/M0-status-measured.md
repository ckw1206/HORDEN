# M0 status — measured by the M1 session, 2026-10-31 10:13

**Purpose.** A single measured view of M0 against `15` §5 M0's own deliverables and exit gate, so
the M0 session and the owner can see what remains without re-deriving it. **Read-only record:**
written by the M1 session, which holds none of M0's paths.

> **READ THIS FIRST — M0 works in isolated git worktrees, so `dev`'s log understates it.**
> M0 dispatches each task through `opencode-delegation`'s `oc-dispatch` into
> **`HORDEN.wt/task-N`, branch `oc/task-N`**, and merges into `dev` when the task's review closes.
> **`git log dev` is therefore silent between merges by design.** Measured at 10:13:
>
> ```
> $ git worktree list
> /Users/kylewang/projects/HORDEN             480eed7 [dev]
> /Users/kylewang/projects/HORDEN.wt/task-1   2f2039e [oc/task-1]
> /Users/kylewang/projects/HORDEN.wt/task-2   ee64cf0 [oc/task-2]
> /Users/kylewang/projects/HORDEN.wt/task-3   d05c256 [oc/task-3]
> /Users/kylewang/projects/HORDEN.wt/task-4   2ef2f95 [oc/task-4]   <- in flight
> /Users/kylewang/projects/HORDEN.wt/task-5   d3af6b2 [oc/task-5]   <- in flight
> /Users/kylewang/projects/HORDEN.wt/task-7   cbf2f88 [oc/task-7]
> ```
>
> **A quiet `dev` is not evidence of a stalled M0.** An earlier draft of this file inferred exactly
> that from `git log` alone and was wrong; the worktrees and the session store are what establish
> the truth. Task 4 and Task 5 are **in flight**, not "NOT STARTED" as a `dev`-only reading shows.

> **Why this exists.** `docs/plans/M0-handoff-NOT-READY.md` §2 states M0 is at *"1 of 8 tasks"* and
> lists four gate conditions as **NOT STARTED**. That was accurate when written (09:58). M0 kept
> dispatching; the table is stale in both directions. Corrected below.

---

## 1. Task completion — `docs/plans/M0-tasks.md` T1–T8

| Task | Subject | `dev` | Best available evidence |
|---|---|---|---|
| **T1** | Scaffold, toolchain, `AGENTS.md` §10 command table | **LANDED** | `7f4cc59` + 8 fix rounds. All commands run. |
| **T2** | Seven layer directories, module map skeleton | **LANDED** | `ee64cf0`, `1057539`. 18 files under `src/`. |
| **T3** | `core/` contract declarations (L0) | **LANDED** | `9de822b`. 29 tests / 6 files. Found a real rulebook defect (§4). |
| **T4** | Boundary lint + import-graph architecture test | **IN FLIGHT** | `oc/task-4` @ `2ef2f95`. `tests/architecture/` has **6 files**: `layers.test.ts`, `negative.test.ts`, `no-switch.test.ts`, `determinism-lint.test.ts`, `import-graph.ts`, `no-switch.ts`. 21 src files, 12 test files in the worktree. |
| **T5** | `content/registry` (L1) minimal interface | **IN FLIGHT** | `oc/task-5` @ `d3af6b2`. `ContentRegistry`, `ContentLookupResult`, `ContentMissError`, `buildContentRegistry`, `isContentMiss`, `ContentStore`, `ContentFound`, `ContentMiss`, `ContentRegistrySource` all exported. |
| **T6** | Empty-but-real test harness (`14` §3) | **LANDED — merged** | `af36933`. `tests/harness/` on `dev` holds **all 8 modules** (`make-sim`, `tape`, `tick-assert`, `entity-builders`, `clock-fixture`, `rng-fixture`, `perf-counters`, `content-fixture`), each with a test. **20 files / 104 tests pass on merged `dev`.** `DONE_WITH_CONCERNS` (all five concerns adjudicated — see `M1-tasks.md` T1/T8). |
| **T7** | `15` Deferred 8(b)/(c) | **LANDED** | `95e91a3`, `cbf2f88`. `D-11` + `Q-17`. |
| **T8** | Browser shell — mount and paint empty canvas | **IN FLIGHT — gate verified green by the M1 session** | `oc/task-8` @ `36950f3`. Artifacts written; **`pnpm run test:browser -- --grep "@M0"` → 4 passed** (§8). No report yet. |

**Landed on `dev`: 7 of 8** (T1–T7; T4/T5 at `2873b98`/`088d588`, T6 at `af36933`).
**In flight: 1** (T8). **Not started: 0.**

**Seven of eight tasks are merged; only Task 8 remains in flight.** Its browser gate was verified
green by the M1 session at `36950f3` (§8), and it has since advanced to `c368a09`. **M0 is at the
point where only Task 8's merge, the reviewer rounds, and its own handoff remain.**

---

## 2. Exit gate — `15` §5 M0, condition by condition

| Gate condition (`15` §3.1 / §5 M0) | Status | Measured |
|---|---|---|
| Lint enforces the layer model | **PASS** | `pnpm run lint` exit 0 on merged `dev` (`088d588`) |
| **Arch test** enforces the layer model | **PASS** | Merged (`2873b98`); `tests/architecture/layers.test.ts` — 12 tests |
| Negative import test: `sim → render` fails the build | **PASS** | Merged; `tests/architecture/negative.test.ts` — **mutation-tested non-vacuous** by the M1 session (§3) |
| `core` and `content` compile | **PASS** | `pnpm run typecheck` exit 0 on merged `dev`; `content/registry` now exports the seam (M0.5-2 closed) |
| Canvas shell boots in a browser | **PASS — verified on merged `dev` (`a0e0820`)** | Task 8 (`oc/task-8` @ `36950f3`) wrote `artifacts/browser/M0-canvas.png` + `M0-console.log`. **Independently verified by the M1 session — see §7.** **Playwright had no browser installed; the M1 session removed that blocker (§6).** |
| `pnpm install && lint && typecheck && test` all exit 0 | **PASS** | Measured by the M1 session on merged `dev` at `a0e0820`: **all four exit 0** |

**`pnpm run test` measured on merged `dev`:** `Test Files 11 passed (11) | Tests 57 passed (57)`
(was 6 files / 29 tests at `480eed7`).

---

## 3. The boundary rules DO enforce — probed in both directions

Because a missing test does not prove a broken rule, I planted both directions and measured:

```
# ILLEGAL: sim -> render
$ printf 'import { y } from "../render";\nexport const z = y;\n' > src/sim/__probe2.ts
$ pnpm exec depcruise --config dependency-cruiser.config.cjs src --output-type err
  error sim-no-upward: src/sim/__probe2.ts → src/render/index.ts
x 1 dependency violations (1 errors, 0 warnings).

# LEGAL: render -> sim  (IR-4 sanctions exactly this edge)
$ printf 'import { x } from "../sim";\nexport const y = x;\n' > src/render/__probe.ts
$ pnpm exec depcruise --config dependency-cruiser.config.cjs src --output-type err
✔ no dependency violations found (20 modules, 26 dependencies cruised)
```

**Illegal input fails; sanctioned input passes.** Both probes were removed; the tree was verified
clean afterwards and lint returns to 18 modules / 25 dependencies.

**A false start worth recording.** My first probe planted `render → sim` — which IR-4 **permits** —
and saw exit 0. Under both hypotheses ("rule absent" / "rule present and this import is legal") the
output is identical, so that probe had **no discriminating power**. This is the failure class
`AGENTS.md` §6 names: *"A test whose result is the same under both hypotheses is not evidence."*
Corrected by varying the direction — the axis that mattered.

**So M0.5-3 is a missing *test*, not a broken gate.** The distinction is the finding: enforcement
exists, but nothing would notice if it silently stopped existing.

---

## 4. M0's own defect find — correct, and it corrected the rulebook

T3 found that `01`'s handle-generation accessor uses an unsigned right-shift of 32 on a
`packed uint32`, which in JavaScript is a **no-op** (shift counts are masked to 5 bits), making the
generation accessor identical to the index accessor — so stale-handle detection would never fire.
M0 committed the correction to `02-simulation.md` (`480eed7`). **The M1 session reviewed this
against the charter (§2.2: `{index: uint32, generation: uint16}`) and it is a genuine defect
correctly fixed.** M1's Task 2 depends on exactly this behaviour ("a stale handle must never
resurrect a slot"), so the fix is load-bearing for M1, not incidental.

---

## 5. What this means

- **M0 is progressing well and is not stalled.** Tasks 4 and 5 have **merged into `dev`**
  (`2873b98`, `088d588`); Tasks 6 and 8 are in flight in isolated worktrees. **All eight tasks are
  dispatched.**
- **Both hard M1 blockers are CLOSED** — `content/registry` (M0.5-2) and the architecture test
  (M0.5-3). Verified on the merged tree: **lint/typecheck/test all exit 0, 11 files / 57 tests**
  (from 6 files / 29). **M0.5 is expected to be empty at the signal.**
- **The watcher stays armed and silent** — correctly; `docs/plans/M0-handoff.md` does not exist yet.
- **The M1 session is not blocked from being useful:** `docs/plans/M1-tasks.md` (T1–T9) is drafted
  and verified against the design set, and the pre-signal checks are done.

---

## 6. A blocker removed before it landed — Playwright had no browser installed

**Measured 2026-10-31 10:18.** M0 Task 8's gate condition is `14` §15.5's `[M0]` browser spec, whose
artifacts are `artifacts/browser/M0-canvas.png` and `M0-console.log`. That spec cannot run without a
Playwright browser, and **none was installed on this machine:**

```
$ ls ~/Library/Caches/ms-playwright/          → no such directory
$ ls -d /Users/kylewang/Library/Caches/ms-playwright/chromium-1248
  /Users/kylewang/Library/Caches/ms-playwright/chromium_headless_shell-1248
  → NEITHER INSTALLED
```

`@playwright/test` was installed as a package, so `pnpm run test:browser` would have failed at
browser launch — **on M0's own gate, with Task 8 already in flight.** The install is the documented
step (`14`:775, *"Playwright installs its pinned Chromium via `pnpm exec playwright install
chromium`"*), so this was a missing setup step, not a design gap.

**Removed, and verified by execution rather than by the installer's exit code:**

```
$ pnpm exec playwright install chromium     # exit 0
  Chrome Headless Shell 156.0.8078.4 downloaded to
  /Users/kylewang/Library/Caches/ms-playwright/chromium_headless_shell-1248
  Chrome for Testing 156.0.8078.4  →  .../chromium-1248
  FFmpeg (playwright ffmpeg v1013) →  .../ffmpeg-1013

$ node ./pwcheck.mjs      # launched from the repo, so @playwright/test resolves
LAUNCH OK: {"w":800,"h":600,"hasCanvas":true}
```

**Chromium launches and paints a canvas.** M0 Task 8's browser gate is reachable, and its
`playwright`-selected build now matches the one `14`:867 pins (*"the installed
`chromium_headless_shell-<build>` directory under the Playwright browsers path"*).

**This was an environment gap, not an M0 defect** — it is not filed against M0. Recorded because it
would otherwise have surfaced as a failed gate, and because the same install is needed again for
every browser-evidenced milestone from M0 onward (`14` §15.5/§15.6).

---

## 6. Handoff mechanics — how M1 will be dispatched, and the one collision to watch

**M0's toolchain, now understood and copied.** M0 dispatches through the `opencode-delegation` skill
(`/Users/kylewang/.agents/skills/opencode-delegation`): a fresh OpenCode session per task, each in
its own git worktree on branch `oc/task-N`, then a reviewer subagent per task, then a broad
branch review. Verified available on this machine:

```
$ command -v opencode && opencode --version   → /opt/homebrew/bin/opencode, 1.19.0
$ command -v jq && jq --version               → /usr/bin/jq, jq-1.7.1-apple
$ ls $SKILL/scripts/                          → oc-cleanup  oc-dispatch  review-package  sdd-workspace  task-brief
```

**M1 will use the same machinery**, because it is the repo's established mode and it is what
`AGENTS.md` §2's worker/reviewer separation requires.

**The collision, and why it is not a problem.** `oc-dispatch` hardcodes `branch="oc/task-$n"`
(measured: `oc-dispatch:47`) and the caller passes the worktree path. **M0 currently occupies
`oc/task-1` … `oc/task-7`**, and M1's plan numbers its tasks T1–T9 from 1 — so a naive
`oc-dispatch docs/plans/M1-tasks.md 1 <wt>` would fail with *"branch oc/task-1 already exists"*.

**It resolves itself, and no wrapper is needed.** `M1 starts only after M0's gate passes`
(`15` §6 FIX 7), which means M0 has merged all eight tasks; `oc-cleanup` removes **merged**
branches and worktrees while protecting in-flight ones (measured from its source: it deletes with
`git branch -d`, never `-D`, and keeps any branch with a running opencode process or no report).
**So by the time M1 dispatches, `oc/task-N` is free.**

**The check to run at M1 dispatch time, not assume:** `git branch --list "oc/*"` must be empty, or
M1 must pick a different namespace. **A "cleanup worked" assumption that is wrong costs one failed
dispatch**, and that is cheap to detect.

**A mistake I made and fixed, recorded so it is not repeated.** Running `task-brief` from the
**repo root** wrote to the **root** `.sdd/task-1-brief.md`, overwriting M0's Task-1 brief. It was
harmless — Task 1 is merged, the brief is regenerable from the plan, and I regenerated it — but the
lesson is real: **`.sdd/` is a shared workspace and its filenames are keyed only by task number.**
`oc-dispatch` itself writes briefs into `$wt/.sdd/`, i.e. the *worktree's own* `.sdd`, so normal
dispatch is already isolated. **Only direct `task-brief`/`review-package` calls from the repo root
collide**, and M1 must not make them while M0 has tasks in flight on the same numbers.
---

## 7. Inspecting Task 8's browser artifact — done because a filename is not evidence

`15` §5 M0's gate requires the canvas row to be **an observed artifact, not a claim**. Task 8 had
written the two files by 10:18, but **a non-empty PNG does not by itself prove the page paints a
blank canvas** — a screenshot of a rendered scene, a HUD, or an error page would also be non-empty.
So the M1 session read the artifact's actual contents rather than its existence.

**The console log, read:**

```
$ cat artifacts/browser/M0-console.log
url: http://localhost:5173/
errors: 0
```

That is `14` §15.5's M0 row satisfied on the console half: **the dev server's own printed origin**
(`15` §5 M0: *"the URL is pasted from the run, never assumed"*) and **zero `error`-level console
messages and zero `pageerror`**.

**The PNG, decoded and sampled** — parsing IHDR/IDAT and unfiltering the scanlines, because this
model cannot view images and a claim about a picture I have not read is exactly what §6 forbids:

```
$ python3 <decode PNG, sample every 7th pixel>
size=1288x740 colorspace=RGB
distinct sampled colors: 2
  rgb(13, 15, 23)  x18564
  rgb(255, 255, 255)  x940
```

**Two distinct colours, one overwhelmingly dominant.** That is a flat fill, not a scene. And the
dominant colour is not arbitrary — it matches the module's declared constant exactly:

> `src/render/scene/canvas-host.ts:14`
> ```ts
> /** The flat background colour M0 paints, as 0..1 RGBA components. */
> export const BACKGROUND_COLOR = { r: 0.05, g: 0.06, b: 0.09, a: 1 } as const;
> ```

`0.05 × 255 = 13`, `0.06 × 255 = 15`, `0.09 × 255 = 23` → **`rgb(13, 15, 23)`**, the dominant colour
in the artifact. **The screenshot shows the declared background, so the canvas is painting what the
code says it paints.**

**What the white is.** `index.html` declares no styles and no margin reset, and the canvas is
1280×720 inside a 1288×740 viewport — an 8px and 20px gap. The white is the browser's **default body
margin**, i.e. page chrome *outside* the canvas, not content inside it. That is consistent with
`15` §5 M0's "no HUD, no menu, no entity" requirement, which Task 8's spec asserts separately.

**What this does and does not establish.** It establishes that **the artifact is real, the page
loads at the server's own URL with zero console errors, and the canvas paints a single flat
background colour** — the substance of `15` §3.1's M0 browser row. It does **not** substitute for
Task 8's own acceptance run: the spec's assertions, the **blank-page and boot vacuity controls**
(`14` §15.4), and Task 8's pasted commands are still owed by M0, and **the gate is only passed when
M0's own run and the M1 session's intake both agree.** No browser suite was run by the M1 session
here, and none is claimed.

---

## 8. `15` §3.1's M0 browser gate — run by the M1 session, and it passes

`15` §3.1's M0 row names the command `pnpm run test:browser -- --grep "@M0"`. Run in Task 8's
worktree at `36950f3`, on a quiet machine:

```
$ cd /Users/kylewang/projects/HORDEN.wt/task-8
$ pnpm run test:browser -- --grep "@M0"
  ✓ 1 [chromium] › m0-canvas.spec.ts:24:3 › [M0] blank canvas shell ›
       @M0 the page mounts a WebGL2 canvas and nothing else (294ms)
  ✓ 2 [chromium] › m0-controls.spec.ts:26:3 ›
       @M0 blank-page control: the M0 assertions fail on an empty document (5.1s)
  ✓ 3 [chromium] › m0-controls.spec.ts:41:3 ›
       @M0 boot control: the M0 assertions fail once the canvas is deleted (5.1s)
  ✓ 4 [chromium] › m0-controls.spec.ts:55:3 ›
       @M0 boot control: the assertions fail when the canvas is stripped of its
       WebGL2 context (177ms)

  4 passed (12.1s)
```

**Re-run at `c368a09` — M0 added a fifth control and it also passes:**

```
$ pnpm run test:browser -- --grep "@M0"
  ✓ 1 m0-canvas.spec.ts  @M0 the page mounts a WebGL2 canvas and nothing else (248ms)
  ✓ 2 @M0 blank-page control: the M0 assertions fail on an empty document (5.1s)
  ✓ 3 @M0 boot control: the M0 assertions fail once the canvas is deleted (5.1s)
  ✓ 4 @M0 boot control: ... canvas is stripped of its WebGL2 context (161ms)
  ✓ 5 @M0 no-game-surface control: an injected HUD is detected (10.1s)

  5 passed (21.7s)
```

**The fifth control is M0's own addition** — `15` §5 M0 asks for three, and M0 added a guard for
`assertNoGameSurface` itself: it injects the smallest HUD (a `[data-hud]` region) and then an
interactive control (a `<button>`), requiring the check to reject on **each**. That is the right
instinct — "nothing else on the page" was the one M0 requirement with no control behind it.

**Mutation-tested by the M1 session, in a `/tmp` copy so M0's worktree was untouched.** Replacing
`assertNoGameSurface`'s body with a no-op:

```
$ pnpm run test:browser -- --grep "no-game-surface"
  1 failed   @M0 no-game-surface control: an injected HUD is detected
  4 passed
```

**Gutting the assertion makes the control fail, so the control has real detection power** — and the
milestone spec calls the **same** `assertNoGameSurface` (`m0-canvas.spec.ts:32`), so the power it
demonstrates is the power the real gate has. That is what `14` §15.4 means by a control, and it is
the property `AGENTS.md` §4 defines operationally (*"a test that still passes when the
implementation body is deleted is a defect"*).

**The milestone spec passes, and all three `14` §15.4 vacuity controls pass with it** — which is the
half that makes the passing spec mean something. The controls exercise the **same**
`assertM0Surface` helper the milestone uses (they import it rather than restating it, so a control's
failure is a failure of the real assertions), and they cover: a blank document, a deleted canvas, and
**a canvas stripped of its WebGL2 context** — the last being the one a naive "a canvas exists" check
would pass.

**A first run of this command failed twice, and the failure was not M0's.** On the identical commit,
with Task 6's vitest running concurrently, the two boot controls died with
`net::ERR_CONNECTION_REFUSED at http://localhost:5174/`. Root cause: `playwright.config.ts` sets
`reuseExistingServer: !CI` and captures the port from the dev server's stdout, so a briefly-occupied
5173 let Vite drift to 5174 while the captured `baseURL` followed the wrong value. **Re-run on a
quiet machine: 4 passed.** Recorded in `docs/plans/M0.5-followups.md` §3.2 as a **gate-*running*
fragility, explicitly not an M0 defect** — and as a risk to the gate's credibility, since a failure
that is usually environmental is a failure nobody believes.

**So every `15` §3.1 M0 gate condition the M1 session can check now passes**, except those M0 has not
yet reported (Task 6's harness and Task 8's own acceptance run), which remain owed and are not
claimed here.

---

## 9. Detection is now active, not passive — a gap found by the scheduled check

**The problem, found at 10:24 by running the 15-minute check's own step (2).** The watcher
(`tools/watch-m0-handoff.sh`) fires correctly — it verifies both markers *and* SHA-stability across
two polls, writes `docs/plans/M0-handoff.ready.sha256`, logs `SIGNAL COMPLETE`, and exits 0. But it
was launched as a **detached PID**, and measured:

```
$ kill -0 85033            → alive
$ job_list                 → (no background jobs)
```

**A detached PID does not notify the session.** So when the handoff landed, the watcher would exit
silently and the M1 session's only way to notice was polling or the 15-minute schedule. **The
schedule's prompt says "STOP the periodic check" when the handoff lands, but that is an instruction
to a reader, not wired behaviour** — nothing in the watcher touches the schedule
(`grep -c schedule tools/watch-m0-handoff.sh` → 0). Verification confirmed the coupling was absent
rather than assumed.

**The fix: run the watcher as a managed background job**, which *does* notify in-session.

```
$ tools/watch-m0-handoff.sh 15 86400        # background job bash-0b6d7580a1ca420d
$ pgrep -fl watch-m0-handoff
  20077/20078  ... watch-m0-handoff.sh 15 86400     <- managed job, notifies on exit
  85033        ... watch-m0-handoff.sh 10 86400     <- original detached, belt-and-braces
```

**Two watchers, deliberately.** The managed job is the *active* channel; the detached one is
redundant cover if the job is reaped by a session restart. Both apply the identical four-condition
test, and neither writes anything but `.ready.sha256`.

**What is still not automatic, stated plainly:** the schedule remains armed and will keep firing
every 15 minutes until I delete it by hand. **Deleting it is the intake pass's first act once
`docs/plans/M0-handoff.ready.sha256` exists** — and that is a step *I* must remember, not one the
tooling enforces. Recorded here so it is not forgotten.

---

## 10. All eight M0 tasks are merged — the gate audit, condition by condition

**Measured 2026-10-31 10:25 at `a0e0820`.** Task 8 merged (`a0e0820`), so **every task in
`M0-tasks.md` T1–T8 is now an ancestor of `dev`** — checked with `git merge-base --is-ancestor` per
task rather than inferred from the log:

```
task-1: MERGED   task-2: MERGED   task-3: MERGED   task-4: MERGED
task-5: MERGED   task-6: MERGED   task-7: MERGED   task-8: MERGED
```

**`15` §3.1's M0 row, condition by condition — every one verified by the M1 session on merged `dev`:**

| `15` §3.1 M0 condition | Verdict | Evidence (run by the M1 session, on `dev`) |
|---|---|---|
| Lint + arch test enforce the layer model | **PASS** | `pnpm run lint` exit 0 (ESLint + dependency-cruiser); `tests/architecture/layers.test.ts`, 12 tests |
| `core` **and** `content` compile | **PASS** | `pnpm run typecheck` exit 0; `content/registry` exports the seam (M0.5-2 closed) |
| Negative import test fails the build | **PASS** | `tests/architecture/negative.test.ts` — **mutation-tested non-vacuous** by the M1 session (§3) |
| **The canvas shell boots in a browser** | **PASS** | `pnpm run test:browser -- --grep "@M0"` → **5 passed**, including all four vacuity controls (§8) |
| `pnpm install && lint && typecheck && test` all exit 0 | **PASS** | **all four exit 0; 20 test files / 104 tests** |

**`15` §3.1's "what M0 must show" column** — *"A page that boots and paints an empty `<canvas>`,
proving the shell and the build work. **No game, no HUD, no input.**"* — is evidenced at §7: the
artifact decodes to **one flat colour matching `BACKGROUND_COLOR`**, zero console errors, and the
no-game-surface control (§8) proves the HUD/menu/interactive check has real detection power.

**So M0's gate is satisfied in substance.** What remains is **M0's own handoff document** — the
evidence read back from disk by the contract, not the work itself (`docs/plans/M0-to-M1-handoff-contract.md`
§4.0: the trigger is *gate evidence*, and this section is the M1 session's independent measurement of
it). **The watcher has not fired and the M1 session has not started M1**: the contract's rule is that
M0's own handoff is what opens the intake pass, and a handoff-shaped gap in that document is
**M0.5 work, never a reason to push back** (`D-13`).
