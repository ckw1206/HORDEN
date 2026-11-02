# M7.5 — review dispatch log

**Purpose.** `M7.5-COMPLETION-CONTRACT.md` §3 requires the rounds to be **counted and the count
justified**, naming which reviewers ran against which frozen revision on which narrow slice. This
file is the committed record; the shared task board is per-session state and is not evidence.

**Method** (`M7.5-KICKOFF.md` §4): reviewers are **batched against one frozen revision**, each on a
**narrow slice** — one file set, or one adversarial question — rather than one reviewer reading
everything. Each receives **exactly three inputs**: the artifact, the rule IDs, the acceptance
criteria. **No reviewer has seen the author's rationale, report or self-assessment.**

## Rosters and measured counts

| Measure | Count |
|---|---|
| `spawn_teammate` calls | 5 (3 authors + 2 reviewers) |
| Roster size at peak | **5** (cap is 8 ever-created) |
| `team_task_create` calls | 3 |
| Reviewers dispatched | 2, in one batch against one frozen revision |
| Spawns refused | 0 |

**The roster is 5 of a possible 8.** M5 measured the cap by hitting it (two refusals); M6 recorded
a *"shortfall"* against a bar the cap made unreachable. **Neither applies here** — this milestone
has no shortfall to report, and no number above is invented.

## Freeze

Per-file SHA-256 at dispatch for the reviewed artifacts is in
`review-freeze-job2-job3.txt`. **A freeze verified once is not a freeze held**; the rule is
re-checked at report time.

## Round 1 — the batch (against `a6dc76b` + the authored working tree)

| Reviewer | Slice | The one adversarial question | Artifact under review |
|---|---|---|---|
| `r1-job2-guard-review` | `tests/unit/combat/store-class-guard.test.ts` + its evidence doc | Does it bite in **both directions on every costume it claims**, and is its stated boundary sound? Specifically: **do its controls share a run and an instrument with the assertions they protect, or does it repeat the predecessor's mistake in a new shape?** | 359-line test, 391-line doc |
| `r2-job3-deletion-review` | the 8-file `hotPathAllocs` deletion diff + its evidence doc | Is the deletion **complete and honest** — dangling references, silently lost enforcement, a false claim of coverage? | `git diff` of 8 files, 402-line doc |

**Why two and not more.** `AGENTS.md` §9: *"A review round ends when a round produces no blocker
and no high finding."* **Disposition, not exhaustion.** Two reviewers on two disjoint slices cover
the two complete jobs; Job 1 is still in flight and is not reviewable yet. **Adding reviewers to a
slice that has no open question is the round-count inflation this milestone is correcting.**

