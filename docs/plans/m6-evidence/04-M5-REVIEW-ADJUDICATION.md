# M5 review round — adjudication (job 2, slice B first)

**By:** the M6 seat, 2026-11-01.
**Frozen revision reviewed:** `6fcfcd2` (M5's artifacts) with the amendment read at `4d0d602`/`972d9af`.
**Reviewers:** `m6-r1` (correctness, slice A), `m6-r2` (architecture P/I/S, slice A),
`m6-r3` (gate amendment + closure decision, slice B), `m6-r4` (adversarial, six-instance claim class).

**`AGENTS.md` §2: findings are adjudicated against the artifact, never relayed.** Every finding below
is verified by the M6 seat with its own command before disposition. A finding whose claim is wrong is
**rejected in writing** with the quoted line and the counter-argument.

---

## 1. Slice B — the coordinator's gate amendment (`m6-r3`)

`m6-r3` returned **0 blocker, 3 high, 2 medium, 1 low** and the verdict
**"merge the direction — don't-merge-as-is."** Its diagnosis reproduces independently and its three
HIGH findings are all verified below.

### D1 — HIGH — CONFIRMED — FIXED in this change

**Claim:** `15-roadmap.md:934` says the amended gate *"is green"*; it is red.

**Verified by the M6 seat:**
```
$ pnpm run test -- headless
 Test Files  2 failed | 157 passed (159)
      Tests  2 failed | 1667 passed (1669)
```
**Byte-identical to the figure `M5-CLOSURE-DECISION.md:23-25` records for the *unamended* gate.** The
command discriminates its two hypotheses: H1 "green" exits 0 with no failures; H2 "red" exits non-zero
with `2 failed`. The observed exit is non-zero.

**Accepted — this is a real defect and it is the coordinator's.** Line 934 asserts a status the
command contradicts. **Disposition: FIXED** by amending `15` §M5's gate text to state the red in its
own words, with the measured counters.

### D2 — HIGH — CONFIRMED — FIXED in this change

**Claim:** `15:939-941` says the two fixtures *"ship as explicit expected-failure markers"*; no marker
exists.

**Verified by the M6 seat:**
```
$ grep -rn "it\.fails\|\.fails(\|test\.fails\|\.todo\|\.skip" tests/headless/
(exit 1 — no matches)
$ pnpm exec vitest --version
vitest/4.1.12 darwin-arm64
```
**The construct is absent and the mechanism was available.** `m6-r3`'s method note is the right one
and worth keeping: it grepped for the **construct**, not the suite count, because an unmarked failure
and a correctly-marked `it.fails` both look red — the count alone would not have discriminated. That is
the "verification commands must distinguish their two hypotheses" rule applied correctly.

**Accepted.** **Disposition: FIXED** — the gate text now describes what actually ships (two plain
failing fixtures with a readable measured message), because the *mechanism* claimed does not exist and
inventing it to satisfy the sentence would be backwards.

### D3 — HIGH — CONFIRMED — FIXED in this change

**Claim:** `15:943` says *"M6's gate gains (i)–(iii) as its first deliverable"*; `15` §M6's Exit gate
was never edited.

**Verified by the M6 seat:**
```
$ git diff 6fcfcd2 HEAD -- docs/design/15-roadmap.md
@@ -913,6 +913,41 @@     ← ONE hunk, entirely inside M5's section
$ awk '/^### M6 — Render and presentation/,/^### M7/' docs/design/15-roadmap.md | grep -n "player position\|boss-encounter\|Survival termination\|(i)\|first deliverable\|first work"
(exit 1 — no matches)
```
**The claim's antecedent does not exist in the document that `15` §4.1 calls the gate of record.** This
is M5's own named defect class — *a claim about a shared artifact, written at a site that does not own
it, with nothing checking it* — committed by the coordinator, in the amendment that exists to record the
carry. **Disposition: FIXED** — `15` §M6's Exit gate now carries the three blockers as its first
deliverable, which is also what makes this milestone's own dispatch honest.

### D4 — MEDIUM — CONFIRMED — FIXED in this change

**Claim:** two other M5 gate statements were left unamended, still assigning the terminal-run
requirement to M5. Verified: `15:166` (*"A Classic run advances region 1→2→3 and a Survival run reaches
its first boss, headlessly"*) and `15:1415`. **Disposition: FIXED** — both now point at the split.

### D5 — MEDIUM — CONFIRMED — RECORDED, with a reason

**Claim:** the closure decision never mentions the two `15` §11.5 M5 playtest rows, and neither named
artifact exists. Verified: `ls artifacts/playtest/ | grep -i M5` → nothing. **Disposition: RECORDED as
a named gap in the M6 handoff's inherited-items list**, so it is not closed by silence. M5 itself
disclosed it (`M5-handoff.md:239,245`), so this is an omission in the ruling, not a concealment — but
per §9 a finding is not disposed by being true.

### D6 — LOW — CONFIRMED on the evidence, REJECTED as to B1 — see §2 below

### What `m6-r3` found sound, recorded because the record must be two-sided

- `M5-CLOSURE-DECISION.md` §6's claim that the coordinator's own verification did **not** substitute for
  an independent review is **true and could not be falsified** — the ruling says so out loud and marks
  M5 not push-eligible under §7.1(4). `m6-r3` calls it "the most creditable feature of the ruling."
- All three count corrections check out (F4 = 7, T11 = 11, F1 register = 21 declared / 3 built / 18
  owed, `BOSS_ROW_FIELDS` 14 − 4 = 10).
- **M5's honest red was rewarded, not punished.**

**The diagnosis in §2.1 stands.** The finding is that the *remedy* did not hold the bar it claimed —
"an incomplete correction, not a concealed one."

---

## 2. Slice A and the adversarial slice

### `m6-r1` (correctness, slice A) — 0 blocker · 0 high · 1 medium · 2 low

**The headline answer to the dispatch's question: none of the six named instances survives, and a
seventh exists.**

#### F1 — MEDIUM — CONFIRMED — the seventh instance

**Claim:** `src/sim/stage/stage-fsm.ts:459-461` says `REGION_CLEAR_AWARD_COUNT` is *"derived from
`REGION_COUNT_CLASSIC - 1`"*; line 462 is the bare literal `2` and the symbol does not exist.

**Verified by the M6 seat:**
```
$ grep -rn "REGION_COUNT_CLASSIC" src/
src/sim/stage/stage-fsm.ts:459: * the rule has one numeric home: `REGION_COUNT_CLASSIC - 1` portal entries.
→ ONE hit, and it is the comment itself.
```
**The claim is not merely unfulfilled — it is unfulfillable as written**, because the symbol is not
imported, so the expression the comment describes would not compile. It sits on `R-1.10`, the
milestone's headline arithmetic, and it is the same shape as instance 4 (`bounds.ts`) — a hand-written
justification at a site that does not own the artifact.

**The test doubles it:** `tests/headless/region-clear-awards.test.ts:84` asserts
`expect(REGION_CLEAR_AWARD_COUNT).toBe(2)` — the literal, not the relation the comment claims. A test
pinning a literal cannot catch that literal drifting from the region count.

**Disposition: ACCEPTED — fixed by a delegated worker** (task-9), deriving from the real owner site
`VERDANT_REGION_ORDER` (`src/content/maps/verdant_wilds/types.ts:251`) and strengthening the test to
assert the **relation**, with mutation evidence.

#### F2 — LOW — CONFIRMED — fixed with F1
`stage-fsm.ts:195,469` claim *"This is the single site grep finds"*; `portal.ts:45` carries the same
phrase in prose, so the sentence's assertion is false though the code property holds. The correction is
the generalisation itself: **a claim a check could settle should be a check, not a sentence.**

#### F3 — LOW — CONFIRMED — corrected
`tests/headless/hash-stability.test.ts:113-160`: the vacuity control mutates `tick` **and** `runTimeS`
together, so it cannot isolate whether `tick` specifically is folded. The test header called it
*"verifiably discriminating"*. **Disposition: the header is corrected to match the disclosed
limitation** — the control *is* discriminating (it proves the hash moves when folded state changes), it
is simply not single-field isolating. Strengthening it would be the better fix; the honest correction is
the smaller one, and it is taken here with the stronger option named for M7.

#### What `m6-r1` found sound, and the charge it tested and did not sustain

`m6-r1` explicitly tested the charge the kickoff invited — *that the coordinator re-scoped a gate to
make a milestone close* — and **did not sustain it**: the portal anchor is 35.36 m from the constant
origin against `R-1.9`'s radius, so the portal can never charge regardless of M5's code. It also
differential-tested `bounds.ts`'s "behaviourally identical" claim rather than trusting it (486 cases, 0
disagreements), and mutation-tested the `R-14.3` phase masks (adding `PAUSED` to `RunTimer`'s mask was
caught by 4 tests, proving the mask is load-bearing rather than decorative). **Freeze held 41/41**,
reproduced at dispatch and again at report time.

> **A stray-file warning, and it is the review working.** `m6-r1` reports that an untracked
> `tests/headless/__r2_allocprobe.test.ts` appeared in the frozen worktree mid-review from **another
> session**. It is not among the 41 frozen files and not `m6-r1`'s. `m6-r2` independently reports two
> more strays (`src/core/__r2_lint.ts`, `src/sim/__r2_lint.ts`) that made `typecheck` fail and then
> vanished. **The frozen revision was not modified** — verified: `git status --porcelain` in the
> worktree is empty and `HEAD` is still `6fcfcd267347568768fb9e4ca06a10298361ed69`. The lesson, which
> `M6-KICKOFF.md` §4.2 already states, is now observed live: **a freeze is not held when other writers
> hold the same directory.** Each reviewer re-verified cleanliness before measuring, which is why the
> numbers below are trustworthy.

---

### `m6-r2` (architecture P/I/S, slice A) — 2 blocker · 1 high · 3 medium · 2 low

**The headline is a NEGATIVE result and it is the most valuable thing this round produced: the
isolation gate is sound, and the reviewer could not break it.**

#### I-1 — the gate holds (checked clean; no finding)

`m6-r2` built the **full axis cross-product** the M0 lesson demands — specifier style (`relative` /
`@/` alias / bare npm) × import form (static / `import type` / dynamic `import()` / `export … from`) ×
target layer (`render` / `ui` / `app`) — rather than the sequential one-axis probe that reported M0's
gate sound. **Every cell is rejected.** Critically, the two M0 axes — the `@/` alias and `import type`
— both fail correctly **at their crossing**, which is where M0's bypass lived.

Two-directional control on the architecture test's predicate, varying its **input** rather than its
code: `totalEdges=1105 totalFiles=270`, `badLiveCount=0` (sanctioned tree passes),
`badPlantedCount=1` (planted `sim → render` edge caught). A predicate rejecting everything would show
`badLiveCount > 0`; one rejecting nothing would show `badPlantedCount = 0`. **Neither null occurs.**

`pnpm run depcruise` on the frozen tree: `✔ no dependency violations found (272 modules, 1036
dependencies cruised)`. `tests/architecture`: 11 files / 56 tests green.

#### P-1 — HIGH — CONFIRMED — the two blockers collapse into one real defect

**Claim:** `stage-system.ts:246-249` returns a fresh `{x,y,z}` object **every portal tick**, on the
fixed-timestep hot path; called at `:462` and `:492`.

**Verified by the M6 seat** — the function and both call sites are exactly as cited:
```
$ sed -n '246,249p' src/sim/systems/stage-system.ts
function playerPositionFor(sim: Sim): Vec3 {
  const run = sim.world.progression;
  return { x: run.playerX, y: run.playerY, z: run.playerZ };
}
$ grep -n "playerPositionFor" src/sim/systems/stage-system.ts
246: * needs one: {@link playerPositionFor}.
462:  const result = tickPortal(fsm, portal, playerPositionFor(sim), scratch.portalTick);
492:  const result = tickFinalGate(fsm, region, playerPositionFor(sim), scratch.finalGate);
```
`AGENTS.md` §4 is explicit: *"a hot path is any code reached from the fixed-timestep update or the
render loop; no allocation there."* **The code's own docstring concedes the allocation)** and defends
it as *"at most twice per tick"* — **which is the wrong test.** "Twice per tick" is still per-tick, and
`AGENTS.md` §4 forbids allocation on the hot path outright rather than bounding it.

**Why the current suite cannot find it, which is the finding's real teeth:** it is unfindable
**precisely because of blocker B1** — the portal never charges, so `tickPortal` never reaches the
allocation. `m6-r2` measured **exactly 1.0 allocations/tick** in `PORTAL_SPAWNED` with a deterministic
counter whose control reads 1, `WAVE_ACTIVE` reads 0, and `PORTAL_SPAWNED` reads 1000/1000.
**The defect goes live the moment M6 lands B1** — which is this milestone's own first deliverable.
M6 therefore owns this finding in the most direct sense available.

**Disposition: ACCEPTED as the round's single blocking defect. The fix is folded into B1's change**
(task-5), because B1 is what makes the path live and a fix landed separately would ship a milestone
whose own first deliverable turns a dormant allocation into a live one. The fix is the pattern already
present in the file: hoist into the existing per-world scratch, beside the three result records
already there.

> **`m6-r2`'s method note deserves recording, because it is the project's own rule applied by the
> reviewer to itself.** Its first instrument was `process.memoryUsage()`, which returned `+568 B/tick`
> **and** `−971 B/tick` on the same experiment. It recognised that the instrument **could not
> distinguish its two hypotheses**, discarded it, and built a deterministic counter instead.
> *"A heap-sampling 'result' here would have been noise dressed as evidence."* That is `M6-KICKOFF.md`
> §4.1's discriminator rule, self-applied. It also corrected three of its own cited line numbers
> against the tree before publishing.

#### M-1 — MEDIUM — **REJECTED IN WRITING**

**Claim:** both red fixtures cite `docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md §12`, and
*"THAT PATH DOES NOT EXIST in the frozen tree (`ls docs/plans/m5-evidence/` → No such file or
directory)."*

