/**
 * `services/save/validate.ts` — the per-domain save validators of `12-save.md`
 * §7.1 steps 5–6: "Structural validation of `payload` against the current
 * domain schemas: field presence and types, enum membership, ranges. Collect
 * **all** errors (do not stop at the first). Classify each per §7.4"
 * (`12-save.md`) plus "Apply the repair rules of §7.4 (fill missing fields
 * with defaults, clamp out-of-range values, … apply the §5.4 cross-domain
 * invariants). Repair never invents data the player earned; it only restores
 * declared defaults or recomputes a derivable value" (`12-save.md`).
 *
 * **RECOVERABLE, never throws** (`12-save.md`): "A save is user data and
 * must be **recoverable**, so a save validation failure is repaired, never
 * thrown, except where repair is impossible (F2/F4/F5/F6)" — the opposite
 * policy to content validation, which "fails loudly and aborts". Every public
 * entry point returns a typed outcome (`ok` | `repaired` | `reject`) and is
 * wrapped so even a hostile input (a throwing Proxy) lands in `reject`, never
 * in an exception. A `reject` is the loader's F-material (this module does not
 * choose the failure class — §7.1/§7.3 do); it fires only where §7.4 itself
 * says repair is impossible: "A **missing whole payload** or a payload of the
 * wrong top-level type (a string where an object is required) → the record is
 * structurally not a profile; treat as **F2** … not as a per-field repair"
 * (`12-save.md` §7.4). Sub-domains that are wholly missing or wrong-typed
 * inside an otherwise-valid record take the opposite branch — "A **missing
 * whole domain** … is filled with its default" (`12-save.md`).
 *
 * **Repairs are limited to the §7.4 vocabulary**: missing domain → default
 * missing field → its §2/§5.3 default (§7.2);
 * out-of-range → clamp to the nearest bound; non-finite → the
 * field's default; enum outside its closed set → the default member
 * a value outside its declared grammar inside a present field → the
 * field's default, per the F3 row's "repair-with-defaults (per field / per
 * id)" outcome (`12-save.md`) — no other repair direction is taken
 * anywhere, and "No repair ever fabricates a replacement" (`12-save.md`).
 *
 * **Unknown fields survive verbatim** through validation. "On read: an
 * **unknown field** at any level … is **ignored**, never an error"
 * (`12-save.md`) — ignored means *not repaired into an error*, not
 * *deleted here*: the drop happens "On the next write: an unknown field is
 * **dropped** — the build writes only the fields it declares"
 * (`12-save.md`), which is the write path (§8.3), not this read-side
 * module. Validators therefore copy unknown keys out verbatim and never list
 * them as repairs. Content-id resolution (the §6.6 table + registry-existence
 * pass) runs in the loader **before** validation and needs the running
 * registry — it is deliberately not re-done here.
 *
 * Defaults come from exactly the three constructors of §7.2 —
 * `defaultProfile()`, `defaultSettings()`, `defaultCharacter()` — never ad
 * hoc; the statistics field-name set is `StatisticsDoc` itself
 * (`types.ts`, "field names are copied verbatim from" R-15.1
 * `01-core-rules.md` and 05 §11.1 `05-progression-meta.md`),
 * keyed exhaustively at compile time by `STATISTICS_RULES` below, so a drift
 * between the rulebook names and this module is a type error, not a surprise.
 *
 * Scope boundaries (each owned by the load pipeline / another task): the §6.6
 * content-migration id pass and the §6.6.1 D8 key pass (loader);
 * the cross-*record* §5.4 invariants that need the `characters` store —
 * account bests vs `chars[*]` (`12-save.md`) and `runsCompleted ≤
 * totalRuns` — which a single-record validator cannot see; the F4
 * newer-refusal and F5 gap handling (the loader consumes `planSteps` from
 * `migrations/index.ts`). `CharacterDoc` is the four-field §5.1 shape
 * (`12-save.md`); the open field-list question
 * recorded at `CharacterDoc` in `types.ts` is not settled here.
 */

import {
  clampCameraDistance,
  clampShakeIntensity,
  parseGraphicsQuality,
  sanitizeKeyOverrides,
  type UiLocale,
} from "@/core/contracts";
import {
  affixById,
  baseItemById,
  GEAR_AFFIX_ROLL_MIN,
  GEAR_AWAKEN_MAX,
  GLYPH_LEVEL_MAX,
  glyphSocketsOf,
  GOLD_BALANCE_MAX,
  isGlyphMainTrait,
  isGlyphTrait,
  levelCapOf,
  MATERIAL_STACK_MAX,
  signatureTraitById,
} from "@/content/gear";
import { CLASS_IDS, GEAR_RARITIES, GEAR_SLOTS, type GearRarity } from "@/content/keys";
import { treeByClass } from "@/content/skill-trees";
import {
  defaultCharacter,
  defaultInventory,
  defaultProfile,
  defaultSettings,
  defaultSkillTrees,
} from "./defaults";
import { itemFitsSlot } from "./inventory";
import { allocationFault, sortedAllocation } from "./skill-tree";
import type {
  AchievementsDoc,
  CharacterDoc,
  CurrencyDoc,
  Difficulty,
  GlyphRecord,
  InventoryDoc,
  ItemRecord,
  ProfileDoc,
  ProgressDoc,
  SettingsDoc,
  SkillTreesDoc,
  StatisticsDoc,
  UnlocksDoc,
} from "./types";
/**
 * The starter creature has ONE spelling in this codebase — `unlocks.ts`'s
 * exported `STARTER_CREATURE_ID`: "the starter grant (05 §10.6, R-15.7)"
 * (`12-save.md`, table). Importing it, rather than keeping a module-private
 * copy of the literal, makes the equality between this module, `defaults.ts`
 * and `unlocks.ts` structural. `unlocks.ts` imports nothing, so this
 * edge adds no cycle (depcruise verified). §5.4's "starter is never revocable"
 * (`12-save.md`) re-adds it in the D3 repair below.
 */
import { STARTER_CREATURE_ID } from "./unlocks";

/* ------------------------------------------------------------------ *
 * §7.1 step 5–6 outcome types                                         *
 * ------------------------------------------------------------------ */

/**
 * The repair vocabulary — exactly the classes §7.4 authorizes (§7.1 step 6,
 * `12-save.md`). A repair outside this list does not exist in this module.
 */
export type SaveRepairAction =
  /** A whole domain missing / wrong-typed inside a record → its default. */
  | "missing-domain-default"
  /** A required field absent inside a present domain → its §2 default (§7.2). */
  | "missing-field-default"
  /** `NaN`/`Infinity` → the field's default ("a NaN Essence would otherwise poison every later computation"). */
  | "non-finite-replaced"
  /** Outside the declared range → the nearest bound. */
  | "out-of-range-clamped"
  /** Outside a closed enum → the default member. */
  | "enum-defaulted"
  /** Present but outside the field's declared type grammar → the field's default (F3 "repair-with-defaults (per field)"). */
  | "out-of-grammar-defaulted"
  /** A finite, non-negative, non-integer value in a whole-currency field → `floor(value)` (§7.3, `12-save.md`; R-15.4). */
  | "fraction-floored"
  /** A map entry outside the entry grammar → the entry removed (F3, `12-save.md` §7.3; removals are logged, never silent). */
  | "entry-dropped"
  /** `ownedCreatureIds` sorted + deduped (§5.4 table row, `12-save.md`). */
  | "sorted-deduped"
  /** The starter re-added — "starter is never revocable, R-15.7" (§5.4, `12-save.md`). */
  | "starter-restored"
  /** A derived counter recomputed from its authority (§5.4 rows/; §2.5 fixes the direction). */
  | "derived-recomputed"
  /** An item whose base or affix id the running content does not know, moved to `inventory.quarantined` (§16.3). */
  | "entry-quarantined";

/** One applied repair: field path + action + before/after (§7.5 diagnostics spirit, `12-save.md`). */
export interface SaveRepair {
  readonly path: string;
  readonly action: SaveRepairAction;
  /** The doc line(s) authorizing this repair. */
  readonly rule: string;
  /** The rejected value; `undefined` when the field/entry was absent or removed. */
  readonly from: unknown;
  /** The repaired value; `undefined` when the repair removed a key/entry. */
  readonly to: unknown;
}

/**
 * Typed validation outcome — "a save validation failure is repaired, never
 * thrown" (`12-save.md`). `reject` carries the reason and is the loader's
 * F-material; the class is §7.1/§7.3's choice, not this module's.
 */
export type SaveValidationOutcome<T> =
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "repaired"; readonly value: T; readonly repairs: readonly SaveRepair[] }
  | { readonly status: "reject"; readonly reason: string };

/* ------------------------------------------------------------------ *
 * Rulebook references used as grammar                                 *
 * ------------------------------------------------------------------ */

/** The `u32` upper bound of `lastSettledRunId` (§5.1's `lastSettledRunId` sketch
 * line in `12-save.md` — "u32"; §11.1). */
const U32_MAX = 4294967295;

/** The closed difficulty set — §5.2 `12-save.md`; R-11.5. */
const DIFFICULTY_VALUES: readonly Difficulty[] = ["easy", "normal", "hard"];

/* ------------------------------------------------------------------ *
 * Shared predicates / helpers                                         *
 * ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/**
 * Copy every NON-declared own key verbatim (§7.4 — unknown fields are
 * ignored on read, never dropped here). Appended to an entries list that the
 * caller feeds through `Object.fromEntries`, which uses CreateDataProperty
 * semantics — a stored `"__proto__"` key becomes an own data property and
 * cannot poison a prototype (the same discipline as `envelope.ts`).
 */
function collectUnknownKeys(
  source: Record<string, unknown>,
  declared: readonly string[],
  entries: [string, unknown][],
): void {
  for (const key of Object.keys(source)) {
    if (!declared.includes(key)) entries.push([key, source[key]]);
  }
}

