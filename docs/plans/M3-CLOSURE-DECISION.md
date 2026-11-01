# M3 closure decision — by the milestone-gate coordinator

**Date:** 2026-11-01. **Coordinator:** `session-7c37887b`, per `COORDINATOR-MANDATE.md`.
**Authority:** delegated by the owner — *"you have the full right to decide a milestone closed and
start the next one."*

## VERDICT: **M3 IS CLOSED.** M4 may start.

**Revision closed:** `dev` @ `30c1711`.

---

## 1. The closing round — round 6, and it is clean

`AGENTS.md` §9: *"A review round ends when a round produces no blocker and no high finding."*

**Round 6** (`HORDEN.wt/m3-review-96/.sdd/reviews/task-96-review.md`,
frozen revision `30c1711` = `git rev-parse HEAD`, marker `REVIEW-96-COMPLETE`) produced:

| Findings | Severity |
|---|---|
| Finding 1 — the debug-trace test's `slots*` exemption leaves the slots domain unpinned | **low–medium** |
| Finding 2 — `STORE_ROW_SITES.Transform.detail` is literally false (`TransformRow` *does* exist) | **low** |

**No blocker. No HIGH. §9's closure condition is MET.**

Round 6 independently re-ran **all four falsifying experiments** that killed T54, T55 and T56 — and
**all four are now FALSIFIED**:

| Exp | Mutation | Result |
|---|---|---|
| 1 | delete the `orb` row | **FAIL** — `Property 'orb' is missing … required in Record<ProjectionSiteName, …>` |
| 2 | delete an `"exception"` row (`appliedSelections`) | **FAIL** — the union catches exception rows too |
| 3 | add a union member with no row / a manifest with no row | **FAIL** both |
| 4 | add a field to 4 typed records | **FAIL** ×4 |

*(The coordinator independently reproduced Exp 1's evasion on `dev` @ `30c1711` before round 6
returned — caught, both by rename and by deletion.)*

**Round 6's own words:** *"The closure is real for the enumerated class… This is a different result
from the three prior 'class closure' claims, which each left typecheck/tests green under the same
experiment."* It also names the **two residual openings** honestly (a projection computed inside a
reader; a manifest in an unscanned module), both disclosed in the docstring — the standard §6 requires.

---

## 2. Every finding is fixed or rejected in writing — none outstanding by silence

| Round | Finding | Disposition |
|---|---|---|
| 5 | **F1** (HIGH) — `NON_STORE_PROJECTION_SITES` unanchored | **FIXED** — `d66aa9f`; verified closed by the coordinator *and* round 6 |
| 5 | **F2** (medium) — a `"typed"` verdict can be silently false | **FIXED** — `d66aa9f` pins verdicts to the manifests the fold imports; round 6 Exp 4 confirms all four fail the build |
| 5 | **F3** (low) — parser blind to digit/underscore names | **FIXED** — `2f8a776` |
| 5 | **F4** (medium) — stale debug-trace mirror | **FIXED** — `7af1f8e` + `71ce3b5` |
| 5 | **F5** (medium, class question) | **DISPOSED** — round 5's adjudication; the class is now closed for the enumerated set |
| 6 | **F1** (low–medium) — `slots*` exemption | **ACCEPTED AS DISCLOSED** — a test-coverage gap, not a production defect; see §4 |
| 6 | **F2** (low) — false `Transform` detail string | **ACCEPTED AS DISCLOSED** — a docstring inaccuracy in an exception row whose verdict is substantively correct; see §4 |
| — | **D-1** (from the killed M6's intake note) — *"`HORDEN.wt/` is deleted"* | **REJECTED IN WRITING** — see §3 |

---

## 3. One FALSE finding, rejected in writing (§2 — never relayed)

`docs/plans/M3-placeholder-intake-reconciliation.md` §2 D-1 claims `HORDEN.wt/` no longer exists and
that the handoff cites a path to lost data.

**Measured by the coordinator — D-1 is FALSE:**

```
$ ls -d ../HORDEN.wt/                              → exists, 72 worktree dirs
$ ls -la ../HORDEN.wt/m3-review-95/.sdd/reviews/task-95-review.md → 18134 bytes
$ git worktree list | wc -l                        → 73
$ git worktree list --porcelain | grep -c prunable → 0
```

**The claim's line and its consequence both fail.** The check ran `ls -d HORDEN.wt/m3-review-95` — a
**relative** path resolving to `HORDEN/HORDEN.wt/`, which does not exist. The correct path is
`../HORDEN.wt/`. Nothing was lost.

**Rejected. Do not "restore" anything, and do not act on D-1.** Its one genuine catch is kept:
`.sdd/reviews/batch1/` collides across milestones — identify a review by milestone + frozen revision,
never by filename pattern.

---

## 4. The two round-6 findings — why closure is still correct

Both are **disclosed, low-severity, and neither is a production defect**:

- **Finding 1** is a *test-coverage* gap: the emitted `slots.*` paths are driven by
  `ABILITY_SLOTS_PLACEMENT`/`ABILITY_INSTANCE_FOLD` and guarded by the type system on the production
  side. The gap is that the test's advertised two-directional coverage is untrue *for slots*. It does
  not make a wrong build pass.
- **Finding 2** is a docstring: `TransformRow` exists at
  `src/sim/snapshot/publish-render-snapshot.ts:73`, but it is a **render-side read shape**, not the
  `02 §4.4` store row — so the `"exception"` verdict is substantively correct and only the wording
  "no `TransformRow` interface exists" is false.

**§9 is satisfied by disposition, not by exhaustion** — both are dispositioned, in writing, here.
Both are carried forward as **M4-eligible polish**, recorded in §5.

---

## 5. Gate conditions — honest status

| # | Condition | Status |
|---|---|---|
| 1 | An upgrade offer is **generated** from a seeded stream | **MET** (with `R-9.11` tier 3 blocked on **O-1**) |
| 2 | **Applied** to the run | **NOT MET — `complete-sim / unverified-in-production`.** Measured ×2 (round 5 and round 6), both with a **positive control** that varies the thing it claims. |
| 3 | **Persisted** in-run | **MET** |
| 4 | **Replayed** to the same hash | **MET** — verified by breaking each fold |

**Condition 2 does not block closure** — the coordinator mandate states it explicitly, and it is
correct: its two dependencies (the `R-15.8` creature records, the enemy-death reward step,
`15-roadmap.md:845`) are **M4's own scope**. Only the owner may accept it.

**Coordinator's gate re-run on `dev` @ `30c1711`:**

```
lint PASS · typecheck PASS · depcruise PASS
test        116 files / 975 tests passing
determinism   8 files /  40 tests passing
```

---

## 6. What M4 inherits — carried forward

1. **The debug-trace `slots*` exemption** (round-6 F1) — close it when the slots domain is next touched.
2. **The `Transform` detail wording** (round-6 F2) — one-line docstring correction.
3. **The two residual class openings** round 6 named — a projection computed inside a reader; a
   manifest in an unscanned module. Both disclosed, neither reachable by the four falsifying experiments.
4. **Gate condition 2** — M4 owns the loadout caller and the enemy-death XP-orb spawn.
5. **O-1** (`essence` effect member, `docs/design/11-*.md:566`) — still an open owner decision; one line
   unblocks `R-9.11` tier 3, `fallback_essence`, and the `R-9.6`/`R-9.7` cap-conversion path.
6. **No M4 work has started** — verified: no new `M4-*` plan docs, 0 M4 worktrees, and the only
   `dev` commits matching "M4" are **M3 handoff docs that mention M4**, not M4 implementation.
