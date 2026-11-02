# `docs/plans/` — per-milestone implementation plans

**Status:** in progress. **Owner:** the coordinator. **Derives from:** `docs/design/15-roadmap.md` §3, §4, §5.

> **This directory was written by two workers, and both halves have landed.** M0–M2 came from
> one; **M3–M8 and their rows came from a sibling.** The table below was the interface between
> them, the split is now complete, and **§3's table and §5's dev-mode table are fully filled.**
> `[CORRECTED 2026-10-31 — this note previously described the coordination as in progress and told
> the sibling to fill `*(sibling worker)*` cells. Both workers finished, every row is filled, and
> that instruction was stale text addressed to a worker who was no longer running.]`
> **What is still owed is the `M⁻¹` row in §3** — that rung has no plan, and the row is left in
> place rather than deleted, per §3's own note. **Do not restructure the table, renumber its middle
> column, or reorder its rows** — the milestone order is `15` §3's and is not this file's to change.

## 1. What a plan in this directory is, and what it is not

`15-roadmap.md` says **what** each milestone is and **when** it is done — its Goal, Read list,
Deliverables, Exit gate, Non-goals and Blocks (`15` §5, one `### M-n` section per milestone), and
its browser/playable status (`15` §3.1). **A plan in this directory says *how*:** the work
breakdown, the order, the interfaces, the files, the tests, and the traps.

**A plan derives from `15`; it does not restate it.** Where a plan would repeat `15`, it **cites
the section instead** (`AGENTS.md` §1: a shared artifact has exactly one owner). Three rules are
binding on every file here:

1. **Cite by section or rule ID, never by line number** (`07-ARCHITECTURE-REVIEW.md` §3a).
2. **Never restate a rulebook number** — cite the `R-*` ID; the reader looks it up in
   `01-core-rules.md`.
3. **Do not invent design.** If `15` or the design set is silent, **flag it as a gap with the
   section you checked** (`AGENTS.md` §8: silence is an escalation, not a licence).

## 2. Required structure per plan

Every plan carries these eleven sections, in this order. The shape is stable so a reviewer can
diff two plans against each other.

| § | Section | What it holds |
|---|---|---|
| 1 | What this milestone is | 2–4 lines, citing `15` §5's Goal |
| 2 | Milestone visibility | The accessible / playable / dev-mode table, from `15` §3.1 |
| 3 | Exit gate — exactly how it is checked | The command(s), the named artifact, whether Playwright applies, and `14` §15.5's row |
| 4 | Work breakdown — ordered tasks | `# / Task / Module(s) + write scope / Depends on / Acceptance check / Est.` |
| 5 | Order and dependencies | Why this order; what blocks what |
| 6 | Interfaces this milestone freezes or consumes | Types, registries, `R-*` IDs — **cited, never restated** |
| 7 | Tests this milestone adds | Mapped to `14` §2's taxonomy kinds |
| 8 | The feel criterion | What a human should feel and how it is checked (M2–M5 especially) |
| 9 | Scalability property that must not break | The module(s) it lands in, and the property |
| 10 | Traps and known risks | From the design's own Deferred sections + review findings |
| 11 | Out of scope for this milestone | From `15` §5's Non-goals |

**A task row is dispatchable when it has a write scope.** `AGENTS.md` §2 makes the coordinator a
dispatcher, not a keyboard, and `15` §8 rule 3 requires a milestone's write scope to be declared
**before it starts**. A task with no write scope cannot be dispatched safely — **and a task
whose write scope is an invented path is worse than one with no scope**, because it makes a real
overlap between two workers invisible (`15` §6, `15` §4.1).

## 3. The plan index

**Read the `15` sections first**; the `Plan` column names the file that says *how*.