/** Grammar of one numeric field: declared int-ness, declared range, declared default. */
interface NumericFieldRule {
  readonly int: boolean;
  readonly min: number;
  readonly max: number;
  readonly default: number;
  /** Rulebook ID / doc line behind the field's declaration (for the repair log). */
  readonly rule: string;
  /**
   * A whole-currency field: a finite in-range non-integer is floored, not
   * defaulted, so a fractional settle never wipes the balance (`12-save.md`
   * §7.3; R-15.4).
   */
  readonly floorFraction?: boolean;
}

/**
 * The one numeric-field repair ladder, §7.4 order: absent → default;
 * wrong type → default (F3 per-field); non-finite → default;
 * outside range → nearest bound; non-integer in a whole-currency field
 * (`floorFraction`) → `floor(value)` (`12-save.md` §7.3, R-15.4);
 * any other non-integer where the schema declares int → default (the
 * declared grammar, `12-save.md` "integer ≥ 0" etc. — F3 per-field default
 * repair); an int beyond
 * `Number.MAX_SAFE_INTEGER` → the class (beyond it `Number.isInteger`
 * is a lie, so the declared int grammar is what fails); `-0` → the declared
 * bound `0` (because canonical bytes already spell it `0`).
 */
function repairNumericField(
  path: string,
  source: Record<string, unknown>,
  key: string,
  fieldRule: NumericFieldRule,
  repairs: SaveRepair[],
): number {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(source, key)) {
    repairs.push({
      path: fieldPath,
      action: "missing-field-default",
      rule: `12-save.md §7.4; ${fieldRule.rule}`,
      from: undefined,
      to: fieldRule.default,
    });
    return fieldRule.default;
  }
  const value = source[key];
  if (typeof value !== "number") {
    repairs.push({
      path: fieldPath,
      action: "out-of-grammar-defaulted",
      rule: `12-save.md §7.3; ${fieldRule.rule}`,
      from: value,
      to: fieldRule.default,
    });
    return fieldRule.default;
  }
  if (!Number.isFinite(value)) {
    repairs.push({
      path: fieldPath,
      action: "non-finite-replaced",
      rule: "12-save.md §7.4",
      from: value,
      to: fieldRule.default,
    });
    return fieldRule.default;
  }
  if (value < fieldRule.min) {
    repairs.push({
      path: fieldPath,
      action: "out-of-range-clamped",
      rule: `12-save.md §7.4; ${fieldRule.rule}`,
      from: value,
      to: fieldRule.min,
    });
    return fieldRule.min;
  }
  if (value > fieldRule.max) {
    repairs.push({
      path: fieldPath,
      action: "out-of-range-clamped",
      rule: `12-save.md §7.4; ${fieldRule.rule}`,
      from: value,
      to: fieldRule.max,
    });
    return fieldRule.max;
  }
  if (fieldRule.int && fieldRule.floorFraction === true && !Number.isInteger(value)) {
    const floored = Math.floor(value);
    repairs.push({
      path: fieldPath,
      action: "fraction-floored",
      rule: `12-save.md §7.3; ${fieldRule.rule}`,
      from: value,
      to: floored,
    });
    return floored;
  }
  if (fieldRule.int && !Number.isInteger(value)) {
    repairs.push({
      path: fieldPath,
      action: "out-of-grammar-defaulted",
      rule: `12-save.md §7.3; ${fieldRule.rule}`,
      from: value,
      to: fieldRule.default,
    });
    return fieldRule.default;
  }
  // THE SAFE-INTEGER CEILING. `Number.isInteger(2 ** 53)` is TRUE while
  // `2 ** 53` and `2 ** 53 + 1` are the SAME double: past
  // `Number.MAX_SAFE_INTEGER` an "int" has stopped being an integer, so the
  // value is outside the declared grammar exactly the way a non-finite one is,
  // and the §7.4 class that owns "the number cannot be what the field
  // declares" is — replaced by the default, logged. Without this the
  // ceiling does not exist for an OPEN-max int field: `essenceBalance` is
  // "int ≥ 0" (`12-save.md`) with no declared upper bound, so the range
  // clamp above cannot reach it, and `2 ** 53` would otherwise pass as `ok`.
  // (`lastSettledRunId` declares a u32 max, so its clamp still wins first —
  // the declared bound, where one exists, stays the tighter rule.)
  if (fieldRule.int && !Number.isSafeInteger(value)) {
    repairs.push({
      path: fieldPath,
      action: "non-finite-replaced",
      rule: `12-save.md §7.4 (out-of-safe-integer — an int beyond 2^53−1 is not an integer); ${fieldRule.rule}`,
      from: value,
      to: fieldRule.default,
    });
    return fieldRule.default;
  }
  // SIGNED ZERO. `-0` IS `0` numerically — so every range test above passes —
  // but it is not the same value under `Object.is`, and the two faces of one
  // load drifted on it: canonical JSON renders `String(-0)` → `"0"` (so the
  // DURABLE record never carried the sign) while the cached doc kept `-0`
  // (so `peekProfile()` was not strict-equal to the re-read payload). It can
  // only reach here for a field declaring `min: 0` — a field with a positive
  // bound clamps first, because `-0 < min` is true — so the repair lands on
  // the declared bound, which for every such field is also the
  // default (`0`).
  if (Object.is(value, -0)) {
    repairs.push({
      path: fieldPath,
      action: "out-of-range-clamped",
      rule: `12-save.md §7.4; ${fieldRule.rule} (signed zero is not the declared spelling of the bound)`,
      from: value,
      to: 0,
    });
    return 0;
  }
  return value;
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** Wrap a finished document + its repair log into the discriminated outcome (§7.4, never throws). */
function guard<T>(label: string, run: (repairs: SaveRepair[]) => T): SaveValidationOutcome<T> {
  const repairs: SaveRepair[] = [];
  try {
    const value = run(repairs);
    if (repairs.length === 0) return { status: "ok", value };
    return { status: "repaired", value, repairs };
  } catch (cause) {
    // A hostile input (e.g. a Proxy whose traps throw — the corpus pattern
    // from tests/save/format/envelope.test.ts) must land in a typed outcome:
    // "a save validation failure is repaired, never thrown" (12-save.md).
    return {
      status: "reject",
      reason: `${label}: validation raised unexpectedly and was recovered as a rejection: ${String(cause)}`,
    };
  }
}

/**
 * Reject a whole-record payload that is not an object — §7.4: "the
 * record is structurally not a profile; treat as F2 (integrity/corruption),
 * not as a per-field repair." The loader chooses the class (§7.1); this
 * module only refuses recoverably.
 */
function rejectWholeRecord(label: string, raw: unknown): SaveValidationOutcome<never> {
  return {
    status: "reject",
    reason: `${label}: payload is structurally not a ${label} record (${typeof raw}) — repair is not possible at field level (12-save.md §7.4, F2 material for the loader)`,
  };
}

/* ------------------------------------------------------------------ *
 * D1 — currency (§2.1, 12-save.md)                              *
 * ------------------------------------------------------------------ */

const CURRENCY_DECLARED = ["essenceBalance", "goldBalance"] as const;

function buildCurrencyDoc(raw: Record<string, unknown>, repairs: SaveRepair[]): CurrencyDoc {
  const defaults = defaultProfile().currency; // §7.2 — the constructor owns the default.
  const essenceBalance = repairNumericField(
    "currency",
    raw,
    "essenceBalance",
    {
      int: true,
      min: 0,
      max: Number.POSITIVE_INFINITY,
      default: defaults.essenceBalance,
      rule: "12-save.md §2.1 (R-15.4, R-15.10)",
      floorFraction: true,
    },
    repairs,
  );
  const goldBalance = repairNumericField(
    "currency",
    raw,
    "goldBalance",
    {
      int: true,
      min: 0,
      max: GOLD_BALANCE_MAX,
      default: defaults.goldBalance,
      rule: "12-save.md §16.1 (R-23.17)",
      floorFraction: true,
    },
    repairs,
  );
  const entries: [string, unknown][] = [
    ["essenceBalance", essenceBalance],
    ["goldBalance", goldBalance],
  ];
  collectUnknownKeys(raw, CURRENCY_DECLARED, entries);
  return Object.fromEntries(entries) as unknown as CurrencyDoc;
}

/** D1 validator (sub-domain): missing/wrong-typed domain → default (§7.4). */
export function validateCurrencyDoc(raw: unknown): SaveValidationOutcome<CurrencyDoc> {
  return guard("currency", (repairs) => {
    if (!isRecord(raw)) {
      repairs.push({
        path: "currency",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw,
        to: defaultProfile().currency,
      });
      return defaultProfile().currency;
    }
    return buildCurrencyDoc(raw, repairs);
  });
}

/* ------------------------------------------------------------------ *
 * D9 — inventory (§16.1, §16.3, 12-save.md; R-23.1–R-23.8)            *
 * ------------------------------------------------------------------ */

const INVENTORY_DECLARED = [
  "nextItemUid",
  "items",
  "equipped",
  "materials",
  "mendingSigils",
  "wardenSeals",
  "hardenedSeals",
  "nextGlyphUid",
  "glyphs",
  "ink",
  "mastery",
  "quarantined",
] as const;
const GLYPH_DECLARED = ["uid", "trait", "level", "sub", "rerolls", "socketedIn"] as const;
const ITEM_DECLARED = [
  "uid",
  "baseId",
  "rarity",
  "upgradeLevel",
  "affixes",
  "spent",
  "rerolls",
  "attempts",
  "awakening",
  "broken",
] as const;
const AFFIX_DECLARED = ["affixId", "q"] as const;
const SPENT_DECLARED = ["ember_shard", "aether_core", "gold"] as const;
const MATERIAL_KEYS = ["ember_shard", "aether_core"] as const;
const INVENTORY_RULE = "12-save.md §16.3";

/** An int ≥ 0 with no declared ceiling (the safe-integer ceiling still applies). */
function openCount(rule: string): NumericFieldRule {
  return { int: true, min: 0, max: Number.POSITIVE_INFINITY, default: 0, rule };
}