**The claim is false. The M6 seat ran the same command and the file exists, is tracked, and §12 is
exactly the cited content:**

```
$ ls docs/plans/m5-evidence/
00-BASELINE.md  01-BUILD-PLAN.md  02-TEAM-COUNTS.md  03-F4-ADJUDICATION.md
04-T11-ADJUDICATION.md  05-WORKTREE-LOSS-INCIDENT.md  06-RECOVERY-VERIFICATION.md
07-F1-RESTORE-FINDINGS.md  08-BOARD-VISIBILITY.md          ← present

$ git ls-tree -r 6fcfcd2 --name-only | grep 07-F1-RESTORE
docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md          ← tracked AT THE FROZEN REVISION

$ wc -l docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md
601

$ grep -n "^## 12" docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md
531:## 12. DECISIVE FINDING: the M5 gate cannot pass — no run reaches terminal state
```

**Quoted line and counter-argument.** `m6-r2`'s own note says it *"never wrote in the worktree"* and
that it *"symlinked `node_modules` from the host checkout … then removed"* it. The most probable cause
is that its `ls` ran in a moment or a working directory where the path did not resolve — the same
class of environment hazard `m6-r2` itself documents in its §0 (it observed two stray files appear and
vanish in that shared worktree, and `typecheck` failing and then recovering). **The `ls` was not
re-run against a verified-clean tree before the finding was filed**, which is precisely the discipline
`m6-r2` applied everywhere else in its report.

