/**
 * `content/bosses/validate` — the load-time boss-content validator (`11` §2,
 * `AGENTS.md` §4: *"data is validated at load, then trusted"*). L1.
 *
 * **Why this file exists, and why it is not optional.** `06` §10.4 is
 * **binding**: *"Every high-damage boss attack is telegraphed and avoidable… Any
 * move whose damage is 'high' … must set `heavy: true` and
 * `requiresTelegraph: true`; its indicator is visible for the entire windup
 * (R-12.6)… Content validation rejects a `heavy` move with
 * `requiresTelegraph: false`."* A rule with no check is a rule that will be
 * dropped silently (`AGENTS.md` §3), so this module is the check that keeps an
 * untelegraphed heavy attack from ever reaching a run.
 *
 * **Diagnostics are the product** (`AGENTS.md` §4): every failure names the
 * **content file**, the **field** and the **rule ID** it violates. The function
 * returns *all* issues rather than throwing on the first, so one load reports
 * every broken record.
 *
 * **This is L1 and imports nothing from `sim`** (`AGENTS.md` §3's downward-only
 * rule): validation is a pure function of the records. That is deliberate — the
 * validator must be callable from a test without constructing a world.
 */

import {
  BOSS_MIN_WINDUP_S,
  BOSS_PHASE_COUNT,
  BOSS_PHASE_THRESHOLDS,
  BOSS_SUMMON_CAP,
} from "./constants";
import { bossMoveEffectFor } from "./moves";
import type { BossDef, BossMoveDef, BossPhaseDef } from "./types";

/**
 * One content-validation failure (`AGENTS.md` §4's diagnostic shape, matching
 * `content/registry/validate`'s `ContentIssue`: file, field, rule, message).
 */
export interface BossContentIssue {
  /** The authored file the bad record came from. */
  readonly file: string;
  /** The offending field path, e.g. `phases[0].moves[1].requiresTelegraph`. */
  readonly field: string;
  /** The rule ID the record violates. */
  readonly ruleId: string;
  /** Human-readable explanation, naming the offending value. */
  readonly message: string;
}

/** The authored catalogue paired with its file paths, for diagnostics. */
export interface BossSource {
  /** The `content/bosses/**` file the record was authored in. */
  readonly file: string;
  /** The record itself. */
  readonly def: BossDef;
}

/**
 * Check one move against `06` §10.4 / `R-12.6`. **The heavy/telegraph pair is the
 * binding one**: a heavy move without a telegraph is an unavoidable high-damage
 * attack, which `06.10.1` forbids outright.
 */
function validateMove(
  file: string,
  phaseIndex: number,
  moveIndex: number,
  move: BossMoveDef,
  issues: BossContentIssue[],
): void {
  const at = `phases[${phaseIndex}].moves[${moveIndex}]`;

  // `06` §10.4 / R-12.6 — the negative direction this validator exists for.
  if (move.heavy && !move.requiresTelegraph) {
    issues.push({
      file,
      field: `${at}.requiresTelegraph`,
      ruleId: "R-12.6",
      message: `move "${move.id}" is heavy but declares requiresTelegraph: false — 06 §10.4 is binding: every high-damage boss attack must telegraph for its entire wind-up, so a heavy move with no telegraph is unavoidably damaging (R-12.6).`,
    });
  }

  // A move with no weight can never be drawn, so authoring one is a silent no-op.
  if (!(move.selectionWeight > 0)) {
    issues.push({
      file,
      field: `${at}.selectionWeight`,
      ruleId: "R-16.4",
      message: `move "${move.id}" has selectionWeight ${move.selectionWeight} — a move with no positive weight can never be drawn by the weighted walk, so the row is dead content (R-16.4's ascending-id weighted draw).`,
    });
  }

  // R-12.6 — a heavy move uses the heavy wind-up, and no wind-up may be shorter
  // than the floor R-12.7 sets (which enrage is also held to).
  if (move.windupS < BOSS_MIN_WINDUP_S) {
    issues.push({
      file,
      field: `${at}.windupS`,
      ruleId: "R-12.7",
      message: `move "${move.id}" declares windupS ${move.windupS}s, below BOSS_MIN_WINDUP_S (${BOSS_MIN_WINDUP_S}s) — R-12.7 floors every telegraph wind-up at that value, and content may not author below the floor.`,
    });
  }

  // A range bracket that cannot contain any distance is a move that never fires.
  if (move.maxRangeM < move.minRangeM) {
    issues.push({
      file,
      field: `${at}.maxRangeM`,
      ruleId: "R-12.6",
      message: `move "${move.id}" declares maxRangeM ${move.maxRangeM} < minRangeM ${move.minRangeM} — no distance can satisfy the [minRangeM, maxRangeM] bracket of 06 §10.2 step 1, so the move is unreachable.`,
    });
  }

  // R-12.12 — a move's summon pack is bounded by the cap, checked here so the
  // failure names the move that authored it rather than the phase that budgeted.
  if (move.summons !== undefined) {
    if (move.summons.count > BOSS_SUMMON_CAP) {
      issues.push({
        file,
        field: `${at}.summons.count`,
        ruleId: "R-12.12",
        message: `move "${move.id}" summons ${move.summons.count} adds, above BOSS_SUMMON_CAP (${BOSS_SUMMON_CAP}) — R-12.12 caps a boss's living adds at that value.`,
      });
    }
  }
}

