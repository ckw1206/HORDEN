# M8 — Persistence and meta — implementation plan

**Derives from:** `15-roadmap.md` §5 M8 (Goal / Read / Deliverables / Exit gate / Non-goals /
Blocks), §3.1.
**Status:** not started. **Owner doc(s):** `12-save.md` (**M8's owner doc** — the save envelope,
per-domain schemas, the migration chain, the write policy, corruption recovery and quarantine),
`05-progression-meta.md` §1/§6–§11 (what is durable and when), `01-core-rules.md` R-15/R-18.8 (cited
by ID only).

> `15` §5 M8 says *what* and *when*. This document says **how**. **Where it would repeat `15`, it
> cites `15` by section**; every rule number is an `R-*` ID, never restated (`AGENTS.md` §1).

## 1. What this milestone is (citing `15`)

**Essence survives a reload, and an old save migrates forward** (`15` §5 M8). M8 ships the save
envelope, per-domain schemas, the migration chain, the write policy, corruption recovery and
quarantine, `SaveService` as the **single** IndexedDB writer, and Essence, permanent upgrades,
unlocks and statistics (`15` §5 M8 Deliverables). It is **the final MVP milestone** and **blocks
nothing** (`15` §5 M8).

**Why it is last, in `15`'s own words:** *"M8 is last, not because persistence is unimportant, but
because it is the one subsystem that depends on the **shape** of everything above it — `RunResult` is
its only input, and `RunResult` is not final until M5. Building it earlier would mean building it
twice."* That is also why `12` §1.1's boundary — ***"a run is never saved — only the run RESULT
is"*** — is the right boundary.

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes** (`15` §3.1's M8 row). | **Yes + persistence** (`15` §3.1's M8 row) — *"Adds Essence, permanent upgrades, unlocks, statistics that survive a reload."* | **No new dev system.** M8 adds **no** dev affordance: `15` §3.2's per-milestone extension list names M2 (damage breakdown), M4 (spawn-director view) and M6 (frame-time breakdown) — **M8 is not on it**, and `15` §3.2's rule is that *"the dev mode is built when a milestone needs it, not scaffolded ahead of use"* (`AGENTS.md` §5). M8's verification needs are served by the **existing** surfaces: M6's perf overlay (`F3`/`?perf=1`, `13` §11.3) and `14` §8's `window.__horden` test API — whose **`saved()` member exists specifically because §8's reload scenario calls it** (`14` §8: *"a browser test that asserts on a member the surface does not declare is a vacuous contract"*). |

**The honest consequence, and `15` says it plainly:** M8 *"changes no moment of play"* — `12` §1.1's
boundary means persistence is invisible during a run. `15` §11.5's M8 row records the one
observation worth making: ***"the post-run Essence screen makes the failed run feel like it
contributed"*** (brief §1.3 pillar 6).

## 3. Exit gate — exactly how it is checked

M8's gate is a headless half and a browser half, and **`12` §5.2's `SettingsDoc` boundary is what
keeps it honest**.

```
<pm> run test -- save
<pm> run test:browser -- --grep "@M8"
```

### 3.1 The headless half

`15` §5 M8's *[revised]* paragraph makes "identical state" measurable and **reuses the hash M1
already ships rather than inventing a second comparison**:

