# M2 review round 1 — adjudication

**Frozen revision `d125690..4486045`** (70 commits, 11,731-line diff). Three reviewers dispatched as a
**batch against one frozen revision**, each on a narrow slice, each in its own worktree with the diff,
the brief and `node_modules` seeded.

**Per `AGENTS.md` §2 I adjudicated every finding against the code.** Two findings I reject; five I uphold.
Each is recorded with the quoted line, the counter-argument or the reproduction, and my own measurement.

## Round result: **NOT CLOSED** — four High findings upheld

§9: *"A review round ends when a round produces no blocker and no high finding."* This round produced
**four High findings, all verified by me independently.** So the round is **not closed** and **M2 is not
push-eligible.**

---

## Reviewer 91 — damage pipeline, hash, float policy, driver seam

| # | Item | Verdict | My adjudication |
|---|---|---|---|
| 1 | `R-6.13` stage order | PASS | **Agreed.** Re-derived the order myself earlier; both internal permutations fail 4 tests. |
| 2 | `R-16.5` hash | **FINDING (High)** | **UPHELD — verified below.** |
| 3 | `R-16.6` float policy | PASS w/ reservation (Low) | **Reservation partly rejected — see below.** |
| 4 | Driver seam | PASS w/ reservation (**Medium**) | **UPHELD and raised: verified 549/549 green under mutation.** |

### 91-2 UPHELD (High) — `Health` is hashed as 5 fields, but the record carries two more that decide future ticks

`02` §7.4.1 line 418 declares `Health` **"Yes — all fields"**. The fold declares five:

```
src/sim/hash/hashed-fields.ts:71
  Health: ["health", "maxHealth", "shield", "shieldMax", "regen"],
```

But the runtime record carries two more — verified at `src/sim/combat/health.ts:76`
(`dyingUntilTick`, `invulnerableUntilTick`) — and they are **read on future ticks**:

```
health.ts:176  return record.dyingUntilTick !== NO_TICK && nowTick <  record.dyingUntilTick;   // isDying
health.ts:185  return record.dyingUntilTick !== NO_TICK && nowTick >= record.dyingUntilTick;   // despawn
```

`R-7.5`'s i-frame window and `R-7.6`'s despawn clock both **decide a future tick** from these fields.
Two runs could therefore diverge in death timing or i-frame eligibility **while `stateHash` agrees** —
the failure mode `02` line 412 names (*"a store that affects a future tick but is not hashed lets two
runs diverge while the replay test still passes"*).

**This is the D3 class again, one layer in**: D3 was "the fold reads no store"; this is "the fold reads
the store but not all of it." **Requires a fix** (add both fields to the fold, or move them out of the
`Health` record into a hashed store). **Not the reviewer's to fix and not mine to wave through.**

### 91-3 reservation — PARTLY REJECTED, in writing

