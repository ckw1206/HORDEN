/**
 * `content/hazards/validate` — the load-time hazard-content validator (`11` §2,
 * `11` §5.13, `07` §6, `AGENTS.md` §4: *data is validated at load, then trusted*).
 * L1.
 *
 * **Why this file exists, and why it is not optional.** A rule with no check is a
 * rule that will be dropped silently (`AGENTS.md` §3). `07` §6 and `R-2.6` fix
 * several hazard facts that are checkable from the record alone and that nothing
 * else in the tree checks:
 *
 * - `kind` must be one of `R-2.6`'s two MVP kinds, and the record's `element` and
 *   `tickDamage`/`tickIntervalS` must be **the rulebook's values for that kind** —
 *   a `lava` patch authored at Physical damage would silently deal the wrong
 *   element through `R-6.5`'s resistance step.
 * - `07` §6.2 makes both MVP hazards **persistent with no windup**, so
 *   `telegraph.windupS` must be `0`. A non-zero windup on a persistent zone would
 *   make the hazard skip its first ticks, which is a behaviour no rule grants.
 * - `07` §6.3 fixes `appliesTo: "both"` for both MVP hazards.
 * - A degenerate AABB (`min >= max` on any axis) is a volume nothing can ever
 *   intersect, so `R-2.6`'s tick could never fire: dead content, not a hazard.
 * - `R-13.8` makes hazard placement data and gives region 2 exactly **5** `lava`
 *   patches and region 3 exactly **6** `spikes` clusters. The catalogue check
 *   below holds the shipped set to those counts.
 *
 * **Diagnostics are the product** (`AGENTS.md` §4): every failure names the
 * **content file**, the **field** and the **rule ID** it violates. The functions
 * return *all* issues rather than throwing on the first, so one load reports
 * every broken record rather than only the leading one.
 *
 * **This is L1 and imports nothing from `sim`** (`AGENTS.md` §3's downward-only
 * rule): validation is a pure function of the records, so it is callable from a
 * test with no world constructed.
 */

import {
  HAZARD_LAVA_TICK_DAMAGE,
  HAZARD_LAVA_TICK_INTERVAL_S,
  HAZARD_SPIKE_TICK_DAMAGE,
  HAZARD_SPIKE_TICK_INTERVAL_S,
  MAX_ELEVATION_M,
} from "./constants";
import { HAZARD_KINDS, type HazardDef, type HazardKind } from "./types";

/**
 * One content-validation failure (`AGENTS.md` §4's diagnostic shape: file, field,
 * rule, message). Structurally identical to `content/registry/validate`'s
 * `ContentIssue` and `content/bosses/validate`'s `BossContentIssue`, so a
 * cross-module load report is one shape rather than three.
 */
export interface HazardContentIssue {
  /** The authored file the bad record came from. */
  readonly file: string;
  /** The offending field path, e.g. `aabb.maxY`. */
  readonly field: string;
  /** The rule ID the record violates. */
  readonly ruleId: string;
  /** Human-readable explanation, naming the offending value. */
  readonly message: string;
}

/** An authored hazard record paired with the file it came from, for diagnostics. */
export interface HazardSource {
  /** The `content/hazards/**` file the record was authored in. */
  readonly file: string;
  /** The record itself. */
  readonly def: HazardDef;
}

/**
 * `R-2.6`'s per-kind row, as a keyed lookup.
 *
 * A **keyed map, not a `switch` on `kind`**: `10` §9 and
 * `tests/architecture/no-switch` forbid a `switch` or an equality chain on a
 * content `kind` outside its registry, and this file is not a registry. A map
 * `get` is a lookup (`AGENTS.md` §3's intent), and `Map.get` is not iteration, so
 * it introduces no iteration-order dependence (`AGENTS.md` §4).
 */
interface HazardKindRow {
  readonly element: string;
  readonly tickDamage: number;
  readonly tickIntervalS: number;
}

const HAZARD_KIND_ROWS: ReadonlyMap<HazardKind, HazardKindRow> = new Map<HazardKind, HazardKindRow>(
  [
    [
      "lava",
      {
        element: "Fire",
        tickDamage: HAZARD_LAVA_TICK_DAMAGE,
        tickIntervalS: HAZARD_LAVA_TICK_INTERVAL_S,
      },
    ],
    [
      "spikes",
      {
        element: "Physical",
        tickDamage: HAZARD_SPIKE_TICK_DAMAGE,
        tickIntervalS: HAZARD_SPIKE_TICK_INTERVAL_S,
      },
    ],
  ],
);

/**
 * `R-13.8`'s authored hazard counts per region, as a keyed lookup.
 *
 * Used by {@link validateHazardCatalog} to hold the shipped set to the counts the
 * region-to-hazard mapping fixes: region 2 places **5** `lava` patches, region 3
 * places **6** `spikes` clusters, region 1 places none.
 */
const HAZARD_KIND_COUNTS: ReadonlyMap<HazardKind, number> = new Map<HazardKind, number>([
  ["lava", 5],
  ["spikes", 6],
]);

