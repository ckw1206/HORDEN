# 07 — Technical Architecture for the Action Roguelite Direction

Research pack 07 of the prospective-game research series. Scope: engine/runtime
selection, netcode posture for a later co-op milestone, and the day-1 architecture
core (entity ownership, combat events, seeded procedural generation, saves,
data-driven content) for the isometric real-time action roguelite RPG described
in `08-proposed-game-direction.md`.

Facts here are external, untrusted data per `AGENTS.md` §10: each carries a
primary-source URL and an access date, and nothing was asserted from memory of
an API. Tags: **[P]** primary (vendor/developer/official-doc source), **[3P]**
reputable third-party (game wikis, established engineering writing), **[S]**
secondary snippet or search-result lead not independently captured, **[U]**
unverified inference or reasoned recommendation — inference is always labelled.

Evidence hygiene summary: DuckDuckGo was the only discovery route this session
(the built-in web search tool returned HTTP 401 on every use; DDG html/lite
endpoints were fetched instead). Several vendor pages resisted direct capture
(SPA shells, redirect loops, 403s); where a page was captured through the
`r.jina.ai/<url>` reader proxy or through the engine's own docs repository
(raw `.rst`), it is labelled **via-reader** or **via-repo** — the reader proxy
renders the same URL, but the capture chain is disclosed per `AGENTS.md` §6.
A complete failure ledger is in section 13.

Access dates for every fetched source: **2026-11-08 / 2026-11-09 (UTC)**.
Engine generations observed at those dates: Godot docs `stable` is the 4.7
series (the captured `stable` docs carry a "Upgrading from Godot 4.6 to Godot
4.7" page; the C# FAQ pins "Godot 4.5 requires .NET 8 or later"), Unity's
version picker lists 6000.3 LTS / 6000.6 "Current" / 7000.0 Alpha, and Epic's
documentation titles read "Unreal Engine 5.8 Documentation".

---

## 1. Executive summary

1. **No engine is disqualified; the smallest safe stack wins the vertical
   slice.** For a team of one-to-three building a solo-first isometric
   real-time action roguelite (pack 08 scope: 1 class, 3–5 weapons, 8–12 room
   templates, 4–6 enemy archetypes, then a co-op feasibility spike at
   milestone 5), the stack that costs the least to *own* beats the stack with
   the highest ceiling. Ranking (reasoning in §7): **Godot 4 leans first,
   Unity 6 second, custom TypeScript/web third, Unreal 5 leans last** for this
   specific project — with one-week engine spikes as the closure mechanism
   (§12). The decision stays **open** per `09-open-design-decisions.md` §6;
   this pack supplies leans and a closure plan, not a verdict.

2. **"Hundreds of entities" is inside the normal envelope of every
   mainstream engine, and explicitly below the point where exotic
   data-oriented design is required** — Godot's own FAQ says the DOD/Vulkan
   path matters for "dozens of thousands of objects" and that "if you are
   moving a few hundred sprites or enemies per frame, DOD won't result in a
   meaningful improvement" [P via-repo]. The real performance risks for an
   isometric action game are **VFX overdraw, pathfinding churn at wave count,
   and allocator/GC behavior** — all profiler-first problems, and all engines
   surveyed ship a real profiler (Unity Profiler [P], Unreal Insights [P],
   Godot ships engine monitors plus .NET-side dotTrace/dotMemory/Visual Studio
   per the C# docs [P via-repo]).

3. **For later co-op in a 2–4 player session-based action roguelite, the
   shipped evidence points to listen-server (host-peer) authoritative
   simulation with client prediction, not deterministic lockstep, not
   rollback as a day-1 commitment.** Ravenswatch runs peer-to-peer "with one
   player always acting as the Host" and states plainly that if the host
   leaves "the game can't continue" [P]; Deep Rock Galactic is "server based
   multiplayer… no dedicated servers; all connections are peer-to-peer and
   multiplayer games are hosted by individual players" [3P]. Engine-side, the
   recommendation converges: Godot's high-level multiplayer docs say "the
   server remains the source of truth" and advocate sending intent, not
   results [P via-repo]; Unity's Netcode for GameObjects documents
   client-server, listen-host and distributed-authority topologies with
   ownership, reconnection and client anticipation as first-class features
   [P]; the classic analysis of lockstep's costs (global determinism,
   latency = most-lagged player, hard late-join) is why the co-op games
   surveyed did not use it [3P].

4. **The pack-P0 "co-op-aware core" hypothesis is supported: treat the solo
   game as a one-player session of an authoritative, seeded, sim/event-split
   simulation from day 1.** Ownership IDs, semantic-vs-visual event split,
   seed-derived RNG streams, run-vs-bank save separation and load-time content
   validation are cheap now and expensive to retrofit (§11). Deterministic
   replay (golden replays keyed to seed + content version) is recommended for
   solo QA and ghosts — but cross-machine determinism is *not* required for
   the recommended netcode, so the hard floating-point-determinism tax is
   optional, kept available as a cheap-later option (GGPO's rollback SDK is
   MIT-licensed [P], so rollback remains buildable if the milestone-5 spike
   says latency demands it).

5. **Hades staying single-player is data, not a warning.** Supergiant's own
   FAQ: "Hades is a single-player game. We have no plans to add multiplayer,
   as we created the gameplay and narrative of Hades with a solo experience in
   mind." [P] Solo-first is a complete product (Hades won the GOTY cycle on it
   — FAQ-quoted [P]); Ravenswatch's store copy — "playable solo or in online
   co-op" [3P] — shows co-op-later sells. The architecture should make the
   co-op *option* real by milestone 5 without letting it tax the solo slice.
   Co-op scope itself (2/3/4 players, loot rules, cameras) stays open per
   `09-open-design-decisions.md` §5; §9.7 defines the spike that closes it.

---

## 2. Research questions and scope

Research questions, restated. They refine the lane brief's research areas and questions
(`pack/research-agents/agent-7-technical-architecture.md`); the named engines, the 1–3
person team size, the required dimensions and Q6 are not in that brief:

- Q1. Which engine/runtime best serves isometric real-time action combat with
  hundreds of entities for a 1–3 person team — Godot 4, Unity, Unreal, or a
  custom TypeScript/web stack? Dimensions required: 2D/isometric tooling,
  animation state machines, navmesh/pathfinding at scale, C# vs TypeScript,
  licensing as published, co-op/netcode facilities, export targets.
