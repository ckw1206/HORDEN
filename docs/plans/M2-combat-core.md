# M2 — Combat core — implementation plan

**Derives from:** `15-roadmap.md` §5 M2 (Goal/Read/Deliverables/Exit gate/Non-goals/Blocks), §3.1, §6, §11.3, §11.5, §11.7.
**Status:** not started. **Owner doc(s):** `03-combat.md` (in full), `01-core-rules.md` R-3/R-5/R-6/R-7/R-8/R-18, `13-performance.md` §5/§11.1, `16-object-specs.md` §5, `02-simulation.md` §9.1, `09-presentation.md` §7.2/§7.3.

> **What this document is, and what it is not.** `15` §5 M2 says *what* M2 is and *when* it is
> done. **This plan says how.** Where it would repeat `15`, it cites the section
> (`AGENTS.md` §1). **Every citation is by section or rule ID, never by line number**
> (`07-ARCHITECTURE-REVIEW.md` §3a). **No rulebook number is restated** — `R-*` IDs are cited
> and looked up in `01`.

## 1. What this milestone is

M2 builds the combat core: damage, statuses, targeting, projectiles and death obey the rulebook,
headlessly — **and are visible to a human in the `15` §11.3 feel-check harness, which is this
milestone's own evidence that they read on screen** (`15` §5 M2, Goal). It lands the damage
pipeline with its fixed stage order, stat/modifier recompute, targeting with the documented
tie-breaks, projectile and zone pools, the six statuses with the stacking table, and
health/death/DYING pooling.

**M2 is the first milestone a human can *feel*, and it is also the milestone where two of the
design's own High and Blocker defects land.** See §10.

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — the feel-check harness** (`15` §3.1) | **No — a lab, not a game** (`15` §3.1) | **The harness itself, plus the first milestone-specific extension of M1's dev mode.** M2's dev affordance is the `15` §11.3 harness at `src/render/harness/**` — dev-gated, not reachable from the shipping entry point — showing the damage lab with `DamageDealt`-driven damage numbers and hit flashes (`15` §11.3.1). `15` §3.2's dev-mode extension schedule assigns M2 "the damage breakdown" |

**What `15` §3.1 says a visitor sees at M2–M5:** "The **§11.3 harness**: the milestone's own
behaviour, drawn through `16` §5's placeholders, with damage numbers and hit flashes from
`02` §8.2's `DamageDealt`. M2 shows the damage lab... **There is no menu, no HUD, no results
screen and no win condition** — those are `08`'s and land at M7. A visitor is not shown it:
it is dev-gated."

**The exact scope of "accessible" here, so it is not over-read.** `15` §3.1's honest summary:
"Between M0 and M6 the app is still a shell around a headless engine: a **stakeholder** opening
the site sees an empty canvas from M0 to M6, and the harness does not change that — it is
dev-gated, it is labelled prototype art, and it is not a game. What changes is what a
**developer or designer** can feel, and when: from M2 rather than M7."

**Where the dev mode is designed, and what M2 owes it.** Designed at `15` §3.2; M2 receives one
named extension. `15` §3.2: "M1 builds the hash/tick/stream core; each later milestone extends it
with the view its own verification requires — **M2 the damage breakdown**." The four hard
constraints of `15` §3.2 are binding on every line of `src/render/harness/**` as they are on
M1's overlay, and `15` §11.3.2 adds four more failure modes a reviewer should check for in the
diff. **M2 must not build a second dev system** — it extends M1's mechanism, and `15` §11.3.1
states the harness "is entered the same way M1's dev overlay is entered (§3.2's
`[DEFAULT — OPEN-QUESTIONS]` mechanism)". **That mechanism is still undecided** — see the gap
note in M1's plan §2, and `15` Deferred item 8. **M2 is not gated on it either** (`15` §3.2's
FIX 8 gives M1 a mechanism-neutral shape; M2 inherits it by citing the same mechanism).

## 3. Exit gate — exactly how it is checked

The gate is `15` §5 M2's, and `15` §5 M2 records that the first version "**specified the test's
FORM, not a pass condition**" — which is satisfied by a test that asserts nothing, the defect
`AGENTS.md` §4 names. The runnable assertion is stated as four parts.

