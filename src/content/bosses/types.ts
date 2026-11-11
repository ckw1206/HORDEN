/**
 * `content/bosses/types` — the `BossDef` content record and its nested shapes
 * (`06` §9.1, `06` §10.1, `10` §3.1's `content/bosses`, L1).
 *
 * **Owner.** `06` §12's traceability table names `content/bosses/types.ts` the
 * owner of `BossDef` (`R-12.1`), so this file **transcribes `06` §9.1** and
 * `06` §10.1's `BossMoveDef`. `11-content-schemas.md` §5.7's sibling treatment
 * of `EnemyDef` is the precedent: where a schema doc restates the shape, `06`'s
 * §9.1 is the owner and the consumer conforms (`AGENTS.md` §1).
 *
 * **A boss is content, not code** (charter §2.4, `R-18.16`): one data record
 * carrying its phase script, its arena mechanics and its summon budgets. Adding
 * a boss is a new file plus a catalogue line, and **nothing branches on
 * `BossDefId`** — the FSM reads `phases`, the arena layer reads
 * `arenaMechanics[]`, and the summon layer reads `summonBudgetPerPhase[]`. The
 * two MVP bosses differ only in their data.
 *
 * **Numbers live in `01`, cited by ID, never restated here** (`AGENTS.md` §1).
 * Every value this record's *fields* carry at M4 is either an authored content
 * value (a boss's own HP/damage row, its own move weights) or a rulebook
 * constant read from `./constants` — and `./constants` names the rule that owns
 * each one. `06` §10.5's worked example writes `BOSS_WINDUP_DEFAULT_S` into a
 * move rather than the literal `0.80`, and the records here do the same.
 *
 * **Units** follow `11` §4 (11.4.3): `_s` seconds, `_m` metres, `_mult` dimensionless.
 * The record never stores ticks — a tick count is derived at load from the
 * seconds the record authors (`R-12.6`: *"declares windup / active / recovery in
 * ticks (authored in seconds, converted)"*).
 *
 * This module is declarations only — no runtime value, no catalogue, no
 * validator. The load-time validator lives in `./validate` (`11` §2); this file
 * ships the shape, and the shape is what the validator holds records to.
 */

import type { AbilityDefId } from "@/core/ids";
import type { Element } from "@/core/content-enums";
import type { CcProfile } from "@/content/keys";
import type { TelegraphStyleId } from "@/content/enemies";

/**
 * A branded boss-definition id (`06` §9.1's `BossDefId`; `16` §2.2 and `11`
 * §5.9/§5.18 reference it).
 *
 * **Why the brand is declared here and not in `core/ids`.** `core/ids` is the
 * house home for a content id brand and already declares `EnemyDefId`,
 * `EliteDefId` and the rest — but the design set names `BossDefId` without giving it a
 * declaration site anywhere in `src/`. The two options are to widen another
 * owner's file or to declare the brand at the boss records' own module. `AGENTS.md` §1 gives a shared artifact
 * one owner; `content/bosses` owns `BossDef` (`06` §12's traceability row) and is
 * therefore the correct owner for its id type until `core/ids` takes it.
 *
 * **This is a single declaration site, not a duplicate**: the identifier appears
 * nowhere else in `src/` (verified). Moving it into `core/ids` later is a
 * one-line move plus a re-export, and the brand string is unchanged, so no
 * literal at a record changes. Declaring it here avoids editing a file this
 * module does not own.
 *
 * The brand matters: a bare string is **not** assignable, so a record cannot
 * accidentally pass a display name or an ability id where a boss id is expected.
 */
export type BossDefId = string & { readonly __brand: "BossDefId" };

/**
 * A boss arena-mechanic key (`06` §9.6, `R-12.8`). The two MVP mechanics are the
 * rulebook's own names; this is a closed set fixed by rule, so a third member is
 * a rulebook change, not a content author's choice.
 *
 * Declared here rather than in `content/keys` because `content/keys` is
 * **append-only and shared M2 → M3 → M4** (`15` §6) and is owned by another M4
 * task; this union has one consumer (`sim/boss/arena-mechanics`) and one
 * producer (these two records), so it is not vocabulary shared across kinds.
 */
export type ArenaMechanicKind = "slamZone" | "bossRift";

/** The arena-mechanic kinds as a runtime list, in `06` §9.6's order. */
export const ARENA_MECHANIC_KINDS: readonly ArenaMechanicKind[] = ["slamZone", "bossRift"];

/**
 * The arena mechanic's placement mode (`06` §9.6, `07-world-stages.md`'s
 * `ArenaDef`). `at_player` places the hazard on the player's current position —
 * the avoidable ground-telegraph case; `anchored` places it at a named arena
 * anchor. The distinction is data, so the arena layer needs no branch on a boss.
 */
export type ArenaMechanicPlacement = "at_player" | "anchored";

/**
 * An arena mechanic hook (`06` §9.1's `ArenaMechanicDef`, `R-12.8`). It is
 * **data**: the hazard kind, its placement, its numbers and its cadence. The
 * arena layer resolves the kind through {@link ARENA_MECHANIC_KINDS}; nothing
 * outside `sim/boss/arena-mechanics` compares it.
 */
