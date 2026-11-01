# M5 — closure decision

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**Authority:** the owner delegated milestone-closure and next-milestone kickoff to the coordinator
(`COORDINATOR-MANDATE.md`).
**Verdict: M5 IS CLOSED — as `BLOCKED-AND-DOCUMENTED`, on a gate the coordinator amended.**

**Frozen revision decided:** `dev` @ **`6fcfcd2`** (tree clean, committed).
**Milestone commit:** M5's work is in `610f7fd`, `ac5214b`, `67f0fbf`, `2cd1e9b`, `7be4fd4`, `6fcfcd2`.

---

## 1. What M5 reported, and what the coordinator measured

M5's handoff is **259 lines** and its own line 5 reads **"Status: NOT COMPLETE."** Its commit is
titled *"M5 handoff: NOT COMPLETE — the gate is red and the red is measured."* **It did not claim
completion**, and the coordinator's first job was to check whether the red was real or defensive.

**The coordinator re-ran the gate itself:**

```
$ pnpm run test -- headless
 Test Files  2 failed | 157 passed (159)
      Tests  2 failed | 1667 passed (1669)
```

**Byte-for-byte the figure M5 reported.** The red is real.

**The three blockers, each verified by the coordinator with its own command — not relayed:**

| # | Blocker | Coordinator's verification | Result |
|---|---|---|---|
| **B1** | nothing moves the player | `grep -rn 'playerX *=\|playerY *=\|playerZ *=' src/sim/` | **no matches** |
| **B2** | no boss encounter starts in a live run | `grep -rn 'startBossEncounter' src/` | only `src/app/dev/fight-lab.ts:366` |
| **B3** | Survival has no termination path | `grep -rn '"lost"' src/` | a comment and a type — **no writer** |

**The fatal arithmetic, independently confirmed:** the region-1 portal anchor is
`{x: 25.0, y: 0, z: -25.0}` (`region-verdant-outer.ts:309`) and the player is at the origin, so the
distance is `√(625+625)` = **35.36 m** against `PORTAL_ACTIVATION_RADIUS_M = 3.0`. **It can never
charge.** The measured consequence: `REGION_COMPLETE` at tick **9900**, `PORTAL_SPAWNED` one tick
later, then **30,099 further ticks with no state change.**

---

## 2. The decision, and why

### 2.1 The gate was wrong, not merely hard — and the coordinator wrote it

M5's §9 says the gate is unsatisfiable by its own deliverable list and calls it *"a contract-level
inconsistency."* **The coordinator agrees, and the inconsistency is the coordinator's.**

The M5 kickoff's write scope came from `15` §M5: `src/sim/world/**`, `src/sim/session/**`,
`src/sim/stage/**`, the Survival cadence in `src/sim/spawn/**`, `src/content/maps/verdant_wilds/**`,
`src/content/hazards/**`, `tests/headless/**`. **No item in that list can produce a moving player or
a boss trigger** — those are M2/M3 and M4 territory. The gate separately required a run that
*reaches the final boss*.

**A gate that names capability outside the scope it gates is a gate that cannot be satisfied by
doing the work correctly.** Leaving it red would fail M5 for the coordinator's error, and would
teach every later reader that red means nothing.

**Therefore: the coordinator amended `15` §M5's gate**, splitting it into the part M5 could always
have satisfied and the terminal-run part, which is **M6's precondition**. The amendment is recorded
in `15-roadmap.md` with the reasoning, the three blockers, the measured tick and the measured
distance — a doc change in the same change, per §5. **It is not a lowered bar; it is a bar that was
measuring the wrong thing.**

### 2.2 The amended gate, and M5's verdict against it

| Condition | Verdict | Evidence |
|---|---|---|
| Stage machine reaches `PORTAL_SPAWNED` in region 1 at the measured tick | **PASS** | tick 9900, `5×1800 + 5×180` |
| `R-1.10` region-clear arithmetic, **both directions** | **PASS** (6 tests) | two awards granted, a third refused **citing `R-1.10`**, with a control proving the sequential-order refusal is a **different** error |
| Replay hash stable across a whole run, **with a vacuity control** | **PASS** (4 tests) | `0x4f5ad85a1e49a3e4` twice; mutated tick → `0x97c61237a15548fa` |
| Determinism suite | **PASS** | 9 files / 53 tests |
| Terminal `RunResult` for both modes | **NOT MET — carried to M6** | blockers B1–B3 |

