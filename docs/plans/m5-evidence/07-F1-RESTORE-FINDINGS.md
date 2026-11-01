# M5 evidence 07 — F1 restore: what the fold exposed, and the register I added

**Written by:** the coordinator, 2026-11-01 08:12.
**Predecessor:** `06-RECOVERY-VERIFICATION.md`.

---

## 1. What I changed, and why each change was necessary

After restoring the F1 work I ran the suites rather than trusting the restore. Four
**independent** defects surfaced, none of which the restore summary would have shown.

| # | Defect | How it was found | Fix |
|---|---|---|---|
| 1 | 16 of 21 declared-hashed stores have no store and were skipped silently | `test:determinism` (36 failing) after the loud throw landed | `sim/hash/store-construction.ts` — the register (§2) |
| 2 | IR-8 import **cycle**: `component-stores → boss-store → boss-system → bootstrap` | `tests/architecture/layers.test.ts` | moved the shared surface to `sim/boss/boss-encounter.ts` |
| 3 | IR-8 cycle, second form: `boss-fsm → @/sim/combat` for `DEATH_DURATION_TICKS` | the same test, next iteration | moved the constant to `sim/lifecycle`, re-exported |
| 4 | NS-1 discriminator branch on `def.kind` in the hazards barrel | `tests/architecture/no-switch.test.ts` | replaced the ternary with a `kind → file` record |

### 1.1 Defect 2's real cause was a false claim in a comment

`component-stores.ts` carried this justification for importing upward into `sim/boss`:

> `// sim/boss` is a sibling L2 subtree, and `sim/combat` already imports across
> `// subtrees (sim/systems/** imports both). The dependency is one-directional —
> `// sim/boss` never imports this module — so it creates no cycle; `BossStore`
> `// itself imports only sim/boss/* and core/ecs leaves.`

**That claim is false.** `boss-fsm.ts` imported `DEATH_DURATION_TICKS` from
`@/sim/combat`, so the edge ran the other way too. The comment was a hand-written
assertion *about the import graph*, written in a file that does not own the import
graph, and **nothing checked it** — the cycle test did, one run later.

This is the named M5 pattern again (see `03-F4-ADJUDICATION.md`): a declaration that
*restates* a fact owned elsewhere drifts, and the drift is invisible until something
independent measures it. F4 restated a sibling's interface; this restated the graph.
**The lesson is not "write fewer comments" — it is that a claim about a checked
property belongs in a check, and a claim about an unchecked property is a risk.**

### 1.2 Defect 3 shows why the first fix was only half right

Moving `BossEncounter` down removed *one* edge of the cycle and revealed the next. The
cycle was not "a bad import" but **a genuine mutual dependency between two sibling
subtrees**, and it took two boundary moves to make the graph acyclic. Worth recording:
the first fix looked complete and the test said otherwise — which is the argument for
fixing cycles by measuring, not by reasoning about them.

---

## 2. The register: `sim/hash/store-construction.ts`

**Owner-approved shape.** Asked whether to (a) classify the 16 unbuilt stores
explicitly, (b) build all 16 now, or (c) revert the throw to a warning, the owner chose
**(a)**.

`STORE_STATUS` classifies every `HASH_STORE_ORDER` entry:

- **`"built"`** — the world must construct it and the fold must be able to read it. An
  absent or malformed store **throws**. This is F1's defect class closed loudly.
- **`"owed"`** — declared `=hashed` by `02` §7.4.1, not yet built, skipped
  **deliberately and visibly**, with the reason recorded in `OWED_STORES`.

`satisfies Record<StoreName, StoreStatus>` makes a newly declared `StoreName` a
**compile error** until classified, so the set cannot widen unnoticed — the same
mechanism `HASHED_FIELDS` and `WORLD_FIELD_PLACEMENT` already use.

### 2.1 This is `02` §7.4.1's own prescribed shape, not an invention

The doc's M2.5 closing note already required exactly this:

> *"The `=hashed` intent for those stores is retained, owed, and unweakened"* … *"their
> absence from the fold is a named, checked gap, asserted by
> `tests/determinism/combat-state-hash.test.ts`, so it cannot widen unnoticed."*

So the register **implements** the design's stated requirement. It does not weaken the
`=hashed` intent, and it does not amend a number — no rulebook change is needed.

### 2.2 Measured classification (not assumed)

The first cut of my register classified `Projectile` and `StatusEffects` as `"built"`,
because the world *does* construct them. The determinism suite immediately proved that
wrong: they exist but expose **no `{ slots(), get() }` pair**, so `asHashableStore`
returns `undefined`. That is precisely the mechanical reason `02` §7.4.1's M2.5 note
gives for their being owed. Corrected to `"owed"` with the note quoted in the source.

**`"built"` now means exactly four stores: `Health`, `Summon`, `Boss`** — plus, as M5
lands them, `Portal` and `HazardVolume`. The register's `"built"` list is asserted
against a real world by test, so the table cannot claim a store the world lacks.

---

## 3. Suites the restore had broken, and their state now

| Suite | Baseline | At the loss | Now |
|---|---|---|---|
| `pnpm run test:determinism` | 9 files / 53 | **8 failed / 36 failed** | **9 / 53 passing** |
| `pnpm run test` | 145 files / 1373 | — | see §4 |
| `tests/architecture/**` | passing | **2 failures** (IR-8, IR-9) + NS-1 | **11 files / 56 passing** |
| `pnpm run typecheck` | clean | 3 errors | clean |

### 3.1 Fixtures I regenerated, with the before and after recorded

The `Boss` store legitimately entering the fold changes every whole-run digest that
covers a boss. Three committed artifacts encode such digests, so all three were
**deliberately** regenerated rather than the assertions loosened:

| Artifact | Before | After |
|---|---|---|
| `tests/fixtures/replays/golden.bin` (sha256) | `22a50a04…` | `c1a05045…`; still **370 bytes** |
| `docs/evidence/M2/M2-damage-lab.json` ticks 0/60/120 | `0x1a8410bb…`, `0x76d7f6f1…`, `0xfbaaff8f…` | `0x11a7ec27…`, `0xcbd6e9be…`, `0x813ccd0b…` |
| `docs/evidence/M2/M2-status-lab.json` ticks 0/60/120 | `0x1a8410bb…`, `0x4c765ec4…`, `0xbb02890d…` | `0x11a7ec27…`, `0x2ff43bdf…`, `0xa59acc4b…` |

