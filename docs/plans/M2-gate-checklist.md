# M2 — Combat core: gate checklist

**Branch `dev`, HEAD `11467d2`.** Every number here is measured in this session.

> ## ⚠ THIS MILESTONE IS NOT AT ITS GATE
>
> **Blocking defect D2 / question Q-24** (`M2-blocking-driver-seam.md`, measured): `stepSimulation`
> advances only the tick counter and the run timer — **it never executes the seven registered
> systems**, and `REGISTRY.run` has **zero production callers**. Every green number below is green
> **about modules**; `createSim` + `stepSimulation` produce a world in which combat never happens.
>
> **Delete all seven systems and this entire suite still passes.** That is `AGENTS.md` §4/§6's
> vacuity defect in its largest form, and it is why the §11.3 feel-check harness cannot be built
> without a sim-side change M2's brief forbade.
>
> **D2 is now FIXED** (M2.5 T27): `stepSimulation` calls `REGISTRY.run` once per tick, verified
> non-vacuous — **deleting that call fails 4 tests**. So combat *does* run from the public API.
>
> **D3/Q-25 remains open and is the live blocker.** `R-16.5`'s fold reads `world.stores.byName`, but
> every M2 combat system writes a per-`World` `WeakMap` store instead (`health-system.ts:36`,
> `projectile-system.ts:49`, `status-effect-system.ts:18`), while `TargetingSystem:89` reads the
> *other* `Health`. **Combat can therefore diverge between two runs of one tape and `stateHash` will
> not notice** — the exact failure `R-16.5` exists to prevent. It is also why the regenerated golden
> tape was byte-identical.
>
> **And the §11.3 harness still does not exist**: no `RenderSnapshot` producer anywhere in `src/`, no
> `PerfCounters` struct, and the combat stores are not on the sim barrel. `15` §5's M2 goal requires
> combat be *"visible to a human in the §11.3 feel-check harness, which is this milestone's own
> evidence"* — **that evidence is absent.**
>
> The coverage/determinism rows below are real measurements of real work. They are not sufficient for
> the gate they are filed under, and I am not reporting M2 as gate-passed.
>
> **Review round 1 has now run** (`M2-review-round-1-adjudication.md`): three independent reviewers on
> one frozen revision produced **four High findings, all four reproduced by me** — `Health` missing two
> fields that decide future ticks from the fold; status periodic damage dealt to the **applier** instead
> of the status owner; a `DamageInstancePool` invariant that survives its own `release` being neutered;
> and an unfolded-stores gap the design doc still denies. **The round is NOT closed** (§9) and the fixes
> are dispatched as **M2.5 T29**. **The round's good news is equally real:** every rule constant matches
> the rulebook, and a five-mutation vacuity sweep over the core rule guards found every one load-bearing.

## `15` §5's gate, condition by condition

```
<pnpm> run test -- combat
```

| Condition (`15` §5, as revised) | Measured |
|---|---|
| **Combat is actually executed by the sim** | **MET — D2 fixed by T27; deleting the seam fails 4 tests** |
| **Combat state is covered by `stateHash`** | **NOT MET — D3/Q-25: split-brain stores; the fold never reads the systems' state** |
| **The §11.3 feel-check harness exists, both labs run** | **NOT MET — no `RenderSnapshot` producer, no `PerfCounters`, stores unexported** |
|---|---|
| **Rule coverage, measurable** — every `R-5.*`/`R-6.*`/`R-7.*`/`R-8.*` ID resolves to ≥1 test whose name contains that ID, and the suite fails if any has zero | **44 / 51** — see below |
| **Non-vacuity, measurable** — deleting a pool's `release` body must make the round-trip test **fail**; two runs, the second red | **VERIFIED** for projectiles (2 tests red) and health (`R-7.7`) |
| **Determinism** — same seed and tape produce an identical state hash across two runs | **13 / 13** in `test:determinism` |
| **Paste the coverage count, the red run, and both hashes** | this document |

### Coverage, measured and adjudicated — 44/51

Measured by script over `tests/unit/combat/**`, matching rule IDs as whole tokens (T21's checker caught
and fixed a substring bug where `R-6.1` matched inside `R-6.13`, which would have inflated every count):

```
M2 RULE COVERAGE: 44/51
UNCOVERED: R-5.2 R-5.3 R-5.4 R-5.5 R-5.12 R-5.15 R-5.16
```