/** Whether `kind` is one of `R-2.6`'s two MVP kinds (`Set.has` is a lookup, not a branch). */
const HAZARD_KIND_SET: ReadonlySet<string> = new Set<string>(HAZARD_KINDS);

/** Whether a value is a finite number, i.e. not `NaN`, not `Infinity`. */
function isFiniteNumber(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Check one hazard record against `R-2.6`, `07` §6 and `R-13.8`.
 *
 * Pushes every failure it finds; it never stops at the first, and it never
 * throws. A record that produces no issue is safe for the sim to trust
 * unconditionally (`11` §2 (11.2.3)).
 *
 * @param source the record and the file it came from, so a diagnostic can name
 *   both (`AGENTS.md` §4).
 * @param issues the accumulator, so a catalogue check reports all records at once.
 */
export function validateHazard(source: HazardSource, issues: HazardContentIssue[]): void {
  const { file, def } = source;
  const at = (field: string): string => `${def.id}.${field}`;

  // `R-2.6` — the kind must be an MVP kind, and the row must exist before
  // anything keyed on it is read.
  if (!HAZARD_KIND_SET.has(def.kind)) {
    issues.push({
      file,
      field: at("kind"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares kind "${def.kind}", which is not one of R-2.6's MVP hazard kinds (${HAZARD_KINDS.join(", ")}) — a kind with no rule and no registered tick module can never be simulated, so this record is dead content rather than a hazard.`,
    });
    // Every check below reads the kind's row, so return rather than cascade a
    // second misleading failure on top of the real one.
    return;
  }

  const row = HAZARD_KIND_ROWS.get(def.kind);
  if (row === undefined) {
    issues.push({
      file,
      field: at("kind"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares kind "${def.kind}" but this validator has no R-2.6 row for it — the kind union and the validator's row table have diverged, which is a defect in content/hazards itself, not in the record.`,
    });
    return;
  }

  // `R-2.6` — the element is the kind's own, and it decides which resistance step
  // of R-6.5 applies. A mismatch is a silent damage change, so it is checked.
  if (def.element !== row.element) {
    issues.push({
      file,
      field: at("element"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" is kind "${def.kind}" but declares element "${def.element}"; R-2.6 fixes ${def.kind} as ${row.element} — a hazard that deals the wrong element resolves defender resistance (R-6.5) against the wrong row, so the damage it deals is not the damage the rulebook specifies.`,
    });
  }

  // `R-2.6` — the tick numbers are the rulebook's, not authorable per record.
  if (def.tickDamage !== row.tickDamage) {
    issues.push({
      file,
      field: at("tickDamage"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares tickDamage ${def.tickDamage}, but R-2.6 fixes ${def.kind}'s tick damage at ${row.tickDamage} — a per-record override of a rulebook number is a balance change and belongs in 01-core-rules.md, not in content.`,
    });
  }

  if (def.tickIntervalS !== row.tickIntervalS) {
    issues.push({
      file,
      field: at("tickIntervalS"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares tickIntervalS ${def.tickIntervalS}s, but R-2.6 fixes ${def.kind}'s tick interval at ${row.tickIntervalS}s — the cadence is a rulebook number, and authoring a different one silently changes how much damage a unit standing in the zone takes.`,
    });
  }

  // `R-2.6` / 07 §6.3 — both MVP hazards damage both factions.
  if (def.appliesTo !== "both") {
    issues.push({
      file,
      field: at("appliesTo"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares appliesTo "${def.appliesTo}", but 07 §6.3 makes a hazard tick apply to every damageable unit whose capsule intersects it, on both factions — the MVP has no one-sided hazard, so this field cannot differ from "both" without a rule granting it.`,
    });
  }

  // 07 §6.2 — the MVP's two hazards are persistent ground zones with no windup.
  if (def.telegraph.windupS !== 0) {
    issues.push({
      file,
      field: at("telegraph.windupS"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares telegraph.windupS ${def.telegraph.windupS}s, but 07 §6.2 states both MVP hazards are persistent ground zones with no windup (windup 0) — a non-zero windup would hold the hazard's first ticks back, which is a behaviour only boss-created hazards (R-12.8's slamZone) have.`,
    });
  }

  // `R-2.6`'s tick only fires for a unit that intersects the AABB, so a
  // degenerate box is a hazard that can never deal damage.
  const { aabb } = def;
  for (const [axis, min, max] of [
    ["X", aabb.minX, aabb.maxX],
    ["Y", aabb.minY, aabb.maxY],
    ["Z", aabb.minZ, aabb.maxZ],
  ] as const) {
    if (!isFiniteNumber(min) || !isFiniteNumber(max)) {
      issues.push({
        file,
        field: at(`aabb.${axis === "X" ? "minX" : axis === "Y" ? "minY" : "minZ"}`),
        ruleId: "R-2.6",
        message: `hazard "${def.id}" declares a non-finite ${axis} extent (${min}..${max}) — an AABB with a non-finite bound can never be compared reliably, and R-2.6's overlap test would be undefined rather than merely empty.`,
      });
      continue;
    }
    if (!(min < max)) {
      issues.push({
        file,
        field: at(`aabb.${axis === "X" ? "maxX" : axis === "Y" ? "maxY" : "maxZ"}`),
        ruleId: "R-2.6",
        message: `hazard "${def.id}" declares a degenerate ${axis} extent (min ${min} >= max ${max}) — no capsule can intersect a zero-or-negative-thickness volume, so R-2.6's tick would never fire and the hazard would be invisible dead content.`,
      });
    }
  }

  // `R-2.5` — nothing in the world may sit above the elevation ceiling, and a
  // hazard is world geometry.
  if (isFiniteNumber(aabb.maxY) && aabb.maxY > MAX_ELEVATION_M) {
    issues.push({
      file,
      field: at("aabb.maxY"),
      ruleId: "R-2.5",
      message: `hazard "${def.id}" declares maxY ${aabb.maxY}m, above MAX_ELEVATION_M (${MAX_ELEVATION_M}m) — R-2.5 bounds the world's vertical range at that value, so a volume above it is outside the playable space and can never be entered.`,
    });
  }

  // 07 §6.1 — a presentation-only field still has to be present and non-empty;
  // a VFX key of "" is a hazard the renderer cannot draw.
  if (def.telegraph.vfxId.length === 0) {
    issues.push({
      file,
      field: at("telegraph.vfxId"),
      ruleId: "R-2.6",
      message: `hazard "${def.id}" declares an empty telegraph.vfxId — 07 §6.1 carries a VFX key on every hazard so the render layer can draw its decal and telegraph; an empty key silently renders nothing.`,
    });
  }
}

/**
 * Check a whole hazard catalogue: every record via {@link validateHazard}, plus
 * the set-level counts `R-13.8` fixes.
 *
 * The set-level half exists because two of `R-13.8`'s facts are properties of the
 * **collection**, not of any one record — region 2 places exactly 5 `lava`
 * patches and region 3 exactly 6 `spikes` clusters — and a per-record validator
 * structurally cannot see them. This is the "checks that need the whole set"
 * pass `11` §6 describes.
 *
 * @param sources the shipped catalogue, each paired with its file.
 */
export function validateHazardCatalog(sources: readonly HazardSource[]): HazardContentIssue[] {
  const issues: HazardContentIssue[] = [];

  for (const source of sources) {
    validateHazard(source, issues);
  }

  // `R-13.8` — the authored count per kind, tallied into a keyed map rather than
  // counted with a per-kind comparison. `10` §9 NS-1 forbids branching on a
  // content `kind` outside its registry; grouping by kind through a `Map` keyed
  // by the record's own kind is data, not a branch, and it stays exhaustive
  // because the key space is `HazardKind`.
  const tally = new Map<HazardKind, number>();
  for (const kind of HAZARD_KINDS) {
    tally.set(kind, 0);
  }
  for (const source of sources) {
    const seen = tally.get(source.def.kind);
    if (seen !== undefined) tally.set(source.def.kind, seen + 1);
  }

  for (const kind of HAZARD_KINDS) {
    const expected = HAZARD_KIND_COUNTS.get(kind);
    if (expected === undefined) continue;
    const actual = tally.get(kind) ?? 0;
    if (actual !== expected) {
      issues.push({
        file: "content/hazards/index.ts",
        field: `HAZARD_DEFS[${kind}]`,
        ruleId: "R-13.8",
        message: `the shipped hazard catalogue declares ${actual} "${kind}" record(s), but R-13.8's region-to-hazard mapping places exactly ${expected} — region 2 places 5 lava patches and region 3 places 6 spikes clusters, so a different count means a region's authored hazard set has drifted from the rule.`,
      });
    }
  }

  // A duplicate id would make the `id -> HazardDef` lookup order-dependent,
  // which R-16.4 forbids for a gameplay-affecting result.
  for (let i = 0; i < sources.length; i += 1) {
    for (let j = i + 1; j < sources.length; j += 1) {
      if (sources[i]!.def.id === sources[j]!.def.id) {
        issues.push({
          file: sources[j]!.file,
          field: "id",
          ruleId: "R-16.4",
          message: `two hazard records share the id "${sources[j]!.def.id}" — the id is the record's identity and the lookup key (11 §4.1), so a duplicate makes resolution depend on array order, which R-16.4 forbids for a gameplay-affecting result.`,
        });
      }
    }
  }

  return issues;
}

/**
 * Assert a hazard catalogue is valid, throwing a named, multi-line diagnostic
 * when it is not (`11` §2 (11.2.2): *"Invalid content fails fast and loudly… naming the
 * record id, the field path… and the offending value"*).
 *
 * The thrown message names every failure at once rather than only the first,
 * because a load that reports one problem per run makes a broken content set take
 * as many runs to fix as it has defects.
 */
export function assertValidHazardCatalog(sources: readonly HazardSource[]): void {
  const issues = validateHazardCatalog(sources);
  if (issues.length === 0) return;
  const lines = issues.map(
    (issue) => `  ${issue.file}: "${issue.field}" violates ${issue.ruleId} — ${issue.message}`,
  );
  throw new Error(
    `content/hazards: ${issues.length} validation failure(s) (AGENTS.md §4: a failure names the file, the field and the rule ID):\n${lines.join("\n")}`,
  );
}
