# 06 · Player Experience & UX — Isometric Real-Time Action Roguelite

Research pack 06 of `docs/research/roguelike-rpg/`. Written 2026-11-09. Companion
evidence files (patch-note JSON extracts) live in the working tree under
`scratch/` and are not part of the deliverable.

**Mission.** Advise the player-experience layer of the planned isometric
real-time action roguelite: HUD and screen layout, damage and readability
presentation, run-summary/post-death design, pause policy, menu-vs-gameplay
balance, first-hour onboarding, input parity, accessibility for
telegraph-critical combat, co-op UI (marked later-milestone), and the QoL
features the genre learned late — ranked as cheap-now versus
expensive-retrofit. Verdicts are given on the pack-01 UX-adjacent P0/P1
hypotheses; the pack-09 open decisions stay open, with leans noted.

**Evidence tags.** [P] primary (developer/store/official-post text),
[3P] secondary (press, community wiki), [S] store/marketplace metadata,
[U] unverified or reasoned (never load-bearing). Every URL was accessed
2026-11-09. Method deviations are logged at the end of this document.

---

## 1. Executive summary

1. **The genre's HUD leaders run minimal, mostly-transient overlay, and keep
   build information in summarizing screens rather than permanent side
   panels.** Hades II shipped Early Access with clutter it later removed
   ("Removed extraneous Familiar UI from the right side of the in-game HUD",
   Olympic Update 2024-10-16) and consolidated build reference onto the
   pause/victory-adjacent screens (Victory Screen damage breakdowns, Past
   Deeds). [P]
2. **Damage numbers must be a layered system from day one — per-source
   coloring, a user toggle, and explicit clutter rules — because the
   retrofit cost is a multi-year bug treadmill.** Hades II touched damage
   numbers at least six times across EA/v1.0/post-1.0 (legibility fix 2024,
   distinct environmental/trap color Warsong 2025, clutter reduction Patch 10
   2025, servant feedback Patch 11 2025, full on/off setting whose edge cases
   were still being fixed in a 2026-06-03 hotfix); Ravenswatch added a
   disable-damage-numbers option 2025-05-27. [P]
3. **Telegraph legibility is a permanent patch topic, not a solved launch
   feature.** Examples: Ravenswatch tone/visibility fixes for attack
   indicators, Hades II "Improved visibility of visual FX when Demeter is
   spurned" (2024-06-26), Dead Cells Update 35 "Changed the Daily Challenge's
   boss arrow opacity, for better visibility" (2024). Budget a telegraph
   style-guide plus settings, not a one-time pass. [P]
4. **The end-of-run summary screen is the genre's retention device.** Every
   game studied closes a run with a stats screen that converts failure into
   visible progress (Hades II Victory/Past Deeds screens; Ravenswatch
   Results Screen, which was still being extended in 2025–2026 to display 20+
   collected items and the host). The dispatch's run-summary premise — pack 01 lists
   it as a P1 row ("Run summary") — is
   **confirmed**. [P]
