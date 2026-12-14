# 繁體中文 (zh-Hant-TW) — localization glossary and no-Hans guarantee

**Status:** ratified glossary — the owner adopted the full Q1–Q13 ratification table on
2026-11-11 (D-444); ratable rows carry `ratified Qn`. **Owner:** UI layer (`08-ui-ux.md` C17, `ui-v2/spec-v2.md`
F9). **Enforcement:** `tools/i18n/` + `tests/unit/i18n/no-hans.test.ts`.
**Purpose:** the TW-register term list that zh-Hant-TW copy is written from, the banned-word
list, the language-tag decision, and how "no Simplified Chinese ships" is guaranteed. The zh
strings in the catalogs are the D-442 drafts, approved by D-444 with the S8 in-game capture as
the evidence artifact.

## 1. The language tag: `zh-Hant-TW` (decided)

- Language tags are BCP 47 — `language [-script] [-region]`, subtags from the IANA registry
  (RFC 5646, <https://www.rfc-editor.org/info/rfc5646>). Script `Hant` = Traditional,
  region `TW` = Taiwan.
- CLDR's identifier guidance starts from the base code and adds script/territory subtags only
  when needed; `zh-Hant` is its canonical Traditional-Chinese identifier
  (<https://cldr.unicode.org/index/cldr-spec/picking-the-right-language-code>).
- HORDEN's copy register is TW-specific in wording (設定 / 機率 / 道具 …), so the canonical
  internal locale is the fully explicit **`zh-Hant-TW`**; incoming `zh`, `zh-TW` and
  `zh-Hant` tags resolve to it. The registry itself is `UiLocale` in
  `src/core/contracts/hub-port.ts` (`"en-US" | "zh-Hant-TW"`, ratified by spec C17); the save
  schema persists and repairs the same two values. The Steam legacy code `tchinese` is an
  external integration detail, never an internal ID.
- Structural rule (enforced by the `UiLocale` enum and the save repair, asserted in tests):
  every locale code in the product matches `^(en(-US)?)$` or `^zh-Hant(-TW)?$`. A bare `zh`,
  `zh-TW`, `zh-Hans`, `zh-CN` or `zh-SG` tag anywhere is a defect — a region-only tag says
  nothing about script.

## 2. Glossary (TW-first)

**How to read this table.** _TW term_ is what HORDEN ships. _Shipped_ quotes the current
zh-Hant-TW catalog (`—` = the term appears nowhere in shipped strings yet). _Tier_ grades the
evidence:

| Tier | Meaning                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- |
| T1   | official vendor/platform page in zh-Hant (Riot TW, Garena TW, Steam zh-Hant store strings, HoYoLAB official)                  |
| T2   | established reference/tool that mirrors in-game strings verbatim (poedb.tw/tw, poe.ninja/zh-tw, infinitybuilds.gg/zh-TW)      |
| T3   | community post quoting in-game strings (巴哈姆特 guides, HoYoLAB user posts)                                                  |
| U    | translator-knowledge convention, not source-verified in this research pass                                                    |

A `ratified Qn` status marks the choice the owner adopted in the ratification table (§ 2.5,
D-444); the shipped catalog value is that choice. Source IDs (S…) resolve in the source
register (§ 6).

### 2.1 Terms

| #   | English (context)               | TW term                                        | Shipped zh-Hant-TW                                                                                             | Tier · source (URLs in § 6)                                              | Status                          |
| --- | ------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------- |
| 1   | crit rate (stat)                | 爆擊率                                          | 爆擊率 +3%。, 爆擊率 +5%。 (upgrade effects)                                                                          | T3 quoting in-game 爆擊率(Critical Rate) [S14]; mainstream T2 暴擊率 [S10][S12] | ratified Q1 (2026-11-11) — 爆擊 family |
| 2   | crit damage                     | 爆擊傷害 (match #1)                            | — (no shipped string yet)                                                                                             | T3 [S14]; contrast T2 [S10][S12][S13]                                    | ratified Q1                      |
| 3   | critical hit (“on crit …”)      | 爆擊 (match #1)                                | — (the shipped string was the Lab's, retired by D-576)                                                                 | T2 in-game 「暴擊時有 10 % 機率…」 [S10]; see § 2.2                       | ratified Q1                      |
| 4   | lifesteal                       | 吸血                                            | — (EN-only)                                                                                                          | U — TW player-vocabulary convention; formal alternative 生命偷取          | —                                |
| 5   | attack speed                    | 攻擊速度; compact 攻速                          | — (EN-only)                                                                                                          | T3 quoting in-game 攻速 [S14]; 攻擊速度 U                                 | —                                |
| 6   | cooldown                        | 冷卻時間; compact 冷卻                          | 冷卻中 (HUD)                                                                                                          | T2 「冷卻時間」 [S12]                                                     | shipped — matches                |
| 7   | damage                          | 傷害                                            | 造成傷害 / 承受傷害 (results), 傷害數字 (settings, disabled)                                                          | T2 [S10][S12]                                                            | shipped — matches                |
| 8   | armor                           | 護甲                                            | —                                                                                                                    | U                                                                         | —                                |
| 9   | max HP                          | 生命值上限; compact 血量                        | 生命值上限 (hub)                                                                                                      | U                                                                         | ratified Q8                      |
| 10  | XP                              | 經驗值; compact 經驗                            | 經驗, 額外經驗 (HUD)                                                                                                  | U                                                                         | shipped — matches                |
| 11  | level up                        | 升級                                            | 升級 {level} (level-up)                                                                                               | U                                                                         | shipped — matches                |
| 12  | upgrade (pick / make stronger)  | 升級; 強化 for an empowerment                   | 選擇一項強化 (level-up prompt), 技能強化 (hub)                                                                        | T3 升級/移除 card verbs [S21]; T1 強化 [S6]                              | shipped — matches                |
| 13  | difficulty                      | 難度                                            | 難度 (settings)                                                                                                       | U                                                                         | shipped — matches                |
| 14  | boss                            | 頭目 (ARPG standard label); “BOSS” ok in stylized UI | 頭目 (HUD), 小頭目 / 最終頭目 (results), 擊敗頭目 (statistics), 頭目登場 (settings help), 頭目/根獸 (content) | U; 首領 also occurs in TW copy                                            | ratified Q5 — shipped is 頭目    |
| 15  | elite (enemy)                   | 精英                                            | 精英 (HUD, results tiers), 精英 content names                                                                          | U                                                                         | ratified Q6                      |
| 16  | enemy                           | 敵人; adjectival 敵方                           | —                                                                                                                    | U                                                                         | —                                |
| 17  | wave (of enemies)               | 波次; counting 第 N 波                          | 波次 (HUD, pause)                                                                                                     | U                                                                         | shipped — matches                |
| 18  | spawn point                     | 生成點 (objects); 刷新點 (respawn spots, jargon) | —                                                                                                                    | U                                                                         | —                                |
| 19  | respawn                         | 重生                                            | —                                                                                                                    | U — keep distinct from 復活 (revive)                                      | —                                |
| 20  | skill                           | 技能                                            | 技能, 初始技能 (hub), 新技能                                                                                          | U                                                                         | shipped — matches                |
| 21  | talent / passive                | 天賦 (passive-tree style); 技能 for active      | 被動 (disabled passive slot, 「本階段尚未開放」)                                                                      | T2 「核心天賦」 [S10][S11]                                                | — — no passive-tree content yet  |
| 22  | reroll                          | 重抽                                            | 重抽（{count}）, 沒有重抽次數 (overlay); 升級：重抽／… (controls)                                                     | U — reasoned, not shipped-string-backed (§ 2.3)                           | ratified Q9 — keeper             |
| 23  | banish / remove (an option)     | 移除                                            | 移除選中的卡（{count}）, 沒有移除次數 (overlay); 升級：重抽／移除／略過 (controls)                                    | T3 StS-family zh-TW 移除卡牌 [S21]; 放逐 is the card-game “banish” register | ratified Q2 — shipped is 移除    |
| 24  | pause                           | 暫停                                            | 暫停 (pause menu)                                                                                                     | U                                                                         | shipped — matches                |
| 25  | resume                          | 繼續                                            | 繼續, 繼續遊玩 (pause menu)                                                                                           | U                                                                         | shipped — matches                |
| 26  | settings                        | 設定 (never 設置 — banned, § 3)                  | 設定 (hub tab, settings panel)                                                                                        | U — high-confidence TW menu convention                                    | shipped — matches                |
| 27  | quit / abandon run              | 放棄 (button: 放棄並結束)                       | 放棄 (confirm), 放棄冒險 (pause)                                                                                      | T1 對局 vocabulary [S9]                                                   | shipped — matches                |
| 28  | restart (full run restart)      | 重新開始                                        | 重試 (results button, EN key `restart` = “Retry”)                                                                     | U                                                                         | note — see below                 |
| 29  | victory                         | 勝利                                            | 區域淨空 (outcomeVictory — flavour wording)                                                                           | U                                                                         | note — see below                 |
| 30  | defeat / death screen           | 遊戲結束 (“your run ended”); 落敗 acceptable in flavour lines | 落敗 (outcomeFailure); 「你的生物被擊倒了。」 (results subline)                                              | U                                                                         | note — see below                 |
| 31  | run (rogue-like noun)           | 一局 (formal: 對局)                             | 冒險 (keeper — 開始冒險, 放棄冒險, 本次冒險, 「下次冒險開始時」)                                                      | T1 Steam TW store copy 局 [S5]; T1 對局 [S9]                              | ratified Q9 — keeper (冒險 kept) |
| 32  | gold                            | 金幣                                            | — (the shipped currency is Essence — § 2.5)                                                                           | U                                                                         | —                                |
| 33  | movement speed                  | 移動速度                                        | 移動速度 (hub)                                                                                                        | T1 「移動速度」 [S8]                                                      | shipped — matches                |
| 34  | range                           | 射程 (attack range); 範圍 (coverage area)       | 射程 {m} 公尺 (camp class panel and level-up card, R-20.13), 射程 +{v} 公尺 (skill tree)                               | U                                                                         | —                                |
| 35  | AoE                             | 範圍傷害; the loanword AOE is accepted TW usage | —                                                                                                                    | U                                                                         | —                                |
| 36  | chance / probability            | 機率                                            | — (EN-only)                                                                                                           | T2 「機率」 throughout [S10]                                              | 概率 banned — § 3                |
| 37  | slow (debuff)                   | 減速                                            | 減速 (statusSlow)                                                                                                     | U; AoV TW ships 減速-type verbs [S8]                                      | ratified Q7                      |
| 38  | stun                            | 暈眩                                            | —                                                                                                                    | T1 「暈眩」 [S8]                                                          | —                                |
| 39  | burn (DoT)                      | 點燃                                            | 點燃 (statusBurn)                                                                                                     | T2 status family 「點燃、燃燒、中毒」 — shipped label is 點燃 [S10]       | ratified Q7                      |
| 40  | poison                          | 中毒 (status: 中毒)                             | 中毒 (statusPoison)                                                                                                   | T2 [S10]                                                                  | shipped — matches                |
| 41  | bleed                           | 流血                                            | —                                                                                                                    | T2 [S10]                                                                  | —                                |
| 42  | shield                          | 護盾                                            | 護盾 (shield status)                                                                                                  | T1 「護盾」 [S8]                                                          | shipped — matches                |
| 43  | ailment (status-effect class)   | 異常狀態                                        | 狀態效果 (HUD statuses section — a neutral “status effects” label)                                                    | T2 「異常狀態」 [S10]                                                     | note — shipped label differs     |
| 44  | item                            | 道具                                            | —                                                                                                                    | T1 Garena TW shop/inventory 道具 [S6]                                     | —                                |
| 45  | rune                            | 符文                                            | —                                                                                                                    | T1 [S6]                                                                   | —                                |
| 46  | hero                            | 英雄                                            | —                                                                                                                    | T1 [S6]                                                                   | —                                |
| 47  | patch notes / version           | 版本更新公告 (patch notes); 版本 = “patch”      | 內容版本 (start screen)                                                                                               | T1 [S6][S7]                                                               | partial — matches for 版本       |
| 48  | buff / nerf                     | 強化 / 調弱                                     | 強化 (技能強化, 選擇一項強化); 調弱 not shipped yet                                                                   | T1 TW patch vocabulary 強化/調弱 [S6]                                     | shipped — matches (buff side)    |
| 49  | deck                            | 牌組                                            | — (UI concept, not content)                                                                                           | T1 Slay-the-Spie official zh-Hant store copy 「單機牌組構築遊戲」 [S16]    | —                                |
| 50  | relic                           | 遺物                                            | — (UI concept, not content)                                                                                           | T1 same zh-Hant store copy 「遺物」 [S16]                                 | —                                |
| 51  | lobby                           | 大廳                                            | — (the hub tab is 營地 “Camp” — a different concept, not a lobby)                                                     | T1 「大廳」 [S9]                                                          | —                                |
| 52  | live update (no downtime)       | 不停機更新                                      | —                                                                                                                    | T1 「不停機更新」 [S9]                                                    | —                                |
| 53  | UI/system chrome                | 作業系統 / 處理器 / 記憶體 / 儲存空間 / 可用空間 / 最低需求 / 建議需求 | —                                                                                       | T1 Steam zh-Hant store chrome [S5]                                        | style anchor for system rows     |
| 54  | Traditional Chinese (endonym)   | 繁體中文                                        | 繁體中文 (`LOCALE_ENDONYMS`)                                                                                          | T1 [S5][S15]                                                              | shipped — matches                |

Rows 49–50 are register anchors for a card/deck UI that does not exist yet (HORDEN ships cards
only as level-up options); they are listed because the glossary is the port of the full research
term list. Notes on the rows marked `note`:

- **Row 28.** The results button behind EN key `restart` reads 重試 because the EN label is
  “Retry”; 重新開始 stays reserved for a true “restart the run” action if one is added.
- **Rows 29–30.** No literal 勝利 string ships: the victory outcome reads 區域淨空 (flavour),
  failure reads 落敗. 勝利 remains the default term for any new victory chrome; 遊戲結束 is the
  candidate for the death screen header (recorded as an open copy candidate — not a ratified Q,
  and unchanged by the ratification).
- **Row 43.** 狀態效果 (shipped, neutral) versus 異常狀態 (ARPG-standard class noun). The HUD
  section lists buffs too, so the neutral label is defensible; flagged for the ratification table
  as an observation, not a change.

### 2.2 爆擊 vs 暴擊 (the critical-hit spelling family)

The whole family — 爆擊 / 爆擊率 / 爆擊傷害 vs 暴擊 / 暴擊率 / 暴擊傷害 — must move as one unit;
mixed spellings across screens is the defect to avoid, whichever spelling is chosen. Evidence
gathered:

- MapleStory TW ships 爆擊率 (Critical Rate) in-game; TW player guides quote it verbatim [S14].
- The mainstream TW ARPG/ARPG-tool register is 暴擊率 / 暴擊傷害 — poedb.tw/tw mirrors shipped
  PoE TW strings [S10], poe.ninja/zh-tw and infinitybuilds.gg/zh-TW use the same [S11][S12];
  HoYoLAB official HSR copy writes 暴擊傷害或暴擊率 [S13].
- 打击-family verbs (擊中, 暴擊時…) appear in the same mirror corpus [S10].

The owner ratified the **爆擊 family** (Q1, 2026-11-11, D-444): HORDEN copy — catalogs and
content effects alike — uses 爆擊 / 爆擊率 / 爆擊傷害 everywhere, and the flagship expectation
asserts 爆擊率 where the English crit id appears. 暴擊 stays off the ban list (§ 3): it is legal
Traditional, never a script violation — it is simply not HORDEN’s register spelling. Mixed
spellings across screens stay the defect to avoid.

### 2.3 重抽: the one coinage with no shipped TW string to copy

For reroll the research found **no shipped TW game string** to quote — the term is reasoned from
重 + 抽 (draw again), consistent with 抽卡 vocabulary, and shipped consistently across the
overlay and controls strings. It is graded U for exactly that reason, and Q9 asks the owner to
approve the coinage (with the other keepers, § 2.4).

### 2.4 Kept coinages (consistent, tier U — all inside Q9 ratification)

| Concept                | TW term              | Shipped sites (this base)                                                                 | Note                                                    |
| ---------------------- | -------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| essence (currency)     | 精華                  | hub tab, pause confirm, results (無「沒有獲得精華」), skill-tree cost copy — 5+ sites, consistent | ratified Q9 — keeper                                                 |
| run                    | 冒險                  | 開始冒險, 放棄冒險, 本次冒險, 下次冒險開始時, statistics 冒險總次數                         | ratified Q9 — keeper; the researched TW register is 局/對局 (row 31) |
| seed                   | 種子                  | pause 種子, results breakdown copy                                                          | ratified Q9 — keeper                                                 |
| reroll                 | 重抽                  | see row 22 (§ 2.3)                                                                          | ratified Q9 — keeper                                                 |
| score / kills / uptime | 分數 / 擊殺 / 存活時間 | results + statistics labels                                                                 | consistent; no question                                   |
| level (stage count)    | 關卡                  | statistics/hub stage copy                                                                   | consistent; no question                                   |
| settings               | 設定                  | row 26                                                                                      | clean of the banned 設置 — the word-ban scan guards it      |

### 2.5 The owner question table (adopted in full, 2026-11-11 — D-444)

The owner answered the table with “lgtm”: every recommendation was adopted and is binding. The
rows above cite these question IDs. The adopted answers: Q1 爆擊 family; Q2 Banish → 移除;
Q3 Skip unified → 略過; Q4 Ultimate unified → 終極技; Q5 Boss family → 頭目 (小頭目, 最終頭目);
Q6 精英; Q7 點燃 / 減速; Q8 生命值上限; Q9 keepers 精華 / 冒險 / 種子 / 重抽 kept (重抽 explicitly
approved); Q10 no OS locale autodetect; Q11 localized content fields excluded from the canonical
content hash (`11` § 4 (11.4.9)); Q12 the ROC flag must show the 12-ray white sun (§ 5); Q13 the
D-442 drafts approved with the S8 in-game capture as the evidence artifact. Q3 and Q4 were
shipped-internal inconsistencies (two spellings of one concept); the catalogs now read 略過 and
終極技 everywhere.

## 3. Banned words (Simplified-flavored wording built from shared characters)

These three mainland-flavored words survive every character-level check because **every
character in them is script-shared** — they are the exact residue a codepoint scan cannot see,
so they are banned by word:

| Banned (CN) | Use (TW) | Why it slips past glyph checks                |
| ----------- | -------- | --------------------------------------------- |
| 概率        | 機率     | 概 and 率 are both legal Traditional characters |
| 設置        | 設定     | 設 and 置 are both legal Traditional characters |
| 信息        | 資訊     | 信 and 息 are both legal Traditional characters; 資訊 is the TW games convention |

Enforcement: the substring ban list in `tools/i18n/no-hans.mjs`, asserted in
`tests/unit/i18n/no-hans.test.ts` (both directions: injecting a banned word must flag it; the
shipped catalogs must scan clean). None of the three appears in any shipped string today.

Each ban above is a **UI-term ban, not a script claim**: the words are CN wording written in
legal Traditional characters, and the TW replacement is the copy rule, not a glyph fix. Not on
the ban list: **暴擊**. Q1 landed with the 爆擊 family ratified (§ 2.2), and the earlier
expectation that the losing spelling would join this table never triggers — a spelling choice is
not a script violation, and a ban here could only ever be register wording, which the ratified
copy already enforces.

## 4. Guaranteeing “no Simplified ships” (and what it honestly cannot catch)

Unicode assigns one code point per Han ideograph; Unihan’s `kTraditionalVariant` /
`kSimplifiedVariant` fields partition ideographs into four cases — shared, Traditional-only,
**Simplified-only** (Traditional-variant set, Simplified-variant empty), and ambiguous-legal-in-both
(UAX #38 §3.7.1, <https://www.unicode.org/reports/tr38/>). The layers below are the research
design (§ 6, S2) mapped onto what this repo actually enforces:

| Layer | Rule                                                                                                     | Enforced by                                                            |
| ----- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 0     | zh-Hant copy is **written natively in TW conventions from the English source** (this glossary is its term list). Never machine-translate Chinese→Chinese; never import a zh-Hans string “converted up” — conversion is lossy exactly in the ambiguous cases, as OpenCC itself warns (S1). No zh-Hans locale ever exists in the repo, so there is no Simplified source to leak from. | review discipline; this doc; the D-442 drafts, owner-approved per D-444            |
| 1     | **Simplified-only codepoint scan (hard failure).** Every zh-Hant-TW string value in every catalog — plus the locale endonym/title/code constants — must contain no character from the committed set of TR38 case-3 code points. The scan reads the real imported catalog modules, not regexes over source text. | `tools/i18n/no-hans.mjs` + `tools/i18n/unihan-hans.txt` + `tests/unit/i18n/no-hans.test.ts` |
| 2     | OpenCC `s2t` diff tripwire (dictionary gate with an allow-list for 里/裡-style variant pairs). **Not shipped:** it would add an external runtime/CI dependency, which the change explicitly rules out; its practical coverage comes from layers 1+3+0. Recorded as a known gap, not a silent drop. | — (gap, by scope decision)                                              |
| 3     | **Word layer (hard failure).** The banned-word substrings of § 3 — UI-term bans, not script claims. Q1 landed with the 爆擊 family ratified, so no spelling ban joined (§ 3). Expected-word “flagship” assertions: a ratified term must appear where its English id appears. | `tools/i18n/no-hans.mjs` ban list; flagship assertions in `tests/unit/i18n/no-hans.test.ts` and `tests/unit/i18n/content-zh.test.ts` |
| 4     | **Locale-code rule (structural).** Every locale ID matches `^(en(-US)?)$` or `^zh-Hant(-TW)?$`; `zh`, `zh-TW`, `zh-Hans`, `zh-CN`, `zh-SG` anywhere is a defect. | the `UiLocale` enum itself + save-schema repair/validate tests; asserted again in `tests/unit/i18n/no-hans.test.ts` |

**What layer 1 catches** (measured against the committed Unicode 18.0.0 set): hard Simplified
leakage — 汉, 设, 书, 学, 护, 亿, 侦 and ~6.4k more case-3 code points. **What it cannot catch,
by construction:**

- shared characters (case 1 — most of the common inventory) and ambiguous characters legal in
  Traditional (case 4: 后, 干, 丑, 云 …). Scanning can never prove a string is
  “not mainland-flavored”; layers 0 and 3 own register and vocabulary, and a human TW reviewer
  stays the last gate for new copy.
- self-mapped case-4a characters whose Unihan Simplified-variant list includes themselves (战,
  机, 优 …): strict case-3 excludes them, so 机器人-style leaks pass layer 1 — word-level and
  human review own those. (The research’s own catch-list example claiming 机 is in the set is
  wrong on the fetched data; recorded here so nobody re-widens the set from that line.)
- Simplified **vocabulary** spelled with shared characters (概率, 設置 — that is § 3).
- region-pair characters 里/裡, 著/着: legal Traditional usage makes them non-flaggable; the
  writing policy is to use them TW-conventionally from day one (裡 preferred; 著 kept where
  correct).

Residual risks, stated plainly: the scan covers the static shipped strings, and the
content-record zh fields are shipped strings too — `tests/unit/i18n/content-zh.test.ts` asserts
every authored value passes the codepoint scan and the word bans. Glyph shape is the other half
of “looks Traditional”: the :lang(zh-Hant) font stack ships per D-443 and is not re-litigated
here.

The committed codepoint data (`tools/i18n/unihan-hans.txt`, Unicode-version header) makes the
test fully offline; `tools/i18n/fetch-unihan.mjs` regenerates it from the pinned unicode.org
release when Unicode updates.

## 5. Locale flags

Flag badges for the language menu ship keyed by `LOCALE_FLAGS` (`en-US → us`,
`zh-Hant-TW → roc`), each built with one of the two techniques the ratified UI spec C17
allows: the US badge is a pure CSS gradient, and the ROC badge is the tiny pixel-art sprite
below; the rationale and the font choice live in DECISIONS D-442/D-443 and are not restated
here. One background fact worth pinning: emoji flags (🇹🇼/🇺🇸) are regional-indicator pairs
that Windows never renders as flags at all — the platform matrix is in Emojipedia’s reference
(<https://emojipedia.org/flags/>), S17 — so an emoji-flag UI is not an option on the primary
desktop platform. **Q12 ratified (2026-11-11, D-444):** the ROC badge must show the 12-ray
white sun — the owner’s identity requirement is the sun’s rays. Both C17-conforming
techniques stay legal (the CSS-gradient background or a tiny pixel-art sprite); the sprite
commit carrying the 12-ray sun has landed: the badge sprite is generated at module init from
the `FLAG_ROC` colours in `src/ui/root/kit/` (a code-generated grid, so no raster file ships,
`spec-v2.md` 11.1), the twelve rays sit 30 degrees apart on the blue canton, and the kit test
asserts the rays structurally, not by snapshot.

## 6. Source register (tiers and IDs used by the glossary)

Grades: **T1** official vendor/platform zh-Hant page · **T2** established reference/tool that
mirrors in-game strings verbatim · **T3** community post quoting in-game strings · **U**
translator-knowledge convention, not source-verified.

| ID   | Source (fetched during the research pass)                                                                                                                        | Tier |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| S1   | OpenCC README — its own warning that conversion is not perfect and output should be reviewed: <https://raw.githubusercontent.com/BYVoid/OpenCC/master/README.md>   | T1   |
| S2   | Unicode UAX #38 *Unicode Han Database (Unihan)*, §3.7.1 variant-field definitions: <https://www.unicode.org/reports/tr38/>                                        | T1   |
| S3   | CLDR “Picking the Right Language Identifier”: <https://cldr.unicode.org/index/cldr-spec/picking-the-right-language-code>                                          | T1   |
| S4   | RFC 5646 (BCP 47) *Tags for Identifying Languages*: <https://www.rfc-editor.org/info/rfc5646>                                                                    | T1   |
| S5   | Steam store API, one title at the zh-Hant store locale (`l=tchinese`) — Valve’s own zh-Hant chrome (局, 頭目-class vocabulary, 作業系統/處理器 system rows): <https://store.steampowered.com/api/appdetails?appids=1794680&l=tchinese&filters=basic> | T1   |
| S6   | 《激鬥峽谷》版本更新公告 (Riot TW official; 強化/調弱 patch vocabulary): <https://wildrift.leagueoflegends.com/zh-tw/news/game-updates/wild-rift-patch-notes-7-3b/> | T1   |
| S7   | 《聯盟戰棋》版本更新 (Riot TW official): <https://teamfighttactics.leagueoflegends.com/zh-tw/news/game-updates/teamfight-tactics-patch-18-6/>                      | T1   |
| S8   | Garena《傳說對決》TW 新手指南 (普攻/暈眩/護盾/移動速度/擊飛): <https://moba.garena.tw/game/started>                                                                | T1   |
| S9   | Garena AoV TW 官方版本更新 (對局/大廳/不停機更新): <https://moba.garena.tw/news/show/5145>                                                                        | T1   |
| S10  | PoE TW wiki 流亡編年史 (mirrors shipped TW strings: 暴擊率/擊中/異常狀態/流血/點燃/中毒/機率/天賦): <https://poedb.tw/tw/Notable>                                  | T2   |
| S11  | poe.ninja zh-TW: <https://poe.ninja/zh-tw>                                                                                                                       | T2   |
| S12  | D4 TW build tool (暴擊/易傷/壓制/冷卻時間): <https://tools.infinitybuilds.gg/zh-TW/damage>                                                                       | T2   |
| S13  | HoYoLAB zh-TW HSR article (暴擊傷害或暴擊率): <https://www.hoyolab.com/article/31279329?lang=zh-tw>                                                              | T3   |
| S14  | MapleStory TW guides quoting the in-game stat line 爆擊率(Critical Rate): <https://forum.gamer.com.tw/C.php?bsn=80930&snA=404>, <https://forum.gamer.com.tw/C.php?bsn=7650&snA=1006801> | T3   |
| S15  | HoYoLAB wiki language switcher (顯示 「繁體中文 (zh-tw)」 — display-code habit, not a registry ID): <https://wiki.hoyolab.com/m/genshin/entry/9281?lang=zh-tw>     | T1   |
| S16  | Slay the Spire official Steam page at the zh-Hant store locale (單機牌組構築遊戲/卡牌/遺物): <https://steamcommunity.com/workshop/about/?l=tchinese&appid=646570>  | T1   |
| S17  | Emojipedia, flag-emoji platform support matrix: <https://emojipedia.org/flags/>                                                                                   | T2   |
| S18  | Wikipedia, *Regional indicator symbol* (mechanism behind the flag-emoji gap): <https://en.wikipedia.org/wiki/Regional_indicator_symbol>                           | T3   |
| S19  | Mozilla SUMO thread — flag emoji not rendering on Firefox/Windows (title-level evidence only): <https://support.mozilla.org/en-US/questions/1327609>               | T3   |
| S20  | Riot TW domains searched for 爆擊 (pages exist; the occurrence itself NOT confirmed — see § 2.2): leagueoflegends.com/zh-tw                                        | —    |
| S21  | StS2 zh-TW community mod site usage (移除卡牌): <https://sts2.gg/zh-TW/mods/mod-88>                                                                              | T3   |
| S22  | Steamworks localization-language table (`tchinese` = 繁體中文; code table NOT captured, `l=tchinese` proven via S5): <https://partner.steamgames.com/doc/store/localization/languages> | T1   |

Verification honesty, ported from the research pass: S6/S7 bodies were JS-truncated (intro and
headings only); S8/S9/S10/S11/S12/S13/S14 evidence arrived as search snippets before the search
outage; S19 is title-level only; S22 returned navigation only. Rows graded **U** are
translator-knowledge conventions with no fetched source — deliberately marked, not smoothed
over. The 重抽 recommendation is reasoned, not shipped-string-backed (§ 2.3).

## 7. P4 terms (classes, gear, skill tree)

Terms the P4 design (`15-roadmap.md` §13) adds, chosen from the §2.1 register. Every P4 content name
and its zh-Hant form is listed where the content is designed: skills and classes `04` §15.4, tree
nodes and stat labels `21` §3, gear, affixes, rarities and materials `20` §2 and §4. Grade **U**
(translator convention, no fetched source), like §2.4's kept coinages.

| English | zh-Hant | Note |
|---|---|---|
| gold (currency) | 金幣 | §2.1 row 32; now shipped as a currency (`01` R-23.17) |
| class | 職業 | Archer 弓箭手, Mage 法師, Warrior 戰士 |
| basic attack | 普攻 (full: 普通攻擊) | compact form in stat labels |
| cooldown reduction | 冷卻縮減 | built on row 6 |
| evasion / evade | 閃避率 / 閃避 | the floating `EVADE` reads 閃避 |
| area damage | 範圍傷害 | row 35 |
| skill tree | 技能樹 | node 節點, bud 芽節, bloom 花節, heartwood 心木 |
| respec | 重置天賦 | row 21's 天賦 |
| equipment / item | 裝備 / 道具 | row 44 |
| upgrade (gear) | 強化 | row 12's empowerment sense; the gear level reads `+N` |
| reroll (affix) | 重鑄 | distinct from the level-up 重抽 (row 22): rerolling an affix re-forges an item |
| salvage | 分解 | |
| inventory | 背包 | |
| rarity tiers | 普通 / 稀有 / 史詩 / 至臻 | 至臻 so the top tier never reads as 終極技 (§2.5 Q4) |
| Characters (hub tab and its window heading; replaces 圖鑑 and 生物圖鑑) | 角色 | progress line 「n / N 個角色」 (D-590); the Camp roster label stays 生物 |
| Workshop (hub tab; the Armory screen, D-708) | 工坊 | |
| mark (glyph, R-23.40) | 印記 | socket 鑲嵌, remove 取下, fuse 合成, reroll sub-trait 重鑄次屬性, loose 未鑲嵌 (D-708) |
| Folios (ink, R-23.41) | 卷宗 | (D-708) |
| Mending Sigil | 修復符 | was 修復印記; 印記 now names a mark (D-708) |
| bag tabs: Materials / Weapons / Apparel | 材料 / 武器 / 服飾 | (D-708) |
| Skill Tree (hub tab) | 技能樹 | |
| No effect for the {class} | 對{class}無效果 | a crit line or upgrade a class's crit ceiling voids (`01` R-20.12); 無效果 as in the Settings bloom help |
| dash / blink / leap (dash styles) | 衝刺 / 閃現 / 躍擊 | the Archer dashes, the Mage blinks, the Warrior leaps (`01` R-21.2); the HUD dash pips and the hub detail tile's value read the class's own word, the controls row lists all three |
| Movement (hub detail tile label) | 位移 | the class-neutral label over the dash style word on the hero detail (D-567); no glossary term existed |

None of the §3 banned words appears in any P4 name.
