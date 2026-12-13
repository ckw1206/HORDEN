/**
 * `ui/hub/bestiary/bestiary-strings` — the Bestiary's copy (D-667), a keyed catalog per locale.
 * Names follow the content records; the blurbs are original text. The zh-Hant-TW strings are
 * drafts awaiting the owner's review.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const BESTIARY_CATALOG = defineCatalog(
  {
    heading: "Bestiary",
    progress: "{seen} / {total} discovered",
    hint: "Meet a creature in a run to add it here.",
    unknown: "???",
    unknownBlurb: "Not met yet.",
    kind_enemy: "Enemy",
    kind_elite: "Elite",
    kind_boss: "Boss",
    stat_health: "Health",
    stat_damage: "Damage",
    stat_speed: "Speed",
    statsNote: "Base values at the first region; they grow with difficulty and region.",
    name_basic_crawler: "Gloomimp",
    blurb_basic_crawler: "The rank and file of the horde. It walks straight at you and bites.",
    name_fast_skitter: "Flitfiend",
    blurb_fast_skitter: "Quick and fragile. It darts in from the edge of the crowd.",
    name_tank_bulwark: "Obsidian Brute",
    blurb_tank_bulwark: "Slow, armoured and hard to stagger. Wear it down from range.",
    name_ranged_spitter: "Bogcaster",
    blurb_ranged_spitter: "Keeps its distance and spits bolts. Close in or break line of sight.",
    name_explosive_bloom: "Blastling",
    blurb_explosive_bloom: "Rushes you and bursts after a short fuse. Do not be where it lands.",
    name_treasure_imp: "Gilded Imp",
    blurb_treasure_imp: "Runs away carrying gold. Catch it before it is gone.",
    name_elite_alpha: "Gloomlord",
    blurb_elite_alpha:
      "A gloom made elite: bigger, tougher and harder hitting than its kin, with a move of its own by kind. A Gloomimp lunges, a Flitfiend pounces, a Brute charges, a Bogcaster hops back. Each one shows a red mark first: step out of it.",
    name_elite_stormshell: "Thunderhorn",
    blurb_elite_stormshell:
      "An elite wrapped in storm. It hits hard, and it vaults onto you in a Thunder Stomp: leave the marked circle before it lands.",
    name_guardian_rootbeast: "Rootbeast",
    blurb_guardian_rootbeast:
      "The Guardian of the second region. It swipes, slams the ground and plants seed packs, charges down a marked line in a Bull Rush and, hurt, leaps onto where you stood.",
    name_finalboss_rootheart: "Rootheart",
    blurb_finalboss_rootheart:
      "The heart of the forest and the last boss. Beat it to win a Classic run. It lashes, rushes along a marked line and leaps in a Heartfall that bursts around its landing.",
  },
  {
    heading: "怪物圖鑑",
    progress: "已發現 {seen} / {total}",
    hint: "在冒險中遇見怪物，就會記錄在這裡。",
    unknown: "？？？",
    unknownBlurb: "尚未遇見。",
    kind_enemy: "怪物",
    kind_elite: "精英",
    kind_boss: "頭目",
    stat_health: "生命",
    stat_damage: "傷害",
    stat_speed: "速度",
    statsNote: "這是第一個區域的基礎數值，會隨難度與區域成長。",
    name_basic_crawler: "幽暗小鬼",
    blurb_basic_crawler: "魔群中的基層成員，直直朝你走來並啃咬。",
    name_fast_skitter: "疾影魔",
    blurb_fast_skitter: "又快又脆弱，會從魔群邊緣突然竄出。",
    name_tank_bulwark: "黑曜蠻兵",
    blurb_tank_bulwark: "行動遲緩、披著厚甲，很難被打退。請從遠處消耗牠。",
    name_ranged_spitter: "沼澤術士",
    blurb_ranged_spitter: "與你保持距離並吐出彈丸。靠近牠，或躲開視線。",
    name_explosive_bloom: "爆裂花苞",
    blurb_explosive_bloom: "衝向你，短暫引信後爆炸。別站在牠落下的地方。",
    name_treasure_imp: "鍍金小鬼",
    blurb_treasure_imp: "帶著金幣逃跑。趕在牠消失之前抓住牠。",
    name_elite_alpha: "幽暗領主",
    blurb_elite_alpha:
      "晉升為精英的幽暗魔物：比同類更大、更硬、更痛，而且依出身各有一招。幽暗小鬼會猛咬突襲，疾影魔會飛躍猛擊，黑曜蠻兵會肩鋒猛衝，沼澤術士會後躍拉開。每一招出手前都會先標出紅色範圍，及時走出去。",
    name_elite_stormshell: "雷霆之角",
    blurb_elite_stormshell:
      "裹著雷暴的精英，出手很重，還會以雷霆踏擊躍到你身上：在落地前離開標示的圓形範圍。",
    name_guardian_rootbeast: "根獸",
    blurb_guardian_rootbeast:
      "第二個區域的守護者，會揮擊、重砸地面並種下種子包，還會沿標示的直線猛衝，受傷後更會躍到你剛才站的位置。",
    name_finalboss_rootheart: "根心",
    blurb_finalboss_rootheart:
      "森林之心，也是最後的頭目。擊敗牠即可通關經典模式。牠會抽打、沿標示的直線暗影衝刺，並以心墜躍起，在落點震裂大地。",
  },
);

export type BestiaryStrings = Strings<keyof (typeof BESTIARY_CATALOG)["en-US"]>;

/** The Bestiary copy in `locale`; a missing key falls back to English. */
export function bestiaryStrings(locale: Locale): BestiaryStrings {
  return resolveStrings(BESTIARY_CATALOG, locale);
}
