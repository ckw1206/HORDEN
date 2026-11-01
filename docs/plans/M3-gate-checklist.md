# M3 — Build system: gate checklist

**Gate (`15` §3.1), verbatim:** *"An upgrade offer is generated, applied, persisted in-run, and replayed to
the same hash."*

**Recorded at `0abb784`.** Integrated gate: lint **0** · typecheck **0** · **113 files / 949 tests** ·
determinism **40** · depcruise **0** · build **0**.

---

## Condition 1 — an upgrade offer is GENERATED from a seeded stream: **MET**

`generateOffers(input, rng, synergy, defs, drawnThisScreen)` draws `u ∈ [0,1)` from **`STREAM_CHOICE`**
(`R-10.5`), walks tiers in `04` §8.2's ascending order, draws within a tier by the synergy-weighted CDF in
ascending `upgradeDefId`, and excludes already-drawn ids (`R-9.9`).

**Verified end-to-end against the shipped catalogue, from a fresh seed:**

```
drawn = 3    ids = up_attr_crit,up_attr_damage,swift_stride
reproducible = true          # same seed -> identical screen
```

**And now reachable in production** — `ExperienceSystem` (T53) drives the gate from a real run.

**`R-9.11` is PARTIALLY implemented**, and this is **not** papered over: tiers (1) and (2) work; **tier (3) is
blocked** because `fallback_essence` needs the `essence` effect member that `11` §5.4 marks
`[NEW — see Deferred]`. `OfferResult.unfilled` **reports the shortfall rather than fabricating a card.** The
degenerate case cannot occur with the shipped catalogue. **Owner decision O-1 unblocks it.**

## Condition 2 — APPLIED to the run: **NOT MET — complete-sim / unverified-in-production**

**This condition was false twice, and both times an independent reviewer found it.**

**First false state (round 1, F1):** `applyUpgrade` was unreachable — `LevelUpContext.applySelection` was
**optional** and the production context omitted it, so `LU_APPLY` was a silent no-op. **T51 made the hook
REQUIRED and supplied it.** I verified it by restoring the pre-fix no-op: **3 tests fail.**

**Second false state (round 2, G1):** the *whole chain* had no production caller — **`ExperienceSystem` did
not exist**, so a real run never earned XP, never queued a level-up and never generated an offer. **F1 was
the symptom; G1 was the disease.** **T53 built and registered `ExperienceSystem`** (`02` §5.3 row 12,
order 1125).

**Now true in the sim:** `ExperienceSystem` collects an orb, banks XP, crosses the threshold and queues a
level-up; `LevelUpSystem` generates the screen; a delivered selection reaches the **required** `applySelection`
seam and runs `applySelectedUpgrade`.

### But round 3 showed it holds **only through test-only entry points**

**Reviewer 97, with a control arm:**

> *"`applySelectedUpgrade` early-returns on null slots; in production no loadout is ever built
> (`startRunLoadout` has no caller) so nothing is applied; **control with a loadout applies
> (`appliedCounts` 0→1)**. Gate condition 2 'applied to the run' **holds ONLY through test-only entry
> points** (`startRunLoadout` + `deliverLevelUpSelection`, both callerless in `src/`)."*

**And the XP chain's input never occurs in a real run:** *"a natural run earns 0 XP over 600 ticks; a seeded
orb gives xp=12/level=2 (control)."*

**So condition 2's verbs — "applied to the run" — are satisfied in the sim and not in a run.**
`startRunLoadout` needs the `R-15.8` creature records that do not exist (`04` §11B), and the orb source is
the enemy-death reward step, which `15-roadmap.md:845` assigns to **M4**.

**Both dependencies are M4's scope, so building them here would be §5 scope creep.** **The honest status is
`complete-sim / unverified-in-production`, which is §6's named category.**

**Owner decision required:** accept M3's gate as `complete-sim / unverified-in-production` (§6's named
category, which the owner must accept explicitly), **or** hold the gate until M4 lands `R-15.8` creature
records and the orb source.

**I will not sign condition 2 as MET.** I recorded it MET twice before and both times a reviewer found it
false; the third time it was caught again, and the pattern is clear enough that I am not repeating it.

## Condition 3 — PERSISTED in-run: **MET**

`World` carries `progression` and `slots`, so the build survives across ticks and region transitions;
`R-5.17`'s cooldown persistence is structural (no method levels up *and* resets). `ExperienceSystem` runs
every `RUN_ACTIVE` tick and is registered in `REGISTRY`.

## Condition 4 — REPLAYED to the same hash: **MET**

**This was the condition that was not actually exercised, and it took four tasks to make real.**

