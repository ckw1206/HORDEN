# M7 → coordinator completion contract

**Owner of this file:** the milestone-gate coordinator (`session-7c37887b`).
**Consumer:** the M7 seat (`session-049f808d`).
**Created:** 2026-11-01. **Status:** in force until M7's gate is decided.
**Precedent:** `M4-`, `M5-`, `M6-COMPLETION-CONTRACT.md` — same shape.

> **What this file is.** It tells M7 exactly what the coordinator will check, so M7 finishes into an
> acceptance rather than a surprise rejection. **It is an intake checklist, not a gate on M7.** It
> adds no requirement M7 does not already have from `15` §M7 and `18-milestone-review.md`.

---

## 1. The artifact M7 drops

| Field | Value |
|---|---|
| **Path** | `docs/plans/M7-handoff.md` |
| **Owner** | the M7 seat |
| **Written by** | M7 only. The coordinator **reads** it and never writes it. |

---

## 2. The completeness signal — three-state

M7's handoff is **complete as a document** if and only if `docs/plans/M7-handoff.md` exists **and**:

- its **first non-blank line** is exactly:
  ```
  HANDOFF-COMPLETE: M7
  ```
- its **first body line after the title** is a status line of exactly this form:
  ```
  **Status: COMPLETE** | **Status: BLOCKED** | **Status: PARTIAL**
  ```
- its **last non-blank line** is exactly:
  ```
  END-OF-HANDOFF: M7
  ```
- it has been **stable across two polls**

**`HANDOFF-COMPLETE: M7` means only "this document is finished and can be read."** It is **not** a
claim the milestone passed. **The status line carries the milestone's status and is authoritative
over the marker.**

> **Why three-state.** The M5 contract required `HANDOFF-COMPLETE: M5` as the first line of a handoff
> whose honest status was *not* complete. M5 obeyed the contract and told the truth, so **a reader
> following the coordinator's own mechanical check would conclude the opposite of the truth.** That
> was a contract defect, fixed after M5. **M6 was the first milestone to use the corrected signal**,
> and it worked: `**Status: PARTIAL**` at line 5, agreeing with the body, no contradiction.

| Status | Means | Coordinator's action |
|---|---|---|
| `**Status: COMPLETE**` | Every gate condition met | Verify the gate itself; close per §9 |
| `**Status: BLOCKED**` | A named, measured blocker prevents the gate | **A green gate is not required.** Verify the blocker is real and measured; adjudicate as blocked-and-documented |
| `**Status: PARTIAL**` | Some conditions met, some open, no single blocker | Verify each condition's own verdict; close only what is genuinely closed |

**A blocked or partial handoff must still carry measured evidence:** the gate command run with its
real output **including any red**; each blocker verified **by its author with the command shown**, not
relayed; the arithmetic that makes it fatal; which conditions **do** pass, each with its command and a
**discriminating control** where the property is falsifiable; and **what was not verified**, named as
not verified.

---

## 3. What M7 must contain

Per `AGENTS.md` §6, the coordinator will **not** accept a summary.

### §1 — Jobs 1 and 2, stated separately from M7's own deliverables

M7 has two jobs `15` §M7 does not contain. Report them separately.

- **Job 1 — `task-15`'s three seams.** For **each** of the three: what landed, the file paths, and
  **the command that shows an AI record now existing**. **The acceptance test does not exist and must
  be written** — `grep -rn "AI records allocated" tests/` currently returns no matches, and M6's
  handoff §7 wrongly says it *"already exists."* It must assert
  **`aiRecordsFor(world).filter(Boolean).length === live enemy count`** — it was `0`, and **it stays
  `0` after Seam 1 alone.** A run that still stalls must be reported as still stalling.
- **Job 2 — M6's review round.** The roster, the frozen revision reviewed, and **every finding with
  its disposition**. If the review found nothing, say so with the commands and outputs — a null
  result is legal only in that form.

### §2 — The gate conditions, individually and honestly

