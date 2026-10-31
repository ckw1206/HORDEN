# M2 — Combat core: task plan

**Roadmap:** `15-roadmap.md` §5, `### M2 — Combat core`. **Gate:**
`pnpm run test -- combat` plus the measurable conditions below.

## Pre-work findings (verified by the M1 session before dispatching M2 work)

**PW-1 — `src/render/harness/**` is declared by `15` §11.3 but absent from `10` §3.1.** `15` §11.3
scopes it, `15` §5's M2 write-scope row amends it in, and `15` §3.2 gives M2 an L4 layer for it — but
`grep -c "render/harness" docs/design/10-modules.md` → **0**, while `10` §3.1 is the document that owns
the path list (`AGENTS.md` §1: a shared artifact has one owner). `10` §3.1's `src/render/` row lists
`scene/ camera/ actors/ effects/ telegraphs/ shake/ audio/ snapshot/` and no `harness/`. **Same class as
M0's intake findings.** Fixed in **T20** (a doc-only change), not by a worker inventing a path.
**RESOLVED (T20):** `10` §2.3's L4 row, §3.1's tree and §3.2's table now list `render/harness/`
(kebab, as a child of the existing L4 `src/render/`), citing `15` §11.3 as owner and its M6
deletion per §11.3.5.

**PW-2 — M2's write scope does not include `src/sim/systems/**`, but `10` §3.2 assigns M2 three
systems to that directory.** `10` §3.2 rows: `sim/systems/targeting-system`, `ability-system`,
`projectile-system`, `collision-system` each name `sim/combat/*` as their implementation. `15` §5's M2
scope lists `src/sim/combat/**`, `src/content/keys/**`, `tests/unit/combat/**`,
`src/render/harness/**`. **`src/sim/systems/**` is where the SystemDefs live** (`sim/systems/registry.ts`
is M1's). **Resolution: the system *files* are `sim/combat/**`'s job per `10` §3.1's L2 row** ("one file
per system + `registry.ts`" is `sim/systems/`), so **M2 registers its systems by adding to
`REGISTRY_DEFS`**, which is `sim/systems/**`. **This is a real scope conflict between two design docs**
and is recorded in T20 as a doc amendment rather than silently crossed.
**RESOLVED (T20):** `10` is the path-list owner (`AGENTS.md` §1), and its §2.3/§3.1/§3.2 place one
SystemDef file per system at `sim/systems/` with the logic at `sim/combat/`. **`15` §5 was the wrong
side**, so its M2 scope now includes `src/sim/systems/**` (the six files
`targeting-system.ts`, `ability-system.ts`, `projectile-system.ts`, `collision-system.ts`,
`damage-system.ts`, `status-effect-system.ts`); `10` §3.3 records the resolution as **C22**.
`content/keys` is untouched (§5 row 3).

**PW-3 — `Q-21` blocks only the *first entity-destroying system*, not M2 as a whole.** `EntityTable.
generations` is not hashed; a generation can diverge without moving a store row. M2's status/health
pipeline destroys entities. **Decision: T22 (health/death/pooling) must not dispatch until `Q-21` is
answered**, but T20 (docs), T21 (damage pipeline) and T23 (targeting/collision) are unaffected — the
damage pipeline computes and applies damage without freeing handles.

## Rule coverage obligations (`15` §5's measurable gate)

Every `R-5.*`, `R-6.*`, `R-7.*`, `R-8.*` ID in the Read list must resolve to **at least one test whose
name contains that ID**, and the suite must **fail if any listed ID has zero**. Measured:
**51 IDs** — `R-5.1`–`R-5.17` (17), `R-6.1`–`R-6.13` (13), `R-7.1`–`R-7.10` (10), `R-8.1`–`R-8.11` (11).

**T21 builds the coverage checker as part of its own change** (`AGENTS.md` §3: a rule with no check is
dropped silently).

---

## Task 20: docs pre-work: reconcile `10` §3.1/§3.3 with `15` §11.3 and §5

**Write scope:** `docs/design/10-modules.md`, `docs/design/15-roadmap.md` (only if a correction is
needed there), `docs/plans/M2-tasks.md`.
**Layer:** doc-only, no code.

**Deliverables.**
1. Add `render/harness/` to `10` §3.1's L4 `src/render/` row and to §3.1's tree, with `15` §11.3 as the
   citing owner and its M6 deletion stated (per §11.3.5).
2. Resolve PW-2: state in `10` §3.3 that M2's system files live under `sim/combat/**` and that
   `sim/systems/**` is touched **only** to add registry entries — or correct `15` §5's write scope.
   **Pick one, cite the doc that wins, and say why.**
3. **Do not restructure `content/keys`** — `15` §5 says it is shared with M3/M4 and "appended to, never
   restructured mid-flight".
4. Verify both changes against `10` §3.1's own tree diagram so the prose and the tree agree.

**Acceptance:** `grep -c "render/harness" docs/design/10-modules.md` → ≥1; the tree and the L4 row
agree; PW-2's resolution is stated in one of the two docs with a citation; **no code written**.

---

## Task 21: the damage pipeline, in `R-6.13`'s fixed stage order — **MERGED @ `2543d21`**

**Verified by the coordinator:** stage order reads `5f`→`5c`→`5b` at
`src/sim/combat/damage-pipeline.ts:126-134`, matching `R-6.13` verbatim. **The order guard is real** —
mutating the code to the rejected `5f`→`5b`→`5c` fails **4 tests**. The coverage checker's own
substring bug (`R-6.1` matching inside `R-6.13`) was self-caught and fixed with a whole-token match.
`friendlyFire` is real, used at stage 0, and tested **in both directions**. Doc amendment for
`R-6.11` landed in `03` §2 in the same change.
**Merged state:** 43 files / 402 tests · determinism 13/13 · lint 0 · typecheck 0.

**Write scope:** `src/sim/combat/**` (damage pipeline, stats/modifier recompute), `src/content/keys/**`
(append only), `tests/unit/combat/**`.
**Layer:** L2.

**Deliverables.** The damage pipeline implementing `R-6.13`'s normative order — *"step 5 (defender
resistance) → `5f` (floor) → `5c` (per-hit cap) → `5b` (amplifier) → step 6 (shield absorb)"* — with
`finalDamage` set at the **last** sub-stage and never rewritten (`R-6.1`). Stat and modifier recompute.
`DamageDealt` emitted per `02` §8.2.

