/**
 * `core/contracts/hub-port` — what the hub screens read and write (`08` §2.2, §5, §11).
 *
 * `ui` may not import `services` or `sim` (IR-5), and `app` sits above `ui`, so the
 * surface the hub screens hold is declared here, below both. `app` (L6) implements it
 * over the save service and the settings service and hands it to the hub; the hub reads
 * a profile model and a settings model and calls back with a run setup. Commands down,
 * plain data up (IR-12).
 */

import type { RunMode, UpgradeCategory } from "@/core/content-enums";
import type { UpgradeDefId } from "@/core/ids";
import type { RunResultSummary } from "./run-result-summary";
import type { GraphicsQuality } from "./look-and-feel";

/** `R-11.5` — the starting difficulty, as the run setup and the settings control name it. */
export type RunDifficulty = "Easy" | "Normal" | "Hard";

/**
 * `R-4.2` — the `camSensitivity` range and the slider step. The one definition: the input
 * service clamps to it and the settings panel offers it, so the two cannot drift.
 */
export const CAM_SENSITIVITY_RANGE = { min: 0.1, max: 5.0, step: 0.1 } as const;

/** `08` §11.1 — the UI scale choices (`ui/theme` owns the default). */
export type UiScale = 0.8 | 1 | 1.25 | 1.5;

/**
 * The interface languages (UI v2 F9): `en-US` is the default and the fallback for a missing
 * string. A UI setting only: it never reaches the sim or the `R-16.5` run hash.
 */
export type UiLocale = "en-US" | "zh-Hant-TW";

/**
 * What the hub hands the run to start it (`08` §3.1, §5.4): the creature, the mode and the
 * starting difficulty. The run seed is not part of it: the run's owner draws one per run
 * and per Retry (`R-1.2`).
 */
export interface RunSetup {
  /** `R-1.3`. */
  readonly mode: RunMode;
  /** `R-15.8` — the `CharacterDef.id` the run starts as. */
  readonly creatureId: string;
  /** `R-11.5`. */
  readonly difficulty: RunDifficulty;
  /** `R-1.17` — the `ChallengeDef.id` laid over the run; absent means no challenge. */
  readonly challengeId?: string;
  /** `R-26.1` — the `MapDef.id` the run plays; absent means Verdant Wilds. */
  readonly mapId?: string;
  /** D-680 — players in the run, 1 to 4; absent means 1. */
  readonly playerCount?: number;
}

/**
 * `08` §4.4 — the nine durable counters the Statistics screen shows (`R-15.1`, `05` §11.1),
 * the two derived ones included, and no more. Field names are the `StatisticsDoc` keys.
 */
export interface StatisticsReadModel {
  readonly totalRuns: number;
  readonly totalKills: number;
  readonly bossesDefeated: number;
  readonly stagesCompleted: number;
  /** Derived from the unlock-set size (`05` §11.4). */
  readonly creaturesUnlocked: number;
  readonly totalPlaytimeS: number;
  readonly bestSurvivalTimeS: number;
  readonly bestRunScore: number;
  readonly totalEssenceEarned: number;
}

/**
 * One owned item as the Armory shows it (`R-23.4`, `12` §16.1). `classId`, `slot`, `baseId` and
 * `affixId` are content ids; the UI resolves names and stat lines from `content/gear`, so a
 * budget retune moves every item without a migration.
 */
export interface GearItemView {
  readonly uid: number;
  readonly baseId: string;
  readonly rarity: "common" | "rare" | "epic" | "ultimate";
  readonly upgradeLevel: number;
  /** `R-23.35` — awakening stars `0..GEAR_AWAKEN_MAX`; each raises the level cap. */
  readonly awakening: number;
  readonly affixes: readonly { readonly affixId: string; readonly q: number }[];
  /** `R-23.20` — rerolls already made on this item. */
  readonly rerolls: number;
  /** `R-23.26` — broken: no stats and no upgrade until repaired (`R-23.27`). */
  readonly broken: boolean;
  /** `R-23.7` — what the item's upgrade attempts and rerolls have cost, for the salvage refund. */
  readonly spent: {
    readonly ember_shard: number;
    readonly aether_core: number;
    readonly gold: number;
  };
}

