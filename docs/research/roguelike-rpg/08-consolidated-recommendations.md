# 08 — Consolidated Recommendations

- **What this is:** the merged, actionable output of the seven-study research program for the
  prospective isometric real-time action roguelite RPG. Every line traces to a study section;
  no new external claims are made here, and evidence tags ([P]/[3P]/[S]/[U], access
  2026-11-08/09) are kept on restatements. Index, hypothesis scoreboard and cross-lane map:
  [`00-overview.md`](00-overview.md).
- **Status:** research consolidation, not decisions. Pack 09 (`09-open-design-decisions.md`)
  stays open; §5 of this file is the owner's decision register. Studies' own scores use
  different axes and weights — this file compares **ranks and convergence only**. Any unified
  scoring elsewhere would be labeled "re-scored consolidation judgment, not measurement"
  (this file contains no summed score; the one rubric cited as re-scored — 07 §12's spike
  scoring, at §1.6 E8 and §3 M0 — carries that label where it is cited).
- **Reading the entries:** each recommendation names its supplying studies and where they rank
  it in *their own* rubric ("#1 in 02", "top of 05", or section anchors where a study gives no
  rank). **[convergent ×N]** = N studies recommend it independently; no tag = single-study
  support, read its strength via the tags it carries.

---

## 1. Recommendations by theme

"/30"-style totals in the Sources & rank columns are single-doc internal scores computed on each
study's own axes and weights; their ordering means something only inside the scoring doc, and the
totals are never comparable across docs.

### 1.1 Combat & readability

Sources: the combat study (02) and the UX study (06) primarily; market (01) and runs (04)
frame checks.

