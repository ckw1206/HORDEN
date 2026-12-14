/**
 * `services/save/save-service.ts` — the single save writer (R-18.8,
 * `01-core-rules.md`; §8.4 `12-save.md`: "the sole opener of the
 * profile*, settings* and characters* stores … Every write — T1–T5 — goes
 * through its queue"). L3; imports downward only: `core/events` (types +
 * lane-D literals), `content/registry` (the running fingerprint + id
 * resolution — §6.6's registry pass is explicitly a save-layer consumer,
 * `12-save.md`), and this layer's own modules (envelope / canonical /
 * integrity / defaults / validate / migrations / settle / meta / storage /
 * quarantine). No `sim` runtime import: `RunResult` arrives as a TYPE only
 * (IR-3a; §13.1 `12-save.md` "No test imports `sim` runtime values").
 *
 * **Load (§7.1 `12-save.md`)** — the ordered pipeline: read → quiet
 * parse → integrity → version detect → migrate (in memory) → §6.6 registry-id
 * + §6.6.1 key passes → validate → repair → hand to app (+ write-back only
 * when the pipeline changed the document, step 7). A clean load writes
 * NOTHING (§6.8 `12-save.md`, "Defaults are read, never written") and
 * emits NOTHING (lane-D is commit-completion-only, §3.5 step 7); both
 * are asserted in `tests/save/service/`.
 *
 * **F-classes (§7.3 `12-save.md`)** map onto my T2 modules 1:1:
 * `parseEnvelope` failure / integrity mismatch / validator `reject` → F2
 * (backup fallback, then F6); `planSteps` `newer-than-build` → F4;
 * `chain-gap` or a step THROW → F5; absent record or a failed read (§7.1
 * step 1 "treat as F1") → F1. Quarantine reasons live in
 * `quarantine.ts` with their doc-line audit. Write-back after migration or
 * repair is T4 (`12-save.md`); integrity is recomputed INSIDE the write
 * transaction (§8.3 `12-save.md`).
 *
 * **Writes (§8)** — T1 settle and camp operations immediate, T3 settings debounced
 * 400 ms (§8.2), T4 load write-back; T5 is the guest settle
 * (`settleCharacterRank`; see the D8 note below). One serial mutex per store
 * (§8.4 "at most one transaction is open"); a write coalesces ONLY while
 * still queued-unstarted (§8.2 merge), never onto a running
 * transaction. A failed write restores the cache from the last-committed
 * snapshot and re-reads to confirm (§8.4); aborted ⇒ no emission, and
 * because the rollback also restores `lastSettledRunId`, a re-delivered settle
 * of the same run re-applies cleanly — the §11.3 "banked zero times, never
 * twice" invariant.
 *
 * **D8 (the character rank lane).** §8.1's T1 row names a `characters[charId]`
 * write riding the settle, but the tier's numbers are un-minted (E-12.1 in
 * `12-save.md` — "The tier's numbers and thresholds, if they need an ID, are
 * `01`'s to mint") and `05` forbids any new write trigger. Computing a tier
 * would invent rulebook numbers (AGENTS §1 forbids), so no code here computes a
 * tier crossing: {@link settleCharacterRank} carries `tier` from the record it
 * read and never invents one. `getCharacter(id)` runs the §7.1 steps 2–6 scoped
 * to one record (one bad character never touches the profile) and defaults
 * read-only. The D8 writes are the §9.6/§6.10 RECOVERY writes (F6-scoped
 * default after both slots are quarantined; §7.1 step-9 T4 write-back of an
 * entry that validated `repaired`), the §6.6.1 key-pass deletes — all
 * bytes-preserving (the rejected bytes always land in `quarantine` first,
 * `12-save.md`) — and the guest run's settle, {@link settleCharacterRank}.
 *
 * **The guest settle (`12-save.md` §8.1.2 clauses 1–2).** A settle that writes
 * D8 with no account-profile change is §8.1.1's **T5-alone** case: the rank lane
 * persists without conversion. {@link settleCharacterRank} is that
 * `characters[charId]`-only write. It touches no account byte, **emits
 * nothing** (§8.1.2: "a guest settle emits nothing"), and never moves
 * `lastSettledRunId` (if it did, T6 would be a no-op for every run). The caller
 * names `charId` because `RunResult` carries none (`settle.ts`'s D8 note, `05`
 * Deferred Q-5.O).
 *
 * **Silences taken minimally (all escalated in the report):** each record
 * kind walks its own migration chain (§16.2; the settings and character chains
 * start at `"1.1"`, so an older record of those kinds is §7.3 F5's "no step
 * bridges the gap"); F4/F5 never overwrite `profile`
 * (§6.4 "byte-for-byte untouched"; the service STARTS "not-loaded" and
 * refuses every profile write until a load installs a result that READ the
 * record (or found it genuinely absent) — so a write issued before or during
 * the first load, or after a first load that threw before installing, is
 * refused; a failed profile read, an F2 whose backup read failed, F4 and F5
 * refuse writes the same way, through a reload in flight too — and `settings`
 * is guarded the same way: {@link ProfileWriteRefusedError},
 * {@link SettingsWriteRefusedError}), so §9.3's "fresh profile is
 * written … only after the quarantine copy is committed" sequence is applied
 * literally only to F6 (where both slots are quarantined copies and
 * overwrite-then-default is the class outcome); F1 with an ABSENT record is
 * silent (§7.3 "On first launch: nothing") — absence and eviction are
 * observationally identical at L3 (§8.6), and a spurious "Starting a new
 * profile." on a true first launch would violate the same table row;
 * `contentVersion` is stamped from the running registry ONLY on a record
 * that never had one (fresh) — carried verbatim otherwise (§6.5).
 */

import type { RunHistoryEntry } from "@/core/contracts";
import type { GameEvent, Unsubscribe } from "@/core/events";
import type { CreatureId } from "@/core/ids";
import { INVENTORY_CAPACITY } from "@/content/gear";
import type { GearSlot } from "@/content/keys";
import { CONTENT_VERSION } from "@/content/registry";

import { canonicalPayload } from "./canonical";
import { defaultCharacter, defaultProfile, defaultSettings } from "./defaults";
import { constructEnvelope, parseEnvelope, type ParsedEnvelope } from "./envelope";
import { fnv1a64Hex } from "./integrity";
import {
  CHARACTER_CHAIN,
  PROFILE_CHAIN,
  HISTORY_CHAIN,
  SAVE_VERSION,
  SETTINGS_CHAIN,
  planSteps,
  runChain,
  type MigrationChainEntry,
} from "./migrations";
import {
  equipItem,
  lootReportHasNews,
  repairItem,
  rerollAffix,
  salvageItem,
  unequippedItems,
  unequipSlot,
  upgradeItem,
  awakenItem,
  type LootCreditReport,
} from "./inventory";
import { allocateTreeNode, resetSkillTree } from "./skill-tree";
import { fuseGlyph, rerollGlyph, socketGlyph } from "./glyphs";
import {
  appendHistory,
  defaultHistory,
  mergeHistory,
  parseHistoryEntry,
  validateHistoryDoc,
  type HistoryDoc,
} from "./history";
import { applySettle, LANE_D_NO_TICK, type SettleInput } from "./settle";
import {
  BACKUP_OF,
  SAVE_LOCAL_KEY,
  closeSaveDb,
  deleteRecord,
  readRecord,
  runTx,
  type PrimaryStore,
} from "./storage";
import { STARTER_CREATURE_ID } from "./unlocks";
import {
  CONTENT_ID_UNRESOLVED_REASON,
  MIGRATION_FAILED_REASON,
  NEWER_THAN_BUILD_REASON,
  copyToQuarantine,
  reasonForF2,
  type F2Detector,
  type QuarantineReason,
} from "./quarantine";
import type { CharacterDoc, ProfileDoc, SaveEnvelope, SettingsDoc } from "./types";
import {
  validateCharacterDoc,
  validateProfileDoc,
  validateSettingsDoc,
  type SaveRepair,
  type SaveValidationOutcome,
} from "./validate";

/* ------------------------------------------------------------------ *
 * lane-D channel (02 §8.1.1 via core/contracts: "Lane D is emitted by  *
 * services/save directly and does not use this sink", core/contracts   *
 * EventSink header; core/events LANE_D_EVENTS is the owner's  *
 * list of exactly these two kinds — pinned against the union below     *
 * by tests/save/service/lane-d.test.ts)                               *
 * ------------------------------------------------------------------ */

/** The two lane-D kinds, `core/events/index.ts`. */
export type LaneDEventKind = "RunResultCommitted" | "CreatureUnlocked";

/* ------------------------------------------------------------------ *
 * §6.6 content-id passes — the injectable registry seam               *
 * ------------------------------------------------------------------ */

/**
 * The running-registry existence checks §6.6.2-§6.6.3 require ("each
 * remaining id is resolved against the running registry", `12-save.md`).
 * The creature/meta/stage/character registries do not exist in the tree yet
 * (content today registers abilities/evolutions/upgrades only), so the
 * resolver is INJECTED: with no resolver the pass is identity, because
 * dropping ids with no registry to consult would silently delete earned data
 * — the exact §6.8 "nothing it already holds is lost" violation the load
 * contract forbids. **ESCALATION:** when those registries land, the L6
 * composition root must pass one in; the pass is unexercised until then
 * (its logic is pure and unit-tested with a fake resolver).
 */
export interface SaveContentResolver {
  hasCreatureId(id: string): boolean;
  hasStageId(id: string): boolean;
  hasCharacterId(id: string): boolean;
}

/** `services/save/content-migration.ts`'s declared shape (§6.6). */
export interface ContentIdMigration {
  readonly fromId: string;
  readonly toId: string;
  readonly sinceContentVersion: string;
}

/**
 * EMPTY in MVP (S6.6 `12-save.md` — "EMPTY in MVP"). `content-migration.ts`
 * is owned by another module; the chain's consumer here treats the table as the
 * constructor option it must stay (data, not logic — `12-save.md` §6.6).
 */
export const CONTENT_ID_MIGRATIONS: readonly ContentIdMigration[] = [];

/* ------------------------------------------------------------------ *
 * public outcome shapes                                                *
 * ------------------------------------------------------------------ */

/** §11.1 — the guarded no-op returns `{ alreadySettled: true }`; a commit returns the §3.5 step-7 shape. */
export type SettleResult =
  | {
      readonly alreadySettled: false;
      readonly runId: number;
      readonly essenceAdded: number;
      readonly newBalance: number;
      /** What the run's loot credit did (R-23.14); absent when it did nothing worth listing (an empty or missing ledger). */
      readonly loot?: LootCreditReport;
    }
  | { readonly alreadySettled: true };

/**
 * The result of {@link SaveService.settleCharacterRank} — the T5 D8-only write
 * (`12-save.md` §8.1's T5 row, §8.1.1's case table, §8.1.2 clauses 1–2).
 *
 * `written` names what the caller can treat as durable: the promise resolves
 * only after `runTx` resolved, and `runTx` resolves only after `tx.done`
 * (`storage.ts` header, §8.3 step 4), so `written: true` means committed.
 * `written: false` with `reason: "unchanged"` is the no-op arm — the record on
 * disk already holds these values, and a durable write is an event, not a
 * ceremony (§8.1's "a durable write happens on exactly six events").
 * `written: false` with `reason: "rejected"` is the §7.4 arm: the
 * document is structurally not a `CharacterDoc`, so nothing was written.
 * `written: false` with `reason: "store-unavailable"` is the honest base-read
 * arm: `getCharacter` swallows a store READ failure into `F1-fresh` +
 * `storeError` (its S6.10 scoping, mirroring §7.1 step 1), so the record's
 * disk content is UNKNOWN — `"unchanged"` would claim equality against bytes
 * no read confirmed, and writing would risk a §9.6 promote that destroys
 * unseen previous bytes (or writes a default, which §6.8 forbids). This
 * module's read-failure philosophy is outcome-level, not a throw — `load`
 * flags the same failure as `storeError` + `NOTICE_F1_STORE` inside its
 * `LoadOutcome` — so this port flags it in the result value too.
 *
 * There is deliberately **no dedupe arm**: §6.9.3 states that "D8 adds no
 * second idempotency key and no second guard", because on the local-profile
 * path the D8 write rides the account settle's `lastSettledRunId` guard. A
 * guest settle has no account write to ride, so the guard cannot cover it
 * (§8.1.2 leaves it that way); the caller fires it once per run and
 * the fold the lab uses is
 * idempotent by construction (max-folds only) precisely because no durable
 * per-run key exists in D8 to hold one.
 */
export type CharacterRankWrite =
  | { readonly written: true; readonly charId: string; readonly doc: CharacterDoc }
  | { readonly written: false; readonly charId: string; readonly reason: "unchanged" }
  | {
      readonly written: false;
      readonly charId: string;
      readonly reason: "rejected";
      readonly detail: string;
    }
  | {
      readonly written: false;
      readonly charId: string;
      readonly reason: "store-unavailable";
      readonly detail: string;
    };

