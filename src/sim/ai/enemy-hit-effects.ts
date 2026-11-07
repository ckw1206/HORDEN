/**
 * `sim/ai/enemy-hit-effects` — what a resolved hit does to an enemy beyond its
 * health: `R-11.11`'s stagger gated by `poise`, and `R-11.3`'s on-death modifier
 * burst. `DamageSystem` calls both in the rule's position; neither computes
 * damage arithmetic beyond handing the `R-6` pipeline an instance.
 *
 * **Determinism (`AGENTS.md` §4).** Integer tick counters and one squared-distance
 * comparison; no clock, no RNG, no iteration.
 */

import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import { modifierParam } from "@/content/enemies/elites";
import type { World } from "../bootstrap";
import {
  createDamageInstance,
  eliteDamage,
  eliteDefForArchetypeCode,
  eliteModifierForArchetypeCode,
  enemyPoise,
} from "../combat";
import { ENEMY_DEFS, ARCHETYPE_STATS } from "@/content/enemies";
import { baseArchetypeCode } from "../combat/elite-codes";
import { applyHitStagger, STAGGER_MIN_HIT_FRAC } from "./enemy-damage-reaction";
import { aiRecordsFor } from "./enemy-ai-registry";

/** The `Enemy` row's `archetypeId` for `handle`, or `undefined` for a non-enemy. */
export function enemyCodeOf(world: World, handle: EntityHandle): number | undefined {
  const store = world.stores.byName.get("Enemy") as
    { archetypeCodeAt(index: number): number | undefined } | undefined;
  return store?.archetypeCodeAt(idx(handle));
}

/**
 * `R-11.11`: a hit staggers the enemy when its damage is at least
 * `STAGGER_MIN_HIT_FRAC` of the target's max health, unless its `poise` is at or
 * above the immune threshold (an elite's `poise = 1`, `R-11.18`). A handle with no live AI
 * record is left alone.
 */
export function staggerEnemyOnHit(
  world: World,
  handle: EntityHandle,
  code: number,
  hitDamage: number,
  maxHealth: number,
): void {
  if (hitDamage < STAGGER_MIN_HIT_FRAC * maxHealth) return;
  const record = aiRecordsFor(world)[idx(handle)];
  if (record === undefined || record.handle !== handle) return;
  applyHitStagger(record, enemyPoise(code));
}

/**
 * `R-11.3`: an elite whose modifier declares an on-death burst (`radiusM > 0`)
 * damages the player if the player stands inside the radius when it dies. The
 * damage is `damageFrac` of the elite's own scaled per-hit damage, in the
 * modifier's element, queued like any other instance (`R-18.6`: it resolves on
 * the next tick). Returns whether an instance was queued.
 */
export function burstOnEliteDeath(world: World, handle: EntityHandle, code: number): boolean {
  const modifier = eliteModifierForArchetypeCode(code);
  if (modifier === undefined) return false;
  const radius = modifierParam(modifier, "radiusM");
  if (radius <= 0) return false;

  const players = world.stores.byName.get("Player") as
    { forEachRow(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  let player: EntityHandle | undefined;
  players?.forEachRow((index) => {
    if (player === undefined) player = index as EntityHandle;
  });
  if (player === undefined) return false;

  const transforms = world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const self = transforms?.get(idx(handle));
  const other = transforms?.get(idx(player));
  if (self === undefined || other === undefined) return false;
  const dx = (other["x"] as number) - (self["x"] as number);
  const dz = (other["z"] as number) - (self["z"] as number);
  if (dx * dx + dz * dz > radius * radius) return false;

  const record = aiRecordsFor(world)[idx(handle)];
  const elite = eliteDefForArchetypeCode(code);
  let hit = record?.damage;
  if (hit === undefined) {
    const def = ENEMY_DEFS[baseArchetypeCode(code)];
    const base = def === undefined ? 0 : (ARCHETYPE_STATS.get(def.id)?.damage ?? 0);
    hit = elite === undefined ? base : eliteDamage(elite, base);
  }

  const instance = createDamageInstance();
  instance.sourceHandle = handle;
  instance.targetHandle = player;
  instance.abilityId = null;
  const element = modifier.params["element"];
  instance.element = (
    typeof element === "string" ? element : "Physical"
  ) as typeof instance.element;
  instance.tick = world.tick;
  instance.baseDamage = hit * modifierParam(modifier, "damageFrac");
  instance.pctPool = 1;
  instance.critEligible = false;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = true;
  world.queues.damage.enqueue(instance);
  return true;
}
