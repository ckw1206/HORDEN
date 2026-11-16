/**
 * `ui/store/run-tally` — the UI-side build and run-stat reducers of `08` §8.1 (UI v2 F2).
 *
 * - **Build**: every `UpgradeApplied` in pick order, and every `AbilityEvolved`.
 * - **Run stats**: kills (`EntityDied` of anything but the player), damage dealt and damage
 *   taken (`DamageDealt` split on the player handle, the same split `RunResult` uses, `R-6.12`).
 * - **Statuses** (`08` §6.2 H13): a per-kind count of the live status instances on the player,
 *   `+1` on `StatusApplied`, `-1` on `StatusExpired` (which carries no stack count), so a chip
 *   leaves when its last instance expires. A display of what the events said, never the
 *   stacking rule itself (`R-8.3`).
 * - **Loot feed** (`08` §9.3, §16.4): the pickups the player collected, for the loot toast. A
 *   `LootCollected` carries only the pickup's index, so each `LootDropped` is remembered by
 *   index (and a `GoldMerged` grows its amount) until its collect names it. A gear pickup is
 *   one entry; materials of one kind collapse into one entry per round (`RoundStarted`).
 *   Gold feeds the HUD counter through the projection, not the toast.
 * - **Frozen at `RunEnded`**: later events change nothing, so the Results recap (F5) reads
 *   the build as it stood when the run ended.
 *
 * The wave counter is not here: the sim does not publish `WaveStarted`/`WaveCompleted`, so the
 * pause panel reads the projection's declared `waveIndex` (`08` §8.1).
 *
 * Events are dispatched through a kind-to-handler table, never a branch on `kind` (NS-1).
 * `DamageDealt` arrives many times a tick, so its path only adds to numbers. The snapshot is
 * rebuilt at most once per {@link RunTally.snapshot} call, and only after a change; its arrays
 * are rebuilt only when their own events arrive (the H13 statuses on `StatusApplied` and
 * `StatusExpired`, the build on `UpgradeApplied` and `AbilityEvolved`), so a snapshot taken
 * after damage alone shares them with the one before.
 * UI-only state: reset at each run (`Run` mount), reads nothing from `sim`.
 */

import type { GearRarity } from "@/content/keys";
import type { StatusKind, UpgradeCategory } from "@/core/content-enums";
import type { EventKind, GameEvent } from "@/core/events";
import type { AbilityDefId, EntityHandle, UpgradeDefId } from "@/core/ids";

/** One upgrade the player took, in pick order. */
export interface BuildPick {
  readonly upgradeDefId: UpgradeDefId;
  readonly category: UpgradeCategory;
  readonly newLevel: number;
}

/** One evolution: the ability that evolved and what it became (`R-10.12`). */
export interface BuildEvolution {
  readonly abilityDefId: AbilityDefId;
  readonly outputId: AbilityDefId;
}

/** One H13 chip's source: a status kind on the player and its live instance count. */
export interface StatusCount {
  readonly kind: StatusKind;
  readonly stacks: number;
}

/** One collected pickup the loot toast shows (`08` §16.4). */
export interface LootFeedEntry {
  /** Grows on every new or updated entry, so a toast restarts when its entry changes. */
  readonly seq: number;
  readonly lootKind: "gear" | "ember_shard" | "aether_core";
  /** The gear's rarity; `null` for a material. */
  readonly rarity: GearRarity | null;
  /** `1` for gear; the round's collected count for a material. */
  readonly amount: number;
  /** The round the pickup was collected in (`0` before the first round). */
  readonly round: number;
}

/** How many feed entries the snapshot keeps; older ones have long left the screen. */
export const LOOT_FEED_MAX = 8;

/** The status roster in `R-8.3` order: the chips' display order. */
const STATUS_ORDER = [
  "Burn",
  "Slow",
  "Shock",
  "Poison",
  "Freeze",
  "Vulnerability",
] as const satisfies readonly StatusKind[];
// Compile-time check that the roster above names every `StatusKind`.
type MissingStatus = Exclude<StatusKind, (typeof STATUS_ORDER)[number]>;
const ROSTER_COMPLETE: MissingStatus extends never ? true : never = true;
void ROSTER_COMPLETE;

