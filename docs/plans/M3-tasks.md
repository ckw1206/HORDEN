# M3 — Build system: task breakdown

**Gate, verbatim (`15` §3.1):**

> An upgrade offer is generated, applied, persisted in-run, and replayed to the same hash

**Goal (`15` §M3).** A level-up offer is generated from a seeded stream, applied to the run, and replays
to the same hash.

**Read.** `04` in full, `11` §2–§8, `01` `R-9`/`R-10`/`R-16` — **plus `R-5`**, which governs the ability
system M3 builds. `15` does not currently give M3 `R-5`; see
`docs/plans/M2-M3-R5-read-list-correction.md`. **T-fixes below are dispatched with `R-5` included
deliberately.**

**Write scope.** `src/content/abilities/**`, `src/content/upgrades/**`, `src/content/evolutions/**`,
`src/sim/abilities/**`, `src/sim/upgrades/**`, `src/sim/progression/**` (level-up/choice path only),
`src/content/keys/**`, `src/content/registry/**`, `tests/unit/build/**`.

---

## Rule inventory — 28 IDs (measured)

| Group | Count | IDs |
|---|---|---|
| `R-9` experience, orbs, level-up, choice generation | **13** | `R-9.1`–`R-9.13` |
| `R-10` upgrades, rarity, eligibility, application, evolutions | **15** | `R-10.1`–`R-10.15` |
| `R-5` ability system (the nine M2 could not own) | **9** | `R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17` |
| **Total M3-owned** | **37** | |

**The gate's coverage condition is measured the way M2's is** — by **test name**, whole-token, through
`reportFromDisk`. A test named `R-9.1` does not credit `R-9.11`.

---

## Sequencing

**Dependencies are real, not stylistic.** The ability instance must exist before anything can fire it;
fire ordering needs slots; evolution resolution needs the upgrade catalogue; replay needs all of it.

| # | Task | Depends on | Why this order |
|---|---|---|---|
| **T41** | Ability definitions as data + behaviour registry; the runtime ability instance; slots and the starting loadout | — | Everything else fires abilities. `R-5.1`–`R-5.3`, `R-5.17` |
| **T42** | The firing path: cooldowns, attack interval vs cooldown, global cooldown, fire ordering, multi-hit | T41 | `R-5.3`–`R-5.5`, `R-5.12`; needs instances and slots |
| **T43** | Content loader + validator + registry for abilities/upgrades/evolutions | T41 | `R-10.1`, `R-10.14`; the loader is what makes "data, not code branches" real |
| **T44** | Offer generation: eligibility, rarity walk, draw algorithm, fallbacks | T43 | `R-9.9`, `R-9.11`, `R-10.2`–`R-10.6`, `R-10.9`, `R-10.10`, `R-10.13` |
| **T45** | Application: level-up state machine, XP/orbs, stat recompute, slot accounting | T44 | `R-9.1`–`R-9.8`, `R-9.12`, `R-9.13`, `R-10.7`, `R-10.8`, `R-10.11` |
| **T46** | Evolutions; ultimate; summons | T45 | `R-10.12`, `R-5.15`, `R-5.16` — all three need the applied-build state |
| **T47** | Persistence in-run + replay to the same hash; the gate artifact | T46 | the gate's own wording |

**Cross-milestone wiring M3 must also do:** `R-5.14` step 3 — **the damage pipeline must apply statuses in
production**, not only under test. M2 implemented the ordering in `src/sim/combat/triggers.ts` but nothing
calls it from a real ability. **T42 owns this.**

---

## Gate conditions to meet

1. **An upgrade offer is generated** — from a seeded `STREAM_CHOICE`, reproducible across runs
   (`R-10.5`'s walk, `R-9.9`'s pool).
2. **Applied to the run** — `applyUpgrade` mutates slot/stat state and recomputes derived stats
   (`R-10.11`), and the effect is observable.
3. **Persisted in-run** — the build survives across ticks and region transitions (`R-5.17`).
4. **Replayed to the same hash** — the `R-16.5` fold covers the new state, and a **replay test proves
   it**: two runs of the same seed+tape agree, and a **mutated tape differs**.

**Condition 4 is the one that bit M2 twice.** The fold must include the new mutable state, and the
negative direction must be tested — a determinism test that passes because it hashes nothing is a defect.

---

## What M3 inherits from M2 — the standards, not just the code

Three review rounds in M2 produced these, each earned by a defect that survived a "verified" claim:

1. **Vary axes against each other, not sequentially.** The bypasses lived where two axes crossed.
2. **Test both directions.** A one-directional test cannot find a rule that rejects legal input.
3. **Verify a mutation actually applied** before believing its result. Five mutations silently failed to
   apply in M2, each time producing a green run that would have "confirmed" a sound invariant.
4. **A rule with no check is a rule that will be dropped silently.** If the check does not exist, writing
   it is part of the change.
5. **A fix that narrows a hole has not closed it.** Every M2 fix that held made the wrong thing
   **unexpressible**; every fix that failed narrowed a hole. Ask *"can a caller still get this wrong by
   forgetting?"* — if yes, the guard is at the wrong level.
6. **A passing test on one path reads exactly like coverage of the rule.** Enumerate the paths and give a
   per-path verdict, in writing.
7. **Adjudicate findings against the code, never relay them.** A false finding that gets "fixed" is worse
   than no review.
