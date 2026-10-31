# 14 — Testing

**Status:** authoritative for testing; complete for MVP.
**Owner layer(s):** cross-cutting. Owns the **test suite** (its structure, harness, fixtures, and gates) across every layer L0–L6, and the definition of "done" a phase must satisfy. It does not own any gameplay rule; it *verifies* the rules owned elsewhere.
**Depends on:** `DESIGN-CHARTER.md` (binding: §2.1 determinism, §2.2 entity handles, §2.3 layer model, §2.6 the testability seams — `stepSimulation`, `createSim(deps)`, the headless replay test, §3 house style); `01-core-rules.md` (the rulebook — every assertion below cites an `R-*` ID and restates no number); `docs/horden_spec_and_development_plan_init.md` v1.1 (§20 MVP ceiling, §22 testing strategy, §23 development rules); `02-simulation.md` (the headless harness, replay state hash, system scheduler, pause matrix — the determinism tests build directly on these); `03-combat.md`, `04-abilities-upgrades.md`, `05-progression-meta.md`, `06-enemies-bosses.md`, `07-world-stages.md`, `10-modules.md`, `11-content-schemas.md`, `13-performance.md`.
**Referenced by:** `15-roadmap.md` (the per-phase exit gates point here for "the relevant tests pass"), `README.md`, and every implementation phase — a phase's acceptance criteria are the row set in §15 of this document.
**Rule IDs owned:** **none.** The rulebook owns every `R-*` number. This document introduces **harness constants** only (`TEST_*` fixture/tape names and the `FIX_*` fixture identifiers), which are not gameplay rules and are not hashed. Where a behaviour is asserted, the assertion cites the `R-*` that governs it.

> **Scope note.** `12-save.md` does not exist yet in the design set (the present set is `01`–`07`, `10`, `11`, `13`, and this document). Where this document needs a save/schema/migration rule it cites the rulebook instead (`R-18.8` single-write-per-event, `R-15.4` settle-once, `R-15.1` tracked statistics) and records the missing owner in **Deferred**. No test below is written against a save schema that has not been designed.

---

## Purpose and testing philosophy

The simulation is **headless and deterministic**. Per charter §2.6 and `R-14.12`, `createSim(deps)` builds a world from injected `Rng`, `Clock`, and `ContentRegistry` seams, and `stepSimulation(world, dtTicks, inputFrame)` is the only entry point that advances state — no DOM, no WebGL, no timers, no `Math.random`, no `Date.now` (`R-16.3`). That single architectural fact is the reason this project is testable at all, and it sets the shape of the whole strategy:

**Gameplay rules are unit-testable without a browser, and that is the primary test surface.** Every rule in `01-core-rules.md` that can *break* — the damage pipeline's clamps, target tie-breaks, status stacking, cooldown boundaries, XP thresholds, upgrade eligibility, spawn budget arithmetic, boss phase transitions, the pause matrix — is a pure function of `(rngStreamStates, worldState, InputFrame)`. It is asserted in Vitest, in milliseconds, with a pinned seed and a manually advanced clock. The overwhelming majority of the rulebook's 217 rules are covered *here*, at the unit level, not through the browser.

The deterministic input tape makes the *whole* simulation testable as a black box: record an `InputFrame` sequence, replay it, and assert a state hash (`R-16.5`, charter §2.6). This is the regression net that catches behaviour changes nobody intended — a perfect unit test suite still misses interaction bugs, and the replay hash is what closes that gap.

**Visual presentation is verified by a small number of browser smoke tests, not by a rendering assertion suite.** The boundary is drawn where it is on purpose, and the reasons are concrete:

- The **rendering layer (L4) never writes simulation state** (charter §2.3, `R-4.7`). A camera-rig bug, a wrong instanced buffer, a broken VFX pool cannot change a single gameplay outcome. Asserting pixel output would buy no correctness the sim tests do not already have, at a cost of flakiness (GPU/driver variance, timing, anti-aliasing) that would make CI untrustworthy.
- The **UI layer (L5) owns no gameplay truth** (charter §2.3). Screens read a throttled projection (`02` §9.2); a HUD rendering the wrong number is a projection bug, catchable by asserting the projection, not by screenshotting the HUD.
- What the browser layer *uniquely* verifies is the **assembly and the seams**: that the app boots, that input reaches the sim, that a level-up can be *selected*, that pause/resume works, that a save survives a reload. Those are integration facts the headless tests cannot observe, and they are exactly what the Playwright list in §9 covers.
- **Pixel-perfect comparison is a maintenance tax with no rulebook behind it.** Per §12 it is explicitly out of scope; the compensating control is that no gameplay rule lives in the render layer, enforced structurally by the architecture tests in §11.

The result is a test pyramid with a very wide deterministic base, a thin integration band, and a handful of browser smoke tests — sized to the MVP ceiling (init brief §20) and to nothing beyond it.

---

## Test taxonomy and where each kind lives

Seven kinds. Each has one tool, one home, one runtime budget, and one CI cadence. The last column names the class of bug it is *uniquely* able to catch — the reason it exists rather than being folded into a neighbouring kind.

| # | Kind | Tool | Location | Runtime budget | CI cadence | Bug class uniquely caught |
|---:|---|---|---|---|---|---|
| 1 | **Unit** | Vitest (node environment, no DOM) | `tests/unit/**/*.test.ts` | Suite ≤ 20 s total; any single test ≤ 50 ms | Every change (blocking) | A rule arithmetic error with a single cause: a wrong clamp, an off-by-one boundary, a mis-ordered pipeline stage, a broken tie-break. |
| 2 | **Property-based** | Vitest + a hand-rolled bounded generator (no external fuzz library — MVP scope) | `tests/unit/property/**/*.test.ts` | ≤ 30 s total; ≤ 1000 cases/case-family | Every change (blocking) | Invariant violations across an input *space* rather than a fixed example — e.g. "damage is never < `MIN_DAMAGE` for any eligible instance" (`R-6.7`) held for every combination of resistance, DR, and crit. |
| 3 | **Integration** | Vitest + the real `ContentRegistry` loaded from `content/` | `tests/integration/**/*.test.ts` | ≤ 60 s total; ≤ 5 s per scenario | Every change (blocking) | Cross-system flow breaks: spawn→death→reward, XP→level-up→apply, gate→portal→transition, run-end→settle. A unit test mocks the neighbour; this kind runs the real one. |
| 4 | **Determinism / replay** | Vitest, headless, driven by recorded tapes | `tests/determinism/**/*.test.ts` + `tests/fixtures/replays/*.bin` | ≤ 90 s total; a 120 s tape replay ≤ 15 s wall | Every change (blocking); the multi-run soak on the nightly schedule | A silent behaviour change, iteration-order dependence, an RNG-stream leak, a nondeterministic branch. This is the only kind that catches "the rule is still *shaped* right but the outcome moved". |
| 5 | **Browser end-to-end** | Playwright (Chromium pinned) | `tests/browser/**/*.spec.ts` | ≤ 120 s total; ≤ 20 s per scenario | Every change (blocking, single worker) | The app not assembling: boot failure, canvas not initialising, input disconnected from the sim, an overlay that cannot be dismissed, a save that does not survive reload. |
| 6 | **Performance regression** | Vitest (headless stress-scene harness) + the `13-performance.md` `PerfCounters` | `tests/perf/**/*.test.ts` | ≤ 180 s total; one stress run = 10 s warmup + 120 s measured window | The 120 s gate on the **nightly** schedule (blocking for a phase exit); a short 10 s smoke variant every change | Budget regressions: sim tick p95, hot-path allocations ≠ 0, pool growth, a leak over a long session. |
| 7 | **Architecture / structure** | Vitest parsing the import graph + `dependency-cruiser` + `eslint-plugin-boundaries` (all three, per charter §2.3) | `tests/architecture/**/*.test.ts` + `.dependency-cruiser.cjs` | ≤ 20 s total | Every change (blocking) | A boundary violation: an upward import, a deep import past a barrel, a `switch` on a content kind outside its registry, an unvalidated content record shipped to the sim. |

### What the taxonomy does not cover — the honest list

The brief requires stating plainly which classes of bug remain uncovered by automation. They are:

- **Subjective feel** — whether movement, camera, and combat *feel* good. No test asserts this; it is a human playtest judgement (init brief §1.3 pillar 1). The compensating control is the Phase-6 playtest gate in `15-roadmap.md`, not a test.
- **Visual correctness** — geometry, materials, animation, telegraph legibility as *seen*. Only structural facts are asserted (canvas present, no console errors). See §12.
- **Audio correctness** — that a cue plays, that it is the right cue. The audio bus is exercised (an event reaches it) but its *output* is not asserted. See §12.
- **Exact cross-engine float equality** — required only to the extent basic IEEE-754 ops are exact (`R-16.6`). The regression net asserts exact equality *on the pinned CI engine*; a different engine may differ in the last bit. See §7.
- **Third-party internals** — Rapier's solver, three.js's renderer. Trusted, not asserted; the project verifies only its own contracts *around* them.
- **Exhaustive balance** — that the game is *fun and fair* at every level. Tests verify the formulas hold and the curve is monotone; they do not play 100 hours.

---

## Test infrastructure and fixtures

Everything below is shared by every kind in the taxonomy. It lives under `tests/` and is the only code the suite is allowed to reach into the project through (public entrypoints only, per `10-modules.md` §5 — no deep imports).

### The fixtures directory layout

```text
tests/
├── harness/                      # shared, non-test code — the suite's own library
│   ├── make-sim.ts               # headless sim factory wrapper over createSim (02 §10.1)
│   ├── rng-fixture.ts            # pinned-seed RngFactory + per-stream state pinning
│   ├── clock-fixture.ts          # the manual Clock (R-14.12) — no wall clock
│   ├── content-fixture.ts        # FixtureSpec builders + the real-registry loader
│   ├── entity-builders.ts        # builders for player/enemy/boss/projectile/orb/damage-instance
│   ├── tape.ts                   # InputTape recorder + player + load/save (.bin)
│   ├── tick-assert.ts            # tick-count / phase-timing assertion helpers
│   └── perf-counters.ts          # reads the write-only PerfCounters (13 §11.4)
├── fixtures/
│   ├── content/                  # FixtureSpec modules: FIX_MIN_WORLD, FIX_DAMAGE_LAB, ...
│   ├── replays/                  # recorded tapes: *.bin (runSeed + contentVersion + frames + expectedHash)
│   └── builders/                 # data rows the entity builders read
├── unit/ … integration/ … determinism/ … perf/ … browser/ … architecture/
└── vitest.config.ts              # projects: node (unit/integration/determinism/perf/arch) + browser (playwright separate)
```

### The seven shared pieces

| Piece | Source of truth | Contract it enforces | Rule |
|---|---|---|---|
| **Headless sim factory** `makeSim(opts)` | `02-simulation.md` §10.1 harness API | Builds a `Sim` from `createSim(deps)` with stub-or-real content; exposes `step(n, tape?)`, `hash()`, `read`, `drainEvents()`. Never touches DOM/WebGL/timers. | `R-14.12`, charter §2.6 |
| **Deterministic RNG fixture** | `core/rng` | Every test that needs randomness pins a stream to a fixed state, or seeds from a fixed `runSeed`; `rng.peekState(i)` and `rng.setState(i, s)` let a test assert an *exact* draw and then reset. No test ever uses an unseeded stream. | `R-16.1`, `R-16.2` |
| **Fixed clock** | `core/time` `SimClock` | The manual clock. `step(n)` advances it by exactly `n` ticks; the suite can never observe or advance wall-clock time. | `R-14.12`, `R-16.3` |
| **Content fixture vs real loader** | `02-simulation.md` §10.2 | `FIX_*` stub registries declare exactly the records a test needs (one creature, one ability, one enemy, one upgrade) with a fixed version string; `loadRealRegistry()` returns the shipped `content/` registry with its real version string folded into the hash seed. Unit tests use stubs; integration/replay use the real one. | `R-10.14`, `R-16.8` |
| **Entity builders / factories** | `tests/harness/entity-builders.ts` | `mkEnemy({tier, hp, element})`, `mkPlayer({…})`, `mkBoss({phase})`, `mkDamageInstance({base, flags})`, `mkOrb({xpValue})`. Every builder writes a fully-known component row (no field left to a stale default) so an assertion never depends on pool state. | `R-7.1`, `R-8.1` |
| **Input-tape recorder + player** | `tests/harness/tape.ts` | `record(fn)` captures `InputFrame`s by `seq`; `play(tape)` feeds them tick-by-tick through `step(1, frame)`. `loadTape(‘.bin’)/saveTape()` for the determinism fixtures (format per `02` Deferred item 5, `[DEFAULT — OPEN-QUESTIONS]` struct-packed binary). | `R-14.6`, `R-14.8` |
| **Tick-count assertion helper** | `tests/harness/tick-assert.ts` | `expectTicksUntil(sim, predicate, n)` and `expectPhaseForTicks(sim, phase, n)` in `secondsToTicks()` units, so a boundary assertion is written in ticks and never in wall time; `expectFired(events, kind)` counts a tick's buffer. | `R-1.1`, `R-14.3` |

