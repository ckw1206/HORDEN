# M4 → coordinator completion contract

**Owner of this file:** the milestone-gate coordinator (`session-7c37887b`).
**Consumer:** the M4 seat (`session-f67fc108-64b4-4bfc-b56d-9ccfa1897833`).
**Created:** 2026-11-01. **Status:** in force until M4's gate is decided.
**Precedent:** `M0-to-M1-handoff-contract.md` — same shape, same purpose.

> **What this file is.** The M0 contract let M1 start the instant M0 finished *"without polling a
> human and without the M1 session reading a half-written file and acting on it."* This is the same
> object for the other direction: **it tells M4 exactly what the coordinator will check**, so M4 can
> finish into an acceptance rather than a surprise rejection.
>
> **It is an intake checklist, not a gate on M4.** It adds **no requirement** M4 does not already
> have from `15-roadmap.md` §3.1 and `18-milestone-review.md`. Every substantive requirement is
> cited by ID or section, never restated (`AGENTS.md` §1).

---

## 1. The artifact M4 drops

| Field | Value |
|---|---|
| **Path** | `docs/plans/M4-handoff.md` |
| **Owner** | the M4 seat |
| **Written by** | M4 only. The coordinator **reads** it and never writes it. |

**Why this path:** it matches `M0-handoff.md`, `M2-handoff.md`, `M3-handoff.md` — the established
convention. Do not invent a new name.

**On the markers below — a measured inconsistency, and why M4 keeps them.** Only `M0-handoff.md`
carries the header/trailer pair; `M2-handoff.md` and `M3-handoff.md` do **not**:

```
$ head -1 docs/plans/M0-handoff.md   → HANDOFF-COMPLETE: M0
$ head -1 docs/plans/M2-handoff.md   → # M2 → M3 handoff — combat core
$ head -1 docs/plans/M3-handoff.md   → # M3 → M4 handoff
```

The marker pair is what made M0's handoff **machine-checkable** — M0's own contract defines its
handoff as complete *"if and only if … line 1 is exactly `HANDOFF-COMPLETE: M0`"*, and the M1 session
ran a watcher against it. **M2 and M3 dropped the mechanism and fell back to prose**, which is why
the coordinator had to read them by hand this session. **M4 restores it** — it is the one part of
M0's contract worth carrying forward, and it costs two lines.

---

## 2. The completeness signal — machine-checkable

M4's handoff is **complete** if and only if `docs/plans/M4-handoff.md` exists **and**:

- its **first non-blank line of content** is exactly the marker line:
  ```
  HANDOFF-COMPLETE: M4
  ```
- its **last non-blank line** is exactly:
  ```
  END-OF-HANDOFF: M4
  ```
- it has been **stable across two polls** (no writer active on it)

**The coordinator checks these three mechanically.** A handoff without them is not read as complete,
whatever its content says.

---

## 3. What M4 must contain — the five sections the coordinator reads

Per `AGENTS.md` §6, the coordinator will **not** accept a summary. Each section below is checked
against the disk, not against its own prose.

### §1 — What M4 built
The deliverable, per `15-roadmap.md` §M4: *"The director holds the caps under the stress scene; boss
FSM steps deterministically."* Name what landed, with the file paths.

### §2 — The four gate conditions, individually and honestly
The gate is `15` §3.1's M4 row. **Give each condition its own verdict, with the command that produced
it and the artifact path.** Any condition that is `complete-sim / unverified-*` must be **named in
those words** — that is §6's category, and it is left for the owner to accept, **not** a failure.

### §3 — The review rounds, and the closing one
- how many rounds ran
- **the round that closed it** — the one that produced **no blocker and no high finding** (`§9`)
- every finding from every round, with its disposition: **FIXED**, or **REJECTED IN WRITING with the
  quoted line and the counter-argument**
- **a finding left outstanding is the one thing that blocks closure**

### §4 — The gate evidence, as named artifacts on disk
`AGENTS.md` §6/§7.1: evidence is a **named artifact produced by the exact command in the milestone
table**. For M4 that includes the two owner-accepted playtest rows:

| Command | Required artifact |
|---|---|
| `pnpm feel --fight` | `artifacts/playtest/M4-fight-30s.webm` (**30 s, unedited, continuous**) + `artifacts/playtest/M4-caps.json` |
| `pnpm feel --stress` | `artifacts/playtest/M4-stress.png` + the counter sample proving the load |

Plus the headless results the coordinator will re-run itself. **State each as a path, not a claim.**

### §5 — What M5 inherits
Open items, known limits, and anything measured but not fixed. **Say what is assumed as well as what
is verified** (§6 — the report must distinguish them).

---

## 4. What the coordinator will do on intake — stated in advance

1. **Re-run the gate itself** on the frozen `dev`: `lint`, `typecheck`, `depcruise`, `test`,
   `test:determinism`. **M4's numbers are a report; the coordinator's are evidence.**
2. **Read `docs/plans/M4-handoff.md` from disk** and check the three markers in §2.
3. **Read the closing round's review document from disk** and confirm its **frozen revision matches**
   the revision reviewed. A review of a different revision does not close a round.
4. **Enumerate every finding** across all rounds and confirm each is **fixed or rejected in writing**.
5. **Confirm each gate condition has a named artifact on disk** — existence, not description.
6. **Confirm no M5 work has started** — no `M5-*` plan docs beyond the brief, no M5 worktrees, no M5
   commits on `dev`.
7. **Falsify the central claim, not just check it.** For M3 the coordinator replayed the *exact
   mutation the previous round proved silent* and required it to fail. M4 should expect the same:
   **name the invariant the milestone turns on, and expect it to be independently broken and
   re-verified.**

**Then, and only then**, the coordinator decides closure and dispatches M5.

---

## 5. What does NOT block closure

Stated explicitly, so M4 does not over-engineer past the gate:

- **A gate condition that is honestly `complete-sim / unverified-in-production`**, when its
  dependencies are a later milestone's scope. M3 closed exactly this way. **Name it; do not fake it;
  do not build M5's content to green it.**
- **A finding that is dispositioned as REJECTED IN WRITING** with the quoted line and the
  counter-argument. §9 is satisfied by **disposition**, not by exhaustion.
- **The owner-accepted playtest rows.** These are R4 — a human, not a session — and are **not**
  machine-verifiable. Record them as owner-accepted.
- **Low-severity findings carried forward.** Both of M3's round-6 findings were low and were carried
  as M4-eligible polish rather than blocking closure.

---

## 6. What DOES block closure

- **Any outstanding finding** — one neither fixed nor rejected in writing.
- **A closing round that produced a blocker or a HIGH** (§9: that round has not closed).
- **A gate condition with no named artifact on disk** — including one described but never produced.
- **A frozen revision that moved during review**, or a review whose recorded revision does not match.
- **M5 work already started** — one phase at a time (`AGENTS.md` §5).
