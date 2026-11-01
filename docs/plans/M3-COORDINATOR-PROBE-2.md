# M3 — coordinator probe #2: gate-condition artifacts, and one falsification

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01, round 5/60.
**Revision:** `dev` @ `30c1711` (unchanged since closure).

**Why this probe exists.** Probe #1 verified the closure (round 6 clean, HIGH falsified) but **did not
enumerate the four gate conditions' artifacts**, which `COORDINATOR-MANDATE.md` §1 requires — *"confirm
each gate condition has a named artifact on disk."* This probe closes that gap, and adds the one form
of check that matters most (§6): **falsify the central claim rather than confirm it.**

---

## 1. Each condition's evidence, located on disk

| # | Condition | Evidence |
|---|---|---|
| 1 | Offer **generated** from a seeded stream | `tests/unit/build/offer-generator.test.ts`, `offer-eligibility.test.ts`, `offer-fortune.test.ts`, `apply-upgrade.test.ts` |
| 2 | Offer **applied** to the run | **NOT MET** — `complete-sim / unverified-in-production`, owner-acceptable, non-blocking |
| 3 | **Persisted** in-run | `tests/unit/build/level-up-fsm.test.ts`, `level-up-system.test.ts`, `run-loadout.test.ts` |
| 4 | **Replayed** to the same hash | `tests/determinism/progression-hash.test.ts`, `abilities-hash.test.ts`, `level-up-draw-hash.test.ts`, `store-fold.test.ts`, + the replay harness |

**Measured, run by the coordinator:**

```
$ pnpm exec vitest run tests/unit/build/
 Test Files  28 passed (28) · Tests 226 passed (226)

$ pnpm exec vitest run tests/determinism/progression-hash.test.ts tests/determinism/abilities-hash.test.ts
 Test Files   2 passed  (2) · Tests  12 passed  (12)
```

**So the artifacts exist, are named, and pass.** §4 item 5 of the mandate is now satisfied for M3.

---

## 2. The falsification — condition 4 is genuinely enforced, not vacuous

`AGENTS.md` §6: *"a test that still passes when the implementation body is deleted"* is a defect.
**Confirming tests pass is not evidence; the check is whether breaking the mechanism fails them.**

**Mutation:** `hashed-fields.ts:453` — flip `xpTotal` (a field condition 4 claims is folded) from
`hashed: true` to `hashed: false`.

```
$ pnpm exec vitest run tests/determinism/
 Test Files  5 failed | 3 passed (8)
      Tests  6 failed | 34 passed (40)
```

**Caught, 6 tests across 5 files.** The fold is real. Restored; `git diff` on the file is empty.

*(This is the same method the coordinator used on M3's round-5 HIGH — replay the exact evasion and
require the build to reject it. Both held.)*

---

## 3. Verdict — unchanged

**M3 remains CLOSED.** This probe adds evidence, not doubt:

- round 6 produced **no blocker and no HIGH** (§9 met) — re-confirmed by its report JSON matching its
  review document
- the round-5 HIGH is **falsified as closed** (two independent checks)
- all four gate conditions now have **located, named, passing artifacts** — except condition 2, which
  is the owner-acceptable `complete-sim / unverified-in-production` case
- condition 4's enforcement is **falsified-and-held**, not merely green

---

## 4. What this changes for M4

Nothing blocking. The M4 completion contract (`M4-COMPLETION-CONTRACT.md`) already requires M4 to
supply each gate condition's **named artifact on disk**, and expects its central invariant to be
**independently broken and re-verified** by the coordinator. This probe is that standard, applied to
M3 retrospectively so the bar is demonstrated rather than described.