/** Check one phase. `R-12.3` fixes the indexed shape; `R-12.12` the budgets. */
function validatePhase(
  file: string,
  phaseIndex: number,
  phase: BossPhaseDef,
  def: BossDef,
  issues: BossContentIssue[],
): void {
  const at = `phases[${phaseIndex}]`;

  // R-12.3 — phases are indexed 1..BOSS_PHASE_COUNT in ascending order.
  if (phase.index !== phaseIndex + 1) {
    issues.push({
      file,
      field: `${at}.index`,
      ruleId: "R-12.3",
      message: `phase at position ${phaseIndex} declares index ${phase.index} — R-12.3's phase indices are 1..${BOSS_PHASE_COUNT} in ascending order, and the FSM enters them monotonically.`,
    });
  }

  // R-12.3 — phase 1 opens the encounter at start; every later phase needs a
  // threshold that matches the rulebook's list.
  const expected = phaseIndex === 0 ? 1.0 : BOSS_PHASE_THRESHOLDS[phaseIndex - 1];
  if (expected !== undefined && phase.enterAtHpFrac !== expected) {
    issues.push({
      file,
      field: `${at}.enterAtHpFrac`,
      ruleId: "R-12.3",
      message: `phase ${phase.index} enters at HP fraction ${phase.enterAtHpFrac}, but R-12.3 fixes BOSS_PHASE_THRESHOLDS so phase ${phase.index} is entered at ${expected} (phase 1 opens the encounter at 1.0).`,
    });
  }

  // R-12.4 — the phase multipliers are the rulebook's, not the author's.
  const speedOk = phase.attackSpeedMult > 0;
  if (!speedOk) {
    issues.push({
      file,
      field: `${at}.attackSpeedMult`,
      ruleId: "R-12.4",
      message: `phase ${phase.index} declares attackSpeedMult ${phase.attackSpeedMult} — R-12.4's multiplier is a positive frequency factor.`,
    });
  }

  // R-12.12 — a phase's summon budget may not exceed the cap.
  const budget = def.summonBudgetPerPhase[phaseIndex];
  if (budget !== undefined && budget > BOSS_SUMMON_CAP) {
    issues.push({
      file,
      field: `summonBudgetPerPhase[${phaseIndex}]`,
      ruleId: "R-12.12",
      message: `phase ${phase.index}'s summon budget is ${budget}, above BOSS_SUMMON_CAP (${BOSS_SUMMON_CAP}) — R-12.12 requires per-phase budgets never to exceed the cap.`,
    });
  }
  if (phase.summonBurstOnEnter !== undefined) {
    if (budget === undefined) {
      issues.push({
        file,
        field: `${at}.summonBurstOnEnter`,
        ruleId: "R-12.12",
        message: `phase ${phase.index} raises a summon burst but declares no summonBudgetPerPhase entry — R-12.12's per-phase budget is what bounds the burst, so a burst with no budget is unbounded.`,
      });
    } else if (phase.summonBurstOnEnter > budget) {
      issues.push({
        file,
        field: `${at}.summonBurstOnEnter`,
        ruleId: "R-12.12",
        message: `phase ${phase.index} raises ${phase.summonBurstOnEnter} adds on entry, above its own summonBudgetPerPhase entry of ${budget} — R-12.12 bounds the burst by the phase budget.`,
      });
    }
  }

  // R-12.8 — a hazard hook raises a mechanic the record hosts; a hook naming any other
  // is skipped at runtime, so its phase would carry a hazard that never appears.
  const hooks: { readonly field: string; readonly kind: string }[] = [];
  for (let h = 0; h < (phase.onEnterHazards?.length ?? 0); h += 1) {
    hooks.push({ field: `${at}.onEnterHazards[${h}]`, kind: phase.onEnterHazards![h]!.kind });
  }
  for (let m = 0; m < phase.moves.length; m += 1) {
    const hazard = phase.moves[m]!.spawnsHazard;
    if (hazard !== undefined)
      hooks.push({ field: `${at}.moves[${m}].spawnsHazard`, kind: hazard.kind });
  }
  for (const hook of hooks) {
    if (!def.arenaMechanics.some((mechanic) => mechanic.kind === hook.kind)) {
      issues.push({
        file,
        field: hook.field,
        ruleId: "R-12.8",
        message: `boss "${def.id}" raises a "${hook.kind}" hazard here but declares no "${hook.kind}" arena mechanic — the hook would be skipped and the phase would carry a hazard that never appears (R-12.8).`,
      });
    }
  }

  // R-12.3 — an empty script is a phase in which the boss does nothing.
  if (phase.moves.length === 0) {
    issues.push({
      file,
      field: `${at}.moves`,
      ruleId: "R-12.3",
      message: `phase ${phase.index} declares no moves — 06 §10.2 step 1 builds the eligible set from the phase's move list, so an empty list leaves the boss silent for the whole phase.`,
    });
  }

  for (let m = 0; m < phase.moves.length; m += 1) {
    validateMove(file, phaseIndex, m, phase.moves[m]!, issues);
  }
}

