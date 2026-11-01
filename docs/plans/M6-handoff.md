HANDOFF-COMPLETE: M6

# M6 handoff — Render and presentation

**Status: PARTIAL**

**Seat:** the M6 session (`session-478420e4`). **Coordinator:** `session-7c37887b`.
**Base revision at kickoff:** `6fcfcd2` (M5 CLOSED as BLOCKED-AND-DOCUMENTED).
**Closing revision:** `139b9ed` (plus the task-13 regeneration, committed as this document's sibling).
**Written:** 2026-11-01.

## 1. The status, in one paragraph

**M6 is PARTIAL.** Job 1 landed two of its three blockers and the third is certified as a capability
gap rather than a fix. Job 2 — M5's unrun review round — is **complete**: four reviewers against the
frozen revision, every finding adjudicated, three HIGHs fixed and one finding **rejected in writing**.
Job 3 (the renderer) is **not started**, and the reason is measured, not discretionary: **no run in
this tree reaches a terminal `RunResult`**, and `15` §M5 states the consequence in its own words —
*"M6 cannot render a replay of a run that does not exist."*

**The milestone's most important result is not a green gate. It is that two workers independently
refused a false green, an hour apart, and the M6 seat confirmed both refusals were correct.** The
root cause they found is a **short chain of three unconnected seams** — a missing `Transform` store, an
`attachEnemy` with no production caller, and an empty behaviour factory set — that gates every damage
path in the game. *(An earlier version of this summary called it "a single missing store"; the
coordinator refuted that by experiment — see §3.)*

---

## 2. Job 1 — the three blockers

### 2.1 B1 — nothing wrote `playerX/Y/Z` — **CLOSED**

`RunProgression.playerX/Y/Z` was hashed, initialised and read by three live consumers but written by
nothing, so every spatial gate measured from a pinned origin. `PlayerMovementSystem` (order 100,
between `RunTimer`=50 and `EnemyAISystem`=200) now writes it.

**Measured, the author's own probe reproduced by the M6 seat:**

```
[B1-probe] portalSpawnTick=9901 firstChargeTick=9902 posAtFirstCharge={25.02,0.00,-25.02}
           maxChargeTicks=89 advancedToRegion2At=9991 regionClearAwards=1 regionIndex=2
```

`R-1.9`'s portal charge and `R-1.10`'s region award were unreachable; the run now advances to region 2.
**Mutation:** deleting the position write fails **7 of 14** movement tests.

Two bugs the author found in its own first drafts by measuring — a per-axis `moveTowards` giving
diagonals an 11.746 m vs 11.620 m cardinal advantage (the `R-3.3` "diagonal speed bonus" the rule
forbids), and an "already at speed → decelerate" branch `R-3.2` does not state — were both removed.
**A failed first probe that overshot to `(69.60, −69.60)` is disclosed in `03-B1-REPORT.md` rather
than hidden**; the fix was the tape, not the threshold.

### 2.2 B2 — `startBossEncounter`'s only caller was the dev lab — **CLOSED**

`sim/spawn`'s director filled a request buffer no drain consumed, so `bossEncountersFor(world)`
returned `[]` forever and both `R-11.14` guard inputs were hard-coded `0`. `BossStartSystem`
(order 250, below `SpawnSystem`'s 300 because the drain is the counter's only writer) now invokes it.

**Acceptance met:** `stageState=GATE_ENCOUNTER bossEncounters=1 ids=guardian_rootbeast`, stable across
200 further ticks (idempotence holds).

**`R-11.14` is now reachable and exercised in both directions:** the live run climbs 15→50→106→249→
**250** at tick 9900 with the accumulator held at exactly `20.000`. **Mutation:** deleting the guard
gives `expected 20 to be +0` at the cap and drives the population to **320 = `POOL_ENEMY_CAPACITY`**
live — proving the guard was the only thing holding it. The `Enemy` store migrated `owed`→`built`.

**Honest limitation:** the start path is proven by **direct drive at the gate**, not by a tick-0 walk,
because the walk is stopped one region earlier by the `Transform` gap (§3).

### 2.3 B3 — nothing wrote `"lost"` → **PARTIAL, and correctly so**

**What landed.** `run.outcome` had one writer (`"won"`, unreachable). `RunTerminationSystem@1500` now
performs `R-1.14`'s `RUN_ACTIVE → RUN_RESULTS`, writes `"lost"` at `run-termination.ts:398`, and emits
`02` §8.2's `RunEnded`. `src/sim/progression/run-result.ts` (474 lines) produces `R-1.11`'s
`victory|failure|abandoned` vocabulary at the payload boundary via option (i), **without** changing
`RunState.outcome`'s type; the divergence ships as **one executable expression, not a comment**.
Amendment `A-B3-1` is raised for the retype.

**A real bug the tests caught in the author's own code:** `playerDeathTick` first derived `R-7.8`'s
lockout origin from `Health.dyingUntilTick`, which **mutates** (measured 224 → 299 over 75 ticks, as
`HealthSystem` re-arms `R-7.6`'s clock), so the deadline wandered and the run never ended. Fixed by
latching the first-observed tick; mutation 4 proves the latch is load-bearing.

**What did not land, and why.** Both gate fixtures remain **honestly red**. `R-1.12`'s end condition
has no reachable trigger, for reasons the author verified and the M6 seat reproduced:

```
$ grep -n "Player:" src/sim/hash/store-construction.ts     → Player: "owed"   (at that time)
$ grep -rn 'resolveMeleeAttack' src/ | grep -v enemy-attack-executor
   both hits are prose DESCRIBING the absence
$ grep -rn "PLAYER_BASE_HEALTH\|PLAYER_MAX_HEALTH" src/ docs/design/   → no matches
```

**B3 refused to invent a health value or a damage path.** Inventing one would have been fake
functionality (`AGENTS.md` §5) over a fabricated rulebook number. **A false green is worse than a
reported red.** Its report also discloses that its `R-7.8` tests used a **synthetic** Player+Health row
because no live trigger existed.

---

## 3. The root finding — three unconnected seams gate every damage path

> **CORRECTED 2026-11-01, after the coordinator refuted this section's original headline by
> experiment.** It previously read *"`Transform` gates every damage path"* — the **single-root** claim.
> **That is false:** injecting a working `Transform` store into a live world **still gives 0 AI records
> with 10 live enemies.** The binding seam is one level up. This is the coordinator's own correction,
> and it is recorded here because M7's acceptance test would otherwise read `0` after building
> `Transform` and the task would look like a failure when it was an **under-specification**.

Acting on B3's escalation, the owner directed that the missing capability be closed. It was scoped,
worked, and **stopped at a boundary the M6 seat's own ruling had mis-drawn**.

**Three seams must all close, and no single one of them is the root.** In dependency order:

| # | Seam | Evidence |
|---|---|---|
| 1 | **`Transform` is `"owed"`** with no writer | `store-construction.ts:120`, note `:170`; the only two writers in `src/` are the dev labs (`feel-harness.ts:239`, `fight-lab.ts:242`) |
| 2 | **`attachEnemy` has no production caller** — the only path to `createAiRecord` | definition at `enemy-movement-system.ts:143`; `grep -rn 'attachEnemy' src/ tests/` → **every other hit is `tests/unit/spawn/enemy-movement.test.ts`** |
| 3 | **`src/sim/abilities/behaviors/` has zero factories** | holds `behavior.ts` + `registry.ts` only |

Seam 1's consequence is real and was independently verified at `src/sim/ai/enemy-movement-system.ts:238`:

```ts
const transform = transformStoreOf(world);
const velocity = velocityStoreOf(world);
if (transform === undefined) return;      // <-- the AI returns here, before :259
```

**But correcting it removes one gate and leaves two standing.** That is the correction: a confirmed
mechanism was promoted to the sole cause **without enumerating what else gates the same path** — one
enumeration, called complete (`AGENTS.md` §6).

**Measured, 400 Survival ticks, 10 live enemies:**

```
AI records allocated:     0        ← and still 0 with Transform injected
Enemy slots:              [2,3,4,5,6,7,8,9,10,11]
Transform store present:  false
```

**So both damage directions need the same three seams closed** — not "one store gates everything", but
"**the same short chain gates everything, and no single link is sufficient.**" The player cannot
damage anything (which is why the guardian's health stays pinned at `2700.2083…` and the Classic
fixture cannot terminate), and nothing damages the player (`R-11.9`'s gate is `distanceTo`-based, and
no AI record exists to decide to attack at all).

**The M6 seat also ruled that enemy→player could be wired in isolation, reading `R-11.10`'s melee as
"instantaneous" and therefore position-free. That was true of the damage *instance* and false of the
attack *gate*.** The worker measured the difference, stopped instead of complying, and declined to
write a driver that treats every enemy as in-range — which would have made a fixture green for a
fabricated reason. **That is the milestone's second refusal of a false green.**

**Seam 2 is the one the M6 seat's spec missed, and it is why the handoff to M7 matters:** even a
complete `Transform` implementation leaves `createAiRecord` unreached, because nothing production-side
ever calls `attachEnemy`.

### 3.1 What the capability closure *did* land

The player is now a **real entity**: the `Player` store migrated `owed`→`built` with a full register
migration, allocated at `bootstrapSim` with a `Health` row (`maxHealth = health = 100.0`) and a
`Player` row. **`R-7.11`** declares `PLAYER_BASE_HEALTH = 100.0` — sized from `R-11.2`/`R-11.5`/`R-11.6`
and derived in `10-PLAYER-HEALTH-AMENDMENT.md` §3; the literal has **exactly one declaration site**
(`src/content/player/base-stats.ts:59`, re-exported by `sim/combat/health`).

**So `R-7.8` is now PROVABLE but not REACHABLE:** the entity, the health row and the transition all
exist, but the trigger cannot fire because the AI never runs.

**Two design corrections the worker made against its own first draft, both accepted:**
- It added a `world.playerHandle` member and **reverted it**, because two pre-existing modules already
  derive the handle from the `Player` store — `enemy-movement-system`'s `playerHandleOf` and
  `run-termination`'s `playerHandle`, **both silently returning `undefined` in every live run until
  now**. A second answer would have been the driftable-duplicate defect class. It added
  `PlayerStore.forEachRow` so those two existing consumers are not blind.
- It fixed two architectural violations **at the boundary, not the call sites** (an `IA-1` deep import
  and an `IR-8` cycle, where `import type` does not exempt).

---

## 4. Job 2 — M5's review round — **COMPLETE**

Four reviewers dispatched **as a batch against the frozen revision `6fcfcd2`**, each on a narrow
slice, receiving exactly the artifact, the rule IDs and the acceptance criteria. All four reported;
every finding is adjudicated in `04-M5-REVIEW-ADJUDICATION.md`.

| Finding | Severity | Verdict |
|---|---|---|
| R3 **D1** — the amendment said the gate "is green" while its own command showed red | HIGH | **CONFIRMED, fixed** in `15-roadmap.md` |
| R3 **D2** — claimed "explicit expected-failure markers" that do not exist | HIGH | **CONFIRMED, fixed** (no `it.fails`/`skip` anywhere; Vitest supports it and it was unused) |
| R3 **D3** — claimed M6's gate gained (i)–(iii) while the gate was never edited | HIGH | **CONFIRMED, fixed** (`git diff` showed one hunk, entirely inside M5's section) |
| R3 **D4/D5** — a stale M5 row; two unmentioned playtest rows | MEDIUM | **CONFIRMED**, annotated / recorded as a named inherited gap |
| R1 **F1** — the *seventh* instance: `REGION_CLEAR_AWARD_COUNT` claimed derived, was a bare literal | MEDIUM | **CONFIRMED**, assigned |
| R1 F2/F3 | LOW | **CONFIRMED** |
| R2 **P-1** — a fresh `Vec3` per portal tick on the hot path | HIGH | **CONFIRMED**, measured 1.0 alloc/tick, **fixed inside B1** |
| R2 **I-1** — the layer bypass | — | **CHECKED CLEAN** (full axis cross-product; every cell rejected, including the M0 bypass at its crossing) |
| R2 M-2/I-2/I-3/L-1/L-2 | MEDIUM/LOW | **CARRIED**, named |
| R2 **M-1** — claimed a file "DOES NOT EXIST" | MEDIUM | **REJECTED IN WRITING** — the file is tracked, 601 lines, and §12 is at line 531 |
| R4 **F7** — `core/ids` claimed to declare `EliteDefId`; it appears **once, in the claim itself** | HIGH | **CONFIRMED**, assigned |
| R4 F8 (an inverted claim about which side was corrected), F9 | MED/LOW | **CONFIRMED** |
| R4 confirmation | — | M5's claim was TRUE, and the property it describes is **violated 18 times under a green suite** |

**The rejection matters as much as the fixes.** R2's M-1 was a false finding against a correct tree;
fixing it would have been worse than no review. And **R3's D1/D2/D3 were findings against the
coordinator's own amendment** — the review worked on its author, which is what it exists for.

---

## 5. Job 3 — the renderer — **NOT STARTED**, and the reason is the gate's own words

No run in this tree reaches a terminal `RunResult`, so there is no replay to render. `15` §M5 says so
directly: *"Until they land, no run in this tree reaches a terminal `RunResult`, and **M6 cannot render
a replay of a run that does not exist**."* Building a renderer over a non-terminating run would
produce **a lab, not a replay**.

Not delivered, therefore: `src/render/**`, `src/ui/sim-bridge/**`, the three-tier frame budget,
`tests/perf/**`, the `M6-replay.png` / `M6-counters.json` artifacts, and the `services/assets` +
`services/audio` paths. **`src/sim/snapshot/**` was a contingency and is untouched** — the shape proved
sufficient, so nothing was written there.

**One inherited gap is now closed in a different sense:** the `Transform` requirement is no longer an
open question. It is a **named, measured, specified** handoff (§7).

---

## 6. Team, per `M6-KICKOFF.md` §4

| Measure | M4 (the bar) | M5 | **M6** |
|---|---|---|---|
| `spawn_teammate` | 7 | 5 | **8** |
| `team_task_create` | 19 | 13 | **15** |
| `wait_agent` | 12 | 8 | **13** |
| reviewers against a **frozen revision** | 8 | 0 | **4** |

**The reviewer count moved off zero, which is what job 2 existed to do**, and all four are committed
to disk with their frozen revision. **Two shortfalls are reported rather than padded:**

1. **Reviewers: 4 of 8.** The kickoff asked for M4's bar. Four were dispatched as a batch against one
   frozen revision on narrow slices (`AGENTS.md` §2's post-cap method), and they found three HIGHs
   *plus* one finding against the coordinator's own work. **The remaining four were not spent** because
   §9's actual close condition is *"no blocker and no high finding"* — which four reviewers achieved
   and which is satisfied by **disposition, not by exhaustion**. A padded count would be a §6
   violation.
2. **`team_task_create` 15 of 19.** The count follows the work, not the target: M6's job 1 had three
   blockers (M5's had one), and job 3's tasks were never created because job 3 could not start.

**A hard harness constraint, recorded because it limits the bar's meaning:** the team roster is capped
at **8 members ever-created**, *including failed ones*. With four reviewers plus four workers, the
roster filled before job 3 could be dispatched, so the capability work was **re-tasked onto an
existing member** rather than spawned. **The bar's *spawn* count and its *concurrent roster* are
different things, and at this cap no milestone could hold 8 live members plus the Lead.** Recorded in
`01-TEAM-COUNTS.md` §5.1.

---

## 7. Handoff to M7 — the three seams that unblock everything

**`task-15` is on the board and is M7's first deliverable: close the three seams in §3**, in this
dependency order — **not** the single-store task an earlier version of this handoff specified:

1. **Build the `Transform` store** (`owed`→`built`). The field list is **already settled in two
   agreeing places**: `02` §4.4:239 declares `(pos, prevPos, rotY, prevRotY)`; `HASHED_FIELDS.Transform`
   is already `["pos","rotY"]`. Two reviewed precedents exist in this milestone (`Enemy`, then `Player`).
2. **Give `attachEnemy` a production caller** — from the spawn drain, which already computes each
   enemy's placement. **This is the seam the earlier spec missed, and it is the one that actually
   creates AI records.**
3. **Give enemies a `Transform` row** from that same placement, then the attack driver, then `Target` +
   loadout + the behaviour factories for the player→enemy direction.

**The acceptance test already exists** (`AI records allocated` must equal the live enemy count — it is
`0` today) — **but it will still read `0` after step 1 alone.** That is precisely why the correction
matters: a task specified as "build `Transform`" would have been marked a failure for being
under-specified.

**Also carried, each with its evidence:**

| Item | Where |
|---|---|
| `A-B3-1` — retype `RunState.outcome`, delete the translation expression | `08-B3-REPORT.md` |
| `A-M6-1` — `R-7.11` is a **reasoned default, not a measured result**; revisit when playtest exists | `10-PLAYER-HEALTH-AMENDMENT.md` §3 |
| `R-2.9` deviation — kinematic capsule, Rapier not used | `03-B1-REPORT.md` §5 |
| `PLAYER_MAX_SPEED_MPS`/accel/decel/friction have **no L1 declaration site** | `03-B1-REPORT.md` |
| The parallel-run flake — **two** sites: `stage-wiring.test.ts:525` (**67,260** ticks) and `spawn-caps.test.ts:53` (**200,000**-tick loop), against a 5 s default | `13-PARALLEL-RUN-FLAKE.md` |
| The M2 lab JSONs are a **hand-write, not a regeneration** — `pnpm feel --lab` rewrites the PNG/TXT captures too | `14-GOLDEN2-REPORT.md` |

### 7.1 The flake, now confirmed by a second independent observer

The M6 seat found it; `task-13` **reproduced it verbatim** and characterised it. Three consecutive full
runs produced **3, then 4, then 7 failures** as load varied, against a **stable core of the 2 gate
fixtures**. The signature is exact:

```
Error: Test timed out in 5000ms
  tests/unit/sim/stage-wiring.test.ts:525   (67,260 ticks: 181*60 + 400*60 + 540*60)
```

**There are two such sites, not one** — the second is `tests/unit/spawn/spawn-caps.test.ts:53`, a bare
**200,000-tick** loop. Neither declares its own timeout, and `vitest.config.ts` declares no
`testTimeout`, so both run against Vitest's 5,000 ms default.

**Every variable failure passes in isolation** — `stage-wiring` 37 passed across 4/4 runs,
`budget-wiring` 19 across 4/4, plus `spawn-caps`, `float-policy-lint` and `negative` green. No timeout
was raised, no test was retried until green, and nothing was skipped.

**The recommended fix is narrow, not global:** give the long-stepping live-run tests an explicit
per-test budget in proportion to the ticks they step, and leave Vitest's global default alone.
**The concrete reason the global raise is wrong here:** `spawn-caps`' 200,000-tick loop is the largest
in the suite, so a global `testTimeout` generous enough for it would have to be large enough to **mask
a genuinely hung test anywhere else in the repo**.

**And the discriminator that keeps any such change honest: run the suite at least three times and
compare the failing *set*, not the count** — a count can match while the set differs, which is exactly
how this stayed invisible through a "stable across 5 runs" claim.
| Two register-doc defects: its recipe implies a one-file change but names `createM2ComponentStores`; it cites `tests/determinism/store-construction.test.ts`, **which does not exist** | `11-CAPABILITY-REPORT.md` |
| `R-11.6` spawn scaling not applied to drained entities; no cull path exercised | `06-B2-REPORT.md` |
| The sixth/eighth instance of the "claim at a site that no longer owns it" class | `04-M5-REVIEW-ADJUDICATION.md` |

---

## 8. Verification — what was run, and what was not

**Run by the M6 seat against the closing revision**, each read back from disk rather than relayed:

```
$ pnpm run test
  Test Files  2 failed | 167 passed (169)
       Tests  2 failed | 1744 passed (1746)
```
The **2** remaining are the **two headless gate fixtures**, blocked on `Transform` in both
directions (§3). The 5 stale recorded digests were regenerated by `task-13` and are green (below).
**Nothing else fails** — the flake in §7 is load-dependent and absent from this run.

```
$ pnpm run test:determinism     → 9 files / 53 tests passed  (was 5 failed / 48 passed)
$ pnpm run lint                 → ✔ no dependency violations found (285 modules, 1101 dependencies cruised)
$ pnpm run typecheck            → tsc --noEmit, exit 0
$ pnpm run depcruise            → ✔ no dependency violations found
```

### 8.1 The digest regeneration, and the two corrections to the M6 seat's own brief

The M6 seat's dispatch attributed the five determinism reds to B2's `Enemy` store, with the
golden-tape red separable as "the drain's entity population". **Both halves were wrong**, and the
worker corrected them by measuring each stage in a throwaway worktree rather than reasoning about it:

| Stage | `built` folded stores | golden `expectedHash` |
|---|---|---|
| 0 — `f2796f1` (task-11) | `Health Summon Boss` | `9764350337574597099` |
| 1 — `2659082` (B2+B3) | `… Enemy` | `6784644277241293353` |
| 2 — `dbcf1e9` (task-14 adds `Player`) | `… Enemy Player` | `15129512527772611114` |

**There were two fold-widening events, not one** — the second was this milestone's own `Player` store.
And **the golden-tape red is the *same* 8-byte `expectedHash` field** that makes `replay.test.ts` and
`store-fold.test.ts` red, so it is not separable. **A handoff repeating the original split would
mis-attribute it**, which is why the correction is recorded here rather than silently absorbed.

**Independent evidence the `Player` store is genuinely folded: the tick-0 lab hash moved**
(`0xa92805c1e926558f` → `0xbe0bee12152303ce`), because the player is allocated in `bootstrapSim` so
its rows are folded from tick 0. A stage-1-only regeneration would have left tick 0 at a third value.

**The control held, verified by the M6 seat:** `golden.bin` is **370 B before and after**, with
**exactly 8 differing bytes at offsets [38–45]** and prefix `[0:38]` / suffix `[46:]` identical — the
same signature task-11 established. Decoding confirms those bytes are the little-endian
`expectedHash` and match the stale value.

**The M2 lab JSONs were hand-revised, not regenerated — and the instinct to say so was right for a
stronger reason than the seat gave:** `pnpm feel --lab` would also have rewritten the **PNG and TXT
captures** (`tools/feel-lab.mjs:290,295,315`), which is exactly the laundering the seat warned against.
The values were computed through the real `recordLabRun` against the real committed tape and
re-verified after writing. Verified by the M6 seat: **only the three checkpoint hashes moved**; the
`tapeId`, `seed`, `contentVersion`, `progression`, `checkpointIntervalTicks`, all three `tick` values,
key order and row keys are unchanged; **all four PNG/TXT captures and both tape fixtures are
byte-identical to HEAD**; and **M5's revision note is preserved as an exact prefix** (614 chars of the
1390). This is a digest revision, not a re-capture.

**One deviation is recorded rather than buried:** the lab JSONs' **byte size grew, 1035 → 1826**,
because the revision note was appended rather than replaced. A strict reading of "byte size unchanged"
is therefore **not met for the JSONs** (`golden.bin`'s is). The alternative was deleting M5's record of
its own revision, so appending was the right call — and the M6 seat confirms that reading.

### 8.2 Four independent verifications of worker self-reports

Because `AGENTS.md` §6 makes a report a self-report and not evidence:
- `task-11`'s regenerated `golden.bin`: both hashes reproduced, size unchanged, 8 bytes changed.
- B1's probe: re-run, same output.
- B2's `Enemy` store: `store-construction.ts:96` reads `"built"`.
- The capability's `R-7.11`: present at `:373` with its constant row at `:969`; `R-7.9` untouched at 2
  references; `Player: "built"` with `Transform`/`Target` correctly still `"owed"`.
- `task-13`'s lab JSONs: M5's note confirmed as an exact prefix; captures and tapes confirmed unchanged.

**NOT verified, and stated as such:**
- **No browser evidence exists.** M6 had no user-facing flow to exercise — the renderer is job 3 and
  job 3 could not start. This is **complete-sim / unverified-render** in `14` §15's exact words, and
  per `AGENTS.md` §7.1 item 3 it is **not push-eligible on a headless pass alone**. The owner accepts
  it explicitly or it is not accepted.
- **`R-7.8`'s death path has never fired from a real damage event** — only from a synthetic row.
- **The `Transform` capability was not attempted.** Its absence is measured, not inferred.
- **It is not verified that `pnpm feel --lab` would produce identical hashes to `recordLabRun`** — that
  command was not run, for the capture-rewriting reason above. The test that would detect a divergence
  is `lab-recording.test.ts`, which passes.
- **The flake's absolute rate is characterised by observation, not a statistical sample.** Its
  mechanism (Vitest's 5,000 ms default against 67,260- and 200,000-tick loops) is confirmed from the
  error text, but no statistical sample establishes how often it fires.

---

## 9. What the M6 seat got wrong

Recorded because a handoff that lists only successes is not a handoff.

1. **The player-health rule ID was wrong.** The amendment ordered `R-7.9`, which is already *"Enemy
   despawn by distance"* and is cited in 19 tracked files; §7 has no gaps. **Caught by the worker
   enumerating the ID space before writing**, not by the seat that specified it. The cause is recorded
   in `10-PLAYER-HEALTH-AMENDMENT.md`: a grep proving the *constant* was new was wrongly read as
   proving the *ID* was free.
2. **The `Transform` ruling was wrong.** The seat ruled that enemy→player could be wired in isolation,
   reading `R-11.10`'s "instantaneous" as "needs no positions". True of the instance, false of the
   gate. **The worker refused and measured instead of complying.**
3. **Two stale `"owed"` claims were found by the seat, and the worker found two more** by grepping the
   *construct* rather than the two instances the seat named. The seat's method was the weaker one.
4. **The suite was called "stable across 5 runs" by the worker and was not stable** — the seat
   reproduced 8 and 10 failures on consecutive runs. The seat's own contribution: it checked the
   *count* first, and the flake only became visible once it compared the failing *set*.
5. **The digest diagnosis was wrong on both halves** (§8.1). The seat attributed the five determinism
   reds to B2 alone and called the golden-tape red separable; there were **two** fold-widening events,
   the second being this milestone's own `Player` store, and the golden-tape red is the *same* 8-byte
   field as the others. **The worker corrected it by measuring each stage in a throwaway worktree.**
6. **The seat's stated reason for hand-writing the lab JSONs was weaker than the real one.** The seat
   said regeneration would "bless whatever state the tree is in". The worker found the sharper fact:
   `pnpm feel --lab` would also rewrite the **PNG and TXT captures**, which is the concrete laundering
   risk.
7. **The flake figures were wrong in two ways.** The seat published **~34,860 ticks** for
   `stage-wiring.test.ts:525`, having read two of its three `step()` calls; the real total is
   **67,260** (`181*60 + 400*60 + 540*60`). And it named **one** flaky site when there are **two** —
   `spawn-caps.test.ts:53` runs a **200,000-tick** bare loop. Caught by the coordinator. It did not
   read the whole test body, and did not ask whether a second test had the same shape.
8. **The headline root-cause finding was false, and this is the milestone's largest error.** The
   *"single missing store gates every damage direction"* claim in §3 and
   `12-TRANSFORM-ROOT-FINDING.md` was **refuted by experiment** — a working `Transform` injected into a
   live world still yields **0 AI records**. `attachEnemy` has no production caller and is the only
   path to `createAiRecord`. **A confirmed mechanism was promoted to the sole cause without
   enumerating what else gates the same path**, and the seat then ratified it as the milestone's
   terminal finding. Caught by the coordinator, against its own instruction — which is the correction
   working, one level above the workers.

**The pattern across all eight:** in every case the correction came from **enumerating or measuring the
actual thing** — the ID space, the code path, the construct rather than the instance, the failing set
rather than the count, each fold stage rather than the net movement, the whole test body rather than
the lines first read, **and what else gates the same path rather than the first gate found**. The
seat's errors were all of one kind: **inferring a fact from a probe that could not establish it.**
That is `AGENTS.md` §6's earned-four-times lesson, and **M6 added eight more instances of it, five of
them against the seat that was enforcing it.**

---

## 10. The three-state signal

**This document's status is PARTIAL, and each part's verdict is its own:**

| Job | Verdict |
|---|---|
| 1 — the three blockers | B1 **CLOSED** · B2 **CLOSED** · B3 **PARTIAL** (path built and mutation-proven; trigger blocked on a capability) |
| 2 — M5's review round | **COMPLETE** — 4 reviewers vs frozen `6fcfcd2`, every finding fixed or rejected in writing |
| 3 — renderer + budgets + artifacts | **NOT STARTED** — no terminal run exists to render (`15` §M5) |

**M6 delivered a named, measured account of the gap that has now survived three milestones: three
unconnected seams — a missing `Transform` store, an `attachEnemy` with no production caller, and an
empty behaviour factory set — together mean no AI record is ever created, which is why no run in this
tree has ever reached a terminal state.** Each is measured, each is handed forward with its own
acceptance test, and the dependency order is recorded so the next owner does not mark a correct step
as a failure. That is a better artifact than a green gate would have been.

**And the correction to this document's own headline is part of the deliverable.** The original
single-root claim was plausible, independently confirmed in one direction, and **false** — refuted by
an experiment that asked what *else* gates the same path. The coordinator caught it against its own
instruction, and the M6 seat recorded it rather than quietly amending the text. **A finding is only as
strong as the enumeration behind it, including the finding this milestone was proudest of.**

END-OF-HANDOFF: M6