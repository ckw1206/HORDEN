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
      state.buildDirty = false;
      state.statusesDirty = false;
      cached = {
        picks,
        evolutions,
        kills: state.kills,
        damageDealt: state.damageDealt,
        damageTaken: state.damageTaken,
        frozen: state.frozen,
        statuses,
        runSeed: state.runSeed,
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
      cached = EMPTY_RUN_TALLY;
    },
  };
}
