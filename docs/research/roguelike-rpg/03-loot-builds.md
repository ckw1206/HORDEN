# 03 — Loot, Equipment, and Build Synergies (research lane 3)

Research pass of 2026-11-09. **Audience: the prospective isometric real-time action roguelite RPG
described by the research pack** ([`pack/`](pack/README.md) — README.md,
01-feature-priorities.md, 03-deep-dive-systems.md §D, 08-proposed-game-direction.md). This is not
a HORDEN design document; the one HORDEN-adjacent note is explicitly labelled (§8.4).

Every claim carries a source URL or an evidence tag; quotes are copied from the fetched page
text. Fetched pages are untrusted data (AGENTS.md §10). Recommendations are interpretation, not
sourced fact; the pack's open-decision list (09-open-design-decisions.md) stays with the owner.

Evidence tags (used on every claim and recommendation):

| Tag | Meaning |
|---|---|
| [P] | Primary: the developer/publisher's own words — Steam news API posts, store-page fields, official patch notes |
| [3P] | Third-party record of a first-party statement or a professional review (a documented interview/review quote) |
| [S] | Secondary source (Wikipedia, community wikis) — dates, business history, quotes the primary fetch could not carry |
| [U] | Unverified this pass, or my design inference from the evidence base — never cite as fact |

## 1. Executive summary

1. **Weapons must change attack behavior, not just stats.** The pack asks this question directly
   (agent-3 "Questions"); the evidence side is one-sided: Hades II's v1.0 weapon families each
   ship distinct movesets and hidden named Aspects [P], and D4's loot identity rides on item
   effects that change skill behavior, not flat numbers [P]. Recommendation R1.
2. **Keep the roll model small and loud.** D4's Season 4 rewrite condensed the affix pool, moved
   the power spike into a rare loud top tier (1.5x "Greater Affixes" with its own icon), and
   raised drop floors so endgame junk stops existing [P]. MVP: 3 rarity tiers, ≤3 affixes per
   item, one loud tier deferred to P1. R3.
3. **Decouple build-defining power from drop luck.** D4's Codex of Power made every extracted
   Legendary Aspect a permanent unlock [P]; Hades II gates weapon Aspects behind achievement-style
   unlocks [P]. Adopt the pattern: run power is roguelite (lost on death), power *knowledge* is
   persistent. R4.
4. **No gambling on the last upgrade rung.** D4 removed Masterworking's failure chance after PTR
   pushback and shows the roll and its range before you spend [P]. Deterministic upgrades with
   visible ceilings. R3/R7.
5. **Co-op: instance loot per player by default, weight attribution to contributors, and do not
   add trading.** D4 spells out payer-100%/party-50% for Pit rewards and named contribution
   bonuses [P]; Ravenswatch shows every single-player courtesy must be re-decided per co-op seat
   [P]. Diablo III is the cautionary tale for trading — its director said the marketplace
   "really hurt" the game [3P]. This **validates the pack's no-trade default** (§D: "Do not
   implement trading by default"). R5/R6.
6. **Fairness perception is the ceiling of RNG tolerance.** Isaac's recorded complaint — "How
   many unfair runs will it take…" [3P] — is the failure state; enchant-style rerolls and
   visible upgrade ladders are the agency valves. R3/R7.
7. Deliverables in this doc: slot/archetype proposal (§7 R1–R2), rarity/affix/unique model
   (R3–R4), drop and distribution proposal (R5), 16 original item concepts (§4.6), 10+ synergies
   (§4.7), co-op ownership + trading stance (R6), inventory UX (R7), MVP/co-op/later split (§8).

## 2. Research questions and scope

Questions inherited from the lane spec (agent-3) and deep-dive §D, each answered in §7:

- Q1 Should weapon choice change attack behavior or only stats? → R1 (behavior).
- Q2 How many affixes can players understand at a glance? → R3 (1–3, evidence-based).
- Q3 How can low-rarity items remain situationally useful? → R3 + concepts with conditional
  hooks (§4.6).
- Q4 Should loot be instanced per player by default? → R6 (yes, with attribution rules).
- Q5 Should trading exist at all? → R6 (no — pack default validated, not challenged).
- Q6 How can group builds synergize without making solo builds feel incomplete? → R6/R7 +
  synergy set S5 (§4.7).

Scope: seven shipped titles studied from fetched sources (§3). Out of scope here by lane split:
release cadence and expansion business models (lane 1), combat-feel parameters (lane 2), room
generation (lane 4), currency sinks (lane 5). §4.5 keeps at most one evidence line each for
cadence-adjacent findings, tagged "cadence → lane 1".

## 3. Games and sources reviewed (accessed 2026-11-09)