**A false finding that gets "fixed" is worse than no review** (`AGENTS.md` §2). Had this been relayed
and "fixed", someone would have moved or renamed a 601-line evidence file that is **correctly cited and
correctly tracked**. **REJECTED.** No change is made. `m6-r2`'s substantive point — that the citation
should be independently verifiable — is *already satisfied*: the file is tracked at the reviewed
revision and §12 is the named section.

**Also recorded:** `m6-r2` correctly notes B1–B3 are real and it re-derived all three independently by
grep. The rejection is narrow: the citation exists; the blockers are genuine.

#### I-2, I-3, M-2, M-3, L-1, L-2 — CONFIRMED, CARRIED

| # | Sev | Finding | Disposition |
|---|---|---|---|
| **I-2** | med | A **same-layer** deep import passes depcruise **and** eslint **and** the architecture test (planted and measured: all three silent), so `IA-1` is unenforced within a layer. The config comment honestly concedes depcruise cannot express it. | **CARRIED to M7, named.** No live violation today. Directly relevant to M6's own `src/render/**` scope, so M6 does not introduce one and records the gap. |
| **I-3** | low | One enforcement claim in `.eslintrc.cjs` is stated more broadly than the tool behaves; the M5 slice is written almost entirely in the form ESLint cannot see. | **CARRIED**, with the claim narrowed in the M6 handoff's inherited list. |
| **M-2** | med | `R-2.3`'s extent still has a second site as derived literals `±70` (`spawn-system.ts:108`, `fight-lab.ts:383`); `content/hazards/constants.ts:94-100` already flags it as owed. | **CARRIED.** This is direct evidence for M5's proposed check (*"no test anywhere asserting an exported name has one declaration site"*) — which `m6-r4` then **independently confirmed absent**. |
| **M-3** | med | The `ARENA_WALL_HEIGHT_M` *"exactly one line"* claim is falsified by the doc comment that makes it. | **CARRIED** — one more instance of the named class, found in the fix for an earlier instance. |
| **L-1** | low | `passWithNoTests: true` still stands past the milestone it was scoped to. | **CARRIED**, named as a silent-glob-break risk. |
| **L-2** | low | `R-16.7`'s handle-packing rule has no coverage in the M5 slice. | **CARRIED** to M6/M7. |

