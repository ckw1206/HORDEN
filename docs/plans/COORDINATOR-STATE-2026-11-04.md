# Coordinator State Book — as of 2026-11-04 09:41 (America/Denver)

**Purpose.** Written for a **new coordinator session**, so it can act without inheriting this
session's reasoning. It records **state and what is verified**, with the command that verified each
thing, and separates three columns: **VERIFIED by me**, **REPORTED and believed**, **ASSUMED /
unknown**. Read §7 before you dispatch anything; the rules there bind more than any milestone fact.

**Repository:** `/Users/kylewang/projects/HORDEN`, branch `dev`, **HEAD `8c33a26`**
(`M7.5 handoff — resolve the revision-vs-HEAD trap the closure commit created`).
**`dev` is 70 commits ahead of `origin/dev`. Nothing has been pushed.** Measured:
`git rev-list --count origin/dev..dev` → `70`.

**The whole M7.5 Job 1 continuation is UNCOMMITTED in the working tree** — roughly 17 modified and
16 untracked paths. `git status --porcelain` is the live enumeration; run it, don't trust this
number. **Nothing is committed and nothing should be** until §4's first decision is settled.

---

## 1. Mandate (verbatim, from the owner — a new session is not given this automatically)

> *"you're the coordinate session, you only probe the milestone completion, and kick off the next
> milestone. ensure the new milestone has the agent team like M0 does. i've pre-created M3-M4
> placeholder sessions, pls check it. you have the full right to decide a milestone closed and start
> the next one."*

And three behavioural corrections the owner issued as feedback, all still in force:

> *"you shouldn't be verifing codes"* — probe completion, do not re-implement or re-verify code.
> *"just probe the session per 10 mins, don't waste your token and context."*
> *"shouldn't you use the M4 session? … Never lead a recommendation where options differ in whether
> they preserve the owner's structure."*

**Plus one standing instruction, always:** lead every answer with **the recommended option**, not a
menu.

**Goal state:** `get_goal` returns **`null`** — the earlier goal (`goal-fb282f5a…`, phase paused,
maxGoalRounds 60) is **disarmed**. Do not resume it silently; ask the owner whether the new session
gets a goal.

---

## 2. Milestone ledger — where the ladder actually stands

| Milestone | State | Evidence / note |
|---|---|---|
| **M4** | CLOSED | `a5f7f1f` |
| **M5** | CLOSED as `BLOCKED-AND-DOCUMENTED` | `6fcfcd2` |
| **M6** | CLOSED `PARTIAL` | `9faa981` |
| **M7** | `PARTIAL` | `ed930c7` is **unreviewed**. No browser surface exists: `src/ui/` is `debug/` + `index.ts` |
| **M7.5** | `PARTIAL` at `8c33a26` + uncommitted tree | enabler inserted between M7 and M8 |
| **M8** | **MUST NOT START** | No run reaches a terminal `RunResult` from *gameplay input*; see §3 item 4 |

**M7 = first playable. M7.5 = an inserted enabler.** M8 must never read `08`, and must not begin
until a run genuinely terminates from input.

---

## 3. What is VERIFIED in this session (each one re-runnable)

**These are mine-by-measurement, not inherited. Trust them only as far as the command reproduces them.**

1. **The death-path fix works.** `pnpm exec vitest run tests/headless/classic-death-driving.test.ts
   tests/unit/session/run-termination.test.ts` → **17 passed / 17**, 952 ms: *"reaches RUN_RESULTS
   with an outcome, not before death + 72."* `R-1.11(b)` is now reachable.
2. **`R-1.11(b)`'s failure was a lifetime race, not a missing wire.** `playerDeathTick`
   (`src/sim/session/run-termination.ts:182-185`) guarded on the `Player` **row** before consulting
   the `DeathLatch`; the row despawns at **+24 ticks** (`R-7.6`, `DEATH_DURATION_S = 0.4`) while the
   predicate fires at **+72** (`R-7.8`, `PLAYER_DEATH_LOCKOUT_S = 1.2`) — **48 ticks too early, every
   death, every seed.** The original report said *"not wired to `RunEnded`"*; that was **false**, and
   M7.5 has since retracted it in its own evidence file (§3b there).
3. **F-7(b) is closed.** `src/sim/systems/damage-system.ts:205-211` gates the boss FSM write on the
   same `record !== undefined` condition as the row write. Confirmed by reading the file.
4. **The conforming pass landed.** `grep -rn "non-summon, non-boss" docs/design/ src/` returns only
   `01-core-rules.md:601` (the historical *Why*) and `spawn-drain.ts:67` (retiring prose) — both
   intentional. `R-11.14`'s amendment at `:600` is correct, ID unchanged, values `250/320/900` intact.
