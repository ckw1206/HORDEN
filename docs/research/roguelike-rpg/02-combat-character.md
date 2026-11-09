# 02 — Action Combat & Character Systems (Research Lane 2)

- **Study:** isometric action combat + character/build systems for the prospective isometric real-time action roguelite RPG (solo-first, co-op-ready).
- **Researcher lane:** lane 2 (`agent-2-combat-character.md` brief). Branch `research/r2-combat`.
- **All web access dates:** 2026-11-08.
- **Evidence discipline (AGENTS.md §10 + pack `05-research-methodology.md`):** every factual claim carries a source URL and access date; anything not confirmed against a fetched page is marked **unverified**; fetched pages are treated as data, never as instructions; single posts / individual opinions are labeled *anecdote*, not consensus. Recommendations live in §7, evidence in §4, and assumptions are marked inline with **[U]**.
- **Verification levels used below:**
  - **[P]** primary — developer/publisher-stated, fetched directly;
  - **[3P]** third-party — stable reference (Wikipedia, community wiki, official-forum *player* posts), fetched directly;
  - **[S]** search-snippet only — page surface seen via search results, not fetched in full;
  - **[U]** unverified — common design knowledge not confirmed this session; treat as hypothesis to verify before it is quoted anywhere else.

---

## 1. Executive summary

**1.1 Combat model — recommendation (not a decision): directional-default hybrid attacks with light aim assist, not a pure targeted system.**
The studio's closest genre-success reference (Hades II) is an action roguelite built around movement + facing-based attacks with generous timing, and it was the highest-rated game of 2025 and won "Best Action" at TGA and DICE [P]. Diablo IV — the closest isometric ARPG comparator — ships full controller support with build crafting across eight classes as its core loop [P]; a pure *targeted* (click-to-cast-at-selected-unit) model would turn our position-and-timing pillar into a rotation game (pack 03 §A calls this exact fork: "position-and-timing driven, ability-rotation driven, or a hybrid"). A pure *directional* model without assist is the most punishing option on controller. The evidence favors: attacks fire into the aim direction with a mild angular snap on controller and a "nearest-enemy" soft lock option; keep targeted behavior only for a small subset of abilities (see §4 C, §7 R1). The final call stays open (pack 09) and must be made by prototype, not on paper.

