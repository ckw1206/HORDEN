# B1 — a player position that moves (M6, Job 1 wave 1)

**Task:** `task-5` (board) · **Worker:** `m6-b1` · **Status:** implemented and tested; one open
decision escalated (§7.1), two seams recorded (§6), no Rapier required (§5).
**Scope:** sole writer of the position seam and `src/sim/hash/store-construction.ts` this wave.

Every number below is a measurement read back from disk or pasted from a command run in this
session. Nothing here is an estimate.

---

## 1. The defect, verified before writing

```
$ grep -rn 'playerX *=\|playerY *=\|playerZ *=' src/sim/ | grep -v run-progression.ts
(no matches — exit status 1)
```

Reproduced exactly as the brief stated it. The only value in the tree was the initialiser
`{0,0,0}` at `src/sim/progression/run-progression.ts:148-150`, and the field was read as *the*
player position by `src/sim/systems/stage-system.ts:248`.

**Measured consequence, before the fix:** region 1's authored portal anchor `{25,0,-25}`
(`src/content/maps/verdant_wilds/region-verdant-outer.ts:309`) is
`sqrt(25² + 25²) = 35.36 m` from the origin, against `PORTAL_ACTIVATION_RADIUS_M = 3.0` (`R-1.9`).
The Classic run reached `REGION_COMPLETE` at tick 9900 and `PORTAL_SPAWNED` at 9901, then made no
further state change.

---

## 2. Files changed — measured line counts (`wc -l`, read from disk)

| File | Lines | Change |
|---|---:|---|
| `src/sim/systems/movement-system.ts` | **404** | **new** — the `SystemDef`, order 100 |
| `src/sim/systems/registry.ts` | **200** | +1 import, +1 registry entry (was 190) |
| `src/sim/systems/stage-system.ts` | **720** | hot-path allocation fix (§4.1) (was 680) |
| `tests/unit/movement/movement-system.test.ts` | **297** | new — 13 tests |
| `tests/unit/movement/portal-charge.test.ts` | **152** | new — 1 e2e test |
| `tests/unit/movement/hot-path-allocation.test.ts` | **154** | new — 3 tests |
| `tests/architecture/system-order.test.ts` | **133** | new — 7 tests |
| `tests/unit/spawn/budget-wiring.test.ts` | *not mine to own* | +1 line: registry count 16 → 17 (§4.2) |

**`src/sim/progression/run-progression.ts` was NOT touched.** The mirror already existed, was
already declared, initialised and hashed, so option (a) of the brief's smallest-reversible rule
applied exactly: the missing thing was a writer, not a field.

---

## 3. The order key, and the neighbours measured

```
$ grep -rn 'order: [0-9]*' src/sim/systems/*.ts src/sim/ai/*.ts src/sim/boss/*.ts src/sim/abilities/*.ts
RunTimer=50   EnemyAISystem=200   SpawnSystem=300   TargetingSystem=600
AbilitySystem=700   ProjectileSystem=800   CollisionSystem=900   DamageSystem=1000
HealthSystem=1050   StatusEffectSystem=1100   ExperienceSystem=1125   LevelUpSystem=1150
BossSystem=1300   StageSystem=1350   RewardSystem=1400   CleanupSystem=1600
```

**Chosen: `order: 100`.** `02` §5.3 places `PlayerMovementSystem` at **rank 3** — after
`InputSystem` (rank 1) and `RunTimer` (rank 2, key **50**), before `EnemyAISystem` (rank 4, key
**200**). Measured neighbours: **50 below, 200 above**. `100` is strictly between them, collides
with no occupied key, and is the plain `ORDER_GAP` key for that rank. Rank 3's arithmetic key
`300` is unavailable because `SpawnSystem` holds it.

**No existing system was renumbered.** `02` §5.3's own `RunTimer` note reserves exactly this
space: *"50 … keeps 50..150 free"* for the ranks above `EnemyAISystem` still to land.

`phaseMask: phaseMask("RUN_ACTIVE")` — `R-14.3`'s matrix gives this system `tick` in `RUN_ACTIVE`
and `frozen` in every other phase; `02` §5.4 lists it in the `RUN_ACTIVE`-only group. `LEVEL_UP`
is excluded for `R-14.4`'s reason: the six `LEVEL_UP_GRACE_TICKS` run gameplay systems *"except
input is ignored"*, and movement is input-driven. `BOOTSTRAP` is excluded because `R-14.3` gives
it no column.

