/**
 * `publishRenderSnapshot` on real seeded runs (`02` §9.1): the player's published
 * pose is the sim's own, and every kind of published entity carries the
 * `meshKind` lane the renderer draws it with (`core/contracts` `MESH_KIND`).
 *
 * The oracle is read from the sim's own state — `world.progression` for the
 * player and orbs, the `Enemy`, `Boss` and `Projectile` stores for the rest —
 * never from the snapshot under test.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { STORE_LANES } from "@/sim/snapshot/mesh-kind-lanes";
import { startBossEncounter, type BossStore } from "@/sim/boss";
import type { TransformStore } from "@/sim/combat";
import { releaseEntity } from "@/sim/systems/cleanup-system";
import { BOSS_DEFS } from "@/content/bosses";
import { MESH_KIND } from "@/core/contracts";
import type { InputFrame } from "@/core/input";

const SEED = 0xc1a5_51c0;
const LANES = 7;
/**
 * The lanes an enemy row can carry (16 §12.1): the five roster archetypes, the elites
 * (R-11.20) and the Gilded Imp (R-19.7), which a live run now spawns.
 */
const ENEMY_LANES: readonly number[] = [
  MESH_KIND.ENEMY_BASIC,
  MESH_KIND.ENEMY_FAST,
  MESH_KIND.ENEMY_TANK,
  MESH_KIND.ENEMY_RANGED,
  MESH_KIND.ENEMY_EXPLOSIVE,
  MESH_KIND.ENEMY_TREASURE,
  MESH_KIND.ENEMY_ELITE,
  MESH_KIND.ELITE_STORMSHELL,
];

function run(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

function held(aimYaw: number): { at(seq: number): InputFrame } {
  return {
    at: (seq) => ({ move: { x: 1, y: 0 }, aimYaw, aimPitch: 0, buttons: 0, pressed: 0, seq }),
  };
}

/** The lane-5 value of every published row. */
function lanesOf(entities: Float32Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < entities.length; i += LANES) out.push(entities[i + 5]!);
  return out;
}

describe("RenderSnapshot.player is the sim's player (02 §9.1)", () => {
  it("equals the sim's player position and facing after held input, and is not the origin", () => {
    const h = run();
    const yaw = 0.7;
    h.step(120, held(yaw));
    const prog = h.sim.world.progression;
    const snap = publishRenderSnapshot(h.sim, 0.25);

    expect(Math.hypot(prog.playerX, prog.playerZ), "the player did not move").toBeGreaterThan(1);
    expect(snap.player.x).toBe(prog.playerX);
    expect(snap.player.y).toBe(prog.playerY);
    expect(snap.player.z).toBe(prog.playerZ);
    expect(snap.player.rotY).toBe(yaw);
    expect(snap.player.handle).toBe(h.sim.world.handles.handleAt(1));

    // The player is also a row of the entity block, at the same pose, in the
    // player lane, and the block stays ascending by slot (R-2.11).
    const rows = snap.entities;
    const rowIndex = snap.entityHandles.indexOf(snap.player.handle);
    expect(rowIndex, "the player is not in the entity block").toBeGreaterThanOrEqual(0);
    const base = rowIndex * LANES;
    expect(rows[base + 5]).toBe(MESH_KIND.PLAYER);
    expect(rows[base + 1]).toBe(Math.fround(prog.playerX));
    expect(rows[base + 3]).toBe(Math.fround(prog.playerZ));
    for (let i = 1; i < snap.entityHandles.length; i += 1) {
      expect(rows[i * LANES]!).toBeGreaterThan(rows[(i - 1) * LANES]!);
    }
  });

  it("tracks the player as it keeps moving", () => {
    const h = run();
    h.step(60, held(0));
    const first = { ...publishRenderSnapshot(h.sim, 0).player };
    h.step(60, held(0));
    const second = publishRenderSnapshot(h.sim, 0).player;
    expect(second.x).toBe(h.sim.world.progression.playerX);
    expect(second.x).not.toBe(first.x);
  });
});

