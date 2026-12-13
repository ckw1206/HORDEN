/**
 * `app/dev/admin/tunables` — the registry of every value the dev admin overlay can adjust
 * (`DECISIONS.md` D-541). Dev only: nothing under `app/dev/admin` is in a production bundle.
 *
 * One {@link Tunable} describes one value: its id, label, group, kind, the range the overlay
 * accepts, its default, the rule it belongs to and when a change takes effect. The panel renders
 * from this list and the preset file is keyed by it. **Adding a tunable is one entry** (or, for a
 * value that exists once per archetype, ability, boss or creature, nothing: the generators below
 * walk the content tables, so a new archetype or ability appears here by itself).
 *
 * **Defaults are read, never copied.** Each entry's `default` is the value its own `read` returns
 * when the registry is built, before any override has been written, and the registry is built
 * once, when this module first loads. `write` patches the content record (or `LIVE_TUNING` field)
 * the sim really reads; `app/dev/admin/apply` is its only caller.
 *
 * **Ranges.** Where the rulebook names a valid range or a cap, the range uses it and says so in
 * `rangeRule`. Where it does not, the range is a safety range from {@link SAFETY_LOW} to a
 * multiple of the default; that is the overlay's own bound, not a rulebook value, and the entry's
 * `rangeRule` is `null`.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import { BOSS_DEFS } from "@/content/bosses";
import { classById } from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import { ENEMY_SPEED_CAP_MPS, SPAWN_WEIGHTS, SPAWN_WEIGHT_ARCHETYPE_IDS } from "@/content/balance";
import { PLAYER_MAX_SPEED_CAP_MPS } from "@/content/player";
import { LIVE_TUNING, setDashRechargeS, setWaveTimingS, type LiveTuning } from "@/content/tuning";
import type { EnemyDefId } from "@/core/ids";
import { TICKS_PER_SECOND, secondsToTicks } from "@/core/time";

/** When a change reaches the sim (`D-541` decision 2). */
export type TunableEffect = "live" | "next spawn" | "next run";

/** How the value is shown and rounded. */
export type TunableKind = "number" | "integer" | "probability";

/** The panel's top-level sections for values. */
export type TunableGroup =
  "Enemies" | "Spawning" | "Timing" | "Player" | "Skills" | "Progression" | "Bosses";

/** One adjustable value. */
export interface Tunable {
  /** Stable, dotted, lowercase; the preset file's key. */
  readonly id: string;
  readonly label: string;
  readonly group: TunableGroup;
  /** A sub-heading inside the group (an archetype, a skill, a boss). */
  readonly sub: string;
  readonly valueKind: TunableKind;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** The value the live code holds before any override. */
  readonly default: number;
  /** The rulebook rule the value belongs to. */
  readonly rule: string;
  /** The rule that fixes `min`/`max`, or `null` when the range is the overlay's safety range. */
  readonly rangeRule: string | null;
  readonly effect: TunableEffect;
  /** Rounds an accepted value to what the code can hold (a value stored in whole ticks); absent for none. */
  readonly quantize: ((value: number) => number) | null;
  /** The live value. */
  read(): number;
  /** Patch the live code. Called only by `apply`, at a tick boundary or run start. */
  write(value: number): void;
}

/** Lowest value of a safety range. */
export const SAFETY_LOW = 0;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Strip `readonly` for the one place the overlay patches a record. */
function mutable<T extends object>(value: T): Mutable<T> {
  return value as Mutable<T>;
}

/** A step that gives roughly 100 to 200 stops over a range. */
function stepFor(kind: TunableKind, max: number): number {
  if (kind === "integer") return 1;
  if (kind === "probability") return 0.01;
  if (max <= 2) return 0.01;
  if (max <= 20) return 0.05;
  if (max <= 200) return 0.5;
  return 1;
}

interface Spec {
  readonly id: string;
  readonly label: string;
  readonly group: TunableGroup;
  readonly sub: string;
  readonly kind?: TunableKind;
  readonly min: number;
  readonly max: number;
  readonly rule: string;
  readonly rangeRule?: string;
  readonly effect: TunableEffect;
  readonly quantize?: (value: number) => number;
  readonly read: () => number;
  readonly write: (value: number) => void;
}

