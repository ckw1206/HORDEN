/**
 * `sim/player/player-entity` — the player's **entity**, and the writer that
 * gives it a `Health` row from `R-7.11`'s base health.
 *
 * **Why it exists.** The player needs an entity identity of its own: the
 * `world.progression.playerX/Y/Z` position mirror carries no health, so without
 * a player entity `R-7.8`'s death rule has no health to reach 0, nothing can
 * damage the player, and `maxHealthPct` upgrades have no base to multiply.
 *
 * **What this module owns, and what it deliberately does not.**
 *
 * - It owns **the player's identity and its health**: the handle, the `Player`
 *   store row, and the `Health` row initialised to `R-7.11`'s `maxHealth`.
 * - It does **not** own the player's position. `world.progression.playerX/Y/Z`
 *   remains the one authoritative position and `PlayerMovementSystem@100`
 *   (`R-3.1`) remains its only writer — exactly as that system's own doc states
 *   ("writes `world.progression.playerX/Y/Z` and **nothing else**"). This module
 *   therefore creates **no `Transform` row**: a `Transform` here would be a
 *   second source of truth for one position, which is the defect class
 *   `RunState.regionIndex`'s deletion and `sim/abilities`' slot `WeakMap`
 *   removal already closed (`AGENTS.md` §1). `Transform` stays `owed` in the
 *   register for that reason, and this file states it rather than silently
 *   claiming it.
 * - It does **not** publish the handle onto the `Sim`. The handle is a `World`
 *   member ({@link World.playerHandle}) because it is gameplay state a future
 *   tick depends on — `R-16.5` folds the world, and a per-world `WeakMap` would
 *   be a side channel the hash cannot see (the same reason `sim/abilities` keeps its slots row on `World`).
 *
 * **Why the entity exists at all, if position lives elsewhere.** Because health,
 * targeting and damage all key on a handle: `R-7.8` needs a health record to
 * reach 0, `R-5.6`'s `targetFilter: "player"` needs a resolvable handle, and
 * `R-11.10`'s melee resolution needs a `targetHandle`. Without the entity those
 * three rules have nothing to name.
 *
 * **Determinism (`AGENTS.md` §4).** Allocation is the world's own monotonic
 * `EntityTable.alloc()`, so the player's slot depends only on allocation order —
 * it is allocated first, in `bootstrapSim`, so the player is slot 1 (slot 0 is
 * the reserved `NULL_HANDLE`). No clock, no RNG, no key order.
 *
 * Layer: L2 (`sim`), importing `sim/combat` (sibling L2 subtree, one-directional)
 * and `content` downward. It imports no `sim/systems` module, so it closes no
 * `IR-8` cycle with the registry.
 */

import type { EntityHandle } from "@/core/ecs";
import { DASH_CHARGES_BASE } from "@/content/player";
import { PLAYER_BASE_HEALTH, computeMaxHealth, type HealthStore } from "@/sim/combat";
import type { PlayerStore, PlayerRow } from "@/sim/combat";

/**
 * The structural slice of `World` this module needs.
 *
 * **Declared here rather than importing `World` from `sim/bootstrap`, and that is
 * not a stylistic choice.** `bootstrap` imports this module (it calls
 * `allocatePlayerEntity`), so a `sim/player` → `sim/bootstrap` edge closes a
 * **cycle** — `dependency-cruiser`'s `no-circular` reported it at exactly this
 * pair, and `import type` does not exempt it:
 *
 *     error no-circular: src/sim/bootstrap.ts →
 *         src/sim/player/index.ts → src/sim/player/player-entity.ts → src/sim/bootstrap.ts
 *
 * Narrowing to what the writer actually touches is the fix the checker asks for
 * and it is also the better shape: this module has no business naming the whole
 * `World`. It is the same device `sim/session/run-termination`'s `RunWorld`
 *  uses for the same reason, so the pattern is established rather than
 * invented here. `World` satisfies this slice structurally, so `bootstrap` passes
 * its own object with no cast.
 */
export interface PlayerWorldSlice {
  /** `R-16.7` — the one entity allocator. */
  readonly handles: { alloc(): EntityHandle };
  /** `02` §2.2/§4.4 — the per-world component stores, keyed by their §4.4 name. */
  readonly stores: { readonly byName: { get(name: string): unknown } };
  /** `R-20.2` — the run's class block; absent or `null` reads the reference base health. */
  readonly playerClass?: { readonly baseMaxHealth: number } | null;
}

/** `R-7.11`, `R-20.2` — the `baseMaxHealth` term of `R-7.1` for this run. */
export function playerBaseMaxHealth(world: PlayerWorldSlice): number {
  return world.playerClass?.baseMaxHealth ?? PLAYER_BASE_HEALTH;
}

/**
 * The world's `Health` store, by its `02` §4.4 name.
 *
 * **Why this reads the store directly instead of importing `healthStoreFor`.**
 * That accessor lives in `sim/systems/health-system`, and `sim/player` importing
 * `sim/systems` while `sim/systems/registry` imports the system graph would give
 * the dependency graph an `IR-8`-class cycle. Reading
 * `stores.byName.get("Health")` is the pattern `sim/ai/enemy-attack-executor`,
 * `sim/session/run-termination` and `sim/spawn/spawn-drain` already use for
 * exactly this reason — the store's identity is its published name, and the
 * profile table (`M2_STORE_KEYING`) is what keeps that name honest.
 */
