/**
 * `sim/player/player-stats` — the writers that carry the run's stat sums onto the
 * player's `Health` row (`R-7.1`, `R-7.10`).
 *
 * The in-run stat sheet is `RunProgression.modifiers`, folded without allocating
 * by `sim/progression/derived-stats`. The player's `Health` row is the only place
 * a derived stat is *stored* rather than read each tick, so these two entry points
 * are the only code that moves a stat onto it. They take the already-folded sums as
 * arguments: `sim/bootstrap` imports this module, and importing `sim/progression`
 * here would close an `IR-8` cycle through `world-progression`.
 *
 * - {@link syncPlayerMaxHealth} re-derives `maxHealth` after an upgrade lands
 *   (`R-7.1`) and never heals: a higher ceiling leaves `health` where it was.
 * - {@link healPlayer} applies a heal scaled by `healingEffectiveness` (`R-7.10`).
 *
 * Determinism (`AGENTS.md` §4): arithmetic only; no clock, no RNG, no allocation.
 *
 * Layer: L2 (`sim`), importing `sim/combat` through its barrel.
 */

import { applyHeal, computeMaxHealth, type HealthStore } from "@/sim/combat";
import { playerBaseMaxHealth, playerHandleOf, type PlayerWorldSlice } from "./player-entity";

/** The player's `Health` record, or `undefined` before the player exists. */
function playerHealthOf(world: PlayerWorldSlice) {
  const handle = playerHandleOf(world);
  if (handle === undefined) return undefined;
  const store = world.stores.byName.get("Health") as HealthStore | undefined;
  return store?.peek(handle);
}

/** `R-7.6` — whether the player's health has reached 0 (the `DYING` window or later). */
export function playerIsDowned(world: PlayerWorldSlice): boolean {
  const record = playerHealthOf(world);
  return record !== undefined && record.health <= 0;
}

/**
 * `R-7.1` — set the player's `maxHealth` to
 * `(PLAYER_BASE_HEALTH × (1 + maxHealthPctSum) + maxHealthFlatSum) × (1 + lastTerm)`, the last
 * factor being the run's frozen Challenge term (`R-1.18`, unchanged by in-run modifiers). `health` is
 * not raised, so taking a max-health upgrade does not heal; it is lowered only if
 * the new ceiling is below it.
 */
export function syncPlayerMaxHealth(
  world: PlayerWorldSlice,
  maxHealthPctSum: number,
  maxHealthFlatSum: number,
  maxHealthLastTerm = 0,
): void {
  const record = playerHealthOf(world);
  if (record === undefined) return;
  const maxHealth = computeMaxHealth(
    playerBaseMaxHealth(world),
    maxHealthPctSum,
    maxHealthFlatSum,
    maxHealthLastTerm,
  );
  record.maxHealth = maxHealth;
  if (record.health > maxHealth) record.health = maxHealth;
}

/**
 * `R-7.10` — heal the player by `amount × effectiveness`, clamped to `maxHealth`.
 * A dead player is not revived (`applyHeal`).
 */
export function healPlayer(world: PlayerWorldSlice, amount: number, effectiveness: number): void {
  const record = playerHealthOf(world);
  if (record === undefined) return;
  applyHeal(record, amount, effectiveness);
}
