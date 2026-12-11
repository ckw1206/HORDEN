/**
 * `ui/admin/types` — the data the dev admin overlay's panel reads and the commands it issues
 * (`DECISIONS.md` D-541). The panel holds no content record and no live core object: it renders an
 * {@link AdminViewModel} the app layer publishes and calls {@link AdminActions}, which the app
 * layer runs at a tick boundary (`10` §2.3, `AGENTS.md` §3).
 */

/** The marker the production-build test greps for: it must be absent from a production bundle. */
export const ADMIN_OVERLAY_MARKER = "horden-admin-overlay";

/** The key that opens the panel (a `KeyboardEvent.code`); no game binding uses it. */
export const ADMIN_TOGGLE_CODE = "Backquote";

/** The key's face, for the header. */
export const ADMIN_TOGGLE_LABEL = "`";

/** When a change reaches the sim. */
export type AdminEffect = "live" | "next spawn" | "next run";

/** One adjustable value as the panel draws it. */
export interface TunableView {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly sub: string;
  readonly valueKind: "number" | "integer" | "probability";
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
  readonly value: number;
  readonly changed: boolean;
  readonly rule: string;
  readonly rangeRule: string | null;
  readonly effect: AdminEffect;
  /** A `next run` change that the live run does not have yet. */
  readonly pending: boolean;
}

/** Which content a toggle disables. */
export type ToggleKind = "enemies" | "skills" | "hazards" | "maps";

/** One toggle row. */
export interface ToggleView {
  readonly kind: ToggleKind;
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
}

/** One row of the diff view. */
export interface DiffView {
  readonly id: string;
  readonly label: string;
  readonly sub: string;
  readonly rule: string;
  readonly default: number;
  readonly value: number;
}

/** The live readout. */
export interface ReadoutView {
  readonly live: boolean;
  readonly tick: number;
  readonly runTimeS: number;
  readonly phase: string;
  readonly seed: number;
  readonly mode: string;
  readonly wave: number;
  readonly region: number;
  readonly level: number;
  readonly xp: number;
  readonly xpToNext: number;
  readonly hp: number;
  readonly hpMax: number;
  readonly enemies: number;
  readonly enemiesCap: number;
  readonly pooled: number;
  readonly poolCap: number;
  readonly projectiles: number;
  readonly projectilesCap: number;
  readonly summons: number;
  readonly summonsCap: number;
  readonly bossesAlive: number;
  /** Average milliseconds the sim spent per frame, over the last readout window. */
  readonly simMs: number;
  /** Average milliseconds a whole frame took (wall clock), over the last window. */
  readonly frameMs: number;
}

/** The debug flags. */
export interface FlagsView {
  readonly godMode: boolean;
  readonly infiniteDash: boolean;
  readonly freezeEnemies: boolean;
  readonly pauseWhileOpen: boolean;
  readonly timeScale: number;
}

/** What the next run is built with, when it differs from the hub's choice. */
export interface NextRunView {
  readonly seed: number | null;
  readonly creatureId: string | null;
  readonly mapId: string | null;
  readonly mode: "classic" | "survival" | null;
}

/** A preset saved in this browser. */
export interface PresetView {
  readonly name: string;
  readonly changes: number;
}

/** The option lists the pickers use. */
export interface AdminOptions {
  readonly enemies: readonly { readonly id: string; readonly label: string }[];
  readonly bosses: readonly { readonly id: string; readonly label: string }[];
  readonly skills: readonly { readonly id: string; readonly label: string }[];
  readonly creatures: readonly { readonly id: string; readonly label: string }[];
  readonly maps: readonly { readonly id: string; readonly label: string }[];
}

/** Everything the panel draws. */
export interface AdminViewModel {
  readonly open: boolean;
  readonly dock: "left" | "right";
  readonly modified: boolean;
  /** The reasons the run is modified, one line each. */
  readonly modifiedReasons: readonly string[];
  readonly toggleKey: string;
  readonly tunables: readonly TunableView[];
  readonly toggles: readonly ToggleView[];
  readonly diff: readonly DiffView[];
  readonly flags: FlagsView;
  readonly nextRun: NextRunView;
  readonly readout: ReadoutView;
  readonly presets: readonly PresetView[];
  readonly options: AdminOptions;
  /** The last lines the panel logged (a clamp, a refusal, a command's result), newest last. */
  readonly log: readonly string[];
  /** Whether any `next run` value differs from the live run. */
  readonly needsRestart: boolean;
  /** Sections the user opened or closed; a section not listed uses its own default. */
  readonly sections: Readonly<Record<string, boolean>>;
}

/** The panel's commands. Each is queued and runs at a tick boundary, or edits the override store. */
export interface AdminActions {
  setOpen(open: boolean): void;
  setDock(dock: "left" | "right"): void;
  setSectionOpen(section: string, open: boolean): void;
  setValue(id: string, value: number): void;
  resetValue(id: string): void;
  resetAll(): void;
  setToggle(kind: ToggleKind, id: string, enabled: boolean): void;
  setFlag(flag: "godMode" | "infiniteDash" | "freezeEnemies" | "pauseWhileOpen", on: boolean): void;
  setTimeScale(scale: number): void;
  step(ticks: number): void;
  spawn(archetypeId: string, count: number, distanceM: number): void;
  spawnBoss(bossId: string, distanceM: number): void;
  killAll(): void;
  grantXp(amount: number): void;
  grantLevels(count: number): void;
  grantSkill(abilityId: string): void;
  upgradeSkill(abilityId: string): void;
  setSkillLevel(abilityId: string, level: number): void;
  learnSkill(abilityId: string): void;
  maxAllSkills(): void;
  setLevel(level: number): void;
  healFull(): void;
  nextWave(): void;
  giveEssence(amount: number): void;
  giveLoot(): void;
  giveLodestone(): void;
  giveSigil(): void;
  jumpToWave(wave: number): void;
  jumpToTime(seconds: number): void;
  setNextRun(next: Partial<NextRunView>): void;
  restart(): void;
  savePreset(name: string): void;
  loadPreset(name: string): void;
  deletePreset(name: string): void;
  /** Download the current changes as a preset file. */
  exportPreset(name: string): void;
  /** Read a preset file's text; reports what was wrong when it is refused. */
  importPreset(text: string): void;
}
