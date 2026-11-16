/**
 * `sim/boss/boss-store` — the `Boss` component store (`02` §4.4's `Boss` row,
 * AoS: *"≤2 live instances, large heterogeneous state, accessed by handle never
 * swept"*), holding every live encounter in the one place the `R-16.5` fold reads.
 *
 * **The defect this closes.** `02` §7.4.1 marks
 * `Boss` **`=hashed`** — *"FSM state, `phaseIndex`, `moveIndex`, `telegraphPhase`
 * … The FSM selects the next move and damage window (R-12.9)"* — and
 * `sim/hash/store-order` names `Boss` in the fold order. But M4 kept the
 * encounters in a module-level `WeakMap` (`boss-system`'s `ENCOUNTERS_BY_WORLD`)
 * the `World` hash could not reach, and no `Boss` store existed, so the fold
 * `continue`d past the missing store **without a word**. Two consequences, both
 * silent: a whole-run `R-16.5` hash still computed and still compared equal
 * across two runs while covering **none** of the boss FSM, and an M5 Classic run
 * ends at the final boss — the exact state the hash was supposed not to miss.
 *
 * **Why a store and not a `World.boss` row.** `02` §2.2's `World` table declares
 * no boss row, and `AGENTS.md` §8 asks for the smallest reversible option: the
 * design *already* declares a `Boss` **store** in §4.4, AoS, accessed by handle —
 * so building it conforms to the design rather than amending it. This file adds
 * no `World` field and changes no `02` §2.2 row.
 *
 * **Keying and the `{ slots(), get() }` surface.** The store is keyed by the
 * **entity handle** — `R-12.1` makes a boss an entity with a `BossPhase`
 * component, and `02` §4.4 says the row is *"accessed by handle never swept"*.
 * The fold needs ascending entity-**slot-index** iteration (: `R-2.11`,
 * `R-16.4`) and a lookup by that index, so the store keeps its rows in ascending
 * slot-index order and `get(index)` serves the fold while {@link peek} serves the
 * systems by handle. That is the same one-store-two-surfaces shape
 * `sim/combat/health-store` uses, and it is what makes the systems and the hash
 * read one store instead of two (`02` §7.4).
 *
 * **A row is a projection of the encounter, not a validation gate.** `get(index)`
 * reads the manifest-declared row ({@link BOSS_ROW_FIELDS}) off the live
 * `BossEncounter` through the accessor table, so a field the manifest declares
 * cannot be absent from the row — the `stateHash` "row is missing field" failure
 * is structural, not a runtime hope. The FSM's own guards (`R-12.5`: damage
 * resolves only in `ACTIVE`) are **not** re-checked when the hash reads: a hash
 * that refused to read a state would be a hash that silently skipped it.
 *
 * **Determinism (`AGENTS.md` §4).** Rows are held in an array kept in **ascending
 * entity slot-index order**, walked by a plain indexed loop — never `Map`/`Set`
 * iteration, never plain-object key order, never `Array.sort`. Nothing here reads
 * a clock or an unseeded RNG.
 */

import { idx, type EntityHandle } from "@/core/ecs";
// `boss-encounter`, not `boss-system`: `boss-system` constructs this store, so
// importing the row manifest and `BossEncounter` from it would close an IR-8
// cycle (`boss-store` → `boss-system` → `sim/bootstrap` → `sim/combat` →
// `boss-store`). The shared surface moved down to `boss-encounter` so both
// import it; see that file's header.
import { BOSS_ROW_FIELDS, type BossEncounter } from "./boss-encounter";

/**
 * The `Boss` store row (`02` §4.4's `Boss` row: *"`phaseFsm` state, `phaseIndex`,
 * `moveIndex`, `telegraphPhase`"*).
 *
 * `boss-fsm`'s `BossFsmState` is a **superset**: it also carries the state that
 * decides a future tick beyond the row's four names — `health` (the `R-12.3`
 * phase thresholds), `enraged` (`R-12.7`), the `06` §10.2 window state, the
 * per-move cooldown table and the `STREAM_SIM` selection trace. `extends` is the
 * point: a row naming only the design's four *identifiers* would leave every one
 * of those unfolded, which is the same side-channel defect one level down. `06`
 * §10.3 states the requirement directly — *"Its state (current move, phase of
 * move, remaining windows, per-move cooldowns) is hashed (R-16.5)"* — and `02`
 * §7.4's `=hashed` set names *"wave/boss/stage FSM state"* as a hash input.
 */
export interface BossRow extends BossFsmStateLike {
  /**
   * The boss entity's slot **index** (`R-16.7`), so a row is readable without the
   * caller holding the handle. The packed handle itself is deliberately not a
   * field: see {@link BossStore.peek} for why folding it would be an
   * `02` §7.4.1 `No`.
   */
  readonly entityIndex: number;
}