describe("RenderSnapshot.player after the player's slot is recycled (R-7.6, R-16.7)", () => {
  it("R-16.7: an enemy recycled into the player's slot is not published as the player", () => {
    const h = run();
    h.step(30, held(0));
    const world = h.sim.world;
    const player = world.handles.handleAt(1);
    const before = publishRenderSnapshot(h.sim, 0).player;
    expect(before.handle, "control: the live player is published").toBe(player);

    // The player despawns through the real free path, and the next allocation
    // recycles slot 1 (new generation) for an entity that is not the player.
    expect(releaseEntity(h.sim, player)).toBe(true);
    const recycled = world.handles.alloc();
    expect(recycled >>> 0, "the new entity did not take the player's slot").toBe(1);
    expect(recycled).not.toBe(player);
    (world.stores.byName.get("Transform") as TransformStore).place(1, { x: 77, z: 88 }, 1.5);

    const after = publishRenderSnapshot(h.sim, 0).player;
    expect(after.handle, "the recycled entity's handle was published as the player").not.toBe(
      recycled,
    );
    expect(after.x, "the recycled entity's x was published as the player").not.toBe(77);
    expect(after.z, "the recycled entity's z was published as the player").not.toBe(88);
    expect(after.rotY).not.toBe(1.5);
  });
});

describe("every published entity kind carries its mesh-kind lane (09 §3.1)", () => {
  it("lanes the player, enemies, projectiles and orbs of a live run by kind", () => {
    const h = run();
    const world = h.sim.world;
    const tape = held(0);
    const enemy = world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
    const countEnemies = (): number => Array.from(enemy.slots()).length;
    const projectile = world.stores.byName.get("Projectile") as { liveCount: number };

    let checked = false;
    for (let tick = 0; tick < 1800 && !checked; tick += 1) {
      h.step(1, tape);
      const enemies = countEnemies();
      const orbs = world.progression.orbs.length;
      const projectiles = projectile.liveCount;
      if (enemies === 0 || orbs === 0 || projectiles === 0) continue;

      const lanes = lanesOf(publishRenderSnapshot(h.sim, 0).entities);
      const count = (lane: number): number => lanes.filter((l) => l === lane).length;
      expect(count(MESH_KIND.PLAYER), "player rows").toBe(1);
      // Each archetype has its own lane (16 §12.1): count the demon lanes together.
      const demonRows = ENEMY_LANES.reduce((sum, lane) => sum + count(lane), 0);
      expect(demonRows, "enemy rows").toBe(enemies);
      expect(count(MESH_KIND.UNSPECIFIED_OR_PROJECTILE), "projectile rows").toBe(projectiles);
      expect(count(MESH_KIND.XP_ORB), "orb rows").toBe(orbs);
      expect(lanes.length, "a row with no lane").toBe(1 + enemies + projectiles + orbs);
      checked = true;
    }
    expect(checked, "no tick had a live enemy, projectile and orb together").toBe(true);
  });

  it("lanes a bound boss as BOSS", () => {
    const h = run();
    h.step(1);
    const world = h.sim.world;
    const handle = world.handles.alloc();
    const index = handle >>> 0;
    const encounter = startBossEncounter(
      world,
      BOSS_DEFS.find((d) => !d.isFinal)!,
      1,
      1,
      handle,
    );
    (world.stores.byName.get("Boss") as BossStore).bind(handle, encounter);
    (world.stores.byName.get("Transform") as TransformStore).place(index, { x: 4, z: 5 }, 0);

    const snap = publishRenderSnapshot(h.sim, 0);
    const row = snap.entityHandles.indexOf(handle);
    expect(row, "the boss is not in the entity block").toBeGreaterThanOrEqual(0);
    expect(snap.entities[row * LANES + 5]).toBe(MESH_KIND.BOSS);
  });

  it("maps every store kind to the expected generic lane", () => {
    expect(STORE_LANES.map((entry) => [entry.store, entry.lane])).toEqual([
      ["Player", MESH_KIND.PLAYER],
      ["Boss", MESH_KIND.BOSS],
    ]);
    // Lanes 0-6 keep their P1 values; lanes 7 and up are appended (16 §12.1).
    expect(MESH_KIND).toMatchObject({
      UNSPECIFIED_OR_PROJECTILE: 0,
      ENEMY_BASIC: 1,
      ENEMY_ELITE: 2,
      BOSS: 3,
      PLAYER: 4,
      XP_ORB: 5,
      HEAL_GLOBE: 6,
    });
  });
});
