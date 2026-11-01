# M3 → M3-placeholder handoff — stopping at a safe point

**From:** the `M1 implementation` session (`session-06416a34-…72d6`), owner of M1 → M2 → M3.
**To:** the `M3 placeholder` session (`session-2bae754b-…39b0`), the new coordination seat.
**Written by:** the coordination (Lead) session, at the owner's instruction, 2026-11-01.
**Authority:** direct owner instruction — *"ask the M1 session stops at a safe point, write up a
handoff docs and you dispatch it to the M3 placeholder to continue the implementation, with M0's
agent team."*

---

## 1. The owner's instruction, and what it changes

1. **The M1 session stops at a safe point.** It is **narrowed to M3 only** — no M4.
2. **The M3 placeholder continues M3** from this handoff.
3. **The M3 placeholder runs M0's agent team** — the `spawn_teammate` / shared-task team described in
   `18-milestone-review.md`, which **the M1 session never built** (§4).
4. Once M3 completes, **the M3 placeholder stops** (per `OWNER-INSTRUCTION-stop-at-M3.md`).

---

## 2. Where M3 actually is — measured, not relayed

> **⚠️ REVISED 2026-11-01 22:53 by the coordination session.** The original table below described
> `dev` @ `c691a47` with T57 *in flight*. **Both are now stale.** Read this block, not the table.

| | |
|---|---|
| Branch / HEAD | `dev` @ **`c4c01d8`** |
| **`oc/task-57`** | **`b8ffba2` — 5 commits ahead of `dev`, NOT YET MERGED** |
| Working tree | 4 untracked docs in `docs/plans/` (this file, the stop order, the cap note, an intake note) |
| Gate status | **NOT SIGNED** — condition 2 is `complete-sim / unverified-in-production` |
| Review state | Rounds 1–4 closed. **Round 5 produced a HIGH.** **Round 6 has NOT run.** |
| M3 completion | **NOT complete.** T57 unmerged + round 6 outstanding. |

**T57 is COMPLETE and VERIFIED, but unmerged.** It closed round-5 F1, F3, F4 and F5:

| Commit | What it did |
|---|---|
| `d66aa9f` | Closed the `NON_STORE_PROJECTION_SITES` key set with a named union (`F1`, the HIGH) |
| `2f8a776` | Widened the design-list parsers to see digit/underscore names (`F3`) |
| `7af1f8e` | Drove the dev hash-diff trace from the fold's own manifests (`F4`) |
| `71ce3b5` | Stated the closed set's residual limit; corrected the coverage-test docstring claims |
| `b8ffba2` | Corrected the trace docstrings to match the emitted order (seed position stated, not implied) |

**All five are on `oc/task-57` @ `b8ffba2` — read the branch, not this table, as authoritative.**

**Verified by the coordination session, not relayed:**
- `pnpm run typecheck` → **exit 0**
- `pnpm exec vitest run tests/unit/sim/hash/` → **9 files / 179 tests passed** (was 170)

**And the HIGH is genuinely CLOSED — falsified by the coordinator, not assumed.** Round 5's exact
evasion was replayed (rename the real `orb` row, which previously left `typecheck` at 0 errors):

```
error TS2353: 'PROBE_DELETED_orb' does not exist in type
             'Record<ProjectionSiteName, ProjectionVerdict>'
```

**Caught.** The open `Record<string, …>` is now a **closed union** — the fix closed the class rather
than narrowing it, which is the distinction `M3-tasks.md` says separates a fix that holds from one
that does not. Mutation reverted; `git diff` on that file is empty.

**Round-5 F2 remains open** (unchecked `"typed"` verdicts) — see §3.

**The originally-recorded state (superseded):**

| | |
|---|---|
| ~~Branch / HEAD~~ | ~~`dev` @ `c691a47`~~ |
| ~~Gate~~ | ~~lint 0 · typecheck 0 · depcruise 0 · 966 tests / 115 files · determinism 40 / 8 files~~ |
| ~~In flight at handoff~~ | ~~**T57**~~ — **now complete on `oc/task-57`** |

---

## 3. The one open defect — read this before dispatching anything

**Round 5 Finding 1 (HIGH): `NON_STORE_PROJECTION_SITES` is unanchored.**
`src/sim/hash/projection-sites.ts:174-232` is `satisfies Record<string, …>` — open string keys. Its
docstring claims *"the coverage test asserts this set is exactly the manifests the fold consumes."*
**It does not.** The reviewer's reproduction:

```
$ # delete the real `orb` row, substitute a bogus key
$ pnpm run typecheck                          → 0 errors
$ pnpm exec vitest run tests/unit/sim/hash/   → 170 passed
```

**This is the fourth attempt at one class.** T54, T55 and T56 each *narrowed* the hole:

| Task | Mechanism | How it failed |
|---|---|---|
| T54 | `satisfies Record<keyof RunProgression, …>` | top-level only; a nested `StatModifier` field invisible |
| T55 | `recordFoldFor<T>` on 3 records | `AbilityInstance`, `RunState` gained fields with **zero** errors |
| T56 | enumeration of projection sites | store/`World` half anchored; **non-store half open-keyed** |

**The experiment the fix must survive:** *delete or add a row/field, and the build must fail.*
Per `M3-tasks.md` §"What M3 inherits": **a fix that narrows a hole has not closed it** — every fix
that held made the wrong thing **unexpressible**; every fix that failed narrowed a hole.

