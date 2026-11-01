# M6 B3 — Survival termination path, `RunResult`, and the two gate fixtures

**Worker:** `m6-b3` · **Task:** `task-7` · **Date:** 2026-11-01
**Status:** **PARTIAL**

**What "partial" means here, in one line:** the run's terminal transition is
**built, registered, and proven to work** on both modes; the **trigger** for
`R-1.12`'s death condition does not exist in the tree and was **not invented**, so
the two gate fixtures remain **honestly red** on their terminal-state assertion.

---

## 1. Summary

| Part of the brief | Outcome |
|---|---|
| 1. Survival termination path — nothing writes `"lost"` | **FIXED.** `src/sim/session/run-termination.ts:397` writes `"lost"`; `RunTerminationSystem@1500` performs `R-1.14`'s `RUN_ACTIVE → RUN_RESULTS`. Proven end to end on both modes. |
| 2. Create `src/sim/progression/run-result.ts` | **DONE.** 474 lines. `R-1.11`'s `victory`/`failure`/`abandoned` at the payload boundary via option (i); `RunState.outcome`'s type unchanged. Doc amendment `A-B3-1` raised. |
| 3. Flip both gate fixtures GREEN | **NOT DONE — and cannot be done honestly.** Both fixtures' terminal assertions fail for a **measured** reason: nothing can kill the player and no tape requests a manual exit. §6. |

The two red fixtures are **not** a test-suite problem. They are the measured
statement that `R-1.12`'s end condition has no reachable trigger. I did **not**
weaken, delete, or re-scope either assertion.

---

## 2. Evidence — the required command set

Every command below was run by me in this session; each output is pasted, not paraphrased.

### 2.1 `pnpm run test -- headless` — summary lines

```
 Test Files  6 failed | 162 passed (168)
      Tests  7 failed | 1733 passed (1740)
```

**All 7 failures, named:**

