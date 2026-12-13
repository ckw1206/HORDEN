/**
 * `services/save/history.ts` — the play history record (`12-save.md` §17): the list of finished
 * runs the History tab shows, newest first. One record at key `"local"` in the `history` store,
 * rotated into `history_backup` like every primary record (§9.2).
 *
 * The record is a list the player never edits, so its validator repairs by dropping: an entry
 * outside the grammar is removed (`entry-dropped`), a duplicate id keeps its first copy, and an
 * out-of-order list is re-sorted (`sorted-deduped`). Only a payload that is not an object holding
 * a `runs` array is rejected (§7.4's whole-record rule). Entries are rebuilt from their declared
 * fields, so a field this build does not declare is dropped on read rather than on the next write
 * (§17: the record is a cache of finished runs, not player-earned state).
 *
 * `capHistory` holds the list to {@link RUN_HISTORY_MAX} entries and {@link RUN_HISTORY_MAX_BYTES}
 * of payload JSON, dropping the oldest first, so the record always fits the cloud envelope limit
 * (`17-backend-and-services.md` §7).
 */

import type {
  RunDifficulty,
  RunHistoryEntry,
  RunHistoryPick,
  RunLootLedger,
  RunResultSummary,
} from "@/core/contracts";
import type { EnemyTier, RunMode, UpgradeCategory } from "@/core/content-enums";
import type { UpgradeDefId } from "@/core/ids";
import type { SaveRepair, SaveValidationOutcome } from "./validate";

/** `12-save.md` §17 — the most runs the history keeps. */
export const RUN_HISTORY_MAX = 50;

/**
 * `12-save.md` §17 — the most payload JSON bytes the history keeps: under the cloud envelope limit
 * of 262144 bytes (`17-backend-and-services.md` §7) with room for the envelope's own fields.
 */
export const RUN_HISTORY_MAX_BYTES = 200_000;

/** `12-save.md` §17 — the history record's payload. */
export interface HistoryDoc {
  readonly runs: readonly RunHistoryEntry[];
}

/** The history record a first launch starts from: no runs. */
export function defaultHistory(): HistoryDoc {
  return { runs: [] };
}

const RULE = "12-save.md §17";

const ENEMY_TIERS: Readonly<Record<EnemyTier, true>> = {
  basic: true,
  fast: true,
  tank: true,
  ranged: true,
  explosive: true,
  elite: true,
  miniboss: true,
  guardian: true,
  finalboss: true,
};

const ESSENCE_SOURCES: Readonly<Record<keyof RunResultSummary["essenceBySource"], true>> = {
  kill: true,
  elite: true,
  boss: true,
  regionClear: true,
  skip: true,
  xpCap: true,
  runComplete: true,
  survivalScore: true,
  roundEvent: true,
};

const RUN_MODES: Readonly<Record<RunMode, true>> = { classic: true, survival: true, defense: true };
const OUTCOMES: Readonly<Record<RunResultSummary["outcome"], true>> = {
  victory: true,
  failure: true,
  abandoned: true,
};
const DIFFICULTIES: Readonly<Record<RunDifficulty, true>> = {
  Easy: true,
  Normal: true,
  Hard: true,
};
const CATEGORIES: Readonly<Record<UpgradeCategory, true>> = {
  NewAbility: true,
  AbilityUpgrade: true,
  Attribute: true,
  Passive: true,
  Special: true,
};
const RARITIES: Readonly<Record<RunLootLedger["items"][number]["rarity"], true>> = {
  common: true,
  rare: true,
  epic: true,
  ultimate: true,
};

/** Thrown inside {@link parseHistoryEntry} when an entry leaves the grammar; caught there. */
class OutOfGrammar extends Error {}