/** Build one entry; the default is the value `read` returns right now. */
function entry(spec: Spec): Tunable {
  const kind = spec.kind ?? "number";
  return {
    id: spec.id,
    label: spec.label,
    group: spec.group,
    sub: spec.sub,
    valueKind: kind,
    min: spec.min,
    max: spec.max,
    step: stepFor(kind, spec.max),
    default: spec.read(),
    rule: spec.rule,
    rangeRule: spec.rangeRule ?? null,
    effect: spec.effect,
    quantize: spec.quantize ?? null,
    read: spec.read,
    write: spec.write,
  };
}

/** A `LiveTuning` field as an entry. */
type NumericField = {
  [K in keyof LiveTuning]: LiveTuning[K] extends number ? K : never;
}[keyof LiveTuning];

function liveField(
  field: NumericField,
  spec: Omit<Spec, "read" | "write" | "effect"> & { readonly effect?: TunableEffect },
): Tunable {
  return entry({
    effect: "live",
    ...spec,
    read: () => LIVE_TUNING[field],
    write: (value) => {
      LIVE_TUNING[field] = value;
    },
  });
}

function enemyEntries(): Tunable[] {
  const out: Tunable[] = [];
  for (const def of ENEMY_DEFS) {
    const sub = def.displayName;
    const row = ARCHETYPE_STATS.get(def.id);
    const rowOf = (): Mutable<NonNullable<typeof row>> | undefined =>
      row === undefined ? undefined : mutable(row);
    out.push(
      entry({
        id: `enemy.${def.id}.maxHealth`,
        label: "Max health",
        group: "Enemies",
        sub,
        min: 1,
        max: Math.max(100, def.stats.maxHealth * 50),
        rule: "R-11.2",
        effect: "next spawn",
        read: () => def.stats.maxHealth,
        write: (value) => {
          mutable(def.stats).maxHealth = value;
          const r = rowOf();
          if (r !== undefined) r.maxHealth = value;
        },
      }),
      entry({
        id: `enemy.${def.id}.damage`,
        label: "Damage per hit",
        group: "Enemies",
        sub,
        min: 0,
        max: Math.max(50, def.stats.damage * 20),
        rule: "R-11.2",
        effect: "next spawn",
        read: () => def.stats.damage,
        write: (value) => {
          mutable(def.stats).damage = value;
          const r = rowOf();
          if (r !== undefined) r.damage = value;
        },
      }),
      entry({
        id: `enemy.${def.id}.moveSpeed`,
        label: "Move speed (m/s)",
        group: "Enemies",
        sub,
        min: 0.1,
        max: ENEMY_SPEED_CAP_MPS,
        rule: "R-11.2",
        rangeRule: "R-11.6",
        effect: "next spawn",
        read: () => def.stats.moveSpeed,
        write: (value) => {
          mutable(def.stats).moveSpeed = value;
          const r = rowOf();
          if (r !== undefined) r.moveSpeed = value;
        },
      }),
      entry({
        id: `enemy.${def.id}.xpOrbCount`,
        label: "XP orbs dropped",
        group: "Progression",
        sub,
        kind: "integer",
        min: 0,
        max: 20,
        rule: "R-9.3",
        effect: "live",
        read: () => def.drops.xpOrbCount,
        write: (value) => {
          mutable(def.drops).xpOrbCount = value;
        },
      }),
      entry({
        id: `enemy.${def.id}.essenceDropChance`,
        label: "Essence drop chance",
        group: "Progression",
        sub,
        kind: "probability",
        min: 0,
        max: 1,
        rule: "R-9.3",
        rangeRule: "R-9.3",
        effect: "live",
        read: () => def.drops.essenceDropChance,
        write: (value) => {
          mutable(def.drops).essenceDropChance = value;
        },
      }),
    );
  }
  return out;
}

/** The `R-11.16` columns, in the rulebook's order. */
const WEIGHT_COLUMNS = ["region1", "region2", "region3", "survival"] as const;

const WEIGHT_FIELD: Readonly<Record<string, "basic" | "fast" | "tank" | "ranged" | "explosive">> = {
  basic_crawler: "basic",
  fast_skitter: "fast",
  tank_bulwark: "tank",
  ranged_spitter: "ranged",
  explosive_bloom: "explosive",
};

