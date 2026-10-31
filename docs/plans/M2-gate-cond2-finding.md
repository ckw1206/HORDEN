# M2 gate condition 2 — a third pool-invariant defect, found by running the mutation I had claimed

`15` §3.1's M2 exit gate, condition 2, verbatim:

> **Non-vacuity, measurable:** for each pooled type, deleting the pool's `release` body must make the
> round-trip test **fail**. Two runs — with and without the body — and the second must be red
> (`AGENTS.md` §4's operational definition, applied to the pool invariant).

**I had previously recorded this as satisfied for the projectile pool.** Re-running it honestly, per
type, on the merged revision:

| Pooled type | Mutation | Suite result | Verdict |
|---|---|---|---|
| `DamageInstancePool` | `release` body neutered | **1 failed / 587** | **MET** — T29's fix holds |
| **`ProjectileStore.despawn`** | `this.pool.release(projectile)` removed | **588 passed / 588** | **NOT MET** |
| zone pool | — | file absent (M2 does not build zones) | n/a |

## The projectile pool's invariant does not cover the store's release path

My first mutation attempt used a regex that **did not match** the real signature, and the run showed
588/588 — which, if I had stopped there, would have "confirmed" the invariant was sound. **Reading back
the mutated source showed the mutation never applied.** That is the rule I have now needed four times:
*a mutation test is itself a claim needing verification.*

The real mutation (`projectile-store.ts:111`, `despawn`'s `this.pool.release(projectile)` deleted) leaves
the whole suite green. The reason is visible in the test:

```ts
// tests/unit/combat/projectile-pool.test.ts:57
const pool = new ProjectilePool(8);
...
pool.release(a as Projectile);     // <-- exercises ProjectilePool directly
```

**The test exercises `ProjectilePool.release`, never `ProjectileStore.despawn`.** So the pool class is
tested and **the store's wrapper around it is not** — and `despawn` is the path production actually uses
(`stepProjectile` → `despawn`). `grep -rn "despawn(" tests/` returns **nothing**: no test calls it.

**This is the same shape as the `DamageInstancePool` finding T29 fixed, one layer out**: there, the
*leaf* pool had no invariant; here the leaf pool has one and the *caller* is untested. And it is the
`R-7.6` shape from T22b — a rule enforced in one place while a second copy of the path goes unexercised.

## Fix dispatched (T31)

Add a store-level round-trip test that drives **`ProjectileStore.spawn` → `despawn` → `spawn`** and
asserts, via the *store's* surface, that the pool returns to its start count and the slot is reused with
reset fields. Prove it by deleting `despawn`'s release and pasting the **red** run with the source read
back. Then re-run the mutation for **every** pooled M2 type and paste a per-type table.

**Gate condition 2 is NOT MET until that lands.** Reported as not met, not as met-with-a-caveat.
