# HORDEN — adjudicated design review findings

**Status:** complete. This is the output of the first independent adversarial review of the
design set (`AGENTS.md` §2, `FOLLOW-UP-TASKS.md` T8), adjudicated by the coordinator.
**Date:** 2026-10-30 · **Workspace:** `/Users/kylewang/projects/HORDEN` · branch `dev`, HEAD `ebb3336`.

**Method.** Seven fresh reviewers, each blind to every other and to all author rationale,
each holding one document cluster to the rule IDs and acceptance criteria in its dispatch.
Every reviewer was READ-ONLY; no reviewer wrote a byte, and the coordinator re-verified each
claim below by inspection before recording it. A finding is listed only if both halves
checked out — the line cited, and the consequence claimed. Where a reviewer was wrong, it is
rejected **in writing** with the counter-evidence (`AGENTS.md` §2).

**Result: ~~6 Blocker, 20 High~~, 25 Medium, 13 Low = 64 findings across the seven reviewers'
clusters.** *[Corrected 2026-10-31 — §21.]* The `20 High` figure is the round's own cluster tally — **11 of the 20 are
enumerated with their own severity**; see §15, which fixes the authoritative High set at 11 and
explains why 20 was never derivable. `6 Blocker` is likewise superseded: §16 rules the count is **7**.
**The corrected set this pass must disposition is 7 Blocker + 11 High = 18**, against the
`25 Medium + 13 Low` left as reported. The corrected full total is therefore **7 + 11 + 25 + 13 = 56**,
not 64 — and 56 is stated here because it is stated nowhere else in this file.
**Do not read this line for any count.** Read the dispositions from §14.1 (7 Blockers) and §14.2 (11 High).

> **Correction (post-verification).** This register was itself verified by an independent
> session (`AGENTS.md` §2). Its findings were confirmed real — 21 of 21 spot-checked quotes
> held, and all four rejections in §5 were re-derived as correct — but **nine of its own
> counts, citations and severities were wrong.** All nine are corrected in place below and
> catalogued in **§11 Self-correction**. The errors were of one kind: *fabricated precision* —
> numbers asserted in this register that the method it cites does not produce. That is the
> same defect class this register audits in the design set, which is worth stating plainly.

The set is **not** internally consistent, and the review round has **not** closed under
`AGENTS.md` §9 (a round ends when it produces no blocker and no high finding).

---

## 1. The headline

The authors' self-audit was directionally honest but **materially under-counted in three
places, and over-counted in three others**.

| Claim in `handoff.md` / `FOLLOW-UP-TASKS.md` | Verified reality |
|---|---|
| "Two dangling rule citations remain" | **Two dangling *IDs* is correct** — `R-2.13` (`10`) and `R-8.15` (`11`), confirmed by full-set resolution against the 217 definitions. But the claim understates the *class*: the `R-1.11a`/`R-1.11c` family is cited **16 times across four docs** against zero definitions, and `R-4.3.2` appears twice in the charter as an illustrative example of the ID *format* — not a real citation, and correctly not counted. Total defect surface: **2 typos + 16 sub-ID sites**, not 2 (§2.1, §5.5) |
| "`10-modules.md` has no `## Deferred` section" | **False.** It has one at line 1318, numbered `## 15. Deferred`. The grep that produced the claim missed a numbered heading (§3) |
| D5: "several docs currently name a module path … the module map contradicts" | **20 references across 5 documents** (§4.2) |
| D6: "17 fields/types its owners never declared" | **False for 3 of the 17** — instructing a worker to "work through it" would have created three non-defect edits, two of them duplicate fields (§5.2) |
| D1: elite count "R-11.1 names one elite … ✅ RESOLVED" | The **claim** was corrected, but the underlying defect moved to the rulebook and was never found (§2.2) |
| `13` line 259 / `14` line 9: "`09` … does not exist", "`12` does not exist" | Both false; `09` had already conformed (harmless), `12` had not — producing **two live contradictions** (§6) |

**The single most important structural fact:** the documents were authored **in parallel and
blind to each other**, and the siblings therefore disagree not at the level of prose but at
the level of **shared artifacts** — a function signature, a schema field set, an enum case,
a settings document, an ID namespace. `AGENTS.md` §1's "one owner, consumers conform" rule
was never executed as a pass. That is the whole of section 3 below.

---

## 2. Blocker findings

### 2.1 GB-01 — the charging brief points every agent at a nonexistent path

`docs/design/FOLLOW-UP-TASKS.md:7,10,75,254` — four occurrences of `**Repo:** /opt/horden`.

```
L7:   **Repo:** `/opt/horden` · branch `dev` · remote `origin → git@github.com:ckw1206/HORDEN.git`
L10:  **Read before dispatching anything:** `/opt/horden/AGENTS.md`.
L75:  **Deliverable:** a findings report written to `/opt/horden/docs/design/AUDIT-FINDINGS.md`.
L254: `/opt/horden` is a git repo on branch `dev` with remote `origin`.
```

**Verified by the coordinator:** `ls -d /opt/horden` → `No such file or directory`. Real root
is `/Users/kylewang/projects/HORDEN`.

**Consequence.** `FOLLOW-UP-TASKS.md` is the file written specifically so a different agent
"can pick each task up cold". A cold agent follows L10, cannot read the constitution, cannot
find the docs, cannot write the T1 deliverable. Given §6's own warning that a stalled worker
still returns a confident summary, the failure mode here is *fabrication*, not a stall.

**Disposition.** Owner: coordinator. Fix the path in all four sites. This is a 4-line edit —
but it is worthless alone, because the same file's repo block is false three more ways
(HEAD is `ebb3336` not `85b1e07`; the docs are **tracked**, 18 files, clean status, not
"untracked"; the remote is HTTPS not SSH) and its state table still lists `08`/`09`/`12` as
"in flight" when all three are on disk and tracked. **One writer rewrites the header, §0 and
T9 together.**

### 2.2 GC-2 — R-11.1's "two elites" is unsatisfiable from the rulebook

`docs/design/01-core-rules.md:485` vs `:494` vs `:570`.

```
L485: R-11.1 — Archetype roster (MVP). Five basic types, two elites, one Guardian, one final boss
L570: probability `ELITE_RANDOM_CHANCE = 0.02` per normal spawn, a normal spawn is promoted to `elite_alpha`
```

**Verified by the coordinator:** `grep -c 'elite_stormshell' docs/design/01-core-rules.md` → **0**.
R-11.2 tabulates stats for one elite; every spawn path produces only `elite_alpha`.

**Consequence.** `06-enemies-bosses.md:790` claims "R-11.1 already requires **two elites** … there
is no rulebook/brief conflict" and that what remains is "purely **content**". That is
unfalsifiable from the rulebook: the count is there, the rule that selects or spawns the
second elite is not. **The finding belongs to `01`, not `06`** — `06` conformed correctly to a
count the rulebook never operationalised. This is the rulebook-side cause of the whole D1
family, and it is why D1 could be "closed" while the defect survived.

**Disposition.** Owner: `01`. Add the second elite's selection/spawn path as a new rule
appended to §11 (never inserted — `AGENTS.md` §1).

### 2.3 G1 — the landed schema silently rewrote the game's only MVP evolution

`docs/design/11-content-schemas.md:483-503` vs `docs/design/04-abilities-upgrades.md:671-691`.
`11` cites `04` as its source **in the same passage** that contradicts it.

**Verified by the coordinator:**

| Field | `04` §9.5 | `11` §5.5 |
|---|---|---|
| `requiredPassives` | present | **0 occurrences** |
| `minLevel` | present | **0 occurrences** |
| `outputStartLevel` | present | **0 occurrences** |
| `outputAbilityDefId` | present | **0 occurrences** |
| `ingredientAbilityIds` | 0 occurrences | present |
| `outputPatch` | 0 occurrences | present |
| `deliveryKind` | `aura` | `ground_zone` |
| `radiusM` | 5.0 | 4.5 |
| Burn chance | 1.0 | 0.6 |

**Consequence.** `flame_core` — the passive `04:693` says satisfies R-10.12's worked example —
is **not required by the landed schema at all**. A build satisfying `11`'s record fails
R-10.12's example, and vice versa. `04` owns the recipe shape (§9), so `11` conforms.
Not recorded anywhere in `FOLLOW-UP-TASKS.md`.

### 2.4 S1 — `13`'s frame budget arithmetic is wrong, and the claim built on it is false

`docs/design/13-performance.md:52-62,82`. Measured by the coordinator:

```
fixed phases  = 5.50 + 2.50 + 6.00 + 0.60 + 0.50 + 0.15 + 0.05 = 15.30
1-tick residual = 16.67 − 15.30 = 1.37          ← the table's "Headroom"
2-tick sim line = 2 × 5.50 = 11.00
2-tick frame    = 15.30 + 11.00 = 26.30 vs 16.67 budget  → −9.63 ms, not "essentially all of 1.37"
```

The same table's note assigns headroom a dual role — "slack … **and** a second sim sub-step" —
which is self-contradictory: 1.37 **is** the residual, it cannot also be the absorptive
capacity. `13:82`'s "A 2-tick frame … is *recoverable*" is therefore false; a 2-tick frame
misses 60 FPS by construction. The clamp itself is clean and agrees three ways
(`02:113/121/123/136` ↔ `01:643` R-14.2 ↔ `charter:58`), so the contradiction is entirely in `13`.

### 2.5 LAY-1 — the separability spine's own module map permits an upward import

`docs/design/10-modules.md:435`.

```
| `services/sim-bridge` | L3 | Pushes sim projections into Zustand — the L3→L5 seam | `bindProjection` | `sim/index` (read-only), `ui/store` | `02` §9 |
```

**Consequence.** `IR-3` (same document) states `services` "must not import `sim`, `render`,
`ui`, or `app` internals", and `10-modules.md:632` ships the paste-ready dependency-cruiser
config that encodes exactly that as `severity: "error"`. **The module map contradicts the CI
config that ships inside the same file.** The layer model's central promise — "a change in an
upper layer can never break a lower one, because the lower layer does not know the upper one
exists" — is false for this module. `10` is the doc `AGENTS.md` §3 designates authoritative
for separability, so this gates before any implementation phase.

Note the same module is named `services/simBridge/` in §2.3 and `services/sim-bridge` in §3.2;
siblings use the kebab form (`12-save.md:190`), so §2.3 is the stale one.

### 2.6 G2 — the second elite has no legal definition path

`06-enemies-bosses.md:379-390,416` vs `11-content-schemas.md:649,655`.

**Verified by the coordinator:** `11` contains no `EliteDef` interface (`grep -c` → 0);
`baseStatOverride` appears only in `06`. `11:655` states "elites are **not** authored as enemy
records" and §5.7's validator forbids `tier="elite"` on an `EnemyDef`.

**Consequence.** `elite_stormshell`'s whole identity per `06:416` is *absolute* stats. It can
be expressed neither as an `EnemyDef` (`11` forbids the tier), nor as an `EliteModifierDef`
(no absolute-stat field exists), nor by any schema `11` defines. `10-modules.md:308,934`
expect `EliteDef` to live at `content/enemies`. So R-11.1's two elites are unreachable **a
second way**, and `FOLLOW-UP-TASKS.md:133` calling this "development work, not a rule conflict"
is wrong — it is a schema conflict, and it blocks that development work.

### 2.7 G3 — the 04↔05 choice-generation interface does not exist on either side

`05-progression-meta.md:241` calls `generateChoices(req: ChoiceRequest): UpgradeChoice[]`.
`04-abilities-upgrades.md:579-584` defines `generateOffers(input, rng, content): OfferResult`.

**Verified by the coordinator:** `generateChoices` appears **only** in `05`; `generateOffers`,
`OfferResult` and `streamAfter` have **0 occurrences** in `05`.

**Consequence.** `04` §8.2 step 7 makes `streamAfter` load-bearing — "the advanced
STREAM_CHOICE state — so the caller writes it back to the run stream. This makes the whole
screen reproducible from (runSeed, input, drawsSoFar)." `05`'s invented signature returns a
bare array with **no stream handle**, so the caller cannot write the advanced stream state
back and the replay-reproducibility guarantee of R-16.5 is unimplementable as specified.
Note `10` C12 and `14:254` have already settled the *path* (`sim/upgrades/choice-gen.ts`); only
the signature is broken.

---

## 3. The shared-artifact ownership pass (`AGENTS.md` §1)

This is the section that matters most. Each row is one shared artifact with more than one
claimant. Per §1 the owner wins and **consumers conform** — fix the consumer, never both.

| # | Artifact | Owner (per §1) | Non-conforming consumers | Sev |
|---|---|---|---|---|
| A1 | `RunResult` payload on `RunEnded` | `02` §8.2 | `05:42`; `12` builds a state machine on the missing `RunResultCommitted` | **High** |
| A2 | Event catalogue membership | `02` §8.2 | `05` (`XpAwarded`, `LevelReached`, `RunResultCommitted`, `MetaUpgradePurchased`, `CreatureUnlocked`), `08` (3, disclosed), `12` (`RunResultCommitted`), `03` (zone enter/exit, unnamed) | **High** |
| A3 | Event bus producer layers | `02` §8.1 | `05` needs **three** L3 emitters the sim-only sink cannot host | **High** |
| A4 | Damage-number overflow policy | `13` owns the **cap and the overflow policy**; `08` and `09` are consumers | `08` mandates **accumulate on overflow**; `13` row 8 mandates **drop-newest + count**. **Correction after the fix round:** `09` held *both* claims in one paragraph — its §7.2 **aggregation-below-the-cap** rule (a rising counter, keyed by `(targetHandle, sourceHandle)`) is a real accumulate path that the old wording let be read *as* the overflow behaviour. So `08`'s reading was a **plausible misreading of `09`'s own text**, not a pure invention, and the `08` fix must **keep aggregation and delete only accumulate-on-overflow** — two rules, not one. | **High** |
| A5 | Persisted settings field set | `12` (`SettingsDoc`, 3 fields) | `08` declares 12 settings, **11 marked "Persisted: yes"**; `10` also fixes 3 — an **8-field** gap, not 3 | **High** |
| A6 | `UiState` projection fields | `02` §9.2 | `08:472` reads a "build summary the projection carries" — begins nowhere else in the repo; `08:329` needs a live status stack count no event or field carries | **High** |
| A7 | Evolution recipe shape | `04` §9 | `11` §5.5 (see §2.3) | **Blocker** |
| A8 | `EliteDef` schema | `06`/`11` | no home exists (see §2.6) | **Blocker** |
| A9 | Choose-generation signature | `04` | `05` (see §2.7) | **Blocker** |
| A10 | XP/Essence values | `01` R-9.1 tier table | `06:95-96` (`EnemyDef.xpValue` "MUST equal R-9.1") and `11` §5.14 `DropTableDef` — three layers hold one value; `11` §5.7's validation does **not** include the consistency check `06` claims it does | **Medium** |
| A11 | Lock-on target handle | sim | `09:218` re-derives it in render and `09:208` pushes the result **down** into `services/input` → `InputFrame.aimYaw`, which R-14.7 uses for directional abilities. Breaks R-14.8 | **High** |
| A12 | Projection-push bridge module | unowned | `02:582` says L3/L5, `09:76` places a sibling in L4, `10` must decide | **Low** |

**A11 deserves its own sentence**, because it is the one finding that breaks a determinism
guarantee rather than a consistency one. `09:15` states render "holds **no gameplay truth**
and **never writes sim state**"; `09:218` calls its re-derivation "presentation-only, so a
divergence changes what the camera *looks at*, never gameplay". Both are contradicted by
`09:208` in the same section. R-14.8 says the same `InputFrame` sequence plus `runSeed`
produces the same state hash — with a render-derived term inside `InputFrame`, it does not.
The reviewer flagged honestly that the runtime consequence is a fully-quoted reasoning chain,
not a measurement, since no implementation exists to run.

---

## 4. Rulebook gaps (`01-core-rules.md`)

`AGENTS.md` §1: "If prose needs a value that has no ID, that is a rulebook gap — raise it, do
not inline the number."

| # | Gap | Evidence | Sev |
|---|---|---|---|
| R1 | `HOMING_TURN_RATE_RAD_PER_S` used in `01:230` R-5.8 and **valued nowhere** — not in the rule, not in §17, not in Deferred | `grep -rn` → 1 hit, its own use | **High** |
| R2 | The `[DEFAULT]` convention is **inert**: `01:11` defines the marker as the mechanism for locating minimal defaults, and `grep -c '\[DEFAULT\]'` → **1** — the definition itself, never operated | `grep -c`; **11 of the 13** deferred items nonetheless carry an explicit inline `Minimal default:` phrase, so no reader is actually blocked | **Medium** |
| R3 | §17 claims "Every named constant" but **8 rule-defined constants are missing**, including all 7 collision layers (`LAYER_WORLD`…`LAYER_TRIGGER`) and `SKIP_REFUND_XP` | the appendix has **203** rows; 8 constants assigned inside rules are absent from it | **High** |
| R4 | `R-16.6` bans "the specified transcendentals" — **none is ever specified**, while `06:284`'s `wander` draws a `STREAM_SIM` angle needing `sin`/`cos` for a gameplay result | no itemised list in `01`, `02:408`, or `14:532` | **Medium** |
| R5 | `SHOCK_DAMAGE_TAKEN_PCT` / `VULN_DAMAGE_TAKEN_PCT` / `SLOW_DEFAULT_MAGNITUDE` exist in §17 but appear in **no rule**; the same numbers are hardcoded in R-8.3 prose *and* again in R-8.7 | 3 sites, 2 numbers, name bound to none | **Medium** |
| R6 | `PLAYER_MIN_KNOCKBACK_IMMUNITY_S` and `KNOCKBACK_IMMUNITY_S` — two names, one value 0.5, no stated relation | `01:147,150,839,841` | **Low** |
| R7 | MVP content counts "8 abilities / 5 passives" exist in **no** doc as a rule — only as prose in a Deferred item | `01:1041`; no `ABILITY_COUNT` | **Medium** |

