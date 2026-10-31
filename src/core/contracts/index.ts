/**
 * `core/contracts` — the cross-layer interface sketches and the L0 view-model
 * types (10-modules.md §3.2, §11). These are the only types that cross a layer
 * boundary; a caller imports one of these, never a concrete class.
 *
 * Scope note: `10` §3.2 lists `System`, `BehaviorFactory`, `EffectFactory`,
 * `ContentReader` and `SaveBoundary` here too. Each of those takes an argument
 * that lives in a *higher* layer (`World`, `AbilityContext`, `AbilityDef`,
 * `Profile`, …), and `10` §11's own rules forbid hoisting those down (rule 2:
 * "`World` is not a cross-layer type") — declaring them at L0 would either invert
 * the layer direction or require inventing the missing types. They are therefore
 * left to the milestone that first has their dependencies, and the gap is raised
 * in the task report. What is declared below needs nothing above L0.
 */

import type { EventKind, GameEvent, ChoiceCandidate } from "@/core/events";
import type { EntityHandle } from "@/core/ids";
import type { SessionPhase } from "@/core/content-enums";

/**
 * Write-only event bus, **lane S** (`02` §8.1, §8.5). The sim holds this;
 * consumers never write to the sim through it. Lane D is emitted by
 * `services/save` directly and does not use this sink.
 */
export interface EventSink {
  emit<K extends EventKind>(event: GameEvent<K>): void;
}

/**
 * Read-only event stream. Render/audio/UI hold this. A lane-D event reaches
 * L4/L5/L6 directly from `services/save` and is never available to L1/L2
 * (`02` §8.1.1) — that routing is the consumer's layer rule, not this type's.
 */
export interface EventSource {
  subscribe<K extends EventKind>(kind: K, fn: (event: GameEvent<K>) => void): () => void;
}

/**
 * The render projection: a double-buffered snapshot published once per rendered
 * frame after the tick batch (`02` §9.1). `alpha` is render-only interpolation
 * (R-2.12); `prevTick` transforms are retained by render, not carried here.
 * Declared at L0 because `render` (L4) reads it while `sim` (L2) produces it
 * (AGENTS.md §3).
 */
export interface RenderSnapshot {
  /** The last completed tick. */
  tick: number;
  /** Render-only interpolation factor in `[0, 1)` (R-2.12). */
  alpha: number;
  /** Packed `[handle, x, y, z, rotY, meshKind, tint]` per row, ascending index (R-2.11). */
  entities: Float32Array;
  player: {
    handle: EntityHandle;
    x: number;
    y: number;
    z: number;
    rotY: number;
    grounded: boolean;
  };
  /** Sim-owned lock target (R-4.4); publish-only, render reads it (R-16.7 packed handle). */
  lockOnHandle: EntityHandle | null;
  bosses: { handle: EntityHandle; hp: number; hpMax: number; phase: number }[];
}

/** Read-only view of the run for the renderer (`10` §11). */
export interface SnapshotReader {
  readonly frame: Readonly<RenderSnapshot>;
  /** Interpolation factor in `[0, 1)`. */
  readonly alpha: number;
}

/**
 * The throttled UI projection (`02` §9.2): the HUD fields plus the level-up
 * candidate set, published on transition edges plus a low-frequency heartbeat —
 * never per tick. Declared at L0 because `ui` (L5) reads it while `sim` (L2)
 * produces it (AGENTS.md §3).
 */
export interface UiProjection {
  /** Session phase (R-1.14). */
  phase: SessionPhase;
  hp: number;
  hpMax: number;
  shield: number;
  level: number;
  xp: number;
  xpToNext: number;
  /** Elapsed gameplay time (R-1.15). */
  runTimeS: number;
  regionIndex: number;
  objective: string;
  essenceRunTotal: number;
  activeAbilities: {
    slotIndex: number;
    abilityId: string;
    level: number;
    cooldownLeft: number;
    cooldownMax: number;
  }[];
  ultimate: { abilityId: string; cooldownLeft: number; cooldownMax: number; ready: boolean };
  boss?: { handle: EntityHandle; phase: number; hp: number; hpMax: number };
  /** Level-up candidate set (R-9.9). */
  choice?: { level: number; candidates: ChoiceCandidate[]; rerolls: number; banishes: number };
}

/** Read-only, throttled view for the UI (`02` §9.2, `10` §11). */
export interface UiProjectionReader {
  readonly state: Readonly<UiProjection>;
}