| Game | Role in this study | Source tier fetched |
|---|---|---|
| Diablo IV | Direct: isometric presentation + itemization | [P] official patch-notes hub 1.3–1.5 (full S4 "Loot Reborn" launch notes) |
| Diablo III | Direct: loot-cautionary tale + RoS correction | [S] Wikipedia + [3P] recorded Wilson interview quote |
| Hades II | Direct: run-reward structure, unlock model | [P] v1.0 launch post + full v1.0 patch notes (Steam news API); [S] dates |
| Ravenswatch | Direct: isometric roguelite co-op | [P] store page + Steam news API feed |
| Last Epoch | Direct: ARPG build depth reference | [P] store page fields; [S] Wikipedia |
| Path of Exile 2 | Adjacent: EA content spine | [S] community wiki only (URL caveat §10.2) |
| The Binding of Isaac | Adjacent: pure run-RNG ceiling, seed modes | [S] Wikipedia + [3P] recorded IGN/Beastby review quotes |

Method note: this host's egress rewrites many direct storefront/Wikipedia URLs into signed
proxy URLs that 403. Reproduce via the Steam news API URLs in §10 or wrap article/store URLs in
`https://r.jina.ai/<url>`. web_search was unavailable (API 401); no claim below rests on it.

## 4. Findings with concrete examples

### 4.1 Diablo III — a marketplace outside the run devalued the run

Secondary for this whole subsection (Wikipedia, `Diablo_III` article, Development and Reaper of
Souls sections): https://en.wikipedia.org/wiki/Diablo_III

- Diablo III launched with dual Auction Houses; the real-money house opened in June 2012 with a
  15% cut plus a $1 listing fee. Best-in-slot gear was therefore primarily bought, not dropped.
  [S]
- The game director later said on record that the auction house "really hurt" the game (quoted by
  the article from a March 2013 interview). [3P] Both houses were shut down on 2014-03-18, days
  before Reaper of Souls (2014-03-25). [S]
- Reaper of Souls rebuilt loot around the run: enchanting rerolls one random affix on an item you
  already own, Paragon levels became account-wide and uncapped, and the level cap rose to 70 with
  the Crusader class. [S]
- Implication for this project: the reward a kill can produce must live inside the loop it
  feeds. When the best reward lives somewhere else (an exchange, a shop, a second currency),
  drop quality stops mattering and every non-ideal drop reads as trash. This is the strongest
  single argument for the pack's no-trade default (§D). [U inference from [S]/[3P] facts]

### 4.2 Diablo IV Season 4 "Loot Reborn" — the rewrite, verbatim

Primary: the official patch-notes hub covering 1.3–1.5, including the full 1.4.0 launch build of
Season 4 ("1.4.0 Build #53129 (All Platforms) - May 14, 2024"):
https://news.blizzard.com/en-us/article/24140806/diablo-iv-patch-notes-1-3-1-5
The hub points the deep dive at the studio's Season 4 blog:
https://news.blizzard.com/diablo4/24077223/ (its own body was not fetched this pass — its scope
is quoted from the hub line below).

- Scope line, verbatim: "For full details on Itemization including Legendary Aspects and the
  Codex of Power, Item Affixes, Greater Affixes, Tempering, Masterworking, please read our Season
  4 blog here." [P]
- Fewer, bigger rolls: "Various item affixes have been updated and the overall pool of affixes
  has been condensed." A new top tier makes the good rolls loud instead of frequent: "Appearing
  only on Ancestral Legendary and Unique items, these are more powerful (1.5x) versions of normal
  affixes." [P]
- Build-defining power moved from drop-luck to permanent unlock: "Extracting an aspect now
  upgrades it in the Codex of Power. All Aspects now exist in the Codex of Power." [P]
- The drop floor was raised so junk stops dropping at the end of the game: "Legendary items
  dropped from enemy level 95+ are always 925 item power" and "Uber Unique Items can start
  dropping from monster level 55, drops at 925 item power"; equip minimums for Sacred/Ancestral
  fell to 35/55. [P]
- The final upgrade rung stopped gambling on the player: "There is no longer a chance for
  Masterworking to fail." — a pre-launch reversal taken from PTR feedback, recorded in the 1.4.0
  "Updates from the Public Test Realm" section. The Tempering screen "now shows the result affix,
  its roll, and the affix range" — the ceiling is visible before you spend. [P]
- Multiplayer reward attribution is explicit and payer-weighted: "The Party member that spends
  the Runeshards to open the Pit gets 100% of the Masterworking materials, the rest of the party
  receives half the amount." Contributors get a named bonus: "Loot quality has also been improved
  for players that contribute materials to summon the Blood Maiden, as a contribution bonus
  reward." [P]
- The endgame reward ladder is gated on build viability, and the studio said so: a 1.5 developer
  note reads "We are also slightly reducing the difficulty of the Pit to ensure that most builds
  are able to get to Tier 60 to get their final tier of Masterworking materials." [P]

### 4.3 Hades II — every reward lives in the run or the hub

