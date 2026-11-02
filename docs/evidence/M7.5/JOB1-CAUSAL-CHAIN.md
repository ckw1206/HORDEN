# M7.5 — the causal chain to G1, measured

**Author:** `lead` (coordinator). **Revision:** `a6dc76b` + the authored working tree.
**Why this file exists:** Job 1's four numbered steps require that *for each remaining stop, the
mechanism and its production caller are named* — and that **each candidate condition is injected,
re-measured, and what actually changes is reported**. This is that report.

## The headline

**G1 cannot pass at this milestone, and the reason is a dependency chain, not a single defect.**
Four links were measured; three were *assumed to be independent* before measurement and are not.

```
fixture runs creatureId "fix_creature"
  -> findCreatureLoadout returns undefined            [link 1 — measured]
  -> publishStartingLoadout returns null
  -> AbilitySystem returns at `slots === null`        (ability-system.ts:122)
  -> NOTHING EVER FIRES

even with a REAL creature id (link 1 repaired):
  emberling + stub registry -> slots=active=4, one armed instance, auto=true
  -> but planFires requires a resolved TARGET          [link 2 — measured]
  -> slotHasTarget -> targetHandleFor -> needs a `Target` row
  -> TargetingSystem writes a Target row only when there are CANDIDATE ENEMIES
  -> BLK-C: zero enemies are ever spawned              [link 3 — measured]
  -> NO TARGET EVER RESOLVES
  -> maxDamageQueue = 0 for the whole run
  -> no enemy or boss can take damage
  -> R-1.11(a)'s victory is unreachable at ANY tick count
```

## Link 1 — measured

```
$ pnpm exec vitest run tests/headless/_w1scratch/slots2.test.ts
fix_creature: slots=NULL
emberling:    slots=active=4
```

`CREATURE_LOADOUT` (`start-loadout-caller.ts:69-76`) is a hardcoded 3-row production literal —
`emberling`, `aquafin`, `thornback`. `findCreatureLoadout` (`:83-89`) linear-scans **that literal
and nothing else**. The fixture's `fix_creature` (`classic-run.test.ts:190,275,316`;
`survival-run.test.ts:196,298,352`) matches no row.

**Verified by `lead`:** a fixture **cannot** satisfy the lookup by declaring
`creature("fix_creature", …)` via `tests/harness/content-fixture.ts` — the lookup never consults
fixture content. This rules out the middle path and leaves only "name a declared creature".

## Link 2 — measured, and it is the finding that changes the plan

**Option A was authorised by the owner on the expectation that it makes the firing path live. It
does not, and the measurement says so:**

```
$ pnpm exec vitest run tests/headless/_w1scratch/optA.test.ts   (W1's experiment, re-run by lead)
emberling+stub: slots=active=4
  slot=0 defId=cinder_bolt auto=true
  slot=NULL ...
emberling+stub: maxDamageQueue=0 ticksWithCooldownActive=198
```

**`slots` moves from NULL to 4, the ability arms with `auto=true`, its cooldown ticks for 198
ticks — and the damage queue stays 0.** So W1's earlier statement that repairing link 1 makes
*"all three downstream stops become reachable questions rather than foregone stalls"* **is not
supported by this measurement.** The ability is armed and still produces nothing.

**The mechanism, read from source and confirmed:** `ability-system.ts:148` calls
`planFires(slots, hasTarget)`; `hasTarget` resolves to `hasResolvedTarget` (`:147,199-201`) →
`slotHasTarget` (`targeting-side.ts:150-152`) → `targetHandleFor(sim, slotIndex) !== null` — i.e.
**a `Target` row must already exist**. `TargetingSystem` (order 600) writes that row from resolved
candidate enemies. With no enemies, no candidate resolves, no `Target` row is written, and
`planFires` returns empty forever.

**Not the cause, checked and excluded:** `ABILITY_BY_ID` (`ability-system.ts:63`) is built from the
**production** `ABILITY_DEFS` (`content/abilities/index.ts:70+`), which **does** contain
`cinderBolt`/`cinder_bolt`. So the def lookup succeeds; the blocker is the missing *target*, not a
missing *def*. A wrong diagnosis here would have sent a worker to declare fixture abilities that
were never consulted.

