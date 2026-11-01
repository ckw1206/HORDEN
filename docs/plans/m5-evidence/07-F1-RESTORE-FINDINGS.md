# M5 evidence 07 — F1 restore: what the fold exposed, and the register I added

**Written by:** the coordinator, 2026-11-01 08:12.
**Predecessor:** `06-RECOVERY-VERIFICATION.md`.

---

## 1. What I changed, and why each change was necessary

After restoring the F1 work I ran the suites rather than trusting the restore. Four
**independent** defects surfaced, none of which the restore summary would have shown.

| # | Defect | How it was found | Fix |
|---|---|---|---|
| 1 | 16 of 21 declared-hashed stores have no store and were skipped silently | `test:determinism` (36 failing) after the loud throw landed | `sim/hash/store-construction.ts` — the register (§2) |
| 2 | IR-8 import **cycle**: `component-stores → boss-store → boss-system → bootstrap` | `tests/architecture/layers.test.ts` | moved the shared surface to `sim/boss/boss-encounter.ts` |
| 3 | IR-8 cycle, second form: `boss-fsm → @/sim/combat` for `DEATH_DURATION_TICKS` | the same test, next iteration | moved the constant to `sim/lifecycle`, re-exported |
| 4 | NS-1 discriminator branch on `def.kind` in the hazards barrel | `tests/architecture/no-switch.test.ts` | replaced the ternary with a `kind → file` record |

### 1.1 Defect 2's real cause was a false claim in a comment

`component-stores.ts` carried this justification for importing upward into `sim/boss`:

> `// sim/boss` is a sibling L2 subtree, and `sim/combat` already imports across
> `// subtrees (sim/systems/** imports both). The dependency is one-directional —
> `// sim/boss` never imports this module — so it creates no cycle; `BossStore`
> `// itself imports only sim/boss/* and core/ecs leaves.`

**That claim is false.** `boss-fsm.ts` imported `DEATH_DURATION_TICKS` from
`@/sim/combat`, so the edge ran the other way too. The comment was a hand-written
assertion *about the import graph*, written in a file that does not own the import
graph, and **nothing checked it** — the cycle test did, one run later.

This is the named M5 pattern again (see `03-F4-ADJUDICATION.md`): a declaration that
*restates* a fact owned elsewhere drifts, and the drift is invisible until something
independent measures it. F4 restated a sibling's interface; this restated the graph.
**The lesson is not "write fewer comments" — it is that a claim about a checked
property belongs in a check, and a claim about an unchecked property is a risk.**

### 1.2 Defect 3 shows why the first fix was only half right

Moving `BossEncounter` down removed *one* edge of the cycle and revealed the next. The
cycle was not "a bad import" but **a genuine mutual dependency between two sibling
subtrees**, and it took two boundary moves to make the graph acyclic. Worth recording:
the first fix looked complete and the test said otherwise — which is the argument for
fixing cycles by measuring, not by reasoning about them.

---

## 2. The register: `sim/hash/store-construction.ts`

**Owner-approved shape.** Asked whether to (a) classify the 16 unbuilt stores
explicitly, (b) build all 16 now, or (c) revert the throw to a warning, the owner chose
**(a)**.

`STORE_STATUS` classifies every `HASH_STORE_ORDER` entry:

- **`"built"`** — the world must construct it and the fold must be able to read it. An
  absent or malformed store **throws**. This is F1's defect class closed loudly.
- **`"owed"`** — declared `=hashed` by `02` §7.4.1, not yet built, skipped
  **deliberately and visibly**, with the reason recorded in `OWED_STORES`.

`satisfies Record<StoreName, StoreStatus>` makes a newly declared `StoreName` a
**compile error** until classified, so the set cannot widen unnoticed — the same
mechanism `HASHED_FIELDS` and `WORLD_FIELD_PLACEMENT` already use.

### 2.1 This is `02` §7.4.1's own prescribed shape, not an invention

The doc's M2.5 closing note already required exactly this:

> *"The `=hashed` intent for those stores is retained, owed, and unweakened"* … *"their
> absence from the fold is a named, checked gap, asserted by
> `tests/determinism/combat-state-hash.test.ts`, so it cannot widen unnoticed."*

So the register **implements** the design's stated requirement. It does not weaken the
`=hashed` intent, and it does not amend a number — no rulebook change is needed.

### 2.2 Measured classification (not assumed)

The first cut of my register classified `Projectile` and `StatusEffects` as `"built"`,
because the world *does* construct them. The determinism suite immediately proved that
wrong: they exist but expose **no `{ slots(), get() }` pair**, so `asHashableStore`
returns `undefined`. That is precisely the mechanical reason `02` §7.4.1's M2.5 note
gives for their being owed. Corrected to `"owed"` with the note quoted in the source.

**`"built"` now means exactly four stores: `Health`, `Summon`, `Boss`** — plus, as M5
lands them, `Portal` and `HazardVolume`. The register's `"built"` list is asserted
against a real world by test, so the table cannot claim a store the world lacks.

