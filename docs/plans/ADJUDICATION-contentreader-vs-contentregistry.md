# Adjudication — `ContentReader` (L0) vs `ContentRegistry` (L1)

**Raised by:** M0 Task 5's implementer, in its `DONE_WITH_CONCERNS` report (concern 1), 2026-10-31.
**Adjudicated by:** the M1 session, against the design set — not relayed.
**Status:** **the conflict is real; Task 5's implementation choice was correct; the design set needs
one owner-level decision.** Recorded as `Q-19`.

---

## 1. The two declarations, quoted

**`10` §11 declares a method-per-record-type interface at L0:**

> `10-modules.md:1429`
> ```ts
> /** Read-only content access; the engine never writes content. */
> export interface ContentReader {
>   ability(id: AbilityDefId): Readonly<AbilityDef>;
>   enemy(id: EnemyDefId): Readonly<EnemyDef>;
>   upgrade(id: UpgradeDefId): Readonly<UpgradeDef>;
>   region(id: RegionId): Readonly<RegionDef>;
>   readonly version: string;              // CONTENT_VERSION (R-16.6)
> }
> ```

and `10-modules.md:289` lists it as an L0 `core/contracts` export, while
`10-modules.md:1374` puts it on the `World` construction seam:
```ts
  readonly content: ContentReader;
```

**`10` §3.2 declares a keyed-registry module at L1:**

> `10-modules.md:243`
> | `content/registry` | Assembles all of the above into one frozen `ContentRegistry` + version |
> `ContentRegistry`, `buildContentRegistry`, `CONTENT_VERSION` | `02` §2.3, `11` |

**These are two different shapes for the same seam**, and they are not two views of one thing:
`ContentReader` is a **closed set of named methods, one per record type**; `ContentRegistry` is a
**keyed lookup keyed by the record types' own ids**. Adding a content kind means adding a *method*
under the first and adding a *map entry* under the second — which is the difference `AGENTS.md` §3
cares about, since *"adding one is a new file plus a registry entry — it must never require editing
an existing system."*

---

## 2. Which one `createSim` actually requires — measured, and it is not ambiguous

