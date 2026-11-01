# M6 — kickoff

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**To:** the **M6 placeholder seat** (`session-478420e4`).
**Authority:** the owner delegated next-milestone kickoff to the coordinator (`COORDINATOR-MANDATE.md`).
**M5 is CLOSED as `BLOCKED-AND-DOCUMENTED`** — see `M5-CLOSURE-DECISION.md`. **M6 starts now, and
its task 1 is the three blockers M5 could not close.**

---

## 0. READ THIS FIRST — M6 has two jobs, and the first one is not in `15` §M6

**M6's roadmap row is *"the M5 replay renders, and the frame budget holds at all three tiers."***
There is **no replay**, because **no run in this tree reaches a terminal state** (measured;
`M5-CLOSURE-DECISION.md` §1). M6 cannot render a run that does not exist.

**So M6's work is, in order:**

| # | Job | Why it is first |
|---|---|---|
| **1** | **Close M5's three blockers** — a moving player, a boss-encounter start in a live run, a Survival end condition | Until these land, **nothing can be rendered** |
| **2** | **Run M5's review round** against `6fcfcd2` | M5 closed with its review **unrun** (`M5-CLOSURE-DECISION.md` §6). It is M6's first act. |
| **3** | M6's own deliverables — the renderer, the frame budget, the replay | `15` §M6 |

**Do not start job 3 before jobs 1 and 2.** §5: one phase at a time. And a renderer built on a
non-terminating run would be a lab, not a replay.

---

## 1. Read these, in this order (`AGENTS.md` §1)

1. `docs/design/DESIGN-CHARTER.md`
2. `docs/design/01-core-rules.md` — the rulebook; **it wins on every number**
3. `docs/design/09-*.md` **in full** — M6's subsystem
4. `docs/design/13-*.md` §7/§9, `docs/design/02-simulation.md` §9.1
5. `docs/design/15-roadmap.md` §M6 (~line 935), §11.2, §11.3, §12
6. `docs/design/18-milestone-review.md` — **the team you are required to build** (§4 below)
7. **`docs/plans/M5-CLOSURE-DECISION.md`** — what you inherit, in full
8. **`docs/plans/M5-handoff.md`** — 259 lines, and its §9 names your task 1
9. `docs/plans/M6-render-and-presentation.md` — the milestone brief (committed 2026-10-30)

---

## 2. Job 1 — the three blockers, in detail

Each is verified by the coordinator with the command shown. **None is a worker defect; all three are
capability `15` §M5's gate assumed but no milestone had yet been assigned.**

### B1 — a player position that moves

```
$ grep -rn 'playerX *=\|playerY *=\|playerZ *=' src/sim/ | grep -v run-progression.ts
  (no matches)
```
The only value is the initialiser `0,0,0` (`run-progression.ts:148`). `Player` and `Transform` are
classified **`"owed"`** in `store-construction.ts`. `stage-system.ts:246-249` reads this as *the*
player position, so **every spatial gate in the run is measured from a point that never moves.**

**Consequence, measured:** region-1 portal anchor `{25.0, 0, -25.0}`
(`region-verdant-outer.ts:309`) is **35.36 m** from the origin against
`PORTAL_ACTIVATION_RADIUS_M = 3.0`; region 2's is **73.54 m** away. **Neither can ever charge.**

**What M6 must decide (`§8` if the design is silent):** M5's `R-1.10`/stage work is complete and
frozen — do not rewrite it. The player position has to become **writable state** that the stage
system reads. That likely means building the `Player`/`Transform` stores, which interacts with
`02` §4.4's store order and `R-16.5`'s fold. **Deferring the hash consequences is not an option** —
M5 already proved the fold's coverage is checked (`hashed-coverage.test.ts`).

### B2 — a boss-encounter start path in a live run

```
$ grep -rn 'startBossEncounter' src/     # non-test callers
src/app/dev/fight-lab.ts:366             ← the dev lab, and nothing else
```
`sim/spawn`'s director fills a **request buffer that no drain step consumes**, so
`bossEncountersFor(world)` returns `[]` forever. **M4 built the boss FSM and two bosses; nothing in
a live run ever starts one.**

**This is the drain step M4's handoff named as missing** (`M4-handoff.md` §5.2: *"no pool, no enemy
store, no spawn-drain"*). **It is also the change that makes `R-11.14` reachable** — see §5.

### B3 — a Survival termination path

