/**
 * `app/dev/feel-harness` — the §11.3 feel-check harness's driver and mount
 * (`15` §11.3.1/§11.3.2, `D-11`). L6, the composition root.
 *
 * **Why the driver is L6 and not L4.** `15` §11.3.3 scopes the harness's
 * *rendering* to `src/render/harness/**` (L4). But the harness must also **build a
 * sim and drive it** (`15` §11.3.2 point 2: it drives `stepSimulation` exactly as
 * M1's dev controls do), and that means seeding component stores and enqueuing
 * damage through the sim's own queues — reaching `sim/combat` and `sim/ecs`
 * internals, which `10` §6.1's IR-4 forbids `render` from importing (`render`
 * reads sim only through `sim/index`). M1's dev controls solve the same problem by
 * living at `src/app/dev/**`, where every layer is importable (IR-6). This file
 * follows that precedent: the pure render/mapping modules stay at L4, and the
 * sim-driving composition lives here.
 *
 * **What it drives.** The real sim, through `stepSimulation`. The damage lab is a
 * **seeded setup** (`15` §3.2's fixture rule): it gives fixture target entities a
 * `Health` row and a `Transform`/`RenderReference` row, then enqueues real
 * `DamageInstance`s through `world.queues.damage` — the sim's own damage path,
 * which `DamageSystem` (`02` §5.3 row 10) drains. Every number and flash the lab
 * shows comes from a real `DamageDealt` the `DamageSystem` published.
 */

import { createSim, publishRenderSnapshot, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { createDamageInstance, HealthStore, TransformStore } from "@/sim/combat";
import { SoAStore } from "@/sim/ecs";
import { allocHandle } from "@/core/ecs";
import type { AbilityDefId } from "@/core/ids";
import { createRngStreams } from "@/core/rng";
import { buildContentRegistry } from "@/content/registry";
import type { EventSink } from "@/core/contracts";
import type { EventKind, GameEvent } from "@/core/events";
import type { InputFrame } from "@/core/input";
import type { SimClock } from "@/core/time";
import {
  buildDamageLabFrame,
  decayFlashWindow,
  HIT_FLASH_S,
  watchDamageFeedback,
  HARNESS_MARKER,
  buildAllowsHarness,
  urlRequestsHarness,
  createLabRenderer,
  type LabKind,
  type LabRenderer,
} from "@/render/harness";
import { buildFightLab, type FightCounters, type FightLab } from "./fight-lab";

/** The neutral frame the lab latches — it owns no input rules (`15` §11.3.2). */
export const LAB_NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/**
 * The lab a `?lab=` value names, or `undefined` for a value no lab claims.
 *
 * A **total lookup that reports failure** rather than a fallback to `damage`: the
 * defect this replaces was a `--lab`-shaped argument silently defaulting, which
 * turned a typo into a green exit code and the wrong milestone's artifact
 * (`docs/plans/M4-GATE-INPUT-playtest-harness-gap.md` §3). A page asked for an
 * unknown lab now mounts nothing and says so, and the driver that launched it
 * exits non-zero.
 */
export function labKindFrom(search: URLSearchParams): LabKind | undefined {
  const value = search.get("lab");
  if (value === "damage" || value === "status" || value === "fight" || value === "stress") {
    return value;
  }
  return undefined;
}

/** One fixture target the lab places: a slot index and its world position. */
interface LabTarget {
  readonly index: number;
  readonly x: number;
  readonly z: number;
  readonly tint: number;
}

/** The fixture targets the damage lab places, at fixed positions (a seeded setup). */
const DAMAGE_LAB_TARGETS: readonly LabTarget[] = [
  { index: 10, x: -3, z: 0, tint: 1 },
  { index: 11, x: 0, z: 0, tint: 3 },
  { index: 12, x: 3, z: 0, tint: 4 },
];

/** The status lab places the same targets, tinted as the Shock/yellow palette lane. */
const STATUS_LAB_TARGETS: readonly LabTarget[] = [
  { index: 10, x: -3, z: 0, tint: 4 },
  { index: 11, x: 0, z: 0, tint: 4 },
  { index: 12, x: 3, z: 0, tint: 4 },
];

/** The manual clock the lab injects (R-14.12); whole ticks leave accumulator 0. */
function createLabClock(): SimClock {
  return { tick: 0, accumulator: 0 };
}

/** The lab world's default run seed and content version (`lab-tapes` owns these). */
export const LAB_RUN_SEED = 0x5eed0002;
export const LAB_CONTENT_VERSION = "feel-harness-m2";

/** An optional override so a replayed tape can name its own seed/content version. */
export interface LabSimOptions {
  readonly runSeed?: number;
  readonly contentVersion?: string;
}

/**
 * Build the lab sim: a real `createSim` whose `Transform` and `RenderReference`
 * stores the lab seeds from its fixture targets. The `Health` store is the sim's
 * own (`createSim` builds it), so damage the lab drives reaches the same store the
 * systems and the hash use. The seed and content version default to the lab
 * tape's (`lab-tapes`); a caller replaying a tape passes them explicitly so the
 * recording is reproducible from the tape's own fields (`15` §11.5).
 *
 * Narrowed to the two **tape-driven** M2 kinds. M4's `fight`/`stress` scenes are
 * built by `fight-lab.ts` from the real spawned director, not from a fixture
 * target list, so passing one here would build the wrong world — the type makes
 * that a compile error rather than a silently-mismatched artifact.
 */
export function buildLabSim(
  lab: Extract<LabKind, "damage" | "status">,
  options: LabSimOptions = {},
): { sim: Sim; drain: () => GameEvent[] } {
  const events: GameEvent[] = [];
  const sink: EventSink = {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      events.push(event);
    },
  };
  const deps: SimDeps = {
    rng: { create: (runSeed: number) => createRngStreams(runSeed) },
    clock: createLabClock(),
    content: buildContentRegistry({
      contentVersion: options.contentVersion ?? LAB_CONTENT_VERSION,
      stores: {},
    }),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "lab_dummy",
      runSeed: options.runSeed ?? LAB_RUN_SEED,
      metaStats: {},
    },
  };
  const sim = createSim(deps);

  const targets = lab === "status" ? STATUS_LAB_TARGETS : DAMAGE_LAB_TARGETS;
  seedTargets(sim, targets);

  return {
    sim,
    drain: (): GameEvent[] => {
      const drained = events.slice();
      events.length = 0;
      return drained;
    },
  };
}

