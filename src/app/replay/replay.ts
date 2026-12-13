/**
 * `app/replay/replay` — replay a tape headlessly and report what the sim says (`17` §15.4,
 * D-653). L6, no DOM. The verifier worker calls this; the tests call it to prove a recorded run
 * and its replay agree. It is the only place the server's trust rests on: whatever the client
 * claims, the result comes from here.
 */

import { tapeToAltar } from "./altar-codec";
import type { ContentRegistry } from "@/content/registry";
import type { EventSink } from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { stepSimulation, type RunResult } from "@/sim";
import { stateHash } from "@/sim/hash";
import { createRunSim, loadRunContent } from "../run/create-run-sim";
import { createRunUiBridge } from "../run/run-ui-bridge";
import { TAPE_LIMITS, type RunTape } from "./tape-format";

export type ReplayStatus =
  /** The tape ended in `RUN_RESULTS`: `result` is the sim's own. */
  | "finished"
  /** The tape ended before the run did (a quit tab, a crash): nothing to rank. */
  | "incomplete";

export interface ReplayReport {
  readonly status: ReplayStatus;
  readonly result: RunResult | null;
  /** `R-16.5` hash at the last tick, 16 hex digits. */
  readonly finalHash: string;
  readonly ticks: number;
}

export class ReplayRefusedError extends Error {
  constructor(
    readonly reason: "content-version" | "setup" | "too-long",
    message: string,
  ) {
    super(message);
    this.name = "ReplayRefusedError";
  }
}

const DROP: EventSink = { emit: () => {} };

/** Replay `tape` against `content` (the shared page registry by default). */
export function replayTape(
  tape: RunTape,
  content: ContentRegistry = loadRunContent(),
  isCancelled: () => boolean = () => false,
): ReplayReport {
  const h = tape.header;
  if (h.contentVersion !== content.contentVersion) {
    throw new ReplayRefusedError(
      "content-version",
      `tape content ${h.contentVersion} is not ${content.contentVersion}`,
    );
  }
  if (tape.ticks > TAPE_LIMITS.maxTicks) throw new ReplayRefusedError("too-long", "run too long");
  let sim;
  try {
    sim = createRunSim(
      {
        mode: h.mode,
        creatureId: h.creatureId,
        difficulty: h.difficulty,
        ...(h.challengeId === undefined ? {} : { challengeId: h.challengeId }),
        ...(h.mapId === undefined ? {} : { mapId: h.mapId }),
        runSeed: h.runSeed,
        ...(h.playerCount === undefined ? {} : { playerCount: h.playerCount }),
      },
      content,
      DROP,
      {
        reduceMotion: h.reduceMotion,
        equippedGear: h.gear,
        allocatedNodes: h.nodes,
      },
    );
  } catch (error) {
    throw new ReplayRefusedError("setup", error instanceof Error ? error.message : "bad setup");
  }
  const bridge = createRunUiBridge({
    sim: () => sim,
    onResumed: () => {},
    restart: () => {},
  });
  const coFrames: InputFrame[] = [];
  let n = 0;
  for (const event of tape.events) {
    if ((n++ & 1023) === 0 && isCancelled()) break;
    if (event.op === "co") {
      coFrames[event.player - 1] = event.frame;
      continue;
    }
    if (event.op === "step") {
      stepSimulation(sim, event.dt, event.frame, coFrames);
      continue;
    }
    const cmd = event.cmd;
    switch (cmd.op) {
      case "select":
        bridge.selectUpgrade(cmd.upgradeDefId as UpgradeDefId, cmd.replaceSlot);
        break;
      case "skip":
        bridge.skipLevelUp();
        break;
      case "pause":
        bridge.pause();
        break;
      case "resume":
        bridge.resume();
        break;
      case "abandon":
        bridge.abandonRun();
        break;
      case "altar": {
        const altar = tapeToAltar(cmd.code, cmd.arg);
        if (altar !== null) bridge.defense?.(altar);
        break;
      }
    }
  }
  const finished = sim.world.run.phase === "RUN_RESULTS";
  return {
    status: finished ? "finished" : "incomplete",
    result: finished ? ((sim.terminationScratch.result as RunResult | null) ?? null) : null,
    finalHash: stateHash(sim.world).toString(16).padStart(16, "0"),
    ticks: sim.world.tick,
  };
}
