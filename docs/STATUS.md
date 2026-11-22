# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Written 2026-11-23 at the end of the session, after the Mage and Brutal ship. Earlier ships are in `DECISIONS.md` and git history.

## Start here (next session)

`dev` is red on CI (3 tests) and on one Browser shard; nothing else is in flight and no branch waits to ship. In order:

1. Make `dev` green: the three CI reds and the p15 Browser shard under Verification, each with its next step. All but the boss-move timeout come from the slower Mage (`9fb64194`) changing which seeds win.
2. Fix the review findings left open on `9fb64194` (Open items).
3. Class balance: the Warrior (Open items).
4. Wave 4 step 6, then wave 5 (needs the owner's asset packs).

The next free decision ID is **D-599**. Ship to `dev` by fast-forward only (`git push origin <sha>:dev`); the CI runner and how to switch it back are in `README.md` ("Switching CI back to GitHub-hosted runners") and charter §6. Shell access to the self-hosted runner host is not in the repo: ask the owner.

**Ship rule this session (owner override, 2026-11-22):** from the spawn-clock ship onward, fixes went to `dev` after local typecheck, lint, the tests for the changed files and one quick fresh review, without a CI and Browser pair first. CI and Browser run on the last `dev` commit (a push to `dev` starts both). Before that point every ship had a green CI and Browser pair on one SHA on the Deck.

## Shipped this session (`dev`)

| `dev` SHA | Items | Decisions |
|---|---|---|
| `612dd8aa` | Settle adds whole Essence; the load repair floors a fractional currency field (data-loss fix) | D-586 |
| `5e96233b` | Brutal, Swarm and Gauntlet challenges with reward multipliers and the Gauntlet Mending Sigil | D-584, D-585 |
| `59e8d6e2` | Replace step shows each equipped skill's level as a "Lv n / max" badge | D-587 |
| `890dae84` | Forge sounds: one cue per upgrade outcome and for a repair | D-588 |
| `187e7470` | Spawn director's wave clock restarts every region (it was idle after region 1); SPAWN_BASE_RATE 0.5, Easy ×0.5, GOLD_UPGRADE_BASE 14, TREE_COST_STEP 32; R-11.25 calibration targets with gates; P2 Classic gate on Easy mid build | D-569, D-582, D-583 |
| `78e2579b` | Collection tab renamed Characters / 角色 | D-590 |
| `4c78af00` | A dead player keeps its class model (it fell back to the Mage) | D-589 |
| `e1d319c5` | Archer bow turned the right way round at load; build script corrected | D-595 |
| `ef7c3d56` | Browser specs follow the retune | D-569 |
| `1497b722` | A second live boss draws its own model, not the placeholder | D-593 |
| `0616218b` | CI: calibration gate split into four files; scope-based CI (docs / code / balance), verdict job, `full` input, push to dev runs everything, unit timeout 50 min | D-582 (e), D-596 |
| `954abb58` | Archer elemental arrows become Archer-only arrow attributes (one slot, level-up cards, coloured glow) | D-591 |
| `e1be1e2a` | A boss spawns only where its capsule fits among solids (it wedged between two) | D-592 |
| `331dede4`, `c3383972` | Arrow attribute tuning: lightning bounce hops deal 0.05× (R-21.16), poison attribute ticks ×2 (R-21.17) | D-597 |
| `9fb64194` | Mage basic attack 4/3 slower with heavier hits, same DPS, R-20.5 per-hit ordering exempts the Mage; Brutal enemy damage 1.5 → 1.75 (Gauntlet folds to it); calibration MEASURED re-taken (Normal mid 16/40, Brutal drop 8, Swarm drop 10); victory-tick seed 12, rich.bin and xplat pins re-recorded on linux/amd64 | D-594, D-598 |

## In progress (not on `dev`)

No code work is in progress. All local worktrees and merged local branches were removed at the end of this session.

- Archer arrow-attribute balance measurement: pushed as `measure/archer-attribute-balance` @ `77e8bd0b` (probe `tests/measure/archer-attribute-damage.measure.test.ts`, handoff `docs/handoff/archer-attribute-balance.md`). Not for `dev` as is; key results below.

### Archer arrow attributes, measured

Controlled damage (Archer standing still, 60 s, seeds 1–10; gain over plain swiftshot at 54.9 DPS; single target / pack of 8):

| Attribute | At D-591 | Now (`c3383972`) |
|---|---|---|
| fire | +8.9 / +8.9 | +8.9 / +8.9 |
| ice | 0 / 0 | 0 / 0 |
| lightning | +10.0 / +275.2 | +10.0 / +35.7 |
| poison | +4.7 / +4.7 | +9.1 / +9.1 |
| reference: L1 tide_lance in a slot | +15.8 / +35.3 | |

Whole runs, Normal, seeds 1–40: with no build, forced lightning won 33/40 at D-591 and 5/40 with the bounce factor at 0.12; the plain bot wins 3/40. With the mid build every variant wins 39–40/40. Ice showed no defensive value at Normal; measure it at Hard. Chain Fletching (B2, +1 bounce) is not yet measured at 0.05.

Cross-class, Normal mid, seeds 1–40: **Archer 39/40, Mage 16/40 (25/40 before the D-594 slowdown), Warrior 2/40.** The Archer was already 39/40 before D-591. The Warrior is far behind; part of the gap may be the play bot (it kites), but it needs a look.

## Verification

- CI and Browser on `187e7470` (spawn clock): CI green (45019655248); Browser failed 2 specs (skill-tree price literal, rewards spec dying before its level-up), fixed in `ef7c3d56`.
- Final Browser on `c3383972`: **green**, all six shards (run 45040108554).
- CI on `56f64db5`: red, 2 failed (run 45040179806): the Normal mid calibration count (25/40, above R-11.25's 0.50) and the boss-move timeout. The calibration red is fixed by `9fb64194` (D-598 re-took MEASURED; Normal mid is 16/40); the timeout is still open (below).
- **Final CI on `9fb64194` (Mage + Brutal): red, 3 failed / 8,178 passed (run 45062506772).** The four calibration files are now green (the 25/40 red is gone).
  1. `tests/headless/p2-classic-victory.test.ts`, boss moves (R-12.14): timed out at 484 s against 410 s. Inherited from `56f64db5`. Measure its CI time and size the timeout per D-582 (d), or cut its seed list.
  2. `tests/headless/ashen-highlands-guardian.test.ts`, "regions 1, 2, 3 in order" (R-26.1/R-26.5): the seeded run now stops after 2 regions. New with `9fb64194` (the slower Mage); re-pick that test's seed by the D-583 method.
  3. `tests/headless/p1-liveness.test.ts`, "moves the player and an enemy and changes HP or XP over one wave": hp 80→80, xp 0→0. New with `9fb64194`: the slower Mage no longer kills in that window. Re-pick the seed or lengthen the window to one full Mage attack interval.
  The builder ran only targeted tests locally (owner speed order), so 2 and 3 were missed.
- **Browser on `9fb64194` (run 45062506791):** `browser (p15)` failed (new; it was green on `c3383972`); the other five shards green. Its log has not been read. Likely the same slower-Mage seed effect as the P15 headless grid, whose comment ("71 of 72 cells") is also stale.
- The full headless suite was not run locally on most fixes this session (owner speed order). `p15-gate-bot`, `stage-wiring`, `budget-wiring` and `xplat-survival-bot`, which only timed out under laptop load, passed in this CI run.
- Each fix had one fresh quick review; every Blocker and High found was fixed before it shipped.

## Owner to confirm

- D-569: per-region wave clock; SPAWN_BASE_RATE 0.5; Easy ×0.5; TREE_COST_STEP 32 and GOLD_UPGRADE_BASE 14 (skill tree cost doubles, gear upgrades +40%); R-11.25's challenge target narrowed to Brutal and Swarm.
- D-587: the "/ max" suffix and the reworded "Lost if replaced" / 「取代後將失去」 line.
- D-591: a replaced attribute is not offered again in the run; Burn and Poison per proc scale with the basic arrow's hit.
- D-592: placement rule R-12.16 instead of a steering change.
- D-594: Mage slower, heavier hits, per-hit ordering exempt. D-598: Brutal 1.75 enemy damage (Gauntlet too).
- D-595: load-time bow fix-up until `archer.glb` is rebuilt with the corrected script (needs the asset packs).
- D-596: docs-only changes still run the unit project; the gates stay inside the unit job.
- D-597: lightning bounce hop factor 0.05 (a free passive sits at about an L1 slotted skill); poison attribute ticks ×2.

## Open items

- Review findings on `9fb64194`, open (no Blocker or High):
  - Medium: `tests/unit/app/p15-gate-bot.test.ts` comments (the long grid "frames the crowd in 71 of 72 cells", twice) state an earlier build's measurement; seed 5 at 1 tick a frame now dies. Re-measure with `HORDEN_DRIVE_GRID=long npx vitest run tests/unit/app/p15-gate-bot.test.ts -t "gather frames"` and update the comment, together with the p15 Browser red.
  - Low: R-20.8's sentence in `01-core-rules.md` can read as greatsword > Mage per hit (false: the Mage's 40.8 is the highest); reword.
  - Low: the variable `tied` in `tests/unit/content/classes/class-table.test.ts` raises the Archer above the Warrior; rename.
  - Low: D-594 says the change "keeps" DPS; it is 26.621 against 26.622 (0.1333 is rounded).
  - Low: `docs/handoff/mage-attack-speed.md` still says "Ready for review" (it shipped) and "lab-run values unchanged" (true against D-594, not against the old Mage). The note can be deleted once the items above are done.
- Class balance: the Warrior wins 2/40 on Normal mid against the Archer's 39/40 and the Mage's 16/40 (see above).
- Nobody has played the slower Mage or the 1.75× Brutal.
- Wave 4 step 6: dual-modifier elites (R-11.26), then a retune so Brutal's and Swarm's drops stay at or above 0.10.
- Wave 5: Warrior rebuild and upgrade glow. Needs three Quaternius packs on this laptop (Universal Base Characters, `UAL1_Standard.glb`, Medieval Weapons). The same packs let `archer.glb` be rebuilt and the D-595 fix-up removed.
- Ice arrow attribute: no measurable value at Normal; measure at Hard.
- HUD boss bar shows only the lowest-slot boss when two bosses are alive.
- Prove scope-based CI with three probe dispatches (docs-only, UI-only, sim); commands are in D-596. Measure the real unit-job time and set `timeout-minutes` to 1.5× it.
- Two GitHub runs from 2026-11-11 on `tmp/tape-x64-record` (43098022129, 43098022116) show as queued and can be neither cancelled nor deleted (HTTP 403); they do not use the runner.
- Carried over: 08 §13 run-start floor refusal unbuilt; area-effect glow audit; nobody has listened to the attack or forge sounds; engine-mover allocation flake. Roughly 50 old feature branches remain on GitHub (most merged); deleting them needs the owner's OK.
