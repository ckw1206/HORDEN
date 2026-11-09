# 00 — Overview & Cross-Lane Consolidation

- **Program:** a seven-part research program for a prospective new game: an isometric,
  real-time action roguelite RPG — dungeon runs, hybrid progression, solo-first with co-op
  kept feasible as a deliberate second milestone (pack 08
  [`pack/08-proposed-game-direction.md`](pack/08-proposed-game-direction.md); scope principle in
  [`pack/README.md`](pack/README.md)). "Pack NN" anywhere in this folder means file `NN-*.md`
  in [`pack/`](pack/README.md), the owner's source brief, kept verbatim. This is a *prospective* project; it is not the host repo's
  HORDEN product, and no claim in this folder is binding until the owner converts it into
  decisions (pack 09) and a rulebook.
- **What this folder is:** the seven research lanes each answered one slice of the design
  question against fetched evidence; this document is the index, the hypothesis scoreboard,
  and the cross-lane map. The merged, actionable output — recommendations by theme, the
  day-1 build list, the milestone roadmap, the GDD outline and the owner-decision list —
  lives in [`08-consolidated-recommendations.md`](08-consolidated-recommendations.md).
- **How to read it:** skim this file once (tables only). Then read 08 for the merged
  conclusions. Open a lane doc only to follow a citation — every cross-reference here is
  `file §section`. Nothing here adds new external claims: all evidence was gathered inside
  the seven docs with access dates 2026-11-08/09, and every restated claim keeps its tag.

---

## 1. The seven studies

| File | Lane question | Lines | Key deliverables |
|---|---|---:|---|
| [01-market-competitors.md](01-market-competitors.md) | Which shipped titles define success for this shelf; which features correlate with success/failure; verdicts on pack 01's priority hypotheses | 652 | 9-title evidence table (§4); per-title findings (§5); capability matrix (§6); rubric R1–R9 + anti-recommendations (§7); hypothesis verdict table (**the program anchor**, §10); risks (§9) |
| [02-combat-character.md](02-combat-character.md) | Combat model (targeted/directional/hybrid), active count, defense verbs, classes, attributes/status, crowd control, damage attribution | 415 | Findings A–J (§4); rubric Σ/30 R1–R10 ranked (§7); P0-criterion prototype tests T-frame…T-build (§8.2); attribution-tuple finding (§4 I); CC-N rulebook gap (§10 item 5) |
| [03-loot-builds.md](03-loot-builds.md) | Itemization, affix design, rarity, build synergies, drop distribution, loot ownership, inventory UX | 522 | R1–R8 with rubric (§7); 16 original item concepts (§4.7) + 10 synergy pairs (§4.8); codex "options-not-stats" guardrail (§R4, [U]); MVP content seed 8/16 + 5/10 (§8.1) |
| [04-runs-dungeons.md](04-runs-dungeons.md) | Run length/cadence, room taxonomy, authored-vs-procedural, route UI, spawn readability, boss arenas, co-op scaling, extraction rules | 366 | "Nobody ships pure procgen" (§1 finding 1); R1–R9 with rubric (§7; R9 = pure procgen **rejected**); spawn arithmetic (§4.5); pack-09 §3 leans + closure plans (§9.3) |
| [05-progression-economy.md](05-progression-economy.md) | Hybrid progression structure, currencies and sinks, difficulty tiers, run summary, co-op economy rules | 820 | Five-layer persistence model (§4); currency budget 3+2 (§5); mechanic-difficulty ladder T1–T4 (§8); co-op economy rules C1–C6 (§9); R1–R10 with rubric (§12); open Qs Q1–Q5 (§18) |
| [06-player-experience-ux.md](06-player-experience-ux.md) | HUD, damage/readability presentation, run-summary screens, pause policy, onboarding, input, accessibility, co-op UI reservations | 908 | Findings A–J (§4); R1–R12 ranked (§7.1); cheap-now/expensive-later table (§7.4); pause-as-core-timers recommendation + pack-09 row request (§D, R5); co-op reservation sextet (§I3, R11) |
| [07-technical-architecture.md](07-technical-architecture.md) | Engine candidates, netcode topology, determinism/replay, seeding, save architecture, content pipeline, performance envelope | 1231 | Engine ranking 1–4 = spike plan, not decision (§7); architecture deliverables incl. entity/ownership + combat-event models (§9.2–9.3); ~2-week co-op spike (§9.7); day-1 decision list (§11); one-week engine spike (§12) |

