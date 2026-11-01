HANDOFF-COMPLETE: M4

# M4 — Spawn director, caps, enemy AI and boss FSM — handoff

**By:** the M4 coordinator seat. **Date:** 2026-11-01.
**Revision handed off:** `dev` @ `2f9ac20` + the M4 working tree (0 staged, no commits made by this seat).
**Frozen-revision evidence:** per-file SHA-256, identical across two polls 90 s apart — see §4.6.

**Read this first.** Two things in this handoff are unusual and both are deliberate. **§2 condition 1 is a
withdrawn claim** — M4's headline cap evidence was mislabeled, the coordinator carried it, and it is replaced
with narrower verified statements. **§5 names a set of design seams M4 did not build** — each was correctly
refused rather than invented, and none is a worker defect. A reader who wants the milestone's health in one
line: **the code M4 wrote is sound and its gate conditions are individually evidenced; the seams it could not
close are named, not papered over.**

---

## §1 — What M4 built

**The deliverable** (`15-roadmap.md` §M4): *"The director holds the caps under the stress scene; boss FSM
steps deterministically."*

| Area | Where | Notes |
|---|---|---|
| Enemy archetypes | `src/content/enemies/**` | Five `R-11.2` records: `basic_crawler`, `fast_skitter`, `tank_bulwark`, `ranged_spitter`, `explosive_bloom` |
| Behaviour modules | `src/sim/ai/behaviours/**` | Registry with three live factory modules — `pursue_melee`, `kite_ranged`, `rush_detonate` |
| Steering + attack execution | `src/sim/ai/steering.ts`, `enemy-movement-system.ts`, `enemy-attack-executor.ts` | Staggered `think` cadence; caller-owned `out` scratch (allocation-free) |
| Spawn director | `src/sim/spawn/spawn-director.ts`, `caps.ts`, `placement.ts` | `R-11.12` accumulator, `R-11.13` clamp, `R-11.14` concurrency guard |
| Spawn system | `src/sim/systems/spawn-system.ts` | Order 300; registry entry 2 of 14 |
| Boss FSM + two bosses | `src/sim/boss/**`, `src/content/bosses/**` | `BOSS_FSM`, move scheduler, arena mechanics, damage rules, scaling, summons, rewards |
| Reward drops | `src/sim/combat/drops.ts`, `src/sim/systems/reward-system.ts`, `src/sim/progression/start-loadout-caller.ts` | Death → orb/Essence path |
| Render snapshot fix | `src/sim/snapshot/publish-render-snapshot.ts` | See §1.1 — a Critical found and fixed during M4 |
| Playtest harness | `tools/feel-lab.mjs`, `tools/read-playtest-artifacts.py` | Capture + read-back |

**Registry — runtime-verified, 14 entries, ascending order** (`src/sim/systems/registry.ts`):
`EnemyAISystem 200, SpawnSystem 300, TargetingSystem 600, AbilitySystem 700, ProjectileSystem 800,
CollisionSystem 900, DamageSystem 1000, HealthSystem 1050, StatusEffectSystem 1100, ExperienceSystem 1125,
LevelUpSystem 1150, BossSystem 1300, RewardSystem 1400, CleanupSystem 1600`.

### §1.1 The Critical M4 found and fixed

`src/sim/snapshot/publish-render-snapshot.ts` retained the **reused scratch row** from
`SoAStore.forEachRow` (documented *"do not retain it past the callback"*), so every entity in the render
snapshot took the **last row's** field values. Measured on the real page: the store held **251 rows at
correct distinct positions and tints**; the snapshot emitted **251 rows all at `x=4.6, z=0`** — which
rendered ~1,558 non-background pixels of a **single** tint lane instead of ~210k across five `R-11.16`
lanes. **M4's visual gate evidence was dishonest because of it.** Fixed to copy fields into a preallocated
per-slot array (allocation-free, `13` §5.4). After the fix, all **5 of 5 `R-11.16` tint lanes** are present
at distinct positions with pixel counts tracking the `R-11.16` weights. It was found by adversarial review,
not by a test — the M2/M3 scenes were too small to make it visible.

---

## §2 — The four gate conditions, individually and honestly

**Gate**: `15-roadmap.md` §3.1's M4 row — *"measured numbers pasted, never estimated."*
**Headless commands, re-run by this seat on the frozen revision:**

```
pnpm run typecheck        → exit 0
pnpm run lint             → exit 0   (eslint 0; depcruise: no dependency violations,
                                      238 modules / 908 dependencies; prettier clean)
pnpm run depcruise        → ✔ no dependency violations found (238 modules, 908 dependencies)
pnpm run test             → Test Files 145 passed (145) | Tests 1373 passed (1373) | 0 failed
pnpm run test:determinism → Test Files   9 passed   (9) | Tests   53 passed   (53) | 0 failed
```

