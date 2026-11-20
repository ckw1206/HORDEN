/**
 * The locale seams (`11` §4 (11.4.9)): every display builder renders the record's
 * zh-Hant-TW text for that locale and stays byte-identical to English for `en-US`.
 * Missing localized text falls back to English, never to a gap marker.
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { BOSS_DEFS } from "@/content/bosses";
import { CHARACTER_DEFS } from "@/content/creatures";
import { ROUND_EVENT_DEFS } from "@/content/events";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import { META_UPGRADE_DEFS, UNLOCK_DEFS } from "@/content/meta";
import { UPGRADE_DEFS } from "@/content/upgrades";
import type { ProfileReadModel } from "@/core/contracts";
import { pickLocalized, type Locale } from "@/ui/root/kit";
import {
  buildLevelUpView,
  buildResultsView,
  contentUpgradeCopy,
  type LevelUpCardView,
} from "@/ui/overlays";
import { buildPauseView } from "@/ui/overlays/pause";
import {
  abilityName,
  buildAbilityBarView,
  buildBossBarView,
  buildUltimateView,
  eventCopy,
  regionDisplayName,
} from "@/ui/hud";
import { buildCreatureCards, regionNames, unlockRequirementText } from "@/ui/hub/hub-view";
import { labToastText } from "@/ui/hub/lab";
import type { BuildPick, RunTallySnapshot } from "@/ui/store";
import { choice, projection, summary, uid } from "../ui/fixtures";

const ZH: Locale = "zh-Hant-TW";

const crit = UPGRADE_DEFS.find((def) => def.id === "up_attr_crit");
const emberling = CHARACTER_DEFS.find((def) => def.id === "emberling");
const agility = META_UPGRADE_DEFS.find((def) => def.id === "agility");
const critPick: BuildPick = {
  upgradeDefId: uid("up_attr_crit"),
  category: "Attribute",
  newLevel: 1,
};

const tally: RunTallySnapshot = {
  picks: [critPick],
  evolutions: [],
  kills: 0,
  damageDealt: 0,
  damageTaken: 0,
  frozen: false,
  statuses: [],
  runSeed: null,
  lootFeed: [],
};

type LevelUpBuild = NonNullable<Parameters<typeof buildLevelUpView>[2]>;

const cardFor = (id: string, locale?: Locale, build?: LevelUpBuild): LevelUpCardView =>
  buildLevelUpView(
    choice({ candidates: [{ upgradeDefId: uid(id), rarity: "Common", drawnIndex: 0 }] }),
    contentUpgradeCopy,
    build,
    locale,
  ).cards[0] as LevelUpCardView;

describe("pickLocalized (11 §4 (11.4.9))", () => {
  it("takes the localized text only for its locale, falling back to English", () => {
    expect(pickLocalized(ZH, "Ember", "餘燼")).toBe("餘燼");
    expect(pickLocalized(ZH, "Ember", undefined)).toBe("Ember");
    expect(pickLocalized("en-US", "Ember", "餘燼")).toBe("Ember");
    expect(pickLocalized("en-US", "Ember", undefined)).toBe("Ember");
  });
});

describe("level-up card seams (08 §7.1)", () => {
  it("renders the attribute card in zh-Hant-TW and in English by default", () => {
    expect(crit?.nameZhHant).toBeDefined();
    expect(cardFor("up_attr_crit", ZH).name).toBe(crit?.nameZhHant);
    expect(cardFor("up_attr_crit", ZH).description).toBe(crit?.descriptionZhHant);
    expect(cardFor("up_attr_crit").name).toBe(crit?.name);
    expect(cardFor("up_attr_crit").description).toBe(crit?.description);
  });

  it("localizes the ability track effect and compare row", () => {
    /* The track steps start above level 1 (`04` §6); own the ability one level below. */
    let trackEntry: (typeof ABILITY_DEFS)[number]["upgradeTrack"][number] | undefined;
    let upDef: (typeof UPGRADE_DEFS)[number] | undefined;
    let abilityId = "";
    for (const def of UPGRADE_DEFS) {
      if (def.category !== "AbilityUpgrade") continue;
      const copy = contentUpgradeCopy(def.id);
      const id = copy?.ability?.abilityId;
      const track = ABILITY_DEFS.find((a) => a.id === id);
      const entry = track?.upgradeTrack.find(
        (e) => e.level > 1 && e.effectTextZhHant !== undefined,
      );
      if (entry !== undefined) {
        upDef = def;
        trackEntry = entry;
        abilityId = id!;
        break;
      }
    }
    expect(upDef).toBeDefined();
    const build = {
      activeAbilities: [
        {
          slotIndex: 0,
          abilityId,
          level: trackEntry!.level - 1,
          cooldownLeft: 0,
          cooldownMax: 1,
        },
      ],
      picks: [],
    } satisfies LevelUpBuild;
    const zh = cardFor(upDef!.id, ZH, build);
    const en = cardFor(upDef!.id, undefined, build);
    expect(zh.effectText).toBe(trackEntry?.effectTextZhHant);
    expect(zh.compare?.next).toBe(trackEntry?.effectTextZhHant);
    expect(en.effectText).toBe(trackEntry?.effectText);
    expect(trackEntry?.effectTextZhHant).not.toBe(trackEntry?.effectText);
  });

  it("names the consumed abilities in the special card's replaces row", () => {
    const special = UPGRADE_DEFS.find((def) => def.category === "Special");
    expect(special).toBeDefined();
    const effect = special?.effects.find((e) => "evolutionId" in e) as
      { evolutionId: string } | undefined;
    expect(effect).toBeDefined();
    const evo = EVOLUTION_DEFS.find((def) => def.id === effect?.evolutionId);
    const ingredient = ABILITY_DEFS.find(
      (def) => def.id === evo?.recipe.ingredients[0]?.abilityDefId,
    );
    expect(ingredient?.nameZhHant).toBeDefined();
    expect(cardFor(special!.id, ZH).compare?.next).toContain(ingredient?.nameZhHant);
    expect(cardFor(special!.id).compare?.next).toContain(ingredient?.name);
  });
});