export interface ArenaMechanicDef {
  /** Which MVP mechanic this is (`R-12.8`). */
  readonly kind: ArenaMechanicKind;
  /** How the hazard is placed (R-2.2's arena hooks, `07`). */
  readonly placement: ArenaMechanicPlacement;
  /**
   * Damage the hazard erupts for, when it deals damage. **Omitted** for a
   * spawner mechanic (`bossRift` emits enemies rather than damage), which is why
   * this is optional rather than zero: a zero would be a restatement of "deals
   * no damage" and a second way to say the same thing.
   */
  readonly damage?: number;
  /** Eruption radius in metres, when the mechanic is a damaging ground AoE. */
  readonly radiusM?: number;
  /** Telegraph window in seconds — the indicator is visible for all of it (`R-12.6`). */
  readonly windupS?: number;
  /** Emit interval in seconds, for a spawner mechanic (`R-12.8`). */
  readonly intervalS?: number;
  /** Adds emitted per interval, for a spawner mechanic (`R-12.8`). */
  readonly emitCount?: number;
  /**
   * The archetype the spawner emits, when it emits a specific type. Absent
   * means "draw from the region weight column" (`06` §9.5), which is what keeps
   * the region's own composition in charge of what a rift spawns.
   */
  readonly emitEnemyDefId?: string;
}

/**
 * A hazard hook a phase's `onEnter` spawns (`06` §9.1's `HazardHook`, `R-12.5`).
 * It names a mechanic by kind and lets the phase override the mechanic's
 * authored numbers — a per-phase AoE is the same mechanic with a different
 * radius, not a new mechanic.
 */
export interface HazardHook {
  /** The mechanic to raise on phase entry (`R-12.8`). */
  readonly kind: ArenaMechanicKind;
  /** Override the mechanic's radius, when this phase's version differs. */
  readonly radiusM?: number;
  /** Override the mechanic's damage, when this phase's version differs. */
  readonly damage?: number;
}

/**
 * The summon pack a move or a phase entry raises (`06` §10.1's `summons`,
 * `R-12.12`). `count` is bounded by the phase's `summonBudgetPerPhase` entry and
 * the encounter's `BOSS_SUMMON_CAP`; the validator checks both, so a content
 * author cannot author a pack the cap forbids.
 */
export interface BossSummonDef {
  /** Adds to raise (`R-12.12`). */
  readonly count: number;
  /** Radial spread of the pack, in metres. */
  readonly spread: number;
}

/**
 * One move in a phase's attack script (`06` §10.1, `06` §10.5). Every timing is
 * authored in **seconds** and converted to ticks at load (`R-12.6`) — the FSM
 * counts ticks and never reads a clock (`R-16.3`).
 */
export interface BossMoveDef {
  /**
   * The move's stable identity. **This is the ordering key the scheduler's
   * weighted draw walks** (`R-16.4`: *"weighted-table draws walk in ascending id
   * order"*), which is why it is a string and why a move id is never reordered
   * after authoring: reordering the ids changes the draw for a fixed seed.
   */
  readonly id: string;
  /** The ability resolved through the offense model (`R-5`). */
  readonly abilityRef: AbilityDefId;
  /** Relative target frequency; must be `> 0` for the move to be drawable. */
  readonly selectionWeight: number;
  /** Minimum distance to the player at which this move is eligible, metres. */
  readonly minRangeM: number;
  /** Maximum distance to the player at which this move is eligible, metres. */
  readonly maxRangeM: number;
  /** Wind-up window in seconds (`R-12.6`; `BOSS_HEAVY_WINDUP_S` when `heavy`). */
  readonly windupS: number;
  /** Active (damage-frame) window in seconds (`R-12.6`). */
  readonly activeS: number;
  /** Recovery tail in seconds (`R-12.6`). */
  readonly recoveryS: number;
  /**
   * `true` for a high-damage attack (`06` §10.4). A heavy move uses the longer
   * `BOSS_HEAVY_WINDUP_S` telegraph; it is the content-side marker of the
   * binding telegraph-and-avoid requirement.
   */
  readonly heavy: boolean;
  /**
   * Whether the telegraph indicator must be visible for the **entire** wind-up
   * (`R-12.6`, `06` §10.4 — BINDING). **The validator rejects `heavy: true`
   * with `requiresTelegraph: false`**: an untelegraphed heavy attack is
   * unavoidable damage, which `06.10.1` forbids outright.
   */
  readonly requiresTelegraph: boolean;
  /** Per-move cooldown in seconds, counted down only inside `ACTIVE` (`R-12.5`). */
  readonly cooldownS: number;
  /** A hazard this move raises on its active frame (`R-12.8`). */
  readonly spawnsHazard?: HazardHook;
  /** A summon pack this move raises (`R-12.12`). */
  readonly summons?: BossSummonDef;
}

/**
 * One phase of a boss encounter (`06` §9.1's `BossPhaseDef`, `R-12.3`, `R-12.4`).
 * A boss holds up to `BOSS_PHASE_COUNT` of these, indexed `1..3`; the FSM enters
 * them monotonically, never twice, and never more than one per tick (`R-12.3`).
 */
