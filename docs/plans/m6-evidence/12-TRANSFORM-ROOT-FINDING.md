# M6 — the root finding: three unconnected seams gate every damage path

> **CORRECTED 2026-11-01, after the coordinator refuted this document's original headline by
> experiment.** This file previously said *"`Transform` is the single root — one missing store gates
> both damage directions."* **That is false**, and the coordinator proved it: **injecting a working
> `Transform` store into a live world still gives 0 AI records with 10 live enemies.** The binding
> seam is one level up — `attachEnemy` has **no production caller**, so `createAiRecord` is never
> reached regardless of whether `Transform` exists.
>
> **How the error happened, recorded because it is the same defect class this milestone's review round
> has been hunting.** The early return at `enemy-movement-system.ts:238` is **real** — that half was
> verified. The mistake was **promoting a confirmed mechanism to the sole cause without enumerating
> what else gates the same path.** One enumeration, called complete. That is precisely `AGENTS.md`
> §6's *"a verification claim is only as strong as the enumeration behind it"*, committed against the
> milestone's own headline finding.
>
> **The responsibility is the coordinator's**, which raised the escalation and ratified it as the
> terminal finding. The M6 seat's contribution was to escalate a real mechanism; both parties then
> stopped one step short of asking *"what else must be true for an AI record to exist?"* — the exact
> question whose answer is this correction.

---

## 1. The corrected finding

**Three seams must all be closed before a single AI record exists, and none of them is "the" root.**
The correct statement is a **dependency chain**, not a single missing store:

| # | Seam | Evidence | Blocks |
|---|---|---|---|
| 1 | **`Transform` store is `"owed"`** with no writer | `store-construction.ts:120`, note `:170`; the only two writers in `src/` are the dev labs | `EnemyAISystem` returns at `:238` before `tickAttackTimers` (`:259`) |
| 2 | **`attachEnemy` has no production caller** — the only path to `createAiRecord` | `grep -rn 'attachEnemy' src/ tests/` → definition at `enemy-movement-system.ts:143`, **every other hit is `tests/unit/spawn/enemy-movement.test.ts`** | Even with `Transform` present, **no AI record is ever created** |
| 3 | **`src/sim/abilities/behaviors/` has zero factories** | directory holds `behavior.ts` + `registry.ts` only | No behaviour can execute; `AbilitySystem` calls `startCooldown()` and emits nothing |

**Measured: 0 AI records after 400 ticks with 10 live enemies — and it stays 0 with `Transform`
injected.** The coordinator's experiment is the discriminator that separates seam 1 from seam 2, and
it is what refutes the single-root claim.

**`resolveMeleeAttack` (`enemy-attack-executor.ts:195`) likewise has zero production callers** — it
enqueues correctly and nothing invokes it.

## 2. The ordering that makes the early return real

`src/sim/ai/enemy-movement-system.ts:238`:

```ts
function runEnemyAi(sim: Sim): void {
  const records = aiRecordsFor(world);
  const instances = behaviourInstancesFor(world);
  const transform = transformStoreOf(world);
  const velocity = velocityStoreOf(world);
  if (transform === undefined) return;        // <-- the whole system returns here
  ...
  // :259 — tickAttackTimers(...) — the windup/cooldown clock
```

The return sits **before** the record walk and **before** `tickAttackTimers`. This is real — and it
is **seam 1 only**. Correcting it removes one gate and leaves two standing.

**Measured, 400 Survival ticks, 10 live enemies:**

```
AI records allocated:     0        ← unchanged by injecting Transform
Enemy slots:              [2,3,4,5,6,7,8,9,10,11]
Transform store present:  false
```

## 3. Why both damage directions are blocked

The M6 seat initially ruled that enemy→player could be wired in isolation, on the reading that
`R-11.10`'s melee is *"an instantaneous damage instance to the player (no projectile)"* and therefore
needs no positions. **That reading was true of the damage *instance* and false of the attack
*gate*.** `R-11.9` gates on `distanceTo(target) ≤ attackRange + RANGE_EPSILON_M`, and a distance
requires two positions. `enemy-ai-core.ts:259,268,272,294,298` is `distanceToPlayer`-based
throughout.

With the corrected chain, the two directions are:

| Direction | Chain | Seams that must close |
|---|---|---|
| player → enemy | `AbilitySystem` → `Target` store → behaviour factories → projectile probe | `Transform` + `Target` + loadout + **7 factories** |
| enemy → player | `EnemyAISystem` → `R-11.9` distance gate → windup → `resolveMeleeAttack` | **`Transform` + `attachEnemy` caller + behaviours** |