function healthStoreOf(world: PlayerWorldSlice): HealthStore {
  const store = world.stores.byName.get("Health") as HealthStore | undefined;
  if (store === undefined) {
    throw new Error('sim: world.stores.byName has no "Health" store (sim/bootstrap buildStores)');
  }
  return store;
}

/**
 * The `Player` store row a freshly bootstrapped player carries.
 *
 * `02` §4.4 declares the row as `(controllerState, dashTicksLeft, dashDirX, dashDirZ, dashCharges, dashRechargeTicks, coyoteTicks, jumpBufferTicks, stunTicksLeft, stunImmunityTicksLeft)`.
 * The player starts grounded and out of any dash, with no coyote window and an
 * empty input buffer, so every column is `0` — the honest "no state yet" value, the
 * same choice `EnemyStore` makes with `ENEMY_FACTION_HOSTILE = 0`. These are
 * **column values, not rulebook numbers**: the dash and coyote rules of `R-3.x` are
 * implemented by the movement path, and this module does not pre-empt them with
 * invented codes beyond the neutral value.
 */
export const PLAYER_INITIAL_ROW: PlayerRow = {
  controllerState: 0,
  dashTicksLeft: 0,
  dashDirX: 0,
  dashDirZ: 0,
  dashCharges: DASH_CHARGES_BASE,
  dashRechargeTicks: 0,
  coyoteTicks: 0,
  jumpBufferTicks: 0,
  stunTicksLeft: 0,
  stunImmunityTicksLeft: 0,
};

/**
 * The player's entity handle, or `undefined` when no `Player` row exists.
 *
 * **This is the one accessor for "which entity is the player".** `02` §4.4's
 * `Player` store is the design's seat for that question, and before this module
 * two call sites already answered it independently from the store's row set —
 * `sim/ai/enemy-movement-system`'s `playerHandleOf` and
 * `sim/session/run-termination`'s `playerHandle`. Both were written against a
 * store that had no writer, so both returned `undefined` in every live run; now
 * that the store is populated they resolve.
 *
 * It exists so a *third* copy is not written for `boss-start-system` (the site
 * that would otherwise pass `NULL_HANDLE`). The two older copies are left in
 * place deliberately: they are in `sim/ai` and `sim/session`, which may not
 * import `sim/player` without risking an `IR-8` cycle. That is a **named,
 * remaining duplication**.
 *
 * **One player in the MVP** (`02` §4.4: "Exactly one live instance"), so "the first row" is the whole
 * answer and no iteration order decides anything: `forEachRow` walks ascending
 * slot index, and the player is allocated first, so it is the first row.
 */
export function playerHandleOf(world: PlayerWorldSlice): EntityHandle | undefined {
  const store = world.stores.byName.get("Player") as
    { forEachRow?(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (store?.forEachRow === undefined) return undefined;
  let found: EntityHandle | undefined;
  store.forEachRow((index) => {
    if (found === undefined) found = index as EntityHandle;
  });
  return found;
}

/**
 * Allocate the player's entity and give it a `Health` row and a `Player` row
 * (`R-7.11`, `R-7.1`, `R-7.8`).
 *
 * `maxHealthPctSum`/`maxHealthFlatSum` are `R-7.1`'s in-run stat sums and `maxHealthLastTerm` is the
 * frozen Challenge last term (`R-1.18`); a fresh run passes `0, 0, 0`, so `maxHealth` is exactly
 * `PLAYER_BASE_HEALTH`. They are parameters rather than constants because the
 * run-start stat block is resolved elsewhere — this function owns the *row*, not
 * the stat derivation.
 *
 * The player is **not** spawned invulnerable: `R-7.5` grants
 * `SPAWN_IFRAME_S = 0.25` s of spawn i-frames, and arming that window is the
 * health system's act on the tick it observes the entity, not this
 * construction-time writer's. Leaving `invulnerableUntilTick` at `NO_TICK` here
 * means the record is in the same "no window armed" state `createHealth`
 * produces, rather than a partially-armed one this module would have to keep in
 * sync with `R-7.5`.
 *
 * Returns the handle so the caller publishes it (`World.playerHandle`) — one
 * return, one assignment site.
 */
export function allocatePlayerEntity(
  world: PlayerWorldSlice,
  maxHealthPctSum = 0,
  maxHealthFlatSum = 0,
  maxHealthLastTerm = 0,
): EntityHandle {
  const handle = world.handles.alloc();

  // `R-7.11` + `R-7.1`: the base health, scaled by the run's stat sums and the last term (`R-1.18`).
  const maxHealth = computeMaxHealth(
    playerBaseMaxHealth(world),
    maxHealthPctSum,
    maxHealthFlatSum,
    maxHealthLastTerm,
  );
  const record = healthStoreOf(world).recordFor(handle);
  record.maxHealth = maxHealth;
  // The player begins at full health (`R-7.11`), and `R-7.2`'s base regen is
  // `PLAYER_BASE_REGEN_PER_S = 0.0` — the value `createHealth` already left, so
  // nothing is overwritten here.
  record.health = maxHealth;

  // `02` §4.4's `Player` row. Written through the published store so the fold
  // reads the same instance (`02` §7.4).
  const store = world.stores.byName.get("Player") as PlayerStore | undefined;
  if (store === undefined) {
    throw new Error('sim: world.stores.byName has no "Player" store (sim/bootstrap buildStores)');
  }
  store.set(handle, PLAYER_INITIAL_ROW);

  return handle;
}
