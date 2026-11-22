# Handoff: the Mage's slower basic attack (D-594) and the harder Brutal (D-598)

- Branch `tune/mage-attack-speed`, rebased on origin/dev 3d33abc2. **Ready for review.** HEAD is in the push report.

## Done
- D-594: Mage `basicAttackSpeedPct` -0.13 to -0.3475 (interval x4/3), `basicAttackDamagePct` -0.15 to +0.1333; R-20.5's per-hit row is Warrior > Archer (Mage exempt); R-20.2/R-20.7/R-20.8 amended.
- D-598 (owner-approved in chat): `BRUTAL_ENEMY_DAMAGE_MULT` 1.5 to 1.75 (R-1.20 and its table; Gauntlet folds to 1.75). R-1.21's reward values are unchanged.
- `MEASURED` and `MEASURED_FLIPS` re-taken (`tests/harness/difficulty-calibration.ts`).
- Seeds re-picked: victory-tick 6 to 12, challenge-reward `MID_WIN_SEED` 4 to 12, P15 crowd grid seed 5 to 4.
- `rich.bin` and the `xplat-survival-bot` pins re-recorded on linux/amd64; darwin identical; `golden.bin` unchanged. The rich replay's altered-frame control skips frames read during a level-up pause.

## Measured against R-11.25 (bot, Emberling)
Seeds 1-80, Normal mid (probe): no challenge 25; Brutal at 1.5 / 1.75 / 2.0 / 2.25 drops 6 / 12 / 18 / 19 (wins 19 / 13 / 7 / 6).
Seeds 1-40 (calibration files, darwin and linux/amd64, per-seed lines identical): Easy none 12, Normal none 1, Hard none 0, Easy mid 39, Normal mid 16, Hard mid 13, Brutal 8 (drop 8), Swarm 6 (drop 10). All targets hold.

## Checks and gaps
- Lab-run values unchanged: `src/app/dev/save-lab-run.test.ts` and `tests/browser/m8-save-reload.spec.ts` (chromium) pass.
- P15 long grid (`HORDEN_DRIVE_GRID=long`) not re-measured; its 71-of-72 comment is the earlier build's.
- Playtest of the slower Mage and the harder Brutal.