---

## 3. Suites the restore had broken, and their state now

| Suite | Baseline | At the loss | Now |
|---|---|---|---|
| `pnpm run test:determinism` | 9 files / 53 | **8 failed / 36 failed** | **9 / 53 passing** |
| `pnpm run test` | 145 files / 1373 | — | see §4 |
| `tests/architecture/**` | passing | **2 failures** (IR-8, IR-9) + NS-1 | **11 files / 56 passing** |
| `pnpm run typecheck` | clean | 3 errors | clean |

### 3.1 Fixtures I regenerated, with the before and after recorded

The `Boss` store legitimately entering the fold changes every whole-run digest that
covers a boss. Three committed artifacts encode such digests, so all three were
**deliberately** regenerated rather than the assertions loosened:

| Artifact | Before | After |
|---|---|---|
| `tests/fixtures/replays/golden.bin` (sha256) | `22a50a04…` | `c1a05045…`; still **370 bytes** |
| `docs/evidence/M2/M2-damage-lab.json` ticks 0/60/120 | `0x1a8410bb…`, `0x76d7f6f1…`, `0xfbaaff8f…` | `0x11a7ec27…`, `0xcbd6e9be…`, `0x813ccd0b…` |
| `docs/evidence/M2/M2-status-lab.json` ticks 0/60/120 | `0x1a8410bb…`, `0x4c765ec4…`, `0xbb02890d…` | `0x11a7ec27…`, `0x2ff43bdf…`, `0xa59acc4b…` |

The golden tape was regenerated through its own documented path
(`WRITE_GOLDEN=1 pnpm exec vitest run tests/determinism/golden-tape.test.ts`), so the
format lock is re-established by the generator rather than by editing a number. The
pre-change copies are in `/tmp/m5-checkpoints/` (`golden.bin.before`, `m2-labs/`).

**Why this is a legitimate regeneration rather than a weakened test:** the vacuity
control (`14` §6) still asserts that a *mutated* tick produces a *different* hash, and
that a different seed builds a different world. Both still pass. Had I loosened the
equality assertion instead, the tape would have stopped being evidence.

### 3.2 Tests I corrected because they asserted the old defective behaviour

- `tests/determinism/combat-state-hash.test.ts` — *"removing `Health` changes the hash"*
  passed only because the fold **skipped a store it could not find**. That is F1's
  defect, asserted as a feature. It now asserts the fold **throws**, and that the
  message names the store and the register.
- the same file's *"records which M2 stores the fold hashes"* compared against a
  **hardcoded** `["Health", "Summon"]` — a second declaration site that did not know
  about `Boss` and could not distinguish a newly-built store from a silently-skipped
  one. It now compares against `STORE_STATUS` in both directions, and asserts every
  `"owed"` store carries a recorded reason.

---

## 4. OUTSTANDING — a real integration defect the restore exposed

**The `Boss` fold does not work end-to-end, and the test that says so is right.**

```
TypeError: stateHash: store row at index 1 is missing field "phaseFsmState"
```

`foldStore` reads `hashedFieldsFor("Boss")` → `HASHED_FIELDS.Boss`, which carries the
**rulebook's** four names (`02` §4.4: `phaseFsmState`, `phaseIndex`, `moveIndex`,
`telegraphPhase`). The `Boss` store's rows carry the **FSM's** names (`state`,
`phaseIndex`, `currentMoveId`, `telegraphEmitted`). So the fold looks for a property no
row has, and throws on the first boss it meets.

**This is the two-vocabulary seam, and the bridge already exists.**
`boss-system` exports `BOSS_DESIGN_ROW_NAMES` — `{phaseFsmState: "state", …}` — and
`BOSS_ROW_REACHES_DESIGN_NAMES`, a compiled binding that fails if a design name has no
counterpart. The fold simply does not consult it.

**Why I am not silently patching it.** The fix has two defensible shapes and they
differ in *who owns the row's field names*, which is an `AGENTS.md` §1 question:

- **(A)** the fold maps `HASHED_FIELDS.Boss` through `BOSS_DESIGN_ROW_NAMES` before
  reading rows — keeps `02` §4.4's vocabulary authoritative in the manifest, and makes
  the existing bridge load-bearing at runtime as well as compile time.
- **(B)** `HASHED_FIELDS.Boss` is restated in the FSM's own names — simpler, but it
  stops the manifest repeating the rulebook's spelling, and `02` §4.4's four names then
  appear nowhere the fold can see.

**(A) looks right to me** — it preserves the rulebook's vocabulary at the manifest, uses
a mapping that already exists and is already asserted, and adds no new declaration site.
But it changes how the fold resolves *every* store's fields, so it is the coordinator's
call to make explicitly and the owner's to be told about, not a quiet edit during a
recovery. It is dispatched as a reviewed task with this evidence attached.

**Until it lands, the baseline is RED at 9 tests in
`tests/unit/sim/hash/boss-state-hash.test.ts`, and I am reporting it as red — not as
"restored".**