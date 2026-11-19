/**
 * `app/dev/admin/tunables` — the registry that the dev admin overlay renders from
 * (`DECISIONS.md` D-541). Protects: every default is the live code value (R-11.2, R-11.13,
 * R-11.16, R-9.3, R-3.1, R-3.6, R-3.9, R-1.6, R-1.12, R-5.3, R-5.7, R-5.9, R-6.1, R-12.3,
 * R-12.11, R-20.2), every range is valid, every rule id exists in the rulebook, and a write then
 * a restore leaves the content equal to the rulebook values again.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { abilityDefsById } from "@/content/abilities";
import {
  SPAWN_BASE_RATE,
  spawnWeightFor,
  WAVE_DURATION_S,
  INTER_WAVE_PAUSE_S,
  SURVIVAL_BOSS_PERIOD_S,
} from "@/content/balance";
import { bossDefsById } from "@/content/bosses";
import { charactersById } from "@/content/creatures";
import { ARCHETYPE_STATS, enemyDefsById } from "@/content/enemies";
import { JUMP_VELOCITY_MPS, PLAYER_MAX_SPEED_MPS } from "@/content/player";
import { rulebookTuningDefaults, LIVE_TUNING } from "@/content/tuning";
import { clampTunable } from "@/app/dev/admin/caps";
import { applyOverrides, emptyOverrideState, restoreDefaults } from "@/app/dev/admin/overrides";
import { TUNABLES, tunableById, type Tunable } from "@/app/dev/admin/tunables";

const RULEBOOK = readFileSync(
  new URL("../../../docs/design/01-core-rules.md", import.meta.url),
  "utf8",
);
const RULE_IDS = new Set([...RULEBOOK.matchAll(/\*\*(R-\d+\.\d+)\b/g)].map((m) => m[1]!));

/** The value the live code holds for `t`, read from its owner rather than through the registry. */
function codeValue(t: Tunable): number {
  const [kind, a, b, c] = t.id.split(".") as [string, string, string, string?];
  switch (kind) {
    case "enemy": {
      const def = enemyDefsById().get(a)!;
      const row = ARCHETYPE_STATS.get(def.id);
      if (b === "maxHealth") return row?.maxHealth ?? def.stats.maxHealth;
      if (b === "damage") return row?.damage ?? def.stats.damage;
      if (b === "moveSpeed") return row?.moveSpeed ?? def.stats.moveSpeed;
      if (b === "xpOrbCount") return def.drops.xpOrbCount ?? 1;
      return def.drops.essenceDropChance ?? 1;
    }
    case "spawn":
      if (a === "baseRate") return SPAWN_BASE_RATE;
      return spawnWeightFor(b as "region1", c as never);
    case "timing":
      return {
        waveDurationS: WAVE_DURATION_S,
        interWavePauseS: INTER_WAVE_PAUSE_S,
        survivalBossPeriodS: SURVIVAL_BOSS_PERIOD_S,
      }[a]!;
    case "xp":
      return 1;
    case "player":
      if (a === "maxSpeed") return PLAYER_MAX_SPEED_MPS;
      if (a === "jumpVelocity") return JUMP_VELOCITY_MPS;
      if (a === "dashCharges") return rulebookTuningDefaults().dashChargesBase;
      if (a === "dashRechargeS") return rulebookTuningDefaults().dashRechargeTicks / 60;
      return charactersById().get(a)!.baseMaxHealth;
    case "ability": {
      const def = abilityDefsById().get(a)!;
      if (b === "baseDamage") return def.baseDamage;
      if (b === "cooldown")
        return def.trigger === "interval" ? def.attackIntervalS! : def.cooldownS!;
      if (b === "range") return def.range;
      return def.projectileSpeed;
    }
    case "boss": {
      const def = bossDefsById().get(a)!;
      if (b === "baseMaxHealth") return def.baseMaxHealth;
      if (b === "baseDamage") return def.baseDamage;
      return def.phases[Number(b[5]) - 1]!.enterAtHpFrac;
    }
  }
  throw new Error(`no code owner mapped for ${t.id}`);
}

afterEach(() => restoreDefaults());

