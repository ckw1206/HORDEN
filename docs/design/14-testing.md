# 14 — Testing

**Status:** authoritative for testing; complete for MVP.
**Owner layer(s):** cross-cutting. Owns the **test suite** (its structure, harness, fixtures, and gates) across every layer L0–L6, and the definition of "done" a phase must satisfy. It does not own any gameplay rule; it *verifies* the rules owned elsewhere.
**Depends on:** `DESIGN-CHARTER.md` (binding: §2.1 determinism, §2.2 entity handles, §2.3 layer model, §2.6 the testability seams — `stepSimulation`, `createSim(deps)`, the headless replay test, §3 house style); `01-core-rules.md` (the rulebook — every assertion below cites an `R-*` ID and restates no number); `docs/horden_spec_and_development_plan_init.md` v1.1 (§20 MVP ceiling, §22 testing strategy, §23 development rules); `02-simulation.md` (the headless harness, replay state hash, system scheduler, pause matrix — the determinism tests build directly on these); `03-combat.md`, `04-abilities-upgrades.md`, `05-progression-meta.md`, `06-enemies-bosses.md`, `07-world-stages.md`, `10-modules.md`, `11-content-schemas.md`, `13-performance.md`.
**Referenced by:** `15-roadmap.md` (the per-phase exit gates point here for "the relevant tests pass"), `README.md`, and every implementation phase — a phase's acceptance criteria are the row set in §14 of this document, and its **browser half** is the milestone row set in §15.
**Rule IDs owned:** **none.** The rulebook owns every `R-*` number. This document introduces **harness constants** only (`TEST_*` fixture/tape names and the `FIX_*` fixture identifiers), which are not gameplay rules and are not hashed. Where a behaviour is asserted, the assertion cites the `R-*` that governs it.

> **Scope note.** `12-save.md` **now exists** and is the owner of the save format, the migration chain and the load failure policy; the earlier version of this note was written while it was still being authored and is corrected here. This document asserts save **behaviour** and **conforms** to `12` — it never restates `12`'s schema, version constants or failure classes, and it cites `12`'s section rather than ruling on them. The rulebook still governs the underlying numbers (`R-18.8` single-write-per-event, `R-15.4` settle-once, `R-15.1` tracked statistics). Two of this document's own test rows diverged from `12` while its author believed nobody was reading; both were corrected in place in the T2 round (§4 save table, §5 B21/B22) and are disclosed in **Deferred** item 1.

---

## 1. Purpose and testing philosophy

The simulation is **headless and deterministic**. Per charter §2.6 and `R-14.12`, `createSim(deps)` builds a world from injected `Rng`, `Clock`, and `ContentRegistry` seams, and `stepSimulation(world, dtTicks, inputFrame)` is the only entry point that advances state — no DOM, no WebGL, no timers, no `Math.random`, no `Date.now` (`R-16.3`). That single architectural fact is the reason this project is testable at all, and it sets the shape of the whole strategy:

**Gameplay rules are unit-testable without a browser, and that is the primary test surface.** Every rule in `01-core-rules.md` that can *break* — the damage pipeline's clamps, target tie-breaks, status stacking, cooldown boundaries, XP thresholds, upgrade eligibility, spawn budget arithmetic, boss phase transitions, the pause matrix — is a pure function of `(rngStreamStates, worldState, InputFrame)`. It is asserted in Vitest, in milliseconds, with a pinned seed and a manually advanced clock. The overwhelming majority of the rulebook's 217 rules are covered *here*, at the unit level, not through the browser.

The deterministic input tape makes the *whole* simulation testable as a black box: record an `InputFrame` sequence, replay it, and assert a state hash (`R-16.5`, charter §2.6). This is the regression net that catches behaviour changes nobody intended — a perfect unit test suite still misses interaction bugs, and the replay hash is what closes that gap.

**Visual presentation is verified by a small number of browser smoke tests, not by a rendering assertion suite.** The boundary is drawn where it is on purpose, and the reasons are concrete:

- The **rendering layer (L4) never writes simulation state** (charter §2.3, `R-4.7`). A camera-rig bug, a wrong instanced buffer, a broken VFX pool cannot change a single gameplay outcome. Asserting pixel output would buy no correctness the sim tests do not already have, at a cost of flakiness (GPU/driver variance, timing, anti-aliasing) that would make CI untrustworthy.
- The **UI layer (L5) owns no gameplay truth** (charter §2.3). Screens read a throttled projection (`02` §9.2); a HUD rendering the wrong number is a projection bug, catchable by asserting the projection, not by screenshotting the HUD.
- What the browser layer *uniquely* verifies is the **assembly and the seams**: that the app boots, that input reaches the sim, that a level-up can be *selected*, that pause/resume works, that a save survives a reload. Those are integration facts the headless tests cannot observe, and they are exactly what the Playwright list in §8 covers.
- **Pixel-perfect comparison is a maintenance tax with no rulebook behind it.** Per §11 it is explicitly out of scope; the compensating control is that no gameplay rule lives in the render layer, enforced structurally by the architecture tests in §11.

The result is a test pyramid with a very wide deterministic base, a thin integration band, and a handful of browser smoke tests — sized to the MVP ceiling (init brief §20) and to nothing beyond it.

---

## 2. Test taxonomy and where each kind lives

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
- **Visual correctness** — geometry, materials, animation, telegraph legibility as *seen*. Only structural facts are asserted (canvas present, no console errors). See §11.
- **Audio correctness** — that a cue plays, that it is the right cue. The audio bus is exercised (an event reaches it) but its *output* is not asserted. See §11.
- **Exact cross-engine float equality** — required only to the extent basic IEEE-754 ops are exact (`R-16.6`). The regression net asserts exact equality *on the pinned CI engine*; a different engine may differ in the last bit. See §6.
- **Third-party internals** — Rapier's solver, three.js's renderer. Trusted, not asserted; the project verifies only its own contracts *around* them.
- **Exhaustive balance** — that the game is *fun and fair* at every level. Tests verify the formulas hold and the curve is monotone; they do not play 100 hours.

---

## 3. Test infrastructure and fixtures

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
│                                 # NB: migration fixtures are NOT here. Per 12 §13.3 they are
│                                 # real historical records committed beside the migration, at
│                                 # services/save/__fixtures__/profile_v<major>_<minor>.json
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
| **Input-tape recorder + player** | `tests/harness/tape.ts` | `record(fn)` captures `InputFrame`s by `seq`; `play(tape)` feeds them tick-by-tick through `step(1, frame)`. `loadTape(‘.bin’)/saveTape()` for the determinism fixtures (format per `02` Deferred item 5, **resolved M1 Task 8**: struct-packed binary). | `R-14.6`, `R-14.8` |
| **Tick-count assertion helper** | `tests/harness/tick-assert.ts` | `expectTicksUntil(sim, predicate, n)` and `expectPhaseForTicks(sim, phase, n)` in `secondsToTicks()` units, so a boundary assertion is written in ticks and never in wall time; `expectFired(events, kind)` counts a tick's buffer. | `R-1.1`, `R-14.3` |

### The two binding rules for all fixtures

1. **A test never depends on wall-clock time.** No `Date.now`, no `performance.now`, no real timers, no `setTimeout`-based waiting in the node suite. Time is `step(n)`; the only place a real clock appears is the Playwright layer, where the browser *is* the system under test and waiting is a UI concern.
2. **A test never depends on unseeded randomness.** Every random draw a test observes comes from a pinned stream state or a fixed `runSeed`. The determinism suite additionally asserts this by re-running at two fixed seeds and requiring identical hashes per seed (`R-16.5`).

A test that reaches outside these fixtures — a `Math.random()` in a helper, a `sleep`, a real `ContentRegistry` in a unit test — is a defect, caught in review and by the architecture test's forbidden-source check (§10).

---

## 4. Unit test list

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
| `overkill = max(0, healthDamage - healthBefore), healthDamage = finalDamage - absorbed` | R-6.9, R-7.3 | **Discriminating pair — the shielded case is the one that fails under the superseded formula.** Both cases: `finalDamage=10`, `healthBefore=4`. (A) *unshielded,* `absorbed=0` ⇒ `healthDamage=10` ⇒ overkill `== 6` — **both formulas agree here, so this case alone proves nothing.** (B) *shielded,* `absorbed=4` ⇒ `healthDamage=6` ⇒ overkill `== 2` (amended `R-6.9`), where the superseded `max(0, finalDamage − healthBefore)` gives `== 6` — **this is the discriminating case.** Also assert the auxiliary clauses: never heals, never spawns a second instance, never rolls again; and that `absorbed` is read from step 6's shield absorption (`R-7.3`), so overkill is recorded against the health that was actually lost. | `damage-pipeline.ts`, `health.ts` |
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
| `the 5→6 window runs floor, then cap, then amplifier` | R-6.13, R-6.7, R-12.10, R-8.7 | **Discriminating pair — both cases must hold.** (A) *floor vs amplifier:* base `1.0`, `damageReduction = DR_CAP = 0.80`, `resistance = RESIST_CAP = 0.90` ⇒ `D5 = 0.02`; 3 Shock + 3 Vulnerability ⇒ `M = 2.2`. `R-6.13` order ⇒ `finalDamage == 2.2` (`max(1.0, 0.02) × 2.2`). Amplifier-first ⇒ `max(1.0, 0.02 × 2.2) == 1.0`. (B) *cap vs amplifier:* `D5f = 200.0`, `damageCapPerHit = 150.0`, `M = 2.2`. `R-6.13` order (cap then amplify) ⇒ `min(200.0, 150.0) × 2.2 == 330.0`. Amplifier-first ⇒ `min(200.0 × 2.2, 150.0) == 150.0`. Both pairs disagree, so a row passing under the rejected order fails. | `damage-pipeline.ts`, `boss-damage-rules.ts`, `status.ts` |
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
| `damageCapPerHit bounds D5c, not finalDamage; capped instances still apply status` | R-12.10, R-6.13 | With `damageCapPerHit = 150.0`, `D5f = 200.0` and `M = 2.2`: `D5c == 150.0` (capped) and `finalDamage == 330.0` — **`finalDamage` is deliberately *not* `≤ cap`**, because `5c` runs before `5b` (`R-6.13`) and the amplifier is applied to the capped value. Asserting `finalDamage ≤ damageCapPerHit` encodes the rejected `5b`-then-`5c` order and must fail. Status applies to the capped instance (`R-8.11`). | `boss-damage-rules.ts` |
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

Module under test: `services/save/save-service.ts` and the R-15/R-18.8 rules. Save format, migration chain and failure policy are owned by `12-save.md` (§6, §7.3, §13); this table conforms to it and restates none of it.