describe("pause menu seams (08 §8.1)", () => {
  const active = [
    { slotIndex: 0, abilityId: "cinder_bolt", level: 2, cooldownLeft: 0, cooldownMax: 1 },
  ];

  it("localizes the active row name and tooltip texts", () => {
    const cinder = ABILITY_DEFS.find((def) => def.id === "cinder_bolt");
    const at2 = cinder?.upgradeTrack.find((entry) => entry.level === 2);
    expect(at2?.effectTextZhHant).toBeDefined();
    const zh = buildPauseView(
      projection({ activeAbilities: active }),
      tally,
      contentUpgradeCopy,
      ZH,
    );
    const en = buildPauseView(projection({ activeAbilities: active }), tally, contentUpgradeCopy);
    expect(zh.actives[0]?.name).toBe(cinder?.nameZhHant);
    expect(zh.actives[0]?.currentText).toBe(at2?.effectTextZhHant);
    expect(en.actives[0]?.name).toBe(cinder?.name);
    expect(en.actives[0]?.currentText).toBe(at2?.effectText);
  });

  it("labels the build chips with the localized upgrade name", () => {
    const zh = buildPauseView(null, tally, contentUpgradeCopy, ZH);
    expect(zh.picks[0]?.label).toBe(crit?.nameZhHant);
    expect(buildPauseView(null, tally, contentUpgradeCopy).picks[0]?.label).toBe(crit?.name);
  });

  it("names the region in the header for both locales", () => {
    const deep = VERDANT_REGIONS.find((region) => region.id === "region_verdant_deep");
    expect(deep?.nameZhHant).toBeDefined();
    const zh = buildPauseView(
      projection({ regionNameKey: "region_verdant_deep" }),
      tally,
      contentUpgradeCopy,
      ZH,
    );
    expect(zh.regionName).toBe(deep?.nameZhHant);
    expect(zh.regionName).not.toBe(deep?.displayName);
  });
});