**Part 1 — rule coverage, measurable.** `15` §5 M2: "every `R-5.*`, `R-6.*`, `R-7.*` and `R-8.*`
ID in the milestone Read list resolves to **at least one test whose name contains that ID**, and
the suite fails if any listed ID has zero. **The check is a script over the test list, not a
reviewer's impression.**" Command form:

```
<pm> run test -- combat
```

**Part 2 — non-vacuity, measurable.** `15` §5 M2: "for each pooled type, deleting the pool's
`release` body must make the round-trip test **fail**. Two runs — with and without the body —
and the second must be red (`AGENTS.md` §4's operational definition, applied to the pool
invariant)."

**Part 3 — determinism.** `15` §5 M2: "the same seed and tape produce an identical state hash
across two runs."

**Part 4 — paste the evidence.** `15` §5 M2: "**Paste** the coverage count, the red run, and both
hashes. Numbers are measured, never estimated (`AGENTS.md` §6)."

**Plus pool round-trip per pooled type. NOTE — the two halves use different quantifiers and must
not be collapsed.** `15` §5 M2's Deliverables sentence says "Pool round-trip per pooled type",
while the non-vacuity condition says "for each pooled type, deleting the pool's `release` body
must make the round-trip test fail". **Read together they mean: every pooled type gets a
round-trip test, and every one of those tests is non-vacuous.** A worker who satisfies only the
first half ships tests that would pass against a deleted implementation.

**Does Playwright apply at M2? — No, and this is deliberate.** `14` §15.5's M2–M5 row reads:
Playwright command "**None — no Playwright assertion.** The harness is dev-gated and the thing
being judged is not machine-assertable (`15` §11.6); a spec asserting only that it booted would
be a **fake gate** (`AGENTS.md` §5)." The row's gate condition: "**Not a machine gate, and
deliberately so.** The artifact must exist and be non-empty, and `15` §11.5's named failure must
not have occurred: **PASS** is the owner's recorded verdict."

**The two artifacts M2's browser half requires** (`14` §15.5's M2–M5 row, citing `15` §11.5's
Artifact column as the definition site): `artifacts/playtest/M2-*.png` / `.webm` / `.json` per
`15` §11.5. `15` §11.5 names four for M2 — two labs × (capture + mechanical JSON half):

| Row | Command | Named artifact |
|---|---|---|
| M2 damage lab | `pnpm dev` then `pnpm feel --lab damage` | `artifacts/playtest/M2-damage-lab.png` (or short clip) + `artifacts/playtest/M2-damage-lab.json` (the replay tape id, the seed, and the state hash at each `14` checkpoint) |
| M2 status lab | `pnpm feel --lab status` | `artifacts/playtest/M2-status-lab.png` |

**The vacuity control M2 cannot have, stated rather than hidden.** `14` §15.4's controls are
"every spec fails on a blank page"; a capture-only row is **not a spec**, so §15.4 structurally
cannot cover it. `14` §Deferred item 15 states this plainly: "The row **cannot** keep §15.4's
vacuity control... Stating that plainly is better than a control that appears to cover a row it
does not." **A worker must not invent a control to fill it.**

**A gate M2 must NOT add, in the design's own words.** `15` §11.3.5: "**What must not happen is a
machine gate invented to fill the row.** A Playwright spec that asserts the harness booted is a
fake gate in the exact sense §15.6 warns about — it would pass while the thing being judged was
unreadable." `15` §11.7 point 3: "**The harness cannot become a gate.** Nothing in M2–M5's exit
gate depends on it."

**Command availability.** `<pm> run test -- combat` and `pnpm feel --lab damage` do not exist
today; `AGENTS.md` §10 is a declared TODO. `pnpm feel` is **new and is `15` §11.5's one addition
to the command surface** — `15` §11.5: "the `feel` script is **new** and is this section's one
addition... It is a dev script, present only in the dev build, and it is **not** a Playwright
spec." **M2 owns landing it**, and `AGENTS.md` §10 must gain its row; T1 below carries that as
an acceptance check. **No command is invented in this plan.**

## 4. Work breakdown — ordered tasks

