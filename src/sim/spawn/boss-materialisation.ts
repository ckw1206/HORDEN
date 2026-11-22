/**
 * `sim/spawn/boss-materialisation` — **the missing caller that gives a started
 * boss the entity rows an ordinary wave enemy gets** (`R-12.1`, `R-16.7`,
 * `R-1.8`).
 *
 * **Why it exists.** `startBossEncounter` (`sim/boss/boss-system.ts`) builds a
 * `BossEncounter` and calls `bossStoreFor(world).bind(bossHandle, encounter)` —
 * that is its only write. It writes no `Enemy`, `Transform` or `Health` row, and
 * a boss without those rows could not play its part:
 * 1. `rebuildSpatialHash` (`sim/systems/collision-system.ts`) fills the grid
 *    **only from the `Transform` store** → no `Transform` row → the boss is **not
 *    in the grid**;
 * 2. `TargetingSystem` (order 600) resolves candidates from `world.spatialHash`
 *    and then filters them through `matchesFilter`, which reads the **`Enemy`
 *    store** → a candidate with no `Enemy` row is dropped → no `Target` row →
 *    `planFires` returns empty → **the Guardian can never be shot**;
 * 3. `DamageSystem` applies damage through `healthStoreFor` → no `Health` row →
 *    **even a hit that arrived could not land**.
 *
 * **This is the same materialisation the spawn path performs for wave enemies**
 * (`sim/spawn/spawn-drain.ts`), applied to the boss handle — not a second
 * entity-allocation path (`AGENTS.md` §5): it
 * resolves the same three stores by the same `02` §4.4 names, writes the same
 * three rows, and allocates **no handle** — the handle is `BossStartSystem`'s,
 * from the one allocator (`R-16.7`, `R-12.1`).
 *
 * **Why this lives in `sim/spawn` and not in `sim/boss`.** `R-1.8`/`R-13.6` give
 * `sim/spawn` boss invocation, and `boss-start-system` is the step that already
 * owns "drain the requests, then start the gate encounter". Realisation belongs
 * with the drain (`AGENTS.md` §3's one-file-one-job boundary): the *decision* is
 * `./boss-invocation`'s (pure), the *materialisation* is this file's, and
 * `startBossEncounter` stays the pure constructor it is documented to be — it
 * still takes `D` as an argument (`R-13.3` forbids a second per-region
 * multiplier) and still does not compute it.
 *
 * **The three rows, and which rule each satisfies.**
 *
 * | Row | Why the boss needs it |
 * |---|---|
 * | `Enemy` | `TargetingSystem.matchesFilter` reads it (`targeting-system.ts`); without it the boss is filtered out of every candidate set. |
 * | `Transform` | `rebuildSpatialHash` fills the grid from it (`collision-system.ts`); without it the boss is never inserted. |
 * | `Health` | `DamageSystem` applies damage through it (`damage-system.ts`); without it a resolved hit cannot land. |
 *
 * **`Health` is seeded from the encounter's own scaled `maxHealth`**, not from a
 * content row. `R-12.11` scales boss health by `D` at encounter start and
 * `scaleBossStats` is that rule's single implementation, so the health row must
 * carry the *encounter's* number — seeding `def.baseMaxHealth` here would be a
 * second, unscaled declaration of the boss's HP and would make the health row
 * disagree with the FSM on the very first tick. The FSM is the authority this
 * reads, so the two cannot drift.
 *
 * **The position comes from `R-11.15`'s own anchor fallback** (`AGENTS.md` §4:
 * "Boss position must come from authored data or an existing deterministic
 * source"). It is the region's **nearest ranked `spawnAnchor` within
 * `SPAWN_ANCHOR_MAX_M`**, resolved by `./placement`'s `nearestAnchorWithin` —
 * *the same function the wave-enemy path uses*, on the same authored anchor set
 * (`RegionDef.spawnAnchors`), so this is a reuse of the existing placement
 * discipline rather than a second placement rule.
 *
 * **Why the anchor fallback and not `placeSpawn`'s ring.** `placeSpawn` draws the
 * ring angle and radius from a `STREAM_SIM` `Rng`, and `R-16.2` gives each stream
 * one consumer class: drawing here would make the boss's **position** depend on
 * how many spawns the director happened to make on the gate tick — a coupling
 * with no rule behind it. The anchor branch consumes **no RNG at all**, so the
 * boss's position is a pure function of authored anchors and the player's
 * position. That is the deterministic source `AGENTS.md` §4 requires, and it is
 * why this file uses the fallback half of `R-11.15` rather than the ring half.
 *
 * **The floor (`SPAWN_MIN_PLAYER_DIST_M`) is enforced by the strict search, and a
 * miss is not left without a position.** `bossSpawnAnchorFor` rejects an anchor
 * inside the floor and returns `undefined` when none qualifies (`R-11.21`). A boss
 * is spawned once and must be targetable, so `materialiseBossEntity` then takes
 * {@link bossFallbackAnchorFor}: the nearest floor-clearing anchor at any distance,
 * else the nearest anchor, else the arena centre. The `Transform` row is therefore
 * written whenever the store exists.
 *
 * **Compared with a "farthest anchor" rule, and why that was rejected.** The
 * first version of this file placed the boss at the anchor **farthest** from
 * `playerStart`, reasoning that a gate should be something the player crosses the
 * arena to reach. Measured, that put the Guardian **61.33 m** from where the
 * player actually fights (the encounter starts when the player is at the
 * region-1 portal exit), against the **16 m** range of the player's starting
 * projectile ability — and a boss
 * does not move (`sim/boss/boss-move-scheduler` drives attacks, never the
 * `Transform`), so the fight could not happen at all: `fsmHealth` stayed frozen
 * at `6844.375000000001`. "Farthest" is not in any rule; `R-11.15`'s
 * *"nearest ranked `spawnAnchor` to the player"* is, and it is the rule the
 * wave-enemy path already follows. See the evidence doc for both measurements.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.3`/`R-16.4`).** No RNG is drawn, no clock
 * is read, no `Math.random`/`Date.now`/`performance.now`, no `Map`/`Set`
 * iteration order and no `Array.sort`: the anchor scan is an indexed `for` loop
 * over a literal array, and the store lookups are keyed reads. Two runs of one
 * seed therefore materialise the boss at the same place with the same row values.
 *
 * **No allocation on the hot path (`AGENTS.md` §4).** This is reached **once per
 * gate**, not per tick: `BossStartSystem` calls it on the single tick
 * `bossToStart` returns a record, and the store guard makes that once per
 * encounter. It allocates no scratch object and builds no intermediate array; the
 * `Enemy` row is composed from the record's own fields at the one call site.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import type { RegionDef } from "@/content/maps/verdant_wilds";
import type { BossDef } from "@/content/bosses";
import { SPAWN_ANCHOR_MAX_M, SPAWN_MIN_PLAYER_DIST_M } from "@/content/balance";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { solidsFor } from "@/sim/world";
// `boss-encounter`, **not** the `@/sim/boss` barrel. `BossEncounter` is produced
// by `sim/boss` and this module only reads `fsm.maxHealth` off it, but importing
// the barrel closes a concrete `IR-8` cycle, reported by `pnpm run depcruise`:
//
//   src/sim/bootstrap.ts → src/sim/spawn/index.ts →
//   src/sim/spawn/boss-materialisation.ts → src/sim/boss/index.ts →
//   src/sim/boss/boss-system.ts → src/sim/bootstrap.ts
//
// `boss-encounter` exists for exactly this reason — its own header records that
// it was split out of `boss-system` so `boss-store` could read the encounter
// shape without rebuilding that cycle. Importing the low declaration site is the
// same remedy at the same boundary (`AGENTS.md` §3: fix the boundary), and it is
// a downward read: `sim/boss` is in the same layer and the type is one it owns.
import type { BossEncounter } from "@/sim/boss/boss-encounter";
import { ENEMY_FACTION_HOSTILE, NO_ARCHETYPE_CODE, type EnemyRow } from "@/sim/combat/enemy-store";
// `R-11.15`'s own constants and its non-random anchor discipline. This module
// deliberately does **not** draw from `STREAM_SIM` — see the header on why the
// ring half of `R-11.15` is not used here (`R-16.2`: one consumer class per
// stream). `NO_ANCHOR_INDEX` is that module's sentinel for the `Enemy` column.
import { NO_ANCHOR_INDEX } from "./placement";

/**
 * The `EnemyTier` → numeric column encoding, exhaustive over the closed union
 * (`core/content-enums`).
 *
 * **Why this is a third copy, and why that is not a duplication defect.**
 * `spawn-drain.ts` declares the identical table, and it is *not*
 * re-exported from there: that module's table is private to its own per-tick
 * projection and re-exporting it would make this file depend on the drain's
 * internals (`AGENTS.md` §3's public-entrypoint rule). The values are **column**
 * values for a hashed field, not rulebook numbers, and their only requirement is
 * stability (`R-16.5` folds the value and two runs must agree).
 *
 * A `Record<EnemyTier, number>` keyed by the closed union is what makes a new
 * tier a **compile error here** rather than a silent fallthrough
 * (`10` §9 NS-1) — which is the property that matters, and which a shared
 * exported constant would also have.
 *
 * **What enforces the two copies agreeing, stated exactly.** Neither table is
 * exported, so the check can only compare each writer's *observable output*:
 * `tests/unit/spawn/boss-materialisation.test.ts`, *"R-12.1: both encoders agree
 * — the DRAIN is really run, and so are both bosses"*, runs the real
 * `drainSpawnRequests` across all five archetypes the drain can realise,
 * materialises every `BOSS_DEFS` record, and compares both writers' `tier` column
 * against one pinned copy of the union's declaration order. It is a real check —
 * mutating the drain's `basic` encoding to `42` fails it, and mutating this
 * table's `guardian` encoding to `99` fails it.
 *
 * **The part the earlier wording got wrong, corrected rather than kept quiet.**
 * That wording claimed this test asserted a boss's row against "the value the
 * drain's own encoding writes for the same tier". It does not, and cannot: no
 * `ENEMY_DEFS` record carries a `guardian`/`finalboss` tier, so no drain-realised
 * row exists to compare a boss's against. And two entries in each table —
 * `elite` (5) and `miniboss` (6) — are written by **neither** writer, so no
 * runtime check can observe them; for those two the only guarantee is the
 * `Record<EnemyTier, number>` exhaustiveness that makes a new tier a compile
 * error (`10` §9 NS-1). Both limits are stated in the test too.
 * (`AGENTS.md` §3: a rule with no check is a rule that will be dropped silently —
 * but a check whose claim is wider than what it checks is that defect wearing a
 * better uniform, §6.)
 */
