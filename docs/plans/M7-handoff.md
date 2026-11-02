HANDOFF-COMPLETE: M7

# M7 handoff — Screens, HUD and the run flow

**Status: PARTIAL**

**Seat:** the M7 session (`lead`). **Reviewers:** 3 dispatched in this session.
**Base revision at kickoff:** `9faa981` (M6 CLOSED as PARTIAL).
**Closing revision:** `03905ad`.
**Written:** 2026-11-02.

## 1. The status, in one paragraph

**M7 did not reach its gate.** The gate is a flow — one Classic run and one Survival run, start to results — and no run in this tree reaches a terminal `RunResult`, so there is **nothing to play and nothing to screenshot**. The failing set is exactly the two terminal fixtures (`tests/headless/classic-run.test.ts`, `tests/headless/survival-run.test.ts`), deterministic at **2 failed / 1753 passed** across three consecutive runs. What M7 did instead was find out *why*, and that turned out to be the milestone's real content: the inherited task list was wrong four times over, and the things that actually stop a run from finishing were not on it. Four of the seven blocking seams are now closed, three remain, and every one of the seven was found by **running a world and measuring it**, never by reading the plan. The screens M7 was supposed to build (Job 3) are largely **not built**: a standalone game renderer exists and is evidenced, and the HUD, level-up, pause, results, settings, mode selector and `src/ui/sim-bridge/**` do not.

**This is a PARTIAL, and the honest reading is that M7 spent its budget discovering that its own brief was an incomplete enumeration — for the fourth time in this project — and closing half of what was actually missing.**

## 2. What the milestone actually established

### 2.1 The gate cannot pass, and now we know the full reason

`task-15` named **three** seams. Measured against live worlds, there are **seven**, and the last three are mutually independent — closing any one alone flips nothing.

| # | Seam | State at `03905ad` |
|---|---|---|
| 1 | `Transform` store built | **landed** (`8e2f2f3`) |
| 2 | `attachEnemy` production caller | **landed** (`8e2f2f3`) |
| 3 | Enemy attack driver | **landed** (`4d77a73`) |
| 4 | `publishStartingLoadout` run-start caller | **landed** (`4d77a73`) |
| 5 | The player's own firing path | **landed** (`ed52dc5`) |
| 6 | `unitsInProbe` returned a hardcoded `[]` | **landed** (`ed52dc5`) |
| 7 | **`Target` store was never built** | **landed** (`e5cac4e`) |
| — | **Enemies are never spawned in a run** | **NOT DONE — the remaining blocker** |

### 2.2 The three defects that were invisible to every existing test

These are the substantive findings, and each shares a shape: **something was complete, correct, and connected to nothing** — or connected to something that silently discarded its output.

**The frozen enemies (`5fc6147`).** `SoAStore.get()` builds a **fresh copy** on every call (`src/sim/ecs/stores.ts:58`), so the AI's `row["x"] = selfX + nextVX * DT_S` wrote into a throwaway. **No enemy had ever moved in this game.** The AI's `record.intent` lives on the AI record rather than the row, so intent stayed correct and pointing at the player while the body did not — the AI correctly believed it was stuck (`stuckSinceTick = 72`) and `nearestEnemyDist` sat frozen at 18.05 m between ticks 2,000 and 12,000. Fixed with `TransformStore.moveTo`/`setFacing`. Measured after: enemy 2 moves 19.36 → 15.36 between ticks 600 and 1200.

**The projectile probe (`ed52dc5`).** `unitsInProbe()` was `function unitsInProbe(): ProbeUnit[] { return []; }` — **no parameters**, so it could not depend on world state at all. Its docstring gave the precondition (*"when M4 lands the capsule store"*) and M4 landed, so the seam was stale while the body was unchanged: **a player projectile passed through every enemy**. `worldHit()` was likewise a bare `return false`.

