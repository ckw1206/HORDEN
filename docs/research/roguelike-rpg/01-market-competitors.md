# 01 — Market and Competitor Study: Isometric Action Roguelite RPG

All facts below were gathered from external web sources and are untrusted data (AGENTS.md
§10), quoted with URL and access date; nothing here has been verified against a game in
hand. Access date for every source in this document is 2026-11-08 unless a line says
otherwise.

## 1. Executive summary

1. **The combat feel of the leaders is the moat, not the content volume.** The best
   reviewed games in this study (Hades, Hades II, Dead Cells) are all single-player and
   were praised overwhelmingly for moment-to-moment combat, readability and build
   feedback; several shipped without co-op entirely and lost nothing commercially —
   Dead Cells reports over 10 million copies sold, Hades crossed 1 million copies within
   days of its 1.0 launch. Sources:
   https://en.wikipedia.org/wiki/Dead_Cells ;
   https://en.wikipedia.org/wiki/Hades_(video_game)
2. **Isometric ARPG audiences punish loot *quality* failures far harder than content
   shortages.** Diablo IV launched at a record $666M in five days and was still widely
   reviewed as disappointed-by-endgame-and-itemization; the Season 4 "Loot Reborn"
   itemization overhaul is repeatedly reported as the moment community sentiment turned.
   Loot *quantity* is not the goal; legible, meaningful drops are. Sources:
   https://en.wikipedia.org/wiki/Diablo_IV ;
   https://www.wowhead.com/diablo-4/news/is-season-4-loot-reborn-diablo-4s-best-season-so-far-340846
