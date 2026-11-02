# M7 — kickoff

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**To:** the **M7 placeholder seat** (`session-049f808d`).
**Authority:** the owner delegated next-milestone kickoff to the coordinator (`COORDINATOR-MANDATE.md`).
**M6 is CLOSED as `PARTIAL`** — see `M6-CLOSURE-DECISION.md`. **M7 starts now, and its first work is
the three seams M6 could not close.**

---

## 0. READ THIS FIRST — M7 has two jobs, and the first is not in `15` §M7

M7's roadmap row is *"a human plays a complete Classic run and a complete Survival run in a browser."*
**Neither run can complete today.** M6 measured why, specified the fix, and carried it forward as
`task-15`. **M7 cannot be playable until `task-15` is closed.**

| # | Job | Why it is first |
|---|---|---|
| **1** | **Close `task-15`'s three seams** — in dependency order (§2) | Until they close, **no run reaches a terminal `RunResult`**, so there is nothing to play |
| **2** | **Run M6's review round** against `9faa981` | M6 ran M5's round but **its own artifacts were never independently reviewed.** This is the first act. |
| **3** | M7's own deliverables — screens, mode selector, HUD, level-up, pause, results, settings | `15` §M7 |

**Do not start job 3 before jobs 1 and 2.** §5: one phase at a time. **A UI over a run that cannot
finish is a lab, not a game** — and M6 was forbidden from building a renderer on exactly this
reasoning.

---

## 1. Read these, in this order (`AGENTS.md` §1)

1. `docs/design/DESIGN-CHARTER.md`
2. `docs/design/01-core-rules.md` — the rulebook; **it wins on every number**
3. `docs/design/08-*.md` **in full** — M7's subsystem
4. `docs/design/05-*.md` §1–§8, `docs/design/02-simulation.md` §9.2, `01` R-14.9/R-1.3/R-1.12
5. `docs/design/14-testing.md` §8 and **§15.5's M7 row** (six scenarios, six PNGs, a trace, zero
   console errors)
6. `docs/design/15-roadmap.md` §M7, §11.2, §11.3, §11.5, §11.6
7. `docs/design/18-milestone-review.md` — **the team you are required to build** (§4 below)
8. **`docs/plans/M6-CLOSURE-DECISION.md`** — what you inherit, in full
9. **`docs/plans/M6-handoff.md`** — especially **§3 (the three seams)** and **§7 (`task-15`)**

---

## 2. Job 1 — `task-15`, the three seams, in dependency order

**Read `M6-handoff.md` §3 and `m6-evidence/12-TRANSFORM-ROOT-FINDING.md` before starting.** The
dependency order below is load-bearing: **doing step 1 alone will not make the acceptance test pass.**

### Seam 1 — build the `Transform` store (`owed` → `built`)

```
$ sed -n '120p' src/sim/hash/store-construction.ts
  Transform: "owed",
$ sed -n '170p' src/sim/hash/store-construction.ts
  Transform: "entity system — no writer yet",
```

The field list is **already settled in two agreeing places** — `02` §4.4:239 declares
`(pos, prevPos, rotY, prevRotY)`, and `HASHED_FIELDS.Transform` is already `["pos","rotY"]`.
**Two reviewed precedents exist in this project** (`Enemy`, then `Player` — both migrated this
milestone), and the register's own recipe is at `store-construction.ts:52-56`.

**Files the migration needs — none of them under one directory** (the recipe's *"no other file
changes"* means "no other file changes **beyond these**"; M6 found the wording misleading and recorded
it):

- `src/sim/combat/component-stores.ts` — `createM2ComponentStores`; `PER_ENTITY_STORES` for release
- `src/sim/hash/store-construction.ts` — flip the entry, delete the `OWED_STORES` row
- `src/sim/hash/projection-sites.ts` — the `Transform` entry is `verdict: "exception"`
- `src/sim/hash/store-row-coverage.ts`, `src/sim/hash/hashed-fields.ts`
- `tests/determinism/combat-state-hash.test.ts` — asserts built/owed agreement

### Seam 2 — give `attachEnemy` a production caller — **THE ONE THAT ACTUALLY CREATES AI RECORDS**