/** An item entry outside the declared grammar has no honest per-field repair: it is removed and logged (§7.3). */
function dropEntry(path: string, from: unknown, why: string, repairs: SaveRepair[]): null {
  repairs.push({
    path,
    action: "entry-dropped",
    rule: `${INVENTORY_RULE}; ${why}`,
    from,
    to: undefined,
  });
  return null;
}

/**
 * Base ids a content change renamed: a stored item with an old id loads as its replacement, in
 * place (same uid, so an equipped slot keeps pointing at it). The Warrior's axe became the
 * sword and shield (R-23.3).
 */
const RENAMED_BASE_IDS: Readonly<Record<string, string>> = {
  ironroot_axe: "ironroot_sword_shield",
};

/**
 * One `ItemRecord` out of raw data: structure first (so a dropped item logs one repair and no
 * stray field repairs), then the numeric clamps of R-23.5, R-23.6 and R-23.20. Content ids are
 * NOT checked here.
 */
function buildItemRecord(raw: unknown, path: string, repairs: SaveRepair[]): ItemRecord | null {
  if (!isRecord(raw)) return dropEntry(path, raw, "an item is an object", repairs);
  const uid = raw["uid"];
  if (typeof uid !== "number" || !Number.isSafeInteger(uid) || uid < 1) {
    return dropEntry(path, raw, "uid is an int ≥ 1", repairs);
  }
  const storedBaseId = raw["baseId"];
  if (typeof storedBaseId !== "string") return dropEntry(path, raw, "baseId is a string", repairs);
  const rarity = raw["rarity"];
  if (typeof rarity !== "string" || !GEAR_RARITIES.includes(rarity as GearRarity)) {
    return dropEntry(path, raw, "rarity is one of R-23.2's four", repairs);
  }
  const affixesRaw = raw["affixes"];
  if (
    !Array.isArray(affixesRaw) ||
    !affixesRaw.every((a) => isRecord(a) && typeof a["affixId"] === "string")
  ) {
    return dropEntry(path, raw, "affixes is a list of { affixId, q }", repairs);
  }

  const affixes = (affixesRaw as Record<string, unknown>[]).map((a, i) => {
    const q = repairNumericField(
      `${path}.affixes[${i}]`,
      a,
      "q",
      {
        int: false,
        min: GEAR_AFFIX_ROLL_MIN,
        max: 1,
        default: GEAR_AFFIX_ROLL_MIN,
        rule: "R-23.5",
      },
      repairs,
    );
    const entries: [string, unknown][] = [
      ["affixId", a["affixId"]],
      ["q", q],
    ];
    collectUnknownKeys(a, AFFIX_DECLARED, entries);
    return Object.fromEntries(entries) as { affixId: string; q: number };
  });

  const awakening = repairNumericField(
    path,
    raw,
    "awakening",
    { int: true, min: 0, max: GEAR_AWAKEN_MAX, default: 0, rule: "R-23.35" },
    repairs,
  );
  const upgradeLevel = repairNumericField(
    path,
    raw,
    "upgradeLevel",
    { int: true, min: 0, max: levelCapOf(awakening as number), default: 0, rule: "R-23.6" },
    repairs,
  );
  const rerolls = repairNumericField(`${path}`, raw, "rerolls", openCount("R-23.20"), repairs);
  const attempts = repairNumericField(`${path}`, raw, "attempts", openCount("R-23.25"), repairs);
  let broken = false;
  if (typeof raw["broken"] === "boolean") {
    broken = raw["broken"];
  } else {
    repairs.push({
      path: `${path}.broken`,
      action: hasOwn(raw, "broken") ? "out-of-grammar-defaulted" : "missing-field-default",
      rule: "12-save.md §7.4; R-23.26",
      from: raw["broken"],
      to: false,
    });
  }

  let spent: Record<string, unknown>;
  const spentRaw = raw["spent"];
  if (isRecord(spentRaw)) {
    const entries: [string, unknown][] = SPENT_DECLARED.map((key) => [
      key,
      repairNumericField(`${path}.spent`, spentRaw, key, openCount("R-23.7"), repairs),
    ]);
    collectUnknownKeys(spentRaw, SPENT_DECLARED, entries);
    spent = Object.fromEntries(entries);
  } else {
    repairs.push({
      path: `${path}.spent`,
      action: "missing-domain-default",
      rule: `12-save.md §7.4; R-23.7`,
      from: spentRaw,
      to: { ember_shard: 0, aether_core: 0, gold: 0 },
    });
    spent = { ember_shard: 0, aether_core: 0, gold: 0 };
  }

  const entries: [string, unknown][] = [
    ["uid", uid],
    ["baseId", RENAMED_BASE_IDS[storedBaseId] ?? storedBaseId],
    ["rarity", rarity],
    ["upgradeLevel", upgradeLevel],
    ["affixes", affixes],
    ["spent", spent],
    ["rerolls", rerolls],
    ["attempts", attempts],
    ["awakening", awakening],
    ["broken", broken],
  ];
  collectUnknownKeys(raw, ITEM_DECLARED, entries);
  return Object.fromEntries(entries) as unknown as ItemRecord;
}

/** Whether the running content knows an item's base and every affix (§16.3's first bullet). */
function itemIdsResolve(item: ItemRecord): boolean {
  return (
    baseItemById(item.baseId) !== undefined &&
    item.affixes.every((affix) => affixById(affix.affixId) !== undefined)
  );
}

function buildInventoryDoc(raw: Record<string, unknown>, repairs: SaveRepair[]): InventoryDoc {
  // — items and the quarantine list —
  const itemsRaw = raw["items"];
  const quarantinedRaw = raw["quarantined"];
  const listOf = (value: unknown, key: string): unknown[] => {
    if (Array.isArray(value)) return value;
    repairs.push({
      path: `inventory.${key}`,
      action: hasOwn(raw, key) ? "out-of-grammar-defaulted" : "missing-field-default",
      rule: `12-save.md §7.4; ${INVENTORY_RULE}`,
      from: value,
      to: [],
    });
    return [];
  };
  const seenUids: number[] = [];
  const claim = (item: ItemRecord, path: string): boolean => {
    if (seenUids.includes(item.uid)) {
      dropEntry(path, item, "uids are unique across items and quarantined", repairs);
      return false;
    }
    seenUids.push(item.uid);
    return true;
  };

  const items: ItemRecord[] = [];
  const quarantined: ItemRecord[] = [];
  listOf(quarantinedRaw, "quarantined").forEach((entry, i) => {
    const path = `inventory.quarantined[${i}]`;
    const item = buildItemRecord(entry, path, repairs);
    if (item !== null && claim(item, path)) quarantined.push(item);
  });
  const newlyQuarantined: ItemRecord[] = [];
  listOf(itemsRaw, "items").forEach((entry, i) => {
    const path = `inventory.items[${i}]`;
    const item = buildItemRecord(entry, path, repairs);
    if (item === null || !claim(item, path)) return;
    if (itemIdsResolve(item)) {
      items.push(item);
    } else {
      repairs.push({
        path,
        action: "entry-quarantined",
        rule: `${INVENTORY_RULE} (content removal never deletes an item silently)`,
        from: item.baseId,
        to: "inventory.quarantined",
      });
      newlyQuarantined.push(item);
    }
  });
  if (items.some((item, i) => i > 0 && (items[i - 1] as ItemRecord).uid > item.uid)) {
    items.sort((a, b) => a.uid - b.uid);
    repairs.push({
      path: "inventory.items",
      action: "sorted-deduped",
      rule: "12-save.md §16.1 (sorted by uid)",
      from: "unsorted",
      to: "sorted",
    });
  }
  newlyQuarantined.sort((a, b) => a.uid - b.uid);
  quarantined.push(...newlyQuarantined);

  // — nextItemUid: monotone, so past every uid ever held —
  const nextRaw = repairNumericField(
    "inventory",
    raw,
    "nextItemUid",
    {
      int: true,
      min: 1,
      max: Number.MAX_SAFE_INTEGER,
      default: 1,
      rule: "12-save.md §16.1",
    },
    repairs,
  );
  const highestUid = seenUids.reduce((max, uid) => (uid > max ? uid : max), 0);
  let nextItemUid = nextRaw;
  if (nextItemUid <= highestUid) {
    nextItemUid = highestUid + 1;
    repairs.push({
      path: "inventory.nextItemUid",
      action: "derived-recomputed",
      rule: "12-save.md §16.1 (monotone: a uid is never reused)",
      from: nextRaw,
      to: nextItemUid,
    });
  }

  // — equipped: R-23.1 —
  const equippedRaw = raw["equipped"];
  const equippedIn = isRecord(equippedRaw) ? equippedRaw : {};
  if (!isRecord(equippedRaw)) {
    repairs.push({
      path: "inventory.equipped",
      action: hasOwn(raw, "equipped") ? "out-of-grammar-defaulted" : "missing-field-default",
      rule: `12-save.md §7.4; ${INVENTORY_RULE}`,
      from: equippedRaw,
      to: defaultInventory().equipped,
    });
  }
  const equippedUids: number[] = [];
  const equippedEntries: [string, unknown][] = CLASS_IDS.map((classId) => {
    const setRaw = isRecord(equippedIn[classId])
      ? (equippedIn[classId] as Record<string, unknown>)
      : {};
    const setEntries: [string, unknown][] = [];
    for (const slot of GEAR_SLOTS) {
      if (!hasOwn(setRaw, slot)) continue;
      const uid = setRaw[slot];
      const item = items.find((candidate) => candidate.uid === uid);
      if (
        item !== undefined &&
        itemFitsSlot(item, classId, slot) &&
        !equippedUids.includes(item.uid)
      ) {
        equippedUids.push(item.uid);
        setEntries.push([slot, item.uid]);
      } else {
        repairs.push({
          path: `inventory.equipped.${classId}.${slot}`,
          action: "entry-dropped",
          rule: `${INVENTORY_RULE} (an uid that names no item, a wrong-class or wrong-slot item, or an item already equipped is unequipped)`,
          from: uid,
          to: undefined,
        });
      }
    }
    collectUnknownKeys(setRaw, GEAR_SLOTS, setEntries);
    return [classId, Object.fromEntries(setEntries)];
  });
  collectUnknownKeys(equippedIn, CLASS_IDS, equippedEntries);

  // — materials: R-23.8 —
  const materialsRaw = raw["materials"];
  let materials: Record<string, unknown>;
  if (isRecord(materialsRaw)) {
    const entries: [string, unknown][] = MATERIAL_KEYS.map((key) => [
      key,
      repairNumericField(
        "inventory.materials",
        materialsRaw,
        key,
        { int: true, min: 0, max: MATERIAL_STACK_MAX, default: 0, rule: "R-23.8" },
        repairs,
      ),
    ]);
    collectUnknownKeys(materialsRaw, MATERIAL_KEYS, entries);
    materials = Object.fromEntries(entries);
  } else {
    materials = defaultInventory().materials;
    repairs.push({
      path: "inventory.materials",
      action: hasOwn(raw, "materials") ? "missing-domain-default" : "missing-field-default",
      rule: `12-save.md §7.4; R-23.8`,
      from: materialsRaw,
      to: materials,
    });
  }

  // — mendingSigils: R-23.27 —
  const mendingSigils = repairNumericField(
    "inventory",
    raw,
    "mendingSigils",
    { int: true, min: 0, max: MATERIAL_STACK_MAX, default: 0, rule: "R-23.27" },
    repairs,
  );

  // — wardenSeals, hardenedSeals: R-23.37 —
  const sealRule = { int: true, min: 0, max: MATERIAL_STACK_MAX, default: 0, rule: "R-23.37" };
  const wardenSeals = repairNumericField("inventory", raw, "wardenSeals", sealRule, repairs);
  const hardenedSeals = repairNumericField("inventory", raw, "hardenedSeals", sealRule, repairs);

  // — glyphs, nextGlyphUid, ink: R-23.40, R-23.41 —
  const glyphs = buildGlyphs(raw, items, repairs);
  const nextGlyphRaw = repairNumericField(
    "inventory",
    raw,
    "nextGlyphUid",
    { int: true, min: 1, max: Number.MAX_SAFE_INTEGER, default: 1, rule: "12-save.md §16.1" },
    repairs,
  );
  const highestGlyph = glyphs.reduce((max, glyph) => (glyph.uid > max ? glyph.uid : max), 0);
  let nextGlyphUid = nextGlyphRaw;
  if (nextGlyphUid <= highestGlyph) {
    nextGlyphUid = highestGlyph + 1;
    repairs.push({
      path: "inventory.nextGlyphUid",
      action: "derived-recomputed",
      rule: "12-save.md §16.1 (monotone: a uid is never reused)",
      from: nextGlyphRaw,
      to: nextGlyphUid,
    });
  }
  const ink = repairNumericField(
    "inventory",
    raw,
    "ink",
    { int: true, min: 0, max: MATERIAL_STACK_MAX, default: 0, rule: "R-23.41" },
    repairs,
  );

  const entries: [string, unknown][] = [
    ["nextItemUid", nextItemUid],
    ["items", items],
    ["equipped", Object.fromEntries(equippedEntries)],
    ["materials", materials],
    ["mendingSigils", mendingSigils],
    ["wardenSeals", wardenSeals],
    ["hardenedSeals", hardenedSeals],
    ["nextGlyphUid", nextGlyphUid],
    ["glyphs", glyphs],
    ["ink", ink],
    ["mastery", buildMastery(raw, repairs)],
    ["quarantined", quarantined],
  ];
  collectUnknownKeys(raw, INVENTORY_DECLARED, entries);
  return Object.fromEntries(entries) as unknown as InventoryDoc;
}

