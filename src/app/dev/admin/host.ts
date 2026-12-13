/**
 * `app/dev/admin/host` — the dev admin overlay's host: it owns the override store, the debug
 * flags and the command queue, implements the run driver's tap, and publishes the view-model the
 * panel renders (`DECISIONS.md` D-541). Dev only.
 *
 * Nothing here runs inside a tick. The panel calls an action, which edits the store or queues a
 * command; the driver then calls the tap at a tick boundary, and the tap applies the store, runs
 * the queue and the per-tick modifiers, and refreshes the readout. The panel reads only the
 * published snapshot, never the sim.
 */

import { classById } from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import { ENEMY_DEFS } from "@/content/enemies";
import { BOSS_DEFS } from "@/content/bosses";
import { ABILITY_DEFS } from "@/content/abilities";
import { HAZARD_DEFS } from "@/content/hazards";
import { MAP_DEFS } from "@/content/maps";
import { LIVE_TUNING } from "@/content/tuning";
import { TICKS_PER_SECOND } from "@/core/time";
import { CAMERA_CONFIG } from "@/render/scene";
import type { SeededRunSetup } from "@/app/run/create-run-sim";
import type { RunDevHandle, RunDevTap } from "@/app/run/run-dev-tap";
import { setRunModified } from "@/app/run/run-modified";
import type { Sim } from "@/sim";
import { aiRecordsFor, type EnemyAiHost } from "@/sim/ai";
import {
  baseArchetypeCode,
  setInvulnerable,
  STATUS_EFFECTS_STORE,
  type StatusStore,
} from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { PLAYER_LEVEL_CAP, xpToNext } from "@/sim/progression";
import { enemiesAlive, livePooledEnemies } from "@/sim/spawn";
import {
  ADMIN_TOGGLE_LABEL,
  type AdminActions,
  type AdminViewModel,
  type FlagsView,
  type NextRunView,
  type PresetView,
  type ReadoutView,
  type ToggleKind,
  type TunableView,
} from "@/ui/admin";
import { READOUT_CAPS } from "./caps";
import { executeCommand, type DebugCommand } from "./commands";
import {
  applyOverrides,
  createOverrideStore,
  diffRows,
  enemyToggleIds,
  hasActiveOverrides,
  restoreDefaults,
  type OverrideStore,
} from "./overrides";
import {
  PRESET_SCHEMA,
  deleteNamedPreset,
  exportPreset,
  importPreset,
  loadNamedPresets,
  loadSavedState,
  loadUiPrefs,
  saveNamedPreset,
  saveState,
  saveUiPrefs,
} from "./presets";
import { TUNABLES } from "./tunables";

/** What the dev browser spec reads. */
export interface AdminTestState {
  readonly open: boolean;
  readonly modified: boolean;
  readonly overrides: Readonly<Record<string, number>>;
  readonly enemies: readonly {
    readonly archetype: number;
    readonly maxHealth: number;
    readonly health: number;
  }[];
  /** `R-23.30` — the orbs and loot pickups on the ground, how many are vacuumed, and the ledger. */
  readonly ground: {
    readonly orbs: number;
    readonly loot: number;
    readonly vacuumed: number;
    /** Everything the run ledger holds: gold, shards, cores, items and sigils, summed. */
    readonly ledgerTotal: number;
    readonly ledgerSigils: number;
  };
  readonly readout: {
    readonly tick: number;
    readonly enemies: number;
    readonly live: boolean;
    /** Enemies carrying at least one status effect. */
    readonly statused: number;
    /** Enemies in an attack wind-up (the telegraphs of `R-30`). */
    readonly windingUp: number;
    /**
     * Seconds of the run on the clock each part of it runs on, summed frame by frame. A frame
     * that begins and ends in a phase whose overlay waits for a beat (`LEVEL_UP`, `RUN_RESULTS`)
     * adds its delta capped at `CAMERA_CONFIG.maxDrawDtS` (`09` §5.2), the time the presentation
     * hold is stepped by (`R-28.9`, `R-28.12`); the frame that enters such a phase adds the larger
     * of the ticks it stepped and that capped delta, since its ticks end the live part and the
     * hold is stepped by its delta over the same frame; every other frame adds the ticks it
     * stepped. A page that draws slowly steps fewer ticks per frame (`R-14.2`) than the hold
     * advances, so neither the tick nor the frame time alone measures a span that crosses both.
     */
    readonly beatClockS: number;
    /**
     * Seconds of frame time, each frame capped as in `beatClockS`, since the run entered the beat's
     * phase it is in now, the frame that entered it included; `0` outside those phases. This is
     * the time the presentation hold has been stepped by since the phase opened (`R-28.9`,
     * `R-28.12`), so the overlay never shows before it reads the beat's length.
     */
    readonly heldPhaseS: number;
    /** What the renderer last drew, for the look-and-feel settings (`R-4.14`, `R-24.16`, `R-28.15`, `R-29.14`). */
    readonly render: {
      readonly shakeImpulses: number;
      readonly eyeDistance: number;
      readonly numbersLive: number;
      readonly numbersDrawn: number;
      /** Demon rows the last frame drew at their own size (`23` §8, `09` §11.9). */
      readonly enemiesDrawn: number;
      /** `R-21.14`: arrow bodies lit by an arrow attribute's glow, and the glow's sRGB hex (`0`: none). */
      readonly arrowGlowing: number;
      readonly arrowGlow: number;
      readonly bloomOn: boolean;
    };
  };
}