| M | Name | Layers (`15` §3) | Plan | Opens in a browser? (`15` §3.1) | Playable? (`15` §3.1) | Exit gate (`15` §3) |
|---|---|---|---|---|---|---|
| **M⁻¹** | Defect fix round | n/a (docs) | **No plan document — see §8.** `15` §3's owning doc is `REVIEW-FINDINGS` | No — docs only | No | All 6 blockers closed; each fix reviewed by a session that authored neither it nor the register |
| **M0** | Boundary and contract freeze | L0, L1, L4, L6, tooling | [`M0-boundary-and-contract-freeze.md`](M0-boundary-and-contract-freeze.md) | **Yes — a blank canvas** | No | Lint + arch test enforce the layer model; `core` **and** `content` compile; negative import test fails the build; **canvas shell boots** |
| **M1** | Headless deterministic engine | L0, L1, L2, L3, L5, L6 | [`M1-headless-deterministic-engine.md`](M1-headless-deterministic-engine.md) | **No** — M0's shell still opens, empty canvas | No | A seeded headless run replays to an identical state hash, twice; **dev overlay works and is absent from the production build** |
| **M2** | Combat core | L2, L4 | [`M2-combat-core.md`](M2-combat-core.md) | **Yes — the feel-check harness** | **No — a lab, not a game** | Damage/status/targeting rules pass headless unit tests; pools round-trip; **plus the §11.3 harness and §11.5 playtest rows** |
| **M3** | Build system | L1, L2 | [`M3-build-system.md`](M3-build-system.md) | **Yes — the feel-check harness** | **No — a lab, not a game** | An upgrade offer is generated, applied, persisted in-run, and replayed to the same hash |
| **M4** | Enemies and spawning | L1, L2 | [`M4-enemies-and-spawning.md`](M4-enemies-and-spawning.md) | **Yes — the feel-check harness** | **No — a lab, not a game** | The director holds the caps under the stress scene; boss FSM steps deterministically |
| **M5** | World, stages and Survival | L1, L2 | [`M5-world-stages-and-survival.md`](M5-world-stages-and-survival.md) | **Yes — the feel-check harness** | **No — a lab, not a game** | A Classic run advances region 1→2→3 **and a Survival run reaches its first boss**, headlessly |
| **M6** | Render and presentation | L4, L2, L3, L5 | [`M6-render-and-presentation.md`](M6-render-and-presentation.md) | **Yes — moving 3D** | **Almost** | The M1 replay renders; budgets measured on the stress scene at all three tiers |
| **M7** | UI and the playable loop | L5, L6, L3 | [`M7-ui-and-the-playable-loop.md`](M7-ui-and-the-playable-loop.md) | **Yes — the game** | **Yes — first playable** | A human plays a full Classic run **and a Survival run** in the browser; flow evidenced per §6 |
| **M8** | Persistence and meta | L3, L1 | [`M8-persistence-and-meta.md`](M8-persistence-and-meta.md) | **Yes** | **Yes + persistence** | Essence survives reload; a v1 fixture migrates forward to the current version |

**Notes on the columns, so the sibling's edit is additive and unambiguous.**

- **Layers** and **Exit gate** are `15` §3's milestone table verbatim in substance. The gate
  column here is `15` §3's **one-line** form; a plan's §3 carries the full, runnable condition.
- **Opens in a browser?** and **Playable?** are `15` §3.1's answers — **use them, do not invent
  new ones.** `15` §3.1's M2–M5 row is "Yes — the feel-check harness (§11.3)" / "No — a lab, not
  a game", and its note says the rows are amended from M2 onward by `15` §11.3. **A sibling
  filling M3–M5 should copy `15` §3.1's wording for those rows** and `15` §3.1's M6/M7/M8
  wording for theirs.
- **M⁻¹'s row is listed for ladder completeness.** `15` §3.1 and `14` §15.6 both record it as
  docs-only with no source tree and no browser evidence. If the sibling owns the M⁻¹ plan, this
  row's `Plan` cell is theirs to fill; **if no M⁻¹ plan is written, leave the cell reading
  `*(sibling worker)*` rather than deleting the row** — a missing ladder rung reads as an
  oversight, and `15` §3's ladder covers **eleven milestones** (`M⁻¹`, `M0`…`M8`) in **eight table rows**, `M2–M5` being one combined row. ***[corrected 2026-11-02]* This said "has ten rows", a count `15` §11.1 itself carried until it was corrected; **`M7.5`'s insertion added an eleventh milestone and an eighth row** (`M⁻¹`, `M0`, `M1`, `M2–M5`, `M6`, `M7`, `M7.5`, `M8` — `M2–M5` is combined). The milestone count and the row count are different numbers and this line had neither.***

## 4. Browser evidence — which milestones assert, and which capture

**This is the single most easily-got-wrong column in the set, and the design fixes it in two
places.** `14` §15.5 is the definition site for the browser half of every milestone; `15` §3.1
owns which milestones have a surface at all. **Do not add a Playwright assertion to a milestone
the table below marks capture-only** — `15` §11.3.5 and `14` §15.5 both call an invented
assertion a **fake gate** (`AGENTS.md` §5).