/**
 * Validate one boss record against `06` §9.1/§10.1 and the `R-12` rules.
 * Returns every issue found, so one load reports all of them.
 */
export function validateBoss(file: string, def: BossDef): readonly BossContentIssue[] {
  const issues: BossContentIssue[] = [];

  // R-12.3 — up to BOSS_PHASE_COUNT phases, and the first opens the encounter.
  if (def.phases.length === 0) {
    issues.push({
      file,
      field: "phases",
      ruleId: "R-12.3",
      message: `boss "${def.id}" declares no phases — R-12.2's ACTIVE state runs the selected phase's attack script, so a boss with no phases can never act.`,
    });
  }
  if (def.phases.length > BOSS_PHASE_COUNT) {
    issues.push({
      file,
      field: "phases",
      ruleId: "R-12.3",
      message: `boss "${def.id}" declares ${def.phases.length} phases, above BOSS_PHASE_COUNT (${BOSS_PHASE_COUNT}) — R-12.3 fixes the maximum at that value.`,
    });
  }

  // R-12.12 — the budget array is parallel to the phase list. A shorter array
  // would leave the last phase's burst unbounded, which is why it is checked.
  if (def.summonBudgetPerPhase.length !== def.phases.length) {
    issues.push({
      file,
      field: "summonBudgetPerPhase",
      ruleId: "R-12.12",
      message: `boss "${def.id}" declares ${def.summonBudgetPerPhase.length} summon budgets for ${def.phases.length} phases — R-12.12's per-phase budgets are parallel to the phase list, so a missing entry leaves that phase unbounded.`,
    });
  }

  // R-12.7 — enrage multiplies the move speed, so the base must be a positive,
  // finite speed for the multiplication to mean anything.
  if (!(def.moveSpeedMps > 0) || !Number.isFinite(def.moveSpeedMps)) {
    issues.push({
      file,
      field: "moveSpeedMps",
      ruleId: "R-12.7",
      message: `boss "${def.id}" declares moveSpeedMps ${def.moveSpeedMps} — R-12.7's enrage speed multiplier needs a positive finite base speed.`,
    });
  }

  // R-12.12 / R-12.8 — summons and rift emissions realise this archetype.
  if (def.addsEnemyDefId.length === 0) {
    issues.push({
      file,
      field: "addsEnemyDefId",
      ruleId: "R-12.12",
      message: `boss "${def.id}" names no add archetype — its summons and rift emissions would have nothing to realise.`,
    });
  }

  // R-12.10 — the CC profile and the cap are the boss's R-12.10 windows.
  if (def.cc !== "boss") {
    issues.push({
      file,
      field: "cc",
      ruleId: "R-12.10",
      message: `boss "${def.id}" declares cc "${def.cc}" — R-12.10 defines the boss CC windows (Freeze/Slow immune, Shock/Vulnerability halved, knockback/Stun immune), so a boss record's CC profile is "boss".`,
    });
  }
  if (def.damageCapPerHit < 0) {
    issues.push({
      file,
      field: "damageCapPerHit",
      ruleId: "R-12.10",
      message: `boss "${def.id}" declares damageCapPerHit ${def.damageCapPerHit} — R-12.10's cap is a non-negative damage value whose 0 means UNCAPPED (R-6.13 sub-stage 5c), so a negative cap is undefined.`,
    });
  }

  for (let p = 0; p < def.phases.length; p += 1) {
    validatePhase(file, p, def.phases[p]!, def, issues);
  }

  return issues;
}