export interface BossPhaseDef {
  /** `1 | 2 | 3` — the monotonic phase index (`R-12.3`). */
  readonly index: 1 | 2 | 3;
  /**
   * The HP fraction of max HP at or below which this phase is entered
   * (`R-12.3`'s `BOSS_PHASE_THRESHOLDS`). Phase 1's is `1.0` — it is the
   * encounter's opening phase and is entered at start, not by a crossing.
   */
  readonly enterAtHpFrac: number;
  /** Attack-frequency multiplier for this phase (`R-12.4`). */
  readonly attackSpeedMult: number;
  /** Recovery-window multiplier for this phase (`R-12.4`). */
  readonly recoveryMult: number;
  /** Whether Slow is refused outright in this phase (`R-12.10`). */
  readonly slowImmune: boolean;
  /** The phase's attack script (`06` §10.1). */
  readonly moves: readonly BossMoveDef[];
  /** Adds raised when this phase is entered (`R-12.5`, `R-12.12`). */
  readonly summonBurstOnEnter?: number;
  /** Hazards raised when this phase is entered (`R-12.5`, `R-12.6`). */
  readonly onEnterHazards?: readonly HazardHook[];
  /** Whether this is the phase-3 signature attack (`R-12.4`). */
  readonly signature?: boolean;
}

/**
 * The reward block (`06` §9.1's `rewards`, `R-9.1`, `R-15.7`).
 *
 * `essencePerTier` is `true` rather than a number on purpose: `R-9.1` owns the
 * Essence-per-tier table and a boss's award is that table's `guardian`/
 * `finalboss` row. A numeric field here would be a **second declaration site**
 * for a rulebook number (`AGENTS.md` §1).
 */
export interface BossRewards {
  /** Grant the tier's `R-9.1` Essence row on death. Always true at M4. */
  readonly essencePerTier: true;
  /** An optional declared unlock granted on death (`R-15.7`); absent at M4. */
  readonly unlockId?: string;
}

/**
 * A boss encounter (`06` §9.1). One record fully describes an encounter: its
 * scaled base stats, its phase script, its arena mechanics, its summon budgets
 * and its rewards. **No field is read by a branch on `id`** — that is the
 * property that makes the second boss a data file rather than a code change.
 */
export interface BossDef {
  /** `guardian_rootbeast | finalboss_rootheart` (`R-12.1`). */
  readonly id: BossDefId;
  /** The original-IP, player-visible name. */
  readonly displayName: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** The arena this encounter takes place in (`R-2.3`). */
  readonly arenaId: string;
  /** Base max HP before `R-12.11` scaling. */
  readonly baseMaxHealth: number;
  /** Base damage before `R-12.11` scaling. */
  readonly baseDamage: number;
  /**
   * Base ground speed in metres per second, before `R-12.7`'s enrage multiplier.
   * The rulebook gives bosses a speed multiplier but no base speed, so the base is
   * authored per record (`DECISIONS.md` D-130).
   */
  readonly moveSpeedMps: number;
  /**
   * The enemy archetype this boss's summons and rift emissions realise, unless a
   * mechanic names its own (`R-12.8`: "basic enemies"). An `EnemyDefId` string.
   */
  readonly addsEnemyDefId: string;
  /** The collision capsule, in metres (`R-2.7`). */
  readonly capsule: { readonly radius: number; readonly height: number };
  /** The boss's element (`R-6.6`). */
  readonly element: Element;
  /** The CC profile the boss obeys — `"boss"` (`R-12.10`). */
  readonly cc: CcProfile;
  /**
   * The per-instance damage clamp (`R-12.10`), defaulting to
   * `BOSS_DAMAGE_CAP_PER_HIT`. **`0` means uncapped** (`R-6.13`'s sub-stage
   * `5c`), never "cap of zero" — the two are different statements and only the
   * former is expressible here.
   */
  readonly damageCapPerHit: number;
  /** The phase script, in ascending `index` (`R-12.3`). */
  readonly phases: readonly BossPhaseDef[];
  /** The arena mechanics this encounter's arena hosts (`R-12.8`). */
  readonly arenaMechanics: readonly ArenaMechanicDef[];
  /**
   * Per-phase summon budget, parallel to `phases` (`R-12.12`). Each entry is at
   * most `BOSS_SUMMON_CAP`; the validator checks the whole array, so a phase
   * cannot author a budget the cap forbids.
   */
  readonly summonBudgetPerPhase: readonly number[];
  /** Reward data (`R-9.1`, `R-15.7`). */
  readonly rewards: BossRewards;
  /**
   * Whether this is the run's final boss. `R-12.13`: the final boss sets the run
   * outcome to `victory` (`R-1.11`) — the one behavioural difference between the
   * two MVP bosses, and it is a field rather than a branch on `id`.
   */
  readonly isFinal: boolean;
  /** The tier the `R-9.1` XP/Essence rows are read from. */
  readonly tier: "guardian" | "finalboss";
  /** The telegraph look key the presentation layer renders (`09`, no sim effect). */
  readonly telegraphStyle: TelegraphStyleId;
}