- Q2. Deterministic lockstep vs client-server vs listen-server for the later
  co-op milestone; rollback vs authoritative; how much of the solo
  simulation should be sim-first/deterministic from day 1 (P0 "co-op-aware
  core")?
- Q3. Seeded runs and replay/ghost strategy (Isaac/Spire seed modes and
  friends).
- Q4. Save/persistence for hybrid progression: run-state vs bank-state schema
  separation, versioning and migration.
- Q5. Data-driven content pipeline: registries, load-time validation, modding
  posture.
- Q6. Performance envelope planning: entity counts, VFX overdraw, profiling
  per engine.
- Q7. Risks per candidate, and the smallest stack for the pack-08 vertical
  slice.

Out of scope (owned by other packs or by `09-open-design-decisions.md`): final
engine choice (open decision, §6 there), co-op feature scope (open, §5),
art direction (open in pack 09 §6), and any claim about HORDEN-the-shipping-game beyond
"transferable habits" — the new project's stack is explicitly **not**
committed to TypeScript/web.

---

## 3. Games and sources reviewed

Games whose shipped architecture was examined (what they run, not how they feel):

| Game | Architecture fact established | Quality of source |
|---|---|---|
| Hades (Supergiant) | Deliberately single-player; "created the gameplay and narrative of Hades with a solo experience in mind"; Early Access → 1.0 history across 5 storefronts + mobile stint | [P] official FAQ, page marked "Last Updated July 16, 2025" |
| Hades II (Supergiant) | 1.0 released 2025-09-25 as single-player (official studio post) | [P] studio post on X, 2025-09-25 |
| Ravenswatch (Passtech) | Online co-op is P2P with a player Host; host-leave ends the session; host selection by upload/spec; desync → re-lobby with different host; local-save vs Steam-Cloud conflict guidance | [P] official support page |
| Deep Rock Galactic (Ghost Ship) | "server based multiplayer… 4 players"; "no dedicated servers… all connections are peer-to-peer and multiplayer games are hosted by individual players"; mid-mission drop-in via Drop Pod; leaving leaves a Resource Bag; rejoin restores class/equipment/ammo/health | [3P] deeprockgalactic.wiki.gg Multiplayer page (wiki.gg, captured with full body) |
| The Binding of Isaac: Rebirth (Nicalis/Edmund McMillen) | Manual seed input reproduces "most randomly-generated decisions"; cross-platform seed equality conditional on identical game version; seeded runs set the "no trophies" mark; daily challenges run on special fixed seeds | [3P] bindingofisaacrebirth.wiki.gg Seeds page |
| Slay the Spire (Megabit) | Alphanumeric shareable seed system ("lets players share their favorite seeds"); community seed-finder ecosystem persists into Slay the Spire 2 | [S] search-result snippets only this session (fandom page not captured directly) |
| HORDEN (this repo, shipping sibling) | Deterministic-core discipline: fixed tick, seeded streams, no clock, no engine-dependent math, pools/caps, load-time validation | repo `AGENTS.md` §4 — owner's demonstrated taste, cited as such, not as external evidence |

Engineering and vendor references: Gaffer on Games (Glenn Fiedler) networking
survey [3P]; GGPO rollback SDK README and ggpo.net [P]; Godot docs (license,
FAQ, high-level multiplayer, C#, dedicated servers) [P]; Unity docs and blog
(runtime fee, NGO manual indexes, AI Navigation, tilemaps, Animator, Profiler,
ScriptableObject) [P]; Epic EULA, FAQ, Unreal Insights, EQS [P]; SQLite WAL
document [P]. All URLs and access dates: section 15.

---

## 4. Findings

### 4.1 Engine/runtime candidates

Every licensing number below is quoted as published on the vendor page
accessed 2026-11-08/09 and is a moving target by nature; re-verify at decision
time.

#### 4.1.1 Godot 4

- **Licensing — strongest in class.** MIT-licensed, free forever, no
  royalties, "your games are yours to do with as you please" [P,
  godotengine.org/license; FAQ confirms MIT, via-repo]. No revenue tier, no
  per-seat cost, no fee structure to model into a pricing decision.
- **2D/isometric tooling — first-class.** Godot's docs generation is a
  2D-first engine (TileMap/TileMapLayer 2D system, Y-sort ordering, 2D
  navigation, 2D lights/skeletons all live in the core docs tree). Note for
  honesty: the *isometric-specific* docs page was not captured this session
  (section 13); the 2D-first posture is visible in the captured docs index
  [P via-repo] but the iso tilemap walkthrough is uncaptured.
- **Animation state machines — built in.** The docs tree carries
  `AnimationNodeStateMachine` / AnimationTree as core 2D/3D animation
  machinery (index captured; dedicated page body uncaptured — section 13).
- **Navigation at scale — present, documented, 2D-native.** 2D navigation
  (NavigationRegion2D + avoidance) is part of the core docs [P via-repo docs
  index]. Crowds at "hundreds of chasing enemies" scale: no primary benchmark
  found; treat as spike-verify item (assumption A3).
- **Languages — GDScript first-class; C# real but with export caveats.** The
  C# docs state plainly that a **C#/.NET build cannot export to web in
  Godot 4**, and that iOS/Android C# exports are experimental [P via-repo,
  `c_sharp_basics`]. .NET SDK is a separate install; NuGet works; profiling
  C# goes through dotTrace/dotMemory/Visual Studio [same source]. GDScript is
  the "most optimal and tightest integrated" language per the FAQ [P
  via-repo].
- **Netcode facilities — built-in high-level multiplayer, server-leaning.**
  RPCs (`@rpc` annotation, call_local/remote, authority vs any_peer modes),
  per-node **multiplayer authority**, `MultiplayerSpawner` and
  `MultiplayerSynchronizer` for scene/property replication, multiple
  `MultiplayerAPI` instances for multiple servers on one process, and explicit
  guidance: "use server-authoritative logic: clients send input or intent,
  the server validates" [P via-repo, `high_level_multiplayer.rst`]. Transports
  are ENet (UDP-based, reliability modes), WebSocket, WebRTC — no raw TCP/UDP
  in the high-level API; HTML5 export lacks some high-level features [same].
  **Dedicated servers** have their own export mode: `--headless`,
  `dedicated_server` feature tag, resource stripping, systemd/Docker notes [P
  via-repo]. **No rollback netcode ships with the engine** — rollback would be
  third-party or homemade [P: absence observed in the captured multiplayer
  docs; labelled inference].
- **Export targets** (FAQ, as published) — editor runs on
  Windows/macOS/Linux/\*BSD (Android experimental, web experimental); exports
  to Windows/macOS/Linux/\*BSD/Android/iOS/web; consoles via a separate
  third-party route [P via-repo]. Web export exists but pairs badly with the
  C# path (above).
- **Many-entities posture — the FAQ speaks directly to this project's
  question:** data-oriented design / Vulkan rendering is the answer for
  "dozens of thousands of objects"; "if you are moving a few hundred sprites
  or enemies per frame… DOD won't result in a meaningful improvement", and
  many-object workloads push toward C++/GDExtension, not a different engine [P
  via-repo, FAQ].

#### 4.1.2 Unity 6

- **Licensing — post-crisis, seat-based, predictable again.** The runtime fee
  was cancelled (official blog, 2024-09-12) [P via-reader]: "You can continue
  to make and release Unity games using our Runtime Fee-free Pro and Enterprise
  offerings." Personal stays free while revenue + funding ≤ US$200k; above
  that, Pro is required — **US$2,200 per seat per year** (2-year commitment
  pricing on the same page); Plus eliminated [same]. For this project's
  scale (well under $200k at slice time) cost = $0; the number matters only
  for the success-side risk table.
- **2D/isometric tooling — explicit iso support.** The Tilemap manual covers
  **isometric cell layout** as a first-class Grid mode: Cell Layout =
  Isometric, Cell Sizing (Constant), the Z-axis of tile position for height,
  and **Isometric Z-as-Y** renderer mode (hexagonal also supported) [P
  via-reader, captured final URL `docs.unity.com/en-us/engine/6000.0/manual/
  2d/tilemap-editor/isometric-tilemap`].
- **Animation state machines — Mecanim.** "Unity's Mecanim Animation system
  uses a state machine to arrange and play animations associated with a
  character or GameObject. … an animation state machine remains in the same
  state until it satisfies the criteria for a transition" [P, state-machine
  basics page in the 6000.0 manual; title/body captured via-reader, the quoted
  passage via a search snippet of the same manual page — section 13].
- **Navigation at scale — mature middleware shipped as a package.** AI
  Navigation 2.0: navmeshes "created automatically from Scene geometry",
  dynamic obstacles added at runtime, NavMesh links for jumps/gaps [P
  via-reader, package manual index, com.unity.ai.navigation@2.0]. This is the
  most battle-tested navmesh stack of the four candidates for an action game
  with waves of chasers — still a 3D-navmesh-projected-onto-iso-plane pattern
  in practice (2D games using it project agents onto a plane); treat scale
  behavior as spike-verify (A3).
- **Language — C# only** (no scripting alternative in the engine's own docs;
  DOTS/Burst C# paths exist for heavy compute). GC behavior on hot paths is
  the classic Unity roguelite hazard — pooling is a project responsibility
  (see §4.6, §11).
- **Netcode facilities — NGO is client-server by design.** Netcode for
  GameObjects: "high-level networking library" documented around **client-server
  network topology** with a **listen-server host mode**, per-object **network
  ownership**, NetworkVariables/RPCs, client network transform/client
  prediction (anticipation), in-game **reconnection**, network object pooling,
  **Unity Relay** integration for NAT traversal, WebGL/console support, and the
  Boss Room samples [P via-reader, NGO manual indexes 2.2 and 3.2 on
  docs-multiplayer.unity3d.com; the package doc landing was captured with
  index, some deep pages redirected — section 13]. Unity Transport is
  UDP-based; WebSocket transport covers WebGL. Distributed authority exists as
  a mode but its docs describe it for low-action turn-based-shaped sync — not
  the fit here [P, index listing]. **No rollback library in the official
  stack** [inference from captured docs; rollback = third-party].
- **Export targets — widest of the four.** "25+ platforms" as published on
  unity.com/products [P via-reader]; WebGL is a first-party supported target
  including NGO usage [P, NGO index]. Consoles are the routine path with
  devkit paperwork, not a third-party detour the way Godot consoles are.
- **Profiler — first-party and documented.** Unity Profiler (6000.0 manual,
  Optimization section) plus Frame Debugger for draw/overdraw inspection [P
  via-reader, `analysis/profiler`; Frame Debugger page itself not separately
  captured — section 13].

#### 4.1.3 Unreal Engine 5

- **Licensing — the only candidate with a revenue cut and a moving fee model.**
  The EULA as fetched: **5% royalty on Gross Revenue after US$1,000,000
  lifetime gross per product** ("you keep the first $1M"); the **Launch
  Everywhere** alternative at **3.5%** applies to products first published on
  or after 2025-01-01 and comes with distribution constraints; an
  "exceptionally small business" carve-out exists for businesses under $1M
  annual revenue [P via-reader, unrealengine.com/eula/unreal]. Royalty-free
  operation instead costs **per seat** (Pro listed at US$2,100/seat/yr billed
  monthly on the FAQ) [P via-reader, unrealengine.com FAQ; direct fetch 403'd,
  see section 13]. The engine also documents a **DirectX 12 minimum** — no
  DX11 fallback — which narrows older-hardware and some low-end laptop/browser
  reach [P via-reader, same FAQ].
- **2D/isometric tooling — weakest fit of the four.** Unreal is a 3D-first
  engine; an isometric action game is built as 3D-with-fixed-camera or via
  Paper2D-style 2D sprites, which the captured docs material does not present
  as a maintained first-class path. Honest limit: no primary "Unreal 2D" page
  was captured this session, so this is **[U] inference from the shape of the
  captured 5.8 docs tree**, and it is the single biggest reason Unreal ranks
  last for *this* art direction even though it loses the argument entirely on
  a stylized-3D pivot.
- **Animation — strongest state-machine tooling.** Animation Blueprints /
  state machines are industry-standard; not disputed. (No page captured; the
  claim is [U]-grade here and is not load-bearing for the recommendation.)
- **AI/navigation at scale — the most powerful surveyed, by design.** The
  captured EQS page describes the Environment Query System: generators,
  tests and contexts that score AI decisions (cover selection, line-of-sight)
  and plug into Behavior Trees [P via-reader]; the AI features hub also lists
  navmesh-based AI, crowd system and Smart Objects [P, index-level capture].
  For 4–6 enemy archetypes behaving simply, most of this is unused ceiling.
- **Profiling — best-in-class and free with the engine.** Unreal Insights: a
  performance analysis suite capturing trace events to `.utrace` files, with a
  trace server, CPU/GPU traces and **dedicated Networking Insights** views [P,
  dev.epicgames.com Insights page, captured with full body].
- **Netcode — the deepest client-server replication stack of the four**
  (actors, ownership, relevancy, dedicated + listen servers, replication
  graphs). Honest capture limit: the canonical networking-overview,
  terminology and dedicated-server pages all resisted capture this session
  (empty SPA body, 403, or redirect — section 13), so the ranking of UE
  replication above NGO is **[U]**, grounded in the captured Insights docs
  showing first-party Networking trace tooling (a depth the other two don't
  advertise) plus the general reputation of UE's netcode, not in a captured
  replication page.