### The two binding rules for all fixtures

1. **A test never depends on wall-clock time.** No `Date.now`, no `performance.now`, no real timers, no `setTimeout`-based waiting in the node suite. Time is `step(n)`; the only place a real clock appears is the Playwright layer, where the browser *is* the system under test and waiting is a UI concern.
2. **A test never depends on unseeded randomness.** Every random draw a test observes comes from a pinned stream state or a fixed `runSeed`. The determinism suite additionally asserts this by re-running at two fixed seeds and requiring identical hashes per seed (`R-16.5`).

A test that reaches outside these fixtures — a `Math.random()` in a helper, a `sleep`, a real `ContentRegistry` in a unit test — is a defect, caught in review and by the architecture test's forbidden-source check (§11).

---

## Unit test list

One table per system. Columns: **Subject** (the behaviour worth protecting, phrased as a test name), **Rule** (the `R-*` it protects — never a restated number), **Assertion** (the concrete, mechanical check), **Module under test** (the owning file from `10-modules.md` §3.1). A row is a rule that can *break*; a system with no breaking rule is absent. Every assertion is written against the public surface or a `read` accessor — never a private field.

### Damage pipeline

Module under test: `sim/combat/damage-pipeline.ts` (`DamageSystem`), `sim/combat/stats.ts`.

| Subject (`describe`/`it`) | Rule | Assertion | Module |
|---|---|---|---|
| `pipeline runs stages 0→9 in the fixed order` | R-6.1 | A spy-ordered probe records the stage index visited for one instance; sequence equals `[1,2,3,4,5,6,7,8,9]` exactly. | `damage-pipeline.ts` |
| `additive flat adds summed before the single multiplicative pool` | R-6.2 | With flats `[3,4]` and pcts `[0.1,0.2]`, `D2 == (base+7) * (1+0.1+0.2)` (one pool, summed once), not `(base+7)*1.1*1.2`. | `damage-pipeline.ts` |
| `crit rolls once and multiplies at stage 3 only` | R-6.3 | Pin `STREAM_COMBAT` below/above `critChance`; assert `D3 == D2*critMultiplier` on hit and `D3 == D2` on miss; assert exactly one `STREAM_COMBAT` draw per instance. | `damage-pipeline.ts` |
| `defender DR applied at stage 4, not conflated with shields` | R-6.1 step 4, R-7.4 | `D4 == D3 * (1 - dr)`; shield value unchanged by stage 4. | `damage-pipeline.ts` |
| `elemental resistance applied at stage 5` | R-6.5 | `D5 == D4 * (1 - resist[element])`; a Physical instance is unaffected by Fire resist. | `damage-pipeline.ts` |
| `shields absorb before health within one instance, no carry-over` | R-7.3 | With `shield=5`, `finalDamage=12`: shield `→0`, health loses `7`; a second instance starts against `shield=0`. | `health.ts` |
| `overkill = max(0, finalDamage - healthBefore)` | R-6.9 | `healthBefore=4`, `finalDamage=10` ⇒ recorded overkill `== 6`; never heals, never spawns a second instance. | `damage-pipeline.ts` |
| ``DamageDealt` payload is exactly as specified` | R-6.12 | Emitted event's fields equal `{sourceHandle,targetHandle,amount:float,overkill:float,element,wasCrit,abilityId,tick}`; no extra field. | `damage-pipeline.ts`, `core/events` |
| `the same input tuple yields the same finalDamage (purity)` | R-6.10 | Call twice with identical `(rngState, attackerStats, defenderStats, flags)`; `finalDamage` bit-identical. | `damage-pipeline.ts` |
| `self and friendly damage suppressed` | R-6.11 | Player→player and player-summon→player instances resolve to no-damage; enemy→enemy (MVP) deals nothing. | `damage-pipeline.ts` |
| `hazard tick bypasses attacker pools and crit` | R-2.6 | A hazard instance has no crit roll and no `pctAdd`; it enters at stage 4 with `D3 == baseDamage`. | `damage-pipeline.ts`, `sim/world/hazards.ts` |
| `status DoT tick is subject to DR/resistance, not crit` | R-8.2 | A Burn tick's final equals `step(D)` from `sourcePostMitDamage`; no `STREAM_COMBAT` draw. | `damage-pipeline.ts` |

### Damage clamps and floors

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `DR clamps to [0, DR_CAP] after summing all sources` | R-6.4 | Sources summing to `0.95` clamp to `DR_CAP`; summing to `-0.2` clamp to `0`. | `stats.ts` |
| `resistance clamps to [RESIST_FLOOR, RESIST_CAP]` | R-6.5 | `-3.0 → RESIST_FLOOR`; `+2.0 → RESIST_CAP`. | `stats.ts` |
| `crit chance clamps to [0, CRIT_CHANCE_CAP]` | R-6.3 | `1.5 → CRIT_CHANCE_CAP`; `-0.1 → 0` (never rolls). | `stats.ts` |
| `crit multiplier clamps to [1.0, CRIT_MULT_CAP]` | R-6.3 | `0.5 → 1.0`; `99 → CRIT_MULT_CAP`. | `stats.ts` |
| `final damage floors at MIN_DAMAGE when the instance is eligible` | R-6.7 | Full resistance (`+RESIST_CAP` + DR cap) on a positive base ⇒ `finalDamage == MIN_DAMAGE`, never `0`. | `damage-pipeline.ts` |
| `hazard and DoT instances share the MIN_DAMAGE floor` | R-6.7 | A hazard tick reduced by DR still ≥ `MIN_DAMAGE`. | `damage-pipeline.ts` |
| `an ineligible instance fires no events and changes nothing` | R-7.5 | Discarded-before-step-1 instance emits no `DamageDealt`, consumes no RNG, leaves health untouched. | `damage-pipeline.ts` |

### Targeting

Module under test: `sim/combat/targeting.ts`, `TargetingSystem`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `nearest picks min squared distance` | R-5.6 #1 | Three enemies at known ranges ⇒ the closest handle; assert by handle equality. | `targeting.ts` |
| `lowest_health / highest_health pick min/max current HP` | R-5.6 #2–3 | Among three HP values, correct extreme chosen. | `targeting.ts` |
| `random_valid picks from an ascending-id candidate array, reproducibly` | R-5.6 #4 | Pin `STREAM_COMBAT`; the chosen index is identical across two identical runs; candidate array is sorted ascending by id before the draw. | `targeting.ts` |
| `directional excludes candidates outside the cone` | R-5.6 #5 | A candidate at `> DIRECTIONAL_CONE_DEG` half-angle from aim is not selectable even if nearest. | `targeting.ts` |
| `ground_targeted reports the centroid and its nearest candidate` | R-5.6 #6 | Point equals the clamped centroid; returned id == nearest candidate's id to that centroid. | `targeting.ts` |
| `self_centered returns caster origin and no target id` | R-5.6 #7 | `targetHandle == null`; origin == caster position. | `targeting.ts` |
| `ties break by ascending entity index for every strategy` | R-5.6 (all) | Two equidistant enemies ⇒ the lower entity index wins, for strategies 1–3 and 5. | `targeting.ts` |
| `range check uses RANGE_EPSILON_M` | R-5.7 | A candidate exactly at `range` is valid; at `range + epsilon/2` is excluded. | `targeting.ts` |
| `requireLineOfSight rejects an occluded candidate at fire time` | R-5.7 | A world AABB between origin and target removes it; a projectile already in flight is never re-validated. | `targeting.ts`, `los.ts` |
| `dead and DYING entities are never valid targets` | R-5.6, R-7.6 | An entity with `health ≤ 0` (DYING) is excluded from every candidate set. | `targeting.ts` |
| `targetFilter selects the correct faction` | R-5.6 | A player ability never targets the player; an enemy ability never targets another enemy (MVP). | `targeting.ts` |
| `candidates come only from the spatial hash, ascending-id` | R-2.10, R-2.11 | The returned set equals the radius-query result; no all-entity scan (assert the query was called). | `targeting.ts`, `sim/spatial` |

### Status effects — stacking and expiry

Module under test: `sim/combat/status.ts`, `StatusEffectSystem`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `an entity holds at most STATUS_MAX_INSTANCES instances` | R-8.1 | Applying a 13th instance of any kind triggers the per-kind eviction rule, never a 13th row. | `status.ts` |
| `Burn adds independent instances, evicting least-remaining at cap` | R-8.3, R-8.4 | At max Burn stacks, the instance with the least `remainingTicks` is removed and the new one added. | `status.ts` |
| `Burn tick = BURN_TICK_FRACTION × sourcePostMitDamage, captured once` | R-8.5 | Damage source changed after application ⇒ tick unchanged; value equals `BURN_TICK_FRACTION × S`. | `status.ts` |
| `Poison stacks to its max independently and bypasses shields` | R-8.3, R-7.3 | Poison tick reduces health with shield untouched; 9th stack evicts oldest. | `status.ts` |
| `Slow is strongest-wins and refreshes duration at equal magnitude` | R-8.3, R-8.8 | A weaker Slow never reduces magnitude; equal magnitude refreshes `remainingTicks` to base; only one Slow instance exists. | `status.ts` |
| `Slow never changes attack intervals or cooldowns` | R-8.8 | An ability's `cooldownLeft` delta is identical with and without Slow on the owner. | `status.ts`, `abilities/cooldowns.ts` |
| `Shock arcs on apply and adds an incoming-damage bonus` | R-8.3, R-8.7 | On apply, nearest enemy within `SHOCK_ARC_RANGE_M` takes `0.5×S` Lightning; incoming multiplier `M` includes `1 + 0.15×shockStacks`. | `status.ts` |
| `Vulnerability is additive, stacks to max, own timers` | R-8.3, R-8.7 | `M` term is `1 + 0.25×vulnStacks`; each stack expires on its own timer. | `status.ts` |
| `incoming multiplier sits between steps 5 and 6` | R-8.7, R-6.1 | Shelf order: resistance (5) → `M` → shield (6); a spy confirms the `M` factor is applied after step 5. | `damage-pipeline.ts`, `status.ts` |
| `Freeze refreshes duration; on expiry grants Freeze Immunity` | R-8.3, R-8.6 | Second Freeze application refreshes; after expiry the entity carries the immunity flag. | `status.ts` |
| `during Freeze Immunity a Freeze application becomes Slow` | R-8.6 | Incoming Freeze while immune emits no `StatusApplied(Freeze)` and applies Slow at the default magnitude. | `status.ts` |
| `boss and elite use their Freeze-immunity durations` | R-8.6, R-11.18, R-12.10 | Elite immunity window equals `FREEZE_IMMUNITY_ELITE_S`; a boss is Freeze-immune in all phases. | `status.ts`, `sim/boss/boss-damage-rules.ts` |
| `Stun takes the max remaining duration, not a stack` | R-8.9 | Two Stun applications ⇒ duration = max of the two, not sum; entity cannot move/dash/fire while stunned; cooldowns keep ticking. | `status.ts` |
| `Stun and knockback scale by (1 − statusResist) for the player only` | R-3.11, R-8.9 | Player with `playerStatusResist` gets a scaled Stun/knockback; an enemy does not read that scalar. | `player/kinematics.ts`, `status.ts` |
| `knockback impulse capped at KNOCKBACK_MAX_MPS with immunity window` | R-3.12 | A large force clamps to the cap; a second knockback within the immunity window is ignored. | `player/kinematics.ts` |
| `Cleanse removes Burn/Poison/Slow/Shock/Vuln, never Freeze or Stun` | R-8.10 | After Cleanse the removable instances are gone and Freeze/Stun remain. | `status.ts` |
| `effects do not apply to DYING or invulnerable entities` | R-8.2 | Applying any status to a DYING entity emits nothing and adds no instance. | `status.ts` |
| `expiry evaluated after damage each tick, ascending creation order` | R-8.1 | Two instances expiring on the same tick emit `StatusExpired` in creation order. | `status.ts` |
| `capped-to-zero instances apply no status` | R-8.11 | A `damageCapPerHit`-zero instance that deals no damage applies no status. | `boss-damage-rules.ts`, `status.ts` |

### Ability trigger timing (interval, cooldown, ultimate)

