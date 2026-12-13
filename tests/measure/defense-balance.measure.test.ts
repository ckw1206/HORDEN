/**
 * `pnpm vitest run -c vitest.measure.config.ts tests/measure/defense-balance.measure.test.ts`
 *
 * Plays Vigil of Solenne with the bot under each spend policy over a seed range and prints the
 * clear rate, the round reached and the goddess's health at the end (D-682's balance gates).
 * `DEFENSE_SEEDS`, `DEFENSE_POLICIES` and `DEFENSE_CREATURE` narrow it.
 */

import { it } from "vitest";
import { loadContent } from "@/content/registry";
import { stepSimulation } from "@/sim";
import { DEFENSE } from "@/content/defense";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { midBuildFor } from "../harness/mid-build";
import { PlayBot, driveRun } from "../harness/play-bot";
import { DefenseBot, type SpendPolicy } from "../harness/defense-bot";

const SEEDS = Number(process.env["DEFENSE_SEEDS"] ?? 12);
const POLICIES = (
  process.env["DEFENSE_POLICIES"] ?? "none,spread,radiance,aegis,bounty,grace"
).split(",") as SpendPolicy[];
const CREATURE = process.env["DEFENSE_CREATURE"] ?? "emberling";
const BUILD = process.env["DEFENSE_BUILD"] ?? "mid";
const DIFFICULTY = (process.env["DEFENSE_DIFFICULTY"] ?? "Normal") as "Easy" | "Normal" | "Hard";
const MAX_TICKS = 60 * 60 * 60;

it("measures the defense gates", () => {
  const content = loadRunContent();
  void loadContent;
  for (const policy of POLICIES) {
    let wins = 0;
    let sumRound = 0;
    let lowHpWins = 0;
    const rounds: number[] = [];
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const sim = createRunSim(
        { runSeed: seed * 7919, mode: "defense", creatureId: CREATURE, difficulty: DIFFICULTY },
        content,
        undefined,
        BUILD === "mid" ? midBuildFor(CREATURE) : {},
      );
      const bot = new PlayBot(sim, content, "normal");
      const spender = new DefenseBot(sim, policy);
      let lastCleared = 0;
      driveRun(
        sim,
        bot,
        (f) => {
          spender.act();
          const input = spender.steer(f);
          // DEFENSE_IDLE=1: nobody plays, so only the goddess fights (a spend policy still buys).
          stepSimulation(
            sim,
            1,
            process.env["DEFENSE_IDLE"] === "1"
              ? { ...input, move: { x: 0, y: 0 }, buttons: 0, pressed: 0 }
              : input,
          );
        },
        {
          maxTicks: MAX_TICKS,
          onTick: () => {
            const dd = sim.defense!;
            if (process.env["DEFENSE_TRACE"] === "2" && dd.roundsCleared !== lastCleared) {
              lastCleared = dd.roundsCleared;
              console.log(
                `  r${dd.roundsCleared} cleared t=${(sim.world.tick / 60).toFixed(0)}s hp=${(dd.lastClearHpFraction * 100).toFixed(0)}% dev=${dd.devotion.toFixed(0)} kills=${dd.killsSeen} heroDown=${dd.heroDeaths}`,
              );
            }
            return false;
          },
        },
      );
      const d = sim.defense!;
      const won = sim.world.run.outcome === "won" || d.pendingEnd === "won";
      const reached = d.roundsCleared;
      if (won) {
        wins += 1;
        if (d.lastClearHpFraction < 0.5) lowHpWins += 1;
      }
      sumRound += reached;
      rounds.push(reached);
      if (process.env["DEFENSE_TRACE"] !== undefined) {
        console.log(
          `seed=${seed} end=round${d.round} ${d.phase} hp=${d.goddessHp.toFixed(0)}/${d.goddessMaxHp} ` +
            `dev=${d.devotion.toFixed(0)} spent=${d.devotionSpent} tiers=${d.tiers.join("")} ` +
            `heroDeaths=${d.heroDeaths} taken=${d.damageTaken.toFixed(0)} tick=${sim.world.tick}`,
        );
      }
    }
    console.log(
      `policy=${policy} creature=${CREATURE} wins=${wins}/${SEEDS} (${(wins / SEEDS).toFixed(2)}) ` +
        `meanRounds=${(sumRound / SEEDS).toFixed(1)}/${DEFENSE.rounds} lowHpWins=${lowHpWins} rounds=[${rounds.join(",")}]`,
    );
  }
}, 14_400_000);