- **Cost model for this team — the engine tax is the issue, not the license.**
  C++ build times, an editor aimed at large teams, and a 3D-first workflow for
  a 2D-iso game all charge a 1–3 person team every working day [U, judgment;
  team size is still an open question in pack 09 §6].

#### 4.1.4 Custom TypeScript/web stack (the HORDEN sibling pattern)

- **What it buys.** Total control of the sim/event seam; the owner's
  demonstrated engineering taste lives here (`AGENTS.md` §4: fixed-tick
  deterministic core, seeded streams, no clock, no engine-dependent math,
  pools, caps, load-time validation — owner's demonstrated practice, labelled
  as such, and the shipping sibling HORDEN proves the pattern end-to-end,
  including golden-replay determinism on the web platform per
  `docs/design/RESEARCH-browser-platform-facts.md`). Web distribution is
  free-click frictionless, and the browser platform facts doc establishes the
  storage substrate (IndexedDB/OPFS) is real [P, in-repo research with
  MDN-cited sources].
- **What it costs — the engine tax, itemized against Q1's
  dimensions.** Every engine dimension above becomes a project: isometric
  tilemap/renderer + Y-sorting (Godot/Unity ship it as a checkbox [P]),
  animation state machine tooling (a runtime lib or hand-rolled FSMs — no
  editor), navmesh/pathfinding at wave scale (libdomain A*/flow-field
  experiments, no middleware), a real sampling profiler (DevTools only),
  console/console-certification export (effectively out of reach), art
  pipeline integration (no asset importer/editor). For a **vertical slice by
  a 1–3 person team**, this competes directly with content time — the pack-08
  slice scope (1 class, 3–5 weapons, 8–12 room templates, 4–6 enemy
  archetypes) does not shrink to fit [U, arithmetic-level judgment].
- **Deterministic lockstep becomes attractive here — and still isn't the
  co-op recommendation.** A TS codebase already obeys the determinism rules
  lockstep demands; but Fiedler's analysis stands regardless of language:
  lockstep makes the whole game hostage to perfect determinism (the
  floating-point determinism problem is a separate dedicated essay on that
  site [3P]) and gives every player the latency of the most-lagged peer, with
  late-join/rejoin as an unsolved-by-design problem [3P, what-every-programmer
  post]. Web float transcendentals are already banned in sim code by the
  house rules, which mitigates but does not eliminate cross-platform float
  divergence (the same post's argument) [3P].
- **Netcode availability** — nothing built-in; WebSocket/WebTransport plus
  DIY server-authoritative layer or third-party (all third-party options
  uncaptured this session — [U]). Console/mobile reach: effectively none for
  a slice-sized team [U].

### 4.2 Netcode: lockstep vs client-server vs listen-server; rollback vs authoritative

**The shipped-game evidence (session-based action co-op, 2–4 players):**

- Ravenswatch: P2P sessions with a **player Host**; the host "holds all the
  information for the entire party"; if the host leaves "the game can't
  continue"; official mitigations are *advisory* (pick the host with best
  upload/spec) and *manual* (on desync, form a new lobby with a different
  host) [P, official support page]. Note what this architecture chose *not*
  to build: automatic host migration.
- Deep Rock Galactic: self-described "server based multiplayer" that is in
  practice **peer-to-peer hosted by individual players, no dedicated
  servers**; the host starts sessions and controls pacing (mission/HL
  selection); mid-mission drop-in exists via the in-fiction Drop Pod;
  dropping leaves a Resource Bag so party loot isn't lost; **rejoin restores
  class, equipment, ammo and health** — i.e., per-player run state persists
  independently of connection state [3P, wiki.gg Multiplayer page].
- Hades: no netcode at all, by stated design [P]. Co-op is a *post-1.0*
  question for this genre's leaders, not a day-1 architecture — Hades II
  shipped 1.0 single-player on 2025-09-25 [P].

**The technique analysis** (Gaffer on Games [3P], the same essay Godot's own
multiplayer docs point newcomers toward):

- **Deterministic lockstep**: exchange inputs each tick; state stays in sync
  *iff* the sim is bit-identical across machines. Costs: global determinism
  discipline (Fiedler devotes a dedicated essay to why floating point makes
  this hard), every player runs at the *worst* peer's latency, and **late
  join/rejoin requires fast-forward or state transplant** — precisely the
  drop-in/rejoin behavior DRG players take for granted. Fits RTS/fighting
  shapes; fights session-based action Roguelites with drop-in/rejoin.
- **Client-server authoritative**: server simulates; clients predict their
  own input and correct gently; "full state updates only when something
  external" touched the player. Costs: a server process someone must run
  (listen-server = a player runs it), bandwidth scales with entity count,
  and remote actors feel delayed without interpolation/prediction layers.
- **Rollback (GGPO-class)**: "input prediction and speculative execution…
  providing the illusion of a zero-latency network" [P, GGPO README — MIT,
  free for commercial use]. Costs for this genre: rollback wants
  **save/restore of full sim state per frame** (cheap only if the sim is
  built sim-first with structured state), re-simulates N frames per
  correction (CPU), and fighting-game rollback is 1v1/2-player at 60Hz —
  4-player live-action rollback is the hardest corner of the design space,
  done by hand (GGPO is a C SDK: engine-integration is the developer's
  job [P, README structure — build is Windows-only in the captured README]).

**Engine-side convergence on authoritative listen-server:** Godot's high-level
multiplayer docs say the server should own state and validate client intent,
offer per-node multiplayer authority, spawner/synchronizer replication, and a
headless dedicated-server export for a future authoritative host [P via-repo];
NGO documents the same topology with ownership, reconnection and client
prediction as built-in features plus Relay for NAT traversal [P]. Both engines
therefore support the recommended posture out of the box, at the cost of a
topology decision rather than a framework adoption [U, synthesis].

**Recommendation (detailed in §7/§9.6):** day 1 — solo runs a *headless-capable
authoritative sim with a local "server" that happens to be in-process*:
sim/event split, ownership IDs, input queue in, command events out. Milestone
5 — listen-server co-op: host runs the authoritative sim; clients send inputs;
clients predict own pawn; remote pawns interpolate; run-state events replicate.
Rollback is **deferred, not forbidden**: it becomes viable precisely because
the sim is sim-first (save/restore points exist), and GGPO-MIT or a port is
the fallback if the spike measures that 60Hz action feel demands it [U].

**How much solo sim should be sim-first/deterministic from day 1:** all of
it that is cheap (single-process determinism: same seed + same inputs → same
run, golden-replayable), none of it that is expensive (cross-platform
bit-determinism is *not* required by the recommended netcode; keep it as a
measurable "internal determinism" invariant, and only escalate to Fiedler-grade
cross-platform determinism if a rollback/lockstep pivot is actually chosen —
that is the cheap-now/expensive-later line in §11) [U, synthesis of 4.2
evidence].

### 4.3 Seeded runs, replay, ghosts

- **Isaac is the genre's seed-mode reference, and its details are design
  lessons.** Manual seed input reproduces "most randomly-generated decisions"
  — "two players using the same seed will find the same items in the same
  locations"; seeds are identical across platforms **conditional on identical
  game version**; entering a seed sets a "no trophies" mark that blocks
  achievements for that run; the accepted character set **excludes 5, I, O and
  U** (ambiguous glyphs); daily challenges run on fixed special seeds per
  event [3P, wiki.gg Seeds page]. Implication: seed space is version-scoped
  (tie the seed string to content version or accept drift), seed input needs
  a sanitized alphabet, seeded runs need an achievement-exemption rule, and
  daily-run modes fall out of the seed system for free [U].