| Milestones | `14` §15.5 row | Playwright assertion? | Evidence |
|---|---|---|---|
| **M0** | Machine-asserted | **Yes** — `pnpm test:browser -- --grep "@M0"` | `artifacts/browser/M0-canvas.png` + `M0-console.log` |
| **M1** | **No browser evidence. Does not apply.** | **No** — the one milestone with no browser surface (`14` §15.6) | Headless suite output |
| **M2–M5** | Capture-only, **owner-accepted** | **No — none.** "The harness is dev-gated and the thing being judged is not machine-assertable" | `15` §11.5's artifact per milestone, under `artifacts/playtest/` |
| **M6, M7, M8** | Machine-asserted | **Yes** — plus a subjective half for M6/M7 that is owner-accepted | `14` §15.5's artifacts, **plus** `15` §11.5's `artifacts/playtest/` row |

**Two things a plan must not do here.** (1) **Do not invent a control for a capture-only row.**
`14` §Deferred item 15 states that `14` §15.4's vacuity controls ("every spec fails on a blank
page") **structurally cannot cover** a capture-only row, because it is not a spec. **Stating
that plainly beats a control that appears to cover a row it does not.** (2) **Do not claim a
gate is machine-verified when it is owner-accepted.** `15` §11.7 point 5: the playtest rows "are
**not** called 'verified', and a milestone that produced a capture but no verdict is not done."

**`15` §11.5's playtest rows are per-milestone and are not in the table above** — they are in
`15` §11.5 itself, with a command, a failable observation, and a named artifact per row. A plan's
§8 cites its own rows there rather than restating them.

## 5. Development mode — one system, extended per milestone

**There is exactly one dev mode, and it is designed in one place: `15` §3.2.** It is assigned to
**M1** and extended by later milestones that need a view for their own verification. **A plan
must not design a new dev system**; it says what its milestone adds to the existing one.

| Milestone | Dev-mode affordance | Source |
|---|---|---|
| **M0** | **None.** M0 ships the *host* — the page and canvas M1's overlay mounts into | `15` §3.2 |
| **M1** | The core half: tick counter, state hash, the `R-16.1` stream states, per-system timing vs `13` §3, entity/pool counts vs caps, **the hash-diff view**, fixture loader, step/pause/advance controls | `15` §3.2, `15` §5 M1 |
| **M2** | The damage breakdown | `15` §3.2 |
| **M3** | The offer-set view on M1's overlay (`(runSeed, drawsSoFar)` + the drawn set); the harness gains the real level-up offer | `15` §3.2, §11.3.1 |
| **M4** | The spawn-director cap view — **blocked on `15` Deferred item 9** (what the overlay may show of enemy/spawn internals) | `15` §3.2, `15` Deferred item 9 |
| **M5** | The run/stage view (current region, portal charge, Survival cadence timers), through the same channel M4 established | `15` §3.2 |
| **M6** | The frame-time breakdown per `13` §7 — `13` §11.3's overlay, `F3` / `?perf=1`, off by default, excluded from shipping builds | `15` §3.2, `13` §11.3 |
| **M7** | **None new.** Consumes M1's overlay, M6's perf overlay and `14` §8's `window.__horden` test API; keeps all dev surfaces compiled out of production | `14` §8, `13` §11.3 |
| **M8** | **None.** `15` §3.2's extension list names M2, M4 and M6 only — M8 adds no dev affordance | `15` §3.2 |

**The hard constraint, because a dev overlay is the most tempting place to break the
architecture** (`15` §3.2): it must **not** be a back door into `sim` (debug reads go through the
same L5 view-model every other UI surface uses); it must **not** feed state back into the sim
(debug stepping **drives** `stepSimulation`, it does not mutate sim state); every affordance is
manufactured input or observation, **never a gameplay shortcut that skips a rule**; and an
unfinished dev affordance ships **visibly disabled and labelled**, or it does not ship
(`AGENTS.md` §5).

> **Open, and flagged rather than invented.** `15` §3.2's **gating mechanism** is marked
> `[DEFAULT — OPEN-QUESTIONS]`, and `15` Deferred item 8 keeps two questions open: **(b)** whether
> a production build ships any dev surface, and **(c)** whether there is a separate `dev` entry
> point. `13` §11.3's perf overlay carries its own toggle (`?perf=1`), and `14` §8/§Deferred
> item 5 leaves the `window.__horden` guard open too. **No plan in this directory decides any of
> them** (`AGENTS.md` §8); each records the question and the section it is owned by. What is
> **not** open is the exit-gate assertion every dev surface shares: **absent from the production
> bundle, asserted by grepping the built output, not by inspection** (`15` §3.2).

