# M2 blocking defect D2 — `stepSimulation` does not execute the systems

**Found by T26, verified by the coordinator. This blocks M2's gate.**

## The defect

`AGENTS.md` and `15` §5 both treat `stepSimulation(sim, dtTicks, input)` as **the** simulation step.
It is not one:

```ts
// src/sim/bootstrap.ts:326
export function stepSimulation(sim: Sim, dtTicks: number, input: InputFrame): void {
  ...
  for (let i = 0; i < dtTicks; i += 1) {
    world.tick += 1;
    if (runTimerAdvances(world.run.phase)) {
      world.run.runTimeS += 1 / TICKS_PER_SECOND;
    }
  }
}
```

It advances **the tick counter and the run timer, and nothing else.** The seven registered systems —
targeting (600), projectile (800), collision (900), damage (1000), health (1100), status-effect (1100),
cleanup (1300) — are executed only by `REGISTRY.run(sim, input, phase)`, which is invoked **from tests
via a deep import** (`@/sim/systems/registry`).

## Measured, not inferred

```
$ grep -rn "REGISTRY.run" src/ --include=*.ts | grep -v "\.test\."
                                    <- ZERO production callers

callers of REGISTRY.run, by file:
  tests/unit/combat/damage-system.test.ts     4
  tests/unit/combat/systemstest.ts            -   (systems.test.ts)
  tests/unit/combat/health.test.ts           15
```

**Zero production code calls the systems.** Every M2 rule I verified this session — the `R-6.13` stage
order, `R-5.6`'s tie-breaks, `R-8.4`'s stacking, `R-7.6`'s death window, `R-5.11`'s pierce — was verified
by driving `REGISTRY.run` from a test. **None of it is reachable by running the game.**

## What this means for the gate, stated plainly

`15` §5's M2 goal is:

> Damage, statuses, targeting, projectiles and death obey the rulebook, headlessly — **and are visible
> to a human in the §11.3 feel-check harness, which is this milestone's own evidence that they read on
> screen.**

**The second half cannot be satisfied, and the first half is weaker than it reads.** The headless suite
is green, but it is green *about modules*, not about a simulation: `createSim` + `stepSimulation` — the
pair the determinism suite and every replay depend on — produce a world in which **combat never
happens**. `pnpm run test:determinism`'s 13/13 passes for the same reason: the golden tape replays a
tick counter and a timer.

This is `AGENTS.md` §4's *"any value that differs between two runs of the same seed is a defect"* seen
from the other side — and §6's *"a test that still passes when the implementation body is deleted is a
defect"*, in its largest possible form: **delete all seven systems and every test except the combat
unit tests still passes.**

## Why this was not caught earlier — the honest account

Three checks I ran were each correct and each blind to it:

1. **Mutation testing** asked "if I break this rule, does a test fail?" — always answered through
   `REGISTRY.run`. It proves the *rule* is enforced, never that the rule runs.
2. **`pnpm run test -- combat`** counts 55 files / 540 tests. Every combat test imports the registry
   directly, so the count is real but says nothing about the step API.
3. **The determinism suite** replays through the public API and passes — because with no systems wired,
   two runs trivially agree.

The generalisable question, and the fourth time this shape has appeared in this project: **for each
integration point, ask which test would fail if the two halves were never connected.** A suite that
tests both halves separately cannot answer that.

## The three options

**(A) Wire the systems into `stepSimulation` — recommended.** `stepSimulation` calls
`REGISTRY.run(sim, input, world.run.phase)` inside its tick loop. One call site; the systems are already
ordered and phase-masked. This is what the M1 comment at `bootstrap.ts:322-324` already promises
(*"this entry point is the one they are called from"*) and what `15` §5's write scope implies by
putting `src/sim/systems/**` in M2.

- **Cost:** small. **Risk:** it changes `stateHash` for any world with live combat entities — the golden
  tape must be regenerated, and that regeneration is *the* evidence the seam is live.
