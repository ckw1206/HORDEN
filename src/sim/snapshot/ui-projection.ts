/**
 * `sim/snapshot/ui-projection` — the `UiProjection` producer (`02` §9.2,
 * `10-modules.md` §10).
 *
 * **What it is.** `publishUiProjection(sim, out)` fills a caller-owned
 * `UiProjection` (declared at L0 in `core/contracts`, imported downward and never
 * redeclared) from the sim's current state. `ui/sim-bridge` copies the result into
 * the UI store; the sim is unaware of the bridge (`02` §9.2).
 *
 * **Read-only.** Nothing here writes a `World` or `Sim` field, draws from an RNG
 * stream, or advances a clock. Per-sim scratch lives in `WeakMap`s off the sim,
 * the same device as `publishRenderSnapshot`, and is never read by gameplay, so
 * publishing every tick leaves the `R-16.5` hash identical to not publishing.
 *
 * **No per-call allocation (`AGENTS.md` §4).** The `activeAbilities` rows, the
 * `boss` block, the `choice` block and the throttle's probe projection are
 * allocated once and reused; `activeAbilities.length` is resized in place. The one
 * remaining allocation is the iterator of the `Boss` store's `slots()` generator,
 * and only while a boss is bound.
 *
 * **Cadence (`02` §9.2).** `publishUiProjection` fills unconditionally.
 * `publishUiProjectionIfDue` is the throttled entry: it fills only on a
 * transition edge or the heartbeat, and returns whether it did.
 *
 * **Fields with no sim source today** are set to their neutral value, never
 * invented:
 * - `objective` is `""`: no sim state holds objective text (`07` composes it in
 *   the UI; `08` Deferred item 3 is open).
 * - With no live `Player` row (after `R-7.6`'s despawn) `hp`, `hpMax` and `shield`
 *   are `0`.
 *
 * Determinism (`AGENTS.md` §4): plain reads and `+ - * /`, ascending-index loops,
 * no `Map`/`Set` iteration, no sort, no clock.
 */