5. **`campaign-driving.test.ts` test 1 FAILS.**
   `pnpm exec vitest run tests/headless/campaign-driving.test.ts` → **1 failed | 2 passed | 1 expected
   fail**: *"only region 1 was reached — the tape never stood in a portal radius."*
   **This is the current blocker and it is unattributed** — see §4 item 2.
6. **A fix mutation was cleanly reverted.** `src/sim/combat/damage-pipeline.ts` shows a fresh mtime
   but `git diff` is **empty** — identical to HEAD.
7. **Green gates on the working tree as I measured it:** `typecheck` exit 0; `depcruise` exit 0
   (302 modules / 1204 deps); `pnpm run lint` **exits 1** on Prettier for **three files that belong
   to M7.5**, not to this change: `tests/harness/input-tape.ts`, `tests/headless/control-tape.test.ts`,
   `tests/unit/combat/store-class-guard.test.ts`. That is a **known pre-existing state**, not a
   regression you caused.
8. **Nothing is running.** No background jobs, no OpenCode processes, ports free.

---

## 4. Decisions QUEUED for the owner — the new coordinator's first job, in priority order

1. **`M7.5-fix-a` owes an evidence file and has written none.** `find docs -newermt "2026-11-04 08:00"`
   shows its doc edits but **nothing** under `docs/evidence/M7.5/`. Per §2 its code is a self-report.
   Ask for: both-direction test output, non-vacuity with the mutation **read back from disk**, and
   `pnpm run test:determinism` — the live check that the termination change did not move `R-16.5`'s
   hash. **I did not run determinism myself.** Treat that as the one real gap in item 3.1's credibility.
2. **Is region advance broken in production, or is the tape broken?** "The tape never stood in a
   portal radius" is genuinely ambiguous. Until it is attributed, **M8 must not start**. Do not let
   both sessions chase it — that destroys attribution.
3. **Push or not.** `dev` is 70 ahead of `origin/dev` and nothing has been pushed. §7.1 needs all six
   conditions; **condition 4 (review round closed) and condition 1 (gate evidence as a named artifact)
   are not satisfied.** Recommend: **do not push yet.**
4. **O-1 — `essence` member** (`docs/design/11-content-schemas.md:566`). Long-open. My recommendation
   stands: **carry to M8.**
5. **M7's own closure** — `ed930c7` has never been reviewed, and M7 is reported `PARTIAL`.
6. **`src/app/dev/fight-lab.ts`** and the boss capsule authored-size source: `-1` gives a 0.15 m probe
   radius where `guardian-rootbeast.ts:247` authors 1.6 m. Cosmetic, real, unresolved.

**Also stale on the board, fix it early:** `task-1` (M4-A) is still `in_progress` under a vanished
owner, and `task-8` is `pending`/`ready` although the M7.5 peer session has already executed it.
A board that lies is worse than no board.

---

## 5. What is NOT MINE and NOT yours to re-litigate

`docs/plans/M7.5-fixa-HANDOFF.md` (**188 lines**, verified on disk) and
`docs/plans/M7.5-HANDOFF-task8-redrive.md` (**119 lines**) are the two dispatch books. Read them
before dispatching either session — they carry the mechanisms so nobody re-derives them.
`docs/evidence/M7.5/JOB1-DRIVING-TEST.md` is M7.5's corrected verdict;
`docs/plans/M7.5-review-job1-boss-bridge.md` (845 lines) is the review that closed 2 high / 5 medium / 2 low.

**The one finding I rejected in writing** — keep that, don't quietly reopen it: the review's F-6 claim
that `countsTowardConcurrency` was missing was **false**. The flag exists
(`src/content/enemies/types.ts:228`, `true` in all five archetypes) and is read by **nothing**;
`caps.ts:44-49` documents it as authored-but-unconsumed. So there is no §5 violation.
**Wiring it would be a design change** with an `R-16.5` hash consequence — it is an **open owner gap**,
not a bug to fix silently.

---

## 6. The pattern that explains most of what goes wrong here

**"A correction that landed in one file is not a correction."** Repeated four times, each time in a
different costume:

| Costume | The gap |
|---|---|
| 1 | `startBossEncounter` created state nothing could reach |
| 2 | `fsm.health` had **three readers and no writer** |
| 2b | `countsTowardConcurrency` — **declared but consumed by nothing** |
| 3 | a write that cannot reach its row (`archetypeId`, the archetype namespace) |
| 4 | **a predicate whose precondition evaporates at the instant it becomes true** (the death latch) |

**Every one was invisible to a single-file review.** When you read a fix, ask what it *depends on*
and whether that dependency still exists at the moment of use. That question has paid for itself
more than any other habit in this project.

---

## 7. Rules of engagement — these bind you harder than the milestone facts

**From `AGENTS.md`, and from the owner's own corrections:**