| Subject | Rule | Assertion | Module |
|---|---|---|---|
| `at most one write per discrete event` | R-18.8 | Run end / unlock / purchase / settings change each cause exactly one write; no per-tick write. | `services/save/save-service.ts` |
| `settle is at-most-once across a reload` | R-15.4 | A run settled, then reloaded before completion, does not double-credit. | `services/save/settle.ts` |
| `missing or invalid fields fall back to safe defaults` | R-15.1, `11` load contract | A save loaded with absent optional fields yields the documented defaults and does not throw. | `services/save/save-service.ts` |
| `a migration from an older schema version yields a valid current record` | `11` versioning, R-15.1 | Each shipped migration fixture loads to a schema-valid record whose counters equal the expected upgraded values. Fixtures are the **real historical shapes** required by `12` §13.3, committed beside the migration at `services/save/__fixtures__/profile_v<major>_<minor>.json` — never under `tests/fixtures/` (that directory holds replay `.bin` tapes). | `services/save/*` (fixtures per `12` §13.3, beside the migration) |
| `save data from a future schema version is refused, not misread` | `11` versioning | Per `12` §7.3 class F4 (the downgrade guard): a record whose `saveVersion` is newer than the build is **refused and a fresh profile started** — the original record is **not overwritten**, a **quarantined copy** is taken, and the player is shown the F4 message. Assert all four: the returned result is the refuse-and-start-fresh class, the on-disk record is byte-for-byte unchanged, a quarantine entry exists, and the player-facing message was emitted. | `services/save/save-service.ts` |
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

## 5. Boundary and edge-case tests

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
| B21 | Save from a future schema version | `future version refused: fresh profile, original not overwritten, quarantined, player told` | `12` §7.3 class F4 |
| B22 | Save migration from the oldest shipped version | `old record loads to a valid current record` | `11` versioning, R-15.1, `12` §13.3 |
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

## 6. Determinism and replay tests

### Recording

A run's input tape is recorded by the harness's `record(fn)`: every rendered-frame `InputFrame` (R-14.6) is captured, keyed by its monotonic `seq`. The tape stores exactly what `02` §7.3 fixes: `runSeed` (u32), the content version string (R-16.8), the ordered `InputFrame` sequence, and the run config the tape was made under (mode, difficulty, creature, `reduceMotion`). Gameplay RNG stream states are **not** stored as source of truth — they are reconstructed by seeding from `runSeed` and replaying.

### Replay and hashing

`play(tape)` feeds each frame through `step(1, frame)`. `hash()` returns the `stateHash` per `R-16.5` and `02` §7.4, computed over, **in this order**:

1. the tick counter;
2. every component store in ascending entity-index order, hashing **only fields declared `=hashed`**;
3. the run-state enum (session phase);
4. the player level and XP;
5. the four gameplay RNG stream states (`STREAM_SIM`, `STREAM_COMBAT`, `STREAM_LOOT`, `STREAM_CHOICE`).

Deliberately excluded: `STREAM_COSMETIC` (index 4), `RenderReference`, interpolation buffers, and derived stat caches that are deterministically recomputed (R-16.1, `02` §7.4). The content registry version is folded into the hash seed (R-16.8). **This list is the hash's domain, and the mutation test below is what proves the domain is real** — that each `=hashed` store actually reaches the hash, rather than the hash being a constant that satisfies every replay assertion.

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

**The hash-mutation test — the assertion that stops the list above passing vacuously.**

Every assertion in the table above is satisfied by a `hash()` that returns a **constant**: a replay "reproduces its recorded hash" (it reproduces the constant), two replays "are bit-identical" (both constants), `STREAM_COSMETIC` "never affects the hash" (nothing affects a constant), and content version is "folded in" in a way no test can see. Per AGENTS.md §4 — *"a test that asserts nothing … still passes when the implementation body is deleted"* — a determinism suite with no **negative** case is exactly that defect, and `15-roadmap.md` §M1 already requires the capability ("the hash-diff view localises a deliberately corrupted tick") without any test asserting it. This row supplies the missing half: the hash must be shown to **change** when the state changes, and the diff must name the field that moved.

| Subject | Rule | Assertion |
|---|---|---|
| `corrupting one hashed field changes the hash, and the diff names it` | R-16.5, R-16.4 | Take a replay to a fixed checkpoint tick and hash it (`h0`). Then, in a **second world built from the same tape and stepped to the same tick**, mutate exactly **one** `=hashed` field in exactly **one** store — leaving the tick counter, the phase, level/XP and all four stream states untouched — and hash again (`h1`). Assert (a) `h1 !== h0` (**the hash is sensitive to the store**), (b) re-running the *unmutated* world again still yields `h0` (**the difference is caused by the mutation, not by run-to-run noise**), and (c) the diff view reports the **mutated store and field name**, not merely "hash mismatch". The mutation is applied through the diff/dump surface's own store list, so a field absent from that list fails the test rather than being silently unhashable. |

**Mutation vector — the four gameplay stores the `=hashed` list omitted.** `02` §7.4 enumerates the fields that must be `=hashed` but omits four gameplay-affecting stores that the sim reads every tick and that the hash must therefore cover: `Portal.chargeTicks` (R-1.9 — the portal charge is gameplay state; a divergent charge is a differently-timed region transition), `HazardVolume.tickTimer` (R-2.6 — the hazard tick phase), `Invulnerability.untilTick` (R-7.5 — i-frames; a divergent value changes which hits land) and `KnockbackState.immunityUntilTick` (R-3.12 — knockback immunity). **The mutation test must cover at least one of these four** — `Portal.chargeTicks` and `HazardVolume.tickTimer` are the two the table below names — because a store the hash structurally ignores is a store whose divergence the entire determinism net cannot see, which is the same vacuity one level down. `02` §7.4 owns that list and this document does not edit it (AGENTS.md §1); the row is written so that it **fails** until the four stores are added there, which is the intended hand-off.

| Mutation target (store → field) | Rule | Why this field, and what a divergent value would otherwise hide |
|---|---|---|
| `Portal` → `chargeTicks` | R-1.9, R-16.5 | Portal charge advances inside `RUN_ACTIVE` and gates the region transition; if it is unhashed, two replays can reach a *different tick* of region transition with an equal hash. |
| `HazardVolume` → `tickTimer` | R-2.6, R-16.5 | The hazard tick phase decides which ticks deal hazard damage; unhashed, hazard damage timing diverges invisibly. |
| `Invulnerability` → `untilTick` | R-7.5, R-16.5 | I-frame expiry decides which hits resolve; unhashed, a replay can survive a hit the recorded run died to, at an equal hash. |
| `KnockbackState` → `immunityUntilTick` | R-3.12, R-16.5 | Knockback immunity decides whether an impulse applies; unhashed, player velocity diverges with no hash change. |

A mutation test that passes while any of these four stays outside `02` §7.4's list is a **finding against the list**, not a licence to drop the row: the test's job is to make an incomplete hash domain fail loudly, which is the one failure the rest of this section structurally cannot detect.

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

## 7. Integration scenarios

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

## 8. Browser tests

Playwright, Chromium pinned to a single version, one worker, `tests/browser/`. These are **smoke tests**, not a rendering suite. The game is a canvas, so the suite drives it the way a player does and inspects the DOM around it — never pixels.

**How the canvas game is driven and inspected without pixel comparison.** The project exposes a small test API on `window` (dev/test build only, guarded so it is absent in production): `window.__horden` with `{ uiState(): UiState, phase(): SessionPhase, dispatchSelection(idx), isRunning(), saved(): PersistedStateView }` — **five** members. `saved()` is declared here because §8's reload scenario calls it (steps 2 and 4 below) and §Deferred item 5 lists it in the surface; a browser test that asserts on a member the surface does not declare is a vacuous contract (AGENTS.md §4). `saved()` returns the same persisted view the save service reads back (`12-save.md` §6), so a reload assertion compares like with like. The suite:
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

This is the only browser scenario that touches persistence, and it is deliberately testing *round-trip durability and the absence of double-count*, not the save schema (which is unit-tested in §4).

---

## 9. Performance tests

The stress scene and every threshold are owned by `13-performance.md` §10 and §12; this section only says **how they are automated**, and cites `13` rather than inventing any number.

**How the stress scene is automated.** `tests/perf/stress-scene.test.ts` builds the run defined by `13` §10 — Survival on `region_verdant_outer`'s arena, fixed `runSeed = 1`, the fixed loadout, the enemy mix held at `MAX_ENEMIES_ALIVE`, one elite, a periodic boss at its interval, the target projectile load, particles at the high-tier cap — and drives it headlessly through the replay harness with a **fixed recorded tape**. The tape is a project artefact under `tests/fixtures/replays/stress.bin` (`13` Deferred item 4 defers its exact key sequence to this document: `[DEFAULT — OPEN-QUESTIONS]` a synthetic auto-aim tape generated once at load and checked in, so the scene is deterministic and CI-able). The sim runs detached from any real frame clock — `step(1)` is called in a tight loop, so sim time is measured in ticks, not wall time, and the measurement is machine-stable.

**What is measured.** The write-only `PerfCounters` (`13` §11.4) are read after each tick: `sim.tickMs` (mean + p95), the per-subsystem subtotals of `02` §12.1, `grid.queryMs` (`13` §4.5), `pool.grow`, per-pool `liveCount/capacity`, and the overflow counters. The render-side gates (draw calls, triangles, frame-time percentiles) are measured by `tests/perf/render-budget.spec.ts` under Playwright with `?perf=1` (`13` §11.3), reading `renderer.info` and the overlay's ring buffer.

**Pass/fail thresholds — cited, not restated.** The gates are exactly `13` §12: A1–A12 on the 120 s window at the High tier, and the leak criteria L1–L3. This document adds no threshold. `tests/perf/stress-scene.test.ts` asserts the headless-measurable subset (A5, A6, A10, and the sim-side counters of A11); `tests/perf/render-budget.spec.ts` asserts A1–A4, A7, A8 in the browser; **A9 is asserted at the primitive by the per-surface allocation-guard tests (see "The allocation guard" below), not by the stress scene** — its counter was deleted by M7.5 Job 3. A failed A-gate blocks the phase it gates in `15-roadmap.md`; a failed L-gate blocks release. **`13` §12 is the only definition site; the stage→gate table in §12 is the only enforcement site.** One consequence worth stating here, because it was previously only a dev-overlay exit gate: `15-roadmap.md` §M1 requires that "the hash-diff view localises a deliberately corrupted tick to the right field and system", but that capability was asserted nowhere in this suite. The **hash-mutation test in §6** is now that assertion, run in stage 3, so the overlay's diff view is tested rather than merely demonstrated.

**Run duration.** The full gate run is a 10 s warmup plus the **120 s measured window** (`13` §10), at High and re-measured at Low. A short **10 s smoke variant** runs on every change so a gross regression (a hot-path allocation, a quadratically growing loop) is caught without the full window's cost; the full 120 s gate runs nightly and at each phase exit.