| # | Test | Owner | Why red |
|---|---|---|---|
| 1 | `tests/determinism/golden-tape.test.ts` — committed `golden.bin` byte-identical to a fresh build | **lead** | stale recorded digest (B2's `Enemy` store widened the R-16.5 fold) |
| 2–3 | `tests/determinism/lab-recording.test.ts` — damage, status checkpoint hashes | **lead** | same |
| 4 | `tests/determinism/replay.test.ts` — replay reproduces recorded `expectedHash` | **lead** | same |
| 5 | `tests/determinism/store-fold.test.ts` — golden tape's hash encodes the store fold | **lead** | same |
| 6 | `tests/headless/classic-run.test.ts` — Classic reaches terminal state | **B3** | §6 — trigger absent |
| 7 | `tests/headless/survival-run.test.ts` — Survival reaches terminal state | **B3** | §6 — trigger absent |

**Baseline before any B3 change was `6 failed | 160 passed (166)` files and
`7 failed | 1700 passed (1707)` tests.** So: **the same 7 failures, 33 new passing
tests, 2 new test files, and no new failure.**

### 2.2 `grep -rn '"lost"' src/` — the writer now exists

```
$ grep -rn 'run\.outcome *=' src/
src/sim/session/run-termination.ts:397:  world.run.outcome = "lost";
src/sim/systems/stage-system.ts:551:  sim.world.run.outcome = "won";
```

Before this change the only writer was `stage-system.ts:551` (`"won"`), and
`grep -rn '"lost"' src/` returned two hits — `stage-system.ts:506` (a comment) and
`bootstrap.ts:119` (the type declaration) — **no writer**. That is the brief's
stated defect, confirmed by command and now closed.

### 2.3 `pnpm run test:determinism`

```
 Test Files  4 failed | 5 passed (9)
      Tests  5 failed | 48 passed (53)
```

The same 5 stale-digest failures the lead owns. **No new determinism failure**;
the count is unchanged from baseline.

### 2.4 `pnpm run lint`

```
✔ no dependency violations found (280 modules, 1087 dependencies cruised)
All matched files use Prettier code style!
```

### 2.5 `pnpm run typecheck`

```
> tsc --noEmit
```
Clean (no output).

### 2.6 `wc -l` — read back from disk after all writes

```
     474 src/sim/progression/run-result.ts            (NEW)
     432 src/sim/session/run-termination.ts           (NEW)
     151 src/sim/systems/run-termination-system.ts    (NEW)
      59 src/sim/session/index.ts                     (edited)
     234 src/sim/systems/registry.ts                  (edited)
     536 src/sim/bootstrap.ts                         (edited)
     115 src/sim/progression/constants.ts             (edited)
      77 src/sim/progression/index.ts                 (edited)
     226 src/content/hazards/constants.ts             (edited)
     121 src/content/hazards/index.ts                 (edited)
     392 tests/unit/session/run-termination.test.ts   (NEW)
     290 tests/unit/progression/run-result.test.ts    (NEW)
     349 tests/headless/classic-run.test.ts           (edited)
     403 tests/headless/survival-run.test.ts          (edited)
     497 tests/unit/spawn/budget-wiring.test.ts       (edited)
    4356 total
```

### 2.7 Change scope — `git status --porcelain`

```
 M src/content/hazards/constants.ts
 M src/content/hazards/index.ts
 M src/sim/bootstrap.ts
 M src/sim/progression/constants.ts
 M src/sim/progression/index.ts
 M src/sim/session/index.ts
 M src/sim/systems/registry.ts
 M tests/headless/classic-run.test.ts
 M tests/headless/survival-run.test.ts
 M tests/unit/spawn/budget-wiring.test.ts
?? src/sim/progression/run-result.ts
?? src/sim/session/run-termination.ts
?? src/sim/systems/run-termination-system.ts
?? tests/unit/progression/
?? tests/unit/session/run-termination.test.ts
```

`git status --porcelain -- docs/design/01-core-rules.md tests/fixtures/ src/render/
src/ui/ src/app/ src/sim/spawn/ src/sim/systems/movement-system.ts` → **empty.**

**Nothing committed.** No recorded hash regenerated. No assertion weakened.

---

## 3. Part 1 — the Survival termination path

### 3.1 What was built

`src/sim/session/run-termination.ts` (432 lines) decides; `RunTerminationSystem@1500`
in `src/sim/systems/run-termination-system.ts` (151 lines) composes it. On an
ending tick the path:

1. asks the **session FSM** for `R-1.14`'s legal `RUN_RESULTS` transition —
   never assigns a phase directly (*"transitions are the only way state changes"*);
2. writes `world.run.outcome = "lost"` — the tree's own stored vocabulary;
3. emits `02` §8.2's `RunEnded` in **that catalogue's** vocabulary
   (`abandoned` for `R-1.11(c)`, `failure` for `R-1.11(b)`);
4. builds the frozen `RunResult` once, via the injected `buildRunResult`.

`R-1.16`'s `MIN_RUN_TICKS = 60` guard is **asked, not re-implemented**: the FSM
refuses `RUN_RESULTS` inside the window, the latch survives the refusal, and the
death is retried next tick — exactly as the rule says.

### 3.2 Both directions — and why each command discriminates

`AGENTS.md` §6 requires both directions and a control whose variation is real.

| Rule | Positive direction | Negative direction | Discriminates |
|---|---|---|---|
| `R-1.11(c)` | manual exit ⇒ `RUN_RESULTS` + `"lost"` + `RunEnded{abandoned}` | **same run, latch not set ⇒ `RUN_ACTIVE`, no `RunEnded`** | "terminates on request" vs "terminates unconditionally". The control variable is the latch, and it is the only difference between the two tests. |
| `R-1.16` | exit at tick 11 → refused; at tick 71 → taken | the refusal must not consume the latch | "guard works" vs "request silently dropped". A guard test asserting only the refusal passes if the request is discarded. |
| `R-1.12` | Survival ends as `failure`/`abandoned` | `survivalHasNoVictory("victory") === false` | "Survival can end" vs "Survival can end in *victory*". The rule is a **negative**; only the negative assertion catches a victory. |
| `R-1.14` | first ending tick transitions | second tick: no transition, no re-emit | "ends once" vs "re-ends every tick". |

The `R-1.16` both-halves test is the one that would have caught a real bug: an
implementation that dropped the latch on refusal passes the refusal assertion and
fails the second half.

### 3.3 A real bug found and fixed by the tests

`playerDeathTick` initially derived `R-7.8`'s lockout origin from
`Health.dyingUntilTick`. **Measured: that field mutates underneath it.** On a live
fixture run the field advanced `224 → 299` across 75 ticks, because
`HealthSystem` re-arms `R-7.6`'s `DYING` clock on every tick an entity sits at
`health ≤ 0` past its window. The derived deadline therefore **wandered and the run
never ended** — the exact class of defect the brief exists to close.

**Fix:** `R-7.6` says *"the same tick `health ≤ 0` is **first observed**,
`EntityDied` fires"*. That word *first* makes the origin a **latched** value, held
in the termination scratch (`DeathLatch.diedAtTick`) so it survives across ticks.
Mutation 4 below proves the latch is load-bearing.

---

## 4. Mutation evidence — `AGENTS.md` §4's vacuity control

Each mutation was applied to the real source, the suite re-run, and the source
restored. **A test that still passed would be a defect.**

| # | Mutation | Result |
|---|---|---|
| 1 | `runOutcomeFor` body → `return null` (kills the whole vocabulary translation) | **13 of 16 failed** |
| 2 | Delete the `abandoned` branch from `runOutcomeFor` | **3 failed**, incl. both `R-1.11(c)` tests |
| 3 | `stepRunTermination` body → `return scratch` before the transition | **8 of 14 failed** |
| 4 | Disable the `DeathLatch` (`if (false && latch !== undefined)`) | **3 failed**, incl. both `R-7.8` tests |

Mutation 2 is the sharpest: it is a *one-line* deletion and it kills **exactly** the
two tests written for `R-1.11(c)`, which is why those tests are not decorative.

---

## 5. Part 2 — `src/sim/progression/run-result.ts`

**474 lines.** `10-modules.md:386` names this module as the owner of
`RunResult`/`buildRunResult`; it did not exist.

### 5.1 The vocabulary contradiction, and the option taken

`R-1.11` (`01-core-rules.md:44`) names Classic's three end conditions **`victory`**,
**`failure`**, **`abandoned`**, and `02` §8.2 owns `RunEnded` in that same
vocabulary. But `RunState.outcome` (`bootstrap.ts:124`) is
`"won" | "lost" | null` — a **second vocabulary for the same three states**.

**Option (i) taken, as the brief prefers.** The rulebook's vocabulary is produced
at the `RunResult` boundary through one total keyed translation:

```
RULEBOOK_OUTCOME: Readonly<Record<StoredRunOutcome, RunOutcome>> =
  { won: "victory", lost: "failure" }
runOutcomeFor(stored, abandoned) →
  "won"  → "victory"
  "lost", !abandoned → "failure"      // R-1.11(b)
  "lost",  abandoned → "abandoned"    // R-1.11(c)
  null   → null                       // still running
```

`RunState.outcome`'s **type is unchanged**. Rationale: `AGENTS.md` §8's smallest
reversible option; the rulebook wins on vocabulary (§1); and the divergence gets
**one executable expression a reader can test** rather than prose —
`stage-system.ts:546-550` is the named anti-pattern of shipping it as a code
comment, and I did not repeat it.

### 5.2 Known limitation of option (i) — stated, not hidden

**The translation is not injective.** `R-1.11(b)` (death) and `R-1.11(c)` (manual
exit) both map from the single stored word `"lost"`. The caller therefore supplies
an explicit `abandoned: boolean`, defaulting to `false` → `failure`. The default is
the **conservative** direction: mislabelling a death as an abandonment would
flatter the statistics `R-15.1` builds on.

### 5.3 Doc amendment raised

**`A-B3-1`** — retype `RunState.outcome` (`src/sim/bootstrap.ts:124`) from
`"won" | "lost" | null` to the rulebook's `RunOutcome | null` and delete
`RULEBOOK_OUTCOME`. Owner: the coordinator. **Not done here** because
`bootstrap.ts` is not this change's to retype when a smaller reversible option
exists, and `docs/design/01-core-rules.md` is not a worker's file.

### 5.4 Seams carried honestly rather than invented

- `essenceBySource` carries `05` §7.2's full shape with only the `run` bucket
  populated, because `sim/progression/essence-ledger` (`10:385`) **does not
  exist** — the same refusal `stage-system.ts:435` already makes.
- `unlocksEarned` is always empty: `content/unlocks` does not exist and `05` §10.3
  evaluates unlocks at settle.
- Per-tier kills and damage tallies default to `KILLS_NOT_TALLIED = -1`, which is
  **distinguishable from a measured `0`** — asserted in both directions, so a
  payload built without a tally cannot claim "the player killed nothing".

### 5.5 A new constant, and why it is not a restatement

`SURVIVAL_SCORE_PER_SECOND = 10` (`R-1.13`) is declared in
`src/sim/progression/constants.ts`. `01-core-rules.md:870` owns the value, but
`content/balance` does not carry it and `wave-constants.ts` holds only `R-1.12`'s
four `SURVIVAL_*` **cadence** constants. Declaring it once at its first consumer
follows the existing `constants.ts` precedent. This is **`R-1.13`'s constant, NOT
one of the `R-1.12` constants the brief forbids adding or restating.**

`PLAYER_DEATH_LOCKOUT_S = 1.2` (`R-7.8`) had **no declaration site in code at all**
— `grep -rn 'PLAYER_DEATH_LOCKOUT_S' src/` matched nothing. It is now declared in
`src/content/hazards/constants.ts` beside `R-1.9`'s and `R-13.6`'s spatial
constants, with its rule ID and a raised concern that `R-7.x`'s combat timing may
eventually deserve a `content/combat` module that does not exist.

---

## 6. Part 3 — the two gate fixtures: measured, not flipped

**Both remain RED. This is the honest state and I did not weaken either
assertion to change it.** The fixture headers — which are mine to edit — contained
three claims that my change made **false**, and I corrected them rather than
leaving stale text a reader would act on (`AGENTS.md` §5).

### 6.1 What is now fixed (two former blockers are gone)

- A `"lost"` writer **exists** (`run-termination.ts:397`).
- `src/sim/progression/run-result.ts` **exists** (474 lines) and produces
  `R-1.11`'s vocabulary.

### 6.2 What still blocks the terminal assertion — measured

`R-1.12`: *"the run ends only on player death or manual exit."* B3 built **both
conditions as a path**; neither can **fire**, for two independent reasons:

**(a) There is no player entity.**

```
$ stores.byName keys: ['Health','Projectile','StatusEffects','Summon','Boss','Enemy']
  -> no 'Player' store; world.stores.byName.get("Player") === undefined
$ world.handles.liveCount at tick 0 = 0
$ grep -rn 'handles.alloc()' src/sim/
  src/sim/systems/boss-start-system.ts:148   <- a boss
  src/sim/spawn/spawn-drain.ts:280           <- a spawned enemy
```

Every allocation is an enemy or a boss. `bootstrapSim` allocates no player handle,
and `boss-start-system` passes `NULL_HANDLE` as the encounter's `playerHandle` —
its own comment records *"There is no player **entity** in a live run today"*.
`sim/hash/store-construction.ts` classifies `Player` and `Transform` **`"owed"`**
(*"entity system — no writer yet"*), and `enemy-movement-system.ts:578` records
that `10` §16's S1/S5 seam *"records that no player lane exists and is none is
added"*. The player exists only as the `world.progression.playerX/Y/Z` mirror,
**which carries no health**.

**(b) Nothing damages the player.**

```
$ grep -rn 'resolveMeleeAttack' src/ | grep -v enemy-attack-executor.ts
  (no matches — NO production caller)
$ DamageDealt events across 6000 live Survival ticks = 0
```

`R-11.10`'s melee resolution has no production caller: the AI stores
`record.intent.attack` and **nothing reads it**.

**(c)** No tape in either fixture requests a manual exit.

### 6.3 Why I did not invent a trigger

The brief anticipates this exactly: *"If a player Health row exists and is never
damaged because nothing targets the player, SAY SO — that is a finding, and the
honest response may be to report B3 as partially blocked rather than to invent a
damage path."* The measured reality is stronger — **not even the row exists.**

Spawning a player `Health` row with an invented maximum, or wiring `R-11.10`'s
melee against `NULL_HANDLE`, would be:
- **fake functionality** (`AGENTS.md` §5) — a death path that appears to work;
- **a fabricated rulebook number** — `PLAYER_BASE_HEALTH`/`PLAYER_MAX_HEALTH` does
  **not exist** anywhere in `src/` or the design docs (`grep` found nothing);
- and it would make runs die for reasons the rulebook does not describe.

**A false green is worse than a reported red.**

### 6.4 What I did instead — the tests that separate the two hypotheses

Each fixture gained tests that **pass** and that distinguish *"no termination
path"* from *"path exists, this tape cannot trigger it"*:

| Fixture | New passing test | Distinguishes |
|---|---|---|
| `survival-run.test.ts` | manual exit at tick 10810 ⇒ `RUN_RESULTS`, `"lost"`, `RunEnded{abandoned}`, frozen payload, `score > 0` | H1 fails / H2 passes |
| `survival-run.test.ts` | `survivalHasNoVictory` both directions | `R-1.12`'s negative shape |
| `classic-run.test.ts` | manual exit ⇒ `RUN_RESULTS`, `"lost"`, `RunEnded{abandoned}`, `mode === "classic"`, outcome `!== "failure"` | H1 fails / H2 passes |

Before B3 the answer was **H1**. It is now **H2**, and these tests are what say so.
Read together with the red terminal tests, a reader gets the true picture:
**the path is built; the trigger is a separate unbuilt capability.**

### 6.5 `task-12` ordering — stated as the lead required

**I did B3's work first and did NOT touch either fixture's tape.** The
`move: {x: 0, y: 0}` tape at `classic-run.test.ts:92` is **still exactly as
`task-12` found it**, and the file is free for `task-12`. My additions to that file
are new `it(...)` blocks and the header/message text; the tape constant and the
existing region-1 test are untouched. The two tasks can be applied in either
order — **B3 first, then hand off.**

Note for `task-12`: measurements recorded from B1's work show a steering tape that
stops within `PORTAL_ACTIVATION_RADIUS_M` of region 1's anchor `(25, -25)` **does**
charge the portal (`PORTAL_CHARGING` at tick 9902, region 2 at tick 9991). But the
run then stalls at region 2's `GATE_ENCOUNTER` from tick ~19892 to 200000 because
**the guardian never dies** — `bossEncountersFor(world)[0].health` is pinned at
2700.2083…, unchanged across 3000 ticks. So a tape fix alone will **not** turn
`classic-run.test.ts` green; the boss needs a damage path, which is the same
missing capability as §6.2(b).

---

## 7. Files written or edited

**New**

| File | Lines | Purpose |
|---|---|---|
| `src/sim/progression/run-result.ts` | 474 | `RunResult`, `buildRunResult`, `RULEBOOK_OUTCOME` (`10:386`) |
| `src/sim/session/run-termination.ts` | 432 | the decision: `R-7.8` predicate, `R-1.14` transition, `RunEnded` |
| `src/sim/systems/run-termination-system.ts` | 151 | `RunTerminationSystem@1500`, phase mask, payload composition |
| `tests/unit/session/run-termination.test.ts` | 392 | 14 tests, both directions + mutations |
| `tests/unit/progression/run-result.test.ts` | 290 | 16 tests, vocabulary + `R-1.13` score control |

**Edited**

| File | Lines | Change |
|---|---|---|
| `src/sim/session/index.ts` | 59 | re-export the termination vocabulary |
| `src/sim/systems/registry.ts` | 234 | **one** appended entry (`RunTerminationSystem@1500`); no renumber |
| `src/sim/bootstrap.ts` | 536 | `terminationScratch` field on `Sim` |
| `src/sim/progression/constants.ts` | 115 | `SURVIVAL_SCORE_PER_SECOND` (`R-1.13`) |
| `src/sim/progression/index.ts` | 77 | re-export `./run-result` |
| `src/content/hazards/constants.ts` | 226 | `PLAYER_DEATH_LOCKOUT_S` (`R-7.8`) |
| `src/content/hazards/index.ts` | 121 | re-export it |
| `tests/headless/survival-run.test.ts` | 403 | corrected 3 stale claims; +2 passing tests |
| `tests/headless/classic-run.test.ts` | 349 | +1 passing test; tape untouched |
| `tests/unit/spawn/budget-wiring.test.ts` | 497 | registry count `18 → 19` |

---

## 8. Verification completeness — what I could NOT verify

Stated plainly (`AGENTS.md` §6 — known limitations up front):

1. **The gate fixtures are not green.** §6. They cannot be made green without a
   player entity and a damage path, neither of which is this change's to invent.
2. **The `R-7.8` death path was never exercised by a real damage event.** Its tests
   use a **synthetic** `Player` store + `Health` row, and the test comments say so.
   The rule is held to account; the *live* trigger is not proven because it does
   not exist. This is the central PARTIAL.
3. **The 5 stale-digest failures are the lead's and were not touched.** Neither
   re-run to confirm attribution beyond the baseline comparison in §2.1.
4. **No browser evidence.** B3 touches no render/UI surface, so this is
   **complete-sim / unverified-render** by construction — and there is no results
   screen to capture, since M7 owns that and the brief forbids implementing it.
5. **`A-B3-1` is raised, not resolved.** The vocabulary divergence is expressed in
   exactly one place and is testable, but the underlying type is still a second
   vocabulary until the coordinator retypes it.
6. **I did not run the browser suite** (`pnpm run test:browser`) — out of the
   brief's scope and it would start a dev server.

---

## 9. Three-state honesty check

**PARTIAL.**

- **Closable and closed:** Part 1's path (built, registered, proven end to end on
  both modes, both directions, 4 mutations kill tests) and Part 2 in full
  (474 lines, option (i), 16 tests, doc amendment raised).
- **Not closable by this worker:** Part 3's green. The blocker is a **missing
  capability**, not a missing fix — no player entity, no damage source, no
  rulebook constant for player health, and a measured 0 `DamageDealt` events.
  Inventing any of it would violate `AGENTS.md` §5 and §1.
- **Recommended next owner:** a task that creates the player entity + health row
  and wires `R-11.10`'s attack execution to it. `classic-run.test.ts` also needs a
  boss damage path (§6.5) before its tape fix can matter.

---

## 10. Conclusion

`R-1.12`'s Survival end condition was **unreachable** — `run.outcome` had one
writer and it wrote `"won"`. That is now fixed: `RunTerminationSystem@1500`
performs the run's terminal transition, writes `"lost"`, emits `RunEnded` in the
event catalogue's vocabulary, and builds `R-1.11`'s payload through the module
`10:386` names as its owner.

**The fixtures stay red, and that red is now precise.** It no longer says
"termination is unimplemented"; it says **"nothing can kill the player."** Those
are different findings, and separating them is the substance of this report.