describe("tunables registry (D-541)", () => {
  it("has unique ids and complete metadata", () => {
    const ids = new Set<string>();
    for (const t of TUNABLES) {
      expect(ids.has(t.id), `duplicate ${t.id}`).toBe(false);
      ids.add(t.id);
      expect(t.label.length).toBeGreaterThan(0);
      expect(t.sub.length).toBeGreaterThan(0);
      expect(["live", "next spawn", "next run"]).toContain(t.effect);
    }
    expect(tunableById("enemy.basic_crawler.maxHealth")).toBeDefined();
  });

  it("covers the required groups", () => {
    const has = (re: RegExp) => TUNABLES.some((t) => re.test(t.id));
    for (const re of [
      /^enemy\..*\.maxHealth$/,
      /^enemy\..*\.damage$/,
      /^enemy\..*\.moveSpeed$/,
      /^spawn\.weight\./,
      /^spawn\.baseRate$/,
      /^timing\.waveDurationS$/,
      /^timing\.survivalBossPeriodS$/,
      /^player\.maxSpeed$/,
      /^player\..*\.baseMaxHealth$/,
      /^player\.dashCharges$/,
      /^player\.jumpVelocity$/,
      /^ability\..*\.baseDamage$/,
      /^ability\..*\.cooldown$/,
      /^ability\..*\.range$/,
      /^ability\..*\.projectileSpeed$/,
      /^xp\.curveMult$/,
      /^enemy\..*\.essenceDropChance$/,
      /^boss\..*\.baseMaxHealth$/,
      /^boss\..*\.phase2At$/,
    ]) {
      expect(has(re), String(re)).toBe(true);
    }
  });

  it("holds a valid range and a default inside it, for every entry", () => {
    for (const t of TUNABLES) {
      expect(t.min, t.id).toBeLessThan(t.max);
      expect(t.step, t.id).toBeGreaterThan(0);
      expect(Number.isFinite(t.default), t.id).toBe(true);
      expect(t.default, `${t.id} default below min`).toBeGreaterThanOrEqual(t.min);
      expect(t.default, `${t.id} default above max`).toBeLessThanOrEqual(t.max);
      if (t.valueKind === "probability") {
        expect(t.min).toBeGreaterThanOrEqual(0);
        expect(t.max).toBeLessThanOrEqual(1);
      }
    }
  });

  it("takes every default from the live code value, read from its owner", () => {
    for (const t of TUNABLES) expect(t.default, t.id).toBe(codeValue(t));
  });

  it("cites rule ids that exist in the rulebook", () => {
    expect(RULE_IDS.size).toBeGreaterThan(100);
    for (const t of TUNABLES) {
      expect(RULE_IDS.has(t.rule), `${t.id} cites ${t.rule}`).toBe(true);
      if (t.rangeRule !== null)
        expect(RULE_IDS.has(t.rangeRule), `${t.id} range ${t.rangeRule}`).toBe(true);
    }
  });

  it("writes a different value into the live code and restores every default", () => {
    const values: Record<string, number> = {};
    for (const t of TUNABLES) {
      const probe =
        t.valueKind === "integer"
          ? t.default < t.max
            ? t.default + 1
            : t.default - 1
          : t.default < t.max
            ? Math.min(t.max, t.default + (t.max - t.default) / 4)
            : t.default - (t.default - t.min) / 4;
      values[t.id] = clampTunable(t, probe).value;
    }
    // Phase thresholds must stay ordered (R-12.3): phase 3 below phase 2.
    for (const t of TUNABLES)
      if (/phase3At$/.test(t.id)) values[t.id] = Math.min(values[t.id]!, 0.1);
    applyOverrides({ ...emptyOverrideState(), values }, "run");
    let moved = 0;
    for (const t of TUNABLES) {
      expect(t.read(), t.id).toBe(values[t.id]);
      if (values[t.id] !== t.default) moved += 1;
    }
    expect(moved).toBeGreaterThan(TUNABLES.length * 0.9);
    restoreDefaults();
    for (const t of TUNABLES) expect(t.read(), t.id).toBe(t.default);
    expect({ ...LIVE_TUNING, disabledAbilityIds: [...LIVE_TUNING.disabledAbilityIds] }).toEqual({
      ...rulebookTuningDefaults(),
      disabledAbilityIds: [],
    });
  });
});