- **Scope:** `src/sim/bootstrap.ts` is not in M2's written scope, so **this needs the owner's word or a
  scope amendment**. It is also arguably M1's seam that M1 delivered half of.

**(B) Expose `REGISTRY.run` on the sim barrel and have the harness call it.** Smallest change, but it
**institutionalises the defect**: the game's real step path would still not run combat, and render would
have to drive gameplay itself — a §3 violation ("render never writes gameplay state").

**(C) Defer the harness and report M2 as "complete-sim / unverified-render".** Legal only if the
headless half is genuinely complete. **It is not** — the headless half is green about modules and empty
about simulations, so this would be reporting a defect as a limitation.

## Recommendation

**Option (A)**, as an **M2.5 fix that runs before M2's gate is called passed** — the same pattern the
owner already approved for M0.5. It is the difference between "the combat rules are correct" and "the
game runs combat", and only the second is what M2's goal claims.

**Raised to the owner as Q-24.** Per §8, if unanswered when I reach the gate, I take **(A)** — the
smallest reversible option that does not institutionalise the defect — and record it as the owner's call.


---

## The snapshot half of D2 — and why the mismatch is real, not a misreading

T26 also reported no `RenderSnapshot` **producer** exists. Verified: `grep -rn "RenderSnapshot" src/`
matches only the L0 declaration (`core/contracts/index.ts:48`), two re-exports, and comments. **Nothing
constructs a value.**

T26 read `15` §5's write scope and concluded `src/sim/snapshot/**` is *"explicitly M6's scope"*. **That
reading is half right and worth correcting, because the correction sharpens the finding.**

- `15`'s M6 row **does** list `src/sim/snapshot/**`.
- But `15` at line ~1020 resolves that listing explicitly: *"**`src/sim/snapshot/**` stays in M6's scope
  for a different and smaller reason** — the packed entity block and the `alpha` interpolation contract
  are read at M6's boundary and any *shape* correction discovered while wiring the renderer lands there.
  That is a conditional edit, not a scheduled deliverable: **if the snapshot shape proves sufficient as
  specified, M6 writes nothing in `src/sim/snapshot/**` at all**."*

So M6 owns a **contingent shape correction**, not the producer. And `15` §2.2 says why that matters:

> `02` §9's `RenderSnapshot` + `UiProjection` contract means the entire sim can be built and tested
> **headless** while `09` builds rendering against a fixture snapshot … **This is the single
> highest-leverage property in the design**, and the roadmap protects it by making the snapshot type an
> M1 deliverable, not an M5 discovery.

**The design's stated position: the snapshot is the integration seam, the type is M1's, and rendering is
supposed to be developable against a fixture.** §11.3's legality test says the harness may read it
*"because `02` §9.1 fixes that contract at **M1** and `M1`'s exit gate already exercises it
headlessly."*

**Measured reality: no producer exists, and M1's exit gate never exercised one.** So §11.3's premise
(a) — *"its input is something M already produces"* — **is false at M2**, and the fault is not M6's
scope discipline. Either:
- **the producer belongs to the milestone that first needs it** (M2, for the harness), which means
  `src/sim/snapshot/**` belongs in M2's write scope and the roadmap owes an amendment; or
- **`M1`'s exit gate overclaimed** when it was reported as exercising the snapshot contract.

Both are design-doc problems, and per §8 the coordinator cannot settle them by implementing around them.

## The honest state of M2, in one paragraph

**The combat rules are implemented and independently verified — I mutation-tested the stage order, the
targeting tie-break, the status eviction, the death-window boundary, the projectile motion order, the
pool `release` non-vacuity and the drop-at-cap policy, and every one is genuinely pinned.** What is *not*
true is that the game **runs** any of it: `stepSimulation` never calls the systems, and the systems have
zero production callers. That makes M2's headless evidence **green about modules and empty about
simulations**, and makes §11.3's harness impossible without a sim-side change the brief forbade. **M2 is
therefore not at its gate, and I am not reporting it as such.**

---

## D2's third layer: combat state is invisible to `stateHash` (D3)