Module under test: `sim/abilities/cooldowns.ts`, `sim/abilities/fire-order.ts`, `AbilitySystem`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `interval ability fires exactly at its interval boundary` | R-5.3 | With `attackIntervalS` = 4 ticks, `AbilityFired` occurs on tick `n+4`, `n+8`, …; not at `n+3` or `n+5`. | `cooldowns.ts` |
| `interval ability does not fire without a valid target` | R-5.3 | No candidate in range ⇒ no fire this tick; the timer keeps advancing. | `ability-system.ts` |
| `cooldown ability fires on the first valid tick after cooldown` | R-5.3 | A target arriving mid-cooldown fires on the `cooldownS` tick boundary, not earlier. | `cooldowns.ts` |
| `an ability declares exactly one trigger kind` | R-5.3 | Content validation rejects a def with both/neither; runtime reads its declared kind only. | `content/schemas`, `abilities/instance-factory.ts` |
| `cooldowns advance only in RUN_ACTIVE / BOSS_INTRO` | R-5.3, R-14.3 | `cooldownLeft` unchanged across `LEVEL_UP`, `PAUSED`, `REGION_TRANSITION` ticks. | `cooldowns.ts`, `session-fsm.ts` |
| `cooldowns persist across level-up, pause and transition` | R-5.17 | `cooldownLeft` before/after a `LEVEL_UP`→`RUN_ACTIVE` cycle is equal. | `cooldowns.ts` |
| `cooldowns reset to ready on evolution, not on level-up` | R-5.17, R-10.12 | Evolving resets the output's cooldown; a plain ability-upgrade does not. | `cooldowns.ts`, `evolution-resolver.ts` |
| `multi-ability fire order = slot index, then abilityDefId` | R-5.5 | Two ready abilities fire in one tick in ascending `slotIndex`; equal slots break lexicographically by `abilityDefId`. | `fire-order.ts` |
| `ultimate is blocked while FROZEN/STUNNED or in BOSS_INTRO/LEVEL_UP/PAUSED` | R-5.15 | Manual ultimate input in each blocked phase produces no `UltimateUsed`. | `ability-system.ts` |
| `ultimate cooldown is per-creature and resets only at run start` | R-5.15, R-5.17 | Two `UltimateUsed` events are separated by at least `ultimateCooldownS`. | `cooldowns.ts` |

### Projectiles

Module under test: `sim/combat/projectiles.ts`, `ProjectileSystem`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `motion order: homing steer → integrate → collide → decrement lifetime` | R-5.8 | Spy order equals the four steps; a projectile past `lifetimeTicks == 0` despawns on that tick. | `projectiles.ts` |
| `homing steers by at most HOMING_TURN_RATE × dt` | R-5.8 | A large target offset produces a turn of exactly the cap in one tick, never instant snap. | `projectiles.ts` |
| `a projectile with no homingTarget travels straight; ballistic applies gravity` | R-5.8 | Straight: velocity unchanged; ballistic: `vy` changes by `GRAVITY_MPSS × dt`. | `projectiles.ts` |
| `lifetime defaults to DEFAULT_PROJECTILE_LIFETIME_S, hard-caps` | R-5.9 | Omitted `lifetimeS` ⇒ default; a value above the max is capped. | `projectiles.ts` |
| `pierce decrements per unit hit; despawns below zero` | R-5.11 | `pierceRemaining` decrements once per distinct unit; the projectile continues while `≥ 0` after decrement per the rule. | `projectiles.ts` |
| `a single projectile damages a unit at most once` | R-18.1, R-5.11 | Re-entering the same unit's capsule on later ticks deals no second instance (hit-set by handle). | `projectiles.ts` |
| `world hit despawns the projectile` | R-5.11 | Overlap with `LAYER_WORLD` AABB ⇒ despawn in the same tick, no damage. | `projectiles.ts` |
| `fan emission: count, spread angle and order` | R-5.10 | `projectileCount = 3` ⇒ total fan `(3-1)×SPREAD_PER_EXTRA_PROJECTILE_DEG`, centred on aim, emitted in ascending index order. | `abilities/emission.ts` |
| `per-projectile jitter drawn from STREAM_COMBAT` | R-5.10, R-16.1 | Jitter magnitude ≤ `SPREAD_JITTER_DEG`; draws come only from `STREAM_COMBAT`. | `abilities/emission.ts`, `core/rng` |
| `multi-hit instance count and spacing` | R-5.12 | An ability with `ticks: n` emits `n` instances spaced by `multiHitIntervalS`, in ascending tick index. | `ability-system.ts` |
| `AoE shape intersection applies one instance per tick` | R-5.13 | Circle/sphere membership by capsule intersection; AoE hits apply no pierce. | `combat/zones.ts` |
| `on-hit/on-kill trigger order is fixed and non-recursive` | R-5.14, R-18.6 | Order is `DamageDealt` → attacker on-hit → status → death/on-kill/reward; damage from a kill trigger is queued to the next tick. | `combat/triggers.ts`, `damage-system.ts` |

### Ability slots and summons

Module under test: `sim/upgrades/slot-manager.ts`, `sim/combat/summons.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `the starting ability occupies slot 1 and cannot be removed` | R-5.1, R-5.2 | Run start shows the creature ability at level 1 in slot 1; no operation frees slot 1. | `slot-manager.ts`, `instance-factory.ts` |
| `a new ability fills the lowest free slot index` | R-10.9 | Applying a `NewAbility` writes the lowest `null` active slot. | `slot-manager.ts` |
| `an ability-upgrade does not consume a slot` | R-10.9 | Leveling an owned ability leaves the active-slot occupancy unchanged. | `slot-manager.ts` |
| `summon cap replaces the oldest beyond SUMMON_MAX_ACTIVE` | R-5.16 | A 7th summon despawns/replaces the oldest; summons are not counted toward the enemy concurrency cap. | `summons.ts`, `spawn/caps.ts` |
| `summons do not drop loot` | R-5.16 | A dying summon emits no `RewardGranted`. | `combat/drops.ts` |

### Experience and leveling

Module under test: `sim/progression/experience.ts`, `xp-orb.ts`, `level-up.ts`, `ExperienceSystem`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `xpToNext comes from the precomputed table, not Math.pow` | R-9.5, R-16.6 | `xpToNext(L)` equals the table value for `L = 1..PLAYER_LEVEL_CAP`; the table was built at content load. | `progression/experience.ts`, `content/balance` |
| `the XP table is monotonic across the whole range` | R-9.5 | `xpToNext(L+1) ≥ xpToNext(L)` for every `L`; a property test over the full table. | `content/balance` |
| `orb value multiplied by the region XP multiplier at spawn` | R-9.1 | An orb spawned in region `k` carries `base × (1 + 0.15×(k-1))`; a tier change is not re-applied later. | `progression/xp-orb.ts` |
| `orb collected at pickup radius, after magnet pull` | R-9.2, R-9.4 | Order per tick: magnet pull then collection test; collection radius = base × `(1 + ΣpickupRadiusPct)`. | `progression/xp-orb.ts` |
| `magnet pulls toward the player at MAGNET_PULL_SPEED_MPS` | R-9.4 | Magnitude per tick equals the constant; no orbit; radius = `pickupRadius × MAGNET_RADIUS_MULT`. | `progression/xp-orb.ts` |
| `overflow XP carries into the next level` | R-9.7 | One orb crossing two thresholds levels twice; excess applied in full; nothing lost. | `progression/experience.ts` |
| `orb awards XP in full even at level cap` | R-9.6 | At `PLAYER_LEVEL_CAP` an orb awards Essence at `XP_ORB_VALUE_TO_ESSENCE` and triggers no level-up. | `progression/experience.ts`, `essence-ledger.ts` |
| `crossing a threshold enters LEVEL_UP` | R-9.8 | A collecting tick whose total ≥ threshold transitions the session to `LEVEL_UP`. | `level-up.ts`, `session-fsm.ts` |
| `LEVEL_UP_GRACE_TICKS run gameplay then freeze` | R-9.8, R-14.4 | During the grace window input is ignored but gameplay runs; afterwards only Upgrade+Cleanup run. | `level-up.ts`, `system-order` |
| `multi-level from one orb loops the choice state` | R-9.7, R-9.8 | Two thresholds crossed ⇒ two `LevelUpOffered` events, the second with the remaining XP. | `progression/level-up.ts` |
| `level-up is discarded if the player dies first` | R-9.13, R-18.7 | A death on the same tick/queued before selection ⇒ no upgrade applied, run proceeds to `RUN_RESULTS`. | `level-up.ts`, `session-fsm.ts` |
| `a pending heal applies before same-tick damage` | R-18.5 | Top-of-tick heal raises health, then the killing blow; if still ≤ 0, death proceeds. | `combat/health.ts`, `session-fsm.ts` |

### Upgrade offer generation

Module under test: `sim/upgrades/offer-generator.ts`, `eligibility.ts`, `rarity.ts`, `progression/choice-gen.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `produces exactly CHOICE_COUNT candidates` | R-9.9 | A full eligible pool yields exactly `CHOICE_COUNT` draws; no dupes within a screen. | `offer-generator.ts` |
| `eligibility: requiredAbility owned at ≥ requiredAbilityLevel` | R-10.6 | An upgrade whose `requiredAbility` is absent/under-levelled is never offered. | `eligibility.ts` |
| `eligibility: level caps exclude maxed upgrades` | R-10.6, R-10.8 | An attribute at `ATTRIBUTE_LEVEL_MAX` is ineligible; an ability at `ABILITY_LEVEL_MAX` yields no `AbilityUpgrade` for it. | `eligibility.ts`, `level-cap.ts` |
| `eligibility: prerequisites are conjunctive` | R-10.10 | Removing any single prerequisite flips the upgrade to ineligible. | `eligibility.ts` |
| `eligibility: characterCompatible via tag intersection or ["any"]` | R-10.6 | A creature with disjoint tags never sees the upgrade; `["any"]` is always compatible. | `eligibility.ts` |
| `a banished upgrade never appears again this run` | R-9.10 | After banish, the id is absent from every subsequent offer this run. | `offer-generator.ts` |
| `NewAbility is excluded when active slots are full; AbilityUpgrade allowed` | R-5.1, R-10.9 | Full active slots ⇒ no `NewAbility` candidate; an owned ability's upgrade remains eligible. | `eligibility.ts`, `slot-manager.ts` |
| `rarity weights: base + level term, common unmodified by fortune` | R-10.3, R-10.4 | `w_r/w_e/w_l` include their level terms; `w_c` is unchanged by `fortune`; non-common weights scale by `(1 + FORTUNE_WEIGHT_COEF×fortune)`. | `rarity.ts` |
| `weights clamp ≥ 0 and normalize to a probability vector` | R-10.4 | After a large negative fortune the vector sums to `1` with no negative entry. | `rarity.ts` |
| `synergy tag applies SYNERGY_WEIGHT_MULT before normalization` | R-10.13 | A tagged upgrade's weight is multiplied exactly once; tags do not gate eligibility. | `rarity.ts` |
| `draw walks the CDF in ascending upgradeDefId, then uniform within tier` | R-10.5 | Pin `STREAM_CHOICE` ⇒ the drawn id is reproducible; the CDF walk order is ascending id. | `offer-generator.ts` |
| `draws use only STREAM_CHOICE` | R-10.5, R-16.1 | A level-up screen advances no other gameplay stream. | `offer-generator.ts`, `core/rng` |
| `reroll regenerates a fresh draw, excluding nothing already seen` | R-9.10 | After reroll the candidate set may include previously-shown ids; it is a fresh draw from the same eligible set. | `offer-generator.ts` |
| `reroll with an empty pool is refunded and falls back` | R-18.20 | An empty eligible pool ⇒ the reroll count is unchanged and the fallback ladder runs. | `choice-gen.ts` |
| `shortfall ladder: attributes → fallback_heal → fallback_essence` | R-9.11 | Fewer than `CHOICE_COUNT` eligible ⇒ fill in ladder order; `fallback_essence` always fills the last slot. | `choice-gen.ts` |
| `candidate order in the screen is by drawn index, ties by id` | R-9.9 | The presented order matches draw order; equal-weight tie at final draw breaks by ascending id. | `offer-generator.ts` |
| `skip banks the skip Essence and no XP refund` | R-9.10 | Skip emits `LevelUpSkipped` with the Essence amount; XP total unchanged. | `progression/level-up.ts` |
| `LevelUpOffered carries the candidate set` | `02` §8.2 | The event's `candidates` equals the generated set in order. | `choice-gen.ts`, `core/events` |

### Upgrade application and evolution