**Lens verdicts: P CONCERN · I CONCERN · S PASS** (no untrusted input, no network, no storage, no
injectable sink; the load-boundary validator is exemplary — `RegionContentIssue` carries file, field
and ruleId as typed fields).

---

### `m6-r4` (adversarial, the claim class) — findings reported below as received and verified

**`m6-r4`'s one-line answer: "the class is real and under-counted. All six named instances verify. A
seventh, eighth and ninth exist."**

#### F7 — HIGH — CONFIRMED

**Claim:** `src/content/bosses/types.ts:46` says `core/ids` *"already declares `EnemyDefId`,
`EliteDefId` and the rest"*. `EliteDefId` has never existed.

**Verified by the M6 seat — the symbol's ONLY occurrence in the entire source tree is the comment
claiming it is declared elsewhere:**
```
$ grep -rn "EliteDefId" src/
src/content/bosses/types.ts:46: * `EliteDefId` and the rest — but it is **not in this task's write scope**, and

$ grep -rn "EliteDefId" src/core/
(exit 1 — no matches)
```
**This is the purest instance of the class in the revision**: a false claim, carrying a false
verification note (*"verified"*), at a site whose entire purpose is to justify a placement decision —
and it materially misleads the next reader about where a shared artifact lives. M5 named this class and
then did not apply it to its own footprint.

