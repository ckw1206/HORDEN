/**
 * `content/events/validate` — the load-time round-event validator (`11` §5.21,
 * `AGENTS.md` §4: data is validated at load, then trusted). L1.
 *
 * Every failure names the content file, the field and the rule ID it violates, and
 * all of a load's failures are returned together. The checks are the "must fail"
 * list of `11` §5.21: missing field, `weight`, `minRound`, `modes`, `durationS`, a
 * value that disagrees with the R-19.7 row for its id, an unregistered effect key,
 * effect params that fail that effect's schema, a duplicate id, and a registry with
 * no event eligible at round 1 in a mode (R-19.5).
 *
 * Pure functions of the records: callable from a test with no world.
 */

import { WAVE_DURATION_S } from "@/content/balance";
import {
  ROUND_EVENT_EFFECT_KEYS,
  ROUND_EVENT_IDS,
  type RoundEventDef,
  type RoundEventEffectKey,
  type RoundEventMode,
} from "@/content/keys";
import {
  BLESSING_DAMAGE_PCT,
  BLESSING_REGEN_PER_S,
  EVENT_BLESSING_DURATION_S,
  EVENT_BLESSING_MIN_ROUND,
  EVENT_BLESSING_WEIGHT,
  EVENT_STAR_DURATION_S,
  EVENT_STAR_MIN_ROUND,
  EVENT_STAR_WEIGHT,
  EVENT_SURGE_DURATION_S,
  EVENT_SURGE_MIN_ROUND,
  EVENT_SURGE_WEIGHT,
  EVENT_TREASURE_DURATION_S,
  EVENT_TREASURE_MIN_ROUND,
  EVENT_TREASURE_WEIGHT,
  STAR_FALL_INTERVAL_S,
  STAR_FALL_RADIUS_M,
  STAR_HEAL_GLOBE_CHANCE,
  STAR_IMPACT_DAMAGE,
  STAR_IMPACT_RADIUS_M,
  STAR_SHARD_ORB_COUNT,
  STAR_TELEGRAPH_S,
  SURGE_SPAWN_MULT,
  SURGE_XP_MULT,
  TREASURE_IMP_ESSENCE,
} from "./constants";