Reading order for a fast pass: this file → 08 → 01 §1 and §10 (what the market says) →
07 §11 (what must be built first) → 05 §4 (what persists across runs).

---

## 2. Evidence tags and the universal method deviation

Every factual claim in the seven docs carries one of these tags (defined per doc, e.g. 02
header; access dates 2026-11-08/09 throughout):

| Tag | Meaning | Use rule |
|---|---|---|
| **[P]** | Primary — developer/publisher source fetched directly | Load-bearing |
| **[3P]** | Third-party fetched — stable reference (Wikipedia, community wikis, official-forum *player* posts) | Load-bearing, label as third-party |
| **[S]** | Search-snippet only — page surface seen in listings, body not fetched | Directional only; never the sole support of a recommendation |
| **[U]** | Unverified — design knowledge not confirmed this session | Never load-bearing; hypothesis to verify before quoting elsewhere |

**Universal deviation — every study hit the same tooling wall.** The harness `web_search`
endpoint returned HTTP 401 for the entire program, across all seven sessions. Discovery was
done instead by fetching DuckDuckGo HTML/lite front-ends through `web_fetch` (result listings
treated as untrusted lead lists only), and several stores/wikis refused fetches outright
(Steam appreviews 302 age-gates, SteamDB 403, poecsv-overlay and other client-side pages,
ravenswatch.com 403, JS-shelled patch-note pages). Consequences to hold in mind:
no Valve review percentage was ever read directly (01 used Steam store review text +
SteamSpy estimates *(est.)* instead), and no fetched page is quoted more strongly than its
tag. Each doc keeps its own "attempted, not usable" ledger — read the one for the doc you
are citing: [01 §3](01-market-competitors.md) + [§11](01-market-competitors.md)
(assumptions A1–A6), [02 §2.4](02-combat-character.md),
[03 §10.2](03-loot-builds.md), [04 §11](04-runs-dungeons.md),
[05 §19](05-progression-economy.md), [06 §13](06-player-experience-ux.md),
[07 §13](07-technical-architecture.md) (failure ledger) +
[§14](07-technical-architecture.md) (hygiene).

**Rubric rule for the whole folder:** each study scored its own recommendations with its own
axes and weights (01 six-dimension 1–5; 02 Σ/30; 03 PV/RP/IF/C/TR/CR; 04 Σ; 05 Σ/30; 06
1–5 with evidence anchors; 07 engine-cost scoring). The scales are **not comparable across
docs** — no score is ever summed or compared across files in this folder. Cross-doc claims
are argued from *rank* and *independent convergence*, never from arithmetic on lane scores.

---

## 3. Master verdict table — every pack-01 hypothesis

Anchor: the market study's own verdict table ([01 §10](01-market-competitors.md)), extended
with what the other six studies supplied. "Converge" = ≥2 studies independently landed on the
same verdict from different evidence; "diverge" = studies disagree or one challenges the pack
wording (each divergence is a row in §5). Verdicts are research verdicts, not decisions — pack
09 stays open until the owner closes it.

### P0 — must-exist

