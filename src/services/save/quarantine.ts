/**
 * `services/save/quarantine.ts` — the F-class → reason mapping and the
 * quarantine copy step (§9.3 step 3, `12-save.md:1022`; §3.2 store shape
 * `12-save.md:241`; D8 scoping §9.6 `12-save.md:1054`). L3; imports only
 * `./storage` (the task-3 primitives — `quarantineAdd` owns the cap and the
 * auto-increment key, `12-save.md:247`) and its own declarations.
 *
 * **The reason vocabulary — what the doc NAMES vs what it is silent on.**
 * §9.3 quarantines "any record that fails and is **not** loaded (F2-with-bad-
 * backup, F4, F5, F6)" with `{ reason, at }` (`12-save.md:1022`) but names
 * exactly ONE literal in the whole document:
 *
 * - `"migration_failed"` — **doc-named**: §6.4 `12-save.md:657`, verbatim,
 *   covering both F5 causes ("If any step throws, **or** the chain cannot
 *   bridge the gap") — a step throw and a chain gap share the one literal.
 *
 * The other F-classes need a reason string but the doc pins no literal for
 * them (checked §6.4, §7.3, §9.1–§9.3, §9.6 — `grep -n reason docs/design/
 * 12-save.md` finds no other assignment). Per AGENTS §8 (design silence →
 * smallest reversible option, recorded) the literals below are the smallest
 * class-faithful spellings derived from the doc's own detector names
 * (§9.1: "Envelope decode failure", "Integrity mismatch"; §7.3 F4: "`saveVersion`
 * newer than the build"). They are **ESCALATION items**, not doc quotations —
 * if the doc owner names different literals, change ONLY `QUARANTINE_REASONS`
 * and `reasonFor()` here; nothing else in the save layer constructs one.
 * `storage.quarantineAdd` accepts any string reason (its F-4 header), so a
 * rename is a one-line, data-only change.
 *
 * **What gets quarantined, per the doc — the load-side table.** §9.3 step 3
 * + §6.10 + §9.6, as enforced by `save-service.ts` (this module only maps
 * reasons and copies; the classification lives with the pipeline):
 *
 * | class                        | quarantined                     | reason                       |
 * |------------------------------|---------------------------------|------------------------------|
 * | F1 (missing / store dead)    | NOTHING — nothing to quarantine | —            `12-save.md:850` |
 * | F2, backup GOOD              | NOTHING (backup loaded instead) | —       `12-save.md:1022`     |
 * | F2, backup BAD (= F6)       | primary AND backup              | per-record detector          |
 * | F4 (newer)                   | the primary, never overwritten  | newer_than_build `:658`      |
 * | F5 (step threw / chain gap)  | the primary, never overwritten  | migration_failed  `:657`     |
 * | F3 (pure repair)             | NOTHING — "nothing was rejected"| —         `12-save.md:1054`   |
 * | D8 per-record F2/F4/F5       | that character's record only    | per-record detector `:1054`  |
 */

import { quarantineAdd, quarantineList } from "./storage";

/**
 * Every reason literal this layer may write. Exactly one is doc-named
 * (`migration_failed`, §6.4 `12-save.md:657`); the other three are
 * escalation-flagged smallest-options (module header).
 */
export const QUARANTINE_REASONS = [
  /** §6.4 `12-save.md:657`, verbatim — F5: a step threw OR the chain cannot bridge the gap. */
  "migration_failed",
  /** ESCALATION (doc silent): §9.1 detector 2 — recomputed FNV ≠ `envelope.integrity.value` (F2). */
  "integrity_mismatch",
  /** ESCALATION (doc silent): §9.1 detector 1 + §7.4 `12-save.md:874` — not decodable as an envelope/profile (F2). */
  "envelope_decode_failed",
  /** ESCALATION (doc silent): §7.3 F4 `12-save.md:852` — record newer than the build (downgrade guard). */
  "newer_than_build",
  /** ESCALATION (doc silent): §6.6.1.4 `12-save.md:748` — an unresolvable D8 key whose record held non-default values, quarantined before the drop. Only ever written when a `SaveContentResolver` is wired in (none exists in MVP, so no shipped path produces it). */
  "content_id_unresolved",
] as const;

/** §6.6.1.4's drop-with-evidence reason (escalation-flagged, module header). */
export const CONTENT_ID_UNRESOLVED_REASON: QuarantineReason = "content_id_unresolved";

export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];

/**
 * The pipeline's failure detectors → their quarantine reason. `payload-reject`
 * (§7.4 `12-save.md:874`, "the record is structurally not a profile"; escalated
 * to F2 per §9.1 detector 3 `12-save.md:1006`) shares the decode literal: both
 * mean "this does not decode as a profile envelope".
 */