```
$ grep -rn "attachEnemy" src/ --include=*.ts | grep -v "enemy-movement-system.ts:143"
  (no output)
```

`attachEnemy` (`enemy-movement-system.ts:143`) is **the only path to `createAiRecord`** (`:153`), and
only `tests/unit/spawn/enemy-movement.test.ts` calls it. **Wire it from the spawn drain**, which
already computes each enemy's placement.

> **This is the seam an earlier version of the spec missed, and the coordinator's own error.** The
> original finding said *"one missing store gates both damage directions."* **It is false, and it was
> refuted by counterfactual: injecting a working `Transform` store into a live world still yields 0
> AI records with 10 live enemies.** See `M6-CLOSURE-DECISION.md` §3.

### Seam 3 — give enemies a `Transform` row, then the attack path

From that same placement: a `Transform` row, then the attack driver, then `Target` + loadout + the
**behaviour factories** for the player→enemy direction.

```
$ ls src/sim/abilities/behaviors/
behavior.ts   registry.ts          ← zero factories
$ grep -rn "resolveMeleeAttack" src/ --include=*.ts | grep -v enemy-attack-executor.ts
  (only prose describing its absence)
```

**The acceptance test must be WRITTEN — it does not exist yet, and the coordinator corrected this.**
M6's handoff §7 says *"the acceptance test already exists"*; **it does not.**
`grep -rn "AI records allocated" tests/` → **no matches.** That measurement came from a scratch probe
during M6, not a committed assertion. **Write it as part of Seam 2**, as a real test asserting
**`aiRecordsFor(world).filter(Boolean).length === live enemy count`** — it is **`0` today, and it will
still read `0` after Seam 1 alone.** That is the whole reason the order matters, and a test that does
not exist cannot enforce it.

### 2.1 The two seams are *serialization boundaries*, not scope failures

`src/sim/spawn/**` is **shared M2→M3→M4→M5** and M4 owns its director. **Append; do not rewrite M4's
director.** If a seam genuinely requires changing M4's director behaviour, **stop and report it as a
review round on M4's code** rather than absorbing it.

---

## 3. Job 2 — M6's review round, before any M7 implementation

**M6 ran M5's review round as its job 2, but M6's own artifacts were never independently reviewed.**
The coordinator verified the gate, the marker lines, the correction sites and the closure arithmetic
itself — **but the coordinator wrote M6's kickoff and is therefore not an independent reviewer of
it** (`AGENTS.md` §2).

**Run it against `9faa981`, with two slices:**

1. **M6's artifacts** — `src/sim/systems/movement-system.ts`, `boss-start-system.ts`,
   `run-termination-system.ts`, `src/sim/session/run-termination.ts`,
   `src/sim/progression/run-result.ts`, `src/sim/player/**`, `src/content/player/**`,
   `src/sim/hash/store-construction.ts`, `tests/headless/**`, `tests/unit/movement/**`.
2. **The coordinator's closure decision and its corrections** — `M6-CLOSURE-DECISION.md`, the
   corrected `15` §M5 amendment, the corrected `M6-KICKOFF.md` §4, and the corrected
   `M6-COMPLETION-CONTRACT.md` §3.1. **The coordinator is not independent of its own ruling either.**

**A finding against the coordinator's work is as valuable as one against M6.** M6's `m6-r3` found
**three HIGH defects in the coordinator's amendment** — including a claim that the gate *"is green"*
when the command showed red, and a claim that `15` §M6's gate had gained the seams when it had never
been edited. **Both were the coordinator's. Expect more.**

**The thing to look hardest at** (`M6-handoff.md` §3, `AGENTS.md` §6): **a claim about a shared
artifact, written at a site that does not own it, with nothing checking it.** M6 named six instances
across M5, then committed a seventh against its own headline. **Ask whether an eighth exists.**

---

## 4. THE AGENT TEAM — required, and the cap is real

**The owner's standing requirement, verbatim:** *"we'll always need a solid team with clean context
when reviewing everything."*