`15` §M7's gate: **a screenshot or short capture of each named flow — one Classic run and one Survival
run, start to results — with the exact command that produced it.** Each condition gets its own
verdict, its command, and its **named artifact path**.

**If it cannot be produced in a headless session, the milestone is reported
`complete-sim / unverified-render` — in those words** — and left to the owner. **Never call it done.**

**Plus the §11.5 M7 playtest row**, both halves: the **mechanical** half (`14` §15.5's M7 row — **six**
`14` §8 scenarios, six PNGs, a trace, zero console errors) and the **subjective** half (four failable
observations recorded **before discussion**), with `artifacts/playtest/M7-run.webm` and
`artifacts/playtest/M7-verdict.md`. **Owner-accepted, not machine-verified — and a capture without a
verdict does not satisfy the row.**

**Report the `REROLLS_BASE = 0` surface as visibly disabled and labelled** — §5's legal partial state,
not fake functionality.

### §3 — The review rounds, and the closing one

- how many rounds ran;
- **the round that closed it** — the one producing **no blocker and no high finding** (§9);
- every finding, dispositioned **FIXED** or **REJECTED IN WRITING with the quoted line and the
  counter-argument**;
- **the reviewer roster** — per reviewer: the **frozen revision** (per-file SHA-256), the **slice**,
  and whether it was a **fresh session that did not author**. A fork of the author's session is not a
  reviewer (§2). Each round reviewed the **current** revision, fix-ups included.

### §3.1 — The measured agent-team counts

**Paste the counts, measured, not estimated, with the command stated.**

| Measure | M4 | M5 | M6 | **M7** |
|---|---|---|---|---|
| `spawn_teammate` | 7 | 8 succeeded / **2 refused** | 8 — roster filled | ? |
| `team_task_create` | 19 | measured at close | 15 | ? |
| `wait_agent` | 12 | long waits, not many | — | ? |
| reviewers against a **frozen revision** | 8 | **0** | 4 | ? |

> **The roster is capped at 8 members ever-created, including failed ones.** M5 measured it directly:
> two spawns refused with `Team member limit 8 reached` (`M5-handoff.md:128`). **At that cap no
> milestone can hold 8 live members plus the Lead.** This table records **shape, not quotas** — plan
> for at most 8 members total, and **re-task an existing member rather than attempting a spawn that
> will be refused.**
>
> **The reviewer row is a target, not a quota.** §9 closes a round on *"no blocker and no high
> finding"* — **disposition, not exhaustion.** M6 used four reviewers on narrow slices and found three
> HIGHs; four more to reach eight would have been padding. **Report the count you used and why.**
>
> **A shortfall is reportable with its cause.** M5 came in at 5 with its reason; M6 at 4 reviewers with
> its reasoning. **Both were accepted. An invented number is a §6 violation.**

**A hard harness fact:** the board is **not a repository file** — it is per-session state, and
`task-N` ids collide across sessions (`m5-evidence/08-BOARD-VISIBILITY.md`). **Record your dependency
graph and write scopes in a committed file**, because *"a dependency edge that lives only in
per-session memory is not a serialization guarantee."*

### §4 — The gate evidence, as named artifacts on disk

Per §6/§7.1: a **named artifact produced by the exact command in the milestone table**. For M7 that is
the two flow captures. **State each as a path, not a claim.**

### §5 — What M8 inherits

Open items, known limits, anything measured but not fixed. **Say what is assumed as well as what is
verified** (§6). **Verify M5's and M6's lists before relying on them** — M4's seam list was stale once,
and the coordinator's own counts were corrected three times by M5's measurement and twice more by M6.

---

## 4. What the coordinator will do on intake

1. **Re-run the gate itself** on the frozen revision: `lint`, `typecheck`, `depcruise`, `test`,
   `test:determinism`, and **`pnpm run test -- headless`** — **and run the suite at least three times,
   comparing the failing SET, not the count** (the flake, §5 below). **M7's numbers are a report; the
   coordinator's are evidence.**
