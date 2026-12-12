import { describe, expect, it, vi } from "vitest";
import { BESTIARY_ENTRIES, MESH_KIND, type RenderSnapshot } from "@/core/contracts";
import { LANE_BY_BOSS_ID, LANE_BY_ENEMY_ID } from "@/sim/snapshot/mesh-kind-lanes";
import { createBestiaryTracker } from "@/app/run/bestiary-tracker";
import { ENEMY_DEFS } from "@/content/enemies";
import { BOSS_DEFS } from "@/content/bosses";

// Rules protected: D-667 (a lane on the field marks its Bestiary entry seen, once, without
// allocating per frame; the entry table agrees with the lanes the sim publishes).

/** A snapshot holding one row per lane given. */
function snapshotOf(lanes: readonly number[]): RenderSnapshot {
  const entities = new Float32Array(lanes.length * 7);
  lanes.forEach((lane, i) => {
    entities[i * 7] = i;
    entities[i * 7 + 5] = lane;
  });
  return { entities } as unknown as RenderSnapshot;
}

describe("Bestiary tracker", () => {
  it("reports a new enemy once and ignores lanes that are not entries", () => {
    const seen: string[] = [];
    const onSeen = vi.fn((id: string) => seen.push(id));
    const tracker = createBestiaryTracker(() => seen, onSeen);
    const frame = snapshotOf([
      MESH_KIND.PLAYER,
      MESH_KIND.XP_ORB,
      MESH_KIND.ENEMY_BASIC,
      MESH_KIND.ENEMY_BASIC,
      MESH_KIND.BOSS,
    ]);
    tracker.observe(frame);
    tracker.observe(frame);
    expect(onSeen.mock.calls.map((call) => call[0])).toEqual([
      "basic_crawler",
      "guardian_rootbeast",
    ]);
  });

  it("does not report an entry the save already holds", () => {
    const onSeen = vi.fn();
    createBestiaryTracker(() => ["fast_skitter"], onSeen).observe(
      snapshotOf([MESH_KIND.ENEMY_FAST]),
    );
    expect(onSeen).not.toHaveBeenCalled();
  });
});

describe("Bestiary entries", () => {
  it("agree with the lanes the sim publishes and with the content records", () => {
    for (const entry of BESTIARY_ENTRIES) {
      const lane = LANE_BY_ENEMY_ID[entry.id] ?? LANE_BY_BOSS_ID[entry.id];
      expect(lane, entry.id).toBe(entry.lane);
      if (entry.kind === "enemy") {
        expect(
          ENEMY_DEFS.some((def) => def.id === entry.id),
          entry.id,
        ).toBe(true);
      }
      if (entry.kind === "boss") {
        expect(
          BOSS_DEFS.some((def) => def.id === entry.id),
          entry.id,
        ).toBe(true);
      }
    }
    expect(new Set(BESTIARY_ENTRIES.map((entry) => entry.lane)).size).toBe(BESTIARY_ENTRIES.length);
  });
});
