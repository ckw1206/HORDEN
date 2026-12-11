/**
 * `content/classes/area-benchmark` — the load-time checks on the class kits: each class's
 * pool is large enough (`R-21.1`) and the AoE ordering of `R-20.5` holds on real area damage
 * (`R-20.9`). Pure: records in, issues out.
 *
 * **Crowd DPS** of one *area tool* is `D × m × E / P` (`R-20.9`). The tools of a class are the
 * basic attack when it is a `melee_arc`, the leap's landing strike (`R-21.4`), and every
 * class-pool ability whose delivery is area-flagged (`R-20.4`), a `melee_arc` or a `chain`, at
 * level 1. The ultimate, evolutions, statuses, crits and knockback are left out. A class's
 * *peak* is its largest crowd DPS and its *kit* score the sum; both must order Mage > Warrior
 * > Archer with a margin of `AOE_BENCH_MARGIN`. The Warrior is scored once per weapon type.
 */

import type { AbilityDef } from "@/content/abilities";
import { DELIVERY_IS_AREA, type ClassId, type DeliveryKind } from "@/content/keys";
import type { UpgradeDef } from "@/content/upgrades";
import { reachIssues } from "./reach";
import {
  AOE_BENCH_DENSITY,
  AOE_BENCH_MARGIN,
  BASIC_ATTACK_INTERVAL_FLOOR_S,
  CLASS_POOL_MIN_ABILITIES,
  LEAP_LANDING_DAMAGE,
  LEAP_LANDING_RADIUS_M,
  SKILL_CDR_CAP,
  SKILL_CDR_FLOOR,
} from "./constants";
import type { ClassDef, WeaponType } from "./types";
import { WEAPON_TYPE_ARC_ADD_DEG } from "./weapon-types";
import { classStat, dashPeriodS, type ClassIssue } from "./validate";

/** One area tool's crowd DPS, named for a failure message. */
export interface AreaTool {
  readonly id: string;
  readonly crowdDps: number;
}

/** A class's two scores (`R-20.9`). */
export interface AreaScores {
  readonly tools: readonly AreaTool[];
  readonly peak: number;
  readonly kit: number;
}

/** The class pools: the abilities each `NewAbility` upgrade grants to a class (`R-21.1`). */
export function classPools(
  upgrades: readonly UpgradeDef[],
  abilityById: ReadonlyMap<string, AbilityDef>,
): ReadonlyMap<ClassId, readonly AbilityDef[]> {
  const pools = new Map<ClassId, AbilityDef[]>();
  for (const upgrade of upgrades) {
    if (upgrade.category !== "NewAbility" || upgrade.classIds === undefined) continue;
    for (const effect of upgrade.effects) {
      // A `NewAbility` record's one effect names the ability it grants (`11` §5.4).
      if (!("abilityId" in effect)) continue;
      const ability = abilityById.get(effect.abilityId);
      if (ability === undefined) continue;
      for (const classId of upgrade.classIds) {
        const pool = pools.get(classId) ?? [];
        pool.push(ability);
        pools.set(classId, pool);
      }
    }
  }
  return pools;
}

/** Enemies reached by `def`'s footprint in a crowd, and the instances one enemy takes. */
interface Footprint {
  readonly enemies: number;
  readonly instances: number;
}

const circle = (r: number): number => Math.PI * r * r * AOE_BENCH_DENSITY;
const sector = (r: number, angleDeg: number): number => (circle(r) * angleDeg) / 360;

/**
 * Each delivery's footprint, or `null` when the delivery is not an area tool. A keyed table,
 * total over `DeliveryKind` (`AGENTS.md` §3: no `switch` on a content kind).
 */
const FOOTPRINT: Readonly<Record<DeliveryKind, ((def: AbilityDef) => Footprint) | null>> = {
  projectile: null,
  summon: null,
  self_buff: null,
  melee_arc: (def) => ({
    enemies: sector(def.range, def.angleDeg),
    instances: def.multiHitTicks > 1 ? def.multiHitTicks : 1,
  }),
  aoe_burst: (def) => ({
    enemies: def.shape === "cone" ? sector(def.radiusM, def.angleDeg) : circle(def.radiusM),
    instances: def.multiHitTicks > 1 ? def.multiHitTicks : 1,
  }),
  aura: (def) => ({
    enemies: circle(def.radiusM),
    instances: Math.floor(def.areaDurationS / def.areaTickIntervalS),
  }),
  ground_zone: (def) => ({
    enemies: circle(def.radiusM),
    instances: Math.floor(def.areaDurationS / def.areaTickIntervalS),
  }),
  // A line counts each circle separately in `E`.
  ground_line: (def) => ({ enemies: (def.lineCount ?? 0) * circle(def.radiusM), instances: 1 }),
  // Each strike is its own circle, hitting once.
  sky_strike: (def) => ({ enemies: def.projectileCount * circle(def.radiusM), instances: 1 }),
  chain: (def) => ({ enemies: def.chainCount + 1, instances: 1 }),
};

/** `R-20.4` — a cooldown, shortened or lengthened by the class's `skillCooldownPct`, clamped. */
function cooldownPeriodS(def: ClassDef, seconds: number): number {
  const sum = classStat(def, "skillCooldownPct");
  const clamped =
    sum < -SKILL_CDR_FLOOR ? -SKILL_CDR_FLOOR : sum > SKILL_CDR_CAP ? SKILL_CDR_CAP : sum;
  return seconds * (1 - clamped);
}