The golden tape was regenerated through its own documented path
(`WRITE_GOLDEN=1 pnpm exec vitest run tests/determinism/golden-tape.test.ts`), so the
format lock is re-established by the generator rather than by editing a number. The
pre-change copies are in `/tmp/m5-checkpoints/` (`golden.bin.before`, `m2-labs/`).

**Why this is a legitimate regeneration rather than a weakened test:** the vacuity
control (`14` §6) still asserts that a *mutated* tick produces a *different* hash, and
that a different seed builds a different world. Both still pass. Had I loosened the
equality assertion instead, the tape would have stopped being evidence.

### 3.2 Tests I corrected because they asserted the old defective behaviour

- `tests/determinism/combat-state-hash.test.ts` — *"removing `Health` changes the hash"*
  passed only because the fold **skipped a store it could not find**. That is F1's
  defect, asserted as a feature. It now asserts the fold **throws**, and that the
  message names the store and the register.
- the same file's *"records which M2 stores the fold hashes"* compared against a
  **hardcoded** `["Health", "Summon"]` — a second declaration site that did not know
  about `Boss` and could not distinguish a newly-built store from a silently-skipped
  one. It now compares against `STORE_STATUS` in both directions, and asserts every
  `"owed"` store carries a recorded reason.

---
## 4. RESOLVED — the two-vocabulary seam, and what it hid

*[corrected 2026-11-01 08:20, after the fix landed and the suite went green. The
original text of this section reported the baseline as RED and the fix as
outstanding; both are now false, and a stale evidence doc is itself a defect
(`AGENTS.md` §5). Kept as a correction rather than deleted, because the reasoning
that chose the fix is the part worth keeping.]*

**The defect.** `foldStore` read `HASHED_FIELDS.Boss`, which carries the
**rulebook's** four names (`02` §4.4: `phaseFsmState`, `phaseIndex`, `moveIndex`,
`telegraphPhase`). The `Boss` store's rows carry the **FSM's** names (`state`,
`phaseIndex`, `currentMoveId`, `telegraphEmitted`). The fold looked for properties
no row has and threw on the first boss it met:

```
TypeError: stateHash: store row at index 1 is missing field "phaseFsmState"
```

**The fix: shape (A).** `sim/hash/hashed-fields` now resolves manifest names to row
names through `STORE_ROW_FIELD_NAMES` (`hashedRowFieldsFor`), and `foldFieldNamesFor`
is what `foldStore` uses. The manifest keeps `02` §4.4's vocabulary — the rulebook
owns the row's semantic fields — and the translation lives in one table that is
asserted equal to `boss-system`'s existing `BOSS_DESIGN_ROW_NAMES` bridge, so it is a
*reader* of that mapping and never a second owner.

### 4.1 The fix exposed a second, larger hole in the same seam

Fixing the names was not enough, and the per-field test said so: with the fold
reading rows, **ten of the fourteen `BOSS_ROW_FIELDS` were still unfolded** —
`health`, `maxHealth`, `stateTicksLeft`, `deathTicksLeft`, `enraged`, `movePhase`,
`moveTicksLeft`, `moveTicksTotal`, `moveCooldowns`, `selectedMoves`.
`HASHED_FIELDS.Boss` names only the design's four, so `foldFieldNamesFor` returned
four, and the other ten were declared hashed, present on the row, and **hashed by
nothing**.

Every one of those ten decides a later tick — `health` gates the `R-12.3` phase
thresholds, `enraged` is `R-12.7`, the timers and the cooldown table drive the `06`
§10.2 windows. Two runs could have diverged in any of them with the replay hash
comparing equal. That is `AGENTS.md` §4's *"any value that differs between two runs
of the same seed is a defect"*, and it is F1's own defect **one level down** from the
one this milestone set out to fix.

It was invisible because the D-H1 coverage gate
(`tests/unit/sim/hash/hashed-coverage.test.ts`) derived its required-field set from
`HASHED_FIELDS` — so it asked only about the four the manifest names, and the ten it
did not name were never asked about. **The gate and the fold were answering
different questions, and the gate's question was the smaller one.** It now derives
from `foldFieldNamesFor`, the fold's own resolver, which added ten mutation cases
proving each of the ten reaches the hash.

`STORE_EXTRA_ROW_FIELDS` records the ten explicitly, and a test asserts it is exactly
`BOSS_ROW_FIELDS` minus the design-named four — so it reads that manifest rather than
restating it.

### 4.2 Final state

| Check | Result |
|---|---|
| `tests/unit/sim/hash/boss-state-hash.test.ts` | **14 / 14 passing** (was 9 failing) |
| `tests/unit/sim/hash/hashed-coverage.test.ts` | **89 / 89 passing** (was 79, +10 mutation cases) |
| `pnpm run test` | **147 files / 1439 tests passing** |
| `pnpm run test:determinism` | **9 files / 53 tests passing** |
| `pnpm run typecheck` | clean |
| `pnpm run lint` | clean (254 modules, 954 dependencies, no violations) + prettier |

**The baseline is GREEN, and the register is in place.** The one thing I would carry
forward from this section is not the fix but the shape of the failure: a gate that
derives its expectations from the *declaration* rather than from the *implementation*
will agree with the declaration — and the declaration is what was wrong.

---

## 5. Coordinator reconciliation, 2026-11-01 08:20

Recorded verbatim-in-substance because three of these change what the handoff must say.

### 5.1 The recovery commit is acked

`5298562` acknowledged. The coordinator independently re-measured and confirms
**`boss-state-hash.test.ts` 14/14, determinism 9/53, full suite 147/1439** — matching
my numbers, which were read from the same commands.

### 5.2 The collection bug was the coordinator's, and it is named

