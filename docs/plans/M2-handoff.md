# M2 → M3 handoff — combat core

**Milestone:** M2. **Written by:** the M2 working session (coordinator). **Date:** 2026-10-31.
**Status:** **implementation and evidence complete; the gate is PARTIALLY MET and M2 is NOT
push-eligible.** §1 gives the evidence, §3 the honest incompleteness, §4 the three decisions that need
the owner.

**This document does not claim M2 is done.** Three review rounds found nine High-severity defects,
including two in fixes I had personally verified by mutation. What follows distinguishes what is
**verified** from what is **assumed**.

---

## 1. Gate evidence (`15` §3.1's M2 row)

The roadmap's gate, verbatim:

> Damage/status/targeting rules pass headless unit tests; pools round-trip; **plus the §11.3 feel-check
> harness and its §11.5 playtest rows**

### Measured at integration `def0cc2` (tree `5103501`)

```
$ pnpm run lint          exit 0
$ pnpm run typecheck     exit 0
$ pnpm run test          Test Files  78 passed (78)   |   Tests  666 passed (666)
$ pnpm run test:determinism   Tests  24 passed (24)
$ pnpm run depcruise     exit 0    ✔ no dependency violations found
$ pnpm run build         exit 0
$ pnpm run test:browser  7 passed
$ pnpm feel --lab damage exit 0
$ pnpm feel --lab status exit 0
```

### Condition 1 — rule coverage 42/51, measured **by test name**

The committed checker (`tests/unit/combat/rule-coverage.ts:92`) takes IDs from the `it("…")`/`test("…")`
first argument. Measured through it:

```
total M2 IDs: 51 | covered by TEST NAME: 42 | uncovered: 9
uncovered: R-5.1 R-5.2 R-5.3 R-5.4 R-5.5 R-5.12 R-5.15 R-5.16 R-5.17
```

**This number was wrong twice before it was right.** I first reported **42/51** while counting IDs
anywhere in a test file — **including comments** — which credited two IDs by a comment and nothing else
(`zones.test.ts:2`, `health.test.ts:297`). An independent reviewer measured **40/51**; I reproduced it;
T33 then made it a genuine 42.

**All nine remaining are ability/loadout rules** (`R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17`), whose
code is M3's `sim/abilities/**`. **The two that were M2's own — `R-5.13` (AoE) and `R-5.14` (trigger
ordering) — are implemented and named by tests as of T33.**

### Condition 2 — pool non-vacuity, per pooled type: MET

Verified independently by a reviewer: **no pool's round-trip test survives deletion of its `release`.**
Two defects were found and fixed here — `DamageInstancePool`'s invariant was vacuous (round 1) and
`ProjectileStore.despawn` released nothing (T31).

### Condition 3 — determinism: MET

Same seed + tape → identical hash, verified **in both directions**: two runs agree, and a mutated tape
produces a **different** hash.

### §11.5's playtest rows — artifact complete

`docs/evidence/M2/M2-damage-lab.{png,txt,json}` and `M2-status-lab.{png,txt,json}`.

- The **`.json`** carries the tape id, the seed, `contentVersion`, and the state hash **every 60 ticks**
  (`14` line 979). A test **re-derives every recorded hash** from the tape and seed; I proved it
  non-vacuous by corrupting one recorded hash and observing the failure.
- The **`.txt`** is byte-stable across runs.
- **The `.png` is not byte-reproducible** (measured: 2 distinct hashes in 3 runs) — it is a capture of a
  headless-Chromium canvas rasterisation, not sim output. `docs/evidence/M2/README.md` says so and
  **forbids a byte-hash comparison on it**.

### §11.3's legality test

- **(a) its input is something M2 already produces** — the harness drives `stepSimulation` and reads the
  published `RenderSnapshot`.
- **(b) it observes only what M2's exit gate already claims** — damage, statuses, targeting.
- **(c) deleting it would not weaken any later gate** — `15` §11.3.5 deletes `src/render/harness/**` at
  M6, and T38 added a check that the harness is **absent from the production build**.