/**
 * `06` §10.1 — every move's `abilityRef` resolves to a record in `content/bosses/moves`, and
 * a record that can hurt has a shape. {@link validateBossCatalog} runs it over the authored
 * records; {@link validateBoss} stays structural, so a hand-built record can be checked alone.
 */
export function validateBossMoveRecords(file: string, def: BossDef): readonly BossContentIssue[] {
  const issues: BossContentIssue[] = [];
  for (let p = 0; p < def.phases.length; p += 1) {
    const phase = def.phases[p]!;
    for (let m = 0; m < phase.moves.length; m += 1) {
      const move = phase.moves[m]!;
      const at = `phases[${p}].moves[${m}]`;
      // `06` §10.1 — the `abilityRef` resolves through the boss move records, so a move whose
      // record is missing would be selected, telegraphed and then do nothing.
      const effect = bossMoveEffectFor(move.abilityRef);
      if (effect === undefined) {
        issues.push({
          file,
          field: `${at}.abilityRef`,
          ruleId: "R-12.6",
          message: `move "${move.id}" names abilityRef "${move.abilityRef}", which has no record in content/bosses/moves — the move would telegraph and then deal nothing (06 §10.1).`,
        });
      } else if (!(effect.damageFrac > 0) && !(effect.reachM > 0)) {
        // A shapeless record: its hazard or summon pack is the move's whole effect.
        if (move.spawnsHazard === undefined && move.summons === undefined) {
          issues.push({
            file,
            field: `${at}.abilityRef`,
            ruleId: "R-12.6",
            message: `move "${move.id}" uses the shapeless record "${effect.id}" but declares neither a hazard nor a summon pack, so nothing happens on its active frame (06 §10.1).`,
          });
        }
      } else if (!(effect.damageFrac > 0) || !(effect.reachM > 0)) {
        issues.push({
          file,
          field: `${at}.abilityRef`,
          ruleId: "R-12.6",
          message: `record "${effect.id}" is a ${effect.kind} with damageFrac ${effect.damageFrac} and reachM ${effect.reachM}; both must be positive or the move cannot hurt (06 §10.1).`,
        });
      }
    }
  }
  return issues;
}

/** Validate a whole boss catalogue. An empty array means every record resolves. */
export function validateBossCatalog(sources: readonly BossSource[]): readonly BossContentIssue[] {
  const issues: BossContentIssue[] = [];
  for (const source of sources) {
    for (const issue of validateBoss(source.file, source.def)) {
      issues.push(issue);
    }
    for (const issue of validateBossMoveRecords(source.file, source.def)) {
      issues.push(issue);
    }
  }
  return issues;
}

/**
 * Throw with a diagnostic listing every issue, naming file, field and rule ID
 * (`AGENTS.md` §4). Called by the load path so no invalid boss reaches a run.
 */
export function assertValidBossCatalog(sources: readonly BossSource[]): void {
  const issues = validateBossCatalog(sources);
  if (issues.length === 0) return;
  const lines = issues.map((i) => `  ${i.file} → ${i.field} [${i.ruleId}]: ${i.message}`);
  throw new Error(
    `Boss content validation failed (${issues.length} issue(s)):\n${lines.join("\n")}`,
  );
}
