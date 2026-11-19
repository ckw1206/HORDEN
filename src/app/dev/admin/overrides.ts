/**
 * `app/dev/admin/overrides` — the override store and the one writer that applies it
 * (`DECISIONS.md` D-541 decisions 1 and 2).
 *
 * The store holds what the player of the overlay asked for: the values that differ from the
 * defaults and the content toggles. It never touches content. {@link applyOverrides} is the only
 * code that writes content, and the run driver's tap calls it at a tick boundary (for a value that
 * takes effect `live` or `next spawn`) or at run start (for everything, including `next run`).
 *
 * Applying is idempotent and exact: a value is written only when the live value differs, and
 * removing an override writes the default back, so the content ends up equal to the rulebook
 * values again ({@link restoreDefaults}).
 */

import { ENEMY_DEFS } from "@/content/enemies";
import { LIVE_TUNING, notifyTuningApplied } from "@/content/tuning";
import { MAP_DEFS } from "@/content/maps";
import { HAZARD_DEFS } from "@/content/hazards";
import { clampTunable } from "./caps";
import { TUNABLES, tunableById, type Tunable } from "./tunables";

/** The four kinds of content a toggle can disable. */
export type ToggleKind = "enemies" | "skills" | "hazards" | "maps";

/** Disabled ids per kind, each sorted. */
export interface ToggleSets {
  readonly enemies: readonly string[];
  readonly skills: readonly string[];
  readonly hazards: readonly string[];
  readonly maps: readonly string[];
}

/** What the store holds. */
export interface OverrideState {
  /** Tunable id to value, only where it differs from the default. */
  readonly values: Readonly<Record<string, number>>;
  readonly disabled: ToggleSets;
}

/** The result of a change: whether it was kept as asked, what value stuck, and why it moved. */
export interface ChangeResult {
  readonly value: number;
  readonly note: string | null;
}

/** An empty state: every default, nothing disabled. */
export function emptyOverrideState(): OverrideState {
  return { values: {}, disabled: { enemies: [], skills: [], hazards: [], maps: [] } };
}

/** Whether `state` changes anything from the rulebook. */
export function hasActiveOverrides(state: OverrideState): boolean {
  return (
    Object.keys(state.values).length > 0 ||
    state.disabled.enemies.length > 0 ||
    state.disabled.skills.length > 0 ||
    state.disabled.hazards.length > 0 ||
    state.disabled.maps.length > 0
  );
}

/** One row of the diff view. */
export interface DiffRow {
  readonly id: string;
  readonly label: string;
  readonly sub: string;
  readonly rule: string;
  readonly default: number;
  readonly value: number;
}

/** Every value that differs from its default, in registry order. */
export function diffRows(state: OverrideState): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const t of TUNABLES) {
    const v = state.values[t.id];
    if (v === undefined || v === t.default) continue;
    rows.push({
      id: t.id,
      label: t.label,
      sub: t.sub,
      rule: t.rule,
      default: t.default,
      value: v,
    });
  }
  return rows;
}

/**
 * A boss's phases enter at falling health fractions (`R-12.3`), so phase 3 must start below
 * phase 2. Returns the value kept and a note when the neighbour forced a move.
 */
function crossCheck(
  id: string,
  value: number,
  values: Readonly<Record<string, number>>,
): ChangeResult {
  const m = /^boss\.(.+)\.phase([23])At$/.exec(id);
  if (m === null) return { value, note: null };
  const other = `boss.${m[1]}.phase${m[2] === "2" ? 3 : 2}At`;
  const otherValue = values[other] ?? tunableById(other)?.default;
  if (otherValue === undefined) return { value, note: null };
  const gap = 0.01;
  if (m[2] === "2" && value <= otherValue) {
    return {
      value: otherValue + gap,
      note: `Raised above phase 3 (R-12.3: phases enter at falling fractions).`,
    };
  }
  if (m[2] === "3" && value >= otherValue) {
    return {
      value: otherValue - gap,
      note: `Lowered below phase 2 (R-12.3: phases enter at falling fractions).`,
    };
  }
  return { value, note: null };
}

/** Compare to two decimals; a value within rounding of the default is the default. */
function sameAsDefault(t: Tunable, v: number): boolean {
  return Math.abs(v - t.default) < 1e-9;
}

/** The store. Holds a state and tells subscribers when it changes. */
export interface OverrideStore {
  state(): OverrideState;
  set(id: string, value: number): ChangeResult | null;
  reset(id: string): void;
  resetAll(): void;
  setDisabled(kind: ToggleKind, id: string, disabled: boolean): ChangeResult | null;
  /** Replace the whole state (a preset import, a reload); values are re-clamped. */
  load(state: OverrideState): void;
  subscribe(listener: () => void): () => void;
}