function weightEntries(): Tunable[] {
  const out: Tunable[] = [];
  for (const column of WEIGHT_COLUMNS) {
    for (const id of SPAWN_WEIGHT_ARCHETYPE_IDS) {
      const field = WEIGHT_FIELD[id as string];
      const row = SPAWN_WEIGHTS.get(column);
      if (field === undefined || row === undefined) continue;
      const name = ENEMY_DEFS.find((def) => def.id === id)?.displayName ?? (id as string);
      out.push(
        entry({
          id: `spawn.weight.${column}.${id}`,
          label: `${name} weight (${column})`,
          group: "Spawning",
          sub: `Weights, ${column}`,
          kind: "integer",
          min: 0,
          max: 200,
          rule: "R-11.16",
          effect: "live",
          read: () => row[field],
          write: (value) => {
            mutable(row)[field] = value;
          },
        }),
      );
    }
  }
  return out;
}

function playerEntries(): Tunable[] {
  const out: Tunable[] = [
    liveField("playerMaxSpeedMps", {
      id: "player.maxSpeed",
      label: "Max speed (m/s)",
      group: "Player",
      sub: "Movement",
      min: 1,
      max: PLAYER_MAX_SPEED_CAP_MPS,
      rule: "R-3.1",
      rangeRule: "R-3.1",
    }),
    liveField("jumpVelocityMps", {
      id: "player.jumpVelocity",
      label: "Jump velocity (m/s)",
      group: "Player",
      sub: "Movement",
      min: 1,
      max: 20,
      rule: "R-3.6",
    }),
    liveField("dashChargesBase", {
      id: "player.dashCharges",
      label: "Dash charges",
      group: "Player",
      sub: "Dash",
      kind: "integer",
      min: 1,
      max: 6,
      rule: "R-3.9",
    }),
    entry({
      id: "player.dashRechargeS",
      label: "Dash recharge (s)",
      group: "Player",
      sub: "Dash",
      min: 0.2,
      max: 10,
      rule: "R-3.9",
      effect: "live",
      quantize: (value) => secondsToTicks(value) / TICKS_PER_SECOND,
      read: () => LIVE_TUNING.dashRechargeTicks / TICKS_PER_SECOND,
      write: (value) => setDashRechargeS(value),
    }),
  ];
  for (const def of CHARACTER_DEFS) {
    out.push(
      entry({
        id: `player.${def.id}.baseMaxHealth`,
        label: "Base max health",
        group: "Player",
        sub: classById(def.classId)?.heroName ?? def.id,
        min: 1,
        max: 2000,
        rule: "R-20.2",
        effect: "next run",
        read: () => def.baseMaxHealth,
        write: (value) => {
          mutable(def).baseMaxHealth = value;
        },
      }),
    );
  }
  return out;
}

function timingEntries(): Tunable[] {
  return [
    liveField("spawnBaseRate", {
      id: "spawn.baseRate",
      label: "Spawn base rate (points/s)",
      group: "Spawning",
      sub: "Director",
      min: 0.05,
      max: 20,
      rule: "R-11.13",
    }),
    entry({
      id: "timing.waveDurationS",
      label: "Wave duration (s)",
      group: "Timing",
      sub: "Waves",
      min: 5,
      max: 300,
      rule: "R-1.6",
      effect: "next run",
      read: () => LIVE_TUNING.waveDurationS,
      write: (value) => setWaveTimingS(value, LIVE_TUNING.interWavePauseS),
    }),
    entry({
      id: "timing.interWavePauseS",
      label: "Pause between waves (s)",
      group: "Timing",
      sub: "Waves",
      min: 0.5,
      max: 30,
      rule: "R-11.17",
      effect: "next run",
      read: () => LIVE_TUNING.interWavePauseS,
      write: (value) => setWaveTimingS(LIVE_TUNING.waveDurationS, value),
    }),
    liveField("survivalBossPeriodS", {
      id: "timing.survivalBossPeriodS",
      label: "Survival boss period (s)",
      group: "Timing",
      sub: "Survival",
      min: 30,
      max: 900,
      rule: "R-1.12",
      effect: "next run",
    }),
    liveField("xpCurveMult", {
      id: "xp.curveMult",
      label: "XP curve factor",
      group: "Progression",
      sub: "XP",
      min: 0.1,
      max: 10,
      rule: "R-9.5",
    }),
  ];
}