The stale worktree at `.agents/worktrees/m4-review-lead` came from **an owner review
request in the coordinator's own M4 session** — so it was an authorised artifact that
was simply never cleaned up, not a stray. The coordinator confirms the vitest
exclusion is the right fix.

This matters for the loss incident (`05-WORKTREE-LOSS-INCIDENT.md`): a **registered
git worktree inside the repo** is now an established, reproduced mechanism by which
this tree's tooling behaves unexpectedly, and it is the only concrete artifact found
that matches the incident's timing. That is still **consistent with**, not proof of,
the cause — the reflog shows `HEAD` never moved, so no `reset --hard` ran. I record
the narrowing rather than a verdict.

### 5.3 Both kickoff errors are confirmed, and the kickoff is not being edited

The coordinator confirms `SpawnSystem` appears **2** times in `registry.ts` (not 1),
and that the `git log` expectation of `a5f7f1f` predated their own docs commit
`8132e95`. Both are recorded on their side. Neither is a tree defect.

### 5.4 F1's real size — the coordinator's figure, adopted

The coordinator states **19 declared-hashed stores against 4 built**. That is the
precise figure and it supersedes my earlier "16 of 21", which mis-counted the two
explicit **No** decisions (`RenderReference`, `SpawnAnchorRef`) as hashed. Corrected
in §3 of `06-RECOVERY-VERIFICATION.md`. **The handoff carries 19 against 4.**

### 5.5 Remaining scope for closure, as the coordinator states it

`src/sim/session/**`, `src/sim/stage/**`, `tests/headless/**`, and
`docs/plans/M5-handoff.md`. This matches `10-modules.md` §3.1/§3.2's M5 rows and
`M5-COMPLETION-CONTRACT.md` §3, so no scope question is open.

---

## 6. The generator, not the instance — a fourth false hand-written assertion

`M5-KICKOFF.md` and my own §5.4 above name a pattern: **a doc that *restates* a sibling's interface instead of citing it drifts, and then manufactures phantom defects against the owner.** F4, T11 and `11` §5.8a are three instances, and T12 correctly found no fourth *restatement* in `11`.

But the pattern has a second form, and it accounts for more damage than the restatements did. Three earlier defects in this milestone were not restatements — they were **a hand-written claim about a property that something else already knew, written by someone who did not check it**:

| # | The claim | Where | What was true |
|---|---|---|---|
| 1 | *"`sim/boss` never imports this module — so it creates no cycle"* | `src/sim/combat/component-stores.ts` | It did. Two IR-8 cycles, found by the cycle test. |
| 2 | *"no unseeded-entropy or wall-clock source"* | `src/sim/world/ground.ts` doc comment | The comment **listed** `Math.random`/`Array.sort` as tokens, so IR-9 matched them. |
| 3 | a fixture asserting a store row's shape | `tests/unit/sim/hash/hashed-coverage.test.ts` | The row had 14 fields, not 4; the gate and the fold were answering different questions. |

**I have now found the fourth, and it is the same shape:**

> `src/content/bosses/types.ts:46` — *"`core/ids` is the house home for a content id brand and **already declares `EnemyDefId`, `EliteDefId`** and the rest"*

**Measured (`grep -oE 'export type [A-Za-z]+Id' src/core/ids/index.ts`):**
```
AbilityDefId   EnemyDefId   UpgradeDefId   RegionId   CreatureId
```

**`EliteDefId` is not there.** `grep -rn 'EliteDefId' src/` returns exactly one line — this comment. `grep -rn 'EliteDefId' tests/` returns **0**.

### 6.1 Why this one matters more than its size

The comment is not decoration: it is the **stated justification for a boundary decision**. The author chose to declare `BossDefId` in `content/bosses` rather than in `core/ids`, and the reason given is that `core/ids` is not in the task's write scope. That reasoning is **sound** — `AGENTS.md` §1 gives a shared artifact one owner, and the local declaration is defensible regardless of who else declares what. The conclusion is right.

The premise is wrong, and it changes what the gap is:

- **As written**, the reader believes `EliteDefId` exists and `core/ids` is a complete house for id brands that simply could not be edited this time. The implied follow-up is "move `BossDefId` into `core/ids` later."
- **As measured**, `EliteDefId` has **no declaration site anywhere in `src/`**, while `06` §6.1 declares `id: EliteDefId` and `10` §8's R11 row names `EliteModifierId` — so the design set names an id type that the implementation never publishes, the same class as `06:384`'s `baseStatOverride?: Partial<Stats>` whose `Stats` is declared in **no** design doc (both confirmed by T12, both re-measured by me).

So Deferred item 35 is the right home, and T12's framing is correct: this is an **owner decision** (`06` shape / `10` id ownership), not something `11` or a worker may settle by inventing a type.

### 6.2 The generalisation I am carrying into M6

The restatement pattern and the false-assertion pattern are the same defect wearing different clothes: **a claim about a shared artifact, written at a site that does not own it, with nothing checking it.** The restatement claims *"this is the shape"*; the false assertion claims *"that already exists"* or *"this is safe because X."*

The durable fix is not "review the comments harder." It is that **a claim which a check could settle should be a check, not a sentence.** Two of the four above already have checks (the cycle test, IR-9) and those checks found their defects — the checks were written *after* the false claim, which is why the claim survived as long as it did. The remaining two have no check at all:

- **`EliteDefId` / `Stats`** — a design-set reference to a type that does not exist. **Falsifiable in one command:** every `XId` and named type a design doc references must resolve to a declaration site. That is a candidate M6 rule.
- **A commented assertion about imports** — an import-graph claim written in prose. `depcruise` already knows the import graph; a comment asserting something about it is a claim the tool could make instead.

Both are `AGENTS.md` §3's *"a rule with no check is a rule that will be dropped silently"* — applied to **claims about** rules rather than to the rules themselves. I am recording them as M6 candidates rather than building them here: `AGENTS.md` §5 forbids implementing a later phase early, and neither is required by M5's gate.

---

## 7. Two boundary defects fixed at the boundary (2026-11-01 08:45)