/**
 * One owned glyph as the Armory shows it (`R-23.40`); `sub` is a stat key and `trait` a stat key or
 * a signature trait id (`R-23.43`).
 */
export interface GlyphView {
  readonly uid: number;
  readonly trait: string;
  /** `1..GLYPH_LEVEL_MAX`. */
  readonly level: number;
  readonly sub: string;
  /** The weapon's item uid it sits in, or `null` when loose. */
  readonly socketedIn: number | null;
}

/** The inventory figures the Armory shows (`R-23.8`, `12` §16.1); a read-only view. */
export interface InventoryReadModel {
  /** Every item, equipped or not, ascending uid. */
  readonly items: readonly GearItemView[];
  /** Per class id, slot id → equipped item uid (`R-23.1`). */
  readonly equipped: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly emberShards: number;
  readonly aetherCores: number;
  /** `R-23.27` — Mending Sigils held. */
  readonly mendingSigils: number;
  /** `R-23.37` — Warden Seals held. */
  readonly wardenSeals: number;
  /** `R-23.37` — Hardened Seals held. */
  readonly hardenedSeals: number;
  /** `R-23.40` — every glyph, ascending uid. */
  readonly glyphs: readonly GlyphView[];
  /** `R-23.41` — ink held. */
  readonly ink: number;
  /** `R-23.43` — weapon base id → Normal or Hard victories with it equipped. */
  readonly mastery: Readonly<Record<string, number>>;
}

/** `R-23.24` — what one upgrade attempt did. */
export type UpgradeAttemptOutcome = "success" | "fail" | "reset" | "break";

/** `12` §16.4 — the result of a camp inventory action. A refusal changes nothing. */
export type CampOutcome =
  | {
      readonly ok: true;
      /** Set by an upgrade attempt (`R-23.24`). */
      readonly upgrade?: UpgradeAttemptOutcome;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "RUN_LIVE"
        | "WRITE_FAILED"
        | "NOT_FOUND"
        | "NOT_ALLOWED"
        | "MAX_LEVEL"
        | "ITEM_BROKEN"
        | "NO_SIGIL"
        | "INSUFFICIENT_MATERIALS"
        | "INSUFFICIENT_GOLD";
    };

/** `12` §16.1 — one class's saved tree: the allocated node ids (start excluded) and the Essence they cost. */
export interface ClassTreeReadModel {
  /** Node id to rank (`R-22.13`). */
  readonly allocated: Readonly<Record<string, number>>;
  readonly essenceSpent: number;
}

/** `R-22.13`, `R-22.14`, `R-22.21`, `R-22.4` — the result of a camp tree action. A refusal changes nothing. */
export type TreeOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason:
        | "RUN_LIVE"
        | "WRITE_FAILED"
        | "NOT_ALLOWED"
        | "NOT_CONNECTED"
        | "MAX_RANK"
        | "KEYSTONE_GATE"
        | "RANK_GATE"
        | "POINTS_MAX"
        | "INSUFFICIENT_ESSENCE"
        | "NOTHING_TO_RESET";
    };

/** The profile figures the hub screens show (`08` §3.1, §5.1); a read-only view. */
export interface ProfileReadModel {
  /** `R-15.4` — the durable Essence balance (`CurrencyDoc.essenceBalance`). */
  readonly essenceBalance: number;
  /** `R-23.17` — the durable gold balance (`CurrencyDoc.goldBalance`). */
  readonly goldBalance: number;
  /** `R-23.1`–`R-23.8` — the saved inventory (D9, `12` §16). */
  readonly inventory: InventoryReadModel;
  /** `R-22.13` — the saved skill trees (D10, `12` §16), per class id. */
  readonly skillTrees: Readonly<Record<string, ClassTreeReadModel>>;
  /** `R-15.7` — the `CharacterDef.id`s the profile owns. */
  readonly ownedCreatureIds: readonly string[];
  /** `R-1.13` — the best run score (`StatisticsDoc.bestRunScore`). */
  readonly bestRunScore: number;
  /** `08` §4.4 — the Statistics screen's counters. */
  readonly statistics: StatisticsReadModel;
}