/** What the pause panel and the Results recap read. Immutable; a change yields a new object. */
export interface RunTallySnapshot {
  readonly picks: readonly BuildPick[];
  readonly evolutions: readonly BuildEvolution[];
  readonly kills: number;
  readonly damageDealt: number;
  readonly damageTaken: number;
  /** `RunEnded` was seen; nothing changes after it. */
  readonly frozen: boolean;
  /** The player's live statuses with a count above zero, in `R-8.3` order (H13). */
  readonly statuses: readonly StatusCount[];
  /** The run seed the run owner started with (`R-1.2`), for the pause header's short-id. */
  readonly runSeed: number | null;
  /** The collected pickups, oldest first, at most {@link LOOT_FEED_MAX} (`08` §16.4). */
  readonly lootFeed: readonly LootFeedEntry[];
}

/** The reducer the run owner feeds. */
export interface RunTally {
  /** Fold one sim event in. Events with no handler are ignored. */
  ingest(event: GameEvent): void;
  /** The current figures; the same object until something changes. */
  snapshot(): RunTallySnapshot;
  /** Back to empty for a new run with seed `runSeed` whose player entity is `playerHandle`. */
  reset(playerHandle: EntityHandle, runSeed: number): void;
}

export const EMPTY_RUN_TALLY: RunTallySnapshot = {
  picks: [],
  evolutions: [],
  kills: 0,
  damageDealt: 0,
  damageTaken: 0,
  frozen: false,
  statuses: [],
  runSeed: null,
  lootFeed: [],
};

interface TallyState {
  playerHandle: EntityHandle;
  picks: BuildPick[];
  evolutions: BuildEvolution[];
  kills: number;
  damageDealt: number;
  damageTaken: number;
  frozen: boolean;
  runSeed: number | null;
  statusCounts: Record<StatusKind, number>;
  dirty: boolean;
  /** The build arrays changed since the last snapshot. */
  buildDirty: boolean;
  /** The status counts changed since the last snapshot. */
  statusesDirty: boolean;
  /** Dropped pickups not yet collected, by `lootIndex`. */
  pickups: Map<
    number,
    { lootKind: LootFeedEntry["lootKind"] | "gold"; rarity: GearRarity | null; amount: number }
  >;
  feed: LootFeedEntry[];
  feedSeq: number;
  feedDirty: boolean;
  round: number;
}

function zeroStatuses(): Record<StatusKind, number> {
  return { Burn: 0, Slow: 0, Shock: 0, Poison: 0, Freeze: 0, Vulnerability: 0 };
}

/** The live statuses in `R-8.3` order; built only when a status event arrived. */
function liveStatuses(counts: Readonly<Record<StatusKind, number>>): readonly StatusCount[] {
  const out: StatusCount[] = [];
  for (let i = 0; i < STATUS_ORDER.length; i++) {
    const kind = STATUS_ORDER[i]!;
    const stacks = counts[kind];
    if (stacks > 0) out.push({ kind, stacks });
  }
  return out;
}

type Handlers = { readonly [K in EventKind]?: (state: TallyState, event: GameEvent<K>) => void };