| # | Condition | Source |
|---|---|---|
| **1** | **Field-level equality:** the loaded doc deep-equals the written doc on **every declared field of `ProfileDoc` and `SettingsDoc`**, **with the comparison driven by the schema** so a newly added field is covered automatically rather than silently skipped. | `15` §5 M8; `12` §4/§5 |
| **2** | **Hash-level equality:** the `stateHash()`-equivalent over the save payload is **byte-identical** across the round trip (`R-16.5`'s hashing contract, applied to the durable record). | `15` §5 M8 |
| **3** | **Quarantine is asserted, not assumed:** the future-version fixture must leave the on-disk record **unmodified** — the test **re-reads the raw store after the refusal** and asserts the bytes are unchanged. | `15` §5 M8; `12` §7.3 F4 |
| **4** | **Migration direction only forward.** | `15` §5 M8 |
| **5** | **A real historical fixture per `12` §13.3 — committed beside the migration, not under `tests/fixtures/replays`.** | `15` §5 M8; `REVIEW-FINDINGS` §6 |
| **6** | **Paste** the test output, the two hashes and the post-refusal byte comparison — *"measured, never estimated"*. | `15` §5 M8; `AGENTS.md` §6 |

**Two specifications M8 must NOT follow, because they are corrected defects:**

- **The fixture location.** `REVIEW-FINDINGS` §6 records that **`14:407`** puts migration fixtures
  under `tests/fixtures/replays` — **where `.bin` replay tapes live** — while `12` §13.3 requires
  them beside the migration at **`services/save/__fixtures__/`**, and `14`'s own tombstone records
  the correction: *"the migration-fixture location (was `tests/fixtures/replays`, now
  `services/save/__fixtures__/` per `12` §13.3)."* **`12` is the owner; `14` conformed.**
- **The future-version contract.** `REVIEW-FINDINGS` §6: **`14:408,474`** test a future-version save
  as *"rejected with a typed error"* while **`12` §7.3 class F4** specifies
  **refuse-and-start-fresh with quarantine, non-overwrite and a player message**. `15` §5 M8:
  ***"`14`'s 'rejected with a typed error' is the wrong contract."*** Follow `12`.

**Why this gate was unsatisfiable in its first version, recorded so it is not re-opened:** it read
*"a v1 save migrates to v2 **and back**"*. `15` §5 M8's own note: *"M8 is the **first** persistence
milestone, so on the day it lands there is no v2 to migrate to and no v1 record on disk to migrate
from; and 'and back' is a downgrade migration, which `12` explicitly refuses."* The gate tests **the
one direction `12` actually specifies**.

### 3.2 The browser half — Playwright DOES apply

`14` §15.5's M8 row is a **real browser gate**, the third of three.

```
<pm> run dev
<pm> run test:browser -- --grep "@M8"
```

| Field | Value (`14` §15.5) |
|---|---|
| Observation | The §8 reload scenario in full: settle a short run; record `saved()`; `page.reload()`; wait for boot; `saved()` deep-equals the recorded value **field-for-field** on Essence, unlocks, permanent-upgrade levels and statistics (`R-15.1`); **no double-credit** (`R-15.4`, `R-18.8`); **exactly one durable write per discrete event** (`R-18.8`); zero console errors during reload |
| Artifacts | `artifacts/browser/M8-before-reload.png`, `M8-after-reload.png`, `M8-saved-before.json`, `M8-saved-after.json` |
| Gate condition | **PASS** iff the before/after JSON deep-equals on every field **and** both PNGs exist. **FAIL** on any field mismatch, on a doubled credit, or on a second write for one event — *"the double-count is the specific failure this gate exists to catch."* |