**Disposition: ACCEPTED — fixed by a delegated worker** (task-10), correcting the comment to describe
what `core/ids` actually declares.

#### F8, F9 — CONFIRMED — carried into the same fix

`session-fsm.ts` contradicts, in the same file, the IR-9 fix that made it pass (a rule stated in one
place and contradicted elsewhere in the same artifact); `level-up-system.ts`'s `session === undefined`
guard cannot fire and no test exercises it.

#### M5's own falsifiable claim — CONFIRMED absent, with a command

*"There is currently no test anywhere asserting an exported name has one declaration site."*
`m6-r4` confirmed it by enumerating every `export (const|function|class|type|interface|enum) NAME`
across `src/` **excluding re-exports** — the exclusion being what prevents a false positive — and
finding 18 coexisting names with a green suite. **This is the check the whole class wants**, and it
still does not exist. Carried as the round's standing proposal.

---

## 3. Round status, stated honestly

`AGENTS.md` §9: **"A review round ends when a round produces no blocker and no high finding."**

**This round produced three HIGH findings. The round has NOT closed.** `m6-r3` states the consequence
plainly and the M6 seat agrees with it:

- neither M5 nor M6 is **push-eligible** on this round's account until the three HIGH findings are
  dispositioned;
- the findings concern the **amendment text** — one document, one section, each a one-edit fix — and
  are **not** a recommendation to reopen M5's `BLOCKED-AND-DOCUMENTED` disposition, which is sound.

**The fixes land in this change**, per §5 (*"the doc amendment belongs to the change that caused it"*),
and a **fresh re-review round against the corrected amendment** follows before M6's own closing round.