const BOSS_TIER_CODES = {
  basic: 0,
  fast: 1,
  tank: 2,
  ranged: 3,
  explosive: 4,
  elite: 5,
  miniboss: 6,
  guardian: 7,
  finalboss: 8,
} as const;

/**
 * The narrow world shape this step needs: the store map (`02` §4.4), written by
 * `02` §4.4 name.
 *
 * **Structural, like every other store view in `sim/spawn`** (`spawn-drain`'s
 * `SpawnDrainWorld`, `sim/boss`'s `BossStoreHost`). Importing `Sim` from
 * `sim/bootstrap` here would close an `IR-8` cycle — `bootstrap` reaches
 * `sim/spawn/index.ts` for the drain's scratch — so this declares only the one
 * member it uses and `Sim` satisfies it structurally. This is a fourth instance
 * of an existing pattern, not a new mechanism.
 *
 * **There is deliberately no `handles` member.** The boss handle is allocated by
 * `BossStartSystem` before this is called (`R-16.7`'s one allocator); a second
 * allocation here would be exactly the "second entity-allocation path"
 * `AGENTS.md` §5 forbids, and a member this step must not call would read as
 * permission to call it.
 */
export interface BossMaterialisationWorld {
  /** The per-world component stores, keyed by `02` §4.4 name. */
  readonly stores: {
    readonly byName: {
      get(name: string): unknown;
    };
  };
}

