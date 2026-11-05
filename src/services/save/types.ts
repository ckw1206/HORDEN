/**
 * `services/save/types.ts` — the durable wire-format types of the save system.
 *
 * One file, one job (AGENTS.md §3): **shapes only**. This module declares the
 * save envelope (§4), the per-domain payload documents (§5), the version
 * strings (§6.1) and the domain-id union (§2). Construction and structural
 * parse live in `envelope.ts`; defaults in `defaults.ts`; the integrity hash in
 * `integrity.ts`. No behaviour and no runtime import appears here at all.
 *
 * Layer: L3 `services` (10-modules §3.2; 12-save.md:4 "`services/save/*`").
 * This file consumes no other layer — every type here is declared where the
 * save bytes are owned, and higher layers never export a save shape upward
 * (AGENTS §3's downward-only rule).
 *
 * The design source is `docs/design/12-save.md` §2–§6; each export cites its
 * lines. Rule IDs (R-*) are cited, never restated (AGENTS §1).
 */

/* ------------------------------------------------------------------ *
 * §6.1 — version strings                                              *
 * ------------------------------------------------------------------ */

/**
 * `saveVersion` — the version of the *save contract*: envelope + document
 * shape (S6.1, `12-save.md:614-620`). Format is `major.minor` — "two
 * non-negative integers separated by a dot" (`12-save.md:616`) — and the save
 * "uses the same `major.minor` format but is a **separate number line**" from
 * any content `schemaVersion` (S6.1.2, `12-save.md:617`). Never restated as a
 * content string (S6.1.3, `12-save.md:618`); the comparison rule lives at
 * `12-save.md:620` and is consumed by the load pipeline, not declared here.
 *
 * The format is a runtime-checked string (checked in `envelope.ts`), not a
 * branded nominal — MVP declares no brand machinery (INTAKE finding F-4).
 */
export type SaveVersion = string;

/* ------------------------------------------------------------------ *
 * §2 — domain ids                                                     *
 * ------------------------------------------------------------------ */

/**
 * The eight domain keys `12` §2 tabulates as the persisted set
 * (`12-save.md:62-71`): D1 `currency`, D2 `metaUpgrades`, D3 `unlocks`,
 * D4 `statistics`, D5 `progress`, D6 `settings`, D7 `achievements`,
 * D8 `characters`. These are the keys a record's `domainSchemas` map names
 * ("which `schemaVersion` each domain was authored against", §4.1,
 * `12-save.md:374`; per-domain versions, §6.2, `12-save.md:622-624`).
 *
 * `domainSchemas` is typed `Record<string, string>` (§4 sketch,
 * `12-save.md:359`) — not restricted to this union at the type level —
 * because the map is per-record and may name keys a *future* build declares;
 * an unknown key must never fail a load (§6.7.5; unknown-field tolerance,
 * §7.4, `12-save.md:866`). This union is the closed set the **current**
 * build knows.
 */
export type DomainId =
  | "currency"
  | "metaUpgrades"
  | "unlocks"
  | "statistics"
  | "progress"
  | "settings"
  | "achievements"
  | "characters";

/* ------------------------------------------------------------------ *
 * Content-id references (§5.1 sketch comments)                        *
 * ------------------------------------------------------------------ */

/**
 * The five permanent-upgrade ids of D2. §2.2: "The five MVP ids are fixed by
 * R-15.5" (`12-save.md:89`); the five keys are tabulated verbatim in the D2
 * default (`12-save.md:87`) and the §5.3 constructor (`12-save.md:526`).
 * The rulebook names the count and the cap in `R-15.5`
 * (`01-core-rules.md:800`, whose constant is `META_UPGRADE_LEVEL_MAX` — cited
 * by ID, never restated; AGENTS §1). The future
 * content registry (`11` §5.15 `MetaUpgradeDef.id`, named as the key owner at
 * `12-save.md:89`) will own the content-side union; this declaration is the
 * save-side key set only (AGENTS §1 ownership;
 * INTAKE finding F-5 measured no content-side meta-upgrade module exists yet).
 */
export type MetaUpgradeId = "vitality" | "power" | "agility" | "precision" | "recovery";

/**
 * Stage content id (§2.5: "`StageId` is a content id string (for MVP, the
 * single campaign stage, e.g. `"classic_verdant_wilds"`, from
 * `content/maps`)", `12-save.md:125`). Deliberately a plain `string` — the
 * ids are content data, and the save stores references to them; ids are
 * "stable *within a shipped build*" and a rename is covered by the §6.6
 * content-migration table (§3.3.4, `12-save.md:290`, `297`).
 */
export type StageId = string;