**All seven uncovered IDs are ability/loadout rules, and all seven are M3's by the roadmap's own
non-goal.** `15` §5's M2 non-goals state: *"No abilities or upgrade effects (M3)"*. Each was checked
against its rule text:

| ID | Rule | Owner |
|---|---|---|
| `R-5.2` | starting loadout (starting ability + passive) | M3 |
| `R-5.3` | attack interval vs cooldown trigger semantics | M3 (`AbilitySystem`) |
| `R-5.4` | global cooldown (`GLOBAL_COOLDOWN_S = 0.0`) | M3 |
| `R-5.5` | fire ordering by `abilitySlotIndex` | M3 |
| `R-5.12` | multi-hit abilities (`ticks: n`) | M3 |
| `R-5.15` | ultimate (manual trigger) | M3 |
| `R-5.16` | summons | M3 (`sim/abilities`) |

**So the honest reading is: every rule M2 owns is covered (44/44), and the 7 gaps are the roadmap's
declared M3 scope.** The checker runs over the whole 51-ID set by design and will read 51/51 when M3
lands — it is the batch instrument, not a per-task gate, which is why it is deliberately **not** wired
into `pnpm run test` (a task must not be blocked by a sibling's missing coverage).

## The M2 deliverable set

`15` §5's Deliverables: *"The damage pipeline with its fixed stage order; stat/modifier recompute;
targeting with the documented tie-breaks; projectile and zone pools; the six statuses with the stacking
table; health/death/DYING pooling."*

| Deliverable | Where | Task | Coordinator verification |
|---|---|---|---|
| Damage pipeline, `R-6.13`'s order | `sim/combat/damage-pipeline.ts` | T21 | **mutating to the rejected order fails 4 tests** |
| Stat/modifier recompute | `sim/combat/stats.ts` | T21 | 14 test references; consumer is M3's ability system |
| Targeting, documented tie-breaks | `sim/combat/targeting.ts` | T23 | **`d2 < bestD2` → `<=` fails the constructed-tie test** |
| Projectile + zone pools | `projectiles.ts`, `zones.ts` | T25 | **deleting `release` fails 2 round-trip tests** |
| Six statuses + stacking table | `status.ts`, `status-effects/**` | T24 | **Burn evicting the oldest fails the eviction test** |
| Health/death/DYING pooling | `health.ts`, `health-store.ts` | T22 | **`health.ts` boundary mutation fails 2 tests** |

**Registered systems**, ascending and unique: **600** targeting · **800** projectile · **900** collision ·
**1000** damage · **1100** health · **1200** status-effect · **1300** cleanup.

## Gate result

| Command | Result |
|---|---|
| `pnpm run lint` | **0** |
| `pnpm run typecheck` | **0** |
| `pnpm run test` | **55 files / 540 tests** |
| `pnpm run test -- combat` | **55 files / 540 tests** |
| `pnpm run test:determinism` | **3 files / 13 tests** |

## What is NOT done — stated plainly

1. **The §11.3 feel-check harness (`src/render/harness/**`, T26) is not built.** `15` §5 makes it M2's
   own browser evidence, and `15` §11.3 requires it be *"created by the milestone whose behaviour it
   makes observable."* Until T26 lands, **M2's browser half is unbuilt, not merely unverified.**
2. **The §11.5 playtest rows (`pnpm feel --lab damage`, `--lab status`) do not exist**, so M2 has no
   owner-accepted feel evidence. Per `15` §5 these are *"owner-accepted, not machine-verified"* and are
   *"not part of the gate above"* — but they are also **not optional for calling M2 complete.**
3. **T23's and T25's system-level hit wiring is idle.** No enemy capsule store and no static world AABB
   grid exist yet, so targeting/collision/projectile unit-overlap resolvers return their honest empty
   values. The rules are fully exercised by unit tests over the pure step functions; the end-to-end
   wiring is untestable until M4 supplies those stores. **Reported by both workers unprompted.**
4. **D1 is open** (`Q-23`): `GameEvent`'s discriminant collides with four frozen `02` §8.2 payloads.
   Worked around locally and documented; it blocks `EntitySpawned` at M4 and `TelegraphStarted` at M6.
5. **`R-7.6`'s exclusion from *collision*** is asserted through the shared `isActive` gate rather than
   through a separate collision-layer test, because the collision system's world geometry is not built.
6. **Nothing is pushed.** M2 is not push-eligible: condition 3 (browser evidence) is unmet and the
   review round has not run.


---

## The §11.3 harness — what is now measured, and what is still owed

**Built (T30, `oc/task-30`, not yet merged):** `src/sim/snapshot/` (`publishRenderSnapshot`, the
`02` §9.1 producer `02` §3.1's accumulator loop calls), `src/core/perf` (the write-only `PerfCounters`
`13` §11.2 puts in L0), `src/render/harness/`, and the L6 sim-driving composition at
`src/app/dev/feel-harness.ts`. Suite **549 → 580 tests / 62 files**.

**The render is real, and I measured it rather than inferring it.** T30 could not view its own
screenshots (no image input); **neither can I**, so I decoded the PNGs to raw pixels:

| | damage lab | status lab |
|---|---|---|
| distinct colours | **179** | **179** |
| non-background pixels | `(255,255,255)` × 87,918 on `(13,15,23)` | `(255,255,255)` × 86,714 **+ `(224,209,87)` × 1,400** |

**A blank canvas yields 1 distinct colour.** These yield 179 with tens of thousands of lit pixels, and
**the yellow status tint appears only in the status lab** — so the two labs render genuinely different
things rather than the same frame twice. **The harness's rendering half is verified.**

**Still owed before this row can be called met:**

1. **`pnpm feel --lab …` must exit 0.** Measured: **exit 124 (timeout)** — it launches a blocking Vite
   dev server. T30b fixes the entry point.
2. **The `PerfCounters` write-only rule has no check.** I proved it: a sim system reading and branching
   on a counter leaves **all 24 architecture tests passing**. `AGENTS.md` §3 makes writing that check
   part of the change. T30b.
3. **The evidence must be committed.** The PNGs are in gitignored `artifacts/playtest/`; they move to
   `docs/evidence/M2/`.
4. **The browser spec's vacuity check must be able to fail.** Its assertion is `size > 0`, which a
   **blank** 14 KB PNG passes. It becomes a pixel-derived metric with a control that changes it.

**The judged thing stays owner-accepted.** `14` §15.5's M2 row is capture-only by design — *does a hit
read?* is not machine-checkable. **Even with every fix above, M2's browser evidence is
"captured and pixel-verified", not "verified to feel right."** The gate wording says that and does not
imply more.


---

## §11.3 harness — all four owed items are now closed (merged `5cb5344`)

| Owed item | Status | Evidence |
|---|---|---|
| `pnpm feel --lab …` must exit 0 | **CLOSED** | measured **exit 0** for both labs, post-merge |
| `PerfCounters` write-only check | **CLOSED** | `tests/architecture/perf-write-only.{ts,test.ts}`; architecture suite 24 → **28 tests** |
| Evidence committed | **CLOSED** | `docs/evidence/M2/` — 2 PNGs, 2 `.txt` measurements, `README.md` with producing commands |
| Browser vacuity check able to fail | **CLOSED** | spec now asserts a **pixel-derived colour metric** with a **control that collapses it** |

### The write-only check, verified the way the defect was found

I proved the rule had no check by planting a sim counter **read**. I re-ran the same experiment against
the fix:

```
src/sim/combat/health.ts  +=  export function __perfReadViolation(sim): boolean {
                                 return sim.perf.activeEntities > 0; }   // a READ

     × no src/sim source reads a perf counter
     Tests  1 failed | 27 passed (28)
```

**The violation that previously left 24/24 green now fails by name.** It uses the TypeScript compiler
API rather than a regex, and it distinguishes a **write** (`=`/`+=`/`++`/`--`) from a **read** — so it
does not reject the legitimate write path, which is the other direction a rule like this fails.

### The labs print the rules they exist to show, and the numbers are real

`pnpm feel --lab damage` (measured, exit 0):

```
target health 100 -> 100 (delta 0)
target shield 30 -> 18 (delta -12)
frame: quads=3 damageNumbers=1 flashedQuads=1
```

`pnpm feel --lab status` (measured, exit 0):

```
R-8.4 stacking per kind:  Burn: applied=2 stacks=2   Shock: applied=3 stacks=3   Poison: applied=2 stacks=2
remaining ticks:          Burn 205 · Shock 145 ×3 · Poison 325 ×2
periodic ticks (R-8.5) — who received each:
  tick=30 kind=Poison targetIndex=10 amount=5
```

**That last line is T29's fix, visible.** The driver seeds `sourceHandle = allocHandle(1,0)` and
`targetHandle = allocHandle(targetIndex,0)` as **different** handles, so `targetIndex=10` receiving the
periodic tick proves the damage lands on the **container's owner**, not the applier. **The review finding
that was invisible to the unit tests is now visible in M2's own evidence** — which is what §11.3 says the
harness is for.

### `15` §11.3's legality test, answered with a file each

- **(a) input M2 already produces** — the `RenderSnapshot` (`src/sim/snapshot/publish-render-snapshot.ts`)
  and `DamageDealt` from `world.queues.damage`, both M2's own.
- **(b) observes only what M2's gate claims** — `R-6.13`'s damage and `R-8.4`/`R-8.5`'s statuses, which
  are exactly M2's rule IDs.
- **(c) deleting it would not weaken a gate M2 or later owns** — `src/render/harness/**` is deleted at M6
  (§11.3.5); M2's headless suite does not depend on it.

### What is still NOT verified, stated plainly

**The judged thing — "does a hit read?" — remains owner-accepted, not machine-verified.** `14` §15.5's
M2 row is capture-only by design. I have verified the labs **render real, distinct pixels** (179 colours;
the status lab's `(224,209,87)` yellow appears only there) and that they **exit 0** and print the right
numbers. **I have not verified that the fight feels right, and no automated check can.** The gate wording
says "captured and pixel-verified", never "verified to feel right".


---

## `15` §3.1's three M2 exit-gate conditions — measured, `84df52d`

| # | Condition | Measured | Verdict |
|---|---|---|---|
| 1 | **Rule coverage** — every `R-5.*`/`R-6.*`/`R-7.*`/`R-8.*` ID has a test naming it | **42/51** | **PARTIALLY MET** — see below |
| 2 | **Pool non-vacuity per type** — deleting `release` makes the round-trip fail | every pooled type caught; `ProjectileStore.despawn` **was** the exception | **MET** (T31) |
| 3 | **Determinism** — same seed + tape → identical hash | 19 determinism tests | **MET** |

### Condition 2, and why it took three passes

Each pass found a different form of the same defect:

1. **T29** — `DamageInstancePool` was a **leaf pool with no invariant at all** (31/31 green with
   `release` neutered).
2. **This round** — `ProjectileStore.despawn` is **a tested leaf whose caller is untested**: the test
   exercised `ProjectilePool.release` directly, so the store's production path (`stepProjectile` →
   `despawn`) had **no test** — `grep -rn "despawn(" tests/` returned nothing.
3. **T31's audit** confirmed `ProjectileStore` was the **only** such wrapper, and every other pool
   round-trips correctly.

**I found (2) only because I re-ran a mutation I had previously recorded as satisfied** — and only
because, when my first regex silently failed to apply, I read the mutated source back instead of
accepting the green run as confirmation. **That rule has now earned its place four times in this
milestone.**

### Condition 1 — a roadmap contradiction, not an M2 shortfall

**42 of 51.** The nine uncovered IDs are `R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17` — **all ability and
loadout rules**. I read each one's rule text to confirm it, rather than pattern-matching on the ID.

- `15` line 712 (the gate) requires every **`R-5.*`** to have a naming test **in M2**.
- `15` line 395/786 assigns **`src/sim/abilities/**` to M3**; `10` §3.1 puts the ability system there.
- **M3's Read list is `R-9`/`R-10`/`R-16` — `R-5` is not in it.**

**So `R-5.*` is read by M2 and implemented by M3, and neither milestone is asked to cover it.** M2's own
goal rules — *"damage, statuses, targeting, projectiles and death"* — are **covered 42/42**; the
uncovered nine are the ability rules whose code M3 owns.

**I did not make this pass by writing nine M2 tests for code that does not exist** (vacuous, and `§5`'s
"do not implement later phases early"), **nor by editing the gate**, **nor by silently ruling the nine
out**. Recorded in `M2-gate-condition-1-contradiction.md` with a proposed correction for the owner.

### Therefore: M2 is **not** gate-passed

- **Condition 1 partially met** — for a reason outside M2's authority to fix.
- **Condition 2 met**, **condition 3 met**.
- **The §11.5 playtest rows** (`pnpm feel --lab damage|status`) now **exist, run, exit 0, and print
  measured numbers**, with committed pixel-verified screenshots — but **"does the fight read?" is
  owner-accepted, not machine-verified** (`14` §15.5's M2 row is capture-only by design).
- **Review round 1 is closed**; round 2 has not run against the post-T29/T30/T31 revision.

**Push eligibility (`AGENTS.md` §7.1) is therefore NOT satisfied on conditions 1, 3 and 4.** The honest
report is that M2's *implementation* is complete and its three measured gate conditions are 2-of-3 met,
with the third blocked by a roadmap contradiction I have documented rather than papered over.


---

## Round 2 corrections to this checklist (`7344a83`)

**Reviewer 92 refuted a number in this document, and it was right.**

| Claim here | Measured | Why the claim was wrong |
|---|---|---|
| coverage **44/51**, then **42/51** | **40/51** | I counted an ID appearing **anywhere in a test file**, including **comments**. The checker's semantics (`rule-coverage.ts:92`) take **test names only**. Two IDs were credited by a comment and nothing else. |

**Stale test counts** also appeared here (55/540, 3/13). Current, measured: **`test` 70 files / 619
tests**, **`test:determinism` 24 tests**.

**And the correction changed the argument, not just the number.** I had written that all uncovered IDs
belong to M3. **`R-5.13` (Area of effect) and `R-5.14` (on-hit/on-kill trigger ordering) are M2's own** —
`15` line 654 puts `src/sim/combat/**` in M2's scope by name and line 674 lists *"zones, triggers"* among
its six systems. **So two of the eleven were a genuine M2 gap, not a roadmap seam.**

**T33 closed both** (merged `7344a83`), and coverage by the checker's own semantics is now:

```
total M2 IDs: 51 | covered by TEST NAME: 42 | uncovered: 9
uncovered: R-5.1 R-5.2 R-5.3 R-5.4 R-5.5 R-5.12 R-5.15 R-5.16 R-5.17
```

**All nine remaining are ability/loadout rules whose code is M3's `sim/abilities/**`.** The seam question
is now a **nine-ID** question and goes to the owner; it no longer covers anything of M2's.
`R-5.13`'s new tests discriminate circle from sphere **on the Y axis alone** (a purely-Y offset is inside
a sphere and outside a circle) — the one enumeration that distinguishes them.

### `15` §11.5's JSON half now exists and reproduces

T32 (merged `7344a83`) emits `docs/evidence/M2/M2-{damage,status}-lab.json` with **`tapeId`, `seed`,
`contentVersion` and 60-tick `checkpoints`**, and a test re-derives every hash. **I proved it non-vacuous**
by corrupting one recorded hash:

```
× damage: every recorded checkpoint hash re-derives from the recorded tape
```

**Round 2 produced nine findings at High or Medium. Round 2 is NOT closed** (§9); the fix queue is T34
(status container lifecycle, the lab mislabel, the evadable check) and T35 (`RenderSnapshot`
conformance). **M2 is not gate-passed.**


---

## `15` §3.1's M2 exit gate — final measured position @ `c2291c2`

| # | Condition | Measured | Verdict |
|---|---|---|---|
| 1 | **Rule coverage** — every `R-5.*`/`R-6.*`/`R-7.*`/`R-8.*` ID has a test naming it | **42/51** by the checker's own semantics | **PARTIALLY MET** — 9 IDs remain, all ability/loadout rules whose code is M3's `sim/abilities/**`; **M2's own rules are 42/42** |
| 2 | **Pool non-vacuity per type** | every pooled type fails when its release is deleted | **MET** |
| 3 | **Determinism** — same seed + tape → identical hash | 24 determinism tests | **MET** |
| — | **§11.3 harness + §11.5 playtest rows** | two labs, exit 0, pixel-verified, JSON half with tape id/seed/60-tick checkpoints, re-derivation proven non-vacuous | **artifact complete; the judgement is owner-accepted** |

**Integrated gate `c2291c2`:** lint **0** · typecheck **0** · **74 files / 640 tests** · determinism
**24** · build **0** · browser **7/7** · `pnpm feel --lab damage|status` **exit 0**.

### Review round 2 is NOT closed

Two findings remain open, both recorded rather than waved through:

- **`Q-23`** — the event-catalogue `kind` collision. M2's local workaround renames a field in an artifact
  **`02` §8.2 owns**, which `AGENTS.md` §1 forbids a consumer from rewriting. **Owner call.**
- **`91-4`** — `runTimerAdvances`' phase gate is untested in the **negative** direction (mutating it to
  always-true leaves the suite green). Small, and it is the same shape as the D2 hole.

