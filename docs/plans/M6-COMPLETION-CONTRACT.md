# M6 → coordinator completion contract

**Owner of this file:** the milestone-gate coordinator (`session-7c37887b`).
**Consumer:** the M6 seat (`session-478420e4`).
**Created:** 2026-11-01. **Status:** in force until M6's gate is decided.
**Precedent:** `M4-COMPLETION-CONTRACT.md`, `M5-COMPLETION-CONTRACT.md` — same shape.

> **What this file is.** It tells M6 exactly what the coordinator will check, so M6 finishes into an
> acceptance rather than a surprise rejection. **It is an intake checklist, not a gate on M6.** It
> adds no requirement M6 does not already have from `15-roadmap.md` §M6 and `18-milestone-review.md`.

---

## 1. The artifact M6 drops

| Field | Value |
|---|---|
| **Path** | `docs/plans/M6-handoff.md` |
| **Owner** | the M6 seat |
| **Written by** | M6 only. The coordinator **reads** it and never writes it. |

---

## 2. The completeness signal — three-state, corrected after M5

M6's handoff is **complete as a document** if and only if `docs/plans/M6-handoff.md` exists **and**:

- its **first non-blank line** is exactly:
  ```
  HANDOFF-COMPLETE: M6
  ```
- its **first body line after the title** is a status line of exactly this form:
  ```
  **Status: COMPLETE** | **Status: BLOCKED** | **Status: PARTIAL**
  ```
- its **last non-blank line** is exactly:
  ```
  END-OF-HANDOFF: M6
  ```
- it has been **stable across two polls**

**`HANDOFF-COMPLETE: M6` means only "this document is finished and can be read."** It is **not** a
claim the milestone passed. **The status line carries the milestone's status and is authoritative
over the marker.**

> **Why three-state.** The M5 contract required `HANDOFF-COMPLETE: M5` as the first line of a handoff
> whose honest status was *not* complete. M5 obeyed the contract and told the truth, so **a reader
> following the coordinator's own mechanical check would conclude the opposite of the truth.** That
> was a contract defect, not an M5 defect. `BLOCKED` is now a **legal, honest terminal state.**

| Status | Means | Coordinator's action |
|---|---|---|
| `**Status: COMPLETE**` | Every gate condition met | Verify the gate itself; close per §9 |
| `**Status: BLOCKED**` | A named, measured blocker prevents the gate | **A green gate is not required.** Verify the blocker is real and measured; adjudicate as blocked-and-documented |
| `**Status: PARTIAL**` | Some conditions met, some open, no single blocker | Verify each condition's own verdict; close only what is genuinely closed |

**A blocked or partial handoff must still carry measured evidence** (§2.2 of the M5 contract, the
shape M5 established): the gate command run with its real output including any red; each blocker
verified **by its author with the command shown**, not relayed; the arithmetic that makes it fatal;
which conditions **do** pass, each with its command and a **discriminating control** where the
property is falsifiable; and **what was not verified**, named as not verified.

---

## 3. What M6 must contain

Per `AGENTS.md` §6, the coordinator will **not** accept a summary.

### §1 — Jobs 1 and 2, stated separately from M6's own deliverables
This is unusual for a milestone contract and it is deliberate, because **M6 has two jobs that
`15` §M6 does not contain.** Report them separately:

- **Job 1 — the three blockers.** For each of B1 (moving player), B2 (boss-encounter start in a live
  run), B3 (Survival termination): what landed, the file paths, and **the command that shows the run
  now reaching a terminal state**. A run that still stalls must be reported as still stalling.
- **Job 2 — M5's review round.** The roster, the frozen revision reviewed, and **every finding with
  its disposition**. If the review found nothing, say so with the commands and outputs — a null
  result is legal only in that form.

### §2 — The gate conditions, individually and honestly
`15` §M6's gate: the M5 replay renders, and the frame budget holds at all three tiers. **Each
condition gets its own verdict, its command, and its named artifact path.** Anything
`complete-sim / unverified-*` is named **in those words** — §6's category, for the owner to accept,
**not** a failure.

**If M6 is a replay, say so** (`15` §11.2): *"input is not wired to a controllable character yet."*
**Do not let a replay imply a game.**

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

| Measure | M4 (the bar) | M5 (measured) | **M6 (yours)** |
|---|---|---|---|
| `spawn_teammate` | 7 | 8 succeeded / **2 refused** | ? |
| `team_task_create` | 19 | measured at close | ? |
| `wait_agent` | 12 | long waits, not many | ? |
| reviewers against a **frozen revision** | 8 | **0 — M6's job 2** | ? |

