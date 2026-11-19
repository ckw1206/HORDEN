/**
 * Clamping and presets (`DECISIONS.md` D-541 decisions 4 and 6). Protects:
 * - R-11.14 / R-9.6 / R-11.6 / R-3.1 / R-12.3: a value or a command past a rulebook cap is clamped
 *   and the note names the rule; caps themselves are never edited;
 * - the preset file: only values that differ from the defaults, each with its default and rule, a
 *   schema name and a version; a round trip returns the same state; a file this build cannot
 *   honour is refused with the reason rather than half-applied;
 * - browser storage: every read and write is wrapped, so a storage that throws leaves the overlay
 *   working with defaults.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { clampEnemySpawn, clampLevelGrant, clampTunable } from "@/app/dev/admin/caps";
import {
  createOverrideStore,
  emptyOverrideState,
  type OverrideState,
} from "@/app/dev/admin/overrides";
import {
  PRESET_SCHEMA,
  PRESET_VERSION,
  deleteNamedPreset,
  exportPreset,
  importPreset,
  loadNamedPresets,
  loadSavedState,
  saveNamedPreset,
  saveState,
} from "@/app/dev/admin/presets";
import { TUNABLES, tunableById } from "@/app/dev/admin/tunables";
import { MAX_ENEMIES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import { PLAYER_MAX_SPEED_CAP_MPS } from "@/content/player";

const state = (
  values: Record<string, number>,
  disabled: Partial<OverrideState["disabled"]> = {},
): OverrideState => ({
  values,
  disabled: { ...emptyOverrideState().disabled, ...disabled },
});

afterEach(() => vi.unstubAllGlobals());

describe("clamping names the rule", () => {
  it("clamps a value to its rulebook-fixed range and cites the rule", () => {
    const speed = tunableById("player.maxSpeed")!;
    const high = clampTunable(speed, 99);
    expect(high.value).toBe(PLAYER_MAX_SPEED_CAP_MPS);
    expect(high.note).toContain("R-3.1");
    const enemySpeed = clampTunable(tunableById("enemy.fast_skitter.moveSpeed")!, 50);
    expect(enemySpeed.note).toContain("R-11.6");
    expect(clampTunable(tunableById("enemy.basic_crawler.essenceDropChance")!, 4).value).toBe(1);
  });

  it("says 'safety range' for a bound the rulebook does not fix", () => {
    const note = clampTunable(tunableById("enemy.basic_crawler.maxHealth")!, 1e9).note;
    expect(note).toContain("safety range");
  });

  it("rounds an integer kind and keeps phase thresholds ordered (R-12.3)", () => {
    expect(clampTunable(tunableById("spawn.weight.region1.basic_crawler")!, 12.6).value).toBe(13);
    const store = createOverrideStore();
    const bossId = TUNABLES.find((t) => /^boss\..*\.phase2At$/.test(t.id))!.id.replace(
      "phase2At",
      "",
    );
    const result = store.set(`${bossId}phase3At`, 0.9);
    expect(result!.value).toBeLessThan(tunableById(`${bossId}phase2At`)!.default);
    expect(result!.note).toContain("R-12.3");
  });

  it("cuts a spawn to the room under the enemy cap and the pool (R-11.14)", () => {
    expect(clampEnemySpawn(10, 0, 0)).toEqual({ count: 10, note: null });
    const cut = clampEnemySpawn(100, MAX_ENEMIES_ALIVE - 7, 0);
    expect(cut.count).toBe(7);
    expect(cut.note).toContain("R-11.14");
    expect(clampEnemySpawn(5, MAX_ENEMIES_ALIVE, POOL_ENEMY_CAPACITY).count).toBe(0);
    expect(clampEnemySpawn(100, 0, POOL_ENEMY_CAPACITY - 3).count).toBe(3);
  });

  it("stops a level grant at the level cap (R-9.6)", () => {
    expect(clampLevelGrant(5, 48).count).toBe(2);
    expect(clampLevelGrant(5, 48).note).toContain("R-9.6");
    expect(clampLevelGrant(5, 50).count).toBe(0);
  });

  it("never lets the store hold a value outside its range", () => {
    const store = createOverrideStore();
    for (const t of TUNABLES) {
      const high = store.set(t.id, t.max * 10 + 1000)!;
      const low = store.set(t.id, t.min - 1000)!;
      expect(high.value, t.id).toBeLessThanOrEqual(t.max);
      expect(low.value, t.id).toBeGreaterThanOrEqual(t.min);
    }
  });
});

describe("preset file", () => {
  const sample = state(
    { "enemy.basic_crawler.maxHealth": 33, "spawn.baseRate": 1.25 },
    { enemies: ["tank_bulwark"], maps: ["map_ashen_highlands"] },
  );

  it("writes only changed values, each with its default and rule, plus schema, version and commit", () => {
    const file = exportPreset(
      state({
        "enemy.basic_crawler.maxHealth": 33,
        "spawn.baseRate": tunableById("spawn.baseRate")!.default,
      }),
      "x",
      "abc1234",
    );
    expect(file.schema).toBe(PRESET_SCHEMA);
    expect(file.version).toBe(PRESET_VERSION);
    expect(file.commit).toBe("abc1234");
    expect(Object.keys(file.values)).toEqual(["enemy.basic_crawler.maxHealth"]);
    expect(file.values["enemy.basic_crawler.maxHealth"]).toEqual({
      value: 33,
      default: tunableById("enemy.basic_crawler.maxHealth")!.default,
      rule: "R-11.2",
    });
  });

  it("round-trips through JSON to the same state", () => {
    const text = JSON.stringify(exportPreset(sample, "round trip"));
    const back = importPreset(JSON.parse(text));
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.state.values).toEqual(sample.values);
      expect(back.state.disabled).toEqual({ ...sample.disabled });
      expect(back.name).toBe("round trip");
    }
  });

  it("refuses a file it cannot honour and says why", () => {
    const good = JSON.parse(JSON.stringify(exportPreset(sample, "ok")));
    const bad = (mutate: (f: Record<string, unknown>) => void): string => {
      const f = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
      mutate(f);
      const r = importPreset(f);
      expect(r.ok).toBe(false);
      return r.ok ? "" : r.errors.join(" ");
    };
    expect(bad((f) => (f["schema"] = "other"))).toContain("Not a horden-admin-preset");
    expect(bad((f) => (f["version"] = PRESET_VERSION + 1))).toContain("version");
    expect(bad((f) => (f["version"] = "1"))).toContain("version");
    expect(
      bad((f) => ((f["values"] as Record<string, unknown>)["no.such.id"] = { value: 1 })),
    ).toContain("Unknown value");
    expect(
      bad((f) => ((f["values"] as Record<string, unknown>)["spawn.baseRate"] = { value: 1e6 })),
    ).toContain("outside");
    expect(
      bad((f) => ((f["values"] as Record<string, unknown>)["spawn.baseRate"] = { value: "x" })),
    ).toContain("numeric");
    expect(bad((f) => delete f["toggles"])).toContain("toggles");
    expect(importPreset(null).ok).toBe(false);
    expect(importPreset([]).ok).toBe(false);
  });
});

describe("browser storage", () => {
  function fakeStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  }

  it("remembers the state and named presets, and replaces a preset of the same name", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const s = state({ "spawn.baseRate": 2 }, { skills: ["frost_shard"] });
    expect(saveState(s)).toBe(true);
    expect(loadSavedState().values).toEqual({ "spawn.baseRate": 2 });
    expect(loadSavedState().disabled.skills).toEqual(["frost_shard"]);
    saveNamedPreset(exportPreset(s, "a"));
    saveNamedPreset(exportPreset(state({ "spawn.baseRate": 3 }), "a"));
    saveNamedPreset(exportPreset(s, "b"));
    expect(
      loadNamedPresets()
        .map((p) => p.name)
        .sort(),
    ).toEqual(["a", "b"]);
    expect(loadNamedPresets().find((p) => p.name === "a")!.values["spawn.baseRate"]!.value).toBe(3);
    deleteNamedPreset("a");
    expect(loadNamedPresets().map((p) => p.name)).toEqual(["b"]);
  });

  it("survives a storage that throws, and ignores a corrupt entry", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(loadSavedState()).toEqual(emptyOverrideState());
    expect(saveState(state({ "spawn.baseRate": 2 }))).toBe(false);
    expect(loadNamedPresets()).toEqual([]);
    vi.stubGlobal("localStorage", { getItem: () => "{not json", setItem() {} });
    expect(loadSavedState()).toEqual(emptyOverrideState());
  });
});