Module under test: `sim/upgrades/apply.ts`, `evolution-resolver.ts`, `progression/derived-stats.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `application is atomic at the start of the next tick` | R-10.7 | Selecting an upgrade mid-screen ⇒ effect visible on the first `RUN_ACTIVE` tick, not the current one. | `apply.ts` |
| `derived stats recomputed before next damage resolution` | R-10.7, R-10.11 | maxHealth/moveSpeed/crit/DR/pools match the new build on the first post-apply tick. | `derived-stats.ts` |
| `application is idempotent-guarded against double-apply` | R-10.11 | Applying the same selection twice increments the run applied-count once. | `apply.ts` |
| `each category applies through its declared path` | R-10.11 | NewAbility/AbilityUpgrade/Attribute/Passive/Special each mutate the right slot/stat and emit `UpgradeApplied`. | `apply.ts` |
| `an evolution arms only with all ingredients + required passives` | R-10.12 | Missing a single ingredient at `≥ minLevel`, or a `requiredPassives` entry, leaves the recipe unarmed. | `evolution-resolver.ts` |
| `applying an evolution consumes ingredients and frees slots` | R-10.12 | Ingredient abilities removed; output placed in lowest freed slot at `outputStartLevel`. | `evolution-resolver.ts`, `slot-manager.ts` |
| `evolution marks the output evolved and unlocks its higher cap` | R-10.12, R-10.8 | `evolved = true`; `ABILITY_LEVEL_MAX_EVOLVED` is reachable; evolution overrides replace targeting/AoE/status. | `evolution-resolver.ts` |
| `net slot usage decreases by (ingredients − 1)` | R-10.12 | Occupancy after evolution = occupancy before − (ingredients − 1); never exceeds the active cap. | `slot-manager.ts` |
| `evolution resolution order is deterministic when several arm` | R-10.12, `04` §9.4 | Multiple armed recipes resolve in the documented order; a replay reproduces the same output each time. | `evolution-resolver.ts` |
| `meta multiplier cap binds at high permanent levels` | R-15.9 | `vitality` above the bind point contributes exactly `META_STAT_MULT_CAP`, applied as its own post-run pool. | `derived-stats.ts` |
| `creature stat cap never exceeded` | R-15.8 | No creature derived stat exceeds `CREATURE_STAT_MULT_MAX × kinematics_default`. | `derived-stats.ts`, `content/creatures` |

### Spawning, budget and caps

Module under test: `sim/spawn/spawn-director.ts`, `difficulty.ts`, `placement.ts`, `archetype-table.ts`, `wave-controller.ts`, `caps.ts`, `elite-promotion.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `D computed from time, region, level, setting` | R-11.5 | `D` equals the four-factor product for a known `t`, region, level and setting; clamped to `[DIFFICULTY_MIN, DIFFICULTY_MAX]`. | `difficulty.ts` |
| `D clamps under long Survival runs` | R-18.19 | A very long run's `D` plateaus at `DIFFICULTY_MAX`, never diverges. | `difficulty.ts` |
| `budget rate = SPAWN_BASE_RATE × D` | R-11.13 | Accumulator increment per tick equals `rate × dt`; at `D=1` this is the base rate. | `spawn-director.ts` |
| `accumulator clamps at SPAWN_BUDGET_BACKLOG_MAX, excess discarded` | R-11.13 | A long frozen stretch adds no more than the cap; excess is not banked. | `spawn-director.ts` |
| `spends only while aliveEnemies < MAX_ENEMIES_ALIVE and affordable` | R-11.12, R-11.14 | At the cap no spawn occurs and the accumulator holds clamped. | `caps.ts`, `spawn-director.ts` |
| `archetype pick uses the region/survival weight table, ascending-id walk` | R-11.16 | Pin `STREAM_SIM` ⇒ reproducible pick; weights match the active region's column. | `archetype-table.ts` |
| `ring spawn places 18–30 m from the player, never inside geometry or within the min distance` | R-11.15 | Every produced position satisfies the ring bounds, `≥ SPAWN_MIN_PLAYER_DIST_M`, and is not in an obstacle or out of bounds. | `placement.ts` |
| `placement falls back to the nearest anchor after max tries` | R-11.15 | Forced all-ring-rejection ⇒ nearest anchor within `SPAWN_ANCHOR_MAX_M` used. | `placement.ts` |
| `skipped placement keeps the points and retries next tick` | R-18.3 | No valid placement ⇒ no enemy spawned; accumulator retains (clamped) points. | `placement.ts`, `spawn-director.ts` |
| `wave throttle: 1.0 for waves 1–4, elite mult for wave 5` | R-11.17, R-1.7 | Effective rate is scaled by the wave's `waveSpawnMult`; between waves it is 0 for the pause. | `wave-controller.ts` |
| `elite wave force-spawns the guaranteed elite at wave start` | R-1.7 | Wave 5 start ⇒ exactly `ELITE_WAVE_GUARANTEED_ELITES` elite present at start. | `wave-controller.ts`, `elite-promotion.ts` |
| `elite promotion probability promotes a normal spawn` | R-11.18 | Pin `STREAM_SIM`; a promoted spawn uses `elite_alpha` with `ELITE_STAT_MULT` health/damage and speed ×1.0. | `elite-promotion.ts` |
| `elite promotion is skipped when elite type is absent` | R-18.14 | Without `elite_alpha` in the registry the normal spawn proceeds, no error. | `elite-promotion.ts` |
| `enemy cull by distance despawns without reward` | R-7.9 | Beyond `ENEMY_CULL_DISTANCE_M` ⇒ despawn, no `RewardGranted`/XP orb. | `CleanupSystem`, `caps.ts` |
| `pool exhaustion drops + counts, never allocates` | R-18.17 | A 321st enemy request returns null, increments the drop counter, allocates nothing. | `ecs/pools/PoolRegistry.ts` |
| `projectile cap drops new spawns + counts` | R-11.14, R-18.4 | At `MAX_PROJECTILES_ALIVE` a new projectile is dropped and counted; no live projectile is recycled. | `projectiles.ts`, `caps.ts` |

### Enemies and AI

Module under test: `sim/ai/steering.ts`, `behaviours/`, `enemy-attack-executor.ts`, `sim/systems/enemy-ai-system.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `stat scaling from D: health, damage, speed, interval floor` | R-11.6 | `maxHealth` and `damage` scale by their `(D-1)` coefficients; speed capped at `ENEMY_SPEED_CAP_MPS`; interval ≥ `ENEMY_ATTACK_INTERVAL_FLOOR_S`. | `spawn/scaling.ts` |
| `aggro state machine IDLE→ALERT→CHASE→ATTACK and kiting` | R-11.7 | Detection within `ENEMY_DETECT_RADIUS_M` alerts; leaving `ENEMY_AGGRO_LEASH_M` returns to `IDLE` at the anchor. | `enemy-ai-system.ts`, `ai/behaviours` |
| `think cadence is staggered by entityIndex % interval` | R-11.7 | Only the tick-modulo cohort thinks each tick; think count per tick is bounded. | `enemy-ai-system.ts` |
| `steering: desired + separation + avoidance, then normalize × speed` | R-11.8 | A known neighbour set produces the expected sum; separation only within `SEPARATION_RADIUS_M`. | `ai/steering.ts` |
| `enemy melee windup commits for ENEMY_MELEE_WINDUP_S` | R-11.10 | During windup the enemy is committed; damage instance applied at windup end. | `enemy-attack-executor.ts` |
| `explosive detonates for its damage radius and self-kills with reward` | R-11.10 | On reaching `detonationRadius`, fuse `EXPLOSIVE_FUSE_S`, then a `EXPLOSIVE_RADIUS_M` damage instance and self-death awarding XP/Essence. | `behaviours/rush-detonate.ts` |
| `stagger interrupts windup but never an active damage frame` | R-11.11 | A hit-staggered basic enemy loses its windup; a tank/elite (`poise ≥ 1`) ignores stagger. | `enemy-damage-reaction.ts` |
| `enemy attacks never push the player and only damage via attacks` | R-3.10 | Player-vs-enemy contact alone causes no damage and no push. | `collision-system.ts` |

### Bosses

Module under test: `sim/boss/boss-fsm.ts`, `boss-move-scheduler.ts`, `arena-mechanics.ts`, `boss-damage-rules.ts`, `boss-scaling.ts`, `boss-summons.ts`, `boss-rewards.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `FSM order DORMANT→INTRO→ACTIVE⇄PHASE_TRANSITION→DEAD` | R-12.2 | Legal transitions only; an illegal transition is a `SimInvariantError`. | `boss-fsm.ts` |
| `phase 2/3 entered once at the HP thresholds, monotonic` | R-12.3 | Crossing `≤ 0.66` ⇒ phase 2 and never back; a second crossing on the same tick is not double-applied. | `boss-fsm.ts` |
| `threshold checked after each damage application, at most one per tick` | R-12.3 | Two instances in one tick crossing both thresholds ⇒ only one transition. | `boss-fsm.ts` |
| `phase transition grants i-frames, clears the attack queue, runs onEnter` | R-12.5 | During `BOSS_TRANSITION_S` no damage instance resolves; onEnter effects (hazards/summons) fire. | `boss-fsm.ts` |
| `phase attack-speed and recovery multipliers applied` | R-12.4 | Phase 2/3 intervals and recovery windows use their documented multipliers. | `boss-move-scheduler.ts` |
| `telegraph windup/active/recovery windows honoured` | R-12.6 | Default and heavy windups use their constants; the telegraph window is reported for its whole duration. | `boss-move-scheduler.ts` |
| `enrage on phase 3 sets speed/interval/windup multipliers` | R-12.7 | Entering phase 3 (or the Survival enrage time) applies the three multipliers; windup never below `BOSS_MIN_WINDUP_S`; enrage is permanent. | `boss-fsm.ts` |
| `boss is CC-immune: no Freeze/Slow/Stun/knockback` | R-12.10 | Freeze/Slow/Stun/knockback applications on a boss are refused in all phases. | `boss-damage-rules.ts` |
| `Shock/Vulnerability bonus halved on a boss` | R-12.10 | `M` uses the halved `BOSS_DEBUFF_MULT` for a boss defender. | `boss-damage-rules.ts` |
| `damageCapPerHit clamps a single instance before shields; capped instances still apply status` | R-12.10 | With a non-zero cap, `finalDamage ≤ cap` and status applies. | `boss-damage-rules.ts` |
| `boss HP/damage scaling uses the boss coefficient` | R-12.11 | `BOSS_HEALTH_SCALE_COEF` applied to `(D-1)` for health only; damage uses R-11.6. | `boss-scaling.ts` |
| `boss can never die during PHASE_TRANSITION` | R-18.11 | A queued lethal instance resolves after the transition, not within it. | `boss-fsm.ts` |
| `summon cap enforced` | R-12.12 | Adds beyond `BOSS_SUMMON_CAP` are deferred; bounded by the global enemy cap. | `boss-summons.ts` |
| `slamZone and bossRift arena mechanics fire on their timers` | R-12.8 | A slamZone deals its damage in its radius after its windup; rifts emit adds per interval. | `arena-mechanics.ts` |
| `boss death opens the gate, grants rewards, sets victory for the final boss` | R-12.13, R-1.11 | On death: gate open, tier Essence, declared unlock, `BossDefeated`; the final boss sets outcome `victory`. | `boss-rewards.ts` |

### Progression, economy and meta

Module under test: `sim/progression/essence-ledger.ts`, `run-result.ts`, `sim/combat/drops.ts`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `tier Essence banked at kill time` | R-15.2, R-9.3 | Killing a tier-T enemy adds the R-9.1 tier value to the run ledger exactly once. | `drops.ts`, `essence-ledger.ts` |
| `drops: orb count and essence-drop chance` | R-9.3 | `dropCount` orbs created; Essence banked directly with the declared chance; elite heal globe at its chance. | `drops.ts` |
| `region clear grants Essence and a forced level-up` | R-1.10, R-13.7 | Portal entry banks `ESSENCE_REGION_CLEAR` and opens a forced choice. | `stage/transition.ts` |
| `run reward = banked Essence + completion bonus (+ survival board)` | R-15.4 | Settle total equals the sum of the three sources; Survival adds the scoreboard Essence. | `run-result.ts`, `essence-ledger.ts` |
| `run complete awards ESSENCE_RUN_COMPLETE_PER_REGION × regions cleared` | R-15.3 | Victory over 3 regions ⇒ the completion bonus equals the documented product. | `run-result.ts` |
| `essence is credited even on failure; only abandoned bonus forfeited` | R-15.10 | A failure run credits all banked Essence; an abandoned run forfeits only the unbanked completion bonus. | `run-result.ts` |
| `settle happens once, at RUN_RESULTS, not per tick` | R-15.4, R-18.8 | A whole run emits exactly one settle transaction; no per-tick save. | `run-result.ts`, `services/save` |
| `survival Essence is awarded only at run end` | R-15.6 | No mid-run Survival Essence award; a single award at end from the score. | `run-result.ts` |
| `survival score formula` | R-1.13 | `score = floor(SURVIVAL_SCORE_PER_SECOND × time) + Σ tierScore + 1000×bosses`; reproduced for a fixed tape. | `run-result.ts` |
| `anti-double-count: a reward is granted once` | R-9.3, R-5.14 | `EntityDied` rewards resolve once even if the death is observed by two systems. | `drops.ts` |
| `permanent upgrade purchase: cost, level cap, monotonic cost` | R-15.5 | Buying level `l` costs `base×(l+1)`; cap at `META_UPGRADE_LEVEL_MAX`; cost strictly increases. | `services/save/meta.ts` |
| `permanent upgrades cannot be purchased mid-run` | R-18.15 | A purchase attempt during `RUN_ACTIVE` is refused; run derived stats frozen at start. | `services/save/meta.ts`, `derived-stats.ts` |
| `unlock triggers: guardian defeat, classic victory` | R-15.7 | Beating the Guardian unlocks its creature; winning Classic unlocks its creature; unlocks are one-way. | `services/save/unlocks.ts` |
| `statistics counters increment at their declared sites` | R-15.1 | kills, bosses, stages, playtime, best time, best score each increment exactly once per event. | `services/save/stats.ts` |
| `meta contributes at most META_STAT_MULT_CAP to any stat` | R-15.9 | Full permanent upgrades on one stat yield exactly the cap, not the uncapped sum. | `derived-stats.ts` |