/** A sink the host hands a file to (the browser download), so tests can read it. */
export type DownloadFile = (filename: string, text: string) => void;

/** What the host needs from its environment. */
export interface AdminHostDeps {
  /** Release the pointer lock so the panel is clickable. */
  readonly releasePointerLock: () => void;
  readonly download: DownloadFile;
}

/** The host. */
export interface AdminHost {
  readonly tap: RunDevTap;
  readonly actions: AdminActions;
  readonly store: OverrideStore;
  getSnapshot(): AdminViewModel;
  subscribe(listener: () => void): () => void;
  /** Whether the panel is open. */
  isOpen(): boolean;
  /** What the dev browser spec reads: the run's enemies, the overrides and the flag, from the sim itself. */
  testState(): AdminTestState;
  dispose(): void;
}

const LOG_LINES = 40;
/** The readout refreshes this often, in milliseconds of frame time. */
const READOUT_EVERY_MS = 250;

const EMPTY_READOUT: ReadoutView = {
  live: false,
  tick: 0,
  runTimeS: 0,
  phase: "-",
  seed: 0,
  mode: "-",
  wave: 0,
  region: 0,
  level: 0,
  xp: 0,
  xpToNext: 0,
  hp: 0,
  hpMax: 0,
  enemies: 0,
  enemiesCap: READOUT_CAPS.enemies.value,
  pooled: 0,
  poolCap: READOUT_CAPS.pool.value,
  projectiles: 0,
  projectilesCap: READOUT_CAPS.projectiles.value,
  summons: 0,
  summonsCap: READOUT_CAPS.summons.value,
  bossesAlive: 0,
  simMs: 0,
  frameMs: 0,
};

interface HealthView {
  peek(handle: number): { health: number; maxHealth: number; shield?: number } | undefined;
}
interface CountView {
  slots?(): Iterable<number>;
  size?: number;
  count?: number;
}

function countOf(store: unknown): number {
  const view = store as CountView | undefined;
  if (view === undefined) return 0;
  if (view.slots !== undefined) {
    let n = 0;
    const it = view.slots()[Symbol.iterator]();
    while (!it.next().done) n += 1;
    return n;
  }
  return view.size ?? view.count ?? 0;
}

