/**
 * Copy for Vigil of Solenne, the goddess defense mode (D-682): the HUD readouts, the altar and the
 * vows. The zh-Hant-TW strings are drafts awaiting the owner's ratification, like the rest of the
 * HUD catalog. Names are original: Solenne the Hearthwarden (索蘭, 爐火守護者), Devotion (信仰).
 */

import { defineCatalog, resolveStrings, type Locale } from "../root/kit";

const EN = {
  goddess: "Solenne",
  goddessTitle: "The Hearthwarden",
  roundOf: "Round {n} / {total}",
  roundEndless: "Eternal Vigil · Round {n}",
  prep: "Prep",
  prepTimer: "Next round in {s}s",
  assault: "Assault",
  remaining: "{n} left",
  devotion: "Devotion",
  ward: "Ward",
  altar: "Altar of Devotion",
  altarHint: "Keys 1-4 buy a tier, 5 drinks the Kindling Draught, Enter starts the round",
  tier: "Tier {n}",
  maxed: "Complete",
  cost: "{n} Devotion",
  kindling: "Kindling Draught",
  kindlingHint: "Restore a quarter of her health. Costs more each time.",
  skipPrep: "Begin round",
  eliteRound: "Elite round",
  bossRound: "Boss round",
  omen: "Omen",
  vowTitle: "Swear a Vow",
  vowHint: "Keys 6-8 swear one, 9 declines",
  vowNone: "No vow",
  vowActive: "Vow",
  heroDown: "Fallen · returns in {s}s",
  lanes: "Gates open",
  kindleTitle: "The vigil holds",
  kindleBody: "Round {n} is cleared. Bank the victory, or kindle on into the Eternal Vigil.",
  kindleBank: "Bank the victory",
  kindleOn: "Kindle on",
  goddessFell: "Solenne has fallen",
  branch_radiance: "Radiance",
  branch_aegis: "Aegis",
  branch_bounty: "Bounty",
  branch_grace: "Grace",
  branch_radiance_desc:
    "Dawnbolt and Radiant Pulse hit harder, farther, through more. Tier 5: Starfall.",
  branch_aegis_desc: "More health, a ward that refills each prep, thorns. Tier 5: Sanctuary Dome.",
  branch_bounty_desc:
    "More Devotion per kill and clear, healing on a clear. Tier 5: boss rewards doubled.",
  branch_grace_desc:
    "She mends herself, heroes mend near her and return sooner. Tier 5: Second Dawn.",
  vow_embers: "Vow of Embers",
  vow_embers_desc: "Monsters have +20% health. Devotion +30%.",
  vow_hunger: "Vow of Hunger",
  vow_hunger_desc: "25% more monsters. Devotion +30%.",
  vow_frailty: "Vow of Frailty",
  vow_frailty_desc: "Her health is 15% lower. Take 80 Devotion now.",
  vow_silence: "Vow of Silence",
  vow_silence_desc: "No Kindling Draught. Take 120 Devotion now.",
  vow_wrath: "Vow of Wrath",
  vow_wrath_desc: "Monsters hit her 25% harder. Devotion +40%.",
  vow_drought: "Vow of Drought",
  vow_drought_desc: "She does not mend between rounds. Devotion +25%.",
  omen_ironhide: "Ironhide",
  omen_swarm: "Swarm",
  omen_ruin: "Ruin",
  omen_gilded: "Gilded",
  omen_ironhide_desc: "Tougher monsters, richer Devotion.",
  omen_swarm_desc: "Many more, but frailer.",
  omen_ruin_desc: "They hit her harder.",
  omen_gilded_desc: "Fewer, tougher, and generous.",
  resultRounds: "Rounds cleared",
  resultDevotion: "Devotion earned",
  resultFallen: "Heroes fallen",
} as const;

