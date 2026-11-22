# Handoff: the Mage's slower basic attack (D-594)

- Branch `tune/mage-attack-speed`, base origin/dev 331dede4. HEAD is in the push report.
- Measurements below were taken on base e1be1e2a. Dev moved since; D-597 only touches the Archer, so the Mage counts stay valid.

## Done
- Mage `basicAttackSpeedPct` -0.13 to -0.3475 (interval x4/3), `basicAttackDamagePct` -0.15 to +0.1333 (basic DPS 26.62, above `CLASS_START_DPS_MIN`).
- R-20.5's per-hit row is Warrior > Archer (Mage exempt), validator and test follow; R-20.2/R-20.7/R-20.8 amended; D-594 written.
- Verified: typecheck, prettier on the changed files, `vitest run tests/unit/content` (410 pass, earlier tree).

## Measured against R-11.25 (bot, Emberling)
Seeds 1-40 (calibration files, existing MEASURED bands not touched): Easy none 12, Normal none 1, Hard none 0, Easy mid 39, Normal mid 16, Hard mid 13, Brutal drop 3 (13 wins; target at least 4: FAILS), Swarm drop 10.
Seeds 1-80 (`node tools/balance-probe.mjs --mode bot --seeds 80 --difficulty Normal --build mid [--challenge brutal|swarm]`):
- Mage branch: mid 25/80, Brutal 19/80 (win to loss 7, loss to win 1, drop 6; target at least 8: FAILS), Swarm 6/80 (drop 19: holds).
- origin/dev without the Mage change: mid 39/80, Brutal 15/80 (drop 24), Swarm 10/80 (drop 29).

## Open decision
The full 25% slowdown leaves R-11.25's Brutal drop unmet (6 vs 8 over 80 seeds). Options: (a) a smaller slowdown (at most about 4.4% slower keeps the DPS floor with damage unchanged); (b) re-tune Brutal or the calibration (D-582 method), owner call; (c) accept with a lowered target.

## Remaining, if the full slowdown is kept
1. Decide the Brutal question above; if the target changes, re-take `MEASURED` and `MEASURED_FLIPS` in `tests/harness/difficulty-calibration.ts` by the D-582 method.
2. Re-pick fixed seeds that no longer win: `tests/headless/victory-tick-essence.test.ts` and `tests/unit/challenges/challenge-reward.test.ts` (D-583 method; victory-tick's seed must also fail without settleDeaths and with the settle after loot). On the 187e7470 base both failed with "seed 4 must win"; dev has since moved victory-tick to seed 6, unchecked.
3. Re-record replays on linux/amd64: `docker run --rm --platform linux/amd64 -v $PWD:/w -v /w/node_modules -w /w node:26.13.0-slim sh -c "npm i -g pnpm@10.33.0 && pnpm install --frozen-lockfile && WRITE_RICH=1 pnpm exec vitest run tests/determinism/rich-replay.test.ts"`, then fix the `xplat-survival-bot` pins from its diff. If `rich.bin` run ends RUN_RESULTS, re-pick `RICH_RUN_SEED` (a seed that stayed alive on the older base was `0x0f10_2307`).
4. `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run test:determinism`, `pnpm run rule-coverage`, P2 classic/survival gates, `tests/headless/economy-pacing.test.ts`.
5. `src/app/dev/save-lab-run.test.ts` and `tests/browser/m8-save-reload.spec.ts` already carry the 4/113 and 3/103 lab-run values measured on the 187e7470 base; re-check them.
