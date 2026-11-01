# M3 — design conflicts raised by workers, adjudicated

Per `AGENTS.md` §8, a worker that finds the design wrong stops and returns it. These are the ones M3 has
produced so far. **Each was adjudicated against the source, not relayed.**

---

## C-1 — `11` §5.4 forbids a `compatibleTags` form its own worked examples use

**Raised by T43. Verified by me.**

- **The rule (line 125):** *"A record that is compatible with every creature authors `["any"]`."*
- **The examples (lines 522, 543, 553):** every one authors `compatibleTags: ["element:fire", "any"]`.

**Why this matters:** a validator that accepts the mixed form admits records the stated rule forbids; one
that rejects it rejects `11`'s own examples. **The design contradicts itself, so neither choice is
"correct" — the ambiguity has to be resolved at the source.**

**T43's resolution, which I accept:** implement the **explicit rule** (reject mixing `"any"` with other
members) and author all records as pure `["any"]`, expressing element affinity through `synergyTags`
instead. **Reasoning:** `R-10.6`/`R-10.13` give `synergyTags` the affinity job, so the mixed form has no
remaining function; and a validator that enforces the *written* rule is easier to reconcile later than one
that silently permits an undocumented form.

**Owner action:** reconcile `11` §5.4's examples with its rule — either delete `"any"` from lines 522/543/553
or amend line 125 to describe the mixed form's meaning.

---

## C-2 — `11` §5.4 authors an `Attribute` record above `R-10.8`'s Attribute cap, and `R-9.11` requires it

**Raised by T43. Verified by me.**

- `R-10.8`: Attribute upgrades cap at `ATTRIBUTE_LEVEL_MAX = 10`.
- `11` §5.4 authors `fallback_heal` with **`maxLevel: 999`** as an `Attribute` record.
- **`R-9.11` explicitly requires this to work:** the fallback pool must *"always produce three valid
  entries because `fallback_essence` has no cap and no eligibility constraint"*, and lists *"(1) any
  attribute upgrade not yet at max level"*.

**T43's resolution, which I accept:** the validator **exempts `fallback: true` records from the category
cap**, and says so in a comment. **Reasoning:** `R-9.11` is a rule, and the cap exemption is the only reading
that satisfies both it and `R-10.8` — the alternative (capping `fallback_heal` at 10) makes `R-9.11`'s
guarantee false. **`R-9.11`'s guarantee is the one with a stated consequence**, so it wins.

**Owner action:** state the exemption in `11` §5.4 or `01` `R-10.8`, rather than leaving it to a validator
comment.

---

## C-3 — `fallback_essence` cannot be authored: its effect member does not exist yet

**Raised by T43. Verified by me.**

`R-9.11` names **two** fallbacks: `fallback_heal` and `fallback_essence`. `11` §5.4 records the `essence`
effect member as **`[NEW — see Deferred]`** — not yet in the `UpgradeEffect` union.

**T43's resolution, which I accept — and this is the right instinct:** it authored **only** `fallback_heal`,
and left `FALLBACK_UPGRADE_IDS` naming **both** ids so the id set is complete. **Authoring
`fallback_essence` against some other effect would invent a content shape the design has not fixed** — a
§5 scope-creep defect dressed as completeness.

**Consequence, stated plainly:** **`R-9.11`'s third fallback tier is unimplemented**, because its effect
member is deferred in the design. **T44 must handle the two-tier case and must not silently claim
`R-9.11` is complete.** This is a real gate-relevant gap, not a technicality.

---

## C-4 — closed-set declarations are duplicated across the layer boundary

**Raised by T43, and by T41 for the same reason.**

`content/keys` now declares `UpgradeStatKey` (the 20 keys of `03` §4) because **`content` may not import
`sim/combat/stats.ts`'s `StatKey`** — downward-only imports (§3). T41 recorded the identical concern for
`TargetStrategy`.

**This is the type-ownership rule (`§3`) being paid for with duplication.** The rule says *"types shared
across a layer boundary are declared at or below the lowest layer that produces them"* — so these belong in
**`core`**, not `content`. Declaring them in `content` puts them **above** `sim`, where `sim` cannot own them.

**Not resolved by T43** — `core` is outside its write scope, correctly. **Raised for a future task:** move
the closed sets to `core` so there is one declaration, not two that can drift. **A duplicated closed set is
exactly the "two copies of one rule" defect that cost M2 four rounds** — today both copies agree, and nothing
checks that they still do.