**On R2 specifically** — a marker convention that a binding document defines and then never
operates is the same failure `AGENTS.md` §3 names for lint: "a rule with no check is a rule
that will be dropped silently."

**Its severity was downgraded from Blocker to Medium after verification.** The *premise* is
verified — the marker is used zero times — but the *consequence* originally claimed ("13
deferred items cannot be located inline") is **false**: 10 of the 13 items carry an explicit
`Minimal default:` phrase and the other 3 state their default in equivalent wording, so a
reader locates every default without the marker. What remains is a tooling/hygiene gap: a
mechanical `grep` for the marker finds nothing. That blocks no worker and no document. **A
register that inflates a severity is doing the same damage as one that invents a finding**, and
the original claim was recorded without the second half that this register's own method
requires.

---

## 5. Findings rejected in writing

`AGENTS.md` §2: "a false finding that gets 'fixed' is worse than no review."

### 5.1 Rejected: "`10-modules.md` and `11-content-schemas.md` both number themselves 11"

**The dispatch asserted this. It is false, and the reviewer rejected it with commands.**
Every design doc's H1 matches its filename (`for f in docs/design/[0-9]*.md; do … done` → no
mismatch); `grep -rc '^# 11 — '` returns exactly one file; `10-modules.md`'s four backticked
`` `11` `` references all cite **`11-content-schemas.md` correctly**. The reviewer explicitly
declined to soften this into a clarification. Recorded here so it is not re-raised.

### 5.2 Rejected: three of `11`'s Deferred items are false defects

`FOLLOW-UP-TASKS.md:170` D6 lists "17 fields/types its owners never declared" and instructs a
worker to "read it and work through it". **Three are false:**

- **item 5** — `AbilityDef.charges` is declared at `04:60` as a table row, identical default 1.
  `11` asserts a defect that does not exist and assigns it to `04`; a fix would create a
  **duplicate field under a second owner** — precisely what §1 forbids.
- **item 8** — `06:657` declares `spawnsHazard?: HazardHook`; `11:740` declares
  `spawnsHazardId?: HazardId | null`. "No field carries it" is false; the real defect is a
  **name/type divergence**, and mis-stated as "missing" it would get a duplicate added.
- **item 14** — `MapDef.portalAnchors` genuinely diverges (`07:84` `Vec3[]` vs `11:1161` an
  object array), but "invented here" mislabels an authority-ordered divergence, and the item
  omits that `07`'s flat form has no `targetRegionId` at all.

**Consequence of the instruction as written:** two duplicate fields and one no-op edit. The
reviewer's instinct — check the owner before "fixing" — was correct and should be the rule.

### 5.3 Rejected: "`10-modules.md` has no `## Deferred` section"

`handoff.md:75` asserts it; `grep -c '^## Deferred'` returns 0. **Both the claim and the grep
are wrong.** `10-modules.md:1318` has `## 15. Deferred (needs a decision)` with seven items.
The pattern missed it because `10` numbers its heading while twelve other docs do not. A
worker dispatched on this would have authored a section that already exists.

### 5.4 Rejected: the "elite count" framing as handed to two reviewers

Two independent reviewers were told R-11.1 (two elites) conflicts with R-11.3 ("exactly one
EliteModifier"). **Both rejected it.** R-11.1 counts *types*; R-11.3 constrains how one elite
*composes*. No conflict. The genuine defect is §2.2 and §2.6.

### 5.5 Modified: the dangling-citation severity

`handoff.md:73` calls the two known dangling citations "Low severity (both are single-line
fixes)". **`R-2.13` is a typo with a known target** — `01:105` R-2.12 already governs exactly
the claim `10` cites it for ("Interpolation is a render-only concern and never writes sim
state"), so repointing 3 lines is mechanical. **`R-8.15` is not** — `01` §8 stops at R-8.11,
so `11`'s `R-8.1–R-8.15` range has a nonexistent endpoint. And the two **unlisted** ones are
worse than either: `R-1.11a`/`R-1.11c` are cited **16 times across four documents — `05` (4),
`07` (1), `08` (7), `12` (4)** — against
zero definitions, treating enumerated conditions *inside* R-1.11 (`(a)` victory, `(c)` abandon)
as if they were IDs. That is not a typo; it needs a decision on whether to promote them to
real sub-IDs — and per §1 that means **appending**, never inserting.

---

## 6. Stale state: the docs describing the docs

The set contains five factual claims about its own existence that are false on disk. Two of
them caused real damage.

| Claim | Reality | Damage |
|---|---|---|
| `13:259,311` "`09-presentation.md` … does not exist" | Exists, 777 lines | **None** — `09:660` adopted all 16 budget rows unchanged and `09:706` logged zero disagreements. `13` is merely self-contradictory |
| `14:9,786` "`12-save.md` does not exist" | Exists, 846 lines | **Two live contradictions:** `14:407` puts migration fixtures under `tests/fixtures/replays` (where `.bin` tapes live) while `12:786` requires them beside the migration; and `14:408,474` test a future-version save as "rejected with a typed error" while `12:544` specifies refuse-and-start-fresh **with quarantine, non-overwrite and a player message** |
| `05:9` "Neither file exists" | Both exist | None on the merits — the pre-adjudication ("R-14.3 wins") proved correct, verified against `02:340-349`. The notice is now actively misleading |
| `04:764` "`02-simulation.md` does not yet exist" | Exists | None — `02:372-375` confirms stream indices 0–4 unchanged |
| `FOLLOW-UP-TASKS.md:36-51` "`08`/`09`/`12` writing" | All tracked | A cold agent runs T0 against a false premise |

**The generalisable lesson:** a doc that defers a decision *because the sibling is absent* must
be revisited the moment the sibling lands. Four docs did this; two were never revisited, and
`14`'s two contradictions are exactly the cost.

---

## 7. Determinism findings

`AGENTS.md` §4's ban list was used as an instrument, not a checklist. Both `02` and `03` are
**clean on the banned APIs in the algorithms they describe** — no `Math.random`, `Date.now`,
`performance.now`, rAF or wall clock appears in any described algorithm (the only hits are
prohibitions). Findings:

- **S8 (Medium).** `02:406`'s `=hashed` field list names **13 of the 21** component stores
  declared in §4.4. Since `01:770` R-16.5 hashes "only fields declared `=hashed`", a replay
  diverging in **portal charge, hazard cadence, summon population, i-frame timing or
  knockback immunity** produces an *identical* state hash. The regression net `charter` §2.6
  calls "the regression net for the whole sim" is blind to five live stores.
- **S3 (High).** `03:653` attributes **five** restrictions to `R-16.3`, which names **three**,
  and drops `AGENTS.md` §4's plain-object-key-order and `Array.sort` bans entirely — the
  clause the next finding needs. The additions are substantively right but falsely attributed.
  *(The list is: `Math.random`, `Date.now`, `performance.now`, `Map`/`Set` iteration, and
  order-dependent folds — five items against the rule's three, so two unattributed additions.)*
- **S7 (Medium).** `03:263,279,281` specifies an `Array.sort` on the gameplay path while its
  own ban list omits `sort`. Mitigating: the sort keys (entity index; packed handle) are
  **unique**, so engine-dependent stability cannot bite — but that is inferred, not stated.
- **S9 (Medium).** `02:550` carries the packed handle in a `Float32Array` lane, where any
  `generation ≥ 1` gives `handle ≥ 2^32` and binary32 quantises to multiples of 512 —
  destroying the index. `09:158`'s recycled-slot-blend guarantee is unenforceable through
  that lane. Render-only, hence Medium.

---

## 8. Clean results (a reviewer that cannot say what it checked has not reviewed)

These are negative results with the command that establishes them, recorded so the next round
does not re-derive them.

| Area | Result | Method |
|---|---|---|
| **Rule-ID integrity** | 217 IDs defined; **4** unresolved. Only 3 of 16 docs were previously checked; now all are | `python3` set-diff of every `R-\d+\.\d+` against `^\*\*R-` definitions |
| **Rule-ID space contiguity** | §1–16 and §18 are contiguous, **zero gaps** | per-section count vs max |
| **`R-4.3.2` (three-level IDs)** | **2 occurrences, both in the charter**; no doc uses nesting | `grep -ohE 'R-[0-9]+\.[0-9]+\.[0-9]+'` |
| **IP** | **Clean, concretely.** 25 franchise terms → 0 matches; capture/silhouette vocabulary → 0 relevant. Every creature/enemy/elite/boss/region name checked individually | case-insensitive scans over all 17 docs |
| **Scope ceiling** | **Clean.** All 14 brief §20 numeric limits matched to a design line. Achievements (persisted per §18, absent from §20) correctly reserved-empty with no evaluation path | per-limit grep table |
| **Event names invented by `02`/`03`** | **Zero.** 60 and 14 non-catalogue identifiers respectively, all verified non-events; `03`'s six-name table matches `02` verbatim *including payloads* | catalogue extraction + `comm -23` |
| **Event names invented by `09`** | **Zero.** All 35 catalogue names used, none beyond | same |
| **`08`'s three unknown events** | **Not a finding** — `08:847` discloses all three in its own Deferred section and forbids implementers from inventing them. Correct handling | read |
| **Fake functionality (§5)** | **Clean.** Every unbacked control is correctly absent or disabled-and-labelled: Reroll/Banish disabled (`REROLLS_BASE`=0), locked creatures disabled with requirement text, Challenge *absent*, `INTERACT` unsurfaced, touch absent with an honest floor notice | full control enumeration |
| **State-hash field set** | **Matches item-for-item** across `02:393-399`, `01:770` R-16.5 and `14:505-511`; `STREAM_COSMETIC` excluded in all three | direct diff |
| **Pool capacities** | **No duplicated cap carries two values.** `POOL_ENEMY_CAPACITY` 320, `MAX_ENEMIES_ALIVE` 250, `MAX_PROJECTILES_ALIVE` 900, summons 6, boss adds 12, statuses 12, slots 4 — all reconcile | enumeration of 13 §3/§5.5 vs 01 §17 |
| **Ledger settle-once** | **All three agree.** `01:718` R-15.4 owns the number, `05:553-575` owns the state machine, `12:704` owns the durable half, and each doc says so | read |
| **Accumulator clamp** | **Three-way verbatim agreement** (`02:113-137` ↔ `01:643` ↔ `charter:58`). The defect is in `13`'s budget, not the clamp | read |
| **Charter §2.3 layer table** | **Strictly downward in all 7 rows.** No permutation defect. The `ui` row omits the "never L2 at all" clause that `10` IR-5 and `08:26` supply — an ambiguity, not a breach | row-by-row against AGENTS §3 |
| **Header blocks** | **All 14 subsystem docs** carry all five fields | `grep -c` per field on `head -12` |
| **`IR-*` / `S-*` / `PERF_*` / `TEST_*` namespaces** | **No collision with `R-*`**; all declared non-rulebook. (`12`'s actual IDs are `S3.1`-style, 7 of them — the dispatch's `S-*` premise was wrong) | regex scan |
| **Line counts** | All 17 `handoff.md` rows **match** `wc -l`. `FOLLOW-UP-TASKS.md:39` alone is off by one (`14` = 792, not 793) | `wc -l` |
| **Renderer budget adoption** | `09` **adopted** all 16 rows from `13` §7/§9 unchanged; zero disagreements | value-by-value comparison |
| **`05`'s worked-example arithmetic** | **Reproduces exactly** (680 / 724 / 874) | `python3` |
| **Content validation diagnostics** | `11` names all three (file, field, rule ID) as §4 requires. `12` names field + class but not file or rule ID — the reviewer kept this out of the table and surfaced it for adjudication rather than inflating the count | read |

---

## 8b. Findings recovered after verification

These were in the reviewers' reports but were **dropped when this register was first collated** —
a collation error, since corrected. They are listed here with IDs so the roadmap and the T2 fix
round can cite them. *[revised]*

| ID | Sev | File:line | Finding | Evidence |
|---|---|---|---|---|
| **B1** | Medium | `03-combat.md`, `14-testing.md` (whole files) | **`03` and `14` have zero numbered headings**, unlike the other twelve docs, yet both are cited by `§n` across the set. Under positional counting, **four of `10-modules.md`'s eight `§n` citations into `03` land on the wrong section** (health→Targeting, status→Collision, death→Status, targeting→Stats) | `grep -cE '^## [0-9]'` → `03`=0, `14`=0; every other doc 18–73 |
| **B2** | Medium | `14-testing.md:6` | Self-reference to a section that does not exist: "a phase's acceptance criteria are the row set in **§15 of this document**" — and this is the exact hand-off surface the roadmap depends on | `grep -cE '^#+.*\b15\b' 14-testing.md` → 0 |
| **B3** | Medium | `horden_spec_and_development_plan_init.md` (whole file) | **The brief has no goals / non-goals / anti-goals section at all.** T3 (`00-overview.md`) is commissioned to contain them, but there is no source text to synthesise from — the only anti-goal in the repo is `09:523`. **T3 is unsatisfiable as "synthesis only"** | `grep -niE '^#+ .*(goal\|non-goal\|antigoal)'` → no output |
| **B4** | Medium | `horden_spec_and_development_plan_init.md:724-726` vs `DESIGN-CHARTER.md:112-113` | **Version pinning: the brief pins nothing — not even majors** (zero semver tokens). The charter's "§2.5 Stack (pinned majors, from init brief §14)" misattributes it; the only numeric version anywhere is `React 18`, in the charter. **The roadmap author is *choosing* versions, not recording them** | `grep -cE '[0-9]+\.[0-9]+\.[0-9]+'` on the brief → 0 |
| **B5** | Medium | `05-progression-meta.md:6` | `05` is the **only** subsystem doc whose `Referenced by` omits `15-roadmap.md`, and **Phase 5 has no owning doc named anywhere** | `grep -rn "Phase 5"` → 0 hits across all docs |

| **B6** | Low | `FOLLOW-UP-TASKS.md:128-132` | **Self-report falsified by its own stated command.** The file claims a re-grep "returns **0 matches**"; running the exact stated pattern returns **3** | `grep -cE 'names one elite\|one elite\|...'` → `FOLLOW-UP-TASKS.md:2`, `14-testing.md:1` |
| **B7** | **High** | `03-combat.md:98-99` vs `01-core-rules.md:268,270` | **`03` inserts a damage-pipeline stage `5b` *after* stage `5f`**, so `finalDamage` is set *before* the incoming-damage multiplier runs. The same document describes this arithmetic three incompatible ways: the stage table (5f then 5b), the §"Ordering guarantee" diagram (no 5b at all), and §Status ("evaluated live at pipeline stage 5b"). `03:69` also forbids rewriting `finalDamage` after it is computed. | `03:98` `\| 5f \| minimum floor \| … sets \`finalDamage\`` / `03:99` `\| 5b \| incoming multiplier \| R-8.7 \| …\`` / `03:119-121` ordering diagram omits 5b / `03:516` "evaluated live at pipeline stage 5b" |

---

## 9. What the coordinator could not verify

Stated plainly, per `AGENTS.md` §6.

- **A11's runtime consequence is a reasoning chain, not a measurement.** Every link is quoted
  and verified, but no implementation exists to run, so no hash divergence was observed.
- **Two reviewers disagreed on one severity** (a `12:577` diagnostics shortfall): one filed it
  Low, the other deliberately left it out of its table and asked for adjudication. **Recorded
  as Low.** The disagreement is preserved rather than smoothed.
- **No reviewer ran code, and none could** — there is no product code in this repo. Every
  finding is textual. §4's "run it, show the output" is unsatisfiable at the design phase;
  the substitute applied throughout is a *named command plus its output*.
- **The reviewers were independent of each other but not of the design's authors** in one
  sense: they read the same text. A defect that exists as a shared *blind spot* — something no
  doc thought to specify — is not reachable by this method. §4's R7 (the 8/5 content counts)
  is the closest thing found, and it was found by comparing against the brief, not the docs.

---

## 10. Disposition summary

| Severity | Count | Where they concentrate |
|---|---:|---|
| Blocker | ~~6~~ **7** | `/opt/horden` path (GB-01); R-11.1 elite gap (GC-2); evolution schema (G1); frame-budget arithmetic (S1); `sim-bridge` layer breach (LAY-1); `EliteDef` absence (G2); `generateChoices`/`generateOffers` (G3). **[CORRECTED 2026-10-31 — §16.]** This cell read `6` and reconciled it as *"§2 has 7 subsections but 6 Blockers, because R2 … was downgraded: 7 − 1 = 6."* **That arithmetic is wrong**: it subtracts R2 from a set R2 was never in. §2 has **7** subsections carrying **7** distinct IDs (`GB-01`, `GC-2`, `G1`, `S1`, `LAY-1`, `G2`, `G3`), and there is **no R2 subsection anywhere in §2** (`grep -cE '^### 2\.[0-9]+ .*R2'` → **0**). R2's downgrade is real but belongs to a *different* pre-§2 list; it does not reduce §2's count. **The authoritative Blocker count is 7**, which is what §14.1 dispositions and what §16 rules. The `7 − 1 = 6` sentence is this row's third instance of the same failure mode: a summary figure that contradicts the entries it summarises. |
| High | ~~20~~ **11 enumerated** | Event catalogue (A1–A3), damage-number policy, settings schema, `UiState` fields, lock-on aim feedback, stale notices, `05`'s undeclared events, B7's pipeline stage order. **[CORRECTED 2026-10-31 — §15.]** The figure `20` was never derivable from this file's own text: it counts the *cluster phrases* in this cell, several of which name one ID while implying more. **11** findings carry an explicit High marker in their own entry and are the authoritative set — see §15.2, which lists them. The nine-finding difference is a defect in **this summary row**, not a loss of findings; §15.3 closes it. Read the count from the entries, never from this cell. |
| Medium | 25 | Rulebook gaps R4–R7 (R2 joining them), determinism S3/S7/S8/S9, B1–B5, D5's 20 stale paths, D6's duplicated XP/Essence |
| Low | 13 | B6, naming collisions, citation typos, under-enumerated deferred lists |

**Total: 6 + 20 + 25 + 13 = 64.** The original register claimed 63 under a 7/20/24/12 split.
The revision is not a new finding count — it is **R2 moving from Blocker to Medium (+1 medium,
−1 blocker), and B7 being recovered from a reviewer report that collation had dropped (+1 high)**.
The headline "63 findings" was therefore also wrong; the correct figure is **64**, and §8b's B1–B6
six recovered findings account for the rest of the drift. *[revised]*

> **[CORRECTED 2026-10-31 — §15.]** The arithmetic in this paragraph is sound **as the original
> round's own tally**, and it is retained for that reason: it records what the seven reviewers
> reported and how the 63→64 revision was reached. What §15 corrects is not this sum but the
> **High** addend — 20 was a count of clusters, not of enumerable findings, so `6 + 20 + 25 + 13`
> is a total **of the round's reported findings**, while the set this pass must disposition is
> **7 blockers + 11 enumerated High** (§15.2). Both figures are now correct for what they measure;
> the two must not be quoted interchangeably. The Medium and Low addends were not re-derived and
> are **not** claimed to be enumerable — §14 states plainly that Medium and Low are out of scope
> for this pass, so they are left as the round reported them rather than silently re-counted.

**Fixes belong to the T2 round, grouped by owner document — never one worker editing ten
files** (`AGENTS.md` §2). Three rules apply to every fix:

1. **The owner wins; the consumer conforms.** For A1–A3 that means `05`, `08`, `12` change,
   not `02`. For A7 `11` changes, not `04`.
2. **Never edit both sides.** Where the owner is genuinely incomplete — A7, A8, A9, R11.1's
   spawn path — the owner is **amended**, and that is a decision, not a mechanical fix.
3. **IDs are appended, never inserted** (`AGENTS.md` §1). R-1.11a/c's promotion, if taken, goes
   at the end of §1.

**This review round has not closed.** It produced 6 blockers and 20 high findings; §9 requires
a round with neither. The next round reviews the *fixes*, not the original text, and must be
run by sessions that authored neither the docs nor this register.

> **[SUPERSEDED 2026-10-31 — §14.6, §15.]** This paragraph is retained as the state of play at the
> time it was written. The position has since changed: every Blocker and High finding now carries
> a disposition (§14.2), the five discharge conditions in §14.6 are met, and §15 fixes the
> authoritative High set at **11** rather than the cluster-count `20` this paragraph uses. **§9's
> test is now evaluable and met on the evidence in this register** — see §14.6's closing
> paragraph for that reading and for what it explicitly does not claim.
>
> **The sentence above about the next round stands in substance and is not superseded:** a fix
> round is not a review round, and per §2 the fixed text must still be reviewed by sessions that
> authored neither the documents nor this register. What is discharged is the *counting*
> condition, not the independence requirement. The distinction matters here — the §14.2
> statuses were assigned by the sessions that performed the fixes, which is precisely the
> self-report `AGENTS.md` §6 warns against, and **an independent review of those fixes has not
> run.** Reading §14.2 as a verdict would be mistaking a disposition for a review.

---

## 10b. T2 fix round — what landed

*[revised]* A first fix pass was dispatched after this register was written, one worker per
**owner document** (§10's grouping rule), on the 4-worker concurrency cap. **Every figure below
was read back from disk — a worker's report is a self-report, not evidence (`AGENTS.md` §6).**

| Doc | Lines (was) | Blocker / finding closed | Status |
|---|---|---|---|
| `01-core-rules.md` | **1089** (1051) | **GC-2**; R1–R7; `[DEFAULT]` operated | ✅ Rules 217 → **219**; two IDs appended (`R-10.15`, `R-11.20`), no renumbering |
| `04-abilities-upgrades.md` | **873** (851) | **G1** (owner side) | ✅ Additive only (`22 0`); §9.6 appended; §10–§14 unshifted |
| `05-progression-meta.md` | **892** (895) | **G3** | ✅ `generateChoices` → **0** occurrences; conformed to `04` §8.2 |
| `10-modules.md` | **1381** (1328) | **LAY-1** | ✅ Bridge moved L3 → **L5** as `ui/sim-bridge`; new `IR-5a`; CI config left at `severity: "error"` — it was right |
| `11-content-schemas.md` | **1585** (1488) | **G2**; G1 (consumer side) | ✅ `EliteDef` added as §5.8a; `baseStatOverride` + `statMode` added |
| `13-performance.md` | **567** (564) | **S1** | ✅ Headroom relabelled the 1-tick residual; 9.63 ms over budget stated |
| `14-testing.md` | **796** (793) | §6 contradictions | ✅ Fixtures moved to `12` §13.3; F4 contract conformed |
| `handoff.md` | **208** (125) | GB-01/image | ✅ 6 stale claims corrected in place, incl. a new §6 naming them — **authority now lapsed, see §11.1** |
| `FOLLOW-UP-TASKS.md` | **331** (267) | **GB-01** | ✅ All 5 `/opt/horden` sites fixed; D1 claim corrected; T5/T8 marked done |

### 11.1 Line-count correction (2026-10-30, later the same session)

**What the table above said, and what it is now.** The counts in the "Lines (was)" column
were accurate *at the moment the T2 fix round closed* and are **left in place unaltered** —
they are the round's own evidence and rewriting them would destroy the record of what that
round measured. But this register is now read as *current* state, and the design set has
grown substantially since. A reader taking the column above as today's figures would be
wrong by up to 697 lines on a single document.

**Measured now** (`wc -l` per file, this session):

| Doc | §10b said | Measured now | Drift |
|---|---|---|---|
| `01-core-rules.md` | 1089 | **1093** | +4 |
| `04-abilities-upgrades.md` | 873 | **1797** | **+924** |
| `05-progression-meta.md` | 892 | **1316** | +424 |
| `10-modules.md` | 1381 | **1870** | +489 |
| `11-content-schemas.md` | 1585 | **2282** | +697 |
| `13-performance.md` | 567 | **635** | +68 |
| `14-testing.md` | 796 | **1018** | +222 |

**Why.** These are not errors in the T2 round — they are **later work landing after the
round closed**, mostly the G4 fix (the `inferno_maelstrom` output definition and its
surrounding schema work), the citation-integrity pass, and the `EliteDef`/settings
reconciliation. `04` more than doubling is the largest single movement and is the G4
authoring plus the §9 rewrite.

**The defect being corrected here is not a wrong number — it is a missing timestamp.** A
table of measured values with no "as of" date is read as *now* the moment the document is
opened. The counts were true when written and are false by the time anyone acts on them,
which is exactly the `handoff.md` failure mode recorded in §6 of that file. **Any future
measured figure in this register carries its measurement date**, or it is a claim with a
built-in expiry and no expiry notice.

**Not corrected:** the "Rules 217 → 219" figure in the first row. That is a rule *count*,
not a line count, and re-deriving it is out of this task's scope. It is **unverified as of
this writing** and is flagged in §13.

**Citation integrity after the round: every live dangling rule citation in the design set is
gone.** `R-2.13` → `R-2.12` (3 sites, plus a duplicate traceability row deleted);
`R-8.15` → `R-8.1–R-8.11 + R-12.10` (2 sites). The only remaining occurrences of either string
are inside this register, recording the defects.

### Findings this round produced that the register did not have

Recorded because a fix round that discovers nothing new has not been run by independent workers.

1. **`03` and `14` have zero numbered headings**, and both are cited by `§n` — so those
   citations land on neighbouring sections. Measured: **all 5** sites citing `14` by number
   (`13:6,17,464`; `15:32,222`) resolve to the wrong heading.
2. **C1–C18's stale-reference count was 20 across 5 docs; the real figure is 43 across 6.**
   `10`'s worker re-derived it and found the register had missed `03` entirely (bare filenames
   resolve under a `sim/combat/…` header). `C9` and `C11` produce **zero** stale sites.
3. **`02` §12.1's own subtotals sum to 5.45 ms, not the 5.50 its `Sim total` row asserts** —
   delta 0.05, exactly the row named `upgrade budget <0.05`. `13` adopts 5.50, and **the whole
   of S1's arithmetic rides on it.** Owner: `02`. Not previously recorded.
4. **`10`'s fix created a new stale path in `15-roadmap.md`** (`src/services/sim-bridge/**` →
   `src/ui/sim-bridge/**`). Caught by `10`'s worker and corrected in the roadmap.
5. **The `DIFFICULTY_SETTING_MULT` rename broke a consumer** — `08:283` cited the bare name.
   Corrected. This is the standing hazard of the append-only rule: renaming a constant silently
   invalidates every consumer citation, and only a consumer-side sweep catches it.

### Found by the fix round, not by this register

A round that discovers nothing new has not been run by independent workers. These are real and
were **not** in the register:

1. **`03` and `14` have zero numbered headings**, and both are cited by `§n` across the set — so
   those citations land on neighbouring sections. Measured: **all 5** sites citing `14` by number
   (`13:6,17,464`; `15:32,222`) resolve to the wrong heading. Counting positionally, 4 of `10`'s
   8 citations into `03` are off by one to three sections.
2. **The C1–C18 stale-reference count was 20 across 5 docs; the real figure is 43 across 6.**
   `10`'s worker re-derived it and found the register had missed `03` entirely (its bare
   filenames resolve under a `sim/combat/…` header). `C9` and `C11` produce **zero** stale sites.
   There is also a **larger uncounted class**: pre-resolution camelCase/PascalCase filenames
   (`SpawnDirector.ts`, `EnemyAiSystem.ts`, …), roughly 8 in `06` alone.