**The leak check.** `tests/perf/leak.test.ts` runs the **30-minute** uninterrupted stress scene and asserts L1 (heap growth ≤ `PERF_GC_HEAP_GROWTH_MAX_MB` relative to the t = 10 s baseline; Chromium only, per `13` Deferred item 6), L2 (live pool counts return to baseline over 10 wave cycles), and L3 (heap after 3 region transitions does not exceed heap after 1). It also cross-checks the **pool round-trip test** (`13` §5.2): every pool object is acquired, dirtied arbitrarily, released, re-acquired, and asserted field-for-field equal to a pristine instance — the test that catches a missing `reset()` line.

**The allocation guard.** **A9 is asserted at the primitive, not by a counter.** `sim.hotPathAllocs` was deleted by M7.5 Job 3 (`AGENTS.md` §5) — it was declared, initialised to `0`, and never incremented anywhere in `src/`, so it could not distinguish a clean hot path from an unmeasured one. **The stress-scene gate file this paragraph previously named, `tests/perf/allocation-guard.test.ts`, was never built** (`tests/perf/` holds only a `.gitkeep`). A9 is instead asserted by the per-surface allocation-guard tests — `target-store-no-alloc.test.ts`, `targeting-no-alloc.test.ts` and the store-class guard — **each of which states its own coverage boundary inside the test file and is deterministic, so each is a CI gate rather than a flaky probe.** **No test asserts A9 across the whole sim; this document does not claim one does.** Building a whole-sim instrument remains open work under `13` §6.3 clause 1.

---

## 10. Architecture and structure tests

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
| **Forbidden sim sources** | A custom eslint rule (`no-restricted-globals` + `no-restricted-syntax` + a project rule) banning, under `src/sim/**`: `Math.random`, `Date.now`, `performance.now` (`02` §7.5), **`Array.prototype.sort` / `toSorted`** on any gameplay-affecting result, **object-key-order iteration** (`Object.keys`/`values`/`entries` feeding an order-sensitive result), **`Map`/`Set` iteration** where the result is order-sensitive, and the **non-permitted transcendentals** `Math.pow`/`**`, `exp`, `log`, `tan`, `asin`, `acos`, `hypot` per R-16.6 (permitted in sim: `sin`, `cos`, `atan2`, `sqrt`) | Determinism (R-16.3, R-16.4, R-16.6, AGENTS.md §4). **`Array.sort` is the one this rule previously missed:** `01` R-16.4 and `13` §4.2 *mandate* index-ordered candidate lists, and `13` §5.3/§6.1 preallocate "sort scratch" — so the sort is required while the banned built-in that would implement it is not, and AGENTS.md §4 bans it for gameplay-affecting results. `13` §6.1 rules 2 and 4 now name the substitute: an explicit deterministic pass over the preallocated buffer. Lint-enforced, per charter §2.3. |
| **Forbidden-source negative test** | A Vitest test that **plants each banned construct** (`Array.sort`, `Math.random`, `Date.now`, `performance.now`) in a fixture file and asserts the lint rule **reports it**, plus a test that the four gameplay stores the mutation row adds to `02` §7.4 (`Portal.chargeTicks`, `HazardVolume.tickTimer`, `Invulnerability.untilTick`, `KnockbackState.immunityUntilTick`) are hashed | The lint rule's own vacuity (AGENTS.md §4: a check that cannot fail is not a check). A rule that silently stopped matching would pass every "no violations found" run; this test is the negative case that keeps it live. |
| **Content validation runs in CI** | A Vitest test that loads the **real** `ContentRegistry` from `content/` and runs every schema validator from `11-content-schemas.md` on every record; plus a test that the registry version string is present | "Data is validated at load, then trusted" (AGENTS.md §4). Bad content cannot reach the sim (R-10.14, R-18.16). |
| **No production test-branch seam abuse** | A review check plus a Vitest test that the only test-facing surface in production code is the injected `SimDeps` seams (`02` §2.3) and the dev-guarded `window.__horden` | No test-only behaviour leaks into the shipped sim (see §13). |
| **No per-frame React entity state** | A Vitest test asserting no `ui`/`app` store holds a per-entity or per-position field, and that the sim bridge pushes on edges/heartbeat only (`02` §9.2) | Init brief §15.1, AGENTS.md §4 ("no per-frame React state"). |

---

## 11. What is deliberately not tested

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

## 12. CI pipeline and gates

The stages run in this order. Stages 1–4 are parallelisable; stages 5–7 depend on earlier ones. The pipeline is the automated half of the definition of done (AGENTS.md §8; init brief §21 per-phase acceptance, §23 rule 13). No new infrastructure beyond what the MVP already needs is required.

| # | Stage | Command | **Gates enforced (`13` §12)** | Blocking? | Parallelism | Produced on failure |
|---:|---|---|---|---|---|---|
| 1 | Type check + lint + boundary tools | `pnpm typecheck && pnpm lint` (eslint incl. boundaries + custom sim rule) + `pnpm depcruise` | **None directly — precondition for all.** The custom sim rule is the enforcement of R-16.3/R-16.6 and the `Array.sort` ban (AGENTS.md §4) that gates A5/A9 rely on; a lint bypass is how a determinism gate silently stops meaning anything. | Yes | Runs alongside 2, 3, 4 | The offending file/line; the rule name. |
| 2 | Unit + property tests | `pnpm test:unit` | **A9** — the per-surface allocation-guard tests (`target-store-no-alloc`, `targeting-no-alloc`, the store-class guard) run here. Also a precondition for all: the per-rule behaviour A5/A11 measure the *cost* of. | Yes | Parallel (Vitest threads) | The failing test name, the expected vs actual, the seed. |
| 3 | Determinism + replay tests | `pnpm test:determinism` | **A12** (run-to-run stability, via 3 consecutive runs), and the **hash-mutation test** (§6) that proves A12's hash is not a constant. Gate A5's determinism precondition: a sim that is not deterministic cannot hold a p95 target that means anything. | Yes | One worker (order-sensitive) | The first diverging tick; the store diff; the tape id. |
| 4 | Integration scenarios | `pnpm test:integration` | **A11** (no correctness-breaking drop — the scenarios assert rewards, settle-once and pool reclamation under the caps). | Yes | Parallel per scenario | The scenario step that failed; the event trace up to it. |
| 5 | Architecture tests | `pnpm test:arch` | **A9, partial** — the guard that the sim never *reads* a perf counter (`R-16.3`) lives here, which is the direction that keeps A9 meaningful. Also a precondition for A5/A9: the layer and forbidden-source checks are what keep the sim headless and alloc-free; the `Array.sort`/transcendental negative test lives here (§10). | Yes | One worker | The import edge that violates a rule; the `switch` location. |
| 6 | Build + browser smoke | `pnpm build && pnpm test:browser` | **A1, A2, A3, A4, A7, A8** (a *smoke* subset — the browser scenarios that can observe frame rate, frame-time p95/p99, dropped frames, draw calls and triangles). The authoritative A1–A4/A7/A8 run is `tests/perf/render-budget.spec.ts` in stage 8; stage 6 fails early on a gross assembly regression. | Yes | Build once; browser single worker | A Playwright trace + screenshot artefact + the console-error log. |
| 7 | Perf smoke (10 s) | `pnpm test:perf:smoke` | **A5, A10** (the headless-measurable subset, on the short 10 s variant so a gross regression is caught per-change); **A6** is asserted here too (Rapier step, sim-side). **A9 is not asserted here** — its counter was deleted (M7.5 Job 3) and no stress-scene instrument exists; A9 is enforced in stages 2 and 5 instead. | Yes | One worker | The metric that regressed (sim p95, drop counters). |
| 8 | Perf gate (120 s) + soak + leak | `pnpm test:perf:gate && pnpm test:determinism:soak && pnpm test:perf:leak` | **`test:perf:gate` → A1–A8, A10, A11, A12** (A5/A6/A10/A11 sim-side in `tests/perf/stress-scene.test.ts`; A1–A4/A7/A8 render-side in `tests/perf/render-budget.spec.ts`). **A9 is excluded here** — no counter and no stress-scene instrument; it is enforced in stages 2 and 5. **`test:determinism:soak` → A12** (5× in-process, 3× cross-process) and the pause/tier-equivalence properties. **`test:perf:leak` → L1, L2, L3.** | Yes **at phase exits / release**; advisory nightly otherwise | Serial (resource-heavy) | The full metric table; A/L gate that failed; heap trend. |

**Gate coverage — the mapping verified complete in both directions.** A stage table whose failure column names metrics instead of gate IDs leaves a reader unable to tell which stage protects which budget, and lets a gate be cited by `09` §12.5 or `15-roadmap.md` while no stage enforces it. The two directions below are checked here rather than assumed.

*Direction 1 — every gate `13` §12 defines is enforced by some stage.* The gate set is A1–A12 and L1–L3 (`13` §12; this document defines none of them and restates no threshold).

| Gate (`13` §12) | What it measures | Enforcing stage |
|---|---|---|
| A1 | Mean frame rate ≥ 58 FPS | 8 (`test:perf:gate`, render side); 6 smoke |
| A2 | Frame-time p95 ≤ 20.0 ms | 8 (`test:perf:gate`, render side); 6 smoke |
| A3 | Frame-time p99 ≤ 33.3 ms | 8 (`test:perf:gate`, render side); 6 smoke |
| A4 | Dropped-frame budget ≤ 1% | 8 (`test:perf:gate`, render side); 6 smoke |
| A5 | Sim tick p95 ≤ `PERF_SIM_BUDGET_MS` | 8 (`test:perf:gate`, sim side); 7 smoke |
| A6 | Rapier step ≤ `PERF_RAPIER_STEP_BUDGET_MS` | 8 (`test:perf:gate`, sim side); 7 smoke |
| A7 | Draw calls ≤ 150 | 8 (`test:perf:gate`, render side); 6 smoke |
| A8 | Triangles ≤ 1,500,000 | 8 (`test:perf:gate`, render side); 6 smoke |
| A9 | Hot-path allocations = 0 | **2, 5** — the per-surface allocation-guard tests, run as unit and architecture tests; **not** stage 7/8, because its counter was deleted (M7.5 Job 3) and no stress-scene instrument exists |
| A10 | Pool growth events = 0 | 8 (`test:perf:gate`); 7 smoke |
| A11 | Overflow counters / no correctness-breaking drop | 8 (`test:perf:gate`, sim side); 4 (integration) |
| A12 | Hold across the 120 s window and 3 consecutive runs | 8 (`test:perf:gate` **and** `test:determinism:soak`); 3 |
| L1 | Heap growth ≤ `PERF_GC_HEAP_GROWTH_MAX_MB` | 8 (`test:perf:leak`) |
| L2 | Pool-cycle stability over 10 waves | 8 (`test:perf:leak`) |
| L3 | Region-transition stability | 8 (`test:perf:leak`) |

**Every A- and L-gate is enforced by at least one stage, and no gate is enforced by zero.** Stages 1, 2 and 5 are named honest exceptions: they enforce no gate *directly* — they are the preconditions that make A5/A9/A12's measurements meaningful, and a gate whose lint has been bypassed is a gate that has stopped meaning anything.

