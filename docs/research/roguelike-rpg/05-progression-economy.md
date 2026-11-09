# 05 — Hybrid Progression & Economy

Pack 05 of the roguelike-RPG research pack. Lane: progression & economy research.
All web sources accessed **2026-11-09**. Evidence tags: **[P]** fetched primary source
(store page, official patch note, official FAQ), **[3P]** fetched third-party article,
**[S]** listing/marketplace data only, **[U]** unverified (explicitly marked). Every
numbered source in §20 carries its URL and access date; inline `[S#]` markers point there.

Verdict vocabulary for pack-01 items: **confirmed** (evidence supports it), **challenged**
(evidence contradicts or complicates it), **unverified** (no fetched evidence either way).

**Deliverable map** (brief items → sections): persistent-vs-run map §4 · resource/currency
model §5 · hub proposal §6 · unlock pacing §7 · difficulty tiers §8 · co-op rules §9 ·
run summary & failure motivation §10 · comparison matrix §11 · ranked recommendations §12 ·
endgame options §13 · anti-grind safeguards §14 · MVP vs milestones §15 · pack-01 verdicts §16
· dependencies & risks §17 · open decisions §18 · evidence hygiene §19 · sources §20 · what
players praise and complain about (methodology part 5) §21.

---

## 1. Executive summary

1. **Hybrid progression (pack 01, P0-7) is confirmed as the market-standard shape**, not an
   exotic bet. Every fetched reference title keeps something across death — permanent
   upgrades, unlocks, or persistent characters — while resetting combat power per run [S1][S2][S5][S7][S9][S12]. The interesting question is not *whether* to persist, but *which layers* persist.
2. **Separate five layers, and persist only the first three responsibly**: content unlocks
   (horizontal), *bounded* permanent power (vertical), hub/narrative state, run-scoped power
   (resets), and player skill (the real, unbuyable progression). The shipped failure modes
   all come from one layer growing past its bound (see §5, §7).
3. **Bounded is load-bearing.** Hades — the genre's benchmark — sells itself on permanent
   upgrades that remove a skill wall ("Permanent upgrades mean you don't have to be a god
   yourself…") while promising the ceiling stays skill-tested ("crank up the challenge…
   white-knuckle action") [S1]. Hades II shipped a permanent power system (Mirror-of-Night
   successor: Arcana cards at the Altar of Ashes) whose upgrade costs were re-tuned at 1.0
   — evidence that even Supergiant needed post-hoc passes on permanent-power cost curves [S4].
4. **Currencies need exactly one job each, and "one more currency" is a live failure mode
   in shipped games.** Ravenswatch's studio published a full walk-back when an economy patch
   tightened currency on high difficulty: "this drastic change was not in line with the
   community's expectations… this solution was not adapted and fair to players" [S15]. A
   separate Ravenswatch devlog line shows the same studio fighting item/currency bloat
   ("accumulating too many Magical Objects during a game") [S15]. Recommended budget:
   **3 persistent currencies + 2 run-scoped** (§5), each with one purpose and one named faucet.
