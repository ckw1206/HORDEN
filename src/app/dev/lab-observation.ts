/**
 * `app/dev/lab-observation` — the headless observation half of the §11.3
 * feel-check harness (`15` §11.3, `14` §15.2). L6, the composition root, because
 * it reaches `sim/combat` past the `sim/index` surface exactly as
 * `feel-harness.ts` does (see that file's header for why).
 *
 * **What it is.** A pure function that builds a real lab sim, runs a **scripted
 * tape** against it through the sim's own queues and containers, and returns the
 * lab's **measured numbers** as plain, serialisable data. It owns no rendering
 * and no rule: it prints what the sim produced.
 *
 * **Why it exists.** Defect 1 of the T30 review: `pnpm feel` launched a blocking
 * dev server, so the labs could not exit 0 and could not be evidence a reader
 * re-runs. The numbers a feel-check exists to show must be *printed*, and they
 * must come from the real sim, not a hand-written summary. The browser mount
 * (`feel-harness.ts`) renders the same sim; this module is the non-DOM path that
 * `pnpm feel` prints and exits 0 on.
 *
 * **Scripted tape, not a fixture shortcut.** Every value here comes from the
 * sim's own damage queue (`world.queues.damage`) and its own `StatusContainer`
 * (`applyStatus`/`tick`/`advanceAndExpire`, the same calls `StatusEffectSystem`
 * makes). Nothing is seeded past the fixture targets the lab places, which
 * `15` §3.2 permits.
 */

import { publishRenderSnapshot } from "@/sim";
import { allocHandle } from "@/core/ecs";
import type { EffectKind } from "@/content/keys";
import type { StatusSource, StatusStore, StatusWorldHooks } from "@/sim/combat";
import {
  HIT_FLASH_S,
  buildDamageLabFrame,
  isDamageDealt,
  watchDamageFeedback,
} from "@/render/harness";
import { buildLabSim, driveHit } from "./feel-harness";

/** The stacking a status lab reports for one kind (`R-8.4`). */
export interface LabStackObservation {
  readonly kind: EffectKind;
  /** Applications sent to the container in this run. */
  readonly applied: number;
  /** Live instances after the run — the kind's `R-8.4` stack count. */
  readonly stacks: number;
}

/** One periodic tick the status lab observed (`R-8.5`). */
export interface LabPeriodicTick {
  readonly kind: EffectKind;
  readonly tick: number;
  /** Who received it — the container's owner (`R-8.5`; T29's fix, finding 92-1). */
  readonly targetIndex: number;
  /** Damage the tick dealt. */
  readonly amount: number;
}

/** The damage lab's measured numbers (`R-6.13`). */
export interface DamageLabObservation {
  readonly kind: "damage";
  /** How the hit was formed (the `R-6.1` step-0 instance). */
  readonly crit: boolean;
  readonly element: string;
  readonly baseDamage: number;
  /** The target's shield, set before the hit so `R-7.3` absorption runs. */
  readonly shieldBefore: number;
  readonly shieldAfter: number;
  readonly healthBefore: number;
  readonly healthAfter: number;
  /** The `DamageDealt` the pipeline published, or `null` if none was. */
  readonly dealtAmount: number | null;
  readonly dealtOverkill: number | null;
  /** Draw rows the frame builder produced from the snapshot and the events. */
  readonly quads: number;
  readonly damageNumbers: number;
  /** Whether any quad carried a non-zero hit flash (`09` §7.3). */
  readonly flashedQuads: number;
}

/** The status lab's measured numbers (`R-8.4`, `R-8.5`). */
export interface StatusLabObservation {
  readonly kind: "status";
  readonly stacks: readonly LabStackObservation[];
  /** Remaining ticks per live instance, in `R-8.1` creation order. */
  readonly remainingTicks: readonly {
    readonly kind: EffectKind;
    readonly remainingTicks: number;
  }[];
  /** Every periodic tick observed, with its receiver. */
  readonly periodicTicks: readonly LabPeriodicTick[];
}

export type LabObservation = DamageLabObservation | StatusLabObservation;

/** The fixture target the damage tape hits, at `x = -3` (`feel-harness`). */
const DAMAGE_TARGET_INDEX = 10;
/** The hit the damage tape drives: 12 base, no crit. */
const DAMAGE_TAPE_AMOUNT = 12;
/** The shield the damage tape grants first, so `R-7.3` absorption is visible. */
const DAMAGE_TAPE_SHIELD = 30;

/** A health store slice narrow enough to read without importing the class. */
interface HealthSlice {
  recordFor(handle: number): { health: number; shield: number; shieldMax: number };
}

/**
 * The damage tape: one real hit on a shielded fixture target, so the printed
 * numbers exercise `R-6.13`'s sub-stages and the `R-7.3` shield absorption that
 * runs after `5b`. The step-0 inputs and the health/shield before→after are
 * returned beside the output so a reader can check the pipeline at a glance.
 */