/** The §7.1/§7.3 load outcome, machine-readable (the player-facing lines are `notice`, verbatim §7.3/§9.6 strings; the SURFACE is `08`'s — H-12.a, `12-save.md`). */
export type LoadOutcome =
  | { readonly class: "loaded"; readonly notice: null; readonly writeBack: false }
  | {
      readonly class: "migrated";
      readonly from: string;
      readonly notice: null;
      readonly writeBack: true;
      readonly repairs: readonly SaveRepair[];
    }
  | {
      readonly class: "repaired";
      readonly notice: null;
      readonly writeBack: true;
      readonly repairs: readonly SaveRepair[];
    }
  | { readonly class: "recovered"; readonly notice: string | null; readonly writeBack: false }
  | {
      readonly class: "recovered-repaired";
      readonly notice: string | null;
      readonly writeBack: true;
      readonly repairs: readonly SaveRepair[];
    }
  | {
      readonly class: "F1-fresh";
      readonly storeError: boolean;
      readonly notice: string | null;
      readonly writeBack: false;
    }
  | {
      readonly class: "F4-refused";
      readonly saveVersion: string;
      readonly notice: string | null;
      readonly writeBack: false;
    }
  | {
      readonly class: "F5-refused";
      readonly detail: string;
      readonly notice: string | null;
      readonly writeBack: false;
    }
  // Profile F6 WRITES the fresh default (§9.3); settings F6 reads the
  // default without writing (module-header silence note) — hence boolean.
  | { readonly class: "F6-fresh"; readonly notice: string | null; readonly writeBack: boolean };

/**
 * Why a profile write was refused: no load has read the stored record yet
 * (`"not-loaded"`: the service has not finished a first load, or its first load
 * threw before installing), or the load that produced the cached profile did not
 * read it (`12-save.md` §6.4, §7.3 F4/F5, §9.3, and §7.1 step 1 for a failed
 * read). Either way the cache holds an in-memory default or nothing, so writing
 * it would rotate over bytes this session never saw.
 */
export class ProfileWriteRefusedError extends Error {
  constructor(
    readonly reason: "not-loaded" | "read-failed" | "newer-than-build" | "migration-failed",
  ) {
    super(
      reason === "not-loaded"
        ? "SaveService: profile write refused (not-loaded) — no load has read the stored " +
            "record yet, so it is left untouched; a successful load() lifts the refusal " +
            "(12-save.md §6.4, §7.3, §9.3)"
        : `SaveService: profile write refused (${reason}) — the stored record was not read by ` +
            "this session's load and is left untouched; a successful load() lifts the refusal " +
            "(12-save.md §6.4, §9.3)",
    );
    this.name = "ProfileWriteRefusedError";
  }
}

/**
 * The settings twin of {@link ProfileWriteRefusedError}: no `loadSettings()` has
 * read the stored settings record yet (`"not-loaded"`), or `loadSettings()`
 * installed an in-memory default without reading it (F1 read failure, F4, F5), so
 * a settings write is refused rather than rotated over bytes this session never
 * saw (`12-save.md` §6.4, §7.3, §9.3, §10.2). A later `loadSettings()` that reads
 * the record lifts it.
 */
export class SettingsWriteRefusedError extends Error {
  constructor(readonly reason: ProfileWriteRefusedError["reason"]) {
    super(
      reason === "not-loaded"
        ? "SaveService: settings write refused (not-loaded) — no loadSettings() has read the " +
            "stored record yet, so it is left untouched; a successful loadSettings() lifts " +
            "the refusal (12-save.md §6.4, §7.3, §9.3)"
        : `SaveService: settings write refused (${reason}) — the stored record was not read by ` +
            "this session's loadSettings() and is left untouched; a successful loadSettings() " +
            "lifts the refusal (12-save.md §6.4, §9.3)",
    );
    this.name = "SettingsWriteRefusedError";
  }
}

/** What `loadProfile`/`loadSettings` hand the app: the document + its §7.1 outcome. */
export interface LoadResult<T> {
  readonly doc: T;
  readonly load: LoadOutcome;
}

/** Outcome of {@link SaveService.applyRemote}. */
export type ApplyRemoteResult =
  | { readonly applied: true }
  | { readonly applied: false; readonly reason: "invalid" | "newer" | "write-failed" };

/**
 * `10` §11's three members. It lives HERE, not in `core/contracts`,
 * because its signatures name `ProfileDoc` (L3) and `RunResult` (L2) and
 * core imports NOTHING from above L0 (core/contracts header records exactly
 * this and defers the boundary; the one appended comment line there points
 * here). `Profile` in `10`'s text is `ProfileDoc` (12 §12.1's consumer echo
 * already spells it that way, `12-save.md`); `SettleResult` is `10`'s
 * name for `12` §3.5 step 7's shape (`12-save.md`). Purchase/settings/
 * character reads are concrete `SaveService` methods, NOT boundary members —
 * no widening (`10` §11 hard rule 3); the 12 §12.1 six-member divergence
 * stays recorded-not-fixed for `10`'s owner.
 */
export interface SaveBoundary {
  loadProfile(): Promise<ProfileDoc | null>;
  saveProfile(p: ProfileDoc): Promise<void>; // called ONLY by services/save (10 §11)
  settleRun(result: SettleInput): Promise<SettleResult>;
}

/* ------------------------------------------------------------------ *
 * player-facing lines — §7.3 table + §9.6, verbatim *
 * ------------------------------------------------------------------ */

export const NOTICE_F1_STORE = "Starting a new profile.";
export const NOTICE_F2_RECOVERED = "We recovered your progress from a backup.";
export const NOTICE_F4_NEWER =
  "This save was made by a newer version of the game and can't be opened here. Your progress is preserved but not loaded.";
export const NOTICE_F5_MIGRATION =
  "Your saved progress is from an older format we couldn't upgrade. A fresh profile was started; your old save is kept for support.";
export const NOTICE_F6_UNREADABLE =
  "Your saved progress could not be read. A fresh profile was started.";
export const NOTICE_CHARACTER_RECOVERED = "We recovered that character's progress from a backup.";
export const NOTICE_CHARACTER_RESET =
  "A character's saved progress could not be read; its record was reset.";

/* ------------------------------------------------------------------ *
 * the typed rejection of a caller-supplied document (§7.4)       *
 * ------------------------------------------------------------------ */

/** What a rejected input violates. One member today; the discriminant is the
 * extension point (the `SaveStorageErrorKind` pattern, `storage.ts`). */
export type SaveInputRejectionKind = "not-a-settings-record";

/**
 * The typed rejection `saveSettings` returns on a document that is
 * structurally not a settings record (§7.4: "structurally not a
 * profile … repair is not possible at field level").
 *
 * WHY A CLASS AND NOT `new Error(\`… (${reason})\`)`: the message was the
 * ONLY carrier of the reason, so the caller's only way to branch on it was to
 * substring-match English prose — the failure mode this module already
 * rejected for its storage door, where every contract violation is a
 * `SaveStorageError` with a `kind` discriminant (`storage.ts`). Same
 * convention, same reason: `catch` sites branch on `.kind`, and `.reason`
 * stays the human-readable half (the validator's own words, with the doc line
 * it cites). The `message` keeps its old text so any existing log-scraping
 * stays valid while the typed field is added.
 */
export class SaveInputRejectedError extends Error {
  readonly kind: SaveInputRejectionKind;
  readonly reason: string;

  constructor(kind: SaveInputRejectionKind, reason: string) {
    super(`saveSettings: input rejected (${reason})`);
    this.name = "SaveInputRejectedError";
    this.kind = kind;
    this.reason = reason;
  }
}

/* ------------------------------------------------------------------ *
 * the pure per-record pipeline (§13.1 — a pure function over   *
 * stored bytes; the service wires it to the adapter)                   *
 * ------------------------------------------------------------------ */

/** One record's §7.1 steps 2–6 outcome, before the F-class policy chooses recovery. */
type AttemptFail = "decode" | "integrity" | "payload-reject" | "newer" | "chain-gap" | "step-threw";

type Attempt<T> =
  | {
      readonly ok: true;
      readonly doc: T;
      readonly envelope: ParsedEnvelope<unknown>;
      readonly migratedFrom: string | null;
      readonly repairs: readonly SaveRepair[];
    }
  | {
      readonly ok: false;
      readonly fail: AttemptFail;
      readonly detail: string;
      readonly saveVersion?: string;
    };

interface AttemptOptions {
  /** Validate the payload (profile/settings/character). */
  validate(raw: unknown): SaveValidationOutcome<unknown>;
  /** §6.6 id pass BEFORE validation (identity when no resolver). */
  idPass?(payload: Record<string, unknown>): {
    payload: Record<string, unknown>;
    dropped: readonly string[];
  };
  /** The record kind's migration chain (§16.2): every kind walks its own. */
  chain: readonly MigrationChainEntry[];
}

/**
 * Whether stored bytes decode as an envelope whose digest matches (§7.1 step 2).
 * The §8.3 promote copies only such a record into the backup slot: after an F2
 * recovery the primary still holds the corrupt bytes (§9.3), and promoting them
 * would replace the good backup the load just recovered from (§9.2 keeps the
 * previous COMMITTED record, not whatever the slot holds).
 */
function isIntactRecord(raw: unknown): boolean {
  const parsed = parseEnvelope<unknown>(raw);
  return (
    parsed.ok &&
    fnv1a64Hex(canonicalPayload(parsed.envelope.payload)) === parsed.envelope.integrity.value
  );
}

/**
 * §7.1 steps 2–6 over ONE stored record, pure over data: parse → integrity →
 * version → chain → id pass → validate. Never throws; a step THROW (the
 * §6.3.3 reject channel my T2 steps use) is caught HERE and reported as
 * `step-threw` (F5 material, §6.4) — catching it is the loader's job
 * precisely because the loader owns the F-class (`migrations/index.ts`
 * runChain's documented contract).
 */