describe("hud seams (08 §6.2, §6.5)", () => {
  it("localizes the region name and passes unknown keys through", () => {
    const deep = VERDANT_REGIONS.find((region) => region.id === "region_verdant_deep");
    expect(regionDisplayName("region_verdant_deep", ZH)).toBe("幽深樹林");
    expect(regionDisplayName("region_verdant_deep")).toBe(deep?.displayName);
    expect(regionDisplayName("region_missing", ZH)).toBeNull();
  });

  it("looks the boss name up from the record for zh and passes English through", () => {
    const guardian = BOSS_DEFS.find((def) => def.displayName === "Rootbeast");
    expect(guardian?.nameZhHant).toBeDefined();
    const bar = { displayName: "Rootbeast", phase: 0, hp: 100, hpMax: 100 };
    expect(buildBossBarView(bar, ZH).name).toBe(guardian?.nameZhHant);
    expect(buildBossBarView(bar).name).toBe("Rootbeast");
    expect(buildBossBarView({ displayName: "Nameless", phase: 0, hp: 1, hpMax: 1 }, ZH).name).toBe(
      "Nameless",
    );
  });

  it("localizes the event banner copy", () => {
    const def = ROUND_EVENT_DEFS.find((event) => event.nameZhHant !== undefined);
    expect(def).toBeDefined();
    expect(eventCopy(def!.id, ZH)).toEqual({
      name: def?.nameZhHant,
      description: def?.descriptionZhHant,
    });
    expect(eventCopy(def!.id)).toEqual({ name: def?.displayName, description: def?.description });
  });

  it("localizes the ability bar, its monogram and the ultimate", () => {
    const cinder = ABILITY_DEFS.find((def) => def.id === "cinder_bolt");
    expect(cinder?.nameZhHant).toBe("餘燼飛彈");
    expect(abilityName("cinder_bolt", ZH)).toBe("餘燼飛彈");
    expect(abilityName("cinder_bolt")).toBe(cinder?.name);
    expect(abilityName("no_such_ability", ZH)).toBe("no_such_ability");
    const rows = [
      { slotIndex: 0, abilityId: "cinder_bolt", level: 2, cooldownLeft: 0, cooldownMax: 1 },
    ];
    expect(buildAbilityBarView(rows, 4, ZH)[0]).toMatchObject({
      name: "餘燼飛彈",
      monogram: "餘燼",
    });
    const ultimate = { abilityId: "cinder_bolt", cooldownLeft: 0, cooldownMax: 10, ready: true };
    expect(buildUltimateView(ultimate, ZH).name).toBe("餘燼飛彈");
    expect(buildUltimateView(ultimate).name).toBe(cinder?.name);
  });
});

describe("camp and lab seams (08 §4.2, §4.3)", () => {
  it("localizes the creature card, its ability row and the unlock banner", () => {
    expect(emberling?.nameZhHant).toBe("焰靈");
    const zh = buildCreatureCards(CHARACTER_DEFS, [], undefined, ZH).find(
      (card) => card.id === "emberling",
    );
    const en = buildCreatureCards(CHARACTER_DEFS, []).find((card) => card.id === "emberling");
    expect(zh?.name).toBe("瑪倫"); // the Mage's hero name, the creature's played class (R-20.1)
    expect(zh?.description).toBe(emberling?.descriptionZhHant);
    expect(en?.name).toBe("Maren");
    const start = ABILITY_DEFS.find((def) => def.id === emberling?.startingAbilityId);
    expect(zh?.startingAbility.name).toBe(start?.nameZhHant);
    expect(en?.startingAbility.name).toBe(start?.name);
  });

  it("localizes the unlock requirement text", () => {
    const unlock = UNLOCK_DEFS.find((def) => def.requirementTextZhHant !== undefined);
    expect(unlock).toBeDefined();
    expect(unlockRequirementText(unlock!.id, UNLOCK_DEFS, ZH)).toBe(unlock?.requirementTextZhHant);
    expect(unlockRequirementText(unlock!.id)).toBe(unlock?.requirementText);
  });

  it("localizes the route region list", () => {
    expect(regionNames(ZH)).toEqual(VERDANT_REGIONS.map((region) => region.nameZhHant));
    expect(regionNames()).toEqual(VERDANT_REGIONS.map((region) => region.displayName));
  });

  it("names the purchased upgrade in the lab toast", () => {
    const profile = { metaLevels: { agility: 1 } } as unknown as ProfileReadModel;
    expect(agility?.nameZhHant).toBe("輕捷步伐");
    expect(agility).toBeDefined();
    expect(labToastText(agility!.id, profile, ZH)).toContain("輕捷步伐");
    expect(labToastText(agility!.id, profile)).toContain(agility?.displayName);
  });
});

describe("results recap seam (08 §7.7)", () => {
  it("lists the taken upgrade in the locale of the run UI", () => {
    expect(buildResultsView(summary, [critPick], contentUpgradeCopy, ZH).recap[0]?.name).toBe(
      "獵手之眼",
    );
    expect(buildResultsView(summary, [critPick], contentUpgradeCopy).recap[0]?.name).toBe(
      crit?.name,
    );
  });
});