Both were found by *running* checks, and both were fixed at the mechanism rather than the call site — `AGENTS.md` §3's *"fix the boundary, not the call sites."*

### 7.1 `ARENA_WALL_HEIGHT_M` had THREE declaration sites

`m5-content` reported this honestly as a known duplication and scoped it out of its own write scope, correctly. Measuring it found the count was worse than reported:

```
$ grep -rn 'export const ARENA_WALL_HEIGHT_M = ' src/
src/content/hazards/constants.ts:143:export const ARENA_WALL_HEIGHT_M = 6.0;
src/sim/combat/collision.ts:24:     export const ARENA_WALL_HEIGHT_M = 6.0;
src/sim/world/bounds.ts:40:        export const ARENA_WALL_HEIGHT_M = 6.0;
```

Three sites, one rulebook value — `AGENTS.md` §1's exact prohibition. **The third site is in `sim/world`, which shipped in this very milestone**, and I verified T1 as "41 tests passing" without checking whether it had restated a constant it could have imported. A green test count does not check §1, and I treated it as though it did.

**The comment at `sim/world/bounds.ts` was the interesting part:**

> *"The rulebook owns the value; this is its declaration in this module."*

That reasoning is inverted. **"The rulebook owns the value" is what makes a second site wrong, not what licenses one** — and `sim` (L2) imports *downward* from `content` (L1), so there was never an obstacle to importing. The comment made an unjustified copy read as a deliberate decision. That is the same defect as §6's four entries: a hand-written claim justifying a choice, with nothing checking it.

**Fix.** `content/hazards/constants.ts` keeps the single declaration (it must, because a `content` record names the value and L1 cannot import upward). `sim/combat/collision.ts` and `sim/world/bounds.ts` now **re-export** it. Verified:

```
$ grep -rn 'export const ARENA_WALL_HEIGHT_M = ' src/ | grep -v '^\S*: *\*'
src/content/hazards/constants.ts:143:export const ARENA_WALL_HEIGHT_M = 6.0;      ← exactly one
$ grep -rn 'export { ARENA_WALL_HEIGHT_M }' src/
src/sim/combat/collision.ts:34:export { ARENA_WALL_HEIGHT_M } from "@/content/hazards";
src/sim/world/bounds.ts:44:     export { ARENA_WALL_HEIGHT_M } from "@/content/hazards";
```

Cycle-safety was checked before the edit, not after: `sim/combat` already imports from `content` in four places (`content/keys`, `content/abilities`), and `content/hazards` imports nothing from `sim`, so the downward edge cannot close a cycle. `IR-8: the import graph is acyclic` passes, and `tsc --noEmit` is clean.

**I deliberately did not move it to `core`**, which was `m5-content`'s alternative suggestion. `core` currently holds no world-rule constants (`core/math` has `EPS_NORM`, a *math* constant), so creating that home is a structural decision that wants a design-doc amendment and a wider review — §8's "smallest reversible option" points at the re-export. Recorded as a candidate, not taken.

### 7.2 IR-9's text check flagged prose, and was weaker than the rule it backs

`layers.test.ts`'s IR-9 scanned **whole file text** for `/Math\.random|Date\.now|performance\.now|setTimeout|setInterval/`. Three files tripped it while containing **zero** banned uses:

```
src/sim/world/ground.ts:25        (fixed earlier by rewording)
src/sim/session/session-fsm.ts:53 * No `Math.random`, no `Date`, no wall clock, no iteration-order dependence.
src/sim/stage/stage-fsm.ts:23     * wall clock, `Math.random`, iteration order or a transcendental.
```

Every match was a **doc comment naming the token to record its absence** — which is how `AGENTS.md` §4 compliance is supposed to be documented, and which is what `ground.ts` was rewritten to avoid. Rewording twice was treating the symptom: the next file documenting its determinism trips it again.

**The decisive measurement** was that ESLint already enforces IR-9 **by AST** (`no-restricted-globals` / `no-restricted-syntax`, `.eslintrc.cjs:86–96`) and is comment-blind by construction — it reported nothing for those files. So the regex check was not a second net; it was a *less precise* duplicate producing a false finding, and a false finding is worse than no check (`AGENTS.md` §2).

**Fix:** `layers.test.ts` IR-9 now scans `stripComments(source)`. The helper is a single left-to-right pass tracking code/line-comment/block-comment/string/template state — **not a regex**, because a regex cannot distinguish `//` in a comment from `//` inside `"https://…"`, and getting that wrong would make the check *skip real code*.

**Both directions verified, because a fix to a check is itself a claim:**

| input | expected | measured |
|---|---|---|
| the three comment-only files | clean | **12/12 pass** (was 1 failed) |
| a planted real `Date.now()` in `src/sim/world/bounds.ts` | **flagged** | **flagged** — `expected [ 'src/sim/world/bounds.ts' ] to deeply equal []` |
| a `https://example.com` string + a URL in a comment | clean | **12/12 pass** |

The second row is the one that matters: without it, "the check passes now" would be indistinguishable from "the check stopped working." The probe was appended to a file I then restored from a `.bak`, and `git diff` confirms the restoration.

**Note the shape this shares with §6:** I have now fixed this same class five times. The pattern is not carelessness at one site — it is that **prose and checks are written by different authors at different times, and nothing keeps them in sync**. §7.1's comment *justified* a violation; §7.2's comments *described* compliance and were punished for it. Both would have been prevented by the check reading the code rather than the text.

---

## 8. Two rulebook constants have no L1 declaration site (found by M5-T3, verified)

`m5-stage` flagged this rather than silently absorbing it, which is the right call and the reason it is recorded here.

**Measured:**

