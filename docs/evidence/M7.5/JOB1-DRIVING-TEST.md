# M7.5 · Job 1 · Blocker A — the headless driving test

**Task.** A new headless driving test that reaches a terminal `RunResult` from
real gameplay, driven through the sanctioned input seam, inside
`tests/headless/**` and `tests/harness/**`, with `src/sim/**` off-limits and
`classic-run.test.ts`'s zero tape untouched.

**Verdict.** **Not achieved, for a measured reason that is not the tape.** The
test landed and passes, and it drives a real Classic run from input through
region advance into a gate encounter — but **no input-driven run reaches a
terminal `RunResult`**, because **the player-death predicate is never allowed to
answer**: its row guard fires 48 ticks before its own deadline (§3b). After tick
6467 nothing the player owns can fire again, for the same despawn. The cause is in
`src/sim/**`, is outside this task's write scope, and is raised for the owner.

**Cause, as revised after the handoff caught my error**: a **guard-ordering race**
inside `playerDeathTick`, **not** a missing wire to `RunEnded` —
`RunTerminationSystem` is registered (`registry.ts:235`). §3b is the correction.

**Files this task wrote** (line counts read back from disk):

| file | lines |
|---|---|
| `tests/headless/campaign-driving.test.ts` | 252 |
| `tests/harness/driving-tape.ts` | 255 |
| `docs/evidence/M7.5/JOB1-DRIVING-TEST.md` | 276 (this file) |

`git diff --stat tests/headless/classic-run.test.ts` is empty — the zero tape was
not touched, per the task's explicit constraint. No commit was made.

---

## 1. §11.3 read first, before inventing anything (trap (a))

The task warned the obstacle would be *input → weapon fire*, not the boss, and
directed me to the §11.3 harness before inventing a mechanism. Two things that
looked like the mechanism turned out to be shortcuts, and reading the code is
what showed it:

- **`fight-lab.ts:25`** says its population is *"a seeded setup of ordinary
  enemies"* — i.e. it is not driven through input at all, so copying its
  behaviour would have produced a test that never exercises the input path.
- **Firing is auto-fire.** `planFires(slots, hasTarget)`
  (`sim/abilities/firing.ts:168`) → `isTriggerReady` = `firesAutomatically &&
  cooldownRemainingTicks === 0 && hasValidTarget` (`:156`). No `buttons` or
  `pressed` field is required for an `interval`/`cooldown` trigger, so the
  intuitive "press the fire button" mechanism would have been dead code.

What `15` §11.3.2 point 2 actually sanctions is *"synthesised into `InputFrame`s
by the same adapter M7 will replace"* and *"never mutates sim state"*. So the
deliverable is an **input tape** (`tests/harness/driving-tape.ts`), not a bot,
branching on `seq` rather than on gameplay state, so it cannot read the answer.

### The one correction that mattered most

The first draft's nearest-enemy rule had no `Enemy`-row filter, and the
`Enemy` store is what production's `matchesFilter` uses
(`sim/systems/targeting-system.ts:134-139`). The grid holds every entity with a
`Transform` row — **the player among them, at distance 0** — so the naive rule
selects the player and parks the tape. Measured in a 30-tick-interval trace:

```
t=8000  st=PORTAL_SPAWNED px=3.7,5.6 en=228 tgt=60     ← player frozen here from t=6000
t=14000 st=PORTAL_SPAWNED px=3.7,5.6 en=225 tgt=64
t=30000 st=PORTAL_SPAWNED px=3.7,5.4 en=88  tgt=111
```

…while reporting no errors and steadily dropping enemies. The position was the
tell, not the return value: the tape was steering toward the player itself. The
filter is now in the file with that measurement quoted in its comment.

## 2. Why the tape is a cycle, not a rule

Travel-only and fight-only tapes each fail, for opposite reasons, and both
failures were measured rather than argued:

