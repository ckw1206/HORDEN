# M6 — the root finding: `Transform` gates every damage path

**Found by:** `m6-golden` during `task-14`, by stopping and measuring rather than complying with a
ruling whose premise was wrong. **Independently verified by the M6 seat.** **This is M6's central
technical result.**

---

## 1. The one-line version

**`Transform` is `"owed"` and has no writer, so `EnemyAISystem` returns on its first line and is a
complete no-op in every live run. Every damage path — player→enemy and enemy→player — is gated on
that single missing store.** No damage can flow in either direction until it is built.

## 2. The ordering that causes it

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

The return sits **before** the record walk and **before** `tickAttackTimers` (`:259`). So:

- no AI record is ever created (`createAiRecord` is called only from this system's spawn hook,
  downstream of the return);
- no attack windup ever ticks;
- no `R-11.9` distance gate is ever evaluated, because there are no two positions to measure.

**Measured, 400 Survival ticks, 10 live enemies:**

```
AI records allocated:     0
Enemy slots:              [2,3,4,5,6,7,8,9,10,11]
Transform store present:  false
```

Ten enemies exist and **not one AI record was ever created.**

## 3. Why both directions are blocked, not just one

The M6 seat initially ruled that enemy→player could be wired in isolation, on the reading that
`R-11.10`'s melee is *"an instantaneous damage instance to the player (no projectile)"* and therefore
needs no positions. **That reading was true of the damage *instance* and false of the attack
*gate*.** `R-11.9` gates on `distanceTo(target) ≤ attackRange + RANGE_EPSILON_M`, and a distance
requires two positions. `enemy-ai-core.ts:259,268,272,294,298` is `distanceToPlayer`-based
throughout.

So **both** directions share one root:

| Direction | Chain | First blocker |
|---|---|---|
| player → enemy | `AbilitySystem` → `Target` store → behaviour factories → projectile probe | `Transform` (enemy positions) + `Target` + loadout + 7 factories |
| enemy → player | `EnemyAISystem` → `R-11.9` distance gate → windup → `resolveMeleeAttack` | **`Transform`** — the AI never runs at all |

**The M6 seat's fallback ruling did not survive contact with the code, and the worker said so with a
measurement rather than complying.** That is the standard this milestone exists to hold.

## 4. The evidence that this is *unbuilt*, not *mis-wired*

- `store-construction.ts:120` `Transform: "owed"`, `:170` *"entity system — no writer yet"*.
- `src/sim/abilities/behaviors/` contains `behavior.ts` and `registry.ts` and **zero factory
  implementations** — the behaviour registry is contract-only.
- `projectile-system.ts`'s `unitsInProbe()` returns `[]` with its own comment: *"at M2 there is no
  enemy capsule store (Transform + Enemy)… When M4 lands the capsule store"*.
- **The only two writers of a `Transform` row anywhere in `src/` are the dev labs**
  (`src/app/dev/feel-harness.ts:239`, `src/app/dev/fight-lab.ts:242`). The production simulation has
  no enemy positions at all.

**A deliberately-unbuilt seam is a scope statement; a mis-wired one is a defect.** This is the former,
and it is why inventing a damage path would have been fabrication rather than a fix.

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

**What cannot happen: the trigger cannot fire, because the AI never runs.** The rule is held to
account by tests against a synthetic row — labelled as such — rather than by a live event.

## 6. The capability the next owner must scope

**`Transform` + live enemy positions + `Target` + a published loadout + the behaviour factories.**
The first blocker is the store and its writer; the rest is M4's scope per B3's and `m6-golden`'s
independent readings. Building it would let `EnemyAISystem` run, which is a precondition for
`R-11.9`, `R-11.10`, `R-5.x` projectiles, and every behaviour factory the ability system expects.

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