## Link 3 — BLK-C, and TRAP 1 arriving exactly as warned

Zero enemies are spawned. The kickoff's TRAP 1 says this is separately true and **not sufficient**.
The measurement now shows the stronger, more precise relation: **BLK-C is not merely insufficient,
it is UPSTREAM of the firing path.** Repairing the loadout without repairing spawning produces an
armed ability with nothing to shoot.

**TRAP 1's warning, confirmed the hard way:** a worker dispatched to "make an enemy spawn" would
still not pass the gate (the player must also reach and hold a portal radius), and a worker
dispatched to "fix the loadout" **also** does not pass it. **They are dependent, not independent** —
which is the kickoff's own §2 Job 1 step 4: *"Do not assume the seams are independent."* M6's
headline finding was refuted by exactly this experiment. **This is the third time in this project
that an assumed-independent seam pair turned out to be ordered.**

## What this means for G1

| Question | Answer at `a6dc76b` |
|---|---|
| Does a Classic run reach a terminal `RunResult`? | **No.** |
| Is the block one defect? | **No — it is a chain of at least three.** |
| Is the `fix_creature` pairing the binding cause? | **It is the FIRST link, not the last.** Repairing it alone moves `slots` NULL→4 and leaves the damage queue at 0. |
| Is BLK-C the binding cause? | **It is the SECOND link.** Repairing it alone leaves the loadout broken and nothing firing. |
| Can G1 pass by repairing any single link? | **No. Measured, not reasoned.** |

**G1's honest disposition is therefore NOT MET**, and the reason is a chain whose links are ordered.
Fixing links 1 and 3 together is *necessary*; whether it is *sufficient* is **not shown** — link 4
(whether the damaged boss can actually die and terminate the run) has not been measured, and W1's
own self-refuted finding (the absent boss `Health` row) sits there as an open carry.

## The counterfactual discipline this file records

**W1 refuted its own finding.** It discovered an absent boss `Health` row — a real defect — then
patched it and measured that **nothing changed**:

```
PATCHED health row at boss handle 251 to 6844.375000000001
end t39901 stage=GATE_ENCOUNTER region=2 outcome=null bossHp=6844.375000000001
```

**A confirmed mechanism is not a confirmed cause.** That is `AGENTS.md` §6, and it is the single
most valuable thing in this milestone's evidence: the finding that *looked* like the answer was
measured, and rejected as the answer, by the person who found it.

**`lead`'s own error, recorded:** I hypothesised in `BASELINE-MEASUREMENT.md` that B1 and B3 shared
a cause because both showed a state field reading `0`. W1's per-tick trace refuted it —
`bossCycleIndex` **alternates** 0/1 on a 2-member cycle, and my reading was a single-tick sampling
artefact. **I read one number and inferred a mechanism.** The correction is in that file rather than
deleted from it.
---

# CORRECTION (lead, 2026-11-02) — LINK 3 IS REFUTED. My chain was wrong.

**W4 refuted link 3 by measurement, and I reproduced its refutation myself before recording this.
The chain above was authored by me and it is wrong at link 3. It is corrected here rather than
deleted, because the way it is wrong is the milestone's own defect class.**

## What I claimed, and what is actually true

**I claimed:** *"BLK-C: zero enemies are ever spawned → no target ever resolves → no damage → no
terminal RunResult."*

**Measured, by `lead`, on a ZERO tape with `emberling`:**
```
$ pnpm exec vitest run tests/headless/_leadlink3.test.ts   (lead's own probe, deleted after)
slots=active=4
t=4000  enemies=84   target=41
t=8000  enemies=249  target=80
t=12000 enemies=250  target=82
RESULT firstTargetTick=666 ticksWithTarget=11335
```
**Enemies spawn. A `Target` row resolves at tick 666 and is present on 11,335 of 12,000 ticks.**