| tape | measured result |
|---|---|
| travel-only (seek the region anchor) | region 1 → 2 works; then frozen at `GATE_ENCOUNTER`, gate boss **21.7 m** away, `cinder_bolt` range **16 m**, `tgt=null`, `fsm.health` unchanged for 40,000 ticks |
| fight-only (seek nearest hostile) | kills 253 in 30k ticks but **never advances one region** — pinned at region 1 for 110,000 ticks, because with 250 alive something is always inside the seek ring |

A region only advances when the player stands inside
`PORTAL_ACTIVATION_RADIUS_M = 3.0` for 90 contiguous ticks, and only clears if
enemies die. No single local rule does both. So the tape alternates by `seq`:

```
seq % CYCLE <  11800  →  close on the nearest hostile
seq % CYCLE >= 11800  →  walk onto this region's anchor and hold
```

Branching on the recording rather than on sim state is what keeps it an input.

## 3. Where the run stops, and why it is the blocker

One seed (`0xc1a5_51c0`), fixture content, driven by the tape. The trace that
matters is narrow:

| tick | event |
|---|---|
| 6102 … 6455 | ordinary enemy deaths (`EntityDied handle=3`, `=61`, `=22`, `=16`, `=35`) |
| **6467** | **`EntityDied handle=1` — the player** |
| **6491** | `EntityDespawned handle=1` — the `Player` store drops to **0 rows** |
| 6491 → 140,000+ | `phase=RUN_ACTIVE`, `outcome=null`, unchanged |

```
t=2000  playerRows=1 handle=1 caster=ok  entityAlive=true  phase=RUN_ACTIVE st=WAVE_ACTIVE
t=6000  playerRows=1 handle=1 caster=ok  entityAlive=true  phase=RUN_ACTIVE st=WAVE_ACTIVE
t=8000  playerRows=0 handle=undefined caster=NULL entityAlive=no-handle phase=RUN_ACTIVE st=WAVE_ACTIVE
t=14000 playerRows=0 handle=undefined caster=NULL entityAlive=no-handle phase=RUN_ACTIVE st=WAVE_ACTIVE
```

The consequence is total, and it explains every earlier null result:

- `casterHandleFor` (`sim/abilities/targeting-side.ts`) reads the `Player` store;
  with no rows it returns `null`;
- `resolveFireAim` therefore fails and the fire loop hits `continue`
  (`sim/abilities/ability-system.ts:166`) — **silently**, no event, no log, no
  error, indistinguishable from "nothing to shoot";
- measured across 13,000 driven ticks: `planFires`' conditions held for
  **5,664 ticks** (`auto=true cd=0 tgt=true`), the projectile pool reported
  **`live=0` and `dropped=0`** — so no spawn was even *attempted* — and
  `damage-pipeline` emitted **zero** `DamageDealt` events.

So the player cannot fire, cannot damage, cannot clear a wave, cannot touch a
boss (whether or not `boss-materialisation.ts` and `boss-target-damage.ts` have
landed, and they have), and the run cannot lose by dying either. **Classic has no
reachable terminal state under input**, which is exactly what Blocker A was
meant to demonstrate either way.

### 3b. The cause is a **guard ordering**, not a missing wire — corrected here

An earlier version of this section said *"player death is not wired to
`RunEnded`."* **That claim was false**, and correcting it is the point of this
revision: a correct null result carrying a wrong cause is `AGENTS.md` §6's failure
mode, and the control run is what should have caught it. The actual facts:

- **`RunTerminationSystem` is registered.** `src/sim/systems/registry.ts:235`,
  order 1500, masked to `RUN_ACTIVE`/`BOSS_INTRO`/`PAUSED`, and it does call the
  predicate. Nothing is unwired — verified by reading the registry and the system,
  not by assuming a gap that would explain my measurement.
- **What fails is the order of two statements** inside `playerDeathTick`
  (`src/sim/session/run-termination.ts:182-185`):
  `const handle = playerHandle(world); if (handle === undefined) return null;`
  guards on the very `Player` row the despawn removes, and it runs **before** the
  latch that exists to survive exactly this.