**The missing `Target` store (`e5cac4e`).** Declared `=hashed` in `HASHED_FIELDS` and named in `HASH_STORE_ORDER`, while `createM2ComponentStores` never built it and `store-construction.ts` classified it `owed` with a reason ("AI think cadence — no writer yet") that had expired. `writeTarget` returned early on `undefined`, so the targeting pass computed a correct target and **discarded it every tick**. Measured: `targetRequests.length` went 0 → 1 with **zero** projectiles spawned, because the answer was thrown away between producer and consumer.

**This is the fifth instance of one shape** — `Boss` (M5-T8), `Enemy` (M6 B2), `Player` (M6-CAPABILITY), `Transform` (seam 1), `Target` (seam 7) — and the reason it recurs is mechanical: **`stateHash` skips a missing store silently**, so a declared-but-absent store is invisible to every test that reads only hashes. It surfaces only when something tries to *write* it.

### 2.3 Job 2 — M6's review round (complete)

Two reviewers, frozen `9faa981`, private `git archive` copies.
- `docs/plans/M7-review-coordinator-work.md` — the coordinator's closure decision and corrections. **3 HIGH**, all confirmed by the seat. The one that mattered: M6's *"mutation-proven"* B1 control was **vacuous** — reverting the writer gave 2100, not the claimed 0, and the test passed either way.
- `docs/plans/M7-review-m6-artifacts.md` — M6's implementation artifacts. **3 HIGH, 1 MEDIUM, 1 LOW.** B1 and B2 are genuinely closed, both mutation-verified in both directions. Three of the reviewer's own candidate findings were rejected in writing.

**A correction the seat had to accept:** m7-r1 showed that the "non-deterministic gate" premise was a **contaminated shared worktree** artifact, and that the death path fails for a different reason than M6's artifact claims — `CleanupSystem.finalizeDying` frees the player's slot at tick 145 against `R-7.8`'s deadline of 193. With the row kept alive the run ends at exactly 193. **Adding the damage source M6 blames would not have fixed it.**

### 2.4 Job 3 — screens (mostly NOT done)

| Piece | State |
|---|---|
| `src/render/game/**` | **Built, evidenced, no caller.** 7 files, 1,716 lines measured. Real PNG at `docs/evidence/M7/M7-game-renderer.png` — 1280×720, 31 colours, all six archetype tints, one instanced draw call for 41 rows. |
| `src/ui/sim-bridge/**` | **Not started.** `UiProjection` still has no producer. |
| HUD, level-up, pause, results, settings, mode selector | **Not started.** |
| `src/app/**` run mount | **Not started** — the only legal caller of the renderer. |

**The renderer is a real artifact that draws nothing in a shipped build**, because nothing mounts it. That is reported as PARTIAL, not as "the renderer is done".

## 3. The gate

```
$ pnpm run test                       # three consecutive runs, identical failing set
      Tests  2 failed | 1753 passed (1755)
  FAIL tests/headless/classic-run.test.ts   → R-1.11(a) victory outcome
  FAIL tests/headless/survival-run.test.ts  → a TERMINAL state
$ pnpm run test:determinism           → 9 files / 53 passed
$ pnpm run typecheck                  → clean
$ pnpm run lint                       → ESLint ✅ · depcruise ✅ · Prettier ✅
$ pnpm run depcruise                  → 300 modules, 1187 dependencies, 0 violations
$ pnpm run test:browser               → 8 passed
```

**The stall is unchanged at tick 9901** and the fixture's own measurement is byte-identical before and after seams 3–7. One blocker remains: **enemies are never spawned in a run** (measured 0 enemies at 600 and 12,000 ticks; no `Target` rows; `bossEncountersFor(world).length === 0`). That lives in `src/sim/spawn/**`, which M4 owns and four seams have already landed on.

**Nothing in this milestone is push-eligible under §7.1**: condition 1 (gate passed) fails, condition 3 (browser evidence for the flow) fails because there is no flow, and condition 4 (review round closed) fails because the closing round produced two HIGH findings — **both since fixed in `fbeac95`**, but a re-review has not been run.

## 4. The review round

**Three reviewers** were dispatched. §9 closes a round on "no blocker and no high finding".