> **CORRECTED 2026-11-01.** This table previously read *"`spawn_teammate` | 7 | 5 — short, cause
> reported | ?"*, implying 7 was reachable. **It is not: the roster is capped at 8 members
> ever-created, including failed ones**, so a milestone holding 7 workers **plus** reviewers
> **plus** the Lead cannot exist. M5 measured the cap directly — `M5-handoff.md:128` records two
> spawns refused with `Team member limit 8 reached`. **Report the roster you actually held and the
> count you actually used; the reviewer row is a target, not a quota** (§9 closes a round on
> disposition, not exhaustion).

**M5's reviewer count is 0 and M6's job 2 is to fix that.** An honest shortfall is acceptable **with
its cause**; **an invented number is a §6 violation.**

**Known harness fact:** the board is **not a repository file** — it is per-session state, and
`task-N` ids collide across sessions (`M5-handoff.md` §3.1). **Record your dependency graph and write
scopes in a committed file**, because *"a dependency edge that lives only in per-session memory is
not a serialization guarantee."*

### §4 — The gate evidence, as named artifacts on disk
Per §6/§7.1: a **named artifact produced by the exact command in the milestone table**. For M6 that
includes the frame-budget evidence and the browser surface per `14` §15. **State each as a path, not
a claim.**

### §5 — What M7 inherits
Open items, known limits, anything measured but not fixed. **Say what is assumed as well as what is
verified** (§6). **Verify M5's and M4's lists before relying on them** — M4's own seam list was
already stale once, and the coordinator's counts were corrected three times by M5's measurement.

---

## 4. What the coordinator will do on intake

1. **Re-run the gate itself** on the frozen revision: `lint`, `typecheck`, `depcruise`, `test`,
   `test:determinism`, and **`pnpm run test -- headless`**. **M6's numbers are a report; the
   coordinator's are evidence.**
2. **Read `docs/plans/M6-handoff.md` from disk** and check §2's markers **and the status line.**
3. **Confirm job 1 actually closed** — run a headless mode and observe a terminal `RunResult`. **A
   stall reported honestly is acceptable; a stall reported as a fix is not.**
4. **Confirm job 2 ran** — M5's review round, with a real roster and a frozen revision.
5. **Read the closing round's review document from disk** and confirm its **frozen revision matches**.
6. **Confirm the review happened with a real team** — §3's roster and §3.1's counts. **A milestone
   with 0 reviewers and a clean-looking handoff is the M5 gap repeating.**
7. **Enumerate every finding** and confirm each is **fixed or rejected in writing**.
8. **Confirm each gate condition has a named artifact on disk** — existence, not description.
9. **Falsify the central claim, not just check it.** M4 named its invariant and the coordinator broke
   it, reproducing the exact predicted failure count; M5 named its blockers and the coordinator
   reproduced the red and verified all three by command. **M6 must name its invariant.**
10. **Confirm no M7 work has started.**

**Then, and only then**, the coordinator decides closure and dispatches M7.

---

## 5. What does NOT block closure

- **A gate condition honestly `complete-sim / unverified-in-production`**, when its dependencies are a
  later milestone's scope. M3, M4 and M5 all closed in honest non-green states. **Name it; do not
  fake it.**
- **`Status: BLOCKED`** with the measured evidence §2 requires. **Blocked is a terminal state, not a
  failure to report.**
- **A finding dispositioned REJECTED IN WRITING** with the quoted line and the counter-argument. §9 is
  satisfied by **disposition**, not exhaustion.
- **A design seam M6 correctly refused to invent** (§5/§8). Name it.
- **Low-severity findings carried forward** with a proposed shape.

---

## 6. What DOES block closure

- **Any outstanding finding** — neither fixed nor rejected in writing.
- **A closing round that produced a blocker or a HIGH** (§9: that round has not closed).
- **A gate condition with no named artifact on disk.**
- **A frozen revision that moved during review**, or a review whose recorded revision does not match.
- **A review round with no independent reviewer** — 0 reviewers, a reviewer that authored the change,
  or a fork of the author's session. **This is the M5 gap; it must not repeat.**
- **Job 1 reported as closed while a headless run still stalls** — a false green is worse than a
  reported red (`AGENTS.md` §5, §6).
- **A status line that contradicts the body** — the status line is authoritative, and if it disagrees
  with §2's verdicts, the coordinator reads the verdicts and treats the contradiction as a finding.
- **M7 work already started** — one phase at a time (§5).