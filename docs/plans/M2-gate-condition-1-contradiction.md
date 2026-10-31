# M2's exit gate, condition 1 — a roadmap contradiction I cannot satisfy from M2

`15` §3.1's M2 exit gate states, verbatim:

> **Rule coverage, measurable:** every `R-5.*`, `R-6.*`, `R-7.*` and `R-8.*` ID in the milestone Read
> list resolves to **at least one test whose name contains that ID**, and the suite fails if any listed
> ID has zero.

**Measured: 42 of 51.** Nine IDs have no test naming them:

```
R-5.1  R-5.2  R-5.3  R-5.4  R-5.5  R-5.12  R-5.15  R-5.16  R-5.17
```

**I checked each of the nine against its own rule text.** All nine are **ability/loadout rules**, not
combat rules:

- `R-5.1` — ability slots a run grants
- `R-5.2`–`R-5.5` — ability acquisition, slot assignment and the active/passive split
- `R-5.12` — multi-hit abilities (`ticks: n`, `multiHitIntervalS`)
- `R-5.15`, `R-5.16` — ability upgrade and evolution
- `R-5.17` — ability cooldown persistence

**None can be tested at M2, and not because M2 fell short.** The ability system's code does not exist:
`10` §3.1 places it at **`sim/abilities/`** (*"instance factory, behaviour factories + registry, ability
system"*), and `15` line 395/786 assigns **`src/sim/abilities/**` to M3's write scope**. M2's own scope
paragraph is explicit that the abilities path is not its: the six systems it registers are *"targeting,
ability, projectile, collision, damage and status-effect"* — the ability **system** file is a system, but
the ability **instances, cooldowns and behaviours** those rules govern live in `sim/abilities/**`, which
is M3's.

`03` line 723 even names the home for `R-5.17`: **`abilities/cooldowns.ts`** — a file in no milestone's
scope but M3's.

## The contradiction, stated exactly

| Source | Says |
|---|---|
| `15` line 163 (§3.1 table) | M2's Read is **"`01` R-5–R-8"** |
| `15` line 712 (gate cond. 1) | every **`R-5.*`** ID must have a naming test **in M2** |
| `15` line 395/786 | **`src/sim/abilities/**` is M3's write scope** |
| `10` §3.1 | the ability system lives in **`sim/abilities/`** |
| `15` M3's Read list | **`R-9`/`R-10`/`R-16`** — `R-5` is **not** in it |

**So `R-5.*` is read by M2 but implemented by M3** — and M3's Read list does not include `R-5`, meaning
M3 is not even asked to cover it. **The nine IDs fall in the seam between two milestones' scopes.**

## Why I am not "fixing" this by writing M2 tests for M3 rules

The tempting moves are all wrong:

1. **Write nine M2 tests for `R-5.*`.** They would test code that does not exist — either vacuous
   (`AGENTS.md` §4's defect) or they would force the ability system forward into M2, which is `§5`'s
   *"do not implement later phases early"*.
2. **Drop `R-5` from M2's Read list.** That amends a roadmap **Read** list to make a gate pass, which is
   editing the check rather than satisfying it.
3. **Rule the nine IDs out of scope by fiat.** They are real rulebook rules with no owner; a silent
   exclusion is exactly what `01`'s *"a rule with no check is a rule that will be dropped silently"*
   warns about, one level up.

**What is actually true:** M2's combat rules — the milestone's *goal*, *"damage, statuses, targeting,
projectiles and death obey the rulebook"* — are **covered 42/42**; every uncovered ID is an ability rule
whose code M3 owns. The gate's phrasing bundled M2's goal rules with M3's scope.

## Disposition

**Recorded as a design-doc contradiction for the owner, per §8's "when the design is wrong: stop, quote
the line, state the reality, propose the correction."** My proposal (I have **not** applied it, because it
edits the roadmap's gate and that is the owner's call):

- `15` line 712's gate should read **every `R-6.*`, `R-7.*` and `R-8.*` ID, plus the `R-5.*` IDs whose
  implementation is in M2's scope**, with the ability-path IDs (`R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–
  `R-5.17`) explicitly assigned to **M3**, whose Read list gains `R-5`.
- Until that lands, **M2's gate condition 1 is MET for the 42 IDs M2 owns and NOT MET for 9 IDs M2
  cannot own.** I am reporting it as **partially met with the reason**, not as met.

**I am not calling M2 gate-passed on this.** A gate that cannot be satisfied by the milestone it gates is
a defect in the gate, and the honest report says so rather than quoting 42/51 as if it were 51/51.


---

# CORRECTION — the number was wrong, and one part of my reasoning with it

**Reviewer 92 (round 2) disputed my measurement. It was right, and I have corrected the record.**

I reported **42/51**. The committed checker's own semantics — *"test names are pulled from the
`it("…")` / `test("…")` first argument"* (`tests/unit/combat/rule-coverage.ts:92`) — measure **40/51**.
My ad-hoc node script counted an ID appearing **anywhere in a test file**, including **comments**. Two
IDs were credited by a comment and nothing else:

```
tests/unit/combat/zones.test.ts:2      * ... §8, `R-5.13`). Zones are ...        <- a file header comment
tests/unit/combat/health.test.ts:297   // No second death: EntityDied (the reward trigger, R-5.14) ...
```

**Measured by test name, both are uncovered.** The honest figure is **40/51 with 11 uncovered**, and
**reviewer 92's number is the one to quote.** A checker's semantics are part of the rule; measuring
around them is how a wrong number gets reported confidently.

## And the correction changes the argument, not just the number

