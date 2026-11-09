# 04 — Runs, Dungeons and Encounter Structure

**Lane:** agent-4 (runs & dungeons) · **Date:** 2026-11-09 · **Status:** complete, web-evidenced (method deviation noted in §11)

**Evidence tags used throughout:** `[P]` = primary source fetched (developer/publisher text), `[3P]` = third-party source fetched (wikis, analyses), `[S]` = search-listing snippet only (page body not fetchable), `[U]` = unverified hypothesis (never load-bearing). Every source is listed with URL and access date in §10.

---

## 1. Executive summary

We reviewed eight titles — Hades, Hades II, Dead Cells, Slay the Spire, The Binding of Isaac, Deep Rock Galactic, Ravenswatch and Children of Morta — seven of them with deep mechanical evidence (Hades II only at franchise level), covering the exact design space of the proposed isometric real-time action roguelite. The strongest cross-game findings:

1. **Nobody ships pure procedural generation.** Every successful action roguelite reviewed is an *authored-template + constrained-assembly* hybrid. Dead Cells calls it a "hybrid approach" explicitly [P]; Hades hand-authors every chamber and only randomizes connections, spawns and rewards [3P]; Children of Morta assembles hand-made rooms under an explicit rule/constraint system [P]; Slay the Spire fixes key floors and randomizes only the rest [3P]. **Lean: authored room templates assembled by a constrained generator — this is the industry-standard answer to pack-09's "How much content is authored versus procedurally assembled?" question.**
2. **Run-length bands are bimodal and the mid-band fits us.** Card-roguelike runs (Slay the Spire) run longer; action roguelite runs cluster at roughly 20–40 minutes (Hades) [3P], and Ravenswatch players publicly call 40–60 minutes the comfortable ceiling and complain past it [S]. **Lean: target 15–25 min solo MVP runs, treat 40 min as a hard ceiling — but keep pack-09's run-length question open (§9).**
3. **Route choice is better in-world than on a map screen.** Hades puts the reward on the exit door itself and it doubles as the game's core decision surface [3P]; Slay the Spire's map screen is good but belongs to a turn-based, pause-and-plan game. For a real-time isometric game, door-telegraphing keeps the camera and the flow intact. **Lean: door/exit reward telegraph as primary route UI; a minimal map screen is a cheap later convenience, not MVP.**
4. **Co-op scaling is multi-axis, not "×HP".** Ravenswatch publishes concrete per-player numbers: +13% enemy count, +30% standard and +60% elite HP, plus stagger scaling [3P]. Deep Rock Galactic scales enemy count, damage, resistance, special-swarm chance and even revive health by player count and hazard level [3P]. **Lean: scale enemy count and mechanics first; inflate health mainly for elites/bosses; never naive linear boss-HP inflation.**
5. **Room density math exists and we should copy the method.** Dead Cells derives monster count from combat-room floor area (≈1 monster per 5 tiles in their side-scroller) and spaces dangerous monsters ~10 tiles apart [P]. An isometric game needs its own tuning constant, but *area-budgeted spawns with spacing constraints* is directly transferable and directly attacks the pack-04 "Unfair off-screen attacks" pitfall.
6. **Victory/defeat conventions are consistent:** victory = kill the final boss of the run; death = run over, return to hub, persistent meta currency banked (Hades, Isaac, Spire, Dead Cells) [3P][P]. True extraction (leave early with rewards) exists mainly in the DRG lineage: DRG's mission succeeds only if the objective is done *and* someone boards the pod, and even failed missions pay 25% [3P]. **Lean: MVP = classic boss-victory + hub return; design data to allow an extraction variant later (stays open in pack-09).**

---

## 2. Research questions and scope

From the agent-4 brief:

1. How long are runs, and what encounter cadence do they use? → §4.1, §4.5
2. What room taxonomies exist, and how do studios balance authored templates vs full procgen? → §4.2, §4.3
3. How is branching and route selection presented (map screen vs in-world)? → §4.4
4. What are the conventions for standard / elite / boss / event / shop / treasure / recovery / secret rooms? → §4.2
5. How are enemy compositions and spawns placed so isometric combat stays readable (corridors, pillars, camera occlusion, off-screen fairness)? → §4.6
6. What makes a boss arena work, including multiplayer-specific mechanics? → §4.7
7. How does party/player-count scaling work — composition vs health inflation? → §4.8
8. What are the extraction / victory / defeat rules in the reference games? → §4.9

Scope guard: pack-09 §3 lists decisions that must stay open (short room chains vs larger connected zones, typical run length, extraction before boss, map screen vs in-world choice, authored-vs-procedural amount). This document supplies evidence and **leans with closure plans only** (§9); it does not decide them. Pack-08 is treated as binding frame: MVP = 1 biome, 8–12 room templates, 4–6 normal archetypes, 1–2 elites, 1 boss, 3–5 events (pack-08), Milestone 3 = "Authored room templates assembled procedurally."

---

## 3. Games and sources reviewed

| Game | Cam/perspective | Co-op | Evidence depth | Key source(s) |
|---|---|---|---|---|
| Dead Cells | side-view 2D | no | deep, primary | Bénard's level-design postmortem on his own site [P] (S1) |
| Hades | fixed iso-ish single-screen chambers | no | deep | Hades fandom Chambers page via API [3P] (S3); saschb2b design analysis [3P] (S2) |
| Hades II | iso-ish, branched | no | franchise-level | official Supergiant game page [P] (S4); structure via S2 |
| Slay the Spire | card (no spatial combat) | no | deep (map math) | wiki Map Generation + Map Locations via API [3P] (S5, S6) |
| The Binding of Isaac: Rebirth | top-down single-screen rooms | local 2P | deep (room conventions) | wiki Rooms page via API [3P] (S8) |
| Deep Rock Galactic | first-person voxel | 1–4, extraction | deep (scaling + mission rules) | official-ish wiki Difficulty Scaling + Missions via API [3P] (S9, S10) |
| Ravenswatch | top-down, online co-op | 1–4 | deep (published scaling numbers) | fandom Difficulty Scaling via API [3P] (S11); wiki.gg Difficulty + overview [3P] (S12, S13) |
| Children of Morta | fixed iso-ish, narrative roguelite | local drop-in | deep, primary | Unity blog interview with Dead Mage lead programmer [P] (S14); Dead Mage design article via Wayback [P] (S15) |

Also consulted at snippet level: player threads on Ravenswatch run length [S] (S16) and Diablo IV camera/readability threads [S] (S17). Fetch failures and the search-tool deviation are disclosed in §11.

---

## 4. Findings, with examples

### 4.1 Run lifecycle and run length

**Observed lifecycle (converged pattern).** Enter from hub → traverse a chain/DAG of rooms in one biome-act after another → each room is cleared or resolved → boss at the act boundary → either victory (next act / credits) or death (run over). Nothing in the reviewed set deviates except DRG, which inserts an explicit extraction step.

Concrete evidence:

