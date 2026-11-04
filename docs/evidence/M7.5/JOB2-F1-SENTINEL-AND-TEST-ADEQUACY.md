# M7.5 Job 1 — fix round 2: the F-1 sentinel test and the test-adequacy findings

**Scope.** The fix round dispatched against
`docs/plans/M7.5-review-job1-boss-bridge.md` (845 lines, verdict *DON'T MERGE
AS-IS*: 2 high + 5 medium + 2 low). This file is that round's record. It is a
**new** file; the two Job 1 evidence files are not rewritten.

**Author:** worker `m75-job1-fix`, fresh session, `AGENTS.md` §2. Base revision:
`8c33a26`, branch `dev`, uncommitted tree. Every number below was produced in
this session by the command printed above it.

**What this file's name is doing here.** `src/sim/spawn/boss-materialisation.ts:370`
cites `docs/evidence/M7.5/JOB2-F1-SENTINEL-AND-TEST-ADEQUACY.md` for the boss-capsule
owner question. When this round began that file **did not exist** — a dangling
citation the previous worker left. It now resolves, because this is that file,
and its F-1 section is the citation's referent.

**Inherited state, verified before touching anything.** F-2 (`cinder_bolt` named
in a docstring) was already fixed by an earlier worker; the coordinator verified
it. F-1's production half (`NO_ARCHETYPE_CODE` in `src/sim/combat/enemy-store.ts`,
written by `boss-materialisation.ts:431`) was already in the tree. Both were left
exactly as found. **Neither had a test.** This round supplies the missing checks.

| Finding | Review claim | Disposition |
|---|---|---|
| F-1 | no test on the `archetypeId` column | **fixed** — 4 tests, both directions, mutation-proved |
| F-2 | docstring names `cinder_bolt` | already fixed before this round; re-verified here |
| F-3 | "direction 2" test cannot fail | **fixed** — exact-delta assertion, mutation-proved |
| F-4 | header cites a check that never runs the drain | **fixed** — the test now runs the real drain |
| F-5 | tie-break test never constructs a tie | **fixed** — real tie constructed, mutation-proved |
| F-6 | boss counts in the non-boss cap; `caps.ts` names a flag that does not exist | **fixed side (b)** — prose corrected to the code |
| F-7 | two coverage gaps on the bridge's second branch | not in this round's order — **left open, not disputed** |
| F-8 | headline HP/tick numbers do not reproduce | **fixed** — restated as structural properties |

---

## F-1 — HIGH — the `Enemy.archetypeId` namespace collision

### What the review claimed

`boss-materialisation.ts` wrote `BOSS_DEFS.indexOf(def)` into the `Enemy` store's
`archetypeId` column, which both consumers index against `ENEMY_DEFS`
(`projectile-system.ts:253` → `ARCHETYPE_CAPSULE_RADII = ENEMY_DEFS.map(...)` at
`:274`; `enemy-attack-system.ts:266` → `ATTACK_ROWS`, same construction at `:134`).
The Guardian is `BOSS_DEFS[0]`, so it reads as `ENEMY_DEFS[0] = basic_crawler` —
a 0.4 m capsule against an authored 1.6 m. The review measured the live half
(projectile) and called the attack half latent, because AI records come only from
the spawn drain and a boss has none. It added: *"`boss-materialisation.test.ts`
asserts `faction`, `spawnAnchorIdx` and `tier` — never `archetypeId`"*, and that
column had **zero** coverage.

### What was actually in the code when this round started

The claim was confirmed against the tree, and the production half of the fix was
already in place from the previous worker:

- `src/sim/combat/enemy-store.ts:102` declares `export const NO_ARCHETYPE_CODE = -1;`
  with the docstring that states why `-1` is not invented — both read paths already
  write `?? -1` for a missing row (`projectile-system.ts:253`,
  `enemy-attack-system.ts:160`).
- `boss-materialisation.ts:431` writes `archetypeId: NO_ARCHETYPE_CODE`.

The guards the fix depends on were read before relying on them, as the dispatch
required:

- `projectile-system.ts:268-271` —
  `const cached = ARCHETYPE_CAPSULE_RADII[archetypeId]; return cached === undefined ? PROJECTILE_PROBE_RADIUS_M : cached;`
  — `ARCHETYPE_CAPSULE_RADII[-1]` is `undefined`, so the sentinel takes the
  documented probe-radius fallback, not an invented enemy size.
- `enemy-attack-system.ts:266-267` —
  `const row = ATTACK_ROWS[archetypeCodeOf(sim, slot)]; if (row === undefined || row.attack === null) continue;`
  — `ATTACK_ROWS[-1]` is `undefined`, so the slot is skipped.