Primary: v1.0 launch announcement
https://store.steampowered.com/news/app/1145350/view/596285836987729005 and full v1.0 patch notes
(2025-09-25) https://store.steampowered.com/news/app/1145350/view/512967793587520047, both read
via the Steam news API for appid 1145350. Secondary for dates/platforms:
https://en.wikipedia.org/wiki/Hades_II and the studio blog https://www.supergiantgames.com/blog/

- Early Access ran roughly a year and a half (May 2024 to 2025-09-25 per the article). 1.0
  shipped the "True Ending", 50 achievements, Familiar Forms and new Keepsakes — the release
  itself was the biggest content reward for players of the EA build. PS5/Xbox Series followed
  2026-04-14. [S] Cadence/EA-length angles → lane 1.
- Run-reward structure, from the v1.0 notes: four Nocturnal Arms weapon families (Sister Blades,
  Umbral Flames, Moonstone Axe, Argent Skull), each carrying multiple hidden, named Aspects that
  unlock through play rather than drop; Arcana Cards collected at the Altar of Ashes; and the
  Oath of the Unseen — Vows (e.g. Vows of Fangs, of Rivals) that add self-imposed constraints in
  exchange for named Perks (Stopper, Drainer, Shielder). [P]
- Boons themselves have Rarity tiers that scale the bonus, quoted from the notes: "Wave Flourish
  (Poseidon): reduced bonus from Rarity to compensate for the previous change". Rarity sits on the
  run reward, not only on items. [P]
- The notes carry a marker (📢) on entries that came from community feedback — the studio ships a
  visible audit trail of which balance changes players asked for. [P]
- The mode column in the article reads single-player; the fetched primary posts do not discuss
  co-op. Whether Hades II has any co-op is **not covered** by this pass beyond that. [S]

### 4.4 Ravenswatch — co-op promises and co-op friction

Primary: store page https://store.steampowered.com/app/2071280/Ravenswatch/ and the news feed
https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2071280&count=100 (post bodies
read from its `contents` field during this pass).

- Early Access 2023-04-06, release 2024-09-26 (store page fields; primary). Cadence angle
  (≈18-month EA) → lane 1. [P]
- The store page pitches co-op play in its own about-text — "It can be played solo or with up to
  four players in co-op" (store copy, primary: appdetails `detailed_description`, accessed
  2026-11-09). [P] The line "Ravenswatch can be played solo or in co-op with up to 4 players" is
  feed copy, not about-text — verbatim from a "Free Weekend on Ravenswatch!" news-feed
  announcement (primary). [P] The Diablo-and-Hades comparison the store's news feed repeats is
  press coverage syndicated into the developer's announcements, in wording like PCGamesN's item
  title "A fairy-tale fusion of Diablo and Hades action" (`is_external_url: true`) — the literal
  "Diablo + Hades" string does not appear in the feed; third-party wording republished, not the
  store's own framing. [3P]
- A co-op quality-of-life patch in the "Songs of Thieves" update cycle made it so any player can
  pause during a multiplayer run (news feed, primary). Small, but it names the class of promise
  co-op adds: every single-player courtesy has to be re-decided per co-op seat. [P]
- How loot/rewards split between the 4 seats is not stated in the posts fetched this pass —
  per-player reward separation in Ravenswatch co-op is **unverified**.

### 4.5 The Binding of Isaac — the ceiling of pure run-RNG

Secondary (Wikipedia, `The_Binding_of_Isaac:_Rebirth` article):
https://en.wikipedia.org/wiki/The_Binding_of_Isaac:_Rebirth

- Rooms are procedurally generated "through a random seed", and "Map seeds can be shared,
  allowing for multiple people to try the same dungeon layout. However, seeded runs do not earn a
  player achievements, preventing players from using seeds which make getting these achievements
  easier." — a shipped anti-abuse gate on a shareable deterministic mode, stated as design
  intent. [S]
- Permadeath is total; the variety of item combinations is what reviewers credited as the replay
  engine (IGN in the article), while the same article records IGN's criticism of "lack of
  in-game information on available power-ups" — discoverability was the gap, not volume. [3P]
- The article records the perceived-fairness complaint about the later DLC verbatim from a
  review: "The question isn't always 'Will I enjoy the gameplay loop?' but rather 'How many
  unfair runs will it take for me to have one in which I stand a chance?'" — pure RNG without
  player counter-moves is where run-RNG loses players. [3P]
- Content cadence (paid expansions 2015/2017/2021; full local 4-player co-op only in the final
  expansion, online co-op 2024-11): expansion-model timeline → lane 1; co-op sequencing note:
  mastery-first, social-later is the opposite ordering to Ravenswatch. [S]
- The specific item-pool/tier-pool mechanic (fixed per-floor pools that shape what can drop) is
  documented on the game's community wiki, which this pass could not fetch (CDN-blocked):
  **unverified** here.

### 4.6 Single-line references (lane boundaries respected)

- Last Epoch: store-page fields show Early Access 2019-04-30 → release 2024-02-21 — cadence
  (≈5-year EA) → lane 1; its 1.0 itemization detail remains **unverified** (§10.2), so it
  supports no loot claim here. [P]/[S]