The reviewer notes `Math.pow` is rejected in `src/content` although `R-16.6` permits it *at content load*
(`R-9.5`'s XP curve is replaced by a precomputed integer table). **I reject the implication that the
lint rule is wrong**, and I accept the observation as a documentation gap:

- `R-16.6`'s ban is scoped to **sim** (*"forbidden in sim"*), and `02` §7.4 already resolves the XP curve
  by precomputing an integer table at load — so no code should need `Math.pow` in `content/` either.
- A lint rule slightly wider than the rule it enforces is **safe** (it cannot let a violation through);
  a rule narrower than its rule is the dangerous direction.
- **Upheld as Low:** if a future content-load path legitimately needs `Math.pow`, the override must be
  added deliberately rather than by widening the global ban. Recorded; no change made.

### 91-4 UPHELD (Medium) — "once per tick" is asserted but never tested

The reviewer's claim: a **once-per-batch** mutation keeps the suite green. **I reproduced it myself** —
moved `REGISTRY.run` outside the tick loop:

```
 Test Files  57 passed (57)
      Tests  549 passed (549)        <- unchanged
```

**Confirmed.** `stepSimulation`'s multi-tick semantics — the systems run **per tick**, on the same
latched input — is a real `R-2.11` claim with **no discriminating test**. This is the same shape as D2:
a seam that exists and is asserted, whose *semantics* nothing pins. **Uphold; needs a test.**

---

## Reviewer 92 — the numbers (the highest-value slice)

**Every named constant matches its rule, checked against the rule's own text** — including units:
`HOMING_TURN_RATE_RAD_PER_S=3.0`, `GRAVITY_MPSS=-22.0`, `DEFAULT_PROJECTILE_LIFETIME_S=3.0`,
`DEFAULT_PROJECTILE_MAX_LIFETIME_S=8.0`, `SPREAD_PER_EXTRA_PROJECTILE_DEG=8`, `SPREAD_JITTER_DEG=2`,
`MAX_PROJECTILES_ALIVE=900`, `DEATH_DURATION_S=0.4`, `SPAWN_IFRAME_S=0.25`,
`PLAYER_BASE_REGEN_PER_S=0.0`, `RANGE_EPSILON_M=0.05`, `POOL_ENEMY_CAPACITY=320`, and the `R-8.4`
stacking table per kind. **That is the single most reassuring result of the round** — `AGENTS.md` §1
makes the rulebook authoritative on every number, and the numbers are right.

### 92-1 UPHELD (High) — status periodic damage is dealt to the **applier**, not the status owner

```ts
// src/sim/combat/status.ts:287  (also :272 and :304)
targetHandle: instance.sourceHandle ?? (0 as EntityHandle),
// src/sim/combat/status.ts:290-294
dealDamage: (damage, element, bypassShield) => {
  hooks.dealDamageTo(instance.sourceHandle ?? (0 as EntityHandle), damage, element, bypassShield);
```

**Verified against the type's own contract.** `StatusInstance` (`status-effects/def.ts:38`) has **no
`targetHandle` field at all** — only:

```
def.ts:43   /** Who applied it; `null` for a source-less application. */
def.ts:44   sourceHandle: EntityHandle | null;
```

A status container belongs to the entity it sits on. **Burn's periodic damage must be dealt to that
entity — the container's owner — not to whoever applied it.** As written, a burning enemy's burn damage
is attributed to the **attacker**, so an attacker can damage itself, and `R-8`'s DoT is mis-targeted
across the board (Shock's arc origin and Freeze's expiry target have the same substitution at :272/:304).

**Why it survived M2's tests, exactly as the reviewer says: the tests assert amount and shield-bypass
but never the target.** That is `AGENTS.md` §6's *"a test whose result is the same under both hypotheses
is not evidence"* — and it is why the reviewer's own probe (`expected 9 to be 3`) matters more than the
suite's agreement.

**Not reachable at M2** (no production status applier yet) — but it is the **M3 seam**, and it must be
fixed before M3 builds on it. **Uphold.**

---

## Reviewer 93 — architecture, layers, test honesty (the adversarial slice)

### 93-1 UPHELD (High) — `Projectile` and `StatusEffects` unfolded, and the deferral is not in the design

The reviewer found the same class as 91-2 from the other end: `02` §7.4.1 declares both stores
`=hashed`; the fold does not read them; **and no design amendment records the deferral.** My T28 record
placed the deferral in `docs/plans/` (a plan doc, not a design doc) and asserted it in a test
(`combat-state-hash.test.ts` expects exactly `["Health"]`).

**Upheld with a correction to the reviewer's reasoning.** The *test* makes it a **checked** gap rather
than a silent omission — `02` line 412's concern — so it is not a silent omission. But **the reviewer is
right that the design docs still describe a state of the world that is not true**: `02` §7.4.1 says those
stores are hashed, and they are not. `AGENTS.md` §5 requires the doc amendment in the same change.
**So: the gap is checked but the doc is wrong, and the doc fix is owed.** Uphold.

### 93-2 UPHELD (High) — `DamageInstancePool` has no non-vacuous pool-invariant test

`AGENTS.md` §4 requires *"pool-invariant tests: allocate, release everything, assert pool length and zero
live objects."* The reviewer neutered `DamageInstancePool.release` (`damage-instance.ts:190`) and the
suite stayed green. **I reproduced it myself:**

```
 Test Files  1 passed (1)
      Tests  31 passed (31)        <- with release() neutered
```

**Confirmed — a pool-invariant test that cannot fail is exactly §4's defect.** Compare: T25's projectile
pool *does* fail when `release` is deleted (I verified 2 tests red). So the discipline exists in the
milestone and was missed on this one pool. Uphold.

### 93-3 UPHELD (Medium) — per-request allocation on the targeting hot path

Per-tick query literal + `SoAStore.get` + row spread in `src/sim/systems/targeting-system.ts`.
`AGENTS.md` §4: *"A hot path is any code reached from the fixed-timestep update … no allocation there."*
T23 claimed allocation-free scratches; this is a **different** allocation site the claim did not cover.
**Uphold as Medium** — needs the allocation moved to setup, or an explicit recorded deferral with a
measurement.

### 93-4 UPHELD (Low/Medium) — `status tickArgs` allocates per due instance while its doc claims it does not

An object + closure per due periodic instance per tick, next to a doc comment claiming *"Allocates
nothing."* **A doc comment that contradicts the code is worse than no comment** — it is the thing a
future reader trusts. Uphold; fix the code or the comment, and say which.

### 93-5 — the vacuity sweep PASSED, and that is the round's good news

Five mutations across damage stage order, hash fold, targeting tie-break, status eviction and projectile
motion order — **all five tests failed when the body was neutered**, each mutation read back from disk.
**So the core rule guards are genuinely non-vacuous.** The failures above are in the *un-owned* seams
(pool invariants, hot paths, doc/design truth), not in the rule implementations.

### 93-6 — rule coverage mechanism verified sound; the honest count is **40/51**

The reviewer measured the real 51-ID tree at **40/51** (my script says 44/51 — the difference is that I
count IDs anywhere in test text while the checker requires them **in test names**, which is the stricter
and correct reading; **the reviewer's number is the one to quote**). The 11 uncovered belong to M3/M4.
The checker is confirmed as a standalone gate (not run by `pnpm run test`), which is deliberate.

---

## Round-1 disposition

| Finding | Severity | Disposition |
|---|---|---|
| 91-2 `Health` missing 2 hashed fields | High | **UPHELD** — fix required |
| 91-4 "once per tick" untested | Medium | **UPHELD** — test required |
| 91-3 `Math.pow` in content | Low | **Partly rejected** in writing; doc gap recorded |
| 92-1 status damage targets the applier | High | **UPHELD** — M3 seam, fix required |
| 93-1 unfolded stores + stale design doc | High | **UPHELD** — doc correction owed |
| 93-2 `DamageInstancePool` vacuous invariant | High | **UPHELD** — fix required |
| 93-3 targeting hot-path allocation | Medium | **UPHELD** — fix or recorded deferral |
| 93-4 `tickArgs` allocation vs its doc | Low/Med | **UPHELD** — fix code or comment |

**Four High findings upheld, all independently reproduced by me. The round is NOT closed, M2 is NOT
push-eligible, and the four High findings are the M2.5 fix queue** alongside T26 (the harness).

**What the round confirms is working:** every rule constant matches the rulebook; the five core rule
guards are non-vacuous under mutation; the layer rules hold in both directions; the coverage checker's
mechanism is sound. **The defects are all in the seams between correctly-implemented parts** — which is
precisely where a review that only reads task-by-task would have found nothing.
