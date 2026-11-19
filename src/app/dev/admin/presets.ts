/**
 * `app/dev/admin/presets` — presets: the file the overlay exports, its import check and the
 * browser storage behind both the saved state and the named presets (`DECISIONS.md` D-541
 * decision 6).
 *
 * A preset file is `{ schema, version, commit, name, values, toggles }`. Only values that differ
 * from the defaults are written, each with the default it differed from and **the rule it belongs
 * to**, so a reviewed change can apply it to the rulebook: the file is a proposal, never a write
 * into the repo. Import refuses a file it cannot honour (wrong schema, a newer version, an unknown
 * id, a value out of range) and says why; it does not guess or half-apply.
 */

import { TUNABLES, tunableById } from "./tunables";
import {
  emptyOverrideState,
  type OverrideState,
  type ToggleKind,
  type ToggleSets,
} from "./overrides";

/** The schema name written in every preset file. */
export const PRESET_SCHEMA = "horden-admin-preset";

/** The version this build writes and reads. Raise it, with a migration, when the shape changes. */
export const PRESET_VERSION = 1;

/** One exported value. */
export interface PresetValue {
  readonly value: number;
  /** The default it differed from when exported, so a reader sees the change. */
  readonly default: number;
  /** The rulebook rule it belongs to. */
  readonly rule: string;
}

/** The preset file. */
export interface PresetFile {
  readonly schema: typeof PRESET_SCHEMA;
  readonly version: number;
  /** The game commit the defaults were read from. */
  readonly commit: string;
  readonly name: string;
  readonly values: Readonly<Record<string, PresetValue>>;
  readonly toggles: ToggleSets;
}

/** The build's commit: injected by the dev build, `"unknown"` elsewhere. */
export function buildCommit(): string {
  return typeof __HORDEN_COMMIT__ === "string" ? __HORDEN_COMMIT__ : "unknown";
}

/** Build the file for `state`, writing only what differs from the defaults. */
export function exportPreset(
  state: OverrideState,
  name: string,
  commit: string = buildCommit(),
): PresetFile {
  const values: Record<string, PresetValue> = {};
  for (const t of TUNABLES) {
    const v = state.values[t.id];
    if (v === undefined || v === t.default) continue;
    values[t.id] = { value: v, default: t.default, rule: t.rule };
  }
  return {
    schema: PRESET_SCHEMA,
    version: PRESET_VERSION,
    commit,
    name,
    values,
    toggles: state.disabled,
  };
}

/** The outcome of an import check. */
export type ImportResult =
  | { readonly ok: true; readonly state: OverrideState; readonly name: string }
  | { readonly ok: false; readonly errors: readonly string[] };

const TOGGLE_KINDS: readonly ToggleKind[] = ["enemies", "skills", "hazards", "maps"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Check a parsed file and turn it into a state, or say exactly what is wrong. */
export function importPreset(raw: unknown): ImportResult {
  if (!isRecord(raw) || raw["schema"] !== PRESET_SCHEMA) {
    return { ok: false, errors: [`Not a ${PRESET_SCHEMA} file.`] };
  }
  const version = raw["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, errors: ["The file has no valid version."] };
  }
  if (version > PRESET_VERSION) {
    return {
      ok: false,
      errors: [`The file is version ${version}; this build reads up to ${PRESET_VERSION}.`],
    };
  }
  const errors: string[] = [];
  const valuesIn = raw["values"];
  const values: Record<string, number> = {};
  if (!isRecord(valuesIn)) errors.push("`values` is missing.");
  else {
    for (const id of Object.keys(valuesIn)) {
      const t = tunableById(id);
      const entry = valuesIn[id];
      if (t === undefined) {
        errors.push(`Unknown value "${id}" (the content changed since the file was made).`);
        continue;
      }
      const value = isRecord(entry) ? entry["value"] : undefined;
      if (typeof value !== "number" || !Number.isFinite(value)) {
        errors.push(`"${id}" has no numeric value.`);
      } else if (value < t.min || value > t.max) {
        errors.push(
          `"${id}" = ${value} is outside ${t.min} to ${t.max} (${t.rangeRule ?? "safety range"}).`,
        );
      } else values[id] = value;
    }
  }
  const togglesIn = raw["toggles"];
  const disabled: Record<ToggleKind, string[]> = { enemies: [], skills: [], hazards: [], maps: [] };
  if (!isRecord(togglesIn)) errors.push("`toggles` is missing.");
  else {
    for (const kind of TOGGLE_KINDS) {
      const list = togglesIn[kind];
      if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) {
        errors.push(`toggles.${kind} must be a list of ids.`);
      } else disabled[kind] = [...(list as string[])].sort();
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  const name = typeof raw["name"] === "string" ? raw["name"] : "Imported preset";
  return { ok: true, name, state: { ...emptyOverrideState(), values, disabled } };
}

// --- browser storage -------------------------------------------------------------------------

const STATE_KEY = "horden.admin.state.v1";
const PRESETS_KEY = "horden.admin.presets.v1";
const UI_KEY = "horden.admin.ui.v1";

function read(key: string): unknown {
  try {
    const text = globalThis.localStorage?.getItem(key);
    return text === null || text === undefined ? null : (JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** The remembered override state, or an empty one. Re-validated through the import check. */
export function loadSavedState(): OverrideState {
  const raw = read(STATE_KEY);
  if (raw === null) return emptyOverrideState();
  const result = importPreset(raw);
  return result.ok ? result.state : emptyOverrideState();
}

/** Remember the override state (as a preset file). False when storage refused. */
export function saveState(state: OverrideState): boolean {
  return write(STATE_KEY, exportPreset(state, "autosave"));
}

/** The named presets saved in this browser. */
export function loadNamedPresets(): PresetFile[] {
  const raw = read(PRESETS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is PresetFile => importPreset(p).ok);
}

/** Save (or replace by name) a named preset. False when storage refused. */
export function saveNamedPreset(file: PresetFile): boolean {
  const rest = loadNamedPresets().filter((p) => p.name !== file.name);
  return write(PRESETS_KEY, [...rest, file]);
}

/** Delete a named preset. */
export function deleteNamedPreset(name: string): boolean {
  return write(
    PRESETS_KEY,
    loadNamedPresets().filter((p) => p.name !== name),
  );
}

/** The panel's remembered layout (dock, collapsed sections, pause toggle). */
export function loadUiPrefs(): Record<string, unknown> {
  const raw = read(UI_KEY);
  return isRecord(raw) ? raw : {};
}

/** Remember the panel's layout. */
export function saveUiPrefs(prefs: Record<string, unknown>): void {
  write(UI_KEY, prefs);
}