I claimed *"every uncovered ID is an ability rule whose code M3 owns."* **That is false for two of
them.**

- **`R-5.13` — Area of effect.** Governs AoE shapes and *"every unit whose capsule intersects the shape
  takes one damage instance per tick"*.
- **`R-5.14` — On-hit / on-kill trigger ordering.** Governs the ordered emission after every damage
  instance — **the damage pipeline itself**.

Both are `src/sim/combat/**` code, and `15` line 654 puts them in **M2's scope by name**: *"`src/sim/combat/**`
(includes `combat/status-effects/**`, the effect dispatch table, and `combat/collision/**`)"*, with line
674 listing **"zones, triggers"** among the systems M2 delivers. `zones.ts` exists in the tree; the
damage pipeline is M2's headline deliverable.

**So M2 has two genuinely uncovered rules in its own code** — not a roadmap seam. My condition-1
disposition was too generous to M2, and it was too generous **because I did not check the checker's
definition of "covered" before using my own.**

## Revised position

| | Count | Owner |
|---|---|---|
| Uncovered, **ability/loadout rules** (`R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17`) | **9** | **M3's** `sim/abilities/**` — the roadmap-seam argument holds for these |
| Uncovered, **M2's own combat rules** (`R-5.13`, `R-5.14`) | **2** | **M2 — a real gap** |

**Gate condition 1 is therefore NOT merely "partially met for a reason outside M2's authority". It is
NOT MET, and two of the eleven are M2's own defect.** The seam argument survives for nine IDs; it does
not cover the other two, and I will not let it cover them by association.

**Fix dispatched as T33.** The seam question (`R-5` read by M2, implemented by M3, in neither's Read
list) still goes to the owner — but it is now a **nine-ID** question, not an eleven-ID one.

**This is the second time in this milestone that a number I measured was wrong because I measured
around the rule instead of through it.** The first was the `golden.bin` hash; the pattern is the same:
*a measurement is only as good as its agreement with the definition it claims to apply.*


---

# The nine remaining IDs — where they land, and the contradiction, stated precisely

I traced all nine (`R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17`) through every milestone, because "M3 owns
them" turned out to be only partly true.

## What the roadmap says, in three places that disagree

| Source | M2 | M3 | M4 | M6 |
|---|---|---|---|---|
| **§3.1's table, Read column** | `R-5–R-8` | `R-9–R-10` | **`R-5`** | **`R-5`** |
| **The milestone's prose `Read.` line** | `R-3/R-5/R-6/R-7/R-8/R-18` | `R-9/R-10/R-16` | `R-11` | `09`, `13` §7/§9, `02` §9.1 |
| **Write scope** | `src/sim/combat/**`, `src/sim/systems/**` | `src/sim/abilities/**` (line 395) | — | `src/render/**` |

**Three observations, each verified:**

1. **§3.1's table gives `R-5` to M4 and M6, but neither milestone's prose `Read.` line mentions `R-5`.**
   The table and the prose contradict each other inside `15`.
2. **M3 — the milestone that actually builds `sim/abilities/**` — is not given `R-5` anywhere.** Its
   table row says `R-9–R-10`; its prose says `R-9/R-10/R-16`. **The milestone that implements the ability
   system is not asked to read the ability rules.**
3. **M2's table row says `R-5–R-8` and its prose says the same**, and line 712's gate consequently demands
   every `R-5.*` have a naming test **in M2** — while M2's own scope paragraph excludes the ability
   instances those rules govern.

## So the honest statement of the gate's condition 1

- **M2 owns and covers 42 of the 51 IDs it is gated on.** Every `R-6.*`, `R-7.*`, `R-8.*` rule, plus
  `R-5.6`–`R-5.11`, `R-5.13`, `R-5.14` — the combat rules the milestone's *goal* names.
- **Nine IDs govern ability instances, cooldowns, slots, multi-hit and evolutions.** The code is
  `sim/abilities/**`, which `15` line 395 assigns to **M3** and which **does not exist yet**.
- **No milestone is both asked to read `R-5` and scoped to implement it.** M2 is asked and not scoped;
  M3 is scoped and not asked; M4/M6 are listed in the table but not in their own prose.

**This is not M2 failing. It is the roadmap assigning a rule set to a milestone that does not build it,
and not assigning it to the milestone that does.**

## Proposed correction (NOT applied — the roadmap's gate is the owner's)

1. **`15` §3.1's M2 row**: `Read` becomes `01` **R-6–R-8**, plus the `R-5.*` combat rules M2 does
   implement (`R-5.6`–`R-5.11`, `R-5.13`, `R-5.14`).
2. **`15` §3.1's M3 row**: `Read` gains **`R-5`** — it builds `sim/abilities/**` and must cover the rules
   that govern it.
3. **Line 712's gate text**: *"every `R-6.*`, `R-7.*` and `R-8.*` ID, plus the `R-5.*` IDs in the
   milestone Read list"* — once (1) narrows that list, the gate becomes satisfiable **and** stops
   silently excluding the nine.
4. **The nine IDs are then explicitly M3's**, and M3's own gate covers them.

**Until that lands, condition 1 is MET for the 42 IDs M2 owns and NOT MET for 9 it cannot own.** I report
it in exactly those words rather than quoting 42/51 as though the gate were satisfied.

## The lesson worth keeping

**A gate that cannot be satisfied by the milestone it gates is a defect in the gate** — and this one has
been quietly unsatisfiable since the roadmap was written. **It was found by measuring, not by reading the
gate and assuming it was achievable.** The same shape as `R-16.6` having no check and `15` §11.3 assuming
artifacts existed: **a document asserting a property is not evidence the property holds.**