Measured from the same fixture with the latch passed in, read-only, one tick per
step — not copied from the handoff:

```text
t=6467  handle=1    predicateTick=6539(+72)  isDead=false  latch=6467
t=6468  handle=1    predicateTick=6539(+71)  isDead=false  latch=6467
t=6480  handle=1    predicateTick=6539(+59)  isDead=false  latch=6467
t=6491  handle=GONE predicateTick=NULL       isDead=false  latch=6467
t=6539  handle=GONE predicateTick=NULL       isDead=false  latch=6467
t=6540  handle=GONE predicateTick=NULL       isDead=false  latch=6467
```

The arithmetic is the whole finding, and it is exact against the rulebook:

| | | value |
|---|---|---|
| `EntityDied handle=1` | observed | **6467** |
| `Player` row gone | `+ 0.4 s × 60 = 24` ticks (`R-7.6`, `DEATH_DURATION_S`) | **6491** |
| predicate may answer `true` | `+ 1.2 s × 60 = 72` ticks (`R-7.8`, `PLAYER_DEATH_LOCKOUT_S`) | **6539** |
| **dead zone** | `6539 − 6491` | **48 ticks** |

So for **every death and every seed**, the row disappears 48 ticks before the
predicate is allowed to answer, the guard returns `null`, the latch is never
consulted, and `outcome` stays `null`. Note what is *not* broken: `latch=6467` is
armed at the right tick and survives across ticks exactly as designed. The latch
works; only its read is gated out.

This is still a production defect and still not mine to fix — `run-termination.ts`
is M6-B3 lineage, owned by `M7.5-fix-a` under the owner's authorisation, and
`git status` confirms the file is **unchanged** (so the dependency has not landed
and a re-drive now would only reproduce `outcome=null` with no new information).

## 4. Measurement errors I made, and corrected

Recorded because they are the point of the exercise, not embarrassing footnotes.
Both are §6's *"a control variable that does not vary the thing it claims to
vary"* — one of them found by the mutation study, one by reading a type.

1. **`e.payload.sourceHandle` is always `undefined`.** `GameEvent` is
   `{ kind, tick } & EventPayload[K]` (`core/events/index.ts:191`) — the payload
   is **flattened onto** the event. My first assertion read `e.payload`, so it
   reported **zero damage on every tape**, driven or not, and the test "passed"
   that way. Fixed; the file says so in a comment.
2. **`ProjectileSpawned` is not an `EventKind`.** Grepping
   `src/core/events/index.ts` shows no such kind; my projectile counter was
   counting a string that can never appear. The real observables are
   `ProjectileStore.liveCount` / `droppedSpawnCount`, and that is where the
   `live=0 dropped=0` figure above comes from.
3. **`AbilityFired` is never emitted anywhere in `src/sim/`.** I had used it as
   the primary "the weapon fired" signal; it produces a permanent zero that
   means nothing about the fire path. The signal is the projectile pool.

## 5. Mutation study (trap (b))

Each mutation was applied, **`grep`-read back from disk**, then run, then
reverted from a saved copy. No mutation below is reported as effective unless
the read-back showed it and the result changed.

| # | mutation | read back | result | bites? |
|---|---|---|---|---|
| M1 | `DRIVE_ANCHOR_TICKS = 500 → 0` (never travel) | `:98 = 500` ✓ | `× only region 1 was reached … expected 1 to be greater than or equal to 2` | **yes** |
| M2 | delete the `Enemy.faction` filter (nearest becomes the player) | `:207 if (false && row === undefined)` ✓ | `Tests 1 passed` | **no — see below** |
| M3 | assert the *observed* value `RUN_ACTIVE` instead of the rule `RUN_TERMINAL` | `:218 = "RUN_ACTIVE"` ✓ | `× 4 — player death must terminate…` (unexpected pass under `it.fails`) | **yes** |
| M4 | hidden accumulator in `at()`, jitter `0.0001` | `:180,182` ✓ | `Tests 1 passed` | **no** |
| M4c | same accumulator, jitter `24.0` m | `:182 = 24.0` ✓ | `× expected 15584…n to be 7465…n` | **yes** |