> **Amendment (M7.5 Job 3, 2026-11-02).** The sentence above was **true when written and is now false as stated**, because M7.5 Job 3 deleted `sim.hotPathAllocs` — A9's counter — and the stress-scene gate file that would have driven it was never built. **A9 is now enforced by the per-surface allocation-guard tests in stages 2 and 5** (see the A9 row above), which is a genuine enforcement rather than none, **but those tests each cover one store surface and none covers the whole sim.** The honest statement is therefore: **every A- and L-gate is enforced by at least one stage; A9's coverage is partial and its exclusions are stated in each guard.** That residual — a whole-sim allocation instrument — is **open work under `13` §6.3 clause 1**, not a satisfied gate. Also note that stages **1, 2 and 5** were previously described as enforcing no gate *directly*; **stage 2 and 5 now enforce A9**, so that exception list is narrowed to stages 1 and 5.

*Direction 2 — every gate other docs cite is defined.* The inbound citations are `09-presentation.md` §12.5 (A7, A8, A9, A2, A3 — "no new gates invented here; the gates are `13`'s") and `15-roadmap.md` (per-phase perf exit gates, plus the M1 hash-diff requirement the §6 mutation test now asserts). Every ID they name — A2, A3, A7, A8, A9 — is a row in the table above and a row in `13` §12; none is defined here, and none is cited without a stage that enforces it. **A new gate may not be cited by a consumer doc until `13` §12 defines it and this table names its stage** — that is the check that keeps the two directions from drifting apart (AGENTS.md §1: `13` owns the gates' thresholds, this document owns their enforcement).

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

## 13. Test-data discipline

1. **No production data in tests.** Tests never read a real player's save, a real browser profile, or a shipped asset's bytes as input. Save fixtures are synthetic records under `tests/fixtures/`, versioned alongside the migration they exercise. The browser reload test writes to an ephemeral Playwright profile, never the developer's.
2. **No test-only branches in production code — with one sanctioned exception.** The single exception is the **injected seams** the charter §2.6 mandates: `createSim(deps)` with injected `Rng`, `Clock`, `ContentRegistry`, and `EventSink` (`02` §2.3). These exist to make the sim testable *by construction* and are the production path, not a test branch. The dev-guarded `window.__horden` test API is compiled out of production builds (guarded by the build's dev flag) and is not a gameplay branch. Any other `if (isTest)` inside `sim` is a defect.
3. **Fixtures are versioned with the tests that use them.** A tape, a stub `FixtureSpec`, or a save-migration fixture changes **in the same change** as the test that reads it; a fixture orphaned by a test change is deleted, not left behind. A golden-hash tape is re-recorded only under the golden-hash policy (§6).
4. **A test that asserts nothing is a defect.** Per AGENTS.md §4, a test with no assertion (or an assertion that always passes, e.g. `expect(true)` or a snapshot nobody reads) is treated as a bug and removed or fixed. A `.skip` on a rule-covering test is a finding, not a neutral state — it must carry a link to the reason it is skipped and a plan to unskip.
5. **Determinism in the node suite.** No `sleep`, no real timers, no wall-clock reads in `tests/unit|integration|determinism|arch|perf` (only the Playwright layer waits on the browser).

---

## 14. Traceability

The rulebook has 18 sections (R-1…R-18) plus the tunable appendix (§17) and the invariants section (§18). This table states, per rulebook section, which test kind covers it and whether coverage is unit, integration-only, or explicitly uncovered. **An uncovered rule is visible here on purpose.** A gap is a decision, not an accident.

| Rulebook section | Primary coverage | Kind | Notes / what is uncovered |
|---|---|---|---|
| §1 Run structure and modes (R-1.*) | §4 session table, I1–I6, B13–B14 | Unit + integration | All modes' skeletons covered. `RUN_MODE_CHALLENGE`/co-op are out of MVP and carry no test (nothing to test). |
| §2 World model and units (R-2.*) | §4 world table, §10 arch tests | Unit + architecture | Bounds, hazards, layers, spatial hash, iteration order: unit. Render interpolation (R-2.12) is render-only — **uncovered by assertion** (compensating: arch test that render never writes sim). |
| §3 Player kinematics (R-3.*) | §4 kinematics table | Unit | Fully unit-covered except the Rapier bridge internals (third-party; boundary asserted). |
| §4 Camera rules (R-4.*) | §10 arch tests, §9 browser | Architecture + browser smoke | Camera is render-layer; **not** assertion-tested (no gameplay rule). Lock-on/shake/framing protected only by "render cannot affect sim" + a browser smoke that the camera does not error. |
| §5 Offense model (R-5.*) | §4 targeting/projectile/ability-timing tables | Unit | Fully covered; `random_valid` reproducibility is both a unit test and a determinism test. |
| §6 Damage pipeline (R-6.*) | §4 damage tables, §5 B1–B9, B39 | Unit + property | Every stage and every clamp covered, including the `MIN_DAMAGE` floor and NaN-freedom. |
| §7 Health, death, revival (R-7.*) | §4 damage/health, §5 B34–B35, I1/I5 | Unit + integration | Regen, shields, i-frames, death timing, cull, heal-race covered. |
| §8 Status effects (R-8.*) | §4 status table, §5 B23–B25 | Unit | Every stacking model, the `5→6` window's three sub-stages (`5f`/`5c`/`5b`, R-6.13), Freeze immunity, Cleanse covered. |
| §9 Experience and leveling (R-9.*) | §4 XP table, §5 B13–B15, I2 | Unit + integration | Thresholds, overflow, cap, level-up FSM, help shortfall covered. |
| §10 Upgrade system (R-10.*) | §4 offer/application tables, §5 B16–B18 | Unit | Eligibility, weights, draw determinism, evolution, slot behavior covered. |
| §11 Enemies, AI, spawning (R-11.*) | §4 spawn/enemy tables, §5 B26–B33 | Unit | Budget arithmetic, caps, placement, archetype table, elite promotion covered. Full pathfinding (R-11.4) is **deliberately absent** (not used). |
| §12 Boss encounters (R-12.*) | §4 boss table, §5 B19–B20, I3 | Unit + integration | FSM, phases, telegraphs, enrage, CC immunity, scaling, summons, rewards covered. |
| §13 Regions/portals (R-13.*) | §4 world table, I3, B `transition` | Unit + integration | Gating, portal, region transition, final-boss trigger covered. |
| §14 Time/pause/control (R-14.*) | §4 session table, §6 determinism, B37 | Unit + determinism | The full pause matrix covered per phase; accumulator clamp covered. |
| §15 Economy and meta (R-15.*) | §4 economy table, I4/I6 | Unit + integration | Essence awards, run rewards, permanent upgrades, caps, unlocks, stats covered. |
| §16 Determinism contract (R-16.*) | §6 in full, §10 arch tests | Determinism | Hash contents, stream independence, forbidden sources, content version covered. |
| §17 Tunable constants appendix | Implicitly, via §4 | Unit | Every cited constant appears in an assertion; the appendix itself is a lookup table, not behaviour. |
| §18 Invariants and edge cases (R-18.*) | §5 B-table, §4, §6 | Unit + property + determinism | B10–B40 map to R-18.1–R-18.20; each named case is a row in §6. |

**Test infrastructure added by §15, and what covers it.** §15 introduces no gameplay rule, so it adds no row for a rulebook section; it adds three *mechanisms* whose coverage is stated so none is unfalsifiable:

| §15 mechanism | Covered by | Kind | What is uncovered / the honest limit |
|---|---|---|---|
| Per-milestone browser rows (§15.5 — see the citation note below this table) | §12 stage 6 (`pnpm build && pnpm test:browser`), per-milestone `--grep` runs | Browser end-to-end | Status measured 2026-11-05: the **M0 row has produced its artifact** (`artifacts/browser/M0-canvas.png`, `M0-console.log` — the only browser-artifact entries there at this date), the M6/M7 rows are **not executed** (for M7, read this alongside §15.7's dated 2026-11-05 note: a renderer-scoped capture exists on the divergent `docs/evidence/` path while the six-scenario flow itself did not execute — the row-artifact criterion stands), and the M8 row is closed **"complete-sim / unverified-render"** (owner-accepted 2026-11-05; its mechanical half is M8.1's recorded duty — §15.7's conforming note). M2–M5's row is **capture-only and owner-accepted** (`15` §11.5's artifacts) and carries no Playwright command. **M1 is the only milestone with no browser surface at all** (`15` §3.1 as amended by §11.3; §15.6). *(Conformed 2026-11-05, M8.1 closure round: this status row stood as measured at its writing moment; `artifacts/browser/` has since gained M8.1's mount output — the four §15.5 M8-named artifacts (`M8-before-reload.png`, `M8-after-reload.png`, `M8-saved-before.json`, `M8-saved-after.json`) plus the §15.4 control capture `M8-control-flat-canvas.png` — recorded in `docs/evidence/M8.1/MOUNT-RUN.md` §9, the artifact table at §4. What the row also states is unchanged: M8's **complete-sim / unverified-render** closure remains owner-accepted, and the M8.1 gate's owner acceptance is pending this round's closure per `AGENTS.md` §7.1.)* |
| Browser pin (§15.2) | §10 architecture test asserting `package.json`'s Playwright specifier is exact | Architecture | The *mechanism* is assertable now; the recorded build number is a snapshot and is deliberately not asserted, so a pin bump does not redden a test. |
| Perf-counter gate (§15.3) | `tests/perf/render-budget.spec.ts`; gates A7/A8 of `13` §12 | Browser + perf | A7/A8 are CI-assertable on the pinned browser. **A1–A4 are not** (SwiftShader timing — §15.2, §Deferred item 13) and are outside this document's coverage. |
| Browser vacuity controls (§15.4) | The three control runs, in §12 stage 6 | Browser end-to-end | A control that is never re-run rots; it is scheduled with the smoke suite rather than run once. |

*(Citation repair + status conform, 2026-11-05, owner-approved doc batch. The first row above previously cited **§15.2** for the per-milestone browser rows — that was a **miscite**: the rows live in **§15.5**; §15.2 is the browser-pin mechanism, whose row immediately below cites §15.2 correctly and is untouched. The M8 grill round recorded this as its finding F4, *"14 cites §15.2 for the table, table is §15.5"*, ACCEPTED-deferred to `14`'s owner; this is that owner round. The same row also previously read *"The M0/M6/M7/M8 rows are **specified, not executed** — no app exists (§15.7)"* — the *"no app exists"* premise is **voided by the shipped repo** (measured: `src/` exists; M0's browser artifact exists); the row now states the per-row status as measured instead. The §15.1 gate table and §15.4 carry the same repaired cites, each tagged in place.)*

**Rulebook sections with direct unit coverage: 14 of 18** (§1 work, §2, §3, §5, §6, §7, §8, §9, §10, §11, §12, §13, §14, §15). §16 (determinism contract) is covered by the dedicated determinism suite (§6); §17 (tunable constants) is a lookup table verified indirectly through the §4 assertions; §18 (invariants/edge cases) is covered by the §5 edge-case table. The rulebook's own 18 sections are all accounted for above; §19 does not exist.

**Explicitly uncovered (visible, not hidden):**

- **§4 Camera rules (R-4.*)** — no unit coverage by design: camera is presentation and cannot change outcomes (arch-enforced). Only a browser smoke that the camera does not error. *Compensating control: the human playtest gate.*
- **R-2.12 render interpolation** — likewise presentation-only; arch-enforced, not asserted.
- **R-11.4 "pathfinding where necessary"** — the MVP uses steering only; there is no pathfinder to test. If one is ever added, it becomes a new row.
- **R-18.16 fetch/asset failure** — asserted only as "does not alter sim state" (a services-layer concern); the failure UI is a browser concern, not MVP-gated.

---

## 15. Per-milestone browser evidence

§8 declares *which* browser scenarios exist and what each asserts. This section wires them to the milestone ladder: for every milestone that has a user-facing surface, it names **the command that starts the app**, **the Playwright command**, **the observation** (an assertion, not a description), **the named artifact**, and **the gate condition**. `AGENTS.md` §6 requires the evidence be "a named artifact — a screenshot or short capture of the flow listed in the phase's acceptance criteria, with the exact command that produced it", and that is exactly the five columns below.

Milestone identity, ordering, and *which* milestones open a browser are owned by `15-roadmap.md` §3.1 and §5; this section **cites that ownership and restates none of it** (AGENTS.md §1). Where a row below says "M0", "M6", "M7" or "M8", the surface it refers to is the one `15` §3.1 assigns to that milestone.

### 15.1 The two-halves rule, and the status when the browser half is impossible

`AGENTS.md` §6 makes verification **two halves**: (1) the sim's headless test suite passes *in this session*, and (2) the user-facing flow is **evidenced** by a named artifact. A milestone is complete only when **both** hold. This document owns the mechanism that produces the second half, so the mapping is stated here rather than inferred:

| Half | What it means for a milestone | Where it is enforced |
|---|---|---|
| **1 — headless** | The §2 taxonomy rows relevant to the milestone's layers are green: stages 1–5 of §12 on every change, plus stage 7 when the milestone touches sim timing, caps or allocations. | §12 stages 1–5, 7 |
| **2 — user-facing** | The milestone's row in §15.5 has been **run**, and its **named artifact exists on disk** at the path in the Artifact column. A row that has not produced its artifact is not evidence. *(cite repaired 2026-11-05: the per-milestone rows are §15.5's, not §15.2's — F4 in the grill ledger.)* | §15.5, §12 stage 6 |
| **Both** | The milestone's exit gate in `15-roadmap.md` §5 is satisfied and its `§6` evidence is attached. | `AGENTS.md` §6, §9 |

**When the browser half is impossible** — no display, no headless Chromium, or a milestone whose surface is not yet mounted — the status is **"complete-sim / unverified-render"**, in those words, and it is left to the owner to accept. It is **never** called done. That wording is `AGENTS.md` §6's and is used verbatim here for that reason; `15-roadmap.md` §3.1 already applies it to M0's canvas step, and this section generalizes it to every row of §15.5 *(same repaired cite, 2026-11-05)*.

**The failure mode this section is written to prevent.** A gate that cannot run is not a gate (AGENTS.md §5). The specific risk for per-milestone browser evidence is a row that asserts something vacuously true — e.g. "the canvas is present" asserted by a test that passes against `about:blank`. Every row in §15.5 *(cite repaired 2026-11-05 — F4; the per-milestone rows are §15.5's)* therefore names a **positive assertion that fails on a blank page**, and §15.4 states the vacuity check that keeps them live.

### 15.2 The browser pin — the mechanism, not a build number

§8 says "Chromium pinned to a single version". **Pinning is the mechanism; the build number is a recorded observation of that mechanism, and it is not the pin.** An unpinned browser makes every gate in this section nondeterministic: a Chromium roll can change WebGL capability, `renderer.info` saturation behaviour, and heap accounting, so a green run today and a red run tomorrow would report a *browser* change as a *code* regression.

| Element | Pin | Where it is recorded |
|---|---|---|
| **Playwright package** | An **exact** version in `devDependencies` — no `^`, no `~` (`"@playwright/test": "1.64.1"`) | `package.json` |
| **Browser build** | The build that exact Playwright resolves; installed by `pnpm exec playwright install chromium`. `playwright` selects the build, so pinning the package pins the browser. | `pnpm-lock.yaml` integrity hash + the installed `chromium_headless_shell-<build>` directory under the Playwright browsers path |
| **CI host** | The browser binary is installed from the pinned package, never from a system Chromium | The CI image's Playwright cache key, derived from the lockfile hash |
| **Enforcement** | A check fails the build if `package.json`'s Playwright specifier is a range rather than an exact version | §10 architecture tests (a one-line assertion) |

**Recorded reference observation (this environment, measured — not the pin).** Observed here: Playwright **1.64.1**; browser build **`chromium-headless-shell 1248`**; reported `browser.version()` **`156.0.8078.4`**. The probe that produced this is re-runnable and is quoted in §15.3. **These values are a snapshot, not the contract**: when the pin is bumped, the recorded values are updated in the same change, and nothing downstream cites them as a requirement.

**The WebGL capability this pin buys, and its one limitation.** The measured renderer string on this pinned build is

```text
ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)
```

reporting `WebGL 2.0 (OpenGL ES 3.0 Chromium)`. Two consequences, and the second is the one that matters:

- **Counters are meaningful.** `renderer.info.render.calls` and `renderer.info.render.triangles` (§9; `13` §11.1) are *CPU-side counts of what was submitted*, not GPU measurements. They are produced identically by a software rasteriser and a discrete GPU, so `13` §7.1/§7.2's budgets are **assertable in CI** rather than owner-eyeballed. This is what makes §15.3's perf counter gate real.
- **Timings are not meaningful.** SwiftShader is a **software** rasteriser running on the CPU. Frame rate, frame time, and their percentiles measure *SwiftShader's* speed, not the target machine class's (`13` §1.2 defines that class). A frame-time gate read under SwiftShader would be a **fake gate**: it would fail on a correct build or pass on a broken one, depending only on how loaded the CI CPU was. Therefore: **counters are gateable here; timings are not.** Rows A1–A4 (`13` §12) are *not* asserted on this pin, and §9's browser-side perf run is a **counter** run unless it executes on the target machine class.

### 15.3 The perf-counter gate — the one thing the browser layer can assert about cost

`13` §11.1 owns these metrics and §7.1/§7.2 own their budgets; §12 owns the gate IDs. **This section cites those IDs and restates no number** (AGENTS.md §1). The gate reads the same `renderer.info` values `13` §11.1 names, from the Playwright page, against `13` §7.1/§7.2's tiers:

```ts
// tests/perf/render-budget.spec.ts — counter assertion (13 §7.1, §7.2; gates A7, A8 in 13 §12)
const c = await page.evaluate(() => ({
  calls: (window as any).__horden.renderStats().calls,
  triangles: (window as any).__horden.renderStats().triangles,
}));
expect(c.calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET);      // value from 13 §7.1 — never inlined here
expect(c.triangles).toBeLessThanOrEqual(TRIANGLE_BUDGET);   // value from 13 §7.2 — never inlined here
```

The two constants are **imported from the `13` §7.1/§7.2 definition site**, not copied into the spec — §9 states the same rule for the A-gate set, and a copied budget is a second definition site that will drift.

**Two conditions make this gate non-fake, and both are required:**

1. **The counters must be read while the scene is at its stress load**, per `13` §10 — the same scene §9 drives. A counter read on an empty canvas is trivially under budget and asserts nothing; the spec asserts the scene reached its load (entity/pool counts at cap) **in the same sample** it reads the counters.
2. **The counters must be non-zero and must move with the scene.** A `renderStats()` returning `{calls: 0, triangles: 0}` passes any `≤` assertion. The spec therefore also asserts `calls > 0` and `triangles > 0` at the stress load, which is the vacuity check for this gate specifically (AGENTS.md §4).

**How the counters cross the page boundary.** `window.__horden` (§8) gains a **sixth** member, `renderStats()`, returning the render-side counter view. This is a deliberate amendment to §8's declared surface and is recorded as such in §Deferred item 12; without it the counters are reachable only by importing `render` into the test process, which the layer rules forbid (§10). The member is dev/test-guarded exactly like the other five (§13 item 2).

**Hand-off — the counter gate belongs in `13`'s gate list, not here.** `13` §12 already defines A7 and A8, and §12 of this document already names the stages that enforce them, so **no new gate is needed and none is invented here** (AGENTS.md §1). What is new is only the *proof they can run headlessly*. If `13`'s owner wishes the SwiftShader caveat (`13` §12's A1–A4 are not CI-assertable on this pin) to live where the gates are defined, that is a **`13` edit, not a `14` edit** — raised as a hand-off in §Deferred item 13, not performed here.

### 15.4 The vacuity check for every browser row

A browser gate is only a gate if it **fails on a blank page**. The single check that keeps §15.5's rows live is a control run:

| Control | Procedure | Required result |
|---|---|---|
| **Blank-page control** | Run each milestone's Playwright spec against a server serving an empty document (no app bundle) with the same commands | **Every spec fails.** A spec that passes here is asserting nothing and is removed or rewritten (AGENTS.md §4) |
| **Counter control** | Run the §15.3 counter assertion with the scene held at zero load | The `calls > 0` / `triangles > 0` assertions **fail**, even though the `≤` assertions would pass |
| **Boot control** | Run the M0 spec with `window.__horden` deleted from the page | The spec fails on the missing surface rather than passing vacuously |

This row set is the per-milestone instance of `AGENTS.md` §4's rule, and it is the reason §15.5's observations *(cite repaired 2026-11-05 — the rows and their observations are §15.5's, not §15.2's; F4 in the grill ledger)* are written as assertions with a **positive** condition rather than as descriptions.

### 15.5 The milestone → evidence table

Per `15` §3.1, **as amended on 2026-10-30 by §11.3's feel-check harness**: **M0** opens a blank canvas; **M1** adds nothing on screen — M0's shell still opens, but it shows the same empty canvas, and M1's dev overlay is a debug surface rather than a game surface; **M2–M5** *do* have a browser surface — the **§11.3 feel-check harness**, which is a **lab, not a game**, and is dev-gated so a visitor is not shown it; **M6** renders a replay; **M7** is the first playable milestone; **M7.5** is an **inserted enabler** between M7 and M8 that adds **no browser surface at all**; **M8** adds persistence. The rows below follow that assignment exactly and **cite it rather than restating it**.

***[revised 2026-11-02]* **`15` §3.1 gained an `M7.5` row and this section did not acknowledge it.** `15` §3.1's own revision note declares §3.1 *"the table the rest of the document and **`14` §15.5** read from"*, so this section is the **named consumer** — and the tombstone immediately below records the last time this exact two-sided correction was missed (*"this document was not corrected at the time, so for one revision the producer's table and its named consumer disagreed"*). **It was about to happen a second time; an independent reviewer caught it.** **There is deliberately NO M7.5 row in the table below**, because M7.5 has **no browser surface and no §8 scenario** — its gate is headless (`docs/plans/M7.5-KICKOFF.md` G1–G4) and it is judged on whether a run reaches a terminal `RunResult`, not on a screenshot. **An absent row here is the correct outcome, stated rather than left to inference** — §15.6's rule that a milestone with no browser surface is reported *"complete-sim / unverified-render"* does not apply, because M7.5 claims no render surface to begin with.***

> *[revised 2026-10-30]* This summary previously read *"**M1–M5** add nothing on screen"*, which was the **pre-harness** form of `15` §3.1. `15` corrected its own rows at §3.1's revision note — *"The table above is amended from M2 onward by §11.3's feel-check harness"* — and named this section as the consumer that would need the same correction; **this document was not corrected at the time**, so for one revision the producer's table and its named consumer disagreed. The two errors were distinct and both are fixed here: the old sentence **lumped M1 in with M2–M5** (M1 is the only one of the five with no browser surface), and it said M2–M5 **"add nothing on screen"** when `15` §3.1's M2–M5 row reads **"Yes — the feel-check harness (§11.3)"**. The §15.5 row boundary and §15.6's premise are corrected to match, not just this prose.

| Milestone | Command — start the app | Command — Playwright | Observation (assertion, not description) | Artifact (named) | Gate condition |
|---|---|---|---|---|---|
| **M0** — blank canvas (`15` §3.1) | `pnpm dev` (prints its URL; paste it into the run) | `pnpm test:browser -- --grep "@M0"` | `window.__horden` is **absent** (M0 has no test API yet — the surface lands with the app), so assert instead: a `<canvas>` element exists and `canvas.getContext('webgl2') !== null`; the canvas's `width`/`height` are both `> 0`; `document.querySelector('canvas')` is not null; zero `error`-level console messages and zero `pageerror` across the run; the page does **not** contain a HUD, a menu, or any interactive control. | `artifacts/browser/M0-canvas.png` (full-page screenshot, captured **after** the `webgl2` context assertion resolves) + `artifacts/browser/M0-console.log` | **PASS** iff every assertion holds *and* the PNG exists and is non-empty. **FAIL** if the context is null, the canvas has zero area, any console error appears, or any game UI is present (M0 must not have built ahead of its milestone — `15` §M0 non-goals, AGENTS.md §5). |
| **M1** — no browser surface (`15` §3.1) | — | — | **No browser evidence. Does not apply.** See §15.6. | — (headless suite output is the evidence) | Headless half only; status is **"complete-sim / unverified-render"** only if the milestone is claimed as visually delivered, which `15` §3.1 does not claim. |
| **M2–M5** — the §11.3 feel-check harness is the surface (`15` §3.1) | `pnpm dev` then `pnpm feel` (the §11.3 harness route; `15` §11.5 names the per-milestone `--lab`/`--fight`/`--run` arguments) | **None — no Playwright assertion.** The harness is dev-gated and the thing being judged is not machine-assertable (`15` §11.6); a spec asserting only that it booted would be a **fake gate** (AGENTS.md §5). | **Capture-only, owner-accepted.** The evidence is `15` §11.5's artifact for the milestone's own row — a captured frame or short clip of the harness running *that milestone's* behaviour (M2 the damage/status labs, M3 the real level-up offer, M4 the real archetypes and director, M5 the run), with the JSON half where §11.5 names one (tape id, seed, `14` checkpoint hashes). **A milestone with no such capture has produced no evidence for a surface it does open.** | `artifacts/playtest/M<n>-*.png` / `.webm` / `.json`, per `15` §11.5's Artifact column (that column is the definition site; this row cites it and coins no path) | **Not a machine gate, and deliberately so.** The artifact must exist and be non-empty, and `15` §11.5's named failure must not have occurred: **PASS** is the owner's recorded verdict. Status is the **"complete-sim / unverified-render"** of row 2 in §14.2 unless the §11.5 capture exists — where it does, the surface is evidenced but **not machine-verified**, and that is the honest description. |
| **M6** — the replay renders (`15` §3.1) | `pnpm dev` | `pnpm test:browser -- --grep "@M6"` | `window.__horden.isRunning()` resolves true within the boot budget; `phase()` is reported; `renderStats().triangles > 0` **and** `renderStats().calls > 0` (the replay is actually drawing — a mounted-but-empty scene fails this); `renderStats().calls` ≤ `13` §7.1's budget and `.triangles` ≤ §7.2's, with `13` §9.5's tier-equivalence asserted separately (same tape, all tiers, equal sim hash); zero console errors. | `artifacts/browser/M6-replay.png` + `artifacts/browser/M6-counters.json` (the sampled counter values, with the scene-load counts that prove the sample was taken at load) | **PASS** iff the counters are non-zero **and** within `13` §7.1/§7.2. **FAIL** on zero counters (nothing rendered), on an over-budget counter (gates A7/A8 of `13` §12), or on any console error. |
| **M7** — first playable (`15` §3.1) | `pnpm dev` | `pnpm test:browser -- --grep "@M7"` | The §8 scenario set runs: `start a run` (phase is `RUN_ACTIVE`; HUD present), `move and attack` (position moved by the expected distance; ≥1 `DamageDealt`; run timer advanced, R-1.15), `select an upgrade` (overlay closed; phase back to `RUN_ACTIVE`; chosen upgrade present in `uiState()`), `pause and resume` (phase `PAUSED`; `runTimeS` frozen across a tick loop; resumes, R-14.9), `complete a basic encounter` (waves advance; region-clear reward fires, R-1.6/R-1.10); zero console errors across all of them. | `artifacts/browser/M7-<scenario>.png` per scenario (**6 named PNGs, one per §8 row**) + `artifacts/browser/M7-trace.zip` (Playwright trace) | **PASS** iff every §8 scenario's assertions hold **and** all six PNGs exist. **FAIL** on any scenario assertion, any console error, or a missing artifact — a scenario with no screenshot is not evidenced (AGENTS.md §6). |
| **M8** — persistence (`15` §3.1) | `pnpm dev` | `pnpm test:browser -- --grep "@M8"` | The §8 reload scenario in full: settle a short run; record `saved()`; `page.reload()`; wait for boot; `saved()` deep-equals the recorded value field-for-field on Essence, unlocks, permanent-upgrade levels and statistics (R-15.1); **no double-credit** (R-15.4, R-18.8); exactly one durable write per discrete event (R-18.8); zero console errors during reload. | `artifacts/browser/M8-before-reload.png`, `artifacts/browser/M8-after-reload.png`, `artifacts/browser/M8-saved-before.json`, `artifacts/browser/M8-saved-after.json` | **PASS** iff the before/after JSON deep-equals on every field **and** both PNGs exist. **FAIL** on any field mismatch, on a doubled credit, or on a second write for one event — the double-count is the specific failure this gate exists to catch. |

**Artifact retention.** Artifacts are written under `artifacts/browser/` and are **build outputs**: they are attached to the CI run and to the phase-exit report, not committed as source. The path is stable so that `15` §5's exit-gate text can name a file that a reviewer can actually open. A phase-exit report that cites a path with no file behind it is the "described-but-not-run verification" `AGENTS.md` §6 forbids.

**What these gates deliberately do not assert.** No row asserts a pixel value, a colour, or a visual diff — §11 excludes pixel comparison and the reasons there are unchanged. The PNG is required as **evidence for a human**, not as a test oracle; the *gate* is the assertion set, and the screenshot is what makes the run auditable after the fact. This is the distinction that keeps the artefact requirement from smuggling pixel testing back in through the artifact column.

***[corrected 2026-10-30]* The M7 artifact cell said "5 named PNGs, one per §8 row" and its gate said "all five PNGs exist". Measured against the table it cites, §8 declares *six* scenarios** — `start a run`, `move and attack`, `select an upgrade`, `pause and resume`, `complete a basic encounter`, and `reload and verify persistence` — so the count was wrong by one **from the moment §8's persistence scenario was added**, and the gate would have passed on a run that had produced no screenshot for persistence at all. Both figures are now **6**, re-derived from §8's row count rather than from the prose. The count is a *self-count* and stays checkable here; `15` §11.5's M7 row quotes the other half of this cell and still says "five" — that is a **hand-off to `15`'s owner**, recorded in §Deferred item 15, because `15` owns its own text and this document does not edit it (`AGENTS.md` §1). Two stale copies of one count in two documents is the same defect class §15.6's note records.

### 15.6 The milestone with no browser evidence, and why that is not a gap

Per `15` §3.1 **as amended 2026-10-30 by §11.3**, exactly **one** milestone has no browser surface: **M1**. The headless deterministic engine lands with no mounted browser build — M0's shell still opens, but it shows the same empty canvas, and M1's **dev overlay is a debug surface, not a game surface** (§3.1's M1 row). M2–M5 are **not** in this section: they open the **§11.3 feel-check harness**, and their evidence requirement is §15.5's M2–M5 row. M⁻¹ is the other browserless entry and is covered at the end of this section for ladder completeness.

**The boundary this section draws is M1, and it is the only milestone in it.** For M1:

- **Browser evidence does not apply.** This is not an omission and not a deferred task. There is no *user-facing* flow to evidence, so a browser gate here would assert either nothing (a page loads) or something the milestone did not build — a **fake gate** by AGENTS.md §5. **This section deliberately invents no browser gate for M1**, and a future reader should not "close the gap" by adding one. The distinction from M2–M5 is precise and worth stating: M1 has an engine and a debug overlay, M2–M5 have a *lab*, and the lab is the surface §15.5's M2–M5 row evidences.
- **What governs instead.** M1's verification is the headless half: stages 1–5 of §12 per change, plus §6's determinism suite (M1 is where the replay hash first exists) and stage 7/8 when the milestone touches timing or caps. Its exit gate is `15` §5's and is headless by construction.
- **`AGENTS.md` §6's wording maps cleanly.** "complete-sim / unverified-render" describes a phase whose sim is done but whose render is not evidenced. For M1 the *render is not claimed*, so the honest statement is narrower: it is **complete-sim with no render claim**, and the unverified-render qualifier attaches only if M1 is later advertised as visually delivered. `15` §3.1's table says exactly this ("No (M0's shell still opens, but shows the empty canvas)"; "Nothing new"), and this section conforms to it rather than extending it.
- **The one thing that does carry across.** M1 is still bound by §15.4's controls the moment a browser row exists — i.e. the M0 row must keep failing on a blank page, and the M6/M7/M8 rows must keep failing at zero load. A control that is never re-run rots, so the blank-page control runs in §12 stage 6 alongside the smoke suite.

**M⁻¹ has no browser evidence at all** and needs none: `15` §3.1 records it as docs-only with no source tree. It is listed here only so the ladder is complete.

> **The defect class this section is an instance of, recorded here because this is where it landed.** *[recorded 2026-10-30]* This section exists to warn future readers not to close a gap that is **deliberately** empty, and its warning was correct in substance and wrong in extent: it named **M1–M5** where the truth was **M1 alone**. The gap did not reopen because someone ignored the warning — it reopened **from the other direction**. `15` §3.1's rows were **corrected** on 2026-10-30 by §11.3's harness (*"The table above is amended from M2 onward by §11.3's feel-check harness"*), and that revision note named `14` §15.5 **by section number as the consumer of the corrected table** — and `14` was not corrected alongside it. For one revision the producer's table and its named consumer disagreed, and the consumer was the one holding a stale enumeration of which milestones have a browser surface.
>
> **This is the staleness class `07-ARCHITECTURE-REVIEW.md` §3a exists to catch**, and it is a *two-sided correction where only one side landed*. Read against §3a's own table it is three classes at once: **T-e** (a statement voided by a later document's reversal, with no tombstone), **T-f** (a stale enumeration — "the milestones with no browser surface" is a complete list that was compared against a changed set), and **T-b/T-c** (the counts and "N of M" claims that followed from it: the `M1–M5` row label, "those five milestones", and the M7 artifact count corrected above). §3a's scope note is exactly why a single-document review would have missed it — *"rot is inter-document: `A`'s statement is invalidated by `B`'s edit"* — and it is the **second instance of this class in this session**.
>
> **What makes it survive a correctness review:** nothing here was wrong on its own terms. §15.6's prose was internally coherent, cited `15` §3.1 by section rather than by line (so it never tripped **T-a**), and reasoned correctly from the premise it held. The premise is what moved. **The standing lesson, recorded so the next revision does not repeat it:** when `15` §3.1 is amended, **both** its own rows **and `14` §15.5/§15.6's row boundary are in scope of the same change** — `15`'s note named this section, and naming a consumer is not the same as correcting it. A cross-document correction is not done until **every** cited consumer has been read back.

### 15.7 Honest status of this section

> **Revision note (2026-11-05, owner-approved doc batch — the grill ledger's deferred *"14:967 stale"* lands here).** This section's opening sentence, quoted voided: *"**Nothing in §15.2 has been executed against an app, because no app exists yet** — this is a design-phase document and the repo has no `src/`."* It was true when written (design phase) and is **doubly voided now**: the repo has a full `src/` tree (measured 2026-11-05: `src/services/save/validate.ts`, `src/app/`, `src/ui/`, `src/content/` — milestones M0–M7 have since closed with their own evidence), and **an app can be served and has been** — M0's browser row produced its named artifacts (measured: `artifacts/browser/M0-canvas.png`, `M0-console.log`), and per-milestone spec files exist (`m0-canvas.spec.ts`, `m7-game-render.spec.ts`, and the rest of `tests/browser/`). What *remains* true is the narrower honesty the section exists to keep, restated below with the original bullets preserved as the record of the session that wrote them; and what M8 specifically owes is unchanged — its browser gate and four artifacts are **M8.1's recorded duty**, and as of this date `artifacts/browser/` holds **no M8-named artifacts** (measured), so no M8 browser claim may be made from this document. The M8.1 round is in flight this round (its mount is the owner-recorded dev-gated save lab, `docs/evidence/M8.1/OWNER-DECISIONS.md`), which makes even more of this section's design-phase framing historical, not current. *(Conformed 2026-11-05, M8.1 closure round: "as of this date `artifacts/browser/` holds no M8-named artifacts (measured)" stood as measured at its writing moment; M8.1's mount has since produced this section's four M8-named artifacts plus the §15.4 control capture — recorded in `docs/evidence/M8.1/MOUNT-RUN.md` §9, the artifact table at §4. What the sentence guards is unchanged: M8's complete-sim / unverified-render closure remains owner-accepted, and the M8.1 gate's owner acceptance is pending this round's closure per `AGENTS.md` §7.1.)*

**What was verified when this section was written** — on that session's machine, by running it (the statements below are that session's measured record, kept verbatim; per this section's own rule they are recorded observations, **not the pin** — the pin is the exact Playwright specifier in `package.json`):

- Playwright **1.64.1** installs and launches headless Chromium here (`./node_modules/.bin/playwright --version` → `Version 1.64.1`).
- The pinned headless build reports `browser.version()` = **`156.0.8078.4`** (build directory `chromium_headless_shell-1248`).
- Headless Chromium reports **WebGL 2.0** with the SwiftShader renderer string quoted in §15.2 — i.e. §15.3's counter gate has a working context to read from.

**Not verified, and claimed as such:** *(voided framing, dated 2026-11-05 — kept for the audit trail:)* "the exact commands in §15.2's Command columns are the §12 stage-6 wrappers and follow §12's own convention; they have **not** been run, because there is no app to serve and no spec files to match. The `artifacts/browser/` paths do not exist yet. **No gate in this section has been executed**, and this document does not imply otherwise." — **The three reasons have each since lapsed**: there is an app to serve, spec files match, and `artifacts/browser/` exists and holds M0's pair (all measured 2026-11-05). The *rule* the sentence enforced is untouched and still binds: **a row is evidence only when its named artifact exists on disk**, and per §14's per-milestone status row (tail-citing §15.6), as of this date the rows with artifacts on disk are M0's pair in `artifacts/browser/`; the capture class supplies gate **rows** M2–M5 per `15` §11.5, and of those rows, captures exist on disk for M2 and M4 only (measured 2026-11-05) — with captures existing on disk for **M2 and M4 only** (measured 2026-11-05: `artifacts/playtest/` holds `M2-*` and `M4-*` files and no M3 or M5 capture). *(Dated conform, 2026-11-05, closure round — the pointer is voided, quoted: "per §15.6's status row above". §15.6 has no table row; it is the prose section on the one browserless milestone. The row that carries this per-milestone status — the M8 row's "complete-sim / unverified-render" status included — is §14's "Test infrastructure added by §15" table, which itself tail-cites §15.6 for M1, so the correct anchor is §14's row. §15.7's dated revision note was checked for the same mis-pointer and does not carry it, so that note is untouched.)* *(Dated conform, 2026-11-05, closure round — the enumeration fragment is voided, quoted: "the rows with such artifacts are M0 and (capture-only, via `15` §11.5) M2–M5". It read as artifact presence for M3 and M5, which have no captures on disk (measured, in the sentence above). The conformed text separates the two claims: the capture-class **rows** are M2–M5 per §11.5, and as of this date **captures exist on disk for M2 and M4 only**.)* *(Dated conform, 2026-11-06, doc-fix round — the 2026-11-05 separation landed only in this note, not in the sentence: the leading clause is voided, quoted: "the rows with such artifacts are M0's pair in `artifacts/browser/` and, in the capture class, the M2–M5 rows per `15` §11.5". It still predicated artifact presence on the M3/M5 rows — "the rows **with such artifacts** are … M2–M5 rows" — and only the trailing measured clause repaired it, so a scan of the leading half alone misled again. The conformed sentence now carries both claims itself: the rows with artifacts on disk are M0's pair; the capture class supplies the gate **rows** M2–M5 per `15` §11.5, of which captures exist on disk for M2 and M4 only (measured 2026-11-05). The existing trailing measurement is kept verbatim, as the measurement record.)* *(Same-day correction, 2026-11-05, coordinator-measured and stated as measured, not re-derived — the sentence written earlier today, *"the M6/M7 rows are not executed,"* is **voided as an overstatement**: the M7 row's **six-scenario flow did not execute** (M7 closed PARTIAL; `deliverLevelUpSelection` unwired), **but a renderer-scoped M7 browser capture exists** at `docs/evidence/M7/M7-game-renderer.png` and its `.json` — a path diverging from §15.5's `artifacts/browser/M7-<scenario>.png` naming, recorded as the M7 spec's own recorded choice; nothing about that choice is adjudicated here.)* So on the row-artifact criterion the M7 row's **named** artifacts remain unproduced while the M7 surface itself has browser evidence on the divergent path; **M6 has no browser artifact anywhere** (measured: `artifacts/browser/` holds only M0's two files, and `docs/evidence/M6` does not exist); and M8's artifacts are its open M8.1 duty. *(Conformed 2026-11-05, M8.1 closure round: the measurement in this paragraph stood as of its writing moment; M8.1's mount has since produced the four M8-named artifacts plus `M8-control-flat-canvas.png` — recorded in `docs/evidence/M8.1/MOUNT-RUN.md` §9, the artifact table at §4. M8's complete-sim / unverified-render closure remains owner-accepted, and the M8.1 gate's owner acceptance is pending this round's closure per `AGENTS.md` §7.1.)* No gate may be described as executed except where an artifact is named here.

---

## Deferred (needs a decision)

One line each; the minimal default used inline is marked `[DEFAULT — OPEN-QUESTIONS]`.

1. **`12-save.md` — RESOLVED, `12` landed and this document conformed to it.** The earlier note here read "`12-save.md` does not exist … the migration fixtures cannot be authored until the schema exists", written while `12` was still in flight. `12` is now authored and owns the save format, the migration chain (§6), the failure classes (§7.3) and the fixtures (§13.3). *(The size claim that stood here — "846 lines" — was removed 2026-10-30 rather than corrected: it was a type T-h snapshot, and it had already decayed to a measured 1225 lines. A line count in a tombstone is self-defeating — the sentence exists to record that a staleness was resolved, and the count went stale itself. The claim that carries meaning is that `12` **owns** the save format, which is durable; the byte count is not, and nothing downstream depends on it. `12`'s own `wc -l` is the only current source for its size.)* Two test rows written under the old assumption **silently diverged** from it and were corrected in the T2 round: the migration-fixture location (was `tests/fixtures/replays`, now `services/save/__fixtures__/` per `12` §13.3) and the future-version save contract (was "rejected with a typed error", now refuse-and-start-fresh with quarantine, non-overwrite and a player message per `12` §7.3 class F4). **No open decision remains.** This item is kept as a tombstone so the correction is visible rather than silent.
2. **Replay tape file format.** `02` Deferred item 5 leaves the encoding open; §6 assumes struct-packed binary under `tests/fixtures/replays/`. `[RESOLVED — M1 Task 8, 2026-10-31]` **struct-packed binary under `tests/fixtures/replays/`** — the default is matched, not diverged from; no JSON form is used, so a hash change is read from the replay diff rather than the raw tape. `02` Deferred item 5 owns the resolution and the byte layout; the first committed tape (`tests/fixtures/replays/golden.bin`) is the lock.
3. **Hash checkpoint cadence.** §7's divergence bisection assumes per-N-tick checkpoints in a tape; `N` is not fixed. `[DEFAULT — OPEN-QUESTIONS]` every 60 ticks. **Needs a decision** if the tape size becomes a problem.
4. **The stress-scene input tape.** `13` Deferred item 4 defers the exact key sequence here; §9 assumes a checked-in synthetic auto-aim tape. `[DEFAULT — OPEN-QUESTIONS]` generated once at load, checked into `tests/fixtures/replays/stress.bin`. **Needs a decision** when the scene is first recorded.
5. **The `window.__horden` test API surface — DECLARED, one decision left.** §8 declares the surface in full: `uiState/phase/dispatchSelection/isRunning/saved` (**five** members; `saved()` was corrected from undeclared to declared, since §8's reload scenario calls it and an assertion on an undeclared member is a vacuous contract). `[DEFAULT — OPEN-QUESTIONS]` that surface, compiled out of production. **Needs a decision** only on whether it is gated by a build flag or a query param — the surface itself is no longer open.
6. **Heap metric availability.** `13` Deferred item 6 confines L1 to Chromium; §9 inherits that. `[DEFAULT — OPEN-QUESTIONS]` Chromium-only heap sampling; other engines run the A-gates without it. **Needs a decision** on a cross-engine leak proxy (pooled live-count stability is the candidate).
7. **Property-test generator library.** §taxonomy uses a hand-rolled bounded generator rather than a fuzz library, to respect the MVP ceiling. `[DEFAULT — OPEN-QUESTIONS]` hand-rolled. **Needs a decision** if a mature property-testing library is acceptable as a dev dependency.
8. **Multi-browser matrix.** §12 lists cross-browser coverage as out of MVP. `[DEFAULT — OPEN-QUESTIONS]` pinned-Chromium-only. **Needs a decision** at Phase 6 (init brief §21 Phase 6 "test multiple browsers").
9. ~~**This document's headings carry no section numbers, yet three other documents cite it by `§n`.**~~ — **CLOSED; this document is now numbered 1..14.**
   *[revised]* The decision was taken and the numbering landed. `## Deferred (needs a decision)`
   is deliberately left bare, which is the house convention (13 of the 16 design docs number
   `1..N` and leave only `Deferred` unnumbered) — so the count below is now **14**, not 0.
   The renumbering worker confirmed the original finding and then **measured it as worse than
   stated**: the five inbound citations were wrong as described, and on top of them this
   document carried **22 internal self-references that were already wrong before any change**,
   because it had been written as if numbered **exactly +1** from reality from §4 onward —
   `Traceability` was assumed to be §15, which is why line 6's "§15 of this document" pointed
   at nothing (`REVIEW-FINDINGS` B2). Total corrected: **29 citations**, plus 23 name-form
   citations upgraded to unambiguous numbered form. Dangling citations after the change: **0**.
   **The reasoning for numbering over title-citation**, recorded because it was contested:
   (i) every other doc in the set numbers, so these two were the outliers; (ii) `13` and `15`
   already cite by number, so names would have meant editing more files, not fewer;
   (iii) a name-citation rots silently on a reworded heading — and here they **had** rotted,
   since `§Status`, `§Zone cap`, `§Broad phase` and `§Pooled versus allocated` never matched a
   heading exactly, so names hid the defect rather than preventing it; and (iv) decisively,
   this document was **already written as if numbered**, so numbering converges it with its own
   intent while title-citation would have left the 22 internal references permanently broken.
   **Standing rule:** `AGENTS.md` §1's append-only discipline protects **rule IDs**, not
   **section numbers**. A new section in this document (or in `03-combat.md`) therefore
   **appends**; inserting one mid-document renumbers every section after it and breaks all 44
   citations into these two docs, exactly as it would for a rule ID.
10. **Hand-off to `02` §7.4 — four gameplay stores missing from the `=hashed` list (not this document's to edit).** §6's hash-mutation test requires that a corrupted `=hashed` field change the hash, and names four gameplay-affecting stores that `02` §7.4's enumeration omits: `Portal.chargeTicks` (R-1.9), `HazardVolume.tickTimer` (R-2.6), `Invulnerability.untilTick` (R-7.5) and `KnockbackState.immunityUntilTick` (R-3.12). Each is read every tick and each can change a hashed outcome, so each must be in the hash domain or a replay can diverge invisibly. **This document does not edit `02` (AGENTS.md §1: one owner per artifact).** `[DEFAULT — OPEN-QUESTIONS]` the mutation row is written to **fail** until `02` §7.4 adds the four stores, so the gap surfaces as a red test rather than a silent hole. **Needs a decision by `02`'s owner** — add the four stores to the `=hashed` list, or state why a store the sim reads every tick is deliberately outside the hash domain.
11. **Hand-off to `02` §12.1 — the `Sim total` rounding (not this document's to edit).** `13` §2.1 now states its binding sim cap as `PERF_SIM_BUDGET_MS = 5.45` and shows the derivation from `02` §12.1's fifteen rows (the fourteen bounded rows sum to 5.40; the `<0.05` `Upgrades` row rounds up to 0.05). `02` §12.1's printed `Sim total` reads `≤ 5.5 ms`, i.e. 5.45 rounded again to one decimal. `02` owns that table; this document only measures the cap `13` sets. `[DEFAULT — OPEN-QUESTIONS]` the A5 gate asserts `≤ PERF_SIM_BUDGET_MS`, so it tracks whichever value `13` and `02` settle on. **Needs a decision by `02`'s owner** — print `≤ 5.45 ms` (agreeing with the rows), or keep `≤ 5.5 ms` and say the extra 0.05 is intentional slack.
12. **The `window.__horden` surface gains a sixth member — `renderStats()` — amended by §15.3.** §8 declares **five** members and §Deferred item 5 records that count as settled. §15.3's perf-counter gate needs `renderer.info.render.calls`/`.triangles` (`13` §11.1) to cross the page boundary, and the layer rules (§10) forbid the spec importing `render` directly, so the counter view is exposed on the same dev-guarded surface. The surface is therefore **six** members, not five: `uiState/phase/dispatchSelection/isRunning/saved/renderStats`. `[DEFAULT — OPEN-QUESTIONS]` six members, same dev guard, same compile-out. **Needs a decision** only if `13`'s owner prefers the counters be surfaced through `uiState()` instead of their own member — the capability is required either way, since without it gates A7/A8 of `13` §12 cannot be read from Playwright. **§8's prose and §Deferred item 5's count are corrected by this item, not by editing §8 in place**; the author of the next `14` change should fold both corrections in and retire this tombstone.
13. **Hand-off to `13` §12 — the A1–A4 timing gates are not CI-assertable on the pinned browser (not this document's to edit).** §15.2 records the measured renderer on the pinned build as SwiftShader, a **software** rasteriser. `renderer.info` **counters** (A7, A8) are CPU-side and therefore identical under SwiftShader; **timings** (A1–A4, frame rate and frame-time percentiles) measure SwiftShader's CPU speed, not `13` §1.2's target machine class. Asserting A1–A4 on this pin would be a **fake gate** (AGENTS.md §5): it fails on a correct build under CI load and passes on a broken one. `13` §12 owns those gates and this document does not edit it. `[DEFAULT — OPEN-QUESTIONS]` §15.3 asserts A7/A8 only on the pinned browser; A1–A4 are asserted on the target machine class, not in CI. **Needs a decision by `13`'s owner** — annotate A1–A4 in `13` §12 as target-hardware gates that CI does not enforce, or name an alternative CI-observable proxy. **The risk of leaving it undecided is that §12's stage 6 and stage 8 rows already claim A1–A4 are enforced there**, which is true only on hardware this document cannot verify.
14. **Where `artifacts/browser/` lives, and whether it is retained.** §15.5 requires named artifacts under `artifacts/browser/` for the browser half of `AGENTS.md` §6. `[DEFAULT — OPEN-QUESTIONS]` build output, attached to the CI run and the phase-exit report, not committed. **Needs a decision** if the owner wants a committed per-milestone evidence trail (the alternative is committing the PNGs under `docs/evidence/M<n>/`). **The one thing not open** is that the path is stable and the file exists — a phase-exit report citing a path with no file behind it is the verification `AGENTS.md` §6 forbids.
15. **The M2–M5 browser requirement is a coordinator/owner decision, flagged and not invented — plus two hand-offs. ** `[DECISION NEEDED — COORDINATOR/OWNER]` `15` §3.1 as amended gives M2–M5 a browser surface (the §11.3 feel-check harness) and `15` §11.3.5's hand-off asks this document to decide **two things** it names. This document has taken the **minimal, honest** position and flagged the rest; it has **not** invented a gate (`AGENTS.md` §6 — a gate that was never specified is not this document's to fabricate):
    - **Taken (minimal default).** §§15.5's M2–M5 row is **capture-only and owner-accepted**: the named artifact is `15` §11.5's for that milestone, the harness is a **lab and not a game**, and there is **no Playwright assertion**. The row **cannot** keep §15.4's vacuity control, and §15.4's own text says so structurally — its controls are "every spec fails on a blank page", and a capture-only row is not a spec; §15.4 is written to cover the rows that carry specs. Stating that plainly beats a control that appears to cover a row it does not.
    - **Not taken — needs the coordinator/owner.** Whether **"the §11.5 capture exists and is non-empty" is a machine-checkable precondition of M2–M5 being called done**, or whether the capture is required only at the milestone's `15` §5 exit review. The first is the stricter and the one this document would default to if pressed, but it **changes an exit gate**, and a gate change is the owner's call, not a `14` edit made quietly. `15` §11.3.2 point 4 is explicit that *the harness is not a gate* and that nothing in M2's exit gate becomes conditional on it, which is why this is a decision rather than a derivation.
    - **What must not happen**, in §11.3.5's words: *"a machine gate invented to fill the row"* — a Playwright spec asserting the harness booted would pass while the thing being judged was unreadable, i.e. a fake gate by AGENTS.md §5.
    - **Hand-off to `15`'s owner (S-5's other half).** `15` §11.5's M7 row and its §5 M7 text both read **"five §8 scenarios, five PNGs"**. `14` §8 declares **six** scenarios and §15.5's M7 row now requires **six** PNGs (measured, and corrected in place this change). `15` owns its own text and this document does not edit it (`AGENTS.md` §1) — but the two documents now disagree on a **count**, which is the same defect class §15.6's note records. **`15`'s owner should re-derive the number from `14` §8's row count and correct both occurrences.**
    - **Hand-off to `18`'s owner.** `18-milestone-review.md` §M2's "Surface" cell reads *"Headless (browser evidence does not apply — `14` §15.5/§15.6)"* and its §711 note relays the pre-correction position. With §15.6's boundary now **M1 alone**, that cell's **cited premise is gone** — M2's browser evidence does not "not apply", it is capture-only. `18` owns that table and this document does not edit it.
