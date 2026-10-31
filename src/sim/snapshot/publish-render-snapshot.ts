/**
 * `sim/snapshot/publish-render-snapshot` — the `RenderSnapshot` producer
 * (`02` §9.1's contract, `02` §3.1's loop, `15` §11.3).
 *
 * **What it is.** The one function `02` §3.1's accumulator pseudocode calls
 * after a tick batch:
 *
 * ```
 * alpha = accumulator / TICK_DURATION        // ∈ [0,1), render-only (R-2.12)
 * publishRenderSnapshot(sim, alpha)          // §10.1
 * ```
 *
 * It packs the sim's current read-only view for `render` (L4). `render` never
 * reads component stores directly (`02` §9.1, charter §2.3); it reads what this
 * function publishes. The type itself is L0 (`core/contracts`, `RenderSnapshot`)
 * because `render` (L4) reads it while `sim` (L2) produces it (`AGENTS.md` §3);
 * this module imports it downward and never redeclares it.
 *
 * **What it reads, and why it is honest at M2.** It reads exactly the stores M2
 * publishes in `world.stores.byName` (`sim/combat/component-stores`) plus the
 * render-only `Transform`/`RenderReference` stores a later milestone adds, reached
 * the same structural way `collision-system` reaches `Transform` — never a
 * module-global, never a second store. A world with **no** positioned entities
 * publishes an empty `entities` block, a player at the origin, and no bosses: the
 * honest value of a world with nothing positioned, matching
 * `collision-system`'s stated behaviour ("the honest state of a world with no
 * positioned entities"). It invents no entity and no position.
 *
 * **Determinism (`AGENTS.md` §4).** The entity block is filled in ascending slot
 * index (`R-2.11`), the order the SoA store's `forEachRow` already yields — no
 * `Map`/`Set` iteration decides an outcome and no `Array.sort` is used. `alpha`
 * is copied through unchanged and never written back into sim state (R-2.12).
 */

import type { RenderSnapshot } from "@/core/contracts";
import type { EntityHandle } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import type { Sim } from "../bootstrap";

/** The packed lanes of one `entities` row (`02` §9.1). */
const LANES_PER_ENTITY = 7;

/** A `Transform` row as the snapshot reads it (`02` §4.4: `pos`, `rotY`). */
interface TransformRow {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly rotY?: number;
}

/** The store shapes this producer reads, structurally (never a concrete class). */
interface TransformReadStore {
  forEachRow?(fn: (index: number, row: TransformRow) => void): void;
  slots?(): Iterable<number>;
  get?(index: number): TransformRow | undefined;
}

interface RenderRefReadStore {
  get?(index: number): { meshKind?: number; tint?: number } | undefined;
}

/**
 * Publish the current `RenderSnapshot` for `render` (`02` §9.1). `alpha` is the
 * render-only interpolation factor (`R-2.12`); this function never writes it into
 * a sim store. The returned object is a fresh allocation (once per rendered frame,
 * not per tick — `02` §9.1: "published once per rendered frame after the tick
 * batch"), and its typed array is a copy so a later store write cannot change what
 * `render` already holds.
 */
export function publishRenderSnapshot(sim: Sim, alpha: number): RenderSnapshot {
  const { world } = sim;

  const transform = world.stores.byName.get("Transform") as TransformReadStore | undefined;
  const renderRef = world.stores.byName.get("RenderReference") as RenderRefReadStore | undefined;

  const indices: number[] = [];
  const rows: TransformRow[] = [];
  if (transform?.forEachRow !== undefined) {
    transform.forEachRow((index, row) => {
      indices.push(index);
      rows.push(row);
    });
  }

  const entities = new Float32Array(indices.length * LANES_PER_ENTITY);
  for (let i = 0; i < indices.length; i += 1) {
    const index = indices[i]!;
    const row = rows[i]!;
    const ref = renderRef?.get?.(index);
    const base = i * LANES_PER_ENTITY;
    entities[base + 0] = index;
    entities[base + 1] = row.x ?? 0;
    entities[base + 2] = row.y ?? 0;
    entities[base + 3] = row.z ?? 0;
    entities[base + 4] = row.rotY ?? 0;
    entities[base + 5] = ref?.meshKind ?? 0;
    entities[base + 6] = ref?.tint ?? 0;
  }

  const playerRow = transform?.get?.(PLAYER_SLOT_INDEX);

  refreshPerfCounters(sim);

  return {
    tick: world.tick,
    alpha,
    entities,
    player: {
      handle: allocPlayerHandle(),
      x: playerRow?.x ?? 0,
      y: playerRow?.y ?? 0,
      z: playerRow?.z ?? 0,
      rotY: playerRow?.rotY ?? 0,
      grounded: true,
    },
    lockOnHandle: readLockOnHandle(world.stores.byName),
    bosses: [],
  };
}

/**
 * The player is entity slot 1 in every `createSim` world: slot 0 is the reserved
 * `NULL_HANDLE` (`sim/ecs/entity`) and the player is the first entity allocated.
 * At M2 no system allocates it yet, so the read is an honest absence (x/y/z 0).
 */
const PLAYER_SLOT_INDEX = 1;

/** The player's published handle. Slot 1 is not yet allocated at M2, so this is `NULL_HANDLE`. */
function allocPlayerHandle(): EntityHandle {
  return NULL_HANDLE;
}

/**
 * The sim-owned lock target (`R-4.4`), read from the `Target` store's row for the
 * player. Publish-only: no gameplay system reads this value back (`02` §9.1). At
 * M2 no lock system exists, so this is `null`; M4's lock resolution fills it.
 */
function readLockOnHandle(stores: ReadonlyMap<string, unknown>): EntityHandle | null {
  const target = stores.get("Target") as { get?(index: number): unknown } | undefined;
  const row = target?.get?.(PLAYER_SLOT_INDEX) as { targetHandle?: EntityHandle } | undefined;
  const handle = row?.targetHandle;
  if (handle === undefined || handle === NULL_HANDLE) return null;
  return handle;
}

/**
 * Refresh the write-only `PerfCounters` from live sim state (`13` §11.1, §11.4).
 * This is the sim's **write** side and the only place a profiler value is
 * produced; nothing in `sim` reads a counter back (`13` §11.4, `R-16.3`). It runs
 * once per published frame — the same cadence as the snapshot — never per tick,
 * so it is not on the hot path (`13` §11.2).
 *
 * `activeEntities` is the health store's record count: every damageable entity
 * carries a `Health` row (`R-7.1`), so it is the honest live-entity measure at
 * M2. `activeProjectiles` and the drop count come from the projectile store,
 * which owns both (`R-11.14`, `R-18.4`). `poolGrowthEvents` and `hotPathAllocs`
 * stay at their construction value (`0`) — no pool grows (gate A10) and the hot
 * path allocates nothing (gate A9); they are reported, not invented.
 */
function refreshPerfCounters(sim: Sim): void {
  const perf = sim.perf;
  const stores = sim.world.stores.byName;

  const health = stores.get("Health") as { size?: number } | undefined;
  perf.setActiveEntities(health?.size ?? 0);

  const projectile = stores.get("Projectile") as
    { liveCount?: number; droppedSpawnCount?: number } | undefined;
  perf.setActiveProjectiles(projectile?.liveCount ?? 0);
  perf.setProjectileDroppedSpawns(projectile?.droppedSpawnCount ?? 0);
}