| # | Pack-01 hypothesis | Verdict | Supplying studies | Cross-lane |
|---|---|---|---|---|
| P0-1 | Action combat (responsive movement/attacks at target frame rate) | **Confirmed** — market's #1 positive theme is combat responsiveness | 01 §5.11, 01 R1 (top of its rubric); 02 R1/R2/R4 ranked top-tier; 06 R1/R4 | Converge (01, 02, 06) |
| P0-2 | Isometric camera and readability | **Confirmed as priority; "readability pain" evidence weak where alone** — 01 labels iso readability complaints "not well evidenced — keep labeled unverified" ([01 §5.11](01-market-competitors.md) neg.6); 06 upgrades the pain evidence with fetched damage-number/telegraph patch histories ([06 §11](06-player-experience-ux.md)) | 01 §5.11; 06 §4A–B, §11; 04 §4.6 | Converge on priority; pain-evidence gap **closed by 06**; camera-angle numbers stay owner-side (pack 09 §1) |
| P0-3 | Enemy combat language (readable windups, fair hitboxes, clear feedback) | **Confirmed (01: indirectly)** — comparators author telegraph phases as content, not engine accidents | 01 §10; 02 §4 F; 04 §4.6; 06 §4B3 + R4 (refined: shape+motion+sound, not hue alone) | Converge (01, 02, 04, 06) |
| P0-4 | Build system (classes/actives/passives/status/synergies) | **Confirmed** — build variance is a top positive theme; depth lives in modifiers, not button count | 01 §5.11 + R4 (small strong synergies); 02 §4 G/H + R6; 03 §4.8; 05 L4 run-power layer | Converge (01, 02, 03, 05) |
| P0-5 | Loot and equipment ("randomized loot" as stated) | **Challenged → reframed by 01 §10 to "legible, bounded loot"** — loot *volume* is a top negative theme; 06 §11 corroborates; 03 R3 operationalizes it (small + loud rolls) | 01 §10 + §7 anti-recommendations; 03 R3/R5/R7; 06 §11 + R9 | Diverge-with-pack wording (row T1 in §5); converge across 01/03/06 on the reframe |
| P0-6 | Dungeon run loop (rooms→rewards→events→elites→boss→outcome) | **Confirmed** — the genre's spine; 04 supplies the whole assembly method | 01 §10; 04 §1/§4/§7; 07 §9.4 (seeded assembly) | Converge (01, 04, 07) |
| P0-7 | Hybrid progression (persistent unlocks + bounded power + run builds) | **Confirmed with caution** — market standard [05 §16 "confirmed"], but 01 §10 urges keeping permanent power *small and reversible*; 05: "Bounded is load-bearing" (§4); 03 R4 interlocks via the codex guardrail | 01 §10; 05 §4/§7/§16; 03 R4; 02 §10 item 8 (specialization fork untouched) | Converge; the *number* bounding L2 exists nowhere — owner gap (row T2; 08 D6) |
| P0-8 | Data-driven, co-op-aware core model | **Confirmed as architecture (not feature)** — 01 §10 confirmed; retrofit cost *inferred* (01 A4); 02 ranks the attribution registry #1; 07 §11 is its day-1 list; 06 R11 reserves UI fields | 01 §1.3/§10; 02 §4 I + R10 (#1); 05 C1–C6; 06 R11/§7.4; 07 §9–§11 | Converge — strongest convergence in the program (5 studies) |

### P1 — high-value launch depth

| Pack-01 hypothesis | Verdict | Supplying studies | Cross-lane |
|---|---|---|---|
| Distinct classes | **Confirmed (table-stakes per 01 §10)** — and the how-to is supplied: differentiate by exclusive verbs, not stat lines | 01 §10; 02 §4 H + R6; 03 R1 (weapons change behavior — same principle) | Converge |
| Skill specialization | **Thin** — no study supplied fetched evidence; the permanent-vs-run fork is flagged untouched by 02 (§10 item 8) and sits on 05's L1/L2 boundary with no data behind it | 02 §10 item 8; 05 §4 | Weakest row in the P0/P1 set — do not plan content on it (08 §8; 08 D13) |
| Elite enemies | **Confirmed (01 §10)** — 04 adds encounter-rule variants + an elite-specific scaling dial | 01 §10; 04 §4.2/§4.8 + R6 | Converge |
| Dungeon events | **Confirmed (01 §10)** — 04 makes events an assembly-graph node type with governor weights; 03 supplies bargain/vow reward hooks | 01 §10; 04 §4.2 + R3 + §9.1; 03 R5/§8.1 | Converge |
| Boss encounters | **Confirmed (01 §10)** — 04: arenas + multiplayer-specific mechanics, solo-solvable ("reward without require"); 02: the hit-reaction ladder never eats boss telegraphs | 01 §10; 04 §4.7; 02 §4 D/J | Converge |
| Biome identity | **Confirmed (01 §10)** — 04's per-biome concept graph + variance budgets operationalize it | 01 §10; 04 §7 R2/§9.2 | Converge |
| Relics / run modifiers | **Supported as the run-scoped power carrier** — 03 puts the run-relic seam in the 5-slot model; 05 requires that layer (L4) to reset cleanly | 03 R2; 05 §4 (L4) + R1 | Converge (03, 05); 01 does not re-score it |
| Crafting and item services (small scope) | **Partial** — only "upgrade / one reroll" has support: 03 R3 (deterministic hub-smith upgrade, no gambling on the last rung) + rerolls as agency valves; 05 §16 labels crafting PARTIAL/unverified beyond small scope | 03 R3/R5; 05 §16 | Converge on the *small* scope only; deeper crafting is not-now (08 §8) |
| Difficulty tiers | **Confirmed (01 §10) + strongly operationalized** — "mechanics not health" arrived at independently by three studies | 01 R7; 05 §8 (T1–T4 ladder; tiers never cut faucets) + R4; 04 §7 R7 rule-dial ladder | Converge (01, 04, 05) |
| Run summary | **Confirmed as retention device** — 05 four-deposit rule + 3-death playtest; 06 ranks it #2 and ties death→hub→re-run ≤2 min | 05 §10 + R3; 06 §4C + R2 | Converge (05, 06) |