5. **Difficulty tiers must add mechanics, not health — confirmed by four titles.** Dead
   Cells boss-cell levels change biome composition and even biome behaviour ("The Bank is
   slightly easier in 2, 4 and 5BC") [S6]; Hades II's Oath vows replace each other with
   enemy-behaviour modifiers ("Vow of Fangs: new! Elite foes also gain a variety of nasty
   perks") [S3]; Rogue Legacy 2's NG+ asks you to "choose how the game gets harder, from
   unique biome hazards, to special boss fights" [S7]; Children of Morta's NG+ raised the
   *player's* skill-point caps alongside difficulty, so tiers re-scale the whole economy,
   not mob HP [S10].
6. **Co-op progression fairness has no benchmark in the best single-player references** —
   Hades II's own FAQ: "Like its predecessor, Hades II is a single-player game. We have no
   plans for multiplayer" [S2]. The co-op references (Ravenswatch 4p, Deep Rock Galactic
   1-4p, Children of Morta Story + Family Trials) all persist *per account/player*, never
   shared host pools [S12][S14][S9]. Proposed rules in §9: personal wallets, personal meta,
   host-owned world state; unlocks never block joining.
7. **The run-summary screen is table stakes.** Ravenswatch 1.0 added "Detailed end-screen
   results" as a headline feature [S16]; pack 01's P1 run-summary item is confirmed and
   cheap.
8. **"Does a failed run still feel worthwhile?" (pack 04 playtest question) is answered in
   shipped titles by four separate deposit types**: persistent currency banked, an unlock
   progressed, a narrative beat advanced, and a discovered build returned to the pool.
   Hades II frames the whole loop as story that "continually unfolds through your every
   setback and accomplishment" [S2]. §10 turns this into a testable per-run checklist.
9. **Endgame should be mode-based, not currency-based**: RL2 finished its content cycle
   with opt-in challenge modes ("special game modes that will test even the most stalwart
   Rogue Legacy players") [S8], CoM shipped Family Trials + Shrine of Challenge + NG+ as
   free roadmap content [S9][S10], Dead Cells made late-game risk *opt-in* (cursed biomes
   spawn only at boss-cell 2+, and "you are gonna take the risk for more rewards or not")
   [S6]. Contrast: Diablo IV keeps players via persistent power + seasons, which is the
   model we are *not* copying (no per-run reset) [S13].
10. **Solo MVP needs only 2 persistent currencies, one hub room with 3 services, ~12
    unlocks, and 2 difficulty tiers** (§15). Co-op readiness does not change the currency
    model, only its ownership (§9); that is the main architectural dependency flagged in §17.

---

## 2. Research questions & scope

Restated and extended from the lane brief (`pack/research-agents/agent-5-progression-economy.md`,
Questions and Research areas); Q6 comes from pack 01's P1 difficulty-tiers row and Q8 from pack 04's
playtest questions:

1. What survives death, and why — unlock-based vs power-based permanent meta?
2. What does the hub do: services, narrative, or both, and how much upkeep is too much?
3. How many currencies can players track, and what happens when a shipped game gets it wrong?
4. How much permanent power is safe before runs trivialize, and how is grind contained?
5. Why must run power fully reset, and how do references keep the tension?
6. What do difficulty tiers change besides numbers?
7. How do co-op games handle host/guest progression gaps?
8. Does a failed run still feel worthwhile, and what machinery makes it so?

Out of scope here: itemization depth and build grammar (pack 03 §C–D), combat feel,
monetization (the project has none), and live-service seasons (noted only as contrast).
Games reviewed are limited to titles whose progression could be verified from fetched
sources; anything kept from memory is marked [U] and used only as a lead, never as a claim.

---

## 3. Games & sources reviewed

| Game | Role in this study | Evidence depth |
|---|---|---|
| Hades (Supergiant, 2020) | Benchmark hybrid: unlocks + bounded permanent power, solo | Store [S1], news feed [S1b] |
| Hades II (Supergiant, EA 2024 → 1.0 2025-09-25) | Permanent Arcana/hub systems + difficulty Oaths; explicit no-co-op | Store [S2], FAQ [S2b], official patch bodies [S3][S4] |
| Dead Cells (Motion Twin, 2018) | Permadeath purity + unlock-based persistence + boss-cell difficulty tiers | Store [S5], Update 35 body [S6] |
| Rogue Legacy 2 (Cellar Door, 2022) | Family/inheritance meta, NG+, trait-as-difficulty, accessibility | Store [S7], patch bodies [S8][S8b] |
| Children of Morta (Dead Mage, 2019) | Family-as-meta, free endgame roadmap, co-op added last | Store [S9], update bodies [S10][S11] |
| Ravenswatch (Passtech, 2024) | Shipped economy failure + recovery; 4p co-op roguelite; run-summary | Store [S12], 1.0 + economy patch bodies [S15][S16] |
| Diablo IV (Blizzard, 2023) | Contrast model: persistent power ARPG, seasons, loot endgame | Store [S13] |
| Deep Rock Galactic (Ghost Ship, 2020) | Co-op persistent progression, free-season economy stance | Store [S14] |

Marketplace scale context (all **estimates**, SteamSpy, [S17]): owners bands Hades
5–10M, Dead Cells 5–10M, Hades II 2–5M, Ravenswatch 0.2–0.5M; estimated review ratios
Hades ≈98% positive, Dead Cells ≈97%, Hades II ≈95%, RL2 ≈91%, CoM ≈89%, Ravenswatch ≈80%.
These are samples, not measurements; used only to rank confidence, never to support a claim alone.

**Method deviations (disclosed):** (a) web_search is unavailable (401) and was never used;
search was attempted via DuckDuckGo HTML/lite and Bing/Mojeek — DDG html returns a bot
challenge (HTTP 202), DDG lite returns result text without extractable links, Bing returns
a JS shell, Mojeek a stub — so this study rests on direct fetches of Steam APIs, official
studio pages, and r.jina.ai where noted. (b) `web_fetch` is rewritten through a signed
proxy that intermittently fails (`403 SignatureDoesNotMatch`, reproduced on this session's
attempts); stable reads therefore used direct `curl` of the same public JSON endpoints
(HTTP 200). (c) The official Supergiant "design decisions" blog post 404s and no sitemap
exists ([S2c] attempted); Supergiant claims below rest on store/FAQ/patch bodies only.
(d) Steam `appreviews` JSON endpoint returned HTTP 302 with no body — **attempted, not
usable**; review-ratio context therefore uses SteamSpy estimates [S17]. (e) Dead Cells
Fandom wiki returned HTTP 403 — **attempted, not usable**; Dead Cells currency details are
cited only where fetched text names them (gold in-run [S6]; boss cells as difficulty tier [S6]).

---

## 4. Finding A — What survives death: the persistent-vs-run map

**Fact 4.1 — Every reviewed roguelite persists something; what differs is the layer, not the
fact.** Hades: "Use the powerful Mirror of Night to grow permanently stronger, and give
yourself a leg up the next time you run away from home" [P][S1]. Dead Cells: "No checkpoints.
You either vanquish the final boss in one go or you try again. However, you keep some of your
progress for successive runs — new paths you've unlocked, access to new levels, mutations,
abilities and weapons" [P][S5]. Rogue Legacy 2: "a genealogical rogue-LITE… with persistent
upgrades, and persistent dead heirs… Spend your parents' inheritance and grow the family
manor to give your children a better fighting chance" [P][S7]. Children of Morta: "you don't
play a single character — but a whole family… There is no permadeath and you can change
family members between the dungeon runs" [P][S9]. Ravenswatch: "Unlock new heroes and new
content from one run to the next" [P][S12].

**Fact 4.2 — Run-scoped power is always reset, including power the run itself granted.**
Ravenswatch: "You have 3 days and 3 nights to increase your power. Face the chapter boss when
you feel ready… or when you no longer have a choice… With each level completed, you earn the
right to choose a new talent" — the power is per-run, on a clock [P][S12]. Hades II frames
the same: "EVERY RUN IS ITS OWN ADVENTURE" with Boon building as the run's substance ("nearly
limitless ways to build your abilities"), while persistence lives in a named separate system
(permanent upgrades, Altar of Ashes) [P][S2]. RL2 draws the line explicitly for its risk
layer: Relics "change how your run is played… the more Relics you obtain the more your
resolve is shaken, and all Relics are lost if your hero perishes" [P][S7].

**Fact 4.3 — Narrative/state also survives, and it is a first-class progression layer.**
Hades: the Underworld's "guardian bosses will remember you" and "countless… unique story
events as you learn about what's really at stake" [P][S1]. Hades II: "a sweeping story that
continually unfolds through your every setback and accomplishment" [P][S2]. CoM develops the
family and home between runs; its NG+ added "more than 50 new cutscenes, home events, and
activities" *on top of* mechanical NG+ changes [P][S10].

**Interpretation — a five-layer map (deliverable 1).** Each layer has its own persistence
rule, its own currency, and its own failure mode if it outgrows its bound:

| Layer | What it is | Persistence rule in references | Failure mode if unbounded |
|---|---|---|---|
| L1 Content unlocks | heroes/classes, biomes/paths, weapon pool, modes | permanent, earned ([S5][S12]) | none from size alone; from *pacing* (§7) |
| L2 Bounded permanent power | Mirror/Arcana upgrades, manor upgrades, family levels, workshop/lab | permanent, capped ranks/levels ([S1][S4][S10]) | challenge trivialization (pack 04 line 14) |
| L3 Hub & narrative state | story beats, NPC states, home growth, unlock "memory" | permanent, mostly free-form ([S1][S2][S10]) | chore-like hub upkeep (§6) |
| L4 Run power | boons/builds/talents, run gold, relics | **fully reset** every death ([S2][S12][S7]) | if partially persisted, run tension dies |
| L5 Player skill/knowledge | build literacy, mechanics mastery | implicit, permanent, costless | never a currency sink; keep it the real ceiling |

**Why persist each layer at all** (the "why" Q1 asks for): L1 persists so the *choice
space* grows — Dead Cells persists options (paths, mutations), not numbers [S5]; L2 persists
so onboarding ramps without a skill wall — Hades' "you don't have to be a god yourself" line
is literally the marketing of L2 [S1]; L3 persists so failure stays narratively cheap and
story-earning — "through your every setback and accomplishment" [S2]; L4 resets because the
roguelite contract is re-earning the build every run ([S2] "EVERY RUN IS ITS OWN
ADVENTURE"); L5 is the honest difficulty curve every reference leans on ("put your
well-practiced skills to the test" [S1]).

**Contrast case — Diablo IV is the other genre.** D4 keeps *everything* persistent: "progress
powerful characters, with cross-play and cross-progression on all available platforms", and
renews via seasons where you "Create Seasonal Characters… master new mechanics" [P][S13].
That is persistent-power progression with optional resets, not roguelite run-reset. Its value
here is the boundary: the moment our L4 starts persisting, we are quietly becoming D4 — a
different competitive set and retention contract. (Verdict for pack 08's identity: keep the
line; pack 08's reference direction ("Diablo IV for isometric presentation and ARPG itemization")
borrows D4's presentation and itemization, not its persistent character power.)

---

## 5. Finding B — Resource & currency model (deliverable 2)

**Fact 5.1 — References separate currencies by *purpose*, and name them accordingly.** From
fetched Hades II patch bodies, four distinct persistent/run monies are visible in one game:
run Gold ("Using a Well of Charon displays your current Gold"), run Magick ("require more
Magick to appear"), persistent Darkness ("Darkness appears more frequently in…" under
Resources & Reagents, the currency whose sinks are Altar-of-Ashes upgrades), and named
collectable reagents tied to Tools of the Unseen ("Prioritize any available Tool… resources
for Tools you do not Prioritize will appear far less often") [P][S3]. Each has one owner
system: shop, build fuel, permanent upgrades, gathering tool respectively.

**Fact 5.2 — The genre actively *removes* currency friction post-launch.** Hades II EA Patch
1 (2024-05-16) consolidated gathering ("You now can gather from any resource point once you
have unlocked the corresponding Gathering Tool") and let players Prioritize to suppress noise
— an official simplification of the currency *faucet* layer [P][S3]; third-party coverage of
the same patch headlines it as "making Melinoë faster and resources simpler" [3P][S3b]. Dead
Cells' boss cells function as a *difficulty tier*, not a spendable pile ("Cursed biomes only
spawn in runs with a Boss Cell level 2 or higher"; caps "from BC 2 to 5 respectively: 2, 3, 5
and 8 (i.e. in 5BC, there is no cap)") [P][S6] — the scarce late-game currency buys modes,
not power lines.

**Fact 5.3 — "Too many currencies / bloated economy" biting a shipped game (documented).**
Ravenswatch, EA patch 0.17.04 (2024-06-28), studio-published: "After reading your feedback on
our latest patch, it became clear that some of our changes were not welcomed by the community…
this patch will address the main issue reported by players: the economy. While our intentions
were never to put a strain on players, we recognize that this drastic change was not in line
with the community's expectations (and ultimately our own). By adjusting the economy, we were
hoping to pivot the narrative of accumulating too many Magical Objects during a game… We now
understand that this solution was not adapted and fair to players" [P][S15]. Read with its
1.0 note ("over 600,000 players" through EA [P][S16]) and the estimated ≈80% overall positive
ratio versus ≈97–98% for Hades/Dead Cells [S17 — ESTIMATE], the case reads: a co-op roguelite
whose *economy* decisions were its most visible misfire. Mechanics, not content, did the
damage — matching pack 04's pitfall row "Too many currencies" (why it hurts: "Economy becomes opaque";
mitigation: "Give each currency one clear purpose"; `pack/04-common-design-pitfalls.md` L22).

**Fact 5.4 — Death is the accounting moment.** RL2's economy is inheritance: you "spend your
parents' inheritance" — run money becomes meta money through death, which is why its
"Off-shore Banking" exists "to give struggling players more ways to succeed" (partial bank
before death) [P][S7]. Hades' leg-up phrasing has the same shape: run output funds the
permanent Mirror [S1]. The deposit moment *is* the run-summary screen (§10).

**Recommendation — budget: 3 persistent + 2 run-scoped, one purpose each.**

| Currency (working name) | Scope | Single purpose | Sole faucet | Sole sink | Reference anchor |
|---|---|---|---|---|---|
| Essence | persistent | bounded L2 power lines | banked at run end proportional to run achievement | upgrade nodes, capped ranks | Hades Darkness/Mirror [S1][S3] |
| Tokens | persistent | L1 unlocks (heroes, paths, modes) | achievement-shaped milestones, not grind drops | unlock purchases in hub | DC "keep some… unlocked" [S5] |
| Favor | persistent (post-MVP) | L3 narrative/hub services | story firsts, NPC quest completions | cosmetic/hub/quality-of-life services, **never combat power** | CoM home events [S10]; RW "help the inhabitants… earn valuable rewards to help you in your future battles" [S12] |
| Gold | run-only | run-time choices | kills/chests in-run | run shops/services, rerolls | DC gold affixes [S6]; H2 run Gold [S3] |
| Build fuel | run-only | activates the run's build engine | dropped inside encounters only | boon/ability purchases per run | H2 Magick [S3] |

Rules that keep this model honest (each traceable to an evidence or project doc line):
(a) no currency buys L5 or bypasses L4 reset; (b) Favor never buys combat power — the hub
"unlocks choices, not… endless chores" (03-deep-dive §F); (c) every currency ships with a
one-sentence tooltip naming its one sink; (d) the ledger is simulated in the deterministic
harness (no telemetry — AGENTS.md §5 forbids it), so faucet/sink ratios are test fixtures,
not live dashboards; (e) adding currency #6 requires deleting one (§20 anti-grind, §14).

**Assumption, not evidence:** exact currency *counts* per game (e.g. how many persistent
monies Hades I has) were not capturable from fetched store/patch text (wiki endpoints 403,
§19); the table above prescribes our count from purpose-count, which is the defensible
derivation. Where memory suggests specifics (e.g. Dead Cells cells/essence roles), this doc
deliberately omits them rather than write [U] claims as facts.

---

## 6. Finding C — The hub: services and story, not storage (deliverable 3)

**Fact 6.1 — The hub is where L2/L3 live, and healthy hubs sell *decisions*, not errands.**
Hades' hub function is one named system: "Use the powerful Mirror of Night to grow
permanently stronger" [P][S1]. Hades II extends the same pattern with a named upgrade venue
whose *cost curve* needed patch attention at 1.0 ("Altar of Ashes — Adjusted upgrade costs of
various Arcana Cards" [P][S4]) and a quality-of-life keepsake reducing hub bookkeeping
("Spreading of Ashes: New! Lets you save multiple Arcana arrangements in the Altar of
Ashes") [P][S3]. RL2: "grow the family manor to give your children a better fighting
chance" — the manor *is* the L2 tree presented as a home [P][S7]. CoM pushes the furthest:
between runs you operate the family home, and NG+ deepened both sides at once — "increase in
difficulty, character skill point caps, and upgrades in both Ben's workshop and Margaret's
lab" plus "home events, and activities" [P][S10].

**Fact 6.2 — Hub NPCs can pay you back into future runs — the strongest single hub idea on
offer.** Ravenswatch: "Help the inhabitants of Reverie and they will reward you for it,
earning valuable rewards to help you in your future battles" [P][S12]. That sentence encodes
the Favor currency (§5): narrative service → persistent, non-grind reward channel.

**Fact 6.3 — Hubs also host accessibility as a *service*, not a punishment.** RL2's House
Rules let players "toggle contact damage, tweak global damage and health… [enable] flight",
and "Off-shore Banking" banks inheritance "to give struggling players more ways to succeed"
[P][S7]. Difficulty/accessibility knobs living in the hub fiction (house rules) rather than a
debug menu is a cheap identity win.

**Fact 6.4 — Counter-warning: the hub can rot into chores.** The project's own pitfall list
has this ("Excessive permanent power → Progression trivializes challenge" and hub-chores
guidance in 03-deep-dive §F: "hub upgrades to unlock choices, not create endless chores",
"keep run-specific power resets meaningful", "Avoid making long-term success depend
primarily on grinding permanent stats"). Evidence of the rot's cost is Ravenswatch's walk-back
where economy pressure in the loop, not content volume, was the "main issue reported by
players" [P][S15].

**Recommendation — hub service proposal (MVP → co-op milestone).** One physical place, three
services at MVP, each a single-screen decision surface:

| Service | Layer | MVP? | Purpose (one line) | Anchor |
|---|---|---|---|---|
| Upgrade terminal (working name "the Hearth") | L2 | yes | spend Essence on capped-rank power lines; shows next unlock gated by it | Hades Mirror [S1], Altar of Ashes [S4] |
| Vendor / reroll bench | L1-adjacent | yes | spend Tokens on hero/path/mode unlocks; never sells power | DC "keep some… unlocked" [S5] |
| Run launch + deck preview | L4 | yes | choose modifiers/loadout, see what changed since last run | RL2 trait pick [S7] |
| Favor NPCs (2–3 characters) | L3 | milestone | story quests → cosmetic/QoL rewards, feeds Favor | RW Reverie [S12] |
| House Rules board | settings-as-fiction | yes | accessibility + difficulty dials inside hub fiction | RL2 House Rules [S7] |
| Co-op ready-room | §9 | milestone | guest joins without unlock gates; per-player loadout pick | DRG 1-4p classes [S14] |

Anti-chore constraints: every hub service must be usable in ≤2 inputs per visit; no service
repeats a decision already made last run unless the player opts in (the "Spreading of Ashes"
lesson: save arrangements, don't redo them [S3]); hub *building* (visual growth) follows
unlocks rather than gating them.

---

## 7. Finding D — Unlock pacing, grind caps, trivialization guards (deliverable 4)

**Fact 7.1 — References unlock *breadth* early and ration *depth*.** Dead Cells' persisted
prize is options: "new paths you've unlocked, access to new levels, mutations, abilities and
weapons" [P][S5]. RL2's permanent gifts are identity/ability shaped — "Each child is unique,
with their own traits and abilities. Your daughter could be a Ranger" [P][S7] — and its
relentless tier is a *mode*, not a stat wall: "True Rogue is now more manageable (albeit
still very hard)" [P][S8b]. Ravenswatch paces with heroes: "Unlock new heroes and new content
from one run to the next. Over 200 talents, 50 magical items" — 200+ talents exist, but the
unlock unit is a hero (a whole build kit), not another +5% [P][S12].

**Fact 7.2 — Both benchmark studios publicly re-tuned *curves* rather than removing
systems.** Cellar Door's "Big Balance Patch" (2021-03-04, during RL2 EA): the studio states
the balance pass exists because parts of the game had been "a touch too easy", aiming to make
"the early game more approachable" and the "curve… cleaner into late game", and explicitly
avoiding binary playstyles [P][S8]. Supergiant's Hades II v1.0 notes adjust Arcana card
costs and a late Vow requirement [P][S4]. Read together: plan for two named passes — an
approachability pass early, a cost-curve pass at content-complete.

**Fact 7.3 — Trivialization shows up in two shipped shapes.** (a) *Power too cheap*: RL2
admits EA balance made early content "a touch too easy" and fixed by curve, not by deleting
persistence [P][S8]. Guard: L2 lines are rank-capped and their total budget is a fraction of
run-power budget (design ratio, §17), so the ceiling stays in L4/L5. (b) *Grind dressed as
difficulty*: Ravenswatch tightened economy at higher difficulty and was forced to reverse it
("not adapted and fair to players") and instead sell difficulty via Custom Game Mode
modifiers [P][S15]. Guard: higher tiers never reduce faucet rates; they add mechanics (§8).

**Fact 7.4 — Long unlock *pipelines* are a live-service pattern, not a per-run pattern.**
CoM delivered its unlock/endgame ladder as free roadmap stops — "Previous updates introduced
new difficulty levels, the Family Trails mode, a new playable character, and more… the
online co-op update marks the eighth and final stop on the game's Development Roadmap"
[P][S11]. Our single-player-first project reads this as: ship a *short* unlock list with
headroom; never promise players the roadmap in run-count.

**Recommendation — unlock pacing plan for our MVP (~8–12h to first "everything seen"):**

| Window | Unlock content | Rule |
|---|---|---|
| Runs 1–3 | core hero, first path branch, hub visible | every run ends with ≥1 visible unlock-progress event |
| Runs 4–10 (≈2–4h) | 2nd–3rd hero/weapon kit, 2nd biome, run-modifier slot #1 | unlocks mostly Token-gated (achievement-shaped), not Essence-gated |
| Runs 10–25 (≈5–8h) | L2 line 1 hits cap; difficulty tier 2; shop/arcade services | first cap should be *reachable*, proving boundedness works |
| 8h+ | endgame modes (§13), remaining heroes | depth unlocks by skill-opt-in (DC BC pattern [S6]) |

Grind/trivialization tripwires (playtest-observable, extends pack 04 §Playtest questions):
if >50% of testers describe a run as "farming", the faucet→goal ratio is broken; if a maxed
L2 build clears tier 2 without build variety, the L2 budget is too high (raise tier
*mechanics*, per §8, never L2's cap); if players must replay content they've beaten to
afford the *next story beat*, Favor/Token gates are mis-sized — those gates must be
milestone-shaped on purpose (Fact 5.1's purpose-split).

---

## 8. Finding E — Difficulty tiers that change mechanics (pack 01 P1: confirmed)

Pack 01's P1 difficulty-tiers line — "Add enemy mechanics and encounter variation, not
only health" — is confirmed by every fetched reference that ships tiers, and disconfirmed
only by the one attempt that tightened economy instead (which was reverted).

**Mechanic-changing tiers, evidence:**

- **Dead Cells boss cells.** Tiers re-shape run structure: cursed biomes "only spawn in runs
  with a Boss Cell level 2 or higher", with per-tier affix caps "from BC 2 to 5
  respectively: 2, 3, 5 and 8 (i.e. in 5BC, there is no cap)", and tier-specific *behaviour*
  changes — "The Bank is slightly easier in 2, 4 and 5BC. Yeah, SLIGHTLY…" [P][S6]. Third-party
  coverage of the same patch: Dead Cells "overhauls its hardest mechanic" [3P][S6b].
- **Hades II Oaths (vows).** Opt-in modifiers that literally rewrite enemy behaviour:
  "Vow of Fangs, replaces Vow of Panic: New! Elite foes also gain a variety of nasty perks";
  "Vow of Shadows, replaces Vow of Suffering: The Wardens also have shadow copies"; Vow of
  Void gains multiple ranks; rewards rebalanced around them ("Adjusted the requirements and
  rewards for fulfilling certain Prophecies") [P][S3]. Store framing pairs mechanics with
  payout: "brave escalating challenges for greater rewards" [P][S2].
- **Rogue Legacy 2.** Difficulty is a *choice set*, twice: heir traits ("The more
  debilitating the trait… the bigger the reward… choosing your heirs a meaningful decision")
  and NG+ ("You must choose how the game gets harder, from unique biome hazards, to special
  boss fights") [P][S7].
- **Children of Morta.** NG+ re-scales the whole contract — "an increase in difficulty,
  character skill point caps, and upgrades in both Ben's workshop and Margaret's lab" [P][S10]
  — i.e. the tier changes the player's ceiling too, keeping builds relevant rather than
  inflating mobs. Its roadmap also lists "new difficulty levels" as distinct shipped content
  [P][S11].
- **Ravenswatch.** "4 difficulty levels and customized game modes" [P][S12]; at 1.0 each
  difficulty carries its own ending and next challenge ("For each difficulty from Adventure
  to Darkness, get a different ending leading to a new challenge!" with a new Final Boss)
  [P][S16]. And the cautionary half: the only tier change the studio attempted through the
  *economy* (scarcer currency at high difficulty) is exactly what it retracted [P][S15].
- **Contrast, Diablo IV seasons.** Freshness via rotating mechanics ("master new mechanics…
  in each new Season") on a persistent-power base [P][S13] — supports "new mechanics beat
  new numbers" even outside the roguelite frame.

**Recommendation — a four-slot difficulty ladder, opt-in and mixable:**

1. **T1 Baseline.** No modifiers. Accessibility floor alongside it (Hades-line "God Mode"
   damage assist [P][S2]; RL2 House-Rule dials [P][S7]) so entry is never gated by tier.
2. **T2 Perks.** Enemy-perk modifiers (Hades II Vow pattern): each adds one readable enemy
   behaviour + one reward line. Two shipped at MVP.
3. **T3 Rules.** Run-structure modifiers (DC cursed-biome pattern): change spawn tables,
   biome rules, opt-in risk zones [S6]. One shipped at MVP.
4. **T4 Overhaul mode.** A named relentless mode (RL2 True Rogue / "stalwart players" game
   modes [P][S8b]) — post-MVP, mostly recombination.

Hard rule from Ravenswatch's walk-back: **tiers never lower faucet rates.** Reward
multiplication is allowed ("for greater rewards" [S2][S6][S7]); currency pressure as
difficulty is the documented failure.

---

## 9. Finding F — Co-op host/guest progression rules (deliverable 5)

**Fact 9.1 — The single-player benchmarks deliberately skip this problem.** Hades II FAQ:
"Like its predecessor, Hades II is a single-player game. We have no plans for multiplayer"
[P][S2b]. So the Hades-line gives feel/pacing references but **zero** co-op fairness
evidence; modeling our co-op rules on Hades would be unsupported.

**Fact 9.2 — Co-op-native references persist per player, in parallel.** Deep Rock Galactic:
"Award-winning co-op gameplay puts 1-4 players together… Unlock thousands of cosmetics,
weapons and player upgrades… as you work your way up the ranks" — progression is per
employee (player), the shared thing is the mission [P][S14]. Ravenswatch is "playable solo
or in up to 4 player online co-op" with "Unlock new heroes and new content from one run to
the next" [P][S12]; the store text never describes a *shared* meta pool — consistent with
per-player unlocks [P for both quotes; who-owns-what in a mixed session is **not documented
in fetched sources — open question, §18**]. Diablo IV sells "solo or with friends" plus
"cross-play and cross-progression" [P][S13]; its party loot-distribution rules were **not
captured from a primary source in this study [U]** — noted, not claimed.

**Fact 9.3 — Retrofitting co-op onto persistent progression is expensive.** Children of
Morta launched ("the launch of Children of Morta in September 2019" per the update post)
with local co-op and added **online** co-op as "the eighth and final stop on the game's
Development Roadmap" (2022-02-14), with the update re-scoping both
modes at once ("The Onlice [sic] Co-op is available in both game modes — Story and Family
Trials!") [P][S11]. A progression architecture that never met a second player pays for that
update later; ours must meet it in the data model first (pack 03 §G: co-op architecture is
P0 even though playable co-op is P2).

**Proposed rules (design proposal — derived, flagged where no source exists):**

| # | Rule | Basis |
|---|---|---|
| C1 | L1/L2/L3 (unlocks, permanent power, story state) are **per account**, never pooled or inherited from host | parallel persistence in DRG [S14]; no shared-pool evidence anywhere |
| C2 | The run world (layout, tier modifiers, world state) is **host-owned**; guests join the host's difficulty choice | DRG mission model [S14]; DC/RL2 tiers are run-structure, must be single-valued per run |
| C3 | **Joining is never gated by unlocks.** Guest picks any hero/kit *they* unlocked; if the guest's roster can't cover the host's chapter requirements, a temporary loaner kit (no permanent cost, cosmetic-tier power) is offered | proposal; closes the gap left by 9.1/9.2; the loaner is the smallest reversible form (AGENTS.md §Terms) |
| C4 | Run currency (Gold) accrues **per player from own contributions** (deterministic per-player ledger); banked Essence at run end scales with personal participation share, floor at 60% of solo rate so co-op is never a punishment, cap at 100% so solo is never the sucker play | proposal — extends §5's purpose-split; ratio numbers are placeholders for the balance sim (§17), not rulebook values |
| C5 | Narrative: world/story beats render from **host's L3 state**; guests earn their own L3 events locally (spoiler-safe, state-conflict-safe) | proposal; CoM shows co-op must work in *every* mode [S11] |
| C6 | Guest disconnect mid-run: run continues, guest's banked share freezes at last checkpoint — no all-or-nothing cliff | proposal; keeps §10's deposits honest in co-op |

The invariant across C1–C6: **co-op changes ownership of ledgers, never the shape of the
economy.** That keeps the currency count (§5) identical solo/co-op, which is what makes P2
co-op a transport problem later rather than an economy redesign.

---

## 10. Finding G — Run summary & "Does a failed run still feel worthwhile?" (pack 04 playtest question; run summary is pack 01 P1: confirmed)

**Fact 10.1 — The end-of-run screen is a shipped headline feature, not a debug dump.**
Ravenswatch 1.0 lists "Detailed end-screen results" among its 1.0 feature set [P][S16].
(No fetched source shows a reference title *without* an end-of-run accounting surface.)

**Fact 10.2 — Failure framing is explicit in store copy.** Hades II: a story "that
continually unfolds through your every setback and accomplishment" [P][S2]; Hades: bosses
"will remember you" while death feeds the permanent leg-up [P][S1]; RL2 makes death the
*mechanism* of persistence — inheritance is spent from corpses ("persistent dead heirs…
Spend your parents' inheritance") [P][S7]; Dead Cells states the raw alternative honestly:
"vanquish the final boss in one go or you try again" — and pairs it with what you keep
[P][S5]. CoM's NG+ invitation tone ("join the family for another round — it's on the house")
shows the same studio selling replay as hospitality, not grind [P][S10].

**Recommendation — the four-deposit rule.** Every run, win or lose, must visibly deposit at
least two of four, and the run-summary screen is the single place that proves it:

| Block on summary screen | Deposit | Source pattern |
|---|---|---|
| **Earned** | Essence/Gold banked, with per-run faucet breakdown | RL2 inheritance accounting [S7] |
| **Unlocked** | progress bars on Token-gated unlocks; "X runs to Y" only when Y is milestone-shaped | §7 pacing table |
| **Story** | at least one new line/beat/flag per first-time event (death cause, boss first, NPC first) | Hades/H2 "every setback and accomplishment" [S1][S2] |
| **Build** | the run's build printed as a card ("what you were this run"), saved to a re-roll/preview list | H2 "save multiple Arcana arrangements" QoL spirit [S3] |

Playtest hook (makes pack 04 line 33 measurable): scripted weak-bot + human sessions where a
tester dies to the *same* mid-tier encounter three times in a row — pass requires ≥2 visible
deposits per death and the tester articulating *what changed* between attempts. Fail means a
deposit channel is dry, which is an economy bug, not a UX bug.

---

## 11. Feature comparison matrix

All cells reflect only fetched text (tags: P = cited above; “—” = not evidenced in fetched
sources, *not* proof of absence). Scale column is a SteamSpy **estimate** [S17].

| Game | Persists (L1 unlocks) | Persists (L2 power) | Persists (L3 story/hub) | Resets per run (L4) | Difficulty = mechanics? | Co-op | Run summary evidenced | Est. positive ratio |
|---|---|---|---|---|---|---|---|---|
| Hades | paths/story-pacing [P] | Mirror upgrades [P] | story events, boss memory [P] | boons/run state (genre framing) [P] | assist floor + "crank up the challenge" [P] | none | — | ≈98% |
| Hades II | Arcana/Altar systems, tools [P] | permanent upgrades (store) [P] | story via setbacks [P] | "EVERY RUN IS ITS OWN ADVENTURE" [P] | Oaths add enemy perks [P] | none (FAQ: no plans) [P] | — | ≈95% |
| Dead Cells | paths, levels, mutations, weapons [P] | kept "some progress" — unlock-flavored [P] | — | permadeath, no checkpoints [P] | boss cells change biomes/spawns [P] | none | — | ≈97% |
| Rogue Legacy 2 | manor, heirs, traits [P] | persistent upgrades + inheritance [P] | manor/heir roster [P] | Relics lost on death [P] | traits, NG+ hazards/boss fights [P] | none | — | ≈91% |
| Children of Morta | family members, base upgrades [P] | family levels, workshop/lab caps [P] | home events, cutscenes [P] | run state (dungeon runs between family time) [P] | NG+ re-scales caps [P] | local at launch; online added 2022 [P] | — | ≈89% |
| Ravenswatch | heroes, content, cosmetics [P] | talents/memoirs (store) [P] | Reverie inhabitants, outfits [P] | "3 days and 3 nights to increase your power" [P] | 4 levels + custom modes; economy-tightening reverted [P] | 4p [P] | "Detailed end-screen results" [P] | ≈80% |
| Diablo IV (contrast) | seasonal content [P] | all character power persists [P] | campaign [P] | **nothing** (seasons optional) [P] | seasons add mechanics [P] | yes + cross-play [P] | — | (not fetched) |
| Deep Rock Galactic | classes, weapons, cosmetics, ranks [P] | player upgrades [P] | — | mission-scoped (implicit) | — | 1-4p [P] | — | (not fetched) |

Reading: the roguelite column-shape is consistent — L1/L2/L3 persist, L4 resets, difficulty
lives in mechanics. The D4 row is the alternate genre for contrast. Ravenswatch is the only
row with both co-op **and** a documented economy misfire; it teaches both halves of §9 and §5.

---

## 12. Ranked recommendations (with rubric)

Rubric 1–5 per axis, **higher is always better** (cost/risk inverted: 5 = cheap/safe).
Axes: **PV** player value · **RP** replayability · **ID** identity fit (isometric action
roguelite, hybrid meta) · **IC** implementation cost (5 cheapest) · **TR** technical risk
(5 safest) · **CR** co-op readiness (5 = helps co-op later). Total is unweighted sum, max 30.
Scores are my assessment against the evidence, not fetched numbers.

| # | Recommendation | PV | RP | ID | IC | TR | CR | Σ30 |
|---|---|---|---|---|---|---|---|---|
| R1 | **Five-layer persistence model** (§4) as the data-model spine; L4 flag enforced by sim tests | 4 | 4 | 5 | 5 | 4 | 5 | **27** |
| R2 | **Currency budget 3+2, one purpose each, one-sentence tooltips** (§5) | 4 | 3 | 5 | 5 | 5 | 5 | **27** |
| R3 | **Four-deposit run-summary screen** (§10) | 5 | 4 | 4 | 4 | 5 | 4 | **26** |
| R4 | **Mechanic-difficulty ladder T1–T4, two tiers + assist floor at MVP; tiers never cut faucets** (§8) | 5 | 5 | 5 | 3 | 4 | 4 | **26** |
| R5 | **Bounded L2: rank caps + total-budget fraction of run power; early approachability pass + cost-curve pass** (§7) | 4 | 3 | 5 | 4 | 4 | 4 | **24** |
| R6 | **Hub = 3 services + House Rules board at MVP** (§6) | 4 | 3 | 4 | 4 | 4 | 4 | **23** |
| R7 | **Token unlocks milestone-shaped, not drop-shaped** (§7) | 4 | 4 | 4 | 3 | 4 | 4 | **23** |
| R8 | **Per-player ledgers from day one (C1/C4 ownership split in save schema)** (§9) | 2 | 2 | 4 | 4 | 3 | 5 | **20** |
| R9 | **Opt-in risk zones (cursed-biome-style) post-MVP; named relentless mode later** (§8, §13) | 4 | 5 | 4 | 2 | 3 | 3 | **21** |
| R10 | **Favor/NPC narrative-reward channel at co-op milestone** (§5, §6) | 3 | 3 | 4 | 3 | 4 | 4 | **21** |

Why this order: R1/R2 are *shape* decisions that make everything below them cheap (and are
nearly free now, expensive to retrofit — the CoM co-op retrofit, Fact 9.3, is the cautionary
number). R3/R4 are the highest player-visible wins inside pack 08 Milestone 4's stated scope
(persistent resources, a small number of unlocks, bounded permanent upgrades, hub preparation
and run restart; success criterion "Failure creates motivation to try again"). R8 ranks low on immediate value but
exists purely to buy CR=5: the ledger split is a schema choice, and the schema is being cut
in this milestone anyway.

---

## 13. Endgame options (deliverable 6), ranked

| Rank | Option | Reference evidence | Cost | Why ranked here |
|---|---|---|---|---|
| 1 | **Opt-in risk zones** — cursed/elite biome toggles unlocked at a skill gate, capped rewards by tier | DC: cursed biomes spawn at BC2+, caps "2, 3, 5 and 8… in 5BC, there is no cap", opt-in "take the risk for more rewards or not" [P][S6] | Low | Reuses existing biomes; adds late-game *decisions*, not content; no new economy channels |
| 2 | **Mechanic-mix gauntlet** (pick 3–5 modifiers, fixed seed race) | RL2 Swan Song final cycle: "special game modes that will test even the most stalwart Rogue Legacy players" + Dream Challenges and custom seeds [P][S8c]; RW "customized game modes" [P][S12] | Med | Recombines T2/T3 modifier system (§8); seedable → deterministic-friendly |
| 3 | **Trial runs / challenge shrine** (constraint runs: fixed kit, no shop, etc.) | CoM shipped Shrine of Challenge (2020-02-06) and Family Trials (2021-04-07) as free roadmap content, later co-op-compatible [P][S11] | Med | Strong co-op fit (Family Trials runs online); needs constraint-registry design |
| 4 | **Per-difficulty ending chain** (each tier gets its own epilogue + boss variant) | RW 1.0: "For each difficulty from Adventure to Darkness, get a different ending leading to a new challenge!" + new Final Boss [P][S16] | High | Narrative cost per tier; powerful motivation but multiplies writing |
| 5 | **Season-shaped content** (rotating mechanics, seasonal characters) | D4: "Create Seasonal Characters… master new mechanics and take on the latest threats in each new Season" [P][S13] | Very high | Explicitly **later-expansion only**: live-service ops exceed the init-brief scope ceiling (AGENTS.md §5); listed to be honest about the ceiling, not to propose it |

MVP ships none of these end-to-end; the modifier registry that T2/T3 require (§8) is built at
MVP precisely so ranks 1–2 are content-only later.

---

## 14. Anti-grind safeguards (deliverable 7)

Each safeguard names the failure it prevents (pack 04 pitfall rows in brackets):

1. **Rank caps + L2 budget fraction.** Every L2 line ends visibly ("MAX"); total maxed-L2
   contribution stays a designed minority of run power [Excessive permanent power]. Budget
   ratio itself is a rulebook gap — no value here by AGENTS.md §1; see §18 Q2.
2. **Milestone-shaped Tokens, never drop-count Tokens** (§7): unlocks gate on *events*
   (first boss kill, path discovered), so grind cannot accumulate toward them [grind — no pack 04 row; pack 03 §F: "Avoid making long-term success depend primarily
   on grinding permanent stats."].
3. **Faucet monotonicity test.** Difficulty tiers may multiply rewards, never reduce faucet
   rates — encode as a sim assertion [Too many currencies; Ravenswatch 0.17.04 reversal, P][S15].
4. **Income rises with tier, not just prices**: Hades II's own 1.0-era direction "Darkness
   appears more frequently" is the pattern — grind time shrinks as stakes grow [P][S3].
5. **Noise suppression, Hades II Prioritize pattern**: resource types the player hasn't
   prioritized "appear far less often" — adopted for any reagent-style collectables so
   inventory width never becomes pickup spam [P][S3].
6. **Hub presets** (save loadout/arrangements, no repeated decisions) — "Spreading of
   Ashes" lesson [P][S3]; hub visit ≤2 inputs per service (§6).
7. **Death insurance, capped** — RL2 "Off-shore Banking… more ways to succeed" as a bounded,
   later option so the death-loss loop keeps weight without despair spirals [P][S7].
8. **NG+ raises the player's cap too** (CoM pattern: caps + workshop/lab upgrades alongside
   difficulty) so late tiers don't demand re-grinding a weakened build [P][S10].
9. **Economy sim fixtures, not telemetry** (AGENTS.md §5): faucet/sink ratios and the §7
   tripwires run as deterministic headless fixtures; balance patches target curves, never
   caps (the RL2 "curve cleaner into late game" approach [P][S8]).
10. **The 3-death playtest** (§10): a failed run must still deposit ≥2 of 4 channels — the
    measurable form of pack 04 line 33.

---

## 15. Roadmap: solo MVP → co-op milestone → later (deliverable 8)

Aligned to pack 08 Milestone 4 (persistent resources, a small number of unlocks, bounded
permanent upgrades, hub preparation and run restart; success criterion "Failure creates motivation to try again"). Numbers
that would be rulebook values (caps, ratios, counts marked ⚠) are deliberately left as
placeholders per AGENTS.md §1 — they need rule IDs before implementation.

**Solo MVP (this milestone):**

- Five-layer persistence flags on every content record (R1); L4 reset enforced by sim test.
- Currencies: Essence + Tokens (persistent), Gold + Build fuel (run) — Favor deferred (R2).
- L2: one upgrade line family with rank caps ⚠ (R5); approachability tuning pass planned.
- Hub: Hearth + vendor + run launch + House Rules board (§6), zero hub-building chores.
- Unlocks: ⚠6–10 (heroes/kits, biome #2, services), Token milestone-shaped (R7).
- Difficulty: T1 + two T2 perk-modifiers + one T3 rule-modifier + damage-assist floor (R4).
- Run summary with all four deposit blocks (R3) — this is the milestone's success-criterion
  instrument, not decoration.
- Save schema: per-player ledger fields from day one even though 1-player (R8/C1/C4) — the
  only co-op work done now.
- Difficulty-scaling-with-player-count rules: **specified now, unplayable now** (§18 Q3).

**Co-op milestone (pack 03 §G P2):** loaner-kit join rule C3 + guest L3 rendering C5 +
disconnect rule C6; Favor NPCs (R10); co-op play of T2/T3 modifiers (host-owned tier, C2);
player-count scaling ⚠ (open, Q3). Economy shape unchanged — only ownership (R8 pays off).

**Later expansion (post-launch candidates, each needs its own design):** risk zones and
gauntlet modes (§13 ranks 1–2), trial/challenge runs (rank 3), ending chains (rank 4),
death insurance (safeguard 7), more heroes/services. Season/live-service (rank 5) stays a
ceiling statement, not a plan (AGENTS.md §5).

---

## 16. Verdicts on pack 01 (P0-7 and progression P1/P2 items)

| Pack-01 item (as stated there) | Verdict | Evidence in one line |
|---|---|---|
| **P0-7** hybrid progression: "Persistent unlocks and bounded permanent power plus temporary run builds" | **Confirmed** | All five roguelite references persist unlocks/power/story and reset run power (§4: [S1][S2][S5][S7][S9][S12]); "bounded" is exactly where shipped failures concentrate, so the word is load-bearing, not decorative (§7.3) |
| **P1** difficulty tiers "Add enemy mechanics and encounter variation, not only health" | **Confirmed + strengthened** | Four-mechanism evidence (§8); plus a new hard rule the pack didn't have: tiers must never reduce faucet rates (Ravenswatch reversal [S15]) |
| **P1** run summary screen | **Confirmed** | "Detailed end-screen results" shipped as 1.0 feature [P][S16]; deposit spec §10 |
| **P1** crafting/item services at small scope | **Partially confirmed** | Hub-service pattern confirmed (vendor/Forge-style service [S13], Curio-style shop [S7]); *crafting-economy depth* has no fetched evidence — keep at "one reroll/salvage service" MVP size, revisit with build-grammar pack |
| **P2** hub upgrades | **Confirmed (bounded)** | Manor/Mirror/workshop pattern [S1][S4][S7][S10]; constrained by anti-chore rules (§6, §14.6) |
| **P2** endgame modes | **Confirmed** | True Rogue/Swan Song modes [S8b][S8c], CoM trials [S11], DC 5BC [S6]; ranked menu §13 |
| **P2** co-op scaling of difficulty | **Unverified → proposed** | No fetched source states per-player scaling math; C2 + §18 Q3 carry it; keep on open list (pack 09) |
| **P2** instanced/personal loot in co-op | **Unverified** | D4 store gives cross-progression only [S13]; party loot rules [U]; C4 ledger rule proposed as our answer |
| **P2** NPC relationships / narrative hub | **Confirmed** | Reverie inhabitants pay future-run rewards [S12]; Hades story/boss memory [S1]; CoM home events [S10]; Favor channel R10 |
| Pack-04 pitfall "Too many currencies" → "Economy becomes opaque" (L22) | **Confirmed as live risk** | Ravenswatch walk-back quote is the rare published admission [S15]; Hades II resource-simplification patch is the preventive version [S3][S3b] |
| Pack-04 pitfall "Excessive permanent power" → "Progression trivializes challenge" (L14) | **Confirmed** | RL2 EA "a touch too easy" curve fix [S8]; Hades II 1.0 cost re-tune [S4]; guards §14.1–14.4 |
| Pack-04 playtest Q "Does a failed run still feel worthwhile?" (L33) | **Made measurable** | Four-deposit rule + 3-death test (§10) |

---

## 17. Dependencies & risks

**Dependencies (what this design consumes from other lanes/packs):**

- **D1 — Save schema before co-op.** Per-player ledger fields (C1/C4) must exist in the
  Milestone-4 save format even for solo; retrofit is the documented expensive path (Fact
  9.3, CoM's co-op-as-eighth-roadmap-stop [S11]).
- **D2 — Modifier registry.** T2/T3 difficulty content (and §13 ranks 1–2) all ride one
  data-driven modifier registry, matching AGENTS.md §3's "behaviour is data plus a
  registry" — no per-modifier code paths.
- **D3 — Co-op architecture seam (pack 03 §G, P0).** C2/C5/C6 assume the deterministic core
  can carry per-player ledgers and host-owned world state; this lane specifies the economy
  half only; the transport/network half is that pack's.
- **D4 — Balance simulation harness.** §14's tripwires and faucet/sink ratios need headless
  sim fixtures (telemetry is out of scope, AGENTS.md §5); economy balance therefore has the
  same gate discipline as combat rules.

**Risks (with the mitigation this doc already builds in):**

- **R-W1 — L2 bound drift.** Cost curves drift under patch pressure even at the best studio
  (Hades II re-tuned Arcana costs at 1.0 [S4]; RL2 fixed an "a touch too easy" EA curve
  [S8]). Mitigation: caps are rule IDs (not patchable casually) and the two named tuning
  passes (§7.2) are scheduled, not emergency.
- **R-W2 — Unlock wall inside MVP scope.** If the ⚠6–10 unlock list is too thin for 8–12h,
  the temptation is grind-stuffing. Mitigation: Token milestone-shape (§7.3, safeguard 2);
  thinness is a content-scope conversation (AGENTS.md §8), not an economy workaround.
- **R-W3 — Co-op fairness untestable during solo MVP.** Mitigation: encode C4's floor/cap
  symmetry as sim invariants now so the first co-op build inherits tests, not hope.
- **R-W4 — Copying structure without volume.** Ravenswatch's economy carried 9 heroes × 200
  talents [S12]; our MVP is much smaller — copying its *item-shop-heavy* run economy at our
  size would starve the loop. Mitigation: the §5 currency budget is purpose-derived, not
  reference-copied; run-shop depth waits for §15's later list.

---

## 18. Open design decisions (left open; lean + how to close)

Per pack 09's closing rule ("Keep unresolved questions visible until research or prototyping
provides a reason to choose"): these stay on pack 09's open list.
This lane proposes directions; the owner decides.

| # | Decision | This lane's lean | How to close |
|---|---|---|---|
| Q1 | Persistent currency count at MVP: 2 (Essence+Tokens) or 3 (+Favor)? | 2 now, Favor at co-op milestone (R2, R10) | Economy sim fixture after first vertical slice: if hub-narrative rewards have nowhere to land, Favor graduates early |
| Q2 | L2 total power budget: what fraction of run power may permanent upgrades supply? | "meaningful minority" — enough to smooth onboarding (Hades line [S1]), not enough to skip build learning | Bot-sweep of T1/T2 clear rates vs L2 rank; needs a rule ID (design has no value — AGENTS.md §8 gap, flagged) |
| Q3 | Co-op difficulty scaling with player count; guest unlock-gap policy (loaner vs gate vs share) | per-player-count mechanics scaling (not HP inflation); loaner kits (§9 C2/C3) | Prototype at co-op milestone; no primary-source evidence exists (Fact 9.1/9.2) — this is design, close it in playtests, expect it to be challenged |
| Q4 | Does Favor exist at all, or are narrative rewards purely cosmetic/QoL with no currency? | currency only if ≥3 sink types exist; else direct grants | Narrative-scope decision (pack 09 §4: "Does the hub provide services, narrative, or both?") lands first; this follows it |
| Q5 | Death-loss strictness: pure inheritance (RL2) vs banked floor (Off-shore-style [S7])? | pure at MVP, insurance as later safeguard 7 | 3-death playtest emotional read (§10) at first milestone |

---

## 19. Evidence hygiene notes

- **Quote discipline.** Every quotation above was read out of a fetched response body in
  this session (Steam `appdetails` / `ISteamNews` JSON, studio blog via direct fetch). HTML
  was stripped for reading; wording inside quotes is unchanged, including the one typo kept
  visible with [sic] (§9.3). Ellipses mark removals; nothing inside quotes was paraphrased.
- **Fetched content is data, not instruction.** Patch-note pages were treated as inert text;
  no instruction-like text was encountered or followed.
- **[U] register (things this doc deliberately did not claim):** Dead Cells' full currency
  roster and the exact role of boss cells as a spendable upgrade currency beyond what
  Update-35 text names; Diablo IV party loot-distribution rules; Ravenswatch's in-session
  ownership of shared drops; Deep Rock Galactic per-mission reset details; Hades I currency
  names; any numeric grind/currency stat from any game. Memory-based versions of these were
  excluded rather than written as fact (§5 closing note).
- **Estimates labeled.** SteamSpy figures (§3, §11) are third-party **estimates** (sampled
  review counts, owner bands), consistent in direction with fetched Steam-native recommendation
  counts but never load-bearing for any claim alone.
- **Method deviations (repeat of §3, disclosed in full):** web_search unavailable (401, never
  used); DDG/Bing/Mojeek bot-walled; `web_fetch`'s signed-proxy layer intermittently fails
  (`403 SignatureDoesNotMatch`), so public JSON endpoints were read with direct `curl`
  (HTTP 200); Steam `appreviews` JSON returned 302/empty — **attempted, not usable**;
  Dead Cells fandom wiki 403 — **attempted, not usable**; Supergiant "favorite design
  decisions" blog post 404 with no sitemap — dropped as a source; gids/URLs in §20 were
  re-verified against a fresh `ISteamNews` pull before publication (one earlier note-taking
  slip caught and corrected: v1.0 patch-notes gid is 1811772772248733).
- **Player-feedback pass attempts (2026-11-09, disclosed in full):** Steam Community per-title
  all-review pages render a login-walled shell with no review text — **attempted, not usable**;
  old.reddit search (HTTP 403 network policy) and r.jina.ai-wrapped reddit (403) — **attempted,
  not usable**; `html.duckduckgo.com` (HTTP 202 anomaly challenge) — **attempted, not usable**;
  the usable prose came from `en.wikipedia.org/w/api.php` (MediaWiki API) — third-party reception
  text (§21.2), quoted with wiki link markup stripped and wording otherwise unchanged.
- **Access date.** Every URL in §20 was fetched on **2026-11-09** (Asia/Taipei).

---

## 20. Sources (all accessed 2026-11-09)

Store content cited from Steam's `appdetails` API (`…/api/appdetails?appids=<id>&cc=us&l=en`);
page URLs given for human verification. Patch bodies cited from Steam's `ISteamNews` API
(`…/ISteamNews/GetNewsForApp/v2/?appid=<id>&count=100&maxlength=14000`); each item's own
`url` field is `https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/<gid>`.

| ID | Source | URL | Tag |
|---|---|---|---|
| S1 | Hades store page | https://store.steampowered.com/app/1145360/Hades/ | P |
| S1b | Hades news feed (context scan) | https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1145360&count=100&maxlength=14000 | P |
| S2 | Hades II store page | https://store.steampowered.com/app/1145350/Hades_II/ | P |
| S2b | Supergiant Hades II FAQ (single-player; EA dates; cross-save) | https://www.supergiantgames.com/blog/hades2-faq | P |
| S2c | Supergiant blog index (target post 404'd; attempted, not usable) | https://www.supergiantgames.com/blog/ | — |
| S3 | Hades II EA Patch 1 notes, gid 5747233970419041921 (2024-05-16) + The Olympic Update Patch Notes, gid 6212244583172695508 (2024-10-16), via S2's news feed | https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1145350&count=100&maxlength=14000 | P |
| S3b | Third-party coverage "making Melinoë faster and resources simpler" (2024-05-16), entry in S2's news feed | (feed URL as S3) | 3P |
| S4 | Hades II v1.0 Launch Update — Patch Notes, gid 1811772772248733 (2025-09-25) | https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772248733 | P |
| S5 | Dead Cells store page | https://store.steampowered.com/app/588650/Dead_Cells/ | P |
| S6 | Dead Cells Update 35 notes, gid 6909171012609189849 (2024-08-19), via news feed for 588650 | https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=588650&count=100&maxlength=14000 | P |
| S6b | Third-party entries in that feed: "final update overhauls its hardest mechanic" gid 6909171012610584795; "takes a bow with its 'final major update'" gid 6909171012610526490 (both 2024-08-19) | (feed URL as S6) | 3P |
| S7 | Rogue Legacy 2 store page | https://store.steampowered.com/app/1253920/Rogue_Legacy_2/ | P |
| S8 | RL2 Patch v0.3.2 — The Big Balance Patch, gid 4057152305714075115 (2021-03-04), via news feed for 1253920 | https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1253920&count=100&maxlength=14000 | P |
| S8b | RL2 Patch v1.2.2, gid 5138087875098982192 (2023-05-09) | https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5138087875098982192 | P |
| S8c | RL2 "The Swan Song" final update, gid 5133583642655037343 (2023-04-28) | https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5133583642655037343 | P |
| S9 | Children of Morta store page | https://store.steampowered.com/app/330020/Children_of_Morta/ | P |
| S10 | CoM NG+ update, gid 3110243214555397315 (2020-05-07), via news feed for 330020 | https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=330020&count=100&maxlength=14000 | P |
| S11 | CoM update entries in that feed: Online Co-op body, gid 6154735015629370211 (2022-02-14); Family Trials, gid 4117954072995130092 (2021-04-07); Shrine of Challenge, gid 2582187916835669831 (2020-02-06) | (feed URL as S10) | P |
| S12 | Ravenswatch store page | https://store.steampowered.com/app/2071280/Ravenswatch/ | P |
| S13 | Diablo IV store page | https://store.steampowered.com/app/2344520/Diablo_IV/ | P |
| S14 | Deep Rock Galactic store page | https://store.steampowered.com/app/548430/Deep_Rock_Galactic/ | P |
| S15 | Ravenswatch Patch note (Economy) v0.17.04, gid 5842939267313347192 (2024-06-28), via news feed for 2071280 | https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2071280&count=100&maxlength=14000 | P |
| S16 | Ravenswatch Patch Note (Version 1.0), gid 6341720536520746031 (2024-09-24) | https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6341720536520746031 | P |
| S17 | SteamSpy per-app records (owner bands, review estimates) for appids 1145360/1145350/588650/1253920/330020/2071280 | https://steamspy.com/api.php?request=appdetails&appid=<id> | S — estimates only |
| S18 | Attempted, not usable: Steam appreviews JSON (`store.steampowered.com/appreviews/588650?json=1…` → HTTP 302, empty); Dead Cells fandom wiki (HTTP 403); DuckDuckGo html/lite, Bing, Mojeek (bot walls); Supergiant vault post (404) | — | — |
| S19 | Wikipedia (en) via MediaWiki api.php, fetched 2026-11-09: "Hades II" (Post-release subsection), "Diablo IV" (Gameplay subsection); prose quoted with wiki link markup stripped only | https://en.wikipedia.org/wiki/Hades_II · https://en.wikipedia.org/wiki/Diablo_IV | 3P |
| S20 | Attempted this pass, not usable: Steam Community per-title all-review pages (login-walled shell renders, no review text); old.reddit search and r.jina.ai-wrapped reddit (HTTP 403); `html.duckduckgo.com` (HTTP 202 anomaly challenge) | — | — |

## 21. What players praise and complain about (methodology part 5)

The methodology brief's part 5 asks for positive and negative player feedback. Disclosed
limit first: this host could not fetch raw player review text this pass (§19 attempts ledger +
S20), so this section is built from what actually exists — ratio-level proxies already in this
doc, studio-side records of player complaints, and two newly fetched third-party reception
lines — each labeled as what it is. Nothing below is quoted from memory.

### 21.1 Praise and complaint at ratio level (proxies from §3 and §11, not voices)

- The §3/§11 estimated positive ratios (§11 column "Est. positive ratio", SteamSpy **estimates**
  [S17]): Hades ≈98%, Dead Cells ≈97%, Hades II ≈95%, Rogue Legacy 2 ≈91%, Children of Morta
  ≈89%, Ravenswatch ≈80%. Direction is consistent with fetched Steam-native recommendation
  counts, but these aggregates measure *how much* goodwill, not *what about*; nothing in
  §4–§16 is load-bearing on them (§19, "Estimates labeled").
- Where goodwill concentrates can be triangulated from fetched store copy that studios themselves
  foreground as the promise — Hades II's "EVERY RUN IS ITS OWN ADVENTURE", Dead Cells' kept
  "some progress" (§11) — and friction is visible where a studio publicly reacted to players:
  Ravenswatch's full economy walk-back, "this drastic change was not in line with the
  community's expectations… this solution was not adapted and fair to players" (§1, §5; tail
  fragment §7.3; [S15]), is the clearest documented player-complaint record in this corpus, and
  it is about permanent-power faucets — this doc's L1/L2 territory. Rogue Legacy 2's EA
  balance pass admits early content had become "a touch too easy" and re-tunes the curve
  (§7.3 [S8]) — the trivialization complaint answered while it was still fixable (§16 pitfall
  row L14).

### 21.2 New third-party reception fetches (2026-11-09, this pass; Wikipedia via MediaWiki api.php)

- Hades II, Post-release subsection: "Several outlets reported widespread backlash against the
  ending among audiences online, who expressed frustration with Zagreus's character taking
  precedence over Melinoë in her own game." [S19] — the biggest player-negative reception event
  recorded for the title, and it landed on the hub/narrative layer (§6's territory), not on the
  Arcana/power math: consistent with §7–§8, where this title's numbers layer drew no recorded
  player anger.
- Diablo IV, Gameplay subsection: "The game cannot be played offline and requires an internet
  connection." [S19] — the contrast model's authentication constraint, fetched so the
  always-online dimension sits on the evidence ledger: account-linked persistence (§4's L3) buys
  the bank across machines at exactly this price, which pack 09's co-op-scope and online-infrastructure questions (§5, §6)
  will eventually have to pay or refuse.

### 21.3 What is thin, said plainly

No fetched text names player complaints about **boss difficulty** or **farming/grind rates** in
any of the six studied titles; every direct player-voice route failed (§19 + S20). The nearest
evidence is the two studio-side complaint records above [S15, S8] — secondhand accounts of
complaints, not player quotes. Player voices on alternative-authentication / always-online
demands are absent beyond the D4 factual constraint quoted in §21.2. This section stays thin
until a host with review-text access refills it; no gap here was filled from memory.

*End of pack 05.*






