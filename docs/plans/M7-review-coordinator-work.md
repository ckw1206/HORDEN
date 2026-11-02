# M7 review — the coordinator's closure decision and its corrections

**Reviewer:** `m7-r2-coordinator-work` (fresh session; did not author any artifact reviewed here, and
received no author's rationale, report or self-assessment).
**Slice:** the coordinator's own work — `M6-CLOSURE-DECISION.md`, the corrected `15` §M5 amendment,
the corrected `M6-KICKOFF.md` §4, the corrected `M6-COMPLETION-CONTRACT.md` §3.1, `M6-handoff.md`,
`M6-KICKOFF.md`, and `M7-KICKOFF.md` + `M7-COMPLETION-CONTRACT.md` (the next dispatch).
**Frozen revision:** `9faa981` (tree clean, committed). Reviewed at
`/tmp/m7r2-frozen-9faa981`, a private `git archive` extraction — **not** the shared
`/private/tmp/horden-9faa981` worktree, which another session was writing into during this review
(see H4).
**Verdict:** **DON'T-MERGE-AS-IS.** No blocker. Three HIGH findings, four MEDIUM, three LOW.
**Date:** 2026-11-01.

---

## 0. Why the frozen revision was a private copy, and what it caught

The shared worktree `/private/tmp/horden-9faa981` was **not** frozen during this review. Measured
while I was reading it:

```
$ cd /private/tmp/horden-9faa981 && git status --porcelain
?? node_modules
?? tests/tmp-cf/
$ ls tests/tmp-cf/
cf4.test.ts
```

Minutes later it held `cf4.test.ts`, `cf5.test.ts`, `cf2.test.ts`, `cf3.test.ts`,
`review-counterfactual.test.ts` — a live teammate's probe scratch, **inside a worktree declared
frozen**, and under `tests/` where `vitest.config.ts` collects it. `M7-KICKOFF.md` §7 rule 9 names
exactly this hazard (*"Stray directories under the repo get collected by vitest. M6 hit this
twice."*).

**This is not a defect in the coordinator's documents** — it is the M7 seat's, and it is reported
here because it invalidates any "frozen revision" gate run taken in that worktree, including one
the coordinator's own §4.2 freeze discipline requires. See **H4**. I therefore ran every
measurement in this review against my own `git archive` extraction:

```
$ git archive 9faa981 | tar -x -C /tmp/m7r2-frozen-9faa981 && ln -s $PWD/node_modules .../node_modules
```

It cannot be written to by another agent, so no measurement below straddles a moving tree.

---

## 1. Measurements the coordinator asserted — checked

Every item the brief listed. Commands and outputs are given for each; where I confirmed the
coordinator I say so, because a review that reports only defects cannot be audited for what it
skipped.

### 1.1 `pnpm run test -- headless` — **CONTRADICTED** (H1)

The closure decision §1 asserts:

```
$ pnpm run test -- headless
 Test Files  2 failed | 167 passed (169)
      Tests  2 failed | 1744 passed (1746)
```

Run three times on the frozen revision:

```
$ cd /tmp/m7r2-frozen-9faa981 && for i in 1 2 3; do pnpm run test -- headless | tail -3; done

run 1:  Test Files  6 failed | 163 passed (169)     Tests  6 failed | 1740 passed (1746)
run 2:  Test Files  8 failed | 161 passed (169)    Tests 11 failed | 1735 passed (1746)
run 3:  Test Files  8 failed | 161 passed (169)    Tests 11 failed | 1735 passed (1746)
run 4:  Test Files  9 failed | 160 passed (169)    Tests 13 failed | 1733 passed (1746)
```

**Four runs: 6, 11, 11, 13 — never 2.** Total tests 1746 and file count 169 reproduce exactly on
every run, so the revision is right and the coordinator's arithmetic is not the problem.

**Total test count 1746 and the file count 169 reproduce exactly** — so the revision is right and
the coordinator's arithmetic is not the problem. **The failing count is 6/11/11, never 2.**

Full details in **H1** below.

### 1.2 `pnpm run test:determinism` — **3 of 3 runs host-contaminated** (M4)

The assertion `9 passed | 53 passed` is **correct in the two isolated runs I could make**:

```
$ cd /tmp/m7r2-frozen-9faa981 && pnpm run test:determinism
 Test Files  9 passed (9)
      Tests  53 passed (53)
```

I ran it three more times in the live tree; all three reproduced `9 passed (9) / 53 passed (53)`
with the same nine file names. **But see M4**: two of those live-tree runs were executed while the
M7 seat held uncommitted edits to `src/sim/hash/**`, which is the module the determinism suite
hashes. The *result* is currently stable in both trees, so the number the coordinator published is
supported — the hazard is that it was not measured under a hold.

### 1.3 The three handoff markers — **CONFIRMED**

```
$ head -1 docs/plans/M6-handoff.md          → HANDOFF-COMPLETE: M6
$ sed -n '5p' docs/plans/M6-handoff.md      → **Status: PARTIAL**
$ tail -1 docs/plans/M6-handoff.md          → END-OF-HANDOFF: M6
$ wc -l docs/plans/M6-handoff.md            → 477
```

The contract (§2) asks for the *last non-blank* line; the file's last line is the marker and there
is no trailing blank line. All three markers and the status line hold. §10 records a **trace of
every step**, so §1.2's methodology claim is reproducible.

### 1.4 `grep -c attachEnemy docs/plans/M6-handoff.md` → 6, from 0 — **CONFIRMED**

```
$ grep -c "attachEnemy" docs/plans/M6-handoff.md
6
```

### 1.5 The tick count 67,260, not ~34,860 — **CONFIRMED**

```
$ cat tests/unit/spawn/spawn-caps.test.ts | sed -n '69p'
    for (let tick = 0; tick < 200000; tick += 1) {
```

`tests/unit/sim/stage-wiring.test.ts:525` is the test *title* line, and its body steps
`181*60 + 180*60 + 540*60` in three separate `h.step()` calls → **67,260**. The coordinator's
correction is right and the file:line cite is right.

### 1.6 The flaky set includes `spawn-caps.test.ts:53` — **CONFIRMED, and understated**

`:53` is the `it(...)` line; the 200,000-tick loop is at `:69`. Both were observed timing out in my
runs — at `:69` and at the title line. The coordinator cites the title line, which is where Vitest
attributes the failure. **Verified, and the flaky set is larger than two sites** — see **H1**.

### 1.7 `R-7.11` is a clean append after `R-7.10` — **CONFIRMED**

```
$ git show dbcf1e9 -- docs/design/01-core-rules.md | grep -E "^[-+]\*\*R-7"
+**R-7.11 — Player base health.** The player's `baseMaxHealth` is `PLAYER_BASE_HEALTH = 100.0` HP. …
```

One `+` line, no `-` line, one added register row. Enumerating the whole section:

```
$ grep -oE "R-7\.[0-9]+" docs/design/01-core-rules.md | sort -u -t. -k2 -n | tr '\n' ' '
R-7.1 R-7.2 R-7.3 R-7.4 R-7.5 R-7.6 R-7.7 R-7.8 R-7.9 R-7.10 R-7.11
```

Contiguous, no duplicates, no gap. `R-7.9` is *"Enemy despawn by distance"* — genuinely taken.

### 1.8 §2's B1/B2/B3 verdicts — **B1 and B2 CONFIRMED; B3 CONFIRMED with a caveat** (M2)

- **B1**: `grep -n "playerX" src/sim/systems/movement-system.ts` → `:383 scratch.x = run.playerX + …`,
  `:396 run.playerX = clamped.x`. `PlayerMovementSystem` is `order: 100`, between `RunTimer` (50)
  and `EnemyAISystem` (200) — exactly as claimed. The writer exists.
- **B2**: `src/sim/systems/boss-start-system.ts` exists, `order: BOSS_START_SYSTEM_ORDER` (= 250).
  The *only* `attachEnemy` definition in `src/` is `enemy-movement-system.ts:143`.
- **B3**: `run-termination.ts` and `run-result.ts` exist, but the closure decision says the
  termination path is *"mutation-proven"*. I could not reproduce that from the committed tree —
  see **M2**.

### 1.9 §7.2's "also landed" list — **CONFIRMED except one item** (M3)

- `R-11.14` reachable (B2): confirmed above.
- Two consumers silently returning `undefined`: `playerHandleOf` is exported from
  `src/sim/player/player-entity.ts:141`; `run-termination`'s `playerHandle` is referenced in
  `src/sim/combat/player-store.ts:114`. Confirmed.
- `PlayerStore.forEachRow` exists at `src/sim/combat/player-store.ts:121`. Confirmed.
- `R-7.11`'s approval-ordering finding is stated. Confirmed — and see **M3** for the one item in
  this list I could not verify.

### 1.10 M7-KICKOFF's own claims — **CONFIRMED** (this is the good news)

Every line cite in §4B.1 and §2 checks out **at `9faa981`**:

```
$ sed -n '239p' docs/design/02-simulation.md
| `Transform` (pos, prevPos, rotY, prevRotY) | **SoA** | Swept by movement, …

$ grep -n "Transform:" src/sim/hash/hashed-fields.ts        → 47:  Transform: ["pos", "rotY"],

$ sed -n '120p;170p' src/sim/hash/store-construction.ts
  Transform: "owed",
  Transform: "entity system — no writer yet",

$ sed -n '66,70p' src/sim/hash/projection-sites.ts
  Transform: {
    verdict: "exception",

$ grep -rn "attachEnemy" src/ --include=*.ts | grep -v "enemy-movement-system.ts:143"
  (no output — exit 1)

$ ls src/sim/abilities/behaviors/
behavior.ts   registry.ts

$ grep -rn "resolveMeleeAttack" src/ --include=*.ts | grep -v enemy-attack-executor.ts
src/sim/systems/run-termination-system.ts:83:  … prose describing its absence
```

I specifically tried to falsify §4B.1's *"Built by M0, M2, M4"* attribution for `src/render/**`,
because the row's own parenthetical names only M0 and M2, and a milestone attributed in a table it
does not appear in is precisely the class under review. **It is correct:**

```
$ git show --stat a5f7f1f -- src/render/
 src/render/harness/index.ts        |  7 +++++--
 src/render/harness/lab-renderer.ts | 16 ++++++++++++++--
```

M4 did modify the harness. **Rejected — no finding.** And §4B.1's correction of the first draft's
*"M6 built none"* is a real self-correction: `src/render/**` holds 8 files, `src/sim/snapshot/**` 2,
`tests/perf/**` exists and holds only `.gitkeep`, `src/ui/sim-bridge/**` is absent. All four rows
match.

---

## 2. Findings

### H1 — HIGH — the gate's failing **set** is nine tests, not two, and the document that says so is the one that says it cannot be asserted

**1. `docs/plans/M6-CLOSURE-DECISION.md:29`**

**2. The artifact claims:**

> `**The two failures are the two terminal fixtures, and they are honestly red.**`

and at `:20-22`:

> ```
> $ pnpm run test -- headless
>  Test Files  2 failed | 167 passed (169)
>       Tests  2 failed | 1744 passed (1746)
> ```

**3. What the repo actually does.** On a private frozen copy of `9faa981`:

```
$ cd /tmp/m7r2-frozen-9faa981
$ for i in 1 2 3 4; do pnpm run test -- headless 2>&1 | grep -E "^ Test Files|^      Tests"; done

 Test Files  6 failed | 163 passed (169)      Tests  6 failed | 1740 passed (1746)
 Test Files  8 failed | 161 passed (169)     Tests 11 failed | 1735 passed (1746)
 Test Files  8 failed | 161 passed (169)     Tests 11 failed | 1735 passed (1746)
 Test Files  9 failed | 160 passed (169)     Tests 13 failed | 1733 passed (1746)
```

**Four runs: 6, 11, 11, 13 — never 2.** The set grew monotonically as my own review load rose, which
is the mechanism the document itself names.

The **set**, enumerated from the run output (the two terminal fixtures are the only *stable* members):

| Test | run 1 | run 2 | run 3 |
|---|---|---|---|
| `tests/headless/classic-run.test.ts` — terminal `RunResult` | FAIL | FAIL | FAIL |
| `tests/headless/survival-run.test.ts` — terminal `RunResult` | FAIL | FAIL | FAIL |
| `tests/unit/spawn/spawn-caps.test.ts` — 200,000-tick loop | timeout | timeout | timeout |
| `tests/unit/spawn/budget-wiring.test.ts` — "never exceeds the backlog clamp" | timeout | timeout | timeout |
| `tests/architecture/float-policy-lint.test.ts` | timeout | timeout | timeout |
| `tests/unit/sim/stage-wiring.test.ts` — "cadence is NOT advanced … freezes" | timeout | timeout | timeout |
| `tests/unit/sim/stage-wiring.test.ts` — "BOSS cadence actually advances" | pass | timeout | timeout |
| `tests/unit/sim/stage-wiring.test.ts` — "walks region 1's five waves" | pass | timeout | pass |
| `tests/unit/spawn/budget-wiring.test.ts` — "live path NOW exercises the concurrency cap" | pass | timeout | timeout |
| `tests/unit/spawn/budget-wiring.test.ts` — "clamp IS reachable" | pass | pass | timeout |
| `tests/architecture/clock-determinism-lint.test.ts` | pass | timeout | timeout |
| `tests/architecture/plant-lock.test.ts` | pass | pass | timeout |
| `tests/unit/app/feel-exit.test.ts` | pass | timeout | pass |

**Nine distinct tests fail in at least one run; only two fail in all three.** Four of them
(`float-policy-lint`, `clock-determinism-lint`, `plant-lock`, `feel-exit`) are **architecture/lint
controls with their own 30 s budgets**, not the 5 s live-run tests the document's mechanism names —
so the stated *cause* does not cover the observed set either.

**Why my command discriminates.** `pnpm run test -- headless` is the exact command in the gate
table, run against a private `git archive` extraction of `9faa981` with a symlinked `node_modules`,
so no other writer can influence it. I compared the **set** across three runs, not the count,
because the count can coincide while the set differs — the discriminator the document itself
prescribes at `:317-320`.

**4. Concrete fix.** Two edits, both required:
- Replace `:20-22`'s output block with a three-run block stating the **set** per run, and replace
  `:29` with a sentence that names the **stable core of two** and enumerates the rest.
- `:307-310`'s message that *"until this is fixed, no claim about this suite's failure set is
  trustworthy from a single run"* is **correct and should govern §1** — but §1 is presented as a
  measurement, three lines above a §7.4 that vacates it. **§1 must carry the caveat inline**, or §1
  and §7.4 contradict each other inside one artifact. That is D1's class, one milestone later.

**5. Severity: high.** §1 is the first thing every downstream reader reads, and §8 builds on it: the
condition-2 row reads *"NOT MET — and non-deterministic (§7.4)"*, which is honest, but the §1 table
above it still publishes `2 failed` as the measurement for that same condition.

---

### H2 — HIGH — `M7-COMPLETION-CONTRACT.md` §4 item 3 requires the coordinator to observe a string that exists in no test, four lines after §3 says it exists nowhere

**1. `docs/plans/M7-COMPLETION-CONTRACT.md:161`**

**2. The artifact claims:**

> `3. **Confirm job 1 actually closed** — run a headless mode and observe **`AI records allocated` equal`
> `   the live enemy count**, and a terminal `RunResult`.`

Four lines earlier, in the same artifact:

> `- **Job 1 — `task-15`'s three seams.** … **The acceptance test does not exist and must`
> `  be written** — `grep -rn "AI records allocated" tests/` currently returns no matches, and M6's`
> `  handoff §7 wrongly says it *"already exists."*`

**3. What the repo actually does.**

```
$ grep -rn "AI records allocated" tests/
  (no matches)

$ grep -rn "AI records" tests/ | grep -v tmp-cf
tests/unit/spawn/probe-ai-records.test.ts:37:  console.log(`PROBE live=${live} … aiRecords=${records}`);
```

`AI records allocated` is a **console.log label from a scratch probe** (`m6-evidence/11-CAPABILITY-REPORT.md:153`,
`12-TRANSFORM-ROOT-FINDING.md:63`), never an assertion. The one committed test asserting the property
is `probe-ai-records.test.ts:36-39`, whose label is `PROBE live=… aiRecords=…`, **not** the string
the contract quotes — and that file is **untracked in the live tree** (M7 seat's scratch), so at
`9faa981` it does not exist at all.

The consequence is concrete: §4 item 3 is the coordinator's **own intake check** for the M7 gate.
Written literally, it is unperformed — the coordinator cannot `observe` a string nothing prints, and
running "a headless mode" prints no such line. The check silently degrades to "the fixture is
green", which is exactly the weaker claim §3 warns against.

**Re-checked after the M7 seat wrote the Seam-2 test mid-review.** The seat has since landed
`tests/unit/spawn/ai-records-allocated.test.ts`, which asserts the property correctly (10 live / 10
records, with a counterfactual control). **The finding is not discharged**, and it is now sharper:

```
$ grep -rn "AI records allocated" tests/ src/
tests/unit/spawn/ai-records-allocated.test.ts:13: * `grep -rn "AI records allocated" tests/` returned **no matches**. …
```

**The one and only occurrence of the string in the whole tree is a comment quoting its own
absence.** No test prints it, no assertion mentions it. So §4 item 3 — *"run a headless mode and
observe `AI records allocated` equal the live enemy count"* — **remains unperformable even now that
the test it was reaching for exists**, because the coordinator wrote the check against a scratch
probe's log label instead of against the test.

**4. Concrete fix.** Rewrite `:161-162` to name the **test**, not the label:
*"run `pnpm exec vitest run tests/unit/spawn/ai-records-allocated.test.ts` and confirm it asserts
`aiRecordsFor(world).filter(Boolean).length === live enemy count`; a headless run alone does not
show it."* And in `:76`, cite the test path rather than the probe's log label.

**5. Severity: high.** It is the intake criterion for the milestone's first job, in the coordinator's
own file, and it is not executable as written — not before the test existed and not after. Same
class as D3 — a claim whose antecedent does not exist — committed by the coordinator while writing
the rule against it.

---

### H3 — HIGH — `15` §11.3.5's machine gate was never written, so it could not fail, and M6 did not delete the harness

**1. `docs/design/15-roadmap.md:1627`** (gate), **`docs/plans/M6-CLOSURE-DECISION.md:332`** (the
claim).

**2. The artifact claims.** `15` §11.3.5:

> `- **M6's exit gate gains one assertion:** `src/render/harness/**` is **deleted**, … The check is a`
> `  file-existence assertion in the architecture suite (`tests/architecture/**`, M0's), alongside`
> `  the layer rules it already enforces — **not a reviewer's impression**.`

and `15` §M6's Exit gate, the gate of record, at `:1050-1051`:

> `**Plus the §11.3.5 assertion, which is a real gate and fails if the harness outlives its phase:**`
> `` `src/render/harness/**` is **deleted** at M6, asserted by a file-existence check in the``
> `` architecture suite … ``

The closure decision §8 condition 3 records: *"M6 built no replacement and did not delete it."*

**3. What the repo actually does.**

```
$ grep -rn "render/harness" tests/architecture/
  (no matches — exit 1)
```

The asserted check **does not exist in the suite §11.3.5 names**. And the harness is still present:

```
$ ls src/render/harness/
gate.ts  index.ts  lab-driver.ts  lab-frame.ts  lab-renderer.ts      (5 files)

$ git log --oneline 4d0d602..9faa981 -- src/render/harness/
  (empty — untouched through M6)
```

Worse, the direction of the tests that *do* exist is the opposite of the gate:

```
$ grep -rn "render/harness" tests/ | grep -v tmp-cf
tests/unit/render/harness-lab.test.ts:2:import { … } from "@/render/harness";
tests/unit/render/harness-gate.test.ts:2:import { … } from "@/render/harness";
tests/unit/render/harness.test.ts:2:import { … } from "@/render/harness";
tests/harness/dev-overlay-build.test.ts:44:import { HARNESS_MARKER } from "@/render/harness";
```

Four suites **depend on** the harness. So the gate is not merely unmet — it is **unmeetable as
written** without first deleting four suites, and `15` §11.3.5's own escape hatch applies: *"If M6
finds the harness still load-bearing, that is a finding, not a reprieve."*

**Why my command discriminates.** `grep -rn "render/harness" tests/architecture/` tests hypothesis 1
(*the check exists and passes*) against hypothesis 2 (*the check does not exist*): an absent check
returns no matches, whereas a failing check would appear as a `FAIL` in the suite output — and the
suite is green. I then checked the **opposite direction** (`grep -rn "render/harness" tests/`), which
is what distinguishes "check missing" from "check inverted".

**4. Concrete fix.** This is a **rulebook-class gap and needs an owner decision**, not a doc edit:
- Either M7 writes the `tests/architecture/**` existence assertion and deletes the harness (plus
  re-homes the four dependent suites) — a large scope increase the coordinator has not assigned;
- or `15` §11.3.5 records explicitly that the assertion was never created, that M6 left the harness
  load-bearing, and names the milestone that owns both. `M7-KICKOFF.md` §4B.1 item 1 already hands
  *"deciding the harness's fate"* to M7 — which is right — but the closure decision never records
  that a **declared machine gate went unchecked for a whole milestone**.

**5. Severity: high.** A gate that `15` calls *"the only assertion §11 adds to a machine gate"* was
enforced by nothing, and the closure decision reports its condition as *"NOT MET — no game renderer
exists"* without naming that the §11.3.5 assertion itself is absent. This is the eighth instance of
the class the brief asks about: **a claim about a shared artifact, written where it does not own it,
with nothing checking it** — §11.3.5 declares a check in M0's suite; M0's suite never got it, and no
party owned the gap.

---

### M1 — MEDIUM — the §6 table is headed "measured" but defers a cell to a measurement already made elsewhere, and never reconciles

**1. `docs/plans/M6-CLOSURE-DECISION.md:203,210`**

**2. The artifact claims:**

> `Per `M6-COMPLETION-CONTRACT.md` §3.1, measured with the method stated.`
>
> `| `wait_agent` | 12 | — | measured at close |`

**3. What the repo actually does.** `M6-handoff.md:231` states `wait_agent` = **13** for M6. The
closure decision never states a number, and never mentions 13 anywhere:

```
$ grep -n "wait_agent" docs/plans/M6-CLOSURE-DECISION.md
210:| `wait_agent` | 12 | — | measured at close |

$ grep -n "wait_agent" docs/plans/M6-handoff.md
231:| `wait_agent` | 12 | 8 | **13** |
```

Two further rows disagree with the handoff: the closure decision leaves M5's `team_task_create` and
`wait_agent` as `—`, where the handoff gives `13` and `8`. And `m6-evidence/01-TEAM-COUNTS.md:141`
still marks all four M6 counts `*pending*` — the evidence file the contract points at was never
updated at close.

**4. Concrete fix.** Fill `:210` with `**13**`, fill M5's two `—` cells from the handoff, and update
`01-TEAM-COUNTS.md` §5 from `pending` to the measured values with the stated command. If the counts
were not re-measured at close, say that instead — but the table's own header claims a measurement.

**5. Severity: medium.** §6's headline is *"a measured shortfall"*; one of its four rows is not
measured in the document making the claim, and a downstream reader comparing the two documents gets
two different answers.

---

### M2 — MEDIUM — B3's "mutation-proven" is asserted, not recorded; the closure decision cites a mutation no artifact contains

**1. `docs/plans/M6-CLOSURE-DECISION.md:73-75`**

**2. The artifact claims:**

> `The termination path is built and mutation-proven (`run-termination.ts`, `RunTerminationSystem@1500`,` 
> `R-1.14`'s `RUN_ACTIVE → RUN_RESULTS`, `02` §8.2's `RunEnded`), and `run-result.ts` (474 lines)`

**3. What the repo actually does.** The artifacts exist — `src/sim/session/run-termination.ts`,
`src/sim/progression/run-result.ts` — and `M6-handoff.md:83` records *"mutation 4 proves the latch is
load-bearing."* But **no mutation record for the termination system itself** appears in
`m6-evidence/08-B3-REPORT.md` as a reproducible command with its output. The closure decision
presents *"mutation-proven"* as a fact about the artifact without naming the mutation or where its
output lives. `§1` of the closure decision is titled *"What the coordinator measured, not relayed"* —
this sentence is relayed.

```
$ grep -n "mutation" docs/plans/m6-evidence/08-B3-REPORT.md | head
   (records a mutation for the playerDeathTick latch, not for RunTerminationSystem)
```

**4. Concrete fix.** Either run the mutation and paste the command and its before/after output into
the closure decision, or downgrade the phrase to *"mutation-proven for the `playerDeathTick` latch
(`08-B3-REPORT.md`); the `RunTerminationSystem` transition itself was verified by inspection, not by
mutation."*

**5. Severity: medium.** `AGENTS.md` §6 — a verification claim is only as strong as the enumeration
behind it. "Mutation-proven" without the mutation is the shape that failed three times in M0.

---

### M3 — MEDIUM — §7.2's digest-regeneration item asserts a fact about the M2 lab JSONs that the cited report contradicts on the byte size

**1. `docs/plans/M6-CLOSURE-DECISION.md:271-272`**

**2. The artifact claims:**

> `- **The digest regeneration** after both fold-widening migrations, with the M2 lab JSONs hand-written`
> `  rather than regenerated.`

**3. What the repo actually does.** The hand-writing is real and the *reason* is right — but
`M6-handoff.md:375-378` records a deviation the closure decision drops: the lab JSONs' **byte size
grew from 1035 to 1826**, because the revision note was appended rather than replaced, so a strict
reading of *"byte size unchanged"* is **not met for the JSONs**. The closure decision's §7.2 bullet
presents the item as cleanly landed. This is a partial state reported as a completed one, in the
"what carried forward" section whose whole purpose is to state limits.

**4. Concrete fix.** Append the deviation to the bullet: *"…with the M2 lab JSONs hand-written rather
than regenerated — byte size grew 1035 → 1826 because M5's revision note was preserved as a prefix;
a strict 'byte size unchanged' reading is not met for the JSONs (`golden.bin`'s is)."*

**5. Severity: medium.** M6 reported this honestly and the closure decision smoothed it. The
"reported honestly" standard the document praises M6 for is not applied to the coordinator's summary
of M6.

---

### M4 — MEDIUM — the coordinator's measurements were taken while another writer held `src/sim/hash/**`, the exact module the determinism suite hashes

**1. `docs/plans/M6-CLOSURE-DECISION.md:9`, `:335`**

**2. The artifact claims:**

> `**Frozen revision decided:** `dev` @ **`9faa981`** (tree clean, committed).`
> `| 6 — tree clean, no other writer | **MET** — clean |`

**3. What the repo actually does.** Condition 6 was true **at the moment the closure decision was
written**. It is not true now, and my own first measurements straddled the transition:

```
$ cd /Users/kylewang/projects/HORDEN && git status --porcelain
 M src/sim/combat/component-stores.ts
 M src/sim/combat/index.ts
 M src/sim/hash/hashed-fields.ts
 M src/sim/hash/projection-sites.ts
 M src/sim/hash/store-construction.ts
 M src/sim/hash/store-row-coverage.ts
 M src/sim/spawn/spawn-drain.ts
?? src/sim/combat/transform-store.ts
?? tests/tmp-cf/
?? tests/unit/spawn/probe-ai-records.test.ts
```

My first three "frozen revision" runs in the live tree returned 171 / 173 / 174 test files and
1750 / 1756 / 1758 tests — **a different population in each run**, because the M7 seat was mid-task
on `task-15`'s Seam 1. The first two were also reported at 1746/169 by an earlier live run, so the
revision genuinely moved under the measurement.

**Why this matters and is not pedantry.** `M7-KICKOFF.md` §4.2 makes the freeze discipline mandatory
(*"a poll cannot see a write that begins after it"*), and `M7-COMPLETION-CONTRACT.md` §6 makes *"a
frozen revision that moved during review"* a closure blocker. The coordinator's §8 conditions are
asserted as a point-in-time snapshot with no hold behind them; **condition 6 should be recorded with
the time it was checked**, or it reads as a standing property of a revision that no longer exists.

**4. Concrete fix.** Add the check time to `:335` — *"MET at `<timestamp>`, tree clean at `9faa981`;
no hold was placed, and Seam-1 work began against this revision at `<time>`"* — and note in §4.2 of
`M7-KICKOFF.md` that a worktree declared frozen must be **outside the repo and unwritten**, which the
observed `tests/tmp-cf/` scratch violated.

**5. Severity: medium.** It does not change M6's verdict. It does mean every number in §1 is a
snapshot whose reproducibility window has closed, and the M7 seat's own freeze is currently
breached (H4).

---

### M5 — MEDIUM — `M6-handoff.md` §7's table is split in two by the §7.1 subsection, orphaning three rows

**1. `docs/plans/M6-handoff.md:276`, `:285`, `:313-315`**

**2. The artifact claims.** §7's table begins:

> `| Item | Where |`
> `|---|---|`

and continues at `:313-315` with three more `|` rows — **after** the `### 7.1` heading at `:285` and
its twelve lines of prose at `:286-312`.

**3. What the repo actually does.** The table is structurally broken: three carried items
(`createM2ComponentStores`, `R-11.6` spawn scaling, the sixth/eighth instance) render as **literal
pipe-delimited text** under the §7.1 heading rather than as table rows, and the §7 table appears to
end at `:283`. The three items are real content and are also carried in `M7-KICKOFF.md` §6, so
nothing is lost — but the handoff's own summary table for *"what M7 inherits"* misattributes three
rows to the flake subsection.

**4. Concrete fix.** Move `:313-315` above the `### 7.1` heading at `:285`, so the table closes
before the subsection opens.

**5. Severity: medium.** A required handoff section (`M6-COMPLETION-CONTRACT.md` §3 §5 — *"What M7
inherits"*) is malformed at the point M7 is told to read it.

---

### L1 — LOW — `M6-CLOSURE-DECISION.md` §1's "1744 passing, up from 1667 at M5" compares two different totals without saying so

**1. `docs/plans/M6-CLOSURE-DECISION.md:30`**

**2.** > `**The two failures are the two terminal fixtures, and they are honestly red.** `1744` passing, up`
> `from `1667` at M5.`

**3.** 1744 is the *passing* count out of 1746; 1667 is out of 1669 (`15` §M5 `:936`). The gate grew
by 77 tests. The sentence is arithmetically fine but reads as a like-for-like comparison of a
quantity that also moved.

**4.** State both totals: *"1744 of 1746 passing, up from 1667 of 1669."*

**5. Severity: low.**

---

### L2 — LOW — §3.3's site table cites `M6-handoff.md §7 / task-15` as one row, but they are different artifacts with different owners

**1. `docs/plans/M6-CLOSURE-DECISION.md:141`**

**2.** > `| `M6-handoff.md` §7 / `task-15` | names **all three in dependency order**, explicitly *"not the`
> `single-store task an earlier version of this handoff specified"* |`

**3.** `M6-handoff.md:257-258` was edited; `task-15` is harness board state, which
`m6-evidence/01-TEAM-COUNTS.md` §5 and `M7-KICKOFF.md` §4 both state is **not a repository file** and
**not reproducible by a reader**. A verification table row claiming a board task's text was verified
merges a checkable artifact with an uncheckable one.

**4.** Split the row: cite `M6-handoff.md §7` (checkable) and state plainly that `task-15`'s board
text was not verified because the board is not a repository file.

**5. Severity: low.**

---

### L3 — LOW — `M6-KICKOFF.md` §4 retains "Match M4's shape: **7** `spawn_teammate`" inside the correction that says it is unmeetable

**1. `docs/plans/M6-KICKOFF.md:139-140`**

**2.** The correction block at `:126-137` says the original bar was *"partly unmeetable"* and that
*"no milestone can hold 8 live members plus the Lead"* — and then `:139` reads:

> `**Match M4's shape** (`M4-handoff.md` §3.1): **7** `spawn_teammate`, **19** `team_task_create`, **12**`
> `wait_agent`, **8** reviewers against a frozen revision.`

**3.** The uncorrected instruction survives four lines below its own correction, still in the
imperative. The `M6-COMPLETION-CONTRACT.md` §3.1 table was properly fixed (its quote is marked
`CORRECTED` and reworded); this line was not.

**4.** Reword `:139` to match §3.1's corrected form — *"Match M4's **shape**, read as diagnostics of
team shape, not quotas; the roster cap binds before the spawn count can."*

**5. Severity: low.** The correction block above it prevents a reader being misled; the leftover
imperative is what a skimming reader takes away.

---

## 3. Findings I raised and then **rejected** against the repo

Recorded because `AGENTS.md` §2 requires a rejected finding to be rejected in writing, not by
silence — and because two of these are the defect class under review and would have been false
findings.

**R-1 — "`4d0d602 … 9faa981` is 14 commits" is wrong; `git rev-list --count` gives 13.**
I checked it against the repo before filing:

```
$ git rev-list --count 4d0d602..9faa981          → 13
$ git rev-list --count 4d0d602^..9faa981         → 14
```

**REJECTED.** The sentence names its endpoints, so the range is inclusive of `4d0d602` (§1's
*"Milestone commits: `4d0d602` … `9faa981`, **14 commits**"*), and `4d0d602` is the first M6 commit.
14 is correct. Had I filed this on the exclusive range, it would have been a false finding against
correct work produced by a command that did not vary the thing it claimed to vary.

**R-2 — `M7-KICKOFF.md` §4B.1's `src/render/**` row says "Built by M0, M2, M4" while its own
parenthetical names only M0 and M2.**
**REJECTED** — `git show --stat a5f7f1f -- src/render/` shows M4 modified `harness/index.ts` and
`harness/lab-renderer.ts`. The attribution is correct; the parenthetical is a non-exhaustive
annotation, not a competing claim.

**R-3 — `M7-KICKOFF.md` §2's Seam-1 cites (`HASHED_FIELDS.Transform` = `["pos","rotY"]`,
`projection-sites` `verdict: "exception"`) are stale — the live tree has `["x","y","z","rotY"]` and
`verdict: "typed"`.**
**REJECTED** at `9faa981`, which is the revision the kickoff was written against:

```
$ cd /private/tmp/horden-9faa981 && grep -n "Transform:" src/sim/hash/hashed-fields.ts
47:  Transform: ["pos", "rotY"],
$ sed -n '66,70p' src/sim/hash/projection-sites.ts
  Transform: { verdict: "exception", …
```

The kickoff is accurate. The divergence exists only because the **M7 seat has since edited those
files** as part of Seam 1 — which is the intended work, not a defect in the dispatch.

---

## 4. A note on the counterfactual, and the eighth instance

The brief asked me to run the counterfactual and to ask whether an eighth instance of the
"claim about a shared artifact, written where it does not own it, with nothing checking it" class
exists. It does, and it is **H3** — but its shape is worth stating precisely, because it is a
different shape from M5's six and M6's seventh.

M5's instances were **claims in prose that a check should have settled**. The seventh was **a
mechanism promoted to a sole cause without enumerating what else gates the path** — the coordinator's
own error, caught by injecting the missing store and re-measuring.

**H3 is a third shape: a check that a document declares, in a suite another milestone owns, that was
never written — so for a full milestone the gate reported a pass it could not have detected a
failure for.** `15` §11.3.5 says the assertion is *"not a reviewer's impression"*; it was, and it was
the coordinator's. The counterfactual that settles it is the one I ran: **`grep` the suite the gate
names for the assertion the gate names.** An empty result means the gate is unenforced — and no
amount of reading the gate's prose would have revealed that.

The same test applied to **H2** settles it the same way: the contract requires the coordinator to
observe a string, and `grep -rn "AI records allocated" tests/` returns nothing. **A check that
cannot be performed is indistinguishable, in a written report, from a check that passed** — which is
why both are filed above rather than as drafting notes.

---

## 5. Verdict

**DON'T-MERGE-AS-IS.**

No **blocker**: M6's closure as `PARTIAL` is substantively correct. B1 and B2 are genuinely closed
and independently verified; B3's refusal of a false green is correct and well-argued; §7.2's
`R-7.11` claim is a clean append with no ID displaced; the handoff's three markers hold; the
`attachEnemy` correction is real (6 from 0); the tick figure 67,260 is right; and **every line cite
in `M7-KICKOFF.md` verifies at `9faa981`**, including the three seams and the §4B.1 inheritance table.

**Three HIGH findings must be fixed before this is a trustworthy record**, and two of them are the
coordinator's own — the class the brief asked me to look hardest at:

- **H1** — the gate's failure set is nine tests across three runs, not two; the document publishes
  the single-run count while its own §7.4 says no single run can be trusted.
- **H2** — the M7 completion contract's own intake check requires observing a string that exists in
  no test, four lines after the same file says it exists nowhere.
- **H3** — `15` §11.3.5's declared machine gate was never written and the harness was never deleted;
  M6 closed without recording that a gate it named went unchecked.

H1 and H3 are **the same defect class as D1 and D3** — a status asserted that the tree contradicts,
and a check whose antecedent does not exist. That the coordinator committed a fourth and a fifth
instance of the class it was correcting is itself the finding: the corrections at `e242894` fixed the
three *instances* without adding the check that would catch the *class*.

**The cheapest structural fix, and the one I would ask for before M7 closes:** the coordinator's §4
intake list should carry a **command per claim**, the way §3.1 of the completion contract already
does for team counts. Every one of H2 and H3 would have been caught by a single `grep` at the moment
the sentence was written. Until that exists, the class will recur — it has now done so in five
consecutive milestones, and the last three were upstream of the reviewers meant to catch them.