---

## 2. What three review rounds actually found

**This is the most useful part of the handoff.** Each round found defects the previous round's fixes had
introduced or missed — and **every round found at least one "fix" that was itself defective.**

| Round | High findings | What it says about the process |
|---|---|---|
| 1 | 4 | `Health`'s hash omitted 5 fields; status damage went to the applier; a pool invariant was vacuous; "once per tick" untested |
| 2 | 5 | **A reviewer refuted a number I had published** (42 vs 40); a status container outlived its entity; `R-5.14` was unimplemented; the write-only check was evadable; the status lab **mislabelled which status ticked** |
| 3 | 2 | **Both were in fixes I had personally verified by mutation** — the write-only rule was still evadable by a cast from outside `src/sim/**`, and the status release covered **one of two** slot-freeing paths |

### The dominant failure shape, now with five independent instances

**A rule enforced in one place while a second copy of the path goes unexercised — or enforced by an
enumerated list rather than by the rule itself.**

1. M0's one-axis probes (a bypass lived where two axes crossed)
2. M1's `R-16.6` guard that did not exist
3. `R-7.6`'s boundary duplicated in an untested copy
4. `R-16.3`'s write-only check — **four attempts**, each defeated: no check → evadable text scan →
   evadable nominal type → evadable cast. It finally held when closed **at runtime** (`#private` store),
   not by narrowing the hole again
5. `R-16.6` itself — the lint rule banned **seven spellings** while the rule permits four and forbids the
   rest, and **`**`, which the rule names explicitly, passed lint

**The rule that would have caught all five:** when a check keeps being evaded, **ask whether the
enforcement mechanism is at the right level**, rather than closing the next spelling. A scan enumerates
spellings; a runtime property enumerates reachability.

### Three defects were found *only* by looking where no task pointed

All three by sessions that were not told to look for them:

- **D1** — `GameEvent<K>`'s discriminant silently collapsed to `never` for two catalogue rows and
  **compiled anyway** for two others (`EntityKind` being a branded string absorbed the literal).
- **D2** — `REGISTRY.run` had **zero production callers** while every combat test deep-imported the
  registry, so the real system path was never exercised end-to-end.
- **D3** — the state fold read an empty `byName` map while systems kept their state in `WeakMap`s, so
  `stateHash` folded almost nothing.

---

## 3. Honestly incomplete

1. **Condition 1 is MET for the 42 IDs M2 owns and NOT MET for 9 it does not.** Those nine govern ability
   instances, cooldowns and evolutions; their code is `sim/abilities/**`, which **does not exist yet**.
   **No milestone is both asked to read `R-5` and scoped to implement it** — see §4.1.
2. **`R-5.14`'s trigger *ordering*** is implemented (`src/sim/combat/triggers.ts`), but its **step 3 —
   applying a status from the damage pipeline — has no production caller yet**: statuses are applied by
   the harness and by tests. **This will need wiring when M3 lands abilities.** Stated plainly because
   "the ordering is implemented" and "the ordering runs in a real game" are different claims.
3. **`DestroyQueue.drain`'s unguarded form is CLOSED by T39** — `release` is now required, verified by
   `TS2554: Expected 2 arguments, but got 1`. **But the hole moved rather than closed:**
   `sim.world.handles.free(handle)` is a public `EntityTable` method that bypasses the queue and leaks
   silently, **and no check catches it** — reproduced (`expected 1 to be +0`). **This is the next
   follow-up**, and it is the same "guard at the call site, not the mechanism" shape for the third time.
4. **The `.png` artifacts are not byte-reproducible**, by nature. The reproducible evidence is the `.json`
   and `.txt`.
5. **`15` §11.5 names `artifacts/playtest/`** as the evidence path; the labs write `docs/evidence/M2/`.
   **Recorded, not silently reconciled.** One of the two is wrong and it is the owner's to say which.
