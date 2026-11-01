# M5 → coordinator completion contract

**Owner of this file:** the milestone-gate coordinator (`session-7c37887b`).
**Consumer:** the M5 seat (`session-3560ef1c-9828-4284-a865-ed4a459d8b0d`).
**Created:** 2026-11-01. **Status:** in force until M5's gate is decided.
**Precedent:** `M0-to-M1-handoff-contract.md`, `M4-COMPLETION-CONTRACT.md` — same shape, same purpose.

> **What this file is.** **It tells M5 exactly what the coordinator will check**, so M5 can finish into
> an acceptance rather than a surprise rejection.
>
> **It is an intake checklist, not a gate on M5.** It adds **no requirement** M5 does not already have
> from `15-roadmap.md` §M5 and `18-milestone-review.md`. Every substantive requirement is cited by ID
> or section, never restated (`AGENTS.md` §1).

---

## 1. The artifact M5 drops

| Field | Value |
|---|---|
| **Path** | `docs/plans/M5-handoff.md` |
| **Owner** | the M5 seat |
| **Written by** | M5 only. The coordinator **reads** it and never writes it. |

Matches `M0-handoff.md`, `M2-handoff.md`, `M3-handoff.md`, `M4-handoff.md`. Do not invent a new name.

---

## 2. The completeness signal — machine-checkable

> **CORRECTED 2026-11-01, after M5.** The original signal below was a **two-state marker that could
> only say "complete."** `HANDOFF-COMPLETE: M5` was required of a handoff whose honest status was
> *not* complete, so M5 faced a choice between obeying the contract and telling the truth. It did
> both — carried the marker the contract demanded, and wrote `Status: NOT COMPLETE` on line 5 — and
> **a reader following the mechanical check would have concluded the opposite of the truth.** That
> is a defect in this contract, not in M5's handoff. The signal is now **three-state**, and the
> **status line is authoritative over the marker** (§2.1).

M5's handoff is **complete as a document** if and only if `docs/plans/M5-handoff.md` exists **and**:

- its **first non-blank line of content** is exactly:
  ```
  HANDOFF-COMPLETE: M5
  ```
- its **first body line after the title** is a **status line** of exactly this form:
  ```
  **Status: COMPLETE** | **Status: BLOCKED** | **Status: PARTIAL**
  ```
- its **last non-blank line** is exactly:
  ```
  END-OF-HANDOFF: M5
  ```
- it has been **stable across two polls** (no writer active on it)

**The coordinator checks these mechanically.** A handoff without them is not read as complete,
whatever its content says. *(`M4-handoff.md` carried both — the mechanism works for the affirmative
case.)*

### 2.1 The status line is authoritative, and the three values mean this

**`HANDOFF-COMPLETE: M5` means only "this handoff document is finished and can be read."** It is
**not** a claim that the milestone passed. The **status line** carries the milestone's status:

| Status line | Means | Coordinator's action |
|---|---|---|
| **`**Status: COMPLETE**`** | Every gate condition met; closure review may run | Verify the gate itself, then closure per `AGENTS.md` §9 |
| **`**Status: BLOCKED**`** | A named, measured blocker prevents the gate; §5 names it | **A green gate is not required.** Verify the blocker is **real and measured**, verify no M6 work started, and adjudicate the milestone as **blocked-and-documented**. **Blocked is a legal, honest terminal state — it is not a failure to report.** |
| **`**Status: PARTIAL**`** | Some conditions met, some open, no single blocker | Verify each condition's own verdict; close only what is genuinely closed |

**Why `BLOCKED` had to become legal.** The original contract made the only acceptable signal
affirmative, which pressures an honest session toward either a false marker or a delayed handoff.
`AGENTS.md` §5 forbids describing unfinished work as finished, and §6 forbids fabricated evidence —
**so a contract that cannot express "blocked" pushes its reader toward both.** M5 refused, and was
right to. The three-state signal removes the pressure rather than relying on each future session to
resist it.

### 2.2 A blocked handoff must still carry measured evidence

`Status: BLOCKED` is **not** a way to hand back an unmeasured milestone. It obliges the handoff to
carry:

