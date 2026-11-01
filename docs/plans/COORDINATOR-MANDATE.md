# The milestone-gate coordinator — mandate and standing state

**Session:** the coordination (Lead) session, `session-7c37887b-177f-4b58-88f5-ef50e6bb4c77`.
**Goal id:** `goal-fb282f5a-a798-4510-8a06-94aa73a8447e` (phase `active`, max 60 rounds).
**Date set:** 2026-11-01. **Authority:** direct owner instruction.

> **Why this file exists.** Cross-session coordination in this project is **by artifact, not by
> message** — a session cannot `send_message` a peer root session (the M0 session proved this and
> recorded it). This session's goal is invisible to every other session. So the mandate is written
> here, where the milestone seats can read it.

---

## 1. The mandate

**Probe milestone completion. Decide whether it closed. Kick off the next one.**

For each milestone **M3 → M8** in roadmap order:

1. **PROBE completion — independently.** Never accept a session's summary (`AGENTS.md` §6: a
   worker's report is a self-report, not evidence). Check, in this session:
   - re-run the gate on `dev`: `lint` / `typecheck` / `depcruise` / `test` / `test:determinism`
   - read the **closing round's review document back from disk**, and confirm its frozen revision
     matches the revision reviewed
   - confirm every finding is **fixed, or rejected in writing** with the quoted line and the
     counter-argument — **none outstanding by silence** (§9)
   - confirm each gate condition has a **named artifact on disk**, produced by the command in the
     milestone table
   - confirm **no next-milestone work has started**
2. **DECIDE.** The owner has delegated milestone-closure authority to this session.
3. **KICK OFF the next milestone** — dispatch a handoff to its pre-created placeholder seat, and
   **ensure that seat builds M0's agent team**.

---

## 2. Standing constraints — owner decisions already taken

| Constraint | Owner's ruling |
|---|---|
| **Concurrency cap** | **LIFTED — no bound.** *"there's no concurrency cap any more."* The 4-worker cap and `15` §8's queued-rest rule do not apply. See `CAP-SUSPENSION-reconciliation.md` for the `15` §8 amendment still owed. |
| **M3 gate condition 2** | `complete-sim / unverified-in-production` — **only the owner may accept it. It can never block closure.** Its two dependencies (the `R-15.8` creature records, the enemy-death reward step, `15-roadmap.md:845`) are **M4's scope**. |
| **Later content** | **Never build a later milestone's content to make an earlier gate green** (§5, one phase at a time). |
| **False findings** | **Adjudicate, never relay.** A false finding is **rejected in writing** with the quoted line and the counter-argument — never "fixed" (§2). |
| **The agent team** | Required. `spawn_teammate` + `team_task_create` + `wait_agent`, per `docs/design/18-milestone-review.md` §3.2. **Not** `oc-dispatch` shell polling. |
| **Round 6 scope (M3)** | **The full milestone**, on a frozen revision — not the T57 delta (see `M3-round-6-scope-and-intake-warnings.md` §1). |

---

## 3. The milestone seats

| Milestone | Seat | Session id |
|---|---|---|
| M3 | **M3 placeholder** | `session-2bae754b-5132-4ea4-be92-44d7f99239b0` |
| M4 | **M4 placeholder** | `session-f67fc108-64b4-4bfc-b56d-9ccfa1897833` |
| M5 | M5 placeholder | `session-3560ef1c-9828-4284-a865-ed4a459d8b0d` |
| M6 | M6 placeholder | `session-478420e4-a62e-463f-85da-f49d5b0464ab` |
| M7 | M7 placeholder | `session-049f808d-ff59-43ab-ad8f-22ef0a5c77ce` |
| M8 | M8 placeholder | `session-47971e21-b9d3-4f2f-90a9-f55aa295f02b` |
| M9 | M9 placeholder | `session-5c2661e9-43bc-44e7-80a9-8aebd933fc44` |

**Retired seats — do not dispatch to these:**
- `session-39773bd7` (old "M6 placeholder") — **killed by the owner** at 22:49:56 mid-turn. It had
  taken M3 and built a partial team; its artifacts survive but its teammates are gone.
- `session-06416a34` (`M1 implementation`) — delivered M1 → M2 → M3 work; **stopped by owner
  instruction**, M3 handed over.
- `session-92fdc0b9` (`Whole Plan and M0`) — M0 complete and handed off; **stopped**.

---

## 4. Current position — 2026-11-01 22:54

**M3 is NOT closed.** Measured by this session:

| | |
|---|---|
| `dev` | `c4c01d8` |
| `oc/task-57` | `b8ffba2` — **5 commits, UNMERGED** |
| T57 status | complete; typecheck **0**; hash tests **179 passed** (was 170) |
| Round-5 HIGH | **CLOSED — falsified by this session** (the `orb`-row evasion now fails `typecheck` with `Record<ProjectionSiteName, …>`) |
| Round-5 F2 | **OPEN** (unchecked `"typed"` verdicts) |
| Round 6 | **NOT RUN** |
| Gate condition 2 | `complete-sim / unverified-in-production` — owner-acceptable, non-blocking |

**Blocking closure: T57 unmerged, F2 undisposed, round 6 not run.**

---

## 5. What this session will NOT do

- It does not implement, and does not hold the keyboard (§2 — *"the main session is a coordinator,
  not a keyboard"*).
- It does not decide a milestone closed on a summary, a green branch, or a "mostly done" report.
- It does not start a milestone whose predecessor is genuinely open.
- It does not accept M3's condition 2 on the owner's behalf.