T27 wired the seam and then flagged, unprompted and correctly, that the regenerated golden tape stayed
**byte-identical (370 B, hash unchanged)** — the exact red flag the brief told it to report rather than
explain away. I verified the diagnosis and it is right, with a consequence wider than the tape:

**Two store systems exist, and the hash reads only one.**

| | Where state lives | Who reads it |
|---|---|---|
| `R-16.5`'s fold | `world.stores.byName` (`state-hash.ts:216`) | `stateHash()` |
| M2 combat | a per-`World` `WeakMap` in each system file (`health-system.ts:36`, `projectile-system.ts:49`, `status-effect-system.ts:18`, …) | the systems themselves |

**So `R-5`/`R-6`/`R-7`/`R-8` state — health, shields, statuses, projectiles, zones — is not hashed at
all.** Measured consequence: **combat can diverge between two runs of the same tape and `stateHash`
will not notice.** That is precisely the failure §4 and `R-16.5` exist to prevent, and it is the same
shape as the `R-16.6` gap: a rule that is correct, cited everywhere, and unenforced in the one place
that matters.

**It also explains why the tape cannot move the hash.** The tape seeds `world.stores.byName` with
`Health`/`Lifetime` SoA stores and enqueues no damage; the systems read their own WeakMaps. **Even with
the seam live, no system mutation reaches a folded field.** Wiring D2 was necessary and not sufficient.

**T27 declined to fix this and was right to.** Unifying the stores (or folding the system stores into
`R-16.5`) is an architecture change across ~10 files plus every hash golden — well outside its write
scope, and a design-doc decision about *which* store is authoritative (`02` §4.4 owns the store table).
Named as **Q-25 / D3** and left for the owner, because the two candidate fixes are not equivalent:

- **(A) Unify** — the systems read/write `world.stores.byName` like every other store. Correct by
  construction and makes the hash complete, but touches every M2 system and every stored schema.
- **(B) Fold the system stores into `R-16.5`** — smaller, but hashes a structure the rulebook's store
  table does not name, and `R-16.5` is owned by `01` (a rulebook amendment, not a doc amendment).

**M2's honest gate position, final:** the rules are implemented and independently verified; the seam is
now live and non-vacuous (deleting it fails 4 tests); **but combat state is not hashed, so no replay or
golden tape actually validates combat determinism.**

---

## D3, fully characterised: the hash folds an empty Map

While preparing the fix I measured one level deeper, and the defect is larger than "split-brain":

```ts
// src/sim/bootstrap.ts:288
stores: { byName: new Map() },
```

**`world.stores.byName` is constructed empty and nothing in production ever populates it:**

```
$ grep -rn "byName.set" src/ --include=*.ts | grep -v "\.test\."
                                    <- ZERO production writers

byName.set callers, by file:
  tests/unit/combat/systems.test.ts
  tests/unit/combat/health.test.ts
  tests/harness/component-seed.ts     <- test-only
```

So the chain is:

1. `R-16.5`'s fold iterates `HASH_STORE_ORDER` and reads `world.stores.byName.get(storeName)`
   (`state-hash.ts:215-219`).
2. `byName` is **empty in every production world**.
3. The 21 stores `02` §4.4 declares are therefore **all unhashed in practice** — not just combat's.
4. The combat systems keep their state in per-`World` `WeakMap`s (`health-system.ts:36`,
   `projectile-system.ts:49`, `status-effect-system.ts:39`) which the fold never consults.

**`stateHash` currently folds the tick counter, the run state, level/XP and the RNG streams — and no
component state at all.** `tests/harness/component-seed.ts` seeds `byName` so the determinism tests see
a non-empty store set; production does not.

**This explains every observation at once**: why T27's regenerated golden tape was byte-identical (no
system write reaches a folded field, because no field is folded); why `test:determinism`'s 13/13 is
green (two runs of a tick counter always agree); and why the M1 `R-16.5` work could be correct in every
particular and still not hash the game.