### P2 — co-op milestone and larger expansions

| Pack-01 hypothesis | Verdict | Supplying studies | Cross-lane |
|---|---|---|---|
| Online co-op | **Confirmed as milestone, not launch feature** — 01 gates it on solo-retention evidence; 06's fetched survey (45% co-op-only vs 18% solo-only, [P]) shows demand but re-orders the expansion list, it does not move the pack-08 spine | 01 §8/§1.3; 06 §4 I; 07 §9.7; pack 08 M5 | Converge on solo-first; demand noted (row T7 in §5) |
| Co-op encounter scaling | **Confirmed-directional (01 §10)** — published multi-axis models: Ravenswatch +13% enemy count / +30% standard / +60% elite HP + stagger [3P]; DRG scales count/damage/resistance/swarm/revive-HP [3P]; 05 records that no primary source exists for *our* values | 01 §10; 04 §4.8 + R6; 05 §9 + §18 Q3 | Converge on "never naive HP inflation"; our numbers = prototype-only |
| Shared/individual loot rules ("test instanced first") | **Confirmed-weak (01 §10) → default: per-player instanced**, contribution-weighted for keyed drops; 07's `owner_slot` + pickup-visibility flags keep *both* rules cheap until the spike decides | 03 R5/R6; 01 §10; 07 §9.2; 05 §16 (UNVERIFIED → proposal) | Converge on the default; last-hit/payer fairness stays open (01 §12; row T8) |
| Revive and downed states | **Unverified (01 §10)** — no fetched source fixes our down-state rules; 06 reserves the interruptible-revive state field; 02 keeps it P2; DRG scales revive HP [3P, 04] | 01 §10; 02 §10 item 9; 04 §4.8; 06 R11; 07 §9.7 | Converge on "fields now, rules at the spike" |
| Party synergies | **Open** — 02: synergies consume R10 attribution events, design no content before them; 03/04/02 converge on the constraint "reward without require" (co-op-flavored content ships with solo equivalents) | 02 §4 I/§9.1; 03 §8.2; 04 §4.7 | Converge on the constraint; no content yet |
| Hub upgrades | **Confirmed, shaped** — fiction-tied hub (01 R3) = 3 services + a House-Rules board at MVP, L3 layer around it | 01 R3/§5.11; 05 §6 + R6 | Converge |
| More classes and biomes | **Confirmed as sequencing** — expansion after the loop works | 01 §8; 02 §8.1; 04 §8 | Converge |
| Companion system | **Unsupported** — no study supplied evidence | — | Not-now (08 §8) |
| NPC relationships and narrative | **Partial** — 05's L3 hub-narrative layer + the deferred Favor channel (Q4); 01 lists "visible permanent progress tied to fiction" as a positive theme; no study researched relationship systems | 01 §5.11; 05 §4 (L3) + §18 Q4 | Open; smallest reversible form = direct grants, no currency (05 Q4) |
| Endgame modes | **Deferred with hooks** — 04 R8 extraction = post-MVP spike gated on a bail-rate telemetry band; 05 R9 opt-in risk zones post-MVP, named relentless mode later | 04 §7 R8/§9.2; 05 §8/§13 + R9 | Converge on "after the classic loop validates" |

### P3 — optional or high-cost systems

All six P3 rows stay out, and each has an explicit lane stance rather than silence:
PvP (no study supports it; out by the scope ceiling), **trading** — rejected outright by 03
R6 (D3's director marketplace "really hurt" [3P]); mods (07 defers all tooling; registries
keep the door open, nothing ships); procedural narrative (05 treats narrative as authored L3
content; no study endorses proc narrative); settlement sim (nothing near the scope ceiling);
cross-platform (07 §4.1 supplies platform columns; pack-09 §6 keeps the call owner-side).

---

## 4. Cross-lane convergence

Findings **≥2 studies reached independently**, from different evidence bases. Ordered by
how many studies agree, then by how expensive the finding is to retrofit. These are the
load-bearing conclusions of the program.