/**
 * R-23.40, R-23.41 — the glyph list: an entry with no honest uid or trait is dropped; the level and
 * the reroll count are clamped; a socket reference that names no weapon held in `items`, or one
 * past that weapon's socket count (in uid order), is set loose. Sorted by uid, uids unique.
 */
function buildGlyphs(
  raw: Record<string, unknown>,
  items: readonly ItemRecord[],
  repairs: SaveRepair[],
): GlyphRecord[] {
  const listRaw = raw["glyphs"];
  if (!Array.isArray(listRaw)) {
    repairs.push({
      path: "inventory.glyphs",
      action: hasOwn(raw, "glyphs") ? "out-of-grammar-defaulted" : "missing-field-default",
      rule: "12-save.md §7.4; R-23.40",
      from: listRaw,
      to: [],
    });
    return [];
  }
  const out: GlyphRecord[] = [];
  const storedSocket = new Map<number, unknown>();
  listRaw.forEach((entry: unknown, i) => {
    const path = `inventory.glyphs[${i}]`;
    if (!isRecord(entry)) return dropEntry(path, entry, "a glyph is an object", repairs);
    const uid = entry["uid"];
    if (typeof uid !== "number" || !Number.isSafeInteger(uid) || uid < 1 || storedSocket.has(uid)) {
      return dropEntry(path, entry, "uid is a unique int ≥ 1", repairs);
    }
    const trait = entry["trait"];
    const sub = entry["sub"];
    if (
      typeof trait !== "string" ||
      typeof sub !== "string" ||
      !isGlyphMainTrait(trait) ||
      !isGlyphTrait(sub) ||
      trait === sub
    ) {
      return dropEntry(path, entry, "trait and sub are two different R-23.40 traits", repairs);
    }
    const level = repairNumericField(
      path,
      entry,
      "level",
      { int: true, min: 1, max: GLYPH_LEVEL_MAX, default: 1, rule: "R-23.40" },
      repairs,
    );
    const rerolls = repairNumericField(path, entry, "rerolls", openCount("R-23.41"), repairs);
    const socketRaw = entry["socketedIn"];
    storedSocket.set(uid, socketRaw);
    const entries: [string, unknown][] = [
      ["uid", uid],
      ["trait", trait],
      ["level", level],
      ["sub", sub],
      ["rerolls", rerolls],
      ["socketedIn", typeof socketRaw === "number" ? socketRaw : null],
    ];
    collectUnknownKeys(entry, GLYPH_DECLARED, entries);
    out.push(Object.fromEntries(entries) as unknown as GlyphRecord);
    return null;
  });
  if (out.some((glyph, i) => i > 0 && glyph.uid < (out[i - 1] as GlyphRecord).uid)) {
    out.sort((a, b) => a.uid - b.uid);
    repairs.push({
      path: "inventory.glyphs",
      action: "sorted-deduped",
      rule: "12-save.md §16.1 (sorted by uid)",
      from: "unsorted",
      to: "sorted",
    });
  }
  const used = new Map<number, number>();
  out.forEach((glyph, i) => {
    const from = storedSocket.get(glyph.uid);
    const item = items.find((candidate) => candidate.uid === glyph.socketedIn);
    const signature = signatureTraitById(glyph.trait);
    const isWeapon =
      item !== undefined &&
      baseItemById(item.baseId)?.slot === "weapon" &&
      (signature === undefined || signature.baseId === item.baseId);
    const count = isWeapon ? (used.get(item.uid) ?? 0) : 0;
    if (isWeapon && count < glyphSocketsOf(item.awakening)) {
      used.set(item.uid, count + 1);
      return;
    }
    if (from === null) return;
    glyph.socketedIn = null;
    repairs.push({
      path: `inventory.glyphs[${i}].socketedIn`,
      action: "out-of-grammar-defaulted",
      rule: "R-23.40, R-23.43 (a glyph sits in a free socket of a held weapon it fits, or is loose)",
      from,
      to: null,
    });
  });
  return out;
}

/**
 * R-23.43 — the mastery map: weapon base id → victories. A key that names no weapon base is
 * dropped; a count is clamped to an int ≥ 0.
 */
function buildMastery(raw: Record<string, unknown>, repairs: SaveRepair[]): Record<string, number> {
  const mapRaw = raw["mastery"];
  if (!isRecord(mapRaw)) {
    repairs.push({
      path: "inventory.mastery",
      action: hasOwn(raw, "mastery") ? "out-of-grammar-defaulted" : "missing-field-default",
      rule: "12-save.md §7.4; R-23.43",
      from: mapRaw,
      to: {},
    });
    return {};
  }
  const entries: [string, number][] = [];
  for (const [baseId, count] of Object.entries(mapRaw)) {
    if (baseItemById(baseId)?.slot !== "weapon") {
      dropEntry(`inventory.mastery.${baseId}`, count, "a key is a weapon base id", repairs);
      continue;
    }
    entries.push([
      baseId,
      repairNumericField("inventory.mastery", mapRaw, baseId, openCount("R-23.43"), repairs),
    ]);
  }
  return Object.fromEntries(entries);
}

/** D9 validator (sub-domain): missing/wrong-typed domain → default (§7.4). */
export function validateInventoryDoc(raw: unknown): SaveValidationOutcome<InventoryDoc> {
  return guard("inventory", (repairs) => {
    if (!isRecord(raw)) {
      repairs.push({
        path: "inventory",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw,
        to: defaultInventory(),
      });
      return defaultInventory();
    }
    return buildInventoryDoc(raw, repairs);
  });
}

/* ------------------------------------------------------------------ *
 * D10 — skillTrees (§16.1, §16.3; R-22.13, R-22.14, R-22.21, R-22.4) *
 * ------------------------------------------------------------------ */

const SKILL_TREES_DECLARED = ["byClass"] as const;
const TREE_ENTRY_DECLARED = ["allocated", "essenceSpent"] as const;
const SKILL_TREES_RULE = "12-save.md §16.3 (R-22.13, R-22.14, R-22.21, R-22.4)";