| State | Folded | Evidence (how I proved it) |
|---|---|---|
| tick, stores, run state (`R-16.5`) | ✅ | pre-existing |
| player level + XP | ✅ | T48 — restoring the constant → **1 test fails** |
| ability slot arrays (`04` §1672) | ✅ | T49 — disabling the step → **4 tests fail** |
| per-run applied-count map (`04` §1672) | ✅ | T48 |
| `Summon` store (`02` §4.4) | ✅ | T50 — dropping it from the fold order → **5 tests fail** |
| `modifiers`, `appliedSelections`, `nextModifierId` | ✅ | T54 — flipping `hashed` to false → **5 tests fail** |

**Every fold above was verified by breaking it**, not by reading the code. `pnpm run test:determinism`:
**40/40**, including **the drawn screen's own determinism guard** (`level-up-draw-hash.test.ts`, T54) with
the same-seed level-up-vs-not control that reviewer 96 designed.

---

## Rule coverage: **MET, 51/51**

`M3_UNCOVERED = []`. Measured by **test name**, whole-token, through `reportFromDisk`.

---

## The enforcement-mechanism table (`AGENTS.md` §2)

**Three rules are enforced only by `typecheck` or `lint`, and one only by `test:determinism`.** A session
running only `pnpm run test` would see green on all of them. Recorded, not assumed.

| Rule | Enforced by | Caught by `pnpm run test` alone? |
|---|---|---|
| Layer boundaries (§3) | `depcruise`, run by `lint` | **no** |
| `R-16.6` banned `Math`/`**` in sim | **lint allow-list** | **no** |
| `R-16.5` fold completeness | **manifest `satisfies` typing → compile error** | **no** — needs `typecheck` |
| Hashed-vs-design agreement | `hashed-reachability` tests (T50) | **yes** |
| **Every `RunProgression` field is a decision** | `run-state-coverage` tests (T54) | **yes** |
| Store-release on free | `EntityTable.free` runs the release (M2 T40) | n/a — structural |
| Rule-ID coverage | `coverage-report.test.ts` | **yes** |
| Determinism (seed+tape→hash) | `test:determinism` (40 tests) | **no** — separate script |

---

## What is NOT met, stated plainly

- **N-1** `R-9.11` tier 3 — blocked on the `essence` effect member (`11` §5.4 `[NEW — see Deferred]`).
  **Owner decision O-1.**
- **N-2** `R-5.15`'s FROZEN/STUNNED gate — **no such status kind exists.** The phase gate and a `frozen`
  boolean are implemented and tested; the STUNNED mapping is not authored. **Not papered over.**
- **N-3** The ultimate's key binding is a constant; the L3 input service is **M7**.
- **N-4** A summon's own ability does not fire; `R-5.12`'s multi-hit-with-summons is **NOT tested.**
- **N-5 (now load-bearing for condition 2)** **`startRunLoadout` has no production caller** (needs `R-15.8` creature records, M4). Consequence:
  **`R-10.11`'s application is inert in a real run**, and the base stat block is empty so `fortune` and
  `pickupRadiusPct` reflect in-run upgrades only. The **orb source** is also unbuilt (`spawnXpOrbs`' caller is
  the enemy-death reward step), so `ExperienceSystem` finds no orbs in a real run **yet**.
- **N-6** `02` §4.4's `Summon` row carries `lifetimeRemainingTicks` that the design puts in an unbuilt
  `Lifetime` store. **Owner decision O-6.**
- **N-7** `R-9.10`'s banish/reroll — the **sim side is built and inert**; the input surface is **M7.**
  Recorded in `05` §3.5 with the `streamAfter` dependency.
- **N-8** `04` §8.2 step 7's `streamAfter` contract is not honoured (the live stream is advanced in place).
  Observable result equivalent and hash-folded; **amended in `04` §8.2 step 7.**
- **N-9** Balance constants live in `src/sim/upgrades/constants.ts`; `content/balance` does not exist.
  **Owner decision O-5.**
- **N-10** `R-9.13`'s discard is correct and **unreachable until M5** sets `RUN_RESULTS`. **Amended in `05`
  §3.5.**
- **N-11** A per-tick allocation in `ExperienceSystem` (the stat block's copy-and-sort) **while orbs exist.**
  T53 flagged it rather than fixing it, since no rule fixes the caching point. **Recorded as a real §4
  exposure, not dismissed.**

---

## Gate status: **NOT SIGNED**

**All four conditions are now MET in the sim.** Two conditions were **false when I first recorded them MET**
— condition 2 twice — and **both times an independent reviewer found it, not I.**

**M3 is `complete-sim / unverified-render`** (§6): there is no browser surface for a level-up offer at this
milestone (`14` §15), and the offer screen has no UI consumer. **The owner accepts that explicitly, or it is
not push-eligible.**

**Round 2 produced a blocker (G1)**, so per §9 the review round has **not** closed. **A round 3 reviews
T53/T54** — the fixes for round 2's findings — before the gate can be signed.