const HANDLERS: Handlers = {
  UpgradeApplied(state, event) {
    // ponytail: one small object per pick; picks happen at level-up, not per tick of combat.
    state.picks.push({
      upgradeDefId: event.upgradeDefId,
      category: event.category,
      newLevel: event.newLevel,
    });
    state.buildDirty = true;
  },
  AbilityEvolved(state, event) {
    state.evolutions.push({ abilityDefId: event.abilityDefId, outputId: event.outputId });
    state.buildDirty = true;
  },
  EntityDied(state, event) {
    if (event.handle !== state.playerHandle) state.kills += 1;
  },
  DamageDealt(state, event) {
    if (event.targetHandle === state.playerHandle) state.damageTaken += event.amount;
    else state.damageDealt += event.amount;
  },
  StatusApplied(state, event) {
    if (event.targetHandle !== state.playerHandle) return;
    state.statusCounts[event.statusKind] += 1;
    state.statusesDirty = true;
  },
  StatusExpired(state, event) {
    if (event.targetHandle !== state.playerHandle) return;
    const left = state.statusCounts[event.statusKind] - 1;
    state.statusCounts[event.statusKind] = left > 0 ? left : 0;
    state.statusesDirty = true;
  },
  RoundStarted(state, event) {
    state.round = event.roundIndex;
  },
  LootDropped(state, event) {
    state.pickups.set(event.lootIndex, {
      lootKind: event.lootKind,
      rarity: event.rarity,
      amount: event.amount,
    });
  },
  GoldMerged(state, event) {
    const pickup = state.pickups.get(event.lootIndex);
    if (pickup !== undefined) pickup.amount += event.amount;
  },
  LootCollected(state, event) {
    const pickup = state.pickups.get(event.lootIndex);
    if (pickup === undefined) return;
    state.pickups.delete(event.lootIndex);
    if (pickup.lootKind === "gold") return;
    state.feedSeq += 1;
    state.feedDirty = true;
    const entry: LootFeedEntry = {
      seq: state.feedSeq,
      lootKind: pickup.lootKind,
      rarity: pickup.rarity,
      amount: pickup.lootKind === "gear" ? 1 : pickup.amount,
      round: state.round,
    };
    if (pickup.lootKind !== "gear") {
      // Materials collapse: the round's entry of this kind grows and restarts its toast.
      for (let i = state.feed.length - 1; i >= 0; i -= 1) {
        const earlier = state.feed[i]!;
        if (earlier.lootKind === pickup.lootKind && earlier.round === state.round) {
          state.feed[i] = { ...entry, amount: earlier.amount + entry.amount };
          return;
        }
      }
    }
    state.feed.push(entry);
    if (state.feed.length > LOOT_FEED_MAX) state.feed.shift();
  },
  RunEnded(state) {
    state.frozen = true;
  },
};

/** Create an empty tally. `playerHandle` may be set later through {@link RunTally.reset}. */
export function createRunTally(playerHandle: EntityHandle = -1 as EntityHandle): RunTally {
  const state: TallyState = {
    playerHandle,
    picks: [],
    evolutions: [],
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    frozen: false,
    runSeed: null,
    statusCounts: zeroStatuses(),
    dirty: false,
    buildDirty: false,
    statusesDirty: false,
    pickups: new Map(),
    feed: [],
    feedSeq: 0,
    feedDirty: false,
    round: 0,
  };
  let cached: RunTallySnapshot = EMPTY_RUN_TALLY;
  return {
    ingest(event) {
      if (state.frozen) return;
      const handler = HANDLERS[event.kind] as ((s: TallyState, e: GameEvent) => void) | undefined;
      if (handler === undefined) return;
      handler(state, event);
      state.dirty = true;
    },
    snapshot() {
      if (!state.dirty) return cached;
      state.dirty = false;
      const picks = state.buildDirty ? state.picks.slice() : cached.picks;
      const evolutions = state.buildDirty ? state.evolutions.slice() : cached.evolutions;
      const statuses = state.statusesDirty ? liveStatuses(state.statusCounts) : cached.statuses;
      const lootFeed = state.feedDirty ? state.feed.slice() : cached.lootFeed;
      state.buildDirty = false;
      state.statusesDirty = false;
      state.feedDirty = false;
      cached = {
        picks,
        evolutions,
        kills: state.kills,
        damageDealt: state.damageDealt,
        damageTaken: state.damageTaken,
        frozen: state.frozen,
        statuses,
        runSeed: state.runSeed,
        lootFeed,
      };
      return cached;
    },
    reset(handle, runSeed) {
      state.playerHandle = handle;
      state.runSeed = runSeed;
      state.picks = [];
      state.evolutions = [];
      state.kills = 0;
      state.damageDealt = 0;
      state.damageTaken = 0;
      state.frozen = false;
      state.statusCounts = zeroStatuses();
      state.dirty = true;
      state.buildDirty = true;
      state.statusesDirty = true;
      state.pickups.clear();
      state.feed = [];
      state.feedSeq = 0;
      state.feedDirty = false;
      state.round = 0;
      cached = EMPTY_RUN_TALLY;
    },
  };
}
