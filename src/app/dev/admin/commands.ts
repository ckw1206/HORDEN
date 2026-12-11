/**
 * `app/dev/admin/commands` — the dev admin overlay's debug commands (`DECISIONS.md` D-541
 * decision 3). Dev only.
 *
 * Every command runs **at a tick boundary**, called by the run driver's tap between two
 * `stepSimulation` calls, and writes only through the sim's own writers: the spawn drain, the
 * boss start, the destroy queue, the progression writers, the level-up outcome handler, the loot
 * sources and the essence ledger. No command reads a clock and none draws unseeded randomness;
 * the ones that draw (loot) use the run's own seeded streams.
 *
 * A command that would pass a cap is clamped and says which rule did it (`./caps`).
 */

import { ABILITY_DEFS, ABILITY_LEVEL_MAX, SLOTS_ACTIVE_MAX } from "@/content/abilities";
import {
  assignActiveSlot,
  createAbilityInstance,
  lowestFreeActiveSlot,
  replaceActiveSlot,
} from "@/sim/abilities";
import { WAVES_PER_WAVE_REGION } from "@/content/balance";
import { BOSS_DEFS } from "@/content/bosses";
import { ENEMY_DEFS } from "@/content/enemies";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { requireRegion } from "@/content/maps";
import { LIVE_TUNING } from "@/content/tuning";
import type { EntityHandle } from "@/core/ids";
import { applyLevelUpSelection, setRunTimeS, type Sim } from "@/sim";
import { dropBossLoot, dropOneFind } from "@/sim/loot";
import {
  bankEssence,
  awardXp,
  PLAYER_LEVEL_CAP,
  selectionTargetValid,
  xpToNext,
} from "@/sim/progression";
import { baseArchetypeCode } from "@/sim/combat";
import {
  createSpawnDrainScratch,
  createSpawnRequestBuffer,
  difficulty,
  drainSpawnRequests,
  enemiesAlive,
  livePooledEnemies,
  materialiseBossEntity,
  Promotion,
} from "@/sim/spawn";
import { playerHandleOf } from "@/sim/player";
import { startBossEncounter } from "@/sim/boss";
import { clampEnemySpawn, clampLevelGrant } from "./caps";

/** A debug command. */
export type DebugCommand =
  | {
      readonly kind: "spawn";
      readonly archetypeId: string;
      readonly count: number;
      readonly distanceM: number;
    }
  | { readonly kind: "spawnBoss"; readonly bossId: string; readonly distanceM: number }
  | { readonly kind: "killAll" }
  | { readonly kind: "grantXp"; readonly amount: number }
  | { readonly kind: "grantLevels"; readonly count: number }
  | { readonly kind: "grantSkill"; readonly abilityId: string }
  | { readonly kind: "upgradeSkill"; readonly abilityId: string }
  | { readonly kind: "setSkillLevel"; readonly abilityId: string; readonly level: number }
  | { readonly kind: "learnSkill"; readonly abilityId: string }
  | { readonly kind: "maxAllSkills" }
  | { readonly kind: "setLevel"; readonly level: number }
  | { readonly kind: "healFull" }
  | { readonly kind: "nextWave" }
  | { readonly kind: "giveEssence"; readonly amount: number }
  | { readonly kind: "giveLoot" }
  | { readonly kind: "giveLodestone" }
  | { readonly kind: "giveSigil" }
  | { readonly kind: "jumpToWave"; readonly wave: number }
  | { readonly kind: "jumpToTime"; readonly seconds: number };

/** What a command did: a line for the panel's log. */
export interface CommandResult {
  readonly ok: boolean;
  readonly message: string;
}

const ok = (message: string): CommandResult => ({ ok: true, message });
const refused = (message: string): CommandResult => ({ ok: false, message });

/** A slot view of the player's position (`world.progression` mirrors it). */
function playerXZ(sim: Sim): { x: number; z: number } {
  return { x: sim.world.progression.playerX, z: sim.world.progression.playerZ };
}