/**
 * The lab seeds its fixture targets into **the world's own `Transform` store**.
 *
 * **This used to be a private `LabTransformStore` class, and removing it is a
 * fix for two defects at once (`task-15` Seam 1).**
 *
 * *Defect 1 — a second owner of a shared artifact (`AGENTS.md` §1).* The class
 * duplicated `02` §4.4's `Transform` row with its own column list (`x, y, z,
 * rotY, prevX, prevZ`) and its own derived `pos` vector, so the lab and
 * production each held a rival declaration of the same store's shape. Two
 * definitions of one artifact is the class this milestone exists to close; the
 * owner wins and consumers conform.
 *
 * *Defect 2 — a live integration break.* The shim existed only because
 * `HASHED_FIELDS.Transform` named `"pos"`, a 3-vector a flat `SoAStore` cannot
 * present; the class derived it so `stateHash` would not throw. Seam 1 replaced
 * that manifest entry with the real flat columns (`x`, `y`, `z`, `rotY`), so the
 * derivation became obsolete — and the shim then broke the M2 labs, because
 * `sim/spawn/spawn-drain` now calls `place()` on the world's `Transform` store and
 * the shim had no such method. Measured: `pnpm run test:browser` failed both
 * `m2-feel-harness.spec.ts` labs with `transformStore.place is not a function`.
 *
 * **So the fixture writes through the production store**, which is strictly
 * better for the labs' own claim: their `R-16.5` hashes now fold the *real*
 * store rather than a lab-local look-alike. `place()` maintains the `R-2.12`
 * interpolation buffer, which is what the store's own contract requires.
 */

/**
 * Seed the lab's fixture targets into the sim's stores: a `Health` record (so the
 * pipeline and health system act on them), a `Transform` row (position) and a
 * `RenderReference` row (tint). A **seeded setup**, the same class of fixture
 * `15` §3.2 permits ("spawning a specific elite by fixture is legal"), not a
 * rule-skipping cheat.
 */