- **Hades**: "A total number of 73 chambers may be encountered in a run" [3P, S3]. Boss chamber positions are fixed: Tartarus boss at chamber 14, Asphodel boss at 24, Elysium boss at 36 [3P, S3] — i.e. a run is ~14 chambers into the first boss, ~24 into the second, ~36 into the third, then Styx + final. saschb2b's analysis puts a typical run at **~20–40 minutes** start-to-credits-or-death, with each biome a DAG of ~12–20 chambers [3P, S2].
- **Hades II**: same engine, *branched* structure — a descent path (Tartarus → Erebus → Oceanus → boss) and an ascent path (Surface → boss); the player may pick either per run [3P, S2]. Official page confirms the game ships as "the sequel to our rogue-like dungeon crawler" [P, S4].
- **Slay the Spire**: each act is exactly **17 floors** — floor 1 all easy-pool combats, floor 9 all treasure, floor 15 all rest, floor 16 the act boss, floor 17 the boss chest [3P, S5]. Three acts (Act 4 conditional). Victory = beat the Act 3 boss without keys, or the Act 4 boss [3P, S6]. This is the strongest available evidence for *fixed anchor positions* in a generated map.
- **Children of Morta**: each level is a main path of rooms from start room to end room plus dead-end branches; the "template of returning the player back home after they defeat the boss of an area" is the deliberate core loop, and story nodes hang off that boss-defeat beat [P, S15].
- **Deep Rock Galactic**: a mission = one procedurally generated cave, a required primary objective, an optional secondary, then extraction; success requires the objective **and** at least one player extracted by the Drop Pod; failure = all players incapacitated without revival, or a required objective part failed; failed missions still pay **25%** of credits/XP/minerals [3P, S10].
- **Ravenswatch**: four-tier difficulty ladder gating on completing the run (Adventure ends at the Chapter 3 Master Nightmare; Twilight/Darkness/Nightmare end at Baba Yaga in the Epilogue) [3P, S12]; the game is 1–4 player online co-op, early access April 2023 → 1.0 September 2024 [3P, S13].
- **Dead Cells**: the biome *frame* is fixed (static start, static shop, static boss locations); only the middle of each biome is generated [P, S1].

**Run-length feedback from players.** Ravenswatch players on Steam discussions report ~1–1.5 h runs at launch-era content and call the "sweet spot for an average run time 40m–60m," complaining when actual runs drift to 60–75 m and asking for shorter timers [S, S16]. This is third-party anecdote, not measurement — but it is a *direction*: past ~60 minutes, action roguelite runs generate complaints, and the complaints specifically target **timers + traversal padding**, not content volume.

**Implication for us (lean, still open in §9):** a 12–20-chamber-per-zone, 20–40-minute run (Hades band) fits a real-time isometric action roguelite best. Our MVP (1 biome, pack-08) should therefore sit *below* that band: one zone of ~10–16 rooms ending in the boss, targeting 12–20 minutes solo, so a full multi-zone game lands at 25–35 minutes. Anchors worth copying immediately: fixed room count to the zone boss (Hades' 14) and a rest/recovery opportunity guaranteed before the boss (Spire's floor-15 rule).

Sources: S2, S3, S5, S6, S10, S12, S13, S15, S16.

### 4.2 Room taxonomy and the standard conventions

A cross-game taxonomy, normalized:

| Class | Seen as | Convention evidence |
|---|---|---|
| Standard combat | Hades "Encounters" (wave-based, reward on clear) [3P S3]; Isaac "Normal Rooms" ("make up the majority of the Rooms on a floor", doors lock until cleared) [3P S8]; Spire normal encounter ≈53% of random nodes [3P S5] | Majority class; reward only after clear; doors lock during fight |
| Elite / mini-boss | Hades skull-marked rooms (Trial of the Gods, mini-bosses per biome) [3P S3]; Spire elite ≈8% of nodes, guaranteed relic + 25–35 gold [3P S5, S6]; Isaac mini-boss (Deadly Sins) rooms bar shut [3P S8]; DRG elite enemies weighted by hazard level [3P S9]; Ravenswatch elites get disproportionate HP scaling (+60%/player vs +30% standard) [3P S11] | ~10% or less of rooms; **risk telegraphed before entry; reward category above the standard tier (guaranteed relic > gold/card)** |
| Boss | Hades biome bosses at fixed chamber counts, each with its own unique hand-authored chamber [3P S3]; Spire floor 16 is always the act boss [3P S5]; CoM "return home after boss" template [P S15]; Ravenswatch Master Nightmare with an awakening countdown [3P S12] | One per zone, unique authored arena, position predictable |
| Shop | Hades Charon shops sell 3 random laurel rewards; shop-vs-free-room choice offered before bosses [3P S3]; Spire merchant: 5 slots, fixed inventory per floor, +50% price per purchase [3P S6]; Isaac Shop requires a key from Basement 2 on [3P S8]; Ravenswatch Dream Shards economy with Inflation modifier (+100% costs) [3P S12] | Sell a *subset* of the reward categories; price so a full clear can't buy everything |
| Treasure | Spire: all rooms on floor 9 (midpoint) are treasure [3P S5]; Hades: gold-laurel/blue-laurel rewards incl. Hearts (+25 max HP), Daedalus Hammer [3P S3]; Isaac: treasure room guaranteed on all floors Basement 1→Depths 2, key-locked from Basement 2, small chance of double/zero items [3P S8] | Guaranteed at least one per zone; scarce resource (key/gold) gate adds route weight |
| Recovery / rest | Spire: all rooms on floor 15 are rest sites — "always directly before the boss" [3P S5, S6]; Hades fountain rooms (must drink to open exit) and stairway rooms after bosses with fountain + Well of Charon + Pool of Purging + keepsake swap [3P S3]; Ravenswatch Healing Fountains and Healing Orbs tuned by difficulty (Darkness "healing orbs heal less") [3P S12] | Healing is a *room type*, positioned predictably; its strength is itself a difficulty dial |
| Event / unknown | Spire Unknown nodes ≈22% of nodes, resolved at entry-time and dynamically de-weighted after use ("lowers that type's probability value to its baseline and increments the values of the others") [3P S5]; Isaac's special-room chapter gating (Treasure/Shops stop appearing from Ch. 4/4.5 on; Arcades/Vaults from Ch. 5; Curse/Sacrifice/Challenge from Ch. 6) [3P S8] | Events are the variability engine; probability shaping prevents dry and saturated stretches; late chapters deliberately purge "boring" room kinds |
| Secret / optional | Isaac: secret rooms require bombing, must have 3 or 4 normal rooms adjacent; super-secret rooms have an odd number of adjacent normal rooms and are near the boss room; closets are rare dead-end normal rooms [3P S8]; CoM: dead-end side branches carry extra content [P S14]; Hades: optional Erebus gate (no-hit challenge → amplified reward, failure → a Red Onion heal) and Chaos/infernal gates that spawn from cleared rooms [3P S3] | Secrets reward *exploration and pathing*, never gate mandatory progress; a soft consolation keeps failure cheap |

**Reward *telegraphing* is a first-class mechanic** in this genre, not UI garnish: every Hades chamber door shows its reward behind a blue laurel (meta currencies: Darkness, Keys, Gemstones, Nectar) or gold laurel (run powers: Obols, Boons, Hearts, Hammer, Pom), and the skull marker reads "harder room, doubled/amplified reward" [3P, S3]. Spire does the same with map icons [3P, S5/S6]. The door icon *is* the decision.

