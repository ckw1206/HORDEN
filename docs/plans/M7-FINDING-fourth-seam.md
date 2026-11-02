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
---

## Addendum — the enumeration was short by more than one (measured at `8b8a384`)

`task-15`'s three seams became four in the section above. Measured by a worker
probing a live 600-tick Classic fixture, and independently confirmed by the seat,
**there are five**, and the three that remain are mutually independent: closing any
one of them alone flips nothing.

| # | Seam | State |
|---|---|---|
| 1 | `Transform` store built | **landed** (`8e2f2f3`) |
| 2 | `attachEnemy` production caller | **landed** (`8e2f2f3`) |
| 3 | enemy attack driver | **landed** (`4d77a73`) |
| 4 | `publishStartingLoadout` run-start caller | **landed** (`4d77a73`) |
| 5 | the player's own firing path | in flight |
| 6 | `unitsInProbe` returns a hardcoded `[]` | **not started** |
| 7 | enemies are never spawned in the run | **not started** |

### Seam 6 — the projectile probe cannot see anything

`src/sim/systems/projectile-system.ts:130`:

```ts
function unitsInProbe(): ProbeUnit[] { return []; }
```

It takes **no parameters**, so it cannot depend on world state at all. Its
docstring gives the precondition explicitly — *"At M2 there is no enemy capsule
store (`Transform` + `Enemy`), so there are no unit entries to gather… **When M4
lands the capsule store**, this resolver filters the grid's `queryRadius` result by
faction"* — and **M4 landed**. The stated precondition is now false while the body
is unchanged, so `stepProjectile` → `resolveUnitHits` iterates an empty list,
`applyDamage` is never called, and **a player projectile passes through every enemy
even when one is fired**. `worldHit()` at `:152` is likewise a bare `return false`.

This is the same shape as seams 4 and 5: **a module that was complete against a
milestone that has since arrived, and is now silently stale in the direction that
makes the game not work.** It is also the reason "the projectile system exists"
was true and useless at the same time.

### Seam 7 — the run contains no enemies

Measured on a live 600-tick Classic fixture: **0 enemies spawned**, no `Target`
store present in `world.stores.byName`, and `bossEncountersFor(world).length === 0`.
`tests/headless/classic-run.test.ts`'s own failure text records the same thing.

### The fixture cannot fire, by construction

Both terminal fixtures pass `creatureId: "fix_creature"`
(`classic-run.test.ts:190,275,316`; `survival-run.test.ts:196,298,352`).
`CREATURE_LOADOUT` declares `emberling`/`aquafin`/`thornback` only, so
`publishStartingLoadout` correctly returns `null`, `world.slots` stays `null`, and
`AbilitySystem` returns at its `slots === null` guard **before `planFires` is ever
reached** — measured `world.slots = NULL`.

**So a flawless firing path still fires zero times in both fixtures.** This is not
a defect in seam 5; it is the fixture and the production content table disagreeing
about which creatures exist. The `null` return is *correct* behaviour —
`start-loadout-caller.ts`'s docstring explains that falling back to another
creature's kit would be fake functionality (`AGENTS.md` §5) — and `bootstrap.ts`
deliberately does not throw, because a throw made a headless world unbuildable.

**Do not fix this by adding `fix_creature` to `CREATURE_LOADOUT`.** That is a
test-only creature in a production content table, which is the same §5 violation
from the other side. The fixture declares its own records (`creature()`,
`ability()` in `tests/harness/content-fixture.ts`), so the loadout pairing belongs
in the fixture's own content — or the fixtures should name a declared creature.
**Either way it is an owner-facing decision and is raised, not silently taken.**

### The generalisable finding

**Four times in this milestone an enumeration was incomplete in the same
direction** — the list of "what is missing" was shorter than the list of things
that do not work, and each time the missing item was found only by *running the
thing and measuring*, never by reading the plan:

1. M6's headline: *"one missing store gates both damage directions."*
2. `task-15`'s three seams: short by seam 4.
3. The four-seam list: short by seams 5–7.
4. The kickoff's Seam 3 note: conflated `src/sim/abilities/behaviors/` (zero
   factories) with `src/sim/ai/behaviours/` (factories exist).

A plan enumerates what was *noticed*. The measurement enumerates what is *true*.
**Budget for the measurement, and treat any claim of the form "N seams remain" as
a hypothesis with a counterexample waiting.**