## 6. Objects and the 3D model pipeline — owned by `16` and `09`, built at M6

The owner's requirement — solid per-object specs plus importing common 3D model formats, "not
beautiful models, just workable for testing" — **is designed, and its ownership is split**:

| Part | Owner | Where |
|---|---|---|
| The GLB authoring contract (units, Y-up, +Z forward, feet-centre pivot, clip names, caps) | `09` §11.3 | **Already specified** — cite, do not re-author |
| Accepted import formats (glTF/GLB, FBX, OBJ) and the build-time converter | `09` §11.4–§11.6 | **Already specified** — the **runtime parses none of them**; the shipped artifact is always a conforming GLB |
| Per-object records, the placeholder build sheet, the swap contract, the intake gate | `16-object-specs.md` | **M6's build sheet is `16` §5**; the swap contract is `16` §6 |
| The converter and loader that **implement** the intake | **M6** | `src/services/assets/**` (`15` §5 M6) |
| The add-or-replace-a-model recipe | `10` §7.8 | 6 steps; **"modify nothing in `src/`"** — a swap is one `.glb` in, one out, and two record fields |

**Sequencing is `15` §3.3's and is not a plan's to move:** objects and intake land at **M6**,
not earlier — "M1–M5 are headless and need no mesh at all". **What a plan must not do is invent
a pipeline.** The one thing every plan touching an object must carry is `16` §5.3 point 5: **a
placeholder that takes a special code path is a defect**, because the swap would then be a code
change.

> **Known gaps, already escalated in `15` and recorded here so a plan cites rather than
> re-derives them:** `15` §10.1's **E1** (`content/elites/` vs `content/enemies/elites/`, from
> `10` §3.1 vs §7.3) and **E2** (save schemas have no subtree in `10` §3.1). `15` names both as
> `10`'s owner's calls and states "neither is a blocker for M0–M3". And `15` §11.8's **P4** —
> `16` §5.1's `elite_stormshell` row is `TBD`.

## 7. Concurrency — how these plans are dispatched

`AGENTS.md` §2 governs dispatch, and `15` §8 is its roadmap-level restatement. The rules a
coordinator working from this directory needs:

1. **At most 4 delegated workers in flight**, counting every delegation mechanism; the rest are
   queued (`AGENTS.md` §2, `15` §8).
2. **One artifact, one writer, at any instant** (`15` §8 rule 1). Two workers never hold the same
   file.
3. **Disjointness is a property of file paths, not layer names** (`15` §8 rule 6). Two milestones
   whose layers differ but whose write prefixes overlap **are not parallel**.
4. **A milestone's write scope is declared before it starts** and appears on its task record
   (`15` §8 rule 3). **A task with no write scope cannot be dispatched safely.**
5. **The coordinator verifies the artifact on disk before believing any completion report**
   (`15` §8 rule 4, `AGENTS.md` §6: "A worker's report is a self-report, not evidence").

**The serialization points a plan must state, from `15` §6:** M⁻¹ → M0 → M1; M1 is a
serialization point for everything after it; **M3 ∥ M4 is not safe** (both write
`src/content/registry/**` and `src/content/keys/**`); **M2 ∥ M3 is not safe** (both write
`src/content/keys/**`); **M6 ∥ M7 is not safe** (both write the projection consumer and the
damage-number artifact); **M8 ∥ M6 is safe**; and `src/app/**` is **partitioned, not
arbitrated** (M0 entry, M1 dev, M7 routes).

## 8. Status of this directory

**Written:** the plans for M0–M8 and this index. **§3's table is complete** — M0–M2's rows were written by one worker, M3–M8's by a sibling, and both halves landed without touching each other.
**Not written:** the plan for M⁻¹ — the row is left in place rather than deleted, per §3's note. **That is the only incomplete cell in this directory**, and it is deliberate: M⁻¹ is a defect-fix round over the design set, not a build milestone, so a plan document for it may not be the right artifact. Deciding that is the coordinator's, and it is recorded as owed rather than silently dropped.

**Nothing in this directory has been executed.** No milestone has been built; there is no `src/`
tree, and `AGENTS.md` §10's command table is a declared TODO. **Every command a plan names is
marked with the milestone that lands it** — none is invented, and none has been run.