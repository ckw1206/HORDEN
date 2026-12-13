/**
 * `sim/boss/boss-move-behaviours` — what a boss move does on its active frame (`R-12.6`,
 * `06` §10.1, §11).
 *
 * A move names a record in `content/bosses/moves` through its `abilityRef`; the record's
 * `kind` picks one behaviour from {@link BOSS_MOVE_BEHAVIOURS}. Nothing here compares a move
 * id or a boss id: a new shape is one entry in the table and one record.
 *
 * The hit is tested once, on the tick the wind-up gives way to the active window, against the
 * player's position on that tick. The boss does not walk during the wind-up or the active
 * window (`canBossWalk`), and the telegraph is up for the whole wind-up (`R-12.6`), so a player
 * who has left the shape by that tick is not hit.
 *
 * Damage is the record's `damageFrac` of the boss's `baseDamage`, times the boss damage factor
 * (`R-12.11`), enqueued through the ordinary damage queue with the record id as `abilityId`, so
 * the pipeline resolves it and publishes `DamageDealt` (`R-6.12`).
 *
 * A hit of a `heavy` move also stuns the player (`R-8.9`, `R-8.12`: a light move never does) for
 * `STUN_BASE_DURATION_S × (1 − playerStatusResist)` (`R-3.11`), taking the longer of that and
 * any stun already running. A player inside an i-frame window on the hit tick (`R-7.5`, a
 * dash) takes neither the damage nor the stun.
 */

import { goddessAimPoint, hurtGoddessBySkill } from "../defense/pull";
import { LIVING_PLAYER_SCRATCH, collectLivingPlayers, coPlayerCount } from "../player";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { bossMoveEffectFor, type BossMoveEffectDef, type BossMoveKind } from "@/content/bosses";
import { idx, type EntityHandle } from "@/core/ecs";
import type { Sim } from "../bootstrap";
import {
  createDamageInstance,
  isInvulnerable,
  playerStunTicks,
  type HealthStore,
  type PlayerStore,
} from "../combat";
import { sumRunModifiers } from "../progression";
import type { BossEncounter } from "./boss-encounter";
import { bossDamageMult } from "./boss-scaling";

/** The positions and aim a behaviour reads. Reused between moves; fully rewritten per call. */
export interface BossMoveContext {
  bossX: number;
  bossZ: number;
  /** The boss's facing, a unit vector, or `(0, 0)` when it has none. */
  facingX: number;
  facingZ: number;
  playerX: number;
  playerZ: number;
}

/** Whether the move's shape covers the player, for one record. */
export type BossMoveShapeTest = (effect: BossMoveEffectDef, ctx: BossMoveContext) => boolean;

/** The hit-test of each shape. The table is only looked up, never iterated. */
export const BOSS_MOVE_BEHAVIOURS: ReadonlyMap<BossMoveKind, BossMoveShapeTest> = new Map<
  BossMoveKind,
  BossMoveShapeTest
>([
  [
    "circle",
    (effect, ctx): boolean => {
      const dx = ctx.playerX - ctx.bossX;
      const dz = ctx.playerZ - ctx.bossZ;
      const reach = effect.reachM + PLAYER_CAPSULE_RADIUS_M;
      return dx * dx + dz * dz <= reach * reach;
    },
  ],
  [
    "arc",
    (effect, ctx): boolean => {
      const dx = ctx.playerX - ctx.bossX;
      const dz = ctx.playerZ - ctx.bossZ;
      const reach = effect.reachM + PLAYER_CAPSULE_RADIUS_M;
      const distSq = dx * dx + dz * dz;
      if (distSq > reach * reach) return false;
      // The player standing on the boss's centre is inside every arc.
      if (!(distSq > 0)) return true;
      const faceSq = ctx.facingX * ctx.facingX + ctx.facingZ * ctx.facingZ;
      // A boss that has never faced anything strikes toward the player.
      if (!(faceSq > 0)) return true;
      const dot = dx * ctx.facingX + dz * ctx.facingZ;
      if (dot <= 0) return false;
      // cos(angle) >= cosHalf, squared on both sides so no root is taken.
      return dot * dot >= effect.arcCosHalf * effect.arcCosHalf * distSq * faceSq;
    },
  ],
  [
    "line",
    (effect, ctx): boolean => {
      const faceSq = ctx.facingX * ctx.facingX + ctx.facingZ * ctx.facingZ;
      if (!(faceSq > 0)) return false;
      const dx = ctx.playerX - ctx.bossX;
      const dz = ctx.playerZ - ctx.bossZ;
      const norm = Math.sqrt(faceSq);
      const fx = ctx.facingX / norm;
      const fz = ctx.facingZ / norm;
      const along = dx * fx + dz * fz;
      if (along < 0 || along > effect.reachM + PLAYER_CAPSULE_RADIUS_M) return false;
      const across = dx * -fz + dz * fx;
      const half = effect.widthM / 2 + PLAYER_CAPSULE_RADIUS_M;
      return across * across <= half * half;
    },
  ],
  // A `none` move deals no damage of its own: its hazard or summon pack is its effect.
  ["none", (): boolean => false],
  // D-685: a dash and a leap deal their damage while they move and when they land
  // (`boss-move-motion`), never on the first active tick.
  ["dash", (): boolean => false],
  ["leap", (): boolean => false],
]);

