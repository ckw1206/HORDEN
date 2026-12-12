/**
 * `sim/systems/coop-down` — the co-op down and revive rule (D-672).
 *
 * A co-op player whose health reaches 0 while a teammate is still up is **downed**, not dead: it
 * keeps a sliver of health, is invulnerable (so enemies and bosses skip it, `R-7.5`), casts and
 * moves no more, and waits. A teammate standing within `COOP_REVIVE_RADIUS_M` for
 * `COOP_REVIVE_TICKS` revives it at `COOP_REVIVE_HEALTH_FRACTION` of its maximum health. The
 * run ends when the last up player falls: the lead player is then killed through the ordinary
 * `R-7.8` path (health 0, the death lockout), so the run's one terminal rule is unchanged.
 *
 * A solo run (`coDown` empty) never reaches any of this: every entry point returns at once.
 */

import type { EntityHandle } from "@/core/ecs";
import {
  COOP_REVIVE_HEALTH_FRACTION,
  COOP_REVIVE_INVULNERABLE_TICKS,
  COOP_REVIVE_RADIUS_M,
  COOP_REVIVE_TICKS,
} from "@/content/balance";
import { NO_TICK, setInvulnerable, type HealthRecord, type HealthStore } from "../combat";
import { isPlayerDown, playerHandleOf } from "../player";
import type { Sim } from "../bootstrap";

/** Invulnerable "forever": a downed player stays out of every active pass until revived. */
const DOWNED_HOLD_TICKS = 1 << 30;

/** The world's `Health` store by its published name (not `healthStoreFor`, which would close an import cycle with `HealthSystem`). */
function healthStoreOf(sim: Sim): HealthStore {
  return sim.world.stores.byName.get("Health") as HealthStore;
}

/** The player index owning `handle`, or `-1` when it is no player. */
function playerIndexOf(sim: Sim, handle: EntityHandle): number {
  if (playerHandleOf(sim.world) === handle) return 0;
  const co = sim.world.progression.coPlayers;
  for (let i = 0; i < co.length; i += 1) if (co[i]!.handle === handle) return i + 1;
  return -1;
}

/**
 * Called when `handle`'s health first reaches 0. Returns true when the player was downed (the
 * caller then skips the death), false when it dies for real: a solo run, a non-player, or the
 * last player up.
 */
export function downCoopPlayer(sim: Sim, handle: EntityHandle, record: HealthRecord): boolean {
  const run = sim.world.progression;
  if (run.coDown.length === 0) return false;
  const k = playerIndexOf(sim, handle);
  if (k < 0 || isPlayerDown(run, k)) return false;
  let othersUp = 0;
  for (let j = 0; j < run.coDown.length; j += 1) {
    if (j !== k && !isPlayerDown(run, j)) othersUp += 1;
  }
  if (othersUp === 0) {
    // The last player up falls. If the lead is downed, kill it so the run ends by `R-7.8`.
    const lead = playerHandleOf(sim.world);
    if (k !== 0 && lead !== undefined) {
      const leadRecord = healthStoreOf(sim).peek(lead);
      if (leadRecord !== undefined) {
        leadRecord.health = 0;
        setInvulnerable(leadRecord, NO_TICK);
      }
    }
    return false;
  }
  run.coDown[k] = 0;
  record.health = 1;
  setInvulnerable(record, sim.world.tick + DOWNED_HOLD_TICKS);
  return true;
}

/** One tick of revive progress for every downed player. */
export function stepCoopRevive(sim: Sim): void {
  const run = sim.world.progression;
  const n = run.coDown.length;
  if (n === 0) return;
  const lead = playerHandleOf(sim.world);
  if (lead === undefined) return;
  const store = healthStoreOf(sim);
  for (let k = 0; k < n; k += 1) {
    if (!isPlayerDown(run, k)) continue;
    const body = k === 0 ? run : run.coPlayers[k - 1]!;
    // Progress only while an up teammate is in range; stepping away resets it.
    let near = false;
    for (let j = 0; j < n && !near; j += 1) {
      if (j === k || isPlayerDown(run, j)) continue;
      const other = j === 0 ? run : run.coPlayers[j - 1]!;
      const dx = other.playerX - body.playerX;
      const dz = other.playerZ - body.playerZ;
      near = dx * dx + dz * dz <= COOP_REVIVE_RADIUS_M * COOP_REVIVE_RADIUS_M;
    }
    run.coDown[k] = near ? run.coDown[k]! + 1 : 0;
    if (run.coDown[k]! < COOP_REVIVE_TICKS) continue;
    const handle = (k === 0 ? lead : run.coPlayers[k - 1]!.handle) as EntityHandle;
    const record = store.peek(handle);
    if (record !== undefined) {
      record.health = record.maxHealth * COOP_REVIVE_HEALTH_FRACTION;
      setInvulnerable(record, sim.world.tick + COOP_REVIVE_INVULNERABLE_TICKS);
    }
    run.coDown[k] = -1;
  }
}