The sentinel is therefore *already* what both consumers treat as "no archetype";
naming it in the row's owner is what made the write honest. It is **not** a
duplicate of `NULL_ARCHETYPE_ID` (`src/sim/spawn/null-archetype.ts:24`): that is a
content-level `EnemyDefId` (a string) naming a *draw that found nothing*, owned by
the spawn director; `NO_ARCHETYPE_CODE` is a numeric column value meaning "no
enemy archetype", owned by the row's shape. Different type, different owner,
different meaning. No merge was made, and none was needed.

### What this round changed

No production change. The finding was the **missing assertion**, so this round
added `tests/unit/spawn/enemy-archetype-namespace.test.ts` — 4 tests, in both
directions (`AGENTS.md` §6: illegal input must fail *and* sanctioned input must
pass). The one thing that would have been easy to skip, and was not:

1. **The write** — a real `materialiseBossEntity` into a real `Sim` (the
   `makeSim` harness), asserting the row's `archetypeId` is `NO_ARCHETYPE_CODE`
   and is **not** `BOSS_DEFS.indexOf(GUARDIAN)`, which is `0`, and index 0 of the
   other catalogue is a real, different enemy. The two values cannot coincide.
2. **The column's own catalogue** — `enemyDefForCode(NO_ARCHETYPE_CODE)` is
   `undefined`; `enemyDefForCode(indexOf(basic_crawler))` resolves. This module's
   exported resolution of a code against the same `ENEMY_DEFS` array `ATTACK_ROWS`
   is built from (`enemy-attack-system.ts:352`).
3. **The attack consumer**, stated with its limit rather than faked: a
   materialised boss is attached to no AI record, and the control in the same
   test proves the record set is not empty in general (one drain-spawned enemy →
   `records.filter(Boolean).length === 1`), so the boss's absence is the
   materialisation's doing and not a harness artifact. **This half is structural,
   not live** — see "could not verify" below.
4. **The projectile consumer, live.** The discriminating experiment: one probe
   projectile, two targets at the **same 0.4 m standoff**, velocity zero, so the
   only variable is whose radius is in play.

   | hypothesis | radius | reaches | standoff | outcome |
   |---|---|---|---|---|
   | crawler (authored) | 0.4 | 0.15+0.4=0.55 | 0.4 | **hit** |
   | boss, sentinel | 0.15 (probe) | 0.15+0.15=0.30 | 0.4 | **miss** |
   | boss, the bug's index 0 | 0.4 | 0.55 | 0.4 | **hit** |

   Both targets go in through the production path — the boss through
   `materialiseBossEntity`, the crawler through the real `drainSpawnRequests`.
   `ProjectileSystem.run` rebuilds the spatial hash itself (`:105`) and resolves
   the hit into `world.queues.damage`, so this is the collision path, not a mirror
   of it.

### Measured

```
$ pnpm exec vitest run tests/unit/spawn/enemy-archetype-namespace.test.ts
 ✓ tests/unit/spawn/enemy-archetype-namespace.test.ts (4 tests) 5ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

**The mutation, with its applied state proved first.** `AGENTS.md` §6 says a
control variable must actually vary the thing it claims to vary, so the mutation
was applied by a script file (`/tmp/mut_f1.py`) that reads the file back after
writing it, and the two edited lines printed. `BOSS_DEFS.indexOf(def)` is exactly
what `bossArchetypeCode` returned, so this is a faithful revert, not an analogue.

```
$ python3 /tmp/mut_f1.py mutate
MUT-mutate 125: import { BOSS_DEFS, type BossDef } from "@/content/bosses";
MUT-mutate 431: archetypeId: BOSS_DEFS.indexOf(def),
MUT-mutate sha=cc14f3584498fb26        (clean file: sha=f993b216d24ee4b9)

$ pnpm exec vitest run tests/unit/spawn/enemy-archetype-namespace.test.ts
 Test Files  1 failed (1)
      Tests  3 failed | 1 passed (4)
 FAIL > the projectile consumer hits a real enemy for its authored radius and the boss for none
 AssertionError: the probe resolved exactly one unit hit: expected 2 to be 1
```

The probe now resolves **two** hits: the boss is being read as `basic_crawler`.
That is the exact consequence the review described, reproduced on demand. The
single surviving test is the one that never touches the write, which is what a
discriminating suite's failure pattern should look like — under a mutation every
test passing would have meant the suite was vacuous, and under no mutation every
test failing would have meant it was broken.

```
$ python3 /tmp/mut_f1.py restore
MUT-restore 431: archetypeId: NO_ARCHETYPE_CODE,
MUT-restore sha=f993b216d24ee4b9
$ diff /tmp/f1-origin-boss-materialisation.ts src/sim/spawn/boss-materialisation.ts
IDENTICAL
$ pnpm exec vitest run tests/unit/spawn/enemy-archetype-namespace.test.ts
      Tests  4 passed (4)