**The roster is capped at 8 members ever-created, including failed ones.** M5 measured it directly —
two spawns refused with `Team member limit 8 reached` (`M5-handoff.md:128`). **At that cap no
milestone can hold 8 live members plus the Lead.** This is a **counting constraint, not a target**:
plan for **at most 8 members in total**, and **re-task an existing member rather than attempting a
spawn that will be refused.**

| Measure | M4 | M5 | M6 |
|---|---|---|---|
| `spawn_teammate` | 7 | 8 succeeded / 10 attempted (2 refused) | 8 — roster filled |
| `team_task_create` | 19 | — | 15 |
| reviewers vs a frozen revision | 8 | 0 | 4 |
| `wait_agent` | 12 | long waits, not many | — |

**Read that as shape, not a score.** Two rules attached:

1. **`AGENTS.md` §9 closes a round on *"no blocker and no high finding"* — disposition, not
   exhaustion.** Four reviewers on narrow slices found three HIGHs in M6; four more to reach eight
   would have been padding. **Report the count you used and why.**
2. **A shortfall is reportable with its cause.** M5 came in at 5 with its reason; M6 at 4 reviewers
   with its reasoning. **Both were accepted. An invented number would have been a §6 violation.**

**Known harness fact, measured:** **the shared task board is NOT a repository file.** It is
per-session state and `task-N` ids **collide across sessions** (`M6-KICKOFF.md:166-168`,
`m5-evidence/08-BOARD-VISIBILITY.md`). ***[corrected 2026-11-02]* This line cited
"`M6-handoff.md` §3.1" for the task-board fact. **`M6-handoff.md` §3.1 EXISTS — at `:158`, and it is
"What the capability closure *did* land". It is the wrong SUBJECT, not a missing section:** that
section is about M6's capability closure and says nothing about the task board. The fact is sourced
at `M6-KICKOFF.md:166-168` with the original evidence at `m5-evidence/08-BOARD-VISIBILITY.md`. The
M7.5 kickoff inherited the error, and both are corrected in the same change. **Note the shape,
because it is the harder of the two citation failures: a link that resolves to a real section which
does not support the claim attached to it passes any check that only asks whether the target
exists.*** **Record your dependency graph and write scopes in a committed
file** — *"a dependency edge that lives only in per-session memory is not a serialization guarantee."*

**Mechanism:** `spawn_teammate` to create, `team_task_create` to brief, `send_message` to steer,
`wait_agent` to wait — **not** `oc-dispatch` shell polling.

**The concurrency cap is LIFTED by owner instruction**; what replaced it is reviewers **batched against
one frozen revision**, each on a **narrow slice**.

### 4.1 The reviewer brief — hand this text to every reviewer verbatim