/** The `Enemy` store write this step performs (`sim/combat/enemy-store`). */
interface EnemyStoreView {
  set(index: number, row: EnemyRow): void;
}

/** The `Transform` store write this step performs (`sim/combat/transform-store`). */
interface TransformStoreView {
  place(index: number, position: { readonly x: number; readonly z: number }, rotY: number): void;
}

/** The `Health` store's create-or-get (`sim/combat/health-store`). */
interface HealthStoreView {
  recordFor(handle: EntityHandle): { health: number; maxHealth: number };
}

/**
 * What the materialisation wrote, so a caller and a test can distinguish "the
 * boss is a real entity" from "the row write was refused for a missing store".
 *
 * **Every field is a fact about what happened, not a second copy of a value.**
 * `position` is reported because the position is *chosen* here (the anchor scan)
 * and a caller has no other way to read the decision; the two booleans report
 * which row writes were possible, so a world missing a store produces a
 * *readable* absence rather than a silent partial entity — the defect class this
 * milestone exists to close.
 */
export interface BossMaterialisationResult {
  /** Whether the `Enemy` row was written (false when the world has no store). */
  readonly enemyRow: boolean;
  /** Whether the `Transform` row was written (false with no store, or no anchor). */
  readonly transformRow: boolean;
  /** Whether the `Health` row was written (false when the world has no store). */
  readonly healthRow: boolean;
  /** The `x` the boss was placed at, or `undefined` when it was not placed. */
  readonly x: number | undefined;
  /** The `z` the boss was placed at, or `undefined` when it was not placed. */
  readonly z: number | undefined;
}