/**
 * The closed difficulty set of D6 (§5.2, `12-save.md:508`; R-11.5). Outside
 * the set is repaired to the default member by the load pipeline
 * (§7.4, `12-save.md:880`) — that repair is not this type's job.
 */
export type Difficulty = "easy" | "normal" | "hard";

/* ------------------------------------------------------------------ *
 * §4 — the envelope and its integrity member                          *
 * ------------------------------------------------------------------ */

/**
 * The single integrity algorithm string of the envelope (§4 sketch,
 * `12-save.md:364`): `"fnv1a64"` — "the same family as the replay hash
 * (R-16.5), chosen for zero-dependency parity". An `algo` outside this
 * literal is an envelope this build cannot decode (structural parse,
 * `envelope.ts`).
 */
export type IntegrityAlgo = "fnv1a64";

/**
 * `integrity` (§4 sketch, `12-save.md:363-366`): `value` is the
 * "16-hex-digit checksum over the canonical payload" (`12-save.md:365`).
 * What the check buys — and the four things it must never be described as
 * buying — are §4.2, `12-save.md:379-390`; this type carries the bytes,
 * `integrity.ts` computes them, the load pipeline compares them
 * (§7.1 step 2, `12-save.md:826`).
 */
export interface SaveIntegrity {
  algo: IntegrityAlgo;
  value: string;
}

/**
 * The save envelope — "Every record is wrapped in an envelope. The envelope
 * is the unit of integrity, versioning, and recovery; the payload inside is
 * a domain document (§5)" (§4, `12-save.md:353`; sketch `:355-369`).
 *
 * Field rationale (§4.1, `12-save.md:371-377`):
 * - `saveVersion` — the save-schema version; the object §6 migrates on
 *   (`:373`; format §6.1).
 * - `domainSchemas` — per-domain `schemaVersion`s, "informational/diagnostic
 *   in MVP" (§6.2, `12-save.md:624`); per-record — "contains only the
 *   domains that record holds" (`12-save.md:436`).
 * - `contentVersion` — the registry fingerprint the save was created under;
 *   "a *reference*, not a copy" (§4.1, `12-save.md:375`; 11 §7.2). Accepted
 *   as input by `constructEnvelope`, never invented.
 * - `createdAt` / `updatedAt` — epoch-ms wall-clock "for diagnostics and the
 *   future-sync seam only. **The sim never reads them**" (§4.1,
 *   `12-save.md:376`; R-16.3).
 * - `integrity` — §4.2, `12-save.md:379-390`.
 * - `payload` — "the domain document (§5)" (`12-save.md:367`).
 *
 * A `settings` record uses the same envelope with a `SettingsDoc` payload
 * (`12-save.md:421`); a D8 record uses the same envelope keyed by the
 * character id in the store (`12-save.md:423-436`) — "the envelope is not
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
 * D1 currency (§2.1, `12-save.md:75-81`; sketch `:450`):
 * `essenceBalance` is `int ≥ 0` (R-15.4, R-15.10 — cited, not restated).
 */
export interface CurrencyDoc {
  /** int ≥ 0 (R-15.4, R-15.10; `12-save.md:79`). */
  essenceBalance: number;
}

/**
 * D2 permanent upgrades (§2.2, `12-save.md:83-91`; sketch `:453`):
 * per-id levels, `int 0..META_UPGRADE_LEVEL_MAX` (R-15.5). "A missing key
 * reads as level 0" (`12-save.md:91`) — the read-side rule lives in the load
 * pipeline, not the type.
 */
export interface MetaUpgradesDoc {
  levels: Record<MetaUpgradeId, number>;
}

/**
 * D3 unlocks (§2.3, `12-save.md:91-97`; sketch `:456`): creature content
 * ids, "sorted, unique" (`12-save.md:95`; R-15.7). The sort/dedupe repair
 * rule is §5.4, `12-save.md:552`.
 */
export interface UnlocksDoc {
  ownedCreatureIds: string[];
}

/**
 * D4 statistics (§2.4, `12-save.md:99-115`; sketch `:458-469`):
 * "Exactly `05-progression-meta.md` §11.1 `PersistentStats`; field names are
 * copied verbatim from that document" (`12-save.md:101`; the interface
 * itself is `05-progression-meta.md:745-755`). Names never diverge from
 * R-15.1's list (`01-core-rules.md:783`). `creaturesUnlocked` "is stored
 * (R-15.1 requires the counter) but is **recomputed** from D3 on every load
 * and every settle" (`12-save.md:115`; table row `:109`; §5.4,
 * `12-save.md:549`; 05 §11.4, 05 Q-5.H).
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
 * D5 completed stages (§2.5, `12-save.md:117-125`; table row `:123`; sketch
 * `:472`). `firstCompletedAt` is optional — present only once a stage has
 * been completed (`:123`; example `:414`); the sim never reads the save at
 * all (§2.6, `12-save.md:135`; §3.5, `12-save.md:331`).
 */