export function createOverrideStore(initial: OverrideState = emptyOverrideState()): OverrideStore {
  let current: OverrideState = initial;
  const listeners = new Set<() => void>();
  const emit = (): void => {
    for (const l of listeners) l();
  };

  return {
    state: () => current,
    set(id, value) {
      const t = tunableById(id);
      if (t === undefined) return null;
      const clamped = clampTunable(t, value);
      const checked = crossCheck(id, clamped.value, current.values);
      const values = { ...current.values };
      if (sameAsDefault(t, checked.value)) delete values[id];
      else values[id] = checked.value;
      current = { ...current, values };
      emit();
      return { value: checked.value, note: checked.note ?? clamped.note };
    },
    reset(id) {
      if (!(id in current.values)) return;
      const values = { ...current.values };
      delete values[id];
      current = { ...current, values };
      emit();
    },
    resetAll() {
      current = emptyOverrideState();
      emit();
    },
    setDisabled(kind, id, disabled) {
      const list = current.disabled[kind];
      const has = list.includes(id);
      if (disabled === has) return { value: disabled ? 0 : 1, note: null };
      if (disabled && kind === "maps" && list.length + 1 >= MAP_DEFS.length) {
        return { value: 1, note: "Kept enabled: a run needs one map (R-13.1)." };
      }
      if (disabled && kind === "enemies" && list.length + 1 >= enemyToggleIds().length) {
        return { value: 1, note: "Kept enabled: the spawn table needs one archetype (R-11.16)." };
      }
      const next = disabled ? [...list, id].sort() : list.filter((x) => x !== id);
      current = { ...current, disabled: { ...current.disabled, [kind]: next } };
      emit();
      return { value: disabled ? 0 : 1, note: null };
    },
    load(state) {
      const values: Record<string, number> = {};
      for (const key of Object.keys(state.values)) {
        const t = tunableById(key);
        const v = state.values[key];
        if (t === undefined || v === undefined) continue;
        const clamped = clampTunable(t, v).value;
        if (!sameAsDefault(t, clamped)) values[key] = clamped;
      }
      current = { values, disabled: state.disabled };
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The archetype ids a toggle may disable: those the director draws from. */
export function enemyToggleIds(): string[] {
  return ENEMY_DEFS.filter((d) => ORIGINAL_ELIGIBLE.get(d.id) === true).map((d) => d.id as string);
}

const ORIGINAL_ELIGIBLE: ReadonlyMap<string, boolean> = new Map(
  ENEMY_DEFS.map((d) => [d.id as string, d.spawn.directorEligible]),
);

/** Every hazard region array as authored, so a toggle can put the hazards back. */
const ORIGINAL_REGION_HAZARDS = new Map<unknown[], unknown[]>();
for (const map of MAP_DEFS) {
  for (const region of map.regions.values()) {
    ORIGINAL_REGION_HAZARDS.set(region.hazards as unknown[], [...region.hazards]);
  }
}

/** The ids a hazard toggle may disable. */
export function hazardToggleIds(): string[] {
  return HAZARD_DEFS.map((d) => d.id);
}

/** Written values by tunable id: what the content holds now that this module wrote. */
const applied = new Map<string, number>();

/**
 * Write `state` into the content the sim reads. `scope` `"tick"` writes the values that take
 * effect `live` or `next spawn` and the toggles; `"run"` writes every value, and is called at run
 * start, before the sim is built. Returns the ids written. Then it tells the sim caches to rebuild.
 */
export function applyOverrides(state: OverrideState, scope: "tick" | "run"): string[] {
  const written: string[] = [];
  for (const t of TUNABLES) {
    if (scope === "tick" && t.effect === "next run") continue;
    const want = state.values[t.id] ?? t.default;
    if (t.read() === want) continue;
    t.write(want);
    applied.set(t.id, want);
    written.push(t.id);
  }
  applyToggles(state.disabled, scope);
  notifyTuningApplied();
  return written;
}

function applyToggles(disabled: ToggleSets, scope: "tick" | "run"): void {
  // Archetype eligibility is read when a spawn is drawn; skills when an offer is generated.
  for (const def of ENEMY_DEFS) {
    const original = ORIGINAL_ELIGIBLE.get(def.id as string) ?? def.spawn.directorEligible;
    const want = original && !disabled.enemies.includes(def.id as string);
    if (def.spawn.directorEligible !== want) {
      (def.spawn as { directorEligible: boolean }).directorEligible = want;
    }
  }
  LIVE_TUNING.disabledAbilityIds.clear();
  for (const id of disabled.skills) LIVE_TUNING.disabledAbilityIds.add(id);
  // Hazards are read when a region loads: only at run start.
  if (scope === "run") {
    for (const [array, original] of ORIGINAL_REGION_HAZARDS) {
      const kept = original.filter((h) => !disabled.hazards.includes((h as { id: string }).id));
      array.splice(0, array.length, ...kept);
    }
  }
}

/** Put every value and toggle back to the rulebook. Used by tests and by "reset all". */
export function restoreDefaults(): void {
  applyOverrides(emptyOverrideState(), "run");
  applied.clear();
}