### Session state machine and the pause matrix

Module under test: `sim/session/session-fsm.ts`, `sim/systems/registry.ts` (`phaseMask`).

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `legal phase transitions only` | R-1.14 | Each phase's legal exits are the documented ones; an illegal transition throws. | `session-fsm.ts` |
| `RUN_ACTIVE skips nothing; every gameplay system runs` | R-14.3 | System-run spy: all gameplay systems executed for the tick. | `registry.ts` |
| `LEVEL_UP runs grace then freezes gameplay` | R-14.3, R-14.4 | First `LEVEL_UP_GRACE_TICKS` run gameplay with input ignored; afterwards only Upgrade+Cleanup. | `session-fsm.ts`, `registry.ts` |
| `PAUSED freezes all gameplay, keeps Cleanup` | R-14.3, R-14.9 | No gameplay system runs; Cleanup runs; accumulator is not advanced. | `registry.ts` |
| `BOSS_INTRO latches input, runs spawn+timer, suspends damage` | R-14.3, R-1.15, R-12.9 | Input latched not applied; SpawnSystem and RunTimer run; Damage/Ability/Projectile do not. | `registry.ts` |
| `REGION_TRANSITION runs the forced choice and stage, freezes the rest` | R-14.3, R-1.10 | UpgradeSystem (forced choice) and StageSystem run; movement/AI/combat frozen. | `registry.ts`, `stage/transition.ts` |
| `RUN_RESULTS freezes the sim except Cleanup; no mutation` | R-14.10 | Statistics read from a frozen snapshot; only Cleanup runs. | `session-fsm.ts`, `snapshot/ui-projection.ts` |
| `portal charging keeps gameplay running` | R-1.9, `02` §6 note | Standing in the portal radius for `PORTAL_CHARGE_TIME_S` does not pause; spawn rate unchanged. | `stage/portal.ts` |
| `runTimeS advances only in RUN_ACTIVE / BOSS_INTRO` | R-1.15 | `runTimeS` unchanged across LEVEL_UP/PAUSED/TRANSITION/RESULTS ticks. | `systems/run-timer.ts` |
| `minimum run guard blocks early results and defers a death` | R-1.16 | A death before `MIN_RUN_TICKS` does not enter `RUN_RESULTS` until the guard elapses. | `session-fsm.ts` |
| `input pressed bits are consumed once and cleared on phase change` | R-18.2 | A `pressed` bit fires one tick; the bit is cleared on entering PAUSED/LEVEL_UP/BOSS_INTRO/RESULTS. | `systems/input-system.ts` |
| `tab blur forces PAUSED from RUN_ACTIVE, stays LEVEL_UP mid-level-up` | R-14.5, R-18.10 | `visibilitychange→hidden` from `RUN_ACTIVE` ⇒ `PAUSED`; while `LEVEL_UP` ⇒ stays `LEVEL_UP`; accumulator reset on return. | `services/clock`, `session-fsm.ts` |
| `accumulator clamp discards excess and never banks it` | R-14.2 | A frame worth > `MAX_SUB_STEPS` ticks runs exactly `MAX_SUB_STEPS` and zeroes the remainder. | `services/clock/sim-loop.ts` |
| `registry: unique order keys, non-empty phase masks` | `02` §5.2 | No two systems share an `order`; every `SystemId` appears exactly once; every mask is non-empty. | `systems/registry.ts` |

### Save, migrations and persistence contract

Module under test: `services/save/save-service.ts` and the R-15/R-18.8 rules (owner `12-save.md` is not yet authored — see Deferred).

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `at most one write per discrete event` | R-18.8 | Run end / unlock / purchase / settings change each cause exactly one write; no per-tick write. | `services/save/save-service.ts` |
| `settle is at-most-once across a reload` | R-15.4 | A run settled, then reloaded before completion, does not double-credit. | `services/save/settle.ts` |
| `missing or invalid fields fall back to safe defaults` | R-15.1, `11` load contract | A save loaded with absent optional fields yields the documented defaults and does not throw. | `services/save/save-service.ts` |
| `a migration from an older schema version yields a valid current record` | `11` versioning, R-15.1 | Each shipped migration fixture loads to a schema-valid record whose counters equal the expected upgraded values. | `services/save/*` (fixtures under `tests/fixtures/replays`) |
| `save data from a future schema version is rejected, not misread` | `11` versioning | A record with a version above the current build is refused with a typed error; no partial application. | `services/save/save-service.ts` |
| `statistics round-trip preserves every field` | R-15.1 | Write→read of a full statistics record is field-for-field equal. | `services/save/stats.ts` |

### Player kinematics

Module under test: `sim/player/kinematics.ts`, `PlayerMovementSystem`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `desired velocity from input, no diagonal speed bonus` | R-3.3 | Perpendicular keys produce a unit vector (magnitude ≤ 1); opposite keys cancel. | `player/kinematics.ts` |
| `accel/decel/friction toward the target velocity` | R-3.2 | `v' = moveTowards(v, target, rate×dt)` for each case; friction applied with no input. | `player/kinematics.ts` |
| `max speed = base × (1 + ΣmoveSpeedPct), capped` | R-3.1 | A large `ΣmoveSpeedPct` clamps the result at `PLAYER_MAX_SPEED_CAP_MPS`. | `player/kinematics.ts` |
| `air control uses its reduced accel and speed target` | R-3.4 | Airborne accel ≤ `AIR_CONTROL_ACCEL_MPSS`; horizontal target = ground × `AIR_CONTROL_SPEED_MULT`. | `player/kinematics.ts` |
| `jump only when grounded with coyote/buffer windows` | R-3.6 | A jump within `COYOTE_TIME_S` after leaving ground is legal; outside it is not; buffer window respected. | `player/kinematics.ts` |
| `variable jump height clamps release velocity` | R-3.7 | Early release clamps upward velocity to `JUMP_RELEASE_VELOCITY_MPS`; the min hop height results. | `player/kinematics.ts` |
| `dash impulse, duration, iframes, charges` | R-3.8, R-3.9 | Constant dash velocity for `DASH_DURATION_S`; invulnerable for the iframe window; a charge is consumed and recharges on its timer. | `player/kinematics.ts` |
| `dash blocked while STUNNED or FROZEN` | R-3.8, R-3.9 | Dashing in either state fails; no charge consumed. | `player/kinematics.ts` |
| `gravity and terminal fall speed` | R-3.5 | Airborne `vy` changes by `GRAVITY_MPSS×dt`, clamped at `TERMINAL_FALL_MPS`; grounded `vy ≥ 0`. | `player/kinematics.ts` |
| `wall collision slides, never stops` | R-3.10 | Velocity into a wall is removed; tangential component retained; position clamped in bounds. | `physics/bridge.ts`, `collision-system.ts` |
| `movement is not slowed by casting; ultimates do not root` | R-3.13 | Speed while an ability/ultimate is active equals the free-move speed. | `player/kinematics.ts`, `ability-system.ts` |
| `zero-length move vector never produces NaN` | R-18.18 | A below-`EPS_NORM` desired vector yields a zero vector, no NaN in `Transform`. | `core/math` |

### World, hazards and portals

Module under test: `sim/world/*`, `sim/stage/*`.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `arena bounds clamp unit positions inside the rectangle` | R-2.4 | A unit pushed at a wall stays within `[min+r, max-r]`. | `world/bounds.ts` |
| `hazard tick damage and interval` | R-2.6 | Lava/spikes apply their `tickDamage` every `tickIntervalS`; the instance enters at step 4 (no attacker pools). | `world/hazards.ts` |
| `hazard tick does not bypass shields` | R-7.3, R-2.6 | A hazard tick is absorbed by shields first (unlike a DoT). | `world/hazards.ts`, `combat/health.ts` |
| `portal charges only while inside the radius, resets on leaving` | R-1.9 | `chargeTicks` increases inside, resets to 0 outside; activation at the full charge time. | `stage/portal.ts` |
| `only one portal per region, placed ≥ PORTAL_MIN_ENEMY_CLEAR_M from anchors` | R-13.4 | Placement constraint validated; a second spawn attempt does nothing. | `stage/portal.ts` |
| `region transition preserves run state, resets region-scoped state` | R-13.5 | After transition: build/level/XP/Essence/cooldowns preserved; alive enemies/hazards/wave index/boss FSM reset. | `stage/transition.ts` |
| `orbs uncollected at a transition are lost; banked XP is not` | R-18.12 | Orbs despawn with the old region; banked XP preserved. | `stage/transition.ts` |
| `final boss triggers on passing its radius, victory on its death` | R-13.6, R-1.11 | Crossing `BOSS_TRIGGER_RADIUS_M` starts the encounter; its death sets `victory`. | `stage/final-boss-gate.ts`, `boss-rewards.ts` |
| `wave completion and region completion at the wave count` | R-1.6 | Wave advances after its duration; region completes after `WAVES_PER_WAVE_REGION` waves; region 1 opens a portal on completion. | `spawn/wave-controller.ts`, `stage/stage-fsm.ts` |

---

## Boundary and edge-case tests

The adversarial cases. Each is a named test in `tests/unit/boundaries/` or `tests/unit/property/`, listed against the invariant it protects. These are written because they are the cases that *actually* ship bugs: the clamp that binds, the list mutated mid-iteration, the same-tick collision of two systems, the degenerate input.