**M5's `R-1.10` verification deserves naming.** Two awards succeed, a third is refused, and the
fixture carries a **control proving the order-violation error is a distinct error** — so a test that
conflated the two refusals could not pass for the wrong reason. Mutation-proven: removing the
exhaustion guard kills exactly 1 test; `REGION_CLEAR_AWARD_COUNT` 2→3 kills 4 of 6; disabling the
order check kills exactly the 2 order controls. **That is the standard §6 asks for.**

### 2.3 The dishonest alternative was available and refused

M5 states it plainly (§5):

> **(a)** write fixtures that assert terminal state, watch them fail, and say why — the gate is red
> and the red is true; **(b)** write fixtures that assert the stall — the gate is green and the
> green is false.

**It chose (a).** `M5-COMPLETION-CONTRACT.md:66-68` requires each fixture to *fail* if the run does
not reach terminal state, and line 186 names the alternative a defect. **(b) would have produced
exactly the defect class M5 spent the milestone hunting** — a check that passes while the property
it names is false. **This is the single most creditable thing in the handoff.**

---

## 3. The coordinator's own defect, found by M5

**The contract's completeness marker could only say "complete."**

`M5-COMPLETION-CONTRACT.md` §2 required the **first non-blank line** of the handoff to be exactly
`HANDOFF-COMPLETE: M5`. But M5's honest status is *not* complete. So M5 faced a choice between
obeying the contract and telling the truth, and **it did both** — carried the marker the contract
demanded, and wrote `Status: NOT COMPLETE` on line 5.

**The result: a reader following the coordinator's own mechanical check would conclude the opposite
of the truth.** That is a defect in the contract, not in M5's handoff, and it would have propagated
to every later milestone.

**Fixed** (`M5-COMPLETION-CONTRACT.md` §2, §2.1, §2.2): the signal is now **three-state** —
`**Status: COMPLETE**` | `**Status: BLOCKED**` | `**Status: PARTIAL**` — with the **status line
authoritative over the marker**, and `BLOCKED` explicitly a **legal, honest terminal state**. §2.2
requires a blocked handoff to carry the gate run, each blocker verified by its author with the
command shown, the fatal arithmetic, which conditions pass with their controls, and what was not
verified. *M5's handoff met all five, which is how the shape was derived.*

**Why this mattered more than it looks:** a contract that cannot express "blocked" pushes an honest
session toward a false marker or a delayed handoff — and §5 forbids the first while §6 forbids
fabricated evidence. **M5 refused the pressure. The fix removes the pressure rather than relying on
each future session to resist it.**

---

## 4. What M5 delivered — verified

| Deliverable | State |
|---|---|
| `src/sim/world/**` (4) — `sampleGroundHeight`, `clampToBounds`, `StaticSet`, `queryStatic` | landed |
| `src/sim/stage/**` (5 files, 1382 lines) — `StageFsm`, `tickPortal`, `transitionRegion`, `tickFinalGate` | landed |
| `src/sim/session/**` (2 files, 523 lines) — `SessionFsm`, `RunTimer` | landed |
| `src/sim/systems/stage-system.ts` (680, order 1350), `run-timer.ts` (157, order 50) | landed |
| `src/sim/spawn/survival-cadence.ts` (341) — **appended**, M4's director untouched | landed, `R-1.12` |
| `src/content/maps/verdant_wilds/**` (9 files, 2492 lines) | landed |
| `src/content/hazards/**` (6 files, 11 records) | landed |
| **`tests/headless/**` (4 files, 967 lines) — the gate suite** | landed |

**Suite:** 1667 of 1669 pass; determinism 9/53; lint, typecheck, prettier and depcruise clean.

