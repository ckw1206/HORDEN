# M7.5 baseline measurement at `a6dc76b`

**Measured by:** `lead` (coordinator), before any dispatch.
**Revision:** `a6dc76b05a3ac0b685c565456768693ea913920b` (branch `dev`).
**Purpose:** G1's "re-measure B1/B2/B3 at YOUR revision" — this is the coordinator's own
independent baseline, so that no worker's later claim is graded against a number I never took.

## Command and output

```
$ pnpm exec vitest run tests/headless/classic-run.test.ts
```

```
[classic-run] after 9901 ticks: phase=RUN_ACTIVE stageState=PORTAL_SPAWNED outcome=null
  regionIndex=1 regionClearAwards=0 portalChargeTicks=0 finalGateTriggered=false
  bossEncounters=0 runTimeS=666.6666666666666
[classic-run] region 1 REGION_COMPLETE at tick 9900 (waves=5); budget is 40000
  MEASURED: no terminal state after 40000 ticks.
    the run STALLED at tick 9901 and never moved again.
    phase               = RUN_ACTIVE          (RUN_RESULTS was never entered)
    stage.state         = PORTAL_SPAWNED
    regionIndex         = 1          (of 3 — regions 2 and 3 were never loaded)
 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Duration  16.38s
```

## Dispositions at this revision — measured, not inherited

| Blocker | Disposition | The observable that decides it |
|---|---|---|
| **B1** portal charge | **LIVE** | `portalChargeTicks=0` after 9901 ticks. `PORTAL_CHARGE_TICKS_REQUIRED = 90` (`stage/portal.ts:47` → `stage-fsm.ts:197`). The fixture's tape is identically zero (`classic-run.test.ts:94` returns `move:{x:0,y:0}`), so `movement-system.ts:396`'s write lands `0` over `0`. |
| **B2** boss encounter | **STALE (all three sub-claims)** | `bossEncounters=0` is the *symptom*, but the mechanism the fixture names is absent: it cites one `run.outcome` writer at `stage-system.ts:511`; the tree has two, at `stage-system.ts:551` and `session/run-termination.ts:402`. `BossStartSystem` is registered (`registry.ts:63,224`). Re-verified by `lead` below. |
| **B3** Survival termination | **OPEN — not measured by me** | Assigned to W1 as a separate measurement. Not asserted either way here. |

## The zero-tape mechanism, re-verified at this revision

```
$ sed -n '93,95p' tests/headless/classic-run.test.ts
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
```

The writer exists and is real:

```
$ sed -n '396p' src/sim/systems/movement-system.ts
    run.playerX = clamped.x;
```

**The mechanism existing is not the observable moving.** That distinction is hazard 11 and it is
the reason this file exists rather than a sentence in a report.

## The `.get(` surface at this revision (G4's count, with its command)

```
$ git grep -c "\.get(" HEAD -- 'src/sim/**/*.ts' | awk -F':' '{s+=$NF} END {print "total:", s, "files:", NR}'
total: 131 files: 42
```

**131 across 42 files.** The handoff records `131` at `HEAD` and `ed930c7`, `133` at `25dc85f`.
A count carries its revision; this one is `a6dc76b`.

**A correction to my own first attempt, recorded because it is the milestone's own defect class:**
my first command was `awk -F: '{s+=$2}'`, which summed the `HEAD` prefix field and printed `0`.
The command ran and reported a number; the number was not a measurement. Every count below is
produced by a command whose field index was checked against raw output first.

## `hotPathAllocs` at this revision

```
$ grep -rn "hotPathAllocs" src/
src/core/perf/perf-counters.ts:48    (comment)
src/core/perf/perf-counters.ts:66    declaration
src/core/perf/perf-counters.ts:94    key list
src/core/perf/perf-counters.ts:118   initialiser  0
src/core/perf/perf-counters.ts:134   setter
src/core/perf/perf-counters.ts:149   read
src/core/perf/perf-counters.ts:217   zero
src/core/perf/perf-counters.ts:232   read
src/sim/snapshot/publish-render-snapshot.ts:292  (comment)
src/sim/systems/targeting-system.ts:173          (comment)
```

**No `+=`, no `++`, no `set(` call in `src/`.** Outside `src/`, `tests/unit/spawn/stress-scene.ts:391`
is an executable `hotPathAllocs += 0;` and `stress-scene.test.ts:144` asserts `toBe(0)` against it.

## Freeze

Per-file SHA-256 of every surface in play is recorded in `dispatch-hashes.txt`, taken at dispatch.
The revision is declared; no writer is authorised outside its named scope.
## B3 measured — Survival termination (`lead`, at `a6dc76b`)