5. **Strictness in this genre lives in the run rules, not in the pause
   button — accepted mercy designs are engineered affordances.** Dead Cells
   does have a pause menu (its Update 35 body lets the left stick "scroll
   through item descriptions in the pause menu") but kept zero
   checkpoint/respawn mercy across seven years of support ending with
   Update 35 "The End is Near" (2024-08-19), and absorbed a public
   checkpoints-demand cycle in 2026 anyway; Hades II gated in-run pause
   behind an unlockable incantation in EA and instead auto-pauses timers
   around shops/menus ("All timers now pause while in the presence of
   Charon", 2024-06-04); Ravenswatch shipped without co-op pause and added
   "highly requested" Multiplayer Pause in 2026-05 with a 30-second resume
   lockout. Design the pause affordance and the mercy rule explicitly
   (solo: menu-freeze with timer stop + assist dial; co-op: lockout rule)
   instead of defaulting to an engine pause. [P]
6. **The "menu-heavy" pitfall bites shipped games, and loot presentation is
   its main battlefield.** Diablo IV launched October 2023 without a loot
   filter; a filter was teased in 2025-09 and became a headline feature of
   the paid Lord of Hatred expansion (2026-04-28): "A new Loot Filter will
   ease the discovery of desired items." Path of Exile 1 never had an
   in-game filter editor — filters are external files created with
   third-party tools [3P] — and PoE2 still posts official "Item Filter
   Information" content with every expansion (e.g. 2026-09-02). A
   loot-label/filter subsystem is cheap to reserve early and expensive
   bolted on later. [P]/[3P]
7. **Onboarding in the leaders is learn-by-playing with contextual hints and
   an always-on difficulty ladder, not tutorial walls.** Hades II's first EA
   patch adjusted "timing of hint for players who don't re[alize]…" control;
   the Hades FAQ states God Mode was "always available" because "one of our
   foremost design goals… was to open up the thrills of rogue-like games to
   more players." [P]
8. **Gamepad↔keyboard parity is a continuous cost, not a launch milestone.**
   Hades II EA patched "You now can fully control the game using keyboard
   only if you rebind Attack and Special" (2024-06-04); Ravenswatch added
   selectable per-brand controller glyph prompts (2025-05-27); PoE2's 2026
   patch stream is still full of controller-UI fixes and ships
   Steam-Deck-Verified only 2026-09-24. [P]
9. **Accessibility in telegraph-critical combat ships as an incremental
   settings suite, never a launch-day complete answer.** Dead Cells Update 35
   (its *final* update, 7 years in) still added "Big (accessibility focused,
   easier to read)" control icons and deadzone options; Hades II added a
   "Zoom In" camera setting to its Accessibility menu post-1.0 (2026-04-14)
   and a tunable God Mode ("God Mode Limit", Warsong 2025). The cheap move is
   a published checklist that gates feature reviews; the expensive mistake is
   shipping telegraphs whose only differentiator is hue. [P]
10. **Co-op UI is visibly retrofit even in co-op-native games; reserve the
    slots now.** Ravenswatch (1.0 Sept 2024) added, over the following two
    years: own-vs-teammate hero HUD distinction, a teammates'-pings option,
    a matchmaking party-size slider (2/3/4), host identity on the Results
    Screen, join/leave lobby sounds, and multiplayer pause — all post-1.0.
    Its own community survey found ~45% of surveyed players co-op-only vs 18%
    solo-only (2025-06-27), so the co-op layer is not an afterthought to its
    audience even though it was to its roadmap. [P]

---

## 2. Questions asked & scope

Restated from the lane brief's deliverable list
(`pack/research-agents/agent-6-player-experience-ux.md`), this document answers:

1. What goes in the HUD/screen layout for isometric action combat (inventory)?
2. What are the isometric readability rules (silhouettes, telegraphs, occlusion)?
3. What is the combat feedback hierarchy (numbers, sfx, animation, VFX)?
4. How should the inventory / item-comparison flow work?
5. What does a tutorial-free first hour look like?
6. What co-op UI does the game need *reserved* before co-op exists?
7. What accessibility minimum applies to telegraph-critical combat?
8. What is MVP UX versus co-op-milestone UX versus later?

Out of scope: art bible, audio design, monetization screens, live-service
operations beyond their UX consequences, and implementation specs (the
engine-team packs own those). All dates below are 2026-11-09 access dates
unless the source itself carries a publication/patch date, which is then
given inline.

---

## 3. Games studied & why each is in the sample

Official positive-recommendation counts from the Steam appdetails API
[S], all fetched 2026-11-09. Metascores from the Steam storesearch API [S].

| Game (appid) | Recs (official, positive) | Released | Studied for |
|---|---|---|---|
| Hades (1145360) | 287,840 | 2020-09-17 | difficulty ladder (God Mode), run loop UX, story-in-run pacing |
| Hades II (1145350) | 115,755 | 2025-09-25 (v1.0) | EA-stage HUD/pause/QoL decision record; isometric readability settings |
| Dead Cells (588650) | 157,526 | 2018-08-06 | no-pause design honesty; 7-year QoL/accessibility tail; final-update pacing |
| Diablo IV (2344520) | 62,198 | 2023-10-17 | loot-presentation retrofit; loot filter as expansion feature |
| Path of Exile 2 (2694490) | 169,162 | 2024-12-06 (EA) | filter ops as ongoing content; controller-UI cost; EA→1.0 (2026-12-11) |
| Ravenswatch (2071280) | 17,268 | 2024-09-26 (1.0) | co-op UI retrofit history; co-op pause; per-player visibility |
| Children of Morta (330020) | 18,558 | 2019-09-03 | (context only; direct evidence thin — see §12) |
| The Binding of Isaac: Rebirth (250900) | 425,484 | 2014-11-04 | (context: minimal-HUD end of the spectrum) |
| Enter the Gungeon (311690) | 79,689 | 2016-04-05 | (context: run-stats convention in top-down bullet-hell) |
| Last Epoch (899770) | 107,364 | 2024-02-21 | (context: ARPG menu density; SteamSpy not used — see deviations) |

Direct play-observation was not possible from this host (a method
deviation, §13). The observation proxy used throughout is the developers'
own patch-note corpus — official Steam news feeds (`ISteamNews`
`GetNewsForApp` v2, full post bodies), the Dead Cells official patch-notes
site, and Supergiant's FAQ — which, because patch notes exist to describe
what players experienced, is a usable proxy for "what shipped and what
players made them change".

Bracketed source numbers (`Src n`) resolve to the numbered source list in
§12; tags there carry the [P]/[3P]/[S]/[U] class. Patch dates are the
developers' own dated posts.

---

## 4. Findings

### A. HUD & screen layout for isometric real-time combat

**A1 — The leaders keep the persistent in-combat HUD small and push
everything else into transient or summarized surfaces; shipped clutter gets
explicitly removed later.** Hades II's Olympic Update (2024-10-16): "Removed
extraneous Familiar UI from the right side of the in-game HUD" [Src 11].
Ravenswatch kept iterating its in-combat HUD into 2026: "We updated the HUD
around Heroes to better distinguish between a player's own character and
their teammates" (2026-10-12) and moved status readouts onto the entities
themselves — "Protection status (INTANGIBLE and BLOCKING) are now displayed
above the Hero" (2026-10-12), "Negative statuses on enemies are now
displayed above their health bars" (2024-04-22) [Src 12].
Implication: budget the persistent HUD as a scarce fixed set (vitals,
dash/ability readiness, one confirmation channel, run-context chip) and make
everything else event-driven.

**A2 — Entity-space, not panel-space, is where per-entity truth lives.**
The same Ravenswatch quotes show status effects, revive state ("Made the
revive indicator more visible when another player is currently reviving a
Hero", 2025-05-27) and debuffs all rendered above the entity [Src 12].
Hades II attaches owned-companion feedback to the companion: "Raised
servants now display damage numbers as they attack" (EA Patch 11,
2025-07-23) [Src 11].
Implication: nameplates/status anchors should be reserved slots in the
renderer now (they are also the co-op identity slots, §I).

**A3 — Build state is reviewed on summarizing screens, not scanned off a
sideboard during combat.** Hades II runs an entire screen family for this:
Victory Screen (per-source damage breakdowns — "Improved legibility of
damage numbers on the Victory Screen", EA Patch 3, 2024-06-26; "Separated
Special and Omega Special damage of certain weapons on the Victory Screen",
EA Patch 10, 2025-07-02) and Past Deeds (run stats; "Cleared Chaos Trials no
longer appear as failures", EA Patch 3) [Src 11].
Implication: the MVP needs one build-reference surface reachable outside
combat; it does not need an in-combit live build panel.

**A4 — Screen-edge conventions [U].** Synthesis rather than a sourced law:
the fetched games place vitals near a screen corner, ability readiness along
the bottom edge, boss/encounter bars top-center, and leave world-space
ground labels out of the bottom-center lane (loot labels live under the
player in the ARPG label tradition [Src 18]). Treat exact placement as our
art pass; the rule that survives is: *no persistent element may cover the
player-relative wedge where telegraphs render*.

### B. Damage & readability presentation

**B1 — Damage numbers need a layered pipeline (source-colored, toggleable,
clutter-capped) or you spend years patching them.** Hades II's trail:
"Reduced cluttered damage numbers when equipped with certain Aspects"
(Archaeos Skull, EA Patch 10, 2025-07-02); "Damage numbers that come from
environmental effects and traps now have a distinct color" (Warsong,
2025-02-19); and the post-1.0 hotfix stream still fixing the setting
interactions (Hotfix 3, 2026-06-03: scorch numbers remaining visible after
the damage-number setting was toggled off) [Src 11]. Ravenswatch shipped a
"option to disable the damage numbers in the UI" only 2025-05-27, eight
months post-1.0 [Src 12].
Implication: implement numbers as styled channels (player-dealt,
env/trap, DoT, teammate) with one user-facing on/off + scale control, and
put the toggle in the settings regression tests — every game here proves
people use it.

**B2 — Feedback tiers: keep the ordering explicit or VFX debt compounds.**
The evidence pattern across feeds: animation/sound carries the hit, numbers
decorate it, screen effects are reserved for player-taken damage. Dead
Cells' Update 35 even had to fix a *visibility* regression on its own UI:
"Changed the Daily Challenge's boss arrow opacity, for better visibility"
(2024-08-19) [Src 13]; Hades II shipped telegraph-visibility passes ("Improved
visibility of visual FX when Demeter is spurned in Trial of the Gods
encounters", EA Patch 3, 2024-06-26) [Src 11].
Implication: a written feedback hierarchy (lane-brief deliverable 3, "Combat feedback hierarchy") reviewed with
every VFX submission is cheaper than the four separate "visibility" patches
above.

**B3 — Telegraph legibility fixes keep shipping for years; telegraphs are a
style-guide, not an effect set.** Verified examples: "Made the attack
indicator of the Dullahan more visible on the ground" (Ravenswatch,
2025-05-27) [Src 12]; the DC35 arrow-opacity fix above [Src 13]; Hades II
environment/trap color separation [Src 11]. Pack 04 lists screen clutter as
a pitfall ("Damage numbers and effects obscure danger"); these patch lines are that pitfall occurring in production at
Hades II-, Dead Cells-, and Ravenswatch-grade polish.

**B4 — Number-vs-no-number is a spectrum, not a rule.** Isaac runs with
essentially no numeric HUD [U — well-known design, no source usable from
this host]; Hades-family games lean on numbers with heavy styling; PoE-line
ARPGs label the ground instead (filter-driven) [Src 18]. The research call:
give the player the choice (toggle) and never make any *decision-critical*
fact numeric-only or number-free-only.

### C. Run-summary & post-death screens (the "one more run" engine)

**C1 — The end-of-run screen is universal, canonical, and never finished.**
Ravenswatch Results Screen items: "Results Screen: More than 20 Magical
Objects can now be displayed in the end-of-run statistics" (2026-05-27),
"It's now displayed on the Results Screen who was the Host of the game"
(2026-10-12) [Src 12]. Hades II maintains Victory Screen + Past Deeds as
live surfaces through EA, v1.0 and post-1.0 (§B1 quotes) [Src 11]. The
dispatch's run-summary premise (pack 01's P1 "Run summary"
row) — **confirmed** by universal presence.

