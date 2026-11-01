# M3 review round 2 — adjudication

**Frozen revision `d3619cf`.** Three reviewers, batch, narrow slices. **This round attacked the round-1
fixes themselves**, plus the two seams round 1 did not reach.

| Reviewer | Slice | Verdict |
|---|---|---|
| 94 | **the round-1 fixes, adversarially** | round-1 blocker **CONFIRMED fixed** (independently mutated); 8 optional callbacks enumerated; **1 medium** |
| 95 | **the production seam, end-to-end** | **the next disconnected seam — 1 blocker-class chain** |
| 96 | **the offer/determinism seam** | 3 positive results with controls; **4 findings** |

---

## BLOCKER G1 — the entire XP → level-up → offer → apply chain has no production caller

**Reviewer 95's finding, and it is the same defect as F1 one layer down.** I verified both halves myself.

**Half 1 — the designed owner of XP does not exist.** `02` §5.3 row 12 requires:

> *"`ExperienceSystem` | Magnet pull, orb collection, XP thresholds, level-up entry (R-9.2, R-9.4, R-9.5,
> R-9.8)."*

**There is no `ExperienceSystem` file, and it is not in the registry.** And the only XP entry point,
`stepOrbCollection`, **has no production caller** — it appears only in its own definition and the barrel
export.

**Half 2 — the loadout has no caller either.** `startRunLoadout` is defined and re-exported, **never called.**
So `abilitySlotsFor` is `null`, and `ability-system.ts:114` early-returns:

```ts
const slots = abilitySlotsFor(sim.world);
if (slots === null) return;
```

**Consequence, stated plainly:** *a real run never earns XP, never queues a level-up, and never generates an
offer.* **M3's gate conditions 1–3 are true only in tests that hand-inject the award and the loadout.**

### Adjudication: UPHELD, and it reframes M3's gate

**This is why F1 was a blocker and not an isolated bug** — I fixed the *last* link in the chain (`applySelection`)
while the *first* links were never connected. **F1 was a symptom; G1 is the disease.**

**The distinction that matters:** T42, T45, T48, T49 and T51 each **disclosed their own limitation honestly**
— T42 wrote *"in production the `AbilitySystem` sees no slots (idle)"*, T45 pre-reported the unhashed
progression. **Every worker was accurate. The chain was never assembled, because no task owned the assembly.**

**That is a dispatch failure, and it is mine.** My M3 task plan decomposed the milestone by *rule* and by
*module*, and **no task owned "the run's XP path end to end."** Each brief said "wire it", each worker wired
its own end, and the middle was nobody's.

### Why it is a blocker for the gate

`15` §3.1's M3 gate is *"an upgrade offer is **generated**, **applied**, **persisted in-run**, and
**replayed to the same hash**."* **"In-run" is the operative word** — a chain reachable only from tests is
not "applied to the run."

**Same disposition as F1: the gate stays unsigned until the chain has a production caller.**

### But it is NOT scope creep to build it

`ExperienceSystem` is **in `02` §5.3's table and in the M3 phase mask** (`02` line 321 lists it under
`RUN_ACTIVE` only). **It is M3's own registered system, named in the design.** Building it is completing M3,
not starting M4.