/**
 * `R-11.15`'s anchor selection, resolved for a **one-shot** spawn.
 *
 * **The rule this encodes, and where the rulebook is silent.** `R-11.15` fixes
 * the anchor branch as *"nearest ranked `spawnAnchor` to the player within
 * `SPAWN_ANCHOR_MAX_M = 45.0` m"*, with an unconditional floor — *"Never spawn
 * within `SPAWN_MIN_PLAYER_DIST_M = 15.0` m of the player"* — and gives the
 * recovery as *"the spawn is skipped this tick (R-18.3)"*. That recovery assumes
 * a **director** spawn, which runs every tick and retries; `placeSpawn` says the
 * same (*"If that anchor fails the floor, the spawn is skipped this tick"*).
 *
 * A gate boss is not that. `BossStartSystem` materialises it on **exactly one
 * tick** — the store guard makes the start once per encounter (`R-1.8`: one gate,
 * one encounter) — so "skip and retry" has no next tick to retry on, and a
 * skipped `Transform` row strands the run in `GATE_ENCOUNTER` forever with a boss
 * the player can never reach. **That is not a hypothetical: measured on this
 * fixture, the player's position at the gate is `(23.37, −23.37)`, whose *nearest*
 * anchor is `(30, −10)` at `14.92 m` — inside the floor — so a strict
 * nearest-only reading writes no `Transform` row and the run never terminates.**
 *
 * The rulebook does not say what a one-shot gate spawn does when the nearest
 * anchor fails the floor. Per `AGENTS.md` §8 (*"When the design is silent: choose
 * the smallest reversible option … and amend the design doc in the same change"*)
 * this takes the smallest option that **respects the floor absolutely**: among the
 * anchors `R-11.15` already admits — those within `SPAWN_ANCHOR_MAX_M` — pick the
 * nearest one that also satisfies `SPAWN_MIN_PLAYER_DIST_M`. The floor is never
 * waived and no new constant is introduced; the only departure from the director
 * path is that the search continues past a floor-violating anchor instead of
 * giving up, which is precisely the retry a one-shot caller cannot perform.
 *
 * Ties resolve to the **lower-ranked index**, because the scan replaces the
 * incumbent only on a strictly smaller squared distance — deterministic without a
 * sort (`AGENTS.md` §4, `R-16.4`).
 *
 * **When it returns `undefined`.** Only when *no* anchor is both within
 * `SPAWN_ANCHOR_MAX_M` and outside the floor. `materialiseBossEntity` then takes
 * {@link bossFallbackAnchorFor}, so the boss still gets a position.
 *
 * **Called with the player's position** because that is `R-11.15`'s reference
 * point; the caller reads it from `world.progression.playerX/Z`, the same mirror
 * `stage-system`'s `playerPositionFor` reads.
 *
 * An anchor where the boss's capsule does not fit (`R-12.16`, {@link bossFitsAt}) is
 * skipped like one inside the floor.
 *
 * @param region the **loaded** region, for `R-11.15`'s authored anchor set.
 * @param playerX the player's X position, metres.
 * @param playerZ the player's Z position, metres.
 * @param radius the boss's capsule radius, metres (`R-2.7`).
 */
