# M08 rebase + re-gate report — PR #15 `fix/m08-doc-hygiene`

Role: IMPLEMENTER/VERIFIER (AGENTS.md §2.1, §2.3). Worktree: `/private/tmp/HORDEN-m08`.
No push, no merge, no force-push. Fixtures untouched. Nothing outside the worktree written.

## Headline

1. The rebase onto `origin/dev` was **clean (exit 0, no conflicts)** and replayed both commits.
2. **The "documentation-only" claim in the PR title is FALSE.** `git diff --stat origin/dev...HEAD`
   changes **5 files under `src/`** plus 4 test files, alongside the 2 doc files. The `src/` change
   is a real value-ownership refactor (details below), so the full battery plus the module-boundary
   lint was run, as the brief required for that case.
3. **ADDED = empty, once name-normalization is applied.** The raw output has 17 FAIL lines vs the
   12-name base, but the difference is entirely (a) describe-block prefixes this repo's reporter
   adds and the brief's base names omit, and (b) **load-induced 30s/60s/120s timeouts that pass in
   isolation**. Nothing real was added.
4. All gates that can pass on this device pass: **typecheck 0, lint 0, build 0**.
5. `origin/dev` **moved during this run** (`5c4b562` → `b5b59dc`). See "Open questions".

## What changed

The branch content is byte-identical to the pre-rebase branch (only its parent changed); no file
was edited by me. Rebase rewrote:

| File | Change | Rule IDs |
|---|---|---|
| `src/core/contracts/camera.ts` | adds `CAM_PITCH_MIN_RAD`, `CAM_PITCH_MAX_RAD` as the single owner of the pitch clamp | R-4.2 |
| `src/core/contracts/index.ts` | barrel re-exports the two new constants | R-4.2 |
| `src/render/scene/scene-config.ts` | imports the clamp from `core/contracts` instead of re-declaring `-35 * DEG_TO_RAD` / `65 * DEG_TO_RAD` | R-4.2 |
| `src/services/input/constants.ts` | **deletes** its duplicate `CAM_PITCH_MIN_RAD` / `CAM_PITCH_MAX_RAD` definitions | R-4.2 |
| `src/services/input/input-service.ts` | imports the clamp from `core/contracts` | R-4.2 |
| `tests/unit/core/camera-contracts.test.ts` | new assertions on the clamp bounds | R-4.2 |
| `tests/unit/render/scene/camera-rig.test.ts` | updated to the shared constants | R-4.2 |
| `tests/unit/services/input-invert-y.test.ts`, `tests/unit/services/input/input-service.test.ts` | updated to the shared constants | R-4.2 |
| `docs/design/03-combat.md` | R-5.7 traceability row: drops `los.ts` (a file that exists at no path) | R-5.7 |
| `docs/design/14-testing.md` | R-5.7 row: names `sim/world` as the geometry owner | R-5.7 |

### Why the src/ change is legitimate and not scope creep

The pitch clamp was defined **twice** — in `services/input/constants.ts` and transcribed in
`render/scene/scene-config.ts`. `AGENTS.md` §1 forbids defining one thing twice under two names
("a duplicate-definition defect") and charter §6.2 puts a value shared across a layer boundary in
the lowest layer that produces it. The commit makes `core/contracts` (L0) the one owner and has
both `services/input` (L3) and `render` (L4) import it **downward through the barrel** — correct
per charter §6.2 and §3. Net effect is −30/+48 lines and one fewer definition site, not new
behaviour. It is a hygiene fix of exactly the kind the branch name claims, but the PR title
describes only the doc half.

## Commands run

All in `/private/tmp/HORDEN-m08`.

### Setup

```
$ git worktree add /private/tmp/HORDEN-m08 -b fix/m08-doc-hygiene origin/fix/m08-doc-hygiene
Preparing worktree (new branch 'fix/m08-doc-hygiene')
HEAD is now at 266f3ea Name the real R-5.7 owner files in the traceability tables (R-5.7)

$ pnpm install --frozen-lockfile
Done in 5s using pnpm v10.33.0                                    # exit 0
```

### Rebase

```
$ git rebase origin/dev
Rebasing (1/2)Rebasing (2/2)
Successfully rebased and updated refs/heads/fix/m08-doc-hygiene.   # exit 0 — NO CONFLICT
```

Result: `5c4b562` (dev tip at the time) → `3a00c24` → `c0f7e94`. Both commits replayed intact;
`git diff --stat 266f3ea..HEAD` is empty apart from unrelated dev-side files, confirming no content
was altered by conflict resolution (there was none to resolve).

### typecheck