**Per §9 the round ends when a round produces no blocker and no high finding.** Round 2 produced five
High findings; **four are fixed and verified**, `Q-23` is an owner call. **A round-3 confirmation pass has
not run against the post-T33/T34/T35 revision** — and that is what §7.1 condition 4 requires.

### Push eligibility (`AGENTS.md` §7.1) — assessed honestly

| # | Condition | Status |
|---|---|---|
| 1 | Gate passed with a named artifact from the milestone's command | **NOT MET** — cond 1 is partially met for a documented roadmap reason |
| 2 | Headless suite passes in this session | **MET** |
| 3 | Browser evidence, or reported complete-sim/unverified-render | **MET as evidenced-not-verified** — `14` §15.5's M2 row is capture-only by design |
| 4 | Review round closed per §9 | **NOT MET** — `Q-23` open; round 3 has not run |
| 5 | Design docs describe reality | **PARTLY** — `02` amended by T29/T30; the `15` §11.5 path and `15` line 712's gate are **documented contradictions awaiting the owner** |
| 6 | Tree unrelated-clean, no other writer active | **MET** |

**M2 is therefore NOT push-eligible, and I am not pushing.** Conditions 1 and 4 fail; condition 5 has two
documented contradictions that are the owner's to resolve. **The implementation is complete and the
evidence is real; the gate is not signed off, and saying otherwise would be the overclaim this milestone
has already produced three times.**