### Rulebook values, transcribed for the dispatcher's use

- `MIN_DAMAGE = 1.0` (`R-6.7`).
- `5c`: `damageCapPerHit = 0` means **uncapped / pass-through**, *not* a cap of zero (`R-6.13`).
- `5b`: `M = 1 + SHOCK_DAMAGE_TAKEN_PCT × shockStacks + VULN_DAMAGE_TAKEN_PCT × vulnStacks`, with
  `SHOCK_DAMAGE_TAKEN_PCT = 0.15` and `VULN_DAMAGE_TAKEN_PCT = 0.25` (`R-8.7`).
- `R-6.13`'s own worked table — **adopted `A = M × min(cap, f)`** vs **rejected `B = min(cap, M × f)`**,
  `f = max(MIN_DAMAGE, D5)`:

  | `D5` | `damageCapPerHit` | `M` | adopted `A` | rejected `B` | differ? |
  |---|---|---|---|---|---|
  | 0.005 | 0.25 | 1.0 | 0.25 | 0.25 | no |
  | 0.005 | 0 | 2.2 | 2.2 | 2.2 | no |
  | 0.005 | 10.0 | 2.2 | 2.2 | 2.2 | no |
  | 0.005 | 1.0 | 2.2 | **2.2** | **1.0** | **yes** |
  | 5.0 | 2.0 | 2.2 | **4.4** | **2.0** | **yes** |

  Use these five rows as the discriminating test cases. **Rows 4 and 5 are the ones that prove the
  order**; rows 1–3 must agree, and asserting that they agree is the control that shows the test is
  measuring the ordering rather than a constant.
- `R-8.11`'s "capped to 0" is a **phase-wide damage lock via the i-frame path** (`R-12.5`, `R-7.5`),
  **not** `damageCapPerHit = 0`. `5c` has no zero-clamp branch.

**Critical:** implement `R-6.13` **as written** — `15` §5 records that the old B7 stage-order defect is
**closed** and that *"implementing `R-6.13` as written **is** the fix."* Do not reorder.

**Requirements.**
1. `5c`'s position is **observable**, not a don't-care: when `0 < damageCapPerHit < MIN_DAMAGE`, the
   alternative order is arithmetically different (`R-6.13`). **Test both orders and show they differ** —
   a test where the two coincide proves nothing.
2. Every test name contains the `R-*` it asserts. **A test that cites no rule ID is not a rule test.**
3. **Rule-coverage checker in the same change**: a script/test that enumerates the 51 IDs and **fails if
   any has zero tests naming it**. Paste the count.
4. **Non-vacuity, measured** (`AGENTS.md` §4): delete a pipeline stage body and show the test goes red.
   Two runs, pasted.

**Acceptance:** the pipeline order matches `R-6.13` line-for-line; coverage count pasted; the
`5c`-position test shows the two orders differ; violations of §4 determinism absent (no allocation in
the hot path, no iteration-order dependence).

---

## Task 22: health, death, DYING pooling — **BLOCKED on `Q-21`**

**Do not dispatch until `Q-21` is answered.** M2's health/death path frees handles, and
`EntityTable.generations` is not hashed, so a generation divergence could be invisible. The owner's
answer determines whether generations are folded first (which changes the hash domain and every golden).

**Write scope:** `src/sim/combat/**`, `tests/unit/combat/**`.