- **Concurrency cap: 4 delegated workers in flight**, reinstated by the owner on 2026-11-03 after
  being lifted in M0. **UPDATED 2026-11-04: owner lowered the cap to 2 working sessions in flight —
  `AGENTS.md` §2 is the binding text; this line is kept as history.** **Batch reviewers against one frozen revision, each on a narrow slice** —
  that method found two Criticals a deep single review missed. Batching is how the cap is spent
  well, not a way around it.
- **Reviewers must be fresh** and see exactly three inputs: the diff, the rule IDs, the acceptance
  criteria. **Adjudicate every finding against the code — both halves: the cited line *and* the
  claimed consequence.** Rejections go **in writing**; never by silence.
- **A worker's report is a self-report, not evidence** (§6). Confirm the artifact exists, read it,
  then believe the summary. A worker reporting success while having written nothing has happened here.
- **Never run the full `pnpm run test` suite while another session is working in the tree.**
  Contention flips slow tests against their caps and produces false failures. `pnpm exec vitest run <path>` only.
- **Never run `prettier --write` across the repo.** It rewrites another session's in-flight files.
- **Never kill another session's processes. Never commit another session's work. Do not commit at all
  unless the owner asks** — except the scoped §7.1 milestone-completion authority, which requires all
  six conditions.
- **Always lead with the recommended option.** The owner asked for this explicitly.

**Harness realities I measured the hard way:**

- **Teammate roster: 8 of 8 ever-created, exhausted.** (`m4-bridge-probe`, `m4-archetypes`,
  `m4-spawn-director`, `m4-bosses`, `m75-job1-boss`, `m75-damage-bridge`, `m75-job1-reviewer`,
  `m75-job1-fix`.) You **cannot spawn teammates.** Subagents do not consume roster slots.
- **Subagents were unreliable: 2 succeeded against 4 that died mid-flight.** For anything where an
  artifact must land, prefer a durable named session. A stalled worker is a failed worker whatever
  status it returns — so require **incremental** evidence writing (open the file, append, report the
  measured line count) instead of one oversized write.
- **Peer root sessions (`M7.5`, `M7.5-fix-a`) cannot be started or created by you.** The owner relays
  to them. That is why this book is a **paste-ready** artifact, not a message.
- **The shared task board is per-session.** A peer session cannot see or claim your tasks, and your
  `team_task_*` tools do not exist inside a subagent — so anything you need done externally must come
  with its own complete brief in the message.

---

## 8. The next three moves, if you want them pre-cooked

1. **Send the §4 item 1 request to `M7.5-fix-a`** (evidence file: both directions, mutation read back
   from disk, `test:determinism`). Cheap, and it converts a self-report into gate evidence.
2. **Send `M7.5` one narrow probe:** *"Is `PORTAL_ACTIVATION_RADIUS_M` reachable by any legal tape?
   Answer by measurement, and do not touch `src/**`."* Narrow slice only — nothing else.
3. **Then decide §4 items 2-5 as a group**, because the push question is downstream of item 2.

**If you do nothing else, do not commit.** HEAD `8c33a26` is the last clean thing in this tree, and
`campaign-driving.test.ts` is failing inside the working set you would be committing.

---

## 9. How to open a working session, and how to coordinate with the others

Three tiers of worker exist, and they are **not interchangeable** — picking the wrong one is how a
dispatch quietly produces nothing.

### Tier 1 — a new ROOT session (only the owner can create this)

Use it when the work is durable, spans multiple turns, needs its own task board, or must not pollute
your context. **You cannot create or start one.** Every root session here — `M7.5`, `M7.5-fix-a`, the
M3/M4 placeholders — was **pre-created by the owner**, who then relays your messages to them. That is
not a workaround; it is the topology.

> **Honesty note:** I could not verify the GUI's creation path. The harness checkout named in my
> runtime context is not readable from this session (`ls` on it exits 1), so **ask the owner for the
> steps rather than inventing them** — and never claim a session exists because you assumed it does.

Two rules that have burned us:

- **Name it for what it does, and give it its own write scope** before it starts (`AGENTS.md` §2 —
  *"a named session with an explicit write scope recorded before it starts"*). Sessions here are named
  `m4-archetypes`, `m75-damage-bridge`, and so on. Keep that convention, so a report stays attributable.
- **Never lead a recommendation whose options differ in whether they preserve the owner's structure.**
  The owner corrected this once, verbatim: *"shouldn't you use the M4 session?"* Deciding *whether* to
  create structure at all is the owner's call, not a coordination detail to fold into a menu.

### Tier 2 — a TEAMMATE (`spawn_teammate`; capped, and the cap is spent here)

