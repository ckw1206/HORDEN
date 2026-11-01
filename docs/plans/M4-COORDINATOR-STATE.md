# M4 — coordinator state (this seat's own record)

**Owner:** the M4 seat. **Started:** 2026-11-01.
**Reads with:** `M4-HANDOFF-from-coordinator.md`, `M4-COMPLETION-CONTRACT.md`, `M4-INHERITED-STATE.md`,
`M4-enemies-and-spawning.md`.
**Purpose:** this seat's running record — what is measured, what is assumed, what is open. It is
**not** the handoff artifact (`docs/plans/M4-handoff.md`, `M4-COMPLETION-CONTRACT.md` §1).

---

## 1. Baseline, re-measured by this seat on a clean tree

`dev` @ **`2f9ac20`**. Working tree clean of source files; `git status --porcelain -uall -- src/` → empty.

| Command | Measured |
|---|---|
| `pnpm run typecheck` | **exit 0** |
| `pnpm run lint` (eslint + depcruise + prettier --check) | **exit 0**, 173 modules / 618 dependencies, "All matched files use Prettier code style" |
| `pnpm run test` | **976 passed / 117 files** |
| `pnpm run test:determinism` | **40 passed / 8 files** |

**M4 write scope is EMPTY.** `src/sim/spawn/`, `src/sim/ai/`, `src/sim/boss/`, `src/content/enemies/`
do not exist. M4 starts from nothing.

---

## 2. A coordinator error, recorded against this seat

**At 23:33 this seat measured `git status` and saw partial M4 files in the working tree**
(`src/sim/spawn/{constants,difficulty,archetype-table}.ts`, `src/content/enemies/{types,archetype-stats}.ts`,
~119 appended lines in `src/content/keys/index.ts`; typecheck failing on one TS6133, prettier failing on 6 files).
**It dispatched a task to green them.**

**That measurement was stale by the time the dispatch landed.** Between the measurement and the dispatch,
the milestone-gate coordinator removed those files from the repo and archived them to `/tmp/m4-partial/`,
writing `M4-INHERITED-STATE.md` at 23:34. The dispatched task's premise was false, and so was its
"178 modules" depcruise figure (actual: 173).

**The dispatched worker refused the task instead of executing it**, on the correct grounds that writing
~1400 lines of unreviewed code into a clean tree to repair a defect that exists only in an archive would
violate `AGENTS.md` §5 and §6 and would manufacture a milestone-scope decision under cover of a
formatting fix. **It was right; the task was withdrawn and deleted unexecuted.**

**Lesson carried forward, stated as a rule for this seat:** *a dispatch spec is a measurement with a
timestamp. Re-measure the tree immediately before dispatch, or the spec may describe a tree that no
longer exists.* This is `AGENTS.md` §6's "verify your control variable actually varies" applied to the
coordinator's own inputs.

---

## 3. The archive at `/tmp/m4-partial/` — status: UNREVIEWED, NOT ADOPTED

1399 lines, 6 files, citing `R-11.1`–`R-11.20`. Per `M4-INHERITED-STATE.md` §2 it is a **starting point,
not a foundation**: never tested, never through a gate, and **this seat owns it and its review obligation
from the moment any of it is used**.

**Status: citation verification in flight** (assigned to `fix-partial-green`). Until that returns, this
seat treats the archive as *untrusted input* and does not build on it. **Discarding it is a legitimate
choice** and is the default if verification finds uncited or contradictory numbers.

---

## 4. Open decisions — all adjudicated, none blocks M4

Full reasoning in **`M4-DECISION-ADJUDICATION.md`**. Every claim below was re-verified by this seat
against the files, not taken from the scout's report (§6: a self-report is not evidence).