Every task is independently dispatchable. **Write scopes are real prefixes from `10` §3.1** —
`15` §4.1 and `15` §5 M2 both record that the first version claimed `src/sim/status/**` and
`src/content/combat/**`, and **`grep -cE 'sim/status|sim/build|sim/choices|content/combat'
docs/design/10-modules.md` → 0**. `10` §3.1 places statuses at **`sim/combat/status-effects/`**
with the container at `sim/combat/status.ts`, and keys the dispatch table on `content/keys`.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T0** | **Close `REVIEW-FINDINGS` B7 before writing one line of the pipeline** | `docs/design/03-combat.md` (owner doc — **coordinator-assigned, see §10 item 1**) | M1 gate passed | The stage order is **one** order in all three places `B7` names (the stage table, the ordering diagram, and §Status's "evaluated live at pipeline stage 5b"); a before/after quote is recorded | S |
| **T1** | Lock the `content/keys` status/effect unions + land `pnpm feel` | `src/content/keys/**`, the `feel` dev script, `AGENTS.md` §10's row | T0 | The key unions exist and are **appended to, never restructured** (`15` §6: `content/keys` is shared with M3/M4 and **serialized M2 → M3 → M4**); `pnpm feel --lab damage` starts the harness | M |
| **T2** | Damage pipeline with its **fixed stage order** | `src/sim/combat/damage-pipeline.ts`, `damage-instance.ts` | T0, T1 | Every stage runs in `03`'s order; `damage-pipeline.ts` is "the only writer of pipeline working fields" (`10` §3.1); the per-`R-*` tests exist for each stage | L |
| **T3** | Stat/modifier recompute | `src/sim/combat/stats.ts` | T2 | The `StatBlock`/`StatModifier` model; recompute is deterministic and index-ordered | M |
| **T4** | Health, death, DYING pooling | `src/sim/combat/health.ts`, `death.ts` | T2 | The closed health/shield/invuln mutation set (`10` §3.1); `R-7.5`'s invulnerability store is **in the hash domain** (`14` §Deferred item 10); death sequencing hooks rewards without implementing M4's drops | M |
| **T5** | The six statuses + the stacking table + the dispatch registry | `src/sim/combat/status.ts`, `src/sim/combat/status-effects/**` | T1, T2 | Per-effect modules + `registry.ts`; **no `switch` on a content kind outside the registry** (`AGENTS.md` §3, `14` §10); `R-3.12`'s knockback-immunity store is hashed | L |
| **T6** | Targeting with the documented tie-breaks | `src/sim/combat/targeting.ts`, `los.ts` | T2 | All seven strategies; tie-breaks use **integer or comparison-derived keys** — `R-16.4`/`R-16.6` forbid deriving a tie-break from a transcendental's low bits | L |
| **T7** | Projectile and zone pools | `src/sim/combat/projectiles.ts`, `zones.ts`, `src/sim/ecs/pools/**` | T2 | Pool round-trip **and** the non-vacuity run (gate Parts 1–2); per-projectile hit set; no hot-path allocation (`13` §6.3) | L |
| **T8** | The `[M2]` feel-check harness | `src/render/harness/**` | T7 | Draws through the placeholder path (`16` §5.3 point 5 — **no special code path**); reads `02` §9.1's `RenderSnapshot`; renders **only** damage numbers and hit flashes (`09` §7.2/§7.3); dev-gated; carries `09` §11.10's "prototype art" labelling | L |
| **T9** | The two `[M2]` playtest captures + the verdict record | `artifacts/playtest/**` | T8 | `15` §11.5's two M2 rows produce their four named artifacts; the **verdict is recorded in the observer's words, before discussion** (`15` §11.5 rule 3) | S |
| **T10** | The rule-coverage script | `tests/unit/combat/**` | T2 | Every `R-5.*`/`R-6.*`/`R-7.*`/`R-8.*` ID in M2's Read list resolves to ≥1 test named for it; **the suite fails if any listed ID has zero** | M |

**Scope discipline.** M2 declares **L2, L4** (`15` §5 M2's layer note: it previously declared L2
only, and the harness is an L4 artifact). `src/render/harness/**` is a **child of the existing
`src/render/`** that `10` §3.1 already assigns to L4 — **it introduces no new layer and no new
top-level directory**. **M2's L4 work is the only L4 work it does**: "it is a renderer with a
small scene and two event-driven feedback channels, not an instancing strategy, not a tier system
and not an asset pipeline — all three of which stay M6's (`15` §11.3.2 point 1)." M2 must not
write `src/render/scene/**` (M0's), `src/render/actors/**`, `src/render/effects/**`,
`src/render/camera/**`, `src/services/assets/**` or `src/services/audio/**` — all M6's.

**The `content/keys` serialization is the one cross-milestone hazard in M2's scope.** `15` §6:
"M2 ∥ M3 — **NOT SAFE — serialized**... both now write `src/content/keys/**` (M2 for status/effect
keys, M3 for behaviour keys). The invented M2 prefix `sim/status` hid this — the old scopes
looked disjoint because one of them named a directory that does not exist." **A coordinator must
not run M2 and M3 concurrently**; `15` §5 M2 states the merge rule: "the key union is appended
to, never restructured mid-flight."

## 5. Order and dependencies

**T0 → {T1, T2} → {T3, T4, T5, T6, T7} → T8 → T9**, with T10 parallel to T2 onward.

The order is forced by four facts:

1. **M1's gate must have passed.** `15` §5 M1's Blocks field reads "M2–M5", and `15` §6's
   serialization list makes M1 a serialization point.
2. **T0 before T2, and this is the milestone's headline hazard.** `15` §5 M2's "Known defect to
   close here": "`03`'s pipeline places stage **5b after 5f**, so `finalDamage` is set before the
   incoming-damage multiplier runs, and the same document describes this arithmetic three
   incompatible ways. The worked example passes only because it happens to evaluate them in the
   written order. **Fix the stage order before writing the pipeline**, or the implementation will
   encode whichever reading the worker picks." **T0 is a design-doc fix, not a code task** — see
   §10 item 1 for why its ownership is the coordinator's call.
3. **T1 before T5, and T1 must precede M3/M4 entirely.** The status/effect unions are what the
   dispatch table keys on; `10` §3.1 places the key tables at `content/keys`.
4. **T7 before T8.** The harness renders `DamageDealt`-driven feedback; `DamageDealt` is
   **M2's own deliverable** (`15` §11.3's three-part test, point (b)), so the harness cannot
   precede the events it draws.