/** Why a class's allocation is not a legal holding, or `null` when it is (R-22.13, R-22.21). */
function treeAllocationFault(classId: string, allocated: unknown): string | null {
  const tree = treeByClass(classId);
  if (tree === undefined) return "the class has no tree";
  if (!isRecord(allocated)) return "allocated maps node ids to ranks";
  return allocationFault(tree, allocated as Record<string, number>);
}

/**
 * D10 out of raw data. A class whose allocation is illegal is reset as R-22.4 resets it and its
 * whole `essenceSpent` is returned in `refund`, for the caller to add to D1; repair never
 * re-derives a price.
 */
function buildSkillTreesDoc(
  raw: Record<string, unknown>,
  repairs: SaveRepair[],
): { doc: SkillTreesDoc; refund: number } {
  const defaults = defaultSkillTrees();
  const rawByClass = raw["byClass"];
  if (!isRecord(rawByClass)) {
    repairs.push({
      path: "skillTrees.byClass",
      action: "missing-domain-default",
      rule: `12-save.md §7.4; ${SKILL_TREES_RULE}`,
      from: rawByClass,
      to: defaults.byClass,
    });
    return { doc: defaults, refund: 0 };
  }
  let refund = 0;
  const byClass: [string, unknown][] = [];
  for (const classId of CLASS_IDS) {
    const path = `skillTrees.byClass.${classId}`;
    const rawEntry = rawByClass[classId];
    if (!isRecord(rawEntry)) {
      repairs.push({
        path,
        action: "missing-domain-default",
        rule: `12-save.md §7.4; ${SKILL_TREES_RULE}`,
        from: rawEntry,
        to: defaults.byClass[classId],
      });
      byClass.push([classId, defaults.byClass[classId]]);
      continue;
    }
    const essenceSpent = repairNumericField(
      path,
      rawEntry,
      "essenceSpent",
      { int: true, min: 0, max: Number.POSITIVE_INFINITY, default: 0, rule: SKILL_TREES_RULE },
      repairs,
    );
    const allocated = rawEntry["allocated"];
    const fault =
      treeAllocationFault(classId, allocated) ??
      (essenceSpent > 0 && Object.keys(allocated as object).length === 0
        ? "Essence is spent only on allocated nodes"
        : null);
    const entries: [string, unknown][] = [];
    if (fault !== null) {
      repairs.push({
        path,
        action: "out-of-grammar-defaulted",
        rule: `${SKILL_TREES_RULE}; ${fault}; the tree is reset and its essenceSpent refunded`,
        from: { allocated, essenceSpent },
        to: { allocated: {}, essenceSpent: 0 },
      });
      refund += essenceSpent;
      entries.push(["allocated", {}], ["essenceSpent", 0]);
    } else {
      const held = allocated as Record<string, number>;
      const sorted = sortedAllocation(held);
      if (Object.keys(sorted).some((id, i) => id !== Object.keys(held)[i])) {
        repairs.push({
          path: `${path}.allocated`,
          action: "sorted-deduped",
          rule: `${SKILL_TREES_RULE}; allocated's keys are sorted ascending`,
          from: held,
          to: sorted,
        });
      }
      entries.push(["allocated", sorted], ["essenceSpent", essenceSpent]);
    }
    collectUnknownKeys(rawEntry, TREE_ENTRY_DECLARED, entries);
    byClass.push([classId, Object.fromEntries(entries)]);
  }
  collectUnknownKeys(rawByClass, CLASS_IDS, byClass);
  const entries: [string, unknown][] = [["byClass", Object.fromEntries(byClass)]];
  collectUnknownKeys(raw, SKILL_TREES_DECLARED, entries);
  return { doc: Object.fromEntries(entries) as unknown as SkillTreesDoc, refund };
}

/* ------------------------------------------------------------------ *
 * D3 — unlocks (§2.3, 12-save.md; R-15.7; §5.4 rows 551-552)    *
 * ------------------------------------------------------------------ */

const UNLOCKS_DECLARED = ["ownedCreatureIds"] as const;

function buildUnlocksDoc(raw: Record<string, unknown>, repairs: SaveRepair[]): UnlocksDoc {
  const defaultIds = defaultProfile().unlocks.ownedCreatureIds;
  let kept: string[];
  if (!hasOwn(raw, "ownedCreatureIds")) {
    repairs.push({
      path: "unlocks.ownedCreatureIds",
      action: "missing-field-default",
      rule: "12-save.md §7.4; 12-save.md §2.3",
      from: undefined,
      to: defaultIds,
    });
    kept = [...defaultIds];
  } else {
    const value = raw["ownedCreatureIds"];
    if (!Array.isArray(value)) {
      repairs.push({
        path: "unlocks.ownedCreatureIds",
        action: "out-of-grammar-defaulted",
        rule: "12-save.md §7.3; 12-save.md §2.3",
        from: value,
        to: defaultIds,
      });
      kept = [...defaultIds];
    } else {
      kept = [];
      value.forEach((element, index) => {
        if (typeof element === "string" && element.length > 0) kept.push(element);
        else
          repairs.push({
            path: `unlocks.ownedCreatureIds[${index}]`,
            action: "entry-dropped",
            rule: "12-save.md §7.3 (F3, per-entry repair; 12-save.md §2.3 string ids)",
            from: element,
            to: undefined,
          });
      });
      // §5.4: "unlocks.ownedCreatureIds sorted, unique | sort + dedupe".
      // Default Array.prototype.sort is the UTF-16 code-unit order — locale-
      // and insertion-order independent, so the repair itself is deterministic
      // (AGENTS §4's sort caution is about sim gameplay results; this sort is
      // the invariant the doc mandates "sorted, unique").
      const sorted = [...kept].sort();
      const deduped: string[] = [];
      for (const id of sorted) if (!deduped.includes(id)) deduped.push(id);
      if (!arraysEqual(kept, deduped)) {
        repairs.push({
          path: "unlocks.ownedCreatureIds",
          action: "sorted-deduped",
          rule: "12-save.md §5.4",
          from: kept,
          to: deduped,
        });
      }
      kept = deduped;
    }
  }
  // §5.4: starter never revocable — "add it".
  if (!kept.includes(STARTER_CREATURE_ID)) {
    kept = [...kept, STARTER_CREATURE_ID].sort();
    repairs.push({
      path: "unlocks.ownedCreatureIds",
      action: "starter-restored",
      rule: "12-save.md §5.4 (R-15.7, 05 §10.6)",
      from: undefined,
      to: kept,
    });
  }
  const entries: [string, unknown][] = [["ownedCreatureIds", kept]];
  collectUnknownKeys(raw, UNLOCKS_DECLARED, entries);
  return Object.fromEntries(entries) as unknown as UnlocksDoc;
}

/** D3 validator (sub-domain): missing/wrong-typed domain → default (§7.4). */
export function validateUnlocksDoc(raw: unknown): SaveValidationOutcome<UnlocksDoc> {
  return guard("unlocks", (repairs) => {
    if (!isRecord(raw)) {
      repairs.push({
        path: "unlocks",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw,
        to: defaultProfile().unlocks,
      });
      return defaultProfile().unlocks;
    }
    return buildUnlocksDoc(raw, repairs);
  });
}

/* ------------------------------------------------------------------ *
 * D4 — statistics (§2.4, 12-save.md; R-15.1; 05 §11.1)         *
 * ------------------------------------------------------------------ */

/**
 * The nine names are `StatisticsDoc`'s keys — the single source (module
 * header; R-15.1 `01-core-rules.md`; 05 §11.1
 * `05-progression-meta.md`). `Record<keyof StatisticsDoc, …>` below
 * makes the grammar table exhaustively equal to the type at compile time
 * (missing or extra name = type error), and `STATISTICS_DECLARED` is derived
 * from that table's own keys, so there is exactly one literal spelling of the
 * nine names in this module. int/float spellings follow the §2.4 table rows
 * (`12-save.md`): the two time fields are float ≥ 0, the seven
 * counters int ≥ 0. The cross-domain rows (`creaturesUnlocked`,
 * `stagesCompleted`) are recomputed by `validateProfileDoc` from D3/D5 (§5.4
 * /) — the single-domain validator enforces per-field grammar and
 * leaves both counters as-found; they stay in the field list here.
 */