| # | Recommendation | Sources & rank | Convergence |
|---|---|---|---|
| A1 | **Hybrid attack model, directional default**: attacks fire into the aim direction with mild per-device snap (snap window = per-attack data), soft-lock option; targeted behavior only for a few abilities. Final call closes at the T1 snap-window prototype (02 §8.2), not on paper | 02 §4 C, R1 (#1 group in 02's model findings; §1.1); 06 R8 (single input map parity carries it) | [convergent ×2] |
| A2 | **Small active set**: 1 basic attack + 4 active abilities + 1 dedicated defensive at slice scale (bottom of pack 08's 4–6 range); depth lives in modifiers, not buttons — review gate: every new button replaces one | 02 §4 G, R2 (25/30, top group in 02), §9.2 mitigation; 01 §5 (RoR2/Hades depth-in-modifiers), R4; pack 08 slice table | [convergent ×2] |
| A3 | **One universal defense first**: free dodge with per-dodge cooldown + visible i-frames, behind a generic "resource pool" data record so charges/guard-meter variants prototype without schema change. **Not** a universal parry (no shipped comparator; fails co-op readability) | 02 §4 E, R3 (top group), §7 negative recommendations | single (02), but the negative half is evidence-backed |
| A4 | **Cooldown-primary resources**; costs/charges as modifier-layer later | 02 §4 G, R8 (24/30) | single (02); closes at T4 |
| A5 | **Attacks authored as 3-phase timelines** (windup/active/recovery, per-phase flags) + a small hit-reaction severity ladder that never eats boss telegraphs; **juice is data and stays render-side** (hit-stop never freezes the seeded tick — AGENTS.md §4) | 02 §4 D, R4 (24/30), §9.1; 06 R4 (telegraph style guide: shape+motion+sound, not hue alone); 01 §10 P0-3, R5 | [convergent ×3] |
| A6 | **Layered damage-number pipeline day 1**: per-source channels, user toggles, clutter caps, settings regression tests. Retrofit is the documented expensive-later case — Hades II touched numbers ≥6× incl. a 2026-06-03 hotfix; Ravenswatch shipped a disable-option only 2025-05-27 (06 §B1 [P]) | 06 R1 (**#1 in 06's ranked list**), §7.4 | single (06), strongly evidenced |
| A7 | **Persistent-HUD budget + reserved entity-space anchor slots** (status, nameplate, interact prompt); HUD stays minimal/transient (Hades II removed extraneous Familiar UI [P], 06 §A) | 06 §A, R3 | single (06) |
| A8 | **Crowd control: party-shared per-target DR** (100→50→25→immune; the window is prototype-only) + **stagger as a bounded readable team resource**, both in core state day 1. CC stacking is the program's only negatively-evidenced failure mode (D4 forum anecdote [3P], 02 §4 J). The hard-CC-seconds cap **N has no rulebook value — 02 §10 item 5 flags the gap** (§6 D4 here) | 02 R5 (**#2 in 02**), §4 J, §10 item 5; 06 R11 reserves the per-slot data shapes either rule needs | [convergent ×2] on day-1 data; rule values open (00 T6) |
| A9 | **Minimal attributes; status effects as registry data** — one instance per source, strongest-wins, refresh, immunity tags; damage events carry `(sourcePlayer, sourceAbility, damageClass)`, a shape **derived from AGENTS.md §4, not from the web** (02 marks it as such) | 02 §4 I, R7 (24/30) + R10 (#1 in 02); 01 R4 (small strong synergies) | [convergent ×2] |
| A10 | **Readability enforced from the world side**: area-budgeted spawn counts + spacing constraints + on-camera-only spawn rules, derived per-room (Bénard's Dead Cells method, ≈1 monster/5 tiles & ~10-tile spacing, side-view constants [P] — ours re-tuned in playtests) | 04 §4.5/§4.6, R5 (ranked #5 in 04, inside the MVP bundle); couples to camera (04 §9.1) | single (04); method is [P] |
| A11 | **Input: one actions-not-keys map**, full rebinding, mouse + controller parity at launch as table stakes; assist split per device (mouse players punish assist [S] — keep defaults conservative, no cross-device parity marketing claims); Deck/console posture post-MVP | 06 §G, R8; 02 §4 B; 01 §5 (D4 controller parity [P]) | [convergent ×2] |

### 1.2 Loot & builds

Sources: the loot study (03) primarily; 01 supplies the shelf evidence, 06 the channel, 05/07
the seams.

| # | Recommendation | Sources & rank | Convergence |
|---|---|---|---|
| B1 | **Weapons change attack behavior, not just stats** (3 weapon archetypes with distinct behavior at slice scale) — same principle as classes-by-verbs | 03 R1 (**#1 in 03**, evidence [P]); 02 §4 H (classes by exclusive verbs) | [convergent ×2] (principle level) |
| B2 | **~5 equipment slots incl. the run-relic seam** — run-scoped power carriers kept separate from persistent power | 03 R2; 05 §4 (L4 must reset cleanly) + R1 | [convergent ×2] |
| B3 | **Small + loud rolls**: 3 rarities, ≤3 affixes/item, exactly one "loud" tier with its own icon treatment (D4 Greater Affixes, 1.5× + icon [P]); deterministic hub-smith upgrades with visible range; **no gambling on the last rung** | 03 R3 (top group, [P]-backed); 01 R2 ("legible, bounded loot"); 06 §11 (corroborates the P0-5 reframe) | [convergent ×3] |
| B4 | **Codex pattern: persistent layer carries power *knowledge*, not stats** (D4 Codex of Power [P]; Hades II gated Aspects [P]) — the "options-not-stats" guardrail itself is **[U]** and explicitly depends on 05's permanent-power budget, which has no number (05 §18 Q2) | 03 R4 + §8.1; interlocks 05 §7/§18 → §6 D6/D7 here | single (03), guardrail [U] — gate before spending |
| B5 | **Drop distribution: pick-1-of-3 offers after encounters**, depth-based roll floors, bargain/vow rooms v1, rerolls as *agency valves* not sinks | 03 R5; pairs with 04 R1 reward telegraphs (**#1 in 04**) | [convergent ×2] (as a reward-surface system) |
| B6 | **Loot ownership: per-player instanced default**, contribution-weighted keyed drops when co-op ships (D4 Pit payer-100%/party-50% precedent [P]); **no trading at launch or in plan** (D3 director marketplace "really hurt" [3P]) | 03 R5/R6 (R6 CR5 in 03's rubric); 01 §10 (P2 instanced confirmed-weak, trading P3); 07 §9.2 (ownership flags make either rule a data choice); 05 §16 (UNVERIFIED → proposal) | [convergent ×4] on the default; fairness rule open (00 T8) |
| B7 | **Inventory legibility kit, not filters**: comparison tooltip with roll %, inline trigger text, "fits your build" tag; compare-while-shopping everywhere an item decision happens | 03 R7; 06 R10 | [convergent ×2] |
| B8 | **Loot labels as a data-driven, filter-capable *channel* from day 1** — the filter *UI* may ship late, the channel may not (D4's loot filter is the poster child of expensive-late; its guarantee landed only late 2026 [P], 06 §E) | 06 R9 (#1-group evidence strength in 06); 03 R7's affix legibility rides this channel | [convergent ×2] |
| B9 | **Reward events carry attribution fields from solo day 1** (`contributorIds`/`payerId`, trivially populated for one player — invisible to solo players, this *is* P0-8's co-op-awareness) | 03 §8.1; 02 R10 (#1 in 02); 07 §9.3 | [convergent ×3] |

### 1.3 Runs & world generation

Sources: the runs study (04) primarily; 07 supplies the generation mechanics, 01 the
audience-band evidence.

| # | Recommendation | Sources & rank | Convergence |
|---|---|---|---|
| W1 | **Authored room templates assembled by a constrained generator**; a per-biome *concept graph* with variance budgets; fixed frame positions (entry/shop/treasure/recovery/boss). Pure free-form procgen is the program's one formally **rejected** hypothesis (04 §7 R9) | 04 §1 finding 1 (4 titles), R2 (**#2 in 04**), §9.3(5); 07 §9.4 two-level seeded generation; pack 08 M3 | [convergent ×3] (04, 07, pack 08) |
| W2 | **Route choice in-world: door/exit reward telegraphs** as the decision surface (Hades laurel discipline [3P]); cap MVP reward types at ~6, each with an icon spec; **no map screen at MVP** (optional read-only map later) | 04 §1 finding 3, R1 (**#1 in 04**), §9.2/§9.3(4); 06 §A (minimal-HUD philosophy); 04 §9.1 note (the reward-type taxonomy is a shared artifact — one owner doc, per AGENTS.md §1) | [convergent ×2] |
| W3 | **Fixed pacing anchors + probability governor kept INVISIBLE**: boss at fixed room count, treasure ≈midpoint, guaranteed rest pre-boss, self-correcting event weights (Spire resolves Unknown only on entry [3P]); governor is core data, never announced | 04 §4.1/§4.2, R3 (#3 in 04), §9.2; 05 §8 (same trust principle: tiers never cut faucets) | [convergent ×2] |
| W4 | **Classic win/lose**: victory = kill the run's boss; death = run over → hub, meta currency banked; run-power vs persistent currencies separated in data from day 1 | 04 §1 finding 6, R4 (#4 in 04, MVP bundle); 05 §4 (L1–L3 vs L4) + R1; 07 §9.5 store split | [convergent ×3] |
| W5 | **MVP run size = the pack-08 slice**: 1 biome, 8–12 room templates (2–3 spawn/reward variants each), 4–6 enemy archetypes, 1–2 elites, 1 boss (~room 12), 3–5 events, ~6 reward types | 04 §8 + §9.2 (template-pool sameness mitigation); pack 08 slice table (binding); 01 §7 R2 | [convergent ×3] |
| W6 | **Run length stays an owner decision with a measurement plan** — the studies' bands disagree (00 T4): 04 §1 "15–25 min solo MVP, 40 ceiling" vs its own §9.3(2) "12–20 min" vs 01 §7 R2 "20–35 min" (no source sets it, 01 §12.2) vs 06 R7 "≤ ~30 min" with first death "~10–12 min" **[U]**. Closure: drop-off telemetry at room 6 + boss; adjust zone count, not room padding | 04 §1/§9.3(2); 01 §7/§12.2; 06 §F/R7 | **tension** → 00 T4, §6 D5/D12 |
| W7 | **Extraction: data-ready only at MVP** (two-bank split + partial-payout rule hooks), then a 2-week spike **gated on a bail-rate band set before building**; ship only if bail-rate stays inside the designed band (DRG pays 25% even on failed missions [3P] — the balance lesson is real) | 04 R8 (#8 in 04), §9.2 risk row, §9.3(3) | single (04) |
| W8 | **Seeding conventions: two-level seeded generation** (room-graph walk, then per-room interior — interiors reroll without layout change); shareable seeds with a version-scoped seed space (Isaac conventions [3P]: same seed ⇒ same items only at identical version; alphabet excludes ambiguous glyphs; dailies fixed-seed, no trophies [3P]) | 07 §4.3/§9.4; 04 R2/R3 (assembly consumes seeds); [U] labels on the version-scoped-space synthesis | [convergent ×2] |

### 1.4 Progression & economy

Sources: the progression study (05) primarily; 01 supplies the market-caution evidence, 07 the
store mechanics, 03 the codex interlock.

| # | Recommendation | Sources & rank | Convergence |
|---|---|---|---|
| P1 | **Five-layer persistence spine**: L1 content unlocks / L2 bounded permanent power / L3 hub+narrative / L4 run-scoped (resets) / L5 player skill; the L4 reset flag enforced by sim tests | 05 R1 (**#1 in 05**, top of its own ranking); 07 §9.5 (run/bank stores implement the L1–L3 vs L4 split physically) | [convergent ×2] |
| P2 | **Currency discipline: one job + one named faucet each**, one-sentence tooltip test; budget ceiling "3 persistent + 2 run-scoped"; MVP ships **2 persistent (Essence, Tokens) + 2 run-scoped (Gold, Build Fuel)**; Favor graduates in at the co-op milestone only if narrative sinks exist | 05 §5, R2 (#1 group in 05, 27/30), §18 Q1/Q4 (open — see D6) | single (05); count is an owner call |
| P3 | **Bounded permanent power (L2)**: rank caps + a total-power budget fraction so run-based power stays decisive; "approachable early, steep later"; the *fraction itself has no value anywhere* — 05 §18 Q2 flags the rulebook gap (AGENTS.md §8), closure = bot-sweep of T1/T2 clear rates vs L2 rank | 05 §7, R5; 01 §10 P0-7 ("keep permanent power small — confirmed with caution"); 05 §4 "Bounded is load-bearing" (Hades quote [S1]; Hades II re-tuned upgrade costs at 1.0 [S4] as walk-back caution) | [convergent ×2] on principle; number open (D6) |
| P4 | **Per-player ledgers in the save schema day 1** (C4 ownership split): low solo value by design, bought for co-op reversibility — "the schema is being cut in this milestone anyway" (05 §12 on its own R8) | 05 R8 + §9 C4; 07 §9.5; 03 §8.1 (reward-event fields are its ledger inputs) | [convergent ×3] |
| P5 | **Hub = 3 services + a House-Rules board at MVP**, fiction-tied (the Hades "room of trophies" pattern [01 §5.11 positive-theme 2]); no hub-mini-game scope | 05 §6, R6; 01 R3 | [convergent ×2] |
| P6 | **Unlocks milestone-shaped, not drop-shaped** (≈6–10 visible unlocks at MVP ≈ 8–12 h, 05 §7 with its own ⚠ estimate flag); systems arrive opt-in — forced complexity has review-bombed bigger games (Last Epoch waves, 01 §5) | 05 R7; 01 §5 + §10 (Last Epoch opt-in lesson; note: 01 leaves the bomb-wave causes unverified) | [convergent ×2] |
| P7 | **Difficulty = a mechanics ladder, never a stat treadmill**: T1 modifier dial → T2 ≥2 new mechanics + assist floor → T3 rules changes → T4 named relentless (post-MVP); **tiers never cut faucet rates** | 05 §8, R4 (#1 group, 26/30; 4-title cross-read [S6–S10]); 04 §7 R7 (rule-dial ladder, post-MVP); 01 R7 + §10 P1 tiers confirmed | [convergent ×3] |
| P8 | **Run summary = four deposits** (build, key choices, rewards, cause-of-death) + a 3-death playtest measuring the pack-08 success criterion ("Failure creates motivation to try again.") verbatim as a test | 05 §10, R3 (26/30); 06 §C, R2 (**#2 in 06**) | [convergent ×2] |
| P9 | **Seasons / live-ops are off the table by default** — market (01 §8: "not on the expansion list by default") and progression (05 §13) rule them out independently; a 2-year action-roguelite cadence fits a small team, a season cadence does not | 01 §7 R9/§8; 05 §13 | [convergent ×2] |
| P10 | **Death-loss strictness stays open** — lean: pure inheritance at MVP (everything earned in-run converts or converts to the run-bank share), insurance-style mechanics only later; closure = the 3-death playtest's emotional read | 05 §18 Q5 | single (05); owner row (§6 D6) |

### 1.5 UX & accessibility

Sources: the UX study (06) primarily; 02 contributes the in-combat toggles, the pack's lane-6
brief (`pack/research-agents/agent-6-player-experience-ux.md`) the accessibility-checklist ask.

| # | Recommendation | Sources & rank | Convergence |
|---|---|---|---|
| U1 | **Pause semantics decided day 1 as core-timer rules, not a presentation toggle**: solo ships menu-freeze + full timer stop; the co-op lockout rule is **specified but unbuilt**; telegraph timers live on the seeded tick so pause behavior is uniform. **Pause policy has no pack-09 row — 06 R5 recommends adding one** (§6 D8). Genre evidence: Dead Cells has a pause menu (06 §13 corrects the premise); Hades II auto-pauses near Charon with in-run pause behind an unlockable; Ravenswatch added multiplayer pause 2026-05-27 as a "highly requested" feature with abuse caps [P] | 06 §D, R5; 02 §9.1 (the seam 02 explicitly hands to an engine ruling — this is that seam) | [convergent ×2] that it must be decided; rule content is owner-side |
| U2 | **Assist dial at launch** as opt-in additive resilience (never a score), one control on the main screen; complements 02's per-device aim-assist data | 06 §D, R6; 02 §4 B | [convergent ×2] |
| U3 | **Onboarding through the hint channel, no tutorial walls**: first full run-loop ≤ ~30 min (first death ≈10–12 min **[U]** — treat as a playtest target, not a fact) | 06 §F, R7 | single (06) |
| U4 | **Accessibility checklist as a feature-review gate**; settings-as-data with a regression suite (every setting = one simulated input pair, not a manual pass); aim-assist defaults documented per device; photosensitivity defaults safe | 06 §H, R12; 02 R4 (juice toggles as day-1 data); the lane-6 brief asks for an "Accessibility checklist" and "Which controls should be remappable?" (no pack file sets day-1 accessibility requirements) | [convergent ×2] |
| U5 | **Co-op reservation sextet behind the view-model seam** (§I3): player-slot index + per-slot color, per-target nameplate anchor slots, loot-ownership tags, interruptible interact states (revives), per-player results rows, the pause spec — "all six are data/view-model decisions: cheap now, invasive later" | 06 §I, R11; 07 §9.2/§9.3 (the core-side fields they bind to) | [convergent ×2] |
| U6 | **Death→hub→re-run ≤ ~2 min** (screen chain budget) | 06 §C, R2 | single (06), [U]-flavored target |
| U7 | **Console posture post-MVP** (Deck is "likely a day-one store product" for the shelf; no pack file sets a platform — pack 09 §6 keeps "Target engine and platforms?" open): full rebinding + glyph selector + dash-to-cursor arrive with the input abstraction | 06 §E/§G, R8; 07 §4.1 (platform columns; the platform decision gates the engine-language choice, not vice versa [U]) | [convergent ×2] (sequencing) |

### 1.6 Architecture & engine

Sources: the architecture study (07) primarily; 02/05/06/03 each require pieces of it — this
theme is the program's densest convergence (00 C1/C2/C3).

| # | Recommendation | Sources & rank | Convergence |
|---|---|---|---|
| E1 | **Sim/event split with a semantic event vocabulary as the only outward language** — damage events carry attribution `(sourcePlayer, sourceAbility, damageClass)`; nothing downstream re-derives causation | 07 §9.1/§9.3, §11 item 3; 02 R10 (**#1 in 02**); 06 §7.4; 05 C4 (ledgers consume events) | [convergent ×4] |
| E2 | **Entity ownership + stable IDs from day 1**: `owner_slot` on entities from the first spawn ("literally the replicated concept in both engine stacks" [P]); stable string content IDs in all persisted/replicated data | 07 §9.2, §11 items 4–5; 03 §8.1 (`payerId`/`contributorIds`); 06 R11 | [convergent ×3] |
| E3 | **Deterministic core from tick 1**: fixed-tick sim, input queue, no clock reads, seeded *named* RNG streams (separate streams so one system's draws can't shift another's); golden-replay harness (seed + content version + ordered inputs → headless run → final-state hash) wired as a CI gate from M1 — "the genre's cheapest QA forever, and ghost/replay infrastructure falls out for free" | 07 §9.1, §11 items 1–2, 8 (+ §6.1 criterion 1); AGENTS.md §4 (the host rule this implements); Isaac conventions [3P] (07 §4.3) | [convergent ×2] (07 + the repo rulebook) |
| E4 | **Two save stores with versions from the first file written**: run store (snapshot/restore, disposable) vs bank store (permanent); `{schema_version, content_version}` in both; atomic write (temp+rename) for the bank; pure `v(n)→v(n+1)` migrations with golden tests; engine-bundled SQLite must be pinned or replaced (WAL index-reset corruption: found and fixed 2026-03-03, likely present 3.7.0 (2010-07-21) through 3.51.2 (2026-01-09), fixed in 3.51.3 (2026-03-13), reproducer published 2026-08-24 [P sqlite.org/wal.html, accessed 2026-11-09, 07 §4.4]); cloud-conflict policy decided **before** Steam Cloud (smallest reversible: bank-only sync, keep-both on conflict — Ravenswatch's support-page guidance for when "the local save and Steam Cloud save disagree" [P via 07 §4.4] as the caution) | 07 §4.4/§9.5, §11 items 7, 9; 05 §9 C4 + R8; 04 §7 R4 (the two-bank economy maps onto it) | [convergent ×3] |
| E5 | **Registries + load-time validation**: data-driven content behind registries; a content item = one file + one entry, no `switch` on content kind outside its registry (AGENTS.md §3); validation at load names file/field/rule ID; run/boundary lint rules from day 1 (07 §6.1 criterion 4) | 07 §4.5, §11 item 6; 02 §4 I (status registry, attribution tuple — marked rule-derived); 04 §9.1 (template-tag vocabulary + reward taxonomy are shared artifacts needing one owner each, AGENTS.md §1) | [convergent ×3] |
| E6 | **Path queries behind one interface from day 1** — navigation is the engine layer most likely to be replaced; stress 150–300 chasers early (the concrete number both spike candidates must pass) | 07 §4.6/§9.8, §11 item 10 | single (07) |
| E7 | **Co-op posture: authoritative listen-server + client prediction** (one candidate for the M5 spike); lockstep and rollback **deferred, not forbidden**; **no dedicated-server promises** — nothing shipped in this genre has one (Ravenswatch is host-model [P]; DRG runs P2P without dedicated servers [3P]; Godot docs: server is source of truth [P via-repo]) | 07 §4.2/§9.6, §7 "what this document recommends", §11 deferred list | single (07); evidence-backed |
| E8 | **Engine: run the one-week parallel spike (Godot vs Unity), decide on measured feel** — the ranking in 07 §7 (1 Godot 4.7-series, 2 Unity 6000.x, 3 custom TypeScript "the identity play", 4 Unreal 5.8 "last for this project") is the **spike's posture, not a decision**; pack 09 §6 keeps the engine open until the spike's numbers land. Godot's MIT removes the commercial-risk surface; Unity's license is trivially fine below US$200k revenue (US$2,200/seat/yr Pro cliff [P]) so it is a *trust/long-horizon* argument there, not a fee argument; UE5 is out on DX12-min hardware floor + 5% gross-royalty surface; C# is off the table only if web distribution becomes a requirement | 07 §7 (engine ranking: #1 Godot as spike primary), §4.1, §12 (spike spec: §9.8 steps 1–4, 1 room + 1 enemy archetype + 150-chaser nav stress, scored against the §6.2 rubric re-scored up front — "re-scored consolidation judgment, not measurement") | single (07) by design — 07 is the engine lane; owner authorizes the spike (§6 D10) |
| E9 | **Performance: plan the frame around VFX overdraw, pathfinding churn and GC spikes** — entity counts (hundreds of actors) are *not* the binding constraint in mainstream engines (07 §4.6; Godot 2D-under-3D is a supported pattern with an official DOD-for-large-populations answer [P]) | 07 §4.1/§4.6 | single (07) |
| E10 | **Explicitly deferred because the architecture makes them cheap later**: networking on the wire, cross-machine bit-level determinism, rollback machinery (GGPO exists MIT-licensed [P] — deferral is not prohibition), dedicated servers, interpolation libraries, host migration, matchmaking, anti-cheat, console certification, mod tooling, cloud sync at M5 | 07 §11 "Deliberately deferred" list; pack 08 M5 "Do not build full matchmaking or social systems yet." (covers matchmaking only; the rest is 07's) | [convergent ×2] (07 + pack 08) on matchmaking; single (07) for the rest |

---

## 2. The merged day-1 list — cheap now, expensive later

Deduplicated merge of the studies' own day-1 lists: 07 §11 items 1–10 (its verified core),
04 R4 (economy split), 05 R1/R8 (layers + ledgers), 06 R1/R8/R9/R11/R12 (presentation
channels + reservations), 02 R10 + §8.1 ("fields at MVP with zero content cost"), 03 §8.1
(reward-event fields). Where two studies describe one decision, they are merged into one row
with all sources kept. The spine is 07 §11; the rest attach to it. All of these are *data,
schema or seam* decisions with zero content cost at solo time — none of them requires
networking, accounts or co-op to exist.

| # | Day-1 decision | Cheap now because | Expensive later because | Sources |
|---|---|---|---|---|
| 1 | Fixed-tick sim core with an input queue; **no clock reads, no unseeded randomness, no iteration-order outcomes** inside it | It is the shape the sim is written in from the first line | Retrofit = a rewrite, not a refactor (AGENTS.md §4 is the same rule the repo already enforces) | 07 §11-1; AGENTS.md §4 |
| 2 | Seeded, **named** RNG streams (separate stream per consumer) | Constructor parameter, one interface | Any "add determinism later" touches every draw site | 07 §11-2, §4.3 |
| 3 | Sim/event split: **semantic events are the only outward vocabulary**; damage events carry `(sourcePlayer, sourceAbility, damageClass)` | The first damage event is written once either way | Attribution after systems exist is the named rewrite risk — "the co-op spike will invent ad-hoc attribution" (02 §9.1); presentation retrofits become the Hades II number-patch treadmill (06 §B1 [P]) | 07 §11-3; 02 R10 (#1 in 02); 05 C4; 06 R1; 03 §8.1 |
| 4 | **`owner_slot` on every entity from the first spawn** + pickup-visibility flags for loot | One field; it is literally the replicated concept in both spike-candidate engines [P] | Every co-op rule (instancing, keyed drops, nameplates, results rows) reads it; absence forces an entity-identity migration | 07 §11-4, §9.2; 06 R11; 03 R6 |
| 5 | **Stable string content IDs** in all persisted and replicated data (never array indices or object addresses) | Naming discipline while content is small | Save files and replays reference unstable IDs; every content reorder silently corrupts old saves/replays | 07 §11-5 |
| 6 | Registries + load-time validation for every content kind (damage classes, statuses, room tags, reward types); **one owning doc per shared vocabulary** | One file + one registry entry per item (AGENTS.md §3); validation names file/field/rule at load | `switch`-chains on content kind scattered in systems; two docs defining the same registry twice (AGENTS.md §1 duplicate-definition defect) | 07 §11-6; 02 §4 I; 04 §9.1; AGENTS.md §1/§3 |
| 7 | **Two-store save split (run vs bank) + `{schema_version, content_version}` from the first file written**; pure `v(n)→v(n+1)` migration path with golden tests | The split mirrors how the game already thinks (run resets, bank persists) | Single-file saves cannot be split later without writing a migration for a format that never had versions; 05 R8: "the schema is being cut in this milestone anyway" | 07 §11-7, §9.5; 04 R4; 05 R1/R8 |
| 8 | **Per-player ledger shapes** in the bank store (personal share floors/caps live as data; 60%/100% are 05's placeholders pending sim) | Empty singleton set = solo behavior is a special case of the plural shape | Co-op retrofit invents ledger semantics under spike time-pressure | 05 C4/R8; 07 §9.5; 03 §8.1 |
| 9 | Golden-replay harness (seed + content version + ordered inputs → headless run → final-state hash) as a **CI gate from M1** | Same machinery as the determinism test; the sim is already headless-safe | Without it, every later feature ships without a regression net for determinism; ghosts/replays get built against the wrong assumptions | 07 §11-8, §6.1-1 |
| 10 | Atomic writes (temp+rename) for the bank store; **pinned or replaced SQLite** (the WAL-reset bug: likely present 3.7.0 (2010-07-21) through 3.51.2 (2026-01-09), fixed in 3.51.3, backports 3.44.6 and 3.50.7 [P sqlite.org/wal.html, accessed 2026-11-09]) | One write path while there is one write path | Save corruption users can reproduce is the most expensive bug class a roguelite can ship (07 §4.4 hazard catalog + the Ravenswatch cloud-save conflict guidance [P]) | 07 §11-9, §4.4 |
| 11 | Path/navigation queries behind **one interface** | Single choke point exists at first nav call | Nav is the layer most likely to be engine-replaced (07 §4.6); call sites scattered = multi-week port | 07 §11-10 |
| 12 | **Damage-number pipeline as staged channels** (self / environment / DoT / teammate) with one clutter cap + toggle set, and **loot labels as a filter-capable data channel** | Channel split exists at first number rendered; labels ride the affix data being authored anyway | 06 §7.4: retrofit = Hades II's multi-year number-patch trail [P]; D4's loot guarantee landed late 2026 [P]; 06 §A1: a retrofit collapses all numbers into "one channel that has to be re-partitioned" | 06 R1/R9, §7.4; 03 R7 |
| 13 | **Input abstraction: actions-not-keys single map** + assist values as per-attack/per-device data; juice toggles + telegraph intensity as settings-as-data with regression tests | The prototype consumes the map from day 1; per-attack snap fields ride attack data | Rebinding-after-the-fact touches every bind site; device-polarized complaints arrive before settings exist (06 §G [P] evidence) | 06 R8/R12; 02 R4, §4 B |
| 14 | **Pause/timer semantics rule written once** (solo menu-freeze + timer stop ships; co-op lockout spec written, unbuilt) | One rulebook entry; the seeded tick already makes timers uniform | Retro-fixed pause behavior changes gameplay outcomes retroactively (telegraph timers, 06 §D); the hit-stop seam (02 §9.1) stays undefined | 06 R5/§D; 02 §4 D/§9.1 |
| 15 | **The co-op reservation sextet** (slot index+color, nameplate anchors, loot-ownership tags, interruptible interact states, per-player results rows, pause spec) behind the view-model seam | Six fields/enum tags in data the solo game already produces | 06 §I3: "cheap now, invasive later" — each becomes a UI-architecture change per surface when co-op arrives | 06 R11; 07 §9.2/§9.3 |

**Deliberately NOT on this list** (cheap later, per 07 §11; pack 08 M5 excludes matchmaking and
social systems): the wire itself,
cross-machine determinism, rollback, dedicated servers, interpolation, host migration,
matchmaking, anti-cheat, console certification, mod tooling, cloud sync.

---

## 3. Milestone roadmap

Anchored to the pack-08 spine (M1 combat feel → M2 build/reward loop → M3 complete dungeon
run → M4 hybrid progression → M5 co-op feasibility spike → M6 co-op production). Scope
ceiling held verbatim from pack 05 §3: co-op must not inflate the first milestone; solo
shortcuts must not make co-op prohibitively expensive — §2's day-1 list is exactly that
truce. Vertical-slice quantities below are pack-08's binding table; the studies add *how*,
never new totals. Pack 08 gives its milestones no gates of their own; each heading below quotes
the pack-08 "Success criteria" line this file maps to that milestone (the mapping is this
file's, not the pack's).

### M0 — engine authorization spike (pre-M1; ~1 week; owner authorization = D10)

- **Scope in:** the one-week parallel Godot-vs-Unity spike (07 §12): both engines build the
  same skeleton (07 §9.8 steps 1–4) — one room, one enemy archetype, fixed-tick sim shell —
  plus the 150-chaser navigation stress; scored against 07 §6.2's rubric re-scored **up
  front** (that re-score is "re-scored consolidation judgment, not measurement").
- **Scope out:** content, art, third engine, the custom-TS identity play (only reopened if
  web distribution becomes a design requirement, 07 §7 rank 3).
- **Exit criterion:** a written comparison with measured feel; engine decision then goes to
  the owner (pack 09 §6 stays open until this data exists — this file picks no winner).
- **Feeding docs:** 07 §12 (spec), §4.1 (constraints), §6.2 (rubric), §9.8 (skeleton).

### M1 — combat feel (pack-08 criterion: "Combat feels responsive and readable.")

- **Scope in:** the pack-08 slice's combat half — movement + camera prototype, hybrid attack
  model (1 basic + 4 actives + dodge), 3-phase attack authoring + hit-reaction ladder,
  day-1 list items 1–5, 9, 12–14 (sim/event/owner_slot/IDs/replay/damage numbers/input/pause
  rule), juice toggles, damage-number channels, telegraph style guide applied from the first
  enemy.
- **Scope out:** loot depth, second class, run structure beyond a corridor, anything
  co-op-shaped beyond fields (item 4/15 fields exist; nothing reads two players).
- **Exit criteria:** 02 §8.2 tests T-frame, T-def and the T1 snap-window test pass **before**
  content-costly T-read/T-build are attempted (02's ordering rule); the camera decision
  (D1) is made — T-read depends on it (02 §9.1).
- **Feeding docs:** 02 §4 A–J/§8.1–8.2; 06 §A–D/§G; 07 §9.1/§9.8/§11; pack 08 M1.

### M2 — build & reward loop (pack-08 criterion: "Players can explain their build identity.")

- **Scope in:** 3 weapon archetypes with behavior change (B1), 5 slots incl. relic seam,
  3 rarities / ≤3 affixes / one loud tier, deterministic hub-smith upgrade + one reroll
  valve, pick-1-of-3 offers, MVP content seed = **8 of 03's 16 item concepts + 5 of its 10
  synergies** (03 §8.1, owner ratifies via D7), compare tooltip + loot-label channel, run
  currencies (Gold + Build Fuel) as data, attribution fields live on every reward event.
- **Scope out:** trading, filter UI, deep crafting, codex *implementation* (pattern agreed,
  gated on D6's L2 number), persistent-power unlocks (M4).
- **Exit criteria:** T-purpose + T-build (02 §8.2) pass; 01 §8's MVP acceptance question
  applied: "**is one 25-minute run worth repeating tomorrow?**" — asked at the internal
  build, answered with playtest retention, not vibes.
- **Feeding docs:** 03 §4/§7/§8.1; 01 §7–§8; 05 §5 (run half); 02 §8.1; pack 08 M2.

### M3 — complete dungeon run (pack-08 criterion: "Procedural room sequences feel authored rather than arbitrary.")

- **Scope in:** biome 1 — 8–12 authored templates + variants, per-biome concept graph +
  assembler (two-level seeded), door/exit telegraphs, pacing anchors + invisible governor,
  area-budget spawn system (camera constants set here, 04 §9.1), 4–6 enemies, 1–2 elites,
  boss at ~room 12 + arena, 3–5 events, run store snapshot/restore (day-1 item 7 goes live),
  run summary v1 (four deposits), onboarding hint-channel pass.
- **Scope out:** map screen, multi-zone chains, extraction (hooks only), difficulty ladder
  beyond T1 stubs.
- **Exit criteria:** 04 §9.3 closures attempted — players can state their last route choice
  and why (W2); playtesters describe the layout as "authored-feeling," not "random soup"
  (W1); first death lands near the 10–12 min target **[U]** (06 §F); bail/drop-off telemetry
  read at room 6 + boss feeds D5/D12. The crash-during-run rule (resume-from-room vs
  lose-run, 07 §12 **[U]**) is an owner call made at this milestone.
- **Feeding docs:** 04 §4/§7/§8/§9.3; 06 §C/§F; 05 §10 (summary); 07 §9.4/§9.5; pack 08 M3.

### M4 — hybrid progression (pack-08 criterion: "Failure creates motivation to try again.")

- **Scope in:** five-layer spine live (P1), Essence + Tokens with one named faucet each,
  L2 permanent-power upgrades **within the owner's D6 budget number**, ~6–10
  milestone-shaped unlocks, hub 3 services + House-Rules board, difficulty T1–T2 + assist
  dial, save migration golden tests running, 05's economy-sim fixture (its D6/T5 closure
  instrument) built, the 3-death playtest executed as the milestone's named test.
- **Scope out:** Favor, seasons, NG+, endgame modes, third currency in practice.
- **Exit criteria:** 05 §10's 3-death playtest passes with the pack-08 wording as the
  measured question; bot-sweep of T1/T2 clear rates vs L2 rank bounds D6's number.
- **Feeding docs:** 05 §4–§8/§10/§12/§18; 01 §10 P0-7; 07 §9.5; pack 08 M4.

### M5 — co-op feasibility spike (~2 weeks on the M4 build; pack 08 M5: "Do not build full matchmaking or social systems yet.")

- **Scope in:** the spike itself (07 §9.7): week 1 = host + 1 client, one room, one enemy
  wave — intent RPCs into the sim core, spawn/despawn replication, per-entity ownership,
  own-pawn prediction + remote interpolation, damage credit via the semantic events (all
  day-1 items 2–4 now exercised); plus the loot-rule demo flags (instanced vs last-hit,
  T8), party-shared DR live test (02 R5/T6), the sextet fields validated (06 R11), and the
  per-seat courtesy audit items **decided in writing** (pause, drop-in/out, revive, shop
  access — 03 §8.2, Ravenswatch's pause-patch trail [P] as the lesson).
- **Scope out:** matchmaking, public lobbies, dedicated servers, rollback, co-op content,
  console certification — everything in 07 §11's deferred list stays deferred.
- **Gate before starting (01 §8):** solo retention evidence from M1–M4 exists; co-op is
  gated on it, and local-2P-first remains on the table as "smaller, not decided."
- **Exit criteria (the spike's deliverable = the owner's decision pack):** RTT/bandwidth
  feel table, rejoin/disconnect behavior spec (05 C6: freeze banked share at last
  checkpoint), loot-rule demo verdict, engine-adapter answer (07 §12) — closing pack-09 §5
  rows it can close and converting the rest into owner decisions, not code.
- **Feeding docs:** 07 §9.6/§9.7/§12; 02 §8.1; 05 §9 C1–C6; 06 §I; 03 §8.2; 01 §8; pack 08 M5.

### M6 — co-op production (only if M5 says go)

- **Scope in:** whatever the spike authorizes — party cap ≤4 as the evidence anchor (02
  §10 item 9 [P]); C1–C6 economy rules activated over the existing ledgers; the 2-player
  test from pack 08 ("A two-player test remains readable and creates meaningful cooperation."); 2p/4p
  mechanical enemy variants ("reward without require").
- **Scope out:** cross-play, host migration, anti-cheat, online accounts — added only as
  spike-forced, each its own owner row.
- **Exit criteria:** pack-08 "Solo play is balanced and complete." and the two-player criterion
  above still hold + the courtesy audit signed per 06 §I. (Pack 08 M6 itself sets only an entry
  condition: "Proceed only after the solo loop is validated and the technical spike supports the
  intended scope.")
- **Feeding docs:** 07 §8; 05 §9; 06 §I; 02 §4 J; 01 §8.

### Post-M6 backlog (sequenced, not scheduled)

2nd–3rd class verb kits (02 §4 H); Favor graduation if narrative sinks justify it (05 §18
Q1/Q4); opt-in risk zones + named relentless (05 R9); extraction 2-week spike gated on the
D12 bail-rate band (04 R8/§9.3(3)); optional read-only map screen (04 §9.3(4)); console/Deck
posture (06 R8); mod tooling re-examination (07 §11 deferred).

---

## 4. GDD outline — with the section each study feeds

The Game Design Document, once the owner closes pack 09, assembles from these raw materials.
Section list annotated by supplying doc (§ = that doc's section).

| GDD section | Raw material |
|---|---|
| 1. Vision, pillars, shelf position | pack 08 spine; 01 §1–§2, §6 (matrix: the empty quadrant = Hades-class storytelling + legible loot + short runs + small-party co-op), §12.6 (shelf question → D1) |
| 2. Player fantasy & presentation | pack 09 §1 (open → D1); 01 §5.11 (stylized read across the shelf [directional]); 06 §A (readability-first UI posture) |
| 3. Combat system | 02 §4 B–J (model, timeline, reactions, CC, status), §8.2 (test criteria); 06 §B (damage feedback), §D (pause); 07 §9.3 (event shapes) |
| 4. Characters & classes | 02 §4 G–H (verbs, kits, active counts); pack 08 slice table (binding quantities); 05 L2/L4 split (what is permanent) |
| 5. Enemies, elites & encounter language | 02 §4 F/J; 04 §4.6–§4.8 (spawn, telegraph, scaling); 06 §B3 (telegraph style guide) |
| 6. Loot, items & builds | 03 §4, §7 (R1–R8), §8.1 (MVP seed); 05 §4 L4; 01 §10 P0-5 (legible bounded loot) |
| 7. Runs, rooms & world | 04 §4 (all), §7, §9.3 (leans + closure plans); 07 §9.4 (seeded assembly); pack 08 slice |
| 8. Progression & economy | 05 §4 (five layers), §5 (currencies), §6 (hub), §12; 03 §8.1 (codex pattern); 01 §10 P0-7 |
| 9. Difficulty, assists & accessibility | 05 §8 (ladder); 06 §D/§F/§H (assists, onboarding, gate); lane-6 brief's accessibility-checklist ask (`pack/research-agents/agent-6-player-experience-ux.md`) |
| 10. UI/UX & session flow | 06 §A–C, §G (HUD, summaries, input); 05 §10 (run summary deposits); 02 §4 D (in-world readability) |
| 11. Co-op design (post-spike) | 05 §9 C1–C6; 02 §4 J; 06 §I; 07 §9.6–§9.7; pack 09 §5 (open rows) |
| 12. Technical architecture | 07 §9 (all deliverables), §11 (day-1 list); engine section = M0 spike output (07 §12); AGENTS.md §3–§4 as binding engineering rules for the new project's own charter |
| 13. Content pipeline & registries | 07 §4.5/§11-6; 02 §4 I (status registry shape); 04 §9.1 (shared-vocabulary ownership); 03 §4 (content authoring samples) |
| 14. Milestones & acceptance gates | §3 of this file; pack 08 criteria verbatim; 02 §8.2; 04 §9.3; 05 §10; 01 §8 |
| 15. Open-decisions register | §5 of this file + pack 09 (until closed, every number here stays a lean with a closure instrument) |

---

## 5. Owner decisions needed — the register

Every pack-09 open decision stays **open** here, with the studies' leans and the experiment
that would close it — full §1–§6 coverage: §1 → D1–D2; §2 → D3–D4; §3 → D5 (+D12 for the
telemetry bands); §4 → D6–D7 (+D13) — pack 09's "Which equipment is persistent versus
run-only?" is carried by D6's five-layer spine (05 §4: the weapon pool persists as L1, run
power fully resets as L4), and "Are classes unlocked through milestones or available from
the start?" by D6's unlock-pacing material (05 §7, esp. Fact 7.1 and its pacing plan);
§5 → D9, which carries both the online-vs-local-first
bullet and the drop-in/drop-out bullet; §6 → D10–D11 (engine, platforms), D15 (team size and
content-authoring capacity), D16 (production budget), D17 (total game length — the run-duration
half lives in D5/D12), D18 (online-infrastructure availability; the "required" half is scoped at
§1.6 E7) — plus the five new rows the studies generated that pack 09 does not yet have (marked
**NEW**: D7, D8, D10, D12, D14). This file decides nothing; D-numbers are anchors for the other docs.

### D1 — Presentation shelf (pack 09 §1) — OPEN
2.5D-vs-3D, camera angle/zoom/occlusion rules; plus the style shelf: stylized (Hades-adjacent,
the shelf's dominant read, 01 §5.11) vs gritty. The market study leans stylized *directionally*
— its own assumption label **A5** — because readability at iso scale and the co-op camera
both punish clutter (01 §12.6). Camera numbers gate 02's T-read test (02 §9.1), so this is the
first domino on the combat-criteria path.

### D2 — Launch input devices (pack 09 §1) — OPEN, but nearly forced
Both devices at launch is table stakes on this shelf (02 §4 B: mouse and KB players each
punish the other's assist profile [S]; D4's controller-parity patch history [P]; 06 §G).
Leans: keyboard+mouse and gamepad both supported day 1; mouse gets soft-lock aim, stick gets
gentler snap; no cross-device parity marketing claims.

### D3 — Combat model forks (pack 09 §2) — OPEN, prototype-closable
Targeted vs directional vs hybrid: **lean hybrid, directional default** (02 §4 C — pure
directional is riskiest where friendlies matter), closes at T1. Universal defense: **lean one
free dodge first, not parry** (02 R3; negative evidence: no shipped comparator), closes at
T-def. Resource: **lean cooldown-primary**, closes at T4 (02 §4 G). Active count: lean **4** at
MVP (bottom of pack-08 range; 02 §7's "no >6 buttons" gate). All four have dated tests in 02
§8.2 — the owner picks after data, not before.

### D4 — Crowd-control amount + hard-CC seconds cap **N** (pack 09 §2 has the "How much crowd control is acceptable?"
row; the cap itself is a **rulebook gap**) — OPEN
CC stacking is the program's only negatively-evidenced failure mode (02 §4 J, [3P] anecdote);
the hard-cap value **N has no home** — 02 §10 item 5: "**Rulebook gap (§1): N needs a rule ID
when the combat prototype needs a value; stop-and-ask then.**" Closure: T-def with scripted
2p/4p agents (02 §8.2) + the CC-arms-race risk row (02 §9.2, High/High). The DR shape choice
(party-shared vs per-player) rides the same test (00 T6).

### D5 — Dungeon structure (pack 09 §3) — OPEN, five leans pre-registered
04 §9.3 pre-registers all five with closure plans: single zone ≈12 rooms + boss at MVP
(multi-zone chains post-MVP on Hades cadence); run length (see T4 — **including 04's internal
15–25 vs 12–20 inconsistency**, to be resolved when the owner sets the band); extraction not
in MVP (data-ready; spike only after classic loop validates, bail-rate band set first); map
screen off (closure: can players state their last route and why?); room content 100% authored
(procedural = assembly order + spawn selection + reward assignment; closure: "authored-feeling"
playtest verdict). Also lands here: the **crash-during-run rule** (resume-from-room vs
lose-run) — 07 §12 marks it an owner/design call at M3 **[U]**.

### D6 — Hybrid-progression numbers (pack 09 §4) — OPEN
Five-layer spine accepted (P1); what the owner must set: **L2 total-power budget fraction** —
05 §18 Q2 verbatim: "**needs a rule ID (design has no value — AGENTS.md §8 gap, flagged)**";
closure = bot-sweep of T1/T2 clear rates vs L2 rank. **Currency count 2-vs-3 persistent** (05
§18 Q1; lean: ship 2, Favor graduates at co-op milestone if §18 Q4's ≥3 sink types exist).
**Death-loss strictness** (05 §18 Q5; lean: pure inheritance at MVP; closure = 3-death
playtest emotional read). Hub service list (05 §6, 3 + House Rules). The unlock pacing number
(05 §7) carries the study's own ⚠ flag.

### D7 — Codex guardrail + MVP content seed **NEW**
03 R4: the persistent codex grants "options, not stats" — the guardrail is **[U]** and only
becomes checkable once D6's L2 fraction exists (00 T2). Owner ratifies the MVP content seed:
**8 of 03's 16 original item concepts [U], 5 of its 10 synergies** (03 §8.1) — the concepts
are original designs, not evidence; approving them is a content decision, not a research one.

### D8 — Pause policy as core-timer semantics **NEW** (06 R5 recommends adding this pack-09
row) — OPEN
Solo: menu-freeze + full timer stop. Co-op: lockout spec written at M5, unbuilt until M6.
Genre evidence gathered at 06 §D (Dead Cells has pause; Hades II gates it behind an
incantation; Ravenswatch added multiplayer pause "highly requested" [P] with abuse caps).
Adopting this row also settles the hit-stop seam 02 §9.1 handed forward (00 T9).

### D9 — Co-op scope decisions (pack 09 §5) — OPEN, spike-closable
Party cap (lean ≤4 — the shelf's evidence anchor [P], 02 §10 item 9); loot-ownership fairness
rule (instanced default vs last-hit/payer weighting — both kept cheap by 07 §9.2's flags;
01 §12 keeps last-hit as the spike fairness flag; 00 T8); revive/down-state rules (**unverified**
per 01 §10; fields reserved, rules at the spike); shared camera vs per-player UI treatment
(06 §I sextet defines what must be decidable); mixed-unlock co-op = 05 C3 (joining never
unlock-gated; loaner kit = smallest-reversible) with 05 §18 Q3's honest caveat: "**no
primary-source evidence exists… this is design, close it in playtests, expect it to be
challenged.**" **Co-op topology — online or local, or both: OPEN** — pack-09 §5's first bullet;
the only lean any lane supplies is 01 §12 item 4 verbatim: "§8 argues for local-2P-first as
*smaller*, not as decided." **Drop-in/drop-out support: OPEN** — named so far only as an M5
written-decision item (§3's per-seat courtesy audit list); 05 C6's rejoin rule is lean material,
not a decision: "Guest disconnect mid-run: run continues, guest's banked share freezes at last
checkpoint — no all-or-nothing cliff". Closure instrument: the M5 spike (§3) delivers the decision pack.

### D10 — Engine **NEW as an actionable ask** (pack 09 §6 keeps the choice itself open)
The actionable decision is not "pick an engine" — it is **authorize the one-week Godot-vs-Unity
spike** (07 §12; M0 above). The studies' ranking (Godot #1 / Unity #2 / custom-TS #3 / UE5 #4)
is spike posture; pack 09 §6 stays open until measured feel + the 150-chaser stress + the
GDScript-vs-C# web-export answer land. This file picks no winner.

### D11 — Platforms (pack 09 §6) — OPEN
No pack file names a platform (pack 09 §6 lists "Target engine and platforms?" as open); the
decision *order* is the finding: the
platform list gates the engine-language question (C# is off the table if web distribution
becomes a requirement [U]), not the reverse (07 §12).

### D12 — Telemetry bands **NEW**
Two numbers gate experiments but exist nowhere: the **run-length band** (00 T4; three study
bands disagree) and the **extraction bail-rate band** (04 §9.3(3): "target TBD with the
coordinator" — owner sets the designed band before any spike builds). Closure instrument:
drop-off telemetry at room 6 + boss (04 §9.3(1)).

### D13 — Skill specialization: permanent vs per-run (pack 09 §4 area) — OPEN, evidence-thin
No study fetched evidence for this row; 02 §10 item 8 flags it untouched; the L1/L2/L4 layers
give it three legal homes (05 §4). Smallest reversible: per-run specialization first (lives in
L4, costs nothing if later moved to L1 unlocks).

### D14 — Achievement policy for seeded/daily runs **NEW**
Isaac disables trophies on seeded runs [3P] (07 §4.3) — precedent exists both ways; the call
(achievements on seeds or off) is owner-side "when specced" (07 §12 **[U]**). Decide before
first store integration, not before.

### D15 — Team size and content-authoring capacity (pack 09 §6) — OPEN, owner input
Not evidence-closable: this is an input the owner supplies, not a research question. The engine
lane already prices its engine tax against a small-team assumption — "console reach is
effectively nil for this team size, and netcode/animation/nav are all DIY" (07 §7 item 3, [U]) —
so 07's cost readings are **input-dependent**: they hold only at the team size the owner states,
and are not evidence about the team size itself. Closure instrument: the owner states team size
and content-authoring capacity; the engine spike (D10) and the content seed (D7) are re-priced
against it.

### D16 — Production budget (pack 09 §6) — OPEN, input to D10
Art direction stays in D1/D3; the budget half of pack-09 §6's first bullet is an owner input
that feeds the engine ask. The Unity licensing cliff — "trivially fine below US$200k revenue
(US$2,200/seat/yr Pro cliff [P])" as restated at §1.6 E8 from 07 — makes the expected revenue
band and seat count part of D10's premises: the budget decides which engines are commercially
comfortable, it does not decide the engine. Closure instrument: owner states the budget band;
D10's spike premises are restated accordingly.

### D17 — Total game length (pack 09 §6) — OPEN, content-volume target
Pack-09 §6 pairs run duration with total game length. Run duration lives at D5 and D12; the
**total-length half has no lane evidence** — 05 §7's unlock-pacing tables pace the climb within
and across runs, they do not set a game-length target, and treating them as one would be a
category error. Closure instrument: owner sets a content-volume target (hero/weapon-count band +
narrative arc length); D6's pacing math is then bounded by it.

### D18 — Online infrastructure: available or required? (pack 09 §6) — half scoped, owner half OPEN
The "required" half is answered by scope: §1.6 E7 makes **no dedicated-server promises** (the
M5 spike is listen-server family; nothing shipped in this genre has dedicated servers). The
"available" half is owner-side — what hosting, accounts and budget the owner can actually bring —
and bounds D9's topology options without any study closing it. Closure instrument: owner
inventory of available infrastructure; D9 and D10 consume it.

---

## 6. Dependency chains (what must be decided/built before what)

| Upstream | Blocks | Downstream | Source |
|---|---|---|---|
| D1 camera decision | T-read readability test; spawn-density constants | M1 exit; A10 tuning | 02 §9.1; 04 §9.1 ("R5 needs the renderer frustum defined first") |
| Reward-type taxonomy (~6 types + icon spec) | Door/exit telegraphs (04 R1); event weighting | M3 route legibility | 04 §9.1 (depends on the rewards lane's taxonomy; shared artifact → one owner) |
| Room-template tag vocabulary | Concept-graph assembler | M3 world gen | 04 §9.1 ("needs one owning doc, AGENTS.md §1") |
| Attribution events (day-1 item 3) | Ledgers (item 8), loot rules, results rows, party synergies, M5 spike | Everything co-op-shaped | 02 §9.1: if it slips, "the co-op spike (M5) will invent ad-hoc attribution — the named rewrite risk" |
| D6 L2 budget fraction | Codex guardrail (D7) checkability; unlock pacing | M4 scope | 03 R4; 05 §18 Q2 |
| Solo retention evidence (M1–M4) | Starting M5 at all | All co-op scope | 01 §8 (gate); pack 08 M6 wording ("Proceed only after the solo loop is validated") |
| M5 spike outputs | D9 loot/revive/camera rows; engine-adapter answer | M6 authorization | 07 §12 |
| M0 spike output | D10 engine decision | Everything (the sim shell is written in the chosen engine) | 07 §12 |

---

## 7. Weakest links — load-bearing claims resting on [S]/[U] (what not to spend money on yet)

Each study polices itself; these are the places where a decision *would* rest on thin
evidence if someone moved early. Nothing here invalidates a recommendation — it says which
numbers to treat as placeholders.

| Doc | Thin-ice claims (as each doc itself labels them) |
|---|---|
| 01 | Review-ratio bands from SteamSpy are *(est.)* marketplace estimates, not Valve numbers; assumptions A1–A6 in its §11 (incl. **A4**: the co-op retrofit cost is *inferred*, not observed; **A5**: the stylized-shelf lean is directional); Last Epoch review-bomb-wave causes unverified; iso readability "pain" explicitly not well evidenced (§5.11 neg.6) |
| 02 | Frame-level detail for D4/PoE2/Last Epoch is [U]; aim-assist behavior known from store/listing text [S] only; the CC cap **N** and the DR windows are prototype-only by statement; the screenshake reference video was not watched [S]. Its own hygiene line is the program's standard: "**[U] items never load-bearing; no [U] item informs an R-recommendation alone**" (§9.2) |
| 03 | The 16 item concepts and 10 synergies are **original designs [U]**, not evidence (approval = D7 content call); the codex "options-not-stats" guardrail is [U] and depends on a number that doesn't exist (D6); Last Epoch fewer-affixes framing lore-level |
| 04 | Ravenswatch run-length complaints are [S]-only (snippet-level); wiki-sourced assembly details carry its "under construction" caveat; Isaac spawn/item conventions are wiki-only [3P]; **the isometric spawn-density constants are unknown until the prototype** — the [P] method is side-view-derived (§9.2) |
| 05 | The 60%/100% ledger floor/cap are its own placeholder ratios pending the economy sim; D4 party-loot weighting read as [U] beyond the fetched 100/50 line; unlock-pacing figures carry ⚠; **L2 budget fraction has no value at all** (§18 Q2); its co-op-scaling proposal self-labels "design, not evidence" (§18 Q3) |
| 06 | First-loop ≤~30 min and first-death 10–12 min are [U] playtest targets; the positive-review counts behind some context are dev-mirrored press counts — a biased sample it flags itself (§13); the Dead Cells "Run Back" claim is [U] — don't cite it |
| 07 | Cross-engine architecture syntheses are [U] reasoning over [P] parts; seed-ecosystem conventions [S]/[3P]; the custom-TypeScript verdict and console-port judgments are [U] — which is exactly why M0 exists to measure instead of argue |

**Spending rule that follows:** money goes first at what §2 builds (schema/seams, all
[P]/rule-derived) and at the named experiments (M0, T-tests, spike gates); no production
budget attaches to any [U] number above until its closure instrument produces a measurement.

---

## 8. Not now — deferred with reasons

Every row is a verified lane stance, not an omission. "Not now" ≠ "never"; each names what
would reopen it.

| Deferred | Reason (source) | Reopens when |
|---|---|---|
| Pure procedural generation | **Rejected** — only succeeded where the player drives geometry first-person; conflicts with the locked iso camera (04 §7 R9, §1 finding 1) | never as proposed; assembly-based generation is the shipped form |
| Extraction mode | Post-MVP 2-week spike, **gated on a bail-rate band set before building** (04 R8/§9.2/§9.3(3); DRG 25%-on-fail lesson [3P]) | classic loop validates + D12 band exists |
| Rollback netcode | Deferred, not forbidden — GGPO exists MIT-licensed [P]; listen-server + prediction is the spike candidate (07 §4.2/§7/§11) | the spike shows the genre's action-tick needs it |
| Dedicated servers | No shipped precedent in this genre (DRG P2P [3P]); nothing in scope needs them (07 §11 deferred) | a co-op production decision explicitly buys them |
| Crafting depth beyond upgrade + one reroll | 05 §16: PARTIAL/unverified beyond small scope; pack-01 P1 says keep it small | small-crafting ships and telemetry shows demand |
| Seasons / live-ops cadence | Ruled out twice: 01 §8 ("not on the expansion list by default") and 05 §13; the 10M-copy D4/DC-scale machine is not a solo-team plan | the studio is a different studio |
| Player trading | Rejected at 03 R6 — "at launch or in plan" (D3 marketplace [3P]; pack 01 puts it P3) | never in current scope |
| Map screen | Optional read-only later; MVP closure test is "players can state their last route and why" (04 §9.3(4)) | W2 telegraphs prove insufficient in M3 playtests |
| Favor currency / narrative sinks | Co-op milestone at earliest; exists only if ≥3 sink types exist (05 §18 Q4, R10) | narrative scope decision lands |
| Cross-machine bit-level determinism | Explicitly deferred; same-seed single-machine replay is the day-1 contract (07 §11) | rollback or competitive replay is chartered |
| Matchmaking, host migration, anti-cheat, console certification, mod tooling, cloud sync at M5 | 07 §11 deferred list; pack 08 M5: "Do not build full matchmaking or social systems yet." (the other items are 07's) | post-spike production scope, each as its own owner row |
| Loot-filter *UI* | The *channel* ships day 1 (B8); the filter UI is the expensive-late item 06 §E documents — but only as a *UI*, not a schema | the label channel exists and players ask |
| Launch online co-op as a P0 promise; loot *volume* as the progression verb | 01 §7 anti-recommendations, both, with the shelf evidence behind them | retention evidence (co-op) — volume never; legibility is the shelf contract |
| Companions / summons / mounts | No study supplied evidence (00 P2 row); 02 §8.1 lists as later expansion | a class verb kit wants it |
| Skill-specialization content | Evidence-thin row (02 §10 item 8); smallest reversible = per-run only (D13) | D13 decided + L-layer home chosen |
| PvP, settlement sim, cross-play | Pack-01 P3; no study endorsement; scope ceiling (00 §3 P3 block) | a different project |

---

*End. Every cross-reference in both consolidation docs is filename + §, tags preserved from
the source docs. If the owner adds the D8 row to pack 09 (06 R5's recommendation), that edit
belongs to pack 09 itself — these two files stay the research record until it lands.*





