# M3 review round 2 — closure and the round-3 dispatch

**Round 2 produced a blocker, so per §9 the round is not closed by disposition alone** — the fixes for its
findings are themselves unreviewed. **Round 3 reviews them.**

---

## What landed

| Task | Finding | Merged | Verified by me |
|---|---|---|---|
| **T53** | **G1** — the XP chain had no production caller | `3abfac4` | `ExperienceSystem` exists + registered; chain test through `stepSimulation` |
| **T53** | **G2** — `R-10.4`'s fortune never reached the draw | `3abfac4` | `buildOfferInput` now sets it; a fortune modifier changes the screen |
| **T54** | **G6** — T51's state was hash-blind | `0abb784` | flipping `hashed: false` → **5 tests fail** |
| **T54** | **G5** — the draw had no determinism guard | `0abb784` | determinism **40** tests, incl. the level-up-vs-not control |

**Integrated gate at `0abb784`:** lint **0** · typecheck **0** · **113 files / 949 tests** · determinism **40** ·
depcruise **0** · build **0**.

---

## THE MOST IMPORTANT PATTERN OF THIS MILESTONE, now with seven instances

**Every fix that worked made the wrong thing unexpressible. Every defect was "the logic is right and nothing
connects it."**

| # | Instance | How found | Closed by |
|---|---|---|---|
| 1 | M0's one-axis probes | review | vary axes against each other |
| 2 | M2's leak chain | **4 rounds** | T40: *freeing is releasing* |
| 3 | T48 progression in a `WeakMap` | review | moved onto `World` |
| 4 | T49 slot arrays in a `WeakMap` | **enumeration** — T48's fix had a second instance | moved onto `World` |
| 5 | T50 summons in a handle-keyed registry | **T46 disclosed it** | built the design's store |
| 6 | **F1** `applyUpgrade` unreachable | **review round 1** | T51 made the hook **required** |
| 7 | **G1** `ExperienceSystem` did not exist | **review round 2** | T53 built and registered it |

**And the correction to the pattern, which is the actual lesson:**

**T51 fixed instance 6 and introduced instance 8** — it added `modifiers`/`appliedSelections`/`nextModifierId`
to `RunProgression`, which the hash could not see. **Reviewer 94 found it in round 2.**

**So the class is not "workers forget."** It is that **fixing a connection defect creates new state, and new
state needs a classification decision that nothing forces.** T54's widened check is the first mechanism in
this milestone that **forces** that decision, and I verified it fails when violated.

---

## Why F1 and G1 were both found by reviewers and not by me

**I dispatched M3 decomposed by *rule* and by *module*.** Every task had a coherent module scope, every worker
reported honestly, and **no task owned "the run's XP path end to end."**

**F1 was a blocker I had recorded as MET.** G1 was its cause, one layer down. **I verified condition 2 by
reading `applyUpgrade` and its tests — both correct — and never traced a call path from a run start.**

**The rule I am taking forward: a gate condition phrased as a verb ("applied", "persisted", "replayed") must
be evidenced by a call path from the production entry point, not by the existence of a correct function.**
*"Cheap to verify, expensive to assume"* — I assumed, twice, on the same condition.

**And the reason it took a reviewer: I was looking at the artifact. They were looking at the chain.**

---

## Round 3 is dispatched on the fixes

Two reviewers, batch, one frozen revision:

- **97 — the round-2 fixes adversarially.** Verify `ExperienceSystem` really drives the chain; **attack
  T53's own disclosed gaps**: that no orb source exists (so is the fix hollow?), that application is inert
  without a loadout (so is condition 2 met?), and the per-tick allocation T53 flagged against §4.
- **98 — the hash fix adversarially.** Try to add a hash-relevant field the widened check does **not** catch,
  in three shapes; check the fold's read order is deterministic; and ask whether folding `nextModifierId` —
  which T54 itself says is 1:1 with `modifiers.length` today — is **load-bearing or vacuous.**

**Reviewer 97's slice is the one that decides whether M3's gate can be signed**, because T53 disclosed that
nothing spawns orbs and the application step early-returns without a loadout. **If both are true, condition 2
is "connected but inert", and I will record it that way rather than signing.**
