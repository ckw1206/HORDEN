# 12 — Save system, versioning and migration

**Status:** authoritative for persistence; complete for MVP.
**Owner layer(s):** L3 `services` (`services/save/*` — the only IndexedDB writer, R-18.8). Consumes `RunResult` **type-only** from `sim/index` (IR-3a) and reads content ids as plain strings; it imports no sim runtime value.
**Depends on:** `DESIGN-CHARTER.md` (binding — §2.3 layer model, §2.5 stack/`idb`, §2.6 seams, §3 house style), `01-core-rules.md` (all `R-*` cited, never restated), `02-simulation.md` (§1.2 the sim/persistence boundary, §7.3–§7.5 replay tape vs save, §8.2 event catalogue, §8.3 delivery), `05-progression-meta.md` (owns *what* is durable and *when*: §1.1 run-scoped vs durable, §6 `RunResult`, §7 Essence rewards, §8.3 the ledger commit state machine, §9 permanent upgrades, §10 unlocks, §11 statistics, §12 achievements), `11-content-schemas.md` (§4.2 the `version` field, §5.1 `CharacterDef` — **the owner of the content id D8 is keyed by**, §7.1/§7.3 content versioning, id stability and migration, §7.4 the content-migration table this document is delegated), `10-modules.md` (§3.2/§10 `services/save` is the single writer, §11 `SaveBoundary`), `16-object-specs.md` (§2.1 `objectId`/`modelId`, §5.18.4 the `modelId` join, D-3/D-9/D-10/D-16 — **why D8 is keyed by the content id and not by a presentation key**), `17-backend-and-services.md` (§1 the static-client position, §3 the post-MVP list — cited, never designed here), `19-client-security.md` (§6 the tamper argument's limit), `docs/horden_spec_and_development_plan_init.md` v1.1 (§18 save system, §20 MVP ceiling).
**Rule IDs owned:** none — every number belongs to `01-core-rules.md` and is cited by ID; this document owns the *wire format*, the *envelope*, the *migration chain*, the *write policy*, and the *recovery policy* of durable player data. Where a decision is required, it carries a local ID `S-<n>` (internal to this document, like `10-modules.md`'s `IR-*`; **not** a rulebook rule).

Contents: §1 boundaries and durability goal · §2 what is persisted (**incl. §2.9 the per-character durable tier, D8**) · §3 storage layout · §4 the save envelope · §5 per-domain schemas (**incl. §5.5 the local rank**) · §6 versioning and migration · §7 validation, defaults and repair on load · §8 write policy (**incl. §8.1.2 guest-mode settle and the convert trigger T6, §8.5 eviction and `persist()`, §8.6 eviction-is-not-corruption, §8.7 the quota non-issue**) · §9 corruption and recovery (**incl. §9.6 D8 in the backup/quarantine paths**) · §10 settings persistence · §11 anti-double-commit · §12 future server-sync seam · §13 testability · §14 traceability · §15 what this document does not own · `## Deferred (needs a decision)` · `## Escalations`.

---

## 1. Purpose, two boundaries, and the durability goal

This is the authoritative document for **durable player data**: what is stored, how it is versioned, migrated, written, validated, repaired and recovered. It owns the serialised form of exactly the set `05-progression-meta.md` declares durable (§1.1 of that document) and nothing more.

### 1.1 Boundary (a): a run is never saved — only the run RESULT is

`02-simulation.md` §1.2 states the sim/persistence boundary and `05-progression-meta.md` §1.2 names its single crossing. This document restates the consequence, because a save design that ignores it produces a game with two competing truths:

- **Run state is not persisted. Ever.** Positions, velocities, health, cooldowns, XP totals, ability slots, applied-upgrade counts, per-run reroll/banish budgets, banished-upgrade sets, spawn budgets, boss/stage FSMs, `runSeed`, and the four gameplay RNG stream states are **run-scoped** (05 §1.1) and are destroyed at run end. None of them is written to IndexedDB, at any checkpoint, by any code path.
- **The only thing that crosses from a run into durable storage is the `RunResult` payload** (05 §6), computed once at `RUN_RESULTS` and frozen (05 §6.4), then folded into the profile by the settle transaction (05 §7, §8.2).
- Run state is *reconstructible* from `(runSeed, inputTape, contentVersion)` — but only **in tests**, via the replay harness (`02-simulation.md` §10.3). That reconstruction is a determinism regression net, not a save/load feature. **MVP has no "resume an in-progress run" feature**, and this document must not imply one.
- **The D8 tier (§2.9) leaves this rule unweakened.** The per-character durable tier is **character-scoped, not run-scoped**: it holds a fold of the **frozen `RunResult`** (a best, a count, a tier), written **once, at settle** (`§8.1` T1/T5), exactly as D1–D5 already are. **It adds no checkpoint, no per-tick write, no in-progress-run persistence and no resume path.** `§2.9.2` states this as a field-level boundary so a future per-character feature cannot quietly persist something run-scoped through the new tier; if it tries, it **stops and escalates** (`AGENTS.md` §8) rather than extending D8. **No code path in this document writes run state to IndexedDB, at any checkpoint.**

### 1.2 Boundary (b): the save file is not the replay hash

Two artefacts that both carry a number called "content version" are routinely conflated; they are different objects with different owners and different lifetimes:

| | Replay state hash / replay tape | The save file |
|---|---|---|
| Defined by | `01-core-rules.md` **R-16.5**, `02-simulation.md` §7.3, §7.4 | this document |
| Purpose | assert two runs of the same input tape are identical; detect sim divergence | remember the player's durable progression across sessions |
| Contents | tick counter, hashed component stores in ascending index order, session phase, level+XP, stream states 0–3 | Essence, unlocks, statistics, completed stages, settings, gear and skill trees |
| Holds run state? | **Yes** — that is the point | **No** — §1.1 |
| Holds run RNG streams? | Yes (0–3), as a divergence detector | **No** (05 §1.1) |
| Lifetime | test-time / replay tooling | the player's profile, indefinitely |
| Contains `contentVersion`? | folded into the **hash seed** (R-16.8) so a content change invalidates old hashes | stored as a **reference** so the save records what it was created under (11 §7.2) |

They share the fact that content version matters, and nothing else. **The save envelope (§4) is not the replay hash, and the replay hash is not a save file.** A change to one must never be justified by the other.

### 1.3 The durability goal

> **A crash mid-run loses at most the in-progress run; it never loses previously banked progression.**

Concretely, and testably:

- Essence and statistics already committed by a prior settle are **never** lost by a crash during a later run — because a later run writes nothing until its own settle (§8), and a settle is a single atomic transaction (§8.3).
- A crash between the run ending and the settle write completing may lose that just-ended run's Essence (§9.4, §11.3). That is the *in-progress run* from the player's perspective (it just ended) and is the one bounded, accepted loss (§9.4).
- The crash of the write itself cannot produce a half-written profile: IndexedDB transactions are atomic (§8.3).

This goal is weaker than "nothing is ever lost" and is deliberately so — the alternative (a durable write per kill, or a durable checkpoint per run end before the settle) violates R-18.8 and 05 §8.1. §9.4 states the accepted-versus-unacceptable loss line precisely.

**§1.3.1 The scope of this goal — a *crash* guarantee, not a *retention* guarantee.** Every clause above concerns the **write path**: a crash, an interrupted transaction, a half-written record. None of them is a statement that the bytes survive *after* they are written, and the goal above must not be read as one. IndexedDB storage is **best-effort by default**, and a browser may **evict** an entire origin's stored data under storage pressure — while the page is not running, and without notifying it. That is a **different failure class** from anything in this section, and it is stated, with its request-and-handle rule and the exact durability the player is promised, in **§8.5**. **§1.3 and §8.5 must be read together:** §1.3 says what a crash costs, §8.5 says what eviction costs, and neither is a claim that durable data survives unconditionally.

---

## 2. What is persisted

Exactly the durable set of `05-progression-meta.md` §1.1, the init brief §18, R-15.1 and, from P4, R-23 (§16). Nothing else. Eight domains (nine from `SAVE_VERSION` `"1.2"`: D9 `inventory`, §16.1), each with its own `schemaVersion` in the envelope (§4):

| # | Domain key | Backing rule / owner | Record |
|---|---|---|---|
| D1 | `currency` | R-15.4, R-15.10 (05 §7) | Essence balance |
| D2 | `metaUpgrades` | **retired** (R-15.15, `DECISIONS.md` D-576) | none: dropped by the `1.5 → 1.6` step (§16.2) |
| D3 | `unlocks` | R-15.7 (05 §10) | owned creature ids |
| D4 | `statistics` | R-15.1 (05 §11) | the nine durable counters |
| D5 | `progress` | init brief §18 "completed stages"; `R-1.11`'s victory clause (a) | per-stage completion flags |
| D6 | `settings` | R-14.11, R-4.2, R-11.5 (05 §1.1) | player settings — **separate record** (§10) |
| D7 | `achievements` | init brief §18; 05 §12 (out of MVP) | **reserved, empty** |
| D8 | `characters` | owner decision; 05 owns *what* is durable and *when*, **not edited here** | **per-character durable tier** — a map keyed by character id, `§2.9` — **separate store** (§3.3) |

D1–D5 (D2 retired, §2.2), D7, D9 and the D8 map's account half live in one `profile` record (§3); D8 itself is its own store (§3.3). D6 lives in a separate `settings` record (§3, §10) because it must be isolable (§10.2).

**Which lanes survive a guest run.** Guest data is kept only when it converts to an account after the session ends, and the rank is kept — *"guest data are only keep when it converts to an account after it ends the session"*, *"the rank can be keep, the rank board"*. This makes the eight domains above asymmetric on the guest path: **D1–D5 credit only when the run's account half is banked** — at T1 on a local-profile run, or at **T6** (§8.1's trigger table) when a guest run is converted at its results step — and an **unconverted** guest run credits none of them (§8.1.2). **D8 is the lane that survives unconverted**: the guest run's `characters[charId]` record is written at its settle and persists (§8.1.2). What the local rank *is* is `05` §17's to say and is cited there, not restated here; how it may be presented is `05` §17.7's rule, which this leaves untouched. D6 settings are unaffected — settings are not run-derived.

### 2.1 D1 Currency

| Field | Type | Default | Rule |
|---|---|---|---|
| `essenceBalance` | `number` (integer ≥ 0) | `0` | R-15.4, R-15.10 |
| `goldBalance` | `number` (integer `0..GOLD_BALANCE_MAX`) | `0` | R-23.17 (added at `"1.2"`, §16) |

A settle adds `floor(RunResult.essenceEarned + SETTLE_EPSILON)`, the settled whole Essence (R-15.4, `DECISIONS.md` D-586): the in-run total may be fractional, the balance stays an integer. A stored non-integer balance is repaired to `floor(value)`, not to `0` (§7.3). Essence is **never lost** on a failed run (R-15.10); the balance only ever increases via settle (05 §8.2) or decreases via a skill-tree point (R-22.14, §16.4), or is cleared by the player's own progress reset (R-15.14). Gold is a second scalar with its own rules (R-23.17: earned only from pickups and salvage refunds, spent only at camp, capped).

### 2.2 D2 Permanent upgrades

**Retired (R-15.15, `DECISIONS.md` D-576).** The Lab is removed, so the profile has no D2 domain. A record written at `1.5` or earlier holds `metaUpgrades.levels` and a `domainSchemas.metaUpgrades` entry; the `1.5 → 1.6` profile step deletes both and refunds no Essence (§16.2). The D-number is kept so citations resolve and is never reused.

### 2.3 D3 Unlocks

| Field | Type | Default | Rule |
|---|---|---|---|
| `ownedCreatureIds` | `string[]` (sorted, unique) | `["emberling"]` (the `starter` unlock, 05 §10.6) | R-15.7 |

One-way booleans, never revoked (R-15.7). `creaturesUnlocked` (D4) is **derived** from `ownedCreatureIds.length` at settle rather than tracked independently, so the two cannot drift — this resolves 05 Q-5.H.

### 2.4 D4 Statistics

Exactly `05-progression-meta.md` §11.1 `PersistentStats`; field names are copied verbatim from that document.

| Field | Type | Default | Rule |
|---|---|---|---|
| `totalRuns` | `number` (int ≥ 0) | `0` | R-15.1 |
| `totalKills` | `number` (int ≥ 0) | `0` | R-15.1 |
| `bossesDefeated` | `number` (int ≥ 0) | `0` | R-15.1 |
| `stagesCompleted` | `number` (int ≥ 0) | `0` | R-15.1; invariant with D5 (§5.5) |
| `creaturesUnlocked` | `number` (int ≥ 0) | `1` | R-15.1; **derived** from D3 (§2.3) |
| `totalPlaytimeS` | `number` (float ≥ 0) | `0` | R-15.1 |
| `bestSurvivalTimeS` | `number` (float ≥ 0) | `0` | R-15.1, R-1.13 |
| `bestRunScore` | `number` (int ≥ 0) | `0` | R-15.1, R-1.13 |
| `totalEssenceEarned` | `number` (int ≥ 0) | `0` | R-15.1 |

`creaturesUnlocked` is stored (R-15.1 requires the counter) but is **recomputed** from D3 on every load and every settle, never accumulated independently (05 §11.4). `totalEssenceEarned` accumulates the settled whole Essence of `RunResult.essenceEarned` (R-15.4), the amount the balance receives (05 §11.2; R-15.4, D-586); it is a lifetime gross figure and is **not** the same as `essenceBalance` (which is net of purchases).

### 2.5 D5 Completed stages

Init brief §18 names "Completed stages" among the persisted set; R-15.1 requires the `stagesCompleted` count; `R-1.11`'s victory clause (a) defines a stage completion as a Classic victory.

| Field | Type | Default | Rule |
|---|---|---|---|
| `stages` | `Record<StageId, { completed: boolean; firstCompletedAt?: number }>` | `{}` | `R-1.11`'s victory clause (a) |

`StageId` is a content id string taken from `content/maps`; for MVP the single campaign stage, whose id is the shipped map record's own — `map_verdant_wilds` (the record owns its id, and the save layer references it rather than carrying a second copy). MVP populates exactly one entry, set to `completed: true` on the first Classic **victory**; that entry carries `completed` alone, because the settle which writes it is a pure, clock-free transform (§6.3) and `firstCompletedAt` is the optional half of the shape. `statistics.stagesCompleted` must equal the count of entries with `completed: true`; §7.4 enforces this invariant on load (in the direction that repairs the counter from the set, never the reverse). No MVP UI reads the per-stage flags; they exist because init brief §18 names completed stages as persisted data and because the count needs an authoritative home.

### 2.6 D6 Settings

| Field | Type | Default | Rule |
|---|---|---|---|
| `camSensitivity` | `number` (float, clamped to the `R-4.2` range) | `1.0` | R-4.2 |
| `difficulty` | `"easy" \| "normal" \| "hard"` | `"normal"` | R-11.5 |
| `reduceMotion` | `boolean` | `false` | R-14.11 |
| `locale` | `"en-US" \| "zh-Hant-TW"` | `"en-US"` | §5.2 A5 (UI v2 F9) |
| `highContrastHud` | `boolean` | `false` | §5.2 A5 (UI v2 §8) |
| `masterVolume` | `number` in `[0, 1]` | `AUDIO_DEFAULT_MASTER` | §5.2 A5 (`DECISIONS.md` D-540, R-31.3) |
| `musicVolume` | `number` in `[0, 1]` | `AUDIO_DEFAULT_MUSIC` | §5.2 A5 (D-540, R-31.3) |
| `sfxVolume` | `number` in `[0, 1]` | `AUDIO_DEFAULT_SFX` | §5.2 A5 (D-540, R-31.3) |
| `audioMuted` | `boolean` | `false` | §5.2 A5 (D-540, R-31.2) |
| `shakeIntensity` | `number` in `[0, 1]` | `SHAKE_INTENSITY_DEFAULT` | §5.2 A5 (`DECISIONS.md` D-551, R-28.15) |
| `bloom` | `boolean` | `BLOOM_SETTING_DEFAULT` | §5.2 A5 (D-551, R-29.14) |
| `damageNumbers` | `boolean` | `DAMAGE_NUMBERS_DEFAULT` | §5.2 A5 (D-551, R-24.16) |
| `cameraDistance` | `number` in `[0.8, 1.25]` | `CAM_DISTANCE_SCALE_DEFAULT` | §5.2 A5 (D-551, R-4.14) |

Stored in a **separate record** (§3, §10). The first three are the settings 10-modules §10 lists as owned by `services/settings`; `locale` and `highContrastHud` are the UI v2 additions (§5.2 A5). The durable copy is this domain, and `services/settings` is the in-memory read surface. Only `reduceMotion` reaches the sim (via `RunConfig` at run start, R-14.11); `locale` and `highContrastHud` never reach a run or the `R-16.5` hash; the sim never reads the save.

### 2.7 D7 Achievements — reserved, empty

Init brief §18 lists "Achievements" among the persisted set, but MVP scope (brief §20.1) contains no achievement content, R-15.1 defines no achievement statistic, and `05-progression-meta.md` §12 places achievements **out of MVP** with no evaluation path. Decision (resolving 05 Q-5.J):

- The profile reserves a single namespaced, **always-empty** field `achievements: {}` with its own `schemaVersion` in the envelope.
- It has **no code path, no counter, no UI**. It is a schema reservation so a future addition is additive (a new key inside an existing domain) rather than a save-version bump. Reserving a *field* is not a placeholder module and not fake functionality (AGENTS.md §5): nothing renders it and nothing reads it.
- If a later pass adds achievements, the minimal model is the one 05 §12 sketches (one-way boolean set, evaluated per settle) — **not** designed here.

### 2.8 What is NOT persisted, and why

| Not persisted | Why | Cites |
|---|---|---|
| In-flight run state (positions, velocity, health, cooldowns, XP total, level, ability slots, applied-upgrade counts, spawn budget, boss/stage FSM) | Run-scoped; destroyed at run end; reconstructible only in tests from `(runSeed, inputTape, contentVersion)` | 05 §1.1; `02-simulation.md` §10.3 |
| RNG stream states (any of the 5) | Run-scoped; reconstructed by replay from `runSeed`, not stored as a save | R-16.1; `02-simulation.md` §7.3 |
| Replay tapes / input tapes | A test artefact, not player data; distinct from the save | `02-simulation.md` §7.3, §10.3; §1.2 above |
| Replay state hash | A determinism assertion, not player data | R-16.5; §1.2 above |
| Transient UI state (open overlay, hover, menu pane, tooltip, level-up candidate cards) | UI-only Zustand state, owned by `ui/store`; not durable | 10-modules §10 |
| Per-run `RunStats` (05 §11.1) | Folds into D4 at settle, then discarded with the run | 05 §11.3 |
| The `RunResult` payload itself | Already folded into D1/D3/D4/D5 by the settle transaction; only `lastSettledRunId` (§11) is kept. A display copy of a finished run's summary is kept apart, in the play history record (§17), which no settle reads | 05 §8.2; §17 |
| Run-scoped reroll/banish budgets, banished-upgrade set | Run-scoped | R-9.10; 05 §1.1 |
| **Any run-scoped value inside D8** — e.g. a character's in-progress score, its current tier *progress within this run*, its live combination state | **D8 stores only folds of a finished run** (a best, a count, a settled tier); a run-scoped value in D8 is forbidden by §2.9.2 | §2.9.2; §1.1 above |
| Content records | Never embedded in a save; the save holds **ids** and a `contentVersion` reference | 11 §7.2 |

### 2.9 D8 The per-character durable tier — account-durable, character-scoped

**Why a third tier exists.** `05-progression-meta.md` §1.1 fixes two lanes — **run-scoped** and **durable** — and this document's §2 serialises exactly the durable lane. The owner's instruction names a third: progression that lives *"in the user's character **and** account"*. That is neither of the two existing lanes:

| Lane | Lifetime | Scope | Where it lives |
|---|---|---|---|
| Run-scoped (05 §1.1) | one run | the run | nowhere durable — §1.1 above |
| Account-durable (D1–D5, D7) | the profile | the whole account | `profile` record |
| **Character-durable (D8, new)** | **the profile — survives a reload** | **one creature, not the account** | **the `characters` store (§3.3)** |

> **Guest-mode note.** The two durable lanes are asymmetric on the guest path: an **unconverted** guest-session run writes the **character-durable** lane (this table's third row) and writes **none** of the account-durable lane; a run converted at its results step (T6) writes both (§8.1.2). Nothing in this section's lane definitions changes — §8.1.2 states which lane survives a guest run and why. `05` §17 defines what the rank lane holds and `05` §17.7 governs how it may be presented; both are cited there, not restated here.

The gap this closes, verified on disk before this change: `ProfileDoc` (§5.1) carries `currency`, `metaUpgrades`, `unlocks`, `statistics`, `progress`, `achievements` and `lastSettledRunId` — **every one of them account-wide**. There was no per-character attachment anywhere in the schema, so a creature's own progression had no home that was durable.

**What D8 is, and what it is not.**

- **It is durable.** A character-tier record survives reload, crash and restart, on the same §1.3 durability goal as the account tier.
- **It is character-scoped.** Each entry belongs to exactly one creature id, not to the profile. Two creatures carry two independent entries; buying into one does not move the other.
- **It is *not* run-scoped.** Nothing in D8 may be a value that a run produces and that dies at run end. `§2.9.2` states this as a hard rule, because a per-character tier is exactly the schema that tempts a designer to persist per-run state.
- **It is *not* account-wide statistics.** `bestRunScore` and `bestSurvivalTimeS` (D4, R-15.1, R-1.13) stay account-wide and are **not** duplicated per character. `§2.9.3` says which of the two a per-character best belongs to.
- **What a character's *rank* is, and what earns a tier entry, are `05`'s** (`05` owns *what* is durable and *when*; `01` owns every number). This section owns only **where the bytes live**, the **key**, the **default**, and the **failure behaviour**.

#### 2.9.1 D8 shape

| Field | Type | Default | Rule |
|---|---|---|---|
| `bestRunScore` | `number` (int ≥ 0) | `0` | personal record; mirrors D4's account-wide field for this creature only |
| `bestSurvivalTimeS` | `number` (float ≥ 0) | `0` | personal record; as above |
| `runsCompleted` | `number` (int ≥ 0) | `0` | per-character run count; **never** summed into D4 (that is `statistics.totalRuns`) |
| `tier` | `number` (int ≥ 0) | `0` | **the per-character durable tier the owner asked for** |

`tier` is typed as a plain non-negative integer with default `0` **and no upper bound declared here**, because the tier *names, thresholds and effects* are `05`'s (owner's scoping choice (b): "a per-character durable tier") and the numbers are `01`'s. This document does not invent a cap; a cap, if `05`/`01` declares one, arrives as an `R-*` ID and is cited here by that ID rather than restated (AGENTS.md §1). **Escalation E-12.1 records this** (`## Escalations`).

#### 2.9.2 D8 must contain nothing run-scoped — the §1.1 rule, restated as a boundary

**`12:21` — *"Run state is not persisted. Ever."* — is not weakened by this section.** D8 is the schema most likely to test that rule, so the test is stated explicitly:

| If a candidate D8 field is… | Then it |
|---|---|
| a run's positions, velocity, health, cooldowns, XP total, level, ability slots, applied-upgrade counts, spawn budget, boss/stage FSM | **is not a D8 field.** It is run-scoped (05 §1.1) and §1.1 above governs it. |
| `runSeed`, any of the RNG stream states | **is not a D8 field** (R-16.1; `02-simulation.md` §7.3). |
| a per-run reroll/banish budget or the banished-upgrade set | **is not a D8 field** (R-9.10; 05 §1.1). |
| an **aggregate of a finished run** — a best, a count, a highest achieved tier | **is a legal D8 field**, because it is a *result* (05 §6), not run state. It is written at settle (§8.1's T1, or its T5-alone case on guest runs, §8.1.2). |

The permitted shape is therefore exactly the shape D1–D5 already have: **a fold of the frozen `RunResult`, written once at settle.** D8 adds no checkpoint, no per-tick write, and no resume path. **If a future per-character feature wants to persist anything run-scoped, it stops here and escalates** (AGENTS.md §8) — it does not extend D8.

#### 2.9.3 Which bests are per-character, and which stay account-wide

The same run end updates **both** tiers, and this document must say which number goes where so the two cannot drift:

- **`statistics.bestRunScore` / `bestSurvivalTimeS` (D4)** — account-wide, unchanged, R-15.1/R-1.13, and the *only* fields the hub's statistics screen reads. They are the maximum across **all** characters.
- **`characters[id].bestRunScore` / `bestSurvivalTimeS` (D8)** — the maximum for **that creature only**.
- **Invariant (§5.4):** `statistics.bestRunScore == max over all D8 entries of bestRunScore`, and likewise for survival time — repaired in the direction that recomputes the **account** figure from the per-character set. D4 stays the single account-wide source; D8 is a finer slice of it, never a competing one. The equality holds over **banked** entries only: guest-only entries sit outside its range, and a D8 value above the account best is **log-only** (§5.4's max row is the operative form).
- **`totalRuns`** stays account-wide (R-15.1); `characters[id].runsCompleted` is the per-character slice. The same max/sum relationship does **not** apply to a sum (a run belongs to one character at a time), so `statistics.totalRuns == Σ characters[*].runsCompleted` holds **only** once every settled run has recorded its character id. `§5.4` states the weaker, always-true form that is safe to enforce in MVP. That weaker form is a stated inequality that is **not repaired**: §5.4's count row is log-only.

---

## 3. Storage layout

`services/save/save-service.ts` is the **only** module that opens IndexedDB (R-18.8; 10-modules §10 "Durable save state"). It uses `idb` (charter §2.5). No other module — not `sim`, not `render`, not `ui` — may call `indexedDB` or import `idb` (IR-10; 10-modules §6.1).

### 3.1 One record or one record per domain — the decision

**S3.1 (decision): three record *kinds*, not eight.** The six account-wide progression domains (D1–D5, D7) live in **one** `profile` record; settings (D6) live in **one** `settings` record; the per-character tier (D8) lives in **one record per character** in the `characters` store, keyed by character id. Justification:

1. **Atomicity is the requirement, not granularity.** D1–D5 mutate together, always: a single settle transaction writes Essence + unlocks + statistics + progress + `lastSettledRunId` as a unit (05 §8.2, R-18.8), and a purchase writes Essence + one meta level as a unit (05 §9.4). If these lived in five records, "one transaction" would mean a five-store transaction whose partial failure modes are strictly worse than one store's. One record makes the atomic unit the same as the logical unit.
2. **Load is all-or-nothing anyway.** Every progression domain is read at bootstrap and held in memory (§3.4); nothing requires loading one domain without another. Per-domain records would buy no lazy-load benefit at MVP scale (the whole profile is a few hundred bytes).
3. **The cost of one record is a wider write.** Mitigated because writes are event-driven and rare (R-18.8, §8), not per-frame; rewriting the whole profile on a purchase is well within budget.
4. **Settings are split out for an independent reason** — a corrupt settings record must not take progression with it (§10). That is the one axis on which separation earns its cost; splitting further does not.
5. **D8 is a third kind for a *third* independent reason** — its record is keyed by a *character id*, not a fixed string, and its writes are per-character while D1–D5's are per-account (§3.3). It is emphatically **not** a per-domain split of D1–D5's shape (which S3.2 rejects): D8 is one record **per character**, not one record per field-group, and its justification is §3.3.1's four reasons rather than this list's.

**S3.2 (rejected): one record per domain.** Rejected because it converts a one-store atomic transaction into a multi-store one for no benefit (§3.1.1), and because it invites per-domain load partiality that no MVP consumer needs.

### 3.2 Object stores, keys, and slots

A single IndexedDB database, at version 2 (`SAVE_DB_VERSION`; version 2 added the two `history` stores, §17, and the upgrade creates any missing store), created lazily on first write: Laziness is about **records**, not the connection: opening a cold database — through a read door as well as a write — creates the empty database and its empty object stores, and that open writes no record; an empty store reads as a missing record, which is §7.3's missing-record default.

| Object store | Key | Holds | Purpose |
|---|---|---|---|
| `profile` | `"local"` | the `SaveEnvelope<ProfileDoc>` (§4) | the live profile |
| `profile_backup` | `"local"` | the previous good `SaveEnvelope<ProfileDoc>` | one-deep backup for recovery (§9) |
| `settings` | `"local"` | the `SaveEnvelope<SettingsDoc>` (§4) | player settings |
| `settings_backup` | `"local"` | the previous good settings envelope | one-deep backup (§9, §10) |
| `quarantine` | auto-increment | a rejected envelope plus `{ reason, at }` | preserves an unmigratable/corrupt record for debugging without blocking a fresh start (§7, §9) |
| `characters` | **character content id** | a `SaveEnvelope<CharacterDoc>` (§4) per character | the per-character durable tier (D8, §2.9) |
| `characters_backup` | **character content id** | the previous good `SaveEnvelope<CharacterDoc>` for that id | one-deep backup for the character tier (§9, §9.6) |
| `history` | `"local"` | the `SaveEnvelope<HistoryDoc>` (§17) | the play history: finished runs, newest first |
| `history_backup` | `"local"` | the previous good history envelope | one-deep backup (§9, §17) |

- **Key scheme.** One fixed string key `"local"` per store for `profile`/`profile_backup`/`settings`/`settings_backup`; **one key per character id** in `characters`/`characters_backup`. MVP is a **single local profile** (no accounts, brief §20; `17` §3); an account-scoped key is the future-sync seam (§12) and is **not** built. *(The per-record keys in the two `characters*` stores are **record** keys within the one local profile, not account scoping — see §3.3.)*
- **`ContentVersion` / id references.** The database name and the object-store names are stable and independent of `contentVersion`; a content change never renames a store. **This is what makes the `characters` store's key stable across a content rename in the store-name sense — but not in the key-value sense; §3.3.4 states the risk plainly.**
- **Quarantine cap.** At most `SAVE_QUARANTINE_MAX = 3` quarantined entries are retained (oldest evicted); it is a debug aid, not a feature, and no UI reads it in MVP.

### 3.3 D8 storage — a separate store, keyed by character id

**S3.3 (decision): a new object store (`characters` + `characters_backup`), keyed by the character's content id — not a map inside `ProfileDoc`, and not one store for the whole character set.**

#### 3.3.1 Why a separate store rather than a field inside `ProfileDoc`

A map field (`characters: Record<CharacterId, CharacterDoc>`) inside `ProfileDoc` was the smaller change and was rejected. The four reasons, in the order that decided it:

1. **Written when nothing else is.** A rank/personal-record update (§6.9, §8.1 T5) touches **one character's** entry and no account-wide field. A map inside `ProfileDoc` would make every such write rewrite the entire account profile — Essence, unlocks, meta levels, statistics, progress — under a new `integrity` value and a new `updatedAt`. That widens the blast radius of a low-value write across the highest-value data in the save. A separate record makes the atomic unit the same as the logical unit — the §3.1.1 principle, applied to a new axis.
2. **Blast-radius isolation, the §10.1 argument.** The same argument that splits `settings` out of `ProfileDoc` (§10.1.1) applies with more force here: a corrupt or unmigratable character record must fall back to that character's default **without taking the account's Essence, unlocks and meta levels with it**. As a map field, a structural failure in D8 is a failure in `ProfileDoc` — the one record the whole game depends on.
3. **The key is the character id.** `characters` natively keys by content id; a map field would nest a `Record<string, …>` inside an envelope whose key is the fixed string `"local"`, so a per-character read or write would deserialise and reserialise every other character's entry to reach one. Keying by id makes "read one character's tier" a single `get(charId)`.
4. **The store name is stable; the record key is the identity.** `12` §3.2's rule — *"the database name and the object-store names are stable and independent of `contentVersion`; a content change never renames a store"* — is honoured exactly: `characters` is a stable store name, and the **record key** varies. A map field would not have changed that rule, but it would have hidden an id-keyed structure inside a store whose key scheme is documented as one fixed string, which is the kind of undocumented exception this document exists to prevent.

**S3.3 (rejected alternative): one store for the whole character set, holding a single `{ [charId]: CharacterDoc }` value.** Rejected for reason 1 and reason 3: it re-creates the wide-write and whole-set-deserialise problems of the map field while gaining nothing from the store split except a name.

#### 3.3.2 Per-record atomicity — what replaces the one-store transaction

`§8.3`'s write ordering generalises unchanged, **per key**:

```
tx = db.transaction(["characters", "characters_backup"], "readwrite")
  old = await tx.objectStore("characters").get(charId)            // 1. current value for THIS id
  await tx.objectStore("characters_backup").put(old, charId)       // 2. promote to the backup slot
  await tx.objectStore("characters").put(next, charId)             // 3. write the new envelope
  await tx.done                                                    // 4. commit — all or nothing
```

- Each character's record is **independently atomic**. A crash mid-write leaves the prior committed value for that id intact; it cannot touch any other character's entry, and it cannot touch `profile`.
- **The character tier never needs a multi-store transaction.** A settle (T1) writes the account profile and the character's record — see §6.9 for why these are two transactions and not one, and what that ordering guarantees.
- **One writer.** `services/save/save-service.ts` remains the sole opener of `characters`/`characters_backup` (R-18.8; `IR-10`; 10-modules §3.2, §6.1). Adding a store adds **no second writer** — this is the §8.4 discipline unchanged. *(Hard rule restated: the single-writer rule stands.)*

#### 3.3.3 Keying decision — the character's content id, and why

**Keyed by the `CharacterDef.id`** — the content id `11-content-schemas.md` §5.1 declares (`id: string`, its example `"emberling"`), the same id `01` R-15.7 and `05` §10.5/§10.6 fix for the MVP roster, and the id `D3` (`unlocks.ownedCreatureIds`) already uses. **No new id type is invented here** — `11` §5.1 owns the record and `10` owns content registration; this document consumes the id as a plain string exactly as §3.2 says saves hold ids.

- **Why the content id and not `modelId`.** `16-object-specs.md` §2.1/§5.18.4 and `11` §5.18.5 item 25 record that the content→presentation **join was broken**: content carries `modelId` while the object roster keys by `objectId`, and `16` D-9/D-10 record that almost no MVP `modelId` is authored (`basic_crawler` carries `"TBD"`). Keying D8 by `modelId` would key durable player data by a field that is currently unauthored and explicitly `"TBD"`. **Keying by the content id is the only choice that is populated today.** (`16` D-3 is resolved and kept as a tombstone; it does not change this.)
- **Why the content id and not a positional index.** A saved position breaks the moment content is reordered; that is the §1.1-class defect (silent identity drift).
- **Why the content id and not a display name.** `11` §7.3: *"Renaming is by `name`/`displayName`, not by `id`. Display text is free to change; the id is identity."*

#### 3.3.4 The risk in keying by content id — stated plainly (the `16` D-16 case)

**Content ids are stable *within a shipped build*, and a rename is a delete + add, not an edit.** `11` §7.3 states it outright:

> *"Content ids are stable forever within a shipped build's lifetime. A released id is never repurposed to mean a different thing, and is never silently reused for a new record. Renaming an id is a **delete + add**, and is treated as a save-breaking change."*

So the risk is **real but bounded**, and it has two halves:

1. **A rename orphans the entry.** Under `11` §7.3, `guardian_rootbeast` → `guardian_verdant` (the discrepancy `16` D-16 and `11` §5.18.5 item 27 both escalate and **neither resolves**) is not a rename at all: it is a delete of one id plus an add of another. If a *character* id were ever renamed that way, an existing `characters["old_id"]` entry would be **unreachable** from the new id — the record stays on disk, but nothing reads it, and the player's tier for that creature is silently gone. **For the MVP's three creature ids this has not happened:** `emberling`, `aquafin`, `thornback` are the same strings in `01` R-15.7, `05` §10.5/§10.6, `11` §5.1's example, and `16` §4.1. **The known live discrepancy is a *boss* id, which is not a D8 key.** Whereas a boss id keys `progress.stages`/unlock conditions only.
2. **The mitigation is the content-migration table that already exists, not a new mechanism.** `§6.6` (`S6.6`, `CONTENT_ID_MIGRATIONS`) is *"the sole mechanism by which an id in a save may change"* (11 §7.4). D8 is a **third id-bearing domain** and is folded into it: `§6.6.1` adds D8 keys to the pre-validation id pass. With no table entry the downgrade is a repairable drop (`§6.10`), not a crash — so a rename is never fatal, only lossy, and the lossy case is the same bounded, logged, no-refund case `§9.4` already accepts for a dropped meta-upgrade key.

**Therefore: keying by content id is safe enough for MVP *because* the failure mode is already covered by §6.6's table and §6.10's drop rule — not because renames do not happen.** If a *character* id ever needs to change, the answer is a table entry, and the first entry in that table is a decision `§6.6`'s `## Deferred` #4 already holds open.

#### 3.3.5 Orphan policy — prune, retain, or migrate

A keyed map can orphan an entry; three policy questions follow, answered separately because they have different answers:

| Question | Policy | Why |
|---|---|---|
| A **character id in D8 that no longer resolves** in the running registry | **Repair-with-defaults: drop the entry** (logged), after the §6.6 migration-table pass has had its chance to rewrite it | Mirrors §6.6.3's rule for a dropped `unlocks.ownedCreatureIds` entry and §6.6.1's meta-id rule: a dangling id is a **content-authoring error**, not a player's fault, and is repaired silently rather than made fatal (§7.3 class F3) |
| A **D8 entry whose character exists but is not owned** — `unlocks.ownedCreatureIds` does not contain the key | **Retain it.** Do **not** prune on load | Unlocks are one-way and never revoked (R-15.7), so this state is only reachable by a repair that dropped an unlock (a content error) or by a hand-edited save. Dropping the entry would convert a **recoverable** content error into **permanent** player-data loss. Retaining is the smaller, reversible option (AGENTS.md §8); the §5.4 invariant re-adds a resolvable owned creature instead |
| A **D8 entry whose character was deleted from content and has a §6.6 migration entry** | **Migrate the key** via `CONTENT_ID_MIGRATIONS` before validation; if the target key already exists, **keep the higher of the two values per field** | The table is the sole rename path (11 §7.4). The merge rule is stated because two entries can collide after a rename, and the tie-break must be deterministic and generous to the player rather than "last one wins" |
| **`"emberling"` absent from D8** on load | **Not an error.** Fill with the D8 default (`§5.3`) | Every domain tolerates absence via defaults (§7.2/§7.4). The starter is granted by D3's invariant (§5.4); D8 follows it |

**No pruning runs on a timer or in the background.** Orphans are handled **only** in the load pipeline's repair step (§7.1 step 6), for the same reason §9.1 gives: *"there is no automatic background corruption scan; detection is entirely on load."* A background sweep would be a second writer path and a scope the brief does not ask for.

### 3.4 The in-memory cache and its invalidation

- **One cached copy.** `SaveService` holds the loaded `ProfileDoc` and `SettingsDoc` in memory after `loadProfile()`. All synchronous reads (`peekProfile`, used by `app/hub`'s `HubPort`, which the hub screens read) come from this cache; no reader opens IndexedDB.
- **The character tier is cached too, and lazily.** `CharacterDoc` (D8) is **not** loaded at bootstrap for every character; it is read on demand — at character select (the preview), and at settle for the character that ran. The cache holds a `Map<CharacterId, CharacterDoc>` of the entries actually touched this session. This is the one place the load is **not** all-or-nothing (§3.1.2), because the whole point of per-character records is that a profile with three creatures does not have to parse all three to play one. A cache miss reads one key from one store; misses are non-atomic with respect to each other and never need to be.
- **Mutated in place, then persisted.** A settle, purchase or tier update mutates the cached document(s) and then enqueues a write (§8.2). The cache is the read model; IndexedDB is the durable copy.
- **Invalidation points** (the complete list):
  1. **App bootstrap** — the cache is populated fresh from IndexedDB (`loadProfile`), running the load pipeline (§7).
  2. **Failed write** — if a write rejects, the in-memory mutation that produced it is **rolled back** to the last committed snapshot, and the cache re-reads from disk (§8.4). The cache is never left ahead of durable state on a failed write.
  3. **Migration on load** — after a successful migration the cache holds the migrated form and a write-back is enqueued (§6.5); until that write commits, a reload would re-migrate from the old record, which is idempotent (§6.3).
- **Not an invalidation point: multi-tab.** MVP assumes **one tab**. A second tab reads the profile once at its own bootstrap and does **not** observe another tab's writes (§9.5). Cross-tab coherence is Deferred; no storage event listener, no leader election, is built (`10-modules.md` introduces none).

### 3.5 Bridging async storage and the synchronous sim at run end

The sim runs synchronously at a fixed 1/60 s step and **cannot await IndexedDB** (`02-simulation.md` §3.1; the sim must stay headless and timer-free). The bridge is the sequence below, and it is exact:

**Two distinct artifacts cross this boundary, and they must not be conflated.** `02-simulation.md` §8.2 is the owner of the event catalogue and its payloads are frozen there; `05-progression-meta.md` §6 owns the `RunResult` **type**. The catalogue's `RunEnded` row declares `outcome: 'victory'|'failure'|'abandoned', runTimeS, tick` — **it does not carry a `RunResult`**, and no catalogue row does: `RunResult` is a `sim` payload type (`05` §6), never an event field. The payload reaches the app layer as a **published read**, not as an event field:

1. The run reaches `RUN_RESULTS`. The sim emits `RunEnded` — the declared payload `{outcome, runTimeS, tick}` (`02-simulation.md` §8.2) — into the per-tick event buffer (`02-simulation.md` §8.3) and freezes (`R-14.10`). **The sim never calls the save service and never awaits a promise.**
2. `RunResultSystem` computes and freezes the `RunResult` **synchronously**, inside the tick (05 §6.4). The payload does not touch storage. It is read from `sim/progression/run-result` (10-modules §3.2) by the app layer as a **frozen in-memory payload** — it is **not** an event field, because `02`'s catalogue carries no such field.
3. The tick completes and the buffer swaps to the read buffer (`02-simulation.md` §8.3). On the **app side** (`app/run`), the drained `RunEnded` event is **the trigger**; the `RunResult` it pairs with is the frozen payload read in step 2. `app/run` hands that payload to `SaveService.settleRun(result)` — an `async` call returning a promise (the `SaveBoundary.settleRun` shape, 10-modules §11).
4. **What the sim does while the write is in flight: nothing.** The session is `RUN_RESULTS`, where only `CleanupSystem` ticks (`02-simulation.md` §6) and no sim mutation occurs. The sim has no reference to the promise and cannot observe it.
5. The results screen renders **immediately** from the frozen in-memory `RunResult` — the Essence earned, unlocks earned, and run stats are all already in the payload (05 §6), so no round-trip is needed to show results. The updated durable balance, if displayed, updates when the settle promise resolves.
6. If the player starts a new run (or returns to the hub) before the settle resolves, `app/run` **awaits the pending settle promise** before tearing down the run context. The L6 composition root owns this ordering; the sim and the save service never coordinate directly (IR-12).
7. On resolve, `SaveService` **emits `RunResultCommitted`** — the catalogue's declared payload `runId: u32, essenceAdded: f64, newBalance: f64` (`02-simulation.md` §8.2, lane D row) — to L4/L5/L6 consumers. This is a **lane-D event, and `12` is its producer**: it is emitted on commit completion, **not** into the per-tick buffer, and it carries **no `tick`** (`02` §8.1.1: *"a commit has no tick order"*). The payload shape is the catalogue's, not this document's; §8 of this document states the one-transaction invariant the emission depends on.

**A1 — the `RunResultCommitted` question, settled.** `02` §8.2 is the frozen owner of the event catalogue (`AGENTS.md` §1), and its owner has now **added `RunResultCommitted` as a lane-D event** with the authoritative payload `runId: u32, essenceAdded: f64, newBalance: f64` (`02` §8.2, "Durable outcomes (lane D, §8.1.1)"). The question this document had to answer was whether `12` needs a second event at all; the answer is now **yes, and it is a catalogue event, not a promise side-channel** — so `12` conforms to it as its producer rather than inventing or avoiding it:

- **The two artifacts are distinct, and this document keeps them distinct.** `RunEnded` (lane S) is the sim's **run-end trigger** and carries `{outcome, runTimeS, tick}` — **no `RunResult`** (`02` §8.2). The `RunResult` **type** is `05` §6's, computed and frozen in-tick by `RunResultSystem` (`05` §6.4) and read by `app/run` as a frozen in-memory payload. `RunResultCommitted` (lane D) is the **save layer's commit notification**, emitted by `SaveService` after the settle transaction commits. Three artifacts, three owners, no overlap.
- **`12`'s obligation is the producer's, and it is narrow.** `SaveService` emits exactly this event **on commit completion**, once per settled run, with the catalogue's field names and types (`runId` as `u32`; `essenceAdded`, `newBalance` as `f64`). It does **not** emit into the per-tick buffer, and the payload carries **no `tick`** — both are the catalogue's lane-D discipline (§8.1.1), not a local choice.
- **The lane rule constrains who may consume it, not whether it exists.** Lane-D events may be subscribed to by L4 `render`, L5 `ui`, L6 `app`, and **never** by L2 `sim` or L1 `content` (`02` §8.1.1). `12` therefore emits for the UI and never routes a durable outcome back into the simulation. This is what keeps the settle's wall-clock write out of the replay contract: because no durable outcome can reach the sim, the wall-clock prohibition (`R-16.3` — no `Date.now`/`performance.now` inside `sim`; time comes only from the tick counter) is not weakened by a write that happens on wall-clock time, and the replay state hash (`R-16.5`) consequently covers sim state only and never a commit.
- **What this document does *not* own.** The event's name, its payload shape, its lane, and its delivery discipline are all `02` §8.2/§8.1.1's. If the catalogue entry changes, `12` conforms to the new row and changes nothing else. **This document owns only the internal state machine** (`UNSETTLED → SETTLING → SETTLED`, §11) whose `SETTLING → SETTLED` transition is *what causes* the emission, and the single-transaction invariant (§8.3) that makes "after commit" a well-defined instant.
- **The `05` declaration is the stale side.** `05` §8.2 and §1.2 name this event with a shape that predates the catalogue row; `02` §8.2 explicitly records that `05`'s declarations "are the stale side and conform to this table". Conforming `05` is `05`'s edit, not a change requested here — this document simply does not restate `05`'s wording. **No `12` code path defines an event name of its own**, and the earlier promise-result reading of this step is withdrawn: the commit notification is the catalogue event above.

The key sentence: **the payload crosses once, at the app layer, after the producing tick; the sim neither blocks on nor observes the write.**

---

## 4. The save envelope

Every record is wrapped in an envelope. The envelope is the unit of integrity, versioning, and recovery; the payload inside is a domain document (§5).

```ts
// services/save/types.ts — type sketch only
interface SaveEnvelope<T> {
  saveVersion: string;                 // "major.minor" — the SAVE contract version (§6.1)
  domainSchemas: Record<string, string>; // { currency: "1.1", unlocks: "1.1", ... } — per-domain (§6.2)
  contentVersion: string;              // the registry fingerprint the save was created under (11 §7.2, R-16.8)
  createdAt: number;                   // epoch ms, wall-clock at first creation (never read by the sim)
  updatedAt: number;                   // epoch ms, wall-clock at last write
  integrity: {
    algo: "fnv1a64";                   // the same family as the replay hash (R-16.5), chosen for zero-dependency parity
    value: string;                     // 16-hex-digit checksum over the canonical payload
  };
  payload: T;                          // the domain document (§5)
}
```

### 4.1 Why these fields

- **`saveVersion`** — the version of the *save schema* itself (envelope + document shape). It is what §6 migrates on.
- **`domainSchemas`** — which `schemaVersion` each domain was authored against, so a future per-domain migration can be targeted. It mirrors `11-content-schemas.md` §4.2's per-collection `schemaVersion` concept, applied to save domains rather than content collections.
- **`contentVersion`** — a *reference*, not a copy: the save records the content registry fingerprint it was created under (11 §7.2) so the loader can report a mismatch and so the content-migration table (§6.6) can be consulted. It is **not** re-hashed into anything the sim uses; the replay hash's use of `contentVersion` (R-16.8) is a separate, independent fold (see §1.2).
- **`createdAt` / `updatedAt`** — wall-clock timestamps for diagnostics and the future-sync seam only. **The sim never reads them** (R-16.3 forbids wall-clock in sim; these live in L3 and never cross down).
- **`integrity`** — see §4.2.

### 4.2 What the integrity check actually buys — and what it does not

The checksum is computed over a **canonical serialisation** of `payload` with a 64-bit FNV-1a, chosen so the save service carries no cryptographic dependency and shares the hashing family R-16.5 already names (FNV-1a/xxHash64) — **the algorithm family, not a shared byte-mapping, and it lives in `sim`, not `core`**: the primitive is `src/sim/hash/fnv1a64.ts`, and the save layer folds its own octets in `src/services/save/integrity.ts`, because §1.2 is clear that a save record is not the replay tape (the sim folds UTF-16 code units, save folds UTF-8 bytes). *Canonical* is a named scheme, not a description: **RFC 8785, the JSON Canonicalization Scheme (JCS)** — its §3.2.3 is the "deterministic key order" the parenthetical used to gesture at (recursive, by raw unescaped UTF-16 code-unit value; array element order preserved, nested objects still sorted), its §3.2.2.3 is the number form (ECMA-262 `String(n)`, so an integer-valued double renders `612` where §4.3's example prints `612.0`), and its §3.2.4 fixes the encoding as **UTF-8**. Two things the old wording left unworried, both settled in review: **(a) the scheme renders, it does not declare** — "integers where integers are declared" is **not** a JCS property (a legal `9800.5` renders as `9800.5`); it is §7.4's repair-with-defaults (the F3 row at `:851`, which is what `validate.ts`'s int rung cites; `:879` covers the value that has stopped being an integer past 2^53−1) applied before a payload is written, and the digest is computed only afterwards. **(b) the mandated error inputs are rejected at encode time, never coerced**: a lone surrogate (§3.2.2.2) and a non-finite number (§3.2.2.3) are the scheme's own MUST-error cases; the rest of the rejected set — `undefined`, functions, symbols, BigInt, array holes, and the exotic objects whose state is not in own enumerable properties — sits outside the domain because of **the I-JSON/JSON data model plus this build's ruling**, not RFC 7493's text: RFC 7493, which RFC 8785 §1 names as its input constraint, constrains the JSON *text* (duplicate member names, sequences that cannot be represented in UTF-8, numbers outside IEEE-754 range) and says nothing about ECMAScript values that are not JSON at all. Key-based serialization would emit `{}` for every one of those exotics and hand two different documents one digest, so each MUST throw naming the field path (the loud side of §7.4 `:882`, matching `constructEnvelope`).

**It buys:** detection of a truncated, partially-committed, or bit-flipped **payload** — i.e. it distinguishes "this payload decodes but is not the payload we wrote" from "this payload is intact". It is the trigger for the recovery path (§9). **The word is `payload`, not `record`**: the checksum input is `payload` and nothing else, so the envelope's header fields — `saveVersion`, `domainSchemas`, `contentVersion`, `createdAt`, `updatedAt` — sit outside it. A flipped byte in `saveVersion` is not detected *by this check*; it is caught by the decode gate (§7.1 step 1: a header that is not an object, a `saveVersion` that is not `major.minor`, an `integrity` that is not the shape §4 sketches → F2, §7.4 `:874`) and by §7's validation of what the header claims. Crediting the checksum with the header overstates it on precisely the field a corrupt-byte story has to get right — the one that decides whether migration runs at all.

**It does not buy, and must not be described as buying:**

- **Authenticity or tamper-resistance.** A local single-player save can be edited by the player; the checksum is not a signature and there is no secret key. MVP has no accounts, no leaderboards, no PvP (brief §20), so a tampered save harms only its owner. **This is acceptable and stated deliberately** (AGENTS.md §6 honesty). **Applied to D8 (§5.5.3): the local rank is a personal record, this argument holds while the rank stays personal, and stops holding once a rank is compared between players, which needs a server (`19-client-security.md` §6; `17` §3). The client-side rank must never be described as an anti-cheat mechanism.**
- **Schema validity.** A correct checksum says the bytes match what was written, not that the payload is well-formed. Validation is a separate pipeline step (§7).
- **Protection against a bug that writes a wrong-but-consistent value.** If the code computes a bad profile and checksums it, the checksum passes. Only validation of the payload's invariants (§7.4) catches that.
- **A strong guarantee across engines.** Like `02-simulation.md` §7.4, cross-engine equality is not asserted; the checksum is computed and verified in the same runtime.

### 4.3 Envelope JSON — example

```json
{
  "saveVersion": "1.0",
  "domainSchemas": {
    "currency": "1.0", "metaUpgrades": "1.0", "unlocks": "1.0",
    "statistics": "1.0", "progress": "1.0", "achievements": "1.0"
  },
  "contentVersion": "c7a1f0e2…",
  "createdAt": 1793000000000,
  "updatedAt": 1793040000000,
  "integrity": { "algo": "fnv1a64", "value": "9f2c41ab77de0031" },
  "payload": {
    "currency": { "essenceBalance": 742 },
    "metaUpgrades": { "levels": { "vitality": 3, "power": 2, "agility": 1, "precision": 0, "recovery": 0 } },
    "unlocks": { "ownedCreatureIds": ["aquafin", "emberling"] },
    "statistics": {
      "totalRuns": 14, "totalKills": 4210, "bossesDefeated": 3,
      "stagesCompleted": 1, "creaturesUnlocked": 2, "totalPlaytimeS": 5210.4,
      "bestSurvivalTimeS": 612.0, "bestRunScore": 9800, "totalEssenceEarned": 3140
    },
    "progress": { "stages": { "map_verdant_wilds": { "completed": true } } },
    "achievements": {},
    "lastSettledRunId": 2884109021
  }
}
```

`lastSettledRunId` (§11) rides inside the profile payload. A `settings` record uses the same envelope shape with a different payload (§5.2).

**A D8 record uses the same envelope, with the character id as the store key** (§3.3, §5.1) — the envelope is not narrowed or specialised for D8:

```json
{
  "saveVersion": "1.1",
  "domainSchemas": { "characters": "1.0" },
  "contentVersion": "c7a1f0e2…",
  "createdAt": 1793000000000,
  "updatedAt": 1793040000000,
  "integrity": { "algo": "fnv1a64", "value": "3d81ba0c5f7a2210" },
  "payload": { "bestRunScore": 9800, "bestSurvivalTimeS": 612.0, "runsCompleted": 5, "tier": 2 }
}
```
stored at `characters["emberling"]`, with its previous value at `characters_backup["emberling"]`. **The payload carries no `id` field** — the store key is the identity (§5.1), and the envelope `integrity` covers the payload exactly as it does for the profile (§4.2). **The `domainSchemas` map is per-record and contains only the domains that record holds**; a `characters` entry names `characters` alone, and the profile's map is unchanged by D8's existence (§6.7.5).

---

## 5. Per-domain schemas

The concrete shapes. §2 gave each field's type, default and rule in tables; this section gives the interfaces so a reader has the shapes in one place. Field names are copied **verbatim** from `05-progression-meta.md` §11.1 (statistics) and R-15.5/R-15.7; nothing is renamed.

### 5.1 The profile and character payloads

```ts
// services/save/types.ts — type sketches only (no bodies)

/** D1 */
interface CurrencyDoc { essenceBalance: number; goldBalance: number; }  // int ≥ 0; R-15.4, R-15.10; goldBalance int 0..GOLD_BALANCE_MAX, R-23.17

/** D2 — retired (R-15.15): no type; dropped at 1.6 (§16.2) */

/** D3 */
interface UnlocksDoc { ownedCreatureIds: string[]; }                    // sorted, unique; R-15.7

/** D4 — field names verbatim from 05 §11.1 PersistentStats */
interface StatisticsDoc {
  totalRuns: number;
  totalKills: number;
  bossesDefeated: number;
  stagesCompleted: number;
  creaturesUnlocked: number;            // derived from D3 at load/settle (05 §11.4, 05 Q-5.H)
  totalPlaytimeS: number;
  bestSurvivalTimeS: number;
  bestRunScore: number;
  totalEssenceEarned: number;
}

/** D5 */
interface ProgressDoc { stages: Record<StageId, { completed: boolean; firstCompletedAt?: number }>; }

/** D7 — reserved, empty in MVP (§2.7) */
type AchievementsDoc = Record<never, never>;

/** The profile payload: D1, D3–D5 + D7 + D9 + D10 + the idempotency key (§11) */
interface ProfileDoc {
  currency: CurrencyDoc;
  unlocks: UnlocksDoc;
  statistics: StatisticsDoc;
  progress: ProgressDoc;
  achievements: AchievementsDoc;        // {}
  inventory: InventoryDoc;              // D9, §16.1
  lastSettledRunId: number;             // u32; 0 = no run settled yet (§11)
}

/** D8 — ONE per character, in the `characters` store, keyed by CharacterDef.id (§2.9, §3.3) */
interface CharacterDoc {
  bestRunScore: number;                 // int ≥ 0; personal record for THIS creature
  bestSurvivalTimeS: number;            // float ≥ 0; personal record for THIS creature
  runsCompleted: number;                // int ≥ 0; per-character run count
  tier: number;                         // int ≥ 0; the per-character durable tier (§2.9.1).
                                        // No cap declared here — 05 owns the tier model and 01
                                        // owns the number (Escalation E-12.1). The record's KEY
                                        // is the id; no `id` field is duplicated inside it.
}
```

**D8 is one record per character, and the envelope's key is its identity.** Unlike `ProfileDoc` — where the key is the fixed string `"local"` — a `CharacterDoc` envelope is stored under the character id, so the id is **not** repeated as a field inside the payload (a duplicated identity can disagree with its own key; the key is authoritative).

### 5.2 The settings payload

```ts
// D6 — a separate record (§3, §10)
interface SettingsDoc {
  camSensitivity: number;               // float, clamped to the R-4.2 range
  difficulty: "easy" | "normal" | "hard";  // R-11.5
  reduceMotion: boolean;                // R-14.11
  locale: "en-US" | "zh-Hant-TW";       // UI v2 F9; never read by a run
  highContrastHud: boolean;             // UI v2 §8; never read by a run
  masterVolume: number;                 // R-31.2, [0, 1]; never read by a run
  musicVolume: number;                  // R-31.2, [0, 1]
  sfxVolume: number;                    // R-31.2, [0, 1]
  audioMuted: boolean;                  // R-31.2
  shakeIntensity: number;               // R-28.15, [0, 1]; never read by a run
  bloom: boolean;                       // R-29.14; never read by a run
  damageNumbers: boolean;               // R-24.16; never read by a run
  cameraDistance: number;               // R-4.14, [0.8, 1.25]; never read by a run
}
```

**A5 — this is the complete durable settings set.** It was three fields (nine now: `DECISIONS.md` D-540 adds `masterVolume`, `musicVolume`, `sfxVolume` and `audioMuted`, additive with defaults and no `saveVersion` bump, with the same §7.4 repairs: a missing field is `missing-field-default`, a non-number is `out-of-grammar-defaulted`, a number outside `[0, 1]` is `out-of-range-clamped`, a non-boolean mute is `out-of-grammar-defaulted`; the two bullets after the next describe the earlier counts); the UI v2 amendment (approved by the owner through the UI v2 handoff's §10 amendments, row "§11.1 Adds Language (F9) and High-contrast HUD (§8) — Settings schema") adds `locale` and `highContrastHud`, for five. The paragraph and first bullet below describe the original three; the last bullet records the addition. `12` owns the persisted save schema, so `12` decides what is durable; `08-ui-ux.md` owns the *surfaces* (controls, copy, layout) and the in-memory settings store. The two are related by ownership, not by equal size: `08` §11.1 declares **twelve** settings rows, and the twelve are accounted for exactly — **three persisted** here, **seven session-only**, **one persisted lossily** (Screen shake, via the single `reduceMotion` bit), and **one static** (the read-only Controls panel, which is not a value at all). `3 + 7 + 1 + 1 = 12`. There is **no gap**, and no eighth field is owed to anyone. **`DECISIONS.md` D-551 adds `shakeIntensity`, `bloom`, `damageNumbers` and `cameraDistance` (thirteen now), the same way: additive with defaults, no `saveVersion` bump, the same §7.4 repairs (a missing field is `missing-field-default`; a non-number or non-boolean is `out-of-grammar-defaulted`; `shakeIntensity` outside `[0, 1]` and `cameraDistance` outside `[0.8, 1.25]` are `out-of-range-clamped`, and an in-range value that is not one of the choices is snapped to the nearest choice, a midpoint to the larger, with the same repair; a missing `shakeIntensity` beside `reduceMotion: true` loads as `0`, because the old build stored shake-off as that bit, and as the default otherwise). `reduceMotion` keeps its one meaning, reduced motion (`08` §11.1's lossy mapping through it is retired).**

- **Why these three, and only these three.** Each is read *across a run boundary* by a consumer that would otherwise be wrong on the next launch: `difficulty` and `reduceMotion` are consumed by the sim at `createSim` (R-11.5, R-14.11, and R-14.11's single exception for `BOSS_INTRO` duration), and the camera reads `camSensitivity` at input sampling (R-4.2). A setting that nothing reads across a boundary has no durability requirement — persisting it would add schema surface, a migration line and a failure mode to buy nothing.
- **Why the other nine are not fields here.** The session-only settings (graphics tier, invert-Y, UI scale, damage numbers; the volumes became durable under D-540) are owned by `services/input`, `services/settings` with `ui/root` (UI scale), `13` and `09`, and every one has a harmless default, so losing it on reload is a non-event (the same reasoning §10.1 uses to isolate settings in the first place). They are **in-memory for the session and never serialised** — so no durable record can carry an undeclared key. Screen shake is the one **lossy** case: `08` §11.1 exposes two independent controls (Reduced motion, Screen shake) while this document persists a **single** `reduceMotion` bit, so the mapping rule is `true` when **either** control is on and `false` when both are off, and the loss is stated in the UI rather than hidden. **The mapping rule and the requirement that it be total and deterministic are `08` §11.1's** (it owns the two controls); this document's contribution is that the persisted side is and stays one boolean. *Amended by `DECISIONS.md` D-551: damage numbers and screen shake are durable fields now, and the lossy `reduceMotion` mapping is retired.*
- **Session-only settings.** `08` §11.1 marks seven of the settings session-only, labels each session-only control "not saved between sessions (not in this phase)", so no control appears to persist when it does not (`AGENTS.md` §5, no fake functionality). The persisted settings payload therefore has fewer fields than `08` §11.1 has rows; that is intended.
- **If persistence is later wanted for any of the nine**, that is a `SettingsDoc` amendment — and the amendment belongs to this document, not to `08`. No implementer may write an undeclared key to the durable record in the meantime. A new field is additive with a default and, by §6.1's comparison rule and §6.7's precedent, **does not bump `saveVersion`**: a record without the field reads it as its default through §7.4's missing-field repair.
- **The UI v2 fields (`locale`, `highContrastHud`), and why they do not bump `saveVersion`.** Both are read across a launch boundary: the locale before Start renders, the HUD toggle at every run. Both have a harmless default (`"en-US"`, `false`), so a record written before them loads with the defaults through §7.4's `missing-field-default` repair. An unknown `locale` value is an `enum-defaulted` repair to `"en-US"`, and a non-boolean `highContrastHud` is an `out-of-grammar-defaulted` repair to `false`. Each repair names its path (`settings.locale`, `settings.highContrastHud`) and this section, and the bad value is never stored. `SAVE_VERSION` stayed `"1.1"` for them because of what the loaders then did: `SAVE_VERSION` (`services/save/migrations`) is one number shared by the profile, settings and character records, and the settings and character loaders had an empty migration chain, so they accepted only an **equal** version and refused an older one as F5 (§7.3). A bump of any size would therefore have refused every existing settings record and dropped every character record. Each record kind now has its own chain (§16.2), so that constraint no longer holds; the rule below still does. This sits against §6.1 and §6.7, which treat adding a field as a change of the record's shape; `DECISIONS.md` D-475 settles it (`## Deferred` item 16): an additive field with a harmless default needs no bump, and a bump ships a step for every record kind, so the settings and character loaders follow it (§16.2, built in branch B4).

### 5.3 Default construction

A fresh profile is constructed by `defaultProfile()` (§7.2), not by patching a partial object. `defaultProfile()` yields:

```
{ currency: { essenceBalance: 0, goldBalance: 0 },
  unlocks: { ownedCreatureIds: ["emberling"] },          // the starter grant (05 §10.6, R-15.7)
  statistics: { …all 0, creaturesUnlocked: 1 },           // creaturesUnlocked == unlocks.size
  progress: { stages: {} },
  achievements: {},
  inventory: { nextItemUid: 1, items: [], equipped: { archer: {}, mage: {}, warrior: {} },
               materials: { ember_shard: 0, aether_core: 0 }, quarantined: [] },   // §16.1
  lastSettledRunId: 0 }
```

`defaultSettings()` yields `{ camSensitivity: 1.0, difficulty: "normal", reduceMotion: false, locale: "en-US", highContrastHud: false }` plus the audio fields (D-540) and the look fields (D-551), each at its rulebook default.

`defaultCharacter()` yields the D8 default for one creature — the same object for every creature, since no D8 value is creature-specific in shape:

```
{ bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0, tier: 0 }
```

- **`defaultProfile()` does not create D8 entries.** A fresh profile has exactly one owned creature and **zero** `characters` records. A character's D8 record is created **on first write** for that character (§8.1 T1/T5), never eagerly, never for all three creatures. A missing `characters[id]` entry reads as `defaultCharacter()` — the same "missing key reads as the default" rule §2.2 already uses for a missing meta-upgrade key, and the same rule §7.4 states for a missing whole domain.
- **Consequence, stated so it is not a surprise:** a profile that has never played `aquafin` has no `aquafin` record at all, and reading its tier yields `0` without any write. **No write is performed merely to materialise a default** — that would be a write with no player-visible cause (R-18.8: writes happen on discrete events, not on reads).

### 5.4 Cross-domain invariants (checked on load, §7.4)

| Invariant | Repaired by |
|---|---|
| `statistics.creaturesUnlocked == unlocks.ownedCreatureIds.length` | recompute `creaturesUnlocked` from D3 |
| `statistics.stagesCompleted == count(progress.stages where completed)` | recompute `stagesCompleted` from D5 |
| `unlocks.ownedCreatureIds` contains `"emberling"` | add it (starter is never revocable, R-15.7) |
| `unlocks.ownedCreatureIds` sorted, unique | sort + dedupe |
| `currency.essenceBalance ≥ 0` | clamp to 0 |
| every `characters` key ∈ the running registry's `CharacterDef.id` set | drop the entry (after the §6.6 migration lookup, §3.3.5), logged |
| `statistics.bestRunScore == max(banked chars[*].bestRunScore)` and `statistics.bestSurvivalTimeS == max(banked chars[*].bestSurvivalTimeS)` — the max taken over **banked** entries only: entries whose run banked the account half (local-profile T1s; §8.1.2's T6 conversions). Entries written by the guest settle alone (§8.1.1's T5-only case) sit **outside this equality's range** | recompute the **account** figure (D4) from that banked max **downward only**; a D8 value above the account value is **never** accepted as a repair direction — see §2.9.3 — and when a D8 entry exceeds the account best the repair **logs only**. **No repair on this row ever mutates a D8 field.** (See the note below this table.) |
| `characters[*].bestRunScore ≥ 0`, `bestSurvivalTimeS ≥ 0`, `runsCompleted ≥ 0`, `tier ≥ 0` | clamp each to 0 |
| `characters[*].runsCompleted ≤ statistics.totalRuns` — **log-only, never repaired by clamping.** The inequality does not hold on guest paths — guest settles add to `runsCompleted` and never to `totalRuns` (§8.1.2) — and enforcing it would erase rank-lane data the guest rule protects. | log only; **never** raise `totalRuns` from D8 (a per-character slice cannot enlarge the account total). No **cross-record** repair in §5.4 mutates the rank lane; the ≥0 corruption clamps at their own row above are the only sanctioned VALUE-mutations of valid D8 records in the section (the registry key-drop row removes records; it mutates no valid record's values). |

> **Why the two cross-record rows are shaped this way.** A guest-only D8 record is a normal state (§8.1.2), so the max over **all** D8 entries is not an equality with the account best, and recomputing D4 from it would pull never-banked guest bests into account statistics; the max is therefore taken over banked entries only and a D8 value above the account best is log-only. The count row has no clamp-down clause: on a guest-heavy profile it would clamp away, at load, the very rank history the guest rule says persists. Repair never mutates the rank lane across records. Status: `src/services/save/validate.ts` defers both cross-record rows to the loader, and neither performs a clamp.

### 5.5 The local rank — where it is stored, and what it is not

**What this section owns, and what it does not.** `05-progression-meta.md` owns **what a rank is** — the tier model, its thresholds, its effects, and whether a "rank" is a name, a number, or a label. `17-backend-and-services.md` owns the **server leaderboard** (post-MVP, `17` §3). **This document owns only where the local rank's bytes live**, whether they are backed up, and what honesty statement attaches to them.

#### 5.5.1 Storage decision (S5.5): the rank is a field on the character tier, in `characters[charId]`

The local rank/record lives **inside D8's `CharacterDoc`**, in the `characters` store keyed by character id — **not** a new field on `ProfileDoc`, and **not** a new store.

| Candidate | Verdict | Why |
|---|---|---|
| `CharacterDoc.tier` + `bestRunScore` / `bestSurvivalTimeS` (D8) | **chosen** | The tier is per-character by the owner's scoping choice (b) — *"a per-character durable tier"* — and a personal best is naturally per-character too. It rides the record that is already written exactly when a rank can change (T1/T5, §8.1), with the backup (§9.6) and repair (§6.10) paths already in place. **No new mechanism.** |
| A `rank` field on `ProfileDoc` (D1–D5 style) | rejected | The owner's choice (b) is explicitly per-character; an account-wide rank field would contradict it and would put a low-value, frequently-moving number inside the record whose corruption is catastrophic (§3.3.1.2). |
| A dedicated `ranks` store | rejected | It would duplicate D8's keying, backup, repair and migration story for a value that is *already* per-character. A second keyed store for the same key is complexity with no new axis — the `S3.2`-rejected shape, one level down. |
| A derived, non-persisted rank (recomputed from `bestRunScore` on read) | rejected **as the only home** | If `05` defines the rank as a pure function of a persisted best, then persisting `tier` is redundant — but the owner asked for a **durable tier**, and a tier that is recomputed cannot be redefined by `05` later without rewriting history. `§2.9.1` stores it; `05` may still *derive* a display label from it. **The stored value is the durable fact; any label is `05`'s projection of it.** |

#### 5.5.2 Backup and quarantine: yes, both

The local rank rides `characters[charId]`, so it participates in §9.6 **exactly**: per-key one-deep backup (`characters_backup[charId]`), quarantine on a rejected envelope, the same `SAVE_QUARANTINE_MAX` cap, the same no-UI rule, and the same character-scoped recovery notice. **No separate statement is needed, and none is made** — this is the whole benefit of storing the rank in D8 rather than beside it.

#### 5.5.3 The honesty constraint — a client-held rank is **not** an anti-cheat mechanism

This is the load-bearing statement of the section, and it is a **direct continuation of `12` §4.2's existing argument**, quoted here because D8 is the first feature that could be mistaken for a trust boundary:

> **§4.2:** *"**Authenticity or tamper-resistance.** A local single-player save can be edited by the player; the checksum is not a signature and there is no secret key. MVP has no accounts, no leaderboards, no PvP (brief §20), so a tampered save harms only its owner. **This is acceptable and stated deliberately** (AGENTS.md §6 honesty)."*

**That reasoning holds for D8 only while the rank is personal — and this document states the condition rather than asserting the conclusion.**

- **The local rank is a *personal record*, stored on the player's own device, under the player's own control.** A player can edit it. The FNV-1a integrity value (§4.2) detects **truncation and bit-flips**, which is its real job; it is **not a signature**, it carries **no secret key**, and a player who edits their own IndexedDB can produce a rank that checksums correctly. **§4.2's list of what the checksum does *not* buy applies to D8 in full, unchanged, with no new exemption.**
- **Therefore the local rank must not be used as an anti-cheat mechanism, and must not be described as one.** It is a convenience: the player's own record of their own progress, on their own machine, which *"harms only its owner"* when tampered with.
- **What makes a ranking trustworthy is a server leaderboard — post-MVP (`17` §3).** §4.2's reasoning *stops* holding the moment a leaderboard, a shared score or any second participant is wanted: from then on any value compared between players must be authored or validated server-side, by a server that re-runs the deterministic sim (`19-client-security.md` §6). **This document does not design that**, does not add an endpoint, and adds **no** client-side validation that would pretend to make a local rank trustworthy. Building such a thing in MVP would be **fake functionality** (AGENTS.md §5): a control that appears to enforce something it cannot.
- **The boundary is therefore:** *local rank = personal record, client-held, not trustworthy across players; server leaderboard = `17`'s, post-MVP, and the only thing that can make a ranking trustworthy.* **MVP ships the first and only the first.**

**Finding / escalation.** Storing a personal record is trivial, and the design above is that trivial case. **If `05` (or any later doc) names the rank as anything that is compared *between* players, or implies a trustworthy ladder, that is a finding to escalate — not something this document may satisfy locally.** A trustworthy ladder requires `17`'s server authority, accounts, and conflict resolution (which §12.2 explicitly does **not** design, and which §12.4 records as load-bearing once accounts exist). **Escalation E-12.3 records the boundary and the condition under which it must be revisited.**

> **Cross-reference, not a design (per the owner's scoping choice (a)):** the server half of ranking is server-authoritative progression, post-MVP (`17` §3). `12` cites that; it does not specify it.

#### 5.5.4 What the local rank does NOT change

- **No accounts, no auth, no cloud sync, no server.** Unchanged from §12.3 and `17` §3.
- **No new write path.** A rank change is T1 (normal) or T5 (§8.1.1) — the existing triggers, not a new one.
- **No run-state persistence.** The rank is a fold of the frozen `RunResult` (§2.9.2). It is written **once, at settle**, and nothing run-scoped is stored to compute it.
- **No new `R-*` ID.** The tier's numbers and thresholds, if they need an ID, are `01`'s to mint — **Escalation E-12.1**.

---

## 6. Versioning and migration

### 6.1 The version scheme — adopting 11's definitions and resolving the joint question

`11-content-schemas.md` §7.1 defines the content versioning scheme and §4.2 fixes two strings; **this document adopts both definitions explicitly and invents no parallel scheme**:

- **`schemaVersion`** (11 §7.1) — a `major.minor` string per **content data collection**, naming the contract its records were authored against. It changes when 11 changes a record's shape. Adopted here as-is for content.
- **`contentVersion`** (11 §7.1, §7.2) — one string for the whole registry: a stable hash over the sorted, canonicalised validated content set (the registry fingerprint), folded into the replay hash seed by R-16.8. Adopted here as-is.

11's `## Deferred #15` records the `schemaVersion` string format as a **joint decision owned by docs 11 and 12**. **Decision (S6.1, resolving 11 Deferred #15):**

1. The format is **`major.minor`** — two non-negative integers separated by a dot (`"2.1"`). This is 11 §7.1's own assumption and is confirmed here.
2. The **save has its own independent version** (`saveVersion`, §4), which uses the **same `major.minor` format** but is a **separate number line**. It is **not** the content `schemaVersion`, and the two are never interchangeable.
3. **They are not "shared" in the sense 11 Deferred #15 floated.** A content retune changes `contentVersion` only (11 §9.2); it must **not** move `saveVersion` and must **not** force a save migration. A save-schema change moves `saveVersion` and must **not** be described by any content string. The only thing the two share is the *format* and the *comparison rule below*.

**Comparison rule.** Two `major.minor` strings compare as: majors first, then minors, numerically. A `major` difference is **breaking** (a migration step is required, §6.3). A `minor` difference is **additive** (a new optional field with a default; readable without a step). This rule applies identically to `saveVersion` and to content `schemaVersion`.

### 6.2 Per-domain versions

`domainSchemas` (§4) lets a migration target one domain. In practice the whole profile moves together (S3.1), so `saveVersion` gates the chain and `domainSchemas` is informational/diagnostic in MVP. A domain's `schemaVersion` starts at `"1.0"` and changes when that domain's *shape* changes; a value-only change to a domain's contents does not move it.

### 6.3 The migration chain

A migration is an ordered list of **pure, total functions**, each moving a record exactly one `saveVersion` step:

```ts
// services/save/migrations/*.ts — one file per step, no side effects
type MigrationStep = (prev: SaveEnvelope<unknown>) => SaveEnvelope<unknown>;

// services/save/migrations/index.ts — the ordered chains (the only place steps are listed)
// One chain per record kind (§16.2); `planSteps(from, to, chain)` walks the one it is given.
const PROFILE_CHAIN: { from: string; to: string; step: MigrationStep }[] = [
  { from: "1.0", to: "1.1", step: migrate_1_0_to_1_1 },
  { from: "1.1", to: "1.2", step: migrate_1_1_to_1_2 },
  // … one entry per version boundary; adding a version = one new file + one line here
];
// SETTINGS_CHAIN and CHARACTER_CHAIN start at "1.1" and hold one identity step per boundary (§16.2).
```

**The rule for every step (S6.3):**

1. **Pure.** A step reads its input envelope and returns a new one. It performs no I/O, opens no store, emits no event, reads no clock, and touches no global. Given the same input it returns the same output.
2. **Independently testable.** A step is a pure `input → output` function, so it is unit-tested with a literal fixture and a literal expectation (§13.2) — no browser, no fake IndexedDB, no chain.
3. **Total over its declared input.** A step that declares `from: "1.0"` must handle **every** `1.0` record the loader can hand it (including partial/legacy ones the repair pass would otherwise fix), or explicitly reject (§6.4). It may not assume fields the `1.0` schema did not require.
4. **One version step.** A step moves `N → N+1` only. No step skips a version; a multi-version upgrade is the chain run end to end.
5. **Composable and idempotent-safe by construction.** Because each step is pure and monotonic in `saveVersion`, running the chain from `V` to current is deterministic. Migrating an already-current record runs zero steps.

**Where migrations live:** `services/save/migrations/`, one file per profile step (`step-1_0_to_1_1.ts`, `step-1_1_to_1_2.ts`) and one file for each version's settings and character identity steps (`identity-1_1_to_1_2.ts`), keyed and ordered by the `from`/`to` fields. Nothing outside `services/save` may import a migration (the barrel rule, 10-modules §4).

### 6.4 Migration on load, and the failure policy

The rule (**S6.4**):

- **Migrate on load.** The load pipeline (§7.1 step 4) detects the record's `saveVersion`; if it is **older** than the build's `SAVE_VERSION`, the chain of that record's kind (§16.2) runs from the record's version to current, step by step, in memory.
- **Write back only after a successful migration.** The migrated record is **not** written during the migration itself. Write-back is enqueued as a normal profile write (§8) **only after** the full pipeline (migrate → validate → repair, §7) has produced a valid document, and it is a single atomic transaction (§8.3). **A failed migration writes nothing** — the on-disk record is left byte-for-byte untouched.
- **A migration failure is refuse-and-start-fresh (§7.3 class F5).** If any step throws, or the chain cannot bridge the gap (a missing step, e.g. a record from a build whose step was later removed), the loader: (a) leaves the original record on disk untouched, (b) copies it to `quarantine` with `reason: "migration_failed"`, (c) starts a **fresh default profile**, and (d) tells the player plainly (§7.5). MVP has no partial-migration recovery.
- **A record NEWER than the build is refused, not migrated (§7.3 class F4).** A `saveVersion` major above the build's cannot be run correctly (the running code does not know the newer shape); the loader refuses, does **not** overwrite the record, quarantines a copy, and starts a fresh profile. This is the downgrade guard.
- **Dangerous-and-silent is forbidden.** A migration never drops an unknown key silently under the guise of "upgrade"; if a step cannot interpret a field it preserves it verbatim (unknown fields survive a step, §7.4) or rejects.

### 6.5 Worked example migration — `1.0 → 1.1`

**The change.** In `1.0`, unlocks were stored as two fixed booleans. In `1.1`, they are a set keyed by creature id (to match `05-progression-meta.md` §10.5's roster and R-15.7's open-ended "one-way booleans, persisted" set, and so a fourth creature is a data change, not a schema change). A `minor` bump: additive in effect, but the *shape* of D3 changed, so a step is required.

**Before — `saveVersion: "1.0"`:**

```json
{
  "saveVersion": "1.0",
  "contentVersion": "c7a1f0e2…",
  "updatedAt": 1793040000000,
  "integrity": { "algo": "fnv1a64", "value": "…" },
  "payload": {
    "currency": { "essenceBalance": 742 },
    "metaUpgrades": { "levels": { "vitality": 3, "power": 2, "agility": 1, "precision": 0, "recovery": 0 } },
    "unlocks": { "emberlingUnlocked": true, "aquafinUnlocked": true, "thornbackUnlocked": false },
    "statistics": { "totalRuns": 14, "totalKills": 4210, "bossesDefeated": 3, "stagesCompleted": 1,
                    "creaturesUnlocked": 2, "totalPlaytimeS": 5210.4, "bestSurvivalTimeS": 612.0,
                    "bestRunScore": 9800, "totalEssenceEarned": 3140 },
    "lastSettledRunId": 2884109021
  }
}
```

**After — the output of `migrate_1_0_to_1_1` (before write-back):**

```json
{
  "saveVersion": "1.1",
  "domainSchemas": { "currency": "1.0", "metaUpgrades": "1.0", "unlocks": "1.1",
                     "statistics": "1.0", "progress": "1.0", "achievements": "1.0" },
  "contentVersion": "c7a1f0e2…",
  "createdAt": 1793040000000,
  "updatedAt": 1793040000000,
  "integrity": { "algo": "fnv1a64", "value": "…" },
  "payload": {
    "currency": { "essenceBalance": 742 },
    "metaUpgrades": { "levels": { "vitality": 3, "power": 2, "agility": 1, "precision": 0, "recovery": 0 } },
    "unlocks": { "ownedCreatureIds": ["aquafin", "emberling"] },
    "statistics": { "totalRuns": 14, "totalKills": 4210, "bossesDefeated": 3, "stagesCompleted": 1,
                    "creaturesUnlocked": 2, "totalPlaytimeS": 5210.4, "bestSurvivalTimeS": 612.0,
                    "bestRunScore": 9800, "totalEssenceEarned": 3140 },
    "progress": { "stages": {} },
    "achievements": {},
    "lastSettledRunId": 2884109021
  }
}
```

What the step did, precisely (each line is independently assertable in a unit test):

- `unlocks`: the three booleans became `ownedCreatureIds` = the ids whose boolean was `true`, then sorted → `["aquafin","emberling"]` (`thornbackUnlocked:false` contributes nothing). `"emberling"` present, so the §5.4 starter invariant holds by construction.
- `domainSchemas.unlocks` moved `"1.0"` → `"1.1"`; all other domains stay `"1.0"`.
- `saveVersion` moved `"1.0"` → `"1.1"`.
- `progress` and `achievements` were **absent** in `1.0` and are **added** by the step with their defaults (`{}`), because `1.1` introduces both domains. `createdAt` was absent and is back-filled from `updatedAt` (the step may read the *input envelope's own* field — it reads no clock). The example's `createdAt` literal is `1793040000000`, matching this back-fill; the `1793000000000` in §4.2's envelope examples is a different record whose creation genuinely predates its update.
- Everything else (`currency`, `metaUpgrades`, `statistics`, `lastSettledRunId`, `contentVersion`) is carried through **verbatim**.
- `integrity` is **recomputed** on the new payload by the write-back path (§8.3), not by the step; the step's output envelope carries a stale value that is never used to write.

### 6.6 The content-migration table (delegated by 11 §7.4)

`11-content-schemas.md` §7.4 specifies a **content migration table** — a versioned list of `{ from: id, to: id }` applied **at the save-load boundary, never inside the sim** — ships it **empty** in MVP, and lists its owner as `12-save`/`15-roadmap` (11 Deferred #17). This document **specifies it**:

```ts
// services/save/content-migration.ts — data, not logic
interface ContentIdMigration { fromId: string; toId: string; sinceContentVersion: string; }
const CONTENT_ID_MIGRATIONS: ContentIdMigration[] = [ /* EMPTY in MVP */ ];
```

**Rule (S6.6) — what happens when a save references content that no longer exists:**

1. The save holds **ids only**, never content records (11 §7.2). In MVP the only content ids a *save* can hold are **meta ids**: `unlocks.ownedCreatureIds` (D3, creature ids), `progress.stages` keys (D5, `StageId`), and — **added by this change — the `characters` store's record keys (D8, character ids, §6.6.1)**. *(It holds **no** run ids: there is no saved run, §1.1.)*
2. **Before validation**, the loader applies `CONTENT_ID_MIGRATIONS` to every id the save holds, rewriting `fromId → toId` **only when** the migration entry's `sinceContentVersion` is **newer** than the save's `contentVersion` (i.e. the rename happened after the save was written). This is the sole mechanism by which an id in a save may change.
3. **After** the table is applied, each remaining id is resolved against the **running** registry (via the same id-existence check 11 §6.3 uses). Then:
   - **An id in D5 (`progress.stages`) that no longer resolves → drop that entry**, and `statistics.stagesCompleted` is recomputed from what remains (§5.4).
   - **An id in D3 (`unlocks.ownedCreatureIds`) that no longer resolves → drop that entry**, *except* `"emberling"`, which is re-added by the §5.4 starter invariant. Dropping an owned creature is a **content-authoring error**, not a player's fault; it is a repair-with-defaults outcome and is logged, not surfaced as an error.
   - **A key in D8 (the `characters` store) that no longer resolves → drop that record** (logged), per `§3.3.5`. This is the same repair class as D2/D3/D5 and is deliberately **not** fatal.
4. **The sim never invents a replacement** (11 §7.3): the table is the only rename path, and it is explicit data. A save that names an id the table and the registry cannot resolve does **not** get a best-guess substitute.
5. **A `contentVersion` mismatch is reported, not fatal** (11 §7.2). The loader logs `{ savedContentVersion, runningContentVersion }`; if every id still resolves, the profile loads normally. This is the MVP's whole content-version story: **report + resolve ids + consult the (empty) table.**

#### 6.6.1 The D8 key pass — where the migration table meets a keyed store

The `characters` store adds a case beyond the field-valued ids above: a **record key** is an id, not a field value. The loader therefore runs the table over D8 keys explicitly, in this order, before validation:

1. **Enumerate keys.** `getAllKeys("characters")` — the store is keyed by character id (§3.3.3), and only the keys are needed for this pass.
2. **Rewrite.** For each key, apply `CONTENT_ID_MIGRATIONS` subject to the same `sinceContentVersion` gate as step 2 above. This is the **same table, not a new one** — D8 is a consumer of the mechanism §6.6 owns, per the owner-branded "integrate, do not duplicate" rule.
3. **Collision.** If a rewritten key collides with an existing key in the store, **merge per field with `max()`** (§3.3.5), writing one record and deleting the other **inside the one repair transaction** — never leaving both.
4. **Resolve.** A key whose id does not resolve against the running registry after the table pass is dropped (§6.6.3, §3.3.5). A dropped record is retained in `quarantine` only if the drop removed a non-default value; a default-only record is simply deleted (§7.3 F3 note — the same "removal of earned data is not silent" principle).

**Why this is a `getAllKeys` pass and not a per-record migration.** The content-migration table is applied **once, at the load boundary**, and the store's keys are the ids it must rewrite (11 §7.4: *"applied at the save-load boundary, never inside the sim"*). Running it lazily on first access instead would make the outcome depend on **which screen the player visits first** — a non-deterministic repair, and a second place the table is consulted. One pass, at load, in the loader (§7.1).

> **Note to 11 (recorded here, not diverged silently).** `11-content-schemas.md` §7.2 says "the run resumes if every id it references still resolves." In the MVP there is **no saved run to resume** (§1.1): a save persists no run state, so no `contentVersion` mismatch can block *resuming a run*. The mismatch affects only the **meta ids** above. 11's sentence is therefore correct in spirit (ids must resolve) but its "run resumes" clause is inapplicable to `12-save.md`'s artefact; see `## Deferred`.

### 6.7 Does the envelope `saveVersion` bump? — the decision, by §6.1's own rule

> **Scope note.** This section records the D8 decision, which stands: D8 changed no record's shape and added no step. The `1.1 → 1.2` step that now exists is the P4 inventory domain's (§16.2), not D8's; where the text below says the chain "gains no entry" or `SAVE_VERSION` "stays where it is", it speaks of D8 and of the `"1.1"` build that shipped it.

**Decision (S6.7): `saveVersion` does NOT bump for D8, and `SAVE_VERSION` stays where it is. The change is an additive `minor`-class change that §6.1's comparison rule already makes readable without a step.**

The reasoning, applied from this document's own rules rather than invented:

1. **§6.1's comparison rule is the test.** *"A `major` difference is **breaking** (a migration step is required, §6.3). A `minor` difference is **additive** (a new optional field with a default; readable without a step)."* D8 is, for the **existing** `ProfileDoc`, **no change at all** — see point 2. For the new store it is a **new record kind that simply does not exist in an older save**, which is exactly the §7.4 *"a **missing whole domain** … is filled with its default"* case, and exactly what the `1.0 → 1.1` worked example (§6.5) does for `progress` and `achievements`.
2. **`ProfileDoc`'s shape is unchanged.** D8 is **not** a field of `ProfileDoc` (§3.3.1). An existing v-current `profile` record is byte-for-byte the shape the current build expects. **There is nothing for a migration step to do to it.** A step exists to *transform* a shape; a step that transforms nothing is not a step.
3. **§6.3.4 forbids a no-op step anyway.** *"A step moves `N → N+1` only."* Inventing `migrate_1_1_to_1_2` that copies its input unchanged and adds an empty store would (a) violate §6.4's *"migrating an already-current record runs zero steps"* spirit, (b) put a version in the chain that no shipped build ever wrote, and (c) create a `1.1` record variant that never existed on disk — the §13.3 fixture rule says a fixture is *"a literal record as that version actually wrote it"*, and a fabricated version has no honest fixture. **Scope of this ban (`DECISIONS.md` D-475):** it covers a bump invented for a record whose shape, and every other record kind's shape, is unchanged. It does not cover an identity step in one kind's chain when another kind's shape change moves the shared `SAVE_VERSION` (§16.2): that version is written by a shipped build, the step's fixture is a real record of the older version, and without the step the loader would refuse the record.
4. **The one thing that genuinely changes a shape is a *future* per-character field** — and §6.1's rule governs it then. A field added to `CharacterDoc` later is a `minor` add (default-filled, readable without a step); a field *removed* or *retyped* is a `major` bump and a step. **D8's introduction is neither**: it introduces a record kind that a reader either finds (and reads) or does not find (and defaults).
5. **What *does* move is `domainSchemas` — and only for the new domain.** Per §6.2, *"a domain's `schemaVersion` starts at `"1.0"` and changes when that domain's **shape** changes."* The `characters` domain therefore appears in `domainSchemas` as `"characters": "1.0"` on the next write of a **migrated or newly-written** record. Existing `profile` records keep their existing map; `domainSchemas` is *"informational/diagnostic in MVP"* (§6.2) and its absence of a `characters` key can never fail a load.

**The explicit statement, so nobody has to infer it:** *introducing D8 changes no existing record's shape, therefore `saveVersion` does not move, therefore no migration step is authored, therefore the chain in §6.3 gains no entry.* This is the same judgement §6.5 records for the `1.1` step's *additions* — except that here **not even an existing record's shape changes**, so there is no step at all.

**When `saveVersion` *would* bump (stated to prevent a future reader guessing):** if D8 were instead folded into `ProfileDoc` as a map field — the rejected S3.3 alternative — that **would** change `ProfileDoc`'s shape and would then need a `1.1 → 1.2` step adding the field. **The store choice is what buys the no-bump migration story.** That is a second, independent reason for §3.3.1 and it is recorded here so the two decisions are tied together rather than separately re-litigated.

### 6.8 What happens to an existing v-current save with no character tier

**The single most important outcome of this change, stated first: an existing save is NEVER rejected, and nothing it already holds is lost. It loads exactly as it does today.**

Concretely, for a save written by the current build **before** D8 existed:

| Question | Answer |
|---|---|
| Does it load? | **Yes, unchanged.** `ProfileDoc` has the same shape (§6.7.2); the loader's step 1–6 pipeline (§7.1) behaves identically. |
| Does its `saveVersion` make it F4 ("newer than the build")? | **No.** `SAVE_VERSION` does not move (§6.7), so the record is **equal**, not newer. The downgrade guard is untouched. |
| Does it make it F5 (migration failure)? | **No.** No step is required or attempted; the chain runs **zero** steps (§6.3.5). |
| What does the character tier read as? | `defaultCharacter()` — `{ bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0, tier: 0 }` — for **every** character, because no `characters[id]` record exists and a missing record reads as the default (§5.3). |
| Is the account tier affected? | **No.** Essence, unlocks, statistics and progress are read from the same `profile` record, unchanged. |
| Is a write forced? | **No, not at load.** The load pipeline writes back only if a migration ran or repair changed the document (§7.1 step 7). A clean existing save yields **no write** — so merely launching the new build does not rewrite a player's profile. **A D8 record is created on the first event that actually produces one** (T1/T5, §8.1). |
| What about a save from `1.0` (older)? | It still runs `1.0 → 1.1` exactly as §6.5 specifies, and then behaves as the row above. **D8 adds no step and changes no existing step's output.** |

**The player-visible consequence is nil.** Nothing is displayed as lost, no notice fires, and no recovery path is entered. This satisfies §1.3's durability goal and §7.5's *"never claim progress was kept when it was lost"* trivially — because nothing was lost.

**A subtlety worth stating, because it is the one way this could have gone wrong:** the temptation was to *materialise* D8 entries at load (walk `unlocks.ownedCreatureIds` and write a default record for each). **That is explicitly rejected.** It would (a) be a write on a read path, (b) fire a write on **every** bootstrap for every existing player, under a new `integrity` value — a wide rewrite of storage for zero player-visible gain, and (c) mean a load-time write whose failure could roll back a profile that was perfectly healthy. **Defaults are read, never written** (§5.3).

### 6.9 The settle's two transactions — account profile and character record

When a run settles, **two** records change: `profile` (D1–D5) and `characters[charId]` (D8). This section states how, in the order that keeps §11's anti-double-commit invariant intact.

1. **They are two transactions, not one, and that is deliberate.** §8.3 states *"multi-store atomicity is not needed"* for the existing split; D8 extends the same reasoning. Both writes are serialised on `SaveService`'s queue (§8.4), so they cannot interleave with another settle.
2. **Order: `profile` first, then `characters[charId]`.** The account record is the **authority** (§2.9.3); the character record is a finer slice of it. Writing the authority first means a crash between the two leaves the **account** state correct and the character record one settle stale — a bounded, self-healing discrepancy, because the *next* settle for that character rewrites its bests from the same run-derived maxima. The reverse order could leave a character record ahead of the account truth it is derived from.
3. **`lastSettledRunId` lives in the `profile` write (§11.1) and is unchanged by D8.** The anti-double-commit mechanism therefore keeps working exactly as §11.3 specifies: `lastSettledRunId == result.runId` **iff** the run was banked. **D8 adds no second idempotency key and no second guard.**
4. **The crash window.** If the crash lands between the two commits, a reload sees: account tier settled, character record **not** updated for that run. That is inside §9.4's *"bounded"* class — it is the same run whose settle was interrupted, and §11.3 already states that run's outcome. **It is never a double-bank** (§11.3's invariant holds: the guard is in the `profile` write, which either committed or did not).
5. **Why not one multi-store transaction.** It would make D8's low-value per-character write able to abort the account settle — inverting the blast-radius argument of §3.3.1.2. A character record that fails to write must never roll back banked Essence.

### 6.10 D8 failure isolation — a bad character record does not take the account with it

Per §3.3.1.2 and §10.1.1's blast-radius principle, D8 fails **independently** of the profile:

| D8 failure | Outcome | Account tier |
|---|---|---|
| `characters[id]` integrity mismatch (F2) | try `characters_backup[id]` (§9.6); if it passes, load it and treat the primary as corrupt; if both fail, **repair-with-defaults for that character only** (`defaultCharacter()`), and quarantine the bad record | **untouched — loads normally** |
| `characters[id]` envelope will not decode (F2) | as above | **untouched** |
| `characters[id]` validation finds missing/out-of-range fields (F3) | **repair-with-defaults** per field (§7.4): clamp, default, drop | **untouched** |
| `characters[id]` `saveVersion` newer than the build (F4) | **drop that character's record only** and read it as `defaultCharacter()`; quarantine a copy; tell the player in one line | **untouched** — the account profile is unaffected |
| `characters[id]` migration step throws (F5) | **drop that character's record only**; quarantine; one-line notice | **untouched** |
| The **`characters` store** is missing or unreadable entirely (F1-class) | every character reads as `defaultCharacter()`; the profile builds its own records on the next settle | **untouched** — and **no fresh profile is started** |

**The rule, stated plainly:** the **profile** is the only record whose loss is catastrophic, so a D8 failure **never** escalates to a fresh `defaultProfile()`. §7.3's F4/F5/F6 "refuse-and-start-fresh" outcomes are **scoped to the record that failed**; for D8 the scope is **one character**, and the game proceeds. This is a narrower failure consequence than settings (§10.2), which is the correct ordering: settings are less valuable than progression but simpler, and D8 is more valuable than settings but per-record.

> **F4 on a per-record store, resolved.** §7.3's F4 is written for the single `profile` record ("refuse-and-start-fresh"). Applied literally to a per-character store it would mean one future-versioned character record wipes the whole profile — unacceptable. **S6.10 sets the per-record meaning: F4/F5 on a `characters` entry drops that entry, not the profile.** The `profile` and `settings` records keep F4/F5's existing whole-record meaning. This is a scoping clarification of the existing classes, not a new class and not a new `R-*` ID.

---

## 7. Validation, defaults and repair on load

### 7.1 The load pipeline, step by step

`loadProfile()` (and `loadSettings()`) run this ordered pipeline. Each step either proceeds, repairs, or aborts per §7.3. The pipeline is a pure sequence over data plus storage reads (`profile`; `settings` for `loadSettings()`; `characters` keys eagerly and `characters[id]` on demand, step 9); it makes no gameplay decision and touches no sim.

1. **Read.** Read the `profile` record from the `profile` object store. **Nothing is parsed or trusted yet.** If the read itself fails (store missing, quota error, `indexedDB` unavailable), treat as F1 (§7.3).
2. **Integrity check.** Decode the envelope; recompute the canonical FNV-1a over `payload`; compare to `envelope.integrity.value`. Mismatch → F2. (An envelope that does not decode at all → F2.)
3. **Version detect.** Read `envelope.saveVersion`. Classify: **equal** to the build's → skip step 4; **older** (minor or major) → step 4; **newer** (any difference putting the save above the build) → F4.
4. **Migrate.** Run the chain (§6.3) from the record's `saveVersion` to the build's `SAVE_VERSION`, step by step, in memory. Any step throws or a gap exists → F5. On success, `payload` is now current-shape; `saveVersion` is current.
5. **Validate.** Structural validation of `payload` against the current domain schemas: field presence and types, enum membership, ranges. Collect **all** errors (do not stop at the first). Classify each per §7.4.
6. **Repair.** Apply the repair rules of §7.4 (fill missing fields with defaults, clamp out-of-range values, drop unknown fields, apply the content-id pass of §6.6, enforce the §5.4 cross-domain invariants). Repair never invents data the player earned; it only restores declared defaults or recomputes a derivable value.
7. **Hand to app.** Return the validated, repaired `ProfileDoc`, install it into the in-memory cache (§3.4), hand it to `app` (`app/hub`'s `HubPort` publishes it to `ui`). If any **write-back** was earned (a migration ran, or repair changed the document), enqueue one profile write (§8); if nothing changed, no write.
8. **Recompute derived + invariant pass.** `creaturesUnlocked` and `stagesCompleted` are recomputed from D3/D5 (§5.4) as part of step 6; this step records the outcome (repaired / clean) for the diagnostics log.
9. **D8 pass (keys, then records on demand).** *Added by §3.3/§6.6.1.* The loader runs the **§6.6.1 key pass** over `characters` (`getAllKeys`, migration-table rewrite, collision merge, unresolvable-key drop) as part of step 6, because a key rewrite must happen **before** the D8 entries are validated. **The records themselves are read lazily** (§3.4), not at bootstrap: a `CharacterDoc` is loaded on demand for the character being previewed or settled, and each such load runs steps 2–6 **scoped to that one record**. A D8 failure never aborts the profile load (§6.10); it is reported through the same diagnostics channel with the character id as the path.
   - **Why the key pass is eager and the records are lazy.** The migration table is applied **once, at the load boundary** (11 §7.4), so a rewritten key must be settled before anything reads the store — otherwise the outcome depends on which screen the player visits first (§6.6.1). Reading the *values* eagerly would buy nothing: an untouched character's record is not needed to play, and reading all of them would reintroduce the all-or-nothing load the store split exists to avoid.
   - **A write-back for D8 is enqueued only for the entries actually loaded and repaired**, never for the whole store — so a repair of one character never rewrites the other two.

Validation happens **before** any run can start, and the loader is the only place a save is validated — mirroring `11-content-schemas.md` §2.2's "validate once, then trust" for content, applied to the save.

### 7.2 Defaults

Defaults come from exactly **three** constructors, never ad hoc: `defaultProfile()` (§5.3) for a whole missing profile, `defaultCharacter()` (§5.3) for a missing or unusable `characters[id]` entry, and the per-field defaults tabulated in §2 for a missing field within an existing domain. A default is always the rulebook-minimal value: Essence `0` (R-15.4), every meta level `0` (R-15.5), unlocks `["emberling"]` (R-15.7, 05 §10.6), every statistic `0` (R-15.1), settings `{1.0, "normal", false, "en-US", false, 0.8, 0.6, 0.8, false}` (R-4.2, R-11.5, R-14.11, R-31.3, §5.2 A5), and every D8 value `0` (§2.9.1). No default is invented where a rulebook value exists; no default is a fabricated achievement. **A D8 default is read, never written** — a missing `characters[id]` entry is materialised only by a real gameplay event (§5.3, §6.8).

### 7.3 Failure classes and their outcomes

Each class states the outcome (repair-with-defaults / partial recovery / refuse-and-start-fresh) and exactly what the player is told.

| Class | Condition | Outcome | Player sees |
|---|---|---|---|
| **F1** | no record present (first launch), or the store/`indexedDB` is unavailable and no record exists | **repair-with-defaults** — `defaultProfile()`; nothing was lost | on first launch: nothing (silent). On a store error with no record: a plain line, "Starting a new profile." |
| **F2** | integrity mismatch, or the envelope fails to decode | **partial recovery** — try `profile_backup` (§9); if it passes, load it, and treat the primary as corrupt; if not, F6 | "We recovered your progress from a backup." or (backup also bad) "Your saved progress could not be read; a fresh profile was started." |
| **F3** | validation finds missing fields, out-of-range values, or unknown content ids | **repair-with-defaults** (per field / per id), rest of the document loads | silent unless a repair removed content (see F3 note). Logged with the field path. |
| **F4** | `saveVersion` **newer** than the build (downgrade) | **refuse-and-start-fresh** — original record **not** overwritten, quarantined copy taken | "This save was made by a newer version of the game and can't be opened here. Your progress is preserved but not loaded." |
| **F5** | a migration step throws, or no step bridges the gap | **refuse-and-start-fresh** — original untouched, quarantined copy taken | "Your saved progress is from an older format we couldn't upgrade. A fresh profile was started; your old save is kept for support." |
| **F6** | integrity bad **and** backup bad (primary + backup both **read** and both unusable) | **refuse-and-start-fresh** — both quarantined | "Your saved progress could not be read. A fresh profile was started." |

**F3 — whole-currency fractions.** A finite, non-negative, non-integer value in a whole-currency field (`currency.essenceBalance`, `currency.goldBalance`, `statistics.totalEssenceEarned`) is repaired to `floor(value)` with the action `fraction-floored`, logged with the field path; it is never defaulted to `0`, because defaulting would erase earned currency (R-15.10, `DECISIONS.md` D-586). Every other declared-int field with a non-integer value still takes its default (`out-of-grammar-defaulted`). A negative, non-finite or non-number value in a currency field is repaired by §7.4 as before.

**F3 note.** Repair is silent in the common case (a missing optional field filled with its default, an unknown future field dropped). It is **not** silent when repair *removes earned data* — a dropped meta-upgrade key, a dropped owned creature, **or a dropped `characters[id]` record that held non-default values** — in which case the loader logs it and, if the removed item is player-visible (an owned creature, or a character's rank/personal best), shows a one-line note ("One unlock referenced content that is no longer present."). No repair ever fabricates a replacement. **A dropped D8 record that held only defaults is deleted silently** — nothing the player earned was removed.

**Scope note — which record a class applies to (§6.10).** F1–F6 above are written for the single `profile` record. Applied to the **`characters` store** they are **per record**: F1 reads one character as `defaultCharacter()`; F2 tries `characters_backup[id]`; F4/F5 **drop that character's entry** rather than starting a fresh profile; F6 resets **that character** to its default. **A D8 failure never produces a fresh `defaultProfile()`** and never blocks play. The `settings` record keeps the whole-record meaning §10.2 gives it. This is a scoping clarification of the existing classes — **no new class, no new `R-*` ID**.

**A load that did not read the record refuses writes to it.** `SaveService` starts **not-loaded**: until a load installs a result that **read** the record (or found it genuinely absent), every write to that record is refused. This covers a write issued before the first load, a write issued while the first load is still in flight, and a first load that fails before it installs anything (it leaves the not-loaded state in place). After a load, the same refusal stands for an **F1 caused by a failed read** (a record may exist that the load never saw), an **F2 whose backup read failed** (the primary is unusable and the backup was never seen, so this is not F6: no fresh record is written and neither slot is touched; the outcome is reported as F1 with a store error), **F4**, or **F5**: the cached document is an in-memory default, not the stored record. A refused write rejects with `ProfileWriteRefusedError` (profile) or `SettingsWriteRefusedError` (settings), whose `reason` is `not-loaded`, `read-failed`, `newer-than-build` or `migration-failed`; it takes the failed-write rollback path of §8.4 and puts nothing in the primary or backup slot. The refusal lifts only when a later `load()` / `loadSettings()` **reads** the record: it is replaced only when that load installs its result, so a write issued while a reload is still in flight, or after a load that threw, is refused if the record was not yet read. `settleRun` and `purchase` (§8.1 T1, T2) load first when the cache is empty, so a first call through either needs no separate load. The default is session-only: F4 stays refused across a reload for as long as the record is newer than the build. This is what keeps §6.4's "does not overwrite" true for the *next* write, not only for the load itself, and what keeps the stored Essence balance from being replaced by an unread default (R-15.10). A first launch (F1, no record, no read error), F6 (both slots were read and bad) and any load that read a usable record are not refused. A backup that is genuinely absent, as opposed to unreadable, is the F2-with-no-backup case and ends as F6.

**Eviction is *not* one of these classes — it is their absence (§8.6).** Storage eviction by the browser deletes the whole origin's data, so what the loader observes is a **missing** record — which is **F1**, not F2–F6. Every class from F2 to F6 requires a *record to inspect*, and eviction leaves none; there is no payload to repair, no backup to fall back on (the backup is in the same evicted bucket), and nothing to quarantine. **F1's outcome is therefore already the correct response to eviction, and §8.6 states why the other five are unreachable by it.** The distinction matters because a reader who files eviction under "corruption" will expect §9's backup ring to help, and it cannot: **the one-deep backup protects against damage, not deletion.** The defence against eviction is the storage *mode* requested in §8.5, and it is the only one.

### 7.4 Per-case rules: unknown fields, missing fields, out-of-range

**Unknown / extra fields (forward compatibility).**

- **On read:** an **unknown field** at any level (a field the current schema does not declare — i.e. a field written by a *newer* build) is **ignored**, never an error, and does not abort the load. This is what makes a *minor* forward bump survivable: a `1.1` field read by a `1.0` reader is simply not seen. **Caveat:** a forward *major* bump is caught earlier by F4 (the `saveVersion` gate), so "unknown field ignored" only ever applies to same-major additive fields.
- **On the next write:** an unknown field is **dropped** — the build writes only the fields it declares. This is deliberate: the build holds one schema and rewriting with a field it cannot validate would propagate unvalidated data. (If preserving unknown fields through a round-trip is later wanted, it is a Deferred decision — see `## Deferred`.)
- **Inside a migration step:** unknown fields are **preserved verbatim** by the step (S6.3.4), so a step never silently drops data; the drop happens only at the final validate/repair stage of the running build.

**Missing fields.**

- A **missing required** field in an otherwise-present domain → repair-with-defaults **for that field** (§7.2). The domain is not discarded for one missing field.
- A **missing whole domain** (e.g. `progress` absent because the record predates the domain) → the domain is filled with its default (`{}`), which is exactly what the `1.0 → 1.1` worked example shows.
- A **missing whole payload** or a payload of the wrong top-level type (a string where an object is required) → the record is structurally not a profile; treat as **F2** (integrity/corruption), not as a per-field repair.

**Out-of-range values.**

- A numeric value outside its declared range is **clamped** to the nearest bound (`essenceBalance < 0` → `0`; `camSensitivity` outside its `R-4.2` range → the bound) — repair-with-defaults, logged. Clamping to a rulebook bound is safe because the bound is the rule's own value (R-4.2).
- A non-finite number (`NaN`, `Infinity`) → replaced by the field's default (a `NaN` Essence would otherwise poison every later computation). The same class covers a **finite but precision-unsafe** integer: a declared-int value beyond ±(2^53−1) is a double that can no longer hold every whole number — `2 ** 53` and `2 ** 53 + 1` ARE the same value — so it cannot be trusted as the exact integer the field declares, and range clamping cannot see it (the bound is open). Replace with the field's default, logged, exactly as for a non-finite one. `MAX_SAFE_INTEGER` itself remains legal: the ceiling is the safe-integer range, not a smaller cap. This bullet **is** the declared-int repair's anchor — the repair has **no separate table row or rule**; consumers cite it as §7.4's out-of-range bullet for declared ints.
- An enum value outside its closed set (`difficulty: "nightmare"`) → the default member (`"normal"`), logged.

**The validation/repair boundary.** Structural validation (types, ranges, enums) is performed **by the loader, on the save** — this is *not* content validation (`11-content-schemas.md` §2.4 governs content, which fails loudly and aborts). A save is user data and must be **recoverable**, so a save validation failure is repaired, never thrown, except where repair is impossible (F2/F4/F5/F6).

### 7.5 What the player is told — the rule

- **Say what happened, plainly, once.** No stack traces, no error codes in the player's face (they belong in the log).
- **Never claim progress was kept when it was lost.** F4/F5/F6 start a fresh profile; the message says so.
- **Never block play.** Every failure class ends in a loadable state (a fresh profile or a recovered one). A save problem must not prevent the game from starting.
- **Diagnostics go to the console/log**, with the field path, the class, and the outcome, in the `11-content-schemas.md` §8.2 reporting spirit (all problems, with paths), scaled down for a save.

---

## 8. Write policy

### 8.1 Trigger points — the complete list

A durable write happens on **exactly six** events, and no others (T2′ is T2's camp twin: the same profile transaction and queue, a different action):

| # | Trigger | Writes | Rule |
|---|---|---|---|
| T1 | **Run end** — `RUN_RESULTS` reached and `RunResult` frozen, handed to `SaveService.settleRun` | profile (D1–D5, D1 gold and D9 via the loot credit (§16.4), + `lastSettledRunId`) **and** `characters[charId]` (D8); **on a guest-session run the account half is suppressed — `characters[charId]` only (§8.1.2)** | R-15.4, R-18.8; 05 §8.2; §6.9; guest rule (§8.1.2) |
| T2 | **Meta purchase** — retired with the Lab (R-15.15, D-576); the Essence spend that remains is a tree point, a T2′ camp operation (§16.4) | — | — |
| T2′ | **Camp operation** — equip, unequip, upgrade, reroll or salvage an item in the Armory (§16.4) | profile (D9, and D1 gold for upgrade, reroll and salvage), one transaction each | R-23.1, R-23.6, R-23.7, R-23.20 |
| T3 | **Settings change** — cam sensitivity, difficulty, reduce-motion, language, high-contrast HUD, the three volumes, mute | settings record only | R-4.2, R-11.5, R-14.11, §5.2 A5 |
| T4 | **Migration/repair write-back** — the load pipeline changed the document | profile (and/or settings), and **`characters[*]`** for any D8 entry the load repaired | §7.1 step 7 |
| T5 | **Local rank / character-tier update** — a personal record or a per-character tier moves (a new best, a first completion, a tier crossing) | `characters[charId]` **only** | §2.9;  guest-run settles fire this row (§8.1.1, §8.1.2) |
| T6 | **Convert at run end** — the player accepts the "keep progress?" offer on a guest run's results step, folding that frozen `RunResult`'s account half into the local profile | profile (D1–D5 + `lastSettledRunId`) **only** — the same shape as T1's account half (§8.1.2) | R-15.4, R-18.8; §11 (the dedupe machinery), §8.1.2; guest rule |

**Unlocks do not have their own trigger.** An unlock is earned only at run end (R-15.7 conditions are run outcomes: complete a Classic run; defeat a boss), so it folds into the run's **account-half write** — **T1**'s single transaction on the local-profile path, **T6**'s when a guest run is converted (§8.1.2) — never a second write. **T5 is the same shape and the same argument:** a best or a tier crossing is computed from the frozen `RunResult` (05 §6) at settle, so on a local-profile run it normally **coalesces into T1's D8 portion** (§8.2.4); on a guest run it is the settle's *only* write (§8.1.1's case table; §8.1.2). **T5 exists as a named trigger only for the case T1 does not cover — a D8 change with no accompanying account-profile change** (see §8.1.1).

> **Reachability.** **T5 and T6 are never reachable from the tick or the render loop** (R-18.8), and **T6 is reachable only from the run-results step** (§8.1.2) — a convert call arriving from the tick, the render loop, the hub, a load path, or a migration is not a legal call site.

#### 8.1.1 T5 — why it is named, and when it fires alone

T5 is **not** a licence for per-frame or per-event character writes. It fires only when a D8 value changes **and** the account profile does not:

| Case | Fires | Writes |
|---|---|---|
| A run ends and the character sets a new personal best | **T1** (the D8 write rides inside it) | profile + `characters[charId]` |
| A run ends and the character's tier crosses a threshold | **T1** (as above) | profile + `characters[charId]` |
| A **guest-session run** ends — rank/tier/bests move, and the account-profile change is suppressed by design (§8.1.2) | **T5 alone** | `characters[charId]` only |
| A **retroactive** D8 change with no account change — e.g. the §5.4 invariant recomputes a character's bests during a repair, or a future hub action adjusts one character's tier | **T5 alone** | `characters[charId]` only |
| Anything derived from a live sim tick | **neither** | nothing — §1.1 |

**Stated plainly: on a local-profile run T5 fires zero times, because every D8 mutation is produced by a settle and therefore rides T1; on a guest-session run every settle fires T5 alone (§8.1.2).** It is named and specified so that (a) a future per-character action has a defined home and does not invent a further trigger, and (b) the **coalescing rule** (§8.2.4) has something to coalesce *into*. Naming a trigger that the MVP path does not need is not scope creep — it is the same judgement §2.7 records for the reserved `achievements` field: an existing slot a future addition fills **additively**, with no code path, no UI, and no placeholder module behind it (AGENTS.md §5).

#### 8.1.2 Guest-mode settle and the convert trigger T6

**The rule.** Guest data is kept only when it converts to an account after the session ends, and the rank is kept: *"guest data are only keep when it converts to an account after it ends the session"*; *"the rank can be keep, the rank board"*. **"Account" here is the one local profile — §3.2's `"local"` key — not a server account:** §12.3's *"No accounts, no authentication, no session, no profile ids, no user table"* and the init brief §20 ceiling stand untouched; the rule adds no account concept, only a fold-into-`profile` trigger. **Convert** means a keep-prompt to the local profile: at run end the results step offers a "keep progress?" action that folds the run's account half (D1–D5 + `lastSettledRunId`) into the one local profile, idempotent per run (R-15.4, §11). **The rank always persists, with no convert needed**: the guest run's rank/character-tier record (D8 `characters[charId]`, the `05` §17 local rank) is written at settle without conversion, and "the rank board" is a **personal** display of that record (`05` §17.7: never framed as standing among players). Everything else (Essence, unlocks, meta-upgrade levels, statistics) is discarded for an unconverted guest session, and that loss is accepted against §9.4's loss line. `08-ui-ux.md` §2.5.2 carries the interface half; what follows is the persistence half only, and `12` edits no `08` text.

**The rule, three clauses.**

1. **A guest-session run credits no account half.** On any run that ends inside a guest session, T1 fires with its `profile` write **suppressed**: no Essence (D1), no unlocks (D3), no statistics (D4), no stage completions (D5), and no `lastSettledRunId` movement. **No new trigger:** a settle that writes D8 with no account-profile change is exactly §8.1.1's **T5-alone** case, and this decision made that case reachable-in-normal-flow — a row in §8.1.1's case table. **The T5-alone case has its own service entry**, `settleCharacterRank`: validate → read the durable record → no-op if unchanged → write via the existing `serializeOnTail("characters")` (§8.4's serial queue) + `writeRecordWithRotation` (§9's rotation writer). It opens no `profile` or `settings` transaction, never moves `lastSettledRunId`, and emits nothing. It adds no trigger, no queue and no write path beyond the existing transaction machinery (§8.3) and rotation writer (§9).
2. **The rank lane persists without conversion.** The guest run's `characters[charId]` record — the `05` §17 local rank, written at settle through clause 1 — survives; the owner's words are *"the rank can be keep, the rank board"*. What the rank **is** is `05` §17 (cited, not restated); how it may be **presented** is `05` §17.7's personal-record rule, which the decision explicitly leaves untouched and which applies identically to converted and unconverted records.
3. **Conversion is the sixth trigger, T6.** At the run's **results step**, the player is offered a "keep progress?" conversion of **that run**; accepting folds the frozen `RunResult`'s account half — D1–D5 + `lastSettledRunId` — into the `profile` record with **the same shape as T1's account half** (§5.1's `ProfileDoc`, same §8.3 four-step transaction, same single-writer queue, R-18.8, §8.4). Declining, or leaving the results step, ends that run's convertibility; its never-credited non-rank data is discarded at session end — **an accepted loss**, §9.4's fourth acceptable bullet.

**Reachability (R-18.8 preserved).** T6 is reachable **only** from the run-results step — never from the tick, never from the render loop (the sentence §8.1 carries now names T5 *and* T6). The results step is the app-layer point where the frozen `RunResult` already exists (§3.5's bridge is unchanged: the sim neither blocks on nor observes any write; conversion is an app→services call in the same class as `settleRun`, crossing the boundary once, after the producing tick).

**Coalescing (§8.2).** T6 is a discrete, player-visible state change and is **never debounced** (§8.2's rule, extended). A T6 enqueued while a T2 is uncommitted **merges** into one `profile` transaction exactly as T1 does — it mutates the same cached `ProfileDoc` (§8.2.4's rule verbatim; the purchase-on-the-results-screen example already in §8.2 is precisely this pairing). Against the guest settle's characters write, T6 must **not** merge: different stores, and §8.2.4's two-transactions-never-one rule plus §8.3's *"Multi-store atomicity is not needed"* apply unchanged; §8.4's per-store queues serialise each against its own kind.

**Two-transaction ordering (§6.9).** §6.9.2's within-settle `profile`-then-`characters` order is **unchanged for local-profile T1s**, and the guest path never exercises it: the guest settle has no `profile` write, and T6 has no `characters` write — the two halves of a converted guest run are **separated in time by design**, each independently atomic (§3.3.2, §8.3), with no ordering hazard and nothing that can abort a bank (§6.9.5's blast-radius rule unchanged). One consequence this decision creates and §6.9's framing must be read against: a guest D8 record can hold rank data the account record **never held** — the character record is no longer always a backward slice of account truth (§2.9.3's framing), and §5.4's two cross-record repair rows are written for exactly that case: the max is taken over banked entries, an exceeding D8 value is log-only, and no repair mutates the rank lane.

**Idempotency (§11 / R-15.4).** T6 rides the existing dedupe machinery and adds **no second key and no new state**: the conversion's `profile` write moves `lastSettledRunId = result.runId` in the same transaction as the D1–D5 fold (§11.1, §11.2), so **converting an already-converted run is a no-op**. The observable, named: `lastSettledRunId` already equals that run's id; `essenceBalance` does not move; no `profile` transaction is opened; and nothing is emitted — §11.1's *"A no-op settle emits nothing"* covers the re-delivered conversion exactly as it covers a re-delivered `RunEnded`. §11.3's invariant restates for T6 verbatim: for any interleaving of {convert, crash, reload, re-offer}, `essenceBalance` increases by `result.essenceEarned` **once or zero times**, and `lastSettledRunId == result.runId` **iff** the account half was banked. The guard is the single `lastSettledRunId` register (§11.1) — it dedupes the **most recent** banked run — so it is sound exactly when conversions can only target the most recent run; the offer's one-shot placement (that run's results step, §8.1) is what keeps the condition true, and **no surface may offer conversion of a run older than the most recent** — `08`'s surfaces honour this, and `12` states it as a persistence soundness condition, not a UI preference.

**The settle machine stays the arbiter.** A guest settle without conversion leaves the run's account half exactly where §11 describes a run whose settle never committed — except that here it is the **designed outcome, not a crash loss**: its acceptability is §9.4's fourth bullet, not §11.3's crash branch, and nothing replays it. Because a guest settle must **not** move `lastSettledRunId` (if it did, T6 would be a no-op for every run — the guard would reject the conversion the owner asked for), it does not take the settle machine to its banked state; and since §11.1 binds `RunResultCommitted` to the commit that does (`02` §8.2's lane-D row, §3.5 step 7 — the same instant on the standard path, and the load-bearing definition on the guest one), **a guest settle emits nothing, and a converted run's first and only emission is its T6 commit**.

**§1.1 still forbids what §1.1 forbids.** T6 does not save the run. The `RunResult` a conversion folds is the same frozen, in-memory payload T1 folds (§3.5); it lives only in the session, is never written to disk unconverted, and dies with the session. No checkpoint, no resume, no durable queue of pending conversions — §1.1 stands in full, and §1.3's durability goal is unchanged: banked progress is never lost, and an unconverted guest run was never banked.

**Unlock revocation, stated so the discard is not misread.** R-15.7's *"one-way, never revoked"* attaches to **banked** unlocks (§2.3). An unconverted guest run's unlock was never banked — T1's account half was suppressed and T6 did not fire — so its discard revokes nothing: no owned creature disappears from a record that never recorded it. §2.3, §5.4's starter invariant, and §9.4's unacceptable list are untouched.

**Write-input repair at the T5 port.** The T5 port — `settleCharacterRank`, §8.1.1's T5-alone case — **writes what validation produced**: §7.4's repair philosophy applies to the **write input**, so an out-of-grammar field arriving at this port is repaired to its default and it is the repaired record that persists. Example: a mis-sent out-of-grammar `bestRunScore` is defaulted to `0` and persisted, silently lowering a durable value. The recovery story for such a write is §7.4's **repair log line** (which names what was repaired) plus §9.2's **one-deep backup**, which holds the pre-repair record. This is an owner decision (repair-and-write accepted; no rule ID is assigned to it). Stricter write-input semantics — rejecting rather than repairing — remain a possible later change at the owning owner.

### 8.2 Coalescing and debounce

- **No write per frame. Ever.** The sim emits events; the save service writes only on T1–T6. A write is an IndexedDB `readwrite` transaction, not an allocation in a hot path, and is never reachable from the fixed-timestep update or the render loop (AGENTS.md §4).
- **T3 (settings) is debounced.** A settings change schedules a coalesced write after a quiet period (`SETTINGS_DEBOUNCE_MS = 400`) and further changes within the window reset the timer, so dragging a sensitivity slider produces **one** write, not one per input event. On run start or page hide, a pending debounced settings write is **flushed immediately**.
- **T1/T2/T5/T6 are never debounced** — they are discrete, player-visible state changes; delaying them would widen the crash-loss window for no benefit.
- **Coalescing within a store.** If a T1 and a T2 are enqueued before either commits (e.g. a purchase fired in the results screen), the queue **merges** them into one transaction against the current in-memory cache, because both mutate the same cached `ProfileDoc`. Two separate transactions would risk the second reading a stale base. A **T6** merging with a pending T2 coalesces identically, and for the same reason — it mutates the same cached `ProfileDoc` (§8.1.2).
- **Coalescing across the two records of a settle (§8.2.4).** A T1 that also changes D8, plus a T5 for the same character enqueued before either commits, merge into **one `characters[charId]` transaction** plus **one `profile` transaction** — two transactions total, never three, and never one cross-store transaction (§6.9). The merge is against the cached `CharacterDoc` for that id, exactly as §8.2.4's `ProfileDoc` merge works.

### 8.3 Ordering and atomicity

- **Writes are serialised on one queue (§8.4).** Within a store, at most one transaction is open; the next enqueued write starts when the previous commits.
- **Atomicity is IndexedDB's.** A `readwrite` transaction over the `profile` store either fully commits or fully aborts; a crash or a tab close mid-transaction leaves the **prior committed value** intact. There is no partially-written record to parse — this is why the integrity check (§4.2) is a belt-and-braces net, not the primary defence against torn writes.
- **The write itself, per store, is one transaction with this order:**

  ```
  tx = db.transaction(["profile", "profile_backup"], "readwrite")
    old = await tx.objectStore("profile").get("local")          // 1. read current (pre-write) value
    await tx.objectStore("profile_backup").put(old, "local")     // 2. the DB write promotes it to the backup slot
    await tx.objectStore("profile").put(next, "local")           // 3. write the new envelope (integrity recomputed)
    await tx.done                                                // 4. commit — all or nothing
  ```

  `next.integrity` is recomputed over `next.payload` **inside** this transaction, just before step 3, so the checksum always matches the bytes written. This literal fully states §9.2's promise: step 1 reads the store's current value *inside* the open transaction, and §8.4's serial queue guarantees no uncommitted value can be what step 1 reads, so the value step 2 promotes **is** the immediately previous committed profile. The settings store follows the same four steps over `settings`/`settings_backup`.
- **Interruption semantics.** If the transaction is interrupted anywhere in steps 1–3, it aborts and **neither** store is modified — the profile and its backup are unchanged. If it is interrupted **after** commit, the write is durable and the backup holds the immediately previous value. There is no window in which `profile` is unreadable.
- **Multi-store atomicity is not needed.** A settle writes `profile` **and** `characters[charId]`, as **two serialised transactions** whose order and crash semantics §6.9 fixes; a settings change touches only `settings`; a T5 touches only `characters[charId]`. None of these needs to commit *together* — the account record is the authority and the character record is a finer slice of it (§2.9.3), so a crash between the two is a bounded, self-healing staleness, never a lost bank. This is a consequence of S3.1's record split and of S3.3's per-record store, and it removes the only case that would have required a cross-store transaction.

### 8.4 Single-writer discipline

- **One writer per store.** `services/save/save-service.ts` is the sole opener of the `profile*`, `settings*` and **`characters*`** stores (R-18.8). Every write — T1–T6, T6 included by name, because R-18.8 makes T6 queue-bound (§8.1.2) — goes through its queue. No other module holds a database handle (10-modules §10). **Adding the `characters` store adds no second writer**: it is one more store behind the same one service, which is the only IndexedDB opener (`R-18.8`, `IR-10` — the single-writer rule stands unchanged).
- **The queue is a serial mutex.** `SaveService` maintains a promise chain per store (`profileQueue`, `settingsQueue`, **`charactersQueue`**); each enqueued write awaits the previous one before opening its transaction. Two callers cannot open two concurrent `readwrite` transactions against the same store — the second waits. This is what prevents the classic lost-update corruption where two settles both read the old balance and both write a new one. **Within `characters`, the queue serialises per store, not per key** — a write for one character cannot interleave with a write for another, which is stricter than the per-key atomicity of §3.3.2 requires and costs nothing at MVP's three-character scale.
- **Reads are from the cache, not the DB.** A trigger mutates the cached document and enqueues the write; it never re-reads the store to compute the new value. The queue's serialisation means the cache is the single source of truth between commits.
- **Failed-write rollback.** If a transaction rejects, `SaveService` discards the uncommitted mutation (restores the cached document from the last committed snapshot), re-reads the store to confirm, surfaces a non-blocking notice, and retries **once** on a subsequent trigger. It does not leave the cache ahead of disk (§3.4.2). A persistent failure (quota, private-mode `indexedDB`) degrades to an in-memory session with a visible "progress won't be saved" notice — **never** a silent loss (AGENTS.md §6).

### 8.5 Storage eviction and `navigator.storage.persist()` — the request-and-handle rule

**Why this is here.** §8 is the write policy, and the write policy is where the design decides *what the bytes are worth once written*. §1.3's durability goal is a **crash** guarantee (§1.3.1); this subsection states the other half — **which storage mode the data lives in, and what that mode costs the player.** It belongs to the write path because the persistence request is issued as part of the first write, and because a design that pins the write mechanism (one store, one transaction, one writer) without stating the *storage mode* has not finished specifying durability.

**The measured platform fact.** Stored data has two modes: **best-effort**, which is the default, and **persistent**, which an origin must opt into. Best-effort data survives only "as long as the origin is below its quota, the device has enough storage space, and the user doesn't choose to delete the data"; under storage pressure the browser evicts by **LRU** — *"The data from the least recently used origin is deleted … This eviction mechanism only applies to origins that are not persistent."* **Eviction removes everything the origin stored, not part of it** — profile, settings, backups and quarantine together — and it happens while no page of this origin is running. Sources: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria and the normative https://storage.spec.whatwg.org/ **§7.1** (*"A user agent that comes under storage pressure should clear network state and local storage buckets whose mode is `best-effort`"*) — both checked against those sources. Also: an origin may additionally be evicted when the *browser-wide* maximum is exceeded even though no single origin is over its own quota, and **on Safari alone**, proactively — an origin with no user interaction in the recent window has script-created data deleted (cross-site tracking prevention). **These are platform facts, not rules this document owns; re-check them against the sources before relying on the wording.**

**The request: made once, on the first write.** `SaveService`, on opening the database for its **first write** (not at boot, and never on a load-only path), requests persistent storage via `navigator.storage.persist()` **once per session**, guarded by a feature check (`navigator.storage?.persist`). This is the whole of the mechanism: **one request at the first write, the outcome recorded in memory, and no retry loop.** A denied request is **not** re-requested on every write, because the spec asks user agents not to put the same question twice to a user for one origin in a short period and provides no way to handle a repeated ask well (WHATWG Storage §8, `persist()` steps); hammering it would be a UX defect with no durability benefit. Re-requesting on a **later session** is permitted, since the engine's heuristic may answer differently once the origin has more interaction history.

**`persist()` is a request, not a guarantee — and not a gate.** It resolves to `true` or `false`; *"The browser may or may not honor the request, depending on browser-specific rules"*, and it can **reject** with a `TypeError` (opaque origin, storage disabled by the user) — so the call is wrapped and both a `false` resolution and a rejection are handled as the same outcome. Sources: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist and WHATWG Storage §8 (checked against those sources). **Grant behaviour differs by engine, and this is the part the design must not assume away:** Firefox shows the user a prompt; *"Safari and most Chromium-based browsers, such as Chrome or Edge, automatically approve or deny the request based on the user's history of interaction with the site and do not show any prompts to the user."* On those engines a **denial is silent and heuristic** — no dialog, no user-visible event, and the value can differ between two players of the same build in the same browser. **Therefore:** (a) this document makes **no** assumption that the grant succeeds; (b) `persist()` is **not** used as a boolean gate on whether saving happens — **saving is unconditional either way**, and the result selects only *which durability statement is true*, never whether the write occurs. A design that refuses to save because persistence was denied would lose the player's data to defend it.

| `persist()` outcome | Storage mode | What the design does | **What the player is promised** |
|---|---|---|---|
| **Granted** (`true`) | persistent | Save normally; record the mode for diagnostics. | Their progression **survives storage pressure and the browser's own cleanup**, and is removed only if they clear it themselves. |
| **Denied** (`false`) or rejected | best-effort | Save **exactly the same way** — the write path (§8.1–§8.4) is unchanged; record the mode for diagnostics. | Their progression is **stored on this device and is expected to survive, but the browser may delete it if the device runs short of space** — and the design **does not promise otherwise**. |

**What the player is told when `persist()` is denied — the honest boundary.** The common case is **silent**: a best-effort save is exactly what the player already has in almost every browser game, the design's own position must not be more alarming than the facts, and MDN's cited observation is that browser deletion of stored data is *"very rarely"* seen in practice, especially for regularly-visited origins. So the MVP shows **no prompt and no warning at the moment of denial**. What the design **must not** do is *affirm* a durability the platform has not granted: no surface may say or imply that progress is backed up, permanent, or safe from deletion when the origin is in best-effort mode. **The recoverable half is a last resort, not a warning shot:** if a load ever finds the store present but empty where a profile is expected — the signature of eviction rather than corruption (§8.6) — the F1 path (§7.3) already reports *"Starting a new profile."*, and that is the one moment the player learns. **Any player-facing wording for this belongs to `08-ui-ux.md`** — this document fixes only the *content* of the claim (best-effort is not guaranteed; granted is not deleted by the browser) and designs no surface, exactly as §7.5 does for recovery messages. **The `08` hand-off is H-12.a in §15.**

**A recorded observation, not a requirement.** `navigator.storage.estimate()` reports `usage`/`quota` for the origin and is the natural input to any storage surface a later pass wants. Nothing in MVP displays it, and no code branches on it.

### 8.6 Eviction is not corruption — why §9's repair cannot help

§9 owns corruption and recovery, and eviction **must not** be filed under it, because the two differ in every dimension that a recovery strategy depends on:

| | Corruption (§9) | Eviction (this section) |
|---|---|---|
| **What happened to the bytes** | Present but **damaged** — undecodable, integrity mismatch, schema-violating (§9.1) | **Absent.** Not damaged — *gone*, deleted whole by the browser |
| **When it is detected** | On load, at boot, before a run starts (§9.1) | On load, as a **missing record** — the only observable signature is absence where a profile is expected |
| **What can recover it** | The one-deep backup (§9.2), then quarantine + a fresh default (§9.3) | **Nothing in the save layer.** `profile_backup` is in the same origin, in the same storage bucket, and is **evicted with the primary** — the backup is not a second device, and the platform deletes an origin's data *"all of its data, not parts of it"* |
| **Is repair logic applicable** | **Yes** — clamp, default, drop, migrate (§7.4) | **No.** There is no payload, no field, and no id to repair. **Repair requires data; eviction leaves none** |
| **Is it in the §9.4 loss line** | Yes — the bounded classes §9.4 names | **Not as a "loss class"** at all: §9.4's line governs damage to *committed* data, and eviction is a platform retention event outside the write path's control. It is stated here, not folded into §9.4, so that the loss line keeps meaning what it says |

**The operative consequence, stated plainly:** a one-deep backup protects against **corruption** and gives the player **no** protection against **eviction**. The only defence against eviction is the storage *mode* requested in §8.5, and that defence is granted at the engine's discretion. No amount of backup depth, ring size, or repair logic substitutes for it — they all live in the same evictable bucket.

**The interaction with §9.3, stated so the two sections do not contradict.** An evicted origin yields a **missing** record, which is exactly §7.3's **F1** ("no record present"), and F1's outcome is the correct one here: *repair-with-defaults*, a fresh `defaultProfile()`, nothing quarantined (there is nothing to quarantine), and — on a launch that is not genuinely the first — the plain line *"Starting a new profile."* **Every F-class from F2 to F6 is unreachable by eviction, because each of them requires a record to inspect and eviction leaves none.** A missing `characters[id]` behaves identically, per §7.3's scope note: `defaultCharacter()`, profile untouched. **The design therefore needs no new failure class and no new `R-*` ID for eviction** — the existing F1 path already produces the only correct response, and §8.6's job is to say *why* the other five classes do not apply rather than to add a sixth.

### 8.7 Quota is a non-issue at this data size — recorded so nobody engineers against it

The save is **kilobytes**: §3.1 and `## Deferred` #9 both record the whole profile as *"a few hundred bytes"*, and the eight domains plus per-character records do not change that order of magnitude. For scale, the per-origin ceilings measured at the sources below are enormous by comparison — Firefox best-effort takes the smaller of 10% of total disk or 10 GiB; Chromium-based browsers allow up to 60% of total disk in **both** modes; WebKit browser apps allow around 60% of total disk and embedded WebViews around 15%. Sources: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria (and the same figures as reproduced in `RESEARCH-browser-platform-facts.md` **R-9**) (checked against those sources). Note one property that *is* worth knowing and is not a quota risk: these quotas are computed from **total disk size, not free space**, deliberately, to avoid fingerprinting — so a quota reading can be large while a write still fails for lack of real space.

**Therefore: quota is not the risk and no MVP code defends against it.** The realistic loss vector at this size is **eviction** (§8.5), which is a *retention* policy and is triggered by device-wide pressure, not by this origin's size. Writing quota-handling machinery — pruning old records, capping history, compressing the envelope — would be engineering against a problem this data cannot have, and would be scope the brief does not ask for (AGENTS.md §5). The one quota-related obligation that *does* survive is the generic one §8.4 already states: a `QuotaExceededError` is a **failed write** and takes the failed-write rollback path, not a silent drop. That is defensive coding against an API that can fail, not a quota strategy.

---

## 9. Corruption and recovery

### 9.1 Detection

Three independent detectors, in the order they can fire:

1. **Envelope decode failure** — the stored value is not parseable as an envelope (truncation, a foreign writer, schema mismatch). → F2.
2. **Integrity mismatch** — the recomputed FNV-1a over `payload` differs from `envelope.integrity.value` (§4.2). Catches bit-flips and any write that committed bytes we did not compute. → F2.
3. **Validation failure** — the payload decodes and checksums but violates the schema (a `NaN`, a missing domain). Handled as repair (§7.4), escalating to F2 only when a whole payload is structurally absent/wrong-typed.

There is no automatic background corruption scan; detection is entirely on load, at boot, before a run can start. A corrupt record is therefore never discovered *during* a run (nothing reads the save mid-run — §1.1).

### 9.2 The backup slot — strategy and justification

- **One-deep backup, same transaction.** Before overwriting `profile`, the transaction promotes the current value into `profile_backup` (§8.3). So `profile_backup` always holds the **immediately previous committed profile**, and the promotion costs one extra `put` inside a transaction that is already open.
- **The promote copies only an intact record.** Step 2 of §8.3 puts the pre-write value into `profile_backup` only when it decodes as an envelope and its digest matches (§7.1 step 2). After an F2 recovery the primary still holds the corrupt bytes (§9.3), so the next write leaves the good backup in place and replaces the primary. This applies to every store that has a backup slot.
- **Justification.** The realistic corruption this catches is "the last write committed something bad" — a bug that serialised a malformed payload, or a partial external write. The backup, holding the write *before* it, lets F2 recover **everything except the last change**. This is high value for one extra `put` and no extra transaction.
- **What it does not catch, stated plainly:** if the corruption predates the last write (a corrupt profile that was then written *over* by a later write, promoting the corrupt value into the backup), both slots are bad → F6 → start fresh. The backup is a one-generation undo, not an archive.
- **Why not a deeper ring (N-slot).** A ring of, say, 5 slots would recover from a corruption two-to-five writes back, at the cost of five times the storage per write and a rotation rule. At MVP save sizes (a few hundred bytes) the storage is trivial but the *complexity* is not: it adds rotation, eviction, and a "which slot do we trust" rule for a class of corruption (multi-generation) that no MVP code path is known to produce. **Deferred** (§`## Deferred`). The one-deep backup is the smallest reversible option (AGENTS.md §8) that covers the realistic case.
- **Settings have their own backup slot** (`settings_backup`) for the same reason and the same one-deep rule, so a corrupt settings write cannot take progression data with it (§10).

### 9.3 The user-visible recovery path

1. Boot → `loadProfile` runs the pipeline (§7.1).
2. Primary is bad (F2): the loader tries `profile_backup`. If the backup passes the whole pipeline, it is loaded and a one-line notice is shown ("We recovered your progress from a backup."). If the backup also fails → F6; a backup that cannot be read at all is not F6 (§7.3).
3. Any record that fails and is **not** loaded (F2-with-bad-backup, F4, F5, F6) is **copied to `quarantine`** with `{ reason, at }` and the original primary is **left in place** (never deleted, never overwritten). Only F6 then writes a fresh profile to `profile`, and only after the quarantine copy is committed; after F4 or F5 the record is not written at all until a later load reads it (§7.3).
4. The loader then starts a fresh `defaultProfile()` and the game proceeds. **No modal blocks play**; the notice is non-blocking.
5. There is **no MVP UI** to browse `quarantine` or restore from it; it exists so that a support conversation has something real to inspect (console/DevTools). Building a restore UI is out of scope (brief §20).

**The reason vocabulary.** `reason` carries exactly one of five literals, one per failure class: `"migration_failed"` (F5 — a step threw or the chain cannot bridge the gap, §6.4), `"integrity_mismatch"` (F2 — §9.1 detector 2), `"envelope_decode_failed"` (F2 — §9.1 detector 1), `"newer_than_build"` (F4 — the downgrade guard, §7.3), `"content_id_unresolved"` (a D8 drop that removed a non-default value, §6.6.1 item 4). These five are the whole vocabulary the save layer writes.

**The quarantine read gate — refuse-all.** Reading the `quarantine` store **refuses the whole list** when any stored entry fails to decode as a quarantine record `{ envelope, reason, at }`: one foreign or planted entry makes every read refuse, with a one-line diagnostic **naming the poison entry** — rather than skipping the unreadable entry and annotating the rest. Refuse-all is the owner's decision over skip-and-annotate: it is the smallest option (`AGENTS.md` §5), and quarantine is a debug aid (§9.3's own framing), not a player surface — item 5 above still holds, no MVP UI reads it. The refusal is a read-gate diagnostic for support tooling; it never blocks the load pipeline, which does not read `quarantine` at all.

### 9.4 Acceptable versus unacceptable loss — the line

**Unacceptable (must never happen; the design exists to prevent it):**

- Loss of Essence or statistics already committed by a **prior** settle.
- Loss of bought skill-tree points or gear (the player spent Essence or gold on them).
- Loss of an owned creature (R-15.7: unlocks are one-way, never revoked).
- A committed profile becoming **unreadable** because a later write was interrupted (prevented by transaction atomicity, §8.3).

**Acceptable (bounded, and the design says so):**

- The Essence/stats of a run whose **settle write was interrupted before it committed** (crash between `RUN_RESULTS` and the commit, §11.3). This is the *in-progress* run from the player's perspective and is the single accepted loss of the §1.3 durability goal. Worst case: one run's Essence.
- The **last one change** when recovery falls back to `profile_backup` (F2) — e.g. the most recent purchase is rolled back if that purchase's write is what corrupted the record. Bounded to one write.
- A **dropped meta-upgrade key or owned-creature id** whose content no longer exists and has no migration entry (§6.6) — a content-authoring error; the Essence spent is not refunded in MVP. Bounded, logged, and stated here rather than hidden.
- **The non-rank data of an unconverted guest session** — the Essence (D1), unlocks (D3), statistics (D4) and stage completions (D5) a guest session earned and never converted. It was **never written and never banked** (T1's account half is suppressed, T6 never fired — §8.1.2), so at session end it is discarded: bounded to the never-credited runs of that one session, and **the owner accepted it against this line** (the guest rule, §8.1.2 — *"guest data are only keep when it converts to an account after it ends the session"*). Because the data was never banked, **nothing on the unacceptable list fires**: no prior settle is lost (§1.3), no purchased meta level is lost (guest play spends no banked Essence), and no owned creature is revoked (R-15.7 — the unlock was never recorded, §8.1.2). The rank lane is **not** in this discard: `characters[charId]` is written at every guest settle and persists (§8.1.2).

Everything outside these lines is a **defect**, not a design trade.

### 9.5 Known limitation — multi-tab

MVP assumes one tab (§3.4). If the player opens a second tab, each tab has its own in-memory cache and its own queue; the second tab's boot reads the current profile once, and neither tab observes the other's later writes. Concurrent settles in two tabs could each write a profile based on a read from before the other's commit, and the **later commit wins** (last-writer-wins at the record level), potentially losing the other tab's run Essence. This is within the §9.4 "bounded" class but is *not* defended against in MVP. It is called out as a limitation; cross-tab locking/synchronisation is `## Deferred`. **D8 inherits this limitation unchanged, per key** — two tabs settling for the same character race on `characters[charId]` and last-writer-wins; two tabs on *different* characters do not interact at all, which is a small incidental improvement over the single-profile case, not a defence.

### 9.6 D8 participation in the backup and quarantine paths — the statement

**D8 participates in both, per record, with one deliberate asymmetry at the whole-store level.**

| Path | D8 participation |
|---|---|
| **One-deep backup (§9.2)** | **Yes — a per-character one-deep backup.** Every `characters[charId]` write promotes the current value into `characters_backup[charId]` inside the same transaction (§3.3.2's four steps). The semantics are §9.2's exactly, one generation deep, **per key**: "the last character-tier change" is recoverable, "the corruption predates the last write" falls through to the D8 default (§6.10), not to a fresh profile. |
| **Quarantine (§9.3)** | **Yes.** A rejected `characters[id]` envelope is copied to `quarantine` with `{ reason, at }` — the same store, the same cap (`SAVE_QUARANTINE_MAX`), the same no-UI rule — before that character's default is written. **§6.10 states which F-classes do this**: F2 both-slots-bad, F4, F5. A pure F3 repair does **not** quarantine (nothing was rejected, only repaired), exactly as the profile behaves. |
| **`SAVE_QUARANTINE_MAX`** | **Unchanged and not raised for D8** (see the asymmetry below). |
| **Recovery notice (§9.3, §7.5)** | D8 uses the **same** one-line, non-blocking messages, **scoped to a character**: "We recovered that character's progress from a backup." / "A character's saved progress could not be read; its record was reset." **Never** the profile-level F5/F6 text, because the profile was not lost. |
| **Restore UI** | **None**, same as the profile (§9.3.5); no MVP UI reads `quarantine`. |

**The asymmetry, stated rather than left implicit:** there is **no** `characters_backup` *whole-store* fallback analogous to "primary bad → try the backup record" at the profile level, because the store's unit is one key, not one record. The per-key promote **is** the whole of D8's backup story, and it is sufficient: each character's history is one generation deep, which is precisely §9.2's guarantee. **Consequence:** if `characters_backup[charId]` is itself corrupt while `characters[charId]` is corrupt (the F6 shape, per key), that character resets to `defaultCharacter()` and **the profile is untouched** (§6.10). A per-store backup *record* would add a second, redundant copy with no key to name it — rejected as complexity with no matching failure mode (the §9.2 "why not a deeper ring" argument, applied per key).

**A quarantine-cap interaction, stated because it is a real consequence:** `SAVE_QUARANTINE_MAX = 3` is a **whole-store** cap, and one bad boot can now quarantine a bad `profile` **plus** up to three bad character records — so the oldest entries are evicted sooner than before D8 existed. **The cap is not raised** (AGENTS.md §4: do not raise a cap to make a feature work; and §9.2/§9.3 call quarantine *"a debug aid, not a feature"*). The practical effect is bounded and acceptable: a support conversation inspects the three most recent failures, which is what the cap already meant. **Recorded here rather than left to be discovered.** If D8's arrival is judged to have made the cap too small in practice, that is a rulebook-adjacent decision for the owner — **Escalation E-12.2**.

### 9.7 D8 entries in the §9.4 loss line

Added to §9.4's existing classes, not as new classes:

- **Unacceptable:** loss of a character's `tier` or personal bests **because of a write that was interrupted after it was reported committed** — the same guarantee D1–D5 have, via §3.3.2's per-key atomicity. Loss of a *different* character's record due to a failure in one character's record is **also** unacceptable, and §6.10's isolation is what prevents it.
- **Acceptable (bounded):** the **last one change** to one character's record when recovery falls back to `characters_backup[charId]` (F2), bounded to one write for one character; and a **dropped character record** whose content id no longer resolves and has no migration entry (§6.6.3, §3.3.5) — the same bounded, logged, content-authoring-error class §9.4 already names for a dropped meta-upgrade key or owned creature. A lost `tier` is **not refunded** in MVP, matching §9.4's existing no-refund line for content removed out from under a purchase.

---

## 10. Settings persistence

### 10.1 A separate record — and why separating is preferable

Settings live in their **own record** (`settings` / `settings_backup`), not inside the profile:

1. **Blast-radius isolation.** A corrupt or unmigratable settings record must **never** take progression with it, and vice versa. Because they are separate records with separate integrity checks and separate backups, a failure in one is contained: a bad settings record falls back to `defaultSettings()` and the profile loads untouched; a bad profile falls back to the backup while settings survive.
2. **Different write cadence.** Settings change on a debounced UI cadence (T3); progression changes on discrete gameplay events (T1/T2). Different cadences, different coalescing rules (§8.2), different transactions — one record would force the debounce onto progression or the immediacy onto settings.
3. **Different migration lines.** A settings-shape change (a new setting) should not bump the profile's `saveVersion` and drag progression through a migration; separate records give settings their own `saveVersion` and its own (usually empty) chain. *The three record kinds share one `SAVE_VERSION`. An additive settings field is still added without a bump (§5.2 A5, the UI v2 fields); each kind has its own chain (built in branch B4), and every bump ships an identity step for settings and characters (§16.2, D-475).*
4. **Optionality.** Settings are the one domain with a *harmless* default for every field (R-4.2, R-11.5, R-14.11, §5.2 A5), so losing them is a non-event — which makes them exactly the data safe to isolate and reset independently.

### 10.2 The rule

**A corrupt settings record must never take progression data with it.** Because the two are separate records with separate pipelines, this is structural, not an extra check: `loadSettings` failing and falling back to defaults cannot touch the `profile` record, and `loadProfile` falling back to `defaultProfile()` cannot touch `settings`. The two loads share no transaction and no store (§8.3).

Settings fail per §7.3 exactly like a profile (same envelope, same integrity, same F-classes) but with a weaker consequence: every F-class for settings ends in `defaultSettings()` (repair-with-defaults at the whole-record level) **except** where preserving is free. After an F1 read failure, F4 or F5 that default is session-only: settings writes are refused until a later `loadSettings()` reads the record (§7.3). A settings loss is never reported as a progression problem, and a settings failure never blocks a profile load (they load independently; neither awaits the other).

---

## 11. Anti-double-commit

### 11.1 The mechanism

The rule is R-15.4 ("a run's Essence is banked exactly once") and the state machine is `05-progression-meta.md` §8.3 (`UNSETTLED → SETTLING → SETTLED`, guarded by `lastSettledRunId`). This document supplies the **durable half** of that machine:

- **The run id is `runSeed`** (R-1.2), unique per run, non-zero. It is the settle key.
- **`lastSettledRunId` is persisted** inside the profile payload (§5.1), written **inside the same transaction** as the balance/unlocks/stats it settles (§8.3). It is never written in a separate transaction.
- **`settleRun(result)` is guarded before it mutates:** if `result.runId === cache.lastSettledRunId`, the call is a **no-op** — it returns `{ alreadySettled: true }` without touching the cache or the store. This catches the in-session double call (an event delivered twice, a retried handler).
- **The commit is what moves the machine to `SETTLED`, and the commit is what emits.** On the transaction's success, `SaveService` sets `state = SETTLED` and emits the lane-D `RunResultCommitted` (§3.5 step 7; `02` §8.2, §8.1.1). **A no-op settle emits nothing** — the `alreadySettled` path above returns before the emission, so a re-delivered `RunEnded` can never produce a second `RunResultCommitted` and a consumer never sees a duplicate commit notification. That is the same singular-guard argument §11.2 makes for the transaction, applied to the event: one settle, one commit, one emission.
- **The durable guard catches the cross-session double call:** after a reload, the cache's `lastSettledRunId` is loaded from disk; a re-delivered `RunEnded` for the same run is again a no-op.
- **D8 adds no second idempotency key and no second guard.** The character tier is written **only** by a settle that already passed the `lastSettledRunId` guard, so a no-op settle writes **nothing** to `characters[charId]` either. If a re-delivered `RunEnded` were to reach the D8 write path independently, it would have to bypass `settleRun` — which no code path does. **The guard is singular by construction:** there is one settle entry point and one guard, and D8 rides behind it (§6.9.3).

### 11.2 Why one transaction, not two

The three things that must be true together — `essenceBalance` increased by the settled whole Essence of `essenceEarned` (R-15.4), the unlock recorded, and `lastSettledRunId = runId` — are written in **one** `readwrite` transaction (§8.3). If they were split, a crash between them could bank the Essence without recording `lastSettledRunId` (→ a re-delivery double-banks) or record `lastSettledRunId` without banking (→ the Essence is lost silently). The single transaction makes "banked" and "marked banked" the same event, which is the whole point of the §8.3 state machine.

### 11.3 Reload after a crash between the run ending and the write completing

The precise behaviour, because it is the one case the anti-double-commit rule and the §9.4 loss line must agree on:

1. `RUN_RESULTS` reached; `RunResult` frozen in memory (05 §6.4); `settleRun` called; the transaction is **open but not committed**.
2. Crash or tab close. IndexedDB aborts the open transaction; `profile` and `profile_backup` retain their **prior committed** values (§8.3). No part of the settle reached disk.
3. Reload. The loader reads `profile`; `lastSettledRunId` is the id of the previously settled run (or `0`). The crashed run is **not** in durable state.
4. **The crashed run is not credited.** There is **no checkpoint and no replay** of the in-flight `RunResult`: it lived only in memory (it was never persisted, §1.1), so it is gone. The player's durable Essence reflects every run settled **before** this one, and nothing for this one.
5. **Decision (S11.3, resolving 05 Q-5.D):** MVP **discards** the interrupted run rather than checkpointing it. Checkpointing would require persisting the `RunResult` **before** the settle (a second durable write per run end), which contradicts R-18.8's single-write-per-event intent and 05 §8.1. The cost is bounded to one run's Essence on a crash at that exact instant (§9.4) and **never** a double-bank.
6. **If the write DID commit before the crash**, the reload sees the new `lastSettledRunId`; if the player's session somehow re-delivered the same `RunEnded`, step 11.1's guard makes it a no-op. Either the run is banked exactly once, or it is banked zero times — never twice.

The invariant, stated as a test (§13.3): **for any interleaving of {settle, crash, reload, re-deliver}, `essenceBalance` increases by `result.essenceEarned` either once or zero times, and `lastSettledRunId` equals `result.runId` iff the run was banked.**

### 11.4 Purchases are not affected

Camp purchases (T2′: tree points and gear operations; the Lab's T2 is retired, R-15.15) are not run-scoped and carry no `runId`; their guard is different and simpler — a purchase is a single in-session UI action, serialised on the same queue (§8.4), and checked against the **current** Essence balance before it debits. A purchase cannot double-charge because the second click sees the already-debited cached balance and fails the affordability check (05 §9.4). The `lastSettledRunId` guard is specific to run settle.

---

## 12. Future server-sync seam

**One section. What would change, what isolates it, what must not be built.** This is a seam statement, not a design.

### 12.1 What isolates it

The interface is **`SaveBoundary`** (10-modules §11, the L6-owned boundary). `services/save/save-service.ts` implements it; the app holds a `SaveBoundary`, never the concrete service (IR-12). Everything below `SaveBoundary` — envelope, pipeline, migration chain, backup, quarantine — is the local implementation.

```
SaveBoundary (shape, already defined in 10-modules §11):
  loadProfile(): Promise<ProfileDoc>
  settleRun(result: RunResult): Promise<SettleResult>
  loadSettings(): Promise<SettingsDoc>
  saveSettings(settings): Promise<void>
  subscribeProfileChange(listener): () => void
```

**A note on this block.** `10-modules.md` §11 is the **owner** of `SaveBoundary` and its signatures; this block is a **consumer's echo** of that interface, reproduced only to show which members the persistence phase implements. `10` §11 declares `settleRun(result: RunResult): Promise<SettleResult>`, and this document uses that spelling. **Where this block and `10` §11 ever disagree, `10` §11 wins and this block is corrected** — never both edited. The settle outcome's *shape* (`{ runId, essenceAdded, newBalance }`, §3.5 step 7) is `12`'s; its *name* at the boundary is `10`'s.

### 12.2 What would change (and only this)

- **A remote `SaveBoundary` implementation.** A future server-backed profile would be a **new implementation of the same interface**, selected at the L6 composition root; `ui`, `app` and every consumer stay unchanged. This is the seam doing its job (10-modules §11; `17` §2).
- **The storage adapter behind the envelope.** The `idb`-backed adapter (a `StorageAdapter` over `profile|profile_backup` and, since D8, `characters|characters_backup`) is the only storage code; a remote adapter would fetch/put the same envelope. The envelope, versioning and migration chain are storage-agnostic and would be reused verbatim.
- **A key scope.** The fixed `"local"` key (§3.2) would become account-scoped. **Not built now.** *(D8's record keys are content ids, not account keys — `§3.3.3` — so they are unaffected by a future account scope, which changes the **`profile` key** and would add an account dimension *around* the character store rather than inside its key.)*
- **The server leaderboard.** Explicitly **not** designed here; it is `17-backend-and-services.md`'s (post-MVP). See §12.4.

### 12.3 What must NOT be built now

> **Amended 2026-12-11 (D-664):** accounts and cloud sync for the profile, settings and character records are now designed in `17-backend-and-services.md` §4 to §14 and may be built as written there. The bullets below still bind everything that doc does not cover: no analytics or telemetry, no leaderboard, no other server endpoint, and `SaveService` remains the only local writer.

- **No accounts, no authentication, no session, no profile ids, no user table.**
- **No cloud sync, no upload/download, no conflict resolution, no merge, no last-writer-wins policy across devices.** Conflict resolution is explicitly **not designed here** — it is the hard part of a future change, and designing it now would create a placeholder the MVP does not need (AGENTS.md §5).
- **No analytics, no telemetry, no crash-reporting service, no server endpoint.** None is in the init brief (brief §20 ceiling).
- The only concession to the future is that the code sits **behind `SaveBoundary`** and the envelope carries `createdAt`/`updatedAt` (§4.1) — both of which are already justified for the local case, so nothing is added "for later". If a future decision needs more, that is a future decision.

### 12.4 The "no conflict resolution" line, recorded as load-bearing

§12.2's "no conflict resolution" becomes load-bearing the moment a server copy and the local copy are both written for one player. That is a **post-MVP, accounts-exist** state (`17` §3), and MVP has no accounts (§12.3). **What this document does about it: nothing, deliberately, and it says so.** Conflict resolution is still **not designed here**.

**What D8 changes about that risk — the honest statement.** D8 adds a **second record kind per player** (one `profile` + up to one `characters[id]` per creature). Within MVP that is **not** two *writers* and **not** two *records for the same fact*: `profile` is the account authority and `characters[*]` is a derived, finer slice of it (§2.9.3), both written by the one `SaveService` on one queue (§8.4). **So the condition does not fire in MVP.** It fires when a **server** copy and the local copy are both written for one player, and at that point a per-character map is one more thing that has to be merged, which makes "the hard part" slightly harder, not different.

> **Escalation E-12.4** (below) records the same note for `17`'s owner: D8 adds one more mergeable thing.

---

## 13. Testability

### 13.1 Testing the save service without a browser

- **The storage adapter is the seam.** `services/save/save-service.ts` depends on a `StorageAdapter` interface (open, get, put, `readwrite` transaction, delete), not on `indexedDB` directly. In tests, the adapter is replaced by:
  - an **in-memory fake** implementing the same interface (default for unit tests), and
  - optionally **`fake-indexeddb`** for an integration pass that exercises real transaction semantics (atomicity, `tx.done`, abort) without a browser.
- **`idb` is not imported by anything under test.** The `idb`-backed adapter is the only file that imports `idb`, and it is the only file tests replace. Migration logic, the envelope, the pipeline and the queue are all pure-I/O-agnostic and run in plain Node.
- **The pipeline is a pure function over inputs.** `runLoadPipeline(record | undefined, registry, buildVersion)` returns a discriminated result (`loaded | recovered | fresh`) plus a reason, with no side effects other than the adapter reads — so every F-class (§7.3) is asserted by calling it with a crafted record, no database required. **The D8 pass is testable the same way:** `runCharacterPipeline(record | undefined, charId, registry, buildVersion)` is the same pure shape for one character, and the **§6.6.1 key pass** is a pure function over a list of ids (`rewriteCharacterKeys(keys, migrations, savedContentVersion) → { kept, remapped, dropped }`) that needs no adapter at all.
- **No test imports `sim` runtime values.** `RunResult` is consumed as a **type** (IR-3a); a settle test builds a literal `RunResult` object (05 §6.1) — no sim is instantiated, no tick runs.

### 13.2 Unit-testing migrations

- **Each step is tested in isolation** (§6.3.2), because each step is a pure function: `expect(migrate_1_0_to_1_1(fixture_1_0)).toEqual(expected_1_1)`.
- **Each step gets a golden fixture and golden expectation**, both literals committed beside the migration — at `services/save/__fixtures__/`, **§13.3's single fixtures home**; `src/services/save/__fixtures__/` holds `profile_v1_0.json`, `profile_v1_1.json`, `profile_v1_2.json` (the current golden), `settings_v1_1.json` and `character_v1_1.json`. The `1.0 → 1.1` worked example (§6.5) is exactly such a fixture pair.
- **A chain test** runs the whole `PROFILE_CHAIN` from the oldest retained version to `SAVE_VERSION` (and the settings and character chains from their own start, `"1.1"`) and asserts the result validates against the current schema and equals a golden current-version document.
- **Purity is asserted operationally:** a step is called twice with the same input and the outputs are deep-equal, and a step is asserted not to touch the injected adapter (a spy that throws on any call). A step that reads a clock or the store fails the test.
- **The "does it test anything" rule applies** (AGENTS.md §4): deleting a step's body must fail its test. A migration test that passes with the step body emptied is a defect.

### 13.3 Fixtures and factories — real historical shapes for every version

- **Every supported `saveVersion` has a real, historical-shaped fixture** on disk: `services/save/__fixtures__/profile_v1_0.json`, `profile_v1_1.json`, `profile_v1_2.json`, `settings_v1_1.json`, `character_v1_1.json`, … Each is a **literal record as that version actually wrote it** (not a regenerated "ideal" — regenerating from the current schema would defeat the purpose by never containing the historical shape). The `1.0` fixture, for instance, must contain the `emberlingUnlocked`-style booleans of §6.5, not the `1.1` set.
- **A fixture is frozen** once its version is retired: it is the historical record and must not be edited to track schema changes.
- **Factories build current-version documents** for write-path tests: `makeProfile(overrides)` fills every field with its §2 default so a test states only what it varies. Factories are for the **current** version; historical fixtures are for **past** versions — the two are never conflated.
- **The pipeline's F-classes are each backed by a fixture:** a truncated `profile` (F2), a `profile` with a newer `saveVersion` (F4), a `profile` whose chain has no step (F5), a bad primary + bad backup pair (F6), a `profile` with a missing domain and an out-of-range value (F3 repair).
- **Anti-double-commit tests (§11.3):** a settle followed by a re-delivered settle for the same `runId` asserts one Essence delta; a settle whose transaction is aborted by the fake adapter asserts zero delta and an unchanged `lastSettledRunId`.
- **D8 fixtures and tests (§2.9, §3.3, §6.6.1, §6.10), each backed by a literal and each failing if the implementation body is deleted** (AGENTS.md §4):
  - **The existing-save outcome (§6.8) is the acceptance test of this whole change:** load a v-current `profile` fixture with **no** `characters` store at all; assert it loads unchanged, `saveVersion` gates nothing, **zero** migration steps run, `characters[id]` reads as `defaultCharacter()`, the account tier is byte-identical, and **no write is enqueued**. *Deleting the D8 code must leave this test passing; deleting the "no write" assertion must make it fail.*
  - **Key pass:** a store holding `guardian_verdant` with a table entry `{ from: guardian_verdant → guardian_rootbeast, sinceContentVersion: <newer> }` asserts the key is rewritten; with a `sinceContentVersion` **older** than the save's, asserts it is **not**; with two colliding keys, asserts one merged record with per-field `max()`.
  - **Orphan policy (§3.3.5):** an unresolvable key is dropped and logged; a resolvable-but-not-owned key is **retained**; `"emberling"` absent is filled with the default and **not** written.
  - **Failure isolation (§6.10):** a corrupt `characters["aquafin"]` asserts `aquafin` reads as default **and** the `profile` loads normally — i.e. **no** `defaultProfile()` is produced and **no** profile write-back is enqueued.
  - **Per-key backup (§9.6):** a failed `characters["emberling"]` write asserts `characters_backup["emberling"]` still holds the prior value and `characters["aquafin"]` is untouched.
  - **Settle ordering (§6.9):** an aborted second transaction (the D8 write) asserts the `profile` write **committed** and `lastSettledRunId` is set — the invariant is that a D8 failure can never roll back a bank.
  - **Defaults are never written (§5.3/§6.8):** loading three owned creatures with no `characters` records asserts the store is still **empty** afterwards.

---

## 14. Traceability

In-scope rule IDs mapped to the section implementing them and the owning module. "Module" is the `10-modules.md` module that holds the code; every row's module is `services/save` unless noted. Rule ownership stays with `01-core-rules.md`; `05` owns the field set; this document owns the format.

| Rule ID | What it constrains here | Section | Module |
|---|---|---|---|
| R-15.1 | the nine durable statistics are persisted | §2.4, §5.1 | `services/save` |
| R-15.4 | Essence banked once per run; `essenceBalance`/`totalEssenceEarned` | §2.1, §11 | `services/save` |
| R-15.5 | retired (R-15.15): D2 dropped at `1.6` | §2.2, §16.2 | `services/save` |
| R-15.7 | unlocks, one-way, never revoked; starter grant | §2.3, §5.4, §6.6, §9.4 | `services/save` |
| R-15.10 | Essence never lost on a failed run | §2.1, §9.4 | `services/save` |
| R-1.2 | `runSeed` is the settle key | §11.1 | `services/save` (consumes `RunResult`, IR-3a) |
| R-1.11 (incl. `R-1.11`'s victory clause (a)) | run-end is the settle trigger; stage completion | §8.1 (T1), §2.5 | `services/save` |
| R-1.13 | best-survival / best-score recorded | §2.4 | `services/save` |
| R-4.2 | cam sensitivity persisted + clamped | §2.6, §7.4 | `services/save` + `services/settings` |
| R-11.5 | difficulty persisted | §2.6 | `services/save` + `services/settings` |
| R-14.11 | reduce-motion persisted | §2.6 | `services/save` + `services/settings` |
| R-16.5 / R-16.8 | the save is **not** the replay hash; `contentVersion` is a reference, not a hash fold | §1.2, §4.1 | `services/save` (distinction stated) |
| R-18.8 | single writer; no write per frame; one write per event | §8, §3.1 | `services/save` |
| R-18.10 | file-based content versioning concept adopted for saves | §6.1 | `services/save` |
| R-18.15 | meta frozen at run start; settle reads the frozen `RunResult` | §3.5 | `services/save` |
| (10-modules §3.2, §10) | `services/save` is placed and is the sole IndexedDB writer | §3, §8.4 | `services/save` |
| (10-modules §11) | `SaveBoundary` is the seam | §12.1 | L6 composition root |
| (11 §4.2, §7.1, §7.2, §7.4) | adopted `schemaVersion`/`contentVersion`; content-migration table delegated to 12 | §6.1, §6.6 | `services/save` |
| (11 §5.1, §7.3) | the character content id is the D8 key; ids are stable, a rename is a delete + add | §3.3.3, §3.3.4, §6.6.1 | `services/save` (consumes the id; does not own the record) |
| (16 §2.1, §5.18.4, D-3/D-9/D-10/D-16) | why D8 is keyed by the content id and **not** by `modelId`/`objectId` | §3.3.3, §3.3.4 | `services/save` |
| **per-character durable tier (owner decision)** | **the per-character durable tier (D8) and the local rank exist; three tiers** | §2.9, §3.3, §5.5, §6.6.1, §6.7–§6.10, §8.1 (T5), §9.6, §9.7 | `services/save` |
| **owner scoping choice (a)** | **local ranking now; the server leaderboard is `17`'s and is cited, not designed** | §5.5.3, §12.4 | `services/save` (local half only) |
| **guest-mode decision (owner)** | **a guest run credits no account half; convert-at-run-end is the sixth trigger T6; the rank lane persists unconverted; the discard policy is accepted against §9.4** | §2 (lane note), §2.9 (lane note), §8.1 (T1 qualifier, T6 row), §8.1.1 (case row + note), §8.1.2, §8.2, §8.4, §9.4 (fourth acceptable bullet) | `services/save` (the guest path is selected at the L6 composition root — every write stays here, R-18.8) |
| **(`17` §1, §3; `19-client-security.md` §6)** | **the tamper argument's limit; the server-authority split; conflict resolution recorded as load-bearing** | §5.5.3, §12.4 | cited, not owned here |
| (05 §1.1, §6) | the durable set and `RunResult` are consumed; D8 stores a fold of the frozen result, never run state | §2.9.2, §6.9 | `services/save` |
| **(`19` §9 H10; `RESEARCH-browser-platform-facts.md` `E-9`/`R-9`)** | **durable data is best-effort by default and evictable; `persist()` is requested and both outcomes handled; the player's promised durability is stated per outcome; quota is a non-issue at this size** | **§1.3.1, §8.5, §8.6, §8.7** | `services/save` |

**Not in this document's scope (owned elsewhere, listed so the boundary is explicit):** the *values* of the counters (01), *when* Essence is granted and *what a run awards* (05 §7), the *set* of durable fields (05 §1.1), **the *meaning* of a rank or a tier and its thresholds/effects (05)**, the content versioning scheme itself (11), the module/layer placement rules and the barrel (10), and the run-result payload shape (05 §6).

---

## 15. What this document does not own

- **The rulebook's numbers.** Every bound (Essence values, stat ranges, tree and gear caps) is cited by ID; this document restates none of them (AGENTS.md §1). **This now includes the D8 tier's thresholds, names and effects, and any cap on `tier` — those are `05`'s model and `01`'s numbers (Escalation E-12.1), not this document's.**
- **What is durable.** `05-progression-meta.md` §1.1 declares the durable set; this document serialises exactly it and adds no field beyond the reserved empty `achievements` (§2.7) that 05 §12 anticipates, **and the D8 character tier (§2.9), which this document owns the storage of only.** *(`05` owns whether a field is durable and when; this document owns where its bytes live.)*
- **When Essence is granted and how much.** 05 §7 owns the reward calculation; this document only stores the resulting balance.
- **What a rank means.** 05 owns the tier model and the rank definition; §5.5 owns only **where the rank's bytes are stored** and the honesty statement that attaches to a client-held value. A trustworthy ladder is `17`'s (§5.5.3, §12.4).
- **The player-facing wording of any storage or eviction message.** §8.5 fixes the *claim* the design is entitled to make about durability in each `persist()` outcome, and §7.5 fixes the *content* of recovery messages; **no surface, and no player-visible string, is designed here.** `08-ui-ux.md` owns UI copy — **hand-off H-12.a** below. This is the same boundary §7.5 already draws, applied to the storage-mode statement.
- **When persistent storage is granted.** §8.5 states that the request is made and how both outcomes are handled; it does **not** claim a grant, because the decision is the engine's and is heuristic on Chrome and Safari. Whether it was granted is a per-session platform fact recorded for diagnostics, not a design decision this document can make.
- **The content versioning scheme and the content-migration *mechanism*.** 11 (§7.1, §7.4) owns both; this document adopts the definitions (§6.1) and specifies the table *contents and application* that 11 delegates (§6.6).
- **The run-result payload shape.** 05 §6 owns `RunResult`; this document consumes it as a type (IR-3a) and does not define it.
- **The module map, layer rules, and the barrel.** 10-modules owns them; this document places `services/save` where 10-modules §3.2 says and honours its import rules.
- **The replay tape and the state hash.** 02 §7.3–§7.5 and R-16 own them; §1.2 here only draws the distinction.
- **Server sync.** §12 is a seam statement; no accounts, auth, or conflict resolution is owned or designed here. **The server leaderboard is `17`'s and is cited, never designed (§12.4).**
- **Content records.** `11` owns `CharacterDef` and every other content record; this document keys a save by their ids (§3.3.3) and neither defines nor edits them.
- **UI.** No screen, no settings panel, no recovery modal is designed here; §7.5 fixes the *message content*, not the surface. **No rank/leaderboard screen is designed here** — the local rank's storage is specified (§5.5), its presentation is not.

## 16. The inventory and skill-tree domains (P4)

**Status:** the inventory domain (D9), the gold field, the per-kind chains and the `1.1 → 1.2` step are built (branch B4); the skill-tree domain (D10), the `1.2 → 1.3` step, the `1.3 → 1.4` rank step (D-545), the `1.4 → 1.5` keystone id step (D-549), the `1.5 → 1.6` step that drops the retired D2 (D-576) and the `1.6 → 1.7` upgrade-risk step (D-577), the `1.7 → 1.8` awakening step (D-695), the `1.8 → 1.9` seals step (D-696), the `1.9 → 1.10` glyphs step (D-699), the `1.10 → 1.11` mastery step (D-703), its validation and repair (§16.3) and its camp operations (§16.4) are built (branch B5). Numbers are `01` §22–§23's.

### 16.1 Two new profile domains and the gold field

| # | Domain key | Backing rule / owner | Record |
|---|---|---|---|
| D9 | `inventory` | R-23.1–R-23.8, R-23.14; `20` | items, equipped sets, materials, the next item uid |
| D10 | `skillTrees` | R-22.4, R-22.13, R-22.14; `21` | per-class ranks by node id and Essence spent (branch B5; ranks since `1.4`, D-545) |
| D1 (changed) | `currency` | R-23.17 | gains `goldBalance`, int `0..GOLD_BALANCE_MAX`, default 0 |

Both live in the `profile` record beside D1–D5 and D7 (§3.1), because both are account-wide
(`05` §20.1) and because a gear upgrade spends gold and a tree allocation spends Essence, both D1,
in the same transaction (§8.3). They are not in the D8 store: D8 must stay failure-isolated (§6.10), and a
cross-record reference from an equipped slot to an inventory item would break that.

```ts
/** D1, as changed (R-23.17) */
interface CurrencyDoc { essenceBalance: number; goldBalance: number; }   // both int ≥ 0

/** D9 */
interface InventoryDoc {
  nextItemUid: number;                                  // int ≥ 1; monotone; assigned at settle
  items: ItemRecord[];                                  // sorted by uid; unequipped ≤ INVENTORY_CAPACITY (R-23.8)
  equipped: Record<ClassId, Partial<Record<GearSlot, number>>>;   // slot → item uid; R-23.1
  materials: { ember_shard: number; aether_core: number };        // int 0..MATERIAL_STACK_MAX
  mendingSigils: number;                                // int 0..MATERIAL_STACK_MAX; R-23.27 (since 1.7)
  wardenSeals: number;                                  // int 0..MATERIAL_STACK_MAX; R-23.37 (since 1.9)
  hardenedSeals: number;                                // int 0..MATERIAL_STACK_MAX; R-23.37 (since 1.9)
  nextGlyphUid: number;                                 // int ≥ 1; monotone; R-23.41 (since 1.10)
  glyphs: GlyphRecord[];                                // sorted by uid; R-23.40 (since 1.10)
  ink: number;                                          // int 0..MATERIAL_STACK_MAX; R-23.41 (since 1.10)
  quarantined: ItemRecord[];                            // §16.3; not shown, not counted, never written over
  mastery: Record<string, number>;                      // weapon base id → victories, int ≥ 0; R-23.43 (since 1.11)
}
interface GlyphRecord {
  uid: number; trait: string; sub: string;              // GLYPH_TRAITS keys or a signature trait (R-23.43); sub ≠ trait (R-23.40)
  level: number;                                        // 1..GLYPH_LEVEL_MAX
  rerolls: number;                                      // int ≥ 0; R-23.41's reroll count
  socketedIn: number | null;                            // a held weapon's item uid, or null when loose
}
interface ItemRecord {
  uid: number; baseId: string; rarity: "common" | "rare" | "epic" | "ultimate";
  upgradeLevel: number;                                 // 0..GEAR_AWAKEN_CAPS[awakening] (R-23.6, R-23.35)
  affixes: { affixId: string; q: number }[];            // q in [GEAR_AFFIX_ROLL_MIN, 1] (R-23.5)
  spent: { ember_shard: number; aether_core: number; gold: number };  // for R-23.7's refund; gold includes rerolls
  rerolls: number;                                      // int ≥ 0; R-23.20's n
  attempts: number;                                     // int ≥ 0; R-23.25's attempt count (since 1.7)
  broken: boolean;                                      // R-23.26 (since 1.7)
  awakening: number;                                    // int 0..GEAR_AWAKEN_MAX; R-23.35 (since 1.8)
}

/** D10 */
interface SkillTreesDoc {
  byClass: Record<ClassId, { allocated: Record<string, number>; essenceSpent: number }>;  // node id to rank, keys sorted ascending; start node implicit
}
```

An item stores no stat values: values are recomputed from content and the rolls (R-23.4), so a
budget retune moves every item without a migration.

### 16.2 Migration

`SAVE_VERSION` is one number shared by the profile, settings and character records (§5.2 A5), so
a bump that only the profile chain could follow would turn every existing settings record and
character record into F5 (§7.3): settings back to defaults, every character's rank dropped. P4
therefore gives each record kind its own chain (`DECISIONS.md` D-475), and every version bump
ships one step per kind:

| Step | Branch | Profile | Settings | Character |
|---|---|---|---|---|
| `1.1 → 1.2` | B4 | adds `currency.goldBalance = 0` and `domainSchemas.currency = "1.1"`; adds `inventory` with its default (`nextItemUid: 1`, no items, no quarantined items, every class's equipped set empty, materials 0) and `domainSchemas.inventory = "1.0"` | identity: `saveVersion` only | identity: `saveVersion` only |
| `1.2 → 1.3` (built) | B5 | adds `skillTrees` with its default (every class empty, `essenceSpent: 0`, `allocated` a list of node ids as `1.3` wrote it) and `domainSchemas.skillTrees = "1.0"` | identity | identity |
| `1.3 → 1.4` (built) | D-545 | resets every class tree as R-22.4 resets it: adds each class's `essenceSpent` to `currency.essenceBalance` in full, writes `allocated: {}` (node id to rank) and `essenceSpent: 0`; carries a `byClass` entry for a class that had no tree when `1.4` shipped over unchanged and refunds nothing for it, as §16.3 keeps an unknown class (the step holds that class list frozen and never reads the content registry, so a class given a tree later does not change how a `1.3` save migrates); sets `domainSchemas.skillTrees = "1.1"`; rejects a `skillTrees` or `currency` it cannot read, an `allocated` that is not a list, or an `essenceSpent` that is not a count | identity | identity |
| `1.4 → 1.5` (built) | D-549 | renames the archer keystone's node id `windwalker` to `thistledrift` in `skillTrees.byClass.archer.allocated`, keeping its rank, with the keys sorted as §16.1 keeps them; the step holds both ids frozen and never reads the content registry; a record without the old id moves `saveVersion` only; a class holding both ids is left as stored, so §16.3's repair resets that one tree (R-22.4, refunding its `essenceSpent`) and the rest of the profile loads; `domainSchemas` unchanged | identity | identity |
| `1.5 → 1.6` (built) | D-576 | deletes the retired D2: removes `payload.metaUpgrades` and the `domainSchemas.metaUpgrades` entry; `currency.essenceBalance` is left unchanged (no refund, R-15.15); a record without D2 moves `saveVersion` only; every other key survives verbatim | identity | identity |
| `1.6 → 1.7` (built) | D-577 | adds upgrade risk to D9: every item in `items` and `quarantined` gains `attempts`, set to its `upgradeLevel` (every attempt before `1.7` succeeded; 0 when the level is not a count), and `broken: false`; the inventory gains `mendingSigils: 0`; `domainSchemas.inventory` becomes `"1.1"`; a field already present is never overwritten, so the step is idempotent; a record without an inventory moves `saveVersion` and the schema entry only | identity | identity |
| `1.7 → 1.8` (built) | D-695 | adds awakening to D9: every item in `items` and `quarantined` gains `awakening: 0` (no item could awaken before `1.8`, and every stored level is within the ★0 cap); `domainSchemas.inventory` becomes `"1.2"`; a field already present is never overwritten, so the step is idempotent; a record without an inventory moves `saveVersion` and the schema entry only | identity | identity |
| `1.8 → 1.9` (built) | D-696 | adds seals to D9: the inventory gains `wardenSeals: 0` and `hardenedSeals: 0`; `domainSchemas.inventory` becomes `"1.3"`; a field already present is never overwritten, so the step is idempotent; a record without an inventory moves `saveVersion` and the schema entry only | identity | identity |
| `1.9 → 1.10` (built) | D-699 | adds glyphs to D9: the inventory gains `nextGlyphUid: 1`, `glyphs: []` and `ink: 0`; `domainSchemas.inventory` becomes `"1.4"`; a field already present is never overwritten, so the step is idempotent; a record without an inventory moves `saveVersion` and the schema entry only | identity | identity |
| `1.10 → 1.11` (built) | D-703 | adds weapon mastery to D9: the inventory gains `mastery: {}` (no mastery could be earned before `1.11`); `domainSchemas.inventory` becomes `"1.5"`; a field already present is never overwritten, so the step is idempotent; a record without an inventory moves `saveVersion` and the schema entry only | identity | identity |

- **Per-kind chains (built).** `services/save/migrations` holds three ordered chains,
  `PROFILE_CHAIN`, `SETTINGS_CHAIN` and `CHARACTER_CHAIN`, each built by §6.3's rules.
  `planSteps(from, to, chain)` takes the chain to walk, and `attemptRecord` passes each record
  kind its own, which replaced the settings and character loaders' equal-version-only check. The settings and character chains
  start at `"1.1"`, the oldest version a shipped build wrote for them; an older record stays F5, as
  it is today.
- **Identity steps.** A settings or character step returns the payload unchanged and moves only
  `saveVersion`; `domainSchemas` is unchanged. A shape change to settings or a character record
  that needs more than a default gets a real step in its own chain, by the same rule.
- **The profile step.** `migrate_1_1_to_1_2` adds `currency.goldBalance = 0` only when `currency` is an object and carries no `goldBalance` already, and never overwrites one. It adds `inventory` with its `1.2` default (an empty inventory, frozen in the step rather than read from the live default) and sets `domainSchemas.currency = "1.1"` and `domainSchemas.inventory = "1.0"`. Every envelope key, payload key, `currency` key and `domainSchemas` entry survives verbatim. It throws (F5, §6.4) where no honest result exists: an `inventory` already present on a `1.1` record, or a `domainSchemas` that is not an object. A missing or non-object `currency` is left for §7.4's repair to fill with the default.
- **A migrated character record is written back** like a migrated profile or settings record: `getCharacter` writes the migrated record when a step ran, not only when repair changed it.
- **No data loss.** A `1.1` settings record and a `1.1` character record load under a `1.3` build
  with every field equal to the input; the profile keeps every `1.1` field and gains the new
  domains at their defaults. Write-back follows §6.4: only after migrate → validate → repair
  succeeds, as one atomic write per record.
- **Idempotent.** Every step is pure (§6.3). A record already at `SAVE_VERSION` runs zero steps, so
  loading, writing and loading again returns the same document; running a step's output through
  the loader again changes nothing. A crash before write-back leaves the old record on disk, and
  the next load migrates it again to the same result.
- **Completeness check.** A test asserts that every boundary in the profile chain from `"1.1"`
  upward has an entry with the same `from` and `to` in the settings and character chains, and
  fails when one is missing. Each step has a literal before/after fixture (§13.3), including a
  `1.1` settings record and a `1.1` character record walked to `1.3`.
- **Downgrade.** A `1.3` record read by a `1.1` or `1.2` build is newer than that build: `planSteps`
  returns `newer-than-build`, and the outcome differs by record kind. **Profile and settings:** F4 (§7.3, §10.2), a copy is
  quarantined, the session runs on an in-memory default, and every write to that record is refused,
  so the stored record is never overwritten. **Character records are not left untouched:** §6.10's
  per-record F4 copies the record to quarantine and then deletes it from the `characters` store, and
  the character reads as its default. Quarantine keeps only `SAVE_QUARANTINE_MAX` entries for the
  whole store (§9.6), so a downgrade with more character records than that loses the oldest copies:
  rank and personal bests for those characters are gone. Downgrading is not supported, and B4's
  release note says so.

These are `minor` bumps with a step, as `1.0 → 1.1` was (§6.5): the profile step makes a required
domain present, so the validated document always has it. Additive settings fields with a harmless
default still need no bump (§5.2 A5).

### 16.3 Validation and repair

Per §7.4, plus these domain rules (logged and repaired, never thrown; built in `validate.ts`):

- an item with an unknown `baseId` or `affixId` is moved to a quarantine list inside the domain and
  not shown, so a content removal never deletes a player's item silently;
- an equipped uid that names no item (or a quarantined one), an item of another class in a class slot, an item whose base slot is not the slot it sits in, a slot the class does not hold, or an item equipped twice (the first in class order, then slot order, keeps it) is unequipped and logged;
- `upgradeLevel`, `q`, `rerolls`, `goldBalance` and material counts are clamped to their rule bounds;
- an item's `awakening` (R-23.35) is an int in `0..GEAR_AWAKEN_MAX`, repaired by §7.4's numeric rules (a missing value becomes 0), and is read before `upgradeLevel`, whose bound is the cap of that awakening;
- an item's `attempts` (R-23.25) is an int `≥ 0` with no ceiling, repaired by §7.4's numeric rules as `rerolls` is (a missing value becomes 0); an item's `broken` (R-23.26) that is missing or not a boolean defaults to `false`; the inventory's `mendingSigils` (R-23.27) is an int in `0..MATERIAL_STACK_MAX`, repaired by §7.4's numeric rules (a count above `MATERIAL_STACK_MAX` is clamped to it, a missing one becomes 0). Each repair is logged;
- the inventory's `wardenSeals` and `hardenedSeals` (R-23.37) are ints in `0..MATERIAL_STACK_MAX`, repaired by §7.4's numeric rules as `mendingSigils` is (a missing value becomes 0);
- the inventory's `ink` (R-23.41) is repaired the same way; a missing or non-list `glyphs` becomes `[]`; a glyph that is not an object, has no unique int `uid ≥ 1`, or whose `trait` is not an R-23.40 trait or an R-23.43 signature trait, or whose `sub` is not an R-23.40 trait other than `trait`, is dropped; its `level` is clamped to `1..GLYPH_LEVEL_MAX` and `rerolls` to an int `≥ 0`; a `socketedIn` that names no held weapon, a weapon of another base for a signature glyph (R-23.43), or one past that weapon's socket count (in uid order), becomes `null`; `glyphs` is sorted by `uid`, and `nextGlyphUid` is raised past every glyph `uid`. A missing or non-object `mastery` becomes `{}`; a key that names no weapon base is dropped, and each count is repaired to an int `≥ 0` (R-23.43). Each repair is logged;
- an entry outside the item grammar (not an object, a `uid` that is not an int ≥ 1, a `rarity` outside R-23.2's four, a non-list `affixes`, an affix with no string id) or a repeated `uid` is dropped and logged: it has no honest per-field repair. `items` is sorted by `uid`, and `nextItemUid` is raised past every `uid` held (including quarantined ones) so a `uid` is never reused. Items already in `quarantined` are validated for grammar only, never re-judged against content;
- more than `INVENTORY_CAPACITY` unequipped items (R-23.8) is logged (`inventoryOverCapacity`, at install) and loaded as it is: repair never
  removes an item, the Armory shows the count over the cap, and the next settle applies R-23.8's
  overflow salvage to the whole unequipped set;
- a class tree with any invalid allocation (an `allocated` that is not a map of node id to rank, an unknown node, a rank outside `1..maxRank`, a node not connected to the start
  node through held nodes, more than `TREE_POINTS_MAX` points, a keystone held without `TREE_KEYSTONE_GATE` points in its direction, a rank 3 or 4 held without its `TREE_RANK_GATE` points in its node's direction (R-22.21); an old list-shaped `allocated` is the same fault) is reset as R-22.4 resets it, refunding its whole
  `essenceSpent`, so repair never has to re-derive a price. A map whose keys are out of order is sorted and logged. Raising `TREE_PASSIVE_MAX_RANK` to 4 and `TREE_POINTS_MAX` to 50 (D-575) needs no migration step: a save written before it holds no rank above 2 and at most 30 points, both still legal, and `TREE_KEYSTONE_GATE` is unchanged, so no existing tree is reset or refunded on load.

### 16.4 Writes

*Built in `services/save/inventory.ts` and `services/save/skill-tree.ts` (pure) and `SaveService` (writes).* The logic is a set of pure functions over `ProfileDoc`; a camp operation returns `{ ok: true, doc, … }` or `{ ok: false, reason }` and never throws, and `SaveService` wraps each in the same read-modify-write, queue and rollback path as `purchase` (§8.3, §8.4), emitting no lane-D event. Choices the rulebook does not fix, taken as the smallest reversible option:

- **Gold price rounding.** R-23.6's price `15 × mult × (L + 1)(L + 2) / 2` is fractional for a Rare item at every odd step (`22.5` at `+0`), but `goldBalance` is a whole number (R-23.17). An upgrade charges the price rounded **up** to a whole gold (`Math.ceil`, in `inventory.ts`), and `spent.gold` records what was charged. `20-equipment.md` §6's Rare total of 1,260 is the unrounded sum; the rounded total differs by a few gold. Reroll prices are whole already.
- **One item, one equipped set.** An item may sit in at most one class's equipped set: equipping a universal item that another class holds is refused (`equipped-elsewhere`) rather than moved. R-23.1 does not say; the validator unequips a duplicate the same way.
- **Unequip at capacity.** Unequipping into an inventory already at `INVENTORY_CAPACITY` is refused (`inventory-full`), since R-23.8 allows at most that many unequipped items.
- **Reroll.** R-23.20's generator is R-16.1's SplitMix64 stream with initial state `uid × 2^20 + n`; each draw is the stream's 53-bit float. The first draw picks the affix by `floor(u × candidates)` over `rollableAffixes` in ascending id, the second gives `q`. The replaced affix's own stat is a candidate; the implicit and the other affixes' stats (element-aware) are not. Cost: `rerollGold` and `REROLL_SHARDS`; only the gold joins `spent.gold` (R-23.7 refunds upgrade materials, not reroll shards).
- **Upgrade attempt and repair (D-577).** `upgradeItem` draws R-23.25's roll from the item's `uid` and `attempts` before raising `attempts`, applies R-23.24's outcome and returns it as `outcome` (`success`, `fail`, `reset` or `break`); every outcome charges and records the full price. It refuses `item-broken` for a broken item. `repairItem(doc, uid)` consumes `REPAIR_SIGILS` from `mendingSigils` and clears `broken`; it refuses `not-broken` and `no-sigil`. The hub port carries the outcome as `CampOutcome.upgrade` and words the refusals `ITEM_BROKEN` and `NO_SIGIL`.
- **Awakening (D-695).** `awakenItem(doc, uid)` refuses `no-such-item`, `item-broken`, `max-awakening`, `not-at-cap` and `insufficient`, in that order; otherwise it charges R-23.35's cost (gold rounded up), adds it to `spent` and raises `awakening` by one. `upgradeItem` stops at the cap of the item's awakening and a reset returns the item to its reset floor.
- **Seal costs and credit (D-696).** `awakenItem` refuses `no-seal` after `insufficient` when the step's `GEAR_AWAKEN_SEALS` row is short, and otherwise subtracts the seals with the rest of the cost. `settleRun` takes the run's setup (difficulty and challenge id) beside the result; after the loot credit it adds `sealsForRun` (`services/save/seals.ts`, R-23.37) to both counts, each held to `MATERIAL_STACK_MAX`. A settle with no setup pays no seals. The settle's loot report carries what it paid as `seals` (absent with no setup), and a report with any seal counts as news for the results screen.
- **Sigil credit (D-578).** `creditLoot` adds the ledger's `mendingSigils` (R-23.31) to the inventory's `mendingSigils`, held to `MATERIAL_STACK_MAX`; the excess is discarded and not listed in the report.
- **The credit report.** `creditLoot` returns the new document and a report `{ added, salvaged, goldDiscarded, materialsDiscarded }` for the results screen; `settleRun`'s result carries it as `loot` when it has anything to list.

- **Tree operations.** `allocateTreeNode(doc, classId, nodeId)` buys one more point (R-22.13, R-22.14, R-22.21) and returns `{ ok: true, doc }` or `{ ok: false, reason }`, where `reason` is one of `checkAllocate`'s refusals (`UNKNOWN_NODE`, `MAX_RANK`, `NOT_LINKED`, `KEYSTONE_GATE`, `RANK_GATE`, `POINTS_MAX`, `INSUFFICIENT_ESSENCE`) or `unknown-class`; on success it raises the node's rank by one with the keys kept sorted, adds the price to `essenceSpent` and deducts it from Essence in the same document. `resetSkillTree` clears the class (`allocated: {}`, `essenceSpent: 0`) and refunds R-22.4's share; it refuses `nothing-to-reset` on an empty tree. Neither throws or mutates its input.
- **domainSchemas on a migrated write.** `composeWriteText` carries the prior record's `domainSchemas`, so the first write after a migration keeps the old record's map and not the step's; the entry appears once a record is written from a map that has it. This is the existing behaviour for the `1.1 → 1.2` entries too.

New trigger points for §8.1, each one atomic transaction over the profile record: equip or unequip;
upgrade attempt (item level, `attempts`, `broken`, materials, `spent`, D1 gold together); repair (`broken`, `mendingSigils` together); reroll (the affix, `rerolls`, `spent`,
materials, D1 gold together); salvage (removes the item, adds materials and refunded gold); tree allocate (D10 and D1
together); tree reset. The settle (T1, T6) gains R-23.14's credit and R-23.8's overflow in its
existing single transaction (`05` §20.3), with the run's gold added to `goldBalance` and clamped
at `GOLD_BALANCE_MAX` (R-23.17).

## 17. The play history record (D-693)

*Built in `services/save/history.ts` (pure) and `SaveService.appendRunHistory` / `readRunHistory`.* A list of finished runs for the History tab (`08` §4.4a), so a player can re-open a past run's results screen. It is a display record: no settle, purchase or rule reads it, and losing it loses nothing the player earned.

- **Store and key.** `history` at `"local"`, rotated into `history_backup` by §9.2's one-deep promote. Its own migration chain, `HISTORY_CHAIN`, starts at `1.7` and is empty.
- **Payload.** `HistoryDoc { runs: RunHistoryEntry[] }`, newest first. An entry is `{ id, endedAt, creatureId, difficulty, summary, picks, defense }`: `id` is `"<endedAt>-<runSeed>"`, `endedAt` the wall-clock end in ms, `summary` the run's `RunResultSummary` as the results screen got it, `picks` the build tally's picks in pick order, `defense` `{ roundsCleared, devotionEarned }` for a defense run and `null` otherwise.
- **When it is written.** At the results edge, after the rank write, behind the same writability gate (§8): a run modified by the dev overlay, a stress-scene run or a run whose save is unwritable is not listed. One append per run; an id already present is a no-op. A local record newer than this build (F4) is never overwritten. The append never throws; a failed write loses that one entry.
- **Caps.** At most `RUN_HISTORY_MAX = 50` runs and `RUN_HISTORY_MAX_BYTES = 200000` bytes of payload JSON, the oldest dropped first, so the record fits the cloud's 262144-byte envelope (`17` §7).
- **Validation and repair.** A payload that is not an object with a `runs` array is rejected (§7.4). Otherwise every entry is rebuilt from its declared fields: an entry outside the grammar is dropped (`entry-dropped`), a duplicate id keeps its first copy and an out-of-order list is re-sorted (`sorted-deduped`). A field this build does not declare is dropped on read (§7.4's rule, applied early because the record holds nothing earned).
- **Sync.** The record syncs as store `history`, key `""` (`17` §9.4): a diverged history is merged without a prompt (union by id, local copy wins a shared id, then the caps), and the merge is uploaded on the cloud's revision.
- **Reset.** Reset progress (§8) clears `history` and `history_backup` with the other progress stores.

---

## Deferred (needs a decision)

1. **Preserving unknown fields across a round-trip.** §7.4 currently **drops** an unknown (newer-build) field on the next write. A future requirement to preserve them (e.g. so a save can survive a downgrade-read/upgrade-write cycle) would need a decision on where the unvalidated tail is carried. **Owner:** 12/11. **MVP:** drop.
2. **A deeper backup ring (N-slot).** §9.2 uses a one-deep backup. An N-slot ring for multi-generation corruption is deferred; it adds rotation/eviction/trust-selection complexity for a corruption class no MVP path produces. **Owner:** 12/14.
3. **Multi-tab coherence.** §9.5 states MVP assumes one tab; cross-tab locking or a storage-event listener is deferred. A decision is needed only if the MVP ever ships a "play in two tabs" surface, which it does not. **Owner:** 12/10.
4. **The first real content-migration table entry.** §6.6 ships `CONTENT_ID_MIGRATIONS` empty, consistent with 11 §7.4. The first non-empty entry arrives with the first content id rename and is then a decision on the rename's `sinceContentVersion`. **Owner:** 12/15 (this is 11 Deferred #17, now *specified* here but with no live entry).
5. **Refund policy for content removed out from under a purchase.** Closed for the Lab: the owner ruled no refund when D2 was dropped (D-576, §16.2). A future removal of bought content is decided with it. **Owner:** 05/12.
6. **`11-content-schemas.md` §7.2's "the run resumes" wording.** §6.6 notes that the MVP save persists no run, so the "run resumes" clause is inapplicable to this document's artefact; 11's "ids must resolve" intent is adopted in full. Whether 11 should reword §7.2 to say "the profile loads" is a decision for 11's owner. **Owner:** 11. (Recorded, not diverged silently.)
7. **Achievements' persisted shape.** §2.7 reserves an empty `achievements` field (resolving 05 Q-5.J) but does not design the model; when achievements enter scope, the shape (a one-way boolean set evaluated per settle, per 05 §12) becomes a decision. **Owner:** 05/12.
8. **A quarantine-inspection or restore UI.** §9.3 keeps quarantined records for support but ships no UI. Whether the MVP ever surfaces one is deferred; building it now would be scope the brief does not ask for. **Owner:** 12/ui.
9. **Envelope size / compression.** Not a concern at MVP save sizes (a few hundred bytes) and not addressed; if a future save grows (e.g. many unlocks/stages), whether to compress or shard is a decision. **Owner:** 12.
10. **The `tier` field's model — thresholds, names, effects, and any cap.** §2.9.1 stores a plain non-negative integer and declares **no** cap because the tier model is `05`'s and its numbers are `01`'s. Until `05` fixes it, `tier` is a durable counter this document can store and validate as `≥ 0`, and nothing more. **Owner: 05 (model) / 01 (numbers).** See **E-12.1**.
11. **Whether `runsCompleted` is needed at all, or is derivable.** §2.9.1 stores it per character; §5.4 enforces only the weaker `≤ statistics.totalRuns` because an older save's runs were never attributed to a character. If `05` defines a rank purely from bests, `runsCompleted` may be dropped — but dropping it now would lose the per-character history for saves already written. **Owner: 05/12.**
12. **A `characters_backup` whole-store fallback.** §9.6 deliberately ships **per-key** one-deep backup only, with no store-level backup record. If a real multi-key corruption mode appears (a store-wide failure that is not F1-class), a store-level copy becomes worth designing. **Owner: 12/14.**
13. **The D8 record's growth if `05` adds per-character unlocks or loadouts.** D8 currently stores four scalars. If a future pass adds a per-character item/loadout set, its order, its size, and whether it belongs in D8 or a new store become decisions (and possibly a `saveVersion` `minor` add — §6.7.4's rule). **Owner: 05/12.**
14. **The local rank's presentation and any "compare" surface.** §5.5 stores the rank and states the honesty boundary; it designs **no** screen. If a UI ever compares two local characters, or shows a personal-best table, that is `08`'s and must not be mistaken for a leaderboard. **Owner: 08 (with 12/05).** *The rank lane survives even unconverted guest sessions (§8.1.2), and the convert offer at the results step is an additional surface — both presentation questions stay `08`'s, still governed by `05` §17.7 (cited there, not restated), and a rank board must still not be mistaken for a leaderboard.*

15. **The lane-D envelope's `tick` field — the sentinel's retype is the `core/events` owner's, recorded deferred.** The lane-D envelope carries the structurally-required `tick` field, and the save side publishes the sentinel `-1` for "no valid tick" — the built, tested behavior, unchanged by this item. The honest fix is retyping `GameEvent` so `tick` is absent for lane-D events, and **that retype belongs to the `core/events` owner** (`02` §8.2's catalogue and the `core/events` type declaration), not to `12`: this document neither declares nor retypes `GameEvent`. Until the retype lands, `-1` remains the published sentinel by the existing convention; the conflict this item records lives in the envelope type, and it is recorded here because the save side is the sentinel's publisher.

16. **Adding `locale` and `highContrastHud` without a `saveVersion` bump.** §5.2 A5 kept `SAVE_VERSION` at `"1.1"` because the settings and character loaders then accepted only an equal version, so any bump would have refused every existing settings record and dropped every character record. §6.1 and §6.7 treat adding a field as a change of the record's shape, which would call for a bump. **Settled by `DECISIONS.md` D-475:** both rules hold. A5 stays for additive fields with a harmless default; a bump (the P4 domains, §16.2) ships a step for every record kind, and the settings and character loaders walk their own chains, so no bump refuses a settings record or drops a character record.

## Escalations (recorded for their owners — no new `R-*` ID is minted)

Per `AGENTS.md` §1 (*"If prose needs a value that has no ID, that is a rulebook gap — raise it, do not inline the number"*) and §8 (*"When the design is silent: … raise it as a design-doc amendment"*). **`12` mints no rule ID here**, matching `AGENTS.md` §1 "Rules about rules": a value with no rule ID is a rulebook gap, raised to the owner, never minted here.

| # | Gap / escalation | Owner | The line / fact that raises it |
|---|---|---|---|
| **E-12.1** | **The character tier's model and numbers have no owning rule yet.** §2.9.1 stores `tier` as an integer `≥ 0` and declares **no** cap, threshold, name or effect, because those are `05`'s model and `01`'s numbers. If `05` defines thresholds (e.g. tier N at score S) or a cap, that value needs an `R-*` ID before this document can cite it — per AGENTS.md §1 it must not be inlined here. | **`05` (model) / `01` (numbers)** | This document, §2.9.1: *"`tier` is typed as a plain non-negative integer with default `0` **and no upper bound declared here**"*, and `AGENTS.md` §1: *"If prose needs a value that has no ID, that is a rulebook gap — raise it, do not inline the number."* |
| **E-12.2** | **`SAVE_QUARANTINE_MAX = 3` is now shared across one profile record and up to three character records.** §9.6 records that one bad boot can evict older quarantined entries sooner than before D8. The cap is a debug aid (§9.3) and is **not** raised here (AGENTS.md §5). If the owner judges three entries too few now that the save has per-character records, that is a decision for the owner. | **owner (via coordinator) / 12** | This document, §9.6: *"`SAVE_QUARANTINE_MAX = 3` is a **whole-store** cap … the oldest entries are evicted sooner than before D8 existed."* |
| **E-12.3** | **If `05` names the rank as anything compared *between* players, the local storage here is insufficient and this document is not the fix.** §5.5.3 states that a client-held rank is not an anti-cheat mechanism and that only a server leaderboard (post-MVP, `17` §3) can make a ranking trustworthy. A rank that is compared across players must be authored/validated server-side (`19-client-security.md` §6). **This is the finding the task brief asked to be escalated if it arose.** | **`17`'s owner (server authority) / owner (scope)** | This document, §4.2: *"the checksum is not a signature and there is no secret key … a tampered save harms only its owner"*, and `19-client-security.md` §6: *"A trustworthy result requires a server that re-runs the deterministic sim"*. |
| **E-12.4** | **D8 adds one more thing a future merge must handle.** §12.2's "no conflict resolution" is load-bearing once accounts exist (§12.4). §12.4 records that D8 changes nothing about it **within MVP** (one writer, one derived record kind) and that a post-MVP *Fork*/*Adopt* merge now has a per-character map in addition to the profile. This is an acknowledgement, not a design. | **`12`'s owner (acknowledged) / `17`'s owner** | This document, §12.2 and §12.4. |
| **E-12.5** | **`11`'s own escalated boss-name discrepancy is adjacent to the D8 key risk, and is not resolved here.** `16` D-16 / `11` §5.18.5 item 27 leave `guardian_rootbeast` vs `guardian_verdant` open. It is a **boss** id, not a character id, so it does **not** affect a D8 key today — but it is the live proof that `11` §7.3's *"renaming an id is a delete + add"* rule is real, which §3.3.4 cites as D8's keying risk. Recorded so a future character-id rename is not mistaken for a new class of problem. | **`11` §5.9 (with `01` if a second boss is real)** | `16-object-specs.md` D-16: *"§4.4 — `01`/`06`/`09` say `guardian_rootbeast`/Rootbeast; `11` §5.9's example says `guardian_verdant`… **Needs `11` to reconcile its example.**"* |

### Hand-offs (named for their owners — this document does not edit them)

Distinct from the escalations above: an **escalation** records a gap this document cannot close; a **hand-off** names work that belongs to another document's scope by construction, and states what that document must decide. Each names the document, the section, what is needed, and why it is not done here.

| # | Hand-off to | Section | What is needed | Why it is not done here |
|---|---|---|---|---|
| **H-12.a** | `08-ui-ux.md` | the storage / settings / profile surface, and wherever a durability claim would appear | **Player-facing wording for the §8.5 storage-mode statement.** §8.5 fixes the *claim the design is entitled to make*: in persistent mode, progression is removed only by the player; in best-effort mode, **the browser may delete it if the device runs short of space, and the design does not promise otherwise.** Whether any surface says this, where, and in what words, is UI copy. The MVP position recorded here is **silent at the moment of denial** (§8.5) — if `08` chooses to surface it, the wording must not affirm a durability the platform has not granted (AGENTS.md §6; §5 no fake functionality). | **`08` owns UI copy and every surface (#15 above).** `12` owns the save format and the honesty boundary of the claim, not the string that expresses it. The same split §7.5 already applies to recovery messages. |