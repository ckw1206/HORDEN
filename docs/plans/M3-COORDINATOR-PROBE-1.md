# M3 — coordinator probe #1, 2026-11-01

**By:** the milestone-gate coordinator session (`session-7c37887b`), per `COORDINATOR-MANDATE.md`.
**Revision probed:** `dev` @ `30c1711`. **Verdict: M3 is NOT yet closeable — round 6 is running.**

Everything below was measured by the coordinator in this session. No claim is relayed.

---

## 1. Progress since the last probe

| | Before | **Now** |
|---|---|---|
| `dev` | `c4c01d8` | **`30c1711`** |
| `oc/task-57` | 5 commits unmerged | **merged, 0 ahead** |
| Tests | 966 / 115 files | **975 / 116 files** |
| Round 6 | not run | **running** (`m3-review-96`) |

**T57 landed on `dev`** as `30c1711` — *"close the projection-site key set as a named union (deleting a
row is now a compile error), fix the false docstring, and bring the debug-trace mirror into the
enumeration."* That closes the M3 seat's task-1.

---

## 2. Gate re-run by the coordinator — **GREEN**

```
lint         PASS
typecheck    PASS
depcruise    PASS
test         Test Files 116 passed (116) · Tests 975 passed (975)
determinism  Test Files   8 passed   (8) · Tests  40 passed  (40)
```

---

## 3. The round-5 HIGH — **independently falsified as CLOSED on the merged revision**

Round 5's finding was that deleting a real row from `NON_STORE_PROJECTION_SITES` was **silent**
(`typecheck` 0 errors, 170 tests green). The coordinator replayed **both** evasions against `dev`
@ `30c1711`:

**(a) Rename the real `orb` row to a bogus key:**

```
error TS2353: Object literal may only specify known properties, and 'PROBE_DELETED_orb'
             does not exist in type 'Record<ProjectionSiteName, ProjectionVerdict>'
```

**(b) Delete the `orb` row entirely — round 5's exact reproduction:**

```
error TS1360: Type '{ … }' does not satisfy the expected type
             'Record<ProjectionSiteName, ProjectionVerdict>'
```

**Both caught.** The open `Record<string, …>` is now a **closed union**, so the class is closed
structurally rather than narrowed — the distinction `M3-tasks.md` names as separating a fix that
holds from one that does not. Both mutations fully reverted; `git diff` empty.

**This is the fourth attempt at this class (T54 → T55 → T56 → T57). T57 is the first that holds.**

---

## 4. Why M3 is still NOT closed

Per `AGENTS.md` §9: *"A review round ends when a round produces no blocker and no high finding."*

| Blocker | State |
|---|---|
| **Round 6 has not returned** | **running** — `HORDEN.wt/m3-review-96`, no review doc on disk yet. T57 changed source, so a round must review it (§9 does not exempt a fix). |
| **Round-5 F2** | **OPEN** — unchecked `"typed"` verdicts. Needs FIXED or REJECTED IN WRITING. |
| Gate condition 2 | `complete-sim / unverified-in-production` — **owner-acceptable, never blocks closure** (per the mandate). |

**The coordinator will not close M3 on a green gate alone.** A green gate plus an open review round
is exactly the state M2's round-2 closure went wrong in.

---

## 5. Next probe, when round 6 returns

1. Read the round-6 review document **back from disk**; confirm its frozen revision matches `dev`.
2. If it reports a **blocker or HIGH → round 7**, and the coordinator waits again.
3. If it is **clean** → verify F2's disposition, then confirm the four gate conditions each have a
   named artifact on disk, then confirm **no M4 work has started**.
4. Only then: declare M3 closed and dispatch the M4 handoff to `session-f67fc108`.

---

## 6. Note on sequencing

The M1 session is **still active** and currently polling the round-6 reviewer. It has not yet marked
its goal complete, despite `OWNER-STOP-M1-session.md`. The coordinator is **not** blocking on that:
the M1 session is doing useful verification work (it independently re-ran T57's falsification test),
and M3's own seat will take over once decided. Flagged so the record is accurate — the handover is
**in progress, not complete.**