const STATISTICS_RULES: Record<keyof StatisticsDoc, Omit<NumericFieldRule, "default">> = {
  totalRuns: { int: true, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  totalKills: { int: true, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  bossesDefeated: { int: true, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  stagesCompleted: { int: true, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  creaturesUnlocked: { int: true, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  totalPlaytimeS: { int: false, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  bestSurvivalTimeS: { int: false, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1" },
  bestRunScore: { int: true, min: 0, max: Number.POSITIVE_INFINITY, rule: "R-15.1, R-1.13" },
  totalEssenceEarned: {
    int: true,
    min: 0,
    max: Number.POSITIVE_INFINITY,
    rule: "R-15.1",
    floorFraction: true,
  },
};

/** The nine names, derived from the table above — one spelling, zero drift. */
const STATISTICS_DECLARED = Object.keys(STATISTICS_RULES) as readonly (keyof StatisticsDoc)[];

function buildStatisticsDoc(
  raw: Record<string, unknown>,
  defaults: StatisticsDoc,
  repairs: SaveRepair[],
): Record<string, unknown> {
  const entries: [string, unknown][] = [];
  for (const key of STATISTICS_DECLARED) {
    const grammar = STATISTICS_RULES[key];
    entries.push([
      key,
      repairNumericField("statistics", raw, key, { ...grammar, default: defaults[key] }, repairs),
    ]);
  }
  collectUnknownKeys(raw, STATISTICS_DECLARED, entries);
  return Object.fromEntries(entries);
}

/**
 * D4 validator (sub-domain): per-field grammar only; the §5.4 derived
 * counters need D3/D5 and run in `validateProfileDoc`.
 */
export function validateStatisticsDoc(raw: unknown): SaveValidationOutcome<StatisticsDoc> {
  return guard("statistics", (repairs) => {
    if (!isRecord(raw)) {
      repairs.push({
        path: "statistics",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw,
        to: defaultProfile().statistics,
      });
      return defaultProfile().statistics;
    }
    return buildStatisticsDoc(
      raw,
      defaultProfile().statistics,
      repairs,
    ) as unknown as StatisticsDoc;
  });
}

/* ------------------------------------------------------------------ *
 * D5 — progress (§2.5, 12-save.md)                            *
 * ------------------------------------------------------------------ */

const PROGRESS_DECLARED = ["stages"] as const;

function buildProgressDoc(raw: Record<string, unknown>, repairs: SaveRepair[]): ProgressDoc {
  const stagesValue = hasOwn(raw, "stages") ? raw["stages"] : undefined;
  let stagesRaw: Record<string, unknown>;
  if (isRecord(stagesValue)) {
    stagesRaw = stagesValue;
  } else {
    repairs.push({
      path: "progress.stages",
      action: hasOwn(raw, "stages") ? "missing-domain-default" : "missing-field-default",
      rule: "12-save.md §7.4; 12-save.md §2.5",
      from: stagesValue,
      to: {},
    });
    stagesRaw = {};
  }
  const stageEntries: [string, unknown][] = [];
  for (const [stageId, entry] of Object.entries(stagesRaw)) {
    if (!isRecord(entry) || typeof entry["completed"] !== "boolean") {
      // An entry outside the declared shape
      // (`Record<StageId, { completed: boolean; firstCompletedAt?: number }>`,
      // 12-save.md) has no declared per-entry default to repair INTO;
      // keeping it would propagate an ungrammatical value, so the entry is
      // removed — an F3 repair whose removal is logged, never silent
      // (12-save.md), and stagesCompleted recomputes from what remains
      // ("repairs the counter from the set, never the reverse", 12-save.md).
      repairs.push({
        path: `progress.stages.${stageId}`,
        action: "entry-dropped",
        rule: "12-save.md §7.3 (logged); 12-save.md §2.5",
        from: entry,
        to: undefined,
      });
      continue;
    }
    const entryEntries: [string, unknown][] = [["completed", entry["completed"]]];
    if (hasOwn(entry, "firstCompletedAt")) {
      const stamp = entry["firstCompletedAt"];
      if (typeof stamp === "number" && Number.isFinite(stamp) && stamp >= 0) {
        entryEntries.push(["firstCompletedAt", stamp]);
      } else {
        repairs.push({
          path: `progress.stages.${stageId}.firstCompletedAt`,
          action: "out-of-grammar-defaulted",
          rule: "12-save.md §7.4 (the optional key's default is absent)",
          from: stamp,
          to: undefined,
        });
      }
    }
    stageEntries.push([stageId, Object.fromEntries(entryEntries)]);
  }
  const entries: [string, unknown][] = [["stages", Object.fromEntries(stageEntries)]];
  collectUnknownKeys(raw, PROGRESS_DECLARED, entries);
  return Object.fromEntries(entries) as unknown as ProgressDoc;
}

/** D5 validator (sub-domain): missing/wrong-typed domain → default (§7.4). */
export function validateProgressDoc(raw: unknown): SaveValidationOutcome<ProgressDoc> {
  return guard("progress", (repairs) => {
    if (!isRecord(raw)) {
      repairs.push({
        path: "progress",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw,
        to: defaultProfile().progress,
      });
      return defaultProfile().progress;
    }
    return buildProgressDoc(raw, repairs);
  });
}

/* ------------------------------------------------------------------ *
 * D7 — achievements (§2.7, 12-save.md)                        *
 * ------------------------------------------------------------------ */

/**
 * D7's declared key set — EMPTY, by declaration: "reserved and empty … A
 * non-empty D7 in MVP is a defect, not a feature". Spelled as a
 * const (not omitted) so the exported `PROFILE_DOMAINS_DECLARED` table below
 * is exhaustive over `ProfileDoc` and D7's emptiness is a stated fact rather
 * than an absence a reader has to infer.
 */
const ACHIEVEMENTS_DECLARED: readonly string[] = [];

/**
 * D7 validator — every key it carries is an unknown field by definition:
 * ignored on read and preserved verbatim (§7.4), dropped only by the
 * write path. Deleting them here would be the read side doing the
 * write side's job with no authorization.
 */
export function validateAchievementsDoc(raw: unknown): SaveValidationOutcome<AchievementsDoc> {
  return guard("achievements", (repairs) => {
    if (!isRecord(raw)) {
      repairs.push({
        path: "achievements",
        action: "missing-domain-default",
        rule: "12-save.md §7.4; 12-save.md §2.7",
        from: raw,
        to: {},
      });
      return {} as AchievementsDoc;
    }
    return buildAchievementsDoc(raw);
  });
}

/** Verbatim own-key copy — every D7 key is an unknown field (see the validator's header). */
function buildAchievementsDoc(raw: Record<string, unknown>): AchievementsDoc {
  return Object.fromEntries(Object.entries(raw)) as AchievementsDoc;
}

/* ------------------------------------------------------------------ *
 * D6 — settings (§2.6 / §5.2, 12-save.md)            *
 * ------------------------------------------------------------------ */

/**
 * D6's declared key set — exported for the same reason as
 * `PROFILE_DOMAINS_DECLARED`/`PROFILE_DECLARED` (the gate's field-equality
 * comparison is schema-driven, `15-roadmap.md`) and used here by
 * `collectUnknownKeys`, so the settings list has exactly one spelling.
 */
export const SETTINGS_DECLARED = [
  "camSensitivity",
  "difficulty",
  "reduceMotion",
  "locale",
  "highContrastHud",
  "masterVolume",
  "musicVolume",
  "sfxVolume",
  "audioMuted",
  "shakeIntensity",
  "bloom",
  "damageNumbers",
  "cameraDistance",
] as const;

const LOCALE_VALUES: readonly UiLocale[] = ["en-US", "zh-Hant-TW"];

/** The rule a repaired `locale` or `highContrastHud` names. */
const UI_SETTINGS_RULE = "12-save.md §5.2 (UI v2 settings); 12-save.md §7.4";

/** The rule a repaired look-and-feel setting names. */
const LOOK_SETTINGS_RULE =
  "12-save.md §5.2 (look-and-feel settings, R-28.15, R-29.14, R-24.16, R-4.14); 12-save.md §7.4";

/** The rule a repaired audio setting names. */
const AUDIO_SETTINGS_RULE = "12-save.md §5.2 (audio settings, R-31.2); 12-save.md §7.4";

/**
 * D6 validator — a WHOLE-RECORD validator (the settings payload stands alone,
 * `12-save.md`): a non-object payload is structural, "treat as F2"
 * (`12-save.md` §7.4), and a missing record is F1's `defaultSettings()` — the
 * loader's, not a field repair. The clamped `[0.1, 5.0]` bound and the
 * enum→default rule are §7.4's own worked cases (R-4.2,
 * R-11.5, R-14.11).
 */
export function validateSettingsDoc(raw: unknown): SaveValidationOutcome<SettingsDoc> {
  if (!isRecord(raw)) return rejectWholeRecord("settings", raw);
  return guard("settings", (repairs) => {
    const defaults = defaultSettings();
    const camSensitivity = repairNumericField(
      "settings",
      raw,
      "camSensitivity",
      {
        int: false,
        min: 0.1,
        max: 5.0,
        default: defaults.camSensitivity,
        rule: "12-save.md §2.6 (R-4.2); 12-save.md §7.4",
      },
      repairs,
    );
    let difficulty = defaults.difficulty;
    if (!hasOwn(raw, "difficulty")) {
      repairs.push({
        path: "settings.difficulty",
        action: "missing-field-default",
        rule: "12-save.md §7.4; 12-save.md §2.6",
        from: undefined,
        to: defaults.difficulty,
      });
    } else {
      const value = raw["difficulty"];
      if (typeof value === "string" && (DIFFICULTY_VALUES as readonly string[]).includes(value)) {
        difficulty = value as Difficulty;
      } else {
        repairs.push({
          path: "settings.difficulty",
          action: "enum-defaulted",
          rule: '12-save.md §7.4 (the doc\'s own case: `difficulty: "nightmare"` → "normal")',
          from: value,
          to: defaults.difficulty,
        });
        difficulty = defaults.difficulty;
      }
    }
    let reduceMotion = defaults.reduceMotion;
    if (!hasOwn(raw, "reduceMotion")) {
      repairs.push({
        path: "settings.reduceMotion",
        action: "missing-field-default",
        rule: "12-save.md §7.4; 12-save.md §2.6",
        from: undefined,
        to: defaults.reduceMotion,
      });
    } else if (typeof raw["reduceMotion"] === "boolean") {
      reduceMotion = raw["reduceMotion"];
    } else {
      repairs.push({
        path: "settings.reduceMotion",
        action: "out-of-grammar-defaulted",
        rule: "12-save.md §7.3; 12-save.md §2.6",
        from: raw["reduceMotion"],
        to: defaults.reduceMotion,
      });
      reduceMotion = defaults.reduceMotion;
    }
    let locale = defaults.locale;
    if (!hasOwn(raw, "locale")) {
      repairs.push({
        path: "settings.locale",
        action: "missing-field-default",
        rule: UI_SETTINGS_RULE,
        from: undefined,
        to: defaults.locale,
      });
    } else if (
      typeof raw["locale"] === "string" &&
      (LOCALE_VALUES as readonly string[]).includes(raw["locale"])
    ) {
      locale = raw["locale"] as UiLocale;
    } else {
      repairs.push({
        path: "settings.locale",
        action: "enum-defaulted",
        rule: UI_SETTINGS_RULE,
        from: raw["locale"],
        to: defaults.locale,
      });
    }
    let highContrastHud = defaults.highContrastHud;
    if (!hasOwn(raw, "highContrastHud")) {
      repairs.push({
        path: "settings.highContrastHud",
        action: "missing-field-default",
        rule: UI_SETTINGS_RULE,
        from: undefined,
        to: defaults.highContrastHud,
      });
    } else if (typeof raw["highContrastHud"] === "boolean") {
      highContrastHud = raw["highContrastHud"];
    } else {
      repairs.push({
        path: "settings.highContrastHud",
        action: "out-of-grammar-defaulted",
        rule: UI_SETTINGS_RULE,
        from: raw["highContrastHud"],
        to: defaults.highContrastHud,
      });
    }
    const volume = (key: "masterVolume" | "musicVolume" | "sfxVolume"): number =>
      repairNumericField(
        "settings",
        raw,
        key,
        { int: false, min: 0, max: 1, default: defaults[key], rule: AUDIO_SETTINGS_RULE },
        repairs,
      );
    const masterVolume = volume("masterVolume");
    const musicVolume = volume("musicVolume");
    const sfxVolume = volume("sfxVolume");
    let audioMuted = defaults.audioMuted;
    if (!hasOwn(raw, "audioMuted")) {
      repairs.push({
        path: "settings.audioMuted",
        action: "missing-field-default",
        rule: AUDIO_SETTINGS_RULE,
        from: undefined,
        to: defaults.audioMuted,
      });
    } else if (typeof raw["audioMuted"] === "boolean") {
      audioMuted = raw["audioMuted"];
    } else {
      repairs.push({
        path: "settings.audioMuted",
        action: "out-of-grammar-defaulted",
        rule: AUDIO_SETTINGS_RULE,
        from: raw["audioMuted"],
        to: defaults.audioMuted,
      });
    }
    // A record from before `shakeIntensity` existed held shake-off as `reduceMotion: true`
    // (`08` §11.1); it loads with shake Off, as that build showed it.
    const legacyShakeOff = !hasOwn(raw, "shakeIntensity") && reduceMotion;
    const snapLook = (
      key: "shakeIntensity" | "cameraDistance",
      value: number,
      snap: (value: number) => number,
    ): number => {
      const snapped = snap(value);
      if (snapped !== value) {
        repairs.push({
          path: `settings.${key}`,
          action: "out-of-range-clamped",
          rule: LOOK_SETTINGS_RULE,
          from: value,
          to: snapped,
        });
      }
      return snapped;
    };
    const shakeIntensity = snapLook(
      "shakeIntensity",
      repairNumericField(
        "settings",
        raw,
        "shakeIntensity",
        {
          int: false,
          min: 0,
          max: 1,
          default: legacyShakeOff ? 0 : defaults.shakeIntensity,
          rule: LOOK_SETTINGS_RULE,
        },
        repairs,
      ),
      clampShakeIntensity,
    );
    const cameraDistance = snapLook(
      "cameraDistance",
      repairNumericField(
        "settings",
        raw,
        "cameraDistance",
        {
          int: false,
          min: 0.8,
          max: 1.25,
          default: defaults.cameraDistance,
          rule: LOOK_SETTINGS_RULE,
        },
        repairs,
      ),
      clampCameraDistance,
    );
    // Optional and additive: a record without it is legal (not a repair); a wrong-typed one is dropped.
    const rawSeen = raw["armorySeenUid"];
    const armorySeenUid =
      typeof rawSeen === "number" && Number.isSafeInteger(rawSeen) && rawSeen >= -1
        ? rawSeen
        : undefined;
    if (hasOwn(raw, "armorySeenUid") && armorySeenUid === undefined) {
      repairs.push({
        path: "settings.armorySeenUid",
        action: "out-of-grammar-defaulted",
        rule: UI_SETTINGS_RULE,
        from: rawSeen,
        to: undefined,
      });
    }
    // D-666: optional and additive, like `armorySeenUid`; a wrong-typed value is dropped (default).
    const optionalFlag = (key: "threatMarkers" | "lowHealthWarning"): boolean | undefined => {
      if (!hasOwn(raw, key)) return undefined;
      const value = raw[key];
      if (typeof value === "boolean") return value;
      repairs.push({
        path: `settings.${key}`,
        action: "out-of-grammar-defaulted",
        rule: LOOK_SETTINGS_RULE,
        from: value,
        to: undefined,
      });
      return undefined;
    };
    const threatMarkers = optionalFlag("threatMarkers");
    const lowHealthWarning = optionalFlag("lowHealthWarning");
    const graphicsQuality = hasOwn(raw, "graphicsQuality")
      ? parseGraphicsQuality(raw["graphicsQuality"])
      : undefined;
    if (hasOwn(raw, "graphicsQuality") && graphicsQuality === null) {
      repairs.push({
        path: "settings.graphicsQuality",
        action: "out-of-grammar-defaulted",
        rule: LOOK_SETTINGS_RULE,
        from: raw["graphicsQuality"],
        to: undefined,
      });
    }
    // D-667: optional and additive; keep the well-formed ids, sorted and unique, capped.
    let bestiarySeen: string[] | undefined;
    if (hasOwn(raw, "bestiarySeen")) {
      const rawSeen = raw["bestiarySeen"];
      const ids = Array.isArray(rawSeen)
        ? [
            ...new Set(
              rawSeen.filter(
                (id): id is string => typeof id === "string" && /^[a-z][a-z0-9_]{0,47}$/.test(id),
              ),
            ),
          ]
            .sort()
            .slice(0, 64)
        : [];
      if (!Array.isArray(rawSeen) || ids.length !== rawSeen.length) {
        repairs.push({
          path: "settings.bestiarySeen",
          action: "out-of-grammar-defaulted",
          rule: LOOK_SETTINGS_RULE,
          from: rawSeen,
          to: ids,
        });
      }
      if (ids.length > 0) bestiarySeen = ids;
    }
    // D-670: optional and additive; keep the bindable, unique, non-default keys of rebindable actions.
    let keyBindings: Record<string, string> | undefined;
    if (hasOwn(raw, "keyBindings")) {
      const rawKeys = raw["keyBindings"];
      const kept = sanitizeKeyOverrides(rawKeys);
      const same =
        typeof rawKeys === "object" &&
        rawKeys !== null &&
        !Array.isArray(rawKeys) &&
        Object.keys(rawKeys).length === Object.keys(kept).length &&
        Object.entries(kept).every(([k, v]) => (rawKeys as Record<string, unknown>)[k] === v);
      if (!same) {
        repairs.push({
          path: "settings.keyBindings",
          action: "out-of-grammar-defaulted",
          rule: LOOK_SETTINGS_RULE,
          from: rawKeys,
          to: kept,
        });
      }
      if (Object.keys(kept).length > 0) keyBindings = kept;
    }
    const flag = (key: "bloom" | "damageNumbers"): boolean => {
      if (!hasOwn(raw, key)) {
        repairs.push({
          path: `settings.${key}`,
          action: "missing-field-default",
          rule: LOOK_SETTINGS_RULE,
          from: undefined,
          to: defaults[key],
        });
        return defaults[key];
      }
      const value = raw[key];
      if (typeof value === "boolean") return value;
      repairs.push({
        path: `settings.${key}`,
        action: "out-of-grammar-defaulted",
        rule: LOOK_SETTINGS_RULE,
        from: value,
        to: defaults[key],
      });
      return defaults[key];
    };
    const bloom = flag("bloom");
    const damageNumbers = flag("damageNumbers");
    const entries: [string, unknown][] = [
      ["camSensitivity", camSensitivity],
      ["difficulty", difficulty],
      ["reduceMotion", reduceMotion],
      ["locale", locale],
      ["highContrastHud", highContrastHud],
      ["masterVolume", masterVolume],
      ["musicVolume", musicVolume],
      ["sfxVolume", sfxVolume],
      ["audioMuted", audioMuted],
      ["shakeIntensity", shakeIntensity],
      ["bloom", bloom],
      ["damageNumbers", damageNumbers],
      ["cameraDistance", cameraDistance],
    ];
    if (bestiarySeen !== undefined) entries.push(["bestiarySeen", bestiarySeen]);
    if (keyBindings !== undefined) entries.push(["keyBindings", keyBindings]);
    if (graphicsQuality !== undefined && graphicsQuality !== null) {
      entries.push(["graphicsQuality", graphicsQuality]);
    }
    if (threatMarkers !== undefined) entries.push(["threatMarkers", threatMarkers]);
    if (lowHealthWarning !== undefined) entries.push(["lowHealthWarning", lowHealthWarning]);
    if (armorySeenUid !== undefined) entries.push(["armorySeenUid", armorySeenUid]);
    // `armorySeenUid` is optional and so not in the declared set; it is written above when valid.
    collectUnknownKeys(
      raw,
      [
        ...SETTINGS_DECLARED,
        "armorySeenUid",
        "bestiarySeen",
        "keyBindings",
        "graphicsQuality",
        "threatMarkers",
        "lowHealthWarning",
      ],
      entries,
    );
    return Object.fromEntries(entries) as unknown as SettingsDoc;
  });
}

/* ------------------------------------------------------------------ *
 * D8 — characters (§5.1; §6.10 per-record repair)          *
 * ------------------------------------------------------------------ */

const CHARACTER_DECLARED = ["bestRunScore", "bestSurvivalTimeS", "runsCompleted", "tier"] as const;

/**
 * D8 validator — per-record, the four-field §5.1 shape (`12-save.md`);
 * the open field-list question lives at `CharacterDoc` in `types.ts` and is not settled here. §6.10 scopes F3 for this store to "repair-with-
 * defaults per field (§7.4): clamp, default, drop" and "a bad character
 * record does not take the account with it" : this validator
 * repairs field-by-field and rejects only a structurally-not-a-record
 * payload (§7.4 class), leaving the loader to choose `defaultCharacter()`
 * or drop for that one character. The cross-record rows — `runsCompleted ≤
 * statistics.totalRuns` and the account-bests max — need
 * D4/D8 together and belong to the loader/settle pass, not here.
 */
export function validateCharacterDoc(raw: unknown): SaveValidationOutcome<CharacterDoc> {
  if (!isRecord(raw)) return rejectWholeRecord("character", raw);
  return guard("character", (repairs) => {
    const defaults = defaultCharacter();
    const fieldRule = (
      key: keyof CharacterDoc & string,
      int: boolean,
      rule: string,
    ): Omit<NumericFieldRule, "default"> & { default: number } => ({
      int,
      min: 0,
      max: Number.POSITIVE_INFINITY,
      default: defaults[key],
      rule,
    });
    const entries: [string, unknown][] = [
      [
        "bestRunScore",
        repairNumericField(
          "character",
          raw,
          "bestRunScore",
          fieldRule("bestRunScore", true, "12-save.md §5.1; 12-save.md §5.4"),
          repairs,
        ),
      ],
      [
        "bestSurvivalTimeS",
        repairNumericField(
          "character",
          raw,
          "bestSurvivalTimeS",
          fieldRule("bestSurvivalTimeS", false, "12-save.md §5.1 (float ≥ 0); 12-save.md §5.4"),
          repairs,
        ),
      ],
      [
        "runsCompleted",
        repairNumericField(
          "character",
          raw,
          "runsCompleted",
          fieldRule("runsCompleted", true, "12-save.md §5.1; 12-save.md §5.4"),
          repairs,
        ),
      ],
      [
        "tier",
        repairNumericField(
          "character",
          raw,
          "tier",
          fieldRule("tier", true, "12-save.md §5.1 (E-12.1: no cap declared); 12-save.md §5.4"),
          repairs,
        ),
      ],
    ];
    collectUnknownKeys(raw, CHARACTER_DECLARED, entries);
    return Object.fromEntries(entries) as unknown as CharacterDoc;
  });
}

/* ------------------------------------------------------------------ *
 * The profile payload (D1–D5 + D7 + the idempotency key)              *
 * ------------------------------------------------------------------ */

/**
 * The declared key set of EVERY DOMAIN of `ProfileDoc`, in one exported
 * table — the single spelling the read side keys its unknown-key collection
 * (`collectUnknownKeys`) and the gate suite keys its field-equality
 * comparison off. The roadmap's round-trip gate bans "a newly added field
 * silently skipped" (`15-roadmap.md`), which needs the declared
 * sets to be REACHABLE from the test; kept here, beside the validators that
 * define them, they cannot drift from them.
 *
 * The `Record<Exclude<keyof ProfileDoc, "lastSettledRunId">, …>` annotation
 * makes the table exhaustive at compile time (the `STATISTICS_RULES` pattern
 * above): a domain added to `ProfileDoc` is a type error here, never a field
 * a validator and a test both quietly fail to cover.
 *
 * D7 (`achievements`) declares NO fields — "A non-empty D7 in MVP is a
 * defect, not a feature" (`12-save.md`) — so its set is the empty list,
 * spelled deliberately rather than left out of the table.
 */
export const PROFILE_DOMAINS_DECLARED: Record<
  Exclude<keyof ProfileDoc, "lastSettledRunId">,
  readonly string[]
> = {
  currency: CURRENCY_DECLARED,
  unlocks: UNLOCKS_DECLARED,
  statistics: STATISTICS_DECLARED,
  progress: PROGRESS_DECLARED,
  achievements: ACHIEVEMENTS_DECLARED,
  inventory: INVENTORY_DECLARED,
  skillTrees: SKILL_TREES_DECLARED,
};

/** The declared NON-domain leaves of the profile payload — the idempotency key (§5.1). */
const PROFILE_LEAVES_DECLARED = ["lastSettledRunId"] as const;

/**
 * The domain names, read off the table above. The `as` is the standard
 * `Object.keys` narrowing (the table's own literal keys are exactly this
 * union — and the `Record<…>` annotation above is what makes that true: a
 * missing or misspelled domain is a type error there, so the cast can never
 * paper over a drift).
 */
const PROFILE_DOMAIN_NAMES = Object.keys(PROFILE_DOMAINS_DECLARED) as readonly Exclude<
  keyof ProfileDoc,
  "lastSettledRunId"
>[];

/**
 * The top-level declared key set of a profile payload: every domain of the
 * table above PLUS the idempotency leaf. Derived, never re-literalised, so
 * the table and this list are one fact (two hand-written lists could drift).
 */
export const PROFILE_DECLARED: readonly (keyof ProfileDoc)[] = [
  ...PROFILE_DOMAIN_NAMES,
  ...PROFILE_LEAVES_DECLARED,
];

/** Sub-domain entry used inside a present profile: wrong type = missing domain (§7.4). */
function domainOr<T>(
  raw: unknown,
  path: string,
  fallback: T,
  build: (record: Record<string, unknown>, repairs: SaveRepair[]) => T,
  repairs: SaveRepair[],
): T {
  if (isRecord(raw)) return build(raw, repairs);
  repairs.push({
    path,
    action: "missing-domain-default",
    rule: "12-save.md §7.4",
    from: raw,
    to: fallback,
  });
  return fallback;
}

/**
 * The profile validator — §7.1 steps 5–6 for one `profile` record: all six
 * sub-domains + `lastSettledRunId` ("u32; 0 = no run settled yet",
 * `12-save.md`), then the §5.4 cross-domain invariants that fit inside
 * one ProfileDoc: `creaturesUnlocked` recomputed from D3,
 * `stagesCompleted` recomputed from D5 (`12-save.md` §5.4; direction fixed by §2.5),
 * the starter invariant and sort/dedupe — the latter two
 * inside `buildUnlocksDoc`. Unknown top-level keys survive verbatim (§7.4).
 * The §6.6 id pass runs BEFORE this in the loader, and the
 * cross-record §5.4 rows run with the `characters` store,
 * not here.
 */
export function validateProfileDoc(raw: unknown): SaveValidationOutcome<ProfileDoc> {
  if (!isRecord(raw)) return rejectWholeRecord("profile", raw);
  return guard("profile", (repairs) => {
    const profileDefaults = defaultProfile();
    const currency = domainOr(
      raw["currency"],
      "currency",
      profileDefaults.currency,
      buildCurrencyDoc,
      repairs,
    );
    const unlocks = domainOr(
      raw["unlocks"],
      "unlocks",
      profileDefaults.unlocks,
      buildUnlocksDoc,
      repairs,
    );

    let statistics: Record<string, unknown>;
    if (isRecord(raw["statistics"])) {
      statistics = buildStatisticsDoc(raw["statistics"], profileDefaults.statistics, repairs);
    } else {
      repairs.push({
        path: "statistics",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw["statistics"],
        to: profileDefaults.statistics,
      });
      statistics = { ...profileDefaults.statistics };
    }

    // §5.4's creaturesUnlocked row: "statistics.creaturesUnlocked ==
    // unlocks.ownedCreatureIds.length | recompute creaturesUnlocked from D3".
    const creaturesUnlocked = unlocks.ownedCreatureIds.length;
    if (statistics["creaturesUnlocked"] !== creaturesUnlocked) {
      repairs.push({
        path: "statistics.creaturesUnlocked",
        action: "derived-recomputed",
        rule: "12-save.md §5.4 (05 §11.4)",
        from: statistics["creaturesUnlocked"],
        to: creaturesUnlocked,
      });
      statistics["creaturesUnlocked"] = creaturesUnlocked;
    }

    const progress = domainOr(
      raw["progress"],
      "progress",
      profileDefaults.progress,
      buildProgressDoc,
      repairs,
    );

    // §5.4's stagesCompleted row / §2.5: "the count of entries with completed: true"
    // — repairs the counter from the set, never the reverse.
    const stagesCompleted = Object.values(progress.stages).filter(
      (stage) => stage.completed === true,
    ).length;
    const stagesCompletedNow = statistics["stagesCompleted"];
    if (stagesCompletedNow !== stagesCompleted) {
      repairs.push({
        path: "statistics.stagesCompleted",
        action: "derived-recomputed",
        rule: "12-save.md §5.4; 12-save.md §2.5",
        from: stagesCompletedNow,
        to: stagesCompleted,
      });
      statistics["stagesCompleted"] = stagesCompleted;
    }

    const achievements = domainOr(
      raw["achievements"],
      "achievements",
      profileDefaults.achievements,
      (record) => buildAchievementsDoc(record),
      repairs,
    );

    const inventory = domainOr(
      raw["inventory"],
      "inventory",
      profileDefaults.inventory,
      buildInventoryDoc,
      repairs,
    );

    let skillTrees: SkillTreesDoc;
    if (isRecord(raw["skillTrees"])) {
      const built = buildSkillTreesDoc(raw["skillTrees"], repairs);
      skillTrees = built.doc;
      currency.essenceBalance += built.refund;
    } else {
      repairs.push({
        path: "skillTrees",
        action: "missing-domain-default",
        rule: "12-save.md §7.4",
        from: raw["skillTrees"],
        to: profileDefaults.skillTrees,
      });
      skillTrees = profileDefaults.skillTrees;
    }

    const lastSettledRunId = repairNumericField(
      "profile",
      raw,
      "lastSettledRunId",
      {
        int: true,
        min: 0,
        max: U32_MAX,
        default: profileDefaults.lastSettledRunId,
        rule: "12-save.md §5.1 (u32; §11.1)",
      },
      repairs,
    );

    // The built domains, keyed EXHAUSTIVELY by `keyof ProfileDoc` — a domain
    // added to the type and not built here is a type error, and the emitted
    // key set below is PROFILE_DECLARED itself (never a second hand-written
    // list that can drift from it; 15-roadmap.md).
    const built: Record<keyof ProfileDoc, unknown> = {
      currency,
      unlocks,
      statistics,
      progress,
      achievements,
      inventory,
      skillTrees,
      lastSettledRunId,
    };
    const entries: [string, unknown][] = PROFILE_DECLARED.map((key) => [key, built[key]]);
    collectUnknownKeys(raw, PROFILE_DECLARED, entries);
    return Object.fromEntries(entries) as unknown as ProfileDoc;
  });
}