interface EnemyStoreView {
  slots(): Iterable<number>;
  get(index: number): { archetypeId: number } | undefined;
}

/** Spawn a ring of `count` of one archetype at `distanceM` from the player (`R-11.14` clamps). */
function spawnEnemies(
  sim: Sim,
  archetypeId: string,
  count: number,
  distanceM: number,
): CommandResult {
  const def = ENEMY_DEFS.find((d) => d.id === archetypeId);
  if (def === undefined) return refused(`No enemy "${archetypeId}".`);
  const world = sim.world;
  const clamp = clampEnemySpawn(count, enemiesAlive(world), livePooledEnemies(world));
  if (clamp.count === 0) return refused(clamp.note ?? "Nothing to spawn.");
  const { x, z } = playerXZ(sim);
  const buffer = createSpawnRequestBuffer();
  const cap = buffer.archetypeIds.length;
  let done = 0;
  // The drain realises at most one buffer's worth per call, so a big request goes in batches.
  while (done < clamp.count) {
    const n = Math.min(cap, clamp.count - done);
    for (let i = 0; i < n; i += 1) {
      const angle = ((done + i) / clamp.count) * 2 * Math.PI;
      buffer.archetypeIds[i] = def.id;
      buffer.xs[i] = x + Math.cos(angle) * distanceM;
      buffer.ys[i] = 0;
      buffer.zs[i] = z + Math.sin(angle) * distanceM;
      buffer.costs[i] = 0;
      buffer.promotions[i] = Promotion.None;
      buffer.usedAnchor[i] = false;
      buffer.ds[i] = difficultyNow(sim);
    }
    buffer.count = n;
    drainSpawnRequests(world, buffer, createSpawnDrainScratch(world));
    done += n;
  }
  return ok(
    `Spawned ${clamp.count} ${def.displayName} at ${distanceM} m.${clamp.note === null ? "" : ` ${clamp.note}`}`,
  );
}

/** The run's difficulty scalar now (`R-11.5`), so a spawned unit scales like a director spawn. */
function difficultyNow(sim: Sim): number {
  return difficulty({
    runTimeS: sim.world.run.runTimeS,
    regionIndex: sim.world.stage.regionIndex,
    playerLevel: sim.world.progression.level,
    setting: sim.world.difficultySetting,
  });
}

function spawnBoss(sim: Sim, bossId: string, distanceM: number): CommandResult {
  const def = BOSS_DEFS.find((d) => d.id === bossId);
  if (def === undefined) return refused(`No boss "${bossId}".`);
  const world = sim.world;
  const playerHandle = playerHandleOf(world);
  const region = requireRegion(world.stage.regionId);
  const bossHandle = world.handles.alloc();
  const encounter = startBossEncounter(
    world,
    def,
    difficultyNow(sim),
    playerHandle ?? (0 as EntityHandle),
    bossHandle,
  );
  const { x, z } = playerXZ(sim);
  materialiseBossEntity(world, bossHandle, def, encounter, region, x, z);
  // Put the boss where it was asked for, in place of the region's anchor fallback.
  const transform = world.stores.byName.get("Transform") as
    { place(slot: number, pos: { x: number; z: number }, rotY: number): void } | undefined;
  transform?.place(bossHandle >>> 0, { x: x + distanceM, z }, 0);
  return ok(`Started ${def.displayName} at ${distanceM} m.`);
}

/** Remove every catalogue enemy (a boss is not one). They drop nothing. */
function killAll(sim: Sim): CommandResult {
  const world = sim.world;
  const enemy = world.stores.byName.get("Enemy") as EnemyStoreView | undefined;
  if (enemy === undefined) return refused("No enemy store.");
  let killed = 0;
  for (const slot of enemy.slots()) {
    const code = enemy.get(slot)?.archetypeId ?? -1;
    if (ENEMY_DEFS[baseArchetypeCode(code)] === undefined) continue;
    world.queues.destroy.destroy(world.handles.handleAt(slot));
    killed += 1;
  }
  return ok(`Removed ${killed} enemies (no drops).`);
}