**Both directions need the same three seams closed**, which is the defensible version of the original
claim: not "one store gates everything", but "**the same short chain of unconnected seams gates
everything, and no single one of them is sufficient.**"

## 4. The evidence that this is *unbuilt*, not *mis-wired*

- `store-construction.ts:120` `Transform: "owed"`, `:170` *"entity system — no writer yet"*.
- `attachEnemy` (`enemy-movement-system.ts:143`) — **no caller outside `tests/unit/spawn/`**.
- `src/sim/abilities/behaviors/` contains `behavior.ts` and `registry.ts` and **zero factory
  implementations** — the behaviour registry is contract-only.
- `projectile-system.ts`'s `unitsInProbe()` returns `[]` with its own comment: *"at M2 there is no
  enemy capsule store (Transform + Enemy)… When M4 lands the capsule store"*.
- **The only two writers of a `Transform` row anywhere in `src/` are the dev labs**
  (`src/app/dev/feel-harness.ts:239`, `fight-lab.ts:242`). The production simulation has no enemy
  positions at all.

**A deliberately-unbuilt seam is a scope statement; a mis-wired one is a defect.** These are the
former, and it is why inventing a damage path would have been fabrication rather than a fix.

## 5. What this means for M6's terminal state

**R-7.8's death path is now provable but not reachable.** After `task-14`:

- the player **entity** exists (the `Player` store is `"built"`, owed→built with a full register
  migration);
- the player's **Health row** exists (`maxHealth = health = PLAYER_BASE_HEALTH = 100.0`, from the new
  `R-7.11`);
- the **transition** exists (`RunTerminationSystem@1500` performs `R-1.14`'s `RUN_ACTIVE →
  RUN_RESULTS` and writes `"lost"`);
- the two pre-existing accessors that were silently returning `undefined` in every live run
  (`enemy-movement-system`'s `playerHandleOf`, `run-termination`'s `playerHandle`) now resolve,
  because `PlayerStore.forEachRow` exists.

**What cannot happen: no AI record is ever created, so nothing ever decides to attack.** The rule is
held to account by tests against a synthetic row — labelled as such — rather than by a live event.

## 6. The capability the next owner must scope — **corrected dependency order**

**All three seams, in this order** (revised from the original single-store list):

1. **Build the `Transform` store.** Its field list is **already settled in two agreeing places**:
   `02` §4.4:239 declares `(pos, prevPos, rotY, prevRotY)` and `HASHED_FIELDS.Transform` is already
   `["pos","rotY"]`. Do not invent it. Use the register migration `M6` performed twice.
2. **Give `attachEnemy` a production caller.** This is **the seam the original spec missed**, and it
   is the one that makes the acceptance test readably pass: `createAiRecord` is reached **only**
   through `attachEnemy`, which today is called from tests alone.
3. **Give enemies positions** from the spawn placement `spawn-drain` already computes.
   **Acceptance: `AI records allocated` must equal the live enemy count — but it will still read 0
   after step 1 alone.** That is the under-specification this correction fixes.
4. **Then the attack driver** — `MeleeAttack` carries only `kind` + timing; `damage`/`attackRangeM`/
   `attackIntervalS`/`element` come from `R-11.2`'s `archetype-stats.ts` row; `tickAttackTimers` is
   already called at `:265` behind the early return.
5. **Then `Target` + a published loadout + the behaviour factories** for player→enemy.

**`AGENTS.md` §5 governs:** do not implement a later phase early, and do not build a module that
cannot execute. `task-14` stopped at the boundary and reported, correctly.

## 7. The two refusals, recorded together

This milestone contains **two independent refusals of a false green**, one hour apart, by two workers
who had no contact with each other:

- **B3** refused to invent a player health row and a damage path (`08-B3-REPORT.md`).
- **`m6-golden`** refused to write a driver that treats every enemy as in-range and a module that
  cannot execute (`11-CAPABILITY-REPORT.md`).

Both stated the same principle: **a false green is worse than a reported red.** That is the
milestone's most important outcome, and it is worth more than a green gate would have been.

**And this document's own correction adds a third instance of the same discipline, this time against
the finding itself:** the coordinator refuted its own promoted conclusion by experiment rather than
letting a plausible causal story stand. **An escalation confirmed in one direction is not a cause
established.**