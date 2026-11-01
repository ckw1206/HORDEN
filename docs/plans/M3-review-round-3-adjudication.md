# M3 review round 3 — adjudication

**Frozen revision `0abb784`.** Two reviewers, batch, attacking **round 2's fixes**.

| Reviewer | Slice | Verdict |
|---|---|---|
| 97 | the round-2 fixes adversarially | T53's wiring **CONFIRMED**; T54's fold **SOUND**; **2 HIGH, 1 MEDIUM, 1 LOW** |
| 98 | the hash fix adversarially | fold **real and caught for new top-level fields**; **widened check FALSIFIED** with a controlled experiment; 1 flake |

---

## HIGH H1 — the XP chain is complete-sim but **unreachable in production** until M4

**Reviewer 97 confirmed it with a control, and I accept it as a finding rather than a defect:**

> *"the chain never executes in a real run because nothing spawns an orb. (a) CONFIRMED: a natural run earns
> 0 XP over 600 ticks; a seeded orb gives xp=12/level=2 (control)."*

**This is exactly the evidence I asked for** — a probe whose **control arm varies the thing it claims to
vary.** A natural run earns 0 XP; seeding one orb earns 12 XP and reaches level 2. **The experiment
distinguishes the two hypotheses.**

**Disposition: CONFIRMED, and M4's scope — not a defect.** Reviewer 97 checked the roadmap itself:

> *"This is M4 scope (`15-roadmap.md:845` puts the `R-5.14`/`R-9.3` drop in M4), so it is honest disclosure,
> not a hidden defect — but it means M3's XP chain is **complete-sim / unreachable in production until M4**."*

**That is the correct reading and it matches N-5 in my checklist.** **T53 built the system the design assigns
to M3; the orb source is the enemy-death reward step, which is M4's.** Building it here would be §5 scope
creep.

---

## HIGH H2 — gate condition 2 holds **only through test-only entry points**

**The most consequential finding of the round, and reviewer 97 states it precisely:**

> *"`applySelectedUpgrade` early-returns on null slots; in production no loadout is ever built
> (`startRunLoadout` has no caller) so nothing is applied; control with a loadout applies
> (`appliedCounts` 0→1). **Gate condition 2 'applied to the run' holds ONLY through test-only entry points**
> (`startRunLoadout` + `deliverLevelUpSelection`, both callerless in `src/`)."*

**The control is what makes this decisive:** with a loadout, `appliedCounts` goes 0→1; without, nothing.

**Disposition: UPHELD, and it changes M3's gate status.** I recorded condition 2 as MET with a named gap.
**"MET, with the application step inert in a real run" is not MET** — that is the same error I made twice
already on this very condition, and the reviewer caught the third instance.

**Condition 2 is `complete-sim / unverified-in-production`**, pending `R-15.8` creature records (M4).

---

## HIGH H3 — a per-tick allocation on the update hot path, with a comment claiming there is none

**UPHELD, and I verified it myself.** `experience-system.ts:63` says:

> *"No orbs, no work — and, crucially, **no per-tick allocation**: the stat block assembly below copies and
> sorts the modifier list, so it runs only on the ticks that actually have an orb to move or collect
> (`AGENTS.md` §4: no allocation on the update hot path)."*

**The guard only avoids the *empty* case.** `stats.ts:227` is `const ordered = [...modifiers].sort(...)` —
**a copy and a sort on every tick an orb exists.** Reviewer 97 measured **10 sorts / 10 ticks with orbs vs 0
without**, reached from `stepSimulation` via `REGISTRY → ExperienceSystem`.

**So the comment is false whenever an orb exists** — and this is the shape `AGENTS.md` §5 exists to forbid:
prose asserting a property the code does not have.

**Additionally, `Array.sort` for a gameplay-affecting order is itself §4-adjacent** — here it is a
deterministic comparator on `id`, so it is *not* a determinism defect, **but the allocation is a real §4
violation.** Fix: keep the modifier list in ascending-id order on insertion (the design's own `R-16.4`
accumulation order), so no per-tick sort is needed.

---

## HIGH H4 — the widened check **does not catch a field nested inside a folded record**

**Reviewer 98 falsified the check with a controlled experiment, and the code shows exactly why.**

**What it found:** adding `StatModifier.probe98a` — a new hash-relevant field nested inside the already-folded
`RunProgression.modifiers` — is invisible to **both** `typecheck` **and** the coverage test, and:
**two worlds differing only in that field hash identically (`17455670023703455986n`).**

**Why, read from the source:** `hashed-fields.ts:363` folds `modifiers` by **hand-listing field names**:

```ts
reader: (run: RunProgression) =>
  run.modifiers.flatMap((m) => [ m.id, m.sourceKind, m.sourceId, m.stat,
                                 m.element ?? null, m.op, m.value,
                                 m.stackGroup ?? null, m.expiresAtTick ?? null ]),
```

**A hand-written field list cannot fail when a field is added.** The `satisfies` guard catches a new field on
`RunProgression`; **it cannot see inside `StatModifier`.**