/**
 * The FSM-shaped part of a row, named structurally so this module needs no import
 * cycle: `BossFsmState` is declared in `boss-fsm`, and re-declaring its fields
 * here would be a second source of truth for a shape the FSM owns (`AGENTS.md`
 * §1). The manifest's `BOSS_ROW_FIELDS` is the actual field list; this alias only
 * gives `BossRow` a name for the part of it that is the FSM's.
 */
export type BossFsmStateLike = import("./boss-fsm").BossFsmState;

/**
 * The `Boss` store (`02` §4.4). One instance per world, built into
 * `world.stores.byName` by `sim/combat`'s `createM2ComponentStores`, so the
 * systems and the `R-16.5` fold read **the same** store (`02` §7.4) and so the fold's declared-but-unbuilt check has a store to find.
 */
export class BossStore {
  /**
   * The bound encounters in **ascending entity slot-index order** — a plain
   * array walked by index, so iteration is deterministic without a sort.
   */
  private entries: BossEntry[] = [];

  /**
   * Bind `encounter` to the boss entity `handle`. **The one production mutation
   * path**: `startBossEncounter` allocates the handle and binds through here, so
   * the encounter the system steps is the encounter the fold reads, and an
   * encounter cannot be pushed somewhere the hash cannot see it.
   */
  bind(handle: EntityHandle, encounter: BossEncounter): void {
    const index = idx(handle);
    const at = this.findIndex(index);
    if (at >= 0) {
      this.entries[at]!.encounter = encounter;
      this.entries[at]!.handle = handle;
      return;
    }
    const entry: BossEntry = { index, handle, encounter };
    // Insert keeping ascending entity-index order (deterministic traversal,
    // R-16.4) — an insertion scan, never `Array.sort`.
    let insertAt = 0;
    while (insertAt < this.entries.length && this.entries[insertAt]!.index < index) insertAt += 1;
    this.entries.splice(insertAt, 0, entry);
  }

  /**
   * The live encounter bound to `handle`, or `undefined`. The systems' lookup
   * (`R-12.1`: a boss is an entity with a component). The handle **generation is
   * compared**, so a stale handle from a freed slot never matches the new
   * occupant's encounter.
   */
  peek(handle: EntityHandle): BossEncounter | undefined {
    const at = this.findIndex(idx(handle));
    if (at < 0) return undefined;
    const entry = this.entries[at]!;
    return entry.handle === handle ? entry.encounter : undefined;
  }

  /**
   * The `02` §4.4 `Boss` row for entity slot `index`, or `undefined` if no boss
   * occupies it. This is the fold's read (`{ slots(), get() }`), so the FSM state
   * the systems advance is the FSM state the hash folds — one store, no split.
   */
  get(index: number): BossRow | undefined {
    const at = this.findIndex(index);
    if (at < 0) return undefined;
    return buildBossRow(this.entries[at]!.encounter, index);
  }

  /** Whether a boss occupies entity slot `index`. */
  has(index: number): boolean {
    return this.findIndex(index) >= 0;
  }

  /**
   * The bound `(handle, encounter)` pair at entity slot `index`, or `undefined`
   * if no boss occupies it.
   *
   * **Index-keyed on purpose.** {@link slots} yields bare slot indices, and the
   * two index-walking system sites (`bossEncountersFor`, `claimsOf` in
   * `boss-system.ts`) must reach the live encounter **and the handle it is bound
   * at** without holding a handle — casting the index into a handle to ask
   * {@link peek} misses any entry bound at gen ≥ 1, which is what a recycled
   * slot carries (the gate-tick ghost-boss bug, regression-tested in
   * `tests/unit/boss/gate-tick-recycling.test.ts`). Generation is deliberately not compared here because no handle is
   * in scope; it remains compared by {@link peek}, {@link take} and
   * {@link remove}, the handle-based callers that own the `R-16.7` stale-handle
   * guarantee. The fold path (`slots()` + `get()`) is untouched, and no state is
   * added: this reads the same `entries` array.
   */
  entryAt(
    index: number,
  ): { readonly handle: EntityHandle; readonly encounter: BossEncounter } | undefined {
    const at = this.findIndex(index);
    if (at < 0) return undefined;
    const entry = this.entries[at]!;
    return { handle: entry.handle, encounter: entry.encounter };
  }

  /**
   * Occupied entity slot indices in **ascending** order (`R-2.11`, `R-16.4`) —
   * the iteration order `R-16.5` step 2 requires.
   */
  *slots(): Iterable<number> {
    for (let i = 0; i < this.entries.length; i += 1) yield this.entries[i]!.index;
  }