Sources: S3, S5, S6, S8, S9, S11, S12, S14, S15.

### 4.3 Authored templates vs procedural generation: what the studios actually do

**Dead Cells — the explicit hybrid.** Lead designer Sébastien Bénard: the team was too small to hand-make levels, so they built a hybrid. The biome *frame* is authored and fixed (start, shop, Infinite Inner City, boss locations are static). Hand-authored tiles are tagged by purpose (combat, treasure, shop, rest, special, labyrinth) and each biome has level-specific rules. A per-biome "concept graph" (length, number of specials, labyrinth density) is what the generator is *asked to match*: version 1.0 brute-forced seeds until the generated level matched the graph — slow, but the result was "close to level-design"; later they swapped in a constraint/WFC-style solver for performance (Switch port). Monster density is *derived*, not hand-placed: from combat-tile area, roughly 1 monster per 5 tiles (a 250-tile combat area ≈ 50 monsters), dangerous monsters spaced ~10 tiles apart, one monster per tile at cap, minimum platform spacing. Bénard cites Left 4 Dead's AI Director for the pacing lesson: runs need *peaks and quiet times*, and content the player replays hundreds of times needs more variety than content seen once [P, S1].

**Hades — handcrafted-PCG hybrid.** Each chamber is a bespoke hand-authored arena with set-pieces, traps and fixed spawn locations; the procedural layer only decides *which* chambers connect (from a pool of ~30 per biome), which enemy spawns trigger, and which reward each exit door telegraphs [3P, S2]. The moments are static; the order and rewards shuffle.

**Children of Morta — constraint programming over hand-made rooms.** Lead programmer Reza Hooshangi: "Making a procedural system requires that you define many rules and constraints that define the borders of what is possible in your game." Every level = rooms connected by doorways; they define per-level *parameter sets*: a main path from start room to end room (rooms 0–4 in their example diagram) plus bounded dead-end branches; constraints such as "the item room connects to the main path but not to the first half of it"; each room slot can take multiple shapes/orientations. On top of structure, systems place doors/keys, loot, enemies, and they build *procedural narrative events* on top of the generator — e.g. an NPC room asks for an item that spawns later on the main path; other event chains span several playthroughs [P, S14]. The house (Uncle Ben's permanent upgrades, Grandma Margaret's run consumables) is the progression anchor between procedural levels [P, S15].

**Slay the Spire — fixed anchors, random filler, active probability management.** 17-floor acts with floors 1/9/15/16 fully fixed; all other nodes drawn from per-type probabilities (≈53% combat / 8% elite / 12% rest / 5% shop / 22% unknown at Ascension 0, elites ~+60% at Ascension 1+) [3P, S5]. Unknown-node contents are decided *on entry* and the game actively rebalances type probabilities after each resolution so the run cannot starve or drown in one kind of encounter. The whole map is derived from a seed that is stable per run and cross-player comparable [3P, S5]. This is the cleanest published numbers we have for "how much authored structure, how much randomness, plus a fairness governor."

**The Binding of Isaac — weighted template pool + topology-gated secrets.** Rooms carry occurrence weights (rare rooms carry better loot); boss room "typically spawns in the room that's as far from the starting room as possible"; special rooms are conditional and *chapter-gated out* late; secrets are found by bombing and constrained by adjacency parity (3–4 normal rooms adjacent; super secrets adjacent to one, near the boss) [3P, S8].

**Ravenswatch — handcrafted arenas + modifier layer.** Fixed chapter structure (Chapter 1–3 + Epilogue) with handcrafted arenas (its difficulty ladder is expressed through lives/XP/healing/elite frequency and a large custom-modifier set — e.g. "no map", "single chapter", "no timer before Master Nightmare awakens" — rather than through procedural map surgery) [3P, S12].

**Deep Rock Galactic — the outlier: voxel procgen, no room templates.** Caves are generated per mission type (each type "characterized by" a spatial shape: linear chained caves for Mining Expedition; central start + offshoots for Egg Hunt; one large cave for Point Extraction), with objectives, quanta and timers parameterized by cave Length × Complexity, plus mutators and random encounters layered on [3P, S10]. DRG shows procgen works — *when the player drives the geometry* (they dig it themselves) and the camera is first-person; both are unlike our isometric locked-camera premise. [U] We judge pure free-form procgen a poor fit for our camera and readability constraints; the fetched evidence at least shows every locked-camera title in this set rejected it.

**Consensus template guidelines extracted (proposed for our design doc):**