function grantLevels(sim: Sim, count: number): CommandResult {
  const run = sim.world.progression;
  const clamp = clampLevelGrant(count, run.level);
  if (clamp.count === 0) return refused(clamp.note ?? "Already at the level cap (R-9.6).");
  // The XP that crosses `count` thresholds from the player's current bank.
  let xp = -run.xpTotal;
  for (let i = 0; i < clamp.count; i += 1) xp += xpToNext(run.level + i);
  awardXp(run, Math.max(0, xp), (event) => sim.events.emit(event));
  return ok(
    `Granted ${clamp.count} level${clamp.count === 1 ? "" : "s"}.${clamp.note === null ? "" : ` ${clamp.note}`}`,
  );
}

const GRANT_EFFECT = "grantAbility";
const RAISE_EFFECT = "abilityUpgrade";
const GRANT_PASSIVE_EFFECT = "grantPassive";

/** The upgrade that grants `abilityId`, or the next unapplied one that raises it. */
function upgradeFor(sim: Sim, abilityId: string, mode: "grant" | "raise") {
  const counts = sim.world.progression.appliedCounts;
  const applied = (id: string): number => counts.find((c) => c.id === id)?.count ?? 0;
  const effectKind = mode === "grant" ? GRANT_EFFECT : RAISE_EFFECT;
  for (const def of UPGRADE_DEFS) {
    if (applied(def.id) >= def.maxLevel) continue;
    const hit = def.effects.some(
      (e) => e.kind === effectKind && (e as { abilityId?: string }).abilityId === abilityId,
    );
    if (hit) return def;
  }
  return undefined;
}

function grantSkill(sim: Sim, abilityId: string, mode: "grant" | "raise"): CommandResult {
  const def = upgradeFor(sim, abilityId, mode);
  if (def === undefined) {
    return refused(
      mode === "grant"
        ? `No unapplied upgrade grants "${abilityId}" (R-10.8).`
        : `Nothing left to raise on "${abilityId}" (R-10.8).`,
    );
  }
  const selection = { kind: "apply", upgradeDefId: def.id } as const;
  // R-10.9: with no replace target, the only refusal is a new ability while every slot is full.
  if (!selectionTargetValid(selection, sim.world.slots)) {
    return refused("Slots full: this grant cannot replace a skill (R-10.9).");
  }
  applyLevelUpSelection(sim, sim.world.progression, selection);
  return ok(`Applied ${def.id}.`);
}

interface OwnedInstance {
  readonly defId: string;
  readonly level: number;
}

/** Every ability in a slot (active, passive, ultimate) with its level. */
function ownedInstances(sim: Sim): OwnedInstance[] {
  const slots = sim.world.slots;
  if (slots === null) return [];
  const out: OwnedInstance[] = [];
  for (const i of [...slots.active, ...slots.passive, slots.ultimate]) {
    if (i !== null && i !== undefined) out.push({ defId: i.defId, level: i.level });
  }
  return out;
}

function levelOfOwned(sim: Sim, abilityId: string): number | undefined {
  return ownedInstances(sim).find((i) => i.defId === abilityId)?.level;
}

/** Raise one owned ability to `target` through the real upgrade path; grants it first if absent. */
function setSkillLevel(sim: Sim, abilityId: string, target: number): CommandResult {
  const want = Math.min(ABILITY_LEVEL_MAX, Math.max(1, Math.floor(target)));
  let level: number = levelOfOwned(sim, abilityId) ?? 0;
  if (level === 0) {
    const granted = grantSkill(sim, abilityId, "grant");
    if (!granted.ok) return granted;
    level = levelOfOwned(sim, abilityId) ?? 1;
  }
  if (level > want) return refused(`"${abilityId}" is already level ${level}; levels only go up.`);
  while (level < want) {
    const raised = grantSkill(sim, abilityId, "raise");
    if (!raised.ok) break;
    const next: number = levelOfOwned(sim, abilityId) ?? level;
    if (next <= level) break;
    level = next;
  }
  return ok(
    `${abilityId} is level ${level}${level < want ? ` (no upgrade left past ${level})` : ""}.`,
  );
}