Adapted from `grill-me` (Hermes v2.0.0), which is **not in every session's skill catalog** — hand them
the text, do not point at the skill.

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
>   introduced. `grep` for it. *(Three of M6's findings were this class, all against the coordinator.)*
> - **A rule stated in one place but contradicted elsewhere in the artifact.** Read the whole
>   artifact, not the changed hunks.
>
> **A claim a check could settle should be a check, not a sentence.** M5's transferable finding: six
> instances of *"a claim about a shared artifact, written where it does not own it, with nothing
> checking it."* When you find one, ask what check would settle it.
>
> **RUN THE COUNTERFACTUAL. This is the single most valuable thing you can do.** M6's headline result
> — *"one missing store gates both damage directions"* — **was refuted by one experiment:** inject the
> missing store, re-measure, observe the property still false. **A confirmed mechanism is not a
> confirmed cause.** Ask *"what else must be true for this claim to hold?"* and test it.
>
> **Verification commands must be able to distinguish their two hypotheses.** The coordinator used
> `shasum -a 256` where `git hash-object` was required and nearly filed a **false finding** against
> correct work. State why your command discriminates. *(An unmarked failing test and a correctly
> marked `it.fails` both look red — grep for the **construct**, not the count.)*
>
> **A null result is legal only as:** *"no findings because I checked X, Y and Z — here is the command
> and output for each."*
>
> **Test both directions.** Illegal input must fail **and** sanctioned input must pass. **Vary axes
> against each other**, not sequentially.
>
> **A count must carry its command and file set.**

### 4.2 The freeze discipline — mandatory

**A freeze verified once is not a freeze held**; a whole-tree hash is not checkable by a party who did
not choose the command; **a poll cannot see a write that begins after it.** Use **per-file SHA-256 at
dispatch, re-checked at report time.** Declare the revision, then stop writing to it.

---

## 4B. PRIORITISATION — read this before planning M7's shape

**The coordinator expects M7 to land `PARTIAL`, and says so up front so that outcome is planned for
rather than discovered.** This section says what to build first when the budget runs short, and it is
**ordering advice, not a reduction of the gate.**

### 4B.1 What M7 has actually inherited

**Corrected before dispatch: the coordinator's first draft of this section said M6 "built none" of its
render scope. That is FALSE, and it would have misled you.** Measured:

| Path | State | Built by |
|---|---|---|
| `src/render/**` | **8 files exist** — `scene/canvas-host.ts` (M0), `harness/**` (M2) | M0, M2, M4 |
| `src/sim/snapshot/**` | **2 files** — `publish-render-snapshot.ts` | M4 |
| `tests/perf/**` | exists, **empty** | — |
| `src/ui/sim-bridge/**` | **absent** | — |

**So you inherit a canvas host, a snapshot publisher, and a lab renderer — but no game renderer.**

**What exists is explicitly a LAB, and its own docstring says so** (`render/harness/lab-renderer.ts`):
*"a **renderer with a small scene**, not a debug renderer… The harness is **deleted at M6**
(`15` §11.3.5), **which is when the real renderer arrives**."* Its only two production consumers are
the dev labs `src/app/dev/feel-harness.ts:362` and `src/app/dev/fight-lab.ts:449`.

**Two consequences that shape your work:**

1. **`15` §11.3.5 says the harness is deleted at M6 — and M6 did not delete it**, because M6 built no
   replacement. **Deciding the harness's fate is part of your job.** You cannot simply delete it:
   `tests/browser/m2-feel-harness.spec.ts` and the `pnpm feel` path depend on it. Either the game
   renderer subsumes it, or its deletion is carried with the reason stated.
2. **The snapshot publisher is real and M4-hardened** — `publish-render-snapshot.ts` was rewritten in
   M4 after an adversarial reviewer found it **retained the reused scratch row from `SoAStore.forEachRow`**,
   so every entity took the last row's values (251 rows all at one position, ~1,558 non-background
   pixels instead of ~210k). **That is fixed, but it is the precedent for this layer: a snapshot bug
   is invisible in the sim's tests and obvious only in pixels.** Budget for looking at pixels.

**So M7's row says *"UI and the playable loop"*, but its actual work is: turn a lab renderer into a
game renderer, *and* build the UI, *and* build the playable loop.** That is why `PARTIAL` is the
expected shape and not a disappointment.

### 4B.2 The order that matters — the gate is a FLOW, not a screen count

**M7's gate has no partial credit.** It requires *"a screenshot or short capture of each named flow —
one Classic run and one Survival run, **start to results**."* That single flow needs the renderer, the
run terminating, the HUD, and the results screen **all working at once.** Any one missing and the gate
produces **nothing**, no matter how many other screens exist.

**Therefore build in this order, and stop wherever the budget ends:**

1. **Jobs 1 and 2** — `task-15`'s three seams and M6's review round. **Always first.**
2. **The minimum path to ONE honest capture: a Classic run, start to results.** Renderer, snapshot,
   sim-bridge, HUD, results screen — the narrowest set that photographs.
3. **The Survival flow** second, because it shares almost all of step 2 and adds only the
   enemy→player damage end of Seam 3.
4. **Everything else in `08` §2** — settings, pause, level-up overlay refinement, the full screen set.

> **A single evidenced flow beats six screens that cannot be photographed.** If step 2 is the last
> thing you finish, M7 is a **successful `PARTIAL`**: the gate's *first* named flow is real and
> evidenced, and the rest is a named carry.

### 4B.3 What "done" can and cannot mean for M7 — the owner's call, not the seat's

**Two parts of M7's gate no session can close alone. State this plainly in the handoff; do not paper
over it:**