```
$ pnpm exec vitest run tests/headless/survival-run.test.ts
[survival-run] after 43200 ticks: phase=RUN_ACTIVE outcome=null stageState=WAVE_ACTIVE
  nextSurvivalBossAtS=900 bossCycleIndex=0 bossEncounters=0 runTimeS=720
  MEASURED: no terminal state after 43200 ticks (4 boss periods).
 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
```

**B3 disposition: LIVE as a symptom** — Survival runs 43200 ticks and never reaches a terminal
state, `bossEncounters=0`, and `bossCycleIndex=0` (the cadence never advances past its initial
state). Attack 43200 = 720 s at 60 Hz.

**The symptom is not the cause.** Naming the mechanism and its production caller is Job 1's work.

**A shape worth noting, and a hypothesis to test rather than assume:** `bossCycleIndex=0` and
`portalChargeTicks=0` are the same shape — *a state field that never advances past its
initialiser*. The kickoff warns explicitly that the seams must not be assumed independent
(*"M6's terminal finding was refuted by exactly this experiment"*), so whether B1 and B3 share a
cause is a question for a counterfactual, not for reasoning.

---

## CORRECTION (lead, 2026-11-02) — my B3 hypothesis was refuted by W1's measurement

**What I wrote above, and it was wrong:** *"`bossCycleIndex=0` and `portalChargeTicks=0` are the
same shape — a state field that never advances past its initialiser... whether B1 and B3 share a
cause is a question for a counterfactual."*

**The counterfactual was run, and it refutes the hypothesis.** W1's per-tick trace of Survival:

```
F start:  nextBossAtS=0    cycleIndex=0
F t1:     nextBossAtS=180  cycleIndex=0  bosses=0
F t10801: nextBossAtS=360  cycleIndex=1  bosses=0   (runTimeS=180)
F t21601: nextBossAtS=540  cycleIndex=0  bosses=0   (runTimeS=360)
F t43201: nextBossAtS=900  cycleIndex=0  bosses=0   (runTimeS=720)
F end t60000: nextBossAtS=1080 cycleIndex=1 bosses=0
```

**The cadence IS advancing** — `nextBossAtS` steps 180 → 1080 across the run. My `bossCycleIndex=0`
reading was a **sampling artefact**: the index alternates 0/1 over a 2-member cycle, so a
single-tick sample reads 0 on even periods. **It is not stuck.** B3's cause is not B1's cause, and
I would have recorded the opposite had I reasoned instead of measured.

**This is the same failure the milestone is built around**, in its mildest form: I read one number
at one tick and inferred a mechanism. It is recorded rather than quietly deleted, because the
handoff's whole argument is that a claim's *provenance* matters as much as its content.

**B3's actual mechanism, confirmed by `lead` against source:**

- `stepSurvivalCadence` (`src/sim/systems/stage-system.ts:591`) advances the cadence and mirrors
  only `nextSurvivalBossAtS` / `bossCycleIndex` onto `world.budget` (`:614-615`).
- Its own docstring states the gap: *"**The spawned boss is not yet realised as an encounter.** ...
  **no enemy/boss entity allocation path exists in the tree**"* (`:576-585`).
- `startBossEncounter`'s only production caller is `boss-start-system.ts:170` — and `:137`
  **returns early for `"survival"`** by design (`R-1.12`). Verified by `git grep -n
  "startBossEncounter" -- 'src/**'`: the only other caller is `src/app/dev/fight-lab.ts:366`, a
  **dev lab**.

**So B3 is a MISSING CALLER, not absent logic** — the same shape as M7's seams 4, 5 and 7. The
cadence computes an advance that nothing realises.

**And whether Survival is *supposed* to have a termination path is a design question**, not a code
one: `R-1.12` gives Survival periodic bosses and no region gates. W1 flagged this as possibly
design-silent — correctly, and it is **not** a value this seat may invent (§8).

## B2 re-measured — the fixture's prose is stale, the code is live

W1's raw output, spot-checked by `lead`:

| Sub-claim | Measured at `a6dc76b` |
|---|---|
| "exactly ONE `run.outcome` writer, `stage-system.ts:511`" | **FALSE.** Two writers: `stage-system.ts:551` (`"won"`), `session/run-termination.ts:402` (`"lost"`). `:511` is `if (result.activated && ...)` inside `chargePortal` — no outcome write. |
| "`BossStartSystem` unreachable; `startBossEncounter`'s only non-test caller is `fight-lab.ts:366`" | **FALSE.** Registered at `registry.ts:63,224`, order 250 (`boss-start-system.ts:67,125`). Production caller at `boss-start-system.ts:170`. |
| "the director fills a request buffer that no drain step consumes" | **FALSE.** `drainSpawnRequests` is called at `boss-start-system.ts:132`. |