### Findings — every one disposed

**F1 closed, and it was larger than the coordinator diagnosed.** The coordinator told M5 it was
"one missing `Boss` store." M5 measured: `HASH_STORE_ORDER` names **21** stores, `02` §7.4.1 marks
**19** `=hashed`, the world built **4** — a silent `continue` had skipped **~76 % of the fold's
declared domain for four milestones.** M5 built `sim/hash/store-construction.ts`: **3 built**
(`Boss`, `Health`, `Summon`), **18 classified `"owed"`** with a named, checked gap, exhaustive by
`satisfies`. **The coordinator's own earlier figure ("19 against 4") was right about the count and
wrong about the shape** — the register is the authoritative artifact.

**The coordinator's counts were corrected three times by measurement:**

| Finding | Coordinator said | Measured |
|---|---|---|
| **F4** (`11` §5.7 vs `06` §2.1) | "4 divergences" | **7 structural (~14 field-level)** |
| **T11** (`11` §5.8 vs `06` §6.2) | "6 fields" | **11 divergences** |
| **F1** | "one missing store" | **19 declared-hashed against 4 built** |

Plus: **F1 follow-on** (ten of fourteen `BOSS_ROW_FIELDS` unfolded — the coverage gate asked the
declaration rather than the resolver), **F2** (carried, not fixed), **T12** (brief's counts
**correct**, verified), two **IR-8 cycles** broken on **false comments**, an **IR-9 false positive**,
a **second writer of `world.run.phase`**, the **working-tree loss** (recovered, provenance proven by
`git hash-object`), and **test-suite inflation** (443 files → baseline, fixed in `vitest.config.ts`).

**One finding rejected in writing:** `RunState.outcome`'s vocabulary (`won`/`lost`/`null`)
contradicts `R-1.11`/`RunResult` (`victory`/`failure`/`abandoned`). Under §1 the rulebook wins. M5
**rejected it as in-scope** and recorded it as needing a doc amendment — **correctly refusing to
ship the divergence as a code comment** (§8).

### The named pattern, M5's most transferable output

> **Six instances, one shape: a claim about a shared artifact, written at a site that does not own
> it, with nothing checking it.** Two forms — restatement (F4, T11, §5.8a) and false hand-written
> assertion (`component-stores.ts`'s cycle claim, `ground.ts`'s IR-9 comment, `bosses/types.ts:46`,
> `bounds.ts`'s inverted justification, `session-fsm.ts`'s exclusivity claim).
>
> **Generalisation: a claim a check could settle should be a check, not a sentence.**

**Carried to M6 as a proposed check** — M5 recorded it and, correctly, did not build it (§5 forbids
starting M6).

---

## 5. The team counts — and an honest shortfall

Per contract §3.1, measured with the method stated rather than asserted. M5 found the **shared task
board is not a repository file** but per-session harness state, so a `team_task_list` count is **not
reproducible by the reader**; it substituted `session_event_search` filtered to `tool/call` and
cross-checked against `list_agents`.

| Measure | M4's bar | **M5 (measured)** |
|---|---|---|
| `spawn_teammate` | 7 | **5** — short by 2, cross-checked two ways |
| `team_task_create` | 19 | measured at close |
| `wait_agent` | 12 | likely under bar; long waits, not many |
| reviewers against a frozen revision | 8 | **0 — see §6** |

**The shortfall is reported, not padded**, with its cause: ~40 minutes went to the working-tree loss
and recovery, so the later waves were never dispatched. **The coordinator accepts this.** §3.1 asks
for a measured count and an honest shortfall; it got both. **A padded count would have been the
finding.**

---

## 6. What the coordinator could NOT close — stated as a gap, not a pass

**The review round did not run.** No S2 correctness reviewer and no S3 architecture reviewer was
dispatched. M5's §3 says so rather than fabricating a roster:

> *"a milestone whose gate is red is not in a state where a closure review is meaningful."*