---

## 4. What was built

### 4.1 The system

`R-3.14`'s order, the parts that are deterministic and in scope: read `InputFrame` (`R-14.6`, and
the scheduler already passes it) → resolve the horizontal move (`R-3.3`) → integrate
(`R-3.2`) → move → clamp to the arena (`R-2.4`, `clampToBounds`) → ground snap (`R-2.5`,
`sampleGroundHeight`) → write `world.progression.playerX/Y/Z`.

**Not implemented, and not claimed:** jump/gravity (`R-3.5`, `R-3.6`), dash (`R-3.8`),
stun/freeze gating (`R-3.14` steps 2–3), and general obstacle slide (`R-3.10`). Each depends on a
store or field M6 does not carry. The player is treated as grounded — the honest reading of a
world whose `R-2.5` floor is flat at `y = 0`. This is `AGENTS.md` §5's legal partial state, named
at the consuming surface rather than implied.

**`R-3.2` is implemented as a VECTOR step, and that is a measured decision.** An earlier draft
moved each axis independently with `moveTowards`. It made a normalized diagonal travel
**11.746 m** where a cardinal travelled **11.620 m** over the same 120 ticks — because both axes
ramp at once, so the vector reaches `maxSpeed` sooner. That is precisely the *"diagonal speed
bonus"* `R-3.3` forbids. The vector form gives **11.620 m for both**. Measured:

```
cardinal dist= 11.620000000  x= 0.000000  z= 11.620000
diag     dist= 11.620000000  x= 8.216581  z= 8.216581
```

A second draft also carried a "already at speed → decelerate" branch that **`R-3.2` does not
state**; it was removed for the same reason. The rate selection is now exactly the rule's three
cases: friction with no input, deceleration when input opposes velocity, acceleration otherwise.

### 4.2 The hot-path allocation the reviewer found — fixed here, because B1 lit it up

`stage-system.ts`'s `playerPositionFor` returned a fresh `{x,y,z}` literal, called **every tick**
of `PORTAL_SPAWNED`/`PORTAL_CHARGING`/`FINAL_REGION`. `AGENTS.md` §4: *"a hot path is any code
reached from the fixed-timestep update … no allocation there."* The old docstring defended it as
*"at most twice per tick"* — the wrong test; per-tick is per-tick.

**It was invisible only because B1 was unfixed**: with no writer, the portal could never charge,
so those steps never ran on a live tick and the counter read `0`. B1 makes the path live, so the
hoist ships in the same change.

**Fix:** a `playerPos` record added to the file's existing per-world `StageScratch` (`WeakMap`
keyed by world) and refilled in place — the same allocation strategy the three result records
already there use. No new strategy was invented.

**Evidence — a deterministic counter, both directions.** `process.memoryUsage()` was rejected as
an instrument: the lead's reviewer measured `+568 B/tick` and `−971 B/tick` on the *same*
experiment. A nondiscriminating instrument dressed as evidence. The control used instead:

| Arm | Reading |
|---|---|
| Detector run against the **reconstructed pre-fix** literal-returning body | **flagged** (`returnsFreshLiteral === true`) |
| Detector run against the **production** body | **clean** (`returnsFreshLiteral === false`, `writesIntoScratch === true`) |
| Live portal-path ticks counted at runtime | **90** (before B1 this count was **0**) |

The clean verdict is evidence only because the flagged verdict is achievable. Mutation run and
reverted; the file was restored byte-identically (`diff` after restore: identical).

