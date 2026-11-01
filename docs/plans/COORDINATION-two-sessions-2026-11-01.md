# Coordination of the two HORDEN sessions — 2026-11-01

**Written by:** the coordination (Lead) session, at the owner's request.
**Question asked:** *coordinate `M1 implementation` and `Whole Plan and M0 implementation`; what's the progress now; are they two still working on anything?*

Everything below is measured in this session, from the repo and the session transcripts read
back from disk. Nothing is relayed from a session's own summary without a check.

---

## 1. The two sessions are not peers — one handed off to the other

| | `Whole Plan and M0 implementation` | `M1 implementation` |
|---|---|---|
| Session id | `session-92fdc0b9-…0710` | `session-06416a34-…72d6` |
| Status **measured just now** | **STOPPED** — `turn/end` at `22:29:04`, no process | **LIVE** — persistent goal, round **24/256** |
| Scope it actually owns | **M0 only** (boundary + contract freeze) | M1 → **M2 → M3** (roadmap order) |
| Last write | 22:29:04 | 22:37:57 |

**The handoff already happened, and it was real.** The M0 session wrote
`docs/plans/M0-handoff.md` to the M1 session's contract format, and — the meaningful part —
**ran the M1 session's own watcher** (`tools/watch-m0-handoff.sh`) to confirm the signal
fires, rather than assuming its markers satisfied the contract. Signal sha `239cb02c…`.

So the relationship is **predecessor → successor, already closed**, not two parallel workstreams.

---

## 2. Where the work actually stands: M3, not M1

Both session *names* are stale. The M1 session's own goal text shows why — it was told to
deliver M1 **"then continue through M2, M3, and subsequent milestones in roadmap order."**

| Milestone | State | Evidence |
|---|---|---|
| **M0** | handed off, live | `docs/plans/M0-handoff.md`, signal verified |
| **M1** | complete | `M1-gate-checklist.md`, 8 review rounds closed |
| **M2** | complete | `M2-handoff.md`, 3 rounds closed |
| **M3** | implementation done; **gate NOT SIGNED**; review round 5 open | `M3-handoff.md`, `M3-review-round-4-adjudication.md` |
| M4 | not started | — |

`dev` @ **`c691a47`**, working tree **clean**, 75 worktrees.

---

## 3. Are they still working on anything? — the direct answer

**The M0 session: no.** It ended its turn at 22:29:04 with an explicit stop and no process
alive. It closed its own scope correctly, including one honest self-correction: it stated it
could **not** hand M1–M3 over (they were never in its custody) and that it had **not**
independently re-verified M3's `complete-sim` claim. Both statements are accurate.

**The M1 session: yes — one live thread.** At 22:34:07 it dispatched **T56's round-5
reviewer** (`oc-dispatch` → `HORDEN.wt/m3-review-95`, frozen at `c691a47`) and armed a
`sleep 570` poll. That reviewer **has since completed**: `task-95-review.md`, 18 KB,
written 22:37:57, worktree at `c691a47`, `git status` clean (it did not touch `src/`, so
reviewer independence holds).

**The M1 session is currently asleep between polls** — its last event is an
`agent/inbox/spliced`, and no worker process is running. It will wake on its next goal
round, read the round-5 findings, and adjudicate them. **It is genuinely mid-work, not
finished** — but at this instant nothing is executing.

---

## 4. What the round-5 reviewer found — and why it matters for the M1 session

This is the one thing the owner most needs to know, because it means **M3 is not closable
yet**. `AGENTS.md` §9: *"A review round ends when a round produces no blocker and no high
finding."* Round 5 produced a **HIGH**:

| # | Severity | Finding |
|---|---|---|
| 1 | **HIGH** | `NON_STORE_PROJECTION_SITES` (`src/sim/hash/projection-sites.ts:174-232`) is an **unanchored** map — `satisfies Record<string, …>`, open string keys. Its docstring **claims** the coverage test asserts the set is exactly what the fold consumes; it does not. **Deleting the real `orb` row and substituting a bogus key leaves `typecheck` exit 0 and 170/170 hash tests passing.** |
| 2 | MEDIUM | A `"typed"` vs `"exception"` verdict label can be silently false — the label is unenforced, though mutating the underlying record *does* fail the build (5/5). |
| 3 | LOW | The design-parser regexes are `[A-Za-z]+` only — a design member named `cam2d`/`hp_bar` is invisible to the anchor. |
| 4 | MEDIUM | A second field-wise world projection exists outside the enumeration and is **already stale**. |
| 5 | MEDIUM | The mechanism closes *instances reachable from four placement maps*; it does not close the *class*. |

**The uncomfortable symmetry, stated plainly:** T56 was itself dispatched to fix a round-4
reviewer's falsification of this same exhaustiveness guarantee — and the round-5 reviewer
reproduced the failure one level up, on the enumeration's **own** completeness. The docstring
asserting a guarantee that does not exist is the worse half: it is a claim, not just a gap.

Round 5 also **confirmed** the two things that were already honest:
- The gate measurement is **not vacuous** — the reviewer ran a positive control (a manually
  spawned orb banks `xpTotal: 12`), so a production XP path *would* have been seen. A
  3000-tick natural run stays `slots=null`, level 1, XP 0.
- Verdicts are sound where typed (5/5 mutations fail the build).

---

## 5. Two items only the owner can close

1. **M3's gate condition 2 is `complete-sim / unverified-in-production`** — measured, with a
   control. `startRunLoadout` and `spawnXpOrbs` both have **no production caller**; the
   `R-15.8` creature records and the enemy-death reward step are **M4's scope**
   (`15-roadmap.md:845`). The M3 session correctly refuses to sign it and refuses to build
   M4's content to make the gate green. **Owner call.**
2. **O-1 — `essence` is undefined.** `docs/design/11-*.md:566` says a dedicated `essence`
   effect member must be **added to §5.4's union**, marks it `[NEW — see Deferred]`, and
   never defines it. One line unblocks three rules. Still open as of now.

---

## 6. Gate verified in this session, not relayed

Run by me against `dev` @ `c691a47`, so this is first-hand evidence (§6):

```
lint         PASS (exit 0)
typecheck    PASS (exit 0)
depcruise    PASS (exit 0)
test         Test Files 115 passed (115) · Tests 966 passed (966)
determinism  Test Files   8 passed   (8) · Tests  40 passed  (40)
```

Consistent with the M0 session's independent run (966 / 40) — two sessions, same numbers.

---

## 7. Recommendation

- **M0 session need not be woken.** Its scope is closed and handed over; re-opening it would
  violate §5's "one phase at a time" and give the repository a second writer for no gain.
- **The M1 session is correctly placed to continue.** It already holds the round-5 findings
  and the adjudication duty. It needs **no coordination message** — it is not blocked, not
  idle-by-failure, and not asking for anything.
- **What it should do next:** adjudicate round 5 against the code (§2 — verify each finding's
  *line* and its *claimed consequence*, reject in writing if wrong), dispatch a fix round for
  Finding 1 (close the union, or add a two-directional key-equality test, **and correct the
  docstring**), then run a **round 6** because a fix that changes source must be reviewed.
- **Do not push M3** until round 6 closes with no blocker and no high finding (§7.1 items 1–4).
- **Escalate the two owner items above**; both are one decision each.