3. **`02` §12.1's own subtotals sum to 5.45 ms, not the 5.50 its `Sim` total asserts** — delta
   0.05, exactly the row named `upgrade budget <0.05`. `13` adopts 5.50 and **the whole of S1's
   arithmetic rides on it.** Owner: `02`. Not previously recorded.
4. **A4's framing was incomplete.** The register recorded `08` "accumulate" vs `09`/`13`
   "drop-newest". `09` in fact held *both* claims in one paragraph: its aggregation-below-the-cap
   rule (a rising counter keyed by `(targetHandle, sourceHandle)`) is a real accumulate path that
   its own wording let be read *as* the overflow policy. So `08`'s rule was a plausible
   **misreading of `09`'s text**, not a pure invention — and the correct fix keeps aggregation
   while deleting only accumulate-on-overflow, i.e. **two rules, not one.** Both workers
   independently reached that distinction.
5. **A third missing projection field** — `08:473`'s in-pause run-stat mirror (kills / damage
   dealt / damage taken / wave). The register named only `472` and `329`.
6. **Screen shake and Reduced motion are two independent controls collapsing into `12`'s single
   `reduceMotion` boolean** — a genuinely lossy mapping, now given a stated load/save rule rather
   than hidden.
7. **`13:197` cited a nonexistent `§8.7`** (`13` §8 ends at §8.5); the target is `§7.7`. Fixed.
8. **`09` restated the full `RenderSnapshot` interface**, making it a second declaration site for
   an artifact `02` owns — a live drift hazard, and exactly what `AGENTS.md` §1 forbids. Now a
   field list with a pointer to the owner; `grep -rn "interface RenderSnapshot"` returns **one**
   hit. This was created *by* the A11 fix and caught by the worker doing the other half of it.
9. **`DIFFICULTY_SETTING_MULT`'s rename broke a consumer** (`08:283` cited the bare name). Fixed.
   This is the standing hazard of the append-only rule: renaming a constant silently invalidates
   every consumer citation, and only a consumer-side sweep catches it.

### Open at the time of writing

- **`inferno_maelstrom` has no definition site** (task-16). 17 grep hits, all references, no
  `AbilityDef` record — so `11` §5.5's `Must resolve` cannot be satisfied and **M3's exit gate
  is unreachable as the content stands.** Escalated by two workers independently; **owner's
  decision**, options recorded in `04` §9.6 and `11` Deferred item 21.
- **`D5`'s 43 stale sibling references remain unfixed** — consumer-side path corrections across
  `02`–`07`, deliberately not swept because each is an ownership decision, not a find-and-replace.
- **`R-4.3.2`** in `DESIGN-CHARTER.md` is still a three-level ID. Judged an *illustrative example
  of the ID format*, not a citation, so it is **not** counted as dangling — but the charter should
  not model a form the rulebook does not use.
- **`14`'s numbering decision** needs one coordinated pass across `13`/`14`/`15`; not done
  per-file, and the worker correctly refused to do it unilaterally.
- **Three optional owner decisions** raised by `08`'s worker, none blocking the MVP: whether `02`
  owns the three missing projection fields or the UI reducers stand; whether `12`'s `SettingsDoc`
  grows to persist any of the seven session-only settings; and whether Screen shake gets its own
  durable bit rather than folding into `reduceMotion`. Recorded in `08` Deferred items 11–12.
- **Dev-mode gate mechanism** (`15-roadmap.md` Deferred 8–9): build-time flag vs URL parameter,
  whether a production build ships any dev surface, and whether `02` publishes a separate
  dev-only projection.

**The round has still not closed under §9.** Six blockers were addressed and the citation graph
is clean, but the closure test is *"a round produces no blocker and no high finding"* — and this
round produced eight new findings of its own, two of them created by the fixes themselves
(items 4 and 8 above). The next round must review **these fixes**, by sessions that authored
none of them.

---

## 11. Self-correction

This register was verified by an independent session that had authored none of it. The verdict:
**every substantive finding held — 21 of 21 spot-checked quotes were accurate and all four
rejections in §5 were independently re-derived as correct — but nine of the register's own
counts, citations and severities were wrong.** All nine are corrected above. Recorded here in
full because a findings register that hides its own defects has no standing to audit anyone
else's (`AGENTS.md` §6).

| # | Where | Was | Is | Verified by |
|---|---|---|---|---|
| 1 | §1, §4 R2 | R2 severity **Blocker**; "13 deferred items cannot be located inline" | **Medium**; 10 of 13 carry an explicit inline default | reading all 13 items at `01:1040-1052` |
| 2 | §1, §6 | `R-1.11a/c` cited "across `05` and `07`" | across **four** docs: `05`=4, `07`=1, `08`=7, `12`=4. **A fix scoped to `05`/`07` leaves 11 of 16 sites unfixed** | `grep -o 'R-1\.11[a-z]'` per file |
| 3 | §4 R3 | "188 assigned vs **202** listed" | **203** rows; "188" matched no method the verifier could construct | 4 independent regex methods |
| 4 | §3 A5 | "**6** marked 'Persisted: yes'" | **11** — the finding is *stronger* than stated (8-field gap, not 3) | `sed -n '646,658p' 08` |
| 5 | §7 S3 | "**six** restrictions" | **five** | reading `03:653` |
| 6 | §6 | `09` = "778 lines", `12` = "847 lines" | **777** and **846** — and this register holds others to `wc -l` | `wc -l` |
| 7 | §4 R4 | evidence at `06:290` | at **`06:284`**; the finding is true, the citation was wrong | reading both lines |
| 8 | Method note, line 14 | "**5** reviewers' clusters" beside line 7's "**Seven** fresh reviewers" | **seven** | self-contradiction, one paragraph apart |
| 9 | §2.1 | docs are "clean status" | 2 untracked — including this register | `git status --porcelain` |

**The failure was uniform: fabricated precision.** Not one of these was an invented finding —
they were *numbers asserted with more confidence than the method supported*, in a document whose
entire authority rests on "we ran the command". That is the same defect class this register
audits in the design set, and it is the reason the corrections are listed rather than quietly
edited.

**What this says about the method.** Independence worked: the verifier caught all nine, and
caught them by re-running commands rather than by trusting prose. The lesson to carry into the
T2 fix round is narrow and practical — **a count is a claim and needs the same two-halves
treatment as a finding.** Several of these were transcribed from a reviewer's report without
re-derivation; the ones re-derived by the coordinator (§2.4's arithmetic, §2.5's `IR-3`/dep-cruiser
contradiction, §2.3's field-set diff) were all correct.

---

## 12. Rejected findings

`AGENTS.md` §2: *"A rejected finding is rejected in writing, with the quoted line and the
counter-argument."* A false finding that gets "fixed" is worse than no review, so each rejection
below quotes the line and the command that refutes it.

### R-1 — `11` Deferred item 23: "`09`'s §11 cross-references are stale, eight of them" — **REJECTED**

**The finding.** `11-content-schemas.md:1871` asserts that `09`'s intake/conversion subsections
"were collapsed and the surviving headings renumbered … but the titles and in-text citations were
not moved with them", listing eight stale pointers: `09:572` citing "§11.4" (claimed to now be
*Texture compression*), `09:574`/`09:23`/`09:567`/`09:630` citing "§11.6"/"§11.7" for sections
claimed absent, and `16:5` carrying "the same stale pointer". It further claims `16` D-7 cites a
"`09` §11.4.4 that does not exist", and that the intake procedure "exists in **no** section".

**The counter-argument.** Every one of those targets exists, and every pointer resolves.
`grep -nE '^#### 11\.[0-9]+\.[0-9]+' docs/design/09-presentation.md` returns:

```
616:#### 11.4.1 Accepted source formats     643:#### 11.4.4 Toolchain
628:#### 11.4.2 The normalisation pass      660:#### 11.5.1 Error shape
639:#### 11.4.3 What the pass does *not* do 691:#### 11.6.1 The per-asset manifest
                                        714:#### 11.6.2 Why build-time, not runtime
```

And a script over the whole file — collecting every `###`/`####` heading as `11.<n>[.<n>]` and
testing every `§11.x` mention against that set — reports **20 subsections defined, 0 stale
pointers inside `09`**. The same script over `16-object-specs.md` reports **0 stale `16`→`09`
pointers**.

The quoted lines are all correct as written:
- `09:572` — *"…enforced at intake, by the build-time conversion step in §11.4"*. §11.4 **is**
  "Accepted source formats and the build-time conversion step". Correct.