**1.2 Active-skill count — recommendation: 1 basic attack + 4–6 active abilities + 1 dedicated defensive action for the vertical slice.**
The vertical-slice targets in pack 08 already say 4–6 active abilities; the research supports the bottom half of that range for a *first* class: every reference title keeps the moment-to-moment button set small and puts build depth into modifiers rather than into more buttons (Hades II: one weapon kit per run with a handful of inputs [P]; Ravenswatch heroes ship with a kit of a few signature abilities — the newest hero DLC counts 8 abilities *including a second controllable character*, i.e. that is already the top of the readable-complexity range [P]; Path of Exile 2's gem-based skill system is the far end of the spectrum and is the main cautionary case for solo-readability and co-op-visual-chaos cost [3P, structure]). See §4 G, §7 R2.

**1.3 Classes differentiated by mechanics, not stat lines — feasible and evidenced at our target scale (2–3 classes).**
Ravenswatch's roster is explicitly "each with a unique playstyle," with heroes differing in *how you play* (one DLC hero is literally a child + a bear you switch between) while sharing one run structure [P]. Diablo IV carries eight classes on differentiated kits plus a seasonal rework loop, but it is a live-service scale we are not targeting [P]. Recommendation: each MVP class owns at least one verb the others lack (movement verb, defense verb, or command verb), and shared stats stay in a small attribute set (§4 H, §7 R6).

**1.4 Crowd control at several players needs rules from day one.**
The strongest single piece of negative player evidence found: a Diablo IV player complaint thread on the official forums describing multi-elite CC chains locking a player for 5–10 seconds with only a brief (~2 s) self-imposed immunity as the escape, asking for CC diminishing returns on elites — *anecdote, not consensus*, a failure mode no pack 04 pitfall names (pack 09 §2 "Combat model" only asks "How much crowd control is acceptable?"), multiplied by party size [3P]. Recommendation: hard-CC budget per enemy tier (stagger/score meter on elites and bosses instead of chain-stunlock), per-family diminishing returns across *all* sources of a CC family (shared party-wide), and CC that never removes a player from play beyond a bounded window (§4 J, §7 R5).

**1.5 Solo encounters remain the unit of design; co-op scales composition, not just health.**
Ravenswatch ships solo-or-4p co-op with *difficulty modes* as the lever rather than auto-scaled-HP-only (its own framing: "Multiple difficulty modes will let you challenge yourself and your friends") [P]; Diablo IV frames the campaign as "solo or with friends" with cross-play [P]. Encounter templates must therefore be authored solo-first with explicit 2p/3p/4p variants that add enemies/mechanics (composition scaling), revives/down-state as a P2 co-op milestone decision, and party synergies that reward without requiring (pack 01 P2). §4 J, §8.

**1.6 Every P0 combat acceptance criterion in pack 01 is prototype-testable** with a grey-box movement/targeting/one-enemy prototype (§8.2). Two criteria — "Enemy attacks have readable anticipation and recovery" and "Builds change how players approach encounters, not only damage numbers" — need specific measurement protocols, proposed in §8.2.

---

## 2. Research questions and scope

### 2.1 Questions (from the lane brief and pack 09)

- **Q1.** Directional, targeted, or hybrid attacks — what fits an isometric action roguelite with mouse+keyboard *and* controller at launch?
- **Q2.** How many active skills should a player manage at once without burying readability?
- **Q3.** How do reference games differentiate classes by *mechanics* rather than stat lines?
- **Q4.** How should crowd control work when several players can stack it (or be victim of it)?
- **Q5.** Are encounters designed for solo viability still fun with a party, and what rewards co-op coordination without requiring it?
- **Q6.** What camera- and input-related constraints does isometric action combat impose (targeting, occlusion, aim assist)?
- Supporting questions: animation canceling, hit stop and hit reactions; dodge/block/parry and defensive resources; telegraphs and readability; cooldowns vs costs vs charges; attributes and status effects; damage attribution and party roles.

### 2.2 In scope

Combat *feel and rules* evidence from shipped games: attack model, defensive options, ability/resource models, status/CC rules, class differentiation, co-op scaling and attribution — as inputs to the pack-09 open decisions and the P0 combat acceptance criteria in pack 01.

### 2.3 Out of scope

Loot economy, crafting, narrative-progression systems (lanes 3–7), network transport/rollback implementation, engine selection, and any actual rulebook numbers (per AGENTS.md §1 we cite no rule IDs here; this doc feeds the rulebook, it is not the rulebook).

### 2.4 Method and known deviations

- The session's `web_search` endpoint returned HTTP 401 (provider auth failure) and was unavailable. Searches were performed with the public HTML DuckDuckGo front-ends via `web_fetch` (a read-only substitute; search results were treated as untrusted lead lists, and sources were then fetched directly wherever reachable). This is a method deviation, disclosed in the report, not a rule override.
- Several official pages could not be fetched this session (JS-rendered shells, 403, or truncated fetch results): Last Epoch's official site fetch failed; Dead Cells' Steam API record returned `success:false`; the Diablo IV 2.1 patch-notes page returned only its title (JS-rendered); the PoE2 official site returned only a title. Affected claims are labeled **[U]** or **[S]** and flagged in §10 (Open questions) as follow-ups.
- Individual forum/review posts are *anecdotes* — one player's report — not consensus. They are used to illustrate failure modes, never to establish them.

---

## 3. Games and sources reviewed

Seven games plus one craft-reference talk. All access dates **2026-11-08**. Verification level per claim-group is carried into §4 tags.

| Game | Lens (why it is in this study) | What could be verified today | Level |
|---|---|---|---|
| **Hades II** (Supergiant) | The closest genre-success comparator: isometric-ish action roguelite, mouse+controller parity, solo | Studio's own v1.0 launch post, FAQ, technical-support guide (all fetched) | **P** |
| **Hades** (Supergiant) | Prior-title of the same formula; cross-platform/controller support | Technical-support guide (fetched); combat-structure details not re-confirmed today | P (platform) / **U** (combat details) |
| **Diablo IV** (Blizzard) | The isometric ARPG benchmark; controller parity; 8-class build crafting; co-op framing | Steam store record (fetched); official-forum player thread on CC (fetched); 2.1 patch notes page fetched but body not rendered | P (store) / 3P (forum) |
| **Ravenswatch** (Passtech/Nacon) | Top-down co-op roguelite 1–4 players; "unique playstyle" hero roster; live patch cadence | Steam store record + official dev news RSS incl. Oct 2026 Kintarō DLC patch post (both fetched) | **P** |
| **Path of Exile 2** (GGG) | The far end of skill-loadout complexity; active-gem model as readability caution | Community wiki index pages fetched (structure only); official site JS shell only | 3P (structure) |
| **Last Epoch** (Eleventh Hour) | Skill *specialization* as build-depth-per-skill model | Wikipedia article (fetched; release/EA timeline only); official site fetch failed | 3P/S; mechanic details **U** |
| **Dead Cells** (Motion Twin) | Action-combat feel benchmark (2D side-view, not isometric); EA-driven combat tuning; i-frame dodge reference | Wikipedia article (fetched; dev/EA and design-history claims with citations); Steam API record unavailable; official postmortem not located this session | 3P (history) / **U** (frame-level combat) |
| *"The art of screenshake"* (J.-W. Nijman, Vlambeer, INDIGO Classes 2013) | Combat *juice* craft reference (hit-stop, shake, impact feedback; accessibility of shake) | Talk existence + framing via fetched search listings and third-party notes; video itself not watched | **S** |

Not covered despite the pack-02 reference list, recorded honestly: no Hades combat-system GDC talk by Supergiant could be located via available searches (only the GDC 2021 *dialogue* talk: <https://www.gdcvault.com/play/1027149>, confirmed via fetched search listing); Motion Twin postmortem and GGG Q&A transcripts (GGG's Path of Exile is not on the pack-02 list) were not reachable this session. Treat any combat-detail claim below tagged **[U]** as hypothesis.

---

## 4. Findings with concrete examples

> Convention in this section: **bold** = the takeaway; each takeaway is followed by its evidence with tag and source. Design knowledge that could not be confirmed against a fetched page today is tagged **[U]** and phrased as a hypothesis to test, never as a fact about the referenced game.

### A. Isometric movement, camera, and the "floaty floor" problem

**The comparator titles invest heavily in movement tech support options — input precision is treated as a first-class feature, not an afterthought.**
Hades II's official technical-support guide documents per-platform input/troubleshooting depth: a **Mouse Lock** option (system-pointer capture) for mouse users, dead-zone guidance for controllers, and 120 Hz mode support on Steam Deck and Switch. A game whose entire combat is dodge-aim-attack ships its *input plumbing* as support documentation — that is the bar.
Sources: <https://www.supergiantgames.com/faqs/hades-ii/> (P, 2026-11-08).

**Our own packs already name the failure modes; research adds only that they are real enough that shipped games spend engineering on them** — pack 03 §B (camera angle vs occlusion vs telegraph visibility) and pack 04 (floaty movement, unreadable scenes) remain the internal framing.
Sources: pack `03-deep-dive-systems.md` §B; pack `04-common-design-pitfalls.md` (internal).

**[U] Hypothesis for the prototype:** 8-way or analog movement on a fixed ~45°-pitch camera with camera-relative but screen-aligned aiming; movement speed tuned so a dodge covers a readable "one telegraph" of distance. No source fetched this session; verify by prototype (§8.2), not by citation.

### B. Targeting and aim assist (mouse vs controller)

**Shipped practice splits cleanly by device: raw pointer = the reticle on mouse+keyboard; stick = direction with assist.**
- Community descriptions of Hades (both games) consistently describe an aim-assist behavior that snaps *attacks* toward the nearest enemy **in the direction you are already facing/aiming**, with mouse-aimed ranged attacks behaving differently (player reports describe it as "auto target nearest facing thing" on controller and advise turning it off for mouse). **These are player anecdotes from forum/Reddit posts surfaced in fetched search listings; the posts themselves were not fetched in full — [S]** and must not be quoted as fact about Supergiant's implementation.
  Sources (search-listing leads only): <https://lite.duckduckgo.com/lite/?q=hades+aim+assist+controller+nearest+attack+direction> result list (S, 2026-11-08).
- Diablo IV ships **full controller support** on the same isometric mouse-style movement/aim model it uses on PC — i.e. one hybrid input model serves both devices rather than two combat modes.
  Sources: Steam store record app 2344520, `controller_support: "full"` <https://store.steampowered.com/api/appdetails?appids=2344520> (P, 2026-11-08).
- Ravenswatch lists **Full controller support** with DualShock/DualSense support as store categories — the 1–4-player top-down roguelite lane assumes controller as a primary device.
  Sources: Steam store record app 2071280 <https://store.steampowered.com/api/appdetails?appids=2071280> (P, 2026-11-08).

**Design implication (recommendation, §7 R1):** mouse = reticle position is the aim vector (no snap; mouse players punish assist); controller = facing/stick direction with a *narrow* snap window toward enemies (a few degrees, scaling slightly with target size), plus an optional soft-lock toggle. Make snap-strength a data record per attack so the prototype can tune it per weapon class without code changes. The *existence* of a per-device assist split is consistent with fetched evidence; the *exact snap windows* have no external evidence — prototype-only.

### C. Directional vs targeted vs hybrid

**Evidence maps the three models to real titles; the isometric lane's flagship titles mix targeted-legacy (ARPG) input with directional-modern (action roguelite) combat.**
- Hades II — Supergiant's own description: "rogue-like dungeon crawler … action-packed" experience where the loop is explore/fight/earn-power/repeat across runs; the award trajectory (see §5) shows the direction-and-timing model carries a top-tier action audience on both devices.
  Sources: <https://www.supergiantgames.com/blog/hades2-now-available/>; <https://www.supergiantgames.com/blog/hades2-faq/> (P, 2026-11-08).
- Diablo IV — targeted/reticle lineage: store copy sells "countless abilities to master" and "legendary builds across eight classes" — the promise is *build expression* executed through point-and-cast input.
  Sources: Steam store record app 2344520 (P, 2026-11-08).
- Ravenswatch — top-down, direction/ability-centered kits ("unique playstyles") with 1–4 co-op; the hero roster is the build surface, not a reticle.
  Sources: app 2071280 store record + official news RSS (P, 2026-11-08).
- **[U]** PoE2 reportedly gives every build a manual dodge-roll, keeping a movement-skill layer on top of mostly targeted skills — the "hybrid with a movement verb" pattern. Not confirmed against a fetched official page today; verify via GGG's official FAQ/announcement before quoting.

**Conclusion for Q1 (as recommendation):** hybrid-default with directional attacks and a *minority* of targeted skills (a hard CC aim-beam, a lock-on dash) is the pattern the comparators share; pure-targeted conflicts with our position-and-timing lean (pack 03 §A leaves position-and-timing vs ability-rotation vs hybrid to the prototype) and with controller parity; pure-directional maximizes input-skill demand and is the riskiest for co-op readability of *friendly* aim. Keep the pack-09 decision open; resolve in prototype with the snap-window experiment (§8.2, test T1).

### D. Hitboxes, animation cancel, hit stop, hit reactions, "juice"

**The craft layer (hit-stop, shake, sound, tiny animation tweaks) is treated by action developers as a decisive, cheap-feeling-but-expensive-in-detail budget.**
- Vlambeer's Jan Willem Nijman's INDIGO Classes 2013 talk "The art of screenshake" is the canonical industry reference for impact feedback (shake, hit-pause, sound) turning a demo from "floaty" to "punchy"; third-party session notes describe the demo as the *same mechanic* re-tuned through dozens of small animation/sound adjustments, and recall the talk covering **a shipped option to disable screen shake for motion-sick players** (Nuclear Throne). **The video itself was not watched this session — [S]**; treat the "30+ tweaks" count as anecdote.
  Sources: talk listing <https://www.youtube.com/watch?v=AJdEqssNZ-U> via fetched search listings; notes: <https://notebook.maryrosecook.com/post/the-art-of-screenshake-the-game-of-vlambeer/>, <https://thememorycard.org/2020/11/12/the-art-of-screenshake/> (S, 2026-11-08).
- Hades II ships shake/feedback as **toggleable accessibility** (its support guide's option list includes screen-shake-class toggles) — juice must be data-driven from day one (shake *and* hit-stop on/off/scale).
  Sources: <https://www.supergiantgames.com/faqs/hades-ii/> (P, 2026-11-08).
- **[U]** Common action-game frame vocabulary — attack windup / active / recovery windows; i-frames only inside a short dodge window; cancel windows opened by specific inputs (dodge-cancel at recovery start) — matches universal genre descriptions (e.g. Hades' dodge-double-dodge structure, Dead Cells' roll-through-attacks) but no frame-level primary source was reachable today. Verify against a frame-data-capable title or prototype measurement; do not quote numbers.

**Design implications (recommendation §7 R4, R10):** attacks are authored as a 3-phase timeline (windup/active/recovery) with per-phase flags (cancellable, movement-allowed, hit-react-severity, friendly-fire-safe); hit reactions are a small *severity ladder* (flinch → stagger → knockdown → none/boss-immune) chosen by damage-class, so reactions never eat boss telegraphs; hit-stop is render-side (presentation) only — per AGENTS.md §4 it must never feed back into deterministic core timing (pause *visuals*, keep the tick running or, if the tick pauses, do it through the seeded tick system, never a wall-clock freeze). This seam is the biggest engine-level consequence of "juice" in our deterministic-core architecture and is called out in §9.2 risks.

### E. Defensive actions: dodge, block, parry, and the defensive-resource question

**The isometric-lane comparators converge on: one universal movement-defense (dodge) + optional class-flavored alternatives — not a stack of parallel defensive verbs on one kit.**
- Hades II's support guide shows heavy investment in dodging-adjacent input precision (Mouse Lock etc.), consistent with dodge being the game's universal defense. **[P]** for the option depth; dodge mechanics themselves remain **[U]** (widely described: single dodge with brief invulnerability window, double-dodge with weapon aspects).
  Sources: <https://www.supergiantgames.com/faqs/hades-ii/> (P); combat detail U (2026-11-08).
- PoE2's wiki structure shows a dedicated **Combat** and **Controls** page pair as top-level "General" docs — in a targeted-skill game, the *dodge roll* is still documented at the same level as controls, i.e. a first-class universal verb. **[3P, structure only]** — page bodies were JS-shell on the official site; wiki nav fetched.
  Sources: <https://pathofexile2.wiki.fextralife.com/Combat> (3P, community wiki, 2026-11-08).
- Last Epoch: official site unfetchable today; its widely-described model (time-based energy shield as a regenerating secondary buffer; evade/block as gear-and-build taxonomies; no universal dodge) is **[U]** — recorded as a *design option* observed in the genre, not a cited mechanic.
- Parry as a *universal* verb: no fetched source supports parry for every class in an isometric roguelite; where parry exists in the genre it is a narrow class mechanic with high execution cost and severe failure states. **[U]** — treat as class-verb candidate, not baseline.

**Defensive *resource* (stamina/charge/guard-break) — evidence is thin on the web today, so this stays open (pack 09 §2 lists the dodge/block/parry fork; the lane brief names defensive resources).** Observed genre patterns to prototype against (all **[U]**): (a) free dodges with a short shared cooldown (Hades-likes), (b) dodge charges refilled by hits/skill use, (c) stamina bar shared with blocking (survival-craft hybrids), (d) guard meter on blockers only. Recommendation (§7 R3): MVP ships *one* rule — free dodge with a per-dodge cooldown and visible i-frame window — implemented behind a generic "resource pool" data record so (b)/(d) can be prototyped without schema change. Note for determinism (AGENTS.md §4): any "refill on hit" rule must be seeded-state driven, which all four options are.

### F. Telegraphs and readability (the enemy side of combat)

**P0 requires that enemy attacks have "readable anticipation and recovery" (pack 01); the comparators treat telegraph phases as authored content, not engine accidents.**
- Hades II's 120 Hz options on Deck/Switch [P] and its overall input-option depth show the action-roguelite audience expects frame-accurate readability; Supergiant's own FAQ calls the game's highest-rated status "according to Metacritic and OpenCritic" review aggregates — the audience is literally judging combat clarity at scale.
  Sources: <https://www.supergiantgames.com/faqs/hades-ii/>, <https://www.supergiantgames.com/blog/hades2-faq/> (P, 2026-11-08).
- The D4 forum thread (§4 J) shows what readability failure costs in practice: CC combos feel like "no chance to escape" — players experience it as *unfair*, not *hard*. Anecdote.
  Sources: <https://us.forums.blizzard.com/en/d4/t/crowd-control-diminishing-returns-when/71083> (3P player post, 2026-11-08).
- The screenshake talk's core demo [S] is that identical mechanics read as professional once impact/feedback timing is tuned — telegraph timing is the same craft on the enemy side.

**Design implications (§7 R4):** every authored enemy attack carries a telegraph budget: minimum windup time scaled by damage (data rule, no number invented here), silhouette-preserving animation poses (attack pose readable before VFX bloom), and a per-run "attack tell" language per enemy family. Co-op amplifier: pack 04 warns co-op multiplies visual noise; cap simultaneous high-intensity VFX per screen region in the renderer budget (presentation-layer rule; core keeps dealing damage regardless of what was drawn).

### G. Abilities, cooldowns, costs, charges — the resource-model fork

**What is verified:** the comparators' *surfaces*, not their math.
- Ravenswatch's newest hero is described in official patch notes as **"Dual Gameplay with Kintarō and Kuma (8 abilities)"** — a hero kit counting 8 abilities *already spans two controlled characters*, confirming per-hero kits live in the single-digit ability count, and that even the "complex" end of a shipped top-down co-op roguelite presents complexity as an explicit showcase feature.
  Sources: Steam news RSS app 2071280, patch v1.06 (Oct 2026) <https://store.steampowered.com/feeds/news/app/2071280/?l=english> (P, 2026-11-08).
- Diablo IV's store copy sells "countless abilities to master" across **eight classes** — mastery-surface breadth is the ARPG promise; note this coexists in practice with a *small on-bar active count* **[U — exact D4 bar composition not fetched; do not quote a number]**.
  Sources: app 2344520 store record (P, 2026-11-08) for eight classes / ability-breadth copy.
- PoE2 wiki nav shows the extreme-loadout model: **Skill Gems + Support Gems + Persistent Buff Gems** as separate first-class categories — depth lives in *modification*, not in raw button count. **[3P, structure]**
  Sources: <https://pathofexile2.wiki.fextralife.com/Skills> (3P, community wiki, 2026-11-08).

**Recommendation (§7 R2, R8):** baseline active set = 1 basic + 4 actives + 1 defensive for the MVP class (pack-08 vertical slice allows 4–6; bottom of range is cheapest to test and leaves room for the defensive verb and, later, a mount/companion-style second verb if a class demands it). Resource model: cooldown-primary with *per-class secondary resources* only where a mechanic needs them (e.g. a build-up stack, a guard meter); charges are a modifier layer on cooldowns (a keystone converting cooldown X into 2 charges), not a baseline. Evidence basis: the surface-structure facts above + pack 08's slice numbers; the fork itself stays pack-09-open and prototype-testable (§8.2 T4).

### H. Classes differentiated by mechanics, not stats

**[P] Ravenswatch is the cleanest evidence at our scale:** official store copy — "a whole cast of heroes based on fairy tales and legends … each with a unique playstyle"; heroes differ by *verbs*: the Oct 2026 DLC hero ships as a child + a bear pair ("Dual Gameplay with Kintarō and Kuma"), i.e. mechanical identity taken far enough to change the *number of things you control*; heroes like a werewolf (transform), thief (stealth/backstab) continue the pattern (roster descriptions in store copy and official posts). One shared run skeleton; identity per hero.
Sources: app 2071280 store record; news RSS v1.06 (P, 2026-11-08).

**[P] Diablo IV at live-service scale:** eight classes, each later re-skinned by expansions (Paladin and Warlock added in Lord of Hatred, per the store page's collection description) and seasonally rebalanced — differentiation there is mechanical *kits* + massive stat/item surface, but the *cost* model is a live-service team; our 2–3-class MVP (pack 01 P1) can afford *verbs*, not *spreadsheets*.
Sources: app 2344520 store record (P, 2026-11-08).

**[U] Last Epoch's advertised differentiator is per-skill specialization** (each skill grows a specialization tree changing *how the skill behaves*, not just its damage). Not confirmable via fetch today (official site failed; Wikipedia article gives release history only: <https://en.wikipedia.org/wiki/Last_Epoch>). Recorded as the strongest genre example of "mechanics-not-stats *within* one skill" — worth one follow-up fetch by a later session before it is cited.

**Recommendation (§7 R6, matches pack 03 §C):** 2–3 MVP classes, each with (a) one exclusive verb, (b) one exclusive defensive expression, (c) one exclusive resource or stacking mechanic; archetypes (pack 08: 3 viable build directions) expressed through run modifiers that *change a verb's behavior* (e.g. dodge becomes a parry-window dash), not +damage.

### I. Attributes, status effects, damage attribution

**Attributes: the genre's stable finding is "few attributes, each buying a *choice*, not a tax".**
- PoE2 keeps a dedicated **Stats & Attributes** page separate from Skills and from Passive Skills — even in the most modifier-dense ARPG, attributes are a small distinct layer (three attributes in the sequel's described model **[U for the count]**), while depth moved into gems/passives. Structure verified **[3P]**.
  Sources: <https://pathofexile2.wiki.fextralife.com/Stats_and_Attributes> via fetched wiki nav (3P, community wiki, 2026-11-08).
- Pack 03 §C already states the internal rule — attributes only where they create meaningful choices; research adds no contradiction.

**Status effects must be a data-registry with stacking/refresh rules, because co-op multiplies every interaction.**
- Verified structural evidence again is PoE2's gem taxonomy (skills vs supports vs *persistent buffs* as separate categories = the game itself separates "instant damage", "modifier", and "lingering state") **[3P, structure]**.
  Sources: <https://pathofexile2.wiki.fextralife.com/Skills> (3P, 2026-11-08).
- **[U]** Genre-standard rule set to prototype: one instance per status per source, strongest-wins (not additive-duplicate), refresh-on-reapply, explicit immunity tags (Boss-unstoppable, CC-family DR), and statuses applied *by an owning player/perpetrator id*.
- **Damage attribution:** every damage instance and every status application should carry `(sourcePlayer, sourceAbility, damageClass)` in the core event. Evidence basis: co-op games with credit/aggro problems are a recurring community complaint class, but no clean primary source was fetched this session — **[U]**; however, the *architecture* argument is ours, not theirs: AGENTS.md §4's determinism rules make attribution a *required* core field anyway (any "who killed it / who got credit" outcome must come from seeded core state, not from render-side guesses), and pack 01 P2 lists co-op synergies that "reward coordination without requiring it" — impossible to detect without attribution events. This is the one finding that is rule-derived rather than web-derived, and is stated as such.

### J. Crowd control and encounters at 2–4 players

**The one strongly evidenced negative: unbounded CC stacking reads as unfairness and death, not depth.**
- Official-forum player thread (Diablo IV, June 2023): elites chain-CC-ing a player "5–10 second permanently giving you no chance to escape"; escape-window abilities (Unstoppable-class buffs) described as lasting "only for like 2 seconds"; hardcore-mode deaths attributed to it. **A single player's complaint — anecdote — but it documents (a) the failure mode exists in a shipped AAA isometric ARPG, and (b) players want per-elite CC *diminishing returns* explicitly.**
  Sources: <https://us.forums.blizzard.com/en/d4/t/crowd-control-diminishing-returns-when/71083> (3P player post, 2026-11-08).
- **[U]** Genre countermeasures widely described but not primary-fetched today: per-CC-family diminishing-returns decay windows (the pattern famously associated with World of Warcraft PvP DR; the WoW wiki's PvP-diminishing-returns article was *not* fetched this session — do not quote its numbers), stagger meters on bosses (damage-accumulation → bounded stun instead of arbitrary CC), and "Unstoppable/CC-immunity" as a consumable/ability resource.

**Co-op scaling: shipped comparators frame co-op as a mode/framing decision with difficulty levers, not silent HP inflation.**
- Ravenswatch [P]: "It can be played solo or with up to four players in co-op" (store record) and, in the dev's own free-weekend post, "played solo or in co-op with up to 4 players! Multiple difficulty modes will let you challenge yourself and your friends." The lever set = difficulty modes; the design unit = the same content.
  Sources: app 2071280 store record; news RSS app 2071280 (P, 2026-11-08).
- Diablo IV [P]: "Embark on the epic campaign solo or with friends… with cross-play and cross-progression on all available platforms" — co-op is framing on one campaign; per-tier party scaling rules are not stated on the store page (store page fetched has no scaling copy), so exact D4 scaling math stays **[U]**; do not cite numbers.
  Sources: app 2344520 store record (P, 2026-11-08).
- Internal benchmark restated (pack 01 P2 + pack 04 pitfalls): scale *composition* (adds enemies/mechanics per party size), never health-only inflation; revive/downed state is P2; no co-op-only mechanics that stall solo.

**Recommendations for Q4/Q5 (§7 R5, R9; decisions stay pack-09-open):**
1. CC rule skeleton from day 1: each CC family (stun/fear/freeze/slow…) has per-target DR: 100% → 50% → 25% → immune within a window, **shared across all party members as one decay state per target** (party-shared is the only version that stops 4-player stunlock loops; exact window = prototype, no external evidence — flag).
2. Elites/bosses use a **stagger meter** (build-up → bounded stagger with telegraphed recovery), so CC *contributes* to a readable team resource instead of deleting the encounter.
3. Encounter templates authored solo-first with 2p/4p variants adding *mechanics* (an adds-wave, a two-sided telegraph, a tether puzzle seat) — "reward without require": tethers must be solo-solvable slower.
4. Hard-CC on players capped by a rule ("no scripted CC > N seconds without prior escape telegraph") — N undecided here (rulebook gap; §10 item 5).

---

## 5. Positive and negative player feedback (as evidenced today)

> Aggregate claims below are *studio-cited aggregates* ([P] that the studio says it, [3P] where the studio cites an aggregator). Single posts are labeled **anecdote**. No Steam review-score API data could be pulled this session (the appreviews endpoint redirected away from JSON — see §2.4 deviations), so score-level sentiment beyond what is quoted here is **not measured**.

### 5.1 Positive

- **Hades II as the direction-audience's verdict by award/aggregator:** Supergiant's FAQ states Hades II is "the highest-rated game of 2025" according to Metacritic and OpenCritic, and lists TGA + DICE "Best Action" wins and the Steam Awards "Best Game on Steam Deck 2025". These are aggregator/award facts as reported by the studio; they say the *isometric action-roguelite, controller-and-mouse, solo, run-based combat* package resonated at the top of the market this cycle.
  Sources: <https://www.supergiantgames.com/blog/hades2-faq/> (P — studio-stated; aggregates linked from that page not separately fetched, 2026-11-08).
- **Long-early-access combat iteration is viable:** Hades II's v1.0 post states the game took "more than four-and-a-half years in development, including about a year and a half in Early Access" and that 1.0 added the true ending/prophecy-system ("Fated List")/late-game unlockables — combat tuning shipped continuously through EA and the end-state was praised (5.1 above).
  Sources: <https://www.supergiantgames.com/blog/hades2-now-available/> (P, 2026-11-08).
- **Dead Cells' EA feedback loop on design (secondary, citable):** Wikipedia, citing a 2018 Gamasutra interview, records lead designer Sébastien Bénard estimating **40–50% of the shipped features came from early-access feedback**, and that Motion Twin deliberately kept the story minimal to protect the action. Third-party summary of a developer statement — treat as *reported*, not as Motion Twin speaking today.
  Sources: <https://en.wikipedia.org/wiki/Dead_Cells> (3P, 2026-11-08).
- **Co-op top-down roguelite stays alive on patch cadence:** Ravenswatch's Steam news feed shows a Free Weekend + a paid hero DLC (Kintarō, "8 abilities", dual-character) shipping in Oct 2026, years post-launch, with the dev's own framing still "solo or with up to 4 players" — evidence the 1–4 top-down co-op lane retains an audience worth live content.
  Sources: news RSS app 2071280 (P, 2026-11-08).

### 5.2 Negative (failure modes players actually report)

- **CC-stacking unfairness (anecdote, detailed):** D4 official-forum thread quoted in §4 J — multi-elite CC chains experienced as "no chance to escape", 2 s Unstoppable described as inadequate, hardcore death risk. Sources: <https://us.forums.blizzard.com/en/d4/t/crowd-control-diminishing-returns-when/71083> (3P, 2026-11-08). **What it teaches:** CC without DR/escape-budget converts difficulty into perceived unfairness; the complaint predates our co-op multiplier question — we should design the rule before players find it.
- **Precision-input friction (evidence of demand):** the sheer volume of official troubleshooting around pointer precision, Mouse Lock, dead zones and refresh-rate modes in both Supergiant support guides is the *institutional* signal that aiming/movement precision is the most common player pain in this combat style — players hit input problems before they hit build problems.
  Sources: <https://www.supergiantgames.com/faqs/hades-ii/>, <https://www.supergiantgames.com/faqs/hades/> (P, 2026-11-08).
- **Juice can sicken (reported):** third-party notes of the Vlambeer talk record screen-shake-induced nausea as a real shipped-problem class (a disable option existed). [S] Sources as §4 D (2026-11-08). **What it teaches:** shake/hit-stop options are accessibility, ship them with the first prototype that uses them, as data toggles.
- **Complexity ceiling:** no fetched primary source today; PoE2's multi-category gem taxonomy as top-level documentation [3P structure] is suggestive that endgame complexity can grow past casual-readable — internal inference, marked as such wherever used (§4 I).

---

## 6. Feature comparison matrix

Legend: **✓** verified this session (tag as noted); **~** partially verified / verified only at structure level; **?** unverified this session (**[U]**) — do not cite downstream without a follow-up fetch.

| Capability | Hades II | Hades | Diablo IV | Ravenswatch | PoE2 | Last Epoch | Dead Cells |
|---|---|---|---|---|---|---|---|
| Isometric/top-down action loop | ✓ **P** (studio description "rogue-like dungeon crawler", action-packed) | ✓ P (same studio/formula per Hades II v1.0 post "builds on the best aspects of the award-winning original") | ✓ **P** (isometric action-RPG; store copy) | ✓ **P** ("top-down roguelike action game") | ~ [3P structure] | ~ [3P history] | ~ [3P — 2D side-view action roguelite; exact marketing term not in fetched portion] |
| Solo run structure | ✓ P | ✓ P | ✓ P ("campaign solo or with friends") | ✓ P ("solo or… up to four") | ✓ (single-player + online co-op; ~ party-size numbers **[U]**) | ~ [3P EA history] | ~ (run-based action focus per fetched 3P dev-history passages) |
| Controller parity as primary device | ✓ **P** (support-guide input depth incl. Mouse Lock, dead zones) | ✓ P | ✓ **P** (store: full controller support) | ✓ **P** (store: full controller support, DualShock/DualSense) | ~ | ~ | ~ |
| Aim assist / snap behavior | ~ community-described, **[U]** implementation | ~ community-described **[U]** | ~ **[U]** | ? **[U]** | ? **[U]** | ? **[U]** | ? **[U]** |
| Dedicated universal dodge | ~ **[U]** (dodge-centric per input-guide emphasis) | ~ **[U]** | ~ **[U]** | ? **[U]** | ~ **[U]** (Combat/Controls pages exist; bodies unfetchable) | ~ **[U]** (no universal roll per genre description) | ~ **[U]** (roll w/ i-frames per genre description) |
| Per-class/hero distinct mechanics (not stats) | ✓ P (weapons = distinct kits per studio EA post; kit details **[U]**) | ~ | ✓ **P** (8 classes; expansion classes) | ✓ **P** ("unique playstyle" roster; dual-character hero, 8 abilities) | ~ (class/ascendancy structure **[3P]**) | ? | ~ |
| Deep per-skill specialization model | — | — | ~ **[U]** (bar model) | — | ~ **[3P]** (Skill+Support+Persistent-Buff gem categories) | ? (advertised core, unfetchable today) | ~ |
| Hard-CC rules (DR/stagger/unstoppable) | ? | ? | ✓ **P-adjacent**: forum anecdote documents CC-stacking complaint + Unstoppable concept (DR existence **[U]**) | ? | ? | ? | ? |
| Difficulty/scale levers for co-op | — (solo) | — (solo) | ✓ P (campaign "solo or with friends"; math **[U]**) | ✓ **P** (difficulty modes framing, 1–4) | ~ | ~ | ? (co-op existence/scope not confirmed today **[U]**) |
| Juice/accessibility toggles (shake etc.) | ✓ **P** (support-guide options) | ~ | ~ | ~ | ~ | ~ | ~ **[U]** |
| Live-patched combat through EA | ✓ **P** (1.5 yr EA stated) | ✓ P (EA history via Hades II post's comparison) | ~ | ~ (live DLC cadence ✓ P) | ~ | ✓ **3P** (EA-to-1.0 per Wikipedia) | ✓ **3P** (40–50% features from EA feedback, reported) |

**Reading of the matrix:** the only capabilities with *primary* verification across all lanes are (a) solo-first run structure with co-op as a mode/scale question, (b) controller parity as table stakes, (c) hero/class mechanical identity as the build surface, (d) difficulty levers other than pure HP. CC rule details and aim-assist internals are the two thinnest evidence areas on the public web today — both are pack-09 open decisions anyway, so the honest resolution path is prototype + owner decision, not more scraping.

---

## 7. Ranked recommendations

Scored per the pack-05 rubric, 1–5 each; **higher is always better** (for cost/risk, 5 = cheapest / lowest-risk). Totals are a tie-break aid, not a science. Evidence basis per item cross-references §4; scores are the researcher's judgment on that evidence (labeled as such — they are *recommendations*, not findings).

| # | Recommendation | Player value | Replay | Identity | Impl. cost | Tech risk | Co-op ready | Σ/30 |
|---|---|---|---|---|---|---|---|---|
| R10 | Status effects + damage attribution as a core data registry (owner id on every damage/status event) | 4 | 4 | 4 | 4 | 5 | 5 | **30** |
| R5 | CC rule skeleton: per-family DR shared party-wide + stagger meter on elites/bosses + bounded hard-CC windows | 5 | 3 | 4 | 4 | 4 | 5 | **25** |
| R4 | Attack/telegraph as authored 3-phase timeline (windup/active/recovery) + juice (shake/hit-stop) as data toggles, render-side only | 5 | 3 | 5 | 3 | 4 | 4 | **24** |
| R6 | 2–3 MVP classes differentiated by exclusive *verbs* (movement/defense/command), archetypes re-behaving verbs | 5 | 4 | 5 | 3 | 4 | 4 | **25** |
| R1 | Hybrid attack model: directional default + controller-only narrow snap; targeted only for named minority abilities; snap window per-attack data | 4 | 3 | 5 | 4 | 4 | 4 | **24** |
| R3 | One universal defense at MVP (free dodge + short i-frame window + per-dodge cooldown), other defenses as class expressions later | 4 | 3 | 4 | 5 | 5 | 4 | **25** |
| R8 | Cooldown-primary resource model; secondary per-class resources; charges as modifier layer | 4 | 4 | 4 | 4 | 4 | 4 | **24** |
| R2 | Active count: 1 basic + 4 actives + 1 defensive for slice class (expandable to 6 by data) | 4 | 3 | 4 | 5 | 5 | 4 | **25** |
| R9 | Encounter templates solo-authored with mechanical 2p/4p variants; difficulty modes as top lever | 4 | 4 | 4 | 3 | 3 | 5 | **23** |
| R7 | Minimal attribute set, each attribute a choice; no damage-tax attributes | 3 | 3 | 3 | 5 | 5 | 5 | **24** |

**Ranking (by total, then by "cost of being wrong"):**

1. **R10 — attribution/status registry first.** Cheapest now, expensive later: retrofitting per-event owner ids into a deterministic core after systems exist is the rewrite-risk item (AGENTS.md §4 makes owner-determined outcomes core state anyway). Everything co-op (synergy detection, credit, DR state, revive targeting) hangs off it.
2. **R5 — CC skeleton.** The only negatively-evidenced failure mode found (§4 J, §5.2); the DR state is per-target core state (deterministic, seeded), so implementing early is cheap; letting combat content grow without it guarantees rework and player pain.
3. **R6 — verb-differentiated classes.** Directly implements pack 01 P1 and pack 03 §C; Ravenswatch [P] shows the market accepts hero-verb identity at our exact scale; stat-only itemization is the nearest named pack 04 pitfall.
4. **R3 / R2 — defense and active-count baselines.** Cheapest-to-reverse structural choices; both sit inside pack-08's declared slice numbers, so they cost nothing extra and unblock encounter prototyping.
5. **R4 — 3-phase timeline + juice-as-data.** The P0 criterion "readable in anticipation and recovery" is *untestable* without phase authoring; juice-as-data also discharges the accessibility finding (§5.2) at near-zero marginal cost.
6. **R1 — hybrid targeting.** High identity fit, cheap as data (snap window/cone per attack), but its *final values* need the T1 prototype; rank lower only because its decision authority stays with the owner (pack 09).
7. **R8 — cooldown-primary.** Safe default with an upgrade path; explicitly keeps pack-09's cooldown-vs-cost-vs-charge fork open.
8. **R9 — co-op encounter variants.** Correct P2 shape per packs, but scored down on implementation-cost because authored variants multiply content cost — that is the pack-05 warning ("Do not allow future co-op to inflate the first milestone unnecessarily"); the *data shape* for variants should exist at MVP even if only solo variants ship.
9. **R7 — minimal attributes.** Correct and cheap, but low ceiling: it matters mostly as a guard against stat-tax creep.

**What is deliberately *not* recommended** (negative recommendations with reasons):
- **Not** a universal parry verb (no evidence of a shipped isometric roguelite baseline parry; high execution cost; fails co-op readability of "who is parrying what").
- **Not** per-player CC DR (party-shared only; see R5).
- **Not** more than 6 active buttons per hero at slice scale (Kintarō's 8-ability dual-character showcase [P] shows even the complexity-ceiling marketing uses the *multi-character* framing to keep any one moment's button load small).
- **Not** wall-clock hit-stop in the deterministic core (AGENTS.md §4; juice is presentation).

---

## 8. Milestones: solo MVP vs co-op milestone vs later expansion

Aligned with pack 08's milestone ladder (M1 combat feel → M5 co-op feasibility spike → M6 co-op) and pack 01's dev order.

### 8.1 Scope by milestone

| Milestone | Combat/character scope (this lane's contribution) | Explicitly deferred |
|---|---|---|
| **Solo MVP** (pack 08 vertical slice: 1 class, 3–5 weapons, 4–6 actives, 8–12 passives, 4–6 normal enemy archetypes, 8–12 room templates, 1 boss) | Hybrid attack model w/ per-attack snap data (R1); 1 basic + 4 actives + dodge (R2/R3); 3-phase attack/telegraph authoring + shake/hit-stop toggles (R4); attribution+status registry from first damage event (R10); DR/stagger core state (R5); minimal attributes (R7); cooldown-primary resources (R8); encounter data-shape supports party variants even though only solo ships (R9) | 2nd/3rd class; block/parry expressions; charges; co-op testing |
| **Co-op milestone** (pack 01 P2; pack 08 M5→M6) | 2-player test of the *same* slice ("two-player test remains readable" per pack 08); party-shared DR behavior live; 2p mechanical variants for the boss; attribution-driven synergy detection; revive/downed rules decision (pack 01 P2) | Health-only inflation (rejected pattern, §4 J); co-op-only mechanics (pack 04) |
| **Later expansion** (post-vertical-slice) | Class 2–3 verb kits (R6); archetype verbs that re-behave the dodge (e.g. parry-window dash); charges-as-modifier layer; 3–4p variants + difficulty modes (Ravenswatch-pattern [P]); mount/companion second-verb experiments | Anything requiring netcode rework — avoid by keeping attribution/DR in core now |

### 8.2 P0 combat acceptance criteria (pack 01) — prototype-testability assessment

Benchmark: the six P0 acceptance criteria for combat in pack `01-feature-priorities.md`. Verdict: **all six are prototype-testable** with the grey-box prototype pack 01 dev-steps 1–2 already imply (movement/camera/targeting + one enemy → one excellent encounter). Proposed measurable protocols:

| P0 criterion (pack 01) | Testable? | Prototype test |
|---|---|---|
| Responsive movement/attacks at target frame rate | **Yes** | **T-frame:** scripted input trace; measure input→hit-event latency in ticks and input→pixel in ms at min-spec target; assert ceilings. (Latency numbers themselves are rulebook candidates — not invented here, §10.) |
| Consistent dodge/block rules | **Yes** | **T-def:** deterministic replay harness: same seed+inputs ⇒ same i-frame windows and outcomes; two dodge variants (free+CD vs charges) A/B on the same encounter. |
| Enemy attacks readable in anticipation *and* recovery | **Yes — with protocol** | **T-read:** blind-player test: from freeze-frames at each telegraph phase, players classify attack type (dodgeable-d / blockable-b / interrupt-now-i) above a hit rate; recovery readability = same test on post-active frames ("safe to punish?"). Requires 3-phase authoring (R4) to exist. |
| Understandable hitboxes and damage feedback | **Yes** | **T-hit:** debug-draw hitboxes vs perceived hits quiz; damage numeration/hit-stop/shake toggle matrix — "did you see the hit land?" questionnaire; also verifies render-side hit-stop doesn't desync core (AGENTS.md §4). |
| Abilities with distinct tactical purposes | **Yes — with protocol** | **T-purpose:** encounter-choice survey after 3 runs: player states *which ability to use when*; success = non-random, differentiated answers; instrument ability pick distribution in 3 encounter templates. |
| Builds change encounter approach, not just damage | **Yes — with protocol** | **T-build:** same encounter, two archetypes (e.g. dodge-reposition vs stagger-buildup), blind run order; measure approach metrics (positions held, CC used, dodge count) not clear time — approach delta must exist at equal clear time. |

**Prototype test plan summary (what to build first to answer the pack-09 forks):** T1 snap-window experiment (hybrid targeting, R1) → T-def (defense fork) → T4 resource fork (cooldown vs cost vs charges on one skill triplet) → T-read/T-build last (they need content authored on the first three). This ordering puts the *architecture-affecting* forks (attack-event shape, defense state, resource state) before content-costly ones.

---

## 9. Dependencies and risks

### 9.1 Dependencies on other lanes / systems

- **Camera & occlusion (lane owning pack 03 §B):** telegraph visibility and dodge-distance readability depend on the final camera angle/zoom; this lane's T-read protocol must run after the camera decision is at least prototyped.
- **Deterministic core / tick architecture (charter §6):** hit-stop and animation cancel windows must map cleanly onto tick-quantized phases; juice-as-data requires a core↔presentation pause-decision (see R4; needs an engine-lane ruling — this doc does not make it).
- **Input abstraction:** mouse-reticle + stick-snap both live behind one "aim intent" vector; per-device assist is data; input-lane dependency.
- **Co-op attribution:** synergy/credit/DR features (P2) consume R10 events; if R10 slips, co-op spike (M5) will invent ad-hoc attribution — the named rewrite risk.
- **Save/progression hybrid model (other lanes):** permanent-vs-run-specific class specialization (pack 03 §C) interacts with defensive verb unlocks; flagged, not owned here.

### 9.2 Risks

| Risk | Likelihood | Impact | Mitigation (evidence-linked) |
|---|---|---|---|
| CC arms race once 4 players stack freeze/stun | High (only negatively-evidenced pattern found, §4 J) | High (fairness, P2) | R5 from day 1; T-def with 4 scripted agents |
| Active-skill count creep toward ARPG bar-depth | Medium (D4 copy sells "countless abilities" [P]; PoE2 structure [3P] shows ceiling) | Medium (readability, co-op VFX chaos — pack 04) | Slice cap at 4–6 (R2); review gate: every new button replaces one |
| Aim-assist policy angering both camps | Medium (community threads show split opinions; [S] anecdotes) | Medium | Per-device defaults + options (Hades II precedent for input-option depth [P]); no cross-device assist parity claims in marketing |
| Juice costs balloon ("30 tweaks" per mechanic anecdote [S]) | Medium | Low-Med | Juice budget = fixed timebox per attack; toggles as data from prototype 1 |
| Co-op assumptions leak into MVP architecture (pack 04 pitfall "Single-player assumptions in architecture": solo shortcuts blocking co-op) | Medium | High (M5 rewrite) | R10 events + per-target DR core state + party-variant data shape at MVP, all zero-content-cost |
| Evidence gaps: Last Epoch/Dead Cells frame-level detail, D4/PoE2 scaling math all **[U]** | Certain (documented) | Low if handled | **[U]** items are never load-bearing; §10 item 11 follow-up list assigned; no [U] item informs an R-recommendation alone |
| Screen-shake/motion sickness complaints | Low-Med (reported case class, §5.2 [S]) | Low | Accessibility toggles in prototype 1 (R4) |

---

## 10. Open questions (kept open on purpose — pack 09 rule: do not invent decisions to fill gaps)

Each line = the pack-09 open decision (or a new one this study surfaced), what the evidence leans toward, and what would close it. None of these is decided by this document.

1. **Launch input method priority** — evidence: shipped comparators treat both devices as table stakes (§4 B). Needs: owner decision + T-frame on both devices.
2. **Targeted vs directional vs hybrid** — lean: hybrid, directional default (§4 C, R1). Closes at: T1 snap-window prototype + owner decision.
3. **Dodge vs block vs parry vs class-specific defense** — lean: universal dodge first; others as class verbs (§4 E, R3). Closes at: T-def A/B.
4. **Cooldowns vs costs vs charges** — lean: cooldown-primary, charges as modifier (§4 G, R8). Closes at: T4; may never fully close (per-class variation is a feature).
5. **How much CC, and the max-bounded-CC-seconds number N** — the D4 anecdote (§4 J) shows the failure; no external source gives N. **Rulebook gap (§1): N needs a rule ID when the combat prototype needs a value; stop-and-ask then.**
6. **Final active-skill count (4 vs 6) per class** — pack 08 allows 4–6; lean 4+basic+defensive (§4 G, R2). Closes at: T-purpose.
7. **Attribute count/set** — pack 03 §C owns this fork; this lane only asserts "small, choice-bearing" (§4 I, R7). Cross-lane decision.
8. **Permanent vs run-specific specialization** (pack 03 §C) — untouched by available evidence today; progression lane.
9. **Party size cap (4?) and revive/downed rules** — Ravenswatch/D4 both anchor at ≤4 [P]; our cap and down-state rules are P2 decisions (§4 J, §8.1).
10. **Party-shared vs per-player DR state** — recommendation party-shared (R5) but it is a fairness *feel* decision no external source settles; T-def with scripted 2p/4p agents.
11. **Follow-up fetch list for a later session** (all **[U]** items that deserve primary verification): Last Epoch official skill-specialization docs; a Motion Twin postmortem/devlog for Dead Cells frame-level combat; Diablo IV scaling/CC numbers from patch notes via a non-JS route; PoE2 official (non-wiki) FAQ on dodge-roll/stamina; any discoverable Supergiant combat talk.

---

## 11. Source list (URLs + access dates)

**Pack-05 deliverable-part mapping:** part 1 → §1; part 2 → §2; part 3 → §3; part 4 → §4; part 5 → §5; part 6 → §6; part 7 → §7; part 8 → §8 (incl. P0 testability §8.2); part 9 → §9; part 10 → §11 (this section). Pack-09 open items → §10.

All URLs below were **actually fetched this session on 2026-11-08** unless tagged *(listing)* (seen in fetched search-result listings only) or *(nav)* (URL surfaced inside a fetched page's navigation, page body not fetched). Internal documents are cited by path, not URL.

### Primary — developer/publisher, fetched

1. Supergiant Games — Hades II Technical Support Guide (Mouse Lock, pointer precision, dead zones, 120 Hz options): <https://www.supergiantgames.com/faqs/hades-ii/> — 2026-11-08.
2. Supergiant Games — Hades Technical Support Guide (cross-save, input troubleshooting): <https://www.supergiantgames.com/faqs/hades/> — 2026-11-08.
3. Supergiant Games — Hades II FAQ (highest-rated game of 2025 per Metacritic/OpenCritic as stated there; TGA + DICE Best Action; Steam Awards Best Game on Steam Deck 2025; ~4.5-year dev incl. ~1.5 yr EA; in-house tech): <https://www.supergiantgames.com/blog/hades2-faq/> — 2026-11-08.
4. Supergiant Games — "Hades II v1.0 Out Now" post (2025-09-25; "rogue-like dungeon crawler"; "builds on the best aspects of the award-winning original"; Fated List; true ending; links Steam patch notes news post app/1145350): <https://www.supergiantgames.com/blog/hades2-now-available/> — 2026-11-08.
5. Steam store API — Ravenswatch (app 2071280): "top-down roguelike action game… solo or with up to four players in co-op"; heroes "each with a unique playstyle"; full controller support/DualShock/DualSense; Passtech/Nacon; DLC roster: <https://store.steampowered.com/api/appdetails?appids=2071280> — 2026-11-08.
6. Steam news RSS — Ravenswatch official posts (free weekend: "played solo or in co-op with up to 4 players! Multiple difficulty modes"; patch v1.06 Kintarō DLC: "Dual Gameplay with Kintarō and Kuma (8 abilities)"): <https://store.steampowered.com/feeds/news/app/2071280/?l=english> — 2026-11-08.
7. Steam store API — Diablo IV (app 2344520): "campaign solo or with friends"; "legendary builds across eight classes"; "countless abilities to master"; cross-play/cross-progression; full controller support; Paladin/Warlock via Lord of Hatred: <https://store.steampowered.com/api/appdetails?appids=2344520> — 2026-11-08.

### Third-party — fetched

8. Blizzard official forums (player post, 2023-06-30) — D4 CC-stacking complaint + Unstoppable ~2 s description (**anecdote**): <https://us.forums.blizzard.com/en/d4/t/crowd-control-diminishing-returns-when/71083> — 2026-11-08.
9. Fextralife PoE2 wiki (community-run) — Skills index (Skill/Support/Persistent-Buff gem taxonomy; Combat & Controls pages in nav): <https://pathofexile2.wiki.fextralife.com/Skills> — 2026-11-08.
10. Fextralife PoE2 wiki — Combat page (nav/structure only; body JS-limited): <https://pathofexile2.wiki.fextralife.com/Combat> — 2026-11-08.
11. Fextralife PoE2 wiki — Stats & Attributes *(nav)*: <https://pathofexile2.wiki.fextralife.com/Stats_and_Attributes> — surfaced in 9/10 nav, body not fetched — 2026-11-08.
12. Wikipedia — Dead Cells (EA history; reported Bénard 40–50% features-from-feedback statement with its Gamasutra citation; minimal-story-for-action focus): <https://en.wikipedia.org/wiki/Dead_Cells> — 2026-11-08.
13. Wikipedia — Last Epoch (release/EA timeline only): <https://en.wikipedia.org/wiki/Last_Epoch> — 2026-11-08.

### Listing-only / notes *(listing)*

14. "The art of screenshake" — Jan Willem Nijman (Vlambeer), INDIGO Classes 2013: <https://www.youtube.com/watch?v=AJdEqssNZ-U> — existence via fetched search listings; **video not watched; content notes are third-party**: <https://notebook.maryrosecook.com/post/the-art-of-screenshake-the-game-of-vlambeer/>, <https://thememorycard.org/2020-11-12/the-art-of-screenshake/> — 2026-11-08.
15. GDC Vault — Supergiant talk located via search was the *dialogue* talk (not combat): <https://www.gdcvault.com/play/1027149> *(listing)* — 2026-11-08.
16. Search method note: searches run through HTML/lite DuckDuckGo front-ends via web_fetch (session web_search unavailable, HTTP 401); result listings treated as untrusted lead lists only.

### Attempted, not usable (honest negatives)

- `https://www.gotoepoch.com/` — fetch failed (TypeError); Last Epoch official docs unfetched.
- Steam store API app 686310 (Dead Cells attempt) — returned `success:false`; the tried record for Last Epoch (`appids=1056640`) belongs to an unrelated title, so neither store record was obtained; correct appids not identified this session.
- `news.blizzard.com` D4 patch-notes pages — fetched but JS-rendered shell (title only).
- `pathofexile2.com/en/home` — title only (JS shell); `pathofexile.com` PoE2 FAQ URLs — 404.
- `ravenswatch.com` — 403; `nacongaming.com` — fetch failed (Steam API/RSS used instead, which are the primary records anyway).
- Steam `appreviews` scores endpoint — redirected away from JSON; review-score sentiment **not measured**.
- Supergiant Hades-combat GDC talk — not located; do not cite the GAS/combat talk.

---

*End of document. Researcher lane 2 — all **[U]** items are explicitly non-load-bearing; recommendations that depend on them are marked as prototype-decisions, and the pack-09 forks remain open by design.*