`02-simulation.md` is the owner of `createSim`'s signature (`10` §11 defers to it: `| this doc §11,
02 §2.1 |` for the contracts row). It says:

> `02-simulation.md:67`
> ```ts
>   content: ContentRegistry;   // frozen content, versioned (R-16.8)
> ```

> `02-simulation.md:98`
> | `ContentRegistry` | Content is data, versioned, and stubbable with a minimal fixture so a unit test
> needs three items, not the whole catalogue (R-10.14, R-16.8). |

> `02-simulation.md:720`
> ```ts
>   content: ContentRegistry | FixtureSpec;  // real registry or a stub (§10.2)
> ```

> `02-simulation.md:746`
> Two modes, both through the same `ContentRegistry` interface (§2.3):

**The seam M1's `createSim(deps)` consumes is `ContentRegistry`, named four times in `02`.** So
Task 5 implemented the interface the engine actually takes, and **its choice is correct on the
owner's behalf** — the citation resolves to `ContentRegistry`, not `ContentReader`.

---

## 3. Why `ContentReader` cannot be declared at M0 — verified in the committed tree

`ContentReader`'s four methods take `Readonly<AbilityDef>`, `Readonly<EnemyDef>`,
`Readonly<UpgradeDef>`, `Readonly<RegionDef>`. Those record types live in `content/*` (`10` §3.2's
registry rows assemble the `*_DEFS` maps), and **M0 is forbidden from creating content records**
(`M0-tasks.md` Task 5 requirement 4).

Measured in the committed tree:

```
$ grep -rn "AbilityDefId\|AbilityDef\b" src/core/
src/core/ids/index.ts:15:export type AbilityDefId = string & { readonly __brand: "AbilityDefId" };
src/core/contracts/index.ts:8: * that lives in a *higher* layer (`World`, `AbilityContext`, `AbilityDef`,
```

**The `*Id` brands exist at L0 (`core/ids`); the record types do not exist at all.** So
`ContentReader` cannot be written at M0 without either inventing record types (scope creep,
`AGENTS.md` §5) or stubbing them (fake functionality, §5). **The concern is correct: it is
unimplementable at M0 by construction, not by oversight.**

---

## 4. The conflict is in `10` against itself, and `10`'s own rules say how to settle it

`10-modules.md:1429`'s "Hard rules for these types" is the tie-breaker the document supplies:

> **1. Location:** they live in `core/contracts` … **If an interface here needs a concrete type that
> lives in a higher layer, the design is wrong — hoist the *type* down to `core` or split the
> interface.**

`ContentReader` needs `AbilityDef`/`EnemyDef`/`UpgradeDef`/`RegionDef`, which live at L1 (`content`).
**By `10` §11 rule 1's own words, `ContentReader` as written is "the design is wrong"** — it is an
L0 interface whose parameter types are L1. And its own remedy is stated: hoist the type down, or
**split the interface**.

**`ContentRegistry` is the split.** It is L1, it owns the record types it returns, and it is what
`02` names. So the correction is not a coin-flip between two equals: **`10` §11's `ContentReader` is
the defective half**, by the rule `10` §11 itself states, and `10` §3.2's `ContentRegistry` is the
surviving shape.

---

## 5. What M0 Task 5 did, and whether it was right

Task 5 implemented a **generic keyed lookup** at `src/content/registry/registry.ts`, with a
re-export-only barrel, exporting `ContentRegistry`, `buildContentRegistry`, `ContentLookupResult`,
`ContentMissError`, `ContentStore`, `ContentRegistrySource`. It created **no content records and no
id unions** (requirements 4, 5).

**That is the correct smallest-reversible option under `AGENTS.md` §8**, and it is what M1 needs.
Two possibilities remain for the eventual shape, and **M0 is right not to settle them now**:

1. `ContentReader` is **retired** as a separate interface, and `content/registry` is the seam;
   consumers that want `reader.ability(id)` get it as a typed accessor over the registry.
2. `ContentReader` is **hoisted to L1** (or `core`) as a narrow read-only view **over**
   `ContentRegistry`, declared by the milestone that first has record types.

**Either way M0's module is a strict subset of both**, so it does not have to be rebuilt — which is
the property §8's "smallest reversible option" is chosen for.

---

## 6. The decision this needs, and when it is needed

**Not needed before M0's gate** — M0's choice compiles, is unused by M0's own code, and blocks
nothing. **Needed before M1 Task 3** (`createSim(deps)`), which must name the exact type of
`deps.content`.

**Recommendation (the minimal option, per §8's "if the owner does not answer before the task's next
dependency, take the minimal option and record it as the owner's call"):**

- **`content/registry` is the seam.** `createSim(deps).content: ContentRegistry`, exactly as
  `02` §2.1 line 67 states.
- **`ContentReader` is retired from `core/contracts`** with a tombstone, and `10` §11's sketch is
  **corrected to reference `ContentRegistry`** — because leaving it would keep an L0 interface whose
  parameter types are L1, which `10` §11 rule 1 calls wrong.
- **`CONTENT_VERSION`** (Task 5 concern 2) is **not authored at M0**; the registry carries
  `version` per instance. `10` §3.2's export-column entry is corrected to name the instance field,
  and the constant returns with the milestone that assembles content. **Task 5's reasoning is sound
  and its choice is the non-fake one.**

**Two secondary concerns, adjudicated:**

- **Task 5 concern 3 (barrel policy).** `10` §4.1 says a barrel carries re-exports only, and Task 3's
  modules put logic in their barrels. **`10` §4.1 is the design; Task 3 diverges from it, not the
  reverse.** Task 5 is right to split `registry.ts`, and **the divergence owed is Task 3's** — a
  minor cleanup, not a blocker. Not filing it as a finding against Task 5.
- **Task 5 concern 4 (`buildContentRegistry` vs `buildRegistry`, `FixtureSpec`).** A naming
  reconciliation that lands with content (`02` §10.2, `11` §6.5). **Not a defect, not blocking
  M1** — M1 Task 3 consumes the interface, not the builder's name.

---

## 7. Filing

- **`Q-19`** — the `ContentReader`/`ContentRegistry` conflict, its §11-rule-1 resolution, and the
  recommendation above. Appended to `docs/design/OPEN-QUESTIONS.md`.
- **`D-14`** — reserved for the owner's decision if taken before M1 Task 3; the next free ID in
  `docs/design/DECISIONS-REGISTER.md`. *(Corrected from `D-13`: this session found `D-12` had been
  allocated twice — once by this session for the handoff trigger, once by M0 for the `02` §4.1
  `gen(h)` fix. `D-12` was kept for M0's later, more specific entry and the handoff entry moved to
  `D-13`; the register's next-free pointer is now `D-14`. See that entry's renumbering note.)*
- **M0's task-5 concern is upheld**, and the M1 session's independent reading agrees with it. **No
  rework is asked of M0 Task 5.**