**C2 — The summary's job is converting failure into visible, attributable
progress.** The Hades FAQ defines the loop in exactly that language: the
roguelike is about "getting stronger as you fight your way through, but
(almost) inevitably dying at some point, then carrying that knowledge
forward into your next randomized run" [Src 17]. Ravenswatch redesigned its
end-screen incentives after listening: "For the longest time, players have
been asking for some type of reward for triggering the Master Nightmare
early. Until now, only a score bonus in the end screen resonated…" → the
Hourglass of Dreams mechanic (2025-09-05) [Src 12]. Fairness semantics on
the screen matter too (Hades II's Chaos Trials "no longer appear as
failures" fix, EA Patch 3).
Implication: the summary should show build taken, key choices, rewards
earned, and where the run ended (cause-of-death display itself: no verbatim
source captured here — kept [U]), with per-source attribution possible
because the damage pipeline was layered from day one (§B1).

**C3 — Death placement and re-entry pacing are UX too.** Hades II tuned
respawn staging ("Melinoë now respawns in the center of her magick circle
near her tent", EA Patch 2, 2024-06-04) [Src 11]; Dead Cells' community
pressure for softer run-termination rules surfaced as late as 2026 (§D1).
Implication: the death→hub→re-run transition should be timed (short,
skippable) and content-bearing, or the "one more run" sentence loses its
verb.

### D. Pause design

**D1 — The hardcore pole is about run rules, not the pause button, and
mercy requests keep arriving anyway.** The dispatch premise that "Dead
Cells has no pause" did not survive its own patch notes: the Update 35 body
(2024-08-19) adjusts scrolling "through item descriptions in the pause
menu" — Dead Cells has had a pause menu throughout its life, and that menu
doubles as a build-reference surface (§A3). What the game never shipped,
through seven years of support ending with "The End is Near", is
checkpoint/respawn mercy — and on 2026-07-30 PC Gamer ran "Guillermo del
Toro is asking for a slightly more forgiving Dead Cells, checkpoints and
all, 'for the elderly players'" [3P]; Motion Twin's public response
(2026-08-01) "thanks Guillermo del Toro for playing its game, gently
suggests he try the easy mode" — i.e. the studio's answer to mercy pressure
is an assist knob that already exists, not a change to run rules [Src 13,
19, 20].
Implication: the durable hardcore stance is *strict run termination plus an
assist dial*, not the absence of a pause menu; expect public demand for
soften-features for the game's whole life, and ship the dial at launch or
you will be improvising one on a press cycle.

**D2 — Hades II engineers pause as affordances: unlockable world-pause plus
automatic timer-freezes around menu-shaped moments.** In EA, pause was tied
to an unlockable incantation — Patch 2 (2024-06-04) "Reduced requirements
for the incantation Power to Pause and Reflect to be revealed" — and the
practical relief came from automatic freezes: "All timers now pause while in
the presence of Charon" (Patch 2), "All timers now pause while using the
City of Ephyra Bat Cages" (Patch 3, 2024-06-26), "Gameplay Timer now also
pauses automatically when interacting with the Path of Stars" (EA Patch 10,
2025-07-02). Being *forcibly un-paused* was treated as a defect worth a
headline fix ("Ever-merciful Chronos no longer forcibly un-pauses the game
during your fight", Olympic Update 2024-10-16), and the Pause Menu got
presentation polish and audio fixes through 2025 (Warsong; EA Patch 11)
[Src 11].
Implication: what players accept is *no forced timer pressure while they
read/decide*, not necessarily a frozen world. Both halves are cheap to
design early and awkward to retrofit around run timers.

**D3 — The only fetched co-op pause spec is Ravenswatch's, and it arrived
"highly requested" ~21 months after 1.0.** Patch Notes 2026-05-27:
"Multiplayer Pause: Any player can pause the game in Multiplayer / Other
players can resume a game after a short time (30 sec) / You can navigate
Options, the Map, and your Inventory while the game is paused / Multiplayer
pauses are unlimited in a code or friends' invite party / Multiplayer pauses
are limited to 3 per player in a matchmaking party to prevent abuse" — and
the 2026-03-04 roadmap had teased "The long-awaited Multiplayer Pause"
[Src 12].
Implication: if co-op lands later, copy this rule-shape wholesale (anyone
pauses; 30s resume lockout; menus usable while paused; private lobbies
unlimited, public lobbies capped). Note the whole pause layer — solo pause
semantics, run-timer ownership, co-op lockout — was still net-new for a
shipped game 21 months in: decide the semantics now, implement per-phase.

**D4 — Recommended pause stance [U]:** solo MVP = world freezes in menus,
all run timers stop with it (Hades II affordance model, minus the
incantation gate); no mid-combat "frame-perfect pause exploit" (keep hit
resolution non-reentrant by resolving current attack before freeze).
Co-op phase: the Ravenswatch rule-set. A Dead Cells-style strict no-mercy
rule (strict run termination, checkpoints never) is coherent only if the
assist dial from D1 ships with it.

### E. Menu-vs-gameplay balance: the "menu-heavy" pitfall in production

**E1 — Diablo IV is the documented case of an un-ship'd loot-presentation
layer compounding into an expansion-level feature.** Launch 2023-10-17
[Src 4]; press item in its own news feed 2025-09-06: "A Diablo 4 loot filter
is finally on the table as Blizzard teases new features… the studio has
finally turned a corner on the one thing I've most desperately wished for
since the beginning" [3P, Src 15]; Lord of Hatred launch post (2026-04-28)
lists "A new Loot Filter will ease the discovery of desired items" as a
headline pillar [P, Src 15].

**E2 — Path of Exile shows the other failure mode: outsourcing the layer
forever.** PoE1's item filter is a rules file over pickup labels that
"cannot be created or edited in game… created manually or with third-party
tools" [3P, Src 18]; PoE2 runs official "Item Filter Information" content
updates alongside every expansion (e.g. Forbidden Rites, 2026-09-02) [P,
Src 14] — a permanent ops cost the moment items are numerous enough to need
hiding.

**E3 — Menu friction gets patched forever in small ways, which tells you
where the walls were built wrong.** Verified one-liners: Hades II "Esc to
exit the map view" (EA Patch 3) and "Improved the appearance of contextual
actions at the bottom of some screens" (v1.0 Launch Notes) [Src 11];
Ravenswatch "Made the Inventory consultable when buying items at the
Sandman's shop or talking to a Refugee" (2025-05-27) — compare-while-shopping
arrived post-1.0 [Src 12].
Implication: the pitfall is not "having menus" — it is *serial* UX
(open-menu → decide → close-menu → resume) inserted into the loop more than
about once per room. The fixes above all remove a mode-switch, not a menu.

### F. First-hour onboarding without tutorial walls

**F1 — The leaders teach with contextual hints that are themselves tuned in
patches.** Hades II EA Patch 2 (2024-06-04): "In the Hades Flashback,
adjusted timing of hint for players who don't realize they are in control";
v1.0 Launch Notes (2025-09-25): "Added more contextual hints in the Insights
Mode in the Altar of Ashes" [Src 11]. Ravenswatch "Added the possibility to
consult more tips in the Loading screens" (2025-05-27) [Src 12]. Nobody in
the sample shipped a locked tutorial segment.
Implication: build a hint channel with per-trigger conditions and a global
"less hand-holding" setting; expect to tune timing like Hades II did.

**F2 — The difficulty ladder is day-0 and two-sided.** Hades FAQ: "A feature
called God Mode is always available to make you more resilient to damage
(and a little tougher still each time you die). We also have Hell Mode for
the ultimate challenge" and God Mode exists because "one of our foremost
design goals… was to open up the thrills of rogue-like games to more
players" [P, Src 17]. Hades II later tuned the *assist ceiling* itself:
"God Mode Limit: new! You now can reduce the effect of God Mode if you wish"
(Warsong, 2025-02-19) [Src 11].
Implication: an assist dial (additive resilience, opt-in, invisible in
results or flagged there [U]) plus an optional hard modifier covers the
first-hour churn risk without a separate easy mode.

**F3 — First loop must complete fast and readable [U — recommendation].**
No fetched source states a minutes budget; the anchors are structural: the
FAQ's dozens-to-hundreds-of-hours framing [Src 17], Hades II tracking per-run
clear times on Past Deeds, and the C-section evidence that the summary
screen is the payoff. Design for a first full run in roughly 15–30 minutes,
first death by minute ~10, summary + meta-spend inside 2 minutes of death.

### G. Input scheme & gamepad/KB parity

**G1 — Parity via rebinding is real but was shipped *conditional* at
Hades II EA launch**: "You now can fully control the game using keyboard
only if you rebind Attack and Special" (EA Patch 2, 2024-06-04) [Src 11] —
i.e. even Supergiant's EA build had a key-mapping gap players needed to work
around.
**G2 — Glyph and alternative-input options are standard furniture.**
Ravenswatch: "Added an option to select preferred controller inputs (PS4,
PS5, Xbox, and Nintendo Switch) regardless of the controller used" +
"Added an option to dash towards the cursor" + a Push-to-Talk bind on
gamepads (2025-05-27) [Src 12]. Dead Cells Update 35 (2024): control icon
sets "Legacy" / "New" / "Big (accessibility focused, easier to read)",
"new input options for the 'going through platform' action", trigger-deadzone
sliders [P, Src 13].
**G3 — Controller UI is a permanent maintenance line, and Deck
verification is late.** PoE2's 2026 patches still carry lines like "Fixed a
bug that prevented players from rerolling remnants when using a controller"
(0.5.4b, 2026-07-02) and "Made various improvements… to the Trade Market UI
when using a controller" (0.5.4, 2026-06-25) [Src 14]; PoE2 became Steam
Deck Verified 2026-09-24, ~21 months after EA launch [P, Src 14]. All ten
sample games carry `controller_support: full` on the store [S, Src 21].
**G4 — Recommended stance [U]:** input-abstracted action map from day 1
(actions, not keys), full rebinding both directions, one glyph set selector,
cursor-dash/aim option, per-frame UI confirm/cancel identical on both
devices; treat Deck verification as a post-MVP milestone, budgeted
(PoE2's stream shows it never ends).

### H. Accessibility for telegraph-critical combat

**H1 — Every leader shipped accessibility as an *incremental settings
suite*, never a launch-complete answer.** Verified additions: camera "Zoom
In: new! Set the camera slightly closer…" into the Accessibility menu
(Hades II, Post-Launch Patch 2, 2026-04-14) and a damage-number on/off whose
edge cases needed a 2026-06-03 hotfix [Src 11]; God Mode + God Mode Limit
(Hades FAQ; Hades II Warsong) [Src 11, 17]; Dead Cells Update 35's Big
control icons, deadzones, boss-arrow opacity [Src 13]; Ravenswatch's
damage-numbers disable (2025-05-27) [Src 12]. Hades II also *reorganized its
settings into Gameplay vs Accessibility menus* (Olympic Update 2024-10-16) —
the suite grew into its own top-level surface.
**H2 — Color-only telegraphs are the specific failure mode to design out.
** The recurring fixes are exactly at that seam: per-source damage-number
colors (Hades II Warsong), ground indicator visibility (Ravenswatch
Dullahan), arrow opacity (Dead Cells DC35) [Src 11–13]. Rule [U, grounded in
these fixes]: every telegraph differs from every other by *shape + motion +
sound* as well as hue; add a colorblind-safe palette toggle that re-skins
telegraphs rather than adding another overlay.
**H3 — The checklist** ships as a deliverable in §7.5.

### I. Co-op UI (later milestone — reserve the slots now)

**I1 — Ravenswatch's post-1.0 record is the cheapest complete map of co-op
UI needs.** Verified, in order added: lobby join/leave sound + voice-chat
default + "Version numbers/watermarks only… when the game is paused"
(2025-05-27); revive-indicator visibility (2025-05-27); matchmaking party
size ("choose… 2, 3, or 4 players") and a teammates'-pings settings option
(2026-10-12 item); "We updated the HUD around Heroes to better distinguish
between a player's own character and their teammates"; "It's now displayed
on the Results Screen who was the Host of the game"; protection-status
readouts above heroes (all 2026-10-12); "not possible to revive a teammate
if they disconnected and reconnected during the interaction" fixed
(2026-07-09); Multiplayer Pause (2026-05-27) [Src 12].
**I2 — The audience skews co-op harder than the roadmap did.** Ravenswatch
community survey (2025-06-27, ">3500 answers"): "Almost 45% of respondents
indicated that they were co-op players only, compared to 18% of solo
exclusive players" [P, Src 12].
**I3 — What to reserve in the MVP without building co-op [U, from I1]:**
(a) player-slot index + per-slot color on every entity/loot record; (b)
world-space nameplate/status anchors (same renderer slots as §A2); (c)
loot-ownership tag on every drop record even in solo; (d) revive/interact
states that can be interrupted by disconnect; (e) a Results Screen table
keyed per player, single-row in solo; (f) pause rule-shape from §D3 kept as
the co-op spec. All six are data/view-model decisions, cheap now, invasive
later — and all sit behind the charter's view-model seam, so the
deterministic core only gains slot-indexed fields, no netcode.

### J. QoL the genre learned late

**J1 — Loot guarantees & reroll services came late and stay delicate.**
Ravenswatch under "Balancing/Community Requests": "chests now guarantee at
least Rare/Epic item when they are Yellow/Red" (2026-01-19); a year later:
"Rare/Epic Magical Objects are now guaranteed after rerolling an Orange/Red
chest or a dropped object" (2026-05-27) [Src 12]. PoE2's remnant-reroll path
still had a controller-blocking bug fixed in 2026-07 (G3) [Src 14].
**J2 — Loot filters: see §E1/E2 — the poster child of expensive-late.**
**J3 — "Run-back"/checkpoint-style mercy is still contested 7+ years out**
(§D1) — and Dead Cells' much-discussed biome-restart ("Run Back") could not
be confirmed from any source fetched here; treat it as unverified [U] and
rest the finding on the del Toro/checkpoint pressure instead.
The cheap-now/expensive-later ranking is tabulated in §7.4.

---

## 5. Player feedback — what audiences praised and what they hammered

Constraint first: Steam's review endpoint returned HTTP 302 from this host
(see §13), so the aggregate signal used here is the official
positive-recommendation count [S, Src 1–10] plus press/community items the
developers themselves mirror into their official news feeds — a biased
sample (developers choose what to mirror), flagged as such.

**Positive / rewarded-by-market:**

- The UX patterns studied here coincide with the genre's biggest official
  approval numbers: Isaac 425,484 positive recs, Hades 287,840, PoE2
  (still EA) 169,162, Dead Cells 157,526, Hades II 115,755 [S]. Hades
  itself was explicitly designed to hold "not just dozens of hours, but
  hundreds of hours" and the FAQ points at the loop, not content volume, as
  the retention engine [P, Src 17].
- Big-patch UX moments move live audiences: a PCGamesN piece mirrored into
  Ravenswatch's own feed on 2024-12-06 — "Grim co-op action-RPG sees player
  count boost thanks to big update" [3P, Src 12].
- Dev-published engagement stats show the run-summary culture is beloved
  data: Ravenswatch Community Spotlight (2025-06-27): "Over 500,000 runs
  have been played with Romeo & Juliet already, and they have died over 2
  million times combined", with per-talent pick-rate stats the community
  engages with; the studio's survey collected ">3500 answers" [P, Src 12].

**Negative / where players pushed hardest (all answered by developers
eventually):**

- Co-op pause: "highly requested" / "long-awaited", shipped 2026-05-27 with
  an abuse-cap rule-set (§D3) [P, Src 12].
- Loot filtering: the single most-wanted D4 feature per its own mirrored
  press coverage (§E1) [P-feed/3P, Src 15]; PoE1 players still live with an
  external-file filter ecosystem (§E2) [3P, Src 18].
- Menu friction: D4's endgame systems needed "finally fix one of its
  clunkiest" patch coverage (PCGamesN headline in the official feed,
  2025-09-17) [3P, Src 15]; Ravenswatch's compare-while-shopping and chest
  readability fixes (§E3, §J1) [P, Src 12].
- Mercy/checkpoint pressure at the hardest pole: the del Toro cycle against
  Dead Cells (2026-07/08) — answered by pointing at an existing assist, not
  by changing run rules (§D1) [3P, Src 13, 19, 20].
- Keyboard-only parity gap at Hades II EA launch surfaced fast enough to be
  patched in Patch 2 (§G1) [P, Src 11].

Read together: audiences reward the minimal-HUD + rich-summary + assist-dial
cluster (it is where the rec counts and dev iterations converge), and punish
absent loot presentation and absent co-op affordances loudest and latest.

---

## 6. Feature comparison matrix

✓ verified present here · ~ verified added later or partial · ✗ verified
absent/stripped · n/k not confirmed from sources fetched here. PoE1 column
comes from the wiki source only.

| UX feature | Hades I | Hades II | Dead Cells | D4 | PoE1 | PoE2 | Ravenswatch |
|---|---|---|---|---|---|---|---|
| World pause (solo) | n/k | ✓ (unlockable, EA-gated, §D2) | ✓ pause menu; doubles as build browse (DC35, §D1) | n/k | n/k | n/k | ✓ solo (by 2025-05) |
| Co-op pause | n/a (no MP) | n/a | n/a | n/k | n/a | n/k | ~ 2026-05 (§D3) |
| Timers auto-freeze at shop/menu moments | n/k | ✓ §D2 | n/k | n/k | n/k | n/k | n/k |
| Damage numbers | ✓ (stylized) | ✓ styled + per-source colors + clutter rules (§B1) | ~ toggle n/k; icons/big-set ✓ DC35 | n/k | ground labels instead [3P] | n/k | ~ disable-option 2025-05 |
| Run-summary screen | ✓ | ✓ Victory + Past Deeds, per-source attribution (§B/C) | ✓ (post-run stats) | ✓ | ✓ | ✓ | ✓ Results, still extended 2025–26 |
| Difficulty assist dial | ✓ God Mode + Hell Mode (FAQ) | ✓ + God Mode Limit (2025) | ~ "easy mode" referenced 2026 (§D1) | n/k | n/k | n/k | n/k |
| Camera zoom setting | n/k | ✓ "Zoom In" 2026-04 (§H1) | n/k | n/k | n/k | n/k | n/k |
| Rebinding | n/k | ✓ (gap patched in EA, §G1) | ~ new input options DC35 | n/k | n/k | n/k | ✓ incl. PTT bind |
| Controller glyph selector | n/k | ~ "more controller types" (EA P2) | ✓ Legacy/New/Big (§G2) | n/k | n/k | n/k | ✓ per-brand (§G2) |
| Dash-to-cursor / aim option | n/k | n/k (earlier claim not reproducible, §13) | ✓ platform-drop inputs | n/k | n/k | n/k | ✓ 2025-05 |
| Loot filter | n/a | n/a | n/a | ~ 2026 expansion (§E1) | ✓ external files [3P] | ✓ + per-expansion ops (§E2) | n/k |
| In-game filter editor | n/a | n/a | n/a | n/k | ✗ [3P] | ~ per-expansion filter ops [P]; in-game editor itself n/k (13.5) | n/a |
| Compare-while-shopping | n/k | ~ contextual-action fixes | n/a | n/k | n/k | n/k | ~ 2025-05 (§E3) |
| Co-op | ✗ FAQ: "no plans" | ✗ FAQ-style single-player posture | ✗ | ✓ (not UX-studied) | n/a | ✓ | ✓ native |
| Own-vs-teammate HUD distinction | n/a | n/a | n/a | n/k | n/a | n/k | ~ 2026-10 (§I1) |
| Host identity on summary | n/a | n/a | n/a | n/k | n/a | n/k | ~ 2026-10 |
| Ping markers / party-size matchmaking | n/a | n/a | n/a | n/k | n/a | n/k | ~ 2026-10 |
| Loot rarity guarantees (readability) | n/a | n/a | n/a | n/k | n/k | n/k | ~ 2026-01/05 (§J1) |
| Steam Deck Verified | n/k | n/k | n/k | n/k | n/a | ~ 2026-09 (§G3) | n/k |
| Store `controller_support: full` | ✓ | ✓ | ✓ | ✓ | n/a | ✓ | ✓ [S, Src 21] |

Pattern: every cell marked ~ in the Ravenswatch column is a co-op-UI item
added **after** 1.0 — the single strongest argument for the §I3 reservation
list. The Dead Cells strictness that matters is in the run rules
(checkpoints/respawn: never shipped) and its insurance is an existing
assist mode — where that insurance reads thin, press pressure lands (2026
del Toro cycle, §D1).

---

## 7. Recommendations

### 7.1 Ranked recommendation list

Rubric: 1–5 per criterion, **higher is always better** (for cost/risk, 5 =
cheapest/safest; for identity fit, 5 = most aligned with our isometric
real-time action-roguelite identity). Scores are this pack's judgment [U]
over the evidence cited in §4.

| # | Recommendation | Value | Replay | Identity | Cost (5=cheap) | Tech risk (5=low) | Co-op rdy (5=ready) | Evidence |
|---|---|---|---|---|---|---|---|---|
| R1 | Layered damage-number pipeline: channels (self/env-DoT/teammate), one toggle + scale, clutter caps, settings regression tests | 4 | 2 | 4 | 4 | 4 | 5 | §B1 |
| R2 | Run-summary family: results screen with per-source attribution, fairness semantics, rewards earned; death→hub→re-run ≤2 min | 5 | 5 | 5 | 4 | 4 | 4 | §C |
| R3 | Persistent-HUD budget + reserved entity-space anchor slots (status, nameplate, interact prompt) | 4 | 1 | 5 | 5 | 4 | 5 | §A |
| R4 | Telegraph style-guide: every threat differs by shape+motion+sound, not only hue; telegraph-intensity and palette settings as hooks | 5 | 2 | 5 | 3 | 4 | 5 | §B3, §H2 |
| R5 | Pause semantics decided now: solo = menu-freeze + full timer stop; co-op lockout spec written but unbuilt | 4 | 1 | 4 | 5 | 5 | 5 | §D |
| R6 | Launch-day assist dial (opt-in additive resilience) + upper tuning knob later | 5 | 2 | 4 | 4 | 5 | 4 | §D1, §F2 |
| R7 | Hint-channel onboarding (no tutorial walls); first full loop ≤ ~30 min | 4 | 3 | 4 | 4 | 5 | 4 | §F |
| R8 | Input abstraction: actions-not-keys map, full rebinding, glyph selector, dash-to-cursor option; Deck as post-MVP milestone | 5 | 1 | 4 | 4 | 4 | 5 | §G |
| R9 | Loot labels as data-driven, filter-capable channel from day 1 (filter *UI* may come late; the *channel* may not) | 5 | 3 | 4 | 3 | 4 | 4 | §E1–E2 |
| R10 | Compare-while-shopping + one-key comparison everywhere an item decision happens | 4 | 1 | 4 | 4 | 4 | 4 | §E3 |
| R11 | Co-op reservation sextet (§I3): slot index/color, nameplate anchors, loot-ownership tags, interruptible interact states, per-player results row, pause spec | 3 | 1 | 4 | 5 | 4 | 5 | §I |
| R12 | Accessibility checklist as feature-review gate; settings as data with own Accessibility menu; settings regression suite | 4 | 1 | 4 | 3 | 4 | 5 | §H |

Ordering = the table order. Nothing above needs netcode, accounts, or live
ops — all twelve fit the single-player-first scope ceiling.

### 7.2 Recommended HUD / overlay inventory (deliverable 1)

**Persistent (never removed by settings):** vitals cluster (HP + heal/shield
sub-readout) at one screen corner; movement-dash readiness pip; 2–4 ability
glyphs with cooldown sweep on the bottom edge; primary-currency chip;
encounter bar top-center only during boss/elite.
**Transient / event-driven:** floating numbers (R1 channels); ground
telegraphs (player-relative wedge kept clear, §A4); status icons above
entities (anchor slots from R3, shared with co-op nameplates); pickup labels
(R9 channel, fade on timer); interaction prompts; hint banners (R7, capped
per room); buff/debuff chips adjacent to vitals.
**Reserved, empty in solo MVP (R11):** party chip row; per-entity nameplate
slot; ping marker channel.
**Screen family (outside combat):** pause = build summary (boons/upgrades
readable at a glance, §A3); map (instant Esc-out, §E3); inventory with
comparison deltas; shop/refugee with inventory consultable (R10); meta-hub
upgrade screens; results/summary (R2, per-player keyed); settings split
Gameplay vs Accessibility (Hades II's Olympic reorg) with everything as
data rows.

### 7.3 Isometric readability rules (deliverable 2)

1. Threat legibility budget: at any frame, overlapping telegraphs must stay
   distinguishable by shape+motion+sound; hue alone never carries meaning
   (R4; §B3, §H2).
2. The player-relative wedge (front arc on screen) is the highest-priority
   ground layer; persistent UI never overlaps it; additive VFX that cover
   ground truth lose to ground truth (§A4, B3 fixes).
3. Entity states render on the entity (status, protection, revive-progress),
   never in a side panel (§A2).
4. Environment/trap damage always looks (and numbers) distinct from foe
   damage (§B1 Warsong precedent).
5. Every shipped VFX submission gets a "what decision does this inform?"
   line; anything that can't answer is decoration and goes under the
   telegraph layer (§B2).

### 7.4 QoL: cheap now vs expensive retrofitted (the §J table)

| QoL feature | Verdict | Why | Evidence |
|---|---|---|---|
| Damage-number channels + toggle + scale | **Now** | Pure view-layer if attribution exists in core; Ravenswatch waited 8 months post-1.0 | §B1, §I1 |
| Run summary with attribution | **Now** | Attribution must be recorded live; you cannot reconstruct it later | §C, §B1 |
| Rebind + glyph selector + dash-to-cursor | **Now** | Input-abstraction decision; retrofitting = re-map every prompt | §G |
| Assist dial (God Mode-style) | **Now** | Launch-day legitimacy; Hades' core claim | §F2 |
| Loot label channel (data-driven, hidden-able) | **Now (channel)** | D4: filter absent 2.5 yrs then expansion-headline retrofit | §E1 |
| Filter *editor* UI for players | **Later** | PoE1 proves players tolerate external/editor-less filters; UI is polish on the channel | §E2 |
| Compare-while-shopping | **Now** | One window-composition rule, patched into shipped games for years | §E3 |
| Loot rarity *guarantee* semantics (Yellow/Red chests) | Data now, tuning later | Readability + trust; Ravenswatch tuned it twice in 2026 | §J1 |
| Co-op UI sextet reservations (§I3) | **Reserve now, build at co-op milestone** | All six are data/view-model fields | §I |
| Co-op pause + resume lockout | Spec now, build with co-op | Full rule-set fetched, verbatim copyable | §D3 |
| Camera zoom-in setting | Mid (needs camera rig hook) | Hades II shipped it post-1.0 without trouble | §H1 |
| "Run back"/checkpoint mercy | **Later, deliberately** | Del Toro pressure is real but 7 yrs downstream; smallest reversible option first | §D1, §J3 |
| Deck verification | Post-MVP milestone | PoE2: continuous effort, never launch-day free | §G3 |

### 7.5 Accessibility checklist — gate for telegraph-critical combat (deliverable 7)

Combat legibility: shape+motion+sound redundancy on every telegraph;
colorblind-safe palette mode; telegraph intensity slider; env/trap vs foe
distinct styling; no decision-critical information conveyed by number
presence/absence alone.
Text & icons: damage numbers on/off + scale; large control-icon set (DC's
"Big" set); victory/results legibility pass (Hades II's EA3 lesson).
Input: full rebinding both devices (keyboard-only must not *require*
rebinding — Hades II's EA gap); hold/toggle variants for pressure inputs;
trigger deadzones; glyph selector; dash-to-cursor option.
Camera/vision: zoom-in option; screen-flash/vignette reduction [U — standard,
no fetched source here]; watermark/clutter only in menus (Ravenswatch
2025-05-27).
Difficulty: assist dial + upper tuning knob (both poles shipped by Hades II).
Process: settings are data rows under Gameplay/Accessibility menus; every
setting gets a regression test (the 2026-06-03 Hades II hotfix is the
anti-pattern); every screen fully gamepad- and Deck-navigable (PoE2's 2026
patch stream is the anti-pattern).

### 7.6 Inventory & item-comparison flow (deliverable 4)

Ground label = name + rarity color (+shape glyph, per R4) + hover for stat
delta vs equipped [delta-on-label: [U] ARPG convention, D4/PoE-class].
Pickup goes to inventory — never an instant equip/destroy decision under
combat pressure [U]. One compare key works identically on ground label,
inventory slot, shop item, and chest preview (R10). Shops keep inventory
open beside the stock (Ravenswatch's post-1.0 fix, §E3). Stash/grid
management is post-MVP; the label channel and compare seam are not.

### 7.7 First-hour onboarding sequence (deliverable 5)

T+0–2 min: cold start into a playable, completable micro-room; at most two
contextual hint banners (move, attack) — no modals, input never locked
(Hades II tuned *hint timing*, never added a gate, §F1).
T+2–10: first build choice with comparison shown on the choice screen;
first death by design ≤ ~10–12 min; death lands in hub with results screen
already open (R2).
Hub minute: meta currency visible; exactly one affordable upgrade highlighted
(hint channel, §F1); assist dial offered once on first death, opt-in, never
re-prompted [U].
Runs 2–3: one new system surfaced per run via results-screen callout +
contextual hint (Insights-Mode pattern, §F1); loading-screen tips as the
background channel (Ravenswatch, §F1).
Hard rules: no locked tutorial segment; hints have a global frequency
setting including off; every hint is a data row, tunable in patches — because
even Supergiant needed to retune hint timing in EA Patch 2.

### 7.8 Co-op UX requirements (deliverable 6 — later milestone)

Build at the co-op milestone, from §I1's verified list: own-vs-teammate
identity treatment; nameplates; party chip row; ping markers + party-size
matchmaking; join/leave lobby SFX; revive-progress + reconnect-safe revive;
host identity on results; pause = any-player-pauses + 30 s resume lockout +
menus usable + unlimited private / capped public. Reserve per §I3 now.
Audience evidence for doing it *well* rather than minimally: 45% co-op-only
in Ravenswatch's own survey (§I2).

---

## 8. MVP vs co-op milestone vs later (split of §7)

**Solo MVP (builds now):** R1, R2, R3, R4, R5(solo half), R6, R7, R8,
R9(channel), R10, R12(checklist + settings-as-data). Everything here is
view-layer, data-layer, or settings — no new systems beyond the summary
screen family.
**Co-op milestone (build then, spec now):** R5 co-op rule-set, R11 sextet
built out of the reserved slots, §7.8 list.
**Later / live (post-launch tail):** player-facing filter editor; camera
zoom; checkpoint-mercy experiments (if demand materializes); ongoing
accessibility and controller fix stream (budget as permanent line item,
§G3/§H1); reroll/guarantee tuning services.

---

## 9. Dependencies & risks

**Dependencies on existing charter/engineering rules** (this pack adds no
new system requirement; it binds recommendations to rules already in force):

- Every HUD/overlay value reaches the UI through the view-model, at most
  once per frame (`AGENTS.md` §3/§4). None of §7.2's inventory needs live
  core object access.
- Damage attribution for R1/R2 (which channel — player/env/DoT/teammate —
  dealt each number) must be recorded core-side as deterministic data at the
  moment of the hit; only styling is view-side. Attribution cannot be
  reconstructed later, which is why R1/R2 are "now" (§7.4).
- Pause semantics (R5) are core timer ownership, not a UI toggle: which
  timers exist and who freezes them belongs with the architecture lane
  (`07-technical-architecture.md`) before the first run timer ships.
- Settings-as-data (R12) rides the existing load-time content validation;
  settings regression tests are ordinary headless tests.
- The §I3 reservations stay lawful under `AGENTS.md` §5 ("no placeholder
  modules / no fake functionality"): they are data fields that *are used*
  in solo (loot ownership tag = own slot; status anchor path = nameplate
  anchor path), not disabled screens.

**Risks:**

1. Single-source co-op evidence: Ravenswatch is n=1 for the full co-op-UI
   retrofit map (§I). Mitigation: every §I3 item is independently motivated
   by solo UX findings (§A2, §A3, §C2).
2. Patch-notes-as-proxy (§13.4): dev posts show what was changed, not how
   players felt about un-changed things; the feedback section (§5) leans on
   mirrored press whose selection is developer-curated.
3. The settings treadmill (Hades II 2026 hotfixes; PoE2 controller stream):
   budget recurring maintenance from MVP, or accessibility settings rot.
4. Telegraph style-guide needs an owner in art sync [U]; without one it
   degrades exactly like the fetched games' multi-year visibility-fix trail.
5. Matrix n/k cells are absence-of-evidence, not evidence of absence —
   do not cite them as facts about those games.
6. Rubric scores in §7.1 are calibrated judgment [U], not measurements.

## 10. Assumptions [U] (chosen where evidence is silent)

- First full run 15–30 min, first death ~10–12 min, death→re-run ≤2 min
  (§F3) — structural anchors exist, no sourced numbers.
- Hover-compares on ground labels, auto-compare deltas, flash/vignette
  reduction, "Isaac runs with essentially no numeric HUD", and the
  screen-edge layout synthesis (§A4) are conventions/unverified general
  knowledge, tagged [U] inline.
- Cause-of-death display on the summary screen (§C2) — universally assumed,
  no verbatim source captured in this pass.
- Assist dial offered once on first death and flagged in results (§7.7) —
  design choice; Hades only proves the dial itself [P].
- "Menu-heavy = serial mode-switches inside the run loop" (§E3) is this
  pack's definition; no dictionary source.

## 11. Hypothesis verdicts & pack-09 open decisions

Verdicts against pack 01's priority hypotheses, as worded and judged in
`01-market-competitors.md` §10 (that doc's verdict table, not pack 01, supplies the quoted
verdicts):

| Pack-01 hypothesis | This pack's verdict | Basis here |
|---|---|---|
| P0-2 Isometric camera + readability is a top priority — 01-market-competitors: "Confirmed (as priority), Unverified (as player-pain evidence)" | **Confirmed (as priority); pain evidence upgraded: Unverified → developer-proxy-confirmed** | Developers' own recurring visibility fixes at three studios across 2024–2026 (§B3, §H1) show readability defects treated as shipping-quality bugs; a quantified player-pain study still does not exist |
| P0-3 Enemy combat language (telegraphs, roles) — 01-market-competitors: "Confirmed (indirect)" | **Confirmed (direct via dev practice), refined**: combat language is a maintained system, not a shipped asset | R1/R4 pipelines; per-source damage colors, indicator visibility passes, status-on-entity (§B, §H2) |
| P0-5 Loot/equipment as a progression verb — 01-market-competitors: "Challenged (reframe)" | **Corroborated**: the UX record is entirely about loot *legibility* (filters, guarantees, compare flow), never loot volume | §E1–E2, §J1 |
| P0-8 Co-op-aware core model at launch architecture — 01-market-competitors: "Confirmed (architecture), order confirmed" | **Corroborated, cost now observed**: the retrofit list is concrete (§I1's dated additions), and the reservation list (§I3) is six cheap fields | §I |
| Run-summary premise (dispatch mission; pack 01 P1 "Run summary" row) | **Confirmed** | §C1 |
| Pause acceptance (mission question; no hypothesis existed) | Players accept engineered affordances (timer freezes, assist dials, co-op lockout); the accepted hardcore stance is strict run termination + launch-day assist dial — not a missing pause menu (premise correction, §13.9) | §D1–D3 |

**Pack-09 decisions kept open** (they are pack-09's, not ours to close),
with leans and closure mechanisms:

- **§9.1 Isometric presentation** — lean: adopt §7.3's five rules as the
  acceptance criteria for any camera choice. Close by: graybox capture of
  one combat frame pack with ≥8 concurrent telegraphs (also
  `01-market-competitors.md` §12's "first readable combat capture" test).
- **§9.2 Combat model** — lean: telegraphs as data-driven, multi-channel
  records (R4) so readability survives art changes. Close by: telegraph
  stress matrix rendered side-by-side.
- **§9.5 Co-op scope** — lean: solo MVP + §I3 reservations; sequencing is
  the owner's call. Close by: owner decision; reservation fields are the
  smallest reversible option.
- **Gap flagged:** pause policy is *not* currently a pack-09 decision row,
  yet §D2/D3 show it is core-timer semantics that gets expensive to change
  later. Recommend the coordinator add it as a decision row.

## 12. Sources

All URLs accessed 2026-11-09. JSON API responses: the exact query URL is
listed; item-level identity is app + post title + date (full bodies held in
the lane's scratch extracts).

1–10. Steam appdetails (recommendations, release dates, one per table row
of §3): `https://store.steampowered.com/api/appdetails?appids=<APPID>&cc=us&l=en`
for appids 1145360, 1145350, 588650, 2344520, 2694490, 2071280, 330020,
250900, 311690, 899770. [S]
11. Steam ISteamNews, Hades II (all dated Hades II items cited in §4–§6):
`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1145350&count=100&maxlength=30000&format=json`
(window 2024-05-05→2026-09-28). [P]
12. Steam ISteamNews, Ravenswatch: same endpoint, `appid=2071280` (window
2024-02-08→2026-10-17). [P; mirrored [3P] items noted inline]
13. Steam ISteamNews, Dead Cells: same endpoint, `appid=588650` (window
includes Update 35 2024-08-19 and the 2026 PC Gamer items). [P/3P]
14. Steam ISteamNews, PoE 2: same endpoint, `appid=2694490` (window
2026 only; 0.5.x patch stream, filter-info posts, Deck Verified, 1.0 date).
[P]
15. Steam ISteamNews, Diablo IV: same endpoint, `appid=2344520` (Lord of
Hatred posts; mirrored PCGamesN items 2025-09-06/17). [P/3P]
16. Official Dead Cells patch notes, Update 21:
`https://deadcells.com/patchnotes/21` [P]
17. Supergiant Games, "Hades FAQ" (page dated Dec 7 2018, last updated
2025-07-16): `https://www.supergiantgames.com/blog/hades-faq/` [P]
18. Path of Exile Wiki, "Item filter" (last edited 2024-12-22):
`https://www.poewiki.net/wiki/Item_filter` [3P]
19. IGN (URL linked from the official Dead Cells news feed):
`https://www.ign.com/articles/dead-cells-developer-motion-twin-responds-after-guillermo-del-toro-begs-for-version-without-respawns`
[3P]
20. PC Gamer del Toro cycle (URLs linked from the official Dead Cells news
feed): `https://www.pcgamer.com/games/roguelike/guillermo-del-toro-is-asking-for-a-slightly-more-forgiving-dead-cells-checkpoints-and-all-for-the-elderly-players/`
and `https://www.pcgamer.com/games/roguelike/dead-cells-studio-thanks-guillermo-del-toro-for-playing-its-game-gently-suggests-he-try-the-easy-mode/`
[3P]
21. Steam storesearch (metascores, `controller_support: full` for all
sample titles): `https://store.steampowered.com/api/storesearch/?term=<name>&l=en&cc=us`
[S]

## 13. Method notes & deviations (disclosed)

1. **Transport:** Steam JSON APIs were fetched with `curl` + Python 3.6
from the shell rather than the web_fetch tool (same public endpoints;
web_fetch itself was used for the DDG searches and the HTML pages in
16–18). Same data, different plumbing.
2. **Review-count substitution:** the appreviews JSON endpoint returned
HTTP 302 even with redirect-following from this host; official
positive-recommendation totals (appdetails) were used instead — positive
counts only, no negative denominator (marked [S], §5).
3. **News window:** `ISteamNews` ignores `max_date`-style parameters and
returns only ~100 most-recent items per app; pre-window history was not
archaeology-able from this host. Claims that depended on older windows are
[3P] (PoE1 wiki) or were dropped.
4. **Observation proxy:** no gameplay capture is possible from this host;
official patch-note corpora + dev posts + store metadata stand in for
direct observation (pack 05 "Required research" item 2).
5. **Assumption killed by evidence:** this lane initially assumed PoE1 grew
an in-game filter editor historically; the wiki [3P, Src 18] states
filters "cannot be created or edited in game". The PoE2 "in-game Filter
Editor (0.4.0)" note from the search phase could not be re-verified inside
the fetched window and is excluded from claims (matrix cell reads n/k).
6. **Claims dropped after failing re-verification** (never make it into
claims above): Ravenswatch "names above teammates"/chest-ownership wording,
Ravenswatch host-migration announcement, Ravenswatch 2024 lobby ready
countdown, Hades II "Dash to Cursor" setting line, Hades II King-Update
pause-screen line, Hades II first-EA-patch filter/editor items, Dead Cells
"Run Back" confirmation (§J3).
7. **SteamSpy not used** at all (its counts are estimates; official
recommendation totals beat estimates for this pack's needs).
8. **DDG quirks:** `html.duckduckgo.com` returned zero results for
multi-quoted queries; `lite.duckduckgo.com` worked with fewer quotes; one
PoE2 editor search returned no results, which is what triggered deviation
5's correction path. Some store/DB pages (SteamDB, store review HTML) were
attempted and not usable (403/302) — recorded per pack rules.
9. **Dispatch premise corrected:** the briefing's "Dead Cells no-pause"
framing was disproved by the primary corpus itself — the Update 35 body
references scrolling item descriptions in the pause menu. The pack
therefore reports Dead Cells' strictness as *run-rule* strictness (no
checkpoints/respawn, §D1) rather than absent pause; the earlier framing was
dropped at re-verification, before commit.

*End of pack 06.*