import type { UiProjection } from "@/core/contracts";
import type { ChoiceCandidate } from "@/core/events";
import type { EntityHandle } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import { TICKS_PER_SECOND } from "@/core/time";
import { ABILITY_DEFS, abilityDefsById, SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { LIVE_TUNING } from "@/content/tuning";
import { IMP_BOONS, ROUND_EVENT_DEFS } from "@/content/events";
import type { Sim } from "../bootstrap";
import {
  activeArrowAttribute,
  createAbilityStats,
  resolveAbilityStats,
  type AbilityInstance,
} from "../abilities";
import type { BossStore } from "../boss";
import { playerStunTicks, type HealthStore, type PlayerRow } from "../combat";
import { DASH_RECHARGE_MIN_TICKS, DASH_RECHARGE_TICKS } from "../player";
import { runDashRechargePct, sumRunModifiers, xpToNext } from "../progression";
import { PORTAL_TOTAL_TICKS, type StageState } from "../stage";

/** The player is entity slot 1 in every `createSim` world (slot 0 is `NULL_HANDLE`). */
const PLAYER_SLOT_INDEX = 1;

/**
 * `02` §9.2's idle heartbeat while `RUN_ACTIVE`. The design states a default
 * rate, not a rulebook value (`02` Deferred item 2), so it is named once here.
 */
const UI_HEARTBEAT_HZ = 10;

/** Ticks between heartbeats (`R-1.1`: ticks are the sim's time). */
export const UI_HEARTBEAT_TICKS = TICKS_PER_SECOND / UI_HEARTBEAT_HZ;

type ActiveRow = UiProjection["activeAbilities"][number];
type BossBlock = NonNullable<UiProjection["boss"]>;
type ChoiceBlock = NonNullable<UiProjection["choice"]>;
type RoundBlock = NonNullable<UiProjection["round"]>;
type RoundEventBlock = NonNullable<RoundBlock["event"]>;
type PortalBlock = NonNullable<UiProjection["portal"]>;
type BoonRow = NonNullable<UiProjection["boons"]>[number];
type PlayerReadStore = {
  has(index: number): boolean;
  forEachRow(fn: (index: number, row: PlayerRow) => void): void;
};

/**
 * The stage states a wave number means something in (`R-1.6`, `08` §6.7): the wave is running,
 * or it just finished and stays current until the next starts. A keyed table, not a chain.
 */
const WAVE_STATES: Readonly<Record<StageState, boolean>> = {
  REGION_ENTER: false,
  WAVE_ACTIVE: true,
  WAVE_COMPLETE: true,
  REGION_COMPLETE: false,
  GATE_ENCOUNTER: false,
  PORTAL_SPAWNED: false,
  PORTAL_CHARGING: false,
  REGION_TRANSITION: false,
  FINAL_REGION: false,
  RUN_COMPLETE: false,
};

/** The reusable blocks one `out` projection points at. */
interface Scratch {
  readonly actives: ActiveRow[];
  readonly boss: BossBlock;
  readonly choice: ChoiceBlock;
  readonly round: RoundBlock;
  readonly roundEvent: RoundEventBlock;
  readonly portal: PortalBlock;
  /** One row per timed imp boon, and the list `out.boons` points at. */
  readonly boonRows: BoonRow[];
  readonly boons: BoonRow[];
  /** The `Player` row's dash columns, copied by `onPlayerRow` (a closure made once). */
  dashCharges: number;
  dashRechargeTicks: number;
  stunTicksLeft: number;
  readonly onPlayerRow: (index: number, row: PlayerRow) => void;
}

const SCRATCH = new WeakMap<object, Scratch>();

/** A fresh neutral projection: a run that has not started publishing yet. */
export function createUiProjection(): UiProjection {
  return {
    phase: "BOOTSTRAP",
    hp: 0,
    hpMax: 0,
    shield: 0,
    level: 1,
    xp: 0,
    xpToNext: 0,
    runTimeS: 0,
    regionIndex: 0,
    objective: "",
    essenceRunTotal: 0,
    goldRunTotal: 0,
    activeAbilities: [],
    ultimate: { abilityId: "", cooldownLeft: 0, cooldownMax: 0, ready: false },
    dash: { charges: 0, chargesMax: 0, rechargeLeft: 0, rechargeMax: 0 },
    stun: { left: 0, max: 0 },
    regionNameKey: "",
    // A pre-run projection is not in the level-up screen: `choice`, `boss`, `waveIndex` and
    // `portal` stay absent.
  };
}

function scratchFor(out: UiProjection): Scratch {
  let scratch = SCRATCH.get(out);
  if (scratch === undefined) {
    const actives: ActiveRow[] = [];
    for (let i = 0; i < SLOTS_ACTIVE_MAX; i += 1) {
      actives.push({ slotIndex: 0, abilityId: "", level: 1, cooldownLeft: 0, cooldownMax: 0 });
    }
    const made: Scratch = {
      actives,
      boss: { handle: NULL_HANDLE, phase: 0, hp: 0, hpMax: 0, displayName: "", enraged: false },
      choice: { source: "level", level: 1, candidates: [], rangesM: [], rerolls: 0, banishes: 0 },
      round: { index: 0 },
      roundEvent: { id: "", remainingS: 0, durationS: 0 },
      portal: { chargeTicks: 0, chargeTicksMax: PORTAL_TOTAL_TICKS },
      boonRows: IMP_BOONS.map((boon) => ({ id: boon.id, remainingS: 0, durationS: 0 })),
      boons: [],
      dashCharges: 0,
      dashRechargeTicks: 0,
      stunTicksLeft: 0,
      onPlayerRow: (index, row) => {
        if (index !== PLAYER_SLOT_INDEX) return;
        made.dashCharges = row.dashCharges;
        made.dashRechargeTicks = row.dashRechargeTicks;
        made.stunTicksLeft = row.stunTicksLeft;
      },
    };
    scratch = made;
    SCRATCH.set(out, scratch);
  }
  return scratch;
}

/** `R-5.17` — a cooldown held in ticks, shown in seconds (`R-1.1`). */
function ticksToSeconds(ticks: number): number {
  return ticks / TICKS_PER_SECOND;
}

/**
 * Fill `out` from the sim's current state, in place. Every field cites the rule
 * that owns its value; `out` is the only thing written.
 */
export function publishUiProjection(sim: Sim, out: UiProjection): void {
  const world = sim.world;
  const run = world.progression;
  const scratch = scratchFor(out);
  const stores = world.stores.byName;

  out.phase = world.run.phase; // R-1.14
  out.runTimeS = world.run.runTimeS; // R-1.15

  // R-7.1 health, R-7.3 shield. The `Player` row gates the read because a freed
  // slot 1 can be recycled by another entity (R-7.6, R-16.7).
  const player = stores.get("Player") as PlayerReadStore | undefined;
  const health = stores.get("Health") as HealthStore | undefined;
  const record =
    player?.has(PLAYER_SLOT_INDEX) === true ? health?.recordAt(PLAYER_SLOT_INDEX) : undefined;
  out.hp = record?.health ?? 0;
  out.hpMax = record?.maxHealth ?? 0;
  out.shield = record?.shield ?? 0;

  out.level = run.level; // R-9.6
  out.xp = run.xpTotal; // R-9.7
  out.xpToNext = xpToNext(run.level); // R-9.5
  out.regionIndex = world.stage.regionIndex; // R-13.1; 0 in Survival (R-1.12)
  out.objective = ""; // no sim source (module header)
  out.essenceRunTotal = run.essenceEarned; // R-15.4
  out.goldRunTotal = world.loot.ledger.gold; // R-23.14

  fillDash(player, run, out, scratch);
  fillStage(world.stage, out, scratch);
  out.regionNameKey = world.stage.regionId; // 07 §2: the HUD resolves the display name

  fillAbilities(world.slots, out, scratch);
  // R-21.14: the active arrow attribute, for the HUD's badge.
  const attribute = activeArrowAttribute(run.appliedCounts);
  // Assigned on every publish, never deleted, so the object keeps one shape.
  out.arrowAttribute = attribute === null ? undefined : attribute.id;
  fillBoss(stores.get("Boss") as BossStore | undefined, out, scratch);
  fillRound(world.round, out, scratch);
  fillBoons(run, world.tick, out, scratch);

  // R-9.8: the offer is open only in `LU_PRESENT`, while the session is in
  // `LEVEL_UP`. A selection delivered through `deliverLevelUpSelection` moves the
  // FSM to `LU_APPLY` at once, which closes it.
  if (run.levelUpState === "LU_PRESENT" && world.run.phase === "LEVEL_UP") {
    const choice = scratch.choice;
    // R-19.10: the source is the one the offer was retained with, not inferred.
    const roundOffer = run.openOfferSource === "round";
    choice.source = run.openOfferSource;
    if (roundOffer) choice.roundIndex = world.round.roundIndex;
    else delete choice.roundIndex;
    choice.level = run.level; // matches `LevelUpOffered.level` (02 §8.2)
    copyOffer(run.openOffer, choice.candidates); // R-9.9
    fillOfferRanges(sim, run.openOffer, choice.rangesM!); // R-20.13
    choice.rerolls = run.rerollsRemaining; // R-9.10
    choice.banishes = run.banishesRemaining; // R-9.10
    out.choice = choice;
  } else {
    delete out.choice;
  }
}

/**
 * `R-3.8`, `R-3.9`, `R-3.16` — the dash pip. `chargesMax` is the base count (no source of
 * bonus charges exists yet: the controller's `bonusCharges` is `0`); the recharge period is the
 * controller's own, `DASH_RECHARGE_TICKS` shrunk by `ΣdashRechargePct` to the floor, so the pip
 * and the timer it shows agree. Both timers are shown in seconds (`R-1.1`).
 */
function fillDash(
  player: PlayerReadStore | undefined,
  run: Sim["world"]["progression"],
  out: UiProjection,
  scratch: Scratch,
): void {
  const dash = out.dash;
  scratch.dashCharges = 0;
  scratch.dashRechargeTicks = 0;
  scratch.stunTicksLeft = 0;
  const bound = player?.has(PLAYER_SLOT_INDEX) === true;
  if (bound) player.forEachRow(scratch.onPlayerRow);
  let period = Math.round(DASH_RECHARGE_TICKS * (1 - runDashRechargePct(run)));
  if (period < DASH_RECHARGE_MIN_TICKS) period = DASH_RECHARGE_MIN_TICKS;
  dash.charges = scratch.dashCharges;
  dash.chargesMax = bound ? LIVE_TUNING.dashChargesBase : 0;
  dash.rechargeLeft = ticksToSeconds(scratch.dashRechargeTicks);
  dash.rechargeMax = bound ? ticksToSeconds(period) : 0;
  // R-8.9, R-30.8: the stun drain bar's source; `max` is the stun's full length at the player's resist.
  const stun = out.stun ?? (out.stun = { left: 0, max: 0 });
  stun.left = bound ? ticksToSeconds(scratch.stunTicksLeft) : 0;
  stun.max = bound
    ? ticksToSeconds(playerStunTicks(sumRunModifiers(run, "statusResist", "pctAdd")))
    : 0;
}

/** `R-1.6`, `R-1.9` — the wave number and the portal's charge, each present only while it exists. */
function fillStage(stage: Sim["world"]["stage"], out: UiProjection, scratch: Scratch): void {
  if (WAVE_STATES[stage.state]) out.waveIndex = stage.waveIndex;
  else delete out.waveIndex;
  if (stage.portalLive) {
    scratch.portal.chargeTicks = stage.portalChargeTicks;
    scratch.portal.chargeTicksMax = PORTAL_TOTAL_TICKS;
    out.portal = scratch.portal;
  } else {
    delete out.portal;
  }
}

/** The `durationS` of the event record `id` (`R-19.7`), or `0` for an unknown id. */
function eventDurationS(id: string): number {
  for (let i = 0; i < ROUND_EVENT_DEFS.length; i += 1) {
    const def = ROUND_EVENT_DEFS[i]!;
    if (def.id === id) return def.durationS;
  }
  return 0;
}

/**
 * `R-19.1`, `R-19.7` — the round index and the active event. `round` stays absent
 * until the first round starts. The event's duration is its record's `durationS`
 * (`ROUND_EVENT_DEFS`), which `world.round` does not copy.
 */
function fillRound(round: Sim["world"]["round"], out: UiProjection, scratch: Scratch): void {
  if (round.roundIndex <= 0) {
    delete out.round;
    return;
  }
  const block = scratch.round;
  block.index = round.roundIndex;
  if (round.eventId === null) {
    delete block.event;
  } else {
    const event = scratch.roundEvent;
    event.id = round.eventId;
    event.remainingS = ticksToSeconds(round.eventTicksRemaining);
    event.durationS = eventDurationS(round.eventId);
    block.event = event;
  }
  out.round = block;
}

/**
 * `R-9.9` — copy the run's open offer into the projection's candidate list, in
 * place: the candidate objects are reused (a grow allocates only the first time
 * an offer is larger than any before), so a publish allocates nothing and the UI
 * never holds a live sim object.
 */
function copyOffer(offer: readonly ChoiceCandidate[], into: ChoiceCandidate[]): void {
  for (let i = 0; i < offer.length; i += 1) {
    const source = offer[i]!;
    let target = into[i];
    if (target === undefined) {
      target = { upgradeDefId: source.upgradeDefId, rarity: source.rarity, drawnIndex: 0 };
      into[i] = target;
    }
    target.upgradeDefId = source.upgradeDefId;
    target.rarity = source.rarity;
    target.drawnIndex = source.drawnIndex;
  }
  into.length = offer.length;
}

const ABILITY_BY_ID = abilityDefsById(ABILITY_DEFS);
const UPGRADE_BY_ID = new Map(UPGRADE_DEFS.map((def) => [def.id as string, def]));
const EVOLUTION_BY_ID = new Map(EVOLUTION_DEFS.map((def) => [def.id as string, def]));
/** Scratch for one candidate's resolved numbers, so a publish allocates none. */
const offerStats = createAbilityStats();

/** The run's level of ability `abilityId` in an active slot, `0` when unowned. */
function ownedLevel(slots: Sim["world"]["slots"], abilityId: string): number {
  if (slots === null) return 0;
  for (let i = 0; i < slots.active.length; i += 1) {
    const instance = slots.active[i];
    if (instance !== null && instance !== undefined && instance.defId === abilityId) {
      return instance.level;
    }
  }
  return 0;
}

/**
 * `R-20.13` — each candidate's range: the ability it grants or levels at the run's level plus
 * one, or the evolution's output at its start level, resolved as the run would fire it (track,
 * tunings, reach ceiling). An effect is read structurally (`"abilityId" in effect`), never by
 * its `kind`. `NaN` where there is no ability or its range is 0.
 */
function fillOfferRanges(sim: Sim, offer: readonly ChoiceCandidate[], into: number[]): void {
  const world = sim.world;
  const ceiling = world.playerClass?.attackRangeMax ?? Number.POSITIVE_INFINITY;
  for (let i = 0; i < offer.length; i += 1) {
    let abilityId: string | null = null;
    let level = 0;
    const effects = UPGRADE_BY_ID.get(offer[i]!.upgradeDefId)?.effects;
    for (let e = 0; effects !== undefined && e < effects.length; e += 1) {
      const effect = effects[e]!;
      if ("abilityId" in effect) {
        abilityId = effect.abilityId;
        level = ownedLevel(world.slots, abilityId) + 1;
      } else if ("evolutionId" in effect) {
        const evolution = EVOLUTION_BY_ID.get(effect.evolutionId);
        if (evolution !== undefined) {
          abilityId = evolution.recipe.outputAbilityDefId;
          level = evolution.outputStartLevel;
        }
      }
    }
    const def = abilityId === null ? undefined : ABILITY_BY_ID.get(abilityId);
    let range = Number.NaN;
    if (def !== undefined) {
      resolveAbilityStats(def, level, world.progression.tunings, ceiling, offerStats);
      if (offerStats.range > 0) range = offerStats.range;
    }
    into[i] = range;
  }
  into.length = offer.length;
}

/** `R-5.1`/`R-5.17` — the active slots in ascending index, and the ultimate. */
function fillAbilities(slots: Sim["world"]["slots"], out: UiProjection, scratch: Scratch): void {
  const rows = out.activeAbilities;
  let count = 0;
  if (slots !== null) {
    for (let i = 0; i < slots.active.length; i += 1) {
      const instance = slots.active[i];
      if (instance === null || instance === undefined) continue;
      if (count >= scratch.actives.length) {
        scratch.actives.push({
          slotIndex: 0,
          abilityId: "",
          level: 1,
          cooldownLeft: 0,
          cooldownMax: 0,
        });
      }
      const row = scratch.actives[count]!;
      fillActiveRow(row, instance);
      rows[count] = row;
      count += 1;
    }
  }
  rows.length = count;

  const ultimate = out.ultimate;
  const instance = slots?.ultimate ?? null;
  if (instance === null) {
    ultimate.abilityId = "";
    ultimate.cooldownLeft = 0;
    ultimate.cooldownMax = 0;
    ultimate.ready = false;
  } else {
    ultimate.abilityId = instance.defId;
    ultimate.cooldownLeft = ticksToSeconds(instance.cooldownRemainingTicks);
    ultimate.cooldownMax = ticksToSeconds(instance.cadenceTicks); // R-5.15
    ultimate.ready = instance.cooldownRemainingTicks === 0; // R-5.17 cooldown readiness
  }
}

function fillActiveRow(row: ActiveRow, instance: AbilityInstance): void {
  row.slotIndex = instance.slotIndex;
  row.abilityId = instance.defId;
  row.level = instance.level; // R-10.8
  row.cooldownLeft = ticksToSeconds(instance.cooldownRemainingTicks); // R-5.17
  row.cooldownMax = ticksToSeconds(instance.cadenceTicks); // R-5.3
}

/** `R-12.2`/`R-12.3` — the lowest-slot bound boss, if any. */
function fillBoss(store: BossStore | undefined, out: UiProjection, scratch: Scratch): void {
  // `lowestEntry` is the first of the store's ascending-slot entries and
  // allocates nothing, so a publish with a bound boss creates no iterator.
  const entry = store?.lowestEntry();
  if (entry !== undefined) {
    const boss = scratch.boss;
    boss.handle = entry.handle as EntityHandle;
    boss.phase = entry.encounter.fsm.phaseIndex; // R-12.3
    boss.hp = entry.encounter.fsm.health; // R-7.1
    boss.hpMax = entry.encounter.fsm.maxHealth; // R-12.11
    boss.displayName = entry.encounter.def.displayName; // 06 §9.1
    boss.enraged = entry.encounter.fsm.enraged; // R-12.7
    out.boss = boss;
    return;
  }
  delete out.boss;
}

/**
 * `R-19.14` — the timed imp boons on the player: a boon is active while a buff entry with its
 * id as source is in `run.modifiers` (expired ones are dropped each tick, `R-21.9`).
 */
function fillBoons(
  run: Sim["world"]["progression"],
  tick: number,
  out: UiProjection,
  scratch: Scratch,
): void {
  const list = scratch.boons;
  list.length = 0;
  const mods = run.modifiers;
  for (let b = 0; b < IMP_BOONS.length; b += 1) {
    const boon = IMP_BOONS[b]!;
    if (boon.buff === null) continue;
    for (let i = 0; i < mods.length; i += 1) {
      const mod = mods[i]!;
      if (mod.sourceKind !== "buff" || mod.sourceId !== boon.id) continue;
      if (mod.expiresAtTick === undefined || mod.expiresAtTick <= tick) continue;
      const row = scratch.boonRows[b]!;
      row.remainingS = ticksToSeconds(mod.expiresAtTick - tick);
      row.durationS = boon.buff.durationS;
      list.push(row);
      break;
    }
  }
  if (list.length === 0) delete out.boons;
  else out.boons = list;
}

/** The scalars whose change is a transition edge (`02` §9.2), as last published. */
interface EdgeKey {
  phase: string;
  level: number;
  hp: number;
  hpMax: number;
  shield: number;
  regionIndex: number;
  ultimateReady: boolean;
  /** Bit `i` set when active row `i` is off cooldown. */
  readyMask: number;
  abilityCount: number;
  /** `-1` when no boss is bound. */
  bossPhase: number;
  /** `-1` when no level-up is open. */
  choiceLevel: number;
  /** `0` before the first round. */
  roundIndex: number;
  /** `""` when no round event is active. */
  eventId: string;
  /** `""` when no choice is open. */
  choiceSource: string;
  /** The open offer's upgrade ids, so a second offer at the same level is an edge. */
  choiceIds: string[];
  /** `0` outside a wave region. */
  waveIndex: number;
  portalLive: boolean;
  bossEnraged: boolean;
  dashCharges: number;
  stunned: boolean;
  /** The active imp boons' ids joined, `""` when none (`R-19.14`). */
  boonIds: string;
}

interface ThrottleState {
  /** The projection the edge test reads, so `out` is untouched on a skipped call. */
  readonly probe: UiProjection;
  readonly last: EdgeKey;
  published: boolean;
  lastTick: number;
}

const THROTTLES = new WeakMap<object, ThrottleState>();

function throttleFor(sim: Sim): ThrottleState {
  let state = THROTTLES.get(sim);
  if (state === undefined) {
    state = {
      probe: createUiProjection(),
      last: {
        phase: "",
        level: 0,
        hp: 0,
        hpMax: 0,
        shield: 0,
        regionIndex: 0,
        ultimateReady: false,
        readyMask: 0,
        abilityCount: 0,
        bossPhase: -1,
        choiceLevel: -1,
        roundIndex: 0,
        eventId: "",
        choiceSource: "",
        choiceIds: [],
        waveIndex: 0,
        portalLive: false,
        bossEnraged: false,
        dashCharges: 0,
        stunned: false,
        boonIds: "",
      },
      published: false,
      lastTick: 0,
    };
    THROTTLES.set(sim, state);
  }
  return state;
}

/** Whether `probe` differs from `last` on any `02` §9.2 transition edge. */
function edgeChanged(probe: UiProjection, last: EdgeKey): boolean {
  let readyMask = 0;
  for (let i = 0; i < probe.activeAbilities.length; i += 1) {
    if (probe.activeAbilities[i]!.cooldownLeft === 0) readyMask |= 1 << i;
  }
  return (
    probe.phase !== last.phase ||
    probe.level !== last.level ||
    probe.hp !== last.hp ||
    probe.hpMax !== last.hpMax ||
    probe.shield !== last.shield ||
    probe.regionIndex !== last.regionIndex ||
    probe.ultimate.ready !== last.ultimateReady ||
    readyMask !== last.readyMask ||
    probe.activeAbilities.length !== last.abilityCount ||
    (probe.boss?.phase ?? -1) !== last.bossPhase ||
    (probe.choice?.level ?? -1) !== last.choiceLevel ||
    (probe.round?.index ?? 0) !== last.roundIndex ||
    (probe.round?.event?.id ?? "") !== last.eventId ||
    (probe.choice?.source ?? "") !== last.choiceSource ||
    (probe.waveIndex ?? 0) !== last.waveIndex ||
    (probe.portal !== undefined) !== last.portalLive ||
    (probe.boss?.enraged ?? false) !== last.bossEnraged ||
    probe.dash.charges !== last.dashCharges ||
    (probe.stun !== undefined && probe.stun.left > 0) !== last.stunned ||
    boonKey(probe) !== last.boonIds ||
    offerChanged(probe.choice?.candidates, last.choiceIds)
  );
}

/** The active boons' ids, joined; boons are few and refresh rarely, so the join is cheap. */
function boonKey(probe: UiProjection): string {
  const boons = probe.boons;
  if (boons === undefined) return "";
  let key = "";
  for (let i = 0; i < boons.length; i += 1) key += `${boons[i]!.id};`;
  return key;
}

function offerChanged(candidates: readonly ChoiceCandidate[] | undefined, ids: string[]): boolean {
  const count = candidates?.length ?? 0;
  if (count !== ids.length) return true;
  for (let i = 0; i < count; i += 1) {
    if (candidates![i]!.upgradeDefId !== ids[i]) return true;
  }
  return false;
}

function recordEdgeKey(probe: UiProjection, last: EdgeKey): void {
  let readyMask = 0;
  for (let i = 0; i < probe.activeAbilities.length; i += 1) {
    if (probe.activeAbilities[i]!.cooldownLeft === 0) readyMask |= 1 << i;
  }
  last.phase = probe.phase;
  last.level = probe.level;
  last.hp = probe.hp;
  last.hpMax = probe.hpMax;
  last.shield = probe.shield;
  last.regionIndex = probe.regionIndex;
  last.ultimateReady = probe.ultimate.ready;
  last.readyMask = readyMask;
  last.abilityCount = probe.activeAbilities.length;
  last.bossPhase = probe.boss?.phase ?? -1;
  last.choiceLevel = probe.choice?.level ?? -1;
  last.roundIndex = probe.round?.index ?? 0;
  last.eventId = probe.round?.event?.id ?? "";
  last.choiceSource = probe.choice?.source ?? "";
  last.waveIndex = probe.waveIndex ?? 0;
  last.portalLive = probe.portal !== undefined;
  last.bossEnraged = probe.boss?.enraged ?? false;
  last.dashCharges = probe.dash.charges;
  last.stunned = probe.stun !== undefined && probe.stun.left > 0;
  last.boonIds = boonKey(probe);
  const candidates = probe.choice?.candidates;
  const count = candidates?.length ?? 0;
  last.choiceIds.length = count;
  for (let i = 0; i < count; i += 1) last.choiceIds[i] = candidates![i]!.upgradeDefId;
}

/**
 * The throttled entry (`02` §9.2): fill `out` and return `true` when a transition
 * edge occurred since the last fill, or when the heartbeat is due while
 * `RUN_ACTIVE`; otherwise leave `out` untouched and return `false`. The first
 * call for a sim always fills. The edges are the `02` §9.2 list — a change in HP,
 * max HP or shield, level, phase, a cooldown becoming ready or not, the boss's
 * phase — plus the region, the loadout size, the level-up screen opening, a new
 * round, a round event starting or ending, and the choice source changing.
 */
export function publishUiProjectionIfDue(sim: Sim, out: UiProjection): boolean {
  const state = throttleFor(sim);
  const probe = state.probe;
  publishUiProjection(sim, probe);

  const tick = sim.world.tick;
  const heartbeatDue = probe.phase === "RUN_ACTIVE" && tick - state.lastTick >= UI_HEARTBEAT_TICKS;
  if (state.published && !heartbeatDue && !edgeChanged(probe, state.last)) return false;

  publishUiProjection(sim, out);
  recordEdgeKey(probe, state.last);
  state.published = true;
  state.lastTick = tick;
  return true;
}