**W4's run of the same question agrees exactly:** `firstTargetTick=666 ticksWithTarget=11335
enemies=250`. **One configuration, reproduced three times** — by W4, by me, and by an independent
reader (`r5`'s report, `docs/plans/M7.5-review-job1-evidence.md`).

> ***[corrected 2026-11-02, on review finding F1]* This paragraph said *"Two independent
> measurements, same numbers."* That overstates the experiment and is wrong as written: all three
> runs use the SAME seed (`0xc1a5_51c0`), the SAME fixture and the SAME zero tape, so their
> agreement is a **determinism check, not independent replication** — it shows the measurement is
> stable, not that it holds on a different configuration. **The refutation still stands** (the
> numbers reproduce and the source path is verified line by line), but the characterisation was
> stronger than the evidence. **A second seed was NOT run, and this correction does not claim one
> was.** The reviewer who raised this found it in the sentence *asserting* the strength of the
> evidence — which is this milestone's defect class, committed by the coordinator in the document
> correcting the coordinator.***

## How I got it wrong — and why it is this milestone's defect class

**I took a reading at `fix_creature` and attributed it to the wrong link.** With link 1 broken,
nothing fires; I observed `maxDamageQueue=0` in that configuration and concluded enemies never spawn.
**The cause was link 1, and I named link 3.** `bossEncounters=0` was the same mistake M7's fixture
made about B2 — and **`BASELINE-MEASUREMENT.md:172-176` already carries my own correction of that
exact error for B2.** I made the error a second time, in a new document, one section after correcting
it.

**This is `AGENTS.md` §6's "a confirmed mechanism is not a confirmed cause", and it is the third time
in this milestone that an assumed link in the chain was refuted by running the counterfactual.** The
kickoff warns about it explicitly: *"Do not assume the seams are independent."* My chain asserted
three ordered links; **two of the three are now refuted by measurement** (link 2's sufficiency, and
link 3 outright).

## The real chain — four links, not three

```
LINK 1  fixture runs creatureId "fix_creature" -> no loadout -> slots === null -> nothing fires
        [MEASURED — W1, confirmed by lead]                    ... TRUE, and Option A repairs it
LINK 2  planFires needs a resolved target            [MEASURED — still true as a MECHANISM,
                                                      but NOT binding: with a real creature id
                                                      targets DO resolve from tick 666]
LINK 3  "zero enemies spawn"                         [*** REFUTED — SEE ABOVE ***]
LINK 4  THE BINDING STOP, which my chain never named:
        the gate boss binds at handle 253 with NO Enemy row, NO Transform row,
        NO Health row, and NO spatial-hash entry
        -> TargetingSystem builds candidates ONLY from the Transform-fed hash
           (targeting-system.ts:76 -> collision-system.ts:50-66)
        -> the boss can never be targeted, can never be damaged
        -> its FSM health is frozen at 6844.375 for 40,000 ticks
        -> GATE_ENCOUNTER never clears, R-1.11(a) is unreachable
```

**MISSING CALLER, not absent logic** — the distinction the kickoff names as having decided every
seam in this project. `startBossEncounter` **exists, is registered, is called**
(`boss-start-system.ts:170`), and **does** fire: the boss is spawned and is in the `Boss` store.
What has **no caller** is any step that materialises the boss as an *entity*.

## Correction to O-3, which vindicates W1's refutation

O-3 records an absent **`Health`** row at handle **251**. At this revision the gate boss is at
handle **253** — and **three** rows are absent (Enemy, Transform, Health), not one; 251 carries a
live 12-HP *enemy* row. **W1 patched the `Health` row, measured no change, and correctly refused to
call it the cause.** This result *explains* that: with **no `Transform` row** the boss is unreachable
by targeting regardless of its health, so **O-3's counterfactual was run against the wrong half of
the pair.** W1's refusal was right; the reason is now named.

## The standing lesson, stated once

**A chain of assumed links is a hypothesis with a counterexample waiting.** Of the three links I
asserted, **two did not survive being measured.** The correct method — the one W4 used, and the one
the kickoff's Job 1 step 4 prescribes — is to **inject each candidate condition and report what
actually changes**, not to reason from the previous link.
