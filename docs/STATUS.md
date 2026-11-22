# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Written 2026-11-23 before the scheduled 02:00 pause. Earlier ships are in `DECISIONS.md` and git history.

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

## In progress (not on `dev`)

- `tune/mage-attack-speed` (HEAD `431c28fc`, handoff `docs/handoff/mage-attack-speed.md` on that branch). Mage basic attack 25% slower with heavier hits, same DPS (D-594). **Blocked on an owner decision:** it misses R-11.25's Brutal target. Over seeds 1–80 (probe, Normal mid): the Brutal drop is 6, the target is ≥ 8; on `dev` without the change it is 24. Normal mid wins fall from 39 to 25 of 80 (still inside 20–40). Options: (a) a smaller slowdown (≤ about 4.4% keeps the DPS floor with damage unchanged), (b) retune Brutal, (c) lower the Brutal target. Replays, two test seeds and the lab-run values still need redoing on the branch.
- Archer arrow-attribute balance measurement: the probe (`tests/measure/archer-attribute-damage.measure.test.ts`) and a 353-line handoff note sit uncommitted in the local worktree `/private/tmp/claude-501/-Users-kylewang-Downloads-HORDEN/97eeeb36-2f4c-4bb2-b60c-346fce084652/scratchpad/archer-bal/branch` (branch `measure/archer-attribute-balance`). The agent's commit and push were refused by the permission system. The owner publishes it with, in that worktree: `git add docs/handoff/archer-attribute-balance.md tests/measure/archer-attribute-damage.measure.test.ts && git commit -m "Add the Archer arrow attribute balance measurements and handoff note (R-21.14, R-21.15, R-22.23, D-591, D-597)" && git push -u origin measure/archer-attribute-balance`. The scratchpad folder can be cleared by a reboot; the key results are below.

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

Cross-class, Normal mid, seeds 1–40: **Archer 39/40, Mage 25/40, Warrior 2/40.** The Archer was already 39/40 before D-591. The Warrior is far behind; part of the gap may be the play bot (it kites), but it needs a look.

## Verification

- CI and Browser on `187e7470` (spawn clock): CI green (45019655248); Browser failed 2 specs (skill-tree price literal, rewards spec dying before its level-up), fixed in `ef7c3d56`.
- Final Browser on `c3383972`: **green**, all six shards (run 45040108554).
- Final CI on `56f64db5`: **red**, 2 failed / 8,179 passed (run 45040179806). Both are in the `gates` project:
  1. `tests/headless/difficulty-calibration-midbuild.test.ts`, "Normal/mid: wins 12 to 20 of 40 (R-11.25)": **25 of 40**, above R-11.25's 0.50. It was 19 at `187e7470`. Something shipped since made Normal mid easier for the Emberling bot. Suspects, in order: the boss placement rule (`e1be1e2a`, D-592), and removing the four arrow cards from the shared upgrade pool (`954abb58`, D-591), which changes the offer draws for every class. **Next:** run that file (or `tools/balance-probe.mjs --mode bot --seeds 40 --difficulty Normal --build mid`) on `187e7470`, `1497b722`, `954abb58`, `e1be1e2a` and `56f64db5` to find the commit; then retune by the D-582 method (or re-take MEASURED if the targets hold under the 80-seed probe) and amend D-569.
  2. `tests/headless/p2-classic-victory.test.ts`, "boss moves land on a player standing in front of the final boss" (R-12.14): **timed out at 410 s**. Probably more seeds reach the final boss now; measure its CI time and size the timeout per D-582 (d), or fix together with item 1.
- The full headless suite was not run locally on most fixes this session (owner speed order). `p15-gate-bot`, `stage-wiring`, `budget-wiring` and `xplat-survival-bot`, which only timed out under laptop load, passed in this CI run.
- Each fix had one fresh quick review; every Blocker and High found was fixed before it shipped.

## Owner to confirm

- D-569: per-region wave clock; SPAWN_BASE_RATE 0.5; Easy ×0.5; TREE_COST_STEP 32 and GOLD_UPGRADE_BASE 14 (skill tree cost doubles, gear upgrades +40%); R-11.25's challenge target narrowed to Brutal and Swarm.
- D-587: the "/ max" suffix and the reworded "Lost if replaced" / 「取代後將失去」 line.
- D-591: a replaced attribute is not offered again in the run; Burn and Poison per proc scale with the basic arrow's hit.
- D-592: placement rule R-12.16 instead of a steering change.
- D-594 (branch only): see In progress.
- D-595: load-time bow fix-up until `archer.glb` is rebuilt with the corrected script (needs the asset packs).
- D-596: docs-only changes still run the unit project; the gates stay inside the unit job.
- D-597: lightning bounce hop factor 0.05 (a free passive sits at about an L1 slotted skill); poison attribute ticks ×2.

## Open items

- Class balance: the Warrior wins 2/40 on Normal mid against the Archer's 39/40 and the Mage's 25/40 (see above).
- Wave 4 step 6: dual-modifier elites (R-11.26), then a retune so Brutal's and Swarm's drops stay at or above 0.10.
- Wave 5: Warrior rebuild and upgrade glow. Needs three Quaternius packs on this laptop (Universal Base Characters, `UAL1_Standard.glb`, Medieval Weapons). The same packs let `archer.glb` be rebuilt and the D-595 fix-up removed.
- Ice arrow attribute: no measurable value at Normal; measure at Hard.
- HUD boss bar shows only the lowest-slot boss when two bosses are alive.
- Prove scope-based CI with three probe dispatches (docs-only, UI-only, sim); commands are in D-596. Measure the real unit-job time and set `timeout-minutes` to 1.5× it.
- Two GitHub runs from 2026-11-11 on `tmp/tape-x64-record` (43098022129, 43098022116) show as queued and can be neither cancelled nor deleted (HTTP 403); they do not use the runner.
- Carried over: 08 §13 run-start floor refusal unbuilt; area-effect glow audit; nobody has listened to the attack or forge sounds; engine-mover allocation flake; stale branch and worktree cleanup (ask first).