function abilityEntries(): Tunable[] {
  const out: Tunable[] = [];
  for (const def of ABILITY_DEFS) {
    const sub = def.name;
    if (def.baseDamage > 0) {
      out.push(
        entry({
          id: `ability.${def.id}.baseDamage`,
          label: "Damage",
          group: "Skills",
          sub,
          min: 0,
          max: Math.max(100, def.baseDamage * 20),
          rule: "R-6.1",
          effect: "live",
          read: () => def.baseDamage,
          write: (value) => {
            mutable(def).baseDamage = value;
          },
        }),
      );
    }
    const interval = def.trigger === "interval" ? "attackIntervalS" : "cooldownS";
    if ((def[interval] ?? 0) > 0) {
      out.push(
        entry({
          id: `ability.${def.id}.cooldown`,
          label: def.trigger === "interval" ? "Attack interval (s)" : "Cooldown (s)",
          group: "Skills",
          sub,
          min: 0.05,
          max: Math.max(10, (def[interval] ?? 0) * 10),
          rule: "R-5.3",
          effect: "live",
          read: () => def[interval] ?? 0,
          write: (value) => {
            mutable(def)[interval] = value;
          },
        }),
      );
    }
    if (def.range > 0) {
      out.push(
        entry({
          id: `ability.${def.id}.range`,
          label: "Range (m)",
          group: "Skills",
          sub,
          min: 0.5,
          max: Math.max(30, def.range * 5),
          rule: "R-5.7",
          effect: "live",
          read: () => def.range,
          write: (value) => {
            mutable(def).range = value;
          },
        }),
      );
    }
    if (def.projectileSpeed > 0) {
      out.push(
        entry({
          id: `ability.${def.id}.projectileSpeed`,
          label: "Projectile speed (m/s)",
          group: "Skills",
          sub,
          min: 1,
          max: Math.max(60, def.projectileSpeed * 5),
          rule: "R-5.9",
          effect: "live",
          read: () => def.projectileSpeed,
          write: (value) => {
            mutable(def).projectileSpeed = value;
          },
        }),
      );
    }
  }
  return out;
}

function bossEntries(): Tunable[] {
  const out: Tunable[] = [];
  for (const def of BOSS_DEFS) {
    const sub = def.displayName;
    out.push(
      entry({
        id: `boss.${def.id}.baseMaxHealth`,
        label: "Base max health",
        group: "Bosses",
        sub,
        min: 1,
        max: Math.max(1000, def.baseMaxHealth * 20),
        rule: "R-12.11",
        effect: "next spawn",
        read: () => def.baseMaxHealth,
        write: (value) => {
          mutable(def).baseMaxHealth = value;
        },
      }),
      entry({
        id: `boss.${def.id}.baseDamage`,
        label: "Base damage",
        group: "Bosses",
        sub,
        min: 0,
        max: Math.max(100, def.baseDamage * 20),
        rule: "R-12.11",
        effect: "next spawn",
        read: () => def.baseDamage,
        write: (value) => {
          mutable(def).baseDamage = value;
        },
      }),
    );
    // R-12.3: phases enter at falling health fractions. Phase 1 has none; phases 2 and 3 do.
    for (let i = 1; i < def.phases.length; i += 1) {
      const phase = def.phases[i]!;
      out.push(
        entry({
          id: `boss.${def.id}.phase${i + 1}At`,
          label: `Phase ${i + 1} starts at health fraction`,
          group: "Bosses",
          sub,
          kind: "probability",
          min: 0.05,
          max: 0.95,
          rule: "R-12.3",
          rangeRule: "R-12.3",
          effect: "next spawn",
          read: () => phase.enterAtHpFrac,
          write: (value) => {
            mutable(phase).enterAtHpFrac = value;
          },
        }),
      );
    }
  }
  return out;
}

/** Build the registry once. Order is the panel's order. */
function buildTunables(): readonly Tunable[] {
  return [
    ...enemyEntries(),
    ...weightEntries(),
    ...timingEntries(),
    ...playerEntries(),
    ...abilityEntries(),
    ...bossEntries(),
  ];
}

/** Every tunable, built when this module first loads, before any override exists. */
export const TUNABLES: readonly Tunable[] = buildTunables();

const BY_ID: ReadonlyMap<string, Tunable> = new Map(TUNABLES.map((t) => [t.id, t]));

/** The tunable with this id, or `undefined`. */
export function tunableById(id: string): Tunable | undefined {
  return BY_ID.get(id);
}

/** Type guard for an archetype id in the weight table (used by tests). */
export function isWeightedArchetype(id: EnemyDefId): boolean {
  return WEIGHT_FIELD[id as string] !== undefined;
}
