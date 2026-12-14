/**
 * `content/enemies/elites/skills` — the skills an elite fights with besides its melee hit
 * (D-685). An elite is more than a bigger enemy: each one has a move the player has to read and
 * answer, and the move depends on what the elite was promoted from.
 *
 * A skill is **data**: a kind (`dash`, `leap`, `hop`), the band of distances to the player in which
 * it is used, its wind-up / active / recovery windows in seconds, its cooldown, how far it travels
 * and what it hits. `sim/ai/elite-skills` runs it through a `kind`-keyed table, so nothing there
 * compares a skill or an elite id, and a new skill is a row here plus an assignment.
 *
 * Every skill that can hurt telegraphs for its whole wind-up (`06` §5.2, `R-12.6` in spirit): the
 * `telegraphKey` is a `render/world/telegraph-registry` entry, drawn as a line (dash), a circle at
 * the landing (leap) or a thin line behind the elite (hop). The windows are the player's chance to
 * step aside, so none is shorter than {@link ELITE_SKILL_MIN_WINDUP_S}.
 *
 * Damage is `damageMult` of the elite's own per-hit damage (`R-11.18`, `R-11.6`), so the skill
 * scales with `D` and the promotion multiplier like everything else the elite does; a skill that
 * only repositions has `damageMult: 0`.
 *
 * The cooldown and the opening delay keep a skill from being the only thing an elite ever does:
 * between skills it fights as its base archetype does.
 */

import type { EnemyDefId } from "@/core/ids";

/** The shapes an elite skill moves in; dispatched through a table in `sim/ai/elite-skills`. */
export type EliteSkillKind = "dash" | "leap" | "hop";

/** The least wind-up a damaging skill may author, seconds: the player's reaction window. */
export const ELITE_SKILL_MIN_WINDUP_S = 0.4;

/** One elite skill. */
export interface EliteSkillDef {
  /** Stable id, e.g. `"lunge"`. */
  readonly id: string;
  readonly nameEn: string;
  readonly nameZhHant: string;
  readonly kind: EliteSkillKind;
  /** The `telegraph-registry` key drawn through the wind-up. */
  readonly telegraphKey: string;
  /** The skill starts only when the player is at least this far, metres. */
  readonly minRangeM: number;
  /** ... and at most this far, metres. */
  readonly maxRangeM: number;
  readonly windupS: number;
  readonly activeS: number;
  readonly recoveryS: number;
  readonly cooldownS: number;
  /** The wait before the first use after the elite is first seen, seconds. */
  readonly initialDelayS: number;
  /** A dash's length, a leap's fixed jump, a hop's retreat; metres. */
  readonly travelM: number;
  /** A dash's hit width, metres; `0` for the others. */
  readonly widthM: number;
  /** A leap's slam radius, metres; `0` for the others. */
  readonly radiusM: number;
  /** The skill's hit as a multiple of the elite's per-hit damage; `0` for a reposition. */
  readonly damageMult: number;
}

