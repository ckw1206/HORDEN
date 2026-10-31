# The `R-5` Read-list contradiction — a correction for the owner to approve

**Status: proposed, NOT applied.** The gate text is the owner's. This document states the measured
contradiction, the evidence, and the minimal correction. It blocks nothing about M3's *implementation*,
but M3 is the milestone the nine rules belong to and is **not pointed at them**.

---

## 1. The measured contradiction

`15-roadmap.md` describes who reads `R-5` in **three places that disagree.**

| Source | M2 | M3 | M4 | M6 |
|---|---|---|---|---|
| **§3.1's table, Read column** | `R-5–R-8` | `R-9–R-10` | **`R-5`** | **`R-5`** |
| **The milestone's prose `Read.` line** | `R-3/R-5/R-6/R-7/R-8/R-18` | `R-9/R-10/R-16` | **`R-11`** (no `R-5`) | **`09`, `13` §7/§9, `02` §9.1** (no `R-5`) |
| **Write scope** (line 394) | `src/sim/combat/**`, `src/sim/systems/**` | **`src/sim/abilities/**`** | — | `src/render/**` |

Two observations, both verified by reading the lines:

1. **§3.1's table gives `R-5` to M4 and M6; neither milestone's prose `Read.` line mentions `R-5`.**
   The table and the prose contradict each other inside `15`.
2. **M3 — the milestone that builds `sim/abilities/**` — is not given `R-5` anywhere.** Its table row says
   `R-9–R-10`; its prose says `R-9/R-10/R-16`. **The milestone that implements the ability system is not
   asked to read the ability rules.**

## 2. Which nine IDs, and why they are M3's

`15` line 712's gate demands **every `R-5.*` ID have a naming test in M2.** M2 covers 42 of its 51 gated
IDs; the nine it does not are, verbatim from `01-core-rules.md`:

| ID | Title |
|---|---|
| `R-5.1` | **Ability slots** |
| `R-5.2` | **Starting loadout** |
| `R-5.3` | **Attack interval vs cooldown** |
| `R-5.4` | **Global cooldown** |
| `R-5.5` | **Fire ordering** |
| `R-5.12` | **Multi-hit abilities** |
| `R-5.15` | **Ultimate** |
| `R-5.16` | **Summons** |
| `R-5.17` | **Ability cooldown persistence** |

**Every one is ability-system state**: slots, loadout, trigger semantics, global cooldown, fire order,
`ticks: n` multi-hit, the ultimate slot, summons, and cooldown persistence across level-up and region
transitions. **Their implementation is `src/sim/abilities/**`, which `15` line 395 assigns to M3 and which
does not exist yet.** `R-5.13` (Area of effect) and `R-5.14` (trigger ordering) *were* the two exceptions —
M2 implemented both in T33.

**So the gate is unsatisfiable by the milestone it gates, and has been since the roadmap was written.**
M2 is asked to test rules whose code it is forbidden to write.

## 3. Proposed correction — three edits, all in `15`

1. **M2's `Read.` and §3.1 row:** `R-5–R-8` → the `R-5.*` rules M2 actually implements
   (`R-5.6`–`R-5.11`, `R-5.13`, `R-5.14`), plus `R-6`, `R-7`, `R-8`.
2. **M3's `Read.` and §3.1 row:** add **`R-5`** — it builds `sim/abilities/**` and must cover the rules
   that govern it. (This is the substantive fix: today M3 implements the ability system without being
   pointed at its rulebook section.)
3. **Line 712's gate text:** *"every `R-6.*`, `R-7.*` and `R-8.*` ID, plus the `R-5.*` IDs in the
   milestone's Read list."* With (1) narrowing that list, the gate becomes satisfiable **and** stops
   silently excluding nine rules.

**Nothing in `01-core-rules.md` changes.** Only `15`'s Read lists and one gate sentence. IDs are untouched,
so no citation breaks.

## 4. What I did instead of applying it

**I did not edit the gate** — it is the owner's artifact and `AGENTS.md` §7.1 reserves the milestone gate
to them. I:

- **recorded the measured position honestly**: M2's condition 1 is *"MET for the 42 IDs M2 owns, NOT MET
  for 9 it does not"*, never *"42/51, effectively met"*;
- **traced all nine IDs to their rules** rather than asserting ownership by association (which is exactly
  the error that made my first coverage claim wrong);
- **carried it into `M2-handoff.md` §4.1** as a decision for the owner;
- **and will dispatch M3 with `R-5` in its brief regardless**, because a worker reading nine rules it was
  not officially assigned is a smaller defect than a worker implementing them silently.

## 5. The general lesson

**A gate that cannot be satisfied by the milestone it gates is a defect in the gate.** This one was found
by *measuring coverage and then asking why nine IDs were missing* — not by reading the gate and assuming
it was achievable. **A document asserting a property is not evidence the property holds**, which is the
same lesson as `R-16.6` having no check, `15` §11.3 assuming artifacts already existed, and `15` §11.5
naming a path the tool never wrote.