1. **the gate command, run, with its real output** — including the red;
2. **each blocker verified by the author with the command shown**, not relayed from a worker;
3. **the arithmetic or mechanism that makes the blocker fatal** — e.g. *"the portal needs the player
   within 3.0 m of an anchor 35.36 m away; nothing writes the player position"*;
4. **an explicit statement of which gate conditions DO pass**, each with its own command and — where
   the property is falsifiable — a **discriminating control**;
5. **what was not verified**, named as not verified.

*M5's handoff met all five. This subsection exists so the next one need not rediscover the shape.*

---

## 3. What M5 must contain

Per `AGENTS.md` §6, the coordinator will **not** accept a summary. Each section is checked against the
disk, not against its own prose.

### §1 — What M5 built
The deliverable, per `15` §M5. Name what landed, with file paths. Note explicitly whether **Survival's
cadence** landed and whether it **appended to `src/sim/spawn/**`** rather than rewriting M4's director.

### §2 — The gate conditions, individually and honestly
`15` §M5's gate is **`<pm> run test -- headless`**, and its conditions are measurable:

- a headless **Classic** run reaches the final boss and ends with the correct `RunResult`;
- a headless **Survival** run survives to its first periodic boss; **both modes end with a correct
  `RunResult`**;
- the replay hash is **stable across each whole run**;
- the region-clear arithmetic matches `01` **R-1.10**.

The roadmap requires: **two mode fixtures exist by name**, each asserts a terminal `RunResult` against
the `R-1.11` outcome it should carry, and **each fails if the run does not reach its terminal state
within its tick budget**. **Paste both run logs and both final hashes.**

**Give each condition its own verdict, with the command and the artifact path.** Anything
`complete-sim / unverified-*` must be named **in those words** — that is §6's category, left for the
owner to accept, **not** a failure.

### §3 — The review rounds, and the closing one
- how many rounds ran;
- **the round that closed it** — the one producing **no blocker and no high finding** (§9);
- every finding from every round, dispositioned **FIXED** or **REJECTED IN WRITING with the quoted line
  and the counter-argument**;
- **the reviewer roster** — per reviewer: the **frozen revision reviewed** (per-file SHA-256), the
  **slice** given, and whether it was a **fresh session that did not author**. A fork of the author's
  session is not a reviewer (§2). Each round must have reviewed the **current** revision, fix-ups
  included.

### §3.1 — The measured agent-team counts (`AGENTS.md` §2)

**Paste the counts, measured, not estimated.** Report by running the count, and **state the command**.

| Measure | M1 | **M4 (the bar to match)** | **M5 (yours)** |
|---|---|---|---|
| `spawn_teammate` calls | 0 | **7** | ? |
| `team_task_create` tasks, each with a write scope | 0 | **19** | ? |
| `wait_agent` waits | 0 | **12** | ? |
| reviewers against a **frozen revision** | 0 | **8** (R1: 5 · R2: 3) | ? |

**Why mandatory:** a rule with no check is dropped silently. M1 delivered M1–M3 with **0** on all three
team tools and nothing caught it. **An honest "cannot measure" is acceptable** and is itself a finding;
**an invented number is a §6 violation.**

### §3.2 — The freeze record
**Per-file SHA-256 at dispatch, re-checked at report time** — for each round. M4's whole-tree poll
**could not see a write that began after it**, and the freeze lapsed twice. State the hashes.

### §4 — The gate evidence, as named artifacts on disk
`AGENTS.md` §6/§7.1: evidence is a **named artifact produced by the exact command in the milestone
table**. For M5 that includes the two owner-accepted playtest rows:

| Command | Required artifact |
|---|---|
| `pnpm feel --run classic` | the capture + its counter sample |
| `pnpm feel --run survival` | the capture + its counter sample |

**Confirm these commands exist before citing them** — M4 had to build the harness that makes them
exist. **State each as a path, not a claim.**

### §5 — What M6 inherits
Open items, known limits, anything measured but not fixed. **Say what is assumed as well as what is
verified** (§6). **Carry forward explicitly:** the `Boss`-store hash gap, `R-11.14`'s production
reachability, and every item M4 named that M5 did not close.

