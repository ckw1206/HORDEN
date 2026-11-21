/**
 * `sim/combat/stats` — the combat `StatBlock` + `StatModifier` model and its
 * deterministic reassembly (`03-combat.md` §4, `10-modules.md` §3.1's
 * `sim/combat`).
 *
 * Stats are assembled as an **ordered fold** so the float accumulation order is
 * fixed (R-16.4): modifiers are folded in ascending `id`, each percentage pool
 * produces a single product, and the pools are multiplied in a fixed order.
 * Reassembly is a pure function of `(base, ordered modifier list)`, so two runs
 * with the same inputs produce bit-identical blocks (R-6.10, R-16.4).
 *
 * Determinism (AGENTS.md §4). No `Map`/`Set`/object-key iteration decides a
 * gameplay result: modifiers are iterated from the input **array** in ascending
 * `id` (the caller's responsibility, R-16.4, enforced by
 * `assertModifiersAscending`), and the two strongest-wins groups are resolved
 * with an explicit array scan, never by `Object.keys` order. No allocation
 * happens on a read path beyond the block a caller asked for — in particular the
 * fold neither copies nor sorts the modifier list.
 */

import type { Element } from "@/core/content-enums";

/**
 * The clamp caps the pipeline's stages read, transcribed from the rulebook
 * (`AGENTS.md` §1: design cites the ID, the implementation consumes the value).
 * Named exports rather than inline literals so each has a single definition
 * site.
 */
/** `R-6.3` — crit chance is clamped to `[0, CRIT_CHANCE_CAP]`. */
export const CRIT_CHANCE_CAP = 1.0;
/** `R-6.3` — crit multiplier is clamped to `[1.0, CRIT_MULT_CAP]`. */
export const CRIT_MULT_CAP = 10.0;
/** `R-6.4` — `defenderDR` is clamped to `[0, DR_CAP]`. */
export const DR_CAP = 0.8;
/** `R-6.5` — resistance is clamped to `[RESIST_FLOOR, RESIST_CAP]`; negative amplifies. */
export const RESIST_FLOOR = -1.0;
/** `R-6.5` — resistance cap (near-immunity). */
export const RESIST_CAP = 0.9;

/**
 * Which stage a `StatModifier` feeds (`03` §4's stat-key table, `R-6.1`). The
 * union is closed: a new modifier source picks one of these keys, it never edits
 * a stage (`03` §3, "Where a new modifier source plugs in").
 */
export type StatKey =
  | "maxHealthFlat"
  | "maxHealthPct"
  | "healthRegenPerSecond"
  | "shieldMax"
  | "shieldRegenPerSecond"
  | "damageFlat"
  | "damagePct"
  | "elementPct"
  | "abilityPct"
  | "evolutionPct"
  | "critChance"
  | "critMultiplier"
  | "damageReduction"
  | "resistance"
  | "moveSpeedPct"
  | "dashRechargePct"
  | "pickupRadiusPct"
  | "fortune"
  | "healingEffectiveness"
  | "statusResist"
  | "poise"
  | "basicAttackDamagePct"
  | "basicAttackSpeedPct"
  | "skillCooldownPct"
  | "areaDamagePct"
  | "evadeChance"
  | "dashDistancePct";

/** The source a modifier came from (`03` §4's record shape). */
export type StatSourceKind = "content" | "runUpgrade" | "metaUpgrade" | "buff" | "status";

/**
 * One modifier record (`03` §4). `id` is monotonic and determines accumulation
 * order; `element` is required for `elementPct`/`resistance`; `stackGroup`
 * marks a strongest-wins group (e.g. Slow magnitude, R-8.8) resolved by taking
 * the maximum `value` rather than summing.
 */
export interface StatModifier {
  /** Monotonic id; the fixed accumulation order (R-16.4). */
  readonly id: number;
  readonly sourceKind: StatSourceKind;
  /** upgradeDefId / statusKind / creatureId. */
  readonly sourceId: string;
  readonly stat: StatKey;
  /** Required for `elementPct` / `resistance`; absent otherwise. */
  readonly element?: Element;
  readonly op: "flat" | "pctAdd";
  readonly value: number;
  /** Strongest-wins group key (`R-8.8`); multiple sources never sum. */
  readonly stackGroup?: string;
  /** Temporary buffs only; removal is `CleanupSystem`'s job (`03` §4). */
  readonly expiresAtTick?: number;
}

/**
 * The creature/content base stats reassembly folds modifiers onto (`03` §4
 * assembly step 1). Every field is optional: an absent field is zero.
 */