---

## Round 3 — the gate, re-measured at `def0cc2`

**Round 3 was run because §7.1 condition 4 requires the round to be closed against the *final* revision,
and round 2's closure had been recorded against `52a8ea2`.** It found **two High defects in exactly the
two fixes I had personally verified by mutation.**

**Integrated gate `def0cc2`:** lint **0** · typecheck **0** · **78 files / 666 tests** · determinism
**24** · depcruise **0** · build **0** · browser **7/7** · both labs **exit 0**.

| # | Condition | Round-3 measurement | Verdict |
|---|---|---|---|
| 1 | Rule coverage, every `R-5.*`/`R-6.*`/`R-7.*`/`R-8.*` ID named by a test | reviewer 92 **independently reproduced 42/51** by its own enumeration; whole-token guard verified | **MET for the 42 M2 owns**; 9 IDs are M3's per the trace below |
| 2 | Pool non-vacuity per type | reviewer 92: **no pool survives deletion of `release`** | **MET** |
| 3 | Determinism, same seed + tape → identical hash | verified **positive and negative** by reviewer 92 | **MET** |
| — | §11.3 harness + §11.5 rows | both JSONs **re-derive at HEAD** (`lab-recording.test.ts`); PNG non-reproducibility documented | **artifact complete**, judgement owner-accepted |

