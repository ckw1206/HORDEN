/**
 * `sim/systems/defense-system` — the registered `DefenseSystem` (D-682), the round loop of Vigil of
 * Solenne. It runs only in a `defense` run (`sim.defense` is set), at key 1040: after the damage
 * row has applied this tick's hits and before the health row, so a fallen hero is seen the tick it
 * falls, and the goddess's hits and bolts queue for the next damage pass.
 *
 * The state is `sim/defense/state`; the numbers are `content/defense`; the commands are
 * `sim/defense/commands`. This file is the per-tick driver: phase machine, releases, her attacks and
 * the monsters' hits on her, Devotion, and the heroes' falls and paid revives (D-706).
 *
 * Determinism (`AGENTS.md` §4): integer tick arithmetic, the spawn stream for scatter and archetype
 * draws, the event stream for omen and vow draws, ascending-index walks. No clock, no `Math.random`.
 */

import { ENEMY_DEFS, ARCHETYPE_STATS } from "@/content/enemies";
import {
  DEFENSE,
  DEFENSE_ARCHETYPES,
  DEVOTION,
  GODDESS,
  OMENS,
  VOWS,
  defenseBosses,
  roundPlan,
  type RoundPlan,
  FIELD,
} from "@/content/defense";
import { loadRegion } from "@/content/maps";
import { idx } from "@/core/ecs";
import { sinCosOf, type SinCos } from "@/core/math";
import type { EnemyDefId, EntityHandle } from "@/core/ids";
import { TICKS_PER_SECOND } from "@/core/time";
import type { Sim } from "../bootstrap";
import { baseArchetypeCode } from "../combat";
import { setInvulnerable } from "../combat";
import { aiRecordsFor } from "../ai/enemy-ai-registry";
import {
  beginEclipse,
  brazierLit,
  brazierX,
  brazierZ,
  dropOffering,
  eclipseOn,
  endRoundField,
  LANES,
  stepField,
} from "../defense/field";
import { setGoddessPull, setGoddessSkillHit } from "../defense/pull";
import { deriveStats, roundMultipliers } from "../defense/effects";
import { NO_TICK, type DefenseState } from "../defense/state";
import { isPlayerDown, playerHandleOf, healPlayer } from "../player";
import { Promotion } from "../spawn/elite-promotion";
import { SPAWN_MAX_SPAWNS_PER_TICK } from "../spawn/spawn-director";
import { enemiesAlive } from "../spawn/spawn-drain";
import { launchDefenseBoss } from "./boss-start-system";
import { healthStoreFor } from "./health-system";
import { queueStatusDamage } from "./status-effect-system";
import { phaseMask, type SystemDef } from "./system-def";

/** Order key: between `DamageSystem` (1000) and `HealthSystem` (1050). */
export const DEFENSE_SYSTEM_ORDER = 1040;

/** Unit vectors of the four gates, north first, clockwise. */
const GATE_DX = [0, 1, 0, -1] as const;
const GATE_DZ = [1, 0, -1, 0] as const;
/** Ticks between two release batches. */
const RELEASE_EVERY_TICKS = 30;
const RELEASE_BATCHES = Math.round((DEFENSE.spawnWindowS * TICKS_PER_SECOND) / RELEASE_EVERY_TICKS);

/** Closest a monster may stand to her centre, metres. */
const STOP_M = GODDESS.radiusM + GODDESS.standoffM;
const SC: SinCos = { sin: 0, cos: 1 };
const point = { x: 0, z: 0 };

/** The def id and reach of each enemy-store archetype code, computed once. */
const DEF_ID_BY_CODE: readonly string[] = ENEMY_DEFS.map((d) => d.id as string);
const REACH_BY_CODE: readonly number[] = ENEMY_DEFS.map((d) => {
  const range = ARCHETYPE_STATS.get(d.id)?.attackRangeM ?? 1.5;
  return GODDESS.radiusM + (range < 1.6 ? 1.6 : range > 14 ? 14 : range);
});
const BASE_DAMAGE_BY_CODE: readonly number[] = ENEMY_DEFS.map((d) => d.stats.damage);

