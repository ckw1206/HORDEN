HANDOFF-COMPLETE: M0

# M0 → M1 handoff — boundary and contract freeze

**Milestone:** M0. **Written by:** the M0 working session. **Date:** 2026-10-31.
**Status:** M0's gate has passed. See §1 for the evidence and §4 for what is honestly incomplete.

---

## 1. Gate evidence (`15` §5 M0)

M0's gate, verbatim from the roadmap:

> Lint + arch test enforce the layer model; `core` **and** `content` compile; negative import test
> fails the build; **the canvas shell boots in a browser** — `<pm> run dev` + captured empty canvas.

### G1 — install, lint, typecheck, test

```
$ pnpm install            exit 0
$ pnpm run lint           exit 0
  > eslint --no-error-on-unmatched-pattern src tests *.config.ts *.config.cjs .eslintrc.cjs
    && pnpm run depcruise
  ✔ no dependency violations found (22 modules, 27 dependencies cruised)
$ pnpm run typecheck      exit 0
  > tsc --noEmit           (no output)
$ pnpm run test           exit 0
  Test Files  20 passed (20)
       Tests  104 passed (104)
$ pnpm run build          exit 0
```

### G2 — the negative test fails the build

Planted `src/sim/__handoff-probe.ts` importing `@/render/scene`:

```
$ pnpm run lint
error sim-no-upward: src/sim/__handoff-probe.ts → src/render/scene/index.ts
$ echo $?
1
```

Removed it:

```
$ pnpm run lint
✔ no dependency violations found
$ echo $?
0
```

The architecture test (`tests/architecture/negative.test.ts`) also plants its own `sim → render`
fixture and asserts the tooling rejects it, so this is enforced on every run rather than only when
someone checks by hand.

### G3 — the browser step

```
$ pnpm run dev
  VITE v8.3.5  ready in 102 ms
  ➜  Local:   http://localhost:5173/

$ pnpm run test:browser -- --grep "@M0"
  ✓ [M0] blank canvas shell › @M0 the page mounts a WebGL2 canvas and nothing else
  ✓ @M0 blank-page control: the M0 assertions fail on an empty document
  ✓ @M0 boot control: the M0 assertions fail once the canvas is deleted
  ✓ @M0 boot control: the assertions fail when the canvas is stripped of its WebGL2 context
  ✓ @M0 no-game-surface control: an injected HUD is detected
  5 passed (21.6s)
```

**Captured artifact:** `artifacts/browser/M0-canvas.png` — 1288×740, valid PNG, verified to decode
to a flat painted field (sampled colours: 2; corners and centre all opaque). Also
`artifacts/browser/M0-console.log` (zero console errors).

**This condition is satisfied, not waived** — the words "complete-sim / unverified-render" do **not**
apply to M0, because the browser surface exists and was exercised.

Per `14` §15.5, artifacts are build outputs and are **not committed**; `.gitignore` excludes
`artifacts/`. The path is stable; the file exists.

### G4 — task status, T1–T8

| Task | Status | File evidence |
|---|---|---|
| T1 scaffold / toolchain / `AGENTS.md` §10 | **DONE** | `package.json`, `tsconfig.json`, `vite.config.ts`, `.eslintrc.cjs`, `dependency-cruiser.config.cjs`, `AGENTS.md` §10 |
| T2 module tree | **DONE, scoped** | `src/*/index.ts` — see L5: only 4 of 7 layers were in scope; T4 added the rest |
| T3 `core/` contracts | **DONE** | `src/core/**`, `tests/unit/core/**` |
| T4 boundary lint + arch test | **DONE** | `tests/architecture/**`, both configs |
| T5 `content/registry` | **DONE** | `src/content/registry/{index,registry}.ts` |
| T6 test harness | **DONE** | `tests/harness/**`, `tests/fixtures/**` |
| T7 `15` Deferred 8(b)/(c) | **DONE** | `D-11`, `Q-17`, `15-roadmap.md` §3.2 gating row |
| T8 browser shell | **DONE** | `src/render/scene/**`, `src/app/main.tsx`, `tests/browser/**`, `artifacts/browser/**` |

**All eight done. None partial.** T2's scope caveat is recorded at L5.

---

## 2. Launch state

### L1 — revision

**Branch `dev`, commit `a0e082041a1938ae362400a91b61c67f9a77acee`.** All gate evidence above was
produced at this revision. Work happened on `oc/task-N` branches merged `--no-ff`.

### L2 — tree state

**Dirty at the time of writing, in two ways, both stated rather than hidden:**

- **Untracked, from the M1 session:** `docs/plans/M0-to-M1-handoff-contract.md`,
  `M0.5-followups.md`, `M0-progress-for-M1.md`, `M0-status-measured.md`,
  `ADJUDICATION-contentreader-vs-contentregistry.md`, `tools/watch-m0-handoff.sh`, this file.