export function bossSpawnAnchorFor(
  region: RegionDef,
  playerX: number,
  playerZ: number,
  radius: number,
): { x: number; z: number } | undefined {
  const anchors = region.spawnAnchors;
  const maxSq = SPAWN_ANCHOR_MAX_M * SPAWN_ANCHOR_MAX_M;
  const floorSq = SPAWN_MIN_PLAYER_DIST_M * SPAWN_MIN_PLAYER_DIST_M;

  let bestX: number | undefined;
  let bestZ: number | undefined;
  let bestSq = maxSq;
  // Index order, replacing the incumbent only on a strictly smaller squared
  // distance — so an exact tie resolves to the lower-ranked anchor, which is
  // `R-11.15`'s *"nearest ranked"* order and is deterministic without a sort
  // (`AGENTS.md` §4, `R-16.4`). Squared distances keep the comparison exact and
  // need no `sqrt` (`R-16.6`).
  for (let i = 0; i < anchors.length; i += 1) {
    const anchor = anchors[i]!;
    const dx = anchor.x - playerX;
    const dz = anchor.z - playerZ;
    const sq = dx * dx + dz * dz;
    // `R-11.15`'s window, then its unconditional floor. The floor is a hard
    // reject, never a reason to search beyond the rule's own range.
    if (sq > maxSq) continue;
    if (sq < floorSq) continue;
    if (!bossFitsAt(region, anchor.x, anchor.z, radius)) continue;
    if (bestX === undefined || sq < bestSq) {
      bestSq = sq;
      bestX = anchor.x;
      bestZ = anchor.z;
    }
  }

  if (bestX === undefined || bestZ === undefined) return undefined;
  return { x: bestX, z: bestZ };
}

/**
 * `R-11.21` fallback — the position of a boss whose strict anchor search found
 * nothing. A boss is a one-shot spawn that must be targetable, so it is never
 * realised without a position. Only anchors where the boss's capsule fits are
 * considered (`R-12.16`, {@link bossFitsAt}). In order:
 *
 * 1. the nearest such anchor that clears `SPAWN_MIN_PLAYER_DIST_M`, at any distance
 *    (the floor is kept, only the `SPAWN_ANCHOR_MAX_M` window is widened);
 * 2. the nearest such anchor, when every one lies inside the floor;
 * 3. the region's `bossArena.arenaCenter`, then its `playerStart`, when no anchor
 *    fits.
 *
 * Squared distances, strict-less replacement and index order: the same
 * deterministic scan as {@link bossSpawnAnchorFor}, with no RNG and no sort.
 */