- `m7-r1-m6-artifacts` — 3 HIGH, 1 MEDIUM, 1 LOW. **All dispositioned.**
- `m7-r2-coordinator-work` — 3 HIGH, 4 MEDIUM, 3 LOW. **All dispositioned.**
- `m7-r3-closing` — **2 HIGH, 4 MEDIUM/LOW.** Both HIGH were real and are **fixed**:
  - **F1** `TransformStore.settle()` was the *same* get-then-mutate bug the fix commit had repaired 100 lines above, in the same file. A reviewer grepped the file instead of trusting that one fix had swept the class. **The seat then swept `src/sim` for the pattern; no live instance remains.**
  - **F2** the lone loadout-reachability test called `publishStartingLoadout` itself and asserted its own return — it **would have passed with the production caller deleted**. Rewritten to assert the composition root's effect; a **counterfactual run** now proves it non-vacuous (delete the caller → fails; restore → passes).
  - F3–F6 also dispositioned (see §5.3).

**The round has NOT formally closed**: the two HIGH fixes have not been re-reviewed. **That re-review is the first thing the next session should do.**

**What the round refused to rubber-stamp.** The closing reviewer **refuted a causal claim the seat had committed into `vitest.config.ts`** — that raising `testTimeout` fixed a non-deterministic gate. Three fresh runs of the base tree show `2 failed` with an identical set every time, and the two failures are assertion failures at ~989 ms and ~1074 ms against a 5 s default, so they were never near it. **The base gate was already deterministic.** The seat's `2/2/3` figure reported a single observed third failure as evidence of non-determinism, without a repeat — the same error class the M6 closure made. The wrong claim is corrected in place.

## 5. What the next session must know

### 5.1 The one remaining blocker

**Enemies are never spawned in a run.** `src/sim/spawn/**` is a serialization boundary (`M2→M3→M4→M5`); **M4 owns the director** and must not be rewritten. The next worker should start here, and the honest question is whether the director is unwired or whether a *caller* is missing — the same distinction that decided seams 4, 5 and 7. **Do not tune a fixture, relax a tick budget, raise a cap, or add a `CREATURE_LOADOUT` row to make the gate pass** (`AGENTS.md` §4/§5).

### 5.2 The loadout/fixture decision — raised, not taken

Both terminal fixtures run as `creatureId: "fix_creature"` (`classic-run.test.ts:190,275,316`; `survival-run.test.ts:196,298,352`), which is **not** in `CREATURE_LOADOUT` (`emberling`/`aquafin`/`thornback`). So `publishStartingLoadout` correctly returns `null`, `world.slots` stays `null`, and `AbilitySystem` returns at its `slots === null` guard **before `planFires` is reached**. **A flawless firing path fires zero times in both fixtures.**

The `null` is **correct** — falling back to another creature's kit would be fake functionality (§5) — and `bootstrap.ts` deliberately does not throw, because a throw made a headless world unbuildable. **Adding `fix_creature` to `CREATURE_LOADOUT` is the same §5 violation from the other side** and was refused. The fixture declares its own records (`creature()`, `ability()` in `tests/harness/content-fixture.ts`), so the pairing belongs in fixture content — or the fixtures should name a declared creature. **This is an owner-facing decision and is raised, not resolved.**

### 5.3 Known debt, named rather than hidden

- **`testTimeout: 120_000` is a global ceiling, not the prescribed shape.** The right fix is a per-test budget proportional to ticks stepped; that cannot be expressed from `vitest.config.ts` and must be attached at each `it(...)` site across four suites owned by three milestones. **Owed.**
- **`pnpm feel --lab damage --revision-note "<why>"`** now carries provenance into the M2 evidence. **Any future regeneration that moves a digest must pass it**, or the revision is unexplained. Note that a generator writes exactly the fields its type declares — that is how M5's note was lost once.
- **`src/render/game/**` has no production consumer.** Do not delete `src/render/harness/**`: `tests/browser/m2-feel-harness.spec.ts` and `pnpm feel` depend on it.
- **`R-15.8`'s creature records are outstanding.** `CREATURE_LOADOUT` is an interim 3-row declaration; a production run with an unrecognised id is silently kitless.
- **`01` §4's camera table has no declaration site in `src/`.** The renderer transcribed it with rule IDs in docstrings; the right fix is `content/balance` owning it and `render` importing downward — a cross-cutting change nobody owns yet. `sim/stage/stage-fsm.ts` records the same gap class for `PORTAL_CHARGE_TIME_S`.
- **Absent `recoveryS` for non-boss enemies means zero ticks.** Deliberate: `R-11.10` makes melee instantaneous and `R-12.6`'s active/recovery defaults are explicitly boss-scoped. A non-zero tail would need a new `R-11.x` ID. **Inherited open question, not an amendment request.**
- **Six of the seven ability delivery kinds throw a named error** rather than no-op (`R-18.16`); only `projectile` works.