| constant | rulebook | `export const` in `src/` | L1 (`content/balance`) site? |
|---|---|---|---|
| `PORTAL_CHARGE_TIME_S = 1.5` | `01-core-rules.md:864` (table), `:40` (R-1.9) | **0** → created by M5-T3 at the L2 site | **no** |
| `ESSENCE_REGION_CLEAR = 20` | `01-core-rules.md:693` (R-13.7), `:42` (R-1.10) | 1 (M5-T3's) | **no** |
| `REGION_CLEAR_AWARD_COUNT = 2` | — (**0** doc references) | 1 (M5-T3's) | n/a |

**The first two are a genuine gap; the third is not.** `REGION_CLEAR_AWARD_COUNT` is derived from `R-1.10`'s *prose* ("exactly twice"), not from a named rulebook constant — so declaring it at the use site is correct, and it is that constant's definition site. Naming it is the right move: it makes `R-1.10`'s arithmetic assertable by name instead of by magic `2`.

**The first two belong in `content/balance` and are a relocation candidate.** `PORTAL_CHARGE_TIME_S` is in the rulebook's constant table at `:864` alongside values that *do* have L1 homes, so its absence is an inconsistency in the existing layout rather than a judgement M5 made. It currently lives in `sim/stage/stage-fsm.ts`, which is L2 — so a second consumer would have to import upward or copy it, which is the `ARENA_WALL_HEIGHT_M` failure mode waiting to happen again.

**Not fixed, and why.** `src/content/**` was outside M5-T3's write scope, and by the time I had the finding the content worker had been retired. Moving it is a small change but it is **not reversible-free**: it edits a module whose tests another worker had just verified, and §8 prefers the smallest reversible option *at the time the choice is made*. The honest disposition is: **recorded as a required follow-up with the measured evidence, flagged in the handoff as an open item the coordinator can close at M6 or accept knowingly.** It is not a gate blocker — `R-1.9`'s value is correct and asserted; only its *address* is wrong.

**The generalisation.** This is the same shape as §6 and §7.1, from the opposite direction: §7.1 was a constant declared *twice*, this is a constant declared at the *wrong layer*. Both come from the same missing check — nothing resolves "every named rulebook constant has exactly one declaration site, at the layer that owns it." That is precisely what `AR-1` (task-13) is being written to make mechanical, and this table is evidence for why it is worth having: **the name-based AR-1 would NOT catch this case**, because `PORTAL_CHARGE_TIME_S` is declared exactly once. Catching it needs a *second* check keyed on the rulebook's constant table rather than on the code. Recording that bound now, so AR-1 is not later cited as covering it.

---

## 9. Adjudications (2026-11-01 09:00)

Two decisions raised by workers, resolved against the design rather than by preference.

### 9.1 `m5-survival`: leave the M4 director's two dead fields, or wire them?

**Decision: leave them. No M4 edit. The cadence is driven from above.**

`m5-survival` found that `spawn-director.ts` **declares** `nextSurvivalBossAtS` and `bossCycleIndex` (`06` §7.8) but M4's frozen body **advances neither** — verified at `a5f7f1f`, where the only occurrences are the interface declaration (`:91`, `:93`) and the initialiser (`:212`, `:213`). No reader, no writer. `SURVIVAL_BOSS_PERIOD_S` was imported nowhere in `sim/`. So `R-1.12`'s periodic boss and its cycle order were **declared state with no behaviour**.

The worker filled the gap in a **new file** (`survival-cadence.ts`) and seeded `createSurvivalCadenceState(director?)` from the director's own fields, so `06` §7.8 remains the shape's owner (§1: owner wins, consumer conforms). It then stopped rather than adding a call inside M4's frozen per-tick body, and offered (a) drive from the session/stage layer, or (b) a dedicated M4 review round.

**Why (a).** `15-roadmap.md` §6's M5 write scope reads:

> `src/sim/spawn/**` **(the Survival cadence only — see the serialization note in §6)**

and its Deliverables row reads *"**Survival mode's cadence** — `SURVIVAL_ELITE_PERIOD_S`, `SURVIVAL_BOSS_PERIOD_S` and the Survival spawn-budget multipliers of `01` R-1.12 — with its own run-termination condition."* The narrowing is explicit, `stepSurvivalBossCadence` is exported as a standalone step function, and `M5-KICKOFF.md` §3 makes any rewrite of `src/sim/spawn/**` a serialization-point breach requiring a review round **on M4's code**. Option (b) buys nothing M5 needs and spends a review round to get it.

**Implementation consequence, so it is not lost:** the director's two fields stay dead *inside the director* while a parallel owner computes the same cadence. That is a real smell and it is recorded rather than smoothed over. The wiring belongs to `task-7` (M5-T6), which already owns the tick-loop integration: it must call `stepSurvivalBossCadence` alongside `stepSpawnDirector` in the `RUN_ACTIVE` path for `mode === "survival"`, and **not** edit the director's body. If a later milestone wants the fields to be live in the director, that is an M4-review matter with its own round.

### 9.2 `m5-stage`: `PORTAL_CHARGE_TIME_S` / `ESSENCE_REGION_CLEAR` have no L1 site

**Decision: accepted as a recorded gap, not fixed in M5.** Full evidence in §8. `R-1.9`'s value is correct and asserted; only its *address* is wrong (L2 instead of L1). Moving it edits a module another worker had just verified, and the two rulebook constants are a small, self-contained relocation that M6 can take with the constant-table check. **This does not block M5's gate.**

### 9.3 `m5-session`: a second writer of `world.run.phase`

**Decision: accepted as a finding; it belongs to task-7, not to a new task.**

`src/sim/systems/level-up-system.ts:232` writes `sim.world.run.phase` directly (`setPhase: (phase) => { sim.world.run.phase = phase; }`), so a `SessionFsm` constructed before that write holds a stale `currentPhase`. The worker **did not hide this and did not claim a sync that does not exist** — it wrote a test that *pins* the stale behaviour and documents it, which is the right disposition for a defect in a file it does not own.

`task-7` already owns `registry.ts`/`step.ts`/`bootstrap.ts` and is the integration point where `SessionFsm` meets a real `World`. Making the FSM the single writer of `run.phase` is part of that integration, not a separate task. **Added to task-7's brief.**

### 9.4 The pattern across all three

Each of these is the same question — *who owns this state?* — asked at a different site: a declared-but-unadvanced field (§9.1), a value at the wrong layer (§9.2), and a second writer of one field (§9.3). All three were **found by workers running checks, reported rather than absorbed, and adjudicated against the design.** None was smoothed over. That is `AGENTS.md` §8 working as intended, and it is worth noting because the milestone's earlier defects were all the *opposite*: a claim written without checking, at a site that did not own the thing claimed.

---

## 10. M5-T6 reconnaissance: six design gaps, adjudicated (2026-11-01 09:15)

A reconnaissance pass over the wiring surfaces (registry, bootstrap, step, both landed barrels, `02` §5, `01` R-14.3, the harness) returned six items that are **design decisions, not implementation details**. Verified independently before adjudication.

### 10.1 Order keys for `StageSystem` and `RunTimer` — the doc names no integer

**Measured.** `02-simulation.md` §5.3 gives *ordinal ranks* (`RunTimer` row 2, `StageSystem` row 15) and §5.1/§5.2 give the *scheme* (gaps of 100, tie-break on id), but **no integer key**. `grep -n 'order:' docs/design/02-simulation.md` → 3 matches, none a key: `:271` is the `order: number` type field, `:287` is the scheme prose, `:299` is the word "order" in an unrelated sentence. `10-modules.md:328`/`:341` give module rows with spec citations and no keys. Widened per the recon's own caveat to `docs/DECISIONS-REGISTER.md` and all of `docs/design/*.md` — still nothing.

**Decision (§8, smallest reversible + amend the doc in the same change).** Rank order is the only correctness requirement; the values are free within their windows. `RunTimer` must sort **before** `EnemyAISystem` (200), `StageSystem` **between** `BossSystem` (1300) and `RewardSystem` (1400). Occupied keys are 200, 300, 600, 700, 800, 900, 1000, 1050, 1100, 1125, 1150, 1300, 1400, 1600. **`02` §5.3 must be amended in the same change to record whatever integers are chosen** — otherwise the next reader re-derives them, which is exactly the class of defect this milestone keeps finding (a value with no declaration site).

### 10.2 Adding a `World` member is a compile error until classified — **the highest-risk part**

**Measured.** `hashed-fields.ts:184` — `WORLD_FIELD_PLACEMENT` is `satisfies Record<keyof World, …>`, and `:243-255` requires a *separate* literal array `WORLD_FIELD_FOLD_ORDER` with its own completeness check at `:262-265`. So a new `World` field costs three edits, and if it is hashed it needs a fold step.

**`World` has neither a `stage` nor a `session` member today**, and **no `StageFsm` or `SessionFsm` instance is constructed anywhere in `src/`** — verified: the only `src/` hits for `createStageFsm`/`createWorldSessionFsm` are their own barrels' export lines. Both modules are landed, tested, and uninstantiated. That is the substance of this task.

**Decision.** `StageFsm` folds as hashed state (`stage-fsm.ts:126-128` says it *is* "hashed as part of the run's world state" — the module's own contract). The `RunState.regionIndex` / `StageFsm.regionIndex` duplication is resolved **one-directionally**: `StageFsm` is the owner (it is the state machine that advances it), and `RunState.regionIndex` becomes a projection of it rather than a second writer — or is deleted if nothing reads it. **Do not leave two fields holding the same number**; that is the `ARENA_WALL_HEIGHT_M` shape (§7.1) with a mutable field instead of a constant.

### 10.3 `level-up-system.ts:232` — the second writer, now confirmed as the only one

**Measured, and this corrects the count I gave in §9.3.** `grep -rn 'run\.phase *=' src/` returns exactly **one** assignment — `level-up-system.ts:232`. Line `:249` is a *read* (`=== "RUN_RESULTS"`). So the second-writer problem is bounded to a single call site, which is what makes it fixable without a wider seam.

`session-fsm.ts:316-319` claims the FSM is *"the **only** thing that changes it"* — **that claim is false today**, and `world-session-fsm.test.ts:170` already carries a comment acknowledging it. `createWorldSessionFsm`'s `commit` (`session-fsm.ts:465-467`) has **no production caller**.

**Decision.** Rewire `LevelUpContext.setPhase` through the `WorldSessionFsm` seam so `R-1.14`'s transition table actually guards the write, as §9.3 already directed. A comment asserting exclusivity that the code contradicts is the same class as the six instances in §6 — **a claim a check could settle, written as a sentence.**

### 10.4 `RunTimer`: a registered system, or the inline advance in `step.ts:57`?

**Measured.** `step.ts:57-59` advances `runTimeS` **inline**, not via a system, using `runTimerAdvances` from `system-def.ts:109`. So the R-1.15 predicate has **three** implementation sites: `step.ts:57`, `system-def.ts:109`, and `session-fsm.ts:167`/`RunTimer.tick` (`session-fsm.ts:301`). `session-fsm.ts:136-142` records that two of them are kept honest by a test; **`step.ts:57` is not named there.**

**Decision.** `02` §5.3 and `01` R-14.3 both name `RunTimer` as a **system**, and `10-modules.md:328` gives it a module row — so it is registered, and the inline advance at `step.ts:57` is **deleted** rather than left as a second path. Two writers of `runTimeS` is the §10.3 problem again in a different field. The ordering matters and is load-bearing: `step.ts:62` reads `world.run.phase` **once per tick before any system runs**, so a system that writes the phase mid-tick does not change that tick's gate. Delete the inline advance only after confirming nothing depends on it happening before `REGISTRY.run`.

### 10.5 Two parallel Survival-cadence state representations

**Measured.** `spawn-director.ts:66-98` already carries `survivalEliteWindow`, `survivalElitePeriodS`, `nextSurvivalBossAtS`, `bossCycleIndex` and calls `stepSurvivalEliteWindow` directly (`:278-280`) — while `survival-cadence.ts` defines a standalone `SurvivalCadenceState`, and `stepSurvivalBossCadence`/`stepSurvivalEliteCadence` have **no production caller** (only their own file, the barrel, and their test).

**Decision — this is a real conflict and I am not resolving it by picking one silently.** §9.1 established that the director's body must not be edited (`15` §6 narrows M5's spawn claim to the cadence only). But §9.1 assumed the director's fields were *dead*; this recon shows the elite path **is** wired (`:278-280`) while the **boss** path is not. So the accurate statement is narrower than §9.1's: *the director advances the elite window but not the boss cycle.*

Therefore: **M5-T6 wires `stepSurvivalBossCadence` only** — the boss cycle, which is the genuinely unadvanced half — and does **not** wire `stepSurvivalEliteCadence`, because the director already advances that and a second advance would double-count. `createSurvivalCadenceState(director?)` already seeds from the director's `bossCycleIndex`, so the boss path adopts the director's declared shape without editing it. **The elite-path duplication is recorded as an M6 item**, not fixed here: unifying the two representations means editing the director, which is the M4 review round §9.1 declined to spend.

### 10.6 `Portal` store is classified `"owed"`

**Measured.** `store-construction.ts:152` records `Portal` as `"owed"` with the note *"M5 (`sim/stage/portal` writes `chargeTicks`; R-13.4)"* — i.e. the register already anticipates a hash-input store appearing with this work.

**Decision.** Out of scope for M5-T6. `m5-stage` deliberately made portal activation a **distance test over pure state** with no physics handle (`portal.ts`), and its own test asserts the portal state has no engine handle to regress into. Adding a `Portal` store is a hash-surface change that would need its own falsification test, and §10.2 is already the highest-risk item in this task. **Recorded as an M6 candidate alongside the `Projectile`/`StatusEffects` stores**, not silently added — and not silently dropped, which is why it is written down here.

### 10.7 What is common to all six

Every one is **a value or a shape that two places believe they own**: an order key no doc declares, a `World` field with two completeness lists, a phase with two writers, a timer with three predicate sites, a cadence with two state representations, a store declared-but-unbuilt. That is §1's question asked six more times in one subsystem, and it is the same question §7.1, §8 and §9 asked. **The milestone's dominant defect class is not wrong code — it is unowned state.** Worth carrying into M6 as a single named pattern rather than six separate findings.

---

## 11. The golden-tape regeneration, adjudicated (2026-11-01 09:20)

Coordinator raised this and its cautions were right. Recording the reasoning before acting, because this rewrites committed evidence and the distinction between the five failures matters.

### 11.1 What actually failed, measured

`pnpm run test:determinism` → **5 failed / 48 passed**. All five are **one** digest change, in four files:

| file | assertion |
|---|---|
| `tests/determinism/golden-tape.test.ts` | committed `golden.bin` byte-identical to a fresh build |
| `tests/determinism/replay.test.ts` | replaying the tape reproduces its recorded `expectedHash` |
| `tests/determinism/store-fold.test.ts` | the golden tape's `expectedHash` encodes the store fold |
| `tests/determinism/lab-recording.test.ts` ×2 | damage + status: every recorded checkpoint hash re-derives |

**`golden.bin` is byte-identical on disk** (`git status tests/fixtures/replays/` empty). So the tape's *inputs* did not change; only the **recorded digest** is stale. That is the expected consequence of adding a folded `World` member — a new field in the fold changes every digest by construction.

**Measured before/after** (worker): `0x4d613aa2bd282afe` → `0xc2131d6476473485`. The worker reported it as **not decomposed** rather than presenting a partial-revert number as "the stage contribution", because `WORLD_FIELD_FOLD_ORDER` is **positional** — every partial revert changes a *different* thing and yields a different digest, so a partial revert is not a controlled experiment. That is the right call (§6: verify your control varies what it claims to vary).

### 11.2 The three consumers are NOT the same kind of thing

This is the distinction the coordinator's caution turns on, and it is decisive:

**(a) `golden.bin` — a regeneration.** It is produced by a documented, runnable path: `WRITE_GOLDEN=1 pnpm exec vitest run tests/determinism/golden-tape.test.ts`. It encodes a *derived* value, so regenerating is correct and the before/after hashes are the record. Precedent: this is the same procedure used when `Boss` entered the fold at `5298562`.

**(b) `docs/evidence/M2/M2-<lab>-lab.json` — NOT a regeneration, and the coordinator is right to flag it.** Measured: `lab-recording.test.ts` has **no `writeFileSync` and no `WRITE` path** — deliberately, because the README at `docs/evidence/M2/README.md:38` calls these files *"the reproducible half"* produced by the runnable command `pnpm feel --lab damage`. They are **M2's committed historical evidence**, and the hashes in them are *"the real `R-16.5` `stateHash`"* (README `:66`).

**Adjudication: regenerate them, and record it as an M2-evidence revision, not as an M5 fixture bless.** Reasoning, and it is the honest reading rather than the convenient one:
- The README's own contract is that a reader *"rebuilds the world from `seed`/`tapeId`, steps to each recorded tick and compares the hash"*. Once `World` gains a folded member, that contract **cannot** be satisfied by the old numbers — they describe a `World` shape that no longer exists. Leaving them would make the M2 evidence **permanently unre-derivable**, which is worse than a dated revision.
- The tape inputs (`tests/fixtures/replays/M2-*-lab.tape.json`) are unmodified: they are hand-authored scenario parameters (`targetIndex: 10`, `amount: 12`, `shield: 30`), and `git status` confirms both are byte-identical to HEAD. **The inputs are still M2's. Only the derived digest moves.**
- Measured before/after for damage: `0x11a7ec2798b482b8`/`0xcbd6e9bee0b7624e`/`0x813ccd0b3d4071d4` → `0xa92805c1e926558f`/`0x8eef1010dcd71bc5`/`0xcbeca2fe9fb0c534`.
- `M2-damage-lab.png` and `.txt` are **untouched** — this is a digest revision, not a re-capture of the lab.
- **The regenerated file must say it was revised by M5 and why.** A silently rewritten evidence file is indistinguishable from a fabricated one.

The cost is real and should be named: **M5 is editing a previous milestone's evidence artifact.** That is legitimate only because the artifact is *derived* and the derivation is *documented and runnable*, and it must be labelled in the file itself. It is not legitimate for the hand-authored tapes, and those are not being touched.

### 11.3 The caution that governs both: do not loosen an assertion to go green

The coordinator's sharpest point. A test that gets its expected value weakened to match the implementation stops being evidence. So the rule for this regeneration:

**Only the recorded *values* change. No assertion's *shape* may.** Specifically — no tolerance may be added, no equality may become a range or a truthiness check, no `toBe` may become `toMatchObject`, and no control may be removed. If a failure does not resolve by updating a recorded digest, that is a **finding**, not a fixture problem, and it stops the regeneration.

### 11.4 Order of operations, and the guard

1. WIP commit first (done: `2cd1e9b`) — the coordinator's item 4, and the reason is that the next step rewrites committed digests.
2. Regenerate `golden.bin` through the documented path only.
3. Revise the two M2 lab JSONs, each carrying a note that M5 revised it and why.
4. Re-run the full suite. **Any remaining failure is a finding** — do not touch a fixture to clear it.
5. Record every before/after hash in this document.

---

## 12. DECISIVE FINDING: the M5 gate cannot pass — no run reaches terminal state

**Recorded 2026-11-01 09:35. This is the milestone's blocking finding and it is not a test-suite problem.**

The completion contract (`M5-COMPLETION-CONTRACT.md:66-68`) requires each mode fixture to *"assert a terminal `RunResult` against the `R-1.11` outcome it should carry, and **each fails if the run does not reach its terminal state within its tick budget**."* Line 186 names the alternative a defect: *"A fixture that passes without reaching its terminal state — a vacuous test."*

**No run in this tree can reach terminal state.** Three independent blockers, each verified by me with the command shown, not relayed from a worker's report.

### B1 — the player position is a constant at the origin, so no portal can ever charge

```bash
$ grep -rn 'playerX' src/sim/progression/run-progression.ts
125:  playerX: number;
148:    playerX: 0,                      ← the only value in the tree
296:    const collected = stepOrbMagnetAndPickup(orb, run.playerX, ...);   ← a read

$ grep -rn 'playerX *=\|playerY *=\|playerZ *=' src/sim/ | grep -v run-progression.ts
  (no matches)
```

**Nothing in `src/sim` ever writes the player mirror.** `stage-system.ts:246-249` reads it as *the* player position, and the `Player`/`Transform` stores are classified `"owed"`. Consequence, against the authored map:

| gate | needs | actual distance | outcome |
|---|---|---|---|
| region 1 portal | within `PORTAL_ACTIVATION_RADIUS_M = 3.0` m of anchor `{25,0,-25}` | **35.36 m** | never charges |
| region 2 portal | within 3.0 m of anchor `{-52,0,-52}` | **73.54 m** | never charges |
| region 3 gate | pass `BOSS_TRIGGER_RADIUS_M = 25.0` m from `playerStart {0,0,0}` | **0 m** | never triggers |

A Classic run stalls **permanently at `PORTAL_SPAWNED` in region 1**, `portalChargeTicks === 0`, `regionClearAwards === 0`. It does not hang or throw — it silently loops, which is exactly why a fixture without a termination assertion would pass forever.

### B2 — no boss encounter is ever started in a run

```bash
$ grep -rn 'run\.outcome *=' src/
src/sim/systems/stage-system.ts:511:  sim.world.run.outcome = "won";     ← the ONLY writer, and unreachable

$ grep -rn 'startBossEncounter' src/ | grep -v 'boss-system|boss-encounter|index.ts'
src/app/dev/fight-lab.ts:366:  startBossEncounter(...)                ← a DEV LAB, not a run
```

`sim/spawn`'s director fills a request buffer **that no drain step consumes**. So `bossEncountersFor(world)` returns `[]` forever and `stepFinalRegion` returns early on every tick. Even with B1 fixed, victory is unreachable.

### B3 — Survival has no termination path at all

```bash
$ grep -rn '"lost"' src/
src/sim/systems/stage-system.ts:506:   ← a comment
src/sim/bootstrap.ts:117:             ← the type declaration
```

**Nothing writes `"lost"`.** `R-1.12` says Survival *"ends only on player death or manual exit"*; neither is implemented. So Survival cannot reach terminal state either — it advances the cadence and runs forever.

### The missing module the design names

`10-modules.md:386` names **`sim/progression/run-result`** exporting `RunResult`/`buildRunResult`. **It does not exist.** Nor does `sim/progression/essence-ledger` (`:385`) — `stage-system.ts:389-395` records that gap and carries `essenceBanked` unspent rather than inventing a ledger.

### A fourth finding: two outcome vocabularies, and the tree's contradicts the rulebook

- Rulebook `R-1.11` (`01-core-rules.md:44-47`) and `RunResult` (`05:365-370`): **`victory` / `failure` / `abandoned`**
- The event catalogue `RunEnded` (`src/core/events/index.ts:108`): **`victory` / `failure` / `abandoned`** — agrees with the rulebook
- The tree's `RunState.outcome` (`bootstrap.ts:117`): **`won` / `lost` / `null`**

Under §1 the rulebook wins and the consumer conforms. `stage-system.ts:506-510` **acknowledges the mismatch in a comment and writes the tree's vocabulary anyway**, which is the §8 *"never ship the divergence as a code comment"* case. Recorded, not silently reconciled — it is a design-doc amendment decision.

### Verdict on M5's gate

**The gate command `pnpm run test -- headless` cannot be made to pass honestly.** `tests/headless/**` does not exist, and a fixture that asserted the required terminal `RunResult` **must fail** — because the state it asserts is unreachable. A fixture that asserted the *stall* instead would pass while violating `M5-COMPLETION-CONTRACT.md:66-68` and line 186's explicit prohibition.

**M5 is therefore NOT complete, and cannot be completed** without production work that is outside M5's declared write scope: a player position that moves, a boss-encounter start path in a real run, and a Survival termination path. Those are M6-scale.

**I am reporting this rather than manufacturing a green gate.** The available honest moves were: (a) write fixtures that fail, and say so — the gate is red and the red is *true*; (b) write fixtures asserting the stall — the gate is green and the green is *false*. (a) is correct. `AGENTS.md` §5 forbids describing unfinished work as finished, and §6 forbids fabricated evidence; the contract itself anticipates this by demanding each fixture *fail* when terminal state is not reached.