interface TransformXZ {
  xzOf(index: number, out: { x: number; z: number }): boolean;
  moveTo?(index: number, x: number, z: number): void;
}

/** The goddess's world position, set from the loaded region on the first tick. */
function placeGoddess(sim: Sim, s: DefenseState): void {
  const region = loadRegion(sim.world.stage.regionId as Parameters<typeof loadRegion>[0]);
  const b = region?.bounds ?? { minX: -70, maxX: 70, minZ: -70, maxZ: 70 };
  s.gx = (b.minX + b.maxX) / 2;
  s.gz = (b.minZ + b.maxZ) / 2;
  const half = Math.min(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
  s.gateR = Math.min(DEFENSE.gateMaxM, Math.max(20, half - DEFENSE.gateInsetM));
  s.placed = true;
  setGoddessPull(sim.world, s.gx, s.gz, GODDESS.pullRadiusM);
  // D-686: a boss's or an elite's skill that covers her hurts her, scaled like a monster's hit.
  setGoddessSkillHit(sim.world, GODDESS.radiusM, (amount) =>
    hurtGoddess(
      sim,
      s,
      amount * GODDESS.skillDamageMult * roundMultipliers(s, false).goddessDamage,
    ),
  );
  const d = deriveStats(s);
  s.goddessMaxHp = d.maxHp;
  s.goddessHp = d.maxHp;
  const run = sim.world.progression;
  run.playerX = s.gx;
  run.playerZ = s.gz + 5.5;
}

function totalKills(sim: Sim): number {
  const k = sim.world.progression.killsByTier;
  return (
    k.basic +
    k.fast +
    k.tank +
    k.ranged +
    k.explosive +
    k.elite +
    k.miniboss +
    k.guardian +
    k.finalboss
  );
}

function bigKills(sim: Sim): number {
  const k = sim.world.progression.killsByTier;
  return k.elite + k.miniboss + k.guardian + k.finalboss;
}

/** Devotion from the kills since the last tick. */
function collectKillDevotion(sim: Sim, s: DefenseState, elite: boolean): void {
  const kills = totalKills(sim);
  const delta = kills - s.killsSeen;
  if (delta <= 0) {
    s.killsSeen = kills;
    return;
  }
  s.killsSeen = kills;
  const d = deriveStats(s);
  const m = roundMultipliers(s, elite);
  const mult = d.killDevotionMult * m.devotion;
  let gain = (delta / DEVOTION.perKills) * mult;
  const big = bigKills(sim);
  const prevBig = s.bigKillsSeen;
  if (big > prevBig) {
    gain += (big - prevBig) * DEVOTION.eliteBonus * mult * (d.bossDouble ? 2 : 1);
    s.bigKillsSeen = big;
    const events = sim.world.rng.STREAM_EVENT;
    for (let k = prevBig; k < big; k += 1) dropOffering(s, events.nextFloat(), events.nextFloat());
  }
  s.devotion += gain;
  s.devotionEarned += gain;
}

/** Pick an archetype index by weights from the spawn stream. */
function pickArchetype(plan: RoundPlan, u: number): number {
  let total = 0;
  for (const w of plan.weights) total += w;
  let t = u * total;
  for (let i = 0; i < plan.weights.length; i += 1) {
    t -= plan.weights[i] ?? 0;
    if (t < 0) return i;
  }
  return 0;
}

/** `D` raised so the enemy's health scale carries `hpMult` on top of the plan's. */
function adjustedD(d: number, hpMult: number): number {
  if (hpMult === 1) return d;
  const scale = 1 + 0.6 * (d - 1);
  const out = d + ((hpMult - 1) * scale) / 0.6;
  return out > 6 ? 6 : out;
}

function startAssault(sim: Sim, s: DefenseState): void {
  const plan = roundPlan(s.round, s.players);
  const m = roundMultipliers(s, plan.elite);
  s.phase = "ASSAULT";
  s.phaseTicks = 0;
  s.released = 0;
  s.planned = Math.max(1, Math.round(plan.count * m.count));
  s.releaseTicks = 0;
  s.vowOffer = [];
  beginEclipse(s);
  for (const id of defenseBosses(s.round)) launchDefenseBoss(sim, id, plan.d);
}

/** Write up to one batch of spawn requests at the lane gates. */
function releaseBatch(sim: Sim, s: DefenseState, plan: RoundPlan): void {
  const requests = sim.spawnScratch.requests;
  const m = roundMultipliers(s, plan.elite);
  const alive = enemiesAlive(sim.world) + requests.count;
  const room = DEFENSE.maxAlive - alive;
  if (room <= 0) return;
  const want = Math.ceil(s.planned / RELEASE_BATCHES);
  let n = Math.min(want, s.planned - s.released, SPAWN_MAX_SPAWNS_PER_TICK - requests.count, room);
  const rng = sim.world.rng.STREAM_SIM;
  const d = adjustedD(plan.d, m.hp);
  while (n > 0) {
    const i = requests.count;
    const lane = plan.lanes[s.released % plan.lanes.length] ?? 0;
    const sx = rng.nextFloat() * 2 - 1;
    const sz = rng.nextFloat() * 2 - 1;
    let archetype = DEFENSE_ARCHETYPES[pickArchetype(plan, rng.nextFloat())] as string;
    let promotion: number = Promotion.None;
    // D-685: Breakers and Wisps are variants of the bulwark and the skitter, told apart by the
    // spawn-anchor flag the enemy row carries.
    let variant = false;
    let variantHp = 1;
    let wisp = false;
    if (
      archetype === "tank_bulwark" &&
      s.round >= FIELD.breakerFromRound &&
      rng.nextFloat() < FIELD.breakerChance
    ) {
      variant = true;
      variantHp = FIELD.breakerHpMult;
    } else if (
      archetype === "fast_skitter" &&
      s.round >= FIELD.wispFromRound &&
      rng.nextFloat() < FIELD.wispChance
    ) {
      variant = true;
      variantHp = FIELD.wispHpMult;
      wisp = true;
    }
    if (plan.boss && s.released < 1 + Math.floor(s.round / 10)) {
      archetype = "tank_bulwark";
      promotion = Promotion.Stormshell;
      variant = false;
      variantHp = 1;
      wisp = false;
    } else if (plan.elite && s.released < 3 + Math.floor(s.round / 5)) {
      promotion = Promotion.Alpha;
    }
    requests.archetypeIds[i] = archetype as EnemyDefId;
    if (wisp) {
      // Off the lanes: a Wisp drifts in from any side, 40 m out.
      const sc = sinCosOf((sx + 1) * Math.PI, SC);
      requests.xs[i] = s.gx + sc.cos * FIELD.wispRingM + sz;
      requests.zs[i] = s.gz + sc.sin * FIELD.wispRingM + sx;
    } else {
      requests.xs[i] = s.gx + GATE_DX[lane]! * s.gateR + sx * DEFENSE.gateScatterM;
      requests.zs[i] = s.gz + GATE_DZ[lane]! * s.gateR + sz * DEFENSE.gateScatterM;
    }
    requests.ys[i] = 0;
    requests.costs[i] = 1;
    requests.promotions[i] = promotion;
    requests.usedAnchor[i] = variant;
    requests.ds[i] = variantHp === 1 ? d : adjustedD(plan.d, m.hp * variantHp);
    requests.count = i + 1;
    s.released += 1;
    n -= 1;
  }
}

/** Damage to the goddess: ward first, the dome and Second Dawn guard the rest. */
function hurtGoddess(sim: Sim, s: DefenseState, amount: number): void {
  if (amount <= 0 || s.phase === "OVER") return;
  const tick = sim.world.tick;
  if (tick < s.domeUntil) return;
  const d = deriveStats(s);
  if (eclipseOn(s)) amount *= FIELD.eclipseGoddessDamageMult;
  let rest = amount;
  if (s.ward > 0) {
    const soak = Math.min(s.ward, rest);
    s.ward -= soak;
    rest -= soak;
  }
  s.damageTaken += amount;
  s.hurtSeq += 1;
  s.goddessHp -= rest;
  if (d.hasDome && s.goddessHp > 0 && s.goddessHp / s.goddessMaxHp < 0.25) {
    if (s.round - s.domeRound >= 3 || s.domeRound === 0) {
      s.domeRound = s.round;
      s.domeUntil = tick + 2 * TICKS_PER_SECOND;
    }
  }
  if (s.goddessHp <= 0) {
    if (d.hasSecondDawn && !s.secondDawnUsed) {
      s.secondDawnUsed = true;
      s.goddessHp = s.goddessMaxHp * 0.5;
    } else {
      s.goddessHp = 0;
      s.phase = "OVER";
      s.pendingEnd = "lost";
    }
  }
}

/** The goddess's attacks and the monsters' hits on her, in one ascending walk. */
function fightStep(sim: Sim, s: DefenseState, elite: boolean): void {
  const { world } = sim;
  const tick = world.tick;
  const d = deriveStats(s);
  const m = roundMultipliers(s, elite);
  const transforms = world.stores.byName.get("Transform") as TransformXZ | undefined;
  if (transforms === undefined) return;
  const health = healthStoreFor(world);
  const records = aiRecordsFor(world as Parameters<typeof aiRecordsFor>[0]);
  const enemyStore = world.stores.byName.get("Enemy") as
    { get(index: number): Record<string, number> | undefined } | undefined;

  const boltDue = tick >= s.boltTicks;
  const boltScale = eclipseOn(s) ? FIELD.eclipseBoltScale : 1;
  const pulseDue = tick >= s.pulseTicks;
  const starfallDue = d.hasStarfall && tick >= s.starfallTicks;
  const range2 = d.boltRangeM * d.boltRangeM;
  const pulse2 = GODDESS.pulseRadiusM * GODDESS.pulseRadiusM;
  let nearest = -1;
  let nearestD2 = range2;
  let nearestIdx = -1;
  // Whether her pulse or starfall caught a monster: she only casts (and the effect only shows) then.
  let pulseHit = false;
  let starfallHit = false;
  const r = records;
  for (let i = 0; i < r.length; i += 1) {
    const rec = r[i];
    if (rec === undefined || idx(rec.handle) !== i) continue;
    const hp = health.peek(rec.handle);
    if (hp === undefined || hp.health <= 0 || hp.dyingUntilTick !== NO_TICK) continue;
    if (!transforms.xzOf(i, point)) continue;
    const dx = point.x - s.gx;
    const dz = point.z - s.gz;
    let d2 = dx * dx + dz * dz;
    // Monsters stop at the edge of her body: one pressed inside it is set back onto the ring.
    if (d2 > 1e-6 && d2 < STOP_M * STOP_M && transforms.moveTo !== undefined) {
      const k = STOP_M / Math.sqrt(d2);
      point.x = s.gx + dx * k;
      point.z = s.gz + dz * k;
      transforms.moveTo(i, point.x, point.z);
      d2 = STOP_M * STOP_M;
    }
    const row = enemyStore?.get(i);
    const code = baseArchetypeCode(row?.["archetypeId"] ?? 0);
    const variant = row?.["spawnAnchorIdx"] === 1;
    const wispy = variant && DEF_ID_BY_CODE[code] === "fast_skitter";
    // A Wisp slips her bolt unless it is nearly on her.
    const blind = wispy && d2 > FIELD.wispBoltBlindM * FIELD.wispBoltBlindM;
    if (boltDue && !blind && d2 <= nearestD2) {
      nearestD2 = d2;
      nearest = i;
      nearestIdx = i;
    }
    if (pulseDue && d2 <= pulse2) {
      pulseHit = true;
      queueStatusDamage(world, rec.handle, GODDESS.pulseDamage, "Fire", false);
    }
    if (starfallDue && d2 <= (s.gateR + 12) * (s.gateR + 12)) {
      starfallHit = true;
      queueStatusDamage(world, rec.handle, 120, "Fire", false);
    }
    // A lit brazier burns the monsters that walk past it.
    if (tick % FIELD.brazierBurnEveryTicks === 0) {
      for (let lane = 0; lane < LANES; lane += 1) {
        if (!brazierLit(s, lane, tick)) continue;
        const bx = point.x - brazierX(s, lane);
        const bz = point.z - brazierZ(s, lane);
        if (bx * bx + bz * bz <= FIELD.brazierBurnRadiusM * FIELD.brazierBurnRadiusM) {
          queueStatusDamage(world, rec.handle, FIELD.brazierBurnDamage, "Fire", false);
        }
      }
    }
    // A monster at her side hits her on its own timer.
    const reach = REACH_BY_CODE[code] ?? 3;
    if (d2 <= reach * reach) {
      const next = s.nextHitTick.get(i) ?? 0;
      if (tick >= next) {
        s.nextHitTick.set(i, tick + Math.round(GODDESS.hitIntervalS * TICKS_PER_SECOND) + (i % 7));
        const archetype = DEF_ID_BY_CODE[code] as keyof typeof GODDESS.damageMultByArchetype;
        const base = rec.damage ?? BASE_DAMAGE_BY_CODE[code] ?? 5;
        const hit =
          base *
          GODDESS.hitDamageMult *
          (variant && archetype === "tank_bulwark"
            ? FIELD.breakerGoddessMult
            : (GODDESS.damageMultByArchetype[archetype] ?? 1)) *
          m.goddessDamage;
        hurtGoddess(sim, s, hit);
        if (d.thornsPct > 0)
          queueStatusDamage(world, rec.handle, hit * d.thornsPct, "Physical", false);
        // A detonator spends itself on her.
        if (archetype === "explosive_bloom") {
          queueStatusDamage(world, rec.handle, 1e6, "Physical", true);
        }
      }
    }
  }
  if (boltDue) {
    s.boltTicks = tick + d.boltIntervalTicks;
    if (nearest >= 0) {
      const rec = r[nearestIdx];
      if (rec !== undefined) {
        queueStatusDamage(world, rec.handle, d.boltDamage * boltScale, "Fire", false);
        s.boltSeq += 1;
        if (transforms.xzOf(nearestIdx, point)) {
          s.boltX = point.x;
          s.boltZ = point.z;
        }
        if (d.boltPierce > 0) pierce(sim, nearestIdx, d.boltPierce, d.boltDamage, transforms);
      }
    }
  }
  if (pulseHit) s.pulseSeq += 1;
  if (starfallHit) s.starfallSeq += 1;
  if (pulseDue) s.pulseTicks = tick + Math.round(GODDESS.pulseIntervalS * TICKS_PER_SECOND);
  if (starfallDue) s.starfallTicks = tick + Math.round(60 * TICKS_PER_SECOND);
}

/** Bolt pierce: the next `n` nearest living monsters within 4 m of the first. */
function pierce(sim: Sim, first: number, n: number, damage: number, transforms: TransformXZ): void {
  const { world } = sim;
  const records = aiRecordsFor(world as Parameters<typeof aiRecordsFor>[0]);
  const health = healthStoreFor(world);
  if (!transforms.xzOf(first, point)) return;
  const fx = point.x;
  const fz = point.z;
  let hit = 0;
  for (let i = 0; i < records.length && hit < n; i += 1) {
    const rec = records[i];
    if (rec === undefined || i === first || idx(rec.handle) !== i) continue;
    const hp = health.peek(rec.handle);
    if (hp === undefined || hp.health <= 0 || hp.dyingUntilTick !== NO_TICK) continue;
    if (!transforms.xzOf(i, point)) continue;
    const dx = point.x - fx;
    const dz = point.z - fz;
    if (dx * dx + dz * dz > 16) continue;
    queueStatusDamage(world, rec.handle, damage * 0.7, "Fire", false);
    hit += 1;
  }
}

/** Where a revived hero stands: at the shrine, beside her. */
const SHRINE_DX = 3.5;

/** Raise fallen heroes, lowest index first, for the revives bought at the altar (D-706). */
function raiseFallen(sim: Sim, s: DefenseState): void {
  const { world } = sim;
  const run = world.progression;
  const store = healthStoreFor(world);
  const lead = playerHandleOf(world);
  for (let k = 0; k < run.coDown.length && s.revivePending > 0; k += 1) {
    if (!isPlayerDown(run, k)) continue;
    const body = k === 0 ? run : run.coPlayers[k - 1]!;
    const h = k === 0 ? lead : run.coPlayers[k - 1]!.handle;
    const record = h === undefined ? undefined : store.peek(h as EntityHandle);
    if (record !== undefined) {
      record.health = record.maxHealth;
      setInvulnerable(record, world.tick + TICKS_PER_SECOND * 2);
    }
    run.coDown[k] = -1;
    body.playerX = s.gx + SHRINE_DX;
    body.playerZ = s.gz + SHRINE_DX;
    body.playerVelX = 0;
    body.playerVelZ = 0;
    s.revivePending -= 1;
    s.down -= 1;
  }
  s.revivePending = 0;
}

/**
 * The heroes (D-706): a fallen co-op hero stays down (`sim/systems/coop-down`) until the team buys a
 * revive at the altar; when nobody is left up, the vigil is lost. The lead hero alone reaches health
 * 0 only then: with a teammate up, `downCoopPlayer` holds it at 1 instead. Returns true when the
 * vigil fell this tick.
 */
function heroStep(sim: Sim, s: DefenseState): boolean {
  const { world } = sim;
  const handle = playerHandleOf(world);
  if (handle === undefined) return false;
  const record = healthStoreFor(world).peek(handle);
  if (record === undefined) return false;
  const run = world.progression;
  if (record.health <= 0) {
    s.heroDeaths += 1 + run.coPlayers.length - s.down;
    s.down = 1 + run.coPlayers.length;
    s.phase = "OVER";
    s.pendingEnd = "lost";
    return true;
  }
  let down = 0;
  for (let k = 0; k < run.coDown.length; k += 1) if (isPlayerDown(run, k)) down += 1;
  if (down > s.down) s.heroDeaths += down - s.down;
  s.down = down;
  if (s.revivePending > 0) raiseFallen(sim, s);
  if (isPlayerDown(run, 0)) return false;
  const d = deriveStats(s);
  const dx = run.playerX - s.gx;
  const dz = run.playerZ - s.gz;
  const d2 = dx * dx + dz * dz;
  let regen = 0;
  if (d2 <= GODDESS.sanctuaryRadiusM * GODDESS.sanctuaryRadiusM) regen += d.sanctuaryRegenPerS;
  if (d2 <= 144) regen += d.auraRegenPerS;
  if (regen > 0) healPlayer(world, (record.maxHealth * regen) / TICKS_PER_SECOND, 1);
  return false;
}

/** The Dawn Bonus, round-clear Devotion and interest, then the next phase. */
function clearRound(s: DefenseState, plan: RoundPlan): void {
  const d = deriveStats(s);
  const m = roundMultipliers(s, plan.elite);
  let gain =
    (DEVOTION.roundBase + DEVOTION.roundPerRound * s.round) * d.clearDevotionMult * m.devotion;
  if (plan.boss) {
    gain +=
      (DEVOTION.bossBase + DEVOTION.bossPerTier * Math.floor(s.round / 5)) * (d.bossDouble ? 2 : 1);
  }
  if (s.phaseTicks / TICKS_PER_SECOND <= plan.parS) {
    const bonus = gain * DEFENSE.dawnBonusDevotion;
    s.dawnBonusPaid += bonus;
    gain += bonus;
  }
  if (d.interestPct > 0) gain += Math.min(DEVOTION.eliteBonus + 10, s.devotion * d.interestPct);
  s.devotion += gain;
  s.devotionEarned += gain;
  s.roundsCleared = s.round;
  endRoundField(s);
  if (d.clearHeal > 0) {
    s.goddessHp = Math.min(s.goddessMaxHp, s.goddessHp + s.goddessMaxHp * d.clearHeal);
  }
  s.lastClearHpFraction = s.goddessHp / s.goddessMaxHp;
  if (s.round === DEFENSE.rounds) {
    s.phase = "KINDLE";
    s.phaseTicks = 0;
    return;
  }
  s.round += 1;
  s.phase = "PREP";
  s.phaseTicks = 0;
}

/** The first tick of a prep: heal her, offer a vow, draw an omen. */
function beginPrep(sim: Sim, s: DefenseState): void {
  const vow = s.vowActive >= 0 ? VOWS[s.vowActive] : undefined;
  if (vow?.noPrepHeal !== true) {
    s.goddessHp = Math.min(s.goddessMaxHp, s.goddessHp + s.goddessMaxHp * GODDESS.prepHealFraction);
  }
  s.ward = s.wardMax;
  const events = sim.world.rng.STREAM_EVENT;
  const after = s.round - 1;
  if (DEFENSE.vowRounds.includes(after)) {
    s.vowActive = -1;
    const pool = VOWS.map((_, i) => i);
    const offer: number[] = [];
    for (let k = 0; k < 3; k += 1) {
      const at = Math.min(pool.length - 1, Math.floor(events.nextFloat() * pool.length));
      offer.push(pool.splice(at, 1)[0]!);
    }
    s.vowOffer = offer;
    const d = deriveStats(s);
    s.goddessMaxHp = d.maxHp;
    s.goddessHp = Math.min(s.goddessHp, s.goddessMaxHp);
  }
  const plan = roundPlan(s.round, s.players);
  s.omen = plan.elite
    ? Math.min(OMENS.length - 1, Math.floor(events.nextFloat() * OMENS.length))
    : -1;
}

export function stepDefense(sim: Sim, s: DefenseState): void {
  if (!s.placed) placeGoddess(sim, s);
  if (s.phase === "OVER") return;
  const plan = roundPlan(s.round, s.players);
  const tick = sim.world.tick;
  if (heroStep(sim, s)) return;
  stepField(
    s,
    tick,
    sim.world.progression.playerX,
    sim.world.progression.playerZ,
    !isPlayerDown(sim.world.progression, 0),
  );
  collectKillDevotion(sim, s, plan.elite);
  if (s.phase === "PREP") {
    if (s.phaseTicks === 0) beginPrep(sim, s);
    s.phaseTicks += 1;
    fightStep(sim, s, plan.elite);
    if (s.phaseTicks >= DEFENSE.prepS * TICKS_PER_SECOND) startAssault(sim, s);
  } else if (s.phase === "ASSAULT") {
    s.phaseTicks += 1;
    if (s.released < s.planned && tick >= s.releaseTicks) {
      s.releaseTicks = tick + RELEASE_EVERY_TICKS;
      releaseBatch(sim, s, plan);
    }
    if (deriveStats(s).selfRegenPerS > 0 && s.goddessHp < s.goddessMaxHp) {
      s.goddessHp = Math.min(
        s.goddessMaxHp,
        s.goddessHp + (s.goddessMaxHp * deriveStats(s).selfRegenPerS) / TICKS_PER_SECOND,
      );
    }
    fightStep(sim, s, plan.elite);
    const done = s.released >= s.planned && enemiesAlive(sim.world) === 0;
    const late = s.phaseTicks >= DEFENSE.assaultCapS * TICKS_PER_SECOND;
    if (s.phase === "ASSAULT" && (done || late)) clearRound(s, plan);
  } else if (s.phase === "KINDLE") {
    s.phaseTicks += 1;
  }
}

export const DefenseSystem: SystemDef = {
  id: "DefenseSystem",
  order: DEFENSE_SYSTEM_ORDER,
  phaseMask: phaseMask("RUN_ACTIVE"),
  needsRender: false,
  run(sim: Sim): void {
    if (sim.defense !== undefined) stepDefense(sim, sim.defense);
  },
};
