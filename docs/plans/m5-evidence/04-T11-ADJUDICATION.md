# M5 — T11 adjudication (`11` §5.8 vs `06` §6.2, `EliteModifierDef`)

**Origin:** discovered by `m5-docf4` during `task-6` (F4), **reported and not actioned** because it
lay outside that task's §5.7 write scope. `AGENTS.md` §5 forbids widening scope to fix it "while we're
here", so it was routed to its own task rather than lost or smuggled in.
**Task:** `task-10` (M5-T11), owner `m5-doc58` — a **fresh session**, not a fork of the discoverer.
**Status:** **FOLDED IN — closed.** Verified independently by the coordinator.

## 1. The owner's real shape (read directly from disk)

```
docs/design/06-enemies-bosses.md:397
interface EliteModifierDef {
  id: EliteModifierId;
  kind: "stat" | "aura" | "onDeath" | "behaviourOverride";
  params: Record<string, number | string>;
}

docs/design/06-enemies-bosses.md:403
const MVP_ELITE_MODIFIERS: EliteModifierDef[] = [
  { id: "mod_volatile",  kind: "onDeath", params: { radiusM: 3.5, damageFrac: 0.5, element: "Fire" } },
  { id: "mod_warded",    kind: "stat",    params: { armorDRAdd: 0.25 } },
  { id: "mod_frenzied",  kind: "stat",    params: { moveSpeedPct: 0.30, attackIntervalPct: -0.15 } },
  { id: "mod_summoner",  kind: "behaviourOverride", params: { addBehaviour: "summoner" } },
];
```

**Three fields, one discriminated union, one `params` bag, and a named MVP pool.**

The consumer (`11` §5.8, before) declared
`{ id, name, modelTintOverride, scaleMult, statMultipliers, addedBehaviours, addedStatusApplications,
dropEscalation, minSpawnTier, exclusiveTags }` — **a completely different record wearing the owner's
name.** Not a drift of a field or two: a parallel invention.

## 2. Coordinator's independent verification

```
$ grep -n 'statMultipliers\|minSpawnTier\|exclusiveTags' docs/design/06-enemies-bosses.md
(no output — the consumer's defining fields do not exist in the owner)

$ git rev-parse HEAD:docs/design/06-enemies-bosses.md
719e5c77e41d27de2b3de5047bc0aafec502ea82
$ git hash-object docs/design/06-enemies-bosses.md
719e5c77e41d27de2b3de5047bc0aafec502ea82          ← OWNER BYTE-IDENTICAL after both doc tasks

$ git diff --stat -- docs/design/06-enemies-bosses.md
(empty)
```

**One-directional, exactly as `AGENTS.md` §1 requires.** The consumer now cites `06` §6.2 for the
field set, the `kind` union **and** the pool, and states outright: *"this section does not restate
that shape in a second, drifting copy — the record is **cited**."*

## 3. The id-namespace collision the fix surfaced

The consumer's example record used `elite_volatile`; the owner's pool uses `mod_volatile`. These are
**different namespaces for the same thing**, and the worker caught why it matters: `elite_*` is
§5.8a's `EliteDef` namespace, so an `elite_`-prefixed *modifier* id would collide with the elite-type
namespace. The fix adopts the owner's `mod_*` ids and says so in the section. That is a genuine
correctness improvement the "cite, don't restate" resolution produced — the restatement had been
hiding a namespace collision.

## 4. The F4 pattern, now confirmed twice

**F4 (`11` §5.7 / `06` §2.1):** the consumer invented `element`, `tags`, `isFlier` and
`eliteTierGate`, and filed `06` as *being behind* on `eliteTierGate` as an open Deferred item.

**T11 (`11` §5.8 / `06` §6.2):** the consumer invented `statMultipliers`, `minSpawnTier`,
`exclusiveTags`, `dropEscalation`, `addedStatusApplications`, `modelTintOverride`, `scaleMult`.

**Both were resolved by the same one-directional move: delete the restatement, cite the owner.** And
in F4's case the phantom Deferred item was **withdrawn** — because a consumer that restates its owner
does not merely drift, it *manufactures* defects against the owner and then files them as the owner's
outstanding work.

**This is now a named pattern for M6**, and it is the reason `AGENTS.md` §1 says *"fix the consumer,
never compromise by editing both"*: editing both is what lets the invention look like a legitimate
second view. **A future milestone that finds a third instance should look for the generator, not the
instance** — `grep` for every place a design doc restates a sibling's interface instead of citing it.

## 5. Scope disclosure

The worker reported 3 lines outside §5.8 (the §5.7-adjacent `BehaviourModule`→`BehaviourRef` repairs
at `:730`/`:788` were already made by the previous task; T11 built on them without reverting). The
full `11` diff is now **133 lines changed, 1 file** — and `06` is still byte-identical.

## Disposition

**T11: FOLDED IN (fixed).** Not a carried item. Discovered, scoped, routed to its own task, executed
by a fresh session, verified independently by the coordinator.