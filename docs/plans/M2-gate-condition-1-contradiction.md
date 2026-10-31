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