function attemptRecord<T>(raw: string, options: AttemptOptions): Attempt<T> {
  const parsed = parseEnvelope<unknown>(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      fail: "decode",
      detail: parsed.failures.map((f) => `${f.path}: ${f.message}`).join("; "),
    };
  }
  const envelope = parsed.envelope;
  const recomputed = fnv1a64Hex(canonicalPayload(envelope.payload));
  if (recomputed !== envelope.integrity.value) {
    return {
      ok: false,
      fail: "integrity",
      detail: `stored ${envelope.integrity.value}, recomputed ${recomputed}`,
    };
  }

  let payload: unknown = envelope.payload;
  let envelopeOut: ParsedEnvelope<unknown> = envelope;
  let migratedFrom: string | null = null;

  const plan = planSteps(envelope.saveVersion, SAVE_VERSION, options.chain);
  if (!plan.ok) {
    if (plan.reason === "newer-than-build") {
      return {
        ok: false,
        fail: "newer",
        detail: `record ${plan.saveVersion} > build ${plan.buildVersion}`,
        saveVersion: plan.saveVersion,
      };
    }
    if (plan.reason === "chain-gap") {
      return {
        ok: false,
        fail: "chain-gap",
        detail: `no step bridges ${plan.from} → ${plan.buildVersion}`,
      };
    }
    return {
      ok: false,
      fail: "decode",
      detail: `unparseable saveVersion ${JSON.stringify(plan.value)}`,
    };
  }
  if (plan.steps.length > 0) {
    try {
      // runChain returns ok for an ok-plan (a failure arm can only restate
      // the plan's failure, excluded above) and deliberately PROPAGATES a
      // step throw — catching and routing it to F5 is this loader's §6.4
      // duty (`migrations/index.ts` runChain header).
      const run = runChain(envelope as SaveEnvelope<unknown>, plan);
      if (!run.ok) {
        // Unreachable for an ok-plan (runChain's failure arms restate the
        // plan's failure, excluded above) — kept for the total-function
        // contract rather than cast away.
        return { ok: false, fail: "chain-gap", detail: `chain refused mid-walk: ${run.reason}` };
      }
      migratedFrom = envelope.saveVersion;
      envelopeOut = run.envelope as unknown as ParsedEnvelope<unknown>;
      payload = run.envelope.payload;
    } catch (error) {
      return {
        ok: false,
        fail: "step-threw",
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  }

  const idPassResult =
    options.idPass && payload !== null && typeof payload === "object" && !Array.isArray(payload)
      ? options.idPass(payload as Record<string, unknown>)
      : null;
  if (idPassResult !== null) payload = idPassResult.payload;

  const validation = options.validate(payload);
  if (validation.status === "reject") {
    return { ok: false, fail: "payload-reject", detail: validation.reason };
  }
  const repairs: SaveRepair[] = [
    ...(idPassResult !== null && idPassResult.dropped.length > 0
      ? idPassResult.dropped.map<SaveRepair>((path) => ({
          path,
          action: "entry-dropped",
          rule: "12-save.md §6.6 (§6.6.3 unresolvable-id drop)",
          from: "<unresolvable id>",
          to: undefined,
        }))
      : []),
    ...(validation.status === "repaired" ? validation.repairs : []),
  ];
  return { ok: true, doc: validation.value as T, envelope: envelopeOut, migratedFrom, repairs };
}

/**
 * §6.6.1 step 1-3 over the `characters` store's KEYS — pure over an id list
 * (§13.1: "a pure function over a list of ids … that needs no
 * adapter at all"). The migration table rewrites a key only when its
 * `sinceContentVersion` is newer than the save's contentVersion; the doc
 * gives no comparator for the opaque hash strings (ESCALATION), so with a
 * table entry present and no `isSinceNewer` supplied the rewrite is SKIPPED
 * (conservative: never rewrite a key on an undecidable gate). With MVP's
 * EMPTY table the pass is identity by construction.
 */
export function rewriteCharacterKeys(
  keys: readonly string[],
  migrations: readonly ContentIdMigration[],
  savedContentVersion: string | undefined,
  isSinceNewer?: (since: string, saved: string) => boolean,
): { kept: readonly string[]; remapped: Record<string, string>; dropped: readonly string[] } {
  const remapped: Record<string, string> = {};
  const dropped: string[] = [];
  const kept: string[] = [];
  for (const key of keys) {
    const entry = migrations.find((m) => m.fromId === key);
    if (entry === undefined) {
      kept.push(key);
      continue;
    }
    const gate =
      savedContentVersion !== undefined &&
      isSinceNewer !== undefined &&
      isSinceNewer(entry.sinceContentVersion, savedContentVersion);
    if (!gate) {
      kept.push(key); // gate unproven (or unprovable) → no rewrite (§13.x honesty; module header)
      continue;
    }
    if (kept.includes(entry.toId) || Object.values(remapped).includes(entry.toId)) {
      // §6.6.1 step 3 collision: merge-with-max is done by the caller over
      // VALUES; at key level the rewritten key merges INTO the target, so
      // this source key disappears (the caller writes one record, deletes
      // the other, in one repair transaction).
      dropped.push(key);
      continue;
    }
    kept.push(entry.toId);
    remapped[key] = entry.toId;
  }
  return { kept, remapped, dropped };
}

/* ------------------------------------------------------------------ *
 * the service                                                          *
 * ------------------------------------------------------------------ */

/** Construction seam: registry + migration table are app-supplied data (§6.6); `log` is the §7.5 diagnostics channel. */
export interface SaveServiceOptions {
  readonly resolver?: SaveContentResolver;
  readonly migrations?: readonly ContentIdMigration[];
  log?(entry: Record<string, unknown>): void;
}

/** §8.2 — the settings debounce window, named where it is used. */
export const SETTINGS_DEBOUNCE_MS = 400;

type WriteStore = Extract<PrimaryStore, "profile" | "settings">;
/**
 * the stores whose writes ride a per-store serialized tail. The
 * trigger queue (`requestWrite`) covers the two cached stores; `characters`
 * carries no single cache (per-key records, §8.4 "the queue serialises
 * transactions, not mutations — mutations are per-record"), so it gets the
 * tail alone: recovery writes, repair write-backs, §6.6.1 key-pass deletes
 * and the merge are ORDERED against everything else on the store without
 * coalescing (each carries a fixed payload — the §8.2 merge has nothing to
 * merge). §8.4's "at most one transaction is open" per store then holds for
 * every opener path inside this class, not just the trigger queue.
 */
type QueueableStore = WriteStore | "characters" | "history";

/**
 * The single save writer (R-18.8). ONE instance per session (MVP assumes one
 * tab, §9.5); the L6 composition root owns it behind `SaveBoundary` (IR-12).
 */
export class SaveService implements SaveBoundary {
  private readonly resolver: SaveContentResolver | undefined;
  private readonly migrations: readonly ContentIdMigration[];
  private readonly log: (entry: Record<string, unknown>) => void;

  private profile: ProfileDoc | null = null;
  /**
   * Starts `"not-loaded"`: no load has read the stored record, so every profile
   * write is refused ({@link ProfileWriteRefusedError}). Also set when a `load()`
   * installs an in-memory default WITHOUT having read the record (F1 read failure,
   * F2 whose backup read failed, F4, F5). Cleared only when a load installs a
   * document it did read (or F1-absent, F6). Assigned solely by `installProfile`,
   * so it holds before and during the first load, through a reload in flight, and
   * after a load that threw before installing.
   */
  private profileWriteRefusal: ProfileWriteRefusedError["reason"] | null = "not-loaded";
  /** §8.4 — "restores the cached document from the last committed snapshot". */
  private lastCommittedProfile: ProfileDoc | null = null;
  private settingsDoc: SettingsDoc | null = null;
  /** The settings twin of `profileWriteRefusal` (starts `"not-loaded"`); assigned solely by `installSettings`. */
  private settingsWriteRefusal: SettingsWriteRefusedError["reason"] | null = "not-loaded";
  /**
   * the settings sibling of `lastCommittedProfile`: the last value
   * that actually lives on disk (set from the record `loadSettings` read and
   * by each committed settings write). §8.4's "cache never ahead of disk"
   * (applied per §10.2's per-record reading) requires a FAILED
   * settings write to roll the cache back to THIS, not to leave the failed
   * document in place as if it had committed.
   */
  private lastCommittedSettings: SettingsDoc | null = null;
  /** The profile record's `contentVersion`, kept for the §6.6.1 key-pass gate + §6.6.5 report. */
  private savedContentVersion: string | undefined;

  /* §8.4 serial mutex per store: a promise chain; each enqueued
   * write awaits the previous before opening its transaction. `queued` is
   * the COALESCING window (§8.2): callers arriving while a write
   * is queued-but-unstarted join it (it writes the current cache at run
   * time, so nothing is lost); callers arriving after it STARTED chain a
   * fresh transaction behind it — never onto a transaction that already
   * captured the cache. */
  private readonly storeTail: Record<QueueableStore, Promise<void>> = {
    profile: Promise.resolve(),
    settings: Promise.resolve(),
    characters: Promise.resolve(),
    history: Promise.resolve(),
  };
  private readonly storeQueued: Record<WriteStore, Promise<void> | null> = {
    profile: null,
    settings: null,
  };
  /**
   * per-store failure epochs. A write job captures the epoch at
   * enqueue; if a PRIOR queued job on the store failed by the time it runs,
   * this job's cached base was folded on top of that failed write — the
   * rollback already dropped its mutation from the cache, so running it
   * would COMMIT a document that is not what its callers were promised (and
   * stay silent for it: a chained settle would RESOLVE with a
   * `newBalance` for bytes that never landed). Such a job SKIPS: no write,
   * no emission (§11.1 aborted ⇒ no emission), caller rejects, and
   * the §11.3 re-delivery contract re-banks cleanly (the
   * cache rolled back to last-committed means the failed settle's
   * `lastSettledRunId` guard is not set, so a re-delivery re-applies exactly
   * once). Every failed-or-skipped job bumps the epoch, cascading the
   * honesty down the chain; a trigger arriving AFTER a failure captures the
   * current epoch and writes normally (§8.4 "retries once on a
   * subsequent trigger" — asserted live in tests: a fresh settle after the
   * failure commits and emits).
   */
  private readonly storeFailures: Record<WriteStore, number> = { profile: 0, settings: 0 };
  /**
   * `R-15.14` — bumped when a progress reset commits. A load, a character read or a key pass
   * captures it before its first read; a write-back, recovery write or quarantine copy it
   * issues after a reset committed is dropped, so bytes read before the reset never come back.
   */
  private progressEpoch = 0;
  /** Lane-D statements earned by queued profile writes, flushed in enqueue order AFTER commit (§3.5 step 7, 05 §8.2). */
  private pendingEmits: Array<() => void> = [];

  private settingsTimer: ReturnType<typeof setTimeout> | null = null;
  private settingsDeferred: {
    promise: Promise<void>;
    resolve: () => void;
    reject: (e: unknown) => void;
  } | null = null;

  /* §8.5 persistence request: once per session, on the FIRST WRITE only
   * ("not at boot, and never on a load-only path"); outcome recorded,
   * never re-asked, never a gate. */
  private persistState: "unasked" | "requested" | "granted" | "denied" | "unsupported" = "unasked";

  private readonly laneDListeners = new Map<LaneDEventKind, Set<(event: GameEvent) => void>>();
  private readonly profileListeners = new Set<(doc: ProfileDoc | null) => void>();

  constructor(options: SaveServiceOptions = {}) {
    this.resolver = options.resolver;
    this.migrations = options.migrations ?? CONTENT_ID_MIGRATIONS;
    this.log = options.log ?? ((entry) => console.log("[services/save]", entry));
  }

  /* ================= load (§7.1) ================= */

  /**
   * The §7.1 pipeline over `profile`. A clean load writes NOTHING and emits
   * NOTHING (§6.8, §3.5 — asserted both directions in tests: the same
   * assertions go red on a repaired/migrated load that MUST write).
   * `SaveBoundary.loadProfile` below is the owner-signature delegate.
   */
  async load(): Promise<LoadResult<ProfileDoc>> {
    // The write refusal is NOT touched here: it starts "not-loaded", holds through
    // the whole read and is assigned only where a branch below installs its result
    // (`installProfile`), so a write issued before or during the first load, mid-reload,
    // or after a load that threw before installing, still sees it.
    const epoch = this.progressEpoch;
    let primary: string | undefined;
    let storeError = false;
    try {
      // §7.1 step 1 : "If the read itself fails (store missing,
      // quota error, indexedDB unavailable), treat as F1."
      primary = await readRecord("profile", SAVE_LOCAL_KEY);
    } catch (error) {
      storeError = true;
      this.log({
        where: "loadProfile",
        readFailed: error instanceof Error ? error.message : String(error),
      });
    }

    if (primary === undefined) {
      // F1: repair-with-defaults, nothing quarantined, nothing
      // written. Absent is silent — absence and eviction are observational
      // twins at L3 (§8.6) and a true first launch must see NO line
      // ("On first launch: nothing"); a failed READ gets the plain line.
      return this.startUnreadDefault(storeError, epoch);
    }

    const attempt = attemptRecord<ProfileDoc>(primary, this.profileAttemptOptions());

    if (attempt.ok) {
      if (this.resetSince(epoch)) return this.afterReset();
      this.installProfile(attempt.doc, attempt.envelope.contentVersion, null);
      if (
        attempt.envelope.contentVersion !== undefined &&
        attempt.envelope.contentVersion !== CONTENT_VERSION
      ) {
        // §6.6.5 : "reported, not fatal" — log the pair, load proceeds.
        this.log({
          where: "loadProfile",
          contentVersionMismatch: true,
          savedContentVersion: attempt.envelope.contentVersion,
          runningContentVersion: CONTENT_VERSION,
        });
      }
      const changed = attempt.migratedFrom !== null || attempt.repairs.length > 0;
      let load: LoadOutcome;
      if (attempt.migratedFrom !== null) {
        load = {
          class: "migrated",
          from: attempt.migratedFrom,
          notice: null,
          writeBack: true,
          repairs: attempt.repairs,
        };
      } else if (attempt.repairs.length > 0) {
        load = { class: "repaired", notice: null, writeBack: true, repairs: attempt.repairs };
      } else {
        load = { class: "loaded", notice: null, writeBack: false };
      }
      // F3: the repair names its field paths before the write-back
      // that persists them — including on the `migrated` arm, where a repair
      // and a migration can both have happened.
      this.logRepairs("loadProfile", attempt.repairs);
      if (changed) await this.writeBackQuietly("profile"); // §7.1 step 7 T4; never blocks play (§7.5)
      // A reset that commits during the write-back or the key pass erased the record read here (`R-15.14`).
      if (!this.resetSince(epoch)) await this.characterKeyPass(epoch);
      if (this.resetSince(epoch)) return this.afterReset();
      this.notifyProfileChange();
      return { doc: attempt.doc, load };
    }

    if (attempt.fail === "newer") {
      // F4 (§6.4): refuse — quarantine a COPY, the stored
      // record is NEVER overwritten (§6.4, proven by raw re-read in
      // tests), no backup attempt (the record is not corrupt, just newer).
      await this.quarantineCopy(primary, NEWER_THAN_BUILD_REASON, epoch);
      if (this.resetSince(epoch)) return this.afterReset();
      const fresh = defaultProfile();
      this.installProfile(fresh, undefined, "newer-than-build");
      this.log({ where: "loadProfile", fClass: "F4", detail: attempt.detail });
      await this.characterKeyPass(epoch);
      this.notifyProfileChange();
      return {
        doc: fresh,
        load: {
          class: "F4-refused",
          saveVersion: attempt.saveVersion ?? "?",
          notice: NOTICE_F4_NEWER,
          writeBack: false,
        },
      };
    }

    if (attempt.fail === "chain-gap" || attempt.fail === "step-threw") {
      // F5 (§6.4): quarantine reason "migration_failed" — the one
      // doc-NAMED literal, covering BOTH "a step throws" and "the chain
      // cannot bridge the gap"; "(a) leaves the original record on disk
      // untouched" → NO write-back (§6.4, "A failed migration writes
      // nothing"), fresh default in memory only.
      await this.quarantineCopy(primary, MIGRATION_FAILED_REASON, epoch);
      if (this.resetSince(epoch)) return this.afterReset();
      const fresh = defaultProfile();
      this.installProfile(fresh, undefined, "migration-failed");
      this.log({ where: "loadProfile", fClass: "F5", detail: attempt.detail });
      await this.characterKeyPass(epoch);
      this.notifyProfileChange();
      return {
        doc: fresh,
        load: {
          class: "F5-refused",
          detail: attempt.fail,
          notice: NOTICE_F5_MIGRATION,
          writeBack: false,
        },
      };
    }

    // F2: decode / integrity / structurally-not-a-profile (§7.4).
    // Try `profile_backup` — the ONLY backup-fallback class.
    const detector: F2Detector = attempt.fail;
    // The F2 line, symmetric with F4 and F5. It is emitted on
    // the DETECTION, before the backup is tried, because the class that fired
    // is a fact about the primary either way: a successful recovery does not
    // un-corrupt the bytes, and a log that only shows the F6 escalation hides
    // the half of the pair that went bad.
    this.log({ where: "loadProfile", fClass: "F2", detail: attempt.detail });
    let backup: string | undefined;
    try {
      backup = await readRecord("profile_backup", SAVE_LOCAL_KEY);
    } catch (error) {
      // A backup that could not be READ is not an absent backup: the slot may hold
      // the only good copy. Fresh-writing now would rotate the unread primary over
      // it, so the load installs an unwritable default instead (§7.3, §9.3).
      this.log({ where: "loadProfile", backupReadFailed: String(error) });
      return this.startUnreadDefault(true, epoch);
    }
    if (backup !== undefined) {
      const backupAttempt = attemptRecord<ProfileDoc>(backup, this.profileAttemptOptions());
      if (backupAttempt.ok) {
        if (this.resetSince(epoch)) return this.afterReset();
        this.installProfile(backupAttempt.doc, backupAttempt.envelope.contentVersion, null);
        // "treat the primary as corrupt" (§7.3) — it stays in place
        // untouched; §9.3 quarantines only F2-WITH-BAD-BACKUP, so
        // NOTHING is quarantined and nothing written unless the backup
        // itself needed migration/repair (then that changed doc is earned
        // write-back material, §7.1 step 7).
        const changed = backupAttempt.migratedFrom !== null || backupAttempt.repairs.length > 0;
        const load: LoadOutcome = changed
          ? {
              class: "recovered-repaired",
              notice: NOTICE_F2_RECOVERED,
              writeBack: true,
              repairs: backupAttempt.repairs,
            }
          : { class: "recovered", notice: NOTICE_F2_RECOVERED, writeBack: false };
        this.logRepairs("loadProfile", backupAttempt.repairs, "profile_backup");
        if (changed) await this.writeBackQuietly("profile");
        if (!this.resetSince(epoch)) await this.characterKeyPass(epoch);
        if (this.resetSince(epoch)) return this.afterReset();
        this.notifyProfileChange();
        return { doc: backupAttempt.doc, load };
      }
      // F6: both slots bad → BOTH quarantined (their own detector
      // reasons), then — §9.3, the one class where it applies —
      // "A fresh profile is written to `profile` only after the quarantine
      // copy is committed".
      await this.quarantineCopy(primary, reasonForF2(detector), epoch);
      await this.quarantineCopy(backup, this.reasonForFailure(backupAttempt), epoch);
      return this.startFreshF6(
        defaultProfile(),
        `both slots bad (primary: ${detector}; backup: ${this.reasonForFailure(backupAttempt)})`,
        epoch,
      );
    }

    // No backup slot at all: the F2 fallback target is absent — same
    // outcome as backup-bad (fresh + primary quarantined), F6 wording fits
    // ("could not be read"). Escalated silence: §7.3 F6 assumes a backup
    // exists; first-generation records have none.
    await this.quarantineCopy(primary, reasonForF2(detector), epoch);
    return this.startFreshF6(
      defaultProfile(),
      `no backup slot to fall back to (primary: ${detector})`,
      epoch,
    );
  }

  /** `SaveBoundary` member, owner signature (10 §11): the rich §7.1 outcome lives on `load()`; the local pipeline NEVER returns null (§7.5 "Never block play" — the `| null` arm belongs to a future remote implementation, §12.2). */
  async loadProfile(): Promise<ProfileDoc | null> {
    return (await this.load()).doc;
  }

  /* ================= write trigger T1 (§8.1) ================= */

  /**
   * T1 — settle (§11.1). Guarded BEFORE it mutates via `applySettle`'s
   * duplicate arm (same `runSeed` ⇒ input reference + `null` event ⇒ NO
   * write, NO emission — "a no-op settle emits nothing"). A
   * real settle: ONE profile transaction (§11.2 — `lastSettledRunId` rides
   * inside the payload = same tx); emissions happen AFTER the
   * commit only (`05`), in statement order: `RunResultCommitted` — the
   * value `settle.ts` BUILT, published untouched (tick sentinel included;
   * the service does not rebuild it) — then one `CreatureUnlocked` per
   * creature NEWLY in D3 (before/after diff; the starter is in every
   * before-set by the §5.4 invariant, so it can never appear).
   * Aborted write ⇒ no emission (the captured emitters are discarded) and
   * the rolled-back `lastSettledRunId` makes a re-delivered settle of the
   * same run re-apply — "banked exactly once, or zero times — never twice"
   * (§11.3). The `characters[charId]` half of §8.1's T1 row is not this
   * method's: it is the second, separate transaction of the same settle
   * (§6.9; §8.1 "these are two transactions and not one"), issued through
   * {@link settleCharacterRank} with the creature id the caller started the
   * run with. The tier inside that record stays as read (module header).
   */
  async settleRun(result: SettleInput): Promise<SettleResult> {
    // Read-modify-write WITHOUT an interleaved await: the cache is read
    // synchronously here and written synchronously below, so a synchronous
    // burst of settles chains its folds through the cache (three bankings,
    // no lost updates — §8.4's mutex protects transactions; this protects
    // the read-modify-write itself). The cold path's `await load()` yields
    // before any base is read. (Caught by tests/save/service/queue.test.ts:
    // an earlier shape `await`ed a profile getter first and burst-settling
    // lost two of three earnings.)
    if (this.profile === null) await this.load();
    const base = this.profile as ProfileDoc;
    const settled = applySettle(base, result);
    if (settled.event === null) return { alreadySettled: true };

    const before = new Set(base.unlocks.ownedCreatureIds);
    const newly = settled.doc.unlocks.ownedCreatureIds.filter((id) => !before.has(id));

    this.profile = settled.doc;
    const committedEvent = settled.event;
    this.pendingEmits.push(() => this.publishLaneD(committedEvent));
    for (const creatureId of newly) {
      this.pendingEmits.push(() =>
        this.publishLaneD({
          kind: "CreatureUnlocked",
          tick: LANE_D_NO_TICK,
          creatureId: creatureId as CreatureId,
          runId: result.runSeed,
        }),
      );
    }
    await this.requestWrite("profile");
    this.notifyProfileChange();
    return {
      alreadySettled: false,
      runId: committedEvent.runId,
      essenceAdded: committedEvent.essenceAdded,
      newBalance: committedEvent.newBalance,
      ...(settled.loot === null || !lootReportHasNews(settled.loot) ? {} : { loot: settled.loot }),
    };
  }

  /* ================= camp operations (§16.4): equip, upgrade, reroll, salvage ================= */

  /**
   * One camp operation as one atomic profile write (§16.4, §8.3), through the same
   * read-modify-write contract and queue as {@link settleRun}: a refusal changes and writes
   * nothing; an `ok` result replaces the cached document and rides one profile transaction.
   * No lane-D event is emitted (§16.4 names none).
   */
  private async applyCampOp<
    T extends { readonly ok: true; readonly doc: ProfileDoc } | { readonly ok: false },
  >(op: (base: ProfileDoc) => T): Promise<T> {
    if (this.profile === null) await this.load();
    const result = op(this.profile as ProfileDoc);
    if (!result.ok) return result;
    this.profile = result.doc;
    await this.requestWrite("profile");
    this.notifyProfileChange();
    return result;
  }

  /** R-23.1 — equip item `uid` for `classId`. */
  equipItem(classId: string, uid: number): Promise<ReturnType<typeof equipItem>> {
    return this.applyCampOp((base) => equipItem(base, classId, uid));
  }

  /** R-23.1 — empty a slot of `classId`'s equipped set. */
  unequipSlot(classId: string, slot: GearSlot): Promise<ReturnType<typeof unequipSlot>> {
    return this.applyCampOp((base) => unequipSlot(base, classId, slot));
  }

  /** R-23.6, R-23.24 — one upgrade attempt on item `uid`. */
  upgradeItem(uid: number): Promise<ReturnType<typeof upgradeItem>> {
    return this.applyCampOp((base) => upgradeItem(base, uid));
  }

  /** R-23.35 — awaken item `uid` by one star at its level cap. */
  awakenItem(uid: number): Promise<ReturnType<typeof awakenItem>> {
    return this.applyCampOp((base) => awakenItem(base, uid));
  }

  /** R-23.27 — repair broken item `uid` with a Mending Sigil. */
  repairItem(uid: number): Promise<ReturnType<typeof repairItem>> {
    return this.applyCampOp((base) => repairItem(base, uid));
  }

  /** R-23.20 — reroll affix `affixIndex` of item `uid`. */
  rerollAffix(uid: number, affixIndex: number): Promise<ReturnType<typeof rerollAffix>> {
    return this.applyCampOp((base) => rerollAffix(base, uid, affixIndex));
  }

  /** R-23.7 — salvage unequipped item `uid`. */
  salvageItem(uid: number): Promise<ReturnType<typeof salvageItem>> {
    return this.applyCampOp((base) => salvageItem(base, uid));
  }

  /** R-23.40 — socket glyph `glyphUid` in weapon `itemUid`, or take it out with `null`. */
  socketGlyph(glyphUid: number, itemUid: number | null): Promise<ReturnType<typeof socketGlyph>> {
    return this.applyCampOp((base) => socketGlyph(base, glyphUid, itemUid));
  }

  /** R-23.41 — fuse glyph `glyphUid` with a loose glyph of its trait and level, paying ink. */
  fuseGlyph(glyphUid: number): Promise<ReturnType<typeof fuseGlyph>> {
    return this.applyCampOp((base) => fuseGlyph(base, glyphUid));
  }

  /** R-23.41 — reroll glyph `glyphUid`'s sub-trait, paying ink. */
  rerollGlyph(glyphUid: number): Promise<ReturnType<typeof rerollGlyph>> {
    return this.applyCampOp((base) => rerollGlyph(base, glyphUid));
  }

  /** R-22.13, R-22.14 — allocate node `nodeId` of `classId`'s tree, paying Essence. */
  allocateTreeNode(classId: string, nodeId: string): Promise<ReturnType<typeof allocateTreeNode>> {
    return this.applyCampOp((base) => allocateTreeNode(base, classId, nodeId));
  }

  /** R-22.4 — reset `classId`'s tree and refund its Essence. */
  resetSkillTree(classId: string): Promise<ReturnType<typeof resetSkillTree>> {
    return this.applyCampOp((base) => resetSkillTree(base, classId));
  }

  /** `SaveBoundary.saveProfile` (10 §11, "called ONLY by services/save") — real queue write, no extra policy. */
  async saveProfile(p: ProfileDoc): Promise<void> {
    this.profile = p;
    await this.requestWrite("profile");
    this.notifyProfileChange();
  }

  /* ================= settings (§10), T3 debounced ================= */

  /** The same §7.1 pipeline over `settings`; §10.2: EVERY failure class ends at `defaultSettings()`, and settings failures never touch `profile` (separate records — structural). Notices: null — "A settings loss is never reported as a progression problem"; the lines above are progression-worded, and inventing settings copy is 08's surface call (escalated). */
  async loadSettings(): Promise<LoadResult<SettingsDoc>> {
    // As in `load()`: the refusal starts "not-loaded" and is assigned only by
    // `installSettings`, never at entry.
    const epoch = this.progressEpoch;
    let raw: string | undefined;
    let storeError = false;
    try {
      raw = await readRecord("settings", SAVE_LOCAL_KEY);
    } catch (error) {
      storeError = true;
      this.log({ where: "loadSettings", readFailed: String(error) });
    }
    if (raw === undefined) {
      // A failed read means a record may exist that this load never saw (no
      // bytes were obtained, so there is nothing to quarantine either).
      return this.startUnreadSettings(storeError);
    }
    const attempt = attemptRecord<SettingsDoc>(raw, this.settingsAttemptOptions());
    if (attempt.ok) {
      this.installSettings(attempt.doc, null);
      const changed = attempt.migratedFrom !== null || attempt.repairs.length > 0;
      const load: LoadOutcome =
        attempt.migratedFrom !== null
          ? {
              class: "migrated",
              from: attempt.migratedFrom,
              notice: null,
              writeBack: true,
              repairs: attempt.repairs,
            }
          : attempt.repairs.length > 0
            ? { class: "repaired", notice: null, writeBack: true, repairs: attempt.repairs }
            : { class: "loaded", notice: null, writeBack: false };
      this.logRepairs("loadSettings", attempt.repairs);
      if (changed) await this.writeBackQuietly("settings");
      return { doc: attempt.doc, load };
    }
    if (attempt.fail === "newer") {
      await this.quarantineCopy(raw, NEWER_THAN_BUILD_REASON, epoch);
      const fresh = defaultSettings();
      this.installSettings(fresh, "newer-than-build");
      // The settings reader names its refusals exactly as the profile reader
      // does, because §7.5 asks every load outcome for "the field path, the
      // class, and the outcome" on the log. The reader that RESETS YOUR CONTROLS
      // must not be silent: a refusal that left the diagnostics channel as empty
      // as a first launch would leave nothing an operator could search for when
      // a player's key bindings reverted. Same shape as the profile lines — `where`, `fClass`,
      // `detail` — so one log filter finds refusals in every store.
      this.log({ where: "loadSettings", fClass: "F4", detail: attempt.detail });
      return {
        doc: fresh,
        load: {
          class: "F4-refused",
          saveVersion: attempt.saveVersion ?? "?",
          notice: null,
          writeBack: false,
        },
      };
    }
    if (attempt.fail === "chain-gap" || attempt.fail === "step-threw") {
      await this.quarantineCopy(raw, MIGRATION_FAILED_REASON, epoch);
      const fresh = defaultSettings();
      this.installSettings(fresh, "migration-failed");
      this.log({ where: "loadSettings", fClass: "F5", detail: attempt.detail });
      return {
        doc: fresh,
        load: { class: "F5-refused", detail: attempt.fail, notice: null, writeBack: false },
      };
    }
    // F2 on detection, before the backup is tried — the profile rule
    // for the same reason: what fired on the primary is a fact
    // whether or not the backup saves the load.
    this.log({ where: "loadSettings", fClass: "F2", detail: attempt.detail });
    let f6Detail = `no backup slot to fall back to (primary: ${attempt.fail})`;
    let backup: string | undefined;
    try {
      backup = await readRecord("settings_backup", SAVE_LOCAL_KEY);
    } catch (error) {
      // A backup that could not be READ is not an absent one (see `load()`): refuse
      // writes and leave both slots alone rather than rotate over the unseen backup.
      this.log({ where: "loadSettings", backupReadFailed: String(error) });
      return this.startUnreadSettings(true);
    }
    if (backup !== undefined) {
      const backupAttempt = attemptRecord<SettingsDoc>(backup, this.settingsAttemptOptions());
      if (backupAttempt.ok) {
        this.installSettings(backupAttempt.doc, null);
        const changed = backupAttempt.migratedFrom !== null || backupAttempt.repairs.length > 0;
        const load: LoadOutcome = changed
          ? {
              class: "recovered-repaired",
              notice: null,
              writeBack: true,
              repairs: backupAttempt.repairs,
            }
          : { class: "recovered", notice: null, writeBack: false };
        this.logRepairs("loadSettings", backupAttempt.repairs, "settings_backup");
        if (changed) await this.writeBackQuietly("settings");
        return { doc: backupAttempt.doc, load };
      }
      await this.quarantineCopy(raw, reasonForF2(attempt.fail), epoch);
      await this.quarantineCopy(backup, this.reasonForFailure(backupAttempt), epoch);
      f6Detail = `both slots bad (primary: ${attempt.fail}; backup: ${this.reasonForFailure(
        backupAttempt,
      )})`;
    } else {
      await this.quarantineCopy(raw, reasonForF2(attempt.fail), epoch);
    }
    // The settings escalation names itself too, with the same two shapes of
    // detail the profile arm distinguishes.
    this.log({ where: "loadSettings", fClass: "F6", detail: f6Detail });
    // Settings F6: default READ, not written (§5.3 "Defaults are read, never
    // written"; §9.3's fresh-write sentence names the `profile` store only —
    // smallest reversible, escalated in the report).
    const fresh = defaultSettings();
    this.installSettings(fresh, null);
    return { doc: fresh, load: { class: "F6-fresh", notice: null, writeBack: false } };
  }

  /** F1 for settings, and the F2 arm whose backup read threw; see `startUnreadDefault`. */
  private startUnreadSettings(storeError: boolean): LoadResult<SettingsDoc> {
    const doc = defaultSettings();
    this.installSettings(doc, storeError ? "read-failed" : null);
    return { doc, load: { class: "F1-fresh", storeError, notice: null, writeBack: false } };
  }

  /**
   * T3 — settings, debounced (`SETTINGS_DEBOUNCE_MS`, §8.2): rapid
   * calls coalesce to ONE write of the LAST value; `flushSettings()` covers
   * the doc's "On run start or page hide, a pending debounced settings write
   * is flushed immediately" — the app owns those moments; this is
   * the mechanism. The returned promise resolves when THE COALESCED WRITE
   * for this window commits (rejects if it fails). `setTimeout` is legal at
   * L3 — IR-9's eslint scopes cover `src/sim`, `src/content`,
   * `src/services/clock` only (`.eslintrc.cjs` overrides; storage.ts's
   * `Date.now` is the in-layer precedent).
   */
  saveSettings(next: SettingsDoc): Promise<void> {
    const validated = validateSettingsDoc(next);
    if (validated.status === "reject") {
      return Promise.reject(new SaveInputRejectedError("not-a-settings-record", validated.reason));
    }
    // The T3 arm's own F3 line (§7.4, §7.5): a clamped `camSensitivity` or an
    // out-of-set `difficulty` arriving from the options screen is repaired into
    // the durable record, so the repair is logged — otherwise a setting that
    // never persisted as written would be invisible from both ends.
    if (validated.status === "repaired") this.logRepairs("saveSettings", validated.repairs);
    this.settingsDoc = validated.value;
    if (this.settingsTimer !== null) clearTimeout(this.settingsTimer);
    const deferred = this.settingsDeferred ?? this.createSettingsDeferred();
    this.settingsTimer = setTimeout(() => {
      // The caller's rejection already travels on the deferred promise
      // `saveSettings` returned; this catch only stops the timer callback
      // itself raising an unhandled rejection.
      void this.flushSettings().catch(() => undefined);
    }, SETTINGS_DEBOUNCE_MS);
    return deferred.promise;
  }

  /** Flush any pending debounced settings write NOW (run start / page hide, §8.2). No-op when nothing is pending. */
  async flushSettings(): Promise<void> {
    if (this.settingsTimer !== null) {
      clearTimeout(this.settingsTimer);
      this.settingsTimer = null;
    }
    const deferred = this.settingsDeferred;
    if (deferred === null) return;
    this.settingsDeferred = null;
    try {
      await this.requestWrite("settings");
      deferred.resolve();
    } catch (error) {
      deferred.reject(error);
      throw error;
    }
  }

  /**
   * Lifecycle teardown: releases the save layer's one cached database
   * connection (charter §6.2 puts the IndexedDB lifecycle in this layer;
   * `12-save.md` §3.2 is one database). Closing frees the handle, it does not
   * end the service — a later operation, including a pending debounced
   * settings write, transparently opens a fresh connection (storage layer).
   */
  dispose(): Promise<void> {
    return closeSaveDb();
  }

  private createSettingsDeferred(): {
    promise: Promise<void>;
    resolve: () => void;
    reject: (e: unknown) => void;
  } {
    let resolve!: () => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const deferred = { promise, resolve, reject };
    this.settingsDeferred = deferred;
    return deferred;
  }

  /* ================= D8 reads (S6.10 per-record scoping) ================= */

  /**
   * One `characters[id]` through §7.1 steps 2–6, SCOPED to that record
   * (§7.1 step 9: keys eager, records lazy). Missing →
   * `defaultCharacter()`, NO write (§6.8 "Defaults are read, never written").
   * A failure here NEVER touches the profile (§6.10 — separate
   * path by construction; the profile-cached doc is not read or rewritten on
   * any branch below).
   */
  async getCharacter(id: string): Promise<LoadResult<CharacterDoc>> {
    const epoch = this.progressEpoch;
    let raw: string | undefined;
    let storeError = false;
    try {
      raw = await readRecord("characters", id);
    } catch (error) {
      storeError = true;
      this.log({ where: "getCharacter", id, readFailed: String(error) });
    }
    if (raw === undefined) {
      return {
        doc: defaultCharacter(),
        load: { class: "F1-fresh", storeError, notice: null, writeBack: false },
      };
    }
    const attempt = attemptRecord<CharacterDoc>(raw, this.characterAttemptOptions());
    if (attempt.ok) {
      if (attempt.migratedFrom !== null || attempt.repairs.length > 0) {
        // §7.1 step 9: write-back "only for the entries actually
        // loaded and repaired (or migrated, §16.2), never for the whole store". The
        // write rides the characters tail (§8.4 one-open-tx) — a
        // recovery write must not open a second characters transaction next
        // to a queued one (or next to another load's recovery, `d8`
        // concurrency).
        this.logRepairs("getCharacter", attempt.repairs, "primary", { id });
        await this.serializeOnTail("characters", () =>
          this.resetSince(epoch)
            ? Promise.resolve()
            : this.writeRecordWithRotation("characters", id, attempt.doc),
        ).catch((error) => this.log({ where: "getCharacter", id, writeBackFailed: String(error) }));
        return {
          doc: attempt.doc,
          load:
            attempt.migratedFrom !== null
              ? {
                  class: "migrated",
                  from: attempt.migratedFrom,
                  notice: null,
                  writeBack: true,
                  repairs: attempt.repairs,
                }
              : { class: "repaired", notice: null, writeBack: true, repairs: attempt.repairs },
        };
      }
      return { doc: attempt.doc, load: { class: "loaded", notice: null, writeBack: false } };
    }
    if (attempt.fail === "newer" || attempt.fail === "chain-gap" || attempt.fail === "step-threw") {
      // S6.10 per-record F4/F5: quarantine a copy, then DROP that record
      // only ("drop that character's record only") — the
      // quarantine copy is what makes the delete bytes-preserving — and read
      // the character as default. The profile is untouched.
      await this.quarantineCopy(
        raw,
        attempt.fail === "newer" ? NEWER_THAN_BUILD_REASON : MIGRATION_FAILED_REASON,
        epoch,
      );
      // the drop rides the characters tail like every other
      // characters write (§8.4; the delete is the second byte-safe
      // half of the quarantine copy above).
      await this.serializeOnTail("characters", () =>
        this.resetSince(epoch) ? Promise.resolve() : deleteRecord("characters", id),
      );
      // Per record: F4 and F5 name themselves with the character id —
      // §5.1 keeps the id OUT of the payload, so the log line is the
      // only place a per-record refusal is attributable to a creature at all.
      this.log({
        where: "getCharacter",
        id,
        fClass: attempt.fail === "newer" ? "F4" : "F5",
        detail: attempt.detail,
      });
      const load: LoadOutcome =
        attempt.fail === "newer"
          ? {
              class: "F4-refused",
              saveVersion: attempt.saveVersion ?? "?",
              notice: null,
              writeBack: false,
            }
          : { class: "F5-refused", detail: attempt.fail, notice: null, writeBack: false };
      return { doc: defaultCharacter(), load };
    }
    // F2 per record: try `characters_backup[id]` (§9.6).
    this.log({ where: "getCharacter", id, fClass: "F2", detail: attempt.detail });
    let f6Detail = `no backup slot to fall back to (primary: ${attempt.fail})`;
    let backup: string | undefined;
    try {
      backup = await readRecord("characters_backup", id);
    } catch {
      backup = undefined;
    }
    if (backup !== undefined) {
      const backupAttempt = attemptRecord<CharacterDoc>(backup, this.characterAttemptOptions());
      if (backupAttempt.ok) {
        // Recovered read; primary treated as corrupt in place (mirrors the
        // profile F2 rule — §6.10 says only "load it", no forced
        // overwrite; smallest reversible). The backup's own repairs are named
        // like every other repaired arm (§7.4), even though the outcome
        // class here is the plain `recovered`.
        this.logRepairs("getCharacter", backupAttempt.repairs, "characters_backup", { id });
        return {
          doc: backupAttempt.doc,
          load: { class: "recovered", notice: NOTICE_CHARACTER_RECOVERED, writeBack: false },
        };
      }
      await this.quarantineCopy(raw, reasonForF2(attempt.fail), epoch);
      await this.quarantineCopy(backup, this.reasonForFailure(backupAttempt), epoch);
      f6Detail = `both slots bad (primary: ${attempt.fail}; backup: ${this.reasonForFailure(
        backupAttempt,
      )})`;
    } else {
      await this.quarantineCopy(raw, reasonForF2(attempt.fail), epoch);
    }
    this.log({ where: "getCharacter", id, fClass: "F6", detail: f6Detail });
    // F6 per key: both slots bad (or none) → quarantine done, NOW the
    // default IS written — §9.6: quarantine copies go first, the
    // default follows "before that character's default is written" reads as
    // the committed order. This is a RECOVERY write, not a gameplay write
    // (module header D8 note). through the characters tail, never
    // beside it.
    await this.serializeOnTail("characters", () =>
      this.resetSince(epoch)
        ? Promise.resolve()
        : this.writeRecordWithRotation("characters", id, defaultCharacter()),
    ).catch((error) => this.log({ where: "getCharacter", id, recoveryWriteFailed: String(error) }));
    return {
      doc: defaultCharacter(),
      load: { class: "F6-fresh", notice: NOTICE_CHARACTER_RESET, writeBack: true },
    };
  }

  /**
   * T5 — the `characters[charId]`-only durable write (`12-save.md` §8.1's T5
   * row, §8.1.1's case table "a D8 change with no accompanying account-profile
   * change", §8.1.2 clauses 1–2). This is the guest run's settle: the rank lane
   * persists, no account byte moves.
   *
   * **What it is not.** It is *not* `settleRun`. It opens no `profile` or
   * `settings` transaction, does not read or write `lastSettledRunId`, takes no
   * §11.1 `SETTLED` transition and **emits nothing** — "a guest settle
   * emits nothing, and a converted run's first and only emission is its T6
   * commit" (`12-save.md` §8.1.2, "The settle machine stays the arbiter").
   * Moving `lastSettledRunId` here would make T6 a no-op for every run.
   *
   * **Where the fold lives, and why it is not here.** `12` §2.9.2 makes D8 a
   * fold of the frozen `RunResult`, and §6.9.2 frames that fold as happening
   * inside the settle — but only ever for a settle that can *name* the
   * creature, which the payload cannot ("the settle path cannot yet name
   * which creature a run used, and D8's key needs it",
   * 05 Deferred Q-5.O; recorded in
   * `settle.ts`'s module header as the reason no `CharacterDoc` transform was
   * attempted there). §8.1.2 does not say where a caller-named D8 fold belongs, so the
   * smallest reversible option applies: the caller's fold plus this narrow port. The
   * lab's fold is `src/app/dev/save-lab.ts`'s `foldCharacterRank`, and the
   * fields it refuses to compute (`tier`, `runsCompleted`) are named there
   * with their blockers (E-12.1's un-minted thresholds; the absent
   * `runsCompleted` rule) — this service does not invent either.
   *
   * **Plumbing it reuses, unchanged:** the §8.4 per-store `characters` tail
   * (`serializeOnTail`, "at most one transaction is open" law, so a
   * rank write cannot interleave with a recovery write or a key-pass delete)
   * and `writeRecordWithRotation` (§8.3's four steps, one-deep backup promote,
   * integrity recomputed inside the transaction, §4.2/§8.3). A clean
   * base read writes nothing (§6.8's "defaults are read, never written").
   *
   * **Failure policy.** A rejected transaction propagates to the caller:
   * §8.4's cache-rollback rule is written of the cached documents, and
   * `characters` carries no cache, so there is no
   * in-memory value here to roll back and the caller is the only place the
   * failure can be surfaced (§8.4's "never a silent loss"). A failed base
   * READ is NOT thrown — `getCharacter` has already decided (S6.10, mirroring
   * `load`'s §7.1 step 1) to swallow a read failure into `F1-fresh` +
   * `storeError` rather than raise, and this module's read-failure philosophy
   * is an outcome value, not an exception; the port therefore reports that
   * arm as `reason: "store-unavailable"` — no write, and no `"unchanged"`
   * claim against disk content nothing read confirmed.
   */
  async settleCharacterRank(charId: string, doc: CharacterDoc): Promise<CharacterRankWrite> {
    if (charId.length === 0) {
      // D8 is keyed by a content id; an empty key would be a record no read
      // path can name (§2.9.1's `characters[charId]`).
      return { written: false, charId, reason: "rejected", detail: "empty character id" };
    }
    const validated = validateCharacterDoc(doc);
    if (validated.status === "reject") {
      this.log({ where: "settleCharacterRank", id: charId, inputRejected: validated.reason });
      return { written: false, charId, reason: "rejected", detail: validated.reason };
    }
    if (validated.status === "repaired") {
      // The T5 arm's own F3 line, spelled like `saveSettings`'s (§7.4):
      // a clamped field arriving from a caller is named, never echoed silently.
      this.logRepairs("settleCharacterRank", validated.repairs, "primary", { id: charId });
    }
    const next = validated.value;

    // The base read is a STORE read, not a cache read: §8.4's "reads are from
    // the cache" law has no cache behind it for D8, and this port must not
    // take a caller's word for what is on disk before deciding whether the
    // event changed anything.
    const current = await this.getCharacter(charId);
    if (current.load.class === "F1-fresh" && current.load.storeError) {
      // The read FAILED: `current.doc` is the default, not disk content, so
      // neither decision below is available. `"unchanged"` would claim equality
      // against bytes nothing read confirmed (default-equal input on an
      // unreachable store would otherwise take that arm), and writing would
      // rotate over previous bytes this port never saw — `writeRecordWithRotation`
      // skips the backup promote precisely when it read no previous record, so a
      // failed read would destroy the old primary with no backup — on top of
      // §6.8's no-default-write rule when the input is default-equal. Refuse
      // with a distinct reason instead: the same outcome-level honesty `load`
      // applies to this exact read failure (§7.1 step 1's `storeError` flag).
      this.log({ where: "settleCharacterRank", id: charId, storeUnavailable: true });
      return {
        written: false,
        charId,
        reason: "store-unavailable",
        detail: "base read of the record failed — disk content unconfirmed, nothing written",
      };
    }
    if (characterDocsEqual(current.doc, next)) {
      return { written: false, charId, reason: "unchanged" };
    }

    await this.serializeOnTail("characters", () =>
      this.writeRecordWithRotation("characters", charId, next),
    );
    this.log({ where: "settleCharacterRank", id: charId, t5: true });
    return { written: true, charId, doc: next };
  }

  /* ================= cloud save seam (17-backend-and-services.md §8) ================= */

  /** The stored envelope text of one record, for the cloud sync layer to upload; `undefined` when absent. */
  async exportRecord(store: PrimaryStore, key: string): Promise<string | undefined> {
    return readRecord(store, store === "characters" ? key : SAVE_LOCAL_KEY);
  }

  /** Every stored character id, for the cloud sync layer. Empty when the store is unreadable. */
  async listCharacterIds(): Promise<string[]> {
    try {
      const keys = await runTx(["characters"], "readonly", (tx) =>
        tx.objectStore("characters").getAllKeys(),
      );
      return keys.filter((k): k is string => typeof k === "string");
    } catch (error) {
      this.log({ where: "listCharacterIds", failed: String(error) });
      return [];
    }
  }

  /**
   * Install a downloaded envelope as the local record. The remote text is untrusted input: it runs
   * the same parse, integrity, version, migration and validation steps as a local load
   * (`attemptRecord`) and is refused when any fails, so a bad or newer cloud record never touches
   * the local one. An accepted record is written through the normal rotation writer on the store's
   * serial queue, which promotes the record it replaces into the backup slot (so the losing copy of
   * a conflict stays recoverable), then the cache is reinstalled. Callers apply only at safe points
   * (boot, camp), never during a run.
   */
  async applyRemote(
    store: PrimaryStore,
    key: string,
    rawEnvelope: string,
  ): Promise<ApplyRemoteResult> {
    const options =
      store === "profile"
        ? this.profileAttemptOptions()
        : store === "settings"
          ? this.settingsAttemptOptions()
          : store === "history"
            ? HISTORY_ATTEMPT_OPTIONS
            : this.characterAttemptOptions();
    const attempt = attemptRecord<object>(rawEnvelope, options);
    if (!attempt.ok) {
      this.log({ where: "applyRemote", store, refused: attempt.fail, detail: attempt.detail });
      return { applied: false, reason: attempt.fail === "newer" ? "newer" : "invalid" };
    }
    const recordKey = store === "characters" ? key : SAVE_LOCAL_KEY;
    if (store === "settings") await this.flushSettings();
    try {
      await this.serializeOnTail(store, async () => {
        if (store !== "history") {
          await this.writeRecordWithRotation(store, recordKey, attempt.doc);
          return;
        }
        // §17: a history is never replaced, it is merged, so no device loses a run.
        const local = await this.readHistoryRecord();
        if (local.state === "newer") throw new Error("local history is newer than this build");
        const merged = mergeHistory(local.doc, attempt.doc as HistoryDoc);
        await this.writeRecordWithRotation("history", SAVE_LOCAL_KEY, merged);
      });
    } catch (error) {
      this.log({ where: "applyRemote", store, writeFailed: String(error) });
      return { applied: false, reason: "write-failed" };
    }
    if (store === "profile") await this.load();
    else if (store === "settings") await this.loadSettings();
    return { applied: true };
  }

  /* ================= play history (12-save.md §17) ================= */

  /**
   * `12-save.md` §17 — the stored runs, newest first. Reads the primary record, else its backup;
   * empty when neither holds a readable history. Never throws.
   */
  async readRunHistory(): Promise<readonly RunHistoryEntry[]> {
    return (await this.readHistoryRecord()).doc.runs;
  }

  /**
   * `12-save.md` §17 — record one finished run. Ordered on the history tail and written through the
   * rotating writer, so the record it replaces stays in `history_backup`. A history this build
   * cannot read because it is newer (F4) is left untouched and the run is not recorded. Never
   * throws: a failed write is logged and the run is simply absent from the list.
   */
  async appendRunHistory(entry: RunHistoryEntry): Promise<boolean> {
    // The entry is rebuilt from its declared fields, so the stored record carries exactly the §17
    // grammar and an entry the validator would drop is never written.
    const clean = parseHistoryEntry(entry);
    if (clean === null) {
      this.log({ where: "appendRunHistory", refused: "out-of-grammar", id: entry.id });
      return false;
    }
    try {
      return await this.serializeOnTail("history", async () => {
        const current = await this.readHistoryRecord();
        if (current.state === "newer") {
          this.log({ where: "appendRunHistory", refused: "newer" });
          return false;
        }
        const next = appendHistory(current.doc, clean);
        if (next === current.doc) return false;
        await this.writeRecordWithRotation("history", SAVE_LOCAL_KEY, next);
        return true;
      });
    } catch (error) {
      this.log({ where: "appendRunHistory", failed: String(error) });
      return false;
    }
  }

  /** The primary history, else the backup, else empty; `newer` when the primary is F4 material. */
  private async readHistoryRecord(): Promise<{
    doc: HistoryDoc;
    state: "read" | "newer" | "empty";
  }> {
    const read = async (store: "history" | "history_backup") => {
      try {
        const raw = await readRecord(store, SAVE_LOCAL_KEY);
        return raw === undefined ? null : attemptRecord<HistoryDoc>(raw, HISTORY_ATTEMPT_OPTIONS);
      } catch (error) {
        this.log({ where: "readRunHistory", store, failed: String(error) });
        return null;
      }
    };
    const primary = await read("history");
    if (primary?.ok) return { doc: primary.doc, state: "read" };
    if (primary && !primary.ok && primary.fail === "newer") {
      return { doc: defaultHistory(), state: "newer" };
    }
    const backup = await read("history_backup");
    if (backup?.ok) return { doc: backup.doc, state: "read" };
    return { doc: defaultHistory(), state: "empty" };
  }

  /**
   * The player's progress reset (`R-15.14`). One transaction clears every progress store: the
   * profile, the character records, the play history (§17), their backup slots and the quarantine. The settings stores
   * are not in it, so the player's settings survive, and an aborted transaction leaves every
   * store as it was. On commit the cache becomes the first-launch profile (F1, record absent,
   * writable). Refused like any profile write while the profile is unwritable (§7.3, §8.4), so
   * a record this build could not read is never erased unseen. Ordered on the profile, character
   * and history tails, so a write queued before it lands first and is erased with the rest.
   */
  async resetProgress(): Promise<void> {
    await this.serializeOnTail("profile", () =>
      this.serializeOnTail("characters", () =>
        this.serializeOnTail("history", async () => {
          if (this.profileWriteRefusal !== null) {
            throw new ProfileWriteRefusedError(this.profileWriteRefusal);
          }
          await runTx([...PROGRESS_STORES], "readwrite", async (tx) => {
            for (const name of PROGRESS_STORES) await tx.objectStore(name).clear();
          });
          this.progressEpoch += 1;
          this.installProfile(defaultProfile(), undefined, null);
          this.log({ where: "resetProgress", cleared: PROGRESS_STORES.join(",") });
        }),
      ),
    );
    this.notifyProfileChange();
  }

  /** Diagnostic read of the in-memory cache (§3.4 — the cache is the read path; this is its mirror for callers/diagnostics). */
  peekProfile(): ProfileDoc | null {
    return this.profile;
  }

  /**
   * the settings mirror of `peekProfile` (§3.4's diagnostic rule).
   * Load-bearing beyond symmetry: §8.4's "cache never ahead of disk" for a
   * FAILED settings write is an assertion about the cache itself, and with
   * no other settings read surface there is no other way to pin it (§4's
   * no-vacuity rule).
   */
  peekSettings(): SettingsDoc | null {
    return this.settingsDoc;
  }

  /* ================= private: attempt options (§6.6 passes) ================= */

  private profileAttemptOptions(): AttemptOptions {
    return {
      chain: PROFILE_CHAIN,
      validate: (raw) => validateProfileDoc(raw),
      idPass: (payload) => this.profileIdPass(payload),
    };
  }

  private settingsAttemptOptions(): AttemptOptions {
    return { chain: SETTINGS_CHAIN, validate: (raw) => validateSettingsDoc(raw) };
  }

  private characterAttemptOptions(): AttemptOptions {
    return { chain: CHARACTER_CHAIN, validate: (raw) => validateCharacterDoc(raw) };
  }

  /**
   * §6.6.2-§6.6.3 — apply the (empty-in-MVP) id-migration table then drop
   * unresolvable ids: D5 entry, D3 entry *except* the starter
   * removals are reported as repairs so they are logged,
   * never silent (F3 note). Grammar problems are left to the
   * validator (this pass never eats a non-string entry). With NO resolver
   * wired the pass is identity — see the ESCALATION on `SaveContentResolver`.
   */
  private profileIdPass(payload: Record<string, unknown>): {
    payload: Record<string, unknown>;
    dropped: readonly string[];
  } {
    const dropped: string[] = [];
    if (this.resolver === undefined) return { payload, dropped };
    const out: Record<string, unknown> = { ...payload };

    const unlocks = payload["unlocks"];
    if (isRecordLike(unlocks) && Array.isArray(unlocks["ownedCreatureIds"])) {
      const owned = unlocks["ownedCreatureIds"] as readonly unknown[];
      const kept = owned.filter((id) => {
        if (typeof id !== "string") return true; // grammar is the validator's, not this pass's
        if (id === STARTER_CREATURE_ID) return true; // §6.6.3 exception
        const resolves = this.resolver!.hasCreatureId(id);
        if (!resolves) dropped.push(`unlocks.ownedCreatureIds.${id}`);
        return resolves;
      });
      out["unlocks"] = { ...unlocks, ownedCreatureIds: kept };
    }

    const progress = payload["progress"];
    if (isRecordLike(progress) && isRecordLike(progress["stages"])) {
      const stages: Record<string, unknown> = {};
      for (const [stageId, entry] of Object.entries(progress["stages"])) {
        if (this.resolver.hasStageId(stageId)) stages[stageId] = entry;
        else dropped.push(`progress.stages.${stageId}`); // stagesCompleted recomputes from what remains (§5.4; validator pass)
      }
      out["progress"] = { ...progress, stages };
    }
    return { payload: out, dropped };
  }

  /** Map one failed attempt onto its quarantine reason. */
  private reasonForFailure(failed: { ok: false; fail: AttemptFail }): QuarantineReason {
    switch (failed.fail) {
      case "newer":
        return NEWER_THAN_BUILD_REASON;
      case "chain-gap":
      case "step-threw":
        return MIGRATION_FAILED_REASON;
      case "integrity":
        return "integrity_mismatch";
      case "decode":
      case "payload-reject":
        return "envelope_decode_failed";
    }
  }

  /* ================= private: F3 diagnostics (§7.4, §7.5) ================= */

  /**
   * §7.4's F3 row (`12-save.md`) says what an F3 repair carries: "Logged
   * with the field path." §7.5's law says it in one line: the log
   * carries "the field path, the class, and the outcome"; AGENTS §4 is the
   * blunt form — a failure that does not name itself is a diagnostics defect.
   *
   * The rule applies to the F4/F5 and write-failure paths and to the repairs
   * themselves: a load that rewrote a dozen fields must not only return them in
   * `LoadOutcome.repairs` and say nothing on the port: an operator reading the
   * log must be able to tell a repaired load from a clean one. Every repaired / recovered-repaired arm of
   * the three readers funnels through here, and the CLEAN arms pass an
   * empty list and emit nothing — the no-line-on-a-clean-load direction is
   * pinned by `tests/save/service/diagnostics.test.ts`, because §7.5's first
   * sentence is also a prohibition on noise ("On first launch: nothing").
   *
   * `via` names the slot the document came from, so a repair recovered out of
   * a backup is distinguishable from one repaired in the primary, and `extra`
   * carries what the reader needs to locate the record at all — for `D8` that
   * is the character id, which is the record's KEY (§5.1: "the id is
   * NOT repeated as a field inside the payload", so it exists nowhere else in
   * the line).
   */
  private logRepairs(
    where: string,
    repairs: readonly SaveRepair[],
    via = "primary",
    extra: Record<string, unknown> = {},
  ): void {
    if (repairs.length === 0) return;
    this.log({ where, fClass: "F3", via, repairs, ...extra });
  }

  /* ================= private: installing a load's result ================= */

  /**
   * The ONLY place a profile load installs its document, and so the only place
   * `profileWriteRefusal` is assigned: every outcome says explicitly whether the
   * installed document may be written (`null`) or stands in for a record this load
   * did not read (a reason). A load that throws before reaching an install leaves
   * the refusal in force: the previous one, or "not-loaded" when this was the first.
   */
  private installProfile(
    doc: ProfileDoc,
    savedContentVersion: string | undefined,
    refusal: ProfileWriteRefusedError["reason"] | null,
  ): void {
    this.profile = doc;
    this.lastCommittedProfile = doc;
    this.savedContentVersion = savedContentVersion;
    this.profileWriteRefusal = refusal;
    // §16.3: repair never removes an item; an inventory over R-23.8's capacity is logged and
    // loaded as it is, and the next settle's overflow salvage brings it back under.
    const unequipped = unequippedItems(doc.inventory).length;
    if (unequipped > INVENTORY_CAPACITY) {
      this.log({ where: "installProfile", inventoryOverCapacity: unequipped });
    }
  }

  /**
   * F1 for the profile, and the F2 arm whose backup read threw: a default that no read
   * of the stored record produced. An ABSENT record is a first launch and stays
   * writable; a read that FAILED may have hidden a record, so writes are refused
   * until a later load reads it (§7.1 step 1, §7.3).
   */
  private async startUnreadDefault(
    storeError: boolean,
    epoch: number,
  ): Promise<LoadResult<ProfileDoc>> {
    if (this.resetSince(epoch)) return this.afterReset();
    // F1: repair-with-defaults, nothing quarantined, nothing written. Absent is
    // silent — absence and eviction are observational twins at L3 (§8.6) and a
    // true first launch must see NO line; a failed READ gets the plain line.
    const doc = defaultProfile();
    this.installProfile(doc, undefined, storeError ? "read-failed" : null);
    const load: LoadOutcome = {
      class: "F1-fresh",
      storeError,
      notice: storeError ? NOTICE_F1_STORE : null,
      writeBack: false,
    };
    await this.characterKeyPass(epoch);
    this.notifyProfileChange();
    return { doc, load };
  }

  /** The settings twin of {@link installProfile}: the only assignment site of `settingsWriteRefusal`. */
  private installSettings(
    doc: SettingsDoc,
    refusal: SettingsWriteRefusedError["reason"] | null,
  ): void {
    this.settingsDoc = doc;
    this.lastCommittedSettings = doc;
    this.settingsWriteRefusal = refusal;
  }

  /* ================= private: F6 fresh-start write (profile) ================= */

  private async startFreshF6(
    freshDoc: ProfileDoc,
    detail: string,
    epoch: number,
  ): Promise<LoadResult<ProfileDoc>> {
    if (this.resetSince(epoch)) return this.afterReset();
    // The F6 refusal line, symmetric with F4 and F5: the two
    // classes that DID log named themselves, and the one that escalates
    // hardest — both slots unreadable, a fresh record written over the
    // quarantined pair — was the silent one.
    this.log({ where: "loadProfile", fClass: "F6", detail });
    // Both slots were READ and bad, so the fresh record may be written: clear the refusal.
    this.installProfile(freshDoc, undefined, null);
    // §9.3 — the quarantine copies were awaited by the caller before
    // this call; only NOW is the fresh profile written. through the
    // profile tail — a double load must not open two fresh-write
    // transactions beside each other (§8.4 one-open-tx). A failure of
    // THIS write must not block play (§7.5 "Never block play"): logged, the
    // session runs on the in-memory default.
    await this.serializeOnTail("profile", () =>
      this.writeRecordWithRotation("profile", SAVE_LOCAL_KEY, freshDoc),
    ).catch((error) => this.log({ where: "loadProfile", f6FreshWriteFailed: String(error) }));
    await this.characterKeyPass(epoch);
    this.notifyProfileChange();
    return {
      doc: freshDoc,
      load: { class: "F6-fresh", notice: NOTICE_F6_UNREADABLE, writeBack: true },
    };
  }

  /** §7.1 step 7 write-back — through the normal queue; a failure is logged, never thrown at the app (§7.5). */
  private async writeBackQuietly(store: WriteStore): Promise<void> {
    try {
      await this.requestWrite(store);
    } catch (error) {
      this.log({ where: "writeBack", store, failed: String(error) });
    }
  }

  /** `R-15.14` — whether a progress reset committed after `epoch` was captured. */
  private resetSince(epoch: number): boolean {
    return epoch !== this.progressEpoch;
  }

  /**
   * `R-15.14` — a load that read the store before a reset committed: its bytes are erased, so it
   * installs nothing and reports the first-launch profile the reset left in the cache.
   */
  private afterReset(): LoadResult<ProfileDoc> {
    this.log({ where: "loadProfile", supersededByReset: true });
    return {
      doc: this.profile ?? defaultProfile(),
      load: { class: "F1-fresh", storeError: false, notice: null, writeBack: false },
    };
  }

  /**
   * A quarantine copy of bytes read under `epoch`. It rides the characters tail, which a
   * progress reset also holds, so it lands before the reset clears the quarantine or is
   * dropped after it (`R-15.14`).
   */
  private quarantineCopy(raw: string, reason: QuarantineReason, epoch: number): Promise<void> {
    return this.serializeOnTail("characters", async () => {
      if (!this.resetSince(epoch)) await copyToQuarantine(raw, reason);
    });
  }

  /* ================= private: queue + transaction bodies ================= */

  /**
   * §8.4's serial mutex + §8.2's merge window. Coalescing is ONLY into a
   * queued-unstarted write (it captures the cache when it RUNS, so every
   * piggybacked mutation lands); once the transaction has started, new
   * triggers chain a fresh transaction behind it — never onto a transaction
   * that already captured the cache (a lost update in disguise).
   */
  private requestWrite(store: WriteStore): Promise<void> {
    this.requestPersistenceOnce(); // §8.5: first write of the session, once, never a gate
    const queued = this.storeQueued[store];
    if (queued !== null) return queued;
    const failuresAtEnqueue = this.storeFailures[store];
    const job = async (): Promise<void> => {
      this.storeQueued[store] = null;
      if (this.storeFailures[store] !== failuresAtEnqueue) {
        // a write this one was queued behind FAILED (or was itself
        // skipped cascading the failure): this job's base was folded on top
        // of it, and the cache has since been rolled back below that
        // mutation. Running would commit (and resolve for) bytes no caller
        // was promised: a chained settle would RESOLVE with a
        // `newBalance` for bytes that never landed. Skip honestly: NO write,
        // NO emission (§11.1 aborted ⇒ no emission), the caller
        // rejects and may re-trigger (§11.3 re-banks exactly once). A job
        // that enqueued AFTER the rollback reads honestly but is still
        // skipped — its turn followed a failed/skipped job, and skipping
        // conservatively + rejecting is always honest; re-triggering writes
        // from the corrected cache (§8.4 next-trigger retry).
        if (store === "profile") {
          // The pending lane-D statements belong to THIS job (drain-at-run
          // semantics — callers coalesced into it share its rejection; a
          // committed job already fired its own; later jobs' emitters are
          // pushed AFTER this point, never before). The settings store has
          // no lane-D statements — `pendingEmits` is profile-lane state and
          // a settings-path job must NEVER touch it (cross-store theft of a
          // profile job's committed-statement promises).
          this.pendingEmits = [];
        }
        this.storeFailures[store] += 1; // cascade the honesty down the chain
        throw new Error(
          `SaveService: ${store} write skipped — an earlier queued write on this store ` +
            "failed and its mutation was rolled back; re-trigger to write (§8.4 :955, §11.3)",
        );
      }
      try {
        if (store === "profile") await this.doProfileWrite();
        else await this.doSettingsWrite();
      } catch (error) {
        this.storeFailures[store] += 1; // the epoch moves on any failure
        throw error;
      }
    };
    const previous = this.storeTail[store];
    const p = previous.then(job, job);
    this.storeTail[store] = p.then(
      () => undefined,
      () => undefined,
    );
    this.storeQueued[store] = p;
    return p;
  }

  /**
   * run a non-trigger write (load-time recovery write, repair
   * write-back, §6.6.1 key-pass delete, the merge) on the SAME per-store
   * serialized tail the trigger queue uses (`12-save.md` §8.3: "within a store, at most
   * one transaction is open"). No coalescing: these carry fixed payloads,
   * so the §8.2 merge has nothing to merge — one call, one
   * transaction; only the ORDER is shared. The thunk runs when the store's
   * turn comes, so the payload is composed against the post-rotation disk
   * state like every other queued write.
   */
  private serializeOnTail<T>(store: QueueableStore, job: () => Promise<T>): Promise<T> {
    const previous = this.storeTail[store];
    const p = previous.then(job, job);
    this.storeTail[store] = p.then(
      () => undefined,
      () => undefined,
    );
    return p;
  }

  private async doProfileWrite(): Promise<void> {
    const doc = this.profile;
    if (doc === null) {
      this.pendingEmits = [];
      throw new Error(
        "SaveService: profile write with no cached profile — call loadProfile() first",
      );
    }
    const emitters = this.pendingEmits;
    this.pendingEmits = [];
    try {
      // The refusal sits inside the try so a refused write takes the same
      // rollback, log and no-emission path as a failed one (§8.4, §11.1).
      if (this.profileWriteRefusal !== null) {
        throw new ProfileWriteRefusedError(this.profileWriteRefusal);
      }
      await this.writeRecordWithRotation("profile", SAVE_LOCAL_KEY, doc);
      this.lastCommittedProfile = doc;
      // AFTER COMMIT only (§3.5 step 7, 05), in statement order; a
      // listener throw is logged and cannot roll back or stall the commit
      // path (the tx already committed).
      for (const emit of emitters) {
        try {
          emit();
        } catch (error) {
          this.log({ laneDListenerError: String(error) });
        }
      }
    } catch (error) {
      // §8.4: discard the uncommitted mutation, re-read to confirm,
      // surface (log — the notice surface is `08`'s); ABORTED ⇒ this job's
      // captured lane-D emitters (the local `emitters`) are DISCARDED, never
      // emitted (§11.1), and the rolled-back `lastSettledRunId`
      // leaves the caller's retry path bankable-once (§11.3).
      // the catch touches NO `this.pendingEmits` — whatever list is
      // live at this instant belongs to the NEXT queued job (this job
      // drained its own at start), and clearing it silently dropped those
      // callers' committed-statement promises while their folded mutations
      // sat in a cache this rollback also wiped. Those emitters now survive
      // to their own job, which either commits-and-emits or takes the
      // epoch skip and drops them honestly.
      this.profile = this.lastCommittedProfile;
      let storeAfter: "absent" | "present" | "unreachable" = "unreachable";
      try {
        storeAfter =
          (await readRecord("profile", SAVE_LOCAL_KEY)) === undefined ? "absent" : "present";
      } catch {
        /* store unreachable — degrade per §8.4 to an in-memory session; the caller holds the error */
      }
      this.log({ where: "profileWrite", failed: String(error), storeAfterRollback: storeAfter });
      throw error;
    }
  }

  private async doSettingsWrite(): Promise<void> {
    const doc = this.settingsDoc;
    if (doc === null)
      throw new Error(
        "SaveService: settings write with no settings document — call loadSettings() first",
      );
    try {
      // Inside the try: a refused write takes the same rollback and log path
      // as a failed one, and rejects the caller's promise (§8.4).
      if (this.settingsWriteRefusal !== null) {
        throw new SettingsWriteRefusedError(this.settingsWriteRefusal);
      }
      await this.writeRecordWithRotation("settings", SAVE_LOCAL_KEY, doc);
      this.lastCommittedSettings = doc; // on disk now — the cache may believe it
    } catch (error) {
      // §8.4's rollback discipline (read per §10.2: the
      // settings record is its own record): a FAILED settings write must not
      // leave the cache ahead of the disk it never reached — an earlier
      // version's `settingsDoc` kept carrying the failed value (the read path
      // served bytes no store ever held, and a page-hide `flushSettings()`
      // found nothing pending: 0 retries). Restore the last committed
      // snapshot; the next `saveSettings()` (T3) re-attempts from the honest
      // base (§8.4 "retries once on a subsequent trigger").
      this.settingsDoc = this.lastCommittedSettings ?? defaultSettings();
      this.log({ where: "settingsWrite", failed: String(error) });
      throw error;
    }
  }

  /**
   * §8.3's four steps in ONE transaction, per store/key — get → promote →
   * put → commit (`12-save.md`, per-key for D8 §3.3.2) — with
   * `next.integrity` recomputed **inside** the transaction just before the
   * put (§8.3). `runTx` resolves only after `await tx.done`
   * (storage.ts: resolve == COMMITTED).
   */
  private async writeRecordWithRotation(
    store: PrimaryStore,
    key: string,
    payload: object,
  ): Promise<void> {
    const backupStore = BACKUP_OF[store];
    const kind: "profile" | "settings" | "character" | "history" =
      store === "profile"
        ? "profile"
        : store === "settings"
          ? "settings"
          : store === "history"
            ? "history"
            : "character";
    await runTx([store, backupStore], "readwrite", async (tx) => {
      const previous = await tx.objectStore(store).get(key); // opaque stored value
      const text = this.composeWriteText(previous, payload, kind); // integrity computed inside the tx (§8.3)
      if (previous !== undefined && isIntactRecord(previous)) {
        await tx.objectStore(backupStore).put(previous, key); // §9.2 one-deep promote; undefined-skip (storage header)
      }
      await tx.objectStore(store).put(text, key);
    });
  }

  /**
   * Envelope composition for every durable write. Prior-envelope fields are
   * carried (createdAt survives; contentVersion carried verbatim §6.5,
   * fresh writes stamp the running `CONTENT_VERSION` — escalated silence,
   * module header). Profile writes gain `characters: "1.0"` in
   * `domainSchemas` per §6.7.5 ("appears … on the next write of a migrated
   * or newly-written record"); settings/character records invent no domain
   * keys (§6.2's domain set is the profile's).
   */
  private composeWriteText(
    previousRaw: unknown,
    payload: object,
    kind: "profile" | "settings" | "character" | "history",
  ): string {
    const now = Date.now(); // wall-clock at L3 is legal (§4.1; storage.ts precedent; the sim never reads these, R-16.3)
    const parsed =
      typeof previousRaw === "string" || (typeof previousRaw === "object" && previousRaw !== null)
        ? parseEnvelope<unknown>(previousRaw)
        : null;
    const prior = parsed?.ok ? parsed.envelope : undefined;
    const domainSchemas =
      kind === "profile"
        ? {
            ...withoutRetiredDomains(prior?.domainSchemas ?? PROFILE_DOMAIN_SCHEMAS),
            characters: "1.0",
          }
        : { ...(prior?.domainSchemas ?? {}) };
    const envelope = constructEnvelope<unknown>({
      saveVersion: SAVE_VERSION,
      domainSchemas,
      contentVersion: prior?.contentVersion ?? CONTENT_VERSION,
      createdAt: prior?.createdAt ?? now,
      updatedAt: now,
      integrity: { algo: "fnv1a64", value: fnv1a64Hex(canonicalPayload(payload)) },
      payload,
    });
    return JSON.stringify(envelope);
  }

  /* ================= private: §6.6.1 character key pass ================= */

  /**
   * The EAGER key pass (§7.1 step 9: keys settle at the load boundary
   * so the outcome cannot depend on which screen the player visits first,
   * §6.6.1). Records stay lazy (`getCharacter`). Dead-by-data in MVP (empty
   * table, no resolver) but data-driven, not branch-driven: adding a table
   * entry or wiring a resolver lights it up with no new code.
   */
  private async characterKeyPass(epoch: number): Promise<void> {
    let keys: unknown[];
    try {
      keys = await runTx(["characters"], "readonly", (tx) =>
        tx.objectStore("characters").getAllKeys(),
      );
    } catch (error) {
      // Store missing/unreadable → every character reads as default (§6.10
      // last row) and NO profile action is taken — the pass simply has
      // nothing to rewrite.
      this.log({ where: "characterKeyPass", storeUnreachable: String(error) });
      return;
    }
    const strKeys = keys.filter((k): k is string => typeof k === "string");
    const { kept, remapped, dropped } = rewriteCharacterKeys(
      strKeys,
      this.migrations,
      this.savedContentVersion,
    );
    for (const from of dropped) {
      const to = Object.entries(remapped).find(([k]) => k === from)?.[1];
      if (to !== undefined)
        await this.mergeCharacterRecords(from, to, epoch).catch((error) =>
          this.log({ where: "characterKeyPass", mergeFailed: String(error) }),
        );
    }
    if (this.resolver === undefined) return; // identity without a registry (ESCALATION, module header)
    for (const key of kept) {
      if (this.resolver.hasCharacterId(key)) continue;
      let raw: string | undefined;
      try {
        raw = await readRecord("characters", key);
      } catch {
        continue;
      }
      if (raw === undefined) continue;
      const parsed = parseEnvelope<CharacterDoc>(raw);
      const holdsNonDefault = parsed.ok && !characterEqualsDefault(parsed.envelope.payload);
      if (holdsNonDefault) await this.quarantineCopy(raw, CONTENT_ID_UNRESOLVED_REASON, epoch);
      // the drop rides the characters tail (§8.4).
      await this.serializeOnTail("characters", () =>
        this.resetSince(epoch) ? Promise.resolve() : deleteRecord("characters", key),
      ).catch((error) => this.log({ where: "characterKeyPass", deleteFailed: String(error) }));
      this.log({
        where: "characterKeyPass",
        droppedUnresolvableKey: key,
        quarantined: holdsNonDefault,
      });
    }
  }

  /** §6.6.1 step 3: collision → merge per-field with max() (§3.3.5), writing ONE record and deleting the other inside the ONE repair transaction — "never leaving both". */
  private async mergeCharacterRecords(
    from: string,
    to: string,
    epoch = this.progressEpoch,
  ): Promise<void> {
    const fromRaw = await readRecord("characters", from);
    const toRaw = await readRecord("characters", to);
    const fromParsed = fromRaw !== undefined ? parseEnvelope<CharacterDoc>(fromRaw) : null;
    const toParsed = toRaw !== undefined ? parseEnvelope<CharacterDoc>(toRaw) : null;
    if (fromParsed?.ok === true && toParsed?.ok === true) {
      const merged: CharacterDoc = {
        bestRunScore: Math.max(
          fromParsed.envelope.payload.bestRunScore,
          toParsed.envelope.payload.bestRunScore,
        ),
        bestSurvivalTimeS: Math.max(
          fromParsed.envelope.payload.bestSurvivalTimeS,
          toParsed.envelope.payload.bestSurvivalTimeS,
        ),
        runsCompleted: Math.max(
          fromParsed.envelope.payload.runsCompleted,
          toParsed.envelope.payload.runsCompleted,
        ),
        tier: Math.max(fromParsed.envelope.payload.tier, toParsed.envelope.payload.tier),
      };
      // the merge write (and its in-tx drop of `from`) rides the
      // characters tail like every other characters write (§8.4) —
      // "never leaving both" (`12-save.md`) is one transaction, and one
      // transaction at a time.
      await this.serializeOnTail("characters", async () => {
        if (this.resetSince(epoch)) return;
        await runTx(["characters", "characters_backup"], "readwrite", async (tx) => {
          const store = tx.objectStore("characters");
          const previous = await store.get(to);
          const text = this.composeWriteText(previous, merged, "character");
          if (previous !== undefined && isIntactRecord(previous)) {
            await tx.objectStore("characters_backup").put(previous, to); // §9.2 promote of an intact record only
          }
          await store.put(text, to);
          await store.delete(from); // one transaction: never leave both (`12-save.md §6.6`)
        });
      });
      return;
    }
    // An unparseable side cannot participate in max(); its bytes go to
    // quarantine (never silent), the parseable side survives, the bad side
    // is deleted. Both bad → both quarantined, both dropped (reads default).
    for (const [side, raw, parsed] of [
      [from, fromRaw, fromParsed],
      [to, toRaw, toParsed],
    ] as const) {
      if (raw !== undefined && parsed?.ok !== true) {
        await this.quarantineCopy(raw, "envelope_decode_failed", epoch);
        // the drop rides the characters tail (§8.4).
        await this.serializeOnTail("characters", () =>
          this.resetSince(epoch) ? Promise.resolve() : deleteRecord("characters", side),
        );
      }
    }
  }

  /* ================= private: §8.5 persistence request ================= */

  /** Once per session, on the FIRST WRITE only (§8.5); a `false` resolution and a rejection are the SAME outcome; never a gate on saving. */
  private requestPersistenceOnce(): void {
    if (this.persistState !== "unasked") return;
    const nav = (globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } } })
      .navigator;
    const persist = nav?.storage?.persist;
    if (typeof persist !== "function") {
      this.persistState = "unsupported";
      return;
    }
    this.persistState = "requested";
    void Promise.resolve(persist.call(nav?.storage)).then(
      (granted) => {
        this.persistState = granted ? "granted" : "denied";
        this.log({ where: "persistence", persist: this.persistState });
      },
      () => {
        this.persistState = "denied"; // TypeError rejection path (opaque origin / disabled) — same outcome, §8.5
        this.log({ where: "persistence", persist: "denied-via-rejection" });
      },
    );
  }

  /** Diagnostics mirror of the §8.5 outcome (which durability statement is true — never whether writes happen). */
  get persistenceMode(): "unasked" | "requested" | "granted" | "denied" | "unsupported" {
    return this.persistState;
  }

  /* ================= lane-D + profile-change channels ================= */

  /**
   * Typed lane-D subscription — this service's OWN channel (core/contracts
   * EventSink header: "Lane D is emitted by services/save directly and does
   * not use this sink"). Routing rules are the consumer layer's (L4/L5/L6
   * only, never L1/L2 — `02` §8.1.1); this type simply never touches the sim
   * sink. Returned function unsubscribes (works — asserted in tests).
   */
  subscribeLaneD<K extends LaneDEventKind>(
    kind: K,
    fn: (event: GameEvent<K>) => void,
  ): Unsubscribe {
    let set = this.laneDListeners.get(kind);
    if (set === undefined) {
      set = new Set();
      this.laneDListeners.set(kind, set);
    }
    const wrapped = fn as unknown as (event: GameEvent) => void;
    set.add(wrapped);
    return () => {
      this.laneDListeners.get(kind)?.delete(wrapped);
    };
  }

  private publishLaneD<K extends LaneDEventKind>(event: GameEvent<K>): void {
    const listeners = this.laneDListeners.get(event.kind);
    if (listeners === undefined || listeners.size === 0) return;
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch (error) {
        this.log({ laneDListenerError: event.kind, error: String(error) });
      }
    }
  }

  /** 12 §12.1's `subscribeProfileChange` as a concrete method (NOT a `SaveBoundary` member — no widening, 10 §11 rule 3). */
  subscribeProfileChange(listener: (doc: ProfileDoc | null) => void): Unsubscribe {
    this.profileListeners.add(listener);
    return () => {
      this.profileListeners.delete(listener);
    };
  }

  private notifyProfileChange(): void {
    for (const listener of [...this.profileListeners]) {
      try {
        listener(this.profile);
      } catch (error) {
        this.log({ profileChangeListenerError: String(error) });
      }
    }
  }
}

