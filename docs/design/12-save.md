# 12 — Save system, versioning and migration

**Status:** authoritative for persistence; complete for MVP.
**Owner layer(s):** L3 `services` (`services/save/*` — the only IndexedDB writer, R-18.8). Consumes `RunResult` **type-only** from `sim/index` (IR-3a) and reads content ids as plain strings; it imports no sim runtime value.
**Depends on:** `DESIGN-CHARTER.md` (binding — §2.3 layer model, §2.5 stack/`idb`, §2.6 seams, §3 house style), `01-core-rules.md` (all `R-*` cited, never restated), `02-simulation.md` (§1.2 the sim/persistence boundary, §7.3–§7.5 replay tape vs save, §8.2 event catalogue, §8.3 delivery), `05-progression-meta.md` (owns *what* is durable and *when*: §1.1 run-scoped vs durable, §6 `RunResult`, §7 Essence rewards, §8.3 the ledger commit state machine, §9 permanent upgrades, §10 unlocks, §11 statistics, §12 achievements), `11-content-schemas.md` (§4.2 the `version` field, §7 content versioning and migration, §7.4 the content-migration table this document is delegated), `10-modules.md` (§3.2/§10 `services/save` is the single writer, §11 `SaveBoundary`), `docs/horden_spec_and_development_plan_init.md` v1.1 (§18 save system, §20 MVP ceiling).
**Referenced by:** `10-modules.md` (§3.2 places `services/save/*`; this document fills it), `14-testing.md` (migration and save-service tests), `15-roadmap.md` (the persistence phase), `05-progression-meta.md` (Q-5.D, Q-5.H, Q-5.J are decided here), `11-content-schemas.md` (Deferred #15 and #17 are decided here).
**Rule IDs owned:** none — every number belongs to `01-core-rules.md` and is cited by ID; this document owns the *wire format*, the *envelope*, the *migration chain*, the *write policy*, and the *recovery policy* of durable player data. Where a decision is required, it carries a local ID `S-<n>` (internal to this document, like `10-modules.md`'s `IR-*`; **not** a rulebook rule).

Contents: §1 boundaries and durability goal · §2 what is persisted · §3 storage layout · §4 the save envelope · §5 per-domain schemas · §6 versioning and migration · §7 validation, defaults and repair on load · §8 write policy · §9 corruption and recovery · §10 settings persistence · §11 anti-double-commit · §12 future server-sync seam · §13 testability · §14 traceability · §15 what this document does not own · `## Deferred (needs a decision)`.

---

## 1. Purpose, two boundaries, and the durability goal

This is the authoritative document for **durable player data**: what is stored, how it is versioned, migrated, written, validated, repaired and recovered. It owns the serialised form of exactly the set `05-progression-meta.md` declares durable (§1.1 of that document) and nothing more.

### 1.1 Boundary (a): a run is never saved — only the run RESULT is

`02-simulation.md` §1.2 states the sim/persistence boundary and `05-progression-meta.md` §1.2 names its single crossing. This document restates the consequence, because a save design that ignores it produces a game with two competing truths:

- **Run state is not persisted. Ever.** Positions, velocities, health, cooldowns, XP totals, ability slots, applied-upgrade counts, per-run reroll/banish budgets, banished-upgrade sets, spawn budgets, boss/stage FSMs, `runSeed`, and the four gameplay RNG stream states are **run-scoped** (05 §1.1) and are destroyed at run end. None of them is written to IndexedDB, at any checkpoint, by any code path.
- **The only thing that crosses from a run into durable storage is the `RunResult` payload** (05 §6), computed once at `RUN_RESULTS` and frozen (05 §6.4), then folded into the profile by the settle transaction (05 §7, §8.2).
- Run state is *reconstructible* from `(runSeed, inputTape, contentVersion)` — but only **in tests**, via the replay harness (`02-simulation.md` §10.3). That reconstruction is a determinism regression net, not a save/load feature. **MVP has no "resume an in-progress run" feature**, and this document must not imply one.

### 1.2 Boundary (b): the save file is not the replay hash

Two artefacts that both carry a number called "content version" are routinely conflated; they are different objects with different owners and different lifetimes:

| | Replay state hash / replay tape | The save file |
|---|---|---|
| Defined by | `01-core-rules.md` **R-16.5**, `02-simulation.md` §7.3, §7.4 | this document |
| Purpose | assert two runs of the same input tape are identical; detect sim divergence | remember the player's durable progression across sessions |
| Contents | tick counter, hashed component stores in ascending index order, session phase, level+XP, stream states 0–3 | Essence, permanent-upgrade levels, unlocks, statistics, completed stages, settings |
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

---

## 2. What is persisted

Exactly the durable set of `05-progression-meta.md` §1.1, the init brief §18, and R-15.1. Nothing else. Seven domains, each with its own `schemaVersion` in the envelope (§4):

| # | Domain key | Backing rule / owner | Record |
|---|---|---|---|
| D1 | `currency` | R-15.4, R-15.10 (05 §7) | Essence balance |
| D2 | `metaUpgrades` | R-15.5 (05 §9) | per-upgrade purchased level |
| D3 | `unlocks` | R-15.7 (05 §10) | owned creature ids |
| D4 | `statistics` | R-15.1 (05 §11) | the nine durable counters |
| D5 | `progress` | init brief §18 "completed stages"; R-1.11a | per-stage completion flags |
| D6 | `settings` | R-14.11, R-4.2, R-11.5 (05 §1.1) | player settings — **separate record** (§10) |
| D7 | `achievements` | init brief §18; 05 §12 (out of MVP) | **reserved, empty** |

D1–D5 and D7 live in one `profile` record (§3). D6 lives in a separate `settings` record (§3, §10) because it must be isolable (§10.2).

### 2.1 D1 Currency

| Field | Type | Default | Rule |
|---|---|---|---|
| `essenceBalance` | `number` (integer ≥ 0) | `0` | R-15.4, R-15.10 |

Essence is **never lost** on a failed run (R-15.10); the balance only ever increases via settle (05 §8.2) or decreases via a meta purchase (05 §9.4). Single scalar.

### 2.2 D2 Permanent upgrades

| Field | Type | Default | Rule |
|---|---|---|---|
| `levels` | `Record<MetaUpgradeId, number>` (int 0…`META_UPGRADE_LEVEL_MAX`) | `{ vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 }` | R-15.5 |

Keyed by the `MetaUpgradeDef.id` from `content/meta-upgrades` (11 §5.15). A missing key on load reads as level `0`. The five MVP ids are fixed by R-15.5; a new meta upgrade is a new key and needs **no migration** (a new id maps to default 0, per 10-modules §7.8). `Fortune`/`Magnetism` are post-MVP (R-15.5, 05 §9.2) and are **not** keys in MVP.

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

`creaturesUnlocked` is stored (R-15.1 requires the counter) but is **recomputed** from D3 on every load and every settle, never accumulated independently (05 §11.4). `totalEssenceEarned` accumulates `RunResult.essenceEarned` (05 §11.2); it is a lifetime gross figure and is **not** the same as `essenceBalance` (which is net of purchases).

### 2.5 D5 Completed stages

Init brief §18 names "Completed stages" among the persisted set; R-15.1 requires the `stagesCompleted` count; R-1.11a defines a stage completion as a Classic victory.

| Field | Type | Default | Rule |
|---|---|---|---|
| `stages` | `Record<StageId, { completed: boolean; firstCompletedAt?: number }>` | `{}` | R-1.11a |

`StageId` is a content id string (for MVP, the single campaign stage, e.g. `"classic_verdant_wilds"`, from `content/maps`). MVP populates exactly one entry, set to `completed: true` on the first Classic **victory**. `statistics.stagesCompleted` must equal the count of entries with `completed: true`; §7.4 enforces this invariant on load (in the direction that repairs the counter from the set, never the reverse). No MVP UI reads the per-stage flags; they exist because init brief §18 names completed stages as persisted data and because the count needs an authoritative home.

### 2.6 D6 Settings

| Field | Type | Default | Rule |
|---|---|---|---|
| `camSensitivity` | `number` (float, clamped `[0.1, 5.0]`) | `1.0` | R-4.2 |
| `difficulty` | `"easy" \| "normal" \| "hard"` | `"normal"` | R-11.5 |
| `reduceMotion` | `boolean` | `false` | R-14.11 |

Stored in a **separate record** (§3, §10). These are the three settings 10-modules §10 lists as owned by `services/settings`; the durable copy is this domain, and `services/settings` is the in-memory read surface. Only `reduceMotion` reaches the sim (via `RunConfig` at run start, R-14.11); the sim never reads the save.

### 2.7 D7 Achievements — reserved, empty

Init brief §18 lists "Achievements" among the persisted set, but MVP scope (brief §20.1) contains no achievement content, R-15.1 defines no achievement statistic, and `05-progression-meta.md` §12 places achievements **out of MVP** with no evaluation path. Decision (resolving 05 Q-5.J):

- The profile reserves a single namespaced, **always-empty** field `achievements: {}` with its own `schemaVersion` in the envelope.
- It has **no code path, no counter, no UI**. It is a schema reservation so a future addition is additive (a new key inside an existing domain) rather than a save-version bump. Reserving a *field* is not a placeholder module and not fake functionality (charter §5): nothing renders it and nothing reads it.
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
| The `RunResult` payload itself | Already folded into D1/D3/D4/D5 by the settle transaction; only `lastSettledRunId` (§11) is kept | 05 §8.2 |
| Run-scoped reroll/banish budgets, banished-upgrade set | Run-scoped | R-9.10; 05 §1.1 |
| Content records | Never embedded in a save; the save holds **ids** and a `contentVersion` reference | 11 §7.2 |

---

## 3. Storage layout

`services/save/save-service.ts` is the **only** module that opens IndexedDB (R-18.8; 10-modules §10 "Durable save state"). It uses `idb` (charter §2.5). No other module — not `sim`, not `render`, not `ui` — may call `indexedDB` or import `idb` (IR-10; 10-modules §6.1).

### 3.1 One record or one record per domain — the decision

**S3.1 (decision): two records, not seven.** The six duplicable progression domains (D1–D5, D7) live in **one** `profile` record; settings (D6) live in **one** `settings` record. Justification:

1. **Atomicity is the requirement, not granularity.** D1–D5 mutate together, always: a single settle transaction writes Essence + unlocks + statistics + progress + `lastSettledRunId` as a unit (05 §8.2, R-18.8), and a purchase writes Essence + one meta level as a unit (05 §9.4). If these lived in five records, "one transaction" would mean a five-store transaction whose partial failure modes are strictly worse than one store's. One record makes the atomic unit the same as the logical unit.
2. **Load is all-or-nothing anyway.** Every progression domain is read at bootstrap and held in memory (§3.3); nothing requires loading one domain without another. Per-domain records would buy no lazy-load benefit at MVP scale (the whole profile is a few hundred bytes).
3. **The cost of one record is a wider write.** Mitigated because writes are event-driven and rare (R-18.8, §8), not per-frame; rewriting the whole profile on a purchase is well within budget.
4. **Settings are split out for an independent reason** — a corrupt settings record must not take progression with it (§10). That is the one axis on which separation earns its cost; splitting further does not.

**S3.2 (rejected): one record per domain.** Rejected because it converts a one-store atomic transaction into a multi-store one for no benefit (§3.1.1), and because it invites per-domain load partiality that no MVP consumer needs.

### 3.2 Object stores, keys, and slots

A single IndexedDB database, one version, created lazily on first write:

| Object store | Key | Holds | Purpose |
|---|---|---|---|
| `profile` | `"local"` | the `SaveEnvelope<ProfileDoc>` (§4) | the live profile |
| `profile_backup` | `"local"` | the previous good `SaveEnvelope<ProfileDoc>` | one-deep backup for recovery (§9) |
| `settings` | `"local"` | the `SaveEnvelope<SettingsDoc>` (§4) | player settings |
| `settings_backup` | `"local"` | the previous good settings envelope | one-deep backup (§9, §10) |
| `quarantine` | auto-increment | a rejected envelope plus `{ reason, at }` | preserves an unmigratable/corrupt record for debugging without blocking a fresh start (§7, §9) |

- **Key scheme.** One fixed string key `"local"` per store. MVP is a **single local profile** (no accounts, brief §20; 10-modules §15 D7); an account-scoped key is the future-sync seam (§12) and is **not** built.
- **`ContentVersion` / id references.** The database name and the object-store names are stable and independent of `contentVersion`; a content change never renames a store.
- **Quarantine cap.** At most `SAVE_QUARANTINE_MAX = 3` quarantined entries are retained (oldest evicted); it is a debug aid, not a feature, and no UI reads it in MVP.

### 3.3 The in-memory cache and its invalidation

- **One cached copy.** `SaveService` holds the loaded `ProfileDoc` and `SettingsDoc` in memory after `loadProfile()`. All synchronous reads by `ui/hub` and `services/sim-bridge` (10-modules §10 readers) come from this cache; no reader opens IndexedDB.
- **Mutated in place, then persisted.** A settle or purchase mutates the cached document and then enqueues a write (§8.2). The cache is the read model; IndexedDB is the durable copy.
- **Invalidation points** (the complete list):
  1. **App bootstrap** — the cache is populated fresh from IndexedDB (`loadProfile`), running the load pipeline (§7).
  2. **Failed write** — if a write rejects, the in-memory mutation that produced it is **rolled back** to the last committed snapshot, and the cache re-reads from disk (§8.4). The cache is never left ahead of durable state on a failed write.
  3. **Migration on load** — after a successful migration the cache holds the migrated form and a write-back is enqueued (§6.5); until that write commits, a reload would re-migrate from the old record, which is idempotent (§6.3).
- **Not an invalidation point: multi-tab.** MVP assumes **one tab**. A second tab reads the profile once at its own bootstrap and does **not** observe another tab's writes (§9.5). Cross-tab coherence is Deferred; no storage event listener, no leader election, is built (`10-modules.md` introduces none).

### 3.4 Bridging async storage and the synchronous sim at run end

The sim runs synchronously at a fixed 1/60 s step and **cannot await IndexedDB** (`02-simulation.md` §3.1; the sim must stay headless and timer-free). The bridge is the sequence below, and it is exact:

1. The run reaches `RUN_RESULTS`. The sim emits `RunEnded(RunResult)` into the per-tick event buffer (`02-simulation.md` §8.2, §8.3) and freezes (`R-14.10`). **The sim never calls the save service and never awaits a promise.**
2. `RunResultSystem` computes and freezes the payload **synchronously**, inside the tick (05 §6.4). The payload does not touch storage.
3. The tick completes and the buffer swaps to the read buffer (`02-simulation.md` §8.3). On the **app side** (`app/run`), the drained `RunEnded` event is handed to `SaveService.settleRun(result)` — an `async` call returning a promise (the `SaveBoundary.settleRun` shape, 10-modules §11).
4. **What the sim does while the write is in flight: nothing.** The session is `RUN_RESULTS`, where only `CleanupSystem` ticks (`02-simulation.md` §6) and no sim mutation occurs. The sim has no reference to the promise and cannot observe it.
5. The results screen renders **immediately** from the frozen in-memory `RunResult` — the Essence earned, unlocks earned, and run stats are all already in the payload (05 §6), so no round-trip is needed to show results. The updated durable balance, if displayed, updates when the settle promise resolves.
6. If the player starts a new run (or returns to the hub) before the settle resolves, `app/run` **awaits the pending settle promise** before tearing down the run context. The L6 composition root owns this ordering; the sim and the save service never coordinate directly (IR-12).
7. On resolve, `SaveService` emits `RunResultCommitted { runId, essenceAdded, newBalance }` (05 §8.2) to the UI.

The key sentence: **the payload crosses once, at the app layer, after the producing tick; the sim neither blocks on nor observes the write.**

---

## 4. The save envelope

Every record is wrapped in an envelope. The envelope is the unit of integrity, versioning, and recovery; the payload inside is a domain document (§5).

```ts
// services/save/envelope.ts — type sketch only
interface SaveEnvelope<T> {
  saveVersion: string;                 // "major.minor" — the SAVE contract version (§6.1)
  domainSchemas: Record<string, string>; // { currency: "1.0", metaUpgrades: "1.0", ... } — per-domain (§6.2)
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

The checksum is computed over a **canonical serialisation** of `payload` (deterministic key order, integers where integers are declared) with a 64-bit FNV-1a, chosen so the save service carries no cryptographic dependency and matches the hashing family already in `core` (R-16.5 uses FNV-1a/xxHash64).

**It buys:** detection of a truncated, partially-committed, or bit-flipped record — i.e. it distinguishes "this record decodes but is not the record we wrote" from "this record is intact". It is the trigger for the recovery path (§9).

**It does not buy, and must not be described as buying:**

- **Authenticity or tamper-resistance.** A local single-player save can be edited by the player; the checksum is not a signature and there is no secret key. MVP has no accounts, no leaderboards, no PvP (brief §20), so a tampered save harms only its owner. **This is acceptable and stated deliberately** (charter §6 honesty).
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
    "progress": { "stages": { "classic_verdant_wilds": { "completed": true, "firstCompletedAt": 1793036000000 } } },
    "achievements": {},
    "lastSettledRunId": 2884109021
  }
}
```

`lastSettledRunId` (§11) rides inside the profile payload. A `settings` record uses the same envelope shape with a different payload (§5.2).

---

## 5. Per-domain schemas

The concrete shapes. §2 gave each field's type, default and rule in tables; this section gives the interfaces so a reader has the shapes in one place. Field names are copied **verbatim** from `05-progression-meta.md` §11.1 (statistics) and R-15.5/R-15.7; nothing is renamed.

```ts
// services/save/types.ts — type sketches only (no bodies)

/** D1 */
interface CurrencyDoc { essenceBalance: number; }                       // int ≥ 0; R-15.4, R-15.10

/** D2 */
interface MetaUpgradesDoc { levels: Record<MetaUpgradeId, number>; }    // int 0..META_UPGRADE_LEVEL_MAX; R-15.5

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

/** The profile payload: D1–D5 + D7 + the idempotency key (§11) */
interface ProfileDoc {
  currency: CurrencyDoc;
  metaUpgrades: MetaUpgradesDoc;
  unlocks: UnlocksDoc;
  statistics: StatisticsDoc;
  progress: ProgressDoc;
  achievements: AchievementsDoc;        // {}
  lastSettledRunId: number;             // u32; 0 = no run settled yet (§11)
}
```

### 5.2 The settings payload

```ts
// D6 — a separate record (§3, §10)
interface SettingsDoc {
  camSensitivity: number;               // float, clamped [0.1, 5.0]; R-4.2
  difficulty: "easy" | "normal" | "hard";  // R-11.5
  reduceMotion: boolean;                // R-14.11
}
```

### 5.3 Default construction

A fresh profile is constructed by `defaultProfile()` (§7.2), not by patching a partial object. `defaultProfile()` yields:

```
{ currency: { essenceBalance: 0 },
  metaUpgrades: { levels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 } },
  unlocks: { ownedCreatureIds: ["emberling"] },          // the starter grant (05 §10.6, R-15.7)
  statistics: { …all 0, creaturesUnlocked: 1 },           // creaturesUnlocked == unlocks.size
  progress: { stages: {} },
  achievements: {},
  lastSettledRunId: 0 }
```

`defaultSettings()` yields `{ camSensitivity: 1.0, difficulty: "normal", reduceMotion: false }`.

### 5.4 Cross-domain invariants (checked on load, §7.4)

| Invariant | Repaired by |
|---|---|
| `statistics.creaturesUnlocked == unlocks.ownedCreatureIds.length` | recompute `creaturesUnlocked` from D3 |
| `statistics.stagesCompleted == count(progress.stages where completed)` | recompute `stagesCompleted` from D5 |
| `unlocks.ownedCreatureIds` contains `"emberling"` | add it (starter is never revocable, R-15.7) |
| `unlocks.ownedCreatureIds` sorted, unique | sort + dedupe |
| every `metaUpgrades.levels` key ∈ the registry's `MetaUpgradeId` set; values clamped `[0, META_UPGRADE_LEVEL_MAX]` | drop unknown keys (with a content-migration lookup first, §6.6), clamp values |
| `currency.essenceBalance ≥ 0` | clamp to 0 |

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

// services/save/migrations/index.ts — the ordered chain (the only place steps are listed)
const CHAIN: { from: string; to: string; step: MigrationStep }[] = [
  { from: "1.0", to: "1.1", step: migrate_1_0_to_1_1 },
  // … one entry per version boundary; adding a version = one new file + one line here
];
```

**The rule for every step (S6.3):**

1. **Pure.** A step reads its input envelope and returns a new one. It performs no I/O, opens no store, emits no event, reads no clock, and touches no global. Given the same input it returns the same output.
2. **Independently testable.** A step is a pure `input → output` function, so it is unit-tested with a literal fixture and a literal expectation (§13.2) — no browser, no fake IndexedDB, no chain.
3. **Total over its declared input.** A step that declares `from: "1.0"` must handle **every** `1.0` record the loader can hand it (including partial/legacy ones the repair pass would otherwise fix), or explicitly reject (§6.4). It may not assume fields the `1.0` schema did not require.
4. **One version step.** A step moves `N → N+1` only. No step skips a version; a multi-version upgrade is the chain run end to end.
5. **Composable and idempotent-safe by construction.** Because each step is pure and monotonic in `saveVersion`, running the chain from `V` to current is deterministic. Migrating an already-current record runs zero steps.

**Where migrations live:** `services/save/migrations/`, one file per step, keyed and ordered by the `from`/`to` fields. Nothing outside `services/save` may import a migration (the barrel rule, 10-modules §4).

### 6.4 Migration on load, and the failure policy

The rule (**S6.4**):

- **Migrate on load.** The load pipeline (§7.1 step 4) detects the record's `saveVersion`; if it is **older** than the build's `SAVE_VERSION`, the chain runs from the record's version to current, step by step, in memory.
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
  "createdAt": 1793000000000,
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
- `progress` and `achievements` were **absent** in `1.0` and are **added** by the step with their defaults (`{}`), because `1.1` introduces both domains. `createdAt` was absent and is back-filled from `updatedAt` (the step may read the *input envelope's own* field — it reads no clock).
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

1. The save holds **ids only**, never content records (11 §7.2). In MVP the only content ids a *save* can hold are **meta ids**: `unlocks.ownedCreatureIds` (D3, creature ids), `metaUpgrades.levels` keys (D2, `MetaUpgradeId`), and `progress.stages` keys (D5, `StageId`). *(It holds **no** run ids: there is no saved run, §1.1.)*
2. **Before validation**, the loader applies `CONTENT_ID_MIGRATIONS` to every id the save holds, rewriting `fromId → toId` **only when** the migration entry's `sinceContentVersion` is **newer** than the save's `contentVersion` (i.e. the rename happened after the save was written). This is the sole mechanism by which an id in a save may change.
3. **After** the table is applied, each remaining id is resolved against the **running** registry (via the same id-existence check 11 §6.3 uses). Then:
   - **An id in D2 (`metaUpgrades.levels`) that no longer resolves → drop that key** (a removed meta upgrade; its Essence is *not* refunded in MVP — stated plainly in §9.4 as an accepted, bounded loss). Repaired silently; not fatal (§7.3 class F3).
   - **An id in D5 (`progress.stages`) that no longer resolves → drop that entry**, and `statistics.stagesCompleted` is recomputed from what remains (§5.4).
   - **An id in D3 (`unlocks.ownedCreatureIds`) that no longer resolves → drop that entry**, *except* `"emberling"`, which is re-added by the §5.4 starter invariant. Dropping an owned creature is a **content-authoring error**, not a player's fault; it is a repair-with-defaults outcome and is logged, not surfaced as an error.
4. **The sim never invents a replacement** (11 §7.3): the table is the only rename path, and it is explicit data. A save that names an id the table and the registry cannot resolve does **not** get a best-guess substitute.
5. **A `contentVersion` mismatch is reported, not fatal** (11 §7.2). The loader logs `{ savedContentVersion, runningContentVersion }`; if every id still resolves, the profile loads normally. This is the MVP's whole content-version story: **report + resolve ids + consult the (empty) table.**

> **Note to 11 (recorded here, not diverged silently).** `11-content-schemas.md` §7.2 says "the run resumes if every id it references still resolves." In the MVP there is **no saved run to resume** (§1.1): a save persists no run state, so no `contentVersion` mismatch can block *resuming a run*. The mismatch affects only the **meta ids** above. 11's sentence is therefore correct in spirit (ids must resolve) but its "run resumes" clause is inapplicable to `12-save.md`'s artefact; see `## Deferred`.

---

## 7. Validation, defaults and repair on load

### 7.1 The load pipeline, step by step

`loadProfile()` (and `loadSettings()`) run this ordered pipeline. Each step either proceeds, repairs, or aborts per §7.3. The pipeline is a pure sequence over data plus two storage reads; it makes no gameplay decision and touches no sim.

1. **Read.** Read the `profile` record from the `profile` object store. **Nothing is parsed or trusted yet.** If the read itself fails (store missing, quota error, `indexedDB` unavailable), treat as F1 (§7.3).
2. **Integrity check.** Decode the envelope; recompute the canonical FNV-1a over `payload`; compare to `envelope.integrity.value`. Mismatch → F2. (An envelope that does not decode at all → F2.)
3. **Version detect.** Read `envelope.saveVersion`. Classify: **equal** to the build's → skip step 4; **older** (minor or major) → step 4; **newer** (any difference putting the save above the build) → F4.
4. **Migrate.** Run the chain (§6.3) from the record's `saveVersion` to the build's `SAVE_VERSION`, step by step, in memory. Any step throws or a gap exists → F5. On success, `payload` is now current-shape; `saveVersion` is current.
5. **Validate.** Structural validation of `payload` against the current domain schemas: field presence and types, enum membership, ranges. Collect **all** errors (do not stop at the first). Classify each per §7.4.
6. **Repair.** Apply the repair rules of §7.4 (fill missing fields with defaults, clamp out-of-range values, drop unknown fields, apply the content-id pass of §6.6, enforce the §5.4 cross-domain invariants). Repair never invents data the player earned; it only restores declared defaults or recomputes a derivable value.
7. **Hand to app.** Return the validated, repaired `ProfileDoc`, install it into the in-memory cache (§3.3), publish it to `ui`/`sim-bridge`. If any **write-back** was earned (a migration ran, or repair changed the document), enqueue one profile write (§8); if nothing changed, no write.
8. **Recompute derived + invariant pass.** `creaturesUnlocked` and `stagesCompleted` are recomputed from D3/D5 (§5.4) as part of step 6; this step records the outcome (repaired / clean) for the diagnostics log.

Validation happens **before** any run can start, and the loader is the only place a save is validated — mirroring `11-content-schemas.md` §2.2's "validate once, then trust" for content, applied to the save.

### 7.2 Defaults

Defaults come from exactly two constructors, never ad hoc: `defaultProfile()` (§5.3) for a whole missing profile, and the per-field defaults tabulated in §2 for a missing field within an existing domain. A default is always the rulebook-minimal value: Essence `0` (R-15.4), every meta level `0` (R-15.5), unlocks `["emberling"]` (R-15.7, 05 §10.6), every statistic `0` (R-15.1), settings `{1.0, "normal", false}` (R-4.2, R-11.5, R-14.11). No default is invented where a rulebook value exists; no default is a fabricated achievement.

### 7.3 Failure classes and their outcomes

Each class states the outcome (repair-with-defaults / partial recovery / refuse-and-start-fresh) and exactly what the player is told.

| Class | Condition | Outcome | Player sees |
|---|---|---|---|
| **F1** | no record present (first launch), or the store/`indexedDB` is unavailable and no record exists | **repair-with-defaults** — `defaultProfile()`; nothing was lost | on first launch: nothing (silent). On a store error with no record: a plain line, "Starting a new profile." |
| **F2** | integrity mismatch, or the envelope fails to decode | **partial recovery** — try `profile_backup` (§9); if it passes, load it, and treat the primary as corrupt; if not, F6 | "We recovered your progress from a backup." or (backup also bad) "Your saved progress could not be read; a fresh profile was started." |
| **F3** | validation finds missing fields, out-of-range values, or unknown content ids | **repair-with-defaults** (per field / per id), rest of the document loads | silent unless a repair removed content (see F3 note). Logged with the field path. |
| **F4** | `saveVersion` **newer** than the build (downgrade) | **refuse-and-start-fresh** — original record **not** overwritten, quarantined copy taken | "This save was made by a newer version of the game and can't be opened here. Your progress is preserved but not loaded." |
| **F5** | a migration step throws, or no step bridges the gap | **refuse-and-start-fresh** — original untouched, quarantined copy taken | "Your saved progress is from an older format we couldn't upgrade. A fresh profile was started; your old save is kept for support." |
| **F6** | integrity bad **and** backup bad (primary + backup both unusable) | **refuse-and-start-fresh** — both quarantined | "Your saved progress could not be read. A fresh profile was started." |

**F3 note.** Repair is silent in the common case (a missing optional field filled with its default, an unknown future field dropped). It is **not** silent when repair *removes earned data* — a dropped meta-upgrade key or a dropped owned creature — in which case the loader logs it and, if the removed item is player-visible (an owned creature), shows a one-line note ("One unlock referenced content that is no longer present."). No repair ever fabricates a replacement.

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

- A numeric value outside its declared range is **clamped** to the nearest bound (`essenceBalance < 0` → `0`; a meta level above `META_UPGRADE_LEVEL_MAX` → the cap; `camSensitivity` outside `[0.1, 5.0]` → the bound) — repair-with-defaults, logged. Clamping to a rulebook bound is safe because the bound is the rule's own value (R-15.5, R-4.2).
- A non-finite number (`NaN`, `Infinity`) → replaced by the field's default (a `NaN` Essence would otherwise poison every later computation).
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

A durable write happens on **exactly four** events, and no others:

| # | Trigger | Writes | Rule |
|---|---|---|---|
| T1 | **Run end** — `RUN_RESULTS` reached and `RunResult` frozen, handed to `SaveService.settleRun` | profile (D1–D5 + `lastSettledRunId`) | R-15.4, R-18.8; 05 §8.2 |
| T2 | **Meta purchase** — a permanent upgrade is bought in the hub | profile (`essenceBalance` ↓, one `levels[id]` ↑) | 05 §9.4 |
| T3 | **Settings change** — cam sensitivity, difficulty, reduce-motion | settings record only | R-4.2, R-11.5, R-14.11 |
| T4 | **Migration/repair write-back** — the load pipeline changed the document | profile (and/or settings) | §7.1 step 7 |

**Unlocks do not have their own trigger.** An unlock is earned only at run end (R-15.7 conditions are run outcomes: complete a Classic run; defeat a boss), so it folds into **T1**'s single transaction — never a second write. This is why no T5 exists.

### 8.2 Coalescing and debounce

- **No write per frame. Ever.** The sim emits events; the save service writes only on T1–T4. A write is an IndexedDB `readwrite` transaction, not an allocation in a hot path, and is never reachable from the fixed-timestep update or the render loop (charter §4).
- **T3 (settings) is debounced.** A settings change schedules a coalesced write after a quiet period (`SETTINGS_DEBOUNCE_MS = 400`) and further changes within the window reset the timer, so dragging a sensitivity slider produces **one** write, not one per input event. On run start or page hide, a pending debounced settings write is **flushed immediately**.
- **T1/T2 are never debounced** — they are discrete, player-visible state changes; delaying them would widen the crash-loss window for no benefit.
- **Coalescing within a store.** If a T1 and a T2 are enqueued before either commits (e.g. a purchase fired in the results screen), the queue **merges** them into one transaction against the current in-memory cache, because both mutate the same cached `ProfileDoc`. Two separate transactions would risk the second reading a stale base.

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

  `next.integrity` is recomputed over `next.payload` **inside** this transaction, just before step 3, so the checksum always matches the bytes written. The settings store follows the same four steps over `settings`/`settings_backup`.
- **Interruption semantics.** If the transaction is interrupted anywhere in steps 1–3, it aborts and **neither** store is modified — the profile and its backup are unchanged. If it is interrupted **after** commit, the write is durable and the backup holds the immediately previous value. There is no window in which `profile` is unreadable.
- **Multi-store atomicity is not needed.** A settle touches only `profile`; a settings change touches only `settings`; the two never need to commit together (a setting does not affect progression, §10). This is a consequence of S3.1's record split and removes the only case that would have required a cross-store transaction.

### 8.4 Single-writer discipline

- **One writer per store.** `services/save/save-service.ts` is the sole opener of the `profile*` and `settings*` stores (R-18.8). Every write — T1–T4 — goes through its queue. No other module holds a database handle (10-modules §10).
- **The queue is a serial mutex.** `SaveService` maintains a promise chain per store (`profileQueue`, `settingsQueue`); each enqueued write awaits the previous one before opening its transaction. Two callers cannot open two concurrent `readwrite` transactions against the same store — the second waits. This is what prevents the classic lost-update corruption where two settles both read the old balance and both write a new one.
- **Reads are from the cache, not the DB.** A trigger mutates the cached document and enqueues the write; it never re-reads the store to compute the new value. The queue's serialisation means the cache is the single source of truth between commits.
- **Failed-write rollback.** If a transaction rejects, `SaveService` discards the uncommitted mutation (restores the cached document from the last committed snapshot), re-reads the store to confirm, surfaces a non-blocking notice, and retries **once** on a subsequent trigger. It does not leave the cache ahead of disk (§3.3.2). A persistent failure (quota, private-mode `indexedDB`) degrades to an in-memory session with a visible "progress won't be saved" notice — **never** a silent loss (charter §6).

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
- **Justification.** The realistic corruption this catches is "the last write committed something bad" — a bug that serialised a malformed payload, or a partial external write. The backup, holding the write *before* it, lets F2 recover **everything except the last change**. This is high value for one extra `put` and no extra transaction.
- **What it does not catch, stated plainly:** if the corruption predates the last write (a corrupt profile that was then written *over* by a later write, promoting the corrupt value into the backup), both slots are bad → F6 → start fresh. The backup is a one-generation undo, not an archive.
- **Why not a deeper ring (N-slot).** A ring of, say, 5 slots would recover from a corruption two-to-five writes back, at the cost of five times the storage per write and a rotation rule. At MVP save sizes (a few hundred bytes) the storage is trivial but the *complexity* is not: it adds rotation, eviction, and a "which slot do we trust" rule for a class of corruption (multi-generation) that no MVP code path is known to produce. **Deferred** (§`## Deferred`). The one-deep backup is the smallest reversible option (charter §8) that covers the realistic case.
- **Settings have their own backup slot** (`settings_backup`) for the same reason and the same one-deep rule, so a corrupt settings write cannot take progression data with it (§10).

### 9.3 The user-visible recovery path

1. Boot → `loadProfile` runs the pipeline (§7.1).
2. Primary is bad (F2): the loader tries `profile_backup`. If the backup passes the whole pipeline, it is loaded and a one-line notice is shown ("We recovered your progress from a backup."). If the backup also fails → F6.
3. Any record that fails and is **not** loaded (F2-with-bad-backup, F4, F5, F6) is **copied to `quarantine`** with `{ reason, at }` and the original primary is **left in place** (never deleted, never overwritten). A fresh profile is written to `profile` only after the quarantine copy is committed.
4. The loader then starts a fresh `defaultProfile()` and the game proceeds. **No modal blocks play**; the notice is non-blocking.
5. There is **no MVP UI** to browse `quarantine` or restore from it; it exists so that a support conversation has something real to inspect (console/DevTools). Building a restore UI is out of scope (brief §20).

### 9.4 Acceptable versus unacceptable loss — the line

**Unacceptable (must never happen; the design exists to prevent it):**

- Loss of Essence or statistics already committed by a **prior** settle.
- Loss of purchased meta-upgrade levels (the player spent Essence on them).
- Loss of an owned creature (R-15.7: unlocks are one-way, never revoked).
- A committed profile becoming **unreadable** because a later write was interrupted (prevented by transaction atomicity, §8.3).

**Acceptable (bounded, and the design says so):**

- The Essence/stats of a run whose **settle write was interrupted before it committed** (crash between `RUN_RESULTS` and the commit, §11.3). This is the *in-progress* run from the player's perspective and is the single accepted loss of the §1.3 durability goal. Worst case: one run's Essence.
- The **last one change** when recovery falls back to `profile_backup` (F2) — e.g. the most recent purchase is rolled back if that purchase's write is what corrupted the record. Bounded to one write.
- A **dropped meta-upgrade key or owned-creature id** whose content no longer exists and has no migration entry (§6.6) — a content-authoring error; the Essence spent is not refunded in MVP. Bounded, logged, and stated here rather than hidden.

Everything outside these lines is a **defect**, not a design trade.

### 9.5 Known limitation — multi-tab

MVP assumes one tab (§3.3). If the player opens a second tab, each tab has its own in-memory cache and its own queue; the second tab's boot reads the current profile once, and neither tab observes the other's later writes. Concurrent settles in two tabs could each write a profile based on a read from before the other's commit, and the **later commit wins** (last-writer-wins at the record level), potentially losing the other tab's run Essence. This is within the §9.4 "bounded" class but is *not* defended against in MVP. It is called out as a limitation; cross-tab locking/synchronisation is `## Deferred`.

---

## 10. Settings persistence

### 10.1 A separate record — and why separating is preferable

Settings live in their **own record** (`settings` / `settings_backup`), not inside the profile:

1. **Blast-radius isolation.** A corrupt or unmigratable settings record must **never** take progression with it, and vice versa. Because they are separate records with separate integrity checks and separate backups, a failure in one is contained: a bad settings record falls back to `defaultSettings()` and the profile loads untouched; a bad profile falls back to the backup while settings survive.
2. **Different write cadence.** Settings change on a debounced UI cadence (T3); progression changes on discrete gameplay events (T1/T2). Different cadences, different coalescing rules (§8.2), different transactions — one record would force the debounce onto progression or the immediacy onto settings.
3. **Different migration lines.** A settings-shape change (a new setting) should not bump the profile's `saveVersion` and drag progression through a migration; separate records give settings their own `saveVersion` and its own (usually empty) chain.
4. **Optionality.** Settings are the one domain with a *harmless* default for every field (R-4.2, R-11.5, R-14.11), so losing them is a non-event — which makes them exactly the data safe to isolate and reset independently.

### 10.2 The rule

**A corrupt settings record must never take progression data with it.** Because the two are separate records with separate pipelines, this is structural, not an extra check: `loadSettings` failing and falling back to defaults cannot touch the `profile` record, and `loadProfile` falling back to `defaultProfile()` cannot touch `settings`. The two loads share no transaction and no store (§8.3).

Settings fail per §7.3 exactly like a profile (same envelope, same integrity, same F-classes) but with a weaker consequence: every F-class for settings ends in `defaultSettings()` (repair-with-defaults at the whole-record level) **except** where preserving is free. A settings loss is never reported as a progression problem, and a settings failure never blocks a profile load (they load independently; neither awaits the other).

---

## 11. Anti-double-commit

### 11.1 The mechanism

The rule is R-15.4 ("a run's Essence is banked exactly once") and the state machine is `05-progression-meta.md` §8.3 (`UNSETTLED → SETTLING → SETTLED`, guarded by `lastSettledRunId`). This document supplies the **durable half** of that machine:

- **The run id is `runSeed`** (R-1.2), unique per run, non-zero. It is the settle key.
- **`lastSettledRunId` is persisted** inside the profile payload (§5.1), written **inside the same transaction** as the balance/unlocks/stats it settles (§8.3). It is never written in a separate transaction.
- **`settleRun(result)` is guarded before it mutates:** if `result.runId === cache.lastSettledRunId`, the call is a **no-op** — it returns `{ alreadySettled: true }` without touching the cache or the store. This catches the in-session double call (an event delivered twice, a retried handler).
- **The durable guard catches the cross-session double call:** after a reload, the cache's `lastSettledRunId` is loaded from disk; a re-delivered `RunEnded` for the same run is again a no-op.

### 11.2 Why one transaction, not two

The three things that must be true together — `essenceBalance` increased, the unlock recorded, and `lastSettledRunId = runId` — are written in **one** `readwrite` transaction (§8.3). If they were split, a crash between them could bank the Essence without recording `lastSettledRunId` (→ a re-delivery double-banks) or record `lastSettledRunId` without banking (→ the Essence is lost silently). The single transaction makes "banked" and "marked banked" the same event, which is the whole point of the §8.3 state machine.

### 11.3 Reload after a crash between the run ending and the write completing

The precise behaviour, because it is the one case the anti-double-commit rule and the §9.4 loss line must agree on:

1. `RUN_RESULTS` reached; `RunResult` frozen in memory (05 §6.4); `settleRun` called; the transaction is **open but not committed**.
2. Crash or tab close. IndexedDB aborts the open transaction; `profile` and `profile_backup` retain their **prior committed** values (§8.3). No part of the settle reached disk.
3. Reload. The loader reads `profile`; `lastSettledRunId` is the id of the **previously** settled run (or `0`). The crashed run is **not** in durable state.
4. **The crashed run is not credited.** There is **no checkpoint and no replay** of the in-flight `RunResult`: it lived only in memory (it was never persisted, §1.1), so it is gone. The player's durable Essence reflects every run settled **before** this one, and nothing for this one.
5. **Decision (S11.3, resolving 05 Q-5.D):** MVP **discards** the interrupted run rather than checkpointing it. Checkpointing would require persisting the `RunResult` **before** the settle (a second durable write per run end), which contradicts R-18.8's single-write-per-event intent and 05 §8.1. The cost is bounded to one run's Essence on a crash at that exact instant (§9.4) and **never** a double-bank.
6. **If the write DID commit before the crash**, the reload sees the new `lastSettledRunId`; if the player's session somehow re-delivered the same `RunEnded`, step 11.1's guard makes it a no-op. Either the run is banked exactly once, or it is banked zero times — never twice.

The invariant, stated as a test (§13.3): **for any interleaving of {settle, crash, reload, re-deliver}, `essenceBalance` increases by `result.essenceEarned` either once or zero times, and `lastSettledRunId` equals `result.runId` iff the run was banked.**

### 11.4 Purchases are not affected

Meta purchases (T2) are not run-scoped and carry no `runId`; their guard is different and simpler — a purchase is a single in-session UI action, serialised on the same queue (§8.4), and checked against the **current** Essence balance before it debits. A purchase cannot double-charge because the second click sees the already-debited cached balance and fails the affordability check (05 §9.4). The `lastSettledRunId` guard is specific to run settle.

---

## 12. Future server-sync seam

**One section. What would change, what isolates it, what must not be built.** This is a seam statement, not a design.

### 12.1 What isolates it

The interface is **`SaveBoundary`** (10-modules §11, the L6-owned boundary). `services/save/save-service.ts` implements it; the app holds a `SaveBoundary`, never the concrete service (IR-12). Everything below `SaveBoundary` — envelope, pipeline, migration chain, backup, quarantine — is the local implementation.

```
SaveBoundary (shape, already defined in 10-modules §11):
  loadProfile(): Promise<ProfileDoc>
  settleRun(result: RunResult): Promise<RunResultCommit>
  purchase(upgradeId): Promise<PurchaseResult>
  loadSettings(): Promise<SettingsDoc>
  saveSettings(settings): Promise<void>
  subscribeProfileChange(listener): () => void
```

### 12.2 What would change (and only this)

- **A remote `SaveBoundary` implementation.** A future server-backed profile would be a **new implementation of the same interface**, selected at the L6 composition root; `ui`, `app` and every consumer stay unchanged. This is the seam doing its job (10-modules §11, §15 D7).
- **The storage adapter behind the envelope.** The `idb`-backed adapter (a `StorageAdapter` over `profile|profile_backup`) is the only storage code; a remote adapter would fetch/put the same envelope. The envelope, versioning and migration chain are storage-agnostic and would be reused verbatim.
- **A key scope.** The fixed `"local"` key (§3.2) would become account-scoped. **Not built now.**

### 12.3 What must NOT be built now

- **No accounts, no authentication, no session, no profile ids, no user table.**
- **No cloud sync, no upload/download, no conflict resolution, no merge, no last-writer-wins policy across devices.** Conflict resolution is explicitly **not designed here** — it is the hard part of a future change, and designing it now would create a placeholder the MVP does not need (charter §5).
- **No analytics, no telemetry, no crash-reporting service, no server endpoint.** None is in the init brief (brief §20 ceiling).
- The only concession to the future is that the code sits **behind `SaveBoundary`** and the envelope carries `createdAt`/`updatedAt` (§4.1) — both of which are already justified for the local case, so nothing is added "for later". If a future decision needs more, that is a future decision.

---

## 13. Testability

### 13.1 Testing the save service without a browser

- **The storage adapter is the seam.** `services/save/save-service.ts` depends on a `StorageAdapter` interface (open, get, put, `readwrite` transaction, delete), not on `indexedDB` directly. In tests, the adapter is replaced by:
  - an **in-memory fake** implementing the same interface (default for unit tests), and
  - optionally **`fake-indexeddb`** for an integration pass that exercises real transaction semantics (atomicity, `tx.done`, abort) without a browser.
- **`idb` is not imported by anything under test.** The `idb`-backed adapter is the only file that imports `idb`, and it is the only file tests replace. Migration logic, the envelope, the pipeline and the queue are all pure-I/O-agnostic and run in plain Node.
- **The pipeline is a pure function over inputs.** `runLoadPipeline(record | undefined, registry, buildVersion)` returns a discriminated result (`loaded | recovered | fresh`) plus a reason, with no side effects other than the two adapter reads — so every F-class (§7.3) is asserted by calling it with a crafted record, no database required.
- **No test imports `sim` runtime values.** `RunResult` is consumed as a **type** (IR-3a); a settle test builds a literal `RunResult` object (05 §6.1) — no sim is instantiated, no tick runs.

### 13.2 Unit-testing migrations

- **Each step is tested in isolation** (§6.3.2), because each step is a pure function: `expect(migrate_1_0_to_1_1(fixture_1_0)).toEqual(expected_1_1)`.
- **Each step gets a golden fixture and golden expectation**, both literals committed beside the migration (`services/save/migrations/__fixtures__/`). The `1.0 → 1.1` worked example (§6.5) is exactly such a fixture pair.
- **A chain test** runs the whole `CHAIN` from the oldest retained version to `SAVE_VERSION` and asserts the result validates against the current schema and equals a golden current-version document.
- **Purity is asserted operationally:** a step is called twice with the same input and the outputs are deep-equal, and a step is asserted not to touch the injected adapter (a spy that throws on any call). A step that reads a clock or the store fails the test.
- **The "does it test anything" rule applies** (charter §4): deleting a step's body must fail its test. A migration test that passes with the step body emptied is a defect.

### 13.3 Fixtures and factories — real historical shapes for every version

- **Every supported `saveVersion` has a real, historical-shaped fixture** on disk: `services/save/__fixtures__/profile_v1_0.json`, `profile_v1_1.json`, … Each is a **literal record as that version actually wrote it** (not a regenerated "ideal" — regenerating from the current schema would defeat the purpose by never containing the historical shape). The `1.0` fixture, for instance, must contain the `emberlingUnlocked`-style booleans of §6.5, not the `1.1` set.
- **A fixture is frozen** once its version is retired: it is the historical record and must not be edited to track schema changes.
- **Factories build current-version documents** for write-path tests: `makeProfile(overrides)` fills every field with its §2 default so a test states only what it varies. Factories are for the **current** version; historical fixtures are for **past** versions — the two are never conflated.
- **The pipeline's F-classes are each backed by a fixture:** a truncated `profile` (F2), a `profile` with a newer `saveVersion` (F4), a `profile` whose chain has no step (F5), a bad primary + bad backup pair (F6), a `profile` with a missing domain and an out-of-range value (F3 repair).
- **Anti-double-commit tests (§11.3):** a settle followed by a re-delivered settle for the same `runId` asserts one Essence delta; a settle whose transaction is aborted by the fake adapter asserts zero delta and an unchanged `lastSettledRunId`.

---

## 14. Traceability

In-scope rule IDs mapped to the section implementing them and the owning module. "Module" is the `10-modules.md` module that holds the code; every row's module is `services/save` unless noted. Rule ownership stays with `01-core-rules.md`; `05` owns the field set; this document owns the format.

| Rule ID | What it constrains here | Section | Module |
|---|---|---|---|
| R-15.1 | the nine durable statistics are persisted | §2.4, §5.1 | `services/save` |
| R-15.4 | Essence banked once per run; `essenceBalance`/`totalEssenceEarned` | §2.1, §11 | `services/save` |
| R-15.5 | permanent-upgrade levels; level cap clamp | §2.2, §5.4, §7.4 | `services/save` |
| R-15.7 | unlocks, one-way, never revoked; starter grant | §2.3, §5.4, §6.6, §9.4 | `services/save` |
| R-15.10 | Essence never lost on a failed run | §2.1, §9.4 | `services/save` |
| R-1.2 | `runSeed` is the settle key | §11.1 | `services/save` (consumes `RunResult`, IR-3a) |
| R-1.11 / R-1.11a | run-end is the settle trigger; stage completion | §8.1 (T1), §2.5 | `services/save` |
| R-1.13 | best-survival / best-score recorded | §2.4 | `services/save` |
| R-4.2 | cam sensitivity persisted + clamped | §2.6, §7.4 | `services/save` + `services/settings` |
| R-11.5 | difficulty persisted | §2.6 | `services/save` + `services/settings` |
| R-14.11 | reduce-motion persisted | §2.6 | `services/save` + `services/settings` |
| R-16.5 / R-16.8 | the save is **not** the replay hash; `contentVersion` is a reference, not a hash fold | §1.2, §4.1 | `services/save` (distinction stated) |
| R-18.8 | single writer; no write per frame; one write per event | §8, §3.1 | `services/save` |
| R-18.10 | file-based content versioning concept adopted for saves | §6.1 | `services/save` |
| R-18.15 | meta frozen at run start; settle reads the frozen `RunResult` | §3.4 | `services/save` |
| (10-modules §3.2, §10) | `services/save` is placed and is the sole IndexedDB writer | §3, §8.4 | `services/save` |
| (10-modules §11) | `SaveBoundary` is the seam | §12.1 | L6 composition root |
| (11 §4.2, §7.1, §7.2, §7.4) | adopted `schemaVersion`/`contentVersion`; content-migration table delegated to 12 | §6.1, §6.6 | `services/save` |

**Not in this document's scope (owned elsewhere, listed so the boundary is explicit):** the *values* of the counters (01), *when* Essence is granted and *what a run awards* (05 §7), the *set* of durable fields (05 §1.1), the content versioning scheme itself (11), the module/layer placement rules and the barrel (10), and the run-result payload shape (05 §6).

---

## 15. What this document does not own

- **The rulebook's numbers.** Every bound (`META_UPGRADE_LEVEL_MAX`, Essence values, stat ranges) is cited by ID; this document restates none of them (charter §1).
- **What is durable.** `05-progression-meta.md` §1.1 declares the durable set; this document serialises exactly it and adds no field beyond the reserved empty `achievements` (§2.7) that 05 §12 anticipates.
- **When Essence is granted and how much.** 05 §7 owns the reward calculation; this document only stores the resulting balance.
- **The content versioning scheme and the content-migration *mechanism*.** 11 (§7.1, §7.4) owns both; this document adopts the definitions (§6.1) and specifies the table *contents and application* that 11 delegates (§6.6).
- **The run-result payload shape.** 05 §6 owns `RunResult`; this document consumes it as a type (IR-3a) and does not define it.
- **The module map, layer rules, and the barrel.** 10-modules owns them; this document places `services/save` where 10-modules §3.2 says and honours its import rules.
- **The replay tape and the state hash.** 02 §7.3–§7.5 and R-16 own them; §1.2 here only draws the distinction.
- **Server sync.** §12 is a seam statement; no accounts, auth, or conflict resolution is owned or designed here.
- **UI.** No screen, no settings panel, no recovery modal is designed here; §7.5 fixes the *message content*, not the surface.

## Deferred (needs a decision)

1. **Preserving unknown fields across a round-trip.** §7.4 currently **drops** an unknown (newer-build) field on the next write. A future requirement to preserve them (e.g. so a save can survive a downgrade-read/upgrade-write cycle) would need a decision on where the unvalidated tail is carried. **Owner:** 12/11. **MVP:** drop.
2. **A deeper backup ring (N-slot).** §9.2 uses a one-deep backup. An N-slot ring for multi-generation corruption is deferred; it adds rotation/eviction/trust-selection complexity for a corruption class no MVP path produces. **Owner:** 12/14.
3. **Multi-tab coherence.** §9.5 states MVP assumes one tab; cross-tab locking or a storage-event listener is deferred. A decision is needed only if the MVP ever ships a "play in two tabs" surface, which it does not. **Owner:** 12/10.
4. **The first real content-migration table entry.** §6.6 ships `CONTENT_ID_MIGRATIONS` empty, consistent with 11 §7.4. The first non-empty entry arrives with the first content id rename and is then a decision on the rename's `sinceContentVersion`. **Owner:** 12/15 (this is 11 Deferred #17, now *specified* here but with no live entry).
5. **Refund policy for content removed out from under a purchase.** §9.4 currently does not refund Essence for a meta-upgrade whose id no longer exists (§6.6). Whether a future pass refunds is a design decision **not** taken here. **Owner:** 05/12.
6. **`11-content-schemas.md` §7.2's "the run resumes" wording.** §6.6 notes that the MVP save persists no run, so the "run resumes" clause is inapplicable to this document's artefact; 11's "ids must resolve" intent is adopted in full. Whether 11 should reword §7.2 to say "the profile loads" is a decision for 11's owner. **Owner:** 11. (Recorded, not diverged silently.)
7. **Achievements' persisted shape.** §2.7 reserves an empty `achievements` field (resolving 05 Q-5.J) but does not design the model; when achievements enter scope, the shape (a one-way boolean set evaluated per settle, per 05 §12) becomes a decision. **Owner:** 05/12.
8. **A quarantine-inspection or restore UI.** §9.3 keeps quarantined records for support but ships no UI. Whether the MVP ever surfaces one is deferred; building it now would be scope the brief does not ask for. **Owner:** 12/ui.
9. **Envelope size / compression.** Not a concern at MVP save sizes (a few hundred bytes) and not addressed; if a future save grows (e.g. many unlocks/stages), whether to compress or shard is a decision. **Owner:** 12.