| # | Question | Owner | Blocks M4? | Interim decision (owner's call, §8) |
|---|---|---|---|---|
| **A-1** | `15` Deferred item 9 — dev overlay's debug channel | `02` | **No** | Option (b)'s shape: T12 stays in L5 `src/ui/debug/**`, extends M1's overlay. M4 does **not** add a third projection to L2 — that is `02`'s amendment. If the dev-only projection is absent, the cap view ships **visibly disabled and labelled "not in this phase"** (§5's legal partial state), never a control that renders but does nothing. |
| **A-2** | O-1 `essence` undefined (`11:566`) | `04` | **No** | **Re-routed off M4 entirely.** The missing member is an `UpgradeEffect` (M3's scope, consumer already landed at `offer-generator.ts:23-29`); `R-9.6`'s cap path mutates `run.essenceEarned` directly and never routes through it; M4's drops duty is R-9.3's *banked* Essence. `grep -c essence docs/plans/M4-enemies-and-spawning.md` → **0**. The handoff's *"unblocks three rules"* is right about the rulebook, **wrong about M4's exposure** — reported upward, not silently dropped. |
| **A-3** | E1 `content/elites/` vs `content/enemies/elites/` | `10` | **No** | Proceed on **`10` §7.3's path** (`src/content/enemies/elites/**`) — the interim position `15` §10.1 E1 records, and now 4-to-1 on evidence *inside* `10` (`:116`, `:314`, `:1113-1114` vs the lone `:70`). M4 does not wait. |

**NEW dispatch hazard found and recorded (A-3).** `15:1326`'s citations are **stale**: it cites
`10:986-987` (now **test code**: `it("IR-7/IA-2"…`) and `10:1129` (now §7.4a's tail). The real
locations are `10:1113-1114` and `10:1276`. **A worker dispatched off E1's citations reads the wrong
text** — so this seat dispatches off the verified locations, never E1's.

---

## 5. Gate shape for M4 (from `15` §5 M4, `18` §4.2)

**Deliverable.** *"The director holds the caps under the stress scene; boss FSM steps deterministically."*

**Roles.** R1 (correctness), R2 (architecture, 3 lenses), R3 (**independent** — pooling/caps), R4 (human playtest).

**Headless gate.** Stress scene (`13` §10) holds `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY` without
allocation in the hot path; boss phase transitions step deterministically; measured numbers pasted.

**R4 rows (owner-accepted, not machine-verified).** `pnpm feel --fight` → `artifacts/playtest/M4-fight-30s.webm`
(30 s unedited continuous) + `M4-caps.json`; `pnpm feel --stress` → `artifacts/playtest/M4-stress.png`
+ counter sample. **These commands do not exist** and currently fail silently (`M4-GATE-INPUT-playtest-harness-gap.md`).

**Closing rule.** A round ends when a round produces **no blocker and no high finding** (`AGENTS.md` §9).

---

## 6. Measured evidence collected so far (pasted, never estimated)

### 6.1 The `R-11.14` cap invariant, measured under load (task-3, `m4-spawn`)

Probed by driving the real `stepSpawnDirector` in **Survival** (no waves, `06` §8.3, so the cap is the
sole limiter):

```
t=0       alive=0    acc=0.025
t=50000   alive=250  acc=20.000
t=400000  alive=250  acc=20.000
```

**Exactly `MAX_ENEMIES_ALIVE` = 250, accumulator pinned at the `SPAWN_BUDGET_BACKLOG_MAX` = 20.000 clamp.**
The cap held, and `R-11.12`'s clamp **deferred** rather than banking past the backlog or dropping pending
points — which is the behaviour `M4-enemies-and-spawning.md` T7 specifies.

**A wrong-premise diagnosis worth recording.** The first version of this probe ran **Classic** and measured
**247**, which looks like a cap failure. It is not: a Classic run has only 5 waves, and the director correctly
idles once the region's waves complete (`R-1.6`). The worker diagnosed this as a **wrong test premise rather
than an implementation fault**, moved the assertion to Survival where the cap is the sole limiter, and recorded
the reason *in the test*. That is `AGENTS.md` §6's "verify your control variable actually varies" applied to a
test's own setup — a 247 that had been "fixed" by raising a cap would have been a rulebook violation hiding
behind a green test.

### 6.2 Defects found by workers in their own work (all fixed, none self-reported as clean)

| Worker | Defect found in own work | How found |
|---|---|---|
| `m4-enemies` | NS-1 branch on `attack.kind`; `IR-7/IA-2` import into an `internal/` subtree; `IR-9` token in its own JSDoc | Architecture gates — **fixed the rules, not the tests** (replaced the branch with a kind-keyed table rather than renaming to dodge a regex) |
| `m4-ai` | **`isEntityActive` read `R-7.6`'s `NO_TICK = -1` sentinel as "already dying", filtering out every live entity** — the system ran and silently moved nothing; the `R-11.7` leash-return ran on `IDLE`, every enemy's *initial* state, overwriting each module's intent; the AI at order 200 queried the grid `CollisionSystem` rebuilds at order 900, i.e. **last tick's** positions | Two failing tests it owned — investigated as **implementation bugs, not test expectations**, and added assertions rather than weakening them |
| `m4-spawn` | `stepWaveClock` advanced at most **one** wave boundary per call, so a call spanning a wave end *and* a pause end **silently dropped waves** (measured: `dt=400s → wave=4`; after fix `wave=5`); plus a bogus test premise and a `nextFloat()`/`nextU32` draw-counting error | A failing test it owned — traced rather than adjusted |

**`AGENTS.md` §4's operational definition of a bad test** — *"a test that still passes when the implementation
body is deleted"* — was **actually performed**, not asserted, by two workers:
- `m4-enemies`: deleted the `rush_detonate` registration → 4 tests failed; corrupted an `R-11.2` row → tests failed; both restored, 45/45 green.
- `m4-ai`: deleted its own `REGISTRY_DEFS` line → all 5 registration tests failed; restored. **This is the guard `m4-boss` and task-6 were told to copy**, because a clobbered registry entry is not a type error — the losing system simply never runs.

### 6.4 Owner labels must be *derived from the path*, never recalled

**Two owner inversions happened this session, in opposite directions, both about the same pair of
directories** (`src/sim/spawn/**` = task-3/`m4-spawn`, `src/sim/boss/**` = task-5/`m4-boss`):

1. This seat relayed a finding and wrote *"These five are yours; `m4-spawn` and `m4-ai` are clear"* — **two
   clauses that contradict each other**, with the file paths (`src/sim/boss/**`) resolving it against the
   prose. The worker refused the instruction, correctly, rather than editing another owner's module.
2. The same worker had earlier mislabelled `src/sim/boss/**` as task-4's in its own report.

**Neither party was reading the path at the moment the name was written.** The sharpened rule, adopted from
the worker's own phrasing:

> *A dispatch that names an owner in prose needs the path next to the name, because the prose is the part
> that drifts. Every inversion this session was resolvable in one command — `ls` on the directory, or `grep`
> for the writer's signature — so the cheapest guard is to make the owner label **derived** rather than
> **recalled**.*

**Consequence for the handoff:** the per-task ownership table in `M4-handoff.md` states each task's owner
**and** its write-scope paths together, so a reader verifies the pairing in one command instead of trusting
prose. **A label without a path is a recollection.**

---

### 6.6 The golden-tape fixtures are stale — and the first "pre-existing" claim was FALSIFIED

**The claim.** `m4-spawn` (task-10) reported the 4–5 determinism hash failures as **pre-existing at HEAD**, with a
three-way control: (1) `SpawnSystem` removed from the registry, (2) its four source files stashed, (3) restored.
All three states failed identically.

**The falsification.** This seat checked out **pristine `2f9ac20` into a separate git worktree** and ran the
suite there:

```
/tmp/m4-head-check   (detached HEAD 2f9ac20)
  Test Files  8 passed (8)
  Tests       40 passed (40)      <- GREEN at HEAD
```

**At HEAD the suite is 40/40 green; the working tree is 48 passed / 5 failed.** The failures cannot be
pre-existing, because they do not exist at the commit M4 started from.

**Why the worker's control failed to detect this.** All three of its states **left the tree's other M4 changes
in place**, so all three reproduced the same failure for the same unremoved reason. **The control variable did
not vary the thing it claimed to vary** — `AGENTS.md` §6's M0 lesson, third form, exactly as recorded there:
*"a probe 'proved' a port-capture bug using a command that did not change the port, so the expected and buggy
values were identical and the experiment could not distinguish the two hypotheses."*

**The actual cause — identified, and it is a legitimate consequence of M4.** Verified at HEAD:
`grep -c SpawnSystem src/sim/systems/registry.ts` → **0**. At HEAD the registry has **no spawn system, so
golden-tape replay never spawned anything.** M4 adds `spawn-system.ts` (order 300) and `bootstrap.ts:352`'s
`INITIAL_PHASE = "RUN_ACTIVE"`, so **`SpawnSystem` now executes during replay and consumes `STREAM_SIM`**,
changing the `R-16.5` digest. The director state also replaced a two-field stub, and the manifest path moved to
`["budget","accumulator"]`. **All three are legitimate; the recorded fixtures simply predate them.**

**The distinction that must not be lost.** The 5 failures say the **recorded constant is stale**, *not* that the
sim became nondeterministic. The worker's own determinism test proves same-seed→same-digest and
different-seed→different-digest **in the same tree**. **Those are different claims and conflating them would hide
a real regression.**

**Disposition — a milestone decision, not a worker fix.** Regenerating `tests/fixtures/replays/golden.bin` and the
recorded `expectedHash` values must be a **deliberate, reviewed act carrying its own evidence**, because it is
precisely the change that could launder a genuine determinism break. The worker was **right to refuse** to
regenerate it as a side effect of a wiring task, on its own stated grounds: *"a regenerated tape silently blesses
whatever changed."* Routed by this seat; `tests/determinism/**` and `tests/fixtures/**` are outside the worker's
scope.

**Second instance of the same lesson this session.** A worker's failing *vacancy* control (`m4-boss`'s
`VACUITY CONTROL: a different seed moves the digest`) was **correct** and exposed a harness defect: its tape's
distance script `((tick*7)%40)+0.5` left exactly one eligible move for nearly every tick, so the seed could not
affect the result. Measured: **60 seeds → 1 distinct move sequence**; after the fix, **9 distinct sequences**.
**In both cases the worker's control was right and the thing it tested was wrong** — which is the control doing
its job.

### 6.5 The unproven seam, stated by its author rather than discovered later

Task-3's worker recorded, unprompted, the limit of its own verification:

> *the director is unit-verified headless but **never exercised in a live tick** — I registered no system, and
> `registry.ts` is serialized under task-4. So `stepSpawnDirector`'s integration with `EnemyAISystem` and the
> enemy pool's real entity allocation is **unproven by me**; only its arithmetic, gating, caps, placement,
> weighting and elite selection are.*

**This is the honest-seam reporting `AGENTS.md` §6 asks for**, and it names exactly the gap the `World.budget`
reconciliation task closes. It is carried into the handoff as an explicit **unverified seam**, not papered
over by the green numbers around it.

---

## 7. Suite trajectory (this seat's own runs, whole tree)

| Point | Result |
|---|---|
| Baseline (`2f9ac20`, clean) | 976 passed / 117 files; determinism 40/8 |
| Mid-flight, all three writers active | 1150 total, 8 failed |
| After `m4-ai` + `m4-spawn` fixed their scope | 1228 total, **1 failed** (5 unused vars, all task-5's) |

**+252 tests over baseline, with the single remaining failure being the `IR-9` control's "sanctioned input must
pass" half** — `AGENTS.md` §6's two-directional requirement, which cannot certify anything while a `src/` lint
error exists. So the last failure is not cosmetic: it disarms the determinism gate until fixed.

---

## 8. The golden-tape root cause, resolved at the line (this seat's ruling, and its own error)

**This seat's `task-12` framing was wrong in its mechanism and right in its consequence.** The cause was found by
`m4-spawn` bisecting further after this seat falsified its "pre-existing" claim.

**At the line — `src/sim/hash/state-hash.ts:199`:**
```ts
h = fnv1a64String(h, `${field}.${path.join(".")}`);
```
**The path *string literal* is folded into the digest.** So renaming the director's field
`budget`→`accumulator` changes the folded token `"budget.budget"` → `"budget.accumulator"` and moves **every**
digest, **independently of the accumulator's value**. Measured proof of independence: zeroing the accumulator
while keeping the rename still gave 5 failures; keeping the legacy name dropped it to 2.

**This seat's ruling was insufficient and the error is this seat's.** The instruction was *"keep the manifest key
`budget` and fold-order position 8 exactly as they are."* That was followed literally and was **correct as far as
it went** — but the manifest declares a **two-element path**, and this seat reasoned only about **element 0**.
Preserving the key while renaming element 1 preserves *ordering* but not the *token*. **`state-hash.ts:196-199`
was in front of this seat during adjudication and line 199 was not read**; the manifest was read instead of the
fold.

**Ruling: option 1 — preserve the contract.** The director's field is named `budget` and the path is
`paths: [["budget","budget"]]`, **byte-identical to HEAD**; `src/sim/hash/**` and the three hash test files are
reverted to HEAD (`git diff` empty). Rationale: the field name is **hash input, not a label**, so `budget` is now
a contract-level identifier rather than a style choice, and `R-16.5`'s contract must not move for a naming
preference. `World.budget` remains `R-11.12`'s accumulator, spelled exactly as `02` §2.2's row names it — so the
design docs stay accurate as written.

**The decisive experiment was the worker's, not this seat's.** This seat's worktree experiment proved the
failures were M4-caused; it could **not** isolate which part, because every variant retained all other M4 changes
(`AGENTS.md` §6's third form — the control did not vary the axis it claimed to). The worker's control — reverting
**only its four files** to HEAD while keeping every other M4 change — gave **53/53 green**, and the
legacy-name variant's 5→2 decomposition separated the value-independent path-token failures from the two genuine
live-state ones.

### 8.1 The cause is now SINGLE and MEASURED by this seat

Removing one line from `registry.ts`:
```
with SpawnSystem registered:   4 failed / 49 passed (53)
with SpawnSystem removed:      1 failed / 52 passed (53)
```
**3 failures are `SpawnSystem` running in `RUN_ACTIVE`** (`spawn-system.ts:169` `phaseMask("RUN_ACTIVE")`,
`:189` `STREAM_SIM`, `bootstrap.ts:352` `INITIAL_PHASE = "RUN_ACTIVE"`, and the harness calls `createSim` +
`stepSimulation` at `replay-harness.ts:213/233`). **The 4th is `lab-recording.test.ts > status`: its tick-0
checkpoint MATCHES while ticks 60 and 120 diverge** — divergence accumulates from stepping. **At pristine HEAD
that whole file passes 5/5, so it is NOT pre-existing** (a worker reported it as pre-existing; incorrect, and
corrected in writing to the worker and in `task-12`).

**The failing member is order-dependent** — `damage` in one full-suite run, `status` in isolation runs. Recorded
in `task-12` as its own item to investigate.

**Ruling: regenerate deliberately (option (a)).** Rejected option (b) — pinning a non-spawning phase — because
`replay-harness.ts:229-231` says the harness was written around the spawn system's **absence** (*"M1 ships no
spawn system, so the harness seeds literal rows"*), and M4 removes that absence. Pinning would preserve the
fixture by **excluding the very system the milestone adds** — `AGENTS.md` §5's fake-functionality shape at the
test level. `RUN_ACTIVE` is where a real run spends its time.

---

## 9. The Critical render defect — M4's visual gate evidence was invalid, now being fixed

**Found by `m4-harness`, reproduced independently by this seat.**

`src/sim/ecs/stores.ts:88-96` `SoAStore.forEachRow` hands the **same `this.scratch` object** to every callback
and documents *"do not retain it past the callback."* **Correct by design.** The consumer violates it:
`publish-render-snapshot.ts:312-327` does `scout.rows[count] = row`, retaining one reference N times, and line
166 reads `scout.rows[i]` — so **every entity in the published snapshot gets the LAST row's position.**

**This seat's independent reproduction (~10 lines, no browser):**
```
all same object: true
x values: [ 40, 40, 40, 40, 40 ]      ← written 0,10,20,30,40
```

**Measured impact:** the store holds 251 rows at correct distinct positions/tints; the snapshot emits 251 rows
all at one point. This seat's own PNG decode of `M4-stress.png` corroborates: 175 distinct colours, but the only
entity tint present is `(219,107,66)` at 1428 px — **one `R-11.16` lane, not five.**

**The command and counters were honest** (`enemiesAlive=250/250`, `droppedByCap=0`, accumulator pinned at 20.0)
**but the picture did not show the scene the R4 row claims.** Routed as `task-14`; the producer is explicitly out
of scope — **the consumer is fixed, not the store contract** (`AGENTS.md` §1).

**`m4-harness` declined to complete task-7 on top of this**, writing: *"The command is honest; the picture it
captures is not yet the scene the row claims to show. Completing the task would assert that half delivered, and
I would be asserting it on top of a defect I know about."* **This seat had left a "record it as a known
limitation" exit open and the worker declined it.** Recorded as the third instance this milestone of a worker
refusing a convenient completion, and every time it was right.

### 9.1 Fixed and verified by this seat (`m4-snapshot`, task-14)

`src/sim/snapshot/publish-render-snapshot.ts` only — **76 insertions / 17 deletions**; `src/sim/ecs/stores.ts`
**0 changes** (the consumer was fixed, not the producer — `AGENTS.md` §1).
```
:94    interface ScoutRow { x, y, z, rotY }        per-slot mutable DESTINATION
:163   rows: ScoutRow[]                            preallocated, grown in lockstep with indices
:378   slot.x = row.x ?? 0                         COPY, not reference retention
```
**Verified by this seat at the line and by test:** `grep` confirms the copy is present, `stores.ts` is
`git status --porcelain`-clean, and the new file runs **5 passed (5)**.

**Its vacuity control is real and was actually run** — reverting `collectRows` to `scout.rows[count] = row` fails
**all 5** tests, with the collapse signature in the output: `expected [ { x: 40, z: 400 }, …(4) ]`,
`expected 1 to be 64` (one distinct position instead of 64), `expected 1 to be 5` (one tint lane instead of
five). That is `AGENTS.md` §6's falsifying direction, and it is why the fix is trusted rather than the summary.

**Why the defect was invisible until 250 entities — a test-suite defect found by the worker.** Every
pre-existing snapshot test used a stub handing a **fresh object per callback** (`snapshot.test.ts:25`,
`snapshot-conformance.test.ts`), so the real one-scratch-object reuse contract was **never exercised**. The new
test's stub reproduces the real contract. **A stub that is more forgiving than the thing it stands in for cannot
find a defect in the consumer** — recorded as this session's instance of `AGENTS.md` §6's *"a test whose result
is the same under both hypotheses is not evidence."*

**Honesty boundary the worker drew itself:** it verified the **data** the snapshot publishes (64 rows → 64
distinct positions, five `R-11.16` lanes distinct) and explicitly did **not** run the feel harness or inspect
pixels. **So the render-side claim is unverified until `m4-harness` re-captures** — stated rather than implied.

---

## 10. Registry, verified at runtime by this seat

**14 entries, strictly ascending, all 13 pre-existing orders unchanged:**
```
EnemyAISystem 200 · SpawnSystem 300 · TargetingSystem 600 · AbilitySystem 700 · ProjectileSystem 800
CollisionSystem 900 · DamageSystem 1000 · HealthSystem 1050 · StatusEffectSystem 1100
ExperienceSystem 1125 · LevelUpSystem 1150 · BossSystem 1300 · RewardSystem 1400 · CleanupSystem 1600
count: 14   ascending: true
```
`RewardSystem@1400` sits after `HealthSystem@1050` (which writes deaths) and before `CleanupSystem@1600` (which
reaps) — correct per `R-5.14`, and consistent with `R-7.6`'s *"the same tick `health ≤ 0` is first observed"*.

---

## 11. The dominant finding class: design names with no declaration site

Raised by workers, verified by this seat, and **the thing the handoff must carry**:

| Name | Where it exists | Code declaration site |
|---|---|---|
| `PERF_ORB_LIVE_SOFT_CAP` | `13` §3 row 7, marked *"new (this document)"* | **none** — zero matches in `src/` |
| `POOL_ORB_CAPACITY` = 768 | same row, *"(new)"* | **none** |
| `POOL_ENEMY_CAPACITY` | `15` §5's M4 gate names it | **none** (see `task-11`) |
| `ELITE_HEAL_GLOBE_CHANCE` / `_AMOUNT` | `01-core-rules.md:982` only | **none** — no constant, no loot registry, no globe entity |
| the `Enemy` component store | implied by `06` §2.1's per-enemy fields | **none** — `createM2ComponentStores` has 4 stores, no `Enemy` |
| `lootTableId` | `06` §2.1 | branded optional string with **no producer** |
| `spitter_bolt` | `06:144` | **absent** from `src/content/abilities/` (see `task-9`) |
| `R-7.9` cull-by-distance | `02` §5.3 row 5 names it as part of `SpawnSystem` | **not implemented** — needs live positions |

**None of these is a worker defect.** Each was correctly refused rather than invented, per `AGENTS.md` §8. **The
handoff must state that M4's measured gate passes *and* that these named seams are still owed by the design set**
— not that M4 is simply green.

**Coordinator errors caught by workers this session: 12.** The pattern is stable enough to state plainly: **a
dispatch spec describes the system as this seat believes it to be, and a worker's first job is to measure it.**
The most recent: the task-6 spec asserted `startRunLoadout` "needs the `R-15.8` creature records" — the worker
read `loadout.ts:39`, found it takes `AbilityDef`s with **zero** creature dependency, and falsified the premise.

---

## 12. Review round R1 — five fresh reviewers, one frozen revision, and the milestone's biggest finding

**R1 was conducted against `dev` @ `2f9ac20` with the working tree as it stood (43 entries, 0 staged).** Five
reviewers, each a **fresh session that did not author the slice it reviewed**, each given **one narrow slice**:

| Reviewer | Slice |
|---|---|
| `m4-spawn` | the `R-11.14`/`R-11.12` cap invariant — *"falsify it, not confirm it"* |
| `m4-boss` | `src/sim/boss/**` + `src/content/bosses/**` — deterministic FSM stepping |
| `m4-ai` | `src/sim/ai/**` — the four self-reported bug fixes, plus the staleness class |
| `m4-harness` | the R4 playtest evidence and its own census instrument |
| `m4-snapshot` | the scratch-retention class tree-wide + the `stores.byName` seeding seam |

### 12.1 THE FINDING THAT MATTERS — M4's headline evidence was mislabeled (Blocker, accepted)

`m4-spawn` falsified the **evidence** for the invariant rather than the invariant:
```
src/sim/systems/spawn-system.ts:153-160
  function concurrentEnemiesAlive(): number { return 0; }
  function livePooledEnemies(): number { return 0; }
src/sim/spawn/caps.ts:33-35   canSpawnUnderConcurrencyCap(n) { return n < MAX_ENEMIES_ALIVE; }
```
**`spawnGuard(0, 0)` always returns `Ok` — `0 < 250` is unconditionally true. The concurrency branch at
`spawn-director.ts:307` is UNREACHABLE in production.** This seat then traced the headline's origin and it
settled the question:
```
tests/unit/spawn/spawn-budget.test.ts:36   concurrentEnemiesAlive: 0      ← injected SpawnDirectorWorld
tests/unit/spawn/spawn-budget.test.ts:63   stepSpawnDirector(state, emptyWorld(), 1, …)   ← direct drive
```
**The `t=0/50000/400000 → alive=250, acc=20.000` figure was produced by driving `stepSpawnDirector` DIRECTLY
with an injected world — never by `stepSimulation`.** This seat quoted it in task-3's acceptance and carried it
as M4's headline evidence **without checking which harness produced it**. That is a §6 failure (*"a worker's
report is a self-report, not evidence"*), and it is **this seat's most consequential error of the session.**

**The axis-variation that made it decidable** (the M0 lesson applied to this seat's own evidence):
```
concurrency=  0 → budget= 0.233333 attempts=1
concurrency=249 → budget= 0.233333 attempts=1
concurrency=250 → budget=20.000000 attempts=0   ← clamp, defers
concurrency=251 → budget=15.623958 attempts=0   ← NOT clamped to 20; undershoots
```
**The two limits separate, which the headline never did.** And `251` undershooting shows `alive ≤ 250` is
**emergent from the guard, not enforced by it** — not an `R-11.14` violation (nothing spawns), but the
invariant is weaker than "holds the cap" implies.

**The test the milestone was missing — hold, then release:**
```
600 s AT the cap       → budget = 20.000000
first tick AFTER release → requests = 20, budget = 0.000000
```
**That discriminates clamped from banked; `20.000` alone does not** — a banking implementation also reads
20.000 while held. `R-11.13` is genuinely implemented **and now genuinely evidenced**. This test replaces the
headline as M4's cap evidence.

### 12.2 All other R1 findings, dispositioned

| # | Finding | Severity | Disposition |
|---|---|---|---|
| B1 | Cap branch unreachable; headline mislabeled as end-to-end | **Blocker** | **ACCEPTED** — evidence withdrawn; gate sentence qualified |
| H1 | `spawn-system.ts:178` reads `world.progression.level` at order 300; written at 1125 | High | **ACCEPTED** — 2nd instance of the staleness class |
| H2 | `R-12.12` summon layer authored, validated, unit-tested, **never executed** | High | **ACCEPTED** — `15:851` names `boss-summons.ts` an M4 deliverable, so M4's gap |
| H3 | Census tool reports "5 of 5 lanes" for lanes **stacked in one block** | High | **ACCEPTED** — instrument unsound; 623-cell spatial measure is the sound one |
| H4 | `m4-ai`'s fix (a) is unprotected, **and the bug it claimed does not exist** | High | **ACCEPTED** — self-retracted by its author; three real bugs, not four |
| M1 | `Boss` store declared `=hashed` but never built; `state-hash.ts:285` silently skips | Medium | **ACCEPTED** — claim-scope correction; documented deferral, not a regression |
| M2 | Palette hard-coded in the verifier, duplicating `lab-renderer.ts:33-41` | Medium | **ACCEPTED** — §1 single-owner violation; lane 2 already off by one (76 vs 77) |
| M3 | `hotPathAllocs += 0` is a tautology; gate clause not machine-checked | Medium | **ACCEPTED** — honest phrasing is "allocation-free by inspection" |
| M4 | Pool claim is arithmetic (`enemiesAlive + 12`), no pool object | Medium | **ACCEPTED** — "pool modelled; not exercised" |
| M5 | Purity test exercises a fixture-local arrow fn, not a registered module | Medium | **ACCEPTED** — would pass with `behaviours/` deleted |
| M6 | `behaviours/` allocates ~3 objects per `think` | Medium | **ACCEPTED** — §4 hot-path; `steering.ts` uses scratch correctly |
| M7 | Two samples leave half the 30 s window without counter evidence | Medium | **ACCEPTED** — row's literal wording holds; stronger does not |
| M8 | `replay-harness.ts:227` cites *"M1 ships no spawn system"* — false since M4 | Medium | **ACCEPTED** — stale reason; seed is still necessary |
| L1 | `selectedMoves` full array copy per selection (O(n²)) | Low | **CARRIED** to M5 |
| L2 | `targeting-system.ts:23-25` doc claims no allocation; allocates 2 objects/tick | Low | **ACCEPTED** |
| L3 | Monotonicity guard uses strict `<`, so two equal samples pass | Low | **ACCEPTED** |
| L4 | `targeting-system.ts:152-163` latent aliasing if `Target` flips to AoS | Info | **RECORDED** — no type-system guard |
| — | Vacuous "12 of 18" count (measured **7 of 18**, all `AssertionError`) | — | **ACCEPTED** — this seat propagated an unverified figure |

### 12.3 Findings this seat REJECTED, with the counter-argument

- **`m4-ai`'s proposed purity test** (mutate every reachable input, assert intent unchanged) — **REJECTED as
  unsound**, on `m4-ai`'s own measurement: mutating the input makes it *a different world state*, so a correct
  pure function *must* return a different intent. It produced a false positive on `pursue_melee`, which is
  demonstrably pure. **The sound form is fresh objects with the same values**, which all three registered
  modules pass. This seat's instruction was wrong and the worker falsified it.
- **"Four real bugs in `src/sim/ai/**`"** — **REJECTED**. The `NO_TICK = -1` misread is not a bug: `-1 < 0`
  short-circuits true, so a live entity *is* correctly reported active. **Three real bugs**, with (a)
  reclassified as a readability refactor. Self-retracted by its author before this seat adjudicated.
- **`m4-boss`'s harness-defect hypothesis (this seat's)** — my expectation of a defect in
  `boss-fsm-determinism.test.ts` was **falsified**: max share 14/60, eligible histogram `[[3,600]]`, and
  **three different distance scripts × the same 60 seeds → 9/9/9 identical spread**. The seed drives
  selection; the distance script does not.
- **F5b (harness per-frame allocation)** — **RULED OUT OF M4'S SCOPE**: DEV-gated, never reaches production,
  and §4's hot-path rule governs the shipped path. The exemption is now **stated**, where the worker
  correctly noted it had been an inference.

### 12.4 R1 reviewed a revision that was NOT frozen — a process failure this seat owns

`m4-boss` re-verified after adjudication and found the tree moving: four `src/` files changed within three
minutes, and `tests/unit/spawn/_live.test.ts` failed as *"Cannot find module"* — **a file this seat created and
deleted while confirming B1, with vitest having it queued.** This seat declared the revision frozen and then
wrote to it. **Recording it as the twelfth error: a freeze is a claim that must be enforced, not announced.**

`m4-boss` also caught that **this seat's probe-deletion verification was invalid** — the check was
`git status --porcelain | grep -iE "zz-|probe"`, which matched the always-present
`docs/plans/M3-COORDINATOR-PROBE-*.md` files belonging to *other* coordinators, so a hit was read as clean.
`ls` on the exact path is the correct instrument. **Verifying with a pattern that cannot distinguish the
target from unrelated matches is the same defect as a control that cannot vary its axis.**

### 12.5 A review-round regression, found and repaired

`m4-harness` disclosed that its CLI enumeration loop ran `pnpm feel --lab damage`/`--lab status`, which
**rewrite the tracked `docs/evidence/M2/*.json` by design**, and that it "restored them with
`git checkout --`". **`git checkout --` restored the STALE HEAD versions**, silently reverting
`m4-spawn`'s `task-12` regeneration:
```
docs/evidence/M2/M2-damage-lab.json  tick 60 → 0x3a306b77d17e9318   ← stale HEAD value
pnpm run test:determinism → 2 failed
```
`m4-boss` caught the failures reappearing and reported them; this seat traced the cause to the restore.

**Repaired by writing the measured values back, NOT by regenerating** — a regeneration would have blessed
whatever state the tree was in, which is the precise hazard `task-12` exists to prevent. Restored to
`damage` 60→`0x76d7f6f10e8fb1c7`, 120→`0xfbaaff8f231b12dd`; `status` 60→`0x4c765ec4322785ab`,
120→`0xbb02890d2773eb8a`; tick 0 unchanged in both. Verified: `test:determinism` **53/0**,
`test` **1348/0 (143 files)**.

**Lesson recorded: `git checkout --` is not a safe undo in a tree with uncommitted deliberate changes.** It
reverts to HEAD, and HEAD is three milestones behind. And a `--lab` run mutates tracked evidence by design —
a verification step that rewrites the artifact it is verifying is not read-only.

---

## 13. R1 fix round — three fixes landed, and one correction that must not be absorbed

**Dispatched to fresh authors per `AGENTS.md` §2**, at the team's 8-member limit, so existing inactive
members were reused rather than spawned. Each received the finding with its line-level evidence, the
acceptance criteria, and the coordinator's own errors recorded so they were not repeated.

| Task | Finding | Owner | Result |
|---|---|---|---|
| `task-15` | R1 Blocker B1 — cap branch unreachable, headline mislabeled | `m4-spawn` | **LANDED**, gates verified by this seat |
| `task-16` | R1 High H2 — `R-12.12` summons have zero callers | `m4-ai` | **LANDED**, gates verified by this seat |
| `task-17` | 8 findings across instruments, AI purity/allocation, staleness, stale comments | `m4-enemies` | **LANDED** |

### 13.1 `task-15` — the control that was missing now exists, and this seat reproduced it

`m4-spawn` reported the bypass experiment as **4 failed**; this seat re-ran it and measured **5**:
```
bypass `canSpawnUnderConcurrencyCap` → `return true`, wiring fully intact:
  × R-11.14: the cap branch EXECUTES          × R-11.14: the director DEFERS and holds
  × R-11.14: the two limits SEPARATE          × R-11.14: the count is EMERGENT, not enforced
  × R-11.14: the live path CANNOT exercise the cap — counts are 0
  Tests  5 failed | 28 passed (33)
```
**Worker then self-corrected with the cause: it ran one file, not two** — the 5th failure lives in
`budget-wiring.test.ts`, in the disclosure test the worker itself had written. *"I validated the file I had
in mind rather than the scope I was claiming."* **This is §6's "a claim is only as strong as the enumeration
behind it" — the 4th instance in this milestone, and the first self-caught with its mechanism named.**

**Two further things `task-15` produced that were not asked for:**
- The worker found the test name `"R-11.14 the cap holds in a live tick"` on a body that asserts only the
  **`R-11.13` clamp bound**. **That name is the mechanism by which the defect survived 18 green tests.**
  Retitled, plus a disclosure test with **deliberately inverted assertions** so the day a real counter lands
  it fails loudly rather than the cap silently becoming reachable.
- The worker found a **harness trap in its own first draft**: `stepSpawnDirector`'s `dtTicks` loops
  internally, but `requests.count` resets once per *call* and `d` is computed once from the call's initial
  `runTimeS` — so a **batched** call made the uncapped case read `20.000000`, **identical to the capped
  case**. *"A false confirmation, not a vacuous pass"* — it would have **agreed with the expected value**
  while being unable to distinguish the hypotheses. The assertion only failed because the test also required
  the two runs to **differ**. Documented in the test for the next author.

### 13.2 `task-16` — the count-source wall was on a different axis than this seat framed it

This seat framed the choice as **(A) reorder after `CleanupSystem@1600` vs (B) read a settled source.**
The worker found the real wall elsewhere: **`Summon` is not what its name suggests.**
`sim/combat/summon-store.ts` is **`R-5.16`'s player-owned ability summon** (`owner: "player"`,
`SUMMON_MAX_ACTIVE`) — **a different concept from `R-12.12`'s hostile boss adds.** This seat had listed
`Summon` among four existing stores as though it were a candidate source; **using it would have been a
category error.** Three candidates were rejected, each decisively:
- **`handles.liveCount`** — counts player, projectiles, orbs. *"Worse than no count: it makes the boss stop
  summoning when the player's projectiles fill the table, and looks like it works."* §5 fake functionality.
- **An `Enemy` store** — **`store-order.ts` merely *names* it**; `targeting-system` already reads it as a
  defensive `undefined`. **A name in a manifest is not a declaration site** — the milestone's dominant class.
- **`spawnScratch.requests`** — reset to `count = 0` at order 300 and **drained by nothing**; its own header
  says so. A number that is structurally always zero — the same shape as `task-15`'s defect.

**Chosen:** `livingBossAdds` from a **boss-owned ledger** (legitimate — the boss is the authority on what it
summoned), plus `aliveEnemies` returning **`0` documented in-place as a labelled limitation naming all three
rejected sources.** **The distinction that matters: a `0` that names why it is `0` is a labelled seam; a `0`
from a wrong source is a fabrication.** `registry.ts` was never touched.

**Controls:** post-reap axis reverting only the decrement → **`expected 12 to be +0`**, i.e. **`12` pre-reap
vs `0` post-reap — different numbers, so the control discriminates.** Call removed → **3 tests fail**,
observable in encounter state after a real `stepBossEncounters` transition. Gates verified by this seat:
**1364/0 (144 files), determinism 53/0.**

### 13.3 THE CORRECTION THAT MUST NOT BE ABSORBED — three real bugs, not four

`m4-ai` asked that this be written down rather than quietly absorbed, and it is the same class as the
`R-12.12` boundary above. **Its own earlier task-4 report misattributed a defect:**
- **Fix (a)** — the `NO_TICK = -1` sentinel read — **was not buggy.** `-1 < 0` short-circuits true, so a live
  entity **is** correctly reported active. **Reverting it leaves all 54 tests green.**
- **Fix (b)** — the leash-return on `IDLE` — **was the real and sole cause.** Reverting only (b) fails
  `R-11.8`.

**So `src/sim/ai/**` had THREE real bugs, not four**, with (a) reclassified as a **readability refactor that
fixed nothing.** The worker's own words: *"I found two co-located defects, changed both, watched the test go
green, and attributed causality to both."* **That is §6's error of trusting a fix that worked without
isolating why — self-caught, isolated, and reported.** A future reader looking for a fourth bug must not
find this milestone claiming one.

**This seat's `7 of 18` count was the mirror image:** propagated unverified from a task report. Measured:
**7 of 18**, all `AssertionError`, zero missing-module failures — a genuine control with a wrong number.

### 13.5 THE TASK-SHAPE DEFECT — one task, three slices, two reviewers

**R2 was dispatched as a single `task-18` covering all three R1 fix slices, and then sent to two different
reviewers.** `m4-boss` claimed it first (revision 2, `in_progress`); `m4-ai`'s claim was correctly rejected.
This seat's dispatch also said `expected_revision:1` when the board was at **2** — **so the instruction was
wrong in both halves: ownership model and revision.**

**The worker refused to guess and asked, naming both candidate readings as plausible** — *"which is the test
that an instruction was ambiguous rather than merely incomplete."* Its own words on the cost: *"Catching it
costs one exchange; not catching it costs a wasted review round on a revision nobody intended."* **This is the
correct behaviour and it is the 16th coordinator error, again the same class: this seat wrote the dispatch
from its own model of the board rather than from the board.**

**Resolution — one reviewer per slice, each independence-clean or explicitly declared:**

| Slice | Reviewer | Independence |
|---|---|---|
| 1 — `tools/read-playtest-artifacts.py` | `m4-harness` | authored the instrument; declared its own prior instrument defect |
| 2 — `task-15` cap branch | `m4-ai` | **clean** — no part in `spawn-system.ts`; the fix's author wrote its own control |
| 3 — `task-16` boss summons | `m4-boss` | **weaker** — authored `src/sim/boss/**`; declared, with a behavioural/adversarial mitigation |

**The routing rule this produced, stated so it is reusable: a slice whose fix's author also wrote the fix's
own vacuity control needs a reviewer with no part in the file at all.** `task-15` and `task-16` are both in
that position, and they were split for that reason.

**Also carried from R1's close (§12.4): a review conducted while writers are active reviews a revision that
no longer exists.** The R2 freeze was therefore verified, not announced — **two polls 60 s apart with an
identical tree hash `7ad6faaa…` and identical gate results (1373/0, determinism 53/0) before any reviewer
started.** That is the enforcement R1 lacked.

---

## 14. Review round R2 — the closing round. NO Blocker, NO High on any slice.

**Three reviewers, three disjoint slices, one per slice.** The round's rule is `AGENTS.md` §9: *"a review
round ends when a round produces no blocker and no high finding."*

| Slice | Reviewer | Verdict |
|---|---|---|
| 1 — `tools/read-playtest-artifacts.py` | `m4-harness` | **PASS** — F1 and A2 both closed |
| 2 — `task-15` cap branch | `m4-ai` | **PASS** — Blocker fixed, control IS evidence |
| 3 — `task-16` boss summons | `m4-boss` | **PASS** — wiring load-bearing, proven three ways |

**Severity totals: 0 Blocker, 0 High, 2 Medium, 3 Low.** Both Mediums were dispatched as fixes rather than
absorbed. **The round therefore CLOSES** once `task-19` lands.

### 14.1 Slice 2 — the axis-distinctness result is the best evidence of the round

`m4-ai` reproduced the bypass at **5 failed / 28 passed (33)** — the fix's author had reported **4** because
it ran one file. **Then it ran the two controls against each other and measured an EMPTY INTERSECTION:**

| | unwiring control | cap-bypass control |
|---|---|---|
| failing tests | 7 | 5 |
| **overlap** | **∅** | |

*"Every cap-bypass failure needs the wiring intact; every unwiring failure is insensitive to the predicate."*
**Two controls with no shared failures prove they vary different axes** — which is §6's *"vary axes against
each other, not sequentially"* demonstrated rather than asserted. A single control shows sensitivity to one
thing; the intersection shows **which**.

### 14.2 The class that recurred — a SECOND test name promising coverage it does not provide

`m4-ai` found `budget-wiring.test.ts:367`: the name claims **`R-11.14`**, the body asserts
**`SPAWN_BUDGET_BACKLOG_MAX` — `R-11.13`'s bound** — and its own comment says so. **Verified by this seat at
the line and with a discriminating control:**
```
with the cap predicate bypassed (wiring intact):
  -t "never reports more spawns than the backlog can fund"  →  1 passed   ← insensitive to R-11.14
  -t "CANNOT exercise the concurrency cap"                  →  1 failed   ← sensitive
```
**Same bypass, opposite outcomes ⇒ a real insensitivity, not a judgement call.** The reviewer's diagnosis:
*"the identical class R1 found, **one line away from where R1 found it** — `spawn-budget.test.ts` got its
audit, this file did not."* **So the R1 fix was correct but the audit was not exhaustive.** `task-19` retitles
it and requires **an exhaustive `R-*` name-vs-body audit of that file**, reporting the ones that check out —
because the failure mode is a *third* instance surfacing in R3.

**The reviewer also refined its own Finding 4 after sending it, and the refinement is sharper:** the honest
statement is not *"the body doesn't demonstrate emergence"* but *"the invariant is a property of the spawn
**path**, not of the counter, and nothing yet tests an out-of-band insert."* **The guard defers and never
decrements, so a future path that inserts enemies outside the guard breaks the invariant while the test still
passes.** Rated Low and not blocking — but the accurate wording is what `task-19` must land.

### 14.3 Slice 3 — proven three ways, and the Medium is a real structural one

`m4-boss` reviewing code it authored, with its weaker independence declared and a behavioural mitigation.
**Three independent proofs:** the call removed → **exactly 3 tests fail while the 23 legacy helper tests stay
GREEN** (*"precisely why F1 survived 124 tests"*); the ledger decrement reverted → **`expected 12 to be +0`**
reproduced from its own mutation; and both restored to **exact pre-review hashes**.

**MEDIUM — the `worldEnemiesAliveFor()` seam is documented but NOT SUBSTITUTABLE.** Verified by this seat at
the line: `worldEnemiesAliveFor(): number` takes **no parameters** (`boss-system.ts:138`), and
`raiseSummonBurst(encounter, burstOnEnter)` (`:165-168`) calls it internally with no injection point.
ESM namespace bindings are read-only (*"Cannot set property worldEnemiesAliveFor of [object Module]"*).
**So there is NO way to make the world cap bind through the production path** — the reviewer confirmed the
arithmetic *would* work (`resolveSummon({requested:6}, 0, 249)` → `granted 1, limitedByWorldCap true`; at
`250` → `granted 0`), but only the unit-level function can exercise it.

**Answering the exact question this seat posed — "can `aliveEnemies = 0` mask a real defect once an enemy
store lands?": YES, and the masking is structural.** The current pin `expect(worldEnemiesAliveFor()).toBe(0)`
**will** fail when the store lands, but **as a constant change** — telling an author the number moved, not
that the branch is exercised. **Rated Medium, not High: there is no live defect today; the branch is
unreachable rather than wrong, and the inertness is declared and pinned.** `R-11.14` is inert on the spawn
side too, so this is a known milestone-wide state, not a regression.

**LOW — a stray `src/sim/boss/bs.bak` (20,252 B, not gitignored).** **Verified by this seat and removed.** The
reviewer's reason for checking: *"same class as the `zz-review-probe` stray I caught in R1."* **Two rounds,
two strays — the second found by a reviewer who had learned to look.** §7.1 condition 6 requires the tree to
hold nothing unrelated; **the bailey is clean and the sweep is now part of the pre-close checklist.**

### 14.4 Slice 1 — the instrument defect closed, and the measure question settled

`m4-harness` rebuilding the falsifying input independently rather than accepting the fix:
```
case                     exit  present  spread
a-one-lane                 1    1 of 5   1 of 5
b-stacked  ← PRE-FIX SHAPE 1    5 of 5   0 of 5     ← R1's exact failure, now correctly FAILS
c2-spread (wide enough)    0    5 of 5   5 of 5     ← the tool passes a genuine spread
d-empty                    1    0 of 5   0 of 5
CONTROL: real M4-stress.png 0   5 of 5   5 of 5
```
**Both directions verified: the pre-fix shape fails and a genuine spread passes.** The change is **spatial,
confirmed by reading the code** (`:219` keys a per-lane cell set; `:243` derives `collapsed_lanes`; `:388`
fails on it) rather than a raised colour threshold — **the specific trap this seat warned about does not
apply.** Threshold margin: **40× above the collapsed value, 4.58× below the thinnest real lane.**

**A2 verified with THREE negative controls** — owner missing → `FileNotFoundError` exit 1; owner reshaped →
`PaletteError` exit 1; owner value changed → the tool follows the new value. **There is no stale copy left to
drift, which is the difference between fixing the drift and eliminating the class.**

**The 623-vs-1716 measure question is SETTLED by the person who computed 623.** It reproduced 623 exactly and
confirmed the reconciliation: same measure shape, differing in **sampling density** (R1 sampled 1 px per 16×16
block; the tool scans every pixel) and **aggregation** (summed pairs vs per-lane). **And its own conclusion:
the fix's measure is strictly stronger, because sparse sampling can miss a thin lane entirely — so R1's 623
should not be cited going forward.** A reviewer retiring its own number in favour of the better instrument.

**Self-disclosed LOW (R2-1):** the reviewer's first "spread" probe returned exit 1 — **because its own
synthetic lanes were 39 cells, one under the threshold.** Reported as *"a reviewer's probe failing is not
evidence against the tool"* — **the same discipline that stops a bad probe becoming a false finding.**

### 14.5 The freeze lapsed again, caught independently by TWO reviewers

**This seat declared the R2 revision frozen after two stable polls. It did not stay frozen**, because the
Slice-2 and Slice-3 fix rounds were still writing after Slice 1 was dispatched. Both `m4-boss` and
`m4-harness` caught it independently and reported it rather than reviewing on regardless:
```
00:46:47  src/sim/systems/registry.ts      00:47:44  src/sim/boss/boss-system.ts
00:48:41  tests/unit/spawn/budget-wiring.test.ts   00:48:55  src/sim/spawn/caps.ts
```
**`m4-harness`'s statement of the limitation is the important part:** *"my verdict is valid for the tool at
its 00:36 revision… but §7.1 condition 6 does not hold as of my review, and your freeze poll cannot see
writes that began after it."* **A freeze verified once is not a freeze held** — the poll proves the tree was
still at a moment, not that it stays there. **This is the 17th coordinator error: the same defect as §12.4,
committed again in the round created to fix it.**

**Mitigation actually applied:** each reviewer's verdict is scoped to **its own slice's revision, verified by
content hash** — `m4-boss` recorded `boss-system.ts 58ebfa0c…`, `boss-summons.ts da8271f7…` — and **no
reviewer's slice was touched by another reviewer's write set.** The verdicts hold; the *frozen-revision*
claim does not, and the final freeze must be re-verified after all writers stop.

**Hash-method note:** this seat's tree hash and `m4-boss`'s differ (`7ad6faaa…` vs `2c079d52…`) because the
construction differs — **confirmed method-dependent, not a contradiction.** A tree hash is only comparable
between parties using the identical command, so **content hashes per file are the sound cross-party check.**

---

## 15. R2 CLOSES, and the milestone is handed off

**`task-19` landed and is closed on the board** (created retroactively — see §15.1). **All eight teammates
are inactive; no writer is active on any file.** `AGENTS.md` §9: **a round ends when it produces no blocker
and no high finding. R2 produced none on any of its three slices.**

### 15.1 The `task-19` board defect — the 17th coordinator error

**I dispatched `task-19` by message and never created it.** `m4-spawn` completed the work, then reported
that it could neither claim nor complete the task because `team_task_get` returned *not found*.
**Verified, then created and closed.**

**The pattern, and it is the one that recurred all round:** *a dispatch written from the coordinator's model
of the system rather than from the system.* Three instances — the `7 of 18` count propagated without
re-measurement, "E1 is elite-placement" coined rather than read, and a task id named but never created.
**Each was caught by a worker checking the artifact instead of the instruction.** That is the mechanism that
worked, and it is the reason this milestone's record is trustworthy despite its coordinator's error rate.

### 15.2 The final falsification — contract §4 item 8, run by this seat

**The invariant M4 turns on:** *`R-11.14`'s concurrency cap defers rather than drops, and the guard branch
is reachable.* **Independently broken, wiring fully intact:**
```
$ # src/sim/spawn/caps.ts:34 — predicate forced true, everything else untouched
$ pnpm exec vitest run tests/unit/spawn/budget-wiring.test.ts tests/unit/spawn/spawn-budget.test.ts
  Test Files  2 failed (2)
       Tests  5 failed | 28 passed (33)
```
**`5 failed / 28 passed (33)` — matching the handoff's stated expectation exactly.** This is the **fourth**
independent reproduction (fix author after correcting its own single-file `4`, `m4-ai`, this seat twice).
**Restored:** `diff -q` clean, `FALSIFICATION` count `0`, predicate count `1`, **hash back to
`3947771762…`** — byte-identical to the frozen value — and the suite back to **1373/0**.

**Why this falsification matters more than a green suite:** the R1 Blocker was **that this control did not
exist.** Its absence let a Blocker survive 18 green tests while a test name claimed `R-11.14` coverage.
**The control now exists, is scripted in the handoff, and four parties have measured the same number.**

### 15.3 Final freeze — verified with the method that survives cross-party checking

**Per-file SHA-256, identical across two polls 90 s apart** (00:51:09 / 00:52:58), **and unchanged after the
falsification was restored:**
```
3947771762a43771e7d8a6ce92e753ec5b77e1f6237951bceb6d387f18aa6585  src/sim/spawn/caps.ts
e9d572425d2ae47a93e6e0765b5e99e94b5bedc03e7053ead8d60651f4310deb  src/sim/systems/spawn-system.ts
1852a06aa3191fd6b93dc7163e6552c9075925ebcc262e33a63fcec88de62375  src/sim/boss/boss-system.ts
0747c0561a1c89cc8e24826c29767236d0717035d5357fec6dce5c74306285be  tests/unit/spawn/budget-wiring.test.ts
```
**Gates, re-run on the frozen revision:** `typecheck` 0 · `lint` 0 (prettier clean) · `depcruise` — *no
dependency violations, 238 modules / 908 deps* · `test` **1373/0 (145 files)** · `test:determinism`
**53/0 (9 files)**. **0 staged. `dev` @ `2f9ac20`. No stray artifacts** in `src`/`tests`/`tools`.

**`docs/plans/M4-handoff.md` — 519 lines / 37,175 bytes, both markers verified with `od`:**
```
first non-blank: HANDOFF-COMPLETE: M4     (exact)
last  non-blank: END-OF-HANDOFF: M4       (exact)
SHA-256 b321b6b5…  identical across two polls 75 s apart  → stable
```

### 15.4 A note on this seat's own instrument, because it failed here too

**My first marker check printed `FIRST: MISMATCH`.** The file was correct; **my command was wrong** — a
`[ … ] && echo OK || echo BAD` chain whose exit status propagated from the preceding assignment, so the
`||` branch fired regardless. **Re-checked with `od -c` on line 1: `H A N D O F F - C O M P L E T E :   M 4 \n`
— exact.**

**This is the round's own lesson arriving from the coordinator's side, for the third time** (§14.4's reviewer
probe at 39 cells, `m4-harness`'s sparse-sampling census, and now this). **A verification that reports a
defect is itself a claim requiring verification.** The instrument was changed to print both values literally
rather than a verdict, which is why the second run could not lie.

### 15.5 What this seat did not do, deliberately

- **No commit, no `git add`, no branch, no worktree, no push.** §7.1 authorises a milestone push, but
  **three of its six conditions are the owner's to satisfy, not mine:** condition 3 (the owner accepts the
  capture-only rows) and the M2-evidence hazard below. **The push is the owner's call; the handoff is ready
  for it.**
- **Did not run `pnpm feel --lab damage` / `--lab status`.** They rewrite tracked `docs/evidence/M2/*.json`
  by design and caused an R1 regression. §4.5 records the repair: **written back, never regenerated.**
- **Did not fix the Medium (R2-2) or the Low-prescribed-test (Finding 4).** Both were correctly scoped out
  by the worker that found them, and both are **carried to M5 with proposed shapes** (§5.4 of the handoff).
  **Fixing them now would be the coordinator holding the keyboard and would re-open a closed round.**
- **Did not start M5.** One phase at a time (§5).

### 15.6 Handing to the coordinator

**Read `docs/plans/M4-handoff.md` from disk.** Its §7 names the falsification command and its expected
output so the coordinator can re-run it rather than accept it. **The two claims most worth attacking:**
1. **§2 condition 1** — the headline cap evidence was **withdrawn**; confirm the narrowed statements are
   what the code actually supports.
2. **§2 condition 2's scope qualifier** — "*the boss FSM steps deterministically*" is verified **for the FSM
   in isolation, NOT inside the run's `R-16.5` hash**, because the `Boss` store is declared `hashed` and
   never built. **If that qualifier is wrong, the gate sentence is wrong.**

**Stop after M4. Do not start M5.**

### 13.4 Revisions reviewed, and the standing caution

**Both landed fixes were verified by this seat at the gate level, not from the reports.** The tree moved
during this round by design — three authors held disjoint scopes — so **the R2 review must run against a
re-frozen revision**, and `AGENTS.md` §7.1 condition 6 (*"no other writer is active on any file being
staged"*) is not yet satisfied. **A review conducted while writers are active is a review of a revision that
no longer exists** — the exact failure R1 committed (§12.4) and the reason this section exists.