```

### Not a conflation, and not closed

`NO_ARCHETYPE_CODE` and `NULL_ARCHETYPE_ID` are different things and were not
merged. The distinction is now stated in the sentinel's docstring (see the
`NULL_ARCHETYPE_ID` cross-reference added to `enemy-store.ts` in this round) so a
future reader does not collapse them.

**F-1 is not fully closed and must not be reported as if it were.** The sentinel
removes the wrong lookup, and that is all it does: with `-1` the boss's collision
radius is `PROJECTILE_PROBE_RADIUS_M = 0.15 m`, **not** its authored 1.6 m
(`BOSS_DEFS` guardian `capsule.radius`). It is not a wrong lookup — it is the
consumers' documented behaviour for an index no enemy catalogue names — but it is
not the authored size either, and the projectile test above deliberately pins
*that consequence* as a number (the boss is missed at 0.4 m) rather than dressing
it up as correct.

**Open owner question (not resolved here, per the dispatch):** give a materialised
boss a capsule source of its own — either its own column, or a registry-owned
namespaced archetype code that one lookup resolves across both catalogues. The
other option, widening this `ENEMY_DEFS`-indexed column, is an owner-level change
and was **not** taken (`AGENTS.md` §1: never widen the owned artifact to satisfy
one consumer).

### What could not be verified

The **attack consumer's live path** was not exercised. `runEnemyAttacks` iterates
the AI records attached by the spawn drain (`attachEnemy`), and a materialised
boss has none — the review's own measurement, confirmed here as
`aiRecordsFor(world)[bossSlot] === undefined` against a world that otherwise does
hold a record. Asserting the alias on that path would mean hand-attaching an AI
record and a behaviour instance to a boss slot, i.e. inventing a state production
never reaches; that scaffolding was declined and the structural assertion is
instead stated for what it is. `enemyDefForCode` — the exported resolver this
test uses — has **no production callers** anywhere in `src/` (measured:
`grep -rn enemyDefForCode src/` matches only its own declaration), so it is used
here as the module's own answer to "which `ENEMY_DEFS` row does this code name",
not as evidence that the attack system calls it.

---

## F-3 — MEDIUM — the bridge's "direction 2" test could not fail

### What the review claimed

`tests/unit/boss/boss-damage-bridge.test.ts:297-337`, the test whose stated job is
proving the bridge is a **no-op for every non-boss target**, bounded its delta with
`>= 1` and `<= 50 + 1e-9`. Reviewing that bounds-only form against the review's
leak mutation, the whole file stayed green (`15/15`) while a 50-damage hit landed
for **5** — a 10× under-damage on every non-boss in the game — because `5` satisfies
both bounds.

### What was in the code

The shipped guard is real: `damage-system.ts:183-186` applies the boss policy only
inside `if (encounter !== undefined)`, i.e. only for a target with a live
`BossEncounter`. This is a **test-adequacy** finding, and the shipped behaviour was
left exactly as found: no production file was changed by this finding.

Measured before touching anything (clean tree):

```
$ pnpm exec vitest run tests/unit/boss/boss-damage-bridge.test.ts
 Test Files  1 passed (1)
      Tests  15 passed (15)
```

### What this round changed

Two assertions went from ranges to **exact deltas**, pinned to values derivable
from `R-6.13` rather than recomputed in the test:

- the non-boss target (`baseDamage = 50`, `defenderDR`/`defenderResistance` pinned
  to 0, shieldless, `critEligible = false`, `pctPool = 1`) now asserts
  `before - after` **is 50**;
- the `R-12.10` uncapped-boss counterpart at the file's `:270`, whose
  `toBeGreaterThan(0)` / `toBeGreaterThanOrEqual(1)` pair had the same vacuity in
  mirror (it would accept a 100-damage hit landing for 1), now asserts **exactly
  100**, with the shipped `damageCapPerHit = 0` asserted just above it.

### Measured, with the mutation's applied state

```
$ cp src/sim/systems/damage-system.ts /tmp/f3-origin-damage-system.ts   # clean sha=3527c06d73d2b4cf
$ python3 /tmp/mut_f3.py mutate
MUT-mutate 201: // MUTATION-F3: the boss profile leaks onto EVERY target.
MUT-mutate 205: runPipeline(instance, world.rng.STREAM_COMBAT);
MUT-mutate mutatedLines=2 sha=d78fd6205f01133e