function fail(): never {
  throw new OutOfGrammar();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rec(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : fail();
}

function str(value: unknown): string {
  return typeof value === "string" && value.length > 0 ? value : fail();
}

/** A finite number ≥ 0; `int` also asks for a whole number. */
function num(value: unknown, int = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail();
  if (int && !Number.isInteger(value)) fail();
  return value;
}

function member<K extends string>(set: Readonly<Record<K, true>>, value: unknown): K {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(set, value)
    ? (value as K)
    : fail();
}

function table<K extends string>(
  set: Readonly<Record<K, true>>,
  value: unknown,
): Record<K, number> {
  const source = rec(value);
  const out = {} as Record<K, number>;
  for (const key of Object.keys(set) as K[]) out[key] = num(source[key]);
  return out;
}

function parseLoot(value: unknown): RunLootLedger {
  const loot = rec(value);
  if (!Array.isArray(loot.items)) fail();
  return {
    items: loot.items.map((raw) => {
      const item = rec(raw);
      if (!Array.isArray(item.affixes)) fail();
      return {
        baseId: str(item.baseId),
        rarity: member(RARITIES, item.rarity),
        affixes: item.affixes.map((a) => {
          const affix = rec(a);
          return { affixId: str(affix.affixId), q: num(affix.q) };
        }),
      };
    }),
    emberShards: num(loot.emberShards, true),
    aetherCores: num(loot.aetherCores, true),
    gold: num(loot.gold, true),
    mendingSigils: num(loot.mendingSigils, true),
  };
}

function parseSummary(value: unknown): RunResultSummary {
  const s = rec(value);
  if (!Array.isArray(s.unlocksEarned)) fail();
  if (typeof s.totalKills !== "number" || !Number.isInteger(s.totalKills) || s.totalKills < -1) {
    fail();
  }
  const runSeed = num(s.runSeed, true);
  if (runSeed > 0xffffffff) fail();
  const summary: RunResultSummary = {
    runSeed,
    contentVersion: str(s.contentVersion),
    mode: member(RUN_MODES, s.mode),
    outcome: member(OUTCOMES, s.outcome),
    runTimeS: num(s.runTimeS),
    survivalSeconds: num(s.survivalSeconds),
    playerLevel: num(s.playerLevel, true),
    regionsCleared: num(s.regionsCleared, true),
    killsByTier: table(ENEMY_TIERS, s.killsByTier),
    totalKills: s.totalKills,
    bossesDefeated: num(s.bossesDefeated, true),
    damageDealt: num(s.damageDealt),
    damageTaken: num(s.damageTaken),
    score: num(s.score),
    essenceBySource: table(ESSENCE_SOURCES, s.essenceBySource),
    essenceEarned: num(s.essenceEarned),
    unlocksEarned: s.unlocksEarned.map(str),
  };
  return s.loot === undefined ? summary : { ...summary, loot: parseLoot(s.loot) };
}

function parsePick(value: unknown): RunHistoryPick {
  const pick = rec(value);
  const newLevel = num(pick.newLevel, true);
  if (newLevel < 1) fail();
  return {
    upgradeDefId: str(pick.upgradeDefId) as UpgradeDefId,
    category: member(CATEGORIES, pick.category),
    newLevel,
  };
}

/**
 * One stored entry rebuilt from its declared fields, or `null` when any field is outside the
 * `12-save.md` §17 grammar. Never throws.
 */
export function parseHistoryEntry(value: unknown): RunHistoryEntry | null {
  try {
    const e = rec(value);
    if (!Array.isArray(e.picks)) fail();
    const defense =
      e.defense === null
        ? null
        : (() => {
            const d = rec(e.defense);
            return {
              roundsCleared: num(d.roundsCleared, true),
              devotionEarned: num(d.devotionEarned),
            };
          })();
    return {
      id: str(e.id),
      endedAt: num(e.endedAt),
      creatureId: str(e.creatureId),
      difficulty: member(DIFFICULTIES, e.difficulty),
      summary: parseSummary(e.summary),
      picks: e.picks.map(parsePick),
      defense,
    };
  } catch {
    return null;
  }
}

/** Newest first; equal times fall back to the id so the order is total. */
function newestFirst(a: RunHistoryEntry, b: RunHistoryEntry): number {
  if (a.endedAt !== b.endedAt) return b.endedAt - a.endedAt;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

function entryBytes(entry: RunHistoryEntry): number {
  return new TextEncoder().encode(JSON.stringify(entry)).length + 1; // + the separating comma
}

/**
 * `12-save.md` §17 — newest first, at most {@link RUN_HISTORY_MAX} entries and
 * {@link RUN_HISTORY_MAX_BYTES} of entry JSON; the oldest runs are the ones dropped.
 */
export function capHistory(runs: readonly RunHistoryEntry[]): RunHistoryEntry[] {
  const sorted = [...runs].sort(newestFirst);
  const kept: RunHistoryEntry[] = [];
  let bytes = 0;
  for (const entry of sorted) {
    if (kept.length === RUN_HISTORY_MAX) break;
    const size = entryBytes(entry);
    if (bytes + size > RUN_HISTORY_MAX_BYTES) break;
    kept.push(entry);
    bytes += size;
  }
  return kept;
}

/** `12-save.md` §17 — the history with one more run; an entry whose id is already stored is ignored. */
export function appendHistory(doc: HistoryDoc, entry: RunHistoryEntry): HistoryDoc {
  if (doc.runs.some((run) => run.id === entry.id)) return doc;
  return { runs: capHistory([entry, ...doc.runs]) };
}

/**
 * `12-save.md` §17 — two devices' histories as one: every run either holds, by id (the local copy
 * wins a shared id), newest first, capped. Commutative up to which copy of a shared id is kept,
 * so two devices that merge each other's records converge.
 */
export function mergeHistory(local: HistoryDoc, remote: HistoryDoc): HistoryDoc {
  const byId = new Map<string, RunHistoryEntry>();
  for (const run of [...local.runs, ...remote.runs]) if (!byId.has(run.id)) byId.set(run.id, run);
  return { runs: capHistory([...byId.values()]) };
}

/**
 * `12-save.md` §17 — validate a stored history payload. Rejects only a payload that is not an
 * object with a `runs` array; drops entries outside the grammar and duplicate ids, re-sorts and
 * re-caps. Never throws.
 */
export function validateHistoryDoc(raw: unknown): SaveValidationOutcome<HistoryDoc> {
  try {
    if (!isRecord(raw) || !Array.isArray(raw.runs)) {
      return {
        status: "reject",
        reason: `history: payload is structurally not a history record (${typeof raw}) (${RULE}; 12-save.md §7.4)`,
      };
    }
    const repairs: SaveRepair[] = [];
    const seen = new Set<string>();
    const parsed: RunHistoryEntry[] = [];
    raw.runs.forEach((value, index) => {
      const entry = parseHistoryEntry(value);
      if (entry === null || seen.has(entry.id)) {
        repairs.push({
          path: `runs[${index}]`,
          action: "entry-dropped",
          rule: RULE,
          from: value,
          to: undefined,
        });
        return;
      }
      seen.add(entry.id);
      parsed.push(entry);
    });
    const runs = capHistory(parsed);
    const reordered = runs.length !== parsed.length || runs.some((run, i) => run !== parsed[i]);
    if (reordered) {
      repairs.push({
        path: "runs",
        action: "sorted-deduped",
        rule: RULE,
        from: parsed.map((run) => run.id),
        to: runs.map((run) => run.id),
      });
    }
    const value: HistoryDoc = { runs };
    return repairs.length === 0 ? { status: "ok", value } : { status: "repaired", value, repairs };
  } catch (cause) {
    return {
      status: "reject",
      reason: `history: validation raised unexpectedly: ${String(cause)}`,
    };
  }
}
