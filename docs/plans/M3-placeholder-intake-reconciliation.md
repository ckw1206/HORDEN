# M3 placeholder — intake reconciliation (handoff vs. measured reality)

**Session:** the M3-placeholder coordination seat. **Date:** 2026-11-01.
**Authority:** `docs/plans/M3-HANDOFF-to-M3-placeholder.md`, `OWNER-STOP-M1-session.md`.

**Purpose.** §6 of `AGENTS.md`: a handoff is a report, not evidence. This file records what I
**re-measured** at intake, and the three places the handoff and the disk disagree. It is written
before any dispatch, so every later task works from measured state.

---

## 1. The handoff is mine, with one naming discrepancy

The user message that opened this session said *"you're the M6 placeholder."* The handoff document is
addressed to the **M3 placeholder** (`M3-HANDOFF-to-M3-placeholder.md` §1–§2), and its §2 state
matches the disk exactly (HEAD `c691a47` at handoff time, gate numbers reproduced below). **I am
proceeding as the M3 placeholder.** There is no M6 work in this repo (`15-roadmap.md` has M4 as the
next milestone; no `M4-*`/`M6-*` plan docs exist beyond the pre-existing brief). If "M6" was intended
as something else, that is for the owner to correct — see §5, open question 4.

---

## 2. Three disagreements, measured

### D-1 — The handoff's round-5 review path does not exist (documentation defect)

`M3-HANDOFF-to-M3-placeholder.md` §3 cites:

> `HORDEN.wt/m3-review-95/.sdd/reviews/task-95-review.md`

**Measured:** `HORDEN.wt/` does not exist at all — the whole worktree root has been deleted, while
`git worktree list` still reports **73 registered worktrees** from stale admin metadata
(`.git/worktrees/` holds 72 admin dirs; `m3-review-95` among them).

```
$ ls -d HORDEN.wt/m3-review-95
ls: HORDEN.wt/m3-review-95: No such file or directory
$ ls HORDEN.wt/            → No such file or directory
$ git worktree list | wc -l → 73
```

**Recoverability, checked rather than assumed.** The review text is not in any dangling object:

```
$ for b in $(git fsck --lost-found | awk '/dangling blob/{print $3}'); do
      git cat-file -p "$b" | grep -qi "NON_STORE_PROJECTION_SITES" && echo "HIT $b"; done
(no output)
```

**Resolution — the findings are NOT lost.** They are fully recorded in
`docs/plans/M3-review-round-5-adjudication.md` (committed at `e1431d0`), which quotes each finding
and its evidence, and disposes all five. **All round-5 adjudication proceeds from that document.**

⚠️ **Trap avoided.** `.sdd/reviews/batch1/findings/review-95.md` exists and is *named* like the
missing artifact, but it is an **unrelated M1 T3-bootstrap review** — batch numbering collides across
milestones. Reading it as round 5 would have produced a false adjudication.

### D-2 — T57 is not "in flight"; it is complete, unmerged, and its fixes partly unverified

The handoff §2 lists *"In flight at handoff: T57"*. **Measured: T57 finished.** Branch `oc/task-57`
holds two commits on top of `e1431d0`:

| Commit | Claim |
|---|---|
| `d66aa9f` | "Fix 1/2/4: close the NON_STORE_PROJECTION_SITES key set with a named union, pin its typed verdicts…, correct the docstring" |
| `2f8a776` | "Fix 5: widen the design-list parsers to see digit/underscore store and World member names" |

Its worktree (`HORDEN.wt/m3-task-57`) is gone with the rest of `HORDEN.wt/`; the commits survive
because the branch does.

**F1 — I verified it independently, in both directions** (§6: illegal input must fail *and*
sanctioned input must pass). Built a scratch worktree at `oc/task-57` and re-ran the exact experiment
that falsified T54/T55/T56 — delete the real `orb` row, substitute a bogus key:

**Direction 1 — the mutation must fail.** Control first (the mutation really landed:
`grep -n "^  orb: {"` → 0, `bogusKeyXYZ` present), then:

```
$ pnpm run typecheck
src/sim/hash/projection-sites.ts(215,3): error TS2353: Object literal may only specify known
  properties, and 'bogusKeyXYZ' does not exist in type 'Record<ProjectionSiteName, ProjectionVerdict>'.
src/sim/hash/projection-sites.ts(303,30): error TS2536: Type 'K' cannot be used to index …
src/sim/hash/projection-sites.ts(320,14): error TS2322: Type 'true' is not assignable to type 'never'.
(exit 2 — 5 errors total)
```

**Direction 2 — sanctioned input must pass.** File restored, control re-checked (`orb` row present):

```
$ pnpm run typecheck   → 0 errors
$ pnpm exec vitest run tests/unit/sim/hash/  → 8 files, 175 passed
```

