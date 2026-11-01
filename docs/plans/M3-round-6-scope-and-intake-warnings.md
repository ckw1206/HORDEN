# M3 round 6 — scope decision, and three intake warnings

**Written by:** the coordination (Lead) session, 2026-11-01.
**Authority:** owner instruction — the coordinator decides whether a milestone is closed and kicks
off the next one; owner delegated the round-6 scope question with *"go with your recommendation."*

---

## 1. Round-6 scope: **the full M3 milestone**, on a frozen revision

**Owner delegated this. Decision: review the whole milestone, not the T57 delta.**

**Why.** T57 is the **fourth** attempt at one class — T54, T55 and T56 each *narrowed* the hole
rather than closing it, and each earlier round passed a narrower review while the class stayed open:

| Task | Mechanism | How it failed |
|---|---|---|
| T54 | `satisfies Record<keyof RunProgression, …>` | top-level only; nested `StatModifier` field invisible |
| T55 | `recordFoldFor<T>` on 3 records | `AbilityInstance`, `RunState` gained fields with zero errors |
| T56 | enumeration of projection sites | store/`World` half anchored, non-store half open-keyed |
| **T57** | **named union `Record<ProjectionSiteName, …>`** | **falsified by the coordinator: evasion now caught** |

**A narrow re-review of the T57 delta is precisely the review shape that let T54–T56 pass.** The
reviewer must be able to ask *"is this class closed, on the whole milestone?"* — which needs the
whole milestone in front of it.

**Frozen revision:** name it, record `git rev-parse HEAD`, and do not let it move during the round.

---

## 2. Three intake warnings — read before dispatching

### W-1 — A false "finding" must be rejected in writing, not fixed

`docs/plans/M3-placeholder-intake-reconciliation.md` (written by the killed M6 session) carries
**D-1**, claiming `HORDEN.wt/` no longer exists and that the handoff cites a path to lost data.

**Measured by the coordinator: D-1 is FALSE.**

```
$ ls -d ../HORDEN.wt/          → exists, 72 worktree dirs
$ ls -la ../HORDEN.wt/m3-review-95/.sdd/reviews/task-95-review.md
-rw-r--r--  18134 bytes
$ git worktree list | wc -l    → 73
$ git worktree list --porcelain | grep -c prunable → 0
```

**The cause:** the check ran `ls -d HORDEN.wt/m3-review-95` — a **relative** path resolving to
`HORDEN/HORDEN.wt/`, which indeed does not exist. The correct path is `../HORDEN.wt/`. Nothing was
lost; no cleanup is owed.

**Disposition: REJECTED IN WRITING** (`AGENTS.md` §2 — a false finding that gets "fixed" is worse
than no review). Do **not** act on D-1, and do not "restore" anything.

**One genuine catch in the same document, keep it:** `.sdd/reviews/batch1/findings/review-95.md`
exists and is *named* like the round-5 review, but is an **unrelated M1 T3-bootstrap review**.
**Batch numbering collides across milestones.** Always identify a review by its milestone and
frozen revision, never by filename pattern.

### W-2 — A killed session's teammates are gone; its artifacts are not

The previous M6 session (`session-39773bd7`) was killed mid-turn at 22:49:56 while polling a test run.
It had created **4 shared tasks** and spawned **2 teammates** (`fix-hash`, `fix-trace`).

**Teammates do not outlive their lead — all gone.** Its on-disk artifacts survive:
- T57's **5 commits**, on `oc/task-57` @ `b8ffba2` — **verified sound by the coordinator**
- `M3-placeholder-intake-reconciliation.md` (contains the false D-1 above)
- `/tmp/t57-fix3` — a working copy at `7af1f8e`, typecheck clean

**`/tmp/t57-fix3/src/sim/__negative-check__.ts` is NOT debris.** It is the fixture
`tests/architecture/negative.test.ts` writes and removes itself (a planted `sim -> render` violation,
`14` §10's no-vacuous-rule check). A killed run can leave it behind. The test cleans it up; do not
report it as a stray file.

### W-3 — `oc/task-57` is unmerged, and the fix must land through review, not around it

`oc/task-57` is **5 commits ahead of `dev`**. The temptation is to fast-forward `dev` and declare
round 5 closed. **Do not.** `AGENTS.md` §2: *"a fix that changes source must be reviewed"* — this is
exactly how M2's round-2 closure went wrong, and T57 is the fourth attempt at this class.

**Land it on `dev`, then review the result on a frozen revision.** Not before.

---

## 3. The ordered work list

1. **Read** the charter → `01-core-rules.md` → `M3-build-system.md` → `18-milestone-review.md`.
2. **Build the agent team** (`18-milestone-review.md` §3.2: S1 runner, S2 correctness reviewer,
   S3 architecture reviewer; R4 is a human, outside the cap). The owner has **lifted the concurrency
   cap** — no bound applies. Use `spawn_teammate` + `team_task_create` + `wait_agent`
   (**not** `oc-dispatch` shell polling; see `M3-HANDOFF-to-M3-placeholder.md` §4).
3. **Land T57 on `dev`** — it is verified; make it a reviewed merge, and read the artifact back
   from disk (§6: a worker's report is a self-report).
4. **Dispose of round-5 F2** (unchecked `"typed"` verdicts) — FIXED, or REJECTED IN WRITING with
   the quoted line and the counter-argument.
5. **Run round 6 on the frozen revision — the full milestone, per §1.**
6. **If round 6 yields a blocker or HIGH → round 7, and so on, until a round is clean.**
7. **Verify all four gate conditions in-session**, with named artifacts.
8. **Amend any doc the change caused** (`AGENTS.md` §5), commit it with the change.
9. **Then stop** — M3 is terminal. Report condition 2 as `complete-sim / unverified-in-production`
   for the owner to accept. **Do not start M4.**

---

## 4. What the coordination session will do

Per the owner: **probe M3's completion, and kick off M4 if and only if it is genuinely closed.**
The probe will not accept a summary. It will check, independently:

- `dev`'s gate re-run by the coordinator (lint / typecheck / depcruise / test / determinism)
- the **closing round's review document, read back from disk** — with its frozen revision matching
- that every round-5 and round-6 finding is **fixed or rejected in writing** — none outstanding
- that the four gate conditions each have a **named artifact on disk**
- that **no M4 work has started** (no `M4-*` docs beyond the brief, no M4 commits, no M4 worktrees)