export interface StatBase {
  readonly maxHealthFlat?: number;
  readonly maxHealthPct?: number;
  readonly healthRegenPerSecond?: number;
  readonly shieldMax?: number;
  readonly shieldRegenPerSecond?: number;
  readonly damageFlat?: number;
  readonly damagePct?: number;
  readonly abilityPct?: number;
  readonly evolutionPct?: number;
  readonly critChance?: number;
  readonly critMultiplier?: number;
  readonly damageReduction?: number;
  readonly moveSpeedPct?: number;
  readonly pickupRadiusPct?: number;
  readonly fortune?: number;
  readonly healingEffectiveness?: number;
  readonly statusResist?: number;
  readonly poise?: number;
  /** Per-element percentage bonus (`elementPct`). */
  readonly elementPct?: Partial<Record<Element, number>>;
  /** Per-element resistance. */
  readonly resistance?: Partial<Record<Element, number>>;
}

/**
 * The assembled, post-clamp block the pipeline reads (`03` §4: "one cached
 * `StatBlock` (all assembled stats, post-clamp)").
 */
export interface StatBlock {
  readonly maxHealth: number;
  readonly healthRegenPerSecond: number;
  readonly shieldMax: number;
  readonly shieldRegenPerSecond: number;
  /** Stage-1 flat adds total. */
  readonly damageFlat: number;
  /** The one multiplicative pool's product (`Π(1 + pctAdd)`, R-6.2). */
  readonly damagePctPool: number;
  /** Per-element pool product for `elementPct`. */
  readonly elementPctPool: Readonly<Record<Element, number>>;
  /** Post-clamp crit chance (R-6.3). */
  readonly critChance: number;
  /** Post-clamp crit multiplier (R-6.3). */
  readonly critMultiplier: number;
  /** Post-clamp damage reduction (R-6.4). */
  readonly damageReduction: number;
  /** Post-clamp per-element resistance (R-6.5). */
  readonly resistance: Readonly<Record<Element, number>>;
  readonly moveSpeedPct: number;
  readonly pickupRadiusPct: number;
  readonly fortune: number;
  readonly healingEffectiveness: number;
  readonly statusResist: number;
  readonly poise: number;
}

/** The six elements in declaration order (`R-6.5`), a fixed iteration basis. */
export const ELEMENTS: readonly Element[] = [
  "Physical",
  "Fire",
  "Water",
  "Lightning",
  "Earth",
  "Shadow",
];

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Fold the modifiers that name `stat` with `op`. Flat modifiers are summed in
 * ascending `id`; percentage modifiers are summed the same way (`pctAdd` is an
 * additive pool member), so the caller can form `1 + Σpct` once.
 *
 * `stackGroup` handling (`03` §4, R-8.8): within a group, only the maximum
 * `value` contributes. A group is resolved by an explicit scan of the ordered
 * list — never a `Map` — so the result is independent of insertion or key
 * order.
 */
function poolFor(
  ordered: readonly StatModifier[],
  stat: StatKey,
  element: Element | undefined,
  op: "flat" | "pctAdd",
): number {
  // Group names are collected into a plain array, not a `Map`/`Set`
  // (AGENTS.md §4 bans their iteration order as a gameplay input). The array is
  // scanned in `id` order, and a group's contribution is its maximum value, so
  // the result is independent of the array's order for distinct groups.
  const groups: string[] = [];
  let total = 0;
  for (const mod of ordered) {
    if (mod.stat !== stat || mod.op !== op) continue;
    if (element !== undefined && mod.element !== element) continue;
    if (mod.stackGroup !== undefined) {
      if (!groups.includes(mod.stackGroup)) groups.push(mod.stackGroup);
    } else {
      total += mod.value;
    }
  }
  for (const group of groups) {
    let best = 0;
    let seen = false;
    for (const mod of ordered) {
      if (mod.stackGroup !== group || mod.stat !== stat || mod.op !== op) continue;
      if (element !== undefined && mod.element !== element) continue;
      if (!seen || mod.value > best) {
        best = mod.value;
        seen = true;
      }
    }
    total += best;
  }
  return total;
}

/**
 * `R-16.4` — the precondition the fold relies on instead of sorting: `modifiers`
 * must be in **ascending `id`** order, which is the fixed accumulation order.
 * `addStatModifier` (`sim/upgrades/apply`) upholds it by assigning ids from the
 * run's monotonic `nextModifierId` as it pushes, so production callers satisfy
 * it by construction.
 *
 * The check is O(n), allocates nothing, and throws on the first out-of-order
 * pair. Without it a caller handing over an unsorted list would get a different
 * float-accumulation order — a silent `R-16.5` hash divergence rather than a
 * loud failure. It runs inside {@link recomputeStatBlock} so the guarantee is
 * enforced where it is consumed, not merely documented.
 */
export function assertModifiersAscending(modifiers: readonly StatModifier[]): void {
  for (let i = 1; i < modifiers.length; i += 1) {
    if (modifiers[i - 1]!.id > modifiers[i]!.id) {
      throw new RangeError(
        `recomputeStatBlock: modifiers must be in ascending id order (R-16.4); ` +
          `index ${i - 1} has id ${modifiers[i - 1]!.id} after id ${modifiers[i]!.id}`,
      );
    }
  }
}