export const ELITE_SKILLS: readonly EliteSkillDef[] = [
  {
    // Gloomlord on a Gloomimp: stops, crouches, springs along a line.
    id: "lunge",
    nameEn: "Lunge",
    nameZhHant: "猛咬突襲",
    kind: "dash",
    telegraphKey: "elk_lunge",
    minRangeM: 3.5,
    maxRangeM: 9,
    windupS: 0.8,
    activeS: 0.22,
    recoveryS: 0.5,
    cooldownS: 9,
    initialDelayS: 2.5,
    travelM: 6.5,
    widthM: 1.6,
    radiusM: 0,
    damageMult: 0.5,
  },
  {
    // Gloomlord on a Flitfiend: a short bound onto where the player stood.
    id: "pounce",
    nameEn: "Pounce",
    nameZhHant: "飛躍猛擊",
    kind: "leap",
    telegraphKey: "elk_pounce",
    minRangeM: 3.5,
    maxRangeM: 8,
    windupS: 0.7,
    activeS: 0.3,
    recoveryS: 0.4,
    cooldownS: 7.5,
    initialDelayS: 2,
    travelM: 5.5,
    widthM: 0,
    radiusM: 2.2,
    damageMult: 0.45,
  },
  {
    // Gloomlord on an Obsidian Brute: lowers its shoulder and runs the line through.
    id: "shoulder_charge",
    nameEn: "Shoulder Charge",
    nameZhHant: "肩鋒猛衝",
    kind: "dash",
    telegraphKey: "elk_charge",
    minRangeM: 5,
    maxRangeM: 12,
    windupS: 0.9,
    activeS: 0.5,
    recoveryS: 0.8,
    cooldownS: 12,
    initialDelayS: 3.5,
    travelM: 9,
    widthM: 2.4,
    radiusM: 0,
    damageMult: 0.65,
  },
  {
    // Gloomlord on a Bogcaster: when pressed, hops clear to get its range back.
    id: "backstep",
    nameEn: "Backstep",
    nameZhHant: "後躍拉開",
    kind: "hop",
    telegraphKey: "elk_backstep",
    minRangeM: 0,
    maxRangeM: 5,
    windupS: 0.3,
    activeS: 0.25,
    recoveryS: 0.2,
    cooldownS: 6.75,
    initialDelayS: 1.5,
    travelM: 6.5,
    widthM: 0,
    radiusM: 0,
    damageMult: 0,
  },
  {
    // Thunderhorn: rears up, vaults onto the player and the ground bursts.
    id: "thunder_stomp",
    nameEn: "Thunder Stomp",
    nameZhHant: "雷霆踏擊",
    kind: "leap",
    telegraphKey: "elk_stomp",
    minRangeM: 4,
    maxRangeM: 10,
    windupS: 0.6,
    activeS: 0.45,
    recoveryS: 0.4,
    cooldownS: 13.5,
    initialDelayS: 3,
    travelM: 7,
    widthM: 0,
    radiusM: 4,
    damageMult: 0.6,
  },
  {
    // D-686: a Breaker (the siege bulwark of a goddess defense run) runs the line at her.
    id: "breaker_charge",
    nameEn: "Siege Charge",
    nameZhHant: "攻勢猛衝",
    kind: "dash",
    telegraphKey: "elk_breaker",
    minRangeM: 6,
    maxRangeM: 15,
    windupS: 1.0,
    activeS: 0.5,
    recoveryS: 1.0,
    cooldownS: 14,
    initialDelayS: 4,
    travelM: 10,
    widthM: 2.6,
    radiusM: 0,
    damageMult: 0.8,
  },
  {
    // D-686: a Wisp (the skitter that drifts in off the lanes) darts onto the spot it marks.
    id: "wisp_dart",
    nameEn: "Wisp Dart",
    nameZhHant: "幽光飛擊",
    kind: "leap",
    telegraphKey: "elk_wisp",
    minRangeM: 6,
    maxRangeM: 14,
    windupS: 0.7,
    activeS: 0.3,
    recoveryS: 0.6,
    cooldownS: 10,
    initialDelayS: 2.5,
    travelM: 9,
    widthM: 0,
    radiusM: 2,
    damageMult: 0.5,
  },
];

/**
 * D-686: the skill a plain enemy of a base archetype uses in a goddess defense run when it is a
 * variant (the Breaker on the bulwark, the Wisp on the skitter). Outside a defense run it has none.
 */
export const VARIANT_SKILL_ASSIGNMENTS: readonly {
  baseArchetypeId: EnemyDefId;
  skillId: string;
}[] = [
  { baseArchetypeId: "tank_bulwark" as EnemyDefId, skillId: "breaker_charge" },
  { baseArchetypeId: "fast_skitter" as EnemyDefId, skillId: "wisp_dart" },
];

