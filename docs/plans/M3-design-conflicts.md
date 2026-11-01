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


---

## C-5 — `R-10.5`'s sentence is ambiguous; `04` §8.2 is the owner and settles it

**Raised by T44, adjudicated by me against both texts. T44's reading is CONFIRMED.**

**The two texts:**

- **`R-10.5` (rulebook):** *"…draw uniform `u ∈ [0,1)` from `STREAM_CHOICE`, **walk the cumulative
  distribution in ascending `upgradeDefId`**, take the first tier whose cumulative ≥ u, then within that
  tier draw uniformly among its eligible upgrades by ascending id."*
- **`04` §8.2 step 4b (the algorithm's declared owner):** *"walk **tiers in ascending tier order**
  (Common→Rare→Epic→Legendary) accumulating `p(t)` until cumulative ≥ `u`"*, and **step 4c**: *"within the
  chosen tier, build its eligible members **sorted by ascending `upgradeDefId`**."*

**The defect in `R-10.5`:** it says *"walk the cumulative distribution in ascending `upgradeDefId`"* and then
*"take the first **tier**"*. **A cumulative distribution over `upgradeDefId` has no tiers in it** — the two
clauses describe different walks. The phrase *"in ascending `upgradeDefId`"* has been attached to the wrong
step; it belongs to 4c, where `R-10.5`'s own next clause puts it again (*"by ascending id"*), stating it
twice for the within-tier walk and never once for the tier walk.

**Adjudication: T44's implementation is correct.** Reasons, in precedence order (`§1`):

1. **`04` §8.2 is the declared owner of the `generateOffers` algorithm**, and its step 4b is **unambiguous**
   (*"ascending tier order (Common→Rare→Epic→Legendary)"*). §1's rule is *"the owner wins and the consumers
   conform"*, and `R-10.5` is here a **consumer** of an algorithm `04` owns.
2. **`R-10.5` read literally is not implementable** — the walk it names cannot produce a tier.
3. **This is not a number**, so §1's *"the rulebook wins on every number"* does not reach it. `R-10.5`'s
   numbers (uniform `u`, remove-and-repeat) are all honoured exactly.

**T44 also resolved a second `R-10.5` reading correctly:** within-tier, the draw is weighted by the `R-10.13`
synergy scalar `s(u) ∈ {1, 1.5}` (4c), not plain-uniform as the word *"uniformly"* alone suggests. **A plain
uniform draw would make `R-10.13` unobservable** — the synergy multiplier could never affect an outcome —
so `04` §8.2 is the only self-consistent reading.

**Both orderings are protected by separate mutation-proving tests.** **Owner action:** amend `R-10.5` to
match `04` §8.2 — move *"in ascending `upgradeDefId`"* from the tier walk to the within-tier walk, and state
the tier order.

---

## C-6 — the balance constants have no declared home

**Raised by T44.** `R-10.3`'s weights, `FORTUNE_WEIGHT_COEF`, `SYNERGY_WEIGHT_MULT` and `CHOICE_COUNT` have
**no existing declaration site**, and `content/upgrades/constants.ts`'s own note says balance constants belong
in **`content/balance`** — which **does not exist.**

**T44's resolution, which I accept:** declare them once in `src/sim/upgrades/constants.ts`, **each cited to
its rule ID, with no number restated at a use site.** **The eventual home is `content/balance`; moving them
is a separate change** — creating that directory inside this task would be §5 scope creep.

**Owner action:** decide whether `content/balance` is created (and by which milestone).

---

## C-7 — `R-9.11` tier (3) is blocked, and `05` §4.6 claims it always succeeds

**Raised by T44, extending C-3.** `05` §4.6 claims the offer screen **always** has `CHOICE_COUNT` entries.
**That claim depends on `fallback_essence`, which does not exist.**

T44 implements tiers (1) and (2) and reports the remainder in `OfferResult.unfilled`. **With the shipped
catalogue the shortfall cannot occur** — uncapped attributes exist from run start — **but the honest
degenerate result differs from `05` §4.6's unconditional claim.**

**This is now a three-way dependency, and I am recording it as a gate-relevant gap:**

| Claim | Depends on | Status |
|---|---|---|
| `R-9.11`'s three-tier ladder | `fallback_essence` | **tier 3 unimplemented** |
| `05` §4.6's "always `CHOICE_COUNT`" | `fallback_essence` | **not guaranteed in the degenerate case** |
| `11` §5.4's `essence` effect member | a design decision | **`[NEW — see Deferred]`** |

**The chain terminates in one deferred design member.** **Owner action: define the `essence` effect member**
— that single decision unblocks all three.


---

## C-8 — `04` §8.2 weights synergy **twice**, in two different steps

**Raised by reviewer 91 in M3's round-1 review. I verified it, and it is a gap in my own C-5 adjudication.**

**The two steps, verbatim:**

- **Step 2 — *"Apply synergy weighting (before normalisation).** For each eligible upgrade… multiply its
  **tier weight contribution** by `SYNERGY_WEIGHT_MULT` (R-10.13)."*
- **Step 4c — *"within the chosen tier, build its eligible members sorted by ascending `upgradeDefId`,
  weight each by `s(u)` (default 1), draw uniformly over that sub-vector…"*

**These are two different distributions.** Step 2 multiplies the weight that determines the **tier**
probability `p(t)` — which step 3 then normalises. Step 4c weights **within** the chosen tier, after the
tier is already picked. **Applying both means a synergy-tagged upgrade is multiplied twice**, at two
different levels of the draw.

**The implementation follows step 4c only.** Reviewer 91 demonstrated an **observable card divergence at
`u = 0.96`** — so this is not a pedantic distinction; the two readings produce different screens.

### Why my C-5 adjudication did not catch this

**C-5 settled the *walk order* and stopped.** Having resolved the ordering contradiction, I treated §8.2 as
internally consistent and did not re-read its other steps against each other. **The defect was in the
document I had just finished adjudicating, four lines away from the sentence I fixed.**

**That is the same failure I made in M2's round-2 closure** — I verified the fix in front of me and did not
ask *where else this applies*. **A review round found it both times.**

### Which reading is right

**Step 4c, for these reasons:**

1. **`R-10.13` states the mechanism once:** *"an upgrade whose tag matches an already-owned upgrade's tag
   receives `SYNERGY_WEIGHT_MULT = 1.5` **on its weight**, applied before normalization."* **"Its weight" is
   the upgrade's weight** — and an upgrade's weight lives in the within-tier draw.
2. **Step 2's *"tier weight contribution"* is a phrase that appears nowhere else** in either document,
   whereas `s(u)` is *defined* in step 4c's own terms.
3. **A tier-level multiplier would change the rarity distribution** — making synergy luckier *rarity* — while
   `R-10.13` frames it as *"synergy weighting"* on the upgrade. **`R-10.4` already owns rarity shifting, and
   it is fortune's job, not synergy's.** Two separate rules for one effect is the defect.
4. **`R-10.13`'s last sentence — *"Tags do not gate eligibility"* —** concerns eligibility, so it does not
   settle this; but it does confirm the rule is about weighting, not tier probability.

**T44 implemented 4c and cited it in code. That was correct.** But **it did not flag that step 2 says
something different**, and C-5 should have.

### Owner action

**Amend `04` §8.2 step 2** to remove the tier-level multiplication (or state explicitly that it is
descriptive of 4c and not a second application). **As written, a literal implementation weights synergy
twice.**

### The general lesson, stated once more

**Adjudicating one contradiction in a document does not make the rest of the document consistent.** C-5 was
a correct adjudication of the walk order that left the reader — me — with false confidence in §8.2 as a
whole. **Reviewer 91 read the same section with no such confidence and found the next contradiction
immediately.**