1. **The browser evidence.** `15` §M7: *"If this cannot be produced in a headless session, the
   milestone is reported **`complete-sim / unverified-render`** in those words and left to the owner —
   never called done."* **Every session in this project so far has been headless.** M7's gate is the
   first that **inherently** requires browser evidence.
2. **The §11.5 playtest row.** Its mechanical half (`14` §15.5's M7 row) is checkable. Its
   **subjective half is failable by design** — *"the player can name the ability that killed them"*,
   *"each of the three playable creatures feels mechanically distinct in its first 30 seconds"*, *"the
   observer wants a second run"* — and it is **owner-accepted, not machine-verified.** Its artifacts
   are `artifacts/playtest/M7-run.webm` and `artifacts/playtest/M7-verdict.md`, **and a capture
   without a verdict does not satisfy the row.**

**So M7's real completion is the owner's decision, on evidence the seat produces.** Produce the
evidence; do not claim the verdict.

### 4B.4 If step 1 consumes most of the milestone

**That is a legitimate outcome, and it has a consequence the owner should decide — not the seat, and
not by widening scope.** If `task-15` plus the review round is most of M7, then M7 lands as
**renderer + one evidenced flow, `PARTIAL`**, and the remaining screens carry into M8 — **which is
persistence.** That would put UI work inside M8's scope.

**Raise it as an open question in the handoff** (`AGENTS.md` §8: workers cannot reach the owner; the
coordinator escalates). **Do not resolve it by widening M7's scope, and do not resolve it by calling
unfinished screens done.** The legal options are: carry them to M8 with the owner's agreement, or
re-scope — and the coordinator will put it to the owner with your measurements.

---

## 5. M7's own contract (`15` §M7)

**Goal.** A human plays a **complete Classic run and a complete Survival run** in a browser, and both
flows are evidenced.

**Write scope.** `src/ui/**`, `src/app/**`, `src/services/input/**`, `src/services/settings/**`,
`tests/browser/**`.

**Deliverables.** Every screen in `08` §2; the **mode selector with both modes live**; the HUD fed
**only** by the throttled projection; the level-up overlay; pause; results; settings.

**Layers L6–L7.** `ui` reads a render-layer view-model published at most once per frame — **never the
sim directly** (§3). **No per-frame React state**: React owns menus, HUD and screens, not entities or
positions.

**Exit gate.** `AGENTS.md` §6's user-facing evidence: **a screenshot or short capture of each named
flow — one Classic run and one Survival run, start to results — with the exact command that produced
it.** If it cannot be produced in a headless session, report **"complete-sim / unverified-render"** in
those words and leave it to the owner — **never call it done.**

**Plus the §11.5 M7 playtest row.** Mechanical half: `14` §15.5's M7 row unchanged — **six** `14` §8
scenarios, six PNGs, a trace, zero console errors. Subjective half: four **failable** observations
recorded before discussion — a full Classic run completes; **the player can name the ability that
killed them**; the level-up choice is understandable without reading the docs; **each of the three
playable creatures feels mechanically distinct in its first 30 seconds**; and the observer wants a
second run. Artifacts: `artifacts/playtest/M7-run.webm` and `artifacts/playtest/M7-verdict.md`.
**Owner-accepted, not machine-verified, and a capture without a verdict does not satisfy this row.**

**A4, A5 and A6 are all CLOSED — none is work for M7.** M7's job is to **consume the conformed
behaviour, not re-adjudicate it.** Do not re-litigate three verified closures.

**Non-goals.** Achievements, accounts, monetisation, social — **all are defects if they appear** (§5).
**Reroll/Banish ship visibly disabled** because `REROLLS_BASE` is 0 — and per §5's legal partial state
that means **visibly disabled and labelled**, not a control that renders and does nothing.

**Blocks.** Nothing. M7 is the last **content** milestone before persistence.

***[revised 2026-11-02]* `15` §M7 now reads "last **content** milestone", because **M7.5 was
inserted between M7 and M8** (`docs/plans/M7.5-KICKOFF.md`). M7.5 makes this milestone's gate
reachable; it does not close M7.***

---

## 6. Inherited items — do not invent values, name them

- **`A-B3-1`** — retype `RunState.outcome` and delete the translation expression.
- **`A-M6-1`** — **`R-7.11` is a reasoned default, not a measured result**; revisit when playtest
  exists.
- **`R-2.9` deviation** — kinematic capsule, Rapier not used.
- **`PLAYER_MAX_SPEED_MPS`**/accel/decel/friction have **no L1 declaration site**.
- **`R-11.6`** spawn scaling not applied to drained entities; **no cull path exercised**.
- **Two register-doc defects:** the recipe implies a one-file change but names
  `createM2ComponentStores`; it cites `tests/determinism/store-construction.test.ts`, **which does not
  exist** (the real test is `combat-state-hash.test.ts`).
- **`sim/progression/essence-ledger`** — still absent; `stage-system.ts:389-395` carries
  `essenceBanked` unspent rather than inventing a ledger. **Correct refusal — do not invent one now.**
- **`Portal` component store** classified `"owed"`.
- **`O-1` (owner decision, still open):** define the `essence` effect member in `11` §5.4 (`11:566`).
  Unblocks `R-9.11` tier 3, `fallback_essence`, `R-9.6`/`R-9.7`. **Raise it, do not guess it.**
- **The parallel-run flake — the gate is non-deterministic.** Vitest's default 5,000 ms against
  long-stepping tests, with **no `testTimeout` in `vitest.config.ts`**. Measured `3`, `4`, then `7`
  failures across identical runs. **The fix is per-test budgets proportional to ticks stepped, not a
  global `testTimeout`** — a global one would mask `spawn-caps.test.ts:69`'s 200,000-tick loop. **The
  discriminator that keeps it honest: run the suite three times and compare the failing SET, not the
  count.** **Until this lands, no claim about the suite's failure set is trustworthy from one run.**

---

## 7. Rules that have bitten this project repeatedly

1. **A worker's report is a self-report, not evidence** (§6). Read the artifact back from disk.
2. **A review round ends when a round produces no blocker and no high finding** (§9).
3. **Test both directions**; **vary axes against each other**; **verify your control varies what it
   claims to.**
4. **Run the counterfactual before accepting a root cause.** A confirmed mechanism is not a confirmed
   cause — **this is the error the coordinator made twice and M6 corrected.**
5. **A fix that narrows a hole has not closed it.** Ask: *can a caller still get this wrong by
   forgetting?*
6. **Adjudicate findings against the code — never relay them.** Reject in writing, with the quoted
   line and the counter-argument.
7. **`git checkout --` is not a safe undo** with uncommitted work, and an untracked file is not
   protected at all. **M5 lost a whole working tree this way.** **Commit early.**
8. **A verification step that rewrites the artifact it verifies is not read-only.** `pnpm feel --lab
   damage`/`--lab status` mutate tracked `docs/evidence/M2/*.json`. Use `FEEL_EVIDENCE_DIR`.
9. **Stray directories under the repo get collected by vitest.** M6 hit this twice. Check
   `vitest.config.ts` excludes after adding any directory.
10. **A verification claim is only as strong as the enumeration behind it.** State the property, then
    ask **what enumeration would falsify it.**

---

## 8. When M7 is done

1. **Jobs 1 and 2 complete** — `task-15`'s three seams closed, the run terminating, and M6's review
   round run with every finding fixed or rejected in writing.
2. Run a **fresh M7 review round** until one produces **no blocker and no high finding** (§9).
3. Verify the gate in-session with **named artifacts on disk** — the two flow captures, with the exact
   commands that produced them.
4. Amend any doc the change caused — **in the same change** (§5).
5. Write `docs/plans/M7-handoff.md` with the **three-state status line** per
   `M7-COMPLETION-CONTRACT.md` §2 — **`COMPLETE`, `BLOCKED` or `PARTIAL`.**
6. **Stop. Do not start M8.**

**The coordinator does not accept a summary.** It will re-run the gate, read your closing round's
review document back from disk with its frozen revision matching, count your reviewers, confirm every
finding fixed or rejected in writing, confirm each gate condition has a named artifact, and confirm no
M8 work started.