/**
 * The settings the working controls of `08` §11.1 read and write. The five controls `08`
 * §2.4 ships disabled (graphics tier, three volumes, damage numbers) are not here: there is
 * nothing behind them to read or write.
 *
 * `camSensitivity`, `difficulty`, `reducedMotion`, `locale`, `highContrastHud`, the four audio
 * fields and the four look-and-feel fields reach the durable record (`12` §5.2); `invertY` and
 * `uiScale` last for the session. Only `difficulty` and `reducedMotion` reach a run (`R-16.5`).
 */
export interface SettingsModel {
  /** `R-4.2` — mouse sensitivity. */
  readonly camSensitivity: number;
  /** Mouse Y inversion. */
  readonly invertY: boolean;
  /** `08` §11.1. */
  readonly uiScale: UiScale;
  /** `R-28.15` — the shake multiplier: 0 (off), 0.5 or 1. */
  readonly shakeIntensity: number;
  /** `R-29.14` — the bloom pass on or off. */
  readonly bloom: boolean;
  /** `R-24.16` — damage numbers drawn or not. */
  readonly damageNumbers: boolean;
  /** `R-4.14` — the multiplier of the camera's base distance: 0.8, 1 or 1.25. */
  readonly cameraDistance: number;
  /** D-666 — the graphics tier: `auto` picks from the GPU probe, `high` and `low` force it (`R-25.14`). */
  readonly graphicsQuality: GraphicsQuality;
  /** D-666 — off-screen edge arrows for the boss and elites. */
  readonly threatMarkers: boolean;
  /** D-666 — a red vignette (pulse unless reduced motion) under 30% health. */
  readonly lowHealthWarning: boolean;
  /** D-667 — the Bestiary ids (enemy, elite and boss ids) this device has seen in a run, sorted. */
  readonly bestiarySeen: readonly string[];
  /** D-670 — the player's keyboard keys by action (`KeyboardEvent.code`); only actions moved off their default appear. */
  readonly keyBindings: Readonly<Record<string, string>>;
  /** `R-14.11` — reduced motion on or off. */
  readonly reducedMotion: boolean;
  /** `R-11.5` — the difficulty the next run starts at. */
  readonly difficulty: RunDifficulty;
  /** UI v2 F9 — the interface language, applied live. */
  readonly locale: UiLocale;
  /** UI v2 §8 — opaque dock windows, a heavier outline and a hatched cooldown sweep. */
  readonly highContrastHud: boolean;
  /** `R-31.2` — the master volume slider position, `[0, 1]`. */
  readonly masterVolume: number;
  /** `R-31.2` — the music volume slider position, `[0, 1]`. */
  readonly musicVolume: number;
  /** `R-31.2` — the SFX volume slider position, `[0, 1]`; the UI bus follows it. */
  readonly sfxVolume: number;
  /** `R-31.2` — all sound off, whatever the sliders say. */
  readonly audioMuted: boolean;
  /**
   * The highest item uid the player has already seen in the Armory; `-1` until the hub first
   * reads the inventory (then it is set to the highest uid held, so an old save shows no dot).
   * Items with a higher uid are "new" (the Armory's red dot).
   */
  readonly armorySeenUid: number;
}

/** One level-up pick of a stored run, in pick order: the fields of the results recap's `BuildPick`. */
export interface RunHistoryPick {
  readonly upgradeDefId: UpgradeDefId;
  readonly category: UpgradeCategory;
  readonly newLevel: number;
}

/**
 * One finished run as the play history keeps it (`12` §17). `app/run` builds it at the results
 * step, `services/save` stores and syncs it, and the History tab lists it.
 */