- **Slay the Spire corroborates the shareability economy** — alphanumeric
  shareable seeds, and a persistent third-party seed-finder/analyser
  ecosystem (search-result level evidence this session: gamerant "lets players
  share their favorite seeds"; live finder tools for STS/STS2) [S]. Community
  tooling around seeds is observed demand, not vendor marketing [U].
- **Replay vs ghost, separated.** Two mechanisms, one substrate:
  - *Golden replays* (QA + ghost racing): record `(seed, content-version,
    per-tick input vector per player)`; replay in a headless sim; assert a
    final-state hash. Requires only **single-process** determinism (house
    rules make this native in TS; in GDScript/C# it requires disciplined
    sim/event splits and no engine-clock reads in sim code) [U, synthesis of
    AGENTS.md §4 + 4.2].
  - *Ghosts* for players (Isaac-style "race the same seed" async, daily-run
    leaderboards) reuse golden replays with a render layer. Isaac's own
    practice shows ghosts/replay culture lives on the **seed** first — players
    share seeds and compare runs [3P]; the Isaac wiki additionally lists a
    Co-op mode page in its modes navigation [3P, page index capture only —
    its body, and Isaac's local-vs-online co-op details, were not captured
    this session, so no claim is made about them].
- **Versioning discipline from DRG's rejoin behavior**: per-player run state
  (class/equipment/ammo/health) survives disconnect/rejoin [3P] — ghosts,
  replays and reconnect all read from the same "run state is a first-class
  serializable object" model. [U]

### 4.4 Save/persistence for hybrid progression

- **Two stores, not one: run state and bank state are different durability
  classes.** Run state is written every room (crash = lose the run,
  acceptable; DRG's rejoin/leave semantics show per-player run state must also
  be resumable mid-session [3P]); bank/meta state is written at run end +
  meta-currency change (loss = player rage-quit, unacceptable). Every hybrid
  progression design in pack 01's P0 list therefore *requires* the schema
  split at the storage layer, not just in code layout [U, synthesis].
- **Atomicity is a real, dated, primary-source hazard.** SQLite's own WAL
  document: WAL mode is "usually substantially faster" and more concurrent,
  carries named disadvantages (same-host-only `-shm` files, read-only-DB
  caveats pre-3.22), and — fresh evidence of how subtle this gets — SQLite
  disclosed a **WAL-index-reset corruption bug (announced 2026-03-03, fixed in
  3.51.3, reproducer published 2026-08-24)** with an explicit "upgrade
  recommended" notice [P, sqlite.org/wal.html, page dated 2026-08-25].
  Implications: engine-bundled SQLite versions must be pinned and watched;
  a simpler atomic-replace (write-temp → rename) file save is genuinely
  competitive for bank-sized data at this scale [U].
- **Versioned saves with migration tests, from day 1.** Every save carries
  `schema_version`; migrations are pure functions `v(n) → v(n+1)`; each
  migration ships with a golden test (v_old sample → expected v_new). This is
  the owner's demonstrated pattern applied to a bigger save surface — HORDEN's
  rulebook treats save format as a versioned shared artifact [repo, AGENTS.md
  §1/§4 culture; labelled owner taste]. No engine ships this as a checkbox —
  Godot's `Resource`/`FileAccess` and Unity's `ScriptableObject`/`JsonUtility`
  all need the version+migration layer on top [U; Godot's dedicated
  saving/loading docs page was uncapturable this session — section 13].
- **Cloud saves create conflict states that need an explicit policy.**
  Ravenswatch's support page documents the standard failure — "the local save
  and Steam Cloud save disagree" — and ships guidance rather than a perfect
  fix [P]. Policy options to pre-decide (no pack 09 row covers it; nearest is §6, "Is online
  infrastructure available or required?"): newest-wins vs
  keep-both-slots vs bank-only-sync [U].
- **Web builds (if ever) share the constraint set already documented in-repo**:
  IndexedDB/OPFS facts with MDN citations in
  `docs/design/RESEARCH-browser-platform-facts.md` [repo/P-via-MDN]. [U]

### 4.5 Data-driven content pipeline and modding posture

- **All three mainstream engines converge on "content = data assets + code
  behavior":** Unity's ScriptableObject exists exactly for this — "a
  ScriptableObject is a data container that you can use to save large amounts
  of data independently of Game Objects" [P via-reader, Manual data-assets
  page]; Godot's `Resource` + `class_name`-registry pattern and the FAQ's
  "make the game data-driven" posture [P via-repo FAQ]; Unreal's DataTable
  concept exists for the same job but its page was uncapturable this session
  (§13), so the UE cell is **[S]**: named from search-result titles
  ("using data tables"), body unverified.
- **The pipeline this pack recommends is engine-agnostic and is the owner's
  demonstrated shape** (labelled, from AGENTS.md §3/§4): per-kind **registries**
  as the single owner of a content kind's type + lookup; adding content = one
  data file + one registry entry, no edits to systems; **load-time validation
  before use, trusted afterwards**, with errors naming file/field/rule; no
  `switch`-on-kind outside registries. The roguelite-specific hazard this
  guards: hundreds of synergy-tagged items/modifiers where a typo currently
  fails silently mid-run instead of loudly at load [U].
- **Modding posture — cheapest insurance now: stable content identity.**
  String content IDs (never array indices or internal paths) in all
  persisted/replicated data (a rename must not corrupt saves or desync peers);
  validation errors that a modder can read; data files separated from code by
  directory convention. Full mod tooling (workshop pipelines, Lua mod APIs)
  is a *later* decision — the posture costs nothing at slice time and is
  unexplored-primary-source territory beyond the general patterns above
  (Isaac's enormous mod scene exists [3P, wiki's Modding entry in captured
  page index] but no primary modding-docs capture is claimed) [U].

### 4.6 Performance envelope planning

- **Set the envelope from pack-08's slice scope, then measure, never guess.**
  A concrete planning envelope for the slice [U]: ~150–300 live entities at
  wave peak (4–6 archetypes × waves + hazards + pickups), ≤1,000 pooled
  projectiles in flight worst-case, ≤60 concurrent status/modifier instances
  per target, VFX budget ~2–4× screen-area overdraw worst-case in "ability
  soup" moments, 60fps on a 2018-era mid laptop at 1080p. These are proposed
  caps to profile against, not sourced numbers.
- **Godot**: the FAQ's DOD statement (§4.1.1) says hundreds-per-frame is
  normal-mode, and thousands-to-tens-of-thousands is where GDExtension/C++ and
  the DOD renderer conversation start [P via-repo]. Profiling: engine-level
  monitors plus the .NET toolchain (dotTrace/dotMemory, Visual Studio) on the
  C# path [P via-repo, c_sharp_basics]; Godot's own profiler documentation
  exists in the captured docs TOC but its page body was not captured, so its
  feature list here is **[S]**.
- **Unity**: Profiler is a documented core tool (6000.0 Optimization section,
  page captured with full title/nav; Frame Debugger for draw/overdraw named in
  the same manual tree) [P via-reader]; plus Memory Profiler package (named
  in captured index). The project-side duty is GC: MonoBehaviour-per-entity
  churn is the known roguelite hazard; pooling and struct-based hot loops are
  project responsibilities [U].
- **Unreal**: Insights is the strongest captured profiler story (tracing,
  Networking Insights, GPU traces) [P]. For this project it's overkill-as-usual
  for UE [U].
- **Custom TS/web**: browser dev-tools flame charts + `performance.mark`
  loops; the in-repo pattern (headless sim runs decoupled from render) makes
  **sim-only benchmarking** trivial and CI-able — HORDEN's determinism-check
  culture [repo] transfers directly; GPU-side overdraw introspection on the web
  is weaker than any native engine's [U].
- **VFX overdraw is the iso-2D action game's real GPU budget** (additive
  particles stacked in "ability soup" moments on an over-the-shoulder fixed
  view): all four candidates can batch 2D sprites; none can rescue
  unbounded full-screen additive layers — the fix is an art-budget rule + a
  fill-rate regression scene in CI, decided at slice time [U].

---

## 5. Player feedback — positive and negative themes (with sources)

**Co-op in action Roguelites is wanted and sells — and its failure modes are
documented by the vendors themselves.**

- Positive: Ravenswatch's official store blurb leads with "playable solo or
  in online co-op" — co-op is headline value in this exact subgenre [3P,
  Steam page description captured via-reader].
- Negative (structural): Ravenswatch's own support FAQ is a catalog of the
  co-op failure modes players hit — host-leave ends the session ("the game
  can't continue"), desync requires manually re-lobbining with a different
  host, and local-save-vs-Steam-Cloud conflicts need human guidance [P].
  The existence and tone of that page is direct evidence of ongoing player
  pain around host-authoritative P2P without automatic host migration [U,
  reading of [P] material].
- Deep Rock Galactic: the beloved parts, per its wiki — drop-in mid-mission,
  rejoin restoring class/equipment/ammo/health, leaving-without-killing-the-
  run (Resource Bag) [3P]. The structural cost follows from the same page:
  no dedicated servers, individual players host, and "network delay affects
  some mechanics" is documented [3P]. (A direct capture of player-complaint
  threads was not achieved this session — complaint specifics beyond the
  wiki-documented mechanics are [U].)
- **Solo-first does not torpedo a game**: Hades — deliberately no multiplayer
  — "quickly became our fastest-selling, most critically acclaimed game"
  (official FAQ, quoting the GOTY sweep) [P]. Counter-pressure is visible in
  persistent community threads asking for co-op on Steam [S, search-result
  titles of steamcommunity threads]. Verdict for this project: solo quality
  is the product; co-op is a later value-add whose support burden is real
  and precedented [U].
- **Seeds are loved into tooling**: Isaac's seed sharing spawned a permanent
  third-party tool ecosystem (seed finders/analysers; "share the seed with
  your friend and play the same run together" [S, tboi.com/exchive/isaacseeds
  search-result snippets]), and STS similarly [S]. Negative friction worth
  designing around, from the wiki: seeded runs lock achievements, and the
  input alphabet had to shed ambiguous characters (no 5/I/O/U) — real players
  mistype real seeds [3P].
- **Co-op loot ownership is a solved-by-convention problem**: DRG's
  Resource-Bag-on-leave and per-player rejoin state show the community-
  expected rules; pack 09 §5 keeps the exact loot rules open, and §9.6 of
  this pack lists the architectural options each rule needs [3P + U].

---

## 6. Feature comparison matrix and scored rubric

### 6.1 Capability matrix (per Q1's required dimensions)

| Dimension | Godot 4 (4.7-gen) | Unity 6 (6000.x) | Unreal 5 (5.8 docs) | Custom TS/web |
|---|---|---|---|---|
| Iso/2D tooling | 2D-first core; iso docs page uncaptured [P index] | Explicit isometric tilemap mode, Z-as-Y [P] | 3D-first; 2D not evidenced as first-class [U] | Build it yourself [U] |
| Animation state machines | AnimationTree/StateMachine core [P index; body uncaptured] | Mecanim state machines, manual page [P] | Anim BPs (uncaptured; [U]) | Runtime lib / DIY FSMs [U] |
| Nav/pathfinding at scale | 2D nav + avoidance in core docs [P index]; scale unverified | AI Navigation 2.0: auto navmesh, runtime obstacles, links [P] | Navmesh + crowd + EQS, deepest [P EQS] | DIY (A*/flow-field libs) [U] |
| Language | GDScript 1st; C# real but **no web export, mobile experimental** [P] | C# only [P] | C++/Blueprints [U] | TypeScript [repo culture] |
| Licensing as published | MIT, $0 forever [P] | Free ≤$200k; Pro US$2,200/seat/yr above [P] | 5% after $1M; Launch Everywhere 3.5%; or $2,100/seat/yr [P] | $0 (own code) |
| Co-op facilities | High-level multiplayer: RPCs, per-node authority, spawner/sync, headless dedicated export; no rollback [P] | NGO: client-server + listen host, ownership, reconnection, prediction, Relay; no official rollback [P] | Deepest replication (page uncaptured) [U]; Insights networking traces [P] | All DIY; determinism house-rules help [U] |
| Export targets | Win/mac/Linux/\*BSD/Android/iOS/web; consoles third-party; C# blocks web [P] | "25+ platforms", web first-class [P] | Major platforms; **DX12 minimum** [P] | Browser (+Electron/Taurin DIY) [U] |
| Profiling | Engine monitors + .NET toolchain [P]; own profiler docs body uncaptured [S] | Profiler + Frame Debugger, documented [P] | Insights: traces, GPU, networking views [P] | DevTools + headless sim benching [U] |
| "Hundreds of entities" headroom | FAQ: hundreds = normal; DOD is a tens-of-thousands topic [P] | Fine; GC discipline is yours [U] | Fine; engine tax upfront [U] | Fine — same discipline HORDEN already runs [repo] |