**Disposition: UPHELD.** T54's check is a real improvement — it catches new **top-level** fields, verified by
typecheck — **but it is one level too shallow.** The fix is to fold such records **field-wise from a
manifest keyed by the record type**, so adding a field to `StatModifier` is a compile error, **the same
mechanism T49 used for the manifest itself.**

**This is instance nine of the pattern, and the most instructive one:** **T54's check was itself a fix that
narrowed a hole without removing the expressibility** — precisely the failure mode this milestone keeps
producing. **The check catches what it was written against and not the class.**

---

## MEDIUM H5 — the fold iterates `Object.keys(...)` of a manifest

Reviewer 98: the fold iterates object keys, **which `AGENTS.md` §4 bans as a pattern** (object-key order).
**Here it is a module-level literal, so the order is stable** — reviewer 98 says so — **but the ban exists
because that stability is a property of how the literal is written, not of the code.** A manifest built
programmatically, or reordered, changes the hash. **Fix: fold in an explicit ascending order from a list, or
document why key order is safe here.**

## LOW H6 — a non-reproducing flake in `perf-read-guard`

Reviewer 98 observed one flake. **A flaky test in the gate is a defect in the gate** (§4's spirit: a test that
can fail for a non-rule reason trains people to ignore red). **Recorded; needs a deterministic form.**

---

## What reviewer 97 confirms as SOUND — the positive half

**T54's fold is real, verified two ways:**

> *"the fold is real (mutation moves the hash; **a hand-rebuilt pre-T54 projection is blind to a modifier
> while the real hash is not**), the `satisfies Record<keyof…>` guard plus `stateHash` walking the same map
> means **classification and folding are one object**, and the new coverage test mutates every hashed field
> both directions."*

**That is the strongest form of evidence in this milestone:** a hand-rebuilt *old* projection used as a
**control arm** to prove the new fold is doing work. **It distinguishes "the hash includes the field" from
"the hash happens to differ."**

**And `nextModifierId` is not vacuous:** reviewer 98 — *"redundant-today but not vacuous, not a defect."*
T54 folded it **deliberately**, arguing in the code that the 1:1 coupling is *"an invariant of one call site,
not a type guarantee."* **Two reviewers reached the same conclusion from different directions.**

---

## Disposition

| Finding | Severity | Disposition |
|---|---|---|
| **H1** XP chain unreachable (no orb source) | high | **CONFIRMED — M4's scope**, recorded as complete-sim |
| **H2** condition 2 holds only via test entry points | high | **UPHELD — condition 2 downgraded** |
| **H3** per-tick allocation + false comment | high | **dispatched — T55** |
| **H4** nested field invisible to the check | high | **dispatched — T55** |
| **H5** `Object.keys` fold order | medium | **dispatched — T55** |
| **H6** flake in `perf-read-guard` | low | **dispatched — T55** |
| T54's fold is real; `nextModifierId` not vacuous | — | **CONFIRMED SOUND** by both reviewers |

**Round 3 produced high findings, so §9's round is not closed.** **A round 4 reviews T55.**


---

## T55 landed at `2559792` — and Fix 2 is the strongest mechanism this milestone produced

**Integrated gate:** lint **0** · typecheck **0** · **114 files / 959 tests** · determinism **40** ·
depcruise **0** · build **0**.

### Fix 1 — the allocation is gone, and the comment is now true

`stats.ts` no longer copies and sorts. The modifier list is **kept in ascending `id` order at insertion**
(`R-16.4`'s own accumulation order), so `recomputeStatBlock` folds **in place**. The comment now describes
what the code does instead of what the author intended.

**I verified the sort is gone** (`grep '[...modifiers]'` finds only the doc comment explaining its removal).

### Fix 2 — the class is closed, not the instance. I verified it.

T55 created `record-folds.ts` with three manifests — **`StatModifier`, `AppliedUpgradeCount`, `OrbState`** —
each built by `recordFoldFor<T>()(...)` with an **exhaustiveness check**.

**I proved it works** by adding a field to `StatModifier`:

```ts
readonly probe55Field?: number;
```

```
src/sim/hash/record-folds.ts(33,3): error TS2345:
  Argument of type 'string[]' is not assignable to parameter of type 'never'.
```

**Adding a field to a folded record is now a compile error.** That is T49's mechanism applied one level
deeper, and it is the difference between H4 being *fixed* and being *narrowed*.

**T55 also kept the projection byte-identical** — the `order` tuple reproduces the old hand-written list
exactly, so the golden tape is unchanged by Fix 2. **A fix that changed every hash while claiming to be a
refactor would have been the harder thing to spot.**

### The arc of this one defect, across four tasks

| Task | What it did | Did it close the class? |
|---|---|---|
| T48/T49/T50 | moved state onto `World` and folded it | **no** — per instance |
| T54 | added a `satisfies` guard + coverage test | **no** — caught top-level fields only |
| **T55** | **`recordFoldFor<T>` exhaustiveness over each record's keys** | **yes** — verified by compile error |

**Three attempts narrowed the hole. The fourth removed the expressibility.** That is the milestone's central
lesson, and it took an independent reviewer falsifying T54's check to get there — *"the fix caught new
top-level fields and not the nested class"* was the finding that mattered.
