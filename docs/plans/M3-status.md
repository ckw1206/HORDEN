# M3 — Build system: status

**Started:** 2026-10-31, immediately after M2's implementation closed at `6765c6f`.
**Owner instruction:** *"after M1 is done, pls keep working on M2 and further milestones ... and so on."*
The owner is AFK; **M2's gate decisions are queued, not blocking M3's implementation.**

---

## Why M3 started before M2's gate was signed

**M2's implementation and evidence are complete and verified; what is open is a decision, not work.**

- Condition 1 is MET for the **42 rule IDs M2 owns** and NOT MET for **nine that belong to M3's
  `sim/abilities/**`** — and **M3 is precisely the milestone those nine rules govern.**
- So *starting M3 is the thing that makes M2's condition 1 satisfiable.* Waiting would leave both
  milestones blocked on each other.
- The other two open items are documentation decisions the owner reserves (`15` §11.5's evidence path;
  the `R-5` Read-list correction in `docs/plans/M2-M3-R5-read-list-correction.md`).

**This is not "starting the next phase early"** (`AGENTS.md` §5). M2's phase **works**: its gate conditions
2, 3 and 6 are MET, its review rounds closed with a declared residual, and its evidence is on disk. What is
unfinished is a *gate ruling*, and §8 says the coordinator takes the minimal option and records it as the
owner's call when the owner cannot answer before the next dependency.

---

## What M3 owns — 37 rule IDs, measured

| Group | Count | IDs |
|---|---|---|
| `R-9` experience, orbs, level-up, choice generation | 13 | `R-9.1`–`R-9.13` |
| `R-10` upgrades, rarity, eligibility, application, evolutions | 15 | `R-10.1`–`R-10.15` |
| `R-5` ability system (the nine M2 could not own) | 9 | `R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17` |

**M3's gate (`15` §3.1), verbatim:** *"An upgrade offer is generated, applied, persisted in-run, and
replayed to the same hash."*

---

## Running task list

| # | Task | Status |
|---|---|---|
| **T41** | Ability definitions as data + registry; the runtime instance; slots and starting loadout | **dispatched** |
| T42 | Firing path: cooldowns, interval vs cooldown, GCD, fire ordering, multi-hit | pending T41 |
| T43 | Content loader + validator + registry for abilities/upgrades/evolutions | pending T41 |
| T44 | Offer generation: eligibility, rarity walk, draw algorithm, fallbacks | pending T43 |
| T45 | Application: level-up state machine, XP/orbs, stat recompute, slot accounting | pending T44 |
| T46 | Evolutions; ultimate; summons | pending T45 |
| T47 | In-run persistence + replay to the same hash; the gate artifact | pending T46 |

---

## M3 inherits M2's standards — and one of them is a warning

`docs/plans/M3-tasks.md` carries the seven. **The most expensive one to relearn:**

> **A fix that narrows a hole has not closed it.** Every M2 fix that held made the wrong thing
> **unexpressible**; every fix that failed narrowed a hole.

**The per-entity leak took four attempts.** Round 2 released on one call site; T38 found a second path;
T39 found the release was optional; T40 found the raw `free` bypassed the queue — and only closed it by
making **freeing *is* releasing**. **Each fix was correct where it was applied and wrong about its
boundary.**

**And the coordinator's own instrument failed three times** — the last one on T40 itself, where a probe
built a handle the table had never allocated, so `free` correctly refused it and my experiment could not
distinguish "leak" from "invalid setup". **Verify the instrument before believing its reading**, not just
after.
