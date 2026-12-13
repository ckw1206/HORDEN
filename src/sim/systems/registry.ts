/**
 * `sim/systems/registry` — the data-driven system scheduler table
 * (`02` §5.1/§5.2/§5.6, charter §2.4, `02` §2.2's `registry` row, `15` §5).
 *
 * Systems are **data-registered, not hardcoded in a loop** (charter §2.4): each is
 * a `SystemDef` descriptor carrying a stable `id`, an integer `order` key and a
 * `phaseMask`, and the scheduler sorts by `order` and executes. Adding a system is
 * a new file plus one registry line (`02` §5.6) — no `switch` on a system id
 * anywhere, and no system is special-cased here.
 *
 * Determinism (AGENTS.md §4, R-16.4). The execution order must be **total and
 * stable** so two runs of the same seed produce byte-identical results. Order
 * keys are spaced by `ORDER_GAP` (`02` §5.2) so a new system can be inserted
 * between two neighbours without renumbering, and a tie on `order` is broken on
 * ascending `id` lexicographic (`02` §5.2) — encoded, never left partial.
 *
 * Scope (`15` §5, `AGENTS.md` §5). The descriptor vocabulary lives in the
 * `system-def` leaf (below) so a system file can name `SystemDef`/`phaseMask`
 * without importing this table. `REGISTRY` lists the implemented systems —
 * `DamageSystem` (order 1000), `TargetingSystem` (600), `CollisionSystem` (900),
 * `ProjectileSystem` (800) and `ExperienceSystem` (order 1125, row 12 — the
 * production XP path); the remaining `02` §5.3 rows are listed when implemented,
 * and scaffolding them here would be the placeholder modules `AGENTS.md` §5
 * forbids.
 */

import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import type { Sim } from "../bootstrap";
import { AbilitySystem } from "../abilities/ability-system";
import { DamageSystem } from "./damage-system";
import { CollisionSystem } from "./collision-system";
import { CleanupSystem } from "./cleanup-system";
import { ExperienceSystem } from "./experience-system";
import { LootSystem } from "./loot-system";
import { HealthSystem } from "./health-system";
import { ProjectileSystem } from "./projectile-system";
import { StatusEffectSystem } from "./status-effect-system";
import { TargetingSystem } from "./targeting-system";
import { LevelUpSystem } from "./level-up-system";
import { EnemyAISystem } from "../ai/enemy-movement-system";
// The attack driver (`06` §5, `R-11.9`, `R-11.10`). Key 210,
// strictly above `EnemyAISystem`'s 200 so it consumes this tick's stored intent
// and the timers that system just advanced. Imported from the `system-def` leaf,
// never from this file, so it closes no `IR-8` cycle.
import { EnemyAttackSystem } from "../ai/enemy-attack-system";
import { BossSystem } from "../boss/boss-system";
import { SpawnSystem } from "./spawn-system";
import { RewardSystem } from "./reward-system";
// `02` §5.3 rows 2 and 15 (`10` §3.1's `sim/systems`). Both import `SystemDef` from the
// `system-def` leaf, never from this file, so neither closes an `IR-8` cycle.
import { RunTimer } from "./run-timer";
import { StageSystem } from "./stage-system";
// `02` §5.3 row 3 (`10` §3.1's `sim/systems`): the
// player position's only writer. Imported from the `system-def` leaf, never from
// this file, so it closes no `IR-8` cycle.
import { PlayerMovementSystem } from "./movement-system";
// The spawn **drain step** and the `R-1.8`/`R-13.6` gate-encounter starter.
// It writes the `Enemy` store, so it must run *below* `SpawnSystem`'s 300 for
// `R-11.5`'s staleness rule and *above* `EnemyAISystem`'s 200 so a fresh enemy is
// not steered against last tick's grid.
import { BossStartSystem } from "./boss-start-system";
// The run's terminal transition into `RUN_RESULTS` (`R-1.11`, `R-1.12`,
// `R-7.8`, `R-1.14`). The decision lives in `sim/session/run-termination` and
// this file is the composition root that supplies `sim/progression`'s payload
// builder — the split that keeps `sim/session` free of `sim/progression`
// and the `IR-8` graph acyclic. Imported from the system file, never from
// `sim/session`, so `registry`'s edge lands on a `sim/systems` sibling.
import { RunTerminationSystem } from "./run-termination-system";
// `02` §5.3: the round lifecycle (key 1375, `01` §19).
import { RoundSystem } from "./round-system";
// D-682: the goddess defense round loop (key 1040).
import { DefenseSystem } from "./defense-system";
import { maskIncludes, schedulingPhase, type SystemDef, type SystemId } from "./system-def";

