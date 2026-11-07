/**
 * Region entry (`R-13.5`, `07` §10.1 steps 3 and 4, §10.2): crossing a portal places the
 * player at the new region's `playerStart`, resets the carried kinematic and dash state, and
 * tears down the old region's projectiles, orbs and enemies.
 *
 * Each tick the probe re-dirties the player (position at the portal, velocity, dash in
 * progress, coyote and jump-buffer windows) plus one orb, one enemy and one projectile, so the
 * state seen right after the transition tick can only come from the transition itself.
 */

import { describe, expect, it } from "vitest";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { idx } from "@/core/ecs";
import { ENEMY_FACTION_HOSTILE, type PlayerStore } from "@/sim/combat";
import type { EnemyStore } from "@/sim/combat/enemy-store";
import { spawnXpOrbs } from "@/sim/progression";
import { projectileStoreFor } from "@/sim/systems/projectile-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { playerHandleOf } from "@/sim/player";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const ANCHOR = requireRegion("region_verdant_outer" as never).portalAnchors[0]!;
const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function enterRegion2() {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const { world } = h.sim;
  const players = world.stores.byName.get("Player") as PlayerStore;
  const enemies = world.stores.byName.get("Enemy") as EnemyStore;
  let playerSlot = -1;
  players.forEachRow((slot) => {
    playerSlot = slot;
  });
  h.step(1);
  world.stage.state = "PORTAL_SPAWNED";
  let enemy = world.handles.alloc();
  const playerHandle = playerHandleOf(world)!;
  const burn = (): void => {
    statusStoreFor(world).containerFor(playerHandle).applyStatus("Burn", {
      sourceHandle: null,
      sourceDamage: 10,
      nowTick: world.tick,
      element: "Fire",
    });
  };

  for (let i = 0; i < 400 && world.stage.regionIndex === 1; i += 1) {
    const run = world.progression;
    run.playerX = ANCHOR.x;
    run.playerZ = ANCHOR.z;
    run.playerVelX = 5;
    run.playerVelZ = -3;
    run.playerGrounded = false;
    const row = players.get(playerSlot)!;
    players.set(playerSlot, {
      ...row,
      dashTicksLeft: 9,
      dashDirX: 1,
      dashDirZ: 0,
      coyoteTicks: 4,
      jumpBufferTicks: 4,
    });
    burn();
    if (!world.handles.isAlive(enemy)) enemy = world.handles.alloc();
    healthStoreFor(world).recordFor(enemy).health = 10;
    enemies.set(idx(enemy), {
      archetypeId: 0,
      faction: ENEMY_FACTION_HOSTILE,
      spawnAnchorIdx: -1,
      tier: 0,
    });
    if (run.orbs.length === 0) spawnXpOrbs(run, "basic", 1, 1, 3, 3);
    projectileStoreFor(world).spawn({
      ownerHandle: enemy,
      ownerFaction: "enemy",
      behaviorKind: "straight",
      position: { x: 1, y: 1, z: 1 },
      velocity: { x: 0, y: 0, z: 0 },
      lifetimeTicks: 500,
      pierceRemaining: 0,
      homingTarget: null,
      ballistic: false,
      damage: { baseDamage: 1, element: "Fire", critEligible: false, bypassShield: false },
    });
    h.step(1, { at: () => IDLE });
  }
  return { world, players, playerSlot, enemy, playerHandle };
}

describe("region entry (R-13.5, 07 §10.1 steps 3-4)", () => {
  const { world, players, playerSlot, enemy, playerHandle } = enterRegion2();
  const start = requireRegion("region_verdant_deep" as never).playerStart;

  it("reaches region 2 through the portal", () => {
    expect(world.stage.regionIndex).toBe(2);
  });

  it("places the player at the new region's playerStart (R-13.5)", () => {
    expect(world.progression.playerX).toBe(start.x);
    expect(world.progression.playerZ).toBe(start.z);
    expect(Math.hypot(ANCHOR.x - start.x, ANCHOR.z - start.z)).toBeGreaterThan(10);
  });

  it("resets carried velocity (07 §10.1 step 4)", () => {
    expect(world.progression.playerVelX).toBe(0);
    expect(world.progression.playerVelZ).toBe(0);
    expect(world.progression.playerVelY).toBe(0);
  });

  it("clears the dash in progress and the coyote and jump-buffer windows", () => {
    const row = players.get(playerSlot)!;
    expect(row.dashTicksLeft).toBe(0);
    expect(row.dashDirX).toBe(0);
    expect(row.dashDirZ).toBe(0);
    expect(row.coyoteTicks).toBe(0);
    expect(row.jumpBufferTicks).toBe(0);
  });

  it("releases the old region's enemies, projectiles and orbs (07 §10.2, R-18.12)", () => {
    expect(world.handles.isAlive(enemy)).toBe(false);
    expect(projectileStoreFor(world).liveCount).toBe(0);
    expect(world.progression.orbs.length).toBe(0);
  });

  it("clears the player's live status effects at the boundary (07 §10.2 default)", () => {
    // The probe re-applies Burn on every tick before the transition, so a Burn on the player
    // after it can only mean the transition did not clear it.
    expect(statusStoreFor(world).peek(playerHandle)?.countOf("Burn") ?? 0).toBe(0);
  });

  it("keeps the player entity across the boundary (07 §10.2)", () => {
    expect(players.has(playerSlot)).toBe(true);
  });
});