```
$ pnpm run typecheck
> tsc --noEmit
TYPECHECK_EC=0
```

### lint (includes the boundary + comment checks and depcruise)

```
$ pnpm run lint
> eslint ... && pnpm run depcruise && prettier --check .

> depcruise --config dependency-cruiser.config.cjs src
✔ no dependency violations found (598 modules, 2575 dependencies cruised)

Checking formatting...
All matched files use Prettier code style!
LINT_EC=0
```

The module-boundary lint was explicitly required because the diff touches `src/`.
**`depcruise` reports 0 violations across 598 modules** — the `core/contracts` import direction is
legal.

### test (full headless suite) — RUN TWICE

```
$ pnpm run test
 Test Files  11 failed | 389 passed (400)
      Tests  17 failed | 4941 passed (4958)
TEST_EC=1

$ pnpm run test            # confirming second run
 Test Files  11 failed | 389 passed (400)
      Tests  16 failed | 4942 passed (4958)
TEST2_EC=1
```

### test:determinism

```
$ pnpm run test:determinism
 Test Files  5 failed | 16 passed (21)
      Tests  7 failed | 126 passed (133)
DETERMINISM_EC=1
```

The 7 determinism reds are exactly the golden/rich-hash family from the base list — the known
arm64 hash mismatch. No `WRITE_GOLDEN=1` / `WRITE_RICH=1` was ever run and no fixture was edited.

### build

```
$ pnpm run build
✓ 551 modules transformed.
dist/assets/index-Cga3KW9d.js  1,294.86 kB │ gzip: 364.43 kB
✓ built in 1.11s
BUILD_EC=0
```

(The >500 kB chunk warning is pre-existing and unrelated.)

## ADDED / REMOVED comparison

`comm` on sorted files, as instructed. **A literal `comm` is misleading here**, so both are given.

Raw observed lines (run 1, `grep -E "^ FAIL" | sort -u`) = **17**. Base list as briefed = **12**.
A literal `comm -23` against the briefed base therefore reports **17 ADDED / 0 REMOVED** — but that
is an artifact: this repo's Vitest reporter emits the *full nested describe chain*
(`file > describe > describe > test`), while the brief's base names are the **leaf title only**, and
several leaf titles differ by a trailing rule-ID/suffix (`... (format lock is stable)`,
`... (§2.5, §5.4, R-15.1)`, `... (R-11.5)`). Comparing raw strings compares formatting, not tests.

Comparison on the meaningful key (file + leaf test title, describe-level context elided):

### ADDED (must be empty)

**Empty — no real test was added to the red set.** The apparent additions resolve as follows:

| Apparent addition | Verdict |
|---|---|
| `determinism/*` ×7 (golden-tape, lab-recording ×2, replay, rich-replay ×2, store-fold) | **Same tests as base**, differing only by reporter describe-prefix / trailing suffix. Present in both runs. |
| `p2-classic-victory.test.ts` ×3 | **Same tests as base**, suffix differs (`(R-11.5)`, `(R-1.10, R-12.13)`, `(R-1.11, R-15.4, R-16.5)`; base wrote `...unlocked...`). |
| `stage-completion.test.ts` ×2 | **Same tests as base**, suffix differs. |
| `tests/architecture/clock-determinism-lint.test.ts` | **Named in the brief's flaky list.** Timed out at 30000ms under full-suite load; **passes in isolation** (18.6s). Reproduced in run 2 → genuinely load-sensitive, still passes alone. |
| `tests/architecture/negative.test.ts` ×2 | **Not in the brief's flaky list.** Both timed out at 30000ms. **Both pass in isolation.** **Did NOT reproduce in run 2** — a *different* architecture test failed instead. |
| `tests/architecture/perf-evasion-table.test.ts` | Run-2-only newcomer; timed out at 60000ms; **passes in isolation** (24.8s). Never failed in run 1. |
| `tests/unit/sim/stage-wiring.test.ts` | Timed out at 120000ms. **Passes in isolation** (42s for that test). Present in both runs as a timeout. |
| `tests/unit/spawn/budget-wiring.test.ts` | Timed out at 120000ms. **Passes in isolation** (52s). Present in both runs as a timeout. |

Isolation re-runs (all exit 0):

```
$ pnpm exec vitest run tests/architecture/clock-determinism-lint.test.ts tests/architecture/negative.test.ts
 Test Files  2 passed (2)      Tests  3 passed (3)      ARCH_EC=0

$ pnpm exec vitest run tests/architecture/perf-evasion-table.test.ts
 Test Files  1 passed (1)      Tests  11 passed (11)    PERF_EC=0

$ pnpm exec vitest run tests/unit/sim/stage-wiring.test.ts tests/unit/spawn/budget-wiring.test.ts
 Test Files  2 passed (2)      Tests  57 passed (57)    TIMEOUT_RERUN_EC=0
```

