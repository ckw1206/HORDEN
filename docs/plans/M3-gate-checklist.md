# M3 — Build system: gate checklist

**Gate (`15` §3.1), verbatim:** *"An upgrade offer is generated, applied, persisted in-run, and replayed to
the same hash."*

**Recorded at `4dc66de`.** Integrated gate: lint **0** · typecheck **0** · **109 files / 900 tests** ·
determinism **36** · depcruise **0** · build **0**.

---

## Condition 1 — an upgrade offer is GENERATED from a seeded stream: **MET**

`generateOffers(input, rng, synergy, defs, drawnThisScreen)` draws `u ∈ [0,1)` from **`STREAM_CHOICE`**
(`R-10.5`), walks tiers in `04` §8.2's ascending order, and draws within a tier by the synergy-weighted CDF
in ascending `upgradeDefId`.

**Verified end-to-end against the shipped catalogue, from a fresh seed:**

```
drawn = 3    ids = up_attr_crit,up_attr_damage,swift_stride
reproducible = true          # same seed -> identical screen
```

**`R-9.11` is PARTIALLY implemented** — tiers (1) and (2) work; **tier (3) is blocked** because
`fallback_essence`'s `essence` effect member is `[NEW — see Deferred]` in `11` §5.4. With the shipped
catalogue the shortfall cannot occur. See `M3-design-conflicts.md` C-7.

## Condition 2 — APPLIED to the run: **NOT MET** (was wrongly recorded as MET)

**Corrected after review round 1.** I recorded this as MET; **it is not**, and reviewer 93 found why.

`applyUpgrade(state, def, choice)` **is** implemented correctly — it mutates the relevant slot/stat, emits
`UpgradeApplied`, recomputes derived stats, and is idempotent-guarded at the mutation. **But nothing calls
it in production:**

```
$ grep -rn "applyUpgrade" src/ --include=*.ts | grep -v "apply.ts:"
src/sim/upgrades/index.ts:31:  applyUpgrade,      # a barrel re-export, not a call
```

**The registered `LevelUpSystem` builds its `LevelUpContext` without `applySelection`**
(`level-up-system.ts:115`), and the FSM calls it as `ctx.applySelection?.(run)` — **an optional hook means
an absent callback is a silent no-op.**

**So a selection at `LU_APPLY` applies nothing.** `applyUpgrade` is reachable only from unit tests.

**My checklist call this MET because the code and its tests are correct.** They are — **and the capability is
unreachable**, which is what the gate actually asks about. **The defect is in my reading, not in the
worker's report**, and it is the same shape as T42's disclosure that I recorded and T45 then fixed: *the
logic is right and nothing connects it.*

**Fix dispatched (T51). It must make the hook contract mandatory, not merely supply the missing callback** —
otherwise the next context that forgets is silent again.

## Condition 3 — PERSISTED in-run: **MET**

`World` carries `progression` and `slots` (`bootstrap.ts:231,241`), so the build survives across ticks and
region transitions; `R-5.17`'s cooldown persistence is structural (there is no method that levels up *and*
resets).

## Condition 4 — REPLAYED to the same hash: **MET**

**This was the condition that was not actually exercised, and it took three tasks to make real.**

**Verified from a fresh seed against a real world:**

```
progression level 7 moves hash = true
```

| State | Folded | Evidence |
|---|---|---|
| tick, stores, run state (`R-16.5`) | ✅ | pre-existing |
| player level + XP | ✅ | T48 — verified by restoring the constant → 1 test fails |
| ability slot arrays (`04` §1672) | ✅ | T49 — verified by disabling the step → 4 tests fail |
| per-run applied-count map (`04` §1672) | ✅ | T48 |
| `Summon` store (`02` §4.4) | ✅ | T50 — verified by dropping it from the fold order → 5 tests fail |

**Every fold above was verified by breaking it**, not by reading the code. `pnpm run test:determinism`:
**36/36**.

---

## Rule coverage — condition from `15` §5 M3: **MET, 51/51**

`M3_UNCOVERED = []`. Measured by **test name**, whole-token, through `reportFromDisk` — a test named
`R-9.1` does not credit `R-9.11`.

| Group | Count | IDs |
|---|---|---|
| `R-9` experience, orbs, level-up, choice generation | 13 | `R-9.1`–`R-9.13` |
| `R-10` upgrades, rarity, eligibility, application, evolutions | 15 | `R-10.1`–`R-10.15` |
| `R-5` ability system (the nine M2 could not own) | 9 | `R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17` |
| **Total** | **37 owned + 14 M2-adjacent** | **51/51 covered** |