$ pnpm exec vitest run tests/unit/boss/boss-damage-bridge.test.ts
⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯
AssertionError: the non-boss takes exactly the instance's damage: expected 5 to be close to 50
AssertionError: expected 5 to be close to 100, received difference is 95
AssertionError: expected 2695.2083333333335 to be +0 // Object.is equality
AssertionError: gateBossDefeated's predicate: expected false to be true
      Tests  4 failed | 11 passed (15)
```

The two `expected 5 to be close to …` failures are the 10× under-damage, now caught
on both sides of the seam.

**The control that shows it was the *assertion*, not the experiment.** §6 warns
against trusting a null result whose control variable never varied. The identical
mutation, still applied, against the *old range form* of the same assertion:

```
$ python3 …  # restores `>= 1` / `<= 50 + 1e-9` in that one test, production file untouched
      Tests  3 failed | 12 passed (15)
```

The direction-2 test is inside the 12 that passed: **under the leak it still saw
nothing**, and it is the exact-delta form that fails. So the change, not the
fixture, is what gave the test its teeth.

**A difference of record.** Under this round's mutation the old form scored
`3 failed | 12 passed`, not the review's `15/15` — this mutation also halves the
amplifier stacks and so breaks the defeat-path tests independently. The finding's
core claim is unaffected and holds either way: the direction-2 assertion could not
fail, and now can.

```
$ python3 /tmp/mut_f3.py restore
MUT-restore 201: runPipeline(instance, world.rng.STREAM_COMBAT);
MUT-restore mutatedLines=1 sha=3527c06d73d2b4cf
$ diff /tmp/f3-origin-damage-system.ts src/sim/systems/damage-system.ts
IDENTICAL
$ pnpm exec vitest run tests/unit/boss/boss-damage-bridge.test.ts
      Tests  15 passed (15)
```

`damage-system.ts` was mutated for the proof and restored **byte-identically** —
the hash returned to `3527c06d73d2b4cf`, which is also the hash the reviewer
recorded for the clean file, so the round left no residue in a file this round was
not scoped to edit. The test file was likewise restored from a copy, verified by
reading the assertion line back.

---

## F-4 — MEDIUM — the tier cross-check the header cited did not exist

### What the review claimed

`boss-materialisation.ts`'s `BOSS_TIER_CODES` header stated that the two copies of
the tier table agreeing *"is enforced by"* the test beside this module, described as
one that *"materialises a boss and asserts the row's `tier` equals the value the
drain's own encoding writes for the same tier"*. Reviewer: the test never runs the
drain — `drainSpawnRequests` appears only in a comment — and compares the boss's row
against a **third** hard-coded array declared in the test. Their mutation of the
drain's `guardian: 7 → 99` left 16/16 passing.

### Adjudicated against the code

Both halves confirmed, with one correction that matters more than the fix:

- The claim **was** false. The old test asserted
  `bossTier === TIER_ORDER.indexOf(GUARDIAN.tier)` — boss table against the test's
  own copy. Neither private table (`ENEMY_TIER_CODES` in the drain,
  `BOSS_TIER_CODES` here) is exported, and the drain was not called.
- **The reviewer's mutation could not have been caught by any test, and their
  16/16 result therefore proved less than they read into it.** `spawn-drain.ts:211`
  builds its projection as `ENEMY_DEFS.map(...)`, and `ENEMY_DEFS` is exactly the
  five archetypes (`src/content/enemies/index.ts:74-80`) — measured:
  ```
  ENEMY_DEFS tiers: basic_crawler=basic fast_skitter=fast tank_bulwark=tank
                    ranged_spitter=ranged explosive_bloom=explosive
  BOSS_DEFS tiers: guardian_rootbeast=guardian finalboss_rootheart=finalboss
  ```
  So `guardian` and `finalboss` in the **drain's** table are entries no writer can
  reach: mutating one is an in-place edit to a row that is never read. That is not
  a test weakness — it is the table being exhaustive over the union for
  compile-time reasons (`10` §9 NS-1).

### What this round changed

1. **Made the check real, rather than only softening the words.** The test is now
   `"R-12.1: both encoders agree — the DRAIN is really run, and so are both
   bosses"`: it calls the real `drainSpawnRequests` for all five archetypes the
   drain can realise, asserts `realised === 5` as the control that the input
   actually varied, reads each realised row back through the store, and asserts
   `row.tier === codeFor(ENEMY_DEFS[row.archetypeId].tier)`. It then materialises
   **every** `BOSS_DEFS` record and asserts the same oracle against the
   materialisation's own write. One pinned oracle in the test, **two** writers
   compared against it — so drift in either table is caught where that table is
   observable.
2. **Corrected the header to what is true**, in `boss-materialisation.ts`,
   including the part that is *not* covered: `elite` (5) and `miniboss` (6) are
   written by neither writer, so no runtime check can observe them, and the
   boss's tier cannot be compared against a drain row because no enemy of that
   tier exists to drain.