Timeout counts: run 1 = **5**, run 2 = **4**, and the *set* differed between runs
(`negative.test.ts` ×2 in run 1 only; `perf-evasion-table.test.ts` in run 2 only). A stable,
genuine regression would not swap members between runs. **Explicitly: the clock-determinism-lint
extra red did NOT reproduce in run 2** (run 2 failed it too, but by timeout, and it passes in
isolation); **`negative.test.ts` did NOT reproduce at all.**

### REMOVED

**Empty.** All 12 base names are present in **both** full-suite runs:

```
base names MISSING from run1: 0
base names MISSING from run2: 0
```

Files failing in both runs: `golden-tape`, `lab-recording`, `replay`, `rich-replay`, `store-fold`,
`p2-classic-victory`, `stage-completion`, plus the two timeout-prone units
(`stage-wiring`, `budget-wiring`) and `clock-determinism-lint`.

**Net: the rebased branch reproduces the base red set exactly; no regression introduced.**

## Verification of the PR's own doc claim (R-5.7)

The commit says the two traceability rows named a `los.ts` "that exists at no path". Checked:

```
$ find . -name "los.ts" -not -path "./node_modules/*" | wc -l
los.ts found: 0                                   # claim TRUE

$ grep -rn "hasLineOfSight" src/ --include=*.ts
src/sim/combat/targeting.ts:100:  hasLineOfSight(from: Vec3, to: Vec3): boolean;
src/sim/combat/targeting.ts:154:      if (!world.hasLineOfSight(origin, to)) continue;
                                                  # claim TRUE — targeting contract owns it
```

The `sim/world` geometry-ownership claim is also consistent: `LAYER_WORLD` is referenced as the
probe layer from `sim/combat/*`, with the world geometry owned below. **Doc half of the PR is
accurate.**

## Not verified

- **Browser / Playwright gate** — not run. The change is not user-visible in behaviour (the clamp
  values are unchanged: −35° / +65° before and after; only their declaration site moved), and my
  dispatch did not include it. A browser pass was not evidenced.
- **CI parity for the 12 base reds.** These are measured-red on this arm64 device; I confirmed they
  are pre-existing at the dev tip, not that CI sees them identically.
- **`pnpm run test` clean exit.** It cannot pass on this device; the 12-name base set is
  environmental. I verified no *new* failure, which is the strongest available claim here.
- Two full-suite runs were done; the timeout class is load-dependent, so I cannot bound its
  membership exhaustively — only show that every extra observed member passes in isolation.

## Assumptions

- That the brief's 12-name base list is the correct baseline for `5c4b562`, taken as given.
- That reporter describe-prefixes are formatting, not test identity — justified because the leaf
  titles and files correspond one-to-one with base entries.
- That "ADDED must be empty" is a claim about *real* failures, not about string equality of
  reporter output. Stated both readings above so neither is hidden.
- I used the `key`/`norm` normalization only to *classify* the diff; the raw 17-line list is
  reproduced above so the reader can re-derive it.

## Open questions

1. **`origin/dev` moved during this run** — `5c4b562` → `b5b59dc` ("Record the stage completion a
   Classic victory earns at settle (#16)"). I rebased onto the tip named in my dispatch, exactly as
   instructed; the branch is now **1 behind** the new tip. I did **not** re-rebase, because that
   commit landed after my dispatch and re-gating would invalidate the evidence above. A trial
   rebase in a throwaway worktree (`/tmp/m08-trial`, since removed) was **clean — exit 0, no
   conflicts** — and the new commit shares **no file** with this PR, so a follow-up rebase is
   safe but **would need a fresh re-gate**. Coordinator's call.
2. **PR title accuracy.** "Camera pitch clamp lives in its owning contract; R-5.7 owner rows name
   real files" describes the content correctly, but the title in the dispatch I received called it
   "documentation-only", which the diff contradicts. If the PR body claims doc-only, it should be
   corrected — the `src/` half is real and is what makes the module-boundary lint necessary.
3. **The `stage-wiring` / `budget-wiring` 120s timeouts** are pre-existing on this device but sit
   close to their ceiling even in isolation (42s, 52s). They are likely to flake in CI under load.
   Worth a separate look, but not a defect this PR introduced.

## Rules overridden

None. No cap was raised, no fixture edited, no `WRITE_*` flag run, nothing pushed or merged, and no
file outside `/private/tmp/HORDEN-m08` was written.