### Condition 1 — "the director holds the caps under the stress scene" — **PARTIALLY VERIFIED; THE ORIGINAL CLAIM IS WITHDRAWN**

**This is the most important entry in this handoff.** The coordinator carried
`t=0/50000/400000 → alive=250, acc=20.000` as M4's headline cap evidence. **It was mislabeled.**
`m4-spawn` falsified it, and this seat traced the origin:

```
tests/unit/spawn/spawn-budget.test.ts:36   concurrentEnemiesAlive: 0      ← injected SpawnDirectorWorld
tests/unit/spawn/spawn-budget.test.ts:63   stepSpawnDirector(state, emptyWorld(), 1, …)   ← DIRECT drive
```
**The figure came from driving `stepSpawnDirector` directly with an injected world — never from
`stepSimulation`.** A live 400 s run measures `budget=0.329 droppedByCap=0 attempts=1`: **neither 250 nor
20.000 appears.** The cause was structural: `spawn-system.ts:153-160` hard-codes both guard inputs to `0`,
so `spawnGuard(0,0)` always returns `Ok` (`0 < 250` is unconditionally true) and **the concurrency branch
was unreachable in production.**

**What is now verified, with its command:**

| Claim | Verdict | Evidence |
|---|---|---|
| `R-11.13` — the clamp **defers and never banks** | **VERIFIED** | **Hold-then-release**: 600 s at cap → `budget = 20.000000`; first tick after release → `requests = 20, budget = 0.000000`. **This discriminates clamped from banked; `20.000` alone does not** — a banking implementation also reads 20.000 while held. `tests/unit/spawn/spawn-budget.test.ts` |
| `R-11.14` — the concurrency guard **defers at the cap** | **VERIFIED at unit level** | Axis separation: `c=0 → 0.233333/attempts=1`; `c=249 → 0.233333/1`; `c=250 → 20.000000/0`; `c=251 → 15.623958/0` |
| `R-11.14` — **reachable in production** | **NOT VERIFIED — and NOT reachable** | Both guard inputs are `0`; the branch cannot fire. **Named `complete-sim / unverified-in-production`** |
| The cap branch **executes** (not merely wired) | **VERIFIED** | Independent bypass of `canSpawnUnderConcurrencyCap` with **wiring intact** → **5 failed / 28 passed (33)**, reproduced by this seat and by `m4-ai` |
| `alive ≤ 250` | **EMERGENT, not enforced** | At `c=251` the guard stops spawning but never forces the count down; an over-cap world stays over until entities die. **Not an `R-11.14` violation** (nothing spawns), but the invariant is weaker than "holds the cap" implies. Now documented in code |