**One caveat I will not paper over:** `startRunLoadout` needs creature records (`R-15.8`) that **do not
exist** (`04` §11B lists them outstanding; `content/creature` has no record type — M3's N-5). So the loadout
call site **cannot** be fully wired at M3. **The honest fix wires the XP path and states the loadout
dependency**, rather than inventing creature records.

---

## MEDIUM G2 — `R-10.4`'s fortune never reaches the draw: **UPHELD**

**Reviewer 96 found it; I verified it.** `OfferInput.fortune` exists and is read at
`offer-generator.ts:296` (`return input.fortune ?? 0`), feeding `normalizeTierWeights(..., fortune)` — that is
**`R-10.4`'s whole mechanism.**

**`buildOfferInput` never sets it** (`level-up-system.ts:82`): it returns `creatureTags`, `ownedAbilities`,
the two slot flags, `appliedCounts`, `banished`, `playerLevel` — **and no `fortune`.**

**So `R-10.4` always reads fortune 0 and the rule is inert in production.** Reviewer 96's probe: a `fortune: 5`
modifier produced a **byte-identical screen.** **The failure is silent because `?? 0` is a valid default.**

**This is the sixth instance of the dominant defect shape** — the logic is correct, the input is missing, and
nothing distinguishes "fortune is 0" from "fortune was never passed."

---

## MEDIUM G3 — `R-10.9`'s banish path does not exist: **UPHELD**

**`run.banished` is read by the generator and mutated by nothing.** The exclusion works; **nothing can ever
populate it.** So `R-9.10`'s banish half is inert.

**`R-9.10`'s reroll half too:** reviewer 96 found that the generator's comment *"a reroll passes `[]`"*
describes **a caller that was never written.** `04` §8.3's reroll re-entry does not exist anywhere in `src/`.

**Disposition: deferred, not fixed.** `R-9.10` is the *player's* choice among reroll/banish/skip, and **that
is an input-surface rule** — the L3 input service is M7's scope (M3's N-3 already records the same boundary
for the ultimate's key). **Recorded as an owed, named gap** in `05`/`04` and in the milestone record, so it
cannot widen unnoticed. **I am not building an input system in M3.**

---

## MEDIUM G4 — `04` §8.2 step 7's `streamAfter` contract is not honoured: **UPHELD**

`04` §8.2 step 7 requires the generator to take a **copy** of `STREAM_CHOICE` and return the advanced state
as `streamAfter` **for the caller to write back**. The implementation **takes the live stream and mutates it
in place**; `OfferResult` has no `streamAfter` field.

**Behaviour is equivalent today** — reviewer 96 confirmed the advance *is* folded into the `R-16.5` hash. **But
the documented seam is a doc-vs-reality divergence, and it makes a correct future reroll impossible through
the stated API** (a reroll must be able to discard a draw).

**Disposition: doc amendment, mine.** Either amend step 7 to describe the in-place contract, or note the
divergence — **and the choice interacts with G3**, since a reroll is where `streamAfter` earns its keep.

---

## MEDIUM G5 — the drawn screen is not guarded by the determinism suite: **UPHELD**

**No test in `tests/determinism/` references `STREAM_CHOICE` or a level-up draw.** So the one thing M3's gate
condition 4 is about — *replayed to the same hash* — **has no regression guard in the suite that owns
determinism.**

**Reviewer 96 did prove the property positively** (reproducible byte-for-byte across two separate processes
over 8 seeds; the stream advance is hash-folded, isolated with a same-seed control). **The property holds and
is untested.** That combination is precisely what `AGENTS.md` §3 means: *a rule with no check is a rule that
will be dropped silently.*

**Fix: land the probe as a permanent test.** Reviewer 96 already wrote it; it only needs to not be deleted.

---

## MEDIUM G6 — T51 added hash-blind authoritative state: **UPHELD**

**Reviewer 94's finding, and it is the fourth side channel.** T51 added `modifiers`, `appliedSelections` and
`nextModifierId` to `RunProgression`, and **`stateHash` does not fold them.**

**Proven with a falsifiable probe whose positive control moves the hash** — i.e. reviewer 94 verified its
instrument varies before trusting the null. **That is §6's control-variable rule applied correctly**, and it
is how this finding is credible where three earlier instruments of mine were not.

**Note the irony, which is the useful part:** T51 fixed a blocker *and introduced* the exact defect class the
milestone had just closed three times (T48, T49, T50). **The reviewer caught it because it was looking for
it.** That is the check working.

---

## Reviewer 94's enumeration: the optional-callback audit

**Eight function-typed optional callbacks in `src/sim/**`, each with a call-site verdict. None is a reachable
rule enforced by a hook nobody supplies.** Two are dormant, **both tracing to milestone-deferred wiring**
(the M4 spatial query and the post-M3 `ExperienceSystem`).

**This is the answer to the question F1 raised** — *"where else is a rule enforced by an optional hook?"* —
and it is a **negative result with an enumeration behind it**, which §2 permits and §6 requires. **Two of the
eight dormancies trace to G1**, which reviewer 95 found from the other direction. **Two reviewers converging
on the same gap from different angles is the strongest signal this round produced.**

---

## Disposition

| Finding | Severity | Disposition |
|---|---|---|
| F1 blocker (round 1) | blocker | **CONFIRMED FIXED** — independently mutated by reviewer 94 |
| **G1** XP chain has no production caller | **blocker** | **dispatched — T53** |
| **G2** fortune never reaches the draw | medium | **dispatched — T53** |
| **G6** T51's state is hash-blind | medium | **dispatched — T54** |
| **G5** the draw has no determinism guard | medium | **dispatched — T54** |
| **G4** `streamAfter` doc-vs-code | medium | **doc amendment — mine** |
| **G3** `R-9.10` banish/reroll absent | medium | **deferred to M7** (input surface), recorded |

**Round 2 produced a blocker, so §9's round is not closed.** A round 3 will review T53/T54.