**The coordinator's assessment: M5's reasoning was sound under the contract as written, and it is
still a real gap.** The coordinator verified the gate, the three blockers and the deliverable
inventory itself — **but the coordinator wrote M5's kickoff and is therefore not an independent
reviewer of it** (`AGENTS.md` §2: a reviewer is a fresh session that did not author, and never one
that has seen the author's rationale).

**Therefore M5 closes with its review round UNRUN, and this is recorded as a named gap.**

**Mitigation carried to M6:** the review round runs against `6fcfcd2` **as M6's first act**, before
any M6 implementation, covering both M5's artifacts and the amendment in §2.1. **A milestone closed
without an independent review is not the standard this project set**, and the honest response is to
run it immediately rather than pretend the coordinator's own verification substituted for it.

**The one thing the coordinator did falsify itself:** it re-ran M5's gate command and reproduced
**2 failed / 1667 passed** exactly, and verified all three blockers by direct command. **That is
verification, not review.**

---

## 7. What M6 inherits

### 7.1 The three blockers — M6's first work, before anything else

M6 is *"the M5 replay renders."* **There is no replay**, because no run terminates. So M6's task 1 is:

1. **A player position that moves** — nothing in `src/sim` writes `playerX/Y/Z`; `Player` and
   `Transform` are classified `"owed"`.
2. **A boss-encounter start path in a live run** — `sim/spawn`'s director fills a request buffer
   **that no drain step consumes**, so `bossEncountersFor(world)` returns `[]` forever.
3. **A Survival termination path** — `R-1.12` gives Survival no victory state; nothing writes `"lost"`.

**Until these land, no run reaches a terminal `RunResult`, and M6 cannot render a replay of a run
that does not exist.**

### 7.2 Also inherited, none of it built

- **`sim/progression/run-result`** (`10-modules.md:386`) does not exist — `RunResult`/`buildRunResult`.
- **`sim/progression/essence-ledger`** (`10-modules.md:385`) does not exist; `stage-system.ts:389-395`
  carries `essenceBanked` unspent rather than inventing a ledger — **correct refusal**.
- **Three further §1 duplicate constants** (`RANGE_EPSILON_M` across two live consumers,
  `MAX_PROJECTILES_ALIVE`, `CHOICE_COUNT`) spec'd as `task-13` and **not run**, **plus the
  architecture check that prevents the class** — *there is currently no test anywhere asserting an
  exported name has one declaration site.*
- **The `RunState.outcome` doc amendment** (§4).
- **`passWithNoTests: true`** is still set in `vitest.config.ts`, so a `-- headless` run collecting
  **nothing** would exit 0. Not currently masking anything; **it would mask a silent glob break.**
- **`Portal` component store** classified `"owed"`.
- **M5's proposed checks** (§4): that every design-referenced `XId`/type resolves to a declaration
  site, and that an import-graph claim in prose is a tool call.

---

## 8. Not push-eligible

`AGENTS.md` §7.1(3)/(4): M5's gate is red on its original terms and **its review round has not
run** — condition 4 (*"the review round has closed per §9"*) is **not met**. **Therefore M5 is not
push-eligible.** The amendment in §2.1 closes the *contract* inconsistency; it does not manufacture
a closed review round. **The review round is the remaining precondition, and it runs in M6.**

**Nothing was pushed. No commit was made by the coordinator in this closure.**

---

## 9. Verdict

> **M5 IS CLOSED — as `BLOCKED-AND-DOCUMENTED`, on an amended gate, with its review round recorded
> as unrun and carried into M6.**

The milestone built everything it declared, verified it to the standard §6 asks for, **refused a
false green when a false green was one fixture away**, and reported three blockers it did not cause
with the commands and arithmetic that prove them. **The gate it failed was the coordinator's error,
and the coordinator has corrected it in writing rather than leaving a permanent red.**

**The honest one-line health of M5:** the world, stage machine, session FSM, Survival cadence, map,
hazards and headless harness are landed and evidenced; **no run in this tree can reach a terminal
state**, that gap is named and measured rather than papered over, and it is M6's first work.

**Dispatched:** `M6-KICKOFF.md`, with the three blockers as task 1 and the M5 review round as its
first act.