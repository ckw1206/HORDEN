# M4 — closure decision

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**Authority:** the owner delegated milestone-closure and next-milestone kickoff to the coordinator
(`COORDINATOR-MANDATE.md`).
**Verdict: M4 IS CLOSED.** Revision decided: **`dev` @ `2f9ac20` + the M4 working tree**, now
**committed as `a5f7f1f`** — *"M4: spawn director, caps, enemy AI and boss FSM"*, 117 files,
owner-directed. **The coordinator re-ran the gate on the committed revision** (145 files / 1373 tests,
9 files / 53 determinism tests, `caps.ts` hash unchanged) and confirms it matches the tree it
verified. **Nothing was pushed.**

---

## 1. What the coordinator did — verification, not relay

Per `AGENTS.md` §6, *"a worker's report is a self-report, not evidence."* M4's handoff is 520 lines and
would have been easy to accept. **Everything below was re-measured by the coordinator in this session
on the handed-off revision.**

| Check | M4's claim | Coordinator measured | Verdict |
|---|---|---|---|
| `pnpm run typecheck` | exit 0 | exit 0 | **MATCHES** |
| `pnpm run lint` | exit 0, prettier clean | depcruise ✔ 238/908; *"All matched files use Prettier code style"* | **MATCHES** |
| `pnpm run depcruise` | ✔ 238 modules / 908 deps | ✔ 238 modules / 908 dependencies cruised | **MATCHES** |
| `pnpm run test` | 145 files / 1373 tests / 0 failed | **145 passed (145) · 1373 passed (1373) · 0 failed** | **MATCHES** |
| `pnpm run test:determinism` | 9 files / 53 tests / 0 failed | **9 passed (9) · 53 passed (53) · 0 failed** | **MATCHES** |

**Not one number was relayed.** Every figure in the table above is the coordinator's own output.

---

## 2. The central invariant — independently falsified

Contract §4 item 8 required the milestone to **name the invariant it turns on** and for the coordinator
to **break it independently**, not merely check it. M4 named it (§7 of its handoff):

> **`R-11.14`'s concurrency cap defers rather than drops, and the guard branch is reachable.**

**The coordinator ran the falsification itself**, rather than accepting M4's report of it:

```
# baseline, guard intact
$ grep -c "concurrentAlive < MAX_ENEMIES_ALIVE" src/sim/spawn/caps.ts
1
$ pnpm exec vitest run tests/unit/spawn/budget-wiring.test.ts tests/unit/spawn/spawn-budget.test.ts
  Test Files  2 passed (2) | Tests  33 passed (33)

# mutation: force the predicate's return to `true`, LEAVING ALL WIRING INTACT
$ sed -i '' '34s/.*/  return true;/' src/sim/spawn/caps.ts
$ pnpm exec vitest run tests/unit/spawn/budget-wiring.test.ts tests/unit/spawn/spawn-budget.test.ts
  Test Files  2 failed (2) | Tests  5 failed | 28 passed (33)      ← as predicted
```

**`5 failed / 28 passed (33)` — reproduced exactly.** The mutation was then reverted and the guard
confirmed present (`grep -c` = 1), the clean re-run restored **33 passed (33)**.

**The control that makes this real:** `shasum -a 256 src/sim/spawn/caps.ts` after restore →
`3947771762a43771e7d8a6ce92e753ec5b77e1f6237951bceb6d387f18aa6585`, **byte-identical to the hash M4
froze at §4.6**. The revision the coordinator falsified is provably the revision handed off — not a
tree that moved underneath the test.

---

## 3. The withdrawn claim — and why this is the milestone's best feature

M4's headline cap evidence (`t=0/50000/400000 → alive=250, acc=20.000`) was **carried by the
coordinator as end-to-end proof. It was mislabeled, and M4 falsified it and withdrew it.**

The figure came from driving `stepSpawnDirector` **directly with an injected world** — never from
`stepSimulation`. The mechanism, verified independently by the coordinator:

```
src/sim/systems/spawn-system.ts  →  canSpawnUnderConcurrencyCap(0) is unconditionally true
src/sim/core/component-stores.ts →  only Health, Projectile, StatusEffects, Summon are built
```

Both confirmed by the coordinator's own reading. **No `Boss` store, no `Enemy` store, no enemy
population to count** — so the concurrency branch cannot fire on the shipped path.

**A milestone that withdraws its own headline result, names the mechanism, and labels the limitation
at three surfaces is a milestone working correctly.** Per §6, the honest category is
`complete-sim / unverified-in-production`, which the owner accepts — **it is not a failure and it does
not block closure.**

---

## 4. The six §7.1 push conditions, individually