const ZH = {
  goddess: "索蘭",
  goddessTitle: "爐火守護者",
  roundOf: "第 {n} / {total} 回合",
  roundEndless: "永恆守夜 · 第 {n} 回合",
  prep: "整備",
  prepTimer: "{s} 秒後開始下一回合",
  assault: "來襲",
  remaining: "剩餘 {n}",
  devotion: "信仰",
  ward: "護盾",
  altar: "信仰祭壇",
  altarHint: "按 1-4 購買階級，5 飲用薪火藥劑，Enter 開始回合",
  tier: "第 {n} 階",
  maxed: "已圓滿",
  cost: "{n} 信仰",
  kindling: "薪火藥劑",
  kindlingHint: "回復她四分之一的生命。每次花費更高。",
  skipPrep: "開始回合",
  eliteRound: "精英回合",
  bossRound: "頭目回合",
  omen: "預兆",
  vowTitle: "立下誓約",
  vowHint: "按 6-8 立誓，9 拒絕",
  vowNone: "不立誓",
  vowActive: "誓約",
  heroDown: "倒下 · {s} 秒後歸來",
  lanes: "開啟的關口",
  kindleTitle: "守夜長明",
  kindleBody: "第 {n} 回合已通過。收下勝利，或繼續點燃永恆守夜。",
  kindleBank: "收下勝利",
  kindleOn: "繼續點燃",
  goddessFell: "索蘭倒下了",
  branch_radiance: "輝耀",
  branch_aegis: "庇護",
  branch_bounty: "豐饒",
  branch_grace: "恩典",
  branch_radiance_desc: "曙光箭與輝光脈衝更強、更遠、能穿透。第 5 階：星墜。",
  branch_aegis_desc: "更多生命、每次整備重生的護盾、反傷。第 5 階：聖域之穹。",
  branch_bounty_desc: "每次擊殺與通關獲得更多信仰，通關時回復生命。第 5 階：頭目獎勵加倍。",
  branch_grace_desc: "她會自我修復，英雄在她身旁回復並更快歸來。第 5 階：第二次黎明。",
  vow_embers: "餘燼之誓",
  vow_embers_desc: "怪物生命 +20%。信仰 +30%。",
  vow_hunger: "饑渴之誓",
  vow_hunger_desc: "怪物數量 +25%。信仰 +30%。",
  vow_frailty: "脆弱之誓",
  vow_frailty_desc: "她的生命 -15%。立即獲得 80 信仰。",
  vow_silence: "靜默之誓",
  vow_silence_desc: "無法飲用薪火藥劑。立即獲得 120 信仰。",
  vow_wrath: "憤怒之誓",
  vow_wrath_desc: "怪物對她的傷害 +25%。信仰 +40%。",
  vow_drought: "乾旱之誓",
  vow_drought_desc: "回合之間她不會恢復。信仰 +25%。",
  omen_ironhide: "鐵皮",
  omen_swarm: "蟲潮",
  omen_ruin: "毀滅",
  omen_gilded: "鍍金",
  omen_ironhide_desc: "怪物更堅韌，信仰更豐厚。",
  omen_swarm_desc: "數量大增，但更脆弱。",
  omen_ruin_desc: "它們對她的傷害更高。",
  omen_gilded_desc: "數量較少、較堅韌，獎勵慷慨。",
  resultRounds: "通過回合",
  resultDevotion: "獲得信仰",
  resultFallen: "英雄倒下次數",
} as const;

export const DEFENSE_CATALOG = defineCatalog(EN, ZH);
export const DEFENSE_STRINGS = DEFENSE_CATALOG["en-US"];
export type DefenseStrings = { readonly [K in keyof typeof EN]: string };

const resolved = new Map<Locale, DefenseStrings>();

export function defenseStrings(locale: Locale): DefenseStrings {
  let strings = resolved.get(locale);
  if (strings === undefined) {
    strings = resolveStrings(DEFENSE_CATALOG, locale);
    resolved.set(locale, strings);
  }
  return strings;
}