**This closes the `R-5` gap that made M2's condition 1 unsatisfiable** — see
`M2-M3-R5-read-list-correction.md`. M3 was *not* given `R-5` by `15`; it was dispatched with it deliberately,
and all nine IDs now have naming tests.

---

## What is NOT met, stated plainly

### N-1. `R-9.11` tier 3 — blocked on a deferred design member

`fallback_essence` cannot be authored: its `essence` effect is `[NEW — see Deferred]` in `11` §5.4.
**`R-9.11` is PARTIALLY implemented.** Consequence: `05` §4.6's claim that the screen *always* has
`CHOICE_COUNT` entries is **not guaranteed in the degenerate case** (it cannot occur with the shipped
catalogue, because uncapped attributes exist from run start).

**One owner decision unblocks all three:** define the `essence` effect member.

### N-2. `R-5.15`'s FROZEN/STUNNED gate — a status that does not exist

`R-5.15` names FROZEN/STUNNED blocking; the status roster is Burn/Slow/Shock/Poison/Freeze/Vulnerability —
**there is no Frozen/Stunned status kind.** The phase gate and a `frozen` boolean are implemented and
tested; the STUNNED mapping is **not authored**, because the status does not exist. **Not papered over.**

### N-3. The ultimate's key binding is a constant, not an input

`ULTIMATE_KEY` is declared and tested **as a constant only**. The L3 input service that would bind key `R`
to `INPUT_BUTTON.ULTIMATE` is **not built** — that is M7's scope.

### N-4. A summon's own ability does not fire

The `summon` behaviour factory is **not built**; `behaviors/` holds the interface and registry only. A
summon is a real entity with a lifetime, its registry row, its ability id and target filter — **but it does
not yet fire its ability.** Consequently **`R-5.12`'s multi-hit interaction with summons is NOT tested**,
stated rather than implied.

### N-5. The production run-start loadout has no content

`startRunLoadout(...)` exists and is **proven by a stepped-sim test in which the registered `AbilitySystem`
fires** — but no production run-start path calls it, because **the MVP creature records that bind a creature
to its starting ability + ultimate + passive (`R-15.8`) do not exist**: `04` §11B lists them as outstanding
and `content/creature` has no record type. **The call site is a stated gap, not a faked one.**

### N-6. `02` §4.4's `Summon` row carries a field the design puts elsewhere

The row is `(ownerHandle, purpose)`; the implementation also carries `lifetimeRemainingTicks`, which the
design assigns to a **`Lifetime` store that is not built.** The extra field is **not hashed** (the design
hashes only the two named). **Doc-owner decision:** note it on the row, or assign the `Lifetime` store.

### N-7. `Projectile`/`StatusEffects` are declared `=hashed` and not folded

**This one is already handled correctly and is not a defect.** `02` §4.4 line 411 (amended M2.5) records the
gap, names the mechanical reason (`Vec3` objects; `Pool` slots with no index read), and **asserts it with a
test so it "cannot widen unnoticed."** Owed and checked, owned by those stores' milestones.

### N-8. Balance constants have no declared home

`R-10.3`'s weights, `FORTUNE_WEIGHT_COEF`, `SYNERGY_WEIGHT_MULT`, `CHOICE_COUNT` are declared once in
`src/sim/upgrades/constants.ts`, each cited to its rule ID, **because `content/balance` does not exist.**

---

## The enforcement-mechanism table (`AGENTS.md` §2)

**Which mechanism enforces which rule — because a rule enforced only by a command nobody runs is not
enforced.**

| Rule | Enforced by | Caught by `pnpm run test` alone? |
|---|---|---|
| Layer boundaries (`§3`) | `depcruise`, run by `lint` | **no** — needs `lint` |
| `R-16.6` banned `Math`/`**` in sim | **lint allow-list** | **no** |
| No `switch` on a content kind | lint + `NS-1` gate | **no** |
| Registry property (`§3`) | structural test (no sim file names a concrete id) | **yes** |
| `R-16.5` fold completeness | **manifest `satisfies` typing → compile error** | **no** — needs `typecheck` |
| Hashed-vs-design agreement | `hashed-reachability` tests (T50) | **yes** |
| `M2_STORE_KEYING` / `PER_ENTITY_STORES` | tests asserting set equality | **yes** |
| Store-release on free | `EntityTable.free` runs the release (M2 T40) | n/a — structural |
| Rule-ID coverage | `coverage-report.test.ts` | **yes** |
| Determinism (seed+tape→hash) | `test:determinism` (36 tests) | **no** — separate script |

**Three rules are enforced only by `typecheck` or `lint`, and one only by `test:determinism`.** A session
running only `pnpm run test` would see green on all of them. **That is recorded, not assumed.**
