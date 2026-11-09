/**
 * `ui/store/run-tally` — the UI-side build and run-stat reducers of `08` §8.1 (UI v2 F2).
 *
 * - **Build**: every `UpgradeApplied` in pick order, and every `AbilityEvolved`.
 * - **Run stats**: kills (`EntityDied` of anything but the player), damage dealt and damage
 *   taken (`DamageDealt` split on the player handle, the same split `RunResult` uses, `R-6.12`).
 * - **Frozen at `RunEnded`**: later events change nothing, so the Results recap (F5) reads
 *   the build as it stood when the run ended.
 *
 * The wave counter is not here: the sim does not publish `WaveStarted`/`WaveCompleted`, so the
 * pause panel reads the projection's declared `waveIndex` (`08` §8.1).
 *
 * Events are dispatched through a kind-to-handler table, never a branch on `kind` (NS-1).
 * `DamageDealt` arrives many times a tick, so its path only adds to numbers. The snapshot is
 * rebuilt at most once per {@link RunTally.snapshot} call, and only after a change.
 * UI-only state: reset at each run (`Run` mount), reads nothing from `sim`.
 */

import type { UpgradeCategory } from "@/core/content-enums";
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

/** What the pause panel and the Results recap read. Immutable; a change yields a new object. */
export interface RunTallySnapshot {
  readonly picks: readonly BuildPick[];
  readonly evolutions: readonly BuildEvolution[];
  readonly kills: number;
  readonly damageDealt: number;
  readonly damageTaken: number;
  /** `RunEnded` was seen; nothing changes after it. */
  readonly frozen: boolean;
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
  dirty: boolean;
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
  },
  AbilityEvolved(state, event) {
    state.evolutions.push({ abilityDefId: event.abilityDefId, outputId: event.outputId });
  },
  EntityDied(state, event) {
    if (event.handle !== state.playerHandle) state.kills += 1;
  },
  DamageDealt(state, event) {
    if (event.targetHandle === state.playerHandle) state.damageTaken += event.amount;
    else state.damageDealt += event.amount;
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
    dirty: false,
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
      cached = {
        picks: state.picks.slice(),
        evolutions: state.evolutions.slice(),
        kills: state.kills,
        damageDealt: state.damageDealt,
        damageTaken: state.damageTaken,
        frozen: state.frozen,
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
      state.dirty = true;
      cached = EMPTY_RUN_TALLY;
    },
  };
}