**T57 Fix 1 holds.** The key set is closed as the named union `ProjectionSiteName`
(`satisfies Record<ProjectionSiteName, ProjectionVerdict>`), and `bogusKeyXYZ` is now
**unexpressible** — which is the standard the handoff set: *"every fix that held made the wrong thing
unexpressible."* Test count rose 170 → 175, so T57 added 5 real tests.

**F4 — the commit message claims it; the code does not contain it.** This is the §6 defect the
handoff warns about, found by reading the artifact instead of the summary:

```
$ git diff --stat c691a47 oc/task-57 -- src/app/dev/debug-trace.ts
(empty — T57 never touched the file)
```

`src/app/dev/debug-trace.ts` still omits every field round-5 F4 named. Measured on **both** `dev` and
`oc/task-57` — `runTimeS`, `outcome`, `regionIndex`, `modifiers`, `banished`, `orbs`,
`essenceEarned` all have **0 occurrences**:

```
$ for n in runTimeS outcome regionIndex modifiers banished orbs essenceEarned; do
      echo "$n: $(git show oc/task-57:src/app/dev/debug-trace.ts | grep -c "$n")"; done
runTimeS: 0 … essenceEarned: 0     (every one zero)
```

Its docstring (lines 9–10, 18–20) still asserts it *"walks the same domain, in the same order
`sim/hash/state-hash` folds"* and that *"a store added to the manifest appears in the trace with no
edit here"* — a **false claim in a comment**, which is the same defect shape as F1's docstring that
round 5 flagged. **F4 remains OPEN.** `d66aa9f`'s message overstates what it did; the commit is not
wrong in what it wrote, only in what it claimed.

### D-3 — `dev` has moved past the handoff's frozen revision

Handoff §2 freezes `c691a47`. `dev` is now at `c4c01d8` (three commits later — the oc-dispatch
tooling-defect record). **Round 6 must freeze and name its own revision**; it must not inherit
`c691a47` as "current".

**Working tree at intake:** clean apart from three untracked plan docs
(`CAP-SUSPENSION-reconciliation.md`, `M3-HANDOFF-to-M3-placeholder.md`, `OWNER-STOP-M1-session.md`)
and this file. No source modifications. My F1 reproduction was reverted and verified —
`git status --short` shows no `src/` entry and the `orb` row is back.

---

## 3. What this changes about the work order

The handoff §5 order stands, with two corrections:

1. **F4 is not closed by T57** and needs its own fix task (§D-2). Dispatching a round 6 that assumed
   T57 closed F4 would have produced a review against a false premise.
2. **The round-5 findings are adjudicated from `M3-review-round-5-adjudication.md`**, not from the
   missing path in §3.

The handoff's §6 prohibitions are adopted unchanged: no M4 content to green condition 2, no starting
M4, no push while condition 2 is unsigned or a round is open, and no committing the coordination
session's out-of-scope files.

---

## 4. Method (every claim above is reproducible)

```
git worktree list ; ls HORDEN.wt/ ; ls .git/worktrees/ | wc -l
git fsck --lost-found   # then cat-file each dangling blob, grep NON_STORE_PROJECTION_SITES
git log --oneline c691a47..oc/task-57 ; git diff --stat c691a47 oc/task-57
git worktree add --detach /tmp/t57-verify oc/task-57   # scratch; removed after
  # mutate orb row → pnpm run typecheck → pnpm exec vitest run tests/unit/sim/hash/
  # restore      → pnpm run typecheck → pnpm exec vitest run tests/unit/sim/hash/
git diff --stat c691a47 oc/task-57 -- src/app/dev/debug-trace.ts
for n in runTimeS outcome …; do git show oc/task-57:src/app/dev/debug-trace.ts | grep -c "$n"; done
git status --short
```

---

## 5. Open questions for the owner (carried forward + new)

1. **Concurrency cap.** Suspended in M0, inherited as **4** by a new session (`AGENTS.md` §2).
   `CAP-SUSPENSION-reconciliation.md` recommends **(b)** — lift for read-only review rounds on a
   frozen revision, hold at 4 for write/fix rounds. **I am running under that reading unless told
   otherwise**, and will say so in my report.
2. **M3 gate condition 2** — `complete-sim / unverified-in-production`. Only the owner can accept it.
3. **O-1 — `essence` undefined** (`docs/design/11-*.md:566`); one line unblocks three rules.
4. **NEW — the "M6" naming.** This session was opened as *"the M6 placeholder"* but the handoff, the
   repo state and the roadmap all say **M3**. I proceeded as M3. If M6 was meant, say so.
5. **NEW — `HORDEN.wt/` was deleted wholesale** while 73 worktrees remained registered in git. That
   destroyed the round-5 review artifact (D-1) and T57's checkout. Worth deciding whether the
   worktree root should be preserved or cleaned up properly; `git worktree prune` would clear the
   stale registrations but cannot restore the lost files.