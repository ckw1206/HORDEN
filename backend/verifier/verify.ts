/**
 * `backend/verifier/verify` — judge one submitted tape (`17` §15.4, D-653). Loaded by the worker
 * through Vite's SSR loader, like `tools/balance-probe.mjs`, so the `@/` alias and the sim are
 * exactly the game's own. Pure in its inputs: no network, no clock besides the optional deadline.
 *
 * The replay's `RunResult` is the only source of ranked figures. The client's claim is compared
 * with it and never copied.
 */

import { CHARACTER_DEFS } from "@/content/creatures";
import {
  AFFIXES,
  BASE_ITEMS,
  GEAR_AFFIX_COUNT,
  GEAR_AFFIX_ROLL_MIN,
  GEAR_AWAKEN_MAX,
  levelCapOf,
} from "@/content/gear";
import { SKILL_TREE_DEFS, TREE_POINTS_MAX, checkAllocate } from "@/content/skill-trees";
import type { TreeAllocation } from "@/content/skill-trees";
import type { ContentRegistry } from "@/content/registry";
import {
  ReplayRefusedError,
  decodeTapeBlob,
  replayTape,
  type RunTape,
  type RunTapeHeader,
} from "@/app/replay";
import { loadRunContent } from "@/app/run/create-run-sim";

export type Verdict = "verified" | "rejected" | "stale" | "error";

export interface VerifyOutcome {
  readonly verdict: Verdict;
  readonly reason: string | null;
  /** The replay's own figures; present only for `verified`. */
  readonly result: Record<string, string | number | boolean> | null;
}

export interface VerifyOptions {
  /** The worker's own build id; a tape from another build that diverges is `stale`, not a cheat. */
  readonly build: string;
  readonly content?: ContentRegistry;
  /** Wall-clock deadline (epoch ms) after which the replay is abandoned as an error. */
  readonly deadlineMs?: number;
  readonly now?: () => number;
}

/** What the SQL `run_submit` already required of a claim, typed. */
export interface Claim {
  readonly mode: string;
  readonly difficulty: string;
  readonly outcome: string;
  readonly creature_id: string;
  readonly content_version: string;
  readonly seed: string;
  readonly score: number;
  readonly run_time_s: number;
  readonly final_hash: string;
}

const reject = (reason: string): VerifyOutcome => ({ verdict: "rejected", reason, result: null });

function fromBase64(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, "base64"));
}

/** Can some purchase order reach `nodes`, within `TREE_POINTS_MAX`? Greedy, because gates only open. */
export function treeAllocationLegal(classId: string, nodes: TreeAllocation): boolean {
  const entries = Object.entries(nodes);
  if (entries.length === 0) return true;
  const tree = SKILL_TREE_DEFS.find((t) => t.classId === classId);
  if (tree === undefined) return false;
  let total = 0;
  for (const [, rank] of entries) total += rank;
  if (total > TREE_POINTS_MAX) return false;
  const held: Record<string, number> = {};
  let progress = true;
  let bought = 0;
  while (progress && bought < total) {
    progress = false;
    for (const [id, want] of entries) {
      while ((held[id] ?? 0) < want) {
        const check = checkAllocate(tree, held, id, Number.POSITIVE_INFINITY);
        if (!check.ok) break;
        held[id] = (held[id] ?? 0) + 1;
        bought += 1;
        progress = true;
      }
    }
  }
  return bought === total;
}

/** Every gear slot in the content tables: weapon, armour pieces and accessories. */
const GEAR_SLOT_COUNT = new Set(BASE_ITEMS.map((b) => b.slot)).size;