function runDamageTape(): DamageLabObservation {
  const { sim, drain } = buildLabSim("damage");
  const health = sim.world.stores.byName.get("Health") as unknown as HealthSlice;
  const record = health.recordFor(DAMAGE_TARGET_INDEX);
  record.shield = DAMAGE_TAPE_SHIELD;
  record.shieldMax = DAMAGE_TAPE_SHIELD;

  const shieldBefore = record.shield;
  const healthBefore = record.health;
  driveHit(sim, DAMAGE_TARGET_INDEX, DAMAGE_TAPE_AMOUNT, false);
  const events = drain();
  const shieldAfter = record.shield;
  const healthAfter = record.health;

  // `isDamageDealt` is the sanctioned structural narrowing (NS-1: never branch
  // on an event's `.kind` discriminator outside the registry that owns it).
  const dealt = events.find(isDamageDealt);
  const feedback = watchDamageFeedback(events, new Map());
  const frame = buildDamageLabFrame(
    publishRenderSnapshot(sim, 0),
    events,
    { flashUntil: feedback },
    HIT_FLASH_S,
  );

  return {
    kind: "damage",
    crit: false,
    element: "Physical",
    baseDamage: DAMAGE_TAPE_AMOUNT,
    shieldBefore,
    shieldAfter,
    healthBefore,
    healthAfter,
    dealtAmount: dealt === undefined ? null : dealt.amount,
    dealtOverkill: dealt === undefined ? null : dealt.overkill,
    quads: frame.quads.length,
    damageNumbers: frame.numbers.length,
    flashedQuads: frame.quads.filter((q) => q.flash > 0).length,
  };
}

/** The status kinds the lab stacks, and how many applications each receives. */
const STATUS_TAPE: readonly { readonly kind: EffectKind; readonly applications: number }[] = [
  { kind: "Burn", applications: 2 },
  { kind: "Shock", applications: 3 },
  { kind: "Poison", applications: 2 },
];

/**
 * How many ticks the status tape advances. Burn's tick interval is 30 ticks
 * (`burn.ts`) and Poison's is 60 (`poison.ts`), so the tape must cross both for
 * each to fire at least once; 65 lets Burn fire twice and Poison once, which is
 * what makes a misattributed kind visible. Burn's 240-tick duration and Poison's
 * 360 keep the instances alive so the countdown is still observable.
 */
const STATUS_TAPE_TICKS = 65;

/** The owner the status container is attached to (a fixture target slot). */
const STATUS_OWNER_INDEX = 10;

/**
 * The status tape: apply several kinds through the sim's own container, advance
 * ticks so periodic kinds fire, and record the stacking (`R-8.4`), the
 * countdown and **who** each periodic tick landed on (`R-8.5`).
 */
function runStatusTape(): StatusLabObservation {
  const { sim } = buildLabSim("status");
  // Reach the world's own `StatusEffects` store through the public store map,
  // the same way `feel-harness.ts` seeds its fixture stores — a deep import into
  // `sim/systems/**` would be an IR violation (depcruise `no-deep-import-into-sim`).
  const store = (sim.world.stores.byName as Map<string, unknown>).get(
    "StatusEffects",
  ) as StatusStore;
  const container = store.containerFor(allocHandle(STATUS_OWNER_INDEX, 0));

  const received: LabPeriodicTick[] = [];
  let currentTick = 0;
  const hooks: StatusWorldHooks = {
    nearestEnemyWithin: () => null,
    // The tick's `kind` comes from the hook, which the container fills from the
    // due instance it actually ticked (`status.ts`). The lab does not infer the
    // kind from a loop variable — the T34 finding showed a shared `currentKind`
    // mislabelled every periodic tick as the last-applied kind.
    dealDamageTo: (target: number, amount: number, _element, _bypass, kind): void => {
      received.push({ kind, tick: currentTick, targetIndex: target, amount });
    },
  };

  for (const entry of STATUS_TAPE) {
    const source: StatusSource = {
      sourceHandle: null,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    };
    for (let i = 0; i < entry.applications; i += 1) {
      container.applyStatus(entry.kind, source);
    }
  }

  // Advance the tape's ticks: the container's own calls, not a bespoke loop, so
  // the periodic path under test is the sim's (`R-8.5`).
  for (let t = 1; t <= STATUS_TAPE_TICKS; t += 1) {
    currentTick = t;
    container.tick(t, hooks);
    container.advanceAndExpire(t, () => undefined);
  }

  return {
    kind: "status",
    stacks: STATUS_TAPE.map((entry) => ({
      kind: entry.kind,
      applied: entry.applications,
      stacks: container.countOf(entry.kind),
    })),
    remainingTicks: container.instances.map((inst) => ({
      kind: inst.kind,
      remainingTicks: inst.remainingTicks,
    })),
    periodicTicks: received,
  };
}

/**
 * Run the lab's scripted tape and return its measured observations. Pure with
 * respect to the outside world: no DOM, no WebGL, no console.
 */
export function buildLabObservation(lab: "damage"): DamageLabObservation;
export function buildLabObservation(lab: "status"): StatusLabObservation;
export function buildLabObservation(lab: "damage" | "status"): LabObservation;
export function buildLabObservation(lab: "damage" | "status"): LabObservation {
  return lab === "status" ? runStatusTape() : runDamageTape();
}