**Deliverables.** Health/death/DYING pooling; pool round-trip per pooled type with the **measurable**
non-vacuity the roadmap demands: *"deleting the pool's `release` body must make the round-trip test
fail. Two runs — with and without the body — and the second must be red."*

---

## Task 23: targeting with documented tie-breaks, plus collision — **MERGED @ `4826ff3`**

**Verified by the coordinator:** 47 files / 453 tests · determinism 13/13 · lint 0 · typecheck 0.
**The tie-break guard is real** — mutating `d2 < bestD2` to `d2 <= bestD2` (last-wins) fails the
constructed-tie test (*"tied at d2=25: ids 9 and 3"*). Ties are genuinely constructed and inserted in
**descending id order**, so a last-wins implementation cannot pass.
**Scope expansion examined and ACCEPTED:** T23 added `src/sim/spatial/spatial-hash.ts`, which its brief
did not list. The claim is verified, not relayed — `10` §3.3 row 415 and conflict row **C5** both name
`sim/spatial/spatial-hash` as the **single owner** (`"Single owner sim/spatial/spatial-hash.ts; combat
*reads* it through sim/spatial"`), so this is the design's own path rather than an invention, and no
other M2 task owned one. `world.spatialHash` stays **excluded from the R-16.5 hash** as derived state
(`"rebuilt from positions every tick (R-2.10)"`), so the type change did not move the hash domain.
**Reported dependency gap, not worked around:** targeting/collision read stores (Transform, Health,
Target) whose schemas other tasks own and which do not exist yet, so the systems are real drivers that
are idle until a store is installed. LoS and ground-clamping are injected predicates, stubbed as
"unobstructed ray" / `floorY = 0` pending `07` §4-5's world geometry.

**Write scope:** `src/sim/combat/**` (targeting, collision), `tests/unit/combat/**`.
**Layer:** L2.

**Deliverables.** Target-set resolution from the spatial hash (`10` §3.3, `R-5.6`) with `R-5.*`'s
documented tie-breaks; collision layer tests (`R-2.4`, `R-2.8`).

**Requirements.** Tie-break tests must **construct ties** — a test whose ties never occur cannot show
the tie-break. Test both directions: the tie resolves to the documented winner, and a non-tie does not
get reordered.

---

## Task 24: the six statuses and the stacking table

**Write scope:** `src/sim/combat/**` (`status.ts`, `status-effects/**` + `registry.ts`),
`src/content/keys/**` (append), `tests/unit/combat/**`.

**Deliverables.** The six statuses with `R-7.*`'s stacking table; `StatusEffects` instances per `02`
§4.4; the effect dispatch table keyed on `content/keys` (**no `switch` on a content kind outside its
registry** — `AGENTS.md` §3, enforced by T1x's existing `no-switch` test).

---

## Task 25: projectiles and zone pools

**Write scope:** `src/sim/combat/**` (projectiles, zones), `tests/unit/combat/**`.

**Deliverables.** Projectile and zone pools with the caps from the design (**do not raise a cap in code
to make a feature work** — `AGENTS.md` §4). Homing steer, integrate, lifetime, queue hits (`R-5.8`).
All `Projectile` fields hashed per `02` §7.4.

---

## Task 26: the §11.3 feel-check harness (`src/render/harness/**`)

**Write scope:** `src/render/harness/**`, `tests/**` (its own tests). **L4.**
**Depends on:** T20 (the path must exist in `10` first) and T21.

**Deliverables.** The minimal-render harness: `16` §5's placeholder set as flat primitives, fed by
`02` §9.1's `RenderSnapshot`, with `13` §11.1's counters beside it and damage numbers / hit flashes
from `02` §8.2's `DamageDealt` (`09` §7.2/§7.3). Dev-gated: **a visitor is not shown it.**

**Requirements.**
1. **It must not make the M2 gate pass** — *"the harness's absence or failure cannot make the M2 gate
   pass"* (`15` §5, `AGENTS.md` §6). Prove the headless gate is green with the harness deleted.
2. It reads only the snapshot and events — **never** sim internals (`15` §5 M1's LAY-1 warning).
3. **No `three`, no React, no R3F** if a lighter path suffices — check what `15` §11.3 chooses and
   conform. If it does use three, it must import nothing upward from `ui`/`app`.
4. Browser evidence: a **named artifact** with the exact command that produced it (`AGENTS.md` §6).

---

### Review and gate sequence

1. T20 → merge (docs first, so code tasks build on a correct path list).
2. T21, T23, T24, T25 in parallel (disjoint files), then T22 when `Q-21` is answered, then T26.
3. **Independent review round against one frozen revision**, reviewers on narrow slices, each given one
   adversarial question — the workflow that found M1's gate defect.
4. Gate: `pnpm run test -- combat`, the 51-ID coverage count, the pool non-vacuity red run, and both
   determinism hashes — **all pasted, numbers measured not estimated**.
5. **The §11.5 playtest rows (`pnpm feel --lab damage`, `--lab status`) are owner-accepted, not
   machine-verified**, and are reported separately from the gate.