**M2 is a finding against my own test, not against the code.** It is listed
because the honest claim is narrower than the assertion: **assertion 1 is carried
entirely by the anchor leg.** Removing the combat half entirely leaves it green,
so region advance — the thing test 1 claims to attribute to input — is attributed
to the anchor leg alone, and the fight leg is currently decoration. The reason
is §3: nothing fires in this build, so there is no observable kill a test could
count, so no combat assertion can be non-vacuous. That is stated in
`campaign-driving.test.ts` §5 rather than papered over by an assertion that would
pass either way.

**M4** failed for a reason worth keeping: a *per-tape* counter starts at 0 in
both runs, so it cannot make the runs differ, and the `0.0001` jitter never
flipped a movement sign — so it was behaviourally inert *and* it could not vary
the axis. M4c fixed both at once and bit immediately. The lesson generalises:
a mutation that does not change the observable output is not a mutation.

**M1/M3 are the two that carry.** Test 1 is sensitive to the mechanism it claims
to test; test 4 genuinely observes `run.phase` and its `it.fails` marker is
load-bearing — if someone wires player death to `RunEnded`, M3's shape shows how
the marker announces itself: the suite turns red with *"expected to fail"* and
the marker must be deleted.

## 6. Final state

```
$ pnpm exec vitest run tests/headless/campaign-driving.test.ts
 ✓ 1 — input advances a Classic run through regions into a gate encounter  16883ms
 ✓ 2 — the same seed driven by the same tape replays to one state hash  6364ms
 ✓ 3 — control: the zero tape advances no region  15294ms
 ✓ 4 — player death must terminate a Classic run (`R-1.11(b)/(c)`) [OPEN DEFECT]  861ms
 Tests  3 passed | 1 expected fail (4)
```

Test 4 is an `it.fails` marker, the same convention `classic-run.test.ts` uses
for its known-failing H1 case. It is not "green because it asserts nothing": it
asserts `R-1.11(b)/(c)`'s rule and reports it as failing.

### Not claimed

- **No terminal `RunResult` is reached by any input-driven run here.** That is
  the deliverable's headline requirement and it is unmet.
- The two-seed replication standard was not met: everything above is one seed.
  Per §6 two runs of one seed are a determinism check, not replication, and no
  second seed was driven.
- The gate boss was not killed. It is now materialised and in the grid (measured:
  `bossInGrid=true`, `Health row hp=7306.25/7306.25`, `Enemy faction=0`, player
  8.63 m) but it takes **no** damage, for the reason in §3 and because
  `strategy:"nearest"` prefers an add at any range below the boss's.
- Nothing here argues the boss changes in `src/sim/**` are wrong; they are
  separately owned and landed by another session.

### For the owner

Two decisions, in order of cost to resolve:

1. **The `M7.5-fix-a` latch-before-guard change, and nothing else, closes this.**
   I did not re-drive: `run-termination.ts` is unchanged in the tree, so a re-run
   now reproduces `outcome=null` exactly as measured and yields no new
   information. The dependency is real and is stated as such rather than tested
   around.
2. **The silent `continue` at `ability-system.ts:166`** remains worth its own
   fix-forward, but it is *downstream* of the same despawn — it is not a second
   bug to schedule, and it was wrong to list it as one.
3. **`R-13.6`'s victory path (region 3, final-boss gate) has never been observed
   from input and is untouched by this work.** Region 1 → 2 travel and the
   region-2 gate *are* input-driven (measured); region 3 is not. G1 must not be
   reported as met on either the `(c)` manual-exit path — which
   `classic-run.test.ts` already proves via `endRunManually` — or on that region-2
   progress alone. A `(c)`-only pass is `PARTIAL`.
