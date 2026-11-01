/**
 * `app/dev/lab-tapes` — the committed input tapes each §11.3 feel lab replays
 * (`15` §11.5's M2 rows; `14` §15.5's "JSON half … tape id, seed, `14` checkpoint
 * hashes"). L6, alongside the harness that drives the sim.
 *
 * **Why a tape, and why it is committed.** `15` §11.5 names a `.json` beside each
 * M2 capture and says it "is what makes the capture reproducible". A recording
 * that names numbers nobody can re-derive is the same defect one layer in, so
 * each lab replays an explicit, ordered tape whose identifier is recorded. The
 * same tape is committed as a data fixture under `tests/fixtures/replays/`
 * (`M2-<lab>-lab.tape.json`), so the id names a real, re-runnable artifact and
 * `tests/unit/app/lab-tape-fixture.test.ts` fails if the two drift apart.
 *
 * **The tape is a script, not an `InputFrame` tape.** M2's labs drive the sim
 * through its own damage queue and status container rather than through player
 * input (there is no spawn system or director yet, `15` §5 M2). The script is the
 * ordered sequence of those sim-facing steps; `recordLabRun` replays it against a
 * freshly built lab world and takes the real `R-16.5` state hash at each
 * checkpoint (`14` line 979's every-60-ticks default).
 *
 * **Determinism (`AGENTS.md` §4).** Every value here is a literal: no clock, no
 * unseeded RNG, no iteration-order dependence. Two runs from one tape hash
 * identically, and the recording test asserts it.
 */

import type { EffectKind } from "@/content/keys";
import type { LabKind } from "@/render/harness";

/** One scripted damage hit the damage lab drives through `world.queues.damage`. */
export interface DamageHitStep {
  /** The fixture target slot the hit lands on. */
  readonly targetIndex: number;
  /** The hit's `R-6.1` base damage. */
  readonly amount: number;
  /** Whether the step-0 instance is a crit. */
  readonly crit: boolean;
  /** The shield granted to the target before the hit, so `R-7.3` is visible. */
  readonly shield: number;
}

/** One status kind the status lab applies through the sim's own container. */
export interface StatusApplyStep {
  /** The fixture target slot the container is attached to. */
  readonly ownerIndex: number;
  /** The kinds applied and how many times each (`R-8.4` stacking). */
  readonly applications: readonly { readonly kind: EffectKind; readonly count: number }[];
  /** How many container ticks the tape advances after applying (`R-8.5`). */
  readonly ticks: number;
}

/** A committed lab tape: its id, the world it builds, and the steps it replays. */
export interface LabTape {
  /** The identifier recorded in the evidence JSON — the fixture's stem. */
  readonly tapeId: string;
  /** The `runSeed` the lab world is created with (`R-16.1`). */
  readonly runSeed: number;
  /** The content version folded into the hash seed (`R-16.8`). */
  readonly contentVersion: string;
  /**
   * How many extra whole ticks to advance through `stepSimulation` after the
   * scripted steps, so the recording spans at least one 60-tick checkpoint
   * (`14` line 979). A real sim step: the registered systems run, the world's
   * tick advances and the hash evolves.
   */
  readonly warmupTicks: number;
  /**
   * The damage hits the tape drives, in order. A separate array rather than a
   * `kind`-discriminated union: the repo's NS-1 check (`tests/architecture/no-switch`)
   * bans a branch on a `.kind` discriminator outside its registry, and the tape's
   * two step shapes have nothing in common to branch on.
   */
  readonly hits: readonly DamageHitStep[];
  /** The status applications the tape makes, in order (see `hits`). */
  readonly statuses: readonly StatusApplyStep[];
}

/**
 * The damage lab's tape: one shielded `R-6.13` hit on the target at `x = -3`,
 * then a warm-up window long enough for two 60-tick checkpoints. The numbers
 * match `lab-observation`'s scripted tape exactly, so the observation and the
 * recording describe one run.
 */
export const DAMAGE_LAB_TAPE: LabTape = {
  tapeId: "M2-damage-lab",
  runSeed: 0x5eed0002,
  contentVersion: "feel-harness-m2",
  warmupTicks: 120,
  hits: [{ targetIndex: 10, amount: 12, crit: false, shield: 30 }],
  statuses: [],
};

/**
 * The status lab's tape: Burn ×2, Shock ×3 and Poison ×2 through the sim's own
 * container (`R-8.4`), 65 container ticks so Burn's 30-tick and Poison's 60-tick
 * `R-8.5` periodic ticks both fire — which is what makes a misattributed kind
 * visible — then a warm-up window for the checkpoints.
 */
export const STATUS_LAB_TAPE: LabTape = {
  tapeId: "M2-status-lab",
  runSeed: 0x5eed0002,
  contentVersion: "feel-harness-m2",
  warmupTicks: 120,
  hits: [],
  statuses: [
    {
      ownerIndex: 10,
      applications: [
        { kind: "Burn", count: 2 },
        { kind: "Shock", count: 3 },
        { kind: "Poison", count: 2 },
      ],
      ticks: 65,
    },
  ],
};

/**
 * The committed tape for an M2 lab kind.
 *
 * Narrowed to the two kinds that **have** a committed tape. M4's `fight`/`stress`
 * scenes are driven by `app/dev/fight-lab` through the real director and have no
 * tape of this shape, and the type says so rather than letting them fall through
 * to `damage` — the silent-fallback shape `M4-GATE-INPUT` §3 records. A caller
 * with a widened `LabKind` must narrow before calling, and the compiler enforces
 * it (`AGENTS.md` §6: the honest failure is a compile error, not a wrong artifact).
 */
export function labTapeFor(lab: Extract<LabKind, "damage" | "status">): LabTape {
  return lab === "status" ? STATUS_LAB_TAPE : DAMAGE_LAB_TAPE;
}