**A note on Job 1's review.** It is deliberately **not** in this batch: its work is not frozen
(the author is still measuring why region 2's Guardian never dies). **Reviewing a moving artifact
produces findings against a revision that no longer exists** — the stale-handoff failure mode
(`M7.5-COMPLETION-CONTRACT.md` §6). It gets its own round once frozen, and no reviewer is asked to
look at it before then.

## Coordinator's own verification (not delegated)

`M7.5-COMPLETION-CONTRACT.md` §4.5: *"Run the counterfactual on G2's guard personally. **Do not
accept a guard on its author's word.**"* Done by `lead` in `/tmp/lead-cf`, before the review batch
was dispatched:

| Step | Result |
|---|---|
| `store-class-guard.test.ts` on the tree | **6 passed (6)** |
| read half of `writeTarget` reverted to the allocating `get()` shape | **RED** — `expected { afterFirst: 1, delta: 2 } to equal { afterFirst: 0, delta: 0 }` at `:173` |
| restored | **6 passed (6)** |

**This is the acceptance criterion round 7's F2 said was unmet, and it is now met — verified by the
coordinator, not relayed.**

## A failed review round, recorded honestly

**The first batch produced no reports.** Both `r1-job2-guard-review` and `r2-job3-deletion-review`
terminated before writing their artifacts. `ls docs/plans/M7.5-review-*.md` → **no such file.**

**This is `AGENTS.md` §6's own warning executing on this milestone:** *"A stalled or truncated worker
is a failed worker, whatever status it returned."* Their closing messages showed real analysis in
progress — one had reached *"Costume 4 passes §4's body-deletion bar"* — and none of it survives,
because **a review that exists only in a closing message is a self-report, not evidence.**

**The fix was scope, not effort.** The second batch (`r3-job3-deletion-verify`,
`r4-job2-guard-verify`) is dispatched with **four named checks each and an explicit instruction to
finish**, rather than an open-ended interrogation of the whole artifact. **The lesson matches §4's
own:** reviewers work best on a **narrow slice** — *"one file set, or one adversarial question"* —
and the first batch asked two broad questions inside a single turn each.

**Nothing from the failed round is carried forward as a finding.** No verdict, no severity, no
inference from a truncated message. The rounds are numbered by the artifact on disk, and there are
zero so far.

## Corrected roster count

| Measure | Count |
|---|---|
| `spawn_teammate` calls | 7 |
| Roster size at peak | **7** (cap 8 ever-created) |
| Spawns refused | 0 |
| **Reviewers dispatched, reports produced** | **2 dispatched, 0 produced; 2 re-dispatched** |

**Seven of eight slots are used — one remains.** This is a real constraint on the remaining work:
**further reviewers must be re-tasked from existing members rather than spawned**, per
`M7.5-KICKOFF.md` §4 (*"re-task an existing member rather than attempting a spawn that will be
refused"*). It is recorded here as a measured count, not a shortfall against a target.

---

## Round 1 (re-dispatched) — `r4-job2-guard-verify`: verdict DON'T MERGE AS-IS

**Report on disk:** `docs/plans/M7.5-review-job2-guard.md` — **404 lines** (`wc -l`).
**Slice:** the Job 2 class guard. **Frozen revision:** `a6dc76b` + the authored tree.
**Findings:** 2 HIGH (F1, F2), 1 MEDIUM (F3), 3 LOW (F4, F5, and the count/exclusion checks which
**passed**). **No BLOCKER.**

### Adjudicated by `lead` against the code — not relayed

`AGENTS.md` §2 requires every finding be verified on **both** halves: the line cited *and* the
consequence claimed.

| Finding | Verdict | The evidence |
|---|---|---|
| **F2** — the instrument cannot see the production read path | **UPHELD** | `writeTarget` calls the **wrapper** (`targeting-system.ts:221` `has`, `:222-223` `field`, `:228` `setTarget`); the guard instruments the **inner** `SoAStore` (`:151`). `TargetStore.field` delegates to `inner.getField` (`target-store.ts:101-103`), **not** `inner.get`. Measured by `lead` on the production sequence: `{"get":0,"getField":1,"has":2,"setField":2}` — **`inner.get` is called 0 times.** The `:173` RED fires only because `TargetStore.get` (unused by `writeTarget`) delegates to `inner.get`: `TargetStore.get(0) -> inner.get hits = 1`. |
| **F1** — costume 3's control is decorative | **UPHELD** | The "control" at `:169` plants nothing; `delta` is redundant beside `afterFirst`. Costume 4 (`:205`, planting 10 allocations at `:245-249`) is the model. |
| **Count 131 / 42** | **AGREES** | Verified three independent ways by the reviewer; `$NF` is the correct field index. |
| **Exclusions stated inside the test** | **PASSES** | `:44-63`, incl. the M2 carry with blame `85b3820` and `Velocity` asserted absent at `:299-303`. Criterion (c) met. |

**A finding is upheld in writing, not accepted silently** — and it is upheld because it was
*measured*, not because a reviewer asserted it.

### The fix round

Dispatched **back to the author** (`w2-job2-class-guard`), which is correct under §2: *"Fix rounds go
back to a fresh worker"* governs the **reviewer**, and this round's reviewer **was** fresh. The
author is the right party to repair its own artifact, with specific actionable feedback (file, line,
why, what good looks like).

**Roster note:** 7 of 8 slots are used. **No new member was spawned for the fix** — per
`M7.5-KICKOFF.md` §4 (*"re-task an existing member rather than attempting a spawn that will be
refused"*). The fix round re-tasks the existing author.

**`lead`'s independent probe was run in a temporary file inside the shared tree and deleted
immediately** (`tests/unit/combat/_leadf2probe.test.ts`); `git status` confirms it is gone. The
reviewers' rule about private exports applies to *their* long-running counterfactuals; a 3 ms spy
that never mutates a production file is safe, and the cleanup is verified rather than asserted.

---

## Round 2 — the fix round, and `lead`'s §4.5 re-run

**Reviewer:** `r4-job2-guard-verify` (round 1) → **verdict DON'T MERGE AS-IS**, 2 HIGH.
**Fix authored by:** `w2-job2-class-guard` (the original author — correct under §2, since *"fix rounds
go back to a fresh worker"* governs the reviewer, and this round's reviewer **was** fresh).
**Frozen revision:** `a6dc76b` + the authored tree. Guard file hash at freeze:
`f05e951145ed3ed8b2a340f3df9fa2138589ffb026f82c4d24a7b313ce87c40c`.

### What changed (revision 2)

| Finding | Verdict | The fix |
|---|---|---|
| **F2** (high) — instrument on the wrong object | **UPHELD, FIXED** | The spy moved from the **inner** `SoAStore` to the **wrapper** `TargetStore` — the object `writeTarget` actually reaches (`store-class-guard.test.ts:149`). |
| **F1** (high) — decorative control | **UPHELD, FIXED** | The control now **plants** a known allocating call through the same wrapper in the same run, copying costume 4. |
| **F3** (medium) — unstated coupling | **FIXED** | Stated inside the test at `:271`. |
| **F4** (low) — dead identity pin | **FIXED** | Pin moved ahead of the size check; the failure now names the missing store (`:353-359`). |
| **F5** (low) — doc quoted its own size | **FIXED** | The doc now states the command, not a number. |

### `lead`'s personal re-run (contract §4.5 — *"Do not accept a guard on its author's word"*)

Run in a private export, not the shared tree.

| Step | Command / result |
|---|---|
| GREEN baseline | `6 passed (6)` |
| **Read half of `writeTarget` reverted** by `lead` to the allocating `get()` shape | **RED** — `AssertionError: expected 4 to be +0` at `store-class-guard.test.ts:235`, on costume 3, *"the production call site allocates nothing"* |
| Restored | **GREEN** `6 passed (6)` |
| **Write half of `setTarget` reverted** to update-only (the N1 shape) | **RED on two tests** — costume 2 `expected false to be true`, **plus** the coupled costume 3 that F3 now documents |
| Independent-export control | The guard passes 6/6 in an export built from the **full current tree** (including W3's uncommitted Job 3 deletion), so the guard does not depend on that change. |

**My count is 4 where W2 reported 3 — and both are right.** The registered system drains a queued
request *plus* what other systems enqueue, so the absolute count varies with the run; **the metric
that matters is that the counter now observes the allocating read made by `writeTarget` itself**,
which is what F2 required. W2 found and documented this same discrepancy while fixing.

**A note on the export's basis, disclosed rather than glossed:** my first export was built from
`git archive HEAD`, which predates W3's **uncommitted** Job 3 deletion. I checked the consequence
rather than assuming it: the diff between export and tree in `targeting-system.ts` is **five comment
lines only**, and the `writeTarget` function body is **byte-identical** (verified by comment-stripped
comparison). The guard was then re-run GREEN against the full current tree. **So the counterfactual
was valid, and I verified that rather than asserting it.**

### Round status

**No blocker, and the two HIGHs are fixed and re-verified by the coordinator.** Per `AGENTS.md` §9 —
*"A review round ends when a round produces no blocker and no high finding"* — **this slice's round
closes on disposition**, with F3/F4/F5 fixed and nothing outstanding by silence.

---

## Final roster — 8 of 8 slots used (cap reached)

| # | Member | Role | Outcome |
|---|---|---|---|
| 1 | `lead` | coordinator | — |
| 2 | `w1-job1-terminal-run` | author, Job 1 | **stalled mid-flight** after measuring the causal chain; its measurements survive on disk, its Option A edit did not land |
| 3 | `w2-job2-class-guard` | author, Job 2 | complete; revision 2 after one fix round |
| 4 | `w3-job3-hotpathallocs` | author, Job 3 | complete |
| 5 | `r1-job2-guard-review` | reviewer, Job 2 | **failed — wrote no report** |
| 6 | `r2-job3-deletion-review` | reviewer, Job 3 | **failed — wrote no report** |
| 7 | `r3-job3-deletion-verify` | reviewer, Job 3 | **complete** — verdict MERGE; found the incomplete A9 enumeration |
| 8 | `r4-job2-guard-verify` | reviewer, Job 2 | **complete** — verdict DON'T MERGE; 2 HIGH, both upheld |
| 9 | `w4-job1-finish` | author, Job 1 (completion) | agent created and running |

**CORRECTION, recorded because the first version of this table was wrong.** I wrote that
`w4-job1-finish` was **refused at the cap**, and then verified instead of assuming: `list_agents`
shows **9 members — `lead` plus 8 teammates — and `w4-job1-finish` running.** **M5's
`Team member limit 8 reached` therefore counts teammates, not teammates-plus-lead**, or it measures
a different limit than this session hit. **The claim is corrected in place rather than deleted**, and
it is a small instance of this milestone's own defect class: I asserted a fact about the harness from
a document rather than measuring the harness.

**Measured counts, not targets:** `spawn_teammate` calls **8**; **roster size at peak 8 teammates**
(9 including `lead`); **spawns refused 0**. **Two of the 8 teammates produced no review report**
(`r1`, `r2`) — that is the honest cost of the failed first batch, and it is why the count is
reported as "8 teammates, 2 of which wrote nothing" rather than as "8 reviewers".

## Job 1's completion — assigned to a fresh worker, `w4-job1-finish`

**Writer:** `w4-job1-finish` (fresh member, spawned for this). **No coordinator-held keyboard.**
**Write scope:** `tests/headless/**`, `tests/harness/**`, `docs/evidence/M7.5/**`.
**Not in scope:** any `src/**` production change, `docs/design/**` (the amendment is already landed),
`tests/unit/**` (W2's), `src/core/perf/**` (W3's).

**Its brief, recorded before it started:** apply the owner's Option A ruling — point BOTH terminal
fixtures at a declared creature — then re-measure the resulting stop, then produce the B1/B2/B3
disposition table with raw output. It was handed the measured causal chain
(`docs/evidence/M7.5/JOB1-CAUSAL-CHAIN.md`) and told **not** to re-litigate the three links, and
**not** to chase W1's self-refuted boss-`Health` finding as a fix.

**Independence:** Job 1's original author (W1) stalled without landing its edit, so the completion is
authored by `w4` — **a fresh member that did not write the original**. Its evidence is a re-runnable
observable (`classic-run.test.ts`'s measured block), and it will be reviewed by a member that did
not write it.


---

## Round 3 — Job 1's review, re-tasked under the cap

**`spawn_teammate` was REFUSED: `"Team member limit 8 reached"`.** So the Job 1 review is re-tasked to
**`r4-job2-guard-verify`** — an existing member, per `M7.5-KICKOFF.md` §4: *"re-task an existing
member rather than attempting a spawn that will be refused."*

**Roster at this point: 9 members — `lead` plus 8 teammates. Spawns refused: 1 (Job 1's reviewer).**

**Why `r4`.** It authored the strongest review on this milestone: it found and **proved** both HIGH
findings on the Job 2 guard, and it **caught and redid its own invalid probe** (a duplicate object key
that made a perturbation meaningless) before reporting. Its Job 2 round is closed with both HIGHs
fixed and re-verified.

**Independence, stated because re-tasking a reviewer is a real weakening.** `r4` reviewed a
**different artifact** (the Job 2 guard) and has never seen Job 1's author's rationale. The Job 1
artifact is new to it. **But it is not a fresh session in the sense §2 means by "fresh"** — it has
prior context from this milestone. That is a genuine reduction in independence, **forced by the
roster cap**, and it is recorded rather than glossed.

**The specific reason this independence matters here:** the artifact under review **corrects the
coordinator's own published causal chain**, and **the coordinator authored that chain**. The
coordinator's own reproduction of link 3's refutation (`firstTargetTick=666`,
`ticksWithTarget=11335`) is **not independent evidence of its own document** — and it is stated as
such in the dispatch. `r4` is the check on it.

---

## Round 3 disposition — Job 1's review, every finding settled

**Reviewer:** `r4-job2-guard-verify` (re-tasked under the cap). **Report:**
`docs/plans/M7.5-review-job1-evidence.md`, **359 lines**. **Verdict: G1's NOT-MET disposition is
CORRECTLY ESTABLISHED — no blocker, no high finding.**

### Findings — all four adjudicated against the code/text, none left by silence

| # | Sev | Finding | Disposition |
|---|---|---|---|
| **F1** | medium | `JOB1-CAUSAL-CHAIN.md` said *"Two independent measurements, same numbers"* — but both runs share the **same seed, fixture and tape**, so the agreement is a **determinism check, not independent replication**. | **UPHELD, FIXED.** The reviewer is right and this is a finding against **the coordinator's own document**. Rewritten to *"one configuration, reproduced three times"*, with a dated correction note stating plainly that **no second seed was run** and that this correction does not claim one was. **The refutation stands** — the numbers reproduce and the source path is verified — but the characterisation was stronger than the experiment. |
| **F2** | low | Citation drift: `startBossEncounter` cited as `boss-system.ts:301-320` in one doc, `:302` in the other; `targeting-side.ts` ranges differ between docs. | **PARTIALLY UPHELD, FIXED.** Measured against source: `startBossEncounter` is **`:302-320`** (the `:301-320` citation was off by one — corrected). The `targeting-side.ts` ranges are **both correct** — `targetHandleFor` is `:135` and `slotHasTarget` is `:150-152`; they name **different functions**, so this half is **rejected in writing**: the two citations do not disagree, they answer different questions. |
| **F3** | low | `input-tape.ts` claims *"one `Math.sqrt` for the arrival test"*, understating its own conformance. | **UPHELD, FIXED — and the finding is stronger than stated.** All **three** `Math.` tokens in the file are **inside comments**; the arrival test is a squared compare (`dx*dx + dz*dz <= arrivalSq`), so **not one `Math.*` call is executed**. The docstring now says so and records the correction. |
| **F4** | low | `JOB1-OPTION-A-AND-THE-STOP.md:5` called `JOB1-CAUSAL-CHAIN.md` "127 lines"; it is 208. | **UPHELD, FIXED.** The line count is **removed rather than updated** — a document quoting its sibling's size is quoting a number the next edit invalidates, which is this milestone's named hazard. It now says why. |

### The reviewer's own reproduced numbers

`firstTargetTick=666 ticksWithTarget=11335` — matching W4 and the coordinator **to the digit**, on
its own third independent run. **Link 4 reproduced at 60,000 ticks:** handle **253**, `enemyRow=false`,
`transformRow=false`, `healthRow=NO-ROW`, `isAlive=true`, FSM health frozen at `6844.375000000001`
across 20,000 further ticks.

**Handle question RESOLVED: 253 is correct at this revision.** 251 carries a live healthy *enemy* row
(dense live rows at 249–252, unoccupied 254–255), exactly as the Job 1 artifact predicted. The
disagreement was a sampling-point difference; **the artifact declined to smooth it over and flagged
it instead, which is the right §6 call** — and the reviewer confirmed which side was right.

**CHECK 4 PASS on all three:** `input-tape.ts` has no RNG, no clock, no mutable state of its own, and
no executed `Math.*`; `control-tape.test.ts` is a genuine two-directional control with the tape as the
only varied axis and expected values that cannot coincide (`===0` vs `>0` AND `>=89`); the fixture diff
is **6 insertions / 6 deletions of string literals**, no assertion weakened, no budget relaxed, no cap
raised, no `CREATURE_LOADOUT` row added (§10 clean).

### Round status

**No blocker, no high finding — the round closes on disposition per §9.** All four findings are
**fixed, or rejected in writing with the quoted line and the counter-argument.** Nothing is
outstanding by silence.

**Two honest limitations the reviewer named and I do not smooth over:** regions 3+ and the final boss
are **unmeasured** (it drove to 60,000 and the run is still in `GATE_ENCOUNTER`), and **link 4's
*sufficiency* is not shown** — only its necessity, which is exactly what the artifact claims. Closing
link 4 requires a production change (`src/sim/boss/**`) that **no worker had in scope**.
