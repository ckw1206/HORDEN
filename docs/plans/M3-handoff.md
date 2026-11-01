# M3 → M4 handoff

**Milestone:** M3 — Build system (`15-roadmap.md` §3.1).
**Revision:** `2559792` (plus T56, in flight).
**Integrated gate:** lint **0** · typecheck **0** · **114 files / 959 tests** · determinism **40** ·
depcruise **0** · build **0**.
**Gate status: NOT SIGNED.** See §2 — one condition is `complete-sim / unverified-in-production`, and that is
§6's named category, which **only the owner can accept.**

---

## 1. What M3 built

The full build pipeline, per `15` §M3: ability records + registry + instance/slots/firing; upgrade and
evolution records + validator; **offer generation** (`R-10.5`'s draw over `STREAM_CHOICE`, `04` §8.2's walk,
`R-9.9`'s ordering, `R-9.11`'s tier ladder); **application** (`applyUpgrade`, the level-up FSM, the loadout);
**evolutions** (`R-10.12`, with `R-5.17`'s cooldown reset and `R-10.8`'s evolved cap); **the ultimate**
(`R-5.15`); **summons** (`R-5.16`); and **`ExperienceSystem`**, the production XP path.

**Rule coverage is 51/51**, measured by test name through `reportFromDisk`.

**Four hash folds were added** — progression, the ability slot arrays, the `Summon` store, and
`RunProgression`'s modifier/selection state — **each verified by breaking it**, not by reading it.

---

## 2. Gate conditions — honestly

| # | Condition | Status |
|---|---|---|
| 1 | An upgrade offer is **generated** from a seeded stream | **MET** — with `R-9.11` tier 3 blocked (§4) |
| 2 | **Applied** to the run | **NOT MET — complete-sim / unverified-in-production** |
| 3 | **Persisted** in-run | **MET** |
| 4 | **Replayed** to the same hash | **MET** — verified by breaking each fold |

### Condition 2 is the one that needs the owner

**Measured, by a reviewer, against a natural run:**

> *"a 3000-tick natural run stays `slots=null`, level 1, XP 0."*

**Two dependencies, both M4's scope:**

- **`startRunLoadout` has no production caller** — it needs the **`R-15.8` creature records that do not
  exist** (`04` §11B; `content/creature` has no record type). Without a loadout,
  `applySelectedUpgrade` early-returns and **`R-10.11`'s application is inert**.
- **Nothing spawns XP orbs** — `spawnXpOrbs`' caller is the enemy-death reward step, which
  **`15-roadmap.md:845` puts in M4.**

**The sim-side chain is complete and tested end to end through registered systems** (`ExperienceSystem` →
`LevelUpSystem` → the required `applySelection` seam → `applyUpgrade`). **The production inputs are M4's.**

**This is exactly §6's "complete-sim / unverified-render"** — here `unverified-in-production`. **I will not
sign it, and I am not building M4's content to make the gate green.** **Owner call.**

---

## 3. What three review rounds found — and what that says about M3

**Four rounds ran. They produced 1 blocker + 4 high + 9 medium/low, and I rejected none.**

**The pattern, with ten instances:**

> **The logic is correct and nothing connects it.**

| # | Instance | How found |
|---|---|---|
| 1–2 | M0's one-axis probes; M2's leak chain | earlier milestones |
| 3 | progression in a `WeakMap` | review |
| 4 | slot arrays in a `WeakMap` | enumeration |
| 5 | summons in a handle-keyed registry | **T46 disclosed it** |
| 6 | **`applyUpgrade` unreachable** (blocker) | review round 1 |
| 7 | **`ExperienceSystem` did not exist** (blocker) | review round 2 |
| 8 | T51 **introduced** hash-blind state *while fixing #6* | review round 2 |
| 9 | T54's check missed nested fields | review round 3 |
| 10 | T55's fix covered 3 of 5+ record folds | review round 4 |

**Two things follow, and they are the milestone's real output:**

1. **A fix reintroduces the class.** T51 fixed #6 and created #8. **Every fix is a new claim.**
2. **Three attempts narrowed the hole before the fourth removed the expressibility.** T48/T49/T50 fixed
   instances; T54 guarded top-level fields; T55 added exhaustiveness to three records; the class still is not
   closed, because **nothing enumerates the projections** — T56.

**And: independently, twice, a reviewer caught the coordinator recording a gate condition as MET when it was
not.** §2's own history — F1, then G1 — plus round 3's H2. **I was looking at the artifact. They were looking
at the chain.**

---

## 4. Owner decisions

**Highest value: O-1.** One line of design unblocks three rules.

| # | Decision | Blocks |
|---|---|---|
| **O-1** | **Define the `essence` effect member** in `11` §5.4 (marked `[NEW — see Deferred]`) | `R-9.11` tier 3, `fallback_essence`, `R-9.6`'s cap conversion, `R-9.7` at the cap |
| **O-2** | **Accept M3's gate as complete-sim** (§2), or hold it for M4's creature records | push eligibility |
| O-3 | `R-5` provenance — M3 builds `sim/abilities/**` but `15` §3.1 never assigns it `R-5` | M2's gate; M4's `Read.` line |
| O-4 | `04` §8.2 step 2 (amended) and step 7 (amended) — confirm my readings | doc contract |
| O-5 | Where balance constants live (`content/balance` does not exist) | — |
| O-6 | `02` §4.4's `Summon` row vs the unbuilt `Lifetime` store | — |
| O-7 | M2's three decisions are still open | M2 push eligibility |

**Full text in `M3-owner-decisions.md`.** **Per §8, if no answer arrives before the next dependency, I take
the minimal option and record it as your call.**

---

## 5. What M4 inherits

**Build on, do not re-derive:**

- **The offer pipeline is complete and deterministic** — `generateOffers` over `STREAM_CHOICE`, folded by
  `R-16.5`, with its own determinism test and a same-seed control.
- **`ExperienceSystem` is registered and correct** — it needs an orb source, nothing else.
- **`record-folds.ts`'s `recordFoldFor<T>`** is the mechanism for any record the fold projects field-wise.
  **Use it; do not hand-write a field list.** T56 is finishing its coverage.
- **The `applySelection` seam is REQUIRED** — a context cannot omit it and compile. **Keep it that way.**
- **M2's standards**: budget `R-10.8`'s cap guard with a test that fails without it; state partials plainly;
  and **for any gate condition phrased as a verb, evidence a call path from the production entry point.**

**Open items M4 must not assume are done:** the loadout (`R-15.8`), the orb source, `R-9.10`'s input surface
(M7), the ultimate's key binding (M7), a summon's ability runtime, and `R-5.12`'s multi-hit-with-summons —
**explicitly NOT tested.**

**Ten non-conditions are listed in `M3-gate-checklist.md` §"What is NOT met".** **They are named, not
silent** — the two that are *checked and owed* (`Projectile`/`StatusEffects`, `R-9.13`) follow the model
`02` §4.4 and `05` §3.5 set.

---

## 6. The handoff signal

**`HANDOFF-COMPLETE: M3` is DEFINED PRECISELY as: M3's implementation, evidence and review rounds are
complete at `2559792`+; the milestone is NOT gate-passed and NOT push-eligible, pending O-2.**

**`END-OF-HANDOFF: M3`**

**M4 has not been started.** No branch, no task, no dispatch.