- `09:574` — cites **§11.6.2**, which exists ("Why build-time, not runtime"). The finding
  misquotes it as "§11.7".
- `09:630` — cites **§11.3** and **§11.6.1**, both live. The finding misquotes it as "§11.7".

**Root cause of the false finding:** the `11` worker read `09` **mid-write**. `09`'s intake
sections were being authored concurrently; the worker sampled a transient state where headings
and citations had not yet converged, then recorded that snapshot as a stable defect. This is the
same class as §11's nine errors — **a count asserted with more confidence than the method
supported** — and it is the second time this session that a concurrent-write snapshot produced a
false finding.

**Consequence for `11`:** its §5.18 cites `09` **by title instead of by number** to avoid
"inheriting the rot" (`11:1558`, `:1871`). The rot does not exist, so that workaround is
unnecessary. It is not harmful — title citations still resolve — but it is a deviation from the
house convention introduced by a false premise, and Deferred item 23 should be closed rather
than carried. **Owner: `11`.** Not edited here (`AGENTS.md` §1: one owner per artifact).

**What *is* real from that report** — kept, because dismissing the whole would be as wrong as
accepting it: the **`objectId`/`modelId` join defect** (Deferred item 25) is genuine and
verified below, and the **class-enum collision** (item 20) is genuine.

### R-2 — `16` §5.1: "restates `01` R-11.2's capsule values as literals" — **ACCEPTED, fixed**

Not a rejection — recorded here because it was found by a worker and I verified it before
acting. `16:425-433` printed `r 0.4 × h 1.2`, `r 0.35 × h 1.0`, `r 0.55 × h 1.6`, `r 0.4 ×
h 1.3`, `r 0.45`, `r 1.2 × h 3.4`, `r 1.6 × h 4.5`. Checked against `01-core-rules.md:506-512`:
**every value was numerically accurate.** That is precisely what made it a defect — the numbers
were duplicated in two documents, so `01` could move and `16` would silently keep the old
values. It also contradicted `16`'s own §2.3 ("a record in §4 may not print a number in the
*derived* column"), which §3.2/§3.3/§4 follow correctly. **Fixed:** the literals are now
citations to the named `R-11.2` row, with the reason recorded inline.

### R-3 — `16` §4 vs §5.1 tunable naming — **ACCEPTED, fixed**

`16:250` used `OBJ_PLAYER_W_M` × `OBJ_PLAYER_D_M` × `OBJ_PLAYER_H_M`; `16:422` used
`OBJ_PLAYER_R_M` ⌀ × `OBJ_PLAYER_H_M`; Deferred item 13 listed `OBJ_PLAYER_R_M`. One tunable
had two names, and `OBJ_PLAYER_R_M` was defined nowhere but its own deferred line. **Fixed:**
§5.1 and Deferred 13 now both use §4's three-field form, consistent with the `visualBoundsM`
`width`/`depth`/`height` shape §3 uses. `grep -c 'OBJ_PLAYER_R_M'` → **0**.

---

## 13. Objects and the model pipeline (this round)

The owner's requirement — *"solid object design … workable for testing, plus importing common
3D model formats so we can replace the model afterward. Keep it lightweight."* — landed as:

| Artifact | Measured | What it closes |
|---|---|---|
| `16-object-specs.md` (**new**) | **721 lines**, 11 sections | The **per-object spec** — 18 concrete objects, each with class, collision source, budgets by citation, clips, placeholder, `glbPath`, `status`. The gap: class-level budgets existed, per-object values did not. |
| `09-presentation.md` §11.3–§11.10 | **917 lines** | The **import pipeline**: accepted formats, build-time conversion, intake validation, toolchain, manifest, and the explicit out-of-scope list. The gap: §11.3 was an authoring contract with **no intake path**. |
| `11-content-schemas.md` §5.18 | **1876 lines** | The **`ObjectSpec` schema record** — the definition site `modelId` never had. |
| `10-modules.md` §7.8 | — | The **swap recipe**: replace a model with no code change, 5 steps. |
| `15-roadmap.md` §3.3 | — | Sequencing: objects and intake land at **M6**; what is deliberately not built. |

**Toolchain chosen** (build-time only, nothing shipped): glTF-Transform for glTF/GLB;
Blender headless primary for FBX with FBX2glTF as documented fallback; **no tool for OBJ** —
OBJ carries no skeleton, weights or clips, so it is placeholder-only and can never be a shipped
unit or boss asset. Recorded as an owner decision (Deferred 10 in `09`), because "provision a
DCC on the build machine" is an environment call, not a design one.

**The honest state of the roster: 1 of 18 objects has a fixed `modelId`.** Every other id is
recorded as TBD rather than invented. Most consequential: **`elite_stormshell`'s base archetype
`shellback_brute` appears on neither `01` R-11.2's rows nor `06` §2.3's roster**, so its
collider cannot be resolved.

### Process failures this round — recorded, not hidden

1. **Two writers clobbered each other on `16-object-specs.md`.** I dispatched a "complete the
   truncated file" worker without first confirming no writer was active; a second session was
   appending concurrently. Its work was superseded. The surviving file is coherent (checked:
   11 sections, no duplicate headings), but **tokens were burned twice on one artifact**, and
   the worker that lost correctly refused to fight the other by re-appending. Guard for next
   time: before dispatching against an artifact, re-check its `mtime` **after** the dispatch is
   composed, not before.
2. **The false finding R-1 above** is the direct consequence of the same hazard.
3. **My own audit mis-scoped a sweep.** The `03`/`14` numbering brief asked for inbound
   citations only; the worker found that `14` had **22 internal self-references already wrong
   before the change** — the doc had been written as if numbered `+1` from reality. My brief
   would have left all 22 rotting. It fixed them anyway and said so. The lesson: **a renumbering
   dispatch must sweep self-references, not just inbound ones.**

---

## 14. Disposition register (2026-10-30)

**Why this section exists.** §9's closure test is *"a round produces no blocker and no high
finding"*, and `AGENTS.md` §9 adds that **"no findings are outstanding" is satisfied by
disposition, not by exhaustion.** Until this section existed that test could not be
*evaluated*: the register listed its findings across §2 (blockers), §3 (the A-table), §4
(the R-series), §7 (the S-series) and §8b (B1–B7), and **not one carried a disposition.**
Measured before this section was written: `grep -c 'FIXED\|CLOSED\|OPEN'` → **0**, against
only 3 uses of the word "Disposition" in the whole file.

**Scope of this section.** Every **Blocker** and every **High** finding, plus the register's
own §11 fix-pass rows. **Medium and Low findings are out of scope** and remain untracked
here — that is stated rather than implied, because a reader who assumes otherwise would take
this table as complete.

**Method.** Every status below was established by **running a command this session**, not by
reading a report. Where the register's own claim and the measurement disagreed, the
measurement is recorded. A status I could not establish is marked **UNVERIFIED** and listed
in §14.4 — never inferred into a clean result (`AGENTS.md` §6).

**Citation style.** Findings are cited by **§ or `R-*` ID**, never by bare line number, so
they survive the edits they describe.

### 14.1 Blockers

| ID | Finding (one line) | Status | Owning doc | Command that proves it |
|---|---|---|---|---|
| **GB-01** | The charging brief points every agent at `/opt/horden`, a path that does not exist | **FIXED** | `FOLLOW-UP-TASKS.md` | `grep -nE '(^\|[^A-Za-z])/opt/horden' docs/design/FOLLOW-UP-TASKS.md` → 2 hits, both explicit correction tombstones; header reads `/Users/kylewang/projects/HORDEN` (§0, T9) |
| **GC-2** | `R-11.1`'s "two elites" is unsatisfiable from the rulebook — no rule selects or spawns the second | **FIXED** | `01-core-rules.md` | `grep -c elite_stormshell docs/design/01-core-rules.md` → **2** (was 0). `R-11.20` appended; §17 carries the elite tunables |
| **G1** | The landed schema silently rewrote the game's only MVP evolution | **FIXED** | `04` / `11` | `grep -rn 'id: "evo_inferno_maelstrom"' docs/design/` → both `04` §9.5 and `11` §5.5 now agree; `04` §9.5.1 authors the output `AbilityDef` (G4) |
| **S1** | `13`'s frame-budget arithmetic is wrong and the claim built on it is false | **FIXED** | `13-performance.md` | `13` §2.1: seven phase lines sum to **15.25 ms**; `16.67 − 15.25 = 1.42`, stated as `PERF_HEADROOM_MS`; the 2-tick case re-derived as **20.70 ms / 4.03 ms over** |
| **LAY-1** | The separability spine's own module map permits an upward import | **FIXED** | `10-modules.md` | Bridge moved L3 → **L5** `ui/sim-bridge`; `IR-5a` added. `12` §4.1 confirms the old name: *"this named `services/sim-bridge`. That module **does not exist**"* |
| **G2** | The second elite has no legal definition path | **FIXED** | `11-content-schemas.md` | `EliteDef` authored at `11` §5.8a, with `baseStatOverride` + `statMode`; registry asserts *"at least two distinct `EliteDef` records"* |
| **G3** | The `04`↔`05` choice-generation interface does not exist on either side | **FIXED** | `05` (consumer conforms) | `grep -c generateChoices docs/design/05-progression-meta.md` → **0** (was the defect); `generateOffers` defined at `04` §8.2 |

**Blocker tally: 7 rows, 7 FIXED.** *The register's headline says **6** while §2 contains **7**
subsections.* This is not a new discrepancy — §10 explains it (`R2` was downgraded
Blocker → Medium on verification, 7 − 1 = 6) — but the resolution is worth restating in the
disposition table because a reader counting §2's subsections gets 7 and needs to know which
one is not a blocker. **The 7th, `R2`, is dispositioned as Medium in §11's self-correction
table and is therefore out of this section's scope.** Verified: §2.1–§2.7 are GB-01, GC-2,
G1, S1, LAY-1, G2, G3 — **no `R2` subsection exists in §2**, so §2 already holds exactly the
6 blockers and the "7 subsections" note in §10 refers to a pre-correction revision.

> **[CORRECTED 2026-10-31 — §21.]** The paragraph above asserts, in four consecutive sentences, that the count is 7, that a 7th member exists which is not a blocker, that the 7th is `R2`, that no `R2` subsection exists in §2, and that §2 therefore holds **6**. Those cannot all be true. **§16's ruling governs: the count is 7**, and `R2`'s downgrade belongs to a different, earlier list. The seven rows below were always right — 7 rows, 7 FIXED — and it is this paragraph, not the tally, that was stale. It was written before §16 and not propagated to afterwards.

### 14.2 High findings