export type F2Detector = "decode" | "integrity" | "payload-reject";

export function reasonForF2(detector: F2Detector): QuarantineReason {
  return detector === "integrity" ? "integrity_mismatch" : "envelope_decode_failed";
}

/** The one doc-named literal, exported so tests pin the exact §6.4 string. */
export const MIGRATION_FAILED_REASON: QuarantineReason = "migration_failed";

/** The F4 literal (escalation-flagged; module header). */
export const NEWER_THAN_BUILD_REASON: QuarantineReason = "newer_than_build";

/**
 * Copy a rejected record into `quarantine` verbatim with `{ reason, at }` —
 * §9.3 step 3 `12-save.md:1022`. The bytes are stored exactly as read (never
 * re-encoded), matching `storage.quarantineAdd`'s "rejected bytes verbatim"
 * contract; the cap (`SAVE_QUARANTINE_MAX = 3`, oldest evicted) and the
 * auto-increment key are the storage layer's, applied inside its one
 * transaction (`12-save.md:247`).
 *
 * Ordering law this call exists to serve (§9.3:1022): "A fresh profile is
 * written to `profile` **only after** the quarantine copy is committed" —
 * await this call before any load-time fresh-record write (the F6 path in
 * `save-service.ts`; F4/F5/F1 never write, §6.4 `12-save.md:656` + §7.3 `:852`).
 *
 * **REV3-03 — copy-dedupe.** Two loads of the same corrupt record (the F6
 * double-load) quarantine the SAME bytes twice; at the cap of 3 those
 * duplicate copies evict the legitimate older entries this store exists to
 * preserve (measured pre-fix: a planted LEGIT entry gone after two
 * concurrent `load()`s, `["primary","backup","backup"]` retained). A copy
 * whose bytes are ALREADY retained therefore resolves to the existing
 * entry's key without adding (the ordering law is satisfied — a committed
 * copy of those bytes exists). The check is the cheapest honest one: a scan
 * of the retained entries through `quarantineList` — storage's raw
 * `getAll`-backed read, byte comparison against exactly what the store
 * holds, no digest invented. Its limits are stated, not hidden: it compares
 * only RETAINED entries (a copy the cap already evicted is by definition not
 * present to compare), and scan+add is serialized on the module tail below,
 * never across processes (single-tab MVP, §1.1). If the scan itself fails
 * (a foreign value poisons the typed list), the copy PROCEEDS — this call
 * must never lose a diagnostic copy because its dedupe check broke; a
 * duplicate costs one slot, a missing copy costs the support story (§9.3.5).
 *
 * **REV3-03 — serialized.** Scan+add runs on a module-level promise tail so
 * concurrent loads' copies interleave honestly (second scan sees the first
 * copy). Same one-open-transaction discipline as §8.4 `:952`, applied to the
 * store this module is the sole caller of.
 */
let quarantineTail: Promise<void> = Promise.resolve();

/**
 * REV5-02 — the dedupe-scan failure diagnostic routes through an injectable
 * log port, defaulting to `console`, mirroring `save-service.ts:621`'s
 * `options.log ?? ((entry) => console.log("[services/save]", entry))` seam
 * (the §7.5 diagnostics-channel style: one entry object, `where`-keyed).
 * Callers that pass nothing keep console behavior; a test (or a future app
 * surface) can capture the entries instead of monkey-patching globals.
 */
export interface QuarantineCopyOptions {
  log?(entry: Record<string, unknown>): void;
}

export function copyToQuarantine(
  record: string,
  reason: QuarantineReason,
  options: QuarantineCopyOptions = {},
): Promise<number> {
  const log =
    options.log ??
    ((entry: Record<string, unknown>): void => {
      console.log("[services/save]", entry);
    });
  const run = async (): Promise<number> => {
    try {
      for (const item of await quarantineList()) {
        if (item.entry.record === record) return item.key; // already retained — §9.3.5's copy exists
      }
    } catch (error) {
      // Dedupe cannot be proven (unreadable store) — copy anyway, loudly.
      // Never silence, never skip: see the JSDoc's failure direction.
      // REV5-02: "loudly" is now captureable — same one-entry shape as the
      // service's own diagnostics, default console.
      log({ where: "copyToQuarantine", dedupeScanFailed: String(error), reason });
    }
    return quarantineAdd(record, reason);
  };
  const p = quarantineTail.then(run, run);
  quarantineTail = p.then(
    () => undefined,
    () => undefined,
  );
  return p;
}
