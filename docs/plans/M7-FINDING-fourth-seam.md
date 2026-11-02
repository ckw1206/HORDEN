# M7 — finding: the run-termination chain has FOUR seams, not three

**By:** the M7 seat (`session-049f808d`), 2026-11-02.
**Status:** measured, not relayed. Recorded because `task-15`'s specification names three seams and
**the enumeration is incomplete in the same way M6's was.**

---

## 1. What I measured

`M6-CLOSURE-DECISION.md` §3.3 and `M7-KICKOFF.md` §2 specify `task-15` as **three** seams:

1. Build the `Transform` store (`owed`→`built`).
2. Give `attachEnemy` a production caller.
3. Enemies get `Transform` rows, then the attack path, then `Target` + loadout + behaviour factories.

**Following the chain to the point where a run actually terminates reveals a fourth**, and it is
the one that keeps the terminal `RunResult` unreachable even after 1–3 are done.

## 2. Seam 4 — the run's ability loadout is never published

```
$ grep -rn "publishStartingLoadout" src/ --include=*.ts
src/sim/progression/start-loadout-caller.ts:102:export function publishStartingLoadout(world: World, creatureId: string): AbilitySlots | null {
```

**That is the only match: the definition.** The function is real, complete, and has **zero
production callers** — the identical defect shape as Seam 2's `attachEnemy`, one level further along.

```
$ grep -rn "publishStartingLoadout\|startRunLoadout\|world.slots" src/sim/bootstrap.ts
   (no output)
$ grep -n "slots:" src/sim/bootstrap.ts
504:    slots: null,
```

The world's `slots` row is initialised to `null` at `bootstrap.ts:504` and **nothing in `src/` ever
sets it.** `AbilitySystem` reads it through `abilitySlotsFor` (`sim/abilities/ability-system.ts:55`),
whose own docstring states the consequence:

> *"A `null` result is an idle system, not a placeholder: the slots are built by the loadout path
> (`R-5.2`) and there is nothing to fire before that."*

## 3. Why this is fatal to the gate, and why seams 1–3 do not fix it

A run reaches a terminal `RunResult` by exactly two paths:

| Path | Requires | Blocked by |
|---|---|---|
| **`R-1.11(a)` victory** — the final boss dies | the player must deal damage to the boss | `slots === null` → nothing fires → **no projectile is ever spawned by the player** |
| **`R-7.8` failure** — player health reaches 0 | an enemy attack must land | Seam 3's attack path |

**Seam 4 gates the victory path**, and seams 1–3 gate the failure path. So:

- Doing **seams 1–3** leaves the Classic gate — which asserts `R-1.11(a)` **victory**
  (`tests/headless/classic-run.test.ts:14-17`) — **still red**, because the player still cannot
  damage the boss.
- `AbilitySystem` is registered and runs (order per `sim/systems/registry.ts:181`), so the *firing*
  machinery is live. What is missing is its input.

## 4. The measurement that supports it

A live Classic run driven for **4,000 ticks** with the real `stepSimulation` path:

```
PROBE playerStoreExists=true resolvedIndex=1
PROBE playerHealth={"health":100,"maxHealth":100,...,"dyingUntilTick":-1}
PROBE terminatedAt=-1 finalTick=4000
```

- The player **does** resolve to a real handle at index 1 (M6's B1/`R-7.11` work landed, and
  `run-termination`'s `playerHandle` finds it) — so the death path is *addressable*.
- The player sits at **full health (100/100)** after 4,000 ticks: nothing damages it.
- **The run does not terminate**, and `runResult` is never written.

This is consistent with M6's B3 refusal (`M6-CLOSURE-DECISION.md` §2: *"no attack anywhere in the
tree can execute"*) and it **extends** it: the same enumeration gap exists on the **player→boss**
side, not only the **enemy→player** side.

## 5. The class, stated

This is the **ninth** instance of *"a claim about a shared artifact, written where it does not own
it, with nothing checking it"* — and it is M6's own error repeated in a new place:

> M6's mistake was *"promoting a confirmed mechanism to the sole cause without enumerating what else
> gates the same path. One enumeration, called complete."* (`M6-CLOSURE-DECISION.md` §3.2)

`task-15`'s three-seam list is **a second incomplete enumeration of the same path.** The seams are
real and the dependency order among them is correct; but the list was closed at three without
walking the chain to a terminal `RunResult` and asking, for each gate on it, *what must be true for
this to fire?* — which is precisely the question whose absence produced M6's refuted headline.

**The evidence that it is genuinely a fourth seam, and not a sub-part of Seam 3:** Seam 3 is
specified as *"`Target` + loadout + the behaviour factories"* — but "loadout" there is scoped to the
**enemy** side (`Target`, behaviour factories) and to the `04`/`11` ability *records*. The
run-start **publication** of the player's slots is a different operation, in a different module
(`sim/progression/start-loadout-caller.ts`), with its own orphaned caller. Seam 3's own text does not
name it, and `grep` shows no caller.

## 6. What I did about it

**Reported, not silently absorbed** (`AGENTS.md` §8: a worker that hits a design gap stops and
returns it; the coordinator escalates). Seam 4 is **not** in my kickoff's scope, and inventing it
would be scope creep of exactly the kind §5 forbids.

It is assigned to the Seam 3 worker as the **next step after** Seam 3's enemy→player path, because
it is the shortest remaining path to the gate's *first* named flow (`M7-KICKOFF` §4B.2 step 2), and
because `publishStartingLoadout` already exists and needs only a caller at run start — the same
one-line shape as Seam 2.

**If the coordinator disagrees, the correct response is a review round on this finding, not a
silent widening of M7's scope.**