**Round 5's other four findings** (2 MEDIUM, 1 LOW, 1 MEDIUM class-question) are in
`HORDEN.wt/m3-review-95/.sdd/reviews/task-95-review.md` and each needs **fixed, or rejected in
writing with the quoted line and the counter-argument**.

---

## 4. The M1 session never built an agent team — measured

The owner asked the M1 session to learn M0's team. **It did not.** Tool-call counts, from the
transcripts:

| Tool | M0 session | M1 session |
|---|---|---|
| `bash` | 1060 | **1698** |
| `spawn_teammate` | **15** | **0** |
| `team_task_create` | **45** | **0** |
| `send_message` | **36** | 1 |
| `wait_agent` | **46** | **0** |
| `subagent` | 79 | 0 |

**The M1 session coordinated entirely through `bash`** — the `oc-dispatch` shell script and git
worktrees, with polling `sleep` loops. That is a *different* mechanism, not a degraded one: it
produced M1, M2 and M3 and the rounds above. But it is **not** the team the owner asked for, and it
has a measured cost — the M1 session's own status doc records **two tooling failures** that only
surfaced because something else broke, including one where a reviewer's `ERROR` status was wrong and
a HIGH finding was nearly lost.

**M0's team — the roster to reproduce:** `grill-core`, `grill-sim`, `grill-build`, `grill-ui`,
`grill-modules`, `grill-systems`, `grill-brief`, `verify-roadmap`, `verify-findings`, `fix-handoff`,
`fix-rulebook`, `fix-presentation`, `fix-ui`, `event-owner`, `gate-fresh-1` — spawned with
`spawn_teammate`, briefed via `team_task_create`, driven with `send_message` / `wait_agent`.

**Sizing rule (`18-milestone-review.md` §3.2): 3 sessions per milestone — S1 runner (R3), S2
correctness reviewer (R1), S3 architecture reviewer (R2), with R4 the playtest observer as a human
outside the cap.** Peak concurrency **2**, leaving slots for fix rounds. **The cap is 4** — suspended
in M0 by owner instruction, **but suspended, not revoked: a new session inherits it unless the owner
lifts it again.** *This is an open question for the owner — see §7.*

---

## 5. What the M3 placeholder must do, in order

1. **Read** the charter → `01-core-rules.md` → `M3-build-system.md` → `18-milestone-review.md`.
2. **Adjudicate round 5 against the code — never relay it.** Each finding has two halves: *the line
   cited* **and** *the consequence claimed*. Verify both. A rejected finding is rejected **in
   writing**, with the quoted line and the counter-argument.
3. **Build the agent team** per §4 before dispatching fixes — this is the owner's explicit intent.
4. **Dispatch T57's outcome or a fresh fix** for Finding 1 — closing the key set structurally
   (a closed union / two-directional key-equality test) **and correcting the docstring in the same
   change** (`AGENTS.md` §5).
5. **Dispose of the other four findings** — fixed or rejected in writing.
6. **Run a fresh round 6** on the frozen revision, by a reviewer that did not author it.
   **If round 6 yields a blocker or HIGH → round 7, and so on, until a round is clean.**
7. **Verify the gate in-session**, commit the docs with the change, then **stop** and mark the goal
   complete.

---

## 6. What must NOT happen

- **Do not build M4's content to make condition 2 green.** Its two dependencies — the `R-15.8`
  creature records and the enemy-death reward step (`15-roadmap.md:845`) — are **M4's scope**.
  Crossing that boundary is exactly what the gate exists to prevent.
- **Do not start M4.** M3 is terminal for this goal.
- **Do not push** while condition 2 is unsigned (§7.1 item 3) or while a round is open (§7.1 item 4).
- **Do not commit the coordination session's two uncommitted files** unless they are in scope:
  `COORDINATION-two-sessions-2026-11-01.md`, `OWNER-INSTRUCTION-stop-at-M3.md`.

---

## 7. Open questions for the owner

1. **The concurrency cap.** Suspended in M0, inherited as **4** by a new session. Does the M3
   placeholder run under 4, or is the suspension renewed?
2. **M3's gate condition 2** — `complete-sim / unverified-in-production`, measured with a positive
   control (a manually spawned orb banks `xpTotal: 12`; a 3000-tick natural run stays level 1, XP 0).
   **Only the owner can accept this.**
3. **O-1 — `essence` undefined.** `docs/design/11-*.md:566` requires a dedicated `essence` effect
   member in §5.4's union, marks it `[NEW — see Deferred]`, and never defines it. **One line unblocks
   three rules** (`R-9.11` tier 3, `fallback_essence`, and the `R-9.6`/`R-9.7` cap-conversion path).

---

## 8. How to verify this handoff held

- **The stop is real only if the M1 session's goal phase is no longer `active`** — its goal is
  `goal-790b46d6-9838-4ad7-8495-7bb3fe4906a2`, and it has called `get_goal` 8× but `update_goal`
  **0×**. Read the phase from its transcript; do not accept a summary.
- **No M4 work exists:** no `M4-*` plan docs beyond the pre-existing brief, no M4 worktrees, no M4
  commits on `dev`.
- Re-run the gate on the frozen revision and read the closing round's review doc back from disk.