/** `R-20.4` — the basic attack's interval at the class's speed, floored. */
function basicPeriodS(def: ClassDef, interval: number, weapon: WeaponType): number {
  const period = interval / (1 + classStat(def, "basicAttackSpeedPct", weapon));
  return period < BASIC_ATTACK_INTERVAL_FLOOR_S ? BASIC_ATTACK_INTERVAL_FLOOR_S : period;
}

/** The area tools of `cls` holding `weapon`, with their crowd DPS (`R-20.9`). */
export function areaScores(
  cls: ClassDef,
  weapon: WeaponType,
  basic: AbilityDef,
  pool: readonly AbilityDef[],
): AreaScores {
  const tools: AreaTool[] = [];
  const areaMult = 1 + classStat(cls, "areaDamagePct");
  const add = (id: string, d: number, m: number, e: number, period: number): void => {
    tools.push({ id, crowdDps: (d * m * e) / period });
  };
  const basicFoot = basic.deliveryKind === "melee_arc" ? FOOTPRINT.melee_arc : null;
  if (basicFoot !== null) {
    // `R-23.3`: a greatsword widens the basic attack's arc.
    const foot = basicFoot({
      ...basic,
      angleDeg: basic.angleDeg + WEAPON_TYPE_ARC_ADD_DEG[weapon],
    });
    add(
      basic.id,
      basic.baseDamage * foot.instances,
      1 + classStat(cls, "basicAttackDamagePct", weapon),
      foot.enemies,
      basicPeriodS(cls, basic.attackIntervalS ?? NaN, weapon),
    );
  }
  if (cls.dashStyle === "leap") {
    add(
      "landing_strike",
      LEAP_LANDING_DAMAGE,
      areaMult,
      circle(LEAP_LANDING_RADIUS_M),
      dashPeriodS(classStat(cls, "dashRechargePct")),
    );
  }
  for (const def of pool) {
    const footprint = FOOTPRINT[def.deliveryKind];
    if (footprint === null) continue;
    const foot = footprint(def);
    const period =
      def.trigger === "interval"
        ? (def.attackIntervalS ?? NaN)
        : cooldownPeriodS(cls, def.cooldownS ?? NaN);
    add(
      def.id,
      def.baseDamage * foot.instances,
      DELIVERY_IS_AREA[def.deliveryKind] ? areaMult : 1,
      foot.enemies,
      period,
    );
  }
  let peak = 0;
  let kit = 0;
  for (const tool of tools) {
    if (tool.crowdDps > peak) peak = tool.crowdDps;
    kit += tool.crowdDps;
  }
  return { tools, peak, kit };
}

/** `R-20.9`'s ordering, strongest first. */
const AREA_ORDER: readonly ClassId[] = ["mage", "warrior", "archer"];

/**
 * Validate the class pools (`R-21.1`), the kits' reach (`R-20.13`) and the area benchmark (`R-20.9`). `pools` is
 * {@link classPools}'s result; `attributeCounts` is each class's number of arrow attribute
 * records (`R-21.1` amendment, `R-21.14`). Every weapon type of a class is scored and compared
 * against every weapon type of the next class.
 */
export function validateKits(
  classes: readonly ClassDef[],
  abilityById: ReadonlyMap<string, AbilityDef>,
  pools: ReadonlyMap<ClassId, readonly AbilityDef[]>,
  attributeCounts: ReadonlyMap<ClassId, number>,
): readonly ClassIssue[] {
  const issues: ClassIssue[] = [];
  const byId = new Map<ClassId, ClassDef>();
  for (const cls of classes) byId.set(cls.id, cls);
  for (const cls of classes) {
    issues.push(...reachIssues(cls, abilityById, pools.get(cls.id) ?? []));
    // R-21.1 amendment: the pool counts the class's skill records plus its attribute records.
    const size = (pools.get(cls.id)?.length ?? 0) + (attributeCounts.get(cls.id) ?? 0);
    if (size < CLASS_POOL_MIN_ABILITIES) {
      issues.push({
        file: `content/classes/${cls.id}.ts`,
        field: `${cls.id}.pool`,
        ruleId: "R-21.1",
        message: `the class pool holds ${size} skills and attributes, below CLASS_POOL_MIN_ABILITIES`,
      });
    }
  }
  for (let i = 0; i + 1 < AREA_ORDER.length; i += 1) {
    const higher = byId.get(AREA_ORDER[i]!);
    const lower = byId.get(AREA_ORDER[i + 1]!);
    if (higher === undefined || lower === undefined) continue;
    const higherBasic = abilityById.get(higher.basicAttackId);
    const lowerBasic = abilityById.get(lower.basicAttackId);
    if (higherBasic === undefined || lowerBasic === undefined) continue;
    for (const hw of higher.weaponTypes) {
      const hs = areaScores(higher, hw, higherBasic, pools.get(higher.id) ?? []);
      for (const lw of lower.weaponTypes) {
        const ls = areaScores(lower, lw, lowerBasic, pools.get(lower.id) ?? []);
        for (const score of ["peak", "kit"] as const) {
          if (hs[score] >= AOE_BENCH_MARGIN * ls[score]) continue;
          issues.push({
            file: `content/classes/${lower.id}.ts`,
            field: `${lower.id}.areaScore.${score}`,
            ruleId: "R-20.9",
            message: `${score} area score: ${higher.id} (${hw}) ${hs[score]} must be at least ${AOE_BENCH_MARGIN} × ${lower.id} (${lw}) ${ls[score]}`,
          });
        }
      }
    }
  }
  return issues;
}