/** Structural check of the claimed gear against the content tables. */
export function gearLegal(header: RunTapeHeader, classId: string): boolean {
  // One item per slot, checked below; a full set is every slot a class can fill (accessories too).
  if (header.gear.length > GEAR_SLOT_COUNT) return false;
  const slots = new Set<string>();
  for (const item of header.gear as unknown as Array<Record<string, unknown>>) {
    const base = BASE_ITEMS.find((b) => b.id === item["baseId"]);
    if (base === undefined) return false;
    if (base.classId !== undefined && base.classId !== classId) return false;
    if (slots.has(base.slot)) return false;
    slots.add(base.slot);
    const rarity = item["rarity"];
    if (typeof rarity !== "string" || !(rarity in GEAR_AFFIX_COUNT)) return false;
    const rar = rarity as keyof typeof GEAR_AFFIX_COUNT;
    const level = item["upgradeLevel"];
    if (typeof level !== "number" || !Number.isInteger(level) || level < 0) return false;
    // R-23.35: each awakening star raises the level cap (★0 is GEAR_UPGRADE_MAX).
    const awakening = item["awakening"] ?? 0;
    if (typeof awakening !== "number" || !Number.isInteger(awakening)) return false;
    if (awakening < 0 || awakening > GEAR_AWAKEN_MAX || level > levelCapOf(awakening)) return false;
    const affixes = item["affixes"];
    if (!Array.isArray(affixes) || affixes.length > GEAR_AFFIX_COUNT[rar]) return false;
    for (const a of affixes as Array<Record<string, unknown>>) {
      const q = a["q"];
      if (!AFFIXES.some((x) => x.id === a["affixId"])) return false;
      if (typeof q !== "number" || !(q >= GEAR_AFFIX_ROLL_MIN && q <= 1)) return false;
    }
  }
  return true;
}

export async function verifySubmission(
  tapeBase64: string,
  claim: Claim,
  options: VerifyOptions,
): Promise<VerifyOutcome> {
  const content = options.content ?? loadRunContent();
  const now = options.now ?? Date.now;

  let tape: RunTape;
  try {
    tape = await decodeTapeBlob(fromBase64(tapeBase64));
  } catch {
    // Inflating or parsing the same bytes fails the same way every time: a bad tape, not a retry.
    return reject("bad-tape");
  }
  const h = tape.header;

  if (h.contentVersion !== content.contentVersion) {
    return { verdict: "stale", reason: "content-version", result: null };
  }
  if (h.challengeId !== undefined) return reject("not-ranked");
  // Co-op runs are not ranked: a team's score is not one player's (D-680).
  if (h.playerCount !== undefined && h.playerCount !== 1) return reject("not-ranked");
  const creature = CHARACTER_DEFS.find((c) => c.id === h.creatureId);
  if (creature === undefined) return reject("bad-setup");
  if (!gearLegal(h, creature.classId) || !treeAllocationLegal(creature.classId, h.nodes)) {
    return reject("illegal-build");
  }
  if (
    claim.mode !== h.mode ||
    claim.difficulty !== h.difficulty ||
    claim.creature_id !== h.creatureId ||
    claim.content_version !== h.contentVersion ||
    claim.seed !== String(h.runSeed)
  ) {
    return reject("claim-mismatch");
  }

  let report;
  try {
    report = replayTape(tape, content, () =>
      options.deadlineMs === undefined ? false : now() > options.deadlineMs,
    );
  } catch (error) {
    if (error instanceof ReplayRefusedError) {
      return error.reason === "content-version"
        ? { verdict: "stale", reason: "content-version", result: null }
        : reject(error.reason === "too-long" ? "bad-tape" : "bad-setup");
    }
    // A tape that makes the sim throw is malformed or hostile.
    return reject("bad-tape");
  }
  if (options.deadlineMs !== undefined && now() > options.deadlineMs) {
    return { verdict: "error", reason: "replay-timeout", result: null };
  }
  if (report.status !== "finished" || report.result === null) return reject("incomplete");

  if (report.finalHash !== claim.final_hash) {
    // Another build's sim can legitimately diverge; the same build cannot.
    return h.build !== options.build
      ? { verdict: "stale", reason: "build-mismatch", result: null }
      : reject("hash-mismatch");
  }
  const r = report.result;
  if (r.outcome !== "victory" && r.outcome !== "failure") return reject("not-ranked");
  if (r.mode === "classic" && r.outcome !== "victory") return reject("not-ranked");
  if (
    r.outcome !== claim.outcome ||
    r.score !== claim.score ||
    r.runTimeS !== claim.run_time_s ||
    r.runSeed !== h.runSeed
  ) {
    return reject("claim-mismatch");
  }

  return {
    verdict: "verified",
    reason: null,
    result: {
      mode: r.mode,
      creature_id: h.creatureId,
      difficulty: h.difficulty,
      map_id: h.mapId ?? "",
      content_version: h.contentVersion,
      outcome: r.outcome,
      run_time_s: r.runTimeS,
      score: r.score,
      total_kills: r.totalKills,
      player_level: r.playerLevel,
      has_build: h.gear.length > 0 || Object.keys(h.nodes).length > 0,
      final_hash: report.finalHash,
      ticks: report.ticks,
      seed: String(h.runSeed),
    },
  };
}