6. **Layers L2 and L4 only.** No enemy, boss, world or UI surface exists; M2's browser evidence is the
   harness page, not gameplay.

---

## 4. Three decisions for the owner

### 4.1 The `R-5` gap — the roadmap assigns a rule set to a milestone that does not build it

`15` §3.1's table gives M2 the Read list `R-5–R-8`, and line 712's gate demands **every `R-5.*` ID have a
naming test in M2**. But M2's write scope is `src/sim/combat/**` and `src/sim/systems/**`; the nine
uncovered IDs govern **ability instances**, whose code `15` line 395 assigns to **M3's**
`src/sim/abilities/**`.

**And the roadmap contradicts itself about who else reads `R-5`:** §3.1's table lists `R-5` for **M4** and
**M6**, while **neither milestone's prose `Read.` line mentions it** (M4: `R-11`; M6: `09`, `13` §7/§9,
`02` §9.1). **M3, which builds the ability system, is not given `R-5` anywhere.**

**Proposed correction** (not applied — the gate text is the owner's): narrow M2's Read list to the `R-5.*`
rules it implements, add **`R-5`** to M3's Read list, and reword line 712's gate to *"every `R-6.*`,
`R-7.*` and `R-8.*` ID, plus the `R-5.*` IDs in the milestone Read list."* That makes the gate satisfiable
**and** stops it silently excluding nine rules.

### 4.2 `15` §11.5's evidence path

`artifacts/playtest/M2-damage-lab.{png,json}` is specified; the labs write `docs/evidence/M2/`. Either the
doc or the tool is wrong.

### 4.3 Push authorisation

**M2 is not push-eligible under §7.1 as written**: condition 1 depends on 4.1, and condition 5 has two
documented roadmap contradictions (4.1, 4.2). Conditions 2, 3 and 6 are met; condition 4 is met for
rounds 1–3 with the T39 residual declared rather than hidden.

**I am not pushing M2, and I am not relabelling a partial as a pass.** The nine-ID question and the
evidence-path question are decisions the roadmap reserves to the owner.

---

## 5. What M3 inherits

- **Working:** `src/sim/combat/**` (damage pipeline, AoE, statuses, projectile store, zones), six SystemDefs
  in `src/sim/systems/**`, the trigger dispatch in `combat/triggers.ts`, and the §11.3 harness.
- **To build:** `src/sim/abilities/**` — ability instances, cooldowns, slots, multi-hit, evolutions, and
  the nine `R-5.*` rules that govern them.
- **To wire:** `R-5.14` step 3 — the damage pipeline must apply statuses in production, not only under test.
- **To watch:** the `R-5` Read-list correction in §4.1 should land **before** M3 starts, or M3 will
  implement the ability rules without being pointed at them.

**The question to carry forward, earned five times in this milestone: not "does the check pass?" but
"what would have to be true for this check to be able to fail?"**

---

## 6. Handoff signal

```
HANDOFF-COMPLETE: M2
END-OF-HANDOFF: M2
```

**What that signal means here, precisely:** M2's **implementation and evidence are complete and verified
at `d08c51d`** — lint 0, typecheck 0, **78 files / 666 tests**, determinism **24**, depcruise 0, build 0,
browser 7/7, both labs exit 0. Three review rounds ran and **every finding is fixed or rejected in
writing**.

**What it does NOT mean:** **M2 is not gate-passed and not push-eligible.** Condition 1 is MET for the 42
rule IDs M2 owns and **NOT MET** for nine that belong to M3's unimplemented `sim/abilities/**`, and the
roadmap contradicts itself about who reads `R-5` (§4.1). §4.2 is an unreconciled evidence path. **§4.3
is a push decision reserved to the owner.**

**§3.3's follow-up is named, reproduced, and open:** `sim.world.handles.free(handle)` bypasses the store
release with no check.

**The coordinator did not sign the gate**, because the two things blocking it are the owner's to decide,
and relabelling a partial as a pass is the specific overclaim this milestone already produced three times.