**`tests/unit/spawn/budget-wiring.test.ts` was updated by +1 line** (registry count `16` → `17`).
That test pins the registry's size deliberately, and its own comment documents the growth history
("Grown from 13 to 14 by task-6's `RewardSystem@1400`, and from 14 to 16 by M5 T7's `RunTimer@50`
and `StageSystem@1350`"). This change is the cause of the 17th row, so the update belongs to it
(`AGENTS.md` §5: the doc/test belongs to the change that caused it).

---

## 5. Rapier (`R-2.9`) — a deviation, recorded as an open item, not taken silently

**`R-2.9`, quoted:** *"Rapier owns the player capsule, the static environment, platforms, and
ground detection."*

**What was done instead:** deterministic kinematic integration against the existing static-world
queries — `clampToBounds` (`R-2.4`) and `sampleGroundHeight` (`R-2.5`). **No Rapier is used.**

**Why:** `AGENTS.md` §5 forbids implementing later work early. Rapier for the player capsule is a
later milestone's scope; M6 is a replay, not a game. Pulling in a physics artifact here would also
introduce exactly the `stateHash` provenance risk `R-16.5`'s physics clause warns about — the plain
`@dimforge/rapier3d` package is *not* a determinism-bearing build, and pinning the right one is a
dependency decision owned by `19-client-security.md` §4/§5, not by this task.

**I did not conclude Rapier is required for B1.** The brief's stop condition was not reached: B1's
requirement is that the position move and the portal charge, and both are achieved and measured
without it (§7). Whether `R-2.9` makes Rapier *required* for M7/M8's capsule is a design question
for that owner.

**OPEN ITEM for the M7/M8 owner:** the player capsule is kinematic, not Rapier-owned. `R-2.9` is
unimplemented for the player. The rulebook was **not** edited. When Rapier lands, this system is
the single place that changes.

---

## 6. The store register — option (a), and why

**`src/sim/hash/store-construction.ts` was NOT changed** (`git status` clean for
`src/sim/hash/`). `Transform: "owed"` and `Player: "owed"` remain as they were.

**Why option (a) is correct here:** the system writes **only** `RunProgression.playerX/Y/Z`, which
is *already folded* — `hashed-fields.ts:605` declares `playerX: { hashed: true, … }` and line 656
lists all three in `WORLD_FIELD_FOLD_ORDER`. No `Transform` or `Player` component store is
constructed, read or written by this change. Option (b)'s precondition — *"if your system
genuinely writes a `Transform`/`Player` component store"* — is not met, so flipping a row would
have asserted a store the world does not have, which is the defect class the register exists to
prevent. Option (a) is the smaller change and the correct one.

`store-construction.ts` is left untouched for **B2**, which needs the `Enemy` row.

### 6.1 A second seam: `PLAYER_MAX_SPEED_MPS` has no L1 declaration site

```
$ grep -rn 'export const PLAYER_MAX_SPEED_MPS' src/
(no matches)
```

`R-3.1`'s speed, and `R-3.2`'s three rates, are declared **nowhere** in `src/`. `content/balance`'s
barrel is grouped by `R-11`/`R-1` rules and does not carry the `R-3` kinematics;
`content/hazards/constants.ts` carries `R-2.5`/`R-3.6`'s `MAX_STEP_HEIGHT_M`/`JUMP_APEX_HEIGHT_M`
but not the movement rates. This file is the rule's first consumer, so the numbers are declared
there **once, with their rule IDs**, rather than inlined. **Moving them to `content/balance` is a
follow-up for the content owner** — `src/content/**` was outside this task's write scope, so it is
reported rather than absorbed.

---

## 7. Evidence

### 7.1 The writer exists (evidence 1 and 5)

```
$ grep -rn 'playerX *=\|playerY *=\|playerZ *=' src/sim/
src/sim/systems/movement-system.ts:393:    run.playerX = clamped.x;
src/sim/systems/movement-system.ts:394:    run.playerY = groundY;
src/sim/systems/movement-system.ts:395:    run.playerZ = clamped.z;
```

`playerX` occurrences before → after: **31 across 8 files** at `HEAD` → **38 across 10 files** in
the working tree. Both new files are mine (`movement-system.ts`, and the two test files), so the
writer count is auditable.

### 7.2 The end-to-end probe — `portalChargeTicks` (evidence 4)

```
[B1-probe] portalSpawnTick=9901 firstChargeTick=9902 posAtFirstCharge={25.02,0.00,-25.02}
          maxChargeTicks=89 advancedToRegion2At=9991 regionClearAwards=1 regionIndex=2
          stageState=REGION_ENTER
```

**`portalChargeTicks` becomes > 0** — yes, and the probe goes past the required bar. The player
stands **0.03 m** from the anchor when charging begins (`R-1.9` needs within 3.0 m), the charge
accrues its 90 contiguous ticks, the portal activates, and the run **advances to region 2** —
`regionClearAwards = 1`, `regionIndex = 2`. That transition was unreachable before this change.

**The tape was not tuned to pass, and I will state the one thing I changed.** My first probe drove
a *constant* diagonal forever; the player overshot into the arena corner at `(69.60, −69.60)` and
`portalChargeTicks` stayed **0**. I reported that honestly rather than adjusting the number. The
fix was to the **tape, not the threshold**: a proportional pursuit of the authored anchor that
stops inside the radius — the shape any player's input has. The assertions are on the rule's
consequences (`R-1.9`'s charge, `R-1.10`'s award), not on a magic tick.

**Full state machine, now reached** (40,000-tick drive, transitions only):

```
t=9900  WAVE_COMPLETE -> REGION_COMPLETE   r1 a0
t=9901  REGION_COMPLETE -> PORTAL_SPAWNED  r1 a0
t=9902  PORTAL_SPAWNED -> PORTAL_CHARGING  r1 a0
t=9991  PORTAL_CHARGING -> REGION_ENTER    r2 a1   <- unreachable before B1
...
t=19891 WAVE_COMPLETE -> REGION_COMPLETE   r2 a1
t=19892 REGION_COMPLETE -> GATE_ENCOUNTER  r2 a1
FINAL t=40000 state=GATE_ENCOUNTER region=2 awards=1 phase=RUN_ACTIVE outcome=null
```

The run now stalls at `GATE_ENCOUNTER` for **B2's** reason (no boss encounter can start;
`bossEncountersFor(world)` returns `[]`), **not B1's**. B1 is removed as a blocker; B2 now bounds
the run. B1's own exit is clean and measured.

