/**
 * `tests/harness/defense-bot` — a naive spender for Vigil of Solenne gates (D-682).
 *
 * It sits beside {@link PlayBot}, which moves the hero and answers level-ups; this class only issues
 * the altar's commands, a pure function of the run state (no clock, no randomness).
 */

import { BRANCHES, type BranchId } from "@/content/defense";
import type { InputFrame } from "@/core/input";
import type { Sim } from "@/sim";

/** How far from the goddess the bot strays before it walks back, metres. */
const LEASH_M = 12;
import { applyDefenseCommand, buyRefusal, kindlingRefusal } from "@/sim/defense/commands";
import { LANES, anchorX, anchorZ, brazierLit, brazierX, brazierZ } from "@/sim/defense/field";

/** `none`, `spread`, one branch, or branches joined by `+` (`bounty+radiance`). */
export type SpendPolicy = string;

export class DefenseBot {
  readonly #policy: SpendPolicy;
  constructor(
    private readonly sim: Sim,
    policy: SpendPolicy,
  ) {
    this.#policy = policy;
  }

  /**
   * A defender stays near the goddess: past the leash the frame's move is replaced by a walk
   * back to her. The aim and buttons are the play bot's own.
   */
  steer(frame: InputFrame): InputFrame {
    const s = this.sim.defense;
    if (s === undefined) return frame;
    const run = this.sim.world.progression;
    let tx = s.gx;
    let tz = s.gz;
    let hold = LEASH_M;
    // Objectives: seal Eclipse anchors first, then fetch offerings and light braziers while she is healthy.
    if (process.env["DEFENSE_OBJECTIVES"] !== "0") {
      const healthy = s.goddessHp / s.goddessMaxHp > 0.55;
      let best = Infinity;
      const consider = (x: number, z: number, radius: number): void => {
        const d2 = (x - run.playerX) ** 2 + (z - run.playerZ) ** 2;
        if (d2 < best) {
          best = d2;
          tx = x;
          tz = z;
          hold = radius;
        }
      };
      if (s.anchorsLeft > 0) {
        for (let lane = 0; lane < LANES; lane += 1) {
          if (s.anchorHold[lane]! > 0) consider(anchorX(s, lane), anchorZ(s, lane), 1);
        }
      } else if (s.carried <= 0 && healthyEnough(s, healthy)) {
        for (let i = 0; i < s.offerValue.length; i += 1) consider(s.offerX[i]!, s.offerZ[i]!, 0.5);
        if (best === Infinity && s.phase === "ASSAULT" && healthy) {
          for (let lane = 0; lane < LANES; lane += 1) {
            if (!brazierLit(s, lane, this.sim.world.tick))
              consider(brazierX(s, lane), brazierZ(s, lane), 1);
          }
        }
        if (best === Infinity) {
          tx = s.gx;
          tz = s.gz;
          hold = LEASH_M;
        }
      }
    }
    const dx = tx - run.playerX;
    const dz = tz - run.playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist <= hold) return frame;
    const mx = dx / dist;
    const mz = dz / dist;
    const sin = Math.sin(frame.aimYaw);
    const cos = Math.cos(frame.aimYaw);
    return { ...frame, move: { x: -cos * mx + sin * mz, y: sin * mx + cos * mz } };
  }

  /** Spend what the policy allows; call once per tick before stepping. */
  act(): void {
    const s = this.sim.defense;
    if (s === undefined || this.#policy === "none") return;
    if (s.vowOffer.length > 0) applyDefenseCommand(s, { kind: "vow", index: -1 });
    if (s.phase === "KINDLE") applyDefenseCommand(s, { kind: "kindle", endless: false });
    if (s.goddessHp / s.goddessMaxHp < 0.5 && kindlingRefusal(s) === null) {
      applyDefenseCommand(s, { kind: "kindling" });
    }
    if (s.phase !== "PREP") return;
    let bought = true;
    while (bought) {
      bought = false;
      const order: readonly BranchId[] =
        this.#policy === "spread" ? BRANCHES : (this.#policy.split("+") as BranchId[]);
      let pick: BranchId | null = null;
      let best = Infinity;
      for (const b of order) {
        if (buyRefusal(s, b) !== null) continue;
        const tier = s.tiers[BRANCHES.indexOf(b)] ?? 0;
        if (tier < best) {
          best = tier;
          pick = b;
        }
      }
      if (pick !== null) bought = applyDefenseCommand(s, { kind: "buy", branch: pick }) === null;
    }
    // Everything affordable is bought: do not idle through the rest of the prep.
    if (s.phaseTicks > 30) applyDefenseCommand(s, { kind: "skipPrep" });
  }
}

/** The bot leaves her only when she is healthy or the round is not yet fought. */
function healthyEnough(s: { phase: string }, healthy: boolean): boolean {
  return s.phase === "PREP" || healthy;
}