function seedTargets(sim: Sim, targets: readonly LabTarget[]): void {
  const stores = sim.world.stores.byName as Map<string, unknown>;
  const health = stores.get("Health") as HealthStore;

  // The world's own `Transform` store (`task-15` Seam 1) — not a lab-local
  // look-alike. `place()` is the store's declared write path: it sets `x`/`z`/
  // `rotY` and maintains the `R-2.12` interpolation buffer in the same call,
  // which is exactly what a seeded fixture position needs.
  const transform = stores.get("Transform") as TransformStore;
  const renderRef = new SoAStore(["meshKind", "tint"]);

  for (const target of targets) {
    const handle = allocHandle(target.index, 0);
    const record = health.recordFor(handle);
    // R-7.1: a fixture target starts at full health, so a hit is read as a hit.
    record.maxHealth = 100;
    record.health = 100;
    transform.place(target.index, { x: target.x, z: target.z }, 0);
    renderRef.set(target.index, { meshKind: 1, tint: target.tint });
  }

  // `Transform` is NOT re-set here: the world already owns the real store, and
  // overwriting it with a lab-local one is what broke the M2 labs once the drain
  // began calling `place()` on it. Only `RenderReference` is lab-local, because
  // no production module builds it yet.
  stores.set("RenderReference", renderRef);
}

/**
 * Drive one damage hit onto a fixture target through the sim's own damage queue
 * (`world.queues.damage`), then advance one tick so `DamageSystem` processes it.
 * Not a shortcut: `DamageSystem` drains exactly this queue, and the `DamageDealt`
 * it publishes is the real event (`R-6.12`).
 */
export function driveHit(sim: Sim, targetIndex: number, amount: number, wasCrit: boolean): void {
  const instance = createDamageInstance();
  instance.sourceHandle = allocHandle(1, 0);
  instance.targetHandle = allocHandle(targetIndex, 0);
  // R-6.12: the pipeline publishes `DamageDealt` only for an ability-sourced hit,
  // so the lab's hits carry a fixture ability id; a hit with no ability is a
  // hazard tick (R-2.6) and publishes nothing.
  instance.abilityId = "lab_hit" as AbilityDefId;
  instance.element = "Physical";
  instance.baseDamage = amount;
  instance.pctPool = 1;
  instance.critChance = wasCrit ? 1 : 0;
  instance.critMultiplier = 1;
  instance.critEligible = wasCrit;
  instance.tick = sim.world.tick;
  instance.seq = sim.world.queues.damage.length;
  sim.world.queues.damage.enqueue(instance);
  stepSimulation(sim, 1, LAB_NEUTRAL_INPUT);
}

/**
 * The live M4 fight scene, or `null` when an M2 lab is mounted.
 *
 * A module-local rather than a `window` global: the page publishes
 * `window.__feelFightCounters` as the read-only accessor, and the scene itself
 * never leaves this module (`15` §11.3.2 point 2 — the harness is not a gameplay
 * path, so nothing outside it may mutate the scene).
 */
let liveFight: FightLab | null = null;

/**
 * The entity/pool counts `13` §11.1 names for the mounted M4 scene, as the
 * `pnpm feel` driver reads them (`15` §1698's `M4-caps.json`).
 *
 * Throws when no M4 scene is mounted, rather than returning zeros: a JSON full of
 * zeroes looks exactly like a real artifact taken at zero load, which is the
 * "fake evidence" shape `AGENTS.md` §5/§6 forbid. A driver that asked for counters
 * on the wrong lab fails loudly instead.
 */
export function readFightCounters(): FightCounters {
  if (liveFight === null) {
    throw new Error(
      "feel: no fight/stress scene is mounted — __feelFightCounters is only published by the M4 labs",
    );
  }
  return liveFight.counters();
}

/**
 * Mount the feel-check harness when both gates pass; otherwise do nothing.
 * Returns `true` when the harness mounted, so a caller (or a test) can assert the
 * gate's decision without inspecting the DOM (`AGENTS.md` §6: both directions).
 */