### Measured

Clean tree, both suites:
```
$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts
      Tests  9 passed (9)
```

**Mutation (a) — the drain's encoding, the thing the header said was compared:**
```
$ python3 /tmp/mut_f4.py apply drain-basic
apply:drain-basic 168:   basic: 42,
apply:drain-basic sha=ef3bfe30fe016d5d
$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts
AssertionError: the drain's tier column for basic_crawler: expected 42 to be +0
      Tests  1 failed | 8 passed (9)
```
**Mutation (b) — this module's own table:**
```
$ python3 /tmp/mut_f4.py apply boss-guardian
apply:boss-guardian 185:   guardian: 99,
apply:boss-guardian sha=16cdd85fcc36987b
$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts
AssertionError: the materialisation's tier column for guardian_rootbeast: expected 99 to be 7
      Tests  1 failed | 8 passed (9)
```
**Mutation (c) — the reviewer's own mutation, for the record:**
```
$ python3 /tmp/mut_f4.py apply drain-guardian
apply:drain-guardian 175:   guardian: 99,
apply:drain-guardian sha=ee6235db5efd9eb7
$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts \
      tests/unit/spawn/spawn-drain.test.ts
      Tests  16 passed (16)
```
The last result reproduces the reviewer's number exactly, and is **expected** for
the reason given above; it is reported rather than hidden, because a "test that
catches everything" claim that includes (c) would be a new false claim.

All three mutations were restored and each restore verified by `diff` against the
pre-mutation copy: `drain restored IDENTICAL`, `boss restored IDENTICAL`.

---

## F-5 — MEDIUM — `R-11.21`'s tie-break had no check

### What the review claimed

`01-core-rules.md:645` — *"Selection remains the nearest qualifying anchor, with an
exact tie resolving to the lower-ranked one."* The implementation at
`boss-materialisation.ts` replaces its incumbent only on a **strictly** smaller
squared distance, so the earlier index survives a tie: **the code is correct**. The
test named *"a tie resolves to the lower-ranked anchor (no sort, deterministic)"*
called `bossSpawnAnchorFor(REGION, 0, 0)` twenty times and compared the outputs —
which never constructs a tie and which every pure function satisfies. Mutating `<`
to `<=`, violating the sentence outright, passed 9/9.

### What this round changed

Split the test, because it conflated two properties and both deserve their name:

1. **`R-11.21: an exact tie resolves to the lower-ranked anchor`** — a real tie,
   engineered the way the floor test already engineers a floor violation: two
   anchors `[ (20, 0), (-20, 0) ]` with the player at the origin. Both are exactly
   20 m away, both clear `SPAWN_MIN_PLAYER_DIST_M = 15`, both sit inside
   `SPAWN_ANCHOR_MAX_M = 45`, so nothing but the tie-break can separate them. The
   test pins the equidistance itself (`Math.hypot(20,0) === Math.hypot(-20,0)`),
   so a fixture that broke the tie for an unrelated reason cannot pass, and then
   asserts the winner is index 0 — and, redundantly on purpose, that it is not
   index 1.
2. **`R-11.21: the scan is repeatable (a determinism check, not a tie check)`** —
   the 20-call loop is kept, because it is a legitimate `AGENTS.md` §4 / `R-16.4`
   check that the choice is a pure function of authored anchors and position. It
   is now labelled for what it tests instead of for what it was named.

### Measured

```
$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts
 Test Files  1 passed (1)
      Tests  10 passed (10)
```

**Mutation, applied state read back first:**
```
$ python3 /tmp/mut_f5.py mutate
MUT-mutate 344: if (bestX === undefined || sq <= bestSq) {
MUT-mutate sha=2733077212094258          (clean file: sha=753bc557d71b3489)

$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts
     × R-11.21: an exact tie resolves to the lower-ranked anchor
AssertionError: the lower-ranked index wins an exact tie: expected { x: -20, z: +0 }
                to deeply equal { x: 20, z: +0 }
      Tests  1 failed | 9 passed (10)

$ python3 /tmp/mut_f5.py restore
MUT-restore 344: if (bestX === undefined || sq < bestSq) {
$ diff /tmp/f5-origin-boss-materialisation.ts src/sim/spawn/boss-materialisation.ts
RESTORED IDENTICAL
```

The failure names the rule's own sentence and shows the tie resolving the wrong way
— the higher-ranked anchor winning — which is precisely the deviation `R-11.21`
forbids and which no amount of repeatability could reveal.

---

## F-6 — MEDIUM — the boss now counts inside `R-11.14`'s non-boss count

### What the review claimed

