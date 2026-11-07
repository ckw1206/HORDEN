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
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import type { Sim } from "../bootstrap";
import type { AbilityInstance } from "../abilities";
import type { BossStore } from "../boss";
import type { HealthStore } from "../combat";
import { xpToNext } from "../progression";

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

/** The reusable blocks one `out` projection points at. */
interface Scratch {
  readonly actives: ActiveRow[];
  readonly boss: BossBlock;
  readonly choice: ChoiceBlock;
  readonly round: RoundBlock;
  readonly roundEvent: RoundEventBlock;
  /** The active event's id the duration below belongs to; `""` while none is active. */
  eventSeen: string;
  /** The most ticks the active event has shown left: its duration, seen at its start. */
  eventTicksMax: number;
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
    activeAbilities: [],
    ultimate: { abilityId: "", cooldownLeft: 0, cooldownMax: 0, ready: false },
    // A pre-run projection is not in the level-up screen: `choice` and `boss` stay absent.
  };
}

function scratchFor(out: UiProjection): Scratch {
  let scratch = SCRATCH.get(out);
  if (scratch === undefined) {
    const actives: ActiveRow[] = [];
    for (let i = 0; i < SLOTS_ACTIVE_MAX; i += 1) {
      actives.push({ slotIndex: 0, abilityId: "", level: 1, cooldownLeft: 0, cooldownMax: 0 });
    }
    scratch = {
      actives,
      boss: { handle: NULL_HANDLE, phase: 0, hp: 0, hpMax: 0 },
      choice: { source: "level", level: 1, candidates: [], rerolls: 0, banishes: 0 },
      round: { index: 0 },
      roundEvent: { id: "", remainingS: 0, durationS: 0 },
      eventSeen: "",
      eventTicksMax: 0,
    };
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
  const player = stores.get("Player") as { has(index: number): boolean } | undefined;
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

  fillAbilities(world.slots, out, scratch);
  fillBoss(stores.get("Boss") as BossStore | undefined, out, scratch);
  fillRound(world.round, out, scratch);

  // R-9.8: the offer is open only in `LU_PRESENT`, while the session is in
  // `LEVEL_UP`. A selection delivered through `deliverLevelUpSelection` moves the
  // FSM to `LU_APPLY` at once, which closes it.
  if (run.levelUpState === "LU_PRESENT" && world.run.phase === "LEVEL_UP") {
    const choice = scratch.choice;
    // R-19.10: the round-end choice opens once the XP queue has drained, so a
    // pending round choice with nothing queued ahead of it is what the open
    // offer is; any other open offer is an XP level-up.
    const roundOffer = world.round.pendingRoundChoice && run.pendingLevelCount === 0;
    choice.source = roundOffer ? "round" : "level";
    if (roundOffer) choice.roundIndex = world.round.roundIndex;
    else delete choice.roundIndex;
    choice.level = run.level; // matches `LevelUpOffered.level` (02 §8.2)
    copyOffer(run.openOffer, choice.candidates); // R-9.9
    choice.rerolls = run.rerollsRemaining; // R-9.10
    choice.banishes = run.banishesRemaining; // R-9.10
    out.choice = choice;
  } else {
    delete out.choice;
  }
}

/**
 * `R-19.1`, `R-19.7` — the round index and the active event. `round` stays absent
 * until the first round starts. The event's duration is not on `world.round`
 * (only the ticks left are), so it is the most ticks the event has shown left:
 * the sim publishes every tick, so that is its length from its first tick.
 */
function fillRound(round: Sim["world"]["round"], out: UiProjection, scratch: Scratch): void {
  if (round.roundIndex <= 0) {
    delete out.round;
    return;
  }
  const block = scratch.round;
  block.index = round.roundIndex;
  if (round.eventId === null) {
    scratch.eventSeen = "";
    scratch.eventTicksMax = 0;
    delete block.event;
  } else {
    if (scratch.eventSeen !== round.eventId || round.eventTicksRemaining > scratch.eventTicksMax) {
      scratch.eventSeen = round.eventId;
      scratch.eventTicksMax = round.eventTicksRemaining;
    }
    const event = scratch.roundEvent;
    event.id = round.eventId;
    event.remainingS = ticksToSeconds(round.eventTicksRemaining);
    event.durationS = ticksToSeconds(scratch.eventTicksMax);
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
    out.boss = boss;
    return;
  }
  delete out.boss;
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
    offerChanged(probe.choice?.candidates, last.choiceIds)
  );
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
