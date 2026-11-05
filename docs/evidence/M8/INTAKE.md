# M8 — Intake, read-only (blocked session)

**Session:** the M8 placeholder, 2026-11-04.
**State:** **hard-blocked, no code written.** Dispatch book `docs/plans/M8-HANDOFF.md` §2 — no GO relayed.
**Working tree touched:** this file only. `src/`, `tests/`, `docs/design/` unmodified.

Read per book §1: `DESIGN-CHARTER.md`; `12-save.md` (all 1305 lines); `05-progression-meta.md`
§1/§6–§11 **plus** §15–§18.5 (the three-tier and `12` hand-off sections — read because §18 is a
requirement list addressed at this milestone); `01-core-rules.md` R-15 / R-18.8; `15-roadmap.md`
§3.1/§5 M8 and §7 E2; `14-testing.md` §4 (save table), §8, §15.5/§15.6; `10-modules.md` §3.1/§3.2/§11/§15.

**Gate state observed, not assumed.** Gate 4 has landed: `HEAD` is now `dad3b31`, no longer
`8c33a26`, and `HEAD == origin/dev` (`git rev-list --left-right --count origin/dev...HEAD` → `0 0`).
The other gates (M7.5's tape/survivability fix, review-round close) are not this session's to certify.

---

## 1. What `12` specifies, cited

**The envelope** (`12` §4, `12-save.md:355-369`): `saveVersion` (major.minor, its own number line —
S6.1), `domainSchemas` (per-domain, informational in MVP — §6.2), `contentVersion` (a **reference**,
not a copy; §4.1, 11 §7.2, R-16.8), `createdAt`/`updatedAt` (never read by the sim — R-16.3),
`integrity { algo: "fnv1a64", value: 16-hex over the canonical payload }` (§4.2), `payload`.
Integrity detects truncation and bit-flips only: no signature, no key, no schema validity, no
protection against a bug that writes a wrong-but-consistent value (§4.2's list of what it does not buy).

**Three record kinds, seven stores** (S3.1 §3.1; store table §3.2 `12-save.md:237-244`):
`profile`/`profile_backup` (key `"local"`), `settings`/`settings_backup` (key `"local"`),
`quarantine` (auto-increment, `SAVE_QUARANTINE_MAX = 3`), `characters`/`characters_backup`
(keyed by character content id — S3.3). S3.2 (one record per domain) is explicitly rejected.

**Payloads** (§5.1 `12-save.md:446-498`, §5.2, defaults §5.3): `ProfileDoc` = D1 `currency`,
D2 `metaUpgrades`, D3 `unlocks`, D4 `statistics` (nine fields, names verbatim from 05 §11.1),
D5 `progress`, D7 `achievements` = `{}`, `lastSettledRunId`. D6 `SettingsDoc` is three fields only.
D8 `CharacterDoc` — see **F-1**, it is disputed.

**Load pipeline** (§7.1) and failure classes **F1–F6** (§7.3 `12-save.md:847-854`), scoped per record
for D8 by S6.10. Eviction is **not** an F-class: it presents as a missing record, hence F1 (§8.6).

**Write policy** (§8.1 `12-save.md:897-907`): T1 settle, T2 purchase, T3 settings (debounced
400 ms), T4 migration/repair write-back, T5 D8-only. Never per-tick (R-18.8).

**Anti-double-commit** (§11.1): `runSeed` is the settle key; `lastSettledRunId` is written inside the
same transaction; a matching id is a no-op that emits nothing.

**Fixtures** (§13.3 `12-save.md:1196-1200`): `services/save/__fixtures__/profile_v<major>_<minor>.json`, frozen once retired — never under `tests/fixtures/` (14:80-82, 14:410 agree).
**Provenance, corrected in the M8 fix round (this paragraph was the intake's own over-claim):** the two committed fixtures are **spec-derived, not captured**. `profile_v1_0.json` is §6.5's worked example transcribed into the 1.0 shape (its `emberlingUnlocked`-style booleans are §6.5's `:712-715`); `profile_v1_1.json` is the §13.2 chain golden, i.e. the current-version expectation. §13.3's phrase "a literal record as that version actually wrote it" is satisfied in SHAPE only: M8 is the first persistence milestone, so no build ever shipped that wrote a save, and `15-roadmap.md:1326-1330` says the same of the gate in its own words — "on the day it lands there is no v2 to migrate to and **no v1 record on disk to migrate from**". Nothing downstream may read "historical" out of this file: what is real and verified here is the DIGEST PAIR, recomputed from the committed bytes by `tests/save/gate/migration.test.ts`, not the bytes' pedigree.

## 2. Schema placement — what `10` actually says, and three candidate homes

- `10` §3.1's tree (`10-modules.md:108-109`) shows a **flat** `content/schemas/`, "validator per record
  type", with **no `save/` child**. `10` §3.2's row (`10-modules.md:307`) lists nine `validate*`
  exports — none save-specific.
- `15` §7 **E2** (`15-roadmap.md:1512`) records the gap and the interim: M8 writes
  `src/content/schemas/**` narrowed to save validators; "if save schemas warrant a subtree, that is a
  `10` amendment". `15`'s scope table (`15-roadmap.md:401`) is already **AMENDED (FIX 9)**:
  `content/schemas/save/**` is non-canonical.
- **Measured, the code has already diverged from both.** `src/content/schemas/` **does not exist**.
  Validators live beside their records: `src/content/bosses/validate.ts`,
  `src/content/hazards/validate.ts`, `src/content/maps/verdant_wilds/validate.ts`,
  `src/content/registry/validate.ts` (`ls` + `find src/content -name '*valid*'`).

So "flat vs subtree" is a false pair as stated: the shipped convention is **validator-beside-record**.
The discriminator that matters is not the directory but the **policy**: `12:882` draws the line —
save validation is *recoverable* (repair, never throw), content validation is *loud* (fail, abort).
A save validator parked under `content/schemas` would be filed under the wrong policy and, per
14 §4's own module column (`services/save/settle.ts`, `stats.ts`, `unlocks.ts`, `meta.ts`), the
milestone's own tests look for it in `services/save`. **Recommendation:** save-record validators in
`src/services/save/` (within recorded scope, no new canonical path invented), with `10` §3.2's row
amended to name the home. This is the "design is silent" case (`AGENTS.md` §8) — smallest reversible
option, and the doc amendment belongs to the same change. **Not mine to decide unilaterally.**

## 3. Migration chain — forward, and what "back" means today

`12` §6.3 (`12-save.md:628-649`): steps are pure, total, independently testable, one version per step,
listed once in `services/save/migrations/index.ts`; migrating a current record runs **zero** steps.
`12` §6.4: migrate on load, write back only after a successful pass, a failed migration is **F5**
(refuse, quarantine, fresh, original untouched), a **newer** record is **F4 — refused, not migrated**.
The content-id table (§6.6) ships **empty**; §6.6.1 folds D8's keys into the same table pass.
S6.7 rules that **D8 does not bump `saveVersion`**, so no step is authored for it, and §6.8 states
that an existing save loads unchanged with **no write enqueued**.

**On the book's "forward AND back" (`M8-HANDOFF.md` §4):** the docs win, and they say forward-only.
`12` §6.4 is explicit that a downgrade is *refused, not migrated*, and `15` §5's M8 gate carries the
correction verbatim (`15-roadmap.md:1327-1335`): *"This gate was unsatisfiable in the first version …
'and back' is a downgrade migration, which `12` explicitly refuses."* So "back" is not a chain step —
it is the F4 path, asserted by re-reading the raw store and proving the bytes unchanged (`15` §5,
14:411 requires all four asserts). A tested back-step can only exist once a v2 actually ships.

## 4. Findings — where the book and the docs disagree

Reported per book §6. Each names the line cited *and* the consequence claimed. **None is decided here.**

**F-1 — the D8 field list is disputed between `12` and `05`. (Decisive for my schema work.)**
`12` §2.9.1 (`12-save.md:180-189`) and §5.1 (`12-save.md:489-497`) define `CharacterDoc` as
`{ bestRunScore, bestSurvivalTimeS, runsCompleted, tier }` — four fields. `05` §16.5
(`05-progression-meta.md:1089-1094`) says T-C holds **"Two fields. Nothing else."**:
`characterLevel` and `personalBest` (a map keyed by `LadderKey`), and `05` §16.4.4
(`05-progression-meta.md:1081-1083`) **rejects** per-character copies of the R-15.1 statistics with
`16.5`'s `personalBest` named as "what survives instead". `05` §18.2 row **12-2** adds a ceiling:
"`05` names no other field, and a third may not be added without a consumer named in §16.5."
*Consequence:* the two documents describe different durable bytes for the same tier, and `12`'s
`bestRunScore`/`bestSurvivalTimeS` are precisely the fields `05` rejected. Under `AGENTS.md` §1
and `12` §15.4 ("Not a save-format design"), **what is durable is `05`'s** and `12` owns the bytes —
so `12`'s four-field record is a requirement-list violation unless the owner has ratified it.
M8 cannot write a validator or a fixture for `CharacterDoc` until this is resolved: any shape I pick
asserts a schema one of the two owners will reject.

**F-2 — T5 exists in `12`, is forbidden by `05`, and has no rulebook event.**
`12` §8.1 (`12-save.md:895-907`) says writes happen on "**exactly five** events" and names T5.
`05` §18.2 row **12-4** (`05-progression-meta.md:1263`) says "**no T5** and no per-run write of any
kind", and `05` §17.5 (`:1187`) repeats it. R-18.8 (`01-core-rules.md:1115`) enumerates **four**
discrete events: run end, unlock, upgrade purchase, settings change.
*Consequence:* T5 is a fifth write kind whose only justification is an owner instruction, not a rule.
`12` §8.1.1 states it fires **zero** times in the MVP's normal flow, so building it is building a
trigger with no consumer — and `05` forbids the trigger. Cheapest safe resolution: implement the four
R-18.8 events, keep T5 documented as a named-but-unfired home, and get `01`'s owner to either cite it
or strike it. `AGENTS.md` §5 and §4 (no fake functionality) both point this way.

**F-3 — `SaveBoundary` has two declarations with different member counts. `10` owns, so `10` wins —
and the shape `10` declares cannot express two of M8's four write paths.**
`10` §11 (`10-modules.md:1448-1451`) declares three members: `loadProfile(): Promise<Profile|null>`,
`saveProfile(p)`, `settleRun(result): Promise<SettleResult>`. `12` §12.1 (`12-save.md:1136-1143`)
echoes **six**: adds `purchase`, `loadSettings`, `saveSettings`, `subscribeProfileChange` — and says
outright "Where this block and `10` §11 ever disagree, `10` §11 wins and this block is corrected."
*Consequence:* on the owning shape, the T2 purchase and T3 settings writes have **no boundary member**
to arrive through; forcing them through `saveProfile` would make the *app* compute the Essence debit,
which contradicts `05` §9.4's "the SaveService deducts, increments, persists" and 14:374-375's tests
that name `services/save/meta.ts`. Widening a cross-layer interface is `10`'s own rule 3 — "a change
to this document's contract and to `02-simulation.md`, reviewed as such" — so this needs `10`'s
owner, not a worker. Secondary: `10` writes `Profile`, `12` writes `ProfileDoc` for one object
(`10:1638` already conforms to seven stores, so this is naming drift, not a scope claim).
Also measured: `SaveBoundary` is **not declared in code** — `src/core/contracts/index.ts:7-12` defers
it to "the milestone that first has their dependencies", i.e. here.

**F-4 — the key's id brand does not exist in code, and the docs disagree on its name.**
`05` §18.1 (`05-progression-meta.md:1254`) says the key type "is **`CharacterId`** — declared in
`core/ids`"; `11` §5.1.1 (`11-content-schemas.md:207-214`) rules the brand **stays** `CharacterId`,
with `11`'s Deferred 32 (`11-content-schemas.md:2187`) recording that a rename is a six-document
change and the owner's call. `10` §3.2's `core/ids` row (`10-modules.md:300`) lists `CreatureId`,
not `CharacterId` — and that is what shipped: `src/core/ids/index.ts:27` declares `CreatureId`, and
`grep CharacterId src/core/ids/` returns nothing.
*Consequence:* M8's `characters` store key needs one brand. Choosing either name creates a competing
declaration somewhere (`AGENTS.md` §1), so this is `10`'s/`11`'s owners' call, not M8's. Note the
code's existing consumers already pass a **plain string** (`run-result.ts:290`:
`unlocksEarned: readonly string[]`, deliberately unbroadened to avoid inventing the union) — that is
the precedent to follow if a brand is still unsettled.

**F-5 — O-1 is assigned to M8 but its fix lives outside M8's write scope.**
The book §4 says O-1 "lands as yours by the owner's call. Resolve it as part of your schema work."
But `11`'s own Deferred 4 (`11-content-schemas.md:2153`) names **`Owner: 04`** for the `essence`
effect member, and `11:566` says the fix is "a dedicated `essence` effect member added to §5.4's
union" — i.e. `UpgradeEffect` (`src/content/upgrades/types.ts`) plus `FALLBACK_ESSENCE_AMOUNT` plus
its application in `UpgradeSystem`. Measured: `grep -rn 'META_UPGRADE_LEVEL_MAX\|MetaUpgradeId' src/`
returns **nothing**; no `essence` arm exists; `src/content/meta/` does not exist at all.
*Consequence:* that is `src/content/upgrades/**` and `src/sim/**` — both explicitly **not** mine
(book §3, "Not yours"). M8's actual exposure to Essence is only the persisted balance scalar (D1),
which is already specified and needs no effect member. So O-1 as stated is not an M8 schema task;
either it is routed to `04`/M3's owner as `11` says, or the dispatch records that M8 is expected to
write into another milestone's tree. I have not done so, and the book's line is the disagreement.

**F-6 — the round-trip gate's hash half has no implementation to reuse.**
`15` §5's M8 gate (`15-roadmap.md:1305-1315`) requires hash-level equality "the
`stateHash()`-equivalent over the save payload … (`01` R-16.5's hashing contract, applied to the
durable record)". Measured: `stateHash` exists and is sim-shaped — `src/sim/hash/state-hash.ts:284`,
`stateHash(world: World)` — i.e. it takes a `World`, not a payload, and it is L2 code a save service
may not import. `12` §4.2 wants FNV-1a over a canonical payload, inside L3. So the gate's "reuse the
hash M1 ships rather than inventing a second" instruction is only half-satisfiable: the *family*
exists, the *function* cannot be called from `services/save` under §3's layer rules.

**F-7 — settings: `12` names an in-memory owner that does not exist.**
`12` §2.6 (`12-save.md:135`) says "the durable copy is this domain, and `services/settings` is the
in-memory read surface", and the traceability row (`12-save.md:1228-1230`) assigns settings
persistence to "`services/save` + `services/settings`". Measured: `src/services/` holds only
`clock/` and `index.ts` — there is no settings service. T3 is M8's trigger, but the read surface it
writes into is unowned and unplaced. `src/app` carries no `selectedCreatureId` either (grep of
`src/app`,`src/ui`,`src/services` returns only dev-fixture literals), which is `05` Q-5.O's live
question — the settle path cannot yet name which creature a run used, and D8's key needs it.

## 5. Open questions for the owner (one list)

1. **D8's field list** — `12`'s four fields or `05` §16.5's two (`characterLevel`, `personalBest`
   by ladder key)? Blocks F-1; nothing else in M8 can be pinned down until it is answered.
2. **`SaveBoundary`** — amend `10` §11 to the six-member shape, or keep three and place the
   purchase/settings paths elsewhere? Blocks T2/T3.
3. **The save validators' home** — `10` §3.2's flat `content/schemas/`, the code's
   validator-beside-record convention, or `services/save/`? Blocks the load pipeline's validate step.
4. **O-1** — is it M8's to resolve, given `11` names `04` as owner and the code change falls in
   `content/upgrades` and `sim`? Blocks "resolve O-1 as part of your schema work" being actionable.
5. **The key's brand** — `CharacterId` or the `CreatureId` that shipped? Blocks the store key type.
6. **T5** — keep it named-but-unfired, or strike it to match R-18.8's four events?
7. **Deps** — `idb` (charter §2.5) is **not** installed (`package.json` has no `dependencies` at all,
   measured). Confirm adding `idb` (and optionally `fake-indexeddb` for 12 §13.1's integration pass)
   is approved, since pinning is `19` §4/§5's territory and 12 §13.1's adapter seam makes it optional.

## 6. This session's wrap-up

- No implementation, no stubs, no placeholder modules (`AGENTS.md` §5 — M8 is not GO'd).
- Stale state swept: 3 stale worktrees removed (`/private/tmp/horden-9faa981`,
  `/private/tmp/m6rvw/m5-6fcfcd2`, `.agents/worktrees/m4-review-lead` — the last is precisely the
  leftover `10`'s `.gitignore` comment says was fixed); 75 local branches deleted with `git branch -d`,
  all provably merged into `dev`, 76 → 1. See the session report for evidence.
- **`scratch/` is not gitignored, and should be** — `.gitignore` line 24's block covers
  `.sdd/ .work/ .opencode/ .agents/` but not `scratch/`, so `git status` reports `?? scratch/`
  forever and `git clean -fd` would delete `scratch/probes/region1/REPORT.md`, which
  `M8-HANDOFF.md` §2 cites as gate-1 evidence. Left alone; not in this file's write scope to fix.
- Also left alone: `/private/tmp/m6rvw/*` (M6 review probe scripts, outside the repo, in an ephemeral
  dir). No live teammates, no running subagents, no orphaned background jobs (`list_agents` → lead only).
- Nothing to push on my account: `HEAD == origin/dev == dad3b31`.