Two docstrings state the exclusion of bosses is *"structural, not a filter that
could be forgotten"* **because a boss has no `Enemy` row**; the materialisation
gave it one, so the prose is false. Measured `enemiesAlive 10 → 11` when the boss
starts. Separately, `caps.ts:31` names a `countsTowardConcurrency` flag *"that does
not exist"* — which the review treated as fake functionality (`AGENTS.md` §5).

### Adjudicated — one claim confirmed, one corrected

1. **Confirmed, and re-measured here** (not relayed): 10 drain-spawned enemies give
   `enemiesAlive = 10`; materialising the boss makes it `11`.
   ```
   PROBE F6b realised=10 before=0 afterDrain=10 afterBoss=11 delta=1
   ```
   (`makeSim` + the real `drainSpawnRequests` + the real `materialiseBossEntity`.)
   There is no filter in `enemiesAlive` — read it at `spawn-drain.ts:393-403`, it is
   a `slots()` count.
2. **Corrected: the flag does exist.** `countsTowardConcurrency` is authored on
   every `EnemyDef` (`content/enemies/types.ts:228`; `true` in all five archetype
   records — `basic-crawler.ts:76`, `fast-skitter.ts:69`, `tank-bulwark.ts:71`,
   `ranged-spitter.ts:85`, `explosive-bloom.ts:78`, `elite-stormshell.ts` et al.).
   What is false is *where the count reads it*: **nothing in `src/` consumes the
   flag**, and the guard module that names it — `sim/spawn/caps.ts:28` — says the
   opposite of what `content/balance/caps.ts:33` claimed, that filtering is *"the
   caller's obligation, not this predicate's"*. So the sentence to go was `content/
   balance/caps.ts:33`, which described a mechanism no counter implements. §5 is
   satisfied by correcting it, not by deleting a real field.
3. **Summons are still correctly excluded, and that half of the old prose is
   preserved rather than flattened.** Only two things write `Enemy` rows in this
   tree (`grep` over `byName.get("Enemy")` writes: `spawn-drain` and
   `boss-materialisation`); a summon never gets one. So the exclusion remains
   structural for summons and is *only* no longer structural for a boss — and the
   corrected text says exactly that rather than reversing the whole claim.

### The side chosen, and why — (b) correct the prose, not (a) implement the flag

Side (a) is not this round's to take, and that is a measured constraint, not a
preference:

- The count's own module (`spawn-drain.ts:enemiesAlive`) is not in the declared
  write scope, and honouring a *per-record* flag needs either the store row to
  carry something that distinguishes a boss (a fifth hashed column — which changes
  `HASHED_FIELDS.Enemy`, therefore `R-16.5`'s fold, therefore the committed golden
  tape, which §10/§11 puts out of reach for a fix round and which the dispatch
  forbids tuning) or a second lookup into the boss store from inside the counter.
- The live test the dispatch told me to check, `R-11.14: the live path NOW exercises
  the concurrency cap — the count is real`, pins `store.slots()` length to
  **exactly** `MAX_ENEMIES_ALIVE` (250) — i.e. it asserts the **raw row count**, not
  the filtered one. Changing the count's semantics under that test is exactly the
  kind of silent divergence §6 forbids.
- Whether a boss should cost the director one spawn is a design call about a hard
  cap (§4 "respect the caps"), so §8 applies: correct the prose, escalate the rule.

**And the chosen side does not contradict that test — measured, not assumed:**
```
PROBE F6 tick=24000 enemiesAlive=250 storeRows=250 bossRows=0
```
A 400 s Survival run reaches the cap without materialising a boss at all, so under
side (b) `alive === 250` still holds. After the prose-only corrections the whole
affected set was re-run:
```
$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts \
      tests/unit/spawn/spawn-caps.test.ts tests/unit/spawn/budget-wiring.test.ts
 ✓ tests/unit/spawn/boss-materialisation.test.ts (10 tests)
 ✓ tests/unit/spawn/spawn-caps.test.ts (8 tests)
 ✓ tests/unit/spawn/budget-wiring.test.ts (19 tests) 22417ms
     ✓ R-11.14: the live path NOW exercises the concurrency cap — 7482ms
 Test Files  3 passed (3)
      Tests  37 passed (37)