export function bossFallbackAnchorFor(
  region: RegionDef,
  playerX: number,
  playerZ: number,
  radius: number,
): { x: number; z: number } {
  const anchors = region.spawnAnchors;
  const floorSq = SPAWN_MIN_PLAYER_DIST_M * SPAWN_MIN_PLAYER_DIST_M;

  let clearIdx = -1;
  let clearSq = 0;
  let anyIdx = -1;
  let anySq = 0;
  for (let i = 0; i < anchors.length; i += 1) {
    if (!bossFitsAt(region, anchors[i]!.x, anchors[i]!.z, radius)) continue;
    const dx = anchors[i]!.x - playerX;
    const dz = anchors[i]!.z - playerZ;
    const sq = dx * dx + dz * dz;
    if (anyIdx < 0 || sq < anySq) {
      anyIdx = i;
      anySq = sq;
    }
    if (sq >= floorSq && (clearIdx < 0 || sq < clearSq)) {
      clearIdx = i;
      clearSq = sq;
    }
  }
  const chosen = clearIdx >= 0 ? clearIdx : anyIdx;
  if (chosen >= 0) return { x: anchors[chosen]!.x, z: anchors[chosen]!.z };
  const centre = region.bossArena?.arenaCenter ?? region.playerStart;
  return { x: centre.x, z: centre.z };
}

/**
 * `R-12.16` — whether a boss capsule of `radius` standing at `(x, z)` is clear of every solid a
 * boss collides with: the region's platforms and its obstacles taller than a step, generated
 * solid props included, never a ramp (the boss's collision groups, `R-12.15`'s D-529
 * amendment). A capsule that starts inside one is pushed out by the mover, and between two
 * solids closer than its diameter the push-out lands it in the other, where it stays. Touching
 * a face is clear. Squared distances, index order, no allocation beyond the cached solid set.
 */
export function bossFitsAt(region: RegionDef, x: number, z: number, radius: number): boolean {
  const solids = solidsFor(region);
  const platformCount = region.elevation.length;
  const radiusSq = radius * radius;
  for (let i = 0; i < solids.boxes.length; i += 1) {
    const b = solids.boxes[i]!;
    if (b.isRamp) continue;
    if (i >= platformCount && b.maxY - solids.floorY <= MAX_STEP_HEIGHT_M) continue;
    const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
    const dz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
    if (dx * dx + dz * dz < radiusSq) return false;
  }
  return true;
}