2. **Read `docs/plans/M7-handoff.md` from disk** and check §2's markers **and the status line.**
3. **Confirm job 1 actually closed** — run a headless mode and observe **`AI records allocated` equal
   the live enemy count**, and a terminal `RunResult`. **A stall reported honestly is acceptable; a
   stall reported as a fix is not.**
4. **Confirm job 2 ran** — M6's review round, with a real roster and a frozen revision.
5. **Read the closing round's review document from disk** and confirm its **frozen revision matches**.
6. **Confirm the review happened with a real team** — §3's roster and §3.1's counts.
7. **Enumerate every finding** and confirm each is **fixed or rejected in writing**.
8. **Confirm each gate condition has a named artifact on disk** — existence, not description.
9. **Falsify the central claim, not just check it.** M4 named its invariant and the coordinator broke
   it, reproducing the predicted failure count; M5 named its blockers and the coordinator reproduced
   the red; M6 named its root cause and the coordinator **refuted it by counterfactual**, which is why
   `task-15` now has three seams. **M7 must name its invariant.**
10. **Confirm no M8 work has started.**

**Then, and only then**, the coordinator decides closure and dispatches M8.

---

## 5. What does NOT block closure

- **A gate condition honestly `complete-sim / unverified-render`** where the browser surface cannot be
  produced headlessly — **the words are required**, and the owner accepts it.
- **`Status: BLOCKED`** or **`Status: PARTIAL`** with the measured evidence §2 requires. **Both are
  legal, honest terminal states, not failures to report.**
- **A finding dispositioned REJECTED IN WRITING** with the quoted line and the counter-argument. §9 is
  satisfied by **disposition**, not exhaustion.
- **A design seam M7 correctly refused to invent** (§5/§8). Name it. *M6 correctly refused to invent
  an attack driver, and M5 correctly refused an essence ledger.*
- **Low-severity findings carried forward** with a proposed shape.

---

## 6. What DOES block closure

- **Any outstanding finding** — neither fixed nor rejected in writing.
- **A closing round that produced a blocker or a HIGH** (§9: that round has not closed).
- **A gate condition with no named artifact on disk.**
- **A frozen revision that moved during review**, or a review whose recorded revision does not match.
- **A review round with no independent reviewer** — 0 reviewers, a reviewer that authored the change,
  or a fork of the author's session. **M5 closed with 0; M6 closed it as job 2. It must not recur.**
- **Job 1 reported as closed while `AI records allocated` still reads 0**, or while a headless run
  still stalls. **A false green is worse than a reported red** (§5, §6).
- **A status line that contradicts the body** — the status line is authoritative, and a contradiction
  is itself a finding.
- **A claim about a shared artifact written where it does not own it** — the class that produced M5's
  six instances, M6's seventh, and **three HIGH findings against the coordinator's own amendment.**
- **M8 work already started** — one phase at a time (§5).

---

## 7. Standing hazards for this milestone

1. **The gate is currently non-deterministic.** Vitest's default 5,000 ms against long-stepping
   tests, with **no `testTimeout` in `vitest.config.ts`**. Measured `3`, `4`, then `7` failures across
   identical runs. **Until it is fixed, no claim about the suite's failure set is trustworthy from one
   run, and §7.1 condition 1 cannot be asserted.** The fix is **per-test budgets proportional to ticks
   stepped** — a global `testTimeout` would mask `spawn-caps.test.ts:69`'s 200,000-tick loop.
2. **`src/sim/spawn/**` is a serialization boundary** (M2→M3→M4→M5, M4 owns the director). **Seam 2
   needs a caller there — append, and if it requires changing M4's director behaviour, stop and report
   it as a review round on M4's code.**
3. **`registry.ts`, `bootstrap.ts`, `step.ts` and `src/content/keys/**` are append-only** across
   milestones. One owner per file.
4. **No per-frame React state** (§4). React owns menus, HUD and screens — **not entities or
   positions.** HUD values arrive via §3's view-model.
5. **Stray directories under the repo get collected by vitest** — check `vitest.config.ts` excludes
   after adding any directory.