export interface ProgressDoc {
  stages: Record<StageId, { completed: boolean; firstCompletedAt?: number }>;
}

/**
 * D7 achievements — "reserved and empty: `{}`. A non-empty D7 in MVP is a
 * defect, not a feature" (§2.7, `12-save.md:137-143`; sketch `:475`).
 */
export type AchievementsDoc = Record<never, never>;

/**
 * The profile payload — "D1–D5 + D7 + the idempotency key (§11)"
 * (§5.1 sketch, `12-save.md:477-486`). All six domains are persisted
 * together in one record, because "the atomic unit [is] the same as the
 * logical unit" (S3.1, `12-save.md:221-223`).
 *
 * `lastSettledRunId` is "u32; 0 = no run settled yet" (`12-save.md:485`);
 * §11.1 makes it the anti-double-commit key, written inside the same
 * transaction as the balance change (`12-save.md:1095-1098`).
 */
export interface ProfileDoc {
  currency: CurrencyDoc;
  metaUpgrades: MetaUpgradesDoc;
  unlocks: UnlocksDoc;
  statistics: StatisticsDoc;
  progress: ProgressDoc;
  /** `{}` in MVP — reserved (§2.7). */
  achievements: AchievementsDoc;
  lastSettledRunId: number;
}

/* ------------------------------------------------------------------ *
 * §5.2 — the settings payload (D6)                                    *
 * ------------------------------------------------------------------ */

/**
 * D6 settings (§2.6, `12-save.md:127-135`; §5.2, `12-save.md:504-511`).
 * "**A5 — this is the complete durable settings set, and it is deliberately
 * three fields**" (`12-save.md:513`): each is read across a run boundary by
 * a named consumer (`:515`); the other nine settings are session-only or
 * lossy and "no implementer may write an undeclared key to the durable
 * record" (`:518`). Ranges/closed-set repairs (§7.4, `12-save.md:878-880`)
 * belong to the load pipeline.
 */
export interface SettingsDoc {
  /** float, clamped `[0.1, 5.0]`; R-4.2 (`12-save.md:131`). */
  camSensitivity: number;
  /** closed set; R-11.5 (`12-save.md:132`). */
  difficulty: Difficulty;
  /** R-14.11 (`12-save.md:133`). */
  reduceMotion: boolean;
}

/* ------------------------------------------------------------------ *
 * §5.1 / §2.9 — the character payload (D8)                            *
 * ------------------------------------------------------------------ */

/**
 * D8 — the per-character durable tier: "ONE per character, in the
 * `characters` store, keyed by `CharacterDef.id`" (§2.9, §3.3; sketch
 * `12-save.md:488-497`). The record's KEY is its identity — "the id is
 * **not** repeated as a field inside the payload" (`12-save.md:500`).
 * `tier` carries no cap here: "No cap declared here — 05 owns the tier
 * model and 01 owns the number (Escalation E-12.1)" (`12-save.md:493-495`).
 *
 * **OPEN QUESTION (F-1) — the field list is disputed between the two owning
 * documents.** `12` §5.1 (`12-save.md:488-497`) tabulates the four fields
 * implemented here; `05-progression-meta.md` §16.5
 * (`05-progression-meta.md:1085-1094`) declares the adopted per-character
 * tier to be "Two fields. Nothing else." (`:1094`) — `characterLevel` plus
 * `personalBest` keyed by ladder — and §16.4.4 (`:1081-1083`) explicitly
 * rejects a per-character copy of the R-15.1 statistics this shape's
 * `bestRunScore` / `bestSurvivalTimeS` / `runsCompleted` resemble. Under
 * AGENTS §1 ("the owner wins and the consumers conform") `12` owns the
 * durable wire bytes (`12-save.md:7`), so the coordinator ruled this change
 * implements the four-field §5.1 shape; the dispute is pending the owner's
 * decision — see `docs/evidence/M8/INTAKE.md` finding **F-1** (and its open
 * questions list, item 1). Validators, fixtures and the settle fold must
 * not treat either shape as final until the owner answers.
 */
export interface CharacterDoc {
  /** int ≥ 0; personal record for THIS creature (`12-save.md:490`). */
  bestRunScore: number;
  /** float ≥ 0; personal record for THIS creature (`12-save.md:491`). */
  bestSurvivalTimeS: number;
  /** int ≥ 0; per-character run count (`12-save.md:492`). */
  runsCompleted: number;
  /** int ≥ 0; the per-character durable tier, §2.9.1 (`12-save.md:493`). */
  tier: number;
}
