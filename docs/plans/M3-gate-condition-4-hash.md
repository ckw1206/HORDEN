# M3's gate condition 4 is NOT MET — the progression fold is not connected

**Found by me during T45 verification, after T45's suite passed. Not reported by any worker.**

M3's gate (`15` §3.1) requires: *"An upgrade offer is generated, applied, persisted in-run, and **replayed
to the same hash**."*

---

## The defect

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
progression input is a constant that cannot vary. **The condition that `R-16.5` exists to guarantee would
report success while the state M3 adds is absent from the hash entirely.**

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

**This is dispatched as T48, and M3's gate is NOT signed until it lands.** Condition 4 is the condition the
milestone exists to demonstrate.
"""
git add docs/plans/ && git commit -q -m "M3 gate condition 4 NOT MET: stateHash takes a Progression argument but every real caller passes a hardcoded constant, so the replay test is unfalsifiable; found by me, honestly pre-reported by T45" && echo recorded