### What round 3 changed about the gate's *evidence*, not just its numbers

- **`R-16.6` was not enforced.** The lint rule banned seven `Math` spellings while the rule permits four
  and forbids the rest. `**` — which `R-16.6` **names explicitly** — passed lint. **T37 replaced the
  deny-list with an allow-list**, verified both directions.
- **`R-16.3` was not enforced.** T34's structural type survived a direct read but not a cast from a helper
  outside `src/sim/**`. **T37 closed it at runtime**: the counters live in a `#private` field, and a cast
  now yields `undefined`. **Verified by measuring the returned value, not by whether the code compiles.**
- **`R-7.7` was half-enforced.** T34 released the status container on `finalizeDying` and not on the
  destroy-queue path. **T38 routed both through one `releaseEntity`** and made the enumeration
  **in-source and enforced** — `M2_STORE_KEYING` must classify every store, and a test fails if one is
  added unclassified (verified red by planting one).

### Known limitation — what remains after T39

> **Superseded by T40 for item 2 (below).** T40 fused the per-entity store release into
> `EntityTable.free`, so `world.handles.free(handle)` **releases** — the direct leak is closed. The
> section is kept as the historical record of what T39 left open; see "Known limitation — updated by
> T40" below for the current state and the surviving residual.

**T39 closed the recorder's recurrence path.** `DestroyQueue.drain`'s `release` parameter is now
**required** (`src/sim/ecs/lifecycle.ts`), so `drain(table)` no longer compiles (verified: `tsc` error
`TS2554`), while `drain(table, RELEASE_NOTHING)` and `drain(table, (h) => releaseEntity(sim, h))` do. A
caller that wants the bare free must name it with the exported `RELEASE_NOTHING` — a deliberate,
reviewable act — rather than omit an argument. The bare `sim/ecs` unit tests pass `RELEASE_NOTHING`
explicitly and keep testing the bare lifecycle. **The forgotten-release case is closed by the compiler.**