/**
 * Learn an ability directly, ignoring the upgrade list and the slot limit: it goes in the lowest
 * free active slot, or replaces the last active slot when all are full (slot 0 is never touched).
 * A passive goes through its own grant upgrade so its stat effects are recomputed.
 */
function learnSkill(sim: Sim, abilityId: string): CommandResult {
  const def = ABILITY_DEFS.find((d) => d.id === abilityId);
  const slots = sim.world.slots;
  if (def === undefined || slots === null) return refused(`No skill "${abilityId}".`);
  if (levelOfOwned(sim, abilityId) !== undefined) return refused(`${def.name} is already learned.`);
  if (def.isUltimate) return refused("Ultimates belong to the hero and are not learnable.");
  if (upgradeFor(sim, abilityId, "grant") === undefined) {
    const passive = UPGRADE_DEFS.find((u) =>
      u.effects.some(
        (e) =>
          e.kind === GRANT_PASSIVE_EFFECT && (e as { passiveId?: string }).passiveId === abilityId,
      ),
    );
    if (passive !== undefined) {
      applyLevelUpSelection(sim, sim.world.progression, {
        kind: "apply",
        upgradeDefId: passive.id,
      });
      return ok(`Learned ${def.name}.`);
    }
  }
  const free = lowestFreeActiveSlot(slots);
  if (free >= 0) {
    assignActiveSlot(slots, createAbilityInstance(def, free, 1));
    return ok(`Learned ${def.name} in slot ${free + 1}.`);
  }
  const target = SLOTS_ACTIVE_MAX - 1;
  const removed = replaceActiveSlot(slots, target, createAbilityInstance(def, target, 1));
  if (removed === null) return refused("No slot to put it in.");
  return ok(`Learned ${def.name}, replacing ${removed.defId} (slot ${target + 1}).`);
}

function maxAllSkills(sim: Sim): CommandResult {
  const ids = ownedInstances(sim).map((i) => i.defId);
  if (ids.length === 0) return refused("No skills owned yet.");
  for (const id of ids) setSkillLevel(sim, id, ABILITY_LEVEL_MAX);
  return ok(`Maxed ${ids.length} owned skills.`);
}

function setLevel(sim: Sim, target: number): CommandResult {
  const current = sim.world.progression.level;
  const want = Math.min(PLAYER_LEVEL_CAP, Math.max(1, Math.floor(target)));
  if (want === current) return refused(`Already level ${current}.`);
  if (want > current) return grantLevels(sim, want - current);
  // Going down only moves the counter and the XP bar; upgrades already picked stay.
  sim.world.progression.level = want;
  sim.world.progression.xpTotal = 0;
  return ok(`Set level to ${want} (picked upgrades are kept).`);
}

function healFull(sim: Sim): CommandResult {
  const player = playerHandleOf(sim.world);
  const store = sim.world.stores.byName.get("Health") as
    { recordFor(h: number): { health: number; maxHealth: number } } | undefined;
  if (player === undefined || store === undefined) return refused("No player to heal.");
  const record = store.recordFor(player);
  record.health = record.maxHealth;
  return ok("Healed to full.");
}

function nextWave(sim: Sim): CommandResult {
  const world = sim.world;
  if (world.stage.mode !== "classic") return refused("Next wave is Classic only.");
  if (world.stage.waveIndex >= WAVES_PER_WAVE_REGION)
    return refused(`Already on the last wave (${WAVES_PER_WAVE_REGION}).`);
  return jumpToWave(sim, world.stage.waveIndex + 1);
}