- **Modified, from the M1 session:** `docs/design/OPEN-QUESTIONS.md` (`Q-18`, `Q-19`) and
  `docs/design/DECISIONS-REGISTER.md` (`D-13`).

**No `src/`, `tests/` or config file is dirty. Every gate result above is reproducible from a clean
checkout of L1's SHA.**

The M1 session edited two design registers before its own signal fired, which its contract §1
reserves. The edits themselves are sound and were reviewed: `Q-18` found that `15` §5's M1 write
scope names `src/ui/debug/**` and `src/app/dev/**`, **neither of which exists in `10` §3.1** — a
fourth instance of the invented-path class `15` §4.1 was written to close. `Q-19` records the
`ContentReader`/`ContentRegistry` conflict this handoff also flags at L4.

**One ID collision occurred and was resolved correctly.** Both sessions allocated `D-12`. The M1
session detected it, kept `D-12` for M0's `02` §4.1 correction (because `02-simulation.md` cites it),
and renumbered its own entry to `D-13` with a tombstone. `grep -oE '^### D-[0-9]+' | sort | uniq -d`
is empty, as is the `Q-n` equivalent. `AGENTS.md` §1's append-only rule held.

### L3 — frozen artifacts M1 implements against

| Artifact | Path |
|---|---|
| Core contracts (handles, `Rng`, `SimClock`, `EventSink`/`EventSource`, `InputFrame`, `RenderSnapshot`, `UiProjection`, errors, enums) | `src/core/**/index.ts` |
| Content registry seam | `src/content/registry/index.ts` (+ `registry.ts`) |
| Boundary rules — dependency-cruiser | `dependency-cruiser.config.cjs` |
| Boundary rules — ESLint | `.eslintrc.cjs` |
| Architecture test | `tests/architecture/{import-graph,layers,negative,no-switch}.ts` |
| Test harness | `tests/harness/**`, `tests/fixtures/**` |

### L4 — open questions and deferrals

1. **`gen(h)` spec bug — FIXED.** `02` §4.1 shipped `h >>> 32`; JS masks the shift count, so it
   returned the index and stale-handle detection (`R-16.7`) could never fire. Corrected to division.
   Recorded as `D-12`.
2. **Enum home conflict.** `11` §11.4.5 declares `core/content-enums`; `10` §3.1/§3.2 do not list it.
   Implemented per `11`. **`10` owes an amendment.** Owner: `10`.
3. **`EventSink`/`EventSource` shape conflict.** `02` §8.1 and `10` §11 declare different shapes.
   Implemented `02` §8.1's. One document is stale. Owner: unresolved.
4. **`ContentReader` vs `ContentRegistry`.** Two declarations of one seam. See `Q-19` and
   `ADJUDICATION-contentreader-vs-contentregistry.md`. Owner: `10`.
5. **Dangling types.** `EntityKind` and `EssenceReason` appear in `02` §8.2's catalogue, defined
   nowhere. Declared as opaque brands; member rosters open. Owner: `02`/`11`.
6. **`core/contracts` is partially declared.** `System`, `SystemContext`, `BehaviorFactory`,
   `EffectFactory`, `ContentReader`, `SaveBoundary` were **not** declared: their arguments live in a
   higher layer and hoisting them to L0 would invert the layer direction (`10` §11 rules 1–2). They
   belong to the milestone that first owns their dependencies.
7. **`IR-4a` is single-gate.** Its producer/reader bar has no dependency-cruiser row — deliberately,
   per `10` §6.1's own prose — so it is enforced only by the architecture test. A runner that skips
   vitest loses it.
8. **`IR-10` is unmeasurable at M0.** The browser-library ban matches `node_modules` paths and none
   of those packages are installed. A bare `import "three"` is still rejected, but by
   `services-no-upward` for a different reason. Not claimed as measured.
9. **ESLint cannot resolve `@/` aliases** — a declared gap covered by `lint` chaining `depcruise`.
10. **Hand-offs:** `10` §6.1/§6.2/§6.3 amendments; `14` §15.2's non-existent Enforcement check (M1);
    `tools/webgl-probe.js` repair (unclaimed); the module-granular IA-1 half belongs to the §6.3
    architecture test.
11. **`Q-18`** — `ui/debug` and `app/dev` absent from `10` §3.1. Raised by the M1 session.

### L5 — deviations from `docs/plans/M0-tasks.md`

1. **T2 was titled "seven layer directories" but scoped to four.** The implementer followed the
   binding `Files:` line. **Consequence:** `src/sim/`, `src/services/`, `src/ui/` were absent, so
   half the layer-pair matrix was untested while the gate reported green. **Resolved:** the plan was
   amended to give T4 those three roots. T2 was not reopened.