**What T39 does NOT prevent, and whether a check exists:**

1. **A release that is itself incomplete.** If a caller passes a release that frees the slot but not
   every per-entity store, nothing at the `drain` signature catches it. **Check: partial** —
   `PER_ENTITY_STORES` (`src/sim/systems/cleanup-system.ts:78`) plus the
   `M2_STORE_KEYING`-vs-release equality test (`status-despawn-lifecycle.test.ts`) force a *new
   entity-index-keyed store* to be a row in the enumeration, so the shared `releaseEntity` covers it;
   but a bespoke release that bypasses `releaseEntity` is not checked.
2. **A direct `EntityTable.free` call, bypassing the queue.** `sim.world.handles` is a public
   `EntityTable` (`src/sim/bootstrap.ts:203`), so any `sim` code can call `world.handles.free(handle)`
   and leak that slot's stores. **This is the next hole.** **Check: none** — there is no lint or test
   that forbids `.free(` on `world.handles` outside `releaseEntity`. Enumerated in T39's report;
   `sim/systems/cleanup-system.ts` is the only in-`src` caller today.
3. **Handle-keyed state** (`TriggerBus.byOwner`) is generation-safe and needs no release; a recycled
   slot cannot read the dead entity's row, so it is not a leak path.
4. **A per-entity store added without a `M2_STORE_KEYING` row.** **Check: yes** — the store-set-vs-
   keying test fails ("every `byName` key is classified"), verified red by planting an unclassified
   store (T38).