| # | Adversarial case | Test | Invariant protected |
|---:|---|---|---|
| B1 | Zero base damage | `zero base: eligible instance floors at MIN_DAMAGE` | R-6.7 (floor at MIN_DAMAGE for an eligible instance) |
| B2 | Exactly minimum damage | `finalDamage == MIN_DAMAGE is not further reduced` | R-6.7 |
| B3 | Resistance at the upper clamp | `resistance = RESIST_CAP leaves ≥ MIN_DAMAGE` | R-6.5, R-6.7 |
| B4 | Resistance at the lower clamp (weakness) | `resistance = RESIST_FLOOR doubles the pre-floor value` | R-6.5 |
| B5 | DR at cap | `DR = DR_CAP leaves ≥ MIN_DAMAGE` | R-6.4, R-6.7 |
| B6 | DR and resistance together at both clamps | property test over the full clamp corners ⇒ never `0`, never negative, never NaN | R-6.4, R-6.5, R-6.7 |
| B7 | Crit chance 0% | `no crit draw effect at 0%` | R-6.3 |
| B8 | Crit chance 100% | `every instance crits at 100%` (property across 1000 cases) | R-6.3 |
| B9 | Crit multiplier at its caps | `multiplier clamps to [1.0, CRIT_MULT_CAP]` | R-6.3 |
| B10 | Target dies mid-iteration | `a target dying during an AoE/status sweep frees no slot that tick` | `02` §4.3 deferred destruction, R-2.11 |
| B11 | Projectile hits the same enemy twice | `second entry into the same capsule deals no second instance` | R-18.1 |
| B12 | Two simultaneous AoE ticks on one entity | `both instances resolve (distinct instances, intentional)` | R-18.13 |
| B13 | Level-up on the same tick as a death | `death wins; the level-up is discarded` | R-9.13, R-18.7 |
| B14 | Multi-level XP overflow | `one orb crossing two thresholds levels twice, no XP lost` | R-9.7 |
| B15 | Max level | `orb at PLAYER_LEVEL_CAP awards Essence, no level-up` | R-9.6 |
| B16 | An upgrade offered while active slots are full | `no NewAbility offered; AbilityUpgrade still eligible` | R-5.1, R-10.9 |
| B17 | Fewer valid offers than requested | `shortfall ladder fills to CHOICE_COUNT` | R-9.11 |
| B18 | Reroll with an empty eligible pool | `reroll refunded, fallback ladder runs` | R-18.20 |
| B19 | Boss reaching 0 HP during a transition | `lethal instance queued to after PHASE_TRANSITION` | R-18.11 |
| B20 | Boss killed by a capped instance | `damageCapPerHit does not prevent a legitimate lethal tick with status` | R-12.10 |
| B21 | Save from a future schema version | `future version rejected with a typed error` | `11` versioning |
| B22 | Save migration from the oldest shipped version | `old record loads to a valid current record` | `11` versioning, R-15.1 |
| B23 | Frozen/immune state blocks application | `status on invulnerable/DYING entity is a no-op` | R-8.2, R-7.5 |
| B24 | Freeze immunity × repeated Freeze | `second Freeze becomes Slow, no Freeze applied` | R-8.6 |
| B25 | Status container at STATUS_MAX_INSTANCES | `13th application evicts per the stacking table` | R-8.1, R-8.4 |
| B26 | Spawn placement failure | `spawn skipped; accumulator retains (clamped) points` | R-18.3 |
| B27 | Arena saturation | `no spawn at MAX_ENEMIES_ALIVE; accumulator holds clamped` | R-18.4 |
| B28 | Projectile cap saturation | `new spawns dropped + counted; no live recycle` | R-18.4 |
| B29 | Pool exhaustion | `request dropped + counted; zero allocation` | R-18.17 |
| B30 | Repeat placement never inside geometry or near the player | property test: 1000 forced placements ⇒ all satisfy the constraints | R-11.15, R-18.3 |
| B31 | Zero-length move vector | `no NaN produced` | R-18.18 |
| B32 | Difficulty under a very long Survival run | `D plateaus at DIFFICULTY_MAX` | R-18.19 |
| B33 | Elite promotion when the elite type is absent | `promotion skipped, normal spawn proceeds` | R-18.14 |
| B34 | Heal on the same tick as a killing blow | `heal applies first; death only if health still ≤ 0` | R-18.5 |
| B35 | A pending heal is discarded on the death lockout tick | `heal after lockout is dropped` | R-7.10, R-18.5 |
| B36 | Recursive-damage chain | `on-hit damage is queued to the next tick, no cascade within a tick` | R-18.6 |
| B37 | Determinism preserved under a pause in the tape | `a taped replay with and without pauses yields the same hash for the same simulated ticks` | R-18.9 |
| B38 | XP table exactness | `table values are exact integers across the full level range` | R-16.6, R-9.5 |
| B39 | Damage value never NaN/Inf on degenerate stats | property test over extreme stat tuples | R-6.10, R-6.8 |
| B40 | An entity handle reused after recycle is not the same identity | `a stale handle from a freed slot reads as dead` | R-16.7, charter §2.2 |

---

## Determinism and replay tests

### Recording

A run's input tape is recorded by the harness's `record(fn)`: every rendered-frame `InputFrame` (R-14.6) is captured, keyed by its monotonic `seq`. The tape stores exactly what `02` §7.3 fixes: `runSeed` (u32), the content version string (R-16.8), the ordered `InputFrame` sequence, and the run config the tape was made under (mode, difficulty, creature, `reduceMotion`). Gameplay RNG stream states are **not** stored as source of truth — they are reconstructed by seeding from `runSeed` and replaying.

### Replay and hashing

`play(tape)` feeds each frame through `step(1, frame)`. `hash()` returns the `stateHash` per `R-16.5` and `02` §7.4, computed over, **in this order**:

1. the tick counter;
2. every component store in ascending entity-index order, hashing **only fields declared `=hashed`**;
3. the run-state enum (session phase);
4. the player level and XP;
5. the four gameplay RNG stream states (`STREAM_SIM`, `STREAM_COMBAT`, `STREAM_LOOT`, `STREAM_CHOICE`).

Deliberately excluded: `STREAM_COSMETIC` (index 4), `RenderReference`, interpolation buffers, and derived stat caches that are deterministically recomputed (R-16.1, `02` §7.4). The content registry version is folded into the hash seed (R-16.8).

### Determinism test list

| Subject | Rule | Assertion |
|---|---|---|
| `a taped replay reproduces its recorded hash exactly` | R-16.5, R-16.6 | `hash()` after replaying a fixture tape equals the tape's `expectedHash`, exact equality on the pinned CI engine. |
| `the same tape replayed twice is bit-identical` | R-14.8 | Two in-process replays of one tape produce equal hashes (run-to-run, same process). |
| `two separate seeded sims from the same seed agree` | R-1.2, R-16.1 | Independent worlds built with the same `runSeed` and tape are hash-equal. |
| `streams are independent: system A's draws do not move system B` | R-16.2 | Advancing `STREAM_COMBAT` externally does not change a loot or spawn outcome. |
| `STREAM_COSMETIC never affects the hash` | R-16.1 | Advancing it between runs leaves `hash()` unchanged. |
| `iteration order is ascending-index, reproducible` | R-2.11, R-16.4 | The same tick's spatial-hash candidate list is ascending-id across replays. |
| `no pause advances gameplay streams or leaves a partial tick` | R-18.9 | A paused interval changes nothing; the post-resume hash matches an unpaused run of the same simulated tick count. |
| `content version is folded into the hash` | R-16.8 | A tape recorded under content version V fails against a registry version V′ (deliberate). |
| `tier setting does not change the sim hash` | `13` §9.5 | High and Low tiers on the same tape produce equal sim hashes. |
| `a difficulty setting is part of the tape, not ambient` | R-11.5 | Replaying under a different difficulty than recorded yields a different hash (settings are inputs). |

### Float policy and divergence tolerance

Per R-16.6, sim uses only IEEE-754 basic ops (`+ - * / sqrt`) and the specified transcendentals; the XP curve's `Math.pow` is replaced by a precomputed integer table at content load, so the curve is exact. Therefore:

- **On the pinned CI engine: zero tolerance.** Two replays of one tape must produce identical hashes. The regression test asserts exact equality; there is no epsilon, because no epsilon is needed on a single engine.
- **Cross-engine: no bit-equality assertion.** Cross-engine equality is required only to the extent basic ops are exact; the suite does not assert cross-engine bit-equality and never will, because that would be a flaky test on hardware the project does not control.
- **When the tolerance is exceeded (a hash mismatch on the pinned engine):** this is a **hard failure**, not a flake. The rule for handling it is:
  1. Re-run the tape once to rule out a test-harness defect (a non-pinned stream, a leaked global).
  2. If it reproduces, treat it as a **behaviour change** — something in the sim now produces a different outcome for the same input. Use the tape's tick-by-tick hash checkpoints (recorded every N ticks) to bisect to the first diverging tick.
  3. At the first diverging tick, dump the hashed stores and diff; the changed field names the system.
  4. Decide: is the change *deliberate* (a rule change) or a *regression*? A deliberate rule change follows the golden-hash policy below. A regression is a bug and is fixed. **Never** "update the expected hash" to make a red test green without answering that question.

### Golden-hash policy

A golden hash (the `expectedHash` in a fixture tape) is a contract that a specific input produces a specific outcome. It is allowed to change **only** when gameplay behaviour was deliberately changed, and the change is recorded and reviewed:

1. **A rule change is the only legitimate cause.** A deliberate rulebook edit (`01-core-rules.md`), a content rebalance that changes a `content/` value the sim reads, or a bug fix that corrects a wrong outcome. A refactor that is *supposed* to be behaviour-preserving must **not** move a golden hash — if it does, the refactor was not behaviour-preserving and is reverted or the divergence is explained.
2. **The hash change is recorded in the same change as the rule change.** The commit (or the design change) states which rule moved and why. A golden-hash update with no rule citation is rejected in review.
3. **A content-version bump invalidates hashes deliberately** (R-16.8). When `CONTENT_VERSION` changes, tapes that read the changed content are re-recorded, and the re-record is part of that content change — not a silent side-effect of an unrelated PR.
4. **Re-recording is a reviewable diff.** The tape's new `expectedHash` plus the explicit statement of the behaviour change goes through the same independent review as any rule change (AGENTS.md §2: a reviewer different from the author, adjudicating the claim against the text).
5. **A silent behaviour change cannot slip through** because the only way to make a replay test pass is to change the recorded hash, and every hash change is a visible diff carrying a required justification. There is no "auto-accept" mode and no `--update-snapshots` convenience that bypasses review.

### The multi-run soak test