/**
 * `R-12.1` — **materialise a started boss as a real entity**: write the `Enemy`,
 * `Transform` and `Health` rows an ordinary wave enemy gets, at the handle the
 * encounter was bound at.
 *
 * The order is the drain's (`spawn-drain.ts`): resolve the stores once,
 * write `Enemy`, write `Health`, write `Transform`. It is not cosmetic — it is
 * what makes a partial materialisation legible. A world with no `Enemy` store can
 * realise no damageable entity at all, so that row is written first and the
 * others follow the same store-presence checks the drain uses.
 *
 * **The `Enemy` row's four columns** (`02` §4.4, `ENEMY_STORE_FIELDS`):
 * - `archetypeId` — `NO_ARCHETYPE_CODE` (`-1`), the sentinel the **`Enemy` store
 *   itself** declares for *"this entity has no enemy archetype"*
 *   (`sim/combat/enemy-store`). A boss is authored in `BOSS_DEFS`, and this column
 *   is an index into `ENEMY_DEFS`: `projectile-system.ts` builds its capsule
 *   radius table as `ENEMY_DEFS.map(...)` and `enemy-attack-system.ts` builds
 *   its attack rows the same way. Two catalogues whose indices both start at 0 are
 *   not one namespace, so a `BOSS_DEFS` index written here silently names a
 *   different record — the Guardian (`BOSS_DEFS[0]`) reads as
 *   `ENEMY_DEFS[0] = basic_crawler`, a **0.4 m** capsule against its authored
 *   **1.6 m**. `R-12.1` gives the boss its three rows; it does not give it an
 *   enemy archetype, and `-1` is the value that says so. Both consumers already
 *   treat it as "no archetype" and take their documented fallbacks, so the boss
 *   resolves against **no enemy row at all**.
 *   **Open consequence:** with the sentinel the boss's collision radius is the
 *   projectile probe radius, not its authored `capsule.radius`. That is the
 *   consumers' documented behaviour for an index no enemy catalogue names — it is
 *   not a wrong lookup — but it is still not the authored 1.6 m, and giving a boss
 *   capsule a proper source is an **owner question**. It is not solved by
 *   widening this column (`AGENTS.md` §1: never widen the owned artifact to satisfy
 *   one consumer).
 *   This column was the one `Enemy` column with no test; the test beside this
 *   module now asserts the sentinel **and** that neither consumer resolves the boss
 *   against an enemy row, in both directions.
 * - `faction` — `ENEMY_FACTION_HOSTILE` (0). `R-12.1`'s boss is an enemy the
 *   player's abilities target, and `targeting-system`'s filter reads exactly this
 *   column, which is the row's whole purpose here.
 * - `spawnAnchorIdx` — `NO_ANCHOR_INDEX` (`-1`), the sentinel `./placement`
 *   declares for *"this entity did not come from a placement"*, and the value the
 *   drain writes for a ring spawn (`spawn-drain.ts`). A boss takes `R-11.15`'s
 *   **anchor** branch, which is the one case the column could name an index — but
 *   the column's documented meaning is the drain's `usedAnchor` fallback flag
 *   (`0`/`1`), and writing an anchor index there would overload a column with a
 *   second meaning. `-1` says truthfully "no director placement happened", which
 *   is exactly the boss's case.
 * - `tier` — the boss's own tier, through `BOSS_TIER_CODES`. This is the value
 *   `R-9.1`'s XP/Essence rows are read from and the value the fold hashes.
 *
 * **One consequence this write has outside this file, stated here because this
 * write causes it:** the `Enemy` row puts the boss inside `R-11.14`'s
 * `enemiesAlive`, which is a row count (`sim/spawn/spawn-drain`), so while a gate
 * boss is alive it occupies one of `MAX_ENEMIES_ALIVE`'s 250 slots and the
 * director may spawn one fewer enemy than that rule's *non-boss* qualifier allows.
 * Measured: 10 drain-spawned enemies → `enemiesAlive = 10`, materialise the boss →
 * `11`. This is not an accident of the write — excluding the boss would mean the
 * count honouring the authored `countsTowardConcurrency` flag on each `EnemyDef`,
 * which no counter currently reads, and that is a change to the count's own module
 * plus a `R-11.14` amendment, i.e. an owner call (`AGENTS.md` §8). Both options
 * are an owner call: honour `countsTowardConcurrency` in the count, or accept the boss inside it.
 *
 * **`R-12.11`/`R-7.1`: the `Health` row carries the encounter's scaled max HP.**
 * `encounter.fsm.maxHealth` is `scaleBossStats(...)`'s output — `R-12.11`'s one
 * implementation — so this reads the rule's result rather than recomputing it
 * (`AGENTS.md` §1: a per-region multiplier has one declaration site). `health` is
 * seeded **full**, matching the drain, so the entity is alive rather than born at
 * zero; the FSM's own `DORMANT → INTRO → ACTIVE` sequence (`R-12.9`) governs when
 * it may be *damaged*, which is `boss-fsm`'s job and not this writer's.
 *
 * **`R-16.7`: no handle is allocated, and the slot is the caller's.** The handle
 * arrives from `BossStartSystem`'s `sim.world.handles.alloc()`, so the rows are
 * keyed by the slot that handle already owns. Binding the rows to a *different*
 * index would be the exact defect `R-16.7` forbids — one index, one live entity.
 *
 * @param world the store set to write into (`02` §4.4 by name).
 * @param hero the handle the encounter is bound at. Not reallocated here.
 * @param def the started encounter's record, for its catalogue index and tier.
 * @param encounter the started encounter, for `R-12.11`'s scaled max HP.
 * @param region the **loaded** region, for `R-11.15`'s authored anchor set.
 * @param playerX the player's X position, metres — `R-11.15`'s own reference
 *   point, read from the same progression mirror `stage-system` reads.
 * @param playerZ the player's Z position, metres.
 */