### 7.3 Mutation proof — the tests are not vacuous (evidence 2)

The position write was deleted (`run.playerX/Y/Z` replaced with `void`), the suite re-run, the file
restored. **7 of 14 tests failed**, including the e2e probe (`portalSpawnTick = -1`):

```
× a non-zero `move` moves the player (the positive direction)
× releasing the key decelerates to a stop rather than continuing forever
× perpendicular input is normalized, so a diagonal is not faster (R-3.3)
× stays inside the arena bounds (R-2.4)
× runs on the fixed 1/60 s timestep, so 60 ticks is one second of travel
× a different tape produces a different position (the vacuity control)
× portalChargeTicks becomes > 0, and the run carries into region 2 (R-1.10)
Tests  7 failed | 7 passed (14)
```

After restoring: `diff` against the pre-mutation backup is **identical**, and `Tests 14 passed`.

### 7.4 Both directions — every claim has a control (evidence 3)

A test that only proves "non-zero input moves the player" is satisfied by an implementation that
moves on *every* tick regardless of input. Each behavioural claim therefore pairs a positive with
its control:

| Claim | Positive | Control |
|---|---|---|
| Position moves on input | `move {0,1}` → z `0 → 11.62` | `move {0,0}` → position **unchanged** |
| Diagonal is not faster (`R-3.3`) | diagonal travels 11.620 m | cardinal travels 11.620 m; **equal to 9 dp** |
| Ground snap (`R-2.5`) | y = 0 while moving | y = 0 while idle |
| Arena clamp (`R-2.4`) | 3600 ticks → pinned at the wall | x stays 0 for a purely +Z drive |
| Determinism | two same-seed runs hash **equal** | a different tape lands **elsewhere** |
| Allocation detector | flags the pre-fix body | clean on the production body |

The diagonal assertion is `toBeCloseTo(cardinalDist, 9)`, deliberately tight: a loose tolerance
would hide the exact `R-3.3` defect this case was written after finding (11.746 vs 11.620).

### 7.5 Commands and summary lines (evidence 6)

```
$ pnpm run lint
✔ no dependency violations found (273 modules, 1043 dependencies cruised)
Checking formatting...
All matched files use Prettier code style!

$ pnpm run typecheck
tsc --noEmit   (exit 0, no output)

$ pnpm exec vitest run tests/unit/movement tests/architecture tests/determinism
Test Files  3 failed | 21 passed (24)
     Tests  3 failed | 131 passed (134)

$ pnpm exec vitest run            # full suite
Test Files  5 failed | 158 passed (163)
     Tests  5 failed | 1689 passed (1694)
```

### 7.6 Failure attribution — measured against the baseline, not asserted