/** One content-validation failure: file, field, rule ID and a message. */
export interface RoundEventContentIssue {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

/** An authored record paired with the file it came from, for diagnostics. */
export interface RoundEventSource {
  readonly file: string;
  readonly def: RoundEventDef;
}

const MODES: readonly RoundEventMode[] = ["classic", "survival"];

/** Each effect's parameter names (`11` §5.21's per-effect schema). */
const EFFECT_PARAM_KEYS: Readonly<Record<RoundEventEffectKey, readonly string[]>> = {
  player_buff: ["damagePct", "regenPerS"],
  spawn_fleeing_enemy: ["enemyDefId", "essence"],
  director_modifier: ["spawnMult", "xpMult"],
  hazard_rain: [
    "intervalS",
    "placeRadiusM",
    "telegraphS",
    "impactRadiusM",
    "impactDamage",
    "shardOrbCount",
    "healGlobeChance",
  ],
};

/** Parameter names whose value is a string rather than a number. */
const STRING_PARAMS: readonly string[] = ["enemyDefId"];

interface Row {
  readonly weight: number;
  readonly minRound: number;
  readonly durationS: number;
  readonly params: Readonly<Record<string, number | string>>;
}

/** R-19.7's table, keyed by event id. */
const R197_ROWS: Readonly<Record<string, Row>> = {
  blessing_aura: {
    weight: EVENT_BLESSING_WEIGHT,
    minRound: EVENT_BLESSING_MIN_ROUND,
    durationS: EVENT_BLESSING_DURATION_S,
    params: { damagePct: BLESSING_DAMAGE_PCT, regenPerS: BLESSING_REGEN_PER_S },
  },
  treasure_imp: {
    weight: EVENT_TREASURE_WEIGHT,
    minRound: EVENT_TREASURE_MIN_ROUND,
    durationS: EVENT_TREASURE_DURATION_S,
    params: { enemyDefId: "treasure_imp", essence: TREASURE_IMP_ESSENCE },
  },
  demon_surge: {
    weight: EVENT_SURGE_WEIGHT,
    minRound: EVENT_SURGE_MIN_ROUND,
    durationS: EVENT_SURGE_DURATION_S,
    params: { spawnMult: SURGE_SPAWN_MULT, xpMult: SURGE_XP_MULT },
  },
  star_fall: {
    weight: EVENT_STAR_WEIGHT,
    minRound: EVENT_STAR_MIN_ROUND,
    durationS: EVENT_STAR_DURATION_S,
    params: {
      intervalS: STAR_FALL_INTERVAL_S,
      placeRadiusM: STAR_FALL_RADIUS_M,
      telegraphS: STAR_TELEGRAPH_S,
      impactRadiusM: STAR_IMPACT_RADIUS_M,
      impactDamage: STAR_IMPACT_DAMAGE,
      shardOrbCount: STAR_SHARD_ORB_COUNT,
      healGlobeChance: STAR_HEAL_GLOBE_CHANCE,
    },
  },
};

function issue(
  out: RoundEventContentIssue[],
  file: string,
  field: string,
  ruleId: string,
  message: string,
): void {
  out.push({ file, field, ruleId, message });
}

/** Validate one record. Returns every issue found. */
export function validateRoundEvent(source: RoundEventSource): RoundEventContentIssue[] {
  const { file, def } = source;
  const out: RoundEventContentIssue[] = [];
  const raw = def as unknown as Record<string, unknown>;

  for (const field of [
    "id",
    "displayName",
    "description",
    "weight",
    "minRound",
    "modes",
    "durationS",
    "effect",
    "presentation",
  ]) {
    if (raw[field] === undefined) {
      issue(out, file, field, "R-19.7", `missing required field "${field}"`);
    }
  }
  if (out.length > 0) return out;

  if (!(def.weight > 0)) {
    issue(out, file, "weight", "R-19.5", `weight ${def.weight} must be greater than 0`);
  }
  if (!(def.minRound >= 1)) {
    issue(out, file, "minRound", "R-19.5", `minRound ${def.minRound} must be at least 1`);
  }
  if (def.modes.length === 0) {
    issue(out, file, "modes", "R-19.5", "modes must be non-empty");
  }
  for (let i = 0; i < def.modes.length; i += 1) {
    if (!MODES.includes(def.modes[i] as RoundEventMode)) {
      issue(out, file, `modes[${i}]`, "R-19.5", `unknown mode "${def.modes[i]}"`);
    }
  }
  if (!(def.durationS > 0) || def.durationS > WAVE_DURATION_S) {
    issue(
      out,
      file,
      "durationS",
      "R-19.6",
      `durationS ${def.durationS} must be in (0, WAVE_DURATION_S = ${WAVE_DURATION_S}]`,
    );
  }

  const keyKnown = ROUND_EVENT_EFFECT_KEYS.includes(def.effect.key);
  if (!keyKnown) {
    issue(out, file, "effect.key", "R-19.8", `"${def.effect.key}" is not a registered effect key`);
  } else {
    const expected = EFFECT_PARAM_KEYS[def.effect.key];
    for (let i = 0; i < expected.length; i += 1) {
      const name = expected[i] as string;
      const value = def.effect.params[name];
      const wantString = STRING_PARAMS.includes(name);
      if (typeof value !== (wantString ? "string" : "number")) {
        issue(
          out,
          file,
          `effect.params.${name}`,
          "R-19.8",
          `effect "${def.effect.key}" requires a ${wantString ? "string" : "number"} param "${name}"`,
        );
      }
    }
    const names = Object.keys(def.effect.params);
    for (let i = 0; i < names.length; i += 1) {
      if (!expected.includes(names[i] as string)) {
        issue(
          out,
          file,
          `effect.params.${names[i]}`,
          "R-19.8",
          `effect "${def.effect.key}" has no param "${names[i]}"`,
        );
      }
    }
  }

  const row = R197_ROWS[def.id];
  if (row === undefined) {
    issue(out, file, "id", "R-19.7", `"${def.id}" is not an R-19.7 event id`);
  } else {
    if (def.weight !== row.weight) {
      issue(
        out,
        file,
        "weight",
        "R-19.7",
        `weight ${def.weight} disagrees with the row (${row.weight})`,
      );
    }
    if (def.minRound !== row.minRound) {
      issue(
        out,
        file,
        "minRound",
        "R-19.7",
        `minRound ${def.minRound} disagrees with the row (${row.minRound})`,
      );
    }
    if (def.durationS !== row.durationS) {
      issue(
        out,
        file,
        "durationS",
        "R-19.7",
        `durationS ${def.durationS} disagrees with the row (${row.durationS})`,
      );
    }
    const names = Object.keys(row.params);
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i] as string;
      if (def.effect.params[name] !== row.params[name]) {
        issue(
          out,
          file,
          `effect.params.${name}`,
          "R-19.7",
          `param ${name} = ${String(def.effect.params[name])} disagrees with the row (${String(row.params[name])})`,
        );
      }
    }
  }
  return out;
}

/** Validate a whole registry: each record, duplicates, and eligibility at the first round per mode. */
export function validateRoundEventCatalog(
  sources: readonly RoundEventSource[],
): RoundEventContentIssue[] {
  const out: RoundEventContentIssue[] = [];
  const seen: string[] = [];
  for (let i = 0; i < sources.length; i += 1) {
    const source = sources[i] as RoundEventSource;
    const issues = validateRoundEvent(source);
    for (let j = 0; j < issues.length; j += 1) out.push(issues[j] as RoundEventContentIssue);
    if (seen.includes(source.def.id)) {
      issue(out, source.file, "id", "R-19.5", `duplicate event id "${source.def.id}"`);
    }
    seen.push(source.def.id);
  }
  for (let m = 0; m < MODES.length; m += 1) {
    const mode = MODES[m] as RoundEventMode;
    let eligible = 0;
    for (let i = 0; i < sources.length; i += 1) {
      const def = (sources[i] as RoundEventSource).def;
      if (def.minRound <= 1 && def.modes.includes(mode)) eligible += 1;
    }
    if (eligible === 0) {
      issue(
        out,
        "content/events/index.ts",
        "registry",
        "R-19.5",
        `no event is eligible at round 1 in mode "${mode}"`,
      );
    }
  }
  return out;
}

/** Throw with every failure listed, or return when the catalogue is valid. */
export function assertValidRoundEventCatalog(sources: readonly RoundEventSource[]): void {
  const issues = validateRoundEventCatalog(sources);
  if (issues.length === 0) return;
  const lines = issues.map((i) => `  ${i.file}: "${i.field}" violates ${i.ruleId} — ${i.message}`);
  throw new Error(
    `content/events: ${issues.length} validation failure(s) (AGENTS.md §4):\n${lines.join("\n")}`,
  );
}

/** The R-19.7 ids, for a test that wants to assert coverage. */
export const R197_EVENT_IDS: readonly string[] = ROUND_EVENT_IDS;