export function materialiseBossEntity(
  world: BossMaterialisationWorld,
  hero: EntityHandle,
  def: BossDef,
  encounter: BossEncounter,
  region: RegionDef,
  playerX: number,
  playerZ: number,
): BossMaterialisationResult {
  // `idx(hero)` — the row index is the handle's slot, never the packed handle.
  // Writing rows at the raw handle (`gen·2³² + index`) grows the SoA columns to
  // the packed value, stamping `highWater` at ≈4.3·10⁹ on a recycled slot and
  // making every per-tick sweep unbounded (the gate-tick hang, regression-tested in `tests/unit/boss/gate-tick-recycling.test.ts`).
  const slot = idx(hero);

  const enemyStore = world.stores.byName.get("Enemy") as EnemyStoreView | undefined;
  const transformStore = world.stores.byName.get("Transform") as TransformStoreView | undefined;
  const healthStore = world.stores.byName.get("Health") as HealthStoreView | undefined;

  // --- Row 1 (`02` §4.4 `Enemy`): what makes the boss a targeting candidate. ---
  let wroteEnemy = false;
  if (enemyStore !== undefined) {
    enemyStore.set(slot, {
      archetypeId: NO_ARCHETYPE_CODE,
      faction: ENEMY_FACTION_HOSTILE,
      // `-1`: this entity came from no director placement. See the docstring.
      spawnAnchorIdx: NO_ANCHOR_INDEX,
      tier: BOSS_TIER_CODES[def.tier],
    });
    wroteEnemy = true;
  }

  // --- Row 2 (`R-7.1`/`R-12.11` `Health`): what makes a resolved hit land. ------
  let wroteHealth = false;
  if (healthStore !== undefined) {
    const record = healthStore.recordFor(hero);
    record.maxHealth = encounter.fsm.maxHealth;
    record.health = encounter.fsm.maxHealth;
    wroteHealth = true;
  }

  // --- Row 3 (`02` §4.4 `Transform`): what puts the boss in the grid. ----------
  // `R-11.21`'s strict search first; a boss is never left without a position, so a
  // miss takes `bossFallbackAnchorFor` (the fallback chain recorded in D-260).
  const anchor =
    bossSpawnAnchorFor(region, playerX, playerZ, def.capsule.radius) ??
    bossFallbackAnchorFor(region, playerX, playerZ, def.capsule.radius);
  let wroteTransform = false;
  if (transformStore !== undefined && anchor !== undefined) {
    // `rotY` starts at 0: `R-11.7`'s facing is written from a behaviour's intent
    // on a think tick, and a spawn has no chosen facing before it thinks. Zero is
    // the honest initial value — the same reasoning the drain records at
    // `spawn-drain.ts`.
    transformStore.place(slot, { x: anchor.x, z: anchor.z }, 0);
    wroteTransform = true;
  }

  return {
    enemyRow: wroteEnemy,
    transformRow: wroteTransform,
    healthRow: wroteHealth,
    x: wroteTransform ? anchor!.x : undefined,
    z: wroteTransform ? anchor!.z : undefined,
  };
}