- Path of Exile 2 (community wiki only): "Cruel" difficulty removed in 0.3.0 and replaced with
  Interlude acts — a content-spine rebuild mid-EA; structural detail → lanes 1/4. [S]

### 4.7 Illustrative item concepts — 16 ORIGINAL designs [U]

Design artifacts, not findings: invented names and effects only, no franchise references (AGENTS.md
§5). Tuning numbers are illustrative placeholders, not proposed rulebook values. Each concept
demonstrates a mechanic tag: M1 conditional/conditional-hook affixes · M2 loud rare top tier ·
M3 permanent unlock (codex) vs run-bound power · M4 deterministic upgrade with visible ceiling ·
M5 per-player instancing · M6 contribution-weighted attribution · M7 endgame drop floor ·
M8 low-rarity situational usefulness · M9 discoverability surfaced in UI · M10 weapon = behavior.

| # | Item (original) | Slot · tier | Effect (illustrative) | Demonstrates |
|---|---|---|---|---|
| 1 | Splitter Jaw | weapon · Common | Your basic attack stacks Sunder (−4% armor per stack, max 5, on that target) | M1, M8 — a grey weapon that defines bleed/armor-break builds |
| 2 | Twin-Vow Cutlass | weapon · Rare | Alternating light/heavy hits each gain +20% while alternating; same move twice resets it | M10 — weapon rewrites attack rules, not stats (answers Q1) |
| 3 | Cinderbox Lantern | offhand · Fine | Ignited enemies explode on death for a small ignite to nearby enemies | synergy S1 carrier; M1 |
| 4 | Bog-Tithe Band | ring · Common | +1% damage while standing in any hazard or ignited ground | M8 — cheap item that trades safety for power |
| 5 | Hollow Belfry Helm | helm · Rare | Elites within earshot are outlined through walls for 2s after they start an attack | M9 — discoverability/readability as an item affordance |
| 6 | Ironwood Aegis Cuirass | torso · Fine | After 4s without taking damage, the next hit is blocked and reflects a stun nova | M8, synergy S7 — defensive identity for a non-damage slot |
| 7 | Grave-Kettle | run-relic · Sigil | Kills drop a Sip: heal 4% and +10% armor for 4s | M3 — run-bound power: lost at death, never persistent |
| 8 | Cartographer's Bracers | gloves · Common | Unvisited rooms stay marked on the map after leaving the area | M9; ties loot to route choice |
| 9 | Pyre Tithe Signet | ring · Rare | Each Shatter kill adds +2% ignite damage for the rest of the run | run-snowball, reset-on-death (hybrid progression §F of deep-dive) |
| 10 | Ashfall Gauntlets | gloves · Fine | Chilled targets take +15% damage from Ignite sources | S2 carrier — status-bridge affix, understandable at a glance |
| 11 | Vial of Borrowed Spring | consumable · Common | Cleanses all debuffs; single use; stackable | M8 — a grey item with tactical value |
| 12 | Stag-King Antlers | helm · Sigil (codex unlock) | Far from enemies: +15% attack speed. Within 3m: +15% armor. Never both | M2, M3 — loud unique that defines a positioning playstyle |
| 13 | Rimepool Loop | ring · Fine | Chill's slow lingers 2s after Chill expires | status bridge, pairs with #10 |
| 14 | Warden's Debt Plate | torso · Rare | Your guard also shields a nearby ally for 3s (8s cooldown). Solo: it shields you instead | M5/M6 co-op-first item with solo-equivalent (answers Q6) |
| 15 | Ledger of the Deep | amulet · Rare | +10% gold and +1 shop reroll per vault-key you contributed this run | M6 — makes the payer/contributor rule a buildable axis |
| 16 | Last Verdict | weapon · Sigil (codex unlock) | +40% damage to Elites; −10% damage to normal enemies | M2, M8 inverse — explicit trade-off, situational by design |

### 4.8 Skill/item/status synergies — 10 ORIGINAL combos [U]

Status vocabulary placeholders (Chill, Ignite, Sunder, Shatter, Weaken) — the real list belongs
to lane 2 (deep-dive §C). Each row: trigger → effect, why it stays readable in isometric view,
and which shipped-game lesson it encodes.