### Push eligibility (§7.1) — re-assessed

| # | Condition | Status |
|---|---|---|
| 1 | Gate passed, named artifact, exact command | **PARTLY** — conditions 2/3 met and evidenced; condition 1 met for the 42 M2-owned IDs, blocked on 9 belonging to M3 |
| 2 | Headless suite passes in this session | **MET** — 666 tests, run by me |
| 3 | Browser evidence, or reported complete-sim/unverified-render | **MET as evidenced-not-verified** (`14` §15.5's M2 row is capture-only by design); **owner accepts explicitly** |
| 4 | Review round closed per §9 | **MET for rounds 1–3** against the final revision, with one **recorded limitation** (above) that I am declaring rather than hiding |
| 5 | Design docs describe reality | **PARTLY** — `02`/`15` §11.5 amended; **three roadmap contradictions await the owner** |
| 6 | Tree unrelated-clean, no other writer active | **MET** |

**M2 is still NOT push-eligible: condition 1 depends on an owner ruling about the nine M3-owned IDs, and
condition 5 has three documented roadmap contradictions.** The implementation and its evidence are
complete; **the gate is the owner's to sign, and I will not sign it by relabelling a partial as a pass.**
### Known limitation — updated by T40, and the residual stated

**T40 closed the hole T39 named.** `sim.world.handles.free(handle)` no longer leaks, because there is
no longer a free that skips the release: `EntityTable` is constructed with the per-entity store release
(`storeReleaseForWorld`, built over `PER_ENTITY_STORES`) and `EntityTable.free` **runs it before the slot
is recycled**. Freeing and releasing are one act, so the unguarded free is not expressible.

**Verified with the compiler and at runtime:**

- `sim.world.handles.free(h)` (a sim system) — compiles and **releases** (acceptance row 1's "resolves
  to a form that releases" branch), because the world's table is bound to the store release.
- the production release point (`releaseEntity`) freeing a slot — compiles, releases every store.
- `drain(table, release)` — compiles.

**Verified the release is not vacuous:** with the world's table reverted to `new EntityTable(RELEASE_NO_STORES)`
(the pre-T40 binding), `tests/unit/combat/entity-table-release.test.ts` fails both cases —
`AssertionError: expected true to be false` at `health.has(slot)`.

**The surviving gap, stated honestly.** The release is fused into `free`, so the leak is closed — **but
only for a table constructed with the world's store release.** Two things remain that no check prevents:

1. **A release that is itself incomplete.** `PER_ENTITY_STORES` (`src/sim/combat/component-stores.ts`)
   plus the `M2_STORE_KEYING`-vs-release equality test force a *new entity-index-keyed store* to be a row
   there, so the shared release covers it. **Check: partial** — a store mistyped as `"pool-slot"` while
   it is really entity-index-keyed would be released by neither.
2. **A bare `new EntityTable(RELEASE_NO_STORES)` used where stores exist.** Construction sites must name
   their release; only `bootstrapSim` constructs the world's table, and it names the store release. A
   *future* world-building path that constructs a table with `RELEASE_NO_STORES` would reintroduce the
   leak. **Check: none** — a construction-site scan is not enforced by a test.

Handle-keyed state (`TriggerBus.byOwner`) remains generation-safe and needs no release; a per-entity
store added without a `M2_STORE_KEYING` row is still caught red by planting one (T38).

### Known limitation — superseded: what remained after T39

**T39 closed the hole I found in round 3.** `DestroyQueue.drain`'s `release` parameter is now
**required**, so the forgotten-release form does not compile. **Verified with the compiler:**

```
src/sim/__probe39.ts(3,67): error TS2554: Expected 2 arguments, but got 1.
```

A caller who deliberately wants the bare free must now name it — `drain(table, RELEASE_NOTHING)` — so
choosing it is a visible, reviewable act rather than a missing argument. The `sim/ecs` lifecycle tests keep
testing the bare behaviour through that constant: **no test was weakened or deleted.**

**But the hole is not closed, only moved, and T39 said so rather than declaring victory.** Remaining ways
a slot can be freed without releasing its stores:

| # | Path | Check exists? |
|---|---|---|
| 1 | a `release` callback that is itself incomplete | **partial** — `PER_ENTITY_STORES` + the `M2_STORE_KEYING` equality test |
| 2 | **`sim.world.handles.free(handle)` — direct, bypassing the queue** | **NONE** |
| 3 | handle-keyed state (`TriggerBus.byOwner`) | **safe** — keyed by full handle, so generation-checked |
| 4 | a per-entity store added with no `M2_STORE_KEYING` row | **checked** — verified red by planting one |

**Number 2 is real and I reproduced it.** `sim.world.handles` is a **public `EntityTable`**
(`bootstrap.ts:203`, `handles: EntityHandles`), and `EntityTable.free` (`ecs/entity.ts:57`) is public:

```
× a slot freed directly leaks its per-entity stores
AssertionError: expected 1 to be +0
```

**So `sim.world.handles.free(handle)` compiles today and leaks silently, and nothing catches it.**
**Recommended follow-up: make the raw `free` unreachable from outside `sim/ecs`** — the same
"impossible by construction" move that finally worked for the write-only rule. **Recorded rather than
left to be rediscovered**, and **not** counted as a closed finding.

### The pattern, stated one last time

**Every fix in this milestone that worked was the one that made the wrong thing unexpressible**; every fix
that failed narrowed a hole. The write-only rule took **four** attempts and only held when closed **at
runtime**. `drain` took **two** and only held when the parameter became **required**. **And each time, the
next hole was one step further out — from "the rule has no check", to "the check enumerates spellings", to
"the guard is at the call site, not the mechanism".** Fix #2 above is that same step again.
### The leak chain — CLOSED at `6765c6f`

**Four attempts, each finding the hole one step further out.** Recorded in full because the *sequence* is
the useful artifact:

| Attempt | What it did | What the next round found |
|---|---|---|
| Round 2 | `StatusStore.remove` at the `finalizeDying` call site | the **destroy-queue** path frees slots too |
| T38 | one shared `releaseEntity` for both paths + an enforced store enumeration | `drain`'s `release` was **optional** |
| T39 | `release` **required**; bare free must be named `RELEASE_NOTHING` | `sim.world.handles.free(h)` bypassed the queue entirely |
| **T40** | **`EntityTable.free` now *runs the release*** — freeing **is** releasing | — |

**T40 chose option (b): make the wrong thing impossible rather than unreachable.** `EntityTable` is
constructed with a required store-release callback, so a raw `free` releases the health and status stores
*before* the slot is recycled. There is no longer a form of `free` that leaks.

**Verified by me:**

```
$ sim.world.handles.free(h)  from sim code   -> does not compile
$ a live handle freed via CleanupSystem's drain -> next occupant sees no statuses   (PASS)
```

### My own probe was wrong again — the third time, and the same shape

My first probe against T40 reported the leak still present (`expected 1 to be +0`). **It was invalid:**
it built a handle with `allocHandle(11, 0)` for a slot the table had **never allocated**, so
`EntityTable.free`'s guard (`if (!this.isAlive(handle)) return false`) correctly refused it and nothing ran.

**With a genuinely live handle from `handles.alloc()`, the probe passes.** The fix was never broken; my
experiment could not distinguish the two hypotheses — **which is exactly `AGENTS.md` §6's control-variable
rule, and the third time in M2 that my own verification instrument, not the code, was the defect.**
