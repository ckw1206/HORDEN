# M5 — F4 adjudication (`11` §5.7 vs `06` §2.1)

**Finding:** `M5-KICKOFF.md` §6A **F4**.
**Task:** `task-6` (M5-T10), owner `m5-docf4`.
**Status:** **FOLDED IN — closed.** Verified independently by the coordinator.

## 1. The kickoff's claim was wrong, and the worker said so

`M5-KICKOFF.md` §6A states *"4 divergences."* **The measured count is 7 structural divergences
(≈14 at field level).** The worker measured rather than relaying the claim, which is exactly what
`M5-KICKOFF.md` §5A asks for and what §5 item 7 requires.

| # | Divergence | `06` §2.1 (owner) | `11` §5.7 (consumer, before) |
|---|---|---|---|
| D1 | rename | `id: EnemyDefId`, `displayName` | `id: string`, `name` |
| D2 | flattened | `presentation: {...}` | `modelId` alone |
| D3 | flattened + changed | `stats: { maxHealth, damage, moveSpeed, capsule, armorDR, resistances, poise, knockbackResist }` | loose `maxHealth, moveSpeed, contactDamage, radiusM, mass` |
| D4 | dropped | `drops{...}` | no `drops`; loose `dropTableId` |
| D5 | dropped | `spawn{...}` | only loose `spawnWeight` |
| D6 | dropped | `flags{...}` | **entire block absent** |
| D7 | invented + restructured | `behaviourRefs`; inline attack union `"melee"｜"ranged"｜"detonate"` | separate `EnemyAttack` decl, `kind` incl. `"aoe"`, `cadence/rangeM/telegraphS/knockback` |

**Corroboration that the owner is the implementable one:**
`src/content/enemies/types.ts:246` implements `06`'s shape
(`id/displayName/tier/presentation/stats/behaviours/attack/drops/spawn/flags`). So this was not an
aspirational owner — `11` §5.7 was simply a wrong parallel copy. **The kickoff's "4" understated the
defect by under half.**

## 2. Coordinator's independent verification (not a relay of the report)

```
$ git rev-parse HEAD:docs/design/06-enemies-bosses.md
719e5c77e41d27de2b3de5047bc0aafec502ea82
$ git hash-object docs/design/06-enemies-bosses.md
719e5c77e41d27de2b3de5047bc0aafec502ea82          ← OWNER BYTE-IDENTICAL, unedited

$ git diff --name-only
docs/design/11-content-schemas.md                  ← change confined to the consumer

$ grep -c 'interface EnemyDef' docs/design/11-content-schemas.md
0                                                  ← the parallel declaration is gone
$ grep -c 'BehaviourModule' docs/design/11-content-schemas.md
0                                                  ← no dangling type left behind
```

**One-directional, as `AGENTS.md` §1 requires:** the consumer conformed, the owner was not touched,
and the owned artifact was not widened to satisfy a consumer.

## 3. Scope disclosure — three lines outside §5.7, correctly declared

The worker disclosed 3 consequential edits rather than hiding them:

| Line | Section | Change | Why it is not scope creep |
|---|---|---|---|
| `:730` | §5.8 | `BehaviourModule[]` → `BehaviourRef[]` | `BehaviourModule` was declared **only** in the deleted §5.7 block; leaving it would dangle a type referenced nowhere |
| `:788` | §5.8a | same | same |
| `:1183` | §5.14 | `EnemyDef.dropTableId` → `EnemyDef.drops.lootTableId` | the owner's actual field name |
| `:2209` | Deferred item 7 | `eliteTierGate` **WITHDRAWN** | see §4 |

**Coordinator's verdict on the disclosure: correct.** A dangling type name is a defect introduced by
the edit; repairing it in the same change is required by `AGENTS.md` §5, not scope creep. The worker
declared it instead of burying it, which is the behaviour the contract asks for.

## 4. The withdrawal of a false defect — the most valuable part of this change

Deferred item 7 previously read: *"`EnemyDef.eliteTierGate` — `06` §6 permits elite promotion per
tier but the field that gates it is unnamed. **Owner: `06`.** **Still open.**"*

**It was never a gap.** `06` §2.1 owns the `EnemyDef` field set and has **never** declared an
`eliteTierGate` (`grep -n 'eliteTierGate\|eliteTier' docs/design/06-enemies-bosses.md` → **0
matches**). The field existed **only in the consumer's §5.7 restatement** — the consumer invented a
field and then filed the owner as being behind on it. **`AGENTS.md` §1 forbids precisely this**
(*"never widen the owned artifact just to satisfy one consumer"*). With the restatement deleted, the
phantom field went with it.

**This is the same class as `11`'s own item 5 (`AbilityDef.charges`) and item 8
(`BossMoveDef.spawnsHazardId`), both already withdrawn as false defects.** F4 is the third instance
in one document. **The pattern is worth naming for M6:** a consumer that restates its owner does not
merely drift — it *manufactures* defects against the owner and then files them as the owner's
outstanding work. Deleting the restatement removes the defect generator, not just the defect.

## 5. New finding raised by the worker — `11` §5.8, NOT actioned (correctly)

`06` §6.2 declares `EliteModifierDef` as `{ id, kind, params }`; `11` §5.8 declares
`{ statMultipliers, addedBehaviours, statusApplications, dropEscalation, minSpawnTier, exclusiveTags }`.
**A second, larger owner/consumer violation of the same class, in the adjacent section.**

The worker did **not** fix it — it was outside the assigned §5.7 scope, and the brief said to report
rather than widen (*"do not add capabilities nobody asked for"*, `AGENTS.md` §5). **That is the
correct call and it is recorded here rather than lost.** Dispatched as **`task-10`** (§6).

## Disposition

**F4: FOLDED IN (fixed).** Required by `M5-COMPLETION-CONTRACT.md` §3 §5 — *"a decision M5 must
record either way… silence is not an option."* Recorded. The disposition is not silence: it is a fix,
plus a measured correction of the kickoff's own count, plus a newly-raised sibling defect routed to
its own task.