| # | Condition | Verdict | Basis |
|---|---|---|---|
| 1 | Milestone's own gate passed, evidence a **named artifact** from **the exact command** | **MET** | Gate re-run by the coordinator (§1). Named artifacts on disk (§5) |
| 2 | Headless suite passes **in this session** | **MET** | 1373/0 and 53/0, coordinator's own runs |
| 3 | Browser evidence per `14` §15 | **MET as `complete-sim / unverified-render`** | M4 is capture-only (`14` §15.5). **Owner-accepted, not push-eligible on a headless pass alone** — owner accepts explicitly |
| 4 | Review round closed per §9 | **MET** | R2 produced **0 Blocker · 0 High**; every finding disposed (§6) |
| 5 | Design docs describe reality; doc amendments in the same change | **MET, with a named gap** | M4's own seams are recorded; **`11` §5.7 vs `06` §2.1 remains open** (a `11` edit, one-directional — §7) |
| 6 | Working tree holds nothing unrelated; no other writer active | **MET** | No `.bak`/`.orig`/`.tmp`/`__pycache__` in `src`/`tests`/`tools`. **M4 has stopped.** |

---

## 5. Named artifacts — existence verified, not described

```
$ ls -la artifacts/playtest/
M4-caps.json              1,155 B
M4-fight-30s.webm       662,350 B
M4-fight.txt                718 B
M4-stress-counters.json     402 B
M4-stress.png            25,648 B
M4-stress.txt               591 B
```

All six present. **"30 s, unedited, continuous" is machine-verified** (782 VP9 frames, uniform 40 ms
inter-frame deltas, 25.03 fps) — and M4 records that **the monotonicity guard was observed firing**,
which is the difference between a guard and a comment.

---

## 6. Findings — every one disposed, none by silence

**Two rounds. R2 is the closing round: 0 Blocker, 0 High on all three slices.**

- **R1**: 1 Blocker (`B1` cap branch unreachable / headline mislabeled) + 5 High (`H1`–`H4`), 8 Medium,
  3 Low, 1 Info → **all FIXED or RECORDED**.
- **R2**: 2 Medium, 3 Low, **0 Blocker / 0 High** → all FIXED or CARRIED with a proposed shape.

**Findings rejected in writing, with the counter-argument** — including three the coordinator itself
got wrong, which M4 falsified:
- **The coordinator's proposed purity test** — rejected as **unsound** on `m4-ai`'s measurement:
  mutating inputs makes it a different world state, so a correct pure function *must* differ.
- **"Four real bugs in `src/sim/ai/**`"** — rejected, **three**: the `NO_TICK = -1` "fix" fixed nothing.
- **The coordinator's hypothesis of a harness defect** — falsified by `m4-boss`.

**The coordinator's own instruction was wrong, and a worker falsified it.** That is §6 working as
designed, and it is recorded here rather than smoothed over.

---

## 7. Open items handed to M5 — none blocks closure

1. **`R-11.14` unreachable in production** — `complete-sim / unverified-in-production`. Needs an enemy
   store, which is a later milestone's scope. **M5 must not fake it.**
2. **The boss FSM is not inside the run's `R-16.5` hash** — `Boss` is declared `hashed` but never
   built, and `state-hash.ts:285` **silently `continue`s** past an unbuilt store. **This narrows M4's
   gate sentence exactly that far:** *"the boss FSM steps deterministically" is verified for the FSM in
   isolation, not within the world hash.* **This is a real determinism risk for a later milestone** and
   is the most important thing M5 inherits.
3. **`src/sim/spawn/**` is a SHARED, serialized path.** M5 owns *the Survival cadence only* (`15` §6's
   serialization note). M4's director is frozen; M5 must **append, not rewrite**.
4. **Nine design seams** — a design name with no declaration site (`Enemy` store,
   `POOL_ENEMY_CAPACITY`, `PERF_ORB_LIVE_SOFT_CAP`, `ELITE_HEAL_GLOBE_*`, `POOL_ORB_CAPACITY`,
   `spitter_bolt`, `lootTableId`, `R-7.9`, `Boss` store). **Each was correctly refused, not invented.**
5. **`11` §5.7 vs `06` §2.1** — `11` names `06` §2.1 as owner, then restates a different shape
   (4 divergences). A consumer-conformance defect; **the fix is one-directional, in `11`.**
6. **Carried findings with shapes**: `R2-2` (`worldEnemiesAliveFor()` not substitutable), an
   out-of-band-insert test, `R2-5`, `L1` (O(n²) copy), `L4` (latent aliasing).
7. **Process corrections for M5** (`M4-handoff.md` §5.5) — most important: **a freeze verified once is
   not a freeze held**; use per-file hashes at dispatch, re-checked at report time.

---

## 8. What the coordinator did NOT do

- **It did not write M4 code.** It read, measured, and adjudicated.
- **It did not accept the summary.** Five gate numbers re-run; the central invariant independently
  broken; the freeze hash cross-checked; the artifacts `ls`-verified.
- **It did not commit or push.** §7 — the owner runs git operations. M4 made **no commits** and the
  work sits in the working tree for the owner's decision.

---

## 9. Verdict

**M4 IS CLOSED.** All six §7.1 conditions are individually met, with condition 3 satisfying the
`complete-sim / unverified-render` category that the owner accepts explicitly. The review round closed
per §9. **M5 is dispatched** (`M5-KICKOFF.md`).

**The honest one-line health of M4:** the code it wrote is sound and its gate conditions are
individually evidenced; **its two headline claims are narrower than they first appeared** — the cap
branch is unreachable in production, and the boss FSM is outside the world hash — and both narrowings
are **stated at the consuming surface rather than left for a reader to discover.**