- **Ever-created cap is 8. This session is at 8/8** — `m4-bridge-probe`, `m4-archetypes`,
  `m4-spawn-director`, `m4-bosses`, `m75-job1-boss`, `m75-damage-bridge`, `m75-job1-reviewer`,
  `m75-job1-fix`. A `spawn_teammate` call **will fail.** I confirmed this by listing: 8 teammates, all
  `inactive`, plus `lead`.
- **The useful consequence: `inactive` does not mean finished, and they are still yours to use.**
  `send_message` to an inactive teammate **starts or resumes a turn on it.** A dead roster is therefore
  not a set of dead workers — if the work belongs to a *familiar* file, wake an existing teammate
  rather than trying to create one. Read `list_agents` before concluding you are blocked.
- **A reviewer must be fresh** and must never have seen the author's rationale (§2). If the reviewer
  slots are spent and only author-shaped teammates remain, that is a reason to go to Tier 1 or Tier 3
  — not a reason to reuse an author.

### Tier 3 — a SUBAGENT (`subagent`, or `subagent_fork` to inherit this conversation)

- Costs **no roster slot**, which is what makes it the only mechanism left in this session. But it was
  **unreliable here: 2 succeeded against 4 that died mid-flight.**
- So: **subagents for probing, reading and analysis — not for artifacts.** Where a file must land,
  require **incremental** writing: opening write, then appended sections, each with a measured line
  count read back from disk. One oversized write stalls mid-call and yields nothing, and the failure
  reports *success* in a tone you cannot tell apart from a real one.
- **Subagents have no task board at all** — `team_task_get` / `team_task_update` do not exist inside
  them, which cost one worker on this milestone its claim step. Everything they need must therefore
  be **in the dispatch message itself.**
- `subagent_fork` is right when the subtask depends on *this* conversation's reasoning.

### Isolated checkouts (`create_worktree`)

Use these to inspect or test a revision without disturbing a tree another session is writing in. It
creates a branch and a checkout and moves the session there; **existing uncommitted work does not
follow** — it stays in the source checkout, which is exactly why this is safe. Present worktrees:
`/private/tmp/horden-9faa981`, `/private/tmp/m6rvw/m5-6fcfcd2`, and `.agents/worktrees/m4-review-lead`
(at `a5f7f1f`). **A worktree is not a coordination channel** — the filesystem is, and a worktree at
another revision tells you nothing about what a live session is doing.

---

## 10. Coordinating once they are running

**The filesystem is the shared channel.** An edit is immediately visible to every teammate, so split
work into **disjoint scopes**, record the expected scopes on the shared tasks, and use `blocked_by`
where work must be ordered. **Write-scope overlap is an advisory warning, not a lock** — it warns you,
it does not stop you. Two sessions pointed at `docs/evidence/M7.5/` will overwrite each other silently.

- **`list_agents`** is who's-who. Semantics that matter:
  `running` = a turn is executing; `inactive` = no turn is executing, **which says nothing about
  whether its task succeeded**; `provisioning` / `failed` = member-creation states. **Never infer
  completion from `inactive`** — that is the most common coordination lie in this project, and the
  same shape as §6's defect class.
- **`send_message` to a running teammate** is delivered at the next step boundary; **to an inactive
  one** it starts or resumes a turn. A successful send means *accepted*, **not processed.**
- **`wait_agent`** observes only changes **after** the call starts, never wakes anyone, and returns
  `noProgress` immediately if nothing can produce a change. Check `list_agents` first and confirm the
  member you need is actually `running` or `provisioning`. **Don't busy-poll** — the owner's standing
  instruction is to probe about every 10 minutes, not in a loop.
- **`interrupt_agent`** redirects work that is going wrong mid-turn.
- **The task board is per-session state.** A peer root session cannot see your board or claim your
  tasks, so anything you want done there must be **self-contained in the message** — and if the board
  should reflect it, create that task yourself, with its write scope recorded.
- **Before your final answer:** collect outstanding jobs with `job_output` (set `wait` only when
  genuinely blocked), kill jobs that no longer matter, and confirm every required teammate's result
  actually **arrived**. A teammate that went `inactive` with its artifact missing is a failure, not a
  result.

### Writing a message that survives the relay

Because the owner relays to root sessions, your message is the **only** thing the worker reads. It must
stand alone:

1. **Point at the book, not at yourself** — *"read `docs/plans/M7.5-fixa-HANDOFF.md` §3"*.
2. **Give the mechanism, not the conclusion** — otherwise they re-derive it, differently.
3. **State the write scope and the forbidden files explicitly, by path.**
4. **State how the artifact is written** (§2), and demand measured line counts.
5. **Say what you verified, and which of your own claims you did not check.**
6. **Give them permission to disagree.** Every real finding in this project came from a worker
   correcting its coordinator. A brief that cannot be argued with will be quietly *satisfied* rather
   than answered.