/** The skill a variant of a base archetype uses, or `undefined`. */
export function variantSkillFor(baseArchetypeId: string): EliteSkillDef | undefined {
  for (let i = 0; i < VARIANT_SKILL_ASSIGNMENTS.length; i += 1) {
    const row = VARIANT_SKILL_ASSIGNMENTS[i]!;
    if (row.baseArchetypeId === baseArchetypeId) return eliteSkillById(row.skillId);
  }
  return undefined;
}

/** Which skill an elite uses when it stands on a base archetype. */
export interface EliteSkillAssignment {
  readonly eliteId: EnemyDefId;
  readonly baseArchetypeId: EnemyDefId;
  readonly skillId: string;
}

const id = (value: string): EnemyDefId => value as EnemyDefId;

/**
 * The assignments. An elite on a base with no row here (the Blastling, which already rushes and
 * bursts) has no skill.
 */
export const ELITE_SKILL_ASSIGNMENTS: readonly EliteSkillAssignment[] = [
  { eliteId: id("elite_alpha"), baseArchetypeId: id("basic_crawler"), skillId: "lunge" },
  { eliteId: id("elite_alpha"), baseArchetypeId: id("fast_skitter"), skillId: "pounce" },
  { eliteId: id("elite_alpha"), baseArchetypeId: id("tank_bulwark"), skillId: "shoulder_charge" },
  { eliteId: id("elite_alpha"), baseArchetypeId: id("ranged_spitter"), skillId: "backstep" },
  {
    eliteId: id("elite_stormshell"),
    baseArchetypeId: id("tank_bulwark"),
    skillId: "thunder_stomp",
  },
];

/** The skill with `skillId`, or `undefined`. */
export function eliteSkillById(skillId: string): EliteSkillDef | undefined {
  for (let i = 0; i < ELITE_SKILLS.length; i += 1) {
    if (ELITE_SKILLS[i]!.id === skillId) return ELITE_SKILLS[i];
  }
  return undefined;
}

/** The skill an elite on a base archetype uses, or `undefined`. */
export function eliteSkillFor(eliteId: string, baseArchetypeId: string): EliteSkillDef | undefined {
  for (let i = 0; i < ELITE_SKILL_ASSIGNMENTS.length; i += 1) {
    const row = ELITE_SKILL_ASSIGNMENTS[i]!;
    if (row.eliteId === eliteId && row.baseArchetypeId === baseArchetypeId) {
      return eliteSkillById(row.skillId);
    }
  }
  return undefined;
}

/** Throws when a skill or an assignment breaks the rules above. Run at load. */
export function validateEliteSkills(): void {
  const seen = new Set<string>();
  for (const skill of ELITE_SKILLS) {
    const at = `content/enemies/elites/skills: ${skill.id}`;
    if (seen.has(skill.id)) throw new Error(`${at} is declared twice`);
    seen.add(skill.id);
    if (!(skill.maxRangeM > skill.minRangeM)) throw new Error(`${at} has an empty range band`);
    if (!(skill.travelM > 0)) throw new Error(`${at} travels nowhere`);
    if (!(skill.activeS > 0 && skill.recoveryS >= 0 && skill.cooldownS > 0)) {
      throw new Error(`${at} has a non-positive window`);
    }
    if (skill.damageMult > 0 && skill.windupS < ELITE_SKILL_MIN_WINDUP_S) {
      throw new Error(`${at} hurts with less than ${ELITE_SKILL_MIN_WINDUP_S}s of telegraph`);
    }
    if (skill.nameEn === "" || skill.nameZhHant === "") {
      throw new Error(`${at} lacks an English or a zh-Hant name`);
    }
  }
  for (const row of ELITE_SKILL_ASSIGNMENTS) {
    if (eliteSkillById(row.skillId) === undefined) {
      throw new Error(
        `content/enemies/elites/skills: assignment names unknown skill ${row.skillId}`,
      );
    }
  }
}
validateEliteSkills();
