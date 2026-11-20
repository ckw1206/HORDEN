/**
 * `app/run/audio-sink`: R-31.8 (a world sound is placed from the drawn snapshot), R-31.11 (the
 * player's motion cues come from the snapshot's player), R-31.13 (queue, drop when full).
 */
import { describe, expect, it } from "vitest";
import { createRunAudio, type AudioEngine } from "@/app/run";
import type { RenderSnapshot } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import { createLocomotion, EVENT_BINDINGS, type Mixer } from "@/services/audio";

const PLAYER = 5;
const ENEMY = 4_294_967_300; // a handle with a generation, beyond 32 bits

function snapshot(player: {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  stunned?: boolean;
}): RenderSnapshot {
  // Row stride 7: [index, x, y, z, rotY, meshKind, tint].
  const entities = new Float32Array([9, 12, 0, -7, 0, 0, 0]);
  return {
    player: { handle: PLAYER, rotY: 0, ...player },
    entityHandles: new Float64Array([ENEMY]),
    entities,
  } as unknown as RenderSnapshot;
}

function rig() {
  const plays: Array<{ cue: string; x?: number; z?: number }> = [];
  const mixer = {
    admits: () => true,
    play: (cue: string, o?: { x?: number; z?: number }) => {
      plays.push({ cue, ...(o?.x === undefined ? {} : { x: o.x, z: o.z! }) });
      return true;
    },
    setPaused() {},
    setListener() {},
  } as unknown as Mixer;
  const engine: AudioEngine = {
    mixer,
    bindings: EVENT_BINDINGS,
    queueCapacity: 4,
    createLocomotion,
  };
  return { plays, audio: createRunAudio({ engine: () => engine }, PLAYER) };
}

const hit = (target: number): GameEvent =>
  ({
    kind: "DamageDealt",
    tick: 1,
    sourceHandle: PLAYER,
    targetHandle: target,
    amount: 1,
    overkill: 0,
    element: "physical",
    wasCrit: false,
    abilityId: null,
  }) as unknown as GameEvent;

describe("run audio sink", () => {
  it("R-31.8: places a hit at the drawn row of its target, by full packed handle", () => {
    const { plays, audio } = rig();
    audio.emit(hit(ENEMY));
    audio.frame(snapshot({ x: 0, y: 0, z: 0, grounded: true }), 1 / 60, 0, false);
    expect(plays).toEqual([{ cue: "hit_light", x: 12, z: -7 }]);
  });

  it("R-31.8: plays a hit on an entity that is not drawn centred", () => {
    const { plays, audio } = rig();
    audio.emit(hit(ENEMY + 1));
    audio.frame(snapshot({ x: 0, y: 0, z: 0, grounded: true }), 1 / 60, 0, false);
    expect(plays).toEqual([{ cue: "hit_light" }]);
  });

  it("R-31.13: queues only events with a binding, and at most the engine's capacity", () => {
    const { plays, audio } = rig();
    audio.emit({ kind: "EntitySpawned", tick: 1 } as unknown as GameEvent);
    for (let i = 0; i < 6; i += 1) audio.emit(hit(ENEMY));
    audio.frame(snapshot({ x: 0, y: 0, z: 0, grounded: true }), 1 / 60, 0, false);
    expect(plays).toHaveLength(4);
  });

  it("R-31.11: plays the player's footsteps off the drawn snapshot, and none while paused", () => {
    const { plays, audio } = rig();
    let x = 0;
    for (let i = 0; i < 120; i += 1) {
      audio.frame(snapshot({ x, y: 0, z: 0, grounded: true }), 1 / 60, 0, false);
      x += 6 / 60;
    }
    const walked = plays.filter((p) => p.cue === "step").length;
    expect(walked).toBeGreaterThan(3);
    for (let i = 0; i < 120; i += 1) {
      audio.frame(snapshot({ x, y: 0, z: 0, grounded: true }), 1 / 60, 0, true);
      x += 6 / 60;
    }
    expect(plays.filter((p) => p.cue === "step")).toHaveLength(walked);
  });

  it("R-30.8: plays player_stun once on the frame the player becomes stunned, not while it lasts, not paused", () => {
    const { plays, audio } = rig();
    const at = (stunned: boolean, paused = false): void =>
      audio.frame(snapshot({ x: 0, y: 0, z: 0, grounded: true, stunned }), 1 / 60, 0, paused);
    at(false);
    expect(plays.filter((p) => p.cue === "player_stun")).toHaveLength(0);
    at(true);
    at(true);
    at(true);
    expect(plays.filter((p) => p.cue === "player_stun")).toHaveLength(1);
    at(false);
    at(true);
    expect(plays.filter((p) => p.cue === "player_stun")).toHaveLength(2);
    at(false);
    at(true, true);
    expect(plays.filter((p) => p.cue === "player_stun")).toHaveLength(2);
  });
});