export function mountFeelHarness(
  root: HTMLElement,
  isDev: boolean | undefined,
  search: URLSearchParams,
): boolean {
  if (!buildAllowsHarness(isDev) || !urlRequestsHarness(search)) return false;

  const lab = labKindFrom(search);
  // An unknown `?lab=` mounts nothing rather than falling back to `damage`: the
  // silent fallback is the defect that made `pnpm feel --fight` produce an M2
  // artifact under a green exit code (M4-GATE-INPUT §3).
  if (lab === undefined) return false;
  const doc = root.ownerDocument;

  const surface = doc.createElement("div");
  surface.className = HARNESS_MARKER;
  surface.setAttribute("data-harness-marker", HARNESS_MARKER);
  root.appendChild(surface);

  const label = doc.createElement("div");
  label.className = `${HARNESS_MARKER}__label`;
  label.textContent = `prototype art — §11.3 feel-check harness (${lab} lab)`;
  surface.appendChild(label);

  const numberLayer = doc.createElement("div");
  numberLayer.className = `${HARNESS_MARKER}__numbers`;
  surface.appendChild(numberLayer);

  const renderer: LabRenderer = createLabRenderer(surface, numberLayer);

  // The M4 labs drive the real director and the real archetypes; M2's two drive
  // the fixture-target damage lab. Both render through the same `LabRenderer`, so
  // the M4 scene is not a second renderer (`15` §11.3.2 point 1).
  //
  // The two branches are written as an explicit `if/else` on the narrowed kind
  // rather than as a `buildFightLab(lab) ?? buildLabSim(lab)` fallback: a fallback
  // would let a new `LabKind` member silently take the M2 path, which is the
  // silent-fallback defect this task exists to close. Here the compiler proves
  // each branch's argument type, so adding a fifth kind is a compile error at
  // exactly this spot.
  let fight: FightLab | null = null;
  let labSim: { sim: Sim; drain: () => GameEvent[] };
  if (lab === "fight" || lab === "stress") {
    fight = buildFightLab(lab);
    labSim = fight;
  } else {
    labSim = buildLabSim(lab);
  }
  const { sim, drain } = labSim;
  // The live M4 scene, held so `readFightCounters` can hand the driver the same
  // run's numbers. `null` for M2's labs, which publish their own observation hook.
  liveFight = fight;

  let feedback = new Map<number, number>();
  let frameHandle: number | null = null;
  let hitCounter = 0;

  const renderOnce = (): void => {
    const events = drain();
    feedback = watchDamageFeedback(events, feedback);
    const snapshot = publishRenderSnapshot(sim, 0);
    renderer.draw(buildDamageLabFrame(snapshot, events, { flashUntil: feedback }, HIT_FLASH_S));
  };

  const loop = (): void => {
    hitCounter += 1;
    if (fight !== null) {
      // The M4 scene advances the real sim by one tick per frame; the director
      // decides every spawn, and at the cap it defers (`R-11.14`, `R-18.4`).
      fight.advance(1);
    } else {
      // A steady stream of lab hits so both feedback channels stay observable.
      const target = DAMAGE_LAB_TARGETS[hitCounter % DAMAGE_LAB_TARGETS.length]!;
      driveHit(sim, target.index, hitCounter % 5 === 0 ? 24 : 9, hitCounter % 5 === 0);
    }
    renderOnce();
    // Decay the flash window by one rendered frame, floored at zero (09 §7.3).
    feedback = decayFlashWindow(feedback, HIT_FLASH_S);
    frameHandle = requestAnimationFrame(loop);
  };

  renderOnce();
  frameHandle = requestAnimationFrame(loop);

  (surface as { __dispose?: () => void }).__dispose = (): void => {
    if (frameHandle !== null) cancelAnimationFrame(frameHandle);
    renderer.dispose();
  };

  // A vacuity control for the pixel-derived browser assertion (`14` §15.2,
  // `AGENTS.md` §6). It cancels the loop and draws one empty frame, so the
  // canvas becomes a single flat clear colour — the metric the assertion reads
  // collapses to one colour and zero non-background pixels. A test that drives
  // it and still passes the normal thresholds would be the vacuous check this
  // exists to rule out.
  (surface as { __renderEmpty?: () => void }).__renderEmpty = (): void => {
    if (frameHandle !== null) {
      cancelAnimationFrame(frameHandle);
      frameHandle = null;
    }
    renderer.draw({ quads: [], numbers: [] });
  };

  return true;
}