export interface RunHistoryEntry {
  /** `"<endedAt>-<runSeed>"`: unique across devices, so two devices' histories merge by id. */
  readonly id: string;
  /** Wall-clock epoch ms when the run ended, shown as its date; the sim never reads it. */
  readonly endedAt: number;
  /** The creature played (`R-15.7`). */
  readonly creatureId: string;
  /** `R-11.5` — the difficulty the run started at. */
  readonly difficulty: RunDifficulty;
  /** The results screen's figures, frozen at `RunEnded` (`08` §8.3). */
  readonly summary: RunResultSummary;
  /** The results recap's picks, in pick order (F5). */
  readonly picks: readonly RunHistoryPick[];
  /** A defense run's two result rows (D-682); `null` for any other mode. */
  readonly defense: { readonly roundsCleared: number; readonly devotionEarned: number } | null;
}

/**
 * `R-15.14` — the outcome of a progress reset; a refusal or a failed write erased nothing.
 * `SAVE_UNWRITABLE`: the profile on this device could not be read by this build (`12` §7.3).
 */
export type ResetProgressOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "RUN_LIVE" | "SAVE_UNWRITABLE" | "WRITE_FAILED" };

/** The hub's port to the profile and the settings (`08` §2.2). */
export interface HubPort {
  /** Read the current profile; resolves with the figures the hub shows. */
  readProfile(): Promise<ProfileReadModel>;
  /** The play history, newest first (`12` §17); empty when none is stored or it cannot be read. */
  readRunHistory(): Promise<readonly RunHistoryEntry[]>;
  /** The current settings. */
  readSettings(): SettingsModel;
  /** Change settings; fields absent from `patch` keep their value. */
  writeSettings(patch: Partial<SettingsModel>): void;
  /** Equip item `uid` in its slot for `classId`, or unequip the slot when `uid` is `null` (`R-23.1`). */
  equipItem(classId: string, slot: string, uid: number | null): Promise<CampOutcome>;
  /** One upgrade attempt on item `uid` (`R-23.6`, `R-23.24`); a commit carries its outcome. */
  upgradeItem(uid: number): Promise<CampOutcome>;
  /** Awaken item `uid` by one star at its level cap (`R-23.35`). */
  awakenItem(uid: number): Promise<CampOutcome>;
  /** Repair broken item `uid` with a Mending Sigil (`R-23.27`). */
  repairItem(uid: number): Promise<CampOutcome>;
  /** Reroll the affix at `affixIndex` of item `uid` (`R-23.20`). */
  rerollAffix(uid: number, affixIndex: number): Promise<CampOutcome>;
  /** Salvage the unequipped item `uid` (`R-23.7`). */
  salvageItem(uid: number): Promise<CampOutcome>;
  /** Socket glyph `glyphUid` in weapon `itemUid`, or take it out with `null` (`R-23.40`). */
  socketGlyph(glyphUid: number, itemUid: number | null): Promise<CampOutcome>;
  /** Fuse glyph `glyphUid` with a loose glyph of its trait and level (`R-23.41`). */
  fuseGlyph(glyphUid: number): Promise<CampOutcome>;
  /** Reroll glyph `glyphUid`'s sub-trait (`R-23.41`). */
  rerollGlyph(glyphUid: number): Promise<CampOutcome>;
  /** Allocate node `nodeId` of `classId`'s tree, paying its Essence price (`R-22.13`, `R-22.14`). */
  allocateTreeNode(classId: string, nodeId: string): Promise<TreeOutcome>;
  /** Reset `classId`'s tree and refund its Essence (`R-22.4`). */
  resetSkillTree(classId: string): Promise<TreeOutcome>;
  /**
   * Erase all progress and keep the settings (`R-15.14`). Refused with `RUN_LIVE` while a run
   * exists and with `SAVE_UNWRITABLE` while the profile is unwritable; a refusal or a failed
   * write erases nothing.
   */
  resetProgress(): Promise<ResetProgressOutcome>;
  /** Whether this session may write the profile; `false` after a refused load (`12` §7.3, `R-15.14`). */
  isSaveWritable(): boolean;
}