/** Read the sim into a readout. Reads only; allocation here is the overlay's, not the sim's. */
function readSim(sim: Sim, simMs: number, frameMs: number): ReadoutView {
  const world = sim.world;
  const handle = playerHandleOf(world);
  const health =
    handle === undefined
      ? undefined
      : (world.stores.byName.get("Health") as HealthView | undefined)?.peek(handle);
  const run = world.progression;
  return {
    live: true,
    tick: world.tick,
    runTimeS: world.run.runTimeS,
    phase: world.run.phase,
    seed: world.run.runSeed,
    mode: world.stage.mode,
    wave: world.stage.waveIndex,
    region: world.stage.regionIndex,
    level: run.level,
    xp: run.xpTotal,
    xpToNext: run.level >= PLAYER_LEVEL_CAP ? 0 : xpToNext(run.level),
    hp: health?.health ?? 0,
    hpMax: health?.maxHealth ?? 0,
    enemies: enemiesAlive(world),
    enemiesCap: READOUT_CAPS.enemies.value,
    pooled: livePooledEnemies(world),
    poolCap: READOUT_CAPS.pool.value,
    projectiles: countOf(world.stores.byName.get("Projectile")),
    projectilesCap: READOUT_CAPS.projectiles.value,
    summons: countOf(world.stores.byName.get("Summon")),
    summonsCap: READOUT_CAPS.summons.value,
    bossesAlive: countOf(world.stores.byName.get("Boss")),
    simMs,
    frameMs,
  };
}