| # | Convergent finding | Studies (each independent) |
|---|---|---|
| C1 | **The co-op-aware authoritative sim core must exist day 1 — as architecture, not feature.** A one-player session runs on the same sim/event/seed spine co-op will later use | 01 §1.3 + §10 P0-8 (retrofit cost inferred, A4); 02 §9.1 + R10 (#1 rank); 05 §9 invariant ("co-op changes ownership of ledgers, never the shape of the economy"); 06 R11 + §7.4; 07 §1.4 + §9.1/§11 |
| C2 | **Damage attribution / ownership events from the first damage event** — every co-op, synergy, ledger and results feature hangs off `(sourcePlayer, sourceAbility, damageClass)`-shaped credit | 02 §4 I (rule-derived from AGENTS.md §4; ranked #1 in its rubric); 05 C4 per-player ledgers; 06 §7.4 + R2 (attribution in the results table); 07 §9.3 semantic combat events + `owner_slot` (§11 item 4); 03 §8.1 (`contributorIds`/`payerId` fields populated trivially in solo) |
| C3 | **Run store vs bank store as two persistence domains with different durability** — run state resets, bank state survives, and the split is a day-1 schema decision | 04 R4 two-bank economy (ranked #4, inside its R1–R5 MVP bundle); 05 R1 five-layer model (top of its rubric) + C4; 07 §4.4/§9.5 two stores + atomic bank writes + `{schema_version, content_version}` |
| C4 | **Authored room templates assembled by a constrained generator** — nobody ships pure procedural generation | 04 §1 finding 1 (Dead Cells "hybrid approach" [P], Hades hand-authored [3P], Children of Morta rule/constraint system [P], Spire fixed key floors [3P]) + R2 ranked #2 + R9 pure-procgen rejected; 07 §9.4 two-level seeded generation (room-graph walk + per-room interior); pack 08 M3 wording |
| C5 | **Difficulty adds mechanics, not health** — tiers, elites and co-op scaling all follow this rule | 05 §8 (four titles: Dead Cells boss cells [S6], Hades II Oaths [S3], RL2 NG+ [S7], CoM skill-point caps [S10]) + R4; 04 §4.8 multi-axis scaling leans + R6; 01 §10 (P1 difficulty tiers confirmed; P2 composition scaling confirmed-directional) + R7; pack-01 P1/P2 row wording |
| C6 | **Bounded permanent power + fiction-tied hub** — hybrid progression works, the permanent-power fraction must stay a *meaningful minority*, and the hub earns its screen time by carrying story weight | 01 R3 + §10 P0-7 ("small, reversible") + §5.11 positive themes; 05 §4 five layers + "Bounded is load-bearing" (Hades quote [S1]; Hades II 1.0 cost re-tune [S4] as the walk-back caution) + R5; 03 R4 (persistent layer carries *options*, not stats) |
| C7 | **Per-player instanced loot as the default rule; no trading at launch or in plan** | 03 R5/R6 (instanced default; D3 marketplace "really hurt" [3P]); 01 §10 (P2 instanced confirmed-weak; trading P3); 07 §9.2 (`owner_slot` + pickup visibility make the rule a data flag, not an architecture); 05 §16 (UNVERIFIED → proposal, needs the spike) |
| C8 | **The run-summary screen is a retention device worth building at MVP scope** | 05 §10 four-deposit rule + Ravenswatch 1.0 "Detailed end-screen results" [P] + R3; 06 §4C + R2 (ranked #2; genre-standard; fairness semantics per-player) |
| C9 | **Probability manipulation stays invisible** — pity/governor logic is core data, never a promised or announced mechanic | 04 §7 R3 (Spire resolves Unknown only on entry [3P]; "never announce 'we owe you a shop'") + §9.2 risk row; 05 §8 (tiers never cut faucets — same trust principle applied to rates); 03 R3 (no gambling on the last upgrade rung) |

## 5. Cross-lane tensions

Where the studies pull against each other or against the pack wording. Disposition values:
**resolved-by-scope** (pack 08/README settle it), **owner-decision** (pack 09 or a new row),
**needs-experiment** (a prototype/playtest closes it). None is decided here.

| # | Tension | Position A (quoted, with §) | Position B (quoted, with §) | Disposition |
|---|---|---|---|---|
| T1 | **Loot wording** — pack 01 P0-5 sells "randomized loot" as the main reward loop | 01 §10: verdict **Challenged → reframe** to "legible, bounded loot" (loot *volume* is the top negative theme) | 06 §11 corroborates ("corroborates the P0-5 reframe"); 03 R3 makes it shippable (3 rarities, ≤3 affixes, one loud tier) — i.e. randomized, but capped and legible | **Owner-decision**: amend the pack-01 row's wording to the reframe (a doc amendment, AGENTS.md §5); keep randomness *inside* the cap |
| T2 | **Codex guardrail needs a number that doesn't exist** | 03 R4: persistent codex grants "options, not stats" — guardrail is **[U]** and explicitly depends on 05's permanent-power budget | 05 §18 Q2: the L2 power-budget fraction has **no rulebook value** ("design has no value — AGENTS.md §8 gap, flagged") | **Owner-decision** (set the L2 fraction, which validates or kills the guardrail); shared-artifact rule applies: one doc owns the budget, the codex consumes it |
| T3 | **Status/verb vocabulary** — two docs name the same systems differently | 03 §4 uses placeholder status verbs (Chill/Ignite/Sunder/Shatter/Weaken) in item concepts | 02 §10 item 3-area: the status registry names are **owned by the combat study** and labeled placeholders pending the registry's owning doc | **Resolved-by-scope**: AGENTS.md §1 shared-artifact rule — the owning doc wins; consumers (03's items) rename to the registry, they do not co-define it |
| T4 | **Run length** — three different target bands | 04 §1: "target **15–25 min** solo MVP runs, treat 40 min as a hard ceiling"; but 04 §9.3(2) leans "**12–20 min** solo MVP" (internal inconsistency inside 04) | 01 §7 R2: "**20–35 min**" with 01 §12.2 admitting no source sets the number; 06 §4 F/R7: first full loop "≤ ~30 min", first death "~10–12 min" **[U]** | **Needs-experiment**: pack 09 §3 stays open; closure = drop-off telemetry at room 6 + boss (04 §9.3) and the 3-death playtest (05 §10); adjust zone count, not room padding (04) |
| T5 | **Currency count** | 05 §5 budget: "3 persistent + 2 run-scoped" as the ceiling; one job + one named faucet per currency | 05 §18 Q1 lean: ship **2 persistent now** (Essence + Tokens), Favor graduates at the co-op milestone if narrative sinks need it | **Owner-decision** (05 §18 Q1/Q4): approve shipping MVP with 2 persistent currencies and a data-ready third; closure = economy-sim fixture after the first vertical slice |
| T6 | **CC diminishing-returns shape vs per-player state** | 02 R5 + §10 item 10: **party-shared** per-target DR (100→50→25→immune; window prototype-only) — but admits it's a fairness *feel* decision no source settles | 06 R11: reserve the **per-slot** data shapes (player-slot index, per-slot color, per-player results rows) so either rule stays cheap | Complementary, not contradictory: **needs-experiment** (T-def with scripted 2p/4p agents, 02 §8.2) on top of 06's reserved fields; both are day-1 *data* decisions |
| T7 | **Co-op demand vs solo-first scope** | 06 §4 I: fetched survey "45% co-op-only vs 18% solo-only" (">3500 answers" [P]) + 01 §1.3 co-op-able titles show demand-side headroom | Pack 08 spine + 01 §8: co-op is milestone-gated on solo retention evidence; 01 adds local-2P-first as "smaller, not decided" | **Resolved-by-scope**: solo MVP stays; the survey re-weights the *expansion* order and hardens the M5 spike's priority, it does not move M1–M4 |
| T8 | **Loot-ownership fairness in co-op** | 03 R5/R6: per-player instanced default + contribution-weighted keyed rewards (D4 payer-100%/party-50% [P] as precedent) | 01 §12 keeps the **last-hit ownership** question open as a fairness flag for the co-op spike; 05 §16 marks all of it UNVERIFIED | **Needs-experiment**: the M5 spike demos both flag shapes (07 §9.2 keeps both cheap); owner picks after the spike (pack 09 §5) |
| T9 | **Where "pause" lives** — presentation toggle vs core semantics | 02 §4 D: juice (hit-stop/shake) must stay render-side, "never a wall-clock freeze" (AGENTS.md §4) — and 02 §9.1 flags that this **needs an engine-lane ruling this doc will not make** | 06 R5/§D: pause semantics are **core-timer rules decided day 1** (solo menu-freeze + timer stop; co-op lockout spec); pause policy has **no pack-09 row** — 06 recommends adding one | One owner decision covers both (08 D8): rule once that timers/telegraphs/pause are one seeded-tick family; add the pack-09 row (owner to approve the addition) |