/** `R-15.14` — every store a progress reset clears; the two settings stores are not here. */
const PROGRESS_STORES = [
  "profile",
  "profile_backup",
  "characters",
  "characters_backup",
  "history",
  "history_backup",
  "quarantine",
] as const;

/** `12-save.md` §17 — the history record's load steps: its own chain, its own validator. */
const HISTORY_ATTEMPT_OPTIONS: AttemptOptions = {
  chain: HISTORY_CHAIN,
  validate: (raw) => validateHistoryDoc(raw),
};

/* ------------------------------------------------------------------ *
 * module-private helpers                                               *
 * ------------------------------------------------------------------ */

function isRecordLike(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Field-for-field equality of two `CharacterDoc`s — the four §2.9.1 fields and
 * nothing else, so the comparison is the schema, not a structural guess. Used
 * by `settleCharacterRank`'s no-op arm (§8.1: a durable write happens on an
 * event, so an event that changes no value writes no bytes).
 */
function characterDocsEqual(a: CharacterDoc, b: CharacterDoc): boolean {
  return (
    a.bestRunScore === b.bestRunScore &&
    a.bestSurvivalTimeS === b.bestSurvivalTimeS &&
    a.runsCompleted === b.runsCompleted &&
    a.tier === b.tier
  );
}

function characterEqualsDefault(doc: CharacterDoc): boolean {
  return characterDocsEqual(doc, defaultCharacter());
}

/** The prior map without the retired D2 entry (R-15.15), which the `1.5 → 1.6` step drops (`12` §16.2). */
function withoutRetiredDomains(schemas: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(schemas).filter(([domain]) => domain !== "metaUpgrades"),
  );
}

/** The §6.5/§6.2 domain map a profile record carries when it has none (unlocks `"1.1"` since the §6.5 step, currency `"1.1"` since the 1.1 → 1.2 step, skillTrees `"1.1"` since the 1.3 → 1.4 step, inventory `"1.5"` since the 1.10 → 1.11 step). */
const PROFILE_DOMAIN_SCHEMAS: Record<string, string> = {
  currency: "1.1",
  unlocks: "1.1",
  statistics: "1.0",
  progress: "1.0",
  achievements: "1.0",
  inventory: "1.5",
  skillTrees: "1.1",
};
