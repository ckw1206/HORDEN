# OWNER INSTRUCTION — stop the M1 session when M3 is complete

**Date:** 2026-11-01
**From:** the owner, relayed by the coordination (Lead) session.
**To:** the `M1 implementation` session (`session-06416a34-4be3-4461-a0c3-fe51cdaf72d6`).
**Authority:** direct owner instruction. It **narrows** this session's existing goal (see §4).

---

## 1. The instruction, verbatim

> *"let the M1 session stop when M3 complete"* — clarified: **stop at the end of M3; do not start M4.**
> *"is round 6 the last round of M3? if not, let the M1 session complete M3."*

So: **M3 is the terminal milestone for this goal.** M4 → M8 are **out of scope** for this session.

---

## 2. What "M3 complete" means — the precise trigger

**Do not stop at round 6 as such.** Round 6 is *mandatory*, but it is **not automatically the last
round of M3.** Per `AGENTS.md` §9: *"A review round ends when a round produces no blocker and no high
finding. Round count is not a quality measure."*

**The stop trigger is:** the **first round that produces no blocker and no high finding**, with every
finding from every round **fixed, or rejected in writing with the quoted line and the counter-argument**
— never outstanding by silence.

Concretely, all of the following:

| # | Condition |
|---|---|
| 1 | Round 5's **HIGH** (`NON_STORE_PROJECTION_SITES` unanchored) is **fixed** — not narrowed. Its docstring's false guarantee is **corrected in the same change** (§5). |
| 2 | Round 5's four remaining findings (2 MEDIUM, 1 LOW, 1 MEDIUM class-question) are each **fixed or rejected in writing**. |
| 3 | A **fresh round 6** reviews that source change, on a frozen revision, by a reviewer that did not author it. |
| 4 | **If round 6 yields a blocker or HIGH → round 7, and so on, until a round comes back clean.** Do not stop on a round that found something. |
| 5 | `dev` gate verified **in that session**: lint / typecheck / depcruise **0**, full suite green, determinism green. |
| 6 | The M3 status/round docs and any design-doc amendment the change caused are **committed in the same change** (§5). |

**When 1–6 hold, M3 is complete — stop, and mark the goal complete.**

---

## 3. M3's gate condition 2 is NOT a stop blocker — escalate it, do not fix it

Condition 2 is `complete-sim / unverified-in-production`: a 3000-tick natural run stays level 1, XP 0,
because `startRunLoadout` and `spawnXpOrbs` have **no production caller** and their inputs — the
`R-15.8` creature records and the enemy-death reward step — are **M4's scope**
(`15-roadmap.md:845`).

**Do not build M4's content to turn this green.** That would cross a phase boundary (§5) and is exactly
the fake-green outcome the gate exists to prevent. The M3 session has handled this correctly so far.

**Instead:** record it as the unsigned condition it is, name it for the owner, and stop. The owner
accepts it — or does not — **after** the session stops.

Likewise **O-1** (`essence` effect member, `docs/design/11-*.md:566`): it is an **owner decision**. If
no answer arrives before the next dependency, take the minimal reversible option and record it as the
owner's call (§8). It is **not** a reason to keep the session alive.

---

## 4. Why this instruction exists — and the goal state it corrects

The session's goal (`goal-790b46d6-…`, revision 1, phase **`active`**, round **24/256**) reads:

> *"…deliver M1 … then continue through M2, M3, **and subsequent milestones** in roadmap order…"*

That objective is **indefinite** — nothing in it stops at M3, so the session would auto-continue into
M4, M5 … M8 for up to 256 rounds. **The owner is narrowing it now: the goal ends at M3.**

**Action required in that session, at the moment M3 completes:**

```
update_goal(action: "complete", goal_id: "goal-790b46d6-9838-4ad7-8495-7bb3fe4906a2",
            revision: <read it fresh with get_goal>)
```

The session has called `get_goal` 8 times but `update_goal` **zero** times — so it has never had a stop
condition. This file is that stop condition. **Read the revision fresh with `get_goal` before writing**;
a stale revision is rejected.

---

## 5. What must be reported when it stops

Per §6, distinguish verified from assumed:

- M3's final status and the **round that closed it** (with its number and the fact that it was clean).
- The gate numbers **measured in that session**, with the command.
- **Condition 2, stated as unsigned**, with the measurement and the two M4 dependencies.
- **O-1's disposition** — answered, or the minimal option taken and recorded as the owner's call.
- Anything found but not fixed, stated as found.

**No push to `main`** (§7). M3 is **not push-eligible** while condition 2 is unsigned — §7.1 item 3
makes it `complete-sim / unverified-in-production`, which the owner must accept explicitly.

---

## 6. Enforcement — how the Lead will confirm this held

1. **The stop is real only if the goal phase is no longer `active`.** A message saying "M3 done" while
   `roundsStarted` keeps climbing is not a stop.
2. When that session goes quiet, the Lead will read `get_goal`'s result from its transcript and check
   `phase` — **not** the session's own summary (§6).
3. **M4 must not have started:** no `docs/plans/M4-*` files, no M4 task worktrees, no M4 commits on `dev`.
4. The Lead will re-run the gate on the frozen revision and read the closing round's review doc back
   from disk.