`01` R-1.12 gives Survival **no victory state**: it *"ends only on player death or manual exit."*
Nothing writes `"lost"`:
```
$ grep -rn '"lost"' src/
  a comment (stage-system.ts:506) + the type declaration (bootstrap.ts:117)
```
**Survival currently cannot end**, so its fixture can never assert a terminal `RunResult`.

**`01` R-1.12's `SURVIVAL_*` constants already exist** at `src/content/balance/wave-constants.ts:42-58`
and all four match the rulebook exactly. **M5's Survival cadence is wiring, not new constants —
append, never restate.**

---

## 3. Job 2 — M5's review round, before any M6 implementation

**M5 closed with its review round UNRUN.** No S2 correctness reviewer, no S3 architecture reviewer.
The coordinator verified the gate and the three blockers itself — **but the coordinator wrote M5's
kickoff and is therefore not an independent reviewer** (`AGENTS.md` §2).

**Run it against `6fcfcd2`, and give it two slices:**

1. **M5's artifacts** — `src/sim/world/**`, `src/sim/stage/**`, `src/sim/session/**`, the two system
   wirings, `src/content/maps/verdant_wilds/**`, `src/content/hazards/**`, `tests/headless/**`.
2. **The coordinator's gate amendment** (`15` §M5) and **`M5-CLOSURE-DECISION.md`** — because the
   coordinator is not independent of its own ruling either. **A reviewer should be free to find that
   the coordinator re-scoped a gate to make a milestone close.**

**A finding against the amendment is as valuable as one against M5.** If the amendment is wrong,
saying so is the review working.

**M5 named the thing to look hardest at** (`M5-handoff.md` §4): a claim about a shared artifact,
written at a site that does not own it, with nothing checking it — **six instances across the
milestone.** Ask whether any of the six is still uncorrected, and whether a seventh exists.

---

## 4. THE AGENT TEAM — required

**The owner's standing requirement, verbatim:** *"we'll always need a solid team with clean context
when reviewing everything."*

> **CORRECTED 2026-11-01 by the coordinator, during M6's closure — this section set a bar the
> harness makes partly unmeetable, and the error was the coordinator's.** It read *"match M4's bar:
> **7** `spawn_teammate`"*. **The team roster is capped at 8 members ever-created, including failed
> ones.** At that cap **no milestone can hold 8 live members plus the Lead**, so M6 — holding four
> reviewers plus four workers — **filled the roster before job 3 could be dispatched** and had to
> re-task capability work onto an existing member. It then reported the resulting "shortfall"
> honestly, and diagnosed why the target itself was partly impossible. **That was M6 absorbing a
> coordinator error as a personal shortfall.** The constraint was already on disk and unread:
> `M5-handoff.md:128` records two spawns **refused** with `Team member limit 8 reached`.
>
> **Corrected framing: count the ROSTER, not the spawn calls.** The measures below are diagnostics of
> team *shape*, not quotas to hit.

**Match M4's shape** (`M4-handoff.md` §3.1): **7** `spawn_teammate`, **19** `team_task_create`, **12**
`wait_agent`, **8** reviewers against a frozen revision.

| What | M4 | M5 | M6 |
|---|---|---|---|
| `spawn_teammate` | 7 | 8 succeeded / 10 attempted (**2 refused: `Team member limit 8 reached`**) | 8 — roster filled |
| `team_task_create` | 19 | — | 15 |
| reviewers vs a frozen revision | 8 | **0** | 4 |
| `wait_agent` | 12 | long waits, not many | — |

**Read the table as shape, not as a score.** Three facts the numbers alone do not carry:

1. **The roster cap binds before the spawn count can.** Plan for **at most 8 members in total**,
   including any that fail. If a task needs a ninth, **re-task an existing member** rather than
   attempting a spawn that will be refused.
2. **The reviewer bar is a target, not a quota.** `AGENTS.md` §9 closes a round on *"no blocker and no
   high finding"* — **disposition, not exhaustion.** Four reviewers on narrow slices against one
   frozen revision found three HIGHs in M6; spending four more to reach eight would have been
   padding. **Report the count you used and why; a padded count is a §6 violation.**
3. **A shortfall is reportable.** M5 came in at 5 with its cause; M6 at 4 reviewers with its
   reasoning. **Both were accepted. An invented number would not have been.**

**M5 came in at 5 `spawn_teammate` and 0 reviewers, and reported the shortfall with its cause**
(~40 minutes lost to a working-tree incident — `05-WORKTREE-LOSS-INCIDENT.md`). **The coordinator
accepted that report; a padded count would have been the finding.** M6 has **no such excuse** — its
review round is job 2 and is required before job 3 begins.