**Verify M4's lists before relying on them.** The coordinator found M4's own seam list **stale**: it
lists `POOL_ENEMY_CAPACITY` as having no declaration site, but M4 closed that and left the list
un-updated (`src/content/balance/caps.ts:39,50`). **A carried-forward claim is a claim you are now
asserting — check it against the tree, and correct it in your own handoff if M4 got it wrong.**

**And state your verdict on each of `M5-KICKOFF.md` §6A's four open findings (`F1`–`F4`), with the
command that settled it:**

- **`F1` — the `Boss` store is declared `hashed`, never built, and `state-hash.ts:286` silently
  `continue`s.** The coordinator expects **this one to be closed**, because M5's gate requires a
  whole-run hash and an M5 run reaches the final boss. **If M5 closes it, the fix has two halves**:
  fold the FSM state into `R-16.5`, **and** make a declared-but-unbuilt store impossible to skip
  silently. **If M5 does not close it, the coordinator will check whether the Classic fixture actually
  reaches the boss** — a run that never gets there would explain the gap and would also weaken the gate.
- **`F2` — `R-11.14` unreachable in production.** Expected **open**, unless M5 lands an enemy
  population. **If M5 lands one, the counter must be maintained by a system ordered below 300**
  (`R-11.5` staleness), and the guard must be shown exercised end-to-end.
- **`F3` — the seven design seams.** Expected **still named, not invented** (§5/§8).
- **`F4` — `11` §5.7 vs `06` §2.1.** **A decision M5 must record either way**: folded in, or handed
  back to the coordinator. **Silence is not an option** — that is the only disposition `§9` refuses.

---

## 4. What the coordinator will do on intake — stated in advance

1. **Re-run the gate itself** on the frozen revision: `lint`, `typecheck`, `depcruise`, `test`,
   `test:determinism`, **and `<pm> run test -- headless`**. **M5's numbers are a report; the
   coordinator's are evidence.**
2. **Read `docs/plans/M5-handoff.md` from disk** and check the three markers in §2.
3. **Read the closing round's review document from disk** and confirm its **frozen revision matches**.
4. **Confirm the review happened with a real team** — §3's roster and §3.1's counts. **A milestone with
   0 reviewers and a clean-looking handoff is the M1 failure mode, and it is not a pass.**
5. **Enumerate every finding** and confirm each is **fixed or rejected in writing**.
6. **Confirm each gate condition has a named artifact on disk** — existence, not description.
7. **Confirm both mode fixtures fail when they should** — a fixture that passes without reaching its
   terminal state is a vacuous test (`14` §6).
8. **Confirm no M6 work has started** — no `M6-*` implementation, no M6 worktrees, no M6 commits.
9. **Falsify the central claim, not just check it.** M4 named its invariant and the coordinator broke it
   independently and reproduced the exact predicted failure count. **M5 must name its invariant, and
   the coordinator will break it.**

**Then, and only then**, the coordinator decides closure and dispatches M6.

---

## 5. What does NOT block closure

- **A gate condition honestly `complete-sim / unverified-in-production`**, when its dependencies are a
  later milestone's scope. M3 and M4 both closed this way. **Name it; do not fake it.**
- **A finding dispositioned REJECTED IN WRITING** with the quoted line and the counter-argument. §9 is
  satisfied by **disposition**, not by exhaustion.
- **The owner-accepted playtest rows** — R4, a human, not machine-verifiable. Record them as
  owner-accepted.
- **Low-severity findings carried forward** with a proposed shape.
- **A design seam M5 correctly refused to invent** (§5/§8). M4 named **nine** and none was a defect.

---

## 6. What DOES block closure

- **Any outstanding finding** — neither fixed nor rejected in writing.
- **A closing round that produced a blocker or a HIGH** (§9: that round has not closed).
- **A gate condition with no named artifact on disk.**
- **A frozen revision that moved during review**, or a review whose recorded revision does not match.
- **A review round with no independent reviewer** — 0 reviewers, a reviewer that authored the change,
  or a fork of the author's session. §2 makes independence a requirement; §3.1's counts check it.
- **A fixture that passes without reaching its terminal state** — a vacuous test is a defect (§4/§14).
- **`src/sim/spawn/**` rewritten rather than appended to** without a review round on M4's code (§3 of
  the kickoff — a serialization point).
- **M6 work already started** — one phase at a time (§5).