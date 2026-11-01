# M3 — owner decisions required

**Format:** each item states the design line, the measured reality, the smallest reversible option I would
take, and what it blocks. Per `AGENTS.md` §8, **if the owner does not answer before the task's next
dependency, I take the minimal option and record it as the owner's call.**

---

## O-1 — Define the `essence` effect member. **One decision unblocks three claims.**

**Highest-value decision in this milestone.** It blocks `R-9.11` tier 3, `fallback_essence`'s authoring, and
the `R-9.6`/`R-9.7` cap-conversion path — three separate unmet rules, all tracing to one undefined member.

**The design line** (`11` §5.5, line 566), verbatim:

> *"the two named fallbacks (`fallback_heal`, `fallback_essence`, the latter granting `FALLBACK_ESSENCE_AMOUNT`
> via a `statModifier` on the Essence run ledger — expressed as `{ kind: "grantTrigger", on: "onLevelUp",
> effect: { kind: "heal", amount: 10 } }` is **wrong**; the correct expression is a dedicated **`essence`
> effect member** added to §5.4's union `[NEW — see Deferred]`)."*

**So the design tells us the member is needed, tells us what it must do, and marks it `[NEW — see Deferred]`
without defining it.** §5.4's effect union therefore has **no member that grants Essence.**

**Why this cannot be worked around:** `R-9.11`'s tier (3) fallback is the **last-resort** choice when every
eligible upgrade is at its cap. With no Essence-granting effect, `fallback_essence` cannot be authored, so
tier (3) is **unimplementable** and `R-9.11` is **partially** implemented (tiers 1–2 work).

**Consequence for `05` §4.6:** its claim that the screen always has `CHOICE_COUNT` entries is **not
guaranteed in the degenerate case.** It cannot occur with the shipped catalogue (uncapped attributes exist
from run start), so this is latent, not live.

**Smallest reversible option I would take:** add one member to §5.4's effect union —
`{ kind: "essence"; amount: number }` — granting `amount` Essence to the run ledger, mirroring `fallback_heal`'s
`{ kind: "heal", amount }` shape. **One line of design, no new system**, and it makes `fallback_essence`
authorable with its two named constants.

**Blocks:** `R-9.11` (tier 3), `fallback_essence`, `R-9.6`'s cap conversion, `R-9.7`'s *"XP is never lost"* at
the cap. **Also unblocks T44's refusal** — T44 declined to invent this member, correctly (§5).

---

## O-2 — `04` §8.2 weights synergy **twice**, in two different steps

**Raised by an independent reviewer in M3 round 1 and verified by me. See `M3-design-conflicts.md` C-8.**

**The two steps, verbatim:**

- **Step 2:** *"For each eligible upgrade… multiply its **tier weight contribution** by
  `SYNERGY_WEIGHT_MULT` (R-10.13)."*
- **Step 4c:** *"within the chosen tier… weight each by `s(u)` (default 1), draw uniformly over that
  sub-vector…"*

**Step 2 shifts the tier probability `p(t)`; step 4c weights within the chosen tier.** Applying both means a
synergy-tagged upgrade is multiplied **twice**, at two levels of the draw. The reviewer demonstrated an
**observable card divergence at `u = 0.96`.**

**The implementation follows step 4c only.** I judge 4c correct because `R-10.13` says *"receives
`SYNERGY_WEIGHT_MULT = 1.5` **on its weight**"* — and an upgrade's weight lives in the within-tier draw —
whereas *"tier weight contribution"* appears nowhere else in either document. **`R-10.4` already owns rarity
shifting and it is fortune's job; synergy should not also move rarity.**

**Smallest reversible option I would take:** amend §8.2 step 2 to say the multiplication is applied at step
4c (i.e. it is a description of 4c, not a second application), **or** delete the phrase *"tier weight
contribution"* and name `s(u)` explicitly.

**Blocks:** nothing at runtime — the code is right. **But the document currently prescribes a different
distribution than the code implements**, which is §5's *"the docs are the contract."*

---

## O-3 — `R-5` provenance: M3 builds `sim/abilities/**` but `15` §3.1 never assigns it `R-5`

**Fully traced in `M2-M3-R5-read-list-correction.md`.** M2 could not satisfy its own condition 1 because its
`Read.` line gave it 6 of 15 `R-5` IDs; `15` §3.1's prose assigns the other 9 to **M4/M6** — but **M3 is the
milestone that builds `sim/abilities/**`.** I dispatched M3 with `R-5` deliberately, and **all nine IDs now
have naming tests (51/51 covered).**

**Blocks:** M2's condition 1 and push-eligibility. Also M4's `Read.` line, which still omits the five
`R-5` IDs it is supposed to own.

---

## O-4 — `05` §3.5 should record that `R-9.13` is unreachable until M5

**T51's finding, verified by me:** `R-9.13`'s discard keys on `RUN_RESULTS`, and **nothing in `src/` ever sets
that phase** — every hit is a type member, a mask bit, a comment, or a read; **no assignment.** The
`health <= 0 → RUN_RESULTS` edge is **M5's** (death/results).

**So the discard logic is correct and unit-tested, and unreachable in production.** T51 documented this in
`discardLevelUp`'s doc comment and flagged that `05` §3.5 needs the same note, but `docs/` was outside its
write scope. **T51 behaved correctly; the doc amendment is mine.**

---

## O-5 — Where do balance constants live?

**`content/balance` does not exist**, so `R-10.3`'s rarity weights, `FORTUNE_WEIGHT_COEF`,
`SYNERGY_WEIGHT_MULT` and `CHOICE_COUNT` are declared once in `src/sim/upgrades/constants.ts`, each cited to
its rule ID. **That is a defensible interim home and I am not treating it as a defect** — but the design
implies a content-layer home for authored numbers, and `11` §11.4.3's unit rules apply to them.

**Smallest reversible option:** confirm the interim home, or name the file `content/balance` should be.

---

## O-6 — `02` §4.4's `Summon` row carries a field the design puts elsewhere

The row is `(ownerHandle, purpose)` (`02` line 255). The implementation also carries
`lifetimeRemainingTicks`, which the design assigns to a **`Lifetime` store (line 248) that is not built.**
T50 did not amend `02` (outside its scope) and **did not hash the extra field** — the design hashes only the
two named fields.

**Either** note the lifetime on the `Summon` row, **or** assign the `Lifetime` store's build to a milestone.
**Low risk today** (a `Lifetime` store build is the design's own answer), but it is a live divergence between
the row as written and the row as built.

---

## O-7 — M2's gate is still unsigned, and M3's is now close

M2's three decisions (`M2-handoff.md` §4) remain open. **M2 is not push-eligible** and I have not pushed it.

**M3's status:** all four gate conditions were implemented, but **condition 2 was not reachable in
production** until T51 (`applyUpgrade` had no caller) — a blocker an independent reviewer found, not I.
**T51 closed it and I verified the regression test fails against the pre-fix state.**

**Still open before M3's gate can be signed:** T52 (the XP cap boundary, and a guard with no failing test),
and a **round 2** review, because §9 requires *"a round produces no blocker and no high finding"* and round 1
produced a blocker.
