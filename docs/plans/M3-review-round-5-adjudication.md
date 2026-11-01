# M3 review round 5 — adjudication

**Frozen revision `c691a47`.** One reviewer, one question attacked hard: **did T56 close the class?**

**Verdict: no — and the reviewer named the class correctly.** Five findings; **I verified three myself**,
including the HIGH.

---

## HIGH F1 — `NON_STORE_PROJECTION_SITES` is an open `Record`, and deleting a real row is silent

**UPHELD, and I reproduced it.**

**The mechanism** (`projection-sites.ts:232`) is:

```ts
} as const satisfies Record<string, ProjectionVerdict>;
```

**`Record<string, …>` accepts any key.** And its docstring at lines 170–172 claims:

> *"the coverage test asserts this set is exactly the manifests the fold consumes"*

**It does not.** The coverage test pins two names and checks `detail` is non-empty.

**I deleted the real `orb` row outright and substituted nothing:**

```
$ grep -c "^  orb:"  → 0
$ pnpm run typecheck  → 0 errors
$ vitest tests/unit/sim/hash/  → 170 passed
```

**Deleting a documented `"typed"` projection site changed nothing at all.**

### This is the fourth consecutive instance, and the pattern is now unmistakable

| Attempt | Mechanism | How it failed |
|---|---|---|
| T54 | `satisfies Record<keyof RunProgression, …>` | caught top-level fields only |
| T55 | `recordFoldFor<T>` on **3** records | 2 more records unguarded |
| T56 | enumeration of sites, anchored for stores/`World` | **non-store half is an open `Record`** |
| **T57** | must make the key set **closed** | — |

**Each fix narrowed the hole. None removed the expressibility for the half it did not address.**

**And F1's most important half is the docstring.** T56's file asserts a guarantee it does not provide —
**the same defect as the `experience-system.ts` comment T55 fixed, and the same one `AGENTS.md` §5 names.**
**A claim in a comment is a claim, and this milestone has now produced three false ones.**

---

## MEDIUM F4 — a **mirror** of the fold, outside `sim/hash`, already stale

**UPHELD and verified:** `src/app/dev/debug-trace.ts`'s `buildHashedFieldTrace` documents that it
*"walks the same domain, in the same order `sim/hash/state-hash` folds"* so a divergence can be named.

**It omits `run.runTimeS`, `run.outcome`, `run.regionIndex`, `budget.budget`, and every field tasks
51/54/56 added** — `modifiers`, `appliedSelections`, `nextModifierId`, `levelUpState`, `graceTicksElapsed`,
`pendingLevelCount`, `pendingLevelUpSelection`, `banished`, `rerollsRemaining`, `banishesRemaining`,
`essenceEarned`, `orbs`, `playerX/Y/Z`. **I checked: none of those names appear in the file.**

**So the hash-diff view cannot name a divergence in exactly the fields this whole lineage of tasks is
about.** And no test references the trace, so nothing detects the drift.

**This is the class question answered concretely.** I had been asking *"is this projection typed?"* about
code **inside `sim/hash`.** **The class is "anything that reads named fields and must match the fold"** —
and a dev-tool mirror is one.

---

## MEDIUM F5 — the class, named correctly by the reviewer

> *"a field-wise projection of a typed record/aggregate whose selected field set is written by hand (or by
> a separate list) rather than derived from the type — **including any mirror/consumer of the fold, not only
> the fold itself.**"*

**And it does not catch a new kind:** a projection reading an aggregate that is not a `World` member, a
`StoreName`, `RunProgression`, `AbilitySlots` or one of the five `recordFoldFor` records **has no home in
any `satisfies` and no test.** F1 and F4 are the concrete instances.

**What IS closed, and the reviewer verified by mutation:** the design anchors for stores and `World`
members, and the `satisfies Record<keyof …>` guards for `World`/`RunState`/`RunProgression`/`AbilitySlots`
and the five record folds. **5/5 typed rows fail the build when violated.**

---

## MEDIUM F2 / LOW F3

- **F2:** a `"typed"`-vs-`"exception"` verdict can be **silently false** — nothing checks that a row marked
  `typed` really is.
- **F3:** the anchor's parsers only match `[A-Za-z]+`, so a design store or `World` member whose name
  contains a digit or underscore is **invisible**.

**Both upheld.** F3 is low today (no such names exist) and is a latent parser defect; F2 is the same
"unchecked claim" shape as F1.

---

## The gate measurement: **CONFIRMED, with a positive control**

**Reviewer 95 re-ran it independently:**

```
PROBE95-NATURAL {"tick":3000,"slotsNull":true,"level":1,"xpTotal":0,"orbs":0,"phase":"RUN_ACTIVE"}
PROBE95-CONTROL {"xpTotal":12,"orbs":0}
```

> *"the positive control — a manually spawned elite orb collected on the player — banks **12 XP**"*

**The control varies what it claims to vary.** A 3000-tick natural run stays `slots=null`, level 1, XP 0,
while an injected orb banks 12 XP. **So M3's condition 2 is definitively
`complete-sim / unverified-in-production`** — now measured twice, by two different reviewers, with controls.

---

## Disposition

| Finding | Severity | Disposition |
|---|---|---|
| **F1** non-store sites are an open `Record`; a row can be deleted silently | **high** | **dispatched — T57** |
| **F1** the docstring claims a test guarantee that does not exist | **high** | **dispatched — T57** (fix or the comment) |
| **F4** the debug-trace mirror is stale | medium | **dispatched — T57** |
| **F2** a `typed` verdict can be untrue | medium | **dispatched — T57** |
| **F3** the anchor's parser misses digit/underscore names | low | **dispatched — T57** |
| gate condition 2 NOT MET | — | **CONFIRMED by measurement, with a control** |

**Round 5 produced a high finding, so §9's round is not closed. T57 fixes it, and round 6 reviews T57.**

**I am recording the honest expectation: this is the fourth attempt at one class.** If T57's mechanism is
again "an enumeration with an open key type", it will fail the same way. **T57's brief will require the key
set to be CLOSED, and require a test that fails when a row is deleted** — because that is the specific
experiment that has now falsified three previous attempts.