**What M2 blocks.** `15` §5 M2's Blocks field reads "M3, M4". `15` §6 also serializes M2 against
M3 on `content/keys` (above).

**The harness's end condition, which M2 must build toward.** `15` §11.3.5: `src/render/harness/**`
is **deleted at M6**, asserted by a file-existence check in `tests/architecture/**` (M0's)
beside the layer rules it already enforces. "**This is the condition that keeps §11.3's harness
legal under `AGENTS.md` §5** — evidence, not a phase built early." **M2 owns creating the
artifact; M6 owns asserting its deletion.** M2's plan must not write anything into the harness
that a later milestone would have to preserve: "**If M6 finds the harness still load-bearing,
that is a finding, not a reprieve.**"

**Parallelism inside M2.** T3/T4/T5/T6/T7 are disjoint files under `src/sim/combat/**` and may
run concurrently once T2 fixes the pipeline's shape — **but T2 is the shared dependency and
should land first**, because T3–T7 all consume its stage order. `AGENTS.md` §2 caps delegated
workers at **4 in flight**; `15` §8 rule 6: "Disjointness is a property of file paths, not layer
names."

## 6. Interfaces this milestone freezes or consumes

| Interface | Status at M2 | Owner doc |
|---|---|---|
| The damage pipeline's **stage order** | **Freezes it** — after T0, one order exists | `03`, `01` `R-5`–`R-8` |
| `DamageInstance` record + pool | Consumes M1's pool contract; freezes the record's shape | `10` §3.1, `13` §5 |
| Stat / modifier model | **Freezes** `StatBlock`/`StatModifier` | `10` §3.1 (`stats.ts`) |
| Status dispatch registry | **Freezes** the effect-table shape (keys on `content/keys`) | `10` §3.1, `10` §8/§9 |
| Targeting strategies + tie-breaks | **Freezes** them | `03`, `R-16.4` |
| `DamageDealt` event payload | **Consumes** — the catalogue is frozen at `02` §8.2 and M2 does not widen it | `02` §8.2 |
| `RenderSnapshot` | **Consumes** the shape M1 produces | `02` §9.1 |
| Pool capacity values | **Consumes** — `13` §5.5 owns them; **M2 must not inline one** | `13` §5.5, `13` §3 |

**`R-*` IDs this milestone consumes — cited, never restated. The coordinator can check each
resolves in `01`.**

- **Statuses and stack rules:** `R-3.12` (knockback immunity — one of the four stores
  `14` §Deferred item 10 requires in the hash).
- **Targeting / lock-on:** `R-4.4`, `R-4.7`.
- **Abilities (the slice M2 touches):** `R-5.14` (the drop/reward step — `10` §3.1 places it at
  `combat/drops.ts`, which **M4** writes), `R-5.16` (summons).
- **Damage pipeline ordering and clamps:** the `R-5.*`/`R-6.*`/`R-7.*`/`R-8.*` sets named in
  `15` §5 M2's Read list. **The coverage script (T10) iterates this Read list — it does not
  re-derive a list of its own**, or the gate and the design would disagree about what is covered.
- **Invulnerability:** `R-7.5` (`Invulnerability.untilTick` — the second store
  `14` §Deferred item 10 requires in the hash).
- **Events:** `R-18.*` (the `R-18` set in M2's Read list); `R-18.2` (pressed bits cleared on
  state entry) and `R-18.4` (pool caps) are both cross-referenced by other docs.
- **Determinism, which M2 is bound by even though M1 owns the harness:** `R-16.3`, `R-16.4`,
  `R-16.5`, `R-16.6`.
- **Perf:** `R-18.4` (cap guards); the A-gates are `13` §12's and M2 asserts only the
  headless-measurable subset.

**No rulebook number appears in this plan.** Every value is behind an ID.

## 7. Tests this milestone adds

Mapped to `14` §2's taxonomy kinds. `14` §4's unit-test lists for *Damage pipeline*, *Damage
clamps and floors*, *Targeting*, *Status effects — stacking and expiry*, and *Projectiles* are
**M2's own test rows** — the worker reads them from `14` §4 rather than re-deriving them here.

| Test | `14` taxonomy kind | What it asserts |
|---|---|---|
| Per-rule damage tests | Unit (`14` §4) | Each stage's arithmetic, naming the `R-*` it asserts |
| Damage clamps and floors | Unit (`14` §4) | `14` §4's clamp/floor rows |
| Targeting tie-breaks | Unit (`14` §4) | The documented tie-breaks, with the integer-key requirement of `R-16.4` |
| Status stacking and expiry | Unit (`14` §4) | The stacking table and expiry |
| Projectile lifecycle | Unit (`14` §4) | Lifecycle + per-projectile hit set |
| Pool round-trip per pooled type | Pool invariant (`13` §5.2, `14` §9) | Acquire/dirty/release/re-acquire equal to pristine |
| **Pool non-vacuity** | Pool invariant (`AGENTS.md` §4) | **Deleting `release` makes the round-trip red** — gate Part 2 |
| **Rule-coverage script** | Traceability (`14` §14) | Every listed `R-*` ID has ≥1 test named for it; **fails on a zero** — gate Part 1 |
| Determinism re-run | Determinism (`14` §6) | Same seed + tape ⇒ identical hash, twice — gate Part 3 |
| No-`switch`-outside-registry | Architecture (`14` §10) | The AST test covers M2's new dispatch table |
| No hot-path allocation | Perf (`14` §9) | `sim.hotPathAllocs === 0` under M2's load |

**Two things M2's tests must not become.** (1) A test that still passes when the implementation
body is deleted is **a defect, not a test** (`AGENTS.md` §4) — that is what gate Part 2 exists to
catch. (2) **No browser assert.** `14` §15.5: M2–M5 have "None — no Playwright assertion".

## 8. The feel criterion

**This is M2's actual acceptance criterion for the owner, and `15` §11.1 names it as the
thinnest part of the design.** `15` §11.1: "**Correctness gates cannot detect an unfun number,
because an unfun number is a correct number.** That is the precise shape of the gap."

**What a human is supposed to feel at M2 — `15` §11.5's M2 row, quoted.** Two observations, each
written as a **failable** condition, and `15` §11.5 rule 1 is why it is written *before* the
build: "A row whose criterion is chosen after watching the capture is not a gate — it is a
description."

| Lab | What must be observed | **The specific failure** — quoted from `15` §11.5 |
|---|---|---|
| `pnpm feel --lab damage` | **Hit readability:** a hit is visible as a hit — the number is legible at the distance the fight happens, a crit is distinguishable from a normal hit without knowing the colour convention, and a target's death is visible as death | "**FAIL if** the observer cannot say, without reading `09` §7, whether the last number was a crit — or whether the target died or merely stopped being drawn." |
| `pnpm feel --lab status` | **Status distinguishability:** burn, shock and slow are distinguishable from each other at a glance | "**FAIL if** two of the three read as 'the target looks wrong'." |

**What a human can and cannot judge at M2 — `15` §11.3.4's row, quoted, because it is what
keeps the row honest.** The questions a human **can** answer: "*Can I read a hit? Is the number
legible? Does a crit look different? Is a burn distinguishable from a shock? Is the target's
death visible as death?*" The questions they **cannot**: "anything about pacing, difficulty,
spawn density — none exists."

**How it is checked, concretely.**

1. **The harness shows exactly two things beyond geometry** (`15` §11.3.1): `DamageDealt`-driven
   damage numbers and hit flashes (`09` §7.2/§7.3). It "shows nothing else — no menus, no HUD,
   no level-up overlay, no results screen."
2. **The observer answers the `15` §11.5 questions in their own words, before discussion** —
   `15` §11.5 rule 3, "the one procedural defence against a group converging on 'it felt fine'".
3. **The verdict is recorded in the milestone's phase-exit report** (`15` Deferred item 10), so
   the observation survives even though the artifact is build output (`14` §15.5's Artifact
   retention note).
4. **A failed row blocks the milestone; it does not "carry a note"** (`15` §11.5 rule 2):
   "`AGENTS.md` §9's disposition rule applies: a finding is fixed or rejected in writing with the
   quoted line. 'It's subjective' is not a rejection."
5. **The headless gate is completely unaffected by it** (`15` §5 M2): "the harness's absence or
   failure cannot make the M2 gate pass."

**What the harness may NOT be — `15` §11.3.2's four failure modes, which are the reviewer's
checklist for M2's render diff.** (1) Not a second renderer — no particles, post-processing,
audio, camera shake, telegraphs or LOD. (2) Not a gameplay input path — it drives
`stepSimulation(sim, dtTicks, input)` exactly as M1's dev controls do, never mutates sim state,
and its keyboard capture is "synthesised into `InputFrame`s by the same adapter M7 will replace".
(3) Not a place to put a number — "**A tuning value that appears only in the harness is a
defect**, because it is a second definition site." (4) Not a gate.

**Why M2 and not M1.** `15` §11.6: "M1's non-goals forbid combat, so there is nothing to look at
and a harness there would be a renderer for an empty world, i.e. a §5 violation of its own."

## 9. Scalability property that must not break

**The scaling property M2 lands is the one the entire late-game load depends on: combat
populations are pooled with explicit capacities, and per-tick combat work allocates nothing.**

- **Every combat population is pooled.** `AGENTS.md` §4 names the list: "Pool anything
  high-churn (enemies, projectiles, orbs, damage numbers, particles) with explicit capacities and
  a safe full reset on release." M2's share is projectiles, zones and the damage-instance pool;
  `13` §5.5 owns every capacity value and `13` §5.6 the full pool inventory.
- **No allocation in the hot path.** The damage pipeline, status tick, targeting and projectile
  step are all reached from the fixed-timestep update. `13` §6.1 owns the binding rules; `13`
  §6.3 owns how a violation is caught. **`Array.sort` is banned for gameplay-affecting results**
  (`AGENTS.md` §4) and `13` §6.1 rules 2 and 4 name the substitute: "an explicit deterministic
  pass over the preallocated buffer". **Targeting's candidate list must therefore use that path,
  not a built-in sort** — `13` §4.2 mandates index-ordered candidate lists.
- **The status dispatch table must stay registry-keyed.** `AGENTS.md` §3: "Behaviour is
  data-driven and registry-keyed... Adding one is a new file plus a registry entry — it must
  never require editing an existing system." A new status effect at M3+ is a new module plus a
  registry line; if M2's dispatch table requires editing a switch, **M2 has broken the
  extensibility contract** and `14` §10's AST test catches it.
- **Caps are consumed, never raised.** `13` §3 owns them; `R-11.14` owns the hard caps.
  `AGENTS.md` §4's rule is exact: raising one in code to make a feature work is a defect, and
  the path to a genuine change is a rulebook amendment with a measured reason.
- **The harness must not become a scaling problem.** `15` §11.3.2 point 1: "If the harness needs
  a `13` §7 budget to be honest, it has grown past its purpose." M2's harness renders a small
  scene and no instancing strategy — the one thing it must not do is grow the performance work
  M6 owns.

## 10. Traps and known risks

Every item is from the design's own record. None is invented here.

1. **`REVIEW-FINDINGS` B7 — the damage pipeline's stage order is self-contradictory, and it is
   rated High.** `15` §5 M2: fix it **before** writing the pipeline, "or the implementation will
   encode whichever reading the worker picks". `REVIEW-FINDINGS` B7's evidence rows name three
   incompatible descriptions of the same arithmetic (the stage table at 5f-then-5b, an ordering
   diagram that omits 5b entirely, and §Status's "evaluated live at pipeline stage 5b"), plus
   `03`'s own rule forbidding a rewrite of `finalDamage` after it is computed. **The owner is
   `03`; the register's own rule 1 applies: "The owner wins; the consumer conforms."** T0 is
   therefore an **owner-document fix assigned by the coordinator**, not a code task, and it is
   the one item in this plan whose write scope lies outside the milestone's source prefixes.
   **This plan does not resolve the arithmetic** — `AGENTS.md` §8: a worker who finds the design
   wrong stops and returns it.
2. **`REVIEW-FINDINGS` S8's four stores are M2's to hash, and the count is inconsistent.**
   `15` §5 M1 assigns the S8 fix to M1, but two of the four stores `14` §Deferred item 10 names
   are **created by M2** — `R-7.5`'s `Invulnerability.untilTick` and `R-3.12`'s
   `KnockbackState.immunityUntilTick`. **So M2 must ensure the stores it creates land in the
   `=hashed` list**, and if M1 shipped before the `02` §7.4 amendment, M2 inherits the gap.
   Note `15` §5 M1 says "five live component stores" while `14` §Deferred item 10 enumerates
   **four** — **that discrepancy is a finding to raise, not a number to pick.**
3. **The harness is the most likely place for M2 to violate `AGENTS.md` §5.** `15` §11.3.2
   names four ways it becomes the thing it prevents, and `15` §11.3.2 point 3 is the subtlest:
   a tuning value that appears only in the harness is a second definition site. **A reviewer
   should grep the harness diff for a literal number that has no `R-*` or content-record home.**
4. **`15` §11.8/P1 — two rulebook gaps that M2's own feel rows touch.** "**(a) There is no
   defined measure of enemy density**... **(b) There is no defined measure of whether attack
   cadence keeps a full encounter active**". Both are `01`'s gaps, raised as gaps rather than
   filled, and **neither gates M2** — `15` §11.8: "No number is invented and nothing in §11 is
   gated on the answer." **M2's rows observe readability, not density**, which is why the gap
   bites at M4 instead. A worker must not invent a density metric in the harness.
5. **`16` §5.1's `elite_stormshell` row is `TBD` (P4), and `16` §5.1's build sheet is M2's
   draw source.** `15` §11.8/P4: "A §11.5 row that asks whether 'each type feels different'
   cannot be judged on an object with no defined size." **M2's labs use the player capsule and
   fixture targets, not elites** (`15` §5 M2 Non-goals: "the harness shows the **damage lab**,
   not a fight"), so P4 does not block M2 — **but T8 must read §5.1 and must not silently
   substitute a size for a `TBD` row.**
6. **`16` §5.3 point 5 is binding on T8 and is the one that makes the owner's goal real.**
   "**A placeholder that takes a special code path is a defect**, because the swap would then be
   a code change." `15` §11.3.1 restates it: "The harness therefore uses the same
   `InstancedMesh`/`SkinnedMesh` decision `09` §3.1 specifies, the same instance-data bridge
   `09` §4 defines." **M2's harness is the first code that proves this property holds** — if it
   draws through a debug path, the "swap the model later" contract is already broken at M2.
7. **The `content/keys` write is a real serialization point, not a formality.** `15` §6
   serializes M2 → M3 → M4 on that prefix, and `15` §5 M2 records why the old scopes *looked*
   disjoint: "The invented M2 prefix `sim/status` hid this — the old scopes looked disjoint
   because one of them named a directory that does not exist." **A coordinator running M2 ∥ M3
   concurrently contradicts `15` §8 rule 1** ("One artifact, one writer, at any instant").
8. **`14` §15.5's hand-off to `14`'s owner leaves one thing open, and M2 is the first milestone
   affected.** `14` §Deferred item 15: whether "the §11.5 capture exists and is non-empty" is a
   **machine-checkable precondition** of M2–M5 being called done, or whether the capture is
   required only at the milestone's `15` §5 exit review. `14` states its own default and flags
   that it **changes an exit gate**: "a gate change is the owner's call, not a `14` edit made
   quietly." **M2's plan must not assume either answer** — T9 produces the artifacts, and the
   coordinator escalates the precondition question.
9. **`13` §11.1's counters are cited, never restated** (`15` §11.7 point 6). M2's load proof, if
   one is used, names the metric and its owner. `13` §11.1 and `13` §11.2 own the collection
   discipline ("**Marks, not allocations**... a **fixed-size ring buffer**... never per entity").
10. **A test that cites no rule ID is not a rule test** (`15` §5 M2). The coverage script's job
    is to make that mechanical. **And `14` §4's existing rows are the list — re-deriving it would
    produce a second definition site.**
11. **`AGENTS.md` §10's `pnpm feel` row does not exist.** `15` §11.5 declares the script but no
    runnable command exists. T1 lands it; until then the two playtest rows are **blocked, not
    approximated** (`AGENTS.md` §10's own instruction).
12. **`15` §11.5's M2 JSON half is mechanical and cross-checks the headless gate.** The damage-lab
    `.json` carries "the replay tape id, the seed, and the state hash at each `14` checkpoint".
    **`14` Deferred item 3 owns the checkpoint cadence** (default every 60 ticks) — M2 must
    import it, not choose it.

## 11. Out of scope for this milestone

Drawn from `15` §5 M2's Non-goals and the surrounding design, not invented:

- **No abilities or upgrade effects.** That is M3 (`15` §5 M2). `src/sim/abilities/**` and
  `src/sim/upgrades/**` are not M2's scope.
- **No enemies.** "No enemies (M4) — tests use fixtures, and the §11.3 harness shows the
  **damage lab**, not a fight; pulling M4's spawn director forward is a §5 violation and the
  harness is explicitly not a licence for it" (`15` §5 M2). `src/sim/spawn/**`, `src/sim/ai/**`
  and `src/sim/boss/**` are M4's.
- **No drops implementation.** `15` §5 M4 puts `src/sim/combat/drops.ts` (the `R-5.14`/`R-9.3`
  reward step) in **M4's** scope even though the file lives under `combat/`. **M2 must not write
  it.**
- **No instancing strategy, no tier system, no asset pipeline, and no `13` §7 budget.**
  `15` §11.3.2 point 1: "all three of which stay M6's."
- **No particles, post-processing, audio, camera shake, telegraphs or LOD** in the harness.
- **No menus, HUD, level-up overlay or results screen.** `15` §11.3.1: "Those are `08`'s and
  they arrive at M7."
- **No Playwright assertion for M2**, and no machine gate invented to fill the row
  (`14` §15.5, `15` §11.3.5).
- **No `pnpm feel` for a milestone other than M2's two labs.** `15` §3.2: "the parts aimed at
  M2/M4/M6 (damage breakdown, spawn-director view, frame-time breakdown) stay with those
  milestones."
- **No scope above the brief's MVP ceiling** (`AGENTS.md` §5).