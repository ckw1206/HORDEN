/** R-8.9, R-30.8: the render snapshot and the UI projection carry the player's stun; neither is hashed. */
import { describe, expect, it } from "vitest";
import { makeSim } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createUiProjection, publishRenderSnapshot, publishUiProjection } from "@/sim";
import { stateHash } from "@/sim/hash";
import { playerStunTicks, type PlayerStore } from "@/sim/combat";
import { TICKS_PER_SECOND } from "@/core/time";

const PLAYER_SLOT = 1;

describe("stun in the snapshots (R-30.8)", () => {
  it("R-30.8: shows while stunTicksLeft is above 0 and clears at 0, without touching the hash", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    h.step(2);
    const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
    const ui = createUiProjection();

    publishUiProjection(h.sim, ui);
    expect(publishRenderSnapshot(h.sim, 0).player.stunned).toBe(false);
    expect(ui.stun!.left).toBe(0);
    expect(ui.stun!.max).toBeCloseTo(playerStunTicks(0) / TICKS_PER_SECOND, 9);

    players.applyStun(PLAYER_SLOT, 36);
    const hashed = stateHash(h.sim.world);
    publishUiProjection(h.sim, ui);
    expect(publishRenderSnapshot(h.sim, 0).player.stunned).toBe(true);
    expect(ui.stun!.left).toBeCloseTo(36 / TICKS_PER_SECOND, 9);
    // Publishing reads the row and writes nothing the fold sees.
    expect(stateHash(h.sim.world)).toBe(hashed);

    h.step(40);
    publishUiProjection(h.sim, ui);
    expect(publishRenderSnapshot(h.sim, 0).player.stunned).toBe(false);
    expect(ui.stun!.left).toBe(0);
  });
});
