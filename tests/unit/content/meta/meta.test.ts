import { describe, expect, it } from "vitest";
import { BOSS_DEFS } from "@/content/bosses";
import { CHARACTER_DEFS } from "@/content/creatures";
import { UNLOCK_DEFS, UNLOCK_SOURCES, type UnlockDef } from "@/content/meta";
import { validateUnlock, validateUnlockCatalog, type UnlockContext } from "@/content/registry";

const CTX: UnlockContext = {
  creatures: CHARACTER_DEFS,
  bossIds: new Set(BOSS_DEFS.map((b) => b.id)),
  runModes: ["classic", "survival"],
};

const aquafin = UNLOCK_DEFS.find((d) => d.creatureId === "aquafin") as UnlockDef;

function expectRejected(
  issues: readonly { file: string; field: string; ruleId: string }[],
  field: string,
  ruleId: string,
) {
  const hit = issues.find((i) => i.field.endsWith(field) && i.ruleId === ruleId);
  expect(hit, JSON.stringify(issues)).toBeDefined();
  expect(hit?.file).toMatch(/^content\/meta\//);
}

describe("unlock records (R-15.7, R-15.11)", () => {
  it("equal R-15.7's table", () => {
    const byCreature = Object.fromEntries(UNLOCK_DEFS.map((d) => [d.creatureId, d]));
    expect(Object.keys(byCreature).sort()).toEqual(["aquafin", "emberling", "thornback"]);
    expect(byCreature.emberling?.trigger).toEqual({ kind: "starter" });
    expect(byCreature.aquafin?.trigger).toEqual({
      kind: "bossDefeat",
      bossId: "guardian_rootbeast",
    });
    expect(byCreature.thornback?.trigger).toEqual({ kind: "stageCompletion", mode: "classic" });
    for (const def of UNLOCK_DEFS) {
      expect(def.id).toBe(`unlock_${def.creatureId}`);
      expect(def.requirementText).not.toBe("");
    }
  });

  it("is named by every creature's unlockRequirementId", () => {
    const ids = new Set(UNLOCK_DEFS.map((d) => d.id));
    for (const c of CHARACTER_DEFS) expect(ids.has(c.unlockRequirementId as never)).toBe(true);
  });

  it("ship with no validation issue", () => {
    expect(validateUnlockCatalog(UNLOCK_SOURCES, CTX)).toEqual({ issues: [], ok: true });
  });
});

describe("unlock validator rejections name file, field and rule", () => {
  const file = "content/meta/unlocks/unlock-aquafin.ts";
  const check = (def: UnlockDef) => validateUnlock(def, file, CTX);

  it("rejects an unresolved boss id", () => {
    const bad = { ...aquafin, trigger: { kind: "bossDefeat", bossId: "nobody" } } as UnlockDef;
    expectRejected(check(bad), "trigger.bossId", "R-15.7");
  });

  it("rejects a purchasable unlock", () => {
    const bad = { ...aquafin, trigger: { kind: "essencePurchase", cost: 100 } } as UnlockDef;
    expectRejected(check(bad), "trigger.kind", "R-15.11");
  });

  it("rejects the other post-MVP triggers", () => {
    for (const trigger of [
      { kind: "challenge", challengeId: "c" },
      { kind: "exploration", regionId: "r", milestoneId: "m" },
      { kind: "achievement", achievementId: "a" },
    ]) {
      expectRejected(check({ ...aquafin, trigger } as UnlockDef), "trigger.kind", "R-15.11");
    }
  });

  it("rejects a second starter, an unknown creature and an empty line", () => {
    expectRejected(check({ ...aquafin, trigger: { kind: "starter" } }), "trigger.kind", "R-15.7");
    expectRejected(check({ ...aquafin, creatureId: "ghost" }), "creatureId", "R-15.7");
    expectRejected(check({ ...aquafin, requirementText: " " }), "requirementText", "R-15.7");
  });

  it("rejects a unlock id that is not the creature's unlockRequirementId", () => {
    expectRejected(check({ ...aquafin, id: "unlock_other" }), "id", "R-15.7");
  });

  it("rejects a bad mode, a duplicate creature, a missing creature and a drifted trigger", () => {
    const badMode = {
      ...aquafin,
      trigger: { kind: "stageCompletion", mode: "endless" },
    } as unknown as UnlockDef;
    expectRejected(check(badMode), "trigger.mode", "R-15.7");
    const twice = validateUnlockCatalog([...UNLOCK_SOURCES, UNLOCK_SOURCES[1]!], CTX);
    expectRejected(twice.issues, "creatureId", "R-15.7");
    const missing = validateUnlockCatalog(UNLOCK_SOURCES.slice(1), CTX);
    expectRejected(missing.issues, "emberling.unlock", "R-15.7");
    const drift = {
      ...aquafin,
      trigger: { kind: "stageCompletion", mode: "classic" },
    } as UnlockDef;
    const drifted = validateUnlockCatalog(
      [{ file, def: drift }, ...UNLOCK_SOURCES.slice(0, 1)],
      CTX,
    );
    expectRejected(drifted.issues, "unlock_aquafin.trigger", "R-15.7");
  });
});