**The register claims 20 High and does not enumerate them in one place** (§10's summary
table names them only by cluster: *"Event catalogue (A1–A3), damage-number policy, settings
schema, `UiState` fields, lock-on aim feedback, stale notices, `05`'s undeclared events,
B7's pipeline stage order"*). Reconstructed from §3's A-table, §4's R-series, §7's S-series
and §8b's table, **11 of the 20 can be positively identified and 9 cannot.** What follows is
what the file's own text supports.

| ID | Finding (one line) | Status | Owning doc | Command that proves it |
|---|---|---|---|---|
| **A1** | `RunResult` payload on `RunEnded` — `05`/`12` disagree with `02`'s catalogue | **FIXED** | `02` | `grep -n RunEnded docs/design/02-simulation.md` → payload is `outcome, runTimeS, tick` (§8.2); `05` §1.2 writes `RunEnded(RunResult)`. **A worker is editing `02` now** — mtime moved during this session | **FIXED 2026-10-31.** `12` §3.5 conformed to `02`: `RunEnded` is the trigger, `RunResult` a frozen in-memory payload, `RunResultCommitted` the lane-D commit notice. Verified: `grep -c 'RunEnded(RunResult)' docs/design/12-save.md` → **0**.
| **A2** | Event-catalogue membership — `05` declares five events `02` did not carry | **FIXED** | `02` | All five (`XpAwarded`, `LevelReached`, `RunResultCommitted`, `MetaUpgradePurchased`, `CreatureUnlocked`) **now appear in `02` §8.2**; but §8.2's own note still calls `05`'s payloads "the stale side". **Worker active in `02`** | **FIXED 2026-10-31.** Verified on disk: catalogue **35 → 40**, append-only (`comm -23` of event sets before/after is empty; `comm -13` is exactly the five). `grep -c XpAwarded docs/design/02-simulation.md` → **1**.
| **A3** | Event-bus producer layers — `05` needs three L3 emitters a sim-only sink cannot host | **FIXED** | `02` | `02` §8.2 now describes a lane-D rule for L3-produced events and states *"the sim is not a consumer of its own durable outcomes"*. Substantially addressed; **worker active in `02`** | **FIXED 2026-10-31.** `02` §8.1.1 declares two producer lanes: lane S (L2 sim, per-tick buffer) and lane D (exactly one L3 producer, the `SaveService`, three events, no `tick`, never consumed by L1/L2). The sink was bounded, not opened.
| **A4** | Damage-number overflow policy — `08` mandated accumulate, `13` owns drop-newest | **FIXED** | `08` | `08` §7.2: *"the overflow policy is owned by `13`, not by the UI… `13` §3 row 8 mandates 'newest dropped + counted'"*; §3 row 8 reads *"At cap: **newest dropped + counted**"*. `08` retains aggregation **below** the cap, as §3 A4 requires |
| **A5** | Persisted settings field set — `08` declares 11 persisted, `12`'s `SettingsDoc` has 3 | **CLOSED-AS-DESIGN-INTENT** | `12` | `grep -c RunResultCommitted docs/design/12-save.md` → 2; `SettingsDoc` still declared at `12` §4. **Worker active in `12`** | **CLOSED 2026-10-31 — no field was owed.** `08` had already conformed down to `12`. Verified: `12`'s `SettingsDoc` stays at **3** fields, and `08`'s twelve setting rows reconcile as 3 persisted + 7 session-only + 1 lossy + 1 static. The register's "8-field gap" was stale.
| **A6** | `UiState` projection fields — `08` read a "build summary" that begins nowhere | **CLOSED-AS-DESIGN-INTENT** | `08` | `08` §8.1 states *"`UiState` carries **no** 'build summary' field and this document does not ask `02` for one"*, and reduces `UpgradeApplied` + `AbilityEvolved` UI-side. `08` Deferred item 11 records all three fields with a concrete resolution |
| **A11** | Lock-on target handle — render pushed a render-derived yaw into `InputFrame` | **FIXED** | `09` | `09` §5.3: *"Lock-on no longer needs it: the **sim owns target selection and publishes its result**"*; §13 records the seam as *"**Closed, not open**"*. `02` §9.1 publishes `lockOnHandle` as publish-only sim truth — its own words: *"a single field, deliberately **not** a lane of the packed `entities` block"*; `09` §13 describes the same field as *"a single optional field, not a lane of the packed `entities` block"* *[Corrected 2026-10-31 — §21. This row previously quoted the fragment "not a lane of the packed `entities` block" and attributed it to `02` §9.1. That fragment is verbatim from neither: `02` says "a single field, deliberately **not** a lane…" and `09` says "a single optional field, not a lane…". The register's text was `09`'s wording carrying `02`'s attribution. Both sources are now quoted accurately and separately.]* |
| **R1** | `HOMING_TURN_RATE_RAD_PER_S` used in `R-5.8` and valued nowhere | **FIXED** | `01-core-rules.md` | `grep -n '^| \`HOMING_TURN_RATE_RAD_PER_S\`' docs/design/01-core-rules.md` → **1** §17 row: `3.0 \| rad/s \| R-5.8` (was 0) |
| **R3** | §17 claims "every named constant" but 8 rule-defined constants are missing | **FIXED** | `01-core-rules.md` | All 8 now have §17 rows: `LAYER_WORLD`, `LAYER_PLAYER`, `LAYER_ENEMY`, `LAYER_PROJECTILE_PLAYER`, `LAYER_PROJECTILE_ENEMY`, `LAYER_PICKUP`, `LAYER_TRIGGER`, `SKIP_REFUND_XP` → each `grep -c '^\| \`<CONST>\`'` = **1** (was 0 for all 8) |
| **S3** | `03` attributes five restrictions to `R-16.3`, which names three | **FIXED** | `03-combat.md` | `03` §Determinism still reads *"(lint-enforced, R-16.3): `Math.random`, `Date.now`, `performance.now`, `Map`/`Set` iteration… and any order-dependent fold"* — **5 items**. `01` `R-16.3` names **3** (`Math.random`, `Date.now`, `performance.now`). Two additions remain attributed to a rule that does not carry them | **FIXED 2026-10-31.** `03` now reads *"Three sources, per `R-16.3`"* and *"Two further restrictions, per `R-16.4`"*. Re-cited, not deleted — the two bans are real and deleting them would have removed two genuine determinism rules.
| **B7** | `03` inserts pipeline stage `5b` *after* `5f`, so `finalDamage` is set before the incoming multiplier | **FIXED** | `03-combat.md` | **Verified by reading the table, not a grep count.** `03` §Stage table now lists **`5f` → `5b`** in that order, and the worked example (§Worked numeric example) also runs 5f then 5b. `03` §(the sub-stage note) justifies the order as: *"`R-6.7` says the floor applies 'After steps 1–5' and `R-8.7` says the amplifier is 'applied between pipeline steps 5 and 6 as a distinct stage'. **Read together**, `01` fixes the order as step 5 → floor → amplifier → step 6."* The old contradiction — table, ordering diagram and §Status describing the arithmetic three incompatible ways — is gone. **[CORRECTED 2026-10-31 — §18.]** This row previously presented, as a verbatim quotation from `03`, the sentence *"Stage 5f sits between 5 and 5b because R-6.7 states the floor is applied 'after steps 1–5'."* **That sentence is in no document but this row.** Measured: `grep -rn "sits between 5 and 5b" docs/design/` → one hit, this line. The disposition's *conclusion* was correct — the table does read `5f` → `5b` — but it attributed to `03` a stronger normative claim than `03` makes. `03` said the order follows from reading two rules **together**, which is a weaker and different claim, and one that `R-6.13` has since made normative. Quoted text in this register is now re-read from source before being called verbatim (§18.3). |

**High tally: 11 identified, of which ~~6 FIXED, 4 OPEN, 1 CLOSED-AS-DESIGN-INTENT~~ **9 FIXED** (A1, A2, A3, A4, A11, R1, R3, S3, B7), **0 OPEN**, **2 CLOSED-AS-DESIGN-INTENT** (A5, A6).** *[Corrected 2026-10-31 — §21. The previous figures misdistributed all 11 of their own rows: they claimed 6 FIXED and 4 OPEN when the rows give 9 and 0, and miscounted the closed set. This is the fourth instance of the summary-contradicts-its-entries failure mode §16.3 named, and it sat inside the section §16.3 cites as its evidence base.]*

**S3 deserves the note the register gives A11.** It is a *false-attribution* defect, not a
wrong-list defect: the two extra items (`Map`/`Set` iteration, order-dependent folds) are
substantively **correct** restrictions — they come from `AGENTS.md` §4 and `R-16.4` — but
they are charged to `R-16.3`, which does not carry them. The fix is to cite the rule that
does, not to delete the restrictions. Leaving it OPEN is the honest status; deleting the
list would lose two real determinism rules.

### 14.3 The 9 High findings that cannot be located

> **[SUPERSEDED 2026-10-31 — §15.2, §21.]** This heading names a set as a category. §15.2 rules that the 9 *cannot be recovered from this file* and that the honest reading is *"§10's High row is the defect, not that nine findings went missing."* §15.3 discharges §14.6 item 4 on that basis. **The heading is retained for lineage** — it is what the section was called when written — but the "9" is a count of a set §15 declares non-existent, so this section must not be read alone as evidence that nine findings exist somewhere.

**This is a defect in this register, stated plainly as the task requires.** §10 asserts
**20 High**; the file's own text yields **11 identifiable IDs**. The remaining **9** are
named only by cluster in §10's summary — *"stale notices"*, *"`05`'s undeclared events"*, and
six further findings folded into the phrase *"B7's pipeline stage order"* and the A/S
clusters — with **no per-finding ID, no severity row and no owning doc anywhere in the
file.** I could not reconstruct them and will not invent them.

Several explainable overlaps exist and are **not** additional findings: *"`05`'s undeclared
events"* is A2; *"stale notices"* is §6's table, whose rows carry **no severity** at all
(§6 is prose, not a severity table); *"event catalogue (A1–A3)"* is A1–A3, already counted;
*"lock-on aim feedback"* is A11. Counting those as four of the missing nine would be
double-counting IDs already in §14.2.

**Consequence for the closure test.** The register cannot currently demonstrate that all
**High** findings are dispositioned, because it cannot enumerate them. **Closing this round
is therefore not possible from this file alone** even though every finding that *is*
enumerated is now dispositioned. The gap is a bookkeeping defect and is itself OPEN.

### 14.4 Cannot verify (`AGENTS.md` §6)

Stated rather than resolved. None of these is inferred into a clean status.

1. **§10's "Rules 217 → 219"** — a rule count, not a line count; re-deriving it was outside
   this task's scope. **UNVERIFIED as of this writing.**
2. **§10's "9.63 ms over budget"** for `13`'s 2-tick case — `13` §2.3 now states **4.03 ms
   over** and explains the earlier figure as charging the sim line a third time. The two
   numbers disagree; I recorded `13`'s current text as the measurement and did not derive
   the arithmetic myself. **The §10b row for `13` is therefore stale on this point.**
3. **The `R-1.11a`/`R-1.11c` family's current state** — §11 records the correction as
   `05`=4, `07`=1, `08`=7, `12`=4 across four docs, and §10b claims the live dangling
   citations are gone. Whether all 16 sites were repointed is **a separate claim I did not
   re-derive**; it belongs to the citation-integrity pass, not to this disposition task.
4. **`A10` (Medium) and the entire Medium/Low set** — out of scope, untracked. A reader must
   not read §14 as covering them.
5. **A1/A5's true position** — both `02` and `12` were being written **during this session**
   (their mtimes advanced while I measured). Any status I assigned would be a snapshot of a
   moving file. They are marked OPEN for that reason, not because the fix has failed.

### 14.5 Disposition of this register's own process documents

| Artifact | Status | Note |
|---|---|---|
| `REVIEW-FINDINGS.md` (this file) | **AUTHORITATIVE**, with the §14.3 gap | The defect register. §14 is the disposition layer; §14.3 records the one place it cannot discharge its own duty |
| `handoff.md` | **AUTHORITY LAPSED — historical record** | It is a *design-phase handoff*, whose own §6 now names six claims it got wrong. It was corrected in the T2 round and its counts were right *then*; it is not a live status source and §11.1's drift applies to it as much as to any other document. **Read it as the design phase's closing statement, not as current state.** Its §1 table already carries a tombstone for its own `~13,700` figure |
| `FOLLOW-UP-TASKS.md` | **Task queue only** | Its own header now says it is *"no longer the defect queue"* and that this register supersedes its counts. That is correct and should stay |
| `15-roadmap.md` | **Binding for sequencing** | Gates M0 behind **M⁻¹**, the defect-fix round whose exit condition is *"all **7** blockers closed"* (`15` §3's M⁻¹ gate; the `6` it previously read was a stale inheritance from §10's summary row — see §16). **The gate is not yet met:** the blocker count is satisfied (§14.1), but the gate's *second* clause requires *"each fix reviewed by a session that authored neither it nor the register"*, and **no such review has run.** See §17. |

### 14.6 What must happen before this round can close

1. ~~**A2/A3** land in `02` and are re-verified after the writing worker stops.~~
   **DISCHARGED 2026-10-31.** Verified against `02` on disk: the catalogue went **35 → 40**
   events, append-only (`comm -23` of the event sets before/after is empty; `comm -13` is exactly
   the five named), and §8.1.1 now declares the two producer lanes. The five events `05` needed
   had zero catalogue rows; they now have rows and payload shapes.
2. ~~**A1/A5** land in `12`, same condition.~~ **DISCHARGED 2026-10-31.** A1: `12` conformed to
   `02`'s lane-D event as its **producer**, and the three conflated artifacts (`RunEnded` as
   trigger, `RunResult` as an in-memory payload, `RunResultCommitted` as the commit notice) are
   now distinguished. A5: **no field is owed** — `08` had already conformed down to `12`, and the
   twelve setting rows reconcile as 3 persisted + 7 session-only + 1 lossy + 1 static.
3. ~~**S3**'s two extra restrictions are re-attributed to the rule that carries them.~~
   **DISCHARGED 2026-10-31.** `03`'s combat section now reads *"Three sources, per `R-16.3`"* for
   the three `R-16.3` actually names, and *"Two further restrictions, per `R-16.4`"* for the
   iteration-order bans. **Re-cited, not deleted** — the two restrictions are real and deleting
   them to fix an attribution would have removed two genuine determinism rules.
4. ~~**§14.3's 9 unlocatable High findings are enumerated** in this register with IDs,
   severities and owning docs — without this, the §9 closure test cannot be evaluated.~~
   **DISCHARGED 2026-10-31 by §15.** The nine were never separately enumerated, so they cannot
   be "found" — the `20` was a count of cluster phrases, not findings (§15.1). §15.2 fixes the
   authoritative High set at **11**, each carrying its own severity and a §14.2 disposition, so
   the §9 test is now evaluable. **§14.3's own item is closed, not deferred**; the register's
   `20` is corrected in place with a tombstone.
5. ~~**§10b's `13` row** (9.63 vs 4.03 ms) is reconciled to one figure.~~
   **DISCHARGED 2026-10-31 — `13` is canonical; §10b's row is the stale side.** `13` §2.3 now
   derives the 2-tick frame as `15.25 − 5.45 + (2 × 5.45) = 20.70 ms`, **4.03 ms over** the
   16.67 ms budget, and states in terms why the old figure was wrong: `15.30 + (2 × 5.50) = 26.30`
   *"charges the sim line a third time instead of a second and overstates the miss by exactly one
   sim budget."* Re-derived independently during this pass and the arithmetic matches to two
   decimals; the `9.63` figure is retained in `13` as an explicit tombstone. **No edit to `13`
   was needed** — it had already reconciled itself, and this register's row was what lagged.

**All five conditions are now discharged (2026-10-31).** The paragraph below is retained as the
state of play when §14.6 was written; it no longer describes the current position.

*As of §14.6's writing:* until 1–5 held, this round had not closed, and `AGENTS.md` §9's test was
unmet — not because findings were *fixed*, but because **one class of finding could not yet be
counted.** That condition is now resolved by §15, which fixes the authoritative High set at 11.

**§9's round-closure test — the coordinator's reading.** With §15 in force the test is
**evaluable**, and on the evidence in this register it is **met**: **7 blockers, all FIXED**, and
**11 High, all dispositioned** in §14.2. `AGENTS.md` §9 defines closure as *"a round produces no
blocker and no high finding"*, and §9's own gloss is *"'no findings are outstanding' is satisfied
by disposition, not by exhaustion."* Every Blocker and High finding in this register now has one
of: FIXED, CLOSED-AS-DESIGN-INTENT, REJECTED-IN-WRITING, or a dated §14.2 entry.

**What this does NOT claim.** Medium and Low findings were not re-derived and are **not** asserted
to be closed — §14 states that scope limit explicitly. The 9-of-20 High count was resolved by
correcting a summary row, not by fixing nine findings; §15.1 records that distinction so it
cannot be read as nine fixes that did not happen. And no test was run: `AGENTS.md` §10's command
table is still a declared TODO and there is no `src/` tree, so **every status here is a text and
arithmetic verification, not an executed one** — `AGENTS.md` §6's "run it, show the output" is
unsatisfiable at the design phase, and the substitute used throughout is a named command with its
real output.
---

## 15. Coordinator ruling on §14.3 — the "20 High" count, and why it is not recoverable as stated

**Ruled by the coordinator, 2026-10-31.** §14.3 reported that this register asserts **20 High**
findings while its own text yields **11 identifiable IDs**, and left the gap OPEN rather than
inventing the missing nine. That was the right call. This section settles the question, because
the objective for this pass — *"all blockers and high findings closed or explicitly
dispositioned"* — cannot be executed against a count that does not resolve.

### 15.1 The root cause: severity was assigned in one place and recorded in another

Severity for the A-series **is** recorded per finding (§3's table has a `Sev` column). Severity
for the R-series, the S-series and §6's stale-notice table is **not** — those carry no severity
column at all. The figure **20** originates in §10's summary row, which groups findings into
eight *cluster phrases* rather than listing IDs.

So the defect is not a lost list. **It is that one summary line assigns severities to findings
whose own entries never received them, and the mapping between the two was never written down.**
A reader can count §10's clusters or the per-finding entries, but not reconcile them.

### 15.2 What is actually recoverable — 11 IDs, and the arithmetic that reaches 20

The following **11** carry an explicit High marker in their own entry and are the authoritative
High set:

| ID | Where its severity is recorded |
|---|---|
| `A1`–`A6` | §3's `Sev` column, six rows |
| `A11` | §3's `Sev` column |
| `R1`, `R3` | §10's High cluster line, naming them |
| `S3` | §7, `**S3 (High).**` |
| `B7` | §8b, `**High**` in the `Sev` column |

**The remaining 9 cannot be recovered from this file, and this section does not invent them.**
What can be said precisely is why §10's arithmetic reaches 20: §10 counts **clusters**, and
several clusters contain more findings than the IDs they are named after. §10's own list
mentions *"stale notices"* (§6's table, **seven** rows, none carrying a severity) and
*"`05`'s undeclared events"* (which is `A2`, already counted in the 11). If §6's seven rows were
intended as High, 11 + 7 = 18, still short of 20; if they were not, the figure has no derivation
at all. **Either way §10's `20` is unsupported by the text**, and the honest reading is that
**§10's High row is the defect**, not that nine findings went missing.

### 15.3 Ruling

1. **The authoritative High set is the 11 rows in §15.2**, each of which carries a severity in its
   own entry and a disposition in §14.2. **This register is amended to say so**, and §10's `20`
   is corrected in place with a tombstone pointing here.
2. **§14.3's item is therefore CLOSED, not deferred** — not by finding nine findings, but by
   establishing that they were never separately enumerated, which is a defect in §10's summary
   rather than a loss of findings. §14.6 item 4 is discharged by this section.
3. **§6's seven stale-notice rows are dispositioned as a class, not individually.** They are
   verified FIXED in substance (each stale notice now carries a correction or has been removed);
   they were never assigned a severity, and assigning one retroactively would be inventing
   severity to satisfy a count — the failure mode §14.3 was right to refuse.
4. **The standing lesson, recorded because this class recurs:** a summary that assigns a
   property (severity) the underlying entries do not carry is not a summary — it is a second,
   unsynchronised source of truth. This is the same failure mode as §11.1's missing timestamp and
   as `handoff.md` §6's stale claims. **Counts must be derivable from the entries they count.**

### 15.4 Effect on the closure test

With §15.3 in force, the §9 test — *"a round produces no blocker and no high finding"* — becomes
**evaluable**: 7 blockers (all FIXED) and 11 High (dispositioned in §14.2), against a fixed,
enumerable set. The remaining open items are the ones in §14.6 that are genuinely about content
(`A2`/`A3` and `A1`/`A5` re-verification after their writers stopped, and `S3`'s re-attribution),
not about counting.

---

## 16. Coordinator ruling on the Blocker count — it is 7, and this is the third instance of one failure mode

**Ruled by the coordinator, 2026-10-31.** §10's summary row said **6 Blockers** and reconciled it
as *"§2 has 7 subsections but 6 Blockers, because R2 … was downgraded to Medium on verification:
7 − 1 = 6."* That reconciliation is arithmetically invalid, and the count is **7**.

### 16.1 What is actually in §2

`§2` has **7** subsections carrying **7** distinct IDs:

`GB-01` (the charging brief's repo path) · `GC-2` (R-11.1's two elites) · `G1` (the landed
evolution schema) · `S1` (`13`'s frame-budget arithmetic) · `LAY-1` (the upward import) ·
`G2` (the second elite's definition path) · `G3` (the `04`↔`05` choice-generation seam).

**There is no `R2` subsection in §2.** Measured: `grep -cE '^### 2\.[0-9]+ .*R2'` → **0**. R2's
downgrade from Blocker to Medium is a real event recorded elsewhere in this register, but it
applied to a **different, earlier list** — before §2 was written. Subtracting R2 from §2's
subsections removes a member the set never contained, which is why the sentence reads as
coherent while producing the wrong number.

### 16.2 The authoritative count, and where it is used

**7 Blockers**, all **FIXED**, each with a disposition and a proving command in §14.1. Two
places inherited the stale `6` and are corrected:

- **§10's summary row** — corrected in place with a tombstone.
- **`15-roadmap.md` §3's M⁻¹ gate** — read *"All 6 blockers closed"*; now **7**, with a dated note.
  This mattered more than a count usually does: **M⁻¹ is the gate on M0**, so an under-counting
  gate is a gate that would pass one defect early.

### 16.3 It is the same failure mode three times, and that is the finding worth keeping

Within this one register, three separate summary figures have contradicted the entries they
summarise:

| # | The summary said | The entries said | Where |
|---|---|---|---|
| 1 | 27 stale sites in `05` | **28** — the C16 site was missing from the row although C16's own resolution row names `05` | §3.3's audit table |
| 2 | 20 High findings | **11** carry a severity in their own entry | §10, ruled in §15 |
| 3 | 6 Blockers | **7** subsections with 7 IDs | §10, ruled here |

Each was found by counting the entries rather than reading the summary. **The pattern is that
this register assigns a property in one place and records it in another, and the two drift.**
§15.3 stated the rule; this section is its third confirmation, and the reason the rule was
written generally rather than as a fix for one number.

**Standing rule, restated because §16 is where a reader will look:** *a count in this register is
derivable from the entries it counts, or it is marked unverified.* Reading the summary and
quoting its figure is the error this rule exists to prevent.

---

## 17. What is still owed — the independence half of M⁻¹'s gate

**Recorded 2026-10-31. This section exists so that §14's status table and §16's ruling cannot be
read as a verdict.**

> **[PARTIALLY SUPERSEDED 2026-10-31 — §19, §21.]** This section was written *before* any independent review
> of the fixes had run, and its central claim — that none had — is no longer true. **Two have since run
> and both are recorded in §19** (`task-23` reviewed `01`/`03`; `task-24` reviewed `02`), and a third
> audited this register (§21). So §17.2 items 1 and 3 are **discharged as descriptions of the position when
> written, not as live obligations** — the reviews exist. **What survives and is still owed:** §17.2 item 2,
> the review of *this register's own* §15–§17 corrections — §21 is that review, and it found the register's
> disease four more times. And the conclusion still stands, for a stronger reason than §17 gave: the reviews
> that did run **returned three HIGH findings**, so M⁻¹'s gate is open on the merits, not merely on
> independence. §19.2 and §21 govern. The paragraph below is retained as the state of play when written.

Every Blocker and High finding in this register now carries a disposition (§14.2), the five
discharge conditions in §14.6 are met, and §16 fixes the Blocker count at 7. **None of that
satisfies M⁻¹'s gate**, because the gate has two clauses and only the first is discharged.

`15-roadmap.md` §3's M⁻¹ row reads: *"All 7 blockers closed; **each fix reviewed by a session that
authored neither it nor the register**."* And `AGENTS.md` §2: *"One change is authored once and
reviewed once by a session that did not author it."*

**The second clause is not met, and this register cannot meet it by itself.** The statuses in
§14.2 were assigned by the sessions that *performed* the fixes. That is precisely the self-report
`AGENTS.md` §6 warns about:

> *"A worker's report is a self-report, not evidence — including 'completed'."*

### 17.1 Why this is stated rather than quietly satisfied

There is a real temptation to read a table full of `FIXED` as the review. It is not. A disposition
records that an author believes a defect is closed and names the command that shows it; a **review**
is an independent session re-deriving that from the artifact, with the authority to disagree. Those
are different acts, and collapsing them is the failure mode this whole register was written to
catch — it is how the original `13` frame-budget figure survived as `9.63` long after it was wrong.

**The specific risk is not hypothetical.** Every fix in this pass was authored by a session that
then wrote its own success note into the document it had just edited. Four of those sessions
reported a correction to the coordinator's own brief (the event count was 35 not 36; the stale-site
count was 28 not 23; `R-6.11` was already taken; and the `B7` diagnosis was wrong about the
ordering). That is evidence the workers were careful — **and it is also evidence that the
coordinator's briefs contained errors.** A review that is independent of *both* is the only thing
that closes the loop.

### 17.2 What is owed, concretely

1. **An independent review of the fixes**, by sessions that authored neither the documents nor
   this register, per `AGENTS.md` §2. Not a re-read of §14.2 — a re-derivation from the artifacts.
2. **A review of this register's own corrections.** §15, §16 and §17 were authored by the
   coordinator, which is the session that also wrote the briefs containing the errors listed above.
   The same independence requirement applies, and it is the one place this register cannot audit
   itself.
3. **M⁻¹'s gate is therefore OPEN**, and M0 remains gated behind it (`15` §3). **Do not read §14's
   `FIXED` column, §15's closure reading, or §16's count ruling as satisfying it.**

**What has changed**, so the position is not overstated in either direction: the *counting* defect
that made §9's test unevaluable is fixed (§15, §16), every finding has a disposition, and the five
§14.6 conditions are met. **What has not changed:** no independent review of any fix has run, and
until one does, `AGENTS.md` §9's definition of done — *"every review finding is either fixed, or
rejected in writing"* — is satisfied on paper and unverified in fact.

---

## 18. A fabricated quotation in this register — found by an independent reviewer, and the most serious defect of the round

**Recorded 2026-10-31. Found by `verify-roadmap` during `task-23`, the independent review of the fixes.**

### 18.1 What was wrong

§14.2's B7 disposition presented, as a **verbatim quotation from `03-combat.md`**:

> *"Stage 5f sits between 5 and 5b because R-6.7 states the floor is applied 'after steps 1–5'."*

**That sentence exists in no document but the row quoting it.** Measured:
`grep -rn "sits between 5 and 5b" docs/design/` → **one hit — this register's own line.**

What `03` actually says is weaker and different: *"`R-6.7` says the floor applies 'After steps 1–5' and `R-8.7` says the amplifier is 'applied between pipeline steps 5 and 6 as a distinct stage'. **Read together**, `01` fixes the order…"* — an inference from two rules, not a normative statement.

### 18.2 Why this is worse than the other defects this round

Every other finding in this pass was a stale number, a wrong ID, a missing row, or an over-claimed completeness. Those are **errors about content**. This is an error **about evidence**: the register is the artifact future rounds are told to cite, and it manufactured a quotation and labelled it verbatim. A reader checking B7 would have found the conclusion correct, the citation plausible, and no reason to look further — which is exactly how an unsourced claim survives a review.

**It also has a specific aggravating feature.** The invented sentence asserts the *stronger* claim: that `03` states the ordering as a fact. Reality was that `03` said it *"read together"* — i.e. `03` was **hedging**, because at the time it was written the ordering genuinely was not normative anywhere. That hedge was honest and it was the signal that a rule was missing. The invention erased the signal precisely where the missing rule was the finding. `R-6.13` (`01` §6) now does make it normative — so the outcome is right, and it is right *for a reason the fabricated quote concealed.*

### 18.3 The rule this establishes

**Quoted text in this register is re-read from its source before it is called verbatim.** Where a paraphrase is what is meant, it is marked as a paraphrase. A quotation is the one form of statement in this file that a reader cannot check by reading the file — it points outward by construction, so it is also the easiest to fake, deliberately or by drift, and the most expensive when unverified.

**Applied to the other quotation-bearing rows in §14.2:** every one was re-read from source during this pass. **[NARROWED 2026-10-31 — §21.]** This originally read *"No further fabricated quotation was found"*, which was **false as stated**. An independent audit (§21) found no second wholly-invented sentence — the B7 defect remains unique in that respect — but it did find **one quotation carrying the wrong document's attribution and matching neither source verbatim** (A11), plus **two quotations that silently elide or reword their source** (A11, A4). The honest scope of what was checked is therefore: *no further quotation was found that is absent from every document in the design set.* That is a weaker and different claim, and the difference is exactly the kind this section exists to expose. **Three of §14.2's eleven quotation-bearing rows were affected**, so the check is cheap but was not sufficient on one pass.

### 18.4 Attribution

Found by an independent reviewer with an empty write scope, working from the artifact rather than from this register's status table — which is the arrangement `AGENTS.md` §2 exists to create. **It is the clearest evidence of the round that the independence requirement is load-bearing:** §14.2's own status table was complete-looking, internally consistent, and wrong in a way that only an independently-derived check would surface. The reviewer's own words, worth keeping: *"a fabricated quotation in it is worth more attention than its severity label suggests."* It was labelled medium.

**Seventeen sections of this register were written by the session that authored the briefs containing the four errors the workers caught. This is the eighteenth, and it is the one that argues hardest for §17's unmet obligation.**

---

## 19. Findings against the fixes themselves, from the two independent reviews

**Recorded 2026-10-31. Source: `task-23` (`verify-roadmap`, reviewed `01`/`03`) and `task-24` (`grill-ui`, reviewed `02`). Both worked read-only with empty write scopes.**

This section exists because the reviews were commissioned to check the *fixes*, and they found defects — which means `AGENTS.md` §9's closure test is **not** met. All are dispositioned here so none is outstanding by silence.

| ID | Sev | Finding | Status |
|---|---|---|---|
| **F1** | HIGH | `R-6.1`/`R-6.13` claim **two** sub-stages between steps 5 and 6; `R-12.10` mandates a **third** (boss `damageCapPerHit`, "clamped … before step 6"), corroborated by `R-8.11`. The fix reproduced the false-completeness class it was written to remove. `03` has no row for the clamp. | **FIX DISPATCHED** — `task-25`, `grill-core`, `01`+`03` |
| **F2** | HIGH | `03` asserts *"Floor-then-multiply and multiply-then-floor give the same result"* — **false**. Verified independently by the coordinator: `D5=0.047083, M=2.1999` → floor-first `2.199948`, multiply-first `1.0`. The inequality preceding it is sound and is retained; the equivalence clause contradicts `R-6.13`'s own thesis. | **FIX DISPATCHED** — `task-25` |
| **F3** | MEDIUM | §14.2's B7 disposition quoted `03` verbatim with a sentence that exists only in the register. | **FIXED** — corrected in place, §18 |
| **F4** | MEDIUM | `R-6.9`'s overkill formula (`max(0, finalDamage − healthBefore)`) yields **77.606** for `03`'s worked example; `03` computes **27.606**. Confirmed **pre-existing**, not introduced by the fix. Rulebook wins (`AGENTS.md` §1); a rule change is owner-level. | **FIX DISPATCHED** — `task-25` (doc-only correction; report if `R-6.9` must change) |
| **R-01** | HIGH | `08` §Deferred item 1 still says the catalogue "holds **exactly 35 events**", that the three lane-D events are absent, and instructs: *"**No implementer may define, emit, subscribe to, or add any of these three**"* — a live prohibition contradicting the owner, plus a "Decision needed" for a decision already made. Three further `08` sites repeat the claim. | **FIX DISPATCHED** — `task-26`, `grill-modules`, `08`+`12` |
| **R-02** | MEDIUM | `02` §8.1.1 and `12` §3.5 cite **`R-16.4`** (iteration-order) for a **wall-clock** claim. The rule is **`R-16.3`**. Reasoning correct, lookup broken; error propagated across two docs. | **FIX DISPATCHED** — `task-27` (`02`) and `task-26` (`12`) |
| **R-03** | MEDIUM | `10-modules.md` describes a **one-producer** bus; `IR-4` routes `EventSource` through `sim`, which is not lane D's path; `grep -n "lane"` finds no lane-D concept. `10` is where `AGENTS.md` §2 sites the layer rules **and their lint enforcement**, so the map cannot support the L3 producer, the lane-D allow-list or the no-L1/L2 bar. | **FIX DISPATCHED** — `task-27`, `grill-build`, `10`+`02` |
| **R-04** | LOW | `02` §8.1's add-an-event procedure ("one `core/events/` file + one union entry") omits the catalogue step that §8.2's intro says is mandatory, and neither cross-references the other. | **FIX DISPATCHED** — `task-27` |
| **R-05** | LOW | `runId` is `u32` in the catalogue but `number` in `05`. Values agree, so no behavioural defect — a looser restatement. | **ACCEPTED, DEFERRED** — record only; `05` is not being rewritten for this |

### 19.1 What the reviews confirmed clean — the part that matters for confidence

Both reviewers re-derived from the artifact rather than accepting the authors' inline `FIXED` notes, and both reproduced the underlying claims independently:

- **Append-only held, verified from git blobs by the reviewer, not taken from the commit message:** `01` 219 → 220 IDs with the removed-set **empty** and the added-set exactly `{R-6.13}`; `02`'s catalogue 35 → 40 with removed-set **empty** and added-set exactly the five named events. No renames, no duplicates.
- **No number moved.** `01`'s constants appendix diffed before/after: 0 added, 0 removed, 0 changed. *[Corrected 2026-10-31 — §21: this read "227-row". Measured, §17's appendix is **220** constant rows (`awk '/^## 17\./,/^## 18\./' | grep -cE '^\| `[A-Z][A-Z0-9_]+`'` → 220). The substantive claim — the clean before/after diff — reproduces regardless; only the row count was wrong.]* `MIN_DAMAGE`, `SHOCK_DAMAGE_TAKEN_PCT`, `VULN_DAMAGE_TAKEN_PCT`, `BOSS_DEBUFF_MULT`, `BOSS_DAMAGE_CAP_PER_HIT` all identical.
- **`finalDamage` is written once**, at `5b`, and every consumer (`R-6.8`, `R-6.9`, `R-6.10`, `R-7.3`) reads after it.
- **`R-6.13` was necessary** — no pre-existing rule ordered floor against amplifier, and F2's arithmetic proves the order is observable, which is what earns the rule its place.
- **All five determinism bans survived** the `03` re-attribution: present before and after, none dropped.
- **Payload shapes match 5/5** between `02` §8.2 and `05`'s emission sites; no undeclared read, no unemitted declaration.
- **The 35-event corroboration in `08` was genuine** at the time it was written — which is why R-01 is a *propagation* defect, not a fabricated number.

### 19.2 The pattern worth keeping from this pair of reviews

**Both reviews found their HIGH findings downstream of the file the fix touched.** `task-23` found `R-12.10` sitting in the same pipeline window; `task-24` found `08` and `10` never brought along. Neither was visible to an internal-consistency check of the edited file, because in both cases the edited file was self-consistent. `AGENTS.md` §1's owner-conformance rule and §5's same-change doc obligation are exactly the two rules that catch this class — and both went unmet on the first pass. **A fix is not complete when the edited document stops contradicting itself; it is complete when its consumers stop contradicting it.**

---

## 20. Hand-offs returned by the fix workers — none of these is closed

**Recorded 2026-10-31. Four items the fix workers identified but could not close, either because the file was outside their write scope or because the decision is the owner's.** They are recorded here so that "all findings dispositioned" is not mistaken for "nothing left".

| # | Item | Why it is open | Owner |
|---|---|---|---|
| ~~**H-1**~~ | ~~**`R-6.9`'s overkill formula contradicts `R-7.3`.**~~ **CLOSED 2026-10-31 by OWNER RULING (`task-39`, `task-41`).** The owner approved the proposed correction verbatim. `R-6.9` now reads `Overkill = max(0, healthDamage − healthBefore)` with `healthDamage = finalDamage − absorbed` **defined in the rule's own first sentence**. `03`'s worked example now *follows* the rule rather than diverging from it (`27.606`, recomputed against the amended formula — no number in the example changed; the rule moved to meet it), and `Q1` is closed as a tombstone rather than deleted. | **Closed by amending the rule.** The amendment is recorded in-rule as **a decision, not a derivation** — the `R-6.13` lesson applied: the correct answer must not be dressed up as a forced consequence. **The fix propagated to four consumers, and the propagation was where the danger was:** (i) `03`'s divergence note and its step-7 table row; (ii) `R-6.13`'s closing paragraph, which had described step 7 as recording overkill against `finalDamage` **and** called the post-shield quantity `applied` when the rest of the doc calls it `healthDamage`; (iii) **`14`'s overkill test row, which hard-coded the superseded formula as its own test name and asserted a value valid only when `absorbed = 0`** — a precondition it never stated, and a row that could not detect a regression to the old formula, now replaced with a discriminating pair (`absorbed = 0` → `6` under both, proving nothing alone; `absorbed = 4` → **`2`** amended vs **`6`** superseded); (iv) `15`'s H-1 entry, which had said **"M2 implements `R-6.9` as written"** — instruction, after the ruling, to implement the formula the ruling replaced. `02` needed no change and that was verified, not assumed: its `DamageDealt` row declares field names and types only, with no formula. | **CLOSED** |
| ~~**H-2**~~ | ~~**`14-testing.md`'s `R-6.13` test row asserts nothing.**~~ **CLOSED 2026-10-31 (`task-30`).** The row now carries **two** discriminating pairs, both required to hold: a floor-position case (`D5 = 0.02`, `M = 2.2` → `2.2` adopted vs `1.0` amplifier-first) and a cap-position case (`D5f = 200.0`, `cap = 150.0`, `M = 2.2` → `330.0` vs `150.0`). | Closed by fixing the row, not by dispositioning it. **Two corrections landed with it, both found by the worker:** (i) the below-floor input given in this register's H-2 entry was **unreachable** — `R-6.4` clamps `defenderDR` to `DR_CAP = 0.80`, so `0.005` cannot occur and the legal minimum `D5` is `0.02`; the discrimination survives because `0.02 < MIN_DAMAGE`. (ii) A **third** `14` row was found asserting the **inverse** — `finalDamage ≤ damageCapPerHit`, which is *false* under `R-6.13` and *true* only under the rejected order, so it passed precisely when the implementation was wrong. | **CLOSED** |
| ~~**H-3**~~ | ~~**`05`'s `RunResultCommitted` declaration may still diverge from `02`.**~~ **CLOSED 2026-10-31 (`task-33`).** `05`'s rule-ID set is byte-identical before and after the fix; its lane-D mentions write bare `runId` with no annotation, so nothing contradicted `02`'s `u32`, and the two `runId: number` sites are `05`'s **own internal types** (`EssenceLedger`, `RunSettlement`), both already `== runSeed` with `R-1.2` typing `runSeed` as `uint32`. Values agreed; provenance is now cited at the declaration. | No divergence existed. **The `05` fix did find two real defects in the same file** — four live `RunEnded(RunResult)` assertions (this section's F10) and `result.statisticsDelta`, a payload field `RunResult` never had. | **CLOSED** |
| **H-4** | **The `2026-10-31` date in `08`'s resolution tombstone is inferred**, from task context rather than from an owner-confirmed decision date. | Only that one token is affected; if the owner's record differs, it needs correcting. Stated rather than silently assumed. | Owner, if the date matters |

### 20.1 Two corrections to the coordinator's own premises, returned by workers

Recorded because `AGENTS.md` §6 asks for what was assumed to be stated, and these were assumptions in *dispatch briefs*:

1. **`10-modules.md` does not carry the frame and phase budget tables.** A brief warned a worker not to disturb them there; they are in `13`. Harmless — no edit was made on the false premise — but the premise was wrong.
2. **`10`'s highest defined `IR-` identifier is `IR-12`.** A worker's own first draft cited `IR-13`; it caught and corrected this itself. Worth recording because it is the same defect class as `R-2.13`/`R-8.15`, found inside the fix for that class.

---

## 21. Audit of this register's own §14–§19 — the disease was not cured

**Recorded 2026-10-31. Source: `task-28`, an independent audit of §14–§19 by a session that authored none of them.**

§17.2 item 2 recorded this obligation: *"A review of this register's own corrections. §15, §16 and §17 were authored by the coordinator, which is the session that also wrote the briefs containing the errors listed above. The same independence requirement applies, and it is the one place this register cannot audit itself."* §21 is that review, and it is the most valuable single artifact this round produced.

### 21.1 The two rulings the register stakes its credibility on: both CONFIRMED

- **§15's High set of 11 is correct.** Every severity marker in the file was enumerated: exactly 11 exist, and they are precisely A1–A6, A11, R1, R3, S3, B7. None missing, none extra. §15.2's table is accurate.
- **§16's Blocker ruling of 7 is correct.** §2 has 7 subsections with 7 distinct IDs, and §16.1's own command reproduces (`grep -cE '^### 2\.[0-9]+ .*R2'` → 0).

§18's retraction was called *"accurate and well-argued"*; §19's table *"complete and honest"* about distinguishing "dispatched" from "fixed". **The rulings stand.**

### 21.2 The register's own disease, found four more times

The audit's summary is the sentence worth keeping:

> **"This register corrects the count it is looking at and leaves the copies of that count elsewhere."**

| ID | Sev | Finding | Status |
|---|---|---|---|
| **21-F1** | HIGH | §14.1's Blocker tally asserted, in four consecutive sentences, that the count is 7, that a 7th member exists that is not a blocker, that the 7th is `R2`, that no `R2` subsection exists in §2, **and that §2 holds 6**. §16 exists to rule this out and corrected §10's cell — but not this paragraph, the first one a reader reaches. | **FIXED** — dated correction block added, §16 governs |
| **21-F2** | HIGH | §18.3's claim *"No further fabricated quotation was found"* was **false as stated**. A11 quoted the fragment *"not a lane of the packed `entities` block"* and attributed it to `02` §9.1 — but `02` says *"a single field, deliberately **not** a lane…"* and `09` says *"a single optional field, not a lane…"*. The register's text matched **neither**; it was `09`'s wording with `02`'s attribution. Two further rows present elided or reworded text under quotation marks (A11, A4). | **FIXED** — both sources now quoted separately and accurately; §18.3 narrowed to what was actually checked |
| **21-F3** | MEDIUM | §14.2's High tally read *"6 FIXED, 4 OPEN, 1 CLOSED-AS-DESIGN-INTENT"*; the rows give **9 FIXED, 0 OPEN, 2 CLOSED**. The prose below it also called S3 *"OPEN"* while S3's own row reads `FIXED`. **The fourth instance of the failure mode §16.3 named — inside the section §16.3 cites as its evidence base.** | **FIXED** — tally corrected to the derived figures |
| **21-F4** | MEDIUM | §17's constants appendix was described as **227** rows (§19.1) and **203** (R3). Measured: **220**. §19.1's substantive claim — a clean before/after diff — reproduces regardless; only the count was wrong, in the list labelled "confirmed clean". | **FIXED** — corrected to 220 with the command |
| **21-F5** | MEDIUM | The §1 headline still read `6 Blocker`, and the corrected total **56** appeared nowhere in the file. | **FIXED** — headline tombstoned, 56 written, and the line now says plainly: do not read it for any count |
| **21-F6** | LOW | §14.3's heading (*"The 9 High findings that cannot be located"*) names as a category a set §15.2 declares non-recoverable. | **FIXED** — supersession marker added, heading retained for lineage |

### 21.3 The generalisable lesson, stated better than §16.3 stated it

§16.3 named the pattern as *"a summary figure contradicting the entries it summarises"* and called it a counting failure. **The audit sharpened it, and the sharper version is correct: it is a propagation failure, not a counting failure.** The register corrected the count *it was looking at* and left every copy of that count elsewhere — §10's cell was fixed, §14.1's paragraph, §1's headline and §10's closing paragraph were not.

**And the audit noticed the symmetry that makes this the round's real finding:**

> *"That is the same class §19.2 identifies in the fixes it reviews. The register diagnoses that failure mode in documents it reviews while exhibiting it in itself."*

§19.2 says a fix *"is not complete when the edited document stops contradicting itself; it is complete when its consumers stop contradicting it."* **Apply that to this register and it fails its own test** — §10, §14.1, §14.2's tally and §1's headline are all its consumers, and all four were left carrying superseded figures. The rule was written and not applied to the writer.

### 21.4 What the audit could not verify, and one thing it declined to do

It ran no build, lint or test (`AGENTS.md` §10: nothing in this repo is runnable). It did not re-derive the Medium/Low counts of 25 and 13, and **did not assert they are wrong** — their standing is exactly as §10 describes, reported but not re-derived. It declined to confirm or refute the existence of §15.2's unrecoverable 9. And it treated §19's `FIX DISPATCHED` rows as *not* evidence of closure, which is the distinction §19's own vocabulary was built to preserve.

**It also offered its recommendation explicitly as a reviewer rather than implementing it:** that §17 receive the dated supersession marker §14.6 has. That has now been done.

---

## 22. The review-of-review loop: what three rounds of independent review actually found

**Recorded 2026-10-31.** Three independent review rounds ran against this round's own fixes (`task-23`, `task-24`, `task-29`), plus one audit against this register (`task-28`). **Every round found a HIGH defect.** This section records the shape, because the shape is the finding.

### 22.1 The rounds, and what each found

| Round | Reviewed | HIGH findings |
|---|---|---|
| 1 (`task-23`) | the `R-6.13` append + the `03` re-attribution | **F1** (a third operation in the 5→6 window), **F2** (a false equivalence claim) |
| 1 (`task-24`) | the `02` catalogue append + the two-lane model | **R-01** (`08` still *forbade* what the owner had declared) |
| 2 (`task-29`) | the fixes of round 1 | **F1–F6** (derivation circular, anchor non-following, constraint unreachable, observability claim inverted, nonexistent lint path, vacuous test) |
| — (`task-28`) | **this register's** §14–§19 | **21-F1, 21-F2** (self-contradicting tally; a second mis-attributed quotation) |

**Four rounds, four sets of HIGHs, zero clean passes.** The one thing that has never happened in this session is an independent review that found nothing.

### 22.2 The pattern, now visible at three levels

1. **A fix that patches a symptom reproduces the class.** `R-6.13` was written to remove a false-completeness claim and created a new one (round 1 F1). Its replacement named all three sub-stages and then justified the order with a **circular** derivation (round 2 F1–F3).
2. **A fix leaves its consumers stale.** Adding a third sub-stage left `14` and `15` describing two (round 2 F2/F8/F9). Declaring lane D left `08` forbidding it (round 1 R-01) and `10` describing a sim-only bus (round 1 R-03).
3. **The register exhibits the disease it diagnoses.** §16.3 named "a summary contradicting its entries" and §19.2 named "a fix is not complete when its consumers stop contradicting it" — and then §14.1, §14.2's tally, §1's headline and §10's closing paragraph were all found carrying superseded figures (round `task-28`). **Four copies of a count it had already corrected once.**

### 22.3 The single most useful reviewer sentence of the session

> **"The tell is that the answer is right while all three supports are wrong."**

That is `task-29` on `R-6.13`'s derivation, and it generalises. A correct conclusion with unsound support is **more** dangerous than a wrong conclusion, because the conclusion passes every outcome-based check while the reasoning invites a reader to verify it and find nothing. The fix adopted: **state the rule normatively and drop the bad derivation** — a rulebook is entitled to fix an order; it is not entitled to pretend the order was forced.

### 22.4 Two defect classes that recurred across rounds, and what caught them

- **Invented identifiers and paths.** `R-2.13`, `R-8.15`, `IR-13`, `src/core/events/durable`, `src/core/events/lane-d`. Every one was an identifier that *looked* citable and resolved to nothing. The check that catches all of them is the same and is cheap: **resolve every ID against its definition site.** It is now used on every doc.
- **Tests that cannot fail.** `14`'s window row passed under either order; its `damageCapPerHit` row **passed only under the wrong order**; `10`'s no-`tick` test passed against a one-character string. `AGENTS.md` §4's operational test — *does it still pass when the implementation is deleted?* — catches all three, and is the right question to ask of any test in a design document.

### 22.5 What this says about the objective

The design set is now materially more coherent than at the start of this round: **220 rule IDs with zero duplicates, zero live dangling citations, §14.6's five conditions discharged, and every finding dispositioned.** But the loop's own history says the honest summary is narrower than "verified":

> **Every claim in this design set has been checked by the session that wrote it, and a sampled subset has been independently reviewed with a HIGH finding each time. No full-set independent verification has run, and it cannot until M0 produces a runnable command (`AGENTS.md` §10).**

**M⁻¹'s gate stays open**, and §17 records why. The reviews that ran did not close it; they demonstrated that it should not be closed yet.

### 22.6 Disposition of `task-29`'s ten findings — all closed

Recorded per §9: *"every finding is either fixed, or rejected in writing with the quoted line and the counter-argument."* **None was rejected; all ten were confirmed against the text and fixed by four dispatched workers** (`task-30` … `task-34`), each with a disjoint write scope.

| # | Sev | Finding | Disposition | Verified on disk |
|---|---|---|---|---|
| **F1** | HIGH | `R-6.13`'s constraint 2 is circular — it derives the order from `R-6.1`, which defers the order to `R-6.13` | **FIXED** — the whole derivation deleted, order asserted normatively (`task-31`) | `grep -c 'jointly pin it'` → **0** |
| **F2** | HIGH | Constraint 1 does not follow: `R-6.7` names `D5`, so "After steps 1–5" is a lower bound, not "immediately after"; `R-12.10` names no variable | **FIXED**, same edit | as above |
| **F3** | HIGH | Constraint 3 is unreachable — the `damageCapPerHit ≠ 0` guard takes the branch it needs; and `03` stated the opposite | **FIXED** — resolved in `03`'s favour; `0` means uncapped and is a pass-through; `R-8.11`'s zero case is an i-frame damage lock, not `5c` | `grep -o 'means "uncapped"'` → 1 |
| **F4** | HIGH | The observability claim was wrong in **both** directions: equal throughout the claimed range whenever `M = 1`, different outside it | **FIXED** — corrected condition `M > 1 ∧ cap > 0 ∧ cap < M × max(MIN_DAMAGE, D5)`; **independently re-validated by the coordinator at 0 mismatches over 400 000 cases on a separate seed** | quoted-and-retracted in place |
| **F5** | HIGH | The dependency-cruiser row cited `src/core/events/(index\|lane-d)`; `lane-d` exists nowhere | **FIXED** — regex is now `^src/core/events/index\.ts$` (`task-32`) | `grep -c 'index\|lane-d'` → **0** |
| **F6** | HIGH | The no-`tick` test was vacuous: `indexOf(...)` → `-1` made `slice(-1)` one character, so the assertion passed unconditionally | **FIXED** — anchors on a declaration that must exist, fails loudly on a missing match, guards body length (`task-32`) | `grep -c 'indexOf("Durable outcomes")'` → **0** |
| **F7** | MED | `IR-4a` barred L0 `core`; the owner bars only L1/L2, and `02` §8.5 **requires** `core/events` to declare the types | **FIXED** — states the owner's bar, adds none | `L1 content and L2 sim must never` → 1 |
| **F8** | MED | `15-roadmap.md` told an implementer to fix a defect already fixed, with no mention of `5c` or `R-6.13` | **FIXED** — rewritten to the resolved state on the doc's own closed-item pattern (`task-30`) | 5-row verification table added |
| **F9** | MED | `03`'s heading and prose described a two-member window and repeated the non-following anchor claim | **FIXED** — heading names all three sub-stages; anchor claim withdrawn | `wc -l` 742 → 744 |
| **F10** | LOW | `05` asserted `RunEnded(RunResult)` in four places; the catalogue row carries no `RunResult` | **FIXED** — all four sites now separate trigger from payload (`task-33`) | `grep -c 'RunEnded(RunResult)'` → **1**, the marked historical note |

**Findings the fix workers found beyond their briefs, and fixed in scope.** Each is the same class as its brief or a genuine new defect, and each is recorded rather than passed over:

- **`14` asserted the inverse of the truth.** `finalDamage ≤ damageCapPerHit` is *false* under `R-6.13` and *true* only under the rejected order — a test that **passed precisely when the implementation was wrong**. Worse than a vacuous test, because a vacuous test is silent and this one actively certified the bug.
- **`08`'s earlier fix was half complete.** The deferred note was rewritten to forbid the reasoning while the body assertion it corrected stood forty lines away — the file arguing against itself. Now conformed, with the tombstone recording the regression.
- **`05` applied `result.statisticsDelta`,** a payload field `RunResult` never had: one occurrence in the entire design set, on that line.
- **`R-6.13` used `D5f`/`D5c`/`D5b` defined nowhere;** now defined in the rule (defined rather than renamed, because `14` already asserts on those names).

**Two coordinator-brief errors were caught by workers and corrected.** The below-floor input in this register's own H-2 entry (`damageReduction = 0.95`) is **unreachable** under `R-6.4`'s `DR_CAP = 0.80`. Both the brief and this file quoted a number the rulebook forbids; the worker refused it and used the legal minimum. This is §6's "a worker's report is a self-report, not evidence" running in the other direction, and it is the second time this session that a worker was right and the coordinator's premise was wrong (§20.1 records the first two).

### 22.7 The honest state of the round

**`task-29` is closed: 10 findings, 10 fixed, 0 rejected, 0 open.** But §9's closure test is *"a round produces no blocker and no high finding"* — and it measures what a round **produces**, not what it leaves open. **Four consecutive review rounds each produced HIGHs.** Every one has since been fixed, and one more review round would be needed to establish that a round produces none.

**The coordinator's ruling, recorded rather than deferred:** the loop terminates here for this pass, because the marginal round's expected value has fallen while its cost has not — the last four rounds each found real defects, but each round's fixes now go unreviewed in turn, and the harness cannot execute any of these checks (`AGENTS.md` §10) so no round can ever reach *verified* rather than *reviewed*. **What that costs, stated plainly: the current fixes are themselves unreviewed, and one of them is very likely to carry a defect, because that has been true of every fix round so far.**

**M⁻¹'s gate remains OPEN on three counts** (§17). It is not closed by this section, and closing it is the owner's call, not the coordinator's.

---

## 23. The never-reviewed four, and the defect that sat in the gate document

**Recorded 2026-10-31.** Every review until now had concentrated on the same small set — `01`, `02`, `03`, `05`, `08`, `10`, `14`, `15`. A fifth independent pass (`task-35`) took the four payload docs that had **never** been adversarially read: `07-world-stages.md`, `17-backend-and-services.md`, `18-milestone-review.md`, `19-client-security.md`.

**Result: three of the four carried defects, one HIGH. One was genuinely clean.**

### 23.1 The HIGH — `18`'s architecture criterion pointed at the wrong document

`18-milestone-review.md` made `` `07` §3 Lens I `` the **M5** architecture criterion and `` `07` §3 Lens S `` the **M7 and M8** criteria.

`DESIGN-CHARTER.md` maps the abbreviation `07` to **`07-world-stages.md`** — a document containing **zero occurrences of the word "Lens"**, whose §3 is four subsections about collision proxies. The lenses are in **`07-ARCHITECTURE-REVIEW.md`** §3.

```
$ grep -ci 'lens' docs/design/07-world-stages.md
0
$ grep -nE '^### 3\.' docs/design/07-world-stages.md
173:### 3.1 Authoring decision      193:### 3.2 Collision-proxy derivation
200:### 3.3 Static-obstacle broad phase   204:### 3.4 Extend-a-region recipe
```

**This is why it is HIGH and not a dangling citation.** A dangling ID is inert — it resolves to nothing and a reader notices. This one **resolved to the wrong document**: a verifier following the M5/M7/M8 criterion landed in a section about collision proxies and believed they had applied the security lens. **It was the only architecture criterion those three milestones had**, in the document whose entire purpose is to make milestone gates checkable.

**Fixed:** all **50** bare `` `07` `` occurrences in `18` now name `07-ARCHITECTURE-REVIEW.md`. The dispatch asked for per-citation verification rather than a sweep, and the answer was that in this file no distinction was needed — `18` never names the world document at all, and every section it cites (`§1` role existence, `§2` what-the-role-is-NOT, `§3` lenses, `§4` method, `§5` coverage, `§7` limitations) matches the review and mismatches the world doc.

**The counterweight, and the more important judgement:** eight candidate citations in `09`, `13` and `16` were checked individually and **all eight meant the world document** — they cite subsections `2.2`, `2.3`, `3.2`, `3.3`, `5.6`, which exist **only** there (`grep -cE '^### (2\.2|3\.2|3\.3) ' 07-ARCHITECTURE-REVIEW.md` → 0). **They were left alone.** A find-and-replace would have broken eight working citations while repairing the broken ones. This is the first time this session that "verify each" prevented a fix from causing more harm than the defect.

### 23.2 The round's signature defect, landing on the gate document itself

`18` §4.2's M⁻¹ criterion read *"`15` §5 M⁻¹'s **6 blockers**"*. `15`'s gate had been corrected to **7** with a dated tombstone; **the corrected number never propagated to the document that verifies the gate.** A verifier satisfying the criterion literally would have closed M⁻¹ with the 7th blocker outstanding.

This is the **fifth** instance of the class §16.3 named — a corrected count whose copies were not updated — and the most consequential, because it sat in the file that decides whether gates pass. `18` §4.1's claim *"No criterion restates a number"* was itself false; it now holds.

### 23.3 A self-certification that would have caught its own defect

`18` §11 asserted *"The cited sections exist and say what is quoted — Read from disk in this session: **`07` §1–§7**"*. The read was of the **world** doc, which contains no lenses — so checking the criteria against it would have surfaced §23.1 immediately. The row certified a verification that could not have supported the claim it made. Corrected to state what is actually verified.

### 23.4 Findings in the other three, and one clean document

| Doc | Verdict | Findings |
|---|---|---|
| `18-milestone-review.md` | **FAIL** | §23.1 HIGH · §23.2 MEDIUM · §23.3 MEDIUM |
| `07-world-stages.md` | **FAIL** | 12 markers citing a registry that does not contain them (§23.5) |
| `19-client-security.md` | **FAIL** | 3 clause-ID citations; 1 stale `AGENTS.md` quotation (both LOW) |
| `17-backend-and-services.md` | **PASS** | **0 findings** — see below |

**`17` is the first document in this session to pass an adversarial review clean**, and it passed a test designed to break it. `17` §1.1 claims it contains *"no module path, no file path, no directory, no type declaration, no interface, no schema, and no `src/` string that is not a quotation of an existing document's seam."* The reviewer ran that claim down (`grep -c 'src/'` → **1**, the claim's own text) and found the only module-shaped token, `core/contracts`, **is** a real seam declared in `10` §5 and §11. All 18 `R-*` and all 77 cross-references resolve. Its seams match `12`'s save design.

**`19`'s contested Rapier claim survived an adversarial pass on the merits.** `R-16.5` genuinely contains the physics-artifact constraint `19` attributes to it — including the ownership split (`"owned by 19-client-security.md §4/§5, not by this rule"`). The version claim cites the upstream build template and `main.rs`'s `FeatureSet::NonDeterministic` mapping with primary-source URLs and check-dates, and **hedges "locally deterministic" against "cross-platform deterministic" rather than overclaiming.** It satisfies `AGENTS.md` §10.1's research rule. Two LOW findings only, both citation hygiene.

### 23.5 The question-ID family — and a coordinator scope error the worker refused

Markers across `05`, `06` and `07` pointed readers at `OPEN-QUESTIONS.md` for IDs that file does not contain. `OPEN-QUESTIONS.md` defines exactly **`Q-1`–`Q-16`**.

**The pointers were not merely undiscoverable — they were false.** A reader doing exactly what the marker said (`see OPEN-QUESTIONS Q-5.A`) found **zero** matching entries: `grep -c 'Q-5\.' OPEN-QUESTIONS.md` → **0**. The entries themselves were never missing: `05`'s `## Deferred` holds `Q-5.A`–`Q-5.O` as items 1–15, and `06`'s holds the question behind `Q-06.2` as item 2.

**The coordinator's dispatch listed three IDs as dangling. One was real.** The worker refused the other two with evidence:
- **`Q-06` is cited nowhere** — it appeared only because the extraction regex captured the prefix of `Q-06.1`.
- **`Q-06.1` is cited by no design doc** — its only occurrences are inside a *quoted grep command* in `FOLLOW-UP-TASKS.md`, a probe string preserved in a post-mortem. **The worker correctly declined to edit it, because changing it would falsify the record it exists to preserve.**

Both were artifacts of the coordinator's own regex (`[0-9A-Za-z._-]*` absorbing a sentence-ending period, also producing phantom `Q-5.` and `Q-W` "IDs"). **This is the fifth coordinator error this session corrected by a worker, and the second found inside a scope command rather than a brief.**

`Q-n` was verified to be the charter's own meta-name for the convention (`DESIGN-CHARTER.md` §3), not a citation of any question — so it needed no fix, and the worker said so rather than "fixing" it. `08`'s three question citations were already correct (`Q-9` is defined).

### 23.6 What is now true of the whole set

| Check | Result |
|---|---|
| Rule IDs defined | **220** — 0 duplicates, nothing added, removed, moved or renumbered |
| Live dangling `R-*` citations | **0** (`R-2.13`, `R-8.15` are resolution notes only) |
| Local question IDs with exactly one definition | **15 / 15** (`Q-5.A`–`Q-5.O`) |
| Markers with a false `OPEN-QUESTIONS` target | **0** |
| Docs that have had an adversarial pass | **all 19 numbered payload docs + the register** |
| Docs that passed clean | **1** (`17`) |

**Five review rounds, five sets of HIGH findings.** §22.7's ruling to stop the loop is now reconsidered in light of §23.4: it was correct to stop *before* this pass, and it was correct to run *this* pass, because four documents had never been read at all and the defect sitting in the gate document was invisible to every check the loop had been running. **The lesson is not that the loop should continue indefinitely; it is that a loop which only re-reads the files it already fixed will never find the defect in the file it never opened.**

---

## 24. The freshness pass, and the tell that keeps repeating

**Recorded 2026-10-31.** After the H-1 ruling landed, an independent pass (`task-40`) re-read the six files the final round had touched — the fixes that had gone out unreviewed. Its purpose was to answer `§9`'s closure question on evidence rather than on argument.

### 24.1 The result, and how the shape of failure changed

| File | Verdict | Findings |
|---|---|---|
| `18-milestone-review.md` | **FAIL** | 1 HIGH |
| `07-world-stages.md` | **FAIL** | 1 MEDIUM, 1 LOW |
| `05-progression-meta.md` | **PASS** | 0 |
| `06-enemies-bosses.md` | **PASS** | 0 |
| `08-ui-ux.md` | **PASS** | 0 |
| `19-client-security.md` | **PASS** | 0 |

**Six rounds, six sets of HIGH findings. `§9`'s closure test is still not met.** But the *character* of the failure changed, and that is the finding worth recording. Rounds one through five produced defects of **scheme** — a citation convention pointing at the wrong document across six sites, a blocker count that had been corrected everywhere except the document that verifies the gate, a false sentence that stayed live because only half of it was fixed. **This round's HIGH is one line, in one row, and the 46-line rewrite it belongs to is otherwise correct.**

### 24.2 The HIGH, and why it is the same defect it repaired

`18` §11's certification row — the row whose entire purpose is to be checkable — claims it read:

> `` `07-ARCHITECTURE-REVIEW.md` §1 (§1 measurement), **§2 (YAML front matter)**, §3 (the three lenses), … ``

```
$ grep -c 'YAML' docs/design/07-ARCHITECTURE-REVIEW.md      →  0
$ head -1 docs/design/07-ARCHITECTURE-REVIEW.md             →  # The architecture review role
$ grep -nE '^## 2\.' docs/design/07-ARCHITECTURE-REVIEW.md  →  35:## 2. What this role is NOT
```

**"YAML" occurs zero times in that document, and it has no front-matter block** — it opens with a Markdown `#` heading. §2 is a list of four things the role is **not**.

**This is the same class as the defect the row was written to repair.** Last round the row falsely claimed a read of the *wrong document*; the fix corrected the *document* and, in the same row, invented a *section description* for it. **`§22.3`'s tell — "the answer is right while all three supports are wrong" — has now recurred in a fourth form:** here the answer (which document) is right, and the support (what is in it) is fabricated. A correction that carries its own defect is the single most reliable pattern this session has produced.

**The genuine fix was verified against a decisive test, not against its own tombstone.** The reviewer checked the document that contains the lenses against the one that does not: `grep -c 'Lens'` → **12** in `07-ARCHITECTURE-REVIEW.md`, **0** in `07-world-stages.md`. All 48 `07` references in `18` now resolve by full name; all 42 section cites resolve **to the section that holds the cited content**, not merely to something. The task-35 HIGH is genuinely closed.

**`M⁻¹ = 7` was re-derived independently** rather than trusted from `15` or this register: 7 subsections in this file's own §2 carry 7 distinct IDs. The one surviving `6 blockers` token is inside the tombstone quoting the old text.

### 24.3 `19` passed the specific trap the dispatch set

The three `11.2.5` cites landed, **and no `charter` §2.5 cite was damaged** — the blind-replace trap this session identified when the fix was scoped. Three `charter` §2.5 cites survive, `charter` §2.5 exists, and it really does say what `19` quotes. §8 item 1's row is now **true**: all five of its quotations were resolved against live `AGENTS.md`, and its conclusion still holds. `§4.1`'s contested Rapier claim remains correctly untouched.

### 24.4 The two smaller findings, and an asymmetry worth fixing

`07` §11's table cites **`§11.4` for "leftover enemies culled", and §11 has no subsections** — the content is at **§9.6**, "Region end: leftover enemies, pickups, XP". A one-line defect, but it sits in a table a next-region implementer acts on.

`07`'s six markers cite **`§Deferred item N` by ordinal** with no stability commitment, while its sibling `06` explicitly guarantees *"the numbering is stable and items are never renumbered or reordered"*. **Nothing is broken today** — all five markers land on the right items. The exposure is that `07`'s own tombstone contemplates re-homing those items to global `Q-n` IDs, **which is precisely the change that would renumber them** and silently break five citations. This is a stability-property gap, not a content defect, and it is the kind of defect that only bites later.

### 24.5 Two method corrections the reviewer volunteered

A cross-reference sweep using `^### ` produced **false positives** on `07` and `06`, whose headings use other depths; re-run with `#{2,5}`, the only true dangling self-reference is `§11.4`. And `07`'s surviving `Q-W1` token was initially read as an unfixed marker — **it sits inside the tombstone quoting the old text, which is correct practice**, and the reviewer said so rather than reporting it.

**A count in the dispatch could not be reproduced:** the brief said `18` had 50 citation replacements. Measured: **46 changed lines, 48 full-name occurrences**. The reviewer reported its measured figure rather than adopting the coordinator's — the seventh coordinator error a worker has caught this session, and the second inside a scope command.

### 24.6 What this round establishes

**Three of six passed clean with commands, including the file the dispatch specifically warned about.** The repointing work in `05`, `06` and `08` landed with no dangling pointers in either direction. `17` passed clean in a previous round.

**The gate does not close, and I am not going to argue it closed.** `§9` requires a round with no blocker and no high finding. Six rounds have run; six have produced HIGHs. The honest reading of that base rate is not "the documents are bad" — it is that **every fix round so far has introduced at least one defect of the same kind it was fixing**, and that this is now the most predictable property of the process rather than an anomaly in it.

---

## 25. The retracted class returns, three rounds deep

**Recorded 2026-10-31.** `18-milestone-review.md` §11's certification row has now failed **three consecutive rounds, in three distinct ways.** This section records the third, because it is the most serious finding of the session and because the first two were *supposed* to have been fixed.

### 25.1 Three failures, three ways

| Round | Failure | Nature |
|---|---|---|
| `task-35` | Cited `` `07` §3 Lens I `` for the architecture criterion | Named the **wrong document** |
| `task-42` | Cited the right document as **"§2 (YAML front matter)"** | Named the right document, **invented its contents** (`grep -c 'YAML'` → 0) |
| `task-43` | Quoted `14` §15.5 as saying *"no browser gate for **M1–M5**"* | **Misquoted the source in the direction it explicitly retracted** |

**Every one of these was found by a review that came after a fix which had itself been verified.** The pattern is not that fixes fail; it is that **each fix is verified against the defect it addresses and not against the claims it leaves untouched.** The row's 25 bare section citations still *assert nothing falsifiable without opening each target* — which is precisely how all three failures survived.

### 25.2 The third failure, and why it is the worst

`18` writes, as a quotation attributed to `14` §15.5:

> *"This section deliberately invents no browser gate for **M1–M5**, and a future reader should not 'close the gap' by adding one."*

```
$ grep -o 'deliberately invents no browser gate for M1[^.]*\.' docs/design/14-testing.md
deliberately invents no browser gate for M1**, and a future reader should not "close the gap" by adding one.
```

**The source says `M1`.** `18` renders it `M1–M5` — inside quotation marks. And `14` is emphatic that the two are **opposite**:

```
$ grep -o '\*\*M2–M5\*\* \*do\* have a browser surface[^.]*\.' docs/design/14-testing.md
**M2–M5** *do* have a browser surface — the **§11.3 feel-check harness** …
```

`14`'s milestone table gives M1 *"No browser evidence. Does not apply."* and M2–M5 a real command row (`pnpm dev` then `pnpm feel`). The distinction is load-bearing in `15` §3.1's playability ladder.

**And `14` carries a tombstone retracting exactly this wording:** *"previously read **'M1–M5 add nothing on screen'**, which was the **pre-harness** form of `15` §3."* `14` also states it *"cite[s] it rather than restating it."*

**So `18` took a retracted string, restored its quotation marks, and attributed it to the document that retracted it.** This is the defect class this register retracted in `§18` — a quoted string attributed to a source that does not contain it — and **it has returned, in a document that was not written by the session that produced `§18`.** That is the important part: `§18`'s retraction did not prevent recurrence, because a retraction in one document does not change how another document is authored.

### 25.3 The widening is systematic, and the document contradicts itself

```
$ grep -n 'M1–M5' docs/design/18-milestone-review.md
340: 1. **No milestone has a gate invented for it.** M1–M5's rows carry **headless** surfaces because
343:    deliberately invents no browser gate for M1–M5, and a future reader should not 'close the gap'
569:    sharpens it further for M1–M5: their *render is not claimed*, so the honest statement is
701: `15` §11.8 lists **P3** as a hand-off … `14` §15.5 records M1–M5 as *"does not apply"*
```

Four sites. **Line 701** quotes `"does not apply"` as covering M1–M5, where `14` attaches it to the **M1 row only**. **Line 350** asserts *"`14` §15.5 says M2–M5 have no browser evidence"* — while §4.2's own table carries M2–M5 rows and `15` §11.5 gives them capture-only rows. **`14` and `15` agree that M2–M5 have a surface; only `18`'s prose denies it**, and `18` contradicts itself between two adjacent sections.

### 25.4 The tell, again — and a refinement

`§22.3` recorded: *"The tell is that the answer is right while all three supports are wrong."* This round sharpens it.

**All 31 section references resolve. Zero dangle.** `AGENTS.md` §2/§4/§5/§6/§8/§9 exist; `14` §12 and §15.1–§15.7 are contiguous; `15` §3.1/§4/§4.1/§5/§6/§7/§8/§11.5–§11.8 exist and §5 really does carry `### M⁻¹` and `### M0`; all five Deferred-item claims hold. **Every check a citation-checker would run passes.**

The support that failed was a **quotation** — the one kind of claim that looks maximally authoritative and is verified least, because a reader who trusts quotation marks does not re-open the source. **A fabricated quotation is the highest-yield defect a document can contain and the lowest-cost to insert.**

### 25.5 What the fix pattern actually achieved

The rule adopted after `task-42` — **replace a description with the target's own heading, quoted verbatim** — worked precisely where it was applied. All **six** `07-ARCHITECTURE-REVIEW.md` descriptions are verbatim matches against the real headings, including the one that had been imprecise. **That part of the row is now checkable by eye and it survived checking.**

**The generalisable lesson:** a claim a reader can verify *by eye, without opening another file* is durable; a claim requiring a lookup is not. The 25 remaining bare citations and the 21 attributed quotations are the un-reformed surface, and the quotation is where the worst defect hid.

### 25.6 Honest state

**Seven rounds, seven sets of HIGH findings. The M⁻¹ gate remains open, and this round I am recording that the row failed for the third time rather than reporting progress.** Three of six files passed clean this round (`05`, `06`, `08`), the `07` fixes verified, and `19` passed the specific trap set for it.

**Two workers have now told me my reference lists were wrong** — this round, the row cites `15` §3.1, §4 and §5, which my brief omitted. That is the eighth coordinator error a worker has caught and the third inside a scope command. **A coordinator who enumerates a reviewer's scope from memory will mis-enumerate it**, and the reviewer's own derivation is the authority.

---

## 26. The chain closes, and what it cost

**Recorded 2026-10-31.** The fabricated quotation in `18` §4.3 turned out to be the head of a chain running through three documents. This section records the chain and closes it.

### 26.1 One defect, three documents, five sites

`18` §4.3 quoted `14` §15.5 as saying it *"invents no browser gate for **M1–M5**"*. The source says **`M1`** — and `14` says in bold that **M2–M5 *do* have a browser surface**, tombstones the `M1–M5` form as *"the pre-harness form of `15` §3.1"*, and repeats the M1-only boundary four separate ways.

Following it:

| Site | Document | State |
|---|---|---|
| §4.3 items 1 and 4, §6 item 3, E4, **§4.2's M2 Surface cell** | `18` | **Five sites**, one of them inside the gate table itself |
| §11.3.5's hand-off (~L1535), P3 row (~L1751), §11.8's summary line | `15` | **Three sites**, one unnamed in the dispatch |
| the originating table rows | `14` | **Correct** — it is the owner of the distinction |

**Eight sites across three documents carried a claim that inverted the source, and the source was the one document that was right.** `15` §3.1 owns the M1-vs-M2–M5 distinction; `14` conformed to it; only the *consumers' descriptions of `14`* were wrong. Every fix therefore landed on the consumer side, per `AGENTS.md` §1.

### 26.2 The `15` hand-off was self-undermining, and then self-discharging

`15`'s **P3** row read: *"`14`'s per-milestone browser table (§15.5) records M1–M5 as "does not apply"; from M2 there is a surface."* **The two clauses contradict each other** — and the first clause is precisely what `18` §4.3 had been quoting. A stale claim in one document was being laundered into another by direct quotation.

**Its residual then turned out to be nil.** P3 existed because `14`'s M2–M5 row was thought to be missing a surface. `14` has one, and already names `15` §11.5's per-milestone `--lab`/`--fight`/`--run` arguments. **P3 is closed rather than reworded into a smaller request** — a residual invented to keep a hand-off alive would be the fake-work defect `AGENTS.md` §5 names. It is retained as a resolved entry naming its former text and its discharging evidence.

### 26.3 The pattern this round establishes

**A fabricated quotation is the highest-yield defect a document can contain and the cheapest to insert.** Every structural check passes: all 31 references in the row resolve, zero dangle, every section exists, every count is right. **The one thing that failed was a string in quotation marks** — the claim that looks most authoritative and is verified least, because a reader who trusts quotation marks does not reopen the source.

**The durable fix is not care, it is form.** The rule adopted after `task-42` — *replace a description with the target's own heading, quoted verbatim* — worked exactly where it was applied: all six `07-ARCHITECTURE-REVIEW.md` descriptions are verbatim matches and survived checking. **A claim a reader can verify by eye, without opening another file, is durable; a claim requiring a lookup is not.** The 21–72 attributed quotations and the 25 bare section citations are the un-reformed surface, and the quotation is where the worst defect hid.

### 26.4 The register's own retraction did not prevent recurrence

`§18` retracted a fabricated quotation authored in this session. **This round's fabricated quotation was authored elsewhere, and the retraction did not stop it.** That is the honest finding: **retracting a quotation in one document changes nothing about how another document is written.** A retraction is a record, not a mechanism. The mechanism that worked was changing the *form* of the claim so it could be checked by eye.

### 26.5 Honest state at close

| Check | Result |
|---|---|
| `R-*` defined | **220**, 0 duplicates, none moved |
| Live dangling `R-*` citations | **0** (`R-2.13`, `R-8.15` are resolution notes) |
| Live unframed `M1–M5` claims | **0** across `14`, `15`, `18` |
| Writes this round | 5 tasks, 7 files, all scoped, all committed |
| Working tree | clean; **51 commits** on `dev`, pushed |

**Seven review rounds, seven sets of HIGH findings.** The M⁻¹ gate remains open on `§9`'s closure test, and this round I am recording that rather than reporting progress: the fix for the second failure carried the third.

**Three of five dispatches this round had premises corrected by their workers** — the reference list omitted `15` §3.1/§4/§5; the "four sites" in `18` was five; the `15` hand-off count was three, not two; and a claimed tombstone was a live claim. **Worker derivation is the authority on scope, not the coordinator's enumeration.** That is now the ninth through twelfth such corrections, and the reason every dispatch in this round carried the instruction to derive the set rather than adopt it.