### 6.2 Scored rubric (1–5; higher = easier / safer / more compatible with the
pack-08 direction)

Weights [U, this pack's judgment; solo slice first, co-op later]:
Implementation cost ×1.5, Technical risk ×1.5, others ×1.

| Dimension | Godot | Unity | Unreal | Custom TS |
|---|---|---|---|---|
| Player value (feel/60fps/VFX ceiling for iso action) | 4 | 4 | 5 | 3 |
| Replayability support (seed/replay/ghost tooling) | 4 | 4 | 4 | 5 |
| Identity fit (iso-stylized, small-team, owner's taste) | 4 | 4 | 2 | 4 |
| Implementation cost (×1.5) | 5 | 4 | 2 | 2 |
| Technical risk, inverted (×1.5) | 4 | 4 | 3 | 3 |
| Co-op readiness (later milestone, not day 1) | 3 | 4 | 5 | 2 |
| **Weighted total** | **28.5** | **28** | **23.5** | **21.5** |

The weighted result (Godot by a hair) and the unweighted sums (24/24/20/22)
say the same honest thing: **Godot and Unity are within spike-distance;
Unreal and the custom stack are clear third/fourth for this project's shape.**
Do not pretend the numbers are measurements — they are structured judgment
over the matrix above [U].

---

## 7. Ranked recommendations

1. **Godot 4 — primary spike candidate (with C#, or GDScript+GDExtension
   escape hatch).** Cheapest stack to *own*: MIT license removes the entire
   commercial-risk surface; 2D-first engine; built-in high-level multiplayer +
   headless dedicated-server export means the co-op spike at milestone 5
   starts from a working RPC/authority substrate rather than a library hunt
   [all P]. Spike must stress the two soft spots the evidence flagged:
   **2D navigation behavior at 150–300 chasers** and the **C#/web-export
   tradeoff** (if web distribution ever matters, C# is off the table per the
   docs [P] — so the spike answers "GDScript perf OK at our entity budget?"
   too). Flip factor: GDScript/GDExtension fails the entity budget, or the
   team's C# fluency proves GDScript a productivity drag.
2. **Unity 6 — strong second, and the better pick if the spike values
   ecosystem over ownership.** Iso tilemap mode is a checkbox [P]; Mecanim +
   AI Navigation + Profiler are the most documented conventional toolchain
   [P]; NGO's built-in ownership/reconnection/Relay is the closest fit to the
   recommended listen-server co-op shape of the two [P]; console/web path is
   routine [P]. License math is trivially fine until US$200k [P] — a
   success-side cost, with the US$2,200/seat/yr line as the published
   cliff. Flip factors: faster nav/anim iteration in the spike, or the team
   simply ships faster in Unity.
3. **Custom TypeScript/web — the identity play, ranked for what it is.**
   Highest architectural purity (the sim/event/seed/determinism discipline is
   the owner's demonstrated strength [repo]) and the same language as HORDEN
   (shared tooling, shared muscle memory, shared CI patterns). But the
   engine tax is concrete against pack-08's slice scope, console reach is
   effectively nil for this team size, and netcode/animation/nav are all DIY.
   Legitimate path if web distribution becomes a *design* requirement (the
   `06-player-experience-ux.md` audience findings should feed this), not merely a habit [U].
4. **Unreal 5 — last for this project, first only on a stylized-3D pivot.**
   Deepest co-op/AI/profiling ceiling of the four [P where captured, U on
   replication specifics], against: 3D-first workflow for an iso-2D-shaped
   game [U], DX12 floor narrowing low-end reach [P], the only candidate with
   revenue-share complexity (5% / 3.5% Launch Everywhere / $2,100-seat
   alternatives — three licensing models to reason about instead of zero)
   [P], and the heaviest day-to-day engine tax for 1–3 people [U].

**Netcode recommendation (all engines): authoritative listen-server with
client prediction for the milestone-5 spike; deterministic lockstep and
rollback explicitly deferred** (reasoning §4.2; spike design §9.7).
**Core posture (engine-independent): sim-first authoritative core with
semantic event stream, seeded RNG streams, ownership IDs, and run/bank save
split from day 1** (reasoning §4.2–4.5; day-1 list §11).

---

## 8. Phasing: solo MVP vs co-op milestone vs later

Mapped onto pack-08's milestone spine (M1 combat feel → M2 build and reward loop →
M3 complete dungeon run → M4 hybrid progression → **M5 co-op feasibility spike** →
M6 co-op production):

**Solo MVP (M1–M4) — the architecture is built as if multiplayer exists, the
game ships as if it doesn't.**
- Fixed-tick authoritative sim core with in-process local "server" (one
  player's inputs in, events out) — no netcode on the wire yet [U].
- Seeded run + golden-replay CI (seed + inputs → final-state hash) from M1;
  this is the cheapest long-lived QA asset the genre offers [U, §4.3].
- Data registries + load-time validation from M1 (every content type before
  the content count grows) [U, §4.5].
- Run/bank save split + versioned schema + migration golden tests from M3
  (M3 brings run state, M4 brings progression; the format decision must not be rushed
  at M6) [U, §4.4].
- Profiling budget scenes (entity-wave, ability-soup) from M2 against the
  §4.6 envelope [U].

**Co-op milestone (M5) — the spike in §9.7, timeboxed, with a written
pass/fail.** Success criterion is *architecture-validation*, not "shippable
co-op": ownership, input flow, spawn replication, drop-in/rejoin, and
host-leave semantics proven on one room with two players over real internet.
Pack 09 §5 (2/3/4 players, loot, cameras) is decided *by* the spike's data,
staying open until then [U].

**Later (post-slice, only if M5 passed and the product asks):**
- Player-count scaling 2→4, bandwidth profiling per entity count (§4.6).
- Host-migration or graceful-shutdown policy decision (Ravenswatch chose
  manual; DRG chose end-the-run-keep-the-loot [P/3P] — both shippable; pick
  deliberately, don't inherit) [U].
- Dedicated/headless authoritative host option (Godot headless export exists
  [P]; NGO + Unity Relay cover Unity [P]) if session hosting or a web build
  demands it [U].
- Rollback evaluation for competitive-feel moments — deferred entirely;
  GGPO-MIT remains the reference SDK [P] [U].
- Mod tooling, cloud-save conflict policy, console port (Godot consoles =
  third-party route [P]; Unity = routine [P]) [U].

---

## 9. Architecture deliverables

### 9.1 Architecture diagram (target shape, engine-agnostic)

```
                       ┌────────────────────────────────────────────────┐
                       │                  RENDER / UI LAYER             │
                       │  sprites·tilemaps·anims·VFX·audio·screens/HUD  │
                       │  reads snapshots/view-model only; never writes │
                       └───────────────▲────────────────▲───────────────┘
              state snapshots          │                │  visual events
              (positions, hp, …)       │                │  (VFX/SFX cues, hit flash)
┌───────────────────────────┐          │                │
│  SESSION / TRANSPORT ADAPTOR│         │                │
│  solo: in-process loopback  │         │                │
│  co-op : engine RPC layer   │         │                │
│  (inputs ↑, events/spawns ↓)│         │                │
└───────────▲───────────────┘          │                │
            │ input intents ↑           │                │
┌───────────┴───────────────────────────┴────────────────┴──────────────┐
│                        SIM CORE (headless-testable)                    │
│  fixed tick · seeded RNG streams · dense arrays/pools · ownership IDs  │
│                                                                        │
│  ┌──────────┐ ┌───────────┐ ┌───────────┐ ┌────────────┐ ┌───────────┐ │
│  │ procgen  │ │  combat   │ │  AI/path  │ │  status/   │ │  loot &   │ │
│  │ (seeded) │ │ resolver  │ │ (deferred │ │ modifiers  │ │  run-state│ │
│  │          │ │           │ │  queries) │ │            │ │  tracking │ │
│  └──────────┘ └───────────┘ └───────────┘ └────────────┘ └───────────┘ │
│           emits SEMANTIC EVENTS (damage-applied, died, pickup,          │
│           room-cleared, …) → consumed by render + saves + replays       │
└──────┬─────────────────────────────┬──────────────────────────┬────────┘
       │ run-state snapshots         │ golden replay (seed+inputs)│ load
┌──────▼───────────┐  ┌──────────────▼─────────┐  ┌──────────────▼────────┐
│  PERSISTENCE     │  │  REPLAY/GHOST          │  │  CONTENT REGISTRIES   │
│  run store ·     │  │  record/replay harness │  │  data files → validate│
│  bank store ·    │  │  final-state hash      │  │  at load → tables     │
│  version+migrate │  │  (CI-able, headless)   │  │  + stable string IDs  │
└──────────────────┘  └────────────────────────┘  └───────────────────────┘
```

The solo build is this diagram with the transport adaptor collapsed to a
function call; the co-op build swaps the adaptor for the engine's RPC layer
and promotes the sim core to the host. Nothing above or below the core moves
[U, this pack's design proposal].

### 9.2 Entity and ownership model

- **Entity = `{stable numeric id, type: content-registry id, owner_slot,
  pos/vel, hp, status list, ai blackboard ref}`** held in dense pooled arrays
  with a generation-counter id so freed ids never alias mid-flight
  [U, house-pattern].
- **`owner_slot` ∈ {player 0..N, world, systems}** is assigned at spawn and
  replicated. It answers three questions forever after: whose input drives it
  (player-owned pawns), whose kill/loot credit and despawn rule applies
  (summons owned by summoner — despawn with owner, cf. DRG's per-player
  rejoin state restoring "class, equipment, ammo, health" [3P]), and who may
  authority-change it (engine-side: Godot per-node *multiplayer authority*
  [P]; NGO per-object *ownership* [P] — both are the same concept wearing
  engine clothes).
- **Projectiles/drops are `owner_slot = thrower/creator`** for credit and
  pickup rules, but sim-authority always stays host-side in co-op (the
  "server is source of truth; clients send intent" rule [P, Godot docs]).
- Render-side: entities are view-model consumers; no renderer type is ever
  referenced from the core (AGENTS.md §3 culture [repo]).

### 9.3 Combat event model

- **Two event tiers, one direction of causality.** *Semantic events* are
  sim-produced facts: `{tick, kind: registry id, source: ent id, targets:
  ent ids, payload (amount, element, crit, knock…), seed_draws}`. *Visual
  events* are render-only derivations (VFX/SFX/screen-shake) emitted from
  semantic events — never the reverse; interpolated/predicted motion never
  feeds back into core state (AGENTS.md §4 culture [repo]).
- **Why semantic:** saves are event-derived (kill tracking, challenge
  progress, run stats), golden replays recompute them exactly (deterministic
  sim), and in co-op they are the replication vocabulary — host emits, clients
  render; the engine docs' server-authoritative guidance is exactly this shape
  [P, Godot multiplayer docs]. DRG's "network delay affects some mechanics"
  note [3P] is the budget line: mechanics that *feel* unfair when delayed
  (pickup confirmation, dodge i-frames) get client-predicted locally.
- Damage resolution is a pure function of (attacker stats, target stats,
  status instances, seeded roll) — a registry of modifier hooks, not
  if-chains (§4.5; the AGENTS.md §3 registry rule [repo]).
- Event log ring-buffer (bounded, pooled) doubles as (a) combat-log debug
  surface, (b) replay delta source for ghosts, (c) the co-op wire vocabulary
  [U].

### 9.4 Procedural generation and seed strategy

- **Seed hierarchy:** `run_seed` → derived named streams
  (`layout`, `spawns`, `drops`, `events`, `ai_tactics`) via a hash-of-(seed,
  stream-name) so adding a stream never shifts another stream's draws
  (iteration-order safety in the RNG dimension; same lesson as the house rule
  of indexed iteration [repo]).
- **Seed string hygiene from Isaac** [3P]: human-typeable alphabet excluding
  ambiguous glyphs (Isaac: no 5/I/O/U), display in glyph-separated groups;
  seeded runs get an explicit "achievements disabled for this run" rule
  (Isaac's "no trophies" mark) — an open design input (no pack 09 row covers it) [U].
- **Version-scoped equality, from Isaac's cross-platform rule** ("seeds are
  the same on every platform *as long as the game version is also the same*"
  [3P]): persist `(seed, content_version, ruleset_version)` with every run
  record and replay; seed sharing UI states "same version replays the same";
  daily runs = fixed date-derived seeds (Isaac's daily special-seeds pattern
  [3P]) which fall out for free once seeds are first-class.
- **Replay/ghost:** golden replay = `(seed, versions, per-tick input vectors)`
  replayed headless to a final-state hash (CI determinism gate); ghosts =
  replay rendered. Cross-machine determinism is **not** assumed; only
  single-process determinism is guaranteed, which is all replay needs [U].
- **Procgen structure per pack-08:** room templates are content records
  (8–12 at slice) joined by a seeded graph walk at room-scale; interior
  placement (props/spawns/pickups) is a second seeded pass per room — two
  levels keeps re-rolls cheap (reroll spawns without re-rolling layout, the
  Dead-Cells-style daily-race-friendly split) [U, pattern-level, no new
  external claim].

### 9.5 Save design (run vs bank, versioning, cloud)

- **Two stores:** `bank` (meta-progression, unlocks, settings, statistics) and
  `run` (in-run snapshot: seed, versions, room-graph position, inventory,
  currency, per-player state — DRG's rejoin list is the checklist: class,
  equipment, ammo, health [3P]). Different write cadence, different loss
  tolerance, different backup policy [U, §4.4].
- **Both stores carry `{schema_version, content_version}`; migrations are
  pure versioned functions with golden tests** (old-save sample → expected
  new-save), run before load, validated with the content validator [U,
  house-pattern extended].
- **Atomicity:** bank = single small file, write-temp-then-rename (the
  simplest thing that cannot half-write); if a SQLite engine is chosen for
  stats/loot tables, pin its version and watch advisories — the WAL-reset
  corruption disclosure (announced 2026-03-03, fixed 3.51.3, reproducer
  2026-08-24 [P]) is the cautionary citation [U].
- **Crash-during-run policy:** run store is snapshotted at room boundaries;
  crash = resume from last room (or lose the run — open in §12; no pack 09 row covers it);
  bank commits only on run-end transactions, so run loss can't corrupt bank [U].
- **Cloud conflict policy decided before Steam Cloud is enabled** — the
  Ravenswatch support-page conflict guidance is the precedent for the failure
  mode [P]; smallest reversible option: bank-only sync + keep-both-slots on
  conflict [U].

### 9.6 Co-op options and trade-offs (for pack 09 §5, decided via §9.7)

| Option | What it is | Evidence | Trade for a 2–4p action Roguelite |
|---|---|---|---|
| **Listen-server authoritative + client prediction (RECOMMENDED default)** | Host player runs sim; clients send intents, predict own pawn, interpolate others | Godot server-authoritative guidance [P]; NGO listen-host/ownership/reconnection/prediction [P]; Ravenswatch & DRG ship in this family [P/3P] | + drop-in/rejoin works, no sim determinism across machines; − host quit must be designed (end-session vs migrate), host bandwidth/peers ceiling |
| Deterministic lockstep | Exchange inputs; each peer simulates | Fiedler analysis [3P] | + tiny bandwidth, replay-native; − full cross-machine determinism tax, worst-peer latency, late-join pain — fights rejoin/drop-in |
| Client-server with dedicated host | Always-on authoritative server | Godot headless export [P]; UE dedicated servers (page uncaptured [U]) | + authority never leaves a real server, anti-cheat posture; − someone pays/runs servers; contradicts the both-shipped-games-no-dedicated-server pattern [P/3P] |
| Rollback (GGPO-style) | Speculative exec + rewind | GGPO README: MIT, "illusion of a zero-latency network" [P] | + best feel under latency; − needs save/restore-everything sim + re-sim CPU; 4-player live-action is the hard corner; Windows-only reference build in captured README [P] |
| Distributed authority (NGO mode) | Per-object authority spread across peers | NGO mode exists [P]; docs describe low-action sync shapes [P index] | poor fit for authoritative combat credit [U] |

Loot/ownership rule options the spike must be able to demo: shared-pool loot
(one resource pool, Ravenswatch-style party) vs per-player ownership +
leave-drop (DRG Resource Bag pattern [3P]) — architecture supports both via
`owner_slot` + pickup-visibility flags; design chooses (pack 09 §5) [U].

### 9.7 Minimal co-op spike plan (milestone 5, ~2 weeks, timeboxed)

Purpose: validate the day-1 core claims (§11) and close pack-09 §5 with data.

- Week 1, on the M4 slice build, engine's high-level API (Godot
  ENet + MultiplayerSpawner/Synchronizer + RPCs [P], or NGO with Relay [P]):
  host + one client, one room, one enemy wave. (1) input-intent RPCs into the
  sim core, (2) entity spawn/despawn replication, (3) per-entity
  ownership/authority, (4) own-pawn client prediction + remote interpolation,
  (5) damage credit via semantic events, (6) shared boss HP.
- Week 2: failure and join semantics. (7) client disconnect/rejoin mid-room
  restoring that player's run state (DRG checklist [3P]); (8) third player
  drop-in mid-room; (9) host-leave → chosen policy (hard-end with saved-run
  preservation first — Ravenswatch semantics [P]); (10) simulated 100–150 ms
  RTT / 2–5% loss (engine tools or harness): measure feel of dodge i-frames,
  pickup grabs, dash collision — the DRG "network delay affects some
  mechanics" line [3P] is the thing to hunt; (11) both-machines run-state
  event-log comparison after the room = convergence proof.
- **Pass:** rejoin restores correctly; events converge; 100 ms RTT playable
  with prediction; host-leave behaves by policy; bandwidth at 4-player entity
  budget extrapolates under ~64 kB/s up per host [U, self-set budget].
- **Fail-branch:** if feel is unplayable at 100 ms with prediction, record
  it and decide rollback-vs-accept at the decision gate — the sim-first core
  keeps rollback *possible*, which is the entire point of the day-1 posture
  [U].
- **Explicitly out of scope:** matchmaking, accounts, anti-cheat, host
  migration, >4 players, console networking, loot UI (policy flags only).

### 9.8 MVP implementation sequence (solo, engine-swap-safe)

1. Sim core skeleton: fixed tick loop, entity arrays/pools, seeded streams,
   input queue, semantic event ring, headless runner + final-state hash test.
2. Content registry + validator: weapon/modifier/enemy/room data records,
   stable string IDs, load-time validation with named file/field.
3. One room, one class, one weapon in the core; render layer reads snapshots;
   iso tilemap floor + Y-sort (engine feature, not project code).
4. Enemy archetype #1 with the nav decision (path query interface — engine
   navmesh behind an interface so the spike can swap implementations, §10 R2).
5. Procgen pass 1: seeded room-graph from templates; seed string hygiene in.
6. Combat depth pass: statuses as modifier registry, damage resolver
   golden tests; VFX from semantic events.
7. Run/bank save split with versioned format + migration golden tests.
8. Remaining slice content (3–5 weapons, 4–6 archetypes, 8–12 rooms), budget
   profiling scenes wired to CI.
9. Golden-replay CI gate + ghost render pass (seed + inputs → watchable run).
10. **Then and only then: the §9.7 co-op spike** — which is deliberately
    buildable without touching layers 1–9's public seams; that property is the
    architecture's acceptance test [U, sequence proposal grounded in §4 + pack
    08 scope].

---

## 10. Technical risks and dependencies

Cross-cutting risks first, then per-candidate tables.

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | Co-op retrofit turns out expensive because ownership/events weren't day-1 (the pack-P0 hypothesis) | Med / High | §11 posture; the M5 spike is the tripwire; evidence §4.2 says the posture matches every surveyed engine's grain [P] |
| R2 | Pathfinding at 150–300 chasers underperforms on the chosen engine (2D-nav scale unverified for Godot — primary benchmark found by neither party this session) | Med / Med | Path queries behind one interface (§9.8.4); spike item; fallbacks: sparse repath + steering, flow fields, budget caps (all engine-portable) [U] |
| R3 | VFX "ability soup" overdraw blows the GPU budget on the target laptop | Med / Med | §4.6 budget scene in CI; art rule on additive area before content ships |
| R4 | Save-format regrets under hybrid progression (migration debt, partial-write corruption) | Med / High | §9.5: versioned stores, atomic replace, migration golden tests; SQLite-version pin/watch if used [P WAL advisory] |
| R5 | Seed drift after content updates breaks daily runs/replays | High if ignored / Med | `(seed, content_version)` pairing stored with every run artifact; daily runs pinned to version [3P precedent] |
| R6 | License drift — vendor pricing changes again (Unity precedent: announced, walked back) | Low / Low at slice scale | Re-verify pricing pages at decision time; slice revenue ≪ $200k threshold [P]; Godot MIT removes the category entirely [P] |
| R7 | Engine-doc churn mid-project (Unity doc-site migration observed this session: old URLs 404/redirect; Godot docs paths moved) | High / Low | Pin doc versions in project links; capture decisions into project docs, not bookmarks |
| R8 | Co-op support burden post-ship (desync/host complaints à la Ravenswatch FAQ [P]) | Certain if co-op ships / Med | Co-op ships only on spike pass; host-leave policy documented to players; desync telemetry-ish run-hash checks cheap to add later [U] |

Per-candidate risk tables:

**Godot 4** — GDScript performance ceiling at our entity budget (spike-verify;
escape hatches: C#, GDExtension [P FAQ naming both paths]) · C# blocks web
export [P] — decide language with the distribution question · console shipping
is a third-party road [P] · no first-party prediction/interpolation helpers
or relay service — DIY layers over the RPC substrate [U] · 2D-nav scale
unverified (R2).

**Unity 6** — GC/allocation discipline on MonoBehaviour patterns is a project
habit, not enforced (classic hazard, [U]) · the >$200k Pro cliff is real but
success-gated [P] · package/doc churn observed live this session (R7) · NGO
"fast-twitch competitive" caveats in its own docs family — fine for PvE
listen-server, still verify feel in spike [U].

**Unreal 5** — three licensing models to track (5% / Launch-Everywhere 3.5%
with post-2025 constraints / per-seat) [P] · DX12 floor narrows low-end reach
[P] · 3D-first workflow tax for iso-2D art direction [U] · team-size mismatch
(engine designed for larger teams) [U].

**Custom TS/web** — engine tax against a fixed slice scope (renderer, anim,
nav, netcode, importer all DIY) [U] · no console path at team size [U] ·
cross-platform float determinism remains hard even in TS if lockstep is ever
chosen [3P Fiedler FP essay] · single-maintainer bus factor on the engine
itself [U].

Dependencies: engine pricing/license pages (re-verify at decision), engine
networking library versions (NGO / Godot built-in), platform SDKs only at
port time, no third-party backend for the slice [U].

---

## 11. Day-1 architecture decisions — cheap now, expensive later

The §9.1 core, in one list, each marked why the timing matters. This is the
operative output of the pack for the "co-op-aware core" P0 item [U].

**Cheap now / expensive-later if skipped:**

1. **Fixed-tick sim core with input queue in, no clock reads in sim** —
   hours now; retrofitting fixed timestep into frame-rate logic is a rewrite.
2. **Seeded named RNG streams; no unseeded randomness in sim** — a wrapper
   now; every unseeded draw becomes a replay/coop desync bug later.
3. **Sim/event split: semantic events as the only outward vocabulary** — a
   discipline now; rendering-coupled state later cannot be replicated or
   replayed without surgery.
4. **Entity ownership IDs (`owner_slot`) from the first spawn** — one field
   now; retrofitted ownership touches save format, loot rules and netcode at
   once (it is literally the replicated concept in both engine stacks [P]).
5. **Stable string content IDs in all persisted/replicated data** — naming
   policy now; index/alias-based references make saves and co-op incompatible
   with content churn.
6. **Registries + load-time validation** — a validator script now; silent
   mid-run failures at 60 items is the pitfall doc's own warning zone (pack
   04).
7. **Run/bank save split + version field from the first save file** — two
   files and an int now; one blob with unversioned fields later means
   migration archaeology under live-player data.
8. **Golden-replay harness (seed+inputs→hash) from M1** — a CI job now; the
   genre's cheapest QA forever; ghosts fall out free.
9. **Atomic write (temp+rename) for the bank store** — one helper now; every
   corrupted-bank player is a permanent-churn player [P WAL page as the
   hazard catalog].
10. **Path queries behind one interface** — an interface now; lets R2 resolve
    without touching AI or sim.

**Deliberately deferred (expensive now, cheap later thanks to the list
above):**

- Any networking on the wire (the M5 spike wires the adaptor; layers below
  it don't move).
- Cross-machine/bit-level determinism (only needed if lockstep/rollback is
  chosen; internal determinism invariant already enforced).
- Rollback machinery (GGPO-MIT exists [P]; sim-first keeps the door open).
- Dedicated servers (Godot headless export / NGO+Relay exist at call time
  [P]).
- Interpolation/prediction libraries (built into NGO [P]; DIY-in-one-layer in
  Godot; the spike measures whether more is needed).
- Host migration, matchmaking, anti-cheat, consoles, mod tooling, cloud sync
  (each has a surveyed owner precedent to copy at decision time).

---

## 12. Open items and how to close them

Respecting `09-open-design-decisions.md` — nothing here closes those
decisions; each line names the measurement that would:

- **Engine (pack 09 §6):** one-week parallel spike (Godot vs Unity) on the
  §9.8 steps 1–4 skeleton: same day-1 core, one room, one archetype; score
  against §6.2's implementation-cost and R2 nav stress (150 chasers, budget
  scene). Decision at the end of week 1 with the rubric re-scored on measured
  feel. Custom-TS enters the spike only if `06-player-experience-ux.md` elevates web distribution
  to a design requirement [U].
- **Co-op scope (pack 09 §5):** the §9.7 spike produces the data (RTT feel
  table, bandwidth, rejoin behavior, loot-rule demo flags); player count,
  loot rule and camera choice become product decisions on demonstrated
  mechanics rather than guesses [U].
- **Platforms (pack 09 §6):** web/console columns in §4.1 + the C#/web-export
  constraint [P] are the inputs; the decision gates the engine spike's
  language question (GDScript vs C#), not the reverse [U].
- **Crash-during-run rule (resume-from-room vs lose-run):** §9.5 supports
  either; owner/design call at M3 [U].
- **Achievement policy for seeded/daily runs:** precedent table in §4.3
  (Isaac disables trophies on seeded runs [3P]); owner call when the
  achievement layer is specced [U].

---

## 13. Attempted, not usable (failure ledger)

Everything the research tried and could not capture, so its absence is
visible rather than silently smoothed over:

1. Built-in `web_search` tool — HTTP 401 on every call, whole session. All
   discovery ran through DuckDuckGo html/lite endpoints fetched as pages
   instead.
2. `store.steampowered.com` (Ravenswatch page, direct) — blocked; blurb
   captured via reader proxy [3P].
3. `unrealengine.com/en-US/faq` (direct) — HTTP 403; captured via reader.
4. `dev.epicgames.com/documentation/en-us/unreal-engine/networking-and-replication-in-unreal-engine`
   — SPA shell returned an empty "Table of Contents"; reader retry → 403
   "Access not allowed". **All UE-replication specifics in this pack are
   therefore [U]/[P-by-proxy-evidence], not page-captured.**
5. Same site: `common-networking-terminology-in-unreal-engine` — empty TOC
   only; `dedicated-servers-in-unreal-engine` and
   `using-data-tables-in-unreal-engine` — redirected to the docs landing page
   (renamed/moved slugs). UE dedicated-server and DataTable claims kept at
   [U]/[S].
6. `docs.unity3d.com` (direct) — harness refuses the site's cross-origin
   redirect ("not followed automatically"); every Unity manual capture below
   went through the reader proxy as a result.
7. `docs.unity3d.com/6000.0/Documentation/Manual/class-StateMachine.html` —
   404 (renamed on the new doc site); substituted the docs.unity.com
   state-machine-basics page, whose capture is title+chrome heavy — the
   quoted sentence was corroborated from a search snippet of the same manual
   page and tagged accordingly.
8. `docs-multiplayer.unity3d.com/netcode/current/about/` — redirected to the
   package manual index; the index (feature list, topology wording) is what
   this pack cites.
9. `docs.godotengine.org` HTML pages (`high_level_multiplayer.html`,
   `c_sharp_basics.html`, FAQ) — Sphinx TOC pushed the body past the capture
   truncation; the identical content was captured from the official docs repo
   raw `.rst` files on branch `stable` (marked **via-repo** throughout).
10. `raw.githubusercontent.com/godotengine/godot-docs/stable/tutorials/io/saving_loading.rst`
    — 404 (path moved in the 4.7-generation docs); Godot save claims stay
    within captured class-level facts.
11. Godot page bodies not captured (existence confirmed only via captured
    docs TOC): AnimationNodeStateMachine/AnimationTree page, iso/2D tilemap
    page, 2D navigation meshes page, performance/profiler pages — those
    matrix cells are marked [P index] or [S].
12. `bindingofisaacrebirth.fandom.com/wiki/Seeds` — fandom.com is a known
    403 host here; the wiki.gg mirror was captured in full (body via reader).
13. `raw.githubusercontent.com/qqnn/ggpo/master/README.md` — 404 (wrong
    org); canonical `pond3r/ggpo` README captured [P].
14. Hades II store page (Steam) and Steam-community co-op-thread bodies,
    Slay the Spire fandom seed pages, Slay the Spire 2 official statements —
    not captured; dependent claims are [S]/[U] or were dropped.
15. A primary benchmark for Godot 2D navigation at 150–300 agents — none
    found; recorded as spike item R2 rather than papered over.

---

## 14. Hypothesis verdicts, evidence hygiene, deviations

**Hypothesis verdicts** (the pack's three tests):

- *"A co-op-aware core (P0 #8) is cheap to build day-1 and expensive to
  retrofit"* — **supported.** Both surveyed engine stacks make ownership and
  server-authoritative state the *default shape* of their networking APIs
  [P ×2], so honoring that shape costs a field and a discipline now; the
  retrofit cost is visible in what DRG had to build per-player rejoin state
  around [3P]. The retrofit-freedom claim itself (layers below the transport
  adaptor don't move) is this pack's design argument, marked [U].
- *"Hades' no-co-op stance is legitimate design data, not a gap"* —
  **supported by primary source**: the official FAQ statement quoted in
  §3/§5 [P], and Hades II's single-player 1.0 [P]. Counter-pressure
  (Ravenswatch leading with co-op in store copy [3P]) keeps the milestone-5
  spike worth running [U].
- *"Solo sim should be sim-first/deterministic from day 1"* — **recommended
  with an explicit cost line:** single-process determinism (seed+inputs→hash,
  golden replays) yes from M1; cross-machine bit-determinism **no** — the
  recommended netcode doesn't need it, and Fiedler's determinism analysis
  [3P] prices why it's the expensive variant. The line itself is judgment,
  marked [U].

**Hygiene notes:** engine pricing/license figures move (Unity's runtime-fee
episode is the named precedent [P]); every number here is a
2026-11-08/09-page-quote, not a permanent fact. Where the reader proxy was
the capture medium it is labelled **via-reader**; where the engine's own docs
git repo was used instead of its rendered site, **via-repo**. Two sentences
in the pack rest on search-result snippets of their cited pages and carry
[S]; every [U] inference is adjacent to its [P]/[3P] base. HORDEN/AGENTS.md
material is cited as owner taste, never as external evidence. No franchise
content, names or assets are referenced beyond real-game identification of
published architectural facts [U-note on policy compliance].

**Deviations from the brief:** none in scope; two in method, both forced and
disclosed — (a) DDG-as-fetch replaced the dead web_search tool; (b) reader
proxies and raw docs-repo files substituted for un-fetchable official pages
(itemized in §13). The pack-05 part list is complete: exec summary §1,
questions/scope §2, sources reviewed §3, findings §4, feedback §5, matrix §6,
ranked recommendations §7, phasing §8, dependencies/risks §10, sources §15.

---

## 15. Source list (URL + access date)

All accessed **2026-11-08/09 (UTC)**. Tag = highest evidence tier achieved
this session.

**Engines — primary:**

- [P] https://godotengine.org/license/ — MIT, no royalties, own your content.
- [P via-repo] https://raw.githubusercontent.com/godotengine/godot-docs/stable/about/faq.rst (rendered: https://docs.godotengine.org/en/stable/about/faq.html) — platforms, languages, DOD-at-scale statement, console path.
- [P via-repo] https://raw.githubusercontent.com/godotengine/godot-docs/stable/tutorials/networking/high_level_multiplayer.rst (rendered: https://docs.godotengine.org/en/stable/tutorials/networking/high_level_multiplayer.html) — RPCs, per-node authority, spawner/synchronizer, server-authoritative guidance, transports, web-export caveats.
- [P via-repo] https://raw.githubusercontent.com/godotengine/godot-docs/stable/tutorials/scripting/mono/c_sharp_basics.rst (rendered: https://docs.godotengine.org/en/stable/tutorials/scripting/mono/c_sharp_basics.html) — .NET facts, **C# web-export limitation**, mobile experimental, dotTrace/VS tooling, .NET version pins.
- [P via-repo] https://raw.githubusercontent.com/godotengine/godot-docs/stable/tutorials/export/exporting_for_dedicated_servers.rst (rendered: https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_dedicated_servers.html) — headless/dedicated export.
- [P] https://unity.com/blog/unity-is-canceling-the-runtime-fee (via-reader) — runtime fee cancelled; ≤$200k free; Pro US$2,200/seat/yr; Plus eliminated.
- [P] https://unity.com/products and https://unity.com/products/unity-engine (via-reader) — "25+ platforms"; Multiplayer Center.
- [P] https://docs.unity3d.com/6000.0/Documentation/Manual/Tilemap-Isometric.html (via-reader; final: docs.unity.com isometric-tilemap page, Unity 6 6000.0 manual) — isometric Grid mode, Z-as-Y.
- [P] https://docs.unity.com/en-us/engine/6000.0/manual/animation-section/animation-mecanim/animation-animator-controller/animation-state-machines/state-machine-basics (title captured; quoted sentence via same-page search snippet) — Mecanim state machines.
- [P] https://docs.unity.com/en-us/engine/6000.0/manual/analysis/profiler (via-reader; original https://docs.unity3d.com/6000.0/Documentation/Manual/Profiler.html) — Unity Profiler.
- [P] https://docs-multiplayer.unity3d.com/netcode/2.2.0/ and …/3.2.0/ (via-reader) — NGO: client-server topology, listen-host, ownership, NetworkVariables/RPCs, reconnection, client prediction, Relay, WebGL, Boss Room.
- [P] https://docs.unity3d.com/Packages/com.unity.ai.navigation@2.0/manual/index.html (via-reader) — auto navmesh from geometry, runtime obstacles, links.
- [P] https://docs.unity3d.com/6000.0/Documentation/Manual/class-ScriptableObject.html (via-reader → "ScriptableObject data assets" page) — data containers independent of GameObjects.
- [P] https://www.unrealengine.com/eula/unreal (via-reader) — 5% after $1M; Launch Everywhere 3.5% (≥2025-01-01); small-business exception.
- [P] https://www.unrealengine.com/en-US/faq (via-reader; direct 403) — per-seat royalty-free tier prices; DX12 minimum.
- [P] https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine — Insights: traces, `.utrace`, Networking Insights, GPU traces.
- [P] https://dev.epicgames.com/documentation/en-us/unreal-engine/environment-query-system-in-unreal-engine (via-reader) — EQS generators/tests/contexts; Behavior Tree integration.

**Networking technique — primary/third-party:**

- [P] https://raw.githubusercontent.com/pond3r/ggpo/master/README.md — rollback definition (prediction + speculative execution), MIT, build targets; references http://ggpo.net/ (site not separately captured).
- [3P] https://gafferongames.com/post/what_every_programmer_needs_to_know_about_game_networking/ — lockstep/snapshot-interp/prediction analysis; (floating-point determinism essay referenced by the site; body not fetched).

**Shipped games:**

- [P] https://www.supergiantgames.com/blog/hades-faq/ — "single-player… no plans to add multiplayer… created… with a solo experience in mind"; release history; accolades.
- [P] Supergiant Games official X account post, 2025-09-25 — Hades II 1.0, single-player (x.com/SupergiantGames; captured 2026-11-08).
- [P] https://passtechgames.com/ravenswatch-support/ — Host model, host-leave ends session, desync re-lobby guidance, local-save vs Steam Cloud conflicts.
- [3P] https://store.steampowered.com/ (Ravenswatch page, via-reader; direct blocked) — "playable solo or in online co-op".
- [3P] https://deeprockgalactic.wiki.gg/wiki/Multiplayer — server-based-in-form/P2P-in-fact, no dedicated servers, drop-in Drop Pod, Resource Bag, rejoin state list, network-delay note.
- [3P] https://bindingofisaacrebirth.wiki.gg/wiki/Seeds (via-reader) — seed reproduction, version-conditioned cross-platform equality, achievements lockout, alphabet exclusions, daily special seeds.

**Storage:**

- [P] https://www.sqlite.org/wal.html (page dated 2026-08-25) — WAL benefits/disadvantages; WAL-reset corruption advisory (announced 2026-03-03, fixed 3.51.3, reproducer 2026-08-24).

**[S]-tier (search-result snippets, listed for completeness):**

- [S] gamerant.com/slay-spire-best-seeds/ — STS shareable seeds.
- [S] tboi.com/rebirth-seeds, exchive.com/games/the-binding-of-isaac/seed-analyser/, isaacseeds.dev — Isaac seed-tool ecosystem.
- [S] slay-the-spire.fandom.com/wiki/Special_Seeds (title) — STS seed codes exist.
- [S] steamcommunity.com Hades threads "Why no multiplayer?" (titles) — residual co-op demand.
- Captured via https://lite.duckduckgo.com/lite/?q=… search pages.

**In-repo (owner taste / house style, not external evidence):**

- `AGENTS.md` §3/§4/§10 (registry rule, determinism rules, research rule).
- `docs/design/RESEARCH-browser-platform-facts.md` (house style + browser
  storage facts with MDN citations).
- Pack files: README, 01 (P0 #8), 03 (§G/§H), 04, 05 (method), 08 (slice
  scope), 09 (§5/§6 open) under [`pack/`](pack/README.md) (lane briefs in
  `pack/research-agents/`).

<!-- END-07 -->