function jumpToWave(sim: Sim, wave: number): CommandResult {
  const world = sim.world;
  if (world.stage.mode !== "classic")
    return refused("Jump to wave is Classic only; use Jump to time.");
  const n = Math.min(WAVES_PER_WAVE_REGION, Math.max(1, Math.floor(wave)));
  world.stage.waveIndex = n;
  world.stage.waveElapsedTicks = 0;
  world.stage.interWavePauseTicks = 0;
  world.stage.state = "WAVE_ACTIVE";
  world.budget.waveIndex = n;
  world.budget.waveElapsedS = 0;
  world.budget.interWavePauseS = 0;
  const regionStartS =
    (world.stage.regionIndex - 1) *
    WAVES_PER_WAVE_REGION *
    (LIVE_TUNING.waveDurationS + LIVE_TUNING.interWavePauseS);
  setRunTimeS(
    sim,
    regionStartS + (n - 1) * (LIVE_TUNING.waveDurationS + LIVE_TUNING.interWavePauseS),
  );
  return ok(`Jumped to wave ${n}.`);
}

function jumpToTime(sim: Sim, seconds: number): CommandResult {
  const world = sim.world;
  const s = Math.max(0, seconds);
  setRunTimeS(sim, s);
  if (world.stage.mode === "survival") {
    const period = LIVE_TUNING.survivalBossPeriodS;
    world.budget.nextSurvivalBossAtS = (Math.floor(s / period) + 1) * period;
  }
  return ok(`Jumped to ${s}s.`);
}

type Handlers = {
  readonly [K in DebugCommand["kind"]]: (
    sim: Sim,
    command: Extract<DebugCommand, { readonly kind: K }>,
  ) => CommandResult;
};

/** One handler per command, keyed by the command's own discriminator (no `switch`, `10` §9). */
const HANDLERS: Handlers = {
  spawn: (sim, c) => spawnEnemies(sim, c.archetypeId, c.count, c.distanceM),
  spawnBoss: (sim, c) => spawnBoss(sim, c.bossId, c.distanceM),
  killAll: (sim) => killAll(sim),
  grantXp: (sim, c) => {
    awardXp(sim.world.progression, Math.max(0, c.amount), (event) => sim.events.emit(event));
    return ok(`Granted ${c.amount} XP.`);
  },
  grantLevels: (sim, c) => grantLevels(sim, c.count),
  grantSkill: (sim, c) => grantSkill(sim, c.abilityId, "grant"),
  upgradeSkill: (sim, c) => grantSkill(sim, c.abilityId, "raise"),
  setSkillLevel: (sim, c) => setSkillLevel(sim, c.abilityId, c.level),
  learnSkill: (sim, c) => learnSkill(sim, c.abilityId),
  maxAllSkills: (sim) => maxAllSkills(sim),
  setLevel: (sim, c) => setLevel(sim, c.level),
  healFull: (sim) => healFull(sim),
  nextWave: (sim) => nextWave(sim),
  giveEssence: (sim, c) => {
    const run = sim.world.progression;
    bankEssence(run, "kill", Math.max(0, c.amount), {
      emit: (event) => sim.events.emit(event),
      tick: sim.world.tick,
      x: run.playerX,
      z: run.playerZ,
    });
    return ok(`Banked ${c.amount} essence.`);
  },
  giveLoot: (sim) => {
    const { x, z } = playerXZ(sim);
    dropBossLoot(sim.world, sim.events, false, x, z);
    return ok("Dropped a boss's loot at your feet.");
  },
  giveLodestone: (sim) => {
    const { x, z } = playerXZ(sim);
    dropOneFind(sim.world, sim.events, "lodestone", x, z);
    return ok("Dropped a Lodestone at your feet (R-23.29).");
  },
  giveSigil: (sim) => {
    const { x, z } = playerXZ(sim);
    dropOneFind(sim.world, sim.events, "mending_sigil", x, z);
    return ok("Dropped a Mending Sigil at your feet (R-23.31).");
  },
  jumpToWave: (sim, c) => jumpToWave(sim, c.wave),
  jumpToTime: (sim, c) => jumpToTime(sim, c.seconds),
};

/** Run one command at a tick boundary. */
export function executeCommand(sim: Sim, command: DebugCommand): CommandResult {
  return (HANDLERS[command.kind] as (sim: Sim, command: DebugCommand) => CommandResult)(
    sim,
    command,
  );
}
