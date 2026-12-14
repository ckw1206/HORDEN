/**
 * `services/save/types.ts` — the durable wire-format types of the save system.
 *
 * One file, one job (AGENTS.md §3): **shapes only**. This module declares the
 * save envelope (§4), the per-domain payload documents (§5), the version
 * strings (§6.1) and the domain-id union (§2). Construction and structural
 * parse live in `envelope.ts`; defaults in `defaults.ts`; the integrity hash in
 * `integrity.ts`. No behaviour and no runtime import appears here at all (type imports only, `UiLocale` from `core/contracts`).
 *
 * Layer: L3 `services` (`10` §3.1; 12-save.md "`services/save/*`").
 * Every type here is declared where the save bytes are owned, except the shared
 * `UiLocale`, which comes from the layer below; higher layers never export a save shape upward
 * (AGENTS §3's downward-only rule).
 *
 * The design source is `docs/design/12-save.md` §2–§6; each export cites its
 * lines. Rule IDs (R-*) are cited, never restated (AGENTS §1).
 */

import type { GraphicsQuality, UiLocale } from "@/core/contracts";
import type { ClassId, GearRarity, GearSlot } from "@/content/keys";
import type { BuildStatKey, GlyphTraitId } from "@/content/gear";

/* ------------------------------------------------------------------ *
 * §6.1 — version strings                                              *
 * ------------------------------------------------------------------ */

/**
 * `saveVersion` — the version of the *save contract*: envelope + document
 * shape (S6.1, `12-save.md`). Format is `major.minor` — "two
 * non-negative integers separated by a dot" (`12-save.md`) — and the save
 * "uses the same `major.minor` format but is a **separate number line**" from
 * any content `schemaVersion` (S6.1.2, `12-save.md`). Never restated as a
 * content string (S6.1.3, `12-save.md`); the comparison rule lives at
 * `12-save.md` and is consumed by the load pipeline, not declared here.
 *
 * The format is a runtime-checked string (checked in `envelope.ts`), not a
 * branded nominal — MVP declares no brand machinery.
 */
export type SaveVersion = string;

/* ------------------------------------------------------------------ *
 * §2 — domain ids                                                     *
 * ------------------------------------------------------------------ */

/**
 * The domain keys `12` §2 tabulates as the persisted set
 * (`12-save.md`): D1 `currency`, D3 `unlocks` (D2 is retired, R-15.15),
 * D4 `statistics`, D5 `progress`, D6 `settings`, D7 `achievements`,
 * D8 `characters`. These are the keys a record's `domainSchemas` map names
 * ("which `schemaVersion` each domain was authored against", §4.1,
 * `12-save.md`; per-domain versions, §6.2, `12-save.md`).
 *
 * `domainSchemas` is typed `Record<string, string>` (§4 sketch,
 * `12-save.md`) — not restricted to this union at the type level —
 * because the map is per-record and may name keys a *future* build declares;
 * an unknown key must never fail a load (§6.7.5; unknown-field tolerance,
 * §7.4, `12-save.md`). This union is the closed set the **current**
 * build knows.
 */
export type DomainId =
  | "currency"
  | "unlocks"
  | "statistics"
  | "progress"
  | "settings"
  | "achievements"
  | "inventory"
  | "skillTrees"
  | "characters";

/* ------------------------------------------------------------------ *
 * Content-id references (§5.1 sketch comments)                        *
 * ------------------------------------------------------------------ */

/**
 * Stage content id (§2.5: "`StageId` is a content id string (for MVP, the
 * single campaign stage … from `content/maps`)", `12-save.md`). Deliberately a
 * plain `string` — the ids are content data and the save stores references to
 * them, never copies: the MVP's one value is the map record's own `id`
 * (`MAP_DEF`, `@/content/maps/verdant_wilds`), which is where that content's
 * values are defined. Ids are "stable *within a shipped build*" and a rename
 * is covered by the §6.6 content-migration table (§3.3.4, `12-save.md`).
 */
export type StageId = string;

/**
 * The closed difficulty set of D6 (§5.2, `12-save.md`; R-11.5). Outside
 * the set is repaired to the default member by the load pipeline
 * (§7.4, `12-save.md`) — that repair is not this type's job.
 */
export type Difficulty = "easy" | "normal" | "hard";

/* ------------------------------------------------------------------ *
 * §4 — the envelope and its integrity member                          *
 * ------------------------------------------------------------------ */

/**
 * The single integrity algorithm string of the envelope (§4 sketch,
 * `12-save.md`): `"fnv1a64"` — "the same family as the replay hash
 * (R-16.5), chosen for zero-dependency parity". An `algo` outside this
 * literal is an envelope this build cannot decode (structural parse,
 * `envelope.ts`).
 */
export type IntegrityAlgo = "fnv1a64";