  /** Whether any bound encounter's FSM is in `state`, read without an iterator. */
  anyInState(state: BossFsmStateLike["state"]): boolean {
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.encounter.fsm.state === state) return true;
    }
    return false;
  }

  /** Rows in ascending entity slot-index order. */
  *rows(): Iterable<BossRow> {
    for (let i = 0; i < this.entries.length; i += 1) {
      yield buildBossRow(this.entries[i]!.encounter, this.entries[i]!.index);
    }
  }

  /**
   * The bound entry with the lowest entity slot index, or `undefined` when the
   * store is empty. Entries are held in ascending slot order, so this is the same
   * entry `slots()` yields first, read without creating an iterator — the UI
   * projection's per-publish read (`R-12.3`).
   */
  lowestEntry(): { readonly handle: EntityHandle; readonly encounter: BossEncounter } | undefined {
    return this.entries[0];
  }

  /**
   * The `i`-th bound entry in ascending slot order (`R-2.11`), `0 ≤ i < size`, read
   * without an iterator: the render snapshot's per-publish walk over every boss.
   */
  entryAtRank(
    i: number,
  ): { readonly handle: EntityHandle; readonly encounter: BossEncounter } | undefined {
    return this.entries[i];
  }

  /** Number of bound encounters (the render snapshot's boss walk, diagnostics and tests). */
  get size(): number {
    return this.entries.length;
  }

  /**
   * Unbind and return `handle`'s encounter. The encounter **ends**, which is why
   * this is not the per-entity release: see {@link remove}.
   */
  take(handle: EntityHandle): BossEncounter | undefined {
    const at = this.findIndex(idx(handle));
    if (at < 0) return undefined;
    const entry = this.entries[at]!;
    if (entry.handle !== handle) return undefined;
    this.entries.splice(at, 1);
    return entry.encounter;
  }

  /**
   * Release the row bound to `handle` — the per-entity release (`R-7.7`,
   * `R-8.1`), called when an entity slot frees. The **generation is compared**, so
   * a recycled slot that already carries a new boss is left alone: a bare index
   * match would let a dying entity's free destroy the new occupant's encounter.
   *
   * Idempotent: a handle with no row is a no-op.
   */
  remove(handle: EntityHandle): void {
    const at = this.findIndex(idx(handle));
    if (at >= 0 && this.entries[at]!.handle === handle) this.entries.splice(at, 1);
  }

  private findIndex(index: number): number {
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.index === index) return i;
    }
    return -1;
  }
}

/** One occupied entity slot: its index, the handle it was bound at, its encounter. */
interface BossEntry {
  readonly index: number;
  handle: EntityHandle;
  encounter: BossEncounter;
}

/**
 * The row builder: every {@link BOSS_ROW_FIELDS} entry read off the encounter in
 * the manifest's declared order, so a field added to the manifest cannot be
 * silently absent from the row the fold reads.
 */
function buildBossRow(encounter: BossEncounter, index: number): BossRow {
  const row: Record<string, unknown> = {};
  for (const field of BOSS_ROW_FIELDS) {
    row[field] = readBossRowField(encounter, field);
  }
  row["entityIndex"] = index;
  return row as unknown as BossRow;
}

/**
 * The `BOSS_ROW_FIELDS` name → the encounter accessor that produces its value.
 * `satisfies` over the manifest's element union, so a manifest field with no
 * reader — or a reader for a field the manifest does not declare — is a **compile
 * error**, which is what keeps {@link buildBossRow} honest.
 */
const BOSS_ROW_READERS = {
  state: (encounter: BossEncounter): unknown => encounter.fsm.state,
  phaseIndex: (encounter: BossEncounter): unknown => encounter.fsm.phaseIndex,
  health: (encounter: BossEncounter): unknown => encounter.fsm.health,
  maxHealth: (encounter: BossEncounter): unknown => encounter.fsm.maxHealth,
  stateTicksLeft: (encounter: BossEncounter): unknown => encounter.fsm.stateTicksLeft,
  deathTicksLeft: (encounter: BossEncounter): unknown => encounter.fsm.deathTicksLeft,
  enraged: (encounter: BossEncounter): unknown => encounter.fsm.enraged,
  movePhase: (encounter: BossEncounter): unknown => encounter.fsm.movePhase,
  moveTicksLeft: (encounter: BossEncounter): unknown => encounter.fsm.moveTicksLeft,
  moveTicksTotal: (encounter: BossEncounter): unknown => encounter.fsm.moveTicksTotal,
  currentMoveId: (encounter: BossEncounter): unknown => encounter.fsm.currentMoveId,
  moveCooldowns: (encounter: BossEncounter): unknown => encounter.fsm.moveCooldowns,
  selectedMoves: (encounter: BossEncounter): unknown => encounter.fsm.selectedMoves,
  telegraphEmitted: (encounter: BossEncounter): unknown => encounter.fsm.telegraphEmitted,
  steerSide: (encounter: BossEncounter): unknown => encounter.fsm.steerSide,
  steerTicksLeft: (encounter: BossEncounter): unknown => encounter.fsm.steerTicksLeft,
} as const satisfies Record<
  (typeof BOSS_ROW_FIELDS)[number],
  (encounter: BossEncounter) => unknown
>;

/** Read one manifest field off the live encounter. Total over the manifest. */
function readBossRowField(encounter: BossEncounter, field: string): unknown {
  const reader = BOSS_ROW_READERS[field as keyof typeof BOSS_ROW_READERS];
  if (reader === undefined) {
    throw new TypeError(`BossStore: no reader for manifest field "${field}"`);
  }
  return reader(encounter);
}