## 6. The generalisable finding

**Four times in this milestone an enumeration of "what is missing" was shorter than what actually does not work**, and each time the missing item was found by running a world and measuring it, never by reading the plan:

1. M6's headline: *"one missing store gates both damage directions."*
2. `task-15`'s three seams — short by seam 4.
3. The four-seam list the seat itself wrote — short by seams 5, 6 and 7.
4. The kickoff's Seam 3 note — conflated `src/sim/abilities/behaviors/` (zero factories) with `src/sim/ai/behaviours/` (factories exist).

**A plan enumerates what was noticed. The measurement enumerates what is true.** Every one of M7's substantive findings — the frozen enemies, the empty probe, the unbuilt `Target` store, the fixture that cannot fire — came from a worker who ran the thing and read the output instead of tracing the call graph. **Budget for that, and treat any claim of the form "N seams remain" as a hypothesis with a counterexample waiting.**

The corollary, earned twice here: **fixing one instance of a bug class is not fixing the class.** The seat fixed the get-then-mutate bug in `moveTo`, and a reviewer found the identical bug 100 lines below it in `settle`. Sweeping the class is part of the fix.

## 7. Re-scope question — for the owner, raised and not resolved

M7's Job 3 (every screen in `08` §2, mode selector, HUD, level-up, pause, results, settings) is **largely unstarted**, because Jobs 1 and 2 consumed the budget and Job 1's real size was three times the brief. The seat **did not widen its own scope and did not call unfinished screens done**.

The question: **does the remaining UI work belong in M7 at all, or does it move to M8?** Carrying screens forward puts substantial UI construction inside a persistence milestone. The seat's position is that this is the owner's call and that the alternative readings are both defensible — but that **a milestone cannot be closed as COMPLETE while its named deliverables are missing**, which is why this handoff is PARTIAL.

**No M8 work has been started.**

## 8. What is verified, and what is not

**Verified by command in this session:** the failing set and its determinism (3 runs); `test:determinism` 53 passed; typecheck, lint and depcruise clean; 8 browser tests passing; the enemy-movement fix (two ticks' positions); the frozen-enemy defect's mechanism at its source; `unitsInProbe`'s hardcoded `[]`; the absent `Target` store and the request-filler's 0 → 1 change; the counterfactual proving the loadout test non-vacuous; the `revisionNote` present in both regenerated evidence files.

**Verified by a worker with a falsifying control, and read back by the seat:** projectiles spawn (`maxLive = 1`) and damage an enemy (100 → 40) with a target injected, and spawn **zero** without one.

**Not verified, and must not be claimed as working:** any user-facing flow. There is no runnable run, no HUD, no menu, no results screen. **The browser-evidence half of M7's gate is unmet and is reported in these words: complete-sim / unverified-render** — with the stronger caveat that even the sim half is incomplete, since no run reaches a terminal state.

**Not verified:** that the two HIGH fixes close the review round. They are fixed and counterfactually tested; they have not been re-reviewed.

**Assumed:** that the `Target` store's `=hashed` classification is right. `02` §7.4.1 already declares it, so this is not a new decision — but it moves every digest, which is why the golden tape and the M2 evidence were regenerated in the same change and why the reviewer was asked to attack exactly that.

END-OF-HANDOFF: M7