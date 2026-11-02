# M7.5 — escalation O-1: the `essence` effect member

**Raised by:** `lead` (coordinator) on behalf of the M7.5 seat, per `M7.5-KICKOFF.md` §6
(*"Owner decisions, not the seat's: the `fix_creature` pairing, the `essence` member, and whether
M7's remaining screens land in M7 or move. **Do not act on any of them. Raise and continue.**"*)
and §10's inherited list.

**Status: RAISED, NOT DECIDED. No worker has acted on it. M7.5 proceeds without it.**

## The design line, quoted

`docs/design/11-content-schemas.md:566` (§5.4):

> The registry also asserts the R-9.11 invariants: at least one uncapped `Attribute`-category
> fallback and the two named fallbacks (`fallback_heal`, `fallback_essence`, the latter granting
> `FALLBACK_ESSENCE_AMOUNT` via a `statModifier` on the Essence run ledger — expressed as
> `{ kind: "grantTrigger", on: "onLevelUp", effect: { kind: "heal", amount: 10 } }` is **wrong**;
> the correct expression is a dedicated `essence` effect member added to §5.4's union
> **`[NEW — see Deferred]`**).

**The marker is explicit:** the member is declared `[NEW — see Deferred]`, which per `11` §3
(*"the field is marked `[NEW — see Deferred]` and listed in `## Deferred` for that sibling to
adopt"*) means it is **proposed for a sibling to adopt**, not settled. `11` §2 reinforces this:
*"the schema expresses the siblings, it does not lead them."*

## What the code actually has — measured at `a6dc76b`

The union the member would join is `src/content/upgrades/types.ts:51-67`, `UpgradeEffect`:

```
statModifier | abilityUpgrade | grantAbility | grantPassive | behaviourOverride
             | grantTrigger   | evolution
```

**Seven members. No `essence` arm.**

```
$ grep -rn "FALLBACK_ESSENCE_AMOUNT" src/
(no output — the constant exists nowhere in src/)

$ grep -rn "kind: \"essence\"" src/content/
(no output)
```

**So this is not a live defect breaking a gate.** Nothing in `src/` references either the constant
or the member, so no run, test or validator is currently blocked by its absence.

## Why this is the owner's and not the seat's

`AGENTS.md` §1: **the rulebook wins on every number**, and `11` §5.4 is not the owner of the upgrade
union's expressive surface — `04` §7.3 is cited in the code comment as the union's owner
(`src/content/upgrades/types.ts:46`: *"The tagged union of upgrade effects (`04` §7.3, `11` §5.4)"*).
Defining an eighth arm is a **design decision about the upgrade system's expressive surface**, made
in a document that declares itself a consumer, for a mechanic (Essence) that is **M8's subject and
explicitly not started** (`M7.5-KICKOFF.md` §5 non-goals: *"Any M8 work. Persistence, Essence, save
envelopes — not started."*).

`11` §5.4 also carries a direct precedent for why this is not taken unilaterally:
**Escalation E-1** (`11:214`) — *"If the owner wants the type renamed... that is a six-document
coordinated rename... **not a change this document may make unilaterally**. It is recorded in
`## Deferred` and is **not** done here."*

## The three questions for the owner

1. **Adopt the member?** Add an eighth arm to `UpgradeEffect` — shape, and whether it lands in
   `04` §7.3 (the union's owner) with `11` §5.4 conforming, or in `11` §5.4.
2. **Or defer it to M8?** Essence is M8's subject; the constant `FALLBACK_ESSENCE_AMOUNT` has no
   value anywhere in the repo, so adopting the member would also require inventing a number —
   which is a **rulebook gap** (`AGENTS.md` §1: *"If prose needs a value that has no ID, that is a
   rulebook gap — raise it, do not inline the number"*).
3. **Hold the R-9.11 fallback assertion?** `11:566` states the registry *"asserts"* two named
   fallbacks including `fallback_essence`. If the member is deferred, is that assertion deferred
   with it, or is it currently absent from the validator and therefore an unenforced claim (§3:
   *"a rule with no check is a rule that will be dropped silently"*)?

## Disposition for M7.5

**Carried, not closed.** It is not on M7.5's gate (G1–G4), it blocks nothing in `src/`, and the
kickoff forbids acting on it. Recorded here so the handoff can name it with its measurement and its
owner, per `M7.5-COMPLETION-CONTRACT.md` §5 (*"A carried defect named with its measurement and its
owner"* does not block closure).