```

### What was changed

Docstrings only — no behaviour, no cap, no constant:

- `content/balance/caps.ts` — removed the `countsTowardConcurrency` mechanism claim,
  stated how the count is really produced, and stated plainly that a live gate boss
  is inside it and what that costs.
- `sim/systems/spawn-system.ts` (`concurrentEnemiesAlive`) — replaced *"neither is a
  row in the `Enemy` store … structural, not a filter that could be forgotten"* with
  what is true: structural for summons, **included** for a materialised boss.
- `sim/spawn/spawn-drain.ts` (header and `enemiesAlive`) — same correction, plus the
  note that the claim was retired by the row this diff introduced.
- `sim/spawn/boss-materialisation.ts` — added the consequence where it originates,
  with the measured 10 → 11.

**Scope deviation, stated for the record:** `content/balance/caps.ts`,
`sim/systems/spawn-system.ts` and `sim/spawn/spawn-drain.ts` were **outside this
round's declared write scopes**. All three edits are comment-text only. They were
made because F-6's fix *is* the prose — leaving them would have meant shipping a
finding that the dispatch explicitly ordered fixed. The lead's ratification is
requested, as was requested for `src/sim/combat/enemy-store.ts` in the previous
round.

### Not done — left for the owner

`R-11.14`'s own parenthetical (`docs/design/01-core-rules.md:600`:
*"MAX_ENEMIES_ALIVE = 250 (non-summon, non-boss)"*) still states an exclusion the
code no longer fully honours for bosses. The rulebook is the owner's artifact
(`AGENTS.md` §1) and this round does not edit it; the choice is the owner's — either
amend the parenthetical to *"(non-summon; a materialised boss counts against it
while alive)"*, or instruct that the count honour the authored flag. Option (a) is
not implementable as a side-effect of this diff: it is a hashed-field or
counter-module change with a `R-16.5` consequence, and it would land a behaviour
change nobody asked for (`AGENTS.md` §5).

---

## F-8 — LOW — the headline HP figures do not reproduce from the description given

### What the review claimed

The authors' evidence cited `fsmHp 4762.708333333332 → 3562.708333333332` for one
1200-damage hit, `6844.375000000001` as the pre-fix frozen value, and
`gateBossDefeated` flipping at **tick 10703**. Reviewer: every structural property
reproduces, the absolute numbers do not, and they found no setup that yields them.

### What this round measured — and why they do not reproduce

The figures are not wrong; they are **underspecified**. Boss max HP is
`scaleBossStats`'s output (`R-12.11`):

```
maxHealth = def.baseMaxHealth × (1 + BOSS_HEALTH_SCALE_COEF × (D − 1))
          = 2400 × (1 + 0.5 × (D − 1))      (guardian-rootbeast.ts:245; constants.ts:123)
```

and `D` is the run-time-dependent difficulty scalar (`R-11.5`, read through
`difficulty()` — survival-cadence.ts:289 evaluates it *at the boss's spawn second*).
So two runs of the same boss differ in the headline number by however far `D` had
climbed when the encounter started, and **the tick is part of the value**.
Decoding each figure through that identity:

| figure | source | implied `D` |
|---|---|---|
| `2700.2083333333335` | this round's probe (below) | 1.250173611… |
| `4762.708333333332` | the authors' claim | 2.968923611… |
| `6844.375000000001` | the authors' claim | 4.703645833… |

One identity, one content record, three scalars — the claims are consistent with
each other and with the rule, and none of them is reproducible **from the
description given**, because that description omits `D`. That is precisely the
reproducibility gap F-8 named, and it is the reason they should be restated as
properties, as §6 requires.

### Restated as structural properties, with the exact command

A gate encounter, one `baseDamage = 1200` instance, unresisted (`defenderDR =
defenderResistance = 0`), not crit-eligible, cap `= 0` (`uncapped`):

```
$ cat > /tmp/_probe_f8.test.ts   # makeSim: fixture content, runSeed 0xc1a5_51c0,
                                 # mode "classic", difficulty "Normal", region 2 gate
$ mv /tmp/_probe_f8.test.ts tests/unit/_probe_f8.test.ts
$ pnpm exec vitest run tests/unit/_probe_f8.test.ts
PROBE F8 tick=182 state=PHASE_TRANSITION maxHealth=2700.2083333333335
         beforeFsm=2700.2083333333335 afterFsm=1500.2083333333335
         beforeRow=2700.2083333333335 afterRow=1500.2083333333335
         fsmDelta=1200 rowDelta=1200 fsmEqRow=true
      Tests  1 passed (1)