1. Author rooms as tagged tiles/templates (purpose tags: combat, treasure, shop, rest, event, special, connector) — Dead Cells' tagging practice [P S1].
2. Give each biome a *concept graph*: target room count, counts per purpose tag, branch density — and make the assembler hit it [P S1].
3. Fix the frame: entry, boss, mid-zone treasure, pre-boss rest (Spire's floor rules + Hades' chamber counts) [3P S5, S3].
4. Derive monster count from playable area with spacing constraints for dangerous units [P S1].
5. Layer a probability governor on optional node types to prevent droughts/clusters (Spire's unknown-node management) [3P S5].
6. Put authored *micro-narrative events* on top of the generator once structure works (CoM's fetch-quest rooms) [P S14].

Sources: S1, S2, S3, S5, S8, S10, S12, S14, S15.

### 4.4 Branching and route-selection UI

- **Hades (in-world doors):** clearing a chamber unlocks the exit doors, each *displaying the reward type of the next chamber* (god icon = that god's boon, heart = heal, Charon = shop, etc.), so "pick a door = pick the reward you need right now" (low HP → heart door; need build depth → boon door) [3P, S2/S3]. Optional gates inside cleared rooms (Chaos/Infernal) add opt-in side routes without cluttering the base choice. The saschb2b analysis names this the same "branching-DAG-map" design language as Spire's map, executed spatially [3P, S2]. Hades II branches at the macro level (descent vs ascent each run) [3P, S2].
- **Slay the Spire (map screen):** the run map is a separate screen: 6 starting nodes on floor 1, 1–3 paths into/out of each node, revealed one act at a time [3P, S5/S6]. Players plan several floors ahead — viable because turns are paused.
- **Children of Morta (spatial, no map-screen planning):** main path + dead-end branches discovered by walking; doorways and keys are themselves placed by the generator [P, S14].
- **DRG / Ravenswatch (open terrain / hubs):** DRG has no route screen mid-mission — routes emerge from terrain, objectives markers and the M.U.L.E. chain [3P, S10]; Ravenswatch runs linear chapter zones with hub activities. Note the negative signal: Ravenswatch's "Shadowy Fog" custom modifier *removes the map* and is one of the listed "+15% score" challenges — the community treats losing the map as a difficulty increase, meaning the map is a valued orientation aid even in a top-down action roguelite [3P, S12].

**Implication (lean, kept open in §9):** in real-time isometric play there is no "reading the map while a boss waits" pause. The door-telegraph pattern (Hades) gives Spire-grade route agency without ever leaving the arena, and it is *cheaper* than a map-screen UI. Proposal: in-world exit telegraphs as the primary decision UI; a read-only run map (rooms visited + known exits, Ravenswatch-style) as a cheap milestone-3+ convenience, not the decision surface.

Sources: S2, S3, S5, S6, S10, S12, S14.

### 4.5 Encounter pacing model (the arithmetic we can copy)

The measured cadences behind good pacing:

- **Macro cadence — boss every ~10–14 rooms.** Hades: 14 chambers to boss 1, then +10, +12 to bosses 2–3 [3P, S3]. Spire: boss every 16 playable floors with treasure exactly at the midpoint (floor 9 of 17) and rest directly before the boss (floor 15) [3P, S5]. CoM: boss closes every level, home scene after [P, S15]. → Pattern: **big fight every ~10–15 rooms; guaranteed recovery/treasure landmarks at ~50% and ~90% of the stretch.**
- **Tension mix — deliberate quiet beats.** Spire's node probabilities at Ascension 0: ≈53% combat, 8% elite, 12% rest, 5% shop, 22% unknown → roughly **one non-combat beat every other room**, and elites are rare spikes (~1 in 12 nodes), then +60% on the first difficulty step [3P, S5]. Bénard's L4D lesson: alternate peaks and valleys; variety matters most for replayed content [P, S1].
- **Micro cadence — density from area.** Dead Cells: 1 monster per ~5 combat tiles, dangerous types every ~10 tiles, hard cap 1 per tile [P, S1] — density as a function of *playable area*, not room count.
- **Pressure ramps inside an encounter.** DRG: during Point Extraction the enemy output increases over time ("Increase of Point Extraction enemies over time"), a Dreadnought can spawn below Hazard 3, and higher hazard shortens the gap between waves and swarms [3P, S9]. Ravenswatch gates every Master Nightmare behind an awakening *countdown* the player can feel and customize [3P, S12]. Hades marks harder chambers with a skull — "double Darkness rooms, Trial of the Gods, and mini-boss / boss encounters" — so difficulty spikes are opt-in and visible before entry [3P, S3].
- **Difficulty is expressed as rule-changes, not just stats.** Ravenswatch's four tiers change lives (6→2 Raven Feathers), XP (0/−10/−20/−30%), healing strength, corruption chance and elite frequency rather than only enemy numbers [3P, S11/S12]; Spire uses Ascension to add rules (elites +60% frequency at level 1) [3P, S5]; Isaac gates whole room kinds by chapter [3P, S8].

**Proposed pacing model for our game (MVP shape, numbers to tune in playtests):**

- A zone = 12 rooms between entry and boss (Hades' first-biome count): 7 standard combat, 1 elite, 1 event, 1 shop, 1 treasure at ~room 6–7, 1 recovery at ~room 10–11 (guaranteed pre-boss), 2 connectors/minor rooms. (Derived mix: ≈58% combat, ≈8% elite, rest = non-combat beats, matching Spire's ratio band.)
- Standard-room waves: 1–3 waves, ~10–20 s of actual fighting per room (Hades rooms are single-screen arenas ≈ 20–60 s [3P, S2-analog]).
- Density tuning constant to find by playtest, in *our* units: start from "1 enemy per N m² of camera-visible combat floor", enemies >2 melee-spaced apart, ranged/telegraphed units ≥ the camera-readable distance (see §4.6).
- Difficulty ladder for later MVPs: copy Ravenswatch's dial vocabulary (lives, XP, healing, elite frequency) before inventing our own.

Sources: S1, S2, S3, S5, S8, S9, S11, S12, S15.

### 4.6 Enemy composition and spawn placement for readable isometric combat

What the evidence supports, constraint by constraint:

- **One screen = one readable fight.** Hades' chambers are single fixed-camera arenas with authored set-pieces and fixed spawn points [3P, S2]; Isaac rooms are single-screen with doors locking until clear, and larger rooms (double/quadruple/L-shaped) are flagged as special cases precisely because they change flow — clearing a quadruple/L room charges the active item *twice*, acknowledging the extra traversal cost [3P, S8]. Implication: our default arena should fit the camera view; oversized rooms are a deliberate special template.
- **Spawn count derived from area, spacing enforced.** Bénard's method (density = f(combat area), dangerous monsters ~2× normal spacing) transfers directly; [U] the exact constants need iso-specific tuning because an iso camera compresses vertical depth — spacing "10 tiles" side-view ≠ 10 tiles at a 45° projection.
- **Spawn placement must respect the camera's occlusion budget.** Fetched evidence is indirect but consistent: Hades' fixed-camera chambers mean every spawn point is designer-verified visible [3P, S2]; DRG keeps the horde legible in first person through audible/mission-control warnings and markers. The anti-pattern is evidenced by the D4 community: a whole Reddit thread title-level complains "Diablo IV has readability problem" with the player character lost in lighting/shadow, and Blizzard forum threads request rotatable cameras to fight "the isometric view … locked to one angle hides a lot" [S, S17]. **Rules we propose:** (1) no enemy ever spawns from off-camera; entry points are on-camera edges or animated visible spawns (a door/portcullis animation, DRG-style "they emerge from the ground" beats); (2) pillars/set-pieces placed so they cannot occlude a spawn-to-player line at arena center; (3) tall props in the *camera-up* band only at arena edges (the D4 complaint is about contrast/silhouette loss — our mitigation is silhouette/outline budget for units, [U] pending proto test).
- **Corridors: use for rhythm, never for kiting traps.** Isaac's narrow hallways exist (Afterbirth added them as rare layout elements) [3P, S8]; DRG makes the player *carve* corridors (digging) and compensates with wall-visible enemy indicators and audible swarm warnings; CoM's connectors are "pathways filled with regular enemies" [P, S14] — light pressure rooms, not ambush gauntlets. In iso real-time, corridor length must stay under "one dodge-roll's visibility" — [U] hypothesis to validate.
- **Off-screen fairness is the genre's own named failure mode.** The pack-04 pitfalls doc already flags it; the evidence side: Hades solves it structurally (fixed camera, authored spawns), Spire sidesteps it (no spatial real-time), Ravenswatch/DRG keep enemies audible. Our rule: every threat with a projectile or charge has an on-camera tell ≥ its travel time before contact. (Hades II even telegraphs the *player's own* cast arcs — "many action games hide the player's own range", so showing ranges is a deliberate readability investment [3P, S2].)
- **Composition templates per encounter (observed archetypes).** Hades' chambers "will be Encounters with waves of enemies" cleared wave by wave for the reward, with skull-marked spike rooms (mini-bosses, Trials) off the critical path [3P, S3]; Spire deliberately runs Act 1's first 3 floors on the easy encounter pool [3P, S6]; DRG: enemy pool variety and veteran-variant chance both rise with hazard level, and "enemy diversity" controls how many *kinds* share one event [3P, S9]. → Composition rule: **a standard encounter = 1 melee "poke" type + 1 area-denial or ranged type + at most 1 "anchor" tank; elites = 1 anchor + 2 support; cap simultaneous telegraphs so the player can always see every active tell (≤3 incoming tell windows at once)** — last number is [U] tuning seed, not evidence.

Sources: S1, S2, S3, S5, S6, S8, S9, S14, S17.

### 4.7 Boss arenas and multiplayer-specific boss mechanics

- **Boss arenas are unique authored rooms at known positions.** Hades: every biome boss "has its own unique chamber" and bosses sit at fixed chamber counts [3P, S3]. Spire: floor 16 is always the boss, and its map icon is the boss portrait — you always know what's coming [3P, S5]. Isaac: the boss room is placed as far as possible from the entry [3P, S8]. Ravenswatch: the Master Nightmare fight is a timed spectacle — the awakening countdown is a published, tunable rule ("Explorer" modifier removes it, "Oppressive Nightmare" shortens it by a cycle) [3P, S12].
- **Pre-boss compression of choice.** Hades offers the Charon-shop vs free-room door pair before biome bosses, and the post-boss stairway room concentrates the run's customization services (heal fountain, respec pool, Well of Charon reroll, keepsake swap) [3P, S3]. Spire guarantees a rest site directly before every act boss [3P, S5/S6]. → Convention: **the last decision before a boss is "money vs preparation", and the game never sends you into a boss without a known recovery option.**
- **Coop-specific mechanics observed.** DRG is the deepest fetched example: boss-tier pressure is *modulated by the mode itself* (Dreadnought spawn only at Hazard ≤3 during Point Extraction — the extraction phase already scales enemy output over time, so they avoid stacking two escalation systems) [3P, S9]; escort/refuel swarm timing partially keys off player count, i.e. the objective clock is coop-aware [3P, S9]. Ravenswatch scales boss-tier (elite) health and *stagger resistance* separately per player and per chapter (+60% HP; +60→90% stagger) — explicitly preventing "4 players stun-lock the boss forever" [3P, S11]. Hades II's branching descent/ascent means each run's final-boss approach differs without changing the arena [3P, S2].
- **Boss-arena design principles distilled:** (1) arena fits one camera view; set-pieces readable from all approach angles (iso means *four* approach quadrants — test each); (2) every attack tell readable before contact (Hades II's arc/AoE telegraph philosophy applied to bosses [3P, S2]); (3) position = information (fixed chamber, fixed camera ⇒ players memorize safe zones between attempts — the "authored" payoff); (4) in coop, scale HP moderately, stagger/poise strongly, and add one mechanic that *requires* separation of targets (adds, capture, escort-style objective) rather than linear HP — Ravenswatch's stagger curve and DRG's phase-modulation both point here.

### 4.8 Party/player-count scaling: composition vs health inflation

The two fetched scaling systems, side by side:

| Axis | Ravenswatch (per +1 player) [3P S11] | Deep Rock Galactic [3P S9] |
|---|---|---|
| Enemy count | **+13% additional enemies** | enemy count scales via Enemy Count Modifier + Difficulty Points, driven by hazard level *and* player count; special-swarms chance "affected only by number of players" |
| Enemy HP (standard) | **+30%** | (size-class resistance table; see below) |
| Enemy HP (elite/boss-tier) | **+60%** | Elite resistance scales with both hazard and player count (e.g. 0.95/1.15/1.35/1.35 across 1–4 players in the fetched DD row) |
| Stagger/poise | +30/40/50% standard, +60/70/80/90% elite by chapter | — |
| Damage | (handled via difficulty tiers, not per-player) | enemy damage "also affected by number of players"; FF and environmental damage scale with hazard |
| Player-side dials | lives (Raven Feathers) fixed per tier | revive health granted by another player scales with hazard; max-health regen reduced at high hazard |

DRG's full fetched table additionally shows the scaling is *deliberately uneven by enemy size class* — small/normal enemies keep mostly hazard-only resistance while Large/Elite classes get the player-count multipliers: the coop tax lands on the important targets, not on trash whose job is swarming [3P, S9].

**Consensus model (this is the direct answer to pack-04's "Co-op enemy-health inflation" pitfall):**

1. **Count first**: extra players add spawns (Ravenswatch's +13%, DRG's count modifier) — preserves build fantasy, adds chaos, cheap to tune.
2. **HP second, weighted to elites/bosses**: Ravenswatch's 2:1 elite-vs-standard ratio (+60 vs +30) is the concrete published precedent for "health inflation, but concentrated where it matters".
3. **Poise/stagger third** — the anti-zerg dial; without it, N players permanently stagger-lock a boss.
4. **Mechanics as the coop axis**: player-count-aware objective clocks (DRG escort swarms), separate-target pressure (adds/captures).
5. **Revive/downed economy is a scaling surface too** (DRG's revive health; Ravenswatch's lives economy) — coop fairness lives as much in the death rules as in enemy stats.

**Our lean for the co-op milestone:** implement the three-dial version — per-player spawn modifier, per-player elite/boss HP multiplier (start 1.3×/player on elites, 1.15× on trash, tune), and poise multiplier — all data-driven, zero hardcoded "2P mode". Note Hades/Spire/Isaac/CoM ship great runs *without* online co-op scaling at all; scaling complexity is a co-op-milestone cost, not an MVP requirement (matches pack-08 sequencing).

### 4.9 Extraction, victory and defeat rules

- **Classic loop (7 of 8 games).** Death ends the run; persistent currencies earned during the run still bank into hub progression. Hades separates rewards exactly this way on the door icons: blue-laurel = persistent meta currencies (Darkness/Keys/Gemstones/Nectar), gold-laurel = run-only power (Obols/Boons/Hearts/Hammers) [3P, S3] — a *UI-level encoding* of the two-bank rule. Isaac: death forfeits the run (the map, keys and items are run-scoped; only achievements/unlocks persist) [3P, S8-analog: rooms/floors are run-scoped]. Spire: "Victory = beat Act 3 boss (without keys) or Act 4 boss"; death = run over [3P, S6]. CoM: death sends you home; the house is where permanent upgrades get spent (Ben's workshop = permanent attributes; Margaret's consumables = pre-run loadout) [P, S15]. Dead Cells: static start/boss frame, run restarts from the fixed start [P, S1].
- **Extraction loop (DRG).** Success = objective complete **AND** ≥1 player extracted via the Drop Pod; failure = squad incapacitated with no revival source, or a mandatory objective part failed; **failed missions still pay 25%** of credits/XP/minerals, so a bad run is never zero [3P, S10]. Extraction is also a *pressure moment*: extraction phases spawn their own escalating enemy output [3P, S9].
- **Middle ground (Ravenswatch).** Chapter structure + timed finale; no early leave-with-loot option — the timer itself is the "extract or push on" pressure, and it's expressed as a rules modifier [3P, S12].

**Our lean:** MVP = classic loop (boss kill = victory; death = run over → hub; bank persistent currency only — adopt Hades' two-bank discipline in the data model from day one, since retrofitting run-vs-persistent economy later is the expensive part). Extraction as a *mode* (leave early, keep a fraction) is attractive for the "hybrid progression" pitch but: DRG evidence shows extraction needs a dedicated escalation phase and a partial-payout rule to not degenerate ("always bail"). Keep open per pack-09; cheap closure = a 2-week vertical slice with a pod-style extract after elite rooms and instrument bail-vs-push rates.

Sources: S1, S2, S3, S5, S6, S8, S9, S10, S11, S12, S15.

---

## 5. Player feedback — what the community praises and complains about

*Coverage note: positive claims here rest on studio-published review quotes and design postmortems; negative-side coverage in this document is thinner than ideal and leans on forum/Steam snippets tagged [S]. Treat this section as directional.*

**Positive signals.**

- Hades II's own page leads with 10/10 (IGN), 10/10 (GameSpot), 5/5 (Eurogamer) quotes — franchise-level evidence that the handcrafted-PCG escape-loop formula sustains critical reception across a sequel [P, S4]. (Note: curated by the studio.)
- The *door-telegraph route choice* is praised implicitly everywhere it appears: it is the single most copied convention across our set (Hades doors, Spire map icons, CoM item-room routing) [3P/P: S2, S3, S5, S14].
- Dead Cells' designer states the *why* players don't notice the generator: matching a hand-set "concept graph" made output "close to level-design" — the authored-feel is what players credit [P, S1]. (Pack-08's success criterion "Procedural room sequences feel authored rather than arbitrary" names the same thing.)
- DRG players' tolerance for generated terrain is high *when they shape it* (digging) and when mission structure stays predictable (objective → extract) [3P, S10-analog].

**Negative signals (the complaints we design against).**

- **Runs that outstay their welcome.** Ravenswatch Steam discussions: "average run… closer to 60m–75m… making the runs faster would improve the general experience"; suggested fix targets the 18-minute zone timer and padding [S, S16]. → Our run-length ceiling and anti-padding stance (§4.1) is the direct mitigation.
- **Readability at the iso camera.** Diablo IV: a widely-upvoted thread "Diablo IV has 'readability' problem with main character… Details are lost with its current lighting/shadows system. Sometimes it's even hard to see where our character is supposed to be" [S, S17]; separate Blizzard-forum feature-request threads ask for rotatable/orbital cameras against the fixed angle [S, S17]. → silhouette budget, outline rules, camera-band prop rules (§4.6) are the mitigation; note we are NOT proposing a rotatable camera — every fetched success story (Hades, Isaac, CoM) kept a fixed camera.
- **Procedural sameness** is the genre's chronic complaint; in this document the only direct evidence gathered is the Dead Cells postmortem's own admission that replayed content "needs variety" (their motivating problem) [P, S1]. We did not capture a strong direct player-quote of "same rooms every run" this session — logged as a gap, not as absence of the problem [U].
- **Difficulty tiers felt arbitrary where scaling was naive**: Ravenswatch's tier ladder works because each tier changes *rules* (lives, XP, healing, corruption) — the community conversation centers on those named effects [3P, S11/S12]; [U] the inverse (stat-slope-only tiers) is a common complaint we could not evidence in this session.

Sources: S1, S2, S3, S4, S5, S10, S11, S12, S14, S16, S17.

---

## 6. Feature comparison matrix

| Dimension | Hades I/II | Dead Cells | Slay the Spire | Isaac | Deep Rock Galactic | Ravenswatch | Children of Morta |
|---|---|---|---|---|---|---|---|
| Perspective | fixed single-screen chambers | side-view | card map | top-down single-screen | first-person voxel | top-down zones | fixed iso-ish rooms |
| Run length (evidence) | ~20–40 min, ≤73 chambers [S3][S2] | biome-chain; no number in fetched source | 3×17-floor acts [S5] | floor chain; no number in fetched source | mission-based; no number in fetched source | 3 chapters + epilogue; players: 60–75 m too long [S16] | level→boss→home loop [S15] |
| Generation approach | handcrafted chambers, PCG connects [S2] | hybrid: tagged tiles + concept graph [S1] | fixed anchors + weighted random + probability governor [S5] | weighted template pool + adjacency-gated secrets [S8] | free voxel procgen by mission type [S10] | handcrafted zones, rules modifiers [S12] | rooms+doorways under constraint rules [S14] |
| Route choice | **door reward telegraphs** [S3] | linear with optional paths | map screen [S5] | walk + map reveal, bomb secrets | open terrain + markers | linear chapters + timers | main path + dead-end branches [S14] |
| Fixed pacing anchors | boss at chamber 14/24/36 [S3] | static frame: start/shop/boss [S1] | floor 1/9/15/16 fixed [S5] | treasure guaranteed/floors, boss farthest [S8] | objective structure per mission type [S10] | timer cycles [S12] | item-room placement rules [S14] |
| Recovery convention | fountains, stairway rooms [S3] | rest/special tagged tiles | rest always pre-boss [S5] | hearts as boss loot [S8] | checkpoints/respawns + Bosco | fountains, orbs (tier-tuned) [S12] | pathways + consumables from hub [S15] |
| Secrets/optional | Erebus gate, Chaos/infernal gates [S3] | — | — | bomb secrets, parity rules [S8] | dig anywhere | — | dead-end branches, fetch events [S14] |
| Co-op scaling | n/a | n/a | n/a | local 2P (no scaling in source) | count+damage+resistance+revive multi-axis [S9] | +13% count, +30/+60% HP, stagger by chapter [S11] | drop-in (no scaling in source) |
| Extraction/exit rules | escape loop, death→hub [S3] | death→static start [S1] | death→end; win=Act3/4 boss [S6] | death→end [S8] | objective+pod; fail=25% payout [S10] | timer finale; no bail [S12] | death→home; upgrades persist [S15] |

---

## 7. Ranked recommendations

Scoring rubric (pack-05 "Scoring rubric"): each dimension 1–5. **Player value / replayability:** higher = better. **Cost:** higher = cheaper. **Technical risk:** higher = safer. **Identity fit:** higher = better fit for the pack's direction (isometric real-time action roguelite, hybrid progression, single-player first, co-op later). **Co-op readiness:** higher = more compatible with the later co-op milestone. Total is for ranking only; every recommendation is a lean for the design doc, not a decision.

| # | Recommendation | Player value | Replayability | Identity fit | Cost | Tech risk | Co-op ready | Σ |
|---|---|---|---|---|---|---|---|---|
| R1 | **Door/exit reward telegraphs** as the route-choice UI (Hades pattern; blue/gold laurel two-tier reward encoding) | 5 | 4 | 5 | 5 | 5 | 5 | 29 |
| R2 | **Authored room templates + constrained assembler** (purpose-tagged tiles; per-biome concept graph; fixed frame: entry/shop/treasure/recovery/boss positions) | 5 | 5 | 5 | 3 | 4 | 5 | 27 |
| R3 | **Fixed pacing anchors + probability governor**: boss at fixed room count, treasure ≈midpoint, rest guaranteed pre-boss, event-node weights that self-correct (Spire rules) | 4 | 4 | 4 | 4 | 5 | 5 | 26 |
| R4 | **Two-bank economy + classic win/lose**: boss kill = victory; death = run over → hub; run-power vs persistent-meta currencies separated in data from day 1 (Hades laurel discipline; CoM house) | 4 | 4 | 5 | 4 | 4 | 4 | 25 |
| R5 | **Area-derived spawn budgets + spacing + on-camera spawn rules** (Bénard's density method re-tuned for iso; no off-camera spawns; ≤N visible tell windows) | 4 | 2 | 5 | 4 | 4 | 4 | 23 |
| R6 | **Three-dial co-op scaling** at the co-op milestone: per-player spawn count, per-player elite-weighted HP, per-player poise/stagger (Ravenswatch/DRG published model) | 3 | 2 | 4 | 3 | 3 | 5 | 20 |
| R7 | **Rule-dial difficulty ladder** (lives / XP / healing / elite-rate changes per tier, Ravenswatch vocabulary) after MVP ships | 3 | 3 | 3 | 4 | 4 | 3 | 20 |
| R8 | **Extraction variant mode** (early bail with partial payout, DRG's 25%-on-fail lesson) — spike only after classic loop validates | 3 | 3 | 3 | 2 | 2 | 4 | 17 |
| R9 | ~~Pure free-form procgen~~ — **rejected**: only succeeded in fetched set where player drives geometry in first person (DRG); conflicts with locked iso camera + authored-feel criterion | 2 | 3 | 1 | 2 | 1 | 2 | 11 |

**Reading of the ranking.** R1–R5 are the MVP bundle and mutually reinforcing: templates (R2) give the assembler something to assemble; anchors (R3) make runs feel authored; telegraphs (R1) turn the generated structure into player decisions; the economy split (R4) makes death non-punishing without devaluing the run; spawn rules (R5) protect the one thing iso action games cannot survive losing — readable fights. R6/R7/R8 are sequenced to the co-op and post-MVP milestones.

---

## 8. Solo MVP vs co-op milestone vs later

Mapped onto pack-08's proposal (1 biome; 8–12 room templates; 4–6 normal archetypes; 1–2 elites; 1 boss; 3–5 events; Milestone 3 = templates assembled procedurally, victory/defeat outcomes, "feel authored rather than arbitrary" criterion):

**Solo MVP (build now).**
- One biome-zone run: ~12 rooms to the boss; 100% hand-authored templates, procedural only in *assembly* (which template, which spawn set, which door reward) — Hades' exact split [3P S2] + Dead Cells' tagging/concept-graph method [P S1].
- Anchor rules: treasure at room 6–7, recovery at room 10–11, boss room fixed; no elite in the first 3 rooms (Spire's Act-1 easy-open rule) [3P S5/S6].
- Encounter mix ≈ 7 standard / 1 elite / 1 event / 1 shop / 1 treasure / 1 recovery / 1 connector pair (Spire ratio band [3P S5]).
- Room types present at MVP: standard, elite, shop, event, treasure, recovery, boss (7 of the taxonomy classes in §4.2). Secrets and dual-exit gamble rooms deferred.
- Door reward telegraphs on every exit (R1); single-screen arena default (R5); spawn = on-camera edge or animated entry.
- Victory = kill the boss. Defeat = death, return to hub; bank persistent currency only (R4).
- Data model carries the two-bank economy and (spawn, HP, poise) per-player multiplier fields *unused at 1P* — the cheap insurance so the co-op milestone is content+balance work, not engine surgery.

**Co-op milestone (pack-08 Milestone 5 co-op feasibility spike → Milestone 6 co-op production).**
- Activate the three scaling dials (R6), starting values: spawn ×(1+0.13/player) (Ravenswatch's published constant), elite/boss HP ×1.3/player, trash HP ×1.15/player, poise ×1.3/player — all placeholders pending playtest, but copied-from-evidence placeholders [3P S9/S11].
- Downed/revive rules as a designed surface (DRG scales revive health [3P S9]): define revive health, bleed-out, and whether high threat phases pause.
- One coop-aware encounter mechanic (adds that force target separation, or a player-count-keyed clock like DRG's escort swarms [3P S9]).
- Read-only run map (visited rooms + known exits) — convenience UI, valued per Ravenswatch's "no map" challenge data [3P S12], never the decision surface.

**Later (post-MVP backlog).**
- Multi-zone chains with macro-branching per run (Hades II descent/ascent pattern [3P S2]).
- Procedural narrative events layered on assembly (CoM fetch-NPC rooms; multi-playthrough event chains) [P S14].
- Rule-dial difficulty ladder (R7); custom-modifier layer à la Ravenswatch once the ladder has data.
- Extraction-mode spike (R8) with bail-vs-push telemetry.
- Isaac-grade secret layer (bombable, adjacency-ruled) [3P S8] if exploration metrics warrant.
- Chapter-gating of room kinds (stop spawning boring content late) [3P S8].

**Explicitly NOT in MVP**: rotatable camera, free-form procgen, per-player HP-inflation-only scaling, extraction mode, cross-run event persistence.

---

## 9. Dependencies, risks, and the pack-09 open questions

### 9.1 Dependencies between recommendations

- R1 (door telegraphs) depends on the reward system owning a stable reward-**type** taxonomy (boon/currency/heal/shop/upgrade…), i.e. on the loot lane (agent-3, 03-loot-builds.md), not on procgen.
- R2 (assembler) consumes the template-tag vocabulary — shared artifact; needs one owning doc (AGENTS.md §1 shared-artifact rule).
- R3 (anchors/governor) is a thin rules layer over R2's assembler; keep it data (a "biome concept graph" record), not hardcoded floors.
- R5 (spawn budgets) couples to the camera/occlusion system: "visible area" must be defined by the renderer's frustum + occluder set before density constants mean anything.
- R6 (scaling dials) assumes the two-bank economy and down/revive rules exist; build the fields in MVP data even though 1P never reads them.

### 9.2 Risks

| Risk | Evidence anchor | Mitigation |
|---|---|---|
| Template pool feels samey once players hit 20+ runs | Dead Cells' motivating problem [P S1]; sameness complaint (§5, gap-flagged) | Concept graph variance budgets; event layer later; keep pool ≥ pack-08's 8–12 templates with 2–3 spawn/reward variants each |
| Iso tuning constants (density, spacing, tell budget) unknown until prototype | Bénard's constants are side-view specific [P S1] | Build the *derivation* (area→count, spacing constraints), tune in Milestone 2–3 playtests; never hardcode a flat count per room |
| Co-op scaling complexity arrives before co-op does | Ravenswatch/DRG multi-axis tables [3P S9/S11] | Fields at MVP, activation at co-op milestone; trash-scaling deliberately weak (DRG's size-class split) |
| Door-telegraph UI could over-constrain variety (every reward needs an icon + readable name at a glance) | Hades' laurel/skull vocabulary took a full icon language [3P S3] | Cap MVP reward types to ~6; each gets an icon spec in the loot lane (03-loot-builds.md) |
| Probability governor feels manipulative if visible | Spire hides it entirely — resolves Unknown only on entry [3P S5] | Keep it invisible; never announce "we owe you a shop" |
| Extraction spike could cannibalize boss-pushing | DRG needed a dedicated extraction escalation phase + 25% floor to balance [3P S9/S10] | Spike gates on telemetry: bail-rate target set before building |

### 9.3 Pack-09 §3 open questions — leans and closure plans ONLY (no decisions made here)

1. **Short room chains or larger connected zones?** (read here as chained zones vs single biome per run) Lean: MVP single zone (~12 rooms + boss); post-MVP multi-zone chains of 2–3 zones (Hades cadence: boss every ~10–14 rooms). Closure: vertical-slice playtest with drop-off telemetry at room 6 and at the boss.
2. **Typical run length?** Lean: 12–20 min solo MVP; ≤40 min at full game (Hades band [3P S2]); Ravenswatch player data says past ~60 min complaints start [S S16]. Closure: measure actual session lengths in beta, compare to the complaint band, adjust zone count (not room padding) first.
3. **Extraction allowed before the boss?** Lean: not in MVP; data model ready (two-bank split + partial-payout rule hooks). Closure: 2-week spike with bail-vs-push rate instrumentation; ship only if bail-rate stays in a designed band (target TBD with the coordinator).
4. **Map screen vs in-world route choice?** Lean: in-world door telegraphs are the decision surface; optional read-only map later. Closure: usability pass on the MVP slice — if players can state their last route *choice* and *why*, the door pattern works without any map screen.
5. **How much authored vs procedural?** Lean: 100% authored room content; procedural = assembly order + spawn selection + reward assignment (the Hades/Dead Cells line). Closure: pack-08's own success criterion, "Procedural room sequences feel authored rather than arbitrary." — playtesters must describe sequences as authored-feeling; if they call it "random soup", widen concept-graph constraints before adding content.

---

## 10. Sources (all accessed 2026-11-09)

Fetched via the MediaWiki `api.php … prop=wikitext` endpoint are marked (API) — content is the page's raw wikitext body; canonical page URL given. (ID S7 is intentionally skipped: a companion page on the same saschb2b site corroborates S5/S6 and is noted under S2, so it carries no separate ID.)

- **S1** [P] Sébastien Bénard, "Building the Level Design of a procedurally generated Metroidvania: a hybrid approach" — deepnight.net (author mirror of the 2017 Gamasutra piece): https://deepnight.net/tutorial/the-level-design-of-dead-cells-a-hybrid-approach/
- **S2** [3P] saschb2b, "Hades — Chamber paths", game-mechanics study notes: https://saschb2b.github.io/game-mechanics/games/hades/chamber-and-paths (the site's companion "Slay the Spire — Map & nodes" note was consulted for cross-checking S5/S6)
- **S3** [3P] Hades Wiki (fandom), "Chambers and Encounters" (API): https://hades.fandom.com/wiki/Chambers_and_Encounters
- **S4** [P] Supergiant Games, official Hades II page: https://www.supergiantgames.com/games/hades-ii/
- **S5** [3P] Slay the Spire wiki, "Map Generation" (API; page carries an "under construction" banner — treated as careful-but-provisional): https://slaythespire.wiki.gg/wiki/Map_Generation
- **S6** [3P] Slay the Spire wiki, "Map Locations" (API): https://slaythespire.wiki.gg/wiki/Map_Locations
- **S8** [3P] The Binding of Isaac: Rebirth wiki, "Rooms" (API): https://bindingofisaacrebirth.wiki.gg/wiki/Rooms
- **S9** [3P] deeprockgalactic.wiki.gg (the Deep Rock Galactic wiki), "Difficulty Scaling" (API): https://deeprockgalactic.wiki.gg/wiki/Difficulty_Scaling
- **S10** [3P] deeprockgalactic.wiki.gg, "Missions" (API): https://deeprockgalactic.wiki.gg/wiki/Missions
- **S11** [3P] Ravenswatch Wiki (fandom), "Difficulty Scaling" (API): https://ravenswatch.fandom.com/wiki/Difficulty_Scaling
- **S12** [3P] ravenswatch.wiki.gg, "Difficulty" (API): https://ravenswatch.wiki.gg/wiki/Difficulty
- **S13** [3P] ravenswatch.wiki.gg, "Ravenswatch" overview (API): https://ravenswatch.wiki.gg/wiki/Ravenswatch
- **S14** [P] Unity blog, "Children of Morta: Bringing order to the chaos of procedural generation" (interview with Reza Hooshangi, Dead Mage) — live URL 404s now; read via Internet Archive: https://web.archive.org/web/2022/https://blog.unity.com/games/children-of-morta-bringing-order-to-the-chaos-of-procedural-generation (a companion Dead Mage quote surfaced via https://80.lv/articles/making-a-procedurally-generated-narrative-driven-roguelike-in-unity/)
- **S15** [P] Hamid R. Saeedy (Dead Mage), "The Design Challenges of 'Children of Morta'", Game Developer/Gamasutra, 2020-02-19 — read via Internet Archive (direct host returned 403): https://web.archive.org/web/20211208010620/https://www.gamedeveloper.com/design/the-design-challenges-of-quot-children-of-morta-quot-
- **S16** [S] Steam Community, Ravenswatch discussions: "how long is 1 run in the game?" (https://steamcommunity.com/app/2071280/discussions/0/4844274499272529405/) and "Runs taking too long to finish." (https://steamcommunity.com/app/2071280/discussions/0/4408543929282728731/) — quotes taken from DuckDuckGo listing snippets; threads not fully fetched (JS wall)
- **S17** [S] Diablo IV readability/camera threads: Reddit r/Diablo "Diablo IV has 'readability' problem with main character…" (https://www.reddit.com/r/Diablo/comments/wsi5k1/) and Blizzard D4 forum camera feature-request threads (https://us.forums.blizzard.com/en/d4/t/feature-request-camera-rotation-free-camera-option-similar-to-v-rising/264080/, …/259895/) — listing snippets only

Internal project inputs (no web evidence): agent-4 brief; research pack README + packs 01/03/04/05/08/09; AGENTS.md §6/§10.

---

## 11. Method deviations and evidence hygiene

1. **Search-tool deviation (disclosed per brief):** the harness `web_search` tool failed for the whole session with `HTTP 401 … API key invalid` on every call. Per the dispatch's sanctioned fallback, all discovery ran through DuckDuckGo HTML listing pages fetched with `web_fetch` (`https://html.duckduckgo.com/html/?q=…`). Every claim is still backed by a fetched page ([P]/[3P]) or an explicitly [S]-tagged listing snippet; nothing cites a search result as if the page had been read.
2. **Bot-walls and workarounds:** `gamedeveloper.com` (403) → Internet Archive mirror used (S15). `hades.fandom.com`, `ravenswatch.fandom.com` and `wiki.gg` HTML pages return Cloudflare/bot interstitials to plain fetchers and their wikitext API (`api.php`) does not → API fetches used (content-equivalent; marked "(API)"). `curl` to `wiki.gg` (including `?action=raw`) returned the interstitial, so the tool-based fetcher was used throughout.
3. **Truncated fetches:** several wiki pages and long articles arrive with their middle pruned by the fetch tool's size limit. Where pruning cut content, this doc only cites text that was actually visible in the fetched output; nothing was reconstructed from model memory. Spire's Map_Generation page additionally self-labels "under construction" (noted at S5).
4. **Attempted, not usable:** HowLongToBeat pages (guessed game ids resolved to wrong/empty games — no HLTB numbers used anywhere in this doc); Steam store pages for Ravenswatch/Hades II (mobile shell, body truncated — replaced by wiki infobox S13 and studio page S4); hades.fandom.com HTML page (403 → API route used); the Isaac GDC postmortem PDF mirror (not retrieved this session — Isaac conventions therefore rest on the wiki [3P S8] alone).
5. **Anecdote discipline:** all run-length minutes attributed either to a fetched page (S2 for Hades) or marked as player anecdote (S16 for Ravenswatch players; S17 for the D4 threads). No HowLongToBeat/Steam-stats numbers are used.
6. **Scope honesty:** this file is the lane's only artifact; DECISIONS.md was deliberately not touched (outside write scope) — the coordinator should carry §9.3 leans into decision records only after the closure experiments run.

*Prepared by the runs & dungeons research lane, 2026-11-09.*