/**
 * Assemble a `StatBlock` from a base and an ordered modifier list
 * (`03` §4 assembly order). The fold order — content base → run upgrades → meta
 * pool — is expressed by the caller's `id` assignment (`R-15.9`, `R-18.15`);
 * this function's job is to apply the pools in the rulebook's fixed order and
 * clamp the stage inputs exactly as `R-6.3`/`R-6.4`/`R-6.5` require.
 *
 * Purity (R-6.10): the same `(base, modifiers)` yields a bit-identical block.
 *
 * **No copy and no sort (R-16.4, `AGENTS.md` §4 — no allocation on the update
 * hot path).** `modifiers` is **required to be in ascending `id` order**, which
 * `R-16.4` fixes as the accumulation order and `addStatModifier`
 * (`sim/upgrades/apply`) upholds by assigning `nextModifierId` monotonically as
 * it pushes. The fold therefore iterates the caller's array directly. The
 * previous `[...modifiers].sort(...)` copied and sorted the list **on every
 * call** — including one per tick while an orb exists, from
 * `ExperienceSystem` → `derivedStatBlock` — which was a per-tick allocation on
 * the update hot path. The order guarantee moved to the one insertion site.
 * `assertModifiersAscending` (below) makes a violation loud rather than a silent
 * float-accumulation divergence.
 */
export function recomputeStatBlock(base: StatBase, modifiers: readonly StatModifier[]): StatBlock {
  assertModifiersAscending(modifiers);
  const ordered = modifiers;

  const maxHealthFlat =
    (base.maxHealthFlat ?? 0) + poolFor(ordered, "maxHealthFlat", undefined, "flat");
  const maxHealthPct =
    (base.maxHealthPct ?? 0) + poolFor(ordered, "maxHealthPct", undefined, "pctAdd");
  const maxHealth = maxHealthFlat * (1 + maxHealthPct);

  // Stage 2 is ONE pool evaluated once (R-6.2): each percentage bonus adds its
  // own pctAdd to the sum, and the sum is turned into `1 + Σpct` a single time.
  const pctSum =
    (base.damagePct ?? 0) +
    (base.abilityPct ?? 0) +
    (base.evolutionPct ?? 0) +
    poolFor(ordered, "damagePct", undefined, "pctAdd") +
    poolFor(ordered, "abilityPct", undefined, "pctAdd") +
    poolFor(ordered, "evolutionPct", undefined, "pctAdd");
  const damagePctPool = 1 + pctSum;

  const elementPctPool = {} as Record<Element, number>;
  const resistance = {} as Record<Element, number>;
  for (const element of ELEMENTS) {
    elementPctPool[element] =
      1 + (base.elementPct?.[element] ?? 0) + poolFor(ordered, "elementPct", element, "pctAdd");
    resistance[element] = clamp(
      (base.resistance?.[element] ?? 0) + poolFor(ordered, "resistance", element, "flat"),
      RESIST_FLOOR,
      RESIST_CAP,
    );
  }

  return {
    maxHealth,
    healthRegenPerSecond:
      (base.healthRegenPerSecond ?? 0) +
      poolFor(ordered, "healthRegenPerSecond", undefined, "flat"),
    shieldMax: (base.shieldMax ?? 0) + poolFor(ordered, "shieldMax", undefined, "flat"),
    shieldRegenPerSecond:
      (base.shieldRegenPerSecond ?? 0) +
      poolFor(ordered, "shieldRegenPerSecond", undefined, "flat"),
    damageFlat: (base.damageFlat ?? 0) + poolFor(ordered, "damageFlat", undefined, "flat"),
    damagePctPool,
    elementPctPool,
    // R-6.3: clamp to [0, 1.0] and [1.0, 10.0] respectively.
    critChance: clamp(
      (base.critChance ?? 0) + poolFor(ordered, "critChance", undefined, "flat"),
      0,
      CRIT_CHANCE_CAP,
    ),
    critMultiplier: clamp(
      (base.critMultiplier ?? 1) + poolFor(ordered, "critMultiplier", undefined, "flat"),
      1.0,
      CRIT_MULT_CAP,
    ),
    // R-6.4: percentages summed before the clamp.
    damageReduction: clamp(
      (base.damageReduction ?? 0) + poolFor(ordered, "damageReduction", undefined, "flat"),
      0,
      DR_CAP,
    ),
    resistance,
    moveSpeedPct: (base.moveSpeedPct ?? 0) + poolFor(ordered, "moveSpeedPct", undefined, "pctAdd"),
    pickupRadiusPct:
      (base.pickupRadiusPct ?? 0) + poolFor(ordered, "pickupRadiusPct", undefined, "pctAdd"),
    fortune: (base.fortune ?? 0) + poolFor(ordered, "fortune", undefined, "flat"),
    healingEffectiveness:
      (base.healingEffectiveness ?? 0) +
      poolFor(ordered, "healingEffectiveness", undefined, "pctAdd"),
    statusResist: (base.statusResist ?? 0) + poolFor(ordered, "statusResist", undefined, "pctAdd"),
    poise: (base.poise ?? 0) + poolFor(ordered, "poise", undefined, "flat"),
  };
}