/**
 * `integrity` (§4 sketch, `12-save.md`): `value` is the
 * "16-hex-digit checksum over the canonical payload" (`12-save.md`).
 * What the check buys — and the four things it must never be described as
 * buying — are §4.2, `12-save.md`; this type carries the bytes,
 * `integrity.ts` computes them, the load pipeline compares them
 * (§7.1 step 2, `12-save.md`).
 */
export interface SaveIntegrity {
  algo: IntegrityAlgo;
  value: string;
}

/**
 * The save envelope — "Every record is wrapped in an envelope. The envelope
 * is the unit of integrity, versioning, and recovery; the payload inside is
 * a domain document (§5)" (§4, `12-save.md`; sketch).
 *
 * Field rationale (§4.1, `12-save.md`):
 * - `saveVersion` — the save-schema version; the object §6 migrates on
 *   (format §6.1).
 * - `domainSchemas` — per-domain `schemaVersion`s, "informational/diagnostic
 *   in MVP" (§6.2, `12-save.md`); per-record — "contains only the
 *   domains that record holds" (`12-save.md`).
 * - `contentVersion` — the registry fingerprint the save was created under;
 *   "a *reference*, not a copy" (§4.1, `12-save.md`; 11 §7.2). Accepted
 *   as input by `constructEnvelope`, never invented.
 * - `createdAt` / `updatedAt` — epoch-ms wall-clock "for diagnostics and the
 *   future-sync seam only. **The sim never reads them**" (§4.1,
 *   `12-save.md`; R-16.3).
 * - `integrity` — §4.2, `12-save.md`.
 * - `payload` — "the domain document (§5)" (`12-save.md`).
 *
 * A `settings` record uses the same envelope with a `SettingsDoc` payload
 * (`12-save.md`); a D8 record uses the same envelope keyed by the
 * character id in the store (`12-save.md`) — "the envelope is not
 * narrowed or specialised for D8".
 */
export interface SaveEnvelope<T> {
  saveVersion: SaveVersion;
  domainSchemas: Record<string, string>;
  contentVersion: string;
  createdAt: number;
  updatedAt: number;
  integrity: SaveIntegrity;
  payload: T;
}

/* ------------------------------------------------------------------ *
 * §5.1 — the profile payload (D1–D5, D7, idempotency key)             *
 * ------------------------------------------------------------------ */

/**
 * D1 currency (§2.1, `12-save.md`; sketch):
 * `essenceBalance` is `int ≥ 0` (R-15.4, R-15.10 — cited, not restated); `goldBalance` is R-23.17's.
 */
export interface CurrencyDoc {
  /** int ≥ 0 (R-15.4, R-15.10; `12-save.md`). */
  essenceBalance: number;
  /** int `0..GOLD_BALANCE_MAX`, default 0 (R-23.17; `12-save.md` §16.1). */
  goldBalance: number;
}

/**
 * D3 unlocks (§2.3, `12-save.md`; sketch): creature content
 * ids, "sorted, unique" (`12-save.md`; R-15.7). The sort/dedupe repair
 * rule is §5.4, `12-save.md`.
 */
export interface UnlocksDoc {
  ownedCreatureIds: string[];
}

/**
 * D4 statistics (§2.4, `12-save.md`; sketch):
 * "Exactly `05-progression-meta.md` §11.1 `PersistentStats`; field names are
 * copied verbatim from that document" (`12-save.md` §2.4; the interface
 * itself is `05-progression-meta.md` §11.1). Names never diverge from
 * R-15.1's list (`01-core-rules.md`). `creaturesUnlocked` "is stored
 * (R-15.1 requires the counter) but is **recomputed** from D3 on every load
 * and every settle" (`12-save.md`; table row; §5.4,
 * `12-save.md`; 05 §11.4, 05 Q-5.H).
 */
export interface StatisticsDoc {
  totalRuns: number;
  totalKills: number;
  bossesDefeated: number;
  stagesCompleted: number;
  creaturesUnlocked: number;
  totalPlaytimeS: number;
  bestSurvivalTimeS: number;
  bestRunScore: number;
  totalEssenceEarned: number;
}

/**
 * D5 completed stages (§2.5, `12-save.md`).
 * `firstCompletedAt` is optional — present only once a stage has
 * been completed (§2.5); the sim never reads the save at
 * all (§2.6, `12-save.md`; §3.5, `12-save.md`).
 */
export interface ProgressDoc {
  stages: Record<StageId, { completed: boolean; firstCompletedAt?: number }>;
}

/**
 * D7 achievements — "reserved and empty: `{}`. A non-empty D7 in MVP is a
 * defect, not a feature" (§2.7, `12-save.md`; sketch).
 */
export type AchievementsDoc = Record<never, never>;