**The precise failure, which the fixture's prose hides:** `bossEncounters=0` was true on the zero
tape *because region 2 was never reached* — not because the boss path is missing. On W1's seeking
tape the path fires: `bossEncounters` 0 → 1 at tick 19893.

**So B2's symptom was an artefact of B1, and B2's mechanism is real and observed working.**
The fixture's B2 paragraph is what needs correcting — not the sim.

---

## O-2 — Survival's terminal state is DESIGN-SILENT (escalated, not decided)

**Raised by:** W1's measurement, adjudicated by `lead` against source.

**The measurement.** `stepSurvivalBossCadence` runs **correctly** — `nextSurvivalBossAtS` advances
180 → 1080 across a 60,000-tick run and `bossCycleIndex` alternates 0/1. But the **realisation half
has no production caller**: the advance is computed into `SurvivalBossAdvance` and only
`nextSurvivalBossAtS` / `bossCycleIndex` are mirrored onto `world.budget`
(`stage-system.ts:614-615`). `startBossEncounter`'s only production caller is
`boss-start-system.ts:170`, and `:137` **returns early for `"survival"`** by design (`R-1.12`).

**So B3 is a MISSING CALLER, not absent logic** — the same shape as M7's seams 4, 5 and 7.
`stepSurvivalCadence`'s own docstring admits it (`:576-585`): *"**The spawned boss is not yet
realised as an encounter.** ... **no enemy/boss entity allocation path exists in the tree**"*, and it
declines to *"invent an entity to appear complete (`AGENTS.md` §5)"*.

**Why this is a design question and not a defect to fix.** `R-1.12` gives Survival periodic bosses
and **no region gates**, so it has no portal, no gate encounter, and — so far as the rulebook states
— **no victory condition**. The design is silent on what terminates a Survival run.

**Per `AGENTS.md` §8 (*"when the design is silent"*): choose the smallest reversible option,
implement it behind the existing registry or interface, and amend the design doc in the same change
— silence is a design-doc amendment, not a licence.**

**But that is the OWNER's call, not this seat's**, for the same reason the `essence` member is
(O-1): inventing a Survival victory condition is inventing a *rule*, and `M7.5-KICKOFF.md` §6
reserves design decisions of this class. **Escalated; no worker has been authorised to add a
Survival termination path.**

**Disposition for M7.5:** carried, named, with its measurement and its owner. It does not block
closure under `M7.5-COMPLETION-CONTRACT.md` §5 (*"A carried defect named with its measurement and
its owner"*). **It does bound G1: if G1 is met for Classic but Survival remains unterminated and
design-silent, that is reported as its own per-job verdict, not blended into a single status.**

## O-3 — an absent boss `Health` row (found, self-refuted as the cause, CARRIED)

**Found by W1, at `a6dc76b`:**

```
handle=251 defId=guardian_rootbeast fsmHealth=6844.375 state=ACTIVE
  -> Health store row at boss handle 251: ABSENT
```

`startBossEncounter` (`boss-system.ts:302-319`) binds the encounter into the `Boss` store and writes
**no `Health` row** for the boss handle, while `DamageSystem` applies damage only through
`healthStoreFor(world)` (`damage-system.ts:104,141-145`). **That is costume 5 of the class table —
"a declared-but-absent store" — in `src/sim/boss/**` + `src/sim/systems/damage-system.ts`.**

**W1 then ran the counterfactual on its own finding and REFUTED it as the cause:**

```
PATCHED health row at boss handle 251 to 6844.375000000001
t19893: boss fsm.health=6844.375000000001  HealthRow.health=6844.375000000001
end t39901 stage=GATE_ENCOUNTER region=2 outcome=null bossHp=6844.375000000001
```

**Patching the missing row changes nothing** — the row never loses health because there is no damage
instance to lose it to. **A confirmed mechanism is not a confirmed cause**, and the counterfactual
is what separated the two.

**Disposition: CARRIED, not fixed.** It is a real defect, it is **not** the binding cause, it lies
outside every author's write scope (`src/sim/boss/**`, `src/sim/systems/damage-system.ts`), and
fixing it as "a fifth instance fix" is precisely what `M7.5-KICKOFF.md` §2 Job 2 forbids
(*"Do not fix a fifth instance. Enumerate the class once"*). It is copied into the Job 2 guard's
named-exclusion set so the guard's silence about it is not read as a clean bill.