**The fix is now unambiguous and larger than combat.** `bootstrap` must build the 21 SoA/AoS stores into
`byName` at world construction, and the systems must read and write those stores rather than private
WeakMaps. `02` line 745 already requires exactly this (*"the same SoA stores the systems use"*).
Dispatched as **M2.5 T28**, scoped to the three component sets M2 owns (`Health`, `Projectile`,
`StatusEffects`) plus the bootstrap store construction — the remaining 18 are later milestones' and the
mechanism will be in place for them.

**A note on how this was found.** Not by a test: by a worker (T27) reporting a red flag it was told to
report instead of explaining away, and by my then asking *"why can't the hash move?"* rather than
*"is the hash green?"* **The question that finds this class of defect is never "does the check pass" but
"what would have to be true for this check to be able to fail?"**


---

## D3 FIXED — verified (T28, merged `cd19a1f`)

| Check | Before | After |
|---|---|---|
| `world.stores.byName.size` in a real `createSim` world | **0** | **3** |
| per-`World` `WeakMap`s in `src/sim/systems/**` | 3 | **0** |
| stores the `R-16.5` fold can actually read | **none** | `Health` |
| golden tape `R-16.5` hash | `353564766270783595` | **`17164223037213931960`** — the hash **moved** |
| `pnpm run test:determinism` | 13 | **17** |

**Coordinator verification, by the mutation that matters:** removing `["Health", …]` from
`createM2ComponentStores()` (`src/sim/combat/component-stores.ts:40`) fails **4 tests**, including *"a
damaged world and an undamaged world at the same tick hash differently."* The fold is load-bearing.

**The golden hash moving is the evidence that matters most** — it is the first time the tape has been
able to reach component state at all, and T27's byte-identical regeneration was the red flag that led
here.

## The one gap T28 named instead of forcing (requirement 10), and it is the right call

`Projectile` and `StatusEffects` are now **in** `byName` and shared by their systems (no WeakMap), but
**the fold does not yet hash them.** T28's reasons, which I verified as sound:

- `Projectile.pos`/`vel` are `Vec3` objects and `foldValue` throws on a nested non-array object.
- `StatusEffects.instances` is an array of 9-field records — effectively a schema decision.
- `ProjectileStore` wraps `sim/ecs/pools`' `Pool`, which exposes `forEachLive` but **no slot index or
  `get(index)`**, so a store-level read needs a Pool surface change.

**It declined to invent a lossy `pos`/`vel` scalar projection, explicitly because a lossy projection
would let two divergent runs collide** — which is the correct instinct: a hash that cannot distinguish
two different states is worse than a known gap.

**The gap is checked, not silent.** `tests/determinism/combat-state-hash.test.ts` asserts the folded M2
set is **exactly `["Health"]`** and fails if it changes in either direction — so it cannot widen quietly,
and it will fail loudly when a later task folds the other two. That is `02` line 412's *"no silent
omissions"* satisfied by a test.

**Follow-up filed (Q-26):** fold `Projectile` and `StatusEffects` — needs `foldValue` to handle nested
objects and `Pool` to expose a slot-indexed read. **Not M2's to fix; it is a hash-layer and pool-layer
change.** Left open and visible.

## M2 gate position after D2 + D3

| `15` §5 requirement | State |
|---|---|
| Combat executes via the public sim API | **met** (T27, non-vacuous) |
| Combat state deterministic **and hashed** | **met for `Health`; `Projectile`/`StatusEffects` still unfolded (Q-26)** |
| Rules obey the rulebook headlessly | met for the 44 M2 owns, each mutation-verified |
| Visible in the §11.3 harness | **NOT met — not built** (T26 blocked; see below) |
| §11.5 playtest rows, owner-accepted | not produced |

**The harness (T26) is now the last M2 blocker, and T28 unblocked part of it.** T26's four blocking
claims, re-checked after T28: the driver seam **is** fixed; the combat stores **are** now reachable
through `world.stores.byName`; but there is still **no `RenderSnapshot` producer** and **no
`PerfCounters` struct**. Those two remain, and they are roadmap-ownership questions (`Q-27`), not
implementation details.