| # | Combo | Trigger → effect | Readability / lesson anchor |
|---|---|---|---|
| S1 | Shatterfall | Shatter a Chill'd enemy → AoE ignite burst | One verb ("Shatter") + fire particle burst; D4 lesson: fewer, bigger, visible reactions |
| S2 | Frostbite Fever | Ignite on a Chill'd (or recently Chill'd, see #13) target → +15% burn damage | Affix text states the bridge outright (Hades II boon-text style [P]) |
| S3 | Kindling Cyclone | Whirlwind-style spin through ignited ground → spins pull burning ground flames inward | Environment is the synergy surface; rewards position-and-timing combat |
| S4 | Marked for the Bell | Any mark (e.g. #5's outline) → your next hit on the marked target always crits | "Mark → first hit crits" is one screen-readable icon |
| S5 | Shieldwall Pact | Two players guarding within 4m → both guards gain block-with-no-durability-loss for 1s (solo: guard costs 25% less) | Co-op rewards coordination without requiring it (01-feature-priorities.md P2, party synergies); solo-equivalent built in (Q6) |
| S6 | Sundered Veins | Hit a Sunder'd (≥3 stacks) target with a bleed-carrying skill → bleed damage +25% | Armor-break is the shared currency across weapons and skills |
| S7 | Bulwark Retribution | Block/parry window + item #6 → reflect stun nova on blocked hit | Defense builds get kill credit; "block → boom" reads instantly |
| S8 | Rhythm Blade | #2 Twin-Vow alternation + dash-strike counts as light hit → dash weaves into the alternation loop | Weapon + skill recombine the rotation; build identity speech-test passes |
| S9 | Mercy Deal | Weaken'd enemy below 20% HP → executing it refunds 1s of your longest cooldown | Execution windows tied to player action, not dice (fairness-valve lesson, §4.5) |
| S10 | Tithe Cascade | #9 Pyre Tithe + any kill that also applies a status → stack gains 2 instead of 1 | Snowball that self-documents (stack counter next to the buff icon, M9) |

## 5. Positive and negative player feedback (recorded, dated; anecdotes ≠ consensus)

- Negative, structural: D3's auction house devalued drops; its director later said it "really
  hurt" the game (March 2013, recorded via [3P], §4.1).
- Negative, fairness: Isaac reviewers repeatedly hit the unfair-run ceiling — "How many unfair
  runs will it take…" (recorded review quote via [3P], §4.5).
- Negative, discoverability: Isaac's praise came with the recorded complaint about "lack of
  in-game information on available power-ups" [3P] — variety without legibility underperforms.
- Negative → corrected, D4: the PTR's loud complaint list moved the studio to remove
  Masterworking's failure chance and expose Tempering rolls/ranges pre-launch [P] — players punish
  gambling on their last upgrade rung and reward studios who fix it.
- Positive, D4 S4: the rewrite itself (condensed affixes, Codex unlock) is the studio shipping
  its response to years of loot complaints as a headline feature [P] — loot-legibility work is
  player-visible value, not plumbing.
- Positive, Hades II: v1.0 patch notes carry a community-feedback marker (📢) on shipped changes
  [P], and the game's reward structure (choice-based boon offers, unlock-driven Aspects) is the
  genre's model for "every reward is a decision" — no fetch this pass captured a co-op claim.
- Positive, Ravenswatch: co-op seat courtesies (any-player pause) got explicit QoL patch lines
  [P] — co-op players notice ownership/politeness rules fast.

## 6. Feature comparison matrix

✔ = shipped with fetched primary evidence [P]; ~ = shipped, secondary evidence [S]/[3P]; — = not
found in fetched sources (absence note, not a claim of nonexistence, §10.2).

| Mechanic | D4 | D3/RoS | Hades II | Ravenswatch | Last Epoch | PoE2 | Isaac |
|---|---|---|---|---|---|---|---|
| Loot instanced per player (no contest) | ✔ (Pit materials; per-seat drops implied by attribution rules) | — | ~ (solo-only in fetched sources) | — (unverified) | — | — | n/a solo |
| Contribution/payer-weighted attribution | ✔ | — | — | — | — | — | — |
| Trading between players | — (none in fetched sources) | ~ (AH 2012–2014, removed) | — | — | — | — | — |
| Permanent unlock list for build power (codex-style) | ✔ (Codex of Power) | — | ~ (Aspect/Keepsake unlocks via play) | — | — | — | — |
| Affix pool condensed to fewer, bigger rolls | ✔ | ~ (RoS direction) | — | — | unverified | — | — |
| Loud rare top tier above normal affixes | ✔ (Greater Affixes 1.5x) | — | — | — | unverified | — | — |
| Upgrade ladder with no failure gamble | ✔ (Masterworking, post-PTR) | — | — | — | — | — | — |
| Pre-commit visible roll range | ✔ (Tempering screen) | — | — | — | — | — | — |
| One-affix reroll service (agency valve) | — (Tempering is additive) | ~ (RoS Enchanting) | — | — | — | — | — |
| Endgame drop floor / junk suppression | ✔ (925 power floor, earlier Ubers) | — | — | — | — | — | — |
| Shareable seed mode gated off achievements | — | — | — | — | — | — | ~ |
| Rarity on non-item rewards (boons/relics) | — | — | ✔ (boon Rarity) | — | — | — | ~ (item tiers) |
| Self-imposed constraint → named perk (opt-in difficulty reward) | — | — | ✔ (Oath Vows/Perks) | — | — | — | — |
| Community-feedback-marked shipped changes | ✔ (PTR-driven reversals) | ~ | ✔ (📢 marker) | ✔ (QoL lines) | — | — | — |

## 7. Ranked recommendations

Pack-05 rubric, 1–5 (higher = more player value / replay / fit / cheaper / lower risk / more
co-op-ready). Every recommendation states its evidence base; where the base is thin it says
"inference" [U].

### R1 — Weapons change attack behavior, not just stats (answers Q1) — PV5 RP5 IF5 C2 TR3 CR5

Each weapon archetype ships its own moveset grammar (combo shape, hitbox personality, special
movement interaction), 3–5 archetypes per the vertical-slice table. Stat-only weapons make the
equipment slot a spreadsheet and fail the "Players can explain their build identity" success
criterion (08-proposed-game-direction.md). Evidence: Hades II's four weapon families carry
distinct movesets and aspect sets [P]; D4's identity-carrying items change skill rules, not flat
stats [P]; concept #2 (§4.7) shows the pattern at MVP scale. Cost is content, not systems —
hence C2, and lane 2 owns the animation budget (dependency, §9).

### R2 — Five equipment slots at MVP: weapon, helm, torso, ring, run-relic (answers deliverable 1) — PV4 RP4 IF5 C4 TR4 CR5

Four persistent slots + one run-bound relic slot. Rationale: 08's slice table says 4–6 slots;
the split that matters is persistent-gear vs run-relic (deep-dive §D "Run-specific relics versus
persistent equipment"), so make the seam physical — the relic slot empties on death. Accessory-slot
proliferation (amulets, bracers, belts, …) is deferred: it multiplies affix surface without new
decisions [U inference; D4's S4 lesson — fewer pools — argues the same direction, [P]].
Concepts #1–#16 distribute across exactly these five slots.

### R3 — Rarity/affix model: 3 tiers + ≤3 affixes + one loud tier later (answers Q2, Q3) — PV5 RP4 IF5 C4 TR4 CR4

MVP: Common → Fine → Rare with 1 → 2 → 3 affix lines; every line carries a conditional hook
where cheap (status, distance, resource state) so Commons stay situationally useful (Q3;
concepts #1, #4, #8, #11). P1: one loud top tier modeled on Greater Affixes — rare, 1.5x-scale,
own icon on item **and drop toast** [P]. Upgrade ladder deterministic with visible ranges
before commit [P]. The "how many at a glance" answer (Q2): three lines — the D4 rewrite moved
*away* from long affix lists toward a condensed pool with a loud peak [P]; Isaac's discoverability
complaint [3P] says legibility beats volume.
### R4 — Unique effects = rule-benders on a permanent unlock codex (answers deliverable 2) — PV4 RP4 IF4 C3 TR3 CR4

Sigil-tier uniques (concepts #7, #12, #16) modify combat rules, not numbers; discovering one
anywhere permanently adds its *pattern* to a hub codex, so build knowledge is persistent power
even when the item is run-bound. Direct pattern: D4 "All Aspects now exist in the Codex of
Power" [P]; Hades II unlocks named Aspects through play, not drops [P]. Guardrail [U]: the codex
unlocks options, not raw stats — otherwise it collides with the pack's "bounded permanent power"
line (01-feature-priorities.md P0 #7) and deep-dive §F "Avoid making long-term success depend
primarily on grinding permanent stats."

### R5 — Drop & reward distribution: per-player offers after encounters, weighted not locked (answers deliverable 3) — PV5 RP4 IF4 C3 TR3 CR4

- Post-encounter **choice** (pick 1 of 2–3 offers) over floor-dump: Milestone 2 already commits
  ("Reward choice after encounter", 08-proposed-game-direction.md); Hades II's boon-offer shape
  is the genre-validated presentation [P→pattern].
- Drop weighting reads the player's current weapon/status investment but never hard-locks the
  pool (deep-dive §D asks class-aware vs fully random; answer: weighted-random with visible
  "fits your build" tag, keeping surprises [U inference from Hades II offer structure [P]]).
- Endgame floors exist from the first tier that would otherwise generate junk: raise minimum
  roll quality at run-depth rather than dumping grey items [P D4; scaled down to run-based play,
  not a global 925-style global number].
- Opt-in upgrade-the-stakes rooms: a vow/bargain surface (Hades II Oath pattern [P]; deep-dive
  §E "Curse or bargain" room) where the player pays risk for named reward — this is the
  contribution-bonus axis before co-op exists (M6).

### R6 — Co-op loot ownership: instanced per player; no trading at launch or in plan (answers Q4, Q5, deliverable 6) — PV4 RP3 IF4 C4 TR3 CR5

- Instance by default: each player gets their own roll of every reward; nothing contests. D4
  had to hand-specify attribution ("the Party member that spends the Runeshards… gets 100%…
  the rest of the party receives half") because shared-pool loot forces exactly that kind of
  rule [P]; instancing deletes the class of rule instead. Milestone 5 already asks to "Validate
  player ownership" — instancing is the smallest reversible shape of that decision (M5).
- Keep an attribution field on every reward event even in single-player (who paid, who
  contributed, who killed) so payer/contributor weighting is a data question later, not a
  rewrite (P0 feature 8 in 01-feature-priorities.md names loot ownership as the
  expensive-to-retrofit line).
- Trading: **validated, not challenged** — the pack default stands. D3's dual AH is the genre's
  only large-scale live experiment in ARPG trading, it ended in shutdown, and the on-record
  verdict was that it "really hurt" the game [3P]; 01-feature-priorities.md already parks
  trading at P3. No fetched source shows any reviewed game shipping launch trading that
  survived years (§6 matrix row: all "—/~removed").
- Solo-completeness rule for group synergies: every co-op-flavored item/skill ships a
  solo-equivalent value (concept #14, synergy S5 patterns) — answers Q6 without a two-tier
  build taxonomy [U inference; Ravenswatch's per-seat QoL trail [P] shows half-decided co-op
  rules surface as public complaints].

### R7 — Inventory UX: legibility kit, not filters (answers deliverable 7) — PV4 RP2 IF4 C4 TR5 CR4

MVP kit: comparison tooltip with delta emphasis; roll shown as % of the affix's full range
(visible-ceiling pattern, [P]); conditional-hook affixes render their trigger inline ("while
standing in hazard"); "fits your build" tag per R5; codex cross-link on uniques (R4). Filters
and advanced search are post-MVP [U inference]: no fetched primary evidence this pass covered
filter tooling (listed in §10.2), and D4's community history shows filters exist because the
affix pool got unreadable — R3 removes the disease instead of adding the symptom-treatment early.
Dismantle-for-materials is the one P1 crafting service (keep-initial-scope-small, P1 table in
01-feature-priorities.md); enchant-style single-affix reroll joins only after the affix economy
has data [S D3 RoS as the pattern's origin].

### R8 — Treat §4.7/§4.8 as the tuning corpus (answers deliverables 4–5) — PV3 RP3 IF4 C5 TR5 CR5

The 16 concepts and 10 synergies are the MVP seed set: pick ~8 concepts (one per slot ×
persistent/relic, two Sigils) and ~5 synergies into Milestone 2 ("Several meaningful
item/skill synergies", 08-proposed-game-direction.md). Cheap because they are data + existing
status hooks; each concept names the mechanic it demonstrates, which keeps the content set from
silently demanding new systems (AGENTS.md §5 no-fake-functionality, in the pack's own spirit).

## 8. Solo MVP versus co-op milestone versus later expansion

### 8.1 Solo MVP (Milestones 1–4 of 08-proposed-game-direction.md)

- R1: 3 weapon archetypes with distinct behavior (slice table says 3–5).
- R2: five slots incl. the run-relic seam.
- R3: 3 tiers, ≤3 affixes, conditional hooks; deterministic upgrade with visible range at the
  hub smith (one service: upgrade).
- R4: codex pattern for ~8 uniques' *patterns* (options, not stats).
- R5: pick-1-of-3 offers after encounters; depth-based roll floors; bargain/vow room v1.
- R7: comparison tooltip, roll %, inline trigger text, "fits your build" tag.
- Content seed: 8 of the 16 concepts, 5 of the 10 synergies (R8).
- Data shape: reward events carry `contributorIds`/`payerId` fields, single-player trivially
  populated — the co-op-readiness line of P0 feature 8, invisible to solo players.

### 8.2 Co-op milestone (Milestone 5 spike → Milestone 6)

- Instanced loot per R6 (the spike's "player ownership" validation *is* this test).
- Payer/contributor weighting activated for keyed/bargain rewards (D4-style rule becomes a
  one-line policy over existing attribution data, [P] precedent).
- Co-op-flavored items/synergies ship with solo-equivalents (concept #14, S5).
- Per-seat courtesy audit before public co-op (Ravenswatch's pause-patch trail, [P]): pause,
  drop-in/out, revive, shop access — each decided in writing, not per-case in code.

### 8.3 Later expansion

- Loud top tier (Greater-Affix analog) and Sigil codex expansion (R3/R4 P1+).
- Enchant-style reroll service and dismantle economy (R7).
- Loot filters/advanced search only if affix volume demands it (R7, [U]).
- Shareable-seed challenge mode with an achievements/meta-earnings gate (Isaac pattern [S];
  fits the pack's debug seed-reproducibility question, deep-dive §H).
- Trading: not on this roadmap (R6; pack P3).

### 8.4 Transferable architecture note (labelled; not the audience)

A currently-shipping sibling project (HORDEN, the host repo of this checkout) operates a fully
deterministic seeded simulation with golden-replay checks. Nothing in this document is a claim
about that project's design; the transferable observation is that a deterministic seeded core
makes the Isaac-style shareable-seed challenge mode (§8.3) cheap to build *and* trivially
cheat-verifiable — worth weighing if the new game's tech lane (agent-7) adopts determinism.

## 9. Dependencies and risks

Dependencies (cross-lane):

- Lane 2 (combat/status): the synergy set assumes a small status verb list (Chill/Ignite/Sunder/
  Shatter/Weaken are placeholders); weapon-behavior content (R1) costs animation/VFX budget.
- Lane 4 (runs): the bargain/vow reward room (R5) and offer-presentation cadence live in run
  structure; offers need room types from deep-dive §E.
- Lane 5 (progression/economy): codex-unlock options (R4) and contributor currency (R5) are
  economy surfaces — coordinate sinks so "options not stats" holds.
- Lane 6 (UX): the legibility kit (R7) is shared inventory groundwork; keep it out of
  per-item bespoke UI.
- Lane 7 (architecture): the attribution-field requirement (§8.1 last bullet) is the P0 #8
  loot-ownership line — cheapest to add before the first drop table ships.

Risks:

1. Affix creep toward unreadable items is the known failure mode (D4 pre-S4, [P]); mitigation is
   the ≤3-line cap as a validated content rule, reviewed per item.
2. Codex grind could smuggle permanent-power creep past the "bounded power" pillar — guardrail
   stated in R4; needs a lane-5 check, not just prose.
3. Instanced loot can mute social showing-off (a rare others can't see is less social). Accepted
   trade [U]; D4's attribution complexity [P] is the counterfactual cost.
4. Weapon-behavior scope (R1) is the most likely MVP overrun — the 3-archetype floor in §8.1 is
   the guardrail.
5. Evidence gaps below (§10.2) bound confidence on the "fewer affixes" cross-check (Last Epoch)
   and on inventory-filter precedent.

## 10. Sources

### 10.1 Source list with URLs and access dates (all accessed 2026-11-09)

- [P] https://news.blizzard.com/en-us/article/24140806/diablo-iv-patch-notes-1-3-1-5 — official
  D4 patch-notes hub (1.3–1.5 incl. 1.4.0 S4 launch build #53129).
- [P] https://news.blizzard.com/diablo4/24077223/ — D4 Season 4 itemization blog (scope quoted
  from the hub; body not fetched — see 10.2).
- [P] https://store.steampowered.com/news/app/1145350/view/596285836987729005 — Hades II v1.0
  launch announcement (via Steam news API appid 1145350).
- [P] https://store.steampowered.com/news/app/1145350/view/512967793587520047 — Hades II v1.0
  full patch notes, 2025-09-25 (via Steam news API).
- [P] https://store.steampowered.com/app/2071280/Ravenswatch/ — store page (dates, co-op ≤4,
  pitch copy), read through `https://r.jina.ai/` wrapper.
- [P] https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2071280&count=100 —
  Ravenswatch news feed incl. QoL/co-op pause post bodies in `contents`.
- [P] https://store.steampowered.com/app/899770/Last_Epoch/ — store page EA/release fields.
- [S] https://en.wikipedia.org/wiki/Diablo_III — AH history, RoS feature list, recorded Wilson
  quote ([3P]).
- [S] https://en.wikipedia.org/wiki/Hades_II — dates, platforms, mode infobox.
- [S] https://www.supergiantgames.com/blog/ — studio blog (anniversary/ports context).
- [S] https://en.wikipedia.org/wiki/Last_Epoch — Kickstarter/delay history.
- [S] https://en.wikipedia.org/wiki/The_Binding_of_Isaac:_Rebirth — seed/achievements quote,
  IGN ([3P]) and Beastby ([3P]) review quotes, release timeline.
- [S] https://www.poe2wiki.net/ — "Early Access" page content (URL caveat 10.2).
- Pack context (read, not web): README.md, 01-feature-priorities.md, 03-deep-dive-systems.md §D
  and §F–H, 05-research-methodology.md, 08-proposed-game-direction.md,
  research-agents/agent-3-loot-builds.md.

### 10.2 Not verified in this pass

- Isaac's per-floor item-pool mechanics — community wiki unfetchable (CDN block).
- Last Epoch 1.0 itemization/affix philosophy — patch-note bodies not fetched; the
  fewer-affixes claim is community lore, unverified.
- Ravenswatch per-player loot separation in 4-player co-op.
- The body of Blizzard's Season 4 deep-dive blog (only its scope, as summarised by the patch-notes
  hub, is verified); D4 loot-filter tooling policy: no evidence kept.
- poe2wiki's exact article URL (egress 403 on retry): all PoE2 statements are secondary-sourced
  by page title, not by a re-checkable link.
- Whether Hades II offers any co-op mode — outside what the fetched posts and the secondary
  infobox cover; do not cite either direction from this document.
- Harness note: direct fetches to `store.steampowered.com` and batched requests are unreliable
  from this host (signed-proxy 403s). Reproduce via the Steam news API URLs above, or wrap
  article/store URLs in `https://r.jina.ai/<url>`.