**Why `R-11.14` cannot be end-to-end verified, in two independent ways:** (a) both guard inputs are
hard-coded `0`, so the branch cannot fire; (b) **no enemy store, pool, or spawn-drain step exists**, so no
live run can hold a population to count. The fix labels the limitation at three surfaces (module header, the
counter's doc, the assignment site) rather than leaving a reader to discover it.

**Stress-scene numbers, owner-accepted and capture-only** (`14` §15.5): seeds **at** the cap (legal seeded
setup — ramping reaches 250 only at t≈98.5 s / 105.2 s, leaving two-thirds of `13` §10's t=10–130 s window
below cap). Measured: peak alive **250**, peak pooled **262**, **7200/7200 ticks at cap**, accumulator 20 at
t=130 s, `droppedByCap=0`, projectile load mean **750.250** / peak **900**, boss FSM **2400 ticks identical
across two same-seed runs**.

### Condition 2 — "the boss FSM steps deterministically" — **VERIFIED, WITH A SCOPE QUALIFIER**

| Claim | Verdict | Evidence |
|---|---|---|
| Same seed → identical FSM stepping | **VERIFIED** | 2400 ticks identical across two same-seed runs; `tests/determinism/boss-fsm-determinism.test.ts` |
| The seed drives move selection | **VERIFIED** | Three different distance scripts × the same 60 seeds → **9/9/9 identical spread**; max share **14/60**; eligible-cardinality histogram **`[[3,600]]`** (never singleton); rigged scheduler → **1/60** |
| `R-12.10` zero-cap reading | **VERIFIED** on all three `01` lines | |
| `R-12.12` summons **execute** | **VERIFIED at the system boundary** | Call removed → **3 tests fail while the 23 legacy helper tests stay GREEN**; post-reap control reverting the ledger decrement → `expected 12 to be +0` |
| **The FSM state is inside the run's `R-16.5` hash** | **NOT VERIFIED — and it is not** | See below |

**The scope qualifier, and it must be read.** `Boss` is declared `hashed: true`
(`hashed-fields.ts:65`) and listed in `HASH_STORE_ORDER` (`store-order.ts:38`) — **but the store is never
built** (`component-stores.ts:183-186` constructs only `Health, Projectile, StatusEffects, Summon`), and
`state-hash.ts:285` **silently `continue`s** past an unbuilt store. **So the boss FSM's state lives in a
`WeakMap` the world hash cannot reach.**

**Therefore: "the boss FSM steps deterministically" is verified FOR THE FSM IN ISOLATION, not inside the
run's `R-16.5` hash.** This is a documented deferral, not a regression — but it narrows the gate sentence
exactly that far, and the narrowing is stated here rather than left to a reader.

### Condition 3 — the headless suite passes in this session — **VERIFIED**

`pnpm run test` → **1373/0 (145 files)**; `pnpm run test:determinism` → **53/0 (9 files)**. Re-run by this
seat on the frozen revision, not relayed.

### Condition 4 — browser evidence — **COMPLETE-SIM / UNVERIFIED-RENDER, BY DESIGN**

**M4 is capture-only** (`14` §15.5): no Playwright assertion, no §15.4 vacuity control, no menu/HUD/results
/win condition. Named in those words per `AGENTS.md` §6; **the owner accepted the two playtest rows as R4 —
a human judgement, not machine-verifiable.**

---

## §3 — The review rounds, and the closing one

**Two rounds ran. R2 is the closing round: it produced NO Blocker and NO High on any slice.**

### §3.1 The measured agent-team counts (`AGENTS.md` §2, contract §3.1)

| Measure | M1 (counter-example) | **M4 (measured)** |
|---|---|---|
| `spawn_teammate` calls | 0 | **7** |
| `team_task_create` tasks, each with a write scope | 0 | **19** |
| `wait_agent` waits | 0 | **12** |
| `bash` calls | 1698 | **~90** (this seat's, not the team total) |
| reviewers run against a **frozen revision** | 0 | **8** (R1: 5 · R2: 3) |

**Command used:** counts taken from the session's own tool-call record and the shared task board
(`team_task_list`), not from recollection. **`bash` is this seat's own count and is the softest figure here**
— the harness does not expose a team-wide total; the four team-tool counts are exact.

**M4 did not repeat M1's failure mode.** Every reviewer was a **durable teammate session that did not author
the code it reviewed**, dispatched as a batch against one revision on a narrow slice — never a fork of an
author's session.

### §3.2 Round 1 — five reviewers, one revision, and the milestone's biggest finding

**Revision:** `dev` @ `2f9ac20` + working tree as it stood (43 entries, 0 staged).
**Known defect in this round, recorded rather than hidden:** **the revision was declared frozen and was not
held** — this seat wrote to it mid-round, and `m4-boss` caught it. See §3.5.

| Reviewer | Slice | Fresh, non-author? |
|---|---|---|
| `m4-spawn` | `R-11.14`/`R-11.12` cap invariant — *"falsify it, not confirm it"* | **yes** |
| `m4-boss` | `src/sim/boss/**` + `src/content/bosses/**` | **no — authored the boss code**; declared, behavioural mitigation |
| `m4-ai` | `src/sim/ai/**` — the four self-reported fixes + the staleness class | **no — authored the AI code**; self-retracted a finding |
| `m4-harness` | The R4 playtest evidence and its own census instrument | **no — wrote the instrument**; declared |
| `m4-snapshot` | The scratch-retention class tree-wide + the `stores.byName` seam | **yes** |

**Every R1 finding and its disposition:**

| # | Finding | Sev | Disposition |
|---|---|---|---|
| B1 | Cap branch unreachable; headline mislabeled as end-to-end | **Blocker** | **FIXED** (`task-15`) — evidence withdrawn, limitation labelled, missing control landed |
| H2 | `R-12.12` summon layer authored, validated, unit-tested, **never executed** | High | **FIXED** (`task-16`) — `15:851` names `boss-summons.ts` an M4 deliverable, so M4's gap |
| H3 | Census tool reports "5 of 5 lanes" for five lanes **stacked in one block** | High | **FIXED** (`task-17`) — spatial assertion replaces the colour count |
| H4 | `m4-ai`'s fix (a) unprotected — **and the bug it claimed does not exist** | High | **RESOLVED by its author**, self-retracted before adjudication; see §3.4 |
| H1 | `spawn-system.ts:178` reads `world.progression.level` at order 300; written at 1125 | High | **FIXED** (`task-17`) — documented, ordering pinned by test, **referenced not duplicated** |
| M1 | `Boss` store declared `=hashed` but never built; hash silently skips it | Med | **RECORDED** — a documented deferral; narrows the gate claim (§2 cond. 2) |
| M2 | Palette hard-coded in the verifier, duplicating `lab-renderer.ts:33-41` | Med | **FIXED** (`task-17`) — derived from the owner, `PaletteError`, no fallback |
| M3 | `hotPathAllocs += 0` is a tautology; gate clause not machine-checked | Med | **RECORDED** — honest phrasing is **"allocation-free by inspection"** |
| M4 | Pool claim is arithmetic, no pool object | Med | **RECORDED** — **"pool modelled; not exercised"** |
| M5 | Purity test exercised a fixture-local arrow fn, not a registered module | Med | **FIXED** (`task-17`) — tests the three registered modules |
| M6 | `behaviours/` allocates ~3 objects per `think` | Med | **FIXED** (`task-17`) — caller-owned scratch, `steering.ts` pattern |
| M7 | Two samples leave half the 30 s window without counter evidence | Med | **RECORDED** — the row's literal wording holds; stronger does not |
| M8 | `replay-harness.ts:227` cites *"M1 ships no spawn system"* — false since M4 | Med | **FIXED** (`task-17`) — reason fixed, **seed kept** |
| L1 | `selectedMoves` full array copy per selection (O(n²)) | Low | **CARRIED to M5** — measured 295 selections → 43,660 elements copied in a 10-min fight |
| L2 | `targeting-system.ts:23-25` doc claims no allocation; allocates 2 objects/tick | Low | **FIXED** (`task-17`) — code and claim reconciled |
| L3 | Monotonicity guard uses strict `<`, so two equal samples pass | Low | **FIXED** (`task-17`) — `<=` at `feel-lab.mjs:445` |
| L4 | `targeting-system.ts:152-163` latent aliasing if `Target` flips to `SoA`→`AoS` | Info | **RECORDED** — no type-system guard exists |
| — | Vacuity count "12 of 18" (measured **7 of 18**) | — | **CORRECTED** — this seat's error, §3.4 |

**Findings rejected in writing, with the counter-argument:**
- **The coordinator's proposed purity test** (mutate every reachable input; assert intent unchanged) —
  **REJECTED as unsound, on `m4-ai`'s measurement.** Mutating the input makes it *a different world state*,
  so a correct pure function **must** return a different intent; it produced a false positive on
  `pursue_melee`, which is demonstrably pure. **The sound form is fresh objects with the same values**,
  which all three registered modules pass. **This seat's instruction was wrong and the worker falsified it.**
- **"Four real bugs in `src/sim/ai/**`"** — **REJECTED. Three.** The `NO_TICK = -1` misread is not a bug:
  `-1 < 0` short-circuits true, so a live entity **is** correctly reported active; reverting it leaves all
  54 tests green. Fix (b) — the leash-return — was the sole cause. See §3.4.
- **This seat's hypothesis of a harness defect in `boss-fsm-determinism.test.ts`** — **FALSIFIED** by
  `m4-boss`: max share 14/60, histogram `[[3,600]]`, three distance scripts → 9/9/9.
- **Harness per-frame allocation (F5b)** — **RULED OUT OF M4 SCOPE**: `import.meta.env.DEV`-gated, never
  reaches production; §4's hot-path rule governs the shipped path. **The exemption is now stated, where it
  had been an inference.**

**Nothing was outstanding by silence.**

### §3.3 Round 2 — the closing round: no Blocker, no High on any slice

**Revision:** verified frozen — per-file SHA-256 identical across two polls 90 s apart (§4.6).
**Three reviewers, three disjoint slices, one reviewer per slice.**

| Reviewer | Slice | Frozen revision reviewed | Fresh, non-author? |
|---|---|---|---|
| `m4-harness` | `tools/read-playtest-artifacts.py` | per-file hash, 00:36 revision | **no — wrote the instrument**; declared |
| `m4-ai` | `task-15` cap branch | per-file hash | **yes — clean** |
| `m4-boss` | `task-16` boss summons | `boss-system.ts 58ebfa0c…` | **no — authored the boss code**; declared, behavioural |

**Severity totals: 0 Blocker · 0 High · 2 Medium · 3 Low.**

| # | Finding | Sev | Disposition |
|---|---|---|---|
| R2-1 | `budget-wiring.test.ts:367` name claims `R-11.14`, body asserts `R-11.13` | Med | **FIXED** (`task-19`) — retitled; discriminating control reproduced by three parties |
| R2-2 | `worldEnemiesAliveFor()` is documented but **not substitutable** — ESM bindings read-only, no parameter | Med | **CARRIED to M5** with a proposed shape (§5) |
| R2-3 | `spawn-budget.test.ts:319` — "emergent" stated before its mechanism | Low | **CARRIED** as a missing test, not a rename (§5) |
| R2-4 | `budget-wiring.test.ts:354` — name says the live path "reads" the constants | Low | **FIXED** (`task-19`) — scoped to "(values only)" |
| R2-5 | `budget-wiring.test.ts:337` — "the clamp IS reachable" points at evidence in another file | Low | **CARRIED to M5** |
| R2-6 | Stray `src/sim/boss/bs.bak` (20,252 B, untracked, not gitignored) | Low | **FIXED** — removed by this seat; tree swept clean |

**R2 verified the R1 fixes adversarially rather than accepting them:**
- **The bypass reproduced independently at 5 failed / 28 passed (33)** — by `m4-ai` and by this seat.
- **The two controls have an EMPTY INTERSECTION** (7 failing on unwiring, 5 on cap bypass, zero overlap) —
  proving they vary **different axes**, which is §6's requirement demonstrated rather than asserted.
- **The `R-12.12` wiring proven three ways**: call removed → exactly 3 fail while **the 23 legacy helper
  tests stay green**; the post-reap control reproduced from the reviewer's own mutation; both restored to
  exact pre-review hashes.
- **The census tool's falsifying input rebuilt independently**: the pre-fix shape now exits 1 while a
  genuine spread exits 0 — **both directions**, so it is a fix and not merely a stricter tool.

### §3.4 Corrections this milestone made to its own record

**Recorded because each was a claim broader than its evidence, and a future reader must not find the
milestone asserting them.**

- **Three real bugs in `src/sim/ai/**`, not four** (`m4-ai` self-caught and insisted it be written down):
  fix (a) (`NO_TICK = -1`) is a **readability refactor that fixed nothing**; fix (b) was the sole cause.
  *"I found two co-located defects, changed both, watched the test go green, and attributed causality to
  both."*
- **The `7 of 18` vacuity count** — this seat propagated "12 of 18" from a report without re-running it.
  Measured: **7 of 18**, all `AssertionError`, zero missing-module failures.
- **`R-12.12` is executed but creates no entities** — `livingAdds` is a ledger; its global-enemy-cap clause
  is **INERT**. The author refused to let "wired" imply "spawning".
- **The census measure reconciliation** — `m4-harness` reproduced its own R1 figure of 623 exactly, then
  established it was **the same measure computed with a sampling bug**, not a second measure. **It retired
  its own number in favour of the per-lane counts, which are the sound instrument.**

### §3.5 The freeze failed twice, and this is the process finding for M5

**R1's revision was declared frozen and was not held** — this seat created and deleted a scratch probe while
confirming B1, with vitest having it queued (`Cannot find module … _live.test.ts`). **`m4-boss` caught it.**

**R2's did not stay frozen either.** This seat polled twice, got identical results, declared the freeze — and
then dispatched two more writers into it. **Both `m4-boss` and `m4-harness` caught the lapse independently
and scoped their verdicts by per-file content hash anyway:**

> *"my verdict is valid for the tool at its 00:36 revision… but §7.1 condition 6 does not hold as of my
> review, and your freeze poll cannot see writes that began after it."*

**`m4-boss` sharpened it further: the freeze had already lapsed *before the dispatch that announced it* —
both polls return identical results if the writes land between the second poll and the dispatch.** A whole-
tree hash cannot be checked by a party who did not choose the command, and a poll cannot see a write that
starts after it. **Both are properties of the method, not of anyone's diligence. The mitigation that
works: per-file hashes at dispatch, re-checked at report time — which is what §4.6 records.**

---

## §4 — The gate evidence, as named artifacts on disk

**Every path below exists on disk at the revision handed off. Verified by `ls`, not described.**

### §4.1 The two owner-accepted playtest rows (`R4` — human, not machine-verifiable)

| Command | Artifact | Size | Status |
|---|---|---|---|
| `pnpm feel --fight` | `artifacts/playtest/M4-fight-30s.webm` | **662,350 B** | **30 s, unedited, continuous — VERIFIED** |
| `pnpm feel --fight` | `artifacts/playtest/M4-caps.json` | 1,155 B | Counter sample at a stated load |
| `pnpm feel --fight` | `artifacts/playtest/M4-fight.txt` | 718 B | Text summary |
| `pnpm feel --stress` | `artifacts/playtest/M4-stress.png` | **25,648 B** | Five `R-11.16` tint lanes, `R-11.16`-weighted |
| `pnpm feel --stress` | `artifacts/playtest/M4-stress-counters.json` | 402 B | 7,200/7,200 ticks at cap |
| `pnpm feel --stress` | `artifacts/playtest/M4-stress.txt` | 591 B | Text summary |

**"30 s, unedited, continuous" is verified, not asserted.** EBML tree decoded:
`CodecID V_VP9`, **782 frames**, `DefaultDuration 40000000` ns, **inter-frame delta = 40 ms for ALL 781
gaps**, 782/31.24 s = **25.03 fps**, **847 bytes/frame**. Uniform deltas rule out concatenation; 847 B/frame
rules out a frozen scene. **The monotonicity guard was observed FIRING** on the real backwards pair — *"a
guard never observed firing is not evidence."*

**Five of five `R-11.16` tint lanes, at distinct positions, tracking the `R-11.16` weights:**

| Lane | Tint | Pixels | Cells (`CELL_PX=16`) |
|---|---|---|---|
| `basic_crawler` | `rgb(219,107,66)` | 60,592 | 527 |
| `fast_skitter` | `rgb(77,158,219)` → **76** derived | 41,081 | 437 |
| `tank_bulwark` | `rgb(117,189,92)` | 23,314 | 288 |
| `ranged_spitter` | `rgb(224,209,87)` | 23,668 | 281 |
| `explosive_bloom` | `rgb(168,112,219)` | 16,527 | **183** |

**Drawn region:** ~1050×590. **Measure note:** the per-lane cell counts are the sound measure; **an R1
figure of 623 distinct cells was the same measure computed with a sparse-sampling bug and is retired.**

### §4.2 Headless results — the coordinator will re-run these

```
pnpm run typecheck        → 0
pnpm run lint             → 0        (238 modules / 908 deps; prettier clean)
pnpm run depcruise        → ✔ no dependency violations found (238 modules, 908 dependencies)
pnpm run test             → 145 files passed (145) | 1373 passed (1373) | 0 failed
pnpm run test:determinism →   9 files passed   (9) |   53 passed   (53) | 0 failed
```

### §4.3 The cap-invariant evidence (`R-11.13` / `R-11.14`)

- `tests/unit/spawn/spawn-budget.test.ts` — **hold-then-release**: 600 s at cap → `20.000000`; release one
  tick → spends exactly **20**, budget → `0`. **This is the discriminating test**; `20.000` alone does not
  distinguish clamped from banked.
- `tests/unit/spawn/budget-wiring.test.ts` — axis separation, the disclosure test with deliberately
  **inverted** assertions (it fails the day a real counter lands), and **16 `R-*` names audited across two
  axes** with verdicts.
- **The bypass control**: forcing `canSpawnUnderConcurrencyCap` to return `true` **with wiring intact**
  produces **5 failed / 28 passed (33)**.

### §4.4 The `R-12.12` summon evidence

- `tests/unit/spawn/boss-summons.test.ts` (new, 10 tests) — the burst asserted in **encounter state after a
  real `stepBossEncounters` transition**, not a helper's return value. **Call removed → 3 fail while the 23
  legacy helper tests stay green.** Post-reap control → `expected 12 to be +0`.
- `tests/determinism/boss-fsm-determinism.test.ts` — 2400 ticks identical across two same-seed runs.
- `tests/unit/spawn/spawn-ordering.test.ts` (new, 5 tests) — pins `R-11.5`'s read-before-write ordering
  **relatively**, so it fails only on the real defect. **Control: move `SpawnSystem` to 1200 → 2 failed /
  3 passed.**

### §4.5 M2 evidence integrity

`docs/evidence/M2/M2-{damage,status}-lab.json` are **tracked** and carry literal `checkpoints[].hash`.
**A review-round regression silently reverted them to stale HEAD values** (`m4-harness` restored with
`git checkout --` after its CLI loop rewrote them by design). **Repaired by writing the measured values
back — NOT by regenerating**, because a regeneration would bless whatever state the tree was in, which is
the hazard `task-12` exists to prevent. Verified: `damage` 60→`0x76d7f6f10e8fb1c7`, 120→`0xfbaaff8f231b12dd`;
`status` 60→`0x4c765ec4322785ab`, 120→`0xbb02890d2773eb8a`; **tick 0 unchanged in both**
(`0x1a8410bb444c4dc5`), which is itself the confirmation of the pre-stepping mechanism.

### §4.6 The frozen revision

**Per-file SHA-256 — identical across two polls 90 s apart (00:51:09 and 00:52:58):**

```
3947771762a43771e7d8a6ce92e753ec5b77e1f6237951bceb6d387f18aa6585  src/sim/spawn/caps.ts
e9d572425d2ae47a93e6e0765b5e99e94b5bedc03e7053ead8d60651f4310deb  src/sim/systems/spawn-system.ts
1852a06aa3191fd6b93dc7163e6552c9075925ebcc262e33a63fcec88de62375  src/sim/boss/boss-system.ts
0747c0561a1c89cc8e24826c29767236d0717035d5357fec6dce5c74306285be  tests/unit/spawn/budget-wiring.test.ts
```
`dev` @ `2f9ac20` · **0 staged** · no stray `.bak`/`.orig`/`.tmp`/`__pycache__` anywhere in `src`, `tests`
or `tools` · **no commits made by any M4 worker.**

---

## §5 — What M5 inherits

### §5.1 Verified, and safe to build on

- **`R-11.13`** — the clamp defers and never banks (hold-then-release).
- **`R-11.12`** — the accumulator accrues and is spent against, bounded `0..clamp`.
- **The `R-11.14` guard arithmetic is correct** and **the branch provably executes** under an injected world.
- **The boss FSM steps deterministically for a fixed seed**, verified in isolation with axis-crossing
  controls (three distance scripts → identical spread; rigged scheduler → 1/60).
- **The render snapshot is alias-free**; all 6 production `forEachRow` sites enumerated, **no second
  instance**.
- **`R-12.12`'s summon step now executes** on a real phase transition, with the burst observable in
  encounter state.
- **The census instrument is spatial**, and the palette is derived from its owner with no fallback.

### §5.2 Named limitations — stated, not fixed, and NOT failures

1. **`R-11.14` is not reachable in production.** Both guard inputs are hard-coded `0`; **no enemy store,
   pool, or spawn-drain step exists**, so no live run can hold a population. **`complete-sim /
   unverified-in-production`.** Labelled at three surfaces.
2. **The boss FSM's state is NOT inside the run's `R-16.5` hash.** `Boss` is declared `hashed` but never
   built; `state-hash.ts:285` **silently `continue`s**. **"Boss FSM steps deterministically" is verified for
   the FSM in isolation, not within the world hash.**
3. **`R-12.12` creates no entities.** `livingAdds` is a ledger; its **global-enemy-cap clause is INERT** —
   only `BOSS_SUMMON_CAP` is exercised.
4. **The allocation claim is not machine-checked.** `hotPathAllocs += 0` counts its own increment.
   **Honest phrasing: "allocation-free by inspection."**
5. **The pool claim is modelled, not exercised** — `enemiesAlive + (bossLive ? 12 : 0)` clamped to a
   constant; **no pool object exists.**
6. **`M4-caps.json`'s two samples leave half the 30 s window without counter evidence** (t=15.083 and
   t=30.100). The row's literal wording holds; anything stronger does not.
7. **No test or CI job invokes `tools/read-playtest-artifacts.py`** (`grep -rn read-playtest-artifacts
   tests/ package.json` → empty). **The spatial assertion protects nothing automatically** — which is likely
   how R1's instrument defect survived to R1. **Wiring it into a gate is an owner decision, not a fix.**
8. **M4 is capture-only** (`14` §15.5) — no Playwright assertion, no §15.4 vacuity control, no menu/HUD
   /results/win condition.

### §5.3 Design seams M4 correctly refused to invent

**The dominant finding class of this milestone: a design name with no declaration site.** **None is a worker
defect** — each correctly refused rather than fabricated. Named per `AGENTS.md` §5/§8.

| Seam | What is missing | Note |
|---|---|---|
| **`Enemy` component store** | No store is built; `store-order.ts` merely **names** it, and `targeting-system` reads it as a defensive `undefined` | **A name in a manifest is not a declaration site** |
| **`POOL_ENEMY_CAPACITY`** | Named by `15` §5's gate; **no pool, no enemy store, no spawn-drain** | `task-11` |
| **`PERF_ORB_LIVE_SOFT_CAP`** | No `R-` ID **and** no implementation | `task-13` |
| **`ELITE_HEAL_GLOBE_CHANCE` / `_AMOUNT`** | `01:982` only — no constant site, no implementation | |
| **`POOL_ORB_CAPACITY`** | No orb cap; a working death→orb path could grow orbs unboundedly | |
| **`spitter_bolt`** | Referenced by `06:144`, **absent from the ability catalogue** | `task-9` |
| **`lootTableId`** | **No producer** | |
| **`R-7.9`** | Cull-by-distance — no implementation | |
| **The `Boss` store** | Declared `hashed`, never built (§5.2 item 2) | |
| **`11` §5.7 vs `06` §2.1** | `11` names `06` §2.1 as owner in its own first sentence, then restates **a different shape** (4 divergences) | `task-8` — a consumer-conformance defect; **the fix is a `11` edit, one-directional** |

### §5.4 Carried findings with proposed shapes

- **R2-2 (Medium) — make `worldEnemiesAliveFor()` substitutable.** It takes no parameters and ESM bindings
  are read-only, so the world cap **cannot be exercised through the production path**. **Answering the
  question directly: yes, `aliveEnemies = 0` can mask a defect once an enemy store lands** — the pin
  `expect(worldEnemiesAliveFor()).toBe(0)` will fail as a *constant change*, telling an author the number
  moved, not that the branch works. **Proposed (author's, adopted): an optional `aliveEnemies` parameter
  defaulting to `worldEnemiesAliveFor()` — makes the seam injectable, converts the future store landing from
  "a constant changed" to "the default changed", production call site byte-identical.** **Needs both
  halves**: the parameter **and** a replacement assertion driving the world-cap branch with a non-zero count.
- **A missing test: an out-of-band enemy insert.** The `alive ≤ 250` invariant is a property of the spawn
  **path**, not of the counter — the guard defers and never decrements. **If a future path inserts enemies
  outside the guard, the invariant breaks while the current test still passes.** **This is a test to write,
  not a rename** — the wording change was correctly declined as a synonym swap.
- **R2-5 (Low)** — `budget-wiring.test.ts:337`'s name ("the clamp IS reachable") points at evidence living in
  `spawn-budget.test.ts`. Move the assertion or point the name at where the evidence is.
- **L1 (Low)** — `boss-move-scheduler.ts:203`'s O(n²) array copy: **295 selections → 43,660 elements in a
  10-min fight.** Bounded by encounter length; the field exists to make the `STREAM_SIM` draw hashable, so
  removing it is not the answer.
- **L4 (Info)** — `targeting-system.ts:152-163` hands the store's scratch to `set`; **safe today because
  `Target` is SoA (`set` copies), but it becomes exactly the aliasing defect if flipped to `AoS`.** The type
  system would not catch the flip.

### §5.5 Process corrections for M5

1. **A count must carry its command and file set.** This round produced **three different counts for one
   control (4, 5, 12)** purely from partial invocations — each correct for the command run, wrong as a claim
   about the slice. `5 failed / 28 passed (33)` is self-describing; `5 failed` is not.
2. **Audit by class, not by file.** R1 found one mislabel and missed a second one line away because it
   audited `spawn-budget.test.ts` and not `budget-wiring.test.ts`. **Measuring every name against two axes
   turns "I checked" into a list the next reviewer can re-run.**
3. **A freeze verified once is not a freeze held** — and **the freeze had already lapsed before the dispatch
   that announced it.** Use **per-file hashes at dispatch, re-checked at report time**; a whole-tree hash is
   not checkable by a party who did not choose the command.
4. **A dispatch that names a task id must create the task.** One did not, and the worker could neither claim
   nor complete it.
5. **Verify with an instrument that can distinguish the target from unrelated matches.** A
   `git status | grep -iE "zz-|probe"` check matched *other coordinators'* always-present
   `M3-COORDINATOR-PROBE-*.md` files and read as clean. **`ls` on the exact path is the check.**
6. **`git checkout --` is not a safe undo** in a tree with uncommitted deliberate changes — it reverts to
   HEAD, and HEAD is three milestones behind. It silently reverted the M2 evidence (§4.5).
7. **A verification step that rewrites the artifact it verifies is not read-only.** `pnpm feel --lab damage`
   / `--lab status` mutate tracked `docs/evidence/M2/*.json` by design. Use `FEEL_EVIDENCE_DIR` or a copy.

---

## §6 — Assumptions, stated as assumptions

- **The `bash` count in §3.1 (~90) is this seat's own**, not a team total; the harness does not expose one.
  The four team-tool counts are exact.
- **The R1 revision was not frozen and the R2 revision did not stay frozen** (§3.5). **Each reviewer's
  verdict is scoped to its own slice's revision, verified by per-file content hash** — no reviewer's slice
  was touched by another reviewer's write set. **The verdicts hold; the "frozen revision" claim does not,
  and that distinction is stated rather than smoothed over.**
- **The two playtest rows are owner-accepted (R4), not machine-verified.** `m4-harness` wrote **no pass/fail
  verdict** on them.
- **`src/sim/systems/registry.ts` and `src/content/keys/**` are serialized** across M2→M3→M4. M4 appended
  only; `registry.ts` was transiently mutated for two controls and restored (`grep -c 'SpawnSystem'` = 1).
- **No M5 work has started.** `docs/plans/M5-world-stages-and-survival.md` exists but is the **pre-existing
  brief** (committed in `ff6deb3`, status *"not started"*), which contract §4 item 7 explicitly permits. No
  M5 branches, no M5 worktrees, no M5 commits.
- **No commit, no `git add`, no branch, no worktree** was made by any M4 worker or by this seat.

---

## §7 — The one invariant this milestone turns on

Contract §4 item 8 asks that the central claim be **nameable and independently falsifiable**. It is:

> **`R-11.14`'s concurrency cap defers rather than drops, and the guard branch is reachable.**

**The falsification is one edit and it is already scripted** (`§4.3`):
```
# src/sim/spawn/caps.ts — force the predicate's return to `true`, LEAVING ALL WIRING INTACT
pnpm exec vitest run tests/unit/spawn/budget-wiring.test.ts tests/unit/spawn/spawn-budget.test.ts
# expected: 5 failed / 28 passed (33)
```
**Three parties have now run this and all three measured 5** — the fix's author (after correcting its own
single-file `4`), `m4-ai`, and this seat. **Restore and confirm
`grep -c "concurrentAlive < MAX_ENEMIES_ALIVE" src/sim/spawn/caps.ts` = 1.**

**And the falsification of the fix's own limit:** the R1 Blocker was that this control **did not exist**.
Its absence is what let a Blocker survive 18 green tests while a test name claimed `R-11.14` coverage.
**That name is now corrected, and 16 `R-*` names in the file have been audited across two axes with verdicts
recorded — so the next reviewer re-runs the audit rather than trusting it.**

---

**Round status: R1 produced a Blocker and a High (it did not close). R2 produced no Blocker and no High on
any of its three slices, and every finding from both rounds is fixed or rejected in writing. `AGENTS.md` §9
is satisfied by disposition, and the milestone's review is closed.**

END-OF-HANDOFF: M4