$ rm tests/unit/_probe_f8.test.ts
```

Every property the fix actually owns, reproduced:

- **the delta is exactly 1200 on both surfaces** — `fsmDelta = 1200`,
  `rowDelta = 1200`, with no floating residue, which is what `damageCapPerHit = 0`
  and zero DR/resistance predict;
- **`fsmHp === rowHp` at both readings**, before and after, so the FSM and the
  health row cannot disagree on this tick (the invariant
  `boss-target-damage.ts:199-200` exists to hold);
- the encounter's own `maxHealth` is what the row carries, not the unscaled
  `def.baseMaxHealth`.

**Reported honestly, including where the review was right and where this round's
setup was weaker than the claim:** the state here is `PHASE_TRANSITION`, not
`ACTIVE`. The damage still lands (`R-8.11` locks `DORMANT`/`INTRO`, not this
state), and none of the three properties depends on the state — but a reader
comparing this against the authors' `ACTIVE` readings should know the probe did not
reach `ACTIVE` within the 300 steps this round was willing to spend.

### The tick-10703 claim — not verified, and why

Not tested. Reaching a gate through a real run needs a **non-zero input tape**, and
that is Blocker A, explicitly out of this round's scope (§10: do not tune the
tape). No number is offered for it, and none should be inferred from the above.

### What this does to the older evidence files

They are **not rewritten** — the dispatch forbids it, and the numbers in them were
real measurements of their own runs, not fabrications. This section is the
correction they need: `6844.375000000001` appears in
`JOB1-OPTION-A-AND-THE-STOP.md:199,219`, `BASELINE-MEASUREMENT.md:221,233-235` and
`JOB1-BOSS-MATERIALISATION.md:99,111,132-133` as an observed value without the `D`
that produced it, and should now be read through the identity above.

---

## Gates run for this round

Every narrow suite the round touched, plus the three tree-wide checks:

```
$ pnpm exec vitest run tests/unit/spawn/enemy-archetype-namespace.test.ts \
      tests/unit/spawn/boss-materialisation.test.ts tests/unit/boss/boss-damage-bridge.test.ts
 Test Files  3 passed (3)
      Tests  29 passed (29)

$ pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts \
      tests/unit/spawn/spawn-caps.test.ts tests/unit/spawn/budget-wiring.test.ts
 Test Files  3 passed (3)
      Tests  37 passed (37)          # includes the live R-11.14 cap test, 7482ms

$ pnpm run typecheck
 tsc --noEmit                        # clean
$ pnpm run depcruise
 ✔ no dependency violations found (302 modules, 1204 dependencies cruised)
$ pnpm run lint
 eslint …  ✔  ·  depcruise ✔  ·  prettier --check .  ✗ (4 files, none of them this round's)
```

**The lint failure, stated without spinning it.** `pnpm run lint` exits 1 on
`prettier --check`, naming `tests/harness/input-tape.ts`,
`tests/headless/campaign-driving.test.ts`, `tests/headless/control-tape.test.ts`
and `tests/unit/combat/store-class-guard.test.ts`. **No file in that list was
touched by this round** — they belong to other work in flight, and one of them
(`campaign-driving.test.ts`) appeared between this round's two lint runs, which is
the in-flight work moving under me. ESLint itself reported nothing, and both
files this round *did* format (`boss-materialisation.ts`,
`enemy-archetype-namespace.test.ts`) pass `prettier --check`. Running
`prettier --write` across the repo would have rewritten another worker's
half-finished files, so it was not done. **The tree is not lint-green, and this
round is not the reason.**

The full `pnpm run test` suite was deliberately **not** run, per the dispatch: the
cap on concurrent writers makes a whole-suite run flip slow tests against their
caps.

## Mutation register — applied-state proof for every claim of non-vacuity

Six mutations, each applied by a script that read the file back before the suite
ran, and each restored with a `diff` against a pre-mutation copy:

| mutation | file | applied state read back | result |
|---|---|---|---|
| `archetypeId: BOSS_DEFS.indexOf(def)` | `boss-materialisation.ts:431` | line 431 + import line, sha `cc14f3584498fb26` | 3 failed / 1 passed; probe resolved 2 hits |
| leak boss profile onto every instance | `damage-system.ts:201` | line 201 inserted, sha `d78fd6205f01133e` | 4 failed / 11 passed; `expected 5 … close to 50` |
| same mutation, old range assertion | test file only | bounds restored in one test | 3 failed / 12 passed — the direction-2 test passed |
| drain `basic: 0 → 42` | `spawn-drain.ts:168` | line 168, sha `ef3bfe30fe016d5d` | 1 failed / 8 passed |
| boss table `guardian: 7 → 99` | `boss-materialisation.ts:185` | line 185, sha `16cdd85fcc36987b` | 1 failed / 8 passed |
| drain `guardian: 7 → 99` (the review's) | `spawn-drain.ts:175` | line 175, sha `ee6235db5efd9eb7` | **16 passed** — unreachable entry |
| anchor scan `<` → `<=` | `boss-materialisation.ts:344` | line 344, sha `2733077212094258` | 1 failed / 9 passed; tie resolved to index 1 |

`AGENTS.md` §6's warning about a mutation that silently never applied is the reason
the hashes and line contents above are part of the record: a passing suite under a
mutation that did not land is indistinguishable from a vacuous test, and the two
prior workers on this job were each fooled by exactly that.
