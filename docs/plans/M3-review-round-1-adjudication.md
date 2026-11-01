# M3 review round 1 — adjudication

**Frozen revision `f1b9bbc`.** Three reviewers dispatched as a **batch against one revision**, each on a
narrow slice (§2's replacement for the M0-suspended cap). Reviewer 92 **truncated mid-investigation** and is
resumed separately.

| Reviewer | Slice | Verdict |
|---|---|---|
| 91 | `src/sim/upgrades/**` — the offer generator and its rules | **DONE** — C-5's conclusion confirmed, its **premise falsified**; 1 medium, 2 low |
| 92 | `src/sim/hash/**` — fold completeness; *find a fourth side channel* | **truncated** — resumed |
| 93 | application, level-up, XP | **DONE** — **1 blocker**, 2 medium, 1 low |

---

## BLOCKER F1 — `applyUpgrade` is unreachable in production: **UPHELD**

**Claim:** the registered `LevelUpSystem` never supplies `LevelUpContext.applySelection`, so a selection at
`LU_APPLY` is a no-op and **no upgrade is ever applied in a running game.**

**Both halves verified by me against the source.**

**Half 1 — the hook is optional and unguarded:**

```ts
// src/sim/progression/level-up.ts:72
applySelection?(run: RunProgression): void;
// src/sim/progression/level-up.ts:104
ctx.applySelection?.(run);
```

**Half 2 — the production context omits it.** `src/sim/systems/level-up-system.ts:115` builds:

```ts
const ctx: LevelUpContext = {
  getPhase: () => sim.world.run.phase,
  setPhase: (phase) => { sim.world.run.phase = phase; },
  generateOffers: (state) => { … },
};
```

**`applySelection` is absent, and `?.` makes that silent.**

**Half 3 — decisively, no production caller exists at all:**

```
$ grep -rn "applyUpgrade" src/ --include=*.ts | grep -v "apply.ts:"
src/sim/upgrades/index.ts:31:  applyUpgrade,      # a barrel re-export, not a call
```

**`applyUpgrade` is reached only from unit tests.**

### Why this is a blocker and not a medium

**M3's gate condition 2 is *"applied to the run"*.** `applyUpgrade` is implemented, tested, and correct —
**and nothing calls it.** The gate would be signed on a capability that a running game cannot reach.

**This is the same defect shape as T42's disclosure** (*"in production the `AbilitySystem` sees no slots
(idle)"*), which I recorded and T45 then fixed. **It recurred one layer up, and neither the worker nor I
caught it** — T45 wired the loadout and proved the ability fires, but **the upgrade-application seam was
never connected.**

### The mechanism defect underneath it

**An optional hook with a `?.` call site cannot fail.** The FSM's `LU_APPLY` state *means* "apply the
selection" (`05` §3.3); an absent callback turns it into a silent no-op. **The fix must make the contract
mandatory, not merely supply the missing callback** — otherwise the next context that forgets is silent
again. **This is M2's lesson for the fourth time in this milestone: narrow the hole, or remove the
expressibility.**

---

## MEDIUM F2 — XP banked at the level cap is never converted to Essence: **UPHELD**

`R-9.7`: *"XP is never lost."* `R-9.6`: at `PLAYER_LEVEL_CAP`, XP is still collected and awards Essence at
`XP_ORB_VALUE_TO_ESSENCE`. Reviewer 93 demonstrated that **overflow XP from the award crossing into the cap
is banked in `xpTotal` and never converted.**

**Both rules are stated, they are consistent, and the implementation satisfies neither at the boundary.**
Not a design ambiguity — a defect.

---

## MEDIUM F4 — `R-9.13`'s discard is keyed on a phase nothing ever sets: **UPHELD**

`R-9.13`: if the player dies while a level-up is queued, the level-up is discarded. The implementation keys
on `RUN_RESULTS`. **Verified: nothing in `src/` ever sets `RUN_RESULTS`** — it appears only as a type member
and in comments.

**So the discard is unit-testable and unreachable in production** — correct logic behind a condition that
cannot occur. The same shape as F1, at lower severity because the run-ending path is M5's scope.

---

## LOW F3 — the `R-10.8` cap guard has no failing test: **UPHELD**

Removing `apply.ts:291`'s guard leaves the suite green. **A guard with no test that fails without it is not
protected** — `AGENTS.md` §4: *"a test that still passes when the implementation body is deleted is a
defect."*

---

## MEDIUM F91-1 — `04` §8.2 contradicts itself about where synergy applies: **UPHELD**

Reviewer 91 found that **step 2** (*"multiply its **tier weight contribution** by
`SYNERGY_WEIGHT_MULT`"*) and **step 4c** (*"weight each by `s(u)`… draw uniformly over that sub-vector"*)
**describe two different distributions.** The implementation follows **4c only**, and my C-5 adjudication
**never addressed this contradiction** — it settled the walk order and stopped.

**Demonstrated with an observable card divergence at `u = 0.96`.** **Upheld.** This is a genuine gap in my
own adjudication, found by a reviewer doing exactly what an independent reviewer should.

---

## LOW F91-2 — `OfferResult` lacks the documented `streamAfter`, and the live caller shares the stream:
**UPHELD.** `04` §8.2 step 7 requires returning the advanced `STREAM_CHOICE` state *"so the caller writes it
back to the run stream"*. The implementation advances the caller's stream in place instead. **Doc-vs-code
divergence**, low because the observable behaviour is equivalent today.

## LOW F91-3 — the offer screen is not covered by the replay/determinism suite: **UPHELD.** The build's draw
is not exercised end-to-end through a replay.

---

## F91's correction to my C-5 adjudication: **PARTLY UPHELD, and it is right**

Reviewer 91 confirmed my **conclusion** (literal `R-10.5` is unimplementable; the two-walk reading is
correct) but **falsified my premise**: I justified it by *"`04` §8.2 is the declared owner of the
`generateOffers` algorithm"*, and cited §1's *"the owner wins and the consumers conform."*

**`04`'s own preamble declares `Rule IDs owned: none`.** So `04` owns a **description**, not a rule, and
**§1's owner-wins rule does not apply the way I said it did.**

**The conclusion survives on different grounds:** `R-10.5` read literally is not implementable (a CDF over
`upgradeDefId` contains no tiers), so *some* reading must be chosen, and `04` §8.2's is the only
self-consistent one. **But my reasoning was wrong and is corrected here.** A reviewer catching the
coordinator's overstated premise is the review working.

---

## Disposition

**F1, F2, F4, F3, F91-1, F91-2, F91-3 are all upheld and dispatched** (T51–T53). **None rejected.**

**`M3-gate-checklist.md` is amended:** condition 2 is **NOT MET** as of `f1b9bbc` — it becomes MET only when
F1 lands. **I had recorded it as MET, and that was wrong.** The gate is unsigned.