/** Build the host. */
export function createAdminHost(deps: AdminHostDeps): AdminHost {
  const store = createOverrideStore(loadSavedState());
  const prefs = loadUiPrefs();
  const listeners = new Set<() => void>();

  let open = false;
  let dock: "left" | "right" = prefs["dock"] === "left" ? "left" : "right";
  let openSections: Record<string, boolean> =
    typeof prefs["sections"] === "object" && prefs["sections"] !== null
      ? { ...(prefs["sections"] as Record<string, boolean>) }
      : {};
  const flags = {
    godMode: false,
    infiniteDash: false,
    freezeEnemies: false,
    pauseWhileOpen: prefs["pauseWhileOpen"] !== false,
    timeScale: 1,
  };
  let nextRun: NextRunView = { seed: null, creatureId: null, mapId: null, mode: null };
  let debugUsed = false;
  const log: string[] = [];
  const queue: DebugCommand[] = [];
  let stepRequest = 0;
  let dirty = true;
  let handle: RunDevHandle | null = null;
  let readout: ReadoutView = EMPTY_READOUT;
  let snapshot: AdminViewModel | null = null;
  let simMsAcc = 0;
  let tickStart = 0;
  let frameMsAcc = 0;
  let frames = 0;
  let windowMs = 0;
  let beatClockS = 0;
  let heldPhaseS = 0;
  let beatClockTick = 0;
  let wasInHeldPhase = false;

  const now = (): number => (typeof performance === "undefined" ? 0 : performance.now());

  function say(line: string | null): void {
    if (line === null) return;
    log.push(line);
    if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
  }

  function modifiedReasons(): string[] {
    const reasons: string[] = [];
    const state = store.state();
    const changed = Object.keys(state.values).length;
    if (changed > 0) reasons.push(`${changed} balance value${changed === 1 ? "" : "s"} changed`);
    const toggled =
      state.disabled.enemies.length +
      state.disabled.skills.length +
      state.disabled.hazards.length +
      state.disabled.maps.length;
    if (toggled > 0) reasons.push(`${toggled} content toggle${toggled === 1 ? "" : "s"}`);
    if (debugUsed) reasons.push("a debug command was used");
    if (flags.godMode) reasons.push("god mode");
    if (flags.infiniteDash) reasons.push("infinite dash");
    if (flags.freezeEnemies) reasons.push("enemies frozen");
    if (flags.timeScale !== 1) reasons.push(`time scale ${flags.timeScale}x`);
    if (
      nextRun.seed !== null ||
      nextRun.creatureId !== null ||
      nextRun.mapId !== null ||
      nextRun.mode !== null
    ) {
      reasons.push("run setup overridden");
    }
    return reasons;
  }

  function syncModified(): void {
    setRunModified(modifiedReasons().length > 0);
  }

  function emit(): void {
    snapshot = null;
    for (const l of listeners) l();
  }

  function pendingRestart(): boolean {
    const state = store.state();
    return TUNABLES.some(
      (t) => t.effect === "next run" && t.read() !== (state.values[t.id] ?? t.default),
    );
  }

  function build(): AdminViewModel {
    const state = store.state();
    const tunables: TunableView[] = TUNABLES.map((t) => {
      const value = state.values[t.id] ?? t.default;
      return {
        id: t.id,
        label: t.label,
        group: t.group,
        sub: t.sub,
        valueKind: t.valueKind,
        min: t.min,
        max: t.max,
        step: t.step,
        default: t.default,
        value,
        changed: state.values[t.id] !== undefined,
        rule: t.rule,
        rangeRule: t.rangeRule,
        effect: t.effect,
        pending: t.effect === "next run" && t.read() !== value,
      };
    });
    const toggleRows = (kind: ToggleKind, ids: readonly { id: string; label: string }[]) =>
      ids.map((x) => ({
        kind,
        id: x.id,
        label: x.label,
        enabled: !state.disabled[kind].includes(x.id),
      }));
    const toggles = [
      ...toggleRows(
        "enemies",
        enemyToggleIds().map((id) => ({
          id,
          label: ENEMY_DEFS.find((d) => d.id === id)?.displayName ?? id,
        })),
      ),
      ...toggleRows(
        "skills",
        ABILITY_DEFS.map((d) => ({ id: d.id as string, label: d.name })),
      ),
      ...toggleRows(
        "hazards",
        HAZARD_DEFS.map((d) => ({ id: d.id, label: d.displayName })),
      ),
      ...toggleRows(
        "maps",
        MAP_DEFS.map((d) => ({ id: d.id, label: d.displayName })),
      ),
    ];
    const presets: PresetView[] = loadNamedPresets().map((p) => ({
      name: p.name,
      changes: Object.keys(p.values).length,
    }));
    return {
      open,
      dock,
      modified: modifiedReasons().length > 0,
      modifiedReasons: modifiedReasons(),
      toggleKey: ADMIN_TOGGLE_LABEL,
      tunables,
      toggles,
      diff: diffRows(state),
      flags: { ...flags } satisfies FlagsView,
      nextRun,
      readout,
      presets,
      options: {
        enemies: ENEMY_DEFS.map((d) => ({ id: d.id as string, label: d.displayName })),
        bosses: BOSS_DEFS.map((d) => ({ id: d.id as string, label: d.displayName })),
        skills: ABILITY_DEFS.map((d) => ({ id: d.id as string, label: d.name })),
        creatures: CHARACTER_DEFS.map((d) => ({
          id: d.id as string,
          label: classById(d.classId)?.heroName ?? (d.id as string),
        })),
        maps: MAP_DEFS.map((d) => ({ id: d.id, label: d.displayName })),
      },
      log: [...log],
      needsRestart: pendingRestart(),
      sections: openSections,
    };
  }

  store.subscribe(() => {
    dirty = true;
    saveState(store.state());
    syncModified();
    emit();
  });

  function remember(): void {
    saveUiPrefs({ dock, sections: openSections, pauseWhileOpen: flags.pauseWhileOpen });
  }

  function useDebug(): void {
    debugUsed = true;
    syncModified();
  }

  function queueCommand(command: DebugCommand): void {
    useDebug();
    queue.push(command);
    emit();
  }

  const tap: RunDevTap = {
    runStarted(run) {
      handle = run;
      debugUsed = false;
      // A run started with anything applied is modified from its first tick.
      syncModified();
      readout = readSim(run.sim, 0, 0);
      beatClockS = 0;
      heldPhaseS = 0;
      beatClockTick = run.sim.world.tick;
      wasInHeldPhase = false;
      emit();
    },
    runEnded() {
      handle = null;
      readout = { ...EMPTY_READOUT };
      emit();
    },
    adjustSetup(setup: SeededRunSetup): SeededRunSetup {
      // Everything, including the `next run` values, is written now, before the sim is built.
      applyOverrides(store.state(), "run");
      dirty = false;
      const enabledMaps = MAP_DEFS.filter((m) => !store.state().disabled.maps.includes(m.id));
      let mapId = nextRun.mapId ?? setup.mapId;
      if (mapId !== undefined && !enabledMaps.some((m) => m.id === mapId))
        mapId = enabledMaps[0]?.id;
      const next: SeededRunSetup = {
        ...setup,
        runSeed: nextRun.seed ?? setup.runSeed,
        creatureId: nextRun.creatureId ?? setup.creatureId,
        mode: nextRun.mode ?? setup.mode,
        ...(mapId === undefined ? {} : { mapId }),
      };
      // A seed applies to one run: the next Retry draws a fresh one again.
      if (nextRun.seed !== null) {
        nextRun = { ...nextRun, seed: null };
        syncModified();
        emit();
      }
      return next;
    },
    beforeFrame(sim) {
      if (dirty) {
        applyOverrides(store.state(), "tick");
        dirty = false;
      }
      while (queue.length > 0) {
        const result = executeCommand(sim, queue.shift()!);
        say(result.message);
      }
      const steps = stepRequest;
      stepRequest = 0;
      const held = open && flags.pauseWhileOpen;
      return { timeScale: held ? 0 : flags.timeScale, stepTicks: steps };
    },
    beforeTick(sim) {
      tickStart = now();
      const world = sim.world;
      const player = playerHandleOf(world);
      if (flags.godMode && player !== undefined) {
        const health = (
          world.stores.byName.get("Health") as
            | {
                recordFor(h: number): {
                  health: number;
                  maxHealth: number;
                  invulnerableUntilTick: number;
                };
              }
            | undefined
        )?.recordFor(player);
        if (health !== undefined) {
          health.health = health.maxHealth;
          setInvulnerable(health as never, world.tick + 2);
        }
      }
      if (flags.infiniteDash) {
        const players = world.stores.byName.get("Player") as
          { setField?(i: number, f: string, v: number): void } | undefined;
        if (player !== undefined)
          players?.setField?.(player >>> 0, "dashCharges", LIVE_TUNING.dashChargesBase + 8);
      }
      if (flags.freezeEnemies) freezeEnemies(sim);
    },
    afterTick() {
      simMsAcc += now() - tickStart;
    },
    afterFrame(sim, frameMs) {
      const phase = sim.world.run.phase;
      const inHeldPhase = phase === "LEVEL_UP" || phase === "RUN_RESULTS";
      const drawS = Math.min(CAMERA_CONFIG.maxDrawDtS, frameMs / 1000);
      heldPhaseS = inHeldPhase ? (wasInHeldPhase ? heldPhaseS : 0) + drawS : 0;
      const tickS = (sim.world.tick - beatClockTick) / TICKS_PER_SECOND;
      // The frame that enters a held phase ran the ticks that end the live part and stepped the
      // hold by its capped time over the same stretch of wall time, so it adds the larger.
      beatClockS += !inHeldPhase ? tickS : wasInHeldPhase ? drawS : Math.max(tickS, drawS);
      beatClockTick = sim.world.tick;
      wasInHeldPhase = inHeldPhase;
      frames += 1;
      frameMsAcc += frameMs;
      windowMs += frameMs;
      if (windowMs >= READOUT_EVERY_MS) {
        readout = readSim(sim, simMsAcc / frames, frameMsAcc / frames);
        simMsAcc = 0;
        frameMsAcc = 0;
        frames = 0;
        windowMs = 0;
        if (open) emit();
      }
    },
    suppressLockPause() {
      return open;
    },
  };

  function freezeEnemies(sim: Sim): void {
    const world = sim.world;
    const enemy = world.stores.byName.get("Enemy") as
      | { slots(): Iterable<number>; get(i: number): { archetypeId: number } | undefined }
      | undefined;
    const statuses = world.stores.byName.get(STATUS_EFFECTS_STORE) as StatusStore | undefined;
    if (enemy === undefined || statuses === undefined) return;
    for (const slot of enemy.slots()) {
      if (ENEMY_DEFS[baseArchetypeCode(enemy.get(slot)?.archetypeId ?? -1)] === undefined) continue;
      statuses.containerFor(world.handles.handleAt(slot)).applyStun(world.tick, 2);
    }
  }

  const actions: AdminActions = {
    setOpen(next) {
      if (open === next) return;
      open = next;
      if (open) deps.releasePointerLock();
      else handle?.requestPointerLock();
      emit();
    },
    setDock(next) {
      dock = next;
      remember();
      emit();
    },
    setSectionOpen(section, next) {
      openSections = { ...openSections, [section]: next };
      remember();
      emit();
    },
    setValue(id, value) {
      const result = store.set(id, value);
      say(result?.note ?? null);
    },
    resetValue: (id) => store.reset(id),
    resetAll() {
      store.resetAll();
      say("Reset every value and toggle to the rulebook.");
    },
    setToggle(kind, id, enabled) {
      const result = store.setDisabled(kind, id, !enabled);
      say(result?.note ?? null);
    },
    setFlag(flag, on) {
      flags[flag] = on;
      if (flag === "pauseWhileOpen") remember();
      else syncModified();
      emit();
    },
    setTimeScale(scale) {
      flags.timeScale = Math.min(4, Math.max(0.1, scale));
      syncModified();
      emit();
    },
    step(ticks) {
      useDebug();
      stepRequest += Math.max(1, Math.floor(ticks));
    },
    spawn: (archetypeId, count, distanceM) =>
      queueCommand({ kind: "spawn", archetypeId, count, distanceM }),
    spawnBoss: (bossId, distanceM) => queueCommand({ kind: "spawnBoss", bossId, distanceM }),
    killAll: () => queueCommand({ kind: "killAll" }),
    grantXp: (amount) => queueCommand({ kind: "grantXp", amount }),
    grantLevels: (count) => queueCommand({ kind: "grantLevels", count }),
    grantSkill: (abilityId) => queueCommand({ kind: "grantSkill", abilityId }),
    upgradeSkill: (abilityId) => queueCommand({ kind: "upgradeSkill", abilityId }),
    setSkillLevel: (abilityId, level) => queueCommand({ kind: "setSkillLevel", abilityId, level }),
    learnSkill: (abilityId) => queueCommand({ kind: "learnSkill", abilityId }),
    maxAllSkills: () => queueCommand({ kind: "maxAllSkills" }),
    setLevel: (level) => queueCommand({ kind: "setLevel", level }),
    healFull: () => queueCommand({ kind: "healFull" }),
    nextWave: () => queueCommand({ kind: "nextWave" }),
    giveEssence: (amount) => queueCommand({ kind: "giveEssence", amount }),
    giveLoot: () => queueCommand({ kind: "giveLoot" }),
    giveLodestone: () => queueCommand({ kind: "giveLodestone" }),
    giveSigil: () => queueCommand({ kind: "giveSigil" }),
    jumpToWave: (wave) => queueCommand({ kind: "jumpToWave", wave }),
    jumpToTime: (seconds) => queueCommand({ kind: "jumpToTime", seconds }),
    setNextRun(next) {
      nextRun = { ...nextRun, ...next };
      syncModified();
      emit();
    },
    restart() {
      useDebug();
      handle?.restart();
    },
    savePreset(name) {
      const file = exportPreset(store.state(), name.trim() === "" ? "Preset" : name.trim());
      say(
        saveNamedPreset(file)
          ? `Saved preset "${file.name}".`
          : "The browser refused to store the preset.",
      );
      emit();
    },
    loadPreset(name) {
      const found = loadNamedPresets().find((p) => p.name === name);
      if (found === undefined) return say(`No preset "${name}".`);
      const result = importPreset(found);
      if (!result.ok) return say(result.errors.join(" "));
      store.load(result.state);
      say(`Loaded preset "${name}".`);
    },
    deletePreset(name) {
      deleteNamedPreset(name);
      say(`Deleted preset "${name}".`);
      emit();
    },
    exportPreset(name) {
      const file = exportPreset(store.state(), name.trim() === "" ? "preset" : name.trim());
      deps.download(
        `horden-preset-${file.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`,
        JSON.stringify(file, null, 2),
      );
      say(
        `Exported ${Object.keys(file.values).length} changed values (${PRESET_SCHEMA} v${file.version}).`,
      );
      emit();
    },
    importPreset(text) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        say("That file is not JSON.");
        return;
      }
      const result = importPreset(parsed);
      if (!result.ok) {
        for (const e of result.errors.slice(0, 6)) say(`Import refused: ${e}`);
        return;
      }
      store.load(result.state);
      say(`Imported "${result.name}".`);
    },
  };

  return {
    tap,
    actions,
    store,
    getSnapshot() {
      snapshot ??= build();
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isOpen: () => open,
    testState() {
      const sim = handle?.sim;
      const enemies: { archetype: number; maxHealth: number; health: number }[] = [];
      let statused = 0;
      let windingUp = 0;
      if (sim !== undefined) {
        const enemy = sim.world.stores.byName.get("Enemy") as
          | { slots(): Iterable<number>; get(i: number): { archetypeId: number } | undefined }
          | undefined;
        const health = sim.world.stores.byName.get("Health") as
          { recordAt(i: number): { maxHealth: number; health: number } | undefined } | undefined;
        const statuses = sim.world.stores.byName.get(STATUS_EFFECTS_STORE) as
          StatusStore | undefined;
        const ai =
          (sim.world as Partial<EnemyAiHost>).enemyAi === undefined
            ? undefined
            : aiRecordsFor(sim.world as EnemyAiHost);
        for (const slot of enemy?.slots() ?? []) {
          const h = health?.recordAt(slot);
          if ((statuses?.get(slot)?.count ?? 0) > 0) statused += 1;
          if ((ai?.[slot]?.windupTicksLeft ?? 0) > 0) windingUp += 1;
          if (h !== undefined)
            enemies.push({
              archetype: baseArchetypeCode(enemy!.get(slot)!.archetypeId),
              maxHealth: h.maxHealth,
              health: h.health,
            });
        }
      }
      return {
        open,
        modified: modifiedReasons().length > 0,
        overrides: { ...store.state().values },
        enemies,
        // R-23.30: what lies on the ground, and how much of it a Lodestone has vacuumed.
        ground: {
          orbs: sim?.world.progression.orbs.length ?? 0,
          loot: sim?.world.loot.pickups.length ?? 0,
          vacuumed:
            (sim?.world.progression.orbs.filter((o) => o.magnetState === "vacuumed").length ?? 0) +
            (sim?.world.loot.pickups.filter((p) => p.magnetState === "vacuumed").length ?? 0),
          ledgerTotal:
            sim === undefined
              ? 0
              : sim.world.loot.ledger.gold +
                sim.world.loot.ledger.emberShards +
                sim.world.loot.ledger.aetherCores +
                sim.world.loot.ledger.items.length +
                sim.world.loot.ledger.mendingSigils,
          ledgerSigils: sim?.world.loot.ledger.mendingSigils ?? 0,
        },
        readout: {
          tick: sim?.world.tick ?? 0,
          enemies: enemies.length,
          live: sim !== undefined,
          statused,
          windingUp,
          beatClockS,
          heldPhaseS,
          render: {
            shakeImpulses: handle?.renderer.stats?.shakeImpulses ?? 0,
            eyeDistance: handle?.renderer.stats?.eyeDistance ?? 0,
            numbersLive: handle?.renderer.stats?.numbersLive ?? 0,
            numbersDrawn: handle?.renderer.stats?.numbersDrawn ?? 0,
            enemiesDrawn: handle?.renderer.stats?.enemiesDrawn ?? 0,
            arrowGlowing: handle?.renderer.stats?.arrowGlowing ?? 0,
            arrowGlow: handle?.renderer.stats?.arrowGlow ?? 0,
            bloomOn: handle?.renderer.post?.bloomOn ?? false,
          },
        },
      };
    },
    dispose() {
      listeners.clear();
      setRunModified(false);
      restoreDefaults();
    },
  };
}

/** Whether the host's store carries anything that changes the run. */
export function hostIsModified(host: AdminHost): boolean {
  return hasActiveOverrides(host.store.state()) || host.getSnapshot().modified;
}
