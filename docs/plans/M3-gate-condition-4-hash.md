# M3's gate condition 4 is NOT MET — the progression fold is not connected

**Found by me during T45 verification, after T45's suite passed. Not reported by any worker.**

M3's gate (`15` §3.1) requires: *"An upgrade offer is generated, applied, persisted in-run, and **replayed
to the same hash**."*

---

## The defect — stated precisely, after correcting my own first version

**My first draft of this document said the fold was not load-bearing. That was wrong, and I measured it
before publishing the claim.**

```ts
stateHash(world, { level: 1, xp: 0 })     -> 2960073830139788481n
stateHash(world, { level: 40, xp: 9999 }) -> 13933051065903678462n
```

**Different progression → different hash. `R-16.5` step 4's fold is implemented correctly** and it does mix
the value it is given. **The defect is not in the fold; it is in what feeds it.**

**`stateHash` accepts a `Progression` argument. Every real caller passes a hardcoded constant.**

```ts
// src/app/dev/lab-recording.ts:62
const LAB_PROGRESSION: Progression = { level: 1, xp: 0 };
// src/app/dev/debug-host.ts:38
const DEV_PROGRESSION: Progression = { level: 1, xp: 0 };
```

Both are **frozen at run start and never updated.** `stateHash(world, progression)` is called with a
literal that no run ever mutates.

**And nothing connects the run's real progression to the hash.** `grep` for the progression accessor
(`world-progression`) across `sim/hash/**` and `sim/step.ts` returns **nothing.**

## Why this is worse than a missing feature

**The gate's replay test would PASS.** Same seed → same tape → same hash, every time — because the
progression input is a constant that cannot vary. **The replay passes for a reason unrelated to whether M3's
progression state is hashed: the constant is hashed, always to the same value.**

**So M3's own state is genuinely absent from the replay hash** — not because the fold drops it, but because
**no caller ever hands it the run's real level and XP.** `grep` for the progression accessor across
`sim/hash/**` and `sim/step.ts` returns nothing; the only two callers are dev-lab paths passing literals.

**A run can level up 49 times and the replay hash will not move by one bit.**

This is the exact defect shape that has now recurred in this repository **six times**:

| # | Instance | Why green |
|---|---|---|
| 1 | M0's one-axis probes | the bypass lived where two axes crossed |
| 2 | M1's nonexistent `R-16.6` guard | the rule had no check at all |
| 3 | `R-7.6`'s duplicated boundary | one copy of the path was untested |
| 4 | `R-16.3`'s write-only check (4 attempts) | a type-level guard is not a runtime one |
| 5 | M2's leak chain (4 attempts) | the guard was at the call site, not the mechanism |
| 6 | **M3's progression fold** | **the hash input is a constant, so determinism is unfalsifiable** |

**A determinism test whose only variable cannot vary is not evidence of determinism.** It is the
`AGENTS.md` §6 control-variable rule applied to the gate itself: *"Before trusting a null result, verify your
control variable actually varies the thing it claims to vary."*

**And this correction is itself the lesson.** I wrote "the fold is not load-bearing" from reading two call
sites — a conclusion that *felt* like the same defect shape as the previous six, which is exactly why I
believed it. **One probe falsified it in under a second.** The real defect was one layer out, and the
pattern-matching that made the wrong diagnosis feel right is the same mechanism that has produced every
overclaim in this milestone.

## What T45 said, and why it is not a failure

T45 **reported this honestly**, in the concerns list, before I found it — the first item reads:

> *"`World.progression` row does not exist (`02` §2.2) and `sim/bootstrap` is outside the write scope, so
> `RunProgression` is held in a per-world `WeakMap`… **Its fields are therefore NOT folded into the `R-16.5`
> state hash** (`sim/hash` is another task's owner). The design (`04` §1672) requires the applied-count map
> and ability levels in the hash; that integration is outstanding and outside this task."*

**T45's write scope excluded `sim/hash/**` and `sim/bootstrap.ts`, so it could not fix this** — and it said
so rather than leaving it to be discovered at the gate. **That is the behaviour the process is for.**

**What it did not do — and could not have — is flag that the gate's own replay test is therefore
unfalsifiable.** That is the coordinator's read, and it is now recorded.

## The fix, and who owns it

**Not a T45 fix.** The work is:

1. **Add a `progression` row to `World`** (`02` §2.2's world table has none) — a design-doc amendment
   (§5) plus the code, in one change.
2. **Make the hash read it** instead of taking a caller-supplied constant, so the fold cannot be bypassed
   by forgetting to pass it — the **"unexpressible, not merely discouraged"** standard M2's leak chain
   finally reached after four attempts.
3. **Fix both dev callers** to pass the run's real progression.
4. **Add the negative-direction test**: a run whose progression *differs* must hash *differently*. Without
   that test, the fix is unverified — and the current suite proves exactly why: **every existing
   determinism test passes against a constant.**

## CLOSED by T48 at `2eb14d2`

**T48 chose option (a) — the strongest of the three.** `World` now carries a `progression` row and
**`stateHash(world)` takes no progression argument at all**:

```ts
export function stateHash(world: World): bigint      // state-hash.ts:210
```

**There is nothing left to forget.** All three dev call sites now pass only the world. The previous
signature let a caller omit the run's progression; that form no longer exists, which is the
*"unexpressible, not merely discouraged"* standard M2 reached after four attempts.

### The evidence that matters: the test reproduces the defect

T48's test mutates the row directly:

```ts
world.progression.level = 2;              expect(stateHash(world)).not.toBe(h0);
world.progression.xpTotal = 5;            expect(stateHash(world)).not.toBe(h0);
world.progression.appliedCounts.push(...); expect(stateHash(world)).not.toBe(h0);   // 04 §1672
```

**I verified it catches the defect by re-introducing it** — replacing `const run = world.progression` with
a constant, which is exactly the pre-fix situation:

```
× level, XP and the applied-count map are hashed from world.progression (R-16.5 step 4)
Tests  1 failed | 25 passed
```

**So the fix is real and the test would have caught the original defect.** That was the acceptance criterion
I set, and it is met.

### T48 also corrected the fold ORDER to match the rule

`R-16.5` reads: *"…the run state enum; **the player level and XP; and the four gameplay RNG stream states**"*.
Progression previously folded **after** the streams. T48 inserted a `step4-progression` step **between**
them — **the order the rule states** — and regenerated `tests/fixtures/replays/golden.bin` and the two
`docs/evidence/M2/*.json` hashes, per `14` §6.5 (a rule change regenerates the tape in the same change).

**That is not moving the goalposts to make a red test green** — the *encoded expected hash* changed because
the **fold's domain and order changed by rule**. The rule was already written before the fix; the code
conformed to it. **I checked the rule text myself rather than accepting the claim.**

### What remains unfolded — reported, not dropped

`04` §1672 requires **the slot arrays (ability levels)** in the hash too. They are **not reachable in T48**:
the ability layout lives in a per-world `WeakMap` (`slotsByWorld`, `ability-system.ts:45`) and
`src/sim/abilities/**` was outside its write scope.

**So `04` §1672 is PARTIALLY met**: applied-count map ✅, slot arrays ❌. **Same change shape as the
progression row** — and the same `WeakMap` side-channel the hash cannot see. **Dispatched as T49.**

**M3's gate condition 4 is now exercised for progression.** It is **not** yet complete for the build's
ability levels, which is what `04` §1672 also asks for.
"""
git add docs/plans/ && git commit -q -m "M3 gate condition 4 NOT MET: stateHash takes a Progression argument but every real caller passes a hardcoded constant, so the replay test is unfalsifiable; found by me, honestly pre-reported by T45" && echo recorded