I stashed my change and ran the same suites at `HEAD`. This is the honest accounting:

| | `HEAD` (no B1) | With B1 |
|---|---|---|
| Failing files | **2** | **5** |
| Tests | 1667 passed / **2 failed** | 1689 passed / **5 failed** |

**The 2 baseline failures are pre-existing M5 blockers** (`classic-run`, `survival-run` — B2/B3's
red gate fixtures, which the files themselves document as required red).

**The 3 added failures are all one root cause**: `golden-tape`, `replay` and `store-fold` compare
against the **committed** `tests/fixtures/replays/golden.bin` `expectedHash`, which was recorded
while the player position was a constant. B1 legitimately changes the `R-16.5` digest, so the
recorded value is stale.

Crucially, **the determinism property itself is intact.** Every substantive control in
`tests/determinism` passes: *"run A and run B: two replays of one tape hash identically"*, the
vacuity control (`a mutated tick produces a DIFFERENT hash`), the extra-frame divergence, the
never-stepped control, and the content-version refusal. Only the three *recorded-value* comparisons
fail.

---

## 8. Open decisions and what I could NOT verify

### 8.1 ESCALATED — the golden tape needs regenerating, and I did not do it

**Decision needed from the lead/owner.** `tests/fixtures/replays/golden.bin` is a **committed**
fixture whose header embeds a recorded `expectedHash`. `tests/determinism/golden-tape.test.ts`'s
own doc says regeneration must be a deliberate act committed *with* a rule change — *"never to
make a red replay test green."* This **is** a rule change (B1 makes a previously-constant hashed
field real), so regeneration is legitimate — but it rewrites a committed artifact, and the brief
told me to commit nothing. I therefore left the fixture at its committed bytes and report it.

**Verified in a scratch run, then reverted:** `WRITE_GOLDEN=1 pnpm exec vitest run
tests/determinism/golden-tape.test.ts` regenerates it, after which the **full determinism suite is
9 files / 53 tests, all passing**. The fixture was then restored and `git status` confirms the
committed bytes are unchanged. The regeneration is deterministic (the harness computes
`expectedHash` from a replay), so it is safe — it is a provenance decision, not a technical one.

**If the lead does not want the fixture touched,** the three tests remain red and must be recorded
as *known-stale-fixture*, not as a defect in this change.

### 8.2 Could not verify

- **Browser/user-facing flow.** No browser surface was exercised. `14` §15's requirement stands:
  this change is **complete-sim / unverified-render**, and is not push-eligible on a headless pass
  alone.
- **`R-3.2`'s exactness across engines.** The integration uses only `+ − × ÷` and `Math.sqrt`
  (`R-16.6`'s permitted set; no `hypot`), so it is exact on the pinned engine. Cross-engine
  bit-identity is not claimed — `R-16.6`'s caveat applies to `sin`/`cos` in the `R-3.3` basis.
- **`R-3.1`'s speed cap is unreachable from a live tick.** `ΣmoveSpeedPct` is always 0 on this path
  (no stat fold), so `PLAYER_MAX_SPEED_CAP_MPS` is applied but never binds. Implemented as a clamp
  so the rule and the code are one statement; **not exercised by a live run.**
- **Obstacle blocking (`R-3.10`).** Not implemented. The player passes through obstacles; only the
  arena boundary stops them. Stated in the file, not silently omitted.
- **`R-2.9` conformance.** Deviated from deliberately; see §5.

### 8.3 Assumptions

- `PLAYER_COLLISION_RADIUS_M = 0.4` is declared in the movement system as the wall margin
  `clampToBounds` requires. No rulebook ID names a player radius; this is the smallest reversible
  choice (`AGENTS.md` §8) and is recorded here rather than left implicit.
- The region's `elevation[]` is treated as the `R-2.5` ground surface. `PlatformDef.aabb` is
  nested, so it is flattened into `ElevationVolume` **once per region change**, not per tick — a
  view, not a second source of truth.

---

## 9. Handoff

- **B1 is done and measured.** The position moves, the portal charges, region 2 loads.
- **B2 now bounds the Classic run** and is B2's owner's work. The `Enemy` row in
  `store-construction.ts` is untouched for them.
- **`store-construction.ts` is free** — B2 may take it.
- **The golden-tape decision (§8.1) is the lead's.**