/** The `Transform` row columns a move reads, through the store's own `get`. */
interface TransformReader {
  get(
    index: number,
  ):
    | { readonly x: number; readonly z: number; readonly facingX: number; readonly facingZ: number }
    | undefined;
}

const goddessPoint = { x: 0, z: 0 };

const context: BossMoveContext = {
  bossX: 0,
  bossZ: 0,
  facingX: 0,
  facingZ: 0,
  playerX: 0,
  playerZ: 0,
};

/** One move's damage to the player at difficulty `d`: the record's share of `baseDamage`. */
export function bossMoveDamage(effect: BossMoveEffectDef, baseDamage: number, d: number): number {
  return effect.damageFrac * baseDamage * bossDamageMult(d);
}

/**
 * Resolve the active frame of the move whose record is `abilityRef`: test its shape against the
 * player and enqueue one damage instance when it covers them. A `heavy` move also stuns the
 * player (`R-8.12`). Returns whether the player was hit.
 */
export function resolveBossMove(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  abilityRef: string,
  heavy: boolean,
): boolean {
  const effect = bossMoveEffectFor(abilityRef);
  if (effect === undefined) return false;
  const covers = BOSS_MOVE_BEHAVIOURS.get(effect.kind);
  if (covers === undefined) return false;

  const transforms = sim.world.stores.byName.get("Transform") as TransformReader | undefined;
  const row = transforms?.get(idx(bossHandle));
  if (row === undefined) return false;
  context.bossX = row.x;
  context.bossZ = row.z;
  context.facingX = row.facingX;
  context.facingZ = row.facingZ;
  // D-680: the move's shape is tested against every living player; each one it covers is hit
  // (and stunned by a heavy move). A solo run tests its one player, as before.
  const run = sim.world.progression;
  const coop = coPlayerCount(run) > 0;
  const total = coop ? collectLivingPlayers(sim.world, encounter.playerHandle) : 1;
  let hit = false;
  for (let i = 0; i < total; i += 1) {
    const view = coop ? LIVING_PLAYER_SCRATCH[i]! : null;
    context.playerX = view === null ? run.playerX : view.x;
    context.playerZ = view === null ? run.playerZ : view.z;
    if (!covers(effect, context)) continue;
    const targetHandle = (view === null ? encounter.playerHandle : view.handle) as EntityHandle;
    damagePlayerWithMove(sim, encounter, bossHandle, effect, targetHandle, heavy);
    hit = true;
  }
  // D-686: in a defense run the same shape is tested against the goddess's body.
  if (goddessAimPoint(sim.world, row.x, row.z, goddessPoint)) {
    context.playerX = goddessPoint.x;
    context.playerZ = goddessPoint.z;
    if (covers(effect, context)) {
      hurtGoddessBySkill(
        sim.world,
        bossMoveDamage(effect, encounter.def.baseDamage, encounter.difficulty),
      );
      hit = true;
    }
  }
  return hit;
}

/**
 * One boss move's hit on one player: a damage instance of the record's share of `baseDamage`
 * through the ordinary pipeline, plus the stun of a `heavy` move (`R-8.12`). Shared by the
 * shape moves and by the moving ones (`boss-move-motion`, D-685).
 */
export function damagePlayerWithMove(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  effect: BossMoveEffectDef,
  targetHandle: EntityHandle,
  heavy: boolean,
): void {
  const instance = createDamageInstance();
  instance.sourceHandle = bossHandle;
  instance.targetHandle = targetHandle;
  instance.abilityId = effect.id;
  instance.element = effect.element;
  instance.tick = sim.world.tick;
  instance.baseDamage = bossMoveDamage(effect, encounter.def.baseDamage, encounter.difficulty);
  instance.pctPool = 1;
  instance.critEligible = false;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = false;
  sim.world.queues.damage.enqueue(instance);
  if (heavy) stunPlayer(sim, targetHandle);
}

/**
 * `R-8.9`, `R-8.12`, `R-3.11`: stun the player hit by a heavy boss move, unless an i-frame window covers it.
 * The queued hit resolves in the next tick's `DamageSystem` (it runs before this system), so
 * the i-frame test uses that tick too: the stun lands exactly when the damage does (`R-7.5`).
 */
function stunPlayer(sim: Sim, player: EntityHandle): void {
  const world = sim.world;
  const health = world.stores.byName.get("Health") as HealthStore | undefined;
  const record = health?.peek(player);
  if (record !== undefined && isInvulnerable(record, world.tick + 1)) return;
  const players = world.stores.byName.get("Player") as PlayerStore | undefined;
  const resist = sumRunModifiers(world.progression, "statusResist", "pctAdd");
  players?.applyStun(idx(player), playerStunTicks(resist));
}
