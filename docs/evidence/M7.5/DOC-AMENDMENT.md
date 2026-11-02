# M7.5 — the design-doc amendment Job 3 caused

**Owner:** `lead`. **Why:** `AGENTS.md` §5 — *"When a deliberate architectural decision changes,
update the design doc in the same change. ... The doc amendment belongs to the change that caused
it — the coordinator assigns the doc edit to a worker rather than deferring it."* Job 3's deletion of
`sim.hotPathAllocs` is that decision; this is its amendment.

**Authored by `lead`, not by W3**, because `docs/design/**` was deliberately excluded from W3's
write scope and W3 was instructed to **report** the stale lines rather than edit them. W3 and `r3`
both produced enumerations; this file records what was done with them.

## The enumeration was incomplete, and that is the milestone's own defect class

W3 enumerated **9** lines by grepping the counter's **name**:

```
$ git grep -n "hotPathAllocs" -- 'docs/design/**'   -> 9
13-performance.md:256,445,481,509 · 14-testing.md:672,680
09-presentation.md:178 · 15-roadmap.md:1212,1224
```

`r3-job3-deletion-verify` found that **this enumerated the name, not the gate**, and that **6 more
lines reference A9 by gate ID** and were now false about A9's enforcement:

```
$ git grep -n "\bA9\b" -- 'docs/design/**'   -> 15 hits
missing from W3's set: 14-testing.md:674,729,730,733,735,736,752,760 · 13-performance.md:506
  (+ 09-presentation.md:825, a done-when condition)
excluded as unrelated ("A9 Choose-generation signature", a different subject):
  REVIEW-FINDINGS.md:216,465
```

**This is `AGENTS.md` §6's "a verification claim is only as strong as the enumeration behind it",
committed by the reviewer against the author — and it is the same shape as the eleven M7.5 review
rounds: a correction applied to the claim's *name* rather than to the *claim*.**

## What was amended

| File | Lines | Change |
|---|---|---|
| `13-performance.md` | `:257` §6.3 clause 2 | The old clause *"the §11 profiler exposes `sim.hotPathAllocs` (should be a constant 0)"* replaced by a quad inventory of `pool.grow` **plus an amendment note** stating the counter was deleted, why, and that **A9 is asserted at the primitive with per-surface coverage**. |
| `13-performance.md` | `:446` §11.1 table | `sim.hotPathAllocs` removed from the profiler's overflow-counter row. |
| `13-performance.md` | `:481` §12 A9 row | `` `= 0` (`sim.hotPathAllocs`, §6.3) `` → **"asserted at the primitive by the allocation-guard tests, §6.3"**. |
| `13-performance.md` | `:506` R6 row | `` `sim.hotPathAllocs` = 0 (gate A9) `` → the primitive guard tests. |
| `14-testing.md` | `:672` | `sim.hotPathAllocs` removed from the measured-counter list. |
| `14-testing.md` | `:674` | A9 removed from the stress-scene subset; routed to the primitive guards. |
| `14-testing.md` | `:680` | **The allocation-guard paragraph rewritten.** It described `tests/perf/allocation-guard.test.ts` asserting `sim.hotPathAllocs === 0` — **a gate file that does not exist** (`tests/perf/` holds only `.gitkeep`) asserting **a counter that was deleted**. |
| `14-testing.md` | `:730,733` | A9 added to stages 2 and 5 as a genuine enforcement. |
| `14-testing.md` | `:735,736` | A9 **removed** from the perf smoke/gate stages, with the exclusion stated. |
| `14-testing.md` | `:752` | A9's stage row re-pointed to stages 2/5. |
| `14-testing.md` | `:760` | **The sharpest finding.** *"no gate is enforced by zero"* was true when written and is now **false as stated**. Amended with the honest statement: every gate is enforced by ≥1 stage, **A9's coverage is partial**, and its residual is open work. |
| `09-presentation.md` | `:178` | Named the deleted counter; the render loop's allocation surface is now **explicitly uncovered** rather than implied covered. |
| `15-roadmap.md` | `:1212` | M7.5's own deliverable statement marked **resolved by deletion**, with the design consequence. |

`15-roadmap.md:1233` (`G3`'s gate statement) is **left unchanged deliberately**: it is a *design
specification* of a gate, and rewriting a design spec to say "resolved" would misstate its purpose.

## Two `src/sim/**` docstrings — the sweep W3 correctly carried

W3 declined to edit these (W1 owned `src/sim/**` and was active). **The sweep ran after W1 stopped
writing**, which is the ordering the dependency graph requires.

- **`publish-render-snapshot.ts:292` — the comment LIED, and `r3` was right to escalate it from
  "no functional impact".** It read, in the **present tense**, that `hotPathAllocs` *"stay[s] at
  [its] construction value (`0`)"* and credited *"gate A9"* — a live claim of coverage for a counter
  and a gate that no longer exist. **Rewritten** to describe only `poolGrowthEvents`, with a note
  recording the removal.
- **`targeting-system.ts:173` — `r3` recommended REJECTING W3's proposed rewrite, and `lead`
  upholds the rejection.** The line is *"The reviewer also established that no gate catches this:
  `hotPathAllocs += 0` is hardcoded..."* — **past tense, a provable quotation** of a then-true
  finding. `git grep "hotPathAllocs += 0"` → zero hits in code, confirming it quotes history.
  **Rewritten to be false? No — left as history, with one clarifying sentence added.** Deleting true
  history to satisfy a grep is the `b94ca2f` failure (*"the repair DELETED a true statement"*) this
  milestone's own handoff records.

## Verification

```
$ npx tsc --noEmit            -> exit 0 (excluding W1's known-bad untracked scratch)
$ pnpm exec vitest run tests/unit/core/perf-counters.test.ts \
    tests/architecture/perf-read-guard.test.ts tests/architecture/perf-runtime-guard.test.ts \
    tests/architecture/perf-write-only.test.ts tests/unit/spawn/stress-scene.test.ts \
    tests/unit/combat/store-class-guard.test.ts
  Test Files  6 passed (6)
       Tests  38 passed (38)
```

**Remaining `hotPathAllocs` mentions in `docs/design/**`: 6, all deliberate** — four amendment notes
plus `09:178`, `14:680`, `15:1212`, `15:1233`, each of which now names the *deletion* rather than
asserting the counter exists. **A grep count is not the acceptance criterion; a grep whose hits are
each classified is.**