`tests/determinism/soak.test.ts` — scheduled nightly, not per-change (its runtime is unbounded by a single change's value):

- Replays a **long tape** (a full Classic run and a long Survival run) end to end, asserting hash equality at checkpoints.
- Re-runs each tape **5 times in-process** and asserts all five agree (catches order-dependence that a single run hides).
- Re-runs across **3 separate processes** (the CI job spawns them) to catch any cross-process state (a module-global singleton leaking between sims, a forbidden `Math.random`).
- Asserts the **pause-equivalence** property (`R-18.9`) on the long tape: inserting pauses does not change the hash for the same simulated tick count.
- Asserts the **tier-equivalence** property (`13` §9.5): the same tape under High and Low produces the same sim hash.

A failure in the soak is a release blocker; it is reported with the first-diverging-tick diff from the policy above.

---

## Integration scenarios

The end-to-end flows named in the init brief §22, each a named Vitest scenario in `tests/integration/` running the **real** `ContentRegistry`, driven headlessly by an input tape. Each is a `describe` with ordered `it` steps; the assertions are on the state hash, the event stream, and the `read` accessors — never on a screenshot.

### I1 — Enemy spawn to combat to death to reward

Steps: build a run in Survival on the main arena with a minimal build; step until the spawn director produces the first enemy (assert a valid ring/anchor placement, R-11.15); drive the tape so an ability targets it (R-5.6); assert a `DamageDealt` instance, then on the lethal instance a `EntityDied` → `RewardGranted` and an XP orb on `LAYER_PICKUP` (R-5.14, R-9.3); step `DEATH_DURATION_S` and assert `EntityDespawned` and a slot returned to the pool (R-7.6).

- Asserts: reward granted exactly once; the pooled slot is reclaimed with a bumped generation (R-16.7); the run ledger increased by the tier Essence (R-15.2).

### I2 — XP collection to level-up to upgrade application

Steps: spawn orbs of known total (R-9.1); step to collect them (magnet pull then pickup, R-9.4, R-9.2); cross a threshold and assert the session enters `LEVEL_UP` (R-9.8) after the grace ticks; read the `LevelUpOffered` candidates and assert they satisfy eligibility (R-10.6); select one via a selection command and assert `UpgradeApplied`, derived stats recomputed, and the session back in `RUN_ACTIVE` (R-10.7, R-10.11).

- Asserts: the candidate set came only from `STREAM_CHOICE`; the applied effect matches the offered upgrade; multi-level from a large orb loops correctly (R-9.7).

### I3 — Guardian defeat to portal to region transition

Steps: load region 2 (the Guardian gate, R-1.5); drive a scripted fight so the Guardian reaches 0 HP; assert the gate rewards and `BossDefeated` (R-12.13); assert a portal spawns at the region's anchor (R-13.4); drive the player into the radius for `PORTAL_CHARGE_TIME_S` (R-1.9); assert `RegionCleared` then the transition (R-13.5).

- Asserts: at `REGION_TRANSITION` the region-scoped state is reset and the run-scoped state (build, level, XP, Essence, cooldowns) is preserved (R-13.5); the forced level-up choice runs at the boundary (R-1.10); uncollected orbs are lost, banked XP is not (R-18.12).

### I4 — Run completion to reward calculation to persistent save

Steps: load region 3; cross the final-boss trigger radius (R-13.6); defeat the final boss so the outcome is `victory` (R-1.11); assert `RunEnded` with the correct outcome and `runTimeS`; assert the settle transaction (R-15.4, R-15.3) credits exactly (banked Essence + completion bonus), the unlock for a Classic victory fires (R-15.7), and statistics increment (R-15.1); assert exactly one persistent write (R-18.8).

- Asserts: settle is at-most-once; a failure run credits banked Essence but not the completion bonus (R-15.10); an abandoned run forfeits only the unbanked bonus (R-1.11, R-15.10).

### I5 — Run failure path

Steps: build a run with a scripted lethal sequence of enemy attacks; drive the player to 0 HP; assert the death lockout (`R-7.8`), that gameplay freezes after `DEATH_DURATION_S`, and the session enters `RUN_RESULTS` with outcome `failure`; assert the result payload carries the statistics (R-15.1) and the settle credits banked Essence (R-15.10); assert a queued level-up was discarded (R-18.7) and a pending heal on the lockout tick was dropped (R-7.10).

- Asserts: no sim mutation after `RUN_RESULTS` except Cleanup (R-14.10); no revive path exists (R-7.8).

### I6 — Survival run end and scoreboard

Steps: run Survival; assert periodic elite waves (R-1.12) and a periodic boss at its interval; end the run by player death; assert the score per R-1.13 and the Survival Essence award of R-15.6, awarded only at end.

- Asserts: `D(t)` ramp with no region term; boss cycling order; no region Essence for Survival bosses.

Cross-scenario rule: every integration scenario runs the same tape twice and asserts an equal final hash, so a scenario is itself a mini determinism test. A scenario that cannot be made deterministic on the pinned engine is a defect in the scenario, not an accepted flake.

---

## Browser tests

Playwright, Chromium pinned to a single version, one worker, `tests/browser/`. These are **smoke tests**, not a rendering suite. The game is a canvas, so the suite drives it the way a player does and inspects the DOM around it — never pixels.

**How the canvas game is driven and inspected without pixel comparison.** The project exposes a small test API on `window` (dev/test build only, guarded so it is absent in production): `window.__horden` with `{ uiState(): UiState, phase(): SessionPhase, dispatchSelection(idx), isRunning() }`. The suite:
- calls `page.goto('/')` and waits for `window.__horden.isRunning()` (boot);
- reads phase and HUD numbers from `window.__horden.uiState()` — the same throttled projection (`02` §9.2) the HUD reads, so an assertion on it is an assertion on the value the player sees;
- sends **real keyboard/mouse events** for movement, attack, pause, and upgrade selection (the input path is the real one, R-14.6);
- asserts **DOM landmarks** for overlays — the level-up card list, the pause menu, the results screen — by role/label, not by image.

**The console-error gate.** Every scenario attaches a `page.on('console')` and `page.on('pageerror')` collector and asserts the set of `error`-level messages is **empty** across the scenario. A single console error fails the scenario; this is what catches React/WASM/asset-loading failures that headless tests structurally cannot.

**The scenario list** (from init brief §22), each with what it actually asserts:

| Scenario | Drives | Asserts |
|---|---|---|
| `start a run` | Creature select → Play | DOM shows the HUD; `phase()` is `RUN_ACTIVE`; no console error; the canvas has a WebGL context. |
| `move and attack` | Hold `W` ~1 s; let an auto-attack fire | `uiState()` player position changed by roughly the expected distance over the ticks; at least one `DamageDealt` observed; the run timer advanced (`R-1.15`). |
| `select an upgrade` | Level up (forced via the test API or gameplay); click a card by role/name | The overlay closed; `phase()` back to `RUN_ACTIVE`; the chosen upgrade appears in `uiState().activeAbilities`/build; the candidate list had exactly `CHOICE_COUNT` entries (R-9.8). |
| `pause and resume` | Press the pause key | `phase()` is `PAUSED`; the HUD is frozen (same `runTimeS` across one tick loop); resume returns to `RUN_ACTIVE` with `runTimeS` continuing from where it stopped (R-14.9). |
| `complete a basic encounter` | Play region 1 through its waves (accelerated test tape) | Waves advance; a region-clear reward fires; no console error (R-1.6, R-1.10). |
| `reload and verify persistence` | Earn Essence / unlock a creature; `page.reload()`; reopen | After reload the saved Essence balance, unlocks, and permanent-upgrade levels match the pre-reload values; the settle is not double-credited (R-15.4, R-18.8). |

**The reload/persistence check's specifics.** The scenario:
1. completes a short run (or invokes the settle path) so a durable write occurs (`R-18.8`);
2. records `persistedState = await page.evaluate(() => window.__horden.saved())`;
3. calls `page.reload()` and waits for boot;
4. asserts `await page.evaluate(() => window.__horden.saved())` deep-equals `persistedState`, field for field on Essence, unlocks, permanent-upgrade levels, and statistics (R-15.1);
5. asserts no console error during reload.

This is the only browser scenario that touches persistence, and it is deliberately testing *round-trip durability and the absence of double-count*, not the save schema (which is unit-tested in §5).

---

## Performance tests

The stress scene and every threshold are owned by `13-performance.md` §10 and §12; this section only says **how they are automated**, and cites `13` rather than inventing any number.

**How the stress scene is automated.** `tests/perf/stress-scene.test.ts` builds the run defined by `13` §10 — Survival on `region_verdant_outer`'s arena, fixed `runSeed = 1`, the fixed loadout, the enemy mix held at `MAX_ENEMIES_ALIVE`, one elite, a periodic boss at its interval, the target projectile load, particles at the high-tier cap — and drives it headlessly through the replay harness with a **fixed recorded tape**. The tape is a project artefact under `tests/fixtures/replays/stress.bin` (`13` Deferred item 4 defers its exact key sequence to this document: `[DEFAULT — OPEN-QUESTIONS]` a synthetic auto-aim tape generated once at load and checked in, so the scene is deterministic and CI-able). The sim runs detached from any real frame clock — `step(1)` is called in a tight loop, so sim time is measured in ticks, not wall time, and the measurement is machine-stable.

**What is measured.** The write-only `PerfCounters` (`13` §11.4) are read after each tick: `sim.tickMs` (mean + p95), the per-subsystem subtotals of `02` §12.1, `grid.queryMs` (`13` §4.5), `sim.hotPathAllocs`, `pool.grow`, per-pool `liveCount/capacity`, and the overflow counters. The render-side gates (draw calls, triangles, frame-time percentiles) are measured by `tests/perf/render-budget.spec.ts` under Playwright with `?perf=1` (`13` §11.3), reading `renderer.info` and the overlay's ring buffer.

**Pass/fail thresholds — cited, not restated.** The gates are exactly `13` §12: A1–A12 on the 120 s window at the High tier, and the leak criteria L1–L3. This document adds no threshold. `tests/perf/stress-scene.test.ts` asserts the headless-measurable subset (A5, A6, A9, A10, and the sim-side counters of A11); `tests/perf/render-budget.spec.ts` asserts A1–A4, A7, A8 in the browser. A failed A-gate blocks the phase it gates in `15-roadmap.md`; a failed L-gate blocks release.

**Run duration.** The full gate run is a 10 s warmup plus the **120 s measured window** (`13` §10), at High and re-measured at Low. A short **10 s smoke variant** runs on every change so a gross regression (a hot-path allocation, a quadratically growing loop) is caught without the full window's cost; the full 120 s gate runs nightly and at each phase exit.

**The leak check.** `tests/perf/leak.test.ts` runs the **30-minute** uninterrupted stress scene and asserts L1 (heap growth ≤ `PERF_GC_HEAP_GROWTH_MAX_MB` relative to the t = 10 s baseline; Chromium only, per `13` Deferred item 6), L2 (live pool counts return to baseline over 10 wave cycles), and L3 (heap after 3 region transitions does not exceed heap after 1). It also cross-checks the **pool round-trip test** (`13` §5.2): every pool object is acquired, dirtied arbitrarily, released, re-acquired, and asserted field-for-field equal to a pristine instance — the test that catches a missing `reset()` line.

**The allocation guard.** `tests/perf/allocation-guard.test.ts` runs the stress scene for N ticks with the sim's allocation surface instrumented and asserts `sim.hotPathAllocs === 0` (`13` §6.3). Deterministic, so it is a CI gate, not a flaky probe.

---

## Architecture and structure tests

These keep the separability rules of `10-modules.md` and the charter §2.3 **true**, not merely documented. They are Vitest tests in `tests/architecture/` plus the two static tools the charter §2.3 mandates; all three must pass.

| Check | Mechanism | What it protects |
|---|---|---|
| **Layer rule (downward-only imports)** | `dependency-cruiser` rule set from `10-modules.md` §6 + a Vitest test that parses the import graph and asserts no module imports from a layer at or above it | The whole separability spine: `core`→`content`→`sim`→`services`→`render`→`ui`→`app`. A violation means a change can now break a layer below it. |
| **`sim` imports no `three`, `react`, or `render`** | A Vitest test grepping `src/sim/**` imports + an eslint `no-restricted-imports` rule | Headless testability and determinism containment (charter §2.3, R-14.12). This is the rule that makes everything else in this document possible. |
| **`render` never writes sim state** | A Vitest test asserting `render` imports only the read-only snapshot/reader types and `EventSource` from `sim` (`10` §6 rule IR-4), and no `sim` mutator is exported to it | The guarantee that a renderer swap cannot change gameplay (R-4.7, R-2.12). |
| **`ui` never imports `sim` directly** | A Vitest test asserting no `ui/**` file imports `src/sim/` | Keeps 60 Hz ticks decoupled from React renders (charter §2.3, `10` §2.1). |
| **No deep imports past a barrel** | `eslint-plugin-boundaries` + a Vitest test that every cross-module import resolves to a module's public `index.ts` (`10` §5) | The "public entrypoint" promise, so internals can be refactored freely. |
| **No import of another module's `internal/`** | `dependency-cruiser` `forbidden` rule | Same as above, the other direction. |
| **No `switch` on a content `kind` outside its registry** | A Vitest AST test (dev dependency `ts-morph`) that flags a `switch` whose discriminant is typed as a registry `kind` union, in any file outside the owning `registry.ts` | The extensibility contract (charter §2.4, `10` §8/§10): adding content is a table line, not a new branch. Mechanically possible because the kind unions are declared in `content/keys` and the registries are enumerable. |
| **One `EventKind` declaration** | A Vitest test asserting exactly one definition of the `EventKind` union, in `core/events` (`02` §8.5) | The rule against a free-form global bus. |
| **Forbidden sim sources** | A custom eslint rule (`no-restricted-globals` + a project rule) banning `Math.random`, `Date.now`, `performance.now` under `src/sim/**` (`02` §7.5) | Determinism (R-16.3) — lint-enforced, per charter §2.3. |
| **Content validation runs in CI** | A Vitest test that loads the **real** `ContentRegistry` from `content/` and runs every schema validator from `11-content-schemas.md` on every record; plus a test that the registry version string is present | "Data is validated at load, then trusted" (AGENTS.md §4). Bad content cannot reach the sim (R-10.14, R-18.16). |
| **No production test-branch seam abuse** | A review check plus a Vitest test that the only test-facing surface in production code is the injected `SimDeps` seams (`02` §2.3) and the dev-guarded `window.__horden` | No test-only behaviour leaks into the shipped sim (see §14). |
| **No per-frame React entity state** | A Vitest test asserting no `ui`/`app` store holds a per-entity or per-position field, and that the sim bridge pushes on edges/heartbeat only (`02` §9.2) | Init brief §15.1, AGENTS.md §4 ("no per-frame React state"). |

---

## What is deliberately not tested

An honest list. Each row states what is not covered, why, and the compensating control that keeps the gap from being a risk.

| Not tested | Why | Compensating control |
|---|---|---|
| **Pixel output** (rendered images, shaders, materials, animation curves, telegraph legibility as seen) | No gameplay rule lives in `render` (charter §2.3, R-4.7); screenshot comparison is flaky across GPU/driver/AA and would make CI untrustworthy. | The architecture tests prove render cannot change outcomes; a human playtest gate (init brief §1.3 pillar 1, `15-roadmap.md` Phase 6) covers *feel* and legibility. |
| **Exact float values across engines** | Cross-engine bit-equality is required only to the extent basic ops are exact (R-16.6); asserting it would flake on uncontrolled hardware. | Exact-hash equality **on the pinned CI engine** (zero tolerance) is the regression net; cross-engine divergence is documented as possible, not a bug. |
| **Audio output** (that a cue plays, is in tune, is the right clip) | The audio bus is render/service concern; asserting decoded audio is brittle and adds no rulebook coverage. | The event that *triggers* a cue is asserted (`02` §8.2 catalogue); audio is verified by the human playtest gate. |
| **Subjective feel** (movement, camera, difficulty curve *feel*) | Not a mechanical property; no test can assert taste (init brief §1.3). | Human playtest acceptance in `15-roadmap.md`; the mechanical invariants (speed caps, jump apex, telegraph windows) *are* unit-tested. |
| **Third-party internals** (Rapier solver, three.js renderer, `idb`) | Trusted libraries; the project verifies only its contracts *around* them. | Boundary tests assert our side of the seam: the Rapier step is scoped (`13` §8), the snapshot shape is asserted (`02` §9.1). |
| **Exhaustive balance & long-play fairness** | Testing the game is *fun and fair at every level* is playtesting, not assertion (init brief §20 is the ceiling; balance is a content pass). | Formula tests (monotonic XP, cost curves, clamps, `META_STAT_MULT_CAP`) assert the *shape*; balance numbers live in `content/` and change without touching systems. |
| **Browser coverage beyond the pinned engine** | The MVP targets one browser class (`13` §1.2); cross-browser matrices are out of MVP scope. | The pinned Chromium gate; a multi-browser pass is a Phase-6 polish task, explicitly not MVP. |
| **Network / server / accounts / co-op** | Out of MVP (init brief §8.3, §20). | N/A — no such feature is designed or built. |

---

## CI pipeline and gates

The stages run in this order. Stages 1–4 are parallelisable; stages 5–7 depend on earlier ones. The pipeline is the automated half of the definition of done (AGENTS.md §8; init brief §21 per-phase acceptance, §23 rule 13). No new infrastructure beyond what the MVP already needs is required.

| # | Stage | Command | Blocking? | Parallelism | Produced on failure |
|---:|---|---|---|---|---|
| 1 | Type check + lint + boundary tools | `pnpm typecheck && pnpm lint` (eslint incl. boundaries + custom sim rule) + `pnpm depcruise` | Yes | Runs alongside 2, 3, 4 | The offending file/line; the rule name. |
| 2 | Unit + property tests | `pnpm test:unit` | Yes | Parallel (Vitest threads) | The failing test name, the expected vs actual, the seed. |
| 3 | Determinism + replay tests | `pnpm test:determinism` | Yes | One worker (order-sensitive) | The first diverging tick; the store diff; the tape id. |
| 4 | Integration scenarios | `pnpm test:integration` | Yes | Parallel per scenario | The scenario step that failed; the event trace up to it. |
| 5 | Architecture tests | `pnpm test:arch` | Yes | One worker | The import edge that violates a rule; the `switch` location. |
| 6 | Build + browser smoke | `pnpm build && pnpm test:browser` | Yes | Build once; browser single worker | A Playwright trace + screenshot artefact + the console-error log. |
| 7 | Perf smoke (10 s) | `pnpm test:perf:smoke` | Yes | One worker | The metric that regressed (hot-path allocs, sim p95, drop counters). |
| 8 | Perf gate (120 s) + soak + leak | `pnpm test:perf:gate && pnpm test:determinism:soak && pnpm test:perf:leak` | Yes **at phase exits / release**; advisory nightly otherwise | Serial (resource-heavy) | The full metric table; A/L gate that failed; heap trend. |

**Cadence.** Stages 1–7 run on **every change** (blocking). Stage 8 runs on the **nightly schedule** and is blocking at each phase exit and at release. The determinism multi-run soak is nightly (its cost is not justified per-change).

**Local reproduction.** Each CI stage is one scripted command so a developer reproduces CI exactly on their machine:

| CI stage | Local command |
|---|---|
| 1 | `pnpm typecheck && pnpm lint && pnpm depcruise` |
| 2 | `pnpm test:unit` |
| 3 | `pnpm test:determinism` |
| 4 | `pnpm test:integration` |
| 5 | `pnpm test:arch` |
| 6 | `pnpm build && pnpm test:browser` (Playwright installs its pinned Chromium via `pnpm exec playwright install chromium`) |
| 7 | `pnpm test:perf:smoke` |
| 8 | `pnpm test:perf:gate && pnpm test:determinism:soak && pnpm test:perf:leak` |

**The phase-completion rule (init brief §21, §23 rule 13; AGENTS.md §8).** *A phase is not complete until the app runs and the relevant tests pass.* Concretely, a phase exit requires: stages 1–7 green on the phase's branch, stage 8 green when the phase touches sim timing, entity caps, or rendering cost, and the app **actually run** with the user-facing flow of that phase exercised (the Playwright scenario for that flow at minimum). "It should work" is not an exit; a green gate on a flow nobody ran is not an exit.

**Artifacts a failure produces.** Every failing stage writes: the command, the exit code, the full output; for stage 3 the tape id + first-diverging-tick diff; for stage 6 a Playwright trace + screenshot + console log; for stage 8 the metric table and the failing gate. These are the evidence a fix round works from (AGENTS.md §2).

---

## Test-data discipline

1. **No production data in tests.** Tests never read a real player's save, a real browser profile, or a shipped asset's bytes as input. Save fixtures are synthetic records under `tests/fixtures/`, versioned alongside the migration they exercise. The browser reload test writes to an ephemeral Playwright profile, never the developer's.
2. **No test-only branches in production code — with one sanctioned exception.** The single exception is the **injected seams** the charter §2.6 mandates: `createSim(deps)` with injected `Rng`, `Clock`, `ContentRegistry`, and `EventSink` (`02` §2.3). These exist to make the sim testable *by construction* and are the production path, not a test branch. The dev-guarded `window.__horden` test API is compiled out of production builds (guarded by the build's dev flag) and is not a gameplay branch. Any other `if (isTest)` inside `sim` is a defect.
3. **Fixtures are versioned with the tests that use them.** A tape, a stub `FixtureSpec`, or a save-migration fixture changes **in the same change** as the test that reads it; a fixture orphaned by a test change is deleted, not left behind. A golden-hash tape is re-recorded only under the golden-hash policy (§7).
4. **A test that asserts nothing is a defect.** Per AGENTS.md §4, a test with no assertion (or an assertion that always passes, e.g. `expect(true)` or a snapshot nobody reads) is treated as a bug and removed or fixed. A `.skip` on a rule-covering test is a finding, not a neutral state — it must carry a link to the reason it is skipped and a plan to unskip.
5. **Determinism in the node suite.** No `sleep`, no real timers, no wall-clock reads in `tests/unit|integration|determinism|arch|perf` (only the Playwright layer waits on the browser).

---

## Traceability

The rulebook has 18 sections (R-1…R-18) plus the tunable appendix (§17) and the invariants section (§18). This table states, per rulebook section, which test kind covers it and whether coverage is unit, integration-only, or explicitly uncovered. **An uncovered rule is visible here on purpose.** A gap is a decision, not an accident.

| Rulebook section | Primary coverage | Kind | Notes / what is uncovered |
|---|---|---|---|
| §1 Run structure and modes (R-1.*) | §5 session table, I1–I6, B13–B14 | Unit + integration | All modes' skeletons covered. `RUN_MODE_CHALLENGE`/co-op are out of MVP and carry no test (nothing to test). |
| §2 World model and units (R-2.*) | §5 world table, §11 arch tests | Unit + architecture | Bounds, hazards, layers, spatial hash, iteration order: unit. Render interpolation (R-2.12) is render-only — **uncovered by assertion** (compensating: arch test that render never writes sim). |
| §3 Player kinematics (R-3.*) | §5 kinematics table | Unit | Fully unit-covered except the Rapier bridge internals (third-party; boundary asserted). |
| §4 Camera rules (R-4.*) | §11 arch tests, §9 browser | Architecture + browser smoke | Camera is render-layer; **not** assertion-tested (no gameplay rule). Lock-on/shake/framing protected only by "render cannot affect sim" + a browser smoke that the camera does not error. |
| §5 Offense model (R-5.*) | §5 targeting/projectile/ability-timing tables | Unit | Fully covered; `random_valid` reproducibility is both a unit test and a determinism test. |
| §6 Damage pipeline (R-6.*) | §5 damage tables, §6 B1–B9, B39 | Unit + property | Every stage and every clamp covered, including the `MIN_DAMAGE` floor and NaN-freedom. |
| §7 Health, death, revival (R-7.*) | §5 damage/health, §6 B34–B35, I1/I5 | Unit + integration | Regen, shields, i-frames, death timing, cull, heal-race covered. |
| §8 Status effects (R-8.*) | §5 status table, §6 B23–B25 | Unit | Every stacking model, the incoming-multiplier shelf, Freeze immunity, Cleanse covered. |
| §9 Experience and leveling (R-9.*) | §5 XP table, §6 B13–B15, I2 | Unit + integration | Thresholds, overflow, cap, level-up FSM, help shortfall covered. |
| §10 Upgrade system (R-10.*) | §5 offer/application tables, §6 B16–B18 | Unit | Eligibility, weights, draw determinism, evolution, slot behavior covered. |
| §11 Enemies, AI, spawning (R-11.*) | §5 spawn/enemy tables, §6 B26–B33 | Unit | Budget arithmetic, caps, placement, archetype table, elite promotion covered. Full pathfinding (R-11.4) is **deliberately absent** (not used). |
| §12 Boss encounters (R-12.*) | §5 boss table, §6 B19–B20, I3 | Unit + integration | FSM, phases, telegraphs, enrage, CC immunity, scaling, summons, rewards covered. |
| §13 Regions/portals (R-13.*) | §5 world table, I3, B `transition` | Unit + integration | Gating, portal, region transition, final-boss trigger covered. |
| §14 Time/pause/control (R-14.*) | §5 session table, §7 determinism, B37 | Unit + determinism | The full pause matrix covered per phase; accumulator clamp covered. |
| §15 Economy and meta (R-15.*) | §5 economy table, I4/I6 | Unit + integration | Essence awards, run rewards, permanent upgrades, caps, unlocks, stats covered. |
| §16 Determinism contract (R-16.*) | §7 in full, §11 arch tests | Determinism | Hash contents, stream independence, forbidden sources, content version covered. |
| §17 Tunable constants appendix | Implicitly, via §5 | Unit | Every cited constant appears in an assertion; the appendix itself is a lookup table, not behaviour. |
| §18 Invariants and edge cases (R-18.*) | §6 B-table, §5, §7 | Unit + property + determinism | B10–B40 map to R-18.1–R-18.20; each named case is a row in §6. |

**Rulebook sections with direct unit coverage: 14 of 18** (§1 work, §2, §3, §5, §6, §7, §8, §9, §10, §11, §12, §13, §14, §15). §16 (determinism contract) is covered by the dedicated determinism suite (§7); §17 (tunable constants) is a lookup table verified indirectly through the §5 assertions; §18 (invariants/edge cases) is covered by the §6 edge-case table. The rulebook's own 18 sections are all accounted for above; §19 does not exist.

**Explicitly uncovered (visible, not hidden):**

- **§4 Camera rules (R-4.*)** — no unit coverage by design: camera is presentation and cannot change outcomes (arch-enforced). Only a browser smoke that the camera does not error. *Compensating control: the human playtest gate.*
- **R-2.12 render interpolation** — likewise presentation-only; arch-enforced, not asserted.
- **R-11.4 "pathfinding where necessary"** — the MVP uses steering only; there is no pathfinder to test. If one is ever added, it becomes a new row.
- **R-18.16 fetch/asset failure** — asserted only as "does not alter sim state" (a services-layer concern); the failure UI is a browser concern, not MVP-gated.

---

## Deferred (needs a decision)

One line each; the minimal default used inline is marked `[DEFAULT — OPEN-QUESTIONS]`.

1. **`12-save.md` does not exist.** The save schema, migration table, and version constants are not designed yet; this document tests save *behaviour* (R-15.1, R-15.4, R-18.8) and a future-version rejection, but the migration fixtures cannot be authored until the schema exists. `[DEFAULT — OPEN-QUESTIONS]` assert behaviour + round-trip + rejection now; add per-migration fixtures when `12` lands. **Needs `12-save.md`.**
2. **Replay tape file format.** `02` Deferred item 5 leaves the encoding open; §7 assumes struct-packed binary under `tests/fixtures/replays/`. `[DEFAULT — OPEN-QUESTIONS]` struct-packed binary. **Needs a decision** if a JSON form is preferred for reviewability of hash changes.
3. **Hash checkpoint cadence.** §7's divergence bisection assumes per-N-tick checkpoints in a tape; `N` is not fixed. `[DEFAULT — OPEN-QUESTIONS]` every 60 ticks. **Needs a decision** if the tape size becomes a problem.
4. **The stress-scene input tape.** `13` Deferred item 4 defers the exact key sequence here; §10 assumes a checked-in synthetic auto-aim tape. `[DEFAULT — OPEN-QUESTIONS]` generated once at load, checked into `tests/fixtures/replays/stress.bin`. **Needs a decision** when the scene is first recorded.
5. **The `window.__horden` test API surface.** §9 assumes a dev-guarded global exposing `uiState/phase/dispatchSelection/isRunning/saved`. `[DEFAULT — OPEN-QUESTIONS]` that surface, compiled out of production. **Needs a decision** on whether it is gated by a build flag or a query param.
6. **Heap metric availability.** `13` Deferred item 6 confines L1 to Chromium; §10 inherits that. `[DEFAULT — OPEN-QUESTIONS]` Chromium-only heap sampling; other engines run the A-gates without it. **Needs a decision** on a cross-engine leak proxy (pooled live-count stability is the candidate).
7. **Property-test generator library.** §taxonomy uses a hand-rolled bounded generator rather than a fuzz library, to respect the MVP ceiling. `[DEFAULT — OPEN-QUESTIONS]` hand-rolled. **Needs a decision** if a mature property-testing library is acceptable as a dev dependency.
8. **Multi-browser matrix.** §12 lists cross-browser coverage as out of MVP. `[DEFAULT — OPEN-QUESTIONS]` pinned-Chromium-only. **Needs a decision** at Phase 6 (init brief §21 Phase 6 "test multiple browsers").