**This is `14` §8's sixth scenario.** `14` §8's scenario `reload and verify persistence` is the one
that was missing from `15`'s "five PNGs" count for M7 — see the M7 plan §3.1. **M8 must not
re-introduce that confusion**: the M8 row's own artifacts are named above, and they are **not**
another `M7-<scenario>.png`. (`14` §8 records that this scenario *"is deliberately testing round-trip
durability and the absence of double-count, not the save schema (which is unit-tested in §4)"*.)

### 3.3 The §11.5 M8 row

**No new subjective gate.** `15` §11.5's M8 row: *"M8 adds persistence, and `12` §1.1's boundary
means it changes no moment of play. **The one observation worth recording:** the post-run Essence
screen makes the failed run feel like it contributed (brief §1.3 pillar 6)."* Artifact:
`artifacts/playtest/M8-results.png`. **Mechanical half: machine-verified. The single observation:
owner-accepted.**

## 4. Work breakdown — ordered tasks

Scopes are `15` §5 M8's, including its FIX 9 correction: `content/schemas/save/**` is **not a `10`
path** (`grep -c 'content/schemas/save' docs/design/10-modules.md` → **0**), so the scope is
`src/content/schemas/**` **narrowed in the dispatch to the save validators**.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | **Settle the `content/schemas` escalation before writing anything.** E2 decides whether save validators get a subtree or live flat. | the decision is `10`'s owner's; the files are `src/content/schemas/**` | **M5's gate landed** (`15` §6: the M5 barrier) | **This is a stop, not a task** — see §10's E2 trap. The dispatch must **name the files** if the flat directory stands | S |
| **T2** | **The save envelope.** Fields, the integrity check, and what that check **does not** buy. | `src/services/save/**` | T1 | `12` §4's envelope shape; `12` §4.2's honest limit on the integrity check is honoured (it is **not** a tamper defence) | M |
| **T3** | **Per-domain schemas + validators.** The durable set `05` declares, and nothing more. | `src/services/save/**`; `src/content/schemas/**` (save validators only) | T2 | Every field of `ProfileDoc`/`SettingsDoc` (`12` §4/§5) is validated; **`05` owns *what* is durable** — M8 serialises it and does not extend it | L |
| **T4** | **The storage layout and the in-memory cache.** One record vs one-per-domain; stores, keys and slots; the synchronous sim boundary at run end. | `src/services/save/**` | T3 | `12` §3.1's decision; §3.2's keys; §3.4's cache invalidation; **§3.5's async-storage ⇄ synchronous-sim bridge** — the sim cannot await | M |
| **T5** | **`SaveService` as the single writer.** | `src/services/save/**` | T4 | **`R-18.8`** and `12` §8.4: `services/save` is the **only** IndexedDB writer. A second writer anywhere is a defect | M |
| **T6** | **The write policy.** Trigger points, coalescing/debounce, ordering and atomicity. | `src/services/save/**` | T5 | `12` §8.1's **complete** trigger list; §8.2's coalescing; §8.3's ordering. **Exactly one durable write per discrete event** (`R-18.8`) — the doubling is the failure this gate exists to catch | L |
| **T7** | **Anti-double-commit.** The settle's at-most-once property across a reload. | `src/services/save/**` | T6 | `12` §11's invariant, stated as a test: **for any interleaving of {settle, crash, reload, re-deliver}, `essenceBalance` increases by `result.essenceEarned` either once or zero times, and `lastSettledRunId` equals `result.runId` iff the run was banked** (`R-15.4`) | L |
| **T8** | **Versioning + the migration chain.** | `src/services/save/**` (`migrations/**`) | T3 | `12` §6.1's version scheme; §6.3's chain; **§6.3.4's rule that a step moves `N → N+1` only**; §6.4's failure policy. **Migration direction is forward only** | L |
| **T9** | **The `1.0 → 1.1` worked migration + its fixture pair.** | `src/services/save/**`; `tests/save/**` | T8 | `12` §6.5's worked example; §13.2's *"a step is a pure `input → output` function"*; **§13.3's fixture rule: a literal record as that version actually wrote it** | M |
| **T10** | **Historical fixtures for every supported version.** | `services/save/__fixtures__/**` (**beside the migration** — see §3.1) | T8 | Each is **frozen** once its version is retired: *"it is the historical record and must not be edited to track schema changes"* (`12` §13.3) | M |
| **T11** | **The load pipeline: validation, defaults, repair.** | `src/services/save/**` | T4, T8 | `12` §7.1's step-by-step pipeline; §7.3's **six failure classes F1–F6** with their exact outcomes and player messages; §7.4's unknown/missing/out-of-range rules; **§7.5's rule on what the player is told** | L |
| **T12** | **Corruption recovery + quarantine + the backup slot.** | `src/services/save/**` | T11 | `12` §9.1–§9.3; §9.4's acceptable-vs-unacceptable loss line; **the on-disk record is never overwritten on a refusal** (asserted by re-read, T15) | L |
| **T13** | **Settings persistence.** | `src/services/save/**`; `src/services/settings/**` (**M7's**, consumed) | T3 | `12` §10; §10.2's whole-record meaning. **`12` §5.2's `SettingsDoc` declares exactly three fields** — the other seven are session-only (M7's A5 deliverable, not M8's) | M |
| **T14** | **The meta sinks: Essence, permanent upgrades, unlocks, statistics.** | `src/services/save/**`; `src/sim/progression/essence-ledger.ts` (**M8's**, per `15` §5 M3's narrowing that `run-result.ts`/`essence-ledger.ts` belong to M5/M8) | T7 | `R-15.1` (tracked statistics), `R-15.5` (permanent-upgrade purchase — cost, cap, monotonicity), `R-15.7` (unlock firing). **Consumes `05`'s definitions; does not re-derive them** | L |
| **T15** | **Headless tests: round-trip, migration, F-classes, anti-double-commit.** | `tests/save/**` | T11, T12, T14 | The §3.1 conditions, with output pasted. **Each F-class backed by its own fixture** (`12` §13.3) | L |
| **T16** | **The M8 browser spec.** | `tests/browser/**` | T6, T7, T14 | The §3.2 row: `saved()` deep-equals before/after; no double-credit; one write per event; zero console errors | M |
| **T17** | **The §11.5 M8 capture.** | `artifacts/playtest/**` | T16 | `M8-results.png` — the post-run Essence screen | S |

**Est.** is relative size only — `15` §3 makes a milestone a repo state, not a time box.

## 5. Order and dependencies (why this order)

```
M5 gate landed (the M5 barrier — RunResult must be final)
   └─► T1 E2 decision (STOP if unresolved)
        └─► T2 envelope ─► T3 schemas ─┬─► T4 layout ─► T5 single writer ─► T6 write policy ─► T7 anti-double-commit
                                       │                                                              │
                                       └─► T8 versioning ─► T9 worked migration ─► T10 fixtures        │
                                                  └─► T11 load pipeline ─► T12 recovery/quarantine      │
                                       T13 settings                                                    │
                                       T14 meta sinks ◄────────────────────────────────────────────────┘
                                       T15 headless tests ◄── (T11, T12, T14)
                                       T16 browser spec ◄── (T6, T7, T14)      T17 capture ◄── T16
```

Three ordering claims, each with its reason:

1. **M5's gate first, and this one is architectural.** `15` §6: *"The M5 barrier is intentional. M6,
   M7 and M8 all consume the completed run shape, and `RunResult` is not final until the stage
   machine is. **Starting M8's schema before M5 would mean designing durable storage against a
   moving payload** — which is precisely the mistake `05` already made by pre-adjudicating a
   conflict with a sibling it wrongly believed absent."*
2. **T7 (anti-double-commit) precedes T14 (the sinks).** The settle is the write path; the ledger is
   what the settle writes. Building the sinks first means testing them against a write path that can
   double-credit, and `R-15.4`'s at-most-once property is the contract they depend on.
3. **T8–T10 precede T11, because the load pipeline *is* the migration chain's caller.** `12` §7.1's
   pipeline and §6.4's migration-on-load are one flow; a load pipeline written first has no chain to
   call, and `12` §13.3 requires a fixture per supported version that only T10 produces.

**What M8 blocks.** `15` §5 M8: **nothing.** *"This is the final MVP milestone."*

**Concurrency.** `AGENTS.md` §2 caps workers at **4 in flight**. **M8 ∥ M6 is the only SAFE pair in
this region** (`15` §6: *"Verified disjoint on the corrected scopes: M8 is `services/save` (L3) +
save validators in `content/schemas` (L1), M6 is `render` (L4) + `services/assets`/`services/audio`
(L3) + `ui/sim-bridge` (L5) … `services/save` is the only L3 subtree M8 holds while M6 holds
`assets`/`audio`."*) **M8 must wait for M7 if the app must run end to end**, since M7 is the
first playable milestone.

## 6. Interfaces this milestone freezes or consumes

**Freezes (new).**

- **The save wire format** — `12` §1: this document owns *"the **wire format**, the **envelope**, the
  **migration chain**, the **write policy**, and the **recovery policy** of durable player data."*
  M8 implements it; **`12` owns it.**
- **`SaveBoundary`** — `10` §15 D7 names it as the multiplayer/sync seam.

**Consumes (does not own).**

- **`RunResult`** — M5's, consumed **type-only** (`12`'s header: *"Consumes `RunResult` **type-only**
  from `sim/index` (IR-3a)"*). **This is the boundary that makes M8's late position correct.**
- **`R-15.*`** (durable meta: statistics, settle-once, permanent upgrades, unlocks, Survival award)
  and **`R-18.8`** (single-write-per-event) — cited by ID, never restated.
- **`R-16.5`'s hashing contract** — reused for the save payload rather than inventing a second
  comparison (`15` §5 M8).
- **`05` §1.1/§6–§11** — **`05` owns *what* is durable and *when***; M8 serialises it.
- **`11` §4.2/§5.1/§7** — content ids, the `version` field, id stability and the content-migration
  table `11` §7.4 delegates to `12` §6.6.
- **`16` §2.1/§5.18.4** — **why D8 is keyed by the content id and not a presentation key.**
- **`17` §7.1/§7.3/§12 E7** — the client/server persistence split, cited, and the server
  leaderboard is `17`'s, **not designed here** (`12` §12.4 acknowledges it).
- **M7's settings service** (`src/services/settings/**`) — M8 persists three of its fields and
  **does not re-own the service**.

**Multiplayer seam (`10` §16).** M8 is where S7 is decided, and it is `cheap-now` **only** if the
discipline holds:

- **S7 — content and save shape. One local profile under one fixed key; the durable schema is
  single-player.** `10` §16.2: *"the discipline that keeps this cheap is **single writer behind
  `SaveBoundary`**, which already holds."* **M8 must not build accounts, and must not key anything
  by an account id.** `12` §3.2: *"MVP is a **single local profile** … an account-scoped key is the
  future-sync seam (§12) and is **not** built."*
- **`12` §12 reserves the seam and builds nothing.** `15` §5 M8 non-goals: **cloud sync, accounts.**
- Per `10` §16.4, a change that would make S1–S8 false must **say so in the same change**. M8
  intends none.

## 7. Tests this milestone adds (mapped to `14` §2's taxonomy)

| Kind (`14` §2) | What M8 adds | Home |
|---|---|---|
| **1 — Unit** | Each migration step in isolation — *"each step is a pure function: `expect(migrate_1_0_to_1_1(fixture_1_0)).toEqual(expected_1_1)`"* (`12` §13.1); schema validation; the write policy's trigger list. | `tests/save/**` |
| **2 — Property-based** | The anti-double-commit invariant across an input space: **for any interleaving of {settle, crash, reload, re-deliver}, the balance moves once or zero times** (`12` §11). | `tests/save/**` |
| **3 — Integration** | **Run-end → settle → reload** (`14` §2's row 3 names *"run-end → settle"*). | `tests/integration/**` |
| **5 — Browser end-to-end** | The M8 reload scenario: `saved()` deep-equals field-for-field, no double-credit, one write per event, zero console errors. **A real gate** (`14` §15.5). | `tests/browser/**` |
| **7 — Architecture** | `services/save` is the **only** IndexedDB writer (`R-18.8`) — enforceable as an import/grep check. | `tests/architecture/**` (M0's) |

**Non-vacuity, per `12` §13.3's own insistence.** Each D8 test *"fails if the implementation body is
deleted"*, and the existing-save acceptance test is specified with its own vacuity control:
*"Deleting the D8 code must leave this test passing; deleting the 'no write' assertion must make it
fail."* **`AGENTS.md` §4's operational definition — a test that still passes when the implementation
body is deleted is a defect.**

## 8. The feel criterion (what the player should feel, how it is checked)

**M8 has the smallest feel surface of any milestone, and `15` says so rather than inventing one.**
`15` §11.5: *"**No new subjective gate.** M8 adds persistence, and `12` §1.1's boundary means it
changes no moment of play."*

**What a human should feel at M8.** *"That run I lost still counted for something."* The one
observation `15` §11.5 records is the **post-run Essence screen making the failed run feel like it
contributed** (brief §1.3 pillar 6) — artifact `artifacts/playtest/M8-results.png`, **owner-accepted**.

**Why there is nothing more to feel, stated as a design property rather than an omission.** Because
`12` §1.1 establishes that **a run is never saved — only the run RESULT is**, persistence is
invisible *during* play: there is no autosave stutter, no loading a mid-run state, no divergence
between two truths. A player who never reloads should not be able to tell M8 shipped. **That is the
success condition**, and it is why `15` §11.5 declines to invent a feel row here.

**The residual risk is different in kind from M2–M7's.** Persistence failure is not a feel failure —
it is a **data-loss** failure, and its acceptance is the §3 gate's quarantine re-read, not an
observer's verdict. `12` §9.4 draws the *"acceptable versus unacceptable loss"* line; `12` §7.3's six
F-classes each name **exactly what the player is told**.

## 9. Scalability property that must not break

**The module is `src/services/save`; the property is that durable-write cost is bounded by *discrete
events*, not by *ticks*, and that the storage layout survives schema growth without a rewrite.**

- **The write policy is the scalability mechanism.** `R-18.8`'s **exactly one durable write per
  discrete event** is what keeps a 20-minute run from writing thousands of times. `12` §8.2's
  coalescing/debounce is the implementation; the gate's third failure condition — *"a second write
  for one event"* — is the check. **A per-tick write would be a scaling defect that no correctness
  test would catch**, which is why `14` §15.5's M8 row names it explicitly.
- **The sim never awaits storage.** `12` §3.5 bridges async storage and the **synchronous** sim at
  run end. A design that made the sim await a write would put I/O latency inside the fixed timestep —
  a determinism hazard as well as a scaling one (`R-16.3` forbids even reading a wall clock inside
  `sim`).
- **Schema growth is additive, guarded by the migration chain.** `12` §7.4: an **unknown field is
  ignored, never an error** — *"This is what makes a minor forward bump survivable."* The
  schema-driven field-level comparison (`15` §5 M8 condition 1) is the mechanism that makes a
  newly-added field **covered automatically rather than silently skipped** — a hand-written field
  list would rot as the schema grows.
- **Content scaling: a content change is handled by the migration table, not by breaking a save.**
  `12` §6.6 takes the content-migration table `11` §7.4 delegates. A new content id must not
  invalidate a profile.
- **D8 failure is isolated.** `12` §6.10 and §9.6: **a bad character record does not take the account
  with it** — *"A D8 failure never produces a fresh `defaultProfile()` and never blocks play."*
  Partial failure is a scaling property: as the per-character tier grows, one bad record must not
  become a whole-profile loss.
- **Quarantine, not overwrite, is what makes recovery scale.** A refused load **never overwrites** —
  so a bad build does not destroy data across a player base (`12` §7.3 F4; the re-read assertion).
- **The multiplayer axis.** S7 is `cheap-now` **only** while the single-writer-behind-`SaveBoundary`
  discipline holds. Adding a second writer for convenience spends an `cheap-now` seam for nothing.

## 10. Traps and known risks

**Trap — the `content/schemas` escalation E2, unresolved and not M8's to decide.** `15` §10.1: `10`
§3.1's L1 tree has a **flat** `content/schemas/` with **no `save/` child**, and §3.2's
`content/schemas` row lists **nine save-less `validate*` exports** — but `12` requires per-domain
save validators. `15` §10.1's E2 records both locations (`10`:109, `10`:302 vs `12` §5–§8) and its
interim position: M8 writes `src/content/schemas/**` **narrowed to the save validators**, because
*"the canonical tree gives no filename to narrow to."* ***"If save schemas warrant a subtree, that is
a `10` amendment (additive, so no citation breaks)."*** **The owner is `10`'s owner.** Per
`AGENTS.md` §1 the owner wins and the consumer conforms; per §8, a worker who finds the design wrong
**stops and returns it**. **T1 is therefore a stop.**

**Trap: the gate was unsatisfiable in its first version.** The "and back" migration — see §3.1.
**`12` refuses downgrades** and M8 is the first persistence milestone. Do not re-introduce it.

**Trap: the fixture location is a corrected defect.** `REVIEW-FINDINGS` §6: `14:407` puts migration
fixtures under `tests/fixtures/replays`; `12` §13.3 requires them at
**`services/save/__fixtures__/`**, beside the migration. **`14` conformed; `12` owns.**

**Trap: the future-version contract is a corrected defect.** `REVIEW-FINDINGS` §6: `14:408,474` say
*"rejected with a typed error"*; **`12` §7.3 class F4** says refuse-and-start-fresh **with
quarantine, non-overwrite and a player message**. `15` §5 M8: *"`14`'s 'rejected with a typed error'
is the wrong contract."*

**Trap: a fixture must be historical, not regenerated.** `12` §13.3: *"Each is a **literal record as
that version actually wrote it** (not a regenerated 'ideal' — regenerating from the current schema
would defeat the purpose by never containing the historical shape)."* And *"**A fixture is frozen**
once its version is retired."* A worker who regenerates a fixture from the current schema has
produced a test that cannot catch a migration bug.

**Trap: `12` §6.3.4 forbids a no-op step.** *"A step moves `N → N+1` only."* Inventing a
`migrate_1_1_to_1_2` that copies its input unchanged would create *"a `1.1` record variant that never
existed on disk"*, and §13.3's fixture rule says a fixture is *"a literal record as that version
actually wrote it"* — *"a fabricated version has no honest fixture."*

**Trap: the integrity check is not a tamper defence.** `12` §4.2 states *what the integrity check
actually buys — and what it does not*. `17` §7.3 records the tamper argument's limit. **Do not
describe it as security** — that would be an unverified claim in a design document.

**Trap: `05` owns *what* is durable; M8 does not extend the set.** Adding a statistic because it is
easy to persist is scope creep against the MVP ceiling (`AGENTS.md` §5). `12` owns the wire format;
`05` owns the durable set.

**Trap: D7 (Achievements) is reserved and empty.** `12` §2.7; `15` §5 M7 non-goals name achievements
as a defect if they appear.

**Trap: the settings boundary is three fields, not eleven.** `12` §5.2's `SettingsDoc` declares
**exactly three** fields; §10.2 gives the record whole-record meaning. The other seven settings are
**session-only** and are **M7's A5 deliverable** — M8 must not quietly persist them.

**Trap: `R-18.8`'s single-writer discipline is architectural, not stylistic.** `12`'s header:
*"`services/save/*` — the only IndexedDB writer, `R-18.8`."* A convenience write from `ui` or `app`
breaks it and is caught by the architecture suite.

**Trap: the settle happens once, at `RUN_RESULTS`, not per tick.** `R-15.4`, `R-18.8`; `14` §4's own
row: *"settle happens once, at RUN_RESULTS, not per tick — A whole run emits exactly one settle
transaction; no per-tick save."*

**Trap: `R-15.6` — Survival Essence is awarded only at run end.** `14` §4: *"No mid-run Survival
Essence award; a single award at end from the score."*

**Trap: multi-tab is a known limitation, not a bug to fix here.** `12` §9.5 records it as a known
limitation. Fixing it is scope addition.

## 11. Out of scope for this milestone

- **Cloud sync and accounts** — `15` §5 M8 non-goals: *"`12` §12 reserves the seam and builds
  nothing."*
- **Achievements (D7)** — reserved and empty (`12` §2.7).
- **The server leaderboard** — `17`'s, cited not designed (`12` §12.4).
- **No new gameplay.** `12` §1.1: a run is never saved; M8 changes **no moment of play**.
- **No new screens beyond the post-run Essence surface** — `08` owns the screen inventory, and M7
  built it.
- **No new dev affordance.** `15` §3.2's extension list does not include M8; M8 uses M6's perf
  overlay and `14` §8's existing `saved()` member.
- **No fix to multi-tab** (`12` §9.5 — a known limitation).
- **No second IndexedDB writer** (`R-18.8`; `12` §8.4).
- **No downgrade migration** (`12` refuses; `15` §5 M8's corrected gate).
- **No new command invented for `AGENTS.md` §10**, and **no scope beyond the MVP ceiling**
  (`AGENTS.md` §5). **Until M0 lands, no command in this plan is runnable** — a known, dated gap
  (`AGENTS.md` §10), not an omission.