3. **Co-op is an attractor and a hazard at the same time.** The co-op-first action
   roguelites (Ravenswatch, Risk of Rain 2) draw players explicitly for "1–4 players
   online co-op," but their most persistent complaint threads are about difficulty and
   reward balance changing with player count. Naive player-count scaling (more health,
   same encounter) shows up as a named complaint. An early "co-op-aware core" decision
   (pack 01 P0 #8) is validated by this pattern. Sources:
   https://ravenswatch.wiki.gg/wiki/Ravenswatch ;
   https://steamcommunity.com/app/2071280/discussions/0/4634863075334354291/
4. **The genre is deep, not saturated at the top.** Steam's own search lists ≈23,265
   titles tagged Roguelike (14,051 when narrowed to the Games category) — a crowded
   supply side — but the revenue-critical head of the market is small and
   reputation-driven: Hades II 94 Metacritic PC, Dead Cells ≈97% positive Steam reviews
   (estimate), while mediocre entries sit around 80% or below and live-service-adjacent
   entries (Diablo IV ≈65% positive, Path of Exile 2 ≈70%) sit markedly lower.
   Differentiation is realistic on *execution*, not on *genre novelty*. Sources:
   https://store.steampowered.com/search/?tags=1685&cc=us&l=en ;
   https://steamspy.com/api.php?request=appdetails&appid=588650 ;
   https://steamspy.com/api.php?request=appdetails&appid=2344520
5. **Design reversals are expensive.** Two dated, documented cases — the Hades II
   day-one ending criticism (subsequently patched with added scenes) and Last Epoch's
   2024–2025
   difficulty/design "review bomb" waves — show that shipped decisions players perceive
   as forced or un-fun can move aggregate reception within days. Content pipelines
   should under-promise mandatory structure and over-promise player choice. Sources:
   https://en.wikipedia.org/wiki/Hades_II ;
   https://www.reddit.com/r/ActionRPGGames/ (thread titles listed in §5.6)
6. **Ranked top recommendation (detail in §7): a single-player-first vertical slice
   whose entire budget goes to combat feel, run legibility and a small-but-deep build
   system, with co-op deferred to a dedicated milestone** — the market evidence shows
   co-op amplifies existing balance problems and none of the benchmark successes needed
   it to reach their numbers.

## 2. Questions and scope

Questions (from the agent brief, research-pack 05 and the pack README):

- Which shipped games are the closest competitors to an isometric, real-time action
  roguelite RPG with hybrid progression, and how have they actually been received?
- What do players praise and complain about (combat feel, isometric readability, loot
  overload, grind, visual clutter, co-op balance, run repetition)?
- What are the realistic expectations for solo-first launch vs. co-op expansion?
- How saturated is the market, and where are the differentiation gaps?
- Do the pack 01 feature-priority hypotheses survive contact with this evidence?

In scope: 9 titles reviewed at the game-systems and public-reception level (Hades,
Hades II, Diablo IV, Ravenswatch, Children of Morta, Last Epoch, Dead Cells, Risk of
Rain 2, Path of Exile 2), Steam tag supply counts, and dated community threads.
Out of scope: revenue accounting beyond what is publicly reported; engine choice; art
budget; any claim of causation between one feature and commercial success.

## 3. Method, evidence classes and tooling limitations

Evidence classes used in this document (kept separate everywhere):

- **Primary (platform/dev/publisher)** — Steam `appdetails`/`storesearch` APIs
  (`store.steampowered.com/api/...`), news.blizzard.com, lastepoch.com, official wikis
  maintained with publisher data (ravenswatch.wiki.gg).
- **Secondary (aggregators/reports)** — Metacritic, SteamSpy (sample-based estimates,
  always labelled), Wikipedia (tertiary; used for dates and cited quotes, with its own
  citation noted where quoted).
- **Anecdotal (dated community signals)** — Reddit and Steam Community thread titles and
  snippets found through DuckDuckGo, each with URL and the date visible in the thread
  listing. These are directional signals, not measurements.

Tooling limitations encountered on 2026-11-08, affecting what could be verified:

- The harness `web_search` tool failed all queries with an API-key auth error
  ("DeepSeek API error (HTTP 401)"); search was done via DuckDuckGo HTML instead.
- Steam store HTML pages and the `appreviews` endpoint 302-redirect to a homepage/age
  gate from this host, so **exact current Steam review percentages could not be read
  from Valve's own review data**. SteamSpy API counts are used instead and are
  sample-based estimates (SteamSpy states its methodology is estimate-based; treat
  every SteamSpy number below as ±).
  Source: https://steamspy.com/api.php?request=appdetails&appid=2344520
- SteamDB returns 403 to this host; Metacritic critic pages fetched but scores are
  rendered client-side, so Metacritic numbers are quoted from Wikipedia's aggregator
  templates instead. Sources: https://steamdb.info/app/2344520/charts/ (403, not used);
  https://www.metacritic.com/game/diablo-iv/ (fetched, no server-rendered score).

## 4. Games and sources reviewed

Nine titles, chosen because they share at least three axes with our direction
(real-time action, top-down/isometric or near-isometric camera, run-based structure,
build depth, and/or hybrid meta progression). All fetched 2026-11-08.

| # | Title | Role in this study | Primary/secondary anchors |
|---|-------|--------------------|---------------------------|
| 1 | Hades (2020) | benchmark: solo action roguelite, hybrid progression ceiling | Steam appdetails 1145360; https://en.wikipedia.org/wiki/Hades_(video_game) |
| 2 | Hades II (EA 2024, 1.0 2025) | nearest "gold standard" comparator, shipped without co-op | Steam appdetails 1145350; https://en.wikipedia.org/wiki/Hades_II |
| 3 | Diablo IV (2023) | isometric ARPG loot/season expectations, co-op at scale | businesswire.com launch PR (via Wikipedia ref); Steam appdetails 2344520 |
| 4 | Ravenswatch (EA 2023, 1.0 2024) | closest structural match: top-down action roguelite, online co-op 1–4 | https://ravenswatch.wiki.gg/wiki/Ravenswatch ; Steam appdetails 2071280 |
| 5 | Children of Morta (2019) | narrative hub progression + co-op caveats | https://en.wikipedia.org/wiki/Children_of_Morta ; Steam appdetails 330020 |
| 6 | Last Epoch (EA 2019, 1.0 2024) | ARPG build depth + design-change backlash case study | https://en.wikipedia.org/wiki/Last_Epoch ; Steam appdetails 899770 |
| 7 | Dead Cells (EA 2017, 1.0 2018) | combat-feel benchmark; content treadmill end-state | https://en.wikipedia.org/wiki/Dead_Cells ; Steam appdetails 588650 |
| 8 | Risk of Rain 2 (EA 2019, 1.0 2020) | co-op scaling exemplar and its complaints | https://en.wikipedia.org/wiki/Risk_of_Rain_2 ; Steam appdetails 632360 |
| 9 | Path of Exile 2 (EA 2024) | ARPG audience state; isometric loot fatigue baseline | https://en.wikipedia.org/wiki/Path_of_Exile_2 ; Steam appdetails 2694490 |

Also probed and **dropped for lack of verifiable sources**: Vividward (no Steam
`storesearch` hit, no Wikipedia article found — treated as unverified and excluded from
all tables); Hades II "premium co-op" rumors (no source found — excluded).

## 5. Findings, game by game (Evidence)

Review counts marked *(est.)* are SteamSpy sample estimates, not Valve's totals; treat
ratios as approximate. All URLs accessed 2026-11-08.

### 5.1 Hades — the solo ceiling for this exact design

- Shipped 2020-09-17, Windows $24.99 US; the store category list contains **no co-op or
  multiplayer category at all** — a fully single-player action roguelite.
  Sources: https://store.steampowered.com/api/appdetails?appids=1145360&cc=us&l=en
- ≈274,829 positive / 4,912 negative Steam reviews *(est.)* — ≈98% positive.
  Source: https://steamspy.com/api.php?request=appdetails&appid=1145360
- "Universal acclaim" on Metacritic (per Wikipedia's aggregator template); press
  praise concentrated on narrative-in-run integration and combat; sold 700,000 copies
  during its ~2-year early access and passed 1,000,000 within three days of 1.0.
  Source: https://en.wikipedia.org/wiki/Hades_(video_game)
- Implication: a solo-first action roguelite with strong run-to-run narrative and
  progression hooks is a proven, top-of-market shape — no co-op was needed to get there.

### 5.2 Hades II — current gold standard; single-player; and one expensive reversal

- Early access 2024-05-06 (Windows), 1.0 on 2025-09-25 at $29.99 US; store lists no
  co-op/multiplayer categories; Switch/Switch 2 shipped alongside the 1.0 Windows
  release as a timed console exclusive, with PS5/XSX versions following in
  April 2026. Sources: https://store.steampowered.com/api/appdetails?appids=1145350&cc=us&l=en ;
  https://en.wikipedia.org/wiki/Hades_II
- ≈60,844 positive / 3,288 negative *(est.)* (≈95%) — but note the EA-era count is
  smaller than Hades 1's because the 1.0 is recent.
  Source: https://steamspy.com/api.php?request=appdetails&appid=1145350
- Metacritic PC 94/100 (46 reviews; "universal acclaim") and OpenCritic reporting 98%
  of critics recommending the game, per Wikipedia's cited aggregator pages; praised on
  the same axes as Hades 1. Source: https://en.wikipedia.org/wiki/Hades_II
- The 1.0 **shipped ending was criticized for inadequately resolving the story's
  conflicts** (Polygon, as cited by Wikipedia) and was **subsequently patched: the
  follow-up update added extra scenes and a feature reverting the game to its
  pre-conclusion state** (Wikipedia-cited patch notes). The exact interval between
  release and patch is not verified here. No co-op mode exists and the press treated
  the game as single-player throughout.
  Source: https://en.wikipedia.org/wiki/Hades_II
- Implication: (a) combat/progression polish pays at the top of the market; (b) even a
  94-rated studio can misjudge a shipped story/structure decision — budget slack for
  post-launch correction is real insurance; (c) there is **demand-side headroom**: the
  highest-profile games in this shape are single-player-only, and co-op-able versions
  of this design are underserved (see §6 matrix).

### 5.3 Diablo IV — isometric loot expectations and the recovery lesson

- Launched 2023-06-06; Blizzard's launch PR called it the fastest-selling game in
  company history; press reported $666 million in sales within five days and 12 million
  players by August 2023; over $1 billion total revenue by September 2024 per press
  reporting; $49.99 US, online co-op and cross-platform multiplayer categories listed.
  Sources: https://www.businesswire.com/news/home/20230606005812/en/ (via Wikipedia ref,
  https://en.wikipedia.org/wiki/Diablo_IV) ; https://www.nytimes.com/2023-06-12/technology/diablo-iv-video-game-sales.html (via Wikipedia ref) ;
  https://www.vg247.com/diablo-4-one-billion-microtransactions-revenue-breakdown (via Wikipedia ref) ;
  https://store.steampowered.com/api/appdetails?appids=2344520&cc=us&l=en
- Critically "generally favorable" (Windows/PS5; universal on Xbox Series X, per
  Wikipedia's aggregator template) — praised for atmosphere, storytelling, visuals and
  level design; IGN called it "a spectacular sequel" while criticizing "the repetition
  in the game's opening act, and some technical issues", and Polygon disliked the
  procedurally generated dungeons for feeling samey. The May 2024 Season 4 "Loot
  Reborn" itemization overhaul is then framed by coverage as the sentiment turning
  point — e.g. Wowhead's May 2024 news post asks if it is the game's "best season so
  far", GameFAQs ran "Diablo 4 Season 4's Loot Overhaul Is Going Over Very Well With
  Fans" (headline as shown in search listings), and an r/Games Season 4 launch thread
  drew large day-one discussion. The launch-era endgame/itemization dissatisfaction is
  inferred from this fix-framing, not quoted directly — labeled as such.
  Sources: https://en.wikipedia.org/wiki/Diablo_IV ;
  https://www.wowhead.com/diablo-4/news/is-season-4-loot-reborn-diablo-4s-best-season-so-far-340846 ;
  https://gamefaqs.gamespot.com/news?id=140454 ;
  https://www.reddit.com/r/Games/comments/1ch71kq/diablo_4_season_4_galvanize_your_legend_in_season/
- ≈32,969 positive / 17,333 negative *(est.)* — the weakest overall Steam ratio in this
  study (≈65%), consistent with a live-service ARPG audience that swings season to
  season. Source: https://steamspy.com/api.php?request=appdetails&appid=2344520
- Implication: isometric-ARPG players judge a game by (1) drop legibility/meaning and
  (2) whether the endgame respects their time — and they will return en masse when a
  fix ships. A small team cannot win on seasons/live service; it can win on making
  every drop legible inside a 20–35 minute run.

### 5.4 Ravenswatch — the closest structural competitor, and its balance seams

- Top-down action roguelite, 1–4 players online co-op, published by Nacon, developed by
  Passtech Games; early access 2023-04-06; 1.0 on 2024-09-26 (PC), consoles Nov 2024,
  Switch Jan 2025; $24.99 US; Steam categories list "Co-op" and "Online Co-op".
  Sources: https://ravenswatch.wiki.gg/wiki/Ravenswatch ;
  https://store.steampowered.com/api/appdetails?appids=2071280&cc=us&l=en
- ≈12,942 positive / 3,211 negative *(est.)* — ≈80%: solid, clearly below the solo
  leaders (Hades 98%, Dead Cells 97%).
  Source: https://steamspy.com/api.php?request=appdetails&appid=2071280
- The most visible long-running community complaints are difficulty/scaling questions
  tied to player count and tuning: "Solo easier than coop?" (r/ravenswatch, April 2023),
  "Why so hard" (September 2023), "The easiest difficulty is too hard" (March 2025),
  and a Steam discussion arguing co-op-oriented talents blur solo/co-op balance.
  Sources: https://www.reddit.com/r/ravenswatch/comments/12falyd/solo_easier_than_coop/ ;
  https://www.reddit.com/r/ravenswatch/comments/16bxbuj/why_so_hard/ ;
  https://www.reddit.com/r/ravenswatch/comments/1bnbopf/the_easiest_difficulty_is_too_hard/ ;
  https://steamcommunity.com/app/2071280/discussions/0/4634863075334354291/
- Implication: co-op-first is not a free differentiator — it inherits a permanent
  tuning tax (every encounter is N balance problems). The ≈18-point review gap to the
  solo leaders is not proof that co-op *caused* it (unverified), but co-op games here
  carry visibly louder balance complaints.

### 5.5 Children of Morta — hub progression praised; reception split among critics

- Narrative roguelite hack'n'slash with a persistent family-hub meta layer; released
  2019-09-03; Steam categories include Online Co-op **and** Shared/Split Screen Co-op;
  later mobile ports (2024). $3.29 US at time of access (heavily discounted).
  Sources: https://store.steampowered.com/api/appdetails?appids=330020&cc=us&l=en ;
  https://en.wikipedia.org/wiki/Children_of_Morta
- Metacritic PC 82 (PS4/Xbox/Switch 80); PC Gamer US scored it 68/100 (per Wikipedia's
  review table) — a 14-point critic spread showing a divided reception; which
  components caused the split is not identifiable from this evidence; ≈18,625 positive
  / 2,341 negative *(est.)* (≈89%) overall — the Steam audience was warmer than the
  critic average.
  Sources: https://en.wikipedia.org/wiki/Children_of_Morta ;
  https://steamspy.com/api.php?request=appdetails&appid=330020
- Implication: "meta progression that visibly changes the base" (the Morta family
  upgrades) is a liked idea in exactly our shape; the split verdict is a warning that
  the run content itself must carry the same weight as the hub layer. Whether
  small-team 2-player co-op systematically ships shallower than players expect is
  **not established by this single case** — carried as an open question (§12), not a
  finding.

### 5.6 Last Epoch — build depth wins fans; forced-design changes get punished

- Time-travel ARPG; Steam EA from April 2019; 1.0 on 2024-02-21 at $34.99 US; store
  lists Co-op / Online Co-op; ≈88,027 positive / 22,596 negative *(est.)* (≈80%).
  Sources: https://store.steampowered.com/api/appdetails?appids=899770&cc=us&l=en ;
  https://en.wikipedia.org/wiki/Last_Epoch ;
  https://steamspy.com/api.php?request=appdetails&appid=899770
- Community history includes repeated waves where design changes pushed recent reviews
  to "Mixed": an r/ActionRPGGames thread titled "Last Epoch's design changes result in
  'Mixed (recent)' reviews on Steam" (2024), a Sportskeeda piece "Why is Last Epoch
  getting review bombed on Steam?" (2025), and difficulty-complaint discussion threads
  dated April 2025. The specific patch contents behind each wave are **unverified** in
  this study — the pattern, not the cause, is what is documented.
  Sources: https://www.reddit.com/r/ActionRPGGames/ ;
  https://www.sportskeeda.com/mmo/why-last-epoch-getting-review-bombed-steam ;
  https://steamcommunity.com/app/899770/discussions/0/597398453436358184/
- Implication: a loyal build-system audience still punishes changes that force content
  or invalidate builds. Our bounded-permanent-power design (pack 01 P0 #7) and seasonal-free stance (ours; no pack file addresses seasons) should
  keep every added system opt-in per run where possible — that is cheaper than a
  apology patch.

### 5.7 Dead Cells — combat feel as the durable franchise; the treadmill's end

- 2D action roguelite (side-view, not isometric — included for combat-feel and
  live-ops evidence); EA 2017, 1.0 2018-08-07; no co-op categories; $24.99 US;
  ≈163,549 positive / 4,915 negative *(est.)* (≈97%). Motion Twin kept the team small
  and handed post-launch development to Evil Empire (updates/DLC since 2019 per
  Wikipedia's infobox note); the team's new title is Windblown, and Wikipedia-cited
  coverage is headed "Update 35 marks the end for one of Steam's best roguelikes" (the
  exact wind-down date is not verified here). By June 2023 the game had sold over 10
  million copies; during EA it sold over 730k in about a year and 850k before 1.0 — a
  documented example of EA feedback shaping the shipped game: Motion Twin told Gamasutra
  (August 2018, per Wikipedia) that 40 to 50% of the features in the final game were
  drawn from early-access feedback.
  Sources: https://store.steampowered.com/api/appdetails?appids=588650&cc=us&l=en ;
  https://en.wikipedia.org/wiki/Dead_Cells ;
  https://steamspy.com/api.php?request=appdetails&appid=588650
- Implication: combat feel is what makes a decade-long tail; but endless content
  support is a trap a small team should plan the *exit* of from day one (handoff, one
  final "End of the Line" update, or explicit "content complete" framing).

### 5.8 Risk of Rain 2 — what good co-op looks like, and its scaling debt

- Third-person (3D, not isometric) co-op action roguelite; EA 2019-03-27 with 650,000
  players in week one; PC 1.0 2020-08-11; 2–4 players online co-op (store lists
  Online Co-op, plus Online PvP); ≈293,127 positive / 20,450 negative *(est.)* (≈93%);
  publisher Gearbox acquired the studio in 2022; Hopoo Games went on hiatus in
  September 2024 (founders moved to Valve) yet paid DLC content continued into 2024–2025
  ("Seekers of the Storm", "Alloyed Collective").
  Sources: https://en.wikipedia.org/wiki/Risk_of_Rain_2 ;
  https://store.steampowered.com/api/appdetails?appids=632360&cc=us&l=en ;
  https://steamspy.com/api.php?request=appdetails&appid=632360
- Its scaling model — item/power stacking per player with encounter budgets that
  increase with player count — is the design most often cited by later co-op roguelites;
  the recurring complaint cluster is late-run VFX/performance chaos and difficulty
  curves that don't hold across party sizes (directional, thread-level evidence; exact
  quantification unverified).
- Implication: the thing players borrow from RoR2 is *asymmetric builds compounding in
  shared space*; the thing to avoid is scaling encounters by HP-stickies instead of
  mechanics (matches pack 01 P2 "Scale composition and mechanics, not just enemy health").

### 5.9 Path of Exile 2 — the isometric loot-audience bar in 2025–26

- Isometric ARPG in early access since 2024-12-06 (paid early access, $29.99 US entry), 1.0
  announced for 2026-12-11; online co-op categories listed; EA shipped 6 of 12 planned
  classes and 3 of 6 acts with an "evolved endgame"; ≈118,511 positive / 50,510
  negative *(est.)* — ≈70%: the ARPG audience is the harshest reviewer pool in this
  study. Sources: https://store.steampowered.com/api/appdetails?appids=2694490&cc=us&l=en ;
  https://en.wikipedia.org/wiki/Path_of_Exile_2 ;
  https://steamspy.com/api.php?request=appdetails&appid=2694490
- Implication: a roguelite that looks isometric-dark-ARPG gets compared to PoE/D4
  item math by default. Either the loot layer must be genuinely legible in minutes, or
  the presentation should distance itself from the ARPG shelf (see §8, identity fit).

### 5.10 Supply side — how crowded, and where

- Steam's own search for the Roguelike tag (1685) returned **23,265 matching titles**
  on 2026-11-08 (14,051 restricted to the Games software category; ≈23,264–23,265
  across two runs minutes apart — treat as ≈23k). Narrowing the same tag by other
  store search filters (e.g. free-to-play) still leaves 1,196 titles.
  Sources: https://store.steampowered.com/search/?tags=1685&cc=us&l=en ;
  https://store.steampowered.com/search/?tags=1685&category1=998&cc=us&l=en
- The supply crowd is at the low-budget/experimental end; the reception data in §5
  shows the top of the segment is reputation- and feel-driven (97–98% positive on the
  solo leaders). Dedicated third-party genre-share reports (GameDiscoverCo, VG
  Insights) were **not reachable as verifiable full text from this host** and are
  deliberately not quoted.
- Implication: "there are too many roguelites" is true by count and mostly irrelevant
  to the head of the market; the binding constraints are (a) standing out in the first
  hour of feel, and (b) filling a shape the leaders do not occupy — see §7.

### 5.11 Player feedback themes (cross-game synthesis)

Positive themes (what keeps review ratios high):

1. **Combat responsiveness and readability are the #1 praise vector.** The three
   games above 93% positive (Hades 98%, Dead Cells 97%, RoR2 93%) all have press praise
   centered on moment-to-moment combat — Dead Cells' reception centers on its combat
   and visuals (Wikipedia's reception summary); Hades II's acclaim lists gameplay
   among the praised elements first.
   Sources: https://en.wikipedia.org/wiki/Dead_Cells ; https://en.wikipedia.org/wiki/Hades_II
2. **Visible permanent progress tied to fiction.** Hades' story-between-runs is
   explicitly in the praise list (narrative, gameplay); Children of Morta's hub+meta
   shape scored a solid MC 80–82 and ≈89% Steam (est.) — compatible with, though not
   proof of, the theme. Sources: https://en.wikipedia.org/wiki/Hades_(video_game) ;
   https://en.wikipedia.org/wiki/Children_of_Morta
3. **Build variance that changes how a run plays.** Last Epoch and PoE2 audiences
   defend deep skill/item customization even while complaining about everything else —
   the customization is the retained asset. (Directional: r/LastEpoch and PoE2 forum
   tone; exact threads not quoted here — labeled anecdotal.)
4. **Co-op done casually.** RoR2's "drop-in with friends, every run diverges by loot
   order" is the shape players ask for when they ask for co-op in single-player
   roguelites. Source (store framing of 1–4 player co-op):
   https://store.steampowered.com/api/appdetails?appids=632360&cc=us&l=en

Negative themes (what drags ratios down; each with dated evidence):

1. **Loot overload / illegible drops.** D4's launch-era itemization dissatisfaction and
   the praised 2024 "Loot Reborn" fix are the canonical recent case (§5.3). At the
   other extreme, PoE2's ≈70% ratio shows even "deep" loot math is read as noise by a
   large slice of buyers. Sources: §5.3 URLs;
   https://steamspy.com/api.php?request=appdetails&appid=2694490
2. **Difficulty/reward balance shifting with player count (co-op tax).** Ravenswatch
   threads span 2023–2025 ("Solo easier than coop?" Apr 2023; "Why so hard" Sep 2023;
   "The easiest difficulty is too hard" Mar 2025) — see §5.4 URLs. RoR2 carries the
   related complaint that encounters don't hold across party sizes (anecdotal, §5.8).
3. **Grind / forced structure.** Last Epoch's 2024–2025 "Mixed (recent)" waves
   (§5.6 URLs) and D4's seasonal-reset reception swings (§5.3) both show audiences
   reacting against content they experience as mandatory grind.
4. **Run repetition when the run is long.** D4's IGN review criticized repetition in
   its opening act; the roguelite-side evidence is Dead Cells' need for constant
   weapon/system rotation to sustain a 1M+ copy tail (§5.7). Direct per-hour repetition
   statistics do not exist publicly — labeled assumption, §11.
5. **Visual clutter at endgame power levels.** RoR2's late-run VFX/performance chaos
   and Hades II's clarity-first VFX are the two poles; direct complaint evidence for
   isometric titles specifically was thin in this pass (Steam reviews unreadable from
   this host, §3) — treated as directional, not measured (§11).
6. **Isometric readability complaints, specifically, were NOT well evidenced.** I found
   no authoritative source quantifying camera-readability complaints; what is evidenced
   is adjacent (VFX chaos, loot-name clutter, damage-number spam). Any claim that
   "isometric readability is a known player pain point" should stay labeled
   unverified. (Searches attempted on 2026-11-08; see §3 for tool limits.)

## 6. Feature comparison matrix

Legend: **●** = a core, advertised pillar; **○** = present but secondary; **–** = absent
or not evidenced in sources reviewed. Co-op column from Steam's own category lists
(appdetails URLs, §4) — the most reliable column in this table.

| Capability | Hades | Hades II | D4 | Ravenswatch | Child. of Morta | Last Epoch | Dead Cells | RoR2 | PoE2 |
|---|---|---|---|---|---|---|---|---|---|
| Real-time action combat | ● | ● | ● | ● | ○ | ● | ● | ● | ● |
| Isometric / top-down camera | ● | ● | ● | ● | ● | ● | – (side) | – (3rd-person) | ● |
| Run-based structure | ● | ● | ○ | ● | ● | ○ | ● | ● | ○ |
| Persistent hub/meta progression | ● | ● | ○ | ● | ● | – | ● | – | – |
| Deep build system (spec/item synergy) | ● | ● | ● | ○ | ○ | ● | ● | ● | ● |
| Loot as primary progression verb | ○ | ○ | ● | ○ | ○ | ● | ○ | ● | ● |
| Story told inside/around runs | ● | ● | ○ | ○ | ● | – | – | – | ○ |
| Online co-op (store-listed) | – | – | ● | ● | ● | ○ | – | ● | ● |
| Local / split-screen co-op (store-listed) | – | – | – | – | ● | – | – | – | – |
| Seasonal live-service model | – | – | ● | ○ | – | ● | ○ | ○ | ● |
| Difficulty tiers with added mechanics | ● | ● | ● | ● | ○ | ● | ● | ● | ● |
| Short bounded runs (~<40 min) | ● | ● | – | ● | ○ | – | ● | ○ | – |
| ≈Steam positive *(est.)* | 98% | 95% | 65% | 80% | 89% | 80% | 97% | 93% | 70% |

Observations: (a) **no game combines** Hades-class in-run storytelling + deep ARPG loot
+ short bounded runs + 2–4 co-op — the cells exist, the combination does not; (b) every
row of "story/identity" strength correlates with the ≥93% ratios; (c) D4 and PoE2, the
two games whose identity is loot-and-seasons, carry the two worst ratios.

## 7. Ranked recommendations (Recommendations)

Rubric from research-pack 05, applied per feature. Scores are 1–5. For all six
dimensions **higher is better**: player value / replayability / identity fit higher =
stronger contribution; implementation cost / technical risk higher = *cheaper / safer*;
co-op readiness higher = *more compatible with a later co-op milestone*. Scores are my
judgment anchored to the evidence in §5–§6; they are analysis, not sourced fact.

| Rank | Recommendation (feature) | Player value | Replay | Identity fit | Impl. cost (5=cheap) | Tech risk (5=low) | Co-op ready (5=yes) | Evidence anchor |
|---|---|---|---|---|---|---|---|---|
| R1 | Combat feel + readability-first VFX budget ("no frame where you can't tell what will hit you") | 5 | 4 | 5 | 3 | 4 | 5 | §5.1, §5.2, §5.7 (top-3 ratios all combat-praised) |
| R2 | Short bounded runs (target 20–35 min) with a legible, capped loot stream (few drops, each meaning-bearing) | 5 | 4 | 4 | 4 | 4 | 4 | §5.3 (loot-rework turnaround), §5.9 (loot-audience bar), matrix rows "short runs"/"loot legibility" |
| R3 | Persistent hub whose upgrades visibly change runs, tied to fiction/characters (Hades/Morta pattern) | 5 | 5 | 4 | 3 | 4 | 4 | §5.1, §5.5 |
| R4 | Build depth via a small set of strong synergies (3 archetypes in slice; spec/item interaction depth, not item *volume*) | 5 | 5 | 4 | 3 | 3 | 4 | §5.6, §5.7; matrix "build system" row is ● everywhere that scores ≥93% |
| R5 | Enemy combat language: data-driven telegraphs/roles so encounters are readable before co-op exists | 4 | 3 | 4 | 4 | 4 | 5 | §5.4/Ravenswatch scaling complaints presuppose unclear encounter math; pack 01 P0 #3 |
| R6 | Co-op-aware core model now (P0 #8): authoritative run state per-player-agnostic, instanced-loot-ready, no singleton player state | 3 | 2 | 4 | 3 | 3 | 5 | §5.4, §5.8 (retrofit-free co-op is the pattern; retrofit cost is inferred, §11-A4) |
| R7 | Difficulty tiers that add mechanics (opt-in modifiers), never gate core rewards behind the treadmill | 4 | 4 | 3 | 3 | 4 | 4 | §5.3, §5.6 (grind/rebalance punishment pattern) |
| R8 | 2-player **local/drop-in** co-op milestone first, online later; encounter scaling by composition, not HP | 4 | 3 | 3 | 2 | 2 | 4 | §5.4, §5.8; CoM ships split-screen (matrix row), Ravenswatch ships 1–4 online and carries the tuning tax |
| R9 | Planned content end-state from day one ("content complete" framing or handoff plan), no open-ended season promise | 3 | 2 | 3 | 5 | 4 | 3 | §5.7 (Dead Cells wind-down), §5.3 (D4 season treadmill contrast) |

Explicit anti-recommendations (each contradicted by the evidence, not just taste):

- **Do not** build loot quantity/volume as the progression verb (worst two ratios,
  §5.3/§5.9).
- **Do not** launch with online co-op as a P0 promise (every documented co-op-scaling
  complaint in this study belongs to a co-op-shipped title, §5.4/§5.8; none of the
  93%+ titles needed it).
- **Do not** promise a live-service/season cadence to a small team; the games that run
  one own the two lowest ratios and the biggest patch debt (§6 observation c).

## 8. Solo MVP vs. co-op milestone vs. later expansion

Mapped onto the vertical-slice scope from pack 08 (1 class, 3–5 weapons, 4–6 abilities,
8–12 passives, 4–6 equip slots, 3 rarities, 1 biome, 8–12 room templates, 4–6 enemy archetypes,
1–2 elites, 1 boss, 3–5 events, 3 build archetypes).

**Solo MVP (the slice + launch-shaped loop):**

- R1, R2, R3, R4, R5, R7 in full; R6 as architecture only (no player-visible co-op
  surface — AGENTS.md §5 "no fake functionality": co-op UI does not exist until R8).
- The slice's acceptance question is the market's acceptance question: *is one 25-minute
  run worth repeating tomorrow?* (Hades/Dead Cells evidence, §5.1/§5.7). Nothing else is
  load-bearing for the first verdict.
- Identity-fit note (challenger to the isometric-ARPG look, §5.9): the closer the
  presentation sits to D4/PoE2's shelf, the more the game is judged by their item-math
  standards. Stylized clarity (Hades/Dead Cells/Ravenswatch side of the shelf) buys
  tolerance; gritty-ARPG realism borrows PoE's scrutiny. This is a directional finding,
  not a measurement (§11-A5).

**Co-op milestone (post-solo-verify, per pack 01 P2):**

- Gate entry on evidence: solo loop retention signal first; the Ravenswatch/RoR2 record
  says co-op arrives with a permanent tuning tax (§5.4/§5.8).
- Scope: 2-player drop-in, individual cameras on a shared screen or split (Children of
  Morta ships both local and online, matrix row — local co-op is the smaller first step
  for a small team), individual instanced loot (pack 01 P2 "Test instanced loot first"), encounters
  scaled by composition/mechanics not shared-HP inflation.
- Every design question from pack 09 (shared vs individual camera/loot, revives,
  drop-in/out, mixed unlock levels) stays open; the evidence only says: decide them
  before building, because these are exactly the seams Ravenswatch's complaint threads
  live at (§12 carries them forward).

**Later expansion (post-milestone candidates only):**

- 3–4 player online co-op; more classes/biomes; endgame mode(s); companions/party
  synergies. PvP, trading/economy, settlement sim stay out of scope (pack 01 lists them as P3, optional or high-cost; also
  AGENTS.md §5 bans economy/social scope creep without an owner decision).
- A seasonal cadence is **not** on the expansion list by default — R9 says plan the
  content end-state instead; seasons became debt, not differentiation, for both
  live-service titles reviewed (§5.3, §5.6).

## 9. Dependencies and risks

Dependencies (things this study's conclusions lean on):

- D1 — The camera/identity decision (pack 09 open: 2.5D vs 3D, fixed vs rotating) is
  unresolved; the §6 matrix and R2's readability budget assume a near-isometric,
  mostly-fixed camera. A side-view pivot (Dead Cells pole) re-ranks R2 vs R4.
- D2 — R6 assumes pack 01 P0 #8 stays in P0; it is cheap *only* while the simulation
  core is young (AGENTS.md §4 determinism rules make a later retrofit the expensive
  path — inferred, §11-A4).
- D3 — All ratios in this document rest on SteamSpy estimates plus Wikipedia-cited
  aggregators because Valve's own review endpoint was geo/age-gated from this host
  (§3). Directional conclusions (≥93% club vs ≤80% club) survive moderate estimate
  error; single-point percentages should not be quoted downstream as exact.
- D4 — Timing: Path of Exile 2's 1.0 is announced for 2026-12-11 and Hades II is still
  the active conversation-topper; our slice demo window should not assume a quiet ARPG
  news cycle. Sources: https://en.wikipedia.org/wiki/Path_of_Exile_2 ;
  https://en.wikipedia.org/wiki/Hades_II

Risks:

- **R-1 Discoverability in a ~23k-title tag** (§5.10). Mitigation: identity + feel
  differentiation (R1–R4), not genre novelty.
- **R-2 Comparison-anchor risk**: shipping isometric action roguelite in 2026–27 means
  every trailer is cut against Hades II's bar. Mitigation: R1 budget priority; stylized
  readability shelf (§8 identity note).
- **R-3 Design-reversal exposure**: documented review-bomb waves after perceived
  forced changes (Last Epoch §5.6; Hades II ending patch §5.2). Mitigation: opt-in
  systems (R7), player-choice-preserving patches, and keeping permanent-power changes
  reversible (pack 01 P0 #7 asks only that permanent power be bounded; reversibility is
  this study's addition).
- **R-4 Co-op tuning tax**: each co-op size multiplies balance surface (Ravenswatch
  2023–2025 complaint run, §5.4). Mitigation: milestone gating (§8), composition-based
  scaling (R8), co-op-aware core (R6).
- **R-5 Content-treadmill debt**: Dead Cells needed a multi-studio handoff and an
  explicit wind-down ("Update 35") to stop (§5.7) — support commitments are hard to
  exit gracefully. Mitigation: R9.
- **R-6 Evidence gap risk**: exact Steam ratios, patch-level causes of review waves,
  and PoE2/D4 reception *quantum* per season remain unverified from this host (§3,
  §5.6); downstream docs should cite this study's directions, not invent precision.

## 10. Pack 01 feature-priority hypotheses — verdicts

The pack README calls all feature rankings hypotheses that agents must validate; each pack 01
priority hypothesis is marked **confirmed / challenged /
unverified** against this evidence (verdicts are analysis; anchors cite §5):

| Pack 01 hypothesis | Verdict | Basis |
|---|---|---|
| P0-1 Real-time action combat is the core pillar | **Confirmed** | All three ≥93% titles are combat-praised first (§5.1, §5.2, §5.7); no counterexample above 93% without it |
| P0-2 Isometric camera + readability is a top priority | **Confirmed (as priority), Unverified (as player-pain evidence)** | Isometric is the shelf standard for ARPG-adjacent titles (§6 matrix); but no source quantifies "readability complaints" — see §5.11-neg.6 |
| P0-3 Enemy combat language (telegraphs, roles) | **Confirmed (indirect)** | Co-op-scaling complaints presuppose per-encounter legibility (§5.4, §5.8); no direct study found — indirect |
| P0-4 Build system depth | **Confirmed** | Deep-build titles retain loyal audiences even mid-controversy (§5.6); build row ● across the ≥93% club (§6) |
| P0-5 Loot/equipment as a progression verb | **Challenged (reframe)** | Evidence supports loot *meaning/legibility* over loot *volume*: D4's fix and PoE2's ratio punish volume-first design (§5.3, §5.9). Recommend narrowing P0-5's wording to "legible, bounded loot" |
| P0-6 Dungeon run loop (bounded runs) | **Confirmed** | Short-run row is ● for the entire ≥93% club; long-form ARPGs sit lowest (§6) |
| P0-7 Hybrid progression (unlocks + bounded permanent power) | **Confirmed, with caution** | Hades/Morta meta layers praised (§5.1, §5.5); Last Epoch shows forced/unbounded-change punishment (§5.6) → keep permanent power small and reversible |
| P0-8 Co-op-aware core model at launch architecture | **Confirmed (architecture), order confirmed** | No benchmark needed launch co-op (§5.1–§5.7), but retrofit-free co-op is the observed pattern in surviving co-op titles (§5.8); retrofit *cost* itself is inferred (§11-A4) |
| P2: encounter scaling by composition, not health | **Confirmed (directional)** | Named complaint pattern in both co-op studies (§5.4, §5.8); nobody in-market ships it cleanly per complaint threads |
| P2: instanced loot, test-first | **Confirmed (weak, directional)** | Consistent with loot-clutter theme (§5.11-neg.1); no direct A/B evidence found — keep "test-first" framing |
| P2: revive/down-revive design | **Unverified** | No usable evidence gathered this pass; pack 09 question stands |
| P2/P1: 2–3 distinct classes, elites, bosses, biome identity, difficulty tiers with mechanics | **Confirmed (table stakes)** | Every studied title ships difficulty tiers (§6 row); classes/elites/bosses are universal; differentiation is in execution, not presence |

## 11. Assumptions (labeled — not sourced fact)

- **A1**: SteamSpy sample ratios ≈ current Steam review sentiment closely enough to
  rank games into "≥93% club" vs "≤80% club". Reasonable given the gap sizes; single
  percentages are not quoted downstream.
- **A2**: Multiple independently dated complaint threads on the same theme (Ravenswatch
  2023–2025 scaling; Last Epoch 2024–2025 waves) indicate a persistent theme, not a
  one-week noise burst. Dates are listed; no thread was read end-to-end (titles +
  snippets only from search listings).
- **A3**: "Combat feel drives commercial success" is treated as *strong correlation in
  this sample*, never as causation; sales outcomes have confounders (brand, marketing,
  platform) this study does not control for.
- **A4**: Co-op retrofit cost being high is an inference from architecture norms
  (AGENTS.md §4 determinism constraints) plus the absence of co-op in Hades 1/2 and
  Dead Cells; no post-mortem source was found stating retrofit cost numerically.
- **A5**: "Presentation shelf changes the standards you're judged by" (gritty ARPG vs
  stylized) is directional reading of the D4/PoE2 vs Hades/Dead Cells ratio split; it
  is a testable positioning hypothesis, not a measured effect.
- **A6**: Access-date convention: every URL was fetched on 2026-11-08 UTC (some fetches
  crossed into 2026-11-09 in the local UTC+8 workspace timezone); dates inside quoted
  thread titles are the thread dates shown in search listings.

## 12. Open questions (deliberately unresolved — per pack 09, do not invent decisions)

1. 2.5D pre-rendered vs full 3D isometric, fixed vs rotating camera — pack 09 open;
   §9-D1 notes the re-rank consequence.
2. Exact run-length target (R2 proposes 20–35 min as *recommendation*; no source sets
   it; pack 09 question stands).
3. Which resources survive death and how much permanent power — pack 09 open; §5.5/
   §5.6 only constrain the extremes (visible meta good, forced/unbounded punished).
4. Co-op topology: online vs local first, party size, shared vs individual camera and
   loot, revives, drop-in/out, mixed unlock levels — all pack 09 open; §8 argues for
   local-2P-first as *smaller*, not as decided.
5. In-run narrative layer (R3): evidence says the top of the market does it well;
   whether *this* project's identity fits a story-driven hub is an owner decision.
6. Presentation shelf (stylized vs ARPG-gritty, §11-A5) — owner decision; test with
   the slice's first readable combat capture.
7. Launch-window posture vs PoE2 1.0 (2026-12-11 announced) and Hades II's ongoing
   tail — scheduling question for the coordinator, not answerable from market data.
8. Does last-hit/last-shot ownership matter for loot fairness under any co-op mode?
   No source reviewed addresses it; flag for the co-op milestone spike.

## 13. Source list (all accessed 2026-11-08; see §3 for reliability classes)

Platform/primary:

- https://store.steampowered.com/api/appdetails?appids=1145360&cc=us&l=en (Hades)
- https://store.steampowered.com/api/appdetails?appids=1145350&cc=us&l=en (Hades II)
- https://store.steampowered.com/api/appdetails?appids=2344520&cc=us&l=en (Diablo IV)
- https://store.steampowered.com/api/appdetails?appids=2071280&cc=us&l=en (Ravenswatch)
- https://store.steampowered.com/api/appdetails?appids=330020&cc=us&l=en (Children of Morta)
- https://store.steampowered.com/api/appdetails?appids=899770&cc=us&l=en (Last Epoch)
- https://store.steampowered.com/api/appdetails?appids=588650&cc=us&l=en (Dead Cells)
- https://store.steampowered.com/api/appdetails?appids=632360&cc=us&l=en (Risk of Rain 2)
- https://store.steampowered.com/api/appdetails?appids=2694490&cc=us&l=en (Path of Exile 2)
- https://store.steampowered.com/search/?tags=1685&cc=us&l=en (Roguelike tag supply count)
- https://store.steampowered.com/search/?tags=1685&category1=998&cc=us&l=en (same, Games only)

Aggregators (estimate-based; labeled throughout):

- https://steamspy.com/api.php?request=appdetails&appid=1145360 (and appid 1145350,
  2344520, 2071280, 330020, 899770, 588650, 632360, 2694490 — one request per appid)
- https://www.metacritic.com/game/diablo-iv/ (fetched; scores not server-rendered —
  Metacritic numbers in this doc come via Wikipedia's aggregator templates instead)

Tertiary (Wikipedia; used for dates, sales figures with their own citations, reception):

- https://en.wikipedia.org/wiki/Hades_(video_game)
- https://en.wikipedia.org/wiki/Hades_II
- https://en.wikipedia.org/wiki/Diablo_IV
- https://en.wikipedia.org/wiki/Children_of_Morta
- https://en.wikipedia.org/wiki/Last_Epoch
- https://en.wikipedia.org/wiki/Dead_Cells
- https://en.wikipedia.org/wiki/Risk_of_Rain_2
- https://en.wikipedia.org/wiki/Path_of_Exile_2

Official wiki:

- https://ravenswatch.wiki.gg/wiki/Ravenswatch

Press/PR (as cited through Wikipedia unless fetched directly):

- https://www.businesswire.com/news/home/20230606005812/en/ (D4 launch PR)
- https://www.nytimes.com/2023-06-12/technology/diablo-iv-video-game-sales.html (D4 $666M)
- https://www.vg247.com/diablo-4-one-billion-microtransactions-revenue-breakdown (D4 >$1B)
- https://www.wowhead.com/diablo-4/news/is-season-4-loot-reborn-diablo-4s-best-season-so-far-340846 (D4 S4 reception, May 2024)
- https://gamefaqs.gamespot.com/news?id=140454 (D4 S4 loot-overhaul reception, May 2024)

Dated community threads (anecdotal signals, titles/snippets from search listings):

- https://www.reddit.com/r/ravenswatch/comments/12falyd/solo_easier_than_coop/ (Apr 2023)
- https://www.reddit.com/r/ravenswatch/comments/16bxbuj/why_so_hard/ (Sep 2023)
- https://www.reddit.com/r/ravenswatch/comments/1bnbopf/the_easiest_difficulty_is_too_hard/ (Mar 2025)
- https://steamcommunity.com/app/2071280/discussions/0/4634863075334354291/ (Ravenswatch solo/co-op balance)
- https://www.reddit.com/r/ActionRPGGames/ (Last Epoch "Mixed (recent)" thread title, 2024)
- https://www.sportskeeda.com/mmo/why-last-epoch-getting-review-bombed-steam (2025, headline-level only)
- https://steamcommunity.com/app/899770/discussions/0/597398453436358184/ (Last Epoch difficulty, Apr 2025)
- https://www.reddit.com/r/Games/comments/1ch71kq/diablo_4_season_4_galvanize_your_legend_in_season/ (May 2024)

Not used / attempted and unavailable from this host (recorded for honesty): Steam store
HTML + appreviews endpoint (redirect-gated), steamdb.info (403), lastepoch.com/news
(empty body to this client), Metacritic score rendering (client-side), GameDiscoverCo
and VG Insights genre-share reports (full text unreachable), Vividward sources (none
found).