/**
 * The profile payload — "D1–D5 + D7 + the idempotency key (§11)"
 * (§5.1 sketch, `12-save.md`). All six domains are persisted
 * together in one record, because "the atomic unit [is] the same as the
 * logical unit" (S3.1, `12-save.md`).
 *
 * `lastSettledRunId` is "u32; 0 = no run settled yet" (`12-save.md`);
 * §11.1 makes it the anti-double-commit key, written inside the same
 * transaction as the balance change (`12-save.md`).
 */
/** One owned item (R-23.4–R-23.7, R-23.20; `12-save.md` §16.1). Stores no stat values: they are recomputed from content and the rolls. */
export interface ItemRecord {
  /** Assigned at settle from `InventoryDoc.nextItemUid`; monotone. */
  uid: number;
  baseId: string;
  rarity: GearRarity;
  /** `0..levelCapOf(awakening)` (R-23.6, R-23.35). */
  upgradeLevel: number;
  /** `q` in `[GEAR_AFFIX_ROLL_MIN, 1]` (R-23.5). */
  affixes: { affixId: string; q: number }[];
  /** What upgrades and rerolls cost, for R-23.7's refund; `gold` includes rerolls. */
  spent: { ember_shard: number; aether_core: number; gold: number };
  /** R-23.20's `n`: rerolls made so far. */
  rerolls: number;
  /** R-23.25's attempt count: upgrade attempts paid for so far. */
  attempts: number;
  /** R-23.35 — awakening stars, `0..GEAR_AWAKEN_MAX`; each raises the level cap. */
  awakening: number;
  /** R-23.26 — broken: no stats and no upgrade until repaired (R-23.27). */
  broken: boolean;
}

/** One owned glyph (R-23.40, R-23.41; `12-save.md` §16.1). */
export interface GlyphRecord {
  /** Assigned at settle from `InventoryDoc.nextGlyphUid`; monotone. */
  uid: number;
  /** A `GLYPH_TRAITS` key, or a signature trait (R-23.43). */
  trait: GlyphTraitId;
  /** `1..GLYPH_LEVEL_MAX`. */
  level: number;
  /** A `GLYPH_TRAITS` key other than `trait`. */
  sub: BuildStatKey;
  /** R-23.41: sub-trait rerolls made so far; the next reroll's seed count. */
  rerolls: number;
  /** The weapon's item uid it is socketed in, or `null` when loose. */
  socketedIn: number | null;
}

/** D9 (`12-save.md` §16.1). */
export interface InventoryDoc {
  /** int ≥ 1; monotone. */
  nextItemUid: number;
  /** Sorted by uid; unequipped count is held to `INVENTORY_CAPACITY` by the settle (R-23.8). */
  items: ItemRecord[];
  /** Slot → item uid, per class (R-23.1). */
  equipped: Record<ClassId, Partial<Record<GearSlot, number>>>;
  /** Each int `0..MATERIAL_STACK_MAX` (R-23.8). */
  materials: { ember_shard: number; aether_core: number };
  /** R-23.27 — Mending Sigils held; int `0..MATERIAL_STACK_MAX`. */
  mendingSigils: number;
  /** R-23.37 — Warden Seals held; int `0..MATERIAL_STACK_MAX`. */
  wardenSeals: number;
  /** R-23.37 — Hardened Seals held; int `0..MATERIAL_STACK_MAX`. */
  hardenedSeals: number;
  /** R-23.41 — int ≥ 1; monotone. */
  nextGlyphUid: number;
  /** R-23.40 — sorted by uid; loose count held to `GLYPH_CAPACITY` by the settle (R-23.41). */
  glyphs: GlyphRecord[];
  /** R-23.41 — ink held; int `0..MATERIAL_STACK_MAX`. */
  ink: number;
  /** R-23.43 — weapon base id → Normal or Hard victories with it equipped; int ≥ 0. */
  mastery: Record<string, number>;
  /** Items whose base or affix id the running content no longer knows; never shown, never counted, never written over (`12-save.md` §16.3). */
  quarantined: ItemRecord[];
}

/** D10 (`12-save.md` §16.1): one entry per class; `allocated` maps node id to rank (keys sorted ascending), the start node implicit. */
export interface SkillTreesDoc {
  byClass: Record<ClassId, { allocated: Record<string, number>; essenceSpent: number }>;
}

export interface ProfileDoc {
  currency: CurrencyDoc;
  unlocks: UnlocksDoc;
  statistics: StatisticsDoc;
  progress: ProgressDoc;
  /** `{}` in MVP — reserved (§2.7). */
  achievements: AchievementsDoc;
  inventory: InventoryDoc;
  skillTrees: SkillTreesDoc;
  lastSettledRunId: number;
}