// The descriptor vocabulary lives in the `system-def` leaf so a system file can
// name `SystemDef`/`phaseMask` without importing this table (which imports the
// system file to list it — an `IR-8` cycle). Re-exported here so the registry's
// public path is unchanged for every existing consumer.
export { SESSION_PHASE_BIT, ORDER_GAP, phaseMask, maskIncludes } from "./system-def";
export type { SessionPhaseMask, SystemDef, SystemId } from "./system-def";

/**
 * Sort descriptors by ascending `order`, tie-broken on ascending `id`
 * lexicographic (`02` §5.2), returning a new array and leaving the input alone.
 *
 * The comparator is a total order over distinct ids and uses only integer and
 * string comparison — no `Array.sort` default (which is string-lexicographic on
 * stringified values and would mis-sort numbers) and no transcendental-derived
 * key (R-16.6, R-16.4). Two runs over the same list therefore produce the same
 * sequence, which is what makes execution order deterministic.
 */
export function sortSystems(defs: readonly SystemDef[]): SystemDef[] {
  return [...defs].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

/**
 * Validate a registry per `02` §5.2: no two systems share an `order`, and every
 * `SystemId` appears exactly once. `02` §5.6 additionally requires each system's
 * `phaseMask` to be **non-empty** — an empty mask is a system that can never run
 * in any phase, so it is rejected here rather than silently dropped at runtime.
 * This is a load-time check (`AGENTS.md` §4, "data is validated at load, then
 * trusted"), and each failure names the offending id and value so a diagnostics
 * reader need not diff the table by eye.
 */
export function validateRegistry(defs: readonly SystemDef[]): void {
  const orderToId = new Map<number, SystemId>();
  const seenIds = new Set<SystemId>();

  for (const def of defs) {
    if (seenIds.has(def.id)) {
      throw new Error(
        `SystemRegistry: duplicate SystemId "${def.id}" — every SystemId must appear exactly once (02 §5.2).`,
      );
    }
    seenIds.add(def.id);

    const clash = orderToId.get(def.order);
    if (clash !== undefined) {
      throw new Error(
        `SystemRegistry: order ${def.order} is shared by "${clash}" and "${def.id}" — no two systems may share an order (02 §5.2).`,
      );
    }
    orderToId.set(def.order, def.id);

    if (def.phaseMask === 0) {
      throw new Error(
        `SystemRegistry: system "${def.id}" has an empty phaseMask — it would never run in any phase (02 §5.6).`,
      );
    }
  }
}

/** The one system exempt from the live-phase freeze (see `run`). */
const LATCHED_PHASE_ONLY_ID = "RewardSystem";

/**
 * A validated, ordered registry: `02` §5.6's scheduler half. `defs` is frozen in
 * ascending order so the sequence any consumer reads is already total; `run`
 * executes the enabled systems in that sequence for one fixed step.
 */
export interface SystemRegistry {
  /** The systems in execution order (frozen). */
  readonly defs: readonly SystemDef[];
  /** Execute every system whose `phaseMask` enables `phase`, in order (R-14.3). */
  run(sim: Sim, input: InputFrame, phase: SessionPhase): void;
}

/**
 * Build a `SystemRegistry` from descriptors: validate (`02` §5.2), then sort
 * (`02` §5.2). The result is immutable, so no consumer can reorder the table
 * after validation and break determinism (R-16.4).
 */
export function createSystemRegistry(defs: readonly SystemDef[]): SystemRegistry {
  validateRegistry(defs);
  const ordered = Object.freeze(sortSystems(defs));
  return {
    defs: ordered,
    run(sim: Sim, input: InputFrame, phase: SessionPhase): void {
      for (const def of ordered) {
        // The latched phase says the tick began in a phase this system serves; the
        // live phase says it still is. A system earlier in the tick can move the
        // session (a level-up opening `LEVEL_UP`), and every later system whose
        // mask no longer includes the new phase is frozen from that point
        // (`07` §8.4, R-19.11), not one tick late.
        // `RewardSystem` is the exception: it settles deaths that already happened
        // this tick (R-5.14 step 4, R-9.3), so it runs on the latched phase alone.
        if (
          maskIncludes(def.phaseMask, phase) &&
          (def.id === LATCHED_PHASE_ONLY_ID || maskIncludes(def.phaseMask, schedulingPhase(sim)))
        ) {
          def.run(sim, input);
        }
      }
    },
  };
}

/**
 * The registered systems, ascending by `order`: among them the `DamageSystem`
 * (`02` §5.3 row 10), the `TargetingSystem` and `CollisionSystem`, the
 * `StatusEffectSystem` (row 11) and the `AbilitySystem` (row 7, `04` §4–6).
 * `AGENTS.md` §5 forbids placeholder modules, so only implemented systems are
 * listed. This is the table `02` §5.6's one-line registration appends to; it
 * is materialised through `createSystemRegistry` so the load-time validation
 * runs over what it holds.
 */
const REGISTRY_DEFS: readonly SystemDef[] = [
  EnemyAISystem,
  // `02` §5.3 row 5 (key 300): after the AI row so a fresh spawn is not steered
  // against stale neighbours, before the targeting row so it can be targeted the
  // same tick.
  SpawnSystem,
  RewardSystem,
  TargetingSystem,
  AbilitySystem,
  ProjectileSystem,
  CollisionSystem,
  DamageSystem,
  HealthSystem,
  LevelUpSystem,
  StatusEffectSystem,
  ExperienceSystem,
  LootSystem,
  BossSystem,
  CleanupSystem,
  // --- Run clock and stage machine.
  // `02` §5.3 row 2 (key 50): the R-1.15 run timer. Registering it (rather than
  // advancing the clock inline in `sim/step`) gives the predicate one production
  // caller and keeps `runTimeS`'s write inside the scheduler. Key 50 is strictly
  // below the lowest occupied key (200), which is
  // what rank 2 requires and what preserves the inline advance's observable
  // ordering — every system still sees the current tick's `runTimeS`.
  RunTimer,
  // `02` §5.3 row 3 (key 100): the player movement system, the only writer of
  // `RunProgression.playerX/Y/Z`. Strictly above `RunTimer` (50) and strictly
  // below `EnemyAISystem` (200) — the two neighbours measured in this table — so
  // the tick's input is read and the player moved before the AI steers against a
  // position and before the stage machine measures any gate this tick.
  PlayerMovementSystem,
  // `02` §5.3 row 15 (key 1350): after `BossSystem` (1300) so the stage machine
  // reads this tick's boss death, and before `RewardSystem` (1400) so the reward
  // row reads the stage state the machine just moved.
  StageSystem,
  // `02` §5.3 (key 1375): after `StageSystem` (1350) so it reads the wave the stage machine
  // just entered or completed, and before `RewardSystem` (1400).
  RoundSystem,
  DefenseSystem,
  // --- Spawn drain and gate-encounter start.
  // Key 250: the drainage of `SpawnSystem`'s request buffer into `Enemy` entities,
  // plus the `R-1.8`/`R-13.6` gate-encounter start. It sits strictly above
  // `EnemyAISystem` (200) and strictly below `SpawnSystem` (300), which is the
  // whole point: it is the `Enemy` store's only writer, and `SpawnSystem@300` reads
  // that population for `R-11.14`'s guard, so the drain must have run first or the
  // director would enforce the cap on last tick's count (the `R-11.5` staleness
  // constraint `spawn-system.ts` states in full).
  // Without this system `startBossEncounter` would have no live caller and
  // `bossEncountersFor` would return `[]` in every real run.
  BossStartSystem,
  // --- Run termination.
  // Key 1500: the run's terminal `R-1.14` transition into `RUN_RESULTS` — the
  // `R-1.11(b)` player-death failure and the `R-1.11(c)` manual exit — plus the
  // `02` §8.2 `RunEnded` emit and the frozen `RunResult`. It sits strictly above
  // `RewardSystem` (1400) so every gameplay row that could still move the state
  // the payload reads has run, and strictly below `CleanupSystem` (1600), which
  // `R-14.10` requires to be the last thing to run after `RUN_RESULTS`. Without
  // this system `run.outcome`'s only writer would be `StageSystem`'s victory and
  // nothing would write `"lost"`, so `R-1.12`'s Survival end condition would be
  // unreachable.
  RunTerminationSystem,
  // Key 210: `06` §5.1's attack driver. It sits strictly above
  // `EnemyAISystem` (200), whose think produced this tick's stored `intent` and
  // whose body advanced the committed-attack timers, and strictly below
  // `BossStartSystem` (250), so a wind-up that resolves this tick feeds the
  // damage queue before `SpawnSystem` reads the population. Without this system
  // `R-11.10`'s `resolveMeleeAttack` would have no production caller: nothing
  // would damage the player, so `R-7.8`'s failure path — one of the two routes to
  // a terminal `RunResult` — would be unreachable.
  EnemyAttackSystem,
];

/** The validated, ordered registry the sim runs (`02` §5.1). */
export const REGISTRY: SystemRegistry = createSystemRegistry(REGISTRY_DEFS);