**Known harness fact, measured by M5:** **the shared task board is NOT a repository file.** It is
per-session harness state, so `team_task_list` returns **your session's** tasks only, and `task-N`
ids **collide across sessions** (`M5-handoff.md` §3.1, `08-BOARD-VISIBILITY.md`). **Therefore:
record your dependency graph and write scopes in a committed file**, because *"a dependency edge
that lives only in per-session memory is not a serialization guarantee."* M5's
`m5-evidence/02-TEAM-COUNTS.md` is the shape to copy.

**Mechanism:** `spawn_teammate` to create, `team_task_create` to brief (write scope on the task),
`send_message` to steer, `wait_agent` to wait — **not** `oc-dispatch` shell polling.

**The concurrency cap is LIFTED by owner instruction.** What replaced it: reviewers **batched against
one frozen revision**, each on a **narrow slice**.

### 4.1 The reviewer brief — hand this text to every reviewer verbatim

The technique is adapted from `grill-me` (Hermes v2.0.0), which is **not in every session's skill
catalog** — so hand them the text, do not point at the skill.

> **You are a reviewer. You are READ-ONLY. You return findings, not questions.**
>
> **Inputs — exactly three, per `AGENTS.md` §2:** the diff or artifact, the rule IDs you must hold it
> to, and the acceptance criteria. You have not seen the author's rationale, report or
> self-assessment. Do not ask for them.
>
> **Findings, not questions.** For each: (1) the affected **`file:line`**; (2) **what the artifact
> claims**; (3) **what the repo actually does** — with the command you ran and its output; (4) the
> **concrete fix**; (5) a **severity**: blocker / high / medium / low. Close with an explicit
> **merge / don't-merge-as-is verdict.**
>
> **Two defect classes to check BY HAND:**
> - **A claim whose antecedent does not exist** — a name, path, flag, variable or rule ID that nobody
>   introduced. `grep` for it. *(M5's milestone was largely this class: six instances.)*
> - **A rule stated in one place but contradicted elsewhere in the artifact.** Read the whole
>   artifact, not the changed hunks.
>
> **A claim a check could settle should be a check, not a sentence.** M5's transferable finding: six
> instances of *"a claim about a shared artifact, written where it does not own it, with nothing
> checking it."* When you find one, ask what check would settle it.
>
> **Verification commands must be able to distinguish their two hypotheses.** The coordinator used
> `shasum -a 256` where `git hash-object` was required and nearly filed a **false finding** against
> correct work. State why your command discriminates.
>
> **A null result is legal only as:** *"no findings because I checked X, Y and Z — here is the command
> and output for each."*
>
> **Test both directions.** Illegal input must fail **and** sanctioned input must pass. **Vary axes
> against each other**, not sequentially.
>
> **A count must carry its command and file set.**

### 4.2 The freeze discipline — mandatory

M5's predecessor and M4 both lost freezes. **A freeze verified once is not a freeze held**; a whole-tree
hash is not checkable by a party who did not choose the command; **a poll cannot see a write that
begins after it.** Use **per-file SHA-256 at dispatch, re-checked at report time.** Declare the
revision, then stop writing to it.

---

## 5. Inherited items — do not invent values, name them

**Nine design seams M4 named and M5 did not close** (`M4-handoff.md` §5.3, `M5-KICKOFF.md` §5A):
`Enemy` component store, `PERF_ORB_LIVE_SOFT_CAP`, `ELITE_HEAL_GLOBE_CHANCE`/`_AMOUNT`,
`POOL_ORB_CAPACITY`, `spitter_bolt`, `lootTableId`, `R-7.9` (cull-by-distance), `Portal` store
(classified `"owed"`).

**Also open, each with its evidence:**

- **`R-11.14` still unreachable in production.** `spawn-system.ts` returns a hard-coded `0`.
  **B2's drain step is the change that makes it reachable** — so M6 may close this. **If it does,
  the counter must be maintained by a system ordered BELOW 300** (`R-11.5` staleness), and the guard
  must be shown exercised end-to-end.
- **`sim/progression/run-result`** (`10-modules.md:386`) — does not exist. **M6 needs it**: a replay
  ends with a `RunResult`.
- **`sim/progression/essence-ledger`** (`10-modules.md:385`) — does not exist; `stage-system.ts:389-395`
  carries `essenceBanked` unspent rather than inventing a ledger. **Correct refusal.**
- **`RunState.outcome`'s vocabulary** (`won`/`lost`/`null`) contradicts `R-1.11`/`RunResult`
  (`victory`/`failure`/`abandoned`). **§1: the rulebook wins.** Needs a doc amendment — M5 correctly
  refused to ship the divergence as a code comment.
- **Three §1 duplicate constants** (`RANGE_EPSILON_M` in two live consumers, `MAX_PROJECTILES_ALIVE`,
  `CHOICE_COUNT`) — spec'd as `task-13`, **not run**, **plus the architecture check that prevents the
  class**: *there is currently no test anywhere asserting an exported name has one declaration site.*
- **`passWithNoTests: true`** is set in `vitest.config.ts`, so a `-- headless` run collecting
  **nothing** exits 0. **Not masking anything today; it would mask a silent glob break.**
- **Two proposed checks** from M5 (`M5-handoff.md` §5): that every design-referenced `XId`/type
  resolves to a declaration site, and that **an import-graph claim in prose is a tool call**.

---

## 6. M6's own contract and gate (`15` §M6)

**Goal.** *"The M5 replay renders, and the frame budget holds at all three tiers."*
**Read.** `09` in full, `13` §7/§9, `02` §9.1.
**Write scope.** `src/render/**`, `src/ui/sim-bridge/**`, `src/services/assets/**`,
`src/services/audio/**`, `src/sim/snapshot/**` (**the `RenderSnapshot` shape only**), `tests/perf/**`.

**Layers L4–L5.** `sim` never imports `render`/`ui`/`app`/`three`/`react` — **rendering reads
snapshots, it never writes gameplay state**, and the snapshot type is declared low and imported
downward (`AGENTS.md` §3).

**Browser evidence:** M6 is **"Yes — moving 3D"** (`15` §11.2) — the first milestone with a real
browser surface. `14` §15 applies. **M6 is a replay, not a game** — *"input is not wired to a
controllable character yet"* (`15` §11.2). Say so; do not let a replay imply a game.

**Non-goals:** a controllable character (M7), menus/HUD/results/win condition (M7), persistence (M8).

---

## 7. Rules that have bitten this project repeatedly

1. **A worker's report is a self-report, not evidence** (§6). Read the artifact back from disk.
2. **A review round ends when a round produces no blocker and no high finding** (§9).
3. **Test both directions**; **vary axes against each other**; **verify your control varies what it
   claims to.**
4. **A fix that narrows a hole has not closed it.** Ask: *can a caller still get this wrong by
   forgetting?*
5. **Adjudicate findings against the code — never relay them.** Reject in writing, with the quoted
   line and the counter-argument. **M5 rejected one correctly** (`RunState.outcome`).
6. **`git checkout --` is not a safe undo** in a tree with uncommitted work — and an untracked file
   is not protected at all. **M5 lost a whole working tree this way** (`05-WORKTREE-LOSS-INCIDENT.md`).
   **Commit early; the recovery cost ~40 minutes and two team-count slots.**
7. **A verification step that rewrites the artifact it verifies is not read-only.** `pnpm feel --lab
   damage`/`--lab status` mutate tracked `docs/evidence/M2/*.json`. Use `FEEL_EVIDENCE_DIR`.
8. **A dispatch that names a task id must create the task.**
9. **Stray directories under the repo get collected by vitest.** M5 hit this twice — a review worktree
   and `.pnpm-store/` inflated 147 files to 443. Check `vitest.config.ts` excludes after adding any
   directory.

---

## 8. When M6 is done

1. **Jobs 1 and 2 complete** — the three blockers closed, and M5's review round run with every finding
   fixed or rejected in writing.
2. Run a **fresh M6 review round** until one produces **no blocker and no high finding** (§9).
3. Verify the gate in-session with **named artifacts on disk** — `15` §M6's frame-budget evidence and
   the browser surface per `14` §15.
4. Amend any doc the change caused — **in the same change** (§5).
5. Write `docs/plans/M6-handoff.md` with the **three-state status line** per
   `M6-COMPLETION-CONTRACT.md` §2 — **`COMPLETE`, `BLOCKED` or `PARTIAL`.**
6. **Stop. Do not start M7.**

**The coordinator does not accept a summary.** It will re-run the gate, read your closing round's
review document back from disk with its frozen revision matching, count your reviewers, confirm every
finding fixed or rejected in writing, confirm each gate condition has a named artifact, and confirm
no M7 work started.