2. **The plan's negative test now has two implementations.** `tests/architecture/negative.test.ts`
   plants its own fixture, so the gate is exercised on every run rather than only by hand.

### L6 — files written outside declared scope

**`AGENTS.md`, by the coordinator** (the plan's T1 `Files:` line includes `AGENTS.md` §10 only):
§2's concurrency-cap suspension and §6's enumeration rule were added at owner instruction.
**`docs/design/02-simulation.md` and `DECISIONS-REGISTER.md`** (the `gen(h)` correction, `D-12`) —
not in any M0 task's scope; taken because a wrong spec snippet is copied by implementers.

---

## 3. What M1 inherits

### I1 — barrels and the layer tree

```
src/app/index.ts src/content/index.ts src/content/registry/index.ts
src/core/content-enums/index.ts src/core/contracts/index.ts src/core/ecs/index.ts
src/core/errors/index.ts src/core/events/index.ts src/core/ids/index.ts src/core/index.ts
src/core/input/index.ts src/core/math/index.ts src/core/rng/index.ts src/core/time/index.ts
src/render/index.ts src/render/scene/index.ts src/services/index.ts src/sim/index.ts src/ui/index.ts
```

All seven layer roots exist. `src/sim/**`, `src/services/**` and `src/ui/**` hold **only** their
layer barrels — no internals, because M1 owns them.

### I2 — declarations M1 consumes (paths only)

| Declaration | File |
|---|---|
| `EntityHandle`, `idx`, `gen`, `NULL_HANDLE`, `allocHandle`, `freeHandle` | `src/core/ecs/index.ts` |
| `Rng`, `RngStream`, `RngStreamName` | `src/core/rng/index.ts` |
| `SimClock`, `Clock`, `TICKS_PER_SECOND`, `secondsToTicks` | `src/core/time/index.ts` |
| `EventSink`, `EventSource`, `SnapshotReader`, `UiProjectionReader` | `src/core/contracts/index.ts` |
| Event catalogue, `LANE_D_EVENTS` | `src/core/events/index.ts` |
| `InputFrame`, `INPUT_BUTTON` | `src/core/input/index.ts` |
| `RenderSnapshot`, `UiProjection` | `src/core/contracts/index.ts` |
| `clamp`, `moveTowards`, `normalize`, `EPS_NORM` | `src/core/math/index.ts` |
| `ContentValidationError`, typed errors | `src/core/errors/index.ts` |
| `ContentRegistry`, `buildContentRegistry`, `ContentMissError` | `src/content/registry/index.ts` |

**Read them at the source of truth.** Note two implemented corrections: `gen(h)` uses division, not
`>>> 32`; and the `EventSink`/`EventSource` shapes follow `02` §8.1, not `10` §11 (L4 item 3).

### I3 — commands (`package.json`)

`pnpm install` · `pnpm run dev` · `pnpm run build` · `pnpm run test` · `pnpm test:browser` ·
`pnpm run lint` (eslint **and** depcruise) · `pnpm run depcruise` · `pnpm run typecheck` ·
`pnpm run format`.

**The determinism row is still `TODO (M1)`** in `AGENTS.md` §10, plainly labelled. It is yours.

**Run one test file:** `pnpm exec vitest run <path>` — **not** `pnpm run test -- <path>`, which
bypasses the filter and runs the whole suite.

**Chromium 1248 is installed** on this machine (`~/Library/Caches/ms-playwright`), so
`pnpm run test:browser` works. If it is ever absent: `pnpm exec playwright install chromium`.

### I4 — `passWithNoTests`

**Still `true`** (`vitest.config.ts:20`), with an M0-scoped note. It does **not** mask failing tests —
verified by planting `expect(1).toBe(2)`, which exits 1.

---

## 4. What is honestly incomplete

- **M0's own gate is fully satisfied** (G1–G4). This is not a partial handoff.
- **`pnpm run format` is red** — 34 files, including pre-existing ones outside any task's scope. Not
  one of the three required gates, but it will be noticed. **Unclaimed.**
- **Six design conflicts are recorded and unowned** (L4 items 2–5). None blocks M1; all need an
  owner's ruling.
- **`Q-10` (i18n)** and the architecture-review waves remain open from the design phase.

## 5. Process note worth carrying forward

M0's T1 took **nine review rounds**. Three defects survived an explicit "verified" claim, each
because the test could not have found it: axes varied one at a time so the defect at their
intersection was unreachable; only illegal input was tested, so a rule that rejected *legal* input
looked fine; and one probe's control variable did not vary, so its null result was read as
confirmation. `AGENTS.md` §6 now records all three. **The pattern is that a test whose result is the
same under both hypotheses is not evidence, and its agreement with expectation is worth nothing.**

END-OF-HANDOFF: M0