/* ------------------------------------------------------------------ *
 * §5.2 — the settings payload (D6)                                    *
 * ------------------------------------------------------------------ */

/**
 * D6 settings (§2.6, `12-save.md`; §5.2, `12-save.md`). §5.2 A5 declares
 * the complete durable set: the three run-facing fields plus the two UI
 * fields of the UI v2 amendment (`locale`, `highContrastHud`), additive with
 * defaults and no `saveVersion` bump (§6.7's rule). "No implementer may
 * write an undeclared key to the durable record". Ranges/closed-set repairs
 * (§7.4, `12-save.md`) belong to the load pipeline.
 */
export interface SettingsDoc {
  /** float, clamped `[0.1, 5.0]`; R-4.2 (`12-save.md`). */
  camSensitivity: number;
  /** closed set; R-11.5 (`12-save.md`). */
  difficulty: Difficulty;
  /** R-14.11 (`12-save.md`). */
  reduceMotion: boolean;
  /** closed set; the interface language, never read by a run (§5.2, `12-save.md`). */
  locale: UiLocale;
  /** the high-contrast HUD toggle, never read by a run (§5.2, `12-save.md`). */
  highContrastHud: boolean;
  /** float in `[0, 1]`; the master volume slider, `R-31.2` (additive, no `saveVersion` bump). */
  masterVolume: number;
  /** float in `[0, 1]`; the music volume slider, `R-31.2`. */
  musicVolume: number;
  /** float in `[0, 1]`; the SFX volume slider, `R-31.2`. */
  sfxVolume: number;
  /** all sound off, `R-31.2`. */
  audioMuted: boolean;
  /** float in `[0, 1]`; the shake multiplier, `R-28.15` (additive, no `saveVersion` bump). */
  shakeIntensity: number;
  /** the bloom pass, `R-29.14`. */
  bloom: boolean;
  /** damage numbers drawn, `R-24.16`. */
  damageNumbers: boolean;
  /** float in `[0.8, 1.25]`; the camera distance multiplier, `R-4.14`. */
  cameraDistance: number;
  /** sorted unique content ids the Bestiary has seen, D-667 (additive, omitted while empty). */
  bestiarySeen?: string[];
  /** action id to `KeyboardEvent.code`, rebindable actions only, D-670 (additive, omitted while empty). */
  keyBindings?: Record<string, string>;
  /** closed set; the graphics tier, D-666 (additive, omitted while `auto`). */
  graphicsQuality?: GraphicsQuality;
  /** off-screen threat markers, D-666 (additive, omitted while on). */
  threatMarkers?: boolean;
  /** the low-health warning, D-666 (additive, omitted while on). */
  lowHealthWarning?: boolean;
  /** int `>= -1`; the highest item uid the Armory has shown (additive, no `saveVersion` bump); `-1` = not yet baselined. */
  armorySeenUid?: number;
}

/* ------------------------------------------------------------------ *
 * §5.1 / §2.9 — the character payload (D8)                            *
 * ------------------------------------------------------------------ */

/**
 * D8 — the per-character durable tier: "ONE per character, in the
 * `characters` store, keyed by `CharacterDef.id`" (§2.9, §3.3; sketch
 * `12-save.md`). The record's KEY is its identity — "the id is
 * **not** repeated as a field inside the payload" (`12-save.md`).
 * `tier` carries no cap here: "No cap declared here — 05 owns the tier
 * model and 01 owns the number (Escalation E-12.1)" (`12-save.md`).
 *
 * **OPEN QUESTION — the field list is disputed between the two owning
 * documents.** `12` §5.1 (`12-save.md`) tabulates the four fields
 * implemented here; `05-progression-meta.md` §16.5
 * (`05-progression-meta.md`) declares the adopted per-character
 * tier to be "Two fields. Nothing else." — `characterLevel` plus
 * `personalBest` keyed by ladder — and §16.4.4 explicitly
 * rejects a per-character copy of the R-15.1 statistics this shape's
 * `bestRunScore` / `bestSurvivalTimeS` / `runsCompleted` resemble. Under
 * AGENTS §1 ("the owner wins and the consumers conform") `12` owns the
 * durable wire bytes (`12-save.md`), so this module
 * implements the four-field §5.1 shape; the dispute is unresolved.
 * Validators, fixtures and the settle fold must
 * not treat either shape as final until the owners settle it.
 */
export interface CharacterDoc {
  /** int ≥ 0; personal record for THIS creature (`12-save.md`). */
  bestRunScore: number;
  /** float ≥ 0; personal record for THIS creature (`12-save.md`). */
  bestSurvivalTimeS: number;
  /** int ≥ 0; per-character run count (`12-save.md`). */
  runsCompleted: number;
  /** int ≥ 0; the per-character durable tier, §2.9.